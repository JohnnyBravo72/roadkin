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

    /** A new recording: the old file goes, unless resume. Asks for the permissions it needs. */
    @PluginMethod
    public void start(PluginCall call) {
        if (getPermissionState("location") != PermissionState.GRANTED) {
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
        if (asks && getPermissionState("notifications") == PermissionState.PROMPT) {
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
        LocationManager locations = (LocationManager) context.getSystemService(Context.LOCATION_SERVICE);
        if (!locations.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
            call.reject("GPS is off", "gpsOff");
            return;
        }
        File file = RecorderService.file(context);
        if (!call.getBoolean("resume", false) && !RecorderService.isRunning() && file.exists() && !file.delete()) {
            call.reject("The last recording can't be deleted", "file");
            return;
        }
        try {
            ContextCompat.startForegroundService(context, new Intent(context, RecorderService.class));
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
        getContext().stopService(new Intent(getContext(), RecorderService.class));
        call.resolve();
    }

    /** The lines written since `from` (a place in the file), only whole ones, and where they end. */
    @PluginMethod
    public void read(PluginCall call) {
        long from = call.getInt("from", 0);
        JSObject answer = new JSObject();
        answer.put("running", RecorderService.isRunning());
        String text = "";
        long next = from;
        File file = RecorderService.file(getContext());
        if (file.exists()) {
            try (RandomAccessFile in = new RandomAccessFile(file, "r")) {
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
        getContext().stopService(new Intent(getContext(), RecorderService.class));
        File file = RecorderService.file(getContext());
        if (file.exists() && !file.delete()) {
            call.reject("The recording can't be deleted", "file");
            return;
        }
        call.resolve();
    }
}
