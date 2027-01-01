package lv.roadkin.app;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.location.LocationManager;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.Set;

/** What the page may ask of the recorder (src/features/recording/phoneRecorder.ts). */
@CapacitorPlugin(
    name = "PhoneRecorder",
    permissions = {
        @Permission(
            alias = "location",
            strings = { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION }
        ),
        @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
    }
)
public class PhoneRecorderPlugin extends Plugin {

    /** The most one answer carries; the page asks again until it has everything. */
    private static final int CHUNK = 256 * 1024;

    /** A ride's files start with this; the recording test's doesn't. */
    static final String RIDE = "ride-";
    private static final String TEST = "recording";

    /** Which recording the page means: the test's, or a ride's by its id. Null: no such name. */
    private String name(PluginCall call) {
        String ride = call.getString("ride");
        if (ride == null) return TEST;
        if (ride.matches("[A-Za-z0-9-]{1,64}")) return RIDE + ride;
        call.reject("Not a ride's id", "file");
        return null;
    }

    /**
     * A new recording: the old file goes, unless resume. Asks for the permissions it needs, unless
     * quietly: carrying on by itself never puts a question on the screen.
     */
    @PluginMethod
    public void start(PluginCall call) {
        if (getPermissionState("location") != PermissionState.GRANTED) {
            if (call.getBoolean("quietly", false)) {
                call.reject("Location refused", "denied");
                return;
            }
            requestPermissionForAlias("location", call, "afterLocation");
        } else {
            askForNotifications(call);
        }
    }

    @PermissionCallback
    private void afterLocation(PluginCall call) {
        if (getPermissionState("location") != PermissionState.GRANTED) {
            call.reject("Location refused", "denied");
        } else {
            askForNotifications(call);
        }
    }

    private void askForNotifications(PluginCall call) {
        boolean asks = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU;
        if (asks && !call.getBoolean("quietly", false) && getPermissionState("notifications") == PermissionState.PROMPT) {
            requestPermissionForAlias("notifications", call, "afterNotifications");
        } else {
            begin(call);
        }
    }

    /** Refused is fine: it records all the same, only its notification stays hidden. */
    @PermissionCallback
    private void afterNotifications(PluginCall call) {
        begin(call);
    }

    private void begin(PluginCall call) {
        Context context = getContext();
        String name = name(call);
        if (name == null) return;
        if (RecorderService.isRunning(name)) {
            call.resolve();
            return;
        }
        if (RecorderService.isRunning()) {
            call.reject("Another recording runs", "busy");
            return;
        }
        LocationManager locations = (LocationManager) context.getSystemService(Context.LOCATION_SERVICE);
        if (!locations.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
            call.reject("GPS is off", "gpsOff");
            return;
        }
        if (!call.getBoolean("resume", false) && !RecorderService.delete(context, name)) {
            call.reject("The last recording can't be deleted", "file");
            return;
        }
        try {
            Intent recorder = new Intent(context, RecorderService.class)
                .putExtra(RecorderService.NAME, name)
                .putExtra(RecorderService.STILL_MINUTES, call.getInt("stillMinutes", 60));
            JSObject rest = call.getObject("rest");
            if (rest != null) {
                recorder
                    .putExtra(RecorderService.REST_SINCE, rest.optLong("since"))
                    .putExtra(RecorderService.REST_HEARD, rest.optLong("heard"))
                    .putExtra(RecorderService.REST_LAT, rest.optDouble("lat"))
                    .putExtra(RecorderService.REST_LON, rest.optDouble("lon"));
            }
            ContextCompat.startForegroundService(context, recorder);
            call.resolve();
        } catch (RuntimeException refused) {
            call.reject(refused.getClass().getSimpleName(), "refused");
        }
    }

    /** Whether battery saver would stop a recording once the screen is off, on this phone. */
    @PluginMethod
    public void saver(PluginCall call) {
        PowerManager power = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
        JSObject answer = new JSObject();
        answer.put("stops", RecorderService.stopsWithScreenOff(power));
        call.resolve(answer);
    }

    /** The phone's battery saver page; its settings where the phone has no such page. */
    @PluginMethod
    public void openSaver(PluginCall call) {
        try {
            getActivity().startActivity(new Intent(Settings.ACTION_BATTERY_SAVER_SETTINGS));
        } catch (ActivityNotFoundException | SecurityException none) {
            getActivity().startActivity(new Intent(Settings.ACTION_SETTINGS));
        }
        call.resolve();
    }

    /** Tells the page that the app is in front again, back from the phone's settings for one. */
    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        getBridge().triggerWindowJSEvent("appInFront");
    }

    @PluginMethod
    public void stop(PluginCall call) {
        String name = name(call);
        if (name == null) return;
        if (RecorderService.isRunning(name)) getContext().stopService(new Intent(getContext(), RecorderService.class));
        call.resolve();
    }

    /** The rider said "Keep recording": no more resting, and standing still is counted from now. */
    @PluginMethod
    public void keepGoing(PluginCall call) {
        String name = name(call);
        if (name == null) return;
        if (RecorderService.isRunning(name)) {
            getContext().startService(new Intent(getContext(), RecorderService.class).setAction(RecorderService.KEEP));
        }
        call.resolve();
    }

    /** Deletes the files of every ride but these, and stops one that still records. */
    @PluginMethod
    public void tidy(PluginCall call) {
        JSArray keep = call.getArray("keep");
        File[] files = getContext().getNoBackupFilesDir().listFiles();
        if (keep == null || files == null) {
            call.reject("Nothing to tidy", "file");
            return;
        }
        Set<String> kept = new HashSet<>();
        for (int i = 0; i < keep.length(); i++) kept.add(RIDE + keep.optString(i));
        for (File file : files) {
            String found = file.getName();
            if (!found.startsWith(RIDE) || !found.endsWith(".csv")) continue;
            String name = found.substring(0, found.length() - ".csv".length());
            if (!kept.contains(name)) RecorderService.delete(getContext(), name);
        }
        call.resolve();
    }

    /** The lines written since `from` (a place in the file), only whole ones, and where they end. */
    @PluginMethod
    public void read(PluginCall call) {
        long from = call.getInt("from", 0);
        String name = name(call);
        if (name == null) return;
        JSObject answer = new JSObject();
        // Asked before reading: once it isn't running, everything it wrote is in the answer.
        answer.put("running", RecorderService.isRunning(name));
        String text = "";
        long next = from;
        File file = RecorderService.file(getContext(), name);
        if (file.exists()) {
            try (RandomAccessFile in = new RandomAccessFile(file, "r")) {
                // Deleted and written anew since the last time.
                if (in.length() < from) {
                    from = 0;
                    next = 0;
                }
                long left = in.length() - from;
                if (left > 0) {
                    byte[] bytes = new byte[(int) Math.min(left, CHUNK)];
                    in.seek(from);
                    in.readFully(bytes);
                    int end = bytes.length;
                    while (end > 0 && bytes[end - 1] != '\n') end--;
                    text = new String(bytes, 0, end, StandardCharsets.UTF_8);
                    next = from + end;
                }
            } catch (IOException broken) {
                call.reject("The recording can't be read", "file");
                return;
            }
        }
        answer.put("text", text);
        answer.put("next", next);
        call.resolve(answer);
    }

    @PluginMethod
    public void clear(PluginCall call) {
        String name = name(call);
        if (name == null) return;
        if (!RecorderService.delete(getContext(), name)) {
            call.reject("The recording can't be deleted", "file");
            return;
        }
        call.resolve();
    }
}
