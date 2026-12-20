// Client Storage Budget Manager (Browser Web & Android Capacitor APK)
// Enforces ~40MB soft budget for transient caches, cleans orphaned partial download chunks (IndexedDB + Android native),
// and preserves user accounts, libraries, settings, and completed offline downloads.

export const CLIENT_CACHE_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
export const PARTIAL_CHUNK_MAX_AGE_MS = 48 * 60 * 60 * 1000; // 48 hours for orphaned partial chunks
export const CLIENT_CACHE_BUDGET_BYTES = 40 * 1024 * 1024; // 40 MB
export const CLIENT_LS_SWR_BUDGET_BYTES = 1_500_000; // 1.5 MB for localStorage SWR caches

const CACHE_BUDGET_SWEEP_KEY = 'otaku_cache_budget_last_sweep_ms';
const CACHE_BUDGET_SWEEP_COOLDOWN_MS = 6 * 60 * 60 * 1000; // 6 hours
const SWR_PREFIX = 'otaku_swr_';
const DL_QUEUE_STORAGE_KEY = 'anime_mod_dl_queue_v1';
const CATALOG_IDB_NAME = 'otaku_device_catalog_db';
const CATALOG_IDB_STORE = 'records';
const CHAPTER_IDB_NAME = 'anime_mod_offline_chapters_db';
const CHAPTER_IDB_STORE = 'chapters';
const VIDEO_IDB_NAME = 'anime_mod_offline_videos_db';
const VIDEO_IDB_STORE = 'videos';
const PARTS_IDB_NAME = 'anime_mod_dl_parts_v1';
const PARTS_STORE = 'parts';
const PARTS_META_STORE = 'meta';

export interface StorageBudgetSweepResult {
  ran: boolean;
  deletedLsKeys: number;
  deletedCatalogRecords: number;
  deletedOrphanedParts: number;
  deletedOrphanedChapters: number;
  deletedOrphanedVideos: number;
  deletedCaches: number;
  nativeFreedBytes: number;
  estimatedBytesBefore?: number;
  estimatedBytesAfter?: number;
}

export interface ClientStorageBreakdown {
  totalBytes: number;
  transientCacheBytes: number;
  partialChunksBytes: number;
  offlineMediaBytes: number;
  localStorageBytes: number;
  swrCacheBytes: number;
  catalogIdbBytes: number;
  cacheStorageBytes: number;
  nativeTempPartsBytes: number;
  nativeCacheDirBytes: number;
  completedDownloadsCount: number;
}

function getNativeBridge(): any {
  if (typeof window === 'undefined') return null;
  return (window as any).AndroidNativeBridge || null;
}

function readDownloadQueueItems(): any[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(DL_QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** IDs that may legitimately hold finalized offline files in IndexedDB. */
function getProtectedOfflineDownloadIds(): Set<string> {
  const ids = new Set<string>();
  for (const item of readDownloadQueueItems()) {
    if (item && typeof item.id === 'string' && item.id) {
      const status = String(item.status || '');
      if (status !== 'failed' && status !== 'cancelled') {
        ids.add(item.id);
      }
    }
  }
  return ids;
}

/** IDs that are still in-progress or paused and may legitimately hold partial download chunks. */
function getActivePartialDownloadIds(): Set<string> {
  const ids = new Set<string>();
  for (const item of readDownloadQueueItems()) {
    if (item && typeof item.id === 'string' && item.id) {
      const status = String(item.status || '');
      if (status === 'downloading' || status === 'paused' || status === 'queued' || status === 'pending') {
        ids.add(item.id);
      }
    }
  }
  return ids;
}

function estimateJsonSizeBytes(val: unknown): number {
  try {
    return JSON.stringify(val).length * 2;
  } catch {
    return 1024;
  }
}

function estimateValueBytes(val: unknown): number {
  if (!val) return 0;
  if (val instanceof Blob) return val.size;
  if (Array.isArray(val)) {
    let total = 0;
    for (const item of val) total += estimateValueBytes(item);
    return total;
  }
  if (typeof val === 'object') {
    const obj = val as Record<string, any>;
    if (Array.isArray(obj.pages)) return estimateValueBytes(obj.pages);
    if (obj.size && typeof obj.size === 'number') return obj.size;
    return estimateJsonSizeBytes(val);
  }
  return 0;
}

export function formatStorageBytes(bytes: number): string {
  const safe = Math.max(0, Number(bytes) || 0);
  if (safe < 1024) return `${safe} B`;
  if (safe < 1024 * 1024) return `${(safe / 1024).toFixed(1)} KB`;
  if (safe < 1024 * 1024 * 1024) return `${(safe / (1024 * 1024)).toFixed(1)} MB`;
  return `${(safe / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function sweepLocalStorageSwr(clearAllSwr = false): number {
  if (typeof localStorage === 'undefined') return 0;
  let deleted = 0;
  const now = Date.now();
  const entries: Array<{ key: string; bytes: number; expiresAt: number }> = [];

  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(SWR_PREFIX)) continue;
      if (clearAllSwr) {
        localStorage.removeItem(k);
        deleted++;
        i--;
        continue;
      }
      const raw = localStorage.getItem(k);
      if (!raw) continue;
      try {
        const parsed = JSON.parse(raw);
        const exp = Number(parsed?.expiresAt || 0);
        if (!exp || now > exp || exp - now > CLIENT_CACHE_MAX_AGE_MS * 2) {
          localStorage.removeItem(k);
          deleted++;
          i--;
          continue;
        }
        entries.push({ key: k, bytes: raw.length * 2, expiresAt: exp });
      } catch {
        localStorage.removeItem(k);
        deleted++;
        i--;
      }
    }

    if (!clearAllSwr) {
      let totalBytes = entries.reduce((sum, e) => sum + e.bytes, 0);
      if (totalBytes > CLIENT_LS_SWR_BUDGET_BYTES) {
        entries.sort((a, b) => a.expiresAt - b.expiresAt);
        const targetBytes = Math.floor(CLIENT_LS_SWR_BUDGET_BYTES * 0.75);
        for (const e of entries) {
          if (totalBytes <= targetBytes) break;
          localStorage.removeItem(e.key);
          totalBytes -= e.bytes;
          deleted++;
        }
      }
    }
  } catch {}

  return deleted;
}

function openDbIfExists(dbName: string): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      let createdNew = false;
      const req = indexedDB.open(dbName);
      req.onupgradeneeded = () => {
        createdNew = true;
        try {
          req.transaction?.abort();
        } catch {}
      };
      req.onsuccess = () => {
        if (createdNew) {
          try {
            req.result.close();
            indexedDB.deleteDatabase(dbName);
          } catch {}
          resolve(null);
          return;
        }
        resolve(req.result);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function measureIdbStoreBytes(dbName: string, storeName: string): Promise<number> {
  const db = await openDbIfExists(dbName);
  if (!db) return 0;
  return new Promise((resolve) => {
    let total = 0;
    const finish = () => {
      try { db.close(); } catch {}
      resolve(total);
    };
    try {
      if (!db.objectStoreNames.contains(storeName)) {
        finish();
        return;
      }
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return;
        total += estimateValueBytes(cursor.value);
        cursor.continue();
      };
      tx.oncomplete = finish;
      tx.onerror = finish;
      tx.onabort = finish;
    } catch {
      finish();
    }
  });
}

async function sweepCatalogIdb(overBudget: boolean, clearAll = false): Promise<number> {
  const db = await openDbIfExists(CATALOG_IDB_NAME);
  if (!db) return 0;
  return new Promise((resolve) => {
    const finish = (count: number) => {
      try { db.close(); } catch {}
      resolve(count);
    };
    try {
      if (!db.objectStoreNames.contains(CATALOG_IDB_STORE)) {
        finish(0);
        return;
      }
      const tx = db.transaction(CATALOG_IDB_STORE, 'readwrite');
      const store = tx.objectStore(CATALOG_IDB_STORE);
      let deleted = 0;

      if (clearAll) {
        const countReq = store.count();
        countReq.onsuccess = () => {
          deleted = Number(countReq.result || 0);
          store.clear();
        };
      } else {
        const req = store.getAll();
        req.onsuccess = () => {
          const now = Date.now();
          const rows: any[] = Array.isArray(req.result) ? req.result : [];
          const active: Array<{ key: string; updatedAt: number; bytes: number }> = [];

          for (const rec of rows) {
            const key = rec?.key;
            if (!key) continue;
            const staleUntil = Number(rec?.staleUntil || 0);
            const updatedAt = Number(rec?.updatedAt || 0);
            const isExpired = !staleUntil || now > staleUntil;
            const tooOld = updatedAt > 0 && now - updatedAt > CLIENT_CACHE_MAX_AGE_MS;

            if (isExpired || tooOld) {
              store.delete(key);
              deleted++;
            } else {
              active.push({
                key,
                updatedAt: updatedAt || now,
                bytes: estimateJsonSizeBytes(rec),
              });
            }
          }

          const maxEntries = overBudget ? 180 : 420;
          const maxCatalogBytes = overBudget ? 5 * 1024 * 1024 : 12 * 1024 * 1024;
          let totalBytes = active.reduce((s, a) => s + a.bytes, 0);

          if (active.length > maxEntries || totalBytes > maxCatalogBytes) {
            active.sort((a, b) => a.updatedAt - b.updatedAt);
            for (let i = 0; i < active.length; i++) {
              const remaining = active.length - i;
              if (remaining <= maxEntries && totalBytes <= maxCatalogBytes) break;
              store.delete(active[i].key);
              totalBytes -= active[i].bytes;
              deleted++;
            }
          }
        };
      }

      tx.oncomplete = () => finish(deleted);
      tx.onerror = () => finish(0);
      tx.onabort = () => finish(0);
    } catch {
      finish(0);
    }
  });
}

/** Sweeps abandoned, completed, failed, or stale partial download chunks in anime_mod_dl_parts_v1. */
async function sweepPartialDownloadPartsIdb(
  activePartialIds: Set<string>,
  aggressive = false,
): Promise<number> {
  const db = await openDbIfExists(PARTS_IDB_NAME);
  if (!db) return 0;
  return new Promise((resolve) => {
    const finish = (count: number) => {
      try { db.close(); } catch {}
      resolve(count);
    };
    try {
      const hasMeta = db.objectStoreNames.contains(PARTS_META_STORE);
      const hasParts = db.objectStoreNames.contains(PARTS_STORE);
      if (!hasMeta && !hasParts) {
        finish(0);
        return;
      }
      const stores: string[] = [];
      if (hasMeta) stores.push(PARTS_META_STORE);
      if (hasParts) stores.push(PARTS_STORE);
      const tx = db.transaction(stores, 'readwrite');
      const now = Date.now();
      const staleItemIds = new Set<string>();
      let deleted = 0;

      const pruneParts = () => {
        if (!hasParts) return;
        const pCursorReq = tx.objectStore(PARTS_STORE).openCursor();
        pCursorReq.onsuccess = () => {
          const cursor = pCursorReq.result;
          if (!cursor) return;
          const k = String(cursor.key || '');
          const sepIdx = k.indexOf('::p_');
          const itemId = sepIdx > 0 ? k.slice(0, sepIdx) : k;
          const isOrphan = !itemId || !activePartialIds.has(itemId) || staleItemIds.has(itemId);
          if (isOrphan) {
            cursor.delete();
            deleted++;
          }
          cursor.continue();
        };
      };

      if (hasMeta) {
        const metaReq = tx.objectStore(PARTS_META_STORE).openCursor();
        metaReq.onsuccess = () => {
          const cursor = metaReq.result;
          if (!cursor) {
            pruneParts();
            return;
          }
          const itemId = String(cursor.key || '');
          const val = cursor.value as any;
          const updatedAt = Number(val?.updatedAt || 0);
          const isInactive = !activePartialIds.has(itemId);
          const isTooOld = !aggressive && updatedAt > 0 && now - updatedAt > PARTIAL_CHUNK_MAX_AGE_MS;
          if (isInactive || isTooOld) {
            staleItemIds.add(itemId);
            cursor.delete();
            deleted++;
          }
          cursor.continue();
        };
      } else {
        pruneParts();
      }

      tx.oncomplete = () => finish(deleted);
      tx.onerror = () => finish(0);
      tx.onabort = () => finish(0);
    } catch {
      finish(0);
    }
  });
}

async function sweepOrphanedChaptersIdb(
  protectedIds: Set<string>,
  overBudget: boolean,
): Promise<number> {
  const db = await openDbIfExists(CHAPTER_IDB_NAME);
  if (!db) return 0;
  return new Promise((resolve) => {
    const finish = (count: number) => {
      try { db.close(); } catch {}
      resolve(count);
    };
    try {
      if (!db.objectStoreNames.contains(CHAPTER_IDB_STORE)) {
        finish(0);
        return;
      }
      const tx = db.transaction(CHAPTER_IDB_STORE, 'readwrite');
      const store = tx.objectStore(CHAPTER_IDB_STORE);
      const cursorReq = store.openCursor();
      const now = Date.now();
      let deleted = 0;

      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (!cursor) return;
        const key = String(cursor.key || '');
        const val = cursor.value as any;
        const isProtected = protectedIds.has(key);
        const hasPages = val && Array.isArray(val.pages) && val.pages.length > 0;
        const savedAt = Number(val?.savedAt || 0);
        const isStaleOrphan = !isProtected && (!savedAt || now - savedAt > CLIENT_CACHE_MAX_AGE_MS || overBudget);

        if (!hasPages || isStaleOrphan) {
          cursor.delete();
          deleted++;
        }
        cursor.continue();
      };

      tx.oncomplete = () => finish(deleted);
      tx.onerror = () => finish(0);
      tx.onabort = () => finish(0);
    } catch {
      finish(0);
    }
  });
}

async function sweepOrphanedVideosIdb(protectedIds: Set<string>): Promise<number> {
  const db = await openDbIfExists(VIDEO_IDB_NAME);
  if (!db) return 0;
  return new Promise((resolve) => {
    const finish = (count: number) => {
      try { db.close(); } catch {}
      resolve(count);
    };
    try {
      if (!db.objectStoreNames.contains(VIDEO_IDB_STORE)) {
        finish(0);
        return;
      }
      const tx = db.transaction(VIDEO_IDB_STORE, 'readwrite');
      const store = tx.objectStore(VIDEO_IDB_STORE);
      const req = store.getAllKeys();
      let deleted = 0;

      req.onsuccess = () => {
        const keys = Array.isArray(req.result) ? req.result : [];
        for (const k of keys) {
          const keyStr = String(k || '');
          if (keyStr && !protectedIds.has(keyStr)) {
            store.delete(k);
            deleted++;
          }
        }
      };

      tx.oncomplete = () => finish(deleted);
      tx.onerror = () => finish(0);
      tx.onabort = () => finish(0);
    } catch {
      finish(0);
    }
  });
}

async function sweepCacheStorage(clearAll = false): Promise<number> {
  if (typeof window === 'undefined' || !('caches' in window)) return 0;
  let deleted = 0;
  try {
    const names = await caches.keys();
    for (const name of names) {
      if (clearAll || /runtime|image|api|temp|media|poster|manga/i.test(name)) {
        const ok = await caches.delete(name);
        if (ok) deleted++;
      }
    }
  } catch {}
  return deleted;
}

function readNativeStorageStats(): { tempPartsBytes: number; cacheDirBytes: number } {
  try {
    const bridge = getNativeBridge();
    if (bridge && typeof bridge.getNativeStorageBreakdown === 'function') {
      const raw = bridge.getNativeStorageBreakdown();
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return {
        tempPartsBytes: Math.max(0, Number(parsed?.tempPartsBytes || 0) || 0),
        cacheDirBytes: Math.max(0, Number(parsed?.cacheDirBytes || 0) || 0),
      };
    }
  } catch {}
  return { tempPartsBytes: 0, cacheDirBytes: 0 };
}

function triggerNativeTransientCleanup(clearCacheDir: boolean): number {
  try {
    const bridge = getNativeBridge();
    if (!bridge) return 0;
    if (clearCacheDir && typeof bridge.clearNativeTransientStorage === 'function') {
      const raw = bridge.clearNativeTransientStorage();
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return Math.max(0, Number(parsed?.freedBytes || 0) || 0);
    }
    if (typeof bridge.sweepNativeOrphanParts === 'function') {
      const raw = bridge.sweepNativeOrphanParts();
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return Math.max(0, Number(parsed?.freedBytes || 0) || 0);
    }
  } catch {}
  return 0;
}

export async function getClientStorageBreakdown(): Promise<ClientStorageBreakdown> {
  if (typeof window === 'undefined') {
    return {
      totalBytes: 0,
      transientCacheBytes: 0,
      partialChunksBytes: 0,
      offlineMediaBytes: 0,
      localStorageBytes: 0,
      swrCacheBytes: 0,
      catalogIdbBytes: 0,
      cacheStorageBytes: 0,
      nativeTempPartsBytes: 0,
      nativeCacheDirBytes: 0,
      completedDownloadsCount: 0,
    };
  }

  let localStorageBytes = 0;
  let swrCacheBytes = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      const raw = localStorage.getItem(k) || '';
      const bytes = (k.length + raw.length) * 2;
      localStorageBytes += bytes;
      if (k.startsWith(SWR_PREFIX)) swrCacheBytes += bytes;
    }
  } catch {}

  const [catalogIdbBytes, partialIdbBytes, offlineChaptersBytes, offlineVideosBytes] = await Promise.all([
    measureIdbStoreBytes(CATALOG_IDB_NAME, CATALOG_IDB_STORE),
    measureIdbStoreBytes(PARTS_IDB_NAME, PARTS_STORE),
    measureIdbStoreBytes(CHAPTER_IDB_NAME, CHAPTER_IDB_STORE),
    measureIdbStoreBytes(VIDEO_IDB_NAME, VIDEO_IDB_STORE),
  ]);

  let estUsage = 0;
  try {
    if (navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      if (typeof est.usage === 'number') estUsage = est.usage;
    }
  } catch {}

  const knownIdb = catalogIdbBytes + partialIdbBytes + offlineChaptersBytes + offlineVideosBytes;
  const cacheStorageBytes = Math.max(0, estUsage - knownIdb - localStorageBytes);
  const native = readNativeStorageStats();

  const offlineMediaBytes = offlineChaptersBytes + offlineVideosBytes;
  const partialChunksBytes = partialIdbBytes + native.tempPartsBytes;
  const transientCacheBytes = swrCacheBytes + catalogIdbBytes + cacheStorageBytes + native.cacheDirBytes;
  const totalBytes = Math.max(
    estUsage + native.tempPartsBytes + native.cacheDirBytes,
    offlineMediaBytes + partialChunksBytes + transientCacheBytes + Math.max(0, localStorageBytes - swrCacheBytes),
  );

  const completedDownloadsCount = readDownloadQueueItems().filter((it) => it?.status === 'completed').length;

  return {
    totalBytes,
    transientCacheBytes,
    partialChunksBytes,
    offlineMediaBytes,
    localStorageBytes,
    swrCacheBytes,
    catalogIdbBytes,
    cacheStorageBytes,
    nativeTempPartsBytes: native.tempPartsBytes,
    nativeCacheDirBytes: native.cacheDirBytes,
    completedDownloadsCount,
  };
}

let inFlightSweep: Promise<StorageBudgetSweepResult> | null = null;
let idleScheduled = false;

export async function runClientStorageBudgetMaintenance(
  options?: { force?: boolean; aggressive?: boolean },
): Promise<StorageBudgetSweepResult> {
  if (typeof window === 'undefined') {
    return {
      ran: false,
      deletedLsKeys: 0,
      deletedCatalogRecords: 0,
      deletedOrphanedParts: 0,
      deletedOrphanedChapters: 0,
      deletedOrphanedVideos: 0,
      deletedCaches: 0,
      nativeFreedBytes: 0,
    };
  }

  if (inFlightSweep) return inFlightSweep;

  const now = Date.now();
  try {
    if (!options?.force && typeof localStorage !== 'undefined') {
      const last = Number(localStorage.getItem(CACHE_BUDGET_SWEEP_KEY) || 0);
      if (last > 0 && now - last < CACHE_BUDGET_SWEEP_COOLDOWN_MS) {
        return {
          ran: false,
          deletedLsKeys: 0,
          deletedCatalogRecords: 0,
          deletedOrphanedParts: 0,
          deletedOrphanedChapters: 0,
          deletedOrphanedVideos: 0,
          deletedCaches: 0,
          nativeFreedBytes: 0,
        };
      }
    }
  } catch {}

  inFlightSweep = (async (): Promise<StorageBudgetSweepResult> => {
    let estimatedBytesBefore: number | undefined;
    let estimatedBytesAfter: number | undefined;
    let overBudget = Boolean(options?.aggressive);

    try {
      if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
        const est = await navigator.storage.estimate();
        if (typeof est.usage === 'number') {
          estimatedBytesBefore = est.usage;
          if (est.usage > CLIENT_CACHE_BUDGET_BYTES) {
            overBudget = true;
          }
        }
      }
    } catch {}

    const aggressive = Boolean(options?.aggressive);
    const deletedLsKeys = sweepLocalStorageSwr(aggressive);
    const protectedOfflineIds = getProtectedOfflineDownloadIds();
    const activePartialIds = getActivePartialDownloadIds();

    const [
      deletedCatalogRecords,
      deletedOrphanedParts,
      deletedOrphanedChapters,
      deletedOrphanedVideos,
      deletedCaches,
    ] = await Promise.all([
      sweepCatalogIdb(overBudget, aggressive),
      sweepPartialDownloadPartsIdb(activePartialIds, aggressive),
      sweepOrphanedChaptersIdb(protectedOfflineIds, overBudget || aggressive),
      sweepOrphanedVideosIdb(protectedOfflineIds),
      aggressive ? sweepCacheStorage(true) : Promise.resolve(0),
    ]);

    const nativeFreedBytes = triggerNativeTransientCleanup(aggressive);

    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(CACHE_BUDGET_SWEEP_KEY, String(Date.now()));
      }
      if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
        const after = await navigator.storage.estimate();
        if (typeof after.usage === 'number') {
          estimatedBytesAfter = after.usage;
        }
      }
    } catch {}

    return {
      ran: true,
      deletedLsKeys,
      deletedCatalogRecords,
      deletedOrphanedParts,
      deletedOrphanedChapters,
      deletedOrphanedVideos,
      deletedCaches,
      nativeFreedBytes,
      estimatedBytesBefore,
      estimatedBytesAfter,
    };
  })().finally(() => {
    inFlightSweep = null;
  });

  return inFlightSweep;
}

/** One-tap safe cleanup for Settings UI. Never deletes accounts, lists, settings, or completed downloads. */
export async function cleanTransientStorageNow(): Promise<{
  freedBytes: number;
  before: ClientStorageBreakdown;
  after: ClientStorageBreakdown;
  sweep: StorageBudgetSweepResult;
}> {
  const before = await getClientStorageBreakdown();
  const sweep = await runClientStorageBudgetMaintenance({ force: true, aggressive: true });
  const after = await getClientStorageBreakdown();
  const freedBytes = Math.max(
    sweep.nativeFreedBytes,
    Math.max(0, before.totalBytes - after.totalBytes),
  );
  return { freedBytes, before, after, sweep };
}

export function scheduleIdleCacheBudgetMaintenance(): void {
  if (typeof window === 'undefined' || idleScheduled) return;
  idleScheduled = true;
  const run = () => {
    if (typeof (window as any).requestIdleCallback === 'function') {
      (window as any).requestIdleCallback(() => void runClientStorageBudgetMaintenance(), { timeout: 6000 });
    } else {
      void runClientStorageBudgetMaintenance();
    }
  };
  setTimeout(run, 4500);
}

