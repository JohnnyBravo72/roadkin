package lv.roadkin.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.util.Log;
import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import org.json.JSONObject;

/**
 * Notifications in the app (docs/NATIVE_APP_PLAN.md, N6). Google hands over a sealed message; it is
 * opened here (PushKeys) and shown, also with the app closed. What may be sent when, and that only
 * safety alerts come while riding, is decided on the server (supabase/functions/notify).
 */
public class PushMessages extends FirebaseMessagingService {

    /** The screen a notification opens (MainActivity's intent, read by PushPlugin). */
    static final String PATH = "lv.roadkin.app.path";
    private static final String SOS = "sos";
    private static final String OTHER = "other";
    private static final int ID = 10;

    @Override
    public void onMessageReceived(@NonNull RemoteMessage sealed) {
        String text = sealed.getData().get("m");
        // Turned off here: one that was already on its way isn't for this rider any more.
        if (text == null || !PushKeys.on(this)) return;
        try {
            show(this, new JSONObject(PushKeys.open(this, text)));
        } catch (Exception unreadable) {
            // Sealed for keys this phone no longer has. Never what it was.
            Log.w("RoadKin", "A notification couldn't be opened");
        }
    }

    static void show(Context context, JSONObject message) {
        NotificationManager manager = (NotificationManager) context.getSystemService(NOTIFICATION_SERVICE);
        boolean sos = message.optBoolean("sos");
        channels(context, manager);
        String path = message.optString("path");
        String tag = message.optString("tag", path);
        Intent open = new Intent(context, MainActivity.class)
            .setAction("open:" + tag)
            .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra(PATH, path);
        String body = message.optString("body");
        manager.notify(
            tag,
            ID,
            new NotificationCompat.Builder(context, sos ? SOS : OTHER)
                .setSmallIcon(R.drawable.ic_recording)
                .setContentTitle(context.getString(R.string.app_name))
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setContentIntent(
                    PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT)
                )
                // On a locked phone Android shows it as the rider set it: whole, or only that there is one.
                .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                .setPriority(sos ? NotificationCompat.PRIORITY_HIGH : NotificationCompat.PRIORITY_DEFAULT)
                .setAutoCancel(true)
                .build()
        );
    }

    /** Two, so that a rider who silences the rest in the phone's settings still hears an SOS. */
    private static void channels(Context context, NotificationManager manager) {
        NotificationChannel sos = new NotificationChannel(
            SOS,
            context.getString(R.string.push_sos),
            NotificationManager.IMPORTANCE_HIGH
        );
        sos.enableVibration(true);
        sos.setVibrationPattern(new long[] { 0, 600, 300, 600, 300, 600 });
        manager.createNotificationChannel(sos);
        manager.createNotificationChannel(
            new NotificationChannel(OTHER, context.getString(R.string.push_other), NotificationManager.IMPORTANCE_DEFAULT)
        );
    }
}
