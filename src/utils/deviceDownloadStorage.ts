import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { getAndroidNativeBridge, type AndroidNativeBridgeContract } from './nativeBridge';

export const APP_DOWNLOADS_ROOT_FOLDER = 'اوتاكو MOD';
export const ANIME_SECTION_FOLDER = 'الأنمي';
export const MANGA_SECTION_FOLDER = 'المانجا والمانهوا';

const FS_HANDLE_DB = 'otakumod_fs_handles_v1';
const FS_HANDLE_STORE = 'handles';
const DOWNLOADS_DIR_HANDLE_KEY = 'downloads_root_dir';
const NATIVE_CHUNK_BYTES = 512 * 1024; // 512 KB slices to keep WebView & Bridge memory minimal

export interface DownloadFolderContext {
  itemType?: 'episode' | 'chapter';
  workTitle?: string;
  englishTitle?: string;
  romajiTitle?: string;
}

export interface ResolvedDownloadLocation {
  appFolder: string;
  sectionFolder: string;
  workFolder: string;
  relativeDir: string;
  displayDir: string;
}

export interface SaveToDeviceResult {
  savedToPublicDownloads: boolean;
  usedBrowserFallback: boolean;
  displayPath: string;
  relativeDir: string;
  nativeUri?: string;
  error?: string;
}

export interface NativeDirectDownloadProgress {
  downloadedBytes: number;
  totalBytes: number;
  progress: number;
  speedBps: number;
}

export interface OpenWorkFolderResult {
  opened: boolean;
  displayDir: string;
  relativeDir: string;
}

/**
 * Sanitizes a single directory or file segment for Android MediaStore, FAT32/exFAT,
 * Windows, macOS, and Linux filesystems while preserving Arabic & English text.
 */
export function sanitizePathSegment(raw: string | null | undefined, fallback = 'عمل'): string {
  let cleaned = String(raw || '')
    .replace(/[/\\:]+/g, ' - ')
    .replace(/[<>"|?*\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Remove leading/trailing dots and spaces (forbidden on Windows/some Android storage drivers)
  cleaned = cleaned.replace(/^[.\s]+|[.\s]+$/g, '');

  if (!cleaned || cleaned === '.' || cleaned === '..') {
    cleaned = fallback;
  }

  if (cleaned.length > 80) {
    cleaned = cleaned.slice(0, 80).replace(/[.\s-]+$/g, '').trim() || fallback;
  }

  return cleaned;
}

export function sanitizeDownloadFilename(
  raw: string | null | undefined,
  fallback = 'file.mp4',
): string {
  const input = String(raw || '').trim() || fallback;
  const lastDot = input.lastIndexOf('.');
  const hasExt = lastDot > 0 && lastDot < input.length - 1 && input.length - lastDot <= 8;
  const rawBase = hasExt ? input.slice(0, lastDot) : input;
  const rawExt = hasExt ? input.slice(lastDot + 1).replace(/[^a-zA-Z0-9]/g, '').toLowerCase() : '';

  const safeBase = sanitizePathSegment(rawBase, 'file');
  return rawExt ? `${safeBase}.${rawExt}` : safeBase;
}

export function resolveDownloadFolderLocation(
  ctx: DownloadFolderContext,
): ResolvedDownloadLocation {
  const sectionFolder =
    ctx.itemType === 'chapter' ? MANGA_SECTION_FOLDER : ANIME_SECTION_FOLDER;
  const rawWorkTitle = ctx.workTitle || ctx.englishTitle || ctx.romajiTitle || 'عمل';
  const workFolder = sanitizePathSegment(rawWorkTitle, 'عمل');
  const relativeDir = `${APP_DOWNLOADS_ROOT_FOLDER}/${sectionFolder}/${workFolder}`;
  const displayDir = `التنزيلات / ${APP_DOWNLOADS_ROOT_FOLDER} / ${sectionFolder} / ${workFolder}`;

  return {
    appFolder: APP_DOWNLOADS_ROOT_FOLDER,
    sectionFolder,
    workFolder,
    relativeDir,
    displayDir,
  };
}

export function inferImageExtension(mimeType?: string | null, fallback = 'jpg'): string {
  const ct = String(mimeType || '').toLowerCase();
  if (ct.includes('png')) return 'png';
  if (ct.includes('webp')) return 'webp';
  if (ct.includes('gif')) return 'gif';
  if (ct.includes('avif')) return 'avif';
  if (ct.includes('jpeg') || ct.includes('jpg')) return 'jpg';
  return fallback;
}

function getNativeBridge(): AndroidNativeBridgeContract | undefined {
  return getAndroidNativeBridge();
}

export function hasNativePublicDownloadWriter(): boolean {
  if (!Capacitor.isNativePlatform()) return false;
  const bridge = getNativeBridge();
  return Boolean(
    bridge?.beginPublicDownloadFile &&
      bridge?.appendPublicDownloadChunk &&
      bridge?.finishPublicDownloadFile,
  );
}

export function hasNativeDirectUrlDownloader(): boolean {
  if (!Capacitor.isNativePlatform()) return false;
  const bridge = getNativeBridge();
  return Boolean(
    (bridge?.startNativePublicUrlDownloadV2 || bridge?.startNativePublicUrlDownload) &&
      bridge?.getNativePublicUrlDownloadStatus &&
      bridge?.cancelNativePublicUrlDownload,
  );
}

export function hasNativeHlsDownloader(): boolean {
  if (!Capacitor.isNativePlatform()) return false;
  const bridge = getNativeBridge();
  return Boolean(
    typeof bridge?.startNativeHlsDownload === 'function' &&
      typeof bridge?.getNativePublicUrlDownloadStatus === 'function',
  );
}

export interface NativeDownloadJobStatus {
  jobId?: string;
  jobKey: string;
  mode?: 'mp4' | 'hls' | 'chunks' | 'stream';
  status: 'downloading' | 'paused' | 'completed' | 'failed' | 'cancelled' | 'unknown';
  downloadedBytes: number;
  totalBytes: number;
  completedChunks?: number;
  totalChunks?: number;
  isEstimatedSize?: boolean;
  displayPath?: string;
  uri?: string;
  error?: string;
  speedBps?: number;
  updatedAt?: number;
}

export function getNativeJobStatusByKey(jobKey: string): NativeDownloadJobStatus | null {
  if (!Capacitor.isNativePlatform() || !jobKey) return null;
  try {
    const bridge = getNativeBridge();
    if (typeof bridge?.getNativeJobStatusByKey === 'function') {
      const raw = bridge.getNativeJobStatusByKey(jobKey);
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (parsed && typeof parsed === 'object' && parsed.status && parsed.status !== 'unknown') {
        return {
          jobId: parsed.jobId ? String(parsed.jobId) : undefined,
          jobKey: String(parsed.jobKey || jobKey),
          mode: parsed.mode,
          status: parsed.status,
          downloadedBytes: Number(parsed.downloadedBytes || 0),
          totalBytes: Number(parsed.totalBytes || 0),
          completedChunks: Number(parsed.completedChunks || 0),
          totalChunks: Number(parsed.totalChunks || 0),
          isEstimatedSize: Boolean(parsed.isEstimatedSize),
          displayPath: parsed.displayPath ? String(parsed.displayPath) : undefined,
          uri: parsed.uri ? String(parsed.uri) : undefined,
          error: parsed.error ? String(parsed.error) : undefined,
          speedBps: Number(parsed.speedBps || 0),
          updatedAt: Number(parsed.updatedAt || 0),
        };
      }
    }
  } catch {}
  return null;
}

export function getAllNativeDownloadStatuses(): NativeDownloadJobStatus[] {
  if (!Capacitor.isNativePlatform()) return [];
  try {
    const bridge = getNativeBridge();
    if (typeof bridge?.getAllNativeDownloadStatuses === 'function') {
      const raw = bridge.getAllNativeDownloadStatuses();
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (Array.isArray(parsed)) {
        return parsed.map((st: any) => ({
          jobId: st?.jobId ? String(st.jobId) : undefined,
          jobKey: String(st?.jobKey || ''),
          mode: st?.mode,
          status: st?.status || 'unknown',
          downloadedBytes: Number(st?.downloadedBytes || 0),
          totalBytes: Number(st?.totalBytes || 0),
          completedChunks: Number(st?.completedChunks || 0),
          totalChunks: Number(st?.totalChunks || 0),
          isEstimatedSize: Boolean(st?.isEstimatedSize),
          displayPath: st?.displayPath ? String(st.displayPath) : undefined,
          uri: st?.uri ? String(st.uri) : undefined,
          error: st?.error ? String(st.error) : undefined,
          speedBps: Number(st?.speedBps || 0),
          updatedAt: Number(st?.updatedAt || 0),
        }));
      }
    }
  } catch {}
  return [];
}

export function pauseNativeJobByKey(jobKey: string): boolean {
  if (!Capacitor.isNativePlatform() || !jobKey) return false;
  try {
    const bridge = getNativeBridge();
    if (typeof bridge?.pauseNativeJobByKey === 'function') {
      return Boolean(bridge.pauseNativeJobByKey(jobKey));
    }
  } catch {}
  return false;
}

export function cancelNativeJobByKey(jobKey: string, deletePart = false): boolean {
  if (!Capacitor.isNativePlatform() || !jobKey) return false;
  try {
    const bridge = getNativeBridge();
    if (typeof bridge?.cancelNativeJobByKey === 'function') {
      return Boolean(bridge.cancelNativeJobByKey(jobKey, deletePart));
    }
  } catch {}
  return false;
}

export function getNativePartFileProgress(jobKey: string): {
  downloadedBytes: number;
  totalBytes: number;
  completedChunks?: number;
  totalChunks?: number;
  mode?: string;
} {
  if (!Capacitor.isNativePlatform() || !jobKey) {
    return { downloadedBytes: 0, totalBytes: 0 };
  }
  try {
    const bridge = getNativeBridge();
    if (typeof bridge?.getNativePartProgress === 'function') {
      const raw = bridge.getNativePartProgress(jobKey);
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return {
        downloadedBytes: Number(parsed?.downloadedBytes || 0),
        totalBytes: Number(parsed?.totalBytes || 0),
        completedChunks: Number(parsed?.completedChunks || 0),
        totalChunks: Number(parsed?.totalChunks || 0),
        mode: parsed?.mode ? String(parsed.mode) : undefined,
      };
    }
  } catch {}
  return { downloadedBytes: 0, totalBytes: 0 };
}

export function deleteNativePartFile(jobKey: string): void {
  if (!Capacitor.isNativePlatform() || !jobKey) return;
  try {
    const bridge = getNativeBridge();
    bridge?.deleteNativePart?.(jobKey);
  } catch {}
}

export async function openWorkDownloadFolder(
  ctx: DownloadFolderContext,
): Promise<OpenWorkFolderResult> {
  const loc = resolveDownloadFolderLocation(ctx);
  if (Capacitor.isNativePlatform()) {
    const bridge = getNativeBridge();
    if (bridge?.openDownloadFolder) {
      try {
        const opened = Boolean(bridge.openDownloadFolder(loc.relativeDir));
        return { opened, displayDir: loc.displayDir, relativeDir: loc.relativeDir };
      } catch {}
    }
  }
  return { opened: false, displayDir: loc.displayDir, relativeDir: loc.relativeDir };
}

export async function watchNativeJobUntilDone(
  jobId: string,
  jobKey: string,
  loc: ResolvedDownloadLocation,
  safeFile: string,
  signal: AbortSignal,
  onProgress?: (p: NativeDirectDownloadProgress & { isEstimatedSize?: boolean }) => void,
): Promise<SaveToDeviceResult & { downloadedBytes: number; totalBytes: number; paused?: boolean }> {
  const bridge = getNativeBridge();

  const onAbort = () => {
    try {
      const isRemoved = signal.reason === 'removed';
      if (!isRemoved) {
        if (typeof bridge.pauseNativePublicUrlDownload === 'function') {
          bridge.pauseNativePublicUrlDownload(jobId);
        }
        if (typeof bridge.pauseNativeJobByKey === 'function') {
          bridge.pauseNativeJobByKey(jobKey);
        }
      } else {
        if (typeof bridge.cancelNativePublicUrlDownloadWithDelete === 'function') {
          bridge.cancelNativePublicUrlDownloadWithDelete(jobId, true);
        } else if (typeof bridge.cancelNativePublicUrlDownload === 'function') {
          bridge.cancelNativePublicUrlDownload(jobId);
        }
      }
    } catch {}
  };
  if (signal.aborted) {
    onAbort();
    throw new Error('ABORTED');
  }
  signal.addEventListener('abort', onAbort, { once: true });

  let prevBytes = 0;
  let prevAt = Date.now();
  let initializedPrev = false;

  try {
    while (true) {
      if (signal.aborted) {
        throw new Error('ABORTED');
      }
      await new Promise((r) => setTimeout(r, 380));
      if (signal.aborted) {
        throw new Error('ABORTED');
      }
      const raw = jobId
        ? bridge.getNativePublicUrlDownloadStatus(jobId)
        : bridge.getNativeJobStatusByKey?.(jobKey);
      const st = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!st || st.status === 'unknown') {
        return {
          savedToPublicDownloads: false,
          usedBrowserFallback: false,
          displayPath: `${loc.displayDir} / ${safeFile}`,
          relativeDir: loc.relativeDir,
          downloadedBytes: 0,
          totalBytes: 0,
          error: 'native_job_lost',
        };
      }

      const downloadedBytes = Number(st.downloadedBytes || 0);
      const totalBytes = Number(st.totalBytes || 0);
      const completedChunks = Number(st.completedChunks || 0);
      const totalChunks = Number(st.totalChunks || 0);
      const now = Date.now();
      if (!initializedPrev) {
        prevBytes = downloadedBytes;
        prevAt = now;
        initializedPrev = true;
      }
      const dt = Math.max(150, now - prevAt);
      const computedSpeed = Math.max(0, Math.round(((downloadedBytes - prevBytes) * 1000) / dt));
      const speedBps = Number(st.speedBps || 0) > 0 ? Number(st.speedBps) : computedSpeed;
      prevBytes = downloadedBytes;
      prevAt = now;

      const progress =
        totalChunks > 0 && st.mode === 'hls'
          ? Math.min(99, Math.max(1, Math.round((completedChunks / totalChunks) * 100)))
          : totalBytes > 0
            ? Math.min(99, Math.max(1, Math.round((downloadedBytes / totalBytes) * 100)))
            : Math.min(92, Math.max(3, Math.round((downloadedBytes / (downloadedBytes + 90 * 1024 * 1024)) * 92)));

      if (st.status === 'completed') {
        return {
          savedToPublicDownloads: true,
          usedBrowserFallback: false,
          displayPath: String(st.displayPath || `${loc.displayDir} / ${safeFile}`),
          relativeDir: loc.relativeDir,
          nativeUri: st.uri ? String(st.uri) : undefined,
          downloadedBytes,
          totalBytes: totalBytes || downloadedBytes,
        };
      }

      if (st.status === 'paused') {
        return {
          savedToPublicDownloads: false,
          usedBrowserFallback: false,
          paused: true,
          displayPath: `${loc.displayDir} / ${safeFile}`,
          relativeDir: loc.relativeDir,
          downloadedBytes,
          totalBytes,
        };
      }

      if (st.status === 'failed' || st.status === 'cancelled') {
        return {
          savedToPublicDownloads: false,
          usedBrowserFallback: false,
          displayPath: `${loc.displayDir} / ${safeFile}`,
          relativeDir: loc.relativeDir,
          downloadedBytes,
          totalBytes,
          error: String(st.error || st.status),
        };
      }

      onProgress?.({
        downloadedBytes,
        totalBytes,
        progress,
        speedBps,
        isEstimatedSize: Boolean(st.isEstimatedSize),
      });
    }
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
}

export async function downloadUrlViaAndroidNativeBridge(
  url: string,
  ctx: DownloadFolderContext,
  filename: string,
  mimeType: string,
  signal: AbortSignal,
  onProgress?: (p: NativeDirectDownloadProgress) => void,
  opts?: {
    jobKey?: string;
    referer?: string;
    connections?: number;
  },
): Promise<SaveToDeviceResult & { downloadedBytes: number; totalBytes: number; paused?: boolean }> {
  const loc = resolveDownloadFolderLocation(ctx);
  const safeFile = sanitizeDownloadFilename(filename);
  const bridge = getNativeBridge();
  if (!hasNativeDirectUrlDownloader()) {
    return {
      savedToPublicDownloads: false,
      usedBrowserFallback: false,
      displayPath: `${loc.displayDir} / ${safeFile}`,
      relativeDir: loc.relativeDir,
      downloadedBytes: 0,
      totalBytes: 0,
      error: 'native_downloader_unavailable',
    };
  }

  let jobId = '';
  const jobKey = opts?.jobKey || `${loc.relativeDir}::${safeFile}`;
  const connections = Math.max(1, Math.min(6, Number(opts?.connections || 4)));

  try {
    const startRaw =
      typeof bridge.startNativePublicUrlDownloadV2 === 'function'
        ? bridge.startNativePublicUrlDownloadV2(
            jobKey,
            url,
            opts?.referer || '',
            loc.relativeDir,
            safeFile,
            mimeType || 'video/mp4',
            connections,
          )
        : bridge.startNativePublicUrlDownload(
            url,
            loc.relativeDir,
            safeFile,
            mimeType || 'video/mp4',
          );
    const startJson = typeof startRaw === 'string' ? JSON.parse(startRaw) : startRaw;
    if (!startJson?.ok || !startJson?.jobId) {
      return {
        savedToPublicDownloads: false,
        usedBrowserFallback: false,
        displayPath: `${loc.displayDir} / ${safeFile}`,
        relativeDir: loc.relativeDir,
        downloadedBytes: 0,
        totalBytes: 0,
        error: String(startJson?.error || 'start_failed'),
      };
    }
    jobId = String(startJson.jobId);
    return await watchNativeJobUntilDone(jobId, jobKey, loc, safeFile, signal, onProgress);
  } catch (err: any) {
    if (jobId) {
      try {
        const isRemoved = signal.reason === 'removed';
        if (!isRemoved) {
          bridge.pauseNativePublicUrlDownload?.(jobId);
          bridge.pauseNativeJobByKey?.(jobKey);
        } else if (typeof bridge.cancelNativePublicUrlDownloadWithDelete === 'function') {
          bridge.cancelNativePublicUrlDownloadWithDelete(jobId, true);
        } else {
          bridge.cancelNativePublicUrlDownload?.(jobId);
        }
      } catch {}
    }
    throw err;
  }
}

export async function startNativeHlsDownloadViaAndroidBridge(
  segmentUrls: string[],
  ctx: DownloadFolderContext,
  filename: string,
  mimeType: string,
  signal: AbortSignal,
  onProgress?: (p: NativeDirectDownloadProgress & { isEstimatedSize?: boolean }) => void,
  opts?: {
    jobKey?: string;
    referer?: string;
    connections?: number;
    estimatedTotalBytes?: number;
  },
): Promise<SaveToDeviceResult & { downloadedBytes: number; totalBytes: number; paused?: boolean }> {
  const loc = resolveDownloadFolderLocation(ctx);
  const safeFile = sanitizeDownloadFilename(filename, 'Episode.ts');
  const bridge = getNativeBridge();
  if (!hasNativeHlsDownloader()) {
    return {
      savedToPublicDownloads: false,
      usedBrowserFallback: false,
      displayPath: `${loc.displayDir} / ${safeFile}`,
      relativeDir: loc.relativeDir,
      downloadedBytes: 0,
      totalBytes: 0,
      error: 'native_hls_unavailable',
    };
  }

  let jobId = '';
  const jobKey = opts?.jobKey || `${loc.relativeDir}::${safeFile}`;
  const connections = Math.max(2, Math.min(6, Number(opts?.connections || 4)));
  const estTotal = Math.max(0, Math.round(Number(opts?.estimatedTotalBytes || 0)));

  try {
    const startRaw = bridge.startNativeHlsDownload(
      jobKey,
      JSON.stringify(segmentUrls),
      opts?.referer || '',
      loc.relativeDir,
      safeFile,
      mimeType || 'application/octet-stream',
      connections,
      estTotal,
    );
    const startJson = typeof startRaw === 'string' ? JSON.parse(startRaw) : startRaw;
    if (!startJson?.ok || !startJson?.jobId) {
      return {
        savedToPublicDownloads: false,
        usedBrowserFallback: false,
        displayPath: `${loc.displayDir} / ${safeFile}`,
        relativeDir: loc.relativeDir,
        downloadedBytes: 0,
        totalBytes: 0,
        error: String(startJson?.error || 'start_hls_failed'),
      };
    }
    jobId = String(startJson.jobId);
    return await watchNativeJobUntilDone(jobId, jobKey, loc, safeFile, signal, onProgress);
  } catch (err: any) {
    if (jobId) {
      try {
        const isRemoved = signal.reason === 'removed';
        if (!isRemoved) {
          bridge.pauseNativePublicUrlDownload?.(jobId);
          bridge.pauseNativeJobByKey?.(jobKey);
        } else {
          bridge.cancelNativePublicUrlDownloadWithDelete?.(jobId, true);
        }
      } catch {}
    }
    throw err;
  }
}

export async function withActiveDownloadWebLock<T>(task: () => Promise<T>): Promise<T> {
  if (
    typeof navigator === 'undefined' ||
    Capacitor.isNativePlatform() ||
    !(navigator as any).locks?.request
  ) {
    return task();
  }
  return new Promise<T>((resolve, reject) => {
    try {
      (navigator as any).locks
        .request('otaku_active_downloads_lock', async () => {
          return await task();
        })
        .then(resolve, reject);
    } catch {
      task().then(resolve, reject);
    }
  });
}

export interface WebBackgroundFetchResult {
  supported: boolean;
  started: boolean;
  registration?: any;
}

export async function tryStartWebBackgroundFetchDownload(
  itemId: string,
  url: string,
  title: string,
  downloadTotalBytes: number,
): Promise<WebBackgroundFetchResult> {
  if (
    typeof window === 'undefined' ||
    Capacitor.isNativePlatform() ||
    !('serviceWorker' in navigator)
  ) {
    return { supported: false, started: false };
  }
  try {
    const reg: any = await navigator.serviceWorker.ready;
    if (!reg || !reg.backgroundFetch || typeof reg.backgroundFetch.fetch !== 'function') {
      return { supported: false, started: false };
    }
    const fetchId = `otaku_bgdl_${itemId}`;
    try {
      const existing = await reg.backgroundFetch.get(fetchId);
      if (existing && !existing.result) {
        return { supported: true, started: true, registration: existing };
      }
    } catch {}
    const bgReg = await reg.backgroundFetch.fetch(fetchId, [url], {
      title,
      icons: [{ src: '/app_icon.png', sizes: '192x192', type: 'image/png' }],
      downloadTotal: Math.max(0, Math.round(downloadTotalBytes || 0)),
    });
    return { supported: true, started: true, registration: bgReg };
  } catch {
    return { supported: true, started: false };
  }
}

export async function readSwBackgroundFetchRecord(itemId: string): Promise<{
  status?: 'completed' | 'failed' | 'aborted';
  downloadedBytes?: number;
  totalBytes?: number;
  mimeType?: string;
} | null> {
  if (typeof indexedDB === 'undefined' || Capacitor.isNativePlatform()) return null;
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open('otaku_sw_bg_db', 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('kv')) {
          db.createObjectStore('kv');
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        const finish = (val: any) => {
          try { db.close(); } catch {}
          resolve(val);
        };
        try {
          const tx = db.transaction('kv', 'readonly');
          const r = tx.objectStore('kv').get(`bgdl:${itemId}`);
          r.onsuccess = () => finish(r.result || null);
          r.onerror = () => finish(null);
          tx.onabort = () => finish(null);
        } catch {
          finish(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function deleteSwBackgroundFetchRecord(itemId: string): Promise<void> {
  if (typeof indexedDB === 'undefined' || Capacitor.isNativePlatform()) return;
  try {
    const req = indexedDB.open('otaku_sw_bg_db', 1);
    req.onsuccess = () => {
      const db = req.result;
      try {
        const tx = db.transaction('kv', 'readwrite');
        tx.objectStore('kv').delete(`bgdl:${itemId}`);
        tx.oncomplete = () => { try { db.close(); } catch {} };
        tx.onerror = () => { try { db.close(); } catch {} };
      } catch {
        try { db.close(); } catch {}
      }
    };
  } catch {}
}

function openHandlesDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(FS_HANDLE_DB, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(FS_HANDLE_STORE)) {
          db.createObjectStore(FS_HANDLE_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readStoredDirHandle(): Promise<any | null> {
  const db = await openHandlesDb();
  if (!db) return null;
  return new Promise((resolve) => {
    const done = (val: any | null) => {
      try {
        db.close();
      } catch {}
      resolve(val);
    };
    try {
      const tx = db.transaction(FS_HANDLE_STORE, 'readonly');
      const req = tx.objectStore(FS_HANDLE_STORE).get(DOWNLOADS_DIR_HANDLE_KEY);
      req.onsuccess = () => done(req.result || null);
      req.onerror = () => done(null);
      tx.onabort = () => done(null);
    } catch {
      done(null);
    }
  });
}

async function saveStoredDirHandle(handle: any | null): Promise<void> {
  const db = await openHandlesDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const done = () => {
      try {
        db.close();
      } catch {}
      resolve();
    };
    try {
      const tx = db.transaction(FS_HANDLE_STORE, 'readwrite');
      const store = tx.objectStore(FS_HANDLE_STORE);
      if (handle) store.put(handle, DOWNLOADS_DIR_HANDLE_KEY);
      else store.delete(DOWNLOADS_DIR_HANDLE_KEY);
      tx.oncomplete = done;
      tx.onerror = done;
      tx.onabort = done;
    } catch {
      done();
    }
  });
}

export function isBrowserDirectoryPickerSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    !Capacitor.isNativePlatform() &&
    typeof (window as any).showDirectoryPicker === 'function'
  );
}

export async function getSavedBrowserDownloadsFolderName(): Promise<string | null> {
  if (!isBrowserDirectoryPickerSupported()) return null;
  try {
    const handle = await readStoredDirHandle();
    if (!handle) return null;
    if (typeof handle.queryPermission === 'function') {
      const state = await handle.queryPermission({ mode: 'readwrite' });
      if (state !== 'granted') return null;
    }
    return String(handle.name || 'Downloads');
  } catch {
    return null;
  }
}

export async function pickBrowserDownloadsDirectory(): Promise<{
  ok: boolean;
  name?: string;
  error?: string;
}> {
  if (!isBrowserDirectoryPickerSupported()) {
    return { ok: false, error: 'هذا المتصفح لا يدعم إنشاء المجلدات تلقائياً.' };
  }
  try {
    const picker = (window as any).showDirectoryPicker;
    const handle = await picker({
      id: 'otakumod-downloads',
      mode: 'readwrite',
      startIn: 'downloads',
    });
    if (!handle) return { ok: false };
    if (typeof handle.requestPermission === 'function') {
      const perm = await handle.requestPermission({ mode: 'readwrite' });
      if (perm !== 'granted') {
        return { ok: false, error: 'لم يتم منح صلاحية الكتابة داخل المجلد.' };
      }
    }
    await saveStoredDirHandle(handle);
    return { ok: true, name: String(handle.name || 'Downloads') };
  } catch (err: any) {
    if (err?.name === 'AbortError') return { ok: false };
    return { ok: false, error: 'تعذر الوصول إلى المجلد المختار.' };
  }
}

export async function clearSavedBrowserDownloadsDirectory(): Promise<void> {
  await saveStoredDirHandle(null);
}

async function writeBlobToPickedBrowserFolder(
  relativeDir: string,
  filename: string,
  blob: Blob,
): Promise<{ ok: boolean; rootName?: string }> {
  if (!isBrowserDirectoryPickerSupported()) return { ok: false };
  try {
    const rootHandle = await readStoredDirHandle();
    if (!rootHandle) return { ok: false };

    if (typeof rootHandle.queryPermission === 'function') {
      const state = await rootHandle.queryPermission({ mode: 'readwrite' });
      if (state !== 'granted') {
        return { ok: false };
      }
    }

    const segments = relativeDir
      .split('/')
      .map((s) => sanitizePathSegment(s, 'folder'))
      .filter(Boolean);

    let currDir = rootHandle;
    for (const seg of segments) {
      currDir = await currDir.getDirectoryHandle(seg, { create: true });
    }

    const safeFile = sanitizeDownloadFilename(filename);
    const fileHandle = await currDir.getFileHandle(safeFile, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(blob);
    await writable.close();
    return { ok: true, rootName: String(rootHandle.name || 'Downloads') };
  } catch {
    return { ok: false };
  }
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode(...slice));
  }
  return btoa(parts.join(''));
}

async function writePartsViaAndroidNativeBridge(
  relativeDir: string,
  filename: string,
  mimeType: string,
  readPart: (index: number) => Promise<Blob | null>,
  partCount: number,
): Promise<{ ok: boolean; displayPath?: string; uri?: string }> {
  const bridge = getNativeBridge();
  if (!hasNativePublicDownloadWriter()) return { ok: false };

  const safeFile = sanitizeDownloadFilename(filename);
  let sessionId = '';
  try {
    const startRaw = bridge.beginPublicDownloadFile(
      relativeDir,
      safeFile,
      mimeType || 'application/octet-stream',
    );
    const startJson = typeof startRaw === 'string' ? JSON.parse(startRaw) : startRaw;
    if (!startJson?.ok || !startJson?.sessionId) {
      return { ok: false };
    }
    sessionId = String(startJson.sessionId);

    for (let p = 0; p < partCount; p++) {
      const partBlob = await readPart(p);
      if (!partBlob || partBlob.size <= 0) {
        throw new Error('MISSING_PART');
      }
      for (let offset = 0; offset < partBlob.size; offset += NATIVE_CHUNK_BYTES) {
        const slice = partBlob.slice(offset, Math.min(partBlob.size, offset + NATIVE_CHUNK_BYTES));
        const buf = await slice.arrayBuffer();
        const b64 = uint8ArrayToBase64(new Uint8Array(buf));
        const chunkOk = bridge.appendPublicDownloadChunk(sessionId, b64);
        if (!chunkOk) {
          throw new Error('NATIVE_CHUNK_WRITE_FAILED');
        }
      }
    }

    const finishRaw = bridge.finishPublicDownloadFile(sessionId);
    const finishJson = typeof finishRaw === 'string' ? JSON.parse(finishRaw) : finishRaw;
    sessionId = '';
    if (finishJson?.ok) {
      return {
        ok: true,
        displayPath: finishJson.displayPath || `التنزيلات/${relativeDir}/${safeFile}`,
        uri: finishJson.uri || undefined,
      };
    }
    return { ok: false };
  } catch {
    if (sessionId && bridge?.abortPublicDownloadFile) {
      try {
        bridge.abortPublicDownloadFile(sessionId);
      } catch {}
    }
    return { ok: false };
  }
}

async function writeBlobViaAndroidNativeBridge(
  relativeDir: string,
  filename: string,
  mimeType: string,
  blob: Blob,
): Promise<{ ok: boolean; displayPath?: string; uri?: string }> {
  return writePartsViaAndroidNativeBridge(
    relativeDir,
    filename,
    mimeType || blob.type || 'application/octet-stream',
    async () => blob,
    1,
  );
}

async function writePartsViaCapacitorFilesystemChunked(
  loc: ResolvedDownloadLocation,
  safeFile: string,
  readPart: (index: number) => Promise<Blob | null>,
  partCount: number,
): Promise<{ ok: boolean; displayPath?: string; uri?: string; isPublic?: boolean }> {
  const candidates = [
    { path: `Download/${loc.relativeDir}/${safeFile}`, dir: Directory.ExternalStorage, display: `${loc.displayDir} / ${safeFile}`, isPublic: true },
    { path: `Download/${APP_DOWNLOADS_ROOT_FOLDER}/${safeFile}`, dir: Directory.ExternalStorage, display: `التنزيلات / ${APP_DOWNLOADS_ROOT_FOLDER} / ${safeFile}`, isPublic: true },
    { path: `${loc.relativeDir}/${safeFile}`, dir: Directory.Documents, display: `المستندات / ${loc.relativeDir.replace(/\//g, ' / ')} / ${safeFile}`, isPublic: true },
    { path: `${loc.relativeDir}/${safeFile}`, dir: Directory.Data, display: `ذاكرة التطبيق / ${safeFile}`, isPublic: false },
  ];

  const SLICE_BYTES = 1024 * 1024; // 1 MB chunks for zero memory spikes

  for (const cand of candidates) {
    try {
      let wroteFirst = false;
      let uri = '';
      for (let p = 0; p < partCount; p++) {
        const partBlob = await readPart(p);
        if (!partBlob || partBlob.size <= 0) throw new Error('MISSING_PART');
        for (let off = 0; off < partBlob.size; off += SLICE_BYTES) {
          const slice = partBlob.slice(off, Math.min(partBlob.size, off + SLICE_BYTES));
          const b64 = uint8ArrayToBase64(new Uint8Array(await slice.arrayBuffer()));
          if (!wroteFirst) {
            const res = await Filesystem.writeFile({
              path: cand.path,
              data: b64,
              directory: cand.dir,
              recursive: true,
            });
            uri = res?.uri || '';
            wroteFirst = true;
          } else {
            await Filesystem.appendFile({
              path: cand.path,
              data: b64,
              directory: cand.dir,
            });
          }
        }
      }
      if (wroteFirst) {
        return {
          ok: true,
          displayPath: cand.display,
          uri: uri || undefined,
          isPublic: cand.isPublic,
        };
      }
    } catch {
      // Clean up partial failed candidate file before trying next directory
      try {
        await Filesystem.deleteFile({ path: cand.path, directory: cand.dir });
      } catch {}
    }
  }
  return { ok: false };
}

function triggerAnchorDownload(blobUrl: string, filename: string) {
  if (typeof document === 'undefined') return;
  try {
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } catch {}
}

let browserFallbackQueue: Promise<void> = Promise.resolve();
function queueBrowserFallbackDownload(blob: Blob, filename: string): Promise<void> {
  const job = browserFallbackQueue.then(async () => {
    const blobUrl = URL.createObjectURL(blob);
    triggerAnchorDownload(blobUrl, filename);
    await new Promise((r) => setTimeout(r, 550));
    setTimeout(() => {
      try {
        URL.revokeObjectURL(blobUrl);
      } catch {}
    }, 60_000);
  });
  browserFallbackQueue = job.catch(() => {});
  return job;
}

async function writePartsToPickedBrowserFolder(
  relativeDir: string,
  filename: string,
  readPart: (index: number) => Promise<Blob | null>,
  partCount: number,
): Promise<{ ok: boolean; rootName?: string }> {
  if (!isBrowserDirectoryPickerSupported()) return { ok: false };
  try {
    const rootHandle = await readStoredDirHandle();
    if (!rootHandle) return { ok: false };

    if (typeof rootHandle.queryPermission === 'function') {
      const state = await rootHandle.queryPermission({ mode: 'readwrite' });
      if (state !== 'granted') return { ok: false };
    }

    const segments = relativeDir
      .split('/')
      .map((s) => sanitizePathSegment(s, 'folder'))
      .filter(Boolean);

    let currDir = rootHandle;
    for (const seg of segments) {
      currDir = await currDir.getDirectoryHandle(seg, { create: true });
    }

    const safeFile = sanitizeDownloadFilename(filename);
    const fileHandle = await currDir.getFileHandle(safeFile, { create: true });
    const writable = await fileHandle.createWritable();
    for (let p = 0; p < partCount; p++) {
      const partBlob = await readPart(p);
      if (!partBlob) {
        await writable.close();
        return { ok: false };
      }
      await writable.write(partBlob);
    }
    await writable.close();
    return { ok: true, rootName: String(rootHandle.name || 'Downloads') };
  } catch {
    return { ok: false };
  }
}

/**
 * Streams persisted chunk parts directly to device storage (Native MediaStore/Documents/Data or Browser FS)
 * with minimal RAM usage (< 4MB peak).
 */
export async function savePartsToStructuredDownloads(
  ctx: DownloadFolderContext,
  filename: string,
  partCount: number,
  readPart: (index: number) => Promise<Blob | null>,
  opts?: { mimeType?: string; allowBrowserAnchorFallback?: boolean },
): Promise<SaveToDeviceResult> {
  const loc = resolveDownloadFolderLocation(ctx);
  const safeFile = sanitizeDownloadFilename(filename);
  const mimeType = opts?.mimeType || 'application/octet-stream';

  if (Capacitor.isNativePlatform()) {
    const nativeRes = await writePartsViaAndroidNativeBridge(
      loc.relativeDir,
      safeFile,
      mimeType,
      readPart,
      partCount,
    );
    if (nativeRes.ok) {
      return {
        savedToPublicDownloads: true,
        usedBrowserFallback: false,
        displayPath: nativeRes.displayPath || `${loc.displayDir} / ${safeFile}`,
        relativeDir: loc.relativeDir,
        nativeUri: nativeRes.uri,
      };
    }

    const fsRes = await writePartsViaCapacitorFilesystemChunked(
      loc,
      safeFile,
      readPart,
      partCount,
    );
    if (fsRes.ok) {
      return {
        savedToPublicDownloads: Boolean(fsRes.isPublic),
        usedBrowserFallback: !fsRes.isPublic,
        displayPath: fsRes.displayPath || `${loc.displayDir} / ${safeFile}`,
        relativeDir: loc.relativeDir,
        nativeUri: fsRes.uri,
      };
    }

    return {
      savedToPublicDownloads: false,
      usedBrowserFallback: false,
      displayPath: `${loc.displayDir} / ${safeFile}`,
      relativeDir: loc.relativeDir,
    };
  }

  const webFsRes = await writePartsToPickedBrowserFolder(
    loc.relativeDir,
    safeFile,
    readPart,
    partCount,
  );
  if (webFsRes.ok) {
    return {
      savedToPublicDownloads: true,
      usedBrowserFallback: false,
      displayPath: `${webFsRes.rootName || 'التنزيلات'} / ${loc.relativeDir.replace(/\//g, ' / ')} / ${safeFile}`,
      relativeDir: loc.relativeDir,
    };
  }

  if (opts?.allowBrowserAnchorFallback !== false) {
    const blobs: Blob[] = [];
    for (let p = 0; p < partCount; p++) {
      const b = await readPart(p);
      if (b && b.size > 0) blobs.push(b);
    }
    if (blobs.length > 0) {
      await queueBrowserFallbackDownload(new Blob(blobs, { type: mimeType }), safeFile);
      return {
        savedToPublicDownloads: false,
        usedBrowserFallback: true,
        displayPath: `التنزيلات / ${safeFile}`,
        relativeDir: loc.relativeDir,
      };
    }
  }

  return {
    savedToPublicDownloads: false,
    usedBrowserFallback: false,
    displayPath: `${loc.displayDir} / ${safeFile}`,
    relativeDir: loc.relativeDir,
  };
}

/**
 * Saves a Blob directly to the system Downloads folder inside:
 * Downloads / اوتاكو MOD / <Section> / <WorkTitle> / <Filename>
 */
export async function saveBlobToStructuredDownloads(
  ctx: DownloadFolderContext,
  filename: string,
  blob: Blob,
  opts?: { mimeType?: string; allowBrowserAnchorFallback?: boolean },
): Promise<SaveToDeviceResult> {
  const loc = resolveDownloadFolderLocation(ctx);
  const safeFile = sanitizeDownloadFilename(filename);
  const mimeType = opts?.mimeType || blob.type || 'application/octet-stream';

  // 1. Native Android Capacitor: stream chunks into public MediaStore.Downloads / Documents / AppData
  if (Capacitor.isNativePlatform()) {
    const nativeRes = await writeBlobViaAndroidNativeBridge(
      loc.relativeDir,
      safeFile,
      mimeType,
      blob,
    );
    if (nativeRes.ok) {
      return {
        savedToPublicDownloads: true,
        usedBrowserFallback: false,
        displayPath: nativeRes.displayPath || `${loc.displayDir} / ${safeFile}`,
        relativeDir: loc.relativeDir,
        nativeUri: nativeRes.uri,
      };
    }

    const fsRes = await writePartsViaCapacitorFilesystemChunked(
      loc,
      safeFile,
      async () => blob,
      1,
    );
    if (fsRes.ok) {
      return {
        savedToPublicDownloads: Boolean(fsRes.isPublic),
        usedBrowserFallback: !fsRes.isPublic,
        displayPath: fsRes.displayPath || `${loc.displayDir} / ${safeFile}`,
        relativeDir: loc.relativeDir,
        nativeUri: fsRes.uri,
      };
    }

    return {
      savedToPublicDownloads: false,
      usedBrowserFallback: false,
      displayPath: `${loc.displayDir} / ${safeFile}`,
      relativeDir: loc.relativeDir,
    };
  }

  // 2. Web Browsers with File System Access directory permission (exact nested folders!)
  const webFsRes = await writeBlobToPickedBrowserFolder(loc.relativeDir, safeFile, blob);
  if (webFsRes.ok) {
    return {
      savedToPublicDownloads: true,
      usedBrowserFallback: false,
      displayPath: `${webFsRes.rootName || 'التنزيلات'} / ${loc.relativeDir.replace(/\//g, ' / ')} / ${safeFile}`,
      relativeDir: loc.relativeDir,
    };
  }

  // 3. Standard Web Browser fallback (<a download> goes to browser's Downloads root)
  if (opts?.allowBrowserAnchorFallback !== false) {
    await queueBrowserFallbackDownload(blob, safeFile);
    return {
      savedToPublicDownloads: false,
      usedBrowserFallback: true,
      displayPath: `التنزيلات / ${safeFile}`,
      relativeDir: loc.relativeDir,
    };
  }

  return {
    savedToPublicDownloads: false,
    usedBrowserFallback: false,
    displayPath: `${loc.displayDir} / ${safeFile}`,
    relativeDir: loc.relativeDir,
  };
}
