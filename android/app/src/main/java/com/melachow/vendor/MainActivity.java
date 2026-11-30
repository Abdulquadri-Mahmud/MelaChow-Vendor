package com.melachow.vendor;

import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;

import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.core.splashscreen.SplashScreen;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final String THEME_PREFS = "melachow_vendor_system_bars";
    private static final String KEY_IS_DARK = "is_dark";
    private static final String KEY_STATUS_COLOR = "status_bar_color";
    private static final String KEY_NAV_COLOR = "nav_bar_color";

    private static final String DEFAULT_LIGHT_BG = "#FFFFFF";
    private static final String DEFAULT_DARK_STATUS_BG = "#09090B";
    private static final String DEFAULT_DARK_NAV_BG = "#09090B";

    private boolean currentIsDark = false;
    private String currentStatusColor = DEFAULT_LIGHT_BG;
    private String currentNavColor = DEFAULT_LIGHT_BG;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ReceiptPrinterPlugin.class);
        registerPlugin(VendorAlarmPlugin.class);
        SplashScreen.installSplashScreen(this);
        super.onCreate(savedInstanceState);
        VendorAlarmChannels.ensureAll(this);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                    | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
            );
        }

        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        loadSavedSystemBarsTheme();
        applySystemBarsThemeInternal(currentIsDark, currentStatusColor, currentNavColor);

        View content = findViewById(android.R.id.content);
        ViewCompat.setOnApplyWindowInsetsListener(content, (view, windowInsets) -> {
            int insetTypes = WindowInsetsCompat.Type.systemBars()
                | WindowInsetsCompat.Type.displayCutout();
            Insets insets = windowInsets.getInsets(insetTypes);
            view.setPadding(insets.left, insets.top, insets.right, insets.bottom);

            return new WindowInsetsCompat.Builder(windowInsets)
                .setInsets(insetTypes, Insets.NONE)
                .build();
        });
        ViewCompat.requestApplyInsets(content);

        VendorAlarmPlugin.handleAlarmLaunchIntent(this, getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        VendorAlarmPlugin.handleAlarmLaunchIntent(this, intent);
    }

    @Override
    public void onResume() {
        super.onResume();
        applySystemBarsThemeInternal(currentIsDark, currentStatusColor, currentNavColor);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applySystemBarsThemeInternal(currentIsDark, currentStatusColor, currentNavColor);
        }
    }

    private void loadSavedSystemBarsTheme() {
        SharedPreferences prefs = getSharedPreferences(THEME_PREFS, MODE_PRIVATE);
        currentIsDark = prefs.getBoolean(KEY_IS_DARK, false);
        currentStatusColor = prefs.getString(
            KEY_STATUS_COLOR,
            currentIsDark ? DEFAULT_DARK_STATUS_BG : DEFAULT_LIGHT_BG
        );
        currentNavColor = prefs.getString(
            KEY_NAV_COLOR,
            currentIsDark ? DEFAULT_DARK_NAV_BG : DEFAULT_LIGHT_BG
        );
    }

    public void applySystemBarsTheme(boolean isDark, String statusBarHex, String navBarHex) {
        String resolvedStatus = (statusBarHex != null && !statusBarHex.trim().isEmpty())
            ? statusBarHex.trim()
            : (isDark ? DEFAULT_DARK_STATUS_BG : DEFAULT_LIGHT_BG);
        String resolvedNav = (navBarHex != null && !navBarHex.trim().isEmpty())
            ? navBarHex.trim()
            : (isDark ? DEFAULT_DARK_NAV_BG : DEFAULT_LIGHT_BG);

        currentIsDark = isDark;
        currentStatusColor = resolvedStatus;
        currentNavColor = resolvedNav;

        getSharedPreferences(THEME_PREFS, MODE_PRIVATE)
            .edit()
            .putBoolean(KEY_IS_DARK, isDark)
            .putString(KEY_STATUS_COLOR, resolvedStatus)
            .putString(KEY_NAV_COLOR, resolvedNav)
            .apply();

        runOnUiThread(() -> applySystemBarsThemeInternal(isDark, resolvedStatus, resolvedNav));
    }

    private int parseColorSafely(String hex, int fallback) {
        try {
            return Color.parseColor(hex);
        } catch (Throwable ignored) {
            return fallback;
        }
    }

    @SuppressWarnings("deprecation")
    private void applySystemBarsThemeInternal(boolean isDark, String statusBarHex, String navBarHex) {
        Window window = getWindow();
        if (window == null) return;

        int fallbackStatus = isDark ? Color.parseColor(DEFAULT_DARK_STATUS_BG) : Color.WHITE;
        int fallbackNav = isDark ? Color.parseColor(DEFAULT_DARK_NAV_BG) : Color.WHITE;
        int statusColor = parseColorSafely(statusBarHex, fallbackStatus);
        int navColor = parseColorSafely(navBarHex, fallbackNav);

        // Paint DecorView, content frame (which holds system bar padding), and WebView surface
        window.getDecorView().setBackgroundColor(navColor);
        View content = findViewById(android.R.id.content);
        if (content != null) {
            content.setBackgroundColor(navColor);
        }
        if (bridge != null && bridge.getWebView() != null) {
            bridge.getWebView().setBackgroundColor(navColor);
        }

        window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            window.setStatusBarColor(Color.TRANSPARENT);
            window.setNavigationBarColor(Color.TRANSPARENT);
        } else {
            window.setStatusBarColor(statusColor);
            window.setNavigationBarColor(navColor);
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(false);
        }

        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(
            window, window.getDecorView()
        );
        if (controller != null) {
            // Light theme = dark icons/gesture pill; Dark theme = light/white icons/gesture pill
            controller.setAppearanceLightStatusBars(!isDark);
            controller.setAppearanceLightNavigationBars(!isDark);
            controller.show(WindowInsetsCompat.Type.systemBars());
        }
    }
}
