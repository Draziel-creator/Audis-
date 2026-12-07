package com.audis.universite;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebView;
import android.widget.Toast;
import androidx.activity.result.ActivityResult;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import android.util.Pair;
import androidx.core.view.ContentInfoCompat;
import androidx.core.view.OnReceiveContentListener;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.fragment.app.FragmentActivity;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.android.gms.auth.api.signin.GoogleSignIn;
import com.google.android.gms.auth.api.signin.GoogleSignInAccount;
import com.google.android.gms.auth.api.signin.GoogleSignInClient;
import com.google.android.gms.auth.api.signin.GoogleSignInOptions;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.tasks.Task;
import com.google.firebase.messaging.FirebaseMessaging;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.ref.WeakReference;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.Executor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {

    private static final String DEFAULT_WEB_CLIENT_ID =
        "794472704677-e625aktqlgi2klcs2a0ftinrrl2cpmpm.apps.googleusercontent.com";
    private static final String NOTIFICATION_CHANNEL_ID = "audis_rich_alerts";
    private static final String EXTRA_DEEP_LINK = "audis_deep_link";

    private static final String[] ACCEPTED_MIME_TYPES = new String[] {
        "image/gif",
        "image/webp",
        "image/png",
        "image/jpeg",
        "image/*"
    };

    private static WeakReference<MainActivity> activeInstance = new WeakReference<>(null);
    private volatile boolean isSecureViewOnceActive = false;
    private Object screenCaptureCallbackObj = null;
    private volatile String pendingDeepLinkUrl = null;
    private volatile float lastSafeTopDp = 0f;
    private volatile float lastSafeBottomDp = 0f;

    public static void emitFcmTokenIfActive(@NonNull String token) {
        MainActivity inst = activeInstance.get();
        if (inst == null) return;
        try {
            JSONObject detail = new JSONObject();
            detail.put("token", token);
            inst.dispatchJsEvent("audis-fcm-token", detail.toString());
        } catch (Throwable ignored) {}
    }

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

    @CapacitorPlugin(name = "AudisGoogleAuth")
    public static class AudisGoogleAuthPlugin extends Plugin {
        private String resolveWebClientId(Activity activity, @Nullable String passedClientId) {
            if (passedClientId != null && !passedClientId.trim().isEmpty()) {
                return passedClientId.trim();
            }
            // Prefer default_web_client_id generated by google-services.json if present
            try {
                int resId = activity.getResources().getIdentifier(
                    "default_web_client_id",
                    "string",
                    activity.getPackageName()
                );
                if (resId != 0) {
                    String fromRes = activity.getString(resId);
                    if (fromRes != null && fromRes.contains(".apps.googleusercontent.com")) {
                        return fromRes.trim();
                    }
                }
            } catch (Throwable ignored) {}
            return DEFAULT_WEB_CLIENT_ID;
        }

        @PluginMethod
        public void signIn(PluginCall call) {
            Activity activity = getActivity();
            if (activity == null) {
                call.reject("Activity unavailable");
                return;
            }
            final String resolvedClientId = resolveWebClientId(activity, call.getString("webClientId", null));
            activity.runOnUiThread(() -> {
                try {
                    GoogleSignInOptions gso = new GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
                        .requestIdToken(resolvedClientId)
                        .requestEmail()
                        .requestProfile()
                        .build();
                    GoogleSignInClient client = GoogleSignIn.getClient(activity, gso);
                    // Launch account picker cleanly; signOut failure must never block sign-in
                    GoogleSignInAccount existing = GoogleSignIn.getLastSignedInAccount(activity);
                    if (existing != null) {
                        client.signOut().addOnCompleteListener(activity, ignored -> {
                            try {
                                startActivityForResult(call, client.getSignInIntent(), "handleSignInResult");
                            } catch (Exception launchErr) {
                                call.reject("Google Sign-In launch failed: " + launchErr.getMessage());
                            }
                        });
                    } else {
                        startActivityForResult(call, client.getSignInIntent(), "handleSignInResult");
                    }
                } catch (Exception e) {
                    call.reject("Google Sign-In init failed: " + e.getMessage());
                }
            });
        }

        @ActivityCallback
        private void handleSignInResult(PluginCall call, ActivityResult result) {
            if (call == null) return;
            Intent data = result != null ? result.getData() : null;
            if (data == null) {
                call.reject("CANCELLED", "12501");
                return;
            }
            Task<GoogleSignInAccount> task = GoogleSignIn.getSignedInAccountFromIntent(data);
            try {
                GoogleSignInAccount account = task.getResult(ApiException.class);
                if (account == null) {
                    call.reject("Compte Google introuvable", "12500");
                    return;
                }
                String idToken = account.getIdToken();
                if (idToken == null || idToken.trim().isEmpty()) {
                    call.reject(
                        "Token Google manquant (code 10). Ajoutez les empreintes SHA-1/SHA-256 et google-services.json dans Firebase Console.",
                        "10"
                    );
                    return;
                }
                JSObject res = new JSObject();
                res.put("idToken", idToken);
                res.put("email", account.getEmail());
                res.put("displayName", account.getDisplayName());
                res.put("photoUrl", account.getPhotoUrl() != null ? account.getPhotoUrl().toString() : null);
                call.resolve(res);
            } catch (ApiException e) {
                int code = e.getStatusCode();
                if (code == 12501 || code == 16) {
                    call.reject("CANCELLED", "12501");
                } else if (code == 7) {
                    call.reject("Erreur réseau Google Play Services (code 7). Vérifie ta connexion internet et réessaie.", "7");
                } else if (code == 10) {
                    call.reject("Configuration OAuth Android manquante (code 10). Ajoute le SHA-1 et SHA-256 de l'APK + google-services.json dans Firebase.", "10");
                } else if (code == 12500) {
                    call.reject("Erreur de configuration Google Sign-In (code 12500). Vérifie l'email d'assistance dans Firebase Console.", "12500");
                } else {
                    call.reject("Google Sign-In error (" + code + "): " + e.getMessage(), String.valueOf(code));
                }
            } catch (Exception e) {
                call.reject("Google Sign-In unexpected error: " + e.getMessage());
            }
        }
    }

    @CapacitorPlugin(name = "AudisBiometric")
    public static class AudisBiometricPlugin extends Plugin {
        @PluginMethod
        public void isAvailable(PluginCall call) {
            Context ctx = getContext();
            if (ctx == null) {
                JSObject res = new JSObject();
                res.put("available", false);
                call.resolve(res);
                return;
            }
            BiometricManager manager = BiometricManager.from(ctx);
            int status = manager.canAuthenticate(
                BiometricManager.Authenticators.BIOMETRIC_WEAK |
                BiometricManager.Authenticators.BIOMETRIC_STRONG
            );
            JSObject res = new JSObject();
            res.put("available", status == BiometricManager.BIOMETRIC_SUCCESS);
            res.put("status", status);
            call.resolve(res);
        }

        @PluginMethod
        public void authenticate(PluginCall call) {
            Activity activity = getActivity();
            if (!(activity instanceof FragmentActivity)) {
                call.reject("Biometric prompt requires FragmentActivity");
                return;
            }
            FragmentActivity fragmentActivity = (FragmentActivity) activity;
            String title = call.getString("title", "Déverrouiller AUDIS Messagerie");
            String subtitle = call.getString("subtitle", "Confirmez votre identité avec votre empreinte digitale");
            String negativeText = call.getString("negativeButtonText", "Utiliser le code PIN");

            fragmentActivity.runOnUiThread(() -> {
                try {
                    BiometricManager manager = BiometricManager.from(fragmentActivity);
                    int status = manager.canAuthenticate(
                        BiometricManager.Authenticators.BIOMETRIC_WEAK |
                        BiometricManager.Authenticators.BIOMETRIC_STRONG
                    );
                    if (status != BiometricManager.BIOMETRIC_SUCCESS) {
                        call.reject("Aucune empreinte digitale configurée sur cet appareil.");
                        return;
                    }

                    final AtomicBoolean settled = new AtomicBoolean(false);
                    Executor executor = ContextCompat.getMainExecutor(fragmentActivity);
                    BiometricPrompt biometricPrompt = new BiometricPrompt(
                        fragmentActivity,
                        executor,
                        new BiometricPrompt.AuthenticationCallback() {
                            @Override
                            public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                                super.onAuthenticationSucceeded(result);
                                if (settled.compareAndSet(false, true)) {
                                    JSObject res = new JSObject();
                                    res.put("authenticated", true);
                                    call.resolve(res);
                                }
                            }

                            @Override
                            public void onAuthenticationError(int errorCode, @NonNull CharSequence errString) {
                                super.onAuthenticationError(errorCode, errString);
                                if (settled.compareAndSet(false, true)) {
                                    call.reject(errString.toString());
                                }
                            }

                            @Override
                            public void onAuthenticationFailed() {
                                super.onAuthenticationFailed();
                            }
                        }
                    );

                    BiometricPrompt.PromptInfo promptInfo = new BiometricPrompt.PromptInfo.Builder()
                        .setTitle(title != null ? title : "AUDIS")
                        .setSubtitle(subtitle != null ? subtitle : "Empreinte digitale")
                        .setNegativeButtonText(negativeText != null ? negativeText : "Code PIN")
                        .setAllowedAuthenticators(
                            BiometricManager.Authenticators.BIOMETRIC_WEAK |
                            BiometricManager.Authenticators.BIOMETRIC_STRONG
                        )
                        .build();

                    biometricPrompt.authenticate(promptInfo);
                } catch (Exception e) {
                    call.reject("Erreur capteur biométrique: " + e.getMessage());
                }
            });
        }
    }

    @CapacitorPlugin(
        name = "AudisPermissions",
        permissions = {
            @Permission(strings = { Manifest.permission.CAMERA }, alias = "camera"),
            @Permission(strings = { Manifest.permission.RECORD_AUDIO }, alias = "microphone"),
            @Permission(strings = { Manifest.permission.POST_NOTIFICATIONS }, alias = "notifications")
        }
    )
    public static class AudisPermissionsPlugin extends Plugin {
        @PluginMethod
        public void requestCameraAndMic(PluginCall call) {
            boolean needCamera = getPermissionState("camera") != PermissionState.GRANTED;
            boolean needMic = getPermissionState("microphone") != PermissionState.GRANTED;
            if (!needCamera && !needMic) {
                JSObject res = new JSObject();
                res.put("camera", "granted");
                res.put("microphone", "granted");
                call.resolve(res);
                return;
            }
            requestPermissionForAliases(new String[] { "camera", "microphone" }, call, "onMediaPermsResult");
        }

        private static final String PERM_PREFS = "audis_perm_prefs";
        private static final String KEY_NOTIF_REQUESTED = "notif_requested_once";

        private boolean isNotificationPermanentlyDenied(Context ctx) {
            if (Build.VERSION.SDK_INT < 33) {
                return !NotificationManagerCompat.from(ctx).areNotificationsEnabled();
            }
            if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED) {
                return false;
            }
            SharedPreferences prefs = ctx.getSharedPreferences(PERM_PREFS, Context.MODE_PRIVATE);
            boolean wasRequested = prefs.getBoolean(KEY_NOTIF_REQUESTED, false);
            Activity activity = getActivity();
            if (!wasRequested || activity == null) {
                return false;
            }
            return !ActivityCompat.shouldShowRequestPermissionRationale(
                activity,
                Manifest.permission.POST_NOTIFICATIONS
            );
        }

        @PluginMethod
        public void checkNotifications(PluginCall call) {
            Context ctx = getContext();
            if (ctx == null) {
                JSObject res = new JSObject();
                res.put("notifications", "prompt");
                res.put("permanentlyDenied", false);
                call.resolve(res);
                return;
            }
            if (Build.VERSION.SDK_INT < 33) {
                boolean enabled = NotificationManagerCompat.from(ctx).areNotificationsEnabled();
                JSObject res = new JSObject();
                res.put("notifications", enabled ? "granted" : "denied");
                res.put("permanentlyDenied", !enabled);
                call.resolve(res);
                return;
            }
            boolean granted = ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED;
            boolean enabled = granted && NotificationManagerCompat.from(ctx).areNotificationsEnabled();
            boolean permDenied = !enabled && isNotificationPermanentlyDenied(ctx);
            JSObject res = new JSObject();
            res.put("notifications", enabled ? "granted" : (permDenied ? "denied" : "prompt"));
            res.put("permanentlyDenied", permDenied);
            call.resolve(res);
        }

        @PluginMethod
        public void requestNotifications(PluginCall call) {
            Context ctx = getContext();
            if (ctx == null) {
                JSObject res = new JSObject();
                res.put("notifications", "denied");
                res.put("permanentlyDenied", false);
                call.resolve(res);
                return;
            }
            if (Build.VERSION.SDK_INT < 33) {
                boolean enabled = NotificationManagerCompat.from(ctx).areNotificationsEnabled();
                JSObject res = new JSObject();
                res.put("notifications", enabled ? "granted" : "denied");
                res.put("permanentlyDenied", !enabled);
                call.resolve(res);
                return;
            }
            if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED) {
                boolean enabled = NotificationManagerCompat.from(ctx).areNotificationsEnabled();
                JSObject res = new JSObject();
                res.put("notifications", enabled ? "granted" : "denied");
                res.put("permanentlyDenied", !enabled);
                call.resolve(res);
                return;
            }
            ctx.getSharedPreferences(PERM_PREFS, Context.MODE_PRIVATE)
                .edit()
                .putBoolean(KEY_NOTIF_REQUESTED, true)
                .apply();
            requestPermissionForAlias("notifications", call, "onNotifPermResult");
        }

        @PluginMethod
        public void openNotificationSettings(PluginCall call) {
            Activity activity = getActivity();
            if (activity == null) {
                call.resolve();
                return;
            }
            activity.runOnUiThread(() -> {
                try {
                    Intent intent;
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                            .putExtra(Settings.EXTRA_APP_PACKAGE, activity.getPackageName());
                    } else {
                        intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS)
                            .setData(Uri.fromParts("package", activity.getPackageName(), null));
                    }
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    activity.startActivity(intent);
                    JSObject res = new JSObject();
                    res.put("opened", true);
                    call.resolve(res);
                } catch (Throwable err) {
                    try {
                        Intent fallback = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS)
                            .setData(Uri.fromParts("package", activity.getPackageName(), null))
                            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        activity.startActivity(fallback);
                    } catch (Throwable ignored) {}
                    JSObject res = new JSObject();
                    res.put("opened", false);
                    call.resolve(res);
                }
            });
        }

        @PermissionCallback
        private void onMediaPermsResult(PluginCall call) {
            if (call == null) return;
            JSObject res = new JSObject();
            res.put("camera", getPermissionState("camera") == PermissionState.GRANTED ? "granted" : "denied");
            res.put("microphone", getPermissionState("microphone") == PermissionState.GRANTED ? "granted" : "denied");
            call.resolve(res);
        }

        @PermissionCallback
        private void onNotifPermResult(PluginCall call) {
            if (call == null) return;
            Context ctx = getContext();
            boolean granted = getPermissionState("notifications") == PermissionState.GRANTED;
            boolean permDenied = !granted && ctx != null && isNotificationPermanentlyDenied(ctx);
            JSObject res = new JSObject();
            res.put("notifications", granted ? "granted" : "denied");
            res.put("permanentlyDenied", permDenied);
            call.resolve(res);
        }
    }

    @CapacitorPlugin(name = "AudisNotifications")
    public static class AudisNotificationsPlugin extends Plugin {
        @PluginMethod
        public void showRichNotification(PluginCall call) {
            Context ctx = getContext();
            if (ctx == null) {
                call.resolve();
                return;
            }
            if (Build.VERSION.SDK_INT >= 33 &&
                ActivityCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                JSObject res = new JSObject();
                res.put("shown", false);
                res.put("reason", "permission_required");
                call.resolve(res);
                return;
            }

            final int notifId = call.getInt("id", (int) (System.currentTimeMillis() & 0xFFFFFF));
            final String title = call.getString("title", "AUDIS");
            final String body = call.getString("body", "");
            final String imageUrl = call.getString("imageUrl", "");
            final String targetUrl = call.getString("url", "/");

            new Thread(() -> {
                Bitmap richBitmap = null;
                if (imageUrl != null && (imageUrl.startsWith("https://") || imageUrl.startsWith("http://"))) {
                    richBitmap = downloadBitmap(imageUrl);
                }

                final Bitmap finalBitmap = richBitmap;
                Activity activity = getActivity();
                if (activity != null) {
                    activity.runOnUiThread(() -> postSystemNotification(ctx, notifId, title, body, finalBitmap, targetUrl));
                } else {
                    postSystemNotification(ctx, notifId, title, body, finalBitmap, targetUrl);
                }

                JSObject res = new JSObject();
                res.put("shown", true);
                call.resolve(res);
            }).start();
        }

        private void postSystemNotification(
            Context ctx,
            int notifId,
            String title,
            String body,
            @Nullable Bitmap picture,
            @Nullable String targetUrl
        ) {
            try {
                NotificationManager manager = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
                if (manager == null) return;

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    NotificationChannel channel = new NotificationChannel(
                        NOTIFICATION_CHANNEL_ID,
                        "Notifications AUDIS",
                        NotificationManager.IMPORTANCE_HIGH
                    );
                    channel.setDescription("Messages, commandes et suggestions AUDIS");
                    manager.createNotificationChannel(channel);
                }

                Intent openIntent = new Intent(ctx, MainActivity.class);
                openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                if (targetUrl != null && !targetUrl.trim().isEmpty()) {
                    openIntent.putExtra(EXTRA_DEEP_LINK, targetUrl.trim());
                }

                int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    piFlags |= PendingIntent.FLAG_IMMUTABLE;
                }
                PendingIntent pendingIntent = PendingIntent.getActivity(ctx, notifId, openIntent, piFlags);

                NotificationCompat.Builder builder = new NotificationCompat.Builder(ctx, NOTIFICATION_CHANNEL_ID)
                    .setSmallIcon(R.drawable.ic_stat_audis)
                    .setColor(Color.parseColor("#2563EB"))
                    .setContentTitle(title != null ? title : "AUDIS")
                    .setContentText(body != null ? body : "")
                    .setAutoCancel(true)
                    .setPriority(NotificationCompat.PRIORITY_HIGH)
                    .setContentIntent(pendingIntent);

                if (picture != null) {
                    builder.setLargeIcon(picture);
                    builder.setStyle(
                        new NotificationCompat.BigPictureStyle()
                            .bigPicture(picture)
                            .bigLargeIcon((Bitmap) null)
                            .setSummaryText(body != null ? body : "")
                    );
                } else if (body != null && body.length() > 45) {
                    builder.setStyle(new NotificationCompat.BigTextStyle().bigText(body));
                }

                manager.notify(notifId, builder.build());
            } catch (Throwable ignored) {}
        }

        @Nullable
        private Bitmap downloadBitmap(String rawUrl) {
            HttpURLConnection conn = null;
            InputStream in = null;
            try {
                URL url = new URL(rawUrl);
                conn = (HttpURLConnection) url.openConnection();
                conn.setConnectTimeout(4500);
                conn.setReadTimeout(4500);
                conn.setInstanceFollowRedirects(true);
                conn.connect();
                if (conn.getResponseCode() >= 200 && conn.getResponseCode() < 300) {
                    in = conn.getInputStream();
                    return BitmapFactory.decodeStream(in);
                }
            } catch (Throwable ignored) {
            } finally {
                if (in != null) {
                    try { in.close(); } catch (Throwable ignored) {}
                }
                if (conn != null) {
                    try { conn.disconnect(); } catch (Throwable ignored) {}
                }
            }
            return null;
        }
    }

    @CapacitorPlugin(name = "AudisDeepLink")
    public static class AudisDeepLinkPlugin extends Plugin {
        @PluginMethod
        public void getInitialUrl(PluginCall call) {
            Activity activity = getActivity();
            String url = null;
            if (activity instanceof MainActivity) {
                url = ((MainActivity) activity).consumePendingDeepLinkUrl();
            }
            JSObject res = new JSObject();
            res.put("url", url);
            call.resolve(res);
        }
    }

    @CapacitorPlugin(name = "AudisDownload")
    public static class AudisDownloadPlugin extends Plugin {
        @PluginMethod
        public void downloadMedia(PluginCall call) {
            final Context ctx = getContext();
            if (ctx == null) {
                call.reject("Context unavailable");
                return;
            }
            final String rawUrl = call.getString("url", "");
            final String rawBase64 = call.getString("base64", "");
            final String kind = call.getString("kind", "video");
            final String mimeHint = call.getString("mimeType", "");
            final String requestedName = call.getString("fileName", "");

            boolean hasUrl = rawUrl != null && (rawUrl.startsWith("https://") || rawUrl.startsWith("http://"));
            boolean hasBase64 = rawBase64 != null && !rawBase64.trim().isEmpty();
            if (!hasUrl && !hasBase64) {
                call.reject("URL ou contenu média manquant.");
                return;
            }

            new Thread(() -> {
                HttpURLConnection conn = null;
                InputStream in = null;
                OutputStream out = null;
                Uri insertedUri = null;
                ContentResolver resolver = ctx.getContentResolver();
                try {
                    String mimeType = (mimeHint != null && !mimeHint.trim().isEmpty())
                        ? mimeHint.split(";")[0].trim().toLowerCase()
                        : ("image".equals(kind) ? "image/jpeg"
                            : "audio".equals(kind) ? "audio/mpeg"
                            : "file".equals(kind) ? "application/octet-stream"
                            : "video/mp4");

                    byte[] decodedBytes = null;
                    if (hasBase64) {
                        String cleanB64 = rawBase64.contains(",")
                            ? rawBase64.substring(rawBase64.indexOf(",") + 1)
                            : rawBase64;
                        decodedBytes = Base64.decode(cleanB64, Base64.DEFAULT);
                    } else {
                        URL url = new URL(rawUrl);
                        conn = (HttpURLConnection) url.openConnection();
                        conn.setConnectTimeout(15000);
                        conn.setReadTimeout(60000);
                        conn.setInstanceFollowRedirects(true);
                        conn.setRequestProperty("User-Agent", "AUDIS-Android/1.0");
                        conn.connect();
                        int code = conn.getResponseCode();
                        if (code < 200 || code >= 300) {
                            call.reject("Téléchargement refusé (HTTP " + code + ")");
                            return;
                        }
                        String serverMime = conn.getContentType();
                        if (serverMime != null && !serverMime.trim().isEmpty() && !serverMime.contains("octet-stream")) {
                            mimeType = serverMime.split(";")[0].trim().toLowerCase();
                        }
                        in = conn.getInputStream();
                    }

                    String ext = mimeType.contains("webm") ? "webm"
                        : mimeType.contains("mp4") ? "mp4"
                        : mimeType.contains("png") ? "png"
                        : mimeType.contains("webp") ? "webp"
                        : mimeType.contains("gif") ? "gif"
                        : mimeType.contains("jpeg") || mimeType.contains("jpg") ? "jpg"
                        : mimeType.contains("ogg") ? "ogg"
                        : mimeType.contains("mpeg") || mimeType.contains("mp3") ? "mp3"
                        : mimeType.contains("pdf") ? "pdf"
                        : ("video".equals(kind) ? "mp4" : "image".equals(kind) ? "jpg" : "bin");

                    String safeName = (requestedName != null && !requestedName.trim().isEmpty())
                        ? requestedName.trim().replaceAll("[^a-zA-Z0-9._-]", "_")
                        : ("AUDIS_" + kind + "_" + System.currentTimeMillis() + "." + ext);
                    if (!safeName.contains(".")) {
                        safeName = safeName + "." + ext;
                    }

                    String savedPathLabel;
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        Uri collection;
                        String relDir;
                        if ("video".equals(kind) || mimeType.startsWith("video/")) {
                            collection = MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
                            relDir = Environment.DIRECTORY_MOVIES + "/AUDIS";
                        } else if ("image".equals(kind) || mimeType.startsWith("image/")) {
                            collection = MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
                            relDir = Environment.DIRECTORY_PICTURES + "/AUDIS";
                        } else if ("audio".equals(kind) || mimeType.startsWith("audio/")) {
                            collection = MediaStore.Audio.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
                            relDir = Environment.DIRECTORY_MUSIC + "/AUDIS";
                        } else {
                            collection = MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
                            relDir = Environment.DIRECTORY_DOWNLOADS + "/AUDIS";
                        }

                        ContentValues values = new ContentValues();
                        values.put(MediaStore.MediaColumns.DISPLAY_NAME, safeName);
                        values.put(MediaStore.MediaColumns.MIME_TYPE, mimeType);
                        values.put(MediaStore.MediaColumns.RELATIVE_PATH, relDir);
                        values.put(MediaStore.MediaColumns.IS_PENDING, 1);

                        insertedUri = resolver.insert(collection, values);
                        if (insertedUri == null) {
                            call.reject("Impossible de créer le fichier dans la galerie.");
                            return;
                        }
                        out = resolver.openOutputStream(insertedUri);
                        if (out == null) {
                            resolver.delete(insertedUri, null, null);
                            call.reject("Impossible d'écrire le fichier.");
                            return;
                        }
                        if (decodedBytes != null) {
                            out.write(decodedBytes);
                        } else {
                            byte[] buffer = new byte[32768];
                            int len;
                            while ((len = in.read(buffer)) != -1) {
                                out.write(buffer, 0, len);
                            }
                        }
                        out.flush();
                        out.close();
                        out = null;

                        ContentValues ready = new ContentValues();
                        ready.put(MediaStore.MediaColumns.IS_PENDING, 0);
                        resolver.update(insertedUri, ready, null, null);
                        savedPathLabel = relDir + "/" + safeName;
                    } else {
                        String baseDirType = ("video".equals(kind) || mimeType.startsWith("video/"))
                            ? Environment.DIRECTORY_MOVIES
                            : ("image".equals(kind) || mimeType.startsWith("image/"))
                                ? Environment.DIRECTORY_PICTURES
                                : Environment.DIRECTORY_DOWNLOADS;
                        File parent = new File(Environment.getExternalStoragePublicDirectory(baseDirType), "AUDIS");
                        if (!parent.exists()) {
                            parent.mkdirs();
                        }
                        File destFile = new File(parent, safeName);
                        out = new FileOutputStream(destFile);
                        if (decodedBytes != null) {
                            out.write(decodedBytes);
                        } else {
                            byte[] buffer = new byte[32768];
                            int len;
                            while ((len = in.read(buffer)) != -1) {
                                out.write(buffer, 0, len);
                            }
                        }
                        out.flush();
                        out.close();
                        out = null;
                        MediaScannerConnection.scanFile(ctx, new String[] { destFile.getAbsolutePath() }, new String[] { mimeType }, null);
                        savedPathLabel = destFile.getAbsolutePath();
                    }

                    final String toastText = ("video".equals(kind) || mimeType.startsWith("video/"))
                        ? "Vidéo enregistrée dans la galerie (Movies/AUDIS)"
                        : ("image".equals(kind) || mimeType.startsWith("image/"))
                            ? "Image enregistrée dans la galerie"
                            : "Fichier enregistré dans AUDIS";
                    Activity act = getActivity();
                    if (act != null) {
                        act.runOnUiThread(() -> Toast.makeText(act, toastText, Toast.LENGTH_SHORT).show());
                    }

                    JSObject res = new JSObject();
                    res.put("ok", true);
                    res.put("path", savedPathLabel);
                    res.put("fileName", safeName);
                    if (insertedUri != null) {
                        res.put("uri", insertedUri.toString());
                    }
                    call.resolve(res);
                } catch (Throwable err) {
                    if (insertedUri != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        try { resolver.delete(insertedUri, null, null); } catch (Throwable ignored) {}
                    }
                    call.reject("Échec enregistrement: " + err.getMessage());
                } finally {
                    if (out != null) {
                        try { out.close(); } catch (Throwable ignored) {}
                    }
                    if (in != null) {
                        try { in.close(); } catch (Throwable ignored) {}
                    }
                    if (conn != null) {
                        try { conn.disconnect(); } catch (Throwable ignored) {}
                    }
                }
            }).start();
        }
    }

    @CapacitorPlugin(name = "AudisPush")
    public static class AudisPushPlugin extends Plugin {
        @PluginMethod
        public void getFcmToken(PluginCall call) {
            Context ctx = getContext();
            if (ctx == null) {
                JSObject empty = new JSObject();
                empty.put("token", "");
                call.resolve(empty);
                return;
            }
            SharedPreferences prefs = ctx.getSharedPreferences(
                AudisFirebaseMessagingService.PREFS_NAME,
                Context.MODE_PRIVATE
            );
            String cached = prefs.getString(AudisFirebaseMessagingService.KEY_FCM_TOKEN, "");
            try {
                FirebaseMessaging fm = FirebaseMessaging.getInstance();
                fm.setAutoInitEnabled(true);
                fm.getToken()
                    .addOnSuccessListener(token -> {
                        String safe = token != null ? token.trim() : "";
                        if (!safe.isEmpty()) {
                            prefs.edit().putString(AudisFirebaseMessagingService.KEY_FCM_TOKEN, safe).apply();
                        }
                        JSObject res = new JSObject();
                        res.put("token", !safe.isEmpty() ? safe : cached);
                        res.put("native", true);
                        call.resolve(res);
                    })
                    .addOnFailureListener(err -> {
                        JSObject res = new JSObject();
                        res.put("token", cached != null ? cached : "");
                        res.put("native", false);
                        call.resolve(res);
                    });
            } catch (Throwable notConfigured) {
                // Safe fallback when google-services.json has not been placed yet
                JSObject res = new JSObject();
                res.put("token", cached != null ? cached : "");
                res.put("native", false);
                call.resolve(res);
            }
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        activeInstance = new WeakReference<>(this);
        registerPlugin(AudisSecurityPlugin.class);
        registerPlugin(AudisGoogleAuthPlugin.class);
        registerPlugin(AudisBiometricPlugin.class);
        registerPlugin(AudisPermissionsPlugin.class);
        registerPlugin(AudisNotificationsPlugin.class);
        registerPlugin(AudisDeepLinkPlugin.class);
        registerPlugin(AudisDownloadPlugin.class);
        registerPlugin(AudisPushPlugin.class);
        super.onCreate(savedInstanceState);

        extractDeepLinkFromIntent(getIntent(), false);
        ensureDefaultNotificationChannel();
        scheduleBackgroundDailyNotifications();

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

        setupCustomWebChromeClient();
        setupKeyboardRichContentSupport();
        setupSafeAreaInsetsBridge();
    }

    private void ensureDefaultNotificationChannel() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
                if (manager == null) return;
                NotificationChannel channel = new NotificationChannel(
                    NOTIFICATION_CHANNEL_ID,
                    "Notifications AUDIS",
                    NotificationManager.IMPORTANCE_HIGH
                );
                channel.setDescription("Messages, appels, commandes, boosts et alertes AUDIS");
                channel.enableVibration(true);
                channel.setShowBadge(true);
                manager.createNotificationChannel(channel);
            }
        } catch (Throwable ignored) {}
    }

    private void scheduleBackgroundDailyNotifications() {
        try {
            PeriodicWorkRequest work = new PeriodicWorkRequest.Builder(
                AudisDailyNotificationWorker.class,
                2,
                TimeUnit.HOURS
            ).build();
            WorkManager.getInstance(getApplicationContext()).enqueueUniquePeriodicWork(
                "audis_daily_notifications",
                ExistingPeriodicWorkPolicy.KEEP,
                work
            );
        } catch (Throwable ignored) {}
    }

    private void setupSafeAreaInsetsBridge() {
        try {
            View decor = getWindow().getDecorView();
            ViewCompat.setOnApplyWindowInsetsListener(decor, (v, insets) -> {
                Insets bars = insets.getInsets(
                    WindowInsetsCompat.Type.statusBars()
                        | WindowInsetsCompat.Type.navigationBars()
                        | WindowInsetsCompat.Type.displayCutout()
                );
                float density = getResources().getDisplayMetrics().density;
                if (density <= 0f) density = 1f;
                lastSafeTopDp = bars.top / density;
                lastSafeBottomDp = bars.bottom / density;
                applySafeAreaCssVars();
                return insets;
            });
            decor.post(this::applySafeAreaCssVars);
        } catch (Throwable ignored) {}
    }

    private void applySafeAreaCssVars() {
        runOnUiThread(() -> {
            try {
                if (getBridge() != null && getBridge().getWebView() != null) {
                    String js = String.format(
                        java.util.Locale.US,
                        "document.documentElement.style.setProperty('--audis-safe-top','%.1fpx');"
                            + "document.documentElement.style.setProperty('--audis-safe-bottom','%.1fpx');",
                        lastSafeTopDp,
                        lastSafeBottomDp
                    );
                    getBridge().getWebView().evaluateJavascript(js, null);
                }
            } catch (Throwable ignored) {}
        });
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        extractDeepLinkFromIntent(intent, true);
    }

    private void extractDeepLinkFromIntent(@Nullable Intent intent, boolean emitLiveEvent) {
        if (intent == null) return;
        String url = null;
        String notifExtra = intent.getStringExtra(EXTRA_DEEP_LINK);
        if (notifExtra != null && !notifExtra.trim().isEmpty()) {
            url = notifExtra.trim();
        } else if (intent.getDataString() != null && !intent.getDataString().trim().isEmpty()) {
            url = intent.getDataString().trim();
        }
        if (url != null) {
            pendingDeepLinkUrl = url;
            if (emitLiveEvent) {
                try {
                    JSONObject detail = new JSONObject();
                    detail.put("url", url);
                    dispatchJsEvent("audis-deep-link", detail.toString());
                } catch (Throwable ignored) {}
            }
        }
    }

    @Nullable
    public String consumePendingDeepLinkUrl() {
        String current = pendingDeepLinkUrl;
        pendingDeepLinkUrl = null;
        return current;
    }

    private void setupCustomWebChromeClient() {
        try {
            if (getBridge() == null || getBridge().getWebView() == null) return;
            WebView webView = getBridge().getWebView();
            webView.setBackgroundColor(Color.BLACK);
            // Subclass BridgeWebChromeClient to keep native file/media pickers & permissions intact
            // while replacing Android WebView's default gray video poster with pure black.
            webView.setWebChromeClient(new BridgeWebChromeClient(getBridge()) {
                @Override
                public Bitmap getDefaultVideoPoster() {
                    Bitmap blackPoster = Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888);
                    blackPoster.eraseColor(Color.BLACK);
                    return blackPoster;
                }
            });
        } catch (Throwable ignored) {}
    }

    @Override
    public void onStart() {
        super.onStart();
        applySafeAreaCssVars();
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
