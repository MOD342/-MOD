import * as cheerio from "cheerio";
import { serverCache } from "./cacheService";
import { cleanAnimeTitle, normalizeConfusableLatin } from "../utils/animeTitleCleaner";
import { GENRE_TAXONOMY, splitAniListGenresAndTags } from "../utils/genreTaxonomy";
import {
  getPrimarySourceOrigin,
  getSourceOrigins,
  isOriginCircuitOpen,
  recordSourceFailure,
  recordSourceSuccess,
} from "../sources/registry";
import {
  needsArabicTranslation,
  smartQueryTranslator,
  translateGenresListToArabic,
  translateToArabic,
} from "../api/helpers/translation";
import { isJikanCircuitOpen } from "../api/helpers/jikanClient";
import { scoreTitleCandidateUnified } from "../sources/titleMatcher";
import {
  extractMangaChapterNumberToken,
  resolveDynamicMangaChapterPages,
  searchDynamicWpAndGlobalMangaChapters,
} from "../sources/mangaGenericWp";
import {
  fetchMangaTimeChapterPages,
  fetchMangaTukChapterPages,
  searchMangaTimeChapters,
  searchMangaTukChapters,
} from "../sources/arabicApiConnectors";

const ANILIST_ENDPOINT = "https://graphql.anilist.co";
const MANGADEX_API = "https://api.mangadex.org";
const getAzoraOrigins = () => getSourceOrigins("azora", { fallbackOrigins: ["https://azorafly.com", "https://azoramoon.com"] });
const getPrimaryAzoraOrigin = () => getPrimarySourceOrigin("azora", "https://azorafly.com");
const getOlympusOrigins = () => getSourceOrigins("olympus", { fallbackOrigins: ["https://fareeqx.com", "https://olympustaff.com"] });
const get3asqOrigins = () => getSourceOrigins("3asq", { fallbackOrigins: ["https://3asq.online", "https://3asq.org"] });
const inFlightManga = new Map<string, Promise<any>>();

function coalesceManga<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = inFlightManga.get(key);
  if (existing) return existing as Promise<T>;
  const p = fn().finally(() => {
    inFlightManga.delete(key);
  });
  inFlightManga.set(key, p);
  return p;
}

export type MangaOriginFilter = "ALL" | "JP" | "KR" | "CN";

export interface MangaListItem {
  _id: string;
  anilistId: number;
  malId?: number | null;
  mangadexId?: string | null;
  mediaType: "manga";
  title: string;
  englishTitle?: string;
  romajiTitle?: string;
  nativeTitle?: string;
  synonyms?: string[];
  posterUrl: string;
  bannerUrl?: string;
  rating: number;
  status: string;
  countryOfOrigin: "JP" | "KR" | "CN" | string;
  mediaFormat: "manga" | "manhwa" | "manhua" | "oneshot";
  originLabel: string;
  defaultReadingMode: "webtoon" | "paged";
  genres: string[];
  chaptersCount?: number | null;
  volumesCount?: number | null;
  releaseYear?: number | null;
  latestChapterLabel?: string;
}

export interface MangaChapterItem {
  id: string;
  num: string;
  chapterNumber: number;
  volume?: string | null;
  title: string;
  language: "ar" | "en";
  languageLabel: string;
  pagesCount: number;
  publishAt: string;
  groupName?: string;
}

export interface MangaRecentChapterItem {
  id: string;
  mangaId: string;
  mangadexId?: string | null;
  title: string;
  posterUrl: string;
  chapterId: string;
  chapterNum: string;
  chapterNumber: number;
  chapterTitle?: string;
  language: "ar" | "en";
  languageLabel: string;
  countryOfOrigin: "JP" | "KR" | "CN";
  mediaFormat: "manga" | "manhwa" | "manhua" | "oneshot";
  originLabel: string;
  defaultReadingMode: "webtoon" | "paged";
  publishAt: string;
  source: "azora" | "olympus" | "mangadex";
}

const GENRE_AR_TO_EN: Record<string, string> = {
  أكشن: "Action",
  مغامرات: "Adventure",
  كوميدي: "Comedy",
  دراما: "Drama",
  فانتازيا: "Fantasy",
  خيالي: "Fantasy",
  إيسيكاي: "Isekai",
  رعب: "Horror",
  غموض: "Mystery",
  نفسي: "Psychological",
  رومانسي: "Romance",
  "خيال علمي": "Sci-Fi",
  "شريحة من الحياة": "Slice of Life",
  رياضي: "Sports",
  خوارق: "Supernatural",
  "قوى خارقة": "Supernatural",
  إثارة: "Thriller",
  "إثارة وتشويق": "Thriller",
  ميكا: "Mecha",
  "ميكا (آليات)": "Mecha",
  آليات: "Mecha",
  موسيقى: "Music",
  إيتشي: "Ecchi",
  شونين: "Shounen",
  سينين: "Seinen",
  "فنون قتالية": "Martial Arts",
  تاريخي: "Historical",
  مدرسي: "School",
};

export const MANGA_GENRES_LIST = GENRE_TAXONOMY.map((g) => ({
  id: g.id,
  name: g.name,
  nameAr: g.nameAr,
}));

const CURATED_FALLBACK_MANGA: MangaListItem[] = [
  {
    _id: "105398",
    anilistId: 105398,
    malId: 121496,
    mediaType: "manga",
    title: "Solo Leveling",
    englishTitle: "Solo Leveling",
    romajiTitle: "Na Honjaman Level Up",
    posterUrl: "https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx105398-b673Vt5ZSuz3.jpg",
    bannerUrl: "https://s4.anilist.co/file/anilistcdn/media/manga/banner/105398-4UrEUG1F5D6V.jpg",
    rating: 8.7,
    status: "مكتمل",
    countryOfOrigin: "KR",
    mediaFormat: "manhwa",
    originLabel: "مانهوا",
    defaultReadingMode: "webtoon",
    genres: ["أكشن", "مغامرات", "فانتازيا"],
    chaptersCount: 200,
    releaseYear: 2018,
  },
  {
    _id: "30002",
    anilistId: 30002,
    malId: 2,
    mediaType: "manga",
    title: "Berserk",
    englishTitle: "Berserk",
    romajiTitle: "Berserk",
    posterUrl: "https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx30002-7EzO7o21jzeF.jpg",
    bannerUrl: "https://s4.anilist.co/file/anilistcdn/media/manga/banner/30002-75M7wJ922Q28.jpg",
    rating: 9.3,
    status: "مستمر",
    countryOfOrigin: "JP",
    mediaFormat: "manga",
    originLabel: "مانجا",
    defaultReadingMode: "paged",
    genres: ["أكشن", "مغامرات", "دراما", "فانتازيا", "رعب"],
    chaptersCount: null,
    releaseYear: 1989,
  },
  {
    _id: "119257",
    anilistId: 119257,
    malId: 132214,
    mediaType: "manga",
    title: "Omniscient Reader's Viewpoint",
    englishTitle: "Omniscient Reader",
    romajiTitle: "Jeonjijeok Dokja Sijeom",
    posterUrl: "https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx119257-K66b51o8b4z9.jpg",
    bannerUrl: "https://s4.anilist.co/file/anilistcdn/media/manga/banner/119257-6N9c2R6f8T9Z.jpg",
    rating: 8.8,
    status: "مستمر",
    countryOfOrigin: "KR",
    mediaFormat: "manhwa",
    originLabel: "مانهوا",
    defaultReadingMode: "webtoon",
    genres: ["أكشن", "مغامرات", "فانتازيا"],
    chaptersCount: null,
    releaseYear: 2020,
  },
  {
    _id: "30013",
    anilistId: 30013,
    malId: 13,
    mediaType: "manga",
    title: "One Piece",
    englishTitle: "One Piece",
    romajiTitle: "ONE PIECE",
    posterUrl: "https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx30013-ulXvn0SmokeH.png",
    bannerUrl: "https://s4.anilist.co/file/anilistcdn/media/manga/banner/30013-bN30x19d1y2G.jpg",
    rating: 9.1,
    status: "مستمر",
    countryOfOrigin: "JP",
    mediaFormat: "manga",
    originLabel: "مانجا",
    defaultReadingMode: "paged",
    genres: ["أكشن", "مغامرات", "كوميدي", "فانتازيا"],
    chaptersCount: null,
    releaseYear: 1997,
  },
  {
    _id: "105778",
    anilistId: 105778,
    malId: 116778,
    mediaType: "manga",
    title: "Chainsaw Man",
    englishTitle: "Chainsaw Man",
    romajiTitle: "Chainsaw Man",
    posterUrl: "https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx105778-74YTFQggquDo.png",
    bannerUrl: "https://s4.anilist.co/file/anilistcdn/media/manga/banner/105778-8E7kM28n1L7L.jpg",
    rating: 8.6,
    status: "مستمر",
    countryOfOrigin: "JP",
    mediaFormat: "manga",
    originLabel: "مانجا",
    defaultReadingMode: "paged",
    genres: ["أكشن", "رعب", "خوارق"],
    chaptersCount: null,
    releaseYear: 2018,
  },
  {
    _id: "115644",
    anilistId: 115644,
    malId: 121942,
    mediaType: "manga",
    title: "The Beginning After The End",
    englishTitle: "The Beginning After The End",
    romajiTitle: "TBATE",
    posterUrl: "https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx115644-29d7S4jS6x7h.jpg",
    bannerUrl: "",
    rating: 8.5,
    status: "مستمر",
    countryOfOrigin: "KR",
    mediaFormat: "manhwa",
    originLabel: "مانهوا",
    defaultReadingMode: "webtoon",
    genres: ["أكشن", "مغامرات", "فانتازيا"],
    chaptersCount: null,
    releaseYear: 2018,
  },
];

const MANGA_MEDIA_FRAGMENT = `
  id
  idMal
  countryOfOrigin
  format
  status
  chapters
  volumes
  averageScore
  meanScore
  genres
  isAdult
  tags {
    name
  }
  startDate {
    year
    month
    day
  }
  title {
    romaji
    english
    native
  }
  synonyms
  coverImage {
    extraLarge
    large
  }
  bannerImage
  description(asHtml: false)
`;

function normalizeMangaStatus(statusRaw?: string): string {
  const s = String(statusRaw || "").toUpperCase().trim();
  if (s === "FINISHED") return "مكتمل";
  if (s === "RELEASING") return "مستمر";
  if (s === "HIATUS") return "متوقف مؤقتاً";
  if (s === "CANCELLED") return "ملغي";
  if (s === "NOT_YET_RELEASED") return "قادم";
  return "مستمر";
}

function getOriginMeta(countryRaw?: string, formatRaw?: string, tags?: any[]): {
  countryOfOrigin: "JP" | "KR" | "CN";
  mediaFormat: "manga" | "manhwa" | "manhua" | "oneshot";
  originLabel: string;
  defaultReadingMode: "webtoon" | "paged";
} {
  const c = String(countryRaw || "JP").toUpperCase();
  const fmt = String(formatRaw || "").toUpperCase();
  const hasWebtoonTag = Array.isArray(tags)
    ? tags.some((t) => /webtoon|long strip|full color/i.test(String(t?.name || t || "")))
    : false;

  if (c === "KR") {
    return {
      countryOfOrigin: "KR",
      mediaFormat: "manhwa",
      originLabel: "مانهوا",
      defaultReadingMode: "webtoon",
    };
  }
  if (c === "CN" || c === "TW") {
    return {
      countryOfOrigin: "CN",
      mediaFormat: "manhua",
      originLabel: "مانها",
      defaultReadingMode: "webtoon",
    };
  }
  return {
    countryOfOrigin: "JP",
    mediaFormat: fmt === "ONE_SHOT" ? "oneshot" : "manga",
    originLabel: fmt === "ONE_SHOT" ? "ون شوت" : "مانجا",
    defaultReadingMode: hasWebtoonTag ? "webtoon" : "paged",
  };
}

function mapAniListMangaItem(media: any): MangaListItem | null {
  if (!media || media.isAdult) return null;
  const aniId = Number(media.id);
  if (!aniId) return null;

  const rawTitle = media.title?.english || media.title?.romaji || media.title?.native || "Manga";
  const score = media.averageScore
    ? Number((media.averageScore / 10).toFixed(1))
    : media.meanScore
      ? Number((media.meanScore / 10).toFixed(1))
      : 8.0;

  const meta = getOriginMeta(media.countryOfOrigin, media.format, media.tags);

  const synonyms = Array.isArray(media.synonyms)
    ? media.synonyms
        .map((s: any) => String(s || "").trim())
        .filter((s: string) => s.length >= 2 && s.length <= 120)
        .slice(0, 8)
    : [];

  return {
    _id: String(aniId),
    anilistId: aniId,
    malId: media.idMal || null,
    mediaType: "manga",
    title: cleanAnimeTitle(rawTitle) || rawTitle,
    englishTitle: media.title?.english || rawTitle,
    romajiTitle: media.title?.romaji || "",
    nativeTitle: media.title?.native || "",
    synonyms,
    posterUrl: media.coverImage?.extraLarge || media.coverImage?.large || "",
    bannerUrl: media.bannerImage || "",
    rating: score,
    status: normalizeMangaStatus(media.status),
    countryOfOrigin: meta.countryOfOrigin,
    mediaFormat: meta.mediaFormat,
    originLabel: meta.originLabel,
    defaultReadingMode: meta.defaultReadingMode,
    genres: translateGenresListToArabic(media.genres || []).slice(0, 6),
    chaptersCount: typeof media.chapters === "number" ? media.chapters : null,
    volumesCount: typeof media.volumes === "number" ? media.volumes : null,
    releaseYear: media.startDate?.year || null,
  };
}

async function queryAniListManga(query: string, variables: Record<string, any> = {}, ttlMs = 45 * 60 * 1000): Promise<any> {
  const cacheKey = `anilist_manga_v1_${Buffer.from(JSON.stringify({ q: query.slice(0, 90), v: variables })).toString("base64")}`;
  const cached = await serverCache.get<any>(cacheKey, false);
  if (cached !== null) return cached;

  return coalesceManga(cacheKey, async () => {

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetch(ANILIST_ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/125.0.0.0",
        },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(5500),
      });
      if (res.status === 429) {
        await new Promise((r) => setTimeout(r, 900 * attempt));
        continue;
      }
      if (!res.ok) throw new Error(`AniList HTTP ${res.status}`);
      const json = await res.json();
      if (json?.data) {
        await serverCache.set(cacheKey, json.data, ttlMs);
        return json.data;
      }
    } catch (err) {
      if (attempt === 2) {
        const stale = await serverCache.get<any>(cacheKey, true);
        if (stale !== null) return stale;
        throw err;
      }
      await new Promise((r) => setTimeout(r, 350));
    }
  }
  return null;
  });
}

export function buildImageProxyUrl(rawUrl: string): string {
  if (!rawUrl) return "";
  if (rawUrl.startsWith("/api/manga/image-proxy")) return rawUrl;
  return `/api/manga/image-proxy?url=${encodeURIComponent(rawUrl)}`;
}

async function fetchJsonSafe(url: string, timeoutMs = 6500): Promise<any> {
  const res = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "AnimeModReader/1.0",
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} from ${url}`);
  }
  const text = await res.text();
  const trimmed = text.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) {
    throw new Error(`Non-JSON response from ${url}`);
  }
  return JSON.parse(trimmed);
}

function normalizeTitleKey(str: string): string {
  return String(str || "")
    .toLowerCase()
    .replace(/['’"`.,:;!?()[\]{}\-–—_/\\]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const TITLE_WRAPPER_RE = /\b(manga|manhwa|manhua|webtoon|comic|raw|ar)\b/gi;
const AR_TITLE_WRAPPER_RE = /(?:^|\s)(?:مانجا|مانهوا|مانها|ويب\s*تون|مترجمة|مترجم|كاملة|اون\s*لاين)(?=\s|$)/g;

function stripTitleWrappers(str: string): string {
  return normalizeTitleKey(str)
    .replace(AR_TITLE_WRAPPER_RE, " ")
    .replace(TITLE_WRAPPER_RE, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractChapterNumToken(rawText: string, slugSegment = ""): string | null {
  const withoutDates = String(rawText || "")
    .replace(/\b\d{4}[-/]\d{1,2}[-/]\d{1,2}\b/g, " ")
    .replace(/\b\d{1,2}[-/]\d{1,2}[-/]\d{2,4}\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const explicitText = withoutDates.match(/(?:chapter|ch\.?|episode|ep\.?|الفصل|#)\s*(\d+(?:\.\d+)?)/i);
  if (explicitText) return explicitText[1];
  const explicitSlug = String(slugSegment || "").match(/(?:^|[\/_-])(?:chapter|ch)[_-]?(\d+(?:\.\d+)?)(?:[\/_-]|$)/i);
  if (explicitSlug) return explicitSlug[1];
  const slugNum = String(slugSegment || "").match(/^(\d+(?:\.\d+)?)$/) || String(slugSegment || "").match(/(\d+(?:\.\d+)?)(?:\/?$)/);
  if (slugNum) return slugNum[1];
  const trailing = withoutDates.match(/(\d+(?:\.\d+)?)$/);
  if (trailing) return trailing[1];
  const anyNum = withoutDates.match(/(\d+(?:\.\d+)?)/);
  return anyNum ? anyNum[1] : null;
}

function mapMangaDexSearchItem(m: any): MangaListItem | null {
  if (!m?.id) return null;
  const attr = m.attributes || {};
  const rating = String(attr.contentRating || "").toLowerCase();
  if (rating === "pornographic") return null;
  const titleObj = attr.title || {};
  const altArr: any[] = Array.isArray(attr.altTitles) ? attr.altTitles : [];
  const altStrings = altArr.flatMap((a) => Object.values(a || {}) as string[]).filter(Boolean);
  const enTitle = String(titleObj.en || altArr.find((a) => a?.en)?.en || "").trim();
  const romajiTitle = String(titleObj["ja-ro"] || titleObj["ko-ro"] || "").trim();
  const displayTitle = enTitle || romajiTitle || String(Object.values(titleObj)[0] || altStrings[0] || "Manga").trim();
  const langCode = String(attr.originalLanguage || "ja").toLowerCase();
  const originCode = langCode === "ko" ? "KR" : langCode === "zh" || langCode === "zh-hk" ? "CN" : "JP";
  const meta = getOriginMeta(originCode, "MANGA");
  const coverRel = (m.relationships || []).find((r: any) => r?.type === "cover_art");
  const fileName = coverRel?.attributes?.fileName;
  const posterUrl = fileName
    ? buildImageProxyUrl(`https://uploads.mangadex.org/covers/${m.id}/${fileName}.512.jpg`)
    : "";
  const alId = Number(attr?.links?.al || 0) || 0;
  const malId = Number(attr?.links?.mal || 0) || null;
  const tags = Array.isArray(attr.tags)
    ? attr.tags.map((t: any) => String(t?.attributes?.name?.en || "")).filter(Boolean)
    : [];
  const lastCh = Number(attr.lastChapter || 0);
  return {
    _id: alId > 0 ? String(alId) : String(m.id),
    anilistId: alId,
    malId,
    mangadexId: String(m.id),
    mediaType: "manga",
    title: cleanAnimeTitle(displayTitle) || displayTitle,
    englishTitle: enTitle || displayTitle,
    romajiTitle,
    nativeTitle: String(titleObj.ja || titleObj.ko || titleObj.zh || ""),
    synonyms: altStrings.slice(0, 8),
    posterUrl,
    bannerUrl: "",
    rating: 8.1,
    status: normalizeMangaStatus(attr.status),
    countryOfOrigin: meta.countryOfOrigin,
    mediaFormat: meta.mediaFormat,
    originLabel: meta.originLabel,
    defaultReadingMode: meta.defaultReadingMode,
    genres: translateGenresListToArabic(tags).slice(0, 6),
    chaptersCount: Number.isFinite(lastCh) && lastCh > 0 ? lastCh : null,
    volumesCount: null,
    releaseYear: attr.year || null,
  };
}

export const mangaService = {
  async getHub(origin: MangaOriginFilter = "ALL", page = 1) {
    const cacheKey = `manga_hub_v3_${origin}_p${page}`;
    const cached = await serverCache.get<any>(cacheKey, false);
    if (cached) return cached;

    return coalesceManga(cacheKey, async () => {
    try {
      const countryVar = origin !== "ALL" ? origin : undefined;
      const originShelvesGql = !countryVar
        ? `
          manhwaKr: Page(page: 1, perPage: 14) {
            media(type: MANGA, format_in: [MANGA, ONE_SHOT], countryOfOrigin: KR, sort: [TRENDING_DESC, POPULARITY_DESC], isAdult: false) {
              ${MANGA_MEDIA_FRAGMENT}
            }
          }
          mangaJp: Page(page: 1, perPage: 14) {
            media(type: MANGA, format_in: [MANGA, ONE_SHOT], countryOfOrigin: JP, sort: [TRENDING_DESC, POPULARITY_DESC], isAdult: false) {
              ${MANGA_MEDIA_FRAGMENT}
            }
          }
          manhuaCn: Page(page: 1, perPage: 14) {
            media(type: MANGA, format_in: [MANGA, ONE_SHOT], countryOfOrigin: CN, sort: [TRENDING_DESC, POPULARITY_DESC], isAdult: false) {
              ${MANGA_MEDIA_FRAGMENT}
            }
          }
        `
        : "";
      const gql = `
        query ($page: Int, $country: CountryCode) {
          trending: Page(page: 1, perPage: 16) {
            media(
              type: MANGA,
              format_in: [MANGA, ONE_SHOT],
              countryOfOrigin: $country,
              sort: [TRENDING_DESC, POPULARITY_DESC],
              isAdult: false
            ) {
              ${MANGA_MEDIA_FRAGMENT}
            }
          }
          latest: Page(page: $page, perPage: 24) {
            pageInfo {
              hasNextPage
              currentPage
            }
            media(
              type: MANGA,
              format_in: [MANGA, ONE_SHOT],
              countryOfOrigin: $country,
              status_in: [RELEASING, FINISHED],
              popularity_greater: 5000,
              sort: [UPDATED_AT_DESC, POPULARITY_DESC],
              isAdult: false
            ) {
              ${MANGA_MEDIA_FRAGMENT}
            }
          }
          topRated: Page(page: 1, perPage: 16) {
            media(
              type: MANGA,
              format_in: [MANGA, ONE_SHOT],
              countryOfOrigin: $country,
              sort: [SCORE_DESC, POPULARITY_DESC],
              isAdult: false
            ) {
              ${MANGA_MEDIA_FRAGMENT}
            }
          }
          completed: Page(page: 1, perPage: 14) {
            media(
              type: MANGA,
              format_in: [MANGA, ONE_SHOT],
              countryOfOrigin: $country,
              status: FINISHED,
              sort: [POPULARITY_DESC, SCORE_DESC],
              isAdult: false
            ) {
              ${MANGA_MEDIA_FRAGMENT}
            }
          }
          actionFantasy: Page(page: 1, perPage: 14) {
            media(
              type: MANGA,
              format_in: [MANGA, ONE_SHOT],
              countryOfOrigin: $country,
              genre_in: ["Action", "Fantasy"],
              sort: [POPULARITY_DESC, TRENDING_DESC],
              isAdult: false
            ) {
              ${MANGA_MEDIA_FRAGMENT}
            }
          }
          romanceDrama: Page(page: 1, perPage: 14) {
            media(
              type: MANGA,
              format_in: [MANGA, ONE_SHOT],
              countryOfOrigin: $country,
              genre_in: ["Romance", "Drama"],
              sort: [POPULARITY_DESC, SCORE_DESC],
              isAdult: false
            ) {
              ${MANGA_MEDIA_FRAGMENT}
            }
          }${originShelvesGql}
        }
      `;

      const data = await queryAniListManga(gql, { page, country: countryVar }, 20 * 60 * 1000);
      const trending = (data?.trending?.media || []).map(mapAniListMangaItem).filter(Boolean);
      const latest = (data?.latest?.media || []).map(mapAniListMangaItem).filter(Boolean);
      const topRated = (data?.topRated?.media || []).map(mapAniListMangaItem).filter(Boolean);
      const completed = (data?.completed?.media || []).map(mapAniListMangaItem).filter(Boolean);
      const actionFantasy = (data?.actionFantasy?.media || []).map(mapAniListMangaItem).filter(Boolean);
      const romanceDrama = (data?.romanceDrama?.media || []).map(mapAniListMangaItem).filter(Boolean);
      const manhwaKr = (data?.manhwaKr?.media || []).map(mapAniListMangaItem).filter(Boolean);
      const mangaJp = (data?.mangaJp?.media || []).map(mapAniListMangaItem).filter(Boolean);
      const manhuaCn = (data?.manhuaCn?.media || []).map(mapAniListMangaItem).filter(Boolean);

      const payload = {
        trending,
        latest,
        topRated: topRated.length > 0 ? topRated : trending,
        completed,
        actionFantasy,
        romanceDrama,
        manhwaKr,
        mangaJp,
        manhuaCn,
        hasNextPage: Boolean(data?.latest?.pageInfo?.hasNextPage),
        currentPage: Number(data?.latest?.pageInfo?.currentPage || page),
      };

      if (trending.length > 0 || latest.length > 0) {
        await serverCache.set(cacheKey, payload, 45 * 60 * 1000);
        return payload;
      }
    } catch (err: any) {
      console.warn("[MangaHub] AniList fetch fallback triggered:", err?.message || err);
    }

    const filteredFallback =
      origin === "ALL"
        ? CURATED_FALLBACK_MANGA
        : CURATED_FALLBACK_MANGA.filter((m) => m.countryOfOrigin === origin);

    return {
      trending: filteredFallback,
      latest: filteredFallback,
      topRated: filteredFallback,
      completed: filteredFallback.filter((m) => m.status === "مكتمل"),
      actionFantasy: filteredFallback,
      romanceDrama: [],
      manhwaKr: CURATED_FALLBACK_MANGA.filter((m) => m.countryOfOrigin === "KR"),
      mangaJp: CURATED_FALLBACK_MANGA.filter((m) => m.countryOfOrigin === "JP"),
      manhuaCn: CURATED_FALLBACK_MANGA.filter((m) => m.countryOfOrigin === "CN"),
      hasNextPage: false,
      currentPage: 1,
    };
    });
  },

  async searchManga(params: {
    q?: string;
    origin?: MangaOriginFilter;
    genres?: string[];
    status?: string;
    minScore?: number;
    year?: number;
    orderBy?: string;
    sort?: string;
    page?: number;
  }) {
    const page = Math.max(1, Number(params.page) || 1);
    const origin = (params.origin || "ALL").toUpperCase() as MangaOriginFilter;
    const rawQuery = (params.q || "").trim();
    const translatedQuery = rawQuery ? await smartQueryTranslator(rawQuery) : "";

    let sortVal = "POPULARITY_DESC";
    const isAsc = params.sort === "asc";
    if (params.orderBy === "score") sortVal = isAsc ? "SCORE" : "SCORE_DESC";
    else if (params.orderBy === "title") sortVal = isAsc ? "TITLE_ENGLISH" : "TITLE_ENGLISH_DESC";
    else if (params.orderBy === "start_date") sortVal = isAsc ? "START_DATE" : "START_DATE_DESC";
    else if (params.orderBy === "trending") sortVal = "TRENDING_DESC";
    else if (params.orderBy === "updated_at") sortVal = "UPDATED_AT_DESC";
    else if (params.orderBy === "popularity") sortVal = isAsc ? "POPULARITY" : "POPULARITY_DESC";

    const stLower = String(params.status || "").trim().toLowerCase();
    let statusVal: string | undefined;
    if (stLower === "releasing" || stLower === "airing") statusVal = "RELEASING";
    else if (stLower === "finished" || stLower === "complete") statusVal = "FINISHED";
    else if (stLower === "hiatus") statusVal = "HIATUS";

    const rawGenres = (params.genres || [])
      .map((g) => GENRE_AR_TO_EN[g.trim()] || g.trim())
      .filter(Boolean);
    const splitGenres = splitAniListGenresAndTags(rawGenres);

    const variables: Record<string, any> = {
      page,
      perPage: 24,
      sort: [sortVal],
    };
    if (translatedQuery) variables.search = translatedQuery;
    if (origin !== "ALL") variables.country = origin;
    if (splitGenres.genreIn.length > 0) variables.genre_in = splitGenres.genreIn;
    if (splitGenres.tagIn.length > 0) variables.tag_in = splitGenres.tagIn;
    if (statusVal) variables.status = statusVal;
    if (params.minScore && params.minScore > 0) {
      variables.averageScore_greater = Math.round(params.minScore * 10);
    }
    if (params.year && !isNaN(Number(params.year)) && Number(params.year) > 1950) {
      const y = Number(params.year);
      variables.startDate_greater = y * 10000;
      variables.startDate_lesser = (y + 1) * 10000;
    }

    const gql = `
      query (
        $page: Int,
        $perPage: Int,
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
        Page(page: $page, perPage: $perPage) {
          pageInfo {
            hasNextPage
            currentPage
          }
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
          ) {
            ${MANGA_MEDIA_FRAGMENT}
          }
        }
      }
    `;

    try {
      const data = await queryAniListManga(gql, variables, 20 * 60 * 1000);
      const aniMapped: MangaListItem[] = (data?.Page?.media || []).map(mapAniListMangaItem).filter(Boolean) as MangaListItem[];
      let combined: MangaListItem[] = [...aniMapped];

      // When user performs a text search (page 1) and AniList returns 0 or sparse matches,
      // supplement with MangaDex + Jikan + Arabic scanlation sites (handles missing manhwas/manhuas)
      const isPlainSearch = Boolean(
        rawQuery &&
        page === 1 &&
        rawGenres.length === 0 &&
        !params.minScore &&
        !params.year,
      );

      if (isPlainSearch && combined.length < 8) {
        const searchTerms = Array.from(
          new Set([translatedQuery, rawQuery].map((s) => s.trim()).filter((s) => s.length >= 2)),
        );
        const primaryQ = searchTerms[0] || rawQuery;
        const langFilter =
          origin === "KR"
            ? "&originalLanguage[]=ko"
            : origin === "CN"
              ? "&originalLanguage[]=zh&originalLanguage[]=zh-hk"
              : origin === "JP"
                ? "&originalLanguage[]=ja"
                : "";
        const statusFilterMd = statusVal === "RELEASING"
          ? "&status[]=ongoing"
          : statusVal === "FINISHED"
            ? "&status[]=completed"
            : statusVal === "HIATUS"
              ? "&status[]=hiatus"
              : "";

        const [mdRes, jikanRes] = await Promise.all([
          fetchJsonSafe(
            `${MANGADEX_API}/manga?title=${encodeURIComponent(primaryQ)}&limit=16&includes[]=cover_art&order[relevance]=desc&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica${langFilter}${statusFilterMd}`,
            3200,
          ).catch(() => null),
          combined.length < 5 && !isJikanCircuitOpen()
            ? fetchJsonSafe(
                `https://api.jikan.moe/v4/manga?q=${encodeURIComponent(primaryQ)}&limit=10&sfw=true`,
                2200,
              ).catch(() => null)
            : Promise.resolve(null),
        ]);

        const seenIds = new Set(combined.map((item) => String(item._id)));
        const seenTitleKeys = new Set(
          combined.flatMap((item) =>
            [item.title, item.englishTitle, item.romajiTitle]
              .filter(Boolean)
              .map((t) => stripTitleWrappers(String(t))),
          ),
        );

        const pushUnique = (item: MangaListItem | null) => {
          if (!item) return;
          if (origin !== "ALL" && item.countryOfOrigin !== origin) return;
          const idKey = String(item._id);
          const tk = stripTitleWrappers(item.title);
          if (seenIds.has(idKey) || (tk && seenTitleKeys.has(tk))) return;
          seenIds.add(idKey);
          if (tk) seenTitleKeys.add(tk);
          combined.push(item);
        };

        const mdList: any[] = Array.isArray(mdRes?.data) ? mdRes.data : [];
        for (const m of mdList) {
          pushUnique(mapMangaDexSearchItem(m));
        }

        const jikanList: any[] = Array.isArray(jikanRes?.data) ? jikanRes.data : [];
        for (const j of jikanList) {
          const jType = String(j?.type || "").toLowerCase();
          if (jType.includes("novel")) continue;
          const originCode = jType === "manhwa" ? "KR" : jType === "manhua" ? "CN" : "JP";
          const meta = getOriginMeta(originCode, jType === "one-shot" ? "ONE_SHOT" : "MANGA");
          const malId = Number(j?.mal_id || 0);
          if (!malId) continue;
          const titleEn = String(j?.title_english || j?.title || "").trim();
          pushUnique({
            _id: String(malId),
            anilistId: 0,
            malId,
            mediaType: "manga",
            title: cleanAnimeTitle(titleEn) || titleEn,
            englishTitle: titleEn,
            romajiTitle: String(j?.title || ""),
            nativeTitle: String(j?.title_japanese || ""),
            synonyms: Array.isArray(j?.title_synonyms) ? j.title_synonyms.slice(0, 6) : [],
            posterUrl: j?.images?.webp?.large_image_url || j?.images?.jpg?.large_image_url || "",
            bannerUrl: "",
            rating: j?.score ? Number(Number(j.score).toFixed(1)) : 8.0,
            status: normalizeMangaStatus(j?.status === "Finished" ? "FINISHED" : j?.status === "On Hiatus" ? "HIATUS" : "RELEASING"),
            countryOfOrigin: meta.countryOfOrigin,
            mediaFormat: meta.mediaFormat,
            originLabel: meta.originLabel,
            defaultReadingMode: meta.defaultReadingMode,
            genres: translateGenresListToArabic((j?.genres || []).map((g: any) => g?.name).filter(Boolean)).slice(0, 6),
            chaptersCount: typeof j?.chapters === "number" ? j.chapters : null,
            volumesCount: typeof j?.volumes === "number" ? j.volumes : null,
            releaseYear: j?.published?.prop?.from?.year || null,
          });
        }

        // Last-resort Arabic scanlation site search (captures exclusive manhwas missing from AniList/MangaDex/MAL)
        if (combined.length < 4) {
          const providerQ = searchTerms.find((s) => s.length >= 2) || rawQuery;
          const azOrigin = getPrimaryAzoraOrigin();
          const olOrigin = getOlympusOrigins()[0] || "https://fareeqx.com";
          const [azPosts, olHtml] = await Promise.all([
            azOrigin && !isOriginCircuitOpen(azOrigin)
              ? fetchJsonSafe(`${azOrigin}/api/query?searchTerm=${encodeURIComponent(providerQ)}&perPage=8`, 4200)
                  .then((r) => {
                    if (Array.isArray(r?.posts)) recordSourceSuccess("azora", azOrigin);
                    return Array.isArray(r?.posts) ? r.posts : [];
                  })
                  .catch((err) => {
                    recordSourceFailure("azora", azOrigin, err);
                    return [];
                  })
              : Promise.resolve([]),
            olOrigin && !isOriginCircuitOpen(olOrigin)
              ? fetch(`${olOrigin}/ajax/search?keyword=${encodeURIComponent(providerQ)}`, {
                  headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0" },
                  signal: AbortSignal.timeout(4200),
                })
                  .then((r) => {
                    if (r.ok) recordSourceSuccess("olympus", olOrigin);
                    else if (r.status >= 500 || r.status === 403) recordSourceFailure("olympus", olOrigin, r.status);
                    return r.ok ? r.text() : "";
                  })
                  .catch((err) => {
                    recordSourceFailure("olympus", olOrigin, err);
                    return "";
                  })
              : Promise.resolve(""),
          ]);

          for (const p of azPosts) {
            if (!p?.slug || !p?.postTitle) continue;
            if (String(p?.seriesType || "").toUpperCase() === "NOVEL") continue;
            const gNames = Array.isArray(p?.genres) ? p.genres.map((g: any) => String(g?.name || "").toLowerCase()) : [];
            if (gNames.some((g: string) => g === "رواية" || g === "روايات" || g === "novel")) continue;
            const sType = String(p?.seriesType || "").toUpperCase();
            const oCode = sType === "MANHWA" ? "KR" : sType === "MANHUA" ? "CN" : "KR";
            const meta = getOriginMeta(oCode, "MANGA");
            pushUnique({
              _id: `azora-series::${p.slug}`,
              anilistId: 0,
              malId: null,
              mediaType: "manga",
              title: String(p.postTitle).trim(),
              englishTitle: String(p.postTitle).trim(),
              romajiTitle: Array.isArray(p.alternativeTitles) && p.alternativeTitles[0] ? String(p.alternativeTitles[0]) : "",
              synonyms: Array.isArray(p.alternativeTitles) ? p.alternativeTitles.map(String).slice(0, 6) : [],
              posterUrl: p.featuredImage ? buildImageProxyUrl(String(p.featuredImage)) : "",
              bannerUrl: "",
              rating: 8.2,
              status: normalizeMangaStatus(p.seriesStatus),
              countryOfOrigin: meta.countryOfOrigin,
              mediaFormat: meta.mediaFormat,
              originLabel: meta.originLabel,
              defaultReadingMode: meta.defaultReadingMode,
              genres: ["أكشن", "فانتازيا"],
              chaptersCount: Number(p?._count?.chapters || 0) || null,
              releaseYear: null,
            });
          }

          if (olHtml) {
            const $ol = cheerio.load(olHtml);
            $ol("a[href*='/series/']").each((_, el) => {
              const href = $ol(el).attr("href") || "";
              const m = href.match(/\/series\/([^/?#]+)\/?$/);
              if (!m) return;
              const slug = m[1];
              const fullTxt = $ol(el).text().replace(/\s+/g, " ").trim();
              if (/رواية/.test(fullTxt)) return;
              const titleTxt = ($ol(el).find("h4, h3, .font-bold, span").first().text() || fullTxt).trim();
              if (!titleTxt) return;
              const img = $ol(el).find("img").attr("src") || $ol(el).find("img").attr("data-src") || "";
              const meta = getOriginMeta("KR", "MANGA");
              pushUnique({
                _id: `olympus-series::${slug}`,
                anilistId: 0,
                malId: null,
                mediaType: "manga",
                title: titleTxt,
                englishTitle: titleTxt,
                romajiTitle: "",
                posterUrl: img ? buildImageProxyUrl(img) : "",
                bannerUrl: "",
                rating: 8.2,
                status: "مستمر",
                countryOfOrigin: meta.countryOfOrigin,
                mediaFormat: meta.mediaFormat,
                originLabel: meta.originLabel,
                defaultReadingMode: meta.defaultReadingMode,
                genres: ["أكشن", "فانتازيا"],
                chaptersCount: null,
                releaseYear: null,
              });
            });
          }
        }
      }

      return {
        data: combined,
        pagination: {
          has_next_page: Boolean(data?.Page?.pageInfo?.hasNextPage),
          current_page: Number(data?.Page?.pageInfo?.currentPage || page),
        },
      };
    } catch (err: any) {
      console.warn("[MangaSearch] Error:", err?.message || err);
      const qTerm = (translatedQuery || rawQuery).trim();
      if (qTerm.length >= 2) {
        const mdFallback = await fetchJsonSafe(
          `${MANGADEX_API}/manga?title=${encodeURIComponent(qTerm)}&limit=16&includes[]=cover_art&order[relevance]=desc&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica`,
          5000,
        ).catch(() => null);
        const mdItems = (Array.isArray(mdFallback?.data) ? mdFallback.data : [])
          .map(mapMangaDexSearchItem)
          .filter((item: MangaListItem | null): item is MangaListItem => Boolean(item) && (origin === "ALL" || item!.countryOfOrigin === origin));
        if (mdItems.length > 0) {
          return {
            data: mdItems,
            pagination: { has_next_page: false, current_page: 1 },
          };
        }
      }
      const qLower = qTerm.toLowerCase();
      const filtered = CURATED_FALLBACK_MANGA.filter((m) => {
        if (origin !== "ALL" && m.countryOfOrigin !== origin) return false;
        if (params.year && m.releaseYear && Number(m.releaseYear) !== Number(params.year)) return false;
        if (qLower && !`${m.title} ${m.englishTitle || ""} ${m.romajiTitle || ""}`.toLowerCase().includes(qLower)) {
          return false;
        }
        return true;
      });
      return {
        data: filtered,
        pagination: { has_next_page: false, current_page: 1 },
      };
    }
  },

  async resolveMangaDexUuid(
    titles: string[],
    anilistId?: number | string | null,
    releaseYear?: number | string | null,
  ): Promise<string | null> {
    const cleanTitles = Array.from(
      new Set(titles.map((t) => cleanAnimeTitle(String(t || "")).trim()).filter((t) => t.length >= 2)),
    );
    if (cleanTitles.length === 0) return null;

    const cacheKey = `md_uuid_v3_${anilistId || normalizeTitleKey(cleanTitles[0])}`;
    const cached = await serverCache.get<string>(cacheKey, false);
    if (cached) return cached === "NONE" ? null : cached;

    return coalesceManga(cacheKey, async () => {
    const variantEditionRegex =
      /\(\s*(?:official\s+)?colored\s*\)|digital\s+colored|fan\s+colored|\bcolored\b|\bdoujinshi\b|\banthology\b|\bspin[\s-]?off\b|\bside\s+stor(?:y|ies)\b|\bgaiden\b|\bspecial\s+one[\s-]?shot\b/i;
    const requestWantsVariant = cleanTitles.some((t) => variantEditionRegex.test(t));
    const targetKeys = cleanTitles.map(normalizeTitleKey).filter(Boolean);
    const targetYearNum = releaseYear ? Number(releaseYear) : 0;

    let globalBest: { id: string; score: number } | null = null;
    let anyOkResponse = false;

    const scoreSearchBatch = async (qTitle: string): Promise<{ best: { id: string; score: number } | null; ok: boolean }> => {
      try {
        const url = `${MANGADEX_API}/manga?title=${encodeURIComponent(qTitle)}&limit=18&order[relevance]=desc&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica`;
        const json = await fetchJsonSafe(url, 3800);
        const list: any[] = Array.isArray(json?.data) ? json.data : [];
        if (list.length === 0) return { best: null, ok: true };

        const scored = list
          .map((m) => {
            const primaryPool: string[] = [];
            const titleObj = m?.attributes?.title || {};
            Object.values(titleObj).forEach((v) => v && primaryPool.push(String(v)));

            const altPool: string[] = [];
            const altArr = Array.isArray(m?.attributes?.altTitles) ? m.attributes.altTitles : [];
            altArr.forEach((obj: any) =>
              Object.values(obj || {}).forEach((v) => v && altPool.push(String(v))),
            );

            const normPrimary = primaryPool.map(normalizeTitleKey).filter(Boolean);
            const normAlt = altPool.map(normalizeTitleKey).filter(Boolean);
            const normPool = [...normPrimary, ...normAlt];

            let score = 0;
            for (const tk of targetKeys) {
              if (normPrimary.includes(tk)) score = Math.max(score, 115);
              else if (normPool.includes(tk)) score = Math.max(score, 95);
              else if (normPool.some((np) => np.includes(tk) || tk.includes(np))) score = Math.max(score, 60);
            }

            if (score < 95) {
              for (const pt of primaryPool) {
                const uScore = scoreTitleCandidateUnified(cleanTitles, pt);
                if (uScore >= 45) {
                  score = Math.max(score, Math.min(110, Math.round(45 + (uScore - 45) * 0.75)));
                }
              }
              if (score < 90) {
                for (const at of altPool) {
                  const uScore = scoreTitleCandidateUnified(cleanTitles, at);
                  if (uScore >= 55) {
                    score = Math.max(score, Math.min(92, Math.round(42 + (uScore - 45) * 0.6)));
                  }
                }
              }
            }

            const isPrimaryVariant = primaryPool.some((pt) => variantEditionRegex.test(pt));
            const matchesAl = Boolean(anilistId && String(m?.attributes?.links?.al || "") === String(anilistId));

            if (matchesAl) {
              score += isPrimaryVariant && !requestWantsVariant ? 45 : 115;
            }
            if (isPrimaryVariant && !requestWantsVariant) {
              score -= 30;
            }

            const mdYear = Number(m?.attributes?.year || 0);
            if (targetYearNum > 1950 && mdYear > 1950 && Math.abs(mdYear - targetYearNum) <= 1) {
              score += 18;
            }

            const langs: string[] = Array.isArray(m?.attributes?.availableTranslatedLanguages)
              ? m.attributes.availableTranslatedLanguages
              : [];
            if (langs.includes("ar")) score += 15;
            else if (langs.includes("en")) score += 5;

            return { id: m.id, score };
          })
          .sort((a, b) => b.score - a.score);

        return { best: scored[0] || null, ok: true };
      } catch (err) {
        console.warn(`[MangaDexResolve] error searching "${qTitle}":`, (err as any)?.message || err);
        return { best: null, ok: false };
      }
    };

    const primaryResults = await Promise.all(cleanTitles.slice(0, 2).map(scoreSearchBatch));
    for (const r of primaryResults) {
      if (r.ok) anyOkResponse = true;
      if (r.best && (!globalBest || r.best.score > globalBest.score)) {
        globalBest = r.best;
      }
    }

    if ((!globalBest || globalBest.score < 95) && cleanTitles.length > 2) {
      const secondaryResults = await Promise.all(cleanTitles.slice(2, 4).map(scoreSearchBatch));
      for (const r of secondaryResults) {
        if (r.ok) anyOkResponse = true;
        if (r.best && (!globalBest || r.best.score > globalBest.score)) {
          globalBest = r.best;
        }
      }
    }

    if (globalBest && globalBest.score >= 45) {
      await serverCache.set(cacheKey, globalBest.id, 12 * 60 * 60 * 1000);
      return globalBest.id;
    }

    if (anyOkResponse) {
      await serverCache.set(cacheKey, "NONE", 5 * 60 * 1000);
    }
    return null;
    });
  },

  async getMangaDetails(idOrQuery: string, bypassCache = false) {
    const rawId = decodeURIComponent(String(idOrQuery || "").trim());
    if (!rawId) return null;

    const cacheKey = `manga_details_v6_${rawId}`;
    if (!bypassCache) {
      const cached = await serverCache.get<any>(cacheKey, false);
      if (cached) return cached;
    }

    const pickBestAdaptedAnime = (edges: any[]): any | null => {
      const candidates = (edges || []).filter((edge: any) => {
        const node = edge?.node;
        const relType = String(edge?.relationType || "").toUpperCase();
        const fmt = String(node?.format || "").toUpperCase();
        return node && node.type === "ANIME" && (relType === "ADAPTATION" || relType === "SOURCE") && fmt !== "MUSIC" && fmt !== "CM";
      });
      if (candidates.length === 0) return null;
      const fmtRank = (f: string) =>
        f === "TV" ? 0 : f === "ONA" ? 1 : f === "MOVIE" ? 2 : f === "TV_SHORT" ? 3 : f === "OVA" ? 4 : f === "SPECIAL" ? 5 : 9;
      candidates.sort((a: any, b: any) => {
        const ra = fmtRank(String(a.node?.format || "TV").toUpperCase());
        const rb = fmtRank(String(b.node?.format || "TV").toUpperCase());
        if (ra !== rb) return ra - rb;
        return Number(a.node?.seasonYear || 9999) - Number(b.node?.seasonYear || 9999);
      });
      const node = candidates[0].node;
      return {
        id: node.idMal ? String(node.idMal) : `al-${node.id}`,
        anilistId: Number(node.id) || undefined,
        malId: node.idMal ? String(node.idMal) : undefined,
        title: node.title?.english || node.title?.romaji || "Anime",
        posterUrl: node.coverImage?.extraLarge || node.coverImage?.large || "",
        format: node.format || "TV",
        episodes: node.episodes || null,
        year: node.seasonYear || null,
      };
    };

    const resolveAdaptedAnimeByTitle = async (
      titles: string[],
      excludeMangaAniIds?: Set<number>,
    ): Promise<any | null> => {
      const normCmp = (s: string) =>
        normalizeConfusableLatin(String(s || ""))
          .toLowerCase()
          .replace(/[^a-z0-9]/g, "");
      const cleanCandidates = Array.from(
        new Set(
          titles
            .map((t) => cleanAnimeTitle(normalizeConfusableLatin(String(t || ""))))
            .filter((t) => t && t.length >= 3),
        ),
      );
      if (cleanCandidates.length === 0) return null;
      const targetNorms = cleanCandidates.map(normCmp).filter((n) => n.length >= 3);
      if (targetNorms.length === 0) return null;
      try {
        const qRes = await queryAniListManga(
          `query ($s: String) {
            Page(page: 1, perPage: 8) {
              media(search: $s, type: ANIME, isAdult: false, sort: [SEARCH_MATCH, POPULARITY_DESC]) {
                id idMal format episodes seasonYear
                title { english romaji }
                synonyms
                coverImage { large extraLarge }
                relations { edges { relationType node { id type } } }
              }
            }
          }`,
          { s: cleanCandidates[0] },
          6 * 60 * 60 * 1000,
        ).catch(() => null);
        const list: any[] = Array.isArray(qRes?.Page?.media) ? qRes.Page.media : [];
        const fmtRank = (f: string) =>
          f === "TV" ? 0 : f === "ONA" ? 1 : f === "MOVIE" ? 2 : f === "TV_SHORT" ? 3 : f === "OVA" ? 4 : f === "SPECIAL" ? 5 : 9;
        const scored = list
          .filter((a: any) => a && a.id && !["MUSIC", "CM", "PV"].includes(String(a.format || "").toUpperCase()))
          .map((a: any) => {
            const backLinked =
              excludeMangaAniIds &&
              (a.relations?.edges || []).some(
                (e: any) => e?.node?.type === "MANGA" && excludeMangaAniIds.has(Number(e.node.id)),
              );
            const aNorms = [a.title?.english, a.title?.romaji, ...(Array.isArray(a.synonyms) ? a.synonyms.slice(0, 4) : [])]
              .filter(Boolean)
              .map(normCmp)
              .filter((x) => x.length >= 3);
            const exactMatch = targetNorms.some((tn) => aNorms.some((an) => an === tn));
            const sharedRoot = targetNorms.some((tn) =>
              aNorms.some((an) => tn.length >= 6 && (an.includes(tn) || tn.includes(an))),
            );
            if (!backLinked && !exactMatch && !sharedRoot) return null;
            let sc = backLinked ? 200 : exactMatch ? 120 : 60;
            sc -= fmtRank(String(a.format || "TV").toUpperCase()) * 5;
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
          title: best.title?.english || best.title?.romaji || "Anime",
          posterUrl: best.coverImage?.extraLarge || best.coverImage?.large || "",
          format: best.format || "TV",
          episodes: best.episodes || null,
          year: best.seasonYear || null,
        };
      } catch {
        return null;
      }
    };

    return coalesceManga(`${cacheKey}${bypassCache ? ":force" : ""}`, async () => {

    // Support direct AzoraMoon / OlympusStaff series details when work is absent from AniList & MangaDex
    if (rawId.startsWith("azora-series::") || rawId.startsWith("olympus-series::")) {
      const isAzora = rawId.startsWith("azora-series::");
      const slug = rawId.split("::")[1] || "";
      if (slug) {
        if (isAzora) {
          try {
            const term = slug.replace(/-/g, " ").trim();
            let qRes: any = null;
            for (const azHost of getAzoraOrigins()) {
              qRes = await fetchJsonSafe(`${azHost}/api/query?searchTerm=${encodeURIComponent(term)}&perPage=15`, 5500);
              if (Array.isArray(qRes?.posts)) {
                recordSourceSuccess("azora", azHost);
                break;
              }
            }
            const post = (Array.isArray(qRes?.posts) ? qRes.posts : []).find((p: any) => String(p?.slug || "") === slug) || qRes?.posts?.[0];
            if (post) {
              const sType = String(post.seriesType || "").toUpperCase();
              const oCode = sType === "MANHWA" ? "KR" : sType === "MANHUA" ? "CN" : "KR";
              const meta = getOriginMeta(oCode, "MANGA");
              const rawDesc = String(post.postContent || post.description || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
              const azTitle = String(post.postTitle || term).trim();
              const azAlts = Array.isArray(post.alternativeTitles) ? post.alternativeTitles.map(String).slice(0, 8) : [];
              const [desc, adaptedAnime] = await Promise.all([
                rawDesc
                  ? needsArabicTranslation(rawDesc)
                    ? translateToArabic(rawDesc).catch(() => rawDesc)
                    : Promise.resolve(rawDesc)
                  : Promise.resolve("لا توجد قصة متاحة لهذا العمل حالياً."),
                resolveAdaptedAnimeByTitle([azTitle, term, ...azAlts]).catch(() => null),
              ]);
              const detailPayload = {
                _id: rawId,
                anilistId: 0,
                malId: null,
                mangadexId: null,
                mediaType: "manga",
                title: azTitle,
                englishTitle: azTitle,
                romajiTitle: azAlts[0] || "",
                synonyms: azAlts,
                posterUrl: post.featuredImage ? buildImageProxyUrl(String(post.featuredImage)) : "",
                bannerUrl: "",
                description: desc,
                rating: 8.2,
                status: normalizeMangaStatus(post.seriesStatus),
                countryOfOrigin: meta.countryOfOrigin,
                mediaFormat: meta.mediaFormat,
                originLabel: meta.originLabel,
                defaultReadingMode: meta.defaultReadingMode,
                genres: Array.isArray(post.genres) && post.genres.length > 0
                  ? post.genres.map((g: any) => String(g?.name || "")).filter(Boolean).slice(0, 6)
                  : ["أكشن", "فانتازيا"],
                authors: [],
                characters: [],
                related: [],
                recommendations: [],
                adaptedAnime,
                chaptersCount: Number(post?._count?.chapters || 0) || null,
                releaseYear: null,
              };
              await serverCache.set(cacheKey, detailPayload, 6 * 60 * 60 * 1000);
              return detailPayload;
            }
          } catch {}
        } else {
          for (const hostOrigin of getOlympusOrigins()) {
            try {
              const r = await fetch(`${hostOrigin}/series/${encodeURIComponent(slug)}`, {
                headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0" },
                signal: AbortSignal.timeout(5500),
              });
              if (!r.ok) continue;
              const html = await r.text();
              const $ = cheerio.load(html);
              const title = ($("h1").first().text() || $("meta[property='og:title']").attr("content") || slug.replace(/-/g, " ")).trim();
              const poster = $("meta[property='og:image']").attr("content") || $(".series-cover img, img.rounded").first().attr("src") || "";
              const rawDesc = ($("meta[property='og:description']").attr("content") || $(".story-content, .description").first().text() || "").trim();
              const meta = getOriginMeta("KR", "MANGA");
              const adaptedAnime = await resolveAdaptedAnimeByTitle([title, slug.replace(/-/g, " ")]).catch(() => null);
              const detailPayload = {
                _id: rawId,
                anilistId: 0,
                malId: null,
                mangadexId: null,
                mediaType: "manga",
                title,
                englishTitle: title,
                romajiTitle: "",
                synonyms: [],
                posterUrl: poster ? buildImageProxyUrl(poster) : "",
                bannerUrl: "",
                description: rawDesc || "عمل متوفر للقراءة داخل المنصة.",
                rating: 8.2,
                status: "مستمر",
                countryOfOrigin: meta.countryOfOrigin,
                mediaFormat: meta.mediaFormat,
                originLabel: meta.originLabel,
                defaultReadingMode: meta.defaultReadingMode,
                genres: ["أكشن", "فانتازيا"],
                authors: [],
                characters: [],
                related: [],
                recommendations: [],
                adaptedAnime,
                chaptersCount: null,
                releaseYear: null,
              };
              await serverCache.set(cacheKey, detailPayload, 6 * 60 * 60 * 1000);
              return detailPayload;
            } catch {}
          }
        }
      }
    }

    const alPrefMatch = rawId.match(/^al-(\d+)$/i);
    const malPrefMatch = rawId.match(/^mal-(\d+)$/i);
    const isAlPref = Boolean(alPrefMatch);
    const isMalPref = Boolean(malPrefMatch);
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawId);
    const isNumeric = /^\d+$/.test(rawId);

    const detailsFields = `
      ${MANGA_MEDIA_FRAGMENT}
      staff(sort: [RELEVANCE], page: 1, perPage: 10) {
        edges {
          role
          node {
            id
            name {
              full
            }
          }
        }
      }
      characters(sort: [ROLE, RELEVANCE], page: 1, perPage: 18) {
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
          }
        }
      }
      relations {
        edges {
          relationType(version: 2)
          node {
            id
            idMal
            type
            format
            countryOfOrigin
            status
            episodes
            chapters
            averageScore
            title {
              english
              romaji
            }
            coverImage {
              large
              extraLarge
            }
            startDate {
              year
            }
            seasonYear
          }
        }
      }
      recommendations(sort: [RATING_DESC], perPage: 10) {
        nodes {
          mediaRecommendation {
            id
            idMal
            type
            format
            countryOfOrigin
            averageScore
            title {
              english
              romaji
            }
            coverImage {
              large
              extraLarge
            }
          }
        }
      }
    `;

    let media: any = null;
    try {
      if (isAlPref) {
        const qById = `query ($id: Int) { Media(id: $id, type: MANGA) { ${detailsFields} } }`;
        const d1 = await queryAniListManga(qById, { id: Number(alPrefMatch![1]) }, 6 * 60 * 60 * 1000).catch(() => null);
        if (d1?.Media) media = d1.Media;
      } else if (isMalPref) {
        const qByMal = `query ($idMal: Int) { Media(idMal: $idMal, type: MANGA) { ${detailsFields} } }`;
        const d2 = await queryAniListManga(qByMal, { idMal: Number(malPrefMatch![1]) }, 6 * 60 * 60 * 1000).catch(() => null);
        if (d2?.Media) media = d2.Media;
      } else if (isNumeric) {
        const num = Number(rawId);
        const qById = `query ($id: Int) { Media(id: $id, type: MANGA) { ${detailsFields} } }`;
        const d1 = await queryAniListManga(qById, { id: num }, 6 * 60 * 60 * 1000).catch(() => null);
        if (d1?.Media) media = d1.Media;

        if (!media) {
          const qByMal = `query ($idMal: Int) { Media(idMal: $idMal, type: MANGA) { ${detailsFields} } }`;
          const d2 = await queryAniListManga(qByMal, { idMal: num }, 6 * 60 * 60 * 1000).catch(() => null);
          if (d2?.Media) media = d2.Media;
        }
      } else if (!isUuid) {
        const normalizedRaw = normalizeConfusableLatin(rawId.replace(/^search-/i, "").replace(/-/g, " "));
        const queryTitle = cleanAnimeTitle(normalizedRaw) || normalizedRaw;
        const yearMatch = normalizedRaw.match(/\b(19\d{2}|20\d{2})\b/);
        const yearHint = yearMatch ? Number(yearMatch[1]) : 0;
        const qPage = `query ($search: String) {
          Page(page: 1, perPage: 10) {
            media(search: $search, type: MANGA, isAdult: false, sort: [SEARCH_MATCH, POPULARITY_DESC]) {
              id popularity startDate { year }
              title { english romaji }
              synonyms
            }
          }
        }`;
        const dPage = await queryAniListManga(qPage, { search: queryTitle }, 6 * 60 * 60 * 1000).catch(() => null);
        const list: any[] = Array.isArray(dPage?.Page?.media) ? dPage.Page.media : [];
        if (list.length > 0) {
          const normStr = (s: string) =>
            normalizeConfusableLatin(s).toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
          const nq = normStr(queryTitle);
          const qTokens = nq.split(" ").filter((t) => t.length >= 2);
          list.sort((a, b) => {
            const score = (c: any) => {
              const titles = [c?.title?.english, c?.title?.romaji, ...(c?.synonyms || []).slice(0, 4)].filter(Boolean) as string[];
              let best = 0;
              for (const t of titles) {
                const nt = normStr(t);
                if (!nt) continue;
                if (nt === nq) { best = Math.max(best, 140); continue; }
                const tt = nt.split(" ").filter((x) => x.length >= 2);
                const hit = qTokens.filter((q) => tt.includes(q)).length;
                best = Math.max(best, qTokens.length > 0 ? (hit / Math.max(qTokens.length, tt.length)) * 100 : 0);
              }
              const cy = Number(c?.startDate?.year || 0);
              if (yearHint > 0 && cy > 0) best += cy === yearHint ? 45 : -25;
              if (Number(c?.popularity || 0) > 10000) best += 6;
              return best;
            };
            return score(b) - score(a);
          });
          const bestId = Number(list[0]?.id || 0);
          if (bestId > 0) {
            const dById = await queryAniListManga(
              `query ($id: Int) { Media(id: $id, type: MANGA) { ${detailsFields} } }`,
              { id: bestId },
              6 * 60 * 60 * 1000,
            ).catch(() => null);
            if (dById?.Media) media = dById.Media;
          }
        }
        if (!media) {
          const qSearch = `query ($search: String) { Media(search: $search, type: MANGA, isAdult: false) { ${detailsFields} } }`;
          const d3 = await queryAniListManga(qSearch, { search: queryTitle }, 6 * 60 * 60 * 1000).catch(() => null);
          if (d3?.Media) media = d3.Media;
        }
      }
    } catch (err) {
      console.warn("[MangaDetails] AniList query error:", (err as any)?.message || err);
    }

    // Fallback when navigated directly with a MangaDex UUID or a title missing from AniList
    if (!media) {
      try {
        let m: any = null;
        if (isUuid) {
          const mdRes = await fetchJsonSafe(
            `${MANGADEX_API}/manga/${rawId}?includes[]=cover_art&includes[]=author&includes[]=artist`,
          );
          m = mdRes?.data || null;
        } else if (!isNumeric && !isAlPref && !isMalPref) {
          const cleanTitleQ = cleanAnimeTitle(normalizeConfusableLatin(rawId.replace(/^search-/i, "").replace(/-/g, " "))).trim();
          if (cleanTitleQ.length >= 2) {
            const mdSearch = await fetchJsonSafe(
              `${MANGADEX_API}/manga?title=${encodeURIComponent(cleanTitleQ)}&limit=5&includes[]=cover_art&includes[]=author&includes[]=artist&order[relevance]=desc&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica`,
              5500,
            ).catch(() => null);
            m = Array.isArray(mdSearch?.data) ? mdSearch.data[0] : null;
          }
        }
        if (m) {
          const alId = m?.attributes?.links?.al;
          if (alId && /^\d+$/.test(String(alId)) && String(alId) !== rawId) {
            return this.getMangaDetails(String(alId));
          }
          const titleObj = m?.attributes?.title || {};
          const title = titleObj.en || titleObj["ja-ro"] || Object.values(titleObj)[0] || "Manga";
          const altArr: any[] = Array.isArray(m?.attributes?.altTitles) ? m.attributes.altTitles : [];
          const synonyms = altArr.flatMap((a) => Object.values(a || {}) as string[]).filter(Boolean).slice(0, 8);
          const coverRel = (m?.relationships || []).find((r: any) => r.type === "cover_art");
          const fileName = coverRel?.attributes?.fileName;
          const posterUrl = fileName
            ? buildImageProxyUrl(`https://uploads.mangadex.org/covers/${m.id}/${fileName}.512.jpg`)
            : "";
          const rawDesc = m?.attributes?.description?.ar || m?.attributes?.description?.en || "";
          const [translatedDesc, mdAdaptedAnime] = await Promise.all([
            rawDesc
              ? /[\u0600-\u06FF]/.test(rawDesc)
                ? Promise.resolve(rawDesc)
                : Promise.race([
                    translateToArabic(rawDesc).catch(() => rawDesc),
                    new Promise<string>((r) => setTimeout(() => r(rawDesc), 1200)),
                  ])
              : Promise.resolve("لا توجد قصة متاحة."),
            Promise.race([
              resolveAdaptedAnimeByTitle([String(title), String(titleObj["ja-ro"] || ""), ...synonyms.slice(0, 3)]).catch(() => null),
              new Promise<null>((r) => setTimeout(() => r(null), 1200)),
            ]),
          ]);
          const langCode = String(m?.attributes?.originalLanguage || "ja").toLowerCase();
          const originCode = langCode === "ko" ? "KR" : langCode === "zh" || langCode === "zh-hk" ? "CN" : "JP";
          const meta = getOriginMeta(originCode, "MANGA");
          const tags = Array.isArray(m?.attributes?.tags)
            ? m.attributes.tags.map((t: any) => String(t?.attributes?.name?.en || "")).filter(Boolean)
            : [];
          const authors = (m?.relationships || [])
            .filter((r: any) => r.type === "author" || r.type === "artist")
            .slice(0, 4)
            .map((r: any) => ({ name: r?.attributes?.name || "", role: r.type === "artist" ? "رسام" : "مؤلف" }))
            .filter((a: any) => a.name);

          const detailPayload = {
            _id: isUuid ? m.id : rawId,
            anilistId: 0,
            malId: Number(m?.attributes?.links?.mal || 0) || null,
            mangadexId: m.id,
            mediaType: "manga",
            title: String(title),
            englishTitle: String(title),
            romajiTitle: String(titleObj["ja-ro"] || ""),
            synonyms,
            posterUrl,
            bannerUrl: "",
            description: translatedDesc,
            rating: 8.2,
            status: normalizeMangaStatus(m?.attributes?.status),
            countryOfOrigin: meta.countryOfOrigin,
            mediaFormat: meta.mediaFormat,
            originLabel: meta.originLabel,
            defaultReadingMode: meta.defaultReadingMode,
            genres: tags.length > 0 ? translateGenresListToArabic(tags).slice(0, 6) : ["أكشن", "فانتازيا"],
            authors,
            characters: [],
            related: [],
            recommendations: [],
            adaptedAnime: mdAdaptedAnime,
            chaptersCount: Number(m?.attributes?.lastChapter || 0) || null,
            releaseYear: m?.attributes?.year || null,
          };
          await serverCache.set(cacheKey, detailPayload, 6 * 60 * 60 * 1000);
          return detailPayload;
        }
      } catch {}
    }

    if (!media) {
      const fb = CURATED_FALLBACK_MANGA.find((m) => m._id === rawId || String(m.malId) === rawId);
      if (!fb) return null;
      return {
        ...fb,
        description: "عمل شهير متوفر للقراءة باللغة العربية والإنجليزية داخل المنصة.",
        authors: [],
        characters: [],
        related: [],
        recommendations: [],
        adaptedAnime: null,
      };
    }

    const mapped = mapAniListMangaItem(media)!;
    const rawDescription = String(media.description || "")
      .replace(/<[^>]*>/g, " ")
      .replace(/\(Source:.*?\)/gi, "")
      .replace(/\s+/g, " ")
      .trim();

    const mdSearchPool = [
      mapped.englishTitle || "",
      mapped.romajiTitle || "",
      mapped.title,
      ...(mapped.synonyms || []).filter((s: string) => /[a-zA-Z]{3,}/.test(s)).slice(0, 2),
    ].filter(Boolean);

    const translationPromise =
      rawDescription && needsArabicTranslation(rawDescription)
        ? translateToArabic(rawDescription).catch(() => rawDescription)
        : Promise.resolve(rawDescription);

    // Run MangaDex UUID resolution with a tight budget so details open fast (chapters endpoint can also resolve lazily)
    const mangadexId = await Promise.race([
      this.resolveMangaDexUuid(mdSearchPool, mapped.anilistId, mapped.releaseYear).catch(() => null),
      new Promise<null>((r) => setTimeout(() => r(null), 2200)),
    ]);
    if (mangadexId && mapped.anilistId) {
      void serverCache.set(`manga_md_map_al_${mapped.anilistId}`, mangadexId, 24 * 60 * 60 * 1000).catch(() => {});
    }

    const description = await Promise.race([
      translationPromise,
      Promise.resolve(rawDescription),
    ]);

    const authors = (media.staff?.edges || [])
      .filter((e: any) => /story|art|author|original creator/i.test(String(e?.role || "")))
      .slice(0, 4)
      .map((e: any) => ({
        name: e?.node?.name?.full || "",
        role: /art/i.test(String(e?.role || ""))
          ? "رسام"
          : /story/i.test(String(e?.role || ""))
            ? "مؤلف"
            : "القصة والرسم",
      }))
      .filter((a: any) => a.name);

    const characters = (media.characters?.edges || []).map((e: any) => ({
      id: e?.node?.id,
      name: e?.node?.name?.full || "Character",
      role: e?.role === "MAIN" ? "رئيسي" : "مساند",
      imageUrl: e?.node?.image?.large || "",
    }));

    let adaptedAnime: any = pickBestAdaptedAnime(media.relations?.edges || []);
    const related: any[] = [];
    const seenRel = new Set<number>();

    (media.relations?.edges || []).forEach((edge: any) => {
      const node = edge?.node;
      if (!node) return;
      const relType = String(edge?.relationType || "").toUpperCase();
      if (node.type === "MANGA" && relType !== "CHARACTER") {
        const rid = Number(node.id);
        if (!rid || seenRel.has(rid)) return;
        seenRel.add(rid);
        const rMeta = getOriginMeta(node.countryOfOrigin, node.format);
        related.push({
          id: String(rid),
          title: node.title?.english || node.title?.romaji || "Manga",
          posterUrl: node.coverImage?.extraLarge || node.coverImage?.large || "",
          originLabel: rMeta.originLabel,
          relation:
            relType === "SEQUEL"
              ? "تكملة"
              : relType === "PREQUEL"
                ? "قصة سابقة"
                : relType === "SPIN_OFF"
                  ? "عمل فرعي"
                  : relType === "SIDE_STORY"
                    ? "قصة جانبية"
                    : "عمل مرتبط",
          year: node.startDate?.year || null,
        });
      }
    });

    if (!adaptedAnime) {
      adaptedAnime = await Promise.race([
        resolveAdaptedAnimeByTitle(
          [mapped.englishTitle || "", mapped.romajiTitle || "", mapped.title],
          new Set([Number(media.id || 0)].filter(Boolean)),
        ).catch(() => null),
        new Promise<null>((r) => setTimeout(() => r(null), 1200)),
      ]);
    }

    const recommendations = (media.recommendations?.nodes || [])
      .map((n: any) => n?.mediaRecommendation)
      .filter((r: any) => r && r.type === "MANGA")
      .map((rec: any) => {
        const meta = getOriginMeta(rec.countryOfOrigin, rec.format);
        return {
          _id: String(rec.id),
          title: rec.title?.english || rec.title?.romaji || "Manga",
          posterUrl: rec.coverImage?.extraLarge || rec.coverImage?.large || "",
          rating: rec.averageScore ? Number((rec.averageScore / 10).toFixed(1)) : 8.0,
          originLabel: meta.originLabel,
        };
      });

    const result = {
      ...mapped,
      mangadexId,
      description: description || "لا توجد قصة متاحة لهذا العمل حالياً.",
      authors,
      characters,
      related,
      recommendations,
      adaptedAnime,
    };

    await serverCache.set(cacheKey, result, 6 * 60 * 60 * 1000);
    if (rawDescription && needsArabicTranslation(description)) {
      void translationPromise
        .then((bgTrans) => {
          if (bgTrans && /[\u0600-\u06FF]/.test(bgTrans)) {
            void serverCache.set(cacheKey, { ...result, description: bgTrans }, 6 * 60 * 60 * 1000);
          }
        })
        .catch(() => {});
    }
    return result;
    });
  },

  async getMangaChapters(params: {
    mangaId?: string;
    mangadexId?: string;
    title?: string;
    altTitle?: string;
    synonyms?: string[];
    bypassCache?: boolean;
  }): Promise<{ mangadexId: string | null; chapters: MangaChapterItem[] }> {
    let mdId = params.mangadexId?.trim() || null;
    const rawId = params.mangaId?.trim() || "";
    const bypassCache = params.bypassCache === true;
    if (!mdId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawId)) {
      mdId = rawId;
    }

    // Fast path: check numeric AniList chapter cache immediately before any upstream call
    if (!bypassCache && rawId && /^\d+$/.test(rawId)) {
      const fastCached = await serverCache.get<MangaChapterItem[]>(`manga_chapters_v16_al_${rawId}`, false);
      if (fastCached && fastCached.length > 0) {
        if (!mdId) {
          mdId = (await serverCache.get<string>(`manga_md_map_al_${rawId}`, false).catch(() => null)) || null;
        }
        return { mangadexId: mdId, chapters: fastCached };
      }
    }

    const candidateSet = new Set<string>();
    const pushTitle = (t?: string) => {
      const s = String(t || "").trim();
      if (s.length >= 2) candidateSet.add(s);
    };

    pushTitle(params.title);
    pushTitle(params.altTitle);
    if (Array.isArray(params.synonyms)) {
      params.synonyms.forEach((s) => pushTitle(s));
    }

    let detailsYear: number | null = null;
    let expectedChaptersCount = 0;
    if (rawId && /^\d+$/.test(rawId)) {
      const cachedDetails = bypassCache ? null : await serverCache.get<any>(`manga_details_v6_${rawId}`, true);
      const details =
        cachedDetails ||
        (bypassCache || candidateSet.size < 5 || !mdId
          ? await Promise.race([
              this.getMangaDetails(rawId, bypassCache).catch(() => null),
              new Promise<null>((r) => setTimeout(() => r(null), 2500)),
            ])
          : null);
      if (details) {
        if (details.mangadexId) mdId = details.mangadexId;
        if (details.releaseYear) detailsYear = Number(details.releaseYear) || null;
        if (details.chaptersCount) expectedChaptersCount = Number(details.chaptersCount) || 0;
        pushTitle(details.englishTitle || details.title);
        pushTitle(details.romajiTitle);
        if (Array.isArray(details.synonyms)) {
          details.synonyms.forEach((s: string) => pushTitle(s));
        }
      }
    }

    if (rawId.startsWith("azora-series::") || rawId.startsWith("olympus-series::")) {
      const slugHint = (rawId.split("::")[1] || "").replace(/-/g, " ").trim();
      pushTitle(slugHint);
    }

    const candidateTitles = Array.from(candidateSet);

    // Launch Arabic provider scraping IMMEDIATELY in parallel with MangaDex UUID resolution
    const earlyArabicChaptersPromise =
      candidateTitles.length > 0
        ? this.fetchArabicProviderChapters(candidateTitles, bypassCache).catch(() => [])
        : null;

    if (!mdId && candidateTitles.length > 0) {
      mdId = await Promise.race([
        this.resolveMangaDexUuid(
          candidateTitles.filter((t) => /[a-zA-Z0-9]/.test(t)).slice(0, 4),
          /^\d+$/.test(rawId) ? rawId : null,
          detailsYear,
        ).catch(() => null),
        new Promise<null>((r) => setTimeout(() => r(null), 4500)),
      ]);
      if (mdId && /^\d+$/.test(rawId)) {
        void serverCache.set(`manga_md_map_al_${rawId}`, mdId, 24 * 60 * 60 * 1000).catch(() => {});
      }
    }

    const keySuffix = rawId && /^\d+$/.test(rawId)
      ? `al_${rawId}`
      : (rawId.startsWith("azora-series::") || rawId.startsWith("olympus-series::"))
        ? rawId
        : (mdId || normalizeTitleKey(candidateTitles[0] || rawId));
    if (!keySuffix) {
      return { mangadexId: null, chapters: [] };
    }

    const cacheKey = `manga_chapters_v16_${keySuffix}`;
    if (!bypassCache) {
      const cached = await serverCache.get<MangaChapterItem[]>(cacheKey, false);
      if (cached && cached.length > 0) {
        return { mangadexId: mdId, chapters: cached };
      }
    }

    return coalesceManga(`${cacheKey}${bypassCache ? ":force" : ""}`, async () => {

    // Fetch MangaDex feed up to maxBatches keeping partial progress if deadline nears
    const fetchLangFeed = async (lang: "ar" | "en", maxBatches = 3, budgetMs = 5500): Promise<any[]> => {
      if (!mdId) return [];
      const collected: any[] = [];
      const deadlineAt = Date.now() + budgetMs;
      let total = 0;
      let fetchedCount = 0;

      for (let b = 0; b < maxBatches; b++) {
        const remaining = deadlineAt - Date.now();
        if (remaining < 900) break;
        const offset = b * 500;
        const url = `${MANGADEX_API}/manga/${mdId}/feed?limit=500&offset=${offset}&translatedLanguage[]=${lang}&order[chapter]=desc&includes[]=scanlation_group&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica`;
        const json = await fetchJsonSafe(url, Math.min(4500, remaining)).catch(() => null);
        const batch: any[] = Array.isArray(json?.data) ? json.data : [];
        if (typeof json?.total === "number" && json.total > 0) total = json.total;
        if (batch.length === 0) break;
        collected.push(...batch);
        fetchedCount += batch.length;
        if (batch.length < 500) break;
        if (total > 0 && offset + batch.length >= total) break;
      }

      if (total > fetchedCount && Date.now() < deadlineAt - 1000) {
        const readableNums = collected
          .filter((ch) => Number(ch?.attributes?.pages || 0) > 0 && !ch?.attributes?.externalUrl)
          .map((ch) => parseFloat(String(ch?.attributes?.chapter || "")))
          .filter((n) => Number.isFinite(n) && n >= 0);
        const minCollected = readableNums.length > 0 ? Math.min(...readableNums) : Infinity;
        if (minCollected > 3) {
          const ascUrl = `${MANGADEX_API}/manga/${mdId}/feed?limit=500&offset=0&translatedLanguage[]=${lang}&order[chapter]=asc&includes[]=scanlation_group&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica`;
          const ascJson = await fetchJsonSafe(ascUrl, Math.min(4000, deadlineAt - Date.now())).catch(() => null);
          if (Array.isArray(ascJson?.data) && ascJson.data.length > 0) {
            const seenIds = new Set(collected.map((c) => c.id));
            for (const item of ascJson.data) {
              if (!seenIds.has(item.id)) collected.push(item);
            }
          }
        }
      }

      return collected;
    };

    const [arRaw, arabicDirect] = await Promise.all([
      fetchLangFeed("ar", 3, 5500).catch(() => []),
      earlyArabicChaptersPromise || Promise.resolve([]),
    ]);

    const toCanonKey = (chStr: string, chNum: number, fallbackId: string): string => {
      if (Number.isFinite(chNum) && chStr) {
        return Number.isInteger(chNum) ? String(chNum) : String(parseFloat(chStr));
      }
      return chStr || fallbackId;
    };

    const byChapterKey = new Map<string, MangaChapterItem>();

    const ingest = (rawList: any[], lang: "ar" | "en", arBaselineCount = 0) => {
      for (const ch of rawList) {
        const attr = ch?.attributes;
        if (!attr) continue;
        // Skip external-only chapters that have 0 readable images (e.g., MangaPlus redirects)
        const pagesCount = Number(attr.pages || 0);
        if (pagesCount <= 0 || attr.externalUrl) continue;

        const chStr = attr.chapter ? String(attr.chapter).trim() : "";
        const chNum = chStr ? parseFloat(chStr) : 0;
        if (Number.isNaN(chNum) && !chStr) continue;
        // Never discard missing chapter 0 or decimal chapters unconditionally — dedup below ensures Arabic always wins per chapter key
        const dedupKey = toCanonKey(chStr, chNum, ch.id);
        const existing = byChapterKey.get(dedupKey);
        // Always prefer Arabic over English, or higher page count within same language
        if (existing) {
          if (existing.language === "ar" && lang !== "ar") continue;
          if (existing.language === lang && existing.pagesCount >= pagesCount) continue;
        }

        const groupRel = (ch?.relationships || []).find((r: any) => r.type === "scanlation_group");
        const chTitle = attr.title ? String(attr.title).trim() : "";

        byChapterKey.set(dedupKey, {
          id: ch.id,
          num: chStr || "0",
          chapterNumber: Number.isFinite(chNum) ? chNum : 0,
          volume: attr.volume || null,
          title: chTitle || `الفصل ${chStr || "الخاص"}`,
          language: lang,
          languageLabel: lang === "ar" ? "عربي" : "إنجليزي",
          pagesCount,
          publishAt: attr.publishAt || attr.readableAt || new Date().toISOString(),
          groupName: groupRel?.attributes?.name || undefined,
        });
      }
    };

    ingest(arRaw, "ar");
    // Merge direct Arabic provider chapters whenever missing or when overriding MangaDex gaps
    for (const ch of arabicDirect) {
      const dedupKey = toCanonKey(ch.num, ch.chapterNumber, ch.id);
      if (!byChapterKey.has(dedupKey)) {
        byChapterKey.set(dedupKey, ch);
      }
    }

    const arCount = byChapterKey.size;

    // Arabic always wins for every chapter key; supplement missing/trailing chapters from English
    const detectGaps = () => {
      if (arCount === 0) return true;
      if (arCount < 5 && (expectedChaptersCount === 0 || expectedChaptersCount >= 5)) return true;
      if (expectedChaptersCount >= 15 && arCount < Math.floor(expectedChaptersCount * 0.55)) return true;
      const posNums = Array.from(byChapterKey.values())
        .map((c) => Number(c.chapterNumber))
        .filter((n) => Number.isFinite(n) && n >= 0);
      if (posNums.length === 0) return true;
      if (posNums.length >= 3 && Math.min(...posNums) > 5) return true;
      const intSet = new Set(posNums.filter((n) => n >= 1).map((n) => Math.floor(n)));
      const maxInt = intSet.size > 0 ? Math.max(...Array.from(intSet)) : 0;
      if (maxInt >= 10 && maxInt - intSet.size > Math.max(8, Math.floor(maxInt * 0.15))) return true;
      return false;
    };

    const hasInternalOrExpectedGaps = detectGaps();
    let enRaw: any[] = [];
    let enExternalTailHighest = 0;

    if (mdId && (hasInternalOrExpectedGaps || expectedChaptersCount === 0)) {
      enRaw = await fetchLangFeed("en", hasInternalOrExpectedGaps ? 3 : 1, hasInternalOrExpectedGaps ? 4500 : 3500).catch(() => []);
      for (const ch of enRaw) {
        const chNum = parseFloat(String(ch?.attributes?.chapter || ""));
        if (Number.isFinite(chNum) && (Number(ch?.attributes?.pages || 0) <= 0 || ch?.attributes?.externalUrl)) {
          enExternalTailHighest = Math.max(enExternalTailHighest, chNum);
        }
      }
      ingest(enRaw, "en", arCount);
    }

    const currentMaxChapter = Array.from(byChapterKey.values()).reduce(
      (max, c) => Math.max(max, Number(c.chapterNumber) || 0),
      0,
    );
    const hasBlockedMdTail = enExternalTailHighest > currentMaxChapter + 1;

    // Check remaining gaps AFTER merging Arabic + MangaDex EN so WeebCentral / MangaPill fill every missing chapter range
    const hasRemainingGaps = (() => {
      if (byChapterKey.size === 0 || byChapterKey.size < 5) return true;
      if (expectedChaptersCount >= 10 && byChapterKey.size < Math.floor(expectedChaptersCount * 0.85)) return true;
      const posNums = Array.from(byChapterKey.values())
        .map((c) => Number(c.chapterNumber))
        .filter((n) => Number.isFinite(n) && n >= 0);
      if (posNums.length === 0) return true;
      if (posNums.length >= 3 && Math.min(...posNums) > 2) return true;
      const intSet = new Set(posNums.filter((n) => n >= 1).map((n) => Math.floor(n)));
      const maxInt = intSet.size > 0 ? Math.max(...Array.from(intSet)) : 0;
      if (maxInt >= 10 && maxInt - intSet.size >= 3) return true;
      return false;
    })();

    // Fallback to WeebCentral / MangaPill when MangaDex & Arabic providers yield 0 readable chapters,
    // leave ANY internal/opening/expected gaps (e.g. One Piece, Sakamoto Days, Lookism, Naruto),
    // or have newer external-only DMCA stubs on MangaDex
    const stillNeedsEnglishScrape =
      arCount === 0 ||
      arCount < 5 ||
      hasBlockedMdTail ||
      hasRemainingGaps ||
      (expectedChaptersCount >= 15 && byChapterKey.size < Math.floor(expectedChaptersCount * 0.85)) ||
      (expectedChaptersCount === 0 && !mdId && currentMaxChapter < 150);

    if (stillNeedsEnglishScrape && candidateTitles.length > 0) {
      const englishPool = candidateTitles
        .map((t) => cleanAnimeTitle(normalizeConfusableLatin(t)).trim())
        .filter((t) => t.length >= 3 && /[a-zA-Z]/.test(t));
      const normTargetsEn = englishPool.map((t) => stripTitleWrappers(t)).filter((k) => k.length >= 2);
      const scoreEnTitle = (cand: string) => {
        const nc = stripTitleWrappers(normalizeConfusableLatin(cand));
        if (!nc || nc.length < 2) return 0;
        let best = 0;
        for (const nt of normTargetsEn) {
          if (nc === nt) return 120;
          const minL = Math.min(nc.length, nt.length);
          const ratio = minL / Math.max(nc.length, nt.length, 1);
          if (minL >= 4 && ratio >= 0.45 && (nc.startsWith(nt) || nt.startsWith(nc))) best = Math.max(best, 88);
        }
        return best;
      };
      const enHeaders = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0" };

      const tryWeebCentral = async (): Promise<MangaChapterItem[]> => {
        for (const q of englishPool.slice(0, 3)) {
          try {
            const sRes = await fetch(
              `https://weebcentral.com/search/data?text=${encodeURIComponent(q)}&sort=Best%20Match&order=Ascending&official=Any&display_mode=Minimal%20Display`,
              { headers: enHeaders, signal: AbortSignal.timeout(6000) },
            );
            if (!sRes.ok) continue;
            const $ = cheerio.load(await sRes.text());
            const cands: { sid: string; score: number }[] = [];
            $("a[href*='/series/']").each((_, el) => {
              const href = $(el).attr("href") || "";
              const m = href.match(/\/series\/([^/?#]+)\//);
              if (!m) return;
              const sc = scoreEnTitle($(el).text().replace(/\s+/g, " ").trim());
              if (sc >= 58) cands.push({ sid: m[1], score: sc });
            });
            cands.sort((a, b) => b.score - a.score);
            for (const cand of cands.slice(0, 2)) {
              const chRes = await fetch(`https://weebcentral.com/series/${cand.sid}/full-chapter-list`, {
                headers: { ...enHeaders, Referer: `https://weebcentral.com/series/${cand.sid}` },
                signal: AbortSignal.timeout(6500),
              });
              if (!chRes.ok) continue;
              const $c = cheerio.load(await chRes.text());
              const list: MangaChapterItem[] = [];
              const seen = new Set<string>();
              $("a[href*='/chapters/']", $c.root()).each((_, el) => {
                const href = $c(el).attr("href") || "";
                const cm = href.match(/\/chapters\/([^/?#]+)/);
                const txt = $c(el).text().replace(/\s+/g, " ").trim();
                const numStr = extractChapterNumToken(txt);
                if (!cm || !numStr) return;
                const chNum = parseFloat(numStr);
                if (!Number.isFinite(chNum) || seen.has(numStr)) return;
                seen.add(numStr);
                list.push({
                  id: `weebcentral::${cm[1]}`,
                  num: numStr,
                  chapterNumber: chNum,
                  volume: null,
                  title: `الفصل ${numStr}`,
                  language: "en",
                  languageLabel: "إنجليزي",
                  pagesCount: 0,
                  publishAt: new Date().toISOString(),
                });
              });
              if (list.length > 0) return list;
            }
          } catch {}
        }
        return [];
      };

      const tryMangaPill = async (): Promise<MangaChapterItem[]> => {
        for (const q of englishPool.slice(0, 3)) {
          try {
            const sRes = await fetch(`https://mangapill.com/search?q=${encodeURIComponent(q)}`, {
              headers: enHeaders,
              signal: AbortSignal.timeout(6000),
            });
            if (!sRes.ok) continue;
            const $ = cheerio.load(await sRes.text());
            const cands: { href: string; score: number }[] = [];
            $("a[href^='/manga/']").each((_, el) => {
              const href = $(el).attr("href") || "";
              const sc = scoreEnTitle($(el).text().replace(/\s+/g, " ").trim());
              if (sc >= 58) cands.push({ href, score: sc });
            });
            cands.sort((a, b) => b.score - a.score);
            for (const cand of cands.slice(0, 2)) {
              const dRes = await fetch(`https://mangapill.com${cand.href}`, {
                headers: enHeaders,
                signal: AbortSignal.timeout(6000),
              });
              if (!dRes.ok) continue;
              const $d = cheerio.load(await dRes.text());
              const list: MangaChapterItem[] = [];
              const seen = new Set<string>();
              $d("a[href^='/chapters/']").each((_, el) => {
                const href = $d(el).attr("href") || "";
                const cm = href.match(/^\/chapters\/([^/?#]+)\/([^/?#]+)/);
                const txt = $d(el).text().replace(/\s+/g, " ").trim();
                const numStr = cm ? extractChapterNumToken(txt, cm[2] || "") : null;
                if (!cm || !numStr) return;
                const chNum = parseFloat(numStr);
                if (!Number.isFinite(chNum) || seen.has(numStr)) return;
                seen.add(numStr);
                list.push({
                  id: `mangapill::${cm[1]}::${cm[2]}`,
                  num: numStr,
                  chapterNumber: chNum,
                  volume: null,
                  title: `الفصل ${numStr}`,
                  language: "en",
                  languageLabel: "إنجليزي",
                  pagesCount: 0,
                  publishAt: new Date().toISOString(),
                });
              });
              if (list.length > 0) return list;
            }
          } catch {}
        }
        return [];
      };

      const [wcRes, mpRes, mfGroups] = await Promise.race([
        Promise.all([
          tryWeebCentral().catch(() => []),
          tryMangaPill().catch(() => []),
          searchDynamicWpAndGlobalMangaChapters(englishPool, {
            includeApkPreferred: false,
            includeEnglishGlobal: true,
            skipBuiltInIds: ["mangatime", "mangatuk", "azora", "olympus", "3asq", "onma", "mangadex", "weebcentral", "mangapill", "swatmanga", "aresnovel", "dilar"],
            deadlineMs: 4500,
          }).catch(() => []),
        ]),
        new Promise<[MangaChapterItem[], MangaChapterItem[], any[]]>((r) =>
          setTimeout(() => r([[], [], []]), 6800),
        ),
      ]);
      const mfRes: MangaChapterItem[] = (mfGroups || []).flatMap((g: any) =>
        (g.items || []).map((item: any) => ({
          id: item.id,
          num: item.num,
          chapterNumber: item.chapterNumber,
          volume: item.volume || null,
          title: item.title,
          language: item.language,
          languageLabel: item.languageLabel,
          pagesCount: item.pagesCount || 0,
          publishAt: item.publishAt,
        })),
      );
      const bestFallback = wcRes.length >= mpRes.length ? wcRes : mpRes;
      const secondaryFallback = wcRes.length >= mpRes.length ? mpRes : wcRes;
      for (const ch of [...bestFallback, ...secondaryFallback, ...mfRes]) {
        const dedupKey = toCanonKey(ch.num, ch.chapterNumber, ch.id);
        if (!byChapterKey.has(dedupKey)) byChapterKey.set(dedupKey, ch);
      }
    }

    const chapters = Array.from(byChapterKey.values()).sort(
      (a, b) => b.chapterNumber - a.chapterNumber,
    );

    if (mdId && rawId && /^\d+$/.test(rawId)) {
      await serverCache.set(`manga_md_map_al_${rawId}`, mdId, 7 * 24 * 60 * 60 * 1000);
    }
    if (chapters.length > 0) {
      await serverCache.set(cacheKey, chapters, 30 * 60 * 1000);
    }

    return { mangadexId: mdId, chapters };
    });
  },

  async fetchArabicProviderChapters(titles: string[], bypassCache = false): Promise<MangaChapterItem[]> {
    const sequelTermsRegex = /\b(ragnarok|arise|sequel|after story|side story|spin off|gaiden|part\s*\d+|season\s*\d+|boruto|shippuden|zero)\b/i;
    const expanded: string[] = [];
    for (const raw of titles) {
      const cleaned = cleanAnimeTitle(String(raw || "")).trim();
      if (!cleaned || cleaned.length < 3) continue;
      // Skip non-Latin/non-Arabic scripts (Kana, Kanji, Hangul, Thai) that Arabic manga sites never index
      if (!/[a-zA-Z0-9\u0600-\u06FF]/.test(cleaned)) continue;
      expanded.push(cleaned);
      const colonParts = cleaned.split(/\s*[:–—]\s*/);
      const basePart = colonParts[0].trim();
      const subPart = colonParts.slice(1).join(" ").trim();
      if (
        basePart &&
        basePart.length >= 4 &&
        basePart !== cleaned &&
        !sequelTermsRegex.test(subPart)
      ) {
        expanded.push(basePart);
      }
      // Also push secondary Romaji/English title after colon (e.g. "Demon Slayer: Kimetsu no Yaiba" -> "Kimetsu no Yaiba")
      if (
        subPart &&
        subPart.length >= 5 &&
        subPart !== cleaned &&
        !sequelTermsRegex.test(subPart) &&
        !/^\d+$/.test(subPart)
      ) {
        expanded.push(subPart);
      }
    }

    const cleanTitles = Array.from(new Set(expanded)).slice(0, 10);
    if (cleanTitles.length === 0) return [];

    const normTargets = Array.from(new Set(cleanTitles.map(stripTitleWrappers).filter((k) => k.length >= 2)));
    if (normTargets.length === 0) return [];

    const cacheKey = `ar_chapters_v13_${normTargets.slice(0, 4).join("|")}`;
    if (!bypassCache) {
      const cached = await serverCache.get<MangaChapterItem[]>(cacheKey, false);
      if (cached && cached.length > 0) return cached;
    }

    return coalesceManga(`${cacheKey}${bypassCache ? ":force" : ""}`, async () => {

    const spinoffMarkers = [
      "ragnarok",
      "arise",
      "novel",
      "side story",
      "spin off",
      "doujinshi",
      "after story",
      "gaiden",
      "fan made",
    ];

    const scoreTitleMatch = (candidateTitle: string, extraPenaltyTerms: string[] = []): number => {
      const cRawNorm = normalizeTitleKey(candidateTitle);
      const cNorm = stripTitleWrappers(candidateTitle);
      if (!cNorm || cNorm.length < 2) return 0;
      const cWords = cNorm.split(" ").filter(Boolean);
      let best = 0;
      for (const tNorm of normTargets) {
        if (cNorm === tNorm) {
          best = Math.max(best, 120);
          continue;
        }
        const tWords = tNorm.split(" ").filter(Boolean);
        // Guard single-word titles like "Berserk" from matching unrelated multi-word titles like "Berserk of Gluttony"
        if (tWords.length === 1 && cWords.length >= 2 && cWords[0] === tWords[0]) {
          const rest = cWords.slice(1).join(" ");
          if (/^(manga|manhwa|manhua|colored|digital colored|ar|\d+)$/i.test(rest)) {
            best = Math.max(best, 95);
          }
          continue;
        }
        const minLen = Math.min(cNorm.length, tNorm.length);
        const maxLen = Math.max(cNorm.length, tNorm.length);
        const lenRatio = minLen / Math.max(1, maxLen);

        if (minLen >= 4 && lenRatio >= 0.45 && (cNorm.startsWith(tNorm) || tNorm.startsWith(cNorm))) {
          const diff = Math.abs(cNorm.length - tNorm.length);
          const extraWords = Math.abs(cWords.length - tWords.length);
          best = Math.max(best, Math.max(45, 96 - diff - extraWords * 10));
        } else if (minLen >= 5 && lenRatio >= 0.5 && (cNorm.includes(tNorm) || tNorm.includes(cNorm))) {
          best = Math.max(best, 64);
        }
      }
      const penaltyTerms = [...spinoffMarkers, ...extraPenaltyTerms];
      for (const term of penaltyTerms) {
        const candHas = cRawNorm.includes(term);
        const targetHas = normTargets.some((t) => t.includes(term));
        if (candHas !== targetHas && (candHas || spinoffMarkers.includes(term))) {
          best -= 75;
        }
      }
      // Small tie-breaker penalty for colored editions so official B&W wins conflicts while colored still fills missing chapters
      if (/\b(?:digital\s+)?colored\b/i.test(cRawNorm) && !normTargets.some((t) => /\bcolored\b/i.test(t))) {
        best = Math.max(best, 96) - 6;
      }
      return best;
    };

    const browserHeaders = {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0",
    };

    const providerDeadlineAt = Date.now() + 12000;

    const tryAzora = async (): Promise<{ score: number; items: MangaChapterItem[] }> => {
      const detectAzoraSeasonSplit = (
        postTitle: string,
      ): { baseNorm: string; seasonNum: number } | null => {
        const cNorm = normalizeTitleKey(postTitle);
        const m = cNorm.match(/^(.+?)\s+(?:s|season|part)\s*(\d{1,2})$/i);
        if (!m) return null;
        return { baseNorm: m[1].trim(), seasonNum: Number(m[2]) };
      };

      const targetHasSeasonMarker = normTargets.some((t) => /\b(?:s|season|part)\s*\d+\b/i.test(t));

      const searchAzoraPosts = async (
        qTitle: string,
      ): Promise<{ post: any; origin: string; score: number; seasonNum?: number }[]> => {
        try {
          let qRes: any = null;
          let matchedAzOrigin = getPrimaryAzoraOrigin();
          for (const azOrigin of getAzoraOrigins()) {
            const candidate = await fetchJsonSafe(
              `${azOrigin}/api/query?searchTerm=${encodeURIComponent(qTitle)}&perPage=12`,
              5500,
            );
            if (Array.isArray(candidate?.posts)) {
              recordSourceSuccess("azora", azOrigin);
              qRes = candidate;
              matchedAzOrigin = azOrigin;
              break;
            }
            recordSourceFailure("azora", azOrigin, "empty");
          }
          const posts: any[] = Array.isArray(qRes?.posts) ? qRes.posts : [];
          const ranked = posts
            .filter((p) => {
              // Skip text-only web novels so they never masquerade as comic chapters
              if (String(p?.seriesType || "").toUpperCase() === "NOVEL") return false;
              const genreNames = Array.isArray(p?.genres)
                ? p.genres.map((g: any) => String(g?.name || "").trim().toLowerCase())
                : [];
              if (genreNames.some((g: string) => g === "رواية" || g === "روايات" || g === "novel")) {
                return false;
              }
              return true;
            })
            .map((p) => {
              const alts = [p.postTitle, ...(Array.isArray(p.alternativeTitles) ? p.alternativeTitles : [])].filter(Boolean);
              let maxScore = Math.max(0, ...alts.map((a) => scoreTitleMatch(String(a))));
              let seasonNum: number | undefined;

              if (!targetHasSeasonMarker) {
                for (const a of alts) {
                  const split = detectAzoraSeasonSplit(String(a));
                  if (split && normTargets.includes(split.baseNorm)) {
                    maxScore = Math.max(maxScore, 112);
                    seasonNum = split.seasonNum;
                  }
                }
              }

              return { post: p, origin: matchedAzOrigin, score: maxScore, seasonNum };
            })
            .filter((x) => x.score >= 58)
            .sort((a, b) => b.score - a.score);
          return ranked;
        } catch {
          return [];
        }
      };

      const fetchAzoraChapters = async (bestPost: any, preferredOrigin?: string): Promise<MangaChapterItem[]> => {
        if (!bestPost?.id || !bestPost?.slug) return [];
        const mapped: MangaChapterItem[] = [];
        const seenSlugs = new Set<string>();
        const take = 500;
        const azCandidates = preferredOrigin
          ? [preferredOrigin, ...getAzoraOrigins().filter((o) => o !== preferredOrigin)]
          : getAzoraOrigins();
        let workingOrigin = azCandidates[0] || getPrimaryAzoraOrigin();

        for (let skip = 0; skip < 4500; skip += take) {
          const remaining = providerDeadlineAt - Date.now();
          if (remaining < 1000) break;
          let chRes: any = null;
          const tryList = skip === 0 ? azCandidates : [workingOrigin];
          for (const azOrigin of tryList) {
            const candidate = await fetchJsonSafe(
              `${azOrigin}/api/chapters?postId=${bestPost.id}&take=${take}${skip > 0 ? `&skip=${skip}` : ""}`,
              Math.min(6000, remaining),
            ).catch(() => null);
            if (Array.isArray(candidate?.post?.chapters)) {
              workingOrigin = azOrigin;
              chRes = candidate;
              break;
            }
          }
          const rawChaps: any[] = Array.isArray(chRes?.post?.chapters) ? chRes.post.chapters : [];
          if (rawChaps.length === 0) break;

          for (const ch of rawChaps) {
            if (
              ch.isLocked ||
              ch.isAccessible === false ||
              ch.isPermanentlyLocked ||
              ch.isShortLinkLocked ||
              Number(ch.price || 0) > 0
            ) {
              continue;
            }
            const chSlug = String(ch.slug || "");
            if (seenSlugs.has(chSlug)) continue;
            seenSlugs.add(chSlug);
            const numVal = Number(ch.number);
            if (!Number.isFinite(numVal)) continue;
            const numStr = String(ch.number);
            mapped.push({
              id: `azora::${bestPost.slug}::${chSlug}`,
              num: numStr,
              chapterNumber: numVal,
              volume: null,
              title: ch.title ? String(ch.title).trim() : `الفصل ${numStr}`,
              language: "ar",
              languageLabel: "عربي",
              pagesCount: 0,
              publishAt: ch.createdAt || new Date().toISOString(),
            });
          }

          if (rawChaps.length < take) break;
        }
        return mapped;
      };

      const resolveFromRanked = async (
        ranked: { post: any; origin: string; score: number; seasonNum?: number }[],
      ): Promise<{ score: number; items: MangaChapterItem[] } | null> => {
        if (ranked.length === 0) return null;

        // Detect split-season siblings (e.g. Tower of God S1, S2, S3)
        const seasonSiblings = ranked.filter(
          (r) => typeof r.seasonNum === "number" && r.score >= 100,
        );
        const uniqueSeasons = new Map<number, { post: any; origin: string; score: number; seasonNum: number }>();
        for (const s of seasonSiblings) {
          if (s.seasonNum && !uniqueSeasons.has(s.seasonNum)) {
            uniqueSeasons.set(s.seasonNum, s as any);
          }
        }

        if (uniqueSeasons.size >= 2) {
          const orderedSeasons = Array.from(uniqueSeasons.values()).sort(
            (a, b) => a.seasonNum - b.seasonNum,
          );
          const fetchedAll = await Promise.all(
            orderedSeasons.map(async (entry) => ({
              seasonNum: entry.seasonNum,
              score: entry.score,
              items: await fetchAzoraChapters(entry.post, entry.origin),
            })),
          );
          const nonEmpty = fetchedAll.filter((x) => x.items.length > 0);
          if (nonEmpty.length > 0) {
            const combined: MangaChapterItem[] = [];
            let cumulativeOffset = 0;

            for (let idx = 0; idx < nonEmpty.length; idx++) {
              const seg = nonEmpty[idx];
              const sortedAsc = [...seg.items].sort((a, b) => a.chapterNumber - b.chapterNumber);
              const segMin = sortedAsc[0]?.chapterNumber ?? 0;
              const segMax = sortedAsc[sortedAsc.length - 1]?.chapterNumber ?? 0;

              // Reset-per-season numbering if later season restarts near 0/1 rather than continuing sequentially
              const resetsNumbering = idx > 0 && segMin <= 2 && cumulativeOffset > 5;
              const appliedOffset = resetsNumbering ? cumulativeOffset : 0;

              for (const ch of sortedAsc) {
                const rawNum = ch.chapterNumber;
                const mappedNum =
                  appliedOffset > 0
                    ? rawNum <= 0
                      ? appliedOffset + 0.5
                      : appliedOffset + rawNum
                    : rawNum;
                const mappedNumStr = Number.isInteger(mappedNum)
                  ? String(mappedNum)
                  : String(Number(mappedNum.toFixed(2)));
                combined.push({
                  ...ch,
                  num: mappedNumStr,
                  chapterNumber: mappedNum,
                  title: `الموسم ${seg.seasonNum} · ${ch.title || `الفصل ${ch.num}`}`,
                });
              }

              if (resetsNumbering || idx === 0) {
                cumulativeOffset = (appliedOffset > 0 ? appliedOffset : 0) + Math.max(Math.floor(segMax), sortedAsc.length);
              } else {
                cumulativeOffset = Math.max(cumulativeOffset, Math.floor(segMax));
              }
            }

            return { score: Math.max(...nonEmpty.map((s) => s.score)), items: combined };
          }
        }

        for (const cand of ranked.slice(0, 3)) {
          if (cand?.post) {
            const ch = await fetchAzoraChapters(cand.post, cand.origin);
            if (ch.length > 0) return { score: cand.score, items: ch };
          }
        }
        return null;
      };

      // Stage 1: primary title alone (single fast request, avoids rate-limit bursts)
      const firstRanked = await searchAzoraPosts(cleanTitles[0]);
      const firstResolved = await resolveFromRanked(firstRanked);
      if (firstResolved) return firstResolved;

      // Stage 2: remaining synonyms in batches of 2
      for (let i = 1; i < cleanTitles.length; i += 2) {
        if (Date.now() > providerDeadlineAt - 1500) break;
        const batch = await Promise.all(cleanTitles.slice(i, i + 2).map(searchAzoraPosts));
        const mergedRanked = batch.flat().sort((a, b) => b.score - a.score);
        const resolved = await resolveFromRanked(mergedRanked);
        if (resolved) return resolved;
      }
      return { score: 0, items: [] };
    };

    const tryOlympus = async (): Promise<{ score: number; items: MangaChapterItem[] }> => {
      const searchOlympusSeries = async (qTitle: string): Promise<{ href: string; slug: string; score: number }[]> => {
        const cleanSearchQ = qTitle.replace(/[:'’"`]+/g, " ").replace(/\s+/g, " ").trim();
        for (const host of getOlympusOrigins()) {
          try {
            const searchRes = await fetch(
              `${host}/ajax/search?keyword=${encodeURIComponent(cleanSearchQ)}`,
              {
                headers: browserHeaders,
                signal: AbortSignal.timeout(5500),
              },
            );
            if (!searchRes.ok) continue;
            const html = await searchRes.text();
            const $ = cheerio.load(html);
            const candidates: { href: string; slug: string; score: number }[] = [];
            $("a[href*='/series/']").each((_, el) => {
              const href = $(el).attr("href") || "";
              const m = href.match(/\/series\/([^/?#]+)\/?$/);
              if (!m) return;
              const slug = m[1];
              const fullCardText = $(el).text().replace(/\s+/g, " ").trim();
              if (/رواية/.test(fullCardText)) return;
              const txt =
                $(el).find("h4, h3, .font-bold, span").first().text().trim() ||
                fullCardText;
              const score = scoreTitleMatch(txt);
              if (score >= 58) candidates.push({ href, slug, score });
            });
            candidates.sort((a, b) => b.score - a.score);
            if (candidates.length > 0) return candidates.slice(0, 3);
          } catch {}
        }
        return [];
      };

      const fetchOlympusChapters = async (chosen: { href: string; slug: string }): Promise<MangaChapterItem[]> => {
        const seriesOrigin = /^https?:\/\/olympustaff\.com/i.test(chosen.href)
          ? "https://olympustaff.com"
          : (getOlympusOrigins()[0] || "https://fareeqx.com");
        const parsePage = async (
          pageNum: number,
          timeoutMs = 5500,
        ): Promise<{ items: MangaChapterItem[]; lockedNums: Set<string>; maxPage: number }> => {
          const url =
            pageNum === 1
              ? `${seriesOrigin}/series/${chosen.slug}`
              : `${seriesOrigin}/series/${chosen.slug}?page=${pageNum}`;
          const r = await fetch(url, {
            headers: browserHeaders,
            signal: AbortSignal.timeout(timeoutMs),
          });
          if (!r.ok) return { items: [], lockedNums: new Set(), maxPage: 1 };
          const pageHtml = await r.text();
          const $p = cheerio.load(pageHtml);
          let maxPage = 1;
          $p("a[href*='?page=']").each((_, el) => {
            const pm = ($p(el).attr("href") || "").match(/[?&]page=(\d+)/);
            if (pm) maxPage = Math.max(maxPage, Number(pm[1]));
          });

          // Skip early-access / VIP locked chapter cards (`href="#"`) and never trust `.inepcx` top promo links
          const lockedNums = new Set<string>();
          const items: MangaChapterItem[] = [];
          const seenOnPage = new Set<string>();

          const chapterCards = $p(".chapter-card");
          if (chapterCards.length > 0) {
            chapterCards.each((_, card) => {
              const innerLink = $p(card).find("a.chapter-link, a").first();
              const link = innerLink.length > 0 ? innerLink : $p(card).closest("a");
              const href = (link.attr("href") || "").trim();
              const cardText = $p(card).text().replace(/\s+/g, " ").trim();
              const cm = href.match(/\/series\/[^/]+\/(\d+(?:\.\d+)?)\/?$/);
              if (!cm || href === "#") {
                const lockedMatch = cardText.match(/الفصل\s+(\d+(?:\.\d+)?)/) || cardText.match(/(\d+(?:\.\d+)?)/);
                if (lockedMatch) lockedNums.add(lockedMatch[1]);
                return;
              }
              const numStr = cm[1];
              const chNum = parseFloat(numStr);
              if (!Number.isFinite(chNum) || seenOnPage.has(numStr)) return;
              seenOnPage.add(numStr);
              items.push({
                id: `olympus::${chosen.slug}::${numStr}`,
                num: numStr,
                chapterNumber: chNum,
                volume: null,
                title: `الفصل ${numStr}`,
                language: "ar",
                languageLabel: "عربي",
                pagesCount: 0,
                publishAt: new Date().toISOString(),
              });
            });
          } else {
            $p(`a.chapter-link[href*="/series/${chosen.slug}/"]`).each((_, el) => {
              const href = ($p(el).attr("href") || "").trim();
              const cm = href.match(/\/series\/[^/]+\/(\d+(?:\.\d+)?)\/?$/);
              if (!cm) return;
              const numStr = cm[1];
              const chNum = parseFloat(numStr);
              if (!Number.isFinite(chNum) || seenOnPage.has(numStr)) return;
              seenOnPage.add(numStr);
              items.push({
                id: `olympus::${chosen.slug}::${numStr}`,
                num: numStr,
                chapterNumber: chNum,
                volume: null,
                title: `الفصل ${numStr}`,
                language: "ar",
                languageLabel: "عربي",
                pagesCount: 0,
                publishAt: new Date().toISOString(),
              });
            });
          }
          return { items, lockedNums, maxPage };
        };

        const first = await parsePage(1, Math.min(5500, Math.max(1500, providerDeadlineAt - Date.now())));
        const allItems = [...first.items];
        const allLocked = new Set<string>(first.lockedNums);
        const totalPagesToFetch = Math.min(first.maxPage, 75);

        // Fetch remaining pages in gentle batches of 4 so long manhwas load cleanly without upstream bursts or losing partial results
        for (let startP = 2; startP <= totalPagesToFetch; startP += 4) {
          const remaining = providerDeadlineAt - Date.now();
          if (remaining < 1000) break;
          const batchNums: number[] = [];
          for (let p = startP; p < startP + 4 && p <= totalPagesToFetch; p++) {
            batchNums.push(p);
          }
          const results = await Promise.all(
            batchNums.map((p) =>
              parsePage(p, Math.min(5000, remaining)).catch(() => ({
                items: [],
                lockedNums: new Set<string>(),
                maxPage: 1,
              })),
            ),
          );
          results.forEach((res) => {
            allItems.push(...res.items);
            res.lockedNums.forEach((n) => allLocked.add(n));
          });
        }
        return allItems.filter((item) => !allLocked.has(item.num));
      };

      const firstHits = await searchOlympusSeries(cleanTitles[0]);
      for (const hit of firstHits) {
        const ch = await fetchOlympusChapters(hit);
        if (ch.length > 0) return { score: hit.score, items: ch };
      }

      for (let i = 1; i < cleanTitles.length; i += 2) {
        if (Date.now() > providerDeadlineAt - 1500) break;
        const batch = await Promise.all(cleanTitles.slice(i, i + 2).map(searchOlympusSeries));
        const merged = batch.flat().sort((a, b) => b.score - a.score);
        for (const hit of merged.slice(0, 3)) {
          const ch = await fetchOlympusChapters(hit);
          if (ch.length > 0) return { score: hit.score, items: ch };
        }
      }
      return { score: 0, items: [] };
    };

    const mergeSplitSeasons = (
      segments: { seasonNum: number; items: MangaChapterItem[] }[],
    ): MangaChapterItem[] => {
      const ordered = [...segments].sort((a, b) => a.seasonNum - b.seasonNum);
      const combined: MangaChapterItem[] = [];
      let cumulativeOffset = 0;

      for (let idx = 0; idx < ordered.length; idx++) {
        const seg = ordered[idx];
        const sortedAsc = [...seg.items].sort((a, b) => a.chapterNumber - b.chapterNumber);
        const segMin = sortedAsc[0]?.chapterNumber ?? 0;
        const segMax = sortedAsc[sortedAsc.length - 1]?.chapterNumber ?? 0;
        const resetsNumbering = idx > 0 && segMin <= 2 && cumulativeOffset > 5;
        const appliedOffset = resetsNumbering ? cumulativeOffset : 0;

        for (const ch of sortedAsc) {
          const rawNum = ch.chapterNumber;
          const mappedNum =
            appliedOffset > 0
              ? rawNum <= 0
                ? appliedOffset + 0.5
                : appliedOffset + rawNum
              : rawNum;
          const mappedNumStr = Number.isInteger(mappedNum)
            ? String(mappedNum)
            : String(Number(mappedNum.toFixed(2)));
          combined.push({
            ...ch,
            num: mappedNumStr,
            chapterNumber: mappedNum,
            title: `الموسم ${seg.seasonNum} · ${ch.title || `الفصل ${ch.num}`}`,
          });
        }

        if (resetsNumbering || idx === 0) {
          cumulativeOffset = (appliedOffset > 0 ? appliedOffset : 0) + Math.max(Math.floor(segMax), sortedAsc.length);
        } else {
          cumulativeOffset = Math.max(cumulativeOffset, Math.floor(segMax));
        }
      }
      return combined;
    };

    const detectSplitSeasonNumber = (candidateTitle: string): number | null => {
      const targetHasSeason = normTargets.some((t) => /\b(?:s|season|part)\s*\d+\b/i.test(t));
      if (targetHasSeason) return null;
      const cNorm = normalizeTitleKey(candidateTitle);
      const m = cNorm.match(/^(.+?)\s+(?:(?:s|season|part)\s*(\d{1,2})|(\d{1,2}))$/i);
      if (!m) return null;
      const base = m[1].trim();
      const sNum = Number(m[2] || m[3]);
      if (!Number.isFinite(sNum) || sNum < 1 || sNum > 15) return null;
      return normTargets.includes(base) ? sNum : null;
    };

    const try3asq = async (): Promise<{ score: number; items: MangaChapterItem[] }> => {
      const parse3asqChaptersHtml = (
        html: string,
        slug: string,
      ): { items: MangaChapterItem[]; maxPage: number } => {
        const $c = cheerio.load(html);
        const list: MangaChapterItem[] = [];
        const seenNum = new Set<string>();
        const targetSlugNorm = (() => {
          try {
            return decodeURIComponent(slug).toLowerCase();
          } catch {
            return slug.toLowerCase();
          }
        })();

        let maxPage = 1;
        $c(".pagination a[data-page], .pagination a[href*='t=']").each((_, el) => {
          const dp = Number($c(el).attr("data-page") || 0);
          if (dp > maxPage) maxPage = dp;
          const hm = ($c(el).attr("href") || "").match(/[?&]t=(\d+)/);
          if (hm && Number(hm[1]) > maxPage) maxPage = Number(hm[1]);
        });

        $c("li.wp-manga-chapter a").each((_, el) => {
          const href = ($c(el).attr("href") || "").trim();
          const linkText = $c(el).text().replace(/\s+/g, " ").trim();
          // Preserve nested volume/chapter paths such as `/manga/jujutsu-kaisen/%d8%a7%d9%84%d9%85%d8%ac%d9%84%d8%af-0/01/`
          const m = href.match(/\/manga\/([^/?#]+)\/(.+?)\/?(?:[?#]|$)/);
          if (!m) return;
          const matchedSlug = m[1];
          const chSlug = m[2].replace(/\/+$/, "");
          if (!chSlug || chSlug.includes("ajax")) return;
          let matchedNorm = matchedSlug.toLowerCase();
          try {
            matchedNorm = decodeURIComponent(matchedSlug).toLowerCase();
          } catch {}
          if (matchedNorm !== targetSlugNorm) return;
          const lastSegment = chSlug.split("/").pop() || chSlug;
          const numStr = extractMangaChapterNumberToken(linkText, lastSegment);
          if (!numStr) return;
          const chNum = parseFloat(numStr);
          if (!Number.isFinite(chNum) || seenNum.has(numStr)) return;
          seenNum.add(numStr);
          const cleanTitle = linkText.replace(/^\d+(?:\.\d+)?\s*[-–—:]\s*/, "").trim();
          list.push({
            id: `3asq::${slug}::${chSlug}`,
            num: numStr,
            chapterNumber: chNum,
            volume: null,
            title: cleanTitle || `الفصل ${numStr}`,
            language: "ar",
            languageLabel: "عربي",
            pagesCount: 0,
            publishAt: new Date().toISOString(),
          });
        });
        return { items: list, maxPage };
      };

      const fetch3asqSeriesChapters = async (seriesUrl: string, slug: string): Promise<MangaChapterItem[]> => {
        const primary3asq = get3asqOrigins()[0] || "https://3asq.online";
        const cleanUrl = seriesUrl.replace(/\/+$/, "").replace(/^https?:\/\/3asq\.org/i, primary3asq);
        try {
          const remaining = providerDeadlineAt - Date.now();
          if (remaining < 1000) return [];
          const ajaxRes = await fetch(`${cleanUrl}/ajax/chapters/`, {
            method: "POST",
            headers: {
              ...browserHeaders,
              Referer: `${cleanUrl}/`,
            },
            signal: AbortSignal.timeout(Math.min(5500, remaining)),
          });
          if (ajaxRes.ok) {
            const ajaxHtml = await ajaxRes.text();
            const first = parse3asqChaptersHtml(ajaxHtml, slug);
            if (first.items.length > 0) {
              const allItems = [...first.items];
              const maxT = Math.min(first.maxPage, 50);
              for (let startT = 2; startT <= maxT; startT += 6) {
                const rem = providerDeadlineAt - Date.now();
                if (rem < 900) break;
                const pageNums: number[] = [];
                for (let t = startT; t < startT + 6 && t <= maxT; t++) {
                  pageNums.push(t);
                }
                const pageResults = await Promise.all(
                  pageNums.map(async (t) => {
                    try {
                      const r = await fetch(`${cleanUrl}/ajax/chapters/?t=${t}`, {
                        method: "POST",
                        headers: {
                          ...browserHeaders,
                          Referer: `${cleanUrl}/`,
                        },
                        signal: AbortSignal.timeout(Math.min(5000, rem)),
                      });
                      if (!r.ok) return [];
                      const h = await r.text();
                      return parse3asqChaptersHtml(h, slug).items;
                    } catch {
                      return [];
                    }
                  }),
                );
                let anyAdded = false;
                for (const list of pageResults) {
                  if (list.length > 0) {
                    allItems.push(...list);
                    anyAdded = true;
                  }
                }
                if (!anyAdded) break;
              }
              return allItems;
            }
          }
        } catch {}

        try {
          const pageRes = await fetch(`${cleanUrl}/`, {
            headers: browserHeaders,
            signal: AbortSignal.timeout(5000),
          });
          if (pageRes.ok) {
            const pageHtml = await pageRes.text();
            const parsed = parse3asqChaptersHtml(pageHtml, slug);
            if (parsed.items.length > 0) return parsed.items;
          }
        } catch {}
        return [];
      };

      const search3asq = async (
        qTitle: string,
      ): Promise<{ href: string; slug: string; score: number; latestNum: number; seasonNum: number | null; isColored: boolean }[]> => {
        try {
          let html = "";
          for (const base of get3asqOrigins()) {
            try {
              const searchRes = await fetch(
                `${base}/?s=${encodeURIComponent(qTitle)}&post_type=wp-manga`,
                {
                  headers: browserHeaders,
                  signal: AbortSignal.timeout(5500),
                },
              );
              if (searchRes.ok) {
                html = await searchRes.text();
                if (html && /post-title|wp-manga/i.test(html)) break;
              }
            } catch {}
          }
          if (!html) return [];
          const $ = cheerio.load(html);
          const candidates: { href: string; slug: string; score: number; latestNum: number; hasDupSuffix: boolean; seasonNum: number | null; isColored: boolean }[] = [];

          $(".c-tabs-item__content .post-title a, .tab-content-wrap .post-title a, .post-title h3 a, .post-title h4 a, .page-item-detail .post-title a").each((_, el) => {
            const href = ($(el).attr("href") || "").trim();
            const titleText = $(el).text().replace(/\s+/g, " ").trim();
            const m = href.match(/\/(?:manga|series)\/([^/?#]+)\/?/);
            if (!m || !href.includes("3asq") && !href.startsWith("/")) return;
            const slug = m[1];
            const seasonNum = detectSplitSeasonNumber(titleText);
            let score = scoreTitleMatch(titleText, ["french", "english", "episode a", "crossover", "sbs", "vivre card"]);
            if (seasonNum !== null && score < 110) {
              score = 112;
            }
            if (score < 58) return;

            const card = $(el).closest(".c-tabs-item__content, .row, .tab-summary");
            let latestNum = 0;
            card.find(`a[href*="/manga/${slug}/"]`).each((__, chEl) => {
              const chHref = $(chEl).attr("href") || "";
              const lm = chHref.match(new RegExp(`/manga/${slug.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/(\\d+(?:\\.\\d+)?)`));
              if (lm) latestNum = Math.max(latestNum, parseFloat(lm[1]) || 0);
            });
            const hasDupSuffix = /-\d+$/.test(slug);
            const isColored = /colored/i.test(titleText) || /colored/i.test(slug);
            candidates.push({ href, slug, score, latestNum, hasDupSuffix, seasonNum, isColored });
          });

          candidates.sort((a, b) => {
            if (Math.abs(b.score - a.score) > 12) return b.score - a.score;
            if (a.hasDupSuffix !== b.hasDupSuffix) return a.hasDupSuffix ? 1 : -1;
            if (a.isColored !== b.isColored) return a.isColored ? 1 : -1;
            if (b.latestNum !== a.latestNum) return b.latestNum - a.latestNum;
            return b.score - a.score;
          });
          return candidates;
        } catch {
          return [];
        }
      };

      const merge3asqHits = async (
        hits: { href: string; slug: string; score: number; latestNum: number; seasonNum: number | null; isColored: boolean }[],
      ): Promise<{ score: number; items: MangaChapterItem[] }> => {
        if (hits.length === 0) return { score: 0, items: [] };

        // Check for split-season series (e.g. Tower Of God s1, s2, s3)
        const seasonMap = new Map<number, typeof hits[0]>();
        for (const h of hits) {
          if (h.seasonNum !== null && !seasonMap.has(h.seasonNum)) {
            seasonMap.set(h.seasonNum, h);
          }
        }
        if (seasonMap.size >= 2) {
          const orderedSeasons = Array.from(seasonMap.entries()).sort((a, b) => a[0] - b[0]);
          const fetchedSegs = await Promise.all(
            orderedSeasons.map(async ([sNum, entry]) => ({
              seasonNum: sNum,
              score: entry.score,
              items: await fetch3asqSeriesChapters(entry.href, entry.slug),
            })),
          );
          const nonEmpty = fetchedSegs.filter((s) => s.items.length > 0);
          if (nonEmpty.length >= 2) {
            return {
              score: Math.max(...nonEmpty.map((s) => s.score)),
              items: mergeSplitSeasons(nonEmpty),
            };
          }
        }

        const primary = hits[0];
        const chapters = await fetch3asqSeriesChapters(primary.href, primary.slug);
        if (chapters.length === 0) {
          for (const alt of hits.slice(1, 3)) {
            const altCh = await fetch3asqSeriesChapters(alt.href, alt.slug);
            if (altCh.length > 0) return { score: alt.score, items: altCh };
          }
          return { score: 0, items: [] };
        }

        // Pull missing chapters from same-series duplicates or Arabic Digital Colored editions (e.g., Jujutsu Kaisen + -2, Naruto + Digital Colored, One Piece + Colored)
        const secondaryHits = hits
          .slice(1, 5)
          .filter(
            (h) =>
              h.slug !== primary.slug &&
              (h.score >= Math.max(85, primary.score - 18) || (h.isColored && h.score >= 75)),
          );
        if (secondaryHits.length > 0 && Date.now() < providerDeadlineAt - 1800) {
          const extras = await Promise.all(
            secondaryHits.map((h) => fetch3asqSeriesChapters(h.href, h.slug).catch(() => [])),
          );
          const have = new Set(chapters.map((c) => c.num));
          for (const list of extras) {
            for (const c of list) {
              if (!have.has(c.num)) {
                have.add(c.num);
                chapters.push(c);
              }
            }
          }
        }
        return { score: primary.score, items: chapters };
      };

      const candidateSlugs = Array.from(
        new Set(
          cleanTitles
            .slice(0, 5)
            .map((t) =>
              t
                .toLowerCase()
                .replace(/['’"`.,:;!?]+/g, "")
                .replace(/[^a-z0-9]+/g, "-")
                .replace(/^-+|-+$/g, ""),
            )
            .filter((s) => s.length >= 4),
        ),
      ).slice(0, 3);

      const firstHits = await search3asq(cleanTitles[0]);
      // If search page 1 is polluted or missed Romaji slug, probe canonical slugs from English + Romaji titles
      const hasMainUncoloredExact = firstHits.some(
        (h) => !h.isColored && h.score >= 105 && !/-\d+$/.test(h.slug),
      );
      for (const directSlug of candidateSlugs) {
        if (!hasMainUncoloredExact && !firstHits.some((h) => h.slug === directSlug) && Date.now() < providerDeadlineAt - 1200) {
          const directCh = await fetch3asqSeriesChapters(`https://3asq.online/manga/${directSlug}`, directSlug).catch(() => []);
          if (directCh.length > 0) {
            if (firstHits.length > 0) {
              const mergedFirst = await merge3asqHits(firstHits);
              const have = new Set(directCh.map((c) => c.num));
              for (const c of mergedFirst.items) {
                if (!have.has(c.num)) {
                  have.add(c.num);
                  directCh.push(c);
                }
              }
            }
            return { score: 118, items: directCh };
          }
        }
      }

      if (firstHits.length > 0) {
        const res = await merge3asqHits(firstHits);
        if (res.items.length > 0) return res;
      }

      if (cleanTitles.length > 1 && Date.now() < providerDeadlineAt - 1500) {
        const extraSearchHits = await Promise.all(cleanTitles.slice(1, 5).map(search3asq));
        const flatExtra = extraSearchHits.flat().sort((a, b) => {
          if (Math.abs(b.score - a.score) > 12) return b.score - a.score;
          if (a.isColored !== b.isColored) return a.isColored ? 1 : -1;
          return b.latestNum - a.latestNum;
        });
        if (flatExtra.length > 0) {
          const res = await merge3asqHits(flatExtra);
          if (res.items.length > 0) return res;
        }
      }

      return { score: 0, items: [] };
    };

    const tryOnma = async (): Promise<{ score: number; items: MangaChapterItem[] }> => {
      const fetchOnmaChapters = async (slug: string): Promise<MangaChapterItem[]> => {
        const remaining = providerDeadlineAt - Date.now();
        if (remaining < 1000) return [];
        const res = await fetch(`https://onma.me/manga/${encodeURIComponent(slug)}`, {
          headers: { ...browserHeaders, Referer: "https://onma.me/" },
          signal: AbortSignal.timeout(Math.min(7000, remaining)),
        });
        if (!res.ok) return [];
        const html = await res.text();
        const $ = cheerio.load(html);
        const list: MangaChapterItem[] = [];
        const seen = new Set<string>();

        $("ul.chapters li h5 a, ul.chapters li a[href*='/manga/']").each((_, el) => {
          const href = ($(el).attr("href") || "").trim();
          const txt = $(el).text().replace(/\s+/g, " ").trim();
          if (!href.includes("/manga/") || /shrinkme/i.test(href)) return;
          const m = href.match(/\/manga\/([^/?#]+)\/([^/?#]+)\/?$/);
          if (!m) return;
          const chSlug = m[2];
          const numStr = extractMangaChapterNumberToken(txt, chSlug);
          if (!numStr) return;
          const chNum = parseFloat(numStr);
          if (!Number.isFinite(chNum) || seen.has(numStr)) return;
          seen.add(numStr);
          const cleanTitle = txt.replace(/^\d+(?:\.\d+)?\s*[:–—-]\s*/, "").trim();
          list.push({
            id: `onma::${m[1]}::${chSlug}`,
            num: numStr,
            chapterNumber: chNum,
            volume: null,
            title: cleanTitle || `الفصل ${numStr}`,
            language: "ar",
            languageLabel: "عربي",
            pagesCount: 0,
            publishAt: new Date().toISOString(),
          });
        });
        return list;
      };

      const searchOnma = async (
        qTitle: string,
      ): Promise<{ slug: string; title: string; score: number; seasonNum: number | null }[]> => {
        try {
          const remaining = providerDeadlineAt - Date.now();
          if (remaining < 1200) return [];
          const res = await fetch(
            `https://onma.me/search?query=${encodeURIComponent(qTitle)}`,
            {
              headers: { ...browserHeaders, Accept: "application/json", Referer: "https://onma.me/" },
              signal: AbortSignal.timeout(Math.min(5500, remaining)),
            },
          );
          if (!res.ok) return [];
          const json = await res.json().catch(() => null);
          const suggs: any[] = Array.isArray(json?.suggestions) ? json.suggestions : [];
          const out: { slug: string; title: string; score: number; seasonNum: number | null }[] = [];
          for (const s of suggs) {
            const val = String(s?.value || "").trim();
            const slug = String(s?.data || "").trim();
            if (!val || !slug) continue;
            const seasonNum = detectSplitSeasonNumber(val);
            let score = scoreTitleMatch(val, ["sbs", "vivre card", "aces story", "episode a", "crossover", "toriko", "french", "english"]);
            if (seasonNum !== null && score < 110) score = 112;
            if (score >= 58) out.push({ slug, title: val, score, seasonNum });
          }
          out.sort((a, b) => b.score - a.score);
          return out;
        } catch {
          return [];
        }
      };

      for (const qt of cleanTitles.slice(0, 4)) {
        if (Date.now() > providerDeadlineAt - 1400) break;
        const hits = await searchOnma(qt);
        if (hits.length === 0) continue;

        const seasonMap = new Map<number, typeof hits[0]>();
        for (const h of hits) {
          if (h.seasonNum !== null && !seasonMap.has(h.seasonNum)) {
            seasonMap.set(h.seasonNum, h);
          }
        }
        // Include base season 1 when split seasons (2, 3...) exist alongside unnumbered season 1
        if (seasonMap.size >= 1 && !seasonMap.has(1)) {
          const baseExact = hits.find(
            (h) => h.seasonNum === null && normTargets.includes(stripTitleWrappers(h.title)),
          );
          if (baseExact) seasonMap.set(1, baseExact);
        }

        if (seasonMap.size >= 2) {
          const ordered = Array.from(seasonMap.entries()).sort((a, b) => a[0] - b[0]);
          const fetchedSegs = await Promise.all(
            ordered.map(async ([sNum, entry]) => ({
              seasonNum: sNum,
              score: entry.score,
              items: await fetchOnmaChapters(entry.slug),
            })),
          );
          const nonEmpty = fetchedSegs.filter((s) => s.items.length > 0);
          if (nonEmpty.length >= 2) {
            return {
              score: Math.max(...nonEmpty.map((s) => s.score)),
              items: mergeSplitSeasons(nonEmpty),
            };
          }
        }

        for (const hit of hits.slice(0, 3)) {
          const ch = await fetchOnmaChapters(hit.slug);
          if (ch.length > 0) return { score: hit.score, items: ch };
        }
      }
      return { score: 0, items: [] };
    };

    const emptyRes = { score: 0, items: [] as MangaChapterItem[] };
    const providerPriorityRank = (items: MangaChapterItem[]): number => {
      const sampleId = items[0]?.id || "";
      if (sampleId.startsWith("mangatime::")) return 1;
      if (sampleId.startsWith("olympus::")) return 2;
      if (sampleId.startsWith("azora::")) return 3;
      if (sampleId.startsWith("3asq::")) return 4;
      if (sampleId.startsWith("onma::")) return 5;
      if (sampleId.startsWith("mangatuk::")) return 6;
      return 7;
    };
    const mergeProviderGroups = (groups: { score: number; items: MangaChapterItem[] }[]) => {
      const sorted = [...groups].sort((a, b) => {
        if (Math.abs(b.score - a.score) > 10) return b.score - a.score;
        const pa = providerPriorityRank(a.items);
        const pb = providerPriorityRank(b.items);
        if (pa !== pb && a.items.length > 0 && b.items.length > 0) {
          // Prefer MangaTime/higher-priority source when chapter count is comparable or non-trivial
          if (Math.min(pa, pb) === 1 && Math.max(a.items.length, b.items.length) >= 5) {
            return pa - pb;
          }
          if (Math.abs(b.items.length - a.items.length) <= 25) return pa - pb;
        }
        return b.items.length - a.items.length;
      });
      const merged = new Map<string, MangaChapterItem>();
      for (const group of sorted) {
        for (const ch of group.items) {
          const k = Number.isFinite(ch.chapterNumber)
            ? (Number.isInteger(ch.chapterNumber) ? String(ch.chapterNumber) : String(parseFloat(ch.num) || ch.chapterNumber))
            : ch.num;
          if (!merged.has(k)) merged.set(k, ch);
        }
      }
      return Array.from(merged.values()).sort((a, b) => b.chapterNumber - a.chapterNumber);
    };

    const tryMangaTime = (): Promise<{ score: number; items: MangaChapterItem[] }> =>
      searchMangaTimeChapters(cleanTitles, scoreTitleMatch);
    const tryMangaTuk = (): Promise<{ score: number; items: MangaChapterItem[] }> =>
      searchMangaTukChapters(cleanTitles, scoreTitleMatch);

    const tryDynamicWp = async (): Promise<{ score: number; items: MangaChapterItem[] }> => {
      const groups = await searchDynamicWpAndGlobalMangaChapters(cleanTitles, {
        includeApkPreferred: false,
        includeEnglishGlobal: false,
        deadlineMs: 8500,
      }).catch(() => []);
      if (!groups.length) return emptyRes;
      const converted = groups.map((g) => ({
        score: g.score,
        items: g.items.map((item) => ({
          id: item.id,
          num: item.num,
          chapterNumber: item.chapterNumber,
          volume: item.volume || null,
          title: item.title,
          language: item.language,
          languageLabel: item.languageLabel,
          pagesCount: item.pagesCount || 0,
          publishAt: item.publishAt,
        })),
      }));
      return { score: groups[0].score, items: mergeProviderGroups(converted) };
    };

    const providerPromises = [
      tryMangaTime().catch(() => emptyRes),
      tryOlympus().catch(() => emptyRes),
      tryAzora().catch(() => emptyRes),
      try3asq().catch(() => emptyRes),
      tryOnma().catch(() => emptyRes),
      tryMangaTuk().catch(() => emptyRes),
      tryDynamicWp().catch(() => emptyRes),
    ];

    const settledResults: { score: number; items: MangaChapterItem[] }[] = new Array(providerPromises.length).fill(emptyRes);
    const earlyReadyPromise = new Promise<{ score: number; items: MangaChapterItem[] }[]>((resolve) => {
      let finishedCount = 0;
      let graceTimer: ReturnType<typeof setTimeout> | null = null;
      let resolved = false;
      const done = () => {
        if (resolved) return;
        resolved = true;
        if (graceTimer) clearTimeout(graceTimer);
        resolve(settledResults);
      };

      const hardCapTimer = setTimeout(done, 11500);
      providerPromises.forEach((p, idx) => {
        void p.then((res) => {
          settledResults[idx] = res || emptyRes;
          finishedCount += 1;
          if (finishedCount >= providerPromises.length) {
            clearTimeout(hardCapTimer);
            done();
            return;
          }
          if (!graceTimer && res && res.score >= 85 && res.items.length >= 25) {
            const intSet = new Set(
              res.items
                .map((it) => Number(it.chapterNumber))
                .filter((n) => Number.isFinite(n) && n >= 1)
                .map((n) => Math.floor(n)),
            );
            const maxInt = intSet.size > 0 ? Math.max(...Array.from(intSet)) : 0;
            const minInt = intSet.size > 0 ? Math.min(...Array.from(intSet)) : 0;
            const hasInternalGaps = minInt > 2 || (maxInt >= 10 && maxInt - intSet.size >= 5);
            graceTimer = setTimeout(() => {
              clearTimeout(hardCapTimer);
              done();
            }, hasInternalGaps ? 5800 : 3500);
          }
        });
      });
    });

    const initialGroups = await earlyReadyPromise;
    const finalItems = mergeProviderGroups(initialGroups);
    if (finalItems.length > 0) {
      await serverCache.set(cacheKey, finalItems, 30 * 60 * 1000);
    }

    // Background merge once remaining slow providers settle so subsequent opens get 100% merged chapters instantly
    void Promise.all(providerPromises).then((allGroups) => {
      const mergedAll = mergeProviderGroups(allGroups);
      if (mergedAll.length > finalItems.length) {
        void serverCache.set(cacheKey, mergedAll, 30 * 60 * 1000);
      }
    }).catch(() => {});

    return finalItems;
    });
  },

  async getChapterPages(chapterId: string, quality: "high" | "saver" = "high") {
    const cleanId = String(chapterId || "").trim();
    if (!cleanId) throw new Error("معرف الفصل مطلوب.");

    const cacheKey = `manga_pages_v3_${cleanId}_${quality}`;
    const cached = await serverCache.get<any>(cacheKey, false);
    if (cached && Array.isArray(cached.pages) && cached.pages.length > 0) {
      return cached;
    }

    return coalesceManga(cacheKey, async () => {

    if (cleanId.startsWith("mangatime::")) {
      const rawImgs = await fetchMangaTimeChapterPages(cleanId);
      const pages = rawImgs.map((directUrl, idx) => ({
        index: idx + 1,
        url: directUrl,
        fallbackUrl: buildImageProxyUrl(directUrl),
      }));
      const payload = { chapterId: cleanId, totalPages: pages.length, pages };
      await serverCache.set(cacheKey, payload, 20 * 60 * 1000);
      return payload;
    }

    if (cleanId.startsWith("mangatuk::")) {
      const rawImgs = await fetchMangaTukChapterPages(cleanId);
      const pages = rawImgs.map((directUrl, idx) => ({
        index: idx + 1,
        url: directUrl,
        fallbackUrl: buildImageProxyUrl(directUrl),
      }));
      const payload = { chapterId: cleanId, totalPages: pages.length, pages };
      await serverCache.set(cacheKey, payload, 20 * 60 * 1000);
      return payload;
    }

    if (cleanId.startsWith("azora::")) {
      const [, slug, chSlug] = cleanId.split("::");
      if (!slug || !chSlug) throw new Error("معرف الفصل غير صالح.");
      let res: Response | null = null;
      for (const azHost of getAzoraOrigins()) {
        try {
          const attempt = await fetch(`${azHost}/series/${slug}/${chSlug}`, {
            headers: {
              "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/125.0.0.0",
              Referer: `${azHost}/`,
            },
            signal: AbortSignal.timeout(9000),
          });
          if (attempt.ok) {
            recordSourceSuccess("azora", azHost);
            res = attempt;
            break;
          }
          if (attempt.status >= 500 || attempt.status === 403) recordSourceFailure("azora", azHost, attempt.status);
        } catch (err) {
          recordSourceFailure("azora", azHost, err);
        }
      }
      if (!res || !res.ok) throw new Error("تعذر فتح صفحات الفصل حالياً.");
      const html = await res.text();
      const $ = cheerio.load(html);
      const rawImgs: string[] = [];
      const addAzoraImg = (raw: string) => {
        const s = String(raw || "").replace(/\\u002F/gi, "/").replace(/\\\//g, "/").trim();
        if (
          s &&
          /^https?:\/\//i.test(s) &&
          !/\/upload\/(?:chapter|series)\/featured\//i.test(s) &&
          !/\/public\/upload\//i.test(s) &&
          !/cover\.png|logo|avatar|discord|offer\.jpg|banner|favicon/i.test(s) &&
          !rawImgs.includes(s)
        ) {
          rawImgs.push(s);
        }
      };

      $(".image-container img, figure.image-container img, .reading-content img").each((_, el) => {
        addAzoraImg($(el).attr("src") || $(el).attr("data-src") || $(el).attr("data-lazy-src") || "");
      });

      if (rawImgs.length === 0) {
        const wpMatches =
          html.match(/https?:\/\/[^"'\\\s<>]+\/WP-manga\/data\/[^"'\\\s<>]+\.(?:jpg|jpeg|png|webp|avif)(?:\?[^"'\\\s<>]*)?/gi) ||
          [];
        for (const m of wpMatches) {
          addAzoraImg(m);
        }
      }

      if (rawImgs.length === 0) {
        $('link[rel="preload"][as="image"]').each((_, el) => {
          const href = $(el).attr("href") || "";
          if (/storage\.azorafly\.com\/(?:upload\/series\/(?!featured\/)|WP-manga\/data\/)/i.test(href)) {
            addAzoraImg(href);
          }
        });
      }

      if (rawImgs.length === 0) {
        const seriesMatches =
          html.match(/https?:\/\/storage\.azorafly\.com\/upload\/series\/(?!featured\/)[^"'\\\s<>]+\.(?:jpg|jpeg|png|webp|avif)/gi) || [];
        for (const m of seriesMatches) {
          addAzoraImg(m);
        }
      }

      if (rawImgs.length === 0) throw new Error("تعذر العثور على صور هذا الفصل حالياً.");
      const pages = rawImgs.map((directUrl, idx) => ({
        index: idx + 1,
        url: buildImageProxyUrl(directUrl),
        fallbackUrl: directUrl,
      }));
      const payload = { chapterId: cleanId, totalPages: pages.length, pages };
      await serverCache.set(cacheKey, payload, 20 * 60 * 1000);
      return payload;
    }

    if (cleanId.startsWith("olympus::")) {
      const [, slug, chNum] = cleanId.split("::");
      if (!slug || !chNum) throw new Error("معرف الفصل غير صالح.");
      let res: Response | null = null;
      for (const hostOrigin of getOlympusOrigins()) {
        try {
          const attempt = await fetch(`${hostOrigin}/series/${slug}/${chNum}`, {
            headers: {
              "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/125.0.0.0",
              Referer: `${hostOrigin}/`,
            },
            signal: AbortSignal.timeout(8500),
          });
          if (attempt.ok) {
            res = attempt;
            break;
          }
        } catch {}
      }
      if (!res || !res.ok) throw new Error("تعذر فتح صفحات الفصل حالياً.");
      // Locked VIP chapters redirect back to `/series/<slug>` without `/<chNum>`
      if (res.url && !res.url.includes(`/${chNum}`)) {
        throw new Error("هذا الفصل مقفل أو غير متاح حالياً من المصدر.");
      }
      const html = await res.text();
      const $ = cheerio.load(html);
      const rawImgs: string[] = [];
      $(".image_list img, .reading-content img").each((_, el) => {
        const s = ($(el).attr("src") || $(el).attr("data-src") || $(el).attr("data-lazy-src") || "").trim();
        if (s && /^https?:\/\//i.test(s) && !/TeamX\.(png|jpg|webp)|\/images\/logo/i.test(s)) {
          if (!rawImgs.includes(s)) rawImgs.push(s);
        }
      });
      if (rawImgs.length === 0) throw new Error("تعذر العثور على صور هذا الفصل حالياً.");
      const pages = rawImgs.map((directUrl, idx) => ({
        index: idx + 1,
        url: buildImageProxyUrl(directUrl),
        fallbackUrl: directUrl,
      }));
      const payload = { chapterId: cleanId, totalPages: pages.length, pages };
      await serverCache.set(cacheKey, payload, 20 * 60 * 1000);
      return payload;
    }

    if (cleanId.startsWith("onma::")) {
      const [, slug, chSlug] = cleanId.split("::");
      if (!slug || !chSlug) throw new Error("معرف الفصل غير صالح.");
      const res = await fetch(`https://onma.me/manga/${encodeURIComponent(slug)}/${encodeURIComponent(chSlug)}`, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0",
          Referer: `https://onma.me/manga/${encodeURIComponent(slug)}`,
        },
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) throw new Error("تعذر فتح صفحات الفصل حالياً.");
      const html = await res.text();
      const $ = cheerio.load(html);
      const rawImgs: string[] = [];
      $("#all img, .viewer-cnt img, img.img-responsive").each((_, el) => {
        const s = (
          $(el).attr("data-src") ||
          $(el).attr("data-lazy-src") ||
          $(el).attr("src") ||
          ""
        ).trim();
        if (
          s &&
          /^https?:\/\//i.test(s) &&
          !/logo|avatar|discord|banner|favicon|spinner|loading|cover\./i.test(s) &&
          !rawImgs.includes(s)
        ) {
          rawImgs.push(s);
        }
      });
      if (rawImgs.length === 0) throw new Error("تعذر العثور على صور هذا الفصل حالياً.");
      const pages = rawImgs.map((directUrl, idx) => ({
        index: idx + 1,
        url: buildImageProxyUrl(directUrl),
        fallbackUrl: directUrl,
      }));
      const payload = { chapterId: cleanId, totalPages: pages.length, pages };
      await serverCache.set(cacheKey, payload, 20 * 60 * 1000);
      return payload;
    }

    if (cleanId.startsWith("3asq::")) {
      const [, slug, chSlug] = cleanId.split("::");
      if (!slug || !chSlug) throw new Error("معرف الفصل غير صالح.");
      const encodeSeg = (seg: string) => {
        try {
          return encodeURIComponent(decodeURIComponent(seg));
        } catch {
          return encodeURIComponent(seg);
        }
      };
      const chPath = chSlug.split("/").filter(Boolean).map(encodeSeg).join("/");
      const rawImgs: string[] = [];
      for (const baseHost of get3asqOrigins()) {
        if (rawImgs.length > 0) break;
        try {
          const res = await fetch(`${baseHost}/manga/${encodeSeg(slug)}/${chPath}/`, {
            headers: {
              "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0",
              Referer: `${baseHost}/`,
            },
            signal: AbortSignal.timeout(10000),
          });
          if (!res.ok) continue;
          const html = await res.text();
          const $ = cheerio.load(html);
          $(".reading-content img").each((_, el) => {
            const s = (
              $(el).attr("data-src") ||
              $(el).attr("data-lazy-src") ||
              $(el).attr("data-cfsrc") ||
              $(el).attr("src") ||
              ""
            ).trim();
            if (
              s &&
              /^https?:\/\//i.test(s) &&
              !/logo|avatar|discord|banner|favicon|spinner|loading/i.test(s) &&
              !rawImgs.includes(s)
            ) {
              rawImgs.push(s);
            }
          });
        } catch {}
      }
      if (rawImgs.length === 0) throw new Error("تعذر العثور على صور هذا الفصل حالياً.");
      const pages = rawImgs.map((directUrl, idx) => ({
        index: idx + 1,
        url: buildImageProxyUrl(directUrl),
        fallbackUrl: directUrl,
      }));
      const payload = { chapterId: cleanId, totalPages: pages.length, pages };
      await serverCache.set(cacheKey, payload, 20 * 60 * 1000);
      return payload;
    }

    if (cleanId.startsWith("weebcentral::")) {
      const [, chId] = cleanId.split("::");
      if (!chId) throw new Error("معرف الفصل غير صالح.");
      const res = await fetch(
        `https://weebcentral.com/chapters/${chId}/images?is_prev=False&current_page=1&reading_style=long_strip`,
        {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0",
            Referer: `https://weebcentral.com/chapters/${chId}`,
          },
          signal: AbortSignal.timeout(9000),
        },
      );
      if (!res.ok) throw new Error("تعذر فتح صفحات الفصل حالياً.");
      const $ = cheerio.load(await res.text());
      const rawImgs: string[] = [];
      $("img").each((_, el) => {
        const s = ($(el).attr("src") || $(el).attr("data-src") || "").trim();
        if (s && /^https?:\/\//i.test(s) && !/brand|logo|avatar|favicon/i.test(s) && !rawImgs.includes(s)) {
          rawImgs.push(s);
        }
      });
      if (rawImgs.length === 0) throw new Error("تعذر العثور على صور هذا الفصل حالياً.");
      const pages = rawImgs.map((directUrl, idx) => ({
        index: idx + 1,
        url: buildImageProxyUrl(directUrl),
        fallbackUrl: directUrl,
      }));
      const payload = { chapterId: cleanId, totalPages: pages.length, pages };
      await serverCache.set(cacheKey, payload, 20 * 60 * 1000);
      return payload;
    }

    if (cleanId.startsWith("mangapill::")) {
      const [, partA, partB] = cleanId.split("::");
      if (!partA || !partB) throw new Error("معرف الفصل غير صالح.");
      const res = await fetch(`https://mangapill.com/chapters/${partA}/${partB}`, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0",
          Referer: "https://mangapill.com/",
        },
        signal: AbortSignal.timeout(9000),
      });
      if (!res.ok) throw new Error("تعذر فتح صفحات الفصل حالياً.");
      const $ = cheerio.load(await res.text());
      const rawImgs: string[] = [];
      $("img").each((_, el) => {
        const s = ($(el).attr("data-src") || $(el).attr("src") || "").trim();
        if (
          s &&
          /^https?:\/\//i.test(s) &&
          /readdetectiveconan|mangapill|cdn/i.test(s) &&
          !/logo|avatar|favicon/i.test(s) &&
          !rawImgs.includes(s)
        ) {
          rawImgs.push(s);
        }
      });
      if (rawImgs.length === 0) throw new Error("تعذر العثور على صور هذا الفصل حالياً.");
      const pages = rawImgs.map((directUrl, idx) => ({
        index: idx + 1,
        url: buildImageProxyUrl(directUrl),
        fallbackUrl: directUrl,
      }));
      const payload = { chapterId: cleanId, totalPages: pages.length, pages };
      await serverCache.set(cacheKey, payload, 20 * 60 * 1000);
      return payload;
    }

    const dynamicPages = await resolveDynamicMangaChapterPages(cleanId).catch(() => null);
    if (dynamicPages && dynamicPages.images.length > 0) {
      const pages = dynamicPages.images.map((directUrl, idx) => ({
        index: idx + 1,
        url: buildImageProxyUrl(directUrl),
        fallbackUrl: directUrl,
      }));
      const payload = { chapterId: cleanId, totalPages: pages.length, pages };
      await serverCache.set(cacheKey, payload, 20 * 60 * 1000);
      return payload;
    }

    const json = await fetchJsonSafe(`${MANGADEX_API}/at-home/server/${cleanId}`, 8000);
    const baseUrl = String(json?.baseUrl || "").replace(/\/$/, "");
    const hash = json?.chapter?.hash;
    const files: string[] =
      quality === "saver" && Array.isArray(json?.chapter?.dataSaver) && json.chapter.dataSaver.length > 0
        ? json.chapter.dataSaver
        : Array.isArray(json?.chapter?.data)
          ? json.chapter.data
          : [];

    if (!baseUrl || !hash || files.length === 0) {
      throw new Error("تعذر جلب صفحات هذا الفصل حالياً.");
    }

    const folder =
      quality === "saver" && Array.isArray(json?.chapter?.dataSaver) && json.chapter.dataSaver.length > 0
        ? "data-saver"
        : "data";

    const pages = files.map((file, idx) => {
      const directUrl = `${baseUrl}/${folder}/${hash}/${file}`;
      return {
        index: idx + 1,
        url: buildImageProxyUrl(directUrl),
        fallbackUrl: directUrl,
      };
    });

    const payload = {
      chapterId: cleanId,
      totalPages: pages.length,
      pages,
    };

    await serverCache.set(cacheKey, payload, 12 * 60 * 1000);
    return payload;
    });
  },

  async getRecentChapters(
    origin: MangaOriginFilter = "ALL",
    page = 1,
    bypassCache = false,
  ): Promise<{ items: MangaRecentChapterItem[]; hasNextPage: boolean; currentPage: number }> {
    const safeOrigin = (String(origin || "ALL").toUpperCase() as MangaOriginFilter) || "ALL";
    const safePage = Math.max(1, Math.floor(Number(page) || 1));
    const cacheKey = `manga_recent_chapters_v1_${safeOrigin}_p${safePage}`;

    if (!bypassCache) {
      const cached = await serverCache.get<{ items: MangaRecentChapterItem[]; hasNextPage: boolean; currentPage: number }>(
        cacheKey,
        false,
      );
      if (cached && Array.isArray(cached.items) && cached.items.length > 0) {
        return cached;
      }
    }

    return coalesceManga(`${cacheKey}${bypassCache ? ":force" : ""}`, async () => {
      const headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36",
        Accept: "application/json, text/html;q=0.9,*/*;q=0.8",
        "Accept-Language": "ar-EG,ar;q=0.9,en-US;q=0.8,en;q=0.7",
      };

      const fetchAzoraRecent = async (): Promise<MangaRecentChapterItem[]> => {
        if (safeOrigin === "JP") {
          // Azora carries mainly KR/CN, still fetch only when safeOrigin !== 'JP' or check seriesType strictly
        }
        const hosts = getAzoraOrigins().filter((h) => !isOriginCircuitOpen(h));
        for (const host of hosts.length > 0 ? hosts : getAzoraOrigins()) {
          try {
            const json = await fetchJsonSafe(`${host}/api/query?perPage=24&page=${safePage}`, 5200);
            const posts: any[] = Array.isArray(json?.posts) ? json.posts : [];
            if (posts.length === 0) continue;
            recordSourceSuccess("azora", host);
            const out: MangaRecentChapterItem[] = [];
            for (const p of posts) {
              if (!p?.slug || !p?.postTitle || p?.isNovel) continue;
              const sType = String(p?.seriesType || "").toUpperCase();
              if (sType === "NOVEL") continue;
              const oCode: "JP" | "KR" | "CN" =
                sType === "MANHWA" ? "KR" : sType === "MANHUA" ? "CN" : sType === "MANGA" ? "JP" : "KR";
              if (safeOrigin !== "ALL" && oCode !== safeOrigin) continue;

              const chaptersArr: any[] = Array.isArray(p.chapters) ? p.chapters : [];
              if (chaptersArr.length === 0) continue;
              const readableCh =
                chaptersArr.find((c) => c && c.isLocked !== true && c.isAccessible !== false) || null;
              if (!readableCh) continue;

              const chNum = Number(readableCh.number);
              const chNumStr = Number.isFinite(chNum)
                ? Number.isInteger(chNum)
                  ? String(chNum)
                  : String(chNum)
                : String(readableCh.slug || "").replace(/[^\d.]/g, "") || "1";
              const chSlug = String(readableCh.slug || `chapter-${chNumStr}`).trim();
              const meta = getOriginMeta(oCode, "MANGA");
              const titleClean = cleanAnimeTitle(String(p.postTitle)) || String(p.postTitle).trim();
              const coverRaw = String(p.featuredImage || "").trim();

              out.push({
                id: `azora:${p.slug}:${chNumStr}`,
                mangaId: `azora-series::${p.slug}`,
                mangadexId: null,
                title: titleClean,
                posterUrl: coverRaw ? buildImageProxyUrl(coverRaw) : "",
                chapterId: `azora::${p.slug}::${chSlug}`,
                chapterNum: chNumStr,
                chapterNumber: Number.isFinite(chNum) ? chNum : parseFloat(chNumStr) || 0,
                chapterTitle: String(readableCh.title || "").trim() || `الفصل ${chNumStr}`,
                language: "ar",
                languageLabel: "عربي",
                countryOfOrigin: oCode,
                mediaFormat: meta.mediaFormat,
                originLabel: meta.originLabel,
                defaultReadingMode: meta.defaultReadingMode,
                publishAt: String(readableCh.createdAt || new Date().toISOString()),
                source: "azora",
              });
            }
            if (out.length > 0) return out;
          } catch (err) {
            recordSourceFailure("azora", host, err);
          }
        }
        return [];
      };

      const fetchOlympusRecent = async (): Promise<MangaRecentChapterItem[]> => {
        if (safeOrigin === "JP") return [];
        const hosts = getOlympusOrigins().filter((h) => !isOriginCircuitOpen(h));
        for (const host of hosts.length > 0 ? hosts : getOlympusOrigins()) {
          try {
            const url = safePage > 1 ? `${host}/?page=${safePage}` : `${host}/`;
            const res = await fetch(url, {
              headers: { ...headers, Referer: `${host}/` },
              signal: AbortSignal.timeout(5500),
            });
            if (!res.ok) continue;
            const html = await res.text();
            const $ = cheerio.load(html);
            const boxes = $(".last-chapter .box");
            if (boxes.length === 0) continue;
            recordSourceSuccess("olympus", host);

            const out: MangaRecentChapterItem[] = [];
            const seenSlugs = new Set<string>();
            boxes.each((_, boxEl) => {
              const boxText = $(boxEl).text();
              if (/رواية/.test(boxText)) return;

              const seriesAnchor = $(boxEl).find("a[href*='/series/']").first();
              const seriesHref = seriesAnchor.attr("href") || "";
              const seriesMatch = seriesHref.match(/\/series\/([^/?#]+)\/?$/);
              if (!seriesMatch) return;
              const slug = seriesMatch[1];
              if (!slug || seenSlugs.has(slug)) return;

              const chAnchor = $(boxEl).find("a[href*='/series/']").filter((__, a) => /\/series\/[^/]+\/\d+/.test($(a).attr("href") || "")).first();
              const chHref = chAnchor.attr("href") || "";
              const chMatch = chHref.match(/\/series\/[^/]+\/(\d+(?:\.\d+)?)\/?$/);
              if (!chMatch) return;
              const chNumStr = chMatch[1];
              const chNum = parseFloat(chNumStr);
              if (!Number.isFinite(chNum)) return;

              const titleRaw =
                $(boxEl).find(".info h3, h3, h4").first().text().replace(/\s+/g, " ").trim() ||
                $(boxEl).find("img").first().attr("alt")?.trim() ||
                slug.replace(/-/g, " ");
              const titleClean = cleanAnimeTitle(titleRaw) || titleRaw;
              const rawImg =
                $(boxEl).find("img").first().attr("src") ||
                $(boxEl).find("img").first().attr("data-src") ||
                "";

              const oCode: "KR" | "CN" = "KR";
              if (safeOrigin !== "ALL" && oCode !== safeOrigin) return;
              const meta = getOriginMeta(oCode, "MANGA");
              seenSlugs.add(slug);

              out.push({
                id: `olympus:${slug}:${chNumStr}`,
                mangaId: `olympus-series::${slug}`,
                mangadexId: null,
                title: titleClean,
                posterUrl: rawImg ? buildImageProxyUrl(rawImg) : "",
                chapterId: `olympus::${slug}::${chNumStr}`,
                chapterNum: chNumStr,
                chapterNumber: chNum,
                chapterTitle: `الفصل ${chNumStr}`,
                language: "ar",
                languageLabel: "عربي",
                countryOfOrigin: oCode,
                mediaFormat: meta.mediaFormat,
                originLabel: meta.originLabel,
                defaultReadingMode: meta.defaultReadingMode,
                publishAt: new Date(Date.now() - out.length * 60_000).toISOString(),
                source: "olympus",
              });
            });
            if (out.length > 0) return out;
          } catch (err) {
            recordSourceFailure("olympus", host, err);
          }
        }
        return [];
      };

      const fetchMangaDexRecent = async (lang: "ar" | "en"): Promise<MangaRecentChapterItem[]> => {
        try {
          const offset = (safePage - 1) * 24;
          const chUrl = `${MANGADEX_API}/chapter?limit=28&offset=${offset}&translatedLanguage[]=${lang}&order[readableAt]=desc&includes[]=manga&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica`;
          const chJson = await fetchJsonSafe(chUrl, 5200);
          const chRows: any[] = Array.isArray(chJson?.data) ? chJson.data : [];
          const readable = chRows.filter((ch) => Number(ch?.attributes?.pages || 0) > 0 && !ch?.attributes?.externalUrl);
          if (readable.length === 0) return [];

          const mdMangaIds = Array.from(
            new Set(
              readable
                .map((ch) => (ch?.relationships || []).find((r: any) => r?.type === "manga")?.id)
                .filter((id): id is string => Boolean(id)),
            ),
          ).slice(0, 28);
          if (mdMangaIds.length === 0) return [];

          const idsQs = mdMangaIds.map((id) => `ids[]=${encodeURIComponent(id)}`).join("&");
          const mangaJson = await fetchJsonSafe(
            `${MANGADEX_API}/manga?${idsQs}&limit=32&includes[]=cover_art&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica`,
            5200,
          ).catch(() => null);
          const mangaMap = new Map<string, any>();
          for (const m of Array.isArray(mangaJson?.data) ? mangaJson.data : []) {
            if (m?.id) mangaMap.set(String(m.id), m);
          }

          const out: MangaRecentChapterItem[] = [];
          for (const ch of readable) {
            const attr = ch?.attributes || {};
            const mRel = (ch?.relationships || []).find((r: any) => r?.type === "manga");
            const mdManga = mRel?.id ? mangaMap.get(String(mRel.id)) : null;
            if (!mdManga) continue;

            const mAttr = mdManga.attributes || {};
            const origLang = String(mAttr.originalLanguage || "ja").toLowerCase();
            const oCode: "JP" | "KR" | "CN" =
              origLang === "ko" ? "KR" : origLang === "zh" || origLang === "zh-hk" ? "CN" : "JP";
            if (safeOrigin !== "ALL" && oCode !== safeOrigin) continue;

            const chStr = String(attr.chapter || "").trim() || "0";
            const chNum = parseFloat(chStr);
            if (!Number.isFinite(chNum)) continue;

            const titleObj = mAttr.title || {};
            const altArr: any[] = Array.isArray(mAttr.altTitles) ? mAttr.altTitles : [];
            const rawTitle =
              titleObj.en ||
              altArr.find((a) => a?.en)?.en ||
              titleObj["ja-ro"] ||
              titleObj["ko-ro"] ||
              Object.values(titleObj)[0] ||
              "Manga";
            const cleanTitle = cleanAnimeTitle(String(rawTitle)) || String(rawTitle).trim();
            const coverRel = (mdManga.relationships || []).find((r: any) => r?.type === "cover_art");
            const fileName = coverRel?.attributes?.fileName;
            const posterUrl = fileName
              ? buildImageProxyUrl(`https://uploads.mangadex.org/covers/${mdManga.id}/${fileName}.512.jpg`)
              : "";
            const alId = Number(mAttr?.links?.al || 0);
            const meta = getOriginMeta(oCode, "MANGA");

            out.push({
              id: `md:${mdManga.id}:${chStr}`,
              mangaId: alId > 0 ? String(alId) : String(mdManga.id),
              mangadexId: String(mdManga.id),
              title: cleanTitle,
              posterUrl,
              chapterId: String(ch.id),
              chapterNum: chStr,
              chapterNumber: chNum,
              chapterTitle: String(attr.title || "").trim() || `الفصل ${chStr}`,
              language: lang,
              languageLabel: lang === "ar" ? "عربي" : "إنجليزي",
              countryOfOrigin: oCode,
              mediaFormat: meta.mediaFormat,
              originLabel: meta.originLabel,
              defaultReadingMode: meta.defaultReadingMode,
              publishAt: String(attr.readableAt || attr.publishAt || new Date().toISOString()),
              source: "mangadex",
            });
          }
          return out;
        } catch {
          return [];
        }
      };

      const [azoraList, olympusList, mdArList] = await Promise.all([
        fetchAzoraRecent().catch(() => []),
        fetchOlympusRecent().catch(() => []),
        fetchMangaDexRecent("ar").catch(() => []),
      ]);

      let mdEnList: MangaRecentChapterItem[] = [];
      if (azoraList.length + olympusList.length + mdArList.length < 10) {
        mdEnList = await fetchMangaDexRecent("en").catch(() => []);
      }

      const byKey = new Map<string, MangaRecentChapterItem>();
      const pushMerged = (list: MangaRecentChapterItem[]) => {
        for (const item of list) {
          if (!item?.title || !item?.chapterId) continue;
          const k = String(item.mangadexId || item.mangaId || stripTitleWrappers(item.title) || normalizeTitleKey(item.title));
          const prev = byKey.get(k);
          if (!prev) {
            byKey.set(k, item);
          } else if (prev.language !== "ar" && item.language === "ar") {
            byKey.set(k, item);
          } else if (prev.language === item.language) {
            const prevTime = new Date(prev.publishAt).getTime() || 0;
            const curTime = new Date(item.publishAt).getTime() || 0;
            if (curTime > prevTime || (curTime === prevTime && item.chapterNumber > prev.chapterNumber)) {
              byKey.set(k, item);
            } else if (!prev.posterUrl && item.posterUrl) {
              byKey.set(k, { ...prev, posterUrl: item.posterUrl });
            }
          }
        }
      };

      pushMerged(azoraList);
      pushMerged(olympusList);
      pushMerged(mdArList);
      pushMerged(mdEnList);

      const merged = Array.from(byKey.values())
        .sort((a, b) => new Date(b.publishAt).getTime() - new Date(a.publishAt).getTime())
        .slice(0, 30);

      const result = {
        items: merged,
        hasNextPage: merged.length >= 12,
        currentPage: safePage,
      };
      if (merged.length > 0) {
        await serverCache.set(cacheKey, result, 3 * 60 * 1000);
      }
      return result;
    });
  },
};
