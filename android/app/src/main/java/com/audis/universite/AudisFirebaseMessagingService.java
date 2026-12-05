package com.audis.universite;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.os.Build;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationCompat;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Map;

/**
 * Native FCM push receiver that displays rich AUDIS notifications
 * even when the application is completely closed or in background.
 */
public class AudisFirebaseMessagingService extends FirebaseMessagingService {

    public static final String PREFS_NAME = "audis_push_prefs";
    public static final String KEY_FCM_TOKEN = "fcm_token";
    public static final String CHANNEL_ID = "audis_rich_alerts";
    public static final String EXTRA_DEEP_LINK = "audis_deep_link";

    @Override
    public void onNewToken(@NonNull String token) {
        super.onNewToken(token);
        if (token.trim().isEmpty()) return;
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putString(KEY_FCM_TOKEN, token.trim()).apply();
        MainActivity.emitFcmTokenIfActive(token.trim());
    }

    @Override
    public void onMessageReceived(@NonNull RemoteMessage message) {
        super.onMessageReceived(message);

        if (Build.VERSION.SDK_INT >= 33 &&
            ActivityCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
            return;
        }

        Map<String, String> data = message.getData();
        RemoteMessage.Notification notif = message.getNotification();

        String title = (notif != null && notif.getTitle() != null && !notif.getTitle().isEmpty())
            ? notif.getTitle()
            : data.getOrDefault("title", "AUDIS");

        String body = (notif != null && notif.getBody() != null && !notif.getBody().isEmpty())
            ? notif.getBody()
            : data.getOrDefault("body", "Nouvelle activité sur AUDIS");

        String imageUrl = "";
        if (notif != null && notif.getImageUrl() != null) {
            imageUrl = notif.getImageUrl().toString();
        } else if (data.containsKey("imageUrl")) {
            imageUrl = data.get("imageUrl");
        } else if (data.containsKey("image")) {
            imageUrl = data.get("image");
        }

        String targetUrl = data.getOrDefault("url", "");
        if (targetUrl == null || targetUrl.trim().isEmpty()) {
            if (data.containsKey("chatId")) {
                targetUrl = "/?chatId=" + UriEncodeSafe(data.get("chatId"));
            } else if (data.containsKey("productId")) {
                targetUrl = "/produit/" + UriEncodeSafe(data.get("productId"));
            } else if (data.containsKey("videoId")) {
                targetUrl = "/video/" + UriEncodeSafe(data.get("videoId"));
            } else if (data.containsKey("sellerId")) {
                targetUrl = "/?sellerId=" + UriEncodeSafe(data.get("sellerId"));
            } else {
                targetUrl = "/";
            }
        }

        Bitmap bitmap = null;
        if (imageUrl != null && (imageUrl.startsWith("https://") || imageUrl.startsWith("http://"))) {
            bitmap = downloadBitmap(imageUrl);
        }

        int notifId = (int) (System.currentTimeMillis() & 0xFFFFFF);
        showNotification(this, notifId, title, body, bitmap, targetUrl);
    }

    public static void showNotification(
        @NonNull Context ctx,
        int notifId,
        @Nullable String title,
        @Nullable String body,
        @Nullable Bitmap picture,
        @Nullable String targetUrl
    ) {
        try {
            NotificationManager manager = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager == null) return;

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "Notifications AUDIS",
                    NotificationManager.IMPORTANCE_HIGH
                );
                channel.setDescription("Messages, appels, boosts et suggestions AUDIS");
                channel.enableVibration(true);
                manager.createNotificationChannel(channel);
            }

            Intent openIntent = new Intent(ctx, MainActivity.class);
            openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
            if (targetUrl != null && !targetUrl.trim().isEmpty()) {
                openIntent.putExtra(EXTRA_DEEP_LINK, targetUrl.trim());
            }

            int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                piFlags |= PendingIntent.FLAG_IMMUTABLE;
            }
            PendingIntent pendingIntent = PendingIntent.getActivity(ctx, notifId, openIntent, piFlags);

            NotificationCompat.Builder builder = new NotificationCompat.Builder(ctx, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_audis)
                .setColor(Color.parseColor("#2563EB"))
                .setContentTitle(title != null && !title.isEmpty() ? title : "AUDIS")
                .setContentText(body != null ? body : "")
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setDefaults(NotificationCompat.DEFAULT_ALL)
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

    private static String UriEncodeSafe(@Nullable String val) {
        if (val == null) return "";
        return android.net.Uri.encode(val.trim());
    }

    @Nullable
    private static Bitmap downloadBitmap(@NonNull String rawUrl) {
        HttpURLConnection conn = null;
        InputStream in = null;
        try {
            URL url = new URL(rawUrl);
            conn = (HttpURLConnection) url.openConnection();
            conn.setConnectTimeout(5000);
            conn.setReadTimeout(5000);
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
