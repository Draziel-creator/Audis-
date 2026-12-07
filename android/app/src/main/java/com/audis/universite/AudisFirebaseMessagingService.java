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
 * (messages, calls, orders, follows, boosts) even when the app is completely closed.
 */
public class AudisFirebaseMessagingService extends FirebaseMessagingService {

    public static final String PREFS_NAME = "audis_push_prefs";
    public static final String KEY_FCM_TOKEN = "fcm_token";
    public static final String CHANNEL_ID = "audis_rich_alerts";
    public static final String EXTRA_DEEP_LINK = "audis_deep_link";

    @Override
    public void onNewToken(@NonNull String token) {
        super.onNewToken(token);
        String trimmed = token.trim();
        if (trimmed.isEmpty()) return;
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putString(KEY_FCM_TOKEN, trimmed).apply();
        MainActivity.emitFcmTokenIfActive(trimmed);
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
        String pushType = data.getOrDefault("type", "");

        String title = (notif != null && notif.getTitle() != null && !notif.getTitle().isEmpty())
            ? notif.getTitle()
            : data.getOrDefault("title", data.getOrDefault("senderName", "AUDIS"));

        String body = (notif != null && notif.getBody() != null && !notif.getBody().isEmpty())
            ? notif.getBody()
            : data.getOrDefault("body", "Nouveau message sur AUDIS");

        String imageUrl = "";
        if (notif != null && notif.getImageUrl() != null) {
            imageUrl = notif.getImageUrl().toString();
        } else if (data.containsKey("imageUrl")) {
            imageUrl = data.get("imageUrl");
        } else if (data.containsKey("image")) {
            imageUrl = data.get("image");
        }

        String avatarUrl = data.getOrDefault("senderPhoto", data.getOrDefault("avatar", ""));

        String targetUrl = data.getOrDefault("url", "");
        String chatId = data.getOrDefault("chatId", "");
        if (targetUrl == null || targetUrl.trim().isEmpty()) {
            if (chatId != null && !chatId.trim().isEmpty()) {
                targetUrl = "/?chatId=" + uriEncodeSafe(chatId);
            } else if (data.containsKey("productId")) {
                targetUrl = "/produit/" + uriEncodeSafe(data.get("productId"));
            } else if (data.containsKey("videoId")) {
                targetUrl = "/video/" + uriEncodeSafe(data.get("videoId"));
            } else if (data.containsKey("sellerId")) {
                targetUrl = "/?sellerId=" + uriEncodeSafe(data.get("sellerId"));
            } else {
                targetUrl = "/";
            }
        }

        Bitmap pictureBitmap = null;
        if (imageUrl != null && (imageUrl.startsWith("https://") || imageUrl.startsWith("http://"))) {
            pictureBitmap = downloadBitmap(imageUrl);
        }

        Bitmap avatarBitmap = null;
        if (avatarUrl != null && (avatarUrl.startsWith("https://") || avatarUrl.startsWith("http://"))) {
            avatarBitmap = avatarUrl.equals(imageUrl) ? pictureBitmap : downloadBitmap(avatarUrl);
        }

        int notifId = (chatId != null && !chatId.trim().isEmpty())
            ? Math.abs(chatId.hashCode()) & 0x7FFFFFFF
            : (int) (System.currentTimeMillis() & 0xFFFFFF);

        String category = "incoming_call".equals(pushType)
            ? NotificationCompat.CATEGORY_CALL
            : "chat_message".equals(pushType)
                ? NotificationCompat.CATEGORY_MESSAGE
                : NotificationCompat.CATEGORY_SOCIAL;

        showNotification(this, notifId, title, body, pictureBitmap, avatarBitmap, targetUrl, category);
    }

    public static void showNotification(
        @NonNull Context ctx,
        int notifId,
        @Nullable String title,
        @Nullable String body,
        @Nullable Bitmap picture,
        @Nullable String targetUrl
    ) {
        showNotification(ctx, notifId, title, body, picture, null, targetUrl, NotificationCompat.CATEGORY_SOCIAL);
    }

    public static void showNotification(
        @NonNull Context ctx,
        int notifId,
        @Nullable String title,
        @Nullable String body,
        @Nullable Bitmap picture,
        @Nullable Bitmap avatar,
        @Nullable String targetUrl,
        @Nullable String category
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
                channel.setDescription("Messages, appels, commandes, boosts et alertes AUDIS");
                channel.enableVibration(true);
                channel.setShowBadge(true);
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
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setDefaults(NotificationCompat.DEFAULT_ALL)
                .setContentIntent(pendingIntent);

            if (category != null && !category.isEmpty()) {
                builder.setCategory(category);
            }

            if (picture != null) {
                builder.setLargeIcon(avatar != null ? avatar : picture);
                builder.setStyle(
                    new NotificationCompat.BigPictureStyle()
                        .bigPicture(picture)
                        .bigLargeIcon((Bitmap) null)
                        .setSummaryText(body != null ? body : "")
                );
            } else {
                if (avatar != null) {
                    builder.setLargeIcon(avatar);
                }
                if (body != null && body.length() > 40) {
                    builder.setStyle(new NotificationCompat.BigTextStyle().bigText(body));
                }
            }

            manager.notify(notifId, builder.build());
        } catch (Throwable ignored) {}
    }

    private static String uriEncodeSafe(@Nullable String val) {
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
