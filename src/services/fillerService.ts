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

  const existing = inFlight.get(malId);
  if (existing) return existing;

  const task = (async () => {
    const map: EpisodeFillerMap = {};
    const maxPages = 10; // up to 1000 episodes without hammering Jikan rate limits
    try {
      for (let page = 1; page <= maxPages; page++) {
        const res = await fetch(`https://api.jikan.moe/v4/anime/${malId}/episodes?page=${page}`, {
          headers: { Accept: 'application/json' },
        });
        if (res.status === 429) {
          // Respect Jikan rate limit gracefully and return whatever we already gathered
          break;
        }
        if (!res.ok) break;
        const json: any = await res.json();
        const rows: any[] = Array.isArray(json?.data) ? json.data : [];
        if (rows.length === 0) break;
        for (const row of rows) {
          const epNum = Math.floor(Number(row?.mal_id || 0));
          if (epNum <= 0) continue;
          const filler = Boolean(row?.filler);
          const recap = Boolean(row?.recap);
          if (filler || recap) {
            map[epNum] = { filler, recap };
          }
        }
        const hasNext = Boolean(json?.pagination?.has_next_page);
        if (!hasNext) break;
        // Polite delay between pages to avoid Jikan 429 throttling
        await new Promise((r) => setTimeout(r, 380));
      }
      writeCache(malId, map);
    } catch {
      // Cache empty result briefly only in memory so temporary offline doesn't lock out retries
      memoryCache.set(malId, { updatedAt: Date.now() - CACHE_TTL_MS + 120_000, data: map });
    } finally {
      inFlight.delete(malId);
    }
    return map;
  })();

  inFlight.set(malId, task);
  return task;
}
