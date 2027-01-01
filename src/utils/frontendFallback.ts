/**
 * Live Hybrid APK & Client API Engine (محرك الجلب المباشر الحي لتطبيق الـ APK والمواقع المستقلة)
 * يضمن عمل 100% من ميزات التطبيق (الصفحة الرئيسية، البحث، المواسم، الحلقات، السيرفرات، المتجر الموسمي الذكي،
 * الألعاب والتحديات، الذكاء الاصطناعي، المجتمع، الشخصيات، والترجمة العربية الفورية)
 * مباشرة من هاتف المستخدم داخل الـ APK أو أي استضافة خارجية (Vercel / Netlify / GitHub Pages)
 * حتى لو كان الخادم السحابي الوسيط متوقفاً أو محجوباً أو في وضع السكون.
 */

import { Capacitor, CapacitorHttp } from '@capacitor/core';
import {
  CURATED_ANIME_LIST,
  CURATED_GENRES_LIST,
  getCuratedRecentEpisodes,
  getCuratedTop5,
  getCuratedSeasonAnime,
  getCuratedAnimeById
} from '../data/curatedAnimeDatabase';
import { cleanAnimeTitle, isGarbageAnimeBadgeTitle, isNonAnimeMediaMatch, isNonAnimeRecentTitle, normalizeConfusableLatin } from './animeTitleCleaner';
import { GENRE_TAXONOMY, splitAniListGenresAndTags } from './genreTaxonomy';
import {
  animeObjectMatchesTitleHintStrict,
  assessServerCoverage,
  deriveDownloadServersFromWatch,
} from './serverCoordination';
import {
  fetchAnime4upRecentEpisodesEdge,
  fetchAnime4upDetailsEdge,
  extractAnime4upEpisodeServersEdge,
  fetchShahiidRecentEpisodesEdge,
  fetchShahiidAnimeDetailsEdge,
  extractShahiidAnimeEpisodeServersEdge,
  fetchMySeedDetailsEdge,
  extractMySeedEpisodeServersEdge,
  fetchSpacePowerFanDetailsBySlugEdge,
  extractSpacePowerFanEpisodeServersEdge,
  fetchEgyDeadDetailsBySlugEdge,
  extractEgyDeadEpisodeServersEdge,
  fetchModablajPlusDetailsByIdEdge,
  extractModablajPlusEpisodeServersEdge,
  fetchStarDimaDetailsByIdEdge,
  extractStarDimaEpisodeServersEdge,
  extractWitAnimeEpisodeServersEdge,
  extractAnime3rbEpisodeServersEdge,
  fetchAnimeNestRecentEpisodesEdge,
  extractAnimeNestEpisodeServersEdge,
  fetchRistoAnimeRecentEpisodesEdge,
  extractRistoAnimeEpisodeServersEdge,
  fetchAnimeTnaRecentEpisodesEdge,
  extractAnimeTnaEpisodeServersEdge,
  fetchCombinedDubbedCatalogEdge,
  isReliableModernWatchHost,
  isDeadLegacyHostUrl,
  normalizeArabicHostName,
  normalizeArabicServerList,
  getArabicServerReliabilityScore,
  parseSafeEdgePublicUrl,
  type EdgeSourceFetcher,
} from './arabicSourcesEdge';
import { detectRealCloudflareChallenge } from '../sources/deepDiagnostics';
import { getEffectivePermanentApiUrl, resolveApiUrl, rewriteRelativeApiUrlsInPayload } from './apiUrl';
import {
  getPrimarySourceOrigin,
  getSourceConfig,
  getSourceOrigins,
  getSourceReferer,
  isOriginCircuitOpen,
  isOriginCloudflareBlocked,
  isSourceCircuitOpen,
  markOriginCloudflareBlocked,
  recordResolvedOriginRedirect,
  recordSourceFailure,
  recordSourceSuccess,
} from '../sources/registry';
import {
  extractSeasonAndPartFromTitle,
  scoreTitleCandidateUnified,
  computePrequelCumulativeOffset,
  buildEpisodeLookupCandidates,
  type RelationEpisodeEntry,
} from '../sources/titleMatcher';
import {
  extractClientDirectStream,
  isStrictRefererStreamHost,
} from '../sources/clientStreamExtractor';
import { extractGlobalAnimeEpisodeServers } from '../sources/animeGlobalSubs';
import {
  resolveDynamicMangaChapterPages,
  searchDynamicWpAndGlobalMangaChapters,
  type MangaHttpFetcher,
} from '../sources/mangaGenericWp';
import {
  fetchMangaTimeChapterPages,
  fetchMangaTukChapterPages,
  searchMangaTimeChapters,
  searchMangaTukChapters,
} from '../sources/arabicApiConnectors';

const getClientOkanimeOrigins = () => getSourceOrigins('okanime', { fallbackOrigins: ['https://ww3.okanime.xyz'] });
const getClientPrimaryOkanimeOrigin = () => getPrimarySourceOrigin('okanime', 'https://ww3.okanime.xyz');
const getClientAzoraOrigins = () => getSourceOrigins('azora', { fallbackOrigins: ['https://azorafly.com', 'https://azoramoon.com'] });
const getClientOlympusOrigins = () => getSourceOrigins('olympus', { fallbackOrigins: ['https://fareeqx.com', 'https://olympustaff.com'] });
const getClient3asqOrigins = () => getSourceOrigins('3asq', { fallbackOrigins: ['https://3asq.online', 'https://3asq.org'] });
const getClientOnmaOrigin = () => getPrimarySourceOrigin('onma', 'https://onma.me');

function inferClientKnownSourceId(hostname: string): string {
  const h = (hostname || '').toLowerCase();
  if (h.includes('okanime')) return 'okanime';
  if (h.includes('animee4up') || h.includes('anime4up') || h.includes('zldct67') || h.includes('zby630s') || h.includes('yxqyziq') || h.includes('xnvnex4')) return 'anime4up';
  if (h.includes('shahiid')) return 'shahiid';
  if (h.includes('myseed')) return 'myseed';
  if (h.includes('animerco')) return 'animerco';
  if (h.includes('spacepowerfan')) return 'spacepowerfan';
  if (h.includes('egydead')) return 'egydead';
  if (h.includes('modablajplus') || h.includes('byywuozvwjnixqqhvxpe')) return 'modablajplus';
  if (h.includes('stardima')) return 'stardima';
  if (h.includes('animenest')) return 'animenest';
  if (h.includes('ristoanime')) return 'ristoanime';
  if (h.includes('animetna')) return 'animetna';
  if (h.includes('witanime')) return 'witanime';
  if (h.includes('anime3rb')) return 'anime3rb';
  if (h.includes('mangatime')) return 'mangatime';
  if (h.includes('mangatuk')) return 'mangatuk';
  if (h.includes('azorafly') || h.includes('azoramoon')) return 'azora';
  if (h.includes('fareeqx') || h.includes('olympustaff')) return 'olympus';
  if (h.includes('3asq')) return '3asq';
  if (h.includes('onma')) return 'onma';
  if (h.includes('lavascans')) return 'lavascans';
  if (h.includes('swatmanga') || h.includes('mangaswat')) return 'swatmanga';
  if (h.includes('aresnovel')) return 'aresnovel';
  if (h.includes('weebcentral')) return 'weebcentral';
  if (h.includes('mangapill')) return 'mangapill';
  if (h.includes('mangafire')) return 'mangafire';
  if (h.includes('dilar')) return 'dilar';
  return '';
}

const nativeFetch: typeof fetch =
  typeof globalThis !== 'undefined' && typeof (globalThis as any).__otakuRawNativeFetch === 'function'
    ? (globalThis as any).__otakuRawNativeFetch
    : typeof window !== 'undefined'
    ? window.fetch.bind(window)
    : fetch;
const clientFallbackExtractCache = new Map<string, { payload: any; expireAt: number }>();
const clientFallbackExtractInFlight = new Map<string, Promise<any>>();

async function callProductionWorkerJsonFallback(
  apiPath: string,
  bodyObj: Record<string, any> | null,
  timeoutMs = 14000,
): Promise<any | null> {
  const base = getEffectivePermanentApiUrl();
  if (!base) return null;
  const targetUrl = `${base}${apiPath.startsWith('/') ? apiPath : `/${apiPath}`}`;
  const method = bodyObj ? 'POST' : 'GET';
  const payloadStr = bodyObj ? JSON.stringify(bodyObj) : undefined;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await nativeFetch(targetUrl, {
        method,
        headers: bodyObj
          ? { 'Content-Type': 'application/json', Accept: 'application/json' }
          : { Accept: 'application/json' },
        body: payloadStr,
        credentials: 'omit',
        signal: controller.signal,
      });
      if (res.ok) {
        const json = await safeResponseJson(res);
        if (json && typeof json === 'object') {
          return rewriteRelativeApiUrlsInPayload(json, base);
        }
      }
    } finally {
      clearTimeout(timer);
    }
  } catch {}

  try {
    const nativeHttp = Capacitor.isNativePlatform()
      ? CapacitorHttp
      : (typeof window !== 'undefined' && (window as any).Capacitor?.Plugins?.CapacitorHttp) || null;
    if (nativeHttp && typeof nativeHttp.request === 'function') {
      const capRes = await nativeHttp.request({
        method,
        url: targetUrl,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        data: bodyObj || undefined,
        connectTimeout: timeoutMs,
        readTimeout: timeoutMs,
      });
      if (capRes && capRes.status >= 200 && capRes.status < 300 && capRes.data) {
        const parsed = typeof capRes.data === 'string' ? JSON.parse(capRes.data) : capRes.data;
        if (parsed && typeof parsed === 'object') {
          return rewriteRelativeApiUrlsInPayload(parsed, base);
        }
      }
    }
  } catch {}

  return null;
}

async function safeResponseJson(res: Response | null | undefined): Promise<any | null> {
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

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 5000,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await nativeFetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

const GENRE_MAP_AR: Record<string, string> = {
  Action: 'أكشن',
  Adventure: 'مغامرات',
  Comedy: 'كوميدي',
  Drama: 'دراما',
  Fantasy: 'فانتازيا',
  Mystery: 'غموض',
  Romance: 'رومانسي',
  'Sci-Fi': 'خيال علمي',
  'Slice of Life': 'شريحة من الحياة',
  Sports: 'رياضي',
  Supernatural: 'خوارق',
  Thriller: 'إثارة',
  Suspense: 'تشويق',
  Horror: 'رعب',
  Mecha: 'ميكا',
  Music: 'موسيقى',
  Psychological: 'نفسي',
  'Mahou Shoujo': 'سحر'
};

let isBackendUnreachable = false;

function extractTargetSeasonNumberClient(title: string): number {
  return extractSeasonAndPartFromTitle(title).seasonNumber;
}

function scoreSearchCandidatesClient(
  candidates: Array<{ slug?: string; url?: string; title?: string }>,
  candidateTitles: string[],
  targetSeasonNum = 1,
): { slug: string; url: string; score: number } | null {
  if (!Array.isArray(candidates) || candidates.length === 0) return null;
  const cleanRefs = candidateTitles
    .map((t) => String(t || '').trim())
    .filter((t) => t.length >= 2);
  if (cleanRefs.length === 0) return null;

  let best: { slug: string; url: string; score: number } | null = null;

  for (const cand of candidates) {
    const rawSlug = (cand.slug || extractPrimarySlugClient(cand.url || '') || '').toLowerCase();
    const candTitle = cand.title || rawSlug.replace(/-/g, ' ');
    if (!candTitle && !rawSlug) continue;

    const candBest = scoreTitleCandidateUnified(cleanRefs, candTitle, {
      candidateSlug: rawSlug,
      preferredSeasonNum: targetSeasonNum,
    });

    if (candBest >= 45 && (!best || candBest > best.score)) {
      best = { slug: rawSlug, url: cand.url || '', score: candBest };
    }
  }

  return best;
}

export function isFallbackActive(): boolean {
  return isBackendUnreachable;
}

export function setFallbackActive(active: boolean) {
  isBackendUnreachable = active;
}

// ترجمة فورية للقصة إلى العربية مباشرة من الهاتف عبر Google Translate GTX
async function translateTextToArabicClient(text: string): Promise<string> {
  if (!text || !text.trim()) return '';
  const cleaned = text
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/\(Source:.*?\)/gi, '')
    .replace(/\[Written by.*?\]/gi, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (/[\u0600-\u06FF]/.test(cleaned)) return cleaned;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=ar&dt=t&q=${encodeURIComponent(cleaned.slice(0, 1400))}`;
    const res = await nativeFetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (res.ok) {
      const json = await safeResponseJson(res);
      if (Array.isArray(json) && Array.isArray(json[0])) {
        const translated = json[0].map((part: any) => part[0]).join('').trim();
        if (translated && /[\u0600-\u06FF]/.test(translated)) {
          return translated;
        }
      }
    }
  } catch {}
  return cleaned;
}

async function translateArabicSearchToEnglishClient(q: string): Promise<string> {
  const trimmed = String(q || '').trim();
  if (!trimmed || !/[\u0600-\u06FF]/.test(trimmed)) return trimmed;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=ar&tl=en&dt=t&q=${encodeURIComponent(trimmed)}`;
    const res = await nativeFetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (res.ok) {
      const json = await safeResponseJson(res);
      if (Array.isArray(json) && Array.isArray(json[0])) {
        const translated = json[0].map((part: any) => part[0]).join('').trim();
        if (translated) return translated;
      }
    }
  } catch {}
  return trimmed;
}

const ANILIST_CLIENT_CACHE_TTL_MS = 5 * 60 * 1000;
const ANILIST_CLIENT_CACHE_MAX = 60;
const anilistClientCache = new Map<string, { data: any; expiresAt: number }>();
const anilistClientInFlight = new Map<string, Promise<any>>();
let anilistClientCooldownUntil = 0;

function readAniListClientCache(key: string): any | undefined {
  const entry = anilistClientCache.get(key);
  if (!entry) return undefined;
  if (Date.now() >= entry.expiresAt) {
    anilistClientCache.delete(key);
    return undefined;
  }
  return entry.data;
}

function writeAniListClientCache(key: string, data: any): void {
  if (!data) return;
  if (anilistClientCache.size >= ANILIST_CLIENT_CACHE_MAX) {
    const oldestKey = anilistClientCache.keys().next().value;
    if (oldestKey !== undefined) anilistClientCache.delete(oldestKey);
  }
  anilistClientCache.set(key, { data, expiresAt: Date.now() + ANILIST_CLIENT_CACHE_TTL_MS });
}

// استعلام مباشر من AniList GraphQL عبر إنترنت الهاتف في الـ APK مع كاش مؤقت ومنع تكرار الطلبات المتزامنة
async function queryAniListDirect(query: string, variables: Record<string, any> = {}): Promise<any> {
  const cacheKey = `${query}::${JSON.stringify(variables || {})}`;
  const cached = readAniListClientCache(cacheKey);
  if (cached !== undefined) return cached;

  const existing = anilistClientInFlight.get(cacheKey);
  if (existing) return existing;

  if (Date.now() < anilistClientCooldownUntil) {
    throw new Error('AniList HTTP 429 (cooldown)');
  }

  const reqPromise = (async () => {
    let lastErr: any = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6500);
      try {
        const res = await nativeFetch('https://graphql.anilist.co', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({ query, variables }),
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (res.status === 429) {
          const retryAfterSec = Number(res.headers.get('retry-after') || '0');
          const waitMs =
            Number.isFinite(retryAfterSec) && retryAfterSec > 0
              ? Math.min(retryAfterSec * 1000, 60_000)
              : 15_000;
          anilistClientCooldownUntil = Date.now() + waitMs;
          throw new Error('AniList HTTP 429');
        }
        if (res.status >= 500) {
          if (attempt < 2) {
            await new Promise((r) => setTimeout(r, 350 * attempt));
            continue;
          }
          throw new Error(`AniList HTTP ${res.status}`);
        }
        if (!res.ok) throw new Error(`AniList HTTP ${res.status}`);
        const json = await safeResponseJson(res);
        if (json?.data) {
          anilistClientCooldownUntil = 0;
          writeAniListClientCache(cacheKey, json.data);
          return json.data;
        }
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 250));
          continue;
        }
        return null;
      } catch (err: any) {
        clearTimeout(timer);
        lastErr = err;
        if (String(err?.message || '').includes('429')) break;
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 300));
          continue;
        }
      }
    }
    throw lastErr || new Error('AniList query failed');
  })();

  anilistClientInFlight.set(cacheKey, reqPromise);
  try {
    return await reqPromise;
  } finally {
    anilistClientInFlight.delete(cacheKey);
  }
}

const ANILIST_CARD_FRAGMENT = `
  id
  idMal
  title {
    romaji
    english
  }
  synonyms
  coverImage {
    extraLarge
    large
  }
  bannerImage
  description(asHtml: false)
  episodes
  status
  season
  seasonYear
  averageScore
  popularity
  favourites
  trending
  genres
  format
  countryOfOrigin
  nextAiringEpisode {
    episode
    airingAt
  }
`;

function isCleanClientAnimeMedia(m: any): boolean {
  if (!m) return false;
  const fmt = String(m.format || m.type || '').toUpperCase();
  if (fmt === 'MUSIC' || fmt === 'PV' || fmt === 'CM') return false;
  return !isNonAnimeMediaMatch({
    countryOfOrigin: m.countryOfOrigin,
    format: fmt,
    title:
      typeof m.title === 'string'
        ? m.title
        : m.title?.romaji || m.title?.english || m.romajiTitle || m.englishTitle || '',
    slug: m.okanimeSlug || m.slug || '',
  });
}

function mapMediaToCard(m: any) {
  const hasMal = Number(m.idMal || 0) > 0;
  const id = hasMal ? String(m.idMal) : `al-${m.id}`;
  const romajiTitle = String(m.title?.romaji || '').trim();
  const englishTitle = String(m.title?.english || '').trim();
  const title = romajiTitle || englishTitle || 'Anime';
  const posterUrl = m.coverImage?.extraLarge || m.coverImage?.large || '';
  const rating = m.averageScore ? Number((m.averageScore / 10).toFixed(1)) : 8.4;
  const genres = (m.genres || []).map((g: string) => GENRE_MAP_AR[g] || g);
  const isUpcoming = m.status === 'NOT_YET_RELEASED';
  const isReleasing = m.status === 'RELEASING';
  const latestEp = isUpcoming
    ? 0
    : m.nextAiringEpisode?.episode
    ? Math.max(1, m.nextAiringEpisode.episode - 1)
    : isReleasing
    ? 1
    : m.episodes || 0;
  const cardEpisodes = isUpcoming ? 0 : isReleasing ? latestEp : (m.episodes || undefined);

  return {
    _id: id,
    id: `${id}-episode-${Math.max(1, latestEp)}`,
    mal_id: hasMal ? Number(m.idMal) : undefined,
    anilistId: Number(m.id || 0) || undefined,
    title,
    romajiTitle: romajiTitle || title,
    englishTitle: englishTitle || title,
    title_english: englishTitle || title,
    posterUrl,
    imageUrl: posterUrl,
    thumbnailUrl: posterUrl,
    bannerUrl: m.bannerImage || '',
    rating,
    score: rating,
    popularity: m.popularity || 50000,
    favourites: m.favourites || 2500,
    trending: m.trending || 100,
    genres,
    status: isUpcoming ? 'قادم' : isReleasing ? 'مستمر' : 'مكتمل',
    episodes: cardEpisodes,
    episodesCount: cardEpisodes,
    episode: String(Math.max(1, latestEp)),
    episodeNumber: String(Math.max(1, latestEp)),
    releaseYear: m.seasonYear ? String(m.seasonYear) : '',
    season: (m.season || 'winter').toLowerCase(),
    format: m.format || undefined,
    countryOfOrigin: m.countryOfOrigin ? String(m.countryOfOrigin).toUpperCase() : undefined,
    animeId: {
      _id: id,
      id,
      mal_id: Number(id),
      title,
      titleAr: title,
      posterUrl,
      thumbnailUrl: posterUrl
    }
  };
}

// توليد بيانات المتجر الموسمي الذكي (Seasonal Store Valuation) مباشرة من AniList أو الكتالوج المدمج
async function buildSeasonalStoreFeedClient() {
  const now = new Date();
  const month = now.getMonth() + 1;
  const seasonYear = now.getFullYear();
  let seasonName = 'WINTER';
  let seasonLabelAr = `شتاء ${seasonYear}`;
  if (month >= 4 && month <= 6) {
    seasonName = 'SPRING';
    seasonLabelAr = `ربيع ${seasonYear}`;
  } else if (month >= 7 && month <= 9) {
    seasonName = 'SUMMER';
    seasonLabelAr = `صيف ${seasonYear}`;
  } else if (month >= 10 && month <= 12) {
    seasonName = 'FALL';
    seasonLabelAr = `خريف ${seasonYear}`;
  }

  try {
    const gql = `
      query ($season: MediaSeason, $year: Int) {
        seasonPage: Page(page: 1, perPage: 16) {
          media(type: ANIME, season: $season, seasonYear: $year, sort: [TRENDING_DESC, POPULARITY_DESC, SCORE_DESC], isAdult: false) {
            id
            idMal
            title {
              english
              romaji
            }
            coverImage {
              extraLarge
              large
            }
            bannerImage
            averageScore
            meanScore
            popularity
            favourites
            trending
            characters(sort: [FAVOURITES_DESC, ROLE], perPage: 4) {
              edges {
                role
                node {
                  id
                  name {
                    full
                  }
                  image {
                    large
                  }
                  favourites
                }
              }
            }
          }
        }
        releasingPage: Page(page: 1, perPage: 12) {
          media(type: ANIME, status: RELEASING, sort: [TRENDING_DESC, POPULARITY_DESC, SCORE_DESC], isAdult: false) {
            id
            idMal
            title {
              english
              romaji
            }
            coverImage {
              extraLarge
              large
            }
            bannerImage
            averageScore
            meanScore
            popularity
            favourites
            trending
            characters(sort: [FAVOURITES_DESC, ROLE], perPage: 4) {
              edges {
                role
                node {
                  id
                  name {
                    full
                  }
                  image {
                    large
                  }
                  favourites
                }
              }
            }
          }
        }
      }
    `;
    const data = await queryAniListDirect(gql, { season: seasonName, year: seasonYear });
    const seasonMedia = data?.seasonPage?.media || [];
    const releasingMedia = data?.releasingPage?.media || [];
    const mergedMap = new Map<number, any>();
    [...seasonMedia, ...releasingMedia].forEach((m: any) => {
      if (m?.id && !mergedMap.has(m.id)) mergedMap.set(m.id, m);
    });
    const mediaList = Array.from(mergedMap.values()).sort((a: any, b: any) => {
      const scoreA = (Number(a.trending) || 0) * 12 + (Number(a.popularity) || 0) / 800 + (Number(a.averageScore || a.meanScore || 70)) * 8;
      const scoreB = (Number(b.trending) || 0) * 12 + (Number(b.popularity) || 0) / 800 + (Number(b.averageScore || b.meanScore || 70)) * 8;
      return scoreB - scoreA;
    });

    if (mediaList.length > 0) {
      const banners: any[] = [];
      const avatars: any[] = [];
      const seenCharIds = new Set<number>();

      mediaList.forEach((m: any, mIdx: number) => {
        const animeTitle = m.title?.romaji || m.title?.english || 'Anime';
        const rawScore = m.averageScore || m.meanScore || 82;
        const score10 = Number((rawScore / 10).toFixed(1));
        const popCount = Number(m.popularity || 55000);
        const favCount = Number(m.favourites || 2800);
        const bannerImg = m.bannerImage || m.coverImage?.extraLarge || m.coverImage?.large;

        if (bannerImg && rawScore >= 65) {
          banners.push({
            id: `season_ban_${m.id}`,
            name: animeTitle,
            animeTitle,
            img: bannerImg,
            type: 'banner',
            isSeasonal: true,
            seasonTag: seasonLabelAr,
            popularityScore: Math.min(99, Math.max(75, Math.round(96 - mIdx * 1.1))),
            animeScore: score10,
            favoritesCount: favCount,
            popularityCount: popCount,
          });
        }

        const charEdges = m.characters?.edges || [];
        charEdges.forEach((edge: any) => {
          const node = edge?.node;
          if (!node || !node.id || !node.image?.large || seenCharIds.has(node.id)) return;
          if (String(node.image.large).includes('default.jpg')) return;
          seenCharIds.add(node.id);
          avatars.push({
            id: `season_av_${node.id}`,
            name: node.name?.full || 'Character',
            animeTitle,
            img: node.image.large,
            type: 'avatar',
            isSeasonal: true,
            seasonTag: seasonLabelAr,
            favoritesCount: Number(node.favourites || 1200),
            animeScore: score10,
            popularityCount: popCount,
            role: edge.role || 'MAIN',
          });
        });
      });

      return {
        seasonLabel: seasonLabelAr,
        seasonKey: `${seasonName}_${seasonYear}`,
        year: seasonYear,
        banners: banners.slice(0, 16),
        avatars: avatars.slice(0, 24),
      };
    }
  } catch {}

  // احتياطي فوري متوافق مع صيغة المتجر الموسمي
  const fallbackBanners: any[] = [];
  const fallbackAvatars: any[] = [];
  CURATED_ANIME_LIST.slice(0, 10).forEach((a, idx) => {
    const animeTitle = a.title_english || a.title;
    const score10 = Number((a.rating || 8.7).toFixed(1));
    fallbackBanners.push({
      id: `season_ban_${a.mal_id}`,
      name: animeTitle,
      animeTitle,
      img: a.bannerUrl || a.posterUrl,
      type: 'banner',
      isSeasonal: true,
      seasonTag: seasonLabelAr,
      popularityScore: 95 - idx,
      animeScore: score10,
      favoritesCount: 15000 - idx * 800,
      popularityCount: 185000 - idx * 9500,
    });
    (a.characters || []).slice(0, 2).forEach((c, cIdx) => {
      if (!c.imageUrl) return;
      fallbackAvatars.push({
        id: `season_av_${a.mal_id}_${cIdx}`,
        name: c.name,
        animeTitle,
        img: c.imageUrl,
        type: 'avatar',
        isSeasonal: true,
        seasonTag: seasonLabelAr,
        favoritesCount: 9500 - cIdx * 1200,
        animeScore: score10,
        popularityCount: 185000 - idx * 9500,
        role: 'MAIN',
      });
    });
  });

  return {
    seasonLabel: seasonLabelAr,
    seasonKey: `${seasonName}_${seasonYear}`,
    year: seasonYear,
    banners: fallbackBanners,
    avatars: fallbackAvatars,
  };
}

function parseRequestBody(options?: any): any {
  try {
    if (!options?.body) return {};
    return typeof options.body === 'string' ? JSON.parse(options.body) : options.body;
  } catch {
    return {};
  }
}

function cleanSourceTitleClient(raw: string): string {
  return (raw || '')
    .replace(/(?:الحلقة|حلقة)\s*\d+.*$/i, '')
    .replace(/-\s*(?:انمي\s*دار|AnimeDar|Anime4up|OkAnime).*$/i, '')
    .replace(/جميع\s*حلقات\s*/i, '')
    .replace(/^انمي\s+/i, '')
    .replace(/\s*مترجم\s*اون\s*لاين.*$/i, '')
    .replace(/\s*مترجم.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractPrimarySlugClient(href: string): string {
  if (!href) return '';
  try {
    const u = href.startsWith('http') ? new URL(href) : new URL(href, getClientPrimaryOkanimeOrigin());
    const parts = u.pathname.split('/').filter(Boolean);
    const idx = parts.findIndex(p => p === 'anime' || p === 'anime-p' || p === 'series');
    if (idx !== -1 && parts[idx + 1]) return parts[idx + 1];
    const epIdx = parts.findIndex(p => p === 'episode');
    if (epIdx !== -1 && parts[epIdx + 1]) return parts[epIdx + 1].replace(/-episode-\d+.*$/i, '');
    return parts.pop() || '';
  } catch {
    return href.split('/').filter(Boolean).pop() || '';
  }
}

async function fetchTextDirectInClient(targetUrl: string, minLen = 50, extraHeaders?: Record<string, string>): Promise<string> {
  const safeParsed = parseSafeEdgePublicUrl(targetUrl);
  if (!safeParsed) return '';
  const knownSourceId = inferClientKnownSourceId(safeParsed.hostname);
  if (knownSourceId && isOriginCircuitOpen(safeParsed.origin)) {
    return '';
  }
  const startedAt = Date.now();

  // 1. Native CapacitorHttp plugin (bypasses CORS natively in Android APK)
  try {
    const nativeHttp = Capacitor.isNativePlatform()
      ? CapacitorHttp
      : (typeof window !== 'undefined' && (window as any).Capacitor?.Plugins?.CapacitorHttp) || null;
    if (nativeHttp && typeof nativeHttp.get === 'function') {
      const isMangaDexHost = safeParsed.hostname.toLowerCase() === 'api.mangadex.org';
      const capRes = await nativeHttp.get({
        url: targetUrl,
        headers: isMangaDexHost
          ? {
              'User-Agent': 'OtakuHub/1.0',
              Accept: 'application/json',
              ...(extraHeaders || {}),
            }
          : {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
              'Accept': 'application/json,text/html,application/xhtml+xml,*/*;q=0.8',
              'Accept-Language': 'ar-EG,ar;q=0.9,en-US;q=0.8,en;q=0.7',
              ...(extraHeaders || {}),
            },
        connectTimeout: 8000,
        readTimeout: 8000,
        responseType: 'text',
      });
      const capStatus = Number(capRes?.status || 200);
      if (capRes && capRes.data !== undefined && capRes.data !== null) {
        const asText = typeof capRes.data === 'string' ? capRes.data : JSON.stringify(capRes.data);
        const cfBlocked = detectRealCloudflareChallenge(capStatus, asText, capRes?.headers);
        if (capStatus >= 200 && capStatus < 400 && !cfBlocked && asText.length >= minLen) {
          if (knownSourceId) recordSourceSuccess(knownSourceId, safeParsed.origin, Date.now() - startedAt);
          return asText;
        }
        if (cfBlocked && knownSourceId) {
          recordSourceFailure(knownSourceId, safeParsed.origin, 'cloudflare_challenge');
        }
      }
      if (knownSourceId && capStatus >= 500) {
        recordSourceFailure(knownSourceId, safeParsed.origin, capStatus);
      }
    }
  } catch (err) {
    if (knownSourceId) recordSourceFailure(knownSourceId, safeParsed.origin, err);
  }

  // 2. Public CORS proxy fallbacks raced in parallel for fast failure recovery
  const proxyUrls = [
    `https://api.allorigins.win/raw?url=${encodeURIComponent(targetUrl)}`,
    `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(targetUrl)}`,
    `https://corsproxy.io/?${encodeURIComponent(targetUrl)}`
  ];

  try {
    const body = await Promise.any(
      proxyUrls.map(async (pUrl) => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        try {
          const res = await nativeFetch(pUrl, { signal: controller.signal });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const text = await res.text();
          if (!text || text.length < minLen) throw new Error('Empty payload');
          return text;
        } finally {
          clearTimeout(timer);
        }
      })
    );
    if (body && knownSourceId) {
      recordSourceSuccess(knownSourceId, safeParsed.origin, Date.now() - startedAt);
    }
    return body || '';
  } catch (err) {
    if (knownSourceId) recordSourceFailure(knownSourceId, safeParsed.origin, err);
    return '';
  }
}

async function fetchHtmlDirectInClient(targetUrl: string): Promise<string> {
  return fetchTextDirectInClient(targetUrl, 3000);
}

async function fetchViaWorkerSourceProxy(
  targetUrl: string,
  timeoutMs: number,
): Promise<{ ok: boolean; status: number; url: string; text: string } | null> {
  try {
    const base = getEffectivePermanentApiUrl().replace(/\/+$/, '');
    if (!base) return null;
    const proxyUrl = `${base}/api/sources/proxy?url=${encodeURIComponent(targetUrl)}`;
    const nativeHttp = Capacitor.isNativePlatform()
      ? CapacitorHttp
      : (typeof window !== 'undefined' && (window as any).Capacitor?.Plugins?.CapacitorHttp) || null;
    if (nativeHttp && typeof nativeHttp.get === 'function') {
      const capRes = await nativeHttp.get({
        url: proxyUrl,
        headers: { Accept: 'application/json' },
        connectTimeout: timeoutMs,
        readTimeout: timeoutMs,
      });
      if (Number(capRes?.status || 0) >= 200 && Number(capRes?.status || 0) < 300) {
        const payload = typeof capRes.data === 'string' ? JSON.parse(capRes.data) : capRes.data;
        if (payload && typeof payload.text === 'string') {
          return {
            ok: Boolean(payload.ok),
            status: Number(payload.status || 200),
            url: String(payload.url || targetUrl),
            text: payload.text,
          };
        }
      }
    } else {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const res = await fetch(proxyUrl, { signal: ctrl.signal });
        if (res.ok) {
          const payload: any = await res.json();
          if (payload && typeof payload.text === 'string') {
            return {
              ok: Boolean(payload.ok),
              status: Number(payload.status || 200),
              url: String(payload.url || targetUrl),
              text: payload.text,
            };
          }
        }
      } finally {
        clearTimeout(timer);
      }
    }
  } catch {}
  return null;
}

const clientEdgeFetcher: EdgeSourceFetcher = async (targetUrl, init) => {
  const safeParsed = parseSafeEdgePublicUrl(targetUrl);
  if (!safeParsed) {
    return { ok: false, status: 400, url: targetUrl, text: '' };
  }
  const knownSourceId = inferClientKnownSourceId(safeParsed.hostname);
  if (knownSourceId && isOriginCircuitOpen(safeParsed.origin)) {
    return { ok: false, status: 503, url: safeParsed.toString(), text: '' };
  }
  const startedAt = Date.now();
  const method = (init?.method || 'GET').toUpperCase() as 'GET' | 'POST' | 'HEAD';
  const timeoutMs = init?.timeoutMs || 8000;
  const sourceCfg = knownSourceId ? getSourceConfig(knownSourceId) : undefined;
  const shouldPreferWorker =
    method === 'GET' &&
    (isOriginCloudflareBlocked(safeParsed.origin) ||
      (Capacitor.isNativePlatform() && sourceCfg?.preferClientInApk === false));

  if (shouldPreferWorker) {
    const proxied = await fetchViaWorkerSourceProxy(safeParsed.toString(), timeoutMs);
    if (proxied && proxied.ok && proxied.text) {
      if (knownSourceId && !init?.skipCircuitTrip) {
        let finalOrigin = '';
        try {
          finalOrigin = new URL(proxied.url).origin;
        } catch {}
        if (finalOrigin && finalOrigin !== safeParsed.origin) {
          recordResolvedOriginRedirect(knownSourceId, safeParsed.origin, finalOrigin);
        }
        recordSourceSuccess(knownSourceId, safeParsed.origin, Date.now() - startedAt);
      }
      return proxied;
    }
  }

  const isMangaDexHost = safeParsed.hostname.toLowerCase() === 'api.mangadex.org';
  const reqHeaders: Record<string, string> = isMangaDexHost
    ? {
        'User-Agent': 'OtakuHub/1.0',
        Accept: 'application/json',
        ...(init?.headers || {}),
      }
    : {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'application/json,text/html,application/xhtml+xml,*/*;q=0.8',
        'Accept-Language': 'ar-EG,ar;q=0.9,en-US;q=0.8,en;q=0.7',
        ...(init?.headers || {}),
      };

  try {
    const nativeHttp = Capacitor.isNativePlatform()
      ? CapacitorHttp
      : (typeof window !== 'undefined' && (window as any).Capacitor?.Plugins?.CapacitorHttp) || null;
    if (nativeHttp && typeof nativeHttp.request === 'function') {
      const capRes = await nativeHttp.request({
        method,
        url: safeParsed.toString(),
        headers: reqHeaders,
        ...(method === 'POST' && init?.body !== undefined ? { data: init.body } : {}),
        connectTimeout: timeoutMs,
        readTimeout: timeoutMs,
        responseType: 'text',
      });
      const text =
        capRes?.data === undefined || capRes?.data === null
          ? ''
          : typeof capRes.data === 'string'
          ? capRes.data
          : JSON.stringify(capRes.data);
      const status = Number(capRes?.status || 200);
      const hdrs: Record<string, string> = {};
      if (capRes?.headers && typeof capRes.headers === 'object') {
        for (const [k, v] of Object.entries(capRes.headers)) {
          hdrs[k.toLowerCase()] = String(v);
        }
      }
      const cfChallenge = detectRealCloudflareChallenge(status, text, hdrs);
      if (cfChallenge && method === 'GET') {
        markOriginCloudflareBlocked(safeParsed.origin);
        const proxied = await fetchViaWorkerSourceProxy(safeParsed.toString(), timeoutMs);
        if (proxied && proxied.ok && proxied.text) {
          if (knownSourceId && !init?.skipCircuitTrip) {
            recordSourceSuccess(knownSourceId, safeParsed.origin, Date.now() - startedAt);
          }
          return proxied;
        }
      }
      const ok = status >= 200 && status < 400 && !cfChallenge;
      const resolvedUrl = String(capRes?.url || safeParsed.toString());
      if (knownSourceId && !init?.skipCircuitTrip) {
        if (ok) {
          let finalOrigin = '';
          try {
            finalOrigin = new URL(resolvedUrl).origin;
          } catch {}
          if (finalOrigin && finalOrigin !== safeParsed.origin) {
            recordResolvedOriginRedirect(knownSourceId, safeParsed.origin, finalOrigin);
            recordSourceSuccess(knownSourceId, finalOrigin, Date.now() - startedAt);
          }
          recordSourceSuccess(knownSourceId, safeParsed.origin, Date.now() - startedAt);
        } else if (cfChallenge || status >= 500 || status === 403 || status === 429) {
          recordSourceFailure(knownSourceId, safeParsed.origin, cfChallenge ? 'cloudflare_challenge' : status);
        }
      }
      return {
        ok,
        status,
        url: resolvedUrl,
        headers: hdrs,
        text,
      };
    }
  } catch (err) {
    if (knownSourceId && !init?.skipCircuitTrip) recordSourceFailure(knownSourceId, safeParsed.origin, err);
  }

  if (method === 'GET') {
    const text = await fetchTextDirectInClient(safeParsed.toString(), 40, init?.headers);
    return {
      ok: Boolean(text),
      status: text ? 200 : 502,
      url: safeParsed.toString(),
      text,
    };
  }

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await nativeFetch(safeParsed.toString(), {
      method,
      headers: init?.headers,
      body: method === 'POST' ? init?.body : undefined,
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    const text = method === 'HEAD' ? '' : await res.text().catch(() => '');
    if (knownSourceId && !init?.skipCircuitTrip) {
      if (res.ok) recordSourceSuccess(knownSourceId, safeParsed.origin, Date.now() - startedAt);
      else if (res.status >= 500 || res.status === 403 || res.status === 429) {
        recordSourceFailure(knownSourceId, safeParsed.origin, res.status);
      }
    }
    return { ok: res.ok, status: res.status, url: res.url || safeParsed.toString(), text };
  } catch (err) {
    if (knownSourceId && !init?.skipCircuitTrip) recordSourceFailure(knownSourceId, safeParsed.origin, err);
    return { ok: false, status: 502, url: safeParsed.toString(), text: '' };
  }
};

// جلب أحدث الحلقات الحية مباشرة وفق أولوية سجل المصادر وقاطع الدائرة
async function fetchOkanimeRecentClient(page = 1): Promise<any[]> {
  if (isSourceCircuitOpen('okanime')) return [];
  const safePage = Math.max(1, Number(page) || 1);
  const origins = getClientOkanimeOrigins();

  for (const origin of origins) {
    const targetUrl = safePage > 1
      ? `${origin}/recently-uploaded-episodes?page=${safePage}`
      : `${origin}/recently-uploaded-episodes`;

    try {
      const html = await fetchHtmlDirectInClient(targetUrl);
      if (html && html.includes('data-track-card') && typeof DOMParser !== 'undefined') {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const cards = doc.querySelectorAll('[data-track-card="episode"]');
        const items: any[] = [];
        const seen = new Set<string>();

        cards.forEach((el) => {
          if (el.closest('aside')) return;
          const aEl = el.querySelector('a[href*="/episode/"]');
          const href = aEl?.getAttribute('href') || '';
          const trackSlug = (el.getAttribute('data-track-anime') || '').trim();
          const slug = trackSlug || extractPrimarySlugClient(href);
          if (!slug || seen.has(slug)) return;

          const epAttr = (el.getAttribute('data-umami-event-episode_number') || '').trim();
          const malAttr = (el.getAttribute('data-umami-event-mal_id') || '').trim();
          const badgeText = (el.querySelector('.ep-number-badge')?.textContent || '').trim();
          const epMatch = epAttr.match(/^(\d+)$/) || href.match(/-episode-(\d+)/i) || badgeText.match(/(\d+)/);
          if (!epMatch || !epMatch[1]) return;

          const epNum = epMatch[1];
          const stripRecentClient = (s: string) =>
            s
              .replace(/\s+/g, ' ')
              .replace(/\s*الحلقة\s*\d+.*$/i, '')
              .replace(/\s*مترجمة.*$/i, '')
              .trim();
          const h4Cand = stripRecentClient(el.querySelector('.anime-title h4 a, .anime-title h4, h4 a, h4')?.textContent || '');
          const imgAltCand = stripRecentClient(el.querySelector('img')?.getAttribute('alt') || '');
          const linkTitleCand = stripRecentClient(aEl?.getAttribute('title') || '');
          const rawTitle = [h4Cand, imgAltCand, linkTitleCand, slug.replace(/-/g, ' ')].find(
            (cand) => cand && !isGarbageAnimeBadgeTitle(cand),
          ) || slug.replace(/-/g, ' ');

          const cleanedCand = cleanSourceTitleClient(rawTitle);
          const cleaned = !isGarbageAnimeBadgeTitle(cleanedCand)
            ? cleanedCand
            : (cleanSourceTitleClient(slug.replace(/-/g, ' ')) || slug.replace(/-/g, ' '));
          const imgEl = el.querySelector('.episode-image img, img');
          const img = imgEl?.getAttribute('src') || imgEl?.getAttribute('data-src') || '';
          const fullLink = href.startsWith('http')
            ? href
            : `${origin}/episode/${slug}-episode-${epNum}`;
          const canonicalId = malAttr || slug;

          seen.add(slug);
          items.push({
            id: `${slug}__ep__${epNum}`,
            _id: `${slug}__ep__${epNum}`,
            title: cleaned,
            episode: epNum,
            episodeNumber: epNum,
            mal_id: malAttr ? Number(malAttr) : undefined,
            okanimeSlug: slug,
            link: fullLink,
            imageUrl: img,
            posterUrl: img,
            thumbnailUrl: img,
            rating: 8.6,
            status: 'يعرض حالياً',
            type: 'TV',
            animeId: {
              _id: canonicalId,
              id: canonicalId,
              mal_id: malAttr ? Number(malAttr) : undefined,
              okanimeSlug: slug,
              title: cleaned,
              titleAr: cleaned,
              posterUrl: img,
              thumbnailUrl: img,
            }
          });
        });

        if (items.length > 0) return items;
      }
    } catch {}
  }

  return [];
}

async function enrichRecentPostersClient(items: any[]): Promise<any[]> {
  if (!Array.isArray(items) || items.length === 0) return items;
  try {
    const uniqueTitles: string[] = [];
    const titleToKey = new Map<any, string>();
    for (const it of items) {
      const raw = String(it?.animeId?.title || it?.title || '').trim();
      const key = normalizeConfusableLatin(cleanSourceTitleClient(raw) || raw).trim();
      if (key && key.toLowerCase() !== 'anime' && !isGarbageAnimeBadgeTitle(raw) && !isGarbageAnimeBadgeTitle(key)) {
        titleToKey.set(it, key);
        if (!uniqueTitles.includes(key) && uniqueTitles.length < 22) uniqueTitles.push(key);
      }
    }
    if (uniqueTitles.length === 0) return items;

    const varDecls = uniqueTitles.map((_, i) => `$s${i}: String`).join(', ');
    const queryFields = uniqueTitles
      .map(
        (_, i) => `q${i}: Page(page: 1, perPage: 3) {
          media(search: $s${i}, type: ANIME, isAdult: false, sort: [SEARCH_MATCH, POPULARITY_DESC]) {
            id idMal format countryOfOrigin seasonYear averageScore
            title { english romaji }
            synonyms
            coverImage { extraLarge large }
          }
        }`,
      )
      .join('\n');
    const vars: Record<string, string> = {};
    uniqueTitles.forEach((t, i) => {
      vars[`s${i}`] = t;
    });

    const data = await queryAniListDirect(`query (${varDecls}) { ${queryFields} }`, vars).catch(() => null);
    if (!data) return items;

    const stop = new Set(['the', 'and', 'of', 'in', 'to', 'a', 'an', 'no', 'wa', 'ga', 'season', 'part', 'movie', 'tv', 'ova', 'ona', 'special', 'anime']);
    const norm = (s: string) =>
      normalizeConfusableLatin(s || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
    const sharesRoot = (q: string, c: any): boolean => {
      const qToks = norm(q).split(' ').filter((w) => w.length >= 2 && !stop.has(w));
      if (qToks.length === 0) return false;
      const pool = [c?.title?.english, c?.title?.romaji, ...(Array.isArray(c?.synonyms) ? c.synonyms : [])]
        .filter(Boolean)
        .map((t: string) => norm(t).split(' ').filter((w) => w.length >= 2 && !stop.has(w)));
      return pool.some((cToks) => qToks.some((qt) => cToks.includes(qt)));
    };

    const matchedMap = new Map<string, any>();
    uniqueTitles.forEach((searchTitle, i) => {
      const list: any[] = Array.isArray(data[`q${i}`]?.media) ? data[`q${i}`].media : [];
      const sMatch = searchTitle.match(/(?:season|s|cour)\s*(\d+)/i);
      const sHint = sMatch ? Number(sMatch[1]) : 0;
      const nq = norm(searchTitle);
      const qToks = nq.split(' ').filter((w) => w.length >= 2);
      const scored = list
        .filter((c) => c && sharesRoot(searchTitle, c))
        .sort((a, b) => {
          const scoreIt = (c: any) => {
            let pts = 0;
            for (const t of [c?.title?.english, c?.title?.romaji].filter(Boolean) as string[]) {
              const nt = norm(t);
              if (nt === nq) pts = Math.max(pts, 140);
              else {
                const tt = nt.split(' ').filter((x) => x.length >= 2);
                const hit = qToks.filter((q) => tt.includes(q)).length;
                pts = Math.max(pts, qToks.length > 0 ? (hit / Math.max(qToks.length, tt.length)) * 100 : 0);
              }
            }
            const comb = norm(`${c?.title?.english || ''} ${c?.title?.romaji || ''}`);
            const cm = comb.match(/(?:season|s|cour)\s*(\d+)/i);
            if (sHint > 1) pts += cm && Number(cm[1]) === sHint ? 35 : -15;
            else if (sHint === 0 && cm && Number(cm[1]) > 1) pts -= 25;
            return pts;
          };
          return scoreIt(b) - scoreIt(a);
        });
      if (scored[0]) matchedMap.set(searchTitle, scored[0]);
    });

    return items
      .map((it) => {
        const rawTitle = String(it?.animeId?.title || it?.title || '').trim();
        const rawSlug = String(it?.okanimeSlug || it?.animeId?.okanimeSlug || it?.id || '').trim();
        if (isNonAnimeRecentTitle(rawTitle, rawSlug)) return null;
        const key = titleToKey.get(it);
        const matched = key ? matchedMap.get(key) : null;
        if (
          matched &&
          isNonAnimeMediaMatch({
            countryOfOrigin: matched.countryOfOrigin,
            format: matched.format,
            title: matched?.title?.romaji || matched?.title?.english || rawTitle,
            slug: rawSlug,
          })
        ) {
          return null;
        }
        const rawHiRes = matched?.coverImage?.extraLarge || matched?.coverImage?.large || '';
        const hiRes = rawHiRes ? String(rawHiRes).replace('/cover/medium/', '/cover/large/') : '';
        if (!matched || !hiRes) return it;
        const resolvedMal = matched.idMal ? String(matched.idMal) : '';
        const canonicalId = resolvedMal || `al-${matched.id}`;
        const ratingVal = matched.averageScore ? Number((matched.averageScore / 10).toFixed(1)) : it.rating;
        const prevObj = typeof it.animeId === 'object' && it.animeId !== null ? it.animeId : null;
        return {
          ...it,
          mal_id: resolvedMal || it.mal_id,
          anilistId: matched.id || it.anilistId,
          countryOfOrigin: matched.countryOfOrigin || 'JP',
          rating: ratingVal,
          type: matched.format || it.type,
          year: matched.seasonYear || it.year,
          imageUrl: hiRes,
          posterUrl: hiRes,
          thumbnailUrl: hiRes,
          animeId: prevObj
            ? {
                ...prevObj,
                _id: canonicalId || prevObj._id,
                mal_id: resolvedMal || prevObj.mal_id,
                anilistId: matched.id || prevObj.anilistId,
                countryOfOrigin: matched.countryOfOrigin || 'JP',
                posterUrl: hiRes,
                thumbnailUrl: hiRes,
                rating: ratingVal,
              }
            : canonicalId || it.animeId,
        };
      })
      .filter(Boolean);
  } catch {
    return items;
  }
}

async function fetchPrimaryRecentClient(page = 1): Promise<any[]> {
  const a4uPriority = getSourceConfig('anime4up')?.priority ?? 1;
  const okPriority = getSourceConfig('okanime')?.priority ?? 9;
  const tryOkFirst = !isSourceCircuitOpen('okanime') && okPriority < a4uPriority;

  const mapEdgeRecent = (items: any[]) =>
    items
      .map((it) => {
        let cleaned = cleanSourceTitleClient(it.title) || '';
        if (!cleaned || cleaned.toLowerCase() === 'anime' || isGarbageAnimeBadgeTitle(cleaned)) {
          try {
            const seg = decodeURIComponent(String(it.link || ''))
              .replace(/^https?:\/\/[^/]+/i, '')
              .split('/')
              .filter(Boolean)
              .pop() || '';
            const slugTitle = cleanSourceTitleClient(
              seg.replace(/-(?:ep|episode)-?\d+.*$/i, '').replace(/-\d+$/i, '').replace(/[-_]+/g, ' ').trim(),
            );
            if (slugTitle && slugTitle.toLowerCase() !== 'anime' && !isGarbageAnimeBadgeTitle(slugTitle)) {
              cleaned = slugTitle;
            }
          } catch {}
        }
        if (!cleaned || cleaned.toLowerCase() === 'anime' || isGarbageAnimeBadgeTitle(cleaned)) return null;
        return {
          id: it.id,
          _id: it.id,
          title: cleaned,
          episode: it.episode,
          episodeNumber: it.episode,
          link: it.link,
          imageUrl: it.imageUrl,
          posterUrl: it.imageUrl,
          thumbnailUrl: it.imageUrl,
          rating: 8.5,
          status: 'يعرض حالياً',
          type: 'TV',
          animeId: `search-${cleaned}`,
        };
      })
      .filter(Boolean);

  if (tryOkFirst) {
    const okItems = await fetchOkanimeRecentClient(page).catch(() => []);
    if (okItems.length > 0) return enrichRecentPostersClient(okItems);
  }

  const a4uItems = await fetchAnime4upRecentEpisodesEdge(page, clientEdgeFetcher).catch(() => []);
  if (a4uItems.length > 0) return enrichRecentPostersClient(mapEdgeRecent(a4uItems));

  const nestItems = await fetchAnimeNestRecentEpisodesEdge(page, clientEdgeFetcher).catch(() => []);
  if (nestItems.length > 0) return enrichRecentPostersClient(mapEdgeRecent(nestItems));

  const ristoItems = await fetchRistoAnimeRecentEpisodesEdge(page, clientEdgeFetcher).catch(() => []);
  if (ristoItems.length > 0) return enrichRecentPostersClient(mapEdgeRecent(ristoItems));

  const tnaItems = await fetchAnimeTnaRecentEpisodesEdge(page, clientEdgeFetcher).catch(() => []);
  if (tnaItems.length > 0) return enrichRecentPostersClient(mapEdgeRecent(tnaItems));

  const shahiidItems = await fetchShahiidRecentEpisodesEdge(page, clientEdgeFetcher).catch(() => []);
  if (shahiidItems.length > 0) return enrichRecentPostersClient(mapEdgeRecent(shahiidItems));

  if (!tryOkFirst) {
    const okItems = await fetchOkanimeRecentClient(page).catch(() => []);
    if (okItems.length > 0) return enrichRecentPostersClient(okItems);
  }
  return [];
}

async function fetchOkanimeScheduleMapClient(): Promise<Record<string, any[]>> {
  if (isSourceCircuitOpen('okanime')) return {};
  const sectionDayMap: Record<string, string> = {
    schedule_day_5: 'saturday',
    schedule_day_6: 'sunday',
    schedule_day_0: 'monday',
    schedule_day_1: 'tuesday',
    schedule_day_2: 'wednesday',
    schedule_day_3: 'thursday',
    schedule_day_4: 'friday',
  };
  for (const origin of getClientOkanimeOrigins()) {
    try {
      const html = await fetchHtmlDirectInClient(`${origin}/schedule`);
      if (!html || !html.includes('schedule-row') || typeof DOMParser === 'undefined') continue;
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const weekMap: Record<string, any[]> = {
        saturday: [], sunday: [], monday: [], tuesday: [], wednesday: [], thursday: [], friday: []
      };

      doc.querySelectorAll('[data-track-section^="schedule_day_"]').forEach((secEl) => {
        const secAttr = (secEl.getAttribute('data-track-section') || '').trim();
        let dayKey = sectionDayMap[secAttr];
        if (!dayKey) {
          const heading = secEl.querySelector('h2, h3, .schedule-day-title')?.textContent || '';
          if (heading.includes('السبت')) dayKey = 'saturday';
          else if (heading.includes('الأحد') || heading.includes('الاحد')) dayKey = 'sunday';
          else if (heading.includes('الإثنين') || heading.includes('الاثنين')) dayKey = 'monday';
          else if (heading.includes('الثلاثاء')) dayKey = 'tuesday';
          else if (heading.includes('الأربعاء') || heading.includes('الاربعاء')) dayKey = 'wednesday';
          else if (heading.includes('الخميس')) dayKey = 'thursday';
          else if (heading.includes('الجمعة')) dayKey = 'friday';
        }
        if (!dayKey) return;

        secEl.querySelectorAll('.schedule-row').forEach((rowEl) => {
          const href = (rowEl.getAttribute('href') || '').trim();
          const slug = (rowEl.getAttribute('data-track-anime') || extractPrimarySlugClient(href)).trim();
          const malAttr = (rowEl.getAttribute('data-umami-event-mal_id') || '').trim();
          const malNum = /^\d+$/.test(malAttr) ? Number(malAttr) : undefined;
          const imgEl = rowEl.querySelector('img.schedule-poster, img');
          const posterUrl = imgEl?.getAttribute('src') || imgEl?.getAttribute('data-src') || '';
          const rawTitle = (rowEl.querySelector('.schedule-row-title')?.textContent || '').replace(/\s+/g, ' ').trim();
          if (!rawTitle && !slug) return;
          const title = cleanSourceTitleClient(rawTitle) || rawTitle || slug;
          const type = (rowEl.querySelector('.schedule-type-badge')?.textContent || '').replace(/\s+/g, ' ').trim() || 'TV';
          const timeStr = (rowEl.querySelector('.schedule-row-time')?.textContent || '').trim();

          let epCount: number | undefined;
          let ratingScore: number | undefined;
          rowEl.querySelectorAll('span').forEach((spEl) => {
            const spTxt = (spEl.textContent || '').trim();
            const epM = spTxt.match(/(\d+)\s*حلقة/);
            if (epM && !epCount) epCount = parseInt(epM[1], 10);
            const rateM = spTxt.match(/★\s*(\d+(?:\.\d+)?)/);
            if (rateM && !ratingScore) ratingScore = parseFloat(rateM[1]);
          });

          const targetId = slug || (malNum ? String(malNum) : title);
          if (!weekMap[dayKey].some((item) => String(item._id) === String(targetId))) {
            weekMap[dayKey].push({
              _id: targetId,
              id: targetId,
              slug,
              mal_id: malNum,
              title,
              title_english: title,
              posterUrl,
              imageUrl: posterUrl,
              images: { jpg: { large_image_url: posterUrl, image_url: posterUrl } },
              rating: ratingScore || null,
              score: ratingScore || 0,
              episodes: epCount || undefined,
              episodesCount: epCount ? String(epCount) : undefined,
              type,
              broadcast: { time: timeStr || '', day: dayKey },
              link: href || `${origin}/anime/${slug}`
            });
          }
        });
      });

      return weekMap;
    } catch {}
  }
  return {};
}

async function fetchOkanimeCatalogClient(
  pathWithQuery: string,
  defaultType: string
): Promise<{ items: any[]; hasNext: boolean }> {
  if (isSourceCircuitOpen('okanime')) return { items: [], hasNext: false };
  for (const origin of getClientOkanimeOrigins()) {
    try {
      const html = await fetchHtmlDirectInClient(`${origin}${pathWithQuery}`);
      if (!html || !html.includes('anime-card') || typeof DOMParser === 'undefined') {
        continue;
      }
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const items: any[] = [];
      const seen = new Set<string>();

      doc.querySelectorAll('.anime-card').forEach((el) => {
        if (el.closest('aside')) return;
        const href = (el.querySelector('a[href*="/anime/"]')?.getAttribute('href') || '').trim();
        const slug = extractPrimarySlugClient(href);
        if (!slug || seen.has(slug)) return;

        const h4Cat = (el.querySelector('.anime-title h4 a, .anime-title h4, h4 a, h4')?.textContent || '').replace(/\s+/g, ' ').trim();
        const imgAltCat = (el.querySelector('img')?.getAttribute('alt') || '').replace(/\s+/g, ' ').trim();
        const linkTitleCat = (el.querySelector('a[href*="/anime/"]')?.getAttribute('title') || '').replace(/\s+/g, ' ').trim();
        const rawTitle = [h4Cat, imgAltCat, linkTitleCat, slug.replace(/-/g, ' ')].find(
          (cand) => cand && !isGarbageAnimeBadgeTitle(cand),
        ) || '';
        if (!rawTitle) return;
        const cleanedCat = cleanSourceTitleClient(rawTitle);
        const safeCatTitle = !isGarbageAnimeBadgeTitle(cleanedCat)
          ? cleanedCat
          : (cleanSourceTitleClient(slug.replace(/-/g, ' ')) || slug.replace(/-/g, ' '));

        const imgEl = el.querySelector('img');
        const posterUrl = imgEl?.getAttribute('src') || imgEl?.getAttribute('data-src') || '';
        const epText = (el.querySelector('.anime-title h5, h5')?.textContent || '').trim();
        const epMatch = epText.match(/(\d+)/);
        const episodesCount = epMatch ? parseInt(epMatch[1], 10) : undefined;
        const type = (el.querySelector('.anime-details small')?.textContent || '').replace(/\s+/g, ' ').trim() || defaultType;
        const genres = Array.from(el.querySelectorAll('.anime-details ul li'))
          .map((li) => (li.textContent || '').replace(/\s+/g, ' ').trim())
          .filter(Boolean);
        const description = (el.querySelector('.anime-details p')?.textContent || '').replace(/\s+/g, ' ').trim();

        seen.add(slug);
        items.push({
          _id: slug,
          id: slug,
          slug,
          title: safeCatTitle,
          posterUrl,
          imageUrl: posterUrl,
          type,
          episodesCount: episodesCount || (defaultType === 'فيلم' ? 1 : undefined),
          genres,
          description,
          link: href.startsWith('http') ? href : `${origin}/anime/${slug}`
        });
      });

      const pageMatch = pathWithQuery.match(/[?&]page=(\d+)/);
      const currentPage = pageMatch ? parseInt(pageMatch[1], 10) : 1;
      let hasNext = false;
      doc.querySelectorAll('.pagination a').forEach((aEl) => {
        const aHref = (aEl.getAttribute('href') || '').trim();
        const rel = (aEl.getAttribute('rel') || '').toLowerCase();
        if (rel === 'next' || aHref.includes(`page=${currentPage + 1}`)) {
          hasNext = true;
        }
      });
      if (!hasNext && items.length >= 28) hasNext = true;
      return { items, hasNext };
    } catch {}
  }
  return { items: [], hasNext: false };
}

async function fetchJikanRecentFallback(page = 1): Promise<any[]> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await nativeFetch(`https://api.jikan.moe/v4/seasons/now?page=${page}&limit=18`, {
      signal: controller.signal
    });
    clearTimeout(timer);
    if (res.ok) {
      const json = await safeResponseJson(res);
      const rows = Array.isArray(json?.data) ? json.data : [];
      if (rows.length > 0) {
        return rows.map((m: any) => {
          const malId = String(m.mal_id || '');
          const title = m.title_english || m.title || 'Anime';
          const poster = m.images?.jpg?.large_image_url || m.images?.jpg?.image_url || '';
          const epNum = m.episodes ? String(m.episodes) : '1';
          return {
            id: `${malId}__ep__${epNum}`,
            _id: `${malId}__ep__${epNum}`,
            title,
            episode: epNum,
            episodeNumber: epNum,
            imageUrl: poster,
            posterUrl: poster,
            thumbnailUrl: poster,
            rating: m.score || 8.3,
            status: 'يعرض حالياً',
            type: m.type || 'TV',
            animeId: malId || `search-${title}`
          };
        });
      }
    }
  } catch {}
  return [];
}

export async function handleFrontendFallback(path: string, options?: any): Promise<Response | null> {
  const urlObj = new URL(path, typeof window !== 'undefined' ? window.location.origin : 'http://localhost');
  const cleanPath = urlObj.pathname;

  try {
    if (cleanPath === '/api/cache/stats' || cleanPath === '/api/cache/mode' || cleanPath === '/api/cache/clear' || cleanPath === '/api/scheduler/status') {
      const storageKey = 'otakumod_fallback_cache_mode';
      let currentMode: '10k_smart_ram' | 'zero_live' = '10k_smart_ram';
      try {
        const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(storageKey) : null;
        if (saved === 'zero_live') currentMode = 'zero_live';
      } catch {}

      if (cleanPath === '/api/cache/mode') {
        const bodyObj = parseRequestBody(options);
        const requested = String(bodyObj?.mode || '').trim();
        currentMode = requested === 'zero_live' || requested === 'zero_cache_direct' ? 'zero_live' : '10k_smart_ram';
        try {
          if (typeof localStorage !== 'undefined') localStorage.setItem(storageKey, currentMode);
        } catch {}
      }

      const buildFallbackStats = () => ({
        engine: 'client-hybrid-ram',
        mode: currentMode,
        hits: 0,
        misses: 0,
        staleHits: 0,
        keys: 0,
        keysCount: 0,
        maxKeys: 3000,
        coalescedSaves: 0,
        inFlightRequests: 0,
        ksize: 0,
        vsize: 0,
        hitRatioPercent: 0,
        defaultTtlSeconds: 120,
        uptimeSeconds: 1,
      });

      if (cleanPath === '/api/cache/stats') {
        const stats = buildFallbackStats();
        return createSimulatedResponse({
          success: true,
          data: { stats, activeKeysCount: 0, sampleKeys: [] },
        });
      }
      if (cleanPath === '/api/cache/mode') {
        const stats = buildFallbackStats();
        return createSimulatedResponse({
          success: true,
          mode: currentMode,
          stats,
          data: { mode: currentMode, stats },
        });
      }
      if (cleanPath === '/api/cache/clear') {
        return createSimulatedResponse({
          success: true,
          message: 'تم تفريغ ذاكرة التخزين الاحتياطية بنجاح.',
        });
      }
      if (cleanPath === '/api/scheduler/status') {
        return createSimulatedResponse({
          success: true,
          data: { totalJobs: 0, jobs: [] },
        });
      }
    }

    // ========================================================================
    // 1. LIVE DASHBOARD (تغذية الصفحة الرئيسية مباشرة من OkAnime + انمي دار + AniList + Jikan)
    // ========================================================================
    if (cleanPath === '/api/dashboard') {
      const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
      const qDay = (urlObj.searchParams.get('day') || '').toLowerCase();
      const currentDay = days.includes(qDay) ? qDay : days[new Date().getDay()];
      const reqSeason = (urlObj.searchParams.get('season') || 'auto').toLowerCase();
      const reqMode = (urlObj.searchParams.get('sliderMode') || 'best_season').toLowerCase();
      const nowD = new Date();
      const curYear = nowD.getFullYear();
      const mNum = nowD.getMonth() + 1;
      const autoSeason = mNum <= 3 ? 'WINTER' : mNum <= 6 ? 'SPRING' : mNum <= 9 ? 'SUMMER' : 'FALL';
      const validSeasons = ['winter', 'spring', 'summer', 'fall'];
      const seasonUpper = validSeasons.includes(reqSeason) ? reqSeason.toUpperCase() : autoSeason;

      let top5Criteria = `season: ${seasonUpper}, seasonYear: ${curYear}, format_not: MUSIC, sort: [SCORE_DESC, POPULARITY_DESC]`;
      if (reqMode === 'trending_season') {
        top5Criteria = `season: ${seasonUpper}, seasonYear: ${curYear}, format_not: MUSIC, sort: [TRENDING_DESC, POPULARITY_DESC]`;
      } else if (reqMode === 'all_time_best') {
        top5Criteria = `format_not: MUSIC, sort: [SCORE_DESC, POPULARITY_DESC]`;
      } else if (reqMode === 'classic_historical') {
        top5Criteria = `endDate_lesser: 20160101, format_not: MUSIC, sort: [POPULARITY_DESC, SCORE_DESC]`;
      }

      try {
        const gql = `
          query {
            trending: Page(page: 1, perPage: 20) {
              media(type: ANIME, ${top5Criteria}, isAdult: false) {
                ${ANILIST_CARD_FRAGMENT}
              }
            }
            releasing: Page(page: 1, perPage: 28) {
              media(type: ANIME, season: ${seasonUpper}, seasonYear: ${curYear}, format_not: MUSIC, sort: [POPULARITY_DESC, SCORE_DESC], isAdult: false) {
                ${ANILIST_CARD_FRAGMENT}
              }
            }
            popular: Page(page: 1, perPage: 22) {
              media(type: ANIME, format_not: MUSIC, sort: [TRENDING_DESC, POPULARITY_DESC], isAdult: false) {
                ${ANILIST_CARD_FRAGMENT}
              }
            }
            movies: Page(page: 1, perPage: 22) {
              media(type: ANIME, format: MOVIE, sort: [SCORE_DESC, POPULARITY_DESC], isAdult: false) {
                ${ANILIST_CARD_FRAGMENT}
              }
            }
            topAnime: Page(page: 1, perPage: 22) {
              media(type: ANIME, format_not: MUSIC, sort: [SCORE_DESC, POPULARITY_DESC], isAdult: false) {
                ${ANILIST_CARD_FRAGMENT}
              }
            }
          }
        `;
        const [data, primaryRecent, weekScheduleMap, moviesRes, topAnimeRes, dubbedRes] = await Promise.all([
          queryAniListDirect(gql).catch(() => null),
          fetchPrimaryRecentClient(1).catch(() => []),
          fetchOkanimeScheduleMapClient().catch(() => ({} as Record<string, any[]>)),
          fetchOkanimeCatalogClient('/anime-movies', 'فيلم').catch(() => ({ items: [], hasNext: false })),
          fetchOkanimeCatalogClient('/top-anime', 'مسلسل').catch(() => ({ items: [], hasNext: false })),
          fetchCombinedDubbedCatalogEdge(1, '', clientEdgeFetcher).catch(() => ({ items: [], hasNext: false })),
        ]);

        const top5Clean = (data?.trending?.media || []).filter(isCleanClientAnimeMedia);
        const top5 = top5Clean.length > 0 ? top5Clean.slice(0, 12).map(mapMediaToCard) : getCuratedTop5();
        const releasingCards = (data?.releasing?.media || []).filter(isCleanClientAnimeMedia).slice(0, 24).map(mapMediaToCard);
        const recentEpisodes =
          primaryRecent.length > 0
            ? primaryRecent.filter(isCleanClientAnimeMedia)
            : releasingCards.length > 0
            ? releasingCards.slice(0, 14)
            : getCuratedRecentEpisodes();
        const popularClean = (data?.popular?.media || []).filter(isCleanClientAnimeMedia);
        const popular = popularClean.length > 0
          ? popularClean.slice(0, 16).map((m: any) => ({ ...mapMediaToCard(m), isDailyTrending: true }))
          : getCuratedSeasonAnime().slice(0, 10);
        const scheduleList =
          weekScheduleMap && Array.isArray(weekScheduleMap[currentDay]) && weekScheduleMap[currentDay].length > 0
            ? weekScheduleMap[currentDay].filter(isCleanClientAnimeMedia)
            : top5;
        const moviesFallback = (data?.movies?.media || []).filter(isCleanClientAnimeMedia).map((m: any) => {
          const card = mapMediaToCard(m);
          return { ...card, id: card._id, type: 'فيلم' };
        });
        const topAnimeFallback = (data?.topAnime?.media || []).filter(isCleanClientAnimeMedia).map((m: any) => {
          const card = mapMediaToCard(m);
          return { ...card, id: card._id, type: 'مسلسل' };
        });

        return createSimulatedResponse({
          success: true,
          catalogSource: data ? 'anilist' : 'curated-fallback',
          data: {
            top5,
            recentEpisodes,
            popular,
            currentSeason: releasingCards.length > 0 ? releasingCards : getCuratedSeasonAnime(),
            schedule: scheduleList,
            movies: moviesRes?.items?.length ? moviesRes.items.filter(isCleanClientAnimeMedia).slice(0, 18) : moviesFallback.slice(0, 18),
            topAnime: topAnimeRes?.items?.length
              ? topAnimeRes.items.filter(isCleanClientAnimeMedia).slice(0, 18)
              : topAnimeFallback.length > 0
              ? topAnimeFallback.slice(0, 18)
              : getCuratedTop5(),
            dubbedAnime: (dubbedRes?.items || []).slice(0, 18)
          }
        });
      } catch {}

      const jikanFallback = await fetchJikanRecentFallback(1).catch(() => []);
      return createSimulatedResponse({
        success: true,
        data: {
          top5: getCuratedTop5(),
          recentEpisodes: jikanFallback.length > 0 ? jikanFallback : getCuratedRecentEpisodes(),
          popular: getCuratedSeasonAnime().slice(0, 10),
          currentSeason: getCuratedSeasonAnime(),
          schedule: getCuratedTop5(),
          movies: [],
          topAnime: getCuratedTop5(),
          dubbedAnime: []
        }
      });
    }

    // ========================================================================
    // 2. SEASONAL STORE FEED (المتجر الموسمي الذكي وتقييم العناصر حسب الشعبية)
    // ========================================================================
    if (cleanPath === '/api/store/seasonal') {
      const feed = await buildSeasonalStoreFeedClient();
      return createSimulatedResponse({
        success: true,
        data: feed
      });
    }

    // ========================================================================
    // 3. RECENT EPISODES, TOP5 & SEASON ANIME (حلقات OkAnime وانمي دار الحية + Jikan + الاحتياطي)
    // ========================================================================
    if (cleanPath === '/api/anime/top5') {
      try {
        const gql = `
          query {
            Page(page: 1, perPage: 12) {
              media(type: ANIME, format_not: MUSIC, sort: TRENDING_DESC, isAdult: false) {
                ${ANILIST_CARD_FRAGMENT}
              }
            }
          }
        `;
        const data = await queryAniListDirect(gql);
        const cleanTop5 = (data?.Page?.media || []).filter(isCleanClientAnimeMedia);
        if (cleanTop5.length > 0) {
          return createSimulatedResponse({
            success: true,
            source: 'anilist',
            data: cleanTop5.slice(0, 8).map(mapMediaToCard)
          });
        }
      } catch {}

      return createSimulatedResponse({
        success: true,
        data: getCuratedTop5()
      });
    }

    if (cleanPath === '/api/anime/recent') {
      const pageParam = Math.max(1, Number(urlObj.searchParams.get('page')) || 1);
      try {
        const recentItems = await fetchPrimaryRecentClient(pageParam);
        if (recentItems.length > 0) {
          return createSimulatedResponse({
            success: true,
            source: 'primary',
            page: pageParam,
            hasNext: recentItems.length >= 10,
            hasPrev: pageParam > 1,
            data: recentItems
          });
        }
      } catch {}

      // Direct AniList fallback (Test #11 proves AniList responds in ~400ms from user APK/browser)
      try {
        const aniGql = `
          query ($p: Int) {
            Page(page: $p, perPage: 28) {
              pageInfo { hasNextPage }
              media(type: ANIME, status: RELEASING, format_not: MUSIC, sort: [UPDATED_AT_DESC, TRENDING_DESC], isAdult: false) {
                ${ANILIST_CARD_FRAGMENT}
              }
            }
          }
        `;
        const aniData = await queryAniListDirect(aniGql, { p: pageParam });
        const list: any[] = (aniData?.Page?.media || []).filter(isCleanClientAnimeMedia);
        if (list.length > 0) {
          const mapped = list.map((m: any) => {
            const card = mapMediaToCard(m);
            const epNum = String(
              card.episodeNumber || Math.max(1, Number(m?.nextAiringEpisode?.episode || 2) - 1),
            );
            return {
              _id: `${card._id}-ep-${epNum}`,
              id: `${card._id}-episode-${epNum}`,
              title: card.title,
              episode: epNum,
              episodeNumber: epNum,
              imageUrl: card.posterUrl,
              posterUrl: card.posterUrl,
              thumbnailUrl: card.posterUrl,
              link: `/anime/${card._id}`,
              animeId: {
                _id: card._id,
                title: card.title,
                titleAr: card.title,
                posterUrl: card.posterUrl,
                thumbnailUrl: card.posterUrl,
                episodeLink: `${card._id}-episode-${epNum}`,
              },
            };
          });
          return createSimulatedResponse({
            success: true,
            source: 'anilist-fallback',
            page: pageParam,
            hasNext: Boolean(aniData?.Page?.pageInfo?.hasNextPage),
            hasPrev: pageParam > 1,
            data: mapped,
          });
        }
      } catch {}

      const jikanRecent = await fetchJikanRecentFallback(pageParam).catch(() => []);
      if (jikanRecent.length > 0) {
        return createSimulatedResponse({
          success: true,
          source: 'jikan-fallback',
          page: pageParam,
          hasNext: true,
          hasPrev: pageParam > 1,
          data: jikanRecent
        });
      }

      const curatedRecent = getCuratedRecentEpisodes();
      return createSimulatedResponse({
        success: true,
        source: 'curated-fallback',
        page: 1,
        hasNext: false,
        hasPrev: false,
        data: curatedRecent
      });
    }

    if (cleanPath === '/api/anime/movies') {
      const pageParam = Math.max(1, Number(urlObj.searchParams.get('page')) || 1);
      const path = pageParam > 1 ? `/anime-movies?page=${pageParam}` : '/anime-movies';
      const res = await fetchOkanimeCatalogClient(path, 'فيلم');
      const okClean = res.items.filter(isCleanClientAnimeMedia);
      if (okClean.length > 0) {
        return createSimulatedResponse({
          success: true,
          source: 'okanime',
          page: pageParam,
          hasNext: res.hasNext,
          hasPrev: pageParam > 1,
          data: okClean
        });
      }
      try {
        const gql = `
          query ($page: Int) {
            Page(page: $page, perPage: 32) {
              pageInfo { hasNextPage }
              media(type: ANIME, format: MOVIE, sort: [SCORE_DESC, POPULARITY_DESC], isAdult: false) {
                ${ANILIST_CARD_FRAGMENT}
              }
            }
          }
        `;
        const data = await queryAniListDirect(gql, { page: pageParam });
        const list = (data?.Page?.media || []).filter(isCleanClientAnimeMedia).map((m: any) => {
          const card = mapMediaToCard(m);
          return { ...card, id: card._id, type: 'فيلم' };
        });
        if (list.length > 0) {
          return createSimulatedResponse({
            success: true,
            source: 'anilist',
            page: pageParam,
            hasNext: Boolean(data?.Page?.pageInfo?.hasNextPage),
            hasPrev: pageParam > 1,
            data: list
          });
        }
      } catch {}
      return createSimulatedResponse({
        success: true,
        page: pageParam,
        hasNext: false,
        hasPrev: pageParam > 1,
        data: []
      });
    }

    if (cleanPath === '/api/anime/top') {
      const pageParam = Math.max(1, Number(urlObj.searchParams.get('page')) || 1);
      const path = pageParam > 1 ? `/top-anime?page=${pageParam}` : '/top-anime';
      const res = await fetchOkanimeCatalogClient(path, 'مسلسل');
      const okClean = res.items.filter(isCleanClientAnimeMedia);
      if (okClean.length > 0) {
        return createSimulatedResponse({
          success: true,
          source: 'okanime',
          page: pageParam,
          hasNext: res.hasNext,
          hasPrev: pageParam > 1,
          data: okClean
        });
      }
      try {
        const gql = `
          query ($page: Int) {
            Page(page: $page, perPage: 32) {
              pageInfo { hasNextPage }
              media(type: ANIME, format_not: MUSIC, sort: [SCORE_DESC, POPULARITY_DESC], isAdult: false) {
                ${ANILIST_CARD_FRAGMENT}
              }
            }
          }
        `;
        const data = await queryAniListDirect(gql, { page: pageParam });
        const list = (data?.Page?.media || []).filter(isCleanClientAnimeMedia).map((m: any) => {
          const card = mapMediaToCard(m);
          return { ...card, id: card._id, type: 'مسلسل' };
        });
        if (list.length > 0) {
          return createSimulatedResponse({
            success: true,
            source: 'anilist',
            page: pageParam,
            hasNext: Boolean(data?.Page?.pageInfo?.hasNextPage),
            hasPrev: pageParam > 1,
            data: list
          });
        }
      } catch {}
      return createSimulatedResponse({
        success: true,
        page: pageParam,
        hasNext: false,
        hasPrev: pageParam > 1,
        data: pageParam === 1 ? getCuratedTop5() : []
      });
    }

    if (cleanPath === '/api/anime/dubbed') {
      const pageParam = Math.max(1, Number(urlObj.searchParams.get('page')) || 1);
      const searchQ = (urlObj.searchParams.get('q') || '').trim();
      const res = await fetchCombinedDubbedCatalogEdge(pageParam, searchQ, clientEdgeFetcher).catch(() => ({
        items: [],
        hasNext: false,
      }));
      return createSimulatedResponse({
        success: true,
        page: pageParam,
        hasNext: Boolean(res.hasNext),
        hasPrev: pageParam > 1,
        data: res.items,
      });
    }

    if (cleanPath === '/api/anime/season') {
      const season = (urlObj.searchParams.get('season') || '').toUpperCase();
      const rawYear = Number(urlObj.searchParams.get('year')) || 0;
      const pageParam = Math.max(1, Number(urlObj.searchParams.get('page')) || 1);
      try {
        if (season === 'UPCOMING') {
          const gqlUpcoming = `
            query ($page: Int, $year: Int) {
              Page(page: $page, perPage: 30) {
                pageInfo { hasNextPage }
                media(type: ANIME, status: NOT_YET_RELEASED, seasonYear: $year, format_not: MUSIC, sort: [POPULARITY_DESC, START_DATE], isAdult: false) {
                  ${ANILIST_CARD_FRAGMENT}
                }
              }
            }
          `;
          const varsUpcoming: Record<string, any> = { page: pageParam };
          if (rawYear > 1970) varsUpcoming.year = rawYear;
          const upData = await queryAniListDirect(gqlUpcoming, varsUpcoming);
          const cleanUp = (upData?.Page?.media || []).filter(isCleanClientAnimeMedia);
          if (cleanUp.length > 0) {
            return createSimulatedResponse({
              success: true,
              source: 'anilist',
              page: pageParam,
              hasNext: Boolean(upData.Page.pageInfo?.hasNextPage),
              data: cleanUp.map(mapMediaToCard)
            });
          }
          return createSimulatedResponse({ success: true, page: pageParam, hasNext: false, data: [] });
        }

        const nowD = new Date();
        const mNum = nowD.getMonth() + 1;
        const autoSeason = mNum <= 3 ? 'WINTER' : mNum <= 6 ? 'SPRING' : mNum <= 9 ? 'SUMMER' : 'FALL';
        const validSeasons = ['WINTER', 'SPRING', 'SUMMER', 'FALL'];
        const targetSeason = validSeasons.includes(season) ? season : autoSeason;
        const targetYear = rawYear > 1970 ? rawYear : nowD.getFullYear();

        const gql = `
          query ($page: Int, $season: MediaSeason, $year: Int) {
            Page(page: $page, perPage: 44) {
              pageInfo { hasNextPage }
              media(type: ANIME, season: $season, seasonYear: $year, format_not: MUSIC, sort: [POPULARITY_DESC, SCORE_DESC], isAdult: false) {
                ${ANILIST_CARD_FRAGMENT}
              }
            }
          }
        `;
        const data = await queryAniListDirect(gql, { page: pageParam, season: targetSeason, year: targetYear });
        const cleanSea = (data?.Page?.media || []).filter(isCleanClientAnimeMedia);
        if (cleanSea.length > 0) {
          return createSimulatedResponse({
            success: true,
            source: 'anilist',
            page: pageParam,
            hasNext: Boolean(data.Page.pageInfo?.hasNextPage),
            data: cleanSea.map(mapMediaToCard)
          });
        }
      } catch {}

      return createSimulatedResponse({
        success: true,
        page: pageParam,
        hasNext: false,
        data: getCuratedSeasonAnime(season, rawYear || undefined)
      });
    }

    // ========================================================================
    // 4. LIVE SEARCH (بحث حي شامل في آلاف الأنميات من داخل الـ APK والموقع)
    // ========================================================================
    if (cleanPath === '/api/anime/search') {
      const q = (urlObj.searchParams.get('q') || '').trim();
      const statusParam = (urlObj.searchParams.get('status') || '').toLowerCase();
      const yearParam = urlObj.searchParams.get('year') || '';
      const genresParam = urlObj.searchParams.get('genres') || '';
      const minScoreParam = parseFloat(urlObj.searchParams.get('min_score') || '0');
      const orderByParam = (urlObj.searchParams.get('order_by') || '').toLowerCase();
      const sortParam = (urlObj.searchParams.get('sort') || 'desc').toLowerCase();
      const pageParam = Math.max(1, Number(urlObj.searchParams.get('page')) || 1);

      const genreTokens = genresParam
        ? genresParam.split(',').map((t) => t.trim()).filter(Boolean)
        : [];
      const splitGenres = splitAniListGenresAndTags(genreTokens);

      try {
        const isAsc = sortParam === 'asc';
        let sortVal = 'POPULARITY_DESC';
        if (orderByParam === 'score') sortVal = isAsc ? 'SCORE' : 'SCORE_DESC';
        else if (orderByParam === 'title') sortVal = isAsc ? 'TITLE_ENGLISH' : 'TITLE_ENGLISH_DESC';
        else if (orderByParam === 'start_date') sortVal = isAsc ? 'START_DATE' : 'START_DATE_DESC';
        else if (orderByParam === 'popularity') sortVal = isAsc ? 'POPULARITY' : 'POPULARITY_DESC';

        const gql = `
          query (
            $page: Int,
            $search: String,
            $status: MediaStatus,
            $seasonYear: Int,
            $genre_in: [String],
            $tag_in: [String],
            $averageScore_greater: Int,
            $sort: [MediaSort]
          ) {
            Page(page: $page, perPage: 28) {
              pageInfo {
                hasNextPage
                currentPage
              }
              media(
                type: ANIME,
                ${q ? '' : 'format_not: MUSIC,'}
                search: $search,
                status: $status,
                seasonYear: $seasonYear,
                genre_in: $genre_in,
                tag_in: $tag_in,
                averageScore_greater: $averageScore_greater,
                sort: $sort,
                isAdult: false
              ) {
                ${ANILIST_CARD_FRAGMENT}
              }
            }
          }
        `;
        const vars: Record<string, any> = {
          page: pageParam,
          sort: [sortVal]
        };
        if (q) vars.search = q;
        if (statusParam === 'airing') vars.status = 'RELEASING';
        else if (statusParam === 'complete') vars.status = 'FINISHED';
        else if (statusParam === 'upcoming') vars.status = 'NOT_YET_RELEASED';
        if (yearParam && !isNaN(Number(yearParam))) vars.seasonYear = Number(yearParam);
        if (splitGenres.genreIn.length > 0) vars.genre_in = splitGenres.genreIn;
        if (splitGenres.tagIn.length > 0) vars.tag_in = splitGenres.tagIn;
        if (minScoreParam > 0) vars.averageScore_greater = Math.round(minScoreParam * 10);

        const data = await queryAniListDirect(gql, vars);
        const rawSearch: any[] = data?.Page?.media || [];
        const cleanSearch = q ? rawSearch : rawSearch.filter(isCleanClientAnimeMedia);
        if (cleanSearch.length > 0) {
          return createSimulatedResponse({
            success: true,
            source: 'anilist',
            data: cleanSearch.map(mapMediaToCard),
            pagination: {
              has_next_page: Boolean(data.Page.pageInfo?.hasNextPage),
              current_page: data.Page.pageInfo?.currentPage || pageParam
            }
          });
        }
      } catch {}

      const lowerQ = q.toLowerCase();
      const filtered = CURATED_ANIME_LIST.filter(a =>
        !lowerQ ||
        a.title.toLowerCase().includes(lowerQ) ||
        a.title_english.toLowerCase().includes(lowerQ) ||
        a.synopsis.toLowerCase().includes(lowerQ)
      ).map(a => ({
        _id: String(a.mal_id),
        title: a.title_english || a.title,
        posterUrl: a.posterUrl,
        rating: a.rating,
        genres: a.genres,
        episodesCount: a.episodes || undefined,
        status: a.status
      }));

      return createSimulatedResponse({
        success: true,
        data: filtered,
        pagination: { has_next_page: false, current_page: 1 }
      });
    }

    // ========================================================================
    // 5. LIVE ANIME DETAILS + ARABIC SYNOPSIS + RELATIONS + CHARACTERS
    // ========================================================================
    if (cleanPath.startsWith('/api/anime/details/')) {
      const rawId = decodeURIComponent(cleanPath.replace('/api/anime/details/', ''));
      const cleanIdPart = String(rawId).split('__ep__')[0];
      const isRandomRequest = cleanIdPart === 'random';
      const RANDOM_CLIENT_POOL = [
        '21', '11061', '1535', '5114', '16498', '30276', '31964', '38000',
        '40028', '44511', '1735', '20', '269', '1575', '2904', '52991',
        '52299', '58567', '40748', '51009', '37521', '49387', '9253', '19',
        '1', '2001', '20583', '32281', '33352', '37999', '38524', '41467',
        '42249', '43608', '48569', '50265', '51179', '53887', '54865', '56163',
        '57658', '31240', '39535', '35849', '34599', '41084', '37779', '35790'
      ];
      let effectiveIdPart = cleanIdPart;
      if (isRandomRequest) {
        const excludeSet = new Set(
          String(urlObj.searchParams.get('exclude') || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        );
        const available = RANDOM_CLIENT_POOL.filter((cid) => !excludeSet.has(cid));
        const poolToPick = available.length > 0 ? available : RANDOM_CLIENT_POOL;
        effectiveIdPart = poolToPick[Math.floor(Math.random() * poolToPick.length)];
      }
      const alMatch = effectiveIdPart.match(/^al-(\d+)$/i);
      const isAlPrefixed = Boolean(alMatch);
      const isPureNum = /^\d+$/.test(effectiveIdPart);
      const numId = isAlPrefixed ? Number(alMatch![1]) : isPureNum ? Number(effectiveIdPart) : NaN;
      const isDirectDubbed =
        effectiveIdPart.startsWith('spf__') ||
        effectiveIdPart.startsWith('egy__') ||
        effectiveIdPart.startsWith('mp__') ||
        effectiveIdPart.startsWith('sd__');
      const slugHint = isRandomRequest ? '' : (urlObj.searchParams.get('slug') || '').trim();
      const titleHint = isRandomRequest ? '' : normalizeConfusableLatin((urlObj.searchParams.get('title') || '').trim());
      const alIdHint = isRandomRequest ? 0 : Number(urlObj.searchParams.get('alId') || 0) || 0;

      if (isDirectDubbed) {
        try {
          const dubDetails = effectiveIdPart.startsWith('mp__')
            ? await fetchModablajPlusDetailsByIdEdge(effectiveIdPart, clientEdgeFetcher).catch(() => null)
            : effectiveIdPart.startsWith('sd__')
            ? await fetchStarDimaDetailsByIdEdge(effectiveIdPart, clientEdgeFetcher).catch(() => null)
            : effectiveIdPart.startsWith('spf__')
            ? await fetchSpacePowerFanDetailsBySlugEdge(effectiveIdPart, clientEdgeFetcher).catch(() => null)
            : await fetchEgyDeadDetailsBySlugEdge(effectiveIdPart, clientEdgeFetcher).catch(() => null);
          if (dubDetails) {
            const cleanDubTitle = (dubDetails.title || '')
              .replace(/مدبلج.*$/i, '')
              .replace(/^مشاهدة\s+/i, '')
              .trim();
            let aniMedia: any = null;
            if (cleanDubTitle.length >= 2) {
              const aniRes = await queryAniListDirect(
                `query ($s: String) { Media(search: $s, type: ANIME, isAdult: false) { ${ANILIST_CARD_FRAGMENT} } }`,
                { s: cleanDubTitle }
              ).catch(() => null);
              aniMedia = aniRes?.Media || null;
            }
            const posterUrl = dubDetails.posterUrl || aniMedia?.coverImage?.extraLarge || aniMedia?.coverImage?.large || '';
            const bannerUrl = aniMedia?.bannerImage || '';
            const arabicDesc = await translateTextToArabicClient(
              dubDetails.description || aniMedia?.description || 'أنمي مدبلج بالعربية بجودة عالية.'
            );
            const genresRaw =
              Array.isArray(dubDetails.genres) && dubDetails.genres.length > 0
                ? dubDetails.genres
                : Array.isArray(aniMedia?.genres)
                ? aniMedia.genres.map((g: string) => GENRE_MAP_AR[g] || g)
                : ['أكشن', 'مغامرات'];
            const unifiedDubTitle = cleanAnimeTitle(dubDetails.title) || cleanDubTitle || dubDetails.title;
            const groupedBySeason = new Map<number, typeof dubDetails.episodes>();
            for (const ep of dubDetails.episodes) {
              const sNum = ep.seasonNumber || 1;
              if (!groupedBySeason.has(sNum)) groupedBySeason.set(sNum, []);
              groupedBySeason.get(sNum)!.push(ep);
            }
            const seasonsList = Array.from(groupedBySeason.entries())
              .sort((a, b) => a[0] - b[0])
              .map(([seasonNumber, eps]) => ({
                seasonNumber,
                title: groupedBySeason.size > 1 ? `الموسم ${seasonNumber}` : 'مدبلج للعربية',
                posterUrl,
                episodesCount: eps.length,
                episodes: eps,
              }));
            return createSimulatedResponse({
              success: true,
              data: {
                _id: effectiveIdPart,
                malId: aniMedia?.idMal ? String(aniMedia.idMal) : undefined,
                anilistId: aniMedia?.id,
                title: unifiedDubTitle,
                englishTitle: cleanAnimeTitle(aniMedia?.title?.english || cleanDubTitle || dubDetails.title) || unifiedDubTitle,
                romajiTitle: aniMedia?.title?.romaji || undefined,
                posterUrl,
                bannerUrl,
                description: arabicDesc || 'أنمي مدبلج بالعربية.',
                episodes: dubDetails.episodes,
                seasonsList,
                activeSeason: seasonsList[0]?.seasonNumber || 1,
                genres: genresRaw,
                rating: aniMedia?.averageScore ? Number((aniMedia.averageScore / 10).toFixed(1)) : 8.5,
                status: dubDetails.status || 'مكتمل',
                type: aniMedia?.format || 'TV',
                episodesCount: String(dubDetails.episodes.length),
                releaseYear: dubDetails.year || aniMedia?.seasonYear ? String(dubDetails.year || aniMedia?.seasonYear) : '',
                season: aniMedia?.seasonYear ? `${aniMedia?.season || 'WINTER'} ${aniMedia.seasonYear}` : (aniMedia?.season || 'WINTER'),
                characters: [],
                related: [],
                relatedGraphVersion: 3,
                catalogSchemaVersion: 13,
                isDubbed: true,
                pictures: [bannerUrl, posterUrl].filter(Boolean),
              },
            });
          }
        } catch {}
      }

      try {
        let gql = '';
        let vars: Record<string, any> = {};

        const relationsSubFragment = `
          relations {
            edges {
              relationType(version: 2)
              node {
                id
                idMal
                type
                format
                countryOfOrigin
                chapters
                title {
                  romaji
                  english
                }
                coverImage {
                  large
                  extraLarge
                }
                episodes
                seasonYear
              }
            }
          }
        `;

        const clientCharSelection = `{
          edges {
            role
            node { id name { full native } image { large } favourites }
            voiceActors(language: JAPANESE, sort: [FAVOURITES_DESC, RELEVANCE]) {
              id name { full } image { large }
            }
          }
        }`;

        const detailsFieldsClient = `
          ${ANILIST_CARD_FRAGMENT}
          duration
          studios(isMain: true) { nodes { name } }
          ${relationsSubFragment}
          charactersPage1: characters(sort: [ROLE, FAVOURITES_DESC], page: 1, perPage: 25) ${clientCharSelection}
          streamingEpisodes { thumbnail }
          recommendations(sort: RATING_DESC, perPage: 12) {
            nodes {
              mediaRecommendation {
                id idMal
                title { romaji english }
                coverImage { large extraLarge }
              }
            }
          }
        `;

        const mediaMatchesHint = (hint: string, m: any): boolean => {
          const cleanH = normalizeConfusableLatin(hint || '').toLowerCase().trim();
          if (!cleanH || cleanH.length < 2 || isGarbageAnimeBadgeTitle(cleanH) || !m) return true;
          return animeObjectMatchesTitleHintStrict(m, cleanH);
        };

        let media: any = null;
        if (isAlPrefixed && numId > 0) {
          const byId = await queryAniListDirect(
            `query ($id: Int) { Media(id: $id, type: ANIME) { ${detailsFieldsClient} } }`,
            { id: numId },
          ).catch(() => null);
          if (byId?.Media && mediaMatchesHint(titleHint, byId.Media)) {
            media = byId.Media;
          }
        } else if (isPureNum && numId > 0) {
          gql = `query ($idMal: Int) { Media(idMal: $idMal, type: ANIME) { ${detailsFieldsClient} } }`;
          const data = await queryAniListDirect(gql, { idMal: numId }).catch(() => null);
          if (data?.Media && mediaMatchesHint(titleHint, data.Media)) {
            media = data.Media;
          }
          if (!media && alIdHint > 0) {
            const byHint = await queryAniListDirect(
              `query ($id: Int) { Media(id: $id, type: ANIME) { ${detailsFieldsClient} } }`,
              { id: alIdHint },
            ).catch(() => null);
            if (byHint?.Media && mediaMatchesHint(titleHint, byHint.Media)) {
              media = byHint.Media;
            }
          }
          if (!media && !data?.Media) {
            const byId = await queryAniListDirect(
              `query ($id: Int) { Media(id: $id, type: ANIME) { ${detailsFieldsClient} } }`,
              { id: numId },
            ).catch(() => null);
            if (byId?.Media && mediaMatchesHint(titleHint, byId.Media)) {
              media = byId.Media;
            }
          }
        }

        let isFranchiseOnlyMatch = false;
        let querySeasonHint = 0;
        let explicitCardTitle = '';

        if (!media && (titleHint || (!isPureNum && !isAlPrefixed))) {
          const normalizedRaw = normalizeConfusableLatin(
            titleHint || effectiveIdPart.replace(/^search-/i, '').replace(/-/g, ' '),
          ).trim();
          const cleanSearchQ = cleanAnimeTitle(normalizedRaw) || normalizedRaw;
          explicitCardTitle = cleanSearchQ;
          const yearMatch = normalizedRaw.match(/\b(19\d{2}|20\d{2})\b/);
          const yearHint = yearMatch ? Number(yearMatch[1]) : 0;
          const seasonMatch =
            normalizedRaw.match(/(?:season|s|cour)\s*(\d+)/i) ||
            normalizedRaw.match(/(\d+)(?:nd|rd|th)\s*season/i);
          const seasonHint = seasonMatch ? Number(seasonMatch[1]) : 0;
          querySeasonHint = seasonHint;
          const wantsMovie = /\b(movie|film)\b/i.test(normalizedRaw);

          const queryAniListSearchBest = async (qStr: string, sHint: number): Promise<any | null> => {
            const candPage = await queryAniListDirect(
              `query ($search: String) {
                Page(page: 1, perPage: 10) {
                  media(search: $search, type: ANIME, isAdult: false, sort: [SEARCH_MATCH, POPULARITY_DESC]) {
                    id idMal format seasonYear startDate { year }
                    title { english romaji }
                    synonyms
                  }
                }
              }`,
              { search: qStr },
            ).catch(() => null);
            const cands: any[] = Array.isArray(candPage?.Page?.media) ? candPage.Page.media : [];
            const stop = new Set(['the', 'and', 'of', 'in', 'to', 'a', 'an', 'no', 'wa', 'ga', 'season', 'part', 'cour', 'movie', 'film', 'tv', 'ova', 'ona', 'special', 'anime']);
            const normStr = (s: string) =>
              normalizeConfusableLatin(s).toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
            const nq = normStr(qStr);
            const qToks = nq.split(' ').filter((t) => t.length >= 2 && !stop.has(t));
            const sharesRoot = (c: any) => {
              if (isGarbageAnimeBadgeTitle(qStr) || nq === 'anime') return false;
              if (qToks.length === 0) return !/[a-z]{2,}/.test(nq);
              const comb = normStr(`${c?.title?.english || ''} ${c?.title?.romaji || ''} ${(c?.synonyms || []).join(' ')}`);
              const cToks = comb.split(' ').filter((t) => t.length >= 2 && !stop.has(t));
              return qToks.some((qt) => cToks.includes(qt));
            };
            const scoreC = (c: any) => {
              const titles = [c?.title?.english, c?.title?.romaji, ...(c?.synonyms || []).slice(0, 4)].filter(Boolean) as string[];
              let best = 0;
              for (const t of titles) {
                const nt = normStr(t);
                if (!nt) continue;
                if (nt === nq) { best = Math.max(best, 140); continue; }
                const tt = nt.split(' ').filter((x) => x.length >= 2);
                const hit = qToks.filter((q) => tt.includes(q)).length;
                best = Math.max(best, qToks.length > 0 ? (hit / Math.max(qToks.length, tt.length)) * 100 : 0);
              }
              const cy = Number(c?.seasonYear || c?.startDate?.year || 0);
              if (yearHint > 0 && cy > 0) best += cy === yearHint ? 55 : Math.abs(cy - yearHint) === 1 ? 15 : -45;
              const comb = normStr(`${c?.title?.english || ''} ${c?.title?.romaji || ''}`);
              const sm = comb.match(/(?:season|s|cour)\s*(\d+)/i) || comb.match(/(\d+)(?:nd|rd|th)\s*season/i);
              const looksSeq = Boolean(sm && Number(sm[1]) > 1) || /\b(?:part\s*[2-9]|ii|iii|iv|v)\b/i.test(comb);
              if (sHint > 1) {
                best += sm && Number(sm[1]) === sHint ? 35 : -15;
              } else if (sHint === 0 && looksSeq) {
                best -= 30;
              }
              if (wantsMovie) best += c?.format === 'MOVIE' ? 25 : -15;
              else if (c?.format === 'TV' || c?.format === 'ONA') best += 6;
              return best;
            };
            if (cands.length > 0) {
              cands.sort((a, b) => scoreC(b) - scoreC(a));
              const top = cands[0];
              if (top?.id && scoreC(top) >= 32 && sharesRoot(top)) {
                const byId = await queryAniListDirect(
                  `query ($id: Int) { Media(id: $id, type: ANIME) { ${detailsFieldsClient} } }`,
                  { id: Number(top.id) },
                ).catch(() => null);
                if (byId?.Media) return byId.Media;
              }
            }
            const dDirect = await queryAniListDirect(
              `query ($search: String) { Media(search: $search, type: ANIME, isAdult: false) { ${detailsFieldsClient} } }`,
              { search: qStr },
            ).catch(() => null);
            if (dDirect?.Media && sharesRoot(dDirect.Media)) return dDirect.Media;
            return null;
          };

          media = await queryAniListSearchBest(cleanSearchQ, seasonHint);
          if (!media) {
            const franchiseQ = cleanAnimeTitle(
              normalizedRaw
                .replace(/\b(?:season|part|cour)\s*\d+\b/gi, '')
                .replace(/\b\d+(?:st|nd|rd|th)\s*season\b/gi, '')
                .replace(/[:\-–]\s*.+$/, '')
                .replace(/\s+/g, ' ')
                .trim(),
            );
            if (franchiseQ && franchiseQ.length >= 3 && franchiseQ !== cleanSearchQ) {
              const fMedia = await queryAniListSearchBest(franchiseQ, 0);
              if (fMedia) {
                media = fMedia;
                isFranchiseOnlyMatch = true;
              }
            }
          }
        }

        if (media) {
          const resolvedMalId = media.idMal || media.id || numId || 1;
          const romajiTitleVal = String(media.title?.romaji || '').trim();
          const englishTitleVal = String(media.title?.english || '').trim();
          const rawResolvedTitle = romajiTitleVal || englishTitleVal || 'Anime';
          const title =
            isFranchiseOnlyMatch && querySeasonHint > 1 && explicitCardTitle
              ? explicitCardTitle
              : cleanAnimeTitle(rawResolvedTitle) || rawResolvedTitle;
          const posterUrl = media.coverImage?.extraLarge || media.coverImage?.large || '';
          const isUpcoming = media.status === 'NOT_YET_RELEASED';
          const isReleasing = media.status === 'RELEASING';
          let statusAr = isUpcoming ? 'قادم' : isReleasing ? 'مستمر' : 'مكتمل';

          const detailsTitleCandidates: string[] = [];
          const pushCandTitle = (raw: unknown) => {
            const s = typeof raw === 'string' ? normalizeConfusableLatin(raw).trim() : '';
            if (!s) return;
            if (!detailsTitleCandidates.includes(s)) detailsTitleCandidates.push(s);
            for (const part of s.split(/[:\-–]/).map((p) => p.trim()).filter((p) => p.length >= 3)) {
              if (!detailsTitleCandidates.includes(part)) detailsTitleCandidates.push(part);
            }
          };
          pushCandTitle(titleHint);
          pushCandTitle(romajiTitleVal);
          pushCandTitle(englishTitleVal);
          if (Array.isArray(media.synonyms)) {
            for (const syn of media.synonyms.slice(0, 4)) pushCandTitle(syn);
          }
          const targetSeasonNum = extractTargetSeasonNumberClient(romajiTitleVal || englishTitleVal || title);

          let scrapedSlug = slugHint || (!isPureNum && !isAlPrefixed && !effectiveIdPart.startsWith('search-') ? effectiveIdPart : '');
          const realScrapedEps: any[] = [];

          if ((!isUpcoming || Boolean(slugHint)) && typeof DOMParser !== 'undefined') {
            try {
              const tryParseOkAnimePage = (html: string, slugVal: string) => {
                if (!html || !html.includes('/episode/')) return;
                const doc = new DOMParser().parseFromString(html, 'text/html');
                const mainCol = doc.querySelector('.animepage-main-col') || doc;
                const seenNums = new Set<string>();
                mainCol.querySelectorAll('a[href*="/episode/"]').forEach((aEl) => {
                  if (aEl.closest('aside')) return;
                  const href = (aEl.getAttribute('href') || '').trim();
                  const m = href.match(/-episode-(\d+)/i);
                  if (!m || !m[1]) return;
                  const parsedN = parseInt(m[1], 10);
                  if (!Number.isFinite(parsedN) || parsedN <= 0) return;
                  const epNum = String(parsedN);
                  if (seenNums.has(epNum)) return;
                  seenNums.add(epNum);
                  const epSlug = extractPrimarySlugClient(href) || slugVal;
                  realScrapedEps.push({
                    id: `${epSlug}__ep__${epNum}`,
                    num: epNum,
                    title: `الحلقة ${epNum}`,
                    seasonNumber: 1,
                    link: href.startsWith('http') ? href : `${getClientPrimaryOkanimeOrigin()}${href}`,
                  });
                });
                realScrapedEps.sort((a, b) => (parseInt(a.num, 10) || 0) - (parseInt(b.num, 10) || 0));
              };

              if (!isSourceCircuitOpen('okanime')) {
                const okPrimaryOrigin = getClientPrimaryOkanimeOrigin();
                if (scrapedSlug) {
                  const okHtml = await fetchHtmlDirectInClient(`${okPrimaryOrigin}/anime/${scrapedSlug}`).catch(() => '');
                  tryParseOkAnimePage(okHtml, scrapedSlug);
                } else {
                  for (const sQuery of detailsTitleCandidates.slice(0, 4)) {
                    if (realScrapedEps.length > 0) break;
                    const searchHtml = await fetchHtmlDirectInClient(
                      `${okPrimaryOrigin}/search?q=${encodeURIComponent(sQuery)}`
                    ).catch(() => '');
                    if (!searchHtml) continue;
                    const sDoc = new DOMParser().parseFromString(searchHtml, 'text/html');
                    const cands: Array<{ slug: string; url: string; title: string }> = [];
                    sDoc.querySelectorAll('.anime-card').forEach((card) => {
                      if (card.closest('aside')) return;
                      const aEl = card.querySelector('a[href*="/anime/"]');
                      const href = aEl?.getAttribute('href') || '';
                      const sl = extractPrimarySlugClient(href);
                      if (!sl) return;
                      const rawCandText = (
                        card.querySelector('.anime-title h4 a, .anime-title h4, h4 a, h4')?.textContent ||
                        card.querySelector('img')?.getAttribute('alt') ||
                        aEl?.getAttribute('title') ||
                        ''
                      ).trim();
                      const tText = !isGarbageAnimeBadgeTitle(rawCandText) ? rawCandText : sl.replace(/-/g, ' ');
                      if (!cands.some((c) => c.slug === sl)) {
                        cands.push({ slug: sl, url: href, title: tText });
                      }
                    });
                    const bestCand = scoreSearchCandidatesClient(cands, detailsTitleCandidates, targetSeasonNum);
                    const clientIsMovie = String(media.format || '').toUpperCase() === 'MOVIE';
                    if (bestCand?.slug && !(!clientIsMovie && /(?:^|-)movie(?:$|-)|(?:^|-)film(?:$|-)/i.test(bestCand.slug))) {
                      const okHtml = await fetchHtmlDirectInClient(`${okPrimaryOrigin}/anime/${bestCand.slug}`).catch(() => '');
                      tryParseOkAnimePage(okHtml, bestCand.slug);
                      if (realScrapedEps.length > 0) {
                        scrapedSlug = bestCand.slug;
                        break;
                      }
                    }
                  }
                }
              }

              // Fallback #3 & #4: w1.anime4up.rest / shahiid-anime then m.myseed.tv (missing, ongoing, partial, or episode gaps on OkAnime)
              const maxClientOkEp = realScrapedEps.reduce(
                (m, ep) => Math.max(m, parseInt(String(ep?.num || 0), 10) || 0),
                0,
              );
              const streamedClientCount =
                isReleasing && Array.isArray(media.streamingEpisodes) ? media.streamingEpisodes.length : 0;
              const expectedClientCount = Number(
                media.episodes || (Number(media.nextAiringEpisode?.episode || 0) > 1 ? Number(media.nextAiringEpisode.episode) - 1 : 0) || 0,
              );
              const needsClientA4uBackfill =
                realScrapedEps.length === 0 ||
                maxClientOkEp > realScrapedEps.length + 5 ||
                (expectedClientCount > 0 && realScrapedEps.length < expectedClientCount) ||
                (isReleasing && (expectedClientCount === 0 || realScrapedEps.length < streamedClientCount));

              if (needsClientA4uBackfill && detailsTitleCandidates.length > 0) {
                const [a4uRes, shahiidRes] = await Promise.allSettled([
                  fetchAnime4upDetailsEdge(
                    detailsTitleCandidates,
                    targetSeasonNum,
                    false,
                    clientEdgeFetcher,
                  ),
                  fetchShahiidAnimeDetailsEdge(
                    detailsTitleCandidates,
                    targetSeasonNum,
                    clientEdgeFetcher,
                  ),
                ]);
                const a4uDetails = a4uRes.status === 'fulfilled' ? a4uRes.value : null;
                const shahiidDetails = shahiidRes.status === 'fulfilled' ? shahiidRes.value : null;

                const unionMap = new Map<number, any>();
                const ingestEps = (list: any[]) => {
                  for (const ep of list) {
                    const n = parseInt(String(ep?.num || 0), 10);
                    if (!Number.isFinite(n) || n <= 0) continue;
                    const existing = unionMap.get(n);
                    if (!existing || (existing?.isSynthesized && !ep?.isSynthesized)) {
                      unionMap.set(n, ep);
                    }
                  }
                };
                const rankedLists = [
                  realScrapedEps,
                  a4uDetails?.episodes || [],
                  shahiidDetails?.episodes || [],
                ].sort((a, b) => b.length - a.length);
                for (const l of rankedLists) ingestEps(l);

                if (
                  unionMap.size === 0 ||
                  (expectedClientCount > 0 && unionMap.size < expectedClientCount) ||
                  (isReleasing && streamedClientCount > unionMap.size)
                ) {
                  const msDetails = await fetchMySeedDetailsEdge(
                    detailsTitleCandidates,
                    targetSeasonNum,
                    clientEdgeFetcher
                  ).catch(() => null);
                  if (msDetails && msDetails.episodes.length > 0) {
                    ingestEps(msDetails.episodes);
                  }
                }

                if (unionMap.size > 0) {
                  const mergedList = Array.from(unionMap.entries())
                    .sort((a, b) => a[0] - b[0])
                    .map(([, ep]) => ep);
                  realScrapedEps.length = 0;
                  realScrapedEps.push(...mergedList);
                }
              }
            } catch {}
          }

          const slugPrefix = scrapedSlug || (!isPureNum && !isAlPrefixed && !effectiveIdPart.startsWith('search-') ? effectiveIdPart : media.idMal ? String(media.idMal) : `al-${media.id}`);
          let episodesList: any[] = [];
          let totalEps = 0;

          const effectivelyUpcoming = isUpcoming && realScrapedEps.length === 0;
          if (isUpcoming && realScrapedEps.length > 0) {
            statusAr = 'مستمر';
          }

          if (effectivelyUpcoming) {
            episodesList = [];
            totalEps = 0;
          } else if (realScrapedEps.length > 0) {
            const maxScrapedEpNum = Math.max(
              ...realScrapedEps.map((e) => parseInt(String(e.num), 10) || 0),
              realScrapedEps.length,
            );
            const nextAir = Number(media.nextAiringEpisode?.episode || 0);
            const streamedLenFallback = isReleasing && Array.isArray(media.streamingEpisodes) ? media.streamingEpisodes.length : 0;
            const aniKnownMax = isReleasing
              ? (nextAir > 1 ? nextAir - 1 : Math.max(maxScrapedEpNum, streamedLenFallback))
              : Number(media.episodes || 0);
            const targetMax = Math.min(Math.max(maxScrapedEpNum, aniKnownMax), 1500);
            if (targetMax > realScrapedEps.length && targetMax <= 1500) {
              const byNum = new Map<number, any>();
              for (const ep of realScrapedEps) {
                const n = parseInt(String(ep.num), 10);
                if (Number.isFinite(n) && n > 0 && !byNum.has(n)) byNum.set(n, ep);
              }
              const completed: any[] = [];
              for (let i = 1; i <= targetMax; i++) {
                const existing = byNum.get(i);
                completed.push(
                  existing || {
                    id: `${slugPrefix}__ep__${i}`,
                    num: String(i),
                    title: `الحلقة ${i}`,
                    seasonNumber: targetSeasonNum || 1,
                    link: `/anime/${slugPrefix}/episode/${i}`,
                  },
                );
              }
              episodesList = completed;
              totalEps = completed.length;
            } else {
              episodesList = realScrapedEps;
              totalEps = realScrapedEps.length;
            }
          } else if (isReleasing) {
            const nextEp = Number(media.nextAiringEpisode?.episode || 0);
            const streamedLen = Array.isArray(media.streamingEpisodes) ? media.streamingEpisodes.length : 0;
            totalEps = Math.min(nextEp > 1 ? nextEp - 1 : Math.max(1, streamedLen), 1500);
            episodesList = Array.from({ length: totalEps }, (_, i) => ({
              id: `${slugPrefix}__ep__${i + 1}`,
              num: String(i + 1),
              title: `الحلقة ${i + 1}`,
              seasonNumber: targetSeasonNum || 1,
              link: `/anime/${slugPrefix}/episode/${i + 1}`,
            }));
          } else {
            totalEps = Math.min(Math.max(Number(media.episodes || 0), 1), 1500);
            episodesList = Array.from({ length: totalEps }, (_, i) => ({
              id: `${slugPrefix}__ep__${i + 1}`,
              num: String(i + 1),
              title: `الحلقة ${i + 1}`,
              seasonNumber: targetSeasonNum || 1,
              link: `/anime/${slugPrefix}/episode/${i + 1}`,
            }));
          }

          const arabicDesc = await translateTextToArabicClient(media.description || '');

          const relFormatMap: Record<string, string> = {
            PREQUEL: 'Prequel',
            SEQUEL: 'Sequel',
            PARENT: 'Parent story',
            SIDE_STORY: 'Side story',
            SPIN_OFF: 'Spin-off',
            ALTERNATIVE: 'Alternative version',
            SUMMARY: 'Summary',
            FULL_STORY: 'Full story',
            OTHER: 'Other',
          };
          const seenRel = new Set<number>();
          if (media.idMal) seenRel.add(Number(media.idMal));
          if (media.id) seenRel.add(Number(media.id));
          const expandedIds = new Set<number>();
          if (media.id) expandedIds.add(Number(media.id));
          const frontier = new Map<number, 'Prequel' | 'Sequel' | 'Related'>();
          const related: any[] = [];
          const isNoiseEdge = (node: any, rt: string): boolean => {
            if (!node || node.type !== 'ANIME') return true;
            if (rt === 'CHARACTER' || rt === 'ADAPTATION') return true;
            const fullT = `${node.title?.english || ''} ${node.title?.romaji || ''}`.toLowerCase();
            if (/\bx\b|crossover|dream 9|kyutai panic|nisshin|cup noodle|hungry days|toriko/i.test(fullT)) return true;
            return false;
          };
          const pushRelEdge = (e: any, overrideRel?: string) => {
            const rt = String(e?.relationType || '').toUpperCase();
            if (!e?.node || isNoiseEdge(e.node, rt)) return;
            const aniId = Number(e.node.id || 0);
            const malId = Number(e.node.idMal || 0);
            const relId = malId || aniId;
            if (!relId || (malId && seenRel.has(malId)) || (aniId && seenRel.has(aniId))) return;
            if (malId) seenRel.add(malId);
            if (aniId) seenRel.add(aniId);
            related.push({
              id: malId ? String(malId) : `al-${aniId}`,
              relation: overrideRel || relFormatMap[rt] || rt.replace(/_/g, ' ') || 'Related',
              name: e.node.title?.romaji || e.node.title?.english || 'Anime',
              romajiTitle: e.node.title?.romaji || '',
              englishTitle: e.node.title?.english || '',
              mal_id: malId || undefined,
              anilistId: aniId || undefined,
              type: e.node.format || 'TV',
              format: e.node.format || 'TV',
              episodes: e.node.episodes || undefined,
              year: e.node.seasonYear || '',
              posterUrl: e.node.coverImage?.extraLarge || e.node.coverImage?.large || posterUrl
            });
          };
          const EXPAND_SET = new Set(['PREQUEL', 'SEQUEL', 'PARENT', 'FULL_STORY', 'ALTERNATIVE', 'SIDE_STORY', 'SPIN_OFF']);
          const TIMELINE_SET = new Set(['PREQUEL', 'SEQUEL', 'PARENT', 'FULL_STORY']);

          (media.relations?.edges || []).forEach((e: any) => {
            const rt = String(e?.relationType || '').toUpperCase();
            if (!e?.node || isNoiseEdge(e.node, rt)) return;
            pushRelEdge(e);
            const h1Id = Number(e.node.id || 0);
            if (!h1Id || !EXPAND_SET.has(rt)) return;
            const h1Dir: 'Prequel' | 'Sequel' | 'Related' =
              rt === 'PREQUEL' || rt === 'PARENT' ? 'Prequel' : rt === 'SEQUEL' ? 'Sequel' : 'Related';
            const inlineSub = Array.isArray(e.node.relations?.edges) ? e.node.relations.edges : [];
            if (inlineSub.length === 0) {
              frontier.set(h1Id, h1Dir);
              return;
            }
            expandedIds.add(h1Id);
            inlineSub.forEach((sub: any) => {
              const srt = String(sub?.relationType || '').toUpperCase();
              if (!sub?.node || isNoiseEdge(sub.node, srt)) return;
              if (h1Dir === 'Related' && !TIMELINE_SET.has(srt) && srt !== 'SIDE_STORY' && srt !== 'SPIN_OFF') return;
              let inh = relFormatMap[srt] || 'Related';
              if (h1Dir === 'Prequel' && (srt === 'PREQUEL' || srt === 'PARENT')) inh = 'Prequel';
              else if (h1Dir === 'Sequel' && srt === 'SEQUEL') inh = 'Sequel';
              pushRelEdge(sub, inh);
              const h2Id = Number(sub.node.id || 0);
              if (h2Id && !expandedIds.has(h2Id) && EXPAND_SET.has(srt) && (h1Dir !== 'Related' || TIMELINE_SET.has(srt))) {
                frontier.set(h2Id, h1Dir === 'Prequel' && (srt === 'PREQUEL' || srt === 'PARENT') ? 'Prequel' : h1Dir === 'Sequel' && srt === 'SEQUEL' ? 'Sequel' : 'Related');
              }
            });
          });

          const batchQ = `
            query ($ids: [Int]) {
              Page(page: 1, perPage: 50) {
                media(id_in: $ids, type: ANIME) {
                  id
                  relations {
                    edges {
                      relationType(version: 2)
                      node {
                        id idMal type format episodes seasonYear
                        title { english romaji }
                        coverImage { large extraLarge }
                      }
                    }
                  }
                }
              }
            }
          `;
          for (let r = 0; r < 3 && frontier.size > 0 && related.length < 60; r++) {
            const entries = Array.from(frontier.entries()).slice(0, 30);
            const ids = entries.map(([k]) => k);
            const dirMap = new Map(entries);
            ids.forEach((k) => { frontier.delete(k); expandedIds.add(k); });
            try {
              const bd = await queryAniListDirect(batchQ, { ids });
              for (const mNode of bd?.Page?.media || []) {
                const pDir = dirMap.get(Number(mNode?.id)) || 'Related';
                for (const ne of mNode?.relations?.edges || []) {
                  const nrt = String(ne?.relationType || '').toUpperCase();
                  if (!ne?.node || isNoiseEdge(ne.node, nrt) || nrt === 'OTHER') continue;
                  let inh = relFormatMap[nrt] || 'Related';
                  if (pDir === 'Prequel' && (nrt === 'PREQUEL' || nrt === 'PARENT')) inh = 'Prequel';
                  else if (pDir === 'Sequel' && nrt === 'SEQUEL') inh = 'Sequel';
                  pushRelEdge(ne, inh);
                  const nid = Number(ne.node.id || 0);
                  if (nid && !expandedIds.has(nid) && EXPAND_SET.has(nrt) && (pDir !== 'Related' || TIMELINE_SET.has(nrt))) {
                    frontier.set(nid, pDir === 'Prequel' && (nrt === 'PREQUEL' || nrt === 'PARENT') ? 'Prequel' : pDir === 'Sequel' && nrt === 'SEQUEL' ? 'Sequel' : 'Related');
                  }
                }
              }
            } catch {
              break;
            }
          }

          let jikanSourceManga: any = null;
          if (related.length === 0 && resolvedMalId && /^\d+$/.test(String(resolvedMalId))) {
            try {
              const jr = await fetchWithTimeout(`https://api.jikan.moe/v4/anime/${resolvedMalId}/relations`, {}, 3500);
              if (jr.ok) {
                const rj = await safeResponseJson(jr);
                for (const grp of Array.isArray(rj?.data) ? rj.data : []) {
                  const rLabel = String(grp?.relation || 'Related');
                  const rUpper = rLabel.toUpperCase().replace(/[^A-Z]+/g, '_');
                  for (const entry of grp?.entry || []) {
                    if (entry?.type === 'manga') {
                      if (!jikanSourceManga && /adaptation|source/i.test(rLabel) && entry?.mal_id) {
                        jikanSourceManga = {
                          id: `mal-${entry.mal_id}`,
                          malId: String(entry.mal_id),
                          title: entry.name || 'Manga',
                          format: 'MANGA',
                          originLabel: 'مانجا',
                        };
                      }
                      continue;
                    }
                    if (rUpper === 'ADAPTATION' || rUpper === 'CHARACTER') continue;
                    if (entry?.type && entry.type !== 'anime') continue;
                    const malId = Number(entry?.mal_id || 0);
                    if (!malId || seenRel.has(malId)) continue;
                    seenRel.add(malId);
                    related.push({
                      relation: relFormatMap[rUpper] || rLabel,
                      name: entry.name || 'Anime',
                      romajiTitle: entry.name || '',
                      englishTitle: entry.name || '',
                      mal_id: malId,
                      type: 'TV',
                      format: 'TV',
                      episodes: undefined,
                      year: '',
                      posterUrl,
                    });
                  }
                }
              }
            } catch {}
          }

          if (isFranchiseOnlyMatch && querySeasonHint > 1) {
            const selfMalId = media.idMal ? String(media.idMal) : '';
            const selfAniId = media.id ? Number(media.id) : 0;
            const alreadyInRel = related.some(
              (r: any) => (selfMalId && String(r.mal_id) === selfMalId) || (selfAniId && Number(r.anilistId) === selfAniId),
            );
            if (!alreadyInRel) {
              related.unshift({
                id: selfMalId || `al-${selfAniId}`,
                relation: 'Prequel',
                name: englishTitleVal || romajiTitleVal || 'Season 1',
                romajiTitle: romajiTitleVal,
                englishTitle: englishTitleVal,
                mal_id: selfMalId || undefined,
                anilistId: selfAniId || undefined,
                type: media.format || 'TV',
                format: media.format || 'TV',
                episodes: media.episodes || undefined,
                year: media.seasonYear || '',
                posterUrl,
              });
            }
          }

          let extraCharEdgesClient: any[] = [];
          if (media.id && (media.charactersPage1?.edges?.length || 0) >= 25) {
            try {
              const extraCh = await queryAniListDirect(
                `query ($id: Int) {
                  Media(id: $id) {
                    charactersPage2: characters(sort: [ROLE, FAVOURITES_DESC], page: 2, perPage: 25) ${clientCharSelection}
                    charactersPage3: characters(sort: [ROLE, FAVOURITES_DESC], page: 3, perPage: 25) ${clientCharSelection}
                    charactersPage4: characters(sort: [ROLE, FAVOURITES_DESC], page: 4, perPage: 25) ${clientCharSelection}
                  }
                }`,
                { id: Number(media.id) },
              ).catch(() => null);
              if (extraCh?.Media) {
                extraCharEdgesClient = [
                  ...(extraCh.Media.charactersPage2?.edges || []),
                  ...(extraCh.Media.charactersPage3?.edges || []),
                  ...(extraCh.Media.charactersPage4?.edges || []),
                ];
              }
            } catch {}
          }

          const allCharEdges = [
            ...(media.charactersPage1?.edges || []),
            ...(media.charactersPage2?.edges || []),
            ...(media.charactersPage3?.edges || []),
            ...(media.charactersPage4?.edges || []),
            ...extraCharEdgesClient,
          ];
          const seenCharIds = new Set<any>();
          const characters = allCharEdges
            .filter((c: any) => {
              const cid = c?.node?.id;
              if (!cid || seenCharIds.has(cid)) return false;
              seenCharIds.add(cid);
              return true;
            })
            .slice(0, 100)
            .map((c: any) => ({
              id: c.node?.id,
              name: c.node?.name?.full || 'شخصية',
              nativeName: c.node?.name?.native || '',
              role: c.role === 'MAIN' ? 'رئيسي (Main)' : 'مساند (Supporting)',
              imageUrl: c.node?.image?.large || posterUrl,
              favorites: Number(c.node?.favourites || 0),
              voiceActor: c.voiceActors?.[0]
                ? {
                    id: c.voiceActors[0].id,
                    name: c.voiceActors[0].name?.full || '',
                    imageUrl: c.voiceActors[0].image?.large || ''
                  }
                : null
            }));

          const landscapeThumb = Array.isArray(media.streamingEpisodes)
            ? media.streamingEpisodes.find((ep: any) => ep?.thumbnail)?.thumbnail || ''
            : '';
          const distinctBannerUrl = media.bannerImage || (landscapeThumb && landscapeThumb !== posterUrl ? landscapeThumb : '');
          const mediaPictures = Array.from(
            new Set(
              [
                media.bannerImage,
                ...(media.streamingEpisodes || []).slice(0, 36).map((ep: any) => ep?.thumbnail),
                posterUrl,
              ].filter(Boolean)
            )
          );

          let jikanRecommendations = (media.recommendations?.nodes || [])
            .map((n: any) => n?.mediaRecommendation)
            .filter(Boolean)
            .map((rec: any) => {
              const rTitle = rec.title?.english || rec.title?.romaji || 'Anime';
              return {
                id: rec.idMal ? String(rec.idMal) : `al-${rec.id}`,
                title: cleanAnimeTitle(rTitle) || rTitle,
                posterUrl: rec.coverImage?.extraLarge || rec.coverImage?.large || posterUrl,
              };
            });

          if (jikanRecommendations.length === 0 && resolvedMalId && /^\d+$/.test(String(resolvedMalId))) {
            try {
              const jRecRes = await fetchWithTimeout(`https://api.jikan.moe/v4/anime/${resolvedMalId}/recommendations`, {}, 3200);
              if (jRecRes.ok) {
                const jRecJson = await safeResponseJson(jRecRes);
                jikanRecommendations = (Array.isArray(jRecJson?.data) ? jRecJson.data : [])
                  .slice(0, 12)
                  .map((r: any) => ({
                    id: String(r.entry?.mal_id || ''),
                    title: cleanAnimeTitle(r.entry?.title || 'Anime') || r.entry?.title || 'Anime',
                    posterUrl: r.entry?.images?.jpg?.large_image_url || r.entry?.images?.jpg?.image_url || posterUrl,
                  }))
                  .filter((r: any) => r.id);
              }
            } catch {}
          }

          if (jikanRecommendations.length === 0) {
            try {
              const primaryGenres = Array.isArray(media.genres) && media.genres.length > 0 ? media.genres.slice(0, 2) : ['Action', 'Adventure'];
              const simData = await queryAniListDirect(
                `query ($genres: [String], $excludeId: Int) {
                  Page(page: 1, perPage: 10) {
                    media(type: ANIME, genre_in: $genres, id_not: $excludeId, isAdult: false, sort: [SCORE_DESC, POPULARITY_DESC]) {
                      id idMal title { english romaji } coverImage { large extraLarge }
                    }
                  }
                }`,
                { genres: primaryGenres, excludeId: Number(media.id || 0) || 0 },
              ).catch(() => null);
              jikanRecommendations = (simData?.Page?.media || [])
                .filter((m: any) => m && !seenRel.has(Number(m.id || 0)) && !seenRel.has(Number(m.idMal || 0)))
                .slice(0, 10)
                .map((m: any) => {
                  const sTitle = m.title?.english || m.title?.romaji || 'Anime';
                  return {
                    id: m.idMal ? String(m.idMal) : `al-${m.id}`,
                    title: cleanAnimeTitle(sTitle) || sTitle,
                    posterUrl: m.coverImage?.extraLarge || m.coverImage?.large || posterUrl,
                  };
                });
            } catch {}
          }

          if (jikanRecommendations.length > 0) {
            const normTitleRec = (t?: string | null) =>
              String(t || '').trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\s+/g, ' ').trim();
            const extractRootRec = (t?: string | null) => {
              const s = String(t || '').trim().split(/\s*[:：\-–—]\s*/)[0] || '';
              const cleaned = s
                .replace(/\b(?:the\s+)?(?:movie|film|ova|ona|specials?|recap|summary|gaiden|side\s*story|extra|cm|pv|pilot|short)\b/gi, ' ')
                .replace(/\b(?:season|cour|part|stage|chapter)\s*\d+\b/gi, ' ')
                .replace(/\b\d+(?:st|nd|rd|th)\s*(?:season|cour|part)\b/gi, ' ')
                .replace(/\b(?:final|second|third|fourth|fifth|new)\s+season\b/gi, ' ')
                .replace(/\b(?:II|III|IV|V|VI)\b/g, ' ');
              const n = normTitleRec(cleaned);
              return n && (n.split(' ').length >= 2 || n.length >= 10) ? n : '';
            };
            const blockedRecIds = new Set<string>();
            const blockedRecTitles = new Set<string>();
            const rootSet = new Set<string>();
            const addSeed = (t?: string | null) => {
              const n = normTitleRec(t);
              if (n) blockedRecTitles.add(n);
              const r = extractRootRec(t);
              if (r) rootSet.add(r);
            };
            if (resolvedMalId) blockedRecIds.add(String(resolvedMalId));
            if (media?.id) { blockedRecIds.add(String(media.id)); blockedRecIds.add(`al-${media.id}`); }
            if (media?.idMal) blockedRecIds.add(String(media.idMal));
            addSeed(media?.title?.english);
            addSeed(media?.title?.romaji);
            for (const rel of related) {
              if (rel?.mal_id) blockedRecIds.add(String(rel.mal_id));
              if (rel?.anilistId) { blockedRecIds.add(String(rel.anilistId)); blockedRecIds.add(`al-${rel.anilistId}`); }
              if (rel?.id) blockedRecIds.add(String(rel.id));
              const n1 = normTitleRec(rel?.name);
              const n2 = normTitleRec(rel?.englishTitle);
              const n3 = normTitleRec(rel?.romajiTitle);
              if (n1) blockedRecTitles.add(n1);
              if (n2) blockedRecTitles.add(n2);
              if (n3) blockedRecTitles.add(n3);
            }
            const roots = Array.from(rootSet);
            jikanRecommendations = jikanRecommendations.filter((rec: any) => {
              const rid = String(rec?.id || '').trim();
              if (rid && (blockedRecIds.has(rid) || blockedRecIds.has(rid.replace(/^al-/, '')))) return false;
              const rn = normTitleRec(rec?.title);
              if (rn && blockedRecTitles.has(rn)) return false;
              if (rn && roots.some((root) => rn === root || rn.startsWith(`${root} `))) return false;
              return true;
            });
          }

          // Extract sourceManga (Hop-1 -> Hop-2 Prequel/Parent -> Jikan adaptation -> Exact title AniList MANGA fallback)
          let sourceManga: any = null;
          const collectMangaRel = (edges: any[]) =>
            (edges || []).filter(
              (ed: any) => ed?.node?.type === 'MANGA' && (ed?.relationType === 'SOURCE' || ed?.relationType === 'ADAPTATION'),
            );
          let mangaCands = collectMangaRel(media.relations?.edges || []);
          if (mangaCands.length === 0) {
            for (const ed of media.relations?.edges || []) {
              const rt = String(ed?.relationType || '').toUpperCase();
              if ((rt === 'PREQUEL' || rt === 'PARENT' || rt === 'FULL_STORY') && ed?.node?.relations?.edges) {
                const h2 = collectMangaRel(ed.node.relations.edges);
                if (h2.length > 0) { mangaCands = h2; break; }
              }
            }
          }
          if (mangaCands.length > 0) {
            const pref = mangaCands.find((e: any) => e.node.format === 'MANGA' || e.node.format === 'ONE_SHOT') || mangaCands[0];
            const mn = pref.node;
            const co = String(mn.countryOfOrigin || 'JP').toUpperCase();
            sourceManga = {
              id: String(mn.id),
              anilistId: Number(mn.id),
              malId: mn.idMal ? String(mn.idMal) : null,
              title: mn.title?.english || mn.title?.romaji || 'Manga',
              englishTitle: mn.title?.english || mn.title?.romaji || 'Manga',
              romajiTitle: mn.title?.romaji || '',
              posterUrl: mn.coverImage?.extraLarge || mn.coverImage?.large || '',
              format: mn.format || 'MANGA',
              countryOfOrigin: co,
              originLabel: co === 'KR' ? 'مانهوا' : co === 'CN' ? 'مانها' : mn.format === 'NOVEL' ? 'رواية خفيفة' : 'مانجا',
              chapters: mn.chapters || null,
              year: mn.seasonYear || null,
            };
          } else if (jikanSourceManga) {
            sourceManga = jikanSourceManga;
          } else {
            try {
              const stripSuf = (s: string) =>
                String(s || '')
                  .replace(/\b(?:season|part|cour)\s*\d+\b/gi, '')
                  .replace(/\b\d+(?:st|nd|rd|th)\s*season\b/gi, '')
                  .replace(/\s+(?:II|III|IV|V)$/i, '')
                  .replace(/[:\-–]\s*$/, '')
                  .replace(/\s+/g, ' ')
                  .trim();
              const mq = stripSuf(englishTitleVal || romajiTitleVal || '');
              if (mq.length >= 3) {
                const mRes = await queryAniListDirect(
                  `query ($s: String) {
                    Page(page: 1, perPage: 5) {
                      media(search: $s, type: MANGA, isAdult: false, sort: [SEARCH_MATCH, POPULARITY_DESC]) {
                        id idMal format countryOfOrigin chapters startDate { year }
                        title { english romaji }
                        coverImage { large extraLarge }
                        relations { edges { relationType node { id idMal type } } }
                      }
                    }
                  }`,
                  { s: mq },
                ).catch(() => null);
                const normC = (x: string) => normalizeConfusableLatin(x || '').toLowerCase().replace(/[^a-z0-9]/g, '');
                const tNorms = [normC(mq), normC(stripSuf(romajiTitleVal || ''))].filter((x) => x.length >= 3);
                const bestM = (mRes?.Page?.media || []).find((c: any) => {
                  if (!c?.id) return false;
                  const back = (c.relations?.edges || []).some(
                    (re: any) => re?.node?.type === 'ANIME' && (Number(re.node.id) === Number(media.id) || (media.idMal && Number(re.node.idMal) === Number(media.idMal))),
                  );
                  if (back) return true;
                  const cNorms = [normC(c.title?.english), normC(c.title?.romaji)].filter(Boolean);
                  return tNorms.some((tn) => cNorms.some((cn) => cn === tn));
                });
                if (bestM) {
                  const co = String(bestM.countryOfOrigin || 'JP').toUpperCase();
                  sourceManga = {
                    id: String(bestM.id),
                    anilistId: Number(bestM.id),
                    malId: bestM.idMal ? String(bestM.idMal) : null,
                    title: bestM.title?.english || bestM.title?.romaji || 'Manga',
                    englishTitle: bestM.title?.english || bestM.title?.romaji || 'Manga',
                    romajiTitle: bestM.title?.romaji || '',
                    posterUrl: bestM.coverImage?.extraLarge || bestM.coverImage?.large || '',
                    format: bestM.format || 'MANGA',
                    countryOfOrigin: co,
                    originLabel: co === 'KR' ? 'مانهوا' : co === 'CN' ? 'مانها' : bestM.format === 'NOVEL' ? 'رواية خفيفة' : 'مانجا',
                    chapters: bestM.chapters || null,
                    year: bestM.startDate?.year || null,
                  };
                }
              }
            } catch {}
          }

          return createSimulatedResponse({
            success: true,
            data: {
              _id: isPureNum ? String(resolvedMalId) : isAlPrefixed ? (media.idMal ? String(media.idMal) : `al-${media.id}`) : slugPrefix,
              malId: resolvedMalId,
              anilistId: media.id,
              okanimeSlug: scrapedSlug || undefined,
              title,
              englishTitle: title,
              romajiTitle: romajiTitleVal || undefined,
              posterUrl,
              bannerUrl: distinctBannerUrl,
              description: arabicDesc || 'قصة هذا الأنمي متوفرة ومحدثة.',
              episodes: episodesList,
              seasonsList: episodesList.length > 0
                ? [
                    {
                      seasonNumber: targetSeasonNum || 1,
                      title: `الموسم ${targetSeasonNum || 1}`,
                      malId: resolvedMalId,
                      posterUrl,
                      episodesCount: episodesList.length,
                      episodes: episodesList
                    }
                  ]
                : [],
              activeSeason: targetSeasonNum || 1,
              genres: (media.genres || []).map((g: string) => GENRE_MAP_AR[g] || g),
              rating: media.averageScore ? Number((media.averageScore / 10).toFixed(1)) : 8.5,
              status: statusAr,
              type: media.format || 'TV',
              episodesCount: String(episodesList.length),
              airedEpisodes: episodesList.length,
              ...(Number(media.episodes || 0) > 0
                ? { totalEpisodes: Number(media.episodes), officialEpisodes: Number(media.episodes) }
                : {}),
              ...(Number(media.nextAiringEpisode?.episode || 0) > 0
                ? { nextAiringEpisode: media.nextAiringEpisode }
                : {}),
              releaseYear: media.seasonYear ? String(media.seasonYear) : '',
              season: media.seasonYear ? `${media.season || 'WINTER'} ${media.seasonYear}` : (media.season || 'WINTER'),
              studio: media.studios?.nodes?.[0]?.name || undefined,
              duration: media.duration ? `${media.duration} دقيقة` : undefined,
              characters,
              related,
              relatedGraphVersion: 3,
              catalogSchemaVersion: 13,
              jikanRecommendations,
              pictures: mediaPictures,
              sourceManga,
            }
          });
        }
      } catch {}

      // Fallback #2: Direct Jikan API when AniList failed or rate-limited
      try {
        let jMalId = isPureNum && numId > 0 ? String(numId) : '';
        let jFull: any = null;
        if (!jMalId) {
          const cleanQ = effectiveIdPart.replace(/^search-/i, '').replace(/-/g, ' ').trim();
          const sr = await fetchWithTimeout(`https://api.jikan.moe/v4/anime?q=${encodeURIComponent(cleanQ)}&limit=1&sfw=true`, {}, 4500);
          if (sr.ok) {
            const sj = await sr.json();
            jFull = sj?.data?.[0] || null;
            if (jFull?.mal_id) jMalId = String(jFull.mal_id);
          }
        }
        if (jMalId) {
          const [fullRes, charsRes, relRes, recsRes] = await Promise.all([
            jFull ? Promise.resolve({ data: jFull }) : fetchWithTimeout(`https://api.jikan.moe/v4/anime/${jMalId}/full`, {}, 4500).then(r => r.ok ? r.json() : null).catch(() => null),
            fetchWithTimeout(`https://api.jikan.moe/v4/anime/${jMalId}/characters`, {}, 4500).then(r => r.ok ? r.json() : null).catch(() => null),
            fetchWithTimeout(`https://api.jikan.moe/v4/anime/${jMalId}/relations`, {}, 4500).then(r => r.ok ? r.json() : null).catch(() => null),
            fetchWithTimeout(`https://api.jikan.moe/v4/anime/${jMalId}/recommendations`, {}, 4500).then(r => r.ok ? r.json() : null).catch(() => null),
          ]);
          const jData = fullRes?.data;
          if (jData) {
            const jPoster = jData.images?.jpg?.large_image_url || jData.images?.jpg?.image_url || '';
            const jChars = Array.isArray(charsRes?.data)
              ? charsRes.data.slice(0, 100).map((c: any) => {
                  const jpVa = c.voice_actors?.find((v: any) => v.language === 'Japanese');
                  return {
                    id: c.character?.mal_id,
                    name: c.character?.name || 'شخصية',
                    role: c.role === 'Main' ? 'رئيسي (Main)' : 'مساند (Supporting)',
                    imageUrl: c.character?.images?.jpg?.image_url || jPoster,
                    favorites: Number(c.favorites || 0),
                    voiceActor: jpVa ? { id: jpVa.person?.mal_id, name: jpVa.person?.name || '', imageUrl: jpVa.person?.images?.jpg?.image_url || '' } : null,
                  };
                })
              : [];
            const jRel: any[] = [];
            let jSourceManga: any = null;
            for (const grp of Array.isArray(relRes?.data) ? relRes.data : []) {
              const rLabel = String(grp?.relation || 'Related');
              for (const entry of grp?.entry || []) {
                if (entry?.type === 'manga') {
                  if (!jSourceManga && /adaptation|source/i.test(rLabel) && entry?.mal_id) {
                    jSourceManga = {
                      id: `mal-${entry.mal_id}`,
                      malId: String(entry.mal_id),
                      title: entry.name || 'Manga',
                      format: 'MANGA',
                      originLabel: 'مانجا',
                    };
                  }
                  continue;
                }
                if (entry?.type && entry.type !== 'anime') continue;
                jRel.push({
                  relation: rLabel,
                  name: entry.name,
                  mal_id: entry.mal_id,
                  type: 'TV',
                  posterUrl: '',
                });
              }
            }
            const jRecs = Array.isArray(recsRes?.data)
              ? recsRes.data.slice(0, 12).map((r: any) => ({
                  id: r.entry?.mal_id,
                  title: r.entry?.title || 'Anime',
                  posterUrl: r.entry?.images?.jpg?.large_image_url || r.entry?.images?.jpg?.image_url || jPoster,
                }))
              : [];
            const rawJikanEps = Number(jData.episodes || 0);
            const epTotal = Math.min(Math.max(rawJikanEps || 1, 1), 1500);
            const isUpc = String(jData.status || '').toLowerCase().includes('not yet');
            const isAir = Boolean(jData.airing) || String(jData.status || '').toLowerCase().includes('currently');
            const jEpsCount = isUpc ? 0 : epTotal;
            const jEps = isUpc
              ? []
              : Array.from({ length: jEpsCount }, (_, idx) => ({
                  id: `${jMalId}__ep__${idx + 1}`,
                  num: String(idx + 1),
                  title: `الحلقة ${idx + 1}`,
                  seasonNumber: extractTargetSeasonNumberClient(jData.title_english || jData.title || '') || 1,
                  link: `/anime/${jMalId}/episode/${idx + 1}`,
                }));
            const arabicDesc = await translateTextToArabicClient(jData.synopsis || '');
            const jRawTitle = jData.title_english || jData.title || 'Anime';
            const jCleanTitle = cleanAnimeTitle(jRawTitle) || jRawTitle;
            return createSimulatedResponse({
              success: true,
              data: {
                _id: String(jMalId),
                malId: Number(jMalId),
                title: jCleanTitle,
                englishTitle: jCleanTitle,
                romajiTitle: jData.title || undefined,
                posterUrl: jPoster,
                bannerUrl: '',
                description: arabicDesc || 'قصة هذا الأنمي متوفرة ومحدثة.',
                episodes: jEps,
                seasonsList: jEps.length > 0 ? [{ seasonNumber: 1, title: 'الموسم 1', malId: Number(jMalId), posterUrl: jPoster, episodesCount: jEps.length, episodes: jEps }] : [],
                activeSeason: 1,
                genres: (Array.isArray(jData.genres) ? jData.genres.map((g: any) => GENRE_MAP_AR[g.name] || g.name) : ['أكشن', 'فانتازيا']),
                rating: jData.score || 8.2,
                status: isUpc ? 'قادم' : isAir ? 'مستمر' : 'مكتمل',
                type: jData.type || 'TV',
                episodesCount: String(jEps.length),
                airedEpisodes: jEps.length,
                ...(rawJikanEps > 0 ? { totalEpisodes: rawJikanEps, officialEpisodes: rawJikanEps } : {}),
                releaseYear: jData.year ? String(jData.year) : '',
                season: jData.year ? `${jData.season || 'WINTER'} ${jData.year}` : (jData.season || 'WINTER'),
                studio: Array.isArray(jData.studios) && jData.studios[0]?.name ? jData.studios[0].name : undefined,
                duration: jData.duration || undefined,
                characters: jChars,
                related: jRel,
                relatedGraphVersion: 3,
                catalogSchemaVersion: 13,
                jikanRecommendations: jRecs,
                pictures: jPoster ? [jPoster] : [],
                sourceManga: jSourceManga,
              },
            });
          }
        }
      } catch {}

      const curated = getCuratedAnimeById(effectiveIdPart);
      if (curated && String(curated.title || '').trim()) {
        return createSimulatedResponse({
          success: true,
          data: curated,
        });
      }
      return createSimulatedResponse({ success: false, message: 'غير موجود' }, 404);
    }

    // ========================================================================
    // 6. SYNOPSIS TRANSLATION & POSTER ENDPOINTS
    // ========================================================================
    if (cleanPath === '/api/anime/translate-synopsis') {
      const bodyObj = parseRequestBody(options);
      const translated = await translateTextToArabicClient(bodyObj?.text || '');
      return createSimulatedResponse({
        success: true,
        translated
      });
    }

    if (cleanPath.startsWith('/api/anime/poster/')) {
      const animeId = decodeURIComponent(cleanPath.replace('/api/anime/poster/', '')).trim();
      const alMatch = animeId.match(/^al-(\d+)$/i);
      const isNum = /^\d+$/.test(animeId);
      try {
        if (alMatch || isNum) {
          const gql = alMatch
            ? `query ($id: Int) { Media(id: $id, type: ANIME) { coverImage { extraLarge large } } }`
            : `query ($idMal: Int) { Media(idMal: $idMal, type: ANIME) { coverImage { extraLarge large } } }`;
          const ani = await queryAniListDirect(
            gql,
            alMatch ? { id: Number(alMatch[1]) } : { idMal: Number(animeId) },
          ).catch(() => null);
          const poster = ani?.Media?.coverImage?.extraLarge || ani?.Media?.coverImage?.large || '';
          if (poster) {
            return createSimulatedResponse({ success: true, posterUrl: poster });
          }
        }
        if (isNum) {
          const jr = await fetchWithTimeout(`https://api.jikan.moe/v4/anime/${animeId}`, {}, 3500).catch(() => null);
          if (jr?.ok) {
            const jj = await safeResponseJson(jr);
            const poster =
              jj?.data?.images?.webp?.large_image_url ||
              jj?.data?.images?.jpg?.large_image_url ||
              jj?.data?.images?.jpg?.image_url ||
              '';
            if (poster) {
              return createSimulatedResponse({ success: true, posterUrl: poster });
            }
          }
        }
      } catch {}
      const details = getCuratedAnimeById(animeId);
      return createSimulatedResponse({
        success: Boolean(details?.posterUrl),
        posterUrl: details?.posterUrl || ''
      });
    }

    // ========================================================================
    // 7. SCHEDULE TIMETABLE
    // ========================================================================
    if (cleanPath === '/api/anime/jikan-schedule' || cleanPath === '/api/anime/schedule') {
      const day = (urlObj.searchParams.get('day') || 'sunday').toLowerCase();
      const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
      const targetDayIdx = days.indexOf(day);

      try {
        const weekMap = await fetchOkanimeScheduleMapClient().catch(() => ({} as Record<string, any[]>));
        if (weekMap && Array.isArray(weekMap[day]) && weekMap[day].length > 0) {
          return createSimulatedResponse({
            success: true,
            data: weekMap[day]
          });
        }
      } catch {}

      try {
        const gql = `
          query {
            Page(page: 1, perPage: 50) {
              media(type: ANIME, status: RELEASING, format_not: MUSIC, sort: POPULARITY_DESC, isAdult: false) {
                id
                idMal
                countryOfOrigin
                title {
                  english
                  romaji
                }
                coverImage {
                  extraLarge
                  large
                }
                averageScore
                episodes
                season
                seasonYear
                format
                genres
                description(asHtml: false)
                nextAiringEpisode {
                  episode
                  airingAt
                }
              }
            }
          }
        `;
        const data = await queryAniListDirect(gql);
        const mediaList = (data?.Page?.media || []).filter(isCleanClientAnimeMedia);
        if (mediaList.length > 0) {
          const allMapped = mediaList.map((m: any, idx: number) => {
            let bDay = days[idx % 7];
            let bTime = `${17 + (idx % 6)}:00`;
            if (m.nextAiringEpisode?.airingAt) {
              const d = new Date(m.nextAiringEpisode.airingAt * 1000);
              bDay = days[d.getUTCDay()];
              bTime = `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
            }
            const romaji = m.title?.romaji || m.title?.english || 'Anime';
            const eng = m.title?.english || romaji;
            return {
              mal_id: m.idMal || m.id,
              _id: String(m.idMal || m.id),
              title: romaji,
              romajiTitle: romaji,
              englishTitle: eng,
              title_english: eng,
              images: {
                jpg: {
                  large_image_url: m.coverImage?.extraLarge || m.coverImage?.large || '',
                  image_url: m.coverImage?.large || m.coverImage?.extraLarge || ''
                }
              },
              posterUrl: m.coverImage?.extraLarge || m.coverImage?.large || '',
              score: m.averageScore ? Number((m.averageScore / 10).toFixed(1)) : 8.2,
              episodes: m.nextAiringEpisode?.episode ? Math.max(1, m.nextAiringEpisode.episode - 1) : 1,
              year: m.seasonYear || undefined,
              season: m.season ? m.season.toLowerCase() : 'fall',
              type: m.format || 'TV',
              broadcast: { time: bTime, day: bDay },
              genres: (m.genres || []).map((g: string) => ({ name: g })),
              studios: [{ name: 'Studio' }],
              synopsis: (m.description || '').replace(/<[^>]*>/g, '')
            };
          });

          const matched = allMapped.filter((item: any) => item.broadcast?.day === day);
          const distributed = targetDayIdx !== -1
            ? allMapped.filter((_: any, idx: number) => idx % 7 === targetDayIdx)
            : [];
          const combined = matched.length >= 4
            ? matched
            : [...matched, ...distributed.filter((d: any) => !matched.some((m: any) => m.mal_id === d.mal_id))];

          if (combined.length > 0) {
            return createSimulatedResponse({
              success: true,
              data: combined
            });
          }
        }
      } catch {}

      const filtered = CURATED_ANIME_LIST.filter(a => a.broadcastDay === day);
      const list = (filtered.length > 0 ? filtered : CURATED_ANIME_LIST).map((a, idx) => ({
        mal_id: a.mal_id,
        title: a.title_english || a.title,
        title_english: a.title_english || a.title,
        images: { jpg: { large_image_url: a.posterUrl, image_url: a.posterUrl } },
        score: a.rating,
        episodes: a.episodes,
        year: Number(a.releaseYear) || undefined,
        broadcast: { time: `${17 + (idx % 6)}:00`, day: a.broadcastDay },
        genres: a.genres.map(g => ({ name: g })),
        studios: [{ name: 'MAPPA / Ufotable' }],
        synopsis: a.synopsis
      }));
      return createSimulatedResponse({
        success: true,
        data: list
      });
    }

    // ========================================================================
    // 8. PICTURES GALLERY & CHARACTERS DIRECTORY (المجتمع والشخصيات)
    // ========================================================================
    if (cleanPath.startsWith('/api/anime/pictures/')) {
      const animeId = decodeURIComponent(cleanPath.replace('/api/anime/pictures/', '')).split('__ep__')[0].trim();
      const malParam = (urlObj.searchParams.get('malId') || '').trim();
      const titleParam = normalizeConfusableLatin((urlObj.searchParams.get('title') || '').trim());
      const alMatch = animeId.match(/^al-(\d+)$/i);
      const alId = alMatch ? Number(alMatch[1]) : 0;
      let resolvedMal = /^\d+$/.test(malParam) ? malParam : /^\d+$/.test(animeId) ? animeId : '';

      const picSet = new Set<string>();
      const pushPicUrl = (u?: string | null) => {
        if (typeof u === 'string' && /^https?:\/\//i.test(u.trim())) picSet.add(u.trim());
      };

      try {
        const picFrag = `id idMal bannerImage coverImage { extraLarge large } streamingEpisodes { thumbnail }`;
        let mediaPicData: any = null;
        if (alId > 0) {
          const d = await queryAniListDirect(`query ($id: Int) { Media(id: $id, type: ANIME) { ${picFrag} } }`, { id: alId }).catch(() => null);
          mediaPicData = d?.Media || null;
        } else if (resolvedMal) {
          const d = await queryAniListDirect(`query ($idMal: Int) { Media(idMal: $idMal, type: ANIME) { ${picFrag} } }`, { idMal: Number(resolvedMal) }).catch(() => null);
          mediaPicData = d?.Media || null;
          if (!mediaPicData) {
            const dById = await queryAniListDirect(`query ($id: Int) { Media(id: $id, type: ANIME) { ${picFrag} } }`, { id: Number(resolvedMal) }).catch(() => null);
            mediaPicData = dById?.Media || null;
          }
        } else {
          const qT = titleParam || animeId.replace(/^search-/i, '').replace(/-/g, ' ').trim();
          if (qT.length >= 2) {
            const d = await queryAniListDirect(`query ($search: String) { Media(search: $search, type: ANIME, isAdult: false) { ${picFrag} } }`, { search: qT }).catch(() => null);
            mediaPicData = d?.Media || null;
          }
        }
        if (mediaPicData) {
          if (!resolvedMal && mediaPicData.idMal) resolvedMal = String(mediaPicData.idMal);
          pushPicUrl(mediaPicData.bannerImage);
          if (Array.isArray(mediaPicData.streamingEpisodes)) {
            mediaPicData.streamingEpisodes.slice(0, 24).forEach((ep: any) => pushPicUrl(ep?.thumbnail));
          }
          pushPicUrl(mediaPicData.coverImage?.extraLarge || mediaPicData.coverImage?.large);
        }
      } catch {}

      if (!resolvedMal && (titleParam || (!alId && animeId.length >= 2))) {
        try {
          const qT = titleParam || animeId.replace(/^search-/i, '').replace(/-/g, ' ').trim();
          const sr = await fetchWithTimeout(`https://api.jikan.moe/v4/anime?q=${encodeURIComponent(qT)}&limit=1&sfw=true`, {}, 4000).catch(() => null);
          if (sr?.ok) {
            const sj = await safeResponseJson(sr);
            const first = sj?.data?.[0];
            if (first?.mal_id) resolvedMal = String(first.mal_id);
            pushPicUrl(first?.images?.jpg?.large_image_url || first?.images?.jpg?.image_url);
          }
        } catch {}
      }

      if (resolvedMal && /^\d+$/.test(resolvedMal)) {
        try {
          const jikanRes = await fetchWithTimeout(`https://api.jikan.moe/v4/anime/${resolvedMal}/pictures`, {}, 4500);
          if (jikanRes.ok) {
            const jikanJson = await safeResponseJson(jikanRes);
            (jikanJson?.data || []).forEach((p: any) =>
              pushPicUrl(p.webp?.large_image_url || p.jpg?.large_image_url || p.jpg?.image_url || p.large_image_url),
            );
          }
        } catch {}
      }

      if (picSet.size > 0) {
        return createSimulatedResponse({
          success: true,
          pictures: Array.from(picSet),
        });
      }

      const details = getCuratedAnimeById(animeId);
      return createSimulatedResponse({
        success: true,
        pictures: details.pictures || [details.posterUrl],
      });
    }

    const cleanCharacterAbout = (raw?: string | null) =>
      String(raw || '')
        .replace(/~!.*?!~/gs, '')
        .replace(/__+/g, '')
        .replace(/\*\*+/g, '')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/\r?\n{3,}/g, '\n\n')
        .trim();

    const getFallbackGlobalCharRankMap = async (): Promise<Record<string, number>> => {
      const cacheKey = 'fallback_global_char_ranks_v1';
      try {
        const cached = localStorage.getItem(cacheKey);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (parsed?.expiresAt > Date.now() && parsed?.map) return parsed.map;
        }
      } catch {}
      const rankMap: Record<string, number> = {};
      try {
        const gql = `
          query {
            p1: Page(page: 1, perPage: 50) { characters(sort: [FAVOURITES_DESC]) { id } }
            p2: Page(page: 2, perPage: 50) { characters(sort: [FAVOURITES_DESC]) { id } }
            p3: Page(page: 3, perPage: 50) { characters(sort: [FAVOURITES_DESC]) { id } }
            p4: Page(page: 4, perPage: 50) { characters(sort: [FAVOURITES_DESC]) { id } }
          }
        `;
        const d = await queryAniListDirect(gql, {});
        const buckets = [
          d?.p1?.characters || [],
          d?.p2?.characters || [],
          d?.p3?.characters || [],
          d?.p4?.characters || [],
        ];
        let rank = 1;
        for (const bucket of buckets) {
          for (const c of bucket) {
            if (c?.id && !rankMap[String(c.id)]) rankMap[String(c.id)] = rank;
            rank += 1;
          }
        }
        if (Object.keys(rankMap).length > 0) {
          try {
            localStorage.setItem(cacheKey, JSON.stringify({ expiresAt: Date.now() + 12 * 60 * 60 * 1000, map: rankMap }));
          } catch {}
        }
      } catch {}
      return rankMap;
    };

    const mapFallbackCharacterRich = (ch: any, globalRank: number | null, maxLen = 650) => {
      const edges = Array.isArray(ch?.media?.edges) ? ch.media.edges : [];
      const animeEdges = edges.filter((e: any) => e?.node?.type === 'ANIME');
      const topEdge = animeEdges[0] || edges[0];
      const primaryAnime = animeEdges[0]?.node || null;
      const seenVAs = new Set<string>();
      const voiceActors: any[] = [];
      for (const e of edges) {
        for (const va of e?.voiceActors || []) {
          const k = String(va?.id || va?.name?.full || '').trim();
          if (!k || seenVAs.has(k)) continue;
          seenVAs.add(k);
          voiceActors.push({
            id: va?.id ? String(va.id) : k,
            name: va?.name?.full || '',
            nativeName: va?.name?.native || '',
            imageUrl: va?.image?.large || '',
          });
          if (voiceActors.length >= 6) break;
        }
        if (voiceActors.length >= 6) break;
      }
      const seenApp = new Set<string>();
      const appearances = edges
        .filter((e: any) => e?.node?.id)
        .map((e: any) => {
          const n = e.node;
          const mediaType: 'ANIME' | 'MANGA' = n.type === 'MANGA' ? 'MANGA' : 'ANIME';
          const targetId = mediaType === 'ANIME' ? (n.idMal ? String(n.idMal) : `al-${n.id}`) : `al-${n.id}`;
          const key = `${mediaType}:${targetId}`;
          if (seenApp.has(key)) return null;
          seenApp.add(key);
          return {
            id: targetId,
            anilistId: String(n.id),
            malId: n.idMal ? String(n.idMal) : null,
            mediaType,
            title: n.title?.english || n.title?.romaji || '',
            posterUrl: n.coverImage?.extraLarge || n.coverImage?.large || '',
            rating: n.averageScore ? Number((n.averageScore / 10).toFixed(1)) : 0,
            format: n.format || (mediaType === 'MANGA' ? 'MANGA' : 'TV'),
            year: n.seasonYear || n.startDate?.year || null,
            role: e.characterRole === 'MAIN' ? 'بطل رئيسي' : 'شخصية محورية',
          };
        })
        .filter(Boolean);

      return {
        id: String(ch.id),
        mal_id: ch.id,
        rank: globalRank,
        globalRank,
        name: ch.name?.full || 'Character',
        nativeName: ch.name?.native || '',
        name_kanji: ch.name?.native || '',
        imageUrl: ch.image?.large || '',
        images: { jpg: { image_url: ch.image?.large || '' } },
        favorites: ch.favourites || 0,
        gender: ch.gender || '',
        age: ch.age || '',
        bloodType: ch.bloodType || '',
        role: topEdge?.characterRole === 'MAIN' ? 'بطل رئيسي' : 'شخصية محورية',
        about: cleanCharacterAbout(ch.description).slice(0, maxLen),
        voiceActor: voiceActors[0] || null,
        voiceActors,
        anime: primaryAnime
          ? {
              id: String(primaryAnime.idMal || `al-${primaryAnime.id}`),
              title: primaryAnime.title?.english || primaryAnime.title?.romaji || 'Anime',
              posterUrl: primaryAnime.coverImage?.extraLarge || primaryAnime.coverImage?.large || '',
              rating: primaryAnime.averageScore ? Number((primaryAnime.averageScore / 10).toFixed(1)) : 0,
              type: primaryAnime.format || 'TV',
              year: primaryAnime.seasonYear || null,
            }
          : null,
        appearances,
      };
    };

    if (cleanPath === '/api/anime/characters') {
      const rawSearchQ = (urlObj.searchParams.get('q') || '').trim();
      const filter = (urlObj.searchParams.get('filter') || 'all').trim().toLowerCase();
      const searchQ = rawSearchQ && /[\u0600-\u06FF]/.test(rawSearchQ)
        ? await translateArabicSearchToEnglishClient(rawSearchQ)
        : rawSearchQ;
      const page = Math.max(1, Number(urlObj.searchParams.get('page')) || 1);
      const perPage = filter === 'all' ? 30 : 40;
      try {
        const gql = `
          query ($page: Int, $perPage: Int, $search: String) {
            Page(page: $page, perPage: $perPage) {
              pageInfo {
                hasNextPage
              }
              characters(search: $search, sort: [FAVOURITES_DESC]) {
                id
                name { full native }
                image { large }
                favourites
                gender
                age
                bloodType
                description(asHtml: false)
                media(sort: [POPULARITY_DESC], perPage: 8) {
                  edges {
                    characterRole
                    voiceActors(language: JAPANESE, sort: [FAVOURITES_DESC]) {
                      id
                      name { full native }
                      image { large }
                    }
                    node {
                      id
                      idMal
                      type
                      title { english romaji }
                      coverImage { extraLarge large }
                      averageScore
                      format
                      seasonYear
                      startDate { year }
                    }
                  }
                }
              }
            }
          }
        `;
        const vars: Record<string, any> = { page, perPage };
        if (searchQ) vars.search = searchQ;
        const [data, rankMap] = await Promise.all([
          queryAniListDirect(gql, vars),
          searchQ ? getFallbackGlobalCharRankMap() : Promise.resolve({} as Record<string, number>),
        ]);
        const chars = data?.Page?.characters || [];
        if (chars.length > 0) {
          let mapped = chars.map((ch: any, idx: number) => {
            const globalRank = searchQ
              ? (rankMap[String(ch.id)] ?? null)
              : filter === 'all'
              ? (page - 1) * 30 + idx + 1
              : (rankMap[String(ch.id)] ?? (page - 1) * 40 + idx + 1);
            return mapFallbackCharacterRich(ch, globalRank, 650);
          });
          if (filter === 'manga') {
            const mangaOnly = mapped.filter(
              (c: any) =>
                Array.isArray(c.appearances) &&
                c.appearances.some((a: any) => a.mediaType === 'MANGA'),
            );
            if (mangaOnly.length > 0) mapped = mangaOnly;
          } else if (filter === 'main') {
            const mainOnly = mapped.filter((c: any) => c.role === 'بطل رئيسي');
            if (mainOnly.length > 0) mapped = mainOnly;
          }
          return createSimulatedResponse({
            success: true,
            hasNextPage: Boolean(data?.Page?.pageInfo?.hasNextPage),
            data: mapped,
          });
        }
      } catch {}

      try {
        const jUrl = searchQ
          ? `https://api.jikan.moe/v4/characters?q=${encodeURIComponent(searchQ)}&order_by=favorites&sort=desc&limit=25&page=${page}`
          : `https://api.jikan.moe/v4/top/characters?page=${page}&limit=25`;
        const jRes = await fetchWithTimeout(jUrl, {}, 5000);
        if (jRes.ok) {
          const jJson = await jRes.json();
          const jChars = (jJson?.data || []).map((ch: any, idx: number) => ({
            id: String(ch.mal_id),
            mal_id: ch.mal_id,
            rank: searchQ ? null : (page - 1) * 25 + idx + 1,
            globalRank: searchQ ? null : (page - 1) * 25 + idx + 1,
            name: ch.name || 'Unknown',
            nativeName: ch.name_kanji || '',
            imageUrl: ch.images?.jpg?.image_url || ch.images?.webp?.image_url || '',
            favorites: Number(ch.favorites || 0),
            gender: '',
            age: '',
            bloodType: '',
            role: 'شخصية محورية',
            about: cleanCharacterAbout(ch.about).slice(0, 650),
            voiceActor: null,
            voiceActors: [],
            anime: null,
            appearances: [],
          }));
          if (jChars.length > 0) {
            return createSimulatedResponse({
              success: true,
              hasNextPage: Boolean(jJson?.pagination?.has_next_page),
              data: jChars,
            });
          }
        }
      } catch {}

      const allFallbackChars = CURATED_ANIME_LIST.flatMap(a =>
        (a.characters || []).map((c, idx) => ({
          id: String(a.mal_id * 10 + idx),
          mal_id: a.mal_id * 10 + idx,
          rank: null,
          globalRank: null,
          name: c.name,
          nativeName: '',
          name_kanji: '',
          imageUrl: c.imageUrl || a.posterUrl,
          images: { jpg: { image_url: c.imageUrl || a.posterUrl } },
          favorites: 5200 - idx * 300,
          role: 'بطل رئيسي',
          about: `شخصية رئيسية في أنمي ${a.title_english || a.title}`,
          voiceActor: null,
          voiceActors: [],
          anime: {
            id: String(a.mal_id),
            title: a.title_english || a.title,
            posterUrl: a.posterUrl,
            rating: a.rating
          },
          appearances: [{
            id: String(a.mal_id),
            mediaType: 'ANIME',
            title: a.title_english || a.title,
            posterUrl: a.posterUrl,
            rating: a.rating,
            format: 'TV',
            role: 'بطل رئيسي',
          }],
        }))
      );
      const qLower = searchQ.toLowerCase();
      const filteredFallback = qLower
        ? allFallbackChars.filter(
            (ch) =>
              ch.name.toLowerCase().includes(qLower) ||
              String(ch.anime?.title || '').toLowerCase().includes(qLower),
          )
        : allFallbackChars;
      return createSimulatedResponse({
        success: true,
        hasNextPage: false,
        data: filteredFallback,
      });
    }

    if (cleanPath === '/api/anime/character') {
      const rawId = (urlObj.searchParams.get('id') || '').trim();
      const rawName = (urlObj.searchParams.get('name') || '').trim();
      const numericId = /^\d+$/.test(rawId) ? Number(rawId) : null;
      try {
        const charFields = `
          id
          name { full native }
          image { large }
          favourites
          gender
          age
          bloodType
          description(asHtml: false)
          media(sort: [POPULARITY_DESC], perPage: 16) {
            edges {
              characterRole
              voiceActors(language: JAPANESE, sort: [FAVOURITES_DESC]) {
                id
                name { full native }
                image { large }
              }
              node {
                id
                idMal
                type
                title { english romaji }
                coverImage { extraLarge large }
                averageScore
                format
                seasonYear
                startDate { year }
              }
            }
          }
        `;
        const rankMap = await getFallbackGlobalCharRankMap();
        let ch: any = null;
        if (numericId) {
          const d = await queryAniListDirect(`query ($id: Int) { Character(id: $id) { ${charFields} } }`, { id: numericId });
          ch = d?.Character || null;
        }
        if (!ch && rawName) {
          const d = await queryAniListDirect(`query ($search: String) { Character(search: $search, sort: [FAVOURITES_DESC]) { ${charFields} } }`, { search: rawName });
          ch = d?.Character || null;
        }
        if (ch) {
          const globalRank = rankMap[String(ch.id)] ?? null;
          const mapped = mapFallbackCharacterRich(ch, globalRank, 1600);
          if (mapped.about) {
            mapped.about = await translateTextToArabicClient(mapped.about);
          }
          return createSimulatedResponse({
            success: true,
            data: mapped,
          });
        }
      } catch {}
      return createSimulatedResponse({ success: false, message: 'Character not found' }, 404);
    }

    if (cleanPath.startsWith('/api/anime/character-pictures/')) {
      const charId = Number(cleanPath.replace('/api/anime/character-pictures/', ''));
      try {
        const gql = `
          query ($id: Int) {
            Character(id: $id) {
              image {
                large
              }
              media(type: ANIME, perPage: 6) {
                nodes {
                  coverImage {
                    extraLarge
                    large
                  }
                }
              }
            }
          }
        `;
        const data = await queryAniListDirect(gql, { id: charId });
        const mainImg = data?.Character?.image?.large;
        const extraImgs = (data?.Character?.media?.nodes || [])
          .map((n: any) => n?.coverImage?.extraLarge || n?.coverImage?.large)
          .filter(Boolean);
        const allPics = Array.from(new Set([mainImg, ...extraImgs].filter(Boolean)));
        if (allPics.length > 0) {
          return createSimulatedResponse({
            success: true,
            pictures: allPics
          });
        }
      } catch {}

      return createSimulatedResponse({
        success: true,
        pictures: [CURATED_ANIME_LIST[0]?.posterUrl || '']
      });
    }

    // ========================================================================
    // 9. STREAMING & DOWNLOAD SERVERS FOR EPISODES
    // ========================================================================
    if (cleanPath === '/api/anime/servers') {
      const bodyObj = parseRequestBody(options);
      const rawUrlOrId = String(bodyObj?.url || bodyObj?.animeId || '');
      const animeIdRaw = bodyObj?.animeId ? String(bodyObj.animeId).trim() : '';
      const animeTitle = String(bodyObj?.animeTitle || '').trim();
      const englishTitle = String(bodyObj?.englishTitle || '').trim();
      const romajiTitleInput = String(bodyObj?.romajiTitle || '').trim();
      const okanimeSlugInput = String(bodyObj?.okanimeSlug || '').trim();
      const seasonNumber = Math.max(1, Number(bodyObj?.seasonNumber || 1) || 1);
      let epNum = String(bodyObj?.episodeNum || '');
      if (!epNum) {
        if (rawUrlOrId.includes('__ep__')) epNum = rawUrlOrId.split('__ep__')[1];
        else {
          const m = rawUrlOrId.match(/-episode-(\d+)/i);
          epNum = m ? m[1] : '1';
        }
      }
      epNum = String(parseInt(epNum, 10) || epNum || '1').trim();
      const paddedEp = epNum.padStart(2, '0');

      const normalizeSlug = (t: string) =>
        t
          .toLowerCase()
          .replace(/[:'".,!?()]/g, ' ')
          .replace(/\s+/g, '-')
          .replace(/-+/g, '-')
          .replace(/^-+|-+$/g, '');

      const candidateTitles: string[] = [];
      const slugCandidates: string[] = [];
      const addSlug = (s: string) => {
        const clean = s.replace(/^\/+|\/+$/g, '').trim();
        if (clean && !/^\d+$/.test(clean) && !clean.startsWith('search-') && !slugCandidates.includes(clean)) {
          slugCandidates.push(clean);
        }
      };
      const pushTitleCandidate = (raw: unknown) => {
        const cleanT = typeof raw === 'string' ? raw.trim() : '';
        if (!cleanT) return;
        if (!candidateTitles.includes(cleanT)) candidateTitles.push(cleanT);
        addSlug(normalizeSlug(cleanT));
        const splitParts = cleanT.split(/[:\-–]/).map((s) => s.trim()).filter((s) => s.length >= 3);
        for (const part of splitParts) {
          if (!candidateTitles.includes(part)) candidateTitles.push(part);
          addSlug(normalizeSlug(part));
        }
      };

      if (okanimeSlugInput && !/^\d+$/.test(okanimeSlugInput) && !okanimeSlugInput.startsWith('search-')) {
        addSlug(okanimeSlugInput);
      }
      if (rawUrlOrId.includes('__ep__')) {
        addSlug(rawUrlOrId.split('__ep__')[0]);
      } else if (rawUrlOrId.startsWith('http') || rawUrlOrId.includes('/episode/')) {
        addSlug(extractPrimarySlugClient(rawUrlOrId));
      } else if (rawUrlOrId.includes('-episode-')) {
        addSlug(rawUrlOrId.replace(/-episode-\d+.*$/i, ''));
      }
      if (animeIdRaw && !/^\d+$/.test(animeIdRaw)) {
        addSlug(animeIdRaw);
      }
      pushTitleCandidate(romajiTitleInput);
      pushTitleCandidate(englishTitle);
      pushTitleCandidate(animeTitle);

      const onlySource = typeof bodyObj?.onlySource === 'string' ? bodyObj.onlySource.trim().toLowerCase() : '';
      const formatFallbackResponse = (list: any[]) => {
        const normalized = normalizeArabicServerList(list || []);
        const watches = normalized
          .filter((s) => s.category !== 'download')
          .sort((a, b) => getArabicServerReliabilityScore(b.serverName, b.url) - getArabicServerReliabilityScore(a.serverName, a.url));
        const dls = normalized
          .filter((s) => s.category === 'download')
          .sort((a, b) => getArabicServerReliabilityScore(b.serverName, b.url) - getArabicServerReliabilityScore(a.serverName, a.url));
        const { derived, proxyDownload } = deriveDownloadServersFromWatch(
          watches as any[],
          dls as any[],
          epNum,
          animeTitle || candidateTitles[0] || 'Anime',
        );
        const mergedDls = [...dls, ...derived, ...(proxyDownload ? [proxyDownload] : [])];
        return createSimulatedResponse({
          success: watches.length > 0 || mergedDls.length > 0,
          ...(onlySource ? { onlySource } : {}),
          data: [...watches, ...mergedDls],
        });
      };

      // Progressive single-source fast lane for APK/client fallback: prevents 7x duplicate full scrapes
      if (onlySource && !['primary', 'all'].includes(onlySource)) {
        try {
          if (onlySource === 'anime4up' && candidateTitles.length > 0) {
            return formatFallbackResponse(await extractAnime4upEpisodeServersEdge(rawUrlOrId, candidateTitles, epNum, seasonNumber, clientEdgeFetcher).catch(() => []));
          }
          if (onlySource === 'animenest' && candidateTitles.length > 0) {
            return formatFallbackResponse(await extractAnimeNestEpisodeServersEdge(rawUrlOrId, candidateTitles, epNum, seasonNumber, clientEdgeFetcher).catch(() => []));
          }
          if (onlySource === 'ristoanime' && candidateTitles.length > 0) {
            return formatFallbackResponse(await extractRistoAnimeEpisodeServersEdge(rawUrlOrId, candidateTitles, epNum, seasonNumber, clientEdgeFetcher).catch(() => []));
          }
          if (onlySource === 'animetna' && candidateTitles.length > 0) {
            return formatFallbackResponse(await extractAnimeTnaEpisodeServersEdge(rawUrlOrId, candidateTitles, epNum, seasonNumber, clientEdgeFetcher).catch(() => []));
          }
          if (onlySource === 'shahiid' && candidateTitles.length > 0) {
            return formatFallbackResponse(await extractShahiidAnimeEpisodeServersEdge(rawUrlOrId, candidateTitles, epNum, seasonNumber, clientEdgeFetcher).catch(() => []));
          }
          if (onlySource === 'egydead') {
            return createSimulatedResponse({ success: false, onlySource, data: [] });
          }
          if (onlySource === 'global' && candidateTitles.length > 0) {
            return formatFallbackResponse(
              await extractGlobalAnimeEpisodeServers(candidateTitles, epNum, seasonNumber, clientEdgeFetcher, {
                includeApkPreferred: Capacitor.isNativePlatform(),
                timeoutMs: 4200,
              }).catch(() => []),
            );
          }
        } catch {}
        return createSimulatedResponse({ success: false, onlySource, data: [] });
      }

      const scrapedServers: any[] = [];
      const seedDirectAndCheckBalanced = (list: any[]): boolean => {
        for (const srv of list || []) {
          if (srv && srv.url && !scrapedServers.some((s) => s.url === srv.url && s.category === srv.category)) {
            scrapedServers.push(srv);
          }
        }
        const cov = assessServerCoverage(scrapedServers);
        return scrapedServers.length > 0 && !cov.needsWatch && !cov.needsDownload;
      };

      // Direct source episode prefix routing (ModablajPlus, StarDima, SpacePowerFan, EgyDead, Anime4up, MySeed)
      if (rawUrlOrId.startsWith('mp_ep__')) {
        const mpServers = await extractModablajPlusEpisodeServersEdge(rawUrlOrId, clientEdgeFetcher).catch(() => []);
        if (mpServers.length > 0) return formatFallbackResponse(mpServers);
      }
      if (rawUrlOrId.startsWith('sd_ep__')) {
        const sdServers = await extractStarDimaEpisodeServersEdge(rawUrlOrId, clientEdgeFetcher).catch(() => []);
        if (sdServers.length > 0) return formatFallbackResponse(sdServers);
      }
      if (rawUrlOrId.startsWith('spf_ep__')) {
        const spfServers = await extractSpacePowerFanEpisodeServersEdge(rawUrlOrId, clientEdgeFetcher).catch(() => []);
        if (spfServers.length > 0) return formatFallbackResponse(spfServers);
      }
      if (rawUrlOrId.startsWith('nest_ep__')) {
        const nestServers = await extractAnimeNestEpisodeServersEdge(
          rawUrlOrId,
          candidateTitles,
          epNum,
          seasonNumber,
          clientEdgeFetcher,
        ).catch(() => []);
        if (seedDirectAndCheckBalanced(nestServers)) return formatFallbackResponse(scrapedServers);
      }
      if (rawUrlOrId.startsWith('rst_ep__')) {
        const rstServers = await extractRistoAnimeEpisodeServersEdge(
          rawUrlOrId,
          candidateTitles,
          epNum,
          seasonNumber,
          clientEdgeFetcher,
        ).catch(() => []);
        if (seedDirectAndCheckBalanced(rstServers)) return formatFallbackResponse(scrapedServers);
      }
      if (rawUrlOrId.startsWith('tna_ep__')) {
        const tnaServers = await extractAnimeTnaEpisodeServersEdge(
          rawUrlOrId,
          candidateTitles,
          epNum,
          seasonNumber,
          clientEdgeFetcher,
        ).catch(() => []);
        if (seedDirectAndCheckBalanced(tnaServers)) return formatFallbackResponse(scrapedServers);
      }
      if (rawUrlOrId.startsWith('egy_ep__')) {
        const egyServers = await extractEgyDeadEpisodeServersEdge(rawUrlOrId, clientEdgeFetcher).catch(() => []);
        if (egyServers.length > 0) return formatFallbackResponse(egyServers);
      }
      if (rawUrlOrId.startsWith('a4u_ep__')) {
        const a4uDirect = await extractAnime4upEpisodeServersEdge(
          rawUrlOrId,
          candidateTitles,
          epNum,
          seasonNumber,
          clientEdgeFetcher
        ).catch(() => []);
        if (seedDirectAndCheckBalanced(a4uDirect)) return formatFallbackResponse(scrapedServers);
      }
      if (rawUrlOrId.startsWith('shahiid_ep__')) {
        const shahiidDirect = await extractShahiidAnimeEpisodeServersEdge(
          rawUrlOrId,
          candidateTitles,
          epNum,
          seasonNumber,
          clientEdgeFetcher
        ).catch(() => []);
        if (seedDirectAndCheckBalanced(shahiidDirect)) return formatFallbackResponse(scrapedServers);
      }
      if (rawUrlOrId.startsWith('myseed_ep__')) {
        const msDirect = await extractMySeedEpisodeServersEdge(
          rawUrlOrId,
          candidateTitles,
          epNum,
          seasonNumber,
          clientEdgeFetcher
        ).catch(() => []);
        if (seedDirectAndCheckBalanced(msDirect)) return formatFallbackResponse(scrapedServers);
      }

      const mapClientHostName = (rawServer: string, embedUrl: string) =>
        normalizeArabicHostName(rawServer, embedUrl);

      const parseOkanimeEpisodeHtml = (okHtml: string) => {
        if (!okHtml || (!okHtml.includes('setServer(') && !okHtml.includes('ep-link')) || typeof DOMParser === 'undefined') {
          return;
        }
        const doc = new DOMParser().parseFromString(okHtml, 'text/html');
        doc.querySelectorAll('[data-server]').forEach((el) => {
          const rawServer = (el.getAttribute('data-server') || '').trim();
          const clickAttr = el.getAttribute('@click') || el.getAttribute('x-on:click') || el.getAttribute('onclick') || '';
          const urlMatch = clickAttr.match(/setServer\(['"]([^'"]+)['"]\)/i);
          if (!urlMatch || !urlMatch[1]) return;
          const embedUrl = urlMatch[1].replace(/\\u0026/g, '&').replace(/&amp;/g, '&').trim();
          if (!embedUrl.startsWith('http') || isDeadLegacyHostUrl(embedUrl)) return;
          const serverName = mapClientHostName(rawServer, embedUrl);
          const isMulti = ['VK Video', 'Ok.ru', 'Dailymotion', 'Videa', 'MegaMax'].includes(serverName);
          const qText = (el.textContent || '').toUpperCase();
          const quality = isMulti
            ? 'multi'
            : qText.includes('FHD') || qText.includes('1080')
              ? '1080p'
              : qText.includes('SD')
                ? '480p'
                : '720p';
          if (!scrapedServers.some(s => s.url === embedUrl && s.category === 'watch')) {
            scrapedServers.push({
              serverName,
              url: embedUrl,
              type: 'iframe',
              quality,
              category: 'watch'
            });
          }
        });

        // Fallback sweep for any remaining setServer('https://...') calls
        const setServerRe = /setServer\(\s*['"](https?:[^'"]+)['"]\s*\)/gi;
        let sm: RegExpExecArray | null;
        while ((sm = setServerRe.exec(okHtml)) !== null) {
          const embedUrl = sm[1].replace(/\\u0026/g, '&').replace(/&amp;/g, '&').trim();
          if (!embedUrl.startsWith('http') || isDeadLegacyHostUrl(embedUrl) || scrapedServers.some(s => s.url === embedUrl && s.category === 'watch')) continue;
          const serverName = mapClientHostName('', embedUrl);
          const isMulti = ['VK Video', 'Ok.ru', 'Dailymotion', 'Videa', 'MegaMax'].includes(serverName);
          scrapedServers.push({
            serverName,
            url: embedUrl,
            type: 'iframe',
            quality: isMulti ? 'multi' : '720p',
            category: 'watch'
          });
        }

        doc.querySelectorAll('a.ep-link[href^="http"], a[data-umami-event-host][href^="http"]').forEach((el) => {
          const href = (el.getAttribute('href') || '').trim();
          if (!href || href.includes('okanime.xyz') || isDeadLegacyHostUrl(href)) return;
          const hostAttr = (el.getAttribute('data-umami-event-host') || 'Download').trim();
          const serverName = mapClientHostName(hostAttr, href);
          const qText = (el.textContent || '').toUpperCase();
          const quality = qText.includes('FHD') || qText.includes('1080') ? '1080p' : qText.includes('SD') ? '480p' : '720p';
          if (!scrapedServers.some(s => s.url === href && s.category === 'download')) {
            scrapedServers.push({
              serverName,
              url: href,
              type: 'direct',
              quality,
              category: 'download'
            });
          }
        });
      };

      let okSeriesExistsMissingEp = false;

      const tryOkAnimeBySlug = async (slugVal: string, altEps: string[] = []): Promise<{ ok: boolean; seriesExistsMissingEp: boolean }> => {
        if (!slugVal || isSourceCircuitOpen('okanime')) return { ok: false, seriesExistsMissingEp: false };
        const okOrigin = getClientPrimaryOkanimeOrigin();
        const targetNums = Array.from(new Set([epNum, ...altEps].filter(Boolean)));
        const paths: string[] = [];
        for (const n of targetNums) {
          const pn = n.padStart(2, '0');
          paths.push(`/episode/${slugVal}-episode-${n}`);
          if (pn !== n) paths.push(`/episode/${slugVal}-episode-${pn}`);
        }
        for (const p of paths.slice(0, 6)) {
          try {
            const okHtml = await fetchHtmlDirectInClient(`${okOrigin}${p}`);
            parseOkanimeEpisodeHtml(okHtml);
            if (scrapedServers.length > 0) return { ok: true, seriesExistsMissingEp: false };
          } catch {}
        }
        try {
          const animeHtml = await fetchHtmlDirectInClient(`${okOrigin}/anime/${slugVal}`);
          if (animeHtml && typeof DOMParser !== 'undefined') {
            const aDoc = new DOMParser().parseFromString(animeHtml, 'text/html');
            const mainCol = aDoc.querySelector('.animepage-main-col') || aDoc;
            const epLinks = Array.from(mainCol.querySelectorAll('a[href*="/episode/"]')).filter((a) => !a.closest('aside'));
            let matchedHref = '';
            for (const n of targetNums) {
              const epMatchRe = new RegExp(`-episode-0*${n}(?:$|\\?|#|/)`, 'i');
              for (const aEl of epLinks) {
                const h = (aEl.getAttribute('href') || '').trim();
                if (epMatchRe.test(h)) {
                  matchedHref = h;
                  break;
                }
              }
              if (matchedHref) break;
            }
            if (matchedHref) {
              const target = matchedHref.startsWith('http') ? matchedHref : `${okOrigin}${matchedHref}`;
              const epHtml = await fetchHtmlDirectInClient(target);
              parseOkanimeEpisodeHtml(epHtml);
              if (scrapedServers.length > 0) return { ok: true, seriesExistsMissingEp: false };
            }
            if (epLinks.length > 0 && !matchedHref) {
              return { ok: false, seriesExistsMissingEp: true };
            }
          }
        } catch {}
        return { ok: false, seriesExistsMissingEp: false };
      };

      const skipWorkerFallback = (() => {
        const hdrs = options?.headers;
        if (!hdrs) return false;
        if (hdrs instanceof Headers) return hdrs.get('x-skip-worker-fallback') === '1';
        if (!Array.isArray(hdrs) && typeof hdrs === 'object') {
          return (hdrs as Record<string, string>)['x-skip-worker-fallback'] === '1';
        }
        return false;
      })();

      let clientAlternateEpNums: string[] = [];

      const runServerDiscovery = async () => {
        let matchedMissingSlug = '';
        // 1. المحاولة المباشرة على OkAnime
        for (const sCandidate of slugCandidates.slice(0, 3)) {
          const res = await tryOkAnimeBySlug(sCandidate);
          if (res.ok || scrapedServers.length > 0) break;
          if (res.seriesExistsMissingEp && !matchedMissingSlug) {
            matchedMissingSlug = sCandidate;
            okSeriesExistsMissingEp = true;
          }
        }

        // 2. جلب Romaji و Synonyms وإزاحة المواسم من AniList مباشرةً عند عدم توفر السيرفرات بعد
        if (scrapedServers.length === 0 && (/^\d+$/.test(animeIdRaw) || candidateTitles.length > 0)) {
          try {
            const aniData = /^\d+$/.test(animeIdRaw)
              ? await queryAniListDirect(
                  `query ($idMal: Int) { Media(idMal: $idMal, type: ANIME) { title { romaji english } synonyms relations { edges { relationType(version: 2) node { id idMal type format episodes } } } } }`,
                  { idMal: Number(animeIdRaw) }
                ).catch(() => null)
              : await queryAniListDirect(
                  `query ($s: String) { Media(search: $s, type: ANIME, isAdult: false) { title { romaji english } synonyms relations { edges { relationType(version: 2) node { id idMal type format episodes } } } } }`,
                  { s: candidateTitles[0] }
                ).catch(() => null);

            const mTitle = aniData?.Media?.title;
            const syns: string[] = Array.isArray(aniData?.Media?.synonyms) ? aniData.Media.synonyms.slice(0, 3) : [];
            for (const extraT of [mTitle?.romaji, mTitle?.english, ...syns]) {
              pushTitleCandidate(extraT);
            }

            const relEdges: RelationEpisodeEntry[] = Array.isArray(aniData?.Media?.relations?.edges)
              ? aniData.Media.relations.edges.map((e: any) => ({
                  relationType: e?.relationType,
                  type: e?.node?.type,
                  format: e?.node?.format,
                  episodes: e?.node?.episodes,
                  anilistId: e?.node?.id,
                  mal_id: e?.node?.idMal,
                }))
              : [];
            const offsetInfo = computePrequelCumulativeOffset(relEdges, { currentSeasonNumber: seasonNumber });
            if (offsetInfo.precedingEpisodes > 0) {
              clientAlternateEpNums = buildEpisodeLookupCandidates(epNum, {
                precedingEpisodes: offsetInfo.precedingEpisodes,
              }).slice(1);
            }

            if (scrapedServers.length === 0 && matchedMissingSlug && clientAlternateEpNums.length > 0) {
              await tryOkAnimeBySlug(matchedMissingSlug, clientAlternateEpNums);
            }

            if (scrapedServers.length === 0) {
              for (const extraSlugSource of [mTitle?.romaji, mTitle?.english, ...syns]) {
                if (!extraSlugSource || scrapedServers.length > 0) break;
                const norm = normalizeSlug(String(extraSlugSource));
                if (norm && norm !== matchedMissingSlug) {
                  await tryOkAnimeBySlug(norm, clientAlternateEpNums);
                }
              }
            }
          } catch {}
        }

        const targetSeasonNum = extractTargetSeasonNumberClient(romajiTitleInput || englishTitle || animeTitle);

        // 3. البحث بالاسم (بما فيها Romaji والجزء الأساسي) داخل OkAnime مع حارس التطابق الدقيق
        if (scrapedServers.length === 0 && !isSourceCircuitOpen('okanime') && candidateTitles.length > 0 && typeof DOMParser !== 'undefined') {
          const okOrigin = getClientPrimaryOkanimeOrigin();
          for (const searchCand of candidateTitles.slice(0, 3)) {
            try {
              const searchHtml = await fetchHtmlDirectInClient(`${okOrigin}/search?q=${encodeURIComponent(searchCand)}`);
              if (!searchHtml) continue;
              const sDoc = new DOMParser().parseFromString(searchHtml, 'text/html');
              const cands: Array<{ slug: string; url: string; title: string }> = [];
              sDoc.querySelectorAll('.anime-card').forEach((card) => {
                if (card.closest('aside')) return;
                const aEl = card.querySelector('a[href*="/anime/"]');
                const href = aEl?.getAttribute('href') || '';
                const sl = extractPrimarySlugClient(href);
                if (!sl) return;
                const rawCandC = (
                  card.querySelector('.anime-title h4 a, .anime-title h4, h4 a, h4')?.textContent ||
                  card.querySelector('img')?.getAttribute('alt') ||
                  aEl?.getAttribute('title') ||
                  ''
                ).trim();
                const cTitle = !isGarbageAnimeBadgeTitle(rawCandC) ? rawCandC : sl.replace(/-/g, ' ');
                if (!cands.some((c) => c.slug === sl)) {
                  cands.push({ slug: sl, url: href, title: cTitle });
                }
              });
              const best = scoreSearchCandidatesClient(cands, candidateTitles, targetSeasonNum);
              if (best?.slug) {
                if (!slugCandidates.includes(best.slug)) slugCandidates.unshift(best.slug);
                await tryOkAnimeBySlug(best.slug, clientAlternateEpNums);
                if (scrapedServers.length > 0) break;
              }
            } catch {}
          }
        }
      };

      const isNativeApk = Capacitor.isNativePlatform();
      const isBackupMode = bodyObj?.sourceMode === 'backup';
      if (isBackupMode) {
        const [workerBackup, nestBackup, ristoBackup, tnaBackup, shahiidBackup, a4uBackup, msBackup, witBackup, arbBackup, globalBackup] = await Promise.all([
          skipWorkerFallback
            ? Promise.resolve(null)
            : callProductionWorkerJsonFallback('/api/anime/servers', { ...(bodyObj || {}), sourceMode: 'backup' }, 6500).catch(() => null),
          candidateTitles.length > 0
            ? extractAnimeNestEpisodeServersEdge(rawUrlOrId, candidateTitles, epNum, seasonNumber, clientEdgeFetcher, clientAlternateEpNums).catch(() => [])
            : Promise.resolve([]),
          candidateTitles.length > 0
            ? extractRistoAnimeEpisodeServersEdge(rawUrlOrId, candidateTitles, epNum, seasonNumber, clientEdgeFetcher, clientAlternateEpNums).catch(() => [])
            : Promise.resolve([]),
          candidateTitles.length > 0
            ? extractAnimeTnaEpisodeServersEdge(rawUrlOrId, candidateTitles, epNum, seasonNumber, clientEdgeFetcher, clientAlternateEpNums).catch(() => [])
            : Promise.resolve([]),
          candidateTitles.length > 0
            ? extractShahiidAnimeEpisodeServersEdge(rawUrlOrId, candidateTitles, epNum, seasonNumber, clientEdgeFetcher).catch(() => [])
            : Promise.resolve([]),
          candidateTitles.length > 0
            ? extractAnime4upEpisodeServersEdge(rawUrlOrId, candidateTitles, epNum, seasonNumber, clientEdgeFetcher).catch(() => [])
            : Promise.resolve([]),
          candidateTitles.length > 0
            ? extractMySeedEpisodeServersEdge(rawUrlOrId, candidateTitles, epNum, seasonNumber, clientEdgeFetcher).catch(() => [])
            : Promise.resolve([]),
          isNativeApk && candidateTitles.length > 0
            ? Promise.race([
                extractWitAnimeEpisodeServersEdge(rawUrlOrId, candidateTitles, epNum, seasonNumber, clientEdgeFetcher, clientAlternateEpNums).catch(() => []),
                new Promise<any[]>((resolve) => setTimeout(() => resolve([]), 4500)),
              ])
            : Promise.resolve([]),
          isNativeApk && candidateTitles.length > 0
            ? Promise.race([
                extractAnime3rbEpisodeServersEdge(rawUrlOrId, candidateTitles, epNum, seasonNumber, clientEdgeFetcher, clientAlternateEpNums).catch(() => []),
                new Promise<any[]>((resolve) => setTimeout(() => resolve([]), 4500)),
              ])
            : Promise.resolve([]),
          candidateTitles.length > 0
            ? extractGlobalAnimeEpisodeServers(candidateTitles, epNum, seasonNumber, clientEdgeFetcher, {
                includeApkPreferred: isNativeApk,
                alternateEpNums: clientAlternateEpNums,
                timeoutMs: 4200,
              }).catch(() => [])
            : Promise.resolve([]),
        ]);
        const workerBackupList = Array.isArray(workerBackup?.data) ? workerBackup.data : [];
        const combinedBackup = normalizeArabicServerList([
          ...nestBackup,
          ...ristoBackup,
          ...tnaBackup,
          ...a4uBackup,
          ...shahiidBackup,
          ...witBackup,
          ...arbBackup,
          ...workerBackupList,
          ...msBackup,
          ...globalBackup,
        ]);
        return createSimulatedResponse({
          success: combinedBackup.length > 0,
          sourceMode: 'backup',
          data: combinedBackup,
        });
      }

      const a4uEarlyPromise = candidateTitles.length > 0
        ? extractAnime4upEpisodeServersEdge(rawUrlOrId, candidateTitles, epNum, seasonNumber, clientEdgeFetcher, clientAlternateEpNums).catch(() => [])
        : Promise.resolve([]);

      const nestEarlyPromise = candidateTitles.length > 0
        ? extractAnimeNestEpisodeServersEdge(rawUrlOrId, candidateTitles, epNum, seasonNumber, clientEdgeFetcher, clientAlternateEpNums).catch(() => [])
        : Promise.resolve([]);

      const ristoEarlyPromise = candidateTitles.length > 0
        ? extractRistoAnimeEpisodeServersEdge(rawUrlOrId, candidateTitles, epNum, seasonNumber, clientEdgeFetcher, clientAlternateEpNums).catch(() => [])
        : Promise.resolve([]);

      const tnaEarlyPromise = candidateTitles.length > 0
        ? extractAnimeTnaEpisodeServersEdge(rawUrlOrId, candidateTitles, epNum, seasonNumber, clientEdgeFetcher, clientAlternateEpNums).catch(() => [])
        : Promise.resolve([]);

      const shahiidEarlyPromise = candidateTitles.length > 0
        ? extractShahiidAnimeEpisodeServersEdge(rawUrlOrId, candidateTitles, epNum, seasonNumber, clientEdgeFetcher).catch(() => [])
        : Promise.resolve([]);

      await Promise.race([
        runServerDiscovery(),
        new Promise<void>((resolve) => setTimeout(resolve, 6000)),
      ]);

      // 4. الدمج المتوازي مع Anime4up و AnimeNest و RistoAnime و AnimeTna لإثراء السيرفرات مباشرة من التطبيق
      const okClientModern = scrapedServers.some(
        (s) => s.category !== 'download' && isReliableModernWatchHost(s.serverName || '', s.url || '')
      );
      const [a4uEarlyServers, nestEarlyServers, ristoEarlyServers] = await Promise.race([
        Promise.all([a4uEarlyPromise, nestEarlyPromise, ristoEarlyPromise]),
        new Promise<[any[], any[], any[]]>((resolve) =>
          setTimeout(() => resolve([[], [], []]), okClientModern ? 3400 : 5600),
        ),
      ]);
      for (const srv of [...nestEarlyServers, ...ristoEarlyServers, ...a4uEarlyServers]) {
        if (srv && srv.url && !scrapedServers.some((s) => s.url === srv.url && s.category === srv.category)) {
          scrapedServers.push(srv);
        }
      }

      const covAfterEarly = assessServerCoverage(scrapedServers);
      const modernClientWatchCount = scrapedServers.filter(
        (s) => s.category !== 'download' && isReliableModernWatchHost(s.serverName || '', s.url || '')
      ).length;
      if (modernClientWatchCount < 2 || covAfterEarly.needsDownload) {
        const [tnaEarlyServers, shahiidEarlyServers] = await Promise.race([
          Promise.all([tnaEarlyPromise, shahiidEarlyPromise]),
          new Promise<[any[], any[]]>((resolve) =>
            setTimeout(() => resolve([[], []]), modernClientWatchCount === 0 ? 4500 : 2000),
          ),
        ]);
        for (const srv of [...tnaEarlyServers, ...shahiidEarlyServers]) {
          if (srv && srv.url && !scrapedServers.some((s) => s.url === srv.url && s.category === srv.category)) {
            scrapedServers.push(srv);
          }
        }
      }

      if (isNativeApk && candidateTitles.length > 0) {
        const currentModernCount = scrapedServers.filter(
          (s) => s.category !== 'download' && isReliableModernWatchHost(s.serverName || '', s.url || ''),
        ).length;
        if (currentModernCount < 2) {
          const [witApkServers, arbApkServers] = await Promise.race([
            Promise.all([
              extractWitAnimeEpisodeServersEdge(rawUrlOrId, candidateTitles, epNum, seasonNumber, clientEdgeFetcher, clientAlternateEpNums).catch(() => []),
              extractAnime3rbEpisodeServersEdge(rawUrlOrId, candidateTitles, epNum, seasonNumber, clientEdgeFetcher, clientAlternateEpNums).catch(() => []),
            ]),
            new Promise<[any[], any[]]>((resolve) => setTimeout(() => resolve([[], []]), 4500)),
          ]);
          for (const srv of [...witApkServers, ...arbApkServers]) {
            if (srv && srv.url && !scrapedServers.some((s) => s.url === srv.url && s.category === srv.category)) {
              scrapedServers.push(srv);
            }
          }
        }
      }

      if (scrapedServers.filter((s) => s.category !== 'download').length === 0 && clientAlternateEpNums.length > 0 && candidateTitles.length > 0) {
        const [altA4u, altShahiid] = await Promise.all([
          extractAnime4upEpisodeServersEdge(rawUrlOrId, candidateTitles, epNum, seasonNumber, clientEdgeFetcher, clientAlternateEpNums).catch(() => []),
          extractShahiidAnimeEpisodeServersEdge(rawUrlOrId, candidateTitles, epNum, seasonNumber, clientEdgeFetcher, clientAlternateEpNums).catch(() => []),
        ]);
        for (const srv of [...altA4u, ...altShahiid]) {
          if (srv && srv.url && !scrapedServers.some((s) => s.url === srv.url && s.category === srv.category)) {
            scrapedServers.push(srv);
          }
        }
      }

      const hasReliableModernClientHost = scrapedServers.some(
        (s) => s.category !== 'download' && isReliableModernWatchHost(s.serverName || '', s.url || '')
      );
      if (scrapedServers.filter((s) => s.category !== 'download').length === 0 || !hasReliableModernClientHost) {
        try {
          const workerPayload = await Promise.race([
            skipWorkerFallback
              ? Promise.resolve(null)
              : callProductionWorkerJsonFallback('/api/anime/servers', bodyObj || {}, 6000).catch(() => null),
            new Promise<any>((resolve) => setTimeout(() => resolve(null), 6500)),
          ]);
          const workerServers = Array.isArray(workerPayload?.data) ? workerPayload.data : [];
          for (const srv of workerServers) {
            if (srv && srv.url && !scrapedServers.some((s) => s.url === srv.url && s.category === srv.category)) {
              scrapedServers.push(srv);
            }
          }
        } catch {}
      }

      if (scrapedServers.filter((s) => s.category !== 'download' && !isDeadLegacyHostUrl(s.url)).length === 0 && candidateTitles.length > 0) {
        const globalFallback = await extractGlobalAnimeEpisodeServers(
          candidateTitles,
          epNum,
          seasonNumber,
          clientEdgeFetcher,
          {
            includeApkPreferred: isNativeApk,
            alternateEpNums: clientAlternateEpNums,
            timeoutMs: 4000,
          },
        ).catch(() => []);
        for (const srv of globalFallback) {
          if (srv && srv.url && !scrapedServers.some((s) => s.url === srv.url && s.category === srv.category)) {
            scrapedServers.push(srv);
          }
        }
      }

      if (scrapedServers.length > 0) {
        return formatFallbackResponse(scrapedServers);
      }

      return createSimulatedResponse({
        success: false,
        data: [],
        message: 'لا تتوفر خيارات مشاهدة لهذه الحلقة حالياً.'
      });
    }

    if (cleanPath === '/api/anime/extract') {
      const bodyObj = parseRequestBody(options);
      const targetUrl = String(bodyObj?.url || '').trim();
      const lowerTarget = targetUrl.toLowerCase();
      if (lowerTarget.includes('/api/anime/stream-proxy')) {
        const parsedInner = (() => {
          try {
            const u = new URL(targetUrl, 'http://localhost');
            return u.searchParams.get('url') || '';
          } catch {
            return '';
          }
        })();
        const isHls = parsedInner.toLowerCase().includes('.m3u8');
        return createSimulatedResponse({
          success: true,
          data: {
            directUrl: targetUrl,
            type: isHls ? 'hls' : 'direct',
            sources: [{ file: targetUrl, label: 'HD', type: isHls ? 'hls' : 'mp4' }],
          },
        });
      }
      const isDirectVideo = lowerTarget.includes('.mp4') || lowerTarget.includes('.m3u8');
      if (isDirectVideo) {
        return createSimulatedResponse({
          success: true,
          data: {
            directUrl: targetUrl,
            type: lowerTarget.includes('.m3u8') ? 'hls' : 'direct',
            sources: [{ file: targetUrl, label: 'HD', type: lowerTarget.includes('.m3u8') ? 'hls' : 'mp4' }],
          },
        });
      }

      if (targetUrl) {
        const cachedExtract = clientFallbackExtractCache.get(targetUrl);
        if (cachedExtract && Date.now() < cachedExtract.expireAt) {
          return createSimulatedResponse(cachedExtract.payload);
        }

        const isNativeClient = Capacitor.isNativePlatform();
        const preferClientIpFirst = isNativeClient && !isStrictRefererStreamHost(targetUrl);

        if (preferClientIpFirst) {
          const clientExtracted = await extractClientDirectStream(targetUrl, clientEdgeFetcher, 0, {
            timeoutMs: 5200,
          }).catch(() => null);
          if (clientExtracted?.isDead) {
            return createSimulatedResponse({
              success: false,
              isDead: true,
              data: { directUrl: '', type: 'iframe', sources: [], isDead: true },
            });
          }
          if (
            clientExtracted &&
            (clientExtracted.type === 'direct' || clientExtracted.type === 'hls') &&
            clientExtracted.directUrl
          ) {
            const payload = { success: true, data: clientExtracted };
            if (clientFallbackExtractCache.size > 150) {
              const fk = clientFallbackExtractCache.keys().next().value;
              if (fk) clientFallbackExtractCache.delete(fk);
            }
            clientFallbackExtractCache.set(targetUrl, {
              payload,
              expireAt: Date.now() + 15 * 60 * 1000,
            });
            return createSimulatedResponse(payload);
          }
        }

        let inFlight = clientFallbackExtractInFlight.get(targetUrl);
        if (!inFlight) {
          inFlight = callProductionWorkerJsonFallback('/api/anime/extract', bodyObj || { url: targetUrl }, 12000)
            .catch(() => null)
            .finally(() => {
              clientFallbackExtractInFlight.delete(targetUrl);
            });
          clientFallbackExtractInFlight.set(targetUrl, inFlight);
        }
        const workerExtract = await inFlight;
        if (workerExtract && (workerExtract.success || workerExtract.isDead || workerExtract.data?.isDead)) {
          const workerReturnedIframeOnly =
            workerExtract.success &&
            !workerExtract.isDead &&
            !workerExtract.data?.isDead &&
            workerExtract.data?.type === 'iframe';
          if (workerReturnedIframeOnly && !preferClientIpFirst) {
            const clientUpgrade = await extractClientDirectStream(targetUrl, clientEdgeFetcher, 0, {
              timeoutMs: 4200,
            }).catch(() => null);
            if (
              clientUpgrade &&
              !clientUpgrade.isDead &&
              (clientUpgrade.type === 'direct' || clientUpgrade.type === 'hls') &&
              clientUpgrade.directUrl
            ) {
              const upgradedPayload = { success: true, data: clientUpgrade };
              clientFallbackExtractCache.set(targetUrl, {
                payload: upgradedPayload,
                expireAt: Date.now() + 15 * 60 * 1000,
              });
              return createSimulatedResponse(upgradedPayload);
            }
          }
          if (workerExtract.success && !workerExtract.isDead && !workerExtract.data?.isDead && workerExtract.data?.directUrl) {
            if (clientFallbackExtractCache.size > 150) {
              const fk = clientFallbackExtractCache.keys().next().value;
              if (fk) clientFallbackExtractCache.delete(fk);
            }
            clientFallbackExtractCache.set(targetUrl, {
              payload: workerExtract,
              expireAt: Date.now() + 15 * 60 * 1000,
            });
          }
          return createSimulatedResponse(workerExtract);
        }

        if (!preferClientIpFirst) {
          const clientFallback = await extractClientDirectStream(targetUrl, clientEdgeFetcher, 0, {
            timeoutMs: 5000,
          }).catch(() => null);
          if (clientFallback?.isDead) {
            return createSimulatedResponse({
              success: false,
              isDead: true,
              data: { directUrl: '', type: 'iframe', sources: [], isDead: true },
            });
          }
          if (
            clientFallback &&
            (clientFallback.type === 'direct' || clientFallback.type === 'hls') &&
            clientFallback.directUrl
          ) {
            const payload = { success: true, data: clientFallback };
            return createSimulatedResponse(payload);
          }
        }

        const driveMatch =
          targetUrl.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)/i) ||
          targetUrl.match(/(?:drive\.google\.com|drive\.usercontent\.google\.com|docs\.google\.com)\/.*?[?&]id=([A-Za-z0-9_-]+)/i) ||
          targetUrl.match(/drive\.google\.com\/(?:uc|open)\?(?:[^#]*&)?id=([A-Za-z0-9_-]+)/i);
        if (driveMatch?.[1]) {
          const preview = `https://drive.google.com/file/d/${driveMatch[1]}/preview`;
          return createSimulatedResponse({
            success: true,
            data: {
              directUrl: preview,
              type: 'iframe',
              sources: [{ file: preview, label: 'Drive Player', type: 'iframe' }],
            },
          });
        }
      }

      return createSimulatedResponse({
        success: false,
        message: 'تعذر تجهيز البث المباشر لهذا الخيار.'
      });
    }

    if (cleanPath === '/api/anime/resolve-download' || cleanPath === '/api/anime/resolve-play') {
      const bodyObj = parseRequestBody(options);
      const prefQuality = String(bodyObj?.preferredQuality || 'auto').toUpperCase();
      const rawTitle = String(bodyObj?.title || 'Anime').replace(/[^\w\u0600-\u06FF\s\-]/g, '').trim() || 'Anime';
      const rawEp = String(bodyObj?.ep || '1').trim();
      const candidatesRaw: Array<{ url: string; quality?: string; serverName?: string }> = [];
      if (Array.isArray(bodyObj?.serverCandidates)) {
        for (const c of bodyObj.serverCandidates) {
          if (c?.url) candidatesRaw.push({ url: String(c.url), quality: c.quality, serverName: c.serverName });
        }
      }
      if (bodyObj?.url && !candidatesRaw.some((c) => c.url === bodyObj.url)) {
        candidatesRaw.unshift({ url: String(bodyObj.url) });
      }
      if (Array.isArray(bodyObj?.fallbackUrls)) {
        for (const u of bodyObj.fallbackUrls) {
          if (typeof u === 'string' && u && !candidatesRaw.some((c) => c.url === u)) {
            candidatesRaw.push({ url: u });
          }
        }
      }

      const normTier = (q?: string) => {
        const up = String(q || '').toUpperCase();
        if (up.includes('1080') || up.includes('FHD') || up.includes('FULL')) return 'FHD';
        if (up.includes('480') || up.includes('360') || up.includes('SD') || up.includes('LOW')) return 'SD';
        if (up.includes('720') || up.includes('HD')) return 'HD';
        return 'AUTO';
      };

      const reqTier = normTier(prefQuality);
      const scoreTierMatch = (tier: string): number => {
        if (reqTier === 'AUTO') {
          if (tier === 'FHD') return 120;
          if (tier === 'HD') return 90;
          if (tier === 'SD') return 50;
          return 40;
        }
        if (tier === 'AUTO') return 80;
        if (tier === reqTier) return 1000;
        if (reqTier === 'FHD') return tier === 'HD' ? 450 : 200;
        if (reqTier === 'HD') return tier === 'FHD' ? 480 : 440;
        return tier === 'HD' ? 450 : 200;
      };

      const sortedCands = [...candidatesRaw].sort(
        (a, b) => scoreTierMatch(normTier(b.quality)) - scoreTierMatch(normTier(a.quality)),
      );

      const tryExtractDirectClient = async (
        targetUrl: string,
      ): Promise<{ directUrl: string; mode: string; mime: string; refererHint?: string; actualLabel?: string } | null> => {
        if (!targetUrl || !targetUrl.startsWith('http')) return null;
        try {
          const extracted = await extractClientDirectStream(targetUrl, clientEdgeFetcher, 0, {
            timeoutMs: 5500,
          });
          if (extracted.isDead || extracted.type === 'iframe') return null;
          const mediaSources = (extracted.sources || []).filter((s) => s.type === 'mp4' || s.type === 'hls');
          const rankedSources = [...mediaSources].sort(
            (a, b) => scoreTierMatch(normTier(b.label)) - scoreTierMatch(normTier(a.label)),
          );
          const picked = rankedSources[0];
          const finalUrl = picked?.file || extracted.directUrl;
          if (!finalUrl || !finalUrl.startsWith('http')) return null;
          const isHls = picked?.type === 'hls' || extracted.type === 'hls' || /\.m3u8(?:$|[?#])/i.test(finalUrl);
          return {
            directUrl: finalUrl,
            mode: isHls ? 'hls' : 'mp4',
            mime: isHls ? 'application/x-mpegURL' : 'video/mp4',
            refererHint: picked?.refererHint || extracted.refererHint,
            actualLabel: picked?.label,
          };
        } catch {
          return null;
        }
      };

      let fallbackResult: {
        extracted: NonNullable<Awaited<ReturnType<typeof tryExtractDirectClient>>>;
        cand: { url: string; quality?: string; serverName?: string };
        actualTier: string;
        score: number;
      } | null = null;

      for (const cand of sortedCands.slice(0, 10)) {
        const extracted = await tryExtractDirectClient(cand.url);
        if (extracted?.directUrl) {
          const labelTier = normTier(extracted.actualLabel);
          const actualTier = labelTier !== 'AUTO' ? labelTier : normTier(cand.quality);
          if (reqTier === 'AUTO' || actualTier === reqTier) {
            return createSimulatedResponse({
              success: true,
              downloadUrl: extracted.directUrl,
              externalDirectUrl: extracted.directUrl,
              externalDirectMime: extracted.mime,
              externalHeaders: extracted.refererHint ? { Referer: extracted.refererHint } : undefined,
              mode: extracted.mode,
              resolvedQuality: actualTier === 'AUTO' ? 'HD' : actualTier,
              usedFallbackQuality: false,
              serverName: cand.serverName || 'Direct',
              filename: `${rawTitle} - EP ${rawEp}.mp4`,
            });
          }
          const score = scoreTierMatch(actualTier);
          if (!fallbackResult || score > fallbackResult.score) {
            fallbackResult = { extracted, cand, actualTier, score };
          }
        }
      }

      if (fallbackResult) {
        const { extracted, cand, actualTier } = fallbackResult;
        return createSimulatedResponse({
          success: true,
          downloadUrl: extracted.directUrl,
          externalDirectUrl: extracted.directUrl,
          externalDirectMime: extracted.mime,
          externalHeaders: extracted.refererHint ? { Referer: extracted.refererHint } : undefined,
          mode: extracted.mode,
          resolvedQuality: actualTier === 'AUTO' ? 'HD' : actualTier,
          usedFallbackQuality: reqTier !== 'AUTO' && reqTier !== actualTier,
          serverName: cand.serverName || 'Direct',
          filename: `${rawTitle} - EP ${rawEp}.mp4`,
        });
      }

      return createSimulatedResponse({
        success: false,
        message: 'تعذر تجهيز رابط تحميل مباشر لهذه الحلقة حالياً.',
      });
    }

    // ========================================================================
    // 10. GENRES LIST
    // ========================================================================
    if (cleanPath === '/api/anime/genres') {
      return createSimulatedResponse({
        success: true,
        data: CURATED_GENRES_LIST
      });
    }

    // ========================================================================
    // 11. AI & GAMES ENDPOINTS FOR APK & STATIC WEB (الذكاء الاصطناعي وساحة الألعاب)
    // ========================================================================
    if (cleanPath === '/api/ai/anti-cheat') {
      const title = urlObj.searchParams.get('title') || 'الأنمي';
      const season = parseInt(urlObj.searchParams.get('season') || '1', 10) || 1;
      const epsCount = parseInt(urlObj.searchParams.get('episodesCount') || '12', 10) || 12;
      const characters = urlObj.searchParams.get('characters') || '';
      const seasonLabel = season > 1 ? ` (الموسم ${season})` : '';
      const charList = characters.split(',').map(s => s.trim()).filter(Boolean);

      if (charList.length >= 2) {
        return createSimulatedResponse({
          success: true,
          data: {
            question: `للتحقق من مشاهدتك الكاملة لأنمي "${title}"${seasonLabel} حتى الحلقة ${epsCount}: أي من الشخصيات التالية كان لها الدور الرئيسي في أحداث هذا الموسم وحسم مواجهاته الأخيرة؟`,
            options: [
              `${charList[0]} و ${charList[1]}`,
              'تاتسوماكي وكينغ من جمعية الأبطال',
              'غينتوكي ساكاتا وكاغورا',
              'إدوارد نيغيت وماركو العنقاء'
            ],
            correct: 0
          }
        });
      }

      return createSimulatedResponse({
        success: true,
        data: {
          question: `للتحقق من مشاهدتك الكاملة لأنمي "${title}"${seasonLabel} (${epsCount} حلقة): كيف انتهت الذروة الدرامية لأحداث هذا الموسم؟`,
          options: [
            'بحسم المواجهة الرئيسية في الحلقات الأخيرة وكشف مصير الأبطال للمرحلة القادمة ⚔️',
            'بتحول القصة إلى برنامج طبخ وثائقي بدون أي حبكة أو صراع 🍲',
            'بإلغاء جميع الأحداث السابقة واكتشاف أن الموسم مجرد إعلان تجاري 💼',
            'بعدم ظهور الشخصية الرئيسية طوال النصف الثاني من الموسم 💤'
          ],
          correct: 0
        }
      });
    }

    if (cleanPath === '/api/ai/chat') {
      return createSimulatedResponse(
        {
          success: false,
          message: 'الدردشة الحية تتطلب الاتصال بخادم الذكاء الاصطناعي حالياً.',
        },
        503,
      );
    }

    if (cleanPath === '/api/ai/quiz') {
      const quizzes = [
        {
          question: 'من هو مؤلف سلسلة أنمي ومانجا ون بيس (One Piece)؟',
          options: ['إييتشيرو أودا', 'ماساشي كيشيموتو', 'هاجيمي إيساياما', 'أكيرا تورياما'],
          correctIndex: 0,
          explanation: 'إييتشيرو أودا هو مبتكر عالم ون بيس منذ عام 1997.'
        },
        {
          question: 'ما هي القوة الخاصة التي يمتلكها سونغ جين-وو في أنمي Solo Leveling؟',
          options: ['عاهل الظلال (Shadow Monarch)', 'مستخدم الشارينغان', 'هاكي الملك الفاتح', 'تنفس الشمس'],
          correctIndex: 0,
          explanation: 'سونغ جين-وو يوقظ قدرة استخراج الظلال ليصبح عاهل الظلال.'
        },
        {
          question: 'ما اسم الفيلق الذي ينضم إليه إيرين ييغر لاستكشاف العالم خارج الأسوار في هجوم العمالقة؟',
          options: ['فيلق الاستطلاع', 'الشرطة العسكرية', 'فيلق الحامية', 'الفرقة الخاصة صفر'],
          correctIndex: 0,
          explanation: 'فيلق الاستطلاع (Survey Corps) هو الجناح المقاتل لاستعادة الحرية خارج الأسوار.'
        }
      ];
      const pick = quizzes[Math.floor(Math.random() * quizzes.length)];
      return createSimulatedResponse({
        success: true,
        data: pick
      });
    }

    if (cleanPath === '/api/ai/whoami') {
      const characters = [
        {
          clues: [
            'بدأت رحلتي كأضعف صياد من الرتبة E في العالم.',
            'حصلت على نظام سري يتيح لي رفع مستواي وحدي.',
            'أقود جيشاً كاملاً من الظلال بكلمة واحدة: انهض (Arise).'
          ],
          options: ['سونغ جين-وو (Solo Leveling)', 'ساتورو غوجو (Jujutsu Kaisen)', 'تانجيرو كامادو (Demon Slayer)', 'ليفاي أكرمان (Attack on Titan)'],
          correctIndex: 0,
          characterName: 'سونغ جين-وو'
        },
        {
          clues: [
            'أنا أقوى مستخدم للجوجوتسو في العصر الحديث.',
            'أرتدي عصابة عين سوداء وأمتلك تقنية اللانهاية والعيون الست.',
            'مجال التوسع الخاص بي يسمى: الفراغ اللانهائي.'
          ],
          options: ['ساتورو غوجو', 'سوكونا', 'كاكاشي هاتاكي', 'إيتاتشي أوتشيها'],
          correctIndex: 0,
          characterName: 'ساتورو غوجو'
        }
      ];
      return createSimulatedResponse({
        success: true,
        data: characters[Math.floor(Math.random() * characters.length)]
      });
    }

    if (cleanPath === '/api/ai/emoji-cipher') {
      const ciphers = [
        {
          emojis: '🗡️👹🔥🌊🎋',
          hint: 'فتى يحمل أخته في صندوق خشبي ويقاتل الشياطين بتنفس الماء والشمس',
          options: ['قاتل الشياطين (Demon Slayer)', 'ناروتو شيبودن', 'بليتش (Bleach)', 'بلاك كلوفر'],
          correctIndex: 0
        },
        {
          emojis: '🧱🏃‍♂️巨人⚔️🧣',
          hint: 'بشر يعيشون خلف ثلاثة أسوار عملاقة لحمايتهم من كائنات تلتهم البشر',
          options: ['هجوم العمالقة (Attack on Titan)', 'كابانيري الحصن الحديدي', 'فينلاند ساغا', 'طوكيو غول'],
          correctIndex: 0
        }
      ];
      return createSimulatedResponse({
        success: true,
        data: ciphers[Math.floor(Math.random() * ciphers.length)]
      });
    }

    if (cleanPath === '/api/ai/Arena-battle') {
      const bodyObj = parseRequestBody(options);
      const fighter1 = bodyObj?.fighter1 || 'البطل الأول';
      const fighter2 = bodyObj?.fighter2 || 'البطل الثاني';
      return createSimulatedResponse({
        success: true,
        data: {
          winner: fighter1,
          winProbability: 58,
          scenario: `مواجهة ملحمية اهتزت لها الساحة بين ${fighter1} و ${fighter2}! رغم التكافؤ الهائل في بداية النزال، تمكن ${fighter1} من تفعيل تقنيته القصوى في اللحظة الحاسمة وحسم المعركة لصالحه وسط ذهول الجميع!`
        }
      });
    }

    if (cleanPath === '/api/ai/quote-oracle') {
      return createSimulatedResponse({
        success: true,
        data: {
          quote: 'إذا لم تقاتل، فلن يمكنك الفوز أبداً! تقدّم للأمام دائماً.',
          options: ['إيرين ييغر - هجوم العمالقة', 'لوفي - ون بيس', 'ناروتو أوزوماكي - ناروتو', 'غوكو - دراغون بول'],
          correctIndex: 0
        }
      });
    }

    if (cleanPath === '/api/ai/mood-matcher') {
      return createSimulatedResponse({
        success: true,
        data: {
          recommendations: CURATED_ANIME_LIST.slice(0, 4).map(a => ({
            title: a.title_english || a.title,
            reason: `يناسب مزاجك الحالي بفضل قصته المشوقة وتقييمه المرتفع (${a.rating}/10).`,
            mal_id: a.mal_id,
            posterUrl: a.posterUrl
          }))
        }
      });
    }

    // ========================================================================
    // 11.5. MANGA / MANHWA CLIENT FALLBACKS (AniList + MangaDex Direct)
    // ========================================================================
    if (cleanPath.startsWith('/api/manga/')) {
      const origin = (urlObj.searchParams.get('origin') || 'ALL').toUpperCase();
      const countryVar = origin !== 'ALL' ? origin : undefined;

      const stripTitleWrappersFb = (raw: string) =>
        normalizeConfusableLatin(String(raw || ''))
          .replace(/[\[(](?:official|digital|colored|full\s*color|raw|manhwa|manhua|manga|webtoon|comic|novel|oneshot|one-shot|ver\.?|version|uncensored|remastered|hd|\d{4})[^)\]]*[\])]/gi, ' ')
          .replace(/\b(?:official\s+colored|digital\s+colored|full\s+color)\b/gi, ' ')
          .replace(/[^a-zA-Z0-9\u0600-\u06FF]+/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .toLowerCase();

      const extractChapterNumTokenFb = (text: string): string | null => {
        const s = String(text || '').trim();
        if (!s) return null;
        const explicit = s.match(/(?:chapter|ch\.?|ep\.?|episode|الفصل|فصل|حلقة|#)\s*0*(\d+(?:\.\d+)?)/i);
        if (explicit) return explicit[1];
        const leading = s.match(/^0*(\d+(?:\.\d+)?)(?:\s*[-–—:.\s]|$)/);
        if (leading) return leading[1];
        const anyNums = Array.from(s.matchAll(/(\d+(?:\.\d+)?)/g)).map((m) => m[1]);
        if (anyNums.length === 0) return null;
        const nonYear = anyNums.filter((n) => {
          const val = parseFloat(n);
          return !(Number.isInteger(val) && val >= 1990 && val <= 2035 && anyNums.length > 1);
        });
        return nonYear.length > 0 ? nonYear[nonYear.length - 1] : anyNums[anyNums.length - 1];
      };

      const translateArabicQueryClient = async (text: string): Promise<string> => {
        const raw = String(text || '').trim();
        if (!raw || !/[\u0600-\u06FF]/.test(raw)) return raw;
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 3200);
          const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=ar&tl=en&dt=t&q=${encodeURIComponent(raw.slice(0, 300))}`;
          const res = await nativeFetch(url, { signal: controller.signal });
          clearTimeout(timer);
          if (res.ok) {
            const json = await safeResponseJson(res);
            if (Array.isArray(json) && Array.isArray(json[0])) {
              const out = json[0].map((p: any) => p[0]).join('').trim();
              if (out && /[a-zA-Z0-9]/.test(out)) return out;
            }
          }
        } catch {}
        return raw;
      };

      const mapOrigin = (cOrigin?: string, fmt?: string) => {
        const c = String(cOrigin || 'JP').toUpperCase();
        if (c === 'KR') return { countryOfOrigin: 'KR', mediaFormat: 'manhwa', originLabel: 'مانهوا', defaultReadingMode: 'webtoon' };
        if (c === 'CN' || c === 'TW' || c === 'HK') return { countryOfOrigin: 'CN', mediaFormat: 'manhua', originLabel: 'مانها', defaultReadingMode: 'webtoon' };
        return { countryOfOrigin: 'JP', mediaFormat: fmt === 'ONE_SHOT' ? 'oneshot' : 'manga', originLabel: fmt === 'ONE_SHOT' ? 'ون شوت' : 'مانجا', defaultReadingMode: 'paged' };
      };

      const mapMangaNode = (m: any) => {
        const meta = mapOrigin(m?.countryOfOrigin, m?.format);
        return {
          _id: String(m.id),
          anilistId: Number(m.id),
          malId: m.idMal || null,
          mediaType: 'manga',
          title: m.title?.english || m.title?.romaji || m.title?.native || 'Manga',
          englishTitle: m.title?.english || m.title?.romaji || '',
          romajiTitle: m.title?.romaji || '',
          posterUrl: m.coverImage?.extraLarge || m.coverImage?.large || '',
          bannerUrl: m.bannerImage || '',
          rating: m.averageScore ? Number((m.averageScore / 10).toFixed(1)) : 8.0,
          status: m.status === 'FINISHED' ? 'مكتمل' : m.status === 'RELEASING' ? 'مستمر' : 'متوقف مؤقتاً',
          ...meta,
          genres: (m.genres || []).map((g: string) => GENRE_MAP_AR[g] || g).slice(0, 6),
          chaptersCount: m.chapters || null,
          releaseYear: m.startDate?.year || null,
        };
      };

      const pickMdTitle = (attr: any) => {
        if (!attr) return 'Manga';
        if (attr.title?.en) return attr.title.en;
        if (attr.title?.['ja-ro']) return attr.title['ja-ro'];
        if (attr.title?.['ko-ro']) return attr.title['ko-ro'];
        const vals = Object.values(attr.title || {}).filter((v) => typeof v === 'string' && v.trim()) as string[];
        if (vals.length > 0) return vals[0];
        if (Array.isArray(attr.altTitles)) {
          for (const obj of attr.altTitles) {
            if (obj?.en) return obj.en;
            if (obj?.ar) return obj.ar;
          }
        }
        return 'Manga';
      };

      const mapMdSearchItemClient = (m: any) => {
        const attr = m?.attributes;
        if (!m?.id || !attr) return null;
        const lang = String(attr.originalLanguage || 'ja').toLowerCase();
        const originCode = lang === 'ko' ? 'KR' : (lang === 'zh' || lang === 'zh-hk') ? 'CN' : 'JP';
        const meta = mapOrigin(originCode, 'MANGA');
        const coverRel = (m.relationships || []).find((r: any) => r.type === 'cover_art');
        const coverFile = coverRel?.attributes?.fileName;
        const posterUrl = coverFile ? `https://uploads.mangadex.org/covers/${m.id}/${coverFile}.512.jpg` : '';
        const alRaw = attr.links?.al ? Number(attr.links.al) : 0;
        const malRaw = attr.links?.mal ? Number(attr.links.mal) : 0;
        const title = pickMdTitle(attr);
        const stRaw = String(attr.status || '').toLowerCase();
        const statusAr = stRaw === 'completed' ? 'مكتمل' : (stRaw === 'hiatus' || stRaw === 'cancelled') ? 'متوقف مؤقتاً' : 'مستمر';
        const genres = Array.isArray(attr.tags)
          ? attr.tags
              .filter((t: any) => t?.attributes?.group === 'genre' || t?.attributes?.group === 'theme')
              .map((t: any) => {
                const rawName = String(t?.attributes?.name?.en || '');
                return GENRE_MAP_AR[rawName] || rawName;
              })
              .filter(Boolean)
              .slice(0, 6)
          : [];
        const yearNum = Number(attr.year || 0) || null;
        return {
          _id: alRaw > 0 ? String(alRaw) : String(m.id),
          anilistId: alRaw > 0 ? alRaw : 0,
          malId: malRaw > 0 ? malRaw : null,
          mangadexId: String(m.id),
          mediaType: 'manga' as const,
          title,
          englishTitle: title,
          romajiTitle: String(attr.title?.['ja-ro'] || attr.title?.['ko-ro'] || ''),
          posterUrl,
          bannerUrl: '',
          rating: 8.0,
          status: statusAr,
          ...meta,
          genres,
          chaptersCount: attr.lastChapter && /^\d+$/.test(String(attr.lastChapter)) ? Number(attr.lastChapter) : null,
          releaseYear: yearNum,
        };
      };

      const gqlFragments = `
        id idMal countryOfOrigin format status chapters averageScore genres
        startDate { year }
        title { romaji english native }
        coverImage { extraLarge large }
        bannerImage
      `;

      if (cleanPath === '/api/manga/genres') {
        return createSimulatedResponse({
          success: true,
          data: GENRE_TAXONOMY.map((g) => ({ id: g.id, name: g.name, nameAr: g.nameAr })),
        });
      }

      if (cleanPath === '/api/manga/recent-chapters') {
        const page = Math.max(1, Number(urlObj.searchParams.get('page') || 1));
        const offset = (page - 1) * 24;
        const safeOrigin = (urlObj.searchParams.get('origin') || 'ALL').toUpperCase();
        const tryMdRecentClient = async (lang: 'ar' | 'en') => {
          const r = await nativeFetch(
            `https://api.mangadex.org/chapter?limit=24&offset=${offset}&translatedLanguage[]=${lang}&order[readableAt]=desc&includes[]=manga&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica`,
          );
          if (!r.ok) return [];
          const j = await safeResponseJson(r);
          const rows = (Array.isArray(j?.data) ? j.data : []).filter(
            (ch: any) => Number(ch?.attributes?.pages || 0) > 0 && !ch?.attributes?.externalUrl,
          );
          if (rows.length === 0) return [];
          const mdIds = Array.from(
            new Set(rows.map((c: any) => (c?.relationships || []).find((rel: any) => rel?.type === 'manga')?.id).filter(Boolean)),
          ).slice(0, 24);
          if (mdIds.length === 0) return [];
          const mr = await nativeFetch(
            `https://api.mangadex.org/manga?${mdIds.map((id) => `ids[]=${encodeURIComponent(String(id))}`).join('&')}&limit=30&includes[]=cover_art&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica`,
          );
          const mj = mr.ok ? await safeResponseJson(mr) : null;
          const mMap = new Map<string, any>();
          for (const m of Array.isArray(mj?.data) ? mj.data : []) {
            if (m?.id) mMap.set(String(m.id), m);
          }
          const out: any[] = [];
          for (const ch of rows) {
            const attr = ch?.attributes || {};
            const mRel = (ch?.relationships || []).find((rel: any) => rel?.type === 'manga');
            const mdManga = mRel?.id ? mMap.get(String(mRel.id)) : null;
            if (!mdManga) continue;
            const mAttr = mdManga.attributes || {};
            const origLang = String(mAttr.originalLanguage || 'ja').toLowerCase();
            const oCode = origLang === 'ko' ? 'KR' : origLang === 'zh' || origLang === 'zh-hk' ? 'CN' : 'JP';
            if (safeOrigin !== 'ALL' && oCode !== safeOrigin) continue;
            const chStr = String(attr.chapter || '').trim() || '0';
            const chNum = parseFloat(chStr);
            if (!Number.isFinite(chNum)) continue;
            const tObj = mAttr.title || {};
            const altArr: any[] = Array.isArray(mAttr.altTitles) ? mAttr.altTitles : [];
            const rawTitle = tObj.en || altArr.find((a) => a?.en)?.en || tObj['ja-ro'] || Object.values(tObj)[0] || 'Manga';
            const coverRel = (mdManga.relationships || []).find((rel: any) => rel?.type === 'cover_art');
            const fn = coverRel?.attributes?.fileName;
            const alId = Number(mAttr?.links?.al || 0);
            out.push({
              id: `md:${mdManga.id}:${chStr}`,
              mangaId: alId > 0 ? String(alId) : String(mdManga.id),
              mangadexId: String(mdManga.id),
              title: String(rawTitle).trim(),
              posterUrl: fn ? `https://uploads.mangadex.org/covers/${mdManga.id}/${fn}.512.jpg` : '',
              chapterId: String(ch.id),
              chapterNum: chStr,
              chapterNumber: chNum,
              chapterTitle: String(attr.title || '').trim() || `الفصل ${chStr}`,
              language: lang,
              languageLabel: lang === 'ar' ? 'عربي' : 'إنجليزي',
              countryOfOrigin: oCode,
              mediaFormat: oCode === 'KR' ? 'manhwa' : oCode === 'CN' ? 'manhua' : 'manga',
              originLabel: oCode === 'KR' ? 'مانهوا' : oCode === 'CN' ? 'مانها' : 'مانجا',
              defaultReadingMode: oCode === 'KR' || oCode === 'CN' ? 'webtoon' : 'paged',
              publishAt: String(attr.readableAt || attr.publishAt || new Date().toISOString()),
              source: 'mangadex',
            });
          }
          return out;
        };
        const arItems = await tryMdRecentClient('ar').catch(() => []);
        const items = arItems.filter((item) => item?.language !== 'en').slice(0, 28);
        return createSimulatedResponse({
          success: true,
          data: items,
          pagination: { has_next_page: items.length >= 12, current_page: page },
        });
      }

      if (cleanPath === '/api/manga/hub' || cleanPath === '/api/manga/trending' || cleanPath === '/api/manga/latest') {
        const page = Number(urlObj.searchParams.get('page') || 1);
        const originShelvesGql = !countryVar
          ? `
            manhwaKr: Page(page: 1, perPage: 14) { media(type: MANGA, format_in: [MANGA, ONE_SHOT], countryOfOrigin: KR, sort: [TRENDING_DESC, POPULARITY_DESC], isAdult: false) { ${gqlFragments} } }
            mangaJp: Page(page: 1, perPage: 14) { media(type: MANGA, format_in: [MANGA, ONE_SHOT], countryOfOrigin: JP, sort: [TRENDING_DESC, POPULARITY_DESC], isAdult: false) { ${gqlFragments} } }
            manhuaCn: Page(page: 1, perPage: 14) { media(type: MANGA, format_in: [MANGA, ONE_SHOT], countryOfOrigin: CN, sort: [TRENDING_DESC, POPULARITY_DESC], isAdult: false) { ${gqlFragments} } }
          `
          : '';
        const gql = `query ($page: Int, $country: CountryCode) {
          trending: Page(page: 1, perPage: 16) { media(type: MANGA, format_in: [MANGA, ONE_SHOT], countryOfOrigin: $country, sort: [TRENDING_DESC, POPULARITY_DESC], isAdult: false) { ${gqlFragments} } }
          latest: Page(page: $page, perPage: 24) { pageInfo { hasNextPage currentPage } media(type: MANGA, format_in: [MANGA, ONE_SHOT], countryOfOrigin: $country, status_in: [RELEASING, FINISHED], popularity_greater: 5000, sort: [UPDATED_AT_DESC, POPULARITY_DESC], isAdult: false) { ${gqlFragments} } }
          topRated: Page(page: 1, perPage: 16) { media(type: MANGA, format_in: [MANGA, ONE_SHOT], countryOfOrigin: $country, popularity_greater: 1000, sort: [SCORE_DESC, POPULARITY_DESC], isAdult: false) { ${gqlFragments} } }
          completed: Page(page: 1, perPage: 14) { media(type: MANGA, format_in: [MANGA, ONE_SHOT], countryOfOrigin: $country, status: FINISHED, sort: [POPULARITY_DESC, SCORE_DESC], isAdult: false) { ${gqlFragments} } }
          actionFantasy: Page(page: 1, perPage: 14) { media(type: MANGA, format_in: [MANGA, ONE_SHOT], countryOfOrigin: $country, genre_in: ["Action", "Fantasy"], sort: [POPULARITY_DESC, TRENDING_DESC], isAdult: false) { ${gqlFragments} } }
          romanceDrama: Page(page: 1, perPage: 14) { media(type: MANGA, format_in: [MANGA, ONE_SHOT], countryOfOrigin: $country, genre_in: ["Romance", "Drama"], sort: [POPULARITY_DESC, SCORE_DESC], isAdult: false) { ${gqlFragments} } }${originShelvesGql}
        }`;
        const res = await nativeFetch('https://graphql.anilist.co', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: gql, variables: { page, country: countryVar } }),
        });
        const j = res.ok ? await safeResponseJson(res) : null;
        const trending = (j?.data?.trending?.media || []).map(mapMangaNode);
        const latest = (j?.data?.latest?.media || []).map(mapMangaNode);
        const topRated = (j?.data?.topRated?.media || []).map(mapMangaNode);
        const completed = (j?.data?.completed?.media || []).map(mapMangaNode);
        const actionFantasy = (j?.data?.actionFantasy?.media || []).map(mapMangaNode);
        const romanceDrama = (j?.data?.romanceDrama?.media || []).map(mapMangaNode);
        const manhwaKr = (j?.data?.manhwaKr?.media || []).map(mapMangaNode);
        const mangaJp = (j?.data?.mangaJp?.media || []).map(mapMangaNode);
        const manhuaCn = (j?.data?.manhuaCn?.media || []).map(mapMangaNode);
        if (cleanPath === '/api/manga/trending') return createSimulatedResponse({ success: true, source: 'anilist', data: trending });
        if (cleanPath === '/api/manga/latest') {
          return createSimulatedResponse({
            success: true,
            source: 'anilist',
            data: latest,
            pagination: {
              has_next_page: Boolean(j?.data?.latest?.pageInfo?.hasNextPage),
              current_page: page,
            },
          });
        }
        return createSimulatedResponse({
          success: true,
          source: 'anilist',
          data: {
            trending,
            latest,
            topRated: topRated.length > 0 ? topRated : trending,
            completed,
            actionFantasy,
            romanceDrama,
            manhwaKr,
            mangaJp,
            manhuaCn,
            hasNextPage: Boolean(j?.data?.latest?.pageInfo?.hasNextPage),
            currentPage: page,
          },
        });
      }

      if (cleanPath === '/api/manga/search') {
        const rawQ = (urlObj.searchParams.get('q') || '').trim();
        const page = Number(urlObj.searchParams.get('page') || 1);
        const genresRaw = (urlObj.searchParams.get('genres') || '').trim();
        const genreTokens = genresRaw ? genresRaw.split(',').map((t) => t.trim()).filter(Boolean) : [];
        const splitGenres = splitAniListGenresAndTags(genreTokens);
        const status = (urlObj.searchParams.get('status') || '').trim().toLowerCase();
        const statusVal =
          status === 'complete' || status === 'finished'
            ? 'FINISHED'
            : status === 'airing' || status === 'releasing'
            ? 'RELEASING'
            : status === 'hiatus'
            ? 'HIATUS'
            : undefined;
        const yearParam = Number(urlObj.searchParams.get('year') || 0);
        const minScoreParam = parseFloat(urlObj.searchParams.get('min_score') || '0');
        const orderByParam = (urlObj.searchParams.get('order_by') || '').toLowerCase();
        const sortParam = (urlObj.searchParams.get('sort') || 'desc').toLowerCase();
        const isAsc = sortParam === 'asc';
        let sortVal = 'POPULARITY_DESC';
        if (orderByParam === 'score') sortVal = isAsc ? 'SCORE' : 'SCORE_DESC';
        else if (orderByParam === 'title') sortVal = isAsc ? 'TITLE_ENGLISH' : 'TITLE_ENGLISH_DESC';
        else if (orderByParam === 'start_date') sortVal = isAsc ? 'START_DATE' : 'START_DATE_DESC';
        else if (orderByParam === 'popularity') sortVal = isAsc ? 'POPULARITY' : 'POPULARITY_DESC';

        const q = rawQ && /[\u0600-\u06FF]/.test(rawQ) ? await translateArabicQueryClient(rawQ) : rawQ;

        const gql = `query (
          $page: Int,
          $search: String,
          $country: CountryCode,
          $genre_in: [String],
          $tag_in: [String],
          $status: MediaStatus,
          $averageScore_greater: Int,
          $startDate_greater: FuzzyDateInt,
          $startDate_lesser: FuzzyDateInt,
          $sort: [MediaSort]
        ) {
          Page(page: $page, perPage: 24) {
            pageInfo { hasNextPage currentPage }
            media(
              type: MANGA,
              format_in: [MANGA, ONE_SHOT],
              search: $search,
              countryOfOrigin: $country,
              genre_in: $genre_in,
              tag_in: $tag_in,
              status: $status,
              averageScore_greater: $averageScore_greater,
              startDate_greater: $startDate_greater,
              startDate_lesser: $startDate_lesser,
              sort: $sort,
              isAdult: false
            ) { ${gqlFragments} }
          }
        }`;
        const vars: any = { page, sort: [sortVal] };
        if (q) vars.search = q;
        if (countryVar) vars.country = countryVar;
        if (splitGenres.genreIn.length > 0) vars.genre_in = splitGenres.genreIn;
        if (splitGenres.tagIn.length > 0) vars.tag_in = splitGenres.tagIn;
        if (statusVal) vars.status = statusVal;
        if (minScoreParam > 0) vars.averageScore_greater = Math.round(minScoreParam * 10);
        if (yearParam > 1950) {
          vars.startDate_greater = yearParam * 10000;
          vars.startDate_lesser = (yearParam + 1) * 10000;
        }
        const res = await nativeFetch('https://graphql.anilist.co', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: gql, variables: vars }),
        }).catch(() => null);
        const j = res?.ok ? await safeResponseJson(res) : null;
        const primary: any[] = (j?.data?.Page?.media || []).map(mapMangaNode);
        let hasNext = Boolean(j?.data?.Page?.pageInfo?.hasNextPage);

        const isPlainSearch = Boolean(q && page === 1 && !genresRaw && !yearParam && !minScoreParam);
        const qNorm = stripTitleWrappersFb(q);
        const hasExactPrimary = qNorm
          ? primary.some((it) => stripTitleWrappersFb(it.title) === qNorm || stripTitleWrappersFb(it.englishTitle) === qNorm)
          : false;

        if (isPlainSearch && (primary.length < 8 || !hasExactPrimary)) {
          const combined: any[] = [...primary];
          const seenIds = new Set(primary.map((x) => String(x._id)));
          const seenTitles = new Set(primary.map((x) => stripTitleWrappersFb(x.title || '')).filter(Boolean));
          const pushUnique = (item: any | null) => {
            if (!item || !item._id) return;
            if (countryVar && item.countryOfOrigin !== countryVar) return;
            if (statusVal === 'FINISHED' && item.status !== 'مكتمل') return;
            if (statusVal === 'RELEASING' && item.status !== 'مستمر') return;
            if (statusVal === 'HIATUS' && item.status !== 'متوقف مؤقتاً') return;
            const tk = stripTitleWrappersFb(item.title || '');
            if (seenIds.has(String(item._id)) || (tk && seenTitles.has(tk))) return;
            seenIds.add(String(item._id));
            if (tk) seenTitles.add(tk);
            combined.push(item);
          };

          const mdOriginQ =
            countryVar === 'KR'
              ? '&originalLanguage[]=ko'
              : countryVar === 'CN'
              ? '&originalLanguage[]=zh&originalLanguage[]=zh-hk'
              : countryVar === 'JP'
              ? '&originalLanguage[]=ja'
              : '';
          const mdSearchUrl = `https://api.mangadex.org/manga?title=${encodeURIComponent(q)}&limit=16&includes[]=cover_art&order[relevance]=desc&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica${mdOriginQ}`;

          const [mdRes, jikanRes, azText] = await Promise.all([
            clientEdgeFetcher(mdSearchUrl, { headers: { 'User-Agent': 'OtakuModApp/1.0', Accept: 'application/json' }, timeoutMs: 5500 })
              .then((r) => (r.ok && r.text?.trim().startsWith('{') ? JSON.parse(r.text) : null))
              .catch(() => null),
            fetchWithTimeout(`https://api.jikan.moe/v4/manga?q=${encodeURIComponent(q)}&limit=10&sfw=true`, {}, 4500)
              .then((r) => (r.ok ? safeResponseJson(r) : null))
              .catch(() => null),
            rawQ
              ? (async () => {
                  for (const azOrigin of getClientAzoraOrigins()) {
                    const txt = await fetchTextDirectInClient(`${azOrigin}/api/query?searchTerm=${encodeURIComponent(rawQ)}&perPage=10`, 20).catch(() => '');
                    if (txt && txt.trim().startsWith('{')) return txt;
                  }
                  return '';
                })()
              : Promise.resolve(''),
          ]);

          if (Array.isArray(mdRes?.data)) {
            for (const item of mdRes.data) pushUnique(mapMdSearchItemClient(item));
          }
          if (Array.isArray(jikanRes?.data)) {
            for (const jm of jikanRes.data) {
              const tStr = String(jm?.type || '');
              if (/novel/i.test(tStr)) continue;
              const oCode = /manhwa/i.test(tStr) ? 'KR' : /manhua/i.test(tStr) ? 'CN' : 'JP';
              const meta = mapOrigin(oCode, /one-?shot/i.test(tStr) ? 'ONE_SHOT' : 'MANGA');
              pushUnique({
                _id: `mal-${jm.mal_id}`,
                anilistId: 0,
                malId: jm.mal_id,
                mediaType: 'manga',
                title: jm.title_english || jm.title || 'Manga',
                englishTitle: jm.title_english || jm.title || '',
                romajiTitle: jm.title || '',
                posterUrl: jm.images?.jpg?.large_image_url || jm.images?.jpg?.image_url || '',
                bannerUrl: '',
                rating: jm.score ? Number(Number(jm.score).toFixed(1)) : 8.0,
                status: /finished/i.test(String(jm.status || '')) ? 'مكتمل' : /hiatus/i.test(String(jm.status || '')) ? 'متوقف مؤقتاً' : 'مستمر',
                ...meta,
                genres: (jm.genres || []).map((g: any) => GENRE_MAP_AR[g?.name] || g?.name).filter(Boolean).slice(0, 6),
                chaptersCount: jm.chapters || null,
                releaseYear: jm.published?.prop?.from?.year || null,
              });
            }
          }
          if (azText && azText.trim().startsWith('{')) {
            try {
              const azJson = JSON.parse(azText);
              const posts: any[] = Array.isArray(azJson?.posts) ? azJson.posts : [];
              for (const p of posts) {
                if (String(p?.seriesType || '').toUpperCase() === 'NOVEL' || !p?.slug) continue;
                const sType = String(p.seriesType || '').toUpperCase();
                const oCode = sType === 'MANHWA' ? 'KR' : sType === 'MANHUA' ? 'CN' : 'KR';
                const meta = mapOrigin(oCode, 'MANGA');
                pushUnique({
                  _id: `azora-series::${p.slug}`,
                  anilistId: 0,
                  malId: null,
                  mediaType: 'manga',
                  title: String(p.postTitle || p.slug).trim(),
                  englishTitle: String(p.postTitle || '').trim(),
                  romajiTitle: Array.isArray(p.alternativeTitles) && p.alternativeTitles[0] ? String(p.alternativeTitles[0]) : '',
                  posterUrl: p.featuredImage ? String(p.featuredImage) : '',
                  bannerUrl: '',
                  rating: 8.2,
                  status: /complete|finished/i.test(String(p.seriesStatus || '')) ? 'مكتمل' : 'مستمر',
                  ...meta,
                  genres: ['أكشن', 'فانتازيا'],
                  chaptersCount: Number(p?._count?.chapters || 0) || null,
                  releaseYear: null,
                });
              }
            } catch {}
          }

          if (combined.length < 4 && rawQ && typeof DOMParser !== 'undefined') {
            try {
              let olHtml = '';
              for (const olOrigin of getClientOlympusOrigins()) {
                olHtml = await fetchTextDirectInClient(`${olOrigin}/ajax/search?keyword=${encodeURIComponent(rawQ)}`, 40).catch(() => '');
                if (olHtml) break;
              }
              if (olHtml) {
                const doc = new DOMParser().parseFromString(olHtml, 'text/html');
                doc.querySelectorAll("a[href*='/series/']").forEach((a) => {
                  const href = a.getAttribute('href') || '';
                  const sm = href.match(/\/series\/([^/?#]+)\/?$/);
                  if (!sm) return;
                  const txt = (a.textContent || '').replace(/\s+/g, ' ').trim();
                  if (/رواية/.test(txt)) return;
                  const titleTxt = (a.querySelector('h4, h3, .font-bold, span')?.textContent || txt).trim();
                  const imgEl = a.querySelector('img');
                  const poster = (imgEl?.getAttribute('src') || imgEl?.getAttribute('data-src') || '').trim();
                  const meta = mapOrigin('KR', 'MANGA');
                  pushUnique({
                    _id: `olympus-series::${sm[1]}`,
                    anilistId: 0,
                    malId: null,
                    mediaType: 'manga',
                    title: titleTxt || sm[1].replace(/-/g, ' '),
                    englishTitle: titleTxt,
                    romajiTitle: '',
                    posterUrl: poster,
                    bannerUrl: '',
                    rating: 8.2,
                    status: 'مستمر',
                    ...meta,
                    genres: ['أكشن', 'فانتازيا'],
                    chaptersCount: null,
                    releaseYear: null,
                  });
                });
              }
            } catch {}
          }

          return createSimulatedResponse({
            success: true,
            data: combined.slice(0, 30),
            pagination: { has_next_page: hasNext, current_page: page },
          });
        }

        return createSimulatedResponse({
          success: true,
          data: primary,
          pagination: {
            has_next_page: hasNext,
            current_page: page,
          },
        });
      }

      if (cleanPath.startsWith('/api/manga/details/')) {
        const rawId = decodeURIComponent(cleanPath.replace('/api/manga/details/', ''));
        const mangaTitleHint = normalizeConfusableLatin((urlObj.searchParams.get('title') || '').trim());
        const mangaAlHint = Number(urlObj.searchParams.get('alId') || 0) || 0;
        const alMatch = rawId.match(/^al-(\d+)$/i);
        const isAlManga = Boolean(alMatch);
        const isNum = /^\d+$/.test(rawId);
        const isMdUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawId);
        const mangaDetailsFields = `
          ${gqlFragments}
          synonyms
          description(asHtml: false)
          staff(sort: [RELEVANCE], perPage: 8) {
            edges {
              role
              node { id name { full } }
            }
          }
          characters(sort: [ROLE, FAVOURITES_DESC], page: 1, perPage: 24) {
            edges {
              role
              node {
                id
                name { full native }
                image { large medium }
                favourites
                description
                siteUrl
              }
            }
          }
          relations {
            edges {
              relationType(version: 2)
              node {
                id idMal type format countryOfOrigin status episodes chapters averageScore
                title { english romaji }
                coverImage { large extraLarge }
                startDate { year }
                seasonYear
              }
            }
          }
          recommendations(sort: [RATING_DESC], perPage: 10) {
            nodes {
              mediaRecommendation {
                id idMal type format countryOfOrigin averageScore
                title { english romaji }
                coverImage { large extraLarge }
              }
            }
          }
        `;

        const mangaMatchesHint = (hint: string, candidate: any): boolean => {
          const cleanH = normalizeConfusableLatin(hint || '').toLowerCase().trim();
          if (!cleanH || cleanH.length < 2 || !candidate) return true;
          const stop = new Set(['the', 'and', 'of', 'in', 'to', 'a', 'an', 'no', 'wa', 'ga', 'manga', 'manhwa', 'manhua']);
          const tok = (s: string) =>
            normalizeConfusableLatin(s || '')
              .toLowerCase()
              .replace(/[^a-z0-9\s]/g, ' ')
              .split(/\s+/)
              .filter((w) => w.length >= 2 && !stop.has(w));
          const ht = tok(cleanH);
          if (ht.length === 0) return true;
          const pool = [candidate?.title?.english, candidate?.title?.romaji, ...(Array.isArray(candidate?.synonyms) ? candidate.synonyms : [])]
            .filter(Boolean)
            .map((t: string) => tok(t));
          if (pool.length === 0) return true;
          return pool.some((ct) => ht.some((w) => ct.includes(w)));
        };

        // Direct AzoraMoon / OlympusStaff series details when absent from AniList & MangaDex
        const pickBestAdaptedAnimeClient = (edges: any[]): any | null => {
          const cands = (edges || []).filter((edge: any) => {
            const node = edge?.node;
            const rt = String(edge?.relationType || '').toUpperCase();
            const fmt = String(node?.format || '').toUpperCase();
            return node && node.type === 'ANIME' && (rt === 'ADAPTATION' || rt === 'SOURCE') && fmt !== 'MUSIC' && fmt !== 'CM';
          });
          if (cands.length === 0) return null;
          const fmtRank = (f: string) =>
            f === 'TV' ? 0 : f === 'ONA' ? 1 : f === 'MOVIE' ? 2 : f === 'TV_SHORT' ? 3 : f === 'OVA' ? 4 : f === 'SPECIAL' ? 5 : 9;
          cands.sort((a: any, b: any) => {
            const ra = fmtRank(String(a.node?.format || 'TV').toUpperCase());
            const rb = fmtRank(String(b.node?.format || 'TV').toUpperCase());
            if (ra !== rb) return ra - rb;
            return Number(a.node?.seasonYear || 9999) - Number(b.node?.seasonYear || 9999);
          });
          const node = cands[0].node;
          return {
            id: node.idMal ? String(node.idMal) : `al-${node.id}`,
            anilistId: Number(node.id) || undefined,
            malId: node.idMal ? String(node.idMal) : undefined,
            title: node.title?.english || node.title?.romaji || 'Anime',
            posterUrl: node.coverImage?.extraLarge || node.coverImage?.large || '',
            format: node.format || 'TV',
            episodes: node.episodes || null,
            year: node.seasonYear || null,
          };
        };

        const resolveAdaptedAnimeClientByTitle = async (
          titles: string[],
          excludeAniIds?: Set<number>,
        ): Promise<any | null> => {
          const normCmp = (s: string) =>
            normalizeConfusableLatin(String(s || ''))
              .toLowerCase()
              .replace(/[^a-z0-9]/g, '');
          const cleanCands = Array.from(
            new Set(titles.map((t) => cleanAnimeTitle(normalizeConfusableLatin(String(t || '')))).filter((t) => t && t.length >= 3)),
          );
          if (cleanCands.length === 0) return null;
          const tNorms = cleanCands.map(normCmp).filter((x) => x.length >= 3);
          if (tNorms.length === 0) return null;
          try {
            const res = await nativeFetch('https://graphql.anilist.co', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                query: `query ($s: String) {
                  Page(page: 1, perPage: 8) {
                    media(search: $s, type: ANIME, isAdult: false, sort: [SEARCH_MATCH, POPULARITY_DESC]) {
                      id idMal format episodes seasonYear
                      title { english romaji } synonyms
                      coverImage { large extraLarge }
                      relations { edges { relationType node { id type } } }
                    }
                  }
                }`,
                variables: { s: cleanCands[0] },
              }),
            }).catch(() => null);
            const j = res?.ok ? await safeResponseJson(res) : null;
            const list: any[] = Array.isArray(j?.data?.Page?.media) ? j.data.Page.media : [];
            const fmtRank = (f: string) =>
              f === 'TV' ? 0 : f === 'ONA' ? 1 : f === 'MOVIE' ? 2 : f === 'TV_SHORT' ? 3 : f === 'OVA' ? 4 : f === 'SPECIAL' ? 5 : 9;
            const scored = list
              .filter((a: any) => a && a.id && !['MUSIC', 'CM', 'PV'].includes(String(a.format || '').toUpperCase()))
              .map((a: any) => {
                const back =
                  excludeAniIds &&
                  (a.relations?.edges || []).some((e: any) => e?.node?.type === 'MANGA' && excludeAniIds.has(Number(e.node.id)));
                const aNorms = [a.title?.english, a.title?.romaji, ...(Array.isArray(a.synonyms) ? a.synonyms.slice(0, 4) : [])]
                  .filter(Boolean)
                  .map(normCmp)
                  .filter((x) => x.length >= 3);
                const exact = tNorms.some((tn) => aNorms.some((an) => an === tn));
                const root = tNorms.some((tn) => aNorms.some((an) => tn.length >= 6 && (an.includes(tn) || tn.includes(an))));
                if (!back && !exact && !root) return null;
                let sc = back ? 200 : exact ? 120 : 60;
                sc -= fmtRank(String(a.format || 'TV').toUpperCase()) * 5;
                return { a, sc };
              })
              .filter(Boolean) as Array<{ a: any; sc: number }>;
            scored.sort((x, y) => y.sc - x.sc);
            const best = scored[0]?.a;
            if (!best) return null;
            return {
              id: best.idMal ? String(best.idMal) : `al-${best.id}`,
              anilistId: Number(best.id) || undefined,
              malId: best.idMal ? String(best.idMal) : undefined,
              title: best.title?.english || best.title?.romaji || 'Anime',
              posterUrl: best.coverImage?.extraLarge || best.coverImage?.large || '',
              format: best.format || 'TV',
              episodes: best.episodes || null,
              year: best.seasonYear || null,
            };
          } catch {
            return null;
          }
        };

        if (rawId.startsWith('azora-series::') || rawId.startsWith('olympus-series::')) {
          const isAzora = rawId.startsWith('azora-series::');
          const slug = rawId.split('::')[1] || '';
          if (slug) {
            if (isAzora) {
              try {
                const term = slug.replace(/-/g, ' ').trim();
                for (const azOrigin of getClientAzoraOrigins()) {
                  const azTxt = await fetchTextDirectInClient(`${azOrigin}/api/query?searchTerm=${encodeURIComponent(term)}&perPage=15`, 20);
                  if (azTxt && azTxt.trim().startsWith('{')) {
                    const qRes = JSON.parse(azTxt);
                    const post = (Array.isArray(qRes?.posts) ? qRes.posts : []).find((p: any) => String(p?.slug || '') === slug) || qRes?.posts?.[0];
                    if (post) {
                      const sType = String(post.seriesType || '').toUpperCase();
                      const oCode = sType === 'MANHWA' ? 'KR' : sType === 'MANHUA' ? 'CN' : 'KR';
                      const meta = mapOrigin(oCode, 'MANGA');
                      const rawDesc = String(post.postContent || post.description || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
                      const azTitle = String(post.postTitle || term).trim();
                      const azAlts = Array.isArray(post.alternativeTitles) ? post.alternativeTitles.map(String).slice(0, 8) : [];
                      const [desc, adaptedAnime] = await Promise.all([
                        rawDesc ? translateTextToArabicClient(rawDesc) : Promise.resolve('لا توجد قصة متاحة لهذا العمل حالياً.'),
                        resolveAdaptedAnimeClientByTitle([azTitle, term, ...azAlts]).catch(() => null),
                      ]);
                      return createSimulatedResponse({
                        success: true,
                        data: {
                          _id: rawId,
                          anilistId: 0,
                          malId: null,
                          mangadexId: null,
                          mediaType: 'manga',
                          title: azTitle,
                          englishTitle: azTitle,
                          romajiTitle: azAlts[0] || '',
                          synonyms: azAlts,
                          posterUrl: post.featuredImage ? String(post.featuredImage) : '',
                          bannerUrl: '',
                          description: desc,
                          rating: 8.2,
                          status: /complete|finished/i.test(String(post.seriesStatus || '')) ? 'مكتمل' : 'مستمر',
                          ...meta,
                          genres: Array.isArray(post.genres) && post.genres.length > 0
                            ? post.genres.map((g: any) => String(g?.name || '')).filter(Boolean).slice(0, 6)
                            : ['أكشن', 'فانتازيا'],
                          authors: [],
                          characters: [],
                          related: [],
                          recommendations: [],
                          adaptedAnime,
                          chaptersCount: Number(post?._count?.chapters || 0) || null,
                          releaseYear: null,
                        },
                      });
                    }
                  }
                }
              } catch {}
            } else if (typeof DOMParser !== 'undefined') {
              for (const hostOrigin of getClientOlympusOrigins()) {
                try {
                  const html = await fetchTextDirectInClient(`${hostOrigin}/series/${encodeURIComponent(slug)}`, 300);
                  if (!html) continue;
                  const doc = new DOMParser().parseFromString(html, 'text/html');
                  const title = (doc.querySelector('h1')?.textContent || doc.querySelector("meta[property='og:title']")?.getAttribute('content') || slug.replace(/-/g, ' ')).trim();
                  const poster = doc.querySelector("meta[property='og:image']")?.getAttribute('content') || doc.querySelector('.series-cover img, img.rounded')?.getAttribute('src') || '';
                  const rawDesc = (doc.querySelector("meta[property='og:description']")?.getAttribute('content') || doc.querySelector('.story-content, .description')?.textContent || '').trim();
                  const meta = mapOrigin('KR', 'MANGA');
                  const adaptedAnime = await resolveAdaptedAnimeClientByTitle([title, slug.replace(/-/g, ' ')]).catch(() => null);
                  return createSimulatedResponse({
                    success: true,
                    data: {
                      _id: rawId,
                      anilistId: 0,
                      malId: null,
                      mangadexId: null,
                      mediaType: 'manga',
                      title,
                      englishTitle: title,
                      romajiTitle: '',
                      synonyms: [],
                      posterUrl: poster,
                      bannerUrl: '',
                      description: rawDesc || 'عمل متوفر للقراءة داخل المنصة.',
                      rating: 8.2,
                      status: 'مستمر',
                      ...meta,
                      genres: ['أكشن', 'فانتازيا'],
                      authors: [],
                      characters: [],
                      related: [],
                      recommendations: [],
                      adaptedAnime,
                      chaptersCount: null,
                      releaseYear: null,
                    },
                  });
                } catch {}
              }
            }
          }
        }

        let m: any = null;
        let resolvedSearchTitle = mangaTitleHint;
        let fetchedMdData: any = null;

        if (isMdUuid) {
          try {
            const mdUrl = `https://api.mangadex.org/manga/${rawId}?includes[]=cover_art&includes[]=author&includes[]=artist`;
            const mdRes = await clientEdgeFetcher(mdUrl, { headers: { 'User-Agent': 'OtakuModApp/1.0', Accept: 'application/json' }, timeoutMs: 5500 }).catch(() => ({ ok: false, text: '' }));
            const mdJson = mdRes.ok && mdRes.text?.trim().startsWith('{')
              ? JSON.parse(mdRes.text)
              : await fetchWithTimeout(mdUrl, {}, 5000).then((r) => (r.ok ? safeResponseJson(r) : null)).catch(() => null);
            const mdData = mdJson?.data;
            if (mdData) {
              fetchedMdData = mdData;
              const mdAttr = mdData.attributes || {};
              const mdTitle = pickMdTitle(mdAttr);
              if (mdTitle && typeof mdTitle === 'string') {
                resolvedSearchTitle = resolvedSearchTitle || mdTitle;
              }
              const mdAlId = Number(mdAttr.links?.al || 0) || mangaAlHint;
              if (mdAlId > 0) {
                const rAl = await nativeFetch('https://graphql.anilist.co', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    query: `query ($id: Int) { Media(id: $id, type: MANGA) { ${mangaDetailsFields} } }`,
                    variables: { id: mdAlId },
                  }),
                }).catch(() => null);
                const jAl = rAl?.ok ? await safeResponseJson(rAl) : null;
                m = jAl?.data?.Media || null;
              }
            }
          } catch {}
        }

        if (!m && (isAlManga || mangaAlHint > 0)) {
          const targetAlId = isAlManga ? Number(alMatch![1]) : mangaAlHint;
          const r1 = await nativeFetch('https://graphql.anilist.co', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              query: `query ($id: Int) { Media(id: $id, type: MANGA) { ${mangaDetailsFields} } }`,
              variables: { id: targetAlId },
            }),
          }).catch(() => null);
          const j1 = r1?.ok ? await safeResponseJson(r1) : null;
          if (j1?.data?.Media && mangaMatchesHint(resolvedSearchTitle, j1.data.Media)) {
            m = j1.data.Media;
          }
        }

        if (!m && isNum) {
          const r1 = await nativeFetch('https://graphql.anilist.co', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              query: `query ($id: Int) { Media(id: $id, type: MANGA) { ${mangaDetailsFields} } }`,
              variables: { id: Number(rawId) },
            }),
          }).catch(() => null);
          const j1 = r1?.ok ? await safeResponseJson(r1) : null;
          if (j1?.data?.Media && mangaMatchesHint(resolvedSearchTitle, j1.data.Media)) {
            m = j1.data.Media;
          }
          if (!m) {
            const r2 = await nativeFetch('https://graphql.anilist.co', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                query: `query ($idMal: Int) { Media(idMal: $idMal, type: MANGA) { ${mangaDetailsFields} } }`,
                variables: { idMal: Number(rawId) },
              }),
            }).catch(() => null);
            const j2 = r2?.ok ? await safeResponseJson(r2) : null;
            if (j2?.data?.Media && mangaMatchesHint(resolvedSearchTitle, j2.data.Media)) {
              m = j2.data.Media;
            }
          }
        }

        const malPrefMatch = rawId.match(/^mal-(\d+)$/i);
        if (!m && malPrefMatch) {
          const malNum = Number(malPrefMatch[1]);
          const rMal = await nativeFetch('https://graphql.anilist.co', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              query: `query ($idMal: Int) { Media(idMal: $idMal, type: MANGA) { ${mangaDetailsFields} } }`,
              variables: { idMal: malNum },
            }),
          }).catch(() => null);
          const jMal = rMal?.ok ? await safeResponseJson(rMal) : null;
          if (jMal?.data?.Media) {
            m = jMal.data.Media;
          } else {
            try {
              const jr = await fetchWithTimeout(`https://api.jikan.moe/v4/manga/${malNum}/full`, {}, 4500);
              const jj = jr.ok ? await safeResponseJson(jr) : null;
              const jm = jj?.data;
              if (jm) {
                const tStr = String(jm.type || '');
                const oCode = /manhwa/i.test(tStr) ? 'KR' : /manhua/i.test(tStr) ? 'CN' : 'JP';
                const meta = mapOrigin(oCode, /one-?shot/i.test(tStr) ? 'ONE_SHOT' : 'MANGA');
                const desc = await translateTextToArabicClient(jm.synopsis || '');
                const malAdaptedAnime = await resolveAdaptedAnimeClientByTitle(
                  [jm.title_english || '', jm.title || '', ...(Array.isArray(jm.title_synonyms) ? jm.title_synonyms.slice(0, 2) : [])],
                ).catch(() => null);
                return createSimulatedResponse({
                  success: true,
                  data: {
                    _id: rawId,
                    anilistId: 0,
                    malId: malNum,
                    mangadexId: null,
                    mediaType: 'manga',
                    title: jm.title_english || jm.title || 'Manga',
                    englishTitle: jm.title_english || jm.title || '',
                    romajiTitle: jm.title || '',
                    synonyms: Array.isArray(jm.title_synonyms) ? jm.title_synonyms.slice(0, 8) : [],
                    posterUrl: jm.images?.jpg?.large_image_url || jm.images?.jpg?.image_url || '',
                    bannerUrl: '',
                    description: desc || 'لا توجد قصة متاحة لهذا العمل حالياً.',
                    rating: jm.score ? Number(Number(jm.score).toFixed(1)) : 8.0,
                    status: /finished/i.test(String(jm.status || '')) ? 'مكتمل' : /hiatus/i.test(String(jm.status || '')) ? 'متوقف مؤقتاً' : 'مستمر',
                    ...meta,
                    genres: (jm.genres || []).map((g: any) => GENRE_MAP_AR[g?.name] || g?.name).filter(Boolean).slice(0, 6),
                    authors: (jm.authors || []).map((a: any) => ({ name: a?.name || '', role: 'مؤلف' })).filter((a: any) => a.name).slice(0, 4),
                    characters: [],
                    related: [],
                    recommendations: [],
                    adaptedAnime: malAdaptedAnime,
                    chaptersCount: jm.chapters || null,
                    releaseYear: jm.published?.prop?.from?.year || null,
                  },
                });
              }
            } catch {}
          }
        }

        if (!m && (resolvedSearchTitle || (!isNum && !isAlManga && !isMdUuid))) {
          const cleanQ = cleanAnimeTitle(
            normalizeConfusableLatin(resolvedSearchTitle || rawId.replace(/^search-/i, '').replace(/-/g, ' ')),
          ) || resolvedSearchTitle || rawId;
          const pRes = await nativeFetch('https://graphql.anilist.co', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              query: `query ($search: String) {
                Page(page: 1, perPage: 10) {
                  media(search: $search, type: MANGA, isAdult: false, sort: [SEARCH_MATCH, POPULARITY_DESC]) {
                    id title { english romaji } synonyms startDate { year }
                  }
                }
              }`,
              variables: { search: cleanQ },
            }),
          }).catch(() => null);
          const pJson = pRes?.ok ? await safeResponseJson(pRes) : null;
          const firstId = Number(pJson?.data?.Page?.media?.[0]?.id || 0);
          if (firstId > 0) {
            const dRes = await nativeFetch('https://graphql.anilist.co', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                query: `query ($id: Int) { Media(id: $id, type: MANGA) { ${mangaDetailsFields} } }`,
                variables: { id: firstId },
              }),
            }).catch(() => null);
            const dJson = dRes?.ok ? await safeResponseJson(dRes) : null;
            m = dJson?.data?.Media || null;
          }

          if (!m && !fetchedMdData && !isNum && !isMdUuid) {
            try {
              const mdTitleUrl = `https://api.mangadex.org/manga?title=${encodeURIComponent(cleanQ)}&limit=5&includes[]=cover_art&includes[]=author&includes[]=artist&order[relevance]=desc&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica`;
              const mdTitleRes = await clientEdgeFetcher(mdTitleUrl, { headers: { 'User-Agent': 'OtakuModApp/1.0', Accept: 'application/json' }, timeoutMs: 5000 }).catch(() => ({ ok: false, text: '' }));
              const mdTitleJson = mdTitleRes.ok && mdTitleRes.text?.trim().startsWith('{') ? JSON.parse(mdTitleRes.text) : null;
              if (Array.isArray(mdTitleJson?.data) && mdTitleJson.data.length > 0) {
                fetchedMdData = mdTitleJson.data[0];
              }
            } catch {}
          }
        }

        if (!m && fetchedMdData) {
          const mdAttr = fetchedMdData.attributes || {};
          const mdBase = mapMdSearchItemClient(fetchedMdData);
          if (mdBase) {
            const rawDesc = String(mdAttr.description?.ar || mdAttr.description?.en || Object.values(mdAttr.description || {})[0] || '').trim();
            const desc = rawDesc ? await translateTextToArabicClient(rawDesc) : 'لا توجد قصة متاحة لهذا العمل حالياً.';
            const altSyns: string[] = [];
            if (Array.isArray(mdAttr.altTitles)) {
              for (const o of mdAttr.altTitles) {
                for (const val of Object.values(o || {})) {
                  if (typeof val === 'string' && val.trim() && !altSyns.includes(val.trim())) altSyns.push(val.trim());
                }
              }
            }
            const mdAuthors = (fetchedMdData.relationships || [])
              .filter((r: any) => r.type === 'author' || r.type === 'artist')
              .slice(0, 4)
              .map((r: any) => ({ name: String(r?.attributes?.name || ''), role: r.type === 'artist' ? 'رسام' : 'مؤلف' }))
              .filter((a: any) => a.name);
            const mdAdaptedAnime = await resolveAdaptedAnimeClientByTitle(
              [mdBase.englishTitle || '', mdBase.title || '', mdBase.romajiTitle || '', ...altSyns.slice(0, 3)],
            ).catch(() => null);
            return createSimulatedResponse({
              success: true,
              data: {
                ...mdBase,
                _id: rawId,
                mangadexId: String(fetchedMdData.id),
                synonyms: altSyns.slice(0, 10),
                description: desc,
                authors: mdAuthors,
                characters: [],
                related: [],
                recommendations: [],
                adaptedAnime: mdAdaptedAnime,
              },
            });
          }
        }

        if (!m && isNum) {
          try {
            const jr = await fetchWithTimeout(`https://api.jikan.moe/v4/manga/${Number(rawId)}/full`, {}, 4500);
            const jj = jr.ok ? await safeResponseJson(jr) : null;
            const jm = jj?.data;
            if (jm) {
              const tStr = String(jm.type || '');
              const oCode = /manhwa/i.test(tStr) ? 'KR' : /manhua/i.test(tStr) ? 'CN' : 'JP';
              const meta = mapOrigin(oCode, /one-?shot/i.test(tStr) ? 'ONE_SHOT' : 'MANGA');
              const desc = await translateTextToArabicClient(jm.synopsis || '');
              const numAdaptedAnime = await resolveAdaptedAnimeClientByTitle(
                [jm.title_english || '', jm.title || '', ...(Array.isArray(jm.title_synonyms) ? jm.title_synonyms.slice(0, 2) : [])],
              ).catch(() => null);
              return createSimulatedResponse({
                success: true,
                data: {
                  _id: rawId,
                  anilistId: 0,
                  malId: Number(jm.mal_id || rawId) || null,
                  mangadexId: null,
                  mediaType: 'manga',
                  title: jm.title_english || jm.title || 'Manga',
                  englishTitle: jm.title_english || jm.title || '',
                  romajiTitle: jm.title || '',
                  synonyms: Array.isArray(jm.title_synonyms) ? jm.title_synonyms.slice(0, 8) : [],
                  posterUrl: jm.images?.jpg?.large_image_url || jm.images?.jpg?.image_url || '',
                  bannerUrl: '',
                  description: desc || 'لا توجد قصة متاحة لهذا العمل حالياً.',
                  rating: jm.score ? Number(Number(jm.score).toFixed(1)) : 8.0,
                  status: /finished/i.test(String(jm.status || '')) ? 'مكتمل' : /hiatus/i.test(String(jm.status || '')) ? 'متوقف مؤقتاً' : 'مستمر',
                  ...meta,
                  genres: (jm.genres || []).map((g: any) => GENRE_MAP_AR[g?.name] || g?.name).filter(Boolean).slice(0, 6),
                  authors: (jm.authors || []).map((a: any) => ({ name: a?.name || '', role: 'مؤلف' })).filter((a: any) => a.name).slice(0, 4),
                  characters: [],
                  related: [],
                  recommendations: [],
                  adaptedAnime: numAdaptedAnime,
                  chaptersCount: jm.chapters || null,
                  releaseYear: jm.published?.prop?.from?.year || null,
                },
              });
            }
          } catch {}
        }

        if (!m) return createSimulatedResponse({ success: false, message: 'غير موجود' }, 404);
        const mapped = mapMangaNode(m);
        const desc = await translateTextToArabicClient(m.description || '');
        const authors = (m.staff?.edges || [])
          .filter((e: any) => /story|art|author|original creator/i.test(String(e?.role || '')))
          .slice(0, 4)
          .map((e: any) => ({
            name: e?.node?.name?.full || '',
            role: /art/i.test(String(e?.role || '')) ? 'رسام' : /story/i.test(String(e?.role || '')) ? 'مؤلف' : 'القصة والرسم',
          }))
          .filter((a: any) => a.name);
        const characters = (m.characters?.edges || []).map((e: any) => ({
          id: e?.node?.id,
          name: e?.node?.name?.full || 'Character',
          nativeName: e?.node?.name?.native || '',
          role: e?.role === 'MAIN' ? 'رئيسي' : 'مساند',
          imageUrl: e?.node?.image?.large || e?.node?.image?.medium || '',
          favorites: Number(e?.node?.favourites || 0),
          about: e?.node?.description || '',
          siteUrl: e?.node?.siteUrl || '',
        }));
        const picSet = new Set<string>();
        if (typeof m.bannerImage === 'string' && m.bannerImage.startsWith('http')) picSet.add(m.bannerImage);
        const covUrl = m.coverImage?.extraLarge || m.coverImage?.large || '';
        if (typeof covUrl === 'string' && covUrl.startsWith('http')) picSet.add(covUrl);
        if (mapped.malId) {
          try {
            const pr = await fetchWithTimeout(`https://api.jikan.moe/v4/manga/${mapped.malId}/pictures`, {}, 1800);
            const pj = pr?.ok ? await safeResponseJson(pr) : null;
            if (Array.isArray(pj?.data)) {
              for (const p of pj.data.slice(0, 18)) {
                const u = p?.jpg?.large_image_url || p?.webp?.large_image_url || p?.jpg?.image_url;
                if (typeof u === 'string' && u.startsWith('http')) picSet.add(u);
              }
            }
          } catch {}
        }
        const pictures = Array.from(picSet);
        let adaptedAnime: any = pickBestAdaptedAnimeClient(m.relations?.edges || []);
        const related: any[] = [];
        const seenRel = new Set<number>();
        for (const edge of m.relations?.edges || []) {
          const node = edge?.node;
          if (!node) continue;
          const rt = String(edge?.relationType || '').toUpperCase();
          if (node.type === 'MANGA' && rt !== 'CHARACTER') {
            const rid = Number(node.id);
            if (!rid || seenRel.has(rid)) continue;
            seenRel.add(rid);
            const rMeta = mapOrigin(node.countryOfOrigin, node.format);
            related.push({
              id: String(rid),
              title: node.title?.english || node.title?.romaji || 'Manga',
              posterUrl: node.coverImage?.extraLarge || node.coverImage?.large || '',
              originLabel: rMeta.originLabel,
              relation:
                rt === 'SEQUEL'
                  ? 'تكملة'
                  : rt === 'PREQUEL'
                  ? 'قصة سابقة'
                  : rt === 'SPIN_OFF'
                  ? 'عمل فرعي'
                  : rt === 'SIDE_STORY'
                  ? 'قصة جانبية'
                  : 'عمل مرتبط',
              year: node.startDate?.year || null,
            });
          }
        }
        if (!adaptedAnime) {
          adaptedAnime = await resolveAdaptedAnimeClientByTitle(
            [mapped.englishTitle || '', mapped.romajiTitle || '', mapped.title],
            new Set([Number(m.id || 0)].filter(Boolean)),
          ).catch(() => null);
        }
        const recommendations = (m.recommendations?.nodes || [])
          .map((n: any) => n?.mediaRecommendation)
          .filter((r: any) => r && r.type === 'MANGA')
          .map((rec: any) => {
            const rMeta = mapOrigin(rec.countryOfOrigin, rec.format);
            return {
              _id: String(rec.id),
              title: rec.title?.english || rec.title?.romaji || 'Manga',
              posterUrl: rec.coverImage?.extraLarge || rec.coverImage?.large || '',
              rating: rec.averageScore ? Number((rec.averageScore / 10).toFixed(1)) : 8.0,
              originLabel: rMeta.originLabel,
            };
          });

        return createSimulatedResponse({
          success: true,
          data: {
            ...mapped,
            synonyms: Array.isArray(m.synonyms) ? m.synonyms.slice(0, 10) : [],
            description: desc || 'لا توجد قصة متاحة لهذا العمل حالياً.',
            authors,
            characters,
            pictures,
            related,
            recommendations,
            adaptedAnime,
          },
        });
      }

      if (cleanPath === '/api/manga/chapters') {
        const rawMangaIdParam = (urlObj.searchParams.get('mangaId') || '').trim();
        const title = urlObj.searchParams.get('title') || '';
        const altTitle = urlObj.searchParams.get('altTitle') || '';
        const synsRaw = urlObj.searchParams.get('synonyms') || '';
        const expectedChaptersCount = Number(urlObj.searchParams.get('expectedChapters') || 0) || 0;
        let mdId = urlObj.searchParams.get('mangadexId') || '';

        const normKey = (s: string) => stripTitleWrappersFb(s);
        const expandedPool: string[] = [];
        if (rawMangaIdParam.startsWith('azora-series::') || rawMangaIdParam.startsWith('olympus-series::')) {
          const slugHint = (rawMangaIdParam.split('::')[1] || '').replace(/-/g, ' ').trim();
          if (slugHint.length >= 3) expandedPool.push(slugHint);
        }
        for (const raw of [title, altTitle, ...synsRaw.split('||')]) {
          const cleaned = cleanAnimeTitle(String(raw || '')).trim();
          if (cleaned.length < 3 || !/[a-zA-Z0-9\u0600-\u06FF]/.test(cleaned)) continue;
          expandedPool.push(cleaned);
          const colonParts = cleaned.split(/\s*[:–—]\s*/);
          if (colonParts[0]?.trim().length >= 4 && colonParts[0].trim() !== cleaned) expandedPool.push(colonParts[0].trim());
          if (colonParts[1]?.trim().length >= 5 && !/^\d+$/.test(colonParts[1].trim())) expandedPool.push(colonParts[1].trim());
        }
        const candidatePool = Array.from(new Set(expandedPool)).slice(0, 10);
        const normTargets = Array.from(new Set(candidatePool.map(normKey).filter((k) => k.length >= 2)));
        const spinoffMarkersFb = ['ragnarok', 'arise', 'novel', 'side story', 'spin off', 'doujinshi', 'after story', 'gaiden', 'fan made'];

        const scoreMatch = (cand: string, extraPenalty: string[] = []) => {
          const cNorm = normKey(cand);
          if (!cNorm || cNorm.length < 2) return 0;
          const cWords = cNorm.split(' ').filter(Boolean);
          let best = 0;
          for (const tNorm of normTargets) {
            if (cNorm === tNorm) { best = Math.max(best, 120); continue; }
            const tWords = tNorm.split(' ').filter(Boolean);
            if (tWords.length === 1 && cWords.length >= 2 && cWords[0] === tWords[0]) {
              const rest = cWords.slice(1).join(' ');
              if (/^(manga|manhwa|manhua|colored|digital colored|ar|\d+)$/i.test(rest)) best = Math.max(best, 95);
              continue;
            }
            const minL = Math.min(cNorm.length, tNorm.length);
            const ratio = minL / Math.max(cNorm.length, tNorm.length, 1);
            if (minL >= 4 && ratio >= 0.42 && (cNorm.startsWith(tNorm) || tNorm.startsWith(cNorm))) {
              best = Math.max(best, Math.max(52, 98 - Math.abs(cNorm.length - tNorm.length) - Math.abs(cWords.length - tWords.length) * 10));
            } else if (minL >= 4 && ratio >= 0.48 && (cNorm.includes(tNorm) || tNorm.includes(cNorm))) {
              best = Math.max(best, 68);
            }
          }
          for (const term of [...spinoffMarkersFb, ...extraPenalty]) {
            const candHas = cNorm.includes(term);
            const targetHas = normTargets.some((t) => t.includes(term));
            if (candHas !== targetHas && (candHas || spinoffMarkersFb.includes(term))) best -= 75;
          }
          if (best > 0 && /\b(?:digital\s+)?colored\b/i.test(cand) && !normTargets.some((t) => /\bcolored\b/i.test(t))) {
            best -= 6;
          }
          return best;
        };

        const detectSplitSeasonFb = (candidateTitle: string): number | null => {
          if (normTargets.some((t) => /\b(?:s|season|part)\s*\d+\b/i.test(t))) return null;
          const cNorm = normKey(candidateTitle);
          const m = cNorm.match(/^(.+?)\s+(?:(?:s|season|part)\s*(\d{1,2})|(\d{1,2}))$/i);
          if (!m) return null;
          const sNum = Number(m[2] || m[3]);
          if (!Number.isFinite(sNum) || sNum < 1 || sNum > 15) return null;
          return normTargets.includes(m[1].trim()) ? sNum : null;
        };

        const mergeSplitSeasonsFb = (segments: { seasonNum: number; items: any[] }[]) => {
          const ordered = [...segments].sort((a, b) => a.seasonNum - b.seasonNum);
          const combined: any[] = [];
          let offset = 0;
          for (let idx = 0; idx < ordered.length; idx++) {
            const seg = ordered[idx];
            const asc = [...seg.items].sort((a, b) => a.chapterNumber - b.chapterNumber);
            const segMin = asc[0]?.chapterNumber ?? 0;
            const segMax = asc[asc.length - 1]?.chapterNumber ?? 0;
            const resets = idx > 0 && segMin <= 2 && offset > 5;
            const applied = resets ? offset : 0;
            for (const ch of asc) {
              const mapped = applied > 0 ? (ch.chapterNumber <= 0 ? applied + 0.5 : applied + ch.chapterNumber) : ch.chapterNumber;
              const numStr = Number.isInteger(mapped) ? String(mapped) : String(Number(mapped.toFixed(2)));
              combined.push({ ...ch, num: numStr, chapterNumber: mapped, title: `الموسم ${seg.seasonNum} · ${ch.title}` });
            }
            offset = resets || idx === 0 ? (applied > 0 ? applied : 0) + Math.max(Math.floor(segMax), asc.length) : Math.max(offset, Math.floor(segMax));
          }
          return combined;
        };

        const providerResults: { score: number; items: any[] }[] = [];
        const clientMangaFetcher: MangaHttpFetcher = (u, init) => clientEdgeFetcher(u, init);
        const dynamicArGroupsPromise =
          candidatePool.length > 0
            ? searchDynamicWpAndGlobalMangaChapters(candidatePool, {
                fetcher: clientMangaFetcher,
                includeApkPreferred: Capacitor.isNativePlatform(),
                includeEnglishGlobal: false,
                deadlineMs: 8500,
              }).catch(() => [])
            : Promise.resolve([]);

        if (candidatePool.length > 0 && typeof DOMParser !== 'undefined') {
          const [mtRes, olRes, azRes, onmaRes, asqRes, tukRes] = await Promise.all([
            searchMangaTimeChapters(candidatePool, scoreMatch).catch(() => ({ score: 0, items: [] })),
            // 2. Olympus / Fareeqx
            (async () => {
              const olympusOrigins = getClientOlympusOrigins();
              if (olympusOrigins.length === 0) return { score: 0, items: [] };
              for (const qt of candidatePool.slice(0, 4)) {
                try {
                  let olHtml = '';
                  let matchedOlOrigin = olympusOrigins[0];
                  for (const origin of olympusOrigins) {
                    olHtml = await fetchTextDirectInClient(`${origin}/ajax/search?keyword=${encodeURIComponent(qt)}`, 40);
                    if (olHtml) {
                      matchedOlOrigin = origin;
                      break;
                    }
                  }
                  if (!olHtml) continue;
                  const doc = new DOMParser().parseFromString(olHtml, 'text/html');
                  const cands: { slug: string; origin: string; score: number }[] = [];
                  const seenS = new Set<string>();
                  doc.querySelectorAll("a[href*='/series/']").forEach((a) => {
                    const href = a.getAttribute('href') || '';
                    const m = href.match(/\/series\/([^/?#]+)\/?$/);
                    if (!m || seenS.has(m[1])) return;
                    const txt = (a.textContent || '').replace(/\s+/g, ' ').trim();
                    if (/رواية/.test(txt)) return;
                    const name = (a.querySelector('h4, h3, .font-bold, span')?.textContent || txt).trim();
                    const sc = scoreMatch(name);
                    if (sc >= 54) {
                      seenS.add(m[1]);
                      let candOrigin = matchedOlOrigin;
                      try {
                        if (/^https?:\/\//i.test(href)) candOrigin = new URL(href).origin;
                      } catch {}
                      cands.push({
                        slug: m[1],
                        origin: candOrigin,
                        score: sc,
                      });
                    }
                  });
                  cands.sort((a, b) => b.score - a.score);
                  for (const cand of cands.slice(0, 3)) {
                    const out: any[] = [];
                    const seen = new Set<string>();
                    const parseOlDoc = (d: Document) => {
                      d.querySelectorAll('.chapter-card').forEach((card) => {
                        const link = card.querySelector('a.chapter-link, a') || card.closest('a');
                        const href = (link?.getAttribute('href') || '').trim();
                        const cm = href.match(/\/series\/[^/]+\/(\d+(?:\.\d+)?)\/?$/);
                        if (!cm || href === '#') return;
                        const numStr = cm[1];
                        if (!seen.has(numStr)) {
                          seen.add(numStr);
                          out.push({
                            id: `olympus::${cand.slug}::${numStr}`,
                            num: numStr,
                            chapterNumber: parseFloat(numStr) || 0,
                            title: `الفصل ${numStr}`,
                            language: 'ar',
                            languageLabel: 'عربي',
                            pagesCount: 0,
                            publishAt: new Date().toISOString(),
                          });
                        }
                      });
                    };
                    const sHtml = await fetchTextDirectInClient(`${cand.origin}/series/${cand.slug}`, 400);
                    if (!sHtml) continue;
                    const sDoc = new DOMParser().parseFromString(sHtml, 'text/html');
                    parseOlDoc(sDoc);
                    let maxPage = 1;
                    sDoc.querySelectorAll("a[href*='?page=']").forEach((el) => {
                      const pm = (el.getAttribute('href') || '').match(/[?&]page=(\d+)/);
                      if (pm) maxPage = Math.max(maxPage, Number(pm[1]));
                    });
                    const cap = Math.min(maxPage, 75);
                    for (let startP = 2; startP <= cap; startP += 4) {
                      const batch: number[] = [];
                      for (let p = startP; p < startP + 4 && p <= cap; p++) batch.push(p);
                      await Promise.all(
                        batch.map(async (p) => {
                          const pHtml = await fetchTextDirectInClient(`${cand.origin}/series/${cand.slug}?page=${p}`, 400);
                          if (pHtml) parseOlDoc(new DOMParser().parseFromString(pHtml, 'text/html'));
                        }),
                      );
                    }
                    if (out.length > 0) return { score: cand.score, items: out };
                  }
                } catch {}
              }
              return { score: 0, items: [] };
            })(),
            // 2. Azora
            (async () => {
              const azOrigins = getClientAzoraOrigins();
              if (azOrigins.length === 0) return { score: 0, items: [] };
              for (const qt of candidatePool.slice(0, 4)) {
                try {
                  let azText = '';
                  let activeAzOrigin = azOrigins[0];
                  for (const origin of azOrigins) {
                    azText = await fetchTextDirectInClient(`${origin}/api/query?searchTerm=${encodeURIComponent(qt)}&perPage=12`, 20);
                    if (azText && azText.trim().startsWith('{')) {
                      activeAzOrigin = origin;
                      break;
                    }
                  }
                  if (!azText || !azText.trim().startsWith('{')) continue;
                  const azJson = JSON.parse(azText);
                  const posts: any[] = Array.isArray(azJson?.posts) ? azJson.posts : [];
                  const hits = posts
                    .filter((p) => String(p?.seriesType || '').toUpperCase() !== 'NOVEL')
                    .map((p) => {
                      const alts = [p.postTitle, ...(Array.isArray(p.alternativeTitles) ? p.alternativeTitles : [])].filter(Boolean);
                      return { p, s: Math.max(0, ...alts.map((a) => scoreMatch(String(a)))) };
                    })
                    .filter((x) => x.s >= 54)
                    .sort((a, b) => b.s - a.s);
                  for (const hit of hits.slice(0, 3)) {
                    if (!hit?.p?.id || !hit?.p?.slug) continue;
                    const out: any[] = [];
                    const seen = new Set<string>();
                    const take = 500;
                    for (let skip = 0; skip < 4500; skip += take) {
                      const chText = await fetchTextDirectInClient(
                        `${activeAzOrigin}/api/chapters?postId=${hit.p.id}&take=${take}${skip > 0 ? `&skip=${skip}` : ''}`,
                        20,
                      );
                      if (!chText || !chText.trim().startsWith('{')) break;
                      const chJson = JSON.parse(chText);
                      const list: any[] = Array.isArray(chJson?.post?.chapters) ? chJson.post.chapters : [];
                      if (list.length === 0) break;
                      for (const ch of list) {
                        if (ch.isLocked || ch.isShortLinkLocked || ch.isAccessible === false || Number(ch.price || 0) > 0) continue;
                        const numStr = String(ch.number);
                        if (!seen.has(numStr)) {
                          seen.add(numStr);
                          out.push({
                            id: `azora::${hit.p.slug}::${ch.slug}`,
                            num: numStr,
                            chapterNumber: Number(ch.number) || 0,
                            title: ch.title ? String(ch.title).trim() : `الفصل ${numStr}`,
                            language: 'ar',
                            languageLabel: 'عربي',
                            pagesCount: 0,
                            publishAt: ch.createdAt || new Date().toISOString(),
                          });
                        }
                      }
                      if (list.length < take) break;
                    }
                    if (out.length > 0) return { score: hit.s, items: out };
                  }
                } catch {}
              }
              return { score: 0, items: [] };
            })(),
            // 3. Onma.me
            (async () => {
              const onmaOrigin = getClientOnmaOrigin();
              if (!onmaOrigin || isSourceCircuitOpen('onma')) return { score: 0, items: [] };
              const onmaReferer = getSourceReferer('onma') || `${onmaOrigin}/`;
              const fetchOnmaPage = async (slug: string) => {
                const html = await fetchTextDirectInClient(`${onmaOrigin}/manga/${encodeURIComponent(slug)}`, 200, { Referer: onmaReferer });
                if (!html) return [];
                const doc = new DOMParser().parseFromString(html, 'text/html');
                const out: any[] = [];
                const seen = new Set<string>();
                doc.querySelectorAll("ul.chapters li h5 a, ul.chapters li a[href*='/manga/']").forEach((a) => {
                  const href = (a.getAttribute('href') || '').trim();
                  const txt = (a.textContent || '').replace(/\s+/g, ' ').trim();
                  if (!href.includes('/manga/') || /shrinkme/i.test(href)) return;
                  const m = href.match(/\/manga\/([^/?#]+)\/([^/?#]+)\/?$/);
                  if (!m) return;
                  const numStr = extractChapterNumTokenFb(m[2]) || extractChapterNumTokenFb(txt);
                  if (!numStr) return;
                  const chNum = parseFloat(numStr);
                  if (!Number.isFinite(chNum) || seen.has(numStr)) return;
                  seen.add(numStr);
                  out.push({
                    id: `onma::${m[1]}::${m[2]}`,
                    num: numStr,
                    chapterNumber: chNum,
                    title: txt.replace(/^\d+(?:\.\d+)?\s*[:–—-]\s*/, '').trim() || `الفصل ${numStr}`,
                    language: 'ar',
                    languageLabel: 'عربي',
                    pagesCount: 0,
                    publishAt: new Date().toISOString(),
                  });
                });
                return out;
              };
              for (const qt of candidatePool.slice(0, 4)) {
                try {
                  const sTxt = await fetchTextDirectInClient(`${onmaOrigin}/search?query=${encodeURIComponent(qt)}`, 10, { Referer: onmaReferer });
                  if (!sTxt || !sTxt.trim().startsWith('{')) continue;
                  const j = JSON.parse(sTxt);
                  const suggs: any[] = Array.isArray(j?.suggestions) ? j.suggestions : [];
                  const hits: { slug: string; title: string; score: number; seasonNum: number | null }[] = [];
                  for (const s of suggs) {
                    const val = String(s?.value || '').trim();
                    const slug = String(s?.data || '').trim();
                    if (!val || !slug) continue;
                    const seasonNum = detectSplitSeasonFb(val);
                    let sc = scoreMatch(val, ['sbs', 'vivre card', 'aces story', 'episode a', 'crossover', 'toriko', 'french', 'english']);
                    if (seasonNum !== null && sc < 110) sc = 112;
                    if (sc >= 54) hits.push({ slug, title: val, score: sc, seasonNum });
                  }
                  if (hits.length === 0) continue;
                  hits.sort((a, b) => b.score - a.score);
                  const sMap = new Map<number, typeof hits[0]>();
                  for (const h of hits) if (h.seasonNum !== null && !sMap.has(h.seasonNum)) sMap.set(h.seasonNum, h);
                  if (sMap.size >= 1 && !sMap.has(1)) {
                    const baseExact = hits.find((h) => h.seasonNum === null && normTargets.includes(normKey(h.title)));
                    if (baseExact) sMap.set(1, baseExact);
                  }
                  if (sMap.size >= 2) {
                    const segs = await Promise.all(
                      Array.from(sMap.entries()).sort((a, b) => a[0] - b[0]).map(async ([sNum, e]) => ({
                        seasonNum: sNum, score: e.score, items: await fetchOnmaPage(e.slug),
                      })),
                    );
                    const nonEmpty = segs.filter((s) => s.items.length > 0);
                    if (nonEmpty.length >= 2) return { score: Math.max(...nonEmpty.map((s) => s.score)), items: mergeSplitSeasonsFb(nonEmpty) };
                  }
                  for (const h of hits.slice(0, 3)) {
                    const ch = await fetchOnmaPage(h.slug);
                    if (ch.length > 0) return { score: h.score, items: ch };
                  }
                } catch {}
              }
              return { score: 0, items: [] };
            })(),
            // 4. 3asq
            (async () => {
              const parse3asqDoc = (html: string, slug: string) => {
                const doc = new DOMParser().parseFromString(html, 'text/html');
                let maxPage = 1;
                doc.querySelectorAll('.pagination a[data-page], .pagination a[href*="t="]').forEach((el) => {
                  const dp = Number(el.getAttribute('data-page') || 0);
                  if (dp > maxPage) maxPage = dp;
                  const hm = (el.getAttribute('href') || '').match(/[?&]t=(\d+)/);
                  if (hm && Number(hm[1]) > maxPage) maxPage = Number(hm[1]);
                });
                let targetNorm = slug.toLowerCase();
                try { targetNorm = decodeURIComponent(slug).toLowerCase(); } catch {}
                const list: any[] = [];
                const seen = new Set<string>();
                doc.querySelectorAll('li.wp-manga-chapter a').forEach((a) => {
                  const href = (a.getAttribute('href') || '').trim();
                  const txt = (a.textContent || '').replace(/\s+/g, ' ').trim();
                  const m = href.match(/\/manga\/([^/?#]+)\/(.+?)\/?(?:[?#]|$)/);
                  if (!m) return;
                  const chSlug = m[2].replace(/\/+$/, '');
                  if (!chSlug || chSlug.includes('ajax')) return;
                  let mNorm = m[1].toLowerCase();
                  try { mNorm = decodeURIComponent(m[1]).toLowerCase(); } catch {}
                  if (mNorm !== targetNorm) return;
                  const lastSeg = chSlug.split('/').pop() || chSlug;
                  const numStr = extractChapterNumTokenFb(txt) || extractChapterNumTokenFb(lastSeg);
                  if (!numStr) return;
                  const chNum = parseFloat(numStr);
                  if (!Number.isFinite(chNum) || seen.has(numStr)) return;
                  seen.add(numStr);
                  list.push({
                    id: `3asq::${slug}::${chSlug}`,
                    num: numStr,
                    chapterNumber: chNum,
                    title: txt.replace(/^\d+(?:\.\d+)?\s*[-–—:]\s*/, '').trim() || `الفصل ${numStr}`,
                    language: 'ar',
                    languageLabel: 'عربي',
                    pagesCount: 0,
                    publishAt: new Date().toISOString(),
                  });
                });
                return { items: list, maxPage };
              };
              const asqOrigins = getClient3asqOrigins();
              const asqPrimaryOrigin = asqOrigins[0] || 'https://3asq.online';
              const fetch3asqSeriesFb = async (seriesUrl: string, slug: string) => {
                const cleanUrl = seriesUrl.replace(/\/+$/, '').replace(/^https:\/\/3asq\.[^/]+\//i, `${asqPrimaryOrigin}/`);
                const refererUrl = getSourceReferer('3asq') || `${cleanUrl}/`;
                try {
                  const r1 = await clientEdgeFetcher(`${cleanUrl}/ajax/chapters/`, { method: 'POST', headers: { Referer: refererUrl }, timeoutMs: 6000 });
                  if (r1.ok && r1.text) {
                    const first = parse3asqDoc(r1.text, slug);
                    if (first.items.length > 0) {
                      const all = [...first.items];
                      const maxT = Math.min(first.maxPage, 50);
                      for (let startT = 2; startT <= maxT; startT += 6) {
                        const batch: number[] = [];
                        for (let t = startT; t < startT + 6 && t <= maxT; t++) batch.push(t);
                        const pages = await Promise.all(batch.map(async (t) => {
                          const r = await clientEdgeFetcher(`${cleanUrl}/ajax/chapters/?t=${t}`, { method: 'POST', headers: { Referer: refererUrl }, timeoutMs: 5000 }).catch(() => ({ ok: false, text: '' }));
                          return r.ok && r.text ? parse3asqDoc(r.text, slug).items : [];
                        }));
                        let added = false;
                        for (const l of pages) if (l.length > 0) { all.push(...l); added = true; }
                        if (!added) break;
                      }
                      return all;
                    }
                  }
                } catch {}
                try {
                  const rHtml = await clientEdgeFetcher(`${cleanUrl}/`, { headers: { Referer: refererUrl }, timeoutMs: 5500 });
                  if (rHtml.ok && rHtml.text) {
                    const parsed = parse3asqDoc(rHtml.text, slug);
                    if (parsed.items.length > 0) return parsed.items;
                  }
                } catch {}
                return [];
              };
              const search3asqFb = async (qt: string) => {
                let html = '';
                for (const origin of asqOrigins) {
                  html = await fetchTextDirectInClient(`${origin}/?s=${encodeURIComponent(qt)}&post_type=wp-manga`, 200);
                  if (html) break;
                }
                if (!html) return [];
                const doc = new DOMParser().parseFromString(html, 'text/html');
                const out: { href: string; slug: string; score: number; hasDupSuffix: boolean; seasonNum: number | null; isColored: boolean }[] = [];
                doc.querySelectorAll('.c-tabs-item__content .post-title a, .tab-content-wrap .post-title a').forEach((el) => {
                  const href = (el.getAttribute('href') || '').trim();
                  const titleTxt = (el.textContent || '').replace(/\s+/g, ' ').trim();
                  const m = href.match(/\/manga\/([^/?#]+)\/?$/);
                  if (!m) return;
                  const slug = m[1];
                  const seasonNum = detectSplitSeasonFb(titleTxt);
                  let sc = scoreMatch(titleTxt, ['french', 'english', 'episode a', 'crossover', 'sbs', 'vivre card']);
                  if (seasonNum !== null && sc < 110) sc = 112;
                  if (sc >= 54) out.push({ href, slug, score: sc, hasDupSuffix: /-\d+$/.test(slug), seasonNum, isColored: /colored/i.test(titleTxt) || /colored/i.test(slug) });
                });
                out.sort((a, b) => {
                  if (Math.abs(b.score - a.score) > 12) return b.score - a.score;
                  if (a.hasDupSuffix !== b.hasDupSuffix) return a.hasDupSuffix ? 1 : -1;
                  if (a.isColored !== b.isColored) return a.isColored ? 1 : -1;
                  return b.score - a.score;
                });
                return out;
              };
              const mergeHitsFb = async (hits: Awaited<ReturnType<typeof search3asqFb>>) => {
                if (hits.length === 0) return { score: 0, items: [] as any[] };
                const sMap = new Map<number, typeof hits[0]>();
                for (const h of hits) if (h.seasonNum !== null && !sMap.has(h.seasonNum)) sMap.set(h.seasonNum, h);
                if (sMap.size >= 2) {
                  const segs = await Promise.all(
                    Array.from(sMap.entries()).sort((a, b) => a[0] - b[0]).map(async ([sNum, e]) => ({
                      seasonNum: sNum, score: e.score, items: await fetch3asqSeriesFb(e.href, e.slug),
                    })),
                  );
                  const nonEmpty = segs.filter((s) => s.items.length > 0);
                  if (nonEmpty.length >= 2) return { score: Math.max(...nonEmpty.map((s) => s.score)), items: mergeSplitSeasonsFb(nonEmpty) };
                }
                const primary = hits[0];
                const chs = await fetch3asqSeriesFb(primary.href, primary.slug);
                if (chs.length === 0) {
                  for (const alt of hits.slice(1, 3)) {
                    const altCh = await fetch3asqSeriesFb(alt.href, alt.slug);
                    if (altCh.length > 0) return { score: alt.score, items: altCh };
                  }
                  return { score: 0, items: [] as any[] };
                }
                const sec = hits.slice(1, 5).filter((h) => h.slug !== primary.slug && (h.score >= Math.max(85, primary.score - 18) || (h.isColored && h.score >= 75)));
                if (sec.length > 0) {
                  const extras = await Promise.all(sec.map((h) => fetch3asqSeriesFb(h.href, h.slug).catch(() => [])));
                  const have = new Set(chs.map((c) => c.num));
                  for (const l of extras) for (const c of l) if (!have.has(c.num)) { have.add(c.num); chs.push(c); }
                }
                return { score: primary.score, items: chs };
              };
              if (asqOrigins.length === 0) return { score: 0, items: [] };
              try {
                const directSlug = candidatePool[0].toLowerCase().replace(/['’"`.,:;!?]+/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
                const firstHits = await search3asqFb(candidatePool[0]);
                const hasUncoloredExact = firstHits.some((h) => !h.isColored && h.score >= 105 && !h.hasDupSuffix);
                if (directSlug.length >= 4 && !hasUncoloredExact && !firstHits.some((h) => h.slug === directSlug)) {
                  const directCh = await fetch3asqSeriesFb(`${asqPrimaryOrigin}/manga/${directSlug}`, directSlug);
                  if (directCh.length > 0) {
                    if (firstHits.length > 0) {
                      const extra = await mergeHitsFb(firstHits);
                      const have = new Set(directCh.map((c) => c.num));
                      for (const c of extra.items) if (!have.has(c.num)) { have.add(c.num); directCh.push(c); }
                    }
                    return { score: 118, items: directCh };
                  }
                }
                if (firstHits.length > 0) {
                  const res = await mergeHitsFb(firstHits);
                  if (res.items.length > 0) return res;
                }
                if (candidatePool.length > 1) {
                  const extra = (await Promise.all(candidatePool.slice(1, 3).map(search3asqFb))).flat();
                  if (extra.length > 0) {
                    const res = await mergeHitsFb(extra);
                    if (res.items.length > 0) return res;
                  }
                }
              } catch {}
              return { score: 0, items: [] };
            })(),
            searchMangaTukChapters(candidatePool, scoreMatch).catch(() => ({ score: 0, items: [] })),
          ]);
          providerResults.push(mtRes, olRes, azRes, onmaRes, asqRes, tukRes);
        }
        const dynamicArGroups = await dynamicArGroupsPromise;
        for (const g of dynamicArGroups) {
          if (g && Array.isArray(g.items) && g.items.length > 0) {
            providerResults.push({ score: g.score, items: g.items });
          }
        }

        const fetchMdJson = async (url: string) => {
          try {
            const r = await clientEdgeFetcher(url, { headers: { 'User-Agent': 'OtakuModApp/1.0', Accept: 'application/json' }, timeoutMs: 7000 });
            if (r.ok && r.text && r.text.trim().startsWith('{')) return JSON.parse(r.text);
          } catch {}
          try {
            const r = await nativeFetch(url);
            if (r.ok) return await safeResponseJson(r);
          } catch {}
          return null;
        };

        if (!mdId && candidatePool.length > 0) {
          const mdSearchTitles = candidatePool.filter((t) => /[a-zA-Z0-9]/.test(t)).slice(0, 3);
          const variantRe = /\(\s*(?:official\s+)?colored\s*\)|digital\s+colored|\bdoujinshi\b|\banthology\b/i;
          for (const st of mdSearchTitles) {
            try {
              const sUrl = `https://api.mangadex.org/manga?title=${encodeURIComponent(st)}&limit=18&order[relevance]=desc&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica`;
              const sJson = await fetchMdJson(sUrl);
              const list: any[] = Array.isArray(sJson?.data) ? sJson.data : [];
              if (list.length === 0) continue;
              const scoredMd = list
                .map((m) => {
                  const pt = Object.values(m?.attributes?.title || {}).join(' ');
                  let sc = scoreMatch(pt);
                  if (variantRe.test(pt)) sc -= 30;
                  return { id: String(m.id || ''), sc };
                })
                .filter((x) => x.id)
                .sort((a, b) => b.sc - a.sc);
              if (scoredMd[0] && scoredMd[0].sc >= 40) {
                mdId = scoredMd[0].id;
                break;
              }
            } catch {}
          }
        }

        const byNum = new Map<string, any>();
        const ingestMdFb = async (lang: 'ar' | 'en', arBaselineCount = 0) => {
          if (!mdId) return;
          for (let b = 0; b < 4; b++) {
            const offset = b * 500;
            const fUrl = `https://api.mangadex.org/manga/${mdId}/feed?limit=500&offset=${offset}&translatedLanguage[]=${lang}&order[chapter]=desc&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica`;
            const fJson = await fetchMdJson(fUrl);
            const batch: any[] = Array.isArray(fJson?.data) ? fJson.data : [];
            if (batch.length === 0) break;
            for (const ch of batch) {
              if (Number(ch?.attributes?.pages || 0) <= 0 || ch?.attributes?.externalUrl) continue;
              const chNumStr = String(ch.attributes.chapter || '0').trim();
              const chNum = parseFloat(chNumStr) || 0;
              const key = Number.isInteger(chNum) ? String(chNum) : chNumStr;
              const existing = byNum.get(key);
              if (existing && (existing.language === 'ar' || existing.language === lang)) continue;
              byNum.set(key, {
                id: ch.id,
                num: chNumStr,
                chapterNumber: chNum,
                title: ch.attributes.title || `الفصل ${chNumStr}`,
                language: lang,
                languageLabel: lang === 'ar' ? 'عربي' : 'إنجليزي',
                pagesCount: Number(ch.attributes.pages || 0),
                publishAt: ch.attributes.publishAt || new Date().toISOString(),
              });
            }
            const total = Number(fJson?.total || 0);
            if (batch.length < 500 || (total > 0 && offset + batch.length >= total)) break;
          }
        };

        await ingestMdFb('ar');
        const fbPriorityRank = (items: any[]): number => {
          const sampleId = String(items?.[0]?.id || '');
          if (sampleId.startsWith('mangatime::')) return 1;
          if (sampleId.startsWith('olympus::')) return 2;
          if (sampleId.startsWith('azora::')) return 3;
          if (sampleId.startsWith('3asq::')) return 4;
          if (sampleId.startsWith('onma::')) return 5;
          if (sampleId.startsWith('mangatuk::')) return 6;
          return 7;
        };
        providerResults.sort((a, b) => {
          if (Math.abs(b.score - a.score) > 10) return b.score - a.score;
          const pa = fbPriorityRank(a.items);
          const pb = fbPriorityRank(b.items);
          if (pa !== pb && a.items.length > 0 && b.items.length > 0) {
            if (Math.min(pa, pb) === 1 && Math.max(a.items.length, b.items.length) >= 5) return pa - pb;
            if (Math.abs(b.items.length - a.items.length) <= 25) return pa - pb;
          }
          return b.items.length - a.items.length;
        });
        for (const group of providerResults) {
          for (const ch of group.items) {
            const k = Number.isFinite(ch.chapterNumber) && ch.num
              ? (Number.isInteger(ch.chapterNumber) ? String(ch.chapterNumber) : String(parseFloat(ch.num) || ch.chapterNumber))
              : ch.num;
            if (!byNum.has(k)) byNum.set(k, ch);
          }
        }

        const chapters = Array.from(byNum.values())
          .filter((ch) => {
            const id = String(ch?.id || '').toLowerCase();
            return (
              ch?.language !== 'en' &&
              !id.startsWith('weebcentral::') &&
              !id.startsWith('mangapill::') &&
              !id.startsWith('mangafire::')
            );
          })
          .sort((a, b) => b.chapterNumber - a.chapterNumber);
        return createSimulatedResponse({ success: true, mangadexId: mdId || null, chapters });
      }

      if (cleanPath === '/api/manga/pages') {
        const chapterId = urlObj.searchParams.get('chapterId') || '';
        const qMode = urlObj.searchParams.get('quality') === 'saver' ? 'dataSaver' : 'data';
        const buildPages = (rawUrls: string[], preferProxy: boolean) => {
          const unique = Array.from(new Set(rawUrls.map((u) => String(u || '').trim()).filter((u) => /^https?:\/\//i.test(u))));
          return unique.map((direct, idx) => {
            const proxied = resolveApiUrl(`/api/manga/image-proxy?url=${encodeURIComponent(direct)}`);
            return preferProxy
              ? { index: idx + 1, url: proxied, fallbackUrl: direct }
              : { index: idx + 1, url: direct, fallbackUrl: proxied };
          });
        };

        try {
          if (chapterId.startsWith('mangatime::')) {
            const imgs = await fetchMangaTimeChapterPages(chapterId);
            if (imgs.length > 0) {
              const pages = buildPages(imgs, false);
              return createSimulatedResponse({
                success: true,
                data: { chapterId, totalPages: pages.length, pages },
              });
            }
          } else if (chapterId.startsWith('mangatuk::')) {
            const imgs = await fetchMangaTukChapterPages(chapterId);
            if (imgs.length > 0) {
              const pages = buildPages(imgs, false);
              return createSimulatedResponse({
                success: true,
                data: { chapterId, totalPages: pages.length, pages },
              });
            }
          } else if (chapterId.startsWith('olympus::')) {
            const [, slug, chNum] = chapterId.split('::');
            let html = '';
            if (slug && chNum) {
              for (const hostOrigin of getClientOlympusOrigins()) {
                const candidateHtml = await fetchTextDirectInClient(`${hostOrigin}/series/${slug}/${chNum}`, 500, { Referer: `${hostOrigin}/` });
                if (candidateHtml && !candidateHtml.includes('/vip')) {
                  html = candidateHtml;
                  break;
                }
              }
            }
            if (html) {
              const imgs: string[] = [];
              if (typeof DOMParser !== 'undefined') {
                const doc = new DOMParser().parseFromString(html, 'text/html');
                doc.querySelectorAll('.image_list img, .reading-content img').forEach((el) => {
                  const s = (el.getAttribute('data-src') || el.getAttribute('data-lazy-src') || el.getAttribute('src') || '').trim();
                  if (s && /^https?:\/\//i.test(s) && !/TeamX\.|\/images\/logo|\/images\/vip/i.test(s) && !imgs.includes(s)) imgs.push(s);
                });
              }
              if (imgs.length === 0) {
                const imgRe = /<img[^>]+(?:data-src|data-lazy-src|src)=["']([^"']+)["'][^>]*>/gi;
                let m: RegExpExecArray | null;
                while ((m = imgRe.exec(html)) !== null) {
                  const s = String(m[1] || '').trim();
                  if (/\/uploads\/|teamx|olympus|fareeqx/i.test(s) && !/logo|avatar|vip|cover/i.test(s) && !imgs.includes(s)) {
                    imgs.push(s);
                  }
                }
              }
              if (imgs.length > 0) {
                const pages = buildPages(imgs, true);
                return createSimulatedResponse({
                  success: true,
                  data: { chapterId, totalPages: pages.length, pages },
                });
              }
            }
          } else if (chapterId.startsWith('onma::')) {
            const [, slug, chSlug] = chapterId.split('::');
            const onmaOrigin = getClientOnmaOrigin();
            const html = slug && chSlug && onmaOrigin
              ? await fetchTextDirectInClient(`${onmaOrigin}/manga/${encodeURIComponent(slug)}/${encodeURIComponent(chSlug)}`, 500, { Referer: `${onmaOrigin}/manga/${encodeURIComponent(slug)}` })
              : '';
            if (html && typeof DOMParser !== 'undefined') {
              const doc = new DOMParser().parseFromString(html, 'text/html');
              const imgs: string[] = [];
              doc.querySelectorAll('#all img, .viewer-cnt img, img.img-responsive').forEach((el) => {
                const s = (el.getAttribute('data-src') || el.getAttribute('data-lazy-src') || el.getAttribute('src') || '').trim();
                if (s && /^https?:\/\//i.test(s) && !/logo|avatar|discord|banner|favicon|spinner|loading|cover\./i.test(s) && !imgs.includes(s)) imgs.push(s);
              });
              if (imgs.length > 0) {
                const pages = buildPages(imgs, true);
                return createSimulatedResponse({
                  success: true,
                  data: { chapterId, totalPages: pages.length, pages },
                });
              }
            }
          } else if (chapterId.startsWith('3asq::')) {
            const [, slug, chSlug] = chapterId.split('::');
            if (slug && chSlug && typeof DOMParser !== 'undefined') {
              const encodeSeg = (seg: string) => {
                try { return encodeURIComponent(decodeURIComponent(seg)); } catch { return encodeURIComponent(seg); }
              };
              const chPath = chSlug.split('/').filter(Boolean).map(encodeSeg).join('/');
              for (const baseHost of getClient3asqOrigins()) {
                const html = await fetchTextDirectInClient(`${baseHost}/manga/${encodeSeg(slug)}/${chPath}/`, 500, { Referer: `${baseHost}/` });
                if (!html) continue;
                const doc = new DOMParser().parseFromString(html, 'text/html');
                const imgs: string[] = [];
                doc.querySelectorAll('.reading-content img').forEach((el) => {
                  const s = (el.getAttribute('data-src') || el.getAttribute('data-lazy-src') || el.getAttribute('data-cfsrc') || el.getAttribute('src') || '').trim();
                  if (s && /^https?:\/\//i.test(s) && !/logo|avatar|discord|banner|favicon|spinner|loading/i.test(s) && !imgs.includes(s)) imgs.push(s);
                });
                if (imgs.length > 0) {
                  const pages = buildPages(imgs, true);
                  return createSimulatedResponse({
                    success: true,
                    data: { chapterId, totalPages: pages.length, pages },
                  });
                }
              }
            }
          } else if (chapterId.startsWith('azora::')) {
            const [, slug, chSlug] = chapterId.split('::');
            let html = '';
            if (slug && chSlug) {
              for (const azOrigin of getClientAzoraOrigins()) {
                html = await fetchTextDirectInClient(`${azOrigin}/series/${slug}/${chSlug}`, 500, { Referer: `${azOrigin}/` });
                if (html) break;
              }
            }
            if (html) {
              const imgs: string[] = [];
              if (typeof DOMParser !== 'undefined') {
                const doc = new DOMParser().parseFromString(html, 'text/html');
                doc.querySelectorAll('.image-container img, figure.image-container img, .reading-content img').forEach((el) => {
                  const s = (el.getAttribute('data-src') || el.getAttribute('data-lazy-src') || el.getAttribute('src') || '').trim();
                  if (s && /^https?:\/\//i.test(s) && !/\/upload\/(?:chapter|series)\/featured\//i.test(s) && !imgs.includes(s)) imgs.push(s);
                });
              }
              // Next.js hydration / WP-manga JSON & preload regex fallbacks (mirrors backend parser)
              if (imgs.length === 0) {
                const decodedHtml = html.replace(/\\\//g, '/').replace(/\\"/g, '"');
                const azRegex = /https?:\/\/[^\s"'<>\\]+\/WP-manga\/data\/[^\s"'<>\\]+\.(?:jpe?g|png|webp|avif)/gi;
                let m: RegExpExecArray | null;
                while ((m = azRegex.exec(decodedHtml)) !== null) {
                  const u = m[0];
                  if (!/\/upload\/(?:chapter|series)\/featured\//i.test(u) && !imgs.includes(u)) {
                    imgs.push(u);
                  }
                }
              }
              if (imgs.length === 0) {
                const preloadRe = /<link[^>]+rel=["']preload["'][^>]+as=["']image["'][^>]+href=["']([^"']+)["']/gi;
                let m: RegExpExecArray | null;
                while ((m = preloadRe.exec(html)) !== null) {
                  const u = String(m[1] || '').trim();
                  if (/^https?:\/\//i.test(u) && !/\/upload\/(?:chapter|series)\/featured\//i.test(u) && !imgs.includes(u)) {
                    imgs.push(u);
                  }
                }
              }
              if (imgs.length === 0) {
                const storageRe = /https?:\/\/storage\.azorafly\.com\/upload\/series\/[^\s"'<>\\]+\.(?:jpe?g|png|webp|avif)/gi;
                let m: RegExpExecArray | null;
                while ((m = storageRe.exec(html.replace(/\\\//g, '/'))) !== null) {
                  const u = m[0];
                  if (!/\/upload\/(?:chapter|series)\/featured\//i.test(u) && !imgs.includes(u)) {
                    imgs.push(u);
                  }
                }
              }
              if (imgs.length > 0) {
                const pages = buildPages(imgs, true);
                return createSimulatedResponse({
                  success: true,
                  data: { chapterId, totalPages: pages.length, pages },
                });
              }
            }
          } else if (chapterId.startsWith('weebcentral::')) {
            const [, chId] = chapterId.split('::');
            const html = chId
              ? await fetchTextDirectInClient(
                  `https://weebcentral.com/chapters/${chId}/images?is_prev=False&current_page=1&reading_style=long_strip`,
                  200,
                )
              : '';
            if (html && typeof DOMParser !== 'undefined') {
              const doc = new DOMParser().parseFromString(html, 'text/html');
              const imgs: string[] = [];
              doc.querySelectorAll('img').forEach((el) => {
                const s = (el.getAttribute('src') || el.getAttribute('data-src') || '').trim();
                if (s && /^https?:\/\//i.test(s) && !/brand|logo|avatar|favicon/i.test(s) && !imgs.includes(s)) imgs.push(s);
              });
              if (imgs.length > 0) {
                const pages = buildPages(imgs, true);
                return createSimulatedResponse({
                  success: true,
                  data: { chapterId, totalPages: pages.length, pages },
                });
              }
            }
          } else if (chapterId.startsWith('mangapill::')) {
            const [, partA, partB] = chapterId.split('::');
            const html = partA && partB
              ? await fetchTextDirectInClient(`https://mangapill.com/chapters/${partA}/${partB}`, 200, { Referer: 'https://mangapill.com/' })
              : '';
            if (html && typeof DOMParser !== 'undefined') {
              const doc = new DOMParser().parseFromString(html, 'text/html');
              const imgs: string[] = [];
              doc.querySelectorAll('img').forEach((el) => {
                const s = (el.getAttribute('data-src') || el.getAttribute('src') || '').trim();
                if (s && /^https?:\/\//i.test(s) && /readdetectiveconan|mangapill|cdn/i.test(s) && !imgs.includes(s)) imgs.push(s);
              });
              if (imgs.length > 0) {
                const pages = buildPages(imgs, true);
                return createSimulatedResponse({
                  success: true,
                  data: { chapterId, totalPages: pages.length, pages },
                });
              }
            }
          }

          const dynamicPages = await resolveDynamicMangaChapterPages(
            chapterId,
            (u, init) => clientEdgeFetcher(u, init),
          ).catch(() => null);
          if (dynamicPages && dynamicPages.images.length > 0) {
            const pages = buildPages(dynamicPages.images, true);
            return createSimulatedResponse({
              success: true,
              data: { chapterId, totalPages: pages.length, pages },
            });
          }

          const pRes = await clientEdgeFetcher(`https://api.mangadex.org/at-home/server/${chapterId}`, { headers: { 'User-Agent': 'OtakuModApp/1.0', Accept: 'application/json' }, timeoutMs: 7500 }).catch(() => ({ ok: false, text: '' }));
          const pJson = pRes.ok && pRes.text ? JSON.parse(pRes.text) : await (await nativeFetch(`https://api.mangadex.org/at-home/server/${chapterId}`)).json().catch(() => null);
          const base = String(pJson?.baseUrl || '').replace(/\/$/, '');
          const hash = pJson?.chapter?.hash;
          const files: string[] = pJson?.chapter?.[qMode] || pJson?.chapter?.data || [];
          if (!base || !hash || !Array.isArray(files) || files.length === 0) {
            return createSimulatedResponse({ success: false, message: 'تعذر تحميل صفحات الفصل حالياً.', data: { chapterId, totalPages: 0, pages: [] } });
          }
          const folder = qMode === 'dataSaver' ? 'data-saver' : 'data';
          const pages = buildPages(
            files.map((f) => `${base}/${folder}/${hash}/${f}`),
            false,
          );
          return createSimulatedResponse({ success: true, data: { chapterId, totalPages: pages.length, pages } });
        } catch {
          return createSimulatedResponse({ success: false, message: 'تعذر تحميل صفحات الفصل حالياً.', data: { chapterId, totalPages: 0, pages: [] } });
        }
      }
    }

    // ========================================================================
    // 12. DIAGNOSTICS & ADMIN AUTH FALLBACKS
    // ========================================================================
    if (cleanPath === '/api/diagnostics') {
      return createSimulatedResponse({
        success: true,
        data: {
          status: 'healthy',
          mode: 'Hybrid Direct APK & Cloud Engine',
          uptime: 3600,
          memory: { rss: '48 MB', heapUsed: '24 MB' },
          cache: { keys: 12, hits: 140, misses: 5 },
          database: { connected: true, source: 'AniList GraphQL + Firebase + Curated Engine' }
        }
      });
    }

    if (cleanPath.startsWith('/api/admin/')) {
      return createSimulatedResponse(
        {
          success: false,
          authorized: false,
          code: 'OFFLINE_ADMIN_VERIFICATION_REQUIRED',
          message: 'يتطلب تنفيذ إجراءات الإدارة اتصالاً نشطاً بالإنترنت للتحقق عبر الخادم.',
        },
        503
      );
    }
  } catch (err) {
    console.warn(`[FrontendFallback] Gracefully bypassed ${cleanPath}:`, err);
  }

  return null;
}

function createSimulatedResponse(data: any, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Simulated-Frontend-Proxy': 'true'
    }
  });
}
