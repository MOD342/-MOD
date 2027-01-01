package com.otakuhub.app;

// OTAKU_BG_ALARM_V2
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.SystemClock;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

public class OtakuBackgroundAlarmReceiver extends BroadcastReceiver {
    public static final String ACTION_PERIODIC_ALARM = "com.otakuhub.app.ACTION_PERIODIC_BG_ALARM";
    private static final int ALARM_REQ_CODE = 9402;
    private static final long INTERVAL_MS = 20L * 60L * 1000L;
    private static final ExecutorService RECEIVER_EXECUTOR = Executors.newSingleThreadExecutor();

    private static PendingIntent buildAlarmIntent(Context ctx, int flags) {
        Intent intent = new Intent(ctx, OtakuBackgroundAlarmReceiver.class);
        intent.setAction(ACTION_PERIODIC_ALARM);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getBroadcast(ctx, ALARM_REQ_CODE, intent, flags);
    }

    public static void schedule(Context ctx) {
        if (ctx == null) return;
        try {
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            PendingIntent pi = buildAlarmIntent(ctx, PendingIntent.FLAG_UPDATE_CURRENT);
            long triggerAt = SystemClock.elapsedRealtime() + INTERVAL_MS;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerAt, pi);
            } else {
                am.set(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerAt, pi);
            }
        } catch (Throwable ignored) {}
    }

    public static void cancel(Context ctx) {
        if (ctx == null) return;
        try {
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            PendingIntent pi = buildAlarmIntent(ctx, PendingIntent.FLAG_NO_CREATE);
            if (pi != null) {
                am.cancel(pi);
                pi.cancel();
            }
        } catch (Throwable ignored) {}
    }

    @Override
    public void onReceive(final Context context, final Intent intent) {
        if (context == null) return;
        final PendingResult pendingResult = goAsync();
        RECEIVER_EXECUTOR.execute(() -> {
            try {
                Context appCtx = context.getApplicationContext();
                SharedPreferences cfgPrefs = appCtx.getSharedPreferences(
                    OtakuBackgroundSyncJobService.PREFS_CONFIG,
                    Context.MODE_PRIVATE
                );
                String raw = cfgPrefs.getString("config_json", "");
                boolean enabled = false;
                boolean fcmPushActive = false;
                if (raw != null && !raw.trim().isEmpty()) {
                    JSONObject obj = new JSONObject(raw);
                    enabled = obj.optBoolean("systemEnabled", false);
                    fcmPushActive = obj.optBoolean("fcmPushActive", false);
                }
                if (enabled && !fcmPushActive) {
                    OtakuBackgroundSyncJobService.syncScheduleFromPrefs(appCtx);
                    OtakuBackgroundSyncJobService.runSyncWorkForContext(appCtx, null);
                } else {
                    OtakuBackgroundSyncJobService.syncScheduleFromPrefs(appCtx);
                    cancel(appCtx);
                }
            } catch (Throwable ignored) {
            } finally {
                try {
                    if (pendingResult != null) pendingResult.finish();
                } catch (Throwable ignored) {}
            }
        });
    }
}
