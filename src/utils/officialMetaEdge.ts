import { cleanAnimeTitle, isGarbageAnimeBadgeTitle } from './animeTitleCleaner';
import { translateGenreToArabic } from './genreTaxonomy';

export interface EdgeMetaCredentials {
  malClientId?: string;
  tmdbReadToken?: string;
}

export interface MalAnimeNode {
  id: number;
  title: string;
  main_picture?: { medium?: string; large?: string };
  alternative_titles?: { synonyms?: string[]; en?: string; ja?: string };
  synopsis?: string;
  mean?: number;
  rank?: number;
  popularity?: number;
  num_episodes?: number;
  media_type?: string;
  status?: string;
  start_season?: { year?: number; season?: string };
  start_date?: string;
  end_date?: string;
  average_episode_duration?: number;
  genres?: { id?: number; name?: string }[];
  studios?: { id?: number; name?: string }[];
  source?: string;
  related_anime?: { node?: MalAnimeNode; relation_type?: string; relation_type_formatted?: string }[];
  recommendations?: { node?: MalAnimeNode; num_recommendations?: number }[];
}

export interface TmdbArabicMeta {
  tmdbId: number;
  arabicTitle?: string;
  arabicOverview?: string;
  backdropUrl?: string;
  posterUrl?: string;
  year?: number;
}

const MAL_API_BASE = 'https://api.myanimelist.net/v2';
const TMDB_API_BASE = 'https://api.themoviedb.org/3';
const TMDB_IMG_BASE = 'https://image.tmdb.org/t/p';

const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX_ENTRIES = 80;
const PROVIDER_COOLDOWN_MS = 2 * 60 * 1000;

const metaCache = new Map<string, { value: any; expiresAt: number }>();
const inFlightMap = new Map<string, Promise<any>>();
let malBlockedUntil = 0;
let tmdbBlockedUntil = 0;

function readCache<T>(key: string): T | undefined {
  const entry = metaCache.get(key);
  if (!entry) return undefined;
  if (Date.now() >= entry.expiresAt) {
    metaCache.delete(key);
    return undefined;
  }
  return entry.value as T;
}

function writeCache(key: string, value: any): void {
  if (value === undefined || value === null) return;
  if (metaCache.size >= CACHE_MAX_ENTRIES) {
    const oldest = metaCache.keys().next().value;
    if (oldest !== undefined) metaCache.delete(oldest);
  }
  metaCache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

async function fetchJsonWithTimeout(
  url: string,
  headers: Record<string, string>,
  timeoutMs = 3800,
): Promise<{ ok: boolean; status: number; data: any }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    if (!res.ok) return { ok: false, status: res.status, data: null };
    const data = await res.json().catch(() => null);
    return { ok: true, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  } finally {
    clearTimeout(timer);
  }
}

function dedupeCached<T>(key: string, fn: () => Promise<T | null>): Promise<T | null> {
  const cached = readCache<T>(key);
  if (cached !== undefined) return Promise.resolve(cached);
  const existing = inFlightMap.get(key);
  if (existing) return existing as Promise<T | null>;
  const promise = fn()
    .then((result) => {
      if (result !== null && result !== undefined) writeCache(key, result);
      return result;
    })
    .finally(() => {
      inFlightMap.delete(key);
    });
  inFlightMap.set(key, promise);
  return promise;
}

const MAL_DETAILS_FIELDS = [
  'id',
  'title',
  'main_picture',
  'alternative_titles',
  'synopsis',
  'mean',
  'rank',
  'popularity',
  'num_episodes',
  'media_type',
  'status',
  'start_season',
  'start_date',
  'end_date',
  'average_episode_duration',
  'genres',
  'studios',
  'source',
  'related_anime',
  'recommendations',
].join(',');

const MAL_LIST_FIELDS = [
  'id',
  'title',
  'main_picture',
  'alternative_titles',
  'mean',
  'popularity',
  'num_episodes',
  'media_type',
  'status',
  'start_season',
  'start_date',
  'genres',
  'studios',
].join(',');

function normalizeMalFormat(raw?: string): string {
  const m = String(raw || 'tv').toLowerCase();
  if (m === 'movie') return 'MOVIE';
  if (m === 'ova') return 'OVA';
  if (m === 'ona') return 'ONA';
  if (m === 'special' || m === 'tv_special') return 'SPECIAL';
  if (m === 'music') return 'MUSIC';
  return 'TV';
}

function normalizeMalStatusToAni(raw?: string): string {
  const s = String(raw || '').toLowerCase();
  if (s === 'finished_airing') return 'FINISHED';
  if (s === 'currently_airing') return 'RELEASING';
  if (s === 'not_yet_aired') return 'NOT_YET_RELEASED';
  return '';
}

function extractMalYear(node: MalAnimeNode): number | undefined {
  if (node.start_season?.year) return Number(node.start_season.year);
  if (node.start_date) {
    const m = String(node.start_date).match(/^(\d{4})/);
    if (m) return Number(m[1]);
  }
  return undefined;
}

export async function fetchMalAnimeDetailsEdge(
  malId: number | string,
  creds?: EdgeMetaCredentials,
): Promise<MalAnimeNode | null> {
  const clientId = (creds?.malClientId || '').trim();
  const idNum = Number(malId);
  if (!clientId || !Number.isInteger(idNum) || idNum <= 0) return null;
  if (Date.now() < malBlockedUntil) return null;

  return dedupeCached<MalAnimeNode>(`mal:details:${idNum}`, async () => {
    const resp = await fetchJsonWithTimeout(
      `${MAL_API_BASE}/anime/${idNum}?fields=${encodeURIComponent(MAL_DETAILS_FIELDS)}`,
      { 'X-MAL-CLIENT-ID': clientId, Accept: 'application/json' },
      3800,
    );
    if (resp.status === 401 || resp.status === 403 || resp.status === 429) {
      malBlockedUntil = Date.now() + PROVIDER_COOLDOWN_MS;
      return null;
    }
    if (!resp.ok || !resp.data?.id) return null;
    return resp.data as MalAnimeNode;
  });
}

export async function searchMalAnimeEdge(
  query: string,
  creds?: EdgeMetaCredentials,
  limit = 20,
  offset = 0,
): Promise<MalAnimeNode[]> {
  const clientId = (creds?.malClientId || '').trim();
  const q = String(query || '').trim();
  if (!clientId || q.length < 2) return [];
  if (Date.now() < malBlockedUntil) return [];

  const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));
  const safeOffset = Math.max(0, Math.floor(offset));
  const res = await dedupeCached<MalAnimeNode[]>(
    `mal:search:${q.toLowerCase()}:${safeLimit}:${safeOffset}`,
    async () => {
      const resp = await fetchJsonWithTimeout(
        `${MAL_API_BASE}/anime?q=${encodeURIComponent(q)}&limit=${safeLimit}&offset=${safeOffset}&nsfw=false&fields=${encodeURIComponent(MAL_LIST_FIELDS)}`,
        { 'X-MAL-CLIENT-ID': clientId, Accept: 'application/json' },
        3800,
      );
      if (resp.status === 401 || resp.status === 403 || resp.status === 429) {
        malBlockedUntil = Date.now() + PROVIDER_COOLDOWN_MS;
        return null;
      }
      if (!resp.ok || !Array.isArray(resp.data?.data)) return null;
      return resp.data.data.map((entry: any) => entry?.node).filter((n: any) => n?.id);
    },
  );
  return Array.isArray(res) ? res : [];
}

export async function fetchMalRankingEdge(
  rankingType: 'all' | 'airing' | 'upcoming' | 'movie' | 'bypopularity',
  limit: number,
  creds?: EdgeMetaCredentials,
  offset = 0,
): Promise<MalAnimeNode[]> {
  const clientId = (creds?.malClientId || '').trim();
  if (!clientId) return [];
  if (Date.now() < malBlockedUntil) return [];

  const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));
  const safeOffset = Math.max(0, Math.floor(offset));
  const res = await dedupeCached<MalAnimeNode[]>(
    `mal:rank:${rankingType}:${safeLimit}:${safeOffset}`,
    async () => {
      const resp = await fetchJsonWithTimeout(
        `${MAL_API_BASE}/anime/ranking?ranking_type=${encodeURIComponent(rankingType)}&limit=${safeLimit}&offset=${safeOffset}&nsfw=false&fields=${encodeURIComponent(MAL_LIST_FIELDS)}`,
        { 'X-MAL-CLIENT-ID': clientId, Accept: 'application/json' },
        4000,
      );
      if (resp.status === 401 || resp.status === 403 || resp.status === 429) {
        malBlockedUntil = Date.now() + PROVIDER_COOLDOWN_MS;
        return null;
      }
      if (!resp.ok || !Array.isArray(resp.data?.data)) return null;
      return resp.data.data.map((entry: any) => entry?.node).filter((n: any) => n?.id);
    },
  );
  return Array.isArray(res) ? res : [];
}

export async function fetchMalSeasonEdge(
  year: number,
  season: string,
  limit: number,
  creds?: EdgeMetaCredentials,
  offset = 0,
): Promise<MalAnimeNode[]> {
  const clientId = (creds?.malClientId || '').trim();
  const s = String(season || '').toLowerCase();
  if (!clientId || !year || !['winter', 'spring', 'summer', 'fall'].includes(s)) return [];
  if (Date.now() < malBlockedUntil) return [];

  const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));
  const safeOffset = Math.max(0, Math.floor(offset));
  const res = await dedupeCached<MalAnimeNode[]>(
    `mal:season:${year}:${s}:${safeLimit}:${safeOffset}`,
    async () => {
      const resp = await fetchJsonWithTimeout(
        `${MAL_API_BASE}/anime/season/${year}/${s}?sort=anime_num_list_users&limit=${safeLimit}&offset=${safeOffset}&nsfw=false&fields=${encodeURIComponent(MAL_LIST_FIELDS)}`,
        { 'X-MAL-CLIENT-ID': clientId, Accept: 'application/json' },
        4000,
      );
      if (resp.status === 401 || resp.status === 403 || resp.status === 429) {
        malBlockedUntil = Date.now() + PROVIDER_COOLDOWN_MS;
        return null;
      }
      if (!resp.ok || !Array.isArray(resp.data?.data)) return null;
      return resp.data.data.map((entry: any) => entry?.node).filter((n: any) => n?.id);
    },
  );
  return Array.isArray(res) ? res : [];
}

const MAL_REL_LABELS: Record<string, string> = {
  prequel: 'Prequel',
  sequel: 'Sequel',
  parent_story: 'Parent story',
  side_story: 'Side story',
  spin_off: 'Spin-off',
  alternative_version: 'Alternative version',
  alternative_setting: 'Alternative setting',
  summary: 'Summary',
  full_story: 'Full story',
  other: 'Other',
};

function inferFormatFromMalNode(node: MalAnimeNode, relationType: string): string {
  if (node.media_type) return normalizeMalFormat(node.media_type);
  const t = String(node.title || '').toLowerCase();
  if (/\b(?:the\s+)?movie\b|\bfilm\b|gekijouban|eien to jidou/i.test(t)) return 'MOVIE';
  if (/\bova\b/i.test(t)) return 'OVA';
  if (/\bona\b/i.test(t)) return 'ONA';
  if (/\bspecial\b|\brecollections?\b|\brecap\b|\bsummary\b/i.test(t) || relationType === 'summary') return 'SPECIAL';
  return 'TV';
}

export async function expandMalRelatedEdge(
  malDetails: MalAnimeNode | null,
  creds?: EdgeMetaCredentials,
): Promise<any[]> {
  if (!malDetails?.id || !Array.isArray(malDetails.related_anime)) return [];
  const seen = new Set<number>([malDetails.id]);
  const out: any[] = [];
  const byId = new Map<number, any>();
  const expandIds: number[] = [];

  const patchEntryFromFullNode = (node: MalAnimeNode) => {
    const id = Number(node?.id || 0);
    const existing = byId.get(id);
    if (!existing) return;
    if (node.media_type) {
      const fmt = normalizeMalFormat(node.media_type);
      existing.type = fmt;
      existing.format = fmt;
    }
    if (node.num_episodes) existing.episodes = node.num_episodes;
    const yr = extractMalYear(node);
    if (yr) existing.year = yr;
    if (node.alternative_titles?.en) {
      existing.englishTitle = node.alternative_titles.en;
      const cleaned = cleanAnimeTitle(node.alternative_titles.en);
      if (cleaned && !isGarbageAnimeBadgeTitle(cleaned)) existing.name = cleaned;
    }
  };

  const pushEntry = (entry: { node?: MalAnimeNode; relation_type?: string; relation_type_formatted?: string }) => {
    const node = entry?.node;
    const id = Number(node?.id || 0);
    const rt = String(entry?.relation_type || '').toLowerCase();
    if (!node || !id || seen.has(id) || rt === 'character' || rt === 'adaptation') return;
    const rawName = cleanAnimeTitle(node.title || '') || node.title || 'Anime';
    if (!rawName || isGarbageAnimeBadgeTitle(rawName)) return;
    if (/\bx\b|crossover|dream 9|kyutai panic|nisshin|cup noodle|hungry days/i.test(rawName)) return;
    seen.add(id);
    const fmt = inferFormatFromMalNode(node, rt);
    const item = {
      relation: MAL_REL_LABELS[rt] || entry.relation_type_formatted || 'Related',
      name: rawName,
      romajiTitle: node.title || '',
      englishTitle: node.alternative_titles?.en || rawName,
      mal_id: id,
      type: fmt,
      format: fmt,
      episodes: node.num_episodes || null,
      year: extractMalYear(node) || '',
      posterUrl: node.main_picture?.large || node.main_picture?.medium || '',
    };
    byId.set(id, item);
    out.push(item);
  };

  const EXPAND_TYPES = new Set(['parent_story', 'prequel', 'sequel', 'side_story', 'spin_off', 'full_story']);
  for (const rel of malDetails.related_anime) {
    const rt = String(rel?.relation_type || '').toLowerCase();
    pushEntry(rel);
    const nid = Number(rel?.node?.id || 0);
    if (nid && nid !== malDetails.id && EXPAND_TYPES.has(rt) && expandIds.length < 4) {
      expandIds.push(nid);
    }
  }

  // Hop-2 expansion into parent/prequel/sequel (essential for Specials/OVAs/Movies!)
  if (expandIds.length > 0 && (creds?.malClientId || '').trim()) {
    const hop2List = await Promise.all(
      expandIds.map((nid) => fetchMalAnimeDetailsEdge(nid, creds).catch(() => null)),
    );
    const hop3Ids: number[] = [];
    for (const parent of hop2List) {
      if (!parent) continue;
      patchEntryFromFullNode(parent);
      if (!parent.related_anime) continue;
      for (const sub of parent.related_anime) {
        const srt = String(sub?.relation_type || '').toLowerCase();
        if (srt === 'other' || srt === 'character' || srt === 'adaptation') continue;
        pushEntry(sub);
        const sid = Number(sub?.node?.id || 0);
        if (
          sid &&
          !expandIds.includes(sid) &&
          sid !== malDetails.id &&
          (srt === 'sequel' || srt === 'prequel' || srt === 'side_story') &&
          hop3Ids.length < 3
        ) {
          hop3Ids.push(sid);
        }
      }
    }
    if (hop3Ids.length > 0) {
      const hop3List = await Promise.all(
        hop3Ids.map((nid) => fetchMalAnimeDetailsEdge(nid, creds).catch(() => null)),
      );
      for (const branch of hop3List) {
        if (!branch) continue;
        patchEntryFromFullNode(branch);
        for (const sub of branch.related_anime || []) {
          const srt = String(sub?.relation_type || '').toLowerCase();
          if (srt === 'other' || srt === 'character' || srt === 'adaptation') continue;
          pushEntry(sub);
        }
      }
    }
  }

  return out;
}

export function mapMalNodeToCardEdge(node: MalAnimeNode): any {
  const rawTitle = cleanAnimeTitle(node.alternative_titles?.en || node.title || '') || node.title || 'Anime';
  const poster = node.main_picture?.large || node.main_picture?.medium || '';
  const fmt = normalizeMalFormat(node.media_type);
  const year = extractMalYear(node);
  const score = node.mean ? Number(node.mean.toFixed(1)) : 0;
  const genres = Array.isArray(node.genres)
    ? node.genres.map((g) => translateGenreToArabic(String(g?.name || ''))).filter(Boolean)
    : [];
  const statusAr =
    node.status === 'currently_airing'
      ? 'مستمر'
      : node.status === 'not_yet_aired'
      ? 'قادم'
      : 'مكتمل';
  return {
    _id: String(node.id),
    id: String(node.id),
    malId: String(node.id),
    title: rawTitle,
    englishTitle: node.alternative_titles?.en || rawTitle,
    romajiTitle: node.title || rawTitle,
    posterUrl: poster,
    bannerUrl: poster,
    rating: score,
    score,
    type: fmt,
    format: fmt,
    status: statusAr,
    episodesCount: Number(node.num_episodes || 0),
    releaseYear: year ? String(year) : '',
    year: year || undefined,
    genres,
    popularity: node.popularity || 0,
    source: 'mal-official',
  };
}

export function mapMalDetailsToEdgeMedia(node: MalAnimeNode): any {
  const fmt = normalizeMalFormat(node.media_type);
  const year = extractMalYear(node);
  const durationMin = node.average_episode_duration
    ? Math.max(1, Math.round(node.average_episode_duration / 60))
    : undefined;
  return {
    id: undefined,
    idMal: node.id,
    title: {
      english: node.alternative_titles?.en || node.title,
      romaji: node.title,
    },
    synonyms: node.alternative_titles?.synonyms || [],
    coverImage: {
      extraLarge: node.main_picture?.large || node.main_picture?.medium || '',
      large: node.main_picture?.large || node.main_picture?.medium || '',
    },
    description: node.synopsis || '',
    averageScore: node.mean ? Math.round(node.mean * 10) : undefined,
    format: fmt,
    status: normalizeMalStatusToAni(node.status),
    episodes: node.num_episodes || undefined,
    season: node.start_season?.season ? node.start_season.season.toUpperCase() : undefined,
    seasonYear: year,
    duration: durationMin,
    genres: Array.isArray(node.genres) ? node.genres.map((g) => g?.name).filter(Boolean) : [],
    studios: {
      nodes: Array.isArray(node.studios) ? node.studios.map((s) => ({ name: s?.name })).filter((s) => s.name) : [],
    },
    popularity: node.popularity || undefined,
    rank: node.rank || undefined,
    source: node.source || undefined,
  };
}

function normMatchToken(s?: string | null): string {
  return String(s || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function fetchTmdbArabicMetaEdge(
  title: string,
  year: number | undefined,
  isMovie: boolean,
  creds?: EdgeMetaCredentials,
): Promise<TmdbArabicMeta | null> {
  const token = (creds?.tmdbReadToken || '').trim();
  const baseQuery = String(title || '')
    .split(/\s*[:：\-–—]\s*/)[0]
    .replace(/\b(?:season|cour|part|special|ova|ona|the movie|movie|film)\b\s*\d*/gi, ' ')
    .trim();
  if (!token || baseQuery.length < 2) return null;
  if (Date.now() < tmdbBlockedUntil) return null;

  const mediaKind = isMovie ? 'movie' : 'tv';
  const cacheKey = `tmdb:${mediaKind}:${normMatchToken(baseQuery)}:${year || 0}`;

  return dedupeCached<TmdbArabicMeta>(cacheKey, async () => {
    const resp = await fetchJsonWithTimeout(
      `${TMDB_API_BASE}/search/${mediaKind}?query=${encodeURIComponent(baseQuery)}&language=ar&include_adult=false`,
      {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
      3600,
    );
    if (resp.status === 401 || resp.status === 403 || resp.status === 429) {
      tmdbBlockedUntil = Date.now() + PROVIDER_COOLDOWN_MS;
      return null;
    }
    const results: any[] = Array.isArray(resp.data?.results) ? resp.data.results : [];
    if (results.length === 0) return null;

    const qNorm = normMatchToken(baseQuery);
    const qWords = qNorm.split(' ').filter((w) => w.length >= 2);
    let best: any = null;
    let bestScore = -1;

    for (const item of results.slice(0, 8)) {
      const origNorm = normMatchToken(item?.original_name || item?.original_title || '');
      const locNorm = normMatchToken(item?.name || item?.title || '');
      const dateStr = String(item?.first_air_date || item?.release_date || '');
      const itemYear = dateStr.length >= 4 ? Number(dateStr.slice(0, 4)) : 0;
      const isAnimeLike =
        Array.isArray(item?.genre_ids) && item.genre_ids.includes(16) &&
        (!Array.isArray(item?.origin_country) || item.origin_country.includes('JP') || item?.original_language === 'ja');

      let score = 0;
      if (isAnimeLike) score += 35;
      if (item?.original_language === 'ja') score += 20;
      if (year && itemYear && Math.abs(year - itemYear) <= 1) score += 25;
      else if (year && itemYear && Math.abs(year - itemYear) <= 3) score += 10;
      if (qNorm && (origNorm === qNorm || locNorm === qNorm)) score += 30;
      else if (qWords.length > 0 && qWords.every((w) => origNorm.includes(w) || locNorm.includes(w))) score += 18;
      if (item?.overview && /[\u0600-\u06FF]/.test(String(item.overview))) score += 10;
      if (item?.backdrop_path) score += 6;

      if (score > bestScore) {
        bestScore = score;
        best = item;
      }
    }

    // Require strong confidence so we never attach an unrelated show's Arabic description/banner
    if (!best || bestScore < 45) return null;

    const rawOverview = String(best.overview || '').trim();
    const arabicOverview =
      rawOverview.length >= 25 && /[\u0600-\u06FF]/.test(rawOverview) ? rawOverview : undefined;
    const rawArTitle = String(best.name || best.title || '').trim();
    const arabicTitle =
      rawArTitle && /[\u0600-\u06FF]/.test(rawArTitle) ? rawArTitle : undefined;
    const dateStr = String(best.first_air_date || best.release_date || '');
    const bestYear = dateStr.length >= 4 ? Number(dateStr.slice(0, 4)) : undefined;

    return {
      tmdbId: Number(best.id),
      arabicTitle,
      arabicOverview,
      backdropUrl: best.backdrop_path ? `${TMDB_IMG_BASE}/w1280${best.backdrop_path}` : undefined,
      posterUrl: best.poster_path ? `${TMDB_IMG_BASE}/w780${best.poster_path}` : undefined,
      year: bestYear,
    };
  });
}
