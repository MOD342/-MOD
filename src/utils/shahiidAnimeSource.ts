export const SHAHIID_ORIGIN = 'https://shahiid-anime.net';

const SHAHIID_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export interface ShahiidServerItem {
  serverName: string;
  url: string;
  type: 'iframe' | 'direct';
  quality?: '1080p' | '720p' | '480p' | 'multi' | 'auto';
  category?: 'watch' | 'download';
}

export interface ShahiidCatalogCard {
  _id: string;
  id: string;
  slug: string;
  title: string;
  posterUrl: string;
  rating: number | null;
  type: string;
  status: string;
  link: string;
  isDubbed: boolean;
}

export interface ShahiidEpisodeItem {
  id: string;
  num: string;
  title: string;
  link: string;
  seasonNumber: number;
}

export interface ShahiidAnimeDetails {
  _id?: string;
  slug: string;
  malId?: string;
  title: string;
  posterUrl: string;
  description?: string;
  genres?: string[];
  type?: string;
  status?: string;
  rating?: number | null;
  isDubbed: boolean;
  shahiidUrl: string;
  episodes: ShahiidEpisodeItem[];
  seasonsList: { id: string; title: string; link: string; seasonNumber: number }[];
}

function safeDecode(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function encodePathSegments(pathname: string): string {
  return pathname
    .split('/')
    .map((seg) => (seg ? encodeURIComponent(safeDecode(seg)) : ''))
    .join('/');
}

function normalizeShahiidUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl, SHAHIID_ORIGIN);
    if (!/^(?:www\.)?shahiid-anime\.net$/i.test(u.hostname)) return '';
    u.protocol = 'https:';
    u.pathname = encodePathSegments(u.pathname);
    return u.toString();
  } catch {
    return '';
  }
}

export function encodeShahiidEpId(epUrl: string): string {
  try {
    const u = new URL(epUrl, SHAHIID_ORIGIN);
    const cleanPath = safeDecode(u.pathname).replace(/^\/+|\/+$/g, '');
    return `shahiid_ep__${encodeURIComponent(cleanPath)}`;
  } catch {
    return epUrl;
  }
}

export function decodeShahiidEpIdToUrl(rawIdOrUrl: string): string {
  const s = String(rawIdOrUrl || '').trim();
  if (!s) return '';
  if (s.startsWith('http://') || s.startsWith('https://')) {
    return normalizeShahiidUrl(s);
  }
  if (s.startsWith('shahiid_ep__')) {
    const pathPart = safeDecode(s.slice('shahiid_ep__'.length)).replace(/^\/+|\/+$/g, '');
    if (!pathPart) return '';
    return normalizeShahiidUrl(`${SHAHIID_ORIGIN}/${pathPart}/`);
  }
  return '';
}

function decodeHtmlEntities(input: string): string {
  if (!input) return '';
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#039;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, h) => String.fromCharCode(parseInt(h, 16)));
}

function stripTags(input: string): string {
  return decodeHtmlEntities(String(input || '').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

export function isShahiidDubbedIndicator(text: string, url = ''): boolean {
  const decodedUrl = safeDecode(url);
  if (/\/(?:seriesDubbed|seasonsDubbed|episodesDubbed)(?:\/|$)/i.test(decodedUrl)) {
    return true;
  }
  return /مدبلج|مدبلجة|\bdub(?:bed)?\b/i.test(`${text} ${decodedUrl}`);
}

function cleanShahiidCardTitle(raw: string, keepDubLabel = false): string {
  let t = decodeHtmlEntities(raw || '')
    .replace(/\s+/g, ' ')
    .replace(/^(?:مشاهدة\s+وتحميل\s+|مشاهدة\s+)/i, '')
    .replace(/^(?:مسلسل\s+|أنمي\s+|انمي\s+)/i, '')
    .replace(/\s+مترجمة?\s*(?:أون\s*لاين|اون\s*لاين|اونلاين)?/gi, ' ')
    .replace(/\s+مشاهدة\s*(?:أون\s*لاين|اون\s*لاين)\+?تحميل/gi, ' ')
    .replace(/\s+(?:أون\s*لاين|اون\s*لاين|اونلاين)\b/gi, ' ')
    .replace(/\s+كامل(?:ة)?\b/gi, ' ')
    .trim();
  if (!keepDubLabel) {
    t = t.replace(/\s*مدبلجة?\s*(?:للعربية)?/gi, ' ').trim();
  }
  return t.replace(/\s+/g, ' ').trim();
}

function isSafeVideoUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    if (
      h === 'localhost' ||
      h === '127.0.0.1' ||
      h === '0.0.0.0' ||
      h.startsWith('10.') ||
      h.startsWith('192.168.') ||
      h.endsWith('.local') ||
      h.endsWith('.internal')
    ) {
      return false;
    }
    if (/^(?:hqq|waaw|netu)\./i.test(h)) return false;
    if (/cuty\.io|ouo\.io|ouo\.press|shrinkme\.|exe\.io|linkvertise\.|adf\.ly|adfly|sh\.st/i.test(h)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function normalizeShahiidHostName(rawHint: string, rawUrl: string): string {
  const combined = `${rawHint} ${rawUrl}`.toLowerCase();
  if (combined.includes('megamax') || combined.includes('share4max')) return 'MegaMax';
  if (combined.includes('ok.ru') || combined.includes('okru')) return 'Ok.ru';
  if (combined.includes('vk.com') || combined.includes('vkvideo')) return 'VK Video';
  if (combined.includes('videa')) return 'Videa';
  if (combined.includes('sendvid')) return 'Sendvid';
  if (combined.includes('mp4upload')) return 'MP4Upload';
  if (combined.includes('mega.nz') || /\bmega\b/.test(rawHint.toLowerCase())) return 'Mega';
  if (combined.includes('drive.google')) return 'Google Drive';
  if (combined.includes('dailymotion')) return 'Dailymotion';
  if (combined.includes('odysee')) return 'Odysee';
  if (combined.includes('streamtape')) return 'Streamtape';
  if (combined.includes('streamwish') || combined.includes('asnwish')) return 'Streamwish';
  if (combined.includes('filemoon')) return 'Filemoon';
  if (combined.includes('vidmoly')) return 'Vidmoly';
  if (combined.includes('dood') || combined.includes('d000')) return 'DoodStream';
  if (combined.includes('uqload')) return 'Uqload';
  if (combined.includes('gofile')) return 'Gofile';
  if (combined.includes('4shared')) return '4Shared';
  if (combined.includes('up-4ever')) return 'Up4ever';
  const cleanedHint = rawHint
    .replace(/\b(?:FHD|HD|SD|1080p|720p|480p|360p)\b/gi, '')
    .replace(/متعدد/g, '')
    .trim();
  return cleanedHint || 'Server';
}

function isMultiQualityWatchHost(name: string, url: string): boolean {
  return /megamax|share4max|ok\.ru|vk\.com|vkvideo|videa|dailymotion|odysee/i.test(`${name} ${url}`);
}

function mapShahiidQuality(label: string): ShahiidServerItem['quality'] {
  const l = label.toLowerCase();
  if (l.includes('fhd') || l.includes('1080')) return '1080p';
  if (l.includes('hd') || l.includes('720')) return '720p';
  if (l.includes('sd') || l.includes('480') || l.includes('360')) return '480p';
  return 'auto';
}

function cleanQuery(q: string): string {
  return String(q || '')
    .replace(/['’"`]/g, '')
    .replace(/\b(?:the\s+animation|tv|ova|ona|special)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeMatchText(s: string): string {
  return safeDecode(s || '')
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function scoreTitleMatch(query: string, candidateTitle: string, candidateUrl: string): number {
  const qNorm = normalizeMatchText(query);
  const tNorm = normalizeMatchText(`${candidateTitle} ${candidateUrl}`);
  if (!qNorm || !tNorm) return 0;
  if (tNorm === qNorm) return 100;
  const qTokens = qNorm.split(' ').filter((w) => w.length >= 2);
  if (qTokens.length === 0) return 0;
  let hits = 0;
  for (const tok of qTokens) {
    if (tNorm.includes(tok)) hits += 1;
  }
  const ratio = hits / qTokens.length;
  let score = ratio * 80;
  if (tNorm.includes(qNorm)) score += 20;
  return score;
}

export async function fetchShahiidHtml(
  url: string,
  timeoutMs = 6000,
  referer = SHAHIID_ORIGIN
): Promise<string> {
  const safeUrl = normalizeShahiidUrl(url);
  if (!safeUrl) throw new Error('Invalid Shahiid URL');

  const res = await fetch(safeUrl, {
    headers: {
      'User-Agent': SHAHIID_UA,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'ar,en-US;q=0.9,en;q=0.8',
      Referer: referer,
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`Shahiid HTTP ${res.status}`);
  const text = await res.text();
  if (text.includes('Just a moment') && text.includes('cf_chl')) {
    throw new Error('Shahiid Cloudflare challenge');
  }
  return text;
}

function pickBestPosterFromBlock(block: string): string {
  const srcsetMatch = block.match(/srcset=["']([^"']+)["']/i)?.[1];
  if (srcsetMatch) {
    const parts = srcsetMatch
      .split(',')
      .map((p) => p.trim().split(/\s+/))
      .filter((pair) => pair[0] && !pair[0].startsWith('data:'));
    if (parts.length > 0) {
      // Prefer ~350-768w poster instead of tiny 200w or giant uncompressed file
      const mid = parts.find((p) => /350w|400w|500w|723w|768w/i.test(p[1] || '')) || parts[parts.length - 1];
      if (mid?.[0]) return decodeHtmlEntities(mid[0]);
    }
  }
  const rawImg =
    block.match(/<img[^>]+(?:data-src|src)=["']([^"']+)["']/i)?.[1] || '';
  return rawImg && !rawImg.startsWith('data:') ? decodeHtmlEntities(rawImg) : '';
}

function parseShahiidOnePosters(html: string): {
  href: string;
  slug: string;
  title: string;
  posterUrl: string;
  rating: number | null;
  type: string;
  status: string;
  isDubbed: boolean;
}[] {
  const items: {
    href: string;
    slug: string;
    title: string;
    posterUrl: string;
    rating: number | null;
    type: string;
    status: string;
    isDubbed: boolean;
  }[] = [];
  const seen = new Set<string>();

  const parts = html.split(/<div\b[^>]*class=["'][^"']*\bone-poster\b[^"']*["'][^>]*>/i).slice(1);
  for (const part of parts) {
    const chunk = part.slice(0, 2600);
    const hrefRaw = chunk.match(/<a\b[^>]*href=["'](https?:\/\/[^"']*shahiid-anime\.net\/[^"']+)["']/i)?.[1] || '';
    const href = normalizeShahiidUrl(decodeHtmlEntities(hrefRaw));
    if (!href || seen.has(href)) continue;

    const h2Title = stripTags(chunk.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i)?.[1] || '');
    const altTitle = decodeHtmlEntities(chunk.match(/alt=["']([^"']+)["']/i)?.[1] || '');
    const rawTitle = h2Title || altTitle;
    if (!rawTitle) continue;

    const posterUrl = pickBestPosterFromBlock(chunk);
    const ratingStr = stripTags(chunk.match(/class=["'][^"']*rated-poster[^"']*["'][^>]*>([\s\S]*?)<\/span>/i)?.[1] || '');
    const ratingNum = parseFloat(ratingStr);
    const rating = !isNaN(ratingNum) && ratingNum > 0 ? ratingNum : null;

    const typeRaw = stripTags(chunk.match(/class=["'][^"']*poster-type[^"']*["'][^>]*>([\s\S]*?)<\/span>/i)?.[1] || '');
    const statusRaw = stripTags(chunk.match(/class=["'][^"']*poster-completed[^"']*["'][^>]*>([\s\S]*?)<\/span>/i)?.[1] || '');

    let slug = '';
    try {
      const u = new URL(href);
      const segs = u.pathname.split('/').filter(Boolean);
      slug = safeDecode(segs[segs.length - 1] || '');
    } catch {}
    if (!slug) continue;

    seen.add(href);
    items.push({
      href,
      slug,
      title: rawTitle,
      posterUrl,
      rating,
      type: typeRaw || 'TV',
      status: statusRaw.includes('مكتمل') ? 'مكتمل' : 'مستمر',
      isDubbed: isShahiidDubbedIndicator(rawTitle, href),
    });
  }
  return items;
}

/**
 * 1. Fetch Dubbed Anime catalog from shahiid-anime.net/seriesDubbed/
 */
export async function fetchShahiidDubbedCatalog(
  page = 1
): Promise<{ items: ShahiidCatalogCard[]; hasNext: boolean }> {
  const safePage = Math.max(1, Math.floor(Number(page) || 1));
  const url =
    safePage > 1
      ? `${SHAHIID_ORIGIN}/seriesDubbed/page/${safePage}/`
      : `${SHAHIID_ORIGIN}/seriesDubbed/`;

  try {
    const html = await fetchShahiidHtml(url, 6500);
    const cards = parseShahiidOnePosters(html);
    const items: ShahiidCatalogCard[] = cards
      .filter((c) => /\/seriesDubbed\//i.test(c.href) || c.isDubbed)
      .map((c) => {
        const cleanTitle = cleanShahiidCardTitle(c.title, false) || c.title;
        const safeSlug = encodeURIComponent(c.slug);
        const canonicalId = `shahiid_dub__${safeSlug}`;
        return {
          _id: canonicalId,
          id: canonicalId,
          slug: c.slug,
          title: cleanTitle,
          posterUrl: c.posterUrl,
          rating: c.rating,
          type: c.type || 'TV',
          status: c.status,
          link: c.href,
          isDubbed: true,
        };
      });

    const nextPattern = new RegExp(`/seriesDubbed/page/${safePage + 1}/`, 'i');
    const hasNext =
      nextPattern.test(html) ||
      /class=["'][^"']*next(?:-page)?[^"']*["']/i.test(html) ||
      items.length >= 24;

    return { items, hasNext };
  } catch {
    return { items: [], hasNext: false };
  }
}

/**
 * 2. Fetch Recent Subbed Episodes from shahiid-anime.net/episodes/ (excludes dubbed!)
 */
export async function fetchShahiidRecentEpisodes(page = 1): Promise<
  {
    id: string;
    title: string;
    episode: string;
    link: string;
    imageUrl: string;
    rating: number;
  }[]
> {
  const safePage = Math.max(1, Math.floor(Number(page) || 1));
  const url =
    safePage > 1 ? `${SHAHIID_ORIGIN}/episodes/page/${safePage}/` : `${SHAHIID_ORIGIN}/episodes/`;

  try {
    const html = await fetchShahiidHtml(url, 6500);
    const cards = parseShahiidOnePosters(html);
    const out: {
      id: string;
      title: string;
      episode: string;
      link: string;
      imageUrl: string;
      rating: number;
    }[] = [];

    for (const c of cards) {
      if (c.isDubbed) continue;
      if (!/\/episodes\//i.test(c.href)) continue;

      const epMatch =
        c.title.match(/(?:الحلقة|حلقة|ep(?:isode)?)\s*(\d+)/i) ||
        safeDecode(c.href).match(/(?:الحلقة|ep(?:isode)?)-0*(\d+)(?:-|$|\/)/i);
      const epNum = epMatch?.[1] || '1';

      const baseTitle = cleanShahiidCardTitle(
        c.title.replace(/(?:الحلقة|حلقة)\s*\d+.*$/i, '').trim()
      );
      if (!baseTitle) continue;

      out.push({
        id: encodeShahiidEpId(c.href),
        title: baseTitle,
        episode: epNum,
        link: c.href,
        imageUrl: c.posterUrl,
        rating: c.rating || 8.5,
      });
    }
    return out;
  } catch {
    return [];
  }
}

function extractEpisodeNumberFromLink(href: string, text: string): string {
  const decoded = safeDecode(href);
  const m =
    text.match(/(?:الحلقة|حلقة|ep(?:isode)?)\s*0*(\d+)/i) ||
    decoded.match(/-(?:الحلقة|ep(?:isode)?)-0*(\d+)(?:-|$|\/)/i) ||
    text.match(/\b(\d+)\b/);
  return m?.[1] ? String(parseInt(m[1], 10) || m[1]) : '';
}

function parseEpisodesFromSeasonHtml(
  html: string,
  seasonNumber: number,
  wantDubbed: boolean
): ShahiidEpisodeItem[] {
  const items: ShahiidEpisodeItem[] = [];
  const seenUrls = new Set<string>();
  const linkRe = /<a\b[^>]*href=["'](https?:\/\/[^"']*shahiid-anime\.net\/(?:episodes|episodesDubbed)\/[^"'?#]+[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;

  while ((m = linkRe.exec(html)) !== null) {
    const rawHref = decodeHtmlEntities(m[1] || '').trim();
    const href = normalizeShahiidUrl(rawHref);
    if (!href || seenUrls.has(href)) continue;
    if (/\/(?:episodes|episodesDubbed)\/?$/i.test(href)) continue;

    const anchorText = stripTags(m[2] || '');
    if (wantDubbed) {
      if (!isShahiidDubbedIndicator(anchorText, href)) continue;
    } else if (isShahiidDubbedIndicator(anchorText, href)) {
      continue;
    }

    const num = extractEpisodeNumberFromLink(href, anchorText);
    if (!num) continue;

    seenUrls.add(href);
    items.push({
      id: encodeShahiidEpId(href),
      num,
      title: anchorText && !/^مشاهدة\s+الحلقة$/i.test(anchorText) ? anchorText : `الحلقة ${num}`,
      link: href,
      seasonNumber,
    });
  }

  return items;
}

function parseSeasonPaginationCount(html: string): number {
  let maxEpp = 1;
  const re = /[?&]epp=(\d+)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const n = parseInt(m[1], 10);
    if (!isNaN(n) && n > maxEpp) maxEpp = n;
  }
  return maxEpp;
}

async function fetchAllEpisodesForSeasonUrl(
  seasonUrl: string,
  seasonNumber: number,
  wantDubbed: boolean,
  maxPagesToFetch = 6
): Promise<{
  episodes: ShahiidEpisodeItem[];
  malId?: string;
  posterUrl?: string;
  description?: string;
}> {
  const cleanSeasonUrl = normalizeShahiidUrl(seasonUrl);
  if (!cleanSeasonUrl) return { episodes: [] };

  const html1 = await fetchShahiidHtml(cleanSeasonUrl, 5500).catch(() => '');
  if (!html1) return { episodes: [] };

  const malId = html1.match(/myanimelist\.net\/anime\/(\d+)/i)?.[1];
  const posterUrl =
    html1.match(/property=["']og:image["'][^>]*content=["']([^"']+)["']/i)?.[1] ||
    html1.match(/class=["'][^"']*poster[^"']*["'][\s\S]{0,400}<img[^>]+src=["']([^"']+)["']/i)?.[1] ||
    '';
  const descMatch =
    html1.match(/class=["'][^"']*(?:story|anime-story|desc)[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] || '';
  const description = stripTags(descMatch);

  const epsMap = new Map<string, ShahiidEpisodeItem>();
  for (const ep of parseEpisodesFromSeasonHtml(html1, seasonNumber, wantDubbed)) {
    epsMap.set(`${ep.seasonNumber}:${ep.num}`, ep);
  }

  const totalPages = Math.min(maxPagesToFetch, parseSeasonPaginationCount(html1));
  if (totalPages > 1) {
    const baseClean = cleanSeasonUrl.split('?')[0];
    const pageNums = Array.from({ length: totalPages - 1 }, (_, i) => i + 2);
    const pageHtmls = await Promise.all(
      pageNums.map((p) => fetchShahiidHtml(`${baseClean}?epp=${p}`, 4500, cleanSeasonUrl).catch(() => ''))
    );
    for (const pHtml of pageHtmls) {
      if (!pHtml) continue;
      for (const ep of parseEpisodesFromSeasonHtml(pHtml, seasonNumber, wantDubbed)) {
        const k = `${ep.seasonNumber}:${ep.num}`;
        if (!epsMap.has(k)) epsMap.set(k, ep);
      }
    }
  }

  const episodes = Array.from(epsMap.values()).sort(
    (a, b) => (parseInt(a.num, 10) || 0) - (parseInt(b.num, 10) || 0)
  );
  return { episodes, malId, posterUrl, description };
}

function extractSeasonsFromSeriesHtml(
  html: string,
  wantDubbed: boolean
): { url: string; title: string; seasonNumber: number }[] {
  const out: { url: string; title: string; seasonNumber: number }[] = [];
  const seen = new Set<string>();
  const re = /<a\b[^>]*href=["'](https?:\/\/[^"']*shahiid-anime\.net\/(?:seasons|seasonsDubbed)\/[^"'?#]+[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;

  while ((m = re.exec(html)) !== null) {
    const href = normalizeShahiidUrl(decodeHtmlEntities(m[1] || ''));
    if (!href || seen.has(href)) continue;
    if (/url_rapport=/i.test(href)) continue;
    const rawTxt = stripTags(m[2] || '');
    if (wantDubbed) {
      if (!isShahiidDubbedIndicator(rawTxt, href)) continue;
    } else if (isShahiidDubbedIndicator(rawTxt, href)) {
      continue;
    }
    seen.add(href);

    let seasonNumber = out.length + 1;
    const sm =
      rawTxt.match(/(?:الموسم|موسم|season|part)\s*(\d+)/i) ||
      safeDecode(href).match(/(?:season|part)-?(\d+)/i);
    if (sm?.[1]) seasonNumber = parseInt(sm[1], 10) || seasonNumber;
    else if (/الثاني/.test(rawTxt)) seasonNumber = 2;
    else if (/الثالث/.test(rawTxt)) seasonNumber = 3;
    else if (/الرابع/.test(rawTxt)) seasonNumber = 4;

    out.push({
      url: href,
      title: rawTxt || `الموسم ${seasonNumber}`,
      seasonNumber,
    });
  }
  return out;
}

/**
 * 3. Fetch full Dubbed Anime details directly from shahiid-anime.net/seriesDubbed/<slug>/
 */
export async function fetchShahiidDubbedDetails(
  rawIdOrSlug: string,
  preferredSeasonNum?: number
): Promise<ShahiidAnimeDetails | null> {
  const cleanSlug = safeDecode(String(rawIdOrSlug || '').replace(/^shahiid_dub__/i, '').trim())
    .replace(/^\/+|\/+$/g, '');
  if (!cleanSlug) return null;

  const seriesUrl = normalizeShahiidUrl(`${SHAHIID_ORIGIN}/seriesDubbed/${encodeURIComponent(cleanSlug)}/`);
  if (!seriesUrl) return null;

  try {
    const html = await fetchShahiidHtml(seriesUrl, 6000);
    const h1Title = stripTags(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '');
    const title = cleanShahiidCardTitle(h1Title, false) || cleanSlug.replace(/[-_]/g, ' ');
    const malId = html.match(/myanimelist\.net\/anime\/(\d+)/i)?.[1];
    const posterUrl =
      decodeHtmlEntities(html.match(/property=["']og:image["'][^>]*content=["']([^"']+)["']/i)?.[1] || '') ||
      pickBestPosterFromBlock(html);
    const descMatch =
      html.match(/class=["'][^"']*(?:story|anime-story|desc)[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] || '';
    const description = stripTags(descMatch);

    const seasons = extractSeasonsFromSeriesHtml(html, true);
    let episodes: ShahiidEpisodeItem[] = [];
    const seasonsList: ShahiidAnimeDetails['seasonsList'] = [];

    if (seasons.length > 0) {
      const targetSeason =
        (preferredSeasonNum
          ? seasons.find((s) => s.seasonNumber === preferredSeasonNum)
          : undefined) || seasons[0];

      seasons.forEach((s) => {
        seasonsList.push({
          id: s.url,
          title: cleanShahiidCardTitle(s.title, false) || `الموسم ${s.seasonNumber}`,
          link: s.url,
          seasonNumber: s.seasonNumber,
        });
      });

      const fetched = await fetchAllEpisodesForSeasonUrl(targetSeason.url, targetSeason.seasonNumber, true, 6);
      episodes = fetched.episodes;
    } else {
      // Check if seriesDubbed page lists episodes directly or is a single film (.buttosn)
      const directEps = parseEpisodesFromSeasonHtml(html, 1, true);
      if (directEps.length > 0) {
        episodes = directEps;
      } else if (/class=["'][^"']*buttosn/i.test(html)) {
        episodes = [
          {
            id: encodeShahiidEpId(seriesUrl),
            num: '1',
            title: `${title} مدبلج`,
            link: seriesUrl,
            seasonNumber: 1,
          },
        ];
      }
    }

    const canonicalId = `shahiid_dub__${encodeURIComponent(cleanSlug)}`;
    return {
      _id: canonicalId,
      slug: cleanSlug,
      malId,
      title,
      posterUrl,
      description,
      type: 'TV',
      status: episodes.length > 0 ? 'مكتمل' : 'مستمر',
      isDubbed: true,
      shahiidUrl: seriesUrl,
      episodes,
      seasonsList,
    };
  } catch {
    return null;
  }
}

/**
 * 4. Search Subbed Anime on Shahiid Anime and fetch details/episodes (strictly excludes dubbed!)
 */
export async function searchShahiidSubbedAnimeDetails(
  candidateTitles: string[],
  requestedSeasonNum?: number,
  targetMalId?: string
): Promise<ShahiidAnimeDetails | null> {
  const queries: string[] = [];
  for (const t of candidateTitles) {
    const cleaned = cleanQuery(t);
    if (cleaned && cleaned.length >= 2 && !queries.includes(cleaned)) {
      queries.push(cleaned);
    }
  }
  if (queries.length === 0) return null;

  const queryHasMovie = /\b(?:movie|film)\b|فيلم|فلم/i.test(candidateTitles.join(' '));
  let matchedUrl = '';
  let matchedTitle = '';
  let matchedPoster = '';
  let matchedSlug = '';

  for (const q of queries.slice(0, 3)) {
    try {
      const searchHtml = await fetchShahiidHtml(
        `${SHAHIID_ORIGIN}/?s=${encodeURIComponent(q)}`,
        5000
      );
      const cards = parseShahiidOnePosters(searchHtml).filter((c) => {
        if (c.isDubbed) return false;
        if (!/\/(?:series|seasons|anime)\//i.test(c.href)) return false;
        const isMovieCard = /\/anime\//i.test(c.href) || c.type.toLowerCase().includes('movie');
        if (!queryHasMovie && isMovieCard) return false;
        return true;
      });

      if (cards.length === 0) continue;

      // Prefer /series/ or /seasons/ over /anime/ for TV shows, and score by title similarity
      let best: { card: (typeof cards)[number]; score: number } | null = null;
      for (const c of cards) {
        let sc = scoreTitleMatch(q, cleanShahiidCardTitle(c.title), c.href);
        if (/\/series\//i.test(c.href)) sc += 8;
        else if (/\/seasons\//i.test(c.href)) sc += 4;
        if (!best || sc > best.score) best = { card: c, score: sc };
      }

      if (best && best.score >= 35) {
        matchedUrl = best.card.href;
        matchedTitle = cleanShahiidCardTitle(best.card.title);
        matchedPoster = best.card.posterUrl;
        matchedSlug = best.card.slug;
        break;
      }
    } catch {}
  }

  if (!matchedUrl) return null;

  try {
    const pageHtml = await fetchShahiidHtml(matchedUrl, 5500);
    const pageMalId = pageHtml.match(/myanimelist\.net\/anime\/(\d+)/i)?.[1];
    if (targetMalId && pageMalId && targetMalId !== pageMalId && !/\/series\//i.test(matchedUrl)) {
      return null;
    }

    let episodes: ShahiidEpisodeItem[] = [];
    const seasonsList: ShahiidAnimeDetails['seasonsList'] = [];
    let resolvedMalId = pageMalId;

    if (/\/series\//i.test(matchedUrl)) {
      const seasons = extractSeasonsFromSeriesHtml(pageHtml, false);
      if (seasons.length > 0) {
        const targetSeason =
          (requestedSeasonNum
            ? seasons.find((s) => s.seasonNumber === requestedSeasonNum)
            : undefined) || seasons[0];
        seasons.forEach((s) => {
          seasonsList.push({
            id: s.url,
            title: cleanShahiidCardTitle(s.title) || `الموسم ${s.seasonNumber}`,
            link: s.url,
            seasonNumber: s.seasonNumber,
          });
        });
        const fetched = await fetchAllEpisodesForSeasonUrl(
          targetSeason.url,
          targetSeason.seasonNumber,
          false,
          4
        );
        episodes = fetched.episodes;
        if (fetched.malId) resolvedMalId = fetched.malId;
      }
    } else if (/\/seasons\//i.test(matchedUrl)) {
      const fetched = await fetchAllEpisodesForSeasonUrl(
        matchedUrl,
        requestedSeasonNum || 1,
        false,
        4
      );
      episodes = fetched.episodes;
      if (fetched.malId) resolvedMalId = fetched.malId;
    } else if (/\/anime\//i.test(matchedUrl) && /class=["'][^"']*buttosn/i.test(pageHtml)) {
      episodes = [
        {
          id: encodeShahiidEpId(matchedUrl),
          num: '1',
          title: matchedTitle || 'فيلم',
          link: matchedUrl,
          seasonNumber: 1,
        },
      ];
    }

    return {
      slug: matchedSlug,
      malId: resolvedMalId,
      title: matchedTitle || matchedSlug,
      posterUrl: matchedPoster,
      isDubbed: false,
      shahiidUrl: matchedUrl,
      episodes,
      seasonsList,
    };
  } catch {
    return null;
  }
}

/**
 * 5. Extract watch + download servers from any Shahiid Anime episode/film page URL
 */
export async function extractShahiidServersFromEpisodeUrl(epUrl: string): Promise<{
  watch: ShahiidServerItem[];
  download: ShahiidServerItem[];
}> {
  const safeEpUrl = normalizeShahiidUrl(epUrl);
  if (!safeEpUrl) return { watch: [], download: [] };

  try {
    const epHtml = await fetchShahiidHtml(safeEpUrl, 5500);
    const btnRe = /<(?:a|button|li)\b[^>]*class=["'][^"']*buttosn[^"']*["'][^>]*>([\s\S]*?)<\/(?:a|button|li)>/gi;
    const btns: {
      post: string;
      serverId: string;
      serv: string;
      isFilm: string;
      label: string;
    }[] = [];

    let m: RegExpExecArray | null;
    while ((m = btnRe.exec(epHtml)) !== null) {
      const tag = m[0];
      const post = tag.match(/data-post=["']([^"']+)["']/i)?.[1]?.trim() || '';
      const serverId = tag.match(/data-server-id=["']([^"']+)["']/i)?.[1]?.trim() || '';
      const serv = tag.match(/data-serv=["']([^"']+)["']/i)?.[1]?.trim() || '';
      const isFilm = tag.match(/data-is_film=["']([^"']+)["']/i)?.[1]?.trim() || '';
      const label = stripTags(m[1] || '');
      if (!post || !serv) continue;
      if (/\bhqq\b|netu|waaw/i.test(label)) continue;
      if (btns.some((b) => b.serv === serv && b.post === post)) continue;
      btns.push({ post, serverId, serv, isFilm, label });
    }

    const dlPostId =
      epHtml.match(/\?download=(\d+)/i)?.[1] ||
      btns[0]?.post ||
      '';

    const [ajaxSettled, dlSettled] = await Promise.all([
      Promise.allSettled(
        btns.slice(0, 10).map(async (b) => {
          const qs = new URLSearchParams({
            action: 'codecanal_ajax_request',
            post: b.post,
            server_id: b.serverId,
            is_film: b.isFilm,
            serv: b.serv,
          });
          const res = await fetch(`${SHAHIID_ORIGIN}/wp-admin/admin-ajax.php?${qs.toString()}`, {
            headers: {
              'User-Agent': SHAHIID_UA,
              Accept: 'text/html, */*; q=0.8',
              Referer: safeEpUrl,
              'X-Requested-With': 'XMLHttpRequest',
            },
            signal: AbortSignal.timeout(4500),
          });
          if (!res.ok) return null;
          const bodyText = await res.text();
          let embedUrl =
            bodyText.match(/<iframe[^>]+src=["']([^"']+)["']/i)?.[1]?.trim() || '';
          embedUrl = decodeHtmlEntities(embedUrl).replace(/\\\//g, '/').trim();
          if (embedUrl.startsWith('//')) embedUrl = `https:${embedUrl}`;
          if (!embedUrl || !isSafeVideoUrl(embedUrl)) return null;

          if (/megamax|share4max/i.test(embedUrl)) {
            embedUrl = embedUrl.replace(/\/e\/([A-Za-z0-9_-]+)/i, '/iframe/$1');
          }

          const serverName = normalizeShahiidHostName(b.label, embedUrl);
          const quality: ShahiidServerItem['quality'] = isMultiQualityWatchHost(serverName, embedUrl)
            ? 'multi'
            : mapShahiidQuality(b.label);

          return {
            serverName,
            url: embedUrl,
            type: 'iframe',
            quality,
            category: 'watch',
          } as ShahiidServerItem;
        })
      ),
      dlPostId
        ? fetchShahiidHtml(`${SHAHIID_ORIGIN}/?download=${dlPostId}`, 4000, safeEpUrl).catch(() => '')
        : Promise.resolve(''),
    ]);

    const watch: ShahiidServerItem[] = [];
    for (const r of ajaxSettled) {
      if (r.status === 'fulfilled' && r.value) {
        const srv = r.value;
        const megaId = srv.url.match(/https?:\/\/[^/]*(?:megamax|share4max)[^/]*\/iframe\/([A-Za-z0-9_-]+)/i)?.[1];
        if (megaId && watch.some((w) => w.url.includes(megaId))) continue;
        if (!watch.some((w) => w.url === srv.url)) watch.push(srv);
      }
    }

    const download: ShahiidServerItem[] = [];
    if (dlSettled) {
      const aRe = /<a\b[^>]*href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
      let am: RegExpExecArray | null;
      while ((am = aRe.exec(dlSettled)) !== null) {
        const href = decodeHtmlEntities(am[1] || '').trim();
        const label = stripTags(am[2] || '');
        if (!href || /shahiid-anime\.net|facebook\.|twitter\.|instagram\.|youtube\.|t\.me/i.test(href)) {
          continue;
        }
        if (!isSafeVideoUrl(href)) continue;
        if (/megamax\.me\/?$/i.test(href)) continue;
        const srvName = normalizeShahiidHostName(label, href);
        const q = mapShahiidQuality(label);
        if (!download.some((d) => d.url === href)) {
          download.push({
            serverName: srvName,
            url: href,
            type: 'direct',
            quality: q === 'auto' ? '1080p' : q,
            category: 'download',
          });
        }
      }
    }

    return { watch, download };
  } catch {
    return { watch: [], download: [] };
  }
}

/**
 * 6. Full Search + Season + ?epp=N lookup + AJAX Server extraction on Shahiid Anime
 */
export async function searchShahiidAndExtractServers(
  candidateTitles: string[],
  epNum: string | number,
  seasonNumber = 1,
  isDubbed = false,
  directEpisodeUrl?: string
): Promise<{ watch: ShahiidServerItem[]; download: ShahiidServerItem[] }> {
  // Fast direct hit when we already have the exact Shahiid episode URL
  if (directEpisodeUrl) {
    const resolvedDirect = decodeShahiidEpIdToUrl(directEpisodeUrl) || normalizeShahiidUrl(directEpisodeUrl);
    if (resolvedDirect) {
      const directRes = await extractShahiidServersFromEpisodeUrl(resolvedDirect);
      if (directRes.watch.length > 0 || directRes.download.length > 0) return directRes;
    }
  }

  const cleanEp = String(parseInt(String(epNum), 10) || epNum).trim();
  if (!cleanEp) return { watch: [], download: [] };
  const targetEpInt = parseInt(cleanEp, 10) || 1;

  const queries: string[] = [];
  for (const t of candidateTitles) {
    const cleaned = cleanQuery(t);
    if (cleaned && cleaned.length >= 2 && !queries.includes(cleaned)) {
      queries.push(cleaned);
    }
  }
  if (queries.length === 0) return { watch: [], download: [] };

  const queryHasMovie = /\b(?:movie|film)\b|فيلم|فلم/i.test(candidateTitles.join(' '));
  let matchedPageUrl = '';

  for (const q of queries.slice(0, 3)) {
    try {
      const searchHtml = await fetchShahiidHtml(
        `${SHAHIID_ORIGIN}/?s=${encodeURIComponent(q)}`,
        4800
      );
      const cards = parseShahiidOnePosters(searchHtml).filter((c) => {
        if (isDubbed ? !c.isDubbed : c.isDubbed) return false;
        if (!/\/(?:series|seriesDubbed|seasons|seasonsDubbed|anime)\//i.test(c.href)) return false;
        const isMovieCard = /\/anime\//i.test(c.href) || c.type.toLowerCase().includes('movie');
        if (!queryHasMovie && isMovieCard) return false;
        return true;
      });

      if (cards.length === 0) continue;

      let best: { href: string; score: number } | null = null;
      for (const c of cards) {
        let sc = scoreTitleMatch(q, cleanShahiidCardTitle(c.title, isDubbed), c.href);
        if (/\/(?:series|seriesDubbed)\//i.test(c.href)) sc += 8;
        else if (/\/(?:seasons|seasonsDubbed)\//i.test(c.href)) sc += 4;
        if (!best || sc > best.score) best = { href: c.href, score: sc };
      }

      if (best && best.score >= 35) {
        matchedPageUrl = best.href;
        break;
      }
    } catch {}
  }

  if (!matchedPageUrl) return { watch: [], download: [] };

  try {
    const pageHtml = await fetchShahiidHtml(matchedPageUrl, 5000);
    if (/\/anime\//i.test(matchedPageUrl) && /class=["'][^"']*buttosn/i.test(pageHtml)) {
      return await extractShahiidServersFromEpisodeUrl(matchedPageUrl);
    }

    let seasonUrl = matchedPageUrl;
    let seasonHtml = pageHtml;

    if (/\/(?:series|seriesDubbed)\//i.test(matchedPageUrl)) {
      const seasons = extractSeasonsFromSeriesHtml(pageHtml, isDubbed);
      if (seasons.length > 0) {
        const chosenSeason =
          seasons.find((s) => s.seasonNumber === Number(seasonNumber || 1)) || seasons[0];
        seasonUrl = chosenSeason.url;
        seasonHtml = await fetchShahiidHtml(seasonUrl, 5000, matchedPageUrl).catch(() => '');
      }
    }

    if (!seasonHtml) return { watch: [], download: [] };

    const findTargetEp = (htmlDoc: string): string => {
      const eps = parseEpisodesFromSeasonHtml(htmlDoc, Number(seasonNumber || 1), isDubbed);
      const exact = eps.find((e) => e.num === cleanEp || parseInt(e.num, 10) === targetEpInt);
      return exact?.link || '';
    };

    let epUrl = findTargetEp(seasonHtml);
    if (!epUrl) {
      const maxPages = parseSeasonPaginationCount(seasonHtml);
      if (maxPages > 1) {
        const estimatedEpp = Math.min(maxPages, Math.max(2, Math.ceil(targetEpInt / 20)));
        const candidateEpps = Array.from(
          new Set([estimatedEpp, estimatedEpp - 1, estimatedEpp + 1, maxPages].filter((p) => p >= 2 && p <= maxPages))
        );
        const baseClean = seasonUrl.split('?')[0];
        for (const p of candidateEpps.slice(0, 3)) {
          const pHtml = await fetchShahiidHtml(`${baseClean}?epp=${p}`, 4500, seasonUrl).catch(() => '');
          if (!pHtml) continue;
          const found = findTargetEp(pHtml);
          if (found) {
            epUrl = found;
            break;
          }
        }
      }
    }

    if (!epUrl) return { watch: [], download: [] };
    return await extractShahiidServersFromEpisodeUrl(epUrl);
  } catch {
    return { watch: [], download: [] };
  }
}
