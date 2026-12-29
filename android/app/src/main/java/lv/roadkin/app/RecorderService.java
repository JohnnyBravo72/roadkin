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
 * The file is kept out of backups, and is deleted when the page clears the recording.
 * No speed is read or written (RK-150).
 */
public class RecorderService extends Service implements LocationListener {

    private static final String CHANNEL = "recording";
    private static final int NOTIFICATION = 1;
    private static final long EVERY_MS = 1000;
    /** Standing this long within this many metres ends it by itself: a parked, forgotten phone. */
    private static final long STILL_MS = 60 * 60_000L;
    private static final float STILL_M = 100;
    private static final long BATTERY_EVERY_MS = 5 * 60_000L;
    private static final long GPS_EVERY_MS = 10_000;

    private static volatile boolean running = false;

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
        return running;
    }

    static File file(Context context) {
        return new File(context.getNoBackupFilesDir(), "recording.csv");
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (running) return START_NOT_STICKY;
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
        awake.acquire(12 * 60 * 60_000L);
        IntentFilter filter = new IntentFilter(Intent.ACTION_SCREEN_OFF);
        filter.addAction(Intent.ACTION_SCREEN_ON);
        filter.addAction(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED);
        filter.addAction(PowerManager.ACTION_DEVICE_IDLE_MODE_CHANGED);
        ContextCompat.registerReceiver(this, screen, filter, ContextCompat.RECEIVER_NOT_EXPORTED);
        running = true;
        anchorAt = SystemClock.elapsedRealtime();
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
        if (anchor == null || anchor.distanceTo(location) > STILL_M) {
            anchor = location;
            anchorAt = now;
        } else if (now - anchorAt > STILL_MS) {
            event("stoodStill", null);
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
        if (running) {
            locations.removeUpdates(this);
            locations.unregisterGnssStatusCallback(satellites);
            unregisterReceiver(screen);
            later.removeCallbacksAndMessages(null);
            saving();
            if (awake.isHeld()) awake.release();
            battery();
            event("stopped", null);
            running = false;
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

    private synchronized void write(String line) {
        try (FileOutputStream out = new FileOutputStream(file(this), true)) {
            out.write(line.getBytes(StandardCharsets.UTF_8));
        } catch (IOException full) {
            // Nothing more to do: the missing readings show as a gap.
        }
    }

    private Notification notification() {
        NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        manager.createNotificationChannel(
            new NotificationChannel(CHANNEL, getString(R.string.recording_channel), NotificationManager.IMPORTANCE_LOW)
        );
        Intent open = new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_recording)
            .setContentTitle(getString(warned ? R.string.recording_saver_title : R.string.recording_title))
            .setContentText(getString(warned ? R.string.recording_saver_text : R.string.recording_text))
            .setStyle(
                new NotificationCompat.BigTextStyle().bigText(
                    getString(warned ? R.string.recording_saver_text : R.string.recording_text)
                )
            )
            .setContentIntent(PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE))
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setOngoing(true)
            .setSilent(true)
            .setOnlyAlertOnce(true)
            .build();
    }
}
