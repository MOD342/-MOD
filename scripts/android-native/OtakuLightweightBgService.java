package com.otakuhub.app;

// OTAKU_LIGHT_BG_V4
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Build;
import android.os.IBinder;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONObject;

public class OtakuLightweightBgService extends Service {
    public static final int FOREGROUND_NOTIF_ID = 9405;
    public static final String CHANNEL_ID = "animemod_bg_monitor";
    private ScheduledExecutorService scheduler;
    private final AtomicBoolean stopped = new AtomicBoolean(false);

    public static void syncWithPrefs(Context ctx, boolean shouldRun) {
        if (ctx == null) return;
        try {
            Intent intent = new Intent(ctx, OtakuLightweightBgService.class);
            if (!shouldRun) {
                ctx.stopService(intent);
                return;
            }
            if (Build.VERSION.SDK_INT >= 33 &&
                ContextCompat.checkSelfPermission(ctx, "android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) {
                return;
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                ContextCompat.startForegroundService(ctx, intent);
            } else {
                ctx.startService(intent);
            }
        } catch (Throwable ignored) {}
    }

    @Override
    public void onCreate() {
        super.onCreate();
        stopped.set(false);
        startForegroundSafely();
        scheduler = Executors.newSingleThreadScheduledExecutor();
        scheduler.scheduleAtFixedRate(() -> {
            try {
                if (stopped.get()) return;
                SharedPreferences cfgPrefs = getApplicationContext().getSharedPreferences(
                    OtakuBackgroundSyncJobService.PREFS_CONFIG,
                    Context.MODE_PRIVATE
                );
                String raw = cfgPrefs.getString("config_json", "");
                boolean active = false;
                if (raw != null && !raw.trim().isEmpty()) {
                    JSONObject obj = new JSONObject(raw);
                    active = obj.optBoolean("systemEnabled", false)
                        && obj.optBoolean("lightweightBgEnabled", true)
                        && !obj.optBoolean("fcmPushActive", false);
                }
                if (!active) {
                    stopGracefully();
                    return;
                }
                OtakuBackgroundSyncJobService.runSyncWorkForContext(getApplicationContext(), stopped);
            } catch (Throwable ignored) {}
        }, 90L, 900L, TimeUnit.SECONDS);
    }

    private void stopGracefully() {
        stopped.set(true);
        if (scheduler != null) {
            try { scheduler.shutdownNow(); } catch (Throwable ignored) {}
            scheduler = null;
        }
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE);
            } else {
                stopForeground(true);
            }
        } catch (Throwable ignored) {}
        try { stopSelf(); } catch (Throwable ignored) {}
    }

    private void startForegroundSafely() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm != null && nm.getNotificationChannel(CHANNEL_ID) == null) {
                    NotificationChannel ch = new NotificationChannel(
                        CHANNEL_ID,
                        "المزامنة الخفيفة بالخلفية",
                        NotificationManager.IMPORTANCE_MIN
                    );
                    ch.setShowBadge(false);
                    ch.setSound(null, null);
                    ch.enableVibration(false);
                    nm.createNotificationChannel(ch);
                }
            }

            int smallIconRes = getResources().getIdentifier("ic_stat_otakumod", "drawable", getPackageName());
            if (smallIconRes == 0) smallIconRes = getApplicationInfo().icon;

            Intent openIntent = new Intent(this, MainActivity.class);
            openIntent.setAction(Intent.ACTION_MAIN);
            openIntent.addCategory(Intent.CATEGORY_LAUNCHER);
            openIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                piFlags |= PendingIntent.FLAG_IMMUTABLE;
            }
            PendingIntent pi = PendingIntent.getActivity(this, FOREGROUND_NOTIF_ID, openIntent, piFlags);

            NotificationCompat.Builder bgBuilder = new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(smallIconRes)
                .setColor(0xFFFF1744)
                .setContentTitle("متابعة التحديثات")
                .setContentText("فحص التحديثات بالخلفية")
                .setOngoing(true)
                .setSilent(true)
                .setPriority(NotificationCompat.PRIORITY_MIN)
                .setCategory(NotificationCompat.CATEGORY_SERVICE)
                .setContentIntent(pi);
            try {
                int largeRes = getResources().getIdentifier("ic_notification_large", "drawable", getPackageName());
                if (largeRes != 0) {
                    Bitmap appLogo = BitmapFactory.decodeResource(getResources(), largeRes);
                    if (appLogo != null) bgBuilder.setLargeIcon(appLogo);
                }
            } catch (Throwable ignored) {}
            Notification notif = bgBuilder.build();

            if (Build.VERSION.SDK_INT >= 34) {
                startForeground(FOREGROUND_NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
            } else {
                startForeground(FOREGROUND_NOTIF_ID, notif);
            }
        } catch (Throwable ignored) {
            stopSelf();
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        return START_NOT_STICKY;
    }

    @Override
    public void onTimeout(int startId) {
        stopGracefully();
    }

    @Override
    public void onTimeout(int startId, int fgsType) {
        stopGracefully();
    }

    @Override
    public void onDestroy() {
        stopped.set(true);
        if (scheduler != null) {
            try { scheduler.shutdownNow(); } catch (Throwable ignored) {}
            scheduler = null;
        }
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE);
            }
        } catch (Throwable ignored) {}
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
