package com.otakuhub.app;

// OTAKU_DL_FG_V5
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.net.HttpURLConnection;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import org.json.JSONArray;
import org.json.JSONObject;

public class OtakuDownloadForegroundService extends Service {
    public static final int DL_FG_NOTIF_ID = 9408;
    public static final String CHANNEL_ID = "animemod_downloads_progress_v2";
    private static final String ACTION_ENSURE_FG = "com.otakuhub.app.DL_ENSURE_FG";
    private static final long CHUNK_SIZE = 2L * 1024L * 1024L;

    public static class DlJobState {
        public volatile String jobId = "";
        public volatile String jobKey = "";
        public volatile String mode = "mp4";
        public volatile String status = "downloading";
        public volatile long downloadedBytes = 0L;
        public volatile long totalBytes = 0L;
        public volatile int activeConnections = 1;
        public volatile int completedChunks = 0;
        public volatile int totalChunks = 0;
        public volatile boolean isEstimatedSize = false;
        public volatile String displayPath = "";
        public volatile String uri = "";
        public volatile String error = "";
        public volatile long speedBps = 0L;
        public volatile long lastBytesSample = 0L;
        public volatile long lastSampleAt = System.currentTimeMillis();
        public volatile long updatedAt = System.currentTimeMillis();
        public final AtomicBoolean cancelled = new AtomicBoolean(false);
        public final AtomicBoolean paused = new AtomicBoolean(false);
        public final AtomicBoolean deleteOnStop = new AtomicBoolean(true);
        public final CountDownLatch finishedLatch = new CountDownLatch(1);
    }

    private static final ConcurrentHashMap<String, DlJobState> JOBS_BY_ID = new ConcurrentHashMap<>();
    private static final ConcurrentHashMap<String, DlJobState> JOBS_BY_KEY = new ConcurrentHashMap<>();
    private static final ExecutorService DOWNLOAD_EXECUTOR = Executors.newFixedThreadPool(3);
    private static final ExecutorService CHUNK_EXECUTOR = Executors.newFixedThreadPool(8);

    private ScheduledExecutorService notifTicker;
    private PowerManager.WakeLock wakeLock;
    private WifiManager.WifiLock wifiLock;

    private static void ensureServiceRunning(Context ctx) {
        if (ctx == null) return;
        try {
            Context appCtx = ctx.getApplicationContext();
            Intent intent = new Intent(appCtx, OtakuDownloadForegroundService.class);
            intent.setAction(ACTION_ENSURE_FG);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                ContextCompat.startForegroundService(appCtx, intent);
            } else {
                appCtx.startService(intent);
            }
        } catch (Throwable ignored) {}
    }

    private static void deleteDirRecursive(File dir) {
        if (dir == null || !dir.exists()) return;
        File[] children = dir.listFiles();
        if (children != null) {
            for (File c : children) {
                if (c.isDirectory()) deleteDirRecursive(c);
                else try { c.delete(); } catch (Throwable ignored) {}
            }
        }
        try { dir.delete(); } catch (Throwable ignored) {}
    }

    private static JSONObject readJsonFile(File file) {
        if (file == null || !file.exists()) return null;
        try (FileInputStream fis = new FileInputStream(file); ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
            byte[] buf = new byte[4096];
            int n;
            while ((n = fis.read(buf)) != -1) bos.write(buf, 0, n);
            return new JSONObject(new String(bos.toByteArray(), StandardCharsets.UTF_8));
        } catch (Throwable ignored) {
            return null;
        }
    }

    private static void writeJsonFile(File file, JSONObject obj) {
        try {
            File tmp = new File(file.getParentFile(), file.getName() + ".tmp");
            try (FileOutputStream fos = new FileOutputStream(tmp)) {
                fos.write(obj.toString().getBytes(StandardCharsets.UTF_8));
            }
            if (!tmp.renameTo(file)) {
                try (FileOutputStream fos = new FileOutputStream(file)) {
                    fos.write(obj.toString().getBytes(StandardCharsets.UTF_8));
                }
                tmp.delete();
            }
        } catch (Throwable ignored) {}
    }

    private static void writeMp4PartMeta(
        File metaFile,
        String mode,
        long totalBytes,
        long downloadedBytes,
        int totalChunks,
        int[] chunkDone,
        String finalUrl,
        String mimeType,
        String status,
        String uri,
        String displayPath
    ) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("mode", mode);
            obj.put("totalBytes", totalBytes);
            obj.put("downloadedBytes", downloadedBytes);
            obj.put("totalChunks", totalChunks);
            obj.put("mimeType", mimeType != null ? mimeType : "video/mp4");
            obj.put("finalUrl", finalUrl != null ? finalUrl : "");
            obj.put("status", status != null ? status : "downloading");
            if (uri != null && !uri.isEmpty()) obj.put("uri", uri);
            if (displayPath != null && !displayPath.isEmpty()) obj.put("displayPath", displayPath);
            JSONArray arr = new JSONArray();
            if (chunkDone != null) {
                for (int v : chunkDone) arr.put(v);
            }
            obj.put("chunks", arr);
            obj.put("updatedAt", System.currentTimeMillis());
            writeJsonFile(metaFile, obj);
        } catch (Throwable ignored) {}
    }

    private static void writeHlsMeta(
        File metaFile,
        int totalSegments,
        int completedSegments,
        long downloadedBytes,
        long totalBytes,
        String[] normalizedPaths,
        int[] segDone,
        String status,
        String uri,
        String displayPath
    ) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("mode", "hls");
            obj.put("totalChunks", totalSegments);
            obj.put("completedChunks", completedSegments);
            obj.put("downloadedBytes", downloadedBytes);
            obj.put("totalBytes", totalBytes);
            obj.put("status", status != null ? status : "downloading");
            if (uri != null && !uri.isEmpty()) obj.put("uri", uri);
            if (displayPath != null && !displayPath.isEmpty()) obj.put("displayPath", displayPath);
            JSONArray doneArr = new JSONArray();
            if (segDone != null) {
                for (int v : segDone) doneArr.put(v);
            }
            obj.put("segments", doneArr);
            JSONArray pathArr = new JSONArray();
            if (normalizedPaths != null) {
                for (String p : normalizedPaths) pathArr.put(p != null ? p : "");
            }
            obj.put("segmentPaths", pathArr);
            obj.put("updatedAt", System.currentTimeMillis());
            writeJsonFile(metaFile, obj);
        } catch (Throwable ignored) {}
    }

    private static String normalizeSegmentIdentity(String rawUrl) {
        try {
            java.net.URL u = new java.net.URL(rawUrl);
            String path = u.getPath();
            int slash = path.lastIndexOf('/');
            return slash >= 0 ? path.substring(slash + 1) : path;
        } catch (Throwable ignored) {
            int q = rawUrl.indexOf('?');
            String base = q >= 0 ? rawUrl.substring(0, q) : rawUrl;
            int slash = base.lastIndexOf('/');
            return slash >= 0 ? base.substring(slash + 1) : base;
        }
    }

    private static boolean hasNetwork(Context ctx) {
        try {
            ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return true;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                Network nw = cm.getActiveNetwork();
                if (nw == null) return false;
                NetworkCapabilities caps = cm.getNetworkCapabilities(nw);
                return caps != null && (
                    caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                    || caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)
                    || caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)
                    || caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)
                );
            }
            android.net.NetworkInfo info = cm.getActiveNetworkInfo();
            return info != null && info.isConnected();
        } catch (Throwable ignored) {
            return true;
        }
    }

    private static boolean waitForNetworkOrAbort(Context ctx, DlJobState state, long maxWaitMs) {
        long deadline = System.currentTimeMillis() + maxWaitMs;
        while (!state.paused.get() && !state.cancelled.get()) {
            if (hasNetwork(ctx)) return true;
            if (System.currentTimeMillis() >= deadline) return false;
            try { Thread.sleep(1200L); } catch (InterruptedException ie) { return false; }
        }
        return false;
    }

    public static String enqueueDirectDownload(
        Context ctx,
        String jobKey,
        String url,
        String referer,
        String relativeDir,
        String filename,
        String mimeType,
        int requestedConnections
    ) {
        JSONObject res = new JSONObject();
        try {
            if (!OtakuDownloadStorageHelper.isAllowedHttpUri(url)) {
                res.put("ok", false);
                res.put("error", "invalid_url");
                return res.toString();
            }
            final Context appCtx = ctx.getApplicationContext();
            final String safeKey = OtakuDownloadStorageHelper.safeNativePartKey(jobKey);

            // Prevent duplicate live job for same key
            DlJobState existingLive = JOBS_BY_KEY.get(safeKey);
            if (existingLive != null && "downloading".equals(existingLive.status) && !existingLive.paused.get() && !existingLive.cancelled.get()) {
                ensureServiceRunning(appCtx);
                res.put("ok", true);
                res.put("jobId", existingLive.jobId);
                return res.toString();
            }

            final String jobId = UUID.randomUUID().toString();
            final DlJobState state = new DlJobState();
            state.jobId = jobId;
            state.jobKey = safeKey;
            state.mode = "mp4";
            final String safeName = OtakuDownloadStorageHelper.sanitizeFileNameNative(filename, "Episode.mp4");
            final String cleanRelDir = OtakuDownloadStorageHelper.sanitizeRelativePathNative(relativeDir);
            final int maxConns = Math.max(1, Math.min(6, requestedConnections <= 0 ? 4 : requestedConnections));
            state.displayPath = "التنزيلات / " + cleanRelDir.replace("/", " / ") + " / " + safeName;

            final File partsDir = OtakuDownloadStorageHelper.getNativePartsDirectory(appCtx);
            final File partFile = new File(partsDir, safeKey + ".part");
            final File metaFile = new File(partsDir, safeKey + ".meta");
            JSONObject preMeta = readJsonFile(metaFile);
            if (preMeta != null && partFile.exists()) {
                state.downloadedBytes = preMeta.optLong("downloadedBytes", 0L);
                state.totalBytes = preMeta.optLong("totalBytes", 0L);
                state.lastBytesSample = state.downloadedBytes;
            }

            final DlJobState prevState = JOBS_BY_KEY.get(safeKey);
            JOBS_BY_ID.put(jobId, state);
            JOBS_BY_KEY.put(safeKey, state);
            ensureServiceRunning(appCtx);

            DOWNLOAD_EXECUTOR.execute(() -> {
                HttpURLConnection probeConn = null;
                OtakuDownloadStorageHelper.PublicDownloadSession session = null;
                try {
                    if (prevState != null && prevState != state) {
                        try { prevState.finishedLatch.await(4500L, TimeUnit.MILLISECONDS); } catch (InterruptedException ignored) {}
                    }
                    long remoteTotal = 0L;
                    boolean acceptRanges = false;
                    String respCt = null;
                    String resolvedFinalUrl = url.trim();

                    JSONObject existingMeta = readJsonFile(metaFile);
                    long existingMetaTotal = existingMeta != null ? existingMeta.optLong("totalBytes", 0L) : 0L;

                    for (int probeAttempt = 0; probeAttempt < 3 && !state.paused.get() && !state.cancelled.get(); probeAttempt++) {
                        try {
                            probeConn = OtakuDownloadStorageHelper.openResolvedConnection(url.trim(), referer, "GET", "bytes=0-0", 18000, 22000);
                            int pCode = probeConn.getResponseCode();
                            resolvedFinalUrl = probeConn.getURL() != null ? probeConn.getURL().toString() : url.trim();
                            respCt = probeConn.getContentType();
                            if (respCt != null && respCt.toLowerCase(Locale.ROOT).contains("text/html")) {
                                state.status = "failed";
                                state.error = "html_response";
                                return;
                            }
                            if (pCode == 206) {
                                acceptRanges = true;
                                String cr = probeConn.getHeaderField("Content-Range");
                                if (cr != null) {
                                    int slash = cr.lastIndexOf('/');
                                    if (slash >= 0) {
                                        String totalStr = cr.substring(slash + 1).trim();
                                        if (!"*".equals(totalStr)) {
                                            remoteTotal = Long.parseLong(totalStr);
                                        }
                                    }
                                }
                                break;
                            } else if (pCode >= 200 && pCode < 300) {
                                String ar = probeConn.getHeaderField("Accept-Ranges");
                                acceptRanges = ar != null && ar.toLowerCase(Locale.ROOT).contains("bytes");
                                String clHeader = probeConn.getHeaderField("Content-Length");
                                if (clHeader != null) remoteTotal = Long.parseLong(clHeader.trim());
                                break;
                            } else if (pCode >= 400) {
                                try { probeConn.disconnect(); } catch (Throwable ignored) {}
                                probeConn = OtakuDownloadStorageHelper.openResolvedConnection(url.trim(), referer, "GET", null, 18000, 25000);
                                int gCode = probeConn.getResponseCode();
                                if (gCode >= 200 && gCode < 300) {
                                    resolvedFinalUrl = probeConn.getURL() != null ? probeConn.getURL().toString() : url.trim();
                                    respCt = probeConn.getContentType();
                                    if (respCt != null && respCt.toLowerCase(Locale.ROOT).contains("text/html")) {
                                        state.status = "failed";
                                        state.error = "html_response";
                                        return;
                                    }
                                    String ar = probeConn.getHeaderField("Accept-Ranges");
                                    acceptRanges = ar != null && ar.toLowerCase(Locale.ROOT).contains("bytes");
                                    String clHeader = probeConn.getHeaderField("Content-Length");
                                    if (clHeader != null) remoteTotal = Long.parseLong(clHeader.trim());
                                    break;
                                } else if (probeAttempt == 2) {
                                    state.status = "failed";
                                    state.error = "http_" + gCode;
                                    return;
                                }
                            }
                        } catch (Throwable probeErr) {
                            if (probeAttempt == 2) throw probeErr;
                            waitForNetworkOrAbort(appCtx, state, 12000L);
                            try { Thread.sleep(600L * (probeAttempt + 1)); } catch (InterruptedException ignored) {}
                        } finally {
                            if (probeConn != null) {
                                try { probeConn.disconnect(); } catch (Throwable ignored) {}
                                probeConn = null;
                            }
                        }
                    }

                    if (state.paused.get()) {
                        state.status = "paused";
                        return;
                    }
                    if (state.cancelled.get()) {
                        if (state.deleteOnStop.get()) {
                            try { partFile.delete(); metaFile.delete(); } catch (Throwable ignored) {}
                        }
                        state.status = "cancelled";
                        return;
                    }

                    String effectiveMime = (respCt != null && respCt.toLowerCase(Locale.ROOT).startsWith("video/"))
                        ? respCt.split(";")[0].trim()
                        : ((mimeType != null && !mimeType.trim().isEmpty()) ? mimeType.trim() : "video/mp4");

                    if (remoteTotal <= 0L && existingMetaTotal > 0L) {
                        remoteTotal = existingMetaTotal;
                    }
                    if (remoteTotal > 0L) {
                        state.totalBytes = remoteTotal;
                    }

                    if (acceptRanges && remoteTotal >= CHUNK_SIZE) {
                        final long finalRemoteTotal = remoteTotal;
                        final int totalChunks = (int) ((finalRemoteTotal + CHUNK_SIZE - 1) / CHUNK_SIZE);
                        state.totalChunks = totalChunks;

                        final int[] chunkDone = new int[totalChunks];
                        long alreadyBytes = 0L;
                        boolean canReuseChunks = existingMeta != null
                            && partFile.exists()
                            && "chunks".equals(existingMeta.optString("mode", ""))
                            && existingMeta.optInt("totalChunks", -1) == totalChunks
                            && Math.abs(existingMeta.optLong("totalBytes", -1L) - remoteTotal) <= 65536L;

                        if (canReuseChunks) {
                            JSONArray arr = existingMeta.optJSONArray("chunks");
                            if (arr != null && arr.length() == totalChunks) {
                                for (int i = 0; i < totalChunks; i++) {
                                    if (arr.optInt(i, 0) == 1) {
                                        chunkDone[i] = 1;
                                        long s = i * CHUNK_SIZE;
                                        long e = Math.min(remoteTotal - 1, s + CHUNK_SIZE - 1);
                                        alreadyBytes += (e - s + 1);
                                    }
                                }
                            }
                            if (partFile.length() < remoteTotal) {
                                try (RandomAccessFile raf = new RandomAccessFile(partFile, "rw")) {
                                    raf.setLength(remoteTotal);
                                }
                            }
                        } else if (existingMeta != null
                            && partFile.exists()
                            && "stream".equals(existingMeta.optString("mode", ""))
                            && partFile.length() >= CHUNK_SIZE
                            && Math.abs(existingMeta.optLong("totalBytes", remoteTotal) - remoteTotal) <= 65536L) {
                            // Promote completed prefix of single-stream .part directly into chunks!
                            long streamLen = Math.min(remoteTotal, partFile.length());
                            int fullPrefixChunks = (int) (streamLen / CHUNK_SIZE);
                            for (int i = 0; i < Math.min(fullPrefixChunks, totalChunks); i++) {
                                chunkDone[i] = 1;
                                long s = i * CHUNK_SIZE;
                                long e = Math.min(remoteTotal - 1, s + CHUNK_SIZE - 1);
                                alreadyBytes += (e - s + 1);
                            }
                            try (RandomAccessFile raf = new RandomAccessFile(partFile, "rw")) {
                                raf.setLength(remoteTotal);
                            }
                            writeMp4PartMeta(metaFile, "chunks", remoteTotal, alreadyBytes, totalChunks, chunkDone, resolvedFinalUrl, effectiveMime, "downloading", "", state.displayPath);
                        } else if (existingMeta != null
                            && partFile.exists()
                            && existingMeta.optLong("downloadedBytes", 0L) > 0L
                            && Math.abs(existingMeta.optLong("totalBytes", remoteTotal) - remoteTotal) > 1048576L) {
                            // Never silently wipe existing downloaded bytes if a mirror returned a different file size!
                            state.downloadedBytes = existingMeta.optLong("downloadedBytes", 0L);
                            state.totalBytes = existingMeta.optLong("totalBytes", remoteTotal);
                            state.status = "failed";
                            state.error = "resume_size_mismatch";
                            return;
                        } else {
                            try (RandomAccessFile raf = new RandomAccessFile(partFile, "rw")) {
                                raf.setLength(remoteTotal);
                            }
                            writeMp4PartMeta(metaFile, "chunks", remoteTotal, 0L, totalChunks, chunkDone, resolvedFinalUrl, effectiveMime, "downloading", "", state.displayPath);
                        }

                        final AtomicLong liveBytes = new AtomicLong(alreadyBytes);
                        final AtomicInteger doneCount = new AtomicInteger(0);
                        for (int v : chunkDone) {
                            if (v == 1) doneCount.incrementAndGet();
                        }
                        state.downloadedBytes = alreadyBytes;
                        state.lastBytesSample = alreadyBytes;
                        state.completedChunks = doneCount.get();

                        final AtomicInteger nextChunk = new AtomicInteger(0);
                        final AtomicBoolean anyChunkError = new AtomicBoolean(false);
                        final String[] firstError = new String[] { "" };
                        final Object fileWriteLock = new Object();
                        final Object metaLock = new Object();
                        final String finalDownloadUrl = resolvedFinalUrl;
                        final int workerCount = Math.min(maxConns, Math.max(1, totalChunks - doneCount.get()));
                        state.activeConnections = Math.max(1, workerCount);

                        if (workerCount > 0 && doneCount.get() < totalChunks) {
                            final CountDownLatch latch = new CountDownLatch(workerCount);
                            for (int w = 0; w < workerCount; w++) {
                                CHUNK_EXECUTOR.execute(() -> {
                                    try {
                                        byte[] buf = new byte[32768];
                                        while (!state.paused.get() && !state.cancelled.get() && !anyChunkError.get()) {
                                            int idx = nextChunk.getAndIncrement();
                                            if (idx >= totalChunks) break;
                                            if (chunkDone[idx] == 1) continue;

                                            long startOffset = idx * CHUNK_SIZE;
                                            long endOffset = Math.min(finalRemoteTotal - 1, startOffset + CHUNK_SIZE - 1);
                                            long expectedLen = endOffset - startOffset + 1;
                                            boolean chunkSuccess = false;
                                            String lastErr = "";

                                            for (int retry = 0; retry < 4 && !state.paused.get() && !state.cancelled.get(); retry++) {
                                                HttpURLConnection cConn = null;
                                                long chunkWritten = 0L;
                                                try {
                                                    if (!hasNetwork(appCtx)) {
                                                        waitForNetworkOrAbort(appCtx, state, 25000L);
                                                    }
                                                    cConn = OtakuDownloadStorageHelper.openResolvedConnection(
                                                        finalDownloadUrl,
                                                        referer,
                                                        "GET",
                                                        "bytes=" + startOffset + "-" + endOffset,
                                                        20000,
                                                        35000
                                                    );
                                                    int cCode = cConn.getResponseCode();
                                                    if (cCode != 206 && cCode != 200) {
                                                        throw new Exception("http_" + cCode);
                                                    }
                                                    try (InputStream in = cConn.getInputStream(); RandomAccessFile raf = new RandomAccessFile(partFile, "rw")) {
                                                        int n;
                                                        while ((n = in.read(buf)) != -1) {
                                                            if (state.paused.get() || state.cancelled.get() || anyChunkError.get()) {
                                                                break;
                                                            }
                                                            int allowed = (int) Math.min(n, expectedLen - chunkWritten);
                                                            if (allowed <= 0) break;
                                                            synchronized (fileWriteLock) {
                                                                raf.seek(startOffset + chunkWritten);
                                                                raf.write(buf, 0, allowed);
                                                            }
                                                            chunkWritten += allowed;
                                                            state.downloadedBytes = liveBytes.addAndGet(allowed);
                                                            state.updatedAt = System.currentTimeMillis();
                                                            if (chunkWritten >= expectedLen) break;
                                                        }
                                                    }
                                                    if (chunkWritten >= expectedLen) {
                                                        chunkSuccess = true;
                                                        break;
                                                    } else {
                                                        liveBytes.addAndGet(-chunkWritten);
                                                        state.downloadedBytes = Math.max(0L, liveBytes.get());
                                                    }
                                                } catch (Throwable cErr) {
                                                    if (chunkWritten > 0L) {
                                                        liveBytes.addAndGet(-chunkWritten);
                                                        state.downloadedBytes = Math.max(0L, liveBytes.get());
                                                    }
                                                    lastErr = String.valueOf(cErr.getMessage());
                                                    try { Thread.sleep(Math.min(6000L, 700L * (retry + 1))); } catch (InterruptedException ie) { break; }
                                                } finally {
                                                    if (cConn != null) {
                                                        try { cConn.disconnect(); } catch (Throwable ignored) {}
                                                    }
                                                }
                                            }

                                            if (state.paused.get() || state.cancelled.get()) break;
                                            if (!chunkSuccess) {
                                                synchronized (firstError) {
                                                    if (firstError[0].isEmpty()) firstError[0] = lastErr.isEmpty() ? "chunk_failed" : lastErr;
                                                }
                                                anyChunkError.set(true);
                                                break;
                                            }
                                            synchronized (metaLock) {
                                                chunkDone[idx] = 1;
                                                state.completedChunks = doneCount.incrementAndGet();
                                                writeMp4PartMeta(metaFile, "chunks", finalRemoteTotal, liveBytes.get(), totalChunks, chunkDone, finalDownloadUrl, effectiveMime, "downloading", "", state.displayPath);
                                            }
                                        }
                                    } finally {
                                        latch.countDown();
                                    }
                                });
                            }
                            latch.await();
                        }

                        if (state.paused.get()) {
                            synchronized (metaLock) {
                                writeMp4PartMeta(metaFile, "chunks", remoteTotal, state.downloadedBytes, totalChunks, chunkDone, finalDownloadUrl, effectiveMime, "paused", "", state.displayPath);
                            }
                            state.status = "paused";
                            return;
                        }
                        if (state.cancelled.get()) {
                            if (state.deleteOnStop.get()) {
                                try { partFile.delete(); metaFile.delete(); } catch (Throwable ignored) {}
                            }
                            state.status = "cancelled";
                            return;
                        }
                        if (anyChunkError.get() || state.completedChunks < totalChunks) {
                            synchronized (metaLock) {
                                writeMp4PartMeta(metaFile, "chunks", remoteTotal, state.downloadedBytes, totalChunks, chunkDone, finalDownloadUrl, effectiveMime, "failed", "", state.displayPath);
                            }
                            state.status = "failed";
                            state.error = !firstError[0].isEmpty() ? firstError[0] : "incomplete_chunks";
                            return;
                        }

                        session = OtakuDownloadStorageHelper.openPublicDownloadSessionInternal(appCtx, cleanRelDir, safeName, effectiveMime);
                        state.displayPath = session.displayPath;
                        try (FileInputStream fis = new FileInputStream(partFile)) {
                            byte[] copyBuf = new byte[65536];
                            int n;
                            while ((n = fis.read(copyBuf)) != -1) {
                                if (state.cancelled.get()) {
                                    OtakuDownloadStorageHelper.abortPublicDownloadSessionInternal(appCtx, session);
                                    state.status = "cancelled";
                                    return;
                                }
                                session.out.write(copyBuf, 0, n);
                            }
                        }
                        String uriStr = OtakuDownloadStorageHelper.finalizePublicDownloadSessionInternal(appCtx, session);
                        session = null;
                        try { partFile.delete(); metaFile.delete(); } catch (Throwable ignored) {}
                        state.uri = uriStr;
                        state.downloadedBytes = remoteTotal;
                        state.totalBytes = remoteTotal;
                        state.status = "completed";
                        state.updatedAt = System.currentTimeMillis();
                        return;
                    }

                    // Single-stream fallback with resilient byte-offset resume
                    state.activeConnections = 1;
                    long existingLen = 0L;
                    if (partFile.exists()) {
                        if (existingMeta != null && "chunks".equals(existingMeta.optString("mode", ""))) {
                            JSONArray arr = existingMeta.optJSONArray("chunks");
                            int prefixChunks = 0;
                            if (arr != null) {
                                for (int i = 0; i < arr.length(); i++) {
                                    if (arr.optInt(i, 0) == 1) prefixChunks++;
                                    else break;
                                }
                            }
                            existingLen = prefixChunks * CHUNK_SIZE;
                        } else {
                            existingLen = partFile.length();
                        }
                    }

                    for (int streamAttempt = 0; streamAttempt < 4 && !state.paused.get() && !state.cancelled.get(); streamAttempt++) {
                        if (!hasNetwork(appCtx)) {
                            waitForNetworkOrAbort(appCtx, state, 25000L);
                        }
                        String rangeReq = existingLen > 0L ? ("bytes=" + existingLen + "-") : null;
                        HttpURLConnection streamConn = OtakuDownloadStorageHelper.openResolvedConnection(resolvedFinalUrl, referer, "GET", rangeReq, 20000, 38000);
                        boolean completedBody = false;
                        try {
                            int sCode = streamConn.getResponseCode();
                            boolean appendMode = (sCode == 206 && existingLen > 0L);
                            if (sCode < 200 || sCode >= 300) {
                                if (rangeReq != null && sCode == 416 && remoteTotal > 0L && existingLen >= remoteTotal) {
                                    completedBody = true;
                                } else {
                                    if (streamAttempt == 3) {
                                        writeMp4PartMeta(metaFile, "stream", state.totalBytes, existingLen, 0, null, resolvedFinalUrl, effectiveMime, "failed", "", state.displayPath);
                                        state.status = "failed";
                                        state.error = "http_" + sCode;
                                        return;
                                    }
                                    try { Thread.sleep(1000L * (streamAttempt + 1)); } catch (InterruptedException ignored) {}
                                    continue;
                                }
                            } else {
                                if (!appendMode && existingLen > 0L) {
                                    // Server returned 200 OK instead of 206 Partial Content — never silently wipe saved progress!
                                    if (streamAttempt < 2) {
                                        try { Thread.sleep(900L * (streamAttempt + 1)); } catch (InterruptedException ignored) {}
                                        continue;
                                    }
                                    writeMp4PartMeta(metaFile, "stream", state.totalBytes, existingLen, 0, null, resolvedFinalUrl, effectiveMime, "paused", "", state.displayPath);
                                    state.downloadedBytes = existingLen;
                                    state.status = "failed";
                                    state.error = "range_not_supported";
                                    return;
                                }
                                if (state.totalBytes <= 0L) {
                                    String clH = streamConn.getHeaderField("Content-Length");
                                    if (clH != null) {
                                        long bodyLen = Long.parseLong(clH.trim());
                                        if (bodyLen > 0L) state.totalBytes = existingLen + bodyLen;
                                    }
                                }
                                state.downloadedBytes = existingLen;
                                state.lastBytesSample = existingLen;

                                try (InputStream in = streamConn.getInputStream(); RandomAccessFile raf = new RandomAccessFile(partFile, "rw")) {
                                    raf.seek(existingLen);
                                    if (!appendMode && existingLen == 0L) {
                                        raf.setLength(0L);
                                    }
                                    byte[] buf = new byte[32768];
                                    int n;
                                    long sinceMeta = 0L;
                                    while ((n = in.read(buf)) != -1) {
                                        if (state.paused.get()) {
                                            raf.setLength(state.downloadedBytes);
                                            writeMp4PartMeta(metaFile, "stream", state.totalBytes, state.downloadedBytes, 0, null, resolvedFinalUrl, effectiveMime, "paused", "", state.displayPath);
                                            state.status = "paused";
                                            return;
                                        }
                                        if (state.cancelled.get()) {
                                            if (state.deleteOnStop.get()) {
                                                try { raf.close(); partFile.delete(); metaFile.delete(); } catch (Throwable ignored) {}
                                            }
                                            state.status = "cancelled";
                                            return;
                                        }
                                        raf.write(buf, 0, n);
                                        state.downloadedBytes += n;
                                        existingLen = state.downloadedBytes;
                                        state.updatedAt = System.currentTimeMillis();
                                        sinceMeta += n;
                                        if (sinceMeta >= 524288L) {
                                            sinceMeta = 0L;
                                            raf.setLength(state.downloadedBytes);
                                            writeMp4PartMeta(metaFile, "stream", state.totalBytes, state.downloadedBytes, 0, null, resolvedFinalUrl, effectiveMime, "downloading", "", state.displayPath);
                                        }
                                    }
                                    raf.setLength(state.downloadedBytes);
                                    completedBody = (state.totalBytes <= 0L || state.downloadedBytes >= state.totalBytes);
                                }
                            }
                        } catch (Throwable streamErr) {
                            writeMp4PartMeta(metaFile, "stream", state.totalBytes, existingLen, 0, null, resolvedFinalUrl, effectiveMime, "downloading", "", state.displayPath);
                            if (streamAttempt == 3) throw streamErr;
                            try { Thread.sleep(1000L * (streamAttempt + 1)); } catch (InterruptedException ignored) {}
                        } finally {
                            try { streamConn.disconnect(); } catch (Throwable ignored) {}
                        }
                        if (completedBody) break;
                    }

                    if (state.paused.get()) {
                        writeMp4PartMeta(metaFile, "stream", state.totalBytes, state.downloadedBytes, 0, null, resolvedFinalUrl, effectiveMime, "paused", "", state.displayPath);
                        state.status = "paused";
                        return;
                    }
                    if (state.cancelled.get()) {
                        if (state.deleteOnStop.get()) {
                            try { partFile.delete(); metaFile.delete(); } catch (Throwable ignored) {}
                        }
                        state.status = "cancelled";
                        return;
                    }
                    if (state.downloadedBytes <= 0L || (state.totalBytes > 0L && state.downloadedBytes < state.totalBytes)) {
                        writeMp4PartMeta(metaFile, "stream", state.totalBytes, state.downloadedBytes, 0, null, resolvedFinalUrl, effectiveMime, "failed", "", state.displayPath);
                        state.status = "failed";
                        state.error = state.downloadedBytes <= 0L ? "empty_stream" : "incomplete_stream";
                        return;
                    }

                    session = OtakuDownloadStorageHelper.openPublicDownloadSessionInternal(appCtx, cleanRelDir, safeName, effectiveMime);
                    state.displayPath = session.displayPath;
                    try (FileInputStream fis = new FileInputStream(partFile)) {
                        byte[] copyBuf = new byte[65536];
                        int n;
                        while ((n = fis.read(copyBuf)) != -1) {
                            if (state.cancelled.get()) {
                                OtakuDownloadStorageHelper.abortPublicDownloadSessionInternal(appCtx, session);
                                state.status = "cancelled";
                                return;
                            }
                            session.out.write(copyBuf, 0, n);
                        }
                    }
                    String uriStr = OtakuDownloadStorageHelper.finalizePublicDownloadSessionInternal(appCtx, session);
                    session = null;
                    try { partFile.delete(); metaFile.delete(); } catch (Throwable ignored) {}
                    state.uri = uriStr;
                    state.totalBytes = state.totalBytes > 0L ? state.totalBytes : state.downloadedBytes;
                    state.status = "completed";
                    state.updatedAt = System.currentTimeMillis();
                } catch (Throwable err) {
                    OtakuDownloadStorageHelper.abortPublicDownloadSessionInternal(appCtx, session);
                    if (state.paused.get()) {
                        state.status = "paused";
                    } else if (state.cancelled.get()) {
                        if (state.deleteOnStop.get()) {
                            try { partFile.delete(); metaFile.delete(); } catch (Throwable ignored) {}
                        }
                        state.status = "cancelled";
                    } else {
                        state.status = "failed";
                        state.error = String.valueOf(err.getMessage());
                    }
                } finally {
                    state.finishedLatch.countDown();
                }
            });

            res.put("ok", true);
            res.put("jobId", jobId);
            return res.toString();
        } catch (Throwable err) {
            try {
                res.put("ok", false);
                res.put("error", String.valueOf(err.getMessage()));
            } catch (Throwable ignored) {}
            return res.toString();
        }
    }

    public static String enqueueHlsDownload(
        Context ctx,
        String jobKey,
        String segmentUrlsJson,
        String referer,
        String relativeDir,
        String filename,
        String mimeType,
        int requestedConnections,
        long estimatedTotalBytes
    ) {
        JSONObject res = new JSONObject();
        try {
            JSONArray urlArr = new JSONArray(segmentUrlsJson);
            int totalSegments = urlArr.length();
            if (totalSegments <= 0) {
                res.put("ok", false);
                res.put("error", "empty_segments");
                return res.toString();
            }
            final String[] segmentUrls = new String[totalSegments];
            final String[] normalizedPaths = new String[totalSegments];
            for (int i = 0; i < totalSegments; i++) {
                segmentUrls[i] = urlArr.optString(i, "").trim();
                normalizedPaths[i] = normalizeSegmentIdentity(segmentUrls[i]);
            }

            final Context appCtx = ctx.getApplicationContext();
            final String safeKey = OtakuDownloadStorageHelper.safeNativePartKey(jobKey);

            DlJobState existingLive = JOBS_BY_KEY.get(safeKey);
            if (existingLive != null && "downloading".equals(existingLive.status) && !existingLive.paused.get() && !existingLive.cancelled.get()) {
                ensureServiceRunning(appCtx);
                res.put("ok", true);
                res.put("jobId", existingLive.jobId);
                return res.toString();
            }

            final String jobId = UUID.randomUUID().toString();
            final DlJobState state = new DlJobState();
            state.jobId = jobId;
            state.jobKey = safeKey;
            state.mode = "hls";
            final String safeName = OtakuDownloadStorageHelper.sanitizeFileNameNative(filename, "Episode.ts");
            final String cleanRelDir = OtakuDownloadStorageHelper.sanitizeRelativePathNative(relativeDir);
            final String effectiveMime = (mimeType != null && !mimeType.trim().isEmpty()) ? mimeType.trim() : "application/octet-stream";
            final int maxConns = Math.max(2, Math.min(6, requestedConnections <= 0 ? 4 : requestedConnections));
            state.displayPath = "التنزيلات / " + cleanRelDir.replace("/", " / ") + " / " + safeName;
            state.totalChunks = totalSegments;
            state.totalBytes = Math.max(0L, estimatedTotalBytes);
            state.isEstimatedSize = estimatedTotalBytes > 0L;

            final File partsDir = OtakuDownloadStorageHelper.getNativePartsDirectory(appCtx);
            final File hlsDir = new File(partsDir, safeKey + "_hls");
            if (!hlsDir.exists()) hlsDir.mkdirs();
            final File metaFile = new File(hlsDir, "meta.json");

            final DlJobState prevState = JOBS_BY_KEY.get(safeKey);
            JOBS_BY_ID.put(jobId, state);
            JOBS_BY_KEY.put(safeKey, state);
            ensureServiceRunning(appCtx);

            DOWNLOAD_EXECUTOR.execute(() -> {
                OtakuDownloadStorageHelper.PublicDownloadSession session = null;
                try {
                    if (prevState != null && prevState != state) {
                        try { prevState.finishedLatch.await(4500L, TimeUnit.MILLISECONDS); } catch (InterruptedException ignored) {}
                    }
                    final int[] segDone = new int[totalSegments];
                    long existingBytes = 0L;
                    int alreadyDone = 0;

                    JSONObject existingMeta = readJsonFile(metaFile);
                    boolean metaMatchesCount = existingMeta != null && existingMeta.optInt("totalChunks", -1) == totalSegments;
                    for (int i = 0; i < totalSegments; i++) {
                        File segFile = new File(hlsDir, String.format(Locale.US, "seg_%05d.part", i));
                        if (segFile.exists() && segFile.length() > 0L) {
                            if (metaMatchesCount) {
                                JSONArray doneArr = existingMeta.optJSONArray("segments");
                                if (doneArr != null && doneArr.optInt(i, 0) == 1) {
                                    segDone[i] = 1;
                                    alreadyDone++;
                                    existingBytes += segFile.length();
                                }
                            } else {
                                // Best-effort reuse if segment file already present cleanly
                                segDone[i] = 1;
                                alreadyDone++;
                                existingBytes += segFile.length();
                            }
                        }
                    }

                    if (existingMeta != null && existingMeta.optLong("totalBytes", 0L) > state.totalBytes) {
                        state.totalBytes = existingMeta.optLong("totalBytes", 0L);
                    }

                    final AtomicLong liveBytes = new AtomicLong(existingBytes);
                    final AtomicInteger doneCount = new AtomicInteger(alreadyDone);
                    state.downloadedBytes = existingBytes;
                    state.lastBytesSample = existingBytes;
                    state.completedChunks = alreadyDone;

                    final AtomicInteger nextSeg = new AtomicInteger(0);
                    final AtomicBoolean anyError = new AtomicBoolean(false);
                    final String[] firstError = new String[] { "" };
                    final Object metaLock = new Object();
                    final int workerCount = Math.min(maxConns, Math.max(1, totalSegments - alreadyDone));
                    state.activeConnections = Math.max(1, workerCount);

                    if (alreadyDone < totalSegments) {
                        final CountDownLatch latch = new CountDownLatch(workerCount);
                        for (int w = 0; w < workerCount; w++) {
                            CHUNK_EXECUTOR.execute(() -> {
                                try {
                                    byte[] buf = new byte[32768];
                                    while (!state.paused.get() && !state.cancelled.get() && !anyError.get()) {
                                        int idx = nextSeg.getAndIncrement();
                                        if (idx >= totalSegments) break;
                                        if (segDone[idx] == 1) continue;

                                        String segUrl = segmentUrls[idx];
                                        if (!OtakuDownloadStorageHelper.isAllowedHttpUri(segUrl)) {
                                            anyError.set(true);
                                            firstError[0] = "invalid_segment_url";
                                            break;
                                        }

                                        File segFile = new File(hlsDir, String.format(Locale.US, "seg_%05d.part", idx));
                                        File tmpFile = new File(hlsDir, String.format(Locale.US, "seg_%05d.tmp", idx));
                                        boolean ok = false;
                                        String lastErr = "";

                                        for (int retry = 0; retry < 4 && !state.paused.get() && !state.cancelled.get(); retry++) {
                                            HttpURLConnection sConn = null;
                                            long segBytes = 0L;
                                            try {
                                                if (!hasNetwork(appCtx)) {
                                                    waitForNetworkOrAbort(appCtx, state, 25000L);
                                                }
                                                sConn = OtakuDownloadStorageHelper.openResolvedConnection(segUrl, referer, "GET", null, 18000, 28000);
                                                int code = sConn.getResponseCode();
                                                if (code < 200 || code >= 300) {
                                                    throw new Exception("http_" + code);
                                                }
                                                try (InputStream in = sConn.getInputStream(); FileOutputStream fos = new FileOutputStream(tmpFile)) {
                                                    int n;
                                                    while ((n = in.read(buf)) != -1) {
                                                        if (state.paused.get() || state.cancelled.get() || anyError.get()) break;
                                                        fos.write(buf, 0, n);
                                                        segBytes += n;
                                                        state.downloadedBytes = liveBytes.addAndGet(n);
                                                        state.updatedAt = System.currentTimeMillis();
                                                    }
                                                }
                                                if (state.paused.get() || state.cancelled.get() || anyError.get()) {
                                                    try { tmpFile.delete(); } catch (Throwable ignored) {}
                                                    liveBytes.addAndGet(-segBytes);
                                                    state.downloadedBytes = Math.max(0L, liveBytes.get());
                                                    break;
                                                }
                                                if (segBytes > 0L) {
                                                    if (segFile.exists()) segFile.delete();
                                                    if (tmpFile.renameTo(segFile)) {
                                                        ok = true;
                                                        break;
                                                    }
                                                }
                                                liveBytes.addAndGet(-segBytes);
                                                state.downloadedBytes = Math.max(0L, liveBytes.get());
                                            } catch (Throwable sErr) {
                                                try { tmpFile.delete(); } catch (Throwable ignored) {}
                                                if (segBytes > 0L) {
                                                    liveBytes.addAndGet(-segBytes);
                                                    state.downloadedBytes = Math.max(0L, liveBytes.get());
                                                }
                                                lastErr = String.valueOf(sErr.getMessage());
                                                try { Thread.sleep(Math.min(5000L, 600L * (retry + 1))); } catch (InterruptedException ie) { break; }
                                            } finally {
                                                if (sConn != null) {
                                                    try { sConn.disconnect(); } catch (Throwable ignored) {}
                                                }
                                            }
                                        }

                                        if (state.paused.get() || state.cancelled.get()) break;
                                        if (!ok) {
                                            synchronized (firstError) {
                                                if (firstError[0].isEmpty()) firstError[0] = lastErr.isEmpty() ? "segment_failed" : lastErr;
                                            }
                                            anyError.set(true);
                                            break;
                                        }

                                        synchronized (metaLock) {
                                            segDone[idx] = 1;
                                            int curDone = doneCount.incrementAndGet();
                                            state.completedChunks = curDone;
                                            if (curDone >= Math.min(totalSegments, Math.max(5, totalSegments / 5))) {
                                                long est = Math.round(((double) liveBytes.get() / (double) curDone) * (double) totalSegments);
                                                state.totalBytes = Math.max(liveBytes.get(), est);
                                                state.isEstimatedSize = curDone < totalSegments;
                                            }
                                            writeHlsMeta(metaFile, totalSegments, curDone, liveBytes.get(), state.totalBytes, normalizedPaths, segDone, "downloading", "", state.displayPath);
                                        }
                                    }
                                } finally {
                                    latch.countDown();
                                }
                            });
                        }
                        latch.await();
                    }

                    if (state.paused.get()) {
                        synchronized (metaLock) {
                            writeHlsMeta(metaFile, totalSegments, state.completedChunks, state.downloadedBytes, state.totalBytes, normalizedPaths, segDone, "paused", "", state.displayPath);
                        }
                        state.status = "paused";
                        return;
                    }
                    if (state.cancelled.get()) {
                        if (state.deleteOnStop.get()) {
                            deleteDirRecursive(hlsDir);
                        }
                        state.status = "cancelled";
                        return;
                    }
                    if (anyError.get() || state.completedChunks < totalSegments) {
                        synchronized (metaLock) {
                            writeHlsMeta(metaFile, totalSegments, state.completedChunks, state.downloadedBytes, state.totalBytes, normalizedPaths, segDone, "failed", "", state.displayPath);
                        }
                        state.status = "failed";
                        state.error = !firstError[0].isEmpty() ? firstError[0] : "incomplete_segments";
                        return;
                    }

                    session = OtakuDownloadStorageHelper.openPublicDownloadSessionInternal(appCtx, cleanRelDir, safeName, effectiveMime);
                    state.displayPath = session.displayPath;
                    byte[] copyBuf = new byte[65536];
                    long finalCopied = 0L;
                    for (int i = 0; i < totalSegments; i++) {
                        if (state.cancelled.get()) {
                            OtakuDownloadStorageHelper.abortPublicDownloadSessionInternal(appCtx, session);
                            state.status = "cancelled";
                            return;
                        }
                        File segFile = new File(hlsDir, String.format(Locale.US, "seg_%05d.part", i));
                        try (FileInputStream fis = new FileInputStream(segFile)) {
                            int n;
                            while ((n = fis.read(copyBuf)) != -1) {
                                session.out.write(copyBuf, 0, n);
                                finalCopied += n;
                            }
                        }
                    }
                    String uriStr = OtakuDownloadStorageHelper.finalizePublicDownloadSessionInternal(appCtx, session);
                    session = null;
                    deleteDirRecursive(hlsDir);
                    state.uri = uriStr;
                    state.downloadedBytes = finalCopied;
                    state.totalBytes = finalCopied;
                    state.isEstimatedSize = false;
                    state.status = "completed";
                    state.updatedAt = System.currentTimeMillis();
                } catch (Throwable err) {
                    OtakuDownloadStorageHelper.abortPublicDownloadSessionInternal(appCtx, session);
                    if (state.paused.get()) {
                        state.status = "paused";
                    } else if (state.cancelled.get()) {
                        if (state.deleteOnStop.get()) {
                            deleteDirRecursive(hlsDir);
                        }
                        state.status = "cancelled";
                    } else {
                        state.status = "failed";
                        state.error = String.valueOf(err.getMessage());
                    }
                } finally {
                    state.finishedLatch.countDown();
                }
            });

            res.put("ok", true);
            res.put("jobId", jobId);
            return res.toString();
        } catch (Throwable err) {
            try {
                res.put("ok", false);
                res.put("error", String.valueOf(err.getMessage()));
            } catch (Throwable ignored) {}
            return res.toString();
        }
    }

    private static JSONObject serializeJobState(DlJobState st) throws Exception {
        JSONObject res = new JSONObject();
        res.put("jobId", st.jobId);
        res.put("jobKey", st.jobKey);
        res.put("mode", st.mode);
        res.put("status", st.status);
        res.put("downloadedBytes", st.downloadedBytes);
        res.put("totalBytes", st.totalBytes);
        res.put("activeConnections", st.activeConnections);
        res.put("completedChunks", st.completedChunks);
        res.put("totalChunks", st.totalChunks);
        res.put("isEstimatedSize", st.isEstimatedSize);
        res.put("displayPath", st.displayPath);
        res.put("uri", st.uri);
        res.put("error", st.error);
        res.put("speedBps", st.speedBps);
        res.put("updatedAt", st.updatedAt);
        return res;
    }

    public static String getStatusByIdJson(String jobId) {
        try {
            DlJobState st = jobId != null ? JOBS_BY_ID.get(jobId) : null;
            if (st == null) return "{\"status\":\"unknown\"}";
            return serializeJobState(st).toString();
        } catch (Throwable ignored) {
            return "{\"status\":\"unknown\"}";
        }
    }

    public static String getStatusByKeyJson(Context ctx, String jobKey) {
        try {
            String safeKey = OtakuDownloadStorageHelper.safeNativePartKey(jobKey);
            DlJobState st = JOBS_BY_KEY.get(safeKey);
            if (st != null) {
                return serializeJobState(st).toString();
            }
            // Fallback to persisted disk meta if service was restarted
            File partsDir = OtakuDownloadStorageHelper.getNativePartsDirectory(ctx);
            File metaFile = new File(partsDir, safeKey + ".meta");
            File partFile = new File(partsDir, safeKey + ".part");
            if (metaFile.exists() && partFile.exists()) {
                JSONObject meta = readJsonFile(metaFile);
                if (meta != null) {
                    meta.put("jobKey", safeKey);
                    meta.put("exists", true);
                    if ("downloading".equals(meta.optString("status"))) {
                        meta.put("status", "paused");
                    }
                    return meta.toString();
                }
            }
            File hlsMeta = new File(new File(partsDir, safeKey + "_hls"), "meta.json");
            if (hlsMeta.exists()) {
                JSONObject meta = readJsonFile(hlsMeta);
                if (meta != null) {
                    meta.put("jobKey", safeKey);
                    meta.put("exists", true);
                    if ("downloading".equals(meta.optString("status"))) {
                        meta.put("status", "paused");
                    }
                    return meta.toString();
                }
            }
            return "{\"status\":\"unknown\"}";
        } catch (Throwable ignored) {
            return "{\"status\":\"unknown\"}";
        }
    }

    public static String getAllStatusesJson() {
        try {
            JSONArray arr = new JSONArray();
            for (DlJobState st : JOBS_BY_KEY.values()) {
                arr.put(serializeJobState(st));
            }
            return arr.toString();
        } catch (Throwable ignored) {
            return "[]";
        }
    }

    public static boolean pauseById(String jobId) {
        DlJobState st = jobId != null ? JOBS_BY_ID.get(jobId) : null;
        if (st == null) return false;
        st.deleteOnStop.set(false);
        st.paused.set(true);
        return true;
    }

    public static boolean pauseByKey(String jobKey) {
        if (jobKey == null) return false;
        DlJobState st = JOBS_BY_KEY.get(OtakuDownloadStorageHelper.safeNativePartKey(jobKey));
        if (st == null) return false;
        st.deleteOnStop.set(false);
        st.paused.set(true);
        return true;
    }

    public static boolean cancelById(String jobId, boolean deletePart) {
        DlJobState st = jobId != null ? JOBS_BY_ID.get(jobId) : null;
        if (st == null) return false;
        st.deleteOnStop.set(deletePart);
        if (deletePart) {
            st.cancelled.set(true);
        } else {
            st.paused.set(true);
        }
        return true;
    }

    public static boolean cancelByKey(String jobKey, boolean deletePart) {
        if (jobKey == null) return false;
        DlJobState st = JOBS_BY_KEY.get(OtakuDownloadStorageHelper.safeNativePartKey(jobKey));
        if (st == null) return false;
        st.deleteOnStop.set(deletePart);
        if (deletePart) {
            st.cancelled.set(true);
        } else {
            st.paused.set(true);
        }
        return true;
    }

    public static String getPartProgressJson(Context ctx, String jobKey) {
        JSONObject res = new JSONObject();
        try {
            String safeKey = OtakuDownloadStorageHelper.safeNativePartKey(jobKey);
            DlJobState live = JOBS_BY_KEY.get(safeKey);
            if (live != null && ("downloading".equals(live.status) || "paused".equals(live.status) || "failed".equals(live.status))) {
                res.put("exists", live.downloadedBytes > 0L || live.totalBytes > 0L);
                res.put("downloadedBytes", live.downloadedBytes);
                res.put("totalBytes", live.totalBytes);
                res.put("completedChunks", live.completedChunks);
                res.put("totalChunks", live.totalChunks);
                res.put("status", live.status);
                res.put("mode", live.mode);
                return res.toString();
            }
            File partsDir = OtakuDownloadStorageHelper.getNativePartsDirectory(ctx);
            File partFile = new File(partsDir, safeKey + ".part");
            File metaFile = new File(partsDir, safeKey + ".meta");
            if (partFile.exists()) {
                JSONObject meta = readJsonFile(metaFile);
                long downloaded = meta != null ? meta.optLong("downloadedBytes", partFile.length()) : partFile.length();
                long total = meta != null ? meta.optLong("totalBytes", 0L) : 0L;
                res.put("exists", downloaded > 0L);
                res.put("downloadedBytes", downloaded);
                res.put("totalBytes", total);
                res.put("mode", meta != null ? meta.optString("mode", "mp4") : "mp4");
                return res.toString();
            }
            File hlsMeta = new File(new File(partsDir, safeKey + "_hls"), "meta.json");
            if (hlsMeta.exists()) {
                JSONObject meta = readJsonFile(hlsMeta);
                if (meta != null) {
                    res.put("exists", meta.optLong("downloadedBytes", 0L) > 0L);
                    res.put("downloadedBytes", meta.optLong("downloadedBytes", 0L));
                    res.put("totalBytes", meta.optLong("totalBytes", 0L));
                    res.put("completedChunks", meta.optInt("completedChunks", 0));
                    res.put("totalChunks", meta.optInt("totalChunks", 0));
                    res.put("mode", "hls");
                    return res.toString();
                }
            }
            res.put("exists", false);
            return res.toString();
        } catch (Throwable ignored) {
            return "{\"exists\":false}";
        }
    }

    public static boolean deletePartFiles(Context ctx, String jobKey) {
        try {
            String safeKey = OtakuDownloadStorageHelper.safeNativePartKey(jobKey);
            JOBS_BY_KEY.remove(safeKey);
            File partsDir = OtakuDownloadStorageHelper.getNativePartsDirectory(ctx);
            File partFile = new File(partsDir, safeKey + ".part");
            File metaFile = new File(partsDir, safeKey + ".meta");
            File hlsDir = new File(partsDir, safeKey + "_hls");
            boolean a = !partFile.exists() || partFile.delete();
            boolean b = !metaFile.exists() || metaFile.delete();
            deleteDirRecursive(hlsDir);
            return a && b;
        } catch (Throwable ignored) {
            return false;
        }
    }

    private static long computeSizeRecursive(File target) {
        if (target == null || !target.exists()) return 0L;
        if (target.isFile()) return Math.max(0L, target.length());
        long sum = 0L;
        File[] children = target.listFiles();
        if (children != null) {
            for (File c : children) {
                sum += computeSizeRecursive(c);
            }
        }
        return sum;
    }

    private static long deleteChildrenOlderThan(File dir, long cutoffMs, boolean skipActiveJobs) {
        if (dir == null || !dir.exists() || !dir.isDirectory()) return 0L;
        long freed = 0L;
        File[] children = dir.listFiles();
        if (children == null) return 0L;
        for (File c : children) {
            try {
                if (skipActiveJobs) {
                    String name = c.getName();
                    boolean isActive = false;
                    for (String activeKey : JOBS_BY_KEY.keySet()) {
                        if (activeKey != null && !activeKey.isEmpty() && name.startsWith(activeKey)) {
                            isActive = true;
                            break;
                        }
                    }
                    if (isActive) continue;
                }
                if (cutoffMs <= 0L || c.lastModified() <= cutoffMs) {
                    long sz = computeSizeRecursive(c);
                    if (c.isDirectory()) {
                        deleteDirRecursive(c);
                    } else {
                        c.delete();
                    }
                    if (!c.exists()) freed += sz;
                }
            } catch (Throwable ignored) {}
        }
        return freed;
    }

    public static String getStorageBreakdownJson(Context ctx) {
        try {
            File partsDir = OtakuDownloadStorageHelper.getNativePartsDirectory(ctx);
            long tempPartsBytes = computeSizeRecursive(partsDir);
            long cacheDirBytes = computeSizeRecursive(ctx.getCacheDir());
            File extCache = ctx.getExternalCacheDir();
            if (extCache != null) cacheDirBytes += computeSizeRecursive(extCache);
            return new JSONObject()
                .put("tempPartsBytes", tempPartsBytes)
                .put("cacheDirBytes", cacheDirBytes)
                .toString();
        } catch (Throwable ignored) {
            return "{\"tempPartsBytes\":0,\"cacheDirBytes\":0}";
        }
    }

    public static String sweepOrphanPartFiles(Context ctx, long maxAgeMs, boolean clearCacheDir) {
        long freed = 0L;
        try {
            File partsDir = OtakuDownloadStorageHelper.getNativePartsDirectory(ctx);
            long cutoff = maxAgeMs > 0L ? (System.currentTimeMillis() - maxAgeMs) : 0L;
            freed += deleteChildrenOlderThan(partsDir, cutoff, true);
            if (clearCacheDir) {
                freed += deleteChildrenOlderThan(ctx.getCacheDir(), 0L, false);
                File extCache = ctx.getExternalCacheDir();
                if (extCache != null) {
                    freed += deleteChildrenOlderThan(extCache, 0L, false);
                }
            }
            return new JSONObject().put("ok", true).put("freedBytes", freed).toString();
        } catch (Throwable ignored) {
            return "{\"ok\":false,\"freedBytes\":0}";
        }
    }

    private void acquireLocks() {
        try {
            if (wakeLock == null) {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, getPackageName() + ":OtakuDownloadWake");
                    wakeLock.setReferenceCounted(false);
                }
            }
            if (wakeLock != null && !wakeLock.isHeld()) {
                wakeLock.acquire(4L * 60L * 60L * 1000L);
            }
        } catch (Throwable ignored) {}
        try {
            if (wifiLock == null) {
                WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
                if (wm != null) {
                    int mode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY : WifiManager.WIFI_MODE_FULL_HIGH_PERF;
                    wifiLock = wm.createWifiLock(mode, getPackageName() + ":OtakuDownloadWifi");
                    wifiLock.setReferenceCounted(false);
                }
            }
            if (wifiLock != null && !wifiLock.isHeld()) {
                wifiLock.acquire();
            }
        } catch (Throwable ignored) {}
    }

    private void releaseLocks() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        } catch (Throwable ignored) {}
        try {
            if (wifiLock != null && wifiLock.isHeld()) wifiLock.release();
        } catch (Throwable ignored) {}
    }

    private void ensureChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        try {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null || nm.getNotificationChannel(CHANNEL_ID) != null) return;
            NotificationChannel ch = new NotificationChannel(
                CHANNEL_ID,
                "شريط تقدم التنزيلات الحية",
                NotificationManager.IMPORTANCE_DEFAULT
            );
            ch.enableVibration(false);
            ch.setSound(null, null);
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        } catch (Throwable ignored) {}
    }

    private Notification buildServiceNotification(String title, String body, int progress, boolean indeterminate) {
        int smallIconRes = getResources().getIdentifier("ic_stat_otakumod", "drawable", getPackageName());
        if (smallIconRes == 0) smallIconRes = getApplicationInfo().icon;

        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setAction(Intent.ACTION_MAIN);
        openIntent.addCategory(Intent.CATEGORY_LAUNCHER);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        openIntent.putExtra("otakuNotificationExtra", "{\"linkTo\":\"downloads\"}");
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) piFlags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent pi = PendingIntent.getActivity(this, DL_FG_NOTIF_ID, openIntent, piFlags);

        NotificationCompat.Builder fgBuilder = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(smallIconRes)
            .setColor(0xFFFF1744)
            .setSubText("التنزيلات")
            .setContentTitle(title)
            .setContentText(body)
            .setProgress(100, progress, indeterminate)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setContentIntent(pi);
        try {
            int largeRes = getResources().getIdentifier("ic_notification_large", "drawable", getPackageName());
            if (largeRes != 0) {
                Bitmap appLogo = BitmapFactory.decodeResource(getResources(), largeRes);
                if (appLogo != null) fgBuilder.setLargeIcon(appLogo);
            }
        } catch (Throwable ignored) {}
        return fgBuilder.build();
    }

    private void tickForegroundProgress() {
        int activeCount = 0;
        DlJobState primary = null;
        long now = System.currentTimeMillis();

        for (DlJobState st : JOBS_BY_KEY.values()) {
            if ("downloading".equals(st.status)) {
                activeCount++;
                long dt = Math.max(250L, now - st.lastSampleAt);
                long delta = Math.max(0L, st.downloadedBytes - st.lastBytesSample);
                st.speedBps = Math.round((delta * 1000.0) / dt);
                st.lastBytesSample = st.downloadedBytes;
                st.lastSampleAt = now;
                if (primary == null) primary = st;
            }
        }

        if (activeCount == 0) {
            stopForegroundAndSelf();
            return;
        }

        acquireLocks();
        int pct = 0;
        boolean indet = true;
        String title = activeCount > 1
            ? ("جاري تنزيل " + activeCount + " ملفات بالخلفية...")
            : "جاري التنزيل بالخلفية...";
        String body = "يعمل التنزيل بأقصى سرعة حتى عند إغلاق الواجهة";
        if (primary != null) {
            if (primary.totalBytes > 0L) {
                pct = (int) Math.min(99L, Math.max(1L, Math.round((primary.downloadedBytes * 100.0) / primary.totalBytes)));
                indet = false;
            } else if (primary.totalChunks > 0) {
                pct = (int) Math.min(99L, Math.max(1L, Math.round((primary.completedChunks * 100.0) / primary.totalChunks)));
                indet = false;
            }
            double mbDown = primary.downloadedBytes / (1024.0 * 1024.0);
            double mbTot = primary.totalBytes / (1024.0 * 1024.0);
            String speedTxt = primary.speedBps >= 1048576L
                ? String.format(Locale.US, "%.1f MB/s", primary.speedBps / 1048576.0)
                : (primary.speedBps > 0L ? String.format(Locale.US, "%d KB/s", Math.round(primary.speedBps / 1024.0)) : "");
            String sizeTxt = mbTot > 0.1
                ? String.format(Locale.US, "%.1f / %.1f MB", mbDown, mbTot)
                : String.format(Locale.US, "%.1f MB", mbDown);
            body = sizeTxt + (speedTxt.isEmpty() ? "" : (" • " + speedTxt)) + (activeCount > 1 ? (" • +" + (activeCount - 1) + " بالانتظار") : "");
            if (!indet) title = "⬇️ التنزيل بالخلفية (" + pct + "%)";
        }

        try {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.notify(DL_FG_NOTIF_ID, buildServiceNotification(title, body, pct, indet));
            }
        } catch (Throwable ignored) {}
    }

    private void stopForegroundAndSelf() {
        releaseLocks();
        if (notifTicker != null) {
            try { notifTicker.shutdownNow(); } catch (Throwable ignored) {}
            notifTicker = null;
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

    @Override
    public void onCreate() {
        super.onCreate();
        ensureChannel();
        acquireLocks();
        try {
            Notification initNotif = buildServiceNotification("جاري التحضير للتنزيل...", "خدمة التنزيل بالخلفية نشطة", 0, true);
            if (Build.VERSION.SDK_INT >= 34) {
                startForeground(DL_FG_NOTIF_ID, initNotif, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
            } else {
                startForeground(DL_FG_NOTIF_ID, initNotif);
            }
        } catch (Throwable ignored) {}

        notifTicker = Executors.newSingleThreadScheduledExecutor();
        notifTicker.scheduleAtFixedRate(() -> {
            try { tickForegroundProgress(); } catch (Throwable ignored) {}
        }, 900L, 900L, TimeUnit.MILLISECONDS);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) {
            boolean hasActive = false;
            for (DlJobState st : JOBS_BY_KEY.values()) {
                if ("downloading".equals(st.status)) {
                    hasActive = true;
                    break;
                }
            }
            if (!hasActive) {
                stopForegroundAndSelf();
                return START_NOT_STICKY;
            }
        }
        acquireLocks();
        return START_NOT_STICKY;
    }

    @Override
    public void onTimeout(int startId) {
        pauseAllActiveForSystemTimeout();
        stopForegroundAndSelf();
    }

    @Override
    public void onTimeout(int startId, int fgsType) {
        pauseAllActiveForSystemTimeout();
        stopForegroundAndSelf();
    }

    private void pauseAllActiveForSystemTimeout() {
        long now = System.currentTimeMillis();
        for (DlJobState st : JOBS_BY_KEY.values()) {
            if ("downloading".equals(st.status)) {
                st.deleteOnStop.set(false);
                st.paused.set(true);
                st.status = "paused";
                st.updatedAt = now;
            }
        }
    }

    @Override
    public void onDestroy() {
        releaseLocks();
        if (notifTicker != null) {
            try { notifTicker.shutdownNow(); } catch (Throwable ignored) {}
            notifTicker = null;
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
