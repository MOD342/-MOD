import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';
import type { HeroBannerItem } from '../components/CinematicHeroBanner';

export const DEFAULT_STARTIO_APP_ID = '211900287';

const STARTIO_CONFIG_CACHE_KEY = 'otaku_startio_cfg_v1';
const STARTIO_LAST_INTERSTITIAL_KEY = 'otaku_startio_last_interstitial_ts_v1';
const INTERSTITIAL_MIN_INTERVAL_MS = 3 * 60 * 1000;

export const STARTIO_CONFIG_CHANGED_EVENT = 'otaku:startio-config-changed';

export interface StartIoPlacements {
  appOpenLaunch: boolean;
  bannerHomeAnime: boolean;
  bannerMangaHub: boolean;
  interstitialExitEpisode: boolean;
  interstitialExitManga: boolean;
  rewardedSupportPortal: boolean;
  rewardedStoreTrial: boolean;
}

export const DEFAULT_STARTIO_PLACEMENTS: StartIoPlacements = {
  appOpenLaunch: true,
  bannerHomeAnime: true,
  bannerMangaHub: true,
  interstitialExitEpisode: true,
  interstitialExitManga: true,
  rewardedSupportPortal: true,
  rewardedStoreTrial: true,
};

export interface StartIoConfig {
  startIoEnabled: boolean;
  startIoAppId: string;
  startIoAppOpenEnabled: boolean;
  startIoRewardedEnabled: boolean;
  startIoInterstitialEnabled: boolean;
  startIoBannerEnabled: boolean;
  startIoPlacements: StartIoPlacements;
}

export const DEFAULT_STARTIO_CONFIG: StartIoConfig = {
  startIoEnabled: true,
  startIoAppId: DEFAULT_STARTIO_APP_ID,
  startIoAppOpenEnabled: true,
  startIoRewardedEnabled: true,
  startIoInterstitialEnabled: true,
  startIoBannerEnabled: true,
  startIoPlacements: { ...DEFAULT_STARTIO_PLACEMENTS },
};

export interface StartIoNativeAdPayload {
  id: string;
  title: string;
  description: string;
  imageUrl: string;
  secondaryImageUrl?: string;
  callToAction?: string;
  rating?: number;
  isApp?: boolean;
}

export function normalizeStartIoPlacements(raw?: Partial<StartIoPlacements> | null): StartIoPlacements {
  return {
    appOpenLaunch: raw?.appOpenLaunch !== false,
    bannerHomeAnime: raw?.bannerHomeAnime !== false,
    bannerMangaHub: raw?.bannerMangaHub !== false,
    interstitialExitEpisode: raw?.interstitialExitEpisode !== false,
    interstitialExitManga: raw?.interstitialExitManga !== false,
    rewardedSupportPortal: raw?.rewardedSupportPortal !== false,
    rewardedStoreTrial: raw?.rewardedStoreTrial !== false,
  };
}

export function normalizeStartIoConfig(raw?: Partial<StartIoConfig> | null): StartIoConfig {
  const appId = String(raw?.startIoAppId ?? '').trim() || DEFAULT_STARTIO_APP_ID;
  return {
    startIoEnabled: raw?.startIoEnabled !== false,
    startIoAppId: appId,
    startIoAppOpenEnabled: raw?.startIoAppOpenEnabled !== false,
    startIoRewardedEnabled: raw?.startIoRewardedEnabled !== false,
    startIoInterstitialEnabled: raw?.startIoInterstitialEnabled !== false,
    startIoBannerEnabled: raw?.startIoBannerEnabled !== false,
    startIoPlacements: normalizeStartIoPlacements(raw?.startIoPlacements),
  };
}

export function isStartIoPlacementEnabled(
  cfg: StartIoConfig | null | undefined,
  placement: keyof StartIoPlacements,
): boolean {
  const active = cfg || getCachedStartIoConfig();
  if (!active.startIoEnabled) return false;
  if (!active.startIoPlacements[placement]) return false;
  if (placement === 'appOpenLaunch') return active.startIoAppOpenEnabled;
  if (placement === 'bannerHomeAnime' || placement === 'bannerMangaHub') {
    return active.startIoBannerEnabled;
  }
  if (placement === 'interstitialExitEpisode' || placement === 'interstitialExitManga') {
    return active.startIoInterstitialEnabled;
  }
  return active.startIoRewardedEnabled;
}

export function getCachedStartIoConfig(): StartIoConfig {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_STARTIO_CONFIG };
    const raw = localStorage.getItem(STARTIO_CONFIG_CACHE_KEY);
    if (!raw) return { ...DEFAULT_STARTIO_CONFIG };
    return normalizeStartIoConfig(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_STARTIO_CONFIG };
  }
}

export function saveCachedStartIoConfig(cfg: Partial<StartIoConfig>): StartIoConfig {
  const normalized = normalizeStartIoConfig(cfg);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STARTIO_CONFIG_CACHE_KEY, JSON.stringify(normalized));
    }
  } catch {
    // ignore storage errors
  }
  syncStartIoConfigToNative(normalized);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(STARTIO_CONFIG_CHANGED_EVENT, { detail: normalized }),
    );
  }
  return normalized;
}

function getNativeBridge(): any {
  if (typeof window === 'undefined') return null;
  if (!Capacitor.isNativePlatform()) return null;
  return (window as any).AndroidNativeBridge || null;
}

export function syncStartIoConfigToNative(cfg: StartIoConfig): boolean {
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.configureStartIo !== 'function') return false;
  try {
    return Boolean(bridge.configureStartIo(JSON.stringify(cfg)));
  } catch {
    return false;
  }
}

export async function fetchStartIoConfigFromFirestore(): Promise<StartIoConfig> {
  try {
    const snap = await getDoc(doc(db, 'globalSettings', 'monetization'));
    if (snap.exists()) {
      const data = snap.data() as Partial<StartIoConfig>;
      return saveCachedStartIoConfig({
        startIoEnabled: data.startIoEnabled,
        startIoAppId: data.startIoAppId,
        startIoAppOpenEnabled: data.startIoAppOpenEnabled,
        startIoRewardedEnabled: data.startIoRewardedEnabled,
        startIoInterstitialEnabled: data.startIoInterstitialEnabled,
        startIoBannerEnabled: data.startIoBannerEnabled,
        startIoPlacements: data.startIoPlacements,
      });
    }
  } catch {
    // graceful fallback to cached config
  }
  const cached = getCachedStartIoConfig();
  syncStartIoConfigToNative(cached);
  return cached;
}

const INTERSTITIAL_DEBOUNCE_MS = 20 * 1000;
let appOpenAttemptedThisSession = false;
let lastInterstitialAttemptTs = 0;

export function maybeShowStartIoAppOpenOncePerDay(
  cfg?: StartIoConfig,
  placement: keyof StartIoPlacements = 'appOpenLaunch',
): boolean {
  const activeCfg = cfg || getCachedStartIoConfig();
  if (!isStartIoPlacementEnabled(activeCfg, placement)) return false;
  if (appOpenAttemptedThisSession) return false;
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.showStartIoAppOpen !== 'function') return false;

  appOpenAttemptedThisSession = true;
  try {
    return Boolean(bridge.showStartIoAppOpen());
  } catch {
    return false;
  }
}

export function showStartIoInterstitial(
  cfg?: StartIoConfig,
  placement?: 'interstitialExitEpisode' | 'interstitialExitManga',
): boolean {
  const activeCfg = cfg || getCachedStartIoConfig();
  if (placement) {
    if (!isStartIoPlacementEnabled(activeCfg, placement)) return false;
  } else if (!activeCfg.startIoEnabled || !activeCfg.startIoInterstitialEnabled) {
    return false;
  }
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.showStartIoInterstitial !== 'function') return false;

  const now = Date.now();
  if (lastInterstitialAttemptTs > 0 && now - lastInterstitialAttemptTs < INTERSTITIAL_DEBOUNCE_MS) {
    return false;
  }
  try {
    const last = Number(localStorage.getItem(STARTIO_LAST_INTERSTITIAL_KEY) || 0);
    if (last > 0 && now - last < INTERSTITIAL_MIN_INTERVAL_MS) return false;
  } catch {
    // ignore storage errors
  }

  lastInterstitialAttemptTs = now;
  try {
    const accepted = Boolean(bridge.showStartIoInterstitial());
    return accepted;
  } catch {
    return false;
  }
}

export function showStartIoRewardedVideo(
  onResult: (result: { rewarded: boolean; status: 'displayed' | 'rewarded' | 'closed' | 'failed' }) => void,
  cfg?: StartIoConfig,
): boolean {
  const activeCfg = cfg || getCachedStartIoConfig();
  if (!activeCfg.startIoEnabled || !activeCfg.startIoRewardedEnabled) return false;
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.showStartIoRewardedVideo !== 'function') return false;

  let settled = false;
  const finish = (status: 'rewarded' | 'closed' | 'failed') => {
    if (settled) return;
    settled = true;
    try {
      delete (window as any).__onStartIoRewardedResult;
    } catch {}
    onResult({ rewarded: status === 'rewarded', status });
  };

  (window as any).__onStartIoRewardedResult = (payload: any) => {
    const st = String(payload?.status || '');
    if (st === 'displayed') {
      if (!settled) onResult({ rewarded: false, status: 'displayed' });
    } else if (st === 'rewarded') finish('rewarded');
    else if (st === 'closed') finish('closed');
    else finish('failed');
  };

  try {
    const accepted = Boolean(bridge.showStartIoRewardedVideo());
    if (!accepted) {
      finish('failed');
      return false;
    }
    return true;
  } catch {
    finish('failed');
    return false;
  }
}

export function fetchStartIoNativeAdForBanner(
  cfg?: StartIoConfig,
): Promise<StartIoNativeAdPayload | null> {
  const activeCfg = cfg || getCachedStartIoConfig();
  if (!activeCfg.startIoEnabled || !activeCfg.startIoBannerEnabled) {
    return Promise.resolve(null);
  }
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.loadStartIoNativeAd !== 'function') {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve(null);
    }, 9000);

    (window as any).__onStartIoNativeAd = (raw: any) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (!data || !data.id || !data.title) {
          resolve(null);
          return;
        }
        resolve({
          id: String(data.id),
          title: String(data.title),
          description: String(data.description || ''),
          imageUrl: String(data.imageUrl || data.secondaryImageUrl || ''),
          secondaryImageUrl: data.secondaryImageUrl ? String(data.secondaryImageUrl) : undefined,
          callToAction: String(data.callToAction || (data.isApp ? 'تثبيت' : 'استكشف')),
          rating: typeof data.rating === 'number' && data.rating > 0 ? data.rating : undefined,
          isApp: Boolean(data.isApp),
        });
      } catch {
        resolve(null);
      }
    };

    try {
      const ok = Boolean(bridge.loadStartIoNativeAd());
      if (!ok && !settled) {
        settled = true;
        clearTimeout(timer);
        resolve(null);
      }
    } catch {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(null);
      }
    }
  });
}

export function triggerStartIoNativeAdImpression(adId?: string): void {
  if (!adId) return;
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.trackStartIoNativeImpression !== 'function') return;
  try {
    bridge.trackStartIoNativeImpression(String(adId));
  } catch {
    // ignore errors
  }
}

export function triggerStartIoNativeAdClick(adId?: string): void {
  if (!adId) return;
  const bridge = getNativeBridge();
  if (!bridge || typeof bridge.trackStartIoNativeClick !== 'function') return;
  try {
    bridge.trackStartIoNativeClick(String(adId));
  } catch {
    // ignore errors
  }
}

export function useStartIoBannerAdSlide(
  enabled = true,
  placement?: 'bannerHomeAnime' | 'bannerMangaHub',
): HeroBannerItem | null {
  const [adSlide, setAdSlide] = useState<HeroBannerItem | null>(null);

  useEffect(() => {
    if (!enabled || !Capacitor.isNativePlatform()) {
      setAdSlide(null);
      return;
    }

    let cancelled = false;

    const load = (cfg: StartIoConfig) => {
      const allowed = placement
        ? isStartIoPlacementEnabled(cfg, placement)
        : cfg.startIoEnabled && cfg.startIoBannerEnabled;
      if (!allowed) {
        if (!cancelled) setAdSlide(null);
        return;
      }
      void fetchStartIoNativeAdForBanner(cfg).then((payload) => {
        if (cancelled || !payload) return;
        setAdSlide({
          _id: `startio_ad_${payload.id}`,
          title: payload.title,
          posterUrl: payload.secondaryImageUrl || payload.imageUrl,
          bannerUrl: payload.imageUrl || payload.secondaryImageUrl,
          rating: payload.rating,
          badgeText: 'إعلان',
          originLabel: 'محتوى ممول',
          isNativeAd: true,
          nativeAdId: payload.id,
          nativeAdDescription: payload.description,
          nativeAdCta: payload.callToAction || 'استكشف',
        });
      });
    };

    load(getCachedStartIoConfig());

    const onCfgChanged = (e: Event) => {
      const detail = (e as CustomEvent)?.detail as StartIoConfig | undefined;
      load(detail || getCachedStartIoConfig());
    };
    window.addEventListener(STARTIO_CONFIG_CHANGED_EVENT, onCfgChanged);

    return () => {
      cancelled = true;
      window.removeEventListener(STARTIO_CONFIG_CHANGED_EVENT, onCfgChanged);
    };
  }, [enabled, placement]);

  return adSlide;
}
