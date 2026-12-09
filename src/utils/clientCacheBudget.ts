// Client Storage Budget Manager (Browser Web & Android Capacitor APK)
// Enforces ~40MB soft budget for transient caches & 14-day TTL eviction without touching user accounts or completed downloads.

export const CLIENT_CACHE_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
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

export interface StorageBudgetSweepResult {
  ran: boolean;
  deletedLsKeys: number;
  deletedCatalogRecords: number;
  deletedOrphanedChapters: number;
  deletedOrphanedVideos: number;
  estimatedBytesBefore?: number;
  estimatedBytesAfter?: number;
}

function getProtectedDownloadIds(): Set<string> {
  const ids = new Set<string>();
  try {
    if (typeof localStorage === 'undefined') return ids;
    const raw = localStorage.getItem(DL_QUEUE_STORAGE_KEY);
    if (!raw) return ids;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (item && typeof item.id === 'string' && item.id) {
          ids.add(item.id);
        }
      }
    }
  } catch {}
  return ids;
}

function estimateJsonSizeBytes(val: unknown): number {
  try {
    return JSON.stringify(val).length * 2;
  } catch {
    return 1024;
  }
}

function sweepLocalStorageSwr(): number {
  if (typeof localStorage === 'undefined') return 0;
  let deleted = 0;
  const now = Date.now();
  const entries: Array<{ key: string; bytes: number; expiresAt: number }> = [];

  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(SWR_PREFIX)) continue;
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
        // Abort opening if database doesn't already exist so we never create empty orphan DBs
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

async function sweepCatalogIdb(overBudget: boolean): Promise<number> {
  const db = await openDbIfExists(CATALOG_IDB_NAME);
  if (!db) return 0;
  return new Promise((resolve) => {
    const finish = (count: number) => {
      try {
        db.close();
      } catch {}
      resolve(count);
    };
    try {
      if (!db.objectStoreNames.contains(CATALOG_IDB_STORE)) {
        finish(0);
        return;
      }
      const tx = db.transaction(CATALOG_IDB_STORE, 'readwrite');
      const store = tx.objectStore(CATALOG_IDB_STORE);
      const req = store.getAll();
      let deleted = 0;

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

        const maxEntries = overBudget ? 220 : 480;
        const maxCatalogBytes = overBudget ? 6 * 1024 * 1024 : 14 * 1024 * 1024;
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
      try {
        db.close();
      } catch {}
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
      try {
        db.close();
      } catch {}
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

let inFlightSweep: Promise<StorageBudgetSweepResult> | null = null;
let idleScheduled = false;

export async function runClientStorageBudgetMaintenance(
  options?: { force?: boolean },
): Promise<StorageBudgetSweepResult> {
  if (typeof window === 'undefined') {
    return {
      ran: false,
      deletedLsKeys: 0,
      deletedCatalogRecords: 0,
      deletedOrphanedChapters: 0,
      deletedOrphanedVideos: 0,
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
          deletedOrphanedChapters: 0,
          deletedOrphanedVideos: 0,
        };
      }
    }
  } catch {}

  inFlightSweep = (async (): Promise<StorageBudgetSweepResult> => {
    let estimatedBytesBefore: number | undefined;
    let estimatedBytesAfter: number | undefined;
    let overBudget = false;

    try {
      if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
        const est = await navigator.storage.estimate();
        if (typeof est.usage === 'number') {
          estimatedBytesBefore = est.usage;
          // Exclude user's intentional completed offline videos from soft transient budget trigger
          const protectedIds = getProtectedDownloadIds();
          if (est.usage > CLIENT_CACHE_BUDGET_BYTES && protectedIds.size === 0) {
            overBudget = true;
          } else if (est.usage > CLIENT_CACHE_BUDGET_BYTES * 2) {
            overBudget = true;
          }
        }
      }
    } catch {}

    const deletedLsKeys = sweepLocalStorageSwr();
    const protectedIds = getProtectedDownloadIds();
    const [deletedCatalogRecords, deletedOrphanedChapters, deletedOrphanedVideos] = await Promise.all([
      sweepCatalogIdb(overBudget),
      sweepOrphanedChaptersIdb(protectedIds, overBudget),
      sweepOrphanedVideosIdb(protectedIds),
    ]);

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
      deletedOrphanedChapters,
      deletedOrphanedVideos,
      estimatedBytesBefore,
      estimatedBytesAfter,
    };
  })().finally(() => {
    inFlightSweep = null;
  });

  return inFlightSweep;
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
