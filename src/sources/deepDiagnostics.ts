// Pure-JS Deep Source Diagnostics Engine
// Tests each registered anime/manga source end-to-end:
//   - Reachability, redirects, latency, and real Cloudflare JS challenge detection
//   - Works count, episodes/chapters count, locked/paid chapters count
//   - Watch servers & download servers (anime) or sample chapter pages (manga)
// Compatible with Node.js Express, Cloudflare Workers (--platform=neutral), Browser Vite, and Capacitor APK.

import {
  getOrderedSources,
  getSourceOrigins,
  recordResolvedOriginRedirect,
  sanitizeSourceOriginUrl,
  type MediaCategory,
  type SourceConfig,
  type SourceDeepTestResult,
} from './registry';

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const APP_API_UA = 'OtakuHub/1.0';

export function detectRealCloudflareChallenge(
  status: number,
  body: string,
  headers?: Headers | Record<string, string>,
): boolean {
  const getHeader = (name: string): string => {
    if (!headers) return '';
    if (typeof (headers as Headers).get === 'function') {
      return String((headers as Headers).get(name) || '');
    }
    const lower = name.toLowerCase();
    for (const [k, v] of Object.entries(headers as Record<string, string>)) {
      if (k.toLowerCase() === lower) return String(v || '');
    }
    return '';
  };

  if (/challenge/i.test(getHeader('cf-mitigated'))) return true;
  if (!body) return false;
  // Ignore harmless login/comment Turnstile CSS stylesheets on working 200 OK sites (e.g. 3asq.online)
  if (status >= 200 && status < 300 && body.length > 25000) return false;
  return (
    /<title[^>]*>\s*Just a moment\.{0,3}\s*<\/title>/i.test(body) ||
    /window\._cf_chl_opt|\/cdn-cgi\/challenge-platform\/h\/|id=["']challenge-form["']|cf-browser-verification/i.test(
      body.slice(0, 12000),
    ) ||
    (status === 403 && /bot challenge not passed|verify you are human|checking your browser/i.test(body.slice(0, 4000)))
  );
}

export interface DeepHttpResult {
  ok: boolean;
  status: number;
  url: string;
  finalOrigin: string;
  latencyMs: number;
  text: string;
  cfChallenge: boolean;
  error?: string;
}

export type DeepHttpFetcher = (
  url: string,
  headers: Record<string, string>,
  timeoutMs: number,
  init?: { method?: 'GET' | 'POST'; body?: string },
) => Promise<DeepHttpResult>;

type HttpResult = DeepHttpResult;

async function safeGet(
  url: string,
  headers: Record<string, string>,
  timeoutMs: number,
  init?: { method?: 'GET' | 'POST'; body?: string },
  customFetcher?: DeepHttpFetcher,
): Promise<HttpResult> {
  if (customFetcher) {
    return customFetcher(url, headers, timeoutMs, init);
  }
  const startedAt = Date.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: init?.method || 'GET',
      headers,
      body: init?.body,
      redirect: 'follow',
      signal: ctrl.signal,
    });
    const text = await res.text().catch(() => '');
    const latencyMs = Math.max(1, Date.now() - startedAt);
    let finalOrigin = '';
    try {
      finalOrigin = new URL(res.url || url).origin;
    } catch {}
    const cfChallenge = detectRealCloudflareChallenge(res.status, text, res.headers);
    return {
      ok: res.status >= 200 && res.status < 400 && !cfChallenge,
      status: res.status,
      url: res.url || url,
      finalOrigin,
      latencyMs,
      text,
      cfChallenge,
    };
  } catch (err: any) {
    const isAbort = err?.name === 'AbortError';
    return {
      ok: false,
      status: isAbort ? 504 : 0,
      url,
      finalOrigin: '',
      latencyMs: Math.max(1, Date.now() - startedAt),
      text: '',
      cfChallenge: false,
      error: isAbort ? 'انتهت المهلة (Timeout)' : String(err?.message || 'خطأ شبكة').slice(0, 120),
    };
  } finally {
    clearTimeout(timer);
  }
}

function defaultHeadersForSource(source: SourceConfig, origin: string): Record<string, string> {
  if (source.adapter === 'mangadex_api') {
    return { 'User-Agent': APP_API_UA, Accept: 'application/json' };
  }
  return {
    'User-Agent': BROWSER_UA,
    Accept: 'text/html,application/json,application/xhtml+xml,*/*;q=0.8',
    'Accept-Language': 'ar-EG,ar;q=0.9,en-US;q=0.8,en;q=0.7',
    Referer: source.referer || `${origin}/`,
  };
}

function uniqueMatches(text: string, regex: RegExp, limit = 50): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null) {
    const val = String(m[1] || m[0] || '').trim();
    if (!val || seen.has(val)) continue;
    seen.add(val);
    out.push(val);
    if (out.length >= limit) break;
  }
  return out;
}

function stripTags(raw: string): string {
  return String(raw || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function countWatchAndDownloadFromHtml(html: string): { watch: number; download: number } {
  const watchUrls = new Set<string>();
  const dlUrls = new Set<string>();

  const normalized = html.replace(/\\"/g, '"').replace(/\\u0026/gi, '&').replace(/\\\//g, '/');
  const normUrl = (raw: string): string => {
    const clean = String(raw || '').trim();
    if (!clean) return '';
    if (clean.startsWith('//')) return `https:${clean}`;
    return clean;
  };

  const tryDecodeBase64Url = (raw: string): string => {
    const val = String(raw || '').trim();
    if (!val) return '';
    if (val.startsWith('//')) return `https:${val}`;
    if (/^https?:\/\//i.test(val)) return val;
    if (/^[A-Za-z0-9+/=_-]{16,}$/.test(val) && typeof atob === 'function') {
      try {
        const padded = val.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(val.length / 4) * 4, '=');
        const decoded = atob(padded).trim();
        if (decoded.startsWith('//')) return `https:${decoded}`;
        if (/^https?:\/\//i.test(decoded)) return decoded;
      } catch {}
    }
    return '';
  };

  for (const m of normalized.matchAll(/<(?:iframe|source)\b[^>]*src=["']((?:https?:)?\/\/[^"']+)["']/gi)) {
    const u = normUrl(m[1]);
    if (!u || /googletagmanager|facebook\.com|disqus|doubleclick|googlesyndication|adserver|recaptcha|cloudflare/i.test(u)) continue;
    watchUrls.add(u);
  }
  for (const m of normalized.matchAll(/data-(?:embed|link|url|src|server|video|watch)=["']([^"']+)["']/gi)) {
    const u = tryDecodeBase64Url(m[1]);
    if (!u || /^https?:\/\/[0-9a-f]{32,}\/?$/i.test(u)) continue;
    if (/googletagmanager|facebook\.com|doubleclick|googlesyndication|adserver|gravatar|wp-content|fonts\.|gstatic/i.test(u)) continue;
    watchUrls.add(u);
  }
  // Next.js RSC JSON servers (e.g. AnimeNest: "name":"...","embedUrl":"https://...")
  for (const m of normalized.matchAll(/"embedUrl"\s*:\s*"(https?:\/\/[^"]+)"/gi)) {
    const u = normUrl(m[1]);
    if (u && !/googletagmanager|recaptcha|cloudflare/i.test(u)) watchUrls.add(u);
  }
  // Direct inline player JS stream sources (e.g. Anime3rb)
  for (const m of normalized.matchAll(/(?:file|src|url)\s*:\s*["'](https?:\/\/[^"']+\.(?:mp4|m3u8)[^"']*)["']/gi)) {
    const u = normUrl(m[1]);
    if (u) watchUrls.add(u);
  }
  // Anime4Up AJAX server & download buttons (data-a4sl-watch / data-watch / data-a4sl-download)
  for (const m of normalized.matchAll(/\bdata-a4sl-watch=["']([^"']+)["']/gi)) {
    const id = (m[1] || '').trim();
    if (id) watchUrls.add(`a4sl-watch:${id}`);
  }
  for (const m of normalized.matchAll(/\bdata-watch=["']([^"']+)["']/gi)) {
    const val = (m[1] || '').trim();
    if (val) watchUrls.add(`data-watch:${val}`);
  }
  for (const m of normalized.matchAll(/\bdata-a4sl-download=["']([^"']+)["']/gi)) {
    const id = (m[1] || '').trim();
    if (id) dlUrls.add(`a4sl-dl:${id}`);
  }
  // Shahiid AJAX server buttons (data-serv="..." in any attribute order)
  for (const m of normalized.matchAll(/<(?:a|li|button)\b([^>]*\bdata-serv=["']([^"']+)["'][^>]*)>/gi)) {
    const attrs = m[1] || '';
    const serv = (m[2] || '').trim();
    const post = attrs.match(/\bdata-post=["']([^"']+)["']/i)?.[1]?.trim() || serv;
    if (serv) watchUrls.add(`ajax-serv:${serv}:${post}`);
  }
  // Download & watch anchor tags (including aria-label="تحميل من ...")
  for (const m of normalized.matchAll(/<a\b([^>]*href=["'](https?:\/\/[^"']+)["'][^>]*)>([\s\S]{0,160}?)<\/a>/gi)) {
    const attrs = m[1] || '';
    const u = m[2];
    const label = `${stripTags(m[3])} ${attrs.match(/aria-label=["']([^"']+)["']/i)?.[1] || ''}`;
    if (
      /(?:mediafire|mega\.nz|4shared|gofile|pixeldrain|hexupload|krakenfiles|hgcloud|dhcplay|mp4upload|sendvid|uqload|filelions|vidhide|mixdrop|voe\.sx|megamax\.me\/d\/|workupload|vikingfile)/i.test(
        u,
      ) &&
      (/تحميل|download|جودة|1080|720|480|360|fhd|hd|sd/i.test(label) || /\/download\/|\/d\//i.test(u))
    ) {
      dlUrls.add(u);
    } else if (/videa\.hu|ok\.ru|vk\.com|vkvideo|vidmoly|streamwish|doodstream|d0o0d|ds2play|luluvid|lulustream/i.test(u)) {
      watchUrls.add(u);
    }
  }
  return { watch: watchUrls.size, download: dlUrls.size };
}

function extractNoteIfRedirected(origin: string, finalOrigin: string): string | undefined {
  if (finalOrigin && finalOrigin !== origin) {
    return `تم التحويل تلقائياً إلى ${finalOrigin.replace(/^https?:\/\//, '')}`;
  }
  return undefined;
}

async function testMangaSourceDeep(source: SourceConfig, origin: string, timeoutMs: number, customFetcher?: DeepHttpFetcher): Promise<SourceDeepTestResult> {
  const fetchStep = (
    u: string,
    hdrs: Record<string, string>,
    tMs: number,
    init?: { method?: 'GET' | 'POST'; body?: string },
  ) => safeGet(u, hdrs, tMs, init, customFetcher);

  const base: SourceDeepTestResult = {
    sourceId: source.id,
    name: source.name,
    category: source.category,
    adapter: source.adapter,
    origin,
    enabled: source.enabled,
    preferClientInApk: source.preferClientInApk,
    ok: false,
    reachable: false,
    status: 0,
    latencyMs: 0,
    cloudflareChallenge: false,
    worksCount: 0,
    episodesOrChaptersCount: 0,
    lockedCount: 0,
    samplePagesCount: 0,
    stageReached: 'unreachable',
    checkedAtMs: Date.now(),
  };

  const headers = defaultHeadersForSource(source, origin);

  // 1) MangaDex official API (strictly Arabic chapters + OtakuHub/1.0 UA)
  if (source.adapter === 'mangadex_api') {
    const r = await fetchStep(`${origin}/manga?limit=5&availableTranslatedLanguage[]=ar&order[latestUploadedChapter]=desc`, headers, timeoutMs);
    base.status = r.status;
    base.latencyMs = r.latencyMs;
    base.finalOrigin = r.finalOrigin;
    base.cloudflareChallenge = r.cfChallenge;
    base.reachable = r.status > 0;
    if (!r.ok) {
      base.error = r.cfChallenge ? 'تحدي بوت/Cloudflare من MangaDex' : r.error || `HTTP ${r.status}`;
      base.stageReached = r.cfChallenge ? 'blocked' : 'unreachable';
      return base;
    }
    try {
      const json = JSON.parse(r.text);
      const list: any[] = Array.isArray(json?.data) ? json.data : [];
      base.worksCount = list.length;
      base.stageReached = list.length > 0 ? 'works' : 'home';
      const first = list[0];
      if (first?.id) {
        const titleObj = first.attributes?.title || {};
        base.sampleWorkTitle = String(titleObj['ja-ro'] || titleObj.en || Object.values(titleObj)[0] || first.id);
        const feedRes = await fetchStep(
          `${origin}/manga/${encodeURIComponent(first.id)}/feed?limit=50&translatedLanguage[]=ar&order[chapter]=desc`,
          headers,
          timeoutMs,
        );
        if (feedRes.ok) {
          const feedJson = JSON.parse(feedRes.text);
          const chs: any[] = Array.isArray(feedJson?.data) ? feedJson.data : [];
          base.episodesOrChaptersCount = chs.length;
          base.stageReached = chs.length > 0 ? 'items' : 'works';
          if (chs[0]?.id) {
            const pRes = await fetchStep(`${origin}/at-home/server/${encodeURIComponent(chs[0].id)}`, headers, timeoutMs);
            if (pRes.ok) {
              const pJson = JSON.parse(pRes.text);
              const imgs: any[] = Array.isArray(pJson?.chapter?.data) ? pJson.chapter.data : [];
              base.samplePagesCount = imgs.length;
              if (imgs.length > 0) base.stageReached = 'servers_or_pages';
            }
          }
        }
      }
      base.ok = base.worksCount > 0 && base.episodesOrChaptersCount > 0;
      base.note = 'فصول عربية فقط عبر User-Agent: OtakuHub/1.0';
    } catch {
      base.error = 'استجابة JSON غير صالحة';
    }
    return base;
  }

  // 2) Azora JSON API
  if (source.adapter === 'azora_api') {
    const r = await fetchStep(`${origin}/api/query?perPage=5`, headers, timeoutMs);
    base.status = r.status;
    base.latencyMs = r.latencyMs;
    base.finalOrigin = r.finalOrigin;
    base.cloudflareChallenge = r.cfChallenge;
    base.reachable = r.status > 0;
    base.note = extractNoteIfRedirected(origin, r.finalOrigin);
    if (!r.ok) {
      base.error = r.cfChallenge ? 'حماية Cloudflare JS Challenge' : r.error || `HTTP ${r.status}`;
      base.stageReached = r.cfChallenge ? 'blocked' : 'unreachable';
      return base;
    }
    try {
      const json = JSON.parse(r.text);
      const posts: any[] = Array.isArray(json?.posts) ? json.posts : [];
      base.worksCount = posts.length;
      base.stageReached = posts.length > 0 ? 'works' : 'home';
      const first = posts[0];
      if (first?.id) {
        base.sampleWorkTitle = String(first.postTitle || first.slug || first.id);
        const effOrigin = r.finalOrigin || origin;
        const chRes = await fetchStep(
          `${effOrigin}/api/chapters?postId=${encodeURIComponent(String(first.id))}&skip=0&take=50&order=desc`,
          headers,
          timeoutMs,
        );
        if (chRes.ok) {
          const chJson = JSON.parse(chRes.text);
          const chs: any[] = Array.isArray(chJson?.post?.chapters) ? chJson.post.chapters : [];
          base.episodesOrChaptersCount = chs.length;
          base.lockedCount = chs.filter(
            (c) =>
              c?.isPermanentlyLocked === true ||
              c?.isShortLinkLocked === true ||
              Number(c?.price || 0) > 0 ||
              (c?.unlockAt && new Date(c.unlockAt).getTime() > Date.now()),
          ).length;
          if (chs.length > 0) base.stageReached = 'items';
          const unlockedCh = chs.find(
            (c) =>
              !(
                c?.isPermanentlyLocked === true ||
                c?.isShortLinkLocked === true ||
                Number(c?.price || 0) > 0 ||
                (c?.unlockAt && new Date(c.unlockAt).getTime() > Date.now())
              ),
          );
          const chSlug = String(unlockedCh?.slug || unlockedCh?.number || '').trim();
          const seriesSlug = String(first.slug || '').trim();
          if (seriesSlug && chSlug) {
            const pRes = await fetchStep(
              `${effOrigin}/series/${encodeURIComponent(seriesSlug)}/${encodeURIComponent(chSlug)}`,
              headers,
              timeoutMs,
            );
            if (pRes.ok && pRes.text) {
              const normP = pRes.text.replace(/\\u002F/gi, '/').replace(/\\\//g, '/');
              const imgs = new Set<string>();
              for (const im of normP.matchAll(/<img[^>]+(?:data-src|data-lazy-src|data-cfsrc|src)=["'](https?:\/\/[^"']+)["']/gi)) {
                const s = im[1].trim();
                if (!/\/upload\/(?:chapter|series)\/featured\/|\/public\/upload\/|logo|avatar|discord|banner|favicon|spinner|loading/i.test(s)) {
                  imgs.add(s);
                }
              }
              base.samplePagesCount = imgs.size;
              if (imgs.size > 0) base.stageReached = 'servers_or_pages';
            }
          }
        }
      }
      base.ok = base.worksCount > 0;
      if ((base.lockedCount || 0) > 0) {
        base.note = `${base.note ? `${base.note} · ` : ''}رُصد ${base.lockedCount} فصل مقفل/مدفوع`;
      }
    } catch {
      base.error = 'استجابة JSON غير صالحة';
    }
    return base;
  }

  // 3) MangaTime tRPC API
  if (source.adapter === 'mangatime_trpc') {
    const input = {
      json: {
        query: 'solo',
        mode: 'page',
        tab: 'all',
        literal: false,
        kinds: [],
        status: [],
        genres: [],
        sort: null,
        limit: 6,
      },
      meta: { values: { sort: ['undefined'] }, v: 1 },
    };
    const r = await fetchStep(`${origin}/api/trpc/search.unified?input=${encodeURIComponent(JSON.stringify(input))}`, headers, timeoutMs);
    base.status = r.status;
    base.latencyMs = r.latencyMs;
    base.finalOrigin = r.finalOrigin;
    base.cloudflareChallenge = r.cfChallenge;
    base.reachable = r.status > 0;
    if (!r.ok) {
      base.error = r.cfChallenge ? 'حماية Cloudflare JS Challenge' : r.error || `HTTP ${r.status}`;
      base.stageReached = r.cfChallenge ? 'blocked' : 'unreachable';
      return base;
    }
    try {
      const json = JSON.parse(r.text);
      const worksObj = json?.result?.data?.json?.works;
      const works: any[] = Array.isArray(worksObj) ? worksObj : Array.isArray(worksObj?.items) ? worksObj.items : [];
      base.worksCount = works.length;
      base.stageReached = works.length > 0 ? 'works' : 'home';
      const first = works[0];
      if (first?.slug) {
        base.sampleWorkTitle = String(first.title || first.nameEn || first.slug);
        base.episodesOrChaptersCount = Number(first.chapterCount || 0);
        const seriesPayload = encodeURIComponent(JSON.stringify({ '0': { json: { slug: first.slug } } }));
        const sRes = await fetchStep(`${origin}/api/trpc/content.getSeriesBySlug?batch=1&input=${seriesPayload}`, headers, timeoutMs);
        if (sRes.ok) {
          const sJson = JSON.parse(sRes.text);
          const sObj = Array.isArray(sJson) ? sJson[0]?.result?.data?.json : sJson?.result?.data?.json;
          if (sObj?.id) {
            const chPayload = encodeURIComponent(JSON.stringify({ '0': { json: { seriesId: sObj.id, limit: 50 } } }));
            const chRes = await fetchStep(`${origin}/api/trpc/content.getChapters?batch=1&input=${chPayload}`, headers, timeoutMs);
            if (chRes.ok) {
              const chJson = JSON.parse(chRes.text);
              const chData = Array.isArray(chJson) ? chJson[0]?.result?.data?.json : chJson?.result?.data?.json;
              const chs: any[] = Array.isArray(chData?.chapters) ? chData.chapters : [];
              base.episodesOrChaptersCount = chs.length || base.episodesOrChaptersCount;
              base.lockedCount = chs.filter(
                (c) => c?.isBlocked === true || c?.isPremium === true || c?.isUnlocked === false || Number(c?.price || 0) > 0,
              ).length;
              if (base.episodesOrChaptersCount > 0) base.stageReached = 'items';
              const unlocked = chs.find(
                (c) => c?.isBlocked !== true && c?.isPremium !== true && c?.isUnlocked !== false && !(Number(c?.price || 0) > 0),
              );
              if (unlocked) {
                const pPayload = encodeURIComponent(
                  JSON.stringify({ '0': { json: { seriesSlug: first.slug, chapterNumber: Number(unlocked.number ?? unlocked.chapterNumber ?? 1) } } }),
                );
                const pRes = await fetchStep(`${origin}/api/trpc/content.getChapterPages?batch=1&input=${pPayload}`, headers, timeoutMs);
                if (pRes.ok) {
                  const pJson = JSON.parse(pRes.text);
                  const pData = Array.isArray(pJson) ? pJson[0]?.result?.data?.json : pJson?.result?.data?.json;
                  const pages: any[] = Array.isArray(pData?.pages) ? pData.pages : [];
                  base.samplePagesCount = pages.length;
                  if (pages.length > 0) base.stageReached = 'servers_or_pages';
                }
              }
            }
          }
        }
      }
      base.ok = base.worksCount > 0 && base.episodesOrChaptersCount > 0;
    } catch {
      base.error = 'استجابة JSON غير صالحة';
    }
    return base;
  }

  // 3b) MangaTuk Public REST Catalog API
  if (source.adapter === 'mangatuk_api') {
    const apiBase = 'https://api.mangatuk.com/api/catalog';
    const apiHeaders: Record<string, string> = {
      Accept: 'application/json',
      Origin: origin,
      Referer: `${origin}/`,
      'User-Agent': BROWSER_UA,
    };
    const r = await fetchStep(`${apiBase}/search?q=solo&limit=6&mature=exclude`, apiHeaders, timeoutMs);
    base.status = r.status;
    base.latencyMs = r.latencyMs;
    base.finalOrigin = r.finalOrigin;
    base.cloudflareChallenge = r.cfChallenge;
    base.reachable = r.status > 0;
    if (!r.ok) {
      base.error = r.cfChallenge ? 'حماية Cloudflare JS Challenge' : r.error || `HTTP ${r.status}`;
      base.stageReached = r.cfChallenge ? 'blocked' : 'unreachable';
      return base;
    }
    try {
      const json = JSON.parse(r.text);
      const list: any[] = Array.isArray(json?.data) ? json.data.filter((s: any) => s && !s.isMature) : [];
      base.worksCount = list.length;
      base.stageReached = list.length > 0 ? 'works' : 'home';
      const first = list[0];
      if (first?.slug) {
        base.sampleWorkTitle = String(first.title || first.slug);
        const sRes = await fetchStep(`${apiBase}/series/by-slug/${encodeURIComponent(String(first.slug))}`, apiHeaders, timeoutMs);
        if (sRes.ok) {
          const sJson = JSON.parse(sRes.text);
          const chs: any[] = Array.isArray(sJson?.chapters) ? sJson.chapters.filter((c: any) => c && !c.deletedAt) : [];
          base.episodesOrChaptersCount = chs.length;
          base.lockedCount = chs.filter((c) => c.locked === true || Number(c.coinValue || 0) > 0).length;
          if (chs.length > 0) base.stageReached = 'items';
          const unlocked = chs.find((c) => c.locked !== true && !(Number(c.coinValue || 0) > 0) && c.isAdult !== true && c.slug);
          if (unlocked?.slug) {
            const pRes = await fetchStep(
              `${apiBase}/chapters/by-slug/${encodeURIComponent(String(first.slug))}/${encodeURIComponent(String(unlocked.slug))}`,
              apiHeaders,
              timeoutMs,
            );
            if (pRes.ok) {
              const pJson = JSON.parse(pRes.text);
              const pages: any[] = Array.isArray(pJson?.pages) ? pJson.pages : [];
              base.samplePagesCount = pages.length;
              if (pages.length > 0) base.stageReached = 'servers_or_pages';
            }
          }
        }
      }
      base.ok = base.worksCount > 0 && base.episodesOrChaptersCount > 0;
      base.note = 'REST API (api.mangatuk.com/api/catalog)';
    } catch {
      base.error = 'استجابة JSON غير صالحة من API مانجاتك';
    }
    return base;
  }

  // 4) HTML Manga Sources (Olympus/FareeqX, LavaScans, 3asq, Onma, custom WP)
  const homeUrl = source.adapter === 'olympus_html' ? `${origin}/series` : `${origin}/`;
  const r = await fetchStep(homeUrl, headers, timeoutMs);
  base.status = r.status;
  base.latencyMs = r.latencyMs;
  base.finalOrigin = r.finalOrigin;
  base.cloudflareChallenge = r.cfChallenge;
  base.reachable = r.status > 0;
  base.note = extractNoteIfRedirected(origin, r.finalOrigin);
  if (!r.ok) {
    base.error = r.cfChallenge ? 'حماية Cloudflare JS Challenge' : r.error || `HTTP ${r.status}`;
    base.stageReached = r.cfChallenge ? 'blocked' : 'unreachable';
    return base;
  }
  base.stageReached = 'home';
  const html = r.text;
  const workLinks = uniqueMatches(
    html,
    /href=["'](https?:\/\/[^"']+\/(?:series|manga|comic|works|title)\/[^"'?#\/]+\/?)["']/gi,
    40,
  ).filter((u) => !/\/(?:page|genre|tag|author|artist|status|type)\//i.test(u));

  base.worksCount = workLinks.length;
  if (workLinks.length > 0) {
    base.stageReached = 'works';
    const sampleWorkUrl = workLinks[0];
    base.sampleUrl = sampleWorkUrl;
    const wRes = await fetchStep(sampleWorkUrl, headers, timeoutMs);
    if (wRes.ok && wRes.text) {
      base.sampleWorkTitle = stripTags(wRes.text.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '');
      let chLinks = uniqueMatches(
        wRes.text,
        /href=["'](https?:\/\/[^"']+\/(?:series|manga|chapter|comic)\/[^"'?#]*?(?:\d+(?:\.\d+)?)\/?)["']/gi,
        100,
      ).filter((u) => u !== sampleWorkUrl && !/\/(?:page|genre|tag)\//i.test(u));

      // Madara WP sites (e.g. 3asq) often load the full chapter list via POST /ajax/chapters/
      if (source.adapter === 'madara_wp' && chLinks.length <= 1) {
        const cleanSeriesUrl = sampleWorkUrl.replace(/\/+$/, '');
        const ajaxRes = await fetchStep(
          `${cleanSeriesUrl}/ajax/chapters/`,
          { ...headers, Referer: sampleWorkUrl, 'X-Requested-With': 'XMLHttpRequest' },
          timeoutMs,
          { method: 'POST', body: '' },
        );
        if (ajaxRes.ok && ajaxRes.text) {
          const ajaxChLinks = uniqueMatches(
            ajaxRes.text,
            /href=["'](https?:\/\/[^"']+\/(?:series|manga|chapter|comic)\/[^"'?#]*?(?:\d+(?:\.\d+)?)\/?)["']/gi,
            100,
          ).filter((u) => u !== sampleWorkUrl && !/\/(?:page|genre|tag)\//i.test(u));
          if (ajaxChLinks.length > chLinks.length) {
            chLinks = ajaxChLinks;
          }
        }
      }

      base.episodesOrChaptersCount = chLinks.length;
      const lockedHints = (wRes.text.match(/\b(?:locked|is-locked|premium-chapter|coin-lock|vip-chapter)\b|fa-lock|مدفوع|بعملات/gi) || []).length;
      if (lockedHints > 0) {
        base.lockedCount = Math.min(chLinks.length || lockedHints, lockedHints);
      }
      if (chLinks.length > 0 && !(!customFetcher && !source.enabled)) {
        base.stageReached = 'items';
        // Probe newest first, then fall back to an older chapter (skips locked/VIP newest chapters on Olympus)
        const probeCandidates =
          chLinks.length > 1 && customFetcher
            ? [chLinks[0], chLinks[chLinks.length - 1]]
            : [chLinks[0]];
        for (const chUrl of probeCandidates) {
          const chRes = await fetchStep(chUrl, { ...headers, Referer: sampleWorkUrl }, timeoutMs);
          if (!chRes.ok || !chRes.text) continue;
          // Locked VIP chapters on Olympus redirect back to /series/<slug>
          if (chRes.url && chRes.url.replace(/\/+$/, '') === sampleWorkUrl.replace(/\/+$/, '')) {
            continue;
          }
          const readerPatterns = [
            /<(?:div|section|main)[^>]+class=["'][^"']*\breading-content\b[^"']*["']/i,
            /<(?:div|section|main)[^>]+id=["'](?:readerarea|image_list|all)["']/i,
            /<(?:div|section|main)[^>]+class=["'][^"']*\b(?:readerarea|viewer-cnt|image_list)\b[^"']*["']/i,
          ];
          const matchedPositions = readerPatterns
            .map((re) => chRes.text.search(re))
            .filter((idx) => idx >= 0)
            .sort((a, b) => a - b);
          const markerIdx = matchedPositions[0];
          const slice = markerIdx !== undefined ? chRes.text.slice(markerIdx, markerIdx + 180000) : chRes.text;
          const imgs = new Set<string>();
          const pickAttr = (tag: string, name: string): string => {
            const re = new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`, 'i');
            return tag.match(re)?.[1]?.trim() || '';
          };
          for (const im of slice.matchAll(/<img\b[^>]*>/gi)) {
            const tag = im[0];
            const candidates = [
              pickAttr(tag, 'data-src'),
              pickAttr(tag, 'data-lazy-src'),
              pickAttr(tag, 'data-cfsrc'),
              pickAttr(tag, 'data-full-url'),
              pickAttr(tag, 'data-original'),
              pickAttr(tag, 'src'),
            ];
            let s = candidates.find((c) => c && !c.startsWith('data:')) || '';
            if (!s) continue;
            if (s.startsWith('//')) s = `https:${s}`;
            else if (s.startsWith('/')) s = `${r.finalOrigin || origin}${s}`;
            if (!/^https?:\/\//i.test(s)) continue;
            if (
              /avatar|discord|favicon|spinner|loading|gravatar|emoji|doubleclick|googlesyndication|adserver|teamx\.(?:png|jpg|webp)|\/images\/logo|cover\.(?:png|jpg|webp)|(?:^|[\/_.-])(?:logo|banner|icons?|ads?|promo)(?:[\/_.-]|$)/i.test(
                s,
              )
            ) {
              continue;
            }
            imgs.add(s);
          }
          if (imgs.size > 0) {
            base.samplePagesCount = imgs.size;
            base.stageReached = 'servers_or_pages';
            break;
          }
        }
      } else if (chLinks.length > 0) {
        base.stageReached = 'items';
      }
      if (lockedHints > 0) {
        base.note = `${base.note ? `${base.note} · ` : ''}الموقع يحتوي على فصول مقفلة/مدفوعة`;
      }
    }
  }
  base.ok = base.worksCount > 0;
  if (!base.ok && !base.error) {
    base.error = 'الموقع فتح ولكن لم تُستخرج أعمال مطابقة للقالب';
  }
  return base;
}

async function testAnimeSourceDeep(source: SourceConfig, origin: string, timeoutMs: number, customFetcher?: DeepHttpFetcher): Promise<SourceDeepTestResult> {
  const fetchStep = (
    u: string,
    hdrs: Record<string, string>,
    tMs: number,
    init?: { method?: 'GET' | 'POST'; body?: string },
  ) => safeGet(u, hdrs, tMs, init, customFetcher);

  const base: SourceDeepTestResult = {
    sourceId: source.id,
    name: source.name,
    category: source.category,
    adapter: source.adapter,
    origin,
    enabled: source.enabled,
    preferClientInApk: source.preferClientInApk,
    ok: false,
    reachable: false,
    status: 0,
    latencyMs: 0,
    cloudflareChallenge: false,
    worksCount: 0,
    episodesOrChaptersCount: 0,
    watchServersCount: 0,
    downloadServersCount: 0,
    stageReached: 'unreachable',
    checkedAtMs: Date.now(),
  };

  const headers = defaultHeadersForSource(source, origin);

  // Special case: ModablajPlus (public Supabase REST catalog + direct HLS 1080p streams)
  if (source.id === 'modablajplus') {
    const anonKey =
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ5eXd1b3p2d2puaXhxcWh2eHBlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjUwMzQzMTYsImV4cCI6MjA4MDYxMDMxNn0.1qanm30qXBh-prN-klV9PWQZFByid9Q_smeXigLySVk';
    const restBase = origin.includes('supabase.co') ? origin : 'https://byywuozvwjnixqqhvxpe.supabase.co';
    const sbHeaders = {
      ...headers,
      Accept: 'application/json',
      apikey: anonKey,
      Authorization: `Bearer ${anonKey}`,
      Prefer: 'count=exact',
    };
    const r = await fetchStep(
      `${restBase}/rest/v1/animes?select=id,title,seasons(id)&published=eq.true&approval_status=eq.approved&limit=5`,
      sbHeaders,
      timeoutMs,
    );
    base.status = r.status;
    base.latencyMs = r.latencyMs;
    base.finalOrigin = r.finalOrigin;
    base.cloudflareChallenge = r.cfChallenge;
    base.reachable = r.status > 0;
    if (!r.ok || !r.text) {
      base.error = r.cfChallenge ? 'حماية Cloudflare JS Challenge' : r.error || `HTTP ${r.status}`;
      base.stageReached = r.cfChallenge ? 'blocked' : 'unreachable';
      return base;
    }
    base.stageReached = 'home';
    try {
      const list = JSON.parse(r.text);
      if (Array.isArray(list) && list.length > 0) {
        base.worksCount = list.length;
        base.stageReached = 'works';
        const first = list.find((a: any) => Array.isArray(a?.seasons) && a.seasons.length > 0) || list[0];
        base.sampleWorkTitle = String(first?.title || '');
        const seasonId = first?.seasons?.[0]?.id;
        if (seasonId) {
          const epRes = await fetchStep(
            `${restBase}/rest/v1/episodes?season_id=eq.${encodeURIComponent(seasonId)}&published=eq.true&select=id&limit=100`,
            sbHeaders,
            timeoutMs,
          );
          if (epRes.ok && epRes.text) {
            const eps = JSON.parse(epRes.text);
            if (Array.isArray(eps) && eps.length > 0) {
              base.episodesOrChaptersCount = eps.length;
              base.stageReached = 'items';
              const srcRes = await fetchStep(
                `${restBase}/rest/v1/episode_sources?episode_id=eq.${encodeURIComponent(eps[0].id)}&select=source_url,source_type`,
                sbHeaders,
                timeoutMs,
              );
              if (srcRes.ok && srcRes.text) {
                const srcs = JSON.parse(srcRes.text);
                if (Array.isArray(srcs) && srcs.length > 0) {
                  base.watchServersCount = srcs.length;
                  base.stageReached = 'servers_or_pages';
                }
              }
            }
          }
        }
      }
    } catch (err: any) {
      base.error = err?.message || 'استجابة JSON غير صالحة';
    }
    base.ok = base.worksCount > 0 && (base.watchServersCount || 0) > 0;
    base.note = 'Supabase REST API (مكتبة مدبلجة + روابط HLS 1080p)';
    return base;
  }

  // Special case: StarDima (DooPlay WordPress + doo_player_ajax base64 embed)
  if (source.id === 'stardima') {
    const r = await fetchStep(`${origin}/watch/tvshows/`, headers, timeoutMs);
    base.status = r.status;
    base.latencyMs = r.latencyMs;
    base.finalOrigin = r.finalOrigin;
    base.cloudflareChallenge = r.cfChallenge;
    base.reachable = r.status > 0;
    base.note = extractNoteIfRedirected(origin, r.finalOrigin);
    if (!r.ok) {
      base.error = r.cfChallenge ? 'حماية Cloudflare JS Challenge' : r.error || `HTTP ${r.status}`;
      base.stageReached = r.cfChallenge ? 'blocked' : 'unreachable';
      return base;
    }
    base.stageReached = 'home';
    const showLinks = uniqueMatches(
      r.text,
      /href=["'](https?:\/\/[^"']+\/watch\/tvshows\/[^"'/?#]+\/?)["']/gi,
      40,
    ).filter((u) => !/\/(?:page|feed)\//i.test(u));
    base.worksCount = showLinks.length;
    if (showLinks.length > 0) {
      base.stageReached = 'works';
      base.sampleUrl = showLinks[0];
      const sRes = await fetchStep(showLinks[0], headers, timeoutMs);
      if (sRes.ok && sRes.text) {
        base.sampleWorkTitle = stripTags(sRes.text.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '');
        const eps = uniqueMatches(
          sRes.text,
          /href=["'](https?:\/\/[^"']+\/watch\/episodes\/[^"'?#]+\/?)["']/gi,
          100,
        );
        base.episodesOrChaptersCount = eps.length;
        if (eps.length > 0) {
          base.stageReached = 'items';
          const epRes = await fetchStep(eps[0], headers, timeoutMs);
          if (epRes.ok && epRes.text) {
            const optMatch = epRes.text.match(
              /data-type=["']([^"']+)["']\s+data-post=["'](\d+)["']\s+data-nume=["']([^"']+)["']/i,
            );
            if (optMatch) {
              const ajaxRes = await fetchStep(
                `${origin}/watch/wp-admin/admin-ajax.php`,
                {
                  ...headers,
                  Referer: eps[0],
                  'X-Requested-With': 'XMLHttpRequest',
                  'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
                },
                timeoutMs,
                {
                  method: 'POST',
                  body: `action=doo_player_ajax&post=${encodeURIComponent(optMatch[2])}&nume=${encodeURIComponent(optMatch[3])}&type=${encodeURIComponent(optMatch[1])}`,
                },
              );
              if (ajaxRes.ok && ajaxRes.text && /embed_url/i.test(ajaxRes.text)) {
                const allOpts = epRes.text.match(/dooplay_player_option/gi)?.length || 1;
                base.watchServersCount = allOpts;
                base.stageReached = 'servers_or_pages';
              }
            }
          }
        }
      }
    }
    base.ok = base.worksCount > 0 && (base.watchServersCount || 0) > 0;
    base.note = `${base.note ? `${base.note} · ` : ''}DooPlay WP + doo_player_ajax (سيرفرات base64)`;
    return base;
  }

  // Special case: EgyDead dubbed/anime section uses POST View=1 for servers!
  if (source.id === 'egydead') {
    const r = await fetchStep(`${origin}/series-category/anime-series-dubbed/`, headers, timeoutMs);
    base.status = r.status;
    base.latencyMs = r.latencyMs;
    base.finalOrigin = r.finalOrigin;
    base.cloudflareChallenge = r.cfChallenge;
    base.reachable = r.status > 0;
    base.note = extractNoteIfRedirected(origin, r.finalOrigin);
    if (!r.ok) {
      base.error = r.cfChallenge ? 'حماية Cloudflare JS Challenge' : r.error || `HTTP ${r.status}`;
      base.stageReached = r.cfChallenge ? 'blocked' : 'unreachable';
      return base;
    }
    base.stageReached = 'home';
    const seasonLinks = uniqueMatches(
      r.text,
      /href=["'](https?:\/\/[^"']*egydead\.live\/(?:season|assembly|film|serie)\/[^"'?#]+)["']/gi,
      48,
    );
    base.worksCount = seasonLinks.length;
    if (seasonLinks.length > 0) {
      base.stageReached = 'works';
      base.sampleUrl = seasonLinks[0];
      const sRes = await fetchStep(seasonLinks[0], headers, timeoutMs);
      if (sRes.ok && sRes.text) {
        base.sampleWorkTitle = stripTags(sRes.text.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '');
        const eps = uniqueMatches(
          sRes.text,
          /href=["'](https?:\/\/[^"']*egydead\.live\/episode\/[^"'?#]+)["']/gi,
          100,
        );
        base.episodesOrChaptersCount = eps.length;
        if (eps.length > 0) {
          base.stageReached = 'items';
          const epRes = await fetchStep(
            eps[0],
            { ...headers, Referer: eps[0], 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
            timeoutMs,
            { method: 'POST', body: 'View=1' },
          );
          if (epRes.ok && epRes.text) {
            const counts = countWatchAndDownloadFromHtml(epRes.text);
            base.watchServersCount = counts.watch;
            base.downloadServersCount = counts.download;
            if (counts.watch > 0 || counts.download > 0) {
              base.stageReached = 'servers_or_pages';
            }
          }
        }
      }
    }
    base.ok = base.worksCount > 0 && (base.watchServersCount || 0) > 0;
    base.note = `${base.note ? `${base.note} · ` : ''}جلب السيرفرات عبر POST View=1 (الموقع يحتوي قسم أنمي داخل موقع أفلام)`;
    return base;
  }

  // Generic Arabic anime HTML sources (AnimeNest, RistoAnime, AnimeTna, Anime4Up, SpacePowerFan, AnimeRco, Anime3rb, etc.)
  const r = await fetchStep(`${origin}/`, headers, timeoutMs);
  base.status = r.status;
  base.latencyMs = r.latencyMs;
  base.finalOrigin = r.finalOrigin;
  base.cloudflareChallenge = r.cfChallenge;
  base.reachable = r.status > 0;
  base.note = extractNoteIfRedirected(origin, r.finalOrigin);
  if (!r.ok) {
    base.error = r.cfChallenge
      ? 'حماية Cloudflare JS Challenge (CapacitorHttp لا ينفذ JavaScript Challenge)'
      : r.error || `HTTP ${r.status}`;
    base.stageReached = r.cfChallenge ? 'blocked' : 'unreachable';
    return base;
  }
  base.stageReached = 'home';

  const html = r.text;
  const resolvedBase = r.finalOrigin || origin;
  const toAbsUrl = (rawHref: string): string => {
    const clean = String(rawHref || '').trim();
    if (!clean) return '';
    if (/^https?:\/\//i.test(clean)) return clean;
    if (clean.startsWith('//')) return `https:${clean}`;
    try {
      return new URL(clean, resolvedBase).toString();
    } catch {
      return '';
    }
  };
  const baseHost = (() => {
    try {
      return new URL(resolvedBase).hostname.replace(/^www\./i, '').toLowerCase();
    } catch {
      return '';
    }
  })();
  const isSameSite = (u: string): boolean => {
    if (!baseHost) return true;
    try {
      const h = new URL(u).hostname.replace(/^www\./i, '').toLowerCase();
      return h === baseHost || h.endsWith(`.${baseHost}`) || baseHost.endsWith(`.${h}`);
    } catch {
      return false;
    }
  };

  const decodePath = (p: string): string => {
    try {
      return decodeURIComponent(p);
    } catch {
      return p;
    }
  };
  const epSet = new Set<string>();
  const animeSet = new Set<string>();
  for (const m of html.matchAll(/href=["']([^"'#]+)["']/gi)) {
    const raw = m[1];
    if (!raw || /^(?:javascript|mailto|tel|data):/i.test(raw)) continue;
    const abs = toAbsUrl(raw);
    if (!abs || !isSameSite(abs)) continue;
    const pathPart = decodePath(abs.replace(/^https?:\/\/[^/]+/i, '').split('?')[0]);
    if (/\/(?:page|genre|tag|category|list|filtering|time|contactus|dmca|privacy-policy|wp-content)\//i.test(pathPart)) {
      continue;
    }
    if (
      /\/(?:episode|episodes|watch|حلقة|الحلقة)(?:\/|-|_|\b)/i.test(pathPart) ||
      /(?:الحلقة|حلقة)[-\s]*\d+/i.test(pathPart) ||
      /\/anime\/[^/]+\/episode\/\d+/i.test(pathPart)
    ) {
      epSet.add(abs);
    } else if (/\/(?:anime|series|show)\/[^/]+\/?$/i.test(pathPart)) {
      animeSet.add(abs);
    }
  }
  const epLinks = Array.from(epSet).slice(0, 40);
  const animeLinks = Array.from(animeSet).slice(0, 40);

  base.worksCount = Math.max(animeLinks.length, epLinks.length);
  base.episodesOrChaptersCount = epLinks.length;
  if (base.worksCount > 0) base.stageReached = 'works';

  const maxEpProbes = customFetcher ? 3 : 1;
  const epCandidates = epLinks.filter((u) => !/(?:trailer|teaser|promo|pv|اعلان|إعلان)/i.test(decodePath(u)));
  const orderedEpCandidates = epCandidates.length > 0 ? epCandidates : epLinks;
  let sampleEpUrls: string[] = orderedEpCandidates.slice(0, maxEpProbes);
  if (sampleEpUrls.length === 0 && animeLinks.length > 0 && (customFetcher || source.enabled)) {
    base.sampleUrl = animeLinks[0];
    const aRes = await fetchStep(animeLinks[0], headers, timeoutMs);
    if (aRes.ok && aRes.text) {
      base.sampleWorkTitle = stripTags(aRes.text.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '');
      const innerSet = new Set<string>();
      for (const m of aRes.text.matchAll(/href=["']([^"'#]+)["']/gi)) {
        const abs = toAbsUrl(m[1]);
        if (!abs || !isSameSite(abs)) continue;
        const p = decodePath(abs.replace(/^https?:\/\/[^/]+/i, '').split('?')[0]);
        if (/\/(?:page|genre|tag|category|list|filtering|wp-content)\//i.test(p)) continue;
        if (
          /\/(?:episode|episodes|watch|حلقة|الحلقة)(?:\/|-|_|\b)/i.test(p) ||
          /(?:الحلقة|حلقة)[-\s]*\d+/i.test(p) ||
          /\/anime\/[^/]+\/episode\/\d+/i.test(p)
        ) {
          innerSet.add(abs);
        }
      }
      const innerEps = Array.from(innerSet).slice(0, 60);
      base.episodesOrChaptersCount = innerEps.length;
      if (innerEps.length > 0) {
        sampleEpUrls = innerEps.slice(0, maxEpProbes);
        base.stageReached = 'items';
      }
    }
  }

  for (const sampleEpUrl of sampleEpUrls) {
    base.sampleUrl = sampleEpUrl;
    if (source.id === 'ristoanime') {
      const cleanEpBase = sampleEpUrl.replace(/\/(?:watch|download)\/?$/i, '').replace(/\/+$/, '');
      const [wRes, dRes] = await Promise.all([
        fetchStep(`${cleanEpBase}/watch`, { ...headers, Referer: `${cleanEpBase}/` }, timeoutMs),
        fetchStep(`${cleanEpBase}/download`, { ...headers, Referer: `${cleanEpBase}/` }, timeoutMs),
      ]);
      const combinedHtml = `${wRes.ok ? wRes.text : ''}\n${dRes.ok ? dRes.text : ''}`;
      if (combinedHtml.trim()) {
        if (!base.sampleWorkTitle) {
          base.sampleWorkTitle = stripTags(combinedHtml.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '');
        }
        const counts = countWatchAndDownloadFromHtml(combinedHtml);
        if (dRes.ok && dRes.text && counts.download === 0) {
          const dlLinks = uniqueMatches(
            dRes.text,
            /href=["'](https?:\/\/(?:[^/]*\.)?(?:mega\.nz|mp4upload|uqload|mediafire|gofile|workupload|vikingfile|drive\.google|megamax|vidmoly|sendvid|dood|dsvplay)[^"']*)["']/gi,
            30,
          );
          counts.download = dlLinks.length;
        }
        base.watchServersCount = Math.max(base.watchServersCount || 0, counts.watch);
        base.downloadServersCount = Math.max(base.downloadServersCount || 0, counts.download);
        if (counts.watch > 0 || counts.download > 0) {
          base.stageReached = 'servers_or_pages';
          break;
        }
      }
      continue;
    }

    const epRes = await fetchStep(sampleEpUrl, headers, timeoutMs);
    if (epRes.ok && epRes.text) {
      if (!base.sampleWorkTitle) {
        base.sampleWorkTitle = stripTags(epRes.text.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '');
      }
      const counts = countWatchAndDownloadFromHtml(epRes.text);
      base.watchServersCount = Math.max(base.watchServersCount || 0, counts.watch);
      base.downloadServersCount = Math.max(base.downloadServersCount || 0, counts.download);
      if (counts.watch > 0 || counts.download > 0) {
        base.stageReached = 'servers_or_pages';
        break;
      }
    }
  }

  base.ok = base.worksCount > 0;
  if (!base.ok && !base.error) {
    base.error = 'الموقع متاح ولكن لم تُرصد روابط أعمال/حلقات مباشرة في الرئيسية';
  }
  return base;
}

export async function runDeepSourcesDiagnostics(options?: {
  sourceId?: string;
  category?: MediaCategory | 'all';
  includeDisabled?: boolean;
  timeoutMs?: number;
  fetcher?: DeepHttpFetcher;
}): Promise<SourceDeepTestResult[]> {
  const timeoutMs = Math.max(2500, Math.min(10000, Number(options?.timeoutMs) || 6500));
  const catFilter =
    options?.category === 'anime' || options?.category === 'manga' ? options.category : undefined;
  let sources = getOrderedSources(catFilter, { includeDisabled: options?.includeDisabled ?? true });
  if (options?.sourceId) {
    sources = sources.filter((s) => s.id === options.sourceId);
  }

  const results: SourceDeepTestResult[] = [];
  const concurrency = options?.fetcher ? 2 : 4;
  for (let i = 0; i < sources.length; i += concurrency) {
    const chunk = sources.slice(i, i + concurrency);
    const settled = await Promise.all(
      chunk.map(async (src) => {
        const candidateOrigins = Array.from(
          new Set(
            [
              ...getSourceOrigins(src.id, { includeOpenCircuits: true, fallbackOrigins: src.origins }),
              ...src.origins,
            ]
              .map((o) => sanitizeSourceOriginUrl(o))
              .filter(Boolean),
          ),
        );
        if (candidateOrigins.length === 0) {
          return {
            sourceId: src.id,
            name: src.name,
            category: src.category,
            adapter: src.adapter,
            origin: src.origins[0] || '',
            enabled: src.enabled,
            ok: false,
            reachable: false,
            status: 400,
            latencyMs: 0,
            cloudflareChallenge: false,
            worksCount: 0,
            episodesOrChaptersCount: 0,
            stageReached: 'unreachable',
            error: 'رابط المصدر غير صالح',
            checkedAtMs: Date.now(),
          } satisfies SourceDeepTestResult;
        }
        // Stay well under Cloudflare Workers' 50-subrequest limit during bulk server diagnostics
        const maxOrigins = options?.fetcher ? 3 : (options?.sourceId ? 2 : 1);
        let lastRes: SourceDeepTestResult | null = null;
        for (const origin of candidateOrigins.slice(0, maxOrigins)) {
          const res =
            src.category === 'manga'
              ? await testMangaSourceDeep(src, origin, timeoutMs, options?.fetcher)
              : await testAnimeSourceDeep(src, origin, timeoutMs, options?.fetcher);
          if (res.ok && res.finalOrigin && res.finalOrigin !== origin) {
            recordResolvedOriginRedirect(src.id, origin, res.finalOrigin);
          }
          lastRes = res;
          if (res.ok) return res;
        }
        return lastRes!;
      }),
    );
    results.push(...settled);
  }
  return results;
}
