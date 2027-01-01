// Pure-JS Dynamic WordPress (Madara / MangaThemesia / Custom WP) & Global Manga Engine
// Compatible with Node.js Express, Cloudflare Workers (--platform=neutral), Browser Vite, and Capacitor APK.
// Never import Node built-ins (fs, net, dns, Buffer, crypto), cheerio, DOM APIs, or @capacitor/* here.

import {
  getOrderedSources,
  getSourceConfig,
  getSourceOrigins,
  isOriginCircuitOpen,
  isSourceCircuitOpen,
  recordSourceFailure,
  recordSourceSuccess,
  sanitizeSourceOriginUrl,
  type SourceConfig,
} from './registry';
import {
  cleanSearchQueryUnified,
  decodeHtmlEntitiesPure,
  scoreTitleCandidateUnified,
} from './titleMatcher';

export interface MangaHttpFetchInit {
  method?: 'GET' | 'POST' | 'HEAD';
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
}

export interface MangaHttpFetchResponse {
  ok: boolean;
  status: number;
  url: string;
  text: string;
}

export type MangaHttpFetcher = (
  url: string,
  init?: MangaHttpFetchInit,
) => Promise<MangaHttpFetchResponse>;

export interface DynamicMangaChapterItem {
  id: string;
  num: string;
  chapterNumber: number;
  volume: string | null;
  title: string;
  language: 'ar' | 'en';
  languageLabel: string;
  pagesCount: number;
  publishAt: string;
  sourceId?: string;
}

export interface DynamicMangaProviderGroup {
  sourceId: string;
  score: number;
  items: DynamicMangaChapterItem[];
}

const DEFAULT_MANGA_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export const defaultPureMangaFetcher: MangaHttpFetcher = async (targetUrl, init) => {
  const timeoutMs = Math.max(1500, Math.min(12000, Number(init?.timeoutMs) || 6500));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(targetUrl, {
      method: init?.method || 'GET',
      headers: {
        'User-Agent': DEFAULT_MANGA_UA,
        Accept: 'text/html,application/xhtml+xml,application/json,*/*;q=0.8',
        'Accept-Language': 'ar-EG,ar;q=0.9,en-US;q=0.8,en;q=0.7',
        ...(init?.headers || {}),
      },
      body: init?.body,
      redirect: 'follow',
      signal: controller.signal,
    });
    const text = await res.text().catch(() => '');
    return {
      ok: res.ok,
      status: res.status,
      url: res.url || targetUrl,
      text,
    };
  } catch {
    return { ok: false, status: 0, url: targetUrl, text: '' };
  } finally {
    clearTimeout(timer);
  }
};

function stripTagsPure(html: string): string {
  return decodeHtmlEntitiesPure(String(html || '').replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function safeDecodeURIComponent(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

function safeEncodeSeg(seg: string): string {
  try {
    return encodeURIComponent(decodeURIComponent(seg));
  } catch {
    return encodeURIComponent(seg);
  }
}

function isCloudflareChallengeHtml(html: string): boolean {
  if (!html) return false;
  const lower = html.slice(0, 2600).toLowerCase();
  return (
    lower.includes('just a moment') ||
    lower.includes('cf-browser-verification') ||
    lower.includes('attention required! | cloudflare') ||
    lower.includes('enable javascript and cookies to continue')
  );
}

function isValidMangaImageUrl(raw: string): boolean {
  const s = String(raw || '')
    .replace(/\\u002F/gi, '/')
    .replace(/\\\//g, '/')
    .trim();
  if (!s || !/^https?:\/\//i.test(s)) return false;
  if (/data:image|base64/i.test(s)) return false;
  if (
    /avatar|discord|favicon|spinner|loader|loading|placeholder|cover\.(?:png|jpg|webp)|telegram|whatsapp|donate|recruit|paypal|doubleclick|googlesyndication|adserver|(?:^|[\/_.-])(?:logo|banner|icons?|ads?|promo)(?:[\/_.-]|$)/i.test(
      s,
    )
  ) {
    return false;
  }
  return true;
}

export function extractMangaChapterNumberToken(rawText: string, slugSegment = ''): string | null {
  const withoutDates = String(rawText || '')
    .replace(/\b\d{4}[-/]\d{1,2}[-/]\d{1,2}\b/g, ' ')
    .replace(/\b\d{1,2}[-/]\d{1,2}[-/]\d{2,4}\b/g, ' ')
    .replace(/(\d),(\d{1,2})\b/g, '$1.$2')
    .replace(/\s+/g, ' ')
    .trim();

  const explicitText = withoutDates.match(
    /(?:chapter|ch\.?|episode|ep\.?|الفصل|فصل|#)\s*(\d+(?:\.\d+)?)/i,
  );
  if (explicitText?.[1]) return explicitText[1];

  // Prefer leading decimal/numeric chapter number in display title (e.g. "686,6 - لا أنفاس..." or "1201.1 - شوري")
  // before trusting stripped/hyphenated slugs like "6866" or "1201-1"
  const leadingDecimal = withoutDates.match(/^(\d+\.\d+)(?:\s*[-–—:]|\s|$)/);
  if (leadingDecimal?.[1]) return leadingDecimal[1];

  const cleanSeg = safeDecodeURIComponent(slugSegment).replace(/(\d),(\d{1,2})\b/g, '$1.$2');
  const explicitSlug = cleanSeg.match(
    /(?:^|[/_\-])(?:chapter|ch|الفصل|فصل)[_-]?(\d+(?:\.\d+)?)(?:[/_\-]|$)/i,
  );
  if (explicitSlug?.[1]) return explicitSlug[1];

  const leadingInt = withoutDates.match(/^(\d+)(?:\s*[-–—:]|\s|$)/);
  if (leadingInt?.[1]) return leadingInt[1];

  const numericOnly =
    cleanSeg.match(/^(\d+(?:\.\d+)?)$/) || cleanSeg.match(/(\d+(?:\.\d+)?)(?:\/?$)/);
  if (numericOnly?.[1]) return numericOnly[1];

  const trailing = withoutDates.match(/(\d+(?:\.\d+)?)$/);
  if (trailing?.[1]) return trailing[1];

  const anyNum = withoutDates.match(/(\d+(?:\.\d+)?)/);
  return anyNum?.[1] || null;
}

async function fetchWithCircuitPure(
  sourceId: string,
  origin: string,
  url: string,
  fetcher: MangaHttpFetcher,
  init: MangaHttpFetchInit = {},
): Promise<MangaHttpFetchResponse> {
  if (isOriginCircuitOpen(origin)) {
    return { ok: false, status: 503, url, text: '' };
  }
  const startedAt = Date.now();
  const res = await fetcher(url, {
    ...init,
    headers: {
      Referer: `${origin}/`,
      ...(init.headers || {}),
    },
  });
  const elapsed = Math.max(1, Date.now() - startedAt);
  if (res.ok && res.text && !isCloudflareChallengeHtml(res.text)) {
    recordSourceSuccess(sourceId, origin, elapsed);
    return res;
  }
  if (
    res.status === 403 ||
    res.status === 429 ||
    res.status >= 500 ||
    isCloudflareChallengeHtml(res.text)
  ) {
    recordSourceFailure(sourceId, origin, res.status || 403);
    return { ok: false, status: res.status || 403, url: res.url, text: '' };
  }
  return res;
}

function detectLanguageForSource(source: SourceConfig, sampleText = ''): 'ar' | 'en' {
  if (/[\u0600-\u06FF]/.test(sampleText) || /[\u0600-\u06FF]/.test(source.notes || '')) {
    return 'ar';
  }
  const arKnown = ['mangatime', 'mangatuk', 'azora', 'olympus', '3asq', 'onma', 'lavascans', 'swatmanga', 'aresnovel', 'dilar'];
  if (arKnown.includes(source.id) || source.adapter === 'madara_wp' || source.adapter === 'mangathemesia_wp') {
    return 'ar';
  }
  return 'en';
}

function buildMadaraAndThemesiaSearchCandidates(html: string, queryTitles: string[], origin: string) {
  const candidates: Array<{ url: string; slug: string; title: string; score: number }> = [];
  const seenUrl = new Set<string>();

  const anchorRe =
    /<a\b[^>]*href=["'](https?:\/\/[^"']+|\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;

  while ((m = anchorRe.exec(html)) !== null) {
    const rawHref = decodeHtmlEntitiesPure(m[1] || '').trim();
    if (!rawHref || /\/(?:page|genre|tag|author|wp-json|wp-admin|feed)\//i.test(rawHref)) continue;

    // Match WP series patterns: /manga/<slug>, /series/<slug>, /manhwa/<slug>, /comic/<slug>
    const slugMatch = rawHref.match(
      /\/(?:manga|series|manhwa|manhua|webtoon|comic)\/([^/?#]+)\/?(?:[?#]|$)/i,
    );
    if (!slugMatch?.[1]) continue;

    const fullUrl = rawHref.startsWith('http')
      ? rawHref
      : `${origin}${rawHref.startsWith('/') ? '' : '/'}${rawHref}`;
    const canonUrl = fullUrl.split(/[?#]/)[0].replace(/\/+$/, '');
    if (seenUrl.has(canonUrl)) continue;

    // Skip URLs pointing directly to a chapter inside search cards
    const afterSeries = canonUrl.replace(/^https?:\/\/[^/]+\/(?:manga|series|manhwa|manhua|webtoon|comic)\//i, '');
    if (afterSeries.includes('/')) continue;

    const slug = slugMatch[1];
    const titleAttr = m[0].match(/title=["']([^"']+)["']/i)?.[1] || '';
    const innerTxt = stripTagsPure(m[2] || '') || stripTagsPure(titleAttr);
    const titleToScore = innerTxt.length >= 2 ? innerTxt : safeDecodeURIComponent(slug).replace(/[-_]+/g, ' ');

    if (/^(?:read\s+more|view\s+all|اختر|المزيد|قراءة)$/i.test(titleToScore)) continue;
    // Skip side-content spoilers / novels
    if (/\b(?:novel|light\s+novel)\b|رواية/i.test(titleToScore)) continue;

    const sc = scoreTitleCandidateUnified(queryTitles, titleToScore, {
      candidateSlug: slug,
    });
    if (sc >= 45) {
      seenUrl.add(canonUrl);
      candidates.push({ url: canonUrl, slug, title: titleToScore, score: sc });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates;
}

function parseMadaraChaptersFromHtml(
  html: string,
  source: SourceConfig,
  seriesSlug: string,
): DynamicMangaChapterItem[] {
  const list: DynamicMangaChapterItem[] = [];
  const seenNum = new Set<string>();
  const lang = detectLanguageForSource(source, html);

  const linkRe =
    /<a\b[^>]*href=["']([^"']*\/(?:manga|series|manhwa|webtoon|comic)\/([^/?#"']+)\/([^"']+))["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  const targetDecoded = safeDecodeURIComponent(seriesSlug).toLowerCase();
  const targetAlpha = targetDecoded.replace(/[^a-z0-9\u0600-\u06FF]/g, '');

  while ((m = linkRe.exec(html)) !== null) {
    const matchedSeriesSlug = safeDecodeURIComponent(m[2] || '').toLowerCase();
    const matchedAlpha = matchedSeriesSlug.replace(/[^a-z0-9\u0600-\u06FF]/g, '');
    if (matchedSeriesSlug !== targetDecoded && (!targetAlpha || matchedAlpha !== targetAlpha)) continue;
    const chPathRaw = (m[3] || '').split(/[?#]/)[0].replace(/\/+$/, '');
    if (!chPathRaw || chPathRaw.includes('ajax') || chPathRaw.includes('wp-json')) continue;

    const txt = stripTagsPure(m[4] || '');
    const lastSeg = chPathRaw.split('/').pop() || chPathRaw;
    const numStr = extractMangaChapterNumberToken(txt, lastSeg);
    if (!numStr) continue;
    const chNum = parseFloat(numStr);
    if (!Number.isFinite(chNum) || seenNum.has(numStr)) continue;
    seenNum.add(numStr);

    const encodedSeries = safeEncodeSeg(seriesSlug);
    const encodedChPath = chPathRaw
      .split('/')
      .filter(Boolean)
      .map((seg) => encodeURIComponent(safeDecodeURIComponent(seg)))
      .join('/');

    list.push({
      id: `wpch::${source.id}::${encodedSeries}::${encodedChPath}`,
      num: numStr,
      chapterNumber: chNum,
      volume: null,
      title: txt.replace(/^\d+(?:\.\d+)?\s*[-–—:]\s*/, '').trim() || `الفصل ${numStr}`,
      language: lang,
      languageLabel: lang === 'ar' ? 'عربي' : 'إنجليزي',
      pagesCount: 0,
      publishAt: new Date().toISOString(),
      sourceId: source.id,
    });
  }
  return list;
}

function parseThemesiaChaptersFromHtml(
  html: string,
  source: SourceConfig,
  seriesSlug: string,
): DynamicMangaChapterItem[] {
  const list: DynamicMangaChapterItem[] = [];
  const seenNum = new Set<string>();
  const lang = detectLanguageForSource(source, html);

  // Restrict to chapter container when present to avoid sidebar hot picks
  const mainAnchorIdx = html.indexOf('class="ch-main-anchor"');
  const listStart =
    html.indexOf('id="chapterlist"') >= 0
      ? html.indexOf('id="chapterlist"')
      : html.indexOf('class="clstyle"') >= 0
        ? html.indexOf('class="clstyle"')
        : mainAnchorIdx >= 0
          ? Math.max(0, mainAnchorIdx - 300)
          : 0;
  const sliceLen = mainAnchorIdx >= 0 && html.indexOf('id="chapterlist"') < 0 ? 650000 : 180000;
  const slice = listStart > 0 ? html.slice(listStart, listStart + sliceLen) : html;

  const anchorRe = /<a\b[^>]*href=["'](https?:\/\/[^"']+|\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = anchorRe.exec(slice)) !== null) {
    const fullTag = m[0] || '';
    const href = decodeHtmlEntitiesPure(m[1] || '').split(/[?#]/)[0].replace(/\/+$/, '');
    if (!href || /\/(?:manga|series|manhwa|genres?|tag|page|wp-content|wp-json|wp-admin|feed)\/?$/i.test(href)) continue;
    if (/\/(?:genres?|tag|author|wp-content)\//i.test(href)) continue;
    if (/whatsapp|telegram|facebook|twitter|discord|login|register/i.test(href)) continue;

    // Extract chapter path relative to origin
    const pathMatch = href.match(/^https?:\/\/[^/]+\/(.+)$/i) || href.match(/^\/(.+)$/);
    const chSlugPath = pathMatch?.[1]?.replace(/\/+$/, '');
    if (!chSlugPath || chSlugPath === seriesSlug) continue;

    const innerHtml = m[2] || '';
    // Skip locked/paid chapters (e.g. LavaScans fa-lock plugin)
    if (/\bfa-lock\b|\bchapter-locked\b|\bis-locked\b/i.test(fullTag)) continue;

    const chapNumSpan = innerHtml.match(/class=["'][^"']*(?:chapternum|ch-num)[^"']*["'][^>]*>([\s\S]*?)<\/span>/i)?.[1];
    const labelTxt = stripTagsPure(chapNumSpan || innerHtml);
    const numStr = extractMangaChapterNumberToken(labelTxt, chSlugPath.split('/').pop() || chSlugPath);
    if (!numStr) continue;

    const chNum = parseFloat(numStr);
    if (!Number.isFinite(chNum) || seenNum.has(numStr)) continue;
    seenNum.add(numStr);

    const encodedCh = chSlugPath
      .split('/')
      .filter(Boolean)
      .map((seg) => encodeURIComponent(safeDecodeURIComponent(seg)))
      .join('/');

    list.push({
      id: `themesia::${source.id}::${safeEncodeSeg(seriesSlug)}::${encodedCh}`,
      num: numStr,
      chapterNumber: chNum,
      volume: null,
      title: labelTxt || `الفصل ${numStr}`,
      language: lang,
      languageLabel: lang === 'ar' ? 'عربي' : 'إنجليزي',
      pagesCount: 0,
      publishAt: new Date().toISOString(),
      sourceId: source.id,
    });
  }

  return list;
}

async function fetchWpSourceChapters(
  source: SourceConfig,
  queryTitles: string[],
  fetcher: MangaHttpFetcher,
): Promise<DynamicMangaProviderGroup | null> {
  const origins = getSourceOrigins(source.id);
  if (origins.length === 0 || queryTitles.length === 0) return null;

  const preferMadara = source.adapter === 'madara_wp';
  const preferThemesia = source.adapter === 'mangathemesia_wp';

  // Expand alternate titles (e.g. drop non-sequel subtitle after ":") for better Arabic scanlation matching
  const sequelTermsRe = /\b(ragnarok|arise|sequel|after story|side story|spin off|gaiden|part\s*\d+|season\s*\d+|boruto|shippuden|zero)\b/i;
  const expandedQueries: string[] = [];
  const seenQ = new Set<string>();
  const pushQ = (q: string) => {
    const cleaned = (cleanSearchQueryUnified(q) || q).trim();
    const key = cleaned.toLowerCase();
    if (cleaned.length < 2 || seenQ.has(key)) return;
    seenQ.add(key);
    expandedQueries.push(cleaned);
  };
  for (const rawQ of queryTitles) {
    pushQ(rawQ);
    const parts = String(rawQ || '').split(/\s*[:–—]\s*/);
    const base = (parts[0] || '').trim();
    const sub = parts.slice(1).join(' ').trim();
    if (base.length >= 4 && sub && !sequelTermsRe.test(sub)) {
      pushQ(base);
    }
  }

  const probeCandidateSeries = async (
    origin: string,
    cand: { url: string; slug: string; score: number },
  ): Promise<DynamicMangaProviderGroup | null> => {
    const cleanSeriesUrl = cand.url.replace(/\/+$/, '');
    let chapters: DynamicMangaChapterItem[] = [];

    if (!preferThemesia) {
      // Attempt Madara AJAX chapters endpoint first
      const ajaxRes = await fetchWithCircuitPure(
        source.id,
        origin,
        `${cleanSeriesUrl}/ajax/chapters/`,
        fetcher,
        {
          method: 'POST',
          headers: {
            Referer: `${cleanSeriesUrl}/`,
            'X-Requested-With': 'XMLHttpRequest',
          },
          timeoutMs: 5200,
        },
      );
      if (ajaxRes.ok && ajaxRes.text && /wp-manga-chapter/i.test(ajaxRes.text)) {
        chapters = parseMadaraChaptersFromHtml(ajaxRes.text, source, cand.slug);
      }
    }

    if (chapters.length === 0) {
      const pageRes = await fetchWithCircuitPure(source.id, origin, `${cleanSeriesUrl}/`, fetcher, {
        timeoutMs: 5500,
      });
      if (pageRes.ok && pageRes.text) {
        if (!preferThemesia && /wp-manga-chapter/i.test(pageRes.text)) {
          chapters = parseMadaraChaptersFromHtml(pageRes.text, source, cand.slug);
        }
        if (chapters.length === 0) {
          chapters = parseThemesiaChaptersFromHtml(pageRes.text, source, cand.slug);
        }
      }
    }

    if (chapters.length > 0) {
      return {
        sourceId: source.id,
        score: Math.min(118, Math.max(45, cand.score)),
        items: chapters,
      };
    }
    return null;
  };

  for (const origin of origins) {
    for (const cleanQ of expandedQueries.slice(0, 4)) {
      const searchUrl = preferMadara
        ? `${origin}/?s=${encodeURIComponent(cleanQ)}&post_type=wp-manga`
        : `${origin}/?s=${encodeURIComponent(cleanQ)}`;

      const searchRes = await fetchWithCircuitPure(source.id, origin, searchUrl, fetcher, {
        timeoutMs: 5200,
      });
      if (!searchRes.ok || !searchRes.text) continue;

      let cands = buildMadaraAndThemesiaSearchCandidates(searchRes.text, queryTitles, origin);
      if (cands.length === 0 && !preferMadara && !preferThemesia) {
        // custom_wp fallback: retry with explicit Madara query param
        const altSearch = await fetchWithCircuitPure(
          source.id,
          origin,
          `${origin}/?s=${encodeURIComponent(cleanQ)}&post_type=wp-manga`,
          fetcher,
          { timeoutMs: 5000 },
        );
        if (altSearch.ok && altSearch.text) {
          cands = buildMadaraAndThemesiaSearchCandidates(altSearch.text, queryTitles, origin);
        }
      }
      if (cands.length === 0) continue;

      for (const cand of cands.slice(0, 2)) {
        const hit = await probeCandidateSeries(origin, cand);
        if (hit) return hit;
      }
    }

    // Fallback: direct /manga/<slug>/ probe when search returns no matches or misses exact slug
    const slugPool = Array.from(
      new Set(
        expandedQueries
          .filter((q) => /[a-zA-Z]/.test(q))
          .map((q) =>
            q
              .toLowerCase()
              .replace(/['’"`.,:;!?()[\]{}]+/g, '')
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/^-+|-+$/g, ''),
          )
          .filter((s) => s.length >= 3),
      ),
    ).slice(0, 2);

    for (const slug of slugPool) {
      const hit = await probeCandidateSeries(origin, {
        url: `${origin}/manga/${slug}`,
        slug,
        score: 82,
      });
      if (hit) return hit;
    }
  }
  return null;
}

async function fetchDilarChapters(
  source: SourceConfig,
  queryTitles: string[],
  fetcher: MangaHttpFetcher,
): Promise<DynamicMangaProviderGroup | null> {
  const origins = getSourceOrigins(source.id);
  if (origins.length === 0 || queryTitles.length === 0) return null;

  for (const origin of origins) {
    for (const rawQ of queryTitles.slice(0, 3)) {
      const cleanQ = cleanSearchQueryUnified(rawQ) || rawQ;
      if (cleanQ.length < 2) continue;

      const sRes = await fetchWithCircuitPure(
        source.id,
        origin,
        `${origin}/search?q=${encodeURIComponent(cleanQ)}`,
        fetcher,
        { timeoutMs: 5500 },
      );
      if (!sRes.ok || !sRes.text) continue;

      const cands: Array<{ url: string; slug: string; score: number }> = [];
      const seen = new Set<string>();
      const aRe = /<a\b[^>]*href=["']([^"']*\/(?:manga|work|series|comic)\/([^/?#"']+)[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
      let m: RegExpExecArray | null;
      while ((m = aRe.exec(sRes.text)) !== null) {
        const href = m[1];
        const slug = m[2];
        if (!slug || seen.has(slug)) continue;
        const txt = stripTagsPure(m[3] || '') || safeDecodeURIComponent(slug).replace(/[-_]+/g, ' ');
        const sc = scoreTitleCandidateUnified(queryTitles, txt, { candidateSlug: slug });
        if (sc >= 45) {
          seen.add(slug);
          const full = href.startsWith('http') ? href : `${origin}${href.startsWith('/') ? '' : '/'}${href}`;
          cands.push({ url: full.split(/[?#]/)[0], slug, score: sc });
        }
      }
      if (cands.length === 0) {
        const fallbackSlug = cleanQ
          .toLowerCase()
          .replace(/['’"`.,:;!?]+/g, '')
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '');
        if (fallbackSlug.length >= 4) {
          cands.push({ url: `${origin}/manga/${fallbackSlug}`, slug: fallbackSlug, score: 85 });
          cands.push({ url: `${origin}/work/${fallbackSlug}`, slug: fallbackSlug, score: 82 });
        }
      }
      cands.sort((a, b) => b.score - a.score);

      for (const cand of cands.slice(0, 2)) {
        const pRes = await fetchWithCircuitPure(source.id, origin, cand.url, fetcher, { timeoutMs: 5500 });
        if (!pRes.ok || !pRes.text) continue;
        const chapters: DynamicMangaChapterItem[] = [];
        const seenNum = new Set<string>();
        const chRe = /<a\b[^>]*href=["']([^"']*\/(?:read|chapter|chapters)\/([^"'?#]+)|[^"']*\/(?:manga|work|series)\/[^/?#"']+\/([^"'?#]+))["'][^>]*>([\s\S]*?)<\/a>/gi;
        let cm: RegExpExecArray | null;
        while ((cm = chRe.exec(pRes.text)) !== null) {
          const chPath = (cm[1] || '').split(/[?#]/)[0].replace(/\/+$/, '');
          const relSlug = (cm[2] || cm[3] || '').replace(/\/+$/, '');
          if (!relSlug) continue;
          const txt = stripTagsPure(cm[4] || '');
          const numStr = extractMangaChapterNumberToken(txt, relSlug);
          if (!numStr) continue;
          const chNum = parseFloat(numStr);
          if (!Number.isFinite(chNum) || seenNum.has(numStr)) continue;
          seenNum.add(numStr);
          const pathNoOrigin = chPath.replace(/^https?:\/\/[^/]+\//i, '').replace(/^\/+/, '');
          chapters.push({
            id: `dilar::${safeEncodeSeg(cand.slug)}::${encodeURIComponent(pathNoOrigin)}`,
            num: numStr,
            chapterNumber: chNum,
            volume: null,
            title: txt || `الفصل ${numStr}`,
            language: 'ar',
            languageLabel: 'عربي',
            pagesCount: 0,
            publishAt: new Date().toISOString(),
            sourceId: source.id,
          });
        }
        if (chapters.length > 0) {
          return { sourceId: source.id, score: Math.min(115, cand.score), items: chapters };
        }
      }
    }
  }
  return null;
}

async function fetchMangaFireChapters(
  source: SourceConfig,
  queryTitles: string[],
  fetcher: MangaHttpFetcher,
): Promise<DynamicMangaProviderGroup | null> {
  const origins = getSourceOrigins(source.id);
  if (origins.length === 0 || queryTitles.length === 0) return null;
  const enQueries = queryTitles.filter((t) => /[a-zA-Z]/.test(t)).slice(0, 3);
  if (enQueries.length === 0) return null;

  for (const origin of origins) {
    for (const q of enQueries) {
      const cleanQ = cleanSearchQueryUnified(q) || q;
      if (cleanQ.length < 2) continue;

      const sRes = await fetchWithCircuitPure(
        source.id,
        origin,
        `${origin}/filter?keyword=${encodeURIComponent(cleanQ)}`,
        fetcher,
        { timeoutMs: 5500 },
      );
      if (!sRes.ok || !sRes.text) continue;

      const cands: Array<{ slug: string; href: string; score: number }> = [];
      const seenSlug = new Set<string>();
      const cardRe = /<a\b[^>]*href=["']([^"']*\/manga\/([^/?#"']+)[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
      let m: RegExpExecArray | null;
      while ((m = cardRe.exec(sRes.text)) !== null) {
        const href = m[1];
        const slug = m[2];
        if (!slug || seenSlug.has(slug)) continue;
        const txt = stripTagsPure(m[3] || '');
        if (!txt || txt.length < 2) continue;
        const sc = scoreTitleCandidateUnified(enQueries, txt, { candidateSlug: slug });
        if (sc >= 48) {
          seenSlug.add(slug);
          cands.push({ slug, href: href.startsWith('http') ? href : `${origin}${href}`, score: sc });
        }
      }
      cands.sort((a, b) => b.score - a.score);

      for (const cand of cands.slice(0, 2)) {
        const pRes = await fetchWithCircuitPure(source.id, origin, cand.href, fetcher, {
          timeoutMs: 5500,
        });
        if (!pRes.ok || !pRes.text) continue;

        const chapters: DynamicMangaChapterItem[] = [];
        const seenNum = new Set<string>();
        const chRe = /<a\b[^>]*href=["']([^"']*\/read\/([^/?#"']+)\/([a-z]{2})\/chapter-(\d+(?:\.\d+)?)[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
        let cm: RegExpExecArray | null;
        while ((cm = chRe.exec(pRes.text)) !== null) {
          const slugPart = cm[2];
          const langCode = cm[3].toLowerCase() === 'ar' ? 'ar' : 'en';
          const numStr = cm[4];
          const chNum = parseFloat(numStr);
          if (!Number.isFinite(chNum) || seenNum.has(`${langCode}:${numStr}`)) continue;
          seenNum.add(`${langCode}:${numStr}`);
          const fullRel = cm[1].replace(/^https?:\/\/[^/]+/i, '').replace(/^\/+/, '');
          chapters.push({
            id: `mangafire::${safeEncodeSeg(slugPart)}::${encodeURIComponent(fullRel)}`,
            num: numStr,
            chapterNumber: chNum,
            volume: null,
            title: stripTagsPure(cm[5] || '') || `Chapter ${numStr}`,
            language: langCode,
            languageLabel: langCode === 'ar' ? 'عربي' : 'إنجليزي',
            pagesCount: 0,
            publishAt: new Date().toISOString(),
            sourceId: source.id,
          });
        }
        if (chapters.length > 0) {
          return { sourceId: source.id, score: Math.min(108, cand.score), items: chapters };
        }
      }
    }
  }
  return null;
}

/**
 * Searches dynamic WP adapters (SwatManga, AresNovel, Admin Custom WP sites)
 * plus protected/global adapters (Dilar, MangaFire) honoring registry priority & circuit breakers.
 */
export async function searchDynamicWpAndGlobalMangaChapters(
  queryTitles: string[],
  options: {
    fetcher?: MangaHttpFetcher;
    includeApkPreferred?: boolean;
    skipBuiltInIds?: string[];
    includeEnglishGlobal?: boolean;
    deadlineMs?: number;
  } = {},
): Promise<DynamicMangaProviderGroup[]> {
  const fetcher = options.fetcher || defaultPureMangaFetcher;
  const skipIds = new Set(
    (options.skipBuiltInIds || ['mangatime', 'mangatuk', 'azora', 'olympus', '3asq', 'onma', 'mangadex', 'weebcentral', 'mangapill']).map((s) =>
      s.toLowerCase(),
    ),
  );
  const allowEnglishGlobal = options.includeEnglishGlobal === true;
  const sources = getOrderedSources('manga').filter((s) => {
    if (!s.enabled || skipIds.has(s.id)) return false;
    if (isSourceCircuitOpen(s.id)) return false;
    if (s.preferClientInApk && !options.includeApkPreferred) return false;
    if (!allowEnglishGlobal && (s.id === 'mangafire' || s.id === 'weebcentral' || s.id === 'mangapill')) {
      return false;
    }
    return true;
  });

  if (sources.length === 0 || queryTitles.length === 0) return [];

  const deadlineMs = Math.max(2500, Math.min(12000, Number(options.deadlineMs) || 8500));

  const tasks = sources.slice(0, 6).map(async (source): Promise<DynamicMangaProviderGroup | null> => {
    try {
      if (source.adapter === 'madara_wp' || source.adapter === 'mangathemesia_wp' || source.adapter === 'custom_wp') {
        return await fetchWpSourceChapters(source, queryTitles, fetcher);
      }
      if (source.id === 'dilar') {
        return await fetchDilarChapters(source, queryTitles, fetcher);
      }
      if (source.id === 'mangafire') {
        return await fetchMangaFireChapters(source, queryTitles, fetcher);
      }
      return null;
    } catch {
      return null;
    }
  });

  const groups: DynamicMangaProviderGroup[] = [];
  await new Promise<void>((resolve) => {
    let remaining = tasks.length;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(finish, deadlineMs);
    for (const task of tasks) {
      void task
        .then((res) => {
          if (res && res.items.length > 0) {
            groups.push(res);
          }
        })
        .finally(() => {
          remaining -= 1;
          if (remaining <= 0) finish();
        });
    }
  });

  const filteredGroups = allowEnglishGlobal
    ? groups
    : groups
        .map((g) => ({
          ...g,
          items: g.items.filter((item) => item.language !== 'en'),
        }))
        .filter((g) => g.items.length > 0);
  return filteredGroups.sort((a, b) => b.score - a.score);
}

function extractImagesFromReaderHtml(html: string, origin: string): string[] {
  const imgs: string[] = [];
  const pushImg = (rawUrl: string) => {
    const cleaned = decodeHtmlEntitiesPure(String(rawUrl || ''))
      .replace(/\\u002F/gi, '/')
      .replace(/\\\//g, '/')
      .trim();
    if (!cleaned) return;
    const normalized = cleaned.startsWith('//')
      ? `https:${cleaned}`
      : cleaned.startsWith('/')
        ? `${origin}${cleaned}`
        : cleaned;
    if (isValidMangaImageUrl(normalized) && !imgs.includes(normalized)) {
      imgs.push(normalized);
    }
  };

  // 1. Check MangaThemesia embedded `ts_reader.run(...)` JSON payload first (immune to lazy JS)
  const tsMatch = html.match(/ts_reader\.run\(\s*(\{[\s\S]*?\})\s*\)\s*;/i);
  if (tsMatch?.[1]) {
    try {
      const parsed = JSON.parse(tsMatch[1]);
      const sources = Array.isArray(parsed?.sources) ? parsed.sources : [];
      for (const src of sources) {
        if (Array.isArray(src?.images) && src.images.length > 0) {
          for (const imgUrl of src.images) {
            pushImg(String(imgUrl || ''));
          }
          if (imgs.length > 0) return imgs;
        }
      }
    } catch {
      // Fallback to raw image array regex when JSON contains trailing comments
      const arrMatch = tsMatch[1].match(/"images"\s*:\s*(\[[\s\S]*?\])/i);
      if (arrMatch?.[1]) {
        const urlRe = /"(https?:[^"]+)"/g;
        let um: RegExpExecArray | null;
        while ((um = urlRe.exec(arrMatch[1])) !== null) {
          pushImg(um[1]);
        }
        if (imgs.length > 0) return imgs;
      }
    }
  }

  // 2. Restrict slice to main reader container when present
  const containerIdx =
    html.indexOf('id="readerarea"') >= 0
      ? html.indexOf('id="readerarea"')
      : html.indexOf('class="reading-content"') >= 0
        ? html.indexOf('class="reading-content"')
        : html.indexOf('reading-content') >= 0
          ? html.indexOf('reading-content')
          : 0;
  const slice = containerIdx > 0 ? html.slice(containerIdx, containerIdx + 120000) : html;

  const imgRe = /<img[^>]+(?:data-src|data-lazy-src|data-cfsrc|data-original|src)=["']([^"']+)["'][^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = imgRe.exec(slice)) !== null) {
    pushImg(m[1]);
  }
  return imgs;
}

export async function resolveDynamicMangaChapterPages(
  chapterId: string,
  fetcher: MangaHttpFetcher = defaultPureMangaFetcher,
): Promise<{ sourceId: string; images: string[] } | null> {
  const cleanId = String(chapterId || '').trim();
  if (!cleanId) return null;

  if (cleanId.startsWith('wpch::')) {
    const [, sourceId, encSlug, encChPath] = cleanId.split('::');
    if (!sourceId || !encSlug || !encChPath) return null;
    const origins = getSourceOrigins(sourceId);
    const chPath = encChPath
      .split('/')
      .filter(Boolean)
      .map(safeEncodeSeg)
      .join('/');

    for (const origin of origins) {
      const targetUrl = `${origin}/manga/${safeEncodeSeg(encSlug)}/${chPath}/`;
      const res = await fetchWithCircuitPure(sourceId, origin, targetUrl, fetcher, { timeoutMs: 8500 });
      if (!res.ok || !res.text) continue;
      const imgs = extractImagesFromReaderHtml(res.text, origin);
      if (imgs.length > 0) return { sourceId, images: imgs };
    }
    return null;
  }

  if (cleanId.startsWith('themesia::')) {
    const parts = cleanId.split('::');
    const sourceId = parts[1];
    const encChPath = parts[3] || parts[2];
    if (!sourceId || !encChPath) return null;
    const origins = getSourceOrigins(sourceId);
    const decodedPath = safeDecodeURIComponent(encChPath)
      .split('/')
      .filter(Boolean)
      .map((s) => encodeURIComponent(s))
      .join('/');

    for (const origin of origins) {
      const targetUrl = `${origin}/${decodedPath}/`;
      const res = await fetchWithCircuitPure(sourceId, origin, targetUrl, fetcher, { timeoutMs: 8500 });
      if (!res.ok || !res.text) continue;
      const imgs = extractImagesFromReaderHtml(res.text, origin);
      if (imgs.length > 0) return { sourceId, images: imgs };
    }
    return null;
  }

  if (cleanId.startsWith('dilar::')) {
    const [, , encRelPath] = cleanId.split('::');
    if (!encRelPath) return null;
    const origins = getSourceOrigins('dilar');
    const relPath = safeDecodeURIComponent(encRelPath).replace(/^\/+/, '');
    for (const origin of origins) {
      const res = await fetchWithCircuitPure('dilar', origin, `${origin}/${relPath}`, fetcher, {
        timeoutMs: 8500,
      });
      if (!res.ok || !res.text) continue;
      const imgs = extractImagesFromReaderHtml(res.text, origin);
      if (imgs.length > 0) return { sourceId: 'dilar', images: imgs };
    }
    return null;
  }

  if (cleanId.startsWith('mangafire::')) {
    const [, , encRelPath] = cleanId.split('::');
    if (!encRelPath) return null;
    const origins = getSourceOrigins('mangafire');
    const relPath = safeDecodeURIComponent(encRelPath).replace(/^\/+/, '');
    for (const origin of origins) {
      const res = await fetchWithCircuitPure('mangafire', origin, `${origin}/${relPath}`, fetcher, {
        timeoutMs: 8500,
      });
      if (!res.ok || !res.text) continue;
      const imgs = extractImagesFromReaderHtml(res.text, origin);
      if (imgs.length > 0) return { sourceId: 'mangafire', images: imgs };
    }
    return null;
  }

  return null;
}

/**
 * Resolves the appropriate HTTP Referer header for an image URL across all
 * registered manga sources (built-in + Admin-added custom WordPress sites).
 */
export function resolveDynamicImageReferer(rawImageUrl: string): string {
  try {
    const parsed = new URL(rawImageUrl);
    const host = parsed.hostname.toLowerCase();
    const sources = getOrderedSources('manga', { includeDisabled: true });

    for (const src of sources) {
      if (src.origins.some((o) => {
        const cleanHost = sanitizeSourceOriginUrl(o).replace(/^https?:\/\//i, '').toLowerCase();
        return cleanHost && (host === cleanHost || host.endsWith(`.${cleanHost}`) || host.includes(cleanHost.split('.')[0]));
      })) {
        return src.referer || `${src.origins[0]}/`;
      }
    }

    if (host.includes('azoramoon') || host.includes('azorafly')) {
      return getSourceConfig('azora')?.referer || 'https://azorafly.com/';
    }
    if (host.includes('fareeqx') || host.includes('olympus') || host.includes('teamx')) {
      return getSourceConfig('olympus')?.referer || 'https://fareeqx.com/';
    }
    if (host.includes('mangatime')) {
      return getSourceConfig('mangatime')?.referer || 'https://mangatime.org/';
    }
    if (host.includes('mangatuk')) {
      return getSourceConfig('mangatuk')?.referer || 'https://mangatuk.com/';
    }
    if (host.includes('readdetectiveconan') || host.includes('mangapill')) {
      return getSourceConfig('mangapill')?.referer || 'https://mangapill.com/';
    }
    if (host.includes('swatmanga') || host.includes('mangaswat')) {
      return getSourceConfig('swatmanga')?.referer || 'https://swatmanga.com/';
    }
    if (host.includes('aresnovel')) {
      return getSourceConfig('aresnovel')?.referer || 'https://aresnovel.com/';
    }
    if (host.includes('dilar')) {
      return getSourceConfig('dilar')?.referer || 'https://dilar.tube/';
    }
    if (host.includes('mangafire') || host.includes('mfcdn')) {
      return getSourceConfig('mangafire')?.referer || 'https://mangafire.to/';
    }
    if (host.includes('mangadex') || host.includes('uploads.mangadex')) {
      return 'https://mangadex.org/';
    }
    return `${parsed.origin}/`;
  } catch {
    return 'https://mangadex.org/';
  }
}
