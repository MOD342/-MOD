// Pure-JS Unified Title Matcher & Season/Episode Alignment Engine
// Compatible with Node.js Express, Cloudflare Workers (--platform=neutral), Browser Vite, and Capacitor APK.
// Never import Node built-ins (fs, net, dns, Buffer, crypto) or DOM/Capacitor packages here.

import { normalizeConfusableLatin } from '../utils/animeTitleCleaner';

export interface TitleFingerprint {
  raw: string;
  cleanQuery: string;
  normalized: string;
  latinOnly: string;
  baseTitle: string;
  tokens: string[];
  seasonNumber: number;
  partNumber: number;
  courNumber: number;
  isMovie: boolean;
  isOva: boolean;
  isSpecial: boolean;
  isDubbed: boolean;
  isRecap: boolean;
  sequelMarkers: string[];
}

export interface TitleMatchOptions {
  candidateSlug?: string;
  preferredSeasonNum?: number;
  preferDubbed?: boolean;
  isUpcoming?: boolean;
  targetYear?: number;
  candidateYear?: number;
  hasAlternativeSameStem?: boolean;
}

export interface RelationEpisodeEntry {
  relation?: string;
  relationType?: string;
  type?: string;
  format?: string;
  episodes?: number | null;
  year?: number | string | null;
  seasonYear?: number | null;
  mal_id?: number | string;
  anilistId?: number;
  name?: string;
  title?: string;
  englishTitle?: string;
  romajiTitle?: string;
}

const STOP_WORDS = new Set([
  'the',
  'a',
  'an',
  'of',
  'in',
  'on',
  'at',
  'to',
  'and',
  'or',
  'no',
  'wa',
  'ni',
  'ga',
  'wo',
  'de',
  'to',
  'tv',
  'sub',
  'dub',
  'dubbed',
  'anime',
  'manga',
  'manhwa',
  'manhua',
  'انمي',
  'أنمي',
  'مانجا',
  'مانهوا',
  'مترجم',
  'مترجمة',
  'مدبلج',
  'مدبلجة',
  'اون',
  'لاين',
  'كامل',
  'جميع',
  'حلقات',
]);

const SEQUEL_MARKERS = [
  'shippuuden',
  'shippuden',
  'boruto',
  'next generations',
  'brotherhood',
  'final season',
  'the final',
  'after story',
  'kai',
  'super',
  'gt',
  'reborn',
  'zero',
  'prequel',
  'sequel',
  'remake',
  'rebuild',
  'evolution',
  'revolution',
  'shin',
  'chronicles',
  'gaiden',
];

const ROMAN_MAP: Record<string, string> = {
  ii: '2',
  iii: '3',
  iv: '4',
  v: '5',
  vi: '6',
  vii: '7',
  viii: '8',
  ix: '9',
  x: '10',
  xi: '11',
  xii: '12',
};

const ARABIC_DIGIT_MAP: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
};

export function decodeHtmlEntitiesPure(text: string): string {
  return String(text || '')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#039;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&ndash;|&mdash;/gi, '-')
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 ? String.fromCharCode(code) : '';
    });
}

export function normalizeArabicText(raw: string): string {
  if (!raw) return '';
  return String(raw)
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[ىئ]/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ة/g, 'ه')
    .replace(/[٠-٩]/g, (d) => ARABIC_DIGIT_MAP[d] || d);
}

export function convertStandaloneRomanNumerals(raw: string): string {
  return String(raw || '').replace(
    /(?:^|[\s:(\[-])(ii|iii|iv|v|vi|vii|viii|ix|x|xi|xii)(?=$|[\s:)\]-])/gi,
    (full, rom) => {
      const rep = ROMAN_MAP[String(rom).toLowerCase()];
      if (!rep) return full;
      const prefix = full.slice(0, full.length - rom.length);
      return `${prefix}${rep}`;
    },
  );
}

export function extractSeasonAndPartFromTitle(raw: string): {
  seasonNumber: number;
  partNumber: number;
  courNumber: number;
} {
  const norm = normalizeArabicText(decodeHtmlEntitiesPure(raw || ''))
    .toLowerCase()
    .replace(/[’‘`´]/g, "'");

  let seasonNumber = 1;
  let partNumber = 1;
  let courNumber = 1;

  const sMatch =
    norm.match(/\b(?:season|s)\s*[-:#]?\s*(\d{1,2})\b/i) ||
    norm.match(/\b(\d{1,2})(?:st|nd|rd|th)\s+season\b/i) ||
    norm.match(/(?:الموسم|موسم)\s*(\d{1,2})\b/i);

  if (sMatch?.[1]) {
    const n = parseInt(sMatch[1], 10);
    if (Number.isFinite(n) && n >= 1 && n <= 25) seasonNumber = n;
  } else if (/\bsecond\s+season\b|الموسم\s+الثاني\b/i.test(norm)) {
    seasonNumber = 2;
  } else if (/\bthird\s+season\b|الموسم\s+الثالث\b/i.test(norm)) {
    seasonNumber = 3;
  } else if (/\bfourth\s+season\b|الموسم\s+الرابع\b/i.test(norm)) {
    seasonNumber = 4;
  } else if (/\bfifth\s+season\b|الموسم\s+الخامس\b/i.test(norm)) {
    seasonNumber = 5;
  } else if (/\bsixth\s+season\b|الموسم\s+السادس\b/i.test(norm)) {
    seasonNumber = 6;
  } else if (/\bfinal\s+season\b|الموسم\s+الاخير\b/i.test(norm)) {
    seasonNumber = 4;
  } else {
    const romanTail = norm.match(/(?:^|[\s:\-])(ii|iii|iv|v|vi)\s*$/i);
    if (romanTail?.[1]) {
      seasonNumber = parseInt(ROMAN_MAP[romanTail[1].toLowerCase()] || '1', 10) || 1;
    } else {
      const numericTail = norm.match(/\s+(\d)\s*$/);
      if (numericTail?.[1]) {
        const tailN = parseInt(numericTail[1], 10);
        if (tailN >= 2 && tailN <= 6) seasonNumber = tailN;
      }
    }
  }

  const pMatch =
    norm.match(/\b(?:part|p)\s*[-:#]?\s*(\d{1,2})\b/i) ||
    norm.match(/\b(\d{1,2})(?:st|nd|rd|th)\s+part\b/i) ||
    norm.match(/(?:الجزء|القسم)\s*(\d{1,2})\b/i);
  if (pMatch?.[1]) {
    const pn = parseInt(pMatch[1], 10);
    if (Number.isFinite(pn) && pn >= 1 && pn <= 20) partNumber = pn;
  } else if (/\bsecond\s+part\b|(?:الجزء|القسم)\s+الثاني\b/i.test(norm)) {
    partNumber = 2;
  } else if (/\bthird\s+part\b|(?:الجزء|القسم)\s+الثالث\b/i.test(norm)) {
    partNumber = 3;
  }

  const cMatch =
    norm.match(/\bcour\s*[-:#]?\s*(\d{1,2})\b/i) ||
    norm.match(/\b(\d{1,2})(?:st|nd|rd|th)\s+cour\b/i);
  if (cMatch?.[1]) {
    const cn = parseInt(cMatch[1], 10);
    if (Number.isFinite(cn) && cn >= 1 && cn <= 12) courNumber = cn;
  }

  // If query only mentions Part 2 / الجزء 2 without Season, reflect part if needed
  if (seasonNumber === 1 && partNumber > 1 && /(?:الجزء|part)\s*(?:2|الثاني)/i.test(norm) && !/season/i.test(norm)) {
    // keep seasonNumber=1 and partNumber=2 separately so Season 2 vs Season 1 Part 2 both match accurately
  }

  return { seasonNumber, partNumber, courNumber };
}

export function cleanSearchQueryUnified(title: string): string {
  const decoded = normalizeArabicText(normalizeConfusableLatin(decodeHtmlEntitiesPure(title || '')));
  return decoded
    .replace(/\(\s*(?:19|20)\d{2}\s*\)/g, ' ')
    .replace(/\[\s*(?:TV|ONA|OVA|Special|Movie|Dub|Dubbed|Sub|BD)\s*\]/gi, ' ')
    .replace(/\b(?:TV|ONA|OVA|Special|Movie|Dub|Dubbed|Sub)\b/gi, ' ')
    .replace(/(?:جميع\s*حلقات|اون\s*لاين|مترجمه?|مدبلجه?|انمي|فيلم|فلم|مانجا|مانهوا)/gi, ' ')
    .replace(/(?:الحلقه|حلقه)\s*\d+/gi, ' ')
    .replace(/(?:^|\s)و?الاخيره?(?=$|\s)/gi, ' ')
    .replace(/(?:الموسم|الجزء|القسم)\s*(?:\d+|الاول|الثاني|الثالث|الرابع|الخامس|السادس|الاخير)/gi, ' ')
    .replace(/[:\-–_\\/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeTitleForMatching(raw: string): string {
  const base = normalizeArabicText(normalizeConfusableLatin(decodeHtmlEntitiesPure(raw || '')))
    .replace(/[’‘`´]/g, "'")
    .replace(/[–—]/g, '-')
    .toLowerCase();
  const withArabicNums = convertStandaloneRomanNumerals(base);
  return withArabicNums
    .replace(/\(\s*(?:19|20)\d{2}\s*\)/g, ' ')
    .replace(/(?:جميع\s*حلقات|اون\s*لاين|مترجمه?|مدبلجه?|انمي|مانجا|مانهوا)/gi, ' ')
    .replace(/(?:^|\s)و?الاخيره?(?=$|\s)/gi, ' ')
    .replace(/[^a-z0-9\u0600-\u06FF\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractTitleFingerprint(raw: string): TitleFingerprint {
  const safeRaw = String(raw || '');
  const cleanQuery = cleanSearchQueryUnified(safeRaw);
  const normalized = normalizeTitleForMatching(safeRaw);
  const { seasonNumber, partNumber, courNumber } = extractSeasonAndPartFromTitle(safeRaw);

  const baseTitle = normalizeTitleForMatching(
    cleanQuery
      .replace(/\b(?:season|part|cour|s)\s*\d+\b/gi, ' ')
      .replace(/\b\d+(?:st|nd|rd|th)\s+(?:season|part|cour)\b/gi, ' ')
      .replace(/\b(?:second|third|fourth|fifth|final)\s+season\b/gi, ' ')
      .replace(/\b(?:ii|iii|iv|v|vi|vii|viii)\b/gi, ' '),
  );

  const latinOnly = baseTitle
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const tokens = normalized
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));

  const lowerRaw = normalizeArabicText(safeRaw).toLowerCase();
  const isMovie = /\b(?:movie|film)\b|فيلم|فلم/i.test(lowerRaw);
  const isOva = /\b(?:ova|ona|oad)\b|اوفا/i.test(lowerRaw);
  const isSpecial = /\b(?:special|sp|episode of|heart of gold|heroines)\b|خاصه|حلقات خاصه/i.test(lowerRaw);
  const isDubbed = /\bdub(?:bed)?\b|مدبلج/i.test(lowerRaw);
  const isRecap = /\b(?:recap|summary|omnibus)\b|ملخص/i.test(lowerRaw);

  const sequelMarkers: string[] = [];
  for (const marker of SEQUEL_MARKERS) {
    const re = marker.includes(' ')
      ? new RegExp(marker.replace(/\s+/g, '\\s+'), 'i')
      : new RegExp(`(?:^|[^a-z0-9])${marker}(?:[^a-z0-9]|$)`, 'i');
    if (re.test(lowerRaw) || re.test(normalized)) {
      sequelMarkers.push(marker);
    }
  }

  return {
    raw: safeRaw,
    cleanQuery,
    normalized,
    latinOnly,
    baseTitle: baseTitle || normalized,
    tokens,
    seasonNumber,
    partNumber,
    courNumber,
    isMovie,
    isOva,
    isSpecial,
    isDubbed,
    isRecap,
    sequelMarkers,
  };
}

export function diceBigramsSimilarity(a: string, b: string): number {
  const s1 = a.replace(/\s+/g, ' ').trim();
  const s2 = b.replace(/\s+/g, ' ').trim();
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 1;
  if (s1.length < 2 || s2.length < 2) return 0;

  const bigrams = new Map<string, number>();
  for (let i = 0; i < s1.length - 1; i++) {
    const bg = s1.slice(i, i + 2);
    bigrams.set(bg, (bigrams.get(bg) || 0) + 1);
  }
  let intersections = 0;
  for (let i = 0; i < s2.length - 1; i++) {
    const bg = s2.slice(i, i + 2);
    const count = bigrams.get(bg) || 0;
    if (count > 0) {
      intersections++;
      bigrams.set(bg, count - 1);
    }
  }
  return (2 * intersections) / (s1.length - 1 + (s2.length - 1));
}

function scorePair(
  qFp: TitleFingerprint,
  cFp: TitleFingerprint,
  cSlugClean: string,
  options: TitleMatchOptions,
): number {
  if (!qFp.normalized || !cFp.normalized) return -100;

  let score = 0;
  const qNorm = qFp.normalized;
  const cNorm = cFp.normalized;
  const qBase = qFp.baseTitle;
  const cBase = cFp.baseTitle;

  if (qNorm === cNorm || (cSlugClean && qNorm === cSlugClean)) {
    score += 130;
  } else if (qBase && cBase && qBase === cBase) {
    score += 105;
  } else if (
    qFp.latinOnly &&
    cFp.latinOnly &&
    qFp.latinOnly.length >= 3 &&
    qFp.latinOnly === cFp.latinOnly
  ) {
    score += 105;
  } else if (
    (cNorm.startsWith(qNorm) && qNorm.length >= 3) ||
    (qNorm.startsWith(cNorm) && cNorm.length >= 3) ||
    (cBase.startsWith(qBase) && qBase.length >= 4) ||
    (cSlugClean && qBase.length >= 4 && cSlugClean.startsWith(qBase))
  ) {
    score += 78;
  } else if (
    (qNorm.length >= 3 && (cNorm.includes(qNorm) || (cSlugClean && cSlugClean.includes(qNorm)))) ||
    (cNorm.length >= 3 && qNorm.includes(cNorm)) ||
    (qBase.length >= 4 && cBase.includes(qBase))
  ) {
    score += 52 - Math.min(24, Math.abs(cBase.length - qBase.length));
  }

  // Token overlap + fuzzy bigram similarity
  const cAllTokens = Array.from(
    new Set([...cFp.tokens, ...(cSlugClean ? cSlugClean.split(/\s+/).filter((w) => w.length >= 2 && !STOP_WORDS.has(w)) : [])]),
  );

  if (qFp.tokens.length > 0 && cAllTokens.length > 0) {
    let exactTokenMatches = 0;
    for (const qt of qFp.tokens) {
      if (cAllTokens.includes(qt)) {
        exactTokenMatches += 1;
      } else if (qt.length >= 4 && cAllTokens.some((ct) => ct.length >= 4 && (ct.startsWith(qt) || qt.startsWith(ct)))) {
        exactTokenMatches += 0.7;
      }
    }
    const overlapRatio = exactTokenMatches / Math.max(qFp.tokens.length, cAllTokens.length);
    const recallRatio = exactTokenMatches / qFp.tokens.length;
    if (exactTokenMatches === 0 && score < 40) {
      return -120;
    }
    score += Math.round(overlapRatio * 55 + recallRatio * 20);
    if (recallRatio < 0.45 && score < 60) {
      score -= 85;
    }
  }

  const dice = diceBigramsSimilarity(qBase || qNorm, cBase || cNorm);
  if (dice >= 0.55) {
    score += Math.round((dice - 0.5) * 40);
  }

  // Season alignment
  const wantedSeason = Math.max(1, Number(options.preferredSeasonNum) || qFp.seasonNumber || 1);
  if (wantedSeason > 1) {
    if (cFp.seasonNumber === wantedSeason) {
      score += 42;
    } else if (cFp.seasonNumber === 1) {
      // Allow slight base-season candidate when source groups all episodes under one entry
      score -= 18;
    } else {
      score -= 65;
    }
  } else if (cFp.seasonNumber > 1) {
    score -= 58;
  }

  // Part / Cour alignment
  if (qFp.partNumber > 1 || cFp.partNumber > 1) {
    if (qFp.partNumber === cFp.partNumber) score += 32;
    else score -= 65;
  }
  if (qFp.courNumber > 1 || cFp.courNumber > 1) {
    if (qFp.courNumber === cFp.courNumber) score += 28;
    else score -= 55;
  }

  // Sequel / Spin-off marker protection (prevents Naruto picking Shippuden or Boruto)
  for (const cm of cFp.sequelMarkers) {
    if (!qFp.sequelMarkers.includes(cm)) {
      score -= 140;
    }
  }

  // Format alignment (Movie / OVA / Special / Recap / Dub)
  const preferDub = Boolean(options.preferDubbed || qFp.isDubbed);
  if (preferDub && cFp.isDubbed) score += 30;
  if (!preferDub && cFp.isDubbed) score -= 85;

  if (cFp.isMovie && !qFp.isMovie) score -= 140;
  if (cFp.isOva && !qFp.isOva) score -= 120;
  if (cFp.isSpecial && !qFp.isSpecial) score -= 110;
  if (cFp.isRecap && !qFp.isRecap) score -= 95;

  if (options.isUpcoming) score -= 35;

  if (options.hasAlternativeSameStem) {
    const qStrippedThe = qBase.replace(/^the\s+/, '').trim();
    const cStrippedThe = cBase.replace(/^the\s+/, '').trim();
    const qStartsThe = /^the\s+/.test(qBase);
    const cStartsThe = /^the\s+/.test(cBase);
    if (qStrippedThe && qStrippedThe === cStrippedThe && qStartsThe !== cStartsThe) {
      score -= 140;
    }
  }

  if (
    options.targetYear &&
    options.candidateYear &&
    options.targetYear > 1960 &&
    options.candidateYear > 1960
  ) {
    const diff = Math.abs(options.targetYear - options.candidateYear);
    if (diff === 0) score += 14;
    else if (diff === 1) score += 6;
    else if (diff >= 10 && wantedSeason === 1) score -= 120;
    else if (diff >= 5 && wantedSeason === 1) score -= 80;
    else if (diff >= 3 && wantedSeason === 1) score -= 35;
  }

  return score;
}

/**
 * Scores a candidate title against one or more query variations (English, Romaji, Synonyms).
 * Returns canonical score where >0 is viable, >=45 is reliable match, >=110 is high confidence.
 */
export function scoreTitleCandidateUnified(
  queries: string | string[],
  candidateTitle: string,
  options: TitleMatchOptions = {},
): number {
  const queryList = (Array.isArray(queries) ? queries : [queries])
    .map((q) => String(q || '').trim())
    .filter((q) => q.length >= 2);
  if (queryList.length === 0 || !candidateTitle) return -100;

  let decodedSlug = '';
  if (options.candidateSlug) {
    try {
      decodedSlug = decodeURIComponent(options.candidateSlug);
    } catch {
      decodedSlug = options.candidateSlug;
    }
    decodedSlug = decodedSlug
      .replace(/^(?:انمي|فيلم|انمى|anime)[_-]+/i, '')
      .replace(/[-_]+/g, ' ')
      .trim();
  }

  const cCombined = decodedSlug
    ? `${candidateTitle} ${decodedSlug}`
    : candidateTitle;
  const cFp = extractTitleFingerprint(cCombined);
  const cSlugClean = normalizeTitleForMatching(decodedSlug);

  let best = -999;
  for (const q of queryList) {
    const qFp = extractTitleFingerprint(q);
    const sc = scorePair(qFp, cFp, cSlugClean, options);
    if (sc > best) best = sc;
  }
  return best;
}

export function pickBestTitleMatch<T extends { title: string; slug?: string; isUpcoming?: boolean; year?: number }>(
  queries: string | string[],
  candidates: T[],
  options: Omit<TitleMatchOptions, 'candidateSlug' | 'isUpcoming' | 'candidateYear'> & { minScore?: number } = {},
): { item: T | null; score: number } {
  if (!Array.isArray(candidates) || candidates.length === 0) {
    return { item: null, score: -999 };
  }
  const minScore = options.minScore ?? 45;
  let bestItem: T | null = null;
  let bestScore = -999;

  for (const item of candidates) {
    const score = scoreTitleCandidateUnified(queries, item.title || item.slug || '', {
      ...options,
      candidateSlug: item.slug,
      isUpcoming: item.isUpcoming,
      candidateYear: item.year,
    });
    if (score > bestScore) {
      bestScore = score;
      bestItem = item;
    }
  }

  if (!bestItem || bestScore < minScore) {
    return { item: null, score: bestScore };
  }
  return { item: bestItem, score: bestScore };
}

/**
 * Computes preceding episode offset across AniList PREQUEL chains so sources
 * combining multiple seasons under a single anime page match the right episode number.
 */
export function computePrequelCumulativeOffset(
  relations: RelationEpisodeEntry[] | null | undefined,
  options: { currentSeasonNumber?: number } = {},
): { prequelCount: number; precedingEpisodes: number; seasonNumberEstimate: number } {
  if (!Array.isArray(relations) || relations.length === 0) {
    const fallbackSeason = Math.max(1, Number(options.currentSeasonNumber) || 1);
    return { prequelCount: 0, precedingEpisodes: 0, seasonNumberEstimate: fallbackSeason };
  }

  const seenIds = new Set<string>();
  const prequels: RelationEpisodeEntry[] = [];

  for (const rel of relations) {
    if (!rel) continue;
    const label = String(rel.relation || rel.relationType || '').trim().toLowerCase();
    if (label !== 'prequel' && label !== 'parent' && label !== 'parent story') continue;

    const format = String(rel.format || rel.type || 'TV').toUpperCase();
    if (format && format !== 'TV' && format !== 'TV_SHORT' && format !== 'ONA') continue;

    const uid = String(rel.mal_id || rel.anilistId || rel.name || rel.title || '').trim();
    if (!uid || seenIds.has(uid)) continue;
    seenIds.add(uid);
    prequels.push(rel);
  }

  let precedingEpisodes = 0;
  for (const p of prequels) {
    const epCount = Number(p.episodes || 0);
    if (Number.isFinite(epCount) && epCount > 0 && epCount < 1500) {
      precedingEpisodes += epCount;
    }
  }

  const prequelCount = prequels.length;
  const seasonNumberEstimate = Math.max(
    Number(options.currentSeasonNumber) || 1,
    prequelCount + 1,
  );

  return {
    prequelCount,
    precedingEpisodes,
    seasonNumberEstimate,
  };
}

/**
 * Generates ordered episode numbers to attempt against upstream scrapers:
 * 1) Direct season-relative episode number (e.g. "3")
 * 2) Cumulative offset episode number (e.g. "27" if Season 1 had 24 eps and source merged S1+S2)
 */
export function buildEpisodeLookupCandidates(
  episodeNum: string | number,
  options: { precedingEpisodes?: number; extraOffsets?: number[] } = {},
): string[] {
  const cleanNum = parseInt(String(episodeNum || '1'), 10);
  if (!Number.isFinite(cleanNum) || cleanNum <= 0) {
    return [String(episodeNum || '1').trim() || '1'];
  }

  const out: string[] = [String(cleanNum)];
  const offset = Number(options.precedingEpisodes || 0);
  if (Number.isFinite(offset) && offset > 0 && offset < 2500) {
    const cumulative = String(cleanNum + offset);
    if (!out.includes(cumulative)) out.push(cumulative);
  }
  if (Array.isArray(options.extraOffsets)) {
    for (const off of options.extraOffsets) {
      if (Number.isFinite(off) && off > 0 && off < 2500) {
        const alt = String(cleanNum + off);
        if (!out.includes(alt)) out.push(alt);
      }
    }
  }
  return out;
}
