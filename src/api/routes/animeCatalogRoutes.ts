import { Router, Request, Response } from "express";
import { serverCache } from "../../services/cacheService";
import { getPrimarySourceOrigin } from "../../sources/registry";
import { anilistService, isAniListOnCooldown } from "../../services/anilistService";
import { fetchFallbackAnimeFullDetails } from "../../services/fallbackCatalogService";
import { cleanAnimeTitle, normalizeConfusableLatin, isGarbageAnimeBadgeTitle, isNonAnimeMediaMatch } from "../../utils/animeTitleCleaner";
import { splitAniListGenresAndTags } from "../../utils/genreTaxonomy";
import {
  CURATED_ANIME_LIST,
  CURATED_GENRES_LIST,
  getCuratedRecentEpisodes,
  getCuratedTop5,
  getCuratedSeasonAnime,
  getCuratedAnimeById,
} from "../../data/curatedAnimeDatabase";
import { IS_EXTERNAL_FETCH_DISABLED, scraper, handleAsync } from "../helpers/shared";
import { fetchWithTimeout, fetchJikan, isJikanCircuitOpen } from "../helpers/jikanClient";
import {
  translateToArabic,
  needsArabicTranslation,
  translateGenresListToArabic,
  translateDescriptionInBackground,
  smartQueryTranslator,
} from "../helpers/translation";

const router = Router();
const inFlightAnimeDetails = new Map<string, Promise<any>>();
const inFlightCharacters = new Map<string, Promise<any[]>>();



router.post(
  "/anime/translate-synopsis",
  handleAsync(async (req: Request, res: Response) => {
    const { animeId, text } = req.body;
    if (!text || !text.trim()) {
      return res.status(400).json({ success: false, message: "النص مطلوب للترجمة." });
    }
    try {
      const translated = await translateToArabic(text);
      if (animeId && translated && translated !== text) {
        const cacheKey = `anime-details-v15-${animeId}`;
        const cached = await serverCache.get<any>(cacheKey);
        if (cached) {
          cached.description = translated;
          await serverCache.set(cacheKey, cached, 24 * 60 * 60 * 1000);
        }
      }
      return res.json({ success: true, translated });
    } catch (err: any) {
      return res.status(500).json({ success: false, message: err.message || "فشلت عملية الترجمة." });
    }
  })
);

// مسار لجلب تفاصيل الأنمي بناءً على الـ ID (Hybrid AniList + OkAnime/AnimeDar + Jikan)
const RANDOM_ANIME_POOL = [
  "21", "11061", "1535", "5114", "16498", "30276", "31964", "38000",
  "40028", "44511", "1735", "20", "269", "1575", "2904", "52991",
  "52299", "58567", "40748", "51009", "37521", "49387", "9253", "19",
  "1", "2001", "20583", "32281", "33352", "37999", "38524", "41467",
  "42249", "43608", "48569", "50265", "51179", "53887", "54865", "56163",
  "57658", "31240", "39535", "35849", "34599", "41084", "37779", "35790",
  "36456", "37430", "40591", "42938", "47778", "48583", "49596", "50602",
  "52034", "53446", "55701", "199", "15417", "21939", "28851", "23273",
  "11757", "13601", "18679", "24833", "31043", "32937"
];

function raceTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

async function fetchJikanFullEnrichment(idOrQuery: string): Promise<{
  anime: any | null;
  characters: any[];
  related: any[];
  recommendations: any[];
  sourceManga?: any;
}> {
  if (isJikanCircuitOpen()) {
    return { anime: null, characters: [], related: [], recommendations: [], sourceManga: null };
  }
  let targetMalId = /^\d+$/.test(idOrQuery.trim()) ? idOrQuery.trim() : "";
  let baseAnime: any = null;

  if (!targetMalId) {
    const cleanQ = cleanAnimeTitle(idOrQuery.replace(/^search-/i, "").replace(/-/g, " ")) || idOrQuery;
    const searchRes = await fetchJikan(
      `https://api.jikan.moe/v4/anime?q=${encodeURIComponent(cleanQ)}&limit=1&sfw=true`,
    ).catch(() => null);
    const first = Array.isArray(searchRes?.data) ? searchRes.data[0] : null;
    if (first?.mal_id) {
      targetMalId = String(first.mal_id);
      baseAnime = first;
    }
  }

  if (!targetMalId) {
    return { anime: null, characters: [], related: [], recommendations: [], sourceManga: null };
  }

  const [fullRes, charsRes, relRes, recsRes] = await Promise.all([
    baseAnime ? Promise.resolve({ data: baseAnime }) : fetchJikan(`https://api.jikan.moe/v4/anime/${targetMalId}/full`).catch(() => null),
    fetchJikan(`https://api.jikan.moe/v4/anime/${targetMalId}/characters`).catch(() => null),
    fetchJikan(`https://api.jikan.moe/v4/anime/${targetMalId}/relations`).catch(() => null),
    fetchJikan(`https://api.jikan.moe/v4/anime/${targetMalId}/recommendations`).catch(() => null),
  ]);

  const characters = Array.isArray(charsRes?.data)
    ? charsRes.data.slice(0, 100).map((c: any) => {
        const jpVa = c.voice_actors?.find((va: any) => va.language === "Japanese");
        return {
          id: c.character?.mal_id,
          name: c.character?.name || "Character",
          role: c.role === "Main" ? "بطل رئيسي" : "شخصية محورية",
          imageUrl: c.character?.images?.jpg?.image_url || "",
          voiceActor: jpVa
            ? { name: jpVa.person?.name || "", imageUrl: jpVa.person?.images?.jpg?.image_url || "" }
            : null,
        };
      })
    : [];

  const related: any[] = [];
  let sourceManga: any = null;
  if (Array.isArray(relRes?.data)) {
    relRes.data.forEach((r: any) => {
      const relLabel = String(r.relation || "Related");
      (r.entry || []).forEach((entry: any) => {
        if (entry?.type === "manga") {
          if (!sourceManga && /adaptation|source/i.test(relLabel) && entry?.mal_id) {
            sourceManga = {
              id: `mal-${entry.mal_id}`,
              malId: String(entry.mal_id),
              title: entry.name || "Manga",
              format: "MANGA",
              originLabel: "مانجا",
            };
          }
          return;
        }
        if (entry?.type === "anime" || !entry?.type) {
          related.push({
            relation: relLabel,
            name: entry.name,
            mal_id: entry.mal_id,
            type: entry.type || "TV",
          });
        }
      });
    });
  }

  const recommendations = Array.isArray(recsRes?.data)
    ? recsRes.data.slice(0, 12).map((r: any) => ({
        id: r.entry?.mal_id,
        title: r.entry?.title || "Anime",
        posterUrl: r.entry?.images?.jpg?.large_image_url || r.entry?.images?.jpg?.image_url || "",
      }))
    : [];

  return {
    anime: fullRes?.data || null,
    characters,
    related,
    recommendations,
    sourceManga,
  };
}

router.get(
  "/anime/details/:id",
  handleAsync(async (req: Request, res: Response) => {
    try {
      let { id } = req.params;
      if (IS_EXTERNAL_FETCH_DISABLED) {
        const curated = getCuratedAnimeById(id);
        if (curated && String(curated.title || "").trim()) {
          return res.json({ success: true, data: curated });
        }
        return res.status(404).json({ success: false, message: "غير موجود" });
      }

      const isRandomRequest = id === "random";
      const bypassCache = String(req.query.bypass || "") === "true";
      const isMetaOnly = String(req.query.mode || "").toLowerCase() === "meta" && !isRandomRequest;
      const slugHint = typeof req.query.slug === "string" ? req.query.slug.trim() : "";
      const titleHint = typeof req.query.title === "string" ? normalizeConfusableLatin(req.query.title).trim() : "";
      const alIdHint = Number(req.query.alId || 0) || 0;
      const hintsShareRoot = (hint: string, candidateObj: any): boolean => {
        const cleanH = normalizeConfusableLatin(hint || "").toLowerCase();
        if (!cleanH || cleanH.length < 2) return true;
        const stop = new Set(["the", "and", "of", "in", "to", "a", "an", "no", "wa", "ga", "season", "part", "movie", "tv", "ova", "ona", "special", "anime"]);
        const tok = (s: string) =>
          normalizeConfusableLatin(s || "")
            .toLowerCase()
            .replace(/[^a-z0-9\s]/g, " ")
            .split(/\s+/)
            .filter((w) => w.length >= 2 && !stop.has(w));
        const ht = tok(cleanH);
        if (ht.length === 0) return true;
        const pool = [candidateObj?.title, candidateObj?.englishTitle, candidateObj?.title_english, candidateObj?.romajiTitle]
          .filter(Boolean)
          .map((x: string) => tok(String(x)));
        if (pool.length === 0) return true;
        return pool.some((ct) => ht.some((t) => ct.includes(t)));
      };
      if (isRandomRequest) {
        const excludeRaw = String(req.query.exclude || "");
        const excludedIds = excludeRaw
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        const excludeSet = new Set(excludedIds);

        // Harvest any numeric IDs already warmed in RAM cache so random pool grows organically
        const poolSet = new Set<string>(RANDOM_ANIME_POOL);
        for (const k of serverCache.getKeys()) {
          if (k.startsWith("anime-details-v15-")) {
            const candidate = k.replace("anime-details-v15-", "");
            if (/^\d+$/.test(candidate)) poolSet.add(candidate);
          }
        }

        const allPool = Array.from(poolSet);
        let available = allPool.filter((cid) => !excludeSet.has(cid));
        if (available.length === 0) {
          const lastSeen = excludedIds[excludedIds.length - 1];
          available = allPool.filter((cid) => cid !== lastSeen);
          if (available.length === 0) available = allPool;
        }

        // Check which available IDs are already cached in RAM for ultra-fast instant responses
        const cachedCandidates: string[] = [];
        const availableSet = new Set(available);
        for (const k of serverCache.getKeys()) {
          if (k.startsWith("anime-details-v15-")) {
            const candidate = k.replace("anime-details-v15-", "");
            if (availableSet.has(candidate)) {
              cachedCandidates.push(candidate);
            }
          }
        }

        // Prefer cached pool 60% of the time when >= 3 cached options exist so consecutive clicks never stall, while keeping fresh discovery 40%
        if (cachedCandidates.length >= 3 && Math.random() < 0.6) {
          id = cachedCandidates[Math.floor(Math.random() * cachedCandidates.length)];
        } else {
          id = available[Math.floor(Math.random() * available.length)];
        }
      }

      // Now check cache AFTER resolving random ID (honor bypass=true and reject empty/gapped/sectionless/mismatched caches)
      const cached = !bypassCache ? await serverCache.get<any>(`anime-details-v16-${id}`) : null;
      if (isMetaOnly && !bypassCache && !cached) {
        const metaCached = await serverCache.get<any>(`anime-meta-v1-${id}`);
        if (metaCached && metaCached.title && !isGarbageAnimeBadgeTitle(metaCached.title)) {
          return res.json({ success: true, partial: true, resolvedId: metaCached._id || id, data: metaCached });
        }
      }
      const cachedMaxEp = Array.isArray(cached?.episodes)
        ? cached.episodes.reduce((m: number, e: any) => Math.max(m, parseInt(e?.num, 10) || 0), 0)
        : 0;
      const cachedLooksLikeSequel =
        cached &&
        (/(?:season|s|cour|part)\s*(?:2|3|4|5|6)|\b(?:2nd|3rd|4th|ii|iii|iv|v)\b|الموسم\s*(?:2|3|4|الثاني|الثالث)/i.test(
          `${cached.title || ""} ${cached.englishTitle || ""} ${cached.romajiTitle || ""} ${slugHint}`,
        ) ||
          Number(cached.activeSeason || 1) >= 2);
      const cachedSectionsEmpty =
        cached &&
        !cached.isDubbed &&
        cached.status !== "قادم" &&
        (((!Array.isArray(cached.characters) || cached.characters.length === 0) &&
          (!Array.isArray(cached.related) || cached.related.length === 0) &&
          (!Array.isArray(cached.genres) || cached.genres.length <= 2)) ||
          !Array.isArray(cached.jikanRecommendations) ||
          cached.jikanRecommendations.length === 0 ||
          (cachedLooksLikeSequel && (!Array.isArray(cached.related) || cached.related.length === 0)));
      const cachedTitleMismatch = Boolean(cached && titleHint && !hintsShareRoot(titleHint, cached));
      const isCachedIncomplete =
        !cached ||
        cachedTitleMismatch ||
        Number(cached.catalogSchemaVersion || 0) < 13 ||
        Number(cached.relatedGraphVersion || 0) < 3 ||
        cachedSectionsEmpty ||
        (cached.status !== "قادم" &&
          (!Array.isArray(cached.episodes) ||
            cached.episodes.length === 0 ||
            cachedMaxEp > cached.episodes.length + 5));
      if (
        cached !== null &&
        !isCachedIncomplete &&
        !isGarbageAnimeBadgeTitle(cached.title) &&
        Number(cached.catalogSchemaVersion || 0) >= 13 &&
        (!slugHint || cached.okanimeSlug === slugHint || (Array.isArray(cached.episodes) && cached.episodes.length > 0)) &&
        cached.description &&
        cached.description !== "جاري تحديث قصة وتفاصيل هذا الأنمي قريباً."
      ) {
        cached.genres = translateGenresListToArabic(cached.genres || []);
        if (needsArabicTranslation(cached.description)) {
          translateDescriptionInBackground(req.params.id, cached.description);
        }
        return res.json({ success: true, resolvedId: cached._id || id, data: cached });
      }

      let animelekId = id;
      let catalogData: any = null;
      let characters: any[] = [];
      let related: any[] = [];
      let jikanRecommendations: any[] = [];
      let aniPictures: string[] = [];
      let requestedSeasonNum: number | undefined = undefined;

      const extractSeasonNumFromText = (txt: string): number | undefined => {
        if (!txt) return undefined;
        const m =
          txt.match(/(?:season|s|part|cour)\s*(\d+)/i) ||
          txt.match(/(?:الموسم|موسم)\s*(\d+)/i) ||
          txt.match(/\b(\d+)(?:nd|rd|th)\s*season/i);
        if (m) return parseInt(m[1], 10);
        if (/الموسم\s*الثاني|الموسم\s*2/i.test(txt)) return 2;
        if (/الموسم\s*الثالث|الموسم\s*3/i.test(txt)) return 3;
        if (/الموسم\s*الرابع|الموسم\s*4/i.test(txt)) return 4;
        return undefined;
      };

      const scraperSearchTimeout = isRandomRequest ? 1500 : 1800;
      const scraperDetailsTimeout = isRandomRequest ? 1900 : 2500;

      const isAlPrefixed = /^al-(\d+)$/i.test(id);
      let matchedOkanimeSlug =
        slugHint || (!isRandomRequest && !isAlPrefixed && !/^\d+$/.test(id) && !id.startsWith("search-") ? id : "");
      if (slugHint && !/^\d+$/.test(slugHint) && !/^al-\d+$/i.test(slugHint)) {
        animelekId = slugHint;
      }
      const candidateTitles: string[] = [];
      const pushCandidateTitle = (raw: unknown) => {
        const cleanT = typeof raw === "string" ? normalizeConfusableLatin(raw).trim() : "";
        if (!cleanT) return;
        if (!candidateTitles.includes(cleanT)) candidateTitles.push(cleanT);
        const parts = cleanT.split(/[:\-–]/).map((s) => s.trim()).filter((s) => s.length >= 3);
        for (const part of parts) {
          if (!candidateTitles.includes(part)) candidateTitles.push(part);
        }
      };
      if (titleHint) pushCandidateTitle(titleHint);
      if (slugHint) pushCandidateTitle(slugHint.replace(/-/g, " "));

      // Start scraping OkAnime immediately in parallel when we already have a slugHint or titleHint (skipped in fast ?mode=meta wave)
      let parallelScrapePromise: Promise<any> | null = null;
      if (!isMetaOnly && slugHint && !/^\d+$/.test(slugHint) && !/^al-\d+$/i.test(slugHint)) {
        const detailKey = `route_scrape_v2:${slugHint}:s${requestedSeasonNum || "auto"}`;
        parallelScrapePromise =
          inFlightAnimeDetails.get(detailKey) ||
          raceTimeout(
            scraper.getAnimeDetails(slugHint, requestedSeasonNum),
            scraperDetailsTimeout,
            null,
          ).catch(() => null);
      }
      const parallelSlugSearchPromise =
        !isMetaOnly && !slugHint && titleHint && (isAlPrefixed || /^\d+$/.test(id))
          ? raceTimeout(scraper.searchAnime(titleHint).catch(() => null), scraperSearchTimeout, null)
          : null;

      if (isAlPrefixed || /^\d+$/.test(id)) {
        // 1. Fetch rich metadata from AniList (fast ~250ms, no rate limit) with bounded Jikan fallback
        let aniRes = alIdHint > 0 && !isAlPrefixed
          ? await anilistService.getAnimeFullDetails(`al-${alIdHint}`).catch(() => null)
          : await anilistService.getAnimeFullDetails(id).catch(() => null);
        if (aniRes?.anime && titleHint && !hintsShareRoot(titleHint, aniRes.anime)) {
          const titleResolved = await anilistService.getAnimeFullDetails(titleHint).catch(() => null);
          if (titleResolved?.anime && hintsShareRoot(titleHint, titleResolved.anime)) {
            aniRes = titleResolved;
          }
        }
        if (aniRes && aniRes.anime) {
          catalogData = aniRes.anime;
          characters = aniRes.characters || [];
          related = aniRes.related || [];
          jikanRecommendations = aniRes.recommendations || [];
          aniPictures = aniRes.pictures || [];
          if (aniRes.sourceManga) {
            catalogData.sourceManga = aniRes.sourceManga;
          }
        }
        if (!catalogData) {
          const fbRes = await raceTimeout(
            fetchFallbackAnimeFullDetails(id, titleHint).catch(() => null),
            3200,
            null,
          );
          if (fbRes?.anime) {
            catalogData = fbRes.anime;
            if (characters.length === 0) characters = fbRes.characters || [];
            if (related.length === 0) related = fbRes.related || [];
            if (jikanRecommendations.length === 0) jikanRecommendations = fbRes.recommendations || [];
            if (aniPictures.length === 0) aniPictures = fbRes.pictures || [];
            if (fbRes.sourceManga && !catalogData.sourceManga) {
              catalogData.sourceManga = fbRes.sourceManga;
            }
          }
        }
        const effectiveMalLookup = !isAlPrefixed ? id : (catalogData?.mal_id && /^\d+$/.test(String(catalogData.mal_id)) ? String(catalogData.mal_id) : "");
        if (effectiveMalLookup && !isJikanCircuitOpen() && (!catalogData || jikanRecommendations.length === 0 || (characters.length === 0 && related.length === 0))) {
          const jEnrich = await raceTimeout(fetchJikanFullEnrichment(effectiveMalLookup).catch(() => null), 1800, null);
          if (jEnrich) {
            if (!catalogData && jEnrich.anime && (!titleHint || hintsShareRoot(titleHint, jEnrich.anime))) {
              catalogData = jEnrich.anime;
            }
            if (characters.length === 0 && jEnrich.characters.length > 0) characters = jEnrich.characters;
            if (related.length === 0 && jEnrich.related.length > 0) related = jEnrich.related;
            if (jikanRecommendations.length === 0 && jEnrich.recommendations.length > 0) jikanRecommendations = jEnrich.recommendations;
            if (catalogData && !catalogData.sourceManga && jEnrich.sourceManga) {
              catalogData.sourceManga = jEnrich.sourceManga;
            }
          }
        }

        if (catalogData) {
          const enCandidate = catalogData.title_english || "";
          const romajiCandidate = catalogData.title || "";
          const synonyms: string[] = Array.isArray(catalogData.title_synonyms) ? catalogData.title_synonyms : [];
          requestedSeasonNum =
            extractSeasonNumFromText(romajiCandidate) ||
            extractSeasonNumFromText(enCandidate) ||
            extractSeasonNumFromText(slugHint);

          // Romaji-first matching aligns much more accurately with Arabic scraping sites (Shingeki no Kyojin, Kimetsu no Yaiba, One Piece, Naruto)
          pushCandidateTitle(romajiCandidate);
          pushCandidateTitle(enCandidate);
          for (const syn of synonyms.slice(0, 3)) pushCandidateTitle(syn);

          if (!isMetaOnly && !slugHint) {
            const catalogIsMovie = String(catalogData.type || "").toUpperCase() === "MOVIE";
            const preSearchedSlug = parallelSlugSearchPromise ? await parallelSlugSearchPromise : null;
            const slugMatchesMovieMismatch =
              preSearchedSlug &&
              /(?:^|-)movie(?:$|-)|(?:^|-)film(?:$|-)/i.test(preSearchedSlug) &&
              !catalogIsMovie;
            if (preSearchedSlug && !slugMatchesMovieMismatch) {
              animelekId = preSearchedSlug;
              matchedOkanimeSlug = preSearchedSlug;
            } else {
              const slugResults = await Promise.all(
                candidateTitles.slice(0, 3).map((cand) =>
                  raceTimeout(scraper.searchAnime(cand).catch(() => null), scraperSearchTimeout, null),
                ),
              );
              const validMatch = slugResults.find((matchedSlug) => {
                if (!matchedSlug) return false;
                const slugLooksLikeMovie = /(?:^|-)movie(?:$|-)|(?:^|-)film(?:$|-)/i.test(matchedSlug);
                return !(slugLooksLikeMovie && !catalogIsMovie);
              });
              if (validMatch) {
                animelekId = validMatch;
                matchedOkanimeSlug = validMatch;
              }
            }
          }
        }
      } else if (id.startsWith("search-")) {
        const titleQuery = decodeURIComponent(id.replace("search-", "")).trim();
        requestedSeasonNum = extractSeasonNumFromText(titleQuery);
        pushCandidateTitle(titleQuery);

        const buildSearchVariants = (raw: string): string[] => {
          const out: string[] = [];
          const seen = new Set<string>();
          const add = (v: string) => {
            const clean = v.replace(/\s+/g, " ").trim();
            const key = clean.toLowerCase();
            if (clean.length >= 2 && !seen.has(key)) {
              seen.add(key);
              out.push(clean);
            }
          };
          add(raw);
          // Collapse duplicated season suffix like "Da Wang Rao Ming 3 Season 3" -> "Da Wang Rao Ming 3"
          const noDupSeason = raw.replace(/\s+(\d+)\s+(?:season|s)\s+\1\b/i, " $1").trim();
          if (noDupSeason !== raw) add(noDupSeason);
          // Strip trailing "Season N", "Part N", "Cour N", "S N"
          const strippedSeason = raw
            .replace(/\s*[-:]?\s*(?:season|part|cour|s)\s*\d+\b.*$/i, "")
            .replace(/\s*\b(?:2nd|3rd|4th|5th|6th)\s+season\b.*$/i, "")
            .replace(/\s*\b(?:ii|iii|iv|v)\b\s*$/i, "")
            .trim();
          if (strippedSeason) add(strippedSeason);
          // Strip trailing standalone season digit like "Da Wang Rao Ming 3" -> "Da Wang Rao Ming"
          const strippedBase = strippedSeason.replace(/\s+\d+\s*$/, "").trim();
          if (strippedBase && strippedBase !== strippedSeason) add(strippedBase);
          // Collapse spaced Pinyin syllables (e.g. "Da Wang Rao Ming" -> "Dawang Raoming")
          const tokens = (strippedBase || strippedSeason).split(/\s+/).filter(Boolean);
          if (tokens.length >= 4 && tokens.length <= 6 && tokens.length % 2 === 0 && tokens.every((t) => /^[a-z]{2,5}$/i.test(t))) {
            const paired: string[] = [];
            for (let i = 0; i < tokens.length; i += 2) {
              paired.push(tokens[i] + tokens[i + 1].toLowerCase());
            }
            add(paired.join(" "));
          }
          return out;
        };

        const queryVariants = buildSearchVariants(titleQuery);
        for (const v of queryVariants) pushCandidateTitle(v);

        const [searchedId, firstAniRes] = await Promise.all([
          isMetaOnly ? Promise.resolve(null) : raceTimeout(scraper.searchAnime(titleQuery).catch(() => null), scraperSearchTimeout, null),
          anilistService.getAnimeFullDetails(queryVariants[0] || titleQuery).catch(() => null),
        ]);
        let aniRes = firstAniRes;

        if (!aniRes?.anime && queryVariants.length > 1) {
          for (const altQuery of queryVariants.slice(1)) {
            aniRes = await anilistService.getAnimeFullDetails(altQuery).catch(() => null);
            if (aniRes?.anime) break;
          }
        }

        if (searchedId) {
          animelekId = searchedId;
          matchedOkanimeSlug = searchedId;
        }
        if (aniRes && aniRes.anime) {
          catalogData = aniRes.anime;
          characters = aniRes.characters || [];
          related = aniRes.related || [];
          jikanRecommendations = aniRes.recommendations || [];
          aniPictures = aniRes.pictures || [];
          if (aniRes.sourceManga) {
            catalogData.sourceManga = aniRes.sourceManga;
          }
        }
        if (!catalogData) {
          for (const qv of queryVariants.slice(0, 3)) {
            const fbRes = await raceTimeout(
              fetchFallbackAnimeFullDetails(qv, qv).catch(() => null),
              2600,
              null,
            );
            if (fbRes?.anime) {
              catalogData = fbRes.anime;
              if (characters.length === 0) characters = fbRes.characters || [];
              if (related.length === 0) related = fbRes.related || [];
              if (aniPictures.length === 0) aniPictures = fbRes.pictures || [];
              break;
            }
          }
        }
        if (!catalogData || jikanRecommendations.length === 0 || (characters.length === 0 && related.length === 0)) {
          for (const qv of queryVariants.slice(0, 2)) {
            const jEnrich = await fetchJikanFullEnrichment(qv).catch(() => null);
            if (jEnrich) {
              if (!catalogData && jEnrich.anime) catalogData = jEnrich.anime;
              if (characters.length === 0 && jEnrich.characters.length > 0) characters = jEnrich.characters;
              if (related.length === 0 && jEnrich.related.length > 0) related = jEnrich.related;
              if (jikanRecommendations.length === 0 && jEnrich.recommendations.length > 0) jikanRecommendations = jEnrich.recommendations;
              if (catalogData && !catalogData.sourceManga && jEnrich.sourceManga) {
                catalogData.sourceManga = jEnrich.sourceManga;
              }
              if (catalogData) break;
            }
          }
        }
        if (catalogData) {
          pushCandidateTitle(catalogData.title);
          pushCandidateTitle(catalogData.title_english);
          if (!isMetaOnly && !searchedId && candidateTitles.length > 0) {
            const retryResults = await Promise.all(
              candidateTitles.slice(0, 3).map((cand) =>
                raceTimeout(scraper.searchAnime(cand).catch(() => null), scraperSearchTimeout, null),
              ),
            );
            const retrySlug = retryResults.find(Boolean);
            if (retrySlug) {
              animelekId = retrySlug;
              matchedOkanimeSlug = retrySlug;
            }
          }
        }
      } else {
        // Direct slug from OkAnime / AnimeDar or recent episodes
        requestedSeasonNum = extractSeasonNumFromText(decodeURIComponent(id));
        pushCandidateTitle(decodeURIComponent(id).replace(/-/g, " "));
      }

      // 2. Scrape real Arabic series/episodes/seasons from OkAnime + multi-source fallbacks (Anime4up / MySeed) + Dubbed (SpacePowerFan / EgyDead)
      let data: any = null;
      const isDirectDubbedSource =
        animelekId.startsWith("spf__") ||
        animelekId.startsWith("egy__") ||
        animelekId.startsWith("mp__") ||
        animelekId.startsWith("sd__");
      if (!isMetaOnly) {
        try {
          if (parallelScrapePromise && animelekId === slugHint) {
            data = await parallelScrapePromise;
          } else if (animelekId && animelekId !== "random" && !/^\d+$/.test(animelekId) && !/^al-\d+$/i.test(animelekId)) {
            const detailKey = `route_scrape_v2:${animelekId}:s${requestedSeasonNum || "auto"}`;
            let p = inFlightAnimeDetails.get(detailKey);
            if (!p) {
              p = raceTimeout(
                scraper.getAnimeDetails(animelekId, requestedSeasonNum),
                isDirectDubbedSource ? 4200 : scraperDetailsTimeout,
                null
              ).finally(() => inFlightAnimeDetails.delete(detailKey));
              inFlightAnimeDetails.set(detailKey, p);
            }
            data = await p;
          }
        } catch (e) {
          console.log(`[getAnimeDetails] Scraper fallback for ${animelekId}`);
        }
      }

      // If OkAnime failed, returned 0 episodes, has episode gaps, or returned fewer episodes than aired catalog count, pull full episode list from Anime4up / MySeed
      const scrapedEpsArr: any[] = Array.isArray(data?.episodes) ? data.episodes : [];
      const scrapedEpsCount = scrapedEpsArr.length;
      const maxScrapedEp = scrapedEpsArr.reduce((m, ep) => {
        const n = parseInt(String(ep?.num ?? 0), 10);
        return Number.isFinite(n) && n > m ? n : m;
      }, 0);
      const hasEpisodeGaps = maxScrapedEp > scrapedEpsCount + 5;
      const expectedAiredForCheck = Number(catalogData?.episodes || catalogData?.nextAiringEpisode?.episode || 0);
      const needsMultiSourceBackfill =
        !isMetaOnly &&
        !isDirectDubbedSource &&
        candidateTitles.length > 0 &&
        (
          !data ||
          scrapedEpsCount === 0 ||
          hasEpisodeGaps ||
          (expectedAiredForCheck >= 12 && scrapedEpsCount < Math.floor(expectedAiredForCheck * 0.55))
        );

      if (needsMultiSourceBackfill) {
        const multiData = await raceTimeout(
          scraper.getFallbackAnimeDetailsFromSources(candidateTitles, requestedSeasonNum).catch(() => null),
          2600,
          null
        );
        if (multiData && Array.isArray(multiData.episodes) && multiData.episodes.length > scrapedEpsCount) {
          if (data) {
            data.episodes = multiData.episodes;
            if (multiData.seasonsList?.length) {
              data.seasonsList = multiData.seasonsList;
            }
          } else {
            data = multiData;
          }
        }
      }

      // If we got scraped data (e.g. direct slug or spf__/egy__ dubbed show) without AniList metadata yet, match AniList + Jikan fallback by clean title / candidate titles
      let isFranchiseOnlyMatch = false;
      const explicitCardTitle = titleHint || (data?.title ? cleanAnimeTitle(data.title) : "");
      const hasLookupTitle = Boolean((data?.title && String(data.title).trim()) || candidateTitles.length > 0);
      if (!catalogData && hasLookupTitle && (data || isDirectDubbedSource)) {
        const lookupCandidates = Array.from(
          new Set(
            [
              data?.title ? cleanAnimeTitle(data.title) : "",
              data?.rawTitle ? cleanAnimeTitle(data.rawTitle) : "",
              ...candidateTitles.map((c) => cleanAnimeTitle(c) || c),
            ].filter((c) => c && c.length >= 2 && c.toLowerCase() !== "anime"),
          ),
        );
        const stripFranchiseQ = (s: string) =>
          cleanAnimeTitle(
            String(s || "")
              .replace(/\b(?:season|part|cour)\s*\d+\b/gi, "")
              .replace(/\b\d+(?:st|nd|rd|th)\s*season\b/gi, "")
              .replace(/[:\-–]\s*.+$/, "")
              .replace(/\s+/g, " ")
              .trim(),
          );
        const cleanQueryTitle = lookupCandidates[0] || (data?.title ? cleanAnimeTitle(data.title) || data.title : "");
        let aniRes = cleanQueryTitle && !isAniListOnCooldown()
          ? await raceTimeout(anilistService.getAnimeFullDetails(cleanQueryTitle).catch(() => null), 2400, null)
          : null;
        if (!aniRes && !isAniListOnCooldown() && !isDirectDubbedSource && lookupCandidates.length > 1) {
          for (const altQ of lookupCandidates.slice(1, 3)) {
            aniRes = await raceTimeout(anilistService.getAnimeFullDetails(altQ).catch(() => null), 2000, null);
            if (aniRes?.anime) break;
          }
        }
        if (!aniRes?.anime && !isAniListOnCooldown() && !isDirectDubbedSource) {
          const franchiseQ = stripFranchiseQ(cleanQueryTitle);
          if (franchiseQ && franchiseQ.length >= 3 && franchiseQ !== cleanQueryTitle) {
            const franchiseRes = await raceTimeout(anilistService.getAnimeFullDetails(franchiseQ).catch(() => null), 2000, null);
            if (franchiseRes?.anime) {
              aniRes = franchiseRes;
              isFranchiseOnlyMatch = true;
            }
          }
        }
        if (!aniRes?.anime && cleanQueryTitle) {
          aniRes = await raceTimeout(
            fetchFallbackAnimeFullDetails(cleanQueryTitle, cleanQueryTitle).catch(() => null),
            2000,
            null,
          );
        }
        if (aniRes && aniRes.anime) {
          catalogData = aniRes.anime;
          characters = aniRes.characters || [];
          related = aniRes.related || [];
          jikanRecommendations = aniRes.recommendations || [];
          aniPictures = aniRes.pictures || [];
          if (aniRes.sourceManga) {
            catalogData.sourceManga = aniRes.sourceManga;
          }
          if (isFranchiseOnlyMatch && requestedSeasonNum && requestedSeasonNum > 1) {
            const fMalId = catalogData.mal_id ? String(catalogData.mal_id) : "";
            const fAniId = catalogData.anilist_id ? Number(catalogData.anilist_id) : 0;
            const alreadyInRel = related.some(
              (r: any) => (fMalId && String(r.mal_id) === fMalId) || (fAniId && Number(r.anilistId) === fAniId),
            );
            if (!alreadyInRel) {
              related.unshift({
                relation: "Prequel",
                name: catalogData.title_english || catalogData.title || "Season 1",
                romajiTitle: catalogData.title || "",
                englishTitle: catalogData.title_english || "",
                mal_id: fMalId || (fAniId ? `al-${fAniId}` : undefined),
                anilistId: fAniId || undefined,
                type: catalogData.type || "TV",
                format: catalogData.type || "TV",
                episodes: catalogData.episodes || undefined,
                posterUrl: catalogData.images?.jpg?.large_image_url || catalogData.images?.jpg?.image_url || "",
                year: catalogData.year || "",
              });
            }
          }
        }
        const jLookupKey = String(catalogData?.mal_id || cleanQueryTitle || "").trim();
        if (jLookupKey && !isJikanCircuitOpen() && (!catalogData || jikanRecommendations.length === 0 || (characters.length === 0 && related.length === 0))) {
          const jEnrich = await raceTimeout(fetchJikanFullEnrichment(jLookupKey).catch(() => null), 1800, null);
          if (jEnrich) {
            if (!catalogData && jEnrich.anime) catalogData = jEnrich.anime;
            if (characters.length === 0 && jEnrich.characters.length > 0) characters = jEnrich.characters;
            if (related.length === 0 && jEnrich.related.length > 0) related = jEnrich.related;
            if (jikanRecommendations.length === 0 && jEnrich.recommendations.length > 0) jikanRecommendations = jEnrich.recommendations;
            if (catalogData && !catalogData.sourceManga && jEnrich.sourceManga) {
              catalogData.sourceManga = jEnrich.sourceManga;
            }
          }
        }
      }

      const formatArabicSeason = (seasonRaw?: string, yearRaw?: number | string): string => {
        const yr = yearRaw && String(yearRaw) !== "غير معروف" ? String(yearRaw) : "";
        const sLower = String(seasonRaw || "").toLowerCase().trim();
        const seasonArMap: Record<string, string> = {
          winter: "شتاء",
          spring: "ربيع",
          summer: "صيف",
          fall: "خريف",
          autumn: "خريف",
        };
        if (seasonArMap[sLower]) {
          return yr ? `${seasonArMap[sLower]} ${yr}` : seasonArMap[sLower];
        }
        if (/شتاء|ربيع|صيف|خريف/.test(sLower)) {
          return String(seasonRaw);
        }
        return yr ? `عام ${yr}` : "غير محدد";
      };

      const normalizeArabicStatus = (rawStatus?: string): string => {
        const s = String(rawStatus || "").toLowerCase().trim();
        if (
          s.includes("finished") ||
          s.includes("complete") ||
          s.includes("مكتمل") ||
          s.includes("منتهي")
        ) {
          return "مكتمل";
        }
        if (
          s.includes("airing") ||
          s.includes("releasing") ||
          s.includes("now") ||
          s.includes("ongoing") ||
          s.includes("مستمر") ||
          s.includes("يعرض")
        ) {
          return "مستمر";
        }
        if (s.includes("not yet") || s.includes("upcoming") || s.includes("قادم")) {
          return "قادم";
        }
        return "مستمر";
      };

      // 3. Construct or enrich `data` with catalogData
      if (!data) {
        if (catalogData) {
          const yr = catalogData.year || undefined;
          const statusAr = normalizeArabicStatus(catalogData.status);
          const totalCatalogEps =
            statusAr === "قادم"
              ? 0
              : statusAr === "مستمر"
              ? Math.max(parseInt(catalogData.latestEpisode) || 1, 1)
              : Math.max(
                  parseInt(catalogData.latestEpisode) || 0,
                  parseInt(catalogData.episodes) || 0,
                  1
                );
          data = {
            _id: catalogData.mal_id?.toString() || id,
            title: catalogData.title_english || catalogData.title,
            englishTitle: catalogData.title_english || catalogData.title,
            posterUrl:
              catalogData.images?.jpg?.large_image_url ||
              catalogData.images?.jpg?.image_url,
            bannerUrl: catalogData.bannerUrl || "",
            description: catalogData.synopsis || "لا توجد قصة متاحة.",
            episodes: [],
            seasonsList: [],
            genres: catalogData.genres?.map((g: any) => g.name) || ["أكشن", "فانتازيا"],
            rating: catalogData.score || 8.0,
            status: statusAr,
            type: catalogData.type || "TV",
            episodesCount: totalCatalogEps,
            releaseYear: yr,
            season: formatArabicSeason(catalogData.season, yr),
            studio: catalogData.studios?.[0]?.name || "Studio",
            duration: catalogData.duration || "24 دقيقة",
          };
        } else {
          const curated = getCuratedAnimeById(id);
          if (curated && String(curated.title || "").trim()) {
            data = curated;
          }
        }
      }

      if (!data || !String(data.title || "").trim()) {
        res.setHeader("X-Hybrid-Fallback", "1");
        return res.status(200).json({ success: false, hybridFallback: true, message: "تعذر العثور على هذا الأنمي" });
      }

      if (data && catalogData) {
        const canonicalCatalogId =
          catalogData.canonicalId ||
          (/^\d+$/.test(String(catalogData.mal_id || "")) ? String(catalogData.mal_id) : catalogData.anilist_id ? `al-${catalogData.anilist_id}` : String(id));
        if (/^\d+$/.test(String(catalogData.mal_id || ""))) {
          data.malId = catalogData.mal_id.toString();
        }
        if (catalogData.anilist_id) {
          data.anilistId = catalogData.anilist_id;
        }
        if (/^\d+$/.test(id) || isAlPrefixed) {
          data._id = canonicalCatalogId;
        } else if (canonicalCatalogId) {
          data._id = canonicalCatalogId;
        }
        const catalogIsMovie = String(catalogData.type || "").toUpperCase() === "MOVIE";
        const resolvedOkSlug =
          matchedOkanimeSlug ||
          (!/^\d+$/.test(animelekId) && !/^al-\d+$/i.test(animelekId) && !animelekId.startsWith("search-") ? animelekId : undefined);
        data.okanimeSlug =
          resolvedOkSlug && !(!catalogIsMovie && /(?:^|-)movie(?:$|-)|(?:^|-)film(?:$|-)/i.test(resolvedOkSlug))
            ? resolvedOkSlug
            : undefined;
        data.romajiTitle = catalogData.title || data.romajiTitle || undefined;
        const rawResolvedCatTitle = catalogData.title_english || catalogData.title || data.title || "Anime";
        const safeCatalogTitle = !isGarbageAnimeBadgeTitle(rawResolvedCatTitle)
          ? cleanAnimeTitle(rawResolvedCatTitle) || rawResolvedCatTitle
          : "";
        const safeExplicitTitle = explicitCardTitle && !isGarbageAnimeBadgeTitle(explicitCardTitle) ? explicitCardTitle : "";
        const safeDataTitle = !isGarbageAnimeBadgeTitle(data.title) ? cleanAnimeTitle(data.title) || data.title : "";
        if (isFranchiseOnlyMatch && requestedSeasonNum && requestedSeasonNum > 1 && safeExplicitTitle) {
          data.title = safeExplicitTitle;
          data.englishTitle = safeExplicitTitle;
        } else if (/^\d+$/.test(id) || isAlPrefixed || !safeDataTitle || safeDataTitle === "Anime") {
          data.title = safeCatalogTitle || safeDataTitle || safeExplicitTitle || "Anime";
          data.englishTitle = data.title;
        } else {
          data.title = safeDataTitle || safeCatalogTitle;
          data.englishTitle = safeCatalogTitle || safeDataTitle;
        }
        data.posterUrl =
          catalogData.images?.jpg?.large_image_url ||
          catalogData.images?.jpg?.image_url ||
          data.posterUrl;
        if (catalogData.bannerUrl && catalogData.bannerUrl !== data.posterUrl) {
          data.bannerUrl = catalogData.bannerUrl;
        } else if (data.bannerUrl === data.posterUrl) {
          data.bannerUrl = "";
        }
        if (catalogData.sourceManga) {
          data.sourceManga = catalogData.sourceManga;
        }
        if (catalogData.score) {
          data.rating = catalogData.score;
        }
        if (catalogData.year) {
          data.releaseYear = catalogData.year;
        }
        data.season = formatArabicSeason(catalogData.season, catalogData.year || data.releaseYear);
        data.status = normalizeArabicStatus(catalogData.status || data.status);
        if (!data.studio || data.studio === "غير معروف") {
          data.studio = catalogData.studios?.[0]?.name || "Studio";
        }
        if (
          (!data.description ||
            data.description.length < 25 ||
            data.description.includes("جاري تحديث")) &&
          catalogData.synopsis
        ) {
          data.description = catalogData.synopsis;
        }
      } else if (data) {
        data.status = normalizeArabicStatus(data.status);
        if (matchedOkanimeSlug && !data.okanimeSlug) {
          data.okanimeSlug = matchedOkanimeSlug;
        }
      }

      // 4. Populate and complete episodes so long-running anime (e.g. One Piece 1..1180) have all aired episodes without gaps
      // IMPORTANT: Never use planned total (12/24/25) to fabricate un-aired future episodes for ongoing anime!
      if (data) {
        if (!Array.isArray(data.episodes)) data.episodes = [];
        const hasRealScrapedBeforeCheck = data.episodes.length > 0;
        const isUpcomingRaw =
          data.status === "قادم" ||
          /not yet|upcoming|قادم/i.test(String(catalogData?.status || ""));
        const isUpcoming = isUpcomingRaw && !hasRealScrapedBeforeCheck;

        if (isUpcomingRaw && hasRealScrapedBeforeCheck) {
          data.status = "مستمر";
        }

        if (isUpcoming) {
          data.episodes = [];
          data.episodesCount = parseInt(catalogData?.episodes) || 0;
        } else {
          const numericId = catalogData?.mal_id?.toString() || (/^\d+$/.test(id) ? id : String(data._id || "21"));
          const epSlugPrefix = data.okanimeSlug || numericId;
          const isOngoing =
            data.status === "مستمر" ||
            Boolean(catalogData?.airing) ||
            /currently airing|releasing|مستمر/i.test(String(catalogData?.status || ""));

          const maxRealEpNum = data.episodes.reduce(
            (m: number, ep: any) => Math.max(m, parseInt(ep?.num, 10) || 0),
            0,
          );
          const hasRealScrapedEps = data.episodes.length > 0 && maxRealEpNum > 0;
          const airedCatalogCount = isOngoing
            ? hasRealScrapedEps
              ? Math.max(maxRealEpNum, parseInt(catalogData?.latestEpisode) || 0)
              : parseInt(catalogData?.latestEpisode) || 1
            : Math.max(
                parseInt(catalogData?.latestEpisode) || 0,
                parseInt(catalogData?.episodes) || 0,
              );

          const targetCount = Math.min(
            isOngoing
              ? hasRealScrapedEps
                ? Math.max(maxRealEpNum, airedCatalogCount, data.episodes.length, 1)
                : Math.max(airedCatalogCount, 1)
              : Math.max(maxRealEpNum, airedCatalogCount, data.episodes.length, parseInt(data.episodesCount) || 0, 1),
            1500,
          );

          // If ongoing anime had extra placeholder episodes beyond what actually aired, trim them
          if (isOngoing && !hasRealScrapedEps && airedCatalogCount > 0 && data.episodes.length > targetCount) {
            data.episodes = data.episodes.filter(
              (ep: any) => (parseInt(ep.num, 10) || 0) <= targetCount
            );
          }

          if (data.episodes.length < targetCount || maxRealEpNum > data.episodes.length) {
            const existingByNum = new Map<number, any>();
            data.episodes.forEach((ep: any) => {
              const n = parseInt(ep.num, 10);
              if (n && !existingByNum.has(n)) existingByNum.set(n, ep);
            });

            const completeEps = [];
            for (let i = 1; i <= targetCount; i++) {
              if (existingByNum.has(i)) {
                completeEps.push(existingByNum.get(i));
              } else {
                completeEps.push({
                  id: data.okanimeSlug ? `${epSlugPrefix}__ep__${i}` : `${numericId}-episode-${i}`,
                  num: i.toString(),
                  title: `الحلقة ${i}`,
                  link: data.okanimeSlug
                    ? `${getPrimarySourceOrigin('okanime', 'https://ww3.okanime.xyz')}/episode/${epSlugPrefix}-episode-${i}`
                    : `/anime/${numericId}/episode/${i}`,
                  seasonNumber: requestedSeasonNum || 1,
                });
              }
            }
            data.episodes = completeEps;
          }
        }
      }

      // Ensure accurate sorting and deduplication for the episodes lists with zero gaps/overlaps
      if (data) {
        if (!data.episodes) data.episodes = [];
        const seenNums = new Set<string>();
        data.episodes = data.episodes.filter((ep: any) => {
          if (!ep || (!ep.id && !ep.num)) return false;
          const numKey = `${ep.seasonNumber || 1}-${ep.num || ep.id}`;
          if (seenNums.has(numKey)) return false;
          seenNums.add(numKey);
          return true;
        });

        data.episodes.sort(
          (a: any, b: any) => (parseInt(a.num, 10) || 0) - (parseInt(b.num, 10) || 0),
        );
        if (data.status !== "قادم") {
          data.episodesCount = data.episodes.length;
        }
      }

      if (data?.title) {
        const cleanedFinalTitle = cleanAnimeTitle(data.title);
        if (cleanedFinalTitle && cleanedFinalTitle !== "Anime" && !isGarbageAnimeBadgeTitle(cleanedFinalTitle)) {
          data.title = cleanedFinalTitle;
        } else if (data.englishTitle && !isGarbageAnimeBadgeTitle(data.englishTitle)) {
          data.title = cleanAnimeTitle(data.englishTitle) || data.englishTitle;
        } else if (data.okanimeSlug) {
          data.title = cleanAnimeTitle(data.okanimeSlug.replace(/-/g, " ")) || data.okanimeSlug.replace(/-/g, " ");
        }
      }
      data.characters = characters.slice(0, 100);
      data.related = related.sort((a, b) => (Number(a.mal_id) || 0) - (Number(b.mal_id) || 0));
      data.relatedGraphVersion = 3;
      data.catalogSchemaVersion = 13;
      if (isDirectDubbedSource) {
        data.isDubbed = true;
      }
      data.jikanRecommendations = jikanRecommendations;
      if (aniPictures.length > 0) {
        data.pictures = aniPictures;
        if (!data.bannerUrl || data.bannerUrl === data.posterUrl) {
          const altWide = aniPictures.find((p) => p && p !== data.posterUrl);
          if (altWide) data.bannerUrl = altWide;
        }
      } else if (data) {
        data.pictures = [data.posterUrl, data.bannerUrl].filter(Boolean);
      }

      if (data) {
        const rawGenres =
          Array.isArray(data.genres) && data.genres.length > 0
            ? data.genres
            : catalogData?.genres || ["أكشن", "فانتازيا"];
        data.genres = translateGenresListToArabic(rawGenres);
      }

      if (data && data.description) {
        data.description = data.description
          .replace(/<[^>]*>/g, " ")
          .replace(/\[Written by MAL Rewrite\]/gi, "")
          .replace(/\(Source:.*?\)/gi, "")
          .replace(/\s+/g, " ")
          .trim();

        if (needsArabicTranslation(data.description)) {
          translateDescriptionInBackground(req.params.id, data.description);
        }
      }

      if (data) {
        if (isMetaOnly) {
          data.isPartialMeta = true;
          const metaTtlMs = catalogData?.isFromBackupProvider ? 15 * 60 * 1000 : 30 * 60 * 1000;
          await serverCache.set(`anime-meta-v1-${id}`, data, metaTtlMs);
        } else {
          const cacheTtlMs = catalogData?.isFromBackupProvider ? 20 * 60 * 1000 : 12 * 60 * 60 * 1000;
          const resolvedKeyId = data._id && data._id !== "random" ? String(data._id) : id;
          if (resolvedKeyId && resolvedKeyId !== "random") {
            await serverCache.set(
              `anime-details-v16-${resolvedKeyId}`,
              data,
              cacheTtlMs,
            );
          }
          const requestParamId = req.params.id;
          if (requestParamId && requestParamId !== "random" && requestParamId !== resolvedKeyId) {
            await serverCache.set(
              `anime-details-v15-${requestParamId}`,
              data,
              cacheTtlMs,
            );
          }
          if (data.malId && String(data.malId) !== resolvedKeyId) {
            await serverCache.set(
              `anime-details-v15-${data.malId}`,
              data,
              cacheTtlMs,
            );
          }
        }
      }

      res.json({ success: true, ...(isMetaOnly ? { partial: true } : {}), resolvedId: data?._id || id, data });
    } catch (error) {
      console.warn("API Warning details:", error);
      res.status(500).json({ success: false, message: "فشل في جلب التفاصيل." });
    }
  }),
);

router.get(
  "/anime/search",
  handleAsync(async (req: Request, res: Response) => {
    try {
      const {
        q,
        genres,
        min_score,
        status,
        page = 1,
        order_by,
        sort,
        year,
      } = req.query;

      if (IS_EXTERNAL_FETCH_DISABLED) {
        const queryStr = ((q as string) || "").toLowerCase().trim();
        const genresParam = (genres as string) || "";
        const selectedGenreIds = genresParam ? genresParam.split(",").map(Number).filter(Boolean) : [];
        const minScore = parseFloat((min_score as string) || "0");
        const statusParam = ((status as string) || "").toLowerCase();
        const yearParam = (year as string) || "";
        const orderByParam = (order_by as string) || "";
        const sortParam = (sort as string) || "desc";

        const selectedGenreNamesAr = selectedGenreIds
          .map((id) => CURATED_GENRES_LIST.find((g) => g.mal_id === id)?.nameAr)
          .filter(Boolean) as string[];

        const filtered = CURATED_ANIME_LIST.filter((a) => {
          if (queryStr) {
            const matchesQuery =
              a.title.toLowerCase().includes(queryStr) ||
              a.title_english.toLowerCase().includes(queryStr) ||
              a.synopsis.toLowerCase().includes(queryStr) ||
              a.genres.some((g) => g.includes(queryStr));
            if (!matchesQuery) return false;
          }
          if (selectedGenreNamesAr.length > 0) {
            const hasGenre = selectedGenreNamesAr.some((gAr) =>
              a.genres.some((ag) => ag.includes(gAr) || gAr.includes(ag))
            );
            if (!hasGenre) return false;
          }
          if (minScore > 0 && a.rating < minScore) return false;
          if (statusParam === "airing" && a.status !== "مستمر") return false;
          if (statusParam === "complete" && a.status !== "مكتمل") return false;
          if (yearParam && a.releaseYear !== yearParam) return false;
          return true;
        });

        if (orderByParam === "score" || orderByParam === "popularity") {
          filtered.sort((a, b) => (sortParam === "asc" ? a.rating - b.rating : b.rating - a.rating));
        } else if (orderByParam === "title") {
          filtered.sort((a, b) =>
            sortParam === "asc" ? a.title.localeCompare(b.title) : b.title.localeCompare(a.title)
          );
        } else if (orderByParam === "start_date") {
          filtered.sort((a, b) =>
            sortParam === "asc"
              ? Number(a.releaseYear) - Number(b.releaseYear)
              : Number(b.releaseYear) - Number(a.releaseYear)
          );
        }

        const results = filtered.map((a) => ({
          _id: a.mal_id.toString(),
          title: a.title_english || a.title,
          posterUrl: a.posterUrl,
          rating: a.rating,
          genres: a.genres,
          status: a.status,
          episodesCount: a.episodes || 12,
        }));
        return res.json({
          success: true,
          data: results,
          pagination: { has_next_page: false, current_page: 1 },
        });
      }
      let resolvedQuery = "";
      if (q) {
        resolvedQuery = await smartQueryTranslator(q as string);
      }

      const genresParam = (genres as string) || "";
      const genreTokens = genresParam
        ? genresParam.split(",").map((t) => t.trim()).filter(Boolean)
        : [];
      const splitGenres = splitAniListGenresAndTags(genreTokens);

      // Primary: Fast AniList GraphQL Search
      try {
        const aniSearch = await anilistService.searchAnime({
          q: resolvedQuery || (q as string),
          genres: splitGenres.genreIn,
          tags: splitGenres.tagIn,
          minScore: min_score ? parseFloat(min_score as string) : undefined,
          status: status as string,
          year: year ? Number(year) : undefined,
          orderBy: order_by as string,
          sort: sort as string,
          page: Number(page) || 1,
        });

        if (aniSearch && aniSearch.data && aniSearch.data.length > 0) {
          const results = aniSearch.data.map((anime: any) => ({
            _id: anime.canonicalId || anime.mal_id.toString(),
            anilistId: anime.anilist_id || undefined,
            title: anime.title_english || anime.title,
            posterUrl:
              anime.images?.jpg?.large_image_url || anime.images?.jpg?.image_url,
            rating: anime.score || 0,
            genres: anime.genres?.map((g: any) => g.name) || [],
            status:
              anime.status === "Finished Airing"
                ? "مكتمل"
                : anime.status === "Currently Airing"
                  ? "مستمر"
                  : "قادم",
            type: anime.type || "TV",
            season: anime.season || null,
            releaseYear: anime.year ? String(anime.year) : null,
            episodesCount: anime.episodes || null,
          }));

          return res.json({
            success: true,
            data: results,
            pagination: {
              has_next_page: aniSearch.hasNextPage,
              current_page: aniSearch.currentPage,
            },
          });
        }
      } catch (aniErr) {
        console.warn("AniList search fallback to Jikan:", aniErr);
      }

      // Secondary Fallback: Jikan API
      let url = `https://api.jikan.moe/v4/anime?page=${page}&sfw=true`;

      if (resolvedQuery) {
        url += `&q=${encodeURIComponent(resolvedQuery)}`;
      }
      if (splitGenres.malIds.length > 0) url += `&genres=${splitGenres.malIds.join(",")}`;
      else if (genres) url += `&genres=${genres}`;
      if (min_score) url += `&min_score=${min_score}`;
      if (status) url += `&status=${status}`;
      if (order_by) url += `&order_by=${order_by}`;
      if (sort) url += `&sort=${sort}`;
      if (year) {
        url += `&start_date=${year}-01-01&end_date=${year}-12-31`;
      }

      const data = await fetchJikan(url);

      const results = (data.data || []).map((anime: any) => ({
        _id: anime.mal_id.toString(),
        title: anime.title_english || anime.title,
        posterUrl:
          anime.images?.jpg?.large_image_url || anime.images?.jpg?.image_url,
        rating: anime.score || 0,
        genres: anime.genres?.map((g: any) => g.name) || [],
        status:
          anime.status === "Finished Airing"
            ? "مكتمل"
            : anime.status === "Currently Airing"
              ? "مستمر"
              : "قادم",
        type: anime.type || "TV",
        season: anime.season || null,
        releaseYear: (anime.year || anime.aired?.prop?.from?.year)
          ? String(anime.year || anime.aired?.prop?.from?.year)
          : null,
        episodesCount: anime.episodes || null,
      }));

      res.json({ success: true, data: results, pagination: data.pagination });
    } catch (error) {
      console.warn("API Search notice:", error);
      res.status(500).json({ success: false, message: "فشل في البحث." });
    }
  }),
);

// مسار لجلب التصنيفات
router.get(
  "/anime/genres",
  handleAsync(async (req: Request, res: Response) => {
    try {
      return res.json({ success: true, data: CURATED_GENRES_LIST });
    } catch (error) {
      res
        .status(500)
        .json({ success: false, message: "فشل في جلب التصنيفات." });
    }
  }),
);

// مسار لجلب أنميات موسم محدد مع التحديث الأسبوعي والتخزين المؤقت
router.get(
  "/anime/season",
  handleAsync(async (req: Request, res: Response) => {
    if (IS_EXTERNAL_FETCH_DISABLED) {
      const { year, season } = req.query;
      return res.json({
        success: true,
        data: getCuratedSeasonAnime(season as string, year as string),
      });
    }
    try {
      const { year, season } = req.query;
      let url = "";
      let cacheKey = "";

      if (year && season) {
        url = `https://api.jikan.moe/v4/seasons/${year}/${season}`;
        cacheKey = `season-v5-${year}-${season}`;
      } else {
        url = `https://api.jikan.moe/v4/seasons/now`;
        const currentYear = new Date().getFullYear();
        const oneJan = new Date(currentYear, 0, 1);
        const numberOfDays = Math.floor(
          (Date.now() - oneJan.getTime()) / (24 * 60 * 60 * 1000),
        );
        const resultWeek = Math.ceil((numberOfDays + oneJan.getDay() + 1) / 7);
        cacheKey = `season-now-v5-${currentYear}-W${resultWeek}`;
      }

      const cached = await serverCache.get<any>(cacheKey);
      if (cached !== null && Array.isArray(cached) && cached.length >= 6) {
        return res.json({ success: true, data: cached });
      }

      let rawList: any[] = [];
      let isFromLiveSource = false;
      try {
        rawList = await anilistService.getSeasonAnime(
          season as string | undefined,
          year ? Number(year) : undefined,
          30
        );
        if (rawList && rawList.length > 0) isFromLiveSource = true;
      } catch {}

      if (!rawList || rawList.length === 0) {
        const data = await fetchJikan(url);
        rawList = data.data || [];
        if (rawList.length >= 6) isFromLiveSource = true;
      }

      const results = (rawList || [])
        .filter((anime: any) =>
          anime &&
          String(anime.type || anime.format || "").toUpperCase() !== "MUSIC" &&
          !isNonAnimeMediaMatch({
            countryOfOrigin: anime.countryOfOrigin,
            format: anime.format || anime.type,
            title: anime.title || anime.title_english || "",
            slug: anime.slug || "",
          })
        )
        .map((anime: any) => ({
          _id: anime.canonicalId || anime.mal_id.toString(),
          anilistId: anime.anilist_id || undefined,
          title: anime.title || anime.title_english,
          romajiTitle: anime.title || undefined,
          englishTitle: anime.title_english || undefined,
          posterUrl:
            anime.images?.jpg?.large_image_url || anime.images?.jpg?.image_url,
          bannerUrl: anime.bannerUrl || anime.bannerImage || "",
          rating: anime.score || 0,
          season: anime.season ? String(anime.season).toLowerCase() : undefined,
          releaseYear: anime.year || anime.seasonYear ? String(anime.year || anime.seasonYear) : undefined,
          genres: anime.genres?.map((g: any) => g.name) || [],
          status:
            anime.status === "Finished Airing"
              ? "مكتمل"
              : anime.status === "Currently Airing"
                ? "مستمر"
                : "قادم",
        }));

      if (isFromLiveSource && results.length >= 6) {
        await serverCache.set(cacheKey, results, 7 * 24 * 60 * 60 * 1000);
      }

      res.json({ success: true, data: results.length > 0 ? results : getCuratedSeasonAnime(season as string, year as string) });
    } catch (error) {
      console.warn("API warning season details:", error);
      res.json({
        success: true,
        data: getCuratedSeasonAnime(req.query.season as string, req.query.year as string),
      });
    }
  }),
);

// مسار لجلب مواعيد الحلقات عبر AniList + Jikan مع التخزين المؤقت وحماية من الـ 429
router.get(
  "/anime/jikan-schedule",
  handleAsync(async (req: Request, res: Response) => {
    const day = ((req.query.day as string) || "sunday").toLowerCase();
    const bypass = req.query.bypass === "true";
    if (IS_EXTERNAL_FETCH_DISABLED) {
      const filtered = CURATED_ANIME_LIST.filter(
        (a) => a.broadcastDay === day
      );
      const list = (filtered.length > 0 ? filtered : CURATED_ANIME_LIST).map(
        (a, idx) => ({
          mal_id: a.mal_id,
          title: a.title_english || a.title,
          title_english: a.title_english || a.title,
          images: {
            jpg: {
              large_image_url: a.posterUrl,
              image_url: a.posterUrl,
            },
          },
          score: a.rating,
          episodes: a.episodes,
          year: Number(a.releaseYear) || 2025,
          broadcast: { time: `${17 + (idx % 6)}:00`, day: a.broadcastDay },
          genres: a.genres.map((g) => ({ name: g })),
          studios: [{ name: "Studio MAPPA / Ufotable" }],
          synopsis: a.synopsis,
        })
      );
      return res.json({ success: true, data: list });
    }
    try {
      const cacheKey = `schedule_okanime_hybrid_v2_${day}`;
      if (!bypass) {
        const cached = await serverCache.get<any[]>(cacheKey);
        if (cached && Array.isArray(cached) && cached.length > 0) {
          return res.json({ success: true, data: cached });
        }
      } else {
        await serverCache.delete(cacheKey);
      }

      const weekMap = await scraper.getScheduleByDayMap(bypass).catch(() => ({} as Record<string, any[]>));
      let scheduleList: any[] =
        weekMap && Array.isArray(weekMap[day]) && weekMap[day].length > 0
          ? weekMap[day]
          : [];

      if (!scheduleList || scheduleList.length === 0) {
        scheduleList = await anilistService.getScheduleByDay(day).catch(() => []);
      }
      if (!scheduleList || scheduleList.length === 0) {
        const url = `https://api.jikan.moe/v4/schedules?filter=${day}&limit=20`;
        const data = await fetchJikan(url);
        scheduleList = data.data || [];
      }

      if (scheduleList && scheduleList.length > 0) {
        await serverCache.set(cacheKey, scheduleList, 2 * 60 * 60 * 1000);
      }

      res.json({ success: true, data: scheduleList });
    } catch (error) {
      console.warn("Schedule fetch warning:", error);
      res
        .status(500)
        .json({ success: false, message: "فشل في جلب جدول المواعيد." });
    }
  }),
);

const CHARACTER_DESC_CLEAN = (raw?: string | null) =>
  String(raw || "")
    .replace(/~!.*?!~/gs, "")
    .replace(/__+/g, "")
    .replace(/\*\*+/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\r?\n{3,}/g, "\n\n")
    .trim();

let inFlightGlobalCharRanks: Promise<Record<string, number>> | null = null;

async function getGlobalCharacterRankMap(): Promise<Record<string, number>> {
  const cacheKey = "global_char_rank_map_v1";
  const cached = await serverCache.get<Record<string, number>>(cacheKey);
  if (cached && Object.keys(cached).length > 0) {
    return cached;
  }

  if (!inFlightGlobalCharRanks) {
    inFlightGlobalCharRanks = (async () => {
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
        const aniRes = await fetch("https://graphql.anilist.co", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ query: gql }),
          signal: AbortSignal.timeout(6500),
        });
        if (aniRes.ok) {
          const json = await aniRes.json();
          const buckets = [
            json?.data?.p1?.characters || [],
            json?.data?.p2?.characters || [],
            json?.data?.p3?.characters || [],
            json?.data?.p4?.characters || [],
          ];
          let currentRank = 1;
          for (const bucket of buckets) {
            for (const ch of bucket) {
              if (ch?.id && !rankMap[String(ch.id)]) {
                rankMap[String(ch.id)] = currentRank;
              }
              currentRank += 1;
            }
          }
        }
      } catch {}

      if (Object.keys(rankMap).length > 0) {
        await serverCache.set(cacheKey, rankMap, 12 * 60 * 60 * 1000);
      }
      return rankMap;
    })().finally(() => {
      inFlightGlobalCharRanks = null;
    });
  }

  return inFlightGlobalCharRanks;
}

function mapAniListCharacterRich(
  ch: any,
  globalRank: number | null,
  maxAboutLen = 650,
) {
  const edges = Array.isArray(ch?.media?.edges) ? ch.media.edges : [];
  const animeEdges = edges.filter((e: any) => e?.node?.type === "ANIME");
  const topEdge = animeEdges[0] || edges[0];
  const primaryAnime = animeEdges[0]?.node || null;

  const seenVaIds = new Set<string>();
  const voiceActors: any[] = [];
  for (const edge of edges) {
    const vas = Array.isArray(edge?.voiceActors) ? edge.voiceActors : [];
    for (const va of vas) {
      const vaKey = String(va?.id || va?.name?.full || "").trim();
      if (!vaKey || seenVaIds.has(vaKey)) continue;
      seenVaIds.add(vaKey);
      voiceActors.push({
        id: va?.id ? String(va.id) : vaKey,
        name: va?.name?.full || "",
        nativeName: va?.name?.native || "",
        imageUrl: va?.image?.large || "",
      });
      if (voiceActors.length >= 6) break;
    }
    if (voiceActors.length >= 6) break;
  }

  const seenAppearances = new Set<string>();
  const appearances = edges
    .filter((e: any) => e?.node?.id)
    .map((e: any) => {
      const node = e.node;
      const mediaType: "ANIME" | "MANGA" = node.type === "MANGA" ? "MANGA" : "ANIME";
      const targetId =
        mediaType === "ANIME"
          ? node.idMal
            ? String(node.idMal)
            : `al-${node.id}`
          : `al-${node.id}`;
      const dedupeKey = `${mediaType}:${targetId}`;
      if (seenAppearances.has(dedupeKey)) return null;
      seenAppearances.add(dedupeKey);
      return {
        id: targetId,
        anilistId: String(node.id),
        malId: node.idMal ? String(node.idMal) : null,
        mediaType,
        title: node.title?.english || node.title?.romaji || "",
        posterUrl: node.coverImage?.extraLarge || node.coverImage?.large || "",
        rating: node.averageScore ? Number((node.averageScore / 10).toFixed(1)) : 0,
        format: node.format || (mediaType === "MANGA" ? "MANGA" : "TV"),
        year: node.seasonYear || node.startDate?.year || null,
        role: e.characterRole === "MAIN" ? "بطل رئيسي" : "شخصية محورية",
      };
    })
    .filter(Boolean);

  const cleanDesc = CHARACTER_DESC_CLEAN(ch?.description);
  const primaryVA = voiceActors[0] || null;

  return {
    id: String(ch.id),
    rank: globalRank,
    globalRank,
    name: ch.name?.full || "Unknown",
    nativeName: ch.name?.native || "",
    imageUrl: ch.image?.large || "",
    favorites: ch.favourites || 0,
    gender: ch.gender || "",
    age: ch.age || "",
    bloodType: ch.bloodType || "",
    role: topEdge?.characterRole === "MAIN" ? "بطل رئيسي" : "شخصية محورية",
    about: maxAboutLen > 0 ? cleanDesc.slice(0, maxAboutLen) : cleanDesc,
    voiceActor: primaryVA,
    voiceActors,
    anime: primaryAnime
      ? {
          id: primaryAnime.idMal ? String(primaryAnime.idMal) : `al-${primaryAnime.id}`,
          title: primaryAnime.title?.english || primaryAnime.title?.romaji || "",
          posterUrl: primaryAnime.coverImage?.extraLarge || primaryAnime.coverImage?.large || "",
          rating: primaryAnime.averageScore ? Number((primaryAnime.averageScore / 10).toFixed(1)) : 0,
          type: primaryAnime.format || "TV",
          year: primaryAnime.seasonYear || null,
        }
      : null,
    appearances,
  };
}

router.get(
  "/anime/characters",
  handleAsync(async (req: Request, res: Response) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const rawSearch = ((req.query.q as string) || "").trim();
    const filter = ((req.query.filter as string) || "all").trim().toLowerCase();
    const bypass = req.query.bypass === "true";
    const searchQuery =
      rawSearch && /[\u0600-\u06FF]/.test(rawSearch)
        ? await raceTimeout(smartQueryTranslator(rawSearch), 2200, rawSearch).catch(() => rawSearch)
        : rawSearch;
    const cacheKey = `top_characters_v3_${filter}_p${page}_q${searchQuery || "all"}`;

    try {
      if (!bypass) {
        const cached = await serverCache.get<{ items: any[]; hasNextPage: boolean }>(cacheKey);
        if (cached && Array.isArray(cached.items) && cached.items.length > 0) {
          return res.json({ success: true, hasNextPage: cached.hasNextPage, data: cached.items });
        }
      }

      let flight = inFlightCharacters.get(cacheKey);
      if (!flight) {
        flight = (async (): Promise<any[]> => {
          const perPage = filter === "all" ? 30 : 40;
          const gqlQuery = `
            query ($page: Int, $perPage: Int, $search: String) {
              Page(page: $page, perPage: $perPage) {
                pageInfo {
                  hasNextPage
                }
                characters(sort: [FAVOURITES_DESC], search: $search) {
                  id
                  name {
                    full
                    native
                  }
                  image {
                    large
                  }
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
                        name {
                          full
                          native
                        }
                        image {
                          large
                        }
                      }
                      node {
                        id
                        idMal
                        type
                        title {
                          english
                          romaji
                        }
                        coverImage {
                          extraLarge
                          large
                        }
                        averageScore
                        format
                        seasonYear
                        startDate {
                          year
                        }
                      }
                    }
                  }
                }
              }
            }
          `;

          const variables: Record<string, any> = { page, perPage };
          if (searchQuery) {
            variables.search = searchQuery;
          }

          try {
            const [aniRes, rankMap] = await Promise.all([
              fetch("https://graphql.anilist.co", {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Accept: "application/json",
                },
                body: JSON.stringify({ query: gqlQuery, variables }),
                signal: AbortSignal.timeout(4800),
              }),
              searchQuery ? getGlobalCharacterRankMap().catch(() => ({} as Record<string, number>)) : Promise.resolve({} as Record<string, number>),
            ]);

            if (aniRes.ok) {
              const json = await aniRes.json();
              const pageData = json?.data?.Page;
              const chars = pageData?.characters || [];
              const hasNextPage = Boolean(pageData?.pageInfo?.hasNextPage);
              if (chars.length > 0) {
                let mapped = chars.map((ch: any, idx: number) => {
                  const trueRank = searchQuery
                    ? (rankMap[String(ch.id)] ?? null)
                    : filter === "all"
                    ? (page - 1) * 30 + idx + 1
                    : (rankMap[String(ch.id)] ?? (page - 1) * 40 + idx + 1);
                  return mapAniListCharacterRich(ch, trueRank, 650);
                });

                if (filter === "manga") {
                  const mangaOnly = mapped.filter((c: any) =>
                    Array.isArray(c.appearances) &&
                    c.appearances.some((a: any) => a.mediaType === "MANGA"),
                  );
                  if (mangaOnly.length > 0) mapped = mangaOnly;
                } else if (filter === "main") {
                  const mainOnly = mapped.filter((c: any) => c.role === "بطل رئيسي");
                  if (mainOnly.length > 0) mapped = mainOnly;
                }

                await serverCache.set(cacheKey, { items: mapped, hasNextPage }, 12 * 60 * 60 * 1000);
                (mapped as any).__hasNextPage = hasNextPage;
                return mapped;
              }
            }
          } catch {}

          // Jikan fallback
          const jikanUrl = searchQuery
            ? `https://api.jikan.moe/v4/characters?q=${encodeURIComponent(searchQuery)}&order_by=favorites&sort=desc&limit=25&page=${page}`
            : `https://api.jikan.moe/v4/top/characters?page=${page}&limit=25`;
          const jikanData = await fetchJikan(jikanUrl);
          const fallbackHasNext = Boolean(jikanData?.pagination?.has_next_page);
          const fallbackChars = (jikanData?.data || []).map((ch: any, idx: number) => ({
            id: String(ch.mal_id),
            rank: searchQuery ? null : (page - 1) * 25 + idx + 1,
            globalRank: searchQuery ? null : (page - 1) * 25 + idx + 1,
            name: ch.name || "Unknown",
            nativeName: ch.name_kanji || "",
            imageUrl: ch.images?.jpg?.image_url || "",
            favorites: ch.favorites || 0,
            gender: "",
            age: "",
            bloodType: "",
            role: "شخصية محورية",
            about: CHARACTER_DESC_CLEAN(ch.about).slice(0, 650),
            voiceActor: null,
            voiceActors: [],
            anime: null,
            appearances: [],
          }));

          if (fallbackChars.length > 0) {
            await serverCache.set(
              cacheKey,
              { items: fallbackChars, hasNextPage: fallbackHasNext },
              12 * 60 * 60 * 1000,
            );
          }
          (fallbackChars as any).__hasNextPage = fallbackHasNext;
          return fallbackChars;
        })().finally(() => {
          inFlightCharacters.delete(cacheKey);
        });
        inFlightCharacters.set(cacheKey, flight);
      }

      const result = await flight;
      const hasNextPage = Boolean((result as any)?.__hasNextPage);
      return res.json({ success: true, hasNextPage, data: result });
    } catch (error) {
      console.warn("Characters API warning:", error);
      return res.json({ success: true, hasNextPage: false, data: [] });
    }
  }),
);

router.get(
  "/anime/character",
  handleAsync(async (req: Request, res: Response) => {
    const rawId = String(req.query.id || "").trim();
    const rawName = String(req.query.name || "").trim();
    const numericId = /^\d+$/.test(rawId) ? Number(rawId) : null;
    if (!numericId && !rawName) {
      return res.status(400).json({ success: false, message: "Character id or name is required." });
    }

    const cacheKey = `single_character_v3_${numericId || rawName.toLowerCase()}`;
    try {
      const cached = await serverCache.get<any>(cacheKey);
      if (cached) {
        return res.json({ success: true, data: cached });
      }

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

      const [rankMap, aniChar] = await Promise.all([
        getGlobalCharacterRankMap().catch(() => ({} as Record<string, number>)),
        (async () => {
          if (numericId) {
            const byIdRes = await fetch("https://graphql.anilist.co", {
              method: "POST",
              headers: { "Content-Type": "application/json", Accept: "application/json" },
              body: JSON.stringify({
                query: `query ($id: Int) { Character(id: $id) { ${charFields} } }`,
                variables: { id: numericId },
              }),
              signal: AbortSignal.timeout(6000),
            });
            if (byIdRes.ok) {
              const j = await byIdRes.json();
              if (j?.data?.Character) return j.data.Character;
            }
          }
          if (rawName) {
            const byNameRes = await fetch("https://graphql.anilist.co", {
              method: "POST",
              headers: { "Content-Type": "application/json", Accept: "application/json" },
              body: JSON.stringify({
                query: `query ($search: String) { Character(search: $search, sort: [FAVOURITES_DESC]) { ${charFields} } }`,
                variables: { search: rawName },
              }),
              signal: AbortSignal.timeout(6000),
            });
            if (byNameRes.ok) {
              const j = await byNameRes.json();
              if (j?.data?.Character) return j.data.Character;
            }
          }
          return null;
        })().catch(() => null),
      ]);

      if (aniChar) {
        const globalRank = rankMap[String(aniChar.id)] ?? null;
        const enriched = mapAniListCharacterRich(aniChar, globalRank, 1600);
        if (enriched.about && needsArabicTranslation(enriched.about)) {
          enriched.about = await raceTimeout(
            translateToArabic(enriched.about),
            2800,
            enriched.about,
          ).catch(() => enriched.about);
        }
        await serverCache.set(cacheKey, enriched, 12 * 60 * 60 * 1000);
        return res.json({ success: true, data: enriched });
      }

      if (numericId) {
        const jikanData = await fetchJikan(`https://api.jikan.moe/v4/characters/${numericId}/full`).catch(() => null);
        const ch = jikanData?.data;
        if (ch) {
          const animeApps = Array.isArray(ch.anime)
            ? ch.anime.slice(0, 10).map((a: any) => ({
                id: String(a?.anime?.mal_id || ""),
                anilistId: null,
                malId: String(a?.anime?.mal_id || ""),
                mediaType: "ANIME" as const,
                title: a?.anime?.title || "",
                posterUrl: a?.anime?.images?.jpg?.image_url || "",
                rating: 0,
                format: "TV",
                year: null,
                role: a?.role === "Main" ? "بطل رئيسي" : "شخصية محورية",
              }))
            : [];
          const voiceActors = Array.isArray(ch.voices)
            ? ch.voices
                .filter((v: any) => String(v?.language || "").toLowerCase().includes("japanese"))
                .slice(0, 5)
                .map((v: any) => ({
                  id: String(v?.person?.mal_id || v?.person?.name || ""),
                  name: v?.person?.name || "",
                  nativeName: "",
                  imageUrl: v?.person?.images?.jpg?.image_url || "",
                }))
            : [];
          let aboutText = CHARACTER_DESC_CLEAN(ch.about).slice(0, 1600);
          if (aboutText && needsArabicTranslation(aboutText)) {
            aboutText = await raceTimeout(translateToArabic(aboutText), 2800, aboutText).catch(() => aboutText);
          }
          const mapped = {
            id: String(ch.mal_id),
            rank: null,
            globalRank: null,
            name: ch.name || rawName || "Unknown",
            nativeName: ch.name_kanji || "",
            imageUrl: ch.images?.jpg?.image_url || "",
            favorites: ch.favorites || 0,
            gender: "",
            age: "",
            bloodType: "",
            role: animeApps[0]?.role || "شخصية محورية",
            about: aboutText,
            voiceActor: voiceActors[0] || null,
            voiceActors,
            anime: animeApps[0]
              ? {
                  id: animeApps[0].id,
                  title: animeApps[0].title,
                  posterUrl: animeApps[0].posterUrl,
                  rating: 0,
                  type: "TV",
                  year: null,
                }
              : null,
            appearances: animeApps,
          };
          await serverCache.set(cacheKey, mapped, 12 * 60 * 60 * 1000);
          return res.json({ success: true, data: mapped });
        }
      }

      return res.status(404).json({ success: false, message: "Character not found" });
    } catch (error) {
      console.warn("Single Character API warning:", error);
      return res.status(500).json({ success: false, message: "Failed to fetch character details" });
    }
  }),
);

router.get(
  "/anime/character-pictures/:id",
  handleAsync(async (req: Request, res: Response) => {
    const rawId = String(req.params.id || "").trim();
    const charId = /^\d+$/.test(rawId) ? Number(rawId) : null;
    if (!charId) {
      return res.json({ success: true, pictures: [] });
    }
    const cacheKey = `char_pictures_v1_${charId}`;
    const cached = await serverCache.get<string[]>(cacheKey);
    if (Array.isArray(cached) && cached.length > 0) {
      return res.json({ success: true, pictures: cached });
    }

    const picSet = new Set<string>();
    try {
      const gql = `
        query ($id: Int) {
          Character(id: $id) {
            image { large }
            media(perPage: 6, sort: [POPULARITY_DESC]) {
              nodes {
                coverImage { extraLarge large }
              }
            }
          }
        }
      `;
      const aniRes = await fetch("https://graphql.anilist.co", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ query: gql, variables: { id: charId } }),
        signal: AbortSignal.timeout(4000),
      });
      if (aniRes.ok) {
        const j = await aniRes.json();
        const mainImg = j?.data?.Character?.image?.large;
        if (mainImg) picSet.add(mainImg);
        for (const n of j?.data?.Character?.media?.nodes || []) {
          const u = n?.coverImage?.extraLarge || n?.coverImage?.large;
          if (u) picSet.add(u);
        }
      }
    } catch {}

    try {
      const jikanPics = await fetchJikan(`https://api.jikan.moe/v4/characters/${charId}/pictures`).catch(() => null);
      for (const p of jikanPics?.data || []) {
        const u = p?.jpg?.image_url || p?.webp?.image_url;
        if (u) picSet.add(u);
      }
    } catch {}

    const pictures = Array.from(picSet).slice(0, 12);
    if (pictures.length > 0) {
      await serverCache.set(cacheKey, pictures, 24 * 60 * 60 * 1000);
    }
    return res.json({ success: true, pictures });
  }),
);

router.get(
  "/store/seasonal",
  handleAsync(async (req: Request, res: Response) => {
    try {
      const season = typeof req.query.season === "string" ? req.query.season : undefined;
      const year = req.query.year ? Number(req.query.year) : undefined;
      const feed = await anilistService.getSeasonalStoreFeed(season, year);
      return res.json({ success: true, data: feed });
    } catch (err: any) {
      console.warn("Seasonal store feed warning:", err?.message || err);
      return res.json({
        success: false,
        data: { seasonLabel: "الموسم الحالي", seasonKey: "CURRENT", year: new Date().getFullYear(), banners: [], avatars: [] },
      });
    }
  }),
);

router.get(
  "/anime/dubbed",
  handleAsync(async (req: Request, res: Response) => {
    const bypass = req.query.bypass === "true";
    const page = Math.max(1, parseInt(String(req.query.page || "1"), 10) || 1);
    const search = typeof req.query.q === "string" ? req.query.q : "";
    const { items, hasNext } = await scraper.getDubbedAnimeCatalog(page, search, bypass);
    res.json({
      success: true,
      page,
      hasNext,
      hasPrev: page > 1,
      data: items || [],
    });
  }),
);

export default router;

