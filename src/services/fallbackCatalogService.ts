import { serverCache } from "./cacheService";
import { cleanAnimeTitle, isGarbageAnimeBadgeTitle } from "../utils/animeTitleCleaner";

const SHIKIMORI_ORIGIN = "https://shikimori.one";
const SHIKIMORI_HEADERS = {
  "User-Agent": "OtakuModApp/2.7.0 (https://otakumod.app)",
  Accept: "application/json",
};

function absShikiUrl(path?: string | null): string {
  const raw = String(path || "").trim();
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return raw;
  return `${SHIKIMORI_ORIGIN}${raw.startsWith("/") ? "" : "/"}${raw}`;
}

function mapShikiStatus(raw?: string): string {
  const s = String(raw || "").toLowerCase();
  if (s === "released" || s === "finished") return "Finished Airing";
  if (s === "ongoing" || s === "airing") return "Currently Airing";
  if (s === "anons" || s === "upcoming") return "Not yet aired";
  return "Currently Airing";
}

function mapShikiKind(raw?: string): string {
  const k = String(raw || "").toLowerCase();
  if (k === "movie") return "MOVIE";
  if (k === "ova") return "OVA";
  if (k === "ona") return "ONA";
  if (k === "special") return "SPECIAL";
  return "TV";
}

function seasonFromIsoDate(iso?: string | null): { season: string; year: number } {
  const s = String(iso || "");
  const m = s.match(/^(\d{4})-(\d{2})/);
  if (!m) return { season: "", year: new Date().getFullYear() };
  const year = Number(m[1]) || new Date().getFullYear();
  const month = Number(m[2]) || 1;
  const season = month <= 3 ? "WINTER" : month <= 6 ? "SPRING" : month <= 9 ? "SUMMER" : "FALL";
  return { season, year };
}

function cleanKitsuText(raw?: string | null): string {
  return String(raw || "")
    .replace(/\[Written by MAL Rewrite\]/gi, "")
    .replace(/\(Source:.*?\)/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchJsonQuick(url: string, timeoutMs = 2600, headers?: Record<string, string>): Promise<any | null> {
  try {
    const res = await fetch(url, {
      headers: headers || { Accept: "application/json", "User-Agent": "OtakuModApp/2.7.0" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export interface FallbackAnimeFullResult {
  anime: any;
  characters: any[];
  related: any[];
  recommendations: any[];
  pictures: string[];
  sourceManga: any | null;
}

/**
 * Fast, rate-limit-independent backup metadata provider (Shikimori + AniZip + Kitsu).
 * Used automatically whenever AniList is rate-limited (HTTP 429) or Jikan is unreachable.
 */
export async function fetchFallbackAnimeFullDetails(
  idOrQuery: string | number,
  titleHint?: string,
): Promise<FallbackAnimeFullResult | null> {
  const raw = String(idOrQuery || "").trim();
  if (!raw) return null;

  const cleanHint = titleHint && !isGarbageAnimeBadgeTitle(titleHint) ? cleanAnimeTitle(titleHint) || titleHint.trim() : "";
  const cacheKey = `fb_catalog_full_v1_${raw.toLowerCase()}_${cleanHint.toLowerCase().slice(0, 32)}`;
  const cached = await serverCache.get<FallbackAnimeFullResult>(cacheKey, false);
  if (cached && cached.anime?.title) return cached;

  let malId = /^\d+$/.test(raw) ? raw : "";
  let anilistIdFromMap = 0;

  if (!malId && /^al-(\d+)$/i.test(raw)) {
    const alId = raw.replace(/^al-/i, "");
    const azMap = await fetchJsonQuick(`https://api.ani.zip/mappings?anilist_id=${encodeURIComponent(alId)}`, 2200);
    if (azMap?.mappings?.mal_id) malId = String(azMap.mappings.mal_id);
    if (azMap?.mappings?.anilist_id) anilistIdFromMap = Number(azMap.mappings.anilist_id) || Number(alId);
  }

  let shiki: any = null;
  let anizip: any = null;
  let shikiRel: any[] = [];
  let shikiRoles: any[] = [];
  let kitsu: any = null;

  if (malId) {
    const [shikiRes, azRes, relRes, rolesRes] = await Promise.all([
      fetchJsonQuick(`${SHIKIMORI_ORIGIN}/api/animes/${malId}`, 2600, SHIKIMORI_HEADERS),
      fetchJsonQuick(`https://api.ani.zip/mappings?mal_id=${malId}`, 2400),
      fetchJsonQuick(`${SHIKIMORI_ORIGIN}/api/animes/${malId}/related`, 2200, SHIKIMORI_HEADERS),
      fetchJsonQuick(`${SHIKIMORI_ORIGIN}/api/animes/${malId}/roles`, 2200, SHIKIMORI_HEADERS),
    ]);
    shiki = shikiRes && typeof shikiRes === "object" && shikiRes.id ? shikiRes : null;
    anizip = azRes && typeof azRes === "object" ? azRes : null;
    shikiRel = Array.isArray(relRes) ? relRes : [];
    shikiRoles = Array.isArray(rolesRes) ? rolesRes : [];
    if (anizip?.mappings?.anilist_id) {
      anilistIdFromMap = Number(anizip.mappings.anilist_id) || anilistIdFromMap;
    }
  }

  const lookupTitle =
    cleanHint ||
    (Array.isArray(shiki?.english) && shiki.english[0]) ||
    shiki?.name ||
    anizip?.titles?.en ||
    anizip?.titles?.["x-jat"] ||
    (!/^\d+$/.test(raw) && !/^al-\d+$/i.test(raw) ? raw.replace(/^search-/i, "").replace(/-/g, " ") : "");

  // Fetch Kitsu for clean English synopsis / banner when AniZip lacks description or when we have no MAL ID
  const azOverview =
    anizip?.episodes?.["1"]?.overview ||
    (Array.isArray(anizip?.images) ? "" : "");
  if ((!shiki || !azOverview) && lookupTitle && lookupTitle.length >= 2) {
    const kJson = await fetchJsonQuick(
      `https://kitsu.io/api/edge/anime?filter[text]=${encodeURIComponent(cleanAnimeTitle(lookupTitle) || lookupTitle)}&page[limit]=1`,
      2400,
    );
    const firstK = Array.isArray(kJson?.data) ? kJson.data[0] : null;
    if (firstK?.attributes) kitsu = firstK.attributes;
  }

  if (!shiki && !anizip?.titles && !kitsu) {
    return null;
  }

  const englishTitle =
    (Array.isArray(shiki?.english) && shiki.english[0]) ||
    anizip?.titles?.en ||
    kitsu?.titles?.en ||
    kitsu?.titles?.en_us ||
    shiki?.name ||
    kitsu?.canonicalTitle ||
    cleanHint ||
    "Anime";
  const romajiTitle = shiki?.name || anizip?.titles?.["x-jat"] || kitsu?.titles?.en_jp || englishTitle;
  const cleanTitle = cleanAnimeTitle(englishTitle) || englishTitle;

  const shikiPoster = shiki?.image?.original ? absShikiUrl(shiki.image.original) : "";
  const azPoster =
    Array.isArray(anizip?.images)
      ? anizip.images.find((img: any) => img?.coverType === "Poster")?.url || ""
      : "";
  const azBanner =
    Array.isArray(anizip?.images)
      ? anizip.images.find((img: any) => img?.coverType === "Fanart" || img?.coverType === "Banner")?.url || ""
      : "";
  const kitsuPoster = kitsu?.posterImage?.large || kitsu?.posterImage?.original || kitsu?.posterImage?.medium || "";
  const kitsuBanner = kitsu?.coverImage?.large || kitsu?.coverImage?.original || "";

  const posterUrl = azPoster || shikiPoster || kitsuPoster || "";
  const bannerUrl = azBanner || kitsuBanner || "";

  const { season, year } = seasonFromIsoDate(shiki?.aired_on || kitsu?.startDate || anizip?.episodes?.["1"]?.airDate);
  const scoreNum =
    Number(shiki?.score) > 0
      ? Number(Number(shiki.score).toFixed(2))
      : Number(kitsu?.averageRating) > 0
      ? Number((Number(kitsu.averageRating) / 10).toFixed(2))
      : 7.5;
  const epTotal =
    Number(shiki?.episodes) ||
    Number(shiki?.episodes_aired) ||
    Number(kitsu?.episodeCount) ||
    Number(anizip?.episodeCount) ||
    0;

  const descriptionRaw =
    cleanKitsuText(kitsu?.synopsis || kitsu?.description) ||
    cleanKitsuText(azOverview) ||
    "";

  const genres = Array.isArray(shiki?.genres)
    ? shiki.genres.map((g: any) => ({ name: String(g?.name || "").trim() })).filter((g: any) => g.name)
    : [];
  const studios = Array.isArray(shiki?.studios)
    ? shiki.studios.map((s: any) => ({ name: String(s?.name || "").trim() })).filter((s: any) => s.name)
    : [];

  const pictures: string[] = [];
  if (bannerUrl) pictures.push(bannerUrl);
  if (anizip?.episodes && typeof anizip.episodes === "object") {
    Object.values(anizip.episodes)
      .slice(0, 24)
      .forEach((ep: any) => {
        if (ep?.image && typeof ep.image === "string" && !pictures.includes(ep.image)) {
          pictures.push(ep.image);
        }
      });
  }
  if (posterUrl && !pictures.includes(posterUrl)) pictures.push(posterUrl);

  const characters = shikiRoles
    .filter((r: any) => r?.character?.name)
    .slice(0, 48)
    .map((r: any) => {
      const rolesArr: string[] = Array.isArray(r.roles) ? r.roles : [];
      const isMain = rolesArr.some((x) => /main/i.test(x));
      return {
        id: r.character.id,
        name: String(r.character.name).trim(),
        role: isMain ? "بطل رئيسي" : "شخصية محورية",
        imageUrl: absShikiUrl(r.character.image?.original || r.character.image?.preview),
        voiceActor: null,
      };
    });

  const related: any[] = [];
  let sourceManga: any = null;
  for (const rel of shikiRel) {
    const relLabel = String(rel?.relation || "Related");
    if (rel?.anime?.id && rel?.anime?.name) {
      related.push({
        relation: relLabel,
        name: String(rel.anime.name).trim(),
        romajiTitle: String(rel.anime.name).trim(),
        englishTitle: String(rel.anime.name).trim(),
        mal_id: String(rel.anime.id),
        type: mapShikiKind(rel.anime.kind),
        format: mapShikiKind(rel.anime.kind),
        episodes: Number(rel.anime.episodes || rel.anime.episodes_aired || 0) || undefined,
        posterUrl: absShikiUrl(rel.anime.image?.original || rel.anime.image?.preview),
        year: rel.anime.aired_on ? String(rel.anime.aired_on).slice(0, 4) : "",
      });
    } else if (!sourceManga && rel?.manga?.id && /adaptation/i.test(relLabel)) {
      sourceManga = {
        id: `mal-${rel.manga.id}`,
        malId: String(rel.manga.id),
        title: String(rel.manga.name || "Manga").trim(),
        posterUrl: absShikiUrl(rel.manga.image?.original || rel.manga.image?.preview),
        format: "MANGA",
        originLabel: "مانجا",
      };
    }
  }

  const anime: any = {
    canonicalId: malId || (anilistIdFromMap ? `al-${anilistIdFromMap}` : raw),
    mal_id: malId ? Number(malId) : undefined,
    anilist_id: anilistIdFromMap || undefined,
    title: romajiTitle,
    title_english: cleanTitle,
    title_synonyms: Array.isArray(shiki?.synonyms) ? shiki.synonyms : [],
    synopsis: descriptionRaw,
    images: {
      jpg: {
        large_image_url: posterUrl,
        image_url: posterUrl,
      },
    },
    bannerUrl,
    score: scoreNum,
    status: mapShikiStatus(shiki?.status || kitsu?.status),
    type: mapShikiKind(shiki?.kind || kitsu?.subtype),
    episodes: epTotal || undefined,
    latestEpisode: Number(shiki?.episodes_aired) || undefined,
    year,
    season,
    duration: shiki?.duration ? `${shiki.duration} دقيقة` : "24 دقيقة",
    genres,
    studios,
    isFromBackupProvider: true,
    sourceManga,
  };

  const result: FallbackAnimeFullResult = {
    anime,
    characters,
    related,
    recommendations: [],
    pictures,
    sourceManga,
  };

  await serverCache.set(cacheKey, result, 12 * 60 * 60 * 1000);
  return result;
}
