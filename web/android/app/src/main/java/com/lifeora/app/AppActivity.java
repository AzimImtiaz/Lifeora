package com.lifeora.app;

import android.os.Bundle;
import android.os.SystemClock;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class AppActivity extends BridgeActivity {

    /** The start logo never stays longer than this, whatever happens to the page. */
    private static final long LONGEST_START = 3000;

    private boolean drawn = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // The start logo stays until the opening screen of the page is there, so nothing empty shows between them.
        SplashScreen start = SplashScreen.installSplashScreen(this);
        long end = SystemClock.uptimeMillis() + LONGEST_START;
        start.setKeepOnScreenCondition(() -> !drawn && SystemClock.uptimeMillis() < end);
        bridgeBuilder.addWebViewListener(
            new WebViewListener() {
                @Override
                public void onPageCommitVisible(WebView view, String url) {
                    // Two more frames, so that what was drawn is really on the screen.
                    view.postVisualStateCallback(
                        0,
                        new WebView.VisualStateCallback() {
                            @Override
                            public void onComplete(long id) {
                                view.postDelayed(() -> drawn = true, 120);
                            }
                        }
                    );
                }
            }
        );
        registerPlugin(PreviewPlugin.class);
        registerPlugin(IconPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
