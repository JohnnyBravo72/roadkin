package lv.roadkin.app;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(PhoneRecorderPlugin.class);
        registerPlugin(AppPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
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
