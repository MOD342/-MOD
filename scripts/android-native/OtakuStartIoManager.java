package com.otakuhub.app;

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
    public static final String DEFAULT_APP_ID = "211900287";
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
