import { serverCache } from "./cacheService";
import { cleanAnimeTitle, isGarbageAnimeBadgeTitle, isNonAnimeMediaMatch, isNonAnimeRecentTitle, normalizeConfusableLatin } from "../utils/animeTitleCleaner";
import { splitAniListGenresAndTags } from "../utils/genreTaxonomy";

const ANILIST_ENDPOINT = "https://graphql.anilist.co";
const inFlightAniList = new Map<string, Promise<any>>();
let anilistCooldownUntil = 0;
let activeAniListRequests = 0;
const MAX_CONCURRENT_ANILIST = 3;
const aniListWaitQueue: Array<() => void> = [];

export function isAniListOnCooldown(): boolean {
  return Date.now() < anilistCooldownUntil;
}

async function acquireAniListSlot(): Promise<void> {
  if (activeAniListRequests < MAX_CONCURRENT_ANILIST) {
    activeAniListRequests++;
    return;
  }
  await new Promise<void>((resolve) => {
    aniListWaitQueue.push(() => {
      activeAniListRequests++;
      resolve();
    });
  });
}

function releaseAniListSlot(): void {
  activeAniListRequests = Math.max(0, activeAniListRequests - 1);
  const next = aniListWaitQueue.shift();
  if (next) next();
}

async function queryAniList(query: string, variables: Record<string, any> = {}, ttlMs = 60 * 60 * 1000): Promise<any> {
  const cacheKey = `anilist_gql_v4_${Buffer.from(JSON.stringify({ q: query.trim().slice(0, 120), v: variables })).toString("base64")}`;

  // 1. Check fresh cache
  const fresh = await serverCache.get(cacheKey, false);
  if (fresh !== null) return fresh;

  // 2. Check stale cache (SWR)
  const stale = await serverCache.get(cacheKey, true);
  if (stale !== null) {
    if (!inFlightAniList.has(cacheKey)) {
      const bg = executeGraphQL(query, variables, cacheKey, ttlMs).finally(() => {
        inFlightAniList.delete(cacheKey);
      });
      inFlightAniList.set(cacheKey, bg);
    }
    return stale;
  }

  // 3. Deduplicate concurrent in-flight requests
  const existing = inFlightAniList.get(cacheKey);
  if (existing) return existing;

  const promise = executeGraphQL(query, variables, cacheKey, ttlMs).finally(() => {
    inFlightAniList.delete(cacheKey);
  });
  inFlightAniList.set(cacheKey, promise);
  return promise;
}

async function executeGraphQL(query: string, variables: Record<string, any>, cacheKey: string, ttlMs: number): Promise<any> {
  const remainingCooldown = anilistCooldownUntil - Date.now();
  if (remainingCooldown > 0) {
    const staleFallback = await serverCache.get(cacheKey, true);
    if (staleFallback !== null) return staleFallback;
    // Fail immediately during active 429 cooldown so backup catalog sources respond in ~250ms
    throw new Error("AniList HTTP 429 (cooldown)");
  }

  await acquireAniListSlot();
  try {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const res = await fetch(ANILIST_ENDPOINT, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Accept": "application/json",
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0.0.0 Safari/537.36",
          },
          body: JSON.stringify({ query, variables }),
          signal: AbortSignal.timeout(4500),
        });

        if (res.status === 429) {
          const retryAfterSec = Number(res.headers.get("retry-after") || "0");
          const cooldownMs = Math.min(Math.max((Number.isFinite(retryAfterSec) && retryAfterSec > 0 ? retryAfterSec : 12) * 1000, 8000), 30000);
          anilistCooldownUntil = Math.max(anilistCooldownUntil, Date.now() + cooldownMs);
          const fallback = await serverCache.get(cacheKey, true);
          if (fallback !== null) return fallback;
          throw new Error("AniList HTTP 429");
        }

        if (res.status >= 500) {
          if (attempt < 2) {
            await new Promise((r) => setTimeout(r, 450 * attempt));
            continue;
          }
          throw new Error(`AniList HTTP ${res.status}`);
        }

        if (!res.ok) {
          throw new Error(`AniList HTTP ${res.status}`);
        }

        const json = await res.json();
        if (json && json.data) {
          await serverCache.set(cacheKey, json.data, ttlMs);
          return json.data;
        }
      } catch (err: any) {
        if (attempt === 2) {
          const fallback = await serverCache.get(cacheKey, true);
          if (fallback !== null) return fallback;
          throw err;
        }
        await new Promise((r) => setTimeout(r, 200));
      }
    }
    return null;
  } finally {
    releaseAniListSlot();
  }
}

const MEDIA_FRAGMENT = `
  id
  idMal
  title {
    romaji
    english
    native
  }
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
  meanScore
  genres
  format
  countryOfOrigin
  duration
  startDate {
    year
    month
    day
  }
  studios(isMain: true) {
    nodes {
      name
    }
  }
  nextAiringEpisode {
    episode
    airingAt
    timeUntilAiring
  }
`;

export function mapAniListToJikan(media: any): any {
  if (!media) return null;
  const canonicalId = media.idMal ? String(media.idMal) : `al-${media.id}`;
  const malId = media.idMal || canonicalId;
  const score = media.averageScore ? Number((media.averageScore / 10).toFixed(2)) : media.meanScore ? Number((media.meanScore / 10).toFixed(2)) : 8.2;
  const statusMap: Record<string, string> = {
    FINISHED: "Finished Airing",
    RELEASING: "Currently Airing",
    NOT_YET_RELEASED: "Not yet aired",
    CANCELLED: "Cancelled",
    HIATUS: "On Hiatus",
  };

  const rawTitle = media.title?.english || media.title?.romaji || "Anime";
  const cleanRomaji = media.title?.romaji || rawTitle;
  const cleanEnglish = media.title?.english || cleanRomaji;

  // Determine broadcast day/time from nextAiringEpisode or startDate
  let broadcastDay = "sunday";
  let broadcastTime = "18:00";
  const days = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  if (media.nextAiringEpisode?.airingAt) {
    const d = new Date(media.nextAiringEpisode.airingAt * 1000);
    broadcastDay = days[d.getUTCDay()];
    const hrs = String(d.getUTCHours()).padStart(2, "0");
    const mins = String(d.getUTCMinutes()).padStart(2, "0");
    broadcastTime = `${hrs}:${mins}`;
  } else if (media.startDate?.year && media.startDate?.month && media.startDate?.day) {
    const d = new Date(Date.UTC(media.startDate.year, media.startDate.month - 1, media.startDate.day));
    if (!isNaN(d.getTime())) {
      broadcastDay = days[d.getUTCDay()];
    }
  }

  const synopsisClean = (media.description || "")
    .replace(/<[^>]*>/g, "")
    .replace(/\(Source:.*?\)/gi, "")
    .replace(/\[Written by.*?\]/gi, "")
    .trim();

  return {
    canonicalId,
    mal_id: malId,
    anilist_id: media.id,
    title: cleanRomaji,
    title_english: cleanEnglish,
    images: {
      jpg: {
        large_image_url: media.coverImage?.extraLarge || media.coverImage?.large || "",
        image_url: media.coverImage?.large || media.coverImage?.extraLarge || "",
      },
    },
    bannerUrl: media.bannerImage || "",
    synopsis: synopsisClean || "قصة هذا الأنمي متوفرة ومحدثة.",
    score,
    status: statusMap[media.status] || "Currently Airing",
    airing: media.status === "RELEASING",
    episodes:
      media.status === "RELEASING"
        ? (media.nextAiringEpisode?.episode ? Math.max(1, media.nextAiringEpisode.episode - 1) : 1)
        : media.status === "NOT_YET_RELEASED"
        ? 0
        : media.episodes || 0,
    latestEpisode:
      media.status === "NOT_YET_RELEASED"
        ? 0
        : media.nextAiringEpisode?.episode
        ? Math.max(0, media.nextAiringEpisode.episode - 1)
        : media.status === "RELEASING"
        ? 1
        : media.episodes || 0,
    nextAiringEpisode: media.nextAiringEpisode || null,
    year: media.seasonYear || media.startDate?.year || null,
    season: media.season ? media.season.toLowerCase() : null,
    type: media.format || "TV",
    countryOfOrigin: media.countryOfOrigin ? String(media.countryOfOrigin).toUpperCase() : undefined,
    duration: media.duration ? `${media.duration} min per ep` : "24 min per ep",
    genres: (media.genres || []).map((g: string, idx: number) => ({ mal_id: idx + 1, name: g })),
    studios: (media.studios?.nodes || []).map((s: any) => ({ name: s.name })),
    broadcast: {
      day: broadcastDay,
      time: broadcastTime,
      timezone: "UTC",
      string: `${broadcastDay} at ${broadcastTime}`,
    },
  };
}

function isCleanAniListAnime(media: any): boolean {
  if (!media) return false;
  const fmt = String(media.format || "").toUpperCase();
  if (fmt === "MUSIC" || fmt === "PV" || fmt === "CM") return false;
  return !isNonAnimeMediaMatch({
    countryOfOrigin: media.countryOfOrigin,
    format: fmt,
    title: media.title?.romaji || media.title?.english || "",
    slug: "",
  });
}

export const anilistService = {
  async getTopPopular(limit = 15): Promise<any[]> {
    const q = `
      query ($perPage: Int) {
        Page(page: 1, perPage: $perPage) {
          media(type: ANIME, format_not: MUSIC, sort: POPULARITY_DESC, isAdult: false) {
            ${MEDIA_FRAGMENT}
          }
        }
      }
    `;
    const data = await queryAniList(q, { perPage: Math.min(50, limit + 8) }, 12 * 60 * 60 * 1000);
    return (data?.Page?.media || []).filter(isCleanAniListAnime).slice(0, limit).map(mapAniListToJikan).filter(Boolean);
  },

  async getTopCatalogPage(
    page = 1,
    format?: "MOVIE",
    limit = 28,
  ): Promise<{ items: any[]; hasNext: boolean }> {
    const safePage = Math.max(1, Math.floor(Number(page) || 1));
    const safeLimit = Math.min(50, Math.max(1, Math.floor(Number(limit) || 28)));
    const isMovies = format === "MOVIE";
    const opName = isMovies ? "TopMoviesCatalogPage" : "TopAnimeCatalogPage";
    const formatClause = isMovies ? "format: MOVIE, " : "format_not: MUSIC, ";
    const q = `
      query ${opName}($page: Int, $perPage: Int) {
        Page(page: $page, perPage: $perPage) {
          pageInfo { hasNextPage }
          media(type: ANIME, ${formatClause}sort: [SCORE_DESC, POPULARITY_DESC], isAdult: false) {
            ${MEDIA_FRAGMENT}
          }
        }
      }
    `;
    const data = await queryAniList(
      q,
      { page: safePage, perPage: safeLimit },
      6 * 60 * 60 * 1000,
    );
    const items = (data?.Page?.media || []).filter(isCleanAniListAnime).map(mapAniListToJikan).filter(Boolean);
    return {
      items,
      hasNext: Boolean(data?.Page?.pageInfo?.hasNextPage),
    };
  },

  async getSeasonAnime(season?: string, year?: number, limit = 30): Promise<any[]> {
    const validSeasons = ["WINTER", "SPRING", "SUMMER", "FALL"];
    const upperSeason = season ? season.toUpperCase() : "";
    const now = new Date();
    const curYear = year && Number(year) > 1970 ? Number(year) : now.getFullYear();
    const month = now.getMonth() + 1;
    const autoSeason =
      month <= 3 ? "WINTER" : month <= 6 ? "SPRING" : month <= 9 ? "SUMMER" : "FALL";
    const targetSeason = validSeasons.includes(upperSeason) ? upperSeason : autoSeason;

    const q = `
      query ($season: MediaSeason, $year: Int, $perPage: Int) {
        Page(page: 1, perPage: $perPage) {
          media(type: ANIME, season: $season, seasonYear: $year, format_not: MUSIC, sort: [POPULARITY_DESC, SCORE_DESC], isAdult: false) {
            ${MEDIA_FRAGMENT}
          }
        }
      }
    `;

    const vars = { season: targetSeason, year: curYear, perPage: Math.min(50, limit + 8) };
    const data = await queryAniList(q, vars, 6 * 60 * 60 * 1000);
    return (data?.Page?.media || []).filter(isCleanAniListAnime).slice(0, limit).map(mapAniListToJikan).filter(Boolean);
  },

  async getSeasonalStoreFeed(season?: string, year?: number): Promise<{
    seasonLabel: string;
    seasonKey: string;
    year: number;
    banners: any[];
    avatars: any[];
  }> {
    const now = new Date();
    const curYear = year || now.getFullYear();
    const month = now.getMonth() + 1;
    const defaultSeason =
      month <= 3 ? "WINTER" : month <= 6 ? "SPRING" : month <= 9 ? "SUMMER" : "FALL";
    const targetSeason = (season || defaultSeason).toUpperCase();

    const seasonNamesAr: Record<string, string> = {
      WINTER: "شتاء",
      SPRING: "ربيع",
      SUMMER: "صيف",
      FALL: "خريف",
    };

    const q = `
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
            season
            seasonYear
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
            season
            seasonYear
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

    let mediaList: any[] = [];
    try {
      const data = await queryAniList(q, { season: targetSeason, year: curYear }, 12 * 60 * 60 * 1000);
      const seasonItems = data?.seasonPage?.media || [];
      const releasingItems = data?.releasingPage?.media || [];
      const mergedMap = new Map<number, any>();
      [...seasonItems, ...releasingItems].forEach((m: any) => {
        if (m?.id && !mergedMap.has(m.id)) {
          mergedMap.set(m.id, m);
        }
      });
      mediaList = Array.from(mergedMap.values()).sort((a: any, b: any) => {
        const scoreA = (Number(a.trending) || 0) * 12 + (Number(a.popularity) || 0) / 800 + (Number(a.averageScore || a.meanScore || 70)) * 8;
        const scoreB = (Number(b.trending) || 0) * 12 + (Number(b.popularity) || 0) / 800 + (Number(b.averageScore || b.meanScore || 70)) * 8;
        return scoreB - scoreA;
      });
    } catch {}

    // Fallback to currently releasing popular anime if merged query returns empty
    if (!mediaList || mediaList.length === 0) {
      const fallbackQ = `
        query {
          Page(page: 1, perPage: 18) {
            media(type: ANIME, status: RELEASING, sort: [POPULARITY_DESC, SCORE_DESC], isAdult: false) {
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
              season
              seasonYear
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
      try {
        const fbData = await queryAniList(fallbackQ, {}, 12 * 60 * 60 * 1000);
        mediaList = fbData?.Page?.media || [];
      } catch {}
    }

    const banners: any[] = [];
    const avatars: any[] = [];
    const seenCharIds = new Set<number>();

    mediaList.forEach((m: any, mIdx: number) => {
      const animeTitle = m.title?.romaji || m.title?.english || "Anime";
      const rawScore = m.averageScore || m.meanScore || 82;
      const score10 = Number((rawScore / 10).toFixed(1));
      const popCount = Number(m.popularity || 50000);
      const favCount = Number(m.favourites || 2500);
      const bannerImg = m.bannerImage || m.coverImage?.extraLarge || m.coverImage?.large;

      if (bannerImg && rawScore >= 65) {
        banners.push({
          id: `season_ban_${m.id}`,
          name: `${animeTitle}`,
          animeTitle,
          img: bannerImg,
          type: "banner",
          isSeasonal: true,
          seasonTag: `${seasonNamesAr[targetSeason] || "موسم"} ${curYear}`,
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
        if (String(node.image.large).includes("default.jpg")) return;
        seenCharIds.add(node.id);
        const charFavs = Number(node.favourites || 1200);
        avatars.push({
          id: `season_av_${node.id}`,
          name: node.name?.full || "Character",
          animeTitle,
          img: node.image.large,
          type: "avatar",
          isSeasonal: true,
          seasonTag: `${seasonNamesAr[targetSeason] || "موسم"} ${curYear}`,
          favoritesCount: charFavs,
          animeScore: score10,
          popularityCount: popCount,
          role: edge.role || "MAIN",
        });
      });
    });

    return {
      seasonLabel: `${seasonNamesAr[targetSeason] || "موسم"} ${curYear}`,
      seasonKey: `${targetSeason}_${curYear}`,
      year: curYear,
      banners: banners.slice(0, 16),
      avatars: avatars.slice(0, 24),
    };
  },

  async getSliderByMode(mode: string, limit = 10, seasonParam?: string, yearParam?: number): Promise<any[]> {
    const normalizedMode = (mode || "best_season").toLowerCase();
    const fetchPerPage = Math.min(50, limit + 10);

    if (normalizedMode === "trending_today") {
      const q = `
        query ($perPage: Int) {
          Page(page: 1, perPage: $perPage) {
            media(type: ANIME, format_not: MUSIC, sort: [TRENDING_DESC, POPULARITY_DESC], isAdult: false) {
              ${MEDIA_FRAGMENT}
            }
          }
        }
      `;
      const data = await queryAniList(q, { perPage: fetchPerPage }, 60 * 60 * 1000);
      return (data?.Page?.media || []).filter(isCleanAniListAnime).slice(0, limit).map(mapAniListToJikan).filter(Boolean);
    }

    if (normalizedMode === "all_time_best") {
      const q = `
        query ($perPage: Int) {
          Page(page: 1, perPage: $perPage) {
            media(type: ANIME, format_not: MUSIC, sort: [SCORE_DESC, POPULARITY_DESC], isAdult: false) {
              ${MEDIA_FRAGMENT}
            }
          }
        }
      `;
      const data = await queryAniList(q, { perPage: fetchPerPage }, 12 * 60 * 60 * 1000);
      return (data?.Page?.media || []).filter(isCleanAniListAnime).slice(0, limit).map(mapAniListToJikan).filter(Boolean);
    }

    if (normalizedMode === "classic_historical") {
      const q = `
        query ($perPage: Int) {
          Page(page: 1, perPage: $perPage) {
            media(type: ANIME, endDate_lesser: 20160101, format_not: MUSIC, sort: [POPULARITY_DESC, SCORE_DESC], isAdult: false) {
              ${MEDIA_FRAGMENT}
            }
          }
        }
      `;
      const data = await queryAniList(q, { perPage: fetchPerPage }, 12 * 60 * 60 * 1000);
      return (data?.Page?.media || []).filter(isCleanAniListAnime).slice(0, limit).map(mapAniListToJikan).filter(Boolean);
    }

    // Strict Seasonal Resolution for best_season & trending_season
    const now = new Date();
    const curYear = yearParam || now.getFullYear();
    const month = now.getMonth() + 1;
    const autoSeason =
      month <= 3 ? "WINTER" : month <= 6 ? "SPRING" : month <= 9 ? "SUMMER" : "FALL";
    const validSeasons = ["WINTER", "SPRING", "SUMMER", "FALL"];
    const upperReq = seasonParam ? seasonParam.toUpperCase() : "";
    const targetSeason = validSeasons.includes(upperReq) ? upperReq : autoSeason;

    if (normalizedMode === "trending_season") {
      const q = `
        query ($season: MediaSeason, $year: Int, $perPage: Int) {
          Page(page: 1, perPage: $perPage) {
            media(type: ANIME, season: $season, seasonYear: $year, format_not: MUSIC, sort: [TRENDING_DESC, POPULARITY_DESC], isAdult: false) {
              ${MEDIA_FRAGMENT}
            }
          }
        }
      `;
      const data = await queryAniList(
        q,
        { season: targetSeason, year: curYear, perPage: fetchPerPage },
        2 * 60 * 60 * 1000,
      );
      return (data?.Page?.media || []).filter(isCleanAniListAnime).slice(0, limit).map(mapAniListToJikan).filter(Boolean);
    }

    // Default: best_season (الأفضل هذا الموسم — strictly current/selected season & year only)
    const q = `
      query ($season: MediaSeason, $year: Int, $perPage: Int) {
        Page(page: 1, perPage: $perPage) {
          media(type: ANIME, season: $season, seasonYear: $year, format_not: MUSIC, sort: [SCORE_DESC, POPULARITY_DESC], isAdult: false) {
            ${MEDIA_FRAGMENT}
          }
        }
      }
    `;
    const data = await queryAniList(
      q,
      { season: targetSeason, year: curYear, perPage: fetchPerPage },
      2 * 60 * 60 * 1000,
    );
    const items = (data?.Page?.media || []).filter(isCleanAniListAnime).slice(0, limit).map(mapAniListToJikan).filter(Boolean);

    // If very early in the season and most entries lack averageScore yet, sort within the SAME season+year by popularity & score
    if (items.length < 3) {
      const popQ = `
        query ($season: MediaSeason, $year: Int, $perPage: Int) {
          Page(page: 1, perPage: $perPage) {
            media(type: ANIME, season: $season, seasonYear: $year, format_not: MUSIC, sort: [POPULARITY_DESC, SCORE_DESC], isAdult: false) {
              ${MEDIA_FRAGMENT}
            }
          }
        }
      `;
      const popData = await queryAniList(
        popQ,
        { season: targetSeason, year: curYear, perPage: fetchPerPage },
        2 * 60 * 60 * 1000,
      );
      return (popData?.Page?.media || []).filter(isCleanAniListAnime).slice(0, limit).map(mapAniListToJikan).filter(Boolean);
    }

    return items;
  },

  async getScheduleByDay(dayName: string): Promise<any[]> {
    const days = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
    const targetDayIdx = days.indexOf(dayName.toLowerCase());

    // Fetch current releasing anime with airing schedules
    const q = `
      query {
        Page(page: 1, perPage: 50) {
          media(type: ANIME, status: RELEASING, sort: POPULARITY_DESC, isAdult: false) {
            ${MEDIA_FRAGMENT}
          }
        }
      }
    `;
    const data = await queryAniList(q, {}, 2 * 60 * 60 * 1000);
    const allReleasing = (data?.Page?.media || []).map(mapAniListToJikan).filter(Boolean);

    if (targetDayIdx === -1) return allReleasing.slice(0, 20);

    const matched = allReleasing.filter((item: any) => item.broadcast?.day?.toLowerCase() === dayName.toLowerCase());
    if (matched.length >= 4) return matched;

    // If few matches on that exact UTC day, distribute popular releasing anime deterministically by day
    const distributed = allReleasing.filter((item: any, idx: number) => idx % 7 === targetDayIdx);
    return [...matched, ...distributed.filter((d: any) => !matched.some((m: any) => m.mal_id === d.mal_id))];
  },

  async searchAnime(params: {
    q?: string;
    genres?: string[];
    tags?: string[];
    minScore?: number;
    status?: string;
    year?: number;
    orderBy?: string;
    sort?: string;
    page?: number;
  }): Promise<{ data: any[]; hasNextPage: boolean; currentPage: number }> {
    const page = Number(params.page) || 1;
    let sortVal = "POPULARITY_DESC";
    const isAsc = params.sort === "asc";

    if (params.orderBy === "score") sortVal = isAsc ? "SCORE" : "SCORE_DESC";
    else if (params.orderBy === "title") sortVal = isAsc ? "TITLE_ENGLISH" : "TITLE_ENGLISH_DESC";
    else if (params.orderBy === "start_date") sortVal = isAsc ? "START_DATE" : "START_DATE_DESC";
    else if (params.orderBy === "popularity") sortVal = isAsc ? "POPULARITY" : "POPULARITY_DESC";

    let statusVal: string | undefined;
    if (params.status === "airing") statusVal = "RELEASING";
    else if (params.status === "complete") statusVal = "FINISHED";
    else if (params.status === "upcoming") statusVal = "NOT_YET_RELEASED";

    const split = splitAniListGenresAndTags([
      ...(params.genres || []),
      ...(params.tags || []),
    ]);

    const variables: Record<string, any> = {
      page,
      perPage: 24,
      sort: [sortVal],
    };

    if (params.q && params.q.trim()) variables.search = params.q.trim();
    if (split.genreIn.length > 0) variables.genre_in = split.genreIn;
    if (split.tagIn.length > 0) variables.tag_in = split.tagIn;
    if (params.minScore && params.minScore > 0) variables.averageScore_greater = Math.round(params.minScore * 10);
    if (statusVal) variables.status = statusVal;
    if (params.year && !isNaN(Number(params.year))) variables.seasonYear = Number(params.year);

    const hasTextQuery = Boolean(params.q && params.q.trim());
    const gql = `
      query (
        $page: Int,
        $perPage: Int,
        $search: String,
        $genre_in: [String],
        $tag_in: [String],
        $averageScore_greater: Int,
        $status: MediaStatus,
        $seasonYear: Int,
        $sort: [MediaSort]
      ) {
        Page(page: $page, perPage: $perPage) {
          pageInfo {
            hasNextPage
            currentPage
          }
          media(
            type: ANIME,
            isAdult: false,
            ${hasTextQuery ? "" : "format_not: MUSIC,"}
            search: $search,
            genre_in: $genre_in,
            tag_in: $tag_in,
            averageScore_greater: $averageScore_greater,
            status: $status,
            seasonYear: $seasonYear,
            sort: $sort
          ) {
            ${MEDIA_FRAGMENT}
          }
        }
      }
    `;

    const resData = await queryAniList(gql, variables, 30 * 60 * 1000);
    const rawMedia: any[] = resData?.Page?.media || [];
    const list = (hasTextQuery ? rawMedia : rawMedia.filter(isCleanAniListAnime)).map(mapAniListToJikan).filter(Boolean);
    return {
      data: list,
      hasNextPage: Boolean(resData?.Page?.pageInfo?.hasNextPage),
      currentPage: resData?.Page?.pageInfo?.currentPage || page,
    };
  },

  async getAnimeTitlesQuick(idOrQuery: string | number): Promise<{
    id: number;
    malId?: number;
    romaji?: string;
    english?: string;
    synonyms: string[];
    precedingEpisodes?: number;
  } | null> {
    const str = String(idOrQuery || "").trim();
    if (!str) return null;
    const alMatch = str.match(/^al-(\d+)$/i);
    const isNumeric = !alMatch && /^\d+$/.test(str);
    const titleFields = `id idMal title { romaji english } synonyms relations { edges { relationType(version: 2) node { id idMal type format episodes } } }`;
    let media: any = null;
    if (alMatch) {
      try {
        const dId = await queryAniList(
          `query ($id: Int) { Media(id: $id, type: ANIME) { ${titleFields} } }`,
          { id: Number(alMatch[1]) },
          24 * 60 * 60 * 1000,
        );
        if (dId?.Media) media = dId.Media;
      } catch {}
    } else if (isNumeric) {
      const numId = Number(str);
      try {
        const dMal = await queryAniList(
          `query ($idMal: Int) { Media(idMal: $idMal, type: ANIME) { ${titleFields} } }`,
          { idMal: numId },
          24 * 60 * 60 * 1000,
        );
        if (dMal?.Media) media = dMal.Media;
      } catch {}
      if (!media) {
        try {
          const dId = await queryAniList(
            `query ($id: Int) { Media(id: $id, type: ANIME) { ${titleFields} } }`,
            { id: numId },
            24 * 60 * 60 * 1000,
          );
          if (dId?.Media) media = dId.Media;
        } catch {}
      }
    } else {
      const cleanQ = cleanAnimeTitle(str.replace(/^search-/, ""));
      try {
        const dSearch = await queryAniList(
          `query ($search: String) { Media(search: $search, type: ANIME, isAdult: false) { ${titleFields} } }`,
          { search: cleanQ || str },
          24 * 60 * 60 * 1000,
        );
        if (dSearch?.Media) media = dSearch.Media;
      } catch {}
    }
    if (!media) return null;
    const prequelEdges = Array.isArray(media.relations?.edges)
      ? media.relations.edges
          .filter((e: any) => e?.node && e.node.type === "ANIME")
          .map((e: any) => ({
            relationType: e.relationType,
            format: e.node.format,
            episodes: e.node.episodes,
            anilistId: e.node.id,
            mal_id: e.node.idMal,
          }))
      : [];
    const { computePrequelCumulativeOffset } = await import("../sources/titleMatcher");
    const { precedingEpisodes } = computePrequelCumulativeOffset(prequelEdges);

    return {
      id: Number(media.id),
      malId: media.idMal ? Number(media.idMal) : undefined,
      romaji: media.title?.romaji || undefined,
      english: media.title?.english || undefined,
      synonyms: Array.isArray(media.synonyms) ? media.synonyms.filter(Boolean) : [],
      ...(precedingEpisodes > 0 ? { precedingEpisodes } : {}),
    };
  },

  async getAnimeFullDetails(idOrQuery: string | number): Promise<{
    anime: any;
    characters: any[];
    related: any[];
    recommendations: any[];
    pictures: string[];
    sourceManga?: any;
  } | null> {
    const str = String(idOrQuery).trim();
    const alMatch = str.match(/^al-(\d+)$/i);
    const isNumeric = !alMatch && /^\d+$/.test(str);

    const characterEdgeFields = `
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
        voiceActors(language: JAPANESE, sort: [RELEVANCE]) {
          id
          name {
            full
          }
          image {
            large
          }
        }
      }
    `;

    const fullFields = `
      ${MEDIA_FRAGMENT}
      charactersPage1: characters(sort: [ROLE, FAVOURITES_DESC], page: 1, perPage: 25) {
        ${characterEdgeFields}
      }
      streamingEpisodes {
        thumbnail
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
            title {
              english
              romaji
            }
            coverImage {
              large
              extraLarge
            }
            seasonYear
          }
        }
      }
      recommendations(sort: [RATING_DESC], perPage: 12) {
        nodes {
          mediaRecommendation {
            id
            idMal
            title {
              english
              romaji
            }
            coverImage {
              large
              extraLarge
            }
            averageScore
          }
        }
      }
    `;

    let media: any = null;

    if (alMatch) {
      try {
        const qId = `query ($id: Int) { Media(id: $id, type: ANIME) { ${fullFields} } }`;
        const dId = await queryAniList(qId, { id: Number(alMatch[1]) }, 12 * 60 * 60 * 1000);
        if (dId?.Media) media = dId.Media;
      } catch {}
    } else if (isNumeric) {
      const numId = Number(str);
      // Try by idMal first (since our platform uses MAL IDs as canonical numeric IDs)
      try {
        const qMal = `query ($idMal: Int) { Media(idMal: $idMal, type: ANIME) { ${fullFields} } }`;
        const dMal = await queryAniList(qMal, { idMal: numId }, 12 * 60 * 60 * 1000);
        if (dMal?.Media) media = dMal.Media;
      } catch {}

      // If not found by idMal, try by AniList id
      if (!media) {
        try {
          const qId = `query ($id: Int) { Media(id: $id, type: ANIME) { ${fullFields} } }`;
          const dId = await queryAniList(qId, { id: numId }, 12 * 60 * 60 * 1000);
          if (dId?.Media) media = dId.Media;
        } catch {}
      }
    } else {
      const normalizedRaw = normalizeConfusableLatin(str.replace(/^search-/i, "").replace(/-/g, " "));
      const cleanQ = cleanAnimeTitle(normalizedRaw) || normalizedRaw;
      const yearHintMatch = normalizedRaw.match(/\b(19\d{2}|20\d{2})\b/);
      const yearHint = yearHintMatch ? Number(yearHintMatch[1]) : 0;
      const seasonHintMatch =
        normalizedRaw.match(/(?:season|s|cour)\s*(\d+)/i) ||
        normalizedRaw.match(/(\d+)(?:nd|rd|th)\s*season/i);
      const seasonHint = seasonHintMatch ? Number(seasonHintMatch[1]) : 0;
      const wantsMovie = /\b(movie|film)\b/i.test(normalizedRaw);

      const normForScore = (s: string) =>
        normalizeConfusableLatin(s || "")
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, " ")
          .replace(/\s+/g, " ")
          .trim();

      const queryTokens = normForScore(cleanQ).split(" ").filter((t) => t.length >= 2);

      const scoreCandidate = (cand: any): number => {
        const titles = [
          cand?.title?.english,
          cand?.title?.romaji,
          ...(Array.isArray(cand?.synonyms) ? cand.synonyms.slice(0, 5) : []),
        ].filter(Boolean) as string[];

        const normQueryFull = normForScore(cleanQ);
        let bestTitleScore = 0;

        for (const t of titles) {
          const nt = normForScore(t);
          if (!nt) continue;
          if (nt === normQueryFull) {
            bestTitleScore = Math.max(bestTitleScore, 140);
            continue;
          }
          const tTokens = nt.split(" ").filter((x) => x.length >= 2);
          const matchedTokens = queryTokens.filter((qt) => tTokens.includes(qt)).length;
          const overlap = queryTokens.length > 0 ? matchedTokens / Math.max(queryTokens.length, tTokens.length) : 0;
          let pts = overlap * 100;
          if (nt.includes(normQueryFull) || normQueryFull.includes(nt)) pts += 18;
          bestTitleScore = Math.max(bestTitleScore, pts);
        }

        const candYear = Number(cand?.seasonYear || cand?.startDate?.year || 0);
        if (yearHint > 0 && candYear > 0) {
          if (candYear === yearHint) bestTitleScore += 55;
          else if (Math.abs(candYear - yearHint) === 1) bestTitleScore += 15;
          else bestTitleScore -= 45;
        }

        const candCombined = normForScore(`${cand?.title?.english || ""} ${cand?.title?.romaji || ""}`);
        if (seasonHint > 1) {
          const candSeasonMatch =
            candCombined.match(/(?:season|s|cour)\s*(\d+)/i) ||
            candCombined.match(/(\d+)(?:nd|rd|th)\s*season/i);
          if (candSeasonMatch && Number(candSeasonMatch[1]) === seasonHint) bestTitleScore += 35;
          else if (!candSeasonMatch) bestTitleScore -= 15;
        }

        if (wantsMovie) {
          bestTitleScore += cand?.format === "MOVIE" ? 25 : -15;
        } else if (cand?.format === "TV" || cand?.format === "ONA") {
          bestTitleScore += 6;
        }

        return bestTitleScore;
      };

      const candidateQueries = Array.from(
        new Set(
          [
            cleanQ,
            yearHint ? cleanQ.replace(new RegExp(`\\b${yearHint}\\b`, "g"), "").replace(/\s+/g, " ").trim() : "",
          ].filter((q) => q.length >= 2),
        ),
      );

      let chosenId: number | null = null;
      const allCandidates: any[] = [];
      for (const qCandidate of candidateQueries) {
        try {
          const qPage = `
            query ($search: String) {
              Page(page: 1, perPage: 10) {
                media(search: $search, type: ANIME, isAdult: false, sort: [SEARCH_MATCH, POPULARITY_DESC]) {
                  id
                  idMal
                  format
                  seasonYear
                  startDate { year }
                  title { english romaji }
                  synonyms
                }
              }
            }
          `;
          const dPage = await queryAniList(qPage, { search: qCandidate }, 6 * 60 * 60 * 1000);
          const list = dPage?.Page?.media;
          if (Array.isArray(list)) {
            for (const item of list) {
              if (item?.id && !allCandidates.some((c) => c.id === item.id)) {
                allCandidates.push(item);
              }
            }
          }
          if (allCandidates.length >= 3) break;
        } catch {}
      }

      if (allCandidates.length > 0) {
        allCandidates.sort((a, b) => scoreCandidate(b) - scoreCandidate(a));
        chosenId = Number(allCandidates[0]?.id || 0) || null;
      }

      if (chosenId) {
        try {
          const qId = `query ($id: Int) { Media(id: $id, type: ANIME) { ${fullFields} } }`;
          const dId = await queryAniList(qId, { id: chosenId }, 12 * 60 * 60 * 1000);
          if (dId?.Media) media = dId.Media;
        } catch {}
      } else {
        try {
          const qSearch = `query ($search: String) { Media(search: $search, type: ANIME, isAdult: false) { ${fullFields} } }`;
          const dSearch = await queryAniList(qSearch, { search: cleanQ || str }, 12 * 60 * 60 * 1000);
          if (dSearch?.Media) media = dSearch.Media;
        } catch {}
      }
    }

    if (!media) return null;

    const mappedAnime = mapAniListToJikan(media);

    const extraCharPromise =
      media.id && (media.charactersPage1?.edges?.length || 0) >= 25
        ? queryAniList(
            `query ($id: Int) {
              Media(id: $id) {
                charactersPage2: characters(sort: [ROLE, FAVOURITES_DESC], page: 2, perPage: 25) { ${characterEdgeFields} }
                charactersPage3: characters(sort: [ROLE, FAVOURITES_DESC], page: 3, perPage: 25) { ${characterEdgeFields} }
                charactersPage4: characters(sort: [ROLE, FAVOURITES_DESC], page: 4, perPage: 25) { ${characterEdgeFields} }
              }
            }`,
            { id: Number(media.id) },
            12 * 60 * 60 * 1000,
          )
            .then((d) => [
              ...(d?.Media?.charactersPage2?.edges || []),
              ...(d?.Media?.charactersPage3?.edges || []),
              ...(d?.Media?.charactersPage4?.edges || []),
            ])
            .catch(() => [])
        : Promise.resolve([]);

    const extraCharEdgesResolved = await extraCharPromise;
    const allCharacterEdges = [
      ...(media.charactersPage1?.edges || []),
      ...(media.charactersPage2?.edges || []),
      ...(media.charactersPage3?.edges || []),
      ...(media.charactersPage4?.edges || []),
      ...(Array.isArray(extraCharEdgesResolved) ? extraCharEdgesResolved : []),
      ...(media.characters?.edges || []),
    ].slice(0, 100);
    const seenCharIds = new Set<string | number>();
    const characters: any[] = [];
    allCharacterEdges.forEach((edge: any) => {
      const charId = edge?.node?.id;
      if (!charId || seenCharIds.has(charId)) return;
      seenCharIds.add(charId);
      const va = edge.voiceActors?.[0];
      characters.push({
        id: charId,
        name: edge.node?.name?.full || "Character",
        role: edge.role === "MAIN" ? "رئيسي (Main)" : "مساند (Supporting)",
        imageUrl: edge.node?.image?.large || "",
        voiceActor: va
          ? {
              name: va.name?.full || "",
              imageUrl: va.image?.large || "",
            }
          : null,
      });
    });

    const relationFormatMap: Record<string, string> = {
      PREQUEL: "Prequel",
      SEQUEL: "Sequel",
      PARENT: "Parent story",
      SIDE_STORY: "Side story",
      SPIN_OFF: "Spin-off",
      ALTERNATIVE: "Alternative version",
      SUMMARY: "Summary",
      FULL_STORY: "Full story",
      OTHER: "Other",
    };

    // استخراج الكلمات المفتاحية الأساسية لاسم الأنمي لمنع اختلاط أنميات أخرى (مثل الكروس أوفر مع دراغون بول أو توريكو أو سازاي سان)
    const getFranchiseKeywords = (...titles: (string | undefined)[]): string[] => {
      const stopWords = new Set([
        "the", "and", "of", "in", "to", "a", "an", "no", "ni", "wa", "ga", "wo", "o",
        "season", "part", "cour", "movie", "film", "ova", "ona", "special", "tv",
        "series", "animation", "anime", "episode", "chapter", "arc", "saga", "story",
        "new", "final", "second", "third", "fourth", "first", "2nd", "3rd", "4th"
      ]);
      const words = new Set<string>();
      for (const t of titles) {
        if (!t) continue;
        const cleaned = t
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, " ")
          .split(/\s+/)
          .filter((w) => w.length >= 3 && !stopWords.has(w) && !/^\d+$/.test(w));
        cleaned.forEach((w) => words.add(w));
      }
      return Array.from(words);
    };

    const baseKeywords = getFranchiseKeywords(
      media.title?.english,
      media.title?.romaji
    );

    const sharesFranchiseKeyword = (node: any): boolean => {
      if (baseKeywords.length === 0) return true;
      const candidateText = `${node?.title?.english || ""} ${node?.title?.romaji || ""}`.toLowerCase();
      return baseKeywords.some((kw) => candidateText.includes(kw));
    };

    const isCrossoverNoise = (node: any, relType: string): boolean => {
      if (!node || node.type !== "ANIME") return true;
      if (relType === "CHARACTER" || relType === "ADAPTATION") return true;

      const fullTitle = `${node.title?.english || ""} ${node.title?.romaji || ""}`.toLowerCase();
      if (/\bx\b|crossover|dream 9|kyutai panic|nisshin|cup noodle|hungry days|toriko/i.test(fullTitle)) {
        return true;
      }

      if (relType === "OTHER" && !sharesFranchiseKeyword(node)) {
        return true;
      }

      return false;
    };

    const seenRelIds = new Set<number>();
    const currentIdMal = Number(media.idMal || 0);
    const currentAniId = Number(media.id || 0);
    if (currentIdMal) seenRelIds.add(currentIdMal);
    if (currentAniId) seenRelIds.add(currentAniId);

    const expandedAniIds = new Set<number>();
    if (currentAniId) expandedAniIds.add(currentAniId);

    const related: any[] = [];
    const addRelationEdge = (edge: any, overrideRelation?: string): boolean => {
      const relType = String(edge?.relationType || "").toUpperCase();
      if (!edge?.node || isCrossoverNoise(edge.node, relType)) return false;

      const aniId = Number(edge.node.id || 0);
      const malId = Number(edge.node.idMal || 0);
      const relId: number | string = malId || (aniId ? `al-${aniId}` : "");
      if (!relId) return false;
      if ((malId && seenRelIds.has(malId)) || (aniId && seenRelIds.has(aniId))) {
        return false;
      }
      if (malId) seenRelIds.add(malId);
      if (aniId) seenRelIds.add(aniId);

      related.push({
        relation: overrideRelation || relationFormatMap[relType] || relType || "Related",
        name: edge.node.title?.english || edge.node.title?.romaji || "Anime",
        romajiTitle: edge.node.title?.romaji || "",
        englishTitle: edge.node.title?.english || "",
        mal_id: relId,
        anilistId: aniId || undefined,
        type: edge.node.format || "TV",
        format: edge.node.format || "TV",
        episodes: edge.node.episodes || undefined,
        posterUrl: edge.node.coverImage?.extraLarge || edge.node.coverImage?.large || "",
        year: edge.node.seasonYear || "",
      });
      return true;
    };

    const EXPANDABLE_MAIN_RELS = new Set([
      "PREQUEL",
      "SEQUEL",
      "PARENT",
      "FULL_STORY",
      "ALTERNATIVE",
      "SIDE_STORY",
      "SPIN_OFF",
    ]);
    const STRICT_TIMELINE_RELS = new Set(["PREQUEL", "SEQUEL", "PARENT", "FULL_STORY"]);

    // Queue of AniList IDs whose direct relations still need to be fetched in batched rounds
    const frontierMap = new Map<number, "Prequel" | "Sequel" | "Related">();
    const enqueueFrontier = (
      nodeId: number,
      relType: string,
      parentDir: "Prequel" | "Sequel" | "Related"
    ) => {
      if (!nodeId || expandedAniIds.has(nodeId) || frontierMap.has(nodeId)) return;
      if (!EXPANDABLE_MAIN_RELS.has(relType)) return;
      // Only follow timeline edges if we already branched via side story / spin-off / alternative
      if (parentDir === "Related" && !STRICT_TIMELINE_RELS.has(relType)) return;

      let nextDir: "Prequel" | "Sequel" | "Related" = "Related";
      if (
        (parentDir === "Prequel" && (relType === "PREQUEL" || relType === "PARENT")) ||
        (parentDir === "Related" && (relType === "PREQUEL" || relType === "PARENT"))
      ) {
        nextDir = "Prequel";
      } else if (
        (parentDir === "Sequel" && relType === "SEQUEL") ||
        (parentDir === "Related" && relType === "SEQUEL")
      ) {
        nextDir = "Sequel";
      }
      frontierMap.set(nodeId, nextDir);
    };

    // المستوى الأول: العلاقات المباشرة للأنمي المفتوح
    const firstHopEdges = media.relations?.edges || [];
    firstHopEdges.forEach((edge: any) => {
      const relType = String(edge?.relationType || "").toUpperCase();
      if (!edge?.node || isCrossoverNoise(edge.node, relType)) return;
      addRelationEdge(edge);

      const hop1AniId = Number(edge.node.id || 0);
      if (!EXPANDABLE_MAIN_RELS.has(relType) || !hop1AniId) return;

      const hop1Dir: "Prequel" | "Sequel" | "Related" =
        relType === "PREQUEL" || relType === "PARENT"
          ? "Prequel"
          : relType === "SEQUEL"
          ? "Sequel"
          : "Related";

      const inlineSubEdges = Array.isArray(edge.node.relations?.edges) ? edge.node.relations.edges : [];
      if (inlineSubEdges.length === 0) {
        frontierMap.set(hop1AniId, hop1Dir);
        return;
      }

      expandedAniIds.add(hop1AniId);
      inlineSubEdges.forEach((subEdge: any) => {
        const subRelType = String(subEdge?.relationType || "").toUpperCase();
        if (!subEdge?.node || isCrossoverNoise(subEdge.node, subRelType)) return;
        // For indirect branches (SIDE_STORY / SPIN_OFF / ALTERNATIVE), keep expansion focused on main relations
        if (hop1Dir === "Related" && !STRICT_TIMELINE_RELS.has(subRelType) && subRelType !== "SIDE_STORY" && subRelType !== "SPIN_OFF") {
          return;
        }

        let inheritedRelation = relationFormatMap[subRelType] || "Related";
        if (hop1Dir === "Prequel" && (subRelType === "PREQUEL" || subRelType === "PARENT")) {
          inheritedRelation = "Prequel";
        } else if (hop1Dir === "Sequel" && subRelType === "SEQUEL") {
          inheritedRelation = "Sequel";
        }
        addRelationEdge(subEdge, inheritedRelation);

        const hop2AniId = Number(subEdge.node.id || 0);
        if (hop2AniId && !expandedAniIds.has(hop2AniId)) {
          enqueueFrontier(hop2AniId, subRelType, hop1Dir);
        }
      });
    });

    // المستويات العميقة (Hop 3 - Hop 6): استكمال السلسلة الطويلة عبر استعلامات مجمعة خفيفة
    const traversalStart = Date.now();
    const BATCH_RELATIONS_QUERY = `
      query ($ids: [Int]) {
        Page(page: 1, perPage: 50) {
          media(id_in: $ids, type: ANIME) {
            id
            relations {
              edges {
                relationType(version: 2)
                node {
                  id
                  idMal
                  type
                  format
                  status
                  episodes
                  title {
                    english
                    romaji
                  }
                  coverImage {
                    large
                    extraLarge
                  }
                  seasonYear
                }
              }
            }
          }
        }
      }
    `;

    for (let round = 0; round < 1 && frontierMap.size > 0; round++) {
      if (Date.now() - traversalStart > 850 || related.length >= 25) break;

      const batchEntries = Array.from(frontierMap.entries()).slice(0, 30);
      const batchIds = batchEntries.map(([fid]) => fid);
      const dirByAniId = new Map<number, "Prequel" | "Sequel" | "Related">(batchEntries);
      batchIds.forEach((fid) => {
        frontierMap.delete(fid);
        expandedAniIds.add(fid);
      });

      try {
        const batchData = await queryAniList(
          BATCH_RELATIONS_QUERY,
          { ids: batchIds },
          12 * 60 * 60 * 1000
        );
        const batchMedia = batchData?.Page?.media || [];
        for (const mNode of batchMedia) {
          const parentDir = dirByAniId.get(Number(mNode?.id)) || "Related";
          for (const nextEdge of mNode?.relations?.edges || []) {
            const nextRelType = String(nextEdge?.relationType || "").toUpperCase();
            if (!nextEdge?.node || isCrossoverNoise(nextEdge.node, nextRelType)) continue;
            if (nextRelType === "OTHER") continue;

            let inheritedRelation = relationFormatMap[nextRelType] || "Related";
            if (parentDir === "Prequel" && (nextRelType === "PREQUEL" || nextRelType === "PARENT")) {
              inheritedRelation = "Prequel";
            } else if (parentDir === "Sequel" && nextRelType === "SEQUEL") {
              inheritedRelation = "Sequel";
            }
            addRelationEdge(nextEdge, inheritedRelation);

            const nextAniId = Number(nextEdge.node.id || 0);
            if (nextAniId && !expandedAniIds.has(nextAniId) && related.length < 40) {
              enqueueFrontier(nextAniId, nextRelType, parentDir);
            }
          }
        }
      } catch {
        break;
      }
    }

    let recommendations = (media.recommendations?.nodes || [])
      .map((n: any) => n.mediaRecommendation)
      .filter(Boolean)
      .map((rec: any) => {
        const recTitleRaw = rec.title?.english || rec.title?.romaji || "Anime";
        return {
          id: rec.idMal ? String(rec.idMal) : `al-${rec.id}`,
          anilistId: rec.id || undefined,
          title: cleanAnimeTitle(recTitleRaw) || recTitleRaw,
          posterUrl: rec.coverImage?.extraLarge || rec.coverImage?.large || "",
          rating: rec.averageScore ? Number((rec.averageScore / 10).toFixed(1)) : 8.0,
        };
      });

    if (recommendations.length === 0 && !isAniListOnCooldown()) {
      try {
        const primaryGenres =
          Array.isArray(media.genres) && media.genres.length > 0
            ? media.genres.slice(0, 2)
            : ["Action", "Adventure"];
        const simQuery = `
          query ($genres: [String], $excludeId: Int) {
            Page(page: 1, perPage: 10) {
              media(type: ANIME, genre_in: $genres, id_not: $excludeId, isAdult: false, sort: [SCORE_DESC, POPULARITY_DESC]) {
                id
                idMal
                title { english romaji }
                coverImage { large extraLarge }
                averageScore
              }
            }
          }
        `;
        const simData = await queryAniList(
          simQuery,
          { genres: primaryGenres, excludeId: Number(media.id || 0) || 0 },
          12 * 60 * 60 * 1000
        ).catch(() => null);
        recommendations = (simData?.Page?.media || [])
          .filter((m: any) => m && !seenRelIds.has(Number(m.id || 0)) && !seenRelIds.has(Number(m.idMal || 0)))
          .slice(0, 10)
          .map((m: any) => {
            const sTitle = m.title?.english || m.title?.romaji || "Anime";
            return {
              id: m.idMal ? String(m.idMal) : `al-${m.id}`,
              anilistId: m.id || undefined,
              title: cleanAnimeTitle(sTitle) || sTitle,
              posterUrl: m.coverImage?.extraLarge || m.coverImage?.large || "",
              rating: m.averageScore ? Number((m.averageScore / 10).toFixed(1)) : 8.0,
            };
          });
      } catch {}
    }

    const pictures: string[] = [];
    if (media.bannerImage && !pictures.includes(media.bannerImage)) pictures.push(media.bannerImage);
    if (Array.isArray(media.streamingEpisodes)) {
      media.streamingEpisodes.slice(0, 36).forEach((ep: any) => {
        if (ep?.thumbnail && !pictures.includes(ep.thumbnail)) {
          pictures.push(ep.thumbnail);
        }
      });
    }
    if (media.coverImage?.extraLarge && !pictures.includes(media.coverImage.extraLarge)) pictures.push(media.coverImage.extraLarge);
    if (media.coverImage?.large && !pictures.includes(media.coverImage.large)) pictures.push(media.coverImage.large);

    if (!mappedAnime.bannerUrl) {
      const firstLandscapeThumb = Array.isArray(media.streamingEpisodes)
        ? media.streamingEpisodes.find((ep: any) => ep?.thumbnail)?.thumbnail || ""
        : "";
      if (firstLandscapeThumb) {
        mappedAnime.bannerUrl = firstLandscapeThumb;
      }
    }

    // Extract original source Manga/Manhwa/Manhua adaptation link (Hop 1 -> Hop 2 Prequel/Parent -> Strict Title Match)
    let sourceManga: any = null;
    const collectMangaEdges = (edgesList: any[]) =>
      (edgesList || []).filter((edge: any) => {
        const node = edge?.node;
        const rel = String(edge?.relationType || "").toUpperCase();
        return node && node.type === "MANGA" && (rel === "SOURCE" || rel === "ADAPTATION");
      });

    let mangaCandidates = collectMangaEdges(firstHopEdges);
    if (mangaCandidates.length === 0) {
      for (const edge of firstHopEdges || []) {
        const rel = String(edge?.relationType || "").toUpperCase();
        if ((rel === "PREQUEL" || rel === "PARENT" || rel === "FULL_STORY") && edge?.node?.relations?.edges) {
          const hop2Manga = collectMangaEdges(edge.node.relations.edges);
          if (hop2Manga.length > 0) {
            mangaCandidates = hop2Manga;
            break;
          }
        }
      }
    }

    if (mangaCandidates.length > 0) {
      const preferred =
        mangaCandidates.find((e: any) => e.node.format === "MANGA" || e.node.format === "ONE_SHOT") ||
        mangaCandidates[0];
      const mNode = preferred.node;
      const cOrigin = String(mNode.countryOfOrigin || "JP").toUpperCase();
      sourceManga = {
        id: String(mNode.id),
        anilistId: Number(mNode.id),
        malId: mNode.idMal ? String(mNode.idMal) : null,
        title: mNode.title?.english || mNode.title?.romaji || "Manga",
        englishTitle: mNode.title?.english || mNode.title?.romaji || "Manga",
        romajiTitle: mNode.title?.romaji || "",
        posterUrl: mNode.coverImage?.extraLarge || mNode.coverImage?.large || "",
        format: mNode.format || "MANGA",
        countryOfOrigin: cOrigin,
        originLabel: cOrigin === "KR" ? "مانهوا" : cOrigin === "CN" ? "مانها" : mNode.format === "NOVEL" ? "رواية خفيفة" : "مانجا",
        chapters: mNode.chapters || null,
        year: mNode.seasonYear || null,
      };
    }

    // Fallback: Strict exact-title AniList MANGA search when anime relations omit the reverse manga link
    if (!sourceManga && !isAniListOnCooldown()) {
      try {
        const stripSeasonSuffix = (s: string) =>
          String(s || "")
            .replace(/\b(?:season|part|cour)\s*\d+\b/gi, "")
            .replace(/\b\d+(?:st|nd|rd|th)\s*season\b/gi, "")
            .replace(/\s+(?:II|III|IV|V)$/i, "")
            .replace(/[:\-–]\s*$/, "")
            .replace(/\s+/g, " ")
            .trim();
        const searchCandidate = stripSeasonSuffix(media.title?.english || media.title?.romaji || "");
        if (searchCandidate.length >= 3) {
          const mRes = await queryAniList(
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
            { s: searchCandidate },
            12 * 60 * 60 * 1000,
          ).catch(() => null);
          const normC = (x: string) =>
            normalizeConfusableLatin(x || "").toLowerCase().replace(/[^a-z0-9]/g, "");
          const targetNorms = [
            normC(searchCandidate),
            normC(stripSeasonSuffix(media.title?.romaji || "")),
          ].filter((x) => x.length >= 3);
          const bestManga = (mRes?.Page?.media || []).find((cand: any) => {
            if (!cand?.id) return false;
            const linksToThisAnime = (cand.relations?.edges || []).some(
              (re: any) =>
                re?.node?.type === "ANIME" &&
                (Number(re.node.id) === Number(media.id) ||
                  (media.idMal && Number(re.node.idMal) === Number(media.idMal))),
            );
            if (linksToThisAnime) return true;
            const cNorms = [normC(cand.title?.english), normC(cand.title?.romaji)].filter(Boolean);
            return targetNorms.some((tn) => cNorms.some((cn) => cn === tn));
          });
          if (bestManga) {
            const cOrigin = String(bestManga.countryOfOrigin || "JP").toUpperCase();
            sourceManga = {
              id: String(bestManga.id),
              anilistId: Number(bestManga.id),
              malId: bestManga.idMal ? String(bestManga.idMal) : null,
              title: bestManga.title?.english || bestManga.title?.romaji || "Manga",
              englishTitle: bestManga.title?.english || bestManga.title?.romaji || "Manga",
              romajiTitle: bestManga.title?.romaji || "",
              posterUrl: bestManga.coverImage?.extraLarge || bestManga.coverImage?.large || "",
              format: bestManga.format || "MANGA",
              countryOfOrigin: cOrigin,
              originLabel: cOrigin === "KR" ? "مانهوا" : cOrigin === "CN" ? "مانها" : bestManga.format === "NOVEL" ? "رواية خفيفة" : "مانجا",
              chapters: bestManga.chapters || null,
              year: bestManga.startDate?.year || null,
            };
          }
        }
      } catch {}
    }

    return {
      anime: mappedAnime,
      characters,
      related,
      recommendations,
      pictures,
      sourceManga,
    };
  },

  async batchResolveRecentAnimePosters<T extends { title?: string; imageUrl?: string; malId?: string; rating?: number }>(
    items: T[],
  ): Promise<T[]> {
    if (!Array.isArray(items) || items.length === 0) return items;
    try {
      const stripSeasonHintForSearch = (raw: string) =>
        normalizeConfusableLatin(cleanAnimeTitle(raw) || raw)
          .replace(/(?:الموسم\s*(?:الأول|الاول|الثاني|الثالث|الرابع|الخامس|السادس|\d+)|الجزء\s*(?:الأول|الاول|الثاني|الثالث|\d+))/gi, "")
          .replace(/\s+/g, " ")
          .trim();

      const uniqueTitles: string[] = [];
      const searchKeyByItem = new Map<T, string>();
      for (const item of items) {
        const raw = String(item?.title || "").trim();
        if (!raw || raw.toLowerCase() === "anime" || isGarbageAnimeBadgeTitle(raw)) continue;
        const searchKey = stripSeasonHintForSearch(raw);
        if (searchKey && searchKey.toLowerCase() !== "anime" && !isGarbageAnimeBadgeTitle(searchKey)) {
          searchKeyByItem.set(item, searchKey);
          if (!uniqueTitles.includes(searchKey) && uniqueTitles.length < 24) {
            uniqueTitles.push(searchKey);
          }
        }
      }
      if (uniqueTitles.length === 0) return items;

      const runBatchQuery = async (titles: string[]) => {
        if (titles.length === 0) return null;
        const varDecls = titles.map((_, i) => `$s${i}: String`).join(", ");
        const queryFields = titles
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
          .join("\n");
        const vars: Record<string, string> = {};
        titles.forEach((t, i) => {
          vars[`s${i}`] = t;
        });
        return queryAniList(
          `query (${varDecls}) { ${queryFields} }`,
          vars,
          30 * 60 * 1000,
        ).catch(() => null);
      };

      const data = await runBatchQuery(uniqueTitles);
      if (!data) return items;

      const stop = new Set(["the", "and", "of", "in", "to", "a", "an", "no", "wa", "ga", "season", "part", "movie", "tv", "ova", "ona", "special", "anime"]);
      const norm = (s: string) =>
        normalizeConfusableLatin(s || "")
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, " ")
          .replace(/\s+/g, " ")
          .trim();
      const sharesRoot = (q: string, c: any): boolean => {
        const qToks = norm(q).split(" ").filter((w) => w.length >= 2 && !stop.has(w));
        if (qToks.length === 0) return false;
        const pool = [c?.title?.english, c?.title?.romaji, ...(Array.isArray(c?.synonyms) ? c.synonyms : [])]
          .filter(Boolean)
          .map((t: string) => norm(t).split(" ").filter((w) => w.length >= 2 && !stop.has(w)));
        return pool.some((cToks) => qToks.some((qt) => cToks.includes(qt)));
      };

      const pickBestFromList = (searchTitle: string, list: any[]) => {
        const sMatch = searchTitle.match(/(?:season|s|cour)\s*(\d+)/i);
        const sHint = sMatch ? Number(sMatch[1]) : 0;
        const nq = norm(searchTitle);
        const qToks = nq.split(" ").filter((w) => w.length >= 2);
        const scored = list
          .filter((c) => c && sharesRoot(searchTitle, c))
          .sort((a, b) => {
            const scoreItem = (c: any) => {
              const titles = [c?.title?.english, c?.title?.romaji].filter(Boolean) as string[];
              let pts = 0;
              for (const t of titles) {
                const nt = norm(t);
                if (nt === nq) pts = Math.max(pts, 140);
                else {
                  const tt = nt.split(" ").filter((x) => x.length >= 2);
                  const hit = qToks.filter((q) => tt.includes(q)).length;
                  pts = Math.max(pts, qToks.length > 0 ? (hit / Math.max(qToks.length, tt.length)) * 100 : 0);
                }
              }
              const comb = norm(`${c?.title?.english || ""} ${c?.title?.romaji || ""}`);
              const cm = comb.match(/(?:season|s|cour)\s*(\d+)/i);
              if (sHint > 1) pts += cm && Number(cm[1]) === sHint ? 35 : -15;
              else if (sHint === 0 && cm && Number(cm[1]) > 1) pts -= 25;
              return pts;
            };
            return scoreItem(b) - scoreItem(a);
          });
        return scored[0] || null;
      };

      const matchedByKey = new Map<string, any>();
      const unmatchedRetries: { origKey: string; baseQuery: string }[] = [];
      uniqueTitles.forEach((searchTitle, i) => {
        const list: any[] = Array.isArray(data[`q${i}`]?.media) ? data[`q${i}`].media : [];
        const picked = pickBestFromList(searchTitle, list);
        if (picked) {
          matchedByKey.set(searchTitle, picked);
        } else {
          const baseQuery = searchTitle
            .replace(/\b(?:\d+(?:st|nd|rd|th)\s+season|season\s+\d+|part\s+\d+|cour\s+\d+|ii+|iv|vi+)\b/gi, "")
            .replace(/\s+/g, " ")
            .trim();
          if (baseQuery && baseQuery.length >= 3 && baseQuery !== searchTitle) {
            unmatchedRetries.push({ origKey: searchTitle, baseQuery });
          }
        }
      });

      if (unmatchedRetries.length > 0) {
        const retryData = await runBatchQuery(unmatchedRetries.slice(0, 10).map((r) => r.baseQuery));
        if (retryData) {
          unmatchedRetries.slice(0, 10).forEach((r, i) => {
            const list: any[] = Array.isArray(retryData[`q${i}`]?.media) ? retryData[`q${i}`].media : [];
            const picked = pickBestFromList(r.baseQuery, list);
            if (picked) matchedByKey.set(r.origKey, picked);
          });
        }
      }

      return items
        .map((item) => {
          const rawTitle = String(item?.title || "").trim();
          const rawSlug = String((item as any)?.okanimeSlug || (item as any)?.id || "").trim();
          if (isNonAnimeRecentTitle(rawTitle, rawSlug)) return null;
          const key = searchKeyByItem.get(item);
          const matched = key ? matchedByKey.get(key) : null;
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
          const rawHiRes = matched?.coverImage?.extraLarge || matched?.coverImage?.large || "";
          const hiRes = rawHiRes.replace("/cover/medium/", "/cover/large/");
          if (!matched || !hiRes) return item;
          return {
            ...item,
            imageUrl: hiRes,
            countryOfOrigin: matched.countryOfOrigin || "JP",
            type: matched.format || (item as any).type,
            malId: item.malId || (matched.idMal ? String(matched.idMal) : undefined),
            anilistId: matched.id || (item as any).anilistId,
            rating: matched.averageScore ? Number((matched.averageScore / 10).toFixed(1)) : item.rating,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);
    } catch {
      return items;
    }
  },
};
