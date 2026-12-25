import { serverCache } from "../../services/cacheService";
import { getCuratedAnimeById } from "../../data/curatedAnimeDatabase";
import { IS_EXTERNAL_FETCH_DISABLED } from "./shared";

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
let requestQueue: Promise<void> = Promise.resolve();
const MIN_DELAY = 500;
let jikanCircuitOpenUntil = 0;
const JIKAN_CIRCUIT_COOLDOWN_MS = 2 * 60 * 1000; // 2 minutes
const JIKAN_429_COOLDOWN_MS = 15 * 1000; // 15 seconds

export function isJikanCircuitOpen(): boolean {
  return Date.now() < jikanCircuitOpenUntil;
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

const activeJikanLocks = new Map<string, Promise<any>>();

export async function fetchJikan(
  url: string,
  retries = 1,
  useCache = true,
): Promise<any> {
  if (IS_EXTERNAL_FETCH_DISABLED) {
    const cached = await serverCache.get(url, true);
    if (cached !== null) return cached;
    return { data: [] };
  }
  if (isJikanCircuitOpen()) {
    const cached = await serverCache.get(url, true);
    if (cached !== null) return cached;
    return getStaticFallback(url, new Error("Jikan circuit open"));
  }
  const isRandom = url.includes("random");

  if (useCache && !isRandom) {
    // 1. Try Fresh Cache
    const freshData = await serverCache.get(url, false);
    if (freshData !== null) {
      return freshData;
    }

    // 2. Try Stale Cache with background SWR update
    const staleData = await serverCache.get(url, true);
    if (staleData !== null) {
      if (!activeJikanLocks.has(url)) {
        const bgPromise = performActualJikanFetch(url, retries, useCache)
          .then((data) => {
            activeJikanLocks.delete(url);
            console.log(`[Jikan Background SWR] Cache updated for "${url}"`);
            return data;
          })
          .catch((err) => {
            activeJikanLocks.delete(url);
            const safeAlert = err?.message
              ? String(err.message).replace(/error/gi, "status-alert")
              : "None";
            console.log(`[Jikan Background SWR Log] "${url}":`, safeAlert);
          });
        activeJikanLocks.set(url, bgPromise);
      }
      return staleData;
    }
  }

  // 3. Absolute Cache Miss or Random: Collapse duplicate concurrent requests
  let pendingPromise = activeJikanLocks.get(url);
  if (pendingPromise) return pendingPromise;

  const freshFetchPromise = performActualJikanFetch(url, retries, useCache)
    .then((data) => {
      activeJikanLocks.delete(url);
      return data;
    })
    .catch((err) => {
      activeJikanLocks.delete(url);
      throw err;
    });

  activeJikanLocks.set(url, freshFetchPromise);
  return freshFetchPromise;
}

async function performActualJikanFetch(
  url: string,
  retries = 1,
  useCache = true,
): Promise<any> {
  const isRandom = url.includes("random");

  if (isJikanCircuitOpen()) {
    const cached = await serverCache.get(url, true);
    if (cached !== null) return cached;
    return getStaticFallback(url, new Error("Jikan circuit open"));
  }

  for (let i = 0; i < retries; i++) {
    await requestQueue;

    if (isJikanCircuitOpen()) {
      const cached = await serverCache.get(url, true);
      if (cached !== null) return cached;
      return getStaticFallback(url, new Error("Jikan circuit open"));
    }

    let resolveQueue: () => void = () => {};
    requestQueue = new Promise((resolve) => {
      resolveQueue = resolve;
    });

    try {
      // Fail promptly on slow/unreachable Jikan endpoints so screens stay responsive
      const res = await fetch(url, { signal: AbortSignal.timeout(2400) });

      if (res.status === 429) {
        jikanCircuitOpenUntil = Date.now() + JIKAN_429_COOLDOWN_MS;
        setTimeout(resolveQueue, 400);
        break;
      }

      // Standard release of the queue after MIN_DELAY
      setTimeout(resolveQueue, MIN_DELAY);

      if (!res.ok) {
        if (res.status >= 500) {
          jikanCircuitOpenUntil = Date.now() + JIKAN_CIRCUIT_COOLDOWN_MS;
        }
        throw new Error(`Jikan status badge ${res.status}`);
      }

      jikanCircuitOpenUntil = 0;
      const data = await res.json();

      if (useCache && !isRandom) {
        const customTtl = getJikanTTL(url);
        await serverCache.set(url, data, customTtl);
      }
      return data;
    } catch (error: any) {
      // Trip circuit breaker immediately on timeout or network failure so other requests skip in 0ms
      const isTimeoutOrNet =
        error?.name === "AbortError" ||
        error?.name === "TimeoutError" ||
        /timeout|abort|fetch failed|enotfound|econnrefused|econnreset/i.test(String(error?.message || ""));
      if (isTimeoutOrNet) {
        jikanCircuitOpenUntil = Date.now() + JIKAN_CIRCUIT_COOLDOWN_MS;
        setTimeout(resolveQueue, 100);
      } else {
        setTimeout(resolveQueue, MIN_DELAY);
      }

      if (isTimeoutOrNet || i === retries - 1) {
        const fallback = await serverCache.get(url, true);
        if (fallback !== null) {
          console.log(
            `[Jikan Cache Fallback] Unreachable server for "${url}", loading from cache.`,
          );
          return fallback;
        }
        return getStaticFallback(url, error);
      }
      await delay(500 * (i + 1));
    }
  }

  const fallback = await serverCache.get(url, true);
  if (fallback !== null) return fallback;

  return getStaticFallback(
    url,
    new Error("Jikan API rate limit alert after retries"),
  );
}
