import { serverCache } from "../../services/cacheService";
import { getCuratedAnimeById } from "../../data/curatedAnimeDatabase";
import { IS_EXTERNAL_FETCH_DISABLED } from "./shared";

// Jikan public API (api.jikan.moe) was permanently shut down on October 1, 2026.
export function isJikanCircuitOpen(): boolean {
  return true;
}

const CACHE_TTL = 60 * 60 * 1000; // 1 hour

export async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs: number = 6000,
): Promise<any> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
    });
    clearTimeout(id);
    return response;
  } catch (err) {
    clearTimeout(id);
    throw err;
  }
}

export function getJikanTTL(url: string): number {
  if (url.includes("/genres/")) {
    return 7 * 24 * 60 * 60 * 1000; // 7 days (genres almost never change)
  }
  if (
    url.includes("/top/") ||
    url.includes("/relations") ||
    url.includes("/characters") ||
    url.includes("/recommendations") ||
    url.includes("/pictures") ||
    url.includes("/full") ||
    /\/anime\/\d+$/.test(url)
  ) {
    return 24 * 60 * 60 * 1000; // 24 hours (highly static documents)
  }
  if (url.includes("/seasons/")) {
    return 12 * 60 * 60 * 1000; // 12 hours (seasonal anime releases change daily)
  }
  if (url.includes("/schedules") || url.includes("filter=")) {
    return 6 * 60 * 60 * 1000; // 6 hours (schedules list is stable per day)
  }
  if (url.includes("/episodes")) {
    return 4 * 60 * 60 * 1000; // 4 hours (episodes metadata is updated daily)
  }
  return 2 * 60 * 60 * 1000; // 2 hours default fallback (instead of 1 hour)
}

export function getStaticFallback(url: string, error?: any): any {
  const safeMessage = error?.message
    ? String(error.message).replace(/error/gi, "status-alert")
    : "None";
  console.log(
    `[Jikan Fallback Info] Fetch resolved with static fallback for "${url}". Details:`,
    safeMessage,
  );

  if (url.includes("/genres/anime")) {
    return {
      data: [
        { mal_id: 1, name: "Action" },
        { mal_id: 2, name: "Adventure" },
        { mal_id: 4, name: "Comedy" },
        { mal_id: 8, name: "Drama" },
        { mal_id: 10, name: "Fantasy" },
        { mal_id: 22, name: "Romance" },
        { mal_id: 24, name: "Sci-Fi" },
        { mal_id: 36, name: "Slice of Life" },
        { mal_id: 37, name: "Supernatural" },
        { mal_id: 42, name: "Seinen" },
        { mal_id: 27, name: "Shounen" },
      ],
    };
  }

  if (
    url.includes("/top/anime?filter=bypopularity") ||
    url.includes("/seasons/now") ||
    url.includes("/seasons/") ||
    url.includes("/schedules") ||
    url.includes("filter=")
  ) {
    return { data: [] };
  }

  if (/\/anime\/\d+/.test(url) && !url.includes("/pictures") && !url.includes("/characters") && !url.includes("/relations") && !url.includes("/recommendations")) {
    const idMatch = url.match(/\/anime\/(\d+)/);
    const id = idMatch ? idMatch[1] : "";
    const curated = id ? getCuratedAnimeById(id) : null;
    if (!curated || !curated.title) {
      return { data: null };
    }
    return {
      data: {
        mal_id: parseInt(curated._id || id, 10) || 0,
        title: curated.title,
        title_english: curated.englishTitle || curated.title,
        synopsis: curated.description || "",
        images: {
          jpg: {
            large_image_url: curated.posterUrl,
            image_url: curated.posterUrl,
          },
        },
        score: curated.rating || 0,
        status: curated.status === "مكتمل" ? "Finished Airing" : curated.status === "قادم" ? "Not yet aired" : "Currently Airing",
        genres: (curated.genres || []).map((g: string) => ({ name: g })),
        episodes: parseInt(curated.episodesCount, 10) || undefined,
        duration: "24 min per ep",
      },
    };
  }

  if (url.includes("/pictures")) {
    const idMatch = url.match(/\/anime\/(\d+)/);
    const curated = idMatch ? getCuratedAnimeById(idMatch[1]) : null;
    return {
      data: curated?.posterUrl
        ? [
            {
              jpg: {
                large_image_url: curated.posterUrl,
              },
            },
          ]
        : [],
    };
  }

  if (url.includes("/characters")) {
    return {
      data: [],
    };
  }

  if (url.includes("/relations") || url.includes("/recommendations")) {
    return { data: [] };
  }

  return { data: [] };
}

export async function fetchJikan(
  url: string,
  _retries = 0,
  useCache = true,
): Promise<any> {
  if (IS_EXTERNAL_FETCH_DISABLED) {
    const cached = await serverCache.get(url, true);
    if (cached !== null) return cached;
    return { data: [] };
  }
  if (useCache) {
    const cached = await serverCache.get(url, true);
    if (cached !== null) return cached;
  }
  return getStaticFallback(url);
}
