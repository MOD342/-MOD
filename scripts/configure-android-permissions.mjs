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
const gradleWrapperPropsPath = path.join(androidDir, 'gradle/wrapper/gradle-wrapper.properties');
const googleServicesJsonPath = path.join(androidDir, 'app/google-services.json');

const REQUIRED_PERMISSIONS = [
  '<uses-permission android:name="android.permission.INTERNET" />',
  '<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />',
  '<uses-permission android:name="android.permission.ACCESS_WIFI_STATE" />',
  '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
  '<uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />',
  '<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />',
  '<uses-permission android:name="android.permission.FOREGROUND_SERVICE_DATA_SYNC" />',
  '<uses-permission android:name="android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS" />',
  '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
  '<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="29" />',
  '<uses-permission android:name="android.permission.VIBRATE" />',
  '<uses-permission android:name="android.permission.WAKE_LOCK" />',
  '<uses-permission android:name="com.google.android.gms.permission.AD_ID" />',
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

  if (!content.includes('xmlns:tools=')) {
    content = content.replace(
      '<manifest',
      '<manifest xmlns:tools="http://schemas.android.com/tools"'
    );
  }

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

  if (content.includes('android:requestLegacyExternalStorage')) {
    content = content.replace(/android:requestLegacyExternalStorage="(true|false)"/g, 'android:requestLegacyExternalStorage="true"');
  } else {
    content = content.replace(
      '<application',
      '<application\n        android:requestLegacyExternalStorage="true"'
    );
  }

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
  if (!content.includes('android:launchMode')) {
    content = content.replace(
      '<activity',
      '<activity\n            android:launchMode="singleTask"'
    );
  } else {
    content = content.replace(
      /android:launchMode="(standard|singleTop|singleInstance)"/g,
      'android:launchMode="singleTask"'
    );
  }

  // Android App Links (https://mod.z-mod342.workers.dev) & custom scheme (otakumod://)
  if (!content.includes('OTAKU_DEEP_LINK_FILTERS') && content.includes('</activity>')) {
    const deepLinkFilters = `
            <!-- OTAKU_DEEP_LINK_FILTERS -->
            <intent-filter android:autoVerify="true">
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data
                    android:scheme="https"
                    android:host="mod.z-mod342.workers.dev"
                    android:pathPrefix="/anime" />
                <data
                    android:scheme="https"
                    android:host="mod.z-mod342.workers.dev"
                    android:pathPrefix="/manga" />
                <data
                    android:scheme="https"
                    android:host="mod.z-mod342.workers.dev"
                    android:pathPrefix="/read" />
                <data
                    android:scheme="https"
                    android:host="mod.z-mod342.workers.dev"
                    android:pathPrefix="/watch" />
                <data
                    android:scheme="https"
                    android:host="mod.z-mod342.workers.dev"
                    android:pathPrefix="/user" />
                <data
                    android:scheme="https"
                    android:host="mod.z-mod342.workers.dev"
                    android:pathPrefix="/profile" />
                <data
                    android:scheme="https"
                    android:host="mod.z-mod342.workers.dev"
                    android:pathPrefix="/room" />
                <data
                    android:scheme="https"
                    android:host="mod.z-mod342.workers.dev"
                    android:pathPrefix="/recent" />
                <data
                    android:scheme="https"
                    android:host="mod.z-mod342.workers.dev"
                    android:pathPrefix="/schedule" />
                <data
                    android:scheme="https"
                    android:host="mod.z-mod342.workers.dev"
                    android:pathPrefix="/community" />
                <data
                    android:scheme="https"
                    android:host="mod.z-mod342.workers.dev"
                    android:pathPrefix="/post" />
                <data
                    android:scheme="https"
                    android:host="mod.z-mod342.workers.dev"
                    android:pathPrefix="/games" />
                <data
                    android:scheme="https"
                    android:host="mod.z-mod342.workers.dev"
                    android:pathPrefix="/rewards" />
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="otakumod" />
            </intent-filter>
`;
    content = content.replace('</activity>', `${deepLinkFilters}        </activity>`);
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

  if (!content.includes('OtakuBackgroundSyncJobService') && content.includes('</application>')) {
    const jobServiceDeclaration = `
        <service
            android:name=".OtakuBackgroundSyncJobService"
            android:permission="android.permission.BIND_JOB_SERVICE"
            android:exported="false" />
    `;
    content = content.replace('</application>', `${jobServiceDeclaration}</application>`);
  }

  if (!content.includes('OtakuLightweightBgService') && content.includes('</application>')) {
    const lightweightServiceDeclaration = `
        <service
            android:name=".OtakuLightweightBgService"
            android:foregroundServiceType="dataSync"
            android:exported="false" />
    `;
    content = content.replace('</application>', `${lightweightServiceDeclaration}</application>`);
  }

  if (!content.includes('OtakuDownloadForegroundService') && content.includes('</application>')) {
    const dlServiceDeclaration = `
        <service
            android:name=".OtakuDownloadForegroundService"
            android:foregroundServiceType="dataSync"
            android:exported="false" />
    `;
    content = content.replace('</application>', `${dlServiceDeclaration}</application>`);
  }

  if (!content.includes('OtakuBackgroundAlarmReceiver') && content.includes('</application>')) {
    const alarmReceiverDeclaration = `
        <receiver
            android:name=".OtakuBackgroundAlarmReceiver"
            android:enabled="true"
            android:exported="false">
            <intent-filter>
                <action android:name="android.intent.action.BOOT_COMPLETED" />
                <action android:name="android.intent.action.QUICKBOOT_POWERON" />
                <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />
                <action android:name="com.otakuhub.app.ACTION_PERIODIC_BG_ALARM" />
            </intent-filter>
        </receiver>
    `;
    content = content.replace('</application>', `${alarmReceiverDeclaration}</application>`);
  }

  if (!content.includes('com.google.firebase.messaging.default_notification_icon') && content.includes('</application>')) {
    const fcmMetaData = `
        <meta-data
            android:name="com.google.firebase.messaging.default_notification_icon"
            android:resource="@drawable/ic_stat_otakumod" />
        <meta-data
            android:name="com.google.firebase.messaging.default_notification_color"
            android:resource="@color/otaku_notif_accent" />
        <meta-data
            android:name="com.google.firebase.messaging.default_notification_channel_id"
            android:value="animemod_episodes" />
    `;
    content = content.replace('</application>', `${fcmMetaData}</application>`);
  }

  const startIoAppId = (process.env.STARTIO_APP_ID || '211900287').trim() || '211900287';
  if (!content.includes('com.startapp.sdk.APPLICATION_ID') && content.includes('</application>')) {
    const startIoMetaData = `
        <!-- Start.io SDK: disable auto-init & automatic privacy dialog so consent is controlled from app Settings (default ON) -->
        <meta-data
            android:name="com.startapp.sdk.APPLICATION_ID"
            android:value="${startIoAppId}" />
        <meta-data
            android:name="com.startapp.sdk.RETURN_ADS_ENABLED"
            android:value="false" />
        <meta-data
            android:name="com.startapp.sdk.CONSENT_ENABLED"
            android:value="false" />
    `;
    content = content.replace('</application>', `${startIoMetaData}</application>`);
  } else {
    if (!content.includes('com.startapp.sdk.CONSENT_ENABLED') && content.includes('</application>')) {
      content = content.replace(
        '</application>',
        `\n        <meta-data\n            android:name="com.startapp.sdk.CONSENT_ENABLED"\n            android:value="false" />\n    </application>`
      );
    } else {
      content = content.replace(
        /(<meta-data[^>]*android:name="com\.startapp\.sdk\.CONSENT_ENABLED"[^>]*android:value=")(?:true|false)(")/g,
        '$1false$2'
      );
    }
    if (!content.includes('com.startapp.sdk.RETURN_ADS_ENABLED') && content.includes('</application>')) {
      content = content.replace(
        '</application>',
        `\n        <meta-data\n            android:name="com.startapp.sdk.RETURN_ADS_ENABLED"\n            android:value="false" />\n    </application>`
      );
    } else {
      content = content.replace(
        /(<meta-data[^>]*android:name="com\.startapp\.sdk\.RETURN_ADS_ENABLED"[^>]*android:value=")(?:true|false)(")/g,
        '$1false$2'
      );
    }
  }

  if (!content.includes('com.startapp.sdk.adsbase.StartAppInitProvider') && content.includes('</application>')) {
    const removeStartIoAutoInit = `
        <provider
            android:name="com.startapp.sdk.adsbase.StartAppInitProvider"
            android:authorities="\${applicationId}.startappinitprovider"
            tools:node="remove" />
    `;
    content = content.replace('</application>', `${removeStartIoAutoInit}</application>`);
  }

  if (!content.includes('com.startapp.sdk.adsbase.consent.ConsentActivity') && content.includes('</application>')) {
    const removeStartIoConsentActivity = `
        <activity
            android:name="com.startapp.sdk.adsbase.consent.ConsentActivity"
            tools:node="remove" />
    `;
    content = content.replace('</application>', `${removeStartIoConsentActivity}</application>`);
  }

  fs.mkdirSync(resValuesDir, { recursive: true });
  fs.writeFileSync(
    path.join(resValuesDir, 'otaku_notif_colors.xml'),
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="otaku_notif_accent">#FF1744</color>\n</resources>\n`,
    'utf8'
  );

  const existingQueryPackages = ['com.dv.adm', 'idm.internet.download.manager', 'org.courville.nova'];
  const needsQueriesUpdate = existingQueryPackages.some((pkg) => !content.includes(pkg));
  if (needsQueriesUpdate && content.includes('</manifest>')) {
    content = content.replace(/\s*(?:<!-- تصاريح فتح الروابط الخارجية[^>]*-->\s*)?<queries>[\s\S]*?<\/queries>\s*/g, '\n');
    content = content.replace('</manifest>', `${ANDROID_QUERIES_BLOCK}</manifest>`);
  }

  fs.writeFileSync(manifestPath, content, 'utf8');
  console.log(`✅ AndroidManifest.xml جاهز (FCM meta-data + largeHeap + hardwareAccelerated + adjustResize + JobService + queries + ${missingPermissions.length} إذن جديد).`);
}

function patchVariablesGradle() {
  if (!fs.existsSync(variablesGradlePath)) return;
  let content = fs.readFileSync(variablesGradlePath, 'utf8');
  const setExtNumber = (src, key, val) => {
    const rx = new RegExp(`^([ \\t]*${key}\\s*=\\s*)\\d+`, 'm');
    if (rx.test(src)) return src.replace(rx, `$1${val}`);
    if (src.includes('ext {')) return src.replace('ext {', `ext {\n    ${key} = ${val}`);
    return `${src}\next {\n    ${key} = ${val}\n}\n`;
  };

  content = setExtNumber(content, 'minSdkVersion', 24);
  content = setExtNumber(content, 'compileSdkVersion', 36);
  content = setExtNumber(content, 'targetSdkVersion', 36);

  if (content.includes('rgcfaIncludeGoogle')) {
    content = content.replace(/rgcfaIncludeGoogle\s*=\s*(true|false)/g, 'rgcfaIncludeGoogle = true');
  } else if (content.includes('ext {')) {
    content = content.replace('ext {', 'ext {\n    rgcfaIncludeGoogle = true');
  } else {
    content += '\next {\n    rgcfaIncludeGoogle = true\n}\n';
  }
  if (content.includes('rgcfaIncludeFacebook')) {
    content = content.replace(/rgcfaIncludeFacebook\s*=\s*(true|false)/g, 'rgcfaIncludeFacebook = false');
  } else if (content.includes('ext {')) {
    content = content.replace('ext {', 'ext {\n    rgcfaIncludeFacebook = false');
  }
  fs.writeFileSync(variablesGradlePath, content, 'utf8');
  console.log('✅ android/variables.gradle تم تحديثه (SDK 36 / minSdk 24 + Google Auth فقط).');
}

function patchGradleWrapper() {
  if (!fs.existsSync(gradleWrapperPropsPath)) return;
  let content = fs.readFileSync(gradleWrapperPropsPath, 'utf8');
  const targetUrl = 'https\\://services.gradle.org/distributions/gradle-8.14.3-all.zip';
  if (/^distributionUrl=.*$/m.test(content)) {
    content = content.replace(/^distributionUrl=.*$/m, `distributionUrl=${targetUrl}`);
  } else {
    content += `\ndistributionUrl=${targetUrl}\n`;
  }
  if (/^networkTimeout=.*$/m.test(content)) {
    content = content.replace(/^networkTimeout=.*$/m, 'networkTimeout=60000');
  } else {
    content += 'networkTimeout=60000\n';
  }
  if (!/^validateDistributionUrl=/m.test(content)) {
    content += 'validateDistributionUrl=true\n';
  }
  fs.writeFileSync(gradleWrapperPropsPath, content, 'utf8');
  console.log('✅ Gradle Wrapper تم ضبطه على Gradle 8.14.3.');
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
    <string name="package_name">com.otakuhub.app</string>
    <string name="custom_url_scheme">com.otakuhub.app</string>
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

function generateBackgroundSyncJobServiceJava(packageName, targetDir) {
  const jobServicePath = path.join(targetDir, 'OtakuBackgroundSyncJobService.java');
  const existingJob = fs.existsSync(jobServicePath) ? fs.readFileSync(jobServicePath, 'utf8') : '';
  if (!existingJob.includes('OTAKU_BG_JOB_V7')) {
    const jobServiceJava = `package ${packageName};

// OTAKU_BG_JOB_V7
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
                String cleanTitle = rawTitle.replaceAll("\\\\s*\\\\(?\\\\s*الحلقة\\\\s*\\\\d+[\\\\d.]*\\\\s*\\\\)?\\\\s*", " ").replaceAll("\\\\s+", " ").trim();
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
                String notifTitle = !epStr.isEmpty() ? ("🔥 حلقة جديدة: " + title) : ("🎬 حلقة متاحة الآن: " + title);
                String notifBody = !epStr.isEmpty()
                    ? ("نزلت الحلقة " + epStr + " الآن بجودة عالية — لا تفوّت الأحداث وافتح المشاهدة!")
                    : ("تحديث جديد لحلقات \\"" + title + "\\" متاح الآن على اوتاكو MOD.");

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
                String notifTitle = !chStr.isEmpty() ? ("📖 فصل جديد (" + kindWord + "): " + title) : ("📖 " + kindWord + " محدثة: " + title);
                String notifBody = !chStr.isEmpty()
                    ? ("توفر الفصل " + chStr + " الآن — افتح القارئ واستمتع بالمتابعة!")
                    : "فصول جديدة وحماسية متاحة للقراءة الآن على اوتاكو MOD!";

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
        return raw.toLowerCase(Locale.ROOT).replaceAll("[^\\\\p{L}\\\\p{N}]+", " ").trim();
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
                    sb.append(line).append('\\n');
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
                    sb.append(line).append('\\n');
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
                .setSubText("اوتاكو MOD")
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
`;

    fs.writeFileSync(jobServicePath, jobServiceJava, 'utf8');
    console.log('✅ OtakuBackgroundSyncJobService.java تم تحديثه إلى OTAKU_BG_JOB_V7.');
  }

  const alarmReceiverPath = path.join(targetDir, 'OtakuBackgroundAlarmReceiver.java');
  const existingAlarm = fs.existsSync(alarmReceiverPath) ? fs.readFileSync(alarmReceiverPath, 'utf8') : '';
  if (!existingAlarm.includes('OTAKU_BG_ALARM_V2')) {
    const alarmReceiverJava = `package ${packageName};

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
`;
    fs.writeFileSync(alarmReceiverPath, alarmReceiverJava, 'utf8');
    console.log('✅ OtakuBackgroundAlarmReceiver.java تم تحديثه إلى OTAKU_BG_ALARM_V2 لاستمرار الإشعارات بكفاءة.');
  }

  const lightweightPath = path.join(targetDir, 'OtakuLightweightBgService.java');
  const existingLightweight = fs.existsSync(lightweightPath) ? fs.readFileSync(lightweightPath, 'utf8') : '';
  if (!existingLightweight.includes('OTAKU_LIGHT_BG_V2')) {
    const lightweightJava = `package ${packageName};

// OTAKU_LIGHT_BG_V2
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
                .setSubText("اوتاكو MOD")
                .setContentTitle("متابعة التحديثات بالخلفية")
                .setContentText("التطبيق يعمل بشكل طفيف لاكتشاف الحلقات والفصول الجديدة")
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
        return START_STICKY;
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
`;
    fs.writeFileSync(lightweightPath, lightweightJava, 'utf8');
    console.log('✅ OtakuLightweightBgService.java تم ترقيته إلى OTAKU_LIGHT_BG_V2 (دعم Android 15/16 onTimeout ومنع التعارض).');
  }
}

function generateStartIoManagerJava(packageName, targetDir) {
  const startIoPath = path.join(targetDir, 'OtakuStartIoManager.java');
  const existing = fs.existsSync(startIoPath) ? fs.readFileSync(startIoPath, 'utf8') : '';
  if (existing.includes('OTAKU_STARTIO_MGR_V4')) return;

  const startIoJava = `package ${packageName};

// OTAKU_STARTIO_MGR_V4
import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;
import android.widget.FrameLayout;
import com.startapp.sdk.adsbase.Ad;
import com.startapp.sdk.adsbase.StartAppAd;
import com.startapp.sdk.adsbase.StartAppSDK;
import com.startapp.sdk.adsbase.adlisteners.AdDisplayListener;
import com.startapp.sdk.adsbase.adlisteners.AdEventListener;
import com.startapp.sdk.adsbase.adlisteners.VideoListener;
import com.startapp.sdk.ads.nativead.NativeAdDetails;
import com.startapp.sdk.ads.nativead.NativeAdPreferences;
import com.startapp.sdk.ads.nativead.StartAppNativeAd;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONObject;

/**
 * Manages Start.io SDK initialization, silent consent suppression ("pas", default ON),
 * editable App ID/format flags, App-Open (1x/day), Rewarded Video, Interstitial, and Native Ads.
 */
public final class OtakuStartIoManager {
    public static final String PREFS_NAME = "otakumod_startio_prefs";
    public static final String KEY_ENABLED = "startio_enabled";
    public static final String KEY_APP_ID = "startio_app_id";
    public static final String KEY_APP_OPEN_ENABLED = "startio_app_open_enabled";
    public static final String KEY_REWARDED_ENABLED = "startio_rewarded_enabled";
    public static final String KEY_INTERSTITIAL_ENABLED = "startio_interstitial_enabled";
    public static final String KEY_BANNER_ENABLED = "startio_banner_enabled";
    public static final String KEY_LAST_APP_OPEN_DAY = "startio_last_app_open_day";
    public static final String KEY_LAST_INTERSTITIAL_TS = "startio_last_interstitial_ts";
    public static final String KEY_PERSONALIZED_ADS = "personalized_ads_enabled";
    public static final String KEY_CONSENT_TS = "personalized_ads_consent_ts";
    public static final String DEFAULT_APP_ID = "${(process.env.STARTIO_APP_ID || '211900287').trim() || '211900287'}";
    private static final long INTERSTITIAL_MIN_INTERVAL_MS = 180_000L;

    private static volatile boolean sInitialized = false;
    private static volatile StartAppAd sCachedInterstitial = null;
    private static volatile boolean sInterstitialReady = false;
    private static volatile boolean sInterstitialLoading = false;
    private static volatile String sLastNativeError = "";
    private static volatile String sLastInterstitialError = "";
    private static volatile String sLastRewardedError = "";
    private static volatile String sLastAppOpenError = "";
    private static final ConcurrentHashMap<String, NativeAdDetails> sNativeAds = new ConcurrentHashMap<>();
    private static final ConcurrentHashMap<String, View> sNativeProxyViews = new ConcurrentHashMap<>();

    private OtakuStartIoManager() {}

    public static boolean isPersonalizedAdsEnabled(Context context) {
        if (context == null) return true;
        try {
            SharedPreferences prefs = context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            return prefs.getBoolean(KEY_PERSONALIZED_ADS, true);
        } catch (Throwable ignored) {
            return true;
        }
    }

    private static long getOrCreateConsentTimestamp(Context context) {
        long now = System.currentTimeMillis();
        if (context == null) return now;
        try {
            SharedPreferences prefs = context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            long saved = prefs.getLong(KEY_CONSENT_TS, 0L);
            if (saved > 0L) return saved;
            prefs.edit()
                .putLong(KEY_CONSENT_TS, now)
                .putBoolean(KEY_PERSONALIZED_ADS, prefs.getBoolean(KEY_PERSONALIZED_ADS, true))
                .apply();
        } catch (Throwable ignored) {}
        return now;
    }

    private static String todayKey() {
        try {
            return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
        } catch (Throwable ignored) {
            return String.valueOf(System.currentTimeMillis() / 86_400_000L);
        }
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static synchronized void init(Activity activity) {
        if (activity == null) return;
        final Context appCtx = activity.getApplicationContext();
        final boolean personalized = isPersonalizedAdsEnabled(appCtx);
        final long consentTs = getOrCreateConsentTimestamp(appCtx);
        SharedPreferences p = prefs(appCtx);
        if (!p.getBoolean(KEY_ENABLED, true)) return;

        String resolvedAppId = p.getString(KEY_APP_ID, DEFAULT_APP_ID);
        if (resolvedAppId == null || resolvedAppId.trim().isEmpty()) {
            resolvedAppId = DEFAULT_APP_ID;
        } else {
            resolvedAppId = resolvedAppId.trim();
        }

        // Apply consent before init as well so no automatic dialog can fire during startup
        try {
            StartAppSDK.setUserConsent(appCtx, "pas", consentTs, personalized);
        } catch (Throwable ignored) {}

        if (!sInitialized) {
            try {
                StartAppSDK.initParams(appCtx, resolvedAppId)
                    .setReturnAdsEnabled(false)
                    .init();
                sInitialized = true;
            } catch (Throwable ignored) {}
        }

        // Re-apply immediately after init so the SDK singleton persists the explicit consent choice
        try {
            StartAppSDK.setUserConsent(appCtx, "pas", consentTs, personalized);
        } catch (Throwable ignored) {}

        preloadInterstitial(activity);
    }

    public static void preloadInterstitial(final Activity activity) {
        if (activity == null) return;
        SharedPreferences p = prefs(activity);
        if (!p.getBoolean(KEY_ENABLED, true) || !p.getBoolean(KEY_INTERSTITIAL_ENABLED, true)) return;
        if (sInterstitialReady || sInterstitialLoading) return;
        sInterstitialLoading = true;
        activity.runOnUiThread(() -> {
            try {
                final StartAppAd ad = new StartAppAd(activity);
                ad.loadAd(StartAppAd.AdMode.AUTOMATIC, new AdEventListener() {
                    @Override
                    public void onReceiveAd(Ad receivedAd) {
                        sCachedInterstitial = ad;
                        sInterstitialReady = true;
                        sInterstitialLoading = false;
                        sLastInterstitialError = "";
                    }

                    @Override
                    public void onFailedToReceiveAd(Ad failedAd) {
                        sInterstitialReady = false;
                        sInterstitialLoading = false;
                        sLastInterstitialError = failedAd != null && failedAd.getErrorMessage() != null
                            ? failedAd.getErrorMessage()
                            : "no_fill";
                    }
                });
            } catch (Throwable t) {
                sInterstitialReady = false;
                sInterstitialLoading = false;
                sLastInterstitialError = t.getMessage() != null ? t.getMessage() : "exception";
            }
        });
    }

    public static String getStatusJson(Activity activity) {
        try {
            JSONObject obj = new JSONObject();
            if (activity != null) {
                SharedPreferences p = prefs(activity);
                obj.put("packageName", activity.getPackageName());
                obj.put("enabled", p.getBoolean(KEY_ENABLED, true));
                obj.put("appId", p.getString(KEY_APP_ID, DEFAULT_APP_ID));
                obj.put("appOpenEnabled", p.getBoolean(KEY_APP_OPEN_ENABLED, true));
                obj.put("interstitialEnabled", p.getBoolean(KEY_INTERSTITIAL_ENABLED, true));
                obj.put("rewardedEnabled", p.getBoolean(KEY_REWARDED_ENABLED, true));
                obj.put("bannerEnabled", p.getBoolean(KEY_BANNER_ENABLED, true));
            }
            obj.put("initialized", sInitialized);
            obj.put("interstitialReady", sInterstitialReady);
            obj.put("lastNativeError", sLastNativeError);
            obj.put("lastInterstitialError", sLastInterstitialError);
            obj.put("lastRewardedError", sLastRewardedError);
            obj.put("lastAppOpenError", sLastAppOpenError);
            return obj.toString();
        } catch (Throwable ignored) {
            return "{}";
        }
    }

    public static boolean configure(Activity activity, String configJson) {
        if (activity == null || configJson == null || configJson.trim().isEmpty()) return false;
        try {
            JSONObject obj = new JSONObject(configJson);
            String appId = obj.optString("startIoAppId", DEFAULT_APP_ID).trim();
            if (appId.isEmpty()) appId = DEFAULT_APP_ID;
            prefs(activity).edit()
                .putBoolean(KEY_ENABLED, obj.optBoolean("startIoEnabled", true))
                .putString(KEY_APP_ID, appId)
                .putBoolean(KEY_APP_OPEN_ENABLED, obj.optBoolean("startIoAppOpenEnabled", true))
                .putBoolean(KEY_REWARDED_ENABLED, obj.optBoolean("startIoRewardedEnabled", true))
                .putBoolean(KEY_INTERSTITIAL_ENABLED, obj.optBoolean("startIoInterstitialEnabled", true))
                .putBoolean(KEY_BANNER_ENABLED, obj.optBoolean("startIoBannerEnabled", true))
                .apply();
            init(activity);
            return true;
        } catch (Throwable ignored) {
            return false;
        }
    }

    public static boolean setPersonalizedAdsConsent(Context context, boolean enabled) {
        if (context == null) return false;
        final Context appCtx = context.getApplicationContext();
        final long now = System.currentTimeMillis();
        try {
            prefs(appCtx).edit()
                .putBoolean(KEY_PERSONALIZED_ADS, enabled)
                .putLong(KEY_CONSENT_TS, now)
                .apply();
        } catch (Throwable ignored) {}
        try {
            StartAppSDK.setUserConsent(appCtx, "pas", now, enabled);
            return true;
        } catch (Throwable ignored) {
            return false;
        }
    }

    public static boolean showAppOpenOncePerDay(final Activity activity) {
        if (activity == null) return false;
        SharedPreferences p = prefs(activity);
        if (!p.getBoolean(KEY_ENABLED, true) || !p.getBoolean(KEY_APP_OPEN_ENABLED, true)) return false;
        final String today = todayKey();
        if (today.equals(p.getString(KEY_LAST_APP_OPEN_DAY, ""))) return false;

        init(activity);
        activity.runOnUiThread(() -> {
            try {
                final StartAppAd ad = new StartAppAd(activity);
                ad.loadAd(StartAppAd.AdMode.AUTOMATIC, new AdEventListener() {
                    @Override
                    public void onReceiveAd(Ad receivedAd) {
                        try {
                            if (!activity.isFinishing() && !activity.isDestroyed()) {
                                boolean shown = ad.showAd();
                                if (shown) {
                                    prefs(activity).edit().putString(KEY_LAST_APP_OPEN_DAY, today).apply();
                                }
                            }
                        } catch (Throwable ignored) {}
                    }

                    @Override
                    public void onFailedToReceiveAd(Ad failedAd) {
                        sLastAppOpenError = failedAd != null && failedAd.getErrorMessage() != null
                            ? failedAd.getErrorMessage()
                            : "no_fill";
                        // Do not burn the daily App-Open slot on no-fill / offline errors
                    }
                });
            } catch (Throwable t) {
                sLastAppOpenError = t.getMessage() != null ? t.getMessage() : "exception";
            }
        });
        return true;
    }

    public static boolean showInterstitial(final Activity activity) {
        if (activity == null) return false;
        SharedPreferences p = prefs(activity);
        if (!p.getBoolean(KEY_ENABLED, true) || !p.getBoolean(KEY_INTERSTITIAL_ENABLED, true)) return false;
        long now = System.currentTimeMillis();
        long last = p.getLong(KEY_LAST_INTERSTITIAL_TS, 0L);
        if (last > 0L && (now - last) < INTERSTITIAL_MIN_INTERVAL_MS) return false;

        init(activity);
        final StartAppAd cached = sCachedInterstitial;
        if (sInterstitialReady && cached != null) {
            sInterstitialReady = false;
            sCachedInterstitial = null;
            activity.runOnUiThread(() -> {
                try {
                    if (!activity.isFinishing() && !activity.isDestroyed() && cached.showAd()) {
                        prefs(activity).edit().putLong(KEY_LAST_INTERSTITIAL_TS, System.currentTimeMillis()).apply();
                    }
                } catch (Throwable ignored) {}
                preloadInterstitial(activity);
            });
            return true;
        }

        activity.runOnUiThread(() -> {
            try {
                final StartAppAd ad = new StartAppAd(activity);
                ad.loadAd(StartAppAd.AdMode.AUTOMATIC, new AdEventListener() {
                    @Override
                    public void onReceiveAd(Ad receivedAd) {
                        try {
                            if (!activity.isFinishing() && !activity.isDestroyed()) {
                                boolean shown = ad.showAd();
                                if (shown) {
                                    sLastInterstitialError = "";
                                    prefs(activity).edit().putLong(KEY_LAST_INTERSTITIAL_TS, System.currentTimeMillis()).apply();
                                }
                            }
                        } catch (Throwable ignored) {}
                        preloadInterstitial(activity);
                    }

                    @Override
                    public void onFailedToReceiveAd(Ad failedAd) {
                        sLastInterstitialError = failedAd != null && failedAd.getErrorMessage() != null
                            ? failedAd.getErrorMessage()
                            : "no_fill";
                    }
                });
            } catch (Throwable t) {
                sLastInterstitialError = t.getMessage() != null ? t.getMessage() : "exception";
            }
        });
        return true;
    }

    private static void emitJs(final Activity activity, final WebView webView, final String js) {
        if (activity == null || webView == null || js == null) return;
        activity.runOnUiThread(() -> {
            try {
                webView.evaluateJavascript(js, null);
            } catch (Throwable ignored) {}
        });
    }

    public static boolean showRewardedVideo(final Activity activity, final WebView webView) {
        if (activity == null) return false;
        SharedPreferences p = prefs(activity);
        if (!p.getBoolean(KEY_ENABLED, true) || !p.getBoolean(KEY_REWARDED_ENABLED, true)) return false;

        init(activity);
        final AtomicBoolean rewarded = new AtomicBoolean(false);
        final AtomicBoolean emitted = new AtomicBoolean(false);

        activity.runOnUiThread(() -> {
            try {
                final StartAppAd rewardedAd = new StartAppAd(activity);
                rewardedAd.setVideoListener(new VideoListener() {
                    @Override
                    public void onVideoCompleted() {
                        rewarded.set(true);
                        if (emitted.compareAndSet(false, true)) {
                            emitJs(activity, webView, "window.__onStartIoRewardedResult && window.__onStartIoRewardedResult({status:'rewarded'});");
                        }
                    }
                });
                rewardedAd.loadAd(StartAppAd.AdMode.REWARDED_VIDEO, new AdEventListener() {
                    @Override
                    public void onReceiveAd(Ad ad) {
                        try {
                            if (activity.isFinishing() || activity.isDestroyed()) {
                                if (emitted.compareAndSet(false, true)) {
                                    emitJs(activity, webView, "window.__onStartIoRewardedResult && window.__onStartIoRewardedResult({status:'failed'});");
                                }
                                return;
                            }
                            boolean shown = rewardedAd.showAd(new AdDisplayListener() {
                                @Override
                                public void adHidden(Ad hiddenAd) {
                                    if (emitted.compareAndSet(false, true)) {
                                        String st = rewarded.get() ? "rewarded" : "closed";
                                        emitJs(activity, webView, "window.__onStartIoRewardedResult && window.__onStartIoRewardedResult({status:'" + st + "'});");
                                    }
                                }

                                @Override
                                public void adDisplayed(Ad displayedAd) {
                                    if (!emitted.get()) {
                                        emitJs(activity, webView, "window.__onStartIoRewardedResult && window.__onStartIoRewardedResult({status:'displayed'});");
                                    }
                                }

                                @Override
                                public void adClicked(Ad clickedAd) {}

                                @Override
                                public void adNotDisplayed(Ad notDisplayedAd) {
                                    if (emitted.compareAndSet(false, true)) {
                                        emitJs(activity, webView, "window.__onStartIoRewardedResult && window.__onStartIoRewardedResult({status:'failed'});");
                                    }
                                }
                            });
                            if (!shown && emitted.compareAndSet(false, true)) {
                                emitJs(activity, webView, "window.__onStartIoRewardedResult && window.__onStartIoRewardedResult({status:'failed'});");
                            }
                        } catch (Throwable ignored) {
                            if (emitted.compareAndSet(false, true)) {
                                emitJs(activity, webView, "window.__onStartIoRewardedResult && window.__onStartIoRewardedResult({status:'failed'});");
                            }
                        }
                    }

                    @Override
                    public void onFailedToReceiveAd(Ad ad) {
                        sLastRewardedError = ad != null && ad.getErrorMessage() != null
                            ? ad.getErrorMessage()
                            : "no_fill";
                        if (emitted.compareAndSet(false, true)) {
                            emitJs(activity, webView, "window.__onStartIoRewardedResult && window.__onStartIoRewardedResult({status:'failed'});");
                        }
                    }
                });
            } catch (Throwable t) {
                sLastRewardedError = t.getMessage() != null ? t.getMessage() : "exception";
                if (emitted.compareAndSet(false, true)) {
                    emitJs(activity, webView, "window.__onStartIoRewardedResult && window.__onStartIoRewardedResult({status:'failed'});");
                }
            }
        });
        return true;
    }

    public static boolean loadNativeAd(final Activity activity, final WebView webView) {
        if (activity == null) return false;
        SharedPreferences p = prefs(activity);
        if (!p.getBoolean(KEY_ENABLED, true) || !p.getBoolean(KEY_BANNER_ENABLED, true)) return false;

        init(activity);
        activity.runOnUiThread(() -> {
            try {
                final StartAppNativeAd nativeAd = new StartAppNativeAd(activity);
                NativeAdPreferences adPrefs = new NativeAdPreferences()
                    .setAdsNumber(1)
                    .setAutoBitmapDownload(true);
                nativeAd.loadAd(adPrefs, new AdEventListener() {
                    @Override
                    public void onReceiveAd(Ad ad) {
                        try {
                            ArrayList<NativeAdDetails> list = nativeAd.getNativeAds();
                            if (list == null || list.isEmpty() || list.get(0) == null) {
                                sLastNativeError = "empty_list";
                                emitJs(activity, webView, "window.__onStartIoNativeAd && window.__onStartIoNativeAd(null);");
                                return;
                            }
                            sLastNativeError = "";
                            NativeAdDetails details = list.get(0);
                            String id = UUID.randomUUID().toString();
                            sNativeAds.put(id, details);

                            JSONObject json = new JSONObject();
                            json.put("id", id);
                            json.put("title", details.getTitle() != null ? details.getTitle() : "");
                            json.put("description", details.getDescription() != null ? details.getDescription() : "");
                            json.put("imageUrl", details.getImageUrl() != null ? details.getImageUrl() : "");
                            json.put("secondaryImageUrl", details.getSecondaryImageUrl() != null ? details.getSecondaryImageUrl() : "");
                            json.put("rating", details.getRating());
                            json.put("isApp", details.isApp());
                            json.put("callToAction", details.isApp() ? "تثبيت" : "استكشف");
                            emitJs(activity, webView, "window.__onStartIoNativeAd && window.__onStartIoNativeAd(" + JSONObject.quote(json.toString()) + ");");
                        } catch (Throwable t) {
                            sLastNativeError = t.getMessage() != null ? t.getMessage() : "parse_error";
                            emitJs(activity, webView, "window.__onStartIoNativeAd && window.__onStartIoNativeAd(null);");
                        }
                    }

                    @Override
                    public void onFailedToReceiveAd(Ad ad) {
                        sLastNativeError = ad != null && ad.getErrorMessage() != null
                            ? ad.getErrorMessage()
                            : "no_fill";
                        emitJs(activity, webView, "window.__onStartIoNativeAd && window.__onStartIoNativeAd(null);");
                    }
                });
            } catch (Throwable t) {
                sLastNativeError = t.getMessage() != null ? t.getMessage() : "exception";
                emitJs(activity, webView, "window.__onStartIoNativeAd && window.__onStartIoNativeAd(null);");
            }
        });
        return true;
    }

    private static View ensureProxyView(Activity activity, String adId, NativeAdDetails details) {
        View existing = sNativeProxyViews.get(adId);
        if (existing != null) return existing;
        View proxy = new View(activity);
        proxy.setLayoutParams(new FrameLayout.LayoutParams(1, 1));
        proxy.setAlpha(0f);
        View root = activity.findViewById(android.R.id.content);
        if (root instanceof ViewGroup) {
            ((ViewGroup) root).addView(proxy);
        }
        details.registerViewForInteraction(proxy);
        sNativeProxyViews.put(adId, proxy);
        return proxy;
    }

    public static void trackNativeImpression(final Activity activity, final String adId) {
        if (activity == null || adId == null) return;
        final NativeAdDetails details = sNativeAds.get(adId);
        if (details == null) return;
        activity.runOnUiThread(() -> {
            try {
                ensureProxyView(activity, adId, details);
            } catch (Throwable ignored) {}
        });
    }

    public static void trackNativeClick(final Activity activity, final String adId) {
        if (activity == null || adId == null) return;
        final NativeAdDetails details = sNativeAds.get(adId);
        if (details == null) return;
        activity.runOnUiThread(() -> {
            try {
                View proxy = ensureProxyView(activity, adId, details);
                proxy.performClick();
            } catch (Throwable ignored) {}
        });
    }
}
`;
  fs.writeFileSync(startIoPath, startIoJava, 'utf8');
  console.log('✅ OtakuStartIoManager.java تم ترقيته إلى V4 (تحميل مسبق للإعلان البيني + تشخيص الحالة + منع نافذة الخصوصية).');
}

function patchMainActivityJava() {
  const javaDir = path.join(androidMainDir, 'java');
  const mainActivityPath = findMainActivityJava(javaDir);
  if (!mainActivityPath) {
    console.log('ℹ️ لم يتم العثور على MainActivity.java بعد (سيتم تخطي ترقيته).');
    return;
  }

  const current = fs.readFileSync(mainActivityPath, 'utf8');
  const pkgMatch = current.match(/^package\s+([^;]+);/m);
  const packageName = pkgMatch?.[1]?.trim() || 'com.otakuhub.app';
  const targetDir = path.dirname(mainActivityPath);

  generateBackgroundSyncJobServiceJava(packageName, targetDir);
  generateStartIoManagerJava(packageName, targetDir);

  const storageHelperPath = path.join(targetDir, 'OtakuDownloadStorageHelper.java');
  const existingStorageHelper = fs.existsSync(storageHelperPath) ? fs.readFileSync(storageHelperPath, 'utf8') : '';
  if (!existingStorageHelper.includes('OTAKU_DL_STORAGE_V1')) {
    const storageHelperJava = `package ${packageName};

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
        s = s.replaceAll("[/\\\\\\\\:]+", " - ");
        s = s.replaceAll("[<>\\\"|?*\\\\x00-\\\\x1F\\\\x7F]", " ");
        s = s.replaceAll("\\\\s+", " ").trim();
        s = s.replaceAll("^[.\\\\s]+|[.\\\\s]+$", "");
        if (s.isEmpty() || ".".equals(s) || "..".equals(s)) {
            s = fallback;
        }
        if (s.length() > 80) {
            s = s.substring(0, 80).replaceAll("[.\\\\s-]+$", "").trim();
            if (s.isEmpty()) s = fallback;
        }
        return s;
    }

    public static String sanitizeRelativePathNative(String relativeDir) {
        if (relativeDir == null || relativeDir.trim().isEmpty()) {
            return "اوتاكو MOD";
        }
        String[] rawParts = relativeDir.replace('\\\\', '/').split("/");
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
`;
    fs.writeFileSync(storageHelperPath, storageHelperJava, 'utf8');
    console.log('✅ OtakuDownloadStorageHelper.java جاهز.');
  }

  const dlServicePath = path.join(targetDir, 'OtakuDownloadForegroundService.java');
  const existingDlService = fs.existsSync(dlServicePath) ? fs.readFileSync(dlServicePath, 'utf8') : '';
  if (!existingDlService.includes('OTAKU_DL_FG_V3')) {
    const dlServiceJava = `package ${packageName};

// OTAKU_DL_FG_V3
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
            if (st == null) return "{\\"status\\":\\"unknown\\"}";
            return serializeJobState(st).toString();
        } catch (Throwable ignored) {
            return "{\\"status\\":\\"unknown\\"}";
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
            return "{\\"status\\":\\"unknown\\"}";
        } catch (Throwable ignored) {
            return "{\\"status\\":\\"unknown\\"}";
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
            return "{\\"exists\\":false}";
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
            return "{\\"tempPartsBytes\\":0,\\"cacheDirBytes\\":0}";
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
            return "{\\"ok\\":false,\\"freedBytes\\":0}";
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
        openIntent.putExtra("otakuNotificationExtra", "{\\"linkTo\\":\\"downloads\\"}");
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) piFlags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent pi = PendingIntent.getActivity(this, DL_FG_NOTIF_ID, openIntent, piFlags);

        NotificationCompat.Builder fgBuilder = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(smallIconRes)
            .setColor(0xFFFF1744)
            .setSubText("اوتاكو MOD • التنزيل بالخلفية")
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
        acquireLocks();
        return START_STICKY;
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
        for (DlJobState st : JOBS_BY_KEY.values()) {
            if ("downloading".equals(st.status)) {
                st.deleteOnStop.set(false);
                st.paused.set(true);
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
`;
    fs.writeFileSync(dlServicePath, dlServiceJava, 'utf8');
    console.log('✅ OtakuDownloadForegroundService.java تم إنشاؤه لدعم التنزيل بالخلفية والاستئناف التلقائي.');
  }

  if (current.includes('MOD_NATIVE_BRIDGE_V18')) {
    let patchedExisting = current;
    if (!patchedExisting.includes('OtakuStartIoManager.init(this)')) {
      patchedExisting = patchedExisting.replace(
        'OtakuBackgroundSyncJobService.syncScheduleFromPrefs(this);',
        'OtakuBackgroundSyncJobService.syncScheduleFromPrefs(this);\n        OtakuStartIoManager.init(this);'
      );
    }
    if (!patchedExisting.includes('public boolean configureStartIo(')) {
      const consentBlock = patchedExisting.includes('public boolean setStartIoUserConsent(')
        ? ''
        : `        @JavascriptInterface\n        public boolean setStartIoUserConsent(boolean enabled) {\n            return OtakuStartIoManager.setPersonalizedAdsConsent(MainActivity.this, enabled);\n        }\n\n        @JavascriptInterface\n        public boolean getStartIoUserConsent() {\n            return OtakuStartIoManager.isPersonalizedAdsEnabled(MainActivity.this);\n        }\n\n`;
      patchedExisting = patchedExisting.replace(
        'public class AndroidNativeBridge {',
        `public class AndroidNativeBridge {\n${consentBlock}        @JavascriptInterface\n        public boolean configureStartIo(String configJson) {\n            return OtakuStartIoManager.configure(MainActivity.this, configJson);\n        }\n\n        @JavascriptInterface\n        public boolean showStartIoAppOpen() {\n            return OtakuStartIoManager.showAppOpenOncePerDay(MainActivity.this);\n        }\n\n        @JavascriptInterface\n        public boolean showStartIoInterstitial() {\n            return OtakuStartIoManager.showInterstitial(MainActivity.this);\n        }\n\n        @JavascriptInterface\n        public boolean showStartIoRewardedVideo() {\n            WebView wv = getBridge() != null ? getBridge().getWebView() : null;\n            return OtakuStartIoManager.showRewardedVideo(MainActivity.this, wv);\n        }\n\n        @JavascriptInterface\n        public boolean loadStartIoNativeAd() {\n            WebView wv = getBridge() != null ? getBridge().getWebView() : null;\n            return OtakuStartIoManager.loadNativeAd(MainActivity.this, wv);\n        }\n\n        @JavascriptInterface\n        public void trackStartIoNativeImpression(String adId) {\n            OtakuStartIoManager.trackNativeImpression(MainActivity.this, adId);\n        }\n\n        @JavascriptInterface\n        public void trackStartIoNativeClick(String adId) {\n            OtakuStartIoManager.trackNativeClick(MainActivity.this, adId);\n        }\n`
      );
    }
    if (!patchedExisting.includes('getSystemNightMode()')) {
      if (!patchedExisting.includes('import android.content.res.Configuration;')) {
        patchedExisting = patchedExisting.replace(
          'import android.content.SharedPreferences;',
          'import android.content.SharedPreferences;\nimport android.content.res.Configuration;'
        );
      }
      patchedExisting = patchedExisting.replace(
        'public class AndroidNativeBridge {',
        `public class AndroidNativeBridge {\n        @JavascriptInterface\n        public String getSystemNightMode() {\n            try {\n                int uiMode = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;\n                return uiMode == Configuration.UI_MODE_NIGHT_YES ? "dark" : "light";\n            } catch (Throwable ignored) {\n                return "dark";\n            }\n        }\n\n        @JavascriptInterface\n        public String getStartIoStatus() {\n            return OtakuStartIoManager.getStatusJson(MainActivity.this);\n        }\n`
      );
      if (!patchedExisting.includes('public void onConfigurationChanged(')) {
        patchedExisting = patchedExisting.replace(
          '@Override\n    public void onResume() {',
          `private void dispatchSystemThemeEvent() {\n        try {\n            WebView wv = getBridge() != null ? getBridge().getWebView() : null;\n            if (wv == null) return;\n            int uiMode = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;\n            final String mode = uiMode == Configuration.UI_MODE_NIGHT_YES ? "dark" : "light";\n            runOnUiThread(() -> {\n                try {\n                    wv.evaluateJavascript("window.dispatchEvent(new CustomEvent('otaku:system-theme-change',{detail:'" + mode + "'}));", null);\n                } catch (Throwable ignored) {}\n            });\n        } catch (Throwable ignored) {}\n    }\n\n    @Override\n    public void onConfigurationChanged(Configuration newConfig) {\n        super.onConfigurationChanged(newConfig);\n        dispatchSystemThemeEvent();\n    }\n\n    @Override\n    public void onResume() {`
        );
      }
    }
    if (patchedExisting !== current) {
      fs.writeFileSync(mainActivityPath, patchedExisting, 'utf8');
      console.log('✅ MainActivity.java تم تحديثه بربط Start.io الصامت وموافقة الإعلانات المخصصة والوضع التلقائي حسب النظام.');
    } else {
      console.log('ℹ️ MainActivity.java محدّث مسبقاً إلى MOD_NATIVE_BRIDGE_V18.');
    }
    return;
  }

  const upgradedJava = `package ${packageName};

// MOD_NATIVE_BRIDGE_V18
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.content.pm.ActivityInfo;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Rect;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Debug;
import android.os.Environment;
import android.os.PowerManager;
import android.os.Process;
import android.database.Cursor;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.FrameLayout;
import androidx.activity.OnBackPressedCallback;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.DisplayCutoutCompat;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import com.getcapacitor.BridgeWebViewClient;
import java.io.BufferedOutputStream;
import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.FileReader;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import org.json.JSONArray;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private static final int REQ_NOTIF_PERMISSION = 9101;
    private static final int REQ_STORAGE_PERMISSION = 9102;
    private static final int REQ_SAF_FOLDER = 9103;
    private static final String PREFS_DL_STORAGE = "otakumod_dl_prefs";
    private static final String KEY_SAF_TREE_URI = "saf_tree_uri";
    private static final String KEY_SAF_TREE_LABEL = "saf_tree_label";
    private static final String EXPECTED_PACKAGE = "com.otakuhub.app";
    private static final String STREAM_UA = OtakuDownloadStorageHelper.STREAM_UA;
    private final ExecutorService notifExecutor = Executors.newSingleThreadExecutor();
    private volatile String pendingNotificationExtraJson = null;
    private volatile String cachedIntegrityJson = null;
    private View customVideoView = null;
    private FrameLayout customVideoContainer = null;
    private WebChromeClient.CustomViewCallback customVideoCallback = null;
    private OnBackPressedCallback customVideoBackCallback = null;

    private static final String[] OWN_AD_ALLOWLIST_HOSTS = new String[] {
        "start.io", "startapp.com", "startapp.io", "startappservice.com",
        "startappnetwork.com", "startappexchange.com"
    };

    // Aggressive popunder, redirect, push-spam, and betting networks used by third-party video embed players
    private static final String[] ALWAYS_BLOCKED_POPUNDER_HOSTS = new String[] {
        "popads.net", "popcash.net", "popunder.net", "popmyads.com", "exoclick.com", "exoclick.net",
        "exosrv.com", "realsrv.com", "realsrv.net", "magsrv.com", "onclickalgo.com", "onclickads.net",
        "onclkds.com", "onclickmax.com", "onclickperformance.com", "pushwhy.com", "pushwelcome.com",
        "push-notifications.top", "trafficjunky.net", "trafficjunky.com", "trafficstars.com",
        "trafficfactory.biz", "juicyads.com", "tsyndicate.com", "syndicate.re", "adtng.com",
        "clickadu.com", "clickaine.com", "clickstar.me", "hilltopads.net", "hilltopads.com",
        "richads.com", "adspyglass.com", "plugrush.com", "bidvertiser.com", "galaksion.com",
        "evadav.com", "pushhouse.com", "pushame.com", "notix.io", "acscdn.com", "alwingulla.com",
        "in-page-push.com", "a-ads.com", "ad-maven.com", "admaven.com", "dolohen.com",
        "zfgloaded.com", "whoursie.com", "propu.sh", "deloton.com", "onmarshtompor.com",
        "zeroredirect.com", "adcash.com", "wpadmngr.com", "highcpmrevenuegate.com",
        "topcreativeformat.com", "effectivecpmrate.com", "jads.co", "bidgear.com",
        "ouo.io", "shorte.st", "shrinkme.io", "linkvertise.com",
        "bet365.com", "1xbet.com", "melbet.com", "mostbet.com", "parimatch.com", "batery.in"
    };

    // Additional ad networks blocked inside third-party video embed iframes (when Referer is an external host)
    // so our own app-origin sponsor frames (AdScriptRunner) and native Start.io SDK remain unaffected.
    private static final String[] EMBED_ONLY_BLOCKED_AD_HOSTS = new String[] {
        "doubleclick.net", "googlesyndication.com", "googleadservices.com", "adservice.google.com",
        "imasdk.googleapis.com", "adsterra.com", "highperformanceformat.com", "effectivegatecpm.com",
        "profitablecpmrate.com", "effectivecpm.com", "highcpmgate.com", "revenuecpmgate.com",
        "cloudatacdn.com", "propellerads.com", "monetag.com", "adskeeper.com", "mgid.com",
        "taboola.com", "outbrain.com", "outbrainimg.com", "bidswitch.net", "creativecdn.com",
        "smartadserver.com", "openx.net", "rubiconproject.com", "pubmatic.com", "criteo.com",
        "adform.net", "adsrvr.org", "adnxs.com", "yieldmo.com", "zedo.com", "vidstat.net",
        "histats.com", "an.yandex.ru", "mc.yandex.ru"
    };

    private static String extractHostLowerNative(String rawUrl) {
        if (rawUrl == null || rawUrl.trim().isEmpty()) return "";
        try {
            Uri uri = Uri.parse(rawUrl.trim());
            String host = uri != null ? uri.getHost() : null;
            return host != null ? host.toLowerCase(Locale.ROOT) : "";
        } catch (Throwable ignored) {
            return "";
        }
    }

    private static boolean hostMatchesAnyNative(String host, String[] domains) {
        if (host == null || host.isEmpty()) return false;
        for (String d : domains) {
            if (host.equals(d) || host.endsWith("." + d)) return true;
        }
        return false;
    }

    private static boolean isBlockedRedirectSchemeNative(String rawUrl) {
        if (rawUrl == null) return false;
        String lower = rawUrl.trim().toLowerCase(Locale.ROOT);
        return lower.startsWith("intent:")
            || lower.startsWith("market:")
            || lower.startsWith("tbopen:")
            || lower.startsWith("snssdk:")
            || lower.startsWith("whatsapp:")
            || lower.startsWith("tg:")
            || lower.startsWith("sms:")
            || lower.startsWith("tel:");
    }

    private static boolean isBlockedAdUrlNative(String rawUrl, String refererUrl) {
        if (rawUrl == null || rawUrl.trim().isEmpty()) return false;
        if (isBlockedRedirectSchemeNative(rawUrl)) return true;
        String host = extractHostLowerNative(rawUrl);
        if (host.isEmpty()) return false;
        // Never block our own Start.io SDK traffic
        if (hostMatchesAnyNative(host, OWN_AD_ALLOWLIST_HOSTS)) return false;
        if (hostMatchesAnyNative(host, ALWAYS_BLOCKED_POPUNDER_HOSTS)) return true;
        String refTrim = refererUrl != null ? refererUrl.trim() : "";
        boolean fromOwnAdFrame = refTrim.toLowerCase(Locale.ROOT).startsWith("https://mod.z-mod342.workers.dev/api/ads/");
        boolean fromExternalEmbed = !refTrim.isEmpty() && !isAppLocalOriginNative(refTrim) && !fromOwnAdFrame;
        if (fromExternalEmbed && hostMatchesAnyNative(host, EMBED_ONLY_BLOCKED_AD_HOSTS)) {
            return true;
        }
        return false;
    }

    private static boolean isAppLocalOriginNative(String rawUrl) {
        if (rawUrl == null || rawUrl.trim().isEmpty()) return true;
        String lower = rawUrl.trim().toLowerCase(Locale.ROOT);
        return lower.startsWith("https://localhost")
            || lower.startsWith("http://localhost")
            || lower.startsWith("http://127.0.0.1")
            || lower.startsWith("capacitor://")
            || lower.startsWith("file://")
            || lower.startsWith("about:blank")
            || lower.startsWith("data:")
            || lower.startsWith("blob:")
            || lower.startsWith("https://accounts.google.com/")
            || lower.contains(".firebaseapp.com/");
    }

    private final ConcurrentHashMap<String, OtakuDownloadStorageHelper.PublicDownloadSession> activePublicDownloads = new ConcurrentHashMap<>();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        try {
            if (!isAppDebuggableNative()) {
                WebView.setWebContentsDebuggingEnabled(false);
            }
        } catch (Throwable ignored) {}
        if (!verifyApkIntegrityOrBlock()) {
            return;
        }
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
        customVideoBackCallback = new OnBackPressedCallback(false) {
            @Override
            public void handleOnBackPressed() {
                exitCustomVideoFullscreen();
            }
        };
        getOnBackPressedDispatcher().addCallback(this, customVideoBackCallback);
        attachNativeBridgeAndCutoutListener();
        captureNotificationTapIntent(getIntent());
        OtakuBackgroundSyncJobService.syncScheduleFromPrefs(this);
        OtakuStartIoManager.init(this);
    }

    private boolean isAppDebuggableNative() {
        try {
            return (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        } catch (Throwable ignored) {
            return false;
        }
    }

    private String normalizeSha256Hex(String raw) {
        if (raw == null) return "";
        String cleaned = raw.replace(":", "").replace(" ", "").trim().toUpperCase(Locale.US);
        return cleaned.matches("^[0-9A-F]{64}$") ? cleaned : "";
    }

    private String computeCertSha256Hex(Signature sig) {
        if (sig == null) return "";
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(sig.toByteArray());
            StringBuilder sb = new StringBuilder(digest.length * 2);
            for (byte b : digest) {
                sb.append(String.format(Locale.US, "%02X", b & 0xff));
            }
            return sb.toString();
        } catch (Throwable ignored) {
            return "";
        }
    }

    private boolean matchesExpectedApkSignature(String expectedHex) {
        if (expectedHex == null || expectedHex.length() != 64) return true;
        try {
            PackageManager pm = getPackageManager();
            String pkg = getPackageName();
            byte[] expectedBytes = expectedHex.getBytes(StandardCharsets.UTF_8);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                PackageInfo info = pm.getPackageInfo(pkg, PackageManager.GET_SIGNING_CERTIFICATES);
                SigningInfo signingInfo = info != null ? info.signingInfo : null;
                if (signingInfo == null) return false;
                Signature[] sigs = signingInfo.hasMultipleSigners()
                    ? signingInfo.getApkContentsSigners()
                    : signingInfo.getSigningCertificateHistory();
                if (sigs == null || sigs.length == 0) return false;
                for (Signature sig : sigs) {
                    String currentHex = computeCertSha256Hex(sig);
                    if (currentHex.length() == 64 &&
                        MessageDigest.isEqual(currentHex.getBytes(StandardCharsets.UTF_8), expectedBytes)) {
                        return true;
                    }
                }
                return false;
            } else {
                @SuppressWarnings("deprecation")
                PackageInfo info = pm.getPackageInfo(pkg, PackageManager.GET_SIGNATURES);
                @SuppressWarnings("deprecation")
                Signature[] sigs = info != null ? info.signatures : null;
                if (sigs == null || sigs.length == 0) return false;
                for (Signature sig : sigs) {
                    String currentHex = computeCertSha256Hex(sig);
                    if (currentHex.length() == 64 &&
                        MessageDigest.isEqual(currentHex.getBytes(StandardCharsets.UTF_8), expectedBytes)) {
                        return true;
                    }
                }
                return false;
            }
        } catch (Throwable ignored) {
            return false;
        }
    }

    private boolean isDebuggerAttachedNative() {
        try {
            if (Debug.isDebuggerConnected() || Debug.waitingForDebugger()) {
                return true;
            }
        } catch (Throwable ignored) {}
        try (BufferedReader br = new BufferedReader(new FileReader("/proc/self/status"))) {
            String line;
            while ((line = br.readLine()) != null) {
                if (line.startsWith("TracerPid:")) {
                    String val = line.substring("TracerPid:".length()).trim();
                    int pid = Integer.parseInt(val);
                    return pid > 0;
                }
            }
        } catch (Throwable ignored) {}
        return false;
    }

    private boolean isRuntimeHookedNative() {
        try {
            Class.forName("de.robv.android.xposed.XposedBridge");
            return true;
        } catch (Throwable ignored) {}
        try (BufferedReader br = new BufferedReader(new FileReader("/proc/self/maps"))) {
            String line;
            while ((line = br.readLine()) != null) {
                String lower = line.toLowerCase(Locale.US);
                if (lower.contains("frida") ||
                    lower.contains("linjector") ||
                    lower.contains("xposed") ||
                    lower.contains("libsubstrate") ||
                    lower.contains("lsposed") ||
                    lower.contains("edxposed")) {
                    return true;
                }
            }
        } catch (Throwable ignored) {}
        return false;
    }

    private JSONObject evaluateApkIntegrity() {
        JSONObject result = new JSONObject();
        boolean isRelease = !BuildConfig.DEBUG;
        boolean pkgOk = EXPECTED_PACKAGE.equals(getPackageName());
        boolean debuggable = isAppDebuggableNative();
        String expectedCert = "";
        try {
            expectedCert = normalizeSha256Hex(BuildConfig.EXPECTED_CERT_SHA256);
        } catch (Throwable ignored) {}
        boolean enforceCert = isRelease && expectedCert.length() == 64;
        boolean certOk = !enforceCert || matchesExpectedApkSignature(expectedCert);
        boolean hooked = isRelease && isRuntimeHookedNative();
        boolean debuggerAttached = isRelease && isDebuggerAttachedNative();
        boolean ok = pkgOk && certOk && (!isRelease || !debuggable) && !hooked && !debuggerAttached;
        try {
            result.put("ok", ok);
            result.put("official", ok);
            result.put("pkgOk", pkgOk);
            result.put("certOk", certOk);
            result.put("debuggable", debuggable);
            result.put("hooked", hooked);
            result.put("debuggerAttached", debuggerAttached);
            result.put("release", isRelease);
        } catch (Throwable ignored) {}
        cachedIntegrityJson = result.toString();
        return result;
    }

    private boolean verifyApkIntegrityOrBlock() {
        JSONObject status = evaluateApkIntegrity();
        if (status.optBoolean("ok", true)) {
            return true;
        }
        try {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().stopLoading();
                getBridge().getWebView().setVisibility(View.GONE);
            }
        } catch (Throwable ignored) {}
        runOnUiThread(() -> {
            try {
                new AlertDialog.Builder(MainActivity.this)
                    .setTitle("تنبيه أمان")
                    .setMessage("تم اكتشاف نسخة غير رسمية أو معدّلة من تطبيق اوتاكو MOD. يرجى تثبيت النسخة الرسمية فقط للمتابعة بأمان.")
                    .setCancelable(false)
                    .setPositiveButton("إغلاق التطبيق", (dialog, which) -> {
                        try { finishAffinity(); } catch (Throwable ignored) {}
                        try { Process.killProcess(Process.myPid()); } catch (Throwable ignored) {}
                    })
                    .show();
            } catch (Throwable ignored) {
                try { finishAffinity(); } catch (Throwable ignored2) {}
                try { Process.killProcess(Process.myPid()); } catch (Throwable ignored2) {}
            }
        });
        return false;
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        captureNotificationTapIntent(intent);
    }

    private void dispatchSystemThemeEvent() {
        try {
            WebView wv = getBridge() != null ? getBridge().getWebView() : null;
            if (wv == null) return;
            int uiMode = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
            final String mode = uiMode == Configuration.UI_MODE_NIGHT_YES ? "dark" : "light";
            runOnUiThread(() -> {
                try {
                    wv.evaluateJavascript("window.dispatchEvent(new CustomEvent('otaku:system-theme-change',{detail:'" + mode + "'}));", null);
                } catch (Throwable ignored) {}
            });
        } catch (Throwable ignored) {}
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        dispatchSystemThemeEvent();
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
        dispatchSystemThemeEvent();
    }

    @Override
    public void onStop() {
        super.onStop();
        OtakuBackgroundSyncJobService.syncScheduleFromPrefs(this);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_STORAGE_PERMISSION || requestCode == REQ_NOTIF_PERMISSION) {
            dispatchPermissionSnapshotEvent();
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_SAF_FOLDER) {
            boolean granted = false;
            String label = "";
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                try {
                    Uri treeUri = data.getData();
                    int takeFlags = data.getFlags() & (Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                    if (takeFlags == 0) {
                        takeFlags = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
                    }
                    getContentResolver().takePersistableUriPermission(treeUri, takeFlags);
                    label = extractSafTreeLabel(treeUri);
                    SharedPreferences prefs = getSharedPreferences(PREFS_DL_STORAGE, Context.MODE_PRIVATE);
                    prefs.edit()
                        .putString(KEY_SAF_TREE_URI, treeUri.toString())
                        .putString(KEY_SAF_TREE_LABEL, label)
                        .apply();
                    granted = true;
                } catch (Throwable ignored) {}
            }
            dispatchSafFolderResultEvent(granted, label);
        }
    }

    @Override
    public void onDestroy() {
        try { notifExecutor.shutdownNow(); } catch (Throwable ignored) {}
        super.onDestroy();
    }

    private void exitCustomVideoFullscreen() {
        runOnUiThread(() -> {
            try {
                if (customVideoContainer != null) {
                    ViewGroup decorView = (ViewGroup) getWindow().getDecorView();
                    decorView.removeView(customVideoContainer);
                    customVideoContainer = null;
                }
                customVideoView = null;
                if (customVideoCallback != null) {
                    try { customVideoCallback.onCustomViewHidden(); } catch (Throwable ignored) {}
                    customVideoCallback = null;
                }
                if (customVideoBackCallback != null) {
                    customVideoBackCallback.setEnabled(false);
                }
                WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
                if (controller != null) {
                    controller.show(WindowInsetsCompat.Type.systemBars());
                }
                setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
                ViewCompat.requestApplyInsets(getWindow().getDecorView());
            } catch (Throwable ignored) {}
        });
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
                        settings.setSupportMultipleWindows(false);
                        settings.setJavaScriptCanOpenWindowsAutomatically(false);
                        settings.setMediaPlaybackRequiresUserGesture(false);
                    }
                    if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.LOLLIPOP) {
                        android.webkit.CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);
                    }
                } catch (Throwable ignored) {}

                webView.setWebChromeClient(new BridgeWebChromeClient(getBridge()) {
                    @Override
                    public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, android.os.Message resultMsg) {
                        return false;
                    }

                    @Override
                    public void onShowCustomView(View view, CustomViewCallback callback) {
                        if (view == null) {
                            if (callback != null) callback.onCustomViewHidden();
                            return;
                        }
                        if (customVideoView != null) {
                            if (callback != null) callback.onCustomViewHidden();
                            return;
                        }
                        runOnUiThread(() -> {
                            try {
                                customVideoView = view;
                                customVideoCallback = callback;
                                FrameLayout container = new FrameLayout(MainActivity.this);
                                container.setBackgroundColor(Color.BLACK);
                                container.addView(view, new FrameLayout.LayoutParams(
                                    ViewGroup.LayoutParams.MATCH_PARENT,
                                    ViewGroup.LayoutParams.MATCH_PARENT
                                ));
                                ViewGroup decorView = (ViewGroup) getWindow().getDecorView();
                                decorView.addView(container, new ViewGroup.LayoutParams(
                                    ViewGroup.LayoutParams.MATCH_PARENT,
                                    ViewGroup.LayoutParams.MATCH_PARENT
                                ));
                                customVideoContainer = container;
                                if (customVideoBackCallback != null) {
                                    customVideoBackCallback.setEnabled(true);
                                }
                                WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), decorView);
                                if (controller != null) {
                                    controller.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                                    controller.hide(WindowInsetsCompat.Type.systemBars());
                                }
                                setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR);
                            } catch (Throwable ignored) {}
                        });
                    }

                    @Override
                    public void onHideCustomView() {
                        exitCustomVideoFullscreen();
                    }
                });

                webView.setWebViewClient(new BridgeWebViewClient(getBridge()) {
                    private String getHeaderIgnoreCase(WebResourceRequest request, String name) {
                        try {
                            if (request == null || request.getRequestHeaders() == null) return "";
                            for (java.util.Map.Entry<String, String> entry : request.getRequestHeaders().entrySet()) {
                                if (entry.getKey() != null && entry.getKey().equalsIgnoreCase(name)) {
                                    return entry.getValue() != null ? entry.getValue() : "";
                                }
                            }
                        } catch (Throwable ignored) {}
                        return "";
                    }

                    @Override
                    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                        try {
                            String urlStr = request != null && request.getUrl() != null ? request.getUrl().toString() : "";
                            String refererStr = getHeaderIgnoreCase(request, "Referer");
                            if (isBlockedAdUrlNative(urlStr, refererStr)) {
                                return true;
                            }
                            if (request != null && request.isForMainFrame() && !isAppLocalOriginNative(urlStr)) {
                                return true;
                            }
                        } catch (Throwable ignored) {}
                        return super.shouldOverrideUrlLoading(view, request);
                    }

                    @Override
                    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                        try {
                            String urlStr = request != null && request.getUrl() != null ? request.getUrl().toString() : "";
                            String refererStr = getHeaderIgnoreCase(request, "Referer");
                            if (isBlockedAdUrlNative(urlStr, refererStr)) {
                                String lowerUrl = urlStr.toLowerCase(Locale.ROOT);
                                if (lowerUrl.contains(".js") && !lowerUrl.contains(".json")) {
                                    return new WebResourceResponse(
                                        "application/javascript",
                                        "utf-8",
                                        200,
                                        "OK",
                                        null,
                                        new ByteArrayInputStream("/* blocked */".getBytes(StandardCharsets.UTF_8))
                                    );
                                }
                                return new WebResourceResponse(
                                    "text/plain",
                                    "utf-8",
                                    204,
                                    "No Content",
                                    null,
                                    new ByteArrayInputStream("".getBytes(StandardCharsets.UTF_8))
                                );
                            }
                        } catch (Throwable ignored) {}
                        return super.shouldInterceptRequest(view, request);
                    }
                });

                webView.addJavascriptInterface(new AndroidNativeBridge(), "AndroidNativeBridge");
                new Thread(() -> {
                    try {
                        Thread.sleep(6000);
                        OtakuDownloadForegroundService.sweepOrphanPartFiles(getApplicationContext(), 72L * 3600L * 1000L, false);
                    } catch (Throwable ignored) {}
                }).start();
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
                            runOnUiThread(() -> launchDownloadManagerInternal(trimmed, "اوتاكو MOD", finalName, finalMime));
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

    private boolean isLocalContentOrFileUri(String rawUrl) {
        if (rawUrl == null) return false;
        try {
            Uri uri = Uri.parse(rawUrl.trim());
            String scheme = uri.getScheme();
            return scheme != null && ("content".equalsIgnoreCase(scheme) || "file".equalsIgnoreCase(scheme));
        } catch (Throwable ignored) {
            return false;
        }
    }

    private boolean launchExternalPlayerInternal(String url, String title, String mimeType) {
        try {
            boolean isHttp = isAllowedHttpUri(url);
            boolean isLocal = isLocalContentOrFileUri(url);
            if (!isHttp && !isLocal) return false;
            String safeUrl = url.trim();
            String safeMime = (mimeType != null && !mimeType.trim().isEmpty()) ? mimeType.trim() : "video/*";
            String safeTitle = (title != null && !title.trim().isEmpty()) ? title.trim() : "Anime MOD Video";

            Uri uri = Uri.parse(safeUrl);
            Intent videoIntent = new Intent(Intent.ACTION_VIEW);
            videoIntent.setDataAndType(uri, safeMime);
            videoIntent.putExtra("title", safeTitle);
            videoIntent.putExtra("Title", safeTitle);
            videoIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            if (isLocal) {
                videoIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            }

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
                if (isLocal) {
                    genericVideoIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                }
                List<ResolveInfo> genericHandlers = pm.queryIntentActivities(genericVideoIntent, PackageManager.MATCH_DEFAULT_ONLY);
                if (genericHandlers != null && !genericHandlers.isEmpty()) {
                    Intent chooser = Intent.createChooser(genericVideoIntent, "اختر مشغل الفيديو");
                    if (safeStartIntent(chooser)) return true;
                }
            }

            return isHttp && openUriInExternalBrowser(safeUrl);
        } catch (Throwable ignored) {
            return false;
        }
    }

    private static String sanitizePathSegmentNative(String raw, String fallback) {
        return OtakuDownloadStorageHelper.sanitizePathSegmentNative(raw, fallback);
    }

    private static String sanitizeRelativePathNative(String relativeDir) {
        return OtakuDownloadStorageHelper.sanitizeRelativePathNative(relativeDir);
    }

    private static String sanitizeFileNameNative(String filename, String fallback) {
        return OtakuDownloadStorageHelper.sanitizeFileNameNative(filename, fallback);
    }

    private boolean enqueueSystemDownloadInternal(String url, String relativeDir, String filename, String mimeType) {
        try {
            if (!isAllowedHttpUri(url)) return false;
            String safeName = sanitizeFileNameNative(filename, "AnimeMOD-Episode.mp4");
            if (!safeName.contains(".")) safeName += ".mp4";
            String cleanRelDir = sanitizeRelativePathNative(relativeDir);
            String subPath = cleanRelDir + "/" + safeName;

            DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
            if (dm == null) return false;

            DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url.trim()));
            req.setTitle(safeName);
            req.setDescription("اوتاكو MOD • " + cleanRelDir);
            if (mimeType != null && !mimeType.trim().isEmpty()) {
                req.setMimeType(mimeType.trim());
            }
            req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            try {
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
                    File pubDownloads = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                    File targetDir = new File(pubDownloads, cleanRelDir);
                    if (!targetDir.exists()) {
                        targetDir.mkdirs();
                    }
                }
                req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, subPath);
            } catch (Throwable dirErr) {
                req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, "اوتاكو MOD/" + safeName);
            }
            req.allowScanningByMediaScanner();
            dm.enqueue(req);
            return true;
        } catch (Throwable ignored) {
            return false;
        }
    }

    private boolean launchDownloadManagerInternal(String url, String relativeDir, String filename, String mimeType) {
        try {
            if (!isAllowedHttpUri(url)) return false;
            String safeUrl = url.trim();
            String safeName = sanitizeFileNameNative(filename, "AnimeMOD-Episode.mp4");
            String safeMime = (mimeType != null && !mimeType.trim().isEmpty()) ? mimeType.trim() : "video/mp4";
            String cleanRelDir = sanitizeRelativePathNative(relativeDir);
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

            // Fallback to Android system DownloadManager saving inside Downloads/<App>/<Section>/<Work>/
            if (enqueueSystemDownloadInternal(safeUrl, cleanRelDir, safeName, safeMime)) {
                return true;
            }

            // Last fallback: external browser
            return openUriInExternalBrowser(safeUrl);
        } catch (Throwable ignored) {
            return false;
        }
    }

    private String extractSafTreeLabel(Uri treeUri) {
        return OtakuDownloadStorageHelper.extractSafTreeLabel(treeUri);
    }

    private Uri getPersistedSafTreeUri() {
        return OtakuDownloadStorageHelper.getPersistedSafTreeUri(this);
    }

    private OtakuDownloadStorageHelper.PublicDownloadSession openPublicDownloadSessionInternal(String relativeDir, String filename, String mimeType) throws Exception {
        return OtakuDownloadStorageHelper.openPublicDownloadSessionInternal(this, relativeDir, filename, mimeType);
    }

    private String finalizePublicDownloadSessionInternal(OtakuDownloadStorageHelper.PublicDownloadSession session) throws Exception {
        return OtakuDownloadStorageHelper.finalizePublicDownloadSessionInternal(this, session);
    }

    private void abortPublicDownloadSessionInternal(OtakuDownloadStorageHelper.PublicDownloadSession session) {
        OtakuDownloadStorageHelper.abortPublicDownloadSessionInternal(this, session);
    }

    private String buildPermissionsSnapshotJson() {
        String notif = "granted";
        String storage = "granted";
        boolean safTreeGranted = false;
        String safTreeLabel = "";
        try {
            if (Build.VERSION.SDK_INT >= 33) {
                notif = ContextCompat.checkSelfPermission(MainActivity.this, "android.permission.POST_NOTIFICATIONS") == PackageManager.PERMISSION_GRANTED
                    ? "granted"
                    : "denied";
            }
            if (Build.VERSION.SDK_INT > Build.VERSION_CODES.Q) {
                storage = "granted";
            } else {
                boolean hasWrite = ContextCompat.checkSelfPermission(MainActivity.this, "android.permission.WRITE_EXTERNAL_STORAGE") == PackageManager.PERMISSION_GRANTED;
                boolean hasRead = ContextCompat.checkSelfPermission(MainActivity.this, "android.permission.READ_EXTERNAL_STORAGE") == PackageManager.PERMISSION_GRANTED;
                storage = (hasWrite && hasRead) ? "granted" : "denied";
            }
            Uri treeUri = getPersistedSafTreeUri();
            if (treeUri != null) {
                safTreeGranted = true;
                safTreeLabel = getSharedPreferences(PREFS_DL_STORAGE, Context.MODE_PRIVATE)
                    .getString(KEY_SAF_TREE_LABEL, extractSafTreeLabel(treeUri));
            }
        } catch (Throwable ignored) {}

        try {
            JSONObject obj = new JSONObject();
            obj.put("notifications", notif);
            obj.put("storage", storage);
            obj.put("sdkInt", Build.VERSION.SDK_INT);
            obj.put("safTreeGranted", safTreeGranted);
            obj.put("safTreeLabel", safTreeLabel);
            return obj.toString();
        } catch (Throwable ignored) {
            return "{\\"notifications\\":\\"" + notif + "\\",\\"storage\\":\\"" + storage + "\\",\\"sdkInt\\":" + Build.VERSION.SDK_INT + ",\\"safTreeGranted\\":false,\\"safTreeLabel\\":\\"\\"}";
        }
    }

    private void dispatchPermissionSnapshotEvent() {
        try {
            if (getBridge() == null || getBridge().getWebView() == null) return;
            final WebView webView = getBridge().getWebView();
            final String snap = buildPermissionsSnapshotJson();
            final String js = "(function(){try{window.dispatchEvent(new CustomEvent('otaku-native-permission-result',{detail:" + snap + "}));}catch(e){}})();";
            webView.post(() -> {
                try {
                    if (!isFinishing() && !isDestroyed()) {
                        webView.evaluateJavascript(js, null);
                    }
                } catch (Throwable ignored) {}
            });
        } catch (Throwable ignored) {}
    }

    private void dispatchSafFolderResultEvent(boolean granted, String label) {
        try {
            if (getBridge() == null || getBridge().getWebView() == null) return;
            final WebView webView = getBridge().getWebView();
            JSONObject obj = new JSONObject();
            obj.put("granted", granted);
            obj.put("label", label != null ? label : "");
            final String js = "(function(){try{window.dispatchEvent(new CustomEvent('otaku-native-saf-folder-result',{detail:" + obj.toString() + "}));}catch(e){}})();";
            webView.post(() -> {
                try {
                    if (!isFinishing() && !isDestroyed()) {
                        webView.evaluateJavascript(js, null);
                    }
                } catch (Throwable ignored) {}
            });
        } catch (Throwable ignored) {}
    }

    public class AndroidNativeBridge {
        @JavascriptInterface
        public boolean setStartIoUserConsent(boolean enabled) {
            return OtakuStartIoManager.setPersonalizedAdsConsent(MainActivity.this, enabled);
        }

        @JavascriptInterface
        public boolean getStartIoUserConsent() {
            return OtakuStartIoManager.isPersonalizedAdsEnabled(MainActivity.this);
        }

        @JavascriptInterface
        public String getSystemNightMode() {
            try {
                int uiMode = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
                return uiMode == Configuration.UI_MODE_NIGHT_YES ? "dark" : "light";
            } catch (Throwable ignored) {
                return "dark";
            }
        }

        @JavascriptInterface
        public String getStartIoStatus() {
            return OtakuStartIoManager.getStatusJson(MainActivity.this);
        }

        @JavascriptInterface
        public boolean configureStartIo(String configJson) {
            return OtakuStartIoManager.configure(MainActivity.this, configJson);
        }

        @JavascriptInterface
        public boolean showStartIoAppOpen() {
            return OtakuStartIoManager.showAppOpenOncePerDay(MainActivity.this);
        }

        @JavascriptInterface
        public boolean showStartIoInterstitial() {
            return OtakuStartIoManager.showInterstitial(MainActivity.this);
        }

        @JavascriptInterface
        public boolean showStartIoRewardedVideo() {
            WebView wv = getBridge() != null ? getBridge().getWebView() : null;
            return OtakuStartIoManager.showRewardedVideo(MainActivity.this, wv);
        }

        @JavascriptInterface
        public boolean loadStartIoNativeAd() {
            WebView wv = getBridge() != null ? getBridge().getWebView() : null;
            return OtakuStartIoManager.loadNativeAd(MainActivity.this, wv);
        }

        @JavascriptInterface
        public void trackStartIoNativeImpression(String adId) {
            OtakuStartIoManager.trackNativeImpression(MainActivity.this, adId);
        }

        @JavascriptInterface
        public void trackStartIoNativeClick(String adId) {
            OtakuStartIoManager.trackNativeClick(MainActivity.this, adId);
        }

        @JavascriptInterface
        public boolean openExternalPlayer(String url, String title, String mimeType) {
            final boolean[] ok = new boolean[] { false };
            try {
                if (isAllowedHttpUri(url) || isLocalContentOrFileUri(url)) {
                    ok[0] = true;
                    runOnUiThread(() -> launchExternalPlayerInternal(url, title, mimeType));
                }
            } catch (Throwable ignored) {}
            return ok[0];
        }

        @JavascriptInterface
        public boolean openDownloadManager(String url, String filename, String mimeType) {
            return openDownloadManagerInDir(url, "اوتاكو MOD", filename, mimeType);
        }

        @JavascriptInterface
        public boolean openDownloadManagerInDir(String url, String relativeDir, String filename, String mimeType) {
            final boolean[] ok = new boolean[] { false };
            try {
                if (isAllowedHttpUri(url)) {
                    ok[0] = true;
                    runOnUiThread(() -> launchDownloadManagerInternal(url, relativeDir, filename, mimeType));
                }
            } catch (Throwable ignored) {}
            return ok[0];
        }

        @JavascriptInterface
        public boolean enqueueSystemDownload(String url, String filename, String mimeType) {
            return enqueueSystemDownloadInDir(url, "اوتاكو MOD", filename, mimeType);
        }

        @JavascriptInterface
        public boolean enqueueSystemDownloadInDir(String url, String relativeDir, String filename, String mimeType) {
            return isAllowedHttpUri(url) && enqueueSystemDownloadInternal(url, relativeDir, filename, mimeType);
        }

        @JavascriptInterface
        public boolean openDownloadFolder(String relativeDir) {
            final boolean[] launched = new boolean[] { false };
            final String cleanRelDir = sanitizeRelativePathNative(relativeDir);
            final String fullRelativePath = Environment.DIRECTORY_DOWNLOADS + "/" + cleanRelDir;
            try {
                if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.Q) {
                    File pub = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                    File targetDir = new File(pub, cleanRelDir);
                    if (!targetDir.exists()) targetDir.mkdirs();
                }
                PackageManager pm = getPackageManager();
                String[] docIds = new String[] {
                    "primary:" + fullRelativePath,
                    "primary:" + Environment.DIRECTORY_DOWNLOADS
                };
                for (String docId : docIds) {
                    Uri docUri = Uri.parse("content://com.android.externalstorage.documents/document/" + Uri.encode(docId));
                    Intent folderIntent = new Intent(Intent.ACTION_VIEW);
                    folderIntent.setDataAndType(docUri, "vnd.android.document/directory");
                    folderIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    if (folderIntent.resolveActivity(pm) != null) {
                        runOnUiThread(() -> safeStartIntent(folderIntent));
                        launched[0] = true;
                        return true;
                    }
                }
                Intent dmIntent = new Intent(DownloadManager.ACTION_VIEW_DOWNLOADS);
                dmIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                if (dmIntent.resolveActivity(pm) != null) {
                    runOnUiThread(() -> safeStartIntent(dmIntent));
                    launched[0] = true;
                    return true;
                }
            } catch (Throwable ignored) {}
            return launched[0];
        }

        @JavascriptInterface
        public String startNativePublicUrlDownload(String url, String relativeDir, String filename, String mimeType) {
            return startNativePublicUrlDownloadV2(UUID.randomUUID().toString(), url, "", relativeDir, filename, mimeType, 4);
        }

        @JavascriptInterface
        public String startNativePublicUrlDownloadV2(String jobKey, String url, String referer, String relativeDir, String filename, String mimeType, int requestedConnections) {
            return OtakuDownloadForegroundService.enqueueDirectDownload(
                MainActivity.this, jobKey, url, referer, relativeDir, filename, mimeType, requestedConnections
            );
        }

        @JavascriptInterface
        public String startNativeHlsDownload(String jobKey, String segmentUrlsJson, String referer, String relativeDir, String filename, String mimeType, int requestedConnections, long estimatedTotalBytes) {
            return OtakuDownloadForegroundService.enqueueHlsDownload(
                MainActivity.this, jobKey, segmentUrlsJson, referer, relativeDir, filename, mimeType, requestedConnections, estimatedTotalBytes
            );
        }

        @JavascriptInterface
        public String getNativePublicUrlDownloadStatus(String jobId) {
            return OtakuDownloadForegroundService.getStatusByIdJson(jobId);
        }

        @JavascriptInterface
        public String getNativeJobStatusByKey(String jobKey) {
            return OtakuDownloadForegroundService.getStatusByKeyJson(MainActivity.this, jobKey);
        }

        @JavascriptInterface
        public String getAllNativeDownloadStatuses() {
            return OtakuDownloadForegroundService.getAllStatusesJson();
        }

        @JavascriptInterface
        public boolean pauseNativePublicUrlDownload(String jobId) {
            return OtakuDownloadForegroundService.pauseById(jobId);
        }

        @JavascriptInterface
        public boolean pauseNativeJobByKey(String jobKey) {
            return OtakuDownloadForegroundService.pauseByKey(jobKey);
        }

        @JavascriptInterface
        public boolean cancelNativePublicUrlDownloadWithDelete(String jobId, boolean deletePart) {
            return OtakuDownloadForegroundService.cancelById(jobId, deletePart);
        }

        @JavascriptInterface
        public boolean cancelNativeJobByKey(String jobKey, boolean deletePart) {
            return OtakuDownloadForegroundService.cancelByKey(jobKey, deletePart);
        }

        @JavascriptInterface
        public boolean cancelNativePublicUrlDownload(String jobId) {
            return cancelNativePublicUrlDownloadWithDelete(jobId, true);
        }

        @JavascriptInterface
        public String getNativePartProgress(String jobKey) {
            return OtakuDownloadForegroundService.getPartProgressJson(MainActivity.this, jobKey);
        }

        @JavascriptInterface
        public boolean deleteNativePart(String jobKey) {
            return OtakuDownloadForegroundService.deletePartFiles(MainActivity.this, jobKey);
        }

        @JavascriptInterface
        public String getNativeStorageBreakdown() {
            return OtakuDownloadForegroundService.getStorageBreakdownJson(MainActivity.this);
        }

        @JavascriptInterface
        public String sweepNativeOrphanParts() {
            return OtakuDownloadForegroundService.sweepOrphanPartFiles(MainActivity.this, 48L * 3600L * 1000L, false);
        }

        @JavascriptInterface
        public String clearNativeTransientStorage() {
            String res = OtakuDownloadForegroundService.sweepOrphanPartFiles(MainActivity.this, 0L, true);
            runOnUiThread(() -> {
                try {
                    if (getBridge() != null && getBridge().getWebView() != null) {
                        getBridge().getWebView().clearCache(true);
                    }
                } catch (Throwable ignored) {}
            });
            return res;
        }

        @JavascriptInterface
        public boolean isPublicDownloadsReady() {
            return true;
        }

        @JavascriptInterface
        public String beginPublicDownloadFile(String relativeDir, String filename, String mimeType) {
            JSONObject res = new JSONObject();
            try {
                String sessionId = UUID.randomUUID().toString();
                OtakuDownloadStorageHelper.PublicDownloadSession session = openPublicDownloadSessionInternal(relativeDir, filename, mimeType);
                activePublicDownloads.put(sessionId, session);
                res.put("ok", true);
                res.put("sessionId", sessionId);
                res.put("displayPath", session.displayPath);
                return res.toString();
            } catch (Throwable err) {
                try {
                    res.put("ok", false);
                    res.put("error", String.valueOf(err.getMessage()));
                } catch (Throwable ignored) {}
                return res.toString();
            }
        }

        @JavascriptInterface
        public boolean appendPublicDownloadChunk(String sessionId, String base64Chunk) {
            if (sessionId == null || base64Chunk == null) return false;
            OtakuDownloadStorageHelper.PublicDownloadSession session = activePublicDownloads.get(sessionId);
            if (session == null || session.out == null) return false;
            try {
                byte[] bytes = Base64.decode(base64Chunk, Base64.DEFAULT);
                session.out.write(bytes);
                return true;
            } catch (Throwable ignored) {
                return false;
            }
        }

        @JavascriptInterface
        public String finishPublicDownloadFile(String sessionId) {
            JSONObject res = new JSONObject();
            if (sessionId == null) {
                try { res.put("ok", false); } catch (Throwable ignored) {}
                return res.toString();
            }
            OtakuDownloadStorageHelper.PublicDownloadSession session = activePublicDownloads.remove(sessionId);
            if (session == null) {
                try { res.put("ok", false); } catch (Throwable ignored) {}
                return res.toString();
            }
            try {
                String uriStr = finalizePublicDownloadSessionInternal(session);
                if (!uriStr.isEmpty()) res.put("uri", uriStr);
                res.put("ok", true);
                res.put("displayPath", session.displayPath);
                return res.toString();
            } catch (Throwable err) {
                try {
                    res.put("ok", false);
                    res.put("error", String.valueOf(err.getMessage()));
                } catch (Throwable ignored) {}
                return res.toString();
            }
        }

        @JavascriptInterface
        public void abortPublicDownloadFile(String sessionId) {
            if (sessionId == null) return;
            OtakuDownloadStorageHelper.PublicDownloadSession session = activePublicDownloads.remove(sessionId);
            abortPublicDownloadSessionInternal(session);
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
                    if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.Q) {
                        boolean needRead = ContextCompat.checkSelfPermission(MainActivity.this, "android.permission.READ_EXTERNAL_STORAGE") != PackageManager.PERMISSION_GRANTED;
                        boolean needWrite = ContextCompat.checkSelfPermission(MainActivity.this, "android.permission.WRITE_EXTERNAL_STORAGE") != PackageManager.PERMISSION_GRANTED;
                        if (needRead || needWrite) {
                            ActivityCompat.requestPermissions(
                                MainActivity.this,
                                new String[]{
                                    "android.permission.READ_EXTERNAL_STORAGE",
                                    "android.permission.WRITE_EXTERNAL_STORAGE"
                                },
                                REQ_STORAGE_PERMISSION
                            );
                            return;
                        }
                    }
                    dispatchPermissionSnapshotEvent();
                } catch (Throwable ignored) {
                    dispatchPermissionSnapshotEvent();
                }
            });
        }

        @JavascriptInterface
        public boolean requestSafDownloadFolder() {
            try {
                runOnUiThread(() -> {
                    try {
                        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
                        intent.addFlags(
                            Intent.FLAG_GRANT_READ_URI_PERMISSION
                            | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                            | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
                            | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION
                        );
                        startActivityForResult(intent, REQ_SAF_FOLDER);
                    } catch (Throwable ignored) {
                        dispatchSafFolderResultEvent(false, "");
                    }
                });
                return true;
            } catch (Throwable ignored) {
                return false;
            }
        }

        @JavascriptInterface
        public String getSafDownloadFolderLabel() {
            try {
                if (getPersistedSafTreeUri() == null) return "";
                return getSharedPreferences(PREFS_DL_STORAGE, Context.MODE_PRIVATE)
                    .getString(KEY_SAF_TREE_LABEL, "مجلد التنزيلات");
            } catch (Throwable ignored) {
                return "";
            }
        }

        @JavascriptInterface
        public String getPermissionsSnapshot() {
            return buildPermissionsSnapshotJson();
        }

        @JavascriptInterface
        public String getIntegritySnapshot() {
            try {
                return evaluateApkIntegrity().toString();
            } catch (Throwable ignored) {
                return "{}";
            }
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
                final String tag = obj.optString("tag", "").trim();
                final String title = obj.optString("title", "اوتاكو MOD");
                final String body = obj.optString("body", "");
                final String channelId = obj.optString("channelId", "animemod_alerts");
                final String imageUrl = obj.optString("imageUrl", "").trim();
                final String extraJson = (obj.has("extra") && !obj.isNull("extra"))
                    ? String.valueOf(obj.get("extra"))
                    : "";

                notifExecutor.execute(() -> showRichNotificationInternal(notifId, tag, title, body, channelId, imageUrl, extraJson));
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

        @JavascriptInterface
        public boolean syncBackgroundConfig(String configJson) {
            try {
                if (configJson == null || configJson.trim().isEmpty()) return false;
                SharedPreferences prefs = getSharedPreferences(OtakuBackgroundSyncJobService.PREFS_CONFIG, Context.MODE_PRIVATE);
                prefs.edit().putString("config_json", configJson).apply();

                JSONObject cfg = new JSONObject(configJson);
                SharedPreferences statePrefs = getSharedPreferences(OtakuBackgroundSyncJobService.PREFS_STATE, Context.MODE_PRIVATE);
                mergeKnownKeysIntoState(statePrefs, "known_episodes", cfg.optJSONArray("knownEpisodeKeys"), 160);
                mergeKnownKeysIntoState(statePrefs, "known_manga", cfg.optJSONArray("knownMangaKeys"), 160);
                mergeKnownKeysIntoState(statePrefs, "known_globals", cfg.optJSONArray("knownGlobalKeys"), 80);
                mergeKnownKeysIntoState(statePrefs, "sent_keys", cfg.optJSONArray("sentSystemKeys"), 180);

                OtakuBackgroundSyncJobService.syncScheduleFromPrefs(MainActivity.this);
                return true;
            } catch (Throwable ignored) {
                return false;
            }
        }

        @JavascriptInterface
        public String getBackgroundSyncStatus() {
            try {
                boolean scheduled = OtakuBackgroundSyncJobService.isJobScheduled(MainActivity.this);
                SharedPreferences statePrefs = getSharedPreferences(OtakuBackgroundSyncJobService.PREFS_STATE, Context.MODE_PRIVATE);
                long lastRun = statePrefs.getLong("last_run_at", 0L);
                String lastResult = statePrefs.getString("last_result", "");
                JSONObject res = new JSONObject();
                res.put("scheduled", scheduled);
                res.put("lastRunAt", lastRun);
                res.put("lastResult", lastResult);
                return res.toString();
            } catch (Throwable ignored) {
                return "{\\"scheduled\\":false,\\"lastRunAt\\":0,\\"lastResult\\":\\"\\"}";
            }
        }

        @JavascriptInterface
        public boolean showDownloadProgressNotification(String payloadJson) {
            try {
                if (payloadJson == null || payloadJson.trim().isEmpty()) return false;
                if (Build.VERSION.SDK_INT >= 33 &&
                    ContextCompat.checkSelfPermission(MainActivity.this, "android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) {
                    return false;
                }
                final JSONObject obj = new JSONObject(payloadJson);
                final int notifId = obj.optInt("id", 980001);
                final String title = obj.optString("title", "جاري التنزيل...");
                final String body = obj.optString("body", "");
                final int progress = Math.max(0, Math.min(100, obj.optInt("progress", 0)));
                final boolean indeterminate = obj.optBoolean("indeterminate", false);
                final boolean ongoing = obj.optBoolean("ongoing", false);
                final String stage = obj.optString("stage", ongoing ? "downloading" : "completed");
                final boolean silent = obj.optBoolean("silent", true);
                final boolean autoCancel = obj.optBoolean("autoCancel", !ongoing);
                final String channelId = obj.optString(
                    "channelId",
                    (ongoing || "paused".equals(stage)) ? "animemod_downloads_progress_v2" : "animemod_downloads"
                );
                final String extraJson = (obj.has("extra") && !obj.isNull("extra"))
                    ? String.valueOf(obj.get("extra"))
                    : "";

                notifExecutor.execute(() -> showDownloadProgressNotificationInternal(
                    notifId, stage, title, body, progress, indeterminate, ongoing, silent, autoCancel, channelId, extraJson
                ));
                return true;
            } catch (Throwable ignored) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean cancelDownloadNotification(int notifId) {
            try {
                NotificationManagerCompat nm = NotificationManagerCompat.from(MainActivity.this);
                nm.cancel(notifId);
                nm.cancel("otaku_dl_" + notifId, notifId);
                return true;
            } catch (Throwable ignored) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean isIgnoringBatteryOptimizations() {
            try {
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                return pm != null && pm.isIgnoringBatteryOptimizations(getPackageName());
            } catch (Throwable ignored) {
                return true;
            }
        }

        @JavascriptInterface
        public boolean requestIgnoreBatteryOptimizations() {
            try {
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return false;
                final boolean[] launched = new boolean[] { false };
                runOnUiThread(() -> {
                    try {
                        Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                        intent.setData(Uri.parse("package:" + getPackageName()));
                        if (!safeStartIntent(intent)) {
                            Intent fallback = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                            safeStartIntent(fallback);
                        }
                    } catch (Throwable ignored) {}
                });
                launched[0] = true;
                return launched[0];
            } catch (Throwable ignored) {
                return false;
            }
        }
    }

    private static void mergeKnownKeysIntoState(SharedPreferences statePrefs, String stateKey, JSONArray incoming, int maxCount) {
        if (incoming == null || incoming.length() == 0) return;
        try {
            JSONArray existing = new JSONArray(statePrefs.getString(stateKey, "[]"));
            List<String> merged = new ArrayList<>();
            Set<String> seen = new HashSet<>();
            for (int i = 0; i < existing.length(); i++) {
                String v = existing.optString(i, "");
                if (!v.isEmpty() && seen.add(v)) merged.add(v);
            }
            for (int i = 0; i < incoming.length(); i++) {
                String v = incoming.optString(i, "");
                if (!v.isEmpty() && seen.add(v)) merged.add(v);
            }
            int start = Math.max(0, merged.size() - maxCount);
            JSONArray out = new JSONArray();
            for (int i = start; i < merged.size(); i++) out.put(merged.get(i));
            statePrefs.edit().putString(stateKey, out.toString()).apply();
        } catch (Throwable ignored) {}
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
            if ("animemod_downloads_progress_v2".equals(channelId)) {
                try { nm.deleteNotificationChannel("animemod_downloads_progress"); } catch (Throwable ignored) {}
            }
            if (nm.getNotificationChannel(channelId) != null) return;
            String label = "تنبيهات اوتاكو MOD";
            int importance = NotificationManager.IMPORTANCE_HIGH;
            if ("animemod_episodes".equals(channelId)) label = "الحلقات والفصول الجديدة";
            else if ("animemod_social".equals(channelId)) label = "الردود والتفاعلات";
            else if ("animemod_system".equals(channelId)) label = "إعلانات النظام والبطولات";
            else if ("animemod_downloads".equals(channelId)) label = "حالة التنزيلات";
            else if ("animemod_downloads_progress_v2".equals(channelId) || "animemod_downloads_progress".equals(channelId)) {
                label = "شريط تقدم التنزيلات الحية";
                importance = NotificationManager.IMPORTANCE_DEFAULT;
            } else if ("animemod_bg_monitor".equals(channelId)) {
                label = "المزامنة الخفيفة بالخلفية";
                importance = NotificationManager.IMPORTANCE_MIN;
            }
            NotificationChannel ch = new NotificationChannel(channelId, label, importance);
            if ("animemod_downloads_progress_v2".equals(channelId) || "animemod_downloads_progress".equals(channelId) || "animemod_bg_monitor".equals(channelId)) {
                ch.enableVibration(false);
                ch.setSound(null, null);
                ch.setShowBadge(false);
            } else {
                ch.enableVibration(!"animemod_downloads".equals(channelId));
            }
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

                byte[] bytes;
                try (InputStream in = conn.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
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
                    bytes = out.toByteArray();
                }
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

    private static boolean isAppIconAssetUrlNative(String rawUrl) {
        if (rawUrl == null || rawUrl.trim().isEmpty()) return false;
        String lower = rawUrl.trim().toLowerCase(Locale.ROOT);
        return lower.endsWith("/app_icon.png")
            || lower.contains("/app_icon.png?")
            || lower.endsWith("/notif_badge.png")
            || lower.contains("/notif_badge.png?");
    }

    private void showDownloadProgressNotificationInternal(
        int notifId,
        String stage,
        String title,
        String body,
        int progress,
        boolean indeterminate,
        boolean ongoing,
        boolean silent,
        boolean autoCancel,
        String channelId,
        String extraJson
    ) {
        try {
            ensureChannelExistsNative(channelId);
            int smallIconRes = getResources().getIdentifier("ic_stat_otakumod", "drawable", getPackageName());
            if (smallIconRes == 0) smallIconRes = getApplicationInfo().icon;

            String subProgressText = (!indeterminate && ongoing)
                ? ("اوتاكو MOD • " + progress + "%")
                : "اوتاكو MOD • التنزيلات";
            NotificationCompat.Builder builder = new NotificationCompat.Builder(MainActivity.this, channelId)
                .setSmallIcon(smallIconRes)
                .setColor(0xFFFF1744)
                .setGroup("otaku_dl_" + notifId)
                .setGroupSummary(false)
                .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_ALL)
                .setSubText(subProgressText)
                .setContentTitle(title)
                .setContentText(body)
                .setOngoing(ongoing)
                .setAutoCancel(autoCancel)
                .setOnlyAlertOnce(true)
                .setSilent(silent)
                .setPriority(ongoing ? NotificationCompat.PRIORITY_DEFAULT : NotificationCompat.PRIORITY_HIGH)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC);

            try {
                int largeRes = getResources().getIdentifier("ic_notification_large", "drawable", getPackageName());
                if (largeRes != 0) {
                    Bitmap appLogo = BitmapFactory.decodeResource(getResources(), largeRes);
                    if (appLogo != null) {
                        builder.setLargeIcon(appLogo);
                    }
                }
            } catch (Throwable ignored) {}

            boolean showBar = ongoing || "paused".equals(stage);
            if (showBar) {
                builder.setProgress(100, progress, indeterminate);
            } else {
                builder.setProgress(0, 0, false);
            }

            if (body != null && body.length() > 48) {
                builder.setStyle(new NotificationCompat.BigTextStyle().bigText(body));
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

            NotificationManagerCompat.from(MainActivity.this).notify("otaku_dl_" + notifId, notifId, builder.build());
        } catch (Throwable ignored) {}
    }

    private void showRichNotificationInternal(
        int notifId,
        String tag,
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

            Bitmap posterBitmap = (imageUrl != null && !imageUrl.isEmpty() && !isAppIconAssetUrlNative(imageUrl))
                ? downloadBitmapBounded(imageUrl)
                : null;
            Bitmap appLogoBitmap = null;
            try {
                int largeRes = getResources().getIdentifier("ic_notification_large", "drawable", getPackageName());
                if (largeRes != 0) {
                    appLogoBitmap = BitmapFactory.decodeResource(getResources(), largeRes);
                }
            } catch (Throwable ignored) {}

            String cleanTag = (tag != null && !tag.trim().isEmpty())
                ? (tag.trim().startsWith("otaku_") ? tag.trim() : ("otaku_" + tag.trim()))
                : null;
            if (cleanTag != null && cleanTag.length() > 96) {
                cleanTag = cleanTag.substring(0, 96);
            }
            String groupKey = cleanTag != null ? cleanTag : ("otaku_rich_" + notifId);

            NotificationCompat.Builder builder = new NotificationCompat.Builder(MainActivity.this, channelId)
                .setSmallIcon(smallIconRes)
                .setColor(0xFFFF1744)
                .setGroup(groupKey)
                .setGroupSummary(false)
                .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_ALL)
                .setSubText("اوتاكو MOD")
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

            if (cleanTag != null) {
                NotificationManagerCompat.from(MainActivity.this).notify(cleanTag, notifId, builder.build());
            } else {
                NotificationManagerCompat.from(MainActivity.this).notify(notifId, builder.build());
            }
        } catch (Throwable ignored) {}
    }
}
`;

  fs.writeFileSync(mainActivityPath, upgradedJava, 'utf8');
  console.log('✅ MainActivity.java تم ترقيته إلى MOD_NATIVE_BRIDGE_V17 (إدارة التخزين وتنظيف الأجزاء المؤقتة + التنزيل بالخلفية).');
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
                keystorePropsFile.withReader('UTF-8') { props.load(it) }
                def rawStoreFile = props["storeFile"]?.toString()?.trim()
                if (rawStoreFile) {
                    def resolvedStoreFile = file(rawStoreFile)
                    if (!resolvedStoreFile.exists()) {
                        resolvedStoreFile = rootProject.file(rawStoreFile)
                    }
                    if (resolvedStoreFile.exists()) {
                        storeFile resolvedStoreFile
                    }
                }
                def rawStorePassword = props["storePassword"]?.toString()
                def rawKeyAlias = props["keyAlias"]?.toString()?.trim()
                def rawKeyPassword = props["keyPassword"]?.toString() ?: rawStorePassword
                if (rawStorePassword) storePassword rawStorePassword
                if (rawKeyAlias) keyAlias rawKeyAlias
                if (rawKeyPassword) keyPassword rawKeyPassword
                if (props["storeType"]?.toString()?.trim()) {
                    storeType props["storeType"].toString().trim()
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
        debug {
            buildConfigField "String", "EXPECTED_CERT_SHA256", "\\"\\""
        }
        release {
            if (signingConfigs.release.storeFile != null && signingConfigs.release.storeFile.exists()) {
                signingConfig signingConfigs.release
            }
            def rawExpectedCert = (project.findProperty("expectedCertSha256") ?: System.getenv("EXPECTED_CERT_SHA256") ?: "").toString()
            def cleanExpectedCert = rawExpectedCert.replace(":", "").replace(" ", "").trim().toUpperCase(java.util.Locale.US)
            def safeExpectedCertSha256 = (cleanExpectedCert ==~ /^[0-9A-F]{64}$/) ? cleanExpectedCert : ""
            debuggable false
            buildConfigField "String", "EXPECTED_CERT_SHA256", "\\"\${safeExpectedCertSha256}\\""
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

  // 2. Ensure buildFeatures { buildConfig true } inside android { ... } without clobbering existing options
  const existingBuildFeatures = findGroovyBlockRange(content, 'buildFeatures');
  if (existingBuildFeatures) {
    const bfText = content.slice(existingBuildFeatures.start, existingBuildFeatures.end);
    let nextBfText = bfText;
    if (/buildConfig\s+(?:true|false)/.test(bfText)) {
      nextBfText = bfText.replace(/buildConfig\s+(?:true|false)/, 'buildConfig true');
    } else {
      nextBfText = bfText.replace(/\{/, '{\n        buildConfig true');
    }
    if (nextBfText !== bfText) {
      content = `${content.slice(0, existingBuildFeatures.start)}${nextBfText}${content.slice(existingBuildFeatures.end)}`;
    }
  } else {
    const androidBlockForBf = findGroovyBlockRange(content, 'android');
    if (androidBlockForBf) {
      const bfInsert = `\n    buildFeatures {\n        buildConfig true\n    }\n`;
      content = `${content.slice(0, androidBlockForBf.openBraceIndex + 1)}${bfInsert}${content.slice(androidBlockForBf.openBraceIndex + 1)}`;
    }
  }

  // 3. Replace buildTypes block cleanly (or append inside android { ... } if previously eaten by regex bug)
  const existingBuildTypes = findGroovyBlockRange(content, 'buildTypes');
  if (existingBuildTypes) {
    content = `${content.slice(0, existingBuildTypes.start)}${signingConfigsBlock}\n${buildTypesBlock}${content.slice(existingBuildTypes.end)}`;
  } else {
    const androidBlock = findGroovyBlockRange(content, 'android');
    if (androidBlock) {
      content = `${content.slice(0, androidBlock.closeBraceIndex)}\n${signingConfigsBlock}\n${buildTypesBlock}\n${content.slice(androidBlock.closeBraceIndex)}`;
    }
  }

  // 4. Ensure Start.io SDK dependency exists inside dependencies { ... }
  if (!content.includes('com.startapp:inapp-sdk')) {
    const depsBlock = findGroovyBlockRange(content, 'dependencies');
    if (depsBlock) {
      const startIoDep = `\n    implementation 'com.startapp:inapp-sdk:5.5.2'\n`;
      content = `${content.slice(0, depsBlock.closeBraceIndex)}${startIoDep}${content.slice(depsBlock.closeBraceIndex)}`;
    }
  }

  fs.writeFileSync(appBuildGradlePath, content, 'utf8');
  console.log(`✅ android/app/build.gradle تم تهيئته للتوقيع الرسمي وحماية البصمة وStart.io (v${targetVersionName}).`);
}

function patchProguardRules() {
  if (!fs.existsSync(proguardRulesPath)) return;
  let content = fs.readFileSync(proguardRulesPath, 'utf8');
  if (content.includes('ZORYX_PROGUARD_RULES_V4')) {
    if (!content.includes('com.startapp.**')) {
      const startIoRules = `\n# Start.io SDK keep rules\n-keep public class com.otakuhub.app.OtakuStartIoManager { *; }\n-keep class com.startapp.** { *; }\n-dontwarn com.startapp.**\n`;
      fs.writeFileSync(proguardRulesPath, `${content.trimEnd()}\n${startIoRules}`, 'utf8');
      console.log('✅ proguard-rules.pro تم إضافة قواعد Start.io إليه.');
    }
    return;
  }

  // Strip any previous ZORYX_PROGUARD_RULES block so upgrades stay clean and deduplicated
  content = content.replace(/\n?# ZORYX_PROGUARD_RULES_V\d+[\s\S]*$/m, '');

  const extraRules = `
# ZORYX_PROGUARD_RULES_V4
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod
# Keep only Android Manifest components and the JS bridge entry points; allow R8 to obfuscate internal helpers
-keep public class com.otakuhub.app.MainActivity {
    public <init>();
    protected void onCreate(android.os.Bundle);
    protected void onNewIntent(android.content.Intent);
    public void onResume();
    public void onStop();
    public void onDestroy();
    public void onRequestPermissionsResult(int, java.lang.String[], int[]);
    protected void onActivityResult(int, int, android.content.Intent);
}
-keepclassmembers class com.otakuhub.app.MainActivity$AndroidNativeBridge {
    public <init>(...);
    @android.webkit.JavascriptInterface <methods>;
}
-keep public class com.otakuhub.app.OtakuBackgroundSyncJobService { *; }
-keep public class com.otakuhub.app.OtakuLightweightBgService { *; }
-keep public class com.otakuhub.app.OtakuDownloadForegroundService { *; }
-keep public class com.otakuhub.app.OtakuBackgroundAlarmReceiver { *; }
-keep public class com.otakuhub.app.OtakuStartIoManager { *; }
-keep class com.startapp.** { *; }
-dontwarn com.startapp.**
# Strip verbose/debug/info logs from release bytecode
-assumenosideeffects class android.util.Log {
    public static int d(...);
    public static int v(...);
    public static int i(...);
}
-keep class com.getcapacitor.** { *; }
-keep class io.capawesome.capacitorjs.plugins.firebase.authentication.** { *; }
-keep class com.google.firebase.** { *; }
-keep class com.google.android.gms.** { *; }
# Optional compileOnly Facebook SDK inside @capacitor-firebase/authentication (unused)
-dontwarn com.facebook.**
-dontwarn com.facebook.login.**
-dontwarn io.capawesome.capacitorjs.plugins.firebase.authentication.handlers.FacebookAuthProviderHandler
# Deprecated/removed legacy Firebase KTX wrappers (merged into main modules in Firebase 24+/25+)
-dontwarn com.google.firebase.ktx.**
-dontwarn com.google.firebase.auth.ktx.**
-dontwarn com.google.firebase.messaging.ktx.**
-dontwarn com.google.firebase.installations.ktx.**
# Optional compile-time annotations & transitive references
-dontwarn com.google.errorprone.annotations.**
-dontwarn com.google.j2objc.annotations.**
-dontwarn org.codehaus.mojo.animal_sniffer.**
-dontwarn javax.annotation.**
-dontwarn org.jetbrains.kotlin.**
-dontwarn kotlinx.coroutines.**
`;
  fs.writeFileSync(proguardRulesPath, `${content.trimEnd()}\n${extraRules}`, 'utf8');
  console.log('✅ proguard-rules.pro تم تحديثه (V4: تعمية أشد للكود الداخلي + إزالة سجلات التصحيح).');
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
  const upsertGradleProp = (src, key, value) => {
    const escapedKey = key.replace(/\./g, '\\.');
    const rx = new RegExp(`^(?:#\\s*)?${escapedKey}=.*$`, 'm');
    if (rx.test(src)) return src.replace(rx, `${key}=${value}`);
    return `${src.trimEnd()}\n${key}=${value}\n`;
  };

  content = upsertGradleProp(content, 'org.gradle.jvmargs', '-Xmx2048m -XX:+UseParallelGC -Dfile.encoding=UTF-8');
  content = upsertGradleProp(content, 'org.gradle.parallel', 'true');
  content = upsertGradleProp(content, 'org.gradle.caching', 'true');
  content = upsertGradleProp(content, 'android.useAndroidX', 'true');
  content = upsertGradleProp(content, 'android.nonTransitiveRClass', 'true');
  content = upsertGradleProp(content, 'org.gradle.internal.http.connectionTimeout', '120000');
  content = upsertGradleProp(content, 'org.gradle.internal.http.socketTimeout', '120000');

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
  const resDrawableXxhdpiDir = path.join(androidMainDir, 'res/drawable-xxhdpi');
  fs.mkdirSync(resDrawableDir, { recursive: true });
  fs.mkdirSync(resDrawableXxhdpiDir, { recursive: true });
  fs.copyFileSync(sourceIcon, path.join(resDrawableDir, 'splash.png'));
  fs.copyFileSync(sourceIcon, path.join(resDrawableDir, 'ic_notification_large.png'));

  const sourceStatBadge = path.join(rootDir, 'public/notif_badge.png');
  const resDrawableXxxhdpiDir = path.join(androidMainDir, 'res/drawable-xxxhdpi');
  fs.mkdirSync(resDrawableXxxhdpiDir, { recursive: true });
  const statBadgeDensityDirs = [
    path.join(androidMainDir, 'res/drawable-mdpi'),
    path.join(androidMainDir, 'res/drawable-hdpi'),
    path.join(androidMainDir, 'res/drawable-xhdpi'),
    resDrawableXxhdpiDir,
    resDrawableXxxhdpiDir,
  ];
  const staleStatPaths = [
    path.join(resDrawableDir, 'ic_stat_otakumod.xml'),
    path.join(resDrawableDir, 'ic_stat_otakumod.png'),
  ];
  for (const stalePath of staleStatPaths) {
    try { fs.rmSync(stalePath, { force: true }); } catch {}
  }
  const badgeSrc = fs.existsSync(sourceStatBadge) ? sourceStatBadge : sourceIcon;
  for (const densityDir of statBadgeDensityDirs) {
    fs.mkdirSync(densityDir, { recursive: true });
    fs.copyFileSync(badgeSrc, path.join(densityDir, 'ic_stat_otakumod.png'));
  }

  const bgColorXmlPath = path.join(resValuesDir, 'ic_launcher_background.xml');
  fs.mkdirSync(resValuesDir, { recursive: true });
  fs.writeFileSync(
    bgColorXmlPath,
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0A0A0C</color>\n</resources>\n`,
    'utf8'
  );

  // Android adaptive icons mask the artwork to a separate safe zone and can crop
  // a full-bleed launcher image. Keep the complete source PNG in every legacy
  // launcher density instead, so the same uncropped artwork appears on the home
  // screen and in notifications.
  const anydpiDir = path.join(androidMainDir, 'res/mipmap-anydpi-v26');
  for (const adaptiveName of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
    try { fs.rmSync(path.join(anydpiDir, adaptiveName), { force: true }); } catch {}
  }
  console.log('✅ تم تطبيق أيقونة اوتاكو MOD الرسمية وأيقونات إشعارات النظام في أندرويد.');
}

function syncGoogleServicesJson() {
  const rootGoogleServicesPath = path.join(rootDir, 'google-services.json');
  if (fs.existsSync(rootGoogleServicesPath)) {
    const srcRaw = fs.readFileSync(rootGoogleServicesPath, 'utf8');
    const dstRaw = fs.existsSync(googleServicesJsonPath)
      ? fs.readFileSync(googleServicesJsonPath, 'utf8')
      : '';
    if (srcRaw !== dstRaw) {
      fs.mkdirSync(path.dirname(googleServicesJsonPath), { recursive: true });
      fs.writeFileSync(googleServicesJsonPath, srcRaw, 'utf8');
      console.log('✅ تم نسخ google-services.json إلى android/app/google-services.json تلقائياً.');
    }
  } else if (!fs.existsSync(googleServicesJsonPath)) {
    console.log('ℹ️ ملاحظة FCM: ضع ملف google-services.json في مجلد المشروع أو android/app/ لتفعيل استقبال إشعارات Firebase Cloud Messaging.');
  }
}

function runAllAndroidPatches() {
  if (!fs.existsSync(manifestPath)) {
    console.log('⚠️ لم يتم العثور على مجلد android بعد. قم بتشغيل "npm run apk:init" أولاً ليتم إنشاء مشروع الأندرويد.');
    return;
  }

  syncGoogleServicesJson();
  patchAndroidManifest();
  patchVariablesGradle();
  patchGradleWrapper();
  patchStringsXml();
  patchStylesXml();
  patchMainActivityJava();
  patchBuildGradle();
  patchProguardRules();
  patchGradleProperties();
  patchAppIcons();
}

runAllAndroidPatches();
