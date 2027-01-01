// Cross-Source Persistent ID Mapping Service
// Links canonical internal keys with AniList IDs, MAL IDs, MangaDex UUIDs, and Arabic source slugs
// Uses RAM + IndexedDB + localStorage fallback for zero-latency cross-source resolution.
import { isStrictTitleIdentityMatch } from '../utils/serverCoordination';

export interface CrossSourceIdRecord {
  canonicalKey: string;
  mediaType: 'anime' | 'manga';
  anilistId?: number;
  malId?: number;
  mangadexId?: string;
  title?: string;
  englishTitle?: string;
  romajiTitle?: string;
  arabicTitle?: string;
  slugs: Record<string, string>;
  updatedAt: number;
}

const IDB_MAP_NAME = 'otaku_id_mapping_db_v2';
const IDB_MAP_STORE = 'mappings';
const LS_FALLBACK_KEY = 'otaku_id_mapping_snapshot_v2';
const MAX_RAM_RECORDS = 1500;
const MAX_LS_SNAPSHOT_RECORDS = 160;

const ramByCanonical = new Map<string, CrossSourceIdRecord>();
const indexByExternalKey = new Map<string, string>();

let idbHandlePromise: Promise<IDBDatabase | null> | null = null;
let hydratedFromStorage = false;
let hydratePromise: Promise<void> | null = null;

function openMappingDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (idbHandlePromise) return idbHandlePromise;
  idbHandlePromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_MAP_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_MAP_STORE)) {
          db.createObjectStore(IDB_MAP_STORE, { keyPath: 'canonicalKey' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return idbHandlePromise;
}

function normalizeLookupToken(val: string | number | undefined | null): string {
  return String(val || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function indexRecordInMemory(rec: CrossSourceIdRecord): void {
  if (!rec.canonicalKey) return;
  if (ramByCanonical.size >= MAX_RAM_RECORDS && !ramByCanonical.has(rec.canonicalKey)) {
    const oldestKey = ramByCanonical.keys().next().value;
    if (oldestKey) ramByCanonical.delete(oldestKey);
  }
  ramByCanonical.set(rec.canonicalKey, rec);
  indexByExternalKey.set(`canonical:${rec.canonicalKey}`, rec.canonicalKey);

  if (rec.anilistId && rec.anilistId > 0) {
    indexByExternalKey.set(`${rec.mediaType}:al:${rec.anilistId}`, rec.canonicalKey);
    indexByExternalKey.set(`${rec.mediaType}:al-${rec.anilistId}`, rec.canonicalKey);
  }
  if (rec.malId && rec.malId > 0) {
    indexByExternalKey.set(`${rec.mediaType}:mal:${rec.malId}`, rec.canonicalKey);
  }
  if (rec.mangadexId) {
    const md = normalizeLookupToken(rec.mangadexId);
    if (md) {
      indexByExternalKey.set(`manga:md:${md}`, rec.canonicalKey);
    }
  }
  for (const [provider, slug] of Object.entries(rec.slugs || {})) {
    const cleanSlug = normalizeLookupToken(slug);
    if (cleanSlug) {
      indexByExternalKey.set(`${rec.mediaType}:slug:${provider}:${cleanSlug}`, rec.canonicalKey);
      indexByExternalKey.set(`${rec.mediaType}:slug:${cleanSlug}`, rec.canonicalKey);
    }
  }
  const titleKeys = [rec.title, rec.englishTitle, rec.romajiTitle, rec.arabicTitle];
  for (const tk of titleKeys) {
    const clean = normalizeLookupToken(tk);
    if (clean && clean.length >= 2) {
      indexByExternalKey.set(`${rec.mediaType}:title:${clean}`, rec.canonicalKey);
    }
  }
}

function saveLocalSnapshot(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const recent = Array.from(ramByCanonical.values())
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .slice(0, MAX_LS_SNAPSHOT_RECORDS);
    localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(recent));
  } catch {}
}

function loadLocalSnapshotSync(): void {
  if (hydratedFromStorage) return;
  hydratedFromStorage = true;
  try {
    if (typeof localStorage === 'undefined') return;
    const raw = localStorage.getItem(LS_FALLBACK_KEY);
    if (!raw) return;
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) {
      for (const item of arr) {
        if (item && typeof item === 'object' && typeof item.canonicalKey === 'string') {
          indexRecordInMemory({
            canonicalKey: item.canonicalKey,
            mediaType: item.mediaType === 'manga' ? 'manga' : 'anime',
            anilistId: typeof item.anilistId === 'number' ? item.anilistId : undefined,
            malId: typeof item.malId === 'number' ? item.malId : undefined,
            mangadexId: typeof item.mangadexId === 'string' ? item.mangadexId : undefined,
            title: typeof item.title === 'string' ? item.title : undefined,
            englishTitle: typeof item.englishTitle === 'string' ? item.englishTitle : undefined,
            romajiTitle: typeof item.romajiTitle === 'string' ? item.romajiTitle : undefined,
            arabicTitle: typeof item.arabicTitle === 'string' ? item.arabicTitle : undefined,
            slugs: item.slugs && typeof item.slugs === 'object' ? item.slugs : {},
            updatedAt: Number(item.updatedAt || Date.now()),
          });
        }
      }
    }
  } catch {}
}

async function persistRecordToIdb(rec: CrossSourceIdRecord): Promise<void> {
  try {
    const db = await openMappingDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_MAP_STORE, 'readwrite');
      tx.objectStore(IDB_MAP_STORE).put(rec);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {}
}

export async function ensureIdMappingsHydrated(): Promise<void> {
  loadLocalSnapshotSync();
  if (hydratePromise) return hydratePromise;
  hydratePromise = (async () => {
    try {
      const db = await openMappingDb();
      if (!db) return;
      const records = await new Promise<CrossSourceIdRecord[]>((resolve) => {
        const tx = db.transaction(IDB_MAP_STORE, 'readonly');
        const req = tx.objectStore(IDB_MAP_STORE).getAll();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
        req.onerror = () => resolve([]);
      });
      for (const rec of records) {
        if (rec && rec.canonicalKey) {
          indexRecordInMemory(rec);
        }
      }
    } catch {}
  })();
  return hydratePromise;
}

function buildCanonicalKey(input: {
  canonicalKey?: string;
  mediaType: 'anime' | 'manga';
  anilistId?: number;
  malId?: number;
  mangadexId?: string;
  slugs?: Record<string, string>;
  title?: string;
}): string {
  if (input.canonicalKey?.trim()) return input.canonicalKey.trim();
  if (input.anilistId && input.anilistId > 0) return `${input.mediaType}_al_${input.anilistId}`;
  if (input.malId && input.malId > 0) return `${input.mediaType}_mal_${input.malId}`;
  if (input.mangadexId?.trim()) return `manga_md_${input.mangadexId.trim().toLowerCase()}`;
  const firstSlug = Object.values(input.slugs || {}).find((s) => Boolean(s && s.trim()));
  if (firstSlug) {
    return `${input.mediaType}_slug_${firstSlug
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .slice(0, 72)}`;
  }
  const cleanTitle = normalizeLookupToken(input.title).replace(/[^a-z0-9\u0600-\u06ff]+/g, '_').slice(0, 64);
  return `${input.mediaType}_t_${cleanTitle || 'unknown'}`;
}

export function resolveIdMapping(query: {
  canonicalKey?: string | number;
  id?: string | number;
  mediaType?: 'anime' | 'manga';
  anilistId?: number | string;
  malId?: number | string;
  mangadexId?: string;
  slug?: string;
  provider?: string;
  title?: string;
}): CrossSourceIdRecord | null {
  loadLocalSnapshotSync();
  const candidates: string[] = [];

  const rawId = normalizeLookupToken(query.canonicalKey ?? query.id);
  const mediaType = query.mediaType || 'anime';
  if (rawId) {
    candidates.push(`canonical:${rawId}`);
    if (/^\d+$/.test(rawId)) {
      // Pure numeric IDs in OtakuHub represent MAL IDs; NEVER fall back to AniList ID namespace here
      candidates.push(`${mediaType}:mal:${rawId}`);
    } else if (rawId.startsWith('al-')) {
      const al = rawId.slice(3);
      if (/^\d+$/.test(al)) {
        candidates.push(`${mediaType}:al:${al}`, `${mediaType}:al-${al}`);
      }
    } else {
      candidates.push(`${mediaType}:slug:${rawId}`);
    }
  }
  const alNum = Number(query.anilistId || 0);
  if (alNum > 0) {
    candidates.push(`${mediaType}:al:${alNum}`, `${mediaType}:al-${alNum}`);
  }
  const malNum = Number(query.malId || 0);
  if (malNum > 0) {
    candidates.push(`${mediaType}:mal:${malNum}`);
  }
  if (query.mangadexId) {
    const md = normalizeLookupToken(query.mangadexId);
    candidates.push(`manga:md:${md}`);
  }
  if (query.slug) {
    const sl = normalizeLookupToken(query.slug);
    if (query.provider) candidates.push(`${mediaType}:slug:${normalizeLookupToken(query.provider)}:${sl}`);
    candidates.push(`${mediaType}:slug:${sl}`);
  }
  if (query.title) {
    const tl = normalizeLookupToken(query.title);
    candidates.push(`${mediaType}:title:${tl}`);
  }

  for (const key of candidates) {
    const mappedCanonical = indexByExternalKey.get(key);
    if (mappedCanonical) {
      const hit = ramByCanonical.get(mappedCanonical);
      if (hit && hit.mediaType === mediaType) return hit;
    }
  }
  return null;
}

function upsertIdMappingInternal(
  input: {
    canonicalKey?: string;
    id?: string | number;
    mediaType: 'anime' | 'manga';
    anilistId?: number | string;
    malId?: number | string;
    mangadexId?: string;
    title?: string;
    englishTitle?: string;
    romajiTitle?: string;
    arabicTitle?: string;
    slugs?: Record<string, string | undefined>;
  },
  persistSnapshot = true,
): CrossSourceIdRecord | null {
  loadLocalSnapshotSync();

  const anilistId = Number(input.anilistId || 0) || undefined;
  const malId = Number(input.malId || 0) || undefined;
  const mangadexId = input.mangadexId?.trim() || undefined;

  const cleanSlugs: Record<string, string> = {};
  for (const [k, v] of Object.entries(input.slugs || {})) {
    const cleanVal = String(v || '').trim();
    if (cleanVal) cleanSlugs[k] = cleanVal;
  }

  if (!anilistId && !malId && !mangadexId && Object.keys(cleanSlugs).length === 0 && !input.id) {
    return null;
  }

  let existing = resolveIdMapping({
    canonicalKey: input.canonicalKey ?? input.id,
    mediaType: input.mediaType,
    anilistId,
    malId,
    mangadexId,
    slug: Object.values(cleanSlugs)[0],
    title: input.title || input.englishTitle || input.romajiTitle,
  });

  // Never merge two records that have conflicting MAL IDs, AniList IDs, or unrelated titles
  if (existing) {
    const malConflict =
      Boolean(malId && existing.malId && malId !== existing.malId);
    const alConflict =
      Boolean(anilistId && existing.anilistId && anilistId !== existing.anilistId);
    const mdConflict =
      Boolean(mangadexId && existing.mangadexId && mangadexId.toLowerCase() !== existing.mangadexId.toLowerCase());
    const inTitle = input.title || input.englishTitle || input.romajiTitle || '';
    const existingTitles = [existing.title, existing.englishTitle, existing.romajiTitle].filter(Boolean);
    const titleConflict =
      Boolean(inTitle && existingTitles.length > 0 && !isStrictTitleIdentityMatch(inTitle, existingTitles));
    if (malConflict || alConflict || mdConflict || (titleConflict && !malId && !anilistId)) {
      existing = null;
    }
  }

  const canonicalKey =
    existing?.canonicalKey ||
    buildCanonicalKey({
      canonicalKey: input.canonicalKey || (typeof input.id === 'string' ? input.id : undefined),
      mediaType: input.mediaType,
      anilistId,
      malId,
      mangadexId,
      slugs: cleanSlugs,
      title: input.title,
    });

  const merged: CrossSourceIdRecord = {
    canonicalKey,
    mediaType: existing?.mediaType || input.mediaType,
    anilistId: anilistId || existing?.anilistId,
    malId: malId || existing?.malId,
    mangadexId: mangadexId || existing?.mangadexId,
    title: input.title?.trim() || existing?.title,
    englishTitle: input.englishTitle?.trim() || existing?.englishTitle,
    romajiTitle: input.romajiTitle?.trim() || existing?.romajiTitle,
    arabicTitle: input.arabicTitle?.trim() || existing?.arabicTitle,
    slugs: {
      ...(existing?.slugs || {}),
      ...cleanSlugs,
    },
    updatedAt: Date.now(),
  };

  indexRecordInMemory(merged);
  if (input.id !== undefined && String(input.id).trim()) {
    const cleanInputId = normalizeLookupToken(input.id);
    // Avoid hijacking a numeric canonical key owned by a different MAL ID
    const isConflictingNumeric =
      /^\d+$/.test(cleanInputId) && merged.malId && Number(cleanInputId) !== merged.malId;
    if (!isConflictingNumeric) {
      indexByExternalKey.set(`canonical:${cleanInputId}`, canonicalKey);
    }
  }
  if (persistSnapshot) {
    saveLocalSnapshot();
  }
  void persistRecordToIdb(merged);
  return merged;
}

export function upsertIdMapping(input: {
  canonicalKey?: string;
  id?: string | number;
  mediaType: 'anime' | 'manga';
  anilistId?: number | string;
  malId?: number | string;
  mangadexId?: string;
  title?: string;
  englishTitle?: string;
  romajiTitle?: string;
  arabicTitle?: string;
  slugs?: Record<string, string | undefined>;
}): CrossSourceIdRecord | null {
  return upsertIdMappingInternal(input, true);
}

export function upsertIdMappingsBatch(
  inputs: Array<{
    canonicalKey?: string;
    id?: string | number;
    mediaType: 'anime' | 'manga';
    anilistId?: number | string;
    malId?: number | string;
    mangadexId?: string;
    title?: string;
    englishTitle?: string;
    romajiTitle?: string;
    arabicTitle?: string;
    slugs?: Record<string, string | undefined>;
  }>,
): number {
  if (!Array.isArray(inputs) || inputs.length === 0) return 0;
  let updated = 0;
  for (const item of inputs) {
    if (upsertIdMappingInternal(item, false)) {
      updated += 1;
    }
  }
  if (updated > 0) {
    saveLocalSnapshot();
  }
  return updated;
}

export async function exportIdMappings(): Promise<CrossSourceIdRecord[]> {
  await ensureIdMappingsHydrated();
  return Array.from(ramByCanonical.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export async function importIdMappings(records: unknown[]): Promise<number> {
  await ensureIdMappingsHydrated();
  let imported = 0;
  for (const raw of records.slice(0, 1500)) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, any>;
    const saved = upsertIdMapping({
      canonicalKey: typeof item.canonicalKey === 'string' ? item.canonicalKey.slice(0, 128) : undefined,
      mediaType: item.mediaType === 'manga' ? 'manga' : 'anime',
      anilistId: item.anilistId,
      malId: item.malId,
      mangadexId: typeof item.mangadexId === 'string' ? item.mangadexId.slice(0, 96) : undefined,
      title: typeof item.title === 'string' ? item.title.slice(0, 300) : undefined,
      englishTitle: typeof item.englishTitle === 'string' ? item.englishTitle.slice(0, 300) : undefined,
      romajiTitle: typeof item.romajiTitle === 'string' ? item.romajiTitle.slice(0, 300) : undefined,
      arabicTitle: typeof item.arabicTitle === 'string' ? item.arabicTitle.slice(0, 300) : undefined,
      slugs: item.slugs && typeof item.slugs === 'object' ? item.slugs : undefined,
    });
    if (saved) imported += 1;
  }
  return imported;
}
