/**
 * Platform-neutral coordination helpers for anime identity verification,
 * episode-number safety across multi-season sources, and balanced
 * watch/download server coverage across Browser, Express, APK, and Workers.
 */

export interface CoordinatedServerItem {
  serverName: string;
  url: string;
  type: 'iframe' | 'direct' | 'hls' | string;
  quality?: '1080p' | '720p' | '480p' | 'auto' | 'multi' | string;
  category?: 'watch' | 'download' | string;
}

const TITLE_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'into', 'that', 'this', 'are', 'was',
  'of', 'in', 'to', 'on', 'at', 'by', 'as', 'is', 'it', 'be', 'or', 'an', 'my', 'me',
  'no', 'wa', 'ga', 'ni', 'de', 'wo', 'ka', 'na', 'sa', 'yo', 'ne', 'he', 'to',
  'season', 'part', 'cour', 'movie', 'film', 'ova', 'ona', 'special', 'specials',
  'tv', 'anime', 'dubbed', 'subbed', 'arc', 'chapter', 'episode', 'ep',
  'series', 'version', 'edition', 'recap', 'extra',
  'انمي', 'أنمي', 'مترجم', 'مدبلج', 'الموسم', 'الجزء', 'الحلقة', 'فيلم', 'اوفا', 'أوفا', 'خاصة',
]);

const GENERIC_WEAK_TOKENS = new Set([
  'one', 'two', 'new', 'big', 'bad', 'red', 'blue', 'black', 'white', 'dark',
  'star', 'stars', 'hero', 'king', 'queen', 'lord', 'god', 'girl', 'girls',
  'boy', 'boys', 'man', 'men', 'world', 'life', 'love', 'time', 'day', 'days',
  'night', 'high', 'school', 'club', 'room', 'story', 'tale', 'chronicle',
  'legend', 'record', 'records', 'war', 'wars', 'game', 'games', 'magic',
  'zero', 'super', 'ultra', 'hyper', 'mega', 'mini', 'little', 'great', 'last',
  'first', 'second', 'third', 'next', 'final', 'return', 'returns', 'rising',
  'days', 'lost', 'dead', 'fire', 'ice', 'sky', 'sun', 'moon', 'soul', 'heart',
]);

function normalizeBasicLatin(input: string): string {
  return String(input || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2019'`]/g, '')
    .replace(/[^a-z0-9\u0600-\u06ff\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeIdentityTitle(input: string): string[] {
  const norm = normalizeBasicLatin(input);
  if (!norm) return [];
  const raw = norm
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !TITLE_STOPWORDS.has(w) && !/^\d+$/.test(w));
  return Array.from(new Set(raw));
}

function tokenMatchesCandidate(hintTok: string, candTokens: string[]): boolean {
  if (candTokens.includes(hintTok)) return true;
  if (hintTok.length >= 5) {
    return candTokens.some(
      (ct) => ct.length >= 5 && (ct.startsWith(hintTok) || hintTok.startsWith(ct)),
    );
  }
  return false;
}

/**
 * Strict identity check comparing a hint title against one or more candidate titles.
 * Prevents single-word collisions like "My Hero Academia" matching "My Dress-Up Darling"
 * or "Re:Zero" matching "Zero no Tsukaima".
 */
export function isStrictTitleIdentityMatch(
  hintTitle: string | undefined | null,
  candidateTitles: Array<string | undefined | null>,
): boolean {
  const cleanHint = String(hintTitle || '').trim();
  if (!cleanHint || cleanHint.length < 2) return true;
  if (cleanHint.toLowerCase() === 'anime') return true;

  const hintTokens = tokenizeIdentityTitle(cleanHint);
  if (hintTokens.length === 0) return true;

  const validCandidates = candidateTitles
    .map((t) => String(t || '').trim())
    .filter((t) => t.length >= 2);
  if (validCandidates.length === 0) return true;

  const normHint = normalizeBasicLatin(cleanHint);

  for (const cand of validCandidates) {
    const normCand = normalizeBasicLatin(cand);
    if (!normCand) continue;
    if (normHint === normCand) return true;
    if (
      normHint.length >= 6 &&
      normCand.length >= 6 &&
      (normCand.includes(normHint) || normHint.includes(normCand))
    ) {
      const lenRatio =
        Math.min(normHint.length, normCand.length) /
        Math.max(normHint.length, normCand.length);
      if (lenRatio >= 0.65) return true;
    }

    const candTokens = tokenizeIdentityTitle(cand);
    if (candTokens.length === 0) continue;

    let matched = 0;
    let strongMatched = 0;
    for (const ht of hintTokens) {
      if (tokenMatchesCandidate(ht, candTokens)) {
        matched++;
        if (!GENERIC_WEAK_TOKENS.has(ht) || ht.length >= 6) {
          strongMatched++;
        }
      }
    }

    if (hintTokens.length === 1) {
      if (matched === 1) {
        if (candTokens.length <= 2 || !GENERIC_WEAK_TOKENS.has(hintTokens[0])) {
          return true;
        }
      }
      continue;
    }

    if (hintTokens.length === 2) {
      if (matched === 2) return true;
      // Accept 1 match only if candidate is short and the single matched token is distinctive
      if (matched === 1 && strongMatched === 1 && candTokens.length <= 2 && hintTokens[0].length >= 6) {
        if (candTokens.some((ct) => ct === hintTokens[0] || ct === hintTokens[1])) {
          return true;
        }
      }
      continue;
    }

    const hintRatio = matched / hintTokens.length;
    const candRatio = matched / candTokens.length;
    if (matched >= 2 && (hintRatio >= 0.6 || (candRatio >= 0.75 && strongMatched >= 1))) {
      return true;
    }
  }

  return false;
}

/**
 * Strict identity check for AniList/Jikan/internal anime objects.
 */
export function animeObjectMatchesTitleHintStrict(
  data: any,
  hintTitle?: string | null,
): boolean {
  const cleanHint = String(hintTitle || '').trim();
  if (!cleanHint || cleanHint.length < 2) return true;
  if (!data || typeof data !== 'object') return false;

  const candidates: Array<string | undefined | null> = [
    data.title?.english,
    data.title?.romaji,
    data.title?.native,
    typeof data.title === 'string' ? data.title : undefined,
    data.englishTitle,
    data.romajiTitle,
    ...(Array.isArray(data.synonyms) ? data.synonyms : []),
  ];
  return isStrictTitleIdentityMatch(cleanHint, candidates);
}

/**
 * Returns true if a scraped series title or slug explicitly names Season 2+.
 */
export function labelIndicatesSequelSeason(label: string | undefined | null): boolean {
  const s = String(label || '').trim();
  if (!s) return false;
  let decoded = s;
  try {
    decoded = decodeURIComponent(s);
  } catch {}
  return /(?:season[\s_-]*(?:[2-9]|\d{2})|\bs[\s_-]*(?:[2-9]|\d{2})\b|(?:2nd|3rd|4th|5th|6th|7th|8th|9th)[\s_-]*season|\b(?:ii|iii|iv|v|vi)\b|cour[\s_-]*(?:[2-9])|part[\s_-]*(?:[2-9])|الموسم[\s_-]*(?:الثاني|الثالث|الرابع|الخامس|السادس|[2-9]|\d{2})|الجزء[\s_-]*(?:الثاني|الثالث|الرابع|الخامس|[2-9]))/i.test(
    decoded,
  );
}

/**
 * Prevents cumulative absolute episode offsets (e.g., S1=12 -> trying ep 13 for S2 Ep 1)
 * from being used when the matched page on a source ALREADY represents a dedicated
 * Season 2+ entry (which starts its own episode numbering at 1).
 */
export function filterSafeAlternateEpisodeNums(
  baseEpNum: string | number,
  alternateEpNums: string[] | undefined,
  matchedLabel?: string | null,
  requestedSeasonNum = 1,
): string[] {
  const baseInt = parseInt(String(baseEpNum || '1'), 10);
  if (!Array.isArray(alternateEpNums) || alternateEpNums.length === 0) return [];
  if (matchedLabel && labelIndicatesSequelSeason(matchedLabel)) {
    return [];
  }
  if (requestedSeasonNum <= 1) {
    return [];
  }
  const seen = new Set<string>();
  if (Number.isFinite(baseInt) && baseInt > 0) seen.add(String(baseInt));
  const safe: string[] = [];
  for (const raw of alternateEpNums) {
    const n = parseInt(String(raw || ''), 10);
    if (!Number.isFinite(n) || n <= 0 || n > 2500) continue;
    const key = String(n);
    if (seen.has(key)) continue;
    seen.add(key);
    safe.push(key);
  }
  return safe.slice(0, 2);
}

export interface ServerCoverageSummary {
  watchCount: number;
  downloadCount: number;
  realDownloadCount: number;
  needsWatch: boolean;
  needsDownload: boolean;
}

export function assessServerCoverage(
  servers: Array<{ url?: string; category?: string } | null | undefined>,
): ServerCoverageSummary {
  let watchCount = 0;
  let downloadCount = 0;
  let realDownloadCount = 0;
  for (const s of servers || []) {
    if (!s || !s.url) continue;
    const u = String(s.url).trim();
    if (!u) continue;
    if (s.category === 'download') {
      downloadCount++;
      if (!u.startsWith('/api/anime/download?')) {
        realDownloadCount++;
      }
    } else {
      watchCount++;
    }
  }
  return {
    watchCount,
    downloadCount,
    realDownloadCount,
    needsWatch: watchCount === 0,
    needsDownload: realDownloadCount === 0,
  };
}

function isDirectDownloadCandidateHost(url: string): boolean {
  const l = url.toLowerCase();
  return (
    l.includes('/api/anime/stream-proxy') ||
    l.includes('.mp4') ||
    l.includes('sendvid') ||
    l.includes('videa') ||
    l.includes('mp4upload') ||
    l.includes('mega.nz') ||
    l.includes('ok.ru') ||
    l.includes('yourupload') ||
    l.includes('4shared') ||
    l.includes('drive.google') ||
    l.includes('streamtape') ||
    l.includes('dood') ||
    l.includes('d000d') ||
    l.includes('vidoza') ||
    l.includes('mixdrop')
  );
}

function isSafeHttpUrlBasic(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Derives matching download links from watch embed URLs (and adds the direct download
 * proxy entry) so users never see watch servers without download options.
 */
export function deriveDownloadServersFromWatch<T extends CoordinatedServerItem>(
  watchServers: T[],
  existingDownloads: T[],
  epNum: string | number,
  rawTitle: string,
): { derived: CoordinatedServerItem[]; proxyDownload: CoordinatedServerItem | null } {
  const seenUrls = new Set(existingDownloads.map((d) => String(d.url || '').trim()));
  const derived: CoordinatedServerItem[] = [];

  for (const w of watchServers || []) {
    if (!w?.url) continue;
    const lower = w.url.toLowerCase();
    let dlUrl = '';
    if (lower.includes('/api/anime/stream-proxy')) {
      try {
        const uObj = new URL(w.url, 'https://localhost');
        const inner = uObj.searchParams.get('url');
        if (inner && isSafeHttpUrlBasic(inner)) dlUrl = inner;
      } catch {}
    } else if (lower.includes('mega.nz/embed/')) {
      dlUrl = w.url.replace('/embed/', '/file/');
    } else if (lower.includes('4shared.com/web/embed/file/')) {
      dlUrl = w.url.replace('/web/embed/file/', '/get/');
    } else if (lower.includes('mp4upload.com/embed-')) {
      dlUrl = w.url.replace('/embed-', '/').replace(/\.html$/i, '');
    } else if (lower.includes('asnwish.com/e/')) {
      dlUrl = w.url.replace('/e/', '/f/');
    } else if (lower.includes('ok.ru/videoembed/')) {
      dlUrl = w.url.replace('/videoembed/', '/video/');
    } else if (lower.includes('drive.google.com/file/d/')) {
      const dm = w.url.match(/\/d\/([A-Za-z0-9_-]+)/);
      if (dm) dlUrl = `https://drive.google.com/u/0/uc?id=${dm[1]}&export=download`;
    } else if (lower.includes('videa.hu/player')) {
      dlUrl = w.url;
    } else if (lower.includes('vidmoly') && lower.includes('/embed-')) {
      dlUrl = w.url.replace('/embed-', '/');
    } else if (lower.includes('uqload') && lower.includes('/embed-')) {
      dlUrl = w.url.replace('/embed-', '/');
    } else if (lower.includes('yourupload.com/embed/')) {
      dlUrl = w.url.replace('/embed/', '/watch/');
    }

    if (dlUrl && !seenUrls.has(dlUrl)) {
      seenUrls.add(dlUrl);
      derived.push({
        serverName: w.serverName,
        url: dlUrl,
        type: 'direct',
        quality: w.quality || '720p',
        category: 'download',
      });
    }
  }

  const allDownloads = [...existingDownloads, ...derived];
  const rawBestTarget =
    watchServers.find((s) => isDirectDownloadCandidateHost(s.url))?.url ||
    allDownloads.find((s) => isDirectDownloadCandidateHost(s.url))?.url ||
    watchServers[0]?.url ||
    '';

  let bestTarget = rawBestTarget;
  if (bestTarget.startsWith('/api/anime/stream-proxy')) {
    try {
      const uObj = new URL(bestTarget, 'https://localhost');
      const inner = uObj.searchParams.get('url');
      if (inner && isSafeHttpUrlBasic(inner)) bestTarget = inner;
    } catch {}
  }

  const safeTitle = String(rawTitle || 'Anime').replace(/["'<>]/g, '').trim() || 'Anime';
  const proxyDownload: CoordinatedServerItem | null =
    bestTarget && isSafeHttpUrlBasic(bestTarget)
      ? {
          serverName: 'تحميل مباشر',
          url: `/api/anime/download?url=${encodeURIComponent(bestTarget)}&title=${encodeURIComponent(safeTitle)}&ep=${encodeURIComponent(String(epNum || '1'))}`,
          type: 'direct',
          quality: '1080p',
          category: 'download',
        }
      : null;

  return { derived, proxyDownload };
}
