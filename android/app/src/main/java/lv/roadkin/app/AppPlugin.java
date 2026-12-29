package lv.roadkin.app;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import org.json.JSONObject;

/**
 * What a browser does for a web page and an app has to do itself (src/lib/nativeApp.ts): links that
 * open RoadKin, sharing, and saving a file.
 */
@CapacitorPlugin(name = "RoadKinApp")
public class AppPlugin extends Plugin {

    /** The web app's address: its links open the same screen here. */
    private static final String WEB_HOST = "johnnybravo72.github.io";
    private static final String WEB_PATH = "/roadkin/";

    /** The page has been opened once; before that a link replaces the first screen. */
    private boolean opened = false;

    /** The link that opened the app: Google's way back after signing in, or a RoadKin link. */
    @Override
    protected void handleOnNewIntent(Intent intent) {
        boolean first = !opened;
        opened = true;
        boolean again = (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
        String screen = again ? null : screenOf(intent.getData());
        if (screen == null) return;
        // Once only: Android hands the same link out again when it rebuilds the screen.
        intent.setData(null);
        String address = getBridge().getLocalUrl() + screen;
        if (first) {
            getBridge().getWebView().post(() -> getBridge().getWebView().loadUrl(address));
            return;
        }
        // As on the web, where a link always loads the page anew; one that differs only after # wouldn't.
        getBridge()
            .getWebView()
            .evaluateJavascript(
                "(function(to){var u=new URL(to),l=location,same=u.pathname+u.search===l.pathname+l.search;l.assign(to);if(same)l.reload()})(" +
                    JSONObject.quote(address) +
                    ")",
                null
            );
    }

    /** "/sign-in?code=…" from "lv.roadkin.app://sign-in?code=…" or from a link to the web app; else null. */
    private String screenOf(Uri link) {
        if (link == null || link.getScheme() == null) return null;
        String path = link.getEncodedPath() == null ? "" : link.getEncodedPath();
        if (link.getScheme().equals(getContext().getPackageName())) {
            path = "/" + (link.getEncodedAuthority() == null ? "" : link.getEncodedAuthority()) + path;
        } else if ("https".equals(link.getScheme()) && WEB_HOST.equals(link.getHost()) && (path + "/").startsWith(WEB_PATH)) {
            path = path.length() < WEB_PATH.length() ? "/" : path.substring(WEB_PATH.length() - 1);
        } else {
            return null;
        }
        String query = link.getEncodedQuery();
        String fragment = link.getEncodedFragment();
        return path + (query == null ? "" : "?" + query) + (fragment == null ? "" : "#" + fragment);
    }

    /** Where Google sends the rider back to: this app, by its own id. */
    @PluginMethod
    public void scheme(PluginCall call) {
        JSObject answer = new JSObject();
        answer.put("scheme", getContext().getPackageName());
        call.resolve(answer);
    }

    /** Android's share sheet: a text, or a file with one. */
    @PluginMethod
    public void share(PluginCall call) {
        Intent send = new Intent(Intent.ACTION_SEND);
        String text = call.getString("text", "");
        if (!text.isEmpty()) send.putExtra(Intent.EXTRA_TEXT, text);
        send.setType("text/plain");
        String data = call.getString("data");
        if (data != null) {
            try {
                Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".files", keep(call, data));
                send.setType(call.getString("type", "application/octet-stream"));
                send.putExtra(Intent.EXTRA_STREAM, uri);
                // The clip carries the permission to read it to the app the rider picks.
                send.setClipData(ClipData.newRawUri(null, uri));
                send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            } catch (IOException | IllegalArgumentException broken) {
                call.reject("The file can't be shared", "file");
                return;
            }
        }
        getActivity().startActivity(Intent.createChooser(send, null));
        call.resolve();
    }

    /** One shared file at a time stays in the app's cache, where the other app reads it. */
    private File keep(PluginCall call, String data) throws IOException {
        File folder = new File(getContext().getCacheDir(), "shared");
        if (!folder.exists() && !folder.mkdirs()) throw new IOException("No folder");
        File[] old = folder.listFiles();
        if (old != null) for (File file : old) file.delete();
        File file = new File(folder, call.getString("name", "roadkin").replaceAll("[^\\p{L}\\p{N}._-]", "-"));
        try (OutputStream out = new FileOutputStream(file)) {
            out.write(Base64.decode(data, Base64.DEFAULT));
        }
        return file;
    }

    /** Android's own "save as": the rider picks where. */
    @PluginMethod
    public void save(PluginCall call) {
        Intent create = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(call.getString("type", "application/octet-stream"))
            .putExtra(Intent.EXTRA_TITLE, call.getString("name", "roadkin"));
        startActivityForResult(call, create, "saved");
    }

    @ActivityCallback
    private void saved(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent picked = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || picked == null || picked.getData() == null) {
            call.resolve();
            return;
        }
        try (OutputStream out = getContext().getContentResolver().openOutputStream(picked.getData())) {
            if (out == null) throw new IOException("Nowhere to write");
            out.write(Base64.decode(call.getString("data", ""), Base64.DEFAULT));
            call.resolve();
        } catch (IOException | IllegalArgumentException | SecurityException broken) {
            call.reject("The file can't be saved", "file");
        }
    }
}
