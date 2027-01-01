package lv.roadkin.app;

import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ApplicationInfo;
import android.content.pm.ServiceInfo;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.hardware.TriggerEvent;
import android.hardware.TriggerEventListener;
import android.location.GnssStatus;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Scanner;

/**
 * Records a ride while the phone is locked (docs/NATIVE_APP_PLAN.md, N3): a foreground service,
 * started by the rider's tap with RoadKin open, so "While using the app" is enough. Android shows
 * its notification as long as it runs.
 *
 * Every reading goes straight into a file on the phone, never through the web page, which Android
 * slows down or closes in the background. One line each:
 *   P,time,lat,lon,accuracy     a reading (time: the phone's clock, ms)
 *   E,time,kind[,detail]        what happened: started, stopped, screenOff, screenOn, battery…
 *   G,time,on,inView,used,strongest,statusAge,lastGps,idle,sinceLast
 *                               every 10 s: how the phone's GPS is doing (see gps()), so that a gap
 *                               can be explained. No position.
 * Battery saver and the phone's rule for location (PowerManager.getLocationPowerSaveMode, its
 * number) are written at the start and whenever either changes.
 * A ride has a file of its own, named after the ride, so it can never be taken for another one; the
 * recording test has one too. They are kept out of backups, and deleted once the page has the ride
 * safe, or clears the recording.
 * A ride rests at a long stop (D97; src/features/recording/rest.ts): GPS only now and then, and every
 * second again for a while when the phone feels that it is moved or a reading is somewhere else. Only
 * clearly riding carries on with the ride, never a walk (Riding.java); after REST_MS it ends. The
 * recording test ends at a long stop instead. No speed is ever written down (RK-150).
 */
public class RecorderService extends Service implements LocationListener {

    private static final String CHANNEL = "recording";
    private static final int NOTIFICATION = 1;
    private static final long EVERY_MS = 1000;
    /** Staying this close to one spot is standing still (as in rideLog.ts). */
    private static final float STILL_M = 200;
    /** A reading less accurate than this says nothing about standing still. */
    private static final float STILL_ACCURACY_M = 50;
    /** No reading for this long: the ride is over (rideLog.ts, quietMs). */
    private static final long QUIET_MS = 3 * 60 * 60_000L;
    /** A ride rests after so long without riding, for everyone (D97). */
    private static final long STILL_MS = 15 * 60_000L;
    /** The recording test ends after so long at one spot. */
    private static final long TEST_STILL_MS = 60 * 60_000L;
    private static final long DAY_MS = 24 * 60 * 60_000L;
    /** So long after getting to a stop the ride is over. */
    private static final long REST_MS = 3 * 60 * 60_000L;
    /** This far from where it last settled it looks closer. */
    private static final float LOOK_M = 50;
    /** How long it looks closer before it settles again. */
    private static final long LOOK_MS = 3 * 60_000L;
    /** How often it reads GPS while resting, in case the phone doesn't feel that it is moved. */
    private static final long REST_EVERY_MS = 60_000;
    /** How often it feels for movement while resting. */
    private static final int FEEL_EVERY_US = 200_000;
    private static final long REST_GPS_EVERY_MS = 60_000;

    /** Which recording. */
    static final String NAME = "name";
    /** Resting when it was shut down: since when (the clock's time) and where. */
    static final String REST_SINCE = "restSince";
    static final String REST_LAT = "restLat";
    static final String REST_LON = "restLon";
    /** When it last heard of the rider there (the clock's time). */
    static final String REST_HEARD = "restHeard";
    /** The notification's buttons. */
    private static final String END = "lv.roadkin.app.END";
    static final String KEEP = "lv.roadkin.app.KEEP";
    private static final int ENDED = 2;
    private static final long BATTERY_EVERY_MS = 5 * 60_000L;
    private static final long GPS_EVERY_MS = 10_000;

    /** The recording that runs, or null. */
    private static volatile String running = null;
    /** Its file was deleted while it ran: it writes no more. */
    private static volatile boolean dropped = false;
    private static final Object FILES = new Object();

    private String name = "";
    private long beganAt;

    private LocationManager locations;
    private PowerManager.WakeLock awake;
    private Location anchor;
    private long anchorAt;
    /** The rider said "Keep recording": standing still counts from then. */
    private long movingAt;
    /** The last reading good enough to say where the rider is. */
    private Location good;
    /** Since then no GPS was allowed: no readings says nothing about standing still. */
    private boolean blind;
    private boolean resting;
    private long restSince;
    /** Looking closer until then; 0: not. */
    private long lookUntil;
    private Location settled;
    private final Riding riding = new Riding();
    /** When someone was last faster than walking; at first when it began. */
    private long rodeAt;
    private Stir stir = new Stir();
    private boolean stirred;
    private long gpsAt;
    /** Test builds on an emulator: how many times faster the waiting goes. Otherwise 1. */
    private long pace = 1;
    private SensorManager sensors;
    private Sensor motion;
    private Sensor shaking;
    private long batteryAt;
    private PowerManager power;
    private String saver;
    private String rule;
    /** The notification says battery saver stops this recording once the screen is off. */
    private boolean warned;
    private final Handler later = new Handler(Looper.getMainLooper());
    private long lastReadingAt;
    private boolean gpsOn;
    private int inView;
    private int used;
    private int strongest;
    private long statusAt;

    /** The phone's own word on its GPS: whether it is on, and about once a second its satellites. */
    private final GnssStatus.Callback satellites = new GnssStatus.Callback() {
        @Override
        public void onStarted() {
            gpsOn = true;
        }

        @Override
        public void onStopped() {
            gpsOn = false;
        }

        @Override
        public void onSatelliteStatusChanged(GnssStatus status) {
            gpsOn = true;
            statusAt = SystemClock.elapsedRealtime();
            inView = status.getSatelliteCount();
            used = 0;
            strongest = 0;
            for (int i = 0; i < inView; i++) {
                if (status.usedInFix(i)) used++;
                strongest = Math.max(strongest, Math.round(status.getCn0DbHz(i)));
            }
        }
    };

    private final Runnable everyTenSeconds = new Runnable() {
        @Override
        public void run() {
            long now = SystemClock.elapsedRealtime();
            if (!resting || now - gpsAt >= REST_GPS_EVERY_MS) gps();
            if ((!resting && now - lastReadingAt > QUIET_MS) || now - beganAt > DAY_MS) {
                stopSelf();
                return;
            }
            later.postDelayed(this, GPS_EVERY_MS);
        }
    };

    /** Looks at the time also when no reading comes, indoors for one. */
    private final Runnable everySecond = new Runnable() {
        @Override
        public void run() {
            stillThere(SystemClock.elapsedRealtime());
            later.postDelayed(this, 1000);
        }
    };

    /** The phone was moved, by a ride or by hand. It tells once, then must be asked again. */
    private final TriggerEventListener moved = new TriggerEventListener() {
        @Override
        public void onTrigger(TriggerEvent told) {
            if (!resting) return;
            if (!blind) event("moved", "significantMotion");
            look();
        }
    };

    /**
     * Felt all the time while resting: the trigger above may stay silent on some phones, as it seems
     * to have on 1 Jan 2027 both on a walk and when driving off. The processor is on anyway.
     */
    private final SensorEventListener feeling = new SensorEventListener() {
        @Override
        public void onSensorChanged(SensorEvent felt) {
            if (!resting) return;
            boolean was = stirred;
            stirred = stir.add(SystemClock.elapsedRealtime(), felt.values[0], felt.values[1], felt.values[2]);
            if (!stirred) return;
            if (!was && !blind) event("moved", "accelerometer");
            look();
        }

        @Override
        public void onAccuracyChanged(Sensor sensor, int accuracy) {}
    };

    private final BroadcastReceiver screen = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            saving();
            if (PowerManager.ACTION_POWER_SAVE_MODE_CHANGED.equals(intent.getAction())) {
                // The rule may follow a moment after battery saver itself.
                later.postDelayed(RecorderService.this::saving, 3000);
                return;
            }
            if (PowerManager.ACTION_DEVICE_IDLE_MODE_CHANGED.equals(intent.getAction())) {
                event("deepSleep", power.isDeviceIdleMode() ? "on" : "off");
                return;
            }
            boolean off = Intent.ACTION_SCREEN_OFF.equals(intent.getAction());
            event(off ? "screenOff" : "screenOn", null);
            battery();
        }
    };

    static boolean isRunning() {
        return running != null;
    }

    static boolean isRunning(String name) {
        return name.equals(running);
    }

    static File file(Context context, String name) {
        return new File(context.getNoBackupFilesDir(), name + ".csv");
    }

    /** Stops this recording if it runs, and deletes what it wrote: the page has it, or it goes. */
    static boolean delete(Context context, String name) {
        ((NotificationManager) context.getSystemService(NOTIFICATION_SERVICE)).cancel(ENDED);
        synchronized (FILES) {
            if (isRunning(name)) {
                dropped = true;
                context.stopService(new Intent(context, RecorderService.class));
            }
            File file = file(context, name);
            return !file.exists() || file.delete();
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String button = intent == null ? null : intent.getAction();
        if (END.equals(button) || KEEP.equals(button)) {
            if (!isRunning()) stopSelf();
            else if (END.equals(button)) finish("endedByRider", R.string.recording_ended_by_rider);
            else keepOn();
            return START_NOT_STICKY;
        }
        if (isRunning()) return START_NOT_STICKY;
        if (intent != null && intent.getStringExtra(NAME) != null) name = intent.getStringExtra(NAME);
        dropped = false;
        try {
            ServiceCompat.startForeground(
                this,
                NOTIFICATION,
                notification(),
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION : 0
            );
            begin(intent);
        } catch (SecurityException | IllegalStateException | IllegalArgumentException refused) {
            event("refused", refused.getClass().getSimpleName());
            stopSelf();
        }
        // Android may not start location again without the rider: the page then says it stopped.
        return START_NOT_STICKY;
    }

    // The plugin asks for the permission first; without it this throws, and is caught above.
    @SuppressLint("MissingPermission")
    private void begin(Intent intent) {
        pace = pace();
        sensors = (SensorManager) getSystemService(SENSOR_SERVICE);
        motion = sensors.getDefaultSensor(Sensor.TYPE_SIGNIFICANT_MOTION);
        shaking = sensors.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
        locations = (LocationManager) getSystemService(LOCATION_SERVICE);
        listen(EVERY_MS);
        locations.registerGnssStatusCallback(satellites, later);
        power = (PowerManager) getSystemService(POWER_SERVICE);
        // The processor stays on to write each reading; the screen doesn't.
        awake = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "roadkin:recording");
        awake.acquire(DAY_MS + 60 * 60_000L);
        IntentFilter filter = new IntentFilter(Intent.ACTION_SCREEN_OFF);
        filter.addAction(Intent.ACTION_SCREEN_ON);
        filter.addAction(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED);
        filter.addAction(PowerManager.ACTION_DEVICE_IDLE_MODE_CHANGED);
        ContextCompat.registerReceiver(this, screen, filter, ContextCompat.RECEIVER_NOT_EXPORTED);
        running = name;
        beganAt = SystemClock.elapsedRealtime();
        anchorAt = beganAt;
        movingAt = beganAt;
        rodeAt = beganAt;
        // What the last one said is over with this one.
        ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).cancel(ENDED);
        event("started", Build.MANUFACTURER + " Android " + Build.VERSION.RELEASE);
        saving();
        event("batteryLimits", power.isIgnoringBatteryOptimizations(getPackageName()) ? "off" : "on");
        battery();
        lastReadingAt = SystemClock.elapsedRealtime();
        later.postDelayed(everyTenSeconds, GPS_EVERY_MS);
        later.postDelayed(everySecond, 1000);
        if (intent != null && intent.hasExtra(REST_SINCE)) {
            good = new Location(LocationManager.GPS_PROVIDER);
            good.setLatitude(intent.getDoubleExtra(REST_LAT, 0));
            good.setLongitude(intent.getDoubleExtra(REST_LON, 0));
            long clock = System.currentTimeMillis();
            long since = clock - intent.getLongExtra(REST_SINCE, 0);
            long heard = intent.getLongExtra(REST_HEARD, 0);
            if (heard > 0 && heard < clock) riding.add(heard, good.getLatitude(), good.getLongitude(), 0);
            rest(beganAt - Math.max(0, since));
            // Shut down meanwhile: the rider may be far away already.
            look();
        }
    }

    /** How often GPS is read from now on. */
    @SuppressLint("MissingPermission")
    private void listen(long everyMs) {
        locations.requestLocationUpdates(LocationManager.GPS_PROVIDER, everyMs, 0, this, Looper.getMainLooper());
    }

    /** Only a rider's ride rests. */
    private boolean isRide() {
        return name.startsWith(PhoneRecorderPlugin.RIDE);
    }

    /** What the time alone decides: a long stop begins, or it ends the ride. */
    private void stillThere(long now) {
        if (stopsWithScreenOff(power) || !locations.isProviderEnabled(LocationManager.GPS_PROVIDER)) blind = true;
        if (resting) {
            if (lookUntil != 0 && now > lookUntil) settle();
            boolean leaving = now - rodeAt < LOOK_MS / pace;
            if (now - restSince > REST_MS / pace && !leaving) finish("stoodStill", R.string.recording_ended_text);
            return;
        }
        // Without readings, as indoors, it is where the last one was, unless the phone held GPS back.
        if (isRide() && good != null && !blind) standing(now);
    }

    /**
     * At one spot, as far as is known, or only on foot: for long enough, a ride rests and the
     * recording test ends.
     */
    private void standing(long now) {
        long since = Math.max(isRide() ? Math.min(anchorAt, rodeAt) : anchorAt, movingAt);
        if (now - since <= (isRide() ? STILL_MS : TEST_STILL_MS) / pace) return;
        if (isRide()) rest(since);
        else finish("stoodStill", R.string.recording_ended_text);
    }

    private void rest(long since) {
        resting = true;
        restSince = since;
        long now = SystemClock.elapsedRealtime();
        long clock = System.currentTimeMillis();
        // Since when, and when the rider last rode: what came after that was on foot.
        event("resting", (clock - (now - since)) + " " + (clock - (now - rodeAt)));
        stir = new Stir();
        stirred = false;
        if (shaking != null) sensors.registerListener(feeling, shaking, FEEL_EVERY_US, later);
        settle();
        showNotification();
    }

    /** GPS only now and then, until something moves. */
    private void settle() {
        lookUntil = 0;
        settled = good;
        listen(Math.max(5000, REST_EVERY_MS / pace));
        if (motion != null) sensors.requestTriggerSensor(moved, motion);
    }

    /** Something moved: GPS every second from now on, and for a while after. */
    private void look() {
        boolean already = lookUntil != 0;
        lookUntil = SystemClock.elapsedRealtime() + Math.max(20_000, LOOK_MS / pace);
        if (!already) listen(EVERY_MS);
    }

    private void restOver(String how, String detail) {
        event(how, detail);
        resting = false;
        lookUntil = 0;
        feelNoMore();
        listen(EVERY_MS);
        showNotification();
    }

    private void feelNoMore() {
        if (motion != null) sensors.cancelTriggerSensor(moved, motion);
        sensors.unregisterListener(feeling);
    }

    /** "Keep recording": as before, and standing still is counted anew. */
    private void keepOn() {
        movingAt = SystemClock.elapsedRealtime();
        if (resting) restOver("keepOn", null);
    }

    private void finish(String how, int text) {
        event(how, null);
        later.removeCallbacks(everySecond);
        tellEnded(text);
        stopSelf();
    }

    /** debug.roadkin.pace, which only a computer connected to the phone can set. */
    private long pace() {
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) == 0) return 1;
        try (
            Scanner answer = new Scanner(Runtime.getRuntime().exec(new String[] { "getprop", "debug.roadkin.pace" }).getInputStream())
        ) {
            return answer.hasNextInt() ? Math.max(1, answer.nextInt()) : 1;
        } catch (IOException none) {
            return 1;
        }
    }

    @Override
    public void onLocationChanged(Location location) {
        long now = SystemClock.elapsedRealtime();
        lastReadingAt = now;
        // When the reading was taken, on the phone's own clock, also if it came late.
        long at = System.currentTimeMillis() - (now - location.getElapsedRealtimeNanos() / 1_000_000L);
        write(
            String.format(
                Locale.ROOT,
                "P,%d,%.6f,%.6f,%d\n",
                at,
                location.getLatitude(),
                location.getLongitude(),
                location.hasAccuracy() ? Math.round(location.getAccuracy()) : 999
            )
        );
        if (now - batteryAt > BATTERY_EVERY_MS) battery();
        if (!location.hasAccuracy() || location.getAccuracy() > STILL_ACCURACY_M) return;
        blind = false;
        good = location;
        long rodeBefore = riding.fastAt();
        boolean rides = riding.add(at, location.getLatitude(), location.getLongitude(), location.getAccuracy());
        boolean fast = riding.fastAt() != rodeBefore;
        if (fast) rodeAt = now;
        if (resting) {
            whileResting(location, now, rides, fast);
        } else if (anchor == null || anchor.distanceTo(location) > STILL_M) {
            anchor = location;
            anchorAt = now;
        } else {
            standing(now);
        }
    }

    private void whileResting(Location location, long now, boolean rides, boolean fast) {
        if (rides) {
            anchor = location;
            anchorAt = now;
            restOver("movingOn", String.valueOf(riding.began()));
        } else if (fast || (lookUntil == 0 && settled.distanceTo(location) > LOOK_M + location.getAccuracy())) {
            look();
        }
    }

    @Override
    public void onProviderDisabled(String provider) {
        event("gpsOff", null);
    }

    @Override
    public void onProviderEnabled(String provider) {
        event("gpsOn", null);
    }

    @Override
    public void onDestroy() {
        if (isRunning()) {
            locations.removeUpdates(this);
            locations.unregisterGnssStatusCallback(satellites);
            unregisterReceiver(screen);
            later.removeCallbacksAndMessages(null);
            feelNoMore();
            saving();
            if (awake.isHeld()) awake.release();
            battery();
            event("stopped", null);
            running = null;
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    /** Battery saver, and what the phone then does with location: written when either is new. */
    private void saving() {
        String nowSaver = power.isPowerSaveMode() ? "on" : "off";
        String nowRule = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? String.valueOf(power.getLocationPowerSaveMode()) : "unknown";
        if (!nowSaver.equals(saver)) event("batterySaver", nowSaver);
        if (!nowRule.equals(rule)) event("locationRule", nowRule);
        saver = nowSaver;
        rule = nowRule;
        boolean nowWarned = stopsWithScreenOff(power);
        if (nowWarned == warned) return;
        warned = nowWarned;
        showNotification();
    }

    /**
     * Battery saver is on, and this phone's rule then stops or holds back GPS with the screen off,
     * for a recorder like this one too: rules 1, 2 and 4. Under 0 and 3 it records. A rule that
     * can't be read (Android 8) counts as one that stops it.
     */
    static boolean stopsWithScreenOff(PowerManager power) {
        if (!power.isPowerSaveMode()) return false;
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return true;
        int mode = power.getLocationPowerSaveMode();
        return mode != PowerManager.LOCATION_MODE_NO_CHANGE && mode != PowerManager.LOCATION_MODE_FOREGROUND_ONLY;
    }

    /**
     * What tells weak GPS from a paused one: GPS on (1) or off; satellites in view and used, and the
     * strongest signal (dB-Hz), as last told; seconds since that was told (-1: never); seconds since
     * Android itself last had a GPS position (-1: never); deep sleep; seconds since a reading came.
     */
    @SuppressLint("MissingPermission")
    private void gps() {
        long now = SystemClock.elapsedRealtime();
        gpsAt = now;
        Location last = locations.getLastKnownLocation(LocationManager.GPS_PROVIDER);
        write(
            String.format(
                Locale.ROOT,
                "G,%d,%d,%d,%d,%d,%d,%d,%d,%d\n",
                System.currentTimeMillis(),
                gpsOn ? 1 : 0,
                inView,
                used,
                strongest,
                statusAt == 0 ? -1 : (now - statusAt) / 1000,
                last == null ? -1 : (now - last.getElapsedRealtimeNanos() / 1_000_000L) / 1000,
                power.isDeviceIdleMode() ? 1 : 0,
                (now - lastReadingAt) / 1000
            )
        );
    }

    private void battery() {
        batteryAt = SystemClock.elapsedRealtime();
        BatteryManager battery = (BatteryManager) getSystemService(BATTERY_SERVICE);
        int level = battery.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY);
        event("battery", level + (battery.isCharging() ? " charging" : ""));
    }

    private void event(String kind, String detail) {
        write("E," + System.currentTimeMillis() + "," + kind + (detail == null ? "" : "," + detail.replaceAll("[,\\n]", " ")) + "\n");
    }

    private void write(String line) {
        synchronized (FILES) {
            if (dropped) return;
            try (FileOutputStream out = new FileOutputStream(file(this, name), true)) {
                out.write(line.getBytes(StandardCharsets.UTF_8));
            } catch (IOException full) {
                // Nothing more to do: the missing readings show as a gap.
            }
        }
    }

    /** It ended by itself, maybe with the phone locked: said without a sound, gone when tapped. */
    private void tellEnded(int text) {
        NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        manager.notify(
            ENDED,
            new NotificationCompat.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_recording)
                .setContentTitle(getString(R.string.recording_ended_title))
                .setContentText(getString(text))
                .setStyle(new NotificationCompat.BigTextStyle().bigText(getString(text)))
                .setContentIntent(openApp())
                .setAutoCancel(true)
                .setSilent(true)
                .build()
        );
    }

    private PendingIntent openApp() {
        Intent open = new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE);
    }

    private void showNotification() {
        ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).notify(NOTIFICATION, notification());
    }

    private PendingIntent button(String action) {
        Intent pressed = new Intent(this, RecorderService.class).setAction(action);
        return PendingIntent.getService(this, 0, pressed, PendingIntent.FLAG_IMMUTABLE);
    }

    private Notification notification() {
        NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        manager.createNotificationChannel(
            new NotificationChannel(CHANNEL, getString(R.string.recording_channel), NotificationManager.IMPORTANCE_LOW)
        );
        int title = resting ? R.string.recording_resting_title : warned ? R.string.recording_saver_title : R.string.recording_title;
        int text = warned ? R.string.recording_saver_text : resting ? R.string.recording_resting_text : R.string.recording_text;
        NotificationCompat.Builder shown = new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_recording)
            .setContentTitle(getString(title))
            .setContentText(getString(text))
            .setStyle(new NotificationCompat.BigTextStyle().bigText(getString(text)))
            .setContentIntent(openApp())
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setOngoing(true)
            .setSilent(true)
            .setOnlyAlertOnce(true);
        if (resting) {
            shown.addAction(0, getString(R.string.recording_end), button(END));
            shown.addAction(0, getString(R.string.recording_keep), button(KEEP));
        }
        return shown.build();
    }
}
