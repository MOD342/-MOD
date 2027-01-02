export interface EpisodeFillerFlags {
  filler: boolean;
  recap: boolean;
}

export type EpisodeFillerMap = Record<number, EpisodeFillerFlags>;

interface CachedFillerEntry {
  updatedAt: number;
  data: EpisodeFillerMap;
}

const CACHE_KEY_PREFIX = 'otakuhub_filler_map_v1_';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const memoryCache = new Map<string, CachedFillerEntry>();
const inFlight = new Map<string, Promise<EpisodeFillerMap>>();

function readCache(malId: string): EpisodeFillerMap | null {
  const mem = memoryCache.get(malId);
  if (mem && Date.now() - mem.updatedAt < CACHE_TTL_MS) return mem.data;
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(`${CACHE_KEY_PREFIX}${malId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedFillerEntry;
    if (parsed && typeof parsed.updatedAt === 'number' && Date.now() - parsed.updatedAt < CACHE_TTL_MS) {
      memoryCache.set(malId, parsed);
      return parsed.data || {};
    }
  } catch {}
  return null;
}

function writeCache(malId: string, data: EpisodeFillerMap): void {
  const entry: CachedFillerEntry = { updatedAt: Date.now(), data };
  memoryCache.set(malId, entry);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(`${CACHE_KEY_PREFIX}${malId}`, JSON.stringify(entry));
    }
  } catch {}
}

/**
 * Fetches real filler & recap flags from Jikan v4 (MyAnimeList metadata) for a given MAL anime ID.
 * Returns a map keyed by episode number (`{ [epNum]: { filler, recap } }`).
 */
export async function fetchAnimeFillerMap(rawMalId: string | number | undefined | null): Promise<EpisodeFillerMap> {
  const malId = String(rawMalId || '').trim();
  if (!/^\d+$/.test(malId)) return {};
  const cached = readCache(malId);
  if (cached) return cached;
  // api.jikan.moe was permanently shut down (October 2026); avoid dead timeouts.
  return {};
}
