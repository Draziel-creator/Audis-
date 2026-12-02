package com.audis.universite;

import android.app.Activity;
import android.content.ClipData;
import android.content.ContentResolver;
import android.database.Cursor;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebView;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.util.Pair;
import androidx.core.view.ContentInfoCompat;
import androidx.core.view.OnReceiveContentListener;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {

    private static final String[] ACCEPTED_MIME_TYPES = new String[] {
        "image/gif",
        "image/webp",
        "image/png",
        "image/jpeg",
        "image/*"
    };

    private volatile boolean isSecureViewOnceActive = false;
    private Object screenCaptureCallbackObj = null;

    @CapacitorPlugin(name = "AudisSecurity")
    public static class AudisSecurityPlugin extends Plugin {
        @PluginMethod
        public void setSecureScreen(PluginCall call) {
            boolean enabled = call.getBoolean("enabled", false);
            Activity activity = getActivity();
            if (activity == null) {
                call.resolve();
                return;
            }
            if (activity instanceof MainActivity) {
                ((MainActivity) activity).isSecureViewOnceActive = enabled;
            }
            activity.runOnUiThread(() -> {
                try {
                    Window window = activity.getWindow();
                    if (window != null) {
                        if (enabled) {
                            window.addFlags(WindowManager.LayoutParams.FLAG_SECURE);
                        } else {
                            window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
                        }
                    }
                    JSObject res = new JSObject();
                    res.put("enabled", enabled);
                    call.resolve(res);
                } catch (Exception e) {
                    call.resolve();
                }
            });
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(AudisSecurityPlugin.class);
        super.onCreate(savedInstanceState);

        Window window = getWindow();

        // Edge-to-edge fullscreen layout: content behind status bar and navigation bar
        WindowCompat.setDecorFitsSystemWindows(window, false);

        // Transparent system bars for immersive native experience
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(false);
        }

        WindowInsetsControllerCompat insetsController =
            WindowCompat.getInsetsController(window, window.getDecorView());
        if (insetsController != null) {
            insetsController.setAppearanceLightStatusBars(false);
            insetsController.setAppearanceLightNavigationBars(false);
        }

        setupKeyboardRichContentSupport();
    }

    @Override
    public void onStart() {
        super.onStart();
        if (Build.VERSION.SDK_INT >= 34) {
            try {
                Activity.ScreenCaptureCallback cb = new Activity.ScreenCaptureCallback() {
                    @Override
                    public void onScreenCaptured() {
                        if (isSecureViewOnceActive) {
                            dispatchJsEvent("audis-screenshot-attempt", "{}");
                        }
                    }
                };
                screenCaptureCallbackObj = cb;
                registerScreenCaptureCallback(getMainExecutor(), cb);
            } catch (Throwable ignored) {}
        }
    }

    @Override
    public void onStop() {
        if (Build.VERSION.SDK_INT >= 34 && screenCaptureCallbackObj != null) {
            try {
                unregisterScreenCaptureCallback((Activity.ScreenCaptureCallback) screenCaptureCallbackObj);
            } catch (Throwable ignored) {}
            screenCaptureCallbackObj = null;
        }
        super.onStop();
    }

    private volatile String lastCommittedUri = "";
    private volatile long lastCommittedAtMs = 0L;

    private void setupKeyboardRichContentSupport() {
        try {
            if (getBridge() == null) return;
            final WebView webView = getBridge().getWebView();
            if (webView == null) return;

            if (webView instanceof AudisWebView) {
                ((AudisWebView) webView).setMediaCommitListener((inputContentInfo, mimeType) -> {
                    handleKeyboardMediaUri(inputContentInfo.getContentUri(), mimeType, inputContentInfo);
                });
            }

            ViewCompat.setOnReceiveContentListener(webView, ACCEPTED_MIME_TYPES, new OnReceiveContentListener() {
                @Nullable
                @Override
                public ContentInfoCompat onReceiveContent(@NonNull View view, @NonNull ContentInfoCompat payload) {
                    Pair<ContentInfoCompat, ContentInfoCompat> split = payload.partition(
                        item -> item.getUri() != null
                    );
                    ContentInfoCompat uriContent = split.first;
                    ContentInfoCompat remaining = split.second;

                    if (uriContent != null) {
                        ClipData clip = uriContent.getClip();
                        for (int i = 0; i < clip.getItemCount(); i++) {
                            Uri uri = clip.getItemAt(i).getUri();
                            if (uri != null) {
                                handleKeyboardMediaUri(uri, null, null);
                            }
                        }
                    }
                    return remaining;
                }
            });
        } catch (Throwable ignored) {}
    }

    private void handleKeyboardMediaUri(
        @NonNull Uri uri,
        @Nullable String hintMime,
        @Nullable androidx.core.view.inputmethod.InputContentInfoCompat contentInfoCompat
    ) {
        final String uriStr = uri.toString();
        final long now = System.currentTimeMillis();
        if (uriStr.equals(lastCommittedUri) && (now - lastCommittedAtMs) < 1500L) {
            if (contentInfoCompat != null) {
                try {
                    contentInfoCompat.releasePermission();
                } catch (Throwable ignored) {}
            }
            return;
        }
        lastCommittedUri = uriStr;
        lastCommittedAtMs = now;

        new Thread(() -> {
            InputStream in = null;
            try {
                ContentResolver resolver = getContentResolver();
                String mimeType = resolver.getType(uri);
                if (mimeType == null || mimeType.trim().isEmpty()) {
                    mimeType = (hintMime != null && !hintMime.trim().isEmpty()) ? hintMime : "image/gif";
                }
                String fileName = queryFileName(resolver, uri, mimeType);

                in = resolver.openInputStream(uri);
                if (in == null) return;
                ByteArrayOutputStream buffer = new ByteArrayOutputStream();
                byte[] chunk = new byte[16384];
                int read;
                int total = 0;
                final int maxBytes = 15 * 1024 * 1024;
                while ((read = in.read(chunk)) != -1) {
                    total += read;
                    if (total > maxBytes) {
                        return;
                    }
                    buffer.write(chunk, 0, read);
                }

                String base64 = Base64.encodeToString(buffer.toByteArray(), Base64.NO_WRAP);
                String dataUrl = "data:" + mimeType + ";base64," + base64;

                JSONObject detail = new JSONObject();
                detail.put("dataUrl", dataUrl);
                detail.put("mimeType", mimeType);
                detail.put("fileName", fileName);
                dispatchJsEvent("audis-keyboard-gif", detail.toString());
            } catch (Throwable ignored) {
            } finally {
                if (in != null) {
                    try {
                        in.close();
                    } catch (Throwable ignored) {}
                }
                if (contentInfoCompat != null) {
                    try {
                        contentInfoCompat.releasePermission();
                    } catch (Throwable ignored) {}
                }
            }
        }).start();
    }

    private String queryFileName(ContentResolver resolver, Uri uri, String mimeType) {
        String name = null;
        try (Cursor cursor = resolver.query(uri, null, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    name = cursor.getString(idx);
                }
            }
        } catch (Throwable ignored) {}
        if (name == null || name.trim().isEmpty()) {
            String ext = mimeType.contains("gif") ? "gif"
                : mimeType.contains("webp") ? "webp"
                : mimeType.contains("png") ? "png" : "jpg";
            name = "keyboard_media_" + System.currentTimeMillis() + "." + ext;
        }
        return name;
    }

    private void dispatchJsEvent(String eventName, String jsonDetail) {
        runOnUiThread(() -> {
            try {
                if (getBridge() != null && getBridge().getWebView() != null) {
                    String js = "window.dispatchEvent(new CustomEvent('" + eventName + "', { detail: " + jsonDetail + " }));";
                    getBridge().getWebView().evaluateJavascript(js, null);
                }
            } catch (Throwable ignored) {}
        });
    }
}
