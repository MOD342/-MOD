import { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';

export type RemoteAdProvider = 'adsterra' | 'hybrid' | 'startio' | 'custom' | 'off';
export type RemoteAdSlotName = 'native' | 'banner320' | 'banner300';

export interface RemoteAdsPlacements {
  homeBanner: boolean;
  mangaBanner: boolean;
  homeNative: boolean;
  communityFeed: boolean;
  rewardedModal: boolean;
  dailyAppOpenVideo: boolean;
}

export interface RemoteAdsConfig {
  enabled: boolean;
  provider: RemoteAdProvider;
  useWorkerFrame: boolean;
  frameOrigin: string;
  version: number;
  nativeBannerCode: string;
  banner320Code: string;
  banner300Code: string;
  directLinkUrl: string;
  vastTagUrl: string;
  videoPriority: boolean;
  communityEveryNPosts: number;
  batchUnlockMinutes: number;
  placements: RemoteAdsPlacements;
}

export const REMOTE_ADS_STORAGE_KEY = 'otaku_remote_ads_cfg_v1';
export const REMOTE_ADS_CHANGED_EVENT = 'otaku:remote-ads-changed';
export const BATCH_AD_UNLOCK_UNTIL_KEY = 'otaku_batch_ad_unlock_until_v1';
export const DEFAULT_AD_FRAME_ORIGIN = 'https://mod.z-mod342.workers.dev';

// Default active HilltopAds VAST 3.0 video interstitial/rewarded tag (remotely overridable in AdminDashboard)
export const DEFAULT_HILLTOPADS_VAST_URL =
  'https://second-director.com/d/m/F.zgdfGPNZviZlGOUK/Vewmg9CuAZPU/lVkHPwTCcb4mMhD_Mo2/NkjbU/tVNvzNg/wWM_zVY/2/OAQC';

// Default active Adsterra units (can be overridden remotely at any time from AdminDashboard -> globalSettings/monetization)
export const DEFAULT_ADSTERRA_NATIVE_CODE = `<script async fetchpriority="high" data-cfasync="false" src="https://bauval.org/21/0dc4aa484c384b056a1152b12172f75e"></script><div id="container-0dc4aa484c384b056a1152b12172f75e"></div>`;

export const DEFAULT_ADSTERRA_BANNER_320_CODE = `<script>atOptions = {'key':'abc24aff78484555e902dfbcabeb0a3b','format':'iframe','height':50,'width':320,'params':{}};</script><script data-cfasync="false" src="https://bauval.org/22/abc24aff78484555e902dfbcabeb0a3b"></script>`;

export const DEFAULT_ADSTERRA_BANNER_300_CODE = `<script>atOptions = {'key':'6367cf20d83d890bf13984dc5bb0e6db','format':'iframe','height':250,'width':300,'params':{}};</script><script data-cfasync="false" src="https://bauval.org/22/6367cf20d83d890bf13984dc5bb0e6db"></script>`;

export const DEFAULT_ADSTERRA_DIRECT_LINK = 'https://araplhn.org/4/6d8531588e0ae482164d2ae5fca2068c';

export const DEFAULT_REMOTE_ADS_PLACEMENTS: RemoteAdsPlacements = {
  homeBanner: true,
  mangaBanner: true,
  homeNative: true,
  communityFeed: true,
  rewardedModal: true,
  dailyAppOpenVideo: true,
};

export const DEFAULT_REMOTE_ADS_CONFIG: RemoteAdsConfig = {
  enabled: true,
  provider: 'adsterra',
  useWorkerFrame: true,
  frameOrigin: DEFAULT_AD_FRAME_ORIGIN,
  version: 1,
  nativeBannerCode: DEFAULT_ADSTERRA_NATIVE_CODE,
  banner320Code: DEFAULT_ADSTERRA_BANNER_320_CODE,
  banner300Code: DEFAULT_ADSTERRA_BANNER_300_CODE,
  directLinkUrl: DEFAULT_ADSTERRA_DIRECT_LINK,
  vastTagUrl: DEFAULT_HILLTOPADS_VAST_URL,
  videoPriority: true,
  communityEveryNPosts: 5,
  batchUnlockMinutes: 5,
  placements: { ...DEFAULT_REMOTE_ADS_PLACEMENTS },
};

export function isBatchDownloadAdUnlocked(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const until = Number(localStorage.getItem(BATCH_AD_UNLOCK_UNTIL_KEY) || 0);
    return Number.isFinite(until) && until > Date.now();
  } catch {
    return false;
  }
}

export function markBatchDownloadUnlocked(minutes = 5): void {
  const safeMin = Math.max(0, Math.min(60, Number(minutes) || 0));
  if (safeMin <= 0) return;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(BATCH_AD_UNLOCK_UNTIL_KEY, String(Date.now() + safeMin * 60_000));
    }
  } catch {}
}

function sanitizeFrameOrigin(raw?: string): string {
  const clean = String(raw || '').trim().replace(/\/+$/, '');
  if (!clean) return DEFAULT_AD_FRAME_ORIGIN;
  try {
    const parsed = new URL(clean);
    if (parsed.protocol === 'https:') return parsed.origin;
  } catch {}
  return DEFAULT_AD_FRAME_ORIGIN;
}

function sanitizeHttpsUrl(raw?: string, fallback = ''): string {
  const clean = String(raw || '').trim();
  if (!clean) return fallback;
  try {
    const parsed = new URL(clean);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
  } catch {}
  return fallback;
}

export function normalizeRemoteAdsPlacements(
  raw?: Partial<RemoteAdsPlacements> | null,
): RemoteAdsPlacements {
  return {
    homeBanner: raw?.homeBanner !== false,
    mangaBanner: raw?.mangaBanner !== false,
    homeNative: raw?.homeNative !== false,
    communityFeed: raw?.communityFeed !== false,
    rewardedModal: raw?.rewardedModal !== false,
    dailyAppOpenVideo: raw?.dailyAppOpenVideo !== false,
  };
}

export function normalizeRemoteAdsConfig(raw?: any): RemoteAdsConfig {
  const src = raw?.remoteAds && typeof raw.remoteAds === 'object' ? raw.remoteAds : raw || {};
  const providerRaw = String(src.provider || '').toLowerCase();
  const provider: RemoteAdProvider =
    providerRaw === 'adsterra' ||
    providerRaw === 'hybrid' ||
    providerRaw === 'startio' ||
    providerRaw === 'custom' ||
    providerRaw === 'off'
      ? (providerRaw as RemoteAdProvider)
      : 'adsterra';

  const hasExplicitNative = typeof src.nativeBannerCode === 'string';
  const hasExplicit320 = typeof src.banner320Code === 'string';
  const hasExplicit300 = typeof src.banner300Code === 'string';
  const hasExplicitVast = typeof src.vastTagUrl === 'string';

  const fallbackVast = sanitizeHttpsUrl(raw?.vastTagUrl, DEFAULT_HILLTOPADS_VAST_URL);
  const rawEvery = Number(src.communityEveryNPosts);
  const communityEveryNPosts = Number.isFinite(rawEvery)
    ? Math.max(2, Math.min(20, Math.round(rawEvery)))
    : 5;
  const rawUnlock = Number(src.batchUnlockMinutes);
  const batchUnlockMinutes = Number.isFinite(rawUnlock)
    ? Math.max(0, Math.min(60, Math.round(rawUnlock)))
    : 5;

  return {
    enabled: src.enabled !== false && provider !== 'off',
    provider,
    useWorkerFrame: src.useWorkerFrame !== false,
    frameOrigin: sanitizeFrameOrigin(src.frameOrigin),
    version: Number.isFinite(Number(src.version)) && Number(src.version) > 0 ? Number(src.version) : 1,
    nativeBannerCode: hasExplicitNative
      ? src.nativeBannerCode
      : DEFAULT_ADSTERRA_NATIVE_CODE,
    banner320Code: hasExplicit320
      ? src.banner320Code
      : DEFAULT_ADSTERRA_BANNER_320_CODE,
    banner300Code: hasExplicit300
      ? src.banner300Code
      : DEFAULT_ADSTERRA_BANNER_300_CODE,
    directLinkUrl: sanitizeHttpsUrl(
      src.directLinkUrl || raw?.directLinkUrl,
      DEFAULT_ADSTERRA_DIRECT_LINK,
    ),
    vastTagUrl: hasExplicitVast
      ? sanitizeHttpsUrl(src.vastTagUrl, '')
      : fallbackVast,
    videoPriority: src.videoPriority !== false,
    communityEveryNPosts,
    batchUnlockMinutes,
    placements: normalizeRemoteAdsPlacements(src.placements),
  };
}

export function getCachedRemoteAdsConfig(): RemoteAdsConfig {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_REMOTE_ADS_CONFIG };
    const raw = localStorage.getItem(REMOTE_ADS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_REMOTE_ADS_CONFIG };
    return normalizeRemoteAdsConfig(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_REMOTE_ADS_CONFIG };
  }
}

export function saveCachedRemoteAdsConfig(cfg: Partial<RemoteAdsConfig>): RemoteAdsConfig {
  const normalized = normalizeRemoteAdsConfig(cfg);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(REMOTE_ADS_STORAGE_KEY, JSON.stringify(normalized));
    }
  } catch {}
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(REMOTE_ADS_CHANGED_EVENT, { detail: normalized }));
  }
  return normalized;
}

export async function fetchRemoteAdsConfigFromFirestore(): Promise<RemoteAdsConfig> {
  try {
    const snap = await getDoc(doc(db, 'globalSettings', 'monetization'));
    if (snap.exists()) {
      const data = snap.data();
      const topVast = String(data?.vastTagUrl || '').trim();
      const merged = data?.remoteAds
        ? {
            ...data.remoteAds,
            directLinkUrl: data.remoteAds.directLinkUrl || data.directLinkUrl,
            vastTagUrl:
              typeof data.remoteAds.vastTagUrl === 'string'
                ? data.remoteAds.vastTagUrl
                : topVast || DEFAULT_HILLTOPADS_VAST_URL,
          }
        : {
            ...DEFAULT_REMOTE_ADS_CONFIG,
            directLinkUrl:
              data?.directLinkUrl && !String(data.directLinkUrl).includes('effectivecpmnetwork.com')
                ? data.directLinkUrl
                : DEFAULT_ADSTERRA_DIRECT_LINK,
            vastTagUrl: topVast || DEFAULT_HILLTOPADS_VAST_URL,
          };
      return saveCachedRemoteAdsConfig(merged);
    }
  } catch {
    // Graceful fallback to cache/defaults
  }
  return getCachedRemoteAdsConfig();
}

export function getRemoteAdSlotCode(
  cfg: RemoteAdsConfig,
  slot: RemoteAdSlotName,
): string {
  if (slot === 'native') return cfg.nativeBannerCode || '';
  if (slot === 'banner320') return cfg.banner320Code || '';
  return cfg.banner300Code || '';
}

export function isRemoteAdSlotActive(
  cfg: RemoteAdsConfig,
  placement: keyof RemoteAdsPlacements,
  slot: RemoteAdSlotName,
): boolean {
  if (!cfg.enabled || cfg.provider === 'off' || cfg.provider === 'startio') return false;
  if (!cfg.placements[placement]) return false;
  return Boolean(getRemoteAdSlotCode(cfg, slot).trim());
}

export function buildRemoteAdFrameUrl(
  cfg: RemoteAdsConfig,
  slot: RemoteAdSlotName,
  theme: 'dark' | 'light' = 'dark',
): string {
  const origin = sanitizeFrameOrigin(cfg.frameOrigin);
  return `${origin}/api/ads/slot?name=${encodeURIComponent(slot)}&theme=${encodeURIComponent(theme)}&v=${encodeURIComponent(String(cfg.version || 1))}`;
}

export function useRemoteAdsConfig(): RemoteAdsConfig {
  const [cfg, setCfg] = useState<RemoteAdsConfig>(() => getCachedRemoteAdsConfig());

  useEffect(() => {
    let cancelled = false;
    const onChanged = (e: Event) => {
      if (cancelled) return;
      const detail = (e as CustomEvent)?.detail as RemoteAdsConfig | undefined;
      setCfg(detail ? normalizeRemoteAdsConfig(detail) : getCachedRemoteAdsConfig());
    };
    window.addEventListener(REMOTE_ADS_CHANGED_EVENT, onChanged);

    void fetchRemoteAdsConfigFromFirestore().then((latest) => {
      if (!cancelled) setCfg(latest);
    });

    return () => {
      cancelled = true;
      window.removeEventListener(REMOTE_ADS_CHANGED_EVENT, onChanged);
    };
  }, []);

  return cfg;
}
