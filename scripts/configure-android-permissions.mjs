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
  if (!content.includes('android:supportsPictureInPicture')) {
    content = content.replace(
      '<activity',
      '<activity\n            android:supportsPictureInPicture="true"'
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

  if (!content.includes('OtakuExoPlayerActivity') && content.includes('</application>')) {
    const exoActivityDeclaration = `
        <activity
            android:name=".OtakuExoPlayerActivity"
            android:exported="false"
            android:launchMode="singleTop"
            android:screenOrientation="sensorLandscape"
            android:supportsPictureInPicture="true"
            android:configChanges="screenSize|smallestScreenSize|screenLayout|orientation|keyboardHidden"
            android:theme="@style/AppTheme.NoActionBar" />
    `;
    content = content.replace('</application>', `${exoActivityDeclaration}</application>`);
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

function installNativeJavaModule(filename, packageName, targetDir, versionMarker, label) {
  const srcPath = path.join(rootDir, 'scripts/android-native', filename);
  if (!fs.existsSync(srcPath)) return false;
  const dstPath = path.join(targetDir, filename);
  const existing = fs.existsSync(dstPath) ? fs.readFileSync(dstPath, 'utf8') : '';
  let javaCode = fs.readFileSync(srcPath, 'utf8');
  if (packageName && packageName !== 'com.otakuhub.app') {
    javaCode = javaCode.replace(/^package\s+com\.otakuhub\.app;/m, 'package ' + packageName + ';');
  }
  if ((versionMarker && !existing.includes(versionMarker)) || existing !== javaCode) {
    fs.writeFileSync(dstPath, javaCode, 'utf8');
    console.log('✅ ' + label);
    return true;
  }
  return false;
}

function generateBackgroundSyncJobServiceJava(packageName, targetDir) {
  installNativeJavaModule('OtakuBackgroundSyncJobService.java', packageName, targetDir, 'OTAKU_BG_JOB_V8', 'OtakuBackgroundSyncJobService.java تم تحديثه إلى OTAKU_BG_JOB_V8.');

  installNativeJavaModule('OtakuBackgroundAlarmReceiver.java', packageName, targetDir, 'OTAKU_BG_ALARM_V2', 'OtakuBackgroundAlarmReceiver.java تم تحديثه إلى OTAKU_BG_ALARM_V2 لاستمرار الإشعارات بكفاءة.');
  installNativeJavaModule('OtakuLightweightBgService.java', packageName, targetDir, 'OTAKU_LIGHT_BG_V4', 'OtakuLightweightBgService.java تم ترقيته إلى OTAKU_LIGHT_BG_V4 (تنظيف نص الإشعار + START_NOT_STICKY).');
}

function generateStartIoManagerJava(packageName, targetDir) {
  installNativeJavaModule('OtakuStartIoManager.java', packageName, targetDir, 'OTAKU_STARTIO_MGR_V4', 'OtakuStartIoManager.java تم ترقيته إلى V4 (تحميل مسبق للإعلان البيني + تشخيص الحالة + منع نافذة الخصوصية).');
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

  const exoSrcPath = path.join(rootDir, 'scripts/android-native/OtakuExoPlayerActivity.java');
  if (fs.existsSync(exoSrcPath)) {
    let exoJava = fs.readFileSync(exoSrcPath, 'utf8');
    if (packageName && packageName !== 'com.otakuhub.app') {
      exoJava = exoJava.replace(/^package\s+com\.otakuhub\.app;/m, `package ${packageName};`);
    }
    const exoDstPath = path.join(targetDir, 'OtakuExoPlayerActivity.java');
    const existingExo = fs.existsSync(exoDstPath) ? fs.readFileSync(exoDstPath, 'utf8') : '';
    if (existingExo !== exoJava) {
      fs.writeFileSync(exoDstPath, exoJava, 'utf8');
      console.log('✅ OtakuExoPlayerActivity.java تم نسخه وتحديثه (Media3 / ExoPlayer V1).');
    }
  }

  installNativeJavaModule('OtakuDownloadStorageHelper.java', packageName, targetDir, 'OTAKU_DL_STORAGE_V1', 'OtakuDownloadStorageHelper.java جاهز.');

  installNativeJavaModule('OtakuDownloadForegroundService.java', packageName, targetDir, 'OTAKU_DL_FG_V5', 'OtakuDownloadForegroundService.java تم تحديثه إلى OTAKU_DL_FG_V5 (تنظيف إشعار التنزيل + START_NOT_STICKY).');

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
    if (!patchedExisting.includes('setKeepScreenOn(final boolean keepOn)')) {
      if (!patchedExisting.includes('import android.app.PictureInPictureParams;')) {
        patchedExisting = patchedExisting.replace(
          'import android.app.PendingIntent;',
          'import android.app.PendingIntent;\nimport android.app.PictureInPictureParams;\nimport android.util.Rational;\nimport android.view.WindowManager;'
        );
      }
      if (!patchedExisting.includes('keepScreenOnRequestedByJs')) {
        patchedExisting = patchedExisting.replace(
          'private OnBackPressedCallback customVideoBackCallback = null;',
          'private OnBackPressedCallback customVideoBackCallback = null;\n    private volatile boolean keepScreenOnRequestedByJs = false;'
        );
        patchedExisting = patchedExisting.replace(
          'setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);',
          'setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);\n                if (!keepScreenOnRequestedByJs) {\n                    getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);\n                }'
        );
        patchedExisting = patchedExisting.replace(
          'setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR);',
          'setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR);\n                                getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);'
        );
      }
      patchedExisting = patchedExisting.replace(
        'public class AndroidNativeBridge {',
        `public class AndroidNativeBridge {\n        @JavascriptInterface\n        public boolean setKeepScreenOn(final boolean keepOn) {\n            keepScreenOnRequestedByJs = keepOn;\n            runOnUiThread(() -> {\n                try {\n                    if (keepOn) {\n                        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);\n                    } else if (customVideoView == null) {\n                        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);\n                    }\n                } catch (Throwable ignored) {}\n            });\n            return true;\n        }\n\n        @JavascriptInterface\n        public boolean supportsPictureInPicture() {\n            try {\n                return Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&\n                    getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE);\n            } catch (Throwable ignored) {\n                return false;\n            }\n        }\n\n        @JavascriptInterface\n        public boolean enterPictureInPicture(final int aspectWidth, final int aspectHeight) {\n            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return false;\n            try {\n                if (!getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)) return false;\n                final int safeW = Math.max(1, aspectWidth);\n                final int safeH = Math.max(1, aspectHeight);\n                runOnUiThread(() -> {\n                    try {\n                        PictureInPictureParams params = new PictureInPictureParams.Builder()\n                            .setAspectRatio(new Rational(safeW, safeH))\n                            .build();\n                        enterPictureInPictureMode(params);\n                    } catch (Throwable ignored) {}\n                });\n                return true;\n            } catch (Throwable ignored) {\n                return false;\n            }\n        }\n`
      );
      if (!patchedExisting.includes('onPictureInPictureModeChanged(')) {
        patchedExisting = patchedExisting.replace(
          '@Override\n    public void onConfigurationChanged(Configuration newConfig) {',
          `@Override\n    public void onPictureInPictureModeChanged(boolean isInPictureInPictureMode, Configuration newConfig) {\n        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig);\n        try {\n            WebView wv = getBridge() != null ? getBridge().getWebView() : null;\n            if (wv == null) return;\n            final String flag = isInPictureInPictureMode ? "true" : "false";\n            runOnUiThread(() -> {\n                try {\n                    wv.evaluateJavascript("window.dispatchEvent(new CustomEvent('otaku:pip-mode-change',{detail:" + flag + "}));", null);\n                } catch (Throwable ignored) {}\n            });\n        } catch (Throwable ignored) {}\n    }\n\n    @Override\n    public void onConfigurationChanged(Configuration newConfig) {`
        );
      }
    }
    if (!patchedExisting.includes('openNativeExoPlayer(')) {
      patchedExisting = patchedExisting.replace(
        'public class AndroidNativeBridge {',
        `public class AndroidNativeBridge {\n        @JavascriptInterface\n        public boolean openNativeExoPlayer(final String url, final String title, final String referer, final String subtitleUrl, final long startPositionMs) {\n            if (url == null || url.trim().isEmpty()) return false;\n            try {\n                Intent intent = new Intent(MainActivity.this, OtakuExoPlayerActivity.class);\n                intent.putExtra(OtakuExoPlayerActivity.EXTRA_STREAM_URL, url.trim());\n                intent.putExtra(OtakuExoPlayerActivity.EXTRA_TITLE, title == null ? "" : title.trim());\n                intent.putExtra(OtakuExoPlayerActivity.EXTRA_REFERER, referer == null ? "" : referer.trim());\n                intent.putExtra(OtakuExoPlayerActivity.EXTRA_SUBTITLE_URL, subtitleUrl == null ? "" : subtitleUrl.trim());\n                intent.putExtra(OtakuExoPlayerActivity.EXTRA_START_POSITION_MS, Math.max(0L, startPositionMs));\n                startActivity(intent);\n                return true;\n            } catch (Throwable ignored) {\n                return false;\n            }\n        }\n\n        @JavascriptInterface\n        public String getLastNativePlayerState() {\n            try {\n                SharedPreferences prefs = getSharedPreferences(OtakuExoPlayerActivity.PREFS_STATE, Context.MODE_PRIVATE);\n                return prefs.getString(OtakuExoPlayerActivity.KEY_LAST_STATE_JSON, "");\n            } catch (Throwable ignored) {\n                return "";\n            }\n        }\n`
      );
    }
    if (patchedExisting !== current) {
      fs.writeFileSync(mainActivityPath, patchedExisting, 'utf8');
      console.log('✅ MainActivity.java تم تحديثه بربط Start.io والوضع التلقائي وKeepScreenOn وPicture-in-Picture.');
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
import android.app.PictureInPictureParams;
import android.content.ContentResolver;
import android.util.Rational;
import android.view.WindowManager;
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
    private volatile boolean keepScreenOnRequestedByJs = false;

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
    public void onPictureInPictureModeChanged(boolean isInPictureInPictureMode, Configuration newConfig) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig);
        try {
            WebView wv = getBridge() != null ? getBridge().getWebView() : null;
            if (wv == null) return;
            final String flag = isInPictureInPictureMode ? "true" : "false";
            runOnUiThread(() -> {
                try {
                    wv.evaluateJavascript("window.dispatchEvent(new CustomEvent('otaku:pip-mode-change',{detail:" + flag + "}));", null);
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
                if (!keepScreenOnRequestedByJs) {
                    getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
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
                                getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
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
        public boolean setKeepScreenOn(final boolean keepOn) {
            keepScreenOnRequestedByJs = keepOn;
            runOnUiThread(() -> {
                try {
                    if (keepOn) {
                        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    } else if (customVideoView == null) {
                        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    }
                } catch (Throwable ignored) {}
            });
            return true;
        }

        @JavascriptInterface
        public boolean supportsPictureInPicture() {
            try {
                return Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
                    getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE);
            } catch (Throwable ignored) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean enterPictureInPicture(final int aspectWidth, final int aspectHeight) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return false;
            try {
                if (!getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)) return false;
                final int safeW = Math.max(1, aspectWidth);
                final int safeH = Math.max(1, aspectHeight);
                runOnUiThread(() -> {
                    try {
                        PictureInPictureParams params = new PictureInPictureParams.Builder()
                            .setAspectRatio(new Rational(safeW, safeH))
                            .build();
                        enterPictureInPictureMode(params);
                    } catch (Throwable ignored) {}
                });
                return true;
            } catch (Throwable ignored) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean openNativeExoPlayer(final String url, final String title, final String referer, final String subtitleUrl, final long startPositionMs) {
            if (url == null || url.trim().isEmpty()) return false;
            try {
                Intent intent = new Intent(MainActivity.this, OtakuExoPlayerActivity.class);
                intent.putExtra(OtakuExoPlayerActivity.EXTRA_STREAM_URL, url.trim());
                intent.putExtra(OtakuExoPlayerActivity.EXTRA_TITLE, title == null ? "" : title.trim());
                intent.putExtra(OtakuExoPlayerActivity.EXTRA_REFERER, referer == null ? "" : referer.trim());
                intent.putExtra(OtakuExoPlayerActivity.EXTRA_SUBTITLE_URL, subtitleUrl == null ? "" : subtitleUrl.trim());
                intent.putExtra(OtakuExoPlayerActivity.EXTRA_START_POSITION_MS, Math.max(0L, startPositionMs));
                startActivity(intent);
                return true;
            } catch (Throwable ignored) {
                return false;
            }
        }

        @JavascriptInterface
        public String getLastNativePlayerState() {
            try {
                SharedPreferences prefs = getSharedPreferences(OtakuExoPlayerActivity.PREFS_STATE, Context.MODE_PRIVATE);
                return prefs.getString(OtakuExoPlayerActivity.KEY_LAST_STATE_JSON, "");
            } catch (Throwable ignored) {
                return "";
            }
        }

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
                final String title = obj.optString("title", "إشعار جديد");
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
                final String imageUrl = obj.optString("imageUrl", "").trim();
                final String extraJson = (obj.has("extra") && !obj.isNull("extra"))
                    ? String.valueOf(obj.get("extra"))
                    : "";

                notifExecutor.execute(() -> showDownloadProgressNotificationInternal(
                    notifId, stage, title, body, progress, indeterminate, ongoing, silent, autoCancel, channelId, imageUrl, extraJson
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
            String label = "تنبيهات عامة";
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
        String imageUrl,
        String extraJson
    ) {
        try {
            ensureChannelExistsNative(channelId);
            int smallIconRes = getResources().getIdentifier("ic_stat_otakumod", "drawable", getPackageName());
            if (smallIconRes == 0) smallIconRes = getApplicationInfo().icon;

            NotificationCompat.Builder builder = new NotificationCompat.Builder(MainActivity.this, channelId)
                .setSmallIcon(smallIconRes)
                .setColor(0xFFFF1744)
                .setGroup("otaku_dl_" + notifId)
                .setGroupSummary(false)
                .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_ALL)
                .setContentTitle(title)
                .setContentText(body)
                .setOngoing(ongoing)
                .setAutoCancel(autoCancel)
                .setOnlyAlertOnce(true)
                .setSilent(silent)
                .setPriority(ongoing ? NotificationCompat.PRIORITY_DEFAULT : NotificationCompat.PRIORITY_HIGH)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC);

            if (!indeterminate && ongoing) {
                builder.setSubText(progress + "%");
            }

            Bitmap posterBitmap = (!ongoing && imageUrl != null && !imageUrl.isEmpty() && !isAppIconAssetUrlNative(imageUrl))
                ? downloadBitmapBounded(imageUrl)
                : null;
            if (posterBitmap != null) {
                builder.setLargeIcon(posterBitmap);
            } else {
                try {
                    int largeRes = getResources().getIdentifier("ic_notification_large", "drawable", getPackageName());
                    if (largeRes != 0) {
                        Bitmap appLogo = BitmapFactory.decodeResource(getResources(), largeRes);
                        if (appLogo != null) {
                            builder.setLargeIcon(appLogo);
                        }
                    }
                } catch (Throwable ignored) {}
            }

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

  // 5. Ensure AndroidX Media3 / ExoPlayer dependencies exist for native MP4/HLS playback
  if (!content.includes('androidx.media3:media3-exoplayer')) {
    const depsBlock = findGroovyBlockRange(content, 'dependencies');
    if (depsBlock) {
      const media3Deps = [
        `    implementation 'androidx.media3:media3-exoplayer:1.5.1'`,
        `    implementation 'androidx.media3:media3-exoplayer-hls:1.5.1'`,
        `    implementation 'androidx.media3:media3-ui:1.5.1'`,
        `    implementation 'androidx.media3:media3-datasource:1.5.1'`,
      ].join('\n');
      content = `${content.slice(0, depsBlock.closeBraceIndex)}\n${media3Deps}\n${content.slice(depsBlock.closeBraceIndex)}`;
    }
  }

  fs.writeFileSync(appBuildGradlePath, content, 'utf8');
  console.log(`✅ android/app/build.gradle تم تهيئته للتوقيع الرسمي وحماية البصمة وStart.io (v${targetVersionName}).`);
}

function patchProguardRules() {
  if (!fs.existsSync(proguardRulesPath)) return;
  let content = fs.readFileSync(proguardRulesPath, 'utf8');
  if (content.includes('ZORYX_PROGUARD_RULES_V6')) {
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
# ZORYX_PROGUARD_RULES_V6
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod
# Keep only Android Manifest components and the JS bridge entry points; allow R8 to obfuscate internal helpers
-keep public class com.otakuhub.app.MainActivity {
    public <init>();
    protected void onCreate(android.os.Bundle);
    protected void onNewIntent(android.content.Intent);
    public void onResume();
    public void onStop();
    public void onDestroy();
    public void onConfigurationChanged(android.content.res.Configuration);
    public void onPictureInPictureModeChanged(boolean, android.content.res.Configuration);
    public void onRequestPermissionsResult(int, java.lang.String[], int[]);
    protected void onActivityResult(int, int, android.content.Intent);
}
-keep public class com.otakuhub.app.OtakuExoPlayerActivity {
    public <init>();
    protected void onCreate(android.os.Bundle);
    protected void onResume();
    protected void onPause();
    protected void onDestroy();
    protected void onUserLeaveHint();
    protected void onSaveInstanceState(android.os.Bundle);
    public void onPictureInPictureModeChanged(boolean, android.content.res.Configuration);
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
-dontwarn androidx.media3.**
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
