package lv.roadkin.app;

import android.os.Bundle;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.lifecycle.Lifecycle;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(PhoneRecorderPlugin.class);
        registerPlugin(AppPlugin.class);
        registerPlugin(PushPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        getBridge().addWebViewListener(
            new WebViewListener() {
                /**
                 * Android took the page's memory back, or the page crashed. Without this the whole app
                 * would end, and a running recording with it: only the page goes, and opens again.
                 */
                @Override
                public boolean onRenderProcessGone(WebView webView, RenderProcessGoneDetail detail) {
                    if (getLifecycle().getCurrentState().isAtLeast(Lifecycle.State.STARTED)) recreate();
                    else finish();
                    return true;
                }
            }
        );
        getOnBackPressedDispatcher().addCallback(
            this,
            new OnBackPressedCallback(true) {
                /** Back closes a sheet or goes one screen back; on the first one it leaves the app, which stays open behind. */
                @Override
                public void handleOnBackPressed() {
                    WebView page = getBridge().getWebView();
                    if (page.canGoBack()) page.goBack();
                    else moveTaskToBack(true);
                }
            }
        );
    }
}
