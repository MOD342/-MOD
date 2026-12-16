import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { resolveApiUrl, resolveAbsoluteApiUrlForExternalIntent } from '../utils/apiUrl';
import { openDownloadManager } from '../utils/externalNavigation';
import { cloudCatalogService } from './cloudCatalogService';
import { getNotificationPreferences } from '../utils/appPreferences';
import {
  resolveDownloadFolderLocation,
  saveBlobToStructuredDownloads,
  savePartsToStructuredDownloads,
  downloadUrlViaAndroidNativeBridge,
  hasNativeDirectUrlDownloader,
  getNativePartFileProgress,
  deleteNativePartFile,
  sanitizePathSegment,
  sanitizeDownloadFilename,
  inferImageExtension,
  type DownloadFolderContext,
} from '../utils/deviceDownloadStorage';
import {
  saveDownloadPartMeta,
  getDownloadPartMeta,
  saveDownloadPart,
  getDownloadPart,
  getCompletedPartMap,
  getSequentialStreamParts,
  assemblePartsAsBlob,
  deleteDownloadParts,
} from '../utils/downloadChunkStore';
import { getUnifiedWorkTitle } from '../utils/animeTitleCleaner';
import {
  requestSystemStoragePermission,
  requestSystemNotificationsPermission,
} from '../utils/systemPermissions';

export type DownloadQueueMode = 'sequential' | 'parallel';
export type SegmentConcurrencyPref = 'auto' | 2 | 4 | 6;

export interface DownloadManagerSettings {
  queueMode: DownloadQueueMode;
  segmentConcurrency: SegmentConcurrencyPref;
  autoPreResolveNext: boolean;
}

export type DownloadQualityPref = 'auto' | 'FHD' | 'HD' | 'SD';
export type MangaChapterQuality = 'high' | 'saver';
export type DownloadTargetMode = 'internal' | 'external';
export type DownloadItemStatus =
  | 'queued'
  | 'resolving'
  | 'downloading'
  | 'paused'
  | 'completed'
  | 'failed';

export interface DownloadQueueItem {
  id: string;
  itemType?: 'episode' | 'chapter';
  animeId: string;
  animeTitle: string;
  englishTitle?: string;
  romajiTitle?: string;
  okanimeSlug?: string;
  posterUrl?: string;
  seasonNumber: number;
  episodeNum: string;
  episodeTitle: string;
  episodeUrl: string;
  mangaId?: string;
  mangadexId?: string | null;
  chapterId?: string;
  chapterNum?: string;
  chapterTitle?: string;
  mediaFormat?: string;
  totalPages?: number;
  downloadedPages?: number;
  requestedQuality: DownloadQualityPref;
  chapterQuality?: MangaChapterQuality;
  resolvedQuality?: string;
  usedFallbackQuality?: boolean;
  serverName?: string;
  targetMode: DownloadTargetMode;
  status: DownloadItemStatus;
  progress: number;
  downloadedBytes: number;
  totalBytes: number;
  isEstimatedSize?: boolean;
  activeConnections?: number;
  speedBps: number;
  filename: string;
  downloadUrl?: string;
  externalDirectUrl?: string | null;
  externalDirectMime?: string | null;
  hasOfflineFile?: boolean;
  savedRelativeDir?: string;
  savedDevicePath?: string;
  savedNativeUri?: string;
  savedToSystemDownloads?: boolean;
  errorMessage?: string;
  createdAt: number;
  updatedAt: number;
}

export interface BatchChapterInput {
  id: string;
  num: string;
  title?: string;
  pagesCount?: number;
  language?: string;
}

export interface BatchMangaInput {
  _id: string;
  mangadexId?: string | null;
  title: string;
  posterUrl?: string;
  mediaFormat?: string;
}

export interface BatchEpisodeInput {
  id?: string;
  link?: string;
  num?: string | number;
  title?: string;
  seasonNumber?: number;
}

export interface BatchAnimeInput {
  _id?: string | number;
  malId?: string | number;
  title?: string;
  englishTitle?: string;
  romajiTitle?: string;
  okanimeSlug?: string;
  posterUrl?: string;
  thumbnailUrl?: string;
}

const STORAGE_KEY = 'anime_mod_dl_queue_v1';
const SETTINGS_STORAGE_KEY = 'anime_mod_dl_settings_v1';
const IDB_NAME = 'anime_mod_offline_videos_db';
const IDB_STORE = 'videos';
const CHAPTER_IDB_NAME = 'anime_mod_offline_chapters_db';
const CHAPTER_IDB_STORE = 'chapters';
const PART_CHUNK_BYTES = 2 * 1024 * 1024; // 2 MB multi-segment part size
const PRE_RESOLVE_TTL_MS = 4 * 60 * 1000;

const DEFAULT_DL_SETTINGS: DownloadManagerSettings = {
  queueMode: 'sequential',
  segmentConcurrency: 'auto',
  autoPreResolveNext: true,
};

export function formatQualityLabel(q?: string | null): string {
  if (!q || q === 'auto') return 'الأفضل تلقائياً';
  const u = q.toUpperCase();
  if (u === 'FHD' || u.includes('1080')) return '1080p (FHD)';
  if (u === 'HD' || u.includes('720')) return '720p (HD)';
  if (u === 'SD' || u.includes('480') || u.includes('360')) return '480p (SD)';
  return q;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) {
    return `${(mb / 1024).toFixed(2)} GB`;
  }
  return `${mb.toFixed(1)} MB`;
}

export function formatSpeed(bps: number): string {
  if (!Number.isFinite(bps) || bps <= 0) return '';
  const mbps = bps / (1024 * 1024);
  if (mbps >= 1) {
    return `${mbps.toFixed(1)} MB/s`;
  }
  const kbps = bps / 1024;
  return `${Math.round(kbps)} KB/s`;
}

function normalizeQualityCode(raw?: string | null): 'FHD' | 'HD' | 'SD' | null {
  const l = String(raw || '').toLowerCase();
  if (!l) return null;
  if (l.includes('1080') || l.includes('fhd')) return 'FHD';
  if (l.includes('720') || l.includes('hd')) return 'HD';
  if (l.includes('480') || l.includes('360') || l.includes('sd')) return 'SD';
  return null;
}

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function saveBlobOffline(id: string, blob: Blob): Promise<boolean> {
  const db = await openOfflineDb();
  if (!db) return false;
  return new Promise((resolve) => {
    const finish = (ok: boolean) => {
      try {
        db.close();
      } catch {}
      resolve(ok);
    };
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(blob, id);
      tx.oncomplete = () => finish(true);
      tx.onerror = () => finish(false);
      tx.onabort = () => finish(false);
    } catch {
      finish(false);
    }
  });
}

async function getBlobOffline(id: string): Promise<Blob | null> {
  const db = await openOfflineDb();
  if (!db) return null;
  return new Promise((resolve) => {
    const finish = (val: Blob | null) => {
      try {
        db.close();
      } catch {}
      resolve(val);
    };
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(id);
      req.onsuccess = () => finish(req.result instanceof Blob ? req.result : null);
      req.onerror = () => finish(null);
      tx.onabort = () => finish(null);
    } catch {
      finish(null);
    }
  });
}

async function deleteBlobOffline(id: string): Promise<void> {
  const db = await openOfflineDb();
  if (!db) return;
  try {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).delete(id);
    tx.oncomplete = () => {
      try {
        db.close();
      } catch {}
    };
    tx.onerror = () => {
      try {
        db.close();
      } catch {}
    };
  } catch {
    try {
      db.close();
    } catch {}
  }
}

function openOfflineChapterDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(CHAPTER_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(CHAPTER_IDB_STORE)) {
          db.createObjectStore(CHAPTER_IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function saveChapterPackOffline(id: string, pages: Blob[]): Promise<boolean> {
  const db = await openOfflineChapterDb();
  if (!db) return false;
  return new Promise((resolve) => {
    const finish = (ok: boolean) => {
      try {
        db.close();
      } catch {}
      resolve(ok);
    };
    try {
      const tx = db.transaction(CHAPTER_IDB_STORE, 'readwrite');
      tx.objectStore(CHAPTER_IDB_STORE).put({ pages, pageCount: pages.length, savedAt: Date.now() }, id);
      tx.oncomplete = () => finish(true);
      tx.onerror = () => finish(false);
      tx.onabort = () => finish(false);
    } catch {
      finish(false);
    }
  });
}

async function getChapterPackOffline(id: string): Promise<Blob[] | null> {
  const db = await openOfflineChapterDb();
  if (!db) return null;
  return new Promise((resolve) => {
    const finish = (val: Blob[] | null) => {
      try {
        db.close();
      } catch {}
      resolve(val);
    };
    try {
      const tx = db.transaction(CHAPTER_IDB_STORE, 'readonly');
      const req = tx.objectStore(CHAPTER_IDB_STORE).get(id);
      req.onsuccess = () => {
        const val = req.result;
        if (val && Array.isArray(val.pages) && val.pages.length > 0) {
          finish(val.pages);
        } else {
          finish(null);
        }
      };
      req.onerror = () => finish(null);
      tx.onabort = () => finish(null);
    } catch {
      finish(null);
    }
  });
}

async function deleteChapterPackOffline(id: string): Promise<void> {
  const db = await openOfflineChapterDb();
  if (!db) return;
  try {
    const tx = db.transaction(CHAPTER_IDB_STORE, 'readwrite');
    tx.objectStore(CHAPTER_IDB_STORE).delete(id);
    tx.oncomplete = () => {
      try {
        db.close();
      } catch {}
    };
    tx.onerror = () => {
      try {
        db.close();
      } catch {}
    };
  } catch {
    try {
      db.close();
    } catch {}
  }
}

function triggerBrowserBlobSave(blobUrl: string, filename: string) {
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

let externalLaunchQueue: Promise<boolean> = Promise.resolve(false);
function queueExternalDownloadLaunch(
  url: string,
  filename: string,
  mimeType: string,
  relativeDir?: string,
): Promise<boolean> {
  const job = externalLaunchQueue.then(async () => {
    const ok = await openDownloadManager(url, filename, mimeType, relativeDir);
    await new Promise((r) => setTimeout(r, 380));
    return ok;
  });
  externalLaunchQueue = job.catch(() => false);
  return job;
}

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit,
  parentSignal: AbortSignal,
  timeoutMs: number,
  timeoutMessage = 'انتهت مهلة الاتصال بالخادم، أعد المحاولة.',
): Promise<Response> {
  const stageCtrl = new AbortController();
  let timedOut = false;

  const onParentAbort = () => {
    stageCtrl.abort(parentSignal.reason);
  };
  if (parentSignal.aborted) {
    stageCtrl.abort(parentSignal.reason);
  } else {
    parentSignal.addEventListener('abort', onParentAbort, { once: true });
  }

  const timer = setTimeout(() => {
    timedOut = true;
    stageCtrl.abort(new Error('TIMEOUT'));
  }, timeoutMs);

  try {
    return await fetch(input, { ...init, signal: stageCtrl.signal });
  } catch (err: any) {
    if (timedOut) {
      throw new Error(timeoutMessage);
    }
    throw err;
  } finally {
    clearTimeout(timer);
    parentSignal.removeEventListener('abort', onParentAbort);
  }
}

async function readChunkWithTimeout(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  signal: AbortSignal,
  idleTimeoutMs = 30_000,
): Promise<ReadableStreamReadResult<Uint8Array>> {
  if (signal.aborted) {
    try {
      await reader.cancel();
    } catch {}
    throw new Error('ABORTED');
  }

  return new Promise<ReadableStreamReadResult<Uint8Array>>((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
    };
    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reader.cancel().catch(() => {});
      reject(new Error('ABORTED'));
    };
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reader.cancel().catch(() => {});
      reject(new Error('انقطع تدفق البيانات لفترة طويلة، أعد المحاولة.'));
    }, idleTimeoutMs);

    signal.addEventListener('abort', onAbort, { once: true });

    reader.read().then(
      (res) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(res);
      },
      (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      },
    );
  });
}

async function safeReadJson(resp: Response): Promise<any> {
  try {
    return await resp.json();
  } catch {
    return null;
  }
}

class DownloadManagerService {
  private items: DownloadQueueItem[] = [];
  private settings: DownloadManagerSettings = { ...DEFAULT_DL_SETTINGS };
  private listeners = new Set<() => void>();
  private settingsListeners = new Set<() => void>();
  private activeControllers = new Map<string, AbortController>();
  private manualAbortReasons = new Map<string, 'paused' | 'removed'>();
  private activeJobIds = new Set<string>();
  private pumping = false;
  private liveNotifMeta = new Map<string, { at: number; progress: number; stage: string }>();
  private preResolvedCache = new Map<
    string,
    {
      resolvedAt: number;
      data: {
        downloadUrl: string;
        mode?: string;
        externalDirectUrl?: string | null;
        externalDirectMime?: string | null;
        filename: string;
        sizeBytes?: number | null;
        resolvedQuality: string;
        usedFallbackQuality: boolean;
        serverName?: string | null;
      };
    }
  >();
  private preResolvingIds = new Set<string>();

  constructor() {
    this.loadSettings();
    this.loadFromStorage();
  }

  private loadSettings() {
    if (typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      const queueMode: DownloadQueueMode =
        parsed?.queueMode === 'parallel' ? 'parallel' : 'sequential';
      const seg = parsed?.segmentConcurrency;
      const segmentConcurrency: SegmentConcurrencyPref =
        seg === 2 || seg === 4 || seg === 6 ? seg : 'auto';
      const autoPreResolveNext =
        typeof parsed?.autoPreResolveNext === 'boolean'
          ? parsed.autoPreResolveNext
          : true;
      this.settings = { queueMode, segmentConcurrency, autoPreResolveNext };
    } catch {
      this.settings = { ...DEFAULT_DL_SETTINGS };
    }
  }

  private persistSettings() {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(this.settings));
    } catch {}
  }

  public getSettings(): DownloadManagerSettings {
    return this.settings;
  }

  public updateSettings(patch: Partial<DownloadManagerSettings>) {
    this.settings = { ...this.settings, ...patch };
    this.persistSettings();
    this.settingsListeners.forEach((cb) => {
      try {
        cb();
      } catch {}
    });
    void this.pumpQueue();
  }

  public subscribeSettings(listener: () => void): () => void {
    this.settingsListeners.add(listener);
    return () => {
      this.settingsListeners.delete(listener);
    };
  }

  private getMaxConcurrentJobs(): number {
    return this.settings.queueMode === 'parallel' ? 2 : 1;
  }

  private getEffectiveSegmentConcurrency(): number {
    if (this.settings.segmentConcurrency === 'auto') {
      return this.settings.queueMode === 'sequential' ? 6 : 4;
    }
    return this.settings.segmentConcurrency;
  }

  private loadFromStorage() {
    if (typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        this.items = parsed.map((item: DownloadQueueItem) => ({
          ...item,
          status:
            item.status === 'downloading' || item.status === 'resolving'
              ? 'paused'
              : item.status,
          speedBps: 0,
          activeConnections: undefined,
        }));
      }
    } catch {
      this.items = [];
    }
  }

  private persistToStorage() {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.items.slice(0, 120)));
    } catch {}
  }

  private emit() {
    this.persistToStorage();
    this.listeners.forEach((cb) => {
      try {
        cb();
      } catch {}
    });
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getSnapshot(): DownloadQueueItem[] {
    return this.items;
  }

  private updateItem(id: string, patch: Partial<DownloadQueueItem>, persist = true) {
    const idx = this.items.findIndex((x) => x.id === id);
    if (idx === -1) return;
    const current = this.items[idx];
    const abortReason = this.manualAbortReasons.get(id);
    if (abortReason === 'removed') return;
    // Prevent late async progress/resolving/failed callbacks from resurrecting a paused download
    if (abortReason === 'paused' || current.status === 'paused') {
      const isExplicitTransition =
        patch.status === 'paused' || patch.status === 'queued';
      if (!isExplicitTransition) {
        return;
      }
    }
    this.items = [
      ...this.items.slice(0, idx),
      { ...current, ...patch, updatedAt: Date.now() },
      ...this.items.slice(idx + 1),
    ];
    if (persist) {
      this.emit();
    } else {
      this.listeners.forEach((cb) => cb());
    }
  }

  private getItemFolderContext(item: Pick<DownloadQueueItem, 'itemType' | 'animeTitle' | 'englishTitle' | 'romajiTitle'>): DownloadFolderContext {
    return {
      itemType: item.itemType === 'chapter' ? 'chapter' : 'episode',
      workTitle: item.animeTitle,
      englishTitle: item.englishTitle,
      romajiTitle: item.romajiTitle,
    };
  }

  public enqueueBatch(
    anime: BatchAnimeInput,
    episodes: BatchEpisodeInput[],
    requestedQuality: DownloadQualityPref = 'auto',
    targetMode: DownloadTargetMode = 'internal',
  ): DownloadQueueItem[] {
    if (Capacitor.isNativePlatform()) {
      void requestSystemStoragePermission();
    }
    const animeId = String(anime?._id || anime?.malId || 'anime');
    const animeTitle = getUnifiedWorkTitle(anime, 'أنمي');
    const posterUrl = anime?.posterUrl || anime?.thumbnailUrl || '';
    const now = Date.now();
    const added: DownloadQueueItem[] = [];
    const folderLoc = resolveDownloadFolderLocation({
      itemType: 'episode',
      workTitle: animeTitle,
      englishTitle: anime?.englishTitle,
      romajiTitle: anime?.romajiTitle,
    });

    const nextItems = [...this.items];

    for (let i = 0; i < episodes.length; i++) {
      const ep = episodes[i];
      const epNum = String(ep.num ?? i + 1);
      const seasonNumber = Number(ep.seasonNumber || 1);
      const itemId = `${animeId}__s${seasonNumber}__ep${epNum}`;
      const cleanNameBase = sanitizePathSegment(anime?.englishTitle || animeTitle || 'Anime', 'Anime');
      const seasonPart = seasonNumber > 1 ? `-S${seasonNumber}` : '';

      const existingIdx = nextItems.findIndex((x) => x.id === itemId);
      const existing = existingIdx >= 0 ? nextItems[existingIdx] : null;

      if (existing && (existing.status === 'downloading' || existing.status === 'resolving' || existing.status === 'queued')) {
        added.push(existing);
        continue;
      }

      const newItem: DownloadQueueItem = {
        id: itemId,
        animeId,
        animeTitle,
        englishTitle: anime?.englishTitle || anime?.title || undefined,
        romajiTitle: anime?.romajiTitle || undefined,
        okanimeSlug: anime?.okanimeSlug || undefined,
        posterUrl,
        seasonNumber,
        episodeNum: epNum,
        episodeTitle: ep.title || `الحلقة ${epNum}`,
        episodeUrl: ep.id || ep.link || `${animeId}-episode-${epNum}`,
        requestedQuality,
        targetMode,
        status: 'queued',
        progress: 0,
        downloadedBytes: 0,
        totalBytes: 0,
        speedBps: 0,
        filename: `${cleanNameBase}${seasonPart}-Ep-${epNum}.mp4`,
        savedRelativeDir: folderLoc.relativeDir,
        savedDevicePath: folderLoc.displayDir,
        createdAt: now + i,
        updatedAt: now + i,
      };

      if (existingIdx >= 0) {
        nextItems[existingIdx] = newItem;
      } else {
        nextItems.unshift(newItem);
      }
      added.push(newItem);
    }

    this.items = nextItems;
    this.emit();
    void this.pumpQueue();
    return added;
  }

  public enqueueMangaBatch(
    manga: BatchMangaInput,
    chapters: BatchChapterInput[],
    quality: MangaChapterQuality = 'high',
  ): DownloadQueueItem[] {
    if (Capacitor.isNativePlatform()) {
      void requestSystemStoragePermission();
    }
    const mangaId = String(manga._id);
    const title = getUnifiedWorkTitle(manga, 'مانجا');
    const posterUrl = manga.posterUrl || '';
    const now = Date.now();
    const added: DownloadQueueItem[] = [];
    const nextItems = [...this.items];
    const qualityArLabel = quality === 'saver' ? 'جودة موفرة' : 'جودة أصلية';
    const folderLoc = resolveDownloadFolderLocation({
      itemType: 'chapter',
      workTitle: title,
    });

    for (let i = 0; i < chapters.length; i++) {
      const ch = chapters[i];
      const chNum = String(ch.num || i + 1);
      const itemId = `manga__${mangaId}__ch_${ch.id}`;
      const existingIdx = nextItems.findIndex((x) => x.id === itemId);
      const existing = existingIdx >= 0 ? nextItems[existingIdx] : null;

      if (
        existing &&
        (existing.status === 'downloading' ||
          existing.status === 'resolving' ||
          existing.status === 'queued')
      ) {
        added.push(existing);
        continue;
      }

      const langLabel = ch.language === 'en' ? 'إنجليزي' : 'عربي';
      const newItem: DownloadQueueItem = {
        id: itemId,
        itemType: 'chapter',
        animeId: mangaId,
        animeTitle: title,
        posterUrl,
        seasonNumber: 1,
        episodeNum: chNum,
        episodeTitle: ch.title || `الفصل ${chNum}`,
        episodeUrl: ch.id,
        mangaId,
        mangadexId: manga.mangadexId || null,
        chapterId: ch.id,
        chapterNum: chNum,
        chapterTitle: ch.title || `الفصل ${chNum}`,
        mediaFormat: manga.mediaFormat || 'manga',
        totalPages: Number(ch.pagesCount || 0),
        downloadedPages: 0,
        requestedQuality: quality === 'saver' ? 'SD' : 'FHD',
        chapterQuality: quality,
        resolvedQuality: `${langLabel} · ${qualityArLabel}`,
        targetMode: 'internal',
        status: 'queued',
        progress: 0,
        downloadedBytes: 0,
        totalBytes: 0,
        speedBps: 0,
        filename: `${sanitizePathSegment(title, 'مانجا')}-Ch-${chNum}`,
        savedRelativeDir: folderLoc.relativeDir,
        savedDevicePath: folderLoc.displayDir,
        createdAt: now + i,
        updatedAt: now + i,
      };

      if (existingIdx >= 0) {
        nextItems[existingIdx] = newItem;
      } else {
        nextItems.unshift(newItem);
      }
      added.push(newItem);
    }

    this.items = nextItems;
    this.emit();
    void this.pumpQueue();
    return added;
  }

  public pauseItem(id: string) {
    const current = this.items.find((x) => x.id === id);
    if (!current || current.status === 'completed') {
      this.manualAbortReasons.delete(id);
      return;
    }
    this.manualAbortReasons.set(id, 'paused');
    const ctrl = this.activeControllers.get(id);
    if (ctrl) {
      try {
        ctrl.abort('paused');
      } catch {}
      this.activeControllers.delete(id);
    }
    // Keep activeJobIds managed by pumpQueue().finally() until the active promise winds down,
    // preventing duplicate concurrent jobs from starting mid-abort.
    const pausedItem: DownloadQueueItem = { ...current, status: 'paused', speedBps: 0 };
    this.updateItem(id, { status: 'paused', speedBps: 0 });
    this.emitLiveDownloadNotification(pausedItem, true);
  }

  public resumeItem(id: string) {
    const current = this.items.find((x) => x.id === id);
    if (!current || current.status === 'completed') return;
    this.manualAbortReasons.delete(id);
    this.liveNotifMeta.delete(id);
    if (typeof window !== 'undefined') {
      void import('../utils/systemPermissions')
        .then(({ cancelLiveDownloadNotification }) => cancelLiveDownloadNotification(id))
        .catch(() => {});
    }
    const nativePart =
      Capacitor.isNativePlatform() && current.itemType !== 'chapter'
        ? getNativePartFileProgress(id)
        : { downloadedBytes: 0, totalBytes: 0 };
    const preservedDownloaded = Math.max(
      current.downloadedBytes || 0,
      nativePart.downloadedBytes || 0,
    );
    const preservedTotal =
      current.totalBytes > 0 ? current.totalBytes : nativePart.totalBytes || 0;
    const preservedProgress =
      preservedTotal > 0
        ? Math.min(99, Math.max(current.progress || 0, Math.round((preservedDownloaded / preservedTotal) * 100)))
        : current.progress || 0;
    this.updateItem(id, {
      status: 'queued',
      downloadedBytes: preservedDownloaded,
      totalBytes: preservedTotal,
      progress: preservedProgress,
      errorMessage: undefined,
      speedBps: 0,
      activeConnections: undefined,
    });
    void this.pumpQueue();
  }

  public retryItem(id: string) {
    const current = this.items.find((x) => x.id === id);
    if (!current) return;
    this.manualAbortReasons.delete(id);
    this.liveNotifMeta.delete(id);
    this.preResolvedCache.delete(id);
    if (typeof window !== 'undefined') {
      void import('../utils/systemPermissions')
        .then(({ cancelLiveDownloadNotification }) => cancelLiveDownloadNotification(id))
        .catch(() => {});
    }
    void deleteDownloadParts(id);
    deleteNativePartFile(id);
    this.updateItem(id, {
      status: 'queued',
      progress: 0,
      downloadedBytes: 0,
      totalBytes: 0,
      isEstimatedSize: undefined,
      downloadedPages: 0,
      speedBps: 0,
      activeConnections: undefined,
      errorMessage: undefined,
    });
    void this.pumpQueue();
  }

  public retryAllFailed() {
    const retriedIds: string[] = [];
    this.items = this.items.map((item) => {
      if (item.status === 'failed') {
        retriedIds.push(item.id);
        this.manualAbortReasons.delete(item.id);
        this.liveNotifMeta.delete(item.id);
        this.preResolvedCache.delete(item.id);
        void deleteDownloadParts(item.id);
        deleteNativePartFile(item.id);
        return {
          ...item,
          status: 'queued' as const,
          progress: 0,
          downloadedBytes: 0,
          totalBytes: 0,
          isEstimatedSize: undefined,
          downloadedPages: 0,
          speedBps: 0,
          activeConnections: undefined,
          errorMessage: undefined,
          updatedAt: Date.now(),
        };
      }
      return item;
    });
    if (retriedIds.length > 0) {
      if (typeof window !== 'undefined') {
        void import('../utils/systemPermissions')
          .then(({ cancelLiveDownloadNotification }) =>
            Promise.all(retriedIds.map((rid) => cancelLiveDownloadNotification(rid))),
          )
          .catch(() => {});
      }
      this.emit();
      void this.pumpQueue();
    }
  }

  public removeItem(id: string) {
    const target = this.items.find((x) => x.id === id);
    this.manualAbortReasons.set(id, 'removed');
    this.preResolvedCache.delete(id);
    const ctrl = this.activeControllers.get(id);
    if (ctrl) {
      try {
        ctrl.abort('removed');
      } catch {}
      this.activeControllers.delete(id);
    }
    this.activeJobIds.delete(id);
    this.items = this.items.filter((x) => x.id !== id);
    this.emit();
    this.liveNotifMeta.delete(id);
    if (typeof window !== 'undefined') {
      void import('../utils/systemPermissions')
        .then(({ cancelLiveDownloadNotification }) => cancelLiveDownloadNotification(id))
        .catch(() => {});
    }
    void deleteDownloadParts(id);
    deleteNativePartFile(id);
    if (target?.itemType === 'chapter') {
      void deleteChapterPackOffline(id);
    } else {
      void deleteBlobOffline(id);
    }
    void this.pumpQueue();
  }

  public pauseAll() {
    const pausedTargets: DownloadQueueItem[] = [];
    for (const item of this.items) {
      if (item.status === 'downloading' || item.status === 'resolving' || item.status === 'queued') {
        this.manualAbortReasons.set(item.id, 'paused');
        const ctrl = this.activeControllers.get(item.id);
        if (ctrl) {
          try {
            ctrl.abort('paused');
          } catch {}
          this.activeControllers.delete(item.id);
        }
        if (item.status === 'downloading' || item.status === 'resolving') {
          pausedTargets.push({ ...item, status: 'paused', speedBps: 0 });
        }
      }
    }
    this.items = this.items.map((item) =>
      item.status === 'downloading' || item.status === 'resolving' || item.status === 'queued'
        ? { ...item, status: 'paused', speedBps: 0, updatedAt: Date.now() }
        : item,
    );
    this.emit();
    pausedTargets.forEach((p) => this.emitLiveDownloadNotification(p, true));
  }

  public resumeAll() {
    const resumedIds: string[] = [];
    this.items = this.items.map((item) => {
      if (item.status === 'paused' || item.status === 'failed') {
        resumedIds.push(item.id);
        this.manualAbortReasons.delete(item.id);
        this.liveNotifMeta.delete(item.id);
        return {
          ...item,
          status: 'queued' as const,
          errorMessage: undefined,
          speedBps: 0,
          updatedAt: Date.now(),
        };
      }
      return item;
    });
    if (resumedIds.length > 0 && typeof window !== 'undefined') {
      void import('../utils/systemPermissions')
        .then(({ cancelLiveDownloadNotification }) =>
          Promise.all(resumedIds.map((rid) => cancelLiveDownloadNotification(rid))),
        )
        .catch(() => {});
    }
    this.emit();
    void this.pumpQueue();
  }

  public clearCompleted() {
    const toDelete = this.items.filter((x) => x.status === 'completed');
    this.items = this.items.filter((x) => x.status !== 'completed');
    this.emit();
    toDelete.forEach((x) => {
      if (x.itemType === 'chapter') void deleteChapterPackOffline(x.id);
      else void deleteBlobOffline(x.id);
    });
  }

  public async getOfflineVideoUrl(id: string): Promise<string | null> {
    const blob = await getBlobOffline(id);
    if (blob) return URL.createObjectURL(blob);
    const meta = await getDownloadPartMeta(id);
    if (meta && meta.totalParts > 0) {
      const seq = await getSequentialStreamParts(id);
      if (seq.partIndices.length >= meta.totalParts) {
        const assembled = await assemblePartsAsBlob(
          id,
          seq.partIndices,
          meta.mimeType || 'video/mp4',
        );
        if (assembled) return URL.createObjectURL(assembled);
      }
    }
    return null;
  }

  public async getOfflineChapterPages(id: string): Promise<string[] | null> {
    const pages = await getChapterPackOffline(id);
    if (!pages || pages.length === 0) return null;
    return pages.map((b) => URL.createObjectURL(b));
  }

  public async saveItemToDeviceDetailed(
    id: string,
  ): Promise<{ ok: boolean; displayPath?: string }> {
    const item = this.items.find((x) => x.id === id);
    if (!item) return { ok: false };
    const folderCtx = this.getItemFolderContext(item);

    if (item.itemType === 'chapter') {
      const pages = await getChapterPackOffline(id);
      if (!pages || pages.length === 0) return { ok: false };
      const cleanCh = sanitizePathSegment(String(item.chapterNum || item.episodeNum || '1'), '1');
      let savedAny = false;
      let lastPath = '';
      for (let idx = 0; idx < pages.length; idx++) {
        const pageBlob = pages[idx];
        const ext = inferImageExtension(pageBlob.type);
        const pageFile = `الفصل-${cleanCh}-صفحة-${String(idx + 1).padStart(3, '0')}.${ext}`;
        const res = await saveBlobToStructuredDownloads(folderCtx, pageFile, pageBlob, {
          mimeType: pageBlob.type || 'image/jpeg',
          allowBrowserAnchorFallback: pages.length === 1,
        });
        if (res.savedToPublicDownloads || res.usedBrowserFallback) {
          savedAny = true;
          lastPath = res.displayPath;
        }
      }
      if (savedAny) {
        const folderLoc = resolveDownloadFolderLocation(folderCtx);
        this.updateItem(id, {
          savedRelativeDir: folderLoc.relativeDir,
          savedDevicePath: folderLoc.displayDir,
          savedToSystemDownloads: true,
        });
        return { ok: true, displayPath: lastPath || folderLoc.displayDir };
      }
      return { ok: false };
    }

    const blob = await getBlobOffline(id);
    if (blob) {
      const saveRes = await saveBlobToStructuredDownloads(folderCtx, item.filename, blob, {
        mimeType: blob.type || 'video/mp4',
      });
      if (saveRes.savedToPublicDownloads || saveRes.usedBrowserFallback) {
        this.updateItem(id, {
          savedRelativeDir: saveRes.relativeDir,
          savedDevicePath: saveRes.displayPath,
          savedToSystemDownloads: true,
        });
        return { ok: true, displayPath: saveRes.displayPath };
      }
      return { ok: false };
    }

    const partMeta = await getDownloadPartMeta(id);
    if (partMeta && partMeta.totalParts > 0) {
      const seq = await getSequentialStreamParts(id);
      if (seq.partIndices.length >= partMeta.totalParts) {
        const saveRes = await savePartsToStructuredDownloads(
          folderCtx,
          item.filename,
          seq.partIndices.length,
          (i) => getDownloadPart(id, seq.partIndices[i]),
          { mimeType: partMeta.mimeType || 'video/mp4' },
        );
        if (saveRes.savedToPublicDownloads || saveRes.usedBrowserFallback) {
          this.updateItem(id, {
            savedRelativeDir: saveRes.relativeDir,
            savedDevicePath: saveRes.displayPath,
            savedToSystemDownloads: true,
          });
          return { ok: true, displayPath: saveRes.displayPath };
        }
      }
    }

    if (item.downloadUrl) {
      triggerBrowserBlobSave(resolveApiUrl(item.downloadUrl), item.filename);
      return { ok: true };
    }
    return { ok: false };
  }

  public async saveItemToDevice(id: string): Promise<boolean> {
    const res = await this.saveItemToDeviceDetailed(id);
    return res.ok;
  }

  public async sendItemToExternalManager(id: string): Promise<boolean> {
    const item = this.items.find((x) => x.id === id);
    if (!item) return false;
    const target =
      item.externalDirectUrl ||
      (item.downloadUrl ? resolveAbsoluteApiUrlForExternalIntent(item.downloadUrl) : '');
    if (!target) return false;
    const folderLoc = resolveDownloadFolderLocation(this.getItemFolderContext(item));
    return openDownloadManager(
      target,
      item.filename,
      item.externalDirectMime || 'video/mp4',
      folderLoc.relativeDir,
    );
  }

  private async pumpQueue() {
    if (this.pumping) return;
    this.pumping = true;
    try {
      const maxJobs = this.getMaxConcurrentJobs();
      while (this.activeJobIds.size < maxJobs) {
        const queuedList = this.items.filter(
          (x) => x.status === 'queued' && !this.activeJobIds.has(x.id),
        );
        if (queuedList.length === 0) break;
        // Process oldest queued first so Episode 1 finishes before Episode 2
        const nextItem = queuedList.reduce((oldest, curr) =>
          curr.createdAt < oldest.createdAt ? curr : oldest,
        );
        this.activeJobIds.add(nextItem.id);
        void this.processItem(nextItem.id).finally(() => {
          this.activeJobIds.delete(nextItem.id);
          this.activeControllers.delete(nextItem.id);
          void this.pumpQueue();
        });
      }
    } finally {
      this.pumping = false;
    }
  }

  private async maybePreResolveNextQueuedItem(currentItemId: string) {
    if (!this.settings.autoPreResolveNext) return;
    const queuedList = this.items.filter(
      (x) =>
        x.id !== currentItemId &&
        x.status === 'queued' &&
        x.itemType !== 'chapter' &&
        x.targetMode !== 'external' &&
        !this.activeJobIds.has(x.id) &&
        !this.preResolvingIds.has(x.id),
    );
    if (queuedList.length === 0) return;

    const nextItem = queuedList.reduce((oldest, curr) =>
      curr.createdAt < oldest.createdAt ? curr : oldest,
    );
    const cached = this.preResolvedCache.get(nextItem.id);
    if (cached && Date.now() - cached.resolvedAt < PRE_RESOLVE_TTL_MS) {
      return;
    }

    this.preResolvingIds.add(nextItem.id);
    const preCtrl = new AbortController();
    try {
      const resolved = await this.resolveEpisodeWithFallback(nextItem, preCtrl.signal, false);
      this.preResolvedCache.set(nextItem.id, {
        resolvedAt: Date.now(),
        data: resolved,
      });
      // Populate size on queued item without changing its 'queued' status
      if (resolved.sizeBytes && resolved.sizeBytes > 0) {
        this.updateItem(
          nextItem.id,
          {
            totalBytes: resolved.sizeBytes,
            isEstimatedSize: false,
            resolvedQuality: resolved.resolvedQuality,
          },
          false,
        );
      }
    } catch {
      // Silent best-effort pre-resolution
    } finally {
      this.preResolvingIds.delete(nextItem.id);
    }
  }

  private async resolveEpisodeWithFallback(
    item: DownloadQueueItem,
    signal: AbortSignal,
    forceFresh = false,
  ): Promise<{
    downloadUrl: string;
    mode?: string;
    externalDirectUrl?: string | null;
    externalDirectMime?: string | null;
    filename: string;
    sizeBytes?: number | null;
    resolvedQuality: string;
    usedFallbackQuality: boolean;
    serverName?: string | null;
  }> {
    const slugCacheKey = `${item.animeId}::s${item.seasonNumber || 1}`;
    const resolvedSlugHint =
      item.okanimeSlug ||
      (typeof window !== 'undefined' ? (window as any).__OTAKU_SLUG_HINTS__?.[slugCacheKey] : undefined);

    const serverLookup = {
      url: item.episodeUrl,
      animeId: item.animeId,
      animeTitle: item.animeTitle,
      englishTitle: item.englishTitle,
      romajiTitle: item.romajiTitle,
      okanimeSlug: resolvedSlugHint,
      seasonNumber: item.seasonNumber,
      episodeNum: item.episodeNum,
    };

    const requestLiveServers = async (overridePayload?: Record<string, any>): Promise<any[]> => {
      const srvResp = await fetchWithTimeout(
        resolveApiUrl('/api/anime/servers'),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: item.episodeUrl,
            animeId: item.animeId,
            animeTitle: item.animeTitle,
            englishTitle: item.englishTitle,
            romajiTitle: item.romajiTitle,
            okanimeSlug: resolvedSlugHint,
            seasonNumber: item.seasonNumber,
            episodeNum: item.episodeNum,
            ...(overridePayload || {}),
          }),
        },
        signal,
        28_000,
        'استغرق البحث عن سيرفرات الحلقة وقتاً طويلاً، أعد المحاولة.',
      );
      const srvJson = await safeReadJson(srvResp);
      return Array.isArray(srvJson?.data) ? srvJson.data : [];
    };

    const fetchLiveServers = async (): Promise<any[]> => {
      let list = await requestLiveServers();

      // Single clean retry using trimmed base title (before colon/dash) if first lookup returned empty
      if (list.length === 0 && !signal.aborted) {
        const primaryTitle = String(item.romajiTitle || item.englishTitle || item.animeTitle || '').trim();
        const shortBaseTitle = primaryTitle.split(/[:\-–]/)[0]?.trim();
        if (shortBaseTitle && shortBaseTitle.length >= 3 && shortBaseTitle !== primaryTitle) {
          list = await requestLiveServers({
            animeTitle: shortBaseTitle,
            englishTitle: shortBaseTitle,
          }).catch(() => []);
        }
      }

      if (list.length === 0) {
        throw new Error('لا تتوفر خيارات مشاهدة لهذه الحلقة حالياً.');
      }
      void cloudCatalogService.cacheResolvedEpisodeServers(serverLookup, list);
      return list;
    };

    let rawServers: any[] = [];
    let usedCache = false;
    if (!forceFresh) {
      const cached = await cloudCatalogService.tryReadEpisodeServersCacheOrCloud(serverLookup);
      if (cached && cached.length > 0) {
        rawServers = cached;
        usedCache = true;
      }
    } else {
      await cloudCatalogService.invalidateEpisodeServersCache(serverLookup).catch(() => {});
    }

    if (rawServers.length === 0) {
      rawServers = await fetchLiveServers();
    }

    const wantExternal = item.targetMode === 'external' || Capacitor.isNativePlatform();

    const tryResolveWithServers = async (servers: any[]) => {
      const dlServers = servers.filter((s) => s.category === 'download');
      const watchServers = servers.filter((s) => s.category !== 'download');
      const orderedServers = [...dlServers, ...watchServers];
      const serverCandidates = orderedServers.map((s) => ({
        url: s.url,
        quality: s.quality,
        serverName: s.serverName,
        category: s.category,
      }));

      const callResolve = async (qual: DownloadQualityPref) => {
        const r = await fetchWithTimeout(
          resolveApiUrl('/api/anime/resolve-download'),
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              url: orderedServers[0]?.url || '',
              fallbackUrls: orderedServers.slice(1).map((s) => s.url),
              serverCandidates,
              preferredQuality: qual,
              title: item.animeTitle,
              ep: item.episodeNum,
              preferExternal: wantExternal,
            }),
          },
          signal,
          44_000,
          'استغرق تجهيز رابط الحلقة وقتاً طويلاً، أعد المحاولة.',
        );
        const json = await safeReadJson(r);
        return json || { success: false, message: 'تعذر قراءة استجابة السيرفر.' };
      };

      let resolvedJson = await callResolve(item.requestedQuality);
      if (!resolvedJson?.success && item.requestedQuality !== 'auto' && !signal.aborted) {
        resolvedJson = await callResolve('auto');
      }
      return { resolvedJson, orderedServers };
    };

    let { resolvedJson, orderedServers } = await tryResolveWithServers(rawServers);

    // If cached servers failed to yield a working download URL, purge cache & re-fetch live servers once
    if ((!resolvedJson?.success || !resolvedJson?.downloadUrl) && usedCache && !signal.aborted) {
      await cloudCatalogService.invalidateEpisodeServersCache(serverLookup).catch(() => {});
      try {
        const freshServers = await fetchLiveServers();
        if (freshServers.length > 0) {
          ({ resolvedJson, orderedServers } = await tryResolveWithServers(freshServers));
        }
      } catch {}
    }

    if (!resolvedJson?.success || !resolvedJson?.downloadUrl) {
      if (orderedServers[0]?.url) {
        void cloudCatalogService.recordServerOutcome(serverLookup, orderedServers[0].url, false);
      }
      throw new Error(resolvedJson?.message || 'تعذر تجهيز رابط تحميل مباشر لهذه الحلقة.');
    }

    const matchedServer =
      orderedServers.find((s) => s?.serverName && resolvedJson.serverName && s.serverName === resolvedJson.serverName) ||
      orderedServers[0];
    if (matchedServer?.url) {
      void cloudCatalogService.recordServerOutcome(serverLookup, matchedServer.url, true);
    }

    const reqTier = normalizeQualityCode(item.requestedQuality);
    const actualTier =
      normalizeQualityCode(resolvedJson.resolvedQuality) ||
      normalizeQualityCode(orderedServers[0]?.quality) ||
      'HD';
    const usedFallbackQuality =
      Boolean(resolvedJson.usedFallbackQuality) ||
      Boolean(reqTier && actualTier !== reqTier);

    return {
      downloadUrl: resolvedJson.downloadUrl,
      mode: resolvedJson.mode || 'mp4',
      externalDirectUrl: resolvedJson.externalDirectUrl || null,
      externalDirectMime: resolvedJson.externalDirectMime || 'video/mp4',
      filename: resolvedJson.filename || item.filename,
      sizeBytes: resolvedJson.sizeBytes || null,
      resolvedQuality: resolvedJson.resolvedQuality || actualTier,
      usedFallbackQuality,
      serverName: resolvedJson.serverName || orderedServers[0]?.serverName || null,
    };
  }

  private async downloadHlsPlaylistToParts(
    itemId: string,
    initialPlaylistText: string,
    playlistUrl: string,
    signal: AbortSignal,
    onProgress: (
      downloadedBytes: number,
      totalBytes: number,
      progress: number,
      speedBps: number,
      isEstimatedSize: boolean,
      activeConnections: number,
    ) => void,
    preferredQuality: DownloadQualityPref = 'auto',
    requestedConnections = 4,
  ): Promise<{ partCount: number; totalBytes: number }> {
    const resolvePlaylistRef = (ref: string, base: string) => {
      const trimmed = ref.trim();
      if (trimmed.startsWith('/api/')) return resolveApiUrl(trimmed);
      try {
        return resolveApiUrl(new URL(trimmed, base).toString());
      } catch {
        return resolveApiUrl(trimmed);
      }
    };

    let mediaText = initialPlaylistText;
    let mediaUrl = playlistUrl;
    let selectedBandwidth = 0;

    if (mediaText.includes('#EXT-X-STREAM-INF')) {
      const lines = mediaText.split(/\r?\n/);
      const variants: Array<{ bw: number; height: number; uri: string }> = [];
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (line.startsWith('#EXT-X-STREAM-INF')) {
          const bw = Number(line.match(/BANDWIDTH=(\d+)/i)?.[1] || 0);
          const resMatch = line.match(/RESOLUTION=\d+x(\d+)/i);
          const height = resMatch?.[1] ? Number(resMatch[1]) : 0;
          for (let j = i + 1; j < lines.length; j++) {
            const nextLine = lines[j].trim();
            if (nextLine && !nextLine.startsWith('#')) {
              variants.push({ bw, height, uri: nextLine });
              break;
            }
          }
        }
      }
      if (variants.length === 0) {
        throw new Error('لم يتم العثور على مسار بث صالح في قائمة HLS.');
      }
      const targetHeight =
        preferredQuality === 'FHD'
          ? 1080
          : preferredQuality === 'HD'
          ? 720
          : preferredQuality === 'SD'
          ? 480
          : 0;
      variants.sort((a, b) => {
        if (targetHeight > 0 && a.height > 0 && b.height > 0) {
          const distA = Math.abs(a.height - targetHeight);
          const distB = Math.abs(b.height - targetHeight);
          if (distA !== distB) return distA - distB;
        }
        return b.bw - a.bw;
      });
      const chosen = variants[0];
      selectedBandwidth = chosen.bw;
      mediaUrl = resolvePlaylistRef(chosen.uri, playlistUrl);
      const varResp = await fetchWithTimeout(
        mediaUrl,
        {},
        signal,
        24_000,
        'انتهت مهلة تحميل قائمة أجزاء الفيديو.',
      );
      if (!varResp.ok) {
        throw new Error('تعذر جلب قائمة أجزاء الفيديو.');
      }
      mediaText = await varResp.text();
    }

    const lines = mediaText.split(/\r?\n/);
    const segmentUrls: string[] = [];
    let totalDurationSec = 0;
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      if (line.startsWith('#EXT-X-KEY') && /METHOD=AES-128/i.test(line)) {
        throw new Error(
          'هذا السيرفر يستخدم تشفير HLS غير مدعوم للتنزيل الداخلي؛ جرب التحميل الخارجي.',
        );
      }
      if (line.startsWith('#EXTINF:')) {
        const dur = parseFloat(line.slice(8).split(',')[0] || '0');
        if (Number.isFinite(dur) && dur > 0) totalDurationSec += dur;
        continue;
      }
      if (line.startsWith('#EXT-X-MAP')) {
        const mapUri = line.match(/URI="([^"]+)"/i)?.[1];
        if (mapUri) segmentUrls.push(resolvePlaylistRef(mapUri, mediaUrl));
        continue;
      }
      if (!line.startsWith('#')) {
        segmentUrls.push(resolvePlaylistRef(line, mediaUrl));
      }
    }

    if (segmentUrls.length === 0) {
      throw new Error('لم يتم العثور على مقاطع فيديو صالحة للتنزيل.');
    }

    const existingMeta = await getDownloadPartMeta(itemId);
    let existingMap = await getCompletedPartMap(itemId);
    if (
      !existingMeta ||
      existingMeta.mode !== 'hls' ||
      existingMeta.totalParts !== segmentUrls.length
    ) {
      if (existingMap.size > 0) {
        await deleteDownloadParts(itemId);
        existingMap = new Map();
      }
    }

    const manifestEstimatedTotal =
      selectedBandwidth > 0 && totalDurationSec > 0
        ? Math.round((selectedBandwidth * totalDurationSec) / 8)
        : existingMeta?.hlsEstimatedTotal || 0;

    await saveDownloadPartMeta(itemId, {
      itemId,
      mode: 'hls',
      totalBytes: manifestEstimatedTotal,
      partSize: 0,
      totalParts: segmentUrls.length,
      hlsMediaUrl: mediaUrl,
      hlsEstimatedTotal: manifestEstimatedTotal,
      mimeType: 'application/octet-stream',
      updatedAt: Date.now(),
    });

    let completed = existingMap.size;
    let downloadedBytes = 0;
    existingMap.forEach((sz) => {
      downloadedBytes += sz;
    });
    let sessionBytes = 0;
    const startedAt = Date.now();
    const concurrency = Math.min(Math.max(2, requestedConnections), segmentUrls.length);
    const minSampleForAvg = Math.min(segmentUrls.length, Math.max(6, Math.ceil(segmentUrls.length * 0.2)));
    let lockedEstimate = manifestEstimatedTotal;

    const computeStableTotal = (): number => {
      if (completed >= segmentUrls.length) return downloadedBytes;
      if (completed < minSampleForAvg) {
        return lockedEstimate;
      }
      const avgEst = Math.round((downloadedBytes / completed) * segmentUrls.length);
      if (lockedEstimate <= 0) {
        lockedEstimate = avgEst;
      } else {
        // Blend smoothly to avoid jittering up and down on variable-bitrate scenes
        const blended = Math.round(lockedEstimate * 0.65 + avgEst * 0.35);
        if (Math.abs(blended - lockedEstimate) / lockedEstimate >= 0.06) {
          lockedEstimate = blended;
        }
      }
      return Math.max(downloadedBytes, lockedEstimate);
    };

    if (!signal.aborted) {
      const initEst = computeStableTotal();
      const initPct =
        segmentUrls.length > 0
          ? Math.min(99, Math.max(1, Math.round((completed / segmentUrls.length) * 100)))
          : 1;
      onProgress(downloadedBytes, initEst, initPct, 0, initEst > 0, concurrency);
    }

    let nextIdx = 0;
    const workers = Array.from({ length: concurrency }, async () => {
      while (true) {
        if (signal.aborted) return;
        const idx = nextIdx++;
        if (idx >= segmentUrls.length) return;
        if (existingMap.has(idx)) continue;

        const segUrl = segmentUrls[idx];
        let segBlob: Blob | null = null;
        for (let attempt = 0; attempt < 3 && !segBlob; attempt++) {
          if (signal.aborted) return;
          try {
            const segResp = await fetchWithTimeout(
              segUrl,
              {},
              signal,
              25_000,
              'انتهت مهلة تنزيل مقطع فيديو.',
            );
            if (segResp.ok) {
              const ab = await segResp.arrayBuffer();
              if (ab.byteLength > 0) {
                segBlob = new Blob([ab], { type: 'video/mp2t' });
              }
            }
          } catch {}
        }
        if (signal.aborted) return;
        if (!segBlob) {
          throw new Error(
            `تعذر تحميل مقطع الفيديو (${idx + 1}/${segmentUrls.length})، أعد المحاولة.`,
          );
        }

        await saveDownloadPart(itemId, idx, segBlob);
        completed++;
        downloadedBytes += segBlob.size;
        sessionBytes += segBlob.size;
        const elapsedSec = Math.max(0.25, (Date.now() - startedAt) / 1000);
        const speedBps = Math.round(sessionBytes / elapsedSec);
        const estimatedTotal = computeStableTotal();
        const progress = Math.min(99, Math.max(1, Math.round((completed / segmentUrls.length) * 100)));
        onProgress(
          downloadedBytes,
          estimatedTotal,
          progress,
          speedBps,
          completed < segmentUrls.length && estimatedTotal > 0,
          concurrency,
        );
      }
    });

    await Promise.all(workers);
    if (signal.aborted) {
      throw new Error('ABORTED');
    }

    const finalMap = await getCompletedPartMap(itemId);
    if (finalMap.size < segmentUrls.length) {
      throw new Error('لم تكتمل جميع مقاطع الفيديو، أعد المحاولة.');
    }

    return { partCount: segmentUrls.length, totalBytes: downloadedBytes };
  }

  private async probeRemoteUrl(
    streamUrl: string,
    signal: AbortSignal,
  ): Promise<{ totalBytes: number; acceptRanges: boolean; isEstimated: boolean; contentType: string }> {
    let totalBytes = 0;
    let acceptRanges = false;
    let isEstimated = false;
    let contentType = '';

    try {
      const headResp = await fetchWithTimeout(streamUrl, { method: 'HEAD' }, signal, 12_000);
      contentType = (headResp.headers.get('content-type') || '').toLowerCase();
      if (headResp.ok) {
        const cl = Number(headResp.headers.get('content-length') || 0);
        const est = Number(headResp.headers.get('x-estimated-total-bytes') || 0);
        const ar = (headResp.headers.get('accept-ranges') || '').toLowerCase();
        if (cl > 0) {
          totalBytes = cl;
        } else if (est > 0) {
          totalBytes = est;
          isEstimated = true;
        }
        acceptRanges = ar.includes('bytes');
      }
    } catch {}

    if (totalBytes <= 0 || !acceptRanges) {
      try {
        const rResp = await fetchWithTimeout(
          streamUrl,
          { headers: { Range: 'bytes=0-0' } },
          signal,
          12_000,
        );
        if (!contentType) contentType = (rResp.headers.get('content-type') || '').toLowerCase();
        if (rResp.status === 206) {
          acceptRanges = true;
          const cr = rResp.headers.get('content-range') || '';
          const match = cr.match(/\/(\d+)$/);
          if (match?.[1]) {
            totalBytes = Number(match[1]);
            isEstimated = false;
          }
        } else if (rResp.ok && totalBytes <= 0) {
          const cl = Number(rResp.headers.get('content-length') || 0);
          if (cl > 0) totalBytes = cl;
        }
        try {
          await rResp.body?.cancel();
        } catch {}
      } catch {}
    }

    return { totalBytes, acceptRanges, isEstimated, contentType };
  }

  private async downloadMp4ToParts(
    item: DownloadQueueItem,
    initialStreamUrl: string,
    initialTotalBytes: number,
    initialContentType: string,
    acceptRanges: boolean,
    controller: AbortController,
    onProgress: (
      downloadedBytes: number,
      totalBytes: number,
      progress: number,
      speedBps: number,
      activeConnections: number,
    ) => void,
    onRefreshUrl: () => Promise<string | null>,
  ): Promise<{ partCount: number; totalBytes: number; contentType: string }> {
    const id = item.id;
    let activeUrl = initialStreamUrl;
    const totalBytes = initialTotalBytes;
    const effectiveMime = initialContentType.startsWith('video/') ? initialContentType : 'video/mp4';

    if (acceptRanges && totalBytes >= PART_CHUNK_BYTES) {
      const partSize = PART_CHUNK_BYTES;
      const totalParts = Math.ceil(totalBytes / partSize);
      const existingMeta = await getDownloadPartMeta(id);
      let existingMap = await getCompletedPartMap(id);

      if (
        !existingMeta ||
        existingMeta.mode !== 'mp4-segmented' ||
        existingMeta.totalBytes !== totalBytes ||
        existingMeta.partSize !== partSize
      ) {
        if (existingMap.size > 0) {
          await deleteDownloadParts(id);
          existingMap = new Map();
        }
      }

      await saveDownloadPartMeta(id, {
        itemId: id,
        mode: 'mp4-segmented',
        totalBytes,
        partSize,
        totalParts,
        acceptRanges: true,
        resolvedUrl: activeUrl,
        mimeType: effectiveMime,
        filename: item.filename,
        updatedAt: Date.now(),
      });

      let completedBytesBase = 0;
      existingMap.forEach((sz) => {
        completedBytesBase += sz;
      });
      const activePartProgress = new Map<number, number>();
      let maxConns = Math.min(
        this.getEffectiveSegmentConcurrency(),
        Math.max(1, totalParts - existingMap.size),
      );
      let refreshPromise: Promise<string | null> | null = null;
      let throttleCount = 0;

      const getRefreshUrl = async () => {
        if (!refreshPromise) {
          refreshPromise = onRefreshUrl().finally(() => {
            refreshPromise = null;
          });
        }
        return refreshPromise;
      };

      const startedAt = Date.now();
      let lastReportAt = Date.now();
      let lastReportBytes = completedBytesBase;

      const computeLiveTotal = () => {
        let inflight = 0;
        activePartProgress.forEach((v) => {
          inflight += v;
        });
        return Math.min(totalBytes, completedBytesBase + inflight);
      };

      const reportProgress = (force = false) => {
        const now = Date.now();
        const dt = now - lastReportAt;
        if (!force && dt < 320) return;
        const liveBytes = computeLiveTotal();
        const instantSpeed = dt > 0 ? Math.max(0, Math.round(((liveBytes - lastReportBytes) * 1000) / dt)) : 0;
        const avgSpeed = Math.max(
          0,
          Math.round(((liveBytes - existingMap.size * partSize) * 1000) / Math.max(250, now - startedAt)),
        );
        const speedBps = instantSpeed > 0 ? instantSpeed : avgSpeed;
        lastReportAt = now;
        lastReportBytes = liveBytes;
        const progress = Math.min(99, Math.max(1, Math.round((liveBytes / totalBytes) * 100)));
        onProgress(liveBytes, totalBytes, progress, speedBps, maxConns);
      };

      reportProgress(true);

      let nextPartIdx = 0;
      const runWorker = async (workerIndex: number) => {
        while (true) {
          if (workerIndex >= maxConns) return;
          if (controller.signal.aborted || this.manualAbortReasons.has(id)) return;
          const idx = nextPartIdx++;
          if (idx >= totalParts) return;
          if (existingMap.has(idx)) continue;

          const startByte = idx * partSize;
          const endByte = Math.min(totalBytes - 1, startByte + partSize - 1);
          const expectedLen = endByte - startByte + 1;
          let savedOk = false;
          let lastErr = '';

          for (let attempt = 0; attempt < 4 && !savedOk; attempt++) {
            if (controller.signal.aborted || this.manualAbortReasons.has(id)) return;
            try {
              const partResp = await fetchWithTimeout(
                activeUrl,
                { headers: { Range: `bytes=${startByte}-${endByte}` } },
                controller.signal,
                32_000,
                `انقطع الاتصال أثناء تحميل الجزء ${idx + 1}`,
              );

              if (partResp.status === 401 || partResp.status === 403 || partResp.status === 404) {
                try {
                  await partResp.body?.cancel();
                } catch {}
                const refreshed = await getRefreshUrl();
                if (refreshed) {
                  activeUrl = refreshed;
                  continue;
                }
              }

              if (partResp.status === 429 || partResp.status === 503) {
                try {
                  await partResp.body?.cancel();
                } catch {}
                throttleCount++;
                if (throttleCount >= 2 && maxConns > 2) {
                  maxConns = Math.max(2, maxConns - 1);
                }
                await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
                continue;
              }

              if ((partResp.status !== 206 && partResp.status !== 200) || !partResp.body) {
                throw new Error(`HTTP ${partResp.status}`);
              }

              const reader = partResp.body.getReader();
              const partSlices: Uint8Array[] = [];
              let received = 0;

              while (true) {
                const { done, value } = await readChunkWithTimeout(reader, controller.signal, 25_000);
                if (done) break;
                if (controller.signal.aborted || this.manualAbortReasons.has(id)) {
                  try {
                    await reader.cancel();
                  } catch {}
                  return;
                }
                const remaining = expectedLen - received;
                if (remaining <= 0) break;
                const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
                partSlices.push(slice);
                received += slice.byteLength;
                activePartProgress.set(idx, received);
                reportProgress(false);
                if (received >= expectedLen) {
                  try {
                    await reader.cancel();
                  } catch {}
                  break;
                }
              }

              if (received >= expectedLen) {
                const partBlob = new Blob(partSlices, { type: effectiveMime });
                await saveDownloadPart(id, idx, partBlob);
                activePartProgress.delete(idx);
                completedBytesBase += partBlob.size;
                savedOk = true;
                reportProgress(true);
              } else {
                activePartProgress.delete(idx);
                lastErr = `Incomplete part ${idx + 1}`;
              }
            } catch (err: any) {
              activePartProgress.delete(idx);
              if (controller.signal.aborted || this.manualAbortReasons.has(id)) return;
              lastErr = err?.message || 'Network error';
              await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
            }
          }

          if (controller.signal.aborted || this.manualAbortReasons.has(id)) return;
          if (!savedOk) {
            throw new Error(lastErr || `تعذر إكمال الجزء ${idx + 1} من الملف.`);
          }
        }
      };

      await Promise.all(Array.from({ length: maxConns }, (_, i) => runWorker(i)));
      if (controller.signal.aborted || this.manualAbortReasons.has(id)) {
        throw new Error('ABORTED');
      }

      const finalMap = await getCompletedPartMap(id);
      if (finalMap.size < totalParts) {
        throw new Error('لم تكتمل أجزاء الحلقة، أعد المحاولة.');
      }
      return { partCount: totalParts, totalBytes: completedBytesBase, contentType: effectiveMime };
    }

    // Fallback rolling-slice stream (writes 2 MB slices into IDB for Pause/Resume & zero RAM spike)
    const seq = await getSequentialStreamParts(id);
    const prevMeta = await getDownloadPartMeta(id);
    let partIndex = 0;
    let downloaded = 0;
    let headers: Record<string, string> = {};

    if (acceptRanges && prevMeta?.mode === 'mp4-stream' && seq.totalBytes > 0) {
      partIndex = seq.partIndices.length;
      downloaded = seq.totalBytes;
      headers = { Range: `bytes=${downloaded}-` };
    } else if (seq.totalBytes > 0) {
      await deleteDownloadParts(id);
    }

    let resp = await fetchWithTimeout(
      activeUrl,
      { headers },
      controller.signal,
      35_000,
      'تأخر سيرفر التحميل في الاستجابة، أعد المحاولة.',
    );

    if (resp.status !== 206 && downloaded > 0) {
      // Server ignored Range: start clean
      await deleteDownloadParts(id);
      partIndex = 0;
      downloaded = 0;
    }

    if ((resp.status === 401 || resp.status === 403 || resp.status === 404) && !controller.signal.aborted) {
      try {
        await resp.body?.cancel();
      } catch {}
      const refreshed = await onRefreshUrl();
      if (refreshed) {
        activeUrl = refreshed;
        resp = await fetchWithTimeout(
          activeUrl,
          downloaded > 0 ? { headers: { Range: `bytes=${downloaded}-` } } : {},
          controller.signal,
          35_000,
        );
      }
    }

    if (!resp.ok || !resp.body) {
      throw new Error('تعذر بدء تنزيل الملف من المصدر، يرجى المحاولة مجدداً.');
    }

    await saveDownloadPartMeta(id, {
      itemId: id,
      mode: 'mp4-stream',
      totalBytes,
      partSize: PART_CHUNK_BYTES,
      totalParts: 0,
      acceptRanges,
      resolvedUrl: activeUrl,
      mimeType: effectiveMime,
      filename: item.filename,
      updatedAt: Date.now(),
    });

    const reader = resp.body.getReader();
    let bufferSlices: Uint8Array[] = [];
    let bufferBytes = 0;
    let lastUpdate = Date.now();
    let lastBytes = downloaded;

    const flushBuffer = async () => {
      if (bufferBytes <= 0) return;
      const partBlob = new Blob(bufferSlices, { type: effectiveMime });
      bufferSlices = [];
      bufferBytes = 0;
      await saveDownloadPart(id, partIndex, partBlob);
      partIndex++;
    };

    while (true) {
      const { done, value } = await readChunkWithTimeout(reader, controller.signal, 30_000);
      if (done) break;
      if (controller.signal.aborted || this.manualAbortReasons.has(id)) {
        try {
          await reader.cancel();
        } catch {}
        await flushBuffer();
        throw new Error('ABORTED');
      }
      bufferSlices.push(value);
      bufferBytes += value.byteLength;
      downloaded += value.byteLength;

      if (bufferBytes >= PART_CHUNK_BYTES) {
        await flushBuffer();
      }

      const now = Date.now();
      const dt = now - lastUpdate;
      if (dt >= 350) {
        const speedBps = Math.max(0, Math.round(((downloaded - lastBytes) * 1000) / dt));
        const progress =
          totalBytes > 0
            ? Math.min(99, Math.max(1, Math.round((downloaded / totalBytes) * 100)))
            : Math.min(92, Math.max(5, Math.round((downloaded / (downloaded + 90 * 1024 * 1024)) * 92)));
        lastUpdate = now;
        lastBytes = downloaded;
        onProgress(downloaded, totalBytes, progress, speedBps, 1);
      }
    }

    await flushBuffer();
    if (downloaded <= 0) {
      throw new Error('استُلم ملف فارغ من السيرفر، أعد المحاولة.');
    }

    await saveDownloadPartMeta(id, {
      itemId: id,
      mode: 'mp4-stream',
      totalBytes: downloaded,
      partSize: PART_CHUNK_BYTES,
      totalParts: partIndex,
      acceptRanges,
      resolvedUrl: activeUrl,
      mimeType: effectiveMime,
      filename: item.filename,
      updatedAt: Date.now(),
    });

    return { partCount: partIndex, totalBytes: downloaded, contentType: effectiveMime };
  }

  private async processChapterItem(item: DownloadQueueItem, controller: AbortController) {
    const id = item.id;
    const chapterId = item.chapterId || item.episodeUrl;
    const chapterQuality: 'high' | 'saver' =
      item.chapterQuality === 'saver' || item.requestedQuality === 'SD' ? 'saver' : 'high';
    const cachedMeta = await getDownloadPartMeta(id);
    let pageEntries: Array<{ index?: number; url: string; fallbackUrl?: string }> =
      cachedMeta?.mode === 'chapter' && Array.isArray(cachedMeta.pageEntries) && cachedMeta.pageEntries.length > 0
        ? cachedMeta.pageEntries
        : (await cloudCatalogService.tryReadChapterPagesCacheOrCloud(chapterId, chapterQuality)) || [];

    if (pageEntries.length === 0) {
      const pagesResp = await fetchWithTimeout(
        resolveApiUrl(`/api/manga/pages?chapterId=${encodeURIComponent(chapterId)}&quality=${chapterQuality}`),
        {},
        controller.signal,
        20_000,
        'استغرق جلب صفحات الفصل وقتاً طويلاً، أعد المحاولة.',
      );
      const pagesJson = await safeReadJson(pagesResp);
      pageEntries = Array.isArray(pagesJson?.data?.pages) ? pagesJson.data.pages : [];
      if (!pagesResp.ok || pageEntries.length === 0) {
        throw new Error(pagesJson?.message || 'تعذر تجهيز صفحات هذا الفصل للتنزيل.');
      }
      void cloudCatalogService.cacheResolvedChapterPages(
        chapterId,
        item.mangaId,
        chapterQuality,
        pageEntries.map((p, idx) => ({
          index: Number(p.index || idx + 1),
          url: p.url,
          fallbackUrl: p.fallbackUrl,
        })),
        pagesJson?.data?.source,
      );
    }

    const totalPages = pageEntries.length;
    let existingMap = await getCompletedPartMap(id);
    if (
      cachedMeta &&
      (cachedMeta.mode !== 'chapter' || cachedMeta.totalParts !== totalPages) &&
      existingMap.size > 0
    ) {
      await deleteDownloadParts(id);
      existingMap = new Map();
    }

    await saveDownloadPartMeta(id, {
      itemId: id,
      mode: 'chapter',
      totalBytes: item.totalBytes || 0,
      partSize: 0,
      totalParts: totalPages,
      pageEntries,
      updatedAt: Date.now(),
    });

    let completedCount = existingMap.size;
    let totalBytes = 0;
    existingMap.forEach((sz) => {
      totalBytes += sz;
    });
    const initProgress =
      totalPages > 0 ? Math.min(99, Math.round((completedCount / totalPages) * 100)) : 0;

    this.updateItem(id, {
      status: 'downloading',
      totalPages,
      downloadedPages: completedCount,
      progress: initProgress,
      downloadedBytes: totalBytes,
      totalBytes: item.totalBytes || 0,
      isEstimatedSize: completedCount < totalPages && item.totalBytes > 0,
    });
    this.emitLiveDownloadNotification(
      { ...item, status: 'downloading', totalPages, downloadedPages: completedCount, progress: initProgress },
      true,
    );

    let nextIndex = 0;
    const concurrency = Math.min(Math.max(3, this.getEffectiveSegmentConcurrency()), totalPages);
    const minSamplePages = Math.min(totalPages, Math.max(4, Math.ceil(totalPages * 0.25)));
    let lockedEstTotal = item.totalBytes || 0;

    const downloadOnePage = async (index: number) => {
      if (existingMap.has(index)) return;
      const entry = pageEntries[index];
      const startedAt = Date.now();
      const candidates = [resolveApiUrl(entry.url), entry.fallbackUrl].filter(Boolean) as string[];
      let blob: Blob | null = null;

      for (let attempt = 0; attempt < 3 && !blob; attempt++) {
        for (const candidateUrl of candidates) {
          if (controller.signal.aborted) return;
          try {
            const r = await fetchWithTimeout(
              candidateUrl,
              {},
              controller.signal,
              18_000,
              `انتهت مهلة تحميل الصفحة ${index + 1}`,
            );
            if (r.ok) {
              const ct = (r.headers.get('content-type') || '').toLowerCase();
              if (!ct.includes('text/html')) {
                const b = await r.blob();
                if (b.size > 200) {
                  blob = b;
                  break;
                }
              }
            }
          } catch {}
        }
      }

      if (controller.signal.aborted || this.manualAbortReasons.has(id)) return;
      if (!blob) {
        void cloudCatalogService.reportBrokenChapterPages(chapterId, chapterQuality);
        throw new Error(`تعذر تحميل الصفحة ${index + 1} من ${totalPages}، أعد المحاولة.`);
      }

      await saveDownloadPart(id, index, blob);
      completedCount++;
      totalBytes += blob.size;
      const elapsedSec = Math.max(0.15, (Date.now() - startedAt) / 1000);
      const speedBps = Math.round(blob.size / elapsedSec);
      const progress = Math.min(99, Math.round((completedCount / totalPages) * 100));

      let stableTotal = 0;
      if (completedCount >= totalPages) {
        stableTotal = totalBytes;
      } else if (completedCount >= minSamplePages) {
        const avgEst = Math.round((totalBytes / completedCount) * totalPages);
        if (lockedEstTotal <= 0) {
          lockedEstTotal = avgEst;
        } else {
          const blended = Math.round(lockedEstTotal * 0.6 + avgEst * 0.4);
          if (Math.abs(blended - lockedEstTotal) / lockedEstTotal >= 0.08) {
            lockedEstTotal = blended;
          }
        }
        stableTotal = Math.max(totalBytes, lockedEstTotal);
      }

      const patch: Partial<DownloadQueueItem> = {
        status: 'downloading',
        downloadedPages: completedCount,
        totalPages,
        downloadedBytes: totalBytes,
        totalBytes: stableTotal,
        isEstimatedSize: completedCount < totalPages && stableTotal > 0,
        progress,
        speedBps,
      };
      this.updateItem(id, patch, false);
      this.emitLiveDownloadNotification({ ...item, ...patch });
    };

    const workers = Array.from({ length: concurrency }, async () => {
      while (true) {
        if (controller.signal.aborted || this.manualAbortReasons.has(id)) return;
        const currentIndex = nextIndex++;
        if (currentIndex >= totalPages) return;
        await downloadOnePage(currentIndex);
      }
    });

    await Promise.all(workers);

    if (controller.signal.aborted || this.manualAbortReasons.has(id)) return;

    const validBlobs: Blob[] = [];
    for (let i = 0; i < totalPages; i++) {
      const b = await getDownloadPart(id, i);
      if (!b || b.size <= 0) {
        throw new Error('لم تكتمل جميع صفحات الفصل، أعد المحاولة.');
      }
      validBlobs.push(b);
    }

    const saved = await saveChapterPackOffline(id, validBlobs);

    const folderCtx = this.getItemFolderContext(item);
    const folderLoc = resolveDownloadFolderLocation(folderCtx);
    const cleanCh = sanitizePathSegment(String(item.chapterNum || item.episodeNum || '1'), '1');
    let savedToSystem = false;

    for (let i = 0; i < validBlobs.length; i++) {
      if (controller.signal.aborted || this.manualAbortReasons.has(id)) return;
      const pageBlob = validBlobs[i];
      const ext = inferImageExtension(pageBlob.type);
      const pageFilename = `الفصل-${cleanCh}-صفحة-${String(i + 1).padStart(3, '0')}.${ext}`;
      const res = await saveBlobToStructuredDownloads(folderCtx, pageFilename, pageBlob, {
        mimeType: pageBlob.type || 'image/jpeg',
        allowBrowserAnchorFallback: false,
      });
      if (res.savedToPublicDownloads) {
        savedToSystem = true;
      }
    }

    if (controller.signal.aborted || this.manualAbortReasons.has(id)) return;

    if (!saved && !savedToSystem) {
      throw new Error('تعذر حفظ صور الفصل في مساحة التخزين المحلية.');
    }

    await deleteDownloadParts(id);

    this.updateItem(id, {
      status: 'completed',
      progress: 100,
      downloadedPages: totalPages,
      totalPages,
      downloadedBytes: totalBytes,
      totalBytes,
      isEstimatedSize: false,
      activeConnections: undefined,
      speedBps: 0,
      hasOfflineFile: saved,
      savedRelativeDir: folderLoc.relativeDir,
      savedDevicePath: savedToSystem ? folderLoc.displayDir : 'الذاكرة الداخلية للتطبيق (أوفلاين)',
      savedToSystemDownloads: savedToSystem,
    });
    this.notifyDownloadCompleted({
      ...item,
      status: 'completed',
      progress: 100,
      savedRelativeDir: folderLoc.relativeDir,
      savedDevicePath: savedToSystem ? folderLoc.displayDir : 'الذاكرة الداخلية للتطبيق (أوفلاين)',
      savedToSystemDownloads: savedToSystem,
    });
  }

  private emitLiveDownloadNotification(item: DownloadQueueItem, force = false) {
    if (typeof window === 'undefined') return;
    const prefs = getNotificationPreferences();
    if (!prefs.downloads || !prefs.systemEnabled) return;

    const stage: 'resolving' | 'downloading' | 'paused' =
      item.status === 'resolving'
        ? 'resolving'
        : item.status === 'paused'
        ? 'paused'
        : 'downloading';
    const progress = Math.max(0, Math.min(99, Math.round(item.progress || 0)));
    const now = Date.now();
    const prev = this.liveNotifMeta.get(item.id);
    if (
      !force &&
      prev &&
      prev.stage === stage &&
      now - prev.at < 900 &&
      Math.abs(progress - prev.progress) < 2
    ) {
      return;
    }
    this.liveNotifMeta.set(item.id, { at: now, progress, stage });

    const isChapter = item.itemType === 'chapter';
    const rawUnit = String(isChapter ? (item.chapterNum || item.episodeNum || '') : (item.episodeNum || '')).trim();
    const cleanedUnit = rawUnit
      .replace(/^(?:الفصل|فصل|الحلقة|حلقة|chapter|ch\.?|episode|ep\.?)\s*[:\-–—]?\s*/i, '')
      .trim();
    const unitLabel = isChapter
      ? (cleanedUnit ? `الفصل ${cleanedUnit}` : 'الفصل')
      : (cleanedUnit ? `الحلقة ${cleanedUnit}` : 'الحلقة');

    let title = '';
    let body = '';
    if (stage === 'resolving') {
      title = `⏳ تجهيز · ${item.animeTitle}`;
      body = `جاري تحضير ${unitLabel} لبدء التنزيل...`;
    } else if (stage === 'paused') {
      title = `⏸️ متوقف مؤقتاً · ${item.animeTitle}`;
      body = `${unitLabel} — التقدم المحفوظ ${progress}%`;
    } else {
      title = `⬇️ ${item.animeTitle} (${progress}%)`;
      const speedTxt = formatSpeed(item.speedBps || 0);
      if (isChapter && item.totalPages && item.totalPages > 0) {
        body = `${unitLabel} · صفحة ${item.downloadedPages || 0} من ${item.totalPages}${speedTxt ? ` · ${speedTxt}` : ''}`;
      } else {
        const dlText = formatBytes(item.downloadedBytes || 0);
        const totalText = item.totalBytes > 0 ? ` / ${formatBytes(item.totalBytes)}` : '';
        body = `${unitLabel} · ${dlText}${totalText}${speedTxt ? ` · ${speedTxt}` : ''}`;
      }
    }

    void import('../utils/systemPermissions')
      .then(({ dispatchLiveDownloadNotification }) =>
        dispatchLiveDownloadNotification({
          id: item.id,
          title,
          body,
          stage,
          progress,
          indeterminate: stage === 'resolving' || (stage === 'downloading' && progress === 0),
          imageUrl: item.posterUrl,
        }),
      )
      .catch(() => {});
  }

  private notifyDownloadCompleted(item: DownloadQueueItem) {
    if (typeof window === 'undefined') return;
    this.liveNotifMeta.delete(item.id);
    const prefs = getNotificationPreferences();
    if (!prefs.downloads) return;

    const isChapter = item.itemType === 'chapter';
    const rawUnit = String(isChapter ? (item.chapterNum || item.episodeNum || '') : (item.episodeNum || '')).trim();
    const cleanedUnit = rawUnit
      .replace(/^(?:الفصل|فصل|الحلقة|حلقة|chapter|ch\.?|episode|ep\.?)\s*[:\-–—]?\s*/i, '')
      .trim();
    const numLabel = isChapter
      ? (cleanedUnit ? `الفصل ${cleanedUnit}` : 'الفصل')
      : (cleanedUnit ? `الحلقة ${cleanedUnit}` : 'الحلقة');
    const title = isChapter
      ? `📖 اكتمل تنزيل · ${item.animeTitle}`
      : `📥 اكتمل تنزيل · ${item.animeTitle}`;
    const pathHint =
      item.savedToSystemDownloads && item.savedRelativeDir
        ? ` في التنزيلات/${item.savedRelativeDir}`
        : '';
    const body = `${numLabel} جاهز الآن${pathHint}.`;
    const notifId = `dl_${item.id}`;

    if (document.visibilityState === 'visible') {
      window.dispatchEvent(
        new CustomEvent('otaku:local-episode-toast', {
          detail: {
            id: notifId,
            title,
            body,
            type: 'download',
            imageUrl: item.posterUrl,
            linkTo: 'downloads',
          },
        }),
      );
    }

    if (prefs.systemEnabled) {
      void import('../utils/systemPermissions')
        .then(({ dispatchLiveDownloadNotification }) =>
          dispatchLiveDownloadNotification({
            id: item.id,
            title,
            body,
            stage: 'completed',
            progress: 100,
            indeterminate: false,
          }),
        )
        .catch(() => {});
    }
  }

  private notifyDownloadFailed(item: DownloadQueueItem, errorMessage: string) {
    if (typeof window === 'undefined') return;
    this.liveNotifMeta.delete(item.id);
    const prefs = getNotificationPreferences();
    if (!prefs.downloads || !prefs.systemEnabled) return;

    const isChapter = item.itemType === 'chapter';
    const rawUnit = String(isChapter ? (item.chapterNum || item.episodeNum || '') : (item.episodeNum || '')).trim();
    const cleanedUnit = rawUnit
      .replace(/^(?:الفصل|فصل|الحلقة|حلقة|chapter|ch\.?|episode|ep\.?)\s*[:\-–—]?\s*/i, '')
      .trim();
    const numLabel = isChapter
      ? (cleanedUnit ? `الفصل ${cleanedUnit}` : 'الفصل')
      : (cleanedUnit ? `الحلقة ${cleanedUnit}` : 'الحلقة');
    void import('../utils/systemPermissions')
      .then(({ dispatchLiveDownloadNotification }) =>
        dispatchLiveDownloadNotification({
          id: item.id,
          title: `⚠️ تعذر تنزيل · ${item.animeTitle}`,
          body: `${numLabel} — ${errorMessage}`,
          stage: 'failed',
          progress: item.progress || 0,
          indeterminate: false,
        }),
      )
      .catch(() => {});
  }

  private async processItem(id: string) {
    const item = this.items.find((x) => x.id === id);
    if (!item || item.status !== 'queued') return;

    this.manualAbortReasons.delete(id);
    const controller = new AbortController();
    this.activeControllers.set(id, controller);

    try {
      if (Capacitor.isNativePlatform() && item.targetMode !== 'external') {
        const storagePerm = await requestSystemStoragePermission();
        if (this.manualAbortReasons.has(id) || controller.signal.aborted) return;
        if (storagePerm === 'denied') {
          throw new Error('يلزم السماح بإذن التخزين لحفظ التنزيلات داخل مجلد الهاتف.');
        }
      }

      const notifPrefs = getNotificationPreferences();
      if (notifPrefs.downloads && notifPrefs.systemEnabled) {
        void requestSystemNotificationsPermission().catch(() => {});
      }

      if (this.manualAbortReasons.has(id) || controller.signal.aborted) return;
      this.updateItem(id, {
        status: 'resolving',
        speedBps: 0,
        activeConnections: undefined,
        errorMessage: undefined,
      });
      this.emitLiveDownloadNotification({ ...item, status: 'resolving', progress: item.progress || 0 }, true);

      if (item.itemType === 'chapter') {
        await this.processChapterItem(item, controller);
        return;
      }

      const cachedPre = this.preResolvedCache.get(id);
      let resolved =
        cachedPre && Date.now() - cachedPre.resolvedAt < PRE_RESOLVE_TTL_MS
          ? cachedPre.data
          : await this.resolveEpisodeWithFallback(item, controller.signal);
      this.preResolvedCache.delete(id);

      if (this.manualAbortReasons.has(id)) return;
      if (controller.signal.aborted) {
        throw new Error('تعذر إكمال تجهيز الحلقة، أعد المحاولة.');
      }

      const resolvedSize = Number(resolved.sizeBytes || 0);
      this.updateItem(id, {
        downloadUrl: resolved.downloadUrl,
        externalDirectUrl: resolved.externalDirectUrl,
        externalDirectMime: resolved.externalDirectMime,
        filename: resolved.filename,
        totalBytes: item.totalBytes > 0 ? item.totalBytes : resolvedSize,
        resolvedQuality: resolved.resolvedQuality,
        usedFallbackQuality: resolved.usedFallbackQuality,
        serverName: resolved.serverName || undefined,
      });

      const folderCtx = this.getItemFolderContext(item);
      const folderLoc = resolveDownloadFolderLocation(folderCtx);

      if (item.targetMode === 'external') {
        const directTarget =
          resolved.externalDirectUrl ||
          resolveAbsoluteApiUrlForExternalIntent(resolved.downloadUrl);
        await queueExternalDownloadLaunch(
          directTarget,
          resolved.filename,
          resolved.externalDirectMime || 'video/mp4',
          folderLoc.relativeDir,
        );
        if (this.manualAbortReasons.has(id) || controller.signal.aborted) return;
        this.updateItem(id, {
          status: 'completed',
          progress: 100,
          speedBps: 0,
          activeConnections: undefined,
          savedRelativeDir: folderLoc.relativeDir,
          savedDevicePath: folderLoc.displayDir,
          savedToSystemDownloads: true,
        });
        this.notifyDownloadCompleted({
          ...item,
          status: 'completed',
          progress: 100,
          filename: resolved.filename,
          savedRelativeDir: folderLoc.relativeDir,
          savedDevicePath: folderLoc.displayDir,
          savedToSystemDownloads: true,
        });
        return;
      }

      if (this.manualAbortReasons.has(id) || controller.signal.aborted) return;

      const requestedConns = this.getEffectiveSegmentConcurrency();
      this.updateItem(id, {
        status: 'downloading',
        progress: item.progress || 0,
        downloadedBytes: item.downloadedBytes || 0,
        activeConnections: requestedConns,
      });
      this.emitLiveDownloadNotification(
        { ...item, status: 'downloading', progress: item.progress || 0 },
        true,
      );

      // Trigger smart pre-resolution of the next queued episode in parallel
      void this.maybePreResolveNextQueuedItem(id);

      let safePreferredFilename = sanitizeDownloadFilename(resolved.filename, item.filename);
      if (item.seasonNumber > 1 && !/\bS\d+\b/i.test(safePreferredFilename)) {
        const dotIdx = safePreferredFilename.lastIndexOf('.');
        if (dotIdx > 0) {
          safePreferredFilename = `${safePreferredFilename.slice(0, dotIdx)}-S${item.seasonNumber}${safePreferredFilename.slice(dotIdx)}`;
        } else {
          safePreferredFilename = `${safePreferredFilename}-S${item.seasonNumber}`;
        }
      }

      // Fast path on Android native APK: multi-segment resumable downloader in Java
      if (
        Capacitor.isNativePlatform() &&
        resolved.mode !== 'hls' &&
        hasNativeDirectUrlDownloader()
      ) {
        const nativeUrl =
          (resolved.externalDirectUrl && /^https?:\/\//i.test(resolved.externalDirectUrl)
            ? resolved.externalDirectUrl
            : null) ||
          resolveAbsoluteApiUrlForExternalIntent(resolved.downloadUrl);

        if (nativeUrl && /^https?:\/\//i.test(nativeUrl)) {
          const nativeRes = await downloadUrlViaAndroidNativeBridge(
            nativeUrl,
            folderCtx,
            safePreferredFilename,
            resolved.externalDirectMime || 'video/mp4',
            controller.signal,
            (p) => {
              if (this.manualAbortReasons.has(id) || controller.signal.aborted) return;
              const patch: Partial<DownloadQueueItem> = {
                status: 'downloading',
                downloadedBytes: p.downloadedBytes,
                totalBytes:
                  p.totalBytes > 0
                    ? p.totalBytes
                    : item.totalBytes > 0
                    ? item.totalBytes
                    : resolvedSize,
                isEstimatedSize: p.totalBytes <= 0 && resolvedSize > 0,
                progress: p.progress,
                speedBps: p.speedBps,
                activeConnections: requestedConns,
              };
              this.updateItem(id, patch, false);
              this.emitLiveDownloadNotification({ ...item, ...patch });
            },
            {
              jobKey: id,
              connections: requestedConns,
            },
          );

          if (this.manualAbortReasons.has(id) || controller.signal.aborted || nativeRes.paused) {
            return;
          }
          if (nativeRes.savedToPublicDownloads) {
            this.updateItem(id, {
              status: 'completed',
              progress: 100,
              filename: safePreferredFilename,
              downloadedBytes: nativeRes.downloadedBytes,
              totalBytes: nativeRes.totalBytes || nativeRes.downloadedBytes,
              isEstimatedSize: false,
              activeConnections: undefined,
              speedBps: 0,
              hasOfflineFile: false,
              savedRelativeDir: nativeRes.relativeDir,
              savedDevicePath: nativeRes.displayPath,
              savedNativeUri: nativeRes.nativeUri,
              savedToSystemDownloads: true,
            });
            this.notifyDownloadCompleted({
              ...item,
              status: 'completed',
              progress: 100,
              filename: safePreferredFilename,
              savedRelativeDir: nativeRes.relativeDir,
              savedDevicePath: nativeRes.displayPath,
              savedNativeUri: nativeRes.nativeUri,
              savedToSystemDownloads: true,
            });
            return;
          }
          // Fall through cleanly if native direct URL needed proxy/cookies
        }
      }

      if (this.manualAbortReasons.has(id) || controller.signal.aborted) return;
      let streamUrl = resolveApiUrl(resolved.downloadUrl);
      let probe = await this.probeRemoteUrl(streamUrl, controller.signal);

      // Re-resolve if URL expired before probing
      if (probe.contentType.includes('text/html') && !controller.signal.aborted && !this.manualAbortReasons.has(id)) {
        resolved = await this.resolveEpisodeWithFallback(item, controller.signal, true);
        if (this.manualAbortReasons.has(id) || controller.signal.aborted) return;
        streamUrl = resolveApiUrl(resolved.downloadUrl);
        probe = await this.probeRemoteUrl(streamUrl, controller.signal);
      }

      const isHlsResponse =
        resolved.mode === 'hls' ||
        probe.contentType.includes('mpegurl') ||
        /\.m3u8(?:$|[?#])/i.test(streamUrl);

      let finalFilename = resolved.filename;
      let partCount = 0;
      let downloaded = 0;
      let totalBytes = probe.totalBytes > 0 ? probe.totalBytes : resolvedSize;
      let isEstimated = probe.isEstimated || (probe.totalBytes <= 0 && resolvedSize > 0);
      let saveMime = isHlsResponse ? 'application/octet-stream' : 'video/mp4';

      if (isHlsResponse) {
        const resp = await fetchWithTimeout(
          streamUrl,
          {},
          controller.signal,
          30_000,
          'تأخر سيرفر البث في الاستجابة، أعد المحاولة.',
        );
        const playlistText = await resp.text();
        if (this.manualAbortReasons.has(id) || controller.signal.aborted) return;
        if (!resp.ok || !playlistText.includes('#EXTM3U')) {
          throw new Error('استجابة البث غير صالحة للتنزيل، أعد المحاولة.');
        }

        const hlsResult = await this.downloadHlsPlaylistToParts(
          id,
          playlistText,
          streamUrl,
          controller.signal,
          (dlBytes, estTotal, progress, speedBps, estFlag, activeConns) => {
            if (this.manualAbortReasons.has(id) || controller.signal.aborted) return;
            const patch: Partial<DownloadQueueItem> = {
              status: 'downloading',
              downloadedBytes: dlBytes,
              totalBytes: estTotal,
              isEstimatedSize: estFlag,
              progress,
              speedBps,
              activeConnections: activeConns,
            };
            this.updateItem(id, patch, false);
            this.emitLiveDownloadNotification({ ...item, ...patch });
          },
          item.requestedQuality,
          requestedConns,
        );
        if (this.manualAbortReasons.has(id) || controller.signal.aborted) return;
        partCount = hlsResult.partCount;
        downloaded = hlsResult.totalBytes;
        totalBytes = hlsResult.totalBytes;
        isEstimated = false;
        finalFilename = finalFilename.replace(/\.(mp4|mkv|webm)$/i, '.ts');
      } else {
        if (totalBytes > 0) {
          this.updateItem(id, { totalBytes, isEstimatedSize: isEstimated }, false);
        }
        const mp4Result = await this.downloadMp4ToParts(
          item,
          streamUrl,
          totalBytes,
          probe.contentType,
          probe.acceptRanges,
          controller,
          (dlBytes, exactTotal, progress, speedBps, activeConns) => {
            if (this.manualAbortReasons.has(id) || controller.signal.aborted) return;
            const patch: Partial<DownloadQueueItem> = {
              status: 'downloading',
              downloadedBytes: dlBytes,
              totalBytes: exactTotal,
              isEstimatedSize: exactTotal <= 0 ? isEstimated : false,
              progress,
              speedBps,
              activeConnections: activeConns,
            };
            this.updateItem(id, patch, false);
            this.emitLiveDownloadNotification({ ...item, ...patch });
          },
          async () => {
            const refreshed = await this.resolveEpisodeWithFallback(item, controller.signal, true);
            const nextUrl = resolveApiUrl(refreshed.downloadUrl);
            this.updateItem(
              id,
              {
                downloadUrl: refreshed.downloadUrl,
                externalDirectUrl: refreshed.externalDirectUrl,
                externalDirectMime: refreshed.externalDirectMime,
              },
              false,
            );
            return nextUrl;
          },
        );
        if (this.manualAbortReasons.has(id) || controller.signal.aborted) return;
        partCount = mp4Result.partCount;
        downloaded = mp4Result.totalBytes;
        totalBytes = totalBytes > 0 ? totalBytes : mp4Result.totalBytes;
        isEstimated = false;
        saveMime = mp4Result.contentType || 'video/mp4';
      }

      if (this.manualAbortReasons.has(id) || controller.signal.aborted) return;
      if (downloaded <= 0 || partCount <= 0) {
        throw new Error('استُلم ملف فارغ من السيرفر، أعد المحاولة.');
      }

      let safeFinalFilename = sanitizeDownloadFilename(finalFilename, item.filename);
      if (item.seasonNumber > 1 && !/\bS\d+\b/i.test(safeFinalFilename)) {
        const dotIdx = safeFinalFilename.lastIndexOf('.');
        if (dotIdx > 0) {
          safeFinalFilename = `${safeFinalFilename.slice(0, dotIdx)}-S${item.seasonNumber}${safeFinalFilename.slice(dotIdx)}`;
        } else {
          safeFinalFilename = `${safeFinalFilename}-S${item.seasonNumber}`;
        }
      }

      const seq = await getSequentialStreamParts(id);
      const orderedIndices = seq.partIndices;
      const saveRes = await savePartsToStructuredDownloads(
        folderCtx,
        safeFinalFilename,
        orderedIndices.length,
        (idx) => getDownloadPart(id, orderedIndices[idx]),
        { mimeType: saveMime },
      );

      let storedOffline = false;
      if (!saveRes.savedToPublicDownloads && !saveRes.usedBrowserFallback) {
        // Keep parts in chunk store (or assemble if small) so offline playback NEVER fails
        const assembled =
          downloaded <= 120 * 1024 * 1024
            ? await assemblePartsAsBlob(id, orderedIndices, saveMime)
            : null;
        if (assembled) {
          storedOffline = await saveBlobOffline(id, assembled);
          if (storedOffline) await deleteDownloadParts(id);
        } else {
          storedOffline = true; // Parts remain directly playable via getOfflineVideoUrl(id)
        }
      } else {
        await deleteDownloadParts(id);
      }

      if (!saveRes.savedToPublicDownloads && !saveRes.usedBrowserFallback && !storedOffline) {
        throw new Error('تعذر حفظ الحلقة في مجلد التنزيلات بالهاتف؛ تحقق من إذن التخزين وحاول مجدداً.');
      }

      if (this.manualAbortReasons.has(id) || controller.signal.aborted) return;

      this.updateItem(id, {
        status: 'completed',
        progress: 100,
        filename: safeFinalFilename,
        downloadedBytes: downloaded,
        totalBytes: totalBytes || downloaded,
        isEstimatedSize: false,
        activeConnections: undefined,
        speedBps: 0,
        hasOfflineFile: storedOffline,
        savedRelativeDir: saveRes.relativeDir,
        savedDevicePath:
          saveRes.savedToPublicDownloads || saveRes.usedBrowserFallback
            ? saveRes.displayPath
            : 'الذاكرة الداخلية للتطبيق (أوفلاين)',
        savedNativeUri: saveRes.nativeUri,
        savedToSystemDownloads: saveRes.savedToPublicDownloads || saveRes.usedBrowserFallback,
      });
      this.notifyDownloadCompleted({
        ...item,
        status: 'completed',
        progress: 100,
        filename: safeFinalFilename,
        savedRelativeDir: saveRes.relativeDir,
        savedDevicePath:
          saveRes.savedToPublicDownloads || saveRes.usedBrowserFallback
            ? saveRes.displayPath
            : 'الذاكرة الداخلية للتطبيق (أوفلاين)',
        savedNativeUri: saveRes.nativeUri,
        savedToSystemDownloads: saveRes.savedToPublicDownloads || saveRes.usedBrowserFallback,
      });
    } catch (err: any) {
      if (this.manualAbortReasons.has(id) || controller.signal.aborted) {
        return;
      }
      const errMsg =
        err?.name === 'AbortError'
          ? 'انتهت مهلة الاتصال أو انقطع التنزيل، أعد المحاولة.'
          : err?.message || 'تعذر إكمال تنزيل الحلقة، يمكنك إعادة المحاولة.';
      this.updateItem(id, {
        status: 'failed',
        speedBps: 0,
        activeConnections: undefined,
        errorMessage: errMsg,
      });
      this.notifyDownloadFailed(item, errMsg);
    } finally {
      this.manualAbortReasons.delete(id);
    }
  }
}

export const downloadManagerService = new DownloadManagerService();

export function useDownloadQueue(): DownloadQueueItem[] {
  const [items, setItems] = useState<DownloadQueueItem[]>(() =>
    downloadManagerService.getSnapshot(),
  );

  useEffect(() => {
    setItems(downloadManagerService.getSnapshot());
    return downloadManagerService.subscribe(() => {
      setItems([...downloadManagerService.getSnapshot()]);
    });
  }, []);

  return items;
}

export function useDownloadSettings(): [
  DownloadManagerSettings,
  (patch: Partial<DownloadManagerSettings>) => void,
] {
  const [settings, setSettings] = useState<DownloadManagerSettings>(() =>
    downloadManagerService.getSettings(),
  );

  useEffect(() => {
    setSettings(downloadManagerService.getSettings());
    return downloadManagerService.subscribeSettings(() => {
      setSettings(downloadManagerService.getSettings());
    });
  }, []);

  return [settings, (patch) => downloadManagerService.updateSettings(patch)];
}
