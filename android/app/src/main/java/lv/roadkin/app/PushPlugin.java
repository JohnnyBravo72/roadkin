package lv.roadkin.app;

import android.Manifest;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.firebase.FirebaseApp;
import com.google.firebase.messaging.FirebaseMessaging;
import java.security.GeneralSecurityException;
import org.json.JSONException;
import org.json.JSONObject;

/** What the page may ask about this phone's notifications (src/features/push/appPhone.ts). */
@CapacitorPlugin(
    name = "RoadKinPush",
    permissions = { @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }) }
)
public class PushPlugin extends Plugin {

    /** The screen of a tapped notification, until the page has taken it. */
    private String path;

    /** This build knows a Firebase project; without one the app offers no notifications. */
    private boolean available() {
        return !FirebaseApp.getApps(getContext()).isEmpty();
    }

    /** granted, denied (only the phone's settings can change it) or prompt. */
    private String allowed() {
        NotificationManager manager = (NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager.areNotificationsEnabled()) return "granted";
        boolean asks = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU;
        PermissionState state = asks ? getPermissionState("notifications") : PermissionState.DENIED;
        return state == PermissionState.PROMPT || state == PermissionState.PROMPT_WITH_RATIONALE ? "prompt" : "denied";
    }

    @PluginMethod
    public void state(PluginCall call) {
        JSObject answer = new JSObject();
        answer.put("available", available());
        answer.put("allowed", allowed());
        answer.put("on", PushKeys.on(getContext()));
        call.resolve(answer);
    }

    /** Asks the rider if the phone has to, then gets this app's address from Google. */
    @PluginMethod
    public void start(PluginCall call) {
        if ("prompt".equals(allowed())) requestPermissionForAlias("notifications", call, "afterAsking");
        else afterAsking(call);
    }

    @PermissionCallback
    private void afterAsking(PluginCall call) {
        if (!"granted".equals(allowed())) {
            call.reject("Notifications refused", "denied");
            return;
        }
        try {
            PushKeys.make(getContext());
        } catch (GeneralSecurityException none) {
            call.reject("No keys", "failed");
            return;
        }
        current(call);
    }

    /** This phone's address and keys, for the server to keep; empty while notifications are off. */
    @PluginMethod
    public void current(PluginCall call) {
        if (!available() || !PushKeys.on(getContext())) {
            call.resolve();
            return;
        }
        FirebaseMessaging.getInstance()
            .getToken()
            .addOnCompleteListener((task) -> {
                if (!task.isSuccessful()) {
                    call.reject("No address from Google", "failed");
                    return;
                }
                JSObject answer = new JSObject();
                answer.put("token", task.getResult());
                answer.put("p256dh", PushKeys.publicKey(getContext()));
                answer.put("auth", PushKeys.auth(getContext()));
                call.resolve(answer);
            });
    }

    /** A new address: Google called the last one gone. */
    @PluginMethod
    public void renew(PluginCall call) {
        if (!available() || !PushKeys.on(getContext())) {
            call.resolve();
            return;
        }
        FirebaseMessaging.getInstance()
            .deleteToken()
            .addOnCompleteListener((task) -> {
                if (task.isSuccessful()) current(call);
                else call.reject("No address from Google", "failed");
            });
    }

    /** Off: without a network too, as nothing can be opened without the keys. */
    @PluginMethod
    public void end(PluginCall call) {
        boolean was = PushKeys.on(getContext());
        PushKeys.forget(getContext());
        if (was && available()) FirebaseMessaging.getInstance().deleteToken();
        call.resolve();
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        String to = intent.getStringExtra(PushMessages.PATH);
        // Once only: Android hands the same one out again when it rebuilds the screen.
        intent.removeExtra(PushMessages.PATH);
        if (to == null || (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        path = to;
        getBridge().triggerWindowJSEvent("notificationOpened");
    }

    /** The screen to open, once. The page goes there itself: a new load could end an SOS's screen. */
    @PluginMethod
    public void takePath(PluginCall call) {
        JSObject answer = new JSObject();
        if (path != null) answer.put("path", path);
        path = null;
        call.resolve(answer);
    }

    /** Test builds only (e2e-android/push.ts): what Google would deliver, sealed or as it reads. */
    @PluginMethod
    public void pretend(PluginCall call) throws JSONException, GeneralSecurityException {
        if (!getContext().getPackageName().endsWith(".test")) {
            call.reject("Not in a test build");
            return;
        }
        PushKeys.make(getContext());
        String sealed = call.getString("sealed");
        JSObject answer = new JSObject();
        answer.put("p256dh", PushKeys.publicKey(getContext()));
        answer.put("auth", PushKeys.auth(getContext()));
        if (sealed != null) PushMessages.show(getContext(), new JSONObject(PushKeys.open(getContext(), sealed)));
        call.resolve(answer);
    }
}
