package com.otakuhub.app;

// OTAKU_BG_JOB_V8
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONArray;
import org.json.JSONObject;

public class OtakuBackgroundSyncJobService extends JobService {
    public static final int JOB_ID = 9401;
    public static final String PREFS_CONFIG = "otakumod_bg_prefs";
    public static final String PREFS_STATE = "otakumod_bg_state";
    private static final String DEFAULT_API_BASE = "https://mod.z-mod342.workers.dev";
    private static final Object SYNC_LOCK = new Object();
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean cancelled = new AtomicBoolean(false);

    public static void syncScheduleFromPrefs(Context ctx) {
        if (ctx == null) return;
        try {
            SharedPreferences prefs = ctx.getSharedPreferences(PREFS_CONFIG, Context.MODE_PRIVATE);
            String raw = prefs.getString("config_json", "");
            boolean enabled = false;
            boolean fcmPushActive = false;
            boolean lightweightBgEnabled = true;
            if (raw != null && !raw.trim().isEmpty()) {
                JSONObject obj = new JSONObject(raw);
                enabled = obj.optBoolean("systemEnabled", false);
                fcmPushActive = obj.optBoolean("fcmPushActive", false);
                lightweightBgEnabled = obj.optBoolean("lightweightBgEnabled", true);
            }
            if (fcmPushActive) {
                cancel(ctx);
                OtakuBackgroundAlarmReceiver.cancel(ctx);
                OtakuLightweightBgService.syncWithPrefs(ctx, false);
                return;
            }
            if (enabled) {
                schedule(ctx);
                OtakuBackgroundAlarmReceiver.schedule(ctx);
                OtakuLightweightBgService.syncWithPrefs(ctx, lightweightBgEnabled);
            } else {
                cancel(ctx);
                OtakuBackgroundAlarmReceiver.cancel(ctx);
                OtakuLightweightBgService.syncWithPrefs(ctx, false);
            }
        } catch (Throwable ignored) {}
    }

    public static boolean isJobScheduled(Context ctx) {
        if (ctx == null) return false;
        try {
            JobScheduler scheduler = (JobScheduler) ctx.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (scheduler == null) return false;
            List<JobInfo> jobs = scheduler.getAllPendingJobs();
            if (jobs != null) {
                for (JobInfo j : jobs) {
                    if (j != null && j.getId() == JOB_ID) return true;
                }
            }
        } catch (Throwable ignored) {}
        return false;
    }

    public static void schedule(Context ctx) {
        if (ctx == null) return;
        try {
            JobScheduler scheduler = (JobScheduler) ctx.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (scheduler == null) return;
            if (isJobScheduled(ctx)) return;

            ComponentName component = new ComponentName(ctx, OtakuBackgroundSyncJobService.class);
            JobInfo.Builder builder = new JobInfo.Builder(JOB_ID, component)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                builder.setPeriodic(15L * 60L * 1000L, 5L * 60L * 1000L);
            } else {
                builder.setPeriodic(15L * 60L * 1000L);
            }

            if (ContextCompat.checkSelfPermission(ctx, "android.permission.RECEIVE_BOOT_COMPLETED") == PackageManager.PERMISSION_GRANTED) {
                builder.setPersisted(true);
            }
            scheduler.schedule(builder.build());
        } catch (Throwable ignored) {}
    }

    public static void cancel(Context ctx) {
        if (ctx == null) return;
        try {
            JobScheduler scheduler = (JobScheduler) ctx.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (scheduler != null) {
                scheduler.cancel(JOB_ID);
            }
        } catch (Throwable ignored) {}
    }

    @Override
    public boolean onStartJob(final JobParameters params) {
        cancelled.set(false);
        executor.execute(() -> {
            try {
                runSyncWorkForContext(getApplicationContext(), cancelled);
            } catch (Throwable ignored) {
            } finally {
                try {
                    jobFinished(params, false);
                } catch (Throwable ignored) {}
            }
        });
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        cancelled.set(true);
        return true;
    }

    @Override
    public void onDestroy() {
        cancelled.set(true);
        try { executor.shutdownNow(); } catch (Throwable ignored) {}
        super.onDestroy();
    }

    public static int runSyncWorkForContext(Context ctx, AtomicBoolean cancelFlag) {
        if (ctx == null) return 0;
        synchronized (SYNC_LOCK) {
            return runSyncWorkInternal(ctx.getApplicationContext(), cancelFlag);
        }
    }

    private static int runSyncWorkInternal(Context ctx, AtomicBoolean cancelFlag) {
        SharedPreferences statePrefs = ctx.getSharedPreferences(PREFS_STATE, Context.MODE_PRIVATE);
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(ctx, "android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) {
            statePrefs.edit()
                .putLong("last_run_at", System.currentTimeMillis())
                .putString("last_result", "permission_denied")
                .apply();
            return 0;
        }

        SharedPreferences cfgPrefs = ctx.getSharedPreferences(PREFS_CONFIG, Context.MODE_PRIVATE);
        String rawCfg = cfgPrefs.getString("config_json", "");
        if (rawCfg == null || rawCfg.trim().isEmpty()) {
            return 0;
        }

        JSONObject cfg;
        try {
            cfg = new JSONObject(rawCfg);
        } catch (Throwable ignored) {
            return 0;
        }

        if (!cfg.optBoolean("systemEnabled", false) || cfg.optBoolean("fcmPushActive", false)) {
            return 0;
        }

        long now = System.currentTimeMillis();
        long lastRunAt = statePrefs.getLong("last_run_at", 0L);
        if (lastRunAt > 0L && (now - lastRunAt) < 180000L) {
            return 0;
        }

        String episodesMode = cfg.optString("episodes", "all");
        String mangaMode = cfg.optString("manga", "all");
        boolean systemBroadcasts = cfg.optBoolean("systemBroadcasts", true);
        boolean dataSaver = cfg.optBoolean("dataSaver", false);
        String apiBase = normalizeApiBase(cfg.optString("apiBaseUrl", DEFAULT_API_BASE));

        Set<String> trackedAnimeIds = readJsonStringSet(cfg.optJSONArray("trackedAnimeIds"), false);
        Set<String> trackedAnimeTitles = readJsonStringSet(cfg.optJSONArray("trackedAnimeTitles"), true);
        Set<String> trackedMangaIds = readJsonStringSet(cfg.optJSONArray("trackedMangaIds"), false);
        Set<String> trackedMangaTitles = readJsonStringSet(cfg.optJSONArray("trackedMangaTitles"), true);

        List<String> knownEpisodesList = readStateList(statePrefs, "known_episodes");
        List<String> knownMangaList = readStateList(statePrefs, "known_manga");
        List<String> knownGlobalsList = readStateList(statePrefs, "known_globals");
        List<String> sentKeysList = readStateList(statePrefs, "sent_keys");

        Set<String> knownEpisodes = new HashSet<>(knownEpisodesList);
        Set<String> knownManga = new HashSet<>(knownMangaList);
        Set<String> knownGlobals = new HashSet<>(knownGlobalsList);
        Set<String> sentKeys = new HashSet<>(sentKeysList);

        int postedCount = 0;

        if ((cancelFlag == null || !cancelFlag.get()) && !"off".equalsIgnoreCase(episodesMode)) {
            postedCount += checkRecentEpisodes(
                ctx, apiBase, episodesMode, dataSaver,
                trackedAnimeIds, trackedAnimeTitles,
                knownEpisodes, knownEpisodesList, sentKeys, sentKeysList
            );
        }

        if ((cancelFlag == null || !cancelFlag.get()) && !"off".equalsIgnoreCase(mangaMode)) {
            postedCount += checkRecentManga(
                ctx, apiBase, mangaMode, dataSaver,
                trackedMangaIds, trackedMangaTitles,
                knownManga, knownMangaList, sentKeys, sentKeysList
            );
        }

        if ((cancelFlag == null || !cancelFlag.get()) && systemBroadcasts) {
            String fbProj = cfg.optString("firebaseProjectId", "").trim();
            String fbDb = cfg.optString("firebaseDbId", "").trim();
            String fbKey = cfg.optString("firebaseApiKey", "").trim();
            if (!fbProj.isEmpty() && !fbDb.isEmpty() && !fbKey.isEmpty()) {
                postedCount += checkGlobalNotifications(
                    ctx, apiBase, dataSaver, fbProj, fbDb, fbKey,
                    knownGlobals, knownGlobalsList, sentKeys, sentKeysList
                );
            }
        }

        saveStateList(statePrefs, "known_episodes", knownEpisodesList, 160);
        saveStateList(statePrefs, "known_manga", knownMangaList, 160);
        saveStateList(statePrefs, "known_globals", knownGlobalsList, 80);
        saveStateList(statePrefs, "sent_keys", sentKeysList, 180);
        statePrefs.edit()
            .putLong("last_run_at", System.currentTimeMillis())
            .putString("last_result", "ok_posted_" + postedCount)
            .apply();
        return postedCount;
    }

    private static int checkRecentEpisodes(
        Context ctx,
        String apiBase,
        String mode,
        boolean dataSaver,
        Set<String> trackedIds,
        Set<String> trackedTitles,
        Set<String> knownSet,
        List<String> knownList,
        Set<String> sentSet,
        List<String> sentList
    ) {
        int posted = 0;
        try {
            String body = httpGetString(apiBase + "/api/anime/recent?page=1");
            if (body == null) return 0;
            JSONObject root = new JSONObject(body);
            if (!root.optBoolean("success", false)) return 0;
            JSONArray data = root.optJSONArray("data");
            if (data == null || data.length() == 0) return 0;

            boolean wasEmpty = knownSet.isEmpty();
            List<JSONObject> unseen = new ArrayList<>();
            List<JSONObject> trackedUnseen = new ArrayList<>();

            int max = Math.min(18, data.length());
            for (int i = 0; i < max; i++) {
                JSONObject item = data.optJSONObject(i);
                if (item == null) continue;
                JSONObject animeObj = item.optJSONObject("animeId");
                if (animeObj == null) animeObj = item.optJSONObject("anime");

                String rawAnimeId = "";
                if (animeObj != null) {
                    rawAnimeId = firstNonEmpty(
                        animeObj.optString("_id", ""),
                        animeObj.optString("id", ""),
                        animeObj.optString("mal_id", "")
                    );
                } else {
                    rawAnimeId = item.optString("animeId", "");
                }
                String animeId = firstNonEmpty(rawAnimeId, item.optString("mal_id", ""), item.optString("okanimeSlug", ""));
                String rawTitle = animeObj != null
                    ? firstNonEmpty(animeObj.optString("titleAr", ""), animeObj.optString("title", ""), item.optString("title", ""))
                    : item.optString("title", "");
                String cleanTitle = rawTitle.replaceAll("\\s*\\(?\\s*الحلقة\\s*\\d+[\\d.]*\\s*\\)?\\s*", " ").replaceAll("\\s+", " ").trim();
                if (cleanTitle.isEmpty()) cleanTitle = rawTitle.trim();
                if (animeId.isEmpty() || cleanTitle.isEmpty() || "[object Object]".equals(animeId)) continue;

                String epStr = firstNonEmpty(
                    optNumberOrString(item, "episode"),
                    optNumberOrString(item, "episodeNumber"),
                    optNumberOrString(item, "num"),
                    optNumberOrString(item, "ep")
                );
                String key = "ep:" + animeId + ":" + (epStr.isEmpty() ? "latest" : epStr);
                String slug = firstNonEmpty(
                    item.optString("okanimeSlug", ""),
                    animeObj != null ? animeObj.optString("okanimeSlug", "") : ""
                );
                String poster = resolveAssetUrl(
                    firstNonEmpty(
                        animeObj != null ? animeObj.optString("posterUrl", "") : "",
                        item.optString("posterUrl", ""),
                        item.optString("thumbnailUrl", ""),
                        animeObj != null ? animeObj.optString("thumbnailUrl", "") : "",
                        item.optString("image", "")
                    ),
                    apiBase
                );

                if (wasEmpty) {
                    appendUnique(knownSet, knownList, key);
                } else if (!knownSet.contains(key) && !sentSet.contains(key)) {
                    appendUnique(knownSet, knownList, key);
                    JSONObject cand = new JSONObject();
                    cand.put("key", key);
                    cand.put("animeId", animeId);
                    cand.put("title", cleanTitle);
                    cand.put("epStr", epStr);
                    cand.put("slug", slug);
                    cand.put("poster", poster);
                    unseen.add(cand);

                    String normTitle = normalizeMatchKey(cleanTitle);
                    if (trackedIds.contains(animeId) || (!normTitle.isEmpty() && trackedTitles.contains(normTitle))) {
                        trackedUnseen.add(cand);
                    }
                } else {
                    appendUnique(knownSet, knownList, key);
                }
            }

            if (wasEmpty || unseen.isEmpty()) return 0;
            List<JSONObject> picks = new ArrayList<>();
            if ("tracked".equalsIgnoreCase(mode)) {
                for (int i = 0; i < Math.min(2, trackedUnseen.size()); i++) picks.add(trackedUnseen.get(i));
            } else if (!trackedUnseen.isEmpty()) {
                for (int i = 0; i < Math.min(2, trackedUnseen.size()); i++) picks.add(trackedUnseen.get(i));
            } else {
                picks.add(unseen.get(0));
            }

            for (JSONObject p : picks) {
                String key = p.getString("key");
                appendUnique(sentSet, sentList, key);
                String epStr = p.optString("epStr", "");
                String title = p.optString("title", "");
                String animeId = p.optString("animeId", "");
                String slug = p.optString("slug", "");
                String notifTitle = title;
                String notifBody = !epStr.isEmpty()
                    ? ("الحلقة " + epStr + " متوفرة الآن")
                    : "حلقة جديدة متوفرة الآن";

                JSONObject meta = new JSONObject();
                meta.put("animeId", animeId);
                if (!slug.isEmpty()) meta.put("okanimeSlug", slug);
                meta.put("title", title);
                if (!epStr.isEmpty()) meta.put("episodeNumber", epStr);

                JSONObject extra = new JSONObject();
                extra.put("linkTo", !epStr.isEmpty() ? ("watch_episode:" + animeId + ":" + epStr) : ("anime_details:" + animeId));
                extra.put("metadata", meta);

                showRichNotification(ctx, Math.abs(key.hashCode()), key, notifTitle, notifBody, "animemod_episodes", dataSaver ? "" : p.optString("poster", ""), extra.toString());
                posted++;
            }
        } catch (Throwable ignored) {}
        return posted;
    }

    private static int checkRecentManga(
        Context ctx,
        String apiBase,
        String mode,
        boolean dataSaver,
        Set<String> trackedIds,
        Set<String> trackedTitles,
        Set<String> knownSet,
        List<String> knownList,
        Set<String> sentSet,
        List<String> sentList
    ) {
        int posted = 0;
        try {
            String body = httpGetString(apiBase + "/api/manga/hub?origin=all&page=1");
            if (body == null) return 0;
            JSONObject root = new JSONObject(body);
            JSONObject dataObj = root.optJSONObject("data");
            JSONArray latest = dataObj != null ? dataObj.optJSONArray("latest") : root.optJSONArray("data");
            if (latest == null || latest.length() == 0) return 0;

            boolean wasEmpty = knownSet.isEmpty();
            List<JSONObject> unseen = new ArrayList<>();
            List<JSONObject> trackedUnseen = new ArrayList<>();

            int max = Math.min(18, latest.length());
            for (int i = 0; i < max; i++) {
                JSONObject item = latest.optJSONObject(i);
                if (item == null) continue;
                String mangaId = firstNonEmpty(item.optString("_id", ""), item.optString("id", ""));
                String title = firstNonEmpty(item.optString("titleAr", ""), item.optString("title", ""));
                if (mangaId.isEmpty() || title.isEmpty()) continue;

                String format = item.optString("mediaFormat", "");
                String origin = item.optString("countryOfOrigin", "");
                String kindWord = ("manhwa".equalsIgnoreCase(format) || "KR".equalsIgnoreCase(origin))
                    ? "مانهوا"
                    : (("manhua".equalsIgnoreCase(format) || "CN".equalsIgnoreCase(origin)) ? "مانها" : "مانجا");
                String chStr = firstNonEmpty(optNumberOrString(item, "latestChapterNum"), optNumberOrString(item, "chaptersCount"));
                String key = "manga:" + mangaId + ":" + (chStr.isEmpty() ? "hot" : chStr);
                String poster = resolveAssetUrl(
                    firstNonEmpty(item.optString("posterUrl", ""), item.optString("coverImage", ""), item.optString("image", "")),
                    apiBase
                );

                if (wasEmpty) {
                    appendUnique(knownSet, knownList, key);
                } else if (!knownSet.contains(key) && !sentSet.contains(key)) {
                    appendUnique(knownSet, knownList, key);
                    JSONObject cand = new JSONObject();
                    cand.put("key", key);
                    cand.put("mangaId", mangaId);
                    cand.put("title", title);
                    cand.put("kindWord", kindWord);
                    cand.put("chStr", chStr);
                    cand.put("poster", poster);
                    unseen.add(cand);

                    String normTitle = normalizeMatchKey(title);
                    if (trackedIds.contains(mangaId) || (!normTitle.isEmpty() && trackedTitles.contains(normTitle))) {
                        trackedUnseen.add(cand);
                    }
                } else {
                    appendUnique(knownSet, knownList, key);
                }
            }

            if (wasEmpty || unseen.isEmpty()) return 0;
            List<JSONObject> picks = new ArrayList<>();
            if ("tracked".equalsIgnoreCase(mode)) {
                for (int i = 0; i < Math.min(2, trackedUnseen.size()); i++) picks.add(trackedUnseen.get(i));
            } else if (!trackedUnseen.isEmpty()) {
                for (int i = 0; i < Math.min(2, trackedUnseen.size()); i++) picks.add(trackedUnseen.get(i));
            } else {
                picks.add(unseen.get(0));
            }

            for (JSONObject p : picks) {
                String key = p.getString("key");
                appendUnique(sentSet, sentList, key);
                String chStr = p.optString("chStr", "");
                String title = p.optString("title", "");
                String kindWord = p.optString("kindWord", "مانجا");
                String mangaId = p.optString("mangaId", "");
                String notifTitle = title;
                String notifBody = !chStr.isEmpty()
                    ? ("الفصل " + chStr + " متوفر الآن")
                    : "فصل جديد متوفر الآن";

                JSONObject meta = new JSONObject();
                meta.put("mangaId", mangaId);
                meta.put("title", title);
                if (!chStr.isEmpty()) meta.put("chapterNumber", chStr);

                JSONObject extra = new JSONObject();
                extra.put("linkTo", "manga_details:" + mangaId);
                extra.put("metadata", meta);

                showRichNotification(ctx, Math.abs(key.hashCode()), key, notifTitle, notifBody, "animemod_episodes", dataSaver ? "" : p.optString("poster", ""), extra.toString());
                posted++;
            }
        } catch (Throwable ignored) {}
        return posted;
    }

    private static int checkGlobalNotifications(
        Context ctx,
        String apiBase,
        boolean dataSaver,
        String proj,
        String db,
        String apiKey,
        Set<String> knownSet,
        List<String> knownList,
        Set<String> sentSet,
        List<String> sentList
    ) {
        int posted = 0;
        try {
            String url = "https://firestore.googleapis.com/v1/projects/" + URLEncoder.encode(proj, "UTF-8")
                + "/databases/" + URLEncoder.encode(db, "UTF-8")
                + "/documents:runQuery?key=" + URLEncoder.encode(apiKey, "UTF-8");
            JSONObject fromEntry = new JSONObject().put("collectionId", "globalNotifications");
            JSONObject orderEntry = new JSONObject()
                .put("field", new JSONObject().put("fieldPath", "createdAt"))
                .put("direction", "DESCENDING");
            JSONObject structuredQuery = new JSONObject()
                .put("from", new JSONArray().put(fromEntry))
                .put("orderBy", new JSONArray().put(orderEntry))
                .put("limit", 5);
            String reqPayload = new JSONObject().put("structuredQuery", structuredQuery).toString();
            String body = httpPostJson(url, reqPayload);
            if (body == null) return 0;
            JSONArray rows = new JSONArray(body);
            if (rows.length() == 0) return 0;

            boolean wasEmpty = knownSet.isEmpty();
            for (int i = 0; i < rows.length(); i++) {
                JSONObject row = rows.optJSONObject(i);
                JSONObject doc = row != null ? row.optJSONObject("document") : null;
                if (doc == null) continue;
                String name = doc.optString("name", "");
                int slash = name.lastIndexOf('/');
                String docId = slash >= 0 ? name.substring(slash + 1) : name;
                if (docId.isEmpty()) continue;

                String gKey = "global:" + docId;
                if (wasEmpty) {
                    appendUnique(knownSet, knownList, docId);
                    continue;
                }
                if (knownSet.contains(docId) || sentSet.contains(gKey)) {
                    appendUnique(knownSet, knownList, docId);
                    continue;
                }
                appendUnique(knownSet, knownList, docId);
                if (posted >= 2) continue;

                JSONObject fields = doc.optJSONObject("fields");
                if (fields == null) continue;
                String title = readFsString(fields, "title");
                String msgBody = readFsString(fields, "body");
                if (title.isEmpty()) title = "إعلان جديد";
                String img = resolveAssetUrl(readFsString(fields, "imageUrl"), apiBase);
                String linkTo = readFsString(fields, "linkTo");
                if (linkTo.isEmpty()) linkTo = "notifications";

                appendUnique(sentSet, sentList, gKey);
                JSONObject extra = new JSONObject();
                extra.put("linkTo", linkTo);
                extra.put("notifId", docId);

                showRichNotification(ctx, Math.abs(gKey.hashCode()), gKey, title, msgBody, "animemod_system", dataSaver ? "" : img, extra.toString());
                posted++;
            }
        } catch (Throwable ignored) {}
        return posted;
    }

    private static String readFsString(JSONObject fields, String name) {
        try {
            JSONObject f = fields.optJSONObject(name);
            return f != null ? f.optString("stringValue", "") : "";
        } catch (Throwable ignored) {
            return "";
        }
    }

    private static String normalizeApiBase(String raw) {
        String s = raw != null ? raw.trim() : "";
        if (!s.startsWith("https://") && !s.startsWith("http://")) return DEFAULT_API_BASE;
        while (s.endsWith("/")) s = s.substring(0, s.length() - 1);
        return s.isEmpty() ? DEFAULT_API_BASE : s;
    }

    private static String resolveAssetUrl(String rawUrl, String apiBase) {
        if (rawUrl == null) return "";
        String t = rawUrl.trim();
        if (t.isEmpty()) return "";
        if (t.startsWith("/api/")) {
            t = apiBase + t;
        } else if (t.startsWith("/")) {
            t = apiBase + t;
        }
        if (!t.startsWith("https://") && !t.startsWith("http://")) return "";
        String lower = t.toLowerCase(Locale.ROOT);
        if (!lower.contains("/api/manga/image-proxy")) {
            String[] hosts = new String[] { "azoramoon", "azorafly", "fareeqx", "olympus", "teamx", "onma", "3asq", "mangadex", "weebcentral", "mangapill", "readdetectiveconan", "okanime", "anime4up", "witanime" };
            for (String h : hosts) {
                if (lower.contains(h)) {
                    try {
                        return apiBase + "/api/manga/image-proxy?url=" + URLEncoder.encode(t, "UTF-8");
                    } catch (Throwable ignored) {}
                    break;
                }
            }
        }
        return t;
    }

    private static String firstNonEmpty(String... vals) {
        for (String v : vals) {
            if (v != null && !v.trim().isEmpty()) return v.trim();
        }
        return "";
    }

    private static String optNumberOrString(JSONObject obj, String key) {
        if (obj == null || !obj.has(key) || obj.isNull(key)) return "";
        String s = String.valueOf(obj.opt(key)).trim();
        return "null".equals(s) ? "" : s;
    }

    private static String normalizeMatchKey(String raw) {
        if (raw == null) return "";
        return raw.toLowerCase(Locale.ROOT).replaceAll("[^\\p{L}\\p{N}]+", " ").trim();
    }

    private static Set<String> readJsonStringSet(JSONArray arr, boolean normalize) {
        Set<String> set = new HashSet<>();
        if (arr == null) return set;
        for (int i = 0; i < arr.length(); i++) {
            String s = arr.optString(i, "").trim();
            if (normalize) s = normalizeMatchKey(s);
            if (!s.isEmpty()) set.add(s);
        }
        return set;
    }

    private static List<String> readStateList(SharedPreferences prefs, String key) {
        List<String> list = new ArrayList<>();
        try {
            String raw = prefs.getString(key, "[]");
            JSONArray arr = new JSONArray(raw);
            for (int i = 0; i < arr.length(); i++) {
                String v = arr.optString(i, "");
                if (!v.isEmpty()) list.add(v);
            }
        } catch (Throwable ignored) {}
        return list;
    }

    private static void appendUnique(Set<String> set, List<String> list, String val) {
        if (val != null && !val.isEmpty() && set.add(val)) {
            list.add(val);
        }
    }

    private static void saveStateList(SharedPreferences prefs, String key, List<String> list, int maxCount) {
        try {
            int start = Math.max(0, list.size() - maxCount);
            JSONArray arr = new JSONArray();
            for (int i = start; i < list.size(); i++) {
                arr.put(list.get(i));
            }
            prefs.edit().putString(key, arr.toString()).apply();
        } catch (Throwable ignored) {}
    }

    private static String httpGetString(String rawUrl) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(rawUrl);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(7000);
            conn.setReadTimeout(9000);
            conn.setRequestProperty("User-Agent", "OtakuMOD-BackgroundSync/1.0");
            conn.setRequestProperty("Accept", "application/json");
            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) return null;
            try (BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), "UTF-8"))) {
                StringBuilder sb = new StringBuilder();
                String line;
                int totalChars = 0;
                while ((line = br.readLine()) != null) {
                    totalChars += line.length();
                    if (totalChars > 1048576) break;
                    sb.append(line).append('\n');
                }
                return sb.toString();
            }
        } catch (Throwable ignored) {
            return null;
        } finally {
            if (conn != null) {
                try { conn.disconnect(); } catch (Throwable ignored) {}
            }
        }
    }

    private static String httpPostJson(String rawUrl, String jsonBody) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(rawUrl);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(7000);
            conn.setReadTimeout(9000);
            conn.setDoOutput(true);
            conn.setRequestProperty("User-Agent", "OtakuMOD-BackgroundSync/1.0");
            conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
            conn.setRequestProperty("Accept", "application/json");
            byte[] payload = (jsonBody != null ? jsonBody : "{}").getBytes("UTF-8");
            conn.setFixedLengthStreamingMode(payload.length);
            try (OutputStream os = conn.getOutputStream()) {
                os.write(payload);
            }
            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) return null;
            try (BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), "UTF-8"))) {
                StringBuilder sb = new StringBuilder();
                String line;
                int totalChars = 0;
                while ((line = br.readLine()) != null) {
                    totalChars += line.length();
                    if (totalChars > 1048576) break;
                    sb.append(line).append('\n');
                }
                return sb.toString();
            }
        } catch (Throwable ignored) {
            return null;
        } finally {
            if (conn != null) {
                try { conn.disconnect(); } catch (Throwable ignored) {}
            }
        }
    }

    private static Bitmap downloadBitmapBounded(String rawUrl) {
        if (rawUrl == null || (!rawUrl.startsWith("https://") && !rawUrl.startsWith("http://"))) return null;
        HttpURLConnection conn = null;
        try {
            String currentUrl = rawUrl.trim();
            for (int hop = 0; hop < 3; hop++) {
                URL url = new URL(currentUrl);
                conn = (HttpURLConnection) url.openConnection();
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(3500);
                conn.setReadTimeout(4500);
                conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Android) OtakuMOD/1.0");
                int code = conn.getResponseCode();
                if (code >= 300 && code < 400) {
                    String loc = conn.getHeaderField("Location");
                    conn.disconnect();
                    conn = null;
                    if (loc == null || loc.trim().isEmpty()) return null;
                    currentUrl = new URL(url, loc.trim()).toString();
                    continue;
                }
                if (code < 200 || code >= 300) return null;
                byte[] bytes;
                try (InputStream in = conn.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                    byte[] buf = new byte[8192];
                    int total = 0;
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        total += n;
                        if (total > 2621440) return null;
                        out.write(buf, 0, n);
                    }
                    bytes = out.toByteArray();
                }
                if (bytes.length == 0) return null;
                BitmapFactory.Options bounds = new BitmapFactory.Options();
                bounds.inJustDecodeBounds = true;
                BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
                int sample = 1;
                int maxDim = Math.max(bounds.outWidth, bounds.outHeight);
                while (maxDim / sample > 1024) sample *= 2;
                BitmapFactory.Options opts = new BitmapFactory.Options();
                opts.inSampleSize = Math.max(1, sample);
                return BitmapFactory.decodeByteArray(bytes, 0, bytes.length, opts);
            }
        } catch (Throwable ignored) {
        } finally {
            if (conn != null) {
                try { conn.disconnect(); } catch (Throwable ignored) {}
            }
        }
        return null;
    }

    private static void ensureChannelExists(Context ctx, String channelId) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        try {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null || nm.getNotificationChannel(channelId) != null) return;
            String label = "animemod_system".equals(channelId) ? "إعلانات النظام والبطولات" : "الحلقات والفصول الجديدة";
            NotificationChannel ch = new NotificationChannel(channelId, label, NotificationManager.IMPORTANCE_HIGH);
            ch.enableVibration(true);
            nm.createNotificationChannel(ch);
        } catch (Throwable ignored) {}
    }

    private static boolean isAppIconAssetUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.trim().isEmpty()) return false;
        String lower = rawUrl.trim().toLowerCase(Locale.ROOT);
        return lower.endsWith("/app_icon.png")
            || lower.contains("/app_icon.png?")
            || lower.endsWith("/notif_badge.png")
            || lower.contains("/notif_badge.png?");
    }

    private static void showRichNotification(Context ctx, int notifId, String tag, String title, String body, String channelId, String imageUrl, String extraJson) {
        try {
            ensureChannelExists(ctx, channelId);
            int smallIconRes = ctx.getResources().getIdentifier("ic_stat_otakumod", "drawable", ctx.getPackageName());
            if (smallIconRes == 0) smallIconRes = ctx.getApplicationInfo().icon;

            Bitmap posterBitmap = (imageUrl != null && !imageUrl.isEmpty() && !isAppIconAssetUrl(imageUrl))
                ? downloadBitmapBounded(imageUrl)
                : null;
            Bitmap appLogoBitmap = null;
            try {
                int largeRes = ctx.getResources().getIdentifier("ic_notification_large", "drawable", ctx.getPackageName());
                if (largeRes != 0) {
                    appLogoBitmap = BitmapFactory.decodeResource(ctx.getResources(), largeRes);
                }
            } catch (Throwable ignored) {}
            String cleanTag = (tag != null && !tag.trim().isEmpty())
                ? (tag.trim().startsWith("otaku_") ? tag.trim() : ("otaku_" + tag.trim()))
                : null;
            if (cleanTag != null && cleanTag.length() > 96) {
                cleanTag = cleanTag.substring(0, 96);
            }
            String groupKey = cleanTag != null ? cleanTag : ("otaku_bg_" + Math.max(1, notifId));

            NotificationCompat.Builder builder = new NotificationCompat.Builder(ctx, channelId)
                .setSmallIcon(smallIconRes)
                .setColor(0xFFFF1744)
                .setGroup(groupKey)
                .setGroupSummary(false)
                .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_ALL)
                .setContentTitle(title)
                .setContentText(body)
                .setAutoCancel(true)
                .setOnlyAlertOnce(true)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC);

            if (appLogoBitmap != null) {
                builder.setLargeIcon(appLogoBitmap);
            } else if (posterBitmap != null) {
                builder.setLargeIcon(posterBitmap);
            }

            if (posterBitmap != null) {
                NotificationCompat.BigPictureStyle style = new NotificationCompat.BigPictureStyle()
                    .bigPicture(posterBitmap)
                    .bigLargeIcon(appLogoBitmap != null ? appLogoBitmap : (Bitmap) null);
                if (title != null && !title.isEmpty()) style.setBigContentTitle(title);
                if (body != null && !body.isEmpty()) style.setSummaryText(body);
                builder.setStyle(style);
            } else if (body != null && body.length() > 40) {
                builder.setStyle(new NotificationCompat.BigTextStyle().bigText(body));
            }

            Intent tapIntent = new Intent(ctx, MainActivity.class);
            tapIntent.setAction(Intent.ACTION_MAIN);
            tapIntent.addCategory(Intent.CATEGORY_LAUNCHER);
            tapIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            if (extraJson != null && !extraJson.isEmpty()) {
                tapIntent.putExtra("otakuNotificationExtra", extraJson);
            }
            int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                piFlags |= PendingIntent.FLAG_IMMUTABLE;
            }
            PendingIntent contentIntent = PendingIntent.getActivity(ctx, Math.max(1, notifId), tapIntent, piFlags);
            builder.setContentIntent(contentIntent);

            if (cleanTag != null) {
                NotificationManagerCompat.from(ctx).notify(cleanTag, Math.max(1, notifId), builder.build());
            } else {
                NotificationManagerCompat.from(ctx).notify(Math.max(1, notifId), builder.build());
            }
        } catch (Throwable ignored) {}
    }
}
