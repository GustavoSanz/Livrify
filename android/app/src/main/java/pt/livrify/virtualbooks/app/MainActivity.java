package pt.livrify.virtualbooks.app;

import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.webkit.WebView;
import androidx.appcompat.app.AppCompatDelegate;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private float safeTopDp = 0f;
    private float safeBottomDp = 0f;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        AppCompatDelegate.setDefaultNightMode(AppCompatDelegate.MODE_NIGHT_NO);
        setTheme(R.style.AppTheme_NoActionBar);
        registerPlugin(AtualizadorPlugin.class);
        registerPlugin(AvisoAndroidPlugin.class);
        registerPlugin(GoogleAuthPlugin.class);
        super.onCreate(savedInstanceState);

        if (getSupportActionBar() != null) {
            getSupportActionBar().hide();
        }

        configurarEdgeToEdge();
    }

    @Override
    public void onResume() {
        super.onResume();
        if (getSupportActionBar() != null) {
            getSupportActionBar().hide();
        }
        injetarSafeAreasNoWebView();
    }

    private void configurarEdgeToEdge() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        getWindow().setStatusBarColor(Color.TRANSPARENT);
        getWindow().setNavigationBarColor(Color.TRANSPARENT);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            getWindow().getDecorView().setForceDarkAllowed(false);
            getWindow().setNavigationBarContrastEnforced(false);
        }

        View decor = getWindow().getDecorView();
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), decor);
        if (controller != null) {
            controller.setAppearanceLightStatusBars(true);
            controller.setAppearanceLightNavigationBars(true);
        }

        ViewCompat.setOnApplyWindowInsetsListener(decor, (view, windowInsets) -> {
            Insets sys = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
            );
            float density = getResources().getDisplayMetrics().density;
            if (density > 0f) {
                safeTopDp = Math.max(0f, sys.top / density);
                safeBottomDp = Math.max(0f, sys.bottom / density);
                injetarSafeAreasNoWebView();
            }
            return windowInsets;
        });
        ViewCompat.requestApplyInsets(decor);
    }

    private void injetarSafeAreasNoWebView() {
        if (getBridge() == null || getBridge().getWebView() == null) {
            return;
        }
        WebView webView = getBridge().getWebView();
        String js = String.format(
            java.util.Locale.US,
            "document.documentElement.style.setProperty('--livrify-safe-top','%.1fpx');"
                + "document.documentElement.style.setProperty('--livrify-safe-bottom','%.1fpx');",
            safeTopDp,
            safeBottomDp
        );
        webView.post(() -> webView.evaluateJavascript(js, null));
        webView.postDelayed(() -> webView.evaluateJavascript(js, null), 350);
        webView.postDelayed(() -> webView.evaluateJavascript(js, null), 1200);
    }
}
