package com.audis.universite;

import android.Manifest;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.annotation.NonNull;
import androidx.core.app.ActivityCompat;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.util.Calendar;

/**
 * Periodic Android WorkManager background worker delivering the daily
 * 7h, 12h and 19h AUDIS motivation notifications even when the app is completely closed.
 */
public class AudisDailyNotificationWorker extends Worker {

    private static final String PREFS = "audis_daily_worker_prefs";

    private static final String[] MORNING_7H = new String[] {
        "Bonjour Champion ! Des clients t'attendent sur AUDIS, viens faire de l'argent aujourd'hui !",
        "Réveil de boss ! C'est l'heure de propulser tes services et de prendre de l'avance !",
        "Debout vainqueur ! De nouvelles demandes et vidéos t'attendent sur AUDIS !",
        "Nouvelle journée, nouveaux gains ! Vérifie tes alertes et commandes sur AUDIS !",
        "L'avenir appartient à ceux qui publient tôt ! Découvre les opportunités du matin !"
    };

    private static final String[] MIDDAY_12H = new String[] {
        "Pause de midi ! Consulte les nouvelles offres et les Réels populaires sur AUDIS !",
        "Midi sonne ! Des membres cherchent des produits et services en ce moment !",
        "Pause rentable ! Fais un tour sur tes messages privés pour conclure tes ventes !",
        "Boost de midi ! Vérifie les statistiques de tes annonces sur AUDIS !"
    };

    private static final String[] EVENING_19H = new String[] {
        "Bonne soirée ! Fais le point sur tes ventes et tes messages du jour sur AUDIS !",
        "Soirée gagnante ! De nouvelles vidéos Réels et offres boostées sont en ligne !",
        "Bilan du soir ! Un nouveau message ou abonné t'attend peut-être sur AUDIS !"
    };

    public AudisDailyNotificationWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        Context ctx = getApplicationContext();

        if (Build.VERSION.SDK_INT >= 33 &&
            ActivityCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
            return Result.success();
        }

        Calendar cal = Calendar.getInstance();
        int hour = cal.get(Calendar.HOUR_OF_DAY);
        int year = cal.get(Calendar.YEAR);
        int dayOfYear = cal.get(Calendar.DAY_OF_YEAR);
        String todayPrefix = year + "_" + dayOfYear + "_";

        String slot = null;
        String title = null;
        String body = null;
        int notifId = 7100;

        if (hour >= 7 && hour < 11) {
            slot = "7h";
            title = "AUDIS Motivation du Matin";
            body = MORNING_7H[dayOfYear % MORNING_7H.length];
            notifId = 7101;
        } else if (hour >= 12 && hour < 16) {
            slot = "12h";
            title = "AUDIS Opportunités de Midi";
            body = MIDDAY_12H[dayOfYear % MIDDAY_12H.length];
            notifId = 7102;
        } else if (hour >= 19 && hour < 22) {
            slot = "19h";
            title = "AUDIS Bilan du Soir";
            body = EVENING_19H[dayOfYear % EVENING_19H.length];
            notifId = 7103;
        }

        if (slot == null) {
            return Result.success();
        }

        SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String key = "sent_" + todayPrefix + slot;
        if (prefs.getBoolean(key, false)) {
            return Result.success();
        }

        AudisFirebaseMessagingService.showNotification(ctx, notifId, title, body, null, "/");
        prefs.edit().putBoolean(key, true).apply();
        return Result.success();
    }
}
