import { cleanAnimeTitle, isGarbageAnimeBadgeTitle, isNonAnimeMediaMatch, isNonAnimeRecentTitle, normalizeConfusableLatin } from './animeTitleCleaner';
import { GENRE_TAXONOMY, splitAniListGenresAndTags, translateGenreToArabic } from './genreTaxonomy';
import {
  animeObjectMatchesTitleHintStrict,
  assessServerCoverage,
  deriveDownloadServersFromWatch,
} from './serverCoordination';
import {
  expandMalRelatedEdge,
  fetchMalAnimeDetailsEdge,
  fetchMalRankingEdge,
  fetchMalSeasonEdge,
  fetchTmdbArabicMetaEdge,
  mapMalDetailsToEdgeMedia,
  mapMalNodeToCardEdge,
  searchMalAnimeEdge,
  type EdgeMetaCredentials,
} from './officialMetaEdge';
import {
  getPrimarySourceOrigin,
  getSourceConfig,
  getSourceOrigins,
  getSourceReferer,
  isOriginCircuitOpen,
  isSourceCircuitOpen,
  isSourceEnabled,
  recordSourceFailure,
  recordSourceSuccess,
} from '../sources/registry';
import {
  cleanSearchQueryUnified,
  extractSeasonAndPartFromTitle,
  scoreTitleCandidateUnified,
  computePrequelCumulativeOffset,
  buildEpisodeLookupCandidates,
  type RelationEpisodeEntry,
} from '../sources/titleMatcher';
import {
  probePlayableStream,
  verifyAndSelectPlayableCandidate,
} from '../sources/healthProbe';
import {
  fetchAnime4upRecentEpisodesEdge,
  fetchAnime4upDetailsEdge,
  extractAnime4upEpisodeServersEdge,
  fetchAnimeNestDetailsEdge,
  fetchAnimeNestRecentEpisodesEdge,
  extractAnimeNestEpisodeServersEdge,
  fetchAnimeTnaRecentEpisodesEdge,
  extractAnimeTnaEpisodeServersEdge,
  fetchRistoAnimeRecentEpisodesEdge,
  extractRistoAnimeEpisodeServersEdge,
  fetchShahiidRecentEpisodesEdge,
  fetchShahiidAnimeDetailsEdge,
  extractShahiidAnimeEpisodeServersEdge,
  fetchMySeedDetailsEdge,
  extractMySeedEpisodeServersEdge,
  fetchSpacePowerFanDetailsBySlugEdge,
  extractSpacePowerFanEpisodeServersEdge,
  fetchEgyDeadDetailsBySlugEdge,
  extractEgyDeadEpisodeServersEdge,
  extractEgyDeadSubbedEpisodeServersEdge,
  fetchModablajPlusDetailsByIdEdge,
  extractModablajPlusEpisodeServersEdge,
  fetchStarDimaDetailsByIdEdge,
  extractStarDimaEpisodeServersEdge,
  fetchCombinedDubbedCatalogEdge,
  decodeBase64Utf8Edge,
  checkUqloadIsDeadOrPromoEdge,
  isAnime4upVnxPlayerUrl,
  isReliableModernWatchHost,
  isDeadLegacyHostUrl,
  normalizeArabicHostName,
  normalizeArabicServerList,
  getArabicServerReliabilityScore,
  isAdShortenerUrl as isAdShortenerShared,
  extractGoogleDriveFileId,
  buildGoogleDriveConfirmedUrlFromHtml,
  resolveGoogleDriveDirectStreamEdge,
} from './arabicSourcesEdge';
import {
  extractMangaChapterNumberToken,
  resolveDynamicImageReferer,
  resolveDynamicMangaChapterPages,
  searchDynamicWpAndGlobalMangaChapters,
} from '../sources/mangaGenericWp';
import {
  fetchMangaTimeChapterPages,
  fetchMangaTukChapterPages,
  searchMangaTimeChapters,
  searchMangaTukChapters,
} from '../sources/arabicApiConnectors';
import { extractGlobalAnimeEpisodeServers } from '../sources/animeGlobalSubs';

export interface EdgeRuntimeEnv {
  EDGE_TOKEN_SECRET?: string;
  PUBLIC_APP_URL?: string;
}

export const EDGE_STREAM_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const EDGE_API_UA = 'OtakuModApp/1.0';

export const EDGE_CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With, Cache-Control, Pragma, Range',
  'Access-Control-Expose-Headers':
    'Content-Length, Content-Range, Content-Disposition, Accept-Ranges, X-Estimated-Total-Bytes, X-Edge-Cache, X-Hybrid-Fallback, X-Skip-Edge-Cache, CF-Ray, X-Placement, Server',
};

const getOkanimeOrigin = () => getPrimarySourceOrigin('okanime', 'https://ww3.okanime.xyz');
const getAzoraOrigins = () => getSourceOrigins('azora', { fallbackOrigins: ['https://azorafly.com', 'https://azoramoon.com'] });
const getPrimaryAzoraOrigin = () => getPrimarySourceOrigin('azora', 'https://azorafly.com');
const getOlympusOrigins = () => getSourceOrigins('olympus', { fallbackOrigins: ['https://fareeqx.com', 'https://olympustaff.com'] });
const get3asqOrigins = () => getSourceOrigins('3asq', { fallbackOrigins: ['https://3asq.online', 'https://3asq.org'] });
const ANILIST_ENDPOINT = 'https://graphql.anilist.co';

function inferEdgeKnownSourceId(hostname: string): string {
  const h = (hostname || '').toLowerCase();
  if (h.includes('okanime')) return 'okanime';
  if (h.includes('animee4up') || h.includes('anime4up') || h.includes('zldct67') || h.includes('zby630s') || h.includes('yxqyziq') || h.includes('xnvnex4')) return 'anime4up';
  if (h.includes('animenest')) return 'animenest';
  if (h.includes('animetna')) return 'animetna';
  if (h.includes('ristoanime')) return 'ristoanime';
  if (h.includes('shahiid')) return 'shahiid';
  if (h.includes('myseed')) return 'myseed';
  if (h.includes('animerco')) return 'animerco';
  if (h.includes('spacepowerfan')) return 'spacepowerfan';
  if (h.includes('egydead')) return 'egydead';
  if (h.includes('modablajplus') || h.includes('byywuozvwjnixqqhvxpe')) return 'modablajplus';
  if (h.includes('stardima')) return 'stardima';
  if (h.includes('witanime')) return 'witanime';
  if (h.includes('anime3rb')) return 'anime3rb';
  if (h.includes('mangatime')) return 'mangatime';
  if (h.includes('mangatuk')) return 'mangatuk';
  if (h.includes('azorafly') || h.includes('azoramoon')) return 'azora';
  if (h.includes('fareeqx') || h.includes('olympustaff')) return 'olympus';
  if (h.includes('3asq')) return '3asq';
  if (h.includes('onma')) return 'onma';
  if (h.includes('lavascans')) return 'lavascans';
  if (h.includes('swatmanga') || h.includes('mangaswat')) return 'swatmanga';
  if (h.includes('aresnovel')) return 'aresnovel';
  if (h.includes('weebcentral')) return 'weebcentral';
  if (h.includes('mangapill')) return 'mangapill';
  if (h.includes('mangafire')) return 'mangafire';
  if (h.includes('dilar')) return 'dilar';
  return '';
}

const VIDEO_EXT_RE = /\.(?:mp4|m4v|webm|mkv|mov)(?:$|[?#])/i;

type PreferredQuality = 'auto' | 'FHD' | 'HD' | 'SD';
type QualityTier = 'FHD' | 'HD' | 'SD';

export interface EdgeEpisodeServer {
  serverName: string;
  url: string;
  type: 'iframe' | 'direct';
  quality?: '1080p' | '720p' | '480p' | 'multi' | 'auto';
  category?: 'watch' | 'download';
}

export interface EdgeResolvedTarget {
  streamUrl: string;
  referer: string;
  filename: string;
  mode: 'mp4' | 'hls';
  sizeBytes?: number | null;
  serverName?: string;
  resolvedQuality?: QualityTier;
  publicNoReferer?: boolean;
  mimeType?: string;
}

export interface EdgeSignedTokenPayload {
  u: string;
  r: string;
  f: string;
  m: string;
  k: 'mp4' | 'hls';
  s?: number | null;
  exp: number;
}

let isolateRandomKeyBytes: Uint8Array | null = null;
const memoryTokenStore = new Map<string, { payload: EdgeSignedTokenPayload; expiresAt: number }>();

const edgeEngineStartTime = Date.now();
let edgeCacheMode: '10k_smart_ram' | 'zero_live' = '10k_smart_ram';
const edgeMemoryCache = new Map<string, { data: unknown; expireAt: number }>();
let edgeCacheHits = 0;
let edgeCacheMisses = 0;

export function getEdgeCacheMode(): '10k_smart_ram' | 'zero_live' {
  return edgeCacheMode;
}

export function getEdgeCacheStats() {
  const now = Date.now();
  for (const [k, v] of edgeMemoryCache.entries()) {
    if (now >= v.expireAt) edgeMemoryCache.delete(k);
  }
  const total = edgeCacheHits + edgeCacheMisses;
  return {
    engine: 'cloudflare-edge-ram',
    mode: edgeCacheMode,
    hits: edgeCacheHits,
    misses: edgeCacheMisses,
    staleHits: 0,
    keys: edgeMemoryCache.size,
    keysCount: edgeMemoryCache.size,
    maxKeys: 1500,
    coalescedSaves: 0,
    inFlightRequests: 0,
    ksize: edgeMemoryCache.size * 64,
    vsize: edgeMemoryCache.size * 2048,
    hitRatioPercent: total > 0 ? Math.round((edgeCacheHits / total) * 100) : 0,
    defaultTtlSeconds: 120,
    uptimeSeconds: Math.max(1, Math.round((Date.now() - edgeEngineStartTime) / 1000)),
  };
}

const edgeInFlightRequests = new Map<string, Promise<any>>();

function edgeRamGet<T>(key: string): T | null {
  if (edgeCacheMode !== '10k_smart_ram') return null;
  const hit = edgeMemoryCache.get(key);
  if (!hit) {
    edgeCacheMisses++;
    return null;
  }
  if (Date.now() >= hit.expireAt) {
    edgeMemoryCache.delete(key);
    edgeCacheMisses++;
    return null;
  }
  edgeCacheHits++;
  return hit.data as T;
}

function edgeRamSet<T>(key: string, data: T, ttlMs: number): void {
  if (edgeCacheMode !== '10k_smart_ram') return;
  if (edgeMemoryCache.size >= 1500) {
    const firstKey = edgeMemoryCache.keys().next().value;
    if (firstKey) edgeMemoryCache.delete(firstKey);
  }
  edgeMemoryCache.set(key, { data, expireAt: Date.now() + ttlMs });
}

export function setEdgeCacheMode(newMode: string) {
  if (newMode === 'zero_live' || newMode === 'zero_cache_direct') {
    edgeCacheMode = 'zero_live';
    edgeMemoryCache.clear();
  } else {
    edgeCacheMode = '10k_smart_ram';
  }
  return getEdgeCacheStats();
}

export async function clearEdgeCache(): Promise<void> {
  edgeMemoryCache.clear();
  memoryTokenStore.clear();
  edgeInFlightRequests.clear();
  edgeCacheHits = 0;
  edgeCacheMisses = 0;
}

function edgeJson(data: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...EDGE_CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

// ============================================================================
// Security: Strict SSRF URL Validation & Safe Redirect Fetcher
// ============================================================================
export function isDisallowedPrivateHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '::1' ||
    h === '0.0.0.0' ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h.endsWith('.localhost')
  ) {
    return true;
  }
  if (/^\d+$/.test(h) || /^0x[0-9a-f]+$/i.test(h)) return true;
  if (/^127\./.test(h) || /^0\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) {
    return true;
  }
  const match172 = h.match(/^172\.(\d+)\./);
  if (match172) {
    const second = Number(match172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  const match100 = h.match(/^100\.(\d+)\./);
  if (match100) {
    const second = Number(match100[1]);
    if (second >= 64 && second <= 127) return true;
  }
  if (/^(?:fc|fd)[0-9a-f]{2}:/i.test(h) || /^fe80:/i.test(h) || /^::ffff:(?:127\.|10\.|192\.168\.|169\.254\.)/i.test(h)) {
    return true;
  }
  return false;
}

export function parseSafeHttpUrl(rawUrl: string | null | undefined): URL | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (isDisallowedPrivateHost(parsed.hostname)) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function fetchEdgeTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 7000,
): Promise<Response> {
  const safe = parseSafeHttpUrl(url);
  if (!safe) {
    throw new Error('Blocked unsafe URL');
  }
  const trackedSourceId = inferEdgeKnownSourceId(safe.hostname);
  if (trackedSourceId && isOriginCircuitOpen(safe.origin)) {
    throw new Error(`Circuit open for ${safe.origin}`);
  }
  const startedAt = Date.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(safe.toString(), {
      ...init,
      signal: ctrl.signal,
    });
    if (trackedSourceId) {
      if (res.ok) {
        recordSourceSuccess(trackedSourceId, safe.origin, Date.now() - startedAt);
      } else if (res.status >= 500 || res.status === 403 || res.status === 429) {
        recordSourceFailure(trackedSourceId, safe.origin, res.status);
      }
    }
    return res;
  } catch (err) {
    if (trackedSourceId) {
      recordSourceFailure(trackedSourceId, safe.origin, err);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchWithSafeRedirects(
  rawUrl: string,
  headers: Record<string, string>,
  timeoutMs = 18000,
  method: 'GET' | 'HEAD' = 'GET',
): Promise<{ response: Response; finalUrl: string; cookies: string }> {
  let currentUrl = rawUrl;
  const cookieJar = new Map<string, string>();
  const absorbSetCookies = (hdrs: Headers) => {
    const anyHdrs = hdrs as any;
    const rawList: string[] =
      typeof anyHdrs.getSetCookie === 'function'
        ? anyHdrs.getSetCookie()
        : hdrs.get('set-cookie')
        ? [hdrs.get('set-cookie') as string]
        : [];
    for (const entry of rawList) {
      const firstPart = String(entry || '').split(';')[0] || '';
      const eq = firstPart.indexOf('=');
      if (eq > 0) {
        const name = firstPart.slice(0, eq).trim();
        const val = firstPart.slice(eq + 1).trim();
        if (name) cookieJar.set(name, val);
      }
    }
  };
  const serializeCookies = () =>
    Array.from(cookieJar.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');

  for (let hop = 0; hop <= 6; hop++) {
    const safe = parseSafeHttpUrl(currentUrl);
    if (!safe) {
      throw new Error('Blocked unsafe redirect host');
    }
    const hopHeaders: Record<string, string> = { ...headers };
    if (hopHeaders.Referer && (safe.hostname.includes('vidcache.net') || safe.hostname.includes('googleusercontent.com'))) {
      delete hopHeaders.Referer;
    }
    const cookieStr = serializeCookies();
    if (cookieStr) {
      hopHeaders.Cookie = hopHeaders.Cookie ? `${hopHeaders.Cookie}; ${cookieStr}` : cookieStr;
    }
    const resp = await fetchEdgeTimeout(
      safe.toString(),
      {
        method,
        headers: hopHeaders,
        redirect: 'manual',
      },
      timeoutMs,
    );
    absorbSetCookies(resp.headers);
    if (
      (resp.status === 301 || resp.status === 302 || resp.status === 303 || resp.status === 307 || resp.status === 308) &&
      resp.headers.get('location')
    ) {
      try {
        await resp.body?.cancel();
      } catch {}
      currentUrl = new URL(resp.headers.get('location')!, safe.toString()).href;
      continue;
    }
    return { response: resp, finalUrl: safe.toString(), cookies: serializeCookies() };
  }
  throw new Error('Too many redirects');
}

// ============================================================================
// Stateless HMAC-SHA256 Signed Media Tokens (WebCrypto)
// ============================================================================
function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64url: string): Uint8Array {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  const bin = atob(b64 + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

async function getHmacKey(env: EdgeRuntimeEnv): Promise<CryptoKey> {
  const configured = (env.EDGE_TOKEN_SECRET || '').trim();
  let keyBytes: Uint8Array;
  if (configured.length >= 16) {
    keyBytes = new TextEncoder().encode(configured);
  } else {
    if (!isolateRandomKeyBytes) {
      isolateRandomKeyBytes = crypto.getRandomValues(new Uint8Array(32));
    }
    keyBytes = isolateRandomKeyBytes;
  }
  const keyCopy = new Uint8Array(keyBytes.length);
  keyCopy.set(keyBytes);
  return crypto.subtle.importKey(
    'raw',
    keyCopy.buffer,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

export async function signEdgeMediaToken(
  target: EdgeResolvedTarget,
  env: EdgeRuntimeEnv,
  ttlMs = 3 * 3600 * 1000,
): Promise<string> {
  const payload: EdgeSignedTokenPayload = {
    u: target.streamUrl,
    r: target.referer || '',
    f: target.filename || 'episode.mp4',
    m: target.mimeType || (target.mode === 'hls' ? 'application/vnd.apple.mpegurl' : 'video/mp4'),
    k: target.mode,
    s: target.sizeBytes || null,
    exp: Date.now() + ttlMs,
  };
  const encodedPayload = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await getHmacKey(env);
  const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(encodedPayload));
  const token = `ew1.${encodedPayload}.${toBase64Url(new Uint8Array(sigBuf))}`;

  if (memoryTokenStore.size > 300) {
    const now = Date.now();
    for (const [k, v] of memoryTokenStore.entries()) {
      if (v.expiresAt <= now) memoryTokenStore.delete(k);
    }
  }
  memoryTokenStore.set(token, { payload, expiresAt: payload.exp });
  return token;
}

export async function verifyEdgeMediaToken(
  token: string,
  env: EdgeRuntimeEnv,
): Promise<EdgeResolvedTarget | null> {
  if (!token) return null;

  const memHit = memoryTokenStore.get(token);
  if (memHit && memHit.expiresAt > Date.now() && parseSafeHttpUrl(memHit.payload.u)) {
    return {
      streamUrl: memHit.payload.u,
      referer: memHit.payload.r,
      filename: memHit.payload.f,
      mimeType: memHit.payload.m,
      mode: memHit.payload.k,
      sizeBytes: memHit.payload.s || null,
    };
  }

  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'ew1') return null;
  const [, payloadB64, sigB64] = parts;
  try {
    const key = await getHmacKey(env);
    const sigBytes = fromBase64Url(sigB64);
    const sigCopy = new Uint8Array(sigBytes.length);
    sigCopy.set(sigBytes);
    const dataBytes = new TextEncoder().encode(payloadB64);
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      sigCopy.buffer,
      dataBytes,
    );
    if (!valid) return null;

    const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(payloadB64))) as EdgeSignedTokenPayload;
    if (!payload || typeof payload.exp !== 'number' || payload.exp <= Date.now()) return null;
    if (!parseSafeHttpUrl(payload.u)) return null;

    return {
      streamUrl: payload.u,
      referer: String(payload.r || ''),
      filename: String(payload.f || 'episode.mp4'),
      mimeType: String(payload.m || 'video/mp4'),
      mode: payload.k === 'hls' ? 'hls' : 'mp4',
      sizeBytes: payload.s || null,
    };
  } catch {
    return null;
  }
}

// ============================================================================
// Pure-JS String & HTML Parsing Helpers (Zero Node / Cheerio)
// ============================================================================
function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/\\u0026/g, '&')
    .replace(/\\u003d/g, '=')
    .replace(/\\u002f/g, '/');
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
}

function extractSlugFromPath(href: string): string {
  if (!href) return '';
  try {
    const u = href.startsWith('http') ? new URL(href) : new URL(href, getOkanimeOrigin());
    const parts = u.pathname.split('/').filter(Boolean);
    const idx = parts.findIndex((p) => p === 'anime' || p === 'anime-p' || p === 'series');
    if (idx !== -1 && parts[idx + 1]) return parts[idx + 1];
    const epIdx = parts.findIndex((p) => p === 'episode');
    if (epIdx !== -1 && parts[epIdx + 1]) return parts[epIdx + 1].replace(/-episode-\d+.*$/i, '');
    return parts.pop() || '';
  } catch {
    return '';
  }
}

function normalizeOkanimeHostName(raw: string, url: string): string {
  return normalizeArabicHostName(raw, url);
}

function isMultiQualityWatchHost(serverName: string, url: string): boolean {
  const lower = `${serverName} ${url}`.toLowerCase();
  return (
    lower.includes('vk video') ||
    lower.includes('vk.com') ||
    lower.includes('vkvideo') ||
    lower.includes('ok.ru') ||
    lower.includes('dailymotion') ||
    lower.includes('videa') ||
    lower.includes('megamax') ||
    lower.includes('share4max')
  );
}

function mapOkanimeQuality(raw: string): '1080p' | '720p' | '480p' {
  const q = (raw || '').toUpperCase();
  if (q.includes('FHD') || q.includes('1080')) return '1080p';
  if (q.includes('SD') || q.includes('480') || q.includes('360')) return '480p';
  return '720p';
}

function getServerReliabilityScore(server: EdgeEpisodeServer): number {
  return getArabicServerReliabilityScore(server.serverName || '', server.url || '');
}

function isAdShortenerUrl(u: string): boolean {
  return isAdShortenerShared(u);
}

// ============================================================================
// OkAnime + Multi-Source Direct Edge Scrapers
// ============================================================================
async function fetchSiteHtml(url: string, timeoutMs = 6000): Promise<string> {
  const safe = parseSafeHttpUrl(url);
  if (!safe) {
    throw new Error('Blocked unsafe URL');
  }
  const res = await fetchEdgeTimeout(
    safe.toString(),
    {
      headers: {
        'User-Agent': EDGE_STREAM_UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'ar-EG,ar;q=0.9,en-US;q=0.8,en;q=0.7',
      },
    },
    timeoutMs,
  );
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const text = await res.text();
  if (text.length < 1500) throw new Error('Response too short');
  return text;
}

function parseOkanimeAnimeHtml(html: string, slug: string) {
  const withoutAside = html.replace(/<aside[\s\S]*?<\/aside>/gi, '');
  const h1Match =
    html.match(/<h1[^>]*class="[^"]*animepage-h1[^"]*"[^>]*>([\s\S]*?)<\/h1>/i) ||
    html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) ||
    html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
  let rawTitle = h1Match ? stripTags(h1Match[1]) : slug.replace(/-/g, ' ');
  rawTitle = rawTitle
    .replace(/-\s*أوك انمي.*$/i, '')
    .replace(/-\s*OkAnime.*$/i, '')
    .replace(/^جميع\s*حلقات\s*/i, '')
    .replace(/^انمي\s+/i, '')
    .replace(/\s*مترجم.*$/i, '')
    .trim();

  const posterMatch =
    html.match(/<img[^>]*class="[^"]*animepage-poster[^"]*"[^>]+(?:src|data-src)=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i);
  const posterUrl = posterMatch ? decodeHtmlEntities(posterMatch[1].trim()) : '';

  const descMatch =
    html.match(/class="[^"]*synopsis-text[^"]*"[^>]*>([\s\S]*?)<\/[^>]+>/i) ||
    html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i);
  const description = descMatch ? stripTags(descMatch[1]) : '';

  const mainColMatch = withoutAside.match(/class="[^"]*animepage-main-col[^"]*"[\s\S]*$/i);
  const epSearchZone = mainColMatch ? mainColMatch[0] : withoutAside;

  const episodes: { id: string; num: string; title: string; link: string; seasonNumber: number }[] = [];
  const anchorRegex = /<a\b[^>]*href=["']([^"']*\/episode\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = anchorRegex.exec(epSearchZone)) !== null) {
    const href = decodeHtmlEntities(m[1].trim());
    const text = stripTags(m[2]);
    const numMatch = href.match(/-episode-(\d+)(?:$|\/|\?|#)/i) || text.match(/(\d+)/);
    if (!numMatch || !numMatch[1]) continue;
    const epNum = String(parseInt(numMatch[1], 10));
    if (!epNum || epNum === 'NaN') continue;
    const fullLink = href.startsWith('http')
      ? href
      : `${getOkanimeOrigin()}${href.startsWith('/') ? href : `/${href}`}`;
    if (!episodes.some((e) => e.num === epNum)) {
      episodes.push({
        id: `${slug}__ep__${epNum}`,
        num: epNum,
        title: `الحلقة ${epNum}`,
        link: fullLink,
        seasonNumber: 1,
      });
    }
  }

  episodes.sort((a, b) => (parseInt(a.num, 10) || 0) - (parseInt(b.num, 10) || 0));
  const statusMatch = withoutAside.match(/الحالة[\s\S]{0,80}?(مستمر|يعرض|مكتمل|قادم|Ongoing|Completed|Upcoming)/i);
  const statusRaw = statusMatch ? statusMatch[1].toLowerCase() : '';
  const status =
    statusRaw.includes('مكتمل') || statusRaw.includes('completed')
      ? 'مكتمل'
      : statusRaw.includes('قادم') || statusRaw.includes('upcoming')
      ? 'قادم'
      : 'مستمر';

  return {
    slug,
    title: cleanAnimeTitle(rawTitle) || rawTitle,
    rawTitle,
    posterUrl,
    description,
    status,
    episodes,
  };
}

function cleanQueryForSearch(query: string): string {
  return cleanSearchQueryUnified(query);
}

function extractTargetSeasonNumberEdge(query: string): number {
  return extractSeasonAndPartFromTitle(query).seasonNumber;
}

function scoreSearchCandidates(
  query: string,
  results: { slug: string; title: string; isUpcoming?: boolean }[],
): string | null {
  if (!results.length) return null;
  const targetSeason = extractTargetSeasonNumberEdge(query);

  let bestSlug: string | null = null;
  let bestScore = -999;

  for (const item of results) {
    const score = scoreTitleCandidateUnified(query, item.title || item.slug, {
      candidateSlug: item.slug,
      preferredSeasonNum: targetSeason,
      isUpcoming: item.isUpcoming,
    });
    if (score > bestScore) {
      bestScore = score;
      bestSlug = item.slug;
    }
  }
  return bestScore >= 45 ? bestSlug : null;
}

async function searchEdgeOkanimeSlug(query: string): Promise<string | null> {
  if (isSourceCircuitOpen('okanime')) return null;
  const cleanQ = cleanQueryForSearch(query);
  if (!cleanQ) return null;
  try {
    const html = await fetchSiteHtml(`${getOkanimeOrigin()}/search?q=${encodeURIComponent(cleanQ)}`, 4500);
    const withoutAside = html.replace(/<aside[\s\S]*?<\/aside>/gi, '');
    const bySlug = new Map<string, { slug: string; title: string; isUpcoming?: boolean }>();
    const cardRe = /<a\b[^>]*href=["']([^"']*\/anime\/([^"'/?#]+)[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let m: RegExpExecArray | null;
    while ((m = cardRe.exec(withoutAside)) !== null) {
      const slug = m[2]?.trim();
      if (!slug || slug.includes('${')) continue;
      const anchorInner = m[3] || '';
      const altMatch = anchorInner.match(/alt=["']([^"']+)["']/i);
      const rawText = stripTags(anchorInner);
      const isNoise = !rawText || /^\d+\s*حلقة|^عدد الحلقات|^مشاهدة/i.test(rawText);
      const cleanedTitle = (!isNoise ? rawText : '') || altMatch?.[1]?.trim() || '';
      const context = withoutAside.slice(Math.max(0, m.index - 80), m.index + 320);
      const isUpcoming = /قادم|upcoming/i.test(context);
      const existing = bySlug.get(slug);
      if (!existing) {
        bySlug.set(slug, { slug, title: cleanedTitle || slug.replace(/-/g, ' '), isUpcoming });
      } else {
        if (cleanedTitle && (existing.title === slug.replace(/-/g, ' ') || cleanedTitle.length > existing.title.length)) {
          existing.title = cleanedTitle;
        }
        if (isUpcoming) existing.isUpcoming = true;
      }
    }
    return scoreSearchCandidates(query, Array.from(bySlug.values()));
  } catch {
    return null;
  }
}

// Legacy AnimeDar & Animerco helpers removed; multi-source logic lives in ./arabicSourcesEdge.ts

// ============================================================================
// AniList GraphQL + Translation on Edge
// ============================================================================
const EDGE_MEDIA_DETAILS_FRAGMENT = `
  id
  idMal
  title { romaji english native }
  synonyms
  coverImage { extraLarge large }
  bannerImage
  description(asHtml: false)
  episodes
  status
  season
  seasonYear
  startDate { year month day }
  endDate { year month day }
  averageScore
  popularity
  genres
  format
  duration
  studios(isMain: true) { nodes { name } }
  nextAiringEpisode { episode airingAt }
  streamingEpisodes { thumbnail }
  charactersPage1: characters(sort: [ROLE, FAVOURITES_DESC], page: 1, perPage: 25) {
    edges {
      role
      node { id name { full native } image { large } favourites }
      voiceActors(language: JAPANESE, sort: [FAVOURITES_DESC, RELEVANCE]) {
        id name { full } image { large }
      }
    }
  }
  recommendations(sort: RATING_DESC, perPage: 12) {
    nodes {
      mediaRecommendation {
        id idMal
        title { romaji english }
        coverImage { large extraLarge }
      }
    }
  }
  relations {
    edges {
      relationType(version: 2)
      node {
        id idMal type format countryOfOrigin episodes chapters seasonYear
        title { romaji english }
        coverImage { large extraLarge }
      }
    }
  }
`;

const EDGE_CHARACTER_PAGE_SELECTION = `{
  edges {
    role
    node { id name { full native } image { large } favourites }
    voiceActors(language: JAPANESE, sort: [FAVOURITES_DESC, RELEVANCE]) {
      id name { full } image { large }
    }
  }
}`;

let anilistBlockedUntil = 0;
// api.jikan.moe was permanently shut down on October 1, 2026.
let jikanBlockedUntil = Number.MAX_SAFE_INTEGER;
const EDGE_PROVIDER_COOLDOWN_MS = 5 * 60 * 1000;

const ANILIST_EDGE_CACHE_TTL_MS = 3 * 60 * 1000;
const ANILIST_EDGE_CACHE_MAX = 50;
const anilistEdgeCache = new Map<string, { data: any; expiresAt: number }>();
const anilistEdgeInFlight = new Map<string, Promise<any>>();

async function queryAniListEdge(query: string, variables: Record<string, any> = {}): Promise<any> {
  const cacheKey = `${query}::${JSON.stringify(variables || {})}`;
  const cached = anilistEdgeCache.get(cacheKey);
  if (cached) {
    if (Date.now() < cached.expiresAt) return cached.data;
    anilistEdgeCache.delete(cacheKey);
  }
  const existing = anilistEdgeInFlight.get(cacheKey);
  if (existing) return existing;

  if (Date.now() < anilistBlockedUntil) {
    throw new Error('AniList circuit open (edge cooldown)');
  }

  const reqPromise = (async () => {
    let lastErr: any = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const res = await fetchEdgeTimeout(
          ANILIST_ENDPOINT,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
              'User-Agent': EDGE_API_UA,
            },
            body: JSON.stringify({ query, variables }),
          },
          3200,
        );
        if (res.status === 403 || res.status === 429 || res.status >= 500) {
          anilistBlockedUntil = Date.now() + EDGE_PROVIDER_COOLDOWN_MS;
          throw new Error(`AniList HTTP ${res.status}`);
        }
        if (!res.ok) throw new Error(`AniList HTTP ${res.status}`);
        const json: any = await res.json();
        if (json?.data) {
          anilistBlockedUntil = 0;
          if (anilistEdgeCache.size >= ANILIST_EDGE_CACHE_MAX) {
            const oldestKey = anilistEdgeCache.keys().next().value;
            if (oldestKey !== undefined) anilistEdgeCache.delete(oldestKey);
          }
          anilistEdgeCache.set(cacheKey, { data: json.data, expiresAt: Date.now() + ANILIST_EDGE_CACHE_TTL_MS });
          return json.data;
        }
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 150));
          continue;
        }
        return null;
      } catch (err: any) {
        lastErr = err;
        const msg = String(err?.message || err || '').toLowerCase();
        if (msg.includes('abort') || msg.includes('timeout') || msg.includes('403') || msg.includes('429')) {
          anilistBlockedUntil = Date.now() + EDGE_PROVIDER_COOLDOWN_MS;
          break;
        }
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 150));
          continue;
        }
      }
    }
    throw lastErr || new Error('AniList query failed');
  })();

  anilistEdgeInFlight.set(cacheKey, reqPromise);
  try {
    return await reqPromise;
  } finally {
    anilistEdgeInFlight.delete(cacheKey);
  }
}

async function fetchEdgeExtraCharacters(mediaId: number): Promise<any[]> {
  if (!mediaId || mediaId <= 0) return [];
  try {
    const data = await queryAniListEdge(
      `query ($id: Int) {
        Media(id: $id) {
          charactersPage2: characters(sort: [ROLE, FAVOURITES_DESC], page: 2, perPage: 25) ${EDGE_CHARACTER_PAGE_SELECTION}
          charactersPage3: characters(sort: [ROLE, FAVOURITES_DESC], page: 3, perPage: 25) ${EDGE_CHARACTER_PAGE_SELECTION}
          charactersPage4: characters(sort: [ROLE, FAVOURITES_DESC], page: 4, perPage: 25) ${EDGE_CHARACTER_PAGE_SELECTION}
        }
      }`,
      { id: mediaId },
    ).catch(() => null);
    const m = data?.Media;
    if (!m) return [];
    return [
      ...(m.charactersPage2?.edges || []),
      ...(m.charactersPage3?.edges || []),
      ...(m.charactersPage4?.edges || []),
    ];
  } catch {
    return [];
  }
}

function mapJikanToEdgeMedia(j: any): any | null {
  if (!j || !j.mal_id) return null;
  const statusStr = String(j.status || '').toLowerCase();
  const status = statusStr.includes('finish')
    ? 'FINISHED'
    : statusStr.includes('not yet')
    ? 'NOT_YET_RELEASED'
    : 'RELEASING';
  return {
    id: j.mal_id,
    idMal: j.mal_id,
    title: {
      romaji: j.title || j.title_english || '',
      english: j.title_english || j.title || '',
      native: j.title_japanese || '',
    },
    coverImage: {
      extraLarge: j.images?.jpg?.large_image_url || j.images?.jpg?.image_url || '',
      large: j.images?.jpg?.image_url || '',
    },
    bannerImage: '',
    description: j.synopsis || '',
    episodes: j.episodes || null,
    status,
    season: j.season ? String(j.season).toUpperCase() : 'WINTER',
    seasonYear: j.year || j.aired?.prop?.from?.year || undefined,
    averageScore: j.score ? Math.round(Number(j.score) * 10) : 84,
    genres: Array.isArray(j.genres) ? j.genres.map((g: any) => g.name).filter(Boolean) : [],
    format: j.type || 'TV',
    duration: parseInt(String(j.duration || '24'), 10) || 24,
    studios: { nodes: Array.isArray(j.studios) ? j.studios.map((s: any) => ({ name: s.name })) : [] },
    synonyms: Array.isArray(j.title_synonyms) ? j.title_synonyms : [],
    streamingEpisodes: [],
    characters: { edges: [] },
    recommendations: { nodes: [] },
    relations: { edges: [] },
  };
}

function mapKitsuToEdgeMedia(k: any, explicitMalId?: number): any | null {
  const attr = k?.attributes;
  if (!attr) return null;
  const rawStatus = String(attr.status || '').toLowerCase();
  const status = rawStatus === 'finished' ? 'FINISHED' : rawStatus === 'upcoming' ? 'NOT_YET_RELEASED' : 'RELEASING';
  const year = attr.startDate ? Number(String(attr.startDate).slice(0, 4)) : undefined;
  const startMonth = attr.startDate ? Number(String(attr.startDate).slice(5, 7)) : 0;
  const derivedSeason =
    startMonth >= 1 && startMonth <= 3
      ? 'WINTER'
      : startMonth >= 4 && startMonth <= 6
      ? 'SPRING'
      : startMonth >= 7 && startMonth <= 9
      ? 'SUMMER'
      : startMonth >= 10 && startMonth <= 12
      ? 'FALL'
      : undefined;
  const startDay = attr.startDate ? Number(String(attr.startDate).slice(8, 10)) : 0;
  const endYear = attr.endDate ? Number(String(attr.endDate).slice(0, 4)) : 0;
  const endMonth = attr.endDate ? Number(String(attr.endDate).slice(5, 7)) : 0;
  const endDay = attr.endDate ? Number(String(attr.endDate).slice(8, 10)) : 0;
  return {
    id: undefined,
    idMal: explicitMalId || undefined,
    kitsuId: String(k.id || ''),
    title: {
      romaji: attr.titles?.en_jp || attr.canonicalTitle || '',
      english: attr.titles?.en || attr.canonicalTitle || '',
      native: attr.titles?.ja_jp || '',
    },
    coverImage: {
      extraLarge: attr.posterImage?.original || attr.posterImage?.large || '',
      large: attr.posterImage?.large || attr.posterImage?.medium || '',
    },
    bannerImage: attr.coverImage?.original || attr.coverImage?.large || '',
    description: attr.synopsis || attr.description || '',
    episodes: attr.episodeCount || null,
    status,
    season: derivedSeason,
    seasonYear: year && Number.isFinite(year) ? year : undefined,
    startDate: year && Number.isFinite(year) ? { year, month: startMonth || null, day: startDay || null } : undefined,
    endDate: endYear && Number.isFinite(endYear) ? { year: endYear, month: endMonth || null, day: endDay || null } : undefined,
    averageScore: attr.averageRating ? Math.round(Number(attr.averageRating)) : null,
    genres: Array.isArray(attr.genres) ? attr.genres : [],
    format: String(attr.subtype || 'TV').toUpperCase(),
    duration: attr.episodeLength || 24,
    studios: { nodes: [] },
    synonyms: Array.isArray(attr.abbreviatedTitles) ? attr.abbreviatedTitles : [],
    streamingEpisodes: [],
    characters: { edges: [] },
    recommendations: { nodes: [] },
    relations: { edges: [] },
  };
}

async function enrichKitsuRelationsEdge(kitsuId: string, mediaObj: any): Promise<void> {
  if (!kitsuId || !mediaObj) return;
  try {
    const res = await fetchEdgeTimeout(
      `https://kitsu.io/api/edge/anime/${encodeURIComponent(kitsuId)}/media-relationships?include=destination&page[limit]=20`,
      { headers: { 'User-Agent': EDGE_STREAM_UA, Accept: 'application/vnd.api+json' } },
      3500,
    );
    if (!res.ok) return;
    const json: any = await res.json();
    const includedMap = new Map<string, any>();
    for (const inc of Array.isArray(json?.included) ? json.included : []) {
      if (inc?.id) includedMap.set(`${inc.type}:${inc.id}`, inc);
    }
    const edges: any[] = [];
    const roleMap: Record<string, string> = {
      prequel: 'PREQUEL',
      sequel: 'SEQUEL',
      parent_story: 'PARENT',
      side_story: 'SIDE_STORY',
      spinoff: 'SPIN_OFF',
      alternative_version: 'ALTERNATIVE',
      adaptation: 'ADAPTATION',
      full_story: 'FULL_STORY',
    };
    for (const rel of Array.isArray(json?.data) ? json.data : []) {
      const destRef = rel?.relationships?.destination?.data;
      if (!destRef?.id || destRef.type !== 'anime') continue;
      const dest = includedMap.get(`${destRef.type}:${destRef.id}`);
      const attr = dest?.attributes;
      if (!attr) continue;
      const roleRaw = String(rel?.attributes?.role || '').toLowerCase();
      edges.push({
        relationType: roleMap[roleRaw] || 'OTHER',
        node: {
          id: 0,
          idMal: undefined,
          type: 'ANIME',
          format: String(attr.subtype || 'TV').toUpperCase(),
          episodes: attr.episodeCount || null,
          seasonYear: attr.startDate ? Number(String(attr.startDate).slice(0, 4)) : '',
          title: {
            english: attr.titles?.en || attr.canonicalTitle || '',
            romaji: attr.titles?.en_jp || attr.canonicalTitle || '',
          },
          coverImage: {
            extraLarge: attr.posterImage?.original || attr.posterImage?.large || '',
            large: attr.posterImage?.large || '',
          },
        },
      });
    }
    if (edges.length > 0) {
      mediaObj.relations = { edges };
    }
  } catch {}
}

async function fetchFallbackAnimeMetadataEdge(idOrQuery: string): Promise<any | null> {
  const clean = String(idOrQuery || '').trim();
  if (!clean) return null;
  const isNum = /^\d+$/.test(clean);
  let targetMalId = isNum ? clean : '';
  const mapped: any = null;

  if (mapped && targetMalId) {
    const [charsRes, relRes, recsRes] = await Promise.allSettled([
      fetchEdgeTimeout(`https://api.jikan.moe/v4/anime/${targetMalId}/characters`, { headers: { 'User-Agent': EDGE_API_UA, Accept: 'application/json' } }, 3500),
      fetchEdgeTimeout(`https://api.jikan.moe/v4/anime/${targetMalId}/relations`, { headers: { 'User-Agent': EDGE_API_UA, Accept: 'application/json' } }, 3500),
      fetchEdgeTimeout(`https://api.jikan.moe/v4/anime/${targetMalId}/recommendations`, { headers: { 'User-Agent': EDGE_API_UA, Accept: 'application/json' } }, 3500),
    ]);
    try {
      if (charsRes.status === 'fulfilled' && charsRes.value.ok) {
        const cj: any = await charsRes.value.json();
        mapped.characters = {
          edges: (Array.isArray(cj?.data) ? cj.data.slice(0, 100) : []).map((c: any) => {
            const va = c.voice_actors?.find((v: any) => v.language === 'Japanese');
            return {
              role: c.role === 'Main' ? 'MAIN' : 'SUPPORTING',
              node: {
                id: c.character?.mal_id,
                name: { full: c.character?.name || 'Character' },
                image: { large: c.character?.images?.jpg?.image_url || '' },
              },
              voiceActors: va ? [{ id: va.person?.mal_id, name: { full: va.person?.name || '' }, image: { large: va.person?.images?.jpg?.image_url || '' } }] : [],
            };
          }),
        };
      }
    } catch {}
    try {
      if (relRes.status === 'fulfilled' && relRes.value.ok) {
        const rj: any = await relRes.value.json();
        const relEdges: any[] = [];
        for (const grp of Array.isArray(rj?.data) ? rj.data : []) {
          const rType = String(grp?.relation || 'RELATED').toUpperCase().replace(/[^A-Z]+/g, '_');
          for (const entry of grp?.entry || []) {
            const eType = String(entry?.type || 'anime').toLowerCase();
            if (eType === 'manga') {
              relEdges.push({
                relationType: rType === 'ADAPTATION' ? 'ADAPTATION' : 'SOURCE',
                node: {
                  id: entry.mal_id,
                  idMal: entry.mal_id,
                  type: 'MANGA',
                  format: 'MANGA',
                  title: { english: entry.name, romaji: entry.name },
                  coverImage: { large: '' },
                },
              });
              continue;
            }
            if (eType !== 'anime') continue;
            relEdges.push({
              relationType: rType,
              node: {
                id: entry.mal_id,
                idMal: entry.mal_id,
                type: 'ANIME',
                format: 'TV',
                title: { english: entry.name, romaji: entry.name },
                coverImage: { large: '' },
              },
            });
          }
        }
        mapped.relations = { edges: relEdges };
      }
    } catch {}
    try {
      if (recsRes.status === 'fulfilled' && recsRes.value.ok) {
        const rcj: any = await recsRes.value.json();
        mapped.recommendations = {
          nodes: (Array.isArray(rcj?.data) ? rcj.data.slice(0, 12) : []).map((r: any) => ({
            mediaRecommendation: {
              id: r.entry?.mal_id,
              idMal: r.entry?.mal_id,
              title: { english: r.entry?.title, romaji: r.entry?.title },
              coverImage: { large: r.entry?.images?.jpg?.large_image_url || r.entry?.images?.jpg?.image_url || '' },
            },
          })),
        };
      }
    } catch {}
    return mapped;
  }

  if (!isNum) {
    try {
      const kitsuUrl = `https://kitsu.io/api/edge/anime?filter[text]=${encodeURIComponent(clean)}&page[limit]=1&include=genres,mappings`;
      const res = await fetchEdgeTimeout(
        kitsuUrl,
        { headers: { 'User-Agent': EDGE_API_UA, Accept: 'application/vnd.api+json' } },
        3800,
      );
      if (res.ok) {
        const json: any = await res.json();
        const item = json?.data?.[0];
        const included = Array.isArray(json?.included) ? json.included : [];
        let malMappedId: number | undefined;
        let alMappedId: number | undefined;
        const kitGenres: string[] = [];
        for (const inc of included) {
          if (inc?.type === 'genres' && inc?.attributes?.name) {
            kitGenres.push(String(inc.attributes.name));
          } else if (inc?.type === 'mappings') {
            const site = String(inc?.attributes?.externalSite || '').toLowerCase();
            const extId = Number(inc?.attributes?.externalId || 0);
            if (site === 'myanimelist/anime' && extId > 0) malMappedId = extId;
            if (site === 'anilist/anime' && extId > 0) alMappedId = extId;
          }
        }
        if (alMappedId && Date.now() >= anilistBlockedUntil) {
          const aniByKit = await queryAniListEdge(
            `query ($id: Int) { Media(id: $id, type: ANIME) { ${EDGE_MEDIA_DETAILS_FRAGMENT} } }`,
            { id: alMappedId },
          ).catch(() => null);
          if (aniByKit?.Media) return aniByKit.Media;
        }
        if (malMappedId && Date.now() >= jikanBlockedUntil) {
          const jFromKit = await fetchFallbackAnimeMetadataEdge(String(malMappedId)).catch(() => null);
          if (jFromKit) {
            if (!jFromKit.bannerImage && item?.attributes?.coverImage?.original) {
              jFromKit.bannerImage = item.attributes.coverImage.original;
            }
            return jFromKit;
          }
        }
        const kitsuMapped = mapKitsuToEdgeMedia(item, malMappedId);
        if (kitsuMapped) {
          if (kitGenres.length > 0) kitsuMapped.genres = kitGenres;
          if (item?.id) await enrichKitsuRelationsEdge(String(item.id), kitsuMapped);
          return kitsuMapped;
        }
      }
    } catch {}
  } else {
    try {
      const kitMapUrl = `https://kitsu.io/api/edge/mappings?filter[externalSite]=myanimelist/anime&filter[externalId]=${clean}&include=item`;
      const res = await fetchEdgeTimeout(
        kitMapUrl,
        { headers: { 'User-Agent': EDGE_API_UA, Accept: 'application/vnd.api+json' } },
        3200,
      );
      if (res.ok) {
        const json: any = await res.json();
        const included = Array.isArray(json?.included) ? json.included : [];
        const animeItem = included.find((x: any) => x?.type === 'anime') || included[0];
        const kitsuMapped = mapKitsuToEdgeMedia(animeItem, Number(clean));
        if (kitsuMapped) {
          if (animeItem?.id) await enrichKitsuRelationsEdge(String(animeItem.id), kitsuMapped);
          return kitsuMapped;
        }
      }
    } catch {}
  }
  return mapped;
}

function cleanEdgeDescription(raw: unknown): string {
  return String(raw || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/\[Written by.*?\]/gi, '')
    .replace(/\(Source:.*?\)/gi, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function isAlreadyArabicEdge(text: string): boolean {
  const arabicChars = (text.match(/[\u0600-\u06FF]/g) || []).length;
  const latinChars = (text.match(/[A-Za-z]/g) || []).length;
  return arabicChars >= 20 && arabicChars >= latinChars * 0.45;
}

async function translateChunkWithGoogleEdge(chunk: string): Promise<string> {
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=ar&dt=t&q=${encodeURIComponent(chunk)}`;
    const res = await fetchEdgeTimeout(url, { headers: { 'User-Agent': EDGE_API_UA } }, 4500);
    if (res.ok) {
      const json: any = await res.json();
      if (Array.isArray(json) && Array.isArray(json[0])) {
        const translated = json[0].map((p: any) => p?.[0] || '').join('').trim();
        if (translated && /[\u0600-\u06FF]/.test(translated)) return translated;
      }
    }
  } catch {}
  return '';
}

async function translateWithGeminiEdge(text: string, geminiApiKey: string): Promise<string> {
  const models = ['gemini-3.5-flash-lite', 'gemini-2.5-flash'];
  for (const model of models) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiApiKey)}`;
      const res = await fetchEdgeTimeout(
        url,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: {
              parts: [
                {
                  text: 'ترجم قصة الأنمي التالية إلى اللغة العربية الفصحى بأسلوب طبيعي وسلس ومختصر دون أي مقدمات أو تعليقات أو نصوص إضافية. احتفظ بأسماء الشخصيات والأعمال كما هي.',
                },
              ],
            },
            contents: [{ role: 'user', parts: [{ text: text.slice(0, 1800) }] }],
            generationConfig: { temperature: 0.2, maxOutputTokens: 768 },
          }),
        },
        7500,
      );
      if (!res.ok) continue;
      const json: any = await res.json().catch(() => null);
      const out = json?.candidates?.[0]?.content?.parts
        ?.map((p: any) => p?.text || '')
        .join('')
        .trim();
      if (out && isAlreadyArabicEdge(out)) return cleanEdgeDescription(out);
    } catch {}
  }
  return '';
}

async function translateSynopsisEdge(text: string, geminiApiKey?: string): Promise<string> {
  const cleaned = cleanEdgeDescription(text);
  if (!cleaned) return '';
  if (isAlreadyArabicEdge(cleaned)) return cleaned;

  const sliced = cleaned.slice(0, 1800);
  const chunks: string[] = [];
  for (let i = 0; i < sliced.length; i += 850) {
    chunks.push(sliced.slice(i, i + 850));
  }
  const translatedChunks = await Promise.all(chunks.map((c) => translateChunkWithGoogleEdge(c)));
  const combined = translatedChunks.filter(Boolean).join(' ').trim();
  if (combined && isAlreadyArabicEdge(combined)) return combined;

  const key = String(geminiApiKey || '').trim();
  if (key) {
    const gemOut = await translateWithGeminiEdge(cleaned, key);
    if (gemOut) return gemOut;
  }

  return cleaned;
}

export async function handleEdgeTranslateSynopsis(text: string, geminiApiKey?: string): Promise<Response> {
  const cleaned = cleanEdgeDescription(text);
  if (!cleaned) {
    return edgeJson({ success: false, message: 'النص مطلوب للترجمة.' }, 400);
  }
  const translated = await translateSynopsisEdge(cleaned, geminiApiKey);
  const hasArabic = isAlreadyArabicEdge(translated);
  return edgeJson({
    success: hasArabic,
    translated: translated || cleaned,
    isArabic: hasArabic,
  });
}

export async function handleEdgeAnimePoster(rawId: string): Promise<Response> {
  const cleanId = decodeURIComponent(String(rawId || '')).trim();
  if (!cleanId) return edgeJson({ success: false }, 400);

  const alMatch = cleanId.match(/^al-(\d+)$/i);
  const isPureNum = /^\d+$/.test(cleanId);
  try {
    if (alMatch || isPureNum) {
      const gql = alMatch
        ? `query ($id: Int) { Media(id: $id, type: ANIME) { coverImage { extraLarge large } } }`
        : `query ($idMal: Int) { Media(idMal: $idMal, type: ANIME) { coverImage { extraLarge large } } }`;
      const vars = alMatch ? { id: Number(alMatch[1]) } : { idMal: Number(cleanId) };
      const ani = await queryAniListEdge(gql, vars).catch(() => null);
      const url = ani?.Media?.coverImage?.extraLarge || ani?.Media?.coverImage?.large || '';
      if (url) {
        return edgeJson({ success: true, posterUrl: url });
      }
    }
  } catch {}
  return edgeJson({ success: false }, 404);
}

export async function handleEdgeAnimePictures(rawId: string, reqUrl?: URL): Promise<Response> {
  const decodedId = decodeURIComponent(String(rawId || '')).split('__ep__')[0].trim();
  const malHint = (reqUrl?.searchParams.get('malId') || '').trim();
  const titleHint = normalizeConfusableLatin((reqUrl?.searchParams.get('title') || '').trim());
  const alMatch = decodedId.match(/^al-(\d+)$/i);
  const alId = alMatch ? Number(alMatch[1]) : 0;
  let resolvedMalId = /^\d+$/.test(malHint)
    ? malHint
    : /^\d+$/.test(decodedId)
    ? decodedId
    : '';

  const pics: string[] = [];
  const pushPic = (u?: string | null) => {
    if (typeof u === 'string' && /^https?:\/\//i.test(u.trim())) {
      pics.push(u.trim());
    }
  };

  const aniPicsPromise = (async () => {
    try {
      let media: any = null;
      const picFrag = `id idMal bannerImage coverImage { extraLarge large } streamingEpisodes { thumbnail }`;
      if (alId > 0) {
        const d = await queryAniListEdge(`query ($id: Int) { Media(id: $id, type: ANIME) { ${picFrag} } }`, { id: alId }).catch(() => null);
        media = d?.Media || null;
      } else if (resolvedMalId) {
        const d = await queryAniListEdge(`query ($idMal: Int) { Media(idMal: $idMal, type: ANIME) { ${picFrag} } }`, { idMal: Number(resolvedMalId) }).catch(() => null);
        media = d?.Media || null;
        if (!media) {
          const dById = await queryAniListEdge(`query ($id: Int) { Media(id: $id, type: ANIME) { ${picFrag} } }`, { id: Number(resolvedMalId) }).catch(() => null);
          media = dById?.Media || null;
        }
      } else {
        const qTitle = titleHint || decodedId.replace(/^search-/i, '').replace(/-/g, ' ').trim();
        if (qTitle.length >= 2) {
          media = await searchEdgeAniListMediaByQuery(qTitle, picFrag, 'ANIME').catch(() => null);
        }
      }
      if (media) {
        if (!resolvedMalId && media.idMal) resolvedMalId = String(media.idMal);
        pushPic(media.bannerImage);
        if (Array.isArray(media.streamingEpisodes)) {
          for (const ep of media.streamingEpisodes.slice(0, 24)) pushPic(ep?.thumbnail);
        }
        pushPic(media.coverImage?.extraLarge || media.coverImage?.large);
      }
    } catch {}
  })();

  await aniPicsPromise;

  const deduped = Array.from(new Set(pics));
  if (deduped.length === 0) {
    return edgeJson({ success: false, hybridFallback: true, pictures: [] }, 200, { 'X-Hybrid-Fallback': '1' });
  }
  return edgeJson({ success: true, pictures: deduped });
}

function isFutureFuzzyDate(
  d?: { year?: number | null; month?: number | null; day?: number | null } | string | null,
): boolean {
  if (!d) return false;
  const now = new Date();
  const curY = now.getUTCFullYear();
  const curM = now.getUTCMonth() + 1;
  const curD = now.getUTCDate();
  if (typeof d === 'string') {
    const m = d.trim().match(/^(\d{4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?/);
    if (!m) return false;
    const y = Number(m[1]);
    const mo = m[2] ? Number(m[2]) : null;
    const dy = m[3] ? Number(m[3]) : null;
    if (y > curY) return true;
    if (y < curY) return false;
    if (mo !== null) {
      if (mo > curM) return true;
      if (mo < curM) return false;
    }
    if (dy !== null) return dy > curD;
    return false;
  }
  const y = Number(d.year || 0);
  if (!y) return false;
  if (y > curY) return true;
  if (y < curY) return false;
  const mo = Number(d.month || 0);
  if (mo > 0) {
    if (mo > curM) return true;
    if (mo < curM) return false;
  }
  const dy = Number(d.day || 0);
  if (dy > 0) return dy > curD;
  return false;
}

function getDaysUntilFuzzyDate(
  d?: { year?: number | null; month?: number | null; day?: number | null } | string | null,
): number | null {
  if (!d) return null;
  let y = 0;
  let m = 1;
  let day = 1;
  if (typeof d === 'string') {
    const match = d.trim().match(/^(\d{4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?/);
    if (!match) return null;
    y = Number(match[1]);
    m = match[2] ? Number(match[2]) : 1;
    day = match[3] ? Number(match[3]) : 1;
  } else {
    y = Number(d.year || 0);
    if (!y) return null;
    m = Number(d.month || 1);
    day = Number(d.day || 1);
  }
  const targetMs = Date.UTC(y, Math.max(0, m - 1), Math.max(1, day));
  const now = new Date();
  const todayMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((targetMs - todayMs) / 86400000);
}

function normalizeArabicStatus(raw?: string | null): 'مكتمل' | 'مستمر' | 'قادم' {
  const s = String(raw || '').toLowerCase();
  if (s.includes('finish') || s.includes('complete') || s.includes('مكتمل') || s.includes('منتهي')) {
    return 'مكتمل';
  }
  if (s.includes('not_yet') || s.includes('not yet') || s.includes('upcoming') || s.includes('قادم')) {
    return 'قادم';
  }
  return 'مستمر';
}

function scoreEdgeSearchMediaCandidate(
  cand: any,
  cleanQuery: string,
  yearHint: number,
  seasonHint: number,
  wantsMovie: boolean,
  mediaType: 'ANIME' | 'MANGA' = 'ANIME',
): number {
  const normScoreStr = (s: string) =>
    normalizeConfusableLatin(s || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const normQueryFull = normScoreStr(cleanQuery);
  const queryTokens = normQueryFull.split(' ').filter((t) => t.length >= 2);
  const titles = [
    cand?.title?.english,
    cand?.title?.romaji,
    ...(Array.isArray(cand?.synonyms) ? cand.synonyms.slice(0, 5) : []),
  ].filter(Boolean) as string[];

  let bestScore = 0;
  for (const t of titles) {
    const nt = normScoreStr(t);
    if (!nt) continue;
    if (nt === normQueryFull) {
      bestScore = Math.max(bestScore, 140);
      continue;
    }
    const tTokens = nt.split(' ').filter((x) => x.length >= 2);
    const matched = queryTokens.filter((qt) => tTokens.includes(qt)).length;
    const overlap = queryTokens.length > 0 ? matched / Math.max(queryTokens.length, tTokens.length) : 0;
    let pts = overlap * 100;
    if (nt.includes(normQueryFull) || normQueryFull.includes(nt)) pts += 18;
    bestScore = Math.max(bestScore, pts);
  }

  const candYear = Number(cand?.seasonYear || cand?.startDate?.year || 0);
  if (yearHint > 0 && candYear > 0) {
    if (candYear === yearHint) bestScore += 55;
    else if (Math.abs(candYear - yearHint) === 1) bestScore += 15;
    else bestScore -= 45;
  }

  if (mediaType === 'ANIME') {
    const candCombined = normScoreStr(`${cand?.title?.english || ''} ${cand?.title?.romaji || ''}`);
    const m =
      candCombined.match(/(?:season|s|cour)\s*(\d+)/i) ||
      candCombined.match(/(\d+)(?:nd|rd|th)\s*season/i);
    if (seasonHint > 1) {
      if (m && Number(m[1]) === seasonHint) bestScore += 35;
      else if (!m) bestScore -= 18;
    } else if (seasonHint === 0 && m && Number(m[1]) > 1) {
      bestScore -= 24;
    }
    if (wantsMovie) bestScore += cand?.format === 'MOVIE' ? 25 : -15;
    else if (cand?.format === 'TV' || cand?.format === 'ONA') bestScore += 6;
  } else if (Number(cand?.popularity || 0) > 10000) {
    bestScore += 6;
  }

  return bestScore;
}

function stripSeasonAndSubtitleForFranchiseEdge(raw: string): string {
  return normalizeConfusableLatin(String(raw || ''))
    .replace(/\b(?:season|part|cour|s)\s*\d+\b/gi, '')
    .replace(/\b\d+(?:st|nd|rd|th)\s*season\b/gi, '')
    .replace(/\b(?:second|third|fourth|final)\s+season\b/gi, '')
    .replace(/\bالموسم\s*(?:\d+|الأول|الثاني|الثالث|الرابع|الأخير)\b/gi, '')
    .replace(/\s+(?:II|III|IV|V)$/i, '')
    .replace(/[:\-–]\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function searchEdgeAniListMediaByQuery(
  rawQuery: string,
  fieldsFragment: string,
  mediaType: 'ANIME' | 'MANGA' = 'ANIME',
): Promise<any | null> {
  const normalizedRaw = normalizeConfusableLatin(String(rawQuery || '').replace(/^search-/i, '').replace(/-/g, ' '));
  const cleanQ = cleanAnimeTitle(normalizedRaw) || normalizedRaw;
  if (!cleanQ || cleanQ.length < 2) return null;

  const yearHintMatch = normalizedRaw.match(/\b(19\d{2}|20\d{2})\b/);
  const yearHint = yearHintMatch ? Number(yearHintMatch[1]) : 0;
  const seasonHintMatch =
    normalizedRaw.match(/(?:season|s|cour)\s*(\d+)/i) ||
    normalizedRaw.match(/(\d+)(?:nd|rd|th)\s*season/i);
  const seasonHint = seasonHintMatch ? Number(seasonHintMatch[1]) : 0;
  const wantsMovie = /\b(movie|film)\b/i.test(normalizedRaw);

  const candidateQueries = Array.from(
    new Set(
      [
        cleanQ,
        yearHint ? cleanQ.replace(new RegExp(`\\b${yearHint}\\b`, 'g'), '').replace(/\s+/g, ' ').trim() : '',
      ].filter((q) => q.length >= 2),
    ),
  );

  const candidates: any[] = [];
  for (const qCand of candidateQueries) {
    try {
      const d = await queryAniListEdge(
        `query ($search: String, $t: MediaType) {
          Page(page: 1, perPage: 10) {
            media(search: $search, type: $t, isAdult: false, sort: [SEARCH_MATCH, POPULARITY_DESC]) {
              id idMal format popularity seasonYear startDate { year }
              title { english romaji }
              synonyms
            }
          }
        }`,
        { search: qCand, t: mediaType },
      ).catch(() => null);
      const list = d?.Page?.media;
      if (Array.isArray(list)) {
        for (const item of list) {
          if (item?.id && !candidates.some((c) => c.id === item.id)) candidates.push(item);
        }
      }
      if (candidates.length >= 3) break;
    } catch {}
  }

  if (candidates.length > 0) {
    candidates.sort(
      (a, b) =>
        scoreEdgeSearchMediaCandidate(b, cleanQ, yearHint, seasonHint, wantsMovie, mediaType) -
        scoreEdgeSearchMediaCandidate(a, cleanQ, yearHint, seasonHint, wantsMovie, mediaType),
    );
    const bestCand = candidates[0];
    const bestScore = scoreEdgeSearchMediaCandidate(bestCand, cleanQ, yearHint, seasonHint, wantsMovie, mediaType);
    const chosenId = Number(bestCand?.id || 0);
    if (chosenId > 0 && bestScore >= 32 && titlesShareRootEdge(cleanQ, bestCand)) {
      const dById = await queryAniListEdge(
        `query ($id: Int, $t: MediaType) { Media(id: $id, type: $t) { ${fieldsFragment} } }`,
        { id: chosenId, t: mediaType },
      ).catch(() => null);
      if (dById?.Media) return dById.Media;
    }
  }

  const dDirect = await queryAniListEdge(
    `query ($s: String, $t: MediaType) { Media(search: $s, type: $t, isAdult: false) { ${fieldsFragment} } }`,
    { s: cleanQ, t: mediaType },
  ).catch(() => null);
  if (dDirect?.Media && titlesShareRootEdge(cleanQ, dDirect.Media)) {
    return dDirect.Media;
  }
  return null;
}

async function expandEdgeRelatedAnime(media: any, posterUrl: string, resolvedMalId?: number | string): Promise<any[]> {
  const relFormatMap: Record<string, string> = {
    PREQUEL: 'Prequel',
    SEQUEL: 'Sequel',
    PARENT: 'Parent story',
    SIDE_STORY: 'Side story',
    SPIN_OFF: 'Spin-off',
    ALTERNATIVE: 'Alternative version',
    SUMMARY: 'Summary',
    FULL_STORY: 'Full story',
    OTHER: 'Other',
  };

  const seenRel = new Set<number>();
  if (media?.idMal) seenRel.add(Number(media.idMal));
  if (media?.id) seenRel.add(Number(media.id));
  const expandedIds = new Set<number>();
  if (media?.id) expandedIds.add(Number(media.id));
  const frontier = new Map<number, 'Prequel' | 'Sequel' | 'Related'>();
  const related: any[] = [];

  const isNoiseEdge = (node: any, rt: string): boolean => {
    if (!node || node.type !== 'ANIME') return true;
    if (rt === 'CHARACTER' || rt === 'ADAPTATION') return true;
    const fullT = `${node.title?.english || ''} ${node.title?.romaji || ''}`.toLowerCase();
    return /\bx\b|crossover|dream 9|kyutai panic|nisshin|cup noodle|hungry days|toriko/i.test(fullT);
  };

  const pushEdge = (e: any, overrideRel?: string) => {
    const rt = String(e?.relationType || '').toUpperCase();
    if (!e?.node || isNoiseEdge(e.node, rt)) return;
    const aniId = Number(e.node.id || 0);
    const malId = Number(e.node.idMal || 0);
    const relId: number | string = malId || (aniId ? `al-${aniId}` : '');
    if (!relId || (malId && seenRel.has(malId)) || (aniId && seenRel.has(aniId))) return;
    if (malId) seenRel.add(malId);
    if (aniId) seenRel.add(aniId);
    related.push({
      relation: overrideRel || relFormatMap[rt] || rt.replace(/_/g, ' ') || 'Related',
      name: e.node.title?.romaji || e.node.title?.english || 'Anime',
      romajiTitle: e.node.title?.romaji || '',
      englishTitle: e.node.title?.english || '',
      mal_id: relId,
      anilistId: aniId || undefined,
      type: e.node.format || 'TV',
      format: e.node.format || 'TV',
      episodes: e.node.episodes || null,
      year: e.node.seasonYear || '',
      posterUrl: e.node.coverImage?.extraLarge || e.node.coverImage?.large || posterUrl,
    });
  };

  const EXPAND_SET = new Set(['PREQUEL', 'SEQUEL', 'PARENT', 'FULL_STORY', 'ALTERNATIVE', 'SIDE_STORY', 'SPIN_OFF']);
  const TIMELINE_SET = new Set(['PREQUEL', 'SEQUEL', 'PARENT', 'FULL_STORY']);

  for (const e of media?.relations?.edges || []) {
    const rt = String(e?.relationType || '').toUpperCase();
    if (!e?.node || isNoiseEdge(e.node, rt)) continue;
    pushEdge(e);
    const h1Id = Number(e.node.id || 0);
    if (!h1Id || !EXPAND_SET.has(rt)) continue;
    const h1Dir: 'Prequel' | 'Sequel' | 'Related' =
      rt === 'PREQUEL' || rt === 'PARENT' ? 'Prequel' : rt === 'SEQUEL' ? 'Sequel' : 'Related';
    const inlineSubs = Array.isArray(e.node.relations?.edges) ? e.node.relations.edges : [];
    if (inlineSubs.length === 0) {
      frontier.set(h1Id, h1Dir);
      continue;
    }
    expandedIds.add(h1Id);
    for (const sub of inlineSubs) {
      const srt = String(sub?.relationType || '').toUpperCase();
      if (!sub?.node || isNoiseEdge(sub.node, srt)) continue;
      if (h1Dir === 'Related' && !TIMELINE_SET.has(srt) && srt !== 'SIDE_STORY' && srt !== 'SPIN_OFF') continue;
      let inh = relFormatMap[srt] || 'Related';
      if (h1Dir === 'Related' && TIMELINE_SET.has(srt)) inh = 'Other';
      else if (h1Dir === 'Prequel' && (srt === 'PREQUEL' || srt === 'PARENT')) inh = 'Prequel';
      else if (h1Dir === 'Sequel' && srt === 'SEQUEL') inh = 'Sequel';
      pushEdge(sub, inh);
      const h2Id = Number(sub.node.id || 0);
      if (h2Id && !expandedIds.has(h2Id) && EXPAND_SET.has(srt) && (h1Dir !== 'Related' || TIMELINE_SET.has(srt))) {
        frontier.set(
          h2Id,
          h1Dir === 'Prequel' && (srt === 'PREQUEL' || srt === 'PARENT')
            ? 'Prequel'
            : h1Dir === 'Sequel' && srt === 'SEQUEL'
            ? 'Sequel'
            : 'Related',
        );
      }
    }
  }

  if (frontier.size > 0) {
    const batchQ = `
      query ($ids: [Int]) {
        Page(page: 1, perPage: 50) {
          media(id_in: $ids, type: ANIME) {
            id
            relations {
              edges {
                relationType(version: 2)
                node {
                  id idMal type format episodes seasonYear
                  title { romaji english }
                  coverImage { large extraLarge }
                }
              }
            }
          }
        }
      }
    `;
    for (let round = 0; round < 2 && frontier.size > 0 && related.length < 48; round++) {
      const entries = Array.from(frontier.entries()).slice(0, 25);
      const ids = entries.map(([k]) => k);
      const dirMap = new Map(entries);
      ids.forEach((k) => {
        frontier.delete(k);
        expandedIds.add(k);
      });
      try {
        const bd = await queryAniListEdge(batchQ, { ids }).catch(() => null);
        for (const mNode of bd?.Page?.media || []) {
          const pDir = dirMap.get(Number(mNode?.id)) || 'Related';
          for (const ne of mNode?.relations?.edges || []) {
            const nrt = String(ne?.relationType || '').toUpperCase();
            if (!ne?.node || isNoiseEdge(ne.node, nrt) || nrt === 'OTHER') continue;
            let inh = relFormatMap[nrt] || 'Related';
            if (pDir === 'Related' && TIMELINE_SET.has(nrt)) inh = 'Other';
            else if (pDir === 'Prequel' && (nrt === 'PREQUEL' || nrt === 'PARENT')) inh = 'Prequel';
            else if (pDir === 'Sequel' && nrt === 'SEQUEL') inh = 'Sequel';
            pushEdge(ne, inh);
            const nid = Number(ne.node.id || 0);
            if (nid && !expandedIds.has(nid) && EXPAND_SET.has(nrt) && (pDir !== 'Related' || TIMELINE_SET.has(nrt))) {
              frontier.set(
                nid,
                pDir === 'Prequel' && (nrt === 'PREQUEL' || nrt === 'PARENT')
                  ? 'Prequel'
                  : pDir === 'Sequel' && nrt === 'SEQUEL'
                  ? 'Sequel'
                  : 'Related',
              );
            }
          }
        }
      } catch {
        break;
      }
    }
  }

  // Fallback to Jikan /relations if AniList yielded 0 related seasons
  if (related.length === 0 && resolvedMalId && /^\d+$/.test(String(resolvedMalId)) && Date.now() >= jikanBlockedUntil) {
    try {
      const jr = await fetchEdgeTimeout(
        `https://api.jikan.moe/v4/anime/${resolvedMalId}/relations`,
        { headers: { 'User-Agent': EDGE_API_UA, Accept: 'application/json' } },
        2800,
      );
      if (jr.status === 403 || jr.status === 429 || jr.status >= 500) {
        jikanBlockedUntil = Date.now() + EDGE_PROVIDER_COOLDOWN_MS;
      } else if (jr.ok) {
        const rj: any = await jr.json();
        for (const grp of Array.isArray(rj?.data) ? rj.data : []) {
          const rLabel = String(grp?.relation || 'Related');
          const rUpper = rLabel.toUpperCase().replace(/[^A-Z]+/g, '_');
          if (rUpper === 'ADAPTATION' || rUpper === 'CHARACTER') continue;
          for (const entry of grp?.entry || []) {
            if (entry?.type && entry.type !== 'anime') continue;
            const malId = Number(entry?.mal_id || 0);
            if (!malId || seenRel.has(malId)) continue;
            seenRel.add(malId);
            related.push({
              relation: relFormatMap[rUpper] || rLabel,
              name: entry.name || 'Anime',
              romajiTitle: entry.name || '',
              englishTitle: entry.name || '',
              mal_id: malId,
              type: 'TV',
              format: 'TV',
              episodes: null,
              year: '',
              posterUrl: '',
            });
          }
        }
      }
    } catch {}
  }

  return related;
}

function titlesShareRootEdge(hint: string, mediaObj: any): boolean {
  const h = normalizeConfusableLatin(hint || '').toLowerCase().trim();
  if (!h || h.length < 2) return true;
  if (h === 'anime' || isGarbageAnimeBadgeTitle(hint)) return false;
  return animeObjectMatchesTitleHintStrict(mediaObj, h);
}

export async function handleEdgeAnimeDetails(
  rawId: string,
  reqUrl?: URL,
  metaCreds?: EdgeMetaCredentials,
): Promise<Response> {
  const decodedId = decodeURIComponent(String(rawId || '')).trim();
  const cleanIdPart = decodedId.split('__ep__')[0].replace(/^\/+|\/+$/g, '');
  const alPrefixedMatch = cleanIdPart.match(/^al-(\d+)$/i);
  const alPrefixedId = alPrefixedMatch ? Number(alPrefixedMatch[1]) : 0;
  const kitsuPrefixedMatch = cleanIdPart.match(/^kitsu-(\d+)$/i);
  const kitsuPrefixedId = kitsuPrefixedMatch ? kitsuPrefixedMatch[1] : '';
  const isPureNum = !alPrefixedId && !kitsuPrefixedId && /^\d+$/.test(cleanIdPart);
  const numId = isPureNum ? Number(cleanIdPart) : 0;
  const isDirectDubbed =
    cleanIdPart.startsWith('spf__') ||
    cleanIdPart.startsWith('egy__') ||
    cleanIdPart.startsWith('mp__') ||
    cleanIdPart.startsWith('sd__');
  const slugHint = (reqUrl?.searchParams.get('slug') || '').trim();
  const titleHint = normalizeConfusableLatin((reqUrl?.searchParams.get('title') || '').trim());
  const alIdHint = Number(reqUrl?.searchParams.get('alId') || 0) || alPrefixedId;

  let media: any = null;
  let okanimeData: ReturnType<typeof parseOkanimeAnimeHtml> | null = null;
  let directDubbedData: Awaited<ReturnType<typeof fetchSpacePowerFanDetailsBySlugEdge>> = null;
  let multiSourceEps: { id: string; num: string; title: string; link: string; seasonNumber: number }[] = [];
  let multiSourceMeta: { title?: string; posterUrl?: string; description?: string; status?: string } | null = null;

  try {
    const okSlugToFetch =
      cleanIdPart === 'random'
        ? ''
        : slugHint || (!isPureNum && !alPrefixedId && !kitsuPrefixedId && !isDirectDubbed && !cleanIdPart.startsWith('search-') ? cleanIdPart : '');
    if (kitsuPrefixedId) {
      try {
        const kitRes = await fetchEdgeTimeout(
          `https://kitsu.io/api/edge/anime/${encodeURIComponent(kitsuPrefixedId)}?include=genres,mappings`,
          { headers: { 'User-Agent': EDGE_API_UA, Accept: 'application/vnd.api+json' } },
          4000,
        );
        if (kitRes.ok) {
          const kitJson: any = await kitRes.json();
          const kitItem = kitJson?.data;
          const included = Array.isArray(kitJson?.included) ? kitJson.included : [];
          let malMapped: number | undefined;
          let alMapped: number | undefined;
          const kitGenres: string[] = [];
          for (const inc of included) {
            if (inc?.type === 'genres' && inc?.attributes?.name) {
              kitGenres.push(String(inc.attributes.name));
            } else if (inc?.type === 'mappings') {
              const site = String(inc?.attributes?.externalSite || '').toLowerCase();
              const extId = Number(inc?.attributes?.externalId || 0);
              if (site === 'myanimelist/anime' && extId > 0) malMapped = extId;
              if (site === 'anilist/anime' && extId > 0) alMapped = extId;
            }
          }
          if (alMapped) {
            const byAl = await queryAniListEdge(
              `query ($id: Int) { Media(id: $id, type: ANIME) { ${EDGE_MEDIA_DETAILS_FRAGMENT} } }`,
              { id: alMapped },
            ).catch(() => null);
            if (byAl?.Media) media = byAl.Media;
          }
          if (!media && malMapped) {
            const byMal = await queryAniListEdge(
              `query ($idMal: Int) { Media(idMal: $idMal, type: ANIME) { ${EDGE_MEDIA_DETAILS_FRAGMENT} } }`,
              { idMal: malMapped },
            ).catch(() => null);
            if (byMal?.Media) media = byMal.Media;
          }
          if (!media && kitItem) {
            const mappedKit = mapKitsuToEdgeMedia(kitItem, malMapped);
            if (mappedKit) {
              if (kitGenres.length > 0) mappedKit.genres = kitGenres;
              await enrichKitsuRelationsEdge(String(kitsuPrefixedId), mappedKit);
              media = mappedKit;
            }
          }
        }
      } catch {}
      if (!media && titleHint) {
        media = await searchEdgeAniListMediaByQuery(titleHint, EDGE_MEDIA_DETAILS_FRAGMENT, 'ANIME').catch(() => null);
      }
    } else if (isDirectDubbed) {
      directDubbedData = cleanIdPart.startsWith('mp__')
        ? await fetchModablajPlusDetailsByIdEdge(cleanIdPart).catch(() => null)
        : cleanIdPart.startsWith('sd__')
        ? await fetchStarDimaDetailsByIdEdge(cleanIdPart).catch(() => null)
        : cleanIdPart.startsWith('spf__')
        ? await fetchSpacePowerFanDetailsBySlugEdge(cleanIdPart).catch(() => null)
        : await fetchEgyDeadDetailsBySlugEdge(cleanIdPart).catch(() => null);
      if (directDubbedData?.title) {
        const cleanDubTitle = directDubbedData.title
          .replace(/مدبلج.*$/i, '')
          .replace(/^مشاهدة\s+/i, '')
          .trim();
        if (cleanDubTitle.length >= 2) {
          media = await searchEdgeAniListMediaByQuery(cleanDubTitle, EDGE_MEDIA_DETAILS_FRAGMENT, 'ANIME').catch(() => null);
        }
      }
    } else if (cleanIdPart === 'random') {
      const EDGE_RANDOM_POOL = [
        21, 11061, 1535, 5114, 16498, 30276, 31964, 38000,
        40028, 44511, 1735, 20, 269, 1575, 2904, 52991,
        52299, 58567, 40748, 51009, 37521, 49387, 9253, 19,
        1, 2001, 20583, 32281, 33352, 37999, 38524, 41467,
        42249, 43608, 48569, 50265, 51179, 53887, 54865, 56163
      ];
      const excludeSet = new Set(
        String(reqUrl?.searchParams.get('exclude') || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      );
      const page = Math.floor(Math.random() * 12) + 1;
      const randData = await queryAniListEdge(
        `query ($p: Int) { Page(page: $p, perPage: 20) { media(type: ANIME, sort: POPULARITY_DESC, isAdult: false) { ${EDGE_MEDIA_DETAILS_FRAGMENT} } } }`,
        { p: page },
      ).catch(() => null);
      const list = (randData?.Page?.media || []).filter(
        (m: any) =>
          m &&
          !excludeSet.has(String(m.idMal || '')) &&
          !excludeSet.has(`al-${m.id || ''}`) &&
          !excludeSet.has(String(m.id || '')),
      );
      if (list.length > 0) {
        media = list[Math.floor(Math.random() * list.length)];
      } else {
        const availPool = EDGE_RANDOM_POOL.filter((idN) => !excludeSet.has(String(idN)));
        const pickPool = availPool.length > 0 ? availPool : EDGE_RANDOM_POOL;
        const pickedMal = pickPool[Math.floor(Math.random() * pickPool.length)];
        const dMal = await queryAniListEdge(
          `query ($idMal: Int) { Media(idMal: $idMal, type: ANIME) { ${EDGE_MEDIA_DETAILS_FRAGMENT} } }`,
          { idMal: pickedMal },
        ).catch(() => null);
        media = dMal?.Media || (await fetchFallbackAnimeMetadataEdge(String(pickedMal)).catch(() => null));
      }
    } else if (alPrefixedId > 0) {
      const [aniRes, okRes] = await Promise.allSettled([
        queryAniListEdge(
          `query ($id: Int) { Media(id: $id, type: ANIME) { ${EDGE_MEDIA_DETAILS_FRAGMENT} } }`,
          { id: alPrefixedId },
        ).then((d) => d?.Media || null).catch(() => null),
        okSlugToFetch && !isSourceCircuitOpen('okanime')
          ? fetchSiteHtml(`${getOkanimeOrigin()}/anime/${okSlugToFetch}`, 5000)
          : Promise.resolve(''),
      ]);
      if (aniRes.status === 'fulfilled') media = aniRes.value;
      if (okRes.status === 'fulfilled' && okRes.value && okSlugToFetch) {
        okanimeData = parseOkanimeAnimeHtml(okRes.value, okSlugToFetch);
      }
      if (!media && (titleHint || okanimeData?.title)) {
        media = await searchEdgeAniListMediaByQuery(titleHint || okanimeData?.title || '', EDGE_MEDIA_DETAILS_FRAGMENT, 'ANIME').catch(() => null);
      }
    } else if (isPureNum && numId > 0) {
      const [aniRes, okRes] = await Promise.allSettled([
        (async () => {
          if (alIdHint > 0) {
            const byAlHint = await queryAniListEdge(
              `query ($id: Int) { Media(id: $id, type: ANIME) { ${EDGE_MEDIA_DETAILS_FRAGMENT} } }`,
              { id: alIdHint },
            ).catch(() => null);
            if (byAlHint?.Media && (!titleHint || titlesShareRootEdge(titleHint, byAlHint.Media))) {
              return byAlHint.Media;
            }
          }
          const d = await queryAniListEdge(
            `query ($idMal: Int) { Media(idMal: $idMal, type: ANIME) { ${EDGE_MEDIA_DETAILS_FRAGMENT} } }`,
            { idMal: numId },
          ).catch(() => null);
          if (d?.Media) {
            if (!titleHint || titlesShareRootEdge(titleHint, d.Media)) {
              return d.Media;
            }
          }
          const dByAni = await queryAniListEdge(
            `query ($id: Int) { Media(id: $id, type: ANIME) { ${EDGE_MEDIA_DETAILS_FRAGMENT} } }`,
            { id: numId },
          ).catch(() => null);
          if (dByAni?.Media && (!titleHint || titlesShareRootEdge(titleHint, dByAni.Media))) {
            return dByAni.Media;
          }
          if (titleHint) {
            const byTitle = await searchEdgeAniListMediaByQuery(titleHint, EDGE_MEDIA_DETAILS_FRAGMENT, 'ANIME').catch(() => null);
            if (byTitle && titlesShareRootEdge(titleHint, byTitle)) return byTitle;
          }
          if (d?.Media) return d.Media;
          if (dByAni?.Media && !titleHint) return dByAni.Media;
          return await fetchFallbackAnimeMetadataEdge(cleanIdPart).catch(() => null);
        })(),
        okSlugToFetch && !isSourceCircuitOpen('okanime')
          ? fetchSiteHtml(`${getOkanimeOrigin()}/anime/${okSlugToFetch}`, 5000)
          : Promise.resolve(''),
      ]);
      if (aniRes.status === 'fulfilled') media = aniRes.value;
      if (okRes.status === 'fulfilled' && okRes.value && okSlugToFetch) {
        okanimeData = parseOkanimeAnimeHtml(okRes.value, okSlugToFetch);
      }
      const effectiveHint = titleHint || okanimeData?.title || '';
      if (media && effectiveHint && /[a-zA-Z]{2,}/.test(effectiveHint) && !titlesShareRootEdge(effectiveHint, media)) {
        const reResolved = await searchEdgeAniListMediaByQuery(effectiveHint, EDGE_MEDIA_DETAILS_FRAGMENT, 'ANIME').catch(() => null);
        if (reResolved && titlesShareRootEdge(effectiveHint, reResolved)) {
          media = reResolved;
        }
      }
    } else {
      const cleanSearchTitle = normalizeConfusableLatin(cleanIdPart.replace(/^search-/i, '').replace(/-/g, ' ')).trim() || titleHint;
      const [okHtmlRes, aniSearchRes] = await Promise.allSettled([
        okSlugToFetch && !isSourceCircuitOpen('okanime')
          ? fetchSiteHtml(`${getOkanimeOrigin()}/anime/${okSlugToFetch}`, 5000)
          : Promise.reject(new Error('no slug')),
        alIdHint > 0
          ? queryAniListEdge(
              `query ($id: Int) { Media(id: $id, type: ANIME) { ${EDGE_MEDIA_DETAILS_FRAGMENT} } }`,
              { id: alIdHint },
            ).then((d) => d?.Media || null)
          : searchEdgeAniListMediaByQuery(titleHint || cleanSearchTitle, EDGE_MEDIA_DETAILS_FRAGMENT, 'ANIME'),
      ]);
      if (okHtmlRes.status === 'fulfilled') {
        okanimeData = parseOkanimeAnimeHtml(okHtmlRes.value, okSlugToFetch);
      }
      if (aniSearchRes.status === 'fulfilled') {
        media = aniSearchRes.value || null;
      }
      if (!media) {
        const fallbackTitle = okanimeData?.title || titleHint || cleanSearchTitle;
        if (fallbackTitle) {
          media = await searchEdgeAniListMediaByQuery(fallbackTitle, EDGE_MEDIA_DETAILS_FRAGMENT, 'ANIME').catch(() => null);
          if (!media) {
            media = await fetchFallbackAnimeMetadataEdge(fallbackTitle).catch(() => null);
          }
        }
      }
    }

    // Backfill episodes from Anime4up / MySeed if OkAnime returned 0 episodes, partial episodes (< 55% of known count), or episode gaps
    const earlyCurUtcYear = new Date().getUTCFullYear();
    const earlyHasStartedByDate = Boolean(media?.startDate?.year) && !isFutureFuzzyDate(media?.startDate);
    const earlyIsMediaFuture =
      media?.status === 'NOT_YET_RELEASED' ||
      isFutureFuzzyDate(media?.startDate) ||
      (!earlyHasStartedByDate &&
        media?.status !== 'RELEASING' &&
        media?.status !== 'FINISHED' &&
        Boolean(media?.seasonYear && Number(media.seasonYear) > earlyCurUtcYear));
    const earlyDaysUntilStart = getDaysUntilFuzzyDate(media?.startDate);
    const earlySkipScrapeFarFuture =
      earlyIsMediaFuture && (earlyDaysUntilStart === null || earlyDaysUntilStart > 14);
    const normStripLeadingThe = (raw: string) =>
      normalizeConfusableLatin(raw || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
    const targetTitlesNormForAlt = [media?.title?.romaji, media?.title?.english, titleHint]
      .filter((x): x is string => Boolean(x))
      .map((x) => normStripLeadingThe(x));
    const hasSameStemAlternativeRel = (media?.relations?.edges || []).some((edge: any) => {
      if (String(edge?.relationType || '').toUpperCase() !== 'ALTERNATIVE') return false;
      const altNode = edge?.node;
      if (!altNode || altNode.type !== 'ANIME') return false;
      const altTitles = [altNode.title?.romaji, altNode.title?.english]
        .filter((x): x is string => Boolean(x))
        .map((x) => normStripLeadingThe(x));
      return targetTitlesNormForAlt.some((tn) => {
        const tStem = tn.replace(/^the\s+/, '').trim();
        return tStem.length >= 3 && altTitles.some((an) => an.replace(/^the\s+/, '').trim() === tStem && an !== tn);
      });
    });

    const okEpsInitial = Array.isArray(okanimeData?.episodes) ? okanimeData.episodes : [];
    const expectedMediaEps = Number(media?.episodes || (Number(media?.nextAiringEpisode?.episode || 0) > 1 ? Number(media.nextAiringEpisode.episode) - 1 : 0) || 0);
    const mediaFormatUpper = String(media?.format || '').toUpperCase();
    const standaloneMarkerRe = /(?:^|[\s:_-])(?:specials?|ova|ona|movie|film|extra(?:\s+episode)?|recap|حلقة\s*خاصة|اوفا|أوفا|فيلم)(?:$|[\s:_-])/i;
    const isShortStandaloneFormat =
      (['SPECIAL', 'OVA', 'MOVIE', 'MUSIC'].includes(mediaFormatUpper) && (expectedMediaEps === 0 || expectedMediaEps <= 4)) ||
      (expectedMediaEps > 0 && expectedMediaEps <= 2 && standaloneMarkerRe.test(`${titleHint || ''} ${media?.title?.english || ''} ${media?.title?.romaji || ''}`));
    const isScrapedFormatMismatch = (cand: { title?: string; slug?: string; episodes?: any[] } | null): boolean => {
      if (!cand || !Array.isArray(cand.episodes) || cand.episodes.length === 0) return false;
      const candCount = cand.episodes.length;
      const candLabel = `${cand.title || ''} ${cand.slug || ''}`;
      if (earlyIsMediaFuture && (earlySkipScrapeFarFuture || candCount > 3)) {
        return true;
      }
      if (hasSameStemAlternativeRel) {
        const candNorm = normStripLeadingThe(cand.title || '');
        const candStem = candNorm.replace(/^the\s+/, '').trim();
        const targetStartsThe = targetTitlesNormForAlt.some((tn) => /^the\s+/.test(tn) && tn.replace(/^the\s+/, '').trim() === candStem);
        if (targetStartsThe && !/^the\s+/.test(candNorm)) {
          return true;
        }
        if (expectedMediaEps > 0 && candCount > expectedMediaEps + 4) {
          return true;
        }
      }
      if (isShortStandaloneFormat && expectedMediaEps > 0 && expectedMediaEps <= 4) {
        if (candCount >= expectedMediaEps + 4 && !standaloneMarkerRe.test(candLabel)) {
          return true;
        }
      }
      if (!isShortStandaloneFormat && expectedMediaEps >= 10 && candCount <= 2) {
        if (/(?:^|[\s:_-])(?:movie|film|ova|special)(?:$|[\s:_-])/i.test(candLabel)) {
          return true;
        }
      }
      return false;
    };
    if (okanimeData && okanimeData.episodes.length > 0 && isScrapedFormatMismatch({ title: okanimeData.title, slug: okanimeData.slug, episodes: okanimeData.episodes })) {
      okanimeData = { ...okanimeData, episodes: [] };
    }

    const maxOkEpInitial = okEpsInitial.reduce((m, ep) => Math.max(m, parseInt(String(ep?.num || 0), 10) || 0), 0);
    const uniqueOkEpInitial = new Set(okEpsInitial.map((ep) => parseInt(String(ep?.num || 0), 10)).filter((n) => n > 0)).size;
    const isOngoingForBackfill =
      !earlyIsMediaFuture &&
      (media?.status === 'RELEASING' ||
        /مستمر|يعرض|airing|ongoing|releasing/i.test(String(okanimeData?.status || '')));
    const streamedCountForBackfill =
      isOngoingForBackfill && Array.isArray(media?.streamingEpisodes) ? media.streamingEpisodes.length : 0;
    const okHasPartialCoverage =
      !earlySkipScrapeFarFuture &&
      (okEpsInitial.length === 0 ||
        (expectedMediaEps > 0 && uniqueOkEpInitial < expectedMediaEps) ||
        (isOngoingForBackfill && (expectedMediaEps === 0 || uniqueOkEpInitial < streamedCountForBackfill)) ||
        (maxOkEpInitial > uniqueOkEpInitial));

    if (!isDirectDubbed && okHasPartialCoverage) {
      const candTitles: string[] = [];
      const pushCandTitle = (raw: unknown) => {
        const t = typeof raw === 'string' ? normalizeConfusableLatin(raw).trim() : '';
        if (!t) return;
        if (!candTitles.includes(t)) candTitles.push(t);
        // Never strip a Special/OVA/Movie down to the bare TV franchise title (e.g. "Violet Evergarden Special" -> "Violet Evergarden")
        if (!isShortStandaloneFormat) {
          const parts = t.split(/[:\-–]/).map((s) => s.trim()).filter((s) => s.length >= 3);
          for (const part of parts) {
            if (!candTitles.includes(part)) candTitles.push(part);
          }
        }
      };

      const directSlug =
        cleanIdPart === 'random'
          ? ''
          : slugHint || (!isPureNum && !cleanIdPart.startsWith('search-') ? cleanIdPart : '');
      pushCandTitle(titleHint);
      pushCandTitle(okanimeData?.title);
      pushCandTitle(media?.title?.romaji);
      pushCandTitle(media?.title?.english);
      for (const s of (Array.isArray(media?.synonyms) ? media.synonyms.slice(0, 3) : [])) {
        pushCandTitle(s);
      }
      if (!isPureNum && cleanIdPart !== 'random') {
        pushCandTitle(cleanIdPart.replace(/^search-/i, '').replace(/-/g, ' '));
      }

      if (candTitles.length > 0 || directSlug) {
        if (!okanimeData || okanimeData.episodes.length === 0) {
          let matchedOkSlug = directSlug;
          const edgeIsMovie = mediaFormatUpper === 'MOVIE';
          const edgeIsSpecialOrOva = mediaFormatUpper === 'SPECIAL' || mediaFormatUpper === 'OVA';
          if (!matchedOkSlug && !isSourceCircuitOpen('okanime')) {
            for (const qCand of candTitles.slice(0, 3)) {
              if (isSourceCircuitOpen('okanime')) break;
              const foundOk = await searchEdgeOkanimeSlug(qCand).catch(() => null);
              if (!foundOk) continue;
              if (!edgeIsMovie && /(?:^|-)movie(?:$|-)|(?:^|-)film(?:$|-)/i.test(foundOk)) continue;
              if (!edgeIsSpecialOrOva && expectedMediaEps >= 10 && /(?:^|-)(?:ova|special)(?:$|-)/i.test(foundOk)) continue;
              if (isShortStandaloneFormat && !standaloneMarkerRe.test(foundOk)) continue;
              matchedOkSlug = foundOk;
              break;
            }
          }

          if (matchedOkSlug && !isSourceCircuitOpen('okanime')) {
            const okPageHtml = await fetchSiteHtml(`${getOkanimeOrigin()}/anime/${matchedOkSlug}`, 4500).catch(() => '');
            if (okPageHtml) {
              const parsedOk = parseOkanimeAnimeHtml(okPageHtml, matchedOkSlug);
              if (!isScrapedFormatMismatch({ title: parsedOk.title, slug: matchedOkSlug, episodes: parsedOk.episodes })) {
                if (parsedOk.episodes.length > 0 || !okanimeData) {
                  okanimeData = parsedOk;
                }
              }
            }
          }
        }

        const okEpsAfterSlug = Array.isArray(okanimeData?.episodes) ? okanimeData.episodes : [];
        const maxOkEpAfter = okEpsAfterSlug.reduce((m, ep) => Math.max(m, parseInt(String(ep?.num || 0), 10) || 0), 0);
        const uniqueOkEpAfter = new Set(okEpsAfterSlug.map((ep) => parseInt(String(ep?.num || 0), 10)).filter((n) => n > 0)).size;
        const stillNeedsBackfill =
          okEpsAfterSlug.length === 0 ||
          (expectedMediaEps > 0 && uniqueOkEpAfter < expectedMediaEps) ||
          (isOngoingForBackfill && (expectedMediaEps === 0 || uniqueOkEpAfter < streamedCountForBackfill)) ||
          (maxOkEpAfter > uniqueOkEpAfter);

        if (stillNeedsBackfill && candTitles.length > 0) {
          const prefSeason = extractTargetSeasonNumberEdge(
            String(media?.title?.romaji || media?.title?.english || candTitles[0] || ''),
          );
          const [a4uRes, shahiidRes, nestRes] = await Promise.allSettled([
            fetchAnime4upDetailsEdge(candTitles, prefSeason, false),
            fetchShahiidAnimeDetailsEdge(candTitles, prefSeason),
            fetchAnimeNestDetailsEdge(candTitles, prefSeason),
          ]);
          const rawA4u = a4uRes.status === 'fulfilled' ? a4uRes.value : null;
          const rawShahiid = shahiidRes.status === 'fulfilled' ? shahiidRes.value : null;
          const rawNest = nestRes.status === 'fulfilled' ? nestRes.value : null;
          const a4uDetails =
            rawA4u && !isScrapedFormatMismatch({ title: rawA4u.title, episodes: rawA4u.episodes }) ? rawA4u : null;
          const shahiidDetails =
            rawShahiid && !isScrapedFormatMismatch({ title: rawShahiid.title, episodes: rawShahiid.episodes }) ? rawShahiid : null;
          const nestDetails =
            rawNest && !isScrapedFormatMismatch({ title: rawNest.title, episodes: rawNest.episodes }) ? rawNest : null;

          // Build a union map by episode number so missing episodes in OkAnime are filled from Anime4up/AnimeNest/Shahiid
          const unionByNum = new Map<number, any>();
          const ingestSourceEps = (eps: any[]) => {
            for (const ep of eps) {
              const n = parseInt(String(ep?.num || 0), 10);
              if (!Number.isFinite(n) || n <= 0) continue;
              const existing = unionByNum.get(n);
              if (!existing || (existing?.isSynthesized && !ep?.isSynthesized)) {
                unionByNum.set(n, ep);
              }
            }
          };
          // Order sources so the richest source provides base entries, then others fill every gap
          const rankedSources = [
            okEpsAfterSlug,
            nestDetails?.episodes || [],
            a4uDetails?.episodes || [],
            shahiidDetails?.episodes || [],
          ].sort((a, b) => b.length - a.length);
          for (const srcList of rankedSources) ingestSourceEps(srcList);

          const bestExtra =
            [nestDetails, a4uDetails, shahiidDetails]
              .filter((x): x is NonNullable<typeof x> => Boolean(x))
              .sort((a, b) => b.episodes.length - a.episodes.length)[0] || null;

          const unionHasNew = unionByNum.size > uniqueOkEpAfter;
          if (unionHasNew) {
            multiSourceEps = Array.from(unionByNum.entries())
              .sort((a, b) => a[0] - b[0])
              .map(([, ep]) => ep);
            if (bestExtra) {
              multiSourceMeta = {
                title: bestExtra.title,
                posterUrl: bestExtra.posterUrl,
                description: bestExtra.description,
                status: bestExtra.status,
              };
            }
          }

          const stillMissingAfterUnion =
            unionByNum.size === 0 ||
            (expectedMediaEps > 0 && unionByNum.size < expectedMediaEps) ||
            (isOngoingForBackfill && streamedCountForBackfill > unionByNum.size);
          if (stillMissingAfterUnion && !isShortStandaloneFormat) {
            const rawMySeed = await fetchMySeedDetailsEdge(candTitles, prefSeason).catch(() => null);
            const mySeedDetails =
              rawMySeed && !isScrapedFormatMismatch({ title: rawMySeed.title, episodes: rawMySeed.episodes }) ? rawMySeed : null;
            if (mySeedDetails && mySeedDetails.episodes.length > 0) {
              const beforeSize = unionByNum.size;
              ingestSourceEps(mySeedDetails.episodes);
              if (unionByNum.size > beforeSize) {
                multiSourceEps = Array.from(unionByNum.entries())
                  .sort((a, b) => a[0] - b[0])
                  .map(([, ep]) => ep);
                if (!multiSourceMeta) {
                  multiSourceMeta = {
                    title: mySeedDetails.title,
                    posterUrl: mySeedDetails.posterUrl,
                    description: mySeedDetails.description,
                    status: mySeedDetails.status,
                  };
                }
              }
            }
          }
        }
      }
    }
  } catch {}

  if (!media && !okanimeData && !directDubbedData && multiSourceEps.length === 0) {
    const emergencyQuery = titleHint || cleanIdPart.replace(/^search-/i, '').replace(/-/g, ' ').trim();
    if (emergencyQuery) {
      media = await fetchFallbackAnimeMetadataEdge(emergencyQuery).catch(() => null);
    }
  }

  if (!media && !okanimeData && !directDubbedData && multiSourceEps.length === 0) {
    return edgeJson({
      success: false,
      hybridFallback: true,
      message: 'تعذر جلب تفاصيل الأنمي حالياً.',
    }, 200, { 'X-Hybrid-Fallback': '1' });
  }

  // Base-franchise AniList/Jikan enrichment when exact Season N / title lookup came back null or missing sections
  let franchiseMedia: any = null;
  const mediaCharsCount =
    (media?.charactersPage1?.edges?.length || 0) +
    (media?.charactersPage2?.edges?.length || 0) +
    (media?.characters?.edges?.length || 0);
  const needsFranchiseEnrichment =
    !media ||
    mediaCharsCount === 0 ||
    !(media.relations?.edges?.length > 0) ||
    !(media.recommendations?.nodes?.length > 0);
  if (needsFranchiseEnrichment) {
    const rawForBase =
      titleHint ||
      okanimeData?.title ||
      media?.title?.english ||
      media?.title?.romaji ||
      cleanIdPart.replace(/^search-/i, '').replace(/-/g, ' ');
    const baseTitle = stripSeasonAndSubtitleForFranchiseEdge(cleanAnimeTitle(rawForBase) || rawForBase);
    if (baseTitle.length >= 3) {
      const foundBase = await searchEdgeAniListMediaByQuery(baseTitle, EDGE_MEDIA_DETAILS_FRAGMENT, 'ANIME').catch(() => null);
      if (foundBase) {
        franchiseMedia = foundBase;
      } else if (!media) {
        franchiseMedia = await fetchFallbackAnimeMetadataEdge(baseTitle).catch(() => null);
      }
    }
  }

  const requestedSeasonNum = extractTargetSeasonNumberEdge(
    `${titleHint || ''} ${okanimeData?.title || ''} ${cleanIdPart.replace(/-/g, ' ')}`,
  );
  const metaMedia = media || franchiseMedia;
  const resolvedMalId = media?.idMal
    ? String(media.idMal)
    : numId > 0
    ? String(numId)
    : franchiseMedia?.idMal
    ? String(franchiseMedia.idMal)
    : undefined;
  const resolvedCanonicalId = media?.idMal
    ? String(media.idMal)
    : media?.id
    ? `al-${media.id}`
    : numId > 0
    ? String(numId)
    : undefined;
  // Preserve explicit seasonal card title when media is only a base-franchise fallback (e.g. Season 2 vs Season 1)
  const isFranchiseOnlyMatch = !media && Boolean(franchiseMedia);
  const rawCardProvided = titleHint || okanimeData?.title || multiSourceMeta?.title || '';
  const cardProvidedTitle = !isGarbageAnimeBadgeTitle(rawCardProvided) ? cleanAnimeTitle(rawCardProvided) : '';
  const titleCandidates = [
    directDubbedData?.title,
    isFranchiseOnlyMatch && cardProvidedTitle ? cardProvidedTitle : '',
    media?.title?.romaji,
    media?.title?.english,
    okanimeData?.title,
    multiSourceMeta?.title,
    franchiseMedia?.title?.romaji,
    franchiseMedia?.title?.english,
    cleanIdPart.replace(/^search-/i, '').replace(/-/g, ' '),
  ].filter((cand): cand is string => Boolean(cand && !isGarbageAnimeBadgeTitle(String(cand))));
  const rawEdgeTitle = titleCandidates[0] || cleanIdPart;
  const cleanedTitle = cleanAnimeTitle(rawEdgeTitle);
  const title = !isGarbageAnimeBadgeTitle(cleanedTitle) ? cleanedTitle : rawEdgeTitle;
  const rawEdgeEnglish =
    (isFranchiseOnlyMatch && cardProvidedTitle ? cardProvidedTitle : '') ||
    media?.title?.english ||
    franchiseMedia?.title?.english ||
    media?.title?.romaji ||
    (!isGarbageAnimeBadgeTitle(okanimeData?.title) ? okanimeData?.title : '') ||
    title;
  const cleanedEnglish = cleanAnimeTitle(rawEdgeEnglish);
  const englishTitle = !isGarbageAnimeBadgeTitle(cleanedEnglish) ? cleanedEnglish : title;
  const posterUrl =
    directDubbedData?.posterUrl ||
    media?.coverImage?.extraLarge ||
    media?.coverImage?.large ||
    okanimeData?.posterUrl ||
    multiSourceMeta?.posterUrl ||
    franchiseMedia?.coverImage?.extraLarge ||
    franchiseMedia?.coverImage?.large ||
    '';
  const distinctMediaBanner =
    (media?.bannerImage && media.bannerImage !== posterUrl ? media.bannerImage : '') ||
    (Array.isArray(media?.streamingEpisodes) ? media.streamingEpisodes.find((ep: any) => ep?.thumbnail && ep.thumbnail !== posterUrl)?.thumbnail || '' : '') ||
    (franchiseMedia?.bannerImage && franchiseMedia.bannerImage !== posterUrl ? franchiseMedia.bannerImage : '') ||
    (Array.isArray(franchiseMedia?.streamingEpisodes)
      ? franchiseMedia.streamingEpisodes.find((ep: any) => ep?.thumbnail && ep.thumbnail !== posterUrl)?.thumbnail || ''
      : '');
  const bannerUrl = distinctMediaBanner;
  const curUtcYear = new Date().getUTCFullYear();
  const hasStartedByDate = Boolean(media?.startDate?.year) && !isFutureFuzzyDate(media?.startDate);
  const isMediaFuture =
    media?.status === 'NOT_YET_RELEASED' ||
    isFutureFuzzyDate(media?.startDate) ||
    (!hasStartedByDate &&
      media?.status !== 'RELEASING' &&
      media?.status !== 'FINISHED' &&
      Boolean(media?.seasonYear && Number(media.seasonYear) > curUtcYear));
  const daysUntilMediaStart = getDaysUntilFuzzyDate(media?.startDate);
  const isFarFutureMedia = isMediaFuture && (daysUntilMediaStart === null || daysUntilMediaStart > 14);
  const rawCandidateStatus = directDubbedData?.status
    ? normalizeArabicStatus(directDubbedData.status)
    : media?.status
    ? normalizeArabicStatus(media.status)
    : okanimeData?.status || multiSourceMeta?.status
    ? normalizeArabicStatus(okanimeData?.status || multiSourceMeta?.status)
    : isFranchiseOnlyMatch
    ? 'مستمر'
    : normalizeArabicStatus(franchiseMedia?.status);
  let statusAr: 'مكتمل' | 'مستمر' | 'قادم' = isMediaFuture ? 'قادم' : rawCandidateStatus;
  if (
    statusAr === 'مكتمل' &&
    (Number(media?.nextAiringEpisode?.episode || 0) > 0 || isFutureFuzzyDate(media?.endDate))
  ) {
    statusAr = 'مستمر';
  }

  const okScrapedEps = Array.isArray(okanimeData?.episodes) ? okanimeData.episodes : [];
  let realScrapedEps =
    directDubbedData && directDubbedData.episodes.length > 0
      ? directDubbedData.episodes
      : multiSourceEps.length > okScrapedEps.length
      ? multiSourceEps
      : okScrapedEps.length > 0
      ? okScrapedEps
      : multiSourceEps.length > 0
      ? multiSourceEps
      : [];

  // Never pollute a far-future unreleased anime with scraped episodes from another series (e.g. "The One Piece" 2027 vs "One Piece" 1999)
  if (isFarFutureMedia || (isMediaFuture && realScrapedEps.length > 3)) {
    realScrapedEps = [];
    statusAr = 'قادم';
  } else if (statusAr === 'قادم' && realScrapedEps.length > 0 && realScrapedEps.length <= 3) {
    // Allow genuine pre-air Ep 1–3 released shortly before official premiere
    statusAr = 'مستمر';
  }

  const preferredSlug =
    directDubbedData?.slug ||
    okanimeData?.slug ||
    (!isPureNum && !alPrefixedId && cleanIdPart !== 'random' && !cleanIdPart.startsWith('search-') ? cleanIdPart : String(resolvedCanonicalId || cleanIdPart));

  let finalEpisodes: any[] = [];
  if (statusAr === 'قادم') {
    finalEpisodes = [];
  } else if (realScrapedEps.length > 0) {
    if (isDirectDubbed) {
      finalEpisodes = realScrapedEps;
    } else {
    const maxRealNum = realScrapedEps.reduce(
      (m, ep) => Math.max(m, parseInt(ep?.num, 10) || 0),
      0,
    );
    const nextEpAired =
      statusAr === 'مستمر' && Number(media?.nextAiringEpisode?.episode || 0) > 1
        ? Number(media.nextAiringEpisode.episode) - 1
        : 0;
    const streamedAired =
      statusAr === 'مستمر' && Array.isArray(media?.streamingEpisodes)
        ? media.streamingEpisodes.length
        : 0;
    const finishedKnown =
      statusAr === 'مكتمل' ? Number(media?.episodes || 0) : 0;
    const targetCount = Math.min(Math.max(maxRealNum, nextEpAired, streamedAired, finishedKnown, realScrapedEps.length), 1500);
    if (realScrapedEps.length < targetCount || maxRealNum > realScrapedEps.length) {
      const byNum = new Map<number, any>();
      for (const ep of realScrapedEps) {
        const n = parseInt(ep.num, 10);
        if (n && !byNum.has(n)) byNum.set(n, ep);
      }
      for (let idx = 1; idx <= targetCount; idx++) {
        if (byNum.has(idx)) {
          finalEpisodes.push(byNum.get(idx));
        } else {
          finalEpisodes.push({
            id: `${preferredSlug}__ep__${idx}`,
            num: String(idx),
            title: `الحلقة ${idx}`,
            seasonNumber: requestedSeasonNum > 1 ? requestedSeasonNum : 1,
            isSynthesized: true,
            link: okanimeData?.slug
              ? `${getOkanimeOrigin()}/episode/${okanimeData.slug}-episode-${idx}`
              : `/anime/${preferredSlug}/episode/${idx}`,
          });
        }
      }
    } else {
      finalEpisodes = realScrapedEps;
    }
    }
  } else if (statusAr === 'مستمر') {
    // STRICT: Never use planned season total (12/24/25) for ongoing anime!
    const nextEp = Number(media?.nextAiringEpisode?.episode || 0);
    const airedCount = nextEp > 1
      ? nextEp - 1
      : Math.max(1, Array.isArray(media?.streamingEpisodes) ? media.streamingEpisodes.length : 1);
    const capped = Math.min(airedCount, 1500);
    finalEpisodes = Array.from({ length: capped }, (_, idx) => ({
      id: `${preferredSlug}__ep__${idx + 1}`,
      num: String(idx + 1),
      title: `الحلقة ${idx + 1}`,
      seasonNumber: requestedSeasonNum > 1 ? requestedSeasonNum : 1,
      link: `/anime/${preferredSlug}/episode/${idx + 1}`,
    }));
  } else {
    const confirmedFinishedEps = Number(media?.episodes || 0);
    const hasConfirmedFinished =
      isDirectDubbed ||
      media?.status === 'FINISHED' ||
      (!media && (okanimeData?.status === 'مكتمل' || multiSourceMeta?.status === 'مكتمل'));
    if (hasConfirmedFinished && confirmedFinishedEps > 0) {
      const finishedTotal = Math.min(confirmedFinishedEps, 1500);
      finalEpisodes = Array.from({ length: finishedTotal }, (_, idx) => ({
        id: `${preferredSlug}__ep__${idx + 1}`,
        num: String(idx + 1),
        title: `الحلقة ${idx + 1}`,
        seasonNumber: requestedSeasonNum > 1 ? requestedSeasonNum : 1,
        link: `/anime/${preferredSlug}/episode/${idx + 1}`,
      }));
    } else {
      finalEpisodes = [];
    }
  }

  const rawDesc =
    cleanEdgeDescription(
      directDubbedData?.description ||
        media?.description ||
        okanimeData?.description ||
        multiSourceMeta?.description ||
        franchiseMedia?.description,
    ) || 'قصة هذا الأنمي متوفرة ومحدثة.';
  const translatePromise = translateSynopsisEdge(rawDesc).catch(() => rawDesc);

  const collectMediaCharEdges = (mObj: any) => [
    ...(mObj?.charactersPage1?.edges || []),
    ...(mObj?.charactersPage2?.edges || []),
    ...(mObj?.charactersPage3?.edges || []),
    ...(mObj?.charactersPage4?.edges || []),
    ...(mObj?.characters?.edges || []),
  ];
  const mapEdgeCharEdges = (edges: any[]) => {
    const seen = new Set<string>();
    return edges
      .filter((c: any) => {
        const cid = String(c?.node?.id || c?.node?.name?.full || '').trim();
        if (!cid || seen.has(cid)) return false;
        seen.add(cid);
        return true;
      })
      .slice(0, 100)
      .map((c: any) => ({
        id: c.node?.id,
        name: c.node?.name?.full || 'شخصية',
        nativeName: c.node?.name?.native || '',
        role: c.role === 'MAIN' ? 'رئيسي (Main)' : 'مساند (Supporting)',
        imageUrl: c.node?.image?.large || posterUrl,
        favorites: Number(c.node?.favourites || 0),
        voiceActor: c.voiceActors?.[0]
          ? { id: c.voiceActors[0].id, name: c.voiceActors[0].name?.full || '', imageUrl: c.voiceActors[0].image?.large || '' }
          : null,
      }));
  };

  const primaryCharEdges = collectMediaCharEdges(media);
  const charSourceEdges = primaryCharEdges.length > 0 ? primaryCharEdges : collectMediaCharEdges(franchiseMedia);
  let characters = mapEdgeCharEdges(charSourceEdges);
  const extraCharMediaId = primaryCharEdges.length >= 25 && media?.id
    ? Number(media.id)
    : collectMediaCharEdges(franchiseMedia).length >= 25 && franchiseMedia?.id
    ? Number(franchiseMedia.id)
    : 0;
  const extraCharsPromise = extraCharMediaId > 0 ? fetchEdgeExtraCharacters(extraCharMediaId) : Promise.resolve([]);

  const recSourceNodes =
    media?.recommendations?.nodes?.length > 0
      ? media.recommendations.nodes
      : franchiseMedia?.recommendations?.nodes || [];
  let jikanRecommendations = recSourceNodes
    .map((n: any) => n?.mediaRecommendation)
    .filter(Boolean)
    .map((rec: any) => {
      const rTitle = rec.title?.english || rec.title?.romaji || 'Anime';
      return {
        id: rec.idMal ? String(rec.idMal) : `al-${rec.id}`,
        anilistId: rec.id || undefined,
        title: cleanAnimeTitle(rTitle) || rTitle,
        posterUrl: rec.coverImage?.extraLarge || rec.coverImage?.large || posterUrl,
      };
    });

  // Extract linked source Manga / Manhwa / Light Novel (Hop 1 -> Hop 2 -> Franchise -> Strict Title Match)
  const pickSourceMangaFromMedia = (mObj: any): any => {
    const edges = mObj?.relations?.edges || [];
    const filterManga = (list: any[]) =>
      list.filter((edge: any) => {
        const node = edge?.node;
        const rel = String(edge?.relationType || '').toUpperCase();
        return node && node.type === 'MANGA' && (rel === 'SOURCE' || rel === 'ADAPTATION');
      });
    let candidates = filterManga(edges);
    if (candidates.length === 0) {
      for (const edge of edges) {
        const rel = String(edge?.relationType || '').toUpperCase();
        if ((rel === 'PREQUEL' || rel === 'PARENT' || rel === 'FULL_STORY') && edge?.node?.relations?.edges) {
          const h2 = filterManga(edge.node.relations.edges);
          if (h2.length > 0) {
            candidates = h2;
            break;
          }
        }
      }
    }
    if (candidates.length === 0) return null;
    const preferred =
      candidates.find((e: any) => e.node.format === 'MANGA' || e.node.format === 'ONE_SHOT') || candidates[0];
    const mNode = preferred.node;
    const cOrigin = String(mNode.countryOfOrigin || 'JP').toUpperCase();
    return {
      id: mNode.id ? String(mNode.id) : mNode.idMal ? `mal-${mNode.idMal}` : '',
      anilistId: mNode.id ? Number(mNode.id) : undefined,
      malId: mNode.idMal ? String(mNode.idMal) : null,
      title: mNode.title?.english || mNode.title?.romaji || 'Manga',
      englishTitle: mNode.title?.english || mNode.title?.romaji || 'Manga',
      romajiTitle: mNode.title?.romaji || '',
      posterUrl: mNode.coverImage?.extraLarge || mNode.coverImage?.large || '',
      format: mNode.format || 'MANGA',
      countryOfOrigin: cOrigin,
      originLabel: cOrigin === 'KR' ? 'مانهوا' : cOrigin === 'CN' ? 'مانها' : mNode.format === 'NOVEL' ? 'رواية خفيفة' : 'مانجا',
      chapters: mNode.chapters || null,
      year: mNode.seasonYear || null,
    };
  };

  let sourceManga: any = pickSourceMangaFromMedia(media) || pickSourceMangaFromMedia(franchiseMedia);

  const malOfficialPromise =
    metaCreds?.malClientId && resolvedMalId && /^\d+$/.test(String(resolvedMalId))
      ? fetchMalAnimeDetailsEdge(resolvedMalId, metaCreds).catch(() => null)
      : metaCreds?.malClientId && !media && title && title !== 'Anime'
      ? searchMalAnimeEdge(title, metaCreds, 1)
          .then((list) => (list[0]?.id ? fetchMalAnimeDetailsEdge(list[0].id, metaCreds) : null))
          .catch(() => null)
      : Promise.resolve(null);

  const isMovieFormat = String(metaMedia?.format || '').toUpperCase() === 'MOVIE';
  const tmdbYearHint = Number(metaMedia?.seasonYear || directDubbedData?.year || 0) || undefined;
  const tmdbTitleHint = englishTitle || title || metaMedia?.title?.romaji || '';
  const needsArabicDesc = !/[\u0600-\u06FF]{15,}/.test(rawDesc);
  const needsBackdrop = !distinctMediaBanner;
  const tmdbPromise =
    metaCreds?.tmdbReadToken && (needsArabicDesc || needsBackdrop) && tmdbTitleHint.length >= 2
      ? fetchTmdbArabicMetaEdge(tmdbTitleHint, tmdbYearHint, isMovieFormat, metaCreds).catch(() => null)
      : Promise.resolve(null);

  const relatedPromise = expandEdgeRelatedAnime(media || franchiseMedia, posterUrl, resolvedMalId).catch(() => []);

  const jikanCharsPromise =
    characters.length === 0 && resolvedMalId && /^\d+$/.test(String(resolvedMalId)) && Date.now() >= jikanBlockedUntil
      ? fetchEdgeTimeout(
          `https://api.jikan.moe/v4/anime/${resolvedMalId}/characters`,
          { headers: { 'User-Agent': EDGE_API_UA, Accept: 'application/json' } },
          2600,
        )
          .then(async (r) => {
            if (r.status === 403 || r.status === 429 || r.status >= 500) {
              jikanBlockedUntil = Date.now() + EDGE_PROVIDER_COOLDOWN_MS;
              return null;
            }
            if (!r.ok) return null;
            const cj: any = await r.json();
            return (Array.isArray(cj?.data) ? cj.data.slice(0, 100) : []).map((c: any) => {
              const va = c.voice_actors?.find((v: any) => v.language === 'Japanese');
              return {
                id: c.character?.mal_id,
                name: c.character?.name || 'شخصية',
                role: c.role === 'Main' ? 'رئيسي (Main)' : 'مساند (Supporting)',
                imageUrl: c.character?.images?.jpg?.image_url || posterUrl,
                favorites: Number(c.favorites || 0),
                voiceActor: va ? { id: va.person?.mal_id, name: va.person?.name || '', imageUrl: va.person?.images?.jpg?.image_url || '' } : null,
              };
            });
          })
          .catch(() => {
            jikanBlockedUntil = Date.now() + EDGE_PROVIDER_COOLDOWN_MS;
            return null;
          })
      : Promise.resolve(null);

  const jikanRecsPromise =
    jikanRecommendations.length === 0 && resolvedMalId && /^\d+$/.test(String(resolvedMalId)) && Date.now() >= jikanBlockedUntil
      ? fetchEdgeTimeout(
          `https://api.jikan.moe/v4/anime/${resolvedMalId}/recommendations`,
          { headers: { 'User-Agent': EDGE_API_UA, Accept: 'application/json' } },
          2600,
        )
          .then(async (r) => {
            if (r.status === 403 || r.status === 429 || r.status >= 500) {
              jikanBlockedUntil = Date.now() + EDGE_PROVIDER_COOLDOWN_MS;
              return null;
            }
            if (!r.ok) return null;
            const jRecJson: any = await r.json();
            return (Array.isArray(jRecJson?.data) ? jRecJson.data : [])
              .slice(0, 12)
              .map((rec: any) => ({
                id: String(rec.entry?.mal_id || ''),
                title: cleanAnimeTitle(rec.entry?.title || 'Anime') || rec.entry?.title || 'Anime',
                posterUrl: rec.entry?.images?.jpg?.large_image_url || rec.entry?.images?.jpg?.image_url || posterUrl,
              }))
              .filter((rec: any) => rec.id);
          })
          .catch(() => {
            jikanBlockedUntil = Date.now() + EDGE_PROVIDER_COOLDOWN_MS;
            return null;
          })
      : Promise.resolve(null);

  const jikanPicsPromise =
    resolvedMalId && /^\d+$/.test(String(resolvedMalId)) && Date.now() >= jikanBlockedUntil
      ? fetchEdgeTimeout(
          `https://api.jikan.moe/v4/anime/${resolvedMalId}/pictures`,
          { headers: { 'User-Agent': EDGE_API_UA, Accept: 'application/json' } },
          2400,
        )
          .then(async (r) => {
            if (r.status === 403 || r.status === 429 || r.status >= 500) {
              jikanBlockedUntil = Date.now() + EDGE_PROVIDER_COOLDOWN_MS;
              return [] as string[];
            }
            if (!r.ok) return [] as string[];
            const jp: any = await r.json();
            return (Array.isArray(jp?.data) ? jp.data : [])
              .map((p: any) => p?.webp?.large_image_url || p?.jpg?.large_image_url || p?.jpg?.image_url || p?.large_image_url)
              .filter(Boolean) as string[];
          })
          .catch(() => {
            jikanBlockedUntil = Date.now() + EDGE_PROVIDER_COOLDOWN_MS;
            return [] as string[];
          })
      : Promise.resolve([] as string[]);

  const sourceMangaPromise = (() => {
    if (sourceManga) return Promise.resolve(sourceManga);
    const mBaseQuery = stripSeasonAndSubtitleForFranchiseEdge(
      metaMedia?.title?.english || metaMedia?.title?.romaji || title || '',
    );
    if (mBaseQuery.length < 3) return Promise.resolve(null);
    return queryAniListEdge(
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
      { s: mBaseQuery },
    )
      .then((mSearchData) => {
        const normExact = (x: string) =>
          normalizeConfusableLatin(x || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        const tNorms = [
          normExact(mBaseQuery),
          normExact(stripSeasonAndSubtitleForFranchiseEdge(metaMedia?.title?.romaji || '')),
        ].filter((x) => x.length >= 3);
        const matchedManga = (mSearchData?.Page?.media || []).find((cand: any) => {
          if (!cand?.id) return false;
          const linksToAnime = (cand.relations?.edges || []).some(
            (re: any) =>
              re?.node?.type === 'ANIME' &&
              ((metaMedia?.id && Number(re.node.id) === Number(metaMedia.id)) ||
                (metaMedia?.idMal && Number(re.node.idMal) === Number(metaMedia.idMal))),
          );
          if (linksToAnime) return true;
          const cNorms = [normExact(cand.title?.english), normExact(cand.title?.romaji)].filter(Boolean);
          return tNorms.some((tn) => cNorms.some((cn) => cn === tn));
        });
        if (!matchedManga) return null;
        const cOrigin = String(matchedManga.countryOfOrigin || 'JP').toUpperCase();
        return {
          id: String(matchedManga.id),
          anilistId: Number(matchedManga.id),
          malId: matchedManga.idMal ? String(matchedManga.idMal) : null,
          title: matchedManga.title?.english || matchedManga.title?.romaji || 'Manga',
          englishTitle: matchedManga.title?.english || matchedManga.title?.romaji || 'Manga',
          romajiTitle: matchedManga.title?.romaji || '',
          posterUrl: matchedManga.coverImage?.extraLarge || matchedManga.coverImage?.large || '',
          format: matchedManga.format || 'MANGA',
          countryOfOrigin: cOrigin,
          originLabel: cOrigin === 'KR' ? 'مانهوا' : cOrigin === 'CN' ? 'مانها' : matchedManga.format === 'NOVEL' ? 'رواية خفيفة' : 'مانجا',
          chapters: matchedManga.chapters || null,
          year: matchedManga.startDate?.year || null,
        };
      })
      .catch(() => null);
  })();

  const [expandedRelated, extraCharEdges, jChars, jRecs, jPics, resolvedSourceManga, malDetails, tmdbMeta] = await Promise.all([
    relatedPromise,
    extraCharsPromise,
    jikanCharsPromise,
    jikanRecsPromise,
    jikanPicsPromise,
    sourceMangaPromise,
    malOfficialPromise,
    tmdbPromise,
  ]);

  if (Array.isArray(extraCharEdges) && extraCharEdges.length > 0 && charSourceEdges.length > 0) {
    characters = mapEdgeCharEdges([...charSourceEdges, ...extraCharEdges]);
  }

  let related = expandedRelated;
  if (malDetails?.related_anime?.length && related.length <= 2) {
    const malRel = await expandMalRelatedEdge(malDetails, metaCreds).catch(() => []);
    if (malRel.length > related.length) {
      related = malRel;
    }
  }
  if (jikanRecommendations.length === 0 && Array.isArray(malDetails?.recommendations) && malDetails.recommendations.length > 0) {
    jikanRecommendations = malDetails.recommendations
      .map((entry) => entry?.node)
      .filter((n): n is NonNullable<typeof n> => Boolean(n?.id && n?.title))
      .slice(0, 12)
      .map((node) => ({
        id: String(node.id),
        title: cleanAnimeTitle(node.alternative_titles?.en || node.title) || node.title,
        posterUrl: node.main_picture?.large || node.main_picture?.medium || posterUrl,
      }));
  }
  // Reconcile status with authoritative official MAL details (dates & broadcast status)
  if (!isDirectDubbed && malDetails) {
    const malFutureStart = isFutureFuzzyDate(malDetails.start_date);
    const malDaysUntilStart = getDaysUntilFuzzyDate(malDetails.start_date);
    const malFarFuture = malFutureStart && (malDaysUntilStart === null || malDaysUntilStart > 14);
    const malFutureEnd = isFutureFuzzyDate(malDetails.end_date);
    if (
      (malDetails.status === 'not_yet_aired' || malFutureStart) &&
      (realScrapedEps.length === 0 || malFarFuture || realScrapedEps.length > 3)
    ) {
      statusAr = 'قادم';
      finalEpisodes = [];
    } else if (
      (malDetails.status === 'not_yet_aired' || malFutureStart) &&
      realScrapedEps.length > 0 &&
      realScrapedEps.length <= 3 &&
      !malFarFuture &&
      statusAr === 'قادم'
    ) {
      statusAr = 'مستمر';
    } else if (statusAr === 'مكتمل' && (malDetails.status === 'currently_airing' || malFutureEnd)) {
      statusAr = 'مستمر';
      const nextEpNum = Number(media?.nextAiringEpisode?.episode || 0);
      if (realScrapedEps.length === 0) {
        finalEpisodes = nextEpNum > 1
          ? finalEpisodes.filter((ep) => (parseInt(String(ep?.num || 0), 10) || 0) < nextEpNum)
          : [];
      }
    }
  }
  // Reconcile completed anime episode list with official MAL episode count when AniList omitted or throttled it
  if (
    !isDirectDubbed &&
    statusAr === 'مكتمل' &&
    !isFutureFuzzyDate(malDetails?.start_date) &&
    !isFutureFuzzyDate(malDetails?.end_date) &&
    Number(malDetails?.num_episodes || 0) > 0
  ) {
    const malTarget = Math.min(Number(malDetails!.num_episodes), 1500);
    const byEpNum = new Map<number, any>();
    for (const ep of finalEpisodes) {
      const n = parseInt(String(ep?.num || 0), 10);
      if (Number.isFinite(n) && n > 0 && !byEpNum.has(n)) byEpNum.set(n, ep);
    }
    const maxCurrent = byEpNum.size > 0 ? Math.max(...Array.from(byEpNum.keys())) : 0;
    const goal = Math.max(malTarget, maxCurrent);
    if (byEpNum.size < goal) {
      const reconciled: any[] = [];
      for (let idx = 1; idx <= goal; idx++) {
        if (byEpNum.has(idx)) {
          reconciled.push(byEpNum.get(idx));
        } else {
          reconciled.push({
            id: `${preferredSlug}__ep__${idx}`,
            num: String(idx),
            title: `الحلقة ${idx}`,
            seasonNumber: requestedSeasonNum > 1 ? requestedSeasonNum : 1,
            isSynthesized: true,
            link: okanimeData?.slug
              ? `${getOkanimeOrigin()}/episode/${okanimeData.slug}-episode-${idx}`
              : `/anime/${preferredSlug}/episode/${idx}`,
          });
        }
      }
      finalEpisodes = reconciled;
    }
  }
  if (isFranchiseOnlyMatch && franchiseMedia) {
    const fId: string | number = franchiseMedia.idMal ? Number(franchiseMedia.idMal) : franchiseMedia.id ? `al-${franchiseMedia.id}` : '';
    const fAniId = Number(franchiseMedia.id || 0);
    const alreadyInRel = related.some(
      (r: any) =>
        (fId && String(r?.mal_id || '') === String(fId)) ||
        (fAniId > 0 && Number(r?.anilistId || 0) === fAniId),
    );
    if (fId && !alreadyInRel) {
      related = [
        {
          relation: requestedSeasonNum > 1 ? 'Prequel' : 'Parent story',
          name: franchiseMedia.title?.romaji || franchiseMedia.title?.english || 'Season 1',
          romajiTitle: franchiseMedia.title?.romaji || '',
          englishTitle: franchiseMedia.title?.english || '',
          mal_id: fId,
          anilistId: fAniId || undefined,
          type: franchiseMedia.format || 'TV',
          format: franchiseMedia.format || 'TV',
          episodes: franchiseMedia.episodes || null,
          year: franchiseMedia.seasonYear || '',
          posterUrl: franchiseMedia.coverImage?.extraLarge || franchiseMedia.coverImage?.large || posterUrl,
        },
        ...related,
      ];
    }
  }
  if (Array.isArray(jChars) && jChars.length > 0 && jChars.length > characters.length) characters = jChars;
  if (Array.isArray(jRecs) && jRecs.length > 0) jikanRecommendations = jRecs;
  if (!sourceManga && resolvedSourceManga) sourceManga = resolvedSourceManga;

  if (jikanRecommendations.length === 0) {
    try {
      const simGenres =
        Array.isArray(metaMedia?.genres) && metaMedia.genres.length > 0
          ? metaMedia.genres.slice(0, 2)
          : ['Action', 'Fantasy'];
      const relSeen = new Set<string>(related.map((x: any) => String(x?.mal_id || x?.anilistId || '')).filter(Boolean));
      const simData = await queryAniListEdge(
        `query ($genres: [String], $excludeId: Int) {
          Page(page: 1, perPage: 12) {
            media(type: ANIME, genre_in: $genres, id_not: $excludeId, isAdult: false, sort: [SCORE_DESC, POPULARITY_DESC]) {
              id idMal title { english romaji } coverImage { large extraLarge }
            }
          }
        }`,
        { genres: simGenres, excludeId: Number(metaMedia?.id || 0) || 0 },
      ).catch(() => null);
      jikanRecommendations = (simData?.Page?.media || [])
        .filter((m: any) => m && !relSeen.has(String(m.id || '')) && !relSeen.has(String(m.idMal || '')))
        .slice(0, 12)
        .map((m: any) => {
          const romajiT = String(m.title?.romaji || '').trim();
          const englishT = String(m.title?.english || '').trim();
          const sTitle = romajiT || englishT || 'Anime';
          return {
            id: m.idMal ? String(m.idMal) : `al-${m.id}`,
            anilistId: m.id || undefined,
            title: cleanAnimeTitle(sTitle) || sTitle,
            romajiTitle: romajiT || undefined,
            englishTitle: englishT || undefined,
            posterUrl: m.coverImage?.extraLarge || m.coverImage?.large || posterUrl,
          };
        });
    } catch {}
  }

  // Filter out self, related seasons/movies, and same-franchise entries from recommendations
  if (jikanRecommendations.length > 0) {
    const normTitleRec = (t?: string | null) =>
      String(t || '').trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\s+/g, ' ').trim();
    const extractRootRec = (t?: string | null) => {
      const s = String(t || '').trim().split(/\s*[:：\-–—]\s*/)[0] || '';
      const cleaned = s
        .replace(/\b(?:the\s+)?(?:movie|film|ova|ona|specials?|recap|summary|gaiden|side\s*story|extra|cm|pv|pilot|short)\b/gi, ' ')
        .replace(/\b(?:season|cour|part|stage|chapter)\s*\d+\b/gi, ' ')
        .replace(/\b\d+(?:st|nd|rd|th)\s*(?:season|cour|part)\b/gi, ' ')
        .replace(/\b(?:final|second|third|fourth|fifth|new)\s+season\b/gi, ' ')
        .replace(/\b(?:II|III|IV|V|VI)\b/g, ' ');
      const n = normTitleRec(cleaned);
      return n && (n.split(' ').length >= 2 || n.length >= 10) ? n : '';
    };
    const blockedRecIds = new Set<string>();
    const blockedRecTitles = new Set<string>();
    const rootSet = new Set<string>();
    const addSeed = (t?: string | null) => {
      const n = normTitleRec(t);
      if (n) blockedRecTitles.add(n);
      const r = extractRootRec(t);
      if (r) rootSet.add(r);
    };
    if (resolvedMalId) blockedRecIds.add(String(resolvedMalId));
    if (metaMedia?.id) { blockedRecIds.add(String(metaMedia.id)); blockedRecIds.add(`al-${metaMedia.id}`); }
    if (metaMedia?.idMal) blockedRecIds.add(String(metaMedia.idMal));
    addSeed(title);
    addSeed(englishTitle);
    addSeed(metaMedia?.title?.english);
    addSeed(metaMedia?.title?.romaji);
    for (const rel of related) {
      if (rel?.mal_id) blockedRecIds.add(String(rel.mal_id));
      if (rel?.anilistId) { blockedRecIds.add(String(rel.anilistId)); blockedRecIds.add(`al-${rel.anilistId}`); }
      const n1 = normTitleRec(rel?.name);
      const n2 = normTitleRec(rel?.englishTitle);
      const n3 = normTitleRec(rel?.romajiTitle);
      if (n1) blockedRecTitles.add(n1);
      if (n2) blockedRecTitles.add(n2);
      if (n3) blockedRecTitles.add(n3);
    }
    const roots = Array.from(rootSet);
    jikanRecommendations = jikanRecommendations.filter((rec: any) => {
      const rid = String(rec?.id || '').trim();
      const ral = rec?.anilistId ? String(rec.anilistId).trim() : '';
      if (rid && (blockedRecIds.has(rid) || blockedRecIds.has(rid.replace(/^al-/, '')))) return false;
      if (ral && (blockedRecIds.has(ral) || blockedRecIds.has(`al-${ral}`))) return false;
      const rn = normTitleRec(rec?.title);
      if (rn && blockedRecTitles.has(rn)) return false;
      if (rn && roots.some((root) => rn === root || rn.startsWith(`${root} `))) return false;
      return true;
    });
  }

  const malFallbackMedia = !metaMedia && malDetails ? mapMalDetailsToEdgeMedia(malDetails) : null;
  const effectiveMeta = metaMedia || malFallbackMedia;
  const finalPosterUrl =
    posterUrl ||
    malDetails?.main_picture?.large ||
    malDetails?.main_picture?.medium ||
    tmdbMeta?.posterUrl ||
    '';
  const finalBannerUrl =
    distinctMediaBanner ||
    tmdbMeta?.backdropUrl ||
    bannerUrl ||
    finalPosterUrl;
  const description = tmdbMeta?.arabicOverview
    ? tmdbMeta.arabicOverview
    : await Promise.race([translatePromise, Promise.resolve(rawDesc)]);

  const pictures = Array.from(
    new Set(
      [
        finalBannerUrl,
        tmdbMeta?.backdropUrl,
        media?.bannerImage,
        franchiseMedia?.bannerImage,
        ...(media?.streamingEpisodes || []).slice(0, 24).map((ep: any) => ep?.thumbnail),
        ...(franchiseMedia?.streamingEpisodes || []).slice(0, 12).map((ep: any) => ep?.thumbnail),
        ...(Array.isArray(jPics) ? jPics : []),
        finalPosterUrl,
      ].filter(Boolean),
    ),
  );

  const genresRaw: string[] = Array.isArray(effectiveMeta?.genres) && effectiveMeta.genres.length > 0
    ? effectiveMeta.genres
    : directDubbedData?.genres?.length
    ? directDubbedData.genres
    : ['Action', 'Fantasy'];
  const genres = genresRaw.map((g) => (/[\u0600-\u06FF]/.test(g) ? g : translateGenreToArabic(g)));

  const malSeasonUpper = malDetails?.start_season?.season ? malDetails.start_season.season.toUpperCase() : undefined;
  const malYear = malDetails?.start_season?.year || (malDetails?.start_date ? Number(String(malDetails.start_date).slice(0, 4)) : undefined);
  const malDurationMin = malDetails?.average_episode_duration
    ? Math.max(1, Math.round(malDetails.average_episode_duration / 60))
    : undefined;
  const malStudio = malDetails?.studios?.[0]?.name || undefined;
  const hasRealAniListMedia = Boolean(media?.id);
  const finalSeasonYear =
    (!hasRealAniListMedia && malDetails?.start_season?.year) ||
    effectiveMeta?.seasonYear ||
    malYear ||
    directDubbedData?.year ||
    undefined;
  const finalSeasonName = (!hasRealAniListMedia && malSeasonUpper) || effectiveMeta?.season || malSeasonUpper || 'WINTER';
  const officialTotalEps =
    Number(media?.episodes || 0) ||
    Number(malDetails?.num_episodes || 0) ||
    Number(effectiveMeta?.episodes || 0) ||
    0;
  const finalRating =
    effectiveMeta?.averageScore
      ? Number((effectiveMeta.averageScore / 10).toFixed(1))
      : malDetails?.mean
      ? Number(malDetails.mean.toFixed(1))
      : isMediaFuture || statusAr === 'قادم'
      ? null
      : 8.4;

  const payloadId = isDirectDubbed ? cleanIdPart : String(resolvedCanonicalId || malDetails?.id || preferredSlug);
  const payload: any = {
    _id: payloadId,
    malId: resolvedMalId || (malDetails?.id ? String(malDetails.id) : undefined),
    anilistId: media?.id || franchiseMedia?.id || undefined,
    okanimeSlug: isDirectDubbed ? undefined : (okanimeData?.slug || slugHint || (!isPureNum && !alPrefixedId && cleanIdPart !== 'random' ? preferredSlug : undefined)),
    title,
    englishTitle,
    romajiTitle: media?.title?.romaji || franchiseMedia?.title?.romaji || malDetails?.title || undefined,
    posterUrl: finalPosterUrl,
    bannerUrl: finalBannerUrl,
    description,
    episodes: statusAr === 'قادم' ? [] : finalEpisodes,
    seasonsList: statusAr !== 'قادم' && finalEpisodes.length > 0
      ? [
          {
            seasonNumber: requestedSeasonNum > 1 ? requestedSeasonNum : 1,
            title: isDirectDubbed ? 'مدبلج للعربية' : `الموسم ${requestedSeasonNum > 1 ? requestedSeasonNum : 1}`,
            malId: resolvedMalId || (malDetails?.id ? String(malDetails.id) : undefined),
            posterUrl: finalPosterUrl,
            episodesCount: finalEpisodes.length,
            episodes: finalEpisodes,
          },
        ]
      : [],
    activeSeason: requestedSeasonNum > 1 ? requestedSeasonNum : 1,
    genres,
    rating: finalRating,
    ...(malDetails?.rank ? { rank: malDetails.rank } : {}),
    ...(malDetails?.popularity ? { popularity: malDetails.popularity } : {}),
    ...(malDetails?.source ? { source: malDetails.source } : {}),
    status: statusAr,
    type: effectiveMeta?.format || 'TV',
    episodesCount: statusAr === 'قادم' ? 0 : finalEpisodes.length,
    airedEpisodes: statusAr === 'قادم' ? 0 : finalEpisodes.length,
    ...(officialTotalEps > 0 ? { totalEpisodes: officialTotalEps, officialEpisodes: officialTotalEps } : {}),
    ...(Number(media?.nextAiringEpisode?.episode || 0) > 0 ? { nextAiringEpisode: media.nextAiringEpisode } : {}),
    releaseYear: finalSeasonYear ? String(finalSeasonYear) : '',
    season: finalSeasonYear ? `${finalSeasonName} ${finalSeasonYear}` : finalSeasonName,
    studio: (effectiveMeta?.studios?.nodes?.[0]?.name && effectiveMeta.studios.nodes[0].name !== 'Studio'
      ? effectiveMeta.studios.nodes[0].name
      : malStudio) || 'Studio',
    duration: effectiveMeta?.duration
      ? `${effectiveMeta.duration} دقيقة`
      : malDurationMin
      ? `${malDurationMin} دقيقة`
      : '24 دقيقة',
    characters,
    related,
    relatedGraphVersion: 3,
    catalogSchemaVersion: 14,
    ...(isDirectDubbed ? { isDubbed: true } : {}),
    ...(sourceManga?.id ? { sourceManga } : {}),
    jikanRecommendations,
    pictures,
  };

  return edgeJson({
    success: true,
    resolvedId: payload._id,
    data: payload,
  });
}

// ============================================================================
// Episode Servers Extraction on Edge
// ============================================================================
function parseOkanimeEpisodeServersHtml(html: string): {
  watch: EdgeEpisodeServer[];
  download: EdgeEpisodeServer[];
} {
  const watch: EdgeEpisodeServer[] = [];
  const download: EdgeEpisodeServer[] = [];
  if (!html) return { watch, download };

  // Parse all [data-server] buttons / tags regardless of attribute order
  const serverTagRe = /<(?:button|a|li|div|span)\b([^>]*data-server=[^>]*)>([\s\S]*?)<\/(?:button|a|li|div|span)>/gi;
  let m: RegExpExecArray | null;
  while ((m = serverTagRe.exec(html)) !== null) {
    const attrs = m[1] || '';
    const inner = stripTags(m[2] || '');
    const rawServer = attrs.match(/data-server=["']([^"']+)["']/i)?.[1]?.trim() || '';
    const setSrvMatch = attrs.match(/setServer\(\s*['"]([^'"]+)['"]\s*\)/i);
    if (!setSrvMatch || !setSrvMatch[1]) continue;

    const embedUrl = decodeHtmlEntities(setSrvMatch[1]).trim();
    if (!embedUrl.startsWith('http')) continue;

    const serverName = normalizeOkanimeHostName(rawServer, embedUrl);
    const quality: EdgeEpisodeServer['quality'] = isMultiQualityWatchHost(serverName, embedUrl)
      ? 'multi'
      : mapOkanimeQuality(inner);

    const megaMatch = embedUrl.match(/https?:\/\/[^/]*(?:megamax|share4max)[^/]*\/(?:iframe|e)\/([A-Za-z0-9_-]+)/i);
    if (megaMatch) {
      const canonicalMega = embedUrl.replace(/\/e\/([A-Za-z0-9_-]+)/i, '/iframe/$1');
      const existingIdx = watch.findIndex((s) => s.url.includes(megaMatch[1]));
      if (existingIdx !== -1) {
        if (embedUrl.includes('/iframe/')) watch[existingIdx].url = canonicalMega;
        continue;
      }
      watch.push({ serverName, url: canonicalMega, type: 'iframe', quality: 'multi', category: 'watch' });
      continue;
    }

    if (!watch.some((s) => s.url === embedUrl)) {
      watch.push({ serverName, url: embedUrl, type: 'iframe', quality, category: 'watch' });
    }
  }

  // Sweep any remaining setServer('https://...') calls unconditionally
  const fallbackSetRe = /setServer\(\s*['"](https?:[^'"]+)['"]\s*\)/gi;
  let fm: RegExpExecArray | null;
  while ((fm = fallbackSetRe.exec(html)) !== null) {
    const embedUrl = decodeHtmlEntities(fm[1]).trim();
    if (!embedUrl.startsWith('http') || watch.some((s) => s.url === embedUrl)) continue;
    const serverName = normalizeOkanimeHostName('', embedUrl);
    watch.push({
      serverName,
      url: embedUrl,
      type: 'iframe',
      quality: isMultiQualityWatchHost(serverName, embedUrl) ? 'multi' : '720p',
      category: 'watch',
    });
  }

  // Parse download links (a.ep-link / a[data-umami-event-host])
  const dlRe = /<a\b([^>]*href=["'](https?:\/\/[^"']+)["'][^>]*)>([\s\S]*?)<\/a>/gi;
  let dm: RegExpExecArray | null;
  while ((dm = dlRe.exec(html)) !== null) {
    const attrs = dm[1] || '';
    const href = decodeHtmlEntities(dm[2] || '').trim();
    if (!href || href.includes('okanime.xyz')) continue;
    if (!/ep-link|data-umami-event-host/i.test(attrs)) continue;
    const hostAttr = attrs.match(/data-umami-event-host=["']([^"']+)["']/i)?.[1] || '';
    const inner = stripTags(dm[3] || '');
    const serverName = normalizeOkanimeHostName(hostAttr, href);
    const quality = mapOkanimeQuality(inner);
    if (!download.some((s) => s.url === href)) {
      download.push({ serverName, url: href, type: 'direct', quality, category: 'download' });
    }
  }

  return { watch, download };
}

export async function handleEdgeAnimeServers(body: any): Promise<Response> {
  const rawInput = String(body?.url || '').trim();
  const isBackupMode = body?.sourceMode === 'backup';
  const onlySource = typeof body?.onlySource === 'string' ? body.onlySource.trim().toLowerCase() : '';
  let animeId = body?.animeId ? String(body.animeId).trim() : '';
  const animeTitle = String(body?.animeTitle || '').trim();
  const englishTitle = String(body?.englishTitle || '').trim();
  const romajiTitle = String(body?.romajiTitle || '').trim();
  const okanimeSlugInput = String(body?.okanimeSlug || '').trim();
  const seasonNumber = Math.max(1, Number(body?.seasonNumber || 1) || 1);
  let epNum = body?.episodeNum ? String(body.episodeNum).trim() : '1';
  let directEpPath = '';

  const candidateTitles: string[] = [];
  const pushCandidateTitle = (raw: unknown) => {
    const cleanT = typeof raw === 'string' ? raw.trim() : '';
    if (!cleanT) return;
    if (!candidateTitles.includes(cleanT)) candidateTitles.push(cleanT);
    const colonParts = cleanT.split(/[:\-–]/).map((s) => s.trim()).filter((s) => s.length >= 3);
    for (const part of colonParts) {
      if (!candidateTitles.includes(part)) candidateTitles.push(part);
    }
  };
  for (const t of [romajiTitle, englishTitle, animeTitle]) {
    pushCandidateTitle(t);
  }

  const serversCacheKey = `edge_srv_v6:${onlySource || (isBackupMode ? 'backup' : 'auto')}:${rawInput}:${animeId}:${okanimeSlugInput}:${romajiTitle || englishTitle || animeTitle}:${seasonNumber}:${epNum}`;
  const cachedServersPayload = edgeRamGet<any>(serversCacheKey);
  if (cachedServersPayload && Array.isArray(cachedServersPayload.data) && cachedServersPayload.data.length > 0) {
    return edgeJson(cachedServersPayload);
  }

  const finalizeAndRespond = (rawList: EdgeEpisodeServer[]): Response => {
    const normalized = normalizeArabicServerList(
      rawList
        .filter((s) => s && s.url && !isDeadLegacyHostUrl(s.url))
        .map((s) => ({
          serverName: s.serverName,
          url: s.url,
          type: s.type === 'direct' ? 'direct' : 'iframe',
          quality: s.quality || '720p',
          category: s.category === 'download' ? 'download' : 'watch',
        })),
    );
    const watchServers = normalized.filter((s) => s.category === 'watch');
    const downloadServers = normalized.filter((s) => s.category === 'download');

    const { derived: derivedDownloads, proxyDownload } = deriveDownloadServersFromWatch(
      watchServers,
      downloadServers,
      epNum,
      animeTitle || candidateTitles[0] || 'Anime',
    );
    for (const d of derivedDownloads) {
      downloadServers.push({
        serverName: d.serverName,
        url: d.url,
        type: 'direct',
        quality: (d.quality || '720p') as EdgeEpisodeServer['quality'],
        category: 'download',
      });
    }
    const extraDownloads: EdgeEpisodeServer[] = proxyDownload
      ? [
          {
            serverName: proxyDownload.serverName,
            url: proxyDownload.url,
            type: 'direct',
            quality: '1080p',
            category: 'download',
          },
        ]
      : [];

    const finalServers: EdgeEpisodeServer[] = [
      ...watchServers,
      ...extraDownloads,
      ...downloadServers.filter((d) => !isAdShortenerUrl(d.url)),
    ].map((s) => ({
      serverName: s.serverName,
      url: s.url,
      type: s.type === 'direct' ? 'direct' : 'iframe',
      quality: s.quality || '720p',
      category: s.category === 'download' ? 'download' : 'watch',
    }));

    if (finalServers.length === 0) {
      return edgeJson(
        {
          success: false,
          hybridFallback: true,
          message: 'لا تتوفر خيارات مشاهدة لهذه الحلقة حالياً.',
          data: [],
        },
        200,
        { 'X-Hybrid-Fallback': '1' },
      );
    }
    const successBody = {
      success: true,
      ...(onlySource ? { onlySource } : {}),
      message: 'تم جلب سيرفرات المشاهدة بنجاح.',
      data: finalServers,
    };
    const coverage = assessServerCoverage(finalServers);
    if (!coverage.needsWatch) {
      edgeRamSet(serversCacheKey, successBody, coverage.needsDownload ? 60 * 1000 : 8 * 60 * 1000);
    }
    return edgeJson(successBody);
  };

  // Progressive single-source fast lane: return each source immediately as soon as it resolves
  if (onlySource && !['primary', 'all'].includes(onlySource)) {
    const mapSingle = (arr: any[]): EdgeEpisodeServer[] =>
      (Array.isArray(arr) ? arr : []).map((s) => ({
        serverName: s.serverName,
        url: s.url,
        type: (s.type === 'direct' || s.type === 'hls' ? 'direct' : 'iframe') as 'direct' | 'iframe',
        quality: s.quality,
        category: s.category,
      }));
    const singleAltEpNums: string[] = [];
    try {
      if (onlySource === 'anime4up' && isSourceEnabled('anime4up') && !isSourceCircuitOpen('anime4up') && candidateTitles.length > 0) {
        return finalizeAndRespond(mapSingle(await extractAnime4upEpisodeServersEdge(rawInput, candidateTitles, epNum, seasonNumber, undefined, singleAltEpNums).catch(() => [])));
      }
      if (onlySource === 'animenest' && isSourceEnabled('animenest') && !isSourceCircuitOpen('animenest') && candidateTitles.length > 0) {
        return finalizeAndRespond(mapSingle(await extractAnimeNestEpisodeServersEdge(rawInput, candidateTitles, epNum, seasonNumber, undefined, singleAltEpNums).catch(() => [])));
      }
      if (onlySource === 'ristoanime' && isSourceEnabled('ristoanime') && !isSourceCircuitOpen('ristoanime') && candidateTitles.length > 0) {
        return finalizeAndRespond(mapSingle(await extractRistoAnimeEpisodeServersEdge(rawInput, candidateTitles, epNum, seasonNumber, undefined, singleAltEpNums).catch(() => [])));
      }
      if (onlySource === 'egydead' && isSourceEnabled('egydead') && !isSourceCircuitOpen('egydead') && candidateTitles.length > 0) {
        return finalizeAndRespond(mapSingle(await extractEgyDeadSubbedEpisodeServersEdge(candidateTitles, epNum, seasonNumber, undefined, singleAltEpNums).catch(() => [])));
      }
      if (onlySource === 'shahiid' && isSourceEnabled('shahiid') && !isSourceCircuitOpen('shahiid') && candidateTitles.length > 0) {
        return finalizeAndRespond(mapSingle(await extractShahiidAnimeEpisodeServersEdge(rawInput, candidateTitles, epNum, seasonNumber, undefined, singleAltEpNums).catch(() => [])));
      }
      if (onlySource === 'animetna' && isSourceEnabled('animetna') && !isSourceCircuitOpen('animetna') && candidateTitles.length > 0) {
        return finalizeAndRespond(mapSingle(await extractAnimeTnaEpisodeServersEdge(rawInput, candidateTitles, epNum, seasonNumber, undefined, singleAltEpNums).catch(() => [])));
      }
      if (onlySource === 'global' && candidateTitles.length > 0) {
        return finalizeAndRespond(
          mapSingle(
            await extractGlobalAnimeEpisodeServers(candidateTitles, epNum, seasonNumber, undefined, {
              includeApkPreferred: false,
              alternateEpNums: singleAltEpNums,
              timeoutMs: 5200,
            }).catch(() => []),
          ),
        );
      }
    } catch {}
    return edgeJson({ success: false, onlySource, data: [] });
  }

  // Direct source episode prefix routing (Dubbed / Anime4up / Shahiid / MySeed)
  // Seed servers rather than returning early when only VnxPlayer (CSP-blocked iframe) or < 2 reliable embeddable hosts exist
  const directSeededServers: EdgeEpisodeServer[] = [];
  const countReliableEmbeddable = (list: EdgeEpisodeServer[]): number =>
    list.filter(
      (s) => s.category !== 'download' && isReliableModernWatchHost(s.serverName || '', s.url || ''),
    ).length;

  if (rawInput.startsWith('mp_ep__')) {
    const mpServers = await extractModablajPlusEpisodeServersEdge(rawInput).catch(() => []);
    return finalizeAndRespond(
      mpServers.map((s) => ({
        serverName: s.serverName,
        url: s.url,
        type: (s.type === 'direct' || s.type === 'hls' ? 'direct' : 'iframe') as 'direct' | 'iframe',
        quality: s.quality,
        category: s.category,
      })),
    );
  }
  if (rawInput.startsWith('sd_ep__')) {
    const sdServers = await extractStarDimaEpisodeServersEdge(rawInput).catch(() => []);
    return finalizeAndRespond(
      sdServers.map((s) => ({
        serverName: s.serverName,
        url: s.url,
        type: (s.type === 'direct' || s.type === 'hls' ? 'direct' : 'iframe') as 'direct' | 'iframe',
        quality: s.quality,
        category: s.category,
      })),
    );
  }
  if (rawInput.startsWith('spf_ep__')) {
    const spfServers = await extractSpacePowerFanEpisodeServersEdge(rawInput).catch(() => []);
    return finalizeAndRespond(
      spfServers.map((s) => ({
        serverName: s.serverName,
        url: s.url,
        type: (s.type === 'direct' || s.type === 'hls' ? 'direct' : 'iframe') as 'direct' | 'iframe',
        quality: s.quality,
        category: s.category,
      })),
    );
  }
  if (rawInput.startsWith('egy_ep__')) {
    const egyServers = await extractEgyDeadEpisodeServersEdge(rawInput).catch(() => []);
    return finalizeAndRespond(
      egyServers.map((s) => ({
        serverName: s.serverName,
        url: s.url,
        type: (s.type === 'direct' || s.type === 'hls' ? 'direct' : 'iframe') as 'direct' | 'iframe',
        quality: s.quality,
        category: s.category,
      })),
    );
  }
  const isDirectSeedBalanced = (list: EdgeEpisodeServer[]): boolean => {
    const cov = assessServerCoverage(list);
    return countReliableEmbeddable(list) >= 2 && !cov.needsDownload;
  };
  if (rawInput.startsWith('nest_ep__')) {
    const nestDirect = await extractAnimeNestEpisodeServersEdge(rawInput, candidateTitles, epNum, seasonNumber).catch(() => []);
    for (const s of nestDirect) {
      directSeededServers.push({
        serverName: s.serverName,
        url: s.url,
        type: (s.type === 'direct' || s.type === 'hls' ? 'direct' : 'iframe') as 'direct' | 'iframe',
        quality: s.quality,
        category: s.category,
      });
    }
    if (isDirectSeedBalanced(directSeededServers)) {
      return finalizeAndRespond(directSeededServers);
    }
  }
  if (rawInput.startsWith('a4u_ep__')) {
    const a4uDirect = await extractAnime4upEpisodeServersEdge(rawInput, candidateTitles, epNum, seasonNumber).catch(() => []);
    for (const s of a4uDirect) {
      directSeededServers.push({
        serverName: s.serverName,
        url: s.url,
        type: (s.type === 'direct' || s.type === 'hls' ? 'direct' : 'iframe') as 'direct' | 'iframe',
        quality: s.quality,
        category: s.category,
      });
    }
    if (isDirectSeedBalanced(directSeededServers)) {
      return finalizeAndRespond(directSeededServers);
    }
  }
  if (rawInput.startsWith('shahiid_ep__')) {
    const shahiidDirect = await extractShahiidAnimeEpisodeServersEdge(rawInput, candidateTitles, epNum, seasonNumber).catch(() => []);
    for (const s of shahiidDirect) {
      directSeededServers.push({
        serverName: s.serverName,
        url: s.url,
        type: (s.type === 'direct' || s.type === 'hls' ? 'direct' : 'iframe') as 'direct' | 'iframe',
        quality: s.quality,
        category: s.category,
      });
    }
    if (isDirectSeedBalanced(directSeededServers)) {
      return finalizeAndRespond(directSeededServers);
    }
  }
  if (rawInput.startsWith('myseed_ep__')) {
    const msDirect = await extractMySeedEpisodeServersEdge(rawInput, candidateTitles, epNum, seasonNumber).catch(() => []);
    for (const s of msDirect) {
      directSeededServers.push({
        serverName: s.serverName,
        url: s.url,
        type: (s.type === 'direct' || s.type === 'hls' ? 'direct' : 'iframe') as 'direct' | 'iframe',
        quality: s.quality,
        category: s.category,
      });
    }
    if (isDirectSeedBalanced(directSeededServers)) {
      return finalizeAndRespond(directSeededServers);
    }
  }
  if (rawInput.startsWith('tna_ep__')) {
    const tnaDirect = await extractAnimeTnaEpisodeServersEdge(rawInput, candidateTitles, epNum, seasonNumber).catch(() => []);
    for (const s of tnaDirect) {
      directSeededServers.push({
        serverName: s.serverName,
        url: s.url,
        type: (s.type === 'direct' || s.type === 'hls' ? 'direct' : 'iframe') as 'direct' | 'iframe',
        quality: s.quality,
        category: s.category,
      });
    }
    if (isDirectSeedBalanced(directSeededServers)) {
      return finalizeAndRespond(directSeededServers);
    }
  }
  if (rawInput.startsWith('rst_ep__')) {
    const rstDirect = await extractRistoAnimeEpisodeServersEdge(rawInput, candidateTitles, epNum, seasonNumber).catch(() => []);
    for (const s of rstDirect) {
      directSeededServers.push({
        serverName: s.serverName,
        url: s.url,
        type: (s.type === 'direct' || s.type === 'hls' ? 'direct' : 'iframe') as 'direct' | 'iframe',
        quality: s.quality,
        category: s.category,
      });
    }
    if (isDirectSeedBalanced(directSeededServers)) {
      return finalizeAndRespond(directSeededServers);
    }
  }

  if (rawInput.includes('/episode/')) {
    try {
      const u = rawInput.startsWith('http') ? new URL(rawInput) : new URL(rawInput, getOkanimeOrigin());
      directEpPath = u.pathname;
      const epMatch = directEpPath.match(/-episode-(\d+)/i);
      if (epMatch && !body?.episodeNum) epNum = epMatch[1];
    } catch {}
  }

  if (rawInput.includes('__ep__')) {
    const [slugPart, numPart] = rawInput.split('__ep__');
    if (numPart) epNum = numPart;
    if (slugPart && (!animeId || /^\d+$/.test(animeId))) animeId = slugPart;
  } else if (rawInput.includes('-episode-') && !rawInput.startsWith('http')) {
    const m = rawInput.match(/^(.+?)-episode-(\d+)$/);
    if (m) {
      if (!animeId || /^\d+$/.test(animeId)) animeId = m[1];
      if (!body?.episodeNum) epNum = m[2];
    }
  }

  let resolvedPrimarySlug = '';
  if (okanimeSlugInput && !/^\d+$/.test(okanimeSlugInput) && !okanimeSlugInput.startsWith('search-')) {
    resolvedPrimarySlug = okanimeSlugInput;
  } else if (rawInput.includes('__ep__')) {
    resolvedPrimarySlug = rawInput.split('__ep__')[0];
  } else if (rawInput.startsWith('http') || rawInput.includes('/episode/')) {
    resolvedPrimarySlug = extractSlugFromPath(rawInput);
  } else if (animeId && !/^\d+$/.test(animeId) && !animeId.startsWith('search-')) {
    resolvedPrimarySlug = animeId;
  }

  if (resolvedPrimarySlug) {
    pushCandidateTitle(resolvedPrimarySlug.replace(/-/g, ' '));
  }

  const paddedEp = epNum.padStart(2, '0');
  const tryFetchOkanimeEpFromSlug = async (slugVal: string, altEps: string[] = []): Promise<string> => {
    if (!slugVal || isSourceCircuitOpen('okanime')) return '';
    const okBase = getOkanimeOrigin();
    const targetNumbers = Array.from(new Set([epNum, ...altEps].filter(Boolean)));
    const epCandidates: string[] = [];
    for (const numTarget of targetNumbers) {
      const paddedTarget = numTarget.padStart(2, '0');
      epCandidates.push(`/episode/${slugVal}-episode-${numTarget}`);
      if (paddedTarget !== numTarget) {
        epCandidates.push(`/episode/${slugVal}-episode-${paddedTarget}`);
      }
    }
    for (const epPath of epCandidates.slice(0, 6)) {
      try {
        const html = await fetchSiteHtml(`${okBase}${epPath}`, 4000);
        if (html.includes('setServer(') || html.includes('data-server') || html.includes('ep-link')) {
          return html;
        }
      } catch {}
    }
    try {
      const animeHtml = await fetchSiteHtml(`${okBase}/anime/${slugVal}`, 4000);
      for (const numTarget of targetNumbers) {
        const epMatch = animeHtml.match(
          new RegExp(`href=["']([^"']*\\/episode\\/[^"']*-episode-0*${numTarget}(?:$|\\?|#|\\/))["']`, 'i'),
        );
        if (epMatch?.[1]) {
          const full = epMatch[1].startsWith('http') ? epMatch[1] : `${okBase}${epMatch[1]}`;
          const html = await fetchSiteHtml(full, 4000);
          if (html.includes('setServer(') || html.includes('data-server') || html.includes('ep-link')) {
            return html;
          }
        }
      }
    } catch {}
    return '';
  };

  const epPaths: string[] = [];
  if (directEpPath && directEpPath.includes('/episode/') && !/^\d+$/.test(extractSlugFromPath(directEpPath))) {
    epPaths.push(directEpPath);
  }
  const slugsToTry: string[] = [];
  if (resolvedPrimarySlug) slugsToTry.push(resolvedPrimarySlug);
  for (const t of candidateTitles) {
    const norm = t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    if (norm && !slugsToTry.includes(norm)) slugsToTry.push(norm);
  }
  for (const s of slugsToTry.slice(0, 4)) {
    const p = `/episode/${s}-episode-${epNum}`;
    if (!epPaths.includes(p)) epPaths.push(p);
  }

  if (isBackupMode) {
    const alEpMatch = animeId.match(/^al-(\d+)$/i);
    if (candidateTitles.length === 0 && (alEpMatch || /^\d+$/.test(animeId) || animeTitle || englishTitle)) {
      try {
        const aniData = alEpMatch
          ? await queryAniListEdge(
              `query ($id: Int) { Media(id: $id, type: ANIME) { title { romaji english } synonyms } }`,
              { id: Number(alEpMatch[1]) },
            ).catch(() => null)
          : /^\d+$/.test(animeId)
          ? await queryAniListEdge(
              `query ($idMal: Int) { Media(idMal: $idMal, type: ANIME) { title { romaji english } synonyms } }`,
              { idMal: Number(animeId) },
            ).catch(() => null)
          : null;
        const mTitle = aniData?.Media?.title;
        const syns: string[] = Array.isArray(aniData?.Media?.synonyms) ? aniData.Media.synonyms.slice(0, 3) : [];
        for (const extraTitle of [mTitle?.romaji, mTitle?.english, ...syns]) {
          pushCandidateTitle(extraTitle);
        }
      } catch {}
    }

    // Never guess random episode offsets (+12/+13/+24/+25/+26) — causes completely wrong episodes to be merged.
    const backupAltEpNums: string[] = [];

    const mergedBackup: EdgeEpisodeServer[] = [];
    const seenBackupUrls = new Set<string>();
    const appendBackupServers = (list: any[]) => {
      if (!Array.isArray(list)) return 0;
      let added = 0;
      for (const srv of list) {
        if (!srv?.url || seenBackupUrls.has(String(srv.url))) continue;
        seenBackupUrls.add(String(srv.url));
        mergedBackup.push({
          serverName: srv.serverName,
          url: srv.url,
          type: srv.type === 'direct' || srv.type === 'hls' ? 'direct' : 'iframe',
          quality: srv.quality,
          category: srv.category,
        });
        added++;
      }
      return added;
    };

    let sourcesChecked = 0;
    let sourcesWithResults = 0;
    let circuitSkipped = 0;
    let timedOutCount = 0;

    if (candidateTitles.length > 0) {
      const tasks: { name: string; run: () => Promise<any[]> }[] = [];
      const registerTask = (sourceId: string, fn: () => Promise<any[]>) => {
        if (!isSourceEnabled(sourceId)) return;
        if (isSourceCircuitOpen(sourceId)) {
          circuitSkipped++;
          return;
        }
        tasks.push({ name: sourceId, run: fn });
      };

      registerTask('animenest', () => extractAnimeNestEpisodeServersEdge(rawInput, candidateTitles, epNum, seasonNumber, undefined, backupAltEpNums));
      registerTask('ristoanime', () => extractRistoAnimeEpisodeServersEdge(rawInput, candidateTitles, epNum, seasonNumber, undefined, backupAltEpNums));
      registerTask('animetna', () => extractAnimeTnaEpisodeServersEdge(rawInput, candidateTitles, epNum, seasonNumber, undefined, backupAltEpNums));
      registerTask('shahiid', () => extractShahiidAnimeEpisodeServersEdge(rawInput, candidateTitles, epNum, seasonNumber, undefined, backupAltEpNums));
      registerTask('anime4up', () => extractAnime4upEpisodeServersEdge(rawInput, candidateTitles, epNum, seasonNumber, undefined, backupAltEpNums));
      registerTask('egydead', () => extractEgyDeadSubbedEpisodeServersEdge(candidateTitles, epNum, seasonNumber, undefined, backupAltEpNums));
      tasks.push({
        name: 'global',
        run: () =>
          extractGlobalAnimeEpisodeServers(candidateTitles, epNum, seasonNumber, undefined, {
            includeApkPreferred: false,
            alternateEpNums: backupAltEpNums,
            timeoutMs: 5200,
          }),
      });

      sourcesChecked = tasks.length;
      const doneFlags = new Array(tasks.length).fill(false);

      // Incrementally collect results from every source that finishes before the 8.5s deadline
      // instead of discarding all results when one slow source stalls.
      const runners = tasks.map((t, idx) =>
        Promise.resolve()
          .then(t.run)
          .then((res) => {
            doneFlags[idx] = true;
            if (appendBackupServers(res) > 0) sourcesWithResults++;
          })
          .catch(() => {
            doneFlags[idx] = true;
          }),
      );

      await Promise.race([
        Promise.allSettled(runners),
        new Promise<void>((resolve) => setTimeout(resolve, 8500)),
      ]);
      timedOutCount = doneFlags.filter((d) => !d).length;
    }

    const backupResp = finalizeAndRespond(mergedBackup);
    try {
      const parsedBody = await backupResp.clone().json();
      if (parsedBody && typeof parsedBody === 'object') {
        parsedBody.meta = {
          sourcesChecked,
          sourcesWithResults,
          circuitSkipped,
          timedOutCount,
        };
        return edgeJson(parsedBody, backupResp.status);
      }
    } catch {}
    return backupResp;
  }

  let epHtml = '';
  let seriesExistsMissingEp = false;
  const okProbePromise = (async () => {
    if (isSourceCircuitOpen('okanime')) return;
    const okBase = getOkanimeOrigin();
    if (epPaths.length > 0) {
      const probed = await Promise.allSettled(
        epPaths.map(async (epPath) => {
          const html = await fetchSiteHtml(`${okBase}${epPath}`, 3500);
          if (html.includes('setServer(') || html.includes('data-server') || html.includes('ep-link')) {
            return html;
          }
          throw new Error('no servers');
        }),
      );
      const hit = probed.find((r): r is PromiseFulfilledResult<string> => r.status === 'fulfilled' && Boolean(r.value));
      if (hit) epHtml = hit.value;
    }

    if (!epHtml && resolvedPrimarySlug) {
      try {
        const animeHtml = await fetchSiteHtml(`${okBase}/anime/${resolvedPrimarySlug}`, 3500);
        if (animeHtml.includes('animepage-main-col')) {
          const epMatch = animeHtml.match(
            new RegExp(`href=["']([^"']*\\/episode\\/[^"']*-episode-0*${epNum}(?:$|\\?|#|\\/))["']`, 'i'),
          );
          if (epMatch?.[1]) {
            const full = epMatch[1].startsWith('http') ? epMatch[1] : `${okBase}${epMatch[1]}`;
            const foundHtml = await fetchSiteHtml(full, 3500).catch(() => '');
            if (foundHtml.includes('setServer(') || foundHtml.includes('data-server') || foundHtml.includes('ep-link')) {
              epHtml = foundHtml;
            }
          } else {
            seriesExistsMissingEp = true;
          }
        }
      } catch {}
    }
  })();

  const isPrimaryOnly = onlySource === 'primary';
  const a4uParallelPromise =
    !isPrimaryOnly && isSourceEnabled('anime4up') && !isSourceCircuitOpen('anime4up') && candidateTitles.length > 0
      ? extractAnime4upEpisodeServersEdge(rawInput, candidateTitles, epNum, seasonNumber).catch(() => [])
      : Promise.resolve([]);

  const egydeadParallelPromise =
    !isPrimaryOnly && isSourceEnabled('egydead') && !isSourceCircuitOpen('egydead') && candidateTitles.length > 0
      ? extractEgyDeadSubbedEpisodeServersEdge(candidateTitles, epNum, seasonNumber).catch(() => [])
      : Promise.resolve([]);

  const shahiidParallelPromise =
    !isPrimaryOnly && isSourceEnabled('shahiid') && !isSourceCircuitOpen('shahiid') && candidateTitles.length > 0
      ? extractShahiidAnimeEpisodeServersEdge(rawInput, candidateTitles, epNum, seasonNumber).catch(() => [])
      : Promise.resolve([]);

  await okProbePromise;
  const parsedOk = parseOkanimeEpisodeServersHtml(epHtml);
  const combinedServers: EdgeEpisodeServer[] = [...directSeededServers, ...parsedOk.watch, ...parsedOk.download];

  if (isPrimaryOnly) {
    return finalizeAndRespond(combinedServers);
  }

  const okHasModern = combinedServers.some(
    (s) => s.category !== 'download' && isReliableModernWatchHost(s.serverName || '', s.url || ''),
  );

  const nestParallelPromise =
    isSourceEnabled('animenest') && !isSourceCircuitOpen('animenest') && candidateTitles.length > 0
      ? extractAnimeNestEpisodeServersEdge(rawInput, candidateTitles, epNum, seasonNumber).catch(() => [])
      : Promise.resolve([]);

  const ristoParallelPromise =
    isSourceEnabled('ristoanime') && !isSourceCircuitOpen('ristoanime') && candidateTitles.length > 0
      ? extractRistoAnimeEpisodeServersEdge(rawInput, candidateTitles, epNum, seasonNumber).catch(() => [])
      : Promise.resolve([]);

  const tnaParallelPromise =
    isSourceEnabled('animetna') && !isSourceCircuitOpen('animetna') && candidateTitles.length > 0
      ? extractAnimeTnaEpisodeServersEdge(rawInput, candidateTitles, epNum, seasonNumber).catch(() => [])
      : Promise.resolve([]);

  const [nestServers, ristoServers, a4uServers, egydeadServers] = await Promise.all([
    Promise.race([
      nestParallelPromise,
      new Promise<any[]>((resolve) => setTimeout(() => resolve([]), okHasModern ? 4800 : 6800)),
    ]),
    Promise.race([
      ristoParallelPromise,
      new Promise<any[]>((resolve) => setTimeout(() => resolve([]), okHasModern ? 4800 : 6800)),
    ]),
    Promise.race([
      a4uParallelPromise,
      new Promise<any[]>((resolve) => setTimeout(() => resolve([]), okHasModern ? 5200 : 7500)),
    ]),
    Promise.race([
      egydeadParallelPromise,
      new Promise<any[]>((resolve) => setTimeout(() => resolve([]), okHasModern ? 4000 : 5800)),
    ]),
  ]);
  for (const srv of [...nestServers, ...ristoServers, ...a4uServers, ...egydeadServers]) {
    combinedServers.push({
      serverName: srv.serverName,
      url: srv.url,
      type: srv.type === 'direct' ? 'direct' : 'iframe',
      quality: srv.quality,
      category: srv.category,
    });
  }

  const coverageAfterParallel = assessServerCoverage(combinedServers);
  const modernWatchCountAfterParallel = combinedServers.filter(
    (s) => s.category !== 'download' && isReliableModernWatchHost(s.serverName || '', s.url || ''),
  ).length;

  // Merge AnimeTna + Shahiid-Anime whenever we lack >=2 reliable watch hosts OR have no real download links
  if (modernWatchCountAfterParallel < 2 || coverageAfterParallel.needsDownload) {
    const [tnaServers, shahiidServers] = await Promise.all([
      Promise.race([
        tnaParallelPromise,
        new Promise<any[]>((resolve) => setTimeout(() => resolve([]), modernWatchCountAfterParallel === 0 ? 4500 : 2200)),
      ]),
      Promise.race([
        shahiidParallelPromise,
        new Promise<any[]>((resolve) => setTimeout(() => resolve([]), modernWatchCountAfterParallel === 0 ? 4500 : 2200)),
      ]),
    ]);
    for (const srv of [...tnaServers, ...shahiidServers]) {
      combinedServers.push({
        serverName: srv.serverName,
        url: srv.url,
        type: srv.type === 'direct' || srv.type === 'hls' ? 'direct' : 'iframe',
        quality: srv.quality,
        category: srv.category,
      });
    }
  }

  const coverageBeforeRetry = assessServerCoverage(combinedServers);
  const hasReliableAfterParallel = combinedServers.some(
    (s) => s.category !== 'download' && isReliableModernWatchHost(s.serverName || '', s.url || ''),
  );

  let resolvedAltEpTargets: string[] = [];
  const alLookupMatch = animeId.match(/^al-(\d+)$/i);
  if ((coverageBeforeRetry.needsWatch || coverageBeforeRetry.needsDownload || !hasReliableAfterParallel) && (alLookupMatch || /^\d+$/.test(animeId) || candidateTitles.length > 0)) {
    try {
      const prevCount = candidateTitles.length;
      const aniData = alLookupMatch
        ? await queryAniListEdge(
            `query ($id: Int) { Media(id: $id, type: ANIME) { title { romaji english } synonyms relations { edges { relationType(version: 2) node { id idMal type format episodes } } } } }`,
            { id: Number(alLookupMatch[1]) },
          ).catch(() => null)
        : /^\d+$/.test(animeId)
        ? await queryAniListEdge(
            `query ($idMal: Int) { Media(idMal: $idMal, type: ANIME) { title { romaji english } synonyms relations { edges { relationType(version: 2) node { id idMal type format episodes } } } } }`,
            { idMal: Number(animeId) },
          ).catch(() => null)
        : await queryAniListEdge(
            `query ($s: String) { Media(search: $s, type: ANIME, isAdult: false) { title { romaji english } synonyms relations { edges { relationType(version: 2) node { id idMal type format episodes } } } } }`,
            { s: candidateTitles[0] },
          ).catch(() => null);

      let resolvedMedia = aniData?.Media || null;
      if (!resolvedMedia) {
        resolvedMedia = await fetchFallbackAnimeMetadataEdge(
          /^\d+$/.test(animeId) ? animeId : candidateTitles[0] || '',
        ).catch(() => null);
      }

      const mTitle = resolvedMedia?.title;
      const syns: string[] = Array.isArray(resolvedMedia?.synonyms) ? resolvedMedia.synonyms.slice(0, 3) : [];
      for (const extraTitle of [mTitle?.romaji, mTitle?.english, ...syns]) {
        pushCandidateTitle(extraTitle);
      }

      const relEdges: RelationEpisodeEntry[] = Array.isArray(resolvedMedia?.relations?.edges)
        ? resolvedMedia.relations.edges.map((e: any) => ({
            relationType: e?.relationType,
            type: e?.node?.type,
            format: e?.node?.format,
            episodes: e?.node?.episodes,
            anilistId: e?.node?.id,
            mal_id: e?.node?.idMal,
          }))
        : [];
      const offsetInfo = computePrequelCumulativeOffset(relEdges, { currentSeasonNumber: seasonNumber });
      const altEpTargets =
        offsetInfo.precedingEpisodes > 0
          ? buildEpisodeLookupCandidates(epNum, { precedingEpisodes: offsetInfo.precedingEpisodes }).slice(1)
          : [];
      resolvedAltEpTargets = altEpTargets;

      if (!epHtml) {
        if (seriesExistsMissingEp && resolvedPrimarySlug && altEpTargets.length > 0) {
          epHtml = await tryFetchOkanimeEpFromSlug(resolvedPrimarySlug, altEpTargets);
        }

        const extraSlugs: string[] = [];
        for (const extraTitle of [mTitle?.romaji, mTitle?.english, ...syns]) {
          if (!extraTitle) continue;
          const norm = String(extraTitle).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
          if (norm && !slugsToTry.includes(norm) && !extraSlugs.includes(norm)) {
            slugsToTry.push(norm);
            extraSlugs.push(norm);
          }
        }

        if (!epHtml && extraSlugs.length > 0) {
          const extraResults = await Promise.allSettled(
            extraSlugs.slice(0, 4).map(async (slugVal) => {
              const html = await tryFetchOkanimeEpFromSlug(slugVal, altEpTargets);
              if (!html) throw new Error('no ep html');
              return { slugVal, html };
            }),
          );
          const foundExtra = extraResults.find(
            (r): r is PromiseFulfilledResult<{ slugVal: string; html: string }> => r.status === 'fulfilled',
          );
          if (foundExtra) {
            epHtml = foundExtra.value.html;
            if (!resolvedPrimarySlug) resolvedPrimarySlug = foundExtra.value.slugVal;
          }
        }

        if (!epHtml && candidateTitles.length > 0) {
          for (const cand of candidateTitles.slice(0, 3)) {
            const foundSlug = await searchEdgeOkanimeSlug(cand).catch(() => null);
            if (!foundSlug || (slugsToTry.includes(foundSlug) && altEpTargets.length === 0)) continue;
            if (!slugsToTry.includes(foundSlug)) slugsToTry.push(foundSlug);
            if (!resolvedPrimarySlug) resolvedPrimarySlug = foundSlug;
            epHtml = await tryFetchOkanimeEpFromSlug(foundSlug, altEpTargets);
            if (epHtml) break;
          }
        }

        if (epHtml) {
          const parsedRetry = parseOkanimeEpisodeServersHtml(epHtml);
          for (const s of [...parsedRetry.watch, ...parsedRetry.download]) {
            combinedServers.push(s);
          }
        }
      }

      if (candidateTitles.length > prevCount || nestServers.length === 0 || a4uServers.length === 0 || egydeadServers.length === 0 || altEpTargets.length > 0) {
        const [extraNestSettled, extraA4uSettled, extraEgyDeadSettled, extraShahiidSettled] = await Promise.allSettled([
          isSourceEnabled('animenest') && !isSourceCircuitOpen('animenest')
            ? extractAnimeNestEpisodeServersEdge(rawInput, candidateTitles, epNum, seasonNumber, undefined, altEpTargets)
            : Promise.resolve([]),
          isSourceEnabled('anime4up') && !isSourceCircuitOpen('anime4up')
            ? extractAnime4upEpisodeServersEdge(rawInput, candidateTitles, epNum, seasonNumber, undefined, altEpTargets)
            : Promise.resolve([]),
          isSourceEnabled('egydead') && !isSourceCircuitOpen('egydead')
            ? extractEgyDeadSubbedEpisodeServersEdge(candidateTitles, epNum, seasonNumber, undefined, altEpTargets)
            : Promise.resolve([]),
          isSourceEnabled('shahiid') && !isSourceCircuitOpen('shahiid')
            ? extractShahiidAnimeEpisodeServersEdge(rawInput, candidateTitles, epNum, seasonNumber, undefined, altEpTargets)
            : Promise.resolve([]),
        ]);
        for (const extraList of [
          extraNestSettled.status === 'fulfilled' ? extraNestSettled.value : [],
          extraA4uSettled.status === 'fulfilled' ? extraA4uSettled.value : [],
          extraEgyDeadSettled.status === 'fulfilled' ? extraEgyDeadSettled.value : [],
          extraShahiidSettled.status === 'fulfilled' ? extraShahiidSettled.value : [],
        ]) {
          for (const srv of extraList) {
            combinedServers.push({
              serverName: srv.serverName,
              url: srv.url,
              type: srv.type === 'direct' || srv.type === 'hls' ? 'direct' : 'iframe',
              quality: srv.quality,
              category: srv.category,
            });
          }
        }
      }
    } catch {}
  }

  if (
    combinedServers.filter((s) => s.category !== 'download' && !isDeadLegacyHostUrl(s.url)).length === 0 &&
    candidateTitles.length > 0
  ) {
    const globalFallback = await extractGlobalAnimeEpisodeServers(
      candidateTitles,
      epNum,
      seasonNumber,
      undefined,
      {
        includeApkPreferred: false,
        alternateEpNums: resolvedAltEpTargets,
        timeoutMs: 3800,
      },
    ).catch(() => []);
    for (const srv of globalFallback) {
      combinedServers.push({
        serverName: srv.serverName,
        url: srv.url,
        type: srv.type === 'direct' || srv.type === 'hls' ? 'direct' : 'iframe',
        quality: srv.quality,
        category: srv.category,
      });
    }
  }

  return finalizeAndRespond(combinedServers);
}

// ============================================================================
// Pure Web Stream Extractors + Direct Binary Probe
// ============================================================================
function unpackDeanEdwards(packed: string): string {
  try {
    const startIdx = packed.search(/\}\s*\(\s*['"]/);
    if (startIdx === -1) return '';
    let i = packed.indexOf('(', startIdx) + 1;
    while (i < packed.length && /\s/.test(packed[i])) i++;
    const pQuote = packed[i];
    if (pQuote !== "'" && pQuote !== '"') return '';
    i++;
    let pRaw = '';
    while (i < packed.length) {
      const ch = packed[i];
      if (ch === '\\' && i + 1 < packed.length) {
        pRaw += ch + packed[i + 1];
        i += 2;
        continue;
      }
      if (ch === pQuote) {
        i++;
        break;
      }
      pRaw += ch;
      i++;
    }
    const rest = packed.slice(i);
    const argsMatch = rest.match(/^\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(['"])([\s\S]*?)\3\.split\s*\(\s*['"]\|['"]\s*\)/);
    if (!argsMatch) return '';
    const a = parseInt(argsMatch[1], 10);
    const c = parseInt(argsMatch[2], 10);
    const unesc = (str: string) =>
      str.replace(/\\'/g, "'").replace(/\\"/g, '"').replace(/\\n/g, '\n').replace(/\\r/g, '\r').replace(/\\t/g, '\t').replace(/\\\\/g, '\\');
    const p = unesc(pRaw);
    const k = unesc(argsMatch[4]).split('|');
    const encodeBase = (val: number, radix: number): string => {
      if (radix <= 36) return val.toString(radix);
      const prefix = val < radix ? '' : encodeBase(Math.floor(val / radix), radix);
      const rem = val % radix;
      return prefix + (rem > 35 ? String.fromCharCode(rem + 29) : rem.toString(36));
    };
    const dict: Record<string, string> = {};
    let count = c;
    while (count--) {
      const key = encodeBase(count, a);
      dict[key] = k[count] || key;
    }
    return p.replace(/\b(\w+)\b/g, (word) => (Object.prototype.hasOwnProperty.call(dict, word) ? dict[word] : word));
  } catch {
    return '';
  }
}

function videaRc4Bytes(data: Uint8Array, key: Uint8Array): Uint8Array {
  const S = Array.from({ length: 256 }, (_, idx) => idx);
  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j + S[i] + key[i % key.length]) & 255;
    const tmp = S[i];
    S[i] = S[j];
    S[j] = tmp;
  }
  const out = new Uint8Array(data.length);
  let i = 0;
  j = 0;
  for (let k = 0; k < data.length; k++) {
    i = (i + 1) & 255;
    j = (j + S[i]) & 255;
    const tmp = S[i];
    S[i] = S[j];
    S[j] = tmp;
    out[k] = data[k] ^ S[(S[i] + S[j]) & 255];
  }
  return out;
}

const DEFAULT_VIDEA_EDGE_SECRET = 'xHb0ZvME5q8CBcoQi6AngerDu3FGO9fkUlwPmLVY_RTzj2hJIS4NasXWKy1td7p';

async function fetchVideaXmlSourcesEdge(
  vcode: string,
  xt: string,
  staticSecret: string,
): Promise<{ file: string; label: string; type: string; mimeType: string }[]> {
  const rndBytes = crypto.getRandomValues(new Uint8Array(6));
  const seed = toBase64Url(rndBytes).slice(0, 8);
  let rKeys = ['e', 'a', 'g', 'j', 'd', 'c', 'h', 'i', 'b', 'f'];
  const c: Record<string, string> = {};
  for (let i = 0; i < xt.length; i++) {
    const k = rKeys[Math.floor(i / 8) + 1];
    if (i % 8 === 0) c[k] = '';
    c[k] += xt[i];
  }
  c.e = seed;

  const d = (c.a || '') + (c.g || '') + (c.j || '') + (c.d || '');
  const u = (c.c || '') + (c.h || '') + (c.i || '') + (c.b || '');
  let mixed = '';
  for (let i = 0; i < d.length; i++) {
    const idx = i - (staticSecret.indexOf(d.charAt(i)) - 31);
    mixed += u.charAt(idx);
  }
  rKeys = ['f', 'h', 'c', 'b', 'i'];
  for (let i = 0; i < mixed.length; i++) {
    const k = rKeys[Math.floor(i / 8) + 1];
    if (i % 8 === 0) c[k] = '';
    c[k] += mixed.charAt(i);
  }

  const xmlUrl = `https://videa.hu/player/xml?v=${encodeURIComponent(vcode)}&_s=${encodeURIComponent(c.e)}&_t=${encodeURIComponent((c.h || '') + (c.c || ''))}`;
  const xmlResp = await fetchEdgeTimeout(
    xmlUrl,
    { headers: { 'User-Agent': EDGE_STREAM_UA, Referer: `https://videa.hu/player?v=${vcode}` } },
    5000,
  );
  if (!xmlResp.ok) return [];
  const xs = xmlResp.headers.get('x-videa-xs') || '';
  const rawBody = await xmlResp.text();
  let plainXml = rawBody;
  if (!rawBody.trim().startsWith('<') && xs) {
    c.f = xs;
    const binStr = atob(rawBody);
    const rawBytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) rawBytes[i] = binStr.charCodeAt(i);
    const keyBytes = new TextEncoder().encode((c.b || '') + (c.i || '') + (c.e || '') + c.f);
    plainXml = new TextDecoder().decode(videaRc4Bytes(rawBytes, keyBytes));
  }

  const results: { file: string; label: string; type: string; mimeType: string; score: number }[] = [];
  const srcRe = /<video_source([^>]*)>([^<]+)<\/video_source>/gi;
  let m: RegExpExecArray | null;
  while ((m = srcRe.exec(plainXml)) !== null) {
    const attrs = m[1];
    let srcPath = m[2].trim().replace(/&amp;/g, '&');
    const name = attrs.match(/name=["']([^"']+)["']/i)?.[1] || '360p';
    const exp = attrs.match(/exp=["']([^"']+)["']/i)?.[1] || '';
    const mimeType = attrs.match(/mimetype=["']([^"']+)["']/i)?.[1] || 'video/mp4';
    const md5 = plainXml.match(new RegExp(`<hash_value_${name}>([^<]+)</hash_value_${name}>`, 'i'))?.[1]?.trim() || '';
    if (srcPath.startsWith('//')) srcPath = `https:${srcPath}`;
    else if (srcPath.startsWith('/')) srcPath = `https://videa.hu${srcPath}`;
    const sep = srcPath.includes('?') ? '&' : '?';
    const finalUrl = md5 && exp ? `${srcPath}${sep}md5=${encodeURIComponent(md5)}&expires=${encodeURIComponent(exp)}` : srcPath;
    const numRes = parseInt(name.replace(/\D+/g, '') || '360', 10);
    const isWebm = mimeType.toLowerCase().includes('webm');
    results.push({
      file: finalUrl,
      label: name,
      type: isWebm ? 'webm' : 'mp4',
      mimeType,
      score: numRes * 10 + (isWebm ? 0 : 5),
    });
  }
  results.sort((a, b) => b.score - a.score);
  return results.map(({ file, label, type, mimeType }) => ({ file, label, type, mimeType }));
}

async function extractVideaDirectEdge(
  videaUrl: string,
): Promise<{ file: string; label: string; type: string; mimeType: string }[]> {
  try {
    const vMatch =
      videaUrl.match(/[?&]v=([A-Za-z0-9_-]+)/) ||
      videaUrl.match(/videa\.hu\/(?:player|videok\/[^/]+)\/([A-Za-z0-9_-]+)/i);
    if (!vMatch) return [];
    const vcode = vMatch[1];

    const playerResp = await fetchEdgeTimeout(
      `https://videa.hu/player?v=${encodeURIComponent(vcode)}`,
      { headers: { 'User-Agent': EDGE_STREAM_UA } },
      5000,
    );
    if (!playerResp.ok) return [];
    const html = await playerResp.text();
    const xt = html.match(/var\s+_xt\s*=\s*["']([^"']+)["']/)?.[1];
    if (!xt || xt.length < 64) return [];

    const cachedSecret = edgeRamGet<string>('videa_player_secret_v2') || DEFAULT_VIDEA_EDGE_SECRET;
    let sources = await fetchVideaXmlSourcesEdge(vcode, xt, cachedSecret);
    if (sources.length > 0) return sources;

    // Fallback: refresh secret from player JS only if XML decryption failed (current secret is 63 chars)
    try {
      const jsPath = html.match(/src=["'](\/static\/uis\/player\/js\/VideaPlayerClasses\.min\.js[^"']*)["']/)?.[1];
      if (jsPath) {
        const jr = await fetchEdgeTimeout(`https://videa.hu${jsPath}`, { headers: { 'User-Agent': EDGE_STREAM_UA } }, 3500);
        if (jr.ok) {
          const jt = await jr.text();
          const sec = jt.match(/processEmbedParams\([^,]+,[^,]+,[^,]+,\s*["']([A-Za-z0-9_-]{60,68})["']\)/)?.[1];
          if (sec && sec !== cachedSecret) {
            sources = await fetchVideaXmlSourcesEdge(vcode, xt, sec);
            if (sources.length > 0) {
              edgeRamSet('videa_player_secret_v2', sec, 12 * 60 * 60 * 1000);
              return sources;
            }
          }
        }
      }
    } catch {}

    return [];
  } catch {
    return [];
  }
}

function extractStreamtapeLinkEdge(html: string): string | null {
  try {
    const match =
      html.match(/id=['"]robotlink['"]\s*>([\s\S]*?)<\/div>/i) ||
      html.match(/(?:document\.getElementById|_\$)\(['"]robotlink['"]\)\.innerHTML\s*=\s*(['"][\s\S]+?);/i);
    if (!match) return null;
    const terms = match[1].split('+');
    let url = '';
    for (const rawTerm of terms) {
      const term = rawTerm.trim();
      const s1 = term.match(/^['"]([^'"]*)['"]$/);
      if (s1) { url += s1[1]; continue; }
      const s2 = term.match(/^\s*\(\s*['"]([^'"]*)['"]\s*\)\s*\.\s*substring\s*\(\s*(\d+)\s*\)\s*$/) ||
        term.match(/^\s*['"]([^'"]*)['"]\s*\.\s*substring\s*\(\s*(\d+)\s*\)\s*$/);
      if (s2) { url += s2[1].substring(parseInt(s2[2], 10)); continue; }
      const s3 = term.match(/['"]([^'"]*)['"]/);
      if (s3) url += s3[1];
    }
    if (url.startsWith('//')) url = `https:${url}`;
    return url || null;
  } catch {
    return null;
  }
}

export async function extractEdgeDirectStream(
  targetUrl: string,
  depth = 0,
): Promise<{
  directUrl: string;
  type: 'direct' | 'hls' | 'iframe';
  sources?: { file: string; label: string; type: string }[];
  subtitles?: { file: string; label?: string; lang?: string }[];
  isDead?: boolean;
}> {
  try {
    const isDeadEmbedHtml = (rawHtml: string): boolean => {
      const visible = rawHtml.replace(/<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ');
      return /(?:file is no longer available|as it expired or has been deleted|file was deleted|this video has been removed|this file has been removed|video has expired or was deleted|video has been deleted|file has been deleted|هذا الموقع غير رسمي|link expired)/i.test(
        visible,
      );
    };
    const isChallengeHtml = (rawHtml: string): boolean =>
      /(?:<title>\s*DDoS-Guard\s*<\/title>|cf-browser-verification|Just a moment\.\.\.|Attention Required!\s*\|\s*Cloudflare|Checking your browser before accessing)/i.test(
        rawHtml,
      );
    const isFramingBlockedByHeaders = (hdrs: Headers): boolean => {
      const xfo = (hdrs.get('x-frame-options') || '').toUpperCase();
      if (xfo.includes('DENY') || xfo.includes('SAMEORIGIN')) return true;
      const csp = (hdrs.get('content-security-policy') || '').toLowerCase();
      const faMatch = csp.match(/frame-ancestors\s+([^;]+)/);
      if (faMatch && !faMatch[1].includes('*')) return true;
      return false;
    };
    const safeInitial = parseSafeHttpUrl(targetUrl);
    if (!safeInitial) {
      return { directUrl: targetUrl, type: 'iframe', sources: [] };
    }

    const buildProxyUrl = (mediaUrl: string, refererUrl: string) =>
      `/api/anime/stream-proxy?url=${encodeURIComponent(mediaUrl)}&referer=${encodeURIComponent(refererUrl)}`;

    // Pre-fetch unwrap: SpacePowerFan video-embed-page & MySeed base64 wrapper
    if (targetUrl.includes('spacepowerfan.com/video-embed-page/')) {
      const innerRaw = safeInitial.searchParams.get('video_url') || '';
      let innerUrl = innerRaw;
      try { innerUrl = decodeURIComponent(innerRaw); } catch {}
      if (parseSafeHttpUrl(innerUrl)) {
        const prox = buildProxyUrl(innerUrl, 'https://spacepowerfan.com/');
        return {
          directUrl: prox,
          type: 'direct',
          sources: [{ file: prox, label: 'HD', type: 'mp4' }],
        };
      }
    }

    if (depth === 0 && targetUrl.includes('myseed.pics/vid/')) {
      const idB64 = safeInitial.searchParams.get('id') || '';
      const decoded = decodeBase64Utf8Edge(idB64).trim();
      if (decoded && parseSafeHttpUrl(decoded)) {
        return extractEdgeDirectStream(decoded, depth + 1);
      }
    }

    // VnxPlayer (Anime4up-S1/S2 direct CDN .m3u8 + Arabic .vtt extraction)
    if (isAnime4upVnxPlayerUrl(targetUrl)) {
      try {
        const vnxOrigin = `${safeInitial.protocol}//${safeInitial.host}/`;
        const vnxResp = await fetchEdgeTimeout(
          targetUrl,
          {
            headers: {
              'User-Agent': EDGE_STREAM_UA,
              Referer: 'https://animee4up.com/',
              Accept: 'text/html,application/xhtml+xml,*/*',
            },
          },
          5000,
        );
        if (vnxResp.ok) {
          const vnxHtml = (await vnxResp.text()).replace(/\\\//g, '/').replace(/&amp;/g, '&');
          const cdnRaw =
            vnxHtml.match(/let\s+streamUrl\s*=\s*["'](https?:\/\/[^"'\s<>]+)["']/i)?.[1] ||
            vnxHtml.match(/(https?:\/\/[^"'\s<>]+\/\?token=[^"'\s<>]+)/i)?.[1] ||
            vnxHtml.match(/(https?:\/\/[^"'\s<>]+\.m3u8(?:\?[^"'\s<>]*)?)/i)?.[1] ||
            '';
          const vttRaw =
            vnxHtml.match(/(https?:\/\/[^"'\s<>]+\.vtt(?:\?[^"'\s<>]*)?)/i)?.[1] ||
            '';
          if (cdnRaw && parseSafeHttpUrl(cdnRaw)) {
            const proxiedHls = buildProxyUrl(cdnRaw, vnxOrigin);
            const subtitles: { file: string; label?: string; lang?: string }[] = [];
            if (vttRaw && parseSafeHttpUrl(vttRaw)) {
              subtitles.push({ file: buildProxyUrl(vttRaw, vnxOrigin), label: 'العربية', lang: 'ar' });
            }
            return {
              directUrl: proxiedHls,
              type: 'hls',
              sources: [{ file: proxiedHls, label: '1080p', type: 'hls' }],
              subtitles,
            };
          }
        }
      } catch {}
      // Never return VnxPlayer as iframe: it sends CSP frame-ancestors blocking external embeds
      return { directUrl: '', type: 'iframe', sources: [], isDead: true };
    }

    if (targetUrl.toLowerCase().includes('uqload') && !targetUrl.includes('/embed-')) {
      const uqNorm = targetUrl.match(/(https?:\/\/[^/]+\/)(?:e\/)?([A-Za-z0-9_-]+?)(?:\.html)?(?:[?#]|$)/i);
      if (uqNorm && !uqNorm[2].startsWith('embed-')) {
        targetUrl = `${uqNorm[1]}embed-${uqNorm[2]}.html`;
      }
    }

    if (
      depth === 0 &&
      (targetUrl.toLowerCase().includes('megamax.') || targetUrl.toLowerCase().includes('share4max.'))
    ) {
      try {
        const u = safeInitial;
        const idMatch = u.pathname.match(/\/(?:iframe|e|d)\/([A-Za-z0-9_-]+)/i);
        if (idMatch) {
          const origin = `${u.protocol}//${u.host}`;
          const iframeUrl = `${origin}/iframe/${idMatch[1]}`;
          const pageResp = await fetchEdgeTimeout(
            iframeUrl,
            { headers: { 'User-Agent': EDGE_STREAM_UA, Referer: `${origin}/` } },
            4500,
          );
          if (pageResp.ok) {
            const pageHtml = await pageResp.text();
            const inertiaVersion = pageHtml.match(/"version"\s*:\s*"([a-f0-9]+)"/i)?.[1] || '';
            const partialResp = await fetchEdgeTimeout(
              iframeUrl,
              {
                headers: {
                  'User-Agent': EDGE_STREAM_UA,
                  'X-Inertia': 'true',
                  ...(inertiaVersion ? { 'X-Inertia-Version': inertiaVersion } : {}),
                  'X-Inertia-Partial-Component': 'files/mirror/video',
                  'X-Inertia-Partial-Data': 'streams',
                  'X-Requested-With': 'XMLHttpRequest',
                  Referer: iframeUrl,
                },
              },
              5000,
            );
            if (partialResp.ok) {
              const json: any = await partialResp.json();
              const streamGroups: any[] = Array.isArray(json?.props?.streams?.data) ? json.props.streams.data : [];
              const preferredDrivers = ['videa', 'sendvid', 'mp4upload', 'mixdrop', 'lulustream', 'earnvids', 'streamwish', 'uqload', 'filemoon', 'dood'];
              const extractedSources: { file: string; label: string; type: string; rank: number }[] = [];

              await Promise.all(
                streamGroups.slice(0, 4).map(async (grp) => {
                  const rawLabel = String(grp?.label || 'HD');
                  const cleanLabel = rawLabel.match(/(1080p|720p|480p|360p)/i)?.[1]?.toLowerCase() || 'HD';
                  const resNum = parseInt(cleanLabel.replace(/\D+/g, '') || '720', 10);
                  const mirrors: any[] = Array.isArray(grp?.mirrors) ? grp.mirrors : [];
                  mirrors.sort((a, b) => {
                    const da = String(a?.driver || '').toLowerCase();
                    const db = String(b?.driver || '').toLowerCase();
                    const ia = preferredDrivers.findIndex((p) => da.includes(p));
                    const ib = preferredDrivers.findIndex((p) => db.includes(p));
                    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
                  });
                  for (const mr of mirrors.slice(0, 3)) {
                    let link = String(mr?.link || '').trim();
                    if (!link) continue;
                    if (link.startsWith('//')) link = `https:${link}`;
                    if (!parseSafeHttpUrl(link)) continue;
                    const sub = await extractEdgeDirectStream(link, 1).catch(() => null);
                    const subUrlLower = String(sub?.directUrl || '').toLowerCase();
                    const isRealMediaSub =
                      Boolean(sub?.directUrl) &&
                      (subUrlLower.includes('/api/anime/stream-proxy') ||
                        (() => {
                          try {
                            const p = new URL(sub!.directUrl).pathname.toLowerCase();
                            return VIDEO_EXT_RE.test(p) || p.endsWith('.m3u8');
                          } catch {
                            return false;
                          }
                        })());
                    if (sub && (sub.type === 'direct' || sub.type === 'hls') && isRealMediaSub) {
                      extractedSources.push({
                        file: sub.directUrl,
                        label: cleanLabel,
                        type: sub.type === 'hls' ? 'hls' : 'mp4',
                        rank: resNum + (sub.type === 'direct' ? 15 : 0),
                      });
                      break;
                    }
                  }
                }),
              );

              if (extractedSources.length > 0) {
                extractedSources.sort((a, b) => b.rank - a.rank);
                const clean = extractedSources.map(({ file, label, type }) => ({ file, label, type }));
                return {
                  directUrl: clean[0].file,
                  type: clean[0].type === 'hls' ? 'hls' : 'direct',
                  sources: clean,
                };
              }
            }
          }
          return {
            directUrl: `${iframeUrl}?nt=1`,
            type: 'iframe',
            sources: [{ file: `${iframeUrl}?nt=1`, label: 'multi', type: 'iframe' }],
          };
        }
      } catch {}
    }

    const driveId = extractGoogleDriveFileId(targetUrl);
    if (driveId) {
      const preview = `https://drive.google.com/file/d/${driveId}/preview`;
      const resolvedDrive = await resolveGoogleDriveDirectStreamEdge(targetUrl).catch(() => null);
      const sources: { file: string; label: string; type: string }[] = [];
      if (resolvedDrive?.directUrl) {
        sources.push({
          file: buildProxyUrl(resolvedDrive.directUrl, 'https://drive.google.com/'),
          label: 'FHD',
          type: 'mp4',
        });
      }
      if (resolvedDrive?.streams?.length) {
        for (const ds of resolvedDrive.streams) {
          if (!ds.file) continue;
          const prox = buildProxyUrl(ds.file, 'https://drive.google.com/');
          if (!sources.some((s) => s.file === prox)) {
            sources.push({ file: prox, label: ds.label || 'HD', type: 'mp4' });
          }
        }
      }
      sources.push({ file: preview, label: 'Drive Player', type: 'iframe' });
      const primary = sources[0];
      return {
        directUrl: primary.file,
        type: primary.type === 'iframe' ? 'iframe' : 'direct',
        sources,
      };
    }

    if (VIDEO_EXT_RE.test(safeInitial.pathname) || VIDEO_EXT_RE.test(safeInitial.search) || /\.m3u8(?:$|[?#])/i.test(targetUrl)) {
      const isHls = /\.m3u8(?:$|[?#])/i.test(targetUrl);
      return {
        directUrl: targetUrl,
        type: isHls ? 'hls' : 'direct',
        sources: [{ file: targetUrl, label: 'HD', type: isHls ? 'hls' : 'mp4' }],
      };
    }

    const reqHeaders: Record<string, string> = {
      'User-Agent': EDGE_STREAM_UA,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'ar,en-US;q=0.9,en;q=0.8',
      Referer: `${safeInitial.protocol}//${safeInitial.hostname}/`,
    };
    const hostLower = safeInitial.hostname.toLowerCase();
    if (/lulustream|morencius|earnvids|vidhide|filelions/.test(hostLower)) {
      reqHeaders.Referer = 'https://megamax.me/';
    }

    const resp = await fetchEdgeTimeout(targetUrl, { headers: reqHeaders }, 5000);
    if (!resp.ok) {
      if (resp.status === 410) {
        return { directUrl: '', type: 'iframe', sources: [], isDead: true };
      }
      if (resp.status === 404) {
        const errBody = await resp.text().catch(() => '');
        if (isDeadEmbedHtml(errBody) || errBody.length < 4000) {
          return { directUrl: '', type: 'iframe', sources: [], isDead: true };
        }
      }
      return { directUrl: targetUrl, type: 'iframe', sources: [{ file: targetUrl, label: 'FHD', type: 'iframe' }] };
    }
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    const cl = parseInt(resp.headers.get('content-length') || '0', 10);
    if (
      ct.startsWith('video/') ||
      ct.startsWith('audio/') ||
      ct.includes('mpegurl') ||
      (ct.includes('octet-stream') && cl > 5 * 1024 * 1024)
    ) {
      const isHls = ct.includes('mpegurl') || targetUrl.toLowerCase().includes('.m3u8');
      return {
        directUrl: targetUrl,
        type: isHls ? 'hls' : 'direct',
        sources: [{ file: targetUrl, label: 'HD', type: isHls ? 'hls' : 'mp4' }],
      };
    }

    let currentHtml = await resp.text();
    if (isChallengeHtml(currentHtml)) {
      return { directUrl: targetUrl, type: 'iframe', sources: [{ file: targetUrl, label: 'FHD', type: 'iframe' }] };
    }
    const isExplicitlyDeadOkRu = (rawHtml: string): boolean =>
      /Видео не найдено|видео удалено|видео заблокировано|video not found|has been deleted|has been removed|blocked by copyright|доступ к видео ограничен/i.test(
        rawHtml,
      );
    if (
      isDeadEmbedHtml(currentHtml) ||
      (targetUrl.includes('ok.ru') && isExplicitlyDeadOkRu(currentHtml))
    ) {
      return { directUrl: '', type: 'iframe', sources: [], isDead: true };
    }
    let currentUrl = resp.url || targetUrl;
    let nestedIframeUrl = '';

    // Follow up to 2 nested iframes
    for (let hop = 0; hop < 2; hop++) {
      const iframeSrcRaw =
        currentHtml.match(/<iframe[^>]+src=["']([^"']*(?:embed|video|player|ok\.ru|govid|stream|v=|dood|tape)[^"']*)["']/i)?.[1] ||
        currentHtml.match(/<iframe[^>]+(?:src|data-src)=["']([^"']+)["']/i)?.[1] ||
        '';
      let iframeSrc = decodeHtmlEntities(iframeSrcRaw.trim());
      if (iframeSrc.startsWith('//')) iframeSrc = `https:${iframeSrc}`;
      else if (iframeSrc.startsWith('/')) {
        try {
          const p = new URL(currentUrl);
          iframeSrc = `${p.protocol}//${p.host}${iframeSrc}`;
        } catch {}
      }
      if (!iframeSrc || iframeSrc === currentUrl || !parseSafeHttpUrl(iframeSrc)) break;

      const nestedLower = iframeSrc.toLowerCase();
      if (VIDEO_EXT_RE.test(nestedLower) || nestedLower.includes('.m3u8')) {
        const isHls = nestedLower.includes('.m3u8');
        return {
          directUrl: iframeSrc,
          type: isHls ? 'hls' : 'direct',
          sources: [{ file: iframeSrc, label: 'HD', type: isHls ? 'hls' : 'mp4' }],
        };
      }

      try {
        nestedIframeUrl = iframeSrc;
        const nParsed = new URL(iframeSrc);
        const nr = await fetchEdgeTimeout(
          iframeSrc,
          { headers: { ...reqHeaders, Referer: `${nParsed.protocol}//${nParsed.host}/` } },
          4500,
        );
        if (!nr.ok) {
          if (nr.status === 410) {
            return { directUrl: '', type: 'iframe', sources: [], isDead: true };
          }
          break;
        }
        const nct = (nr.headers.get('content-type') || '').toLowerCase();
        const ncl = parseInt(nr.headers.get('content-length') || '0', 10);
        if (nct.startsWith('video/') || nct.includes('mpegurl') || (nct.includes('octet-stream') && ncl > 5 * 1024 * 1024)) {
          const isHls = nct.includes('mpegurl') || nestedLower.includes('.m3u8');
          return {
            directUrl: iframeSrc,
            type: isHls ? 'hls' : 'direct',
            sources: [{ file: iframeSrc, label: 'HD', type: isHls ? 'hls' : 'mp4' }],
          };
        }
        currentHtml = await nr.text();
        if (isDeadEmbedHtml(currentHtml)) {
          return { directUrl: '', type: 'iframe', sources: [], isDead: true };
        }
        currentUrl = iframeSrc;
      } catch {
        break;
      }
    }

    const html = currentHtml;
    const scriptBlocks: string[] = [];
    const scriptRe = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
    let sm: RegExpExecArray | null;
    while ((sm = scriptRe.exec(html)) !== null) {
      const code = sm[1] || '';
      if (!code) continue;
      scriptBlocks.push(code);
      if (code.includes('eval') && code.includes('p,a,c,k,e,d')) {
        const unpacked = unpackDeanEdwards(code);
        if (unpacked) scriptBlocks.push(unpacked);
      }
    }
    const combinedCode = `${scriptBlocks.join('\n\n')}\n\n${html}`;
    const sources: { file: string; label: string; type: string }[] = [];

    if (currentUrl.includes('ok.ru')) {
      const match =
        html.match(/data-options="([^"]+)"/) ||
        html.match(/OK\.Player\.initPlayer\([^,]+,\s*([^)]+)\)/);
      if (match) {
        try {
          const decodedOptions = decodeHtmlEntities(match[1]).replace(/\\"/g, '"').replace(/\\u0022/g, '"');
          const json = JSON.parse(decodedOptions);
          const videos = json?.flashvars?.metadata ? JSON.parse(json.flashvars.metadata)?.videos : json?.videos;
          if (Array.isArray(videos)) {
            const labelMap: Record<string, string> = {
              mobile: '144p', lowest: '240p', low: '360p', sd: '480p', hd: '720p', full: '1080p',
            };
            videos.forEach((v: any) => {
              if (v?.url && v?.name) {
                sources.push({ file: v.url, label: labelMap[v.name] || 'HD', type: 'mp4' });
              }
            });
          }
        } catch {}
      }
    }

    if (currentUrl.includes('videa.hu')) {
      const videaSrcs = await extractVideaDirectEdge(currentUrl);
      videaSrcs.forEach((vs) => sources.push({ file: vs.file, label: vs.label, type: vs.type }));
    }

    if (currentUrl.includes('streamtape') || currentUrl.includes('tape')) {
      const direct = extractStreamtapeLinkEdge(combinedCode);
      if (direct) sources.push({ file: direct, label: 'HD', type: 'mp4' });
    }

    if (currentUrl.includes('4shared.com')) {
      const sMatch =
        html.match(/<source\s+src=["'](https?:[^"']+\.mp4[^"']*)["']/i) ||
        combinedCode.match(/(https?:\/\/dc\d+\.4shared\.com\/[^\s'"]+\.mp4[^\s'"]*)/i);
      if (sMatch?.[1]) {
        return { directUrl: sMatch[1], type: 'direct', sources: [{ file: sMatch[1], label: 'FHD', type: 'mp4' }] };
      }
    }

    if (/asnwish|streamwish|awish|swish|sfastwish|flaswish|obeywish|cdnwish|hgcloud|dhcplay/.test(currentUrl)) {
      let wishCode = combinedCode;
      if (currentUrl.includes('hgcloud') || currentUrl.includes('dhcplay')) {
        const idM = currentUrl.match(/https?:\/\/[^/]+\/(?:[efd]\/)?([A-Za-z0-9_-]+?)(?:\.html)?(?:[?#]|$)/i);
        if (idM && !/^(?:main|style|embed|api|index)$/i.test(idM[1])) {
          try {
            const ar = await fetchEdgeTimeout(`https://asnwish.com/e/${idM[1]}`, { headers: { ...reqHeaders, Referer: 'https://asnwish.com/' } }, 3500);
            if (ar.ok) {
              const ah = await ar.text();
              wishCode = `${unpackDeanEdwards(ah)}\n${ah}`;
            }
          } catch {}
        }
      }
      const hm =
        wishCode.match(/["']hls2["']\s*:\s*["'](https?:[^"']+\.m3u8[^"']*)["']/i) ||
        wishCode.match(/file\s*:\s*["'](https?:[^"']+\.m3u8[^"']*)["']/i) ||
        wishCode.match(/(https?:\/\/[^\s'"]+\/hls2\/[^\s'"]+\.m3u8[^\s'"]*)/i);
      if (hm?.[1]) return { directUrl: hm[1], type: 'hls', sources: [{ file: hm[1], label: 'FHD', type: 'hls' }] };
    }

    if (currentUrl.includes('uqload')) {
      const uqReferer = (() => {
        try {
          const u = new URL(currentUrl);
          return `${u.protocol}//${u.host}/`;
        } catch {
          return 'https://uqload.vc/';
        }
      })();
      const uqHls =
        combinedCode.match(/file\s*:\s*["'](https?:[^"']+\.m3u8[^"']*)["']/i) ||
        combinedCode.match(/(https?:\/\/[^\s'"]*uqload[^\s'"]+\.m3u8[^\s'"]*)/i);
      if (uqHls?.[1]) {
        const deadOrPromo = await checkUqloadIsDeadOrPromoEdge(html, combinedCode, uqHls[1], true, uqReferer);
        if (deadOrPromo) return { directUrl: '', type: 'iframe', sources: [], isDead: true };
        const prox = buildProxyUrl(uqHls[1], uqReferer);
        return { directUrl: prox, type: 'hls', sources: [{ file: prox, label: 'FHD', type: 'hls' }] };
      }
      const uqMp4 =
        html.match(/sources\s*:\s*\[\s*['"](https?:[^'"]+\.mp4[^'"]*)['"]/i) ||
        combinedCode.match(/sources\s*:\s*\[\s*['"](https?:[^'"]+\.mp4[^'"]*)['"]/i) ||
        combinedCode.match(/file\s*:\s*['"](https?:[^'"]+\.mp4[^'"]*)['"]/i);
      if (uqMp4?.[1]) {
        const deadOrPromo = await checkUqloadIsDeadOrPromoEdge(html, combinedCode, uqMp4[1], false, uqReferer);
        if (deadOrPromo) return { directUrl: '', type: 'iframe', sources: [], isDead: true };
        const prox = buildProxyUrl(uqMp4[1], uqReferer);
        return { directUrl: prox, type: 'direct', sources: [{ file: prox, label: 'HD', type: 'mp4' }] };
      }
      if (!isDeadEmbedHtml(html)) {
        return {
          directUrl: currentUrl,
          type: 'iframe',
          sources: [{ file: currentUrl, label: 'HD', type: 'iframe' }],
        };
      }
      return { directUrl: '', type: 'iframe', sources: [], isDead: true };
    }

    if (currentUrl.includes('vidmoly')) {
      const mm =
        html.match(/file\s*:\s*['"](https?:[^'"]+\.m3u8[^'"]*)['"]/i) ||
        combinedCode.match(/file\s*:\s*['"](https?:[^'"]+\.m3u8[^'"]*)['"]/i) ||
        combinedCode.match(/(https?:\/\/[^\s'"]+\/master\.m3u8[^\s'"]*)/i);
      if (mm?.[1]) return { directUrl: mm[1], type: 'hls', sources: [{ file: mm[1], label: 'FHD', type: 'hls' }] };
    }

    if (currentUrl.includes('sendvid')) {
      const svm =
        html.match(/var\s+video_source\s*=\s*["'](https?:[^"']+\.mp4[^"']*)["']/i) ||
        html.match(/<source[^>]+src=["'](https?:[^"']+\.mp4[^"']*)["']/i) ||
        combinedCode.match(/(https?:\/\/[^\s"'<>]*sendvid\.com\/[^\s"'<>]*\.mp4[^\s"'<>]*)/i);
      if (svm?.[1]) {
        const prox = buildProxyUrl(svm[1], 'https://sendvid.com/');
        return {
          directUrl: prox,
          type: 'direct',
          sources: [
            { file: prox, label: 'HD', type: 'mp4' },
            { file: svm[1], label: 'Direct', type: 'mp4' },
          ],
        };
      }
    }

    if (currentUrl.includes('yourupload.com')) {
      const yum =
        html.match(/property=["']og:video["']\s+content=["'](https?:[^"']+\.mp4[^"']*)["']/i) ||
        html.match(/file\s*:\s*['"](https?:\/\/vidcache\.net[^'"]+\.mp4[^'"]*)['"]/i);
      if (yum?.[1]) {
        const prox = buildProxyUrl(yum[1], 'https://www.yourupload.com/');
        return { directUrl: prox, type: 'direct', sources: [{ file: prox, label: 'FHD', type: 'mp4' }] };
      }
    }

    if (currentUrl.includes('mp4upload.com')) {
      const m4 =
        combinedCode.match(/player\.src\s*\(\s*\{[^}]*src\s*:\s*["'](https?:\/\/[^"']+\.mp4[^"']*)["']/i) ||
        combinedCode.match(/src\s*:\s*["'](https?:\/\/[^"']+mp4upload\.com[^"']+\.mp4[^"']*)["']/i) ||
        combinedCode.match(/(https?:\/\/[a-z0-9]+\.mp4upload\.com(?::\d+)?\/d\/[^"'\s]+\/[^"'\s]+\.mp4)/i);
      if (m4?.[1]) {
        const prox = buildProxyUrl(m4[1], 'https://www.mp4upload.com/');
        return { directUrl: prox, type: 'direct', sources: [{ file: prox, label: 'FHD', type: 'mp4' }] };
      }
    }

    if (/lulustream|morencius|earnvids|vidhide|filelions/.test(currentUrl)) {
      const refOrigin = (() => {
        try { const u = new URL(currentUrl); return `${u.protocol}//${u.host}/`; } catch { return 'https://lulustream.com/'; }
      })();
      const hm =
        combinedCode.match(/["']hls[234]?["']\s*:\s*["']((?:https?:)?\/\/[^"']+\.m3u8[^"']*)["']/i) ||
        combinedCode.match(/file\s*:\s*["']((?:https?:)?\/\/[^"']+\.m3u8[^"']*)["']/i) ||
        combinedCode.match(/((?:https?:)?\/\/[^\s"'<>]+\.m3u8[^\s"'<>]*)/i);
      if (hm?.[1]) {
        const hUrl = hm[1].startsWith('//') ? `https:${hm[1]}` : hm[1];
        const prox = buildProxyUrl(hUrl, refOrigin);
        return { directUrl: prox, type: 'hls', sources: [{ file: prox, label: 'FHD', type: 'hls' }] };
      }
    }

    if (currentUrl.includes('mixdrop')) {
      const refOrigin = (() => {
        try { const u = new URL(currentUrl); return `${u.protocol}//${u.host}/`; } catch { return 'https://mixdrop.ag/'; }
      })();
      const mm =
        combinedCode.match(/(?:MDCore\.wurl|wurl|remp|delivery)\s*=\s*["']([^"']+)["']/i) ||
        combinedCode.match(/((?:https?:)?\/\/[^\s"'<>]*mxcontent\.net[^\s"'<>]*\.mp4[^\s"'<>]*)/i) ||
        combinedCode.match(/((?:https?:)?\/\/[^\s"'<>]+?mixdrop[^\s"'<>]+?\.mp4[^\s"'<>]*)/i);
      if (mm?.[1]) {
        const fUrl = mm[1].trim().startsWith('//') ? `https:${mm[1].trim()}` : mm[1].trim();
        if (fUrl.startsWith('http')) {
          const prox = buildProxyUrl(fUrl, refOrigin);
          return { directUrl: prox, type: 'direct', sources: [{ file: prox, label: 'HD', type: 'mp4' }] };
        }
      }
    }

    if (/dood|d000d|d0o0d|ds2play|playmogo/.test(currentUrl)) {
      const md5Match = combinedCode.match(/\/(pass_md5\/[A-Za-z0-9_.-]*)/);
      if (md5Match) {
        try {
          const pu = new URL(currentUrl);
          const md5Url = `${pu.protocol}//${pu.host}/${md5Match[1]}`;
          const dr = await fetchEdgeTimeout(md5Url, { headers: { ...reqHeaders, Referer: currentUrl, Accept: '*/*' } }, 2000);
          if (dr.ok) {
            const tokVal = await dr.text();
            const tokKey = md5Url.split('/').pop() || '';
            const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
            let rnd = '';
            for (let i = 0; i < 10; i++) rnd += chars.charAt(Math.floor(Math.random() * chars.length));
            sources.push({ file: `${tokVal}${rnd}?token=${tokKey}&expiry=${Date.now()}`, label: 'HD', type: 'mp4' });
          }
        } catch {}
      }
    }

    const m3u8Matches = Array.from(new Set(combinedCode.match(/(https?:\/\/[^\s'"<>\\]+\/[^\s'"<>\\]*?\.m3u8(?:\?[^\s'"<>\\]*)?)/gi) || []))
      .filter((u) => {
        if (/google|facebook|analytics/i.test(u)) return false;
        try {
          return /\.m3u8$/i.test(new URL(u).pathname);
        } catch {
          return false;
        }
      });
    const mp4Matches = Array.from(new Set(combinedCode.match(/(https?:\/\/[^\s'"<>\\]+\/[^\s'"<>\\]*?\.mp4(?:\?[^\s'"<>\\]*)?)/gi) || []))
      .filter((u) => {
        if (/google|facebook|analytics|placeholder/i.test(u)) return false;
        try {
          return /\.mp4$/i.test(new URL(u).pathname);
        } catch {
          return false;
        }
      });

    mp4Matches.forEach((u) => sources.push({ file: u, label: 'HD', type: 'mp4' }));
    m3u8Matches.forEach((u) => sources.push({ file: u, label: 'FHD', type: 'hls' }));

    if (sources.length > 0) {
      const mp4Src = sources.find((s) => s.type === 'mp4');
      const hlsSrc = sources.find((s) => s.type === 'hls');
      const primary = mp4Src || hlsSrc || sources[0];
      return { directUrl: primary.file, type: primary.type === 'hls' ? 'hls' : 'direct', sources };
    }

    if (currentUrl.includes('ok.ru') && isExplicitlyDeadOkRu(html)) {
      return { directUrl: '', type: 'iframe', sources: [], isDead: true };
    }

    const rawEmbedFallback = nestedIframeUrl || currentUrl || targetUrl;
    const embedFallback = rawEmbedFallback.includes('ok.ru/video/')
      ? rawEmbedFallback.replace(/ok\.ru\/video\/(\d+)/i, 'ok.ru/videoembed/$1')
      : rawEmbedFallback;
    return {
      directUrl: embedFallback,
      type: 'iframe',
      sources: [{ file: embedFallback, label: 'FHD', type: 'iframe' }],
    };
  } catch {
    return {
      directUrl: targetUrl,
      type: 'iframe',
      sources: [{ file: targetUrl, label: 'FHD', type: 'iframe' }],
    };
  }
}

// ============================================================================
// Binary Probe + Best Download / Play Resolution on Edge
// ============================================================================
function normalizeQualityTier(raw?: string | null): QualityTier | null {
  const l = String(raw || '').toLowerCase();
  if (!l) return null;
  if (l.includes('1080') || l.includes('fhd')) return 'FHD';
  if (l.includes('720') || l.includes('hd')) return 'HD';
  if (l.includes('480') || l.includes('360') || l.includes('sd') || l.includes('low')) return 'SD';
  return null;
}

function scoreQualityMatch(tier: QualityTier | null | undefined, preferred: PreferredQuality): number {
  if (!tier) return preferred === 'auto' ? 5 : 40;
  if (preferred === 'auto') return tier === 'FHD' ? 20 : tier === 'HD' ? 15 : 10;
  if (tier === preferred) return 1000;
  if (preferred === 'FHD') return tier === 'HD' ? 450 : 200;
  if (preferred === 'HD') return tier === 'FHD' ? 480 : 440;
  return tier === 'HD' ? 450 : 200;
}

function getHostReferer(url: string): string {
  const l = url.toLowerCase();
  if (l.includes('mp4upload')) return 'https://www.mp4upload.com/';
  if (l.includes('sendvid')) return 'https://sendvid.com/';
  if (l.includes('yourupload')) return 'https://www.yourupload.com/';
  if (l.includes('uqload')) return 'https://uqload.vc/';
  if (l.includes('vidmoly')) return 'https://vidmoly.org/';
  if (l.includes('streamtape')) return 'https://streamtape.com/';
  if (l.includes('dood') || l.includes('d000d')) return 'https://d000d.com/';
  if (l.includes('mixdrop')) return 'https://mixdrop.ag/';
  if (l.includes('lulustream') || l.includes('morencius') || l.includes('earnvids')) return 'https://lulustream.com/';
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.host}/`;
  } catch {
    return '';
  }
}

async function verifyBinaryVideoUrl(
  videoUrl: string,
  referer: string,
): Promise<{ ok: boolean; sizeBytes?: number | null; scoreBonus: number; ttfbMs: number }> {
  const probe = await probePlayableStream(videoUrl, {
    referer,
    timeoutMs: 4200,
    modeHint: 'mp4',
    minBinaryBytes: 50 * 1024,
    userAgent: EDGE_STREAM_UA,
  });
  return {
    ok: probe.ok,
    sizeBytes: probe.contentLength ?? null,
    scoreBonus: probe.scoreBonus,
    ttfbMs: probe.ttfbMs,
  };
}

function unwrapSafeCandidateUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/api/anime/download') || trimmed.includes('/api/anime/download?')) {
    try {
      const dummy = new URL(trimmed, 'https://app.local');
      const inner = dummy.searchParams.get('url') || '';
      return parseSafeHttpUrl(inner) ? trimmed : null;
    } catch {
      return null;
    }
  }
  return parseSafeHttpUrl(trimmed) ? trimmed : null;
}

async function resolveSingleCandidateEdge(
  rawUrl: string,
  filename: string,
  preferredQuality: PreferredQuality,
  serverQualityHint: QualityTier | null,
): Promise<{ mp4?: EdgeResolvedTarget; hls?: EdgeResolvedTarget }> {
  if (!parseSafeHttpUrl(rawUrl)) return {};

  if (rawUrl.toLowerCase().includes('videa.hu')) {
    const videaSources = await extractVideaDirectEdge(rawUrl);
    videaSources.sort((a, b) => {
      const qa = normalizeQualityTier(a.label) || serverQualityHint || null;
      const qb = normalizeQualityTier(b.label) || serverQualityHint || null;
      return scoreQualityMatch(qb, preferredQuality) - scoreQualityMatch(qa, preferredQuality);
    });
    for (const vs of videaSources) {
      const check = await verifyBinaryVideoUrl(vs.file, '');
      if (check.ok) {
        const isWebm = vs.mimeType.includes('webm');
        return {
          mp4: {
            streamUrl: vs.file,
            referer: '',
            filename: isWebm ? filename.replace(/\.mp4$/i, '.webm') : filename,
            mode: 'mp4',
            sizeBytes: check.sizeBytes,
            serverName: 'Videa',
            resolvedQuality: normalizeQualityTier(vs.label) || serverQualityHint || 'HD',
            publicNoReferer: true,
            mimeType: vs.mimeType || 'video/mp4',
          },
        };
      }
    }
    return {};
  }

  const dlDriveId = extractGoogleDriveFileId(rawUrl);
  if (dlDriveId) {
    const resolvedDrive = await resolveGoogleDriveDirectStreamEdge(rawUrl).catch(() => null);
    const driveCandidates: string[] = [];
    if (resolvedDrive?.directUrl) driveCandidates.push(resolvedDrive.directUrl);
    for (const s of resolvedDrive?.streams || []) {
      if (s.file && !driveCandidates.includes(s.file)) {
        driveCandidates.push(s.file);
      }
    }
    const baseDlUrl = `https://drive.usercontent.google.com/download?id=${dlDriveId}&export=download&confirm=t`;
    if (!driveCandidates.includes(baseDlUrl)) driveCandidates.push(baseDlUrl);
    for (const gUrl of driveCandidates) {
      const check = await verifyBinaryVideoUrl(gUrl, '');
      if (check.ok) {
        return {
          mp4: {
            streamUrl: gUrl,
            referer: '',
            filename,
            mode: 'mp4',
            sizeBytes: check.sizeBytes,
            serverName: 'Google Drive',
            resolvedQuality: serverQualityHint || 'HD',
            publicNoReferer: true,
            mimeType: 'video/mp4',
          },
        };
      }
    }
  }

  if (rawUrl.toLowerCase().includes('megamax.') || rawUrl.toLowerCase().includes('share4max.')) {
    const mm = await extractEdgeDirectStream(rawUrl, 0);
    let hlsBackup: EdgeResolvedTarget | undefined;
    for (const src of mm.sources || []) {
      if (!src.file || src.type === 'iframe') continue;
      let streamUrl = src.file;
      let referer = getHostReferer(rawUrl);
      if (streamUrl.startsWith('/api/anime/stream-proxy')) {
        try {
          const u = new URL(streamUrl, 'https://app.local');
          streamUrl = u.searchParams.get('url') || '';
          referer = u.searchParams.get('referer') || referer;
        } catch {}
      }
      if (!parseSafeHttpUrl(streamUrl)) continue;
      if (src.type === 'hls' || /\.m3u8(?:$|[?#])/i.test(streamUrl)) {
        if (!hlsBackup) {
          hlsBackup = {
            streamUrl,
            referer,
            filename,
            mode: 'hls',
            serverName: 'MegaMax',
            resolvedQuality: normalizeQualityTier(src.label) || serverQualityHint || 'HD',
            publicNoReferer: !referer,
            mimeType: 'application/vnd.apple.mpegurl',
          };
        }
        continue;
      }
      const check = await verifyBinaryVideoUrl(streamUrl, referer);
      if (check.ok) {
        const noRef = referer ? await verifyBinaryVideoUrl(streamUrl, '') : check;
        return {
          mp4: {
            streamUrl,
            referer,
            filename,
            mode: 'mp4',
            sizeBytes: check.sizeBytes,
            serverName: 'MegaMax',
            resolvedQuality: normalizeQualityTier(src.label) || serverQualityHint || 'HD',
            publicNoReferer: noRef.ok,
            mimeType: 'video/mp4',
          },
        };
      }
    }
    return hlsBackup ? { hls: hlsBackup } : {};
  }

  let extractInput = rawUrl;
  if (extractInput.includes('uqload') && !extractInput.includes('/embed-')) {
    const um = extractInput.match(/(https?:\/\/[^/]+\/)(?:e\/)?([A-Za-z0-9_-]+?)(?:\.html)?(?:[?#]|$)/i);
    if (um && !um[2].startsWith('embed-')) extractInput = `${um[1]}embed-${um[2]}.html`;
  }
  if (extractInput.includes('mp4upload.com/') && !extractInput.includes('/embed-')) {
    extractInput = extractInput.replace(/mp4upload\.com\/([A-Za-z0-9_-]+)/i, 'mp4upload.com/embed-$1.html');
  }
  if (extractInput.includes('vidmoly') && !extractInput.includes('/embed-')) {
    extractInput = extractInput.replace(/(vidmoly\.[a-z]+\/)([A-Za-z0-9_-]+)/i, '$1embed-$2');
  }
  if (/asnwish|streamwish|awish|swish|sfastwish|flaswish|obeywish|cdnwish|hgcloud|dhcplay/.test(extractInput)) {
    if (extractInput.includes('/f/')) {
      extractInput = extractInput.replace('/f/', '/e/');
    } else if (/hgcloud|dhcplay/.test(extractInput) && !extractInput.includes('/e/')) {
      const hm = extractInput.match(/(https?:\/\/[^/]+\/)(?:d\/)?([A-Za-z0-9_-]+?)(?:\.html)?(?:[?#]|$)/i);
      if (hm && !/^(?:main|style|embed|api|index)$/i.test(hm[2])) {
        extractInput = `https://asnwish.com/e/${hm[2]}`;
      }
    }
  }
  if (extractInput.includes('ok.ru/video/')) {
    extractInput = extractInput.replace('/video/', '/videoembed/');
  }
  if (extractInput.includes('yourupload.com/watch/')) {
    extractInput = extractInput.replace('/watch/', '/embed/');
  }

  const candidateUrls: { streamUrl: string; referer: string; isHls: boolean; qTier: QualityTier | null }[] = [];
  if (VIDEO_EXT_RE.test(extractInput)) {
    candidateUrls.push({
      streamUrl: extractInput,
      referer: getHostReferer(extractInput),
      isHls: false,
      qTier: serverQualityHint || normalizeQualityTier(extractInput),
    });
  } else {
    const extracted = await extractEdgeDirectStream(extractInput);
    if (extracted.isDead) {
      return {};
    }
    const allSources = [
      ...(extracted.directUrl
        ? [{ file: extracted.directUrl, label: 'Primary', type: extracted.type === 'hls' ? 'hls' : extracted.type === 'direct' ? 'mp4' : 'iframe' }]
        : []),
      ...(extracted.sources || []),
    ];
    for (const src of allSources) {
      if (!src.file || src.type === 'iframe') continue;
      let sUrl = src.file;
      let ref = getHostReferer(extractInput);
      if (sUrl.startsWith('/api/anime/stream-proxy')) {
        try {
          const u = new URL(sUrl, 'https://app.local');
          sUrl = u.searchParams.get('url') || '';
          ref = u.searchParams.get('referer') || ref;
        } catch {}
      }
      if (!parseSafeHttpUrl(sUrl)) continue;
      const isHls = src.type === 'hls' || /\.m3u8(?:$|[?#])/i.test(sUrl);
      const qTier = normalizeQualityTier(src.label) || serverQualityHint || null;
      if (!candidateUrls.some((c) => c.streamUrl === sUrl)) {
        candidateUrls.push({ streamUrl: sUrl, referer: ref, isHls, qTier });
      }
    }
  }

  candidateUrls.sort((a, b) => scoreQualityMatch(b.qTier, preferredQuality) - scoreQualityMatch(a.qTier, preferredQuality));
  let hlsFallback: EdgeResolvedTarget | undefined;
  let hlsFallbackScore = -1;
  let bestMp4: { target: EdgeResolvedTarget; score: number } | undefined;

  for (const cand of candidateUrls) {
    if (cand.isHls) {
      const candScore = scoreQualityMatch(cand.qTier, preferredQuality);
      if (!hlsFallback || candScore > hlsFallbackScore) {
        const hlsProbe = await probePlayableStream(cand.streamUrl, {
          referer: cand.referer,
          modeHint: 'hls',
          timeoutMs: 3200,
          checkPublicNoReferer: true,
          userAgent: EDGE_STREAM_UA,
        });
        if (hlsProbe.ok) {
          hlsFallback = {
            streamUrl: cand.streamUrl,
            referer: cand.referer,
            filename,
            mode: 'hls',
            serverName: 'HLS Direct',
            resolvedQuality: cand.qTier || serverQualityHint || 'HD',
            publicNoReferer: Boolean(hlsProbe.publicNoReferer),
            mimeType: 'application/vnd.apple.mpegurl',
          };
          hlsFallbackScore = candScore;
        }
      }
      continue;
    }

    const probe = await probePlayableStream(cand.streamUrl, {
      referer: cand.referer,
      modeHint: 'mp4',
      timeoutMs: 4200,
      minBinaryBytes: 50 * 1024,
      checkPublicNoReferer: true,
      userAgent: EDGE_STREAM_UA,
    });
    if (probe.ok) {
      const target: EdgeResolvedTarget = {
        streamUrl: cand.streamUrl,
        referer: cand.referer,
        filename,
        mode: 'mp4',
        sizeBytes: probe.contentLength ?? null,
        resolvedQuality: cand.qTier || serverQualityHint || 'HD',
        publicNoReferer: Boolean(probe.publicNoReferer),
        mimeType: 'video/mp4',
      };
      const compositeScore = scoreQualityMatch(cand.qTier, preferredQuality) + probe.scoreBonus;
      if (!bestMp4 || compositeScore > bestMp4.score) {
        bestMp4 = { target, score: compositeScore };
      }
      if (probe.speedTier === 'fast' && (preferredQuality === 'auto' || cand.qTier === preferredQuality)) {
        break;
      }
    }
  }
  if (bestMp4) return { mp4: bestMp4.target };
  return hlsFallback ? { hls: hlsFallback } : {};
}

async function resolveBestDownloadEdge(
  rawCandidates: string[],
  title: string,
  ep: string,
  preferPublicExternal: boolean,
  preferredQuality: PreferredQuality,
  serverMetaMap: Record<string, { quality?: string; serverName?: string }> = {},
  preferServerName?: string,
  preferServerStrict = false,
): Promise<{ primary: EdgeResolvedTarget | null; publicExternal: EdgeResolvedTarget | null }> {
  const cleanTitle = (title || 'Anime').replace(/[^\w\u0600-\u06FF\s-]/gi, '').trim() || 'Anime';
  const safeFilename = `${cleanTitle}-Ep-${ep}.mp4`;

  const expanded: string[] = [];
  const expandedMeta: Record<string, { quality?: string; serverName?: string }> = { ...serverMetaMap };
  for (const c of rawCandidates) {
    if (!c) continue;
    if (c.startsWith('/api/anime/download') || c.includes('/api/anime/download?')) {
      try {
        const u = new URL(c, 'https://app.local');
        const inner = u.searchParams.get('url') || '';
        if (parseSafeHttpUrl(inner) && !expanded.includes(inner)) {
          expanded.push(inner);
          if (expandedMeta[c] && !expandedMeta[inner]) expandedMeta[inner] = expandedMeta[c];
        }
      } catch {}
      continue;
    }
    if (parseSafeHttpUrl(c) && !expanded.includes(c)) expanded.push(c);
  }

  const getHostPriority = (u: string): number => {
    const l = u.toLowerCase();
    if (l.includes('mediafire') || l.includes('mega.nz')) return -10;
    if (preferPublicExternal) {
      if (l.includes('sendvid')) return 100;
      if (l.includes('drive.google')) return 98;
      if (l.includes('videa')) return 96;
      if (l.includes('uqload')) return 94;
      if (l.includes('4shared')) return 92;
      if (l.includes('megamax') || l.includes('share4max')) return 90;
      if (l.includes('wish')) return 88;
      if (l.includes('vidmoly')) return 86;
      if (l.includes('ok.ru')) return 82;
      if (l.includes('mp4upload')) return 60;
      return 45;
    }
    if (l.includes('sendvid')) return 100;
    if (l.includes('videa')) return 98;
    if (l.includes('mp4upload')) return 96;
    if (l.includes('ok.ru')) return 92;
    if (l.includes('megamax') || l.includes('share4max')) return 90;
    if (l.includes('yourupload')) return 85;
    if (l.includes('uqload')) return 80;
    if (l.includes('4shared')) return 75;
    if (l.includes('drive.google')) return 72;
    if (l.includes('streamtape')) return 65;
    if (l.includes('dood') || l.includes('d000d')) return 60;
    if (l.includes('sibnet') || l.includes('vidoza') || l.includes('mixdrop')) return 55;
    return 40;
  };

  const normPreferServer = String(preferServerName || '').trim().toLowerCase();
  const serverBonusValue = preferServerStrict ? 1500 : 350;
  const ordered = expanded
    .filter((u) => getHostPriority(u) > 0)
    .sort((a, b) => {
      const qa = normalizeQualityTier(expandedMeta[a]?.quality);
      const qb = normalizeQualityTier(expandedMeta[b]?.quality);
      const sa = String(expandedMeta[a]?.serverName || '').trim().toLowerCase();
      const sb = String(expandedMeta[b]?.serverName || '').trim().toLowerCase();
      const bonusA = normPreferServer && sa && (sa === normPreferServer || sa.includes(normPreferServer) || normPreferServer.includes(sa)) ? serverBonusValue : 0;
      const bonusB = normPreferServer && sb && (sb === normPreferServer || sb.includes(normPreferServer) || normPreferServer.includes(sb)) ? serverBonusValue : 0;
      return (getHostPriority(b) + scoreQualityMatch(qb, preferredQuality) + bonusB) - (getHostPriority(a) + scoreQualityMatch(qa, preferredQuality) + bonusA);
    })
    .slice(0, 14);

  let firstMp4: EdgeResolvedTarget | null = null;
  let firstMp4Score = -1;
  let firstHls: EdgeResolvedTarget | null = null;
  let firstHlsScore = -1;
  let firstPubMp4: EdgeResolvedTarget | null = null;
  let firstPubMp4Score = -1;
  let firstPubHls: EdgeResolvedTarget | null = null;
  let firstPubHlsScore = -1;

  const startedAt = Date.now();
  for (let i = 0; i < ordered.length; i += 3) {
    if (Date.now() - startedAt > 20000 && (firstMp4 || firstHls)) break;
    const batch = ordered.slice(i, i + 3);
    const results = await Promise.all(
      batch.map((u) => {
        const meta = expandedMeta[u];
        const qHint = normalizeQualityTier(meta?.quality);
        return Promise.race([
          resolveSingleCandidateEdge(u, safeFilename, preferredQuality, qHint),
          new Promise<{ mp4?: EdgeResolvedTarget; hls?: EdgeResolvedTarget }>((r) => setTimeout(() => r({}), 11000)),
        ])
          .then((res) => {
            if (res.mp4 && meta?.serverName && !res.mp4.serverName) res.mp4.serverName = meta.serverName;
            if (res.hls && meta?.serverName && !res.hls.serverName) res.hls.serverName = meta.serverName;
            return res;
          })
          .catch((): { mp4?: EdgeResolvedTarget; hls?: EdgeResolvedTarget } => ({}));
      }),
    );

    const scoreResolved = (t: EdgeResolvedTarget): number => {
      const sn = String(t.serverName || '').trim().toLowerCase();
      const sBonus =
        normPreferServer && sn && (sn === normPreferServer || sn.includes(normPreferServer) || normPreferServer.includes(sn))
          ? serverBonusValue
          : 0;
      return scoreQualityMatch(t.resolvedQuality || null, preferredQuality) + sBonus;
    };

    for (const r of results) {
      if (r.mp4) {
        const sc = scoreResolved(r.mp4);
        if (!firstMp4 || sc > firstMp4Score) {
          firstMp4 = r.mp4;
          firstMp4Score = sc;
        }
        if (r.mp4.publicNoReferer && (!firstPubMp4 || sc > firstPubMp4Score)) {
          firstPubMp4 = r.mp4;
          firstPubMp4Score = sc;
        }
      }
      if (r.hls) {
        const sc = scoreResolved(r.hls);
        if (!firstHls || sc > firstHlsScore) {
          firstHls = r.hls;
          firstHlsScore = sc;
        }
        if (r.hls.publicNoReferer && (!firstPubHls || sc > firstPubHlsScore)) {
          firstPubHls = r.hls;
          firstPubHlsScore = sc;
        }
      }
    }

    if (preferPublicExternal) {
      if (firstPubMp4 && (preferredQuality === 'auto' || firstPubMp4.resolvedQuality === preferredQuality)) break;
    } else if (firstMp4 && firstPubMp4 && (preferredQuality === 'auto' || firstMp4.resolvedQuality === preferredQuality)) {
      break;
    }
  }

  const pickBest = (
    mp4: EdgeResolvedTarget | null,
    hls: EdgeResolvedTarget | null,
  ): EdgeResolvedTarget | null => {
    if (!mp4) return hls;
    if (!hls) return mp4;
    if (
      preferredQuality !== 'auto' &&
      hls.resolvedQuality === preferredQuality &&
      mp4.resolvedQuality !== preferredQuality
    ) {
      return hls;
    }
    return mp4;
  };
  const publicExternal = pickBest(firstPubMp4, firstPubHls);
  const bestOverall = pickBest(firstMp4, firstHls);
  const primary = preferPublicExternal ? publicExternal || bestOverall : bestOverall;
  return { primary, publicExternal };
}

function parseCandidateBody(body: any) {
  const { url, fallbackUrls, serverCandidates, preferredQuality, preferServerName, preferServerStrict, title, ep, preferExternal } = body || {};
  const serverMetaMap: Record<string, { quality?: string; serverName?: string }> = {};
  const candidateFromObjects: string[] = [];

  if (Array.isArray(serverCandidates)) {
    for (const item of serverCandidates) {
      if (item && typeof item.url === 'string' && item.url.trim()) {
        const safe = unwrapSafeCandidateUrl(item.url);
        if (!safe) continue;
        candidateFromObjects.push(safe);
        serverMetaMap[safe] = {
          quality: typeof item.quality === 'string' ? item.quality : undefined,
          serverName: typeof item.serverName === 'string' ? item.serverName : undefined,
        };
      }
    }
  }

  const candidates: string[] = [
    ...(unwrapSafeCandidateUrl(url) ? [unwrapSafeCandidateUrl(url)!] : []),
    ...(Array.isArray(fallbackUrls)
      ? fallbackUrls.map((u: any) => unwrapSafeCandidateUrl(u)).filter((u): u is string => Boolean(u))
      : []),
    ...candidateFromObjects,
  ];

  const normalizedPref: PreferredQuality =
    preferredQuality === 'auto' || !preferredQuality
      ? 'auto'
      : normalizeQualityTier(String(preferredQuality)) || 'auto';

  return {
    candidates,
    serverMetaMap,
    normalizedPref,
    preferServerName: typeof preferServerName === 'string' ? preferServerName : undefined,
    preferServerStrict: Boolean(preferServerStrict),
    title: String(title || 'Anime'),
    ep: String(ep || '1'),
    preferExternal: Boolean(preferExternal || (typeof url === 'string' && url.includes('/api/anime/download'))),
  };
}

export async function handleEdgeResolveDownload(request: Request, env: EdgeRuntimeEnv): Promise<Response> {
  const body = await request.json().catch(() => ({}));
  const parsed = parseCandidateBody(body);
  if (parsed.candidates.length === 0) {
    return edgeJson({ success: false, message: 'لا توجد روابط سيرفرات عامة صالحة للتحميل.' }, 400);
  }

  const { primary: resolved, publicExternal } = await resolveBestDownloadEdge(
    parsed.candidates,
    parsed.title,
    parsed.ep,
    parsed.preferExternal,
    parsed.normalizedPref,
    parsed.serverMetaMap,
    parsed.preferServerName,
    parsed.preferServerStrict,
  );

  if (!resolved) {
    return edgeJson({ success: false, message: 'لم يتم العثور على رابط مباشر لهذه الحلقة حالياً.' });
  }

  const token = await signEdgeMediaToken(resolved, env);
  const extTarget =
    publicExternal && publicExternal.mode === 'mp4' && publicExternal.publicNoReferer
      ? publicExternal
      : resolved.publicNoReferer && resolved.mode === 'mp4'
      ? resolved
      : null;

  const resolvedQuality = resolved.resolvedQuality || 'HD';
  return edgeJson({
    success: true,
    mode: resolved.mode,
    token,
    downloadUrl: `/api/anime/download-stream?token=${encodeURIComponent(token)}`,
    externalDirectUrl: extTarget ? extTarget.streamUrl : null,
    externalDirectMime: extTarget ? (extTarget.mimeType || 'video/mp4') : null,
    filename: resolved.filename,
    sizeBytes: resolved.sizeBytes || null,
    resolvedQuality,
    requestedQuality: parsed.normalizedPref,
    usedFallbackQuality: parsed.normalizedPref !== 'auto' && resolvedQuality !== parsed.normalizedPref,
    serverName: resolved.serverName || null,
  });
}

export async function handleEdgeResolvePlay(request: Request, env: EdgeRuntimeEnv): Promise<Response> {
  const body = await request.json().catch(() => ({}));
  const parsed = parseCandidateBody(body);
  if (parsed.candidates.length === 0) {
    return edgeJson({ success: false, message: 'لا توجد روابط عامة صالحة للتشغيل الخارجي.' }, 400);
  }

  const { primary: resolved, publicExternal } = await resolveBestDownloadEdge(
    parsed.candidates,
    parsed.title,
    parsed.ep,
    true,
    parsed.normalizedPref,
    parsed.serverMetaMap,
  );

  if (!resolved) {
    return edgeJson({ success: false, message: 'تعذر تجهيز رابط التشغيل المباشر، يرجى تجربة خيار آخر.' });
  }

  const resolvedQuality = resolved.resolvedQuality || 'HD';
  const directPublic = publicExternal || (resolved.publicNoReferer ? resolved : null);
  if (directPublic && directPublic.publicNoReferer) {
    return edgeJson({
      success: true,
      isDirectCdn: true,
      mode: directPublic.mode,
      streamUrl: directPublic.streamUrl,
      mimeType: directPublic.mimeType || (directPublic.mode === 'hls' ? 'application/vnd.apple.mpegurl' : 'video/mp4'),
      filename: directPublic.mode === 'hls' ? directPublic.filename.replace(/\.mp4$/i, '.m3u8') : directPublic.filename,
      resolvedQuality: directPublic.resolvedQuality || resolvedQuality,
      requestedQuality: parsed.normalizedPref,
    });
  }

  const token = await signEdgeMediaToken(resolved, env, 6 * 3600 * 1000);
  const safeFile = encodeURIComponent(resolved.filename || 'episode.mp4');
  return edgeJson({
    success: true,
    isDirectCdn: false,
    mode: resolved.mode,
    streamUrl: `/api/anime/play-stream/${encodeURIComponent(token)}/${safeFile}`,
    mimeType: resolved.mimeType || 'video/mp4',
    filename: resolved.filename,
    resolvedQuality,
    requestedQuality: parsed.normalizedPref,
  });
}

function sanitizeHeaderFilename(rawName: string, fallback = 'episode.mp4'): string {
  const cleaned = String(rawName || '')
    .replace(/[\r\n"\\;/]/g, '_')
    .replace(/[^\x20-\x7E\u0600-\u06FF.\-_ ()]/g, '')
    .trim();
  return cleaned || fallback;
}

function rewriteHlsManifest(playlistText: string, finalUpstreamUrl: string, referer: string): string {
  const toProxied = (refTarget: string) => {
    try {
      const abs = new URL(refTarget.trim(), finalUpstreamUrl).href;
      if (!parseSafeHttpUrl(abs)) return '';
      return `/api/anime/stream-proxy?url=${encodeURIComponent(abs)}${referer ? `&referer=${encodeURIComponent(referer)}` : ''}`;
    } catch {
      return refTarget;
    }
  };
  return playlistText
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/gi, (_m, u) => `URI="${toProxied(u)}"`);
      }
      return toProxied(trimmed);
    })
    .join('\n');
}

async function streamTargetResponse(
  target: EdgeResolvedTarget,
  request: Request,
  asAttachment: boolean,
): Promise<Response> {
  const hdrs: Record<string, string> = {
    'User-Agent': EDGE_STREAM_UA,
    Accept: '*/*',
  };
  if (target.referer) hdrs.Referer = target.referer;
  const reqRange = request.headers.get('range');
  if (reqRange) hdrs.Range = reqRange;

  try {
    const { response: upstream, finalUrl } = await fetchWithSafeRedirects(
      target.streamUrl,
      hdrs,
      25000,
      request.method === 'HEAD' ? 'HEAD' : 'GET',
    );
    if (!upstream.ok && upstream.status !== 206) {
      return new Response('تعذر سحب ملف الفيديو من السيرفر', { status: 502, headers: EDGE_CORS_HEADERS });
    }
    const ct = (upstream.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html')) {
      try { await upstream.body?.cancel(); } catch {}
      return new Response('السيرفر أعاد صفحة HTML بدلاً من ملف الفيديو', { status: 502, headers: EDGE_CORS_HEADERS });
    }

    if (target.mode === 'hls' || ct.includes('mpegurl') || /\.m3u8(?:$|[?#])/i.test(finalUrl)) {
      const text = await upstream.text();
      if (text.includes('#EXTM3U')) {
        const rewritten = rewriteHlsManifest(text, finalUrl, target.referer);
        return new Response(rewritten, {
          status: 200,
          headers: {
            ...EDGE_CORS_HEADERS,
            'Content-Type': 'application/vnd.apple.mpegurl',
            'Cache-Control': 'no-store',
            'X-Edge-Media-Mode': 'hls',
          },
        });
      }
    }

    const cleanName = sanitizeHeaderFilename(target.filename, 'episode.mp4');
    const asciiFallback = cleanName.replace(/[^\x20-\x7E]/g, '_').replace(/["\\;\r\n]/g, '') || 'episode.mp4';
    const outHeaders = new Headers(EDGE_CORS_HEADERS);
    outHeaders.set('Content-Type', ct.startsWith('video/') ? ct : 'video/mp4');
    outHeaders.set(
      'Content-Disposition',
      `${asAttachment ? 'attachment' : 'inline'}; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(cleanName)}`,
    );
    const cl = upstream.headers.get('content-length');
    if (cl) outHeaders.set('Content-Length', cl);
    const cr = upstream.headers.get('content-range');
    if (cr) outHeaders.set('Content-Range', cr);
    outHeaders.set('Accept-Ranges', upstream.headers.get('accept-ranges') || 'bytes');

    return new Response(request.method === 'HEAD' ? null : upstream.body, {
      status: upstream.status,
      headers: outHeaders,
    });
  } catch {
    return new Response('تعذر الاتصال بسيرفر التحميل', { status: 502, headers: EDGE_CORS_HEADERS });
  }
}

export async function handleEdgeDownloadStream(request: Request, url: URL, env: EdgeRuntimeEnv): Promise<Response> {
  const token = url.searchParams.get('token') || '';
  if (!token) {
    return edgeJson({ success: false, message: 'Missing download token' }, 400);
  }
  const target = await verifyEdgeMediaToken(token, env);
  if (!target) {
    return edgeJson({ success: false, code: 'TOKEN_EXPIRED', message: 'انتهت صلاحية رابط التحميل، أعد المحاولة.' }, 404);
  }
  return streamTargetResponse(target, request, true);
}

export async function handleEdgePlayStream(request: Request, token: string, env: EdgeRuntimeEnv): Promise<Response> {
  const target = await verifyEdgeMediaToken(decodeURIComponent(token || ''), env);
  if (!target) {
    return new Response('انتهت صلاحية رابط البث', { status: 404, headers: EDGE_CORS_HEADERS });
  }
  return streamTargetResponse(target, request, false);
}

export async function handleEdgeStreamProxy(request: Request, url: URL): Promise<Response> {
  const rawUrl = url.searchParams.get('url') || '';
  const referer = url.searchParams.get('referer') || '';
  const safeTarget = parseSafeHttpUrl(rawUrl);
  if (!safeTarget) {
    return new Response('Invalid or unsafe stream URL', { status: 400, headers: EDGE_CORS_HEADERS });
  }
  const safeRef = referer && parseSafeHttpUrl(referer) ? referer : '';
  const hdrs: Record<string, string> = { 'User-Agent': EDGE_STREAM_UA, Accept: '*/*' };
  if (safeRef) hdrs.Referer = safeRef;
  const reqRange = request.headers.get('range');
  if (reqRange) hdrs.Range = reqRange;
  const isHeadReq = request.method === 'HEAD';

  try {
    let { response: upstream, finalUrl, cookies } = await fetchWithSafeRedirects(
      safeTarget.toString(),
      hdrs,
      25000,
      isHeadReq ? 'HEAD' : 'GET',
    );
    if (isHeadReq && (upstream.status === 405 || upstream.status === 501)) {
      try { await upstream.body?.cancel(); } catch {}
      const probeHdrs: Record<string, string> = { ...hdrs, Range: hdrs.Range || 'bytes=0-0' };
      const retryHead = await fetchWithSafeRedirects(safeTarget.toString(), probeHdrs, 25000, 'GET');
      upstream = retryHead.response;
      finalUrl = retryHead.finalUrl;
      cookies = retryHead.cookies;
    }
    let ct = (upstream.headers.get('content-type') || '').toLowerCase();

    const driveId = extractGoogleDriveFileId(finalUrl) || extractGoogleDriveFileId(safeTarget.toString());
    if (driveId && upstream.ok && ct.includes('text/html')) {
      const htmlBody = await upstream.text().catch(() => '');
      const confirmedDriveUrl = buildGoogleDriveConfirmedUrlFromHtml(htmlBody, finalUrl, driveId);
      if (confirmedDriveUrl && parseSafeHttpUrl(confirmedDriveUrl)) {
        const retryHdrs: Record<string, string> = { ...hdrs };
        if (cookies) retryHdrs.Cookie = cookies;
        const confirmedFetch = await fetchWithSafeRedirects(confirmedDriveUrl, retryHdrs, 25000, isHeadReq ? 'HEAD' : 'GET');
        upstream = confirmedFetch.response;
        finalUrl = confirmedFetch.finalUrl;
        ct = (upstream.headers.get('content-type') || '').toLowerCase();
      } else {
        return new Response(isHeadReq ? null : htmlBody, { status: 404, headers: EDGE_CORS_HEADERS });
      }
    }

    if (upstream.ok && (ct.includes('mpegurl') || /\.m3u8(?:$|[?#])/i.test(finalUrl))) {
      if (isHeadReq) {
        try { await upstream.body?.cancel(); } catch {}
        return new Response(null, {
          status: 200,
          headers: {
            ...EDGE_CORS_HEADERS,
            'Content-Type': 'application/vnd.apple.mpegurl',
            'Cache-Control': 'no-store',
          },
        });
      }
      const playlist = await upstream.text();
      if (playlist.includes('#EXTM3U')) {
        return new Response(rewriteHlsManifest(playlist, finalUrl, safeRef), {
          status: 200,
          headers: {
            ...EDGE_CORS_HEADERS,
            'Content-Type': 'application/vnd.apple.mpegurl',
            'Cache-Control': 'no-store',
          },
        });
      }
    }
    const headers = new Headers(EDGE_CORS_HEADERS);
    for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
      const v = upstream.headers.get(h);
      if (v) headers.set(h, v);
    }
    if (!headers.has('accept-ranges')) {
      headers.set('accept-ranges', 'bytes');
    }
    if (isHeadReq) {
      try { await upstream.body?.cancel(); } catch {}
    }
    return new Response(isHeadReq ? null : upstream.body, { status: upstream.status, headers });
  } catch {
    return new Response('Stream proxy error', { status: 502, headers: EDGE_CORS_HEADERS });
  }
}

export async function handleEdgeDirectDownloadGet(request: Request, url: URL): Promise<Response> {
  const rawUrl = url.searchParams.get('url') || '';
  const title = url.searchParams.get('title') || 'Anime';
  const ep = url.searchParams.get('ep') || '1';
  if (!parseSafeHttpUrl(rawUrl)) {
    return new Response('رابط التحميل غير صالح أو غير مسموح', { status: 400, headers: EDGE_CORS_HEADERS });
  }
  const { primary: resolved } = await resolveBestDownloadEdge([rawUrl], title, ep, false, 'auto');
  if (!resolved) {
    return new Response('تعذر تجهيز ملف الفيديو المباشر حالياً', { status: 404, headers: EDGE_CORS_HEADERS });
  }
  return streamTargetResponse(resolved, request, true);
}

export async function handleEdgeExtractPost(request: Request): Promise<Response> {
  const body: any = await request.json().catch(() => ({}));
  const rawUrl = body?.url;
  if (!parseSafeHttpUrl(rawUrl)) {
    return edgeJson({ success: false, message: 'رابط غير صالح أو غير مسموح' }, 400);
  }
  const normalizedUrl = String(rawUrl).trim();
  const extractCacheKey = `edge_ext_v4:${normalizedUrl}`;
  const cached = edgeRamGet<any>(extractCacheKey);
  if (cached) {
    return edgeJson(cached);
  }

  let task = edgeInFlightRequests.get(extractCacheKey);
  if (!task) {
    task = extractEdgeDirectStream(normalizedUrl).finally(() => {
      edgeInFlightRequests.delete(extractCacheKey);
    });
    edgeInFlightRequests.set(extractCacheKey, task);
  }

  const extracted = await task;

  // Pre-cache health probe & self-healing across extracted direct/HLS streams
  let finalDirectUrl = extracted.directUrl;
  let finalType = extracted.type;
  let finalSources = extracted.sources || [];
  let finalIsDead = Boolean(extracted.isDead);

  if (!finalIsDead) {
    const defaultRef = getHostReferer(normalizedUrl);
    const probeTargets: Array<{ streamUrl: string; referer: string; mode: 'hls' | 'mp4'; label: string; originalFile: string }> = [];
    const rawList = [
      ...(finalDirectUrl && (finalType === 'direct' || finalType === 'hls')
        ? [{ file: finalDirectUrl, label: 'Primary', type: finalType === 'hls' ? 'hls' : 'mp4' }]
        : []),
      ...finalSources.filter((s) => s && s.file && s.type !== 'iframe'),
    ];
    for (const s of rawList) {
      let rawFile = String(s.file || '').trim();
      let ref = defaultRef;
      if (rawFile.startsWith('/api/anime/stream-proxy')) {
        try {
          const u = new URL(rawFile, 'https://app.local');
          rawFile = u.searchParams.get('url') || '';
          ref = u.searchParams.get('referer') || ref;
        } catch {}
      }
      if (!parseSafeHttpUrl(rawFile)) continue;
      const isHls = s.type === 'hls' || /\.m3u8(?:$|[?#])/i.test(rawFile);
      if (!probeTargets.some((p) => p.streamUrl === rawFile)) {
        probeTargets.push({
          streamUrl: rawFile,
          referer: ref,
          mode: isHls ? 'hls' : 'mp4',
          label: s.label || 'HD',
          originalFile: s.file,
        });
      }
    }

    if (probeTargets.length > 0) {
      const healed = await verifyAndSelectPlayableCandidate(probeTargets, {
        timeoutMs: 3200,
        batchSize: 2,
        userAgent: EDGE_STREAM_UA,
      });
      if (healed.selected) {
        finalDirectUrl = healed.selected.originalFile;
        finalType = healed.selected.probe.mode === 'hls' ? 'hls' : 'direct';
        finalSources = [
          ...healed.verified.map((v) => ({
            file: v.originalFile,
            label: v.label,
            type: v.mode,
          })),
          ...finalSources.filter((s) => s.type === 'iframe'),
        ];
      } else {
        const iframeFallback = finalSources.find((s) => s.type === 'iframe' && s.file);
        const fallbackUrl = iframeFallback?.file || normalizedUrl;
        finalDirectUrl = fallbackUrl;
        finalType = 'iframe';
        if (!iframeFallback) {
          finalSources = [{ file: fallbackUrl, label: 'FHD', type: 'iframe' }];
        }
      }
    }
  }

  const payload = {
    success: !finalIsDead && Boolean(finalDirectUrl),
    isDead: finalIsDead,
    message: finalIsDead
      ? 'هذا السيرفر منتهي الصلاحية أو محذوف من المصدر.'
      : 'تم تجهيز رابط المشاهدة بنجاح.',
    data: {
      directUrl: finalDirectUrl,
      type: finalType,
      sources: finalSources,
      subtitles: extracted.subtitles || [],
      isDead: finalIsDead,
    },
  };
  if (!finalIsDead && finalDirectUrl) {
    edgeRamSet(extractCacheKey, payload, 20 * 60 * 1000);
  }
  return edgeJson(payload);
}

// ============================================================================
// Native Edge Catalog Routes (Dashboard, Recent, Search, Season, Top, Movies, Schedule)
// ============================================================================
const EDGE_CARD_FRAGMENT = `
  id
  idMal
  title { romaji english }
  coverImage { extraLarge large }
  bannerImage
  description(asHtml: false)
  episodes
  status
  season
  seasonYear
  startDate { year month day }
  endDate { year month day }
  averageScore
  genres
  format
  countryOfOrigin
  nextAiringEpisode { episode airingAt }
`;

function isCleanEdgeAnimeNode(item: any): boolean {
  if (!item) return false;
  const fmt = String(item.format || item.type || item.media_type || '').toUpperCase();
  if (fmt === 'MUSIC' || fmt === 'PV' || fmt === 'CM') return false;
  return !isNonAnimeMediaMatch({
    countryOfOrigin: item.countryOfOrigin,
    format: fmt,
    title:
      typeof item.title === 'string'
        ? item.title
        : item.title?.romaji || item.title?.english || item.romajiTitle || item.englishTitle || '',
    slug: item.okanimeSlug || item.slug || '',
  });
}

function mapAniListCardEdge(m: any) {
  const rawRomaji = String(m.title?.romaji || '').trim();
  const rawEnglish = String(m.title?.english || '').trim();
  const rawTitle = rawRomaji || rawEnglish || 'Anime';
  const title = cleanAnimeTitle(rawTitle) || rawTitle;
  const id = m.idMal
    ? String(m.idMal)
    : m.id
    ? `al-${m.id}`
    : m.kitsuId
    ? `kitsu-${m.kitsuId}`
    : title && title !== 'Anime'
    ? `search-${title}`
    : '';
  const posterUrl = m.coverImage?.extraLarge || m.coverImage?.large || '';
  const curUtcYear = new Date().getUTCFullYear();
  const hasCardStarted = Boolean(m.startDate?.year) && !isFutureFuzzyDate(m.startDate);
  const isFutureCard =
    m.status === 'NOT_YET_RELEASED' ||
    isFutureFuzzyDate(m.startDate) ||
    (!hasCardStarted &&
      m.status !== 'RELEASING' &&
      m.status !== 'FINISHED' &&
      Boolean(m.seasonYear && Number(m.seasonYear) > curUtcYear));
  const rating = m.averageScore
    ? Number((m.averageScore / 10).toFixed(1))
    : isFutureCard
    ? null
    : 8.4;
  const genres = Array.isArray(m.genres) ? m.genres.map((g: string) => translateGenreToArabic(g)) : ['أكشن'];
  const status = isFutureCard
    ? 'قادم'
    : m.status === 'FINISHED' && !isFutureFuzzyDate(m.endDate) && !m.nextAiringEpisode?.episode
    ? 'مكتمل'
    : 'مستمر';
  const nextEp = Number(m.nextAiringEpisode?.episode || 0);
  const episodesCount =
    status === 'قادم'
      ? 0
      : status === 'مستمر'
      ? nextEp > 1
        ? nextEp - 1
        : undefined
      : m.episodes || undefined;
  const releaseYearVal = m.seasonYear
    ? String(m.seasonYear)
    : m.startDate?.year
    ? String(m.startDate.year)
    : null;
  return {
    _id: id,
    id,
    mal_id: m.idMal ? Number(m.idMal) : undefined,
    anilistId: Number(m.id) || undefined,
    kitsuId: m.kitsuId ? String(m.kitsuId) : undefined,
    countryOfOrigin: m.countryOfOrigin ? String(m.countryOfOrigin).toUpperCase() : undefined,
    title,
    romajiTitle: rawRomaji || rawTitle,
    englishTitle: rawEnglish || rawTitle,
    title_english: rawEnglish || rawTitle,
    posterUrl,
    imageUrl: posterUrl,
    thumbnailUrl: posterUrl,
    bannerUrl: m.bannerImage || '',
    rating,
    score: rating,
    genres,
    status,
    type: m.format === 'MOVIE' ? 'فيلم' : m.format || 'TV',
    format: m.format || undefined,
    episodesCount,
    episodeNumber: status === 'قادم' ? undefined : nextEp > 1 ? String(nextEp - 1) : undefined,
    season: m.season ? String(m.season).toLowerCase() : null,
    releaseYear: releaseYearVal,
    description: m.description ? String(m.description).replace(/<[^>]*>/g, ' ').trim().slice(0, 260) : '',
  };
}

function getEdgeSeasonWindow(season?: string, year?: number): { season: string; year: number } {
  const now = new Date();
  const y = year && year > 1970 ? year : now.getFullYear();
  const sUpper = (season || '').toUpperCase();
  if (sUpper === 'WINTER' || sUpper === 'SPRING' || sUpper === 'SUMMER' || sUpper === 'FALL') {
    return { season: sUpper, year: y };
  }
  const m = now.getMonth() + 1;
  if (m >= 4 && m <= 6) return { season: 'SPRING', year: y };
  if (m >= 7 && m <= 9) return { season: 'SUMMER', year: y };
  if (m >= 10 && m <= 12) return { season: 'FALL', year: y };
  return { season: 'WINTER', year: y };
}

function parseOkanimeRecentEpisodesHtml(html: string) {
  const items: any[] = [];
  if (!html) return items;

  // Strip Alpine templates and sidebar widgets (such as broadcast schedule HH:MM items without posters)
  const cleanHtml = html
    .replace(/<template\b[^>]*>[\s\S]*?<\/template>/gi, ' ')
    .replace(/<aside\b[^>]*>[\s\S]*?<\/aside>/gi, ' ')
    .replace(/<div[^>]*class=["'][^"']*sidebar-schedule[^"']*["'][^>]*>[\s\S]*?<\/ul>[\s\S]*?<\/div>/gi, ' ');

  const cardBlockRe = /<div\b[^>]*data-track-card=["']episode["'][^>]*>([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/gi;
  let cardMatch: RegExpExecArray | null;
  while ((cardMatch = cardBlockRe.exec(cleanHtml)) !== null && items.length < 36) {
    const fullTag = cardMatch[0];
    const body = cardMatch[1] || '';

    const hrefMatch = body.match(/href=["']([^"']*\/episode\/([^"'/?#]+)[^"']*)["']/i);
    if (!hrefMatch) continue;
    const href = decodeHtmlEntities(hrefMatch[1]).trim();
    const epSlugFull = decodeURIComponent(hrefMatch[2] || '').trim();
    const epMatch = epSlugFull.match(/^(.+?)-episode-(\d+)$/i);
    const trackAnime = fullTag.match(/data-track-anime=["']([^"']+)["']/i)?.[1]?.trim() || '';
    const epAttr = fullTag.match(/data-umami-event-episode_number=["'](\d+)["']/i)?.[1] || '';
    const malAttr = fullTag.match(/data-umami-event-mal_id=["'](\d+)["']/i)?.[1] || '';

    const animeSlug = trackAnime || epMatch?.[1] || '';
    const epNum = epAttr || (epMatch ? String(parseInt(epMatch[2], 10)) : '1');
    if (!animeSlug) continue;

    const itemId = `${animeSlug}__ep__${epNum}`;
    if (items.some((it) => it.id === itemId)) continue;

    const imgMatch = body.match(/<img[^>]+(?:src|data-src)=["']([^"']+)["']/i);
    let imageUrl = imgMatch?.[1] ? decodeHtmlEntities(imgMatch[1]).trim() : '';
    if (imageUrl.includes('item.poster')) imageUrl = '';
    if (imageUrl.startsWith('/')) imageUrl = `${getOkanimeOrigin()}${imageUrl}`;
    if (!/^https?:\/\//i.test(imageUrl)) continue;

    const stripRecentPrefixSuffix = (s: string) =>
      stripTags(decodeHtmlEntities(s))
        .replace(/^\d{1,2}:\d{2}\s+/, '')
        .replace(/\s*الحلقة\s*\d+.*$/i, '')
        .replace(/\s*مترجمة.*$/i, '')
        .trim();
    const h4Match = body.match(/<h4[^>]*>([\s\S]*?)<\/h4>/i)?.[1] || '';
    const imgAltMatch = body.match(/<img[^>]+alt=["']([^"']+)["']/i)?.[1] || '';
    const titleAttrMatch = body.match(/<a[^>]+title=["']([^"']+)["']/i)?.[1] || '';
    const rawCandidates = [h4Match, imgAltMatch, titleAttrMatch, animeSlug.replace(/-/g, ' ')]
      .map(stripRecentPrefixSuffix)
      .filter((cand) => cand && !isGarbageAnimeBadgeTitle(cand));
    const rawTitle = rawCandidates[0] || animeSlug.replace(/-/g, ' ');
    const cleanedCandidate = cleanAnimeTitle(rawTitle);
    const cleaned =
      cleanedCandidate && !isGarbageAnimeBadgeTitle(cleanedCandidate)
        ? cleanedCandidate
        : cleanAnimeTitle(animeSlug.replace(/-/g, ' ')) || animeSlug.replace(/-/g, ' ');
    const canonicalId = malAttr || animeSlug;

    items.push({
      _id: itemId,
      id: itemId,
      title: cleaned,
      episode: epNum,
      episodeNumber: epNum,
      mal_id: malAttr ? Number(malAttr) : undefined,
      okanimeSlug: animeSlug,
      imageUrl,
      posterUrl: imageUrl,
      thumbnailUrl: imageUrl,
      link: href.startsWith('http') ? href : `${getOkanimeOrigin()}${href.startsWith('/') ? href : `/${href}`}`,
      animeId: {
        _id: canonicalId,
        id: canonicalId,
        mal_id: malAttr ? Number(malAttr) : undefined,
        okanimeSlug: animeSlug,
        title: cleaned,
        titleAr: cleaned,
        posterUrl: imageUrl,
        thumbnailUrl: imageUrl,
        episodeLink: itemId,
      },
    });
  }

  if (items.length > 0) return items;

  const epCardRe = /<a\b[^>]*href=["']([^"']*\/episode\/([^"'/?#]+)[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = epCardRe.exec(cleanHtml)) !== null) {
    if (/sidebar-schedule/i.test(m[3])) continue;
    const href = decodeHtmlEntities(m[1]).trim();
    const epSlugFull = decodeURIComponent(m[2] || '').trim();
    if (!epSlugFull || items.length >= 36) continue;
    const epMatch = epSlugFull.match(/^(.+?)-episode-(\d+)$/i);
    if (!epMatch) continue;
    const animeSlug = epMatch[1];
    const epNum = String(parseInt(epMatch[2], 10));
    const itemId = `${animeSlug}__ep__${epNum}`;
    if (items.some((it) => it.id === itemId)) continue;

    const surrounding = cleanHtml.slice(Math.max(0, m.index - 500), Math.min(cleanHtml.length, m.index + m[0].length + 500));
    const imgMatch =
      m[3].match(/<img[^>]+(?:data-src|src)=["']([^"']+)["']/i) ||
      surrounding.match(/<img[^>]+(?:data-src|src)=["']([^"']+)["']/i);
    let imageUrl = imgMatch?.[1] ? decodeHtmlEntities(imgMatch[1]).trim() : '';
    if (imageUrl.includes('item.poster')) imageUrl = '';
    if (imageUrl.startsWith('/')) imageUrl = `${getOkanimeOrigin()}${imageUrl}`;
    if (!/^https?:\/\//i.test(imageUrl)) continue;

    const rawAnchorTitle = (stripTags(m[3]) || animeSlug.replace(/-/g, ' ')).replace(/^\d{1,2}:\d{2}\s+/, '').trim();
    const cleaned = cleanAnimeTitle(rawAnchorTitle) || cleanAnimeTitle(animeSlug.replace(/-/g, ' ')) || animeSlug;

    items.push({
      _id: itemId,
      id: itemId,
      title: cleaned,
      episode: epNum,
      episodeNumber: epNum,
      imageUrl,
      posterUrl: imageUrl,
      thumbnailUrl: imageUrl,
      link: href.startsWith('http') ? href : `${getOkanimeOrigin()}${href.startsWith('/') ? href : `/${href}`}`,
      animeId: {
        _id: animeSlug,
        title: cleaned,
        titleAr: cleaned,
        posterUrl: imageUrl,
        thumbnailUrl: imageUrl,
        episodeLink: itemId,
      },
    });
  }
  return items;
}

async function enrichRecentEpisodesPostersEdge(items: any[]): Promise<any[]> {
  if (!Array.isArray(items) || items.length === 0) return items;
  try {
    const directIds = Array.from(
      new Set(
        items
          .map((item) => Number(item?.anilistId || item?.animeId?.anilistId || 0))
          .filter((id) => Number.isFinite(id) && id > 0),
      ),
    ).slice(0, 50);

    const uniqueTitles: string[] = [];
    const titleToSearch = new Map<string, string>();
    for (const item of items) {
      const hasDirectId = Number(item?.anilistId || item?.animeId?.anilistId || 0) > 0;
      if (hasDirectId) continue;
      const rawTitle = String(item?.animeId?.title || item?.title || '').trim();
      const searchKey = normalizeConfusableLatin(cleanAnimeTitle(rawTitle) || rawTitle).trim();
      if (
        searchKey &&
        searchKey.toLowerCase() !== 'anime' &&
        !isGarbageAnimeBadgeTitle(rawTitle) &&
        !isGarbageAnimeBadgeTitle(searchKey) &&
        !titleToSearch.has(rawTitle)
      ) {
        titleToSearch.set(rawTitle, searchKey);
        if (!uniqueTitles.includes(searchKey) && uniqueTitles.length < 48) {
          uniqueTitles.push(searchKey);
        }
      }
    }
    if (directIds.length === 0 && uniqueTitles.length === 0) return items;

    const byIdPromise =
      directIds.length > 0
        ? queryAniListEdge(
            `query ($ids: [Int]) { Page(page: 1, perPage: 50) { media(id_in: $ids, type: ANIME, isAdult: false) {
              id idMal format countryOfOrigin seasonYear averageScore status genres
              title { english romaji }
              coverImage { extraLarge large }
            } } }`,
            { ids: directIds },
          ).catch(() => null)
        : Promise.resolve(null);

    const TITLE_CHUNK_SIZE = 16;
    const titleChunks: string[][] = [];
    for (let idx = 0; idx < uniqueTitles.length; idx += TITLE_CHUNK_SIZE) {
      titleChunks.push(uniqueTitles.slice(idx, idx + TITLE_CHUNK_SIZE));
    }

    const byTitleChunksPromise =
      titleChunks.length > 0
        ? Promise.all(
            titleChunks.map((chunk) => {
              const varDecls = chunk.map((_, i) => `$s${i}: String`).join(', ');
              const queryFields = chunk
                .map(
                  (_, i) => `q${i}: Page(page: 1, perPage: 3) {
                    media(search: $s${i}, type: ANIME, isAdult: false, sort: [SEARCH_MATCH, POPULARITY_DESC]) {
                      id idMal format countryOfOrigin seasonYear averageScore status genres
                      title { english romaji }
                      coverImage { extraLarge large }
                    }
                  }`,
                )
                .join('\n');
              const vars: Record<string, string> = {};
              chunk.forEach((t, i) => {
                vars[`s${i}`] = t;
              });
              return queryAniListEdge(`query (${varDecls}) { ${queryFields} }`, vars)
                .then((data) => ({ chunk, data }))
                .catch(() => ({ chunk, data: null }));
            }),
          )
        : Promise.resolve([] as { chunk: string[]; data: any }[]);

    const [idData, titleChunkResults] = await Promise.all([byIdPromise, byTitleChunksPromise]);

    const bestMatchById = new Map<number, any>();
    for (const m of (idData?.Page?.media || []) as any[]) {
      if (m?.id) bestMatchById.set(Number(m.id), m);
    }

    const bestMatchBySearch = new Map<string, any>();
    for (const { chunk, data } of titleChunkResults) {
      if (!data) continue;
      chunk.forEach((searchTitle, i) => {
        const list: any[] = Array.isArray(data[`q${i}`]?.media) ? data[`q${i}`].media : [];
        if (list.length === 0) return;
        const seasonHint = extractTargetSeasonNumberEdge(searchTitle);
        const wantsMovie = /\b(movie|film)\b/i.test(searchTitle);
        const scored = list
          .filter((cand) => cand && titlesShareRootEdge(searchTitle, cand))
          .sort(
            (a, b) =>
              scoreEdgeSearchMediaCandidate(b, searchTitle, 0, seasonHint > 1 ? seasonHint : 0, wantsMovie, 'ANIME') -
              scoreEdgeSearchMediaCandidate(a, searchTitle, 0, seasonHint > 1 ? seasonHint : 0, wantsMovie, 'ANIME'),
          );
        if (scored[0]) bestMatchBySearch.set(searchTitle, scored[0]);
      });
    }

    const normalizePosterEdge = (raw: unknown): string => {
      const s = String(raw || '').trim();
      if (!s || /^data:/i.test(s)) return '';
      const abs = s.startsWith('//') ? `https:${s}` : s;
      return abs.replace('/cover/medium/', '/cover/large/');
    };

    return items
      .map((item) => {
        const directId = Number(item?.anilistId || item?.animeId?.anilistId || 0);
        const rawTitle = String(item?.animeId?.title || item?.title || '').trim();
        const rawSlug = String(item?.okanimeSlug || item?.animeId?.okanimeSlug || item?.id || '').trim();
        if (isNonAnimeRecentTitle(rawTitle, rawSlug)) return null;

        const searchKey = titleToSearch.get(rawTitle) || '';
        const matched =
          (directId > 0 ? bestMatchById.get(directId) : null) ||
          (searchKey ? bestMatchBySearch.get(searchKey) : null);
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
        const rawHiResPoster = matched?.coverImage?.extraLarge || matched?.coverImage?.large || '';
        const hiResPoster = normalizePosterEdge(rawHiResPoster);
        const existingPoster =
          normalizePosterEdge(item.imageUrl) ||
          normalizePosterEdge(item.posterUrl) ||
          normalizePosterEdge(item.thumbnailUrl) ||
          normalizePosterEdge(typeof item.animeId === 'object' && item.animeId ? item.animeId.posterUrl || item.animeId.thumbnailUrl : '');

        if (!matched) {
          if (existingPoster && (!item.posterUrl || item.posterUrl !== existingPoster)) {
            const prevObj = typeof item.animeId === 'object' && item.animeId !== null ? item.animeId : null;
            return {
              ...item,
              imageUrl: existingPoster,
              posterUrl: existingPoster,
              thumbnailUrl: existingPoster,
              animeId: prevObj ? { ...prevObj, posterUrl: existingPoster, thumbnailUrl: existingPoster } : item.animeId,
            };
          }
          return item;
        }

        const resolvedMal = matched.idMal ? String(matched.idMal) : '';
        const canonicalId = resolvedMal || `al-${matched.id}`;
        const prevAnimeObj = typeof item.animeId === 'object' && item.animeId !== null ? item.animeId : null;
        const ratingVal = matched.averageScore ? Number((matched.averageScore / 10).toFixed(1)) : item.rating;
        const finalPoster = hiResPoster || existingPoster || '';
        return {
          ...item,
          mal_id: resolvedMal || item.mal_id,
          anilistId: matched.id || item.anilistId,
          countryOfOrigin: matched.countryOfOrigin || 'JP',
          rating: ratingVal,
          type: matched.format || item.type,
          year: matched.seasonYear || item.year,
          status: matched.status ? normalizeArabicStatus(matched.status) : item.status,
          imageUrl: finalPoster,
          posterUrl: finalPoster,
          thumbnailUrl: finalPoster,
          animeId: prevAnimeObj
            ? {
                ...prevAnimeObj,
                _id: canonicalId || prevAnimeObj._id,
                mal_id: resolvedMal || prevAnimeObj.mal_id,
                anilistId: matched.id || prevAnimeObj.anilistId,
                countryOfOrigin: matched.countryOfOrigin || 'JP',
                posterUrl: finalPoster,
                thumbnailUrl: finalPoster,
                rating: ratingVal,
                type: matched.format || prevAnimeObj.type,
              }
            : canonicalId || item.animeId,
        };
      })
      .filter(Boolean);
  } catch {
    return items;
  }
}

type EdgeRecentResult = {
  items: any[];
  source: 'primary' | 'stale-verified-arabic' | 'empty';
  verifiedArabic?: boolean;
  activeSources?: string[];
  stale?: boolean;
};

const lastVerifiedArabicRecentByPage = new Map<
  number,
  { items: any[]; activeSources: string[]; savedAt: number }
>();
const STALE_VERIFIED_RECENT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

function normalizeArabicRecentDedupKey(title: string, episode: string, anilistId?: number): string {
  const epNorm = String(episode || '1').replace(/^0+(?=\d)/, '').trim();
  if (anilistId && Number.isFinite(anilistId) && anilistId > 0) {
    return `al:${anilistId}:${epNorm}`;
  }
  const tNorm = normalizeConfusableLatin(cleanAnimeTitle(title) || title)
    .toLowerCase()
    .replace(/\b(?:season|part|cour)\s*1\b/gi, '')
    .replace(/(\d+)(?:st|nd|rd|th)\s*season/gi, 'season $1')
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return `${tNorm}:${epNorm}`;
}

async function fetchEdgeRecentEpisodesWithMeta(page = 1): Promise<EdgeRecentResult> {
  const mapEdgeRecent = (items: any[], fallbackSource: string) =>
    items
      .map((item) => {
        let cleanedTitle = cleanAnimeTitle(item.title) || '';
        if (!cleanedTitle || cleanedTitle.toLowerCase() === 'anime' || isGarbageAnimeBadgeTitle(cleanedTitle)) {
          try {
            const seg =
              decodeURIComponent(String(item.link || ''))
                .replace(/^https?:\/\/[^/]+/i, '')
                .split('/')
                .filter(Boolean)
                .pop() || '';
            const slugTitle = cleanAnimeTitle(
              seg.replace(/-(?:ep|episode)-?\d+.*$/i, '').replace(/-\d+$/i, '').replace(/[-_]+/g, ' ').trim(),
            );
            if (slugTitle && slugTitle.toLowerCase() !== 'anime' && !isGarbageAnimeBadgeTitle(slugTitle)) {
              cleanedTitle = slugTitle;
            }
          } catch {}
        }
        if (!cleanedTitle || cleanedTitle.toLowerCase() === 'anime' || isGarbageAnimeBadgeTitle(cleanedTitle)) {
          return null;
        }
        const discoveredFrom = String(item.source || fallbackSource || 'arabic');
        const anilistId = item.anilistId ? Number(item.anilistId) : undefined;
        const slugOrSearch = anilistId && anilistId > 0 ? `al-${anilistId}` : `search-${cleanedTitle}`;
        return {
          _id: item.id,
          id: item.id,
          title: cleanedTitle,
          episode: item.episode,
          episodeNumber: item.episode,
          imageUrl: item.imageUrl,
          posterUrl: item.imageUrl,
          thumbnailUrl: item.imageUrl,
          link: item.link,
          discoveredFrom,
          discoveredSources: [discoveredFrom],
          verifiedArabic: true,
          ...(anilistId && Number.isFinite(anilistId) && anilistId > 0 ? { anilistId } : {}),
          ...(item.publishedAt ? { publishedAt: item.publishedAt } : {}),
          animeId: {
            _id: slugOrSearch,
            ...(anilistId && Number.isFinite(anilistId) && anilistId > 0 ? { anilistId } : {}),
            title: cleanedTitle,
            titleAr: cleanedTitle,
            posterUrl: item.imageUrl,
            thumbnailUrl: item.imageUrl,
            episodeLink: item.id,
          },
        };
      })
      .filter(Boolean);

  const tryOkRecent = async (): Promise<any[]> => {
    if (!isSourceEnabled('okanime') || isSourceCircuitOpen('okanime')) return [];
    const okBase = getOkanimeOrigin();
    try {
      const url = page <= 1 ? `${okBase}/recently-uploaded-episodes` : `${okBase}/recently-uploaded-episodes?page=${page}`;
      const html = await fetchSiteHtml(url, 4800);
      const parsed = parseOkanimeRecentEpisodesHtml(html);
      if (parsed.length > 0) {
        return parsed.map((p: any) => ({
          ...p,
          discoveredFrom: 'okanime',
          discoveredSources: ['okanime'],
          verifiedArabic: true,
        }));
      }
    } catch {}
    return [];
  };

  const tryA4uRecent = async (): Promise<any[]> => {
    if (!isSourceEnabled('anime4up') || isSourceCircuitOpen('anime4up')) return [];
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const a4uRecent = await fetchAnime4upRecentEpisodesEdge(page);
        if (a4uRecent.length > 0) return mapEdgeRecent(a4uRecent, 'anime4up');
      } catch {}
    }
    return [];
  };

  const tryNestRecent = async (): Promise<any[]> => {
    if (!isSourceEnabled('animenest') || isSourceCircuitOpen('animenest')) return [];
    try {
      const nestRecent = await fetchAnimeNestRecentEpisodesEdge(page);
      if (nestRecent.length > 0) return mapEdgeRecent(nestRecent, 'animenest');
    } catch {}
    return [];
  };

  const tryTnaRecent = async (): Promise<any[]> => {
    if (!isSourceEnabled('animetna') || isSourceCircuitOpen('animetna')) return [];
    try {
      const tnaRecent = await fetchAnimeTnaRecentEpisodesEdge(page);
      if (tnaRecent.length > 0) return mapEdgeRecent(tnaRecent, 'animetna');
    } catch {}
    return [];
  };

  const tryShahiidRecent = async (): Promise<any[]> => {
    if (!isSourceEnabled('shahiid') || isSourceCircuitOpen('shahiid')) return [];
    try {
      const shahiidRecent = await fetchShahiidRecentEpisodesEdge(page);
      if (shahiidRecent.length > 0) return mapEdgeRecent(shahiidRecent, 'shahiid');
    } catch {}
    return [];
  };

  const tryRistoRecent = async (): Promise<any[]> => {
    if (!isSourceEnabled('ristoanime') || isSourceCircuitOpen('ristoanime')) return [];
    try {
      const rstRecent = await fetchRistoAnimeRecentEpisodesEdge(page);
      if (rstRecent.length > 0) return mapEdgeRecent(rstRecent, 'ristoanime');
    } catch {}
    return [];
  };

  const sourceProbes: Array<{ id: string; run: () => Promise<any[]> }> = [
    { id: 'animenest', run: tryNestRecent },
    { id: 'ristoanime', run: tryRistoRecent },
    { id: 'anime4up', run: tryA4uRecent },
    { id: 'animetna', run: tryTnaRecent },
    { id: 'shahiid', run: tryShahiidRecent },
    { id: 'okanime', run: tryOkRecent },
  ];

  // Prioritize by configured registry priority (lower number = higher reliability/priority)
  sourceProbes.sort(
    (a, b) => (getSourceConfig(a.id)?.priority ?? 50) - (getSourceConfig(b.id)?.priority ?? 50),
  );

  const settled = await Promise.all(
    sourceProbes.map(async (probe) => ({
      id: probe.id,
      items: await probe.run().catch(() => [] as any[]),
    })),
  );

  const activeSources = settled.filter((r) => r.items.length > 0).map((r) => r.id);

  // Merge and deduplicate across all responding Arabic sources while keeping source attribution
  const mergedMap = new Map<string, any>();
  const keyByTitleEp = new Map<string, string>();
  const mergedOrder: string[] = [];

  for (const res of settled) {
    for (const item of res.items) {
      if (!item) continue;
      const alKey = item.anilistId ? normalizeArabicRecentDedupKey(item.title, item.episode, item.anilistId) : '';
      const titleKey = normalizeArabicRecentDedupKey(item.title, item.episode);
      const existingKey =
        (alKey && mergedMap.has(alKey) ? alKey : '') ||
        (keyByTitleEp.has(titleKey) ? keyByTitleEp.get(titleKey)! : '') ||
        (mergedMap.has(titleKey) ? titleKey : '');

      if (existingKey && mergedMap.has(existingKey)) {
        const existing = mergedMap.get(existingKey);
        const srcSet = new Set<string>([
          ...(Array.isArray(existing.discoveredSources) ? existing.discoveredSources : [existing.discoveredFrom].filter(Boolean)),
          item.discoveredFrom || res.id,
        ]);
        existing.discoveredSources = Array.from(srcSet);
        if (!existing.anilistId && item.anilistId) {
          existing.anilistId = item.anilistId;
          if (existing.animeId && typeof existing.animeId === 'object') {
            existing.animeId.anilistId = item.anilistId;
            if (String(existing.animeId._id || '').startsWith('search-')) {
              existing.animeId._id = `al-${item.anilistId}`;
            }
          }
        }
        if (!existing.imageUrl && item.imageUrl) {
          existing.imageUrl = item.imageUrl;
          existing.posterUrl = item.imageUrl;
          existing.thumbnailUrl = item.imageUrl;
        }
        if (!existing.publishedAt && item.publishedAt) {
          existing.publishedAt = item.publishedAt;
        }
        continue;
      }

      const canonicalKey = alKey || titleKey;
      mergedMap.set(canonicalKey, item);
      keyByTitleEp.set(titleKey, canonicalKey);
      mergedOrder.push(canonicalKey);
    }
  }

  const mergedItems = mergedOrder.map((k) => mergedMap.get(k)).filter(Boolean);
  if (mergedItems.length > 0) {
    // Interleave slightly? Keep priority order (highest reliability source first) capped sensibly per page
    const enriched = await enrichRecentEpisodesPostersEdge(mergedItems.slice(0, 48));
    // Re-deduplicate after canonical MAL/AniList ID enrichment to catch alias duplicates across sources
    const finalMap = new Map<string, any>();
    const finalList: any[] = [];
    for (const item of enriched) {
      const epNorm = String(item.episodeNumber || item.episode || '1').replace(/^0+(?=\d)/, '').trim();
      const canonical =
        (item.mal_id ? `mal:${item.mal_id}:${epNorm}` : '') ||
        (item.anilistId ? `al:${item.anilistId}:${epNorm}` : '') ||
        normalizeArabicRecentDedupKey(item.title, epNorm);
      const prev = finalMap.get(canonical);
      if (prev) {
        const srcSet = new Set<string>([
          ...(Array.isArray(prev.discoveredSources) ? prev.discoveredSources : [prev.discoveredFrom].filter(Boolean)),
          ...(Array.isArray(item.discoveredSources) ? item.discoveredSources : [item.discoveredFrom].filter(Boolean)),
        ]);
        prev.discoveredSources = Array.from(srcSet);
        continue;
      }
      finalMap.set(canonical, item);
      finalList.push(item);
    }

    lastVerifiedArabicRecentByPage.set(page, {
      items: finalList,
      activeSources,
      savedAt: Date.now(),
    });
    return {
      items: finalList,
      source: 'primary',
      verifiedArabic: true,
      activeSources,
      stale: false,
    };
  }

  // Never fabricate "latest translated episodes" from AniList/Kitsu JP airing data alone.
  // Serve the last-known verified Arabic recent list if available; otherwise return empty.
  const stale = lastVerifiedArabicRecentByPage.get(page);
  if (stale && stale.items.length > 0 && Date.now() - stale.savedAt <= STALE_VERIFIED_RECENT_MAX_AGE_MS) {
    return {
      items: stale.items,
      source: 'stale-verified-arabic',
      verifiedArabic: true,
      activeSources: stale.activeSources,
      stale: true,
    };
  }

  return { items: [], source: 'empty', verifiedArabic: false, activeSources: [], stale: false };
}

async function fetchEdgeRecentEpisodesList(page = 1): Promise<any[]> {
  const res = await fetchEdgeRecentEpisodesWithMeta(page);
  return res.items;
}

export async function handleEdgeAnimeRecent(url: URL): Promise<Response> {
  const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);
  const { items: data, source, verifiedArabic = false, activeSources = [], stale = false } =
    await fetchEdgeRecentEpisodesWithMeta(page);
  if (data.length === 0) {
    return edgeJson(
      {
        success: false,
        hybridFallback: true,
        source,
        verifiedArabic: false,
        activeSources,
        stale: false,
        page,
        hasNext: false,
        hasPrev: page > 1,
        data: [],
      },
      200,
      { 'X-Hybrid-Fallback': '1', 'X-Skip-Edge-Cache': '1', 'Cache-Control': 'no-store' },
    );
  }
  const extraHeaders: Record<string, string> =
    source === 'stale-verified-arabic'
      ? { 'X-Skip-Edge-Cache': '1', 'Cache-Control': 'no-store', 'X-Stale-Verified-Arabic': '1' }
      : {};
  return edgeJson(
    {
      success: true,
      source,
      verifiedArabic,
      activeSources,
      stale,
      page,
      hasNext: data.length >= 10,
      hasPrev: page > 1,
      data,
    },
    200,
    extraHeaders,
  );
}

export async function handleEdgeAnimeGenres(): Promise<Response> {
  return edgeJson({
    success: true,
    data: GENRE_TAXONOMY.map((g) => ({ mal_id: g.mal_id, name: g.name, nameAr: g.nameAr })),
  });
}

export async function handleEdgeAnimeSearch(url: URL, metaCreds?: EdgeMetaCredentials): Promise<Response> {
  const q = (url.searchParams.get('q') || '').trim();
  const genresParam = (url.searchParams.get('genres') || '').trim();
  const minScoreRaw = parseFloat(url.searchParams.get('min_score') || '0');
  const statusParam = (url.searchParams.get('status') || '').toLowerCase().trim();
  const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);
  const orderBy = (url.searchParams.get('order_by') || '').toLowerCase();
  const sort = (url.searchParams.get('sort') || 'desc').toLowerCase();
  const yearNum = parseInt(url.searchParams.get('year') || '0', 10) || 0;

  const genreTokens = genresParam ? genresParam.split(',').map((t) => t.trim()).filter(Boolean) : [];
  const splitGenres = splitAniListGenresAndTags(genreTokens);

  let aniSort = q ? 'SEARCH_MATCH' : 'POPULARITY_DESC';
  if (orderBy === 'score') aniSort = sort === 'asc' ? 'SCORE' : 'SCORE_DESC';
  else if (orderBy === 'popularity') aniSort = sort === 'asc' ? 'POPULARITY' : 'POPULARITY_DESC';
  else if (orderBy === 'start_date') aniSort = sort === 'asc' ? 'START_DATE' : 'START_DATE_DESC';
  else if (orderBy === 'title') aniSort = sort === 'asc' ? 'TITLE_ROMAJI' : 'TITLE_ROMAJI_DESC';

  const statusMap: Record<string, string> = {
    airing: 'RELEASING',
    releasing: 'RELEASING',
    complete: 'FINISHED',
    finished: 'FINISHED',
    upcoming: 'NOT_YET_RELEASED',
  };

  try {
    const vars: Record<string, any> = { page, sort: [aniSort] };
    if (q) vars.search = q;
    if (splitGenres.genreIn.length > 0) vars.genre_in = splitGenres.genreIn;
    if (splitGenres.tagIn.length > 0) vars.tag_in = splitGenres.tagIn;
    if (minScoreRaw > 0) vars.averageScore_greater = Math.round(minScoreRaw * 10);
    if (statusMap[statusParam]) vars.status = statusMap[statusParam];
    if (yearNum > 1970) vars.seasonYear = yearNum;

    const aniData = await queryAniListEdge(
      `query ($page: Int, $search: String, $genre_in: [String], $tag_in: [String], $averageScore_greater: Int, $status: MediaStatus, $seasonYear: Int, $sort: [MediaSort]) {
        Page(page: $page, perPage: 28) {
          pageInfo { hasNextPage currentPage }
          media(type: ANIME, isAdult: false, ${q ? '' : 'format_not: MUSIC,'} search: $search, genre_in: $genre_in, tag_in: $tag_in, averageScore_greater: $averageScore_greater, status: $status, seasonYear: $seasonYear, sort: $sort) {
            ${EDGE_CARD_FRAGMENT}
          }
        }
      }`,
      vars,
    );
    const rawList: any[] = aniData?.Page?.media || [];
    const list = q ? rawList.filter((m) => String(m?.format || '').toUpperCase() !== 'MUSIC') : rawList.filter(isCleanEdgeAnimeNode);
    if (list.length > 0 || !q) {
      return edgeJson({
        success: true,
        source: 'anilist',
        data: list.map(mapAniListCardEdge),
        pagination: {
          has_next_page: Boolean(aniData?.Page?.pageInfo?.hasNextPage),
          current_page: aniData?.Page?.pageInfo?.currentPage || page,
        },
      });
    }
  } catch {}

  if (q && metaCreds?.malClientId) {
    const malItems = await searchMalAnimeEdge(q, metaCreds, 24, (page - 1) * 24).catch(() => []);
    if (malItems.length > 0) {
      return edgeJson({
        success: true,
        source: 'mal-official',
        data: malItems.map(mapMalNodeToCardEdge),
        pagination: { has_next_page: malItems.length >= 24, current_page: page },
      });
    }
  }

  if (q) {
    try {
      const kitRes = await fetchEdgeTimeout(
        `https://kitsu.io/api/edge/anime?filter[text]=${encodeURIComponent(q)}&page[limit]=20`,
        { headers: { 'User-Agent': EDGE_API_UA, Accept: 'application/vnd.api+json' } },
        4000,
      );
      if (kitRes.ok) {
        const kitJson: any = await kitRes.json();
        const items: any[] = Array.isArray(kitJson?.data) ? kitJson.data : [];
        if (items.length > 0) {
          const mapped = items
            .map((it) => mapKitsuToEdgeMedia(it))
            .filter(Boolean)
            .map((m) => mapAniListCardEdge(m));
          return edgeJson({
            success: true,
            data: mapped,
            pagination: { has_next_page: false, current_page: page },
          });
        }
      }
    } catch {}
  }

  return edgeJson(
    {
      success: false,
      hybridFallback: true,
      data: [],
      pagination: { has_next_page: false, current_page: page },
    },
    200,
    { 'X-Hybrid-Fallback': '1' },
  );
}

async function fetchJikanEdgeList(_jikanUrl: string): Promise<{ items: any[]; hasNext: boolean }> {
  return { items: [], hasNext: false };
}

async function fetchKitsuEdgeList(kitsuUrl: string): Promise<{ items: any[]; hasNext: boolean }> {
  try {
    const res = await fetchEdgeTimeout(
      kitsuUrl,
      { headers: { 'User-Agent': EDGE_API_UA, Accept: 'application/vnd.api+json' } },
      4500,
    );
    if (!res.ok) return { items: [], hasNext: false };
    const json: any = await res.json();
    const raw: any[] = Array.isArray(json?.data) ? json.data : [];
    const items = raw
      .map((k) => mapKitsuToEdgeMedia(k))
      .filter(Boolean)
      .map((m) => mapAniListCardEdge(m));
    return {
      items,
      hasNext: Boolean(json?.links?.next),
    };
  } catch {
    return { items: [], hasNext: false };
  }
}

export async function handleEdgeAnimeSeason(url: URL, metaCreds?: EdgeMetaCredentials): Promise<Response> {
  const rawSeason = (url.searchParams.get('season') || '').trim().toLowerCase();
  const rawYear = parseInt(url.searchParams.get('year') || '0', 10) || 0;
  const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);

  if (rawSeason === 'upcoming') {
    try {
      const vars: Record<string, any> = { page };
      const hasYear = rawYear > 1970;
      if (hasYear) vars.year = rawYear;
      const aniData = await queryAniListEdge(
        hasYear
          ? `query ($page: Int, $year: Int) {
              Page(page: $page, perPage: 40) {
                pageInfo { hasNextPage }
                media(type: ANIME, status: NOT_YET_RELEASED, seasonYear: $year, format_not: MUSIC, sort: [POPULARITY_DESC, START_DATE], isAdult: false) {
                  ${EDGE_CARD_FRAGMENT}
                }
              }
            }`
          : `query ($page: Int) {
              Page(page: $page, perPage: 40) {
                pageInfo { hasNextPage }
                media(type: ANIME, status: NOT_YET_RELEASED, format_not: MUSIC, sort: [POPULARITY_DESC, START_DATE], isAdult: false) {
                  ${EDGE_CARD_FRAGMENT}
                }
              }
            }`,
        vars,
      );
      let list: any[] = (aniData?.Page?.media || []).filter(isCleanEdgeAnimeNode);
      if (list.length === 0 && hasYear) {
        const rangeData = await queryAniListEdge(
          `query ($page: Int, $start: FuzzyDateInt, $end: FuzzyDateInt) {
            Page(page: $page, perPage: 40) {
              pageInfo { hasNextPage }
              media(type: ANIME, startDate_greater: $start, startDate_lesser: $end, format_not: MUSIC, sort: [POPULARITY_DESC, START_DATE], isAdult: false) {
                ${EDGE_CARD_FRAGMENT}
              }
            }
          }`,
          { page, start: rawYear * 10000, end: (rawYear + 1) * 10000 },
        ).catch(() => null);
        list = (rangeData?.Page?.media || []).filter(isCleanEdgeAnimeNode);
        if (list.length > 0) {
          return edgeJson({
            success: true,
            source: 'anilist-upcoming-range',
            page,
            hasNext: Boolean(rangeData?.Page?.pageInfo?.hasNextPage),
            data: list.map(mapAniListCardEdge),
          });
        }
      }
      if (list.length > 0) {
        return edgeJson({
          success: true,
          source: 'anilist-upcoming',
          page,
          hasNext: Boolean(aniData?.Page?.pageInfo?.hasNextPage),
          data: list.map(mapAniListCardEdge),
        });
      }
    } catch {}

    if (metaCreds?.malClientId && rawYear === 0) {
      const malUpcoming = (await fetchMalRankingEdge('upcoming', 40, metaCreds, (page - 1) * 40).catch(() => []))
        .filter(isCleanEdgeAnimeNode);
      if (malUpcoming.length > 0) {
        return edgeJson({
          success: true,
          source: 'mal-upcoming',
          page,
          hasNext: malUpcoming.length >= 30,
          data: malUpcoming.map(mapMalNodeToCardEdge),
        });
      }
    }

    const jikanUp = await fetchJikanEdgeList(
      `https://api.jikan.moe/v4/seasons/upcoming?page=${page}&limit=25&sfw=true`,
    );
    if (jikanUp.items.length > 0) {
      const filtered = jikanUp.items
        .filter(isCleanEdgeAnimeNode)
        .filter((x: any) => (rawYear > 1970 ? Number(x?.releaseYear || x?.year || 0) === rawYear : true));
      if (filtered.length > 0) {
        return edgeJson({
          success: true,
          source: 'jikan-upcoming',
          page,
          hasNext: jikanUp.hasNext,
          data: filtered,
        });
      }
    }

    const kitsuOffset = (page - 1) * 20;
    const kitsuYearFilter = rawYear > 1970 ? `&filter[seasonYear]=${rawYear}` : '';
    const kitsuUp = await fetchKitsuEdgeList(
      `https://kitsu.io/api/edge/anime?filter[status]=upcoming${kitsuYearFilter}&sort=-userCount&page[limit]=20&page[offset]=${kitsuOffset}`,
    );
    const kitsuUpClean = kitsuUp.items.filter(isCleanEdgeAnimeNode);
    if (kitsuUpClean.length > 0) {
      return edgeJson({
        success: true,
        source: 'kitsu-upcoming',
        page,
        hasNext: kitsuUp.hasNext,
        data: kitsuUpClean,
      });
    }

    return edgeJson({ success: true, source: 'empty-upcoming', page, hasNext: false, data: [] });
  }

  const win = getEdgeSeasonWindow(rawSeason === 'auto' || rawSeason === 'now' ? '' : rawSeason, rawYear);
  const seasonLower = String(win.season || '').toLowerCase();

  try {
    const aniData = await queryAniListEdge(
      `query ($page: Int, $season: MediaSeason, $year: Int) {
        Page(page: $page, perPage: 44) {
          pageInfo { hasNextPage }
          media(type: ANIME, season: $season, seasonYear: $year, format_not: MUSIC, sort: [POPULARITY_DESC, SCORE_DESC], isAdult: false) {
            ${EDGE_CARD_FRAGMENT}
          }
        }
      }`,
      { page, season: win.season, year: win.year },
    );
    const list: any[] = (aniData?.Page?.media || []).filter(isCleanEdgeAnimeNode);
    if (list.length > 0) {
      return edgeJson({
        success: true,
        source: 'anilist',
        page,
        hasNext: Boolean(aniData?.Page?.pageInfo?.hasNextPage),
        data: list.map(mapAniListCardEdge),
      });
    }
  } catch {}

  if (metaCreds?.malClientId) {
    const malSeason = await fetchMalSeasonEdge(win.year, win.season, 50, metaCreds, (page - 1) * 50).catch(() => []);
    const strictMal = malSeason.filter((n) => {
      if (!isCleanEdgeAnimeNode(n)) return false;
      const startY = Number(n?.start_season?.year || String(n?.start_date || '').slice(0, 4) || 0);
      const startS = String(n?.start_season?.season || '').toLowerCase();
      return startY === win.year && (!startS || startS === seasonLower);
    });
    if (strictMal.length > 0) {
      return edgeJson({
        success: true,
        source: 'mal-official',
        page,
        hasNext: malSeason.length >= 45,
        data: strictMal.map(mapMalNodeToCardEdge),
      });
    }
  }

  const jikanUrl =
    rawSeason && rawSeason !== 'auto' && rawSeason !== 'now'
      ? `https://api.jikan.moe/v4/seasons/${win.year}/${seasonLower}?page=${page}&limit=25&sfw=true`
      : `https://api.jikan.moe/v4/seasons/now?page=${page}&limit=25&sfw=true`;
  const jikanFb = await fetchJikanEdgeList(jikanUrl);
  const jikanStrict = jikanFb.items.filter((it: any) => {
    if (!isCleanEdgeAnimeNode(it)) return false;
    const yr = Number(it?.releaseYear || it?.year || 0);
    return !yr || yr === win.year;
  });
  if (jikanStrict.length > 0) {
    return edgeJson({
      success: true,
      source: 'jikan-fallback',
      page,
      hasNext: jikanFb.hasNext,
      data: jikanStrict,
    });
  }
  const kitsuOffset = (page - 1) * 20;
  const kitsuFb = await fetchKitsuEdgeList(
    `https://kitsu.io/api/edge/anime?filter[season]=${seasonLower}&filter[seasonYear]=${win.year}&sort=-userCount&page[limit]=20&page[offset]=${kitsuOffset}`,
  );
  const kitsuClean = kitsuFb.items.filter(isCleanEdgeAnimeNode);
  if (kitsuClean.length > 0) {
    return edgeJson({
      success: true,
      source: 'kitsu-fallback',
      page,
      hasNext: kitsuFb.hasNext,
      data: kitsuClean,
    });
  }

  return edgeJson({ success: false, hybridFallback: true, page, hasNext: false, data: [] }, 200, { 'X-Hybrid-Fallback': '1' });
}

export async function handleEdgeAnimeCollection(
  kind: 'top' | 'movies' | 'dubbed',
  url: URL,
  metaCreds?: EdgeMetaCredentials,
): Promise<Response> {
  const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);
  if (kind === 'dubbed') {
    const search = (url.searchParams.get('q') || url.searchParams.get('search') || '').trim();
    const res = await fetchCombinedDubbedCatalogEdge(page, search).catch(() => ({ items: [], hasNext: false }));
    return edgeJson({
      success: res.items.length > 0,
      page,
      hasNext: res.hasNext,
      hasPrev: page > 1,
      data: res.items,
    });
  }
  try {
    const aniData = await queryAniListEdge(
      kind === 'movies'
        ? `query ($p: Int) { Page(page: $p, perPage: 32) { pageInfo { hasNextPage } media(type: ANIME, format: MOVIE, sort: [SCORE_DESC, POPULARITY_DESC], isAdult: false) { ${EDGE_CARD_FRAGMENT} } } }`
        : `query ($p: Int) { Page(page: $p, perPage: 32) { pageInfo { hasNextPage } media(type: ANIME, format_not: MUSIC, sort: [SCORE_DESC, POPULARITY_DESC], isAdult: false) { ${EDGE_CARD_FRAGMENT} } } }`,
      { p: page },
    );
    const list: any[] = (aniData?.Page?.media || []).filter(isCleanEdgeAnimeNode);
    if (list.length > 0) {
      return edgeJson({
        success: true,
        source: 'anilist',
        page,
        hasNext: Boolean(aniData?.Page?.pageInfo?.hasNextPage),
        hasPrev: page > 1,
        data: list.map(mapAniListCardEdge),
      });
    }
  } catch {}

  if (metaCreds?.malClientId) {
    const malList = (await fetchMalRankingEdge(
      kind === 'movies' ? 'movie' : 'all',
      32,
      metaCreds,
      (page - 1) * 32,
    ).catch(() => [])).filter(isCleanEdgeAnimeNode);
    if (malList.length > 0) {
      return edgeJson({
        success: true,
        source: 'mal-official',
        page,
        hasNext: malList.length >= 24,
        hasPrev: page > 1,
        data: malList.map(mapMalNodeToCardEdge),
      });
    }
  }

  const jikanUrl =
    kind === 'movies'
      ? `https://api.jikan.moe/v4/top/anime?type=movie&page=${page}&limit=25&sfw=true`
      : `https://api.jikan.moe/v4/top/anime?page=${page}&limit=25&sfw=true`;
  const jikanFb = await fetchJikanEdgeList(jikanUrl);
  const jikanClean = jikanFb.items.filter(isCleanEdgeAnimeNode);
  if (jikanClean.length > 0) {
    return edgeJson({
      success: true,
      source: 'jikan-fallback',
      page,
      hasNext: jikanFb.hasNext,
      hasPrev: page > 1,
      data: jikanClean,
    });
  }
  const offset = (page - 1) * 20;
  const kitsuUrl =
    kind === 'movies'
      ? `https://kitsu.io/api/edge/anime?filter[subtype]=movie&sort=-averageRating&page[limit]=20&page[offset]=${offset}`
      : `https://kitsu.io/api/edge/anime?sort=-averageRating&page[limit]=20&page[offset]=${offset}`;
  const kitsuFb = await fetchKitsuEdgeList(kitsuUrl);
  const kitsuClean = kitsuFb.items.filter(isCleanEdgeAnimeNode);
  if (kitsuClean.length > 0) {
    return edgeJson({
      success: true,
      source: 'kitsu-fallback',
      page,
      hasNext: kitsuFb.hasNext,
      hasPrev: page > 1,
      data: kitsuClean,
    });
  }

  return edgeJson(
    { success: false, hybridFallback: true, page, hasNext: false, hasPrev: page > 1, data: [] },
    200,
    { 'X-Hybrid-Fallback': '1' },
  );
}

async function fetchEdgeScheduleForDayWithMeta(dayParam: string): Promise<{ items: any[]; source: 'anilist' | 'jikan-fallback' | 'kitsu-fallback' | 'empty' }> {
  const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const day = days.includes(dayParam.toLowerCase()) ? dayParam.toLowerCase() : days[new Date().getDay()];
  try {
    const aniData = await queryAniListEdge(
      `query {
        Page(page: 1, perPage: 50) {
          airingSchedules(notYetAired: true, sort: TIME) {
            airingAt
            episode
            media {
              ${EDGE_CARD_FRAGMENT}
            }
          }
        }
      }`,
      {},
    );
    const schedules: any[] = aniData?.Page?.airingSchedules || [];
    const matched = schedules
      .filter((s) => s?.media && !s.media.isAdult && isCleanEdgeAnimeNode(s.media))
      .filter((s) => {
        const d = new Date(Number(s.airingAt || 0) * 1000);
        return days[d.getUTCDay()] === day;
      })
      .map((s) => {
        const card = mapAniListCardEdge(s.media);
        const dt = new Date(Number(s.airingAt || 0) * 1000);
        const jstDt = new Date(dt.getTime() + 9 * 3600 * 1000);
        const hh = String(jstDt.getUTCHours()).padStart(2, '0');
        const mm = String(jstDt.getUTCMinutes()).padStart(2, '0');
        return {
          ...card,
          images: { jpg: { large_image_url: card.posterUrl, image_url: card.posterUrl } },
          score: card.rating,
          episodes: card.episodesCount || s.episode || undefined,
          year: Number(card.releaseYear) || new Date().getFullYear(),
          broadcast: { time: `${hh}:${mm}`, day },
          genres: card.genres.map((g: string) => ({ name: g })),
        };
      });
    if (matched.length > 0) return { items: matched, source: 'anilist' };
  } catch {}

  if (Date.now() >= jikanBlockedUntil) {
    try {
      const res = await fetchEdgeTimeout(
        `https://api.jikan.moe/v4/schedules?filter=${encodeURIComponent(day)}&limit=24&sfw=true`,
        { headers: { 'User-Agent': EDGE_API_UA, Accept: 'application/json' } },
        2800,
      );
      if (res.status === 403 || res.status === 429 || res.status >= 500) {
        jikanBlockedUntil = Date.now() + EDGE_PROVIDER_COOLDOWN_MS;
      } else if (res.ok) {
        const json: any = await res.json();
        const raw: any[] = Array.isArray(json?.data) ? json.data : [];
        const mapped = raw
          .map((j) => {
            const media = mapJikanToEdgeMedia(j);
            if (!media || !isCleanEdgeAnimeNode(media)) return null;
            const card = mapAniListCardEdge(media);
            return {
              ...card,
              images: j.images || { jpg: { large_image_url: card.posterUrl, image_url: card.posterUrl } },
              score: card.rating,
              episodes: card.episodesCount || j.episodes || undefined,
              year: Number(card.releaseYear) || new Date().getFullYear(),
              broadcast: { time: j.broadcast?.time || '00:00', day },
              genres: card.genres.map((g: string) => ({ name: g })),
            };
          })
          .filter(Boolean);
        if (mapped.length > 0) return { items: mapped, source: 'jikan-fallback' };
      }
    } catch {
      jikanBlockedUntil = Date.now() + EDGE_PROVIDER_COOLDOWN_MS;
    }
  }

  const kitsuSched = await fetchKitsuEdgeList(
    'https://kitsu.io/api/edge/anime?filter[status]=current&sort=-userCount&page[limit]=20',
  );
  const cleanKitsuSched = kitsuSched.items.filter(isCleanEdgeAnimeNode);
  if (cleanKitsuSched.length > 0) {
    return {
      source: 'kitsu-fallback',
      items: cleanKitsuSched.slice(0, 16).map((card: any) => ({
        ...card,
        images: { jpg: { large_image_url: card.posterUrl, image_url: card.posterUrl } },
        score: card.rating,
        episodes: card.episodesCount || undefined,
        year: Number(card.releaseYear) || new Date().getFullYear(),
        broadcast: { time: '00:00', day },
        genres: (Array.isArray(card.genres) ? card.genres : []).map((g: string) => ({ name: g })),
      })),
    };
  }

  return { items: [], source: 'empty' };
}

async function fetchEdgeScheduleForDay(dayParam: string): Promise<any[]> {
  return (await fetchEdgeScheduleForDayWithMeta(dayParam)).items;
}

export async function handleEdgeAnimeSchedule(url: URL): Promise<Response> {
  const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const day = (url.searchParams.get('day') || days[new Date().getDay()]).toLowerCase();
  const res = await fetchEdgeScheduleForDayWithMeta(day);
  if (res.items.length === 0) {
    return edgeJson({ success: false, hybridFallback: true, source: res.source, data: [] }, 200, { 'X-Hybrid-Fallback': '1' });
  }
  return edgeJson({ success: true, source: res.source, data: res.items });
}

export async function handleEdgeDashboard(url: URL, metaCreds?: EdgeMetaCredentials): Promise<Response> {
  const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const userDay = (url.searchParams.get('day') || '').toLowerCase();
  const currentDay = days.includes(userDay) ? userDay : days[new Date().getDay()];
  const excludeRecent = url.searchParams.get('excludeRecent') === '1' || url.searchParams.get('excludeRecent') === 'true';
  const requestedSeason = (url.searchParams.get('season') || 'auto').toLowerCase();
  const sliderMode = (url.searchParams.get('sliderMode') || 'best_season').toLowerCase();
  const win = getEdgeSeasonWindow(
    ['winter', 'spring', 'summer', 'fall'].includes(requestedSeason) ? requestedSeason : '',
    new Date().getFullYear(),
  );

  const sliderSort =
    sliderMode === 'all_time_best'
      ? '[SCORE_DESC, POPULARITY_DESC]'
      : sliderMode === 'classic_historical'
      ? '[POPULARITY_DESC, SCORE_DESC]'
      : sliderMode === 'trending_season'
      ? '[TRENDING_DESC, POPULARITY_DESC]'
      : '[SCORE_DESC, POPULARITY_DESC]';
  const sliderFilter =
    sliderMode === 'all_time_best'
      ? 'type: ANIME, format_not: MUSIC, isAdult: false'
      : sliderMode === 'classic_historical'
      ? 'type: ANIME, endDate_lesser: 20160101, format_not: MUSIC, isAdult: false'
      : `type: ANIME, season: ${win.season}, seasonYear: ${win.year}, format_not: MUSIC, isAdult: false`;

  const [aniBundle, recentRes, schedule, dubbedBundle] = await Promise.all([
    queryAniListEdge(
      `query ($season: MediaSeason, $year: Int) {
        slider: Page(page: 1, perPage: 14) {
          media(${sliderFilter}, sort: ${sliderSort}) { ${EDGE_CARD_FRAGMENT} }
        }
        trending: Page(page: 1, perPage: 20) {
          media(type: ANIME, format_not: MUSIC, sort: [TRENDING_DESC, POPULARITY_DESC], isAdult: false) { ${EDGE_CARD_FRAGMENT} }
        }
        season: Page(page: 1, perPage: 24) {
          media(type: ANIME, season: $season, seasonYear: $year, format_not: MUSIC, sort: [POPULARITY_DESC, SCORE_DESC], isAdult: false) { ${EDGE_CARD_FRAGMENT} }
        }
        movies: Page(page: 1, perPage: 18) {
          media(type: ANIME, format: MOVIE, sort: [SCORE_DESC, POPULARITY_DESC], isAdult: false) { ${EDGE_CARD_FRAGMENT} }
        }
        topAnime: Page(page: 1, perPage: 18) {
          media(type: ANIME, format_not: MUSIC, sort: [SCORE_DESC, POPULARITY_DESC], isAdult: false) { ${EDGE_CARD_FRAGMENT} }
        }
      }`,
      { season: win.season, year: win.year },
    ).catch(() => null),
    excludeRecent
      ? Promise.resolve({ items: [] as any[], source: 'primary' as const })
      : fetchEdgeRecentEpisodesWithMeta(1).catch(() => ({ items: [] as any[], source: 'empty' as const })),
    fetchEdgeScheduleForDay(currentDay).catch(() => []),
    fetchCombinedDubbedCatalogEdge(1, '').catch(() => ({ items: [], hasNext: false })),
  ]);
  const recentEpisodes = recentRes.items;
  const recentFallbackHeaders: Record<string, string> =
    !excludeRecent && (recentRes.source === 'stale-verified-arabic' || recentRes.source === 'empty')
      ? { 'X-Skip-Edge-Cache': '1', 'Cache-Control': 'no-store' }
      : {};

  let top5 = (aniBundle?.slider?.media || []).filter(isCleanEdgeAnimeNode).slice(0, 12).map(mapAniListCardEdge);
  let popular = (aniBundle?.trending?.media || []).filter(isCleanEdgeAnimeNode).slice(0, 14).map((m: any) => ({
    ...mapAniListCardEdge(m),
    isDailyTrending: true,
  }));
  let currentSeason = (aniBundle?.season?.media || []).filter(isCleanEdgeAnimeNode).map(mapAniListCardEdge);
  let movies = (aniBundle?.movies?.media || []).filter(isCleanEdgeAnimeNode).map(mapAniListCardEdge);
  let topAnime = (aniBundle?.topAnime?.media || []).filter(isCleanEdgeAnimeNode).map(mapAniListCardEdge);
  const dubbedAnime = (dubbedBundle?.items || []).slice(0, 18);

  let usedMalDashboard = false;
  if (!aniBundle) {
    const sLow = win.season.toLowerCase();
    let malPopular: any[] = [];
    let malStrictSeasonCards: any[] = [];
    let malClassicCards: any[] = [];
    if (metaCreds?.malClientId) {
      const [malSeason, malByPop, malTop, malMovies] = await Promise.all([
        fetchMalSeasonEdge(win.year, win.season, 50, metaCreds).catch(() => []),
        sliderMode === 'classic_historical'
          ? fetchMalRankingEdge('bypopularity', 50, metaCreds).catch(() => [])
          : fetchMalRankingEdge('bypopularity', 30, metaCreds).catch(() => []),
        fetchMalRankingEdge('all', 24, metaCreds).catch(() => []),
        fetchMalRankingEdge('movie', 20, metaCreds).catch(() => []),
      ]);
      const strictSeasonNodes = malSeason.filter((n) => {
        if (!isCleanEdgeAnimeNode(n)) return false;
        const startY = Number(n?.start_season?.year || (String(n?.start_date || '').slice(0, 4) || 0));
        const startS = String(n?.start_season?.season || '').toLowerCase();
        return startY === win.year && (!startS || startS === sLow);
      });
      if (strictSeasonNodes.length > 0) {
        const sortedByPop = [...strictSeasonNodes].sort(
          (a, b) =>
            (Number(a?.popularity) || 999999) - (Number(b?.popularity) || 999999) ||
            (Number(b?.mean) || 0) - (Number(a?.mean) || 0),
        );
        malStrictSeasonCards =
          sliderMode === 'best_season'
            ? [...strictSeasonNodes]
                .sort(
                  (a, b) =>
                    (Number(b?.mean) || 0) - (Number(a?.mean) || 0) ||
                    (Number(a?.popularity) || 999999) - (Number(b?.popularity) || 999999),
                )
                .map(mapMalNodeToCardEdge)
            : sortedByPop.map(mapMalNodeToCardEdge);
        currentSeason = sortedByPop.map(mapMalNodeToCardEdge);
        // Trending today fallback prefers active current-season popular titles instead of 1990s continuing series
        malPopular = sortedByPop.slice(0, 14).map(mapMalNodeToCardEdge);
      } else if (malSeason.length > 0) {
        const recentClean = malSeason.filter(
          (n) => isCleanEdgeAnimeNode(n) && Number(n?.start_season?.year || 0) >= win.year,
        );
        currentSeason = recentClean.map(mapMalNodeToCardEdge);
        if (currentSeason.length > 0) malPopular = currentSeason.slice(0, 14);
      }
      if (malPopular.length === 0 && malByPop.length > 0) {
        malPopular = malByPop
          .filter((n) => isCleanEdgeAnimeNode(n) && Number(n?.start_season?.year || 0) >= win.year - 1)
          .slice(0, 14)
          .map(mapMalNodeToCardEdge);
      }
      const cleanMalTop = malTop.filter(isCleanEdgeAnimeNode);
      const cleanMalMovies = malMovies.filter(isCleanEdgeAnimeNode);
      if (cleanMalTop.length > 0) topAnime = cleanMalTop.map(mapMalNodeToCardEdge);
      if (cleanMalMovies.length > 0) movies = cleanMalMovies.map(mapMalNodeToCardEdge);
      if (sliderMode === 'classic_historical') {
        malClassicCards = [...malByPop, ...cleanMalTop]
          .filter((n) => {
            if (!isCleanEdgeAnimeNode(n)) return false;
            const sy = Number(n?.start_season?.year || String(n?.start_date || '').slice(0, 4) || 0);
            const ey = Number(String(n?.end_date || '').slice(0, 4) || 0);
            return sy > 1960 && sy <= 2014 && (ey === 0 ? sy <= 2012 : ey <= 2015);
          })
          .filter((n, idx, arr) => arr.findIndex((x) => x.id === n.id) === idx)
          .sort((a, b) => (Number(a?.popularity) || 999999) - (Number(b?.popularity) || 999999))
          .slice(0, 12)
          .map(mapMalNodeToCardEdge);
      }
      usedMalDashboard = currentSeason.length > 0 || topAnime.length > 0 || movies.length > 0 || malPopular.length > 0;
    }

    if (currentSeason.length === 0 || topAnime.length === 0 || movies.length === 0) {
      const [fbSeason, fbTop, fbMovies] = await Promise.all([
        currentSeason.length === 0
          ? fetchJikanEdgeList(`https://api.jikan.moe/v4/seasons/${win.year}/${sLow}?limit=20&sfw=true`)
          : Promise.resolve({ items: currentSeason, hasNext: false }),
        topAnime.length === 0
          ? fetchJikanEdgeList('https://api.jikan.moe/v4/top/anime?limit=18&sfw=true')
          : Promise.resolve({ items: topAnime, hasNext: false }),
        movies.length === 0
          ? fetchJikanEdgeList('https://api.jikan.moe/v4/top/anime?type=movie&limit=16&sfw=true')
          : Promise.resolve({ items: movies, hasNext: false }),
      ]);
      if (currentSeason.length === 0) {
        currentSeason = fbSeason.items.filter((it: any) => {
          if (!isCleanEdgeAnimeNode(it)) return false;
          const yr = Number(it?.releaseYear || it?.year || 0);
          return !yr || yr === win.year;
        });
      }
      if (topAnime.length === 0) topAnime = fbTop.items.filter(isCleanEdgeAnimeNode);
      if (movies.length === 0) movies = fbMovies.items.filter(isCleanEdgeAnimeNode);
    }

    let kitsuPopular: any[] = malPopular;
    let kitsuSlider: any[] = [];
    if (
      currentSeason.length === 0 ||
      topAnime.length === 0 ||
      movies.length === 0 ||
      kitsuPopular.length === 0 ||
      (sliderMode === 'classic_historical' && malClassicCards.length === 0)
    ) {
      const [kitsuCur, kitsuPop, kitsuTopSea, kitsuTop, kitsuMovies, kitsuClassics] = await Promise.all([
        currentSeason.length === 0
          ? fetchKitsuEdgeList(
              `https://kitsu.io/api/edge/anime?filter[season]=${sLow}&filter[seasonYear]=${win.year}&sort=-userCount&page[limit]=20`,
            )
          : Promise.resolve({ items: currentSeason, hasNext: false }),
        kitsuPopular.length === 0
          ? fetchKitsuEdgeList(
              `https://kitsu.io/api/edge/anime?filter[season]=${sLow}&filter[seasonYear]=${win.year}&sort=-userCount&page[limit]=16`,
            )
          : Promise.resolve({ items: kitsuPopular, hasNext: false }),
        fetchKitsuEdgeList(
          sliderMode === 'trending_season'
            ? `https://kitsu.io/api/edge/anime?filter[season]=${sLow}&filter[seasonYear]=${win.year}&sort=-userCount&page[limit]=14`
            : `https://kitsu.io/api/edge/anime?filter[season]=${sLow}&filter[seasonYear]=${win.year}&sort=-averageRating&page[limit]=14`,
        ),
        topAnime.length === 0
          ? fetchKitsuEdgeList('https://kitsu.io/api/edge/anime?sort=-averageRating&page[limit]=18')
          : Promise.resolve({ items: topAnime, hasNext: false }),
        movies.length === 0
          ? fetchKitsuEdgeList('https://kitsu.io/api/edge/anime?filter[subtype]=movie&sort=-averageRating&page[limit]=16')
          : Promise.resolve({ items: movies, hasNext: false }),
        sliderMode === 'classic_historical' && malClassicCards.length === 0
          ? fetchKitsuEdgeList('https://kitsu.io/api/edge/anime?filter[seasonYear]=1995..2015&sort=-userCount&page[limit]=16')
          : Promise.resolve({ items: [] as any[], hasNext: false }),
      ]);
      if (currentSeason.length === 0) currentSeason = kitsuCur.items.filter(isCleanEdgeAnimeNode);
      if (kitsuPopular.length === 0) kitsuPopular = kitsuPop.items.filter(isCleanEdgeAnimeNode);
      kitsuSlider = kitsuTopSea.items.filter(isCleanEdgeAnimeNode);
      if (topAnime.length === 0) topAnime = kitsuTop.items.filter(isCleanEdgeAnimeNode);
      if (movies.length === 0) movies = kitsuMovies.items.filter(isCleanEdgeAnimeNode);
      if (sliderMode === 'classic_historical' && malClassicCards.length === 0) {
        malClassicCards = kitsuClassics.items.filter(isCleanEdgeAnimeNode).slice(0, 12);
      }
    }
    const popSource =
      kitsuPopular.length > 0 ? kitsuPopular : currentSeason.length > 0 ? currentSeason : topAnime;
    popular = popSource.slice(0, 14).map((m: any) => ({
      ...m,
      isDailyTrending: true,
    }));
    top5 =
      sliderMode === 'all_time_best'
        ? topAnime.slice(0, 12)
        : sliderMode === 'classic_historical'
        ? (malClassicCards.length > 0
            ? malClassicCards
            : topAnime.filter((a: any) => {
                const yr = Number(a?.releaseYear || a?.year || 0);
                return yr > 1960 && yr <= 2015;
              })
          ).slice(0, 12)
        : (malStrictSeasonCards.length > 0
            ? malStrictSeasonCards
            : kitsuSlider.length > 0
            ? kitsuSlider
            : currentSeason
          ).slice(0, 12);
  }

  if (
    top5.length === 0 &&
    popular.length === 0 &&
    currentSeason.length === 0 &&
    recentEpisodes.length === 0
  ) {
    return edgeJson({ success: false, hybridFallback: true }, 200, { 'X-Hybrid-Fallback': '1', 'X-Skip-Edge-Cache': '1' });
  }

  const rawTop5 = top5.length > 0 ? top5 : currentSeason.slice(0, 12);
  const prioritizedTop5 = [
    ...rawTop5.filter((item: any) => item?.bannerUrl && item.bannerUrl !== item.posterUrl),
    ...rawTop5.filter((item: any) => !item?.bannerUrl || item.bannerUrl === item.posterUrl),
  ].slice(0, 12);

  return edgeJson(
    {
      success: true,
      catalogSource: aniBundle ? 'anilist' : usedMalDashboard ? 'mal-official' : 'kitsu-fallback',
      recentSource: excludeRecent ? 'excluded' : recentRes.source,
      data: {
        top5: prioritizedTop5,
        recentEpisodes: excludeRecent ? [] : recentEpisodes,
        popular: popular.length > 0 ? popular : currentSeason.slice(0, 12),
        currentSeason,
        schedule: schedule.length > 0 ? schedule : popular.slice(0, 10),
        movies,
        topAnime,
        dubbedAnime,
      },
    },
    200,
    recentFallbackHeaders,
  );
}

// ============================================================================
// Native Edge Manga / Manhwa Engine (Genres, Hub, Search, Details, Chapters, Pages, Image Proxy)
// ============================================================================
const EDGE_MANGADEX_API = 'https://api.mangadex.org';

function buildEdgeMangaImageProxyUrl(directUrl: string): string {
  return `/api/manga/image-proxy?url=${encodeURIComponent(directUrl)}`;
}

function getEdgeMangaOriginMeta(countryOfOrigin?: string | null, format?: string | null) {
  const c = String(countryOfOrigin || 'JP').toUpperCase();
  if (c === 'KR') {
    return { countryOfOrigin: 'KR', mediaFormat: 'manhwa' as const, originLabel: 'مانهوا', defaultReadingMode: 'webtoon' as const };
  }
  if (c === 'CN' || c === 'TW') {
    return { countryOfOrigin: 'CN', mediaFormat: 'manhua' as const, originLabel: 'مانها', defaultReadingMode: 'webtoon' as const };
  }
  return {
    countryOfOrigin: 'JP',
    mediaFormat: format === 'ONE_SHOT' ? ('oneshot' as const) : ('manga' as const),
    originLabel: format === 'ONE_SHOT' ? 'ون شوت' : 'مانجا',
    defaultReadingMode: 'paged' as const,
  };
}

function normalizeEdgeMangaStatus(raw?: string | null): string {
  const s = String(raw || '').toUpperCase();
  if (s === 'FINISHED' || s === 'COMPLETED') return 'مكتمل';
  if (s === 'RELEASING' || s === 'ONGOING') return 'مستمر';
  if (s === 'HIATUS') return 'متوقف مؤقتاً';
  if (s === 'NOT_YET_RELEASED') return 'قادم قريباً';
  if (s === 'CANCELLED') return 'ملغي';
  return 'مستمر';
}

const EDGE_MANGA_CARD_FIELDS = `
  id idMal countryOfOrigin format status chapters volumes averageScore popularity
  startDate { year }
  title { romaji english native }
  synonyms
  coverImage { extraLarge large }
  bannerImage
  genres
`;

const EDGE_MANGA_DETAILS_FIELDS = `
  ${EDGE_MANGA_CARD_FIELDS}
  description(asHtml: false)
  staff(sort: [RELEVANCE], perPage: 8) {
    edges {
      role
      node { id name { full } }
    }
  }
  characters(sort: [ROLE, RELEVANCE], page: 1, perPage: 16) {
    edges {
      role
      node { id name { full } image { large } }
    }
  }
  relations {
    edges {
      relationType(version: 2)
      node {
        id idMal type format countryOfOrigin status episodes chapters averageScore
        title { english romaji }
        coverImage { large extraLarge }
        startDate { year }
        seasonYear
      }
    }
  }
  recommendations(sort: [RATING_DESC], perPage: 10) {
    nodes {
      mediaRecommendation {
        id idMal type format countryOfOrigin averageScore
        title { english romaji }
        coverImage { large extraLarge }
      }
    }
  }
`;

function mapEdgeMangaNode(m: any) {
  if (!m) return null;
  const meta = getEdgeMangaOriginMeta(m.countryOfOrigin, m.format);
  const englishTitle = String(m.title?.english || '').trim();
  const romajiTitle = String(m.title?.romaji || '').trim();
  const nativeTitle = String(m.title?.native || '').trim();
  const originCode = String(m.countryOfOrigin || 'JP').toUpperCase();
  const displayTitle =
    originCode === 'KR' || originCode === 'CN'
      ? englishTitle || romajiTitle || nativeTitle || 'Manga'
      : romajiTitle || englishTitle || nativeTitle || 'Manga';
  return {
    _id: String(m.id),
    anilistId: Number(m.id),
    malId: m.idMal || null,
    mediaType: 'manga' as const,
    countryOfOrigin: originCode,
    title: displayTitle,
    englishTitle: englishTitle || romajiTitle || displayTitle,
    romajiTitle,
    nativeTitle,
    synonyms: Array.isArray(m.synonyms) ? m.synonyms.slice(0, 10) : [],
    posterUrl: m.coverImage?.extraLarge || m.coverImage?.large || '',
    bannerUrl: m.bannerImage || '',
    rating: m.averageScore ? Number((m.averageScore / 10).toFixed(1)) : 8.0,
    status: normalizeEdgeMangaStatus(m.status),
    ...meta,
    genres: (Array.isArray(m.genres) ? m.genres : []).map((g: string) => translateGenreToArabic(g)).slice(0, 6),
    chaptersCount: m.chapters || null,
    volumesCount: m.volumes || null,
    releaseYear: m.startDate?.year || null,
  };
}

function normMangaTitleKeyEdge(s: string): string {
  return normalizeConfusableLatin(String(s || ''))
    .toLowerCase()
    .replace(/['’"`.,:;!?()[\]{}\-–—_/\\]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripEdgeMangaTitleWrappers(s: string): string {
  return normMangaTitleKeyEdge(s)
    .replace(/(?:^|\s)(?:مانجا|مانهوا|مانها|ويب\s*تون|مترجمة|مترجم|كاملة|اون\s*لاين)(?=\s|$)/g, ' ')
    .replace(/\b(manga|manhwa|manhua|webtoon|comic|raw|ar)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractEdgeChapterNumToken(rawText: string, slugSegment = ''): string | null {
  const withoutDates = String(rawText || '')
    .replace(/\b\d{4}[-/]\d{1,2}[-/]\d{1,2}\b/g, ' ')
    .replace(/\b\d{1,2}[-/]\d{1,2}[-/]\d{2,4}\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const explicitText = withoutDates.match(/(?:chapter|ch\.?|episode|ep\.?|الفصل|#)\s*(\d+(?:\.\d+)?)/i);
  if (explicitText) return explicitText[1];
  const explicitSlug = String(slugSegment || '').match(/(?:^|[\/_-])(?:chapter|ch)[_-]?(\d+(?:\.\d+)?)(?:[\/_-]|$)/i);
  if (explicitSlug) return explicitSlug[1];
  const slugNum = String(slugSegment || '').match(/^(\d+(?:\.\d+)?)$/) || String(slugSegment || '').match(/(\d+(?:\.\d+)?)(?:\/?$)/);
  if (slugNum) return slugNum[1];
  const trailing = withoutDates.match(/(\d+(?:\.\d+)?)$/);
  if (trailing) return trailing[1];
  const anyNum = withoutDates.match(/(\d+(?:\.\d+)?)/);
  return anyNum ? anyNum[1] : null;
}

async function translateArabicQueryEdge(q: string): Promise<string> {
  const clean = String(q || '').trim();
  if (!clean || !/[\u0600-\u06FF]/.test(clean)) return clean;
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=ar&tl=en&dt=t&q=${encodeURIComponent(clean.slice(0, 120))}`;
    const res = await fetchEdgeTimeout(url, { headers: { 'User-Agent': EDGE_STREAM_UA } }, 3000);
    if (res.ok) {
      const json: any = await res.json();
      if (Array.isArray(json) && Array.isArray(json[0])) {
        const translated = json[0].map((p: any) => p?.[0] || '').join('').trim();
        if (translated && /[a-zA-Z0-9]/.test(translated)) return translated;
      }
    }
  } catch {}
  return clean;
}

function mapEdgeMangaDexSearchItem(m: any) {
  if (!m?.id) return null;
  const attr = m.attributes || {};
  if (String(attr.contentRating || '').toLowerCase() === 'pornographic') return null;
  const titleObj = attr.title || {};
  const altArr: any[] = Array.isArray(attr.altTitles) ? attr.altTitles : [];
  const altStrings = altArr.flatMap((a) => Object.values(a || {}) as string[]).filter(Boolean);
  const enTitle = String(titleObj.en || altArr.find((a) => a?.en)?.en || '').trim();
  const romajiTitle = String(titleObj['ja-ro'] || titleObj['ko-ro'] || '').trim();
  const displayTitle = enTitle || romajiTitle || String(Object.values(titleObj)[0] || altStrings[0] || 'Manga').trim();
  const langCode = String(attr.originalLanguage || 'ja').toLowerCase();
  const originCode = langCode === 'ko' ? 'KR' : langCode === 'zh' || langCode === 'zh-hk' ? 'CN' : 'JP';
  const meta = getEdgeMangaOriginMeta(originCode, 'MANGA');
  const coverRel = (m.relationships || []).find((r: any) => r?.type === 'cover_art');
  const fileName = coverRel?.attributes?.fileName;
  const posterUrl = fileName
    ? buildEdgeMangaImageProxyUrl(`https://uploads.mangadex.org/covers/${m.id}/${fileName}.512.jpg`)
    : '';
  const alId = Number(attr?.links?.al || 0) || 0;
  const malId = Number(attr?.links?.mal || 0) || null;
  const tags = Array.isArray(attr.tags)
    ? attr.tags.map((t: any) => String(t?.attributes?.name?.en || '')).filter(Boolean)
    : [];
  const lastCh = Number(attr.lastChapter || 0);
  return {
    _id: alId > 0 ? String(alId) : String(m.id),
    anilistId: alId,
    malId,
    mangadexId: String(m.id),
    mediaType: 'manga' as const,
    title: displayTitle,
    englishTitle: enTitle || displayTitle,
    romajiTitle,
    nativeTitle: String(titleObj.ja || titleObj.ko || titleObj.zh || ''),
    synonyms: altStrings.slice(0, 10),
    posterUrl,
    bannerUrl: '',
    rating: 8.1,
    status: normalizeEdgeMangaStatus(attr.status),
    ...meta,
    genres: tags.map((g: string) => translateGenreToArabic(g)).slice(0, 6),
    chaptersCount: Number.isFinite(lastCh) && lastCh > 0 ? lastCh : null,
    volumesCount: null,
    releaseYear: attr.year || null,
  };
}

async function fetchEdgeJsonSafe(url: string, timeoutMs = 6500, headers: Record<string, string> = {}): Promise<any | null> {
  try {
    const res = await fetchEdgeTimeout(
      url,
      {
        headers: {
          'User-Agent': EDGE_API_UA,
          Accept: 'application/json',
          ...headers,
        },
      },
      timeoutMs,
    );
    if (!res.ok) return null;
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

async function resolveEdgeMangaDexUuid(
  titles: string[],
  anilistId?: string | number | null,
  expectedYear?: number | null,
): Promise<string | null> {
  const cleanPool = Array.from(
    new Set(
      titles
        .map((t) => cleanAnimeTitle(normalizeConfusableLatin(String(t || ''))).trim())
        .filter((t) => t.length >= 2 && /[a-zA-Z0-9]/.test(t)),
    ),
  ).slice(0, 4);
  if (cleanPool.length === 0) return null;

  const targetKeys = cleanPool.map(normMangaTitleKeyEdge).filter((k) => k.length >= 2);
  const variantPenaltyRe = /\(\s*(?:official\s+)?colored\s*\)|digital\s+colored|\bdoujinshi\b|\bcolored\b|\bfan\s*colored\b|\banthology\b/i;

  for (const q of cleanPool.slice(0, 4)) {
    const json = await fetchEdgeJsonSafe(
      `${EDGE_MANGADEX_API}/manga?title=${encodeURIComponent(q)}&limit=18&order[relevance]=desc&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica`,
      5500,
    );
    const list: any[] = Array.isArray(json?.data) ? json.data : [];
    if (list.length === 0) continue;

    if (anilistId) {
      const exactAl = list.find((m) => String(m?.attributes?.links?.al || '') === String(anilistId));
      if (exactAl?.id) return exactAl.id;
    }

    let bestId: string | null = null;
    let bestScore = -999;
    for (const m of list) {
      const attr = m?.attributes || {};
      const titleObj = attr.title || {};
      const altList: string[] = Array.isArray(attr.altTitles)
        ? attr.altTitles.flatMap((a: any) => Object.values(a || {}) as string[])
        : [];
      const candTitles = [...Object.values(titleObj).map(String), ...altList].filter(Boolean);
      const primaryTitle = String(titleObj.en || titleObj['ja-ro'] || candTitles[0] || '');

      let sc = 0;
      for (const ct of candTitles) {
        const nk = normMangaTitleKeyEdge(ct);
        if (!nk) continue;
        for (const tk of targetKeys) {
          if (nk === tk) sc = Math.max(sc, 120);
          else if (nk.includes(tk) || tk.includes(nk)) {
            const ratio = Math.min(nk.length, tk.length) / Math.max(nk.length, tk.length, 1);
            if (ratio >= 0.5) sc = Math.max(sc, 85);
          }
        }
      }
      const isPrimaryVariant = variantPenaltyRe.test(primaryTitle);
      const matchesAl = Boolean(anilistId && String(attr?.links?.al || '') === String(anilistId));
      if (matchesAl) sc += isPrimaryVariant ? 45 : 200;
      if (isPrimaryVariant) sc -= 30;
      if (expectedYear && Number(attr.year) === Number(expectedYear)) sc += 25;

      if (sc > bestScore) {
        bestScore = sc;
        bestId = m.id;
      }
    }

    if (bestId && bestScore >= 60) return bestId;
    if (list[0]?.id && bestScore >= 0) return list[0].id;
  }

  return null;
}

export async function handleEdgeMangaGenres(): Promise<Response> {
  return edgeJson({
    success: true,
    data: GENRE_TAXONOMY.map((g) => ({ id: g.id, name: g.name, nameAr: g.nameAr })),
  });
}

export async function handleEdgeMangaHub(url: URL, mode: 'hub' | 'trending' | 'latest' = 'hub'): Promise<Response> {
  const originParam = (url.searchParams.get('origin') || 'ALL').toUpperCase();
  const countryVar = originParam === 'JP' || originParam === 'KR' || originParam === 'CN' ? originParam : undefined;
  const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);

  const originShelvesGql = !countryVar
    ? `
    manhwaKr: Page(page: 1, perPage: 14) {
      media(type: MANGA, format_in: [MANGA, ONE_SHOT], countryOfOrigin: KR, sort: [TRENDING_DESC, POPULARITY_DESC], isAdult: false) {
        ${EDGE_MANGA_CARD_FIELDS}
      }
    }
    mangaJp: Page(page: 1, perPage: 14) {
      media(type: MANGA, format_in: [MANGA, ONE_SHOT], countryOfOrigin: JP, sort: [TRENDING_DESC, POPULARITY_DESC], isAdult: false) {
        ${EDGE_MANGA_CARD_FIELDS}
      }
    }
    manhuaCn: Page(page: 1, perPage: 14) {
      media(type: MANGA, format_in: [MANGA, ONE_SHOT], countryOfOrigin: CN, sort: [TRENDING_DESC, POPULARITY_DESC], isAdult: false) {
        ${EDGE_MANGA_CARD_FIELDS}
      }
    }`
    : '';

  const gql = `query ($page: Int, $country: CountryCode) {
    trending: Page(page: 1, perPage: 16) {
      media(type: MANGA, format_in: [MANGA, ONE_SHOT], countryOfOrigin: $country, sort: [TRENDING_DESC, POPULARITY_DESC], isAdult: false) {
        ${EDGE_MANGA_CARD_FIELDS}
      }
    }
    latest: Page(page: $page, perPage: 24) {
      pageInfo { hasNextPage currentPage }
      media(type: MANGA, format_in: [MANGA, ONE_SHOT], countryOfOrigin: $country, status_in: [RELEASING, FINISHED], popularity_greater: 5000, sort: [UPDATED_AT_DESC, POPULARITY_DESC], isAdult: false) {
        ${EDGE_MANGA_CARD_FIELDS}
      }
    }
    topRated: Page(page: 1, perPage: 16) {
      media(type: MANGA, format_in: [MANGA, ONE_SHOT], countryOfOrigin: $country, popularity_greater: 1000, sort: [SCORE_DESC, POPULARITY_DESC], isAdult: false) {
        ${EDGE_MANGA_CARD_FIELDS}
      }
    }
    completed: Page(page: 1, perPage: 14) {
      media(type: MANGA, format_in: [MANGA, ONE_SHOT], countryOfOrigin: $country, status: FINISHED, sort: [POPULARITY_DESC, SCORE_DESC], isAdult: false) {
        ${EDGE_MANGA_CARD_FIELDS}
      }
    }
    actionFantasy: Page(page: 1, perPage: 14) {
      media(type: MANGA, format_in: [MANGA, ONE_SHOT], countryOfOrigin: $country, genre_in: ["Action", "Fantasy"], sort: [POPULARITY_DESC, TRENDING_DESC], isAdult: false) {
        ${EDGE_MANGA_CARD_FIELDS}
      }
    }
    romanceDrama: Page(page: 1, perPage: 14) {
      media(type: MANGA, format_in: [MANGA, ONE_SHOT], countryOfOrigin: $country, genre_in: ["Romance", "Drama"], sort: [POPULARITY_DESC, SCORE_DESC], isAdult: false) {
        ${EDGE_MANGA_CARD_FIELDS}
      }
    }${originShelvesGql}
  }`;

  try {
    const aniData = await queryAniListEdge(gql, { page, country: countryVar });
    const trending = (aniData?.trending?.media || []).map(mapEdgeMangaNode).filter(Boolean);
    const latest = (aniData?.latest?.media || []).map(mapEdgeMangaNode).filter(Boolean);
    const topRated = (aniData?.topRated?.media || []).map(mapEdgeMangaNode).filter(Boolean);
    const completed = (aniData?.completed?.media || []).map(mapEdgeMangaNode).filter(Boolean);
    const actionFantasy = (aniData?.actionFantasy?.media || []).map(mapEdgeMangaNode).filter(Boolean);
    const romanceDrama = (aniData?.romanceDrama?.media || []).map(mapEdgeMangaNode).filter(Boolean);
    const manhwaKr = (aniData?.manhwaKr?.media || []).map(mapEdgeMangaNode).filter(Boolean);
    const mangaJp = (aniData?.mangaJp?.media || []).map(mapEdgeMangaNode).filter(Boolean);
    const manhuaCn = (aniData?.manhuaCn?.media || []).map(mapEdgeMangaNode).filter(Boolean);
    const hasNext = Boolean(aniData?.latest?.pageInfo?.hasNextPage);

    if (mode === 'trending') return edgeJson({ success: true, source: 'anilist', data: trending });
    if (mode === 'latest') {
      return edgeJson({
        success: true,
        source: 'anilist',
        data: latest,
        pagination: { has_next_page: hasNext, current_page: page },
      });
    }
    return edgeJson({
      success: true,
      source: 'anilist',
      data: {
        trending,
        latest,
        topRated: topRated.length > 0 ? topRated : trending,
        completed,
        actionFantasy,
        romanceDrama,
        manhwaKr,
        mangaJp,
        manhuaCn,
        hasNextPage: hasNext,
        currentPage: page,
      },
    });
  } catch {
    try {
      const fetchMdList = async (params: string) => {
        const mdRes = await fetchEdgeTimeout(
          `${EDGE_MANGADEX_API}/manga?includes[]=cover_art&contentRating[]=safe&contentRating[]=suggestive&${params}`,
          { headers: { 'User-Agent': EDGE_API_UA, Accept: 'application/json' } },
          4500,
        );
        if (!mdRes.ok) return { items: [] as any[], hasNext: false };
        const mdJson: any = await mdRes.json();
        const rows: any[] = Array.isArray(mdJson?.data) ? mdJson.data : [];
        const items = rows
          .map((row) => {
            const attr = row?.attributes || {};
            const titleObj = attr.title || {};
            const engTitle = titleObj.en || titleObj['ja-ro'] || Object.values(titleObj)[0] || 'Manga';
            const coverRel = (row?.relationships || []).find((r: any) => r?.type === 'cover_art');
            const coverFile = coverRel?.attributes?.fileName;
            const coverUrl = coverFile
              ? buildEdgeMangaImageProxyUrl(`https://uploads.mangadex.org/covers/${row.id}/${coverFile}.256.jpg`)
              : '';
            const origLang = String(attr.originalLanguage || 'ja').toLowerCase();
            const countryCode = origLang === 'ko' ? 'KR' : origLang === 'zh' || origLang === 'zh-hk' ? 'CN' : 'JP';
            const meta = getEdgeMangaOriginMeta(countryCode, null);
            const alId = Number(attr.links?.al || 0) || null;
            const malId = Number(attr.links?.mal || 0) || null;
            const idStr = alId ? String(alId) : `md-${row.id}`;
            return {
              _id: idStr,
              anilistId: alId,
              malId,
              mangadexId: String(row.id),
              mediaType: 'manga' as const,
              title: String(engTitle),
              englishTitle: String(engTitle),
              romajiTitle: String(titleObj['ja-ro'] || engTitle),
              nativeTitle: String(titleObj.ja || titleObj.ko || titleObj.zh || ''),
              synonyms: [],
              posterUrl: coverUrl,
              bannerUrl: '',
              rating: null,
              status: normalizeEdgeMangaStatus(String(attr.status || 'ongoing').toUpperCase()),
              ...meta,
              genres: (Array.isArray(attr.tags) ? attr.tags : [])
                .map((t: any) => t?.attributes?.name?.en)
                .filter(Boolean)
                .slice(0, 5)
                .map((g: string) => translateGenreToArabic(g)),
              chaptersCount: attr.lastChapter ? Number(attr.lastChapter) || null : null,
              volumesCount: attr.lastVolume ? Number(attr.lastVolume) || null : null,
              releaseYear: attr.year || null,
            };
          })
          .filter(Boolean);
        return { items, hasNext: Number(mdJson?.total || 0) > (page * 20) };
      };

      const langFilter =
        countryVar === 'KR'
          ? '&originalLanguage[]=ko'
          : countryVar === 'CN'
          ? '&originalLanguage[]=zh&originalLanguage[]=zh-hk'
          : countryVar === 'JP'
          ? '&originalLanguage[]=ja'
          : '';
      const offset = (page - 1) * 20;
      const [mdTrending, mdLatest, mdTop, mdKr, mdJp, mdCn, mdCompleted, mdRomance] = await Promise.all([
        fetchMdList(`limit=16&order[followedCount]=desc${langFilter}`),
        fetchMdList(`limit=20&offset=${offset}&order[latestUploadedChapter]=desc${langFilter}`),
        mode === 'hub' ? fetchMdList(`limit=16&order[rating]=desc&hasAvailableChapters=true${langFilter}`) : Promise.resolve({ items: [], hasNext: false }),
        mode === 'hub' && !countryVar ? fetchMdList(`limit=12&order[followedCount]=desc&originalLanguage[]=ko`) : Promise.resolve({ items: [], hasNext: false }),
        mode === 'hub' && !countryVar ? fetchMdList(`limit=12&order[followedCount]=desc&originalLanguage[]=ja`) : Promise.resolve({ items: [], hasNext: false }),
        mode === 'hub' && !countryVar ? fetchMdList(`limit=12&order[followedCount]=desc&originalLanguage[]=zh&originalLanguage[]=zh-hk`) : Promise.resolve({ items: [], hasNext: false }),
        mode === 'hub' ? fetchMdList(`limit=14&status[]=completed&order[followedCount]=desc${langFilter}`) : Promise.resolve({ items: [], hasNext: false }),
        mode === 'hub' ? fetchMdList(`limit=14&includedTags[]=423e2eae-a7a2-4a8b-ac03-a8351462d71d&order[followedCount]=desc${langFilter}`) : Promise.resolve({ items: [], hasNext: false }),
      ]);

      if (mode === 'trending' && mdTrending.items.length > 0) {
        return edgeJson({ success: true, source: 'mangadex-fallback', data: mdTrending.items });
      }
      if (mode === 'latest' && mdLatest.items.length > 0) {
        return edgeJson({
          success: true,
          source: 'mangadex-fallback',
          data: mdLatest.items,
          pagination: { has_next_page: mdLatest.hasNext, current_page: page },
        });
      }
      if (mdTrending.items.length > 0 || mdLatest.items.length > 0) {
        return edgeJson({
          success: true,
          source: 'mangadex-fallback',
          data: {
            trending: mdTrending.items,
            latest: mdLatest.items,
            topRated: mdTop.items.length > 0 ? mdTop.items : mdTrending.items,
            completed: mdCompleted.items,
            actionFantasy: mdTrending.items.slice(0, 12),
            romanceDrama: mdRomance.items,
            manhwaKr: mdKr.items,
            mangaJp: mdJp.items,
            manhuaCn: mdCn.items,
            hasNextPage: mdLatest.hasNext,
            currentPage: page,
          },
        });
      }
    } catch {}
    return edgeJson({ success: false, hybridFallback: true, data: [] }, 200, { 'X-Hybrid-Fallback': '1' });
  }
}

export async function handleEdgeMangaRecentChapters(url: URL): Promise<Response> {
  const originParam = (url.searchParams.get('origin') || 'ALL').toUpperCase();
  const safeOrigin = originParam === 'JP' || originParam === 'KR' || originParam === 'CN' ? originParam : 'ALL';
  const safePage = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);

  type EdgeRecentChapter = {
    id: string;
    mangaId: string;
    mangadexId?: string | null;
    title: string;
    posterUrl: string;
    chapterId: string;
    chapterNum: string;
    chapterNumber: number;
    chapterTitle?: string;
    language: 'ar' | 'en';
    languageLabel: string;
    countryOfOrigin: 'JP' | 'KR' | 'CN';
    mediaFormat: 'manga' | 'manhwa' | 'manhua' | 'oneshot';
    originLabel: string;
    defaultReadingMode: 'webtoon' | 'paged';
    publishAt: string;
    source: 'azora' | 'olympus' | 'mangadex';
  };

  const resolveChapterCoverUrl = (raw: unknown, baseOrigin: string): string => {
    const val = String(raw || '').trim();
    if (!val || /^data:/i.test(val)) return '';
    try {
      const abs = val.startsWith('//') ? `https:${val}` : new URL(val, baseOrigin).toString();
      return /^https?:\/\//i.test(abs) ? abs : '';
    } catch {
      return '';
    }
  };

  const extractHtmlImgUrl = (chunk: string, baseOrigin: string): string => {
    const imgTag = chunk.match(/<img\b[^>]*>/i)?.[0] || '';
    if (!imgTag) return '';
    const attrNames = ['data-lazy-src', 'data-original', 'data-src', 'data-url', 'src'];
    for (const attr of attrNames) {
      const re = new RegExp(`\\b${attr}=["']([^"']+)["']`, 'i');
      const found = imgTag.match(re)?.[1]?.trim();
      if (found && !/^data:/i.test(found) && !/blank\.(gif|png)|placeholder|loader/i.test(found)) {
        const resolved = resolveChapterCoverUrl(found, baseOrigin);
        if (resolved) return resolved;
      }
    }
    const srcsetVal =
      imgTag.match(/\b(?:data-srcset|srcset)=["']([^"']+)["']/i)?.[1]?.trim() || '';
    if (srcsetVal) {
      const firstCandidate = srcsetVal.split(',')[0]?.trim().split(/\s+/)[0] || '';
      const resolved = resolveChapterCoverUrl(firstCandidate, baseOrigin);
      if (resolved) return resolved;
    }
    return '';
  };

  const fetchAzora = async (): Promise<EdgeRecentChapter[]> => {
    const azOrigin = getPrimaryAzoraOrigin();
    if (!azOrigin || isOriginCircuitOpen(azOrigin)) return [];
    const json = await fetchEdgeJsonSafe(`${azOrigin}/api/query?perPage=24&page=${safePage}`, 4800, {
      'User-Agent': EDGE_STREAM_UA,
      Referer: `${azOrigin}/`,
    }).catch(() => null);
    const posts: any[] = Array.isArray(json?.posts) ? json.posts : [];
    const out: EdgeRecentChapter[] = [];
    for (const p of posts) {
      if (!p?.slug || !p?.postTitle || p?.isNovel) continue;
      const sType = String(p.seriesType || '').toUpperCase();
      if (sType === 'NOVEL') continue;
      const oCode: 'JP' | 'KR' | 'CN' =
        sType === 'MANHWA' ? 'KR' : sType === 'MANHUA' ? 'CN' : sType === 'MANGA' ? 'JP' : 'KR';
      if (safeOrigin !== 'ALL' && oCode !== safeOrigin) continue;
      const chaptersArr: any[] = Array.isArray(p.chapters) ? p.chapters : [];
      const readableCh = chaptersArr.find((c) => c && c.isLocked !== true && c.isAccessible !== false) || null;
      if (!readableCh) continue;
      const chNum = Number(readableCh.number);
      const chNumStr = Number.isFinite(chNum)
        ? String(chNum)
        : String(readableCh.slug || '').replace(/[^\d.]/g, '') || '1';
      const chSlug = String(readableCh.slug || `chapter-${chNumStr}`).trim();
      const meta = getEdgeMangaOriginMeta(oCode, 'MANGA');
      const coverAbs = resolveChapterCoverUrl(
        p.featuredImage || p.coverImage || p.thumbnail || p.image || p.poster,
        azOrigin,
      );
      out.push({
        id: `azora:${p.slug}:${chNumStr}`,
        mangaId: `azora-series::${p.slug}`,
        mangadexId: null,
        title: cleanAnimeTitle(String(p.postTitle)) || String(p.postTitle).trim(),
        posterUrl: coverAbs ? buildEdgeMangaImageProxyUrl(coverAbs) : '',
        chapterId: `azora::${p.slug}::${chSlug}`,
        chapterNum: chNumStr,
        chapterNumber: Number.isFinite(chNum) ? chNum : parseFloat(chNumStr) || 0,
        chapterTitle: String(readableCh.title || '').trim() || `الفصل ${chNumStr}`,
        language: 'ar',
        languageLabel: 'عربي',
        countryOfOrigin: oCode,
        mediaFormat: meta.mediaFormat,
        originLabel: meta.originLabel,
        defaultReadingMode: meta.defaultReadingMode,
        publishAt: String(readableCh.createdAt || new Date().toISOString()),
        source: 'azora',
      });
    }
    return out;
  };

  const fetchOlympus = async (): Promise<EdgeRecentChapter[]> => {
    if (safeOrigin === 'JP') return [];
    const origins = getOlympusOrigins();
    const candidates = origins.filter((h) => h && !isOriginCircuitOpen(h));
    for (const olOrigin of candidates.length > 0 ? candidates : origins) {
      if (!olOrigin) continue;
      const html = await fetchSiteHtml(safePage > 1 ? `${olOrigin}/?page=${safePage}` : `${olOrigin}/`, 4800).catch(() => '');
      if (!html) continue;
      const zoneMatch = html.match(/<div\b[^>]*class=["'][^"']*last-chapter[^"']*["'][^>]*>([\s\S]*)/i);
      const zone = (zoneMatch?.[1] || html).slice(0, 140000);
      const boxBlocks = zone.split(/<div\b[^>]*class=["'][^"']*\bbox\b[^"']*["'][^>]*>/i).slice(1, 32);
      const out: EdgeRecentChapter[] = [];
      const seen = new Set<string>();
      for (const block of boxBlocks) {
        const chunk = block.slice(0, 3600);
        if (/رواية/.test(chunk)) continue;
        const serMatch = chunk.match(/href=["'](?:https?:\/\/[^"']+)?\/series\/([^/"'#?]+)["']/i);
        const chMatch = chunk.match(/href=["'](?:https?:\/\/[^"']+)?\/series\/([^/"']+)\/(\d+(?:\.\d+)?)["']/i);
        if (!chMatch) continue;
        const slug = serMatch?.[1] || chMatch[1];
        const chNumStr = chMatch[2];
        const chNum = parseFloat(chNumStr);
        if (!slug || !Number.isFinite(chNum) || seen.has(slug)) continue;
        seen.add(slug);
        const titleRaw =
          stripTags(chunk.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i)?.[1] || '') ||
          decodeHtmlEntities(chunk.match(/<img[^>]+alt=["']([^"']+)["']/i)?.[1] || '') ||
          slug.replace(/-/g, ' ');
        const imgUrl = extractHtmlImgUrl(chunk, olOrigin);
        const oCode: 'KR' | 'CN' = 'KR';
        if (safeOrigin !== 'ALL' && oCode !== safeOrigin) continue;
        const meta = getEdgeMangaOriginMeta(oCode, 'MANGA');
        out.push({
          id: `olympus:${slug}:${chNumStr}`,
          mangaId: `olympus-series::${slug}`,
          mangadexId: null,
          title: cleanAnimeTitle(titleRaw) || titleRaw,
          posterUrl: imgUrl ? buildEdgeMangaImageProxyUrl(imgUrl) : '',
          chapterId: `olympus::${slug}::${chNumStr}`,
          chapterNum: chNumStr,
          chapterNumber: chNum,
          chapterTitle: `الفصل ${chNumStr}`,
          language: 'ar',
          languageLabel: 'عربي',
          countryOfOrigin: oCode,
          mediaFormat: meta.mediaFormat,
          originLabel: meta.originLabel,
          defaultReadingMode: meta.defaultReadingMode,
          publishAt: new Date(Date.now() - out.length * 60_000).toISOString(),
          source: 'olympus',
        });
      }
      if (out.length > 0) return out;
    }
    return [];
  };

  const fetchMdRecent = async (lang: 'ar' | 'en'): Promise<EdgeRecentChapter[]> => {
    const offset = (safePage - 1) * 24;
    const chJson = await fetchEdgeJsonSafe(
      `${EDGE_MANGADEX_API}/chapter?limit=24&offset=${offset}&translatedLanguage[]=${lang}&order[readableAt]=desc&includes[]=manga&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica`,
      4800,
    ).catch(() => null);
    const readable = (Array.isArray(chJson?.data) ? chJson.data : []).filter(
      (ch: any) => Number(ch?.attributes?.pages || 0) > 0 && !ch?.attributes?.externalUrl,
    );
    if (readable.length === 0) return [];
    const mdIds = Array.from(
      new Set(
        readable
          .map((ch: any) => (ch?.relationships || []).find((r: any) => r?.type === 'manga')?.id)
          .filter(Boolean),
      ),
    ).slice(0, 24);
    if (mdIds.length === 0) return [];
    const idsQs = mdIds.map((id) => `ids[]=${encodeURIComponent(String(id))}`).join('&');
    const mangaJson = await fetchEdgeJsonSafe(
      `${EDGE_MANGADEX_API}/manga?${idsQs}&limit=30&includes[]=cover_art&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica`,
      4800,
    ).catch(() => null);
    const mMap = new Map<string, any>();
    for (const m of Array.isArray(mangaJson?.data) ? mangaJson.data : []) {
      if (m?.id) mMap.set(String(m.id), m);
    }
    const out: EdgeRecentChapter[] = [];
    for (const ch of readable) {
      const attr = ch?.attributes || {};
      const mRel = (ch?.relationships || []).find((r: any) => r?.type === 'manga');
      const mdManga = mRel?.id ? mMap.get(String(mRel.id)) : null;
      if (!mdManga) continue;
      const mAttr = mdManga.attributes || {};
      const origLang = String(mAttr.originalLanguage || 'ja').toLowerCase();
      const oCode: 'JP' | 'KR' | 'CN' =
        origLang === 'ko' ? 'KR' : origLang === 'zh' || origLang === 'zh-hk' ? 'CN' : 'JP';
      if (safeOrigin !== 'ALL' && oCode !== safeOrigin) continue;
      const chStr = String(attr.chapter || '').trim() || '0';
      const chNum = parseFloat(chStr);
      if (!Number.isFinite(chNum)) continue;
      const titleObj = mAttr.title || {};
      const altArr: any[] = Array.isArray(mAttr.altTitles) ? mAttr.altTitles : [];
      const rawTitle = titleObj.en || altArr.find((a) => a?.en)?.en || titleObj['ja-ro'] || Object.values(titleObj)[0] || 'Manga';
      const coverRel = (mdManga.relationships || []).find((r: any) => r?.type === 'cover_art');
      const fileName = coverRel?.attributes?.fileName;
      const alId = Number(mAttr?.links?.al || 0);
      const meta = getEdgeMangaOriginMeta(oCode, 'MANGA');
      out.push({
        id: `md:${mdManga.id}:${chStr}`,
        mangaId: alId > 0 ? String(alId) : String(mdManga.id),
        mangadexId: String(mdManga.id),
        title: cleanAnimeTitle(String(rawTitle)) || String(rawTitle).trim(),
        posterUrl: fileName ? buildEdgeMangaImageProxyUrl(`https://uploads.mangadex.org/covers/${mdManga.id}/${fileName}.512.jpg`) : '',
        chapterId: String(ch.id),
        chapterNum: chStr,
        chapterNumber: chNum,
        chapterTitle: String(attr.title || '').trim() || `الفصل ${chStr}`,
        language: lang,
        languageLabel: lang === 'ar' ? 'عربي' : 'إنجليزي',
        countryOfOrigin: oCode,
        mediaFormat: meta.mediaFormat,
        originLabel: meta.originLabel,
        defaultReadingMode: meta.defaultReadingMode,
        publishAt: String(attr.readableAt || attr.publishAt || new Date().toISOString()),
        source: 'mangadex',
      });
    }
    return out;
  };

  try {
    const [azList, olList, mdAr] = await Promise.all([
      fetchAzora().catch(() => []),
      fetchOlympus().catch(() => []),
      fetchMdRecent('ar').catch(() => []),
    ]);
    const byKey = new Map<string, EdgeRecentChapter>();
    for (const item of [...azList, ...olList, ...mdAr]) {
      if (item?.language === 'en') continue;
      const k = String(item.mangadexId || item.mangaId || stripEdgeMangaTitleWrappers(item.title) || normMangaTitleKeyEdge(item.title));
      const prev = byKey.get(k);
      if (!prev || (prev.language !== 'ar' && item.language === 'ar')) {
        byKey.set(k, item);
      } else if (prev.language === item.language) {
        const prevTime = new Date(prev.publishAt).getTime() || 0;
        const curTime = new Date(item.publishAt).getTime() || 0;
        if (curTime > prevTime || (curTime === prevTime && item.chapterNumber > prev.chapterNumber)) {
          byKey.set(k, item);
        } else if (!prev.posterUrl && item.posterUrl) {
          byKey.set(k, { ...prev, posterUrl: item.posterUrl });
        }
      }
    }
    const items = Array.from(byKey.values())
      .sort((a, b) => new Date(b.publishAt).getTime() - new Date(a.publishAt).getTime())
      .slice(0, 36);

    // Backfill any missing chapter covers via a single batched AniList MANGA query
    const missingPosterIndices = items
      .map((item, idx) => (!item.posterUrl && item.title ? idx : -1))
      .filter((idx) => idx >= 0)
      .slice(0, 18);
    if (missingPosterIndices.length > 0) {
      const searchTitles = missingPosterIndices.map((idx) =>
        normalizeConfusableLatin(cleanAnimeTitle(items[idx].title) || items[idx].title).trim(),
      );
      const varDecls = searchTitles.map((_, i) => `$m${i}: String`).join(', ');
      const fields = searchTitles
        .map(
          (_, i) =>
            `m${i}: Page(page: 1, perPage: 1) { media(search: $m${i}, type: MANGA, isAdult: false, sort: [SEARCH_MATCH, POPULARITY_DESC]) { coverImage { extraLarge large } } }`,
        )
        .join('\n');
      const vars: Record<string, string> = {};
      searchTitles.forEach((t, i) => {
        vars[`m${i}`] = t;
      });
      const alData = await queryAniListEdge(`query (${varDecls}) { ${fields} }`, vars).catch(() => null);
      if (alData) {
        missingPosterIndices.forEach((itemIdx, i) => {
          const media = alData[`m${i}`]?.media?.[0];
          const cover = media?.coverImage?.extraLarge || media?.coverImage?.large || '';
          if (cover) {
            items[itemIdx] = {
              ...items[itemIdx],
              posterUrl: String(cover).replace('/cover/medium/', '/cover/large/'),
            };
          }
        });
      }
    }

    const hasMore =
      azList.length >= 12 || olList.length >= 10 || mdAr.length >= 12 || items.length >= 12;

    return edgeJson({
      success: true,
      data: items,
      pagination: { has_next_page: hasMore, current_page: safePage },
    });
  } catch {
    return edgeJson({ success: false, hybridFallback: true, data: [] }, 200, { 'X-Hybrid-Fallback': '1' });
  }
}

export async function handleEdgeMangaSearch(url: URL): Promise<Response> {
  const rawQ = normalizeConfusableLatin((url.searchParams.get('q') || '').trim());
  const q = rawQ ? await translateArabicQueryEdge(rawQ) : '';
  const originParam = (url.searchParams.get('origin') || 'ALL').toUpperCase();
  const countryVar = originParam === 'JP' || originParam === 'KR' || originParam === 'CN' ? originParam : undefined;
  const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);
  const genresRaw = (url.searchParams.get('genres') || '').trim();
  const genreTokens = genresRaw ? genresRaw.split(',').map((t) => t.trim()).filter(Boolean) : [];
  const splitGenres = splitAniListGenresAndTags(genreTokens);
  const statusParam = (url.searchParams.get('status') || '').trim().toLowerCase();
  const statusVal =
    statusParam === 'complete' || statusParam === 'finished'
      ? 'FINISHED'
      : statusParam === 'airing' || statusParam === 'releasing'
      ? 'RELEASING'
      : statusParam === 'hiatus'
      ? 'HIATUS'
      : undefined;
  const yearParam = parseInt(url.searchParams.get('year') || '0', 10) || 0;
  const minScoreParam = parseFloat(url.searchParams.get('min_score') || '0') || 0;
  const orderByParam = (url.searchParams.get('order_by') || '').toLowerCase();
  const sortParam = (url.searchParams.get('sort') || 'desc').toLowerCase();
  const isAsc = sortParam === 'asc';
  let sortVal = q ? 'SEARCH_MATCH' : 'POPULARITY_DESC';
  if (orderByParam === 'score') sortVal = isAsc ? 'SCORE' : 'SCORE_DESC';
  else if (orderByParam === 'title') sortVal = isAsc ? 'TITLE_ENGLISH' : 'TITLE_ENGLISH_DESC';
  else if (orderByParam === 'start_date') sortVal = isAsc ? 'START_DATE' : 'START_DATE_DESC';
  else if (orderByParam === 'popularity') sortVal = isAsc ? 'POPULARITY' : 'POPULARITY_DESC';

  const gql = `query (
    $page: Int,
    $search: String,
    $country: CountryCode,
    $genre_in: [String],
    $tag_in: [String],
    $status: MediaStatus,
    $averageScore_greater: Int,
    $startDate_greater: FuzzyDateInt,
    $startDate_lesser: FuzzyDateInt,
    $sort: [MediaSort]
  ) {
    Page(page: $page, perPage: 24) {
      pageInfo { hasNextPage currentPage }
      media(
        type: MANGA,
        format_in: [MANGA, ONE_SHOT],
        search: $search,
        countryOfOrigin: $country,
        genre_in: $genre_in,
        tag_in: $tag_in,
        status: $status,
        averageScore_greater: $averageScore_greater,
        startDate_greater: $startDate_greater,
        startDate_lesser: $startDate_lesser,
        sort: $sort,
        isAdult: false
      ) { ${EDGE_MANGA_CARD_FIELDS} }
    }
  }`;

  const vars: Record<string, any> = { page, sort: [sortVal] };
  if (q) vars.search = q;
  if (countryVar) vars.country = countryVar;
  if (splitGenres.genreIn.length > 0) vars.genre_in = splitGenres.genreIn;
  if (splitGenres.tagIn.length > 0) vars.tag_in = splitGenres.tagIn;
  if (statusVal) vars.status = statusVal;
  if (minScoreParam > 0) vars.averageScore_greater = Math.round(minScoreParam * 10);
  if (yearParam > 1950) {
    vars.startDate_greater = yearParam * 10000;
    vars.startDate_lesser = (yearParam + 1) * 10000;
  }

  try {
    const aniData = await queryAniListEdge(gql, vars);
    const items = (aniData?.Page?.media || []).map(mapEdgeMangaNode).filter(Boolean) as any[];
    const combined: any[] = [...items];

    if (rawQ && page === 1 && genreTokens.length === 0 && !minScoreParam && !yearParam && combined.length < 8) {
      const searchTerms = Array.from(new Set([q, rawQ].map((s) => s.trim()).filter((s) => s.length >= 2)));
      const primaryQ = searchTerms[0] || rawQ;
      const langFilter =
        originParam === 'KR'
          ? '&originalLanguage[]=ko'
          : originParam === 'CN'
          ? '&originalLanguage[]=zh&originalLanguage[]=zh-hk'
          : originParam === 'JP'
          ? '&originalLanguage[]=ja'
          : '';
      const mdRes = await fetchEdgeJsonSafe(
        `${EDGE_MANGADEX_API}/manga?title=${encodeURIComponent(primaryQ)}&limit=16&includes[]=cover_art&order[relevance]=desc&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica${langFilter}`,
        4800,
      );
      const jikanRes: any = null;

      const seenIds = new Set(combined.map((i) => String(i._id)));
      const seenTitles = new Set(
        combined.flatMap((i) => [i.title, i.englishTitle, i.romajiTitle].filter(Boolean).map((t) => stripEdgeMangaTitleWrappers(String(t)))),
      );
      const pushUnique = (item: any) => {
        if (!item) return;
        if (countryVar && item.countryOfOrigin !== countryVar) return;
        const tk = stripEdgeMangaTitleWrappers(item.title);
        if (seenIds.has(String(item._id)) || (tk && seenTitles.has(tk))) return;
        seenIds.add(String(item._id));
        if (tk) seenTitles.add(tk);
        combined.push(item);
      };

      for (const m of Array.isArray(mdRes?.data) ? mdRes.data : []) {
        pushUnique(mapEdgeMangaDexSearchItem(m));
      }
      for (const j of Array.isArray(jikanRes?.data) ? jikanRes.data : []) {
        const jType = String(j?.type || '').toLowerCase();
        if (jType.includes('novel')) continue;
        const oCode = jType === 'manhwa' ? 'KR' : jType === 'manhua' ? 'CN' : 'JP';
        const meta = getEdgeMangaOriginMeta(oCode, jType === 'one-shot' ? 'ONE_SHOT' : 'MANGA');
        const malId = Number(j?.mal_id || 0);
        if (!malId) continue;
        const titleEn = String(j?.title_english || j?.title || '').trim();
        pushUnique({
          _id: String(malId),
          anilistId: 0,
          malId,
          mediaType: 'manga',
          title: titleEn,
          englishTitle: titleEn,
          romajiTitle: String(j?.title || ''),
          nativeTitle: String(j?.title_japanese || ''),
          synonyms: Array.isArray(j?.title_synonyms) ? j.title_synonyms.slice(0, 6) : [],
          posterUrl: j?.images?.webp?.large_image_url || j?.images?.jpg?.large_image_url || '',
          bannerUrl: '',
          rating: j?.score ? Number(Number(j.score).toFixed(1)) : 8.0,
          status: normalizeEdgeMangaStatus(j?.status === 'Finished' ? 'FINISHED' : j?.status === 'On Hiatus' ? 'HIATUS' : 'RELEASING'),
          ...meta,
          genres: (Array.isArray(j?.genres) ? j.genres : []).map((g: any) => translateGenreToArabic(g?.name || '')).slice(0, 6),
          chaptersCount: typeof j?.chapters === 'number' ? j.chapters : null,
          volumesCount: typeof j?.volumes === 'number' ? j.volumes : null,
          releaseYear: j?.published?.prop?.from?.year || null,
        });
      }

      if (combined.length < 4) {
        const providerQ = searchTerms.find((s) => s.length >= 2) || rawQ;
        const azOrigin = getPrimaryAzoraOrigin();
        const olOrigin = getOlympusOrigins()[0] || 'https://fareeqx.com';
        const [azRes, olHtml] = await Promise.all([
          azOrigin && !isOriginCircuitOpen(azOrigin)
            ? fetchEdgeJsonSafe(`${azOrigin}/api/query?searchTerm=${encodeURIComponent(providerQ)}&perPage=8`, 4000, {
                'User-Agent': EDGE_STREAM_UA,
                Referer: `${azOrigin}/`,
              })
            : Promise.resolve(null),
          olOrigin && !isOriginCircuitOpen(olOrigin)
            ? fetchSiteHtml(`${olOrigin}/ajax/search?keyword=${encodeURIComponent(providerQ)}`, 4000).catch(() => '')
            : Promise.resolve(''),
        ]);
        for (const p of Array.isArray(azRes?.posts) ? azRes.posts : []) {
          if (!p?.slug || !p?.postTitle) continue;
          if (String(p?.seriesType || '').toUpperCase() === 'NOVEL') continue;
          const sType = String(p?.seriesType || '').toUpperCase();
          const oCode = sType === 'MANHWA' ? 'KR' : sType === 'MANHUA' ? 'CN' : 'KR';
          const meta = getEdgeMangaOriginMeta(oCode, 'MANGA');
          pushUnique({
            _id: `azora-series::${p.slug}`,
            anilistId: 0,
            malId: null,
            mediaType: 'manga',
            title: String(p.postTitle).trim(),
            englishTitle: String(p.postTitle).trim(),
            romajiTitle: Array.isArray(p.alternativeTitles) && p.alternativeTitles[0] ? String(p.alternativeTitles[0]) : '',
            synonyms: Array.isArray(p.alternativeTitles) ? p.alternativeTitles.map(String).slice(0, 6) : [],
            posterUrl: p.featuredImage ? buildEdgeMangaImageProxyUrl(String(p.featuredImage)) : '',
            bannerUrl: '',
            rating: 8.2,
            status: normalizeEdgeMangaStatus(p.seriesStatus),
            ...meta,
            genres: ['أكشن', 'فانتازيا'],
            chaptersCount: Number(p?._count?.chapters || 0) || null,
            releaseYear: null,
          });
        }
        if (olHtml) {
          const aRe = /<a\b[^>]*href=["']([^"']*\/series\/([^/"']+)[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
          let m: RegExpExecArray | null;
          while ((m = aRe.exec(olHtml)) !== null) {
            const slug = m[2];
            const inner = m[3];
            const txt = stripTags(inner);
            if (!slug || !txt || /رواية/.test(txt)) continue;
            const imgM = inner.match(/<img[^>]+(?:src|data-src)=["']([^"']+)["']/i);
            const meta = getEdgeMangaOriginMeta('KR', 'MANGA');
            pushUnique({
              _id: `olympus-series::${slug}`,
              anilistId: 0,
              malId: null,
              mediaType: 'manga',
              title: txt,
              englishTitle: txt,
              romajiTitle: '',
              posterUrl: imgM?.[1] ? buildEdgeMangaImageProxyUrl(imgM[1]) : '',
              bannerUrl: '',
              rating: 8.2,
              status: 'مستمر',
              ...meta,
              genres: ['أكشن', 'فانتازيا'],
              chaptersCount: null,
              releaseYear: null,
            });
          }
        }
      }
    }

    return edgeJson({
      success: true,
      data: combined,
      pagination: {
        has_next_page: Boolean(aniData?.Page?.pageInfo?.hasNextPage),
        current_page: page,
      },
    });
  } catch {
    if (q && q.length >= 2) {
      const mdRes = await fetchEdgeJsonSafe(
        `${EDGE_MANGADEX_API}/manga?title=${encodeURIComponent(q)}&limit=16&includes[]=cover_art&order[relevance]=desc&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica`,
        4800,
      );
      const mdItems = (Array.isArray(mdRes?.data) ? mdRes.data : [])
        .map(mapEdgeMangaDexSearchItem)
        .filter((item: any) => Boolean(item) && (!countryVar || item.countryOfOrigin === countryVar));
      if (mdItems.length > 0) {
        return edgeJson({
          success: true,
          data: mdItems,
          pagination: { has_next_page: false, current_page: 1 },
        });
      }
    }
    return edgeJson({ success: false, hybridFallback: true, data: [] }, 200, { 'X-Hybrid-Fallback': '1' });
  }
}

async function resolveEdgeAdaptedAnimeByTitle(
  titles: string[],
  excludeAniIds?: Set<number>,
): Promise<any | null> {
  const normCmp = (s: string) =>
    normalizeConfusableLatin(String(s || ''))
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  const cleanCandidates = Array.from(
    new Set(
      titles
        .map((t) => cleanAnimeTitle(normalizeConfusableLatin(String(t || ''))))
        .filter((t) => t && t.length >= 3),
    ),
  );
  if (cleanCandidates.length === 0) return null;
  const targetNorms = cleanCandidates.map(normCmp).filter((n) => n.length >= 3);
  if (targetNorms.length === 0) return null;

  try {
    const qRes = await queryAniListEdge(
      `query ($s: String) {
        Page(page: 1, perPage: 8) {
          media(search: $s, type: ANIME, isAdult: false, sort: [SEARCH_MATCH, POPULARITY_DESC]) {
            id idMal format episodes seasonYear
            title { english romaji }
            synonyms
            coverImage { large extraLarge }
            relations { edges { relationType node { id type } } }
          }
        }
      }`,
      { s: cleanCandidates[0] },
    ).catch(() => null);
    const list: any[] = Array.isArray(qRes?.Page?.media) ? qRes.Page.media : [];
    const fmtRank = (f: string) =>
      f === 'TV' ? 0 : f === 'ONA' ? 1 : f === 'MOVIE' ? 2 : f === 'TV_SHORT' ? 3 : f === 'OVA' ? 4 : f === 'SPECIAL' ? 5 : 9;

    const scored = list
      .filter((a: any) => a && a.id && !['MUSIC', 'CM', 'PV'].includes(String(a.format || '').toUpperCase()))
      .map((a: any) => {
        const backLinked =
          excludeAniIds &&
          (a.relations?.edges || []).some(
            (e: any) => e?.node?.type === 'MANGA' && excludeAniIds.has(Number(e.node.id)),
          );
        const aNorms = [a.title?.english, a.title?.romaji, ...(Array.isArray(a.synonyms) ? a.synonyms.slice(0, 4) : [])]
          .filter(Boolean)
          .map(normCmp)
          .filter((x) => x.length >= 3);
        const exactMatch = targetNorms.some((tn) => aNorms.some((an) => an === tn));
        const sharedRoot = targetNorms.some((tn) =>
          aNorms.some((an) => tn.length >= 6 && (an.includes(tn) || tn.includes(an))),
        );
        if (!backLinked && !exactMatch && !sharedRoot) return null;
        let sc = backLinked ? 200 : exactMatch ? 120 : 60;
        sc -= fmtRank(String(a.format || 'TV').toUpperCase()) * 5;
        return { a, sc };
      })
      .filter(Boolean) as Array<{ a: any; sc: number }>;

    scored.sort((x, y) => y.sc - x.sc);
    const best = scored[0]?.a;
    if (!best) return null;
    return {
      id: best.idMal ? String(best.idMal) : `al-${best.id}`,
      anilistId: Number(best.id) || undefined,
      malId: best.idMal ? String(best.idMal) : undefined,
      title: best.title?.english || best.title?.romaji || 'Anime',
      posterUrl: best.coverImage?.extraLarge || best.coverImage?.large || '',
      format: best.format || 'TV',
      episodes: best.episodes || null,
      year: best.seasonYear || null,
    };
  } catch {
    return null;
  }
}

function pickBestEdgeAdaptedAnime(edges: any[]): any | null {
  const candidates = (edges || []).filter((edge: any) => {
    const node = edge?.node;
    const relType = String(edge?.relationType || '').toUpperCase();
    const fmt = String(node?.format || '').toUpperCase();
    return node && node.type === 'ANIME' && (relType === 'ADAPTATION' || relType === 'SOURCE') && fmt !== 'MUSIC' && fmt !== 'CM';
  });
  if (candidates.length === 0) return null;
  const fmtRank = (f: string) =>
    f === 'TV' ? 0 : f === 'ONA' ? 1 : f === 'MOVIE' ? 2 : f === 'TV_SHORT' ? 3 : f === 'OVA' ? 4 : f === 'SPECIAL' ? 5 : 9;
  candidates.sort((a: any, b: any) => {
    const ra = fmtRank(String(a.node?.format || 'TV').toUpperCase());
    const rb = fmtRank(String(b.node?.format || 'TV').toUpperCase());
    if (ra !== rb) return ra - rb;
    return Number(a.node?.seasonYear || 9999) - Number(b.node?.seasonYear || 9999);
  });
  const node = candidates[0].node;
  return {
    id: node.idMal ? String(node.idMal) : `al-${node.id}`,
    anilistId: Number(node.id) || undefined,
    malId: node.idMal ? String(node.idMal) : undefined,
    title: node.title?.english || node.title?.romaji || 'Anime',
    posterUrl: node.coverImage?.extraLarge || node.coverImage?.large || '',
    format: node.format || 'TV',
    episodes: node.episodes || null,
    year: node.seasonYear || null,
  };
}

export async function handleEdgeMangaDetails(rawId: string): Promise<Response> {
  const cleanId = decodeURIComponent(String(rawId || '')).replace(/^\/+|\/+$/g, '').trim();
  if (!cleanId) return edgeJson({ success: false, message: 'معرف المانجا مطلوب.' }, 400);

  if (cleanId.startsWith('azora-series::') || cleanId.startsWith('olympus-series::')) {
    const isAz = cleanId.startsWith('azora-series::');
    const slug = cleanId.split('::')[1] || '';
    if (slug) {
      if (isAz) {
        const term = slug.replace(/-/g, ' ').trim();
        let qJson: any = null;
        for (const azHost of getAzoraOrigins()) {
          qJson = await fetchEdgeJsonSafe(`${azHost}/api/query?searchTerm=${encodeURIComponent(term)}&perPage=15`, 5000, {
            'User-Agent': EDGE_STREAM_UA,
            Referer: `${azHost}/`,
          });
          if (Array.isArray(qJson?.posts)) break;
        }
        const post = (Array.isArray(qJson?.posts) ? qJson.posts : []).find((p: any) => String(p?.slug || '') === slug) || qJson?.posts?.[0];
        if (post) {
          const sType = String(post.seriesType || '').toUpperCase();
          const oCode = sType === 'MANHWA' ? 'KR' : sType === 'MANHUA' ? 'CN' : 'KR';
          const meta = getEdgeMangaOriginMeta(oCode, 'MANGA');
          const rawDesc = stripTags(String(post.postContent || post.description || ''));
          const azTitle = String(post.postTitle || term).trim();
          const azAlts = Array.isArray(post.alternativeTitles) ? post.alternativeTitles.map(String).slice(0, 8) : [];
          const [desc, adaptedAnime] = await Promise.all([
            rawDesc ? translateSynopsisEdge(rawDesc).catch(() => rawDesc) : Promise.resolve('لا توجد قصة متاحة لهذا العمل حالياً.'),
            resolveEdgeAdaptedAnimeByTitle([azTitle, term, ...azAlts]).catch(() => null),
          ]);
          return edgeJson({
            success: true,
            data: {
              _id: cleanId,
              anilistId: 0,
              malId: null,
              mangadexId: null,
              mediaType: 'manga',
              title: azTitle,
              englishTitle: azTitle,
              romajiTitle: azAlts[0] || '',
              synonyms: azAlts,
              posterUrl: post.featuredImage ? buildEdgeMangaImageProxyUrl(String(post.featuredImage)) : '',
              bannerUrl: '',
              description: desc,
              rating: 8.2,
              status: normalizeEdgeMangaStatus(post.seriesStatus),
              ...meta,
              genres: ['أكشن', 'فانتازيا'],
              authors: [],
              characters: [],
              related: [],
              recommendations: [],
              adaptedAnime,
              chaptersCount: Number(post?._count?.chapters || 0) || null,
              releaseYear: null,
            },
          });
        }
      } else {
        for (const host of getOlympusOrigins()) {
          const html = await fetchSiteHtml(`${host}/series/${encodeURIComponent(slug)}`, 5000).catch(() => '');
          if (!html) continue;
          const titleM = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || html.match(/property=["']og:title["'][^>]*content=["']([^"']+)["']/i);
          const imgM = html.match(/property=["']og:image["'][^>]*content=["']([^"']+)["']/i);
          const title = titleM ? stripTags(titleM[1]) : slug.replace(/-/g, ' ');
          const meta = getEdgeMangaOriginMeta('KR', 'MANGA');
          const adaptedAnime = await resolveEdgeAdaptedAnimeByTitle([title, slug.replace(/-/g, ' ')]).catch(() => null);
          return edgeJson({
            success: true,
            data: {
              _id: cleanId,
              anilistId: 0,
              malId: null,
              mangadexId: null,
              mediaType: 'manga',
              title,
              englishTitle: title,
              romajiTitle: '',
              synonyms: [],
              posterUrl: imgM?.[1] ? buildEdgeMangaImageProxyUrl(imgM[1]) : '',
              bannerUrl: '',
              description: 'عمل متوفر للقراءة داخل المنصة.',
              rating: 8.2,
              status: 'مستمر',
              ...meta,
              genres: ['أكشن', 'فانتازيا'],
              authors: [],
              characters: [],
              related: [],
              recommendations: [],
              adaptedAnime,
              chaptersCount: null,
              releaseYear: null,
            },
          });
        }
      }
    }
  }

  const alPrefMatch = cleanId.match(/^al-(\d+)$/i);
  const malPrefMatch = cleanId.match(/^mal-(\d+)$/i);
  const isAlPref = Boolean(alPrefMatch);
  const isMalPref = Boolean(malPrefMatch);
  const isNumeric = /^\d+$/.test(cleanId);
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanId);

  let media: any = null;
  try {
    if (isAlPref) {
      const d1 = await queryAniListEdge(
        `query ($id: Int) { Media(id: $id, type: MANGA) { ${EDGE_MANGA_DETAILS_FIELDS} } }`,
        { id: Number(alPrefMatch![1]) },
      ).catch(() => null);
      if (d1?.Media) media = d1.Media;
    } else if (isMalPref) {
      const d2 = await queryAniListEdge(
        `query ($idMal: Int) { Media(idMal: $idMal, type: MANGA) { ${EDGE_MANGA_DETAILS_FIELDS} } }`,
        { idMal: Number(malPrefMatch![1]) },
      ).catch(() => null);
      if (d2?.Media) media = d2.Media;
    } else if (isNumeric) {
      const num = Number(cleanId);
      const d1 = await queryAniListEdge(
        `query ($id: Int) { Media(id: $id, type: MANGA) { ${EDGE_MANGA_DETAILS_FIELDS} } }`,
        { id: num },
      ).catch(() => null);
      if (d1?.Media) media = d1.Media;
      if (!media) {
        const d2 = await queryAniListEdge(
          `query ($idMal: Int) { Media(idMal: $idMal, type: MANGA) { ${EDGE_MANGA_DETAILS_FIELDS} } }`,
          { idMal: num },
        ).catch(() => null);
        if (d2?.Media) media = d2.Media;
      }
    } else if (!isUuid) {
      media = await searchEdgeAniListMediaByQuery(cleanId, EDGE_MANGA_DETAILS_FIELDS, 'MANGA').catch(() => null);
    }
  } catch {}

  if (!media) {
    let m: any = null;
    if (isUuid) {
      const mdRes = await fetchEdgeJsonSafe(
        `${EDGE_MANGADEX_API}/manga/${cleanId}?includes[]=cover_art&includes[]=author&includes[]=artist`,
        6000,
      );
      m = mdRes?.data || null;
    } else if (!isNumeric && !isAlPref && !isMalPref) {
      const cleanQ = cleanAnimeTitle(normalizeConfusableLatin(cleanId.replace(/^search-/i, '').replace(/-/g, ' '))).trim();
      if (cleanQ.length >= 2) {
        const mdSearch = await fetchEdgeJsonSafe(
          `${EDGE_MANGADEX_API}/manga?title=${encodeURIComponent(cleanQ)}&limit=5&includes[]=cover_art&includes[]=author&includes[]=artist&order[relevance]=desc&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica`,
          5500,
        );
        m = Array.isArray(mdSearch?.data) ? mdSearch.data[0] : null;
      }
    }
    if (m) {
      const alId = m?.attributes?.links?.al;
      if (alId && /^\d+$/.test(String(alId)) && String(alId) !== cleanId) {
        return handleEdgeMangaDetails(String(alId));
      }
      const titleObj = m?.attributes?.title || {};
      const title = String(titleObj.en || titleObj['ja-ro'] || Object.values(titleObj)[0] || 'Manga');
      const altArr: any[] = Array.isArray(m?.attributes?.altTitles) ? m.attributes.altTitles : [];
      const synonyms = altArr.flatMap((a) => Object.values(a || {}) as string[]).filter(Boolean).slice(0, 8);
      const coverRel = (m?.relationships || []).find((r: any) => r.type === 'cover_art');
      const fileName = coverRel?.attributes?.fileName;
      const posterUrl = fileName
        ? buildEdgeMangaImageProxyUrl(`https://uploads.mangadex.org/covers/${m.id}/${fileName}.512.jpg`)
        : '';
      const rawDesc = String(m?.attributes?.description?.ar || m?.attributes?.description?.en || '');
      const [desc, adaptedAnime] = await Promise.all([
        rawDesc ? translateSynopsisEdge(rawDesc).catch(() => rawDesc) : Promise.resolve('لا توجد قصة متاحة.'),
        resolveEdgeAdaptedAnimeByTitle([title, String(titleObj['ja-ro'] || ''), ...synonyms.slice(0, 3)]).catch(() => null),
      ]);
      const langCode = String(m?.attributes?.originalLanguage || 'ja').toLowerCase();
      const originCode = langCode === 'ko' ? 'KR' : langCode === 'zh' || langCode === 'zh-hk' ? 'CN' : 'JP';
      const meta = getEdgeMangaOriginMeta(originCode, 'MANGA');
      const tags = Array.isArray(m?.attributes?.tags)
        ? m.attributes.tags.map((t: any) => String(t?.attributes?.name?.en || '')).filter(Boolean)
        : [];
      const lastCh = Number(m?.attributes?.lastChapter || 0);
      return edgeJson({
        success: true,
        data: {
          _id: isUuid ? m.id : cleanId,
          anilistId: 0,
          malId: Number(m?.attributes?.links?.mal || 0) || null,
          mangadexId: m.id,
          mediaType: 'manga',
          title,
          englishTitle: title,
          romajiTitle: String(titleObj['ja-ro'] || ''),
          synonyms,
          posterUrl,
          bannerUrl: '',
          description: desc,
          rating: 8.2,
          status: normalizeEdgeMangaStatus(m?.attributes?.status),
          ...meta,
          genres: tags.length > 0 ? tags.map((g: string) => translateGenreToArabic(g)).slice(0, 6) : ['أكشن', 'فانتازيا'],
          authors: (m?.relationships || [])
            .filter((r: any) => r.type === 'author' || r.type === 'artist')
            .slice(0, 4)
            .map((r: any) => ({ name: r?.attributes?.name || '', role: r.type === 'artist' ? 'رسام' : 'مؤلف' }))
            .filter((a: any) => a.name),
          characters: [],
          related: [],
          recommendations: [],
          adaptedAnime,
          chaptersCount: Number.isFinite(lastCh) && lastCh > 0 ? lastCh : null,
          releaseYear: m?.attributes?.year || null,
        },
      });
    }
  }

  if (!media) {
    return edgeJson({ success: false, hybridFallback: true, message: 'لم يتم العثور على المانجا المطلوبة.' }, 200, {
      'X-Hybrid-Fallback': '1',
    });
  }

  const mapped = mapEdgeMangaNode(media)!;
  const rawDesc = String(media.description || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\(Source:.*?\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  const translatePromise = rawDesc
    ? translateSynopsisEdge(rawDesc).catch(() => rawDesc)
    : Promise.resolve('لا توجد قصة متاحة لهذا العمل حالياً.');

  const authors = (media.staff?.edges || [])
    .filter((e: any) => /story|art|author|original creator/i.test(String(e?.role || '')))
    .slice(0, 4)
    .map((e: any) => ({
      name: e?.node?.name?.full || '',
      role: /art/i.test(String(e?.role || '')) ? 'رسام' : /story/i.test(String(e?.role || '')) ? 'مؤلف' : 'القصة والرسم',
    }))
    .filter((a: any) => a.name);

  const characters = (media.characters?.edges || []).map((e: any) => ({
    id: e?.node?.id,
    name: e?.node?.name?.full || 'Character',
    role: e?.role === 'MAIN' ? 'رئيسي' : 'مساند',
    imageUrl: e?.node?.image?.large || '',
  }));

  let adaptedAnime: any = pickBestEdgeAdaptedAnime(media.relations?.edges || []);
  const related: any[] = [];
  const seenRel = new Set<number>();

  for (const edge of media.relations?.edges || []) {
    const node = edge?.node;
    if (!node) continue;
    const relType = String(edge?.relationType || '').toUpperCase();
    if (node.type === 'MANGA' && relType !== 'CHARACTER') {
      const rid = Number(node.id);
      if (!rid || seenRel.has(rid)) continue;
      seenRel.add(rid);
      const rMeta = getEdgeMangaOriginMeta(node.countryOfOrigin, node.format);
      related.push({
        id: String(rid),
        title: node.title?.english || node.title?.romaji || 'Manga',
        posterUrl: node.coverImage?.extraLarge || node.coverImage?.large || '',
        originLabel: rMeta.originLabel,
        relation:
          relType === 'SEQUEL'
            ? 'تكملة'
            : relType === 'PREQUEL'
            ? 'قصة سابقة'
            : relType === 'SPIN_OFF'
            ? 'عمل فرعي'
            : relType === 'SIDE_STORY'
            ? 'قصة جانبية'
            : 'عمل مرتبط',
        year: node.startDate?.year || null,
      });
    }
  }

  const recommendations = (media.recommendations?.nodes || [])
    .map((n: any) => n?.mediaRecommendation)
    .filter((r: any) => r && r.type === 'MANGA')
    .map((rec: any) => {
      const rMeta = getEdgeMangaOriginMeta(rec.countryOfOrigin, rec.format);
      return {
        _id: String(rec.id),
        title: rec.title?.english || rec.title?.romaji || 'Manga',
        posterUrl: rec.coverImage?.extraLarge || rec.coverImage?.large || '',
        rating: rec.averageScore ? Number((rec.averageScore / 10).toFixed(1)) : 8.0,
        originLabel: rMeta.originLabel,
      };
    });

  const mdPool = [
    mapped.englishTitle || '',
    mapped.romajiTitle || '',
    mapped.title,
    ...(mapped.synonyms || []).filter((s: string) => /[a-zA-Z]{3,}/.test(s)).slice(0, 2),
  ].filter(Boolean);

  const [mangadexId, fallbackAdapted] = await Promise.all([
    Promise.race([
      resolveEdgeMangaDexUuid(mdPool, mapped.anilistId, mapped.releaseYear).catch(() => null),
      new Promise<null>((r) => setTimeout(() => r(null), 4200)),
    ]),
    adaptedAnime
      ? Promise.resolve(adaptedAnime)
      : Promise.race([
          resolveEdgeAdaptedAnimeByTitle(
            [mapped.englishTitle || '', mapped.romajiTitle || '', mapped.title],
            new Set([Number(media.id || 0)].filter(Boolean)),
          ).catch(() => null),
          new Promise<null>((r) => setTimeout(() => r(null), 2500)),
        ]),
  ]);
  if (!adaptedAnime && fallbackAdapted) adaptedAnime = fallbackAdapted;

  const description = rawDesc
    ? await Promise.race([translatePromise, Promise.resolve(rawDesc)])
    : 'لا توجد قصة متاحة لهذا العمل حالياً.';

  return edgeJson({
    success: true,
    data: {
      ...mapped,
      mangadexId,
      description,
      authors,
      characters,
      related,
      recommendations,
      adaptedAnime,
    },
  });
}

export async function handleEdgeMangaChapters(url: URL): Promise<Response> {
  const rawId = (url.searchParams.get('mangaId') || '').trim();
  const bypassEdgeCache =
    url.searchParams.get('refresh') === '1' ||
    url.searchParams.get('refresh') === 'true' ||
    url.searchParams.get('fresh') === '1';
  let mdId = (url.searchParams.get('mangadexId') || '').trim() || null;
  if (!mdId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawId)) {
    mdId = rawId;
  }
  if (!mdId && /^\d+$/.test(rawId) && !bypassEdgeCache) {
    mdId = edgeRamGet<string>(`edge_md_uuid_v1:${rawId}`) || null;
  }

  const edgeChaptersKey = rawId || mdId || (url.searchParams.get('title') || '').trim().toLowerCase();
  if (!bypassEdgeCache && edgeChaptersKey) {
    const cachedChapters = edgeRamGet<{ success: boolean; mangadexId: string | null; chapters: any[] }>(
      `edge_mch_v6:${edgeChaptersKey}`,
    );
    if (cachedChapters && Array.isArray(cachedChapters.chapters) && cachedChapters.chapters.length > 0) {
      return edgeJson(cachedChapters);
    }
  }

  const candidateSet = new Set<string>();
  const pushTitle = (t?: string | null) => {
    const clean = cleanAnimeTitle(normalizeConfusableLatin(String(t || ''))).trim();
    if (clean.length >= 2 && /[a-zA-Z0-9\u0600-\u06FF]/.test(clean)) candidateSet.add(clean);
  };
  pushTitle(url.searchParams.get('title'));
  pushTitle(url.searchParams.get('altTitle'));
  const synsRaw = url.searchParams.get('synonyms') || '';
  for (const s of synsRaw.split('||')) pushTitle(s);
  if (rawId.startsWith('azora-series::') || rawId.startsWith('olympus-series::')) {
    pushTitle((rawId.split('::')[1] || '').replace(/-/g, ' '));
  }

  let releaseYear: number | null = null;
  let expectedChaptersCount = 0;
  if ((candidateSet.size === 0 || !mdId) && /^\d+$/.test(rawId)) {
    const ani = await queryAniListEdge(
      `query ($id: Int) { Media(id: $id, type: MANGA) { title { english romaji } synonyms chapters startDate { year } } }`,
      { id: Number(rawId) },
    ).catch(() => null);
    if (ani?.Media) {
      pushTitle(ani.Media.title?.english);
      pushTitle(ani.Media.title?.romaji);
      for (const s of Array.isArray(ani.Media.synonyms) ? ani.Media.synonyms : []) pushTitle(s);
      releaseYear = ani.Media.startDate?.year || null;
      expectedChaptersCount = Number(ani.Media.chapters || 0) || 0;
    }
  }

  const expandedTitles: string[] = [];
  for (const t of candidateSet) {
    expandedTitles.push(t);
    const parts = t.split(/\s*[:–—]\s*/);
    if (parts[0]?.trim().length >= 4 && parts[0].trim() !== t) expandedTitles.push(parts[0].trim());
    if (parts[1]?.trim().length >= 5 && !/^\d+$/.test(parts[1].trim())) expandedTitles.push(parts[1].trim());
  }
  const cleanTitles = Array.from(new Set(expandedTitles)).slice(0, 10);
  const normTargets = Array.from(new Set(cleanTitles.map(stripEdgeMangaTitleWrappers).filter((k) => k.length >= 2)));

  if (!mdId && cleanTitles.length > 0) {
    mdId = await Promise.race([
      resolveEdgeMangaDexUuid(cleanTitles.filter((t) => /[a-zA-Z0-9]/.test(t)), /^\d+$/.test(rawId) ? rawId : null, releaseYear).catch(() => null),
      new Promise<null>((r) => setTimeout(() => r(null), 4200)),
    ]);
  }
  if (mdId && /^\d+$/.test(rawId)) {
    edgeRamSet(`edge_md_uuid_v1:${rawId}`, mdId, 6 * 3600 * 1000);
  }

  const spinoffMarkersEdge = ['ragnarok', 'arise', 'novel', 'side story', 'spin off', 'doujinshi', 'after story', 'gaiden', 'fan made'];

  const scoreMatch = (cand: string, extraPenalty: string[] = []): number => {
    const cRawNorm = normMangaTitleKeyEdge(cand);
    const cNorm = stripEdgeMangaTitleWrappers(cand);
    if (!cNorm || cNorm.length < 2) return 0;
    const cWords = cNorm.split(' ').filter(Boolean);
    let best = 0;
    for (const tNorm of normTargets) {
      if (cNorm === tNorm) {
        best = Math.max(best, 120);
        continue;
      }
      const tWords = tNorm.split(' ').filter(Boolean);
      if (tWords.length === 1 && cWords.length >= 2 && cWords[0] === tWords[0]) {
        const rest = cWords.slice(1).join(' ');
        if (/^(manga|manhwa|manhua|colored|digital colored|ar|\d+)$/i.test(rest)) {
          best = Math.max(best, 95);
        }
        continue;
      }
      const minLen = Math.min(cNorm.length, tNorm.length);
      const ratio = minLen / Math.max(cNorm.length, tNorm.length, 1);
      if (minLen >= 4 && ratio >= 0.45 && (cNorm.startsWith(tNorm) || tNorm.startsWith(cNorm))) {
        const diff = Math.abs(cNorm.length - tNorm.length);
        const extraWords = Math.abs(cWords.length - tWords.length);
        best = Math.max(best, Math.max(45, 96 - diff - extraWords * 10));
      } else if (minLen >= 5 && ratio >= 0.5 && (cNorm.includes(tNorm) || tNorm.includes(cNorm))) {
        best = Math.max(best, 64);
      }
    }
    for (const term of [...spinoffMarkersEdge, ...extraPenalty]) {
      const candHas = cRawNorm.includes(term);
      const targetHas = normTargets.some((t) => t.includes(term));
      if (candHas !== targetHas && (candHas || spinoffMarkersEdge.includes(term))) {
        best -= 75;
      }
    }
    if (best > 0 && /\b(?:digital\s+)?colored\b/i.test(cRawNorm) && !normTargets.some((t) => /\bcolored\b/i.test(t))) {
      best -= 6;
    }
    return best;
  };

  const detectSplitSeasonEdge = (candidateTitle: string): number | null => {
    if (normTargets.some((t) => /\b(?:s|season|part)\s*\d+\b/i.test(t))) return null;
    const cNorm = normMangaTitleKeyEdge(candidateTitle);
    const m = cNorm.match(/^(.+?)\s+(?:(?:s|season|part)\s*(\d{1,2})|(\d{1,2}))$/i);
    if (!m) return null;
    const sNum = Number(m[2] || m[3]);
    if (!Number.isFinite(sNum) || sNum < 1 || sNum > 15) return null;
    return normTargets.includes(m[1].trim()) ? sNum : null;
  };

  const mergeSplitSeasonsEdge = (segments: { seasonNum: number; items: any[] }[]): any[] => {
    const ordered = [...segments].sort((a, b) => a.seasonNum - b.seasonNum);
    const combined: any[] = [];
    let offset = 0;
    for (let idx = 0; idx < ordered.length; idx++) {
      const seg = ordered[idx];
      const asc = [...seg.items].sort((a, b) => a.chapterNumber - b.chapterNumber);
      const segMin = asc[0]?.chapterNumber ?? 0;
      const segMax = asc[asc.length - 1]?.chapterNumber ?? 0;
      const resets = idx > 0 && segMin <= 2 && offset > 5;
      const applied = resets ? offset : 0;
      for (const ch of asc) {
        const mapped = applied > 0 ? (ch.chapterNumber <= 0 ? applied + 0.5 : applied + ch.chapterNumber) : ch.chapterNumber;
        const numStr = Number.isInteger(mapped) ? String(mapped) : String(Number(mapped.toFixed(2)));
        combined.push({ ...ch, num: numStr, chapterNumber: mapped, title: `الموسم ${seg.seasonNum} · ${ch.title}` });
      }
      offset = resets || idx === 0 ? (applied > 0 ? applied : 0) + Math.max(Math.floor(segMax), asc.length) : Math.max(offset, Math.floor(segMax));
    }
    return combined;
  };

  const fetchMdFeed = async (lang: 'ar' | 'en'): Promise<any[]> => {
    if (!mdId) return [];
    const collected: any[] = [];
    for (let b = 0; b < 8; b++) {
      const offset = b * 500;
      const json = await fetchEdgeJsonSafe(
        `${EDGE_MANGADEX_API}/manga/${mdId}/feed?limit=500&offset=${offset}&translatedLanguage[]=${lang}&order[chapter]=desc&includes[]=scanlation_group&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica`,
        6500,
      );
      const batch: any[] = Array.isArray(json?.data) ? json.data : [];
      if (batch.length === 0) break;
      collected.push(...batch);
      if (batch.length < 500 || (Number(json?.total || 0) > 0 && offset + batch.length >= Number(json.total))) break;
    }
    return collected;
  };

  const fetchAzoraEdge = async (): Promise<{ score: number; items: any[] }> => {
    if (cleanTitles.length === 0) return { score: 0, items: [] };
    const azOrigins = getAzoraOrigins();
    if (azOrigins.length === 0) return { score: 0, items: [] };
    for (const qt of cleanTitles.slice(0, 4)) {
      let activeAzOrigin = azOrigins[0];
      let qJson: any = null;
      for (const candidateOrigin of azOrigins) {
        const res = await fetchEdgeJsonSafe(
          `${candidateOrigin}/api/query?searchTerm=${encodeURIComponent(qt)}&perPage=12`,
          5500,
          { 'User-Agent': EDGE_STREAM_UA, Referer: `${candidateOrigin}/` },
        );
        if (Array.isArray(res?.posts)) {
          activeAzOrigin = candidateOrigin;
          qJson = res;
          break;
        }
      }
      const posts: any[] = Array.isArray(qJson?.posts) ? qJson.posts : [];
      const hits = posts
        .filter((p) => String(p?.seriesType || '').toUpperCase() !== 'NOVEL')
        .map((p) => {
          const alts = [p.postTitle, ...(Array.isArray(p.alternativeTitles) ? p.alternativeTitles : [])].filter(Boolean);
          return { p, s: Math.max(0, ...alts.map((a) => scoreMatch(String(a)))) };
        })
        .filter((x) => x.s >= 58)
        .sort((a, b) => b.s - a.s);
      for (const hit of hits.slice(0, 3)) {
        if (!hit?.p?.id || !hit?.p?.slug) continue;
        const chapters: any[] = [];
        for (let skip = 0; skip < 4500; skip += 500) {
          const chJson = await fetchEdgeJsonSafe(
            `${activeAzOrigin}/api/chapters?postId=${hit.p.id}&take=500${skip > 0 ? `&skip=${skip}` : ''}`,
            6000,
            { 'User-Agent': EDGE_STREAM_UA, Referer: `${activeAzOrigin}/` },
          );
          const list: any[] = Array.isArray(chJson?.post?.chapters) ? chJson.post.chapters : [];
          if (list.length === 0) break;
          for (const ch of list) {
            if (ch.isLocked || ch.isAccessible === false || ch.isShortLinkLocked || Number(ch.price || 0) > 0) continue;
            const numStr = String(ch.number);
            const chNum = Number(ch.number);
            chapters.push({
              id: `azora::${hit.p.slug}::${ch.slug}`,
              num: numStr,
              chapterNumber: Number.isFinite(chNum) ? chNum : 0,
              volume: null,
              title: ch.title ? String(ch.title).trim() : `الفصل ${numStr}`,
              language: 'ar',
              languageLabel: 'عربي',
              pagesCount: 0,
              publishAt: ch.createdAt || new Date().toISOString(),
            });
          }
          if (list.length < 500) break;
        }
        if (chapters.length > 0) return { score: hit.s, items: chapters };
      }
    }
    return { score: 0, items: [] };
  };

  const fetchOlympusEdge = async (): Promise<{ score: number; items: any[] }> => {
    if (cleanTitles.length === 0) return { score: 0, items: [] };
    for (const qt of cleanTitles.slice(0, 4)) {
      let sHtml = '';
      for (const host of getOlympusOrigins()) {
        try {
          const sRes = await fetchEdgeTimeout(
            `${host}/ajax/search?keyword=${encodeURIComponent(qt.replace(/[:'’"`]+/g, ' ').trim())}`,
            { headers: { 'User-Agent': EDGE_STREAM_UA, Accept: 'text/html', Referer: `${host}/` } },
            5000,
          );
          if (sRes.ok) {
            sHtml = await sRes.text();
            if (sHtml && /\/series\//i.test(sHtml)) break;
          }
        } catch {}
      }
      if (!sHtml) continue;
      const aRe = /<a\b[^>]*href=["']([^"']*\/series\/([^/"']+)[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
      let m: RegExpExecArray | null;
      const cands: { slug: string; origin: string; sc: number }[] = [];
      while ((m = aRe.exec(sHtml)) !== null) {
        const href = m[1];
        const slug = m[2];
        const txt = stripTags(m[3]);
        if (!slug || /رواية/.test(txt)) continue;
        const sc = scoreMatch(txt);
        if (sc >= 58) {
          cands.push({
            slug,
            origin: /^https?:\/\/olympustaff\.com/i.test(href) ? 'https://olympustaff.com' : (getOlympusOrigins()[0] || 'https://fareeqx.com'),
            sc,
          });
        }
      }
      cands.sort((a, b) => b.sc - a.sc);
      for (const cand of cands.slice(0, 3)) {
        try {
          const out: any[] = [];
          const seen = new Set<string>();
          const parseOlHtml = (html: string) => {
            const chRe = /href=["'][^"']*\/series\/[^/"']+\/(\d+(?:\.\d+)?)\/?["']/gi;
            let cm: RegExpExecArray | null;
            while ((cm = chRe.exec(html)) !== null) {
              const numStr = cm[1];
              if (seen.has(numStr)) continue;
              seen.add(numStr);
              out.push({
                id: `olympus::${cand.slug}::${numStr}`,
                num: numStr,
                chapterNumber: parseFloat(numStr) || 0,
                volume: null,
                title: `الفصل ${numStr}`,
                language: 'ar',
                languageLabel: 'عربي',
                pagesCount: 0,
                publishAt: new Date().toISOString(),
              });
            }
          };

          const p1 = await fetchSiteHtml(`${cand.origin}/series/${cand.slug}`, 5500).catch(() => '');
          if (!p1) continue;
          parseOlHtml(p1);
          let maxPage = 1;
          const pgRe = /[?&]page=(\d+)/g;
          let pm: RegExpExecArray | null;
          while ((pm = pgRe.exec(p1)) !== null) maxPage = Math.max(maxPage, Number(pm[1]) || 1);
          const cap = Math.min(maxPage, 75);
          for (let startP = 2; startP <= cap; startP += 4) {
            const batch: number[] = [];
            for (let p = startP; p < startP + 4 && p <= cap; p++) batch.push(p);
            const pagesHtml = await Promise.all(
              batch.map((p) => fetchSiteHtml(`${cand.origin}/series/${cand.slug}?page=${p}`, 4500).catch(() => '')),
            );
            for (const h of pagesHtml) if (h) parseOlHtml(h);
          }
          if (out.length > 0) return { score: cand.sc, items: out };
        } catch {}
      }
    }
    return { score: 0, items: [] };
  };

  const fetchOnmaEdge = async (): Promise<{ score: number; items: any[] }> => {
    if (cleanTitles.length === 0) return { score: 0, items: [] };
    const fetchOnmaPage = async (slug: string): Promise<any[]> => {
      const html = await fetchSiteHtml(`https://onma.me/manga/${encodeURIComponent(slug)}`, 6500).catch(() => '');
      if (!html) return [];
      const out: any[] = [];
      const seen = new Set<string>();
      const chRe = /<a\b[^>]*href=["'](https?:\/\/onma\.me\/manga\/([^/"']+)\/([^/"']+)\/?)["'][^>]*>([\s\S]*?)<\/a>/gi;
      let cm: RegExpExecArray | null;
      while ((cm = chRe.exec(html)) !== null) {
        const sSlug = cm[2];
        const chSlug = cm[3];
        if (!sSlug || !chSlug || /downloads|shrinkme/i.test(cm[1])) continue;
        const txt = stripTags(cm[4]);
        const numStr = extractMangaChapterNumberToken(txt, chSlug);
        if (!numStr) continue;
        const chNum = parseFloat(numStr);
        if (!Number.isFinite(chNum) || seen.has(numStr)) continue;
        seen.add(numStr);
        out.push({
          id: `onma::${sSlug}::${chSlug}`,
          num: numStr,
          chapterNumber: chNum,
          volume: null,
          title: txt.replace(/^\d+(?:\.\d+)?\s*[:–—-]\s*/, '').trim() || `الفصل ${numStr}`,
          language: 'ar',
          languageLabel: 'عربي',
          pagesCount: 0,
          publishAt: new Date().toISOString(),
        });
      }
      return out;
    };

    for (const qt of cleanTitles.slice(0, 4)) {
      const qJson = await fetchEdgeJsonSafe(
        `https://onma.me/search?query=${encodeURIComponent(qt)}`,
        5000,
        { 'User-Agent': EDGE_STREAM_UA, Referer: 'https://onma.me/' },
      );
      const suggs: any[] = Array.isArray(qJson?.suggestions) ? qJson.suggestions : [];
      const hits: { slug: string; title: string; score: number; seasonNum: number | null }[] = [];
      for (const s of suggs) {
        const val = String(s?.value || '').trim();
        const slug = String(s?.data || '').trim();
        if (!val || !slug) continue;
        const seasonNum = detectSplitSeasonEdge(val);
        let sc = scoreMatch(val, ['sbs', 'vivre card', 'aces story', 'episode a', 'crossover', 'toriko', 'french', 'english']);
        if (seasonNum !== null && sc < 110) sc = 112;
        if (sc >= 58) hits.push({ slug, title: val, score: sc, seasonNum });
      }
      if (hits.length === 0) continue;
      hits.sort((a, b) => b.score - a.score);

      const sMap = new Map<number, typeof hits[0]>();
      for (const h of hits) {
        if (h.seasonNum !== null && !sMap.has(h.seasonNum)) sMap.set(h.seasonNum, h);
      }
      if (sMap.size >= 1 && !sMap.has(1)) {
        const baseExact = hits.find((h) => h.seasonNum === null && normTargets.includes(stripEdgeMangaTitleWrappers(h.title)));
        if (baseExact) sMap.set(1, baseExact);
      }
      if (sMap.size >= 2) {
        const segs = await Promise.all(
          Array.from(sMap.entries())
            .sort((a, b) => a[0] - b[0])
            .map(async ([sNum, e]) => ({ seasonNum: sNum, score: e.score, items: await fetchOnmaPage(e.slug) })),
        );
        const nonEmpty = segs.filter((s) => s.items.length > 0);
        if (nonEmpty.length >= 2) {
          return { score: Math.max(...nonEmpty.map((s) => s.score)), items: mergeSplitSeasonsEdge(nonEmpty) };
        }
      }
      for (const hit of hits.slice(0, 3)) {
        const ch = await fetchOnmaPage(hit.slug);
        if (ch.length > 0) return { score: hit.score, items: ch };
      }
    }
    return { score: 0, items: [] };
  };

  const fetch3asqEdge = async (): Promise<{ score: number; items: any[] }> => {
    if (cleanTitles.length === 0) return { score: 0, items: [] };
    const parse3asqHtml = (html: string, slug: string): { items: any[]; maxPage: number } => {
      let maxPage = 1;
      const dpRe = /data-page=["'](\d+)["']|[?&]t=(\d+)/gi;
      let dm: RegExpExecArray | null;
      while ((dm = dpRe.exec(html)) !== null) {
        maxPage = Math.max(maxPage, Number(dm[1] || dm[2] || 1));
      }
      let targetNorm = slug.toLowerCase();
      try { targetNorm = decodeURIComponent(slug).toLowerCase(); } catch {}
      const list: any[] = [];
      const seen = new Set<string>();
      const liRe = /<li[^>]*wp-manga-chapter[^>]*>[\s\S]*?<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
      let cm: RegExpExecArray | null;
      while ((cm = liRe.exec(html)) !== null) {
        const href = cm[1];
        const txt = stripTags(cm[2]);
        const m = href.match(/\/manga\/([^/?#]+)\/(.+?)\/?(?:[?#]|$)/);
        if (!m) continue;
        const chSlug = m[2].replace(/\/+$/, '');
        if (!chSlug || chSlug.includes('ajax')) continue;
        let matchedNorm = m[1].toLowerCase();
        try { matchedNorm = decodeURIComponent(m[1]).toLowerCase(); } catch {}
        if (matchedNorm !== targetNorm) continue;
        const lastSeg = chSlug.split('/').pop() || chSlug;
        const numStr = extractMangaChapterNumberToken(txt, lastSeg);
        if (!numStr) continue;
        const chNum = parseFloat(numStr);
        if (!Number.isFinite(chNum) || seen.has(numStr)) continue;
        seen.add(numStr);
        list.push({
          id: `3asq::${slug}::${chSlug}`,
          num: numStr,
          chapterNumber: chNum,
          volume: null,
          title: txt.replace(/^\d+(?:\.\d+)?\s*[-–—:]\s*/, '').trim() || `الفصل ${numStr}`,
          language: 'ar',
          languageLabel: 'عربي',
          pagesCount: 0,
          publishAt: new Date().toISOString(),
        });
      }
      return { items: list, maxPage };
    };

    const fetch3asqSeries = async (seriesUrl: string, slug: string): Promise<any[]> => {
      const primary3asq = get3asqOrigins()[0] || 'https://3asq.online';
      const cleanUrl = seriesUrl.replace(/\/+$/, '').replace(/^https?:\/\/3asq\.org/i, primary3asq);
      try {
        const res = await fetchEdgeTimeout(
          `${cleanUrl}/ajax/chapters/`,
          { method: 'POST', headers: { 'User-Agent': EDGE_STREAM_UA, Referer: `${cleanUrl}/` } },
          5500,
        );
        if (res.ok) {
          const html = await res.text();
          const first = parse3asqHtml(html, slug);
            if (first.items.length > 0) {
              const all = [...first.items];
              const maxT = Math.min(first.maxPage, 50);
              for (let startT = 2; startT <= maxT; startT += 6) {
                const batch: number[] = [];
                for (let t = startT; t < startT + 6 && t <= maxT; t++) batch.push(t);
                const pages = await Promise.all(
                  batch.map(async (t) => {
                    try {
                      const r = await fetchEdgeTimeout(
                        `${cleanUrl}/ajax/chapters/?t=${t}`,
                        { method: 'POST', headers: { 'User-Agent': EDGE_STREAM_UA, Referer: `${cleanUrl}/` } },
                        4800,
                      );
                      if (!r.ok) return [];
                      return parse3asqHtml(await r.text(), slug).items;
                    } catch { return []; }
                  }),
                );
                let added = false;
                for (const l of pages) { if (l.length > 0) { all.push(...l); added = true; } }
                if (!added) break;
              }
              return all;
            }
          }
        } catch {}
        try {
          const pageHtml = await fetchSiteHtml(`${cleanUrl}/`, 5000).catch(() => '');
          if (pageHtml) {
            const parsed = parse3asqHtml(pageHtml, slug);
            if (parsed.items.length > 0) return parsed.items;
          }
        } catch {}
        return [];
      };

    const search3asq = async (qt: string) => {
      let sHtml = '';
      for (const base of get3asqOrigins()) {
        sHtml = await fetchSiteHtml(`${base}/?s=${encodeURIComponent(qt)}&post_type=wp-manga`, 5000).catch(() => '');
        if (sHtml && /post-title|wp-manga/i.test(sHtml)) break;
      }
      if (!sHtml) return [];
      const out: { href: string; slug: string; score: number; hasDupSuffix: boolean; seasonNum: number | null; isColored: boolean }[] = [];
      const re = /class=["'][^"']*post-title[^"']*["'][^>]*>[\s\S]*?<a\b[^>]*href=["']([^"']*\/manga\/([^/?#"']+)\/?)["'][^>]*>([\s\S]*?)<\/a>/gi;
      let m: RegExpExecArray | null;
      while ((m = re.exec(sHtml)) !== null) {
        const href = m[1];
        const slug = m[2];
        const titleTxt = stripTags(m[3]);
        if (!slug || !titleTxt) continue;
        const seasonNum = detectSplitSeasonEdge(titleTxt);
        let sc = scoreMatch(titleTxt, ['french', 'english', 'episode a', 'crossover', 'sbs', 'vivre card']);
        if (seasonNum !== null && sc < 110) sc = 112;
        if (sc < 58) continue;
        out.push({
          href,
          slug,
          score: sc,
          hasDupSuffix: /-\d+$/.test(slug),
          seasonNum,
          isColored: /colored/i.test(titleTxt) || /colored/i.test(slug),
        });
      }
      out.sort((a, b) => {
        if (Math.abs(b.score - a.score) > 12) return b.score - a.score;
        if (a.hasDupSuffix !== b.hasDupSuffix) return a.hasDupSuffix ? 1 : -1;
        if (a.isColored !== b.isColored) return a.isColored ? 1 : -1;
        return b.score - a.score;
      });
      return out;
    };

    const mergeHits = async (hits: Awaited<ReturnType<typeof search3asq>>) => {
      if (hits.length === 0) return { score: 0, items: [] as any[] };
      const sMap = new Map<number, typeof hits[0]>();
      for (const h of hits) if (h.seasonNum !== null && !sMap.has(h.seasonNum)) sMap.set(h.seasonNum, h);
      if (sMap.size >= 2) {
        const segs = await Promise.all(
          Array.from(sMap.entries())
            .sort((a, b) => a[0] - b[0])
            .map(async ([sNum, e]) => ({ seasonNum: sNum, score: e.score, items: await fetch3asqSeries(e.href, e.slug) })),
        );
        const nonEmpty = segs.filter((s) => s.items.length > 0);
        if (nonEmpty.length >= 2) {
          return { score: Math.max(...nonEmpty.map((s) => s.score)), items: mergeSplitSeasonsEdge(nonEmpty) };
        }
      }
      const primary = hits[0];
      const chs = await fetch3asqSeries(primary.href, primary.slug);
      if (chs.length === 0) {
        for (const alt of hits.slice(1, 3)) {
          const altCh = await fetch3asqSeries(alt.href, alt.slug);
          if (altCh.length > 0) return { score: alt.score, items: altCh };
        }
        return { score: 0, items: [] as any[] };
      }
      const sec = hits
        .slice(1, 5)
        .filter((h) => h.slug !== primary.slug && (h.score >= Math.max(85, primary.score - 18) || (h.isColored && h.score >= 75)));
      if (sec.length > 0) {
        const extras = await Promise.all(sec.map((h) => fetch3asqSeries(h.href, h.slug).catch(() => [])));
        const have = new Set(chs.map((c) => c.num));
        for (const l of extras) for (const c of l) if (!have.has(c.num)) { have.add(c.num); chs.push(c); }
      }
      return { score: primary.score, items: chs };
    };

    const directSlug = cleanTitles[0].toLowerCase().replace(/['’"`.,:;!?]+/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const firstHits = await search3asq(cleanTitles[0]);
    const hasUncoloredExact = firstHits.some((h) => !h.isColored && h.score >= 105 && !h.hasDupSuffix);
    if (directSlug.length >= 4 && !hasUncoloredExact && !firstHits.some((h) => h.slug === directSlug)) {
      const directCh = await fetch3asqSeries(`https://3asq.online/manga/${directSlug}`, directSlug);
      if (directCh.length > 0) {
        if (firstHits.length > 0) {
          const extra = await mergeHits(firstHits);
          const have = new Set(directCh.map((c) => c.num));
          for (const c of extra.items) if (!have.has(c.num)) { have.add(c.num); directCh.push(c); }
        }
        return { score: 118, items: directCh };
      }
    }
    if (firstHits.length > 0) {
      const res = await mergeHits(firstHits);
      if (res.items.length > 0) return res;
    }
    if (cleanTitles.length > 1) {
      const extraHits = (await Promise.all(cleanTitles.slice(1, 3).map(search3asq))).flat();
      if (extraHits.length > 0) {
        const res = await mergeHits(extraHits);
        if (res.items.length > 0) return res;
      }
    }
    return { score: 0, items: [] };
  };

  const [arRaw, mangaTimeRes, olympusRes, azoraRes, asqRes, onmaRes, mangaTukRes, dynamicWpGroups] = await Promise.all([
    fetchMdFeed('ar').catch(() => []),
    searchMangaTimeChapters(cleanTitles, scoreMatch).catch(() => ({ score: 0, items: [] })),
    fetchOlympusEdge().catch(() => ({ score: 0, items: [] })),
    fetchAzoraEdge().catch(() => ({ score: 0, items: [] })),
    fetch3asqEdge().catch(() => ({ score: 0, items: [] })),
    fetchOnmaEdge().catch(() => ({ score: 0, items: [] })),
    searchMangaTukChapters(cleanTitles, scoreMatch).catch(() => ({ score: 0, items: [] })),
    searchDynamicWpAndGlobalMangaChapters(cleanTitles, {
      includeApkPreferred: false,
      includeEnglishGlobal: false,
      deadlineMs: 8500,
    }).catch(() => []),
  ]);

  const byKey = new Map<string, any>();
  const toCanonKey = (chStr: string, chNum: number, fallbackId: string) =>
    Number.isFinite(chNum) && chStr ? (Number.isInteger(chNum) ? String(chNum) : String(parseFloat(chStr))) : chStr || fallbackId;

  const ingestMd = (rawList: any[], lang: 'ar' | 'en', arBaselineCount = 0) => {
    for (const ch of rawList) {
      const attr = ch?.attributes;
      if (!attr) continue;
      const pagesCount = Number(attr.pages || 0);
      if (pagesCount <= 0 || attr.externalUrl) continue;
      const chStr = attr.chapter ? String(attr.chapter).trim() : '';
      const chNum = chStr ? parseFloat(chStr) : 0;
      if (Number.isNaN(chNum) && !chStr) continue;
      if (lang === 'en' && arBaselineCount >= 5 && chStr.includes('.')) {
        const kCheck = toCanonKey(chStr, chNum, ch.id);
        if (byKey.has(kCheck)) continue;
      }
      const k = toCanonKey(chStr, chNum, ch.id);
      const ex = byKey.get(k);
      if (ex && (ex.language === 'ar' || (ex.language === lang && ex.pagesCount >= pagesCount))) continue;
      byKey.set(k, {
        id: ch.id,
        num: chStr || '0',
        chapterNumber: Number.isFinite(chNum) ? chNum : 0,
        volume: attr.volume || null,
        title: attr.title ? String(attr.title).trim() : `الفصل ${chStr || 'الخاص'}`,
        language: lang,
        languageLabel: lang === 'ar' ? 'عربي' : 'إنجليزي',
        pagesCount,
        publishAt: attr.publishAt || attr.readableAt || new Date().toISOString(),
      });
    }
  };

  ingestMd(arRaw, 'ar');
  const edgePriorityRank = (items: any[]): number => {
    const sampleId = String(items?.[0]?.id || '');
    if (sampleId.startsWith('mangatime::')) return 1;
    if (sampleId.startsWith('olympus::')) return 2;
    if (sampleId.startsWith('azora::')) return 3;
    if (sampleId.startsWith('3asq::')) return 4;
    if (sampleId.startsWith('onma::')) return 5;
    if (sampleId.startsWith('mangatuk::')) return 6;
    return 7;
  };
  const arProviders = [mangaTimeRes, olympusRes, azoraRes, asqRes, onmaRes, mangaTukRes, ...dynamicWpGroups].sort((a, b) => {
    if (Math.abs(b.score - a.score) > 10) return b.score - a.score;
    const pa = edgePriorityRank(a.items);
    const pb = edgePriorityRank(b.items);
    if (pa !== pb && a.items.length > 0 && b.items.length > 0) {
      if (Math.min(pa, pb) === 1 && Math.max(a.items.length, b.items.length) >= 5) return pa - pb;
      if (Math.abs(b.items.length - a.items.length) <= 25) return pa - pb;
    }
    return b.items.length - a.items.length;
  });
  for (const group of arProviders) {
    for (const ch of group.items) {
      const k = toCanonKey(ch.num, ch.chapterNumber, ch.id);
      if (!byKey.has(k)) byKey.set(k, ch);
    }
  }

  const chapters = Array.from(byKey.values())
    .filter((ch) => {
      const id = String(ch?.id || '').toLowerCase();
      return (
        ch?.language !== 'en' &&
        !id.startsWith('weebcentral::') &&
        !id.startsWith('mangapill::') &&
        !id.startsWith('mangafire::')
      );
    })
    .sort((a, b) => b.chapterNumber - a.chapterNumber);
  const payload = {
    success: true,
    mangadexId: mdId,
    chapters,
  };
  if (edgeChaptersKey && chapters.length > 0) {
    edgeRamSet(`edge_mch_v6:${edgeChaptersKey}`, payload, 15 * 60 * 1000);
  }
  return edgeJson(payload);
}

export async function handleEdgeMangaPages(url: URL): Promise<Response> {
  const chapterId = (url.searchParams.get('chapterId') || '').trim();
  const quality = url.searchParams.get('quality') === 'saver' ? 'saver' : 'high';
  if (!chapterId) {
    return edgeJson({ success: false, message: 'معرف الفصل مطلوب.', data: { chapterId: '', totalPages: 0, pages: [] } }, 400);
  }

  try {
    if (chapterId.startsWith('mangatime::')) {
      const imgs = await fetchMangaTimeChapterPages(chapterId);
      if (imgs.length > 0) {
        return edgeJson({
          success: true,
          data: {
            chapterId,
            totalPages: imgs.length,
            pages: imgs.map((d, i) => ({ index: i + 1, url: d, fallbackUrl: buildEdgeMangaImageProxyUrl(d) })),
          },
        });
      }
    } else if (chapterId.startsWith('mangatuk::')) {
      const imgs = await fetchMangaTukChapterPages(chapterId);
      if (imgs.length > 0) {
        return edgeJson({
          success: true,
          data: {
            chapterId,
            totalPages: imgs.length,
            pages: imgs.map((d, i) => ({ index: i + 1, url: d, fallbackUrl: buildEdgeMangaImageProxyUrl(d) })),
          },
        });
      }
    } else if (chapterId.startsWith('olympus::')) {
      const [, slug, chNum] = chapterId.split('::');
      let res: Response | null = null;
      if (slug && chNum) {
        for (const hostOrigin of getOlympusOrigins()) {
          const attempt = await fetchEdgeTimeout(`${hostOrigin}/series/${slug}/${chNum}`, {
            headers: { 'User-Agent': EDGE_STREAM_UA, Referer: `${hostOrigin}/` },
          }, 8000).catch(() => null);
          if (attempt?.ok) { res = attempt; break; }
        }
      }
      if (res?.ok && (!res.url || res.url.includes(`/${chNum}`))) {
        const html = await res.text();
        const imgs: string[] = [];
        const imgRe = /<img[^>]+(?:src|data-src|data-lazy-src)=["']([^"']+)["'][^>]*>/gi;
        let m: RegExpExecArray | null;
        while ((m = imgRe.exec(html)) !== null) {
          const s = m[1].trim();
          if (s && /^https?:\/\//i.test(s) && !/TeamX\.|\/images\/logo|avatar|favicon/i.test(s) && !imgs.includes(s)) {
            imgs.push(s);
          }
        }
        if (imgs.length > 0) {
          return edgeJson({
            success: true,
            data: {
              chapterId,
              totalPages: imgs.length,
              pages: imgs.map((d, i) => ({ index: i + 1, url: buildEdgeMangaImageProxyUrl(d), fallbackUrl: d })),
            },
          });
        }
      }
    } else if (chapterId.startsWith('onma::')) {
      const [, slug, chSlug] = chapterId.split('::');
      const onmaOrigin = getPrimarySourceOrigin('onma', 'https://onma.me');
      const html = slug && chSlug
        ? await fetchSiteHtml(`${onmaOrigin}/manga/${encodeURIComponent(slug)}/${encodeURIComponent(chSlug)}`, 8500).catch(() => '')
        : '';
      if (html) {
        const pickImgAttr = (tag: string, name: string): string =>
          tag.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`, 'i'))?.[1]?.trim() || '';
        const imgs: string[] = [];
        const imgRe = /<img\b[^>]*>/gi;
        let m: RegExpExecArray | null;
        while ((m = imgRe.exec(html)) !== null) {
          const tag = m[0];
          const s =
            [
              pickImgAttr(tag, 'data-src'),
              pickImgAttr(tag, 'data-lazy-src'),
              pickImgAttr(tag, 'data-cfsrc'),
              pickImgAttr(tag, 'data-full-url'),
              pickImgAttr(tag, 'data-original'),
              pickImgAttr(tag, 'src'),
            ].find((c) => c && !c.startsWith('data:')) || '';
          if (
            s &&
            /^https?:\/\//i.test(s) &&
            /onma\.me\/uploads\/manga\//i.test(s) &&
            !/avatar|discord|favicon|spinner|loading|cover\.|(?:^|[\/_.-])(?:logo|banner)(?:[\/_.-]|$)/i.test(s) &&
            !imgs.includes(s)
          ) {
            imgs.push(s);
          }
        }
        if (imgs.length > 0) {
          return edgeJson({
            success: true,
            data: {
              chapterId,
              totalPages: imgs.length,
              pages: imgs.map((d, i) => ({ index: i + 1, url: buildEdgeMangaImageProxyUrl(d), fallbackUrl: d })),
            },
          });
        }
      }
    } else if (chapterId.startsWith('3asq::')) {
      const [, slug, chSlug] = chapterId.split('::');
      if (slug && chSlug) {
        const encodeSeg = (seg: string) => {
          try { return encodeURIComponent(decodeURIComponent(seg)); } catch { return encodeURIComponent(seg); }
        };
        const pickImgAttr = (tag: string, name: string): string =>
          tag.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`, 'i'))?.[1]?.trim() || '';
        const chPath = chSlug.split('/').filter(Boolean).map(encodeSeg).join('/');
        for (const baseHost of get3asqOrigins()) {
          const html = await fetchSiteHtml(`${baseHost}/manga/${encodeSeg(slug)}/${chPath}/`, 8500).catch(() => '');
          if (!html) continue;
          const imgs: string[] = [];
          const rcStart = html.search(/<(?:div|section|main)[^>]+class=["'][^"']*\breading-content\b[^"']*["']/i);
          const slice = rcStart >= 0 ? html.slice(rcStart, rcStart + 180000) : html;
          const imgRe = /<img\b[^>]*>/gi;
          let m: RegExpExecArray | null;
          while ((m = imgRe.exec(slice)) !== null) {
            const tag = m[0];
            const s =
              [
                pickImgAttr(tag, 'data-src'),
                pickImgAttr(tag, 'data-lazy-src'),
                pickImgAttr(tag, 'data-cfsrc'),
                pickImgAttr(tag, 'data-full-url'),
                pickImgAttr(tag, 'data-original'),
                pickImgAttr(tag, 'src'),
              ].find((c) => c && !c.startsWith('data:')) || '';
            if (
              s &&
              /^https?:\/\//i.test(s) &&
              !/avatar|discord|favicon|spinner|loading|(?:^|[\/_.-])(?:logo|banner)(?:[\/_.-]|$)/i.test(s) &&
              !imgs.includes(s)
            ) {
              imgs.push(s);
            }
          }
          if (imgs.length > 0) {
            return edgeJson({
              success: true,
              data: {
                chapterId,
                totalPages: imgs.length,
                pages: imgs.map((d, i) => ({ index: i + 1, url: buildEdgeMangaImageProxyUrl(d), fallbackUrl: d })),
              },
            });
          }
        }
      }
    } else if (chapterId.startsWith('azora::')) {
      const [, slug, chSlug] = chapterId.split('::');
      let html = '';
      if (slug && chSlug) {
        for (const azHost of getAzoraOrigins()) {
          html = await fetchSiteHtml(`${azHost}/series/${slug}/${chSlug}`, 8000).catch(() => '');
          if (html) break;
        }
      }
      if (html) {
        const imgs: string[] = [];
        const addAz = (raw: string) => {
          const s = String(raw || '').replace(/\\u002F/gi, '/').replace(/\\\//g, '/').trim();
          if (
            s &&
            /^https?:\/\//i.test(s) &&
            !/\/upload\/(?:chapter|series)\/featured\//i.test(s) &&
            !/\/public\/upload\//i.test(s) &&
            !/cover\.png|logo|avatar|discord|offer\.jpg|banner|favicon/i.test(s) &&
            !imgs.includes(s)
          ) {
            imgs.push(s);
          }
        };
        const wpMatches =
          html.match(/https?:\/\/[^"'\\\s<>]+\/(?:WP-manga\/data|upload\/series\/(?!featured\/))[^"'\\\s<>]+\.(?:jpg|jpeg|png|webp|avif)(?:\?[^"'\\\s<>]*)?/gi) ||
          [];
        for (const m of wpMatches) addAz(m);
        if (imgs.length > 0) {
          return edgeJson({
            success: true,
            data: {
              chapterId,
              totalPages: imgs.length,
              pages: imgs.map((d, i) => ({ index: i + 1, url: buildEdgeMangaImageProxyUrl(d), fallbackUrl: d })),
            },
          });
        }
      }
    } else if (chapterId.startsWith('weebcentral::')) {
      const [, chId] = chapterId.split('::');
      const html = chId
        ? await fetchSiteHtml(
            `https://weebcentral.com/chapters/${chId}/images?is_prev=False&current_page=1&reading_style=long_strip`,
            7000,
          ).catch(() => '')
        : '';
      if (html) {
        const imgs: string[] = [];
        const imgRe = /<img[^>]+src=["'](https?:\/\/[^"']+)["'][^>]*>/gi;
        let m: RegExpExecArray | null;
        while ((m = imgRe.exec(html)) !== null) {
          const s = decodeHtmlEntities(m[1].trim());
          if (!/brand|logo|avatar|favicon/i.test(s) && !imgs.includes(s)) imgs.push(s);
        }
        if (imgs.length > 0) {
          return edgeJson({
            success: true,
            data: {
              chapterId,
              totalPages: imgs.length,
              pages: imgs.map((d, i) => ({ index: i + 1, url: buildEdgeMangaImageProxyUrl(d), fallbackUrl: d })),
            },
          });
        }
      }
    } else if (chapterId.startsWith('mangapill::')) {
      const [, partA, partB] = chapterId.split('::');
      const html = partA && partB
        ? await fetchSiteHtml(`https://mangapill.com/chapters/${partA}/${partB}`, 7000).catch(() => '')
        : '';
      if (html) {
        const imgs: string[] = [];
        const imgRe = /<img[^>]+(?:data-src|src)=["'](https?:\/\/[^"']+)["'][^>]*>/gi;
        let m: RegExpExecArray | null;
        while ((m = imgRe.exec(html)) !== null) {
          const s = decodeHtmlEntities(m[1].trim());
          if (/readdetectiveconan|mangapill|cdn/i.test(s) && !/logo|avatar|favicon/i.test(s) && !imgs.includes(s)) imgs.push(s);
        }
        if (imgs.length > 0) {
          return edgeJson({
            success: true,
            data: {
              chapterId,
              totalPages: imgs.length,
              pages: imgs.map((d, i) => ({ index: i + 1, url: buildEdgeMangaImageProxyUrl(d), fallbackUrl: d })),
            },
          });
        }
      }
    } else {
      const dynamicPages = await resolveDynamicMangaChapterPages(chapterId).catch(() => null);
      if (dynamicPages && dynamicPages.images.length > 0) {
        return edgeJson({
          success: true,
          data: {
            chapterId,
            totalPages: dynamicPages.images.length,
            pages: dynamicPages.images.map((d, i) => ({
              index: i + 1,
              url: buildEdgeMangaImageProxyUrl(d),
              fallbackUrl: d,
            })),
          },
        });
      }
      const json = await fetchEdgeJsonSafe(`${EDGE_MANGADEX_API}/at-home/server/${chapterId}`, 7500);
      const baseUrl = String(json?.baseUrl || '').replace(/\/$/, '');
      const hash = json?.chapter?.hash;
      const files: string[] =
        quality === 'saver' && Array.isArray(json?.chapter?.dataSaver) && json.chapter.dataSaver.length > 0
          ? json.chapter.dataSaver
          : Array.isArray(json?.chapter?.data)
          ? json.chapter.data
          : [];
      if (baseUrl && hash && files.length > 0) {
        const folder =
          quality === 'saver' && Array.isArray(json?.chapter?.dataSaver) && json.chapter.dataSaver.length > 0
            ? 'data-saver'
            : 'data';
        const pages = files.map((f, i) => {
          const direct = `${baseUrl}/${folder}/${hash}/${f}`;
          return { index: i + 1, url: buildEdgeMangaImageProxyUrl(direct), fallbackUrl: direct };
        });
        return edgeJson({
          success: true,
          data: { chapterId, totalPages: pages.length, pages },
        });
      }
    }
  } catch {}

  return edgeJson({
    success: false,
    message: 'تعذر جلب صفحات هذا الفصل حالياً.',
    data: { chapterId, totalPages: 0, pages: [] },
  });
}

export async function handleEdgeMangaImageProxy(url: URL): Promise<Response> {
  const rawUrl = url.searchParams.get('url') || '';
  const parsed = parseSafeHttpUrl(rawUrl);
  if (!parsed) {
    return edgeJson({ success: false, message: 'Invalid or unsafe image URL.' }, 400);
  }
  const host = parsed.hostname.toLowerCase();
  const isMangaDexHost = host.includes('mangadex.org');
  const referer = resolveDynamicImageReferer(parsed.toString());

  const tryFetch = async (useApiUa: boolean) => {
    const reqHeaders: Record<string, string> = useApiUa
      ? {
          'User-Agent': EDGE_API_UA,
          Accept: 'image/*,*/*;q=0.8',
        }
      : {
          'User-Agent': EDGE_STREAM_UA,
          Referer: referer,
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        };
    return fetchEdgeTimeout(parsed.toString(), { headers: reqHeaders }, 10000);
  };

  try {
    // MangaDex serves a browser-verification HTML page to spoofed Chrome UAs from Worker IPs,
    // while returning real image bytes for plain API User-Agent.
    let upstream = await tryFetch(isMangaDexHost);
    let ct = (upstream.headers.get('content-type') || '').toLowerCase();
    if ((!upstream.ok || !ct.startsWith('image/')) && !isMangaDexHost) {
      upstream = await tryFetch(true);
      ct = (upstream.headers.get('content-type') || '').toLowerCase();
    }
    if (!upstream.ok) {
      return new Response(null, { status: upstream.status, headers: EDGE_CORS_HEADERS });
    }
    if (!ct.startsWith('image/')) {
      return new Response('Upstream returned non-image response', {
        status: 502,
        headers: { ...EDGE_CORS_HEADERS, 'Cache-Control': 'no-store' },
      });
    }
    const headers = new Headers(EDGE_CORS_HEADERS);
    headers.set('Content-Type', ct);
    headers.set('Cache-Control', 'public, max-age=86400');
    return new Response(upstream.body, { status: upstream.status, headers });
  } catch {
    return new Response('Image proxy failed', {
      status: 502,
      headers: { ...EDGE_CORS_HEADERS, 'Cache-Control': 'no-store' },
    });
  }
}
