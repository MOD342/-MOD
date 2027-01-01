import { Capacitor } from '@capacitor/core';

/**
 * Typed contract for window.AndroidNativeBridge injected by MainActivity.
 * Centralizes all native Android calls so React views stay clean, typed,
 * and safe when running in a standard web browser.
 */
export interface AndroidNativeBridgeContract {
  // System theme
  getSystemNightMode?: () => 'dark' | 'light';

  // Screen wake, Picture-in-Picture & Media3 ExoPlayer (Phase 1-3 hybrid native playback)
  setKeepScreenOn?: (keepOn: boolean) => boolean;
  supportsPictureInPicture?: () => boolean;
  enterPictureInPicture?: (aspectWidth: number, aspectHeight: number) => boolean;
  openNativeExoPlayer?: (
    url: string,
    title: string,
    referer: string,
    subtitleUrl: string,
    startPositionMs: number,
  ) => boolean;
  getLastNativePlayerState?: () => string;

  // External intents & players
  openExternalUrl?: (url: string) => boolean;
  openExternalPlayer?: (url: string, title: string, mimeType: string) => boolean;
  openDownloadManager?: (url: string, filename: string, mimeType: string) => boolean;
  openDownloadManagerInDir?: (url: string, relativeSubDir: string, filename: string, mimeType: string) => boolean;
  openDownloadFolder?: (relativeDir: string) => boolean;

  // Public downloads writer & background foreground downloader
  beginPublicDownloadFile?: (relativeDir: string, filename: string, mimeType: string) => string;
  appendPublicDownloadChunk?: (sessionId: string, base64Chunk: string) => boolean;
  finishPublicDownloadFile?: (sessionId: string) => string;
  abortPublicDownloadFile?: (sessionId: string) => void;
  startNativePublicUrlDownload?: (url: string, relativeDir: string, filename: string, mimeType: string) => string;
  startNativePublicUrlDownloadV2?: (
    jobKey: string,
    url: string,
    referer: string,
    relativeDir: string,
    filename: string,
    mimeType: string,
    connections: number,
  ) => string;
  startNativeHlsDownload?: (
    jobKey: string,
    segmentUrlsJson: string,
    referer: string,
    relativeDir: string,
    filename: string,
    mimeType: string,
    connections: number,
    estimatedTotalBytes: number,
  ) => string;
  getNativePublicUrlDownloadStatus?: (jobId: string) => string;
  getNativeJobStatusByKey?: (jobKey: string) => string;
  getAllNativeDownloadStatuses?: () => string;
  pauseNativePublicUrlDownload?: (jobId: string) => void;
  pauseNativeJobByKey?: (jobKey: string) => boolean;
  cancelNativePublicUrlDownload?: (jobId: string) => void;
  cancelNativePublicUrlDownloadWithDelete?: (jobId: string, deletePart: boolean) => void;
  cancelNativeJobByKey?: (jobKey: string, deletePart: boolean) => boolean;
  getNativePartProgress?: (jobKey: string) => string;
  deleteNativePart?: (jobKey: string) => void;

  // Start.io ads & consent
  setStartIoUserConsent?: (enabled: boolean) => boolean;
  getStartIoUserConsent?: () => boolean;
  getStartIoStatus?: () => string;
  configureStartIo?: (configJson: string) => boolean;
  showStartIoAppOpen?: () => boolean;
  showStartIoInterstitial?: () => boolean;
  showStartIoRewardedVideo?: () => boolean;
  loadStartIoNativeAd?: () => boolean;
  trackStartIoNativeImpression?: (adId: string) => void;
  trackStartIoNativeClick?: (adId: string) => void;
}

export interface NativeExoPlayerLaunchOptions {
  url: string;
  title?: string;
  referer?: string;
  subtitleUrl?: string;
  startPositionMs?: number;
}

export interface NativeExoPlayerSavedState {
  url: string;
  status: string;
  positionMs: number;
  durationMs: number;
  error?: string;
  updatedAt: number;
}

declare global {
  interface Window {
    AndroidNativeBridge?: AndroidNativeBridgeContract;
  }
}

export function getAndroidNativeBridge(): AndroidNativeBridgeContract | undefined {
  if (typeof window === 'undefined' || !Capacitor.isNativePlatform()) {
    return undefined;
  }
  return window.AndroidNativeBridge;
}

export function isAndroidNativeBridgeAvailable(): boolean {
  return Boolean(getAndroidNativeBridge());
}

/**
 * Keeps the Android device screen awake while watching video (works for both
 * direct <video> and embedded iframe players) with zero WakeLock permission needed.
 */
export function setNativeKeepScreenOn(keepOn: boolean): boolean {
  const bridge = getAndroidNativeBridge();
  if (typeof bridge?.setKeepScreenOn !== 'function') return false;
  try {
    return Boolean(bridge.setKeepScreenOn(Boolean(keepOn)));
  } catch {
    return false;
  }
}

export function supportsNativePictureInPicture(): boolean {
  const bridge = getAndroidNativeBridge();
  if (typeof bridge?.supportsPictureInPicture !== 'function') return false;
  try {
    return Boolean(bridge.supportsPictureInPicture());
  } catch {
    return false;
  }
}

export function enterNativePictureInPicture(aspectWidth = 16, aspectHeight = 9): boolean {
  const bridge = getAndroidNativeBridge();
  if (typeof bridge?.enterPictureInPicture !== 'function') return false;
  try {
    const w = Math.max(1, Math.round(aspectWidth || 16));
    const h = Math.max(1, Math.round(aspectHeight || 9));
    return Boolean(bridge.enterPictureInPicture(w, h));
  } catch {
    return false;
  }
}

export function supportsNativeExoPlayer(): boolean {
  const bridge = getAndroidNativeBridge();
  return typeof bridge?.openNativeExoPlayer === 'function';
}

export function openNativeExoPlayer(opts: NativeExoPlayerLaunchOptions): boolean {
  const bridge = getAndroidNativeBridge();
  const cleanUrl = String(opts?.url || '').trim();
  if (!cleanUrl || typeof bridge?.openNativeExoPlayer !== 'function') return false;
  try {
    return Boolean(
      bridge.openNativeExoPlayer(
        cleanUrl,
        String(opts.title || 'اوتاكو MOD').trim(),
        String(opts.referer || '').trim(),
        String(opts.subtitleUrl || '').trim(),
        Math.max(0, Math.round(Number(opts.startPositionMs || 0))),
      ),
    );
  } catch {
    return false;
  }
}

export function getLastNativePlayerState(): NativeExoPlayerSavedState | null {
  const bridge = getAndroidNativeBridge();
  if (typeof bridge?.getLastNativePlayerState !== 'function') return null;
  try {
    const raw = bridge.getLastNativePlayerState();
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== 'object' || !parsed.url) return null;
    return {
      url: String(parsed.url),
      status: String(parsed.status || ''),
      positionMs: Number(parsed.positionMs || 0),
      durationMs: Number(parsed.durationMs || 0),
      error: parsed.error ? String(parsed.error) : undefined,
      updatedAt: Number(parsed.updatedAt || 0),
    };
  } catch {
    return null;
  }
}

/**
 * Subscribe to Android Picture-in-Picture mode changes emitted by MainActivity.
 */
export function subscribeNativePipModeChange(listener: (isInPip: boolean) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<boolean>).detail;
    listener(Boolean(detail));
  };
  window.addEventListener('otaku:pip-mode-change', handler);
  return () => window.removeEventListener('otaku:pip-mode-change', handler);
}
