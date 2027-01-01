package com.otakuhub.app;

// OTAKU_DL_STORAGE_V1
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.UriPermission;
import android.database.Cursor;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

public final class OtakuDownloadStorageHelper {
    public static final String PREFS_DL_STORAGE = "otakumod_dl_prefs";
    public static final String KEY_SAF_TREE_URI = "saf_tree_uri";
    public static final String KEY_SAF_TREE_LABEL = "saf_tree_label";
    public static final String STREAM_UA = "Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";

    public static class PublicDownloadSession {
        public OutputStream out;
        public Uri mediaUri;
        public boolean isSafUri;
        public File legacyFile;
        public String displayPath;
        public String mimeType;
    }

    private OtakuDownloadStorageHelper() {}

    public static boolean isAllowedHttpUri(String rawUrl) {
        if (rawUrl == null) return false;
        try {
            Uri uri = Uri.parse(rawUrl.trim());
            String scheme = uri.getScheme();
            return scheme != null && ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme));
        } catch (Throwable ignored) {
            return false;
        }
    }

    public static String sanitizePathSegmentNative(String raw, String fallback) {
        String s = raw == null ? "" : raw;
        s = s.replaceAll("[/\\\\:]+", " - ");
        s = s.replaceAll("[<>\"|?*\\x00-\\x1F\\x7F]", " ");
        s = s.replaceAll("\\s+", " ").trim();
        s = s.replaceAll("^[.\\s]+|[.\\s]+$", "");
        if (s.isEmpty() || ".".equals(s) || "..".equals(s)) {
            s = fallback;
        }
        if (s.length() > 80) {
            s = s.substring(0, 80).replaceAll("[.\\s-]+$", "").trim();
            if (s.isEmpty()) s = fallback;
        }
        return s;
    }

    public static String sanitizeRelativePathNative(String relativeDir) {
        if (relativeDir == null || relativeDir.trim().isEmpty()) {
            return "اوتاكو MOD";
        }
        String[] rawParts = relativeDir.replace('\\', '/').split("/");
        List<String> cleanParts = new ArrayList<>();
        for (String part : rawParts) {
            String trimmed = part == null ? "" : part.trim();
            if (trimmed.isEmpty() || ".".equals(trimmed) || "..".equals(trimmed)) continue;
            cleanParts.add(sanitizePathSegmentNative(trimmed, "folder"));
        }
        if (cleanParts.isEmpty()) return "اوتاكو MOD";
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < cleanParts.size(); i++) {
            if (i > 0) sb.append("/");
            sb.append(cleanParts.get(i));
        }
        return sb.toString();
    }

    public static String sanitizeFileNameNative(String filename, String fallback) {
        String input = (filename != null && !filename.trim().isEmpty()) ? filename.trim() : fallback;
        int lastDot = input.lastIndexOf('.');
        boolean hasExt = lastDot > 0 && lastDot < input.length() - 1 && (input.length() - lastDot) <= 8;
        String rawBase = hasExt ? input.substring(0, lastDot) : input;
        String rawExt = hasExt ? input.substring(lastDot + 1).replaceAll("[^a-zA-Z0-9]", "").toLowerCase(Locale.ROOT) : "";
        String safeBase = sanitizePathSegmentNative(rawBase, "file");
        return rawExt.isEmpty() ? safeBase : (safeBase + "." + rawExt);
    }

    public static String withNumericSuffix(String safeFile, int index) {
        if (index <= 1) return safeFile;
        int dot = safeFile.lastIndexOf('.');
        if (dot > 0) {
            return safeFile.substring(0, dot) + " (" + index + ")" + safeFile.substring(dot);
        }
        return safeFile + " (" + index + ")";
    }

    public static String withTimestampSuffix(String safeFile, String stamp) {
        int dot = safeFile.lastIndexOf('.');
        if (dot > 0) {
            return safeFile.substring(0, dot) + "_" + stamp + safeFile.substring(dot);
        }
        return safeFile + "_" + stamp;
    }

    public static String extractSafTreeLabel(Uri treeUri) {
        try {
            String docId = DocumentsContract.getTreeDocumentId(treeUri);
            if (docId != null && !docId.trim().isEmpty()) {
                int colon = docId.indexOf(':');
                String clean = colon >= 0 ? docId.substring(colon + 1) : docId;
                clean = clean.replaceAll("^/+|/+$", "");
                if (!clean.isEmpty()) return clean;
                return docId.startsWith("primary:") ? "التخزين الداخلي" : docId;
            }
        } catch (Throwable ignored) {}
        return "مجلد مخصص";
    }

    public static Uri getPersistedSafTreeUri(Context ctx) {
        try {
            SharedPreferences prefs = ctx.getSharedPreferences(PREFS_DL_STORAGE, Context.MODE_PRIVATE);
            String raw = prefs.getString(KEY_SAF_TREE_URI, "");
            if (raw == null || raw.trim().isEmpty()) return null;
            Uri uri = Uri.parse(raw);
            List<UriPermission> perms = ctx.getContentResolver().getPersistedUriPermissions();
            if (perms != null) {
                for (UriPermission p : perms) {
                    if (uri.equals(p.getUri()) && p.isWritePermission()) {
                        return uri;
                    }
                }
            }
        } catch (Throwable ignored) {}
        return null;
    }

    private static String findSafChildDocumentId(ContentResolver resolver, Uri treeUri, String parentDocId, String displayName) {
        Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, parentDocId);
        String[] projection = new String[] {
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME
        };
        try (Cursor c = resolver.query(childrenUri, projection, null, null, null)) {
            if (c != null) {
                while (c.moveToNext()) {
                    String name = c.getString(1);
                    if (displayName.equals(name)) {
                        return c.getString(0);
                    }
                }
            }
        } catch (Throwable ignored) {}
        return null;
    }

    private static PublicDownloadSession tryOpenSafTreeSession(Context ctx, String cleanRelDir, String safeFile, String safeMime) {
        try {
            Uri treeUri = getPersistedSafTreeUri(ctx);
            if (treeUri == null) return null;
            ContentResolver resolver = ctx.getContentResolver();
            String currentDocId = DocumentsContract.getTreeDocumentId(treeUri);
            if (currentDocId == null || currentDocId.isEmpty()) return null;

            String[] segments = cleanRelDir.split("/");
            for (String seg : segments) {
                String cleanSeg = seg == null ? "" : seg.trim();
                if (cleanSeg.isEmpty()) continue;
                String existingId = findSafChildDocumentId(resolver, treeUri, currentDocId, cleanSeg);
                if (existingId != null) {
                    currentDocId = existingId;
                } else {
                    Uri parentUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, currentDocId);
                    Uri createdDirUri = DocumentsContract.createDocument(
                        resolver,
                        parentUri,
                        DocumentsContract.Document.MIME_TYPE_DIR,
                        cleanSeg
                    );
                    if (createdDirUri == null) return null;
                    currentDocId = DocumentsContract.getDocumentId(createdDirUri);
                }
            }

            Uri targetParentUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, currentDocId);
            String stamp = new SimpleDateFormat("HHmmss", Locale.US).format(new Date());
            Uri createdFileUri = null;
            String chosenName = safeFile;
            for (int attempt = 1; attempt <= 20; attempt++) {
                String candidate = attempt <= 19
                    ? withNumericSuffix(safeFile, attempt)
                    : withTimestampSuffix(safeFile, stamp);
                if (findSafChildDocumentId(resolver, treeUri, currentDocId, candidate) != null) {
                    continue;
                }
                createdFileUri = DocumentsContract.createDocument(resolver, targetParentUri, safeMime, candidate);
                if (createdFileUri != null) {
                    chosenName = candidate;
                    break;
                }
            }
            if (createdFileUri == null) return null;

            OutputStream os = resolver.openOutputStream(createdFileUri, "w");
            if (os == null) {
                try { DocumentsContract.deleteDocument(resolver, createdFileUri); } catch (Throwable ignored) {}
                return null;
            }
            String treeLabel = ctx.getSharedPreferences(PREFS_DL_STORAGE, Context.MODE_PRIVATE)
                .getString(KEY_SAF_TREE_LABEL, "مجلد التنزيلات");
            PublicDownloadSession session = new PublicDownloadSession();
            session.mediaUri = createdFileUri;
            session.isSafUri = true;
            session.mimeType = safeMime;
            session.displayPath = treeLabel + " / " + cleanRelDir.replace("/", " / ") + " / " + chosenName;
            session.out = new BufferedOutputStream(os, 65536);
            return session;
        } catch (Throwable ignored) {
            return null;
        }
    }

    public static PublicDownloadSession openPublicDownloadSessionInternal(Context ctx, String relativeDir, String filename, String mimeType) throws Exception {
        String cleanRelDir = sanitizeRelativePathNative(relativeDir);
        String safeFile = sanitizeFileNameNative(filename, "file.mp4");
        String safeMime = (mimeType != null && !mimeType.trim().isEmpty()) ? mimeType.trim() : "application/octet-stream";

        PublicDownloadSession safSession = tryOpenSafTreeSession(ctx, cleanRelDir, safeFile, safeMime);
        if (safSession != null) {
            return safSession;
        }

        PublicDownloadSession session = new PublicDownloadSession();
        session.mimeType = safeMime;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ContentResolver resolver = ctx.getContentResolver();
            Uri itemUri = null;
            String chosenName = safeFile;
            String chosenRelDir = cleanRelDir;
            String[] mimeAttempts = "application/octet-stream".equalsIgnoreCase(safeMime)
                ? new String[] { safeMime }
                : new String[] { safeMime, "application/octet-stream" };
            List<String> relList = new ArrayList<>();
            relList.add(cleanRelDir);
            if (!"اوتاكو MOD".equals(cleanRelDir)) relList.add("اوتاكو MOD");
            if (!"OtakuMOD".equals(cleanRelDir)) relList.add("OtakuMOD");
            relList.add("");
            Uri[] collectionAttempts = new Uri[] {
                MediaStore.Downloads.EXTERNAL_CONTENT_URI,
                MediaStore.Files.getContentUri("external")
            };
            String stamp = new SimpleDateFormat("HHmmss", Locale.US).format(new Date());

            for (Uri collectionUri : collectionAttempts) {
                for (String tryRelDir : relList) {
                    String mediaRelPath = tryRelDir.isEmpty()
                        ? Environment.DIRECTORY_DOWNLOADS
                        : (Environment.DIRECTORY_DOWNLOADS + "/" + tryRelDir);
                    for (String tryMime : mimeAttempts) {
                        for (int attempt = 1; attempt <= 25; attempt++) {
                            String candidateName = attempt <= 24
                                ? withNumericSuffix(safeFile, attempt)
                                : withTimestampSuffix(safeFile, stamp);
                            ContentValues values = new ContentValues();
                            values.put(MediaStore.MediaColumns.DISPLAY_NAME, candidateName);
                            values.put(MediaStore.MediaColumns.MIME_TYPE, tryMime);
                            values.put(MediaStore.MediaColumns.RELATIVE_PATH, mediaRelPath);
                            values.put(MediaStore.MediaColumns.IS_PENDING, 1);
                            try {
                                itemUri = resolver.insert(collectionUri, values);
                            } catch (Throwable ignored) {
                                itemUri = null;
                            }
                            if (itemUri != null) {
                                chosenName = candidateName;
                                chosenRelDir = tryRelDir.isEmpty() ? "التنزيلات" : tryRelDir;
                                session.mimeType = tryMime;
                                break;
                            }
                        }
                        if (itemUri != null) break;
                    }
                    if (itemUri != null) break;
                }
                if (itemUri != null) break;
            }

            if (itemUri != null) {
                OutputStream os = resolver.openOutputStream(itemUri, "w");
                if (os != null) {
                    session.mediaUri = itemUri;
                    session.isSafUri = false;
                    session.displayPath = chosenRelDir.equals("التنزيلات")
                        ? ("التنزيلات / " + chosenName)
                        : ("التنزيلات / " + chosenRelDir.replace("/", " / ") + " / " + chosenName);
                    session.out = new BufferedOutputStream(os, 65536);
                    return session;
                }
                try { resolver.delete(itemUri, null, null); } catch (Throwable ignored) {}
            }
        }

        try {
            File downloadsRoot = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
            File targetDir = new File(downloadsRoot, cleanRelDir);
            if (!targetDir.exists() && !targetDir.mkdirs() && !targetDir.exists()) {
                File fallbackDir = new File(downloadsRoot, "اوتاكو MOD");
                if (!fallbackDir.exists() && !fallbackDir.mkdirs() && !fallbackDir.exists()) {
                    targetDir = downloadsRoot;
                    cleanRelDir = "";
                } else {
                    targetDir = fallbackDir;
                    cleanRelDir = "اوتاكو MOD";
                }
            }
            File targetFile = new File(targetDir, safeFile);
            String stamp = new SimpleDateFormat("HHmmss", Locale.US).format(new Date());
            for (int attempt = 2; attempt <= 25 && targetFile.exists(); attempt++) {
                String nextName = attempt < 25
                    ? withNumericSuffix(safeFile, attempt)
                    : withTimestampSuffix(safeFile, stamp);
                targetFile = new File(targetDir, nextName);
            }
            session.out = new BufferedOutputStream(new FileOutputStream(targetFile), 65536);
            session.legacyFile = targetFile;
            session.displayPath = cleanRelDir.isEmpty()
                ? ("التنزيلات / " + targetFile.getName())
                : ("التنزيلات / " + cleanRelDir.replace("/", " / ") + " / " + targetFile.getName());
            return session;
        } catch (Throwable ignored) {}

        File appExtRoot = ctx.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        if (appExtRoot == null) appExtRoot = ctx.getFilesDir();
        File appTargetDir = new File(appExtRoot, cleanRelDir);
        if (!appTargetDir.exists()) appTargetDir.mkdirs();
        File appTargetFile = new File(appTargetDir, safeFile);
        for (int attempt = 2; attempt <= 25 && appTargetFile.exists(); attempt++) {
            appTargetFile = new File(appTargetDir, withNumericSuffix(safeFile, attempt));
        }
        session.out = new BufferedOutputStream(new FileOutputStream(appTargetFile), 65536);
        session.legacyFile = appTargetFile;
        session.displayPath = "مجلد التطبيق / " + cleanRelDir.replace("/", " / ") + " / " + appTargetFile.getName();
        return session;
    }

    public static String finalizePublicDownloadSessionInternal(Context ctx, PublicDownloadSession session) throws Exception {
        if (session.out != null) {
            session.out.flush();
            session.out.close();
        }
        if (session.mediaUri != null) {
            if (!session.isSafUri && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues doneValues = new ContentValues();
                doneValues.put(MediaStore.MediaColumns.IS_PENDING, 0);
                ctx.getContentResolver().update(session.mediaUri, doneValues, null, null);
            }
            return session.mediaUri.toString();
        }
        if (session.legacyFile != null) {
            MediaScannerConnection.scanFile(
                ctx.getApplicationContext(),
                new String[] { session.legacyFile.getAbsolutePath() },
                new String[] { session.mimeType },
                null
            );
            return Uri.fromFile(session.legacyFile).toString();
        }
        return "";
    }

    public static void abortPublicDownloadSessionInternal(Context ctx, PublicDownloadSession session) {
        if (session == null) return;
        try { if (session.out != null) session.out.close(); } catch (Throwable ignored) {}
        try {
            if (session.mediaUri != null) {
                if (session.isSafUri) {
                    DocumentsContract.deleteDocument(ctx.getContentResolver(), session.mediaUri);
                } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ctx.getContentResolver().delete(session.mediaUri, null, null);
                }
            } else if (session.legacyFile != null && session.legacyFile.exists()) {
                session.legacyFile.delete();
            }
        } catch (Throwable ignored) {}
    }

    public static File getNativePartsDirectory(Context ctx) {
        File dir = new File(ctx.getFilesDir(), "otaku_dl_parts");
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    public static String safeNativePartKey(String jobKey) {
        String raw = (jobKey == null || jobKey.trim().isEmpty()) ? UUID.randomUUID().toString() : jobKey.trim();
        String safe = raw.replaceAll("[^a-zA-Z0-9._-]", "_");
        if (safe.length() > 96) {
            safe = safe.substring(0, 64) + "_" + Integer.toHexString(raw.hashCode());
        }
        return safe;
    }

    public static HttpURLConnection openResolvedConnection(
        String rawUrl,
        String referer,
        String method,
        String rangeHeader,
        int connectTimeout,
        int readTimeout
    ) throws Exception {
        String currentUrl = rawUrl.trim();
        for (int hop = 0; hop < 6; hop++) {
            URL target = new URL(currentUrl);
            HttpURLConnection conn = (HttpURLConnection) target.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setRequestMethod(method);
            conn.setConnectTimeout(connectTimeout);
            conn.setReadTimeout(readTimeout);
            conn.setRequestProperty("User-Agent", STREAM_UA);
            conn.setRequestProperty("Accept", "*/*");
            if (referer != null && !referer.trim().isEmpty()) {
                conn.setRequestProperty("Referer", referer.trim());
            }
            if (rangeHeader != null && !rangeHeader.isEmpty()) {
                conn.setRequestProperty("Range", rangeHeader);
            }
            int code = conn.getResponseCode();
            if (code >= 300 && code < 400) {
                String loc = conn.getHeaderField("Location");
                conn.disconnect();
                if (loc == null || loc.trim().isEmpty()) {
                    throw new Exception("redirect_empty");
                }
                String next = new URL(target, loc.trim()).toString();
                if (!isAllowedHttpUri(next)) {
                    throw new Exception("redirect_disallowed");
                }
                currentUrl = next;
                continue;
            }
            return conn;
        }
        throw new Exception("too_many_redirects");
    }
}
