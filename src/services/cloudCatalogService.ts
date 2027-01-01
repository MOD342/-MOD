import { doc, getDoc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { handleFirestoreError, OperationType } from '../firebaseUtils';
import { cleanAnimeTitle, getUnifiedWorkTitle, isGarbageAnimeBadgeTitle } from '../utils/animeTitleCleaner';
import { isAnime4upVnxPlayerUrl, isDeadLegacyHostUrl } from '../utils/arabicSourcesEdge';
import { resolveApiUrl } from '../utils/apiUrl';
import { animeObjectMatchesTitleHintStrict, isStrictTitleIdentityMatch } from '../utils/serverCoordination';
import { resolveIdMapping, upsertIdMapping, upsertIdMappingsBatch } from './idMappingService';

const EPHEMERAL_CHAPTER_FRESH_MS = 10 * 60 * 1000;
const EPHEMERAL_CHAPTER_STALE_MS = 20 * 60 * 1000;

function isEphemeralChapterPages(chapterId: string, pages: ChapterPageEntry[]): boolean {
  const id = String(chapterId || '').trim();
  if (id && !id.includes('::')) {
    return true;
  }
  return pages.some((p) => {
    const u = `${p?.url || ''} ${p?.fallbackUrl || ''}`;
    return /mangadex\.network|\/data\/[0-9a-f]{16,}\/|\/data-saver\/[0-9a-f]{16,}\/|[?&](?:token|expires|Signature|X-Amz-Signature)=/i.test(u);
  });
}

function normalizeChapterPageEntries(pages: ChapterPageEntry[]): ChapterPageEntry[] {
  return pages
    .filter((p) => p && typeof p.url === 'string' && p.url.trim().length > 0)
    .map((p, idx) => {
      const rawUrl = String(p.url || '').trim();
      const rawFallback = typeof p.fallbackUrl === 'string' ? p.fallbackUrl.trim() : '';
      return {
        index: Number(p.index || idx + 1),
        url: rawUrl.startsWith('/api/') ? resolveApiUrl(rawUrl) : rawUrl,
        ...(rawFallback
          ? { fallbackUrl: rawFallback.startsWith('/api/') ? resolveApiUrl(rawFallback) : rawFallback }
          : {}),
      };
    });
}

function isCloudChapterDocFresh(chapterId: string, cloudDoc: any): boolean {
  if (!cloudDoc || !Array.isArray(cloudDoc.pages) || cloudDoc.pages.length === 0) return false;
  if (Number(cloudDoc.failReports || 0) > 0) return false;
  const now = Date.now();
  const normalized = normalizeChapterPageEntries(cloudDoc.pages);
  if (normalized.length === 0) return false;
  const ephemeral = isEphemeralChapterPages(chapterId, normalized);
  if (ephemeral) {
    const updatedMs = Number(
      typeof cloudDoc.updatedAt === 'number'
        ? cloudDoc.updatedAt
        : cloudDoc.updatedAt?.toMillis?.() || 0,
    );
    const freshUntil = Number(cloudDoc.freshUntil || 0);
    // Reject old 7d-cached MangaDex @Home documents or entries older than 12 minutes
    if (freshUntil > now + EPHEMERAL_CHAPTER_FRESH_MS * 3) {
      return updatedMs > 0 && now - updatedMs < EPHEMERAL_CHAPTER_FRESH_MS;
    }
    return freshUntil > now;
  }
  const freshUntil = Number(cloudDoc.freshUntil || 0);
  return freshUntil === 0 || freshUntil > now;
}

// ============================================================================
// Constants & Quotas
// ============================================================================
const IDB_NAME = 'otaku_device_catalog_db';
const IDB_STORE = 'entries';
const WRITE_BUDGET_KEY = 'otaku_cloud_write_budget_v1';
const QUOTA_BREAKER_KEY = 'otaku_cloud_quota_breaker_v1';
const PREF_SERVER_KEY = 'otaku_pref_server_host_v1';
const RECENT_LOCAL_KEY = 'otaku_recent_episodes_device_v4';

const MAX_DAILY_CLOUD_WRITES = 150;
const SEGMENT_CHUNK_SIZE = 350;

export type BundleKind = 'dashboard' | 'manga_hub' | 'movies' | 'top' | 'season' | 'schedule';

export interface CloudCatalogResult<T> {
  data: T;
  source: 'ram' | 'idb' | 'cloud' | 'live';
  isStale: boolean;
  fetchedAt: number;
}

async function safeParseJsonResponse(res: Response | null | undefined): Promise<any | null> {
  if (!res) return null;
  try {
    const text = await res.text();
    if (!text) return null;
    const trimmed = text.trim();
    if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return null;
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

export interface RecentEpisodesDeviceState {
  items: any[];
  hasNext: boolean;
  fetchedAt: number;
}

// ============================================================================
// Deterministic Canonical Keys & Safe Firestore Serialization
// ============================================================================

/**
 * Produces an ASCII-safe Firestore document ID strictly matching `^[a-zA-Z0-9_\-]+$` (<= 112 chars).
 */
export function toCanonicalKey(prefix: string, rawId: string | number): string {
  const cleanPrefix = String(prefix || 'item')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '')
    .slice(0, 18) || 'item';

  const normalized = String(rawId || 'unknown').trim().toLowerCase();

  // Dual 32-bit FNV-1a hash (64-bit hex = 16 chars)
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + (i << 1);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  const hashHex = h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');

  const slug = normalized
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_')
    .slice(0, 64);

  const key = slug ? `${cleanPrefix}_${slug}_${hashHex}` : `${cleanPrefix}_${hashHex}`;
  return key.slice(0, 120);
}

/**
 * Computes a fast deterministic 64-bit hex hash of any JSON-serializable object for deduplicating cloud writes.
 */
export function computeContentHash(val: unknown): string {
  let str = '';
  try {
    str = JSON.stringify(val) || '';
  } catch {
    str = String(val || '');
  }
  let h1 = 0x811c9dc5;
  let h2 = 0x846ca68b;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + ((i & 7) << 2);
    h2 = Math.imul(h2, 0x27d4eb2d) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

/**
 * Strips `undefined`, functions, `NaN`/`Infinity`, and prevents illegal nested arrays-inside-arrays for Firestore.
 */
export function sanitizeFirestoreData<T = any>(value: T, depth = 0): T {
  if (depth > 18) return null as any;
  if (value === null || value === undefined) return null as any;

  const t = typeof value;
  if (t === 'string' || t === 'boolean') return value;
  if (t === 'number') {
    return (Number.isFinite(value as number) ? value : null) as any;
  }
  if (t === 'function' || t === 'symbol' || t === 'bigint') {
    return (t === 'bigint' ? String(value) : null) as any;
  }

  if (Array.isArray(value)) {
    const out: any[] = [];
    for (let i = 0; i < value.length; i++) {
      const item = value[i];
      if (item === undefined || typeof item === 'function' || typeof item === 'symbol') continue;
      if (Array.isArray(item)) {
        // Wrap nested array to prevent Firestore "Nested arrays are not supported" error
        out.push({ items: sanitizeFirestoreData(item, depth + 1) });
      } else {
        out.push(sanitizeFirestoreData(item, depth + 1));
      }
    }
    return out as any;
  }

  if (value instanceof Date) {
    return value.toISOString() as any;
  }

  if (typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      if (!k || v === undefined || typeof v === 'function' || typeof v === 'symbol') continue;
      out[k] = sanitizeFirestoreData(v, depth + 1);
    }
    return out as T;
  }

  return null as any;
}

// ============================================================================
// Tier 1: Device Memory + IndexedDB Catalog Cache (No 350KB localStorage Cap)
// ============================================================================
interface LocalCatalogRecord<T = any> {
  key: string;
  data: T;
  freshUntil: number;
  staleUntil: number;
  contentHash: string;
  updatedAt: number;
}

const ramCatalog = new Map<string, LocalCatalogRecord>();
const inFlightRequests = new Map<string, Promise<any>>();

const EXTRACT_STREAM_CACHE_TTL_MS = 15 * 60 * 1000;
const extractStreamRamCache = new Map<string, { data: any; expiresAt: number }>();
const extractStreamInFlight = new Map<string, Promise<any>>();

export function isExtractableWatchUrlClient(rawUrl: string): boolean {
  const lower = String(rawUrl || '').trim().toLowerCase();
  if (!lower || isDeadLegacyHostUrl(lower)) return false;
  if (lower.includes('/api/anime/stream-proxy') || /\.(mp4|m3u8|webm)(\?|$)/i.test(lower)) {
    return false;
  }
  if (
    lower.includes('vk.com') ||
    lower.includes('vkvideo') ||
    lower.includes('dailymotion') ||
    lower.includes('ok.ru') ||
    lower.includes('videa.hu')
  ) {
    return false;
  }
  return (
    isAnime4upVnxPlayerUrl(lower) ||
    lower.includes('player-gateway') ||
    lower.includes('drive.google') ||
    lower.includes('drive.usercontent') ||
    lower.includes('docs.google.com/file') ||
    lower.includes('gdrive') ||
    lower.includes('4shared') ||
    lower.includes('megamax') ||
    lower.includes('share4max') ||
    lower.includes('sendvid') ||
    lower.includes('mp4upload') ||
    lower.includes('yourupload') ||
    lower.includes('vidmoly') ||
    lower.includes('mixdrop') ||
    lower.includes('vidoza') ||
    lower.includes('filemoon') ||
    lower.includes('filelions') ||
    lower.includes('vidhide') ||
    lower.includes('dood') ||
    lower.includes('d000d') ||
    lower.includes('d0o0d') ||
    lower.includes('ds2play') ||
    lower.includes('playmogo') ||
    lower.includes('voe.') ||
    lower.includes('lulustream') ||
    lower.includes('luluvid') ||
    lower.includes('morencius') ||
    lower.includes('earnvids') ||
    lower.includes('asnwish') ||
    lower.includes('streamwish') ||
    lower.includes('wishfast') ||
    lower.includes('embedwish') ||
    lower.includes('awish') ||
    lower.includes('swish') ||
    lower.includes('sfastwish') ||
    lower.includes('flaswish') ||
    lower.includes('obeywish') ||
    lower.includes('cdnwish') ||
    lower.includes('hgcloud') ||
    lower.includes('dhcplay') ||
    lower.includes('uqload') ||
    lower.includes('streamtape')
  );
}

function awaitPromiseWithOptionalSignal<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    return Promise.reject(new DOMException('Aborted', 'AbortError'));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (val) => {
        signal.removeEventListener('abort', onAbort);
        resolve(val);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      },
    );
  });
}

function ramGet<T>(key: string): LocalCatalogRecord<T> | null {
  const hit = ramCatalog.get(key);
  if (!hit) return null;
  if (Date.now() > hit.staleUntil) {
    ramCatalog.delete(key);
    return null;
  }
  // LRU bump
  ramCatalog.delete(key);
  ramCatalog.set(key, hit);
  return hit;
}

function ramSet<T>(record: LocalCatalogRecord<T>): void {
  if (ramCatalog.has(record.key)) {
    ramCatalog.delete(record.key);
  } else if (ramCatalog.size >= 250) {
    const oldest = ramCatalog.keys().next().value;
    if (oldest) ramCatalog.delete(oldest);
  }
  ramCatalog.set(record.key, record);
}

let idbInstancePromise: Promise<IDBDatabase | null> | null = null;

function openCatalogDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (idbInstancePromise) return idbInstancePromise;
  idbInstancePromise = new Promise((resolve) => {
    let settled = false;
    const finish = (dbVal: IDBDatabase | null) => {
      if (settled) return;
      settled = true;
      resolve(dbVal);
    };
    const timer = setTimeout(() => {
      idbInstancePromise = null;
      finish(null);
    }, 1200);
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const database = req.result;
        if (!database.objectStoreNames.contains(IDB_STORE)) {
          database.createObjectStore(IDB_STORE, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => {
        clearTimeout(timer);
        finish(req.result);
      };
      req.onerror = () => {
        clearTimeout(timer);
        idbInstancePromise = null;
        finish(null);
      };
      req.onblocked = () => {
        clearTimeout(timer);
        idbInstancePromise = null;
        finish(null);
      };
    } catch {
      clearTimeout(timer);
      idbInstancePromise = null;
      finish(null);
    }
  });
  return idbInstancePromise;
}

async function idbGet<T>(key: string): Promise<LocalCatalogRecord<T> | null> {
  const database = await openCatalogDb();
  if (!database) return null;
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => {
        const res = req.result as LocalCatalogRecord<T> | undefined;
        if (!res || typeof res.staleUntil !== 'number') {
          resolve(null);
          return;
        }
        if (Date.now() > res.staleUntil) {
          void idbDelete(key);
          resolve(null);
          return;
        }
        ramSet(res);
        resolve(res);
      };
      req.onerror = () => resolve(null);
      tx.onabort = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet<T>(record: LocalCatalogRecord<T>): Promise<void> {
  ramSet(record);
  const database = await openCatalogDb();
  if (!database) return;
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbDelete(key: string): Promise<void> {
  ramCatalog.delete(key);
  const database = await openCatalogDb();
  if (!database) return;
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

const MAX_IDB_ENTRIES = 600;
let devicePruneScheduled = false;

export async function pruneExpiredDeviceCatalog(): Promise<number> {
  const database = await openCatalogDb();
  if (!database) return 0;

  return new Promise((resolve) => {
    try {
      const now = Date.now();
      const tx = database.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const req = store.getAll();
      let deletedCount = 0;

      req.onsuccess = () => {
        const all: LocalCatalogRecord[] = Array.isArray(req.result) ? req.result : [];
        const valid: LocalCatalogRecord[] = [];

        for (const rec of all) {
          if (!rec || !rec.key || typeof rec.staleUntil !== 'number' || now > rec.staleUntil) {
            if (rec?.key) {
              store.delete(rec.key);
              ramCatalog.delete(rec.key);
              deletedCount++;
            }
          } else {
            valid.push(rec);
          }
        }

        if (valid.length > MAX_IDB_ENTRIES) {
          valid.sort((a, b) => Number(a.updatedAt || 0) - Number(b.updatedAt || 0));
          const excess = valid.length - MAX_IDB_ENTRIES;
          for (let i = 0; i < excess; i++) {
            const victim = valid[i];
            if (victim?.key) {
              store.delete(victim.key);
              ramCatalog.delete(victim.key);
              deletedCount++;
            }
          }
        }
      };

      tx.oncomplete = () => resolve(deletedCount);
      tx.onerror = () => resolve(0);
      tx.onabort = () => resolve(0);
    } catch {
      resolve(0);
    }
  });
}

if (typeof window !== 'undefined' && !devicePruneScheduled) {
  devicePruneScheduled = true;
  setTimeout(() => {
    if (typeof (window as any).requestIdleCallback === 'function') {
      (window as any).requestIdleCallback(() => void pruneExpiredDeviceCatalog(), { timeout: 5000 });
    } else {
      void pruneExpiredDeviceCatalog();
    }
  }, 8500);
}

// ============================================================================
// Write Budget, Verified Auth & Quota Protection
// ============================================================================

function getTodayDateStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function isQuotaTripped(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const raw = localStorage.getItem(QUOTA_BREAKER_KEY);
    if (!raw) return false;
    const until = Number(raw);
    if (Number.isFinite(until) && Date.now() < until) return true;
    localStorage.removeItem(QUOTA_BREAKER_KEY);
  } catch {}
  return false;
}

function tripQuotaBreaker(hours = 4): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(QUOTA_BREAKER_KEY, String(Date.now() + hours * 3600 * 1000));
  } catch {}
}

function canSpendWriteBudget(): boolean {
  if (isQuotaTripped()) return false;
  try {
    if (typeof localStorage === 'undefined') return true;
    const today = getTodayDateStr();
    const raw = localStorage.getItem(WRITE_BUDGET_KEY);
    if (!raw) return true;
    const parsed = JSON.parse(raw) as { date?: string; count?: number };
    if (parsed?.date !== today) return true;
    return Number(parsed.count || 0) < MAX_DAILY_CLOUD_WRITES;
  } catch {
    return true;
  }
}

function consumeWriteBudget(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const today = getTodayDateStr();
    const raw = localStorage.getItem(WRITE_BUDGET_KEY);
    let count = 0;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.date === today) count = Number(parsed.count || 0);
    }
    localStorage.setItem(WRITE_BUDGET_KEY, JSON.stringify({ date: today, count: count + 1 }));
  } catch {}
}

function canAttemptCloudWrite(): boolean {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return false;
  return canSpendWriteBudget();
}

function isQuotaOrOfflineError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '').toLowerCase();
  return (
    msg.includes('quota') ||
    msg.includes('resource-exhausted') ||
    msg.includes('offline') ||
    msg.includes('unavailable')
  );
}

function reportCloudErrorSilently(err: unknown, op: OperationType, path: string): void {
  if (isQuotaOrOfflineError(err)) {
    const msg = String((err as any)?.message || err || '').toLowerCase();
    if (msg.includes('quota') || msg.includes('resource-exhausted')) {
      tripQuotaBreaker(6);
    }
    return;
  }
  try {
    handleFirestoreError(err, op, path);
  } catch {
    // Graceful fallback: never crash app UX on background catalog sync errors
  }
}

async function safeCloudGet(collectionName: string, docId: string): Promise<any | null> {
  if (isQuotaTripped()) return null;
  if (!/^[a-zA-Z0-9_\-]+$/.test(docId) || docId.length > 128) return null;
  const path = `${collectionName}/${docId}`;
  try {
    const snap = await getDoc(doc(db, collectionName, docId));
    if (!snap.exists()) return null;
    return snap.data();
  } catch (err) {
    reportCloudErrorSilently(err, OperationType.GET, path);
    return null;
  }
}

async function safeCloudGetFast(
  collectionName: string,
  docId: string,
  timeoutMs = 800,
): Promise<any | null> {
  if (isQuotaTripped()) return null;
  if (!/^[a-zA-Z0-9_\-]+$/.test(docId) || docId.length > 128) return null;
  try {
    return await Promise.race([
      safeCloudGet(collectionName, docId),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs)),
    ]);
  } catch {
    return null;
  }
}

async function safeCloudGetSegment(animeKey: string, segId: string): Promise<any | null> {
  if (isQuotaTripped()) return null;
  const path = `catalog_anime/${animeKey}/segments/${segId}`;
  try {
    const snap = await getDoc(doc(db, 'catalog_anime', animeKey, 'segments', segId));
    if (!snap.exists()) return null;
    return snap.data();
  } catch (err) {
    reportCloudErrorSilently(err, OperationType.GET, path);
    return null;
  }
}

async function safeCloudGetSegmentFast(
  animeKey: string,
  segId: string,
  timeoutMs = 900,
): Promise<any | null> {
  try {
    return await Promise.race([
      safeCloudGetSegment(animeKey, segId),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs)),
    ]);
  } catch {
    return null;
  }
}

async function safeCloudSet(collectionName: string, docId: string, payload: Record<string, any>): Promise<boolean> {
  if (!canAttemptCloudWrite()) return false;
  const uid = auth.currentUser?.uid;
  if (!uid) return false;
  const path = `${collectionName}/${docId}`;
  try {
    consumeWriteBudget();
    await setDoc(doc(db, collectionName, docId), {
      ...payload,
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
    return true;
  } catch (err) {
    reportCloudErrorSilently(err, OperationType.WRITE, path);
    return false;
  }
}

async function safeCloudReportFail(collectionName: string, docId: string, currentFailReports: number): Promise<void> {
  if (!canAttemptCloudWrite()) return;
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const nextCount = Math.min(50, Math.max(1, (Number(currentFailReports) || 0) + 1));
  const path = `${collectionName}/${docId}`;
  try {
    consumeWriteBudget();
    await updateDoc(doc(db, collectionName, docId), {
      failReports: nextCount,
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
  } catch (err) {
    reportCloudErrorSilently(err, OperationType.UPDATE, path);
  }
}

// ============================================================================
// Status Helpers (Ongoing vs Completed Adaptive TTLs)
// ============================================================================
function detectIsOngoing(status?: string): boolean {
  const s = String(status || '').toLowerCase();
  if (!s) return true; // Err on shorter TTL when unknown
  return (
    s.includes('يعرض') ||
    s.includes('مستمر') ||
    s.includes('airing') ||
    s.includes('ongoing') ||
    s.includes('releasing') ||
    s.includes('hiatus') ||
    s.includes('upcoming') ||
    s.includes('قادم') ||
    s.includes('لم يُعرض')
  );
}

// ============================================================================
// Domain 1: Public Aggregated Bundles (`catalog_bundles`)
// ============================================================================
export interface GetBundleOptions<T> {
  bundleId: string;
  kind: BundleKind;
  fetchLive: () => Promise<T | null>;
  countItems: (data: T) => number;
  freshTtlMs: number;
  staleTtlMs: number;
  forceRefresh?: boolean;
  onData?: (data: T, source: 'ram' | 'idb' | 'cloud' | 'live') => void;
}

export function peekBundleRam<T>(kind: BundleKind, bundleId: string): T | null {
  const docId = toCanonicalKey(kind, bundleId);
  const localKey = `bundle:${docId}`;
  const hit = ramGet<T>(localKey);
  return hit ? hit.data : null;
}

export async function getBundleWithCloud<T>(opts: GetBundleOptions<T>): Promise<T | null> {
  const docId = toCanonicalKey(opts.kind, opts.bundleId);
  const localKey = `bundle:${docId}`;
  const force = opts.forceRefresh === true;

  // 1. Check Tier 1 (RAM -> IDB) unless forceRefresh
  if (!force) {
    const ramHit = ramGet<T>(localKey);
    if (ramHit && opts.countItems(ramHit.data) > 0) {
      opts.onData?.(ramHit.data, 'ram');
      if (Date.now() < ramHit.freshUntil) {
        return ramHit.data;
      }
      // Stale hit: serve immediately and revalidate in background
      void revalidateBundleInBackground(opts, docId, localKey, ramHit.data);
      return ramHit.data;
    }

    const idbHit = await idbGet<T>(localKey);
    if (idbHit && opts.countItems(idbHit.data) > 0) {
      opts.onData?.(idbHit.data, 'idb');
      if (Date.now() < idbHit.freshUntil) {
        return idbHit.data;
      }
      void revalidateBundleInBackground(opts, docId, localKey, idbHit.data);
      return idbHit.data;
    }
  }

  // Coalesce identical in-flight bundle fetches
  const flightKey = `${localKey}${force ? '::force' : ''}`;
  const existingFlight = inFlightRequests.get(flightKey);
  if (existingFlight) {
    const res = await existingFlight;
    if (res && opts.countItems(res) > 0) opts.onData?.(res, 'cloud');
    return res;
  }

  const run = (async (): Promise<T | null> => {
    // 2 & 3. Race Tier 2 (Shared Cloud Firestore) and Tier 3 (Live Server Fetch) IN PARALLEL
    // so slow Firestore never delays live API and fast Firestore renders immediately!
    if (force) {
      return await fetchLiveAndSyncBundle(opts, docId, localKey, null);
    }

    let resolvedFromLive = false;
    const cloudPromise = safeCloudGet('catalog_bundles', docId).catch(() => null);
    const livePromise = (async () => {
      const data = await fetchLiveAndSyncBundle(opts, docId, localKey, null, cloudPromise);
      if (data) resolvedFromLive = true;
      return data;
    })();

    const isUsableCloudDoc = (cd: any): boolean => {
      if (!cd || !cd.payload || Number(cd.itemCount) <= 0) return false;
      if (Number(cd.failReports || 0) > 0) return false;
      const staleUntil = Number(cd.staleUntil || 0);
      if (staleUntil > 0 && Date.now() > staleUntil) return false;
      return true;
    };

    const extractCloudPayload = (cd: any): T =>
      (
        '__wrappedList' in cd.payload && Array.isArray(cd.payload.items)
          ? cd.payload.items
          : cd.payload
      ) as T;

    const winner = await Promise.race([
      cloudPromise.then((doc) => ({ kind: 'cloud' as const, doc })),
      livePromise.then((data) => ({ kind: 'live' as const, data })),
    ]);

    if (winner.kind === 'live') {
      if (winner.data) return winner.data;
      const cloudDoc = await cloudPromise;
      if (isUsableCloudDoc(cloudDoc)) {
        const cloudData = extractCloudPayload(cloudDoc);
        if (opts.countItems(cloudData) > 0) {
          opts.onData?.(cloudData, 'cloud');
          return cloudData;
        }
      }
      return null;
    }

    const cloudDoc = winner.doc;
    if (isUsableCloudDoc(cloudDoc)) {
      const cloudData = extractCloudPayload(cloudDoc);

      if (opts.countItems(cloudData) > 0) {
        const now = Date.now();
        const freshUntil = Number(cloudDoc.freshUntil) || now + opts.freshTtlMs;
        const staleUntil = Number(cloudDoc.staleUntil) || now + opts.staleTtlMs;
        if (!resolvedFromLive) {
          await idbSet({
            key: localKey,
            data: cloudData,
            freshUntil,
            staleUntil,
            contentHash: String(cloudDoc.contentHash || ''),
            updatedAt: now,
          });
          opts.onData?.(cloudData, 'cloud');
          if (now >= freshUntil) {
            void livePromise.catch(() => {});
          }
        }
        return cloudData;
      }
    }

    return await livePromise;
  })();

  inFlightRequests.set(flightKey, run);
  try {
    return await run;
  } finally {
    inFlightRequests.delete(flightKey);
  }
}

async function revalidateBundleInBackground<T>(
  opts: GetBundleOptions<T>,
  docId: string,
  localKey: string,
  _cached: T,
): Promise<void> {
  const flightKey = `bg:${localKey}`;
  if (inFlightRequests.has(flightKey)) return;
  const p = (async () => {
    const cloudDoc = await safeCloudGet('catalog_bundles', docId);
    const now = Date.now();
    if (
      cloudDoc &&
      cloudDoc.payload &&
      Number(cloudDoc.itemCount) > 0 &&
      now < Number(cloudDoc.freshUntil || 0) &&
      Number(cloudDoc.failReports || 0) === 0
    ) {
      const cloudData = (
        '__wrappedList' in cloudDoc.payload && Array.isArray(cloudDoc.payload.items)
          ? cloudDoc.payload.items
          : cloudDoc.payload
      ) as T;
      if (opts.countItems(cloudData) > 0) {
        await idbSet({
          key: localKey,
          data: cloudData,
          freshUntil: Number(cloudDoc.freshUntil),
          staleUntil: Number(cloudDoc.staleUntil),
          contentHash: String(cloudDoc.contentHash || ''),
          updatedAt: now,
        });
        opts.onData?.(cloudData, 'cloud');
        return;
      }
    }
    await fetchLiveAndSyncBundle(opts, docId, localKey, cloudDoc);
  })();
  inFlightRequests.set(flightKey, p);
  try {
    await p;
  } finally {
    inFlightRequests.delete(flightKey);
  }
}

async function fetchLiveAndSyncBundle<T>(
  opts: GetBundleOptions<T>,
  docId: string,
  localKey: string,
  existingCloudDoc: any | null,
  pendingCloudPromise?: Promise<any | null>,
): Promise<T | null> {
  try {
    const liveData = await opts.fetchLive();
    if (!liveData) return null;
    const itemCount = opts.countItems(liveData);
    if (itemCount <= 0) return null;

    const now = Date.now();
    const sanitizedRaw = sanitizeFirestoreData(liveData);
    const payloadMap = Array.isArray(sanitizedRaw)
      ? { __wrappedList: true, items: sanitizedRaw.slice(0, 2000) }
      : (sanitizedRaw as Record<string, any>);

    const hash = computeContentHash(payloadMap);
    const freshUntil = now + opts.freshTtlMs;
    const staleUntil = now + opts.staleTtlMs;

    await idbSet({
      key: localKey,
      data: liveData,
      freshUntil,
      staleUntil,
      contentHash: hash,
      updatedAt: now,
    });
    opts.onData?.(liveData, 'live');

    // Sync to shared cloud in background (resolve pending read if raced so we never write duplicates)
    void (async () => {
      try {
        const resolvedCloudDoc =
          existingCloudDoc ?? (pendingCloudPromise ? await pendingCloudPromise.catch(() => null) : null);
        const prevHash = resolvedCloudDoc?.contentHash;
        const prevFreshUntil = Number(resolvedCloudDoc?.freshUntil || 0);
        const prevFail = Number(resolvedCloudDoc?.failReports || 0);
        const shouldWriteCloud =
          !resolvedCloudDoc ||
          (canAttemptCloudWrite() &&
            (prevFail >= 1 || now >= prevFreshUntil) &&
            (hash !== prevHash || prevFail >= 1));

        if (shouldWriteCloud && itemCount <= 2000) {
          const estSize = JSON.stringify(payloadMap).length;
          if (estSize < 850_000) {
            void safeCloudSet('catalog_bundles', docId, {
              bundleId: docId,
              kind: opts.kind,
              payload: payloadMap,
              itemCount,
              contentHash: hash,
              freshUntil,
              staleUntil,
              failReports: 0,
            });
          }
        }
      } catch {}
    })();

    return liveData;
  } catch {
    return null;
  }
}

// ============================================================================
// Domain 2: Unified Anime Details + Episodes Segmentation (`catalog_anime`)
// ============================================================================
const ANIME_CATALOG_SCHEMA_VERSION = 13;
const ANIME_LOCAL_KEY_PREFIX = 'anime_v14:';
const SLUG_HINTS_STORAGE_KEY = 'otaku_anime_slug_hints_v2';
const RECENT_TITLES_IDX_KEY = 'otaku_recent_titles_idx_v2';
const animeSlugHintsMap = new Map<
  string,
  { okanimeSlug?: string; title?: string; recentTitle?: string; anilistId?: number | string; fromRecent?: boolean }
>();
const recentTitlesByIdMap = new Map<string, string>();
let recentTitlesIdxLoaded = false;

function ensureRecentTitlesIdxLoaded(): void {
  if (recentTitlesIdxLoaded) return;
  recentTitlesIdxLoaded = true;
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(RECENT_TITLES_IDX_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          for (const [k, v] of Object.entries(parsed)) {
            if (typeof v === 'string' && v.trim()) recentTitlesByIdMap.set(k, v.trim());
          }
        }
      }
    }
  } catch {}
}

export interface WorkPreviewInfo {
  _id: string;
  kind?: 'anime' | 'manga';
  title?: string;
  posterUrl?: string;
  bannerUrl?: string;
  rating?: number | string;
  type?: string;
  releaseYear?: number | string;
  originLabel?: string;
  status?: string;
  genres?: string[];
  chaptersCount?: number;
  episodesCount?: number;
  __isPreview: true;
}

const workPreviewsMap = new Map<string, WorkPreviewInfo>();

export function rememberWorkPreview(
  id: string | number,
  preview: Partial<WorkPreviewInfo>,
): void {
  const key = String(id || '').trim();
  if (!key || key === 'unknown' || key === 'random' || key === 'undefined' || key === 'null') return;
  const prev = workPreviewsMap.get(key);
  const title = String(preview.title || prev?.title || '').trim();
  if (!title && !preview.posterUrl && !prev?.posterUrl) return;
  if (workPreviewsMap.size >= 300 && !prev) {
    const oldest = workPreviewsMap.keys().next().value;
    if (oldest) workPreviewsMap.delete(oldest);
  }
  workPreviewsMap.set(key, {
    _id: key,
    kind: preview.kind || prev?.kind,
    title: title || prev?.title,
    posterUrl: (preview.posterUrl && /^https?:|^data:/i.test(preview.posterUrl) ? preview.posterUrl : prev?.posterUrl),
    bannerUrl: (preview.bannerUrl && /^https?:|^data:/i.test(preview.bannerUrl) ? preview.bannerUrl : prev?.bannerUrl),
    rating: preview.rating ?? prev?.rating,
    type: preview.type || prev?.type,
    releaseYear: preview.releaseYear || prev?.releaseYear,
    originLabel: preview.originLabel || prev?.originLabel,
    status: preview.status || prev?.status,
    genres: Array.isArray(preview.genres) && preview.genres.length > 0 ? preview.genres : prev?.genres,
    chaptersCount: preview.chaptersCount ?? prev?.chaptersCount,
    episodesCount: preview.episodesCount ?? prev?.episodesCount,
    __isPreview: true,
  });
}

export function getWorkPreview(id: string | number): WorkPreviewInfo | null {
  const key = String(id || '').trim();
  if (!key) return null;
  return workPreviewsMap.get(key) || null;
}

function indexRecentEpisodeItems(items: any[]): void {
  if (!Array.isArray(items) || items.length === 0) return;
  ensureRecentTitlesIdxLoaded();
  let changed = false;
  for (const ep of items) {
    if (!ep) continue;
    const rawAnimeObj = typeof ep.animeId === 'object' && ep.animeId !== null ? ep.animeId : null;
    const displayTitle = getUnifiedWorkTitle(rawAnimeObj || ep, '').trim();
    if (!displayTitle || displayTitle === 'Anime') continue;
    const previewPoster = String(rawAnimeObj?.posterUrl || ep?.posterUrl || ep?.imageUrl || '').trim();
    const rawKeys = [
      rawAnimeObj?._id,
      rawAnimeObj?.id,
      rawAnimeObj?.mal_id,
      ep?.mal_id,
      rawAnimeObj?.okanimeSlug,
      ep?.okanimeSlug,
      rawAnimeObj?.anilistId ? `al-${rawAnimeObj.anilistId}` : null,
      typeof ep?.animeId === 'string' ? ep.animeId : null,
    ];
    for (const rk of rawKeys) {
      const k = String(rk || '').trim();
      if (!k || k === 'unknown' || k === 'undefined' || k === 'null') continue;
      if (recentTitlesByIdMap.get(k) !== displayTitle) {
        recentTitlesByIdMap.set(k, displayTitle);
        changed = true;
      }
      rememberWorkPreview(k, {
        kind: 'anime',
        title: displayTitle,
        posterUrl: previewPoster,
        rating: ep?.rating ?? rawAnimeObj?.rating ?? undefined,
        type: ep?.type || rawAnimeObj?.type || 'TV',
        releaseYear: ep?.year || rawAnimeObj?.releaseYear || undefined,
        status: ep?.status || rawAnimeObj?.status || undefined,
      });
    }
  }
  if (changed) {
    try {
      if (typeof localStorage !== 'undefined') {
        const entries = Array.from(recentTitlesByIdMap.entries()).slice(-180);
        localStorage.setItem(RECENT_TITLES_IDX_KEY, JSON.stringify(Object.fromEntries(entries)));
      }
    } catch {}
  }
}

export function rememberAnimeSlugHint(
  id: string | number,
  hint: {
    okanimeSlug?: string;
    title?: string;
    anilistId?: number | string;
    fromRecent?: boolean;
    posterUrl?: string;
    rating?: number | string;
    type?: string;
    releaseYear?: number | string;
    status?: string;
  },
): void {
  const key = String(id || '').trim();
  if (!key || (!hint?.okanimeSlug && !hint?.title && !hint?.anilistId)) return;
  const prev = animeSlugHintsMap.get(key);
  const cleanHintTitle = hint.title?.trim();
  const prevConflictsWithNew =
    Boolean(cleanHintTitle && prev?.title && !isStrictTitleIdentityMatch(cleanHintTitle, [prev.title])) ||
    Boolean(hint.anilistId && prev?.anilistId && String(hint.anilistId) !== String(prev.anilistId));
  const merged = {
    okanimeSlug: hint.okanimeSlug?.trim() || (prevConflictsWithNew ? undefined : prev?.okanimeSlug),
    title: cleanHintTitle || (prevConflictsWithNew ? undefined : prev?.title),
    recentTitle: hint.fromRecent && cleanHintTitle ? cleanHintTitle : prevConflictsWithNew ? undefined : prev?.recentTitle,
    anilistId: hint.anilistId || (prevConflictsWithNew ? undefined : prev?.anilistId),
    fromRecent: Boolean(hint.fromRecent || (prevConflictsWithNew ? false : prev?.fromRecent)),
  };
  animeSlugHintsMap.set(key, merged);
  if (cleanHintTitle || hint.posterUrl) {
    rememberWorkPreview(key, {
      kind: 'anime',
      title: cleanHintTitle,
      posterUrl: hint.posterUrl,
      rating: hint.rating,
      type: hint.type,
      releaseYear: hint.releaseYear,
      status: hint.status,
    });
  }
  if (hint.fromRecent && cleanHintTitle) {
    ensureRecentTitlesIdxLoaded();
    recentTitlesByIdMap.set(key, cleanHintTitle);
    if (merged.okanimeSlug) recentTitlesByIdMap.set(merged.okanimeSlug, cleanHintTitle);
    try {
      if (typeof localStorage !== 'undefined') {
        const entries = Array.from(recentTitlesByIdMap.entries()).slice(-180);
        localStorage.setItem(RECENT_TITLES_IDX_KEY, JSON.stringify(Object.fromEntries(entries)));
      }
    } catch {}
  }
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(SLUG_HINTS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      const entries = Object.entries(parsed && typeof parsed === 'object' ? parsed : {}).slice(-59);
      const nextObj = Object.fromEntries([...entries, [key, merged]]);
      localStorage.setItem(SLUG_HINTS_STORAGE_KEY, JSON.stringify(nextObj));
    }
  } catch {}
  upsertIdMapping({
    id: key,
    mediaType: 'anime',
    anilistId: merged.anilistId,
    malId: /^\d+$/.test(key) ? Number(key) : undefined,
    title: merged.title,
    slugs: merged.okanimeSlug ? { okanime: merged.okanimeSlug } : undefined,
  });
}

export function getAnimeSlugHint(
  id: string | number,
): { okanimeSlug?: string; title?: string; recentTitle?: string; anilistId?: number | string; fromRecent?: boolean } | null {
  const key = String(id || '').trim();
  if (!key) return null;
  const mem = animeSlugHintsMap.get(key);
  if (mem) return mem;
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(SLUG_HINTS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && parsed[key]) {
        animeSlugHintsMap.set(key, parsed[key]);
        return parsed[key];
      }
    }
  } catch {}
  const mapped = resolveIdMapping({ id: key, mediaType: 'anime' });
  if (mapped) {
    // Reject mapping recovery if a pure numeric MAL key points to a different MAL ID
    if (/^\d+$/.test(key) && mapped.malId && String(mapped.malId) !== key) {
      return null;
    }
    const recovered = {
      okanimeSlug: mapped.slugs?.okanime,
      title: mapped.title || mapped.englishTitle || mapped.romajiTitle,
      anilistId: mapped.anilistId,
    };
    if (recovered.okanimeSlug || recovered.title || recovered.anilistId) {
      animeSlugHintsMap.set(key, recovered);
      return recovered;
    }
  }
  return null;
}

export function getRecentEpisodeTitleForAnime(anime?: any, fallbackId?: string | number): string | null {
  ensureRecentTitlesIdxLoaded();
  const candidateIds = [
    fallbackId,
    anime?._id,
    anime?.id,
    anime?.malId,
    anime?.mal_id,
    anime?.okanimeSlug,
    anime?.slug,
    anime?.anilistId ? `al-${anime.anilistId}` : null,
  ]
    .map((v) => String(v || '').trim())
    .filter((v) => v && v !== 'unknown' && v !== 'random' && v !== 'undefined' && v !== 'null');

  for (const cid of candidateIds) {
    const hint = getAnimeSlugHint(cid);
    if (hint?.recentTitle && (!anime || animeMatchesTitleHint(anime, hint.recentTitle))) {
      return hint.recentTitle;
    }
    const indexed = recentTitlesByIdMap.get(cid);
    if (indexed && (!anime || animeMatchesTitleHint(anime, indexed))) {
      return indexed;
    }
  }
  return null;
}

function withRecentTitleAttached(data: any, rawId?: string | number): any {
  if (!data) return data;
  const matched = getRecentEpisodeTitleForAnime(data, rawId);
  if (matched && data.recentMatchedTitle !== matched) {
    return { ...data, recentMatchedTitle: matched };
  }
  return data;
}

export interface MangaHintInfo {
  title?: string;
  englishTitle?: string;
  romajiTitle?: string;
  mangadexId?: string;
  chaptersCount?: number;
  synonyms?: string[];
  posterUrl?: string;
  rating?: number | string;
  originLabel?: string;
  releaseYear?: number | string;
  status?: string;
}

const MANGA_HINTS_STORAGE_KEY = 'otaku_manga_hints_v1';
const mangaHintsMap = new Map<string, MangaHintInfo>();

export function rememberMangaHint(id: string | number, hint: MangaHintInfo): void {
  const key = String(id || '').trim();
  if (!key || (!hint?.title && !hint?.englishTitle && !hint?.romajiTitle && !hint?.mangadexId)) return;
  const prev = mangaHintsMap.get(key);
  const merged: MangaHintInfo = {
    title: hint.title?.trim() || prev?.title,
    englishTitle: hint.englishTitle?.trim() || prev?.englishTitle,
    romajiTitle: hint.romajiTitle?.trim() || prev?.romajiTitle,
    mangadexId: hint.mangadexId?.trim() || prev?.mangadexId,
    chaptersCount: hint.chaptersCount || prev?.chaptersCount,
    synonyms: Array.isArray(hint.synonyms) && hint.synonyms.length > 0 ? hint.synonyms.slice(0, 6) : prev?.synonyms,
  };
  mangaHintsMap.set(key, merged);
  if (merged.title || hint.posterUrl) {
    rememberWorkPreview(key, {
      kind: 'manga',
      title: merged.title || merged.englishTitle || merged.romajiTitle,
      posterUrl: hint.posterUrl,
      rating: hint.rating,
      originLabel: hint.originLabel,
      releaseYear: hint.releaseYear,
      status: hint.status,
      chaptersCount: merged.chaptersCount,
    });
  }
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(MANGA_HINTS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      const entries = Object.entries(parsed && typeof parsed === 'object' ? parsed : {}).slice(-59);
      const nextObj = Object.fromEntries([...entries, [key, merged]]);
      localStorage.setItem(MANGA_HINTS_STORAGE_KEY, JSON.stringify(nextObj));
    }
  } catch {}
  upsertIdMapping({
    id: key,
    mediaType: 'manga',
    anilistId: /^\d+$/.test(key) ? Number(key) : undefined,
    mangadexId: merged.mangadexId,
    title: merged.title,
    englishTitle: merged.englishTitle,
    romajiTitle: merged.romajiTitle,
  });
}

export function rememberMangaHintsBatch(items: any[]): void {
  if (!Array.isArray(items) || items.length === 0) return;
  const mappingBatch: Array<{
    id: string;
    mediaType: 'manga';
    anilistId?: number;
    malId?: number;
    mangadexId?: string;
    title?: string;
    englishTitle?: string;
    romajiTitle?: string;
    slugs?: Record<string, string | undefined>;
  }> = [];

  for (const item of items.slice(0, 60)) {
    const id = item?._id || item?.id || item?.mangaId;
    if (!id) continue;
    const key = String(id);
    const info: MangaHintInfo = {
      title: item?.title,
      englishTitle: item?.englishTitle || item?.title,
      romajiTitle: item?.romajiTitle,
      mangadexId: item?.mangadexId,
      chaptersCount: Number(item?.chaptersCount || 0) || undefined,
      synonyms: Array.isArray(item?.synonyms) ? item.synonyms.slice(0, 6) : undefined,
    };
    mangaHintsMap.set(key, info);
    rememberWorkPreview(key, {
      kind: 'manga',
      title: item?.title || item?.englishTitle,
      posterUrl: item?.posterUrl || item?.coverImage,
      rating: item?.rating,
      originLabel: item?.originLabel,
      releaseYear: item?.releaseYear,
      status: item?.status,
      chaptersCount: Number(item?.chaptersCount || 0) || undefined,
    });
    mappingBatch.push({
      id: key,
      mediaType: 'manga',
      anilistId: Number(item?.anilistId || (/^\d+$/.test(key) ? key : 0)) || undefined,
      malId: Number(item?.malId || item?.mal_id || 0) || undefined,
      mangadexId: info.mangadexId,
      title: info.title,
      englishTitle: info.englishTitle,
      romajiTitle: info.romajiTitle,
      slugs: {
        azora: item?.azoraSlug || (item?.source === 'azoramoon' ? item?.slug : undefined),
        olympus: item?.olympusSlug,
        teamx: item?.teamxSlug,
      },
    });
  }
  upsertIdMappingsBatch(mappingBatch);
}

export function getMangaHint(id: string | number): MangaHintInfo | null {
  const key = String(id || '').trim();
  if (!key) return null;
  const mem = mangaHintsMap.get(key);
  if (mem) return mem;
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(MANGA_HINTS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && parsed[key]) {
        mangaHintsMap.set(key, parsed[key]);
        return parsed[key];
      }
    }
  } catch {}
  const mapped = resolveIdMapping({ id: key, mediaType: 'manga' });
  if (mapped) {
    const recovered: MangaHintInfo = {
      title: mapped.title,
      englishTitle: mapped.englishTitle,
      romajiTitle: mapped.romajiTitle,
      mangadexId: mapped.mangadexId,
    };
    if (recovered.title || recovered.englishTitle || recovered.romajiTitle || recovered.mangadexId) {
      mangaHintsMap.set(key, recovered);
      return recovered;
    }
  }
  return null;
}

function animeMatchesTitleHint(data: any, hintTitle?: string): boolean {
  return animeObjectMatchesTitleHintStrict(data, hintTitle);
}

function isAnimeDetailsIncomplete(data: any): boolean {
  if (!data || !String(data.title || '').trim() || isGarbageAnimeBadgeTitle(data.title)) return true;
  if (Number(data.relatedGraphVersion || 0) < 3) return true;
  if (Number(data.catalogSchemaVersion || 0) < ANIME_CATALOG_SCHEMA_VERSION) return true;
  const st = String(data.status || '');
  if (/قادم|upcoming|not_yet_released/i.test(st)) return false;
  const rawDesc = String(data.description || '').trim();
  const hasArabicDesc = /[\u0600-\u06FF]/.test(rawDesc);
  const latinWordsInDesc = rawDesc.match(/[A-Za-z]{3,}/g) || [];
  if (
    !rawDesc ||
    rawDesc === 'جاري تحديث قصة وتفاصيل هذا الأنمي قريباً.' ||
    rawDesc === 'قصة هذا الأنمي متوفرة ومحدثة.' ||
    /<br|<i|<p/i.test(rawDesc) ||
    (!hasArabicDesc && latinWordsInDesc.length >= 6)
  ) {
    return true;
  }
  if (!data.isDubbed) {
    const noChars = !Array.isArray(data.characters) || data.characters.length === 0;
    const noRel = !Array.isArray(data.related) || data.related.length === 0;
    const noRecs = !Array.isArray(data.jikanRecommendations) || data.jikanRecommendations.length === 0;
    const looksLikeSequel =
      /(?:season|s|cour|part)\s*(?:2|3|4|5|6)|\b(?:2nd|3rd|4th|ii|iii|iv|v)\b|الموسم\s*(?:2|3|4|الثاني|الثالث)/i.test(
        `${data.title || ''} ${data.englishTitle || ''} ${data.romajiTitle || ''}`,
      ) || Number(data.activeSeason || 1) >= 2;
    if (noRecs || noChars || (looksLikeSequel && noRel)) return true;
  }
  const eps: any[] = Array.isArray(data.episodes) ? data.episodes : [];
  if (eps.length === 0) return true;
  const maxEpNum = eps.reduce((acc, ep) => {
    const n = parseInt(String(ep?.num ?? ep?.episodeNumber ?? 0), 10);
    return Number.isFinite(n) && n > acc ? n : acc;
  }, 0);
  if (maxEpNum > eps.length + 5) return true;
  const nextAirEp = Number(data.nextAiringEpisode?.episode || 0);
  if (detectIsOngoing(st) && nextAirEp > 1 && eps.length < nextAirEp - 1) return true;
  return false;
}

function compactAnimeForCloud(anime: any): Record<string, any> {
  const sanitized = sanitizeFirestoreData(anime) || {};
  sanitized.catalogSchemaVersion = ANIME_CATALOG_SCHEMA_VERSION;
  // Keep top fields lean; episodes are stored compactly (or segmented)
  if (Array.isArray(sanitized.episodes)) {
    sanitized.episodes = sanitized.episodes.map((ep: any, idx: number) => ({
      id: String(ep?.id || ep?.link || `${idx + 1}`),
      link: ep?.link ? String(ep.link) : undefined,
      num: ep?.num !== undefined ? ep.num : idx + 1,
      title: ep?.title ? String(ep.title).slice(0, 180) : undefined,
      seasonNumber: ep?.seasonNumber !== undefined ? Number(ep.seasonNumber) : undefined,
      isFiller: ep?.isFiller ? true : undefined,
    }));
  }
  if (Array.isArray(sanitized.characters)) {
    sanitized.characters = sanitized.characters.slice(0, 100).map((ch: any) => ({
      id: ch?.id ?? undefined,
      name: ch?.name ? String(ch.name).slice(0, 120) : 'شخصية',
      nativeName: ch?.nativeName ? String(ch.nativeName).slice(0, 120) : undefined,
      role: ch?.role ? String(ch.role).slice(0, 48) : undefined,
      imageUrl: ch?.imageUrl ? String(ch.imageUrl) : undefined,
      favorites: ch?.favorites !== undefined ? Number(ch.favorites) : undefined,
      voiceActor: ch?.voiceActor
        ? {
            id: ch.voiceActor.id ?? undefined,
            name: ch.voiceActor.name ? String(ch.voiceActor.name).slice(0, 120) : '',
            imageUrl: ch.voiceActor.imageUrl ? String(ch.voiceActor.imageUrl) : '',
          }
        : null,
    }));
  }
  return sanitizeFirestoreData(sanitized);
}

function canShowAnimeImmediately(data: any): boolean {
  if (!data || !String(data.title || '').trim() || isGarbageAnimeBadgeTitle(data.title)) return false;
  const st = String(data.status || '');
  if (/قادم|upcoming|not_yet_released/i.test(st)) return true;
  const eps: any[] = Array.isArray(data.episodes) ? data.episodes : [];
  return eps.length > 0;
}

export async function getAnimeDetailsWithCloud(
  id: string,
  options?: {
    forceRefresh?: boolean;
    onData?: (data: any, source: 'ram' | 'idb' | 'cloud' | 'live') => void;
    onError?: (err: unknown) => void;
  },
): Promise<any | null> {
  if (!id || id === 'random' || id === 'unknown') return null;

  const docId = toCanonicalKey('anime', id);
  const localKey = `${ANIME_LOCAL_KEY_PREFIX}${docId}`;
  const force = options?.forceRefresh === true;

  const slugHintForValidation = getAnimeSlugHint(id);

  if (!force) {
    const ramHit = ramGet<any>(localKey);
    if (ramHit?.data && canShowAnimeImmediately(ramHit.data) && animeMatchesTitleHint(ramHit.data, slugHintForValidation?.title)) {
      const enrichedRam = withRecentTitleAttached(ramHit.data, id);
      options?.onData?.(enrichedRam, 'ram');
      const ramIncomplete = isAnimeDetailsIncomplete(ramHit.data);
      if (Date.now() < ramHit.freshUntil && !ramIncomplete) {
        return enrichedRam;
      }
      if (ramIncomplete) {
        await syncAnimeBackground(id, docId, localKey, options?.onData);
        const refreshed = ramGet<any>(localKey)?.data;
        return refreshed ? withRecentTitleAttached(refreshed, id) : enrichedRam;
      }
      void syncAnimeBackground(id, docId, localKey, options?.onData);
      return enrichedRam;
    }

    const idbHit = await idbGet<any>(localKey);
    if (idbHit?.data && canShowAnimeImmediately(idbHit.data) && animeMatchesTitleHint(idbHit.data, slugHintForValidation?.title)) {
      const enrichedIdb = withRecentTitleAttached(idbHit.data, id);
      options?.onData?.(enrichedIdb, 'idb');
      const idbIncomplete = isAnimeDetailsIncomplete(idbHit.data);
      if (Date.now() < idbHit.freshUntil && !idbIncomplete) {
        return enrichedIdb;
      }
      if (idbIncomplete) {
        await syncAnimeBackground(id, docId, localKey, options?.onData);
        const refreshed = ramGet<any>(localKey)?.data;
        return refreshed ? withRecentTitleAttached(refreshed, id) : enrichedIdb;
      }
      void syncAnimeBackground(id, docId, localKey, options?.onData);
      return enrichedIdb;
    }
  }

  const flightKey = `${localKey}${force ? '::force' : ''}`;
  const existingFlight = inFlightRequests.get(flightKey);
  if (existingFlight) {
    const d = await existingFlight;
    if (d) options?.onData?.(d, 'cloud');
    return d;
  }

  const run = (async (): Promise<any | null> => {
    if (force) {
      return await fetchLiveAnimeAndSync(id, docId, localKey, null, true, options?.onData, options?.onError);
    }

    let liveResolved = false;
    let liveLastError: unknown = null;
    const safeCloudAnimePromise = (async (): Promise<{ doc: any; assembled: any; isValidComplete: boolean; canShow: boolean } | null> => {
      const cloudDoc = await safeCloudGetFast('catalog_anime', docId, 600).catch(() => null);
      if (!cloudDoc || !cloudDoc.data || !String(cloudDoc.data.title || '').trim() || isGarbageAnimeBadgeTitle(cloudDoc.data.title)) return null;
      const assembled = await reassembleAnimeFromCloudDoc(docId, cloudDoc).catch(() => null);
      if (!assembled) return null;
      const matchesTitle = animeMatchesTitleHint(assembled, slugHintForValidation?.title);
      const isValidComplete = !isAnimeDetailsIncomplete(assembled) && matchesTitle;
      const canShow = canShowAnimeImmediately(assembled) && matchesTitle;
      return { doc: cloudDoc, assembled, isValidComplete, canShow };
    })();

    const livePromise = (async () => {
      const liveData = await fetchLiveAnimeAndSync(
        id,
        docId,
        localKey,
        null,
        false,
        (d, src) => {
          liveResolved = true;
          options?.onData?.(d, src);
        },
        (err) => {
          liveLastError = err;
        },
      );
      return liveData;
    })();

    const winner = await Promise.race([
      safeCloudAnimePromise.then((res) => ({ kind: 'cloud' as const, res })),
      livePromise.then((data) => ({ kind: 'live' as const, data })),
    ]);

    if (winner.kind === 'live') {
      if (winner.data) return winner.data;
      const cloudInfo = await safeCloudAnimePromise;
      if (cloudInfo && cloudInfo.canShow) {
        const enrichedCloud = withRecentTitleAttached(cloudInfo.assembled, id);
        options?.onData?.(enrichedCloud, 'cloud');
        return enrichedCloud;
      }
      if (liveLastError) options?.onError?.(liveLastError);
      return null;
    }

    const cloudInfo = winner.res;
    if (cloudInfo && cloudInfo.canShow && !liveResolved) {
      const cloudDoc = cloudInfo.doc;
      const now = Date.now();
      const freshUntil = Number(cloudDoc.freshUntil) || now + 3 * 3600 * 1000;
      const staleUntil = Number(cloudDoc.staleUntil) || now + 7 * 24 * 3600 * 1000;
      const enrichedCloud = withRecentTitleAttached(cloudInfo.assembled, id);
      if (cloudInfo.isValidComplete) {
        await idbSet({
          key: localKey,
          data: cloudInfo.assembled,
          freshUntil,
          staleUntil,
          contentHash: String(cloudDoc.contentHash || ''),
          updatedAt: now,
        });
      }
      if (!liveResolved) {
        options?.onData?.(enrichedCloud, 'cloud');
      }
      if (cloudInfo.isValidComplete && now < freshUntil && Number(cloudDoc.failReports || 0) === 0) {
        return enrichedCloud;
      }
      // Incomplete or stale cloud -> keep preview on screen while awaiting live enrichment
      const liveFresh = await livePromise.catch(() => null);
      return liveFresh || enrichedCloud;
    }

    const finalLive = await livePromise;
    if (!finalLive && liveLastError) {
      options?.onError?.(liveLastError);
    }
    return finalLive;
  })();

  inFlightRequests.set(flightKey, run);
  try {
    return await run;
  } finally {
    inFlightRequests.delete(flightKey);
  }
}

async function reassembleAnimeFromCloudDoc(animeKey: string, cloudDoc: any): Promise<any | null> {
  const baseData = { ...cloudDoc.data };
  const segmentsCount = Number(cloudDoc.segmentsCount || 0);
  if (segmentsCount > 0) {
    const segPromises: Promise<any>[] = [];
    for (let i = 0; i < Math.min(segmentsCount, 40); i++) {
      segPromises.push(safeCloudGetSegmentFast(animeKey, `seg_${i}`, 420));
    }
    const segDocs = await Promise.all(segPromises);
    const mergedEps: any[] = [];
    for (const s of segDocs) {
      if (s && Array.isArray(s.episodes)) {
        mergedEps.push(...s.episodes);
      }
    }
    if (mergedEps.length > 0) {
      baseData.episodes = mergedEps;
    } else {
      return null;
    }
  }
  return baseData;
}

async function syncAnimeBackground(
  rawId: string,
  docId: string,
  localKey: string,
  onData?: (data: any, source: 'ram' | 'idb' | 'cloud' | 'live') => void,
): Promise<void> {
  const bgKey = `bg:${localKey}`;
  if (inFlightRequests.has(bgKey)) return;
  const p = (async () => {
    const cloudDoc = await safeCloudGet('catalog_anime', docId);
    const now = Date.now();
    if (
      cloudDoc?.data &&
      now < Number(cloudDoc.freshUntil || 0) &&
      Number(cloudDoc.failReports || 0) === 0
    ) {
      const assembled = await reassembleAnimeFromCloudDoc(docId, cloudDoc);
      if (assembled && !isAnimeDetailsIncomplete(assembled)) {
        await idbSet({
          key: localKey,
          data: assembled,
          freshUntil: Number(cloudDoc.freshUntil),
          staleUntil: Number(cloudDoc.staleUntil),
          contentHash: String(cloudDoc.contentHash || ''),
          updatedAt: now,
        });
        onData?.(assembled, 'cloud');
        return;
      }
    }
    await fetchLiveAnimeAndSync(rawId, docId, localKey, cloudDoc, false, onData);
  })();
  inFlightRequests.set(bgKey, p);
  try {
    await p;
  } finally {
    inFlightRequests.delete(bgKey);
  }
}

async function fetchLiveAnimeAndSync(
  rawId: string,
  docId: string,
  localKey: string,
  existingCloudDoc: any | null,
  forceRefresh: boolean,
  onData?: (data: any, source: 'ram' | 'idb' | 'cloud' | 'live') => void,
  onError?: (err: unknown) => void,
): Promise<any | null> {
  try {
    const slugHint = getAnimeSlugHint(rawId);
    const params = new URLSearchParams();
    if (forceRefresh) {
      params.set('bypass', 'true');
      params.set('_t', String(Date.now()));
    }
    if (slugHint?.okanimeSlug) params.set('slug', slugHint.okanimeSlug);
    if (slugHint?.title) params.set('title', slugHint.title);
    if (slugHint?.anilistId) params.set('alId', String(slugHint.anilistId));
    const qsStr = params.toString();
    const qs = qsStr ? `?${qsStr}` : '';
    const res = await fetch(`/api/anime/details/${encodeURIComponent(rawId)}${qs}`, {
      cache: forceRefresh ? 'no-store' : 'default',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await safeParseJsonResponse(res);
    const data = json?.data;
    if (!json?.success || !data || !String(data.title || '').trim() || isGarbageAnimeBadgeTitle(data.title)) {
      throw new Error(json?.message || 'Empty anime details');
    }

    const matchesHint = animeMatchesTitleHint(data, slugHint?.title);
    const numericIdConflict =
      /^\d+$/.test(String(rawId).trim()) &&
      data.malId &&
      String(data.malId) !== String(rawId).trim() &&
      String(data.anilistId || '') !== String(rawId).trim();

    if (!matchesHint || numericIdConflict) {
      if (numericIdConflict && !matchesHint) {
        throw new Error('Returned anime does not match requested identity');
      }
    }

    const isOngoing = detectIsOngoing(data.status);
    const freshTtl = isOngoing ? 60 * 60 * 1000 : 21 * 24 * 3600 * 1000;
    const staleTtl = isOngoing ? 7 * 24 * 3600 * 1000 : 45 * 24 * 3600 * 1000;
    const now = Date.now();
    const freshUntil = now + freshTtl;
    const staleUntil = now + staleTtl;

    if (matchesHint && !numericIdConflict) {
      await idbSet({
        key: localKey,
        data,
        freshUntil,
        staleUntil,
        contentHash: computeContentHash(data),
        updatedAt: now,
      });
    }
    const enrichedLive = withRecentTitleAttached(data, rawId);
    onData?.(enrichedLive, 'live');

    // Also store under resolved _id / malId alias locally if different (and identity matches)
    if (matchesHint && !numericIdConflict && data._id && String(data._id) !== String(rawId)) {
      const aliasKey = `${ANIME_LOCAL_KEY_PREFIX}${toCanonicalKey('anime', String(data._id))}`;
      void idbSet({
        key: aliasKey,
        data,
        freshUntil,
        staleUntil,
        contentHash: computeContentHash(data),
        updatedAt: now,
      });
    }

    if (matchesHint && !numericIdConflict) {
      upsertIdMapping({
        id: data._id || rawId,
        mediaType: 'anime',
        anilistId: data.anilistId,
        malId: data.malId || data.mal_id,
        title: data.title,
        englishTitle: data.englishTitle,
        romajiTitle: data.romajiTitle,
        slugs: {
          okanime: data.okanimeSlug || (data.source === 'okanime' ? data.slug : undefined),
          anime3rb: data.anime3rbSlug,
          anime4up: data.anime4upSlug,
        },
      });
      void syncCompactAnimeToCloud(docId, data, isOngoing, freshUntil, staleUntil, existingCloudDoc);
    }
    return withRecentTitleAttached(data, rawId);
  } catch (err) {
    onError?.(err);
    return null;
  }
}

async function syncCompactAnimeToCloud(
  docId: string,
  data: any,
  isOngoing: boolean,
  freshUntil: number,
  staleUntil: number,
  existingCloudDoc: any | null,
): Promise<void> {
  if (!canAttemptCloudWrite()) return;
  const uid = auth.currentUser?.uid;
  if (!uid) return;

  const compacted = compactAnimeForCloud(data);
  const allEpisodes: any[] = Array.isArray(compacted.episodes) ? compacted.episodes : [];
  const episodesCount = allEpisodes.length;
  const hash = computeContentHash(compacted);
  const now = Date.now();
  const existingVersion = Number(existingCloudDoc?.data?.catalogSchemaVersion || 0);

  const canOverwrite =
    !existingCloudDoc ||
    existingVersion < ANIME_CATALOG_SCHEMA_VERSION ||
    Number(existingCloudDoc.failReports || 0) >= 1 ||
    now >= Number(existingCloudDoc.freshUntil || 0) ||
    (isOngoing && episodesCount !== Number(existingCloudDoc.episodesCount || 0)) ||
    episodesCount >= Number(existingCloudDoc.episodesCount || 0);

  if (!canOverwrite) return;
  if (
    existingCloudDoc &&
    existingVersion >= ANIME_CATALOG_SCHEMA_VERSION &&
    existingCloudDoc.contentHash === hash &&
    Number(existingCloudDoc.failReports || 0) === 0
  ) {
    return;
  }

  let segmentsCount = 0;
  let mainData = compacted;
  const segmentChunks: any[][] = [];

  if (episodesCount > SEGMENT_CHUNK_SIZE) {
    for (let i = 0; i < allEpisodes.length; i += SEGMENT_CHUNK_SIZE) {
      segmentChunks.push(allEpisodes.slice(i, i + SEGMENT_CHUNK_SIZE));
    }
    segmentsCount = segmentChunks.length;
    mainData = { ...compacted, episodes: [] };
  }

  const mainOk = await safeCloudSet('catalog_anime', docId, {
    canonicalId: docId,
    data: mainData,
    episodesCount,
    segmentsCount,
    isOngoing,
    contentHash: hash,
    freshUntil,
    staleUntil,
    failReports: 0,
  });

  if (mainOk && segmentsCount > 0) {
    for (let i = 0; i < segmentChunks.length; i++) {
      if (!canAttemptCloudWrite()) break;
      const segId = `seg_${i}`;
      try {
        consumeWriteBudget();
        await setDoc(doc(db, 'catalog_anime', docId, 'segments', segId), {
          parentKey: docId,
          segmentIndex: i,
          episodes: segmentChunks[i],
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });
      } catch (err) {
        reportCloudErrorSilently(err, OperationType.WRITE, `catalog_anime/${docId}/segments/${segId}`);
      }
    }
  }
}

/**
 * Updates cached Arabic description on both Device IDB & Cloud when translated after initial fetch.
 */
export async function updateCachedAnimeSynopsis(rawId: string, translatedDesc: string): Promise<void> {
  if (!rawId || !translatedDesc || !/[\u0600-\u06FF]/.test(translatedDesc)) return;
  const idsToUpdate = new Set<string>([String(rawId)]);
  const primaryDocId = toCanonicalKey('anime', rawId);
  const primaryLocalKey = `${ANIME_LOCAL_KEY_PREFIX}${primaryDocId}`;
  const primaryExisting = ramGet<any>(primaryLocalKey) || (await idbGet<any>(primaryLocalKey));
  if (primaryExisting?.data?._id) idsToUpdate.add(String(primaryExisting.data._id));
  if (primaryExisting?.data?.malId) idsToUpdate.add(String(primaryExisting.data.malId));

  for (const idItem of idsToUpdate) {
    const docId = toCanonicalKey('anime', idItem);
    const localKey = `${ANIME_LOCAL_KEY_PREFIX}${docId}`;
    const existingLocal = ramGet<any>(localKey) || (await idbGet<any>(localKey));
    if (existingLocal?.data) {
      const updated = { ...existingLocal.data, description: translatedDesc };
      await idbSet({
        ...existingLocal,
        data: updated,
        contentHash: computeContentHash(updated),
        updatedAt: Date.now(),
      });
    }
  }
}

// ============================================================================
// Domain 3: Unified Manga & Chapters (`catalog_manga`)
// ============================================================================
const MANGA_CLOUD_SCHEMA_VERSION = 11;
const MANGA_LOCAL_KEY_PREFIX = 'manga_v14:';

function filterArabicOnlyChapters(chapters: any[]): any[] {
  if (!Array.isArray(chapters)) return [];
  return chapters.filter((ch) => {
    const id = String(ch?.id || '').toLowerCase();
    return (
      ch?.language !== 'en' &&
      !id.startsWith('weebcentral::') &&
      !id.startsWith('mangapill::') &&
      !id.startsWith('mangafire::')
    );
  });
}

function isMangaCacheIncomplete(details: any, chapters: any[], cloudData?: any): boolean {
  if (!Array.isArray(chapters) || chapters.length === 0) return true;
  if (!details?.description) return true;
  if (cloudData && Number(cloudData?.schemaVersion || 0) < MANGA_CLOUD_SCHEMA_VERSION) {
    return true;
  }
  const expected = Number(details?.chaptersCount || 0);
  if (expected >= 15 && chapters.length < Math.floor(expected * 0.72)) {
    return true;
  }
  const positiveNums = chapters
    .map((c) => Number(c?.chapterNumber))
    .filter((n) => Number.isFinite(n) && n >= 0);
  if (chapters.length >= 10 && positiveNums.length > 0 && Math.min(...positiveNums) > 3) {
    return true;
  }
  return false;
}

function compactMangaPayload(details: any, chapters: any[]): Record<string, any> {
  const cleanDetails = sanitizeFirestoreData(details) || {};
  const compactChapters = filterArabicOnlyChapters(chapters).slice(0, 5000).map((ch: any) => ({
    id: String(ch?.id || ''),
    num: ch?.num !== undefined ? String(ch.num) : '1',
    chapterNumber: Number(ch?.chapterNumber || 0),
    title: ch?.title ? String(ch.title).slice(0, 140) : undefined,
    pagesCount: ch?.pagesCount ? Number(ch.pagesCount) : undefined,
    language: ch?.language ? String(ch.language).slice(0, 16) : undefined,
    publishedAt: ch?.publishedAt ? String(ch.publishedAt).slice(0, 40) : undefined,
  }));
  return sanitizeFirestoreData({
    schemaVersion: MANGA_CLOUD_SCHEMA_VERSION,
    details: cleanDetails,
    chapters: compactChapters,
  });
}

export async function getMangaWithCloud(
  mangaId: string,
  options?: {
    forceRefresh?: boolean;
    onDetails?: (details: any, source: 'ram' | 'idb' | 'cloud' | 'live') => void;
    onChapters?: (chapters: any[], mangadexId?: string, source?: string) => void;
    onError?: () => void;
  },
): Promise<{ details: any | null; chapters: any[] }> {
  const docId = toCanonicalKey('mangav3', mangaId);
  const localKey = `${MANGA_LOCAL_KEY_PREFIX}${docId}`;
  const force = options?.forceRefresh === true;

  if (force) {
    await idbDelete(localKey);
  } else {
    const localHit =
      ramGet<{ details: any; chapters: any[] }>(localKey) ||
      (await idbGet<{ details: any; chapters: any[] }>(localKey));
    if (localHit?.data?.details) {
      const rawCachedChapters = Array.isArray(localHit.data.chapters) ? localHit.data.chapters : [];
      const cachedChapters = filterArabicOnlyChapters(rawCachedChapters);
      const incomplete = isMangaCacheIncomplete(localHit.data.details, cachedChapters);
      options?.onDetails?.(localHit.data.details, ramCatalog.has(localKey) ? 'ram' : 'idb');
      if (cachedChapters.length > 0 && cachedChapters.length === rawCachedChapters.length) {
        options?.onChapters?.(cachedChapters, localHit.data.details.mangadexId, 'local');
        if (!incomplete && Date.now() < localHit.freshUntil) {
          return { details: localHit.data.details, chapters: cachedChapters };
        }
        const safeKnownDetails = incomplete
          ? { ...localHit.data.details, mangadexId: undefined }
          : localHit.data.details;
        // Stale or incomplete local entry -> revalidate in background
        void fetchLiveMangaAndSync(mangaId, docId, localKey, null, incomplete, options, safeKnownDetails);
        return localHit.data;
      }
      // Cached entry had 0 chapters -> NEVER return empty synchronously; await live chapter fetch
      return await fetchLiveMangaAndSync(mangaId, docId, localKey, null, false, options, localHit.data.details);
    }
  }

  if (force) {
    return await fetchLiveMangaAndSync(mangaId, docId, localKey, null, true, options);
  }

  let liveDetailsDelivered = false;
  let liveChaptersDelivered = false;
  const wrappedOptions = {
    ...options,
    onDetails: (d: any, source: 'ram' | 'idb' | 'cloud' | 'live') => {
      if (source === 'live') liveDetailsDelivered = true;
      options?.onDetails?.(d, source);
    },
    onChapters: (c: any[], mdId?: string, source?: string) => {
      if (source === 'live') liveChaptersDelivered = true;
      options?.onChapters?.(c, mdId, source);
    },
  };

  // Race Cloud Firestore AND Live Manga API in parallel so neither stalls the other
  const cloudPromise = safeCloudGetFast('catalog_manga', docId, 600).catch(() => null);
  const livePromise = fetchLiveMangaAndSync(mangaId, docId, localKey, null, false, wrappedOptions);

  const firstWinner = await Promise.race([
    cloudPromise.then((doc) => ({ kind: 'cloud' as const, doc })),
    livePromise.then((res) => ({ kind: 'live' as const, res })),
  ]);

  if (firstWinner.kind === 'live') {
    if (firstWinner.res?.details && firstWinner.res?.chapters?.length > 0) {
      return firstWinner.res;
    }
    const cloudDoc = await cloudPromise;
    if (cloudDoc?.data?.details) {
      const details = cloudDoc.data.details;
      const chapters = filterArabicOnlyChapters(cloudDoc.data.chapters);
      if (!liveDetailsDelivered) options?.onDetails?.(details, 'cloud');
      if (chapters.length > 0 && !liveChaptersDelivered) {
        options?.onChapters?.(chapters, details.mangadexId, 'cloud');
      }
      return { details, chapters };
    }
    return firstWinner.res;
  }

  const cloudDoc = firstWinner.doc;
  if (cloudDoc?.data?.details) {
    const details = cloudDoc.data.details;
    const rawCloudChapters = Array.isArray(cloudDoc.data.chapters) ? cloudDoc.data.chapters : [];
    const chapters = filterArabicOnlyChapters(rawCloudChapters);
    const now = Date.now();
    const freshUntil = Number(cloudDoc.freshUntil) || now + 2 * 3600 * 1000;
    const staleUntil = Number(cloudDoc.staleUntil) || now + 14 * 24 * 3600 * 1000;
    const hadEnglishRemoved = chapters.length !== rawCloudChapters.length;
    const incomplete = hadEnglishRemoved || isMangaCacheIncomplete(details, chapters, cloudDoc.data);

    if (chapters.length > 0) {
      if (!incomplete) {
        await idbSet({
          key: localKey,
          data: { details, chapters },
          freshUntil,
          staleUntil,
          contentHash: String(cloudDoc.contentHash || ''),
          updatedAt: now,
        });
      }
      if (!liveDetailsDelivered) options?.onDetails?.(details, 'cloud');
      if (!liveChaptersDelivered) options?.onChapters?.(chapters, details.mangadexId, 'cloud');
      if (!incomplete && now < freshUntil && Number(cloudDoc.failReports || 0) === 0) {
        return { details, chapters };
      }
      // Return cloud right away while livePromise continues updating UI in background
      return { details, chapters };
    } else if (!liveDetailsDelivered) {
      options?.onDetails?.(details, 'cloud');
    }
  }

  return await livePromise;
}

async function fetchLiveMangaAndSync(
  mangaId: string,
  docId: string,
  localKey: string,
  existingCloudDoc: any | null,
  force: boolean,
  options?: {
    onDetails?: (details: any, source: 'ram' | 'idb' | 'cloud' | 'live') => void;
    onChapters?: (chapters: any[], mangadexId?: string, source?: string) => void;
    onError?: () => void;
  },
  knownDetails?: any,
): Promise<{ details: any | null; chapters: any[] }> {
  try {
    let details = knownDetails || null;
    const isUuidId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(mangaId));
    const mangaHint = getMangaHint(mangaId);

    // Fire chapters & details IN PARALLEL whenever we have a UUID OR a cached card hint!
    let parallelChPromise: Promise<any> | null = null;
    if ((!details || force) && (isUuidId || mangaHint?.title || mangaHint?.englishTitle || mangaHint?.mangadexId)) {
      const preQs = new URLSearchParams({
        mangaId: String(mangaId),
        title: String(mangaHint?.englishTitle || mangaHint?.title || ''),
      });
      if (isUuidId) preQs.set('mangadexId', String(mangaId));
      else if (mangaHint?.mangadexId) preQs.set('mangadexId', String(mangaHint.mangadexId));
      if (mangaHint?.romajiTitle) preQs.set('altTitle', String(mangaHint.romajiTitle));
      if (mangaHint?.chaptersCount) preQs.set('expectedChapters', String(mangaHint.chaptersCount));
      if (Array.isArray(mangaHint?.synonyms) && mangaHint.synonyms.length > 0) {
        const usableSyns = mangaHint.synonyms
          .filter((s: any) => typeof s === 'string' && /[a-zA-Z0-9\u0600-\u06FF]/.test(s))
          .slice(0, 6);
        if (usableSyns.length > 0) preQs.set('synonyms', usableSyns.join('||'));
      }
      if (force) {
        preQs.set('refresh', '1');
        preQs.set('_t', String(Date.now()));
      }
      parallelChPromise = fetch(
        `/api/manga/chapters?${preQs.toString()}`,
        force ? { cache: 'no-store' } : undefined,
      )
        .then((r) => safeParseJsonResponse(r))
        .then((json) => {
          const arOnly = filterArabicOnlyChapters(json?.chapters);
          if (json?.success && arOnly.length > 0) {
            options?.onChapters?.(arOnly, json.mangadexId || mangaHint?.mangadexId, 'live');
          }
          return json ? { ...json, chapters: arOnly } : json;
        })
        .catch(() => null);
    }

    if (!details || force) {
      try {
        const detQs = new URLSearchParams();
        if (force) {
          detQs.set('refresh', '1');
          detQs.set('_t', String(Date.now()));
        }
        if (mangaHint?.englishTitle || mangaHint?.title) {
          detQs.set('title', String(mangaHint.englishTitle || mangaHint.title));
        }
        const detQsStr = detQs.toString();
        const res = await fetch(
          `/api/manga/details/${encodeURIComponent(String(mangaId))}${detQsStr ? `?${detQsStr}` : ''}`,
          force ? { cache: 'no-store' } : undefined,
        );
        const json = await safeParseJsonResponse(res);
        if (res.ok && json?.success && json?.data) {
          details = json.data;
          options?.onDetails?.(details, 'live');
        }
      } catch {}
      if (!details) {
        options?.onError?.();
        return { details: null, chapters: [] };
      }
    }

    let chJson: any = parallelChPromise ? await parallelChPromise : null;
    if (!chJson || !Array.isArray(chJson.chapters) || chJson.chapters.length === 0) {
      const qs = new URLSearchParams({
        mangaId: String(details._id || mangaId),
        title: String(details.englishTitle || details.title || ''),
      });
      if (details.mangadexId) qs.set('mangadexId', String(details.mangadexId));
      if (details.romajiTitle) qs.set('altTitle', String(details.romajiTitle));
      if (Number(details.chaptersCount || 0) > 0) qs.set('expectedChapters', String(details.chaptersCount));
      if (Array.isArray(details.synonyms) && details.synonyms.length > 0) {
        const usableSyns = details.synonyms
          .filter((s: any) => typeof s === 'string' && /[a-zA-Z0-9\u0600-\u06FF]/.test(s))
          .slice(0, 8);
        if (usableSyns.length > 0) qs.set('synonyms', usableSyns.join('||'));
      }
      if (force) {
        qs.set('refresh', '1');
        qs.set('_t', String(Date.now()));
      }

      const chRes = await fetch(`/api/manga/chapters?${qs.toString()}`, force ? { cache: 'no-store' } : undefined);
      chJson = await safeParseJsonResponse(chRes);
    }
    const chapters: any[] = chJson?.success ? filterArabicOnlyChapters(chJson.chapters) : [];
    const resolvedMdId = chJson?.mangadexId || details.mangadexId;
    if (resolvedMdId && details.mangadexId !== resolvedMdId) {
      details = { ...details, mangadexId: resolvedMdId };
    }
    upsertIdMapping({
      id: details._id || mangaId,
      mediaType: 'manga',
      anilistId: details.anilistId,
      malId: details.malId || details.mal_id,
      mangadexId: resolvedMdId,
      title: details.title,
      englishTitle: details.englishTitle,
      romajiTitle: details.romajiTitle,
      slugs: {
        azora: details.azoraSlug || (details.source === 'azoramoon' ? details.slug : undefined),
        olympus: details.olympusSlug,
        teamx: details.teamxSlug,
      },
    });
    options?.onChapters?.(chapters, resolvedMdId, 'live');

    if (chapters.length === 0) {
      return { details, chapters: [] };
    }

    const isOngoing = detectIsOngoing(details.status);
    const now = Date.now();
    const freshTtl = isOngoing ? 2 * 3600 * 1000 : 14 * 24 * 3600 * 1000;
    const staleTtl = isOngoing ? 7 * 24 * 3600 * 1000 : 30 * 24 * 3600 * 1000;
    const freshUntil = now + freshTtl;
    const staleUntil = now + staleTtl;

    const bundled = { details, chapters };
    await idbSet({
      key: localKey,
      data: bundled,
      freshUntil,
      staleUntil,
      contentHash: computeContentHash(bundled),
      updatedAt: now,
    });

    if (chapters.length > 0) {
      const compactData = compactMangaPayload(details, chapters);
      const hash = computeContentHash(compactData);
      const prevCount = Number(existingCloudDoc?.chaptersCount || 0);
      const prevFail = Number(existingCloudDoc?.failReports || 0);
      const prevFresh = Number(existingCloudDoc?.freshUntil || 0);
      const prevSchema = Number(existingCloudDoc?.data?.schemaVersion || 0);
      const canWrite =
        !existingCloudDoc ||
        (canAttemptCloudWrite() &&
          (prevSchema < MANGA_CLOUD_SCHEMA_VERSION ||
            prevFail >= 1 ||
            now >= prevFresh ||
            chapters.length >= prevCount) &&
          hash !== existingCloudDoc?.contentHash);

      if (canWrite && JSON.stringify(compactData).length < 850_000) {
        void safeCloudSet('catalog_manga', docId, {
          canonicalId: docId,
          data: compactData,
          chaptersCount: chapters.length,
          isOngoing,
          contentHash: hash,
          freshUntil,
          staleUntil,
          failReports: 0,
        });
      }
    }

    return bundled;
  } catch {
    if (!knownDetails) options?.onError?.();
    return { details: knownDetails || null, chapters: [] };
  }
}

export async function getMangaChaptersOnlyWithCloud(
  manga: any,
): Promise<any[]> {
  const mangaId = String(manga?._id || manga?.id || '');
  if (!mangaId) return [];
  const docId = toCanonicalKey('mangav3', mangaId);
  const localKey = `${MANGA_LOCAL_KEY_PREFIX}${docId}`;

  const localHit =
    ramGet<{ details: any; chapters: any[] }>(localKey) ||
    (await idbGet<{ details: any; chapters: any[] }>(localKey));
  const localArChapters = filterArabicOnlyChapters(localHit?.data?.chapters);
  if (localArChapters.length > 0 && !isMangaCacheIncomplete(localHit?.data?.details || manga, localArChapters)) {
    return localArChapters;
  }

  const mappedHint = resolveIdMapping({
    id: mangaId,
    mediaType: 'manga',
    anilistId: manga?.anilistId,
    malId: manga?.malId || manga?.mal_id,
    mangadexId: manga?.mangadexId,
    title: manga?.englishTitle || manga?.title,
  });
  const effectiveTitle = String(manga.englishTitle || manga.title || mappedHint?.englishTitle || mappedHint?.title || '');
  const effectiveMdId = String(manga.mangadexId || mappedHint?.mangadexId || '').trim();
  const effectiveAltTitle = String(manga.romajiTitle || mappedHint?.romajiTitle || '').trim();

  const qs = new URLSearchParams({
    mangaId,
    title: effectiveTitle,
  });
  if (effectiveMdId) qs.set('mangadexId', effectiveMdId);
  if (effectiveAltTitle) qs.set('altTitle', effectiveAltTitle);
  if (Number(manga.chaptersCount || 0) > 0) qs.set('expectedChapters', String(manga.chaptersCount));
  if (Array.isArray(manga.synonyms) && manga.synonyms.length > 0) {
    const usableSyns = manga.synonyms
      .filter((s: any) => typeof s === 'string' && /[a-zA-Z0-9\u0600-\u06FF]/.test(s))
      .slice(0, 8);
    if (usableSyns.length > 0) qs.set('synonyms', usableSyns.join('||'));
  }

  const cloudPromise = safeCloudGetFast('catalog_manga', docId, 500).catch(() => null);
  const liveChPromise = fetch(`/api/manga/chapters?${qs.toString()}`)
    .then((r) => safeParseJsonResponse(r))
    .then((res) => {
      if (res?.mangadexId) {
        upsertIdMapping({
          id: mangaId,
          mediaType: 'manga',
          anilistId: manga?.anilistId || (/^\d+$/.test(mangaId) ? Number(mangaId) : undefined),
          mangadexId: res.mangadexId,
          title: effectiveTitle || undefined,
          romajiTitle: effectiveAltTitle || undefined,
        });
      }
      return filterArabicOnlyChapters(res?.chapters);
    })
    .catch(() => []);

  const firstWin = await Promise.race([
    cloudPromise.then((doc) => ({ kind: 'cloud' as const, doc })),
    liveChPromise.then((list) => ({ kind: 'live' as const, list })),
  ]);

  if (firstWin.kind === 'cloud') {
    const cloudDoc = firstWin.doc;
    const cloudAr = filterArabicOnlyChapters(cloudDoc?.data?.chapters);
    if (
      cloudAr.length > 0 &&
      !isMangaCacheIncomplete(cloudDoc?.data?.details || manga, cloudAr, cloudDoc?.data)
    ) {
      return cloudAr;
    }
    return await liveChPromise;
  }

  if (firstWin.list.length > 0) return firstWin.list;
  const fallbackCloud = await cloudPromise;
  const fallbackAr = filterArabicOnlyChapters(fallbackCloud?.data?.chapters);
  if (fallbackAr.length > 0) return fallbackAr;
  return [];
}

// ============================================================================
// Domain 4: Manga Chapter Pages Manifest + Self-Healing (`catalog_chapter_pages`)
// ============================================================================
export interface ChapterPageEntry {
  index: number;
  url: string;
  fallbackUrl?: string;
}

export async function getChapterPagesWithCloud(
  chapterId: string,
  mangaId?: string,
  quality: 'high' | 'saver' = 'high',
  forceRefresh = false,
): Promise<ChapterPageEntry[]> {
  if (!chapterId) return [];
  const chapterKey = toCanonicalKey('chv2', `${chapterId}_${quality}`);
  const mangaKey = toCanonicalKey('mangav2', mangaId || 'unknown');
  const localKey = `chpages_v2:${chapterKey}`;

  if (!forceRefresh) {
    const localHit = ramGet<ChapterPageEntry[]>(localKey) || (await idbGet<ChapterPageEntry[]>(localKey));
    if (localHit?.data?.length && Date.now() < localHit.freshUntil) {
      const normalizedLocal = normalizeChapterPageEntries(localHit.data);
      const expiredEphemeral =
        isEphemeralChapterPages(chapterId, normalizedLocal) &&
        Date.now() - Number(localHit.updatedAt || 0) > EPHEMERAL_CHAPTER_FRESH_MS;
      if (normalizedLocal.length > 0 && !expiredEphemeral) {
        return normalizedLocal;
      }
    }

    const cloudPromise = safeCloudGetFast('catalog_chapter_pages', chapterKey, 500).catch(() => null);
    const livePagesPromise = fetch(
      `/api/manga/pages?chapterId=${encodeURIComponent(String(chapterId))}&quality=${quality}`,
      { cache: 'default' },
    )
      .then((r) => safeParseJsonResponse(r))
      .then((json): ChapterPageEntry[] => (json?.success && Array.isArray(json.data?.pages) ? json.data.pages : []))
      .catch(() => []);

    const winner = await Promise.race([
      cloudPromise.then((doc) => ({ kind: 'cloud' as const, doc })),
      livePagesPromise.then((pages) => ({ kind: 'live' as const, pages })),
    ]);

    if (winner.kind === 'cloud') {
      const cloudDoc = winner.doc;
      if (isCloudChapterDocFresh(chapterId, cloudDoc)) {
        const normalizedPages = normalizeChapterPageEntries(cloudDoc!.pages);
        const ephemeral = isEphemeralChapterPages(chapterId, normalizedPages);
        const now = Date.now();
        const freshUntil = ephemeral
          ? now + EPHEMERAL_CHAPTER_FRESH_MS
          : Number(cloudDoc!.freshUntil) || now + 7 * 24 * 3600 * 1000;
        const staleUntil = ephemeral
          ? now + EPHEMERAL_CHAPTER_STALE_MS
          : Number(cloudDoc!.staleUntil) || now + 30 * 24 * 3600 * 1000;
        await idbSet({
          key: localKey,
          data: normalizedPages,
          freshUntil,
          staleUntil,
          contentHash: String(cloudDoc!.contentHash || ''),
          updatedAt: now,
        });
        return normalizedPages;
      }
      const pages = normalizeChapterPageEntries(await livePagesPromise);
      if (pages.length > 0) {
        const sanitizedPages = sanitizeFirestoreData(pages.slice(0, 500));
        const ephemeral = isEphemeralChapterPages(chapterId, sanitizedPages);
        const now = Date.now();
        const freshUntil = now + (ephemeral ? EPHEMERAL_CHAPTER_FRESH_MS : 7 * 24 * 3600 * 1000);
        const staleUntil = now + (ephemeral ? EPHEMERAL_CHAPTER_STALE_MS : 30 * 24 * 3600 * 1000);
        const hash = computeContentHash(sanitizedPages);
        await idbSet({ key: localKey, data: sanitizedPages, freshUntil, staleUntil, contentHash: hash, updatedAt: now });
        if (canAttemptCloudWrite() && !ephemeral) {
          void safeCloudSet('catalog_chapter_pages', chapterKey, {
            chapterId: String(chapterId),
            mangaKey,
            quality,
            pages: sanitizedPages,
            pagesCount: sanitizedPages.length,
            contentHash: hash,
            freshUntil,
            staleUntil,
            failReports: 0,
          });
        }
        return sanitizedPages;
      }
      return [];
    } else if (winner.pages.length > 0) {
      const pages = normalizeChapterPageEntries(winner.pages);
      if (pages.length > 0) {
        const sanitizedPages = sanitizeFirestoreData(pages.slice(0, 500));
        const ephemeral = isEphemeralChapterPages(chapterId, sanitizedPages);
        const now = Date.now();
        const freshUntil = now + (ephemeral ? EPHEMERAL_CHAPTER_FRESH_MS : 7 * 24 * 3600 * 1000);
        const staleUntil = now + (ephemeral ? EPHEMERAL_CHAPTER_STALE_MS : 30 * 24 * 3600 * 1000);
        const hash = computeContentHash(sanitizedPages);
        await idbSet({ key: localKey, data: sanitizedPages, freshUntil, staleUntil, contentHash: hash, updatedAt: now });
        if (canAttemptCloudWrite() && !ephemeral) {
          void safeCloudSet('catalog_chapter_pages', chapterKey, {
            chapterId: String(chapterId),
            mangaKey,
            quality,
            pages: sanitizedPages,
            pagesCount: sanitizedPages.length,
            contentHash: hash,
            freshUntil,
            staleUntil,
            failReports: 0,
          });
        }
        return sanitizedPages;
      }
      return [];
    } else {
      const fallbackCloud = await cloudPromise;
      if (isCloudChapterDocFresh(chapterId, fallbackCloud)) {
        return normalizeChapterPageEntries(fallbackCloud!.pages);
      }
      // Last-resort client fallback if live Worker returned empty on a transient error
      try {
        const { handleFrontendFallback } = await import('../utils/frontendFallback');
        const fbRes = await handleFrontendFallback(
          `/api/manga/pages?chapterId=${encodeURIComponent(String(chapterId))}&quality=${quality}`,
        );
        const fbJson = await safeParseJsonResponse(fbRes);
        const fbRaw: ChapterPageEntry[] =
          fbJson?.success && Array.isArray(fbJson.data?.pages) ? fbJson.data.pages : [];
        const fbPages = normalizeChapterPageEntries(fbRaw);
        if (fbPages.length > 0) return fbPages;
      } catch {}
      const staleHit = ramGet<ChapterPageEntry[]>(localKey) || (await idbGet<ChapterPageEntry[]>(localKey));
      if (staleHit?.data?.length) {
        const stalePages = normalizeChapterPageEntries(staleHit.data);
        if (stalePages.length > 0) return stalePages;
      }
      return [];
    }
  }

  let json: any = null;
  try {
    const res = await fetch(
      `/api/manga/pages?chapterId=${encodeURIComponent(String(chapterId))}&quality=${quality}${forceRefresh ? `&_t=${Date.now()}` : ''}`,
      { cache: forceRefresh ? 'no-store' : 'default' },
    );
    json = await safeParseJsonResponse(res);
  } catch {}
  let rawPages: ChapterPageEntry[] = json?.success && Array.isArray(json.data?.pages) ? json.data.pages : [];
  let pages = normalizeChapterPageEntries(rawPages);
  if (pages.length === 0) {
    try {
      const { handleFrontendFallback } = await import('../utils/frontendFallback');
      const fbRes = await handleFrontendFallback(
        `/api/manga/pages?chapterId=${encodeURIComponent(String(chapterId))}&quality=${quality}`,
      );
      const fbJson = await safeParseJsonResponse(fbRes);
      rawPages = fbJson?.success && Array.isArray(fbJson.data?.pages) ? fbJson.data.pages : [];
      pages = normalizeChapterPageEntries(rawPages);
    } catch {}
  }
  if (pages.length === 0) {
    const prevLocal = ramGet<ChapterPageEntry[]>(localKey) || (await idbGet<ChapterPageEntry[]>(localKey));
    if (prevLocal?.data?.length) {
      const prevPages = normalizeChapterPageEntries(prevLocal.data);
      if (prevPages.length > 0) return prevPages;
    }
    return [];
  }

  const sanitizedPages = sanitizeFirestoreData(pages.slice(0, 500));
  const ephemeral = isEphemeralChapterPages(chapterId, sanitizedPages);
  const now = Date.now();
  const freshUntil = now + (ephemeral ? EPHEMERAL_CHAPTER_FRESH_MS : 7 * 24 * 3600 * 1000);
  const staleUntil = now + (ephemeral ? EPHEMERAL_CHAPTER_STALE_MS : 30 * 24 * 3600 * 1000);
  const hash = computeContentHash(sanitizedPages);

  await idbSet({
    key: localKey,
    data: sanitizedPages,
    freshUntil,
    staleUntil,
    contentHash: hash,
    updatedAt: now,
  });

  if (canAttemptCloudWrite() && !ephemeral) {
    void safeCloudSet('catalog_chapter_pages', chapterKey, {
      chapterKey,
      mangaKey,
      pages: sanitizedPages,
      pagesCount: sanitizedPages.length,
      source: String(json?.data?.source || (chapterId.startsWith('azora::') ? 'azoramoon' : 'mangadex')).slice(0, 60),
      contentHash: hash,
      freshUntil,
      staleUntil,
      failReports: 0,
    });
  }

  return sanitizedPages;
}

export async function tryReadChapterPagesCacheOrCloud(
  chapterId: string,
  quality: 'high' | 'saver' = 'high',
): Promise<ChapterPageEntry[] | null> {
  if (!chapterId) return null;
  const chapterKey = toCanonicalKey('chv2', `${chapterId}_${quality}`);
  const localKey = `chpages_v2:${chapterKey}`;

  const localHit = ramGet<ChapterPageEntry[]>(localKey) || (await idbGet<ChapterPageEntry[]>(localKey));
  if (localHit?.data?.length && Date.now() < localHit.freshUntil) {
    const normalizedLocal = normalizeChapterPageEntries(localHit.data);
    const expiredEphemeral =
      isEphemeralChapterPages(chapterId, normalizedLocal) &&
      Date.now() - Number(localHit.updatedAt || 0) > EPHEMERAL_CHAPTER_FRESH_MS;
    if (normalizedLocal.length > 0 && !expiredEphemeral) {
      return normalizedLocal;
    }
  }

  const cloudDoc = await safeCloudGetFast('catalog_chapter_pages', chapterKey, 300);
  if (isCloudChapterDocFresh(chapterId, cloudDoc)) {
    const normalizedPages = normalizeChapterPageEntries(cloudDoc!.pages);
    const ephemeral = isEphemeralChapterPages(chapterId, normalizedPages);
    const now = Date.now();
    const freshUntil = ephemeral
      ? now + EPHEMERAL_CHAPTER_FRESH_MS
      : Number(cloudDoc!.freshUntil) || now + 7 * 24 * 3600 * 1000;
    const staleUntil = ephemeral
      ? now + EPHEMERAL_CHAPTER_STALE_MS
      : Number(cloudDoc!.staleUntil) || now + 30 * 24 * 3600 * 1000;
    await idbSet({
      key: localKey,
      data: normalizedPages,
      freshUntil,
      staleUntil,
      contentHash: String(cloudDoc!.contentHash || ''),
      updatedAt: now,
    });
    return normalizedPages;
  }

  return null;
}

export async function cacheResolvedChapterPages(
  chapterId: string,
  mangaId: string | undefined,
  quality: 'high' | 'saver',
  pages: ChapterPageEntry[],
  sourceName?: string,
): Promise<void> {
  if (!chapterId || !Array.isArray(pages) || pages.length === 0) return;
  const chapterKey = toCanonicalKey('chv2', `${chapterId}_${quality}`);
  const mangaKey = toCanonicalKey('mangav2', mangaId || 'unknown');
  const localKey = `chpages_v2:${chapterKey}`;

  const normalized = normalizeChapterPageEntries(pages);
  if (normalized.length === 0) return;
  const sanitizedPages = sanitizeFirestoreData(normalized.slice(0, 500));
  const ephemeral = isEphemeralChapterPages(chapterId, sanitizedPages);

  const now = Date.now();
  const freshUntil = now + (ephemeral ? EPHEMERAL_CHAPTER_FRESH_MS : 7 * 24 * 3600 * 1000);
  const staleUntil = now + (ephemeral ? EPHEMERAL_CHAPTER_STALE_MS : 30 * 24 * 3600 * 1000);
  const hash = computeContentHash(sanitizedPages);

  await idbSet({
    key: localKey,
    data: sanitizedPages,
    freshUntil,
    staleUntil,
    contentHash: hash,
    updatedAt: now,
  });

  if (canAttemptCloudWrite() && !ephemeral) {
    void safeCloudSet('catalog_chapter_pages', chapterKey, {
      chapterKey,
      mangaKey,
      pages: sanitizedPages,
      pagesCount: sanitizedPages.length,
      source: String(sourceName || (chapterId.startsWith('azora::') ? 'azoramoon' : 'mangadex')).slice(0, 60),
      contentHash: hash,
      freshUntil,
      staleUntil,
      failReports: 0,
    });
  }
}

export async function reportBrokenChapterPages(
  chapterId: string,
  quality: 'high' | 'saver' = 'high',
): Promise<void> {
  if (!chapterId) return;
  const chapterKey = toCanonicalKey('chv2', `${chapterId}_${quality}`);
  await idbDelete(`chpages_v2:${chapterKey}`);
  const existing = await safeCloudGet('catalog_chapter_pages', chapterKey);
  if (existing) {
    await safeCloudReportFail('catalog_chapter_pages', chapterKey, Number(existing.failReports || 0));
  }
}

// ============================================================================
// Domain 5: Crowd-Scored Episode Server Intelligence (`server_intelligence`)
// ============================================================================
function extractHostKey(urlOrName: string): string {
  try {
    const u = new URL(urlOrName);
    return u.hostname.replace(/^www\./, '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
  } catch {
    return String(urlOrName || 'srv').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48) || 'srv';
  }
}

export function getPreferredServerHost(): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(PREF_SERVER_KEY) : null;
  } catch {
    return null;
  }
}

export function setPreferredServerHost(url: string): void {
  try {
    if (typeof localStorage !== 'undefined' && url) {
      localStorage.setItem(PREF_SERVER_KEY, extractHostKey(url));
    }
  } catch {}
}

function isMultiQualityWatchServer(srv: any): boolean {
  if (!srv || srv.category === 'download') return false;
  const h = `${srv.serverName || ''} ${srv.url || ''}`.toLowerCase();
  return (
    h.includes('vk video') ||
    h.includes('vk.com') ||
    h.includes('vkvideo') ||
    h.includes('ok.ru') ||
    h.includes('dailymotion') ||
    h.includes('videa') ||
    h.includes('megamax') ||
    h.includes('share4max')
  );
}

function getBaseServerPriority(srv: any): number {
  const n = (srv?.serverName || '').toLowerCase();
  const u = (srv?.url || '').toLowerCase();
  if (isDeadLegacyHostUrl(u)) return -50;
  if (n.includes('vk') || u.includes('vk.com') || u.includes('vkvideo')) return 35;
  if (n.includes('مشغل مباشر s1')) return 33;
  if (n.includes('مشغل مباشر') || n.includes('مشغل سحابي') || u.includes('o4zpxow') || u.includes('nku67qv') || u.includes('anime4up-s')) return 31;
  if (n.includes('megamax') || u.includes('megamax') || u.includes('share4max')) return 29;
  if (n.includes('videa') || u.includes('videa.hu')) return 28;
  if (n.includes('dailymotion') || u.includes('dailymotion.com')) return 26;
  if (n.includes('ok.ru') || u.includes('ok.ru')) return 22;
  if (n.includes('mega') && !n.includes('megamax')) return 12;
  if (n.includes('sendvid') || u.includes('sendvid')) return 10;
  if (n.includes('mp4upload') || u.includes('mp4upload')) return 8;
  if (n.includes('drive') || u.includes('drive.google')) return 6;
  return 0;
}

function rankServersByIntelligence(servers: any[], scores: Record<string, { ok: number; fail: number }>): any[] {
  const prefHost = getPreferredServerHost();
  return [...servers]
    .filter((s) => s && s.url && !isDeadLegacyHostUrl(String(s.url)))
    .map((s) => (isMultiQualityWatchServer(s) ? { ...s, quality: 'multi' } : s))
    .sort((a, b) => {
      const hostA = extractHostKey(a?.url || a?.serverName || '');
      const hostB = extractHostKey(b?.url || b?.serverName || '');
      const prefBoostA = prefHost && hostA === prefHost ? 12 : 0;
      const prefBoostB = prefHost && hostB === prefHost ? 12 : 0;
      const scA = scores[hostA];
      const scB = scores[hostB];
      const netA = (scA ? scA.ok * 2 - scA.fail * 4 : 0) + prefBoostA + getBaseServerPriority(a);
      const netB = (scB ? scB.ok * 2 - scB.fail * 4 : 0) + prefBoostB + getBaseServerPriority(b);
      return netB - netA;
    });
}

export interface ServerLookupParams {
  url: string;
  animeId?: string | number;
  animeTitle?: string;
  englishTitle?: string;
  romajiTitle?: string;
  okanimeSlug?: string;
  seasonNumber?: number;
  episodeNum?: string | number;
}

function buildEpisodeServerKeys(params: ServerLookupParams) {
  const rawEpKey = `${params.animeId || 'unknown'}_s${params.seasonNumber || 1}_ep${params.episodeNum || params.url || '1'}`;
  const epKey = toCanonicalKey('epv13', rawEpKey);
  const localKey = `servers_v13:${epKey}`;
  return { epKey, localKey };
}

function hasReliableModernServerInList(servers: any[]): boolean {
  if (!Array.isArray(servers)) return false;
  return servers.some((s) => {
    if (!s || s.category === 'download' || !s.url) return false;
    if (isDeadLegacyHostUrl(String(s.url))) return false;
    const h = `${s.serverName || ''} ${s.url || ''}`.toLowerCase();
    if (!h.trim()) return false;
    if (h.includes('sibnet')) return false;
    return true;
  });
}

async function fetchLiveServersDeduped(
  params: ServerLookupParams,
  sourceMode: 'auto' | 'backup',
  epKey: string,
): Promise<any[]> {
  const flightKey = `srv_${sourceMode}:${epKey}`;
  const existing = inFlightRequests.get(flightKey);
  if (existing) return existing;

  const task = (async () => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const abortTimer = controller ? setTimeout(() => controller.abort(), 10500) : null;
    try {
      const res = await fetch('/api/anime/servers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...params, sourceMode }),
        ...(controller ? { signal: controller.signal } : {}),
      });
      const json = await safeParseJsonResponse(res);
      return json?.success && Array.isArray(json.data) ? json.data : [];
    } catch {
      return [];
    } finally {
      if (abortTimer) clearTimeout(abortTimer);
      inFlightRequests.delete(flightKey);
    }
  })();

  inFlightRequests.set(flightKey, task);
  return task;
}

export async function getEpisodeServersWithCloud(
  params: ServerLookupParams,
  options?: {
    forceRefresh?: boolean;
    onData?: (servers: any[], source: 'ram' | 'idb' | 'cloud' | 'live') => void;
  },
): Promise<any[]> {
  const { epKey, localKey } = buildEpisodeServerKeys(params);
  const force = options?.forceRefresh === true;

  if (!force) {
    const localHit = ramGet<any[]>(localKey) || (await idbGet<any[]>(localKey));
    const localHasWatch = Array.isArray(localHit?.data) && localHit.data.some((s: any) => s && s.category !== 'download');
    const localHasModern = Array.isArray(localHit?.data) && hasReliableModernServerInList(localHit.data);
    if (localHit?.data?.length && localHasWatch && localHasModern) {
      options?.onData?.(localHit.data, ramCatalog.has(localKey) ? 'ram' : 'idb');
      if (Date.now() < localHit.freshUntil) return localHit.data;
    }

    // Parallel race between Firestore server_intelligence and live /api/anime/servers
    const cloudPromise = safeCloudGetFast('server_intelligence', epKey, 500).catch(() => null);
    const livePromise = fetchLiveServersDeduped(params, 'auto', epKey);

    const winner = await Promise.race([
      cloudPromise.then((doc) => ({ kind: 'cloud' as const, doc })),
      livePromise.then((list) => ({ kind: 'live' as const, list })),
    ]);

    if (winner.kind === 'cloud') {
      const cloudDoc = winner.doc;
      if (
        cloudDoc &&
        Array.isArray(cloudDoc.servers) &&
        cloudDoc.servers.length > 0 &&
        Number(cloudDoc.failReports || 0) < 3
      ) {
        const now = Date.now();
        const freshUntil = Number(cloudDoc.freshUntil) || now + 4 * 3600 * 1000;
        const staleUntil = Number(cloudDoc.staleUntil) || now + 24 * 3600 * 1000;
        const ranked = rankServersByIntelligence(cloudDoc.servers, cloudDoc.scores || {});
        const cloudHasWatch = ranked.some((s: any) => s && s.category !== 'download');
        const cloudHasModern = hasReliableModernServerInList(ranked);
        if (cloudHasWatch && cloudHasModern) {
          await idbSet({
            key: localKey,
            data: ranked,
            freshUntil,
            staleUntil,
            contentHash: String(cloudDoc.contentHash || ''),
            updatedAt: now,
          });
          options?.onData?.(ranked, 'cloud');
          if (now < freshUntil && Number(cloudDoc.failReports || 0) === 0) {
            return ranked;
          }
        }
      }
      const list = await livePromise;
      if (list.length === 0) return [];
      const sanitizedServers = sanitizeFirestoreData(list.slice(0, 40));
      const now = Date.now();
      const freshUntil = now + 4 * 3600 * 1000;
      const staleUntil = now + 24 * 3600 * 1000;
      const ranked = rankServersByIntelligence(sanitizedServers, {});
      const hash = computeContentHash(sanitizedServers);
      if (hasReliableModernServerInList(ranked)) {
        await idbSet({ key: localKey, data: ranked, freshUntil, staleUntil, contentHash: hash, updatedAt: now });
      }
      options?.onData?.(ranked, 'live');
      if (canAttemptCloudWrite() && hasReliableModernServerInList(sanitizedServers)) {
        void safeCloudSet('server_intelligence', epKey, {
          epKey,
          servers: sanitizedServers,
          serversCount: sanitizedServers.length,
          scores: {},
          contentHash: hash,
          freshUntil,
          staleUntil,
          failReports: 0,
        });
      }
      return ranked;
    } else {
      const list = winner.list;
      if (list.length > 0) {
        const sanitizedServers = sanitizeFirestoreData(list.slice(0, 40));
        const now = Date.now();
        const freshUntil = now + 4 * 3600 * 1000;
        const staleUntil = now + 24 * 3600 * 1000;
        const ranked = rankServersByIntelligence(sanitizedServers, {});
        const hash = computeContentHash(sanitizedServers);
        if (hasReliableModernServerInList(ranked)) {
          await idbSet({ key: localKey, data: ranked, freshUntil, staleUntil, contentHash: hash, updatedAt: now });
        }
        options?.onData?.(ranked, 'live');
        if (canAttemptCloudWrite() && hasReliableModernServerInList(sanitizedServers)) {
          void safeCloudSet('server_intelligence', epKey, {
            epKey,
            servers: sanitizedServers,
            serversCount: sanitizedServers.length,
            scores: {},
            contentHash: hash,
            freshUntil,
            staleUntil,
            failReports: 0,
          });
        }
        return ranked;
      }
      const cloudDoc = await cloudPromise;
      if (cloudDoc && Array.isArray(cloudDoc.servers) && cloudDoc.servers.length > 0) {
        const ranked = rankServersByIntelligence(cloudDoc.servers, cloudDoc.scores || {});
        if (ranked.length > 0) {
          options?.onData?.(ranked, 'cloud');
          return ranked;
        }
      }
      return [];
    }
  }

  const list = await fetchLiveServersDeduped(params, 'auto', epKey);
  if (list.length === 0) return [];

  const sanitizedServers = sanitizeFirestoreData(list.slice(0, 40));
  const now = Date.now();
  const freshUntil = now + 4 * 3600 * 1000;
  const staleUntil = now + 24 * 3600 * 1000;
  const ranked = rankServersByIntelligence(sanitizedServers, {});
  const hash = computeContentHash(sanitizedServers);

  if (hasReliableModernServerInList(ranked)) {
    await idbSet({
      key: localKey,
      data: ranked,
      freshUntil,
      staleUntil,
      contentHash: hash,
      updatedAt: now,
    });
  }
  options?.onData?.(ranked, 'live');

  if (canAttemptCloudWrite() && hasReliableModernServerInList(sanitizedServers)) {
    void safeCloudSet('server_intelligence', epKey, {
      epKey,
      servers: sanitizedServers,
      serversCount: sanitizedServers.length,
      scores: {},
      contentHash: hash,
      freshUntil,
      staleUntil,
      failReports: 0,
    });
  }

  return ranked;
}

export const PROGRESSIVE_SERVER_SOURCES = [
  'primary',
  'anime4up',
  'animenest',
  'ristoanime',
  'egydead',
  'shahiid',
  'animetna',
] as const;

export interface ProgressiveServerChunkInfo {
  source: string;
  addedCount: number;
  completedSources: number;
  totalSources: number;
}

/**
 * Queries every anime source independently in parallel and emits merged servers
 * immediately as each source resolves, so the user sees and plays the first server
 * without waiting for slower sources to finish.
 */
export async function getEpisodeServersProgressive(
  params: ServerLookupParams,
  options?: {
    forceRefresh?: boolean;
    includeGlobal?: boolean;
    signal?: AbortSignal;
    onUpdate?: (mergedServers: any[], info: ProgressiveServerChunkInfo) => void;
  },
): Promise<any[]> {
  const { epKey, localKey } = buildEpisodeServerKeys(params);
  const force = options?.forceRefresh === true;
  const mergedMap = new Map<string, any>();

  const mergeAndRank = (incoming: any[]): { merged: any[]; addedCount: number } => {
    let addedCount = 0;
    for (const s of incoming || []) {
      if (!s || !s.url) continue;
      const u = String(s.url).trim();
      if (!u || isDeadLegacyHostUrl(u)) continue;
      const key = `${s.category === 'download' ? 'd' : 'w'}:${u}`;
      if (!mergedMap.has(key)) {
        mergedMap.set(key, s);
        addedCount++;
      }
    }
    const ranked = rankServersByIntelligence(Array.from(mergedMap.values()), {});
    return { merged: ranked, addedCount };
  };

  if (!force) {
    const localHit = ramGet<any[]>(localKey) || (await idbGet<any[]>(localKey));
    if (localHit?.data?.length && hasReliableModernServerInList(localHit.data)) {
      const { merged, addedCount } = mergeAndRank(localHit.data);
      if (merged.length > 0) {
        options?.onUpdate?.(merged, {
          source: 'cache',
          addedCount,
          completedSources: 0,
          totalSources: PROGRESSIVE_SERVER_SOURCES.length,
        });
        if (Date.now() < localHit.freshUntil) {
          return merged;
        }
      }
    }
  }

  const sourcesList: string[] = [...PROGRESSIVE_SERVER_SOURCES];
  if (options?.includeGlobal) {
    sourcesList.push('global');
  }
  const totalSources = sourcesList.length;
  let completedSources = 0;

  const cloudTask = !force
    ? safeCloudGetFast('server_intelligence', epKey, 650)
        .then((cloudDoc) => {
          if (
            options?.signal?.aborted ||
            !cloudDoc ||
            !Array.isArray(cloudDoc.servers) ||
            cloudDoc.servers.length === 0 ||
            Number(cloudDoc.failReports || 0) >= 3
          ) {
            return;
          }
          const rankedCloud = rankServersByIntelligence(cloudDoc.servers, cloudDoc.scores || {});
          const { merged, addedCount } = mergeAndRank(rankedCloud);
          if (addedCount > 0) {
            options?.onUpdate?.(merged, {
              source: 'cloud',
              addedCount,
              completedSources,
              totalSources,
            });
          }
        })
        .catch(() => {})
    : Promise.resolve();

  const sourceTasks = sourcesList.map((src) => {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = ctrl ? setTimeout(() => ctrl.abort(), src === 'primary' ? 6500 : 10500) : null;
    const onParentAbort = () => {
      try { ctrl?.abort(); } catch {}
    };
    if (options?.signal) {
      if (options.signal.aborted) onParentAbort();
      else options.signal.addEventListener('abort', onParentAbort, { once: true });
    }
    return fetch('/api/anime/servers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...params, sourceMode: 'auto', onlySource: src }),
      ...(ctrl ? { signal: ctrl.signal } : {}),
    })
      .then((res) => safeParseJsonResponse(res))
      .then((json) => {
        if (options?.signal?.aborted) return;
        const list = json?.success && Array.isArray(json.data) ? json.data : [];
        if (list.length > 0) {
          const { merged, addedCount } = mergeAndRank(list);
          if (addedCount > 0) {
            options?.onUpdate?.(merged, {
              source: src,
              addedCount,
              completedSources: completedSources + 1,
              totalSources,
            });
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        if (timeoutId) clearTimeout(timeoutId);
        if (options?.signal) {
          try { options.signal.removeEventListener('abort', onParentAbort); } catch {}
        }
        completedSources++;
        if (!options?.signal?.aborted) {
          const currentMerged = rankServersByIntelligence(Array.from(mergedMap.values()), {});
          options?.onUpdate?.(currentMerged, {
            source: src,
            addedCount: 0,
            completedSources,
            totalSources,
          });
        }
      });
  });

  await Promise.allSettled([cloudTask, ...sourceTasks]);

  const finalMerged = rankServersByIntelligence(Array.from(mergedMap.values()), {});
  if (finalMerged.length > 0 && !options?.signal?.aborted) {
    const sanitized = sanitizeFirestoreData(finalMerged.slice(0, 60));
    const now = Date.now();
    const freshUntil = now + 4 * 3600 * 1000;
    const staleUntil = now + 24 * 3600 * 1000;
    const hash = computeContentHash(sanitized);
    if (hasReliableModernServerInList(finalMerged)) {
      await idbSet({
        key: localKey,
        data: finalMerged,
        freshUntil,
        staleUntil,
        contentHash: hash,
        updatedAt: now,
      });
    }
    if (canAttemptCloudWrite() && hasReliableModernServerInList(sanitized)) {
      void safeCloudSet('server_intelligence', epKey, {
        epKey,
        servers: sanitized.slice(0, 40),
        serversCount: sanitized.length,
        scores: {},
        contentHash: hash,
        freshUntil,
        staleUntil,
        failReports: 0,
      });
    }
  }
  return finalMerged;
}

export interface BackupServersMeta {
  sourcesChecked: number;
  sourcesWithResults: number;
  circuitSkipped: number;
  timedOutCount: number;
}

export async function fetchBackupEpisodeServersWithMeta(
  params: ServerLookupParams,
): Promise<{ servers: any[]; meta: BackupServersMeta | null }> {
  const { epKey, localKey } = buildEpisodeServerKeys(params);
  let list: any[] = [];
  let meta: BackupServersMeta | null = null;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const abortTimer = controller ? setTimeout(() => controller.abort(), 11500) : null;
  try {
    const res = await fetch('/api/anime/servers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...params, sourceMode: 'backup' }),
      ...(controller ? { signal: controller.signal } : {}),
    });
    const json = await safeParseJsonResponse(res);
    if (json?.success && Array.isArray(json.data)) {
      list = json.data;
    }
    if (json?.meta && typeof json.meta === 'object') {
      meta = {
        sourcesChecked: Number(json.meta.sourcesChecked || 0),
        sourcesWithResults: Number(json.meta.sourcesWithResults || 0),
        circuitSkipped: Number(json.meta.circuitSkipped || 0),
        timedOutCount: Number(json.meta.timedOutCount || 0),
      };
    }
  } catch {
    return { servers: [], meta: null };
  } finally {
    if (abortTimer) clearTimeout(abortTimer);
  }
  if (list.length === 0) return { servers: [], meta };

  const sanitizedServers = sanitizeFirestoreData(list.slice(0, 30));
  const ranked = rankServersByIntelligence(sanitizedServers, {});

  // Merge backup servers into local RAM/IDB cache if an auto cache exists, without clobbering existing servers
  const existingHit = ramGet<any[]>(localKey) || (await idbGet<any[]>(localKey));
  if (existingHit?.data?.length) {
    const mergedMap = new Map<string, any>();
    for (const s of [...existingHit.data, ...ranked]) {
      if (s?.url && !mergedMap.has(String(s.url))) {
        mergedMap.set(String(s.url), s);
      }
    }
    const merged = Array.from(mergedMap.values());
    const now = Date.now();
    await idbSet({
      key: localKey,
      data: merged,
      freshUntil: existingHit.freshUntil || now + 4 * 3600 * 1000,
      staleUntil: existingHit.staleUntil || now + 24 * 3600 * 1000,
      contentHash: computeContentHash(merged),
      updatedAt: now,
    });
  }

  return { servers: ranked, meta };
}

export async function fetchBackupEpisodeServers(
  params: ServerLookupParams,
): Promise<any[]> {
  const { servers } = await fetchBackupEpisodeServersWithMeta(params);
  return servers;
}

export async function extractStreamWithCache(
  rawUrl: string,
  signal?: AbortSignal,
): Promise<any | null> {
  const cleanUrl = String(rawUrl || '').trim();
  if (!cleanUrl) return null;
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const cached = extractStreamRamCache.get(cleanUrl);
  if (cached) {
    if (Date.now() < cached.expiresAt) {
      extractStreamRamCache.delete(cleanUrl);
      extractStreamRamCache.set(cleanUrl, cached);
      return cached.data;
    }
    extractStreamRamCache.delete(cleanUrl);
  }

  let sharedPromise = extractStreamInFlight.get(cleanUrl);
  if (!sharedPromise) {
    sharedPromise = (async () => {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 9500) : null;
      try {
        const res = await fetch(resolveApiUrl('/api/anime/extract'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: cleanUrl }),
          ...(controller ? { signal: controller.signal } : {}),
        });
        const json = await safeParseJsonResponse(res);
        if (
          json?.success &&
          !json?.isDead &&
          !json?.data?.isDead &&
          typeof json?.data?.directUrl === 'string' &&
          json.data.directUrl.trim().length > 0
        ) {
          if (extractStreamRamCache.size >= 150) {
            const oldestKey = extractStreamRamCache.keys().next().value;
            if (oldestKey) extractStreamRamCache.delete(oldestKey);
          }
          extractStreamRamCache.set(cleanUrl, {
            data: json,
            expiresAt: Date.now() + EXTRACT_STREAM_CACHE_TTL_MS,
          });
        }
        return json;
      } finally {
        if (timer) clearTimeout(timer);
        extractStreamInFlight.delete(cleanUrl);
      }
    })();
    extractStreamInFlight.set(cleanUrl, sharedPromise);
  }

  return awaitPromiseWithOptionalSignal(sharedPromise, signal);
}

export async function prefetchEpisodeServers(
  params: ServerLookupParams,
): Promise<void> {
  if (!params || (!params.url && !params.animeTitle && !params.animeId)) return;
  try {
    let resolvedServers = await tryReadEpisodeServersCacheOrCloud(params);
    if (!resolvedServers || resolvedServers.length === 0) {
      const { epKey } = buildEpisodeServerKeys(params);
      const list = await fetchLiveServersDeduped(params, 'auto', epKey);
      if (Array.isArray(list) && list.length > 0) {
        await cacheResolvedEpisodeServers(params, list);
        resolvedServers = rankServersByIntelligence(list, {});
      }
    }

    if (Array.isArray(resolvedServers) && resolvedServers.length > 0) {
      const firstExtractableWatch = resolvedServers.find(
        (s: any) => s && s.category !== 'download' && s.url && isExtractableWatchUrlClient(String(s.url)),
      );
      if (firstExtractableWatch?.url) {
        void extractStreamWithCache(String(firstExtractableWatch.url)).catch(() => {});
      }
    }
  } catch {
    // Silent background prefetch
  }
}

export async function tryReadEpisodeServersCacheOrCloud(
  params: ServerLookupParams,
): Promise<any[] | null> {
  const { epKey, localKey } = buildEpisodeServerKeys(params);

  const localHit = ramGet<any[]>(localKey) || (await idbGet<any[]>(localKey));
  if (
    localHit?.data?.length &&
    hasReliableModernServerInList(localHit.data) &&
    Date.now() < localHit.freshUntil
  ) {
    return localHit.data;
  }

  const cloudDoc = await safeCloudGetFast('server_intelligence', epKey, 300);
  if (
    cloudDoc &&
    Array.isArray(cloudDoc.servers) &&
    cloudDoc.servers.length > 0 &&
    Number(cloudDoc.failReports || 0) < 3
  ) {
    const now = Date.now();
    const freshUntil = Number(cloudDoc.freshUntil) || now + 4 * 3600 * 1000;
    const staleUntil = Number(cloudDoc.staleUntil) || now + 24 * 3600 * 1000;
    const ranked = rankServersByIntelligence(cloudDoc.servers, cloudDoc.scores || {});
    if (!hasReliableModernServerInList(ranked)) {
      return null;
    }
    await idbSet({
      key: localKey,
      data: ranked,
      freshUntil,
      staleUntil,
      contentHash: String(cloudDoc.contentHash || ''),
      updatedAt: now,
    });
    if (now < freshUntil && Number(cloudDoc.failReports || 0) === 0) {
      return ranked;
    }
  }

  return null;
}

export async function cacheResolvedEpisodeServers(
  params: ServerLookupParams,
  servers: any[],
): Promise<void> {
  if (!Array.isArray(servers) || servers.length === 0) return;
  const { epKey, localKey } = buildEpisodeServerKeys(params);

  const sanitizedServers = sanitizeFirestoreData(servers.slice(0, 40));
  if (!hasReliableModernServerInList(sanitizedServers)) return;
  const now = Date.now();
  const freshUntil = now + 4 * 3600 * 1000;
  const staleUntil = now + 24 * 3600 * 1000;
  const ranked = rankServersByIntelligence(sanitizedServers, {});
  const hash = computeContentHash(sanitizedServers);

  await idbSet({
    key: localKey,
    data: ranked,
    freshUntil,
    staleUntil,
    contentHash: hash,
    updatedAt: now,
  });

  if (canAttemptCloudWrite()) {
    void safeCloudSet('server_intelligence', epKey, {
      epKey,
      servers: sanitizedServers,
      serversCount: sanitizedServers.length,
      scores: {},
      contentHash: hash,
      freshUntil,
      staleUntil,
      failReports: 0,
    });
  }
}

export async function invalidateEpisodeServersCache(
  params: ServerLookupParams,
): Promise<void> {
  const { epKey, localKey } = buildEpisodeServerKeys(params);
  ramCatalog.delete(localKey);
  inFlightRequests.delete(`srv_auto:${epKey}`);
  const database = await openCatalogDb();
  if (database) {
    try {
      const tx = database.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(localKey);
    } catch {}
  }
}

export async function recordServerOutcome(
  params: ServerLookupParams,
  serverUrl: string,
  success: boolean,
): Promise<void> {
  if (!serverUrl) return;
  if (success) {
    setPreferredServerHost(serverUrl);
  }
  if (!canAttemptCloudWrite()) return;

  const { epKey } = buildEpisodeServerKeys(params);
  const hostKey = extractHostKey(serverUrl);
  const uid = auth.currentUser?.uid;
  if (!uid) return;

  try {
    const existing = await safeCloudGet('server_intelligence', epKey);
    if (!existing) return;
    const prevScores = existing.scores && typeof existing.scores === 'object' ? { ...existing.scores } : {};
    const cur = prevScores[hostKey] || { ok: 0, fail: 0, updatedAt: Date.now() };
    prevScores[hostKey] = {
      ok: success ? Math.min(5000, Number(cur.ok || 0) + 1) : Number(cur.ok || 0),
      fail: !success ? Math.min(5000, Number(cur.fail || 0) + 1) : Number(cur.fail || 0),
      updatedAt: Date.now(),
    };
    consumeWriteBudget();
    await updateDoc(doc(db, 'server_intelligence', epKey), {
      scores: prevScores,
      ...(!success ? { failReports: Math.min(50, Number(existing.failReports || 0) + 1) } : {}),
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
  } catch (err) {
    reportCloudErrorSilently(err, OperationType.UPDATE, `server_intelligence/${epKey}`);
  }
}

// ============================================================================
// Strictly Device-Only Recent Episodes Service (NEVER touches Firestore)
// ============================================================================
function normalizeRecentList(rawList: any[], prefix = 'recent'): any[] {
  const normalized = (rawList || []).map((ep: any, idx: number) => {
    const rawTitle = String(ep.animeId?.title || ep.title || '').replace(/^\d{1,2}:\d{2}\s+/, '').trim();
    let cleanedTitle = rawTitle.includes(' S') ? rawTitle : cleanAnimeTitle(rawTitle);
    if (!cleanedTitle || cleanedTitle === 'Anime' || isGarbageAnimeBadgeTitle(cleanedTitle)) {
      const linkStr = String(ep.link || ep.animeId?.episodeLink || '');
      if (linkStr) {
        try {
          const seg = decodeURIComponent(linkStr)
            .replace(/^https?:\/\/[^/]+/i, '')
            .split('/')
            .filter(Boolean)
            .pop() || '';
          const fromSlug = cleanAnimeTitle(
            seg.replace(/-(?:ep|episode)-?\d+.*$/i, '').replace(/-\d+$/i, '').replace(/[-_]+/g, ' ').trim(),
          );
          if (fromSlug && fromSlug !== 'Anime' && !isGarbageAnimeBadgeTitle(fromSlug)) {
            cleanedTitle = fromSlug;
          }
        } catch {}
      }
    }
    const extractedEp =
      ep.episodeNumber || ep.episode || rawTitle.match(/الحلقة\s*(\d+)/)?.[1] || '1';
    const rawPoster =
      ep.animeId?.posterUrl || ep.posterUrl || ep.imageUrl || ep.thumbnailUrl || '';
    const posterImg = /^https?:\/\//i.test(String(rawPoster)) && !String(rawPoster).includes('item.poster')
      ? String(rawPoster).replace('/cover/medium/', '/cover/large/')
      : '';
    const rawMalId = String(ep.mal_id || ep.malId || ep.animeId?.mal_id || '');
    const isSuspicious40832 =
      rawMalId === '40832' && !/mukashi|keiba/i.test(`${cleanedTitle} ${ep.link || ''}`);
    const safeMalId = isSuspicious40832 ? undefined : (rawMalId || undefined);
    const safeAniId = isSuspicious40832 ? undefined : (ep.anilistId || ep.animeId?.anilistId || undefined);
    const rawTargetId =
      typeof ep.animeId === 'string'
        ? (isSuspicious40832 ? '' : ep.animeId)
        : (isSuspicious40832 ? '' : ep.animeId?._id) || safeMalId || (safeAniId ? `al-${safeAniId}` : '') || '';
    const animeTargetId =
      rawTargetId && rawTargetId !== 'a4u_ep' && rawTargetId !== 'shahiid_ep'
        ? String(rawTargetId)
        : `search-${cleanedTitle || rawTitle || `${prefix}-${idx}`}`;
    return {
      _id: ep.id || ep._id || `${prefix}-${idx}`,
      mal_id: safeMalId,
      anilistId: safeAniId,
      episodeNumber: extractedEp,
      title: cleanedTitle,
      type: ep.type || ep.animeId?.type || 'TV',
      status: ep.status || ep.animeId?.status || 'يعرض حالياً',
      rating: ep.rating || ep.score || ep.animeId?.rating || ep.animeId?.score || null,
      season: ep.season || ep.animeId?.season || null,
      year: ep.year || ep.releaseYear || ep.animeId?.releaseYear || null,
      link: ep.link || ep.id || '',
      animeId: {
        _id: animeTargetId,
        mal_id: safeMalId,
        anilistId: safeAniId,
        okanimeSlug:
          ep.animeId?.okanimeSlug &&
          ep.animeId.okanimeSlug !== 'a4u_ep' &&
          ep.animeId.okanimeSlug !== 'shahiid_ep'
            ? ep.animeId.okanimeSlug
            : undefined,
        title: cleanedTitle,
        titleAr: cleanedTitle,
        posterUrl: posterImg,
        thumbnailUrl: posterImg,
        episodeLink: ep.link || ep.id || '',
      },
    };
  });
  const deduped: any[] = [];
  const indexByKey = new Map<string, number>();
  for (const item of normalized) {
    const key = String(item?.animeId?.title || item?.title || '')
      .toLowerCase()
      .replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ')
      .trim() || String(item?._id || '');
    const existingIdx = indexByKey.get(key);
    if (existingIdx !== undefined) {
      const existingEp = parseInt(String(deduped[existingIdx]?.episodeNumber || 0), 10) || 0;
      const incomingEp = parseInt(String(item?.episodeNumber || 0), 10) || 0;
      if (incomingEp > existingEp) {
        deduped[existingIdx] = item;
      }
      continue;
    }
    indexByKey.set(key, deduped.length);
    deduped.push(item);
  }
  return deduped;
}

export function isCorruptedRecentState(items: any[]): boolean {
  if (!Array.isArray(items) || items.length === 0) return true;
  let missingPosters = 0;
  for (const item of items) {
    const t = String(item?.animeId?.title || item?.title || '').trim();
    if (
      !t ||
      t.toLowerCase() === 'anime' ||
      isGarbageAnimeBadgeTitle(t) ||
      /^\d{1,2}:\d{2}\s+/.test(t) ||
      /^(?:TV|OVA|ONA|OLA|Movie|Special)(?:[\s·\-:]*\d+(?:\.\d+)?)?$/i.test(t) ||
      /^\d+(?:\.\d+)?$/.test(t)
    ) {
      return true;
    }
    const p = String(item?.animeId?.posterUrl || item?.posterUrl || item?.imageUrl || '');
    if (!/^https?:\/\//i.test(p) || p.includes('item.poster')) {
      missingPosters++;
    }
  }
  return missingPosters >= Math.ceil(items.length * 0.75);
}

export const recentEpisodesLocal = {
  getCached(page = 1): RecentEpisodesDeviceState | null {
    try {
      if (typeof localStorage === 'undefined') return null;
      // Purge older v1/v2/v3 keys automatically if still around
      localStorage.removeItem(`otaku_recent_episodes_device_v1_p${page}`);
      localStorage.removeItem(`otaku_recent_episodes_device_v2_p${page}`);
      localStorage.removeItem(`otaku_recent_episodes_device_v3_p${page}`);
      const raw = localStorage.getItem(`${RECENT_LOCAL_KEY}_p${page}`);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as RecentEpisodesDeviceState;
      if (!parsed || !Array.isArray(parsed.items) || parsed.items.length === 0) return null;
      if (isCorruptedRecentState(parsed.items)) {
        localStorage.removeItem(`${RECENT_LOCAL_KEY}_p${page}`);
        return null;
      }
      indexRecentEpisodeItems(parsed.items);
      return parsed;
    } catch {
      return null;
    }
  },

  saveCached(page: number, items: any[], hasNext: boolean): RecentEpisodesDeviceState {
    const state: RecentEpisodesDeviceState = {
      items,
      hasNext,
      fetchedAt: Date.now(),
    };
    indexRecentEpisodeItems(items);
    try {
      if (
        typeof localStorage !== 'undefined' &&
        page <= 3 &&
        items.length > 0 &&
        !isCorruptedRecentState(items)
      ) {
        localStorage.setItem(`${RECENT_LOCAL_KEY}_p${page}`, JSON.stringify(state));
      }
    } catch {}
    return state;
  },

  async refreshFromLive(page = 1, bypass = true): Promise<RecentEpisodesDeviceState | null> {
    const safePage = Math.max(1, page);
    const ts = Date.now();
    const qs = new URLSearchParams({ page: String(safePage) });
    if (bypass) {
      qs.set('bypass', 'true');
      qs.set('_t', String(ts));
    }

    const validateAndFormat = (json: any, rejectKitsuFallback = true): RecentEpisodesDeviceState | null => {
      if (!json?.success || !Array.isArray(json.data) || json.data.length === 0) return null;
      if (rejectKitsuFallback && json?.source === 'kitsu-fallback') return null;
      if (isCorruptedRecentState(json.data)) return null;
      const formatted = normalizeRecentList(json.data, `recent-p${safePage}-${ts}`);
      if (isCorruptedRecentState(formatted)) return null;
      const hasNext = typeof json.hasNext === 'boolean' ? json.hasNext : formatted.length >= 10;
      if (json?.source === 'kitsu-fallback') {
        return { items: formatted, hasNext, fetchedAt: Date.now() };
      }
      return this.saveCached(safePage, formatted, hasNext);
    };

    let kitsuFallbackCandidate: RecentEpisodesDeviceState | null = null;

    try {
      const r = await fetch(
        `/api/anime/recent?${qs.toString()}`,
        bypass
          ? { cache: 'no-store', headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' } }
          : undefined,
      );
      if (r.ok) {
        const json = await safeParseJsonResponse(r);
        const valid = validateAndFormat(json, true);
        if (valid) return valid;
        if (json?.source === 'kitsu-fallback') {
          kitsuFallbackCandidate = validateAndFormat(json, false);
        }
      }
    } catch {}

    // Direct client/edge rescue (now tries direct AniList in ~400ms on APK)
    try {
      const { handleFrontendFallback } = await import('../utils/frontendFallback');
      const fbRes = await handleFrontendFallback(`/api/anime/recent?page=${safePage}`);
      if (fbRes && fbRes.ok) {
        const fbJson = await safeParseJsonResponse(fbRes);
        const validFb = validateAndFormat(fbJson, true);
        if (validFb) return validFb;
      }
    } catch {}

    // Never leave the screen blank/errored if Cloudflare returned a valid non-primary fallback list
    return this.getCached(safePage) || kitsuFallbackCandidate || null;
  },

  formatRelativeTimeAr(fetchedAt?: number | null): string {
    if (!fetchedAt) return 'منذ لحظات';
    const diffSec = Math.max(0, Math.floor((Date.now() - fetchedAt) / 1000));
    if (diffSec < 45) return 'منذ لحظات';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `منذ ${diffMin} د`;
    const diffHrs = Math.floor(diffMin / 60);
    if (diffHrs < 24) return `منذ ${diffHrs} س`;
    const diffDays = Math.floor(diffHrs / 24);
    return `منذ ${diffDays} ي`;
  },
};

/**
 * Phase-2 bridge helper: maps user list/progress IDs onto unified cloud catalog document keys
 * without changing existing user entry Firestore document rules.
 */
export function resolveCanonicalId(type: 'anime' | 'manga', rawId: string | number): string {
  return toCanonicalKey(type, rawId);
}

export const cloudCatalogService = {
  toCanonicalKey,
  resolveCanonicalId,
  rememberWorkPreview,
  getWorkPreview,
  rememberAnimeSlugHint,
  getAnimeSlugHint,
  getRecentEpisodeTitleForAnime,
  rememberMangaHint,
  rememberMangaHintsBatch,
  getMangaHint,
  peekBundleRam,
  getBundleWithCloud,
  getAnimeDetailsWithCloud,
  updateCachedAnimeSynopsis,
  getMangaWithCloud,
  getMangaChaptersOnlyWithCloud,
  getChapterPagesWithCloud,
  tryReadChapterPagesCacheOrCloud,
  cacheResolvedChapterPages,
  reportBrokenChapterPages,
  getEpisodeServersWithCloud,
  getEpisodeServersProgressive,
  fetchBackupEpisodeServers,
  fetchBackupEpisodeServersWithMeta,
  prefetchEpisodeServers,
  extractStreamWithCache,
  tryReadEpisodeServersCacheOrCloud,
  cacheResolvedEpisodeServers,
  invalidateEpisodeServersCache,
  setPreferredServerHost,
  getPreferredServerHost,
  recordServerOutcome,
  recentEpisodesLocal,
  pruneExpiredDeviceCatalog,
  clearLocalDeviceCatalog: async () => {
    ramCatalog.clear();
    inFlightRequests.clear();
    extractStreamRamCache.clear();
    extractStreamInFlight.clear();
    const database = await openCatalogDb();
    if (database) {
      try {
        await new Promise<void>((resolve) => {
          const tx = database.transaction(IDB_STORE, 'readwrite');
          tx.objectStore(IDB_STORE).clear();
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
          tx.onabort = () => resolve();
        });
      } catch {}
    }
  },
  clearAllLocalAndRecentCaches: async () => {
    await cloudCatalogService.clearLocalDeviceCatalog();
    try {
      if (typeof localStorage !== 'undefined') {
        const toRemove: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (
            k &&
            (k.startsWith('otaku_recent_episodes_device_') ||
              k.startsWith('otaku_cloud_') ||
              k.startsWith('otaku_pref_server_host_'))
          ) {
            toRemove.push(k);
          }
        }
        toRemove.forEach((k) => {
          try {
            localStorage.removeItem(k);
          } catch {}
        });
      }
    } catch {}
  },
};
