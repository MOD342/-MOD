/**
 * سكربت الإعداد التلقائي لتطبيق أندرويد (Capacitor Android) لتطبيق اوتاكو MOD:
 * 1. حقن أذونات النظام ووسوم <queries> (Android 11+ Intent & External Links & Players & Settings).
 * 2. إنشاء network_security_config.xml والسماح بالاتصال الآمن والمباشر.
 * 3. تفعيل rgcfaIncludeGoogle = true في android/variables.gradle لدعم تسجيل دخول Google الأصلي بالنظام.
 * 4. حقن default_web_client_id في strings.xml تلقائياً من firebase-applet-config.json أو .env.
 * 5. تفعيل وضع ملء الشاشة (Edge-to-Edge & Display Cutout shortEdges) في styles.xml.
 * 6. ترقية MainActivity.java لقراءة نتوء الكاميرا (DisplayCutout) وتوفير جسر أذونات وإعادة التوجيه لإعدادات النظام.
 */
import fs from 'fs';
import path from 'path';

const rootDir = process.cwd();
const androidDir = path.resolve(rootDir, 'android');
const androidMainDir = path.join(androidDir, 'app/src/main');
const manifestPath = path.join(androidMainDir, 'AndroidManifest.xml');
const resXmlDir = path.join(androidMainDir, 'res/xml');
const resValuesDir = path.join(androidMainDir, 'res/values');
const networkSecurityPath = path.join(resXmlDir, 'network_security_config.xml');
const stringsXmlPath = path.join(resValuesDir, 'strings.xml');
const stylesXmlPath = path.join(resValuesDir, 'styles.xml');
const variablesGradlePath = path.join(androidDir, 'variables.gradle');
const appBuildGradlePath = path.join(androidDir, 'app/build.gradle');
const proguardRulesPath = path.join(androidDir, 'app/proguard-rules.pro');
const gradlePropertiesPath = path.join(androidDir, 'gradle.properties');
const googleServicesJsonPath = path.join(androidDir, 'app/google-services.json');

const REQUIRED_PERMISSIONS = [
  '<uses-permission android:name="android.permission.INTERNET" />',
  '<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />',
  '<uses-permission android:name="android.permission.ACCESS_WIFI_STATE" />',
  '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
  '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
  '<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="29" />',
  '<uses-permission android:name="android.permission.VIBRATE" />',
  '<uses-permission android:name="android.permission.WAKE_LOCK" />',
];

const DISALLOWED_PERMISSION_NAMES = [
  'android.permission.CAMERA',
  'android.permission.RECORD_AUDIO',
  'android.permission.MODIFY_AUDIO_SETTINGS',
  'android.permission.READ_MEDIA_IMAGES',
  'android.permission.READ_MEDIA_VIDEO',
  'android.permission.READ_MEDIA_AUDIO',
  'android.permission.MANAGE_EXTERNAL_STORAGE',
];

const ANDROID_QUERIES_BLOCK = `
    <!-- تصاريح فتح الروابط الخارجية وتطبيقات التحميل ومشغلات الفيديو على Android 11+ -->
    <queries>
        <intent>
            <action android:name="android.intent.action.VIEW" />
            <category android:name="android.intent.category.BROWSABLE" />
            <data android:scheme="https" />
        </intent>
        <intent>
            <action android:name="android.intent.action.VIEW" />
            <category android:name="android.intent.category.BROWSABLE" />
            <data android:scheme="http" />
        </intent>
        <intent>
            <action android:name="android.intent.action.VIEW" />
            <data android:mimeType="video/*" />
        </intent>
        <intent>
            <action android:name="android.intent.action.VIEW" />
            <data android:mimeType="application/vnd.apple.mpegurl" />
        </intent>
        <intent>
            <action android:name="android.settings.APPLICATION_DETAILS_SETTINGS" />
        </intent>
        <intent>
            <action android:name="android.settings.APP_NOTIFICATION_SETTINGS" />
        </intent>
        <package android:name="com.dv.adm" />
        <package android:name="com.dv.adm.pay" />
        <package android:name="idm.internet.download.manager" />
        <package android:name="idm.internet.download.manager.plus" />
        <package android:name="idm.internet.download.manager.adm.lite" />
        <package android:name="org.freedownloadmanager.fdm" />
        <package android:name="org.videolan.vlc" />
        <package android:name="com.mxtech.videoplayer.ad" />
        <package android:name="com.mxtech.videoplayer.pro" />
        <package android:name="org.courville.nova" />
        <package android:name="dev.anilbeesetti.nextplayer" />
        <package android:name="is.xyz.mpv" />
        <package android:name="org.xbmc.kodi" />
        <package android:name="video.player.videoplayer" />
        <package android:name="com.android.chrome" />
        <package android:name="com.sec.android.app.sbrowser" />
        <package android:name="org.mozilla.firefox" />
    </queries>
`;

const NETWORK_SECURITY_XML = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <base-config cleartextTrafficPermitted="false">
        <trust-anchors>
            <certificates src="system" />
        </trust-anchors>
    </base-config>
</network-security-config>
`;

function readFirebaseAppletConfig() {
  const firebaseConfigPath = path.join(rootDir, 'firebase-applet-config.json');
  if (!fs.existsSync(firebaseConfigPath)) return {};
  try {
    return JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8')) || {};
  } catch {
    return {};
  }
}

function resolveGoogleWebClientId() {
  if (process.env.VITE_GOOGLE_CLIENT_ID?.trim()) {
    return process.env.VITE_GOOGLE_CLIENT_ID.trim();
  }

  const envPath = path.join(rootDir, '.env');
  if (fs.existsSync(envPath)) {
    const envRaw = fs.readFileSync(envPath, 'utf8');
    const match = envRaw.match(/^VITE_GOOGLE_CLIENT_ID=(.+)$/m);
    if (match?.[1]?.trim()) {
      return match[1].trim().replace(/^["']|["']$/g, '');
    }
  }

  const cfg = readFirebaseAppletConfig();
  return cfg?.oAuthClientId ? String(cfg.oAuthClientId).trim() : '';
}

function patchAndroidManifest() {
  fs.mkdirSync(resXmlDir, { recursive: true });
  fs.writeFileSync(networkSecurityPath, NETWORK_SECURITY_XML, 'utf8');

  let content = fs.readFileSync(manifestPath, 'utf8');

  if (content.includes('android:usesCleartextTraffic')) {
    content = content.replace(/android:usesCleartextTraffic="(true|false)"/g, 'android:usesCleartextTraffic="false"');
  } else {
    content = content.replace(
      '<application',
      '<application\n        android:usesCleartextTraffic="false"'
    );
  }

  if (content.includes('android:allowBackup')) {
    content = content.replace(/android:allowBackup="(true|false)"/g, 'android:allowBackup="false"');
  } else {
    content = content.replace(
      '<application',
      '<application\n        android:allowBackup="false"'
    );
  }

  content = content.replace(/\s*android:requestLegacyExternalStorage="(true|false)"/g, '');

  for (const permName of DISALLOWED_PERMISSION_NAMES) {
    const escaped = permName.replace(/\./g, '\\.');
    content = content.replace(
      new RegExp(`\\s*<uses-permission[^>]*android:name="${escaped}"[^>]*/?>`, 'g'),
      ''
    );
  }

  if (!content.includes('android:networkSecurityConfig')) {
    content = content.replace(
      '<application',
      '<application\n        android:networkSecurityConfig="@xml/network_security_config"'
    );
  }
  if (!content.includes('android:largeHeap')) {
    content = content.replace(
      '<application',
      '<application\n        android:largeHeap="true"'
    );
  }
  if (!content.includes('android:hardwareAccelerated')) {
    content = content.replace(
      '<application',
      '<application\n        android:hardwareAccelerated="true"'
    );
  }
  if (!content.includes('android:windowSoftInputMode')) {
    content = content.replace(
      '<activity',
      '<activity\n            android:windowSoftInputMode="adjustResize"'
    );
  }

  const missingPermissions = REQUIRED_PERMISSIONS.filter((line) => {
    const match = line.match(/android:name="([^"]+)"/);
    return match ? !content.includes(match[1]) : false;
  });

  if (missingPermissions.length > 0 && content.includes('</manifest>')) {
    const permissionsBlock =
      '\n    <!-- أذونات تطبيق اوتاكو MOD التلقائية -->\n    ' +
      missingPermissions.join('\n    ') +
      '\n';
    content = content.replace('</manifest>', `${permissionsBlock}</manifest>`);
  }

  const existingQueryPackages = ['com.dv.adm', 'idm.internet.download.manager', 'org.courville.nova'];
  const needsQueriesUpdate = existingQueryPackages.some((pkg) => !content.includes(pkg));
  if (needsQueriesUpdate && content.includes('</manifest>')) {
    content = content.replace(/\s*(?:<!-- تصاريح فتح الروابط الخارجية[^>]*-->\s*)?<queries>[\s\S]*?<\/queries>\s*/g, '\n');
    content = content.replace('</manifest>', `${ANDROID_QUERIES_BLOCK}</manifest>`);
  }

  fs.writeFileSync(manifestPath, content, 'utf8');
  console.log(`✅ AndroidManifest.xml جاهز (largeHeap + hardwareAccelerated + adjustResize + queries + ${missingPermissions.length} إذن جديد).`);
}

function patchVariablesGradle() {
  if (!fs.existsSync(variablesGradlePath)) return;
  let content = fs.readFileSync(variablesGradlePath, 'utf8');
  if (content.includes('rgcfaIncludeGoogle')) {
    content = content.replace(/rgcfaIncludeGoogle\s*=\s*(true|false)/g, 'rgcfaIncludeGoogle = true');
  } else if (content.includes('ext {')) {
    content = content.replace('ext {', 'ext {\n    rgcfaIncludeGoogle = true');
  } else {
    content += '\next {\n    rgcfaIncludeGoogle = true\n}\n';
  }
  fs.writeFileSync(variablesGradlePath, content, 'utf8');
  console.log('✅ android/variables.gradle تم تفعيل rgcfaIncludeGoogle = true.');
}

function upsertStringResource(xmlContent, name, value) {
  if (!value) return xmlContent;
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const tagRegex = new RegExp(`<string name="${escapedName}"[^>]*>[\\s\\S]*?<\\/string>`);
  const newTag = `<string name="${name}" translatable="false">${value}</string>`;
  if (tagRegex.test(xmlContent)) {
    return xmlContent.replace(tagRegex, newTag);
  }
  if (xmlContent.includes('</resources>')) {
    return xmlContent.replace('</resources>', `    ${newTag}\n</resources>`);
  }
  return xmlContent;
}

function removeStringResource(xmlContent, name) {
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return xmlContent.replace(new RegExp(`\\s*<string name="${escapedName}"[^>]*>[\\s\\S]*?<\\/string>`, 'g'), '');
}

function patchStringsXml() {
  const clientId = resolveGoogleWebClientId();
  const firebaseCfg = readFirebaseAppletConfig();
  const hasGoogleServicesJson = fs.existsSync(googleServicesJsonPath);
  let googleServicesHasWebClient = false;

  if (hasGoogleServicesJson) {
    try {
      const gs = JSON.parse(fs.readFileSync(googleServicesJsonPath, 'utf8'));
      const clients = Array.isArray(gs?.client) ? gs.client : [];
      googleServicesHasWebClient = clients.some(
        (c) => Array.isArray(c?.oauth_client) && c.oauth_client.some((o) => o?.client_type === 3)
      );
    } catch {}
  }

  fs.mkdirSync(resValuesDir, { recursive: true });
  if (!fs.existsSync(stringsXmlPath)) {
    const initialStrings = `<?xml version='1.0' encoding='utf-8'?>
<resources>
    <string name="app_name">اوتاكو MOD</string>
    <string name="title_activity_main">اوتاكو MOD</string>
    <string name="package_name">com.otakumod.app</string>
    <string name="custom_url_scheme">com.otakumod.app</string>
</resources>
`;
    fs.writeFileSync(stringsXmlPath, initialStrings, 'utf8');
  }

  let content = fs.readFileSync(stringsXmlPath, 'utf8');

  if (!googleServicesHasWebClient && clientId) {
    content = upsertStringResource(content, 'default_web_client_id', clientId);
  } else if (googleServicesHasWebClient) {
    content = removeStringResource(content, 'default_web_client_id');
  }

  const fallbackKeys = ['google_app_id', 'google_api_key', 'gcm_defaultSenderId', 'project_id', 'google_storage_bucket'];
  if (hasGoogleServicesJson) {
    // Let com.google.gms.google-services generate these resources cleanly without merge collisions
    for (const key of fallbackKeys) {
      content = removeStringResource(content, key);
    }
  } else {
    // Ensure FirebaseAuth.getInstance() initializes cleanly even before google-services.json is added
    content = upsertStringResource(content, 'google_app_id', firebaseCfg.appId || '');
    content = upsertStringResource(content, 'google_api_key', firebaseCfg.apiKey || '');
    content = upsertStringResource(content, 'gcm_defaultSenderId', firebaseCfg.messagingSenderId || '');
    content = upsertStringResource(content, 'project_id', firebaseCfg.projectId || '');
    content = upsertStringResource(content, 'google_storage_bucket', firebaseCfg.storageBucket || '');
  }

  fs.writeFileSync(stringsXmlPath, content, 'utf8');
  console.log('✅ strings.xml تم تحديثه بـ Firebase & default_web_client_id بنجاح.');
}

function patchStylesXml() {
  if (fs.existsSync(stylesXmlPath)) {
    let content = fs.readFileSync(stylesXmlPath, 'utf8');
    // إزالة وسم API 28+ من styles.xml العام لمنع أخطاء التوافق على الأجهزة والإصدارات الأقدم، حيث يتم تفعيله بأمان برمجياً + عبر values-v28
    const cleaned = content.replace(
      /\s*<item name="android:windowLayoutInDisplayCutoutMode">.*?<\/item>/g,
      ''
    );

    const baseFullscreenItems = [
      '<item name="android:windowFullscreen">true</item>',
      '<item name="android:statusBarColor">@android:color/transparent</item>',
      '<item name="android:navigationBarColor">@android:color/transparent</item>',
      '<item name="android:windowDrawsSystemBarBackgrounds">true</item>',
    ];

    let updated = cleaned;
    if (updated.includes('name="AppTheme.NoActionBar"') && !updated.includes('android:windowDrawsSystemBarBackgrounds')) {
      updated = updated.replace(
        /(<style name="AppTheme\.NoActionBar"[^>]*>)/,
        `$1\n        ${baseFullscreenItems.join('\n        ')}`
      );
    }

    if (updated !== content) {
      fs.writeFileSync(stylesXmlPath, updated, 'utf8');
    }
  }

  // إنشاء values-v28/styles.xml لدعم نتوء الكاميرا في أندرويد 9+ دون كسر الأجهزة الأقدم
  const resValuesV28Dir = path.join(androidMainDir, 'res/values-v28');
  const stylesV28Path = path.join(resValuesV28Dir, 'styles.xml');
  fs.mkdirSync(resValuesV28Dir, { recursive: true });
  const stylesV28Xml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme.NoActionBar" parent="Theme.AppCompat.NoActionBar">
        <item name="windowActionBar">false</item>
        <item name="windowNoTitle">true</item>
        <item name="android:background">@null</item>
        <item name="android:windowFullscreen">true</item>
        <item name="android:windowLayoutInDisplayCutoutMode">shortEdges</item>
        <item name="android:statusBarColor">@android:color/transparent</item>
        <item name="android:navigationBarColor">@android:color/transparent</item>
        <item name="android:windowDrawsSystemBarBackgrounds">true</item>
    </style>
</resources>
`;
  fs.writeFileSync(stylesV28Path, stylesV28Xml, 'utf8');
  console.log('✅ styles.xml و values-v28/styles.xml جاهزان لملء الشاشة ونتوء الكاميرا بتوافق تام مع جميع الأجهزة.');
}

function findMainActivityJava(dir) {
  if (!fs.existsSync(dir)) return null;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findMainActivityJava(full);
      if (found) return found;
    } else if (entry.name === 'MainActivity.java') {
      return full;
    }
  }
  return null;
}

function patchMainActivityJava() {
  const javaDir = path.join(androidMainDir, 'java');
  const mainActivityPath = findMainActivityJava(javaDir);
  if (!mainActivityPath) {
    console.log('ℹ️ لم يتم العثور على MainActivity.java بعد (سيتم تخطي ترقيته).');
    return;
  }

  const current = fs.readFileSync(mainActivityPath, 'utf8');
  if (current.includes('MOD_NATIVE_BRIDGE_V6')) {
    console.log('ℹ️ MainActivity.java محدّث مسبقاً إلى MOD_NATIVE_BRIDGE_V6.');
    return;
  }

  const pkgMatch = current.match(/^package\s+([^;]+);/m);
  const packageName = pkgMatch?.[1]?.trim() || 'com.otakumod.app';

  const upgradedJava = `package ${packageName};

// MOD_NATIVE_BRIDGE_V6
import android.app.DownloadManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Rect;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.Settings;
import android.view.View;
import android.view.WindowManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.DisplayCutoutCompat;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private static final int REQ_NOTIF_PERMISSION = 9101;
    private static final int REQ_STORAGE_PERMISSION = 9102;
    private final ExecutorService notifExecutor = Executors.newSingleThreadExecutor();
    private volatile String pendingNotificationExtraJson = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        try {
            WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                WindowManager.LayoutParams lp = getWindow().getAttributes();
                lp.layoutInDisplayCutoutMode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                    ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                    : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
                getWindow().setAttributes(lp);
            }
        } catch (Throwable ignored) {}
        attachNativeBridgeAndCutoutListener();
        captureNotificationTapIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        captureNotificationTapIntent(intent);
    }

    @Override
    public void onResume() {
        super.onResume();
        try {
            View decorView = getWindow().getDecorView();
            if (decorView != null) {
                ViewCompat.requestApplyInsets(decorView);
            }
        } catch (Throwable ignored) {}
    }

    private void attachNativeBridgeAndCutoutListener() {
        try {
            if (getBridge() != null && getBridge().getWebView() != null) {
                WebView webView = getBridge().getWebView();
                webView.setFocusable(true);
                webView.setFocusableInTouchMode(true);
                try {
                    WebSettings settings = webView.getSettings();
                    if (settings != null) {
                        settings.setJavaScriptEnabled(true);
                        settings.setDomStorageEnabled(true);
                        settings.setDatabaseEnabled(true);
                    }
                } catch (Throwable ignored) {}
                webView.addJavascriptInterface(new AndroidNativeBridge(), "AndroidNativeBridge");
                webView.setDownloadListener(new DownloadListener() {
                    @Override
                    public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimetype, long contentLength) {
                        try {
                            if (url == null || url.trim().isEmpty()) return;
                            String trimmed = url.trim();
                            if (trimmed.startsWith("blob:") || trimmed.startsWith("data:")) return;
                            String guessedName = URLUtil.guessFileName(trimmed, contentDisposition, mimetype);
                            if (guessedName == null || guessedName.trim().isEmpty()) {
                                guessedName = "AnimeMOD-Episode.mp4";
                            }
                            final String finalName = guessedName;
                            final String finalMime = (mimetype != null && !mimetype.trim().isEmpty()) ? mimetype : "video/mp4";
                            runOnUiThread(() -> launchDownloadManagerInternal(trimmed, finalName, finalMime));
                        } catch (Throwable ignored) {}
                    }
                });
            }
        } catch (Throwable ignored) {}

        try {
            View decorView = getWindow().getDecorView();
            if (decorView != null) {
                ViewCompat.setOnApplyWindowInsetsListener(decorView, (v, insets) -> {
                    try {
                        Insets cutout = insets.getInsets(WindowInsetsCompat.Type.displayCutout());
                        Insets sysBars = insets.getInsets(WindowInsetsCompat.Type.systemBars());
                        float density = Math.max(1f, getResources().getDisplayMetrics().density);
                        int viewWidthPx = v.getWidth() > 0 ? v.getWidth() : getResources().getDisplayMetrics().widthPixels;
                        int screenWidthDp = Math.max(1, Math.round(viewWidthPx / density));

                        int topDp = Math.round(Math.max(cutout.top, sysBars.top) / density);
                        int bottomDp = Math.round(Math.max(cutout.bottom, sysBars.bottom) / density);
                        int leftDp = Math.round(Math.max(cutout.left, sysBars.left) / density);
                        int rightDp = Math.round(Math.max(cutout.right, sysBars.right) / density);
                        int cutoutTopDp = Math.round(cutout.top / density);

                        boolean cVisible = false;
                        int cLeftDp = 0;
                        int cTopDp = 0;
                        int cWidthDp = 0;
                        int cHeightDp = 0;
                        int cRadiusDp = 0;
                        String cShape = "none";
                        String cPos = "center";

                        DisplayCutoutCompat displayCutout = insets.getDisplayCutout();
                        if (displayCutout != null) {
                            List<Rect> rects = displayCutout.getBoundingRects();
                            Rect topRect = null;
                            int topLimitPx = Math.round(90 * density);
                            if (rects != null) {
                                for (Rect r : rects) {
                                    if (r != null && r.width() > 0 && r.height() > 0 && r.top <= topLimitPx && r.bottom > 0) {
                                        if (topRect == null || r.width() > topRect.width()) {
                                            topRect = r;
                                        }
                                    }
                                }
                            }
                            if (topRect != null) {
                                cVisible = true;
                                cLeftDp = Math.max(0, Math.round(topRect.left / density));
                                cTopDp = Math.max(0, Math.round(topRect.top / density));
                                cWidthDp = Math.max(12, Math.round(topRect.width() / density));
                                cHeightDp = Math.max(12, Math.round(topRect.height() / density));
                            } else if (cutoutTopDp > 0) {
                                cVisible = true;
                                cWidthDp = 24;
                                cHeightDp = Math.min(28, Math.max(18, cutoutTopDp - 6));
                                cLeftDp = Math.max(0, (screenWidthDp - cWidthDp) / 2);
                                cTopDp = Math.max(4, (cutoutTopDp - cHeightDp) / 2);
                            }

                            if (cVisible) {
                                double ratio = (double) cWidthDp / Math.max(1.0, (double) cHeightDp);
                                if (cTopDp <= 2 && cWidthDp > 125) {
                                    cShape = "notch";
                                    cRadiusDp = Math.min(18, Math.round(cHeightDp * 0.45f));
                                } else if (ratio >= 1.55) {
                                    cShape = "pill";
                                    cRadiusDp = Math.round(cHeightDp / 2.0f);
                                } else {
                                    cShape = "circle";
                                    cRadiusDp = Math.round(Math.min(cWidthDp, cHeightDp) / 2.0f);
                                }

                                double centerX = cLeftDp + (cWidthDp / 2.0);
                                double screenMid = screenWidthDp / 2.0;
                                double centerTolerance = Math.max(28.0, screenWidthDp * 0.12);
                                if (Math.abs(centerX - screenMid) <= centerTolerance) {
                                    cPos = "center";
                                } else if (centerX < screenMid) {
                                    cPos = "left";
                                } else {
                                    cPos = "right";
                                }
                            }
                        }

                        pushInsetsToWebView(
                            topDp, bottomDp, leftDp, rightDp, cutoutTopDp,
                            cVisible, cLeftDp, cTopDp, cWidthDp, cHeightDp, cRadiusDp, cShape, cPos
                        );
                    } catch (Throwable ignored) {}
                    return insets;
                });
                ViewCompat.requestApplyInsets(decorView);
            }
        } catch (Throwable ignored) {}
    }

    private void pushInsetsToWebView(
        int top, int bottom, int left, int right, int cutoutTop,
        boolean cVisible, int cLeft, int cTop, int cWidth, int cHeight, int cRadius, String cShape, String cPos
    ) {
        try {
            if (isFinishing() || isDestroyed()) return;
            if (getBridge() == null || getBridge().getWebView() == null) return;
            final WebView webView = getBridge().getWebView();
            final String safeShape = cShape != null ? cShape : "none";
            final String safePos = cPos != null ? cPos : "center";
            final String js = "(function(){try{" +
                "window.__ANDROID_INSETS__={" +
                  "top:" + top + ",bottom:" + bottom + ",left:" + left + ",right:" + right + ",cutoutTop:" + cutoutTop + "," +
                  "cutout:{visible:" + cVisible + ",left:" + cLeft + ",top:" + cTop + ",width:" + cWidth + ",height:" + cHeight + ",radius:" + cRadius + ",shape:'" + safeShape + "',position:'" + safePos + "'}" +
                "};" +
                "var r=document.documentElement.style;" +
                "r.setProperty('--safe-top','" + top + "px');" +
                "r.setProperty('--safe-bottom','" + bottom + "px');" +
                "r.setProperty('--safe-left','" + left + "px');" +
                "r.setProperty('--safe-right','" + right + "px');" +
                "r.setProperty('--cutout-left','" + cLeft + "px');" +
                "r.setProperty('--cutout-top','" + cTop + "px');" +
                "r.setProperty('--cutout-width','" + cWidth + "px');" +
                "r.setProperty('--cutout-height','" + cHeight + "px');" +
                "r.setProperty('--cutout-radius','" + cRadius + "px');" +
                "window.dispatchEvent(new Event('android-insets-updated'));" +
                "}catch(e){}})();";
            webView.post(() -> {
                try {
                    if (!isFinishing() && !isDestroyed()) {
                        webView.evaluateJavascript(js, null);
                    }
                } catch (Throwable ignored) {}
            });
        } catch (Throwable ignored) {}
    }

    private boolean safeStartIntent(Intent intent) {
        try {
            if (intent == null || isFinishing() || isDestroyed()) return false;
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
            return true;
        } catch (Throwable ignored) {
            return false;
        }
    }

    private boolean isPackageInstalled(String pkgName) {
        try {
            getPackageManager().getPackageInfo(pkgName, 0);
            return true;
        } catch (Throwable ignored) {
            return false;
        }
    }

    private boolean isAllowedHttpUri(String rawUrl) {
        if (rawUrl == null) return false;
        try {
            Uri uri = Uri.parse(rawUrl.trim());
            String scheme = uri.getScheme();
            return scheme != null && ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme));
        } catch (Throwable ignored) {
            return false;
        }
    }

    private boolean isAllowedExternalScheme(String rawUrl) {
        if (rawUrl == null) return false;
        try {
            Uri uri = Uri.parse(rawUrl.trim());
            String scheme = uri.getScheme();
            if (scheme == null) return false;
            String s = scheme.toLowerCase();
            return "http".equals(s) || "https".equals(s) || "mailto".equals(s) || "tg".equals(s);
        } catch (Throwable ignored) {
            return false;
        }
    }

    private boolean openUriInExternalBrowser(String url) {
        try {
            if (!isAllowedHttpUri(url)) return false;
            Uri uri = Uri.parse(url.trim());
            Intent baseIntent = new Intent(Intent.ACTION_VIEW, uri);
            baseIntent.addCategory(Intent.CATEGORY_BROWSABLE);
            baseIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);

            PackageManager pm = getPackageManager();
            List<ResolveInfo> resolved = pm.queryIntentActivities(baseIntent, PackageManager.MATCH_DEFAULT_ONLY);
            String ownPkg = getPackageName();
            if (resolved != null && !resolved.isEmpty()) {
                for (ResolveInfo info : resolved) {
                    if (info.activityInfo != null && !ownPkg.equals(info.activityInfo.packageName)) {
                        Intent targetIntent = new Intent(Intent.ACTION_VIEW, uri);
                        targetIntent.addCategory(Intent.CATEGORY_BROWSABLE);
                        targetIntent.setPackage(info.activityInfo.packageName);
                        targetIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        if (safeStartIntent(targetIntent)) return true;
                    }
                }
            }
            Intent chooser = Intent.createChooser(baseIntent, "فتح الرابط بواسطة");
            return safeStartIntent(chooser);
        } catch (Throwable ignored) {
            return false;
        }
    }

    private boolean launchExternalPlayerInternal(String url, String title, String mimeType) {
        try {
            if (!isAllowedHttpUri(url)) return false;
            String safeUrl = url.trim();
            String safeMime = (mimeType != null && !mimeType.trim().isEmpty()) ? mimeType.trim() : "video/*";
            String safeTitle = (title != null && !title.trim().isEmpty()) ? title.trim() : "Anime MOD Video";

            Uri uri = Uri.parse(safeUrl);
            Intent videoIntent = new Intent(Intent.ACTION_VIEW);
            videoIntent.setDataAndType(uri, safeMime);
            videoIntent.putExtra("title", safeTitle);
            videoIntent.putExtra("Title", safeTitle);
            videoIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);

            PackageManager pm = getPackageManager();
            List<ResolveInfo> videoHandlers = pm.queryIntentActivities(videoIntent, PackageManager.MATCH_DEFAULT_ONLY);
            String ownPkg = getPackageName();
            boolean hasExternalHandler = false;
            if (videoHandlers != null) {
                for (ResolveInfo info : videoHandlers) {
                    if (info.activityInfo != null && !ownPkg.equals(info.activityInfo.packageName)) {
                        hasExternalHandler = true;
                        break;
                    }
                }
            }

            if (hasExternalHandler) {
                Intent chooser = Intent.createChooser(videoIntent, "اختر مشغل الفيديو");
                if (safeStartIntent(chooser)) return true;
            }

            // Fallback: generic video/* MIME if specific MIME (e.g. HLS) didn't match
            if (!"video/*".equals(safeMime)) {
                Intent genericVideoIntent = new Intent(Intent.ACTION_VIEW);
                genericVideoIntent.setDataAndType(uri, "video/*");
                genericVideoIntent.putExtra("title", safeTitle);
                genericVideoIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                List<ResolveInfo> genericHandlers = pm.queryIntentActivities(genericVideoIntent, PackageManager.MATCH_DEFAULT_ONLY);
                if (genericHandlers != null && !genericHandlers.isEmpty()) {
                    Intent chooser = Intent.createChooser(genericVideoIntent, "اختر مشغل الفيديو");
                    if (safeStartIntent(chooser)) return true;
                }
            }

            return openUriInExternalBrowser(safeUrl);
        } catch (Throwable ignored) {
            return false;
        }
    }

    private boolean enqueueSystemDownloadInternal(String url, String filename, String mimeType) {
        try {
            if (!isAllowedHttpUri(url)) return false;
            String safeName = (filename != null && !filename.trim().isEmpty()) ? filename.trim() : "AnimeMOD-Episode.mp4";
            safeName = safeName.replaceAll("[^a-zA-Z0-9._\\\\u0600-\\\\u06FF -]", "_");
            if (!safeName.contains(".")) safeName += ".mp4";

            DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
            if (dm == null) return false;

            DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url.trim()));
            req.setTitle(safeName);
            req.setDescription("جاري التحميل عبر اوتاكو MOD");
            if (mimeType != null && !mimeType.trim().isEmpty()) {
                req.setMimeType(mimeType.trim());
            }
            req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, safeName);
            req.allowScanningByMediaScanner();
            dm.enqueue(req);
            return true;
        } catch (Throwable ignored) {
            return false;
        }
    }

    private boolean launchDownloadManagerInternal(String url, String filename, String mimeType) {
        try {
            if (!isAllowedHttpUri(url)) return false;
            String safeUrl = url.trim();
            String safeName = (filename != null && !filename.trim().isEmpty()) ? filename.trim() : "AnimeMOD-Episode.mp4";
            String safeMime = (mimeType != null && !mimeType.trim().isEmpty()) ? mimeType.trim() : "video/mp4";
            Uri uri = Uri.parse(safeUrl);

            String[] knownDownloaders = new String[] {
                "com.dv.adm",
                "com.dv.adm.pay",
                "idm.internet.download.manager",
                "idm.internet.download.manager.plus",
                "idm.internet.download.manager.adm.lite",
                "org.freedownloadmanager.fdm"
            };

            List<Intent> downloaderIntents = new ArrayList<>();
            for (String pkg : knownDownloaders) {
                if (isPackageInstalled(pkg)) {
                    Intent dlIntent = new Intent(Intent.ACTION_VIEW);
                    dlIntent.setDataAndType(uri, safeMime);
                    dlIntent.setPackage(pkg);
                    dlIntent.putExtra("title", safeName);
                    dlIntent.putExtra("filename", safeName);
                    dlIntent.putExtra("android.intent.extra.TITLE", safeName);
                    dlIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    if (dlIntent.resolveActivity(getPackageManager()) != null) {
                        downloaderIntents.add(dlIntent);
                    } else {
                        Intent viewOnly = new Intent(Intent.ACTION_VIEW, uri);
                        viewOnly.setPackage(pkg);
                        viewOnly.putExtra("title", safeName);
                        viewOnly.putExtra("filename", safeName);
                        viewOnly.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        if (viewOnly.resolveActivity(getPackageManager()) != null) {
                            downloaderIntents.add(viewOnly);
                        }
                    }
                }
            }

            if (downloaderIntents.size() == 1) {
                if (safeStartIntent(downloaderIntents.get(0))) return true;
            } else if (downloaderIntents.size() > 1) {
                Intent primary = downloaderIntents.remove(0);
                Intent chooser = Intent.createChooser(primary, "اختر مدير التنزيلات");
                chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, downloaderIntents.toArray(new Intent[0]));
                if (safeStartIntent(chooser)) return true;
            }

            // Fallback to Android system DownloadManager notification queue
            if (enqueueSystemDownloadInternal(safeUrl, safeName, safeMime)) {
                return true;
            }

            // Last fallback: external browser
            return openUriInExternalBrowser(safeUrl);
        } catch (Throwable ignored) {
            return false;
        }
    }

    public class AndroidNativeBridge {
        @JavascriptInterface
        public boolean openExternalPlayer(String url, String title, String mimeType) {
            final boolean[] ok = new boolean[] { false };
            try {
                if (isAllowedHttpUri(url)) {
                    ok[0] = true;
                    runOnUiThread(() -> launchExternalPlayerInternal(url, title, mimeType));
                }
            } catch (Throwable ignored) {}
            return ok[0];
        }

        @JavascriptInterface
        public boolean openDownloadManager(String url, String filename, String mimeType) {
            final boolean[] ok = new boolean[] { false };
            try {
                if (isAllowedHttpUri(url)) {
                    ok[0] = true;
                    runOnUiThread(() -> launchDownloadManagerInternal(url, filename, mimeType));
                }
            } catch (Throwable ignored) {}
            return ok[0];
        }

        @JavascriptInterface
        public boolean enqueueSystemDownload(String url, String filename, String mimeType) {
            return isAllowedHttpUri(url) && enqueueSystemDownloadInternal(url, filename, mimeType);
        }

        @JavascriptInterface
        public boolean openExternalUrl(String rawUrl) {
            try {
                if (rawUrl == null || rawUrl.trim().isEmpty()) return false;
                final String trimmed = rawUrl.trim();
                final String lower = trimmed.toLowerCase();
                if (!isAllowedExternalScheme(trimmed) && !lower.startsWith("intent:")) {
                    return false;
                }
                runOnUiThread(() -> {
                    try {
                        if (lower.startsWith("intent:")) {
                            Intent parsed = Intent.parseUri(trimmed, Intent.URI_INTENT_SCHEME);
                            if (parsed != null) {
                                parsed.addCategory(Intent.CATEGORY_BROWSABLE);
                                parsed.setComponent(null);
                                parsed.setSelector(null);
                                parsed.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                                Uri dataUri = parsed.getData();
                                if (dataUri != null && isAllowedExternalScheme(dataUri.toString())
                                    && parsed.resolveActivity(getPackageManager()) != null
                                    && safeStartIntent(parsed)) {
                                    return;
                                }
                                String fallbackUrl = parsed.getStringExtra("browser_fallback_url");
                                if (isAllowedHttpUri(fallbackUrl)) {
                                    openUriInExternalBrowser(fallbackUrl);
                                    return;
                                }
                            }
                            return;
                        }
                        if (isAllowedHttpUri(trimmed)) {
                            openUriInExternalBrowser(trimmed);
                            return;
                        }
                        if (isAllowedExternalScheme(trimmed)) {
                            Intent generic = new Intent(Intent.ACTION_VIEW, Uri.parse(trimmed));
                            generic.addCategory(Intent.CATEGORY_BROWSABLE);
                            safeStartIntent(generic);
                        }
                    } catch (Throwable ignored) {}
                });
                return true;
            } catch (Throwable ignored) {
                return false;
            }
        }

        @JavascriptInterface
        public void openAppSettings() {
            runOnUiThread(() -> {
                try {
                    Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                    intent.setData(Uri.fromParts("package", getPackageName(), null));
                    safeStartIntent(intent);
                } catch (Throwable ignored) {}
            });
        }

        @JavascriptInterface
        public void openNotificationSettings() {
            runOnUiThread(() -> {
                try {
                    Intent intent;
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                        intent.putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
                    } else {
                        intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                        intent.setData(Uri.fromParts("package", getPackageName(), null));
                    }
                    if (intent.resolveActivity(getPackageManager()) != null) {
                        safeStartIntent(intent);
                    } else {
                        openAppSettings();
                    }
                } catch (Throwable e) {
                    openAppSettings();
                }
            });
        }

        @JavascriptInterface
        public void openStorageSettings() {
            openAppSettings();
        }

        @JavascriptInterface
        public void requestNotificationPermission() {
            runOnUiThread(() -> {
                try {
                    if (Build.VERSION.SDK_INT >= 33) {
                        String perm = "android.permission.POST_NOTIFICATIONS";
                        if (ContextCompat.checkSelfPermission(MainActivity.this, perm) != PackageManager.PERMISSION_GRANTED) {
                            ActivityCompat.requestPermissions(MainActivity.this, new String[]{perm}, REQ_NOTIF_PERMISSION);
                        }
                    }
                } catch (Throwable ignored) {}
            });
        }

        @JavascriptInterface
        public void requestStoragePermissions() {
            runOnUiThread(() -> {
                try {
                    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
                        ActivityCompat.requestPermissions(
                            MainActivity.this,
                            new String[]{
                                "android.permission.READ_EXTERNAL_STORAGE",
                                "android.permission.WRITE_EXTERNAL_STORAGE"
                            },
                            REQ_STORAGE_PERMISSION
                        );
                    }
                } catch (Throwable ignored) {}
            });
        }

        @JavascriptInterface
        public String getPermissionsSnapshot() {
            String notif = "granted";
            String storage = "granted";
            try {
                if (Build.VERSION.SDK_INT >= 33) {
                    notif = ContextCompat.checkSelfPermission(MainActivity.this, "android.permission.POST_NOTIFICATIONS") == PackageManager.PERMISSION_GRANTED
                        ? "granted"
                        : "denied";
                }

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    storage = "granted";
                } else {
                    boolean hasRead = ContextCompat.checkSelfPermission(MainActivity.this, "android.permission.READ_EXTERNAL_STORAGE") == PackageManager.PERMISSION_GRANTED;
                    storage = hasRead ? "granted" : "denied";
                }
            } catch (Throwable ignored) {}

            return "{\\"notifications\\":\\"" + notif + "\\",\\"storage\\":\\"" + storage + "\\"}";
        }

        @JavascriptInterface
        public boolean showRichNotification(String payloadJson) {
            try {
                if (payloadJson == null || payloadJson.trim().isEmpty()) return false;
                if (Build.VERSION.SDK_INT >= 33 &&
                    ContextCompat.checkSelfPermission(MainActivity.this, "android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) {
                    return false;
                }
                final JSONObject obj = new JSONObject(payloadJson);
                final int notifId = obj.optInt("id", (int) (System.currentTimeMillis() & 0x7fffffff));
                final String title = obj.optString("title", "اوتاكو MOD ⚡");
                final String body = obj.optString("body", "");
                final String channelId = obj.optString("channelId", "animemod_alerts");
                final String imageUrl = obj.optString("imageUrl", "").trim();
                final String extraJson = (obj.has("extra") && !obj.isNull("extra"))
                    ? String.valueOf(obj.get("extra"))
                    : "";

                notifExecutor.execute(() -> showRichNotificationInternal(notifId, title, body, channelId, imageUrl, extraJson));
                return true;
            } catch (Throwable ignored) {
                return false;
            }
        }

        @JavascriptInterface
        public String consumePendingNotificationTap() {
            String val = pendingNotificationExtraJson;
            pendingNotificationExtraJson = null;
            return val != null ? val : "";
        }
    }

    private void captureNotificationTapIntent(Intent intent) {
        try {
            if (intent == null) return;
            String extraJson = intent.getStringExtra("otakuNotificationExtra");
            if (extraJson == null || extraJson.trim().isEmpty()) return;
            intent.removeExtra("otakuNotificationExtra");
            pendingNotificationExtraJson = extraJson;

            if (getBridge() != null && getBridge().getWebView() != null) {
                final WebView webView = getBridge().getWebView();
                final String js = "(function(){try{window.dispatchEvent(new CustomEvent('otaku-native-notification-tap',{detail:JSON.parse(" +
                    JSONObject.quote(extraJson) +
                    ")}));}catch(e){}})();";
                webView.post(() -> {
                    try {
                        if (!isFinishing() && !isDestroyed()) {
                            webView.evaluateJavascript(js, null);
                        }
                    } catch (Throwable ignored) {}
                });
            }
        } catch (Throwable ignored) {}
    }

    private void ensureChannelExistsNative(String channelId) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        try {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            if (nm.getNotificationChannel(channelId) != null) return;
            String label = "تنبيهات اوتاكو MOD";
            if ("animemod_episodes".equals(channelId)) label = "الحلقات والفصول الجديدة";
            else if ("animemod_social".equals(channelId)) label = "الردود والتفاعلات";
            else if ("animemod_system".equals(channelId)) label = "إعلانات النظام والبطولات";
            else if ("animemod_downloads".equals(channelId)) label = "التنزيلات المكتملة";
            NotificationChannel ch = new NotificationChannel(channelId, label, NotificationManager.IMPORTANCE_HIGH);
            ch.enableVibration(!"animemod_downloads".equals(channelId));
            nm.createNotificationChannel(ch);
        } catch (Throwable ignored) {}
    }

    private Bitmap downloadBitmapBounded(String rawUrl) {
        if (!isAllowedHttpUri(rawUrl)) return null;
        HttpURLConnection conn = null;
        try {
            String currentUrl = rawUrl.trim();
            for (int hop = 0; hop < 4; hop++) {
                URL url = new URL(currentUrl);
                conn = (HttpURLConnection) url.openConnection();
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(3500);
                conn.setReadTimeout(4500);
                conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Android) OtakuMOD/1.0");
                conn.setRequestProperty("Accept", "image/webp,image/png,image/jpeg,image/*,*/*;q=0.8");
                int code = conn.getResponseCode();
                if (code >= 300 && code < 400) {
                    String loc = conn.getHeaderField("Location");
                    conn.disconnect();
                    conn = null;
                    if (loc == null || loc.trim().isEmpty()) return null;
                    URL resolved = new URL(url, loc.trim());
                    String next = resolved.toString();
                    if (!isAllowedHttpUri(next)) return null;
                    currentUrl = next;
                    continue;
                }
                if (code < 200 || code >= 300) return null;

                InputStream in = conn.getInputStream();
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buf = new byte[8192];
                int total = 0;
                int n;
                while ((n = in.read(buf)) != -1) {
                    total += n;
                    if (total > 2621440) {
                        return null;
                    }
                    out.write(buf, 0, n);
                }
                byte[] bytes = out.toByteArray();
                if (bytes.length == 0) return null;

                BitmapFactory.Options bounds = new BitmapFactory.Options();
                bounds.inJustDecodeBounds = true;
                BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
                int sample = 1;
                int maxDim = Math.max(bounds.outWidth, bounds.outHeight);
                while (maxDim / sample > 1024) {
                    sample *= 2;
                }
                BitmapFactory.Options decodeOpts = new BitmapFactory.Options();
                decodeOpts.inSampleSize = Math.max(1, sample);
                return BitmapFactory.decodeByteArray(bytes, 0, bytes.length, decodeOpts);
            }
        } catch (Throwable ignored) {
        } finally {
            if (conn != null) {
                try { conn.disconnect(); } catch (Throwable ignored) {}
            }
        }
        return null;
    }

    private void showRichNotificationInternal(
        int notifId,
        String title,
        String body,
        String channelId,
        String imageUrl,
        String extraJson
    ) {
        try {
            ensureChannelExistsNative(channelId);
            int smallIconRes = getResources().getIdentifier("ic_stat_otakumod", "drawable", getPackageName());
            if (smallIconRes == 0) smallIconRes = getApplicationInfo().icon;

            int largeIconRes = getResources().getIdentifier("ic_notification_large", "drawable", getPackageName());
            Bitmap appLargeBitmap = null;
            if (largeIconRes != 0) {
                try { appLargeBitmap = BitmapFactory.decodeResource(getResources(), largeIconRes); } catch (Throwable ignored) {}
            }
            if (appLargeBitmap == null) {
                try { appLargeBitmap = BitmapFactory.decodeResource(getResources(), getApplicationInfo().icon); } catch (Throwable ignored) {}
            }

            Bitmap posterBitmap = (imageUrl != null && !imageUrl.isEmpty()) ? downloadBitmapBounded(imageUrl) : null;

            NotificationCompat.Builder builder = new NotificationCompat.Builder(MainActivity.this, channelId)
                .setSmallIcon(smallIconRes)
                .setColor(0xFFFF1744)
                .setContentTitle(title)
                .setContentText(body)
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC);

            if (posterBitmap != null) {
                builder.setLargeIcon(posterBitmap);
                NotificationCompat.BigPictureStyle style = new NotificationCompat.BigPictureStyle()
                    .bigPicture(posterBitmap)
                    .bigLargeIcon((Bitmap) appLargeBitmap);
                if (title != null && !title.isEmpty()) style.setBigContentTitle(title);
                if (body != null && !body.isEmpty()) style.setSummaryText(body);
                builder.setStyle(style);
            } else {
                if (appLargeBitmap != null) builder.setLargeIcon(appLargeBitmap);
                if (body != null && body.length() > 40) {
                    builder.setStyle(new NotificationCompat.BigTextStyle().bigText(body));
                }
            }

            Intent tapIntent = new Intent(MainActivity.this, MainActivity.class);
            tapIntent.setAction(Intent.ACTION_MAIN);
            tapIntent.addCategory(Intent.CATEGORY_LAUNCHER);
            tapIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            if (extraJson != null && !extraJson.isEmpty()) {
                tapIntent.putExtra("otakuNotificationExtra", extraJson);
            }
            int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                piFlags |= PendingIntent.FLAG_IMMUTABLE;
            }
            PendingIntent contentIntent = PendingIntent.getActivity(MainActivity.this, notifId, tapIntent, piFlags);
            builder.setContentIntent(contentIntent);

            NotificationManagerCompat.from(MainActivity.this).notify(notifId, builder.build());
        } catch (Throwable ignored) {}
    }
}
`;

  fs.writeFileSync(mainActivityPath, upgradedJava, 'utf8');
  console.log('✅ MainActivity.java تم ترقيته إلى MOD_NATIVE_BRIDGE_V6 (دعم كامل لصور الإشعارات الكبيرة والأيقونات).');
}

function findMatchingBraceEnd(source, openBraceIndex) {
  let depth = 0;
  let inSingleQuote = false;
  let inDoubleQuote = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = openBraceIndex; i < source.length; i++) {
    const ch = source[i];
    const next = source[i + 1];

    if (inLineComment) {
      if (ch === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i++;
      }
      continue;
    }
    if (inSingleQuote) {
      if (ch === '\\') {
        i++;
      } else if (ch === "'") {
        inSingleQuote = false;
      }
      continue;
    }
    if (inDoubleQuote) {
      if (ch === '\\') {
        i++;
      } else if (ch === '"') {
        inDoubleQuote = false;
      }
      continue;
    }

    if (ch === '/' && next === '/') {
      inLineComment = true;
      i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i++;
      continue;
    }
    if (ch === "'") {
      inSingleQuote = true;
      continue;
    }
    if (ch === '"') {
      inDoubleQuote = true;
      continue;
    }

    if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function findGroovyBlockRange(source, blockName, searchFrom = 0) {
  const regex = new RegExp(`(^|\\n)[ \\t]*(?:\\/\\/[^\\n]*\\n[ \\t]*)*${blockName}\\s*\\{`, 'g');
  regex.lastIndex = searchFrom;
  const match = regex.exec(source);
  if (!match) return null;

  const openBraceIndex = source.indexOf('{', match.index);
  if (openBraceIndex === -1) return null;

  const closeBraceIndex = findMatchingBraceEnd(source, openBraceIndex);
  if (closeBraceIndex === -1) return null;

  const blockStart = match[1] === '\n' ? match.index + 1 : match.index;
  return {
    start: blockStart,
    openBraceIndex,
    closeBraceIndex,
    end: closeBraceIndex + 1,
  };
}

function patchBuildGradle() {
  if (!fs.existsSync(appBuildGradlePath)) return;
  let content = fs.readFileSync(appBuildGradlePath, 'utf8');

  let pkgVersion = '1.0.0';
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
    if (pkg?.version) pkgVersion = String(pkg.version).trim();
  } catch {}

  const targetVersionName = (process.env.ANDROID_VERSION_NAME || pkgVersion || '1.0.0').trim();
  const targetVersionCodeRaw = (process.env.ANDROID_VERSION_CODE || '').trim();
  const targetVersionCode = /^\d+$/.test(targetVersionCodeRaw) ? Number(targetVersionCodeRaw) : null;

  content = content.replace(/versionName\s+"[^"]*"/, `versionName "${targetVersionName}"`);
  if (targetVersionCode && targetVersionCode > 0) {
    content = content.replace(/versionCode\s+\d+/, `versionCode ${targetVersionCode}`);
  }

  const signingConfigsBlock = `    // ZORYX_RELEASE_SIGNING_CONFIG
    signingConfigs {
        release {
            def keystorePropsFile = rootProject.file("keystore.properties")
            def envStoreFile = System.getenv("ANDROID_KEYSTORE_PATH")
            if (keystorePropsFile.exists()) {
                def props = new Properties()
                keystorePropsFile.withInputStream { props.load(it) }
                def resolvedStoreFile = file(props["storeFile"])
                if (!resolvedStoreFile.exists()) {
                    resolvedStoreFile = rootProject.file(props["storeFile"])
                }
                storeFile resolvedStoreFile
                storePassword props["storePassword"]
                keyAlias props["keyAlias"]
                keyPassword props["keyPassword"]
                if (props["storeType"]) {
                    storeType props["storeType"]
                }
            } else if (envStoreFile != null && file(envStoreFile).exists()) {
                storeFile file(envStoreFile)
                storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias System.getenv("ANDROID_KEY_ALIAS") ?: "otakumod-release"
                keyPassword System.getenv("ANDROID_KEY_PASSWORD") ?: System.getenv("ANDROID_KEYSTORE_PASSWORD")
            }
        }
    }`;

  const buildTypesBlock = `    buildTypes {
        // ZORYX_RELEASE_BUILD_TYPE
        release {
            if (signingConfigs.release.storeFile != null && signingConfigs.release.storeFile.exists()) {
                signingConfig signingConfigs.release
            }
            minifyEnabled true
            shrinkResources true
            proguardFiles getDefaultProguardFile('proguard-android-optimize.txt'), 'proguard-rules.pro'
        }
    }`;

  // 1. Remove any existing signingConfigs block (including corrupted ones where minifyEnabled leaked inside)
  const existingSigning = findGroovyBlockRange(content, 'signingConfigs');
  if (existingSigning) {
    content = `${content.slice(0, existingSigning.start)}${content.slice(existingSigning.end)}`.replace(/\n{3,}/g, '\n\n');
  }

  // 2. Replace buildTypes block cleanly (or append inside android { ... } if previously eaten by regex bug)
  const existingBuildTypes = findGroovyBlockRange(content, 'buildTypes');
  if (existingBuildTypes) {
    content = `${content.slice(0, existingBuildTypes.start)}${signingConfigsBlock}\n${buildTypesBlock}${content.slice(existingBuildTypes.end)}`;
  } else {
    const androidBlock = findGroovyBlockRange(content, 'android');
    if (androidBlock) {
      content = `${content.slice(0, androidBlock.closeBraceIndex)}\n${signingConfigsBlock}\n${buildTypesBlock}\n${content.slice(androidBlock.closeBraceIndex)}`;
    }
  }

  fs.writeFileSync(appBuildGradlePath, content, 'utf8');
  console.log(`✅ android/app/build.gradle تم تهيئته للتوقيع الرسمي والتحسين النهائي (v${targetVersionName}).`);
}

function patchProguardRules() {
  if (!fs.existsSync(proguardRulesPath)) return;
  let content = fs.readFileSync(proguardRulesPath, 'utf8');
  if (content.includes('ZORYX_PROGUARD_RULES_V1')) return;

  const extraRules = `
# ZORYX_PROGUARD_RULES_V1
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod
-keep class com.otakumod.app.** { *; }
-keepclassmembers class com.otakumod.app.MainActivity$AndroidNativeBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class com.getcapacitor.** { *; }
-keep class io.capawesome.** { *; }
-keep class com.google.firebase.** { *; }
-keep class com.google.android.gms.** { *; }
-dontwarn com.google.errorprone.annotations.**
-dontwarn javax.annotation.**
`;
  fs.writeFileSync(proguardRulesPath, `${content.trimEnd()}\n${extraRules}`, 'utf8');
  console.log('✅ proguard-rules.pro تم تحديثه بقواعد الحفاظ على الجسر الأصلي والمصادقة.');
}

function readJdkMajorVersion(jdkHome) {
  if (!jdkHome || !fs.existsSync(jdkHome)) return null;
  const javaBin = path.join(jdkHome, 'bin', process.platform === 'win32' ? 'java.exe' : 'java');
  if (!fs.existsSync(javaBin)) return null;
  const releaseFile = path.join(jdkHome, 'release');
  if (!fs.existsSync(releaseFile)) return null;
  try {
    const raw = fs.readFileSync(releaseFile, 'utf8');
    const m = raw.match(/JAVA_VERSION="(\d+)(?:\.(\d+))?/);
    if (!m) return null;
    const major = Number(m[1]);
    return Number.isFinite(major) ? major : null;
  } catch {
    return null;
  }
}

function findCompatibleGradleJdk() {
  const candidates = [];
  const pushDir = (dir) => {
    if (dir && typeof dir === 'string') candidates.push(dir.trim());
  };
  const pushChildren = (parentDir) => {
    if (!parentDir || !fs.existsSync(parentDir)) return;
    try {
      for (const entry of fs.readdirSync(parentDir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const full = path.join(parentDir, entry.name);
        pushDir(full);
        pushDir(path.join(full, 'Contents', 'Home'));
        pushDir(path.join(full, 'jbr'));
        pushDir(path.join(full, 'jbr', 'Contents', 'Home'));
      }
    } catch {}
  };

  pushDir(process.env.JAVA_HOME);
  pushDir(process.env.JDK_HOME);

  const homeDir = process.env.USERPROFILE || process.env.HOME || '';
  if (homeDir) {
    pushChildren(path.join(homeDir, '.jdks'));
    pushChildren(path.join(homeDir, '.gradle', 'jdks'));
  }

  if (process.platform === 'win32') {
    const pf = process.env.ProgramFiles || 'C:\\Program Files';
    const localAppData = process.env.LOCALAPPDATA || '';
    pushChildren(path.join(pf, 'Java'));
    pushChildren(path.join(pf, 'Eclipse Adoptium'));
    pushChildren(path.join(pf, 'Temurin'));
    pushChildren(path.join(pf, 'Microsoft'));
    pushChildren(path.join(pf, 'Zulu'));
    pushChildren(path.join(pf, 'Amazon Corretto'));
    pushChildren(path.join(pf, 'JetBrains'));
    pushDir(path.join(pf, 'Android', 'Android Studio', 'jbr'));
    if (localAppData) {
      pushChildren(path.join(localAppData, 'Programs'));
      pushChildren(path.join(localAppData, 'JetBrains', 'Toolbox', 'apps'));
    }
  } else if (process.platform === 'darwin') {
    pushChildren('/Library/Java/JavaVirtualMachines');
    if (homeDir) pushChildren(path.join(homeDir, 'Library', 'Java', 'JavaVirtualMachines'));
    pushDir('/Applications/Android Studio.app/Contents/jbr/Contents/Home');
  } else {
    pushChildren('/usr/lib/jvm');
    pushDir('/opt/android-studio/jbr');
  }

  // Gradle 8.14.3 supports JDK 17..24; Capacitor 8 + AGP 8.13 target JDK 21 (prefer 21, then 22..24, then 17..20)
  const priority = [21, 22, 23, 24, 17, 18, 19, 20];
  let best = null;
  let bestRank = 999;

  for (const dir of candidates) {
    const major = readJdkMajorVersion(dir);
    if (major === null || major < 17 || major > 24) continue;
    const rank = priority.indexOf(major);
    if (rank !== -1 && rank < bestRank) {
      best = { dir, major };
      bestRank = rank;
      if (rank === 0) break;
    }
  }
  return best;
}

function patchGradleProperties() {
  if (!fs.existsSync(gradlePropertiesPath)) return;
  let content = fs.readFileSync(gradlePropertiesPath, 'utf8');
  if (/^org\.gradle\.jvmargs=/m.test(content)) {
    content = content.replace(/^org\.gradle\.jvmargs=.*$/m, 'org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8');
  } else {
    content += '\norg.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8\n';
  }

  const compatibleJdk = findCompatibleGradleJdk();
  if (compatibleJdk) {
    const normalizedJdkPath = compatibleJdk.dir.replace(/\\/g, '/');
    if (/^org\.gradle\.java\.home=/m.test(content)) {
      content = content.replace(/^org\.gradle\.java\.home=.*$/m, `org.gradle.java.home=${normalizedJdkPath}`);
    } else {
      content += `org.gradle.java.home=${normalizedJdkPath}\n`;
    }

    // Wire Gradle local java.home & Android Studio .idea/gradle.xml if present so JBR 25.0.2 isn't picked
    const dotGradleDir = path.join(androidDir, '.gradle');
    fs.mkdirSync(dotGradleDir, { recursive: true });
    fs.writeFileSync(
      path.join(dotGradleDir, 'config.properties'),
      `java.home=${normalizedJdkPath}\n`,
      'utf8'
    );

    const ideaGradleXml = path.join(androidDir, '.idea', 'gradle.xml');
    if (fs.existsSync(ideaGradleXml)) {
      let xml = fs.readFileSync(ideaGradleXml, 'utf8');
      if (xml.includes('name="gradleJvm"')) {
        xml = xml.replace(
          /<option name="gradleJvm" value="[^"]*"\s*\/>/,
          '<option name="gradleJvm" value="#GRADLE_LOCAL_JAVA_HOME" />'
        );
      } else if (xml.includes('<GradleProjectSettings>')) {
        xml = xml.replace(
          '<GradleProjectSettings>',
          '<GradleProjectSettings>\n        <option name="gradleJvm" value="#GRADLE_LOCAL_JAVA_HOME" />'
        );
      }
      fs.writeFileSync(ideaGradleXml, xml, 'utf8');
    }
    console.log(`✅ تم ضبط Gradle JVM على JDK ${compatibleJdk.major} المتوافق (${normalizedJdkPath}).`);
  } else {
    if (/^org\.gradle\.java\.home=/m.test(content)) {
      const existingMatch = content.match(/^org\.gradle\.java\.home=(.+)$/m);
      const existingMajor = existingMatch ? readJdkMajorVersion(existingMatch[1].trim()) : null;
      if (existingMajor !== null && existingMajor >= 25) {
        content = content.replace(/^org\.gradle\.java\.home=.*\r?\n?/m, '');
      }
    }
    console.log('⚠️ لم يتم العثور على JDK 21 (أو 17-24) مثبّت محلياً؛ في Android Studio اختر Gradle JDK 21 من Settings > Build Tools > Gradle.');
  }

  fs.writeFileSync(gradlePropertiesPath, content, 'utf8');
}

function patchAppIcons() {
  const sourceIcon = path.join(rootDir, 'public/app_icon.png');
  if (!fs.existsSync(sourceIcon)) return;

  const densities = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'];
  for (const density of densities) {
    const dir = path.join(androidMainDir, `res/mipmap-${density}`);
    if (fs.existsSync(dir)) {
      fs.copyFileSync(sourceIcon, path.join(dir, 'ic_launcher.png'));
      fs.copyFileSync(sourceIcon, path.join(dir, 'ic_launcher_round.png'));
      fs.copyFileSync(sourceIcon, path.join(dir, 'ic_launcher_foreground.png'));
    }
  }

  const resDrawableDir = path.join(androidMainDir, 'res/drawable');
  fs.mkdirSync(resDrawableDir, { recursive: true });
  fs.copyFileSync(sourceIcon, path.join(resDrawableDir, 'splash.png'));
  fs.copyFileSync(sourceIcon, path.join(resDrawableDir, 'ic_notification_large.png'));

  const statNotifVectorXml = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp"
    android:height="24dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
    <path
        android:fillColor="#FFFFFFFF"
        android:pathData="M13,2L4,14h7l-1,8 9,-12h-7l1,-8z" />
</vector>
`;
  fs.writeFileSync(path.join(resDrawableDir, 'ic_stat_otakumod.xml'), statNotifVectorXml, 'utf8');

  const bgColorXmlPath = path.join(resValuesDir, 'ic_launcher_background.xml');
  fs.mkdirSync(resValuesDir, { recursive: true });
  fs.writeFileSync(
    bgColorXmlPath,
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0A0A0C</color>\n</resources>\n`,
    'utf8'
  );

  const anydpiDir = path.join(androidMainDir, 'res/mipmap-anydpi-v26');
  fs.mkdirSync(anydpiDir, { recursive: true });
  const adaptiveXml = `<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@color/ic_launcher_background"/>\n    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n</adaptive-icon>\n`;
  fs.writeFileSync(path.join(anydpiDir, 'ic_launcher.xml'), adaptiveXml, 'utf8');
  fs.writeFileSync(path.join(anydpiDir, 'ic_launcher_round.xml'), adaptiveXml, 'utf8');
  console.log('✅ تم تطبيق أيقونة اوتاكو MOD الرسمية وأيقونات إشعارات النظام في أندرويد.');
}

function runAllAndroidPatches() {
  if (!fs.existsSync(manifestPath)) {
    console.log('⚠️ لم يتم العثور على مجلد android بعد. قم بتشغيل "npm run apk:init" أولاً ليتم إنشاء مشروع الأندرويد.');
    return;
  }

  patchAndroidManifest();
  patchVariablesGradle();
  patchStringsXml();
  patchStylesXml();
  patchMainActivityJava();
  patchBuildGradle();
  patchProguardRules();
  patchGradleProperties();
  patchAppIcons();
}

runAllAndroidPatches();
