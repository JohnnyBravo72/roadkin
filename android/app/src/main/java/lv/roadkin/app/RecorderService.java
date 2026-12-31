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
import android.content.pm.ServiceInfo;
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
 * No speed is read or written (RK-150).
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
    private static final long DAY_MS = 24 * 60 * 60_000L;
    /** Which recording, and how long without moving ends it: the rider's setting. */
    static final String NAME = "name";
    static final String STILL_MINUTES = "stillMinutes";
    private static final int ENDED = 2;
    private static final long BATTERY_EVERY_MS = 5 * 60_000L;
    private static final long GPS_EVERY_MS = 10_000;

    /** The recording that runs, or null. */
    private static volatile String running = null;
    /** The rider said "Keep recording": standing still counts from then. */
    private static volatile long movingAt = 0;
    /** Its file was deleted while it ran: it writes no more. */
    private static volatile boolean dropped = false;
    private static final Object FILES = new Object();

    private String name = "";
    private long stillMs = 60 * 60_000L;
    private long beganAt;

    private LocationManager locations;
    private PowerManager.WakeLock awake;
    private Location anchor;
    private long anchorAt;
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
            gps();
            long now = SystemClock.elapsedRealtime();
            if (now - lastReadingAt > QUIET_MS || now - beganAt > DAY_MS) {
                stopSelf();
                return;
            }
            later.postDelayed(this, GPS_EVERY_MS);
        }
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

    static void keepGoing() {
        movingAt = SystemClock.elapsedRealtime();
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
        if (isRunning()) return START_NOT_STICKY;
        if (intent != null && intent.getStringExtra(NAME) != null) name = intent.getStringExtra(NAME);
        if (intent != null) stillMs = intent.getIntExtra(STILL_MINUTES, 60) * 60_000L;
        dropped = false;
        try {
            ServiceCompat.startForeground(
                this,
                NOTIFICATION,
                notification(),
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION : 0
            );
            begin();
        } catch (SecurityException | IllegalStateException | IllegalArgumentException refused) {
            event("refused", refused.getClass().getSimpleName());
            stopSelf();
        }
        // Android may not start location again without the rider: the page then says it stopped.
        return START_NOT_STICKY;
    }

    // The plugin asks for the permission first; without it this throws, and is caught above.
    @SuppressLint("MissingPermission")
    private void begin() {
        locations = (LocationManager) getSystemService(LOCATION_SERVICE);
        locations.requestLocationUpdates(LocationManager.GPS_PROVIDER, EVERY_MS, 0, this, Looper.getMainLooper());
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
        // What the last one said is over with this one.
        ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).cancel(ENDED);
        event("started", Build.MANUFACTURER + " Android " + Build.VERSION.RELEASE);
        saving();
        event("batteryLimits", power.isIgnoringBatteryOptimizations(getPackageName()) ? "off" : "on");
        battery();
        lastReadingAt = SystemClock.elapsedRealtime();
        later.postDelayed(everyTenSeconds, GPS_EVERY_MS);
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
        if (anchor == null || anchor.distanceTo(location) > STILL_M) {
            anchor = location;
            anchorAt = now;
        } else if (now - Math.max(anchorAt, movingAt) > stillMs) {
            event("stoodStill", null);
            tellEnded();
            stopSelf();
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
        ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).notify(NOTIFICATION, notification());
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
    private void tellEnded() {
        NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        manager.notify(
            ENDED,
            new NotificationCompat.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_recording)
                .setContentTitle(getString(R.string.recording_ended_title))
                .setContentText(getString(R.string.recording_ended_text))
                .setStyle(new NotificationCompat.BigTextStyle().bigText(getString(R.string.recording_ended_text)))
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

    private Notification notification() {
        NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        manager.createNotificationChannel(
            new NotificationChannel(CHANNEL, getString(R.string.recording_channel), NotificationManager.IMPORTANCE_LOW)
        );
        return new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_recording)
            .setContentTitle(getString(warned ? R.string.recording_saver_title : R.string.recording_title))
            .setContentText(getString(warned ? R.string.recording_saver_text : R.string.recording_text))
            .setStyle(
                new NotificationCompat.BigTextStyle().bigText(
                    getString(warned ? R.string.recording_saver_text : R.string.recording_text)
                )
            )
            .setContentIntent(openApp())
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setOngoing(true)
            .setSilent(true)
            .setOnlyAlertOnce(true)
            .build();
    }
}
