// Pure-JS multi-source Arabic anime & dubbed catalog engine
// Compatible with Node.js Express, Cloudflare Workers, and Browser/Capacitor ESM fallback.
// Never import Node built-ins (fs, net, dns, Buffer) or cheerio here.

import {
  getPrimarySourceOrigin,
  getSourceOrigins,
  isOriginCircuitOpen,
  isSourceCircuitOpen,
  isSourceEnabled,
  recordResolvedOriginRedirect,
  recordSourceFailure,
  recordSourceSuccess,
} from '../sources/registry';
import {
  cleanSearchQueryUnified,
  pickBestTitleMatch,
  scoreTitleCandidateUnified,
} from '../sources/titleMatcher';
import { filterSafeAlternateEpisodeNums } from './serverCoordination';

export type EdgeSourceServerQuality = '1080p' | '720p' | '480p' | 'auto' | 'multi';

export interface EdgeSourceServer {
  serverName: string;
  url: string;
  type: 'iframe' | 'direct' | 'hls';
  quality: EdgeSourceServerQuality;
  category: 'watch' | 'download';
  source?: string;
}

export interface EdgeSourceEpisode {
  id: string;
  num: string;
  title: string;
  link: string;
  seasonNumber: number;
}

export interface EdgeSourceAnimeDetails {
  source:
    | 'anime4up'
    | 'animenest'
    | 'animetna'
    | 'ristoanime'
    | 'shahiid'
    | 'myseed'
    | 'spacepowerfan'
    | 'egydead'
    | 'modablajplus'
    | 'stardima';
  id: string;
  slug: string;
  title: string;
  posterUrl: string;
  description: string;
  status: string;
  year?: string;
  isDubbed?: boolean;
  genres?: string[];
  episodes: EdgeSourceEpisode[];
}

export interface EdgeDubbedCatalogItem {
  _id: string;
  slug: string;
  title: string;
  posterUrl: string;
  type: string;
  episodesCount?: number;
  rating?: number;
  year?: string;
  isDubbed: true;
  source: 'spacepowerfan' | 'egydead' | 'modablajplus' | 'stardima';
  genres?: string[];
  description?: string;
}

export interface EdgeRecentEpisodeItem {
  id: string;
  title: string;
  episode: string;
  imageUrl: string;
  link: string;
  source: 'anime4up' | 'shahiid' | 'animenest' | 'animetna' | 'ristoanime';
  anilistId?: number;
  publishedAt?: string;
}

export interface EdgeSourceFetchInit {
  method?: 'GET' | 'POST' | 'HEAD';
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  redirect?: 'follow' | 'manual' | 'error';
  skipCircuitTrip?: boolean;
}

export interface EdgeSourceFetchResponse {
  ok: boolean;
  status: number;
  url: string;
  headers?: Record<string, string>;
  text: string;
}

export type EdgeSourceFetcher = (
  url: string,
  init?: EdgeSourceFetchInit,
) => Promise<EdgeSourceFetchResponse>;

export const ANIME4UP_ORIGIN = 'https://4b.zby630s.shop';
export const ANIMENEST_ORIGIN = 'https://www.animenest.co';
export const ANIMETNA_ORIGIN = 'https://animetna.com';
export const RISTOANIME_ORIGIN = 'https://ristoanime.cc';
export const SHAHIID_ORIGIN = 'https://shahiid-anime.net';
export const MYSEED_ORIGIN = 'https://myseed.sbs';
export const SPACEPOWERFAN_ORIGIN = 'https://spacepowerfan.com';
export const EGYDEAD_ORIGIN = 'https://tv12.egydead.live';
export const MODABLAJPLUS_API_ORIGIN = 'https://byywuozvwjnixqqhvxpe.supabase.co';
export const MODABLAJPLUS_WEB_ORIGIN = 'https://www.modablajplus.com';
export const STARDIMA_ORIGIN = 'https://watch-web1.stardima.de';

// Public read-only anon JWT published inside modablajplus.com browser bundle (role: "anon")
const MODABLAJPLUS_PUBLIC_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ5eXd1b3p2d2puaXhxcWh2eHBlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjUwMzQzMTYsImV4cCI6MjA4MDYxMDMxNn0.1qanm30qXBh-prN-klV9PWQZFByid9Q_smeXigLySVk';

export const getAnime4upOrigin = () => getPrimarySourceOrigin('anime4up', ANIME4UP_ORIGIN);
export const getAnimeNestOrigin = () => getPrimarySourceOrigin('animenest', ANIMENEST_ORIGIN);
export const getAnimeTnaOrigin = () => getPrimarySourceOrigin('animetna', ANIMETNA_ORIGIN);
export const getRistoAnimeOrigin = () => getPrimarySourceOrigin('ristoanime', RISTOANIME_ORIGIN);
export const getShahiidOrigin = () => getPrimarySourceOrigin('shahiid', SHAHIID_ORIGIN);
export const getMySeedOrigin = () => getPrimarySourceOrigin('myseed', MYSEED_ORIGIN);
export const getSpacePowerFanOrigin = () => getPrimarySourceOrigin('spacepowerfan', SPACEPOWERFAN_ORIGIN);
export const getEgyDeadOrigin = () => getPrimarySourceOrigin('egydead', EGYDEAD_ORIGIN);
export const getModablajPlusApiOrigin = () =>
  getPrimarySourceOrigin('modablajplus', MODABLAJPLUS_API_ORIGIN);
export const getStarDimaOrigin = () => getPrimarySourceOrigin('stardima', STARDIMA_ORIGIN);

function inferArabicSourceId(urlOrHost: string): string {
  const h = (urlOrHost || '').toLowerCase();
  if (h.includes('animee4up') || h.includes('anime4up') || h.includes('zldct67') || h.includes('zby630s') || h.includes('yxqyziq') || h.includes('xnvnex4')) return 'anime4up';
  if (h.includes('animenest')) return 'animenest';
  if (h.includes('animetna')) return 'animetna';
  if (h.includes('ristoanime')) return 'ristoanime';
  if (h.includes('shahiid')) return 'shahiid';
  if (h.includes('myseed')) return 'myseed';
  if (h.includes('spacepowerfan')) return 'spacepowerfan';
  if (h.includes('egydead')) return 'egydead';
  if (h.includes('modablajplus') || h.includes('byywuozvwjnixqqhvxpe')) return 'modablajplus';
  if (h.includes('stardima')) return 'stardima';
  if (h.includes('witanime')) return 'witanime';
  if (h.includes('anime3rb')) return 'anime3rb';
  return 'external';
}

const DEFAULT_BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

export function decodeHtmlEntitiesEdge(input: string): string {
  if (!input) return '';
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#039;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    });
}

export function stripHtmlTagsEdge(input: string): string {
  return decodeHtmlEntitiesEdge(input || '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function decodeBase64Utf8Edge(b64: string): string {
  try {
    const normalized = String(b64 || '')
      .trim()
      .replace(/-/g, '+')
      .replace(/_/g, '/');
    if (!normalized) return '';
    const pad = normalized.length % 4;
    const padded = pad ? normalized + '='.repeat(4 - pad) : normalized;
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return '';
  }
}

export function encodeBase64UrlUtf8Edge(raw: string): string {
  try {
    const bytes = new TextEncoder().encode(raw);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  } catch {
    return encodeURIComponent(raw);
  }
}

function isPrivateOrLocalHostnameEdge(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    return true;
  }
  if (host === '::1' || host === '0:0:0:0:0:0:0:1' || host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd')) {
    return true;
  }
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const octets = ipv4Match.slice(1).map((n) => parseInt(n, 10));
    if (octets.some((o) => o < 0 || o > 255)) return true;
    const [a, b] = octets;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

export function parseSafeEdgePublicUrl(rawUrl: string): URL | null {
  try {
    if (typeof rawUrl !== 'string') return null;
    let trimmed = rawUrl.trim();
    if (!trimmed || trimmed.length > 4096) return null;
    if (trimmed.startsWith('//')) trimmed = `https:${trimmed}`;
    const u = new URL(trimmed);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (u.username || u.password) return null;
    if (!u.hostname || !u.hostname.includes('.')) return null;
    if (isPrivateOrLocalHostnameEdge(u.hostname)) return null;
    return u;
  } catch {
    return null;
  }
}

async function defaultEdgeFetcher(
  url: string,
  init: EdgeSourceFetchInit = {},
): Promise<EdgeSourceFetchResponse> {
  const safe = parseSafeEdgePublicUrl(url);
  if (!safe) {
    throw new Error('Blocked unsafe URL in arabicSourcesEdge');
  }
  const sourceId = inferArabicSourceId(safe.hostname);
  if (isOriginCircuitOpen(safe.origin)) {
    return {
      ok: false,
      status: 503,
      url: safe.toString(),
      headers: {},
      text: '',
    };
  }
  const startedAt = Date.now();
  const timeoutMs = Math.max(1200, Math.min(20000, init.timeoutMs || 3200));
  const isMinimalHeaderHost = sourceId === 'anime4up';
  const headers: Record<string, string> = isMinimalHeaderHost
    ? {
        'User-Agent': DEFAULT_BROWSER_UA,
        ...(init.headers || {}),
      }
    : {
        'User-Agent': DEFAULT_BROWSER_UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,application/json,*/*;q=0.8',
        'Accept-Language': 'ar-EG,ar;q=0.9,en-US;q=0.8,en;q=0.7',
        ...(init.headers || {}),
      };
  const edgeTimerCtrl = new AbortController();
  const edgeTimerId = setTimeout(() => edgeTimerCtrl.abort(), timeoutMs);
  try {
    const resp = await fetch(safe.toString(), {
      method: init.method || 'GET',
      headers,
      body: init.body,
      redirect: init.redirect || 'follow',
      signal: edgeTimerCtrl.signal,
    });
    clearTimeout(edgeTimerId);
    const headerObj: Record<string, string> = {};
    try {
      resp.headers.forEach((v, k) => {
        headerObj[k.toLowerCase()] = v;
      });
    } catch {}
    const text = init.method === 'HEAD' ? '' : await resp.text();
    if (!init.skipCircuitTrip) {
      if (resp.ok) {
        let finalOrigin = '';
        try {
          finalOrigin = resp.url ? new URL(resp.url).origin : '';
        } catch {}
        if (sourceId && finalOrigin && finalOrigin !== safe.origin) {
          recordResolvedOriginRedirect(sourceId, safe.origin, finalOrigin);
          recordSourceSuccess(sourceId, finalOrigin, Date.now() - startedAt);
        }
        recordSourceSuccess(sourceId, safe.origin, Date.now() - startedAt);
      } else if (resp.status >= 500 || resp.status === 403 || resp.status === 429) {
        recordSourceFailure(sourceId, safe.origin, resp.status);
      }
    }
    return {
      ok: resp.ok,
      status: resp.status,
      url: resp.url || safe.toString(),
      headers: headerObj,
      text,
    };
  } catch (err) {
    clearTimeout(edgeTimerId);
    if (!init.skipCircuitTrip) {
      recordSourceFailure(sourceId, safe.origin, err);
    }
    throw err;
  }
}

export function isDeadLegacyHostUrl(url: string): boolean {
  const lower = (url || '').toLowerCase();
  if (!lower) return true;
  return (
    lower.includes('verystream.') ||
    lower.includes('gounlimited.') ||
    lower.includes('clipwatching.') ||
    lower.includes('watchvideo.') ||
    lower.includes('openload.') ||
    lower.includes('oload.') ||
    lower.includes('streamango.') ||
    lower.includes('rapidvideo.') ||
    lower.includes('vidlox.') ||
    lower.includes('estream.') ||
    lower.includes('nowvideo.') ||
    lower.includes('thevideo.') ||
    lower.includes('gorillavid.') ||
    lower.includes('movpod.') ||
    lower.includes('allvid.') ||
    lower.includes('vshare.eu') ||
    lower.includes('powvideo.') ||
    lower.includes('streamplay.') ||
    lower.includes('flashx.') ||
    lower.includes('uptostream.') ||
    lower.includes('uptobox.') ||
    lower.includes('zippyshare.') ||
    lower.includes('racaty.') ||
    lower.includes('solidfiles.') ||
    lower.includes('myseed.tv/player-gateway.php') ||
    lower.includes('d.myseed.tv/player-gateway')
  );
}

function stripSourceSiteNamesFromLabel(raw: string): string {
  return (raw || '')
    .replace(/\(.*?\)|\[.*?\]/g, ' ')
    .replace(/(?:anime4up|animenest|animetna|ristoanime|okanime|myseed|arabseed|spacepowerfan|egydead|witanime|animelek|xsanime|animerco|animewitcher|animeblkom|shahiid-?anime|shahid-?anime)/gi, ' ')
    .replace(/(?:ماي\s*سيد|عرب\s*سيد|أوكي\s*أنمي|اوكي\s*انمي|أنمي\s*فور\s*أب|انمي\s*فور\s*اب|انميتنا|أنميتنا|ريسطو\s*انمي|ريستو\s*انمي|أنمي\s*نيست|انمي\s*نيست|انمي\s*دار|سبيس\s*باور|إيجي\s*ديد|ايجي\s*ديد|ويت\s*أنمي|شاهد\s*أنمي|شاهد\s*انمي)/gi, ' ')
    .replace(/(?:^|\s)ال?(?:سيرفر|مشغل|تحميل|تنزيل|مباشر|احتياطي|السريع|السحابي|الرئيسي|العالمي|المتعدد|الاحتياطي|الإضافي|الاضافي)(?=\s|$)/gi, ' ')
    .replace(/\b(?:1080p|720p|480p|360p|fhd|hd|sd)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function deriveHostLabelFromUrl(url: string): string {
  try {
    const host = new URL(url).hostname.replace(/^www\./i, '').toLowerCase();
    const parts = host.split('.').filter(Boolean);
    const base = parts.length >= 2 ? parts[parts.length - 2] : parts[0] || '';
    if (!base || /^\d+$/.test(base) || /(?:anime4up|okanime|myseed|arabseed|o4zpxow|nku67qv|okvmwyc|spacepower|egydead)/.test(base)) {
      return 'مشغل سحابي';
    }
    return base.charAt(0).toUpperCase() + base.slice(1);
  } catch {
    return 'مشغل سحابي';
  }
}

export function normalizeArabicHostName(raw: string, url: string): string {
  const isGlobalEnSub = /\(en\s*sub\)|ترجمة\s*en/i.test(raw || '');
  const withGlobalTag = (label: string): string =>
    isGlobalEnSub && !/\(en\s*sub\)/i.test(label) ? `${label} (EN Sub)` : label;

  const h = `${raw || ''} ${url || ''}`.toLowerCase();
  if (/\bvk\b/i.test(raw || '') || h.includes('vk.com') || h.includes('vkvideo')) return withGlobalTag('VK Video');
  if (h.includes('ok.ru')) return withGlobalTag('Ok.ru');
  if (h.includes('dailymotion') || h.includes('dai.ly')) return withGlobalTag('Dailymotion');
  if (h.includes('videa')) return withGlobalTag('Videa');
  if (h.includes('share4max') || h.includes('megamax')) return withGlobalTag('MegaMax');
  if (!isGlobalEnSub && (h.includes('/api/anime/stream-proxy') || h.includes('ccdko80') || h.includes('get_video.php'))) return 'Direct MP4';
  if (h.includes('mega.nz') || (raw || '').trim().toLowerCase() === 'mega' || h.includes('meganz')) return withGlobalTag('Mega');
  if (h.includes('sendvid')) return withGlobalTag('Sendvid');
  if (h.includes('mp4upload')) return withGlobalTag('MP4Upload');
  if (h.includes('drive.google') || h.includes('drive.usercontent') || h.includes('docs.google.com/file') || h.includes('gdrive')) return withGlobalTag('Google Drive');
  if (h.includes('streamwish') || h.includes('asnwish') || h.includes('hgcloud') || h.includes('dhcplay') || h.includes('wish')) return withGlobalTag('Streamwish');
  if (h.includes('filemoon')) return withGlobalTag('Filemoon');
  if (h.includes('voe.') || h.includes('/voe') || /\bvoe\b/i.test(raw || '')) return withGlobalTag('VOE');
  if (h.includes('dood') || h.includes('d000d') || h.includes('ds2play') || h.includes('playmogo')) return withGlobalTag('DoodStream');
  if (h.includes('4shared')) return withGlobalTag('4Shared');
  if (h.includes('lulustream') || h.includes('morencius')) return withGlobalTag('LuluStream');
  if (h.includes('vidhide') || h.includes('filelions') || h.includes('earnvids')) return withGlobalTag('VidHide');
  if (h.includes('mixdrop')) return withGlobalTag('Mixdrop');
  if (h.includes('yourupload')) return withGlobalTag('YourUpload');
  if (h.includes('abyss') || h.includes('abysscdn')) return withGlobalTag('Abyss');
  if (h.includes('mediafire')) return withGlobalTag('MediaFire');
  if (h.includes('mail.ru')) return withGlobalTag('Mail.ru');
  if (h.includes('streamtape') || h.includes('strtape')) return withGlobalTag('Streamtape');
  if (h.includes('vidoza')) return withGlobalTag('Vidoza');
  if (h.includes('pixeldrain')) return withGlobalTag('PixelDrain');
  if (h.includes('gofile')) return withGlobalTag('GoFile');
  if (h.includes('vidsrc')) return withGlobalTag('VidSrc');
  if (h.includes('vidlink')) return withGlobalTag('VidLink');
  if (h.includes('vidmoly')) return withGlobalTag('Vidmoly');
  if (h.includes('uqload')) return withGlobalTag('Uqload');
  if (h.includes('sibnet')) return withGlobalTag('Sibnet');
  if (h.includes('file-up') || h.includes('file-upload')) return withGlobalTag('File-Up');
  if (h.includes('tunepk') || h.includes('tune.pk')) return withGlobalTag('TunePk');
  if (/\ballanime\b/i.test(raw || '')) return 'AllAnime (EN Sub)';
  if (/\bhianime\b/i.test(raw || '')) return 'HiAnime (EN Sub)';

  const sNumMatch = (url || '').match(/Anime4up-S(\d+)/i) || (raw || '').match(/\bS([1-9]\d*)\b/i);
  if (sNumMatch?.[1]) {
    return `مشغل مباشر S${sNumMatch[1]}`;
  }
  if (h.includes('anime4up') || h.includes('animee4up') || h.includes('zby630s') || h.includes('yxqyziq') || h.includes('xnvnex4') || h.includes('nku67qv') || h.includes('o4zpxow') || h.includes('okvmwyc') || /^4[a-z]\./i.test(h)) {
    return 'مشغل سحابي HD';
  }
  if (h.includes('myseed') || h.includes('arabseed') || h.includes('ماي سيد') || h.includes('عرب سيد')) {
    return 'مشغل سحابي مباشر';
  }
  if (h.includes('okanime') || h.includes('أوكي أنمي') || h.includes('spacepower') || h.includes('egydead')) {
    return 'مشغل سحابي';
  }

  if (isGlobalEnSub) {
    return withGlobalTag(deriveHostLabelFromUrl(url));
  }
  const cleaned = stripSourceSiteNamesFromLabel(raw || '');
  if (!cleaned || /^\d+$/.test(cleaned) || cleaned.length <= 2) {
    return deriveHostLabelFromUrl(url);
  }
  return cleaned;
}

export function isMultiQualityWatchHost(serverName: string, url: string): boolean {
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

export function isAnime4upVnxPlayerUrl(url: string): boolean {
  const lower = (url || '').toLowerCase();
  if (!lower) return false;
  return (
    /anime4up-s\d+/i.test(lower) ||
    /(?:o4zpxow|nku67qv|okvmwyc|w3ploi0|v6ajdt7|fbpue2d|q4m8e7f|usov6t2|uv35zbv|v2qfb0l|whkz7j5|x1jc4m8|friwduh|eyshq)\./i.test(lower) ||
    /https?:\/\/4[a-z]\.[a-z0-9-]+\.(?:shop|com|net|xyz|site|online|club|vip|live|pro|top|fun|click|space)\//i.test(lower)
  );
}

export function isReliableModernWatchHost(serverName: string, url: string): boolean {
  if (isDeadLegacyHostUrl(url)) return false;
  if (/\(en\s*sub\)|ترجمة\s*en/i.test(serverName || '')) return false;
  // VnxPlayer sends CSP frame-ancestors blocking external iframes; require direct HLS extraction
  if (isAnime4upVnxPlayerUrl(url)) return false;
  const host = normalizeArabicHostName(serverName, url);
  if (host === 'Uqload' || host === 'Sibnet' || host === 'Vidmoly') {
    return false;
  }
  return (
    host === 'VK Video' ||
    host === 'Ok.ru' ||
    host === 'Dailymotion' ||
    host === 'Videa' ||
    host === 'MegaMax' ||
    host === 'Direct MP4' ||
    host === 'Mega' ||
    host === 'Sendvid' ||
    host === 'MP4Upload' ||
    host === 'Google Drive' ||
    host === 'Streamwish' ||
    host === 'Filemoon' ||
    host === 'VOE' ||
    host === 'DoodStream' ||
    host === '4Shared' ||
    host === 'LuluStream' ||
    host === 'VidHide' ||
    host === 'Mixdrop' ||
    host === 'YourUpload' ||
    host === 'Abyss' ||
    host === 'Streamtape' ||
    host === 'Vidoza' ||
    host.startsWith('مشغل مباشر') ||
    host.startsWith('مشغل سحابي')
  );
}

export function getArabicServerReliabilityScore(serverName: string, url: string): number {
  if (isDeadLegacyHostUrl(url)) return -100;
  const host = normalizeArabicHostName(serverName, url);
  if (/\(en\s*sub\)/i.test(host)) {
    const cleanHost = host.replace(/\s*\(en\s*sub\)/i, '').trim();
    if (cleanHost === 'AllAnime') return 42;
    if (cleanHost === 'HiAnime') return 38;
    return Math.max(20, getArabicServerReliabilityScore(cleanHost, url) - 70);
  }
  // VnxPlayer hosts block iframe embedding via frame-ancestors CSP; rank below reliable embeddable hosts
  if (isAnime4upVnxPlayerUrl(url)) {
    if (host.startsWith('مشغل مباشر S1')) return 82;
    if (host.startsWith('مشغل مباشر S2')) return 80;
    return 78;
  }
  if (host.startsWith('مشغل مباشر S1')) return 114;
  if (host.startsWith('مشغل مباشر S2')) return 112;
  if (host.startsWith('مشغل مباشر') || host.startsWith('مشغل سحابي')) return 110;
  switch (host) {
    case 'VK Video':
      return 130;
    case 'MegaMax':
      return 126;
    case 'Videa':
      return 121;
    case 'Dailymotion':
      return 120;
    case 'Ok.ru':
      return 116;
    case 'Direct MP4':
      return 112;
    case 'Mega':
      return 104;
    case 'Sendvid':
      return 98;
    case 'MP4Upload':
      return 94;
    case 'Google Drive':
      return 88;
    case 'Streamwish':
      return 76;
    case 'Filemoon':
      return 72;
    case 'VOE':
      return 68;
    case 'DoodStream':
      return 64;
    case '4Shared':
      return 58;
    case 'LuluStream':
    case 'VidHide':
    case 'Mixdrop':
    case 'YourUpload':
    case 'Abyss':
    case 'Streamtape':
    case 'Vidoza':
      return 50;
    case 'Vidmoly':
      return 22;
    case 'Uqload':
      return 15;
    case 'Sibnet':
      return 10;
    default: {
      const lowerUrl = String(url || '').toLowerCase();
      if (lowerUrl.includes('bysezejataos.') || lowerUrl.includes('byse.')) return 86;
      if (lowerUrl.includes('up4fun.')) return 12;
      if (lowerUrl.includes('watchadsontape.') || lowerUrl.includes('adstape.')) return 10;
      if (/\.mp4|\.m3u8|stream-proxy/i.test(url)) return 112;
      return 25;
    }
  }
}

export function isAdShortenerUrl(url: string): boolean {
  const lower = (url || '').toLowerCase();
  return (
    lower.includes('ouo.io') ||
    lower.includes('ouo.press') ||
    lower.includes('shrinkme') ||
    lower.includes('exe.io') ||
    lower.includes('exey.io') ||
    lower.includes('linkvertise') ||
    lower.includes('short.pe') ||
    lower.includes('fc.lc') ||
    lower.includes('za.gl') ||
    lower.includes('adf.ly') ||
    lower.includes('hqq.') ||
    lower.includes('waaw.') ||
    lower.includes('netu.')
  );
}

export function normalizeArabicServerList<
  T extends { serverName: string; url: string; quality?: string; category?: string },
>(servers: T[]): T[] {
  const deduped: T[] = [];
  const seenMegaIds = new Set<string>();
  const seenUrls = new Set<string>();

  const watchItems: T[] = [];
  const downloadItems: T[] = [];

  for (const s of servers) {
    if (!s || !s.url) continue;
    let cleanUrl = String(s.url).trim();
    if (cleanUrl.startsWith('//')) cleanUrl = `https:${cleanUrl}`;
    const isProxy = cleanUrl.startsWith('/api/anime/stream-proxy') || cleanUrl.startsWith('/api/anime/download');
    if (!isProxy && !parseSafeEdgePublicUrl(cleanUrl)) continue;
    if (isAdShortenerUrl(cleanUrl) || isDeadLegacyHostUrl(cleanUrl)) continue;

    if (s.category === 'watch') {
      const megaMatch = cleanUrl.match(/https?:\/\/[^/]*(?:megamax|share4max)[^/]*\/(?:iframe|e)\/([A-Za-z0-9_-]+)/i);
      if (megaMatch?.[1]) {
        cleanUrl = cleanUrl.replace(/\/e\/([A-Za-z0-9_-]+)/i, '/iframe/$1');
        if (seenMegaIds.has(megaMatch[1])) continue;
        seenMegaIds.add(megaMatch[1]);
      }
      if (seenUrls.has(`w:${cleanUrl}`)) continue;
      seenUrls.add(`w:${cleanUrl}`);

      const normalizedName = normalizeArabicHostName(s.serverName, cleanUrl);
      const q = isMultiQualityWatchHost(normalizedName, cleanUrl) ? 'multi' : s.quality;
      watchItems.push({ ...s, serverName: normalizedName, url: cleanUrl, quality: q });
    } else {
      if (seenUrls.has(`d:${cleanUrl}`)) continue;
      seenUrls.add(`d:${cleanUrl}`);
      const normalizedName = normalizeArabicHostName(s.serverName, cleanUrl);
      downloadItems.push({ ...s, serverName: normalizedName, url: cleanUrl });
    }
  }

  watchItems.sort(
    (a, b) =>
      getArabicServerReliabilityScore(b.serverName, b.url) -
      getArabicServerReliabilityScore(a.serverName, a.url),
  );

  downloadItems.sort(
    (a, b) =>
      getArabicServerReliabilityScore(b.serverName, b.url) -
      getArabicServerReliabilityScore(a.serverName, a.url),
  );

  deduped.push(...watchItems, ...downloadItems);
  return deduped;
}

// ============================================================================
// Title Cleaning & Scoring
// ============================================================================

export function cleanSearchQueryEdge(title: string): string {
  return cleanSearchQueryUnified(decodeHtmlEntitiesEdge(title || ''));
}

function scoreTitleCandidate(
  query: string,
  candidateTitle: string,
  preferredSeasonNum = 1,
  preferDubbed = false,
): number {
  return scoreTitleCandidateUnified(query, candidateTitle, {
    preferredSeasonNum,
    preferDubbed,
  });
}

const SOURCE_SERIES_MATCH_TTL_MS = 6 * 60 * 60 * 1000;
const sourceSeriesMatchCache = new Map<
  string,
  { href: string; title: string; slug: string; cachedAt: number }
>();

function getCachedSeriesMatch(
  sourceTag: 'a4u' | 'shahiid' | 'ms',
  queries: string[],
  preferredSeasonNum: number,
  preferDubbed: boolean,
): { href: string; title: string; slug: string } | null {
  const now = Date.now();
  for (const q of queries) {
    const key = `${sourceTag}:${q.toLowerCase()}:s${preferredSeasonNum}:d${preferDubbed ? 1 : 0}`;
    const hit = sourceSeriesMatchCache.get(key);
    if (hit && now - hit.cachedAt < SOURCE_SERIES_MATCH_TTL_MS) {
      return { href: hit.href, title: hit.title, slug: hit.slug };
    }
    if (hit) sourceSeriesMatchCache.delete(key);
  }
  return null;
}

function setCachedSeriesMatch(
  sourceTag: 'a4u' | 'shahiid' | 'ms',
  queries: string[],
  preferredSeasonNum: number,
  preferDubbed: boolean,
  val: { href: string; title: string; slug: string },
): void {
  if (sourceSeriesMatchCache.size > 400) {
    const firstKey = sourceSeriesMatchCache.keys().next().value;
    if (firstKey) sourceSeriesMatchCache.delete(firstKey);
  }
  const now = Date.now();
  for (const q of queries.slice(0, 3)) {
    const key = `${sourceTag}:${q.toLowerCase()}:s${preferredSeasonNum}:d${preferDubbed ? 1 : 0}`;
    sourceSeriesMatchCache.set(key, { ...val, cachedAt: now });
  }
}

function mapHostQualityEdge(label: string): EdgeSourceServerQuality {
  const q = (label || '').toUpperCase();
  if (q.includes('FHD') || q.includes('1080')) return '1080p';
  if (q.includes('SD') || q.includes('480') || q.includes('360')) return '480p';
  return '720p';
}

function extractSlugFromHrefEdge(href: string): string {
  try {
    const u = parseSafeEdgePublicUrl(href);
    const pathname = u ? u.pathname : href;
    const parts = pathname.split('/').filter(Boolean);
    const raw = parts[parts.length - 1] || '';
    try {
      return decodeURIComponent(raw).trim();
    } catch {
      return raw.trim();
    }
  } catch {
    return '';
  }
}

function parseEpisodeNumFromHrefOrText(href: string, text: string): string | null {
  let decoded = href || '';
  try {
    decoded = decodeURIComponent(decoded);
  } catch {}
  const m =
    text.match(/(?:الحلقة|حلقة|episode|ep)\s*[:#-]?\s*0*(\d+)/i) ||
    decoded.match(/-(?:الحلقة|حلقة|episode|ep)-0*(\d+)(?:[-/?#]|$)/i) ||
    text.match(/\b0*(\d{1,4})\b/) ||
    decoded.match(/[-/]0*(\d{1,4})(?:[-/?#]|$)/);
  if (!m?.[1]) return null;
  const num = parseInt(m[1], 10);
  if (!Number.isFinite(num) || num <= 0 || num > 5000) return null;
  return String(num);
}

// ============================================================================
// Uqload Dead / 30-Second Promo Detection
// ============================================================================

export async function checkUqloadIsDeadOrPromoEdge(
  rawHtml: string,
  combinedCode: string,
  mediaUrl: string,
  isHls: boolean,
  uqReferer: string,
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
): Promise<boolean> {
  const visible = (rawHtml || '').replace(
    /<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>/gi,
    ' ',
  );
  if (
    /(?:file is no longer available|as it expired or has been deleted|file was deleted|this video has been removed|video has expired or was deleted|video has been deleted|file has been deleted)/i.test(
      visible,
    )
  ) {
    return true;
  }

  if (!mediaUrl || /\/(?:premium|promo|teaser)(?:[/?#.]|$)/i.test(mediaUrl)) {
    return true;
  }

  const durationMatch = combinedCode.match(/\bduration\s*:\s*["']?(\d+(?:\.\d+)?)["']?/i);
  const declaredDurationSec = durationMatch?.[1] ? parseFloat(durationMatch[1]) : 0;
  if (Number.isFinite(declaredDurationSec) && declaredDurationSec > 0 && declaredDurationSec < 45) {
    return true;
  }
  const hasFullDurationConfig = Number.isFinite(declaredDurationSec) && declaredDurationSec >= 60;

  const safeMedia = parseSafeEdgePublicUrl(mediaUrl);
  if (!safeMedia) return true;

  try {
    if (isHls) {
      const res = await fetcher(safeMedia.toString(), {
        method: 'GET',
        headers: { Referer: uqReferer, Accept: '*/*' },
        timeoutMs: 3500,
      });
      if (res.status === 404 || res.status === 410) return true;
      if (!res.ok) return !hasFullDurationConfig;
      const body = res.text || '';
      if (/uqload\.[a-z]+\/premium/i.test(body)) return true;

      let manifestText = body;
      if (!/#EXTINF:/i.test(manifestText) && /#EXT-X-STREAM-INF/i.test(manifestText) && !hasFullDurationConfig) {
        const childLine = manifestText
          .split(/\r?\n/)
          .map((l) => l.trim())
          .find((l) => l && !l.startsWith('#'));
        if (childLine) {
          try {
            const childUrl = new URL(childLine, safeMedia.toString()).href;
            if (parseSafeEdgePublicUrl(childUrl)) {
              const childRes = await fetcher(childUrl, {
                method: 'GET',
                headers: { Referer: uqReferer, Accept: '*/*' },
                timeoutMs: 3000,
              });
              if (childRes.ok && childRes.text) {
                manifestText = childRes.text;
              }
            }
          } catch {}
        }
      }

      const infRe = /#EXTINF:\s*([0-9.]+)/gi;
      let m: RegExpExecArray | null;
      let totalSec = 0;
      let segCount = 0;
      while ((m = infRe.exec(manifestText)) !== null) {
        const d = parseFloat(m[1]);
        if (Number.isFinite(d) && d > 0) {
          totalSec += d;
          segCount += 1;
        }
      }
      if (segCount > 0 && totalSec > 0 && totalSec < 45) {
        return true;
      }
    } else {
      let totalBytes = 0;
      try {
        const headRes = await fetcher(safeMedia.toString(), {
          method: 'HEAD',
          headers: { Referer: uqReferer, Accept: '*/*' },
          timeoutMs: 3000,
        });
        if (headRes.status === 404 || headRes.status === 410) return true;
        const cl = parseInt(headRes.headers?.['content-length'] || '0', 10);
        if (Number.isFinite(cl) && cl > 0) totalBytes = cl;
      } catch {}

      if (totalBytes === 0) {
        const rangeRes = await fetcher(safeMedia.toString(), {
          method: 'GET',
          headers: { Referer: uqReferer, Range: 'bytes=0-0', Accept: '*/*' },
          timeoutMs: 3000,
        });
        if (rangeRes.status === 404 || rangeRes.status === 410) return true;
        const cr = rangeRes.headers?.['content-range'] || '';
        const crMatch = cr.match(/\/(\d+)/);
        if (crMatch?.[1]) {
          totalBytes = parseInt(crMatch[1], 10) || 0;
        } else {
          const cl = parseInt(rangeRes.headers?.['content-length'] || '0', 10);
          if (Number.isFinite(cl) && cl > 1000) totalBytes = cl;
        }
      }

      if (totalBytes > 0 && totalBytes < 3 * 1024 * 1024) {
        return true;
      }
    }
  } catch {}

  return false;
}

// ============================================================================
// Google Drive ID Normalization + Direct Video/Download Confirmation Resolver
// ============================================================================

export function extractGoogleDriveFileId(rawUrl: string): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  const lower = trimmed.toLowerCase();
  if (
    !lower.includes('drive.google') &&
    !lower.includes('drive.usercontent.google') &&
    !lower.includes('docs.google.com/file') &&
    !lower.includes('gdrive')
  ) {
    return null;
  }
  const match =
    trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/) ||
    trimmed.match(/\/d\/([a-zA-Z0-9_-]{10,})/) ||
    trimmed.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  return match?.[1] || null;
}

export function buildGoogleDriveConfirmedUrlFromHtml(html: string, baseUrl: string, fallbackId: string): string | null {
  if (!html) return null;
  const formMatch =
    html.match(/<form\b[^>]*id=["']download-form["'][^>]*action=["']([^"']+)["'][^>]*>([\s\S]*?)<\/form>/i) ||
    html.match(/<form\b[^>]*action=["'](https?:\/\/drive\.usercontent\.google\.com\/download[^"']*)["'][^>]*>([\s\S]*?)<\/form>/i);
  const params = new URLSearchParams();
  let actionUrl = formMatch?.[1] ? decodeHtmlEntitiesEdge(formMatch[1].trim()) : baseUrl;

  if (formMatch?.[2]) {
    const inputRe = /<input\b[^>]*>/gi;
    let im: RegExpExecArray | null;
    while ((im = inputRe.exec(formMatch[2])) !== null) {
      const tag = im[0];
      const name = tag.match(/\bname=["']([^"']+)["']/i)?.[1];
      const val = tag.match(/\bvalue=["']([^"']*)["']/i)?.[1] ?? '';
      if (name) params.set(name, decodeHtmlEntitiesEdge(val));
    }
  } else {
    const confirmM = html.match(/[?&]confirm=([a-zA-Z0-9_-]+)/i) || html.match(/\bname=["']confirm["'][^>]+value=["']([^"']+)["']/i);
    const uuidM = html.match(/[?&]uuid=([a-zA-Z0-9_-]+)/i) || html.match(/\bname=["']uuid["'][^>]+value=["']([^"']+)["']/i);
    const atM = html.match(/\bname=["']at["'][^>]+value=["']([^"']+)["']/i);
    if (!confirmM && !uuidM) return null;
    params.set('id', fallbackId);
    params.set('export', 'download');
    if (confirmM?.[1]) params.set('confirm', confirmM[1]);
    if (uuidM?.[1]) params.set('uuid', uuidM[1]);
    if (atM?.[1]) params.set('at', atM[1]);
  }

  if (!params.has('id')) params.set('id', fallbackId);
  if (!params.has('export')) params.set('export', 'download');
  if (!params.has('confirm')) params.set('confirm', 't');

  try {
    const u = new URL(actionUrl || 'https://drive.usercontent.google.com/download');
    params.forEach((v, k) => u.searchParams.set(k, v));
    return parseSafeEdgePublicUrl(u.toString()) ? u.toString() : null;
  } catch {
    return null;
  }
}

export async function resolveGoogleDriveDirectStreamEdge(
  rawUrl: string,
): Promise<{
  driveId: string;
  previewUrl: string;
  directUrl: string | null;
  sizeBytes?: number | null;
  streams?: { file: string; label: string; type: 'mp4' }[];
  isNotFound?: boolean;
}> {
  const driveId = extractGoogleDriveFileId(rawUrl);
  if (!driveId) {
    return { driveId: '', previewUrl: rawUrl, directUrl: null };
  }
  const previewUrl = `https://drive.google.com/file/d/${driveId}/preview`;
  const initialDownloadUrl = `https://drive.usercontent.google.com/download?id=${driveId}&export=download&confirm=t`;
  const uaHeaders = {
    'User-Agent': DEFAULT_BROWSER_UA,
    Accept: '*/*',
  };

  const probeCandidate = async (candidateUrl: string, cookieHeader = ''): Promise<{
    ok: boolean;
    notFound?: boolean;
    finalUrl: string;
    sizeBytes?: number | null;
    confirmUrl?: string | null;
    cookieHeader?: string;
  }> => {
    try {
      const safe = parseSafeEdgePublicUrl(candidateUrl);
      if (!safe) return { ok: false, finalUrl: candidateUrl };
      const hdrs: Record<string, string> = {
        ...uaHeaders,
        Range: 'bytes=0-0',
      };
      if (cookieHeader) hdrs.Cookie = cookieHeader;
      const probeCtrl = new AbortController();
      const probeTimer = setTimeout(() => probeCtrl.abort(), 4500);
      const resp = await fetch(safe.toString(), {
        method: 'GET',
        headers: hdrs,
        redirect: 'follow',
        signal: probeCtrl.signal,
      }).finally(() => clearTimeout(probeTimer));
      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      const setCookie = resp.headers.get('set-cookie') || '';
      const nextCookie = setCookie
        ? [cookieHeader, setCookie.split(/,\s*(?=[^;]+=[^;]+)/).map((c) => c.split(';')[0]).join('; ')].filter(Boolean).join('; ')
        : cookieHeader;
      if (resp.status === 404 || resp.status === 410) {
        try { await resp.body?.cancel(); } catch {}
        return { ok: false, notFound: true, finalUrl: resp.url || safe.toString() };
      }
      if (
        (resp.ok || resp.status === 206) &&
        (ct.startsWith('video/') || ct.includes('application/octet-stream'))
      ) {
        let sizeBytes: number | null = null;
        const cr = resp.headers.get('content-range') || '';
        const cm = cr.match(/\/(\d+)/);
        if (cm?.[1]) sizeBytes = parseInt(cm[1], 10) || null;
        else {
          const cl = parseInt(resp.headers.get('content-length') || '0', 10);
          if (cl > 1000) sizeBytes = cl;
        }
        try { await resp.body?.cancel(); } catch {}
        return { ok: true, finalUrl: resp.url || safe.toString(), sizeBytes, cookieHeader: nextCookie };
      }
      if (ct.includes('text/html')) {
        const html = await resp.text().catch(() => '');
        if (/sorry,\s*the file you have requested does not exist|file is in owner'?s trash/i.test(html)) {
          return { ok: false, notFound: true, finalUrl: resp.url || safe.toString() };
        }
        const confirmed = buildGoogleDriveConfirmedUrlFromHtml(html, resp.url || safe.toString(), driveId);
        return { ok: false, finalUrl: resp.url || safe.toString(), confirmUrl: confirmed, cookieHeader: nextCookie };
      }
      try { await resp.body?.cancel(); } catch {}
      return { ok: false, finalUrl: resp.url || safe.toString() };
    } catch {
      return { ok: false, finalUrl: candidateUrl };
    }
  };

  const firstProbe = await probeCandidate(initialDownloadUrl);
  if (firstProbe.ok) {
    return {
      driveId,
      previewUrl,
      directUrl: firstProbe.finalUrl || initialDownloadUrl,
      sizeBytes: firstProbe.sizeBytes,
      streams: [{ file: firstProbe.finalUrl || initialDownloadUrl, label: 'FHD', type: 'mp4' }],
    };
  }
  if (firstProbe.confirmUrl) {
    const secondProbe = await probeCandidate(firstProbe.confirmUrl, firstProbe.cookieHeader || '');
    if (secondProbe.ok) {
      return {
        driveId,
        previewUrl,
        directUrl: secondProbe.finalUrl || firstProbe.confirmUrl,
        sizeBytes: secondProbe.sizeBytes,
        streams: [{ file: secondProbe.finalUrl || firstProbe.confirmUrl, label: 'FHD', type: 'mp4' }],
      };
    }
  }

  // Fallback probe via get_video_info for public Drive videos
  try {
    const infoCtrl = new AbortController();
    const infoTimer = setTimeout(() => infoCtrl.abort(), 3500);
    const infoResp = await fetch(`https://drive.google.com/get_video_info?docid=${encodeURIComponent(driveId)}`, {
      headers: uaHeaders,
      signal: infoCtrl.signal,
    }).finally(() => clearTimeout(infoTimer));
    if (infoResp.ok) {
      const infoRaw = await infoResp.text();
      const params = new URLSearchParams(infoRaw);
      const streamMap = params.get('fmt_stream_map') || params.get('url_encoded_fmt_stream_map') || '';
      if (streamMap && !infoRaw.includes('errorcode=')) {
        const itagLabel: Record<string, string> = { '37': '1080p', '22': '720p', '59': '480p', '18': '360p' };
        const parsedStreams: { file: string; label: string; type: 'mp4'; score: number }[] = [];
        for (const entry of streamMap.split(',')) {
          const [itag, streamRaw] = entry.split('|');
          if (streamRaw && parseSafeEdgePublicUrl(streamRaw)) {
            const label = itagLabel[itag] || 'HD';
            parsedStreams.push({
              file: streamRaw,
              label,
              type: 'mp4',
              score: parseInt(label, 10) || 720,
            });
          } else {
            const qs = new URLSearchParams(entry);
            const u = qs.get('url');
            if (u && parseSafeEdgePublicUrl(u)) {
              const label = itagLabel[qs.get('itag') || ''] || 'HD';
              parsedStreams.push({ file: u, label, type: 'mp4', score: parseInt(label, 10) || 720 });
            }
          }
        }
        if (parsedStreams.length > 0) {
          parsedStreams.sort((a, b) => b.score - a.score);
          const clean = parsedStreams.map(({ file, label, type }) => ({ file, label, type }));
          return {
            driveId,
            previewUrl,
            directUrl: clean[0].file,
            streams: clean,
          };
        }
      }
    }
  } catch {}

  return { driveId, previewUrl, directUrl: null };
}

// ============================================================================
// SOURCE 1: w1.anime4up.rest
// ============================================================================

function normalizeRecentAnimeDedupeKey(rawTitle: string): string {
  return String(rawTitle || '')
    .toLowerCase()
    .replace(/^انمي\s+/i, '')
    .replace(/\s*(?:الحلقة|حلقة|episode|ep)\s*\d+.*$/i, '')
    .replace(/\s*مترجم[ةه]?.*$/i, '')
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ')
    .trim();
}

export async function fetchAnime4upRecentEpisodesEdge(
  page = 1,
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
): Promise<EdgeRecentEpisodeItem[]> {
  if (!isSourceEnabled('anime4up') || isSourceCircuitOpen('anime4up')) return [];
  const safePage = Math.max(1, page);
  const origins = getSourceOrigins('anime4up', {
    fallbackOrigins: ['https://4b.zby630s.shop', 'https://4v.yxqyziq.shop', 'https://animee4up.com', 'https://w1.anime4up.rest'],
  });
  const TARGET_UNIQUE_PER_PAGE = 18;
  const MAX_EXTRA_PAGES = 2;

  const parseEpisodePageHtml = (html: string): EdgeRecentEpisodeItem[] => {
    const out: EdgeRecentEpisodeItem[] = [];
    const seen = new Set<string>();
    const cardRe =
      /<div\b[^>]*class=["'][^"']*(?:episodes-card-container|anime-card-container)[^"']*["'][^>]*>([\s\S]*?)(?=<div\b[^>]*class=["'][^"']*(?:episodes-card-container|anime-card-container)|$)/gi;
    let m: RegExpExecArray | null;
    while ((m = cardRe.exec(html)) !== null) {
      const chunk = m[1] || '';
      const epHrefMatch =
        chunk.match(/<a\b[^>]*href=["'](https?:\/\/[^"']*animee?4up\.[^"']*\/episode\/[^"']+)["']/i) ||
        chunk.match(/<a\b[^>]*href=["'](https?:\/\/[^"']+\/episode\/[^"']+)["']/i);
      const epHref = epHrefMatch?.[1]?.trim() || '';
      if (!epHref || !parseSafeEdgePublicUrl(epHref)) continue;

      const animeTitleMatch =
        chunk.match(/<div\b[^>]*class=["'][^"']*ep-card-anime-title[^"']*["'][^>]*>([\s\S]*?)<\/div>/i) ||
        chunk.match(/<div\b[^>]*class=["'][^"']*anime-card-title[^"']*["'][^>]*>([\s\S]*?)<\/div>/i) ||
        chunk.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i);
      const animeTitleAttr =
        chunk.match(/<div\b[^>]*class=["'][^"']*anime-card-title[^"']*["'][^>]*\btitle=["']([^"']+)["']/i)?.[1] || '';
      const epTitleMatch =
        chunk.match(/<div\b[^>]*class=["'][^"']*episodes-card-title[^"']*["'][^>]*>([\s\S]*?)<\/div>/i) ||
        chunk.match(/<div\b[^>]*class=["'][^"']*ep_num[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
      const imgAltMatch =
        chunk.match(/<img[^>]+alt=["']([^"']+)["']/i)?.[1] || '';

      const rawAnimeTitle =
        stripHtmlTagsEdge(animeTitleMatch?.[1] || '') ||
        decodeHtmlEntitiesEdge(animeTitleAttr).trim() ||
        decodeHtmlEntitiesEdge(imgAltMatch).trim();
      const rawEpLabel = stripHtmlTagsEdge(epTitleMatch?.[1] || '');
      const epNum = parseEpisodeNumFromHrefOrText(epHref, rawEpLabel) || '1';

      const imgMatch =
        chunk.match(/<img[^>]+(?:data-image|data-src|data-lazy-src|src)=["'](https?:[^"']+)["']/i);
      const imageUrl = (imgMatch?.[1]?.trim() || '').replace(/-\d{2,3}x\d{2,3}(\.[a-z0-9]+)$/i, '$1');

      const slug = extractSlugFromHrefEdge(epHref);
      const encodedEpId = `a4u_ep__${encodeBase64UrlUtf8Edge(epHref)}`;
      const key = `${slug}:${epNum}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const cleanedDisplayTitle = rawAnimeTitle
        .replace(/^انمي\s+/i, '')
        .replace(/\s*(?:الحلقة|حلقة)\s*\d+.*$/i, '')
        .replace(/\s*مترجم[ةه]?.*$/i, '')
        .trim();
      if (!cleanedDisplayTitle || /^(?:TV|OVA|ONA|Movie|Special)(?:[\s·\-:]*[\d.]+)?$/i.test(cleanedDisplayTitle)) {
        continue;
      }

      const safeTitle =
        cleanedDisplayTitle.replace(/^(?:tv|ova|ona|ola)\s+\d+(?:\.\d+)?\s+/i, '').trim() ||
        slug.replace(/[-_]/g, ' ');
      out.push({
        id: encodedEpId,
        title: safeTitle,
        episode: epNum,
        imageUrl,
        link: epHref,
        source: 'anime4up',
      });
    }
    return out;
  };

  let workingOrigin = '';
  const deduped: EdgeRecentEpisodeItem[] = [];
  const indexByAnimeKey = new Map<string, number>();

  const ingest = (items: EdgeRecentEpisodeItem[]) => {
    for (const item of items) {
      const aKey = normalizeRecentAnimeDedupeKey(item.title) || item.id;
      const existingIdx = indexByAnimeKey.get(aKey);
      if (existingIdx !== undefined) {
        const existingEp = parseInt(deduped[existingIdx].episode, 10) || 0;
        const incomingEp = parseInt(item.episode, 10) || 0;
        if (incomingEp > existingEp) {
          deduped[existingIdx] = item;
        }
        continue;
      }
      indexByAnimeKey.set(aKey, deduped.length);
      deduped.push(item);
    }
  };

  for (const origin of origins) {
    const firstUrls =
      safePage > 1
        ? [`${origin}/episode/page/${safePage}/`]
        : [`${origin}/episode/`, `${origin}/`];
    for (const url of firstUrls) {
      try {
        const res = await fetcher(url, { timeoutMs: 4800 });
        if (!res.ok || !res.text) continue;
        const parsed = parseEpisodePageHtml(res.text);
        if (parsed.length > 0) {
          workingOrigin = origin;
          ingest(parsed);
          break;
        }
      } catch {}
    }
    if (deduped.length > 0) break;
  }

  // If a batch dump (e.g. 12 episodes of one finished anime) collapsed the page,
  // pull up to 2 extra pages so the shelf stays full of unique latest anime.
  if (workingOrigin && deduped.length > 0 && deduped.length < TARGET_UNIQUE_PER_PAGE) {
    for (let extra = 1; extra <= MAX_EXTRA_PAGES && deduped.length < TARGET_UNIQUE_PER_PAGE; extra++) {
      const nextPageNum = safePage + extra;
      try {
        const res = await fetcher(`${workingOrigin}/episode/page/${nextPageNum}/`, { timeoutMs: 4000 });
        if (!res.ok || !res.text) break;
        const parsed = parseEpisodePageHtml(res.text);
        if (parsed.length === 0) break;
        ingest(parsed);
      } catch {
        break;
      }
    }
  }

  return deduped;
}

async function searchAnime4upMatchedUrlEdge(
  candidateTitles: string[],
  preferredSeasonNum = 1,
  preferDubbed = false,
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
): Promise<{ href: string; title: string; slug: string } | null> {
  const queries: string[] = [];
  const pushQuery = (raw: string) => {
    const cleaned = cleanSearchQueryEdge(raw);
    if (cleaned && cleaned.length >= 2 && !queries.includes(cleaned)) {
      queries.push(cleaned);
    }
  };
  for (const t of candidateTitles) {
    pushQuery(t);
    const toOrdinal = (n: number) => {
      const mod100 = n % 100;
      if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
      if (n % 10 === 1) return `${n}st`;
      if (n % 10 === 2) return `${n}nd`;
      if (n % 10 === 3) return `${n}rd`;
      return `${n}th`;
    };
    const seasonMatch = String(t || '').match(/^(.*?)\s*\bseason\s*(\d+)\b(.*)$/i);
    if (seasonMatch) {
      const sNum = parseInt(seasonMatch[2], 10);
      if (sNum >= 2 && sNum <= 20) {
        pushQuery(`${seasonMatch[1].trim()} ${toOrdinal(sNum)} Season ${seasonMatch[3].trim()}`.trim());
      }
      if (seasonMatch[1].trim().length >= 3) {
        pushQuery(seasonMatch[1].trim());
      }
    }
    const ordMatch = String(t || '').match(/^(.*?)\s*\b(\d+)(?:st|nd|rd|th)\s+season\b(.*)$/i);
    if (ordMatch) {
      const sNum = parseInt(ordMatch[2], 10);
      if (sNum >= 2 && sNum <= 20) {
        pushQuery(`${ordMatch[1].trim()} Season ${sNum} ${ordMatch[3].trim()}`.trim());
      }
      if (ordMatch[1].trim().length >= 3) {
        pushQuery(ordMatch[1].trim());
      }
    }
  }
  if (!queries.length) return null;

  const cachedHit = getCachedSeriesMatch('a4u', queries, preferredSeasonNum, preferDubbed);
  if (cachedHit) return cachedHit;

  const queryHasMovie = /\b(?:movie|film)\b|فيلم|فلم/i.test(candidateTitles.join(' '));
  const queryHasDub = preferDubbed || /مدبلج|\bdub(?:bed)?\b/i.test(candidateTitles.join(' '));

  let bestOverall: { href: string; title: string; slug: string; score: number } | null = null;

  if (!isSourceEnabled('anime4up')) return null;
  const a4uOrigins = getSourceOrigins('anime4up', {
    fallbackOrigins: ['https://4b.zby630s.shop', 'https://4v.yxqyziq.shop', 'https://animee4up.com', 'https://w1.anime4up.rest'],
  });
  for (const baseOrigin of a4uOrigins) {
    for (const q of queries.slice(0, 5)) {
      try {
        const searchUrl = `${baseOrigin}/?search_param=animes&s=${encodeURIComponent(q)}`;
        const res = await fetcher(searchUrl, { timeoutMs: 5000 });
        if (!res.ok || !res.text) continue;

        const cardBlocks = res.text.split(/<div\b[^>]*class=["'][^"']*anime-card-container[^"']*["'][^>]*>/i);
        for (let i = 1; i < cardBlocks.length; i++) {
          const block = cardBlocks[i].slice(0, 4000);
          const hrefMatch =
            block.match(/<a\b[^>]*href=["'](https?:\/\/[^"']*animee?4up\.[^"']*\/anime\/[^"']+)["']/i);
          const href = hrefMatch?.[1]?.trim() || '';
          if (!href || !parseSafeEdgePublicUrl(href)) continue;

          const typeText = stripHtmlTagsEdge(
            block.match(/<div\b[^>]*class=["'][^"']*anime-card-type[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] || '',
          ).toLowerCase();
          if (!queryHasMovie && typeText.includes('movie')) continue;

          const titleHtml =
            block.match(/<div\b[^>]*class=["'][^"']*anime-card-title[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] ||
            block.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i)?.[1] ||
            '';
          const rawTitle =
            stripHtmlTagsEdge(titleHtml) ||
            decodeHtmlEntitiesEdge(block.match(/alt=["']([^"']+)["']/i)?.[1] || '') ||
            extractSlugFromHrefEdge(href).replace(/[-_]/g, ' ');

          if (!queryHasDub && /مدبلج|\bdub(?:bed)?\b/i.test(`${rawTitle} ${href}`)) continue;

          const slug = extractSlugFromHrefEdge(href).replace(/-\d+$/, '').trim();
          const titleWithType =
            typeText.includes('movie') && !/movie|فيلم/i.test(rawTitle) ? `${rawTitle} Movie` : rawTitle;
          const score = scoreTitleCandidate(q, titleWithType, preferredSeasonNum, queryHasDub);
          if (score > 0 && (!bestOverall || score > bestOverall.score)) {
            bestOverall = { href, title: rawTitle, slug, score };
          }
        }
        if (bestOverall && bestOverall.score >= 100) break;
      } catch {}
    }
    if (bestOverall) break;
  }

  if (bestOverall) {
    const result = { href: bestOverall.href, title: bestOverall.title, slug: bestOverall.slug };
    setCachedSeriesMatch('a4u', queries, preferredSeasonNum, preferDubbed, result);
    return result;
  }
  return null;
}

function parseAnime4upEpisodesFromHtmlEdge(html: string): EdgeSourceEpisode[] {
  const episodes: EdgeSourceEpisode[] = [];
  const seenNums = new Set<string>();
  const epRe = /<a\b[^>]*href=["'](https?:\/\/[^"']*animee?4up\.[^"']*\/episode\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = epRe.exec(html)) !== null) {
    const href = (m[1] || '').trim();
    if (!parseSafeEdgePublicUrl(href)) continue;
    const text = stripHtmlTagsEdge(m[2] || '');
    const epNum = parseEpisodeNumFromHrefOrText(href, text);
    if (!epNum || seenNums.has(epNum)) continue;
    seenNums.add(epNum);
    episodes.push({
      id: `a4u_ep__${encodeBase64UrlUtf8Edge(href)}`,
      num: epNum,
      title: `الحلقة ${epNum}`,
      link: href,
      seasonNumber: 1,
    });
  }
  return episodes;
}

export async function fetchAnime4upDetailsEdge(
  candidateTitles: string[],
  preferredSeasonNum = 1,
  preferDubbed = false,
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
): Promise<EdgeSourceAnimeDetails | null> {
  const matched = await searchAnime4upMatchedUrlEdge(
    candidateTitles,
    preferredSeasonNum,
    preferDubbed,
    fetcher,
  );
  if (!matched) return null;

  try {
    const page1Res = await fetcher(matched.href, { timeoutMs: 6500 });
    if (!page1Res.ok || !page1Res.text) return null;
    const html1 = page1Res.text;

    const title =
      stripHtmlTagsEdge(html1.match(/<h1\b[^>]*class=["'][^"']*anime-details-title[^"']*["'][^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '') ||
      stripHtmlTagsEdge(html1.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '') ||
      matched.title;

    const posterUrl =
      html1.match(/<meta[^>]+property=["']og:image["'][^>]+content=["'](https?:[^"']+)["']/i)?.[1] ||
      html1.match(/<img[^>]+class=["'][^"']*thumbnail[^"']*["'][^>]+src=["'](https?:[^"']+)["']/i)?.[1] ||
      '';

    const description = stripHtmlTagsEdge(
      html1.match(/<p\b[^>]*class=["'][^"']*anime-story[^"']*["'][^>]*>([\s\S]*?)<\/p>/i)?.[1] || '',
    );

    const statusRaw = stripHtmlTagsEdge(html1.match(/حالة\s*الأنمي[\s\S]{0,160}?<\/a>|<span[^>]*>مكتمل|<span[^>]*>يعرض/i)?.[0] || '');
    const status = statusRaw.includes('مكتمل') ? 'مكتمل' : 'مستمر';

    const allEpisodes = new Map<string, EdgeSourceEpisode>();
    for (const ep of parseAnime4upEpisodesFromHtmlEdge(html1)) {
      allEpisodes.set(ep.num, ep);
    }

    let maxPage = 1;
    const pagRe = /href=["'][^"']*(?:\/page\/|[?&]page=)(\d+)[^"']*["']/gi;
    let pm: RegExpExecArray | null;
    while ((pm = pagRe.exec(html1)) !== null) {
      const pNum = parseInt(pm[1], 10);
      if (Number.isFinite(pNum) && pNum > maxPage) {
        maxPage = pNum;
      }
    }
    maxPage = Math.min(maxPage, 60);

    if (maxPage > 1) {
      const baseClean = matched.href.replace(/\/+$/, '');
      const pages: number[] = [];
      for (let p = 2; p <= maxPage; p++) pages.push(p);

      // Fetch pagination pages in parallel batches of 15 for fast full-series coverage (e.g. One Piece ~2.2s)
      const batchStartedAt = Date.now();
      for (let i = 0; i < pages.length; i += 15) {
        if (Date.now() - batchStartedAt > 7800) break;
        const batch = pages.slice(i, i + 15);
        const batchResults = await Promise.allSettled(
          batch.map(async (pNum) => {
            const pUrl = `${baseClean}/page/${pNum}/`;
            const pRes = await fetcher(pUrl, {
              headers: { Referer: matched.href },
              timeoutMs: 3800,
            });
            if (!pRes.ok || !pRes.text) return [];
            return parseAnime4upEpisodesFromHtmlEdge(pRes.text);
          }),
        );
        for (const r of batchResults) {
          if (r.status === 'fulfilled') {
            for (const ep of r.value) {
              if (!allEpisodes.has(ep.num)) {
                allEpisodes.set(ep.num, ep);
              }
            }
          }
        }
      }
    }

    const episodes = Array.from(allEpisodes.values()).sort(
      (a, b) => (parseInt(a.num, 10) || 0) - (parseInt(b.num, 10) || 0),
    );
    if (episodes.length === 0) return null;

    return {
      source: 'anime4up',
      id: matched.slug || extractSlugFromHrefEdge(matched.href),
      slug: matched.slug || extractSlugFromHrefEdge(matched.href),
      title,
      posterUrl,
      description,
      status,
      episodes,
    };
  } catch {
    return null;
  }
}

export async function extractAnime4upEpisodeServersEdge(
  epIdOrUrl: string,
  candidateTitles: string[] = [],
  epNum: string | number = '1',
  preferredSeasonNum = 1,
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
  alternateEpNums: string[] = [],
): Promise<EdgeSourceServer[]> {
  let epPageUrl = '';
  if (epIdOrUrl.startsWith('a4u_ep__')) {
    const decoded = decodeBase64Utf8Edge(epIdOrUrl.replace(/^a4u_ep__/, ''));
    if (parseSafeEdgePublicUrl(decoded)) epPageUrl = decoded;
  } else if (/^https?:\/\/[^/]*animee?4up\./i.test(epIdOrUrl) && parseSafeEdgePublicUrl(epIdOrUrl)) {
    epPageUrl = epIdOrUrl;
  }

  const cleanEp = String(parseInt(String(epNum), 10) || epNum || '1').trim();
  let lookupEpNums: string[] = [cleanEp];
  let matchedAnimeReferer = getAnime4upOrigin();

  if (!epPageUrl && candidateTitles.length > 0) {
    const matched = await searchAnime4upMatchedUrlEdge(candidateTitles, preferredSeasonNum, false, fetcher);
    if (matched?.href) {
      matchedAnimeReferer = matched.href;
      const safeAlts = filterSafeAlternateEpisodeNums(
        cleanEp,
        alternateEpNums,
        `${matched.title || ''} ${matched.slug || ''}`,
        preferredSeasonNum,
      );
      lookupEpNums = [cleanEp, ...safeAlts];
      try {
        const res1 = await fetcher(matched.href, { timeoutMs: 5000 });
        if (res1.ok && res1.text) {
          const eps1 = parseAnime4upEpisodesFromHtmlEdge(res1.text);
          const directMatch =
            eps1.find((e) => e.num === cleanEp) ||
            eps1.find((e) => lookupEpNums.includes(e.num));
          if (directMatch) {
            epPageUrl = directMatch.link;
          } else if (eps1.length > 0) {
            let maxPage = 1;
            const pagRe = /href=["'][^"']*(?:\/page\/|[?&]page=)(\d+)[^"']*["']/gi;
            let pm: RegExpExecArray | null;
            while ((pm = pagRe.exec(res1.text)) !== null) {
              maxPage = Math.max(maxPage, parseInt(pm[1], 10) || 1);
            }
            maxPage = Math.min(maxPage, 60);
            if (maxPage > 1) {
              const targetEpForPaging = lookupEpNums[lookupEpNums.length - 1] || cleanEp;
              const targetNum = parseInt(targetEpForPaging, 10) || 1;
              const nums1 = eps1.map((e) => parseInt(e.num, 10) || 0).filter((n) => n > 0);
              const maxEp1 = Math.max(...nums1);
              const minEp1 = Math.min(...nums1);
              const perPage = Math.max(10, eps1.length);
              const estPage =
                targetNum < minEp1
                  ? Math.min(maxPage, Math.max(2, Math.floor((maxEp1 - targetNum) / perPage) + 1))
                  : Math.min(maxPage, Math.max(2, Math.ceil(targetNum / perPage)));
              const candidatePages = Array.from(
                new Set([estPage, estPage - 1, estPage + 1, estPage - 2, estPage + 2, 2, maxPage].filter((p) => p >= 2 && p <= maxPage)),
              );
              const baseClean = matched.href.replace(/\/+$/, '');
              const pageResults = await Promise.allSettled(
                candidatePages.slice(0, 6).map(async (pNum) => {
                  const pRes = await fetcher(`${baseClean}/page/${pNum}/`, {
                    headers: { Referer: matched.href },
                    timeoutMs: 3800,
                  });
                  if (!pRes.ok || !pRes.text) return null;
                  const pEps = parseAnime4upEpisodesFromHtmlEdge(pRes.text);
                  return (
                    pEps.find((e) => e.num === cleanEp) ||
                    pEps.find((e) => lookupEpNums.includes(e.num)) ||
                    null
                  );
                }),
              );
              for (const pr of pageResults) {
                if (pr.status === 'fulfilled' && pr.value) {
                  epPageUrl = pr.value.link;
                  break;
                }
              }
            }
          }
        }
      } catch {}
    }
  }

  if (!epPageUrl || !parseSafeEdgePublicUrl(epPageUrl)) return [];

  try {
    const epRes = await fetcher(epPageUrl, {
      headers: { Referer: matchedAnimeReferer },
      timeoutMs: 5000,
    });
    if (!epRes.ok || !epRes.text) return [];
    const epHtml = epRes.text;

    const epIdMatch =
      epHtml.match(/(?:const|let|var)\s+episodeId\s*=\s*(\d+)/) ||
      epHtml.match(/episodeId\s*[:=]\s*["']?(\d+)["']?/) ||
      epHtml.match(/\{ep:(\d+),kind:['"](?:watch|download)['"]/) ||
      epHtml.match(/<input[^>]+id=["']episodeId["'][^>]+value=["'](\d+)["']/i);
    const episodeId = epIdMatch?.[1] || '';
    if (!episodeId) return [];

    const watchItems: { watchId: string; label: string }[] = [];
    const watchAttrRe = /<(?:li|a)\b([^>]*\bdata-watch=["']([^"']+)["'][^>]*)>([\s\S]*?)<\/(?:li|a)>/gi;
    let wm: RegExpExecArray | null;
    while ((wm = watchAttrRe.exec(epHtml)) !== null) {
      const watchId = (wm[2] || '').trim();
      const label = stripHtmlTagsEdge(wm[3] || '');
      if (!watchId || watchItems.some((w) => w.watchId === watchId)) continue;
      if (/\bhqq\b|hqq\.|netu|waaw/i.test(label)) continue;
      watchItems.push({ watchId, label });
    }

    const downloadItems: { downloadId: string; label: string; qualityText: string }[] = [];
    const rowParts = epHtml.split(/<\/tr>/i);
    for (const row of rowParts) {
      const dlMatch = row.match(/\bdata-a4sl-download=["']([^"']+)["']/i);
      if (!dlMatch) continue;
      const downloadId = dlMatch[1].trim();
      if (!downloadId || downloadItems.some((d) => d.downloadId === downloadId)) continue;
      const serverTd = stripHtmlTagsEdge(row.match(/<td[^>]*class=["'][^"']*td-server[^"']*["'][^>]*>([\s\S]*?)<\/td>/i)?.[1] || '');
      const qualityTd = stripHtmlTagsEdge(row.match(/<td[^>]*class=["'][^"']*td-quality[^"']*["'][^>]*>([\s\S]*?)<\/td>/i)?.[1] || '');
      if (/\bhqq\b|hqq\.|netu|waaw/i.test(serverTd)) continue;
      downloadItems.push({
        downloadId,
        label: serverTd,
        qualityText: qualityTd,
      });
    }
    if (downloadItems.length === 0) {
      const dlAttrRe = /data-a4sl-download=["']([^"']+)["']/gi;
      let dm: RegExpExecArray | null;
      while ((dm = dlAttrRe.exec(epHtml)) !== null) {
        const downloadId = dm[1].trim();
        if (!downloadId || downloadItems.some((d) => d.downloadId === downloadId)) continue;
        downloadItems.push({ downloadId, label: '', qualityText: '' });
      }
    }

    if (watchItems.length === 0 && downloadItems.length === 0) return [];

    const baseEpUrl = epPageUrl.split('?')[0];
    const tasks: Array<() => Promise<EdgeSourceServer | null>> = [
      ...watchItems.slice(0, 32).map(({ watchId, label }) => async () => {
        const postRes = await fetcher(`${baseEpUrl}?a4sl_media=1`, {
          method: 'POST',
          headers: {
            Accept: 'application/json, text/plain, */*',
            Referer: baseEpUrl,
            'X-Requested-With': 'XMLHttpRequest',
            'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          },
          body: new URLSearchParams({ ep: episodeId, kind: 'watch', id: watchId }).toString(),
          timeoutMs: 4200,
          skipCircuitTrip: true,
        });
        if (!postRes.ok || !postRes.text) return null;
        let payload: { play?: string } | null = null;
        try {
          payload = JSON.parse(postRes.text);
        } catch {
          return null;
        }
        let playUrl = String(payload?.play || '').replace(/\\\//g, '/').trim();
        if (playUrl.startsWith('//')) playUrl = `https:${playUrl}`;
        if (!playUrl || !parseSafeEdgePublicUrl(playUrl)) return null;
        if (isAdShortenerUrl(playUrl) || isDeadLegacyHostUrl(playUrl)) return null;

        const cleanedHint = label
          .replace(/\b(?:FHD|HD|SD|1080p|720p|480p|360p)\b/gi, '')
          .replace(/متعدد\s*الجودات/g, '')
          .replace(/\s+/g, ' ')
          .trim();
        const serverName = normalizeArabicHostName(cleanedHint, playUrl);
        const quality: EdgeSourceServerQuality = isMultiQualityWatchHost(serverName, playUrl)
          ? 'multi'
          : mapHostQualityEdge(label);

        return {
          serverName,
          url: playUrl,
          type: 'iframe',
          quality,
          category: 'watch',
          source: 'anime4up',
        } as EdgeSourceServer;
      }),
      ...downloadItems.slice(0, 28).map(({ downloadId, label, qualityText }) => async () => {
        const postRes = await fetcher(`${baseEpUrl}?a4sl_media=1`, {
          method: 'POST',
          redirect: 'manual',
          headers: {
            Accept: '*/*',
            Referer: baseEpUrl,
            'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          },
          body: new URLSearchParams({ ep: episodeId, kind: 'download', id: downloadId }).toString(),
          timeoutMs: 4200,
          skipCircuitTrip: true,
        });
        let dlUrl = String(postRes.headers?.location || '').trim();
        if (!dlUrl && postRes.url && !/animee?4up\./i.test(postRes.url)) {
          dlUrl = postRes.url.trim();
        }
        if (!dlUrl && postRes.text) {
          try {
            const json = JSON.parse(postRes.text);
            dlUrl = String(json?.url || json?.download || json?.play || '').replace(/\\\//g, '/').trim();
          } catch {
            const hrefM = postRes.text.match(/https?:\/\/[^\s"'<>]+/i);
            if (hrefM && !/animee?4up\./i.test(hrefM[0])) dlUrl = hrefM[0];
          }
        }
        if (dlUrl.startsWith('//')) dlUrl = `https:${dlUrl}`;
        if (!dlUrl || !parseSafeEdgePublicUrl(dlUrl)) return null;
        if (/animee?4up\./i.test(dlUrl)) return null;
        if (isAdShortenerUrl(dlUrl) || isDeadLegacyHostUrl(dlUrl)) return null;

        const cleanedHint = label
          .replace(/\b(?:FHD|HD|SD|1080p|720p|480p|360p)\b/gi, '')
          .replace(/متعدد\s*الجودات/g, '')
          .replace(/\s+/g, ' ')
          .trim();
        const serverName = normalizeArabicHostName(cleanedHint, dlUrl);
        const quality: EdgeSourceServerQuality = isMultiQualityWatchHost(serverName, dlUrl)
          ? 'multi'
          : mapHostQualityEdge(`${qualityText} ${label}`);

        return {
          serverName,
          url: dlUrl,
          type: /\.(?:mp4|mkv)(?:$|[?#])/i.test(dlUrl) ? 'direct' : 'iframe',
          quality,
          category: 'download',
          source: 'anime4up',
        } as EdgeSourceServer;
      }),
    ];

    const out: EdgeSourceServer[] = [];
    const MAX_CONCURRENCY = 6;
    let nextIdx = 0;
    const worker = async () => {
      while (nextIdx < tasks.length) {
        const idx = nextIdx++;
        try {
          const item = await tasks[idx]();
          if (item) out.push(item);
        } catch {
          // Ignore individual server item failures so they don't abort the batch.
        }
      }
    };
    const poolSize = Math.min(MAX_CONCURRENCY, tasks.length);
    await Promise.all(Array.from({ length: poolSize }, () => worker()));
    return normalizeArabicServerList(out);
  } catch {
    return [];
  }
}

// ============================================================================
// SOURCE 2: m.myseed.tv
// ============================================================================

async function resolveMySeedEmbedUrlEdge(
  rawAttrUrl: string,
  watchReferer: string,
  fetcher: EdgeSourceFetcher,
): Promise<string | null> {
  let candidate = decodeHtmlEntitiesEdge(rawAttrUrl || '').trim();
  if (!candidate) return null;
  if (candidate.startsWith('//')) candidate = `https:${candidate}`;
  if (candidate.startsWith('/')) {
    candidate = `${getMySeedOrigin()}${candidate}`;
  }

  // Case 1: m.myseed.pics/vid/?id=<base64>
  if (candidate.includes('myseed.pics/vid/') || /[?&]id=/.test(candidate)) {
    try {
      const u = parseSafeEdgePublicUrl(candidate);
      if (u && u.hostname.includes('myseed.pics')) {
        const idB64 = u.searchParams.get('id') || '';
        const decoded = decodeBase64Utf8Edge(idB64).trim();
        if (decoded && parseSafeEdgePublicUrl(decoded)) {
          return decoded;
        }
      }
    } catch {}
  }

  // Case 2: /vids.php?t=<token> or player-gateway.php (must resolve with MySeed Referer, otherwise blocked in iframe)
  if (candidate.includes('vids.php') || candidate.includes('player-gateway.php')) {
    const safeVids = parseSafeEdgePublicUrl(candidate);
    if (!safeVids) return null;
    try {
      const res = await fetcher(safeVids.toString(), {
        headers: { Referer: watchReferer },
        timeoutMs: 4200,
      });
      if (!res.ok || !res.text) return null;
      if (/هذا الموقع غير رسمي|موقع مزيف|link expired/i.test(res.text)) return null;
      const iframeMatch =
        res.text.match(/<iframe[^>]+src=["'](https?:[^"']+)["']/i) ||
        res.text.match(/src\s*[:=]\s*["'](https?:[^"']+)["']/i) ||
        res.text.match(/file\s*:\s*["'](https?:[^"']+(?:\.mp4|\.m3u8)[^"']*)["']/i);
      if (iframeMatch?.[1]) {
        const resolved = decodeHtmlEntitiesEdge(iframeMatch[1].replace(/\\\//g, '/').trim());
        if (parseSafeEdgePublicUrl(resolved) && !resolved.includes('player-gateway.php')) return resolved;
      }
    } catch {
      return null;
    }
    return null;
  }

  return parseSafeEdgePublicUrl(candidate) ? candidate : null;
}

function parseMySeedCardAnchorsEdge(html: string): { href: string; title: string }[] {
  const results: { href: string; title: string }[] = [];
  const seen = new Set<string>();
  const cardRe = /<a\b[^>]*href=["'](https?:\/\/[^"']*myseed\.[^"'/?#]+\/[^"'#]+)["'][^>]*title=["']([^"']+)["'][^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = cardRe.exec(html)) !== null) {
    const href = (m[1] || '').trim();
    const title = decodeHtmlEntitiesEdge(m[2] || '').trim();
    if (!href || !title || seen.has(href)) continue;
    if (!parseSafeEdgePublicUrl(href)) continue;
    if (/\/(?:find|category|genre|actor|release-year|language|quality|country|recently|trend|series|movies|main|wp-)/i.test(href)) {
      continue;
    }
    seen.add(href);
    results.push({ href, title });
  }
  return results;
}

function matchesMySeedEpisodeNumber(title: string, href: string, targetEpNum: string): boolean {
  const cleanTarget = String(parseInt(targetEpNum, 10) || targetEpNum || '').trim();
  if (!cleanTarget) return false;
  let decodedHref = href;
  try {
    decodedHref = decodeURIComponent(href);
  } catch {}
  const epRegex = new RegExp(`(?:الحلقة|حلقة|eps?|episode)[-\\s_]*0*${cleanTarget}(?:\\D|$)`, 'i');
  return epRegex.test(title) || epRegex.test(decodedHref);
}

async function searchMySeedSeriesUrlEdge(
  candidateTitles: string[],
  preferredSeasonNum = 1,
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
): Promise<{ href: string; title: string; slug: string } | null> {
  const queries: string[] = [];
  for (const t of candidateTitles) {
    const cleaned = cleanSearchQueryEdge(t);
    if (cleaned && cleaned.length >= 2 && !queries.includes(cleaned)) {
      queries.push(cleaned);
    }
  }
  if (!queries.length) return null;

  const cachedHit = getCachedSeriesMatch('ms', queries, preferredSeasonNum, false);
  if (cachedHit) return cachedHit;

  if (!isSourceEnabled('myseed')) return null;
  const mySeedBase = getMySeedOrigin();
  let best: { href: string; title: string; slug: string; score: number } | null = null;
  for (const q of queries.slice(0, 3)) {
    try {
      const searchUrl = `${mySeedBase}/find/?word=${encodeURIComponent(q)}&type=series`;
      const res = await fetcher(searchUrl, { timeoutMs: 4800 });
      if (!res.ok || !res.text) continue;

      for (const card of parseMySeedCardAnchorsEdge(res.text)) {
        const score = scoreTitleCandidate(q, card.title, preferredSeasonNum, false);
        const selaryBoost = card.href.includes('/selary/') ? 8 : 0;
        const total = score > 0 ? score + selaryBoost : 0;
        if (total > 0 && (!best || total > best.score)) {
          best = { href: card.href, title: card.title, slug: extractSlugFromHrefEdge(card.href), score: total };
        }
      }
      if (best && best.score >= 95) break;
    } catch {}
  }

  if (best) {
    const result = { href: best.href, title: best.title, slug: best.slug };
    setCachedSeriesMatch('ms', queries, preferredSeasonNum, false, result);
    return result;
  }
  return null;
}

export async function fetchMySeedDetailsEdge(
  candidateTitles: string[],
  preferredSeasonNum = 1,
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
): Promise<EdgeSourceAnimeDetails | null> {
  const matched = await searchMySeedSeriesUrlEdge(candidateTitles, preferredSeasonNum, fetcher);
  if (!matched) return null;

  try {
    const res = await fetcher(matched.href, { timeoutMs: 5500 });
    if (!res.ok || !res.text) return null;
    const html = res.text;

    const episodes: EdgeSourceEpisode[] = [];
    const seenNums = new Set<string>();
    const watchRe = /<a\b[^>]*href=["'](https?:\/\/[^"']*myseed\.[^"']*\/watch\/[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let m: RegExpExecArray | null;
    while ((m = watchRe.exec(html)) !== null) {
      const href = (m[1] || '').trim();
      if (!parseSafeEdgePublicUrl(href)) continue;
      const text = stripHtmlTagsEdge(m[2] || '');
      const epNum = parseEpisodeNumFromHrefOrText(href, text);
      if (!epNum || seenNums.has(epNum)) continue;
      seenNums.add(epNum);
      episodes.push({
        id: `myseed_ep__${encodeBase64UrlUtf8Edge(href)}`,
        num: epNum,
        title: `الحلقة ${epNum}`,
        link: href,
        seasonNumber: preferredSeasonNum,
      });
    }

    if (episodes.length === 0 && matched.href.includes('/watch/')) {
      const epNum = parseEpisodeNumFromHrefOrText(matched.href, matched.title) || '1';
      episodes.push({
        id: `myseed_ep__${encodeBase64UrlUtf8Edge(matched.href)}`,
        num: epNum,
        title: `الحلقة ${epNum}`,
        link: matched.href,
        seasonNumber: preferredSeasonNum,
      });
    }

    if (episodes.length === 0) return null;
    episodes.sort((a, b) => (parseInt(a.num, 10) || 0) - (parseInt(b.num, 10) || 0));

    const posterUrl =
      html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["'](https?:[^"']+)["']/i)?.[1] || '';
    const description = stripHtmlTagsEdge(
      html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)?.[1] || '',
    );

    return {
      source: 'myseed',
      id: matched.slug,
      slug: matched.slug,
      title: matched.title,
      posterUrl,
      description,
      status: 'مستمر',
      episodes,
    };
  } catch {
    return null;
  }
}

export async function extractMySeedEpisodeServersEdge(
  epIdOrUrl: string,
  candidateTitles: string[] = [],
  epNum: string | number = '1',
  preferredSeasonNum = 1,
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
  alternateEpNums: string[] = [],
): Promise<EdgeSourceServer[]> {
  let watchUrl = '';
  if (epIdOrUrl.startsWith('myseed_ep__')) {
    const decoded = decodeBase64Utf8Edge(epIdOrUrl.replace(/^myseed_ep__/, ''));
    if (parseSafeEdgePublicUrl(decoded)) watchUrl = decoded;
  } else if (/^https?:\/\/[^/]*myseed\./i.test(epIdOrUrl) && parseSafeEdgePublicUrl(epIdOrUrl)) {
    watchUrl = epIdOrUrl.includes('/watch')
      ? epIdOrUrl
      : `${epIdOrUrl.replace(/\/+$/, '')}/watch/`;
  }

  const cleanEp = String(parseInt(String(epNum), 10) || epNum || '1').trim();
  const lookupEpNums = Array.from(
    new Set([cleanEp, ...(Array.isArray(alternateEpNums) ? alternateEpNums : [])].map((e) => String(e).trim()).filter(Boolean)),
  );
  if (!watchUrl && candidateTitles.length > 0) {
    const queries: string[] = [];
    for (const t of candidateTitles) {
      const cleaned = cleanSearchQueryEdge(t);
      if (cleaned && cleaned.length >= 2 && !queries.includes(cleaned)) {
        queries.push(cleaned);
      }
    }

    let bestEpCard: { href: string; score: number } | null = null;
    const mySeedBase = getMySeedOrigin();
    for (const q of queries.slice(0, 2)) {
      const findUrls = [
        `${mySeedBase}/find/?word=${encodeURIComponent(q)}&type=episodes`,
        `${mySeedBase}/find/?word=${encodeURIComponent(`${q} ${cleanEp}`)}&type=episodes`,
      ];
      for (const findUrl of findUrls) {
        try {
          const findRes = await fetcher(findUrl, { timeoutMs: 4800 });
          if (!findRes.ok || !findRes.text) continue;
          const cards = parseMySeedCardAnchorsEdge(findRes.text);
          for (const card of cards) {
            if (!lookupEpNums.some((epCand) => matchesMySeedEpisodeNumber(card.title, card.href, epCand))) continue;
            const titleScore = scoreTitleCandidate(q, card.title, preferredSeasonNum, false);
            if (titleScore > 0 && (!bestEpCard || titleScore > bestEpCard.score)) {
              bestEpCard = { href: card.href, score: titleScore };
            }
          }
          if (bestEpCard && bestEpCard.score >= 85) break;
        } catch {}
      }
      if (bestEpCard && bestEpCard.score >= 85) break;
    }

    if (bestEpCard?.href) {
      watchUrl = `${bestEpCard.href.replace(/\/+$/, '')}/watch/`;
    } else {
      const details = await fetchMySeedDetailsEdge(candidateTitles, preferredSeasonNum, fetcher);
      const ep =
        details?.episodes.find((e) => e.num === cleanEp) ||
        details?.episodes.find((e) => lookupEpNums.includes(e.num));
      if (ep?.link) watchUrl = ep.link;
    }
  }
  if (!watchUrl || !parseSafeEdgePublicUrl(watchUrl)) return [];

  try {
    const res = await fetcher(watchUrl, { timeoutMs: 5500 });
    if (!res.ok || !res.text) return [];
    const html = res.text;

    const rawEntries: { rawUrl: string; serverHint: string; qualityHint: string }[] = [];
    const tagRe = /<(?:li|a|button)\b([^>]*\bdata-link=["']([^"']+)["'][^>]*)>([\s\S]*?)<\/(?:li|a|button)>/gi;
    let m: RegExpExecArray | null;
    while ((m = tagRe.exec(html)) !== null) {
      const attrs = m[1] || '';
      const rawUrl = (m[2] || '').trim();
      if (!rawUrl || rawEntries.some((x) => x.rawUrl === rawUrl)) continue;
      const rawDataServerName = attrs.match(/\bdata-server-name=["']([^"']+)["']/i)?.[1] || '';
      const rawDataServer = attrs.match(/\bdata-server=["']([^"']+)["']/i)?.[1] || '';
      const innerLabel = stripHtmlTagsEdge(m[3] || '');
      const serverHint =
        rawDataServerName.trim() ||
        innerLabel ||
        (/^\d+$/.test(rawDataServer.trim()) ? '' : rawDataServer.trim()) ||
        'مشغل احتياطي';
      const qualityHint =
        attrs.match(/\bdata-qu=["']([^"']+)["']/i)?.[1] ||
        stripHtmlTagsEdge(m[3] || '');
      rawEntries.push({ rawUrl, serverHint, qualityHint });
    }

    if (rawEntries.length === 0) return [];

    const resolved = await Promise.allSettled(
      rawEntries.slice(0, 12).map(async (entry) => {
        const finalUrl = await resolveMySeedEmbedUrlEdge(entry.rawUrl, watchUrl, fetcher);
        if (!finalUrl || isAdShortenerUrl(finalUrl) || isDeadLegacyHostUrl(finalUrl)) return null;
        const serverName = normalizeArabicHostName(entry.serverHint, finalUrl);
        const quality: EdgeSourceServerQuality = isMultiQualityWatchHost(serverName, finalUrl)
          ? 'multi'
          : mapHostQualityEdge(entry.qualityHint);
        const isDirectMedia = /\.(?:mp4|m3u8)(?:$|\?)/i.test(finalUrl);
        return {
          serverName,
          url: finalUrl,
          type: isDirectMedia ? (finalUrl.includes('.m3u8') ? 'hls' : 'direct') : 'iframe',
          quality,
          category: 'watch',
          source: 'myseed',
        } as EdgeSourceServer;
      }),
    );

    const out: EdgeSourceServer[] = [];
    for (const r of resolved) {
      if (r.status === 'fulfilled' && r.value) {
        out.push(r.value);
      }
    }
    return normalizeArabicServerList(out);
  } catch {
    return [];
  }
}

// ============================================================================
// SOURCE 1.5 (PRIMARY BACKUP & BACKFILL): shahiid-anime.net
// ============================================================================

function cleanShahiidCardLabelEdge(raw: string, fallbackHref: string): string {
  const stripped = stripHtmlTagsEdge(raw || '')
    .replace(/\b(?:TV|OVA|ONA|Special|Movie)\b\s*(?:\d+(?:\.\d+)?)?/gi, ' ')
    .replace(/(?:^|\s)(?:مكتمل[ة]?|يعرض\s*حالياً|يعرض\s*حاليا|مستمر[ة]?|منتهي[ة]?|قادم)(?=\s|$)/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (stripped && stripped.length >= 2 && !/^(?:مكتمل[ة]?|يعرض|مستمر[ة]?|منتهي[ة]?|مشاهدة|الحلقة|[\d.]+)$/i.test(stripped)) {
    return stripped;
  }
  return extractSlugFromHrefEdge(fallbackHref).replace(/[-_]/g, ' ');
}

function parseShahiidCatalogCardsEdge(
  html: string,
  allowedKinds: ('series' | 'seasons' | 'episodes')[] = ['series', 'seasons'],
): { href: string; title: string; kind: 'series' | 'seasons' | 'episodes' }[] {
  const byHref = new Map<string, { href: string; title: string; kind: 'series' | 'seasons' | 'episodes' }>();
  const kindGroup = allowedKinds.join('|');
  const anchorRe = new RegExp(
    `<a\\b[^>]*href=["'](https?:\\/\\/[^"']*shahiid-anime\\.net\\/(${kindGroup})\\/([^"'?#]+))["'][^>]*>([\\s\\S]*?)<\\/a>`,
    'gi',
  );
  let m: RegExpExecArray | null;
  while ((m = anchorRe.exec(html)) !== null) {
    const href = (m[1] || '').trim();
    const kind = (m[2] || '').toLowerCase() as 'series' | 'seasons' | 'episodes';
    const tail = (m[3] || '').trim();
    if (!href || !tail || /^page\//i.test(tail) || !parseSafeEdgePublicUrl(href)) continue;

    const rawText = stripHtmlTagsEdge(m[4] || '');
    const cleaned = cleanShahiidCardLabelEdge(rawText, href);
    const prev = byHref.get(href);
    const isBadgeOnly = /^(?:TV|OVA|ONA|Special|Movie|\d+(?:\.\d+)?|مكتمل|يعرض)/i.test(rawText) && rawText.length <= 28;
    if (!prev) {
      byHref.set(href, { href, title: cleaned, kind });
    } else if (!isBadgeOnly && rawText.length > prev.title.length) {
      byHref.set(href, { href, title: cleaned, kind });
    }
  }
  return Array.from(byHref.values());
}

function parseShahiidEpisodesFromHtmlEdge(html: string, seasonNum = 1): EdgeSourceEpisode[] {
  const episodes: EdgeSourceEpisode[] = [];
  const seenNums = new Set<string>();
  const epRe = /<a\b[^>]*href=["'](https?:\/\/[^"']*shahiid-anime\.net\/episodes\/[^"'?#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = epRe.exec(html)) !== null) {
    const href = (m[1] || '').trim();
    if (!parseSafeEdgePublicUrl(href)) continue;
    const text = stripHtmlTagsEdge(m[2] || '');
    if (!text || /^مشاهدة الحلقة$/i.test(text)) {
      // Wait for title anchor OR fall back to href number if needed
    }
    const epNum = parseEpisodeNumFromHrefOrText(href, text);
    if (!epNum || seenNums.has(epNum)) continue;
    seenNums.add(epNum);
    episodes.push({
      id: `shahiid_ep__${encodeBase64UrlUtf8Edge(href)}`,
      num: epNum,
      title: `الحلقة ${epNum}`,
      link: href,
      seasonNumber: seasonNum,
    });
  }
  return episodes;
}

export async function fetchShahiidRecentEpisodesEdge(
  page = 1,
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
): Promise<EdgeRecentEpisodeItem[]> {
  if (!isSourceEnabled('shahiid') || isSourceCircuitOpen('shahiid')) return [];
  const safePage = Math.max(1, Math.floor(Number(page) || 1));
  const baseOrigin = getShahiidOrigin();
  const candidateUrls =
    safePage > 1
      ? [`${baseOrigin}/episodes/page/${safePage}/`]
      : [`${baseOrigin}/episodes/`, `${baseOrigin}/`];

  const parseHtml = (html: string): EdgeRecentEpisodeItem[] => {
    const out: EdgeRecentEpisodeItem[] = [];
    const byHref = new Map<
      string,
      { epHref: string; slug: string; rawLabels: string[]; imageUrl: string }
    >();

    const anchorRe =
      /<a\b[^>]*href=["'](https?:\/\/[^"']*shahiid-anime\.net\/episodes\/([^"'?#]+))["'][^>]*>([\s\S]*?)<\/a>/gi;
    let m: RegExpExecArray | null;
    while ((m = anchorRe.exec(html)) !== null) {
      const epHref = (m[1] || '').trim();
      const tail = (m[2] || '').trim();
      if (!epHref || !tail || /^page\//i.test(tail) || !parseSafeEdgePublicUrl(epHref)) continue;

      const inner = m[3] || '';
      const rawText = stripHtmlTagsEdge(inner);
      let imageUrl =
        inner.match(/<img[^>]+(?:data-src|data-lazy-src|data-bg|src)=["'](https?:[^"']+)["']/i)?.[1]?.trim() ||
        '';
      if (!imageUrl) {
        const bgMatch = inner.match(/background-image\s*:\s*url\(["']?(https?:[^"')]+)["']?\)/i);
        if (bgMatch?.[1]) imageUrl = bgMatch[1].trim();
      }
      if (!imageUrl) {
        const startIdx = Math.max(0, m.index - 850);
        const endIdx = Math.min(html.length, m.index + m[0].length + 650);
        const rawWindow = html.slice(startIdx, endIdx);
        const prevArticleIdx = rawWindow.lastIndexOf('<article', m.index - startIdx);
        const prevDivCardIdx = rawWindow.lastIndexOf('class="episodes-card', m.index - startIdx);
        const boundStart = Math.max(0, prevArticleIdx, prevDivCardIdx);
        const bounded = rawWindow.slice(boundStart);
        imageUrl =
          bounded.match(/<img[^>]+(?:data-src|data-lazy-src|data-bg|src)=["'](https?:[^"']+)["']/i)?.[1]?.trim() ||
          bounded.match(/background-image\s*:\s*url\(["']?(https?:[^"')]+)["']?\)/i)?.[1]?.trim() ||
          '';
      }
      if (imageUrl && !parseSafeEdgePublicUrl(imageUrl)) {
        imageUrl = '';
      }

      const rawAltText = decodeHtmlEntitiesEdge(
        inner.match(/<img[^>]+alt=["']([^"']+)["']/i)?.[1] || '',
      ).trim();
      const altText = rawAltText
        .replace(/^الملصق الرسمي\s*(?:لأنمي|لانمي|لفيلم|لـ)?\s*/i, '')
        .trim();

      const slug = extractSlugFromHrefEdge(epHref);
      const existing = byHref.get(epHref);
      if (!existing) {
        const labels: string[] = [];
        if (rawText) labels.push(rawText);
        if (altText) labels.push(altText);
        byHref.set(epHref, { epHref, slug, rawLabels: labels, imageUrl });
      } else {
        if (rawText && !existing.rawLabels.includes(rawText)) existing.rawLabels.push(rawText);
        if (altText && !existing.rawLabels.includes(altText)) existing.rawLabels.push(altText);
        if (!existing.imageUrl && imageUrl) existing.imageUrl = imageUrl;
      }
    }

    const isBadgeOrNonTitleLabel = (val: string): boolean => {
      const t = val.trim();
      if (!t || t.length < 2) return true;
      if (/^(?:مشاهدة الحلقة|مشاهدة|الحلقة\s*\d+|حلقة\s*\d+|anime|أنمي|انمي)$/i.test(t)) return true;
      if (/^(?:مكتمل[ة]?|يعرض\s*حالياً|يعرض\s*حاليا|يعرض\s*الآن|يعرض|مستمر[ة]?|منتهي[ة]?|قادم|جديد|حصري|مثبت)$/i.test(t)) return true;
      if (/^(?:TV|OVA|ONA|OLA|Movie|Special)(?:[\s·\-:]*\d+(?:\.\d+)?)?(?:\s*(?:مكتمل[ة]?|يعرض\s*حالياً|يعرض\s*حاليا|مستمر[ة]?))?$/i.test(t)) return true;
      if (/^\d+(?:\.\d+)?$/.test(t)) return true;
      return false;
    };

    const stripArabicStatusNoise = (val: string): string =>
      val
        .replace(/(?:^|\s)(?:مكتمل[ة]?|يعرض\s*حالياً|يعرض\s*حاليا|يعرض\s*الآن|مستمر[ة]?|منتهي[ة]?|قادم|حصري)(?=\s|$)/gi, ' ')
        .replace(/\b(?:TV|OVA|ONA|OLA|Movie|Special)\b\s*(?:\d+(?:\.\d+)?)?/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    const seenKeys = new Set<string>();
    for (const item of byHref.values()) {
      const slugFallback = item.slug
        .replace(/-(?:ep|episode)-\d+.*$/i, '')
        .replace(/[-_]+/g, ' ')
        .trim();
      const validSlugFallback = !/^(?:الحلقة|حلقة|مشاهدة|انمي|أنمي|anime|\d+)/i.test(slugFallback)
        ? slugFallback
        : '';
      const candidateLabel =
        item.rawLabels
          .map((l) => stripArabicStatusNoise(l))
          .find((l) => !isBadgeOrNonTitleLabel(l) && l.length >= 3 && !/^[\d\s.\-:]+$/.test(l)) ||
        validSlugFallback;

      if (!candidateLabel || /إعلان|تريلر|\btrailer\b/i.test(candidateLabel)) continue;

      const combinedLabel = item.rawLabels.join(' ');
      const epNum = parseEpisodeNumFromHrefOrText(item.epHref, combinedLabel) || '1';
      let cleanedTitle = candidateLabel
        .replace(/^انمي\s+/i, '')
        .replace(/^أنمي\s+/i, '')
        .replace(/^الملصق الرسمي\s*(?:لأنمي|لانمي|لفيلم|لـ)?\s*/i, '')
        .replace(/\s*(?:الحلقة|حلقة)\s*\d+.*$/i, '')
        .replace(/\s*مترجم[ةه]?\s*(?:اون\s*لاين)?.*$/i, '')
        .replace(/\s+(?:الموسم|الجزء)\s*(?:الأول|الاول|الثاني|الثالث|الرابع|الخامس|السادس|\d+)\s*$/i, (m, _offset, full) => {
          const alreadyHasSeason = /\b(?:season\s*\d+|\d+(?:st|nd|rd|th)\s*season|part\s*\d+|ii+|iv|vi+)\b/i.test(String(full || '').replace(m, ''));
          if (alreadyHasSeason) return '';
          if (/الثاني|2/.test(m)) return ' Season 2';
          if (/الثالث|3/.test(m)) return ' Season 3';
          if (/الرابع|4/.test(m)) return ' Season 4';
          if (/الخامس|5/.test(m)) return ' Season 5';
          if (/السادس|6/.test(m)) return ' Season 6';
          return '';
        })
        .replace(/\s+/g, ' ')
        .trim();

      cleanedTitle = stripArabicStatusNoise(cleanedTitle);
      if (!cleanedTitle || isBadgeOrNonTitleLabel(cleanedTitle)) {
        cleanedTitle = validSlugFallback;
      }
      if (!cleanedTitle || isBadgeOrNonTitleLabel(cleanedTitle)) continue;

      const dedupKey = `${cleanedTitle.toLowerCase()}:${epNum}`;
      if (seenKeys.has(dedupKey)) continue;
      seenKeys.add(dedupKey);

      out.push({
        id: `shahiid_ep__${encodeBase64UrlUtf8Edge(item.epHref)}`,
        title: cleanedTitle,
        episode: epNum,
        imageUrl: item.imageUrl,
        link: item.epHref,
        source: 'shahiid',
      });
    }
    return out;
  };

  for (const url of candidateUrls) {
    try {
      const res = await fetcher(url, { timeoutMs: 5500 });
      if (!res.ok || !res.text) continue;
      const parsed = parseHtml(res.text);
      if (parsed.length > 0) return parsed;
    } catch {}
  }
  return [];
}

function parseShahiidPaginationInfoEdge(html: string): { maxListedPage: number; hasNext: boolean } {
  const pagZone = html.match(/<div\b[^>]*id=["']pagination["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] || '';
  if (!pagZone) return { maxListedPage: 1, hasNext: false };
  let maxListedPage = 1;
  const eppRe = /[?&]epp=(\d+)/gi;
  let pm: RegExpExecArray | null;
  while ((pm = eppRe.exec(pagZone)) !== null) {
    const p = parseInt(pm[1], 10);
    if (Number.isFinite(p) && p > maxListedPage) maxListedPage = p;
  }
  const hasNext = /class=["'][^"']*next-page[^"']*["']/i.test(pagZone) || maxListedPage > 1;
  return { maxListedPage, hasNext };
}

async function resolveShahiidMaxSeasonPageEdge(
  baseSeasonUrl: string,
  initialMaxListed: number,
  hasNext: boolean,
  fetcher: EdgeSourceFetcher,
): Promise<{ maxPage: number; prefetchedPages: Map<number, string> }> {
  const prefetchedPages = new Map<number, string>();
  if (!hasNext) {
    return { maxPage: Math.max(1, initialMaxListed), prefetchedPages };
  }
  // Shahiid sliding pagination window stops showing page numbers past ~4 on page 1 even for 57-page shows
  if (initialMaxListed < 4) {
    return { maxPage: initialMaxListed, prefetchedPages };
  }

  const cleanBase = baseSeasonUrl.split('?')[0];
  let low = initialMaxListed;
  let high = initialMaxListed;

  const probePage = async (p: number): Promise<boolean> => {
    try {
      const r = await fetcher(`${cleanBase}?epp=${p}`, {
        headers: { Referer: cleanBase },
        timeoutMs: 3200,
      });
      if (!r.ok || !r.text) return false;
      const eps = parseShahiidEpisodesFromHtmlEdge(r.text);
      if (eps.length > 0) {
        prefetchedPages.set(p, r.text);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  let step = 8;
  while (step <= 64) {
    const ok = await probePage(step);
    if (ok) {
      low = step;
      step *= 2;
    } else {
      high = step;
      break;
    }
  }
  if (step > 64) {
    return { maxPage: 64, prefetchedPages };
  }
  if (high <= low) high = low * 2;

  let left = low + 1;
  let right = high - 1;
  let best = low;
  let iter = 0;
  while (left <= right && iter < 6) {
    iter++;
    const mid = Math.floor((left + right) / 2);
    const ok = await probePage(mid);
    if (ok) {
      best = mid;
      left = mid + 1;
    } else {
      right = mid - 1;
    }
  }
  return { maxPage: Math.min(best, 65), prefetchedPages };
}

async function searchShahiidSeasonUrlEdge(
  candidateTitles: string[],
  preferredSeasonNum = 1,
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
): Promise<{ href: string; title: string; slug: string } | null> {
  const queries: string[] = [];
  for (const t of candidateTitles) {
    const cleaned = cleanSearchQueryEdge(t);
    if (cleaned && cleaned.length >= 2 && !queries.includes(cleaned)) {
      queries.push(cleaned);
    }
  }
  if (!queries.length) return null;

  const cachedHit = getCachedSeriesMatch('shahiid', queries, preferredSeasonNum, false);
  if (cachedHit) return cachedHit;

  const scoredCandidates = new Map<string, { href: string; title: string; kind: 'series' | 'seasons'; score: number }>();
  for (const q of queries.slice(0, 3)) {
    try {
      const searchUrl = `${getShahiidOrigin()}/?s=${encodeURIComponent(q)}`;
      const res = await fetcher(searchUrl, { timeoutMs: 4800 });
      if (!res.ok || !res.text) continue;

      const cards = parseShahiidCatalogCardsEdge(res.text, ['series', 'seasons']);
      for (const card of cards) {
        if (/مدبلج|\bdub(?:bed)?\b/i.test(card.title)) continue;
        let score = scoreTitleCandidate(q, card.title, preferredSeasonNum, false);
        if (score > 0 && card.kind === 'series') {
          score += preferredSeasonNum === 1 ? 22 : 12;
        }
        if (score > 0) {
          const prev = scoredCandidates.get(card.href);
          if (!prev || score > prev.score) {
            scoredCandidates.set(card.href, {
              href: card.href,
              title: card.title,
              kind: card.kind as 'series' | 'seasons',
              score,
            });
          }
        }
      }
      if (Array.from(scoredCandidates.values()).some((c) => c.score >= 120)) break;
    } catch {}
  }

  const orderedCandidates = Array.from(scoredCandidates.values()).sort((a, b) => b.score - a.score);
  if (orderedCandidates.length === 0) return null;

  let resolvedSeasonHref = '';
  let resolvedTitle = '';

  for (const cand of orderedCandidates.slice(0, 4)) {
    if (cand.kind === 'series' || cand.href.includes('/series/')) {
      try {
        const serRes = await fetcher(cand.href, { timeoutMs: 4500 });
        if (serRes.ok && serRes.text) {
          if (/shahiid-anime\.net\/episodes\//i.test(serRes.text) && parseShahiidEpisodesFromHtmlEdge(serRes.text).length > 0) {
            resolvedSeasonHref = serRes.url || cand.href;
            resolvedTitle = cand.title;
            break;
          }
          const seasonCards = parseShahiidCatalogCardsEdge(serRes.text, ['seasons']);
          let bestSeason: { href: string; title: string; score: number } | null = null;
          for (const sc of seasonCards) {
            if (/مدبلج|\bdub(?:bed)?\b/i.test(sc.title)) continue;
            const scScore = scoreTitleCandidate(queries[0], sc.title, preferredSeasonNum, false);
            if (!bestSeason || scScore > bestSeason.score) {
              bestSeason = { href: sc.href, title: sc.title, score: scScore };
            }
          }
          if (bestSeason?.href) {
            resolvedSeasonHref = bestSeason.href;
            resolvedTitle = bestSeason.title || cand.title;
            break;
          }
        }
      } catch {}
    } else {
      try {
        const cleanCand = cand.href.split('?')[0];
        const seasonCheck = await fetcher(cleanCand, { timeoutMs: 3800 });
        if (seasonCheck.ok && seasonCheck.text && parseShahiidEpisodesFromHtmlEdge(seasonCheck.text).length > 0) {
          resolvedSeasonHref = cleanCand;
          resolvedTitle = cand.title;
          break;
        }
      } catch {}
    }
  }

  if (!resolvedSeasonHref) {
    resolvedSeasonHref = orderedCandidates[0].href;
    resolvedTitle = orderedCandidates[0].title;
  }

  const result = {
    href: resolvedSeasonHref,
    title: resolvedTitle,
    slug: extractSlugFromHrefEdge(resolvedSeasonHref),
  };
  setCachedSeriesMatch('shahiid', queries, preferredSeasonNum, false, result);
  return result;
}

export async function fetchShahiidAnimeDetailsEdge(
  candidateTitles: string[],
  preferredSeasonNum = 1,
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
): Promise<EdgeSourceAnimeDetails | null> {
  const matched = await searchShahiidSeasonUrlEdge(candidateTitles, preferredSeasonNum, fetcher);
  if (!matched) return null;

  try {
    const cleanBase = matched.href.split('?')[0];
    const page1Res = await fetcher(cleanBase, { timeoutMs: 5500 });
    if (!page1Res.ok || !page1Res.text) return null;
    const html1 = page1Res.text;

    const title =
      stripHtmlTagsEdge(html1.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '') ||
      matched.title;
    const posterUrl =
      html1.match(/<meta[^>]+property=["']og:image["'][^>]+content=["'](https?:[^"']+)["']/i)?.[1] || '';
    const description = stripHtmlTagsEdge(
      html1.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)?.[1] || '',
    );

    const allEpisodes = new Map<string, EdgeSourceEpisode>();
    for (const ep of parseShahiidEpisodesFromHtmlEdge(html1, preferredSeasonNum)) {
      allEpisodes.set(ep.num, ep);
    }

    const { maxListedPage, hasNext } = parseShahiidPaginationInfoEdge(html1);
    const { maxPage, prefetchedPages } = await resolveShahiidMaxSeasonPageEdge(
      cleanBase,
      maxListedPage,
      hasNext,
      fetcher,
    );

    for (const [, pHtml] of prefetchedPages.entries()) {
      for (const ep of parseShahiidEpisodesFromHtmlEdge(pHtml, preferredSeasonNum)) {
        if (!allEpisodes.has(ep.num)) allEpisodes.set(ep.num, ep);
      }
    }

    if (maxPage > 1) {
      const remaining: number[] = [];
      for (let p = 2; p <= maxPage; p++) {
        if (!prefetchedPages.has(p)) remaining.push(p);
      }
      const batchStartedAt = Date.now();
      for (let i = 0; i < remaining.length; i += 15) {
        if (Date.now() - batchStartedAt > 7800) break;
        const batch = remaining.slice(i, i + 15);
        const batchResults = await Promise.allSettled(
          batch.map(async (pNum) => {
            const pRes = await fetcher(`${cleanBase}?epp=${pNum}`, {
              headers: { Referer: cleanBase },
              timeoutMs: 3600,
            });
            if (!pRes.ok || !pRes.text) return [];
            return parseShahiidEpisodesFromHtmlEdge(pRes.text, preferredSeasonNum);
          }),
        );
        for (const r of batchResults) {
          if (r.status === 'fulfilled') {
            for (const ep of r.value) {
              if (!allEpisodes.has(ep.num)) allEpisodes.set(ep.num, ep);
            }
          }
        }
      }
    }

    const episodes = Array.from(allEpisodes.values()).sort(
      (a, b) => (parseInt(a.num, 10) || 0) - (parseInt(b.num, 10) || 0),
    );
    if (episodes.length === 0) return null;

    return {
      source: 'shahiid',
      id: matched.slug || extractSlugFromHrefEdge(matched.href),
      slug: matched.slug || extractSlugFromHrefEdge(matched.href),
      title,
      posterUrl: parseSafeEdgePublicUrl(posterUrl) ? posterUrl : '',
      description,
      status: /مكتمل/i.test(html1) ? 'مكتمل' : 'مستمر',
      episodes,
    };
  } catch {
    return null;
  }
}

export async function extractShahiidAnimeEpisodeServersEdge(
  epIdOrUrl: string,
  candidateTitles: string[] = [],
  epNum: string | number = '1',
  preferredSeasonNum = 1,
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
  alternateEpNums: string[] = [],
): Promise<EdgeSourceServer[]> {
  let epPageUrl = '';
  if (epIdOrUrl.startsWith('shahiid_ep__')) {
    const decoded = decodeBase64Utf8Edge(epIdOrUrl.replace(/^shahiid_ep__/, ''));
    if (parseSafeEdgePublicUrl(decoded)) epPageUrl = decoded;
  } else if (/^https?:\/\/[^/]*shahiid-anime\.net\/episodes\//i.test(epIdOrUrl) && parseSafeEdgePublicUrl(epIdOrUrl)) {
    epPageUrl = epIdOrUrl;
  }

  const cleanEp = String(parseInt(String(epNum), 10) || epNum || '1').trim();
  let lookupEpNums: string[] = [cleanEp];
  let matchedSeasonReferer = getShahiidOrigin();

  if (!epPageUrl && candidateTitles.length > 0) {
    const matched = await searchShahiidSeasonUrlEdge(candidateTitles, preferredSeasonNum, fetcher);
    if (matched?.href) {
      matchedSeasonReferer = matched.href;
      const safeAlts = filterSafeAlternateEpisodeNums(
        cleanEp,
        alternateEpNums,
        `${matched.title || ''} ${matched.slug || ''}`,
        preferredSeasonNum,
      );
      lookupEpNums = [cleanEp, ...safeAlts];
      const cleanBase = matched.href.split('?')[0];
      try {
        const res1 = await fetcher(cleanBase, { timeoutMs: 4800 });
        if (res1.ok && res1.text) {
          const eps1 = parseShahiidEpisodesFromHtmlEdge(res1.text, preferredSeasonNum);
          const directHit =
            eps1.find((e) => e.num === cleanEp) ||
            eps1.find((e) => lookupEpNums.includes(e.num));
          if (directHit) {
            epPageUrl = directHit.link;
          } else if (eps1.length > 0) {
            const nums1 = eps1.map((e) => parseInt(e.num, 10) || 0).filter((n) => n > 0);
            const minEp1 = Math.min(...nums1);
            const maxEp1 = Math.max(...nums1);
            const targetEpForPaging = lookupEpNums[lookupEpNums.length - 1] || cleanEp;
            const targetNum = parseInt(targetEpForPaging, 10) || 1;
            const perPage = Math.max(15, eps1.length);
            const { maxListedPage, hasNext } = parseShahiidPaginationInfoEdge(res1.text);

            if (hasNext || maxListedPage > 1 || targetNum > maxEp1 || targetNum < minEp1) {
              const estPage =
                targetNum > maxEp1
                  ? Math.max(2, Math.ceil(targetNum / perPage))
                  : targetNum < minEp1
                    ? Math.max(2, Math.floor((maxEp1 - targetNum) / perPage) + 1)
                    : 2;
              const pageCandidates = Array.from(
                new Set([estPage, estPage - 1, estPage + 1, estPage - 2, estPage + 2].filter((p) => p >= 2 && p <= 70)),
              );
              const probeRes = await Promise.allSettled(
                pageCandidates.slice(0, 5).map(async (pNum) => {
                  const pRes = await fetcher(`${cleanBase}?epp=${pNum}`, {
                    headers: { Referer: cleanBase },
                    timeoutMs: 3600,
                  });
                  if (!pRes.ok || !pRes.text) return null;
                  const pEps = parseShahiidEpisodesFromHtmlEdge(pRes.text, preferredSeasonNum);
                  return (
                    pEps.find((e) => e.num === cleanEp) ||
                    pEps.find((e) => lookupEpNums.includes(e.num)) ||
                    null
                  );
                }),
              );
              for (const pr of probeRes) {
                if (pr.status === 'fulfilled' && pr.value) {
                  epPageUrl = pr.value.link;
                  break;
                }
              }
            }
          }
        }
      } catch {}
    }

    // Targeted episode search fallback if season pagination didn't hit
    if (!epPageUrl) {
      const cleanQ = cleanSearchQueryEdge(candidateTitles[0] || '');
      if (cleanQ) {
        try {
          const epSearchRes = await fetcher(
            `${getShahiidOrigin()}/?s=${encodeURIComponent(`${cleanQ} ${cleanEp}`)}`,
            { timeoutMs: 4200 },
          );
          if (epSearchRes.ok && epSearchRes.text) {
            const epCards = parseShahiidCatalogCardsEdge(epSearchRes.text, ['episodes']);
            let bestEp: { href: string; score: number } | null = null;
            for (const c of epCards) {
              const parsedN = parseEpisodeNumFromHrefOrText(c.href, c.title);
              if (parsedN !== cleanEp) continue;
              const s = scoreTitleCandidate(cleanQ, c.title.replace(/(?:الحلقة|حلقة)\s*\d+/gi, ''), preferredSeasonNum, false);
              if (s > 0 && (!bestEp || s > bestEp.score)) {
                bestEp = { href: c.href, score: s };
              }
            }
            if (bestEp) epPageUrl = bestEp.href;
          }
        } catch {}
      }
    }
  }

  if (!epPageUrl || !parseSafeEdgePublicUrl(epPageUrl)) return [];

  try {
    const epRes = await fetcher(epPageUrl, {
      headers: { Referer: matchedSeasonReferer },
      timeoutMs: 4800,
    });
    if (!epRes.ok || !epRes.text) return [];
    const epHtml = epRes.text;

    const btnEntries: { post: string; serverId: string; isFilm: string; serv: string; label: string }[] = [];
    const btnRe = /<(?:a|li|button)\b([^>]*\bdata-serv=["']([^"']+)["'][^>]*)>([\s\S]*?)<\/(?:a|li|button)>/gi;
    let bm: RegExpExecArray | null;
    while ((bm = btnRe.exec(epHtml)) !== null) {
      const attrs = bm[1] || '';
      const serv = (bm[2] || '').trim();
      const post = attrs.match(/\bdata-post=["']([^"']+)["']/i)?.[1]?.trim() || '';
      const serverId = attrs.match(/\bdata-server-id=["']([^"']+)["']/i)?.[1]?.trim() || '';
      const isFilm = attrs.match(/\bdata-is_film=["']([^"']*)["']/i)?.[1]?.trim() || '0';
      const label = stripHtmlTagsEdge(bm[3] || '');
      if (!serv || !post || !serverId) continue;
      if (/\btunepk\b|\bhqq\b|netu|waaw/i.test(label)) continue;
      if (btnEntries.some((b) => b.serv === serv && b.serverId === serverId)) continue;
      btnEntries.push({ post, serverId, isFilm, serv, label });
    }

    if (btnEntries.length === 0) return [];

    const resolved = await Promise.allSettled(
      btnEntries.slice(0, 12).map(async (btn) => {
        const qs = new URLSearchParams({
          action: 'codecanal_ajax_request',
          post: btn.post,
          server_id: btn.serverId,
          is_film: btn.isFilm,
          serv: btn.serv,
        });
        const ajRes = await fetcher(`${getShahiidOrigin()}/wp-admin/admin-ajax.php?${qs.toString()}`, {
          method: 'GET',
          headers: {
            Referer: epPageUrl,
            'X-Requested-With': 'XMLHttpRequest',
          },
          timeoutMs: 3800,
        });
        if (!ajRes.ok || !ajRes.text) return null;
        let iframeSrc =
          ajRes.text.match(/<iframe\b[^>]*\bsrc=["']([^"']+)["']/i)?.[1] ||
          ajRes.text.match(/src=["']((?:https?:)?\/\/[^"']+)["']/i)?.[1] ||
          '';
        iframeSrc = decodeHtmlEntitiesEdge(iframeSrc.replace(/\\\//g, '/').trim());
        if (iframeSrc.startsWith('//')) iframeSrc = `https:${iframeSrc}`;
        if (!iframeSrc || !parseSafeEdgePublicUrl(iframeSrc)) return null;
        if (isAdShortenerUrl(iframeSrc) || isDeadLegacyHostUrl(iframeSrc)) return null;

        const cleanedHint = btn.label
          .replace(/\b(?:FHD|HD|SD|1080p|720p|480p|360p)\b/gi, '')
          .replace(/متعدد/g, '')
          .replace(/\s+/g, ' ')
          .trim();
        const serverName = normalizeArabicHostName(cleanedHint, iframeSrc);
        const quality: EdgeSourceServerQuality = isMultiQualityWatchHost(serverName, iframeSrc)
          ? 'multi'
          : mapHostQualityEdge(btn.label);

        return {
          serverName,
          url: iframeSrc,
          type: 'iframe',
          quality,
          category: 'watch',
          source: 'shahiid',
        } as EdgeSourceServer;
      }),
    );

    const out: EdgeSourceServer[] = [];
    for (const r of resolved) {
      if (r.status === 'fulfilled' && r.value) {
        out.push(r.value);
      }
    }
    return normalizeArabicServerList(out);
  } catch {
    return [];
  }
}

// ============================================================================
// SOURCE 3 (DUBBED): spacepowerfan.com
// ============================================================================

export async function fetchSpacePowerFanDubbedCatalogEdge(
  page = 1,
  search = '',
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
): Promise<{ items: EdgeDubbedCatalogItem[]; hasNext: boolean }> {
  const safePage = Math.max(1, page);
  try {
    const params = new URLSearchParams({
      per_page: '24',
      page: String(safePage),
      _embed: '1',
    });
    if (search && search.trim()) {
      params.set('search', search.trim());
    }
    if (!isSourceEnabled('spacepowerfan')) return { items: [], hasNext: false };
    const apiUrl = `${getSpacePowerFanOrigin()}/wp-json/wp/v2/anime?${params.toString()}`;
    const res = await fetcher(apiUrl, {
      headers: { Accept: 'application/json' },
      timeoutMs: 6500,
    });
    if (!res.ok || !res.text) return { items: [], hasNext: false };

    let list: any[] = [];
    try {
      const parsed = JSON.parse(res.text);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      return { items: [], hasNext: false };
    }

    const totalPages = parseInt(res.headers?.['x-wp-totalpages'] || '1', 10) || 1;
    const items: EdgeDubbedCatalogItem[] = [];
    for (const entry of list) {
      const slug = String(entry?.slug || '').trim();
      const rawTitle = stripHtmlTagsEdge(entry?.title?.rendered || '');
      if (!slug || !rawTitle) continue;
      const featured =
        entry?._embedded?.['wp:featuredmedia']?.[0]?.source_url ||
        entry?.jetpack_featured_media_url ||
        '';
      const excerpt = stripHtmlTagsEdge(entry?.excerpt?.rendered || entry?.content?.rendered || '').slice(0, 260);
      items.push({
        _id: `spf__${slug}`,
        slug,
        title: rawTitle,
        posterUrl: parseSafeEdgePublicUrl(featured) ? featured : '',
        type: 'مدبلج',
        isDubbed: true,
        source: 'spacepowerfan',
        description: excerpt,
      });
    }

    return { items, hasNext: safePage < totalPages };
  } catch {
    return { items: [], hasNext: false };
  }
}

export async function fetchSpacePowerFanDetailsBySlugEdge(
  idOrSlug: string,
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
): Promise<EdgeSourceAnimeDetails | null> {
  let cleanSlug = String(idOrSlug || '').replace(/^spf__/, '').replace(/^\/+|\/+$/g, '').trim();
  if (!cleanSlug) return null;
  try {
    for (let i = 0; i < 2 && /%[0-9A-Fa-f]{2}/.test(cleanSlug); i++) {
      cleanSlug = decodeURIComponent(cleanSlug);
    }
  } catch {}
  const rawSlug = cleanSlug;

  const animeUrl = `${getSpacePowerFanOrigin()}/anime/${encodeURIComponent(cleanSlug)}/`;
  if (!parseSafeEdgePublicUrl(animeUrl)) return null;

  try {
    const res = await fetcher(animeUrl, { timeoutMs: 6500 });
    if (!res.ok || !res.text) return null;
    const html = res.text;

    const rawTitle =
      stripHtmlTagsEdge(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '') ||
      decodeHtmlEntitiesEdge(html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1] || '') ||
      rawSlug.replace(/-/g, ' ');

    const posterUrl =
      html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["'](https?:[^"']+)["']/i)?.[1] ||
      html.match(/<img[^>]+class=["'][^"']*wp-post-image[^"']*["'][^>]+src=["'](https?:[^"']+)["']/i)?.[1] ||
      '';

    const description = stripHtmlTagsEdge(
      html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
        html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
        '',
    );

    const episodes: EdgeSourceEpisode[] = [];
    const seenLinks = new Set<string>();
    const watchRe = /<a\b[^>]*href=["'](https?:\/\/[^"']*spacepowerfan\.com\/watch\/([^"'/?#]+)[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let m: RegExpExecArray | null;
    while ((m = watchRe.exec(html)) !== null) {
      const fullHref = (m[1] || '').trim();
      const watchSlug = (m[2] || '').trim();
      if (!watchSlug || !parseSafeEdgePublicUrl(fullHref) || seenLinks.has(watchSlug)) continue;
      seenLinks.add(watchSlug);

      const anchorText = stripHtmlTagsEdge(m[3] || '');
      const epNum = parseEpisodeNumFromHrefOrText(fullHref, anchorText) || String(episodes.length + 1);
      episodes.push({
        id: `spf_ep__${encodeBase64UrlUtf8Edge(watchSlug)}`,
        num: epNum,
        title: `الحلقة ${epNum}`,
        link: fullHref,
        seasonNumber: 1,
      });
    }

    episodes.sort((a, b) => (parseInt(a.num, 10) || 0) - (parseInt(b.num, 10) || 0));

    return {
      source: 'spacepowerfan',
      id: `spf__${rawSlug}`,
      slug: rawSlug,
      title: rawTitle.replace(/\s*[-|–]\s*سبيس باور فان.*$/i, '').trim(),
      posterUrl: parseSafeEdgePublicUrl(posterUrl) ? posterUrl : '',
      description,
      status: 'مكتمل',
      isDubbed: true,
      genres: ['مدبلج للعربية'],
      episodes,
    };
  } catch {
    return null;
  }
}

export async function extractSpacePowerFanEpisodeServersEdge(
  epIdOrUrl: string,
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
): Promise<EdgeSourceServer[]> {
  let watchUrl = '';
  if (epIdOrUrl.startsWith('spf_ep__')) {
    const rawPart = epIdOrUrl.replace(/^spf_ep__/, '');
    let decoded = rawPart.includes('-') && !rawPart.includes('_') ? rawPart : decodeBase64Utf8Edge(rawPart) || rawPart;
    try {
      if (/%[0-9A-Fa-f]{2}/.test(decoded)) decoded = decodeURIComponent(decoded);
    } catch {}
    watchUrl = `${getSpacePowerFanOrigin()}/watch/${encodeURIComponent(decoded)}/`;
  } else if (/^https?:\/\/[^/]*spacepowerfan\.com\/watch\//i.test(epIdOrUrl)) {
    watchUrl = epIdOrUrl;
  }

  if (!watchUrl || !parseSafeEdgePublicUrl(watchUrl)) return [];

  try {
    const res = await fetcher(watchUrl, { timeoutMs: 6500 });
    if (!res.ok || !res.text) return [];
    const html = res.text;

    const jsonScriptMatch = html.match(
      /<script\b[^>]*data-player-sources[^>]*>([\s\S]*?)<\/script>/i,
    );
    const out: EdgeSourceServer[] = [];

    if (jsonScriptMatch?.[1]) {
      try {
        const parsed = JSON.parse(jsonScriptMatch[1].trim());
        const arr = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed?.sources)
            ? parsed.sources
            : [];
        const flatEntries: Array<{ url: string; label: string; qHint: string }> = [];
        for (const item of arr) {
          if (typeof item === 'string') {
            flatEntries.push({ url: item, label: '', qHint: '' });
            continue;
          }
          if (item && Array.isArray(item.links)) {
            const groupLabel = String(item?.name || item?.label || item?.server || '');
            for (const lnk of item.links) {
              if (!lnk || lnk.broken) continue;
              const lnkUrl = String(lnk?.url || lnk?.src || lnk?.file || lnk?.link || '').trim();
              if (lnkUrl) {
                flatEntries.push({
                  url: lnkUrl,
                  label: String(lnk?.name || groupLabel || ''),
                  qHint: String(lnk?.q || lnk?.quality || lnk?.label || groupLabel || ''),
                });
              }
            }
            continue;
          }
          const rawUrl = String(item?.url || item?.src || item?.file || item?.link || '').trim();
          const label = String(item?.label || item?.name || item?.server || '');
          if (rawUrl) flatEntries.push({ url: rawUrl, label, qHint: label });
        }

        for (const entry of flatEntries) {
          const rawUrl = entry.url;
          const label = entry.label;
          if (!rawUrl) continue;

          if (rawUrl.includes('video-embed-page') && rawUrl.includes('video_url=')) {
            const safeEmbed = parseSafeEdgePublicUrl(rawUrl);
            const innerVideoUrl = safeEmbed?.searchParams.get('video_url') || '';
            if (innerVideoUrl && parseSafeEdgePublicUrl(innerVideoUrl)) {
              const proxyUrl = `/api/anime/stream-proxy?url=${encodeURIComponent(innerVideoUrl)}&referer=${encodeURIComponent(`${getSpacePowerFanOrigin()}/`)}`;
              out.push({
                serverName: 'Direct MP4',
                url: proxyUrl,
                type: 'direct',
                quality: '720p',
                category: 'watch',
                source: 'spacepowerfan',
              });
              out.push({
                serverName: 'Direct MP4',
                url: innerVideoUrl,
                type: 'direct',
                quality: '720p',
                category: 'download',
                source: 'spacepowerfan',
              });
              continue;
            }
          }

          let cleanUrl = rawUrl;
          if (cleanUrl.startsWith('//')) cleanUrl = `https:${cleanUrl}`;
          if (!parseSafeEdgePublicUrl(cleanUrl) || isAdShortenerUrl(cleanUrl)) continue;
          const serverName = normalizeArabicHostName(label, cleanUrl);
          const quality: EdgeSourceServerQuality = isMultiQualityWatchHost(serverName, cleanUrl)
            ? 'multi'
            : mapHostQualityEdge(entry.qHint || label);
          const isDirect = /\.(?:mp4|m3u8)(?:$|\?)/i.test(cleanUrl);
          out.push({
            serverName,
            url: cleanUrl,
            type: isDirect ? (cleanUrl.includes('.m3u8') ? 'hls' : 'direct') : 'iframe',
            quality,
            category: 'watch',
            source: 'spacepowerfan',
          });
        }
      } catch {}
    }

    // Fallback scan for embedded iframe or direct <source src>
    if (out.length === 0) {
      const iframeRe = /<iframe\b[^>]*src=["'](https?:[^"']+)["']/gi;
      let im: RegExpExecArray | null;
      while ((im = iframeRe.exec(html)) !== null) {
        const u = (im[1] || '').trim();
        if (u.includes('video-embed-page') && u.includes('video_url=')) {
          const parsedU = parseSafeEdgePublicUrl(u);
          const inner = parsedU?.searchParams.get('video_url') || '';
          if (inner && parseSafeEdgePublicUrl(inner)) {
            out.push({
              serverName: 'Direct MP4',
              url: `/api/anime/stream-proxy?url=${encodeURIComponent(inner)}&referer=${encodeURIComponent(`${getSpacePowerFanOrigin()}/`)}`,
              type: 'direct',
              quality: '720p',
              category: 'watch',
              source: 'spacepowerfan',
            });
          }
        } else if (parseSafeEdgePublicUrl(u) && !u.includes('googletagmanager') && !u.includes('facebook')) {
          out.push({
            serverName: normalizeArabicHostName('', u),
            url: u,
            type: 'iframe',
            quality: '720p',
            category: 'watch',
            source: 'spacepowerfan',
          });
        }
      }
    }

    return normalizeArabicServerList(out);
  } catch {
    return [];
  }
}

// ============================================================================
// SOURCE 4 (DUBBED): tv11.egydead.live
// ============================================================================

export async function fetchEgyDeadDubbedCatalogEdge(
  page = 1,
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
): Promise<{ items: EdgeDubbedCatalogItem[]; hasNext: boolean }> {
  const safePage = Math.max(1, page);
  if (!isSourceEnabled('egydead')) return { items: [], hasNext: false };
  const egyOrigin = getEgyDeadOrigin();
  // CRITICAL: EgyDead pagination strictly uses ?page=N/ (never /page/N/)
  const url =
    safePage > 1
      ? `${egyOrigin}/series-category/anime-series-dubbed/?page=${safePage}/`
      : `${egyOrigin}/series-category/anime-series-dubbed/`;

  try {
    const res = await fetcher(url, { timeoutMs: 6500 });
    if (!res.ok || !res.text) return { items: [], hasNext: false };
    const html = res.text;

    // Scope inside main listing container to avoid header promo sliders
    const mainStart = html.search(/<div\b[^>]*class=["'][^"']*(?:catHolder|posts-list|movies-list|BottomContent)[^"']*["']/i);
    const zone = mainStart !== -1 ? html.slice(mainStart) : html;

    const items: EdgeDubbedCatalogItem[] = [];
    const seen = new Set<string>();
    const cardRe = /<li\b[^>]*class=["'][^"']*movieItem[^"']*["'][^>]*>([\s\S]*?)<\/li>/gi;
    let m: RegExpExecArray | null;
    while ((m = cardRe.exec(zone)) !== null) {
      const chunk = m[1] || '';
      const linkMatch = chunk.match(
        /<a\b[^>]*href=["'](https?:\/\/[^"']*egydead\.live\/(season|assembly|film|serie)\/([^"'/?#]+)[^"']*)["']/i,
      );
      if (!linkMatch) continue;
      const fullHref = linkMatch[1].trim();
      const kind = linkMatch[2].toLowerCase();
      let slug = linkMatch[3].trim();
      try {
        slug = decodeURIComponent(slug);
      } catch {}
      if (!slug || !parseSafeEdgePublicUrl(fullHref)) continue;

      const prefix = kind === 'season' ? 'egy__s__' : kind === 'assembly' ? 'egy__a__' : 'egy__m__';
      const id = `${prefix}${encodeBase64UrlUtf8Edge(slug)}`;
      if (seen.has(id)) continue;
      seen.add(id);

      const title =
        stripHtmlTagsEdge(chunk.match(/<h1[^>]*class=["'][^"']*BottomTitle[^"']*["'][^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '') ||
        decodeHtmlEntitiesEdge(chunk.match(/title=["']([^"']+)["']/i)?.[1] || '') ||
        stripHtmlTagsEdge(chunk.match(/<span[^>]*class=["'][^"']*title[^"']*["'][^>]*>([\s\S]*?)<\/span>/i)?.[1] || '') ||
        slug.replace(/-/g, ' ');

      const imgMatch = chunk.match(/<img[^>]+(?:data-src|src)=["'](https?:[^"']+)["']/i);
      const posterUrl = imgMatch?.[1]?.trim() || '';

      items.push({
        _id: id,
        slug,
        title: title.replace(/^مشاهدة\s+انمي\s+/i, '').replace(/\s+مدبلج.*$/i, '').trim() || title,
        posterUrl: parseSafeEdgePublicUrl(posterUrl) ? posterUrl : '',
        type: kind === 'film' ? 'فيلم مدبلج' : 'مدبلج',
        isDubbed: true,
        source: 'egydead',
      });
    }

    const hasNext =
      html.includes(`?page=${safePage + 1}`) ||
      /<a\b[^>]*class=["'][^"']*next[^"']*["']/i.test(html) ||
      items.length >= 24;

    return { items, hasNext };
  } catch {
    return { items: [], hasNext: false };
  }
}

function decodeEgyDeadIdToPathEdge(idOrSlug: string): { path: string; fullId: string; isFilm: boolean } | null {
  const s = String(idOrSlug || '').trim();
  const decodePart = (part: string) => {
    const raw = decodeBase64Utf8Edge(part);
    if (raw && !/[^\x20-\x7E\u0600-\u06FF_-]/.test(raw) && !raw.includes('\uFFFD')) {
      return raw;
    }
    return part;
  };
  if (s.startsWith('egy__s__')) {
    const slug = decodePart(s.replace(/^egy__s__/, ''));
    return { path: `/season/${encodeURIComponent(slug)}/`, fullId: s, isFilm: false };
  }
  if (s.startsWith('egy__a__')) {
    const slug = decodePart(s.replace(/^egy__a__/, ''));
    return { path: `/assembly/${encodeURIComponent(slug)}/`, fullId: s, isFilm: false };
  }
  if (s.startsWith('egy__m__')) {
    const slug = decodePart(s.replace(/^egy__m__/, ''));
    return { path: `/film/${encodeURIComponent(slug)}/`, fullId: s, isFilm: true };
  }
  return null;
}

export async function fetchEgyDeadDetailsBySlugEdge(
  idOrSlug: string,
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
): Promise<EdgeSourceAnimeDetails | null> {
  const mapped = decodeEgyDeadIdToPathEdge(idOrSlug);
  if (!mapped) return null;

  const targetUrl = `${getEgyDeadOrigin()}${mapped.path}`;
  if (!parseSafeEdgePublicUrl(targetUrl)) return null;

  try {
    const res = await fetcher(targetUrl, { timeoutMs: 6500 });
    if (!res.ok || !res.text) return null;
    let html = res.text;
    let effectiveUrl = targetUrl;

    // If /assembly/ page contains /season/ links instead of direct /episode/ links, open first /season/
    if (mapped.path.startsWith('/assembly/') && !/class=["'][^"']*EpsList/i.test(html)) {
      const seasonLink = html.match(/href=["'](https?:\/\/[^"']*egydead\.live\/season\/[^"']+)["']/i)?.[1];
      if (seasonLink && parseSafeEdgePublicUrl(seasonLink)) {
        const sRes = await fetcher(seasonLink, { timeoutMs: 5500 }).catch(() => null);
        if (sRes?.ok && sRes.text) {
          html = sRes.text;
          effectiveUrl = seasonLink;
        }
      }
    }

    const isGenericEgyHeading = (t: string) =>
      !t || /^(?:حلقات(?:\s+الموسم)?|الموسم(?:\s*\d+)?|أحدث\s+الحلقات|المشاهدة|مشاهدة\s+و?تحميل)$/i.test(t.trim());
    const infoBoxH1 = stripHtmlTagsEdge(html.match(/<div\b[^>]*class=["'][^"']*infoBox[^"']*["'][^>]*>[\s\S]*?<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '');
    const pageH1 = stripHtmlTagsEdge(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '');
    const ogTitle = stripHtmlTagsEdge(html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1] || '')
      .replace(/\s*[-|–]\s*(?:ايجي ديد|egydead|مشاهدة|مترجم|اون لاين).*$/i, '')
      .trim();
    const docTitle = stripHtmlTagsEdge(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '')
      .replace(/\s*[-|–]\s*(?:ايجي ديد|egydead|مشاهدة|مترجم|اون لاين).*$/i, '')
      .trim();
    const title =
      (!isGenericEgyHeading(infoBoxH1) && infoBoxH1) ||
      (!isGenericEgyHeading(pageH1) && pageH1) ||
      (!isGenericEgyHeading(ogTitle) && ogTitle) ||
      (!isGenericEgyHeading(docTitle) && docTitle) ||
      'أنمي مدبلج';

    const posterUrl =
      html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["'](https?:[^"']+)["']/i)?.[1] ||
      html.match(/<div\b[^>]*class=["'][^"']*single-thumbnail[^"']*["'][^>]*>[\s\S]*?<img[^>]+src=["'](https?:[^"']+)["']/i)?.[1] ||
      '';

    const description = stripHtmlTagsEdge(
      html.match(/<div\b[^>]*class=["'][^"']*extra-content[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] ||
        html.match(/<p\b[^>]*class=["'][^"']*story[^"']*["'][^>]*>([\s\S]*?)<\/p>/i)?.[1] ||
        html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
        '',
    );

    // CRITICAL: Scope strictly inside .EpsList / .episodes-list / .singleLeft before sidebar/footer
    const epsStart = html.search(/<div\b[^>]*class=["'][^"']*(?:EpsList|episodes-list)[^"']*["']/i);
    let epZone = '';
    if (epsStart !== -1) {
      const afterStart = html.slice(epsStart);
      const endBound = afterStart.search(/<aside|<footer|<div\b[^>]*class=["'][^"']*(?:related|SideBar|LeftSide)[^"']*["']/i);
      epZone = endBound !== -1 ? afterStart.slice(0, endBound) : afterStart.slice(0, 60000);
    }

    const episodes: EdgeSourceEpisode[] = [];
    const seen = new Set<string>();
    if (epZone) {
      const epRe = /<a\b[^>]*href=["'](https?:\/\/[^"']*egydead\.live\/episode\/([^"'/?#]+)[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
      let m: RegExpExecArray | null;
      while ((m = epRe.exec(epZone)) !== null) {
        const fullHref = (m[1] || '').trim();
        let epSlug = (m[2] || '').trim();
        try {
          epSlug = decodeURIComponent(epSlug);
        } catch {}
        if (!epSlug || !parseSafeEdgePublicUrl(fullHref) || seen.has(epSlug)) continue;
        seen.add(epSlug);

        const epText = stripHtmlTagsEdge(m[3] || '');
        const epNum = parseEpisodeNumFromHrefOrText(fullHref, epText) || String(episodes.length + 1);
        episodes.push({
          id: `egy_ep__${encodeBase64UrlUtf8Edge(fullHref)}`,
          num: epNum,
          title: `الحلقة ${epNum}`,
          link: fullHref,
          seasonNumber: 1,
        });
      }
    }

    if (episodes.length === 0 && mapped.isFilm) {
      episodes.push({
        id: `egy_ep__${encodeBase64UrlUtf8Edge(effectiveUrl)}`,
        num: '1',
        title: 'مشاهدة الفيلم المدبلج',
        link: effectiveUrl,
        seasonNumber: 1,
      });
    }

    episodes.sort((a, b) => (parseInt(a.num, 10) || 0) - (parseInt(b.num, 10) || 0));

    return {
      source: 'egydead',
      id: mapped.fullId,
      slug: mapped.fullId,
      title: title.replace(/^مشاهدة\s+انمي\s+/i, '').replace(/\s+مدبلج.*$/i, '').trim() || title,
      posterUrl: parseSafeEdgePublicUrl(posterUrl) ? posterUrl : '',
      description,
      status: 'مكتمل',
      isDubbed: true,
      genres: ['مدبلج للعربية'],
      episodes,
    };
  } catch {
    return null;
  }
}

export async function extractEgyDeadEpisodeServersEdge(
  epIdOrUrl: string,
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
): Promise<EdgeSourceServer[]> {
  let epUrl = '';
  if (epIdOrUrl.startsWith('egy_ep__')) {
    const raw = epIdOrUrl.replace(/^egy_ep__/, '');
    const decoded = decodeBase64Utf8Edge(raw);
    if (decoded && parseSafeEdgePublicUrl(decoded)) {
      epUrl = decoded;
    } else if (raw) {
      epUrl = `${getEgyDeadOrigin()}/episode/${encodeURIComponent(raw)}/`;
    }
  } else if (/^https?:\/\/[^/]*egydead\.live\//i.test(epIdOrUrl)) {
    epUrl = epIdOrUrl;
  }

  if (!epUrl || !parseSafeEdgePublicUrl(epUrl)) return [];

  try {
    const res = await fetcher(epUrl, {
      method: 'POST',
      headers: {
        Referer: epUrl,
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      },
      body: 'View=1',
      timeoutMs: 6500,
    });
    if (!res.ok || !res.text) return [];
    const html = res.text;

    const out: EdgeSourceServer[] = [];
    const liRe = /<li\b([^>]*\bdata-link=["']([^"']+)["'][^>]*)>([\s\S]*?)<\/li>/gi;
    let m: RegExpExecArray | null;
    while ((m = liRe.exec(html)) !== null) {
      let link = decodeHtmlEntitiesEdge((m[2] || '').trim());
      if (link.startsWith('//')) link = `https:${link}`;
      if (!parseSafeEdgePublicUrl(link) || isAdShortenerUrl(link)) continue;
      const label = stripHtmlTagsEdge(m[3] || '');
      const serverName = normalizeArabicHostName(label, link);
      const quality: EdgeSourceServerQuality = isMultiQualityWatchHost(serverName, link)
        ? 'multi'
        : mapHostQualityEdge(label);
      out.push({
        serverName,
        url: link,
        type: 'iframe',
        quality,
        category: 'watch',
        source: 'egydead',
      });
    }

    if (out.length === 0) {
      const iframeMatch = html.match(/<iframe\b[^>]*src=["'](https?:[^"']+)["']/i);
      const u = iframeMatch?.[1]?.trim() || '';
      if (u && parseSafeEdgePublicUrl(u) && !u.includes('googletagmanager')) {
        const serverName = normalizeArabicHostName('', u);
        out.push({
          serverName,
          url: u,
          type: 'iframe',
          quality: isMultiQualityWatchHost(serverName, u) ? 'multi' : '720p',
          category: 'watch',
          source: 'egydead',
        });
      }
    }

    return normalizeArabicServerList(out);
  } catch {
    return [];
  }
}

export async function extractEgyDeadSubbedEpisodeServersEdge(
  candidateTitles: string[],
  epNum: string | number = '1',
  preferredSeasonNum = 1,
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
  alternateEpNums: string[] = [],
): Promise<EdgeSourceServer[]> {
  if (!Array.isArray(candidateTitles) || candidateTitles.length === 0) return [];
  const origin = getEgyDeadOrigin();
  const cleanEp = String(parseInt(String(epNum), 10) || epNum || '1').trim();
  const epInt = parseInt(cleanEp, 10) || 1;
  const epTargets = Array.from(
    new Set([cleanEp, ...(Array.isArray(alternateEpNums) ? alternateEpNums : [])].map((e) => String(e).trim()).filter(Boolean)),
  );
  const seasonInt = Math.max(1, Number(preferredSeasonNum) || 1);
  const norm = (s: string) =>
    String(s || '')
      .toLowerCase()
      .replace(/[^a-z0-9\u0600-\u06ff]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const queryNorms = candidateTitles
    .map((t) => norm(t.replace(/season\s*\d+|part\s*\d+|s\d+|الموسم\s+\S+/gi, ' ')))
    .filter((t) => t.length >= 2);
  const primaryNorm = queryNorms[0] || '';
  if (!primaryNorm) return [];

  const isDubbedText = (txt: string) => /مدبلج|dubbed/i.test(txt);
  const extractSeasonNumFromSlug = (decodedUrl: string): number => {
    const sMatch = decodedUrl.match(/(?:s0*(\d+)|season[- ]?(\d+))/i);
    if (sMatch) return parseInt(sMatch[1] || sMatch[2], 10) || 1;
    if (/الموسم[- ]?(?:الثاني|2)/i.test(decodedUrl)) return 2;
    if (/الموسم[- ]?(?:الثالث|3)/i.test(decodedUrl)) return 3;
    if (/الموسم[- ]?(?:الرابع|4)/i.test(decodedUrl)) return 4;
    if (/الموسم[- ]?(?:الخامس|5)/i.test(decodedUrl)) return 5;
    return 1;
  };
  const extractEpNumFromUrl = (decodedUrl: string): number | null => {
    const m =
      decodedUrl.match(/s\d+e0*(\d+)/i) ||
      decodedUrl.match(/الحلقة[- ]?0*(\d+)/i) ||
      decodedUrl.match(/episode[- ]?0*(\d+)/i) ||
      decodedUrl.match(/[-/]e0*(\d+)\/?$/i);
    if (!m?.[1]) return null;
    const n = parseInt(m[1], 10);
    return Number.isFinite(n) ? n : null;
  };

  const uniqueSearchQueries = Array.from(
    new Set(
      candidateTitles
        .map((t) => t.replace(/:\s.*$/, '').replace(/\s*\(?\s*season\s*\d+.*$/i, '').trim())
        .filter((t) => t.length >= 3),
    ),
  ).slice(0, 3);

  const episodeCandidates: { url: string; score: number }[] = [];
  const seasonCandidates: { url: string; score: number }[] = [];
  const seenUrls = new Set<string>();

  for (const q of uniqueSearchQueries) {
    const res = await fetcher(`${origin}/?s=${encodeURIComponent(q)}`, { timeoutMs: 5500 });
    if (!res.ok || !res.text) continue;
    const hrefRe = /href=["'](https?:\/\/[^"']*egydead\.live\/(?:episode|season|serie)\/[^"'#?]+)["']/gi;
    let m: RegExpExecArray | null;
    while ((m = hrefRe.exec(res.text)) !== null) {
      const url = m[1];
      if (seenUrls.has(url)) continue;
      seenUrls.add(url);
      let decoded = url;
      try {
        decoded = decodeURIComponent(url);
      } catch {}
      // Exclude dubbed, lego, live-action, and movie noise when looking for subbed anime episodes
      if (isDubbedText(decoded) || /lego-|live-action|فيلم|movie/i.test(decoded)) continue;
      const dNorm = norm(decoded.replace(/^https?:\/\/[^/]+\/(?:episode|season|serie)\//i, ''));
      const matchedQuery = queryNorms.some((qn) => qn.length >= 3 && dNorm.includes(qn));
      if (!matchedQuery) continue;
      const foundSeason = extractSeasonNumFromSlug(decoded);
      const seasonScore = foundSeason === seasonInt ? 50 : foundSeason === 1 && seasonInt > 1 ? -40 : -25;
      if (/\/episode\//i.test(url)) {
        const foundEp = extractEpNumFromUrl(decoded);
        if (foundEp !== null && (foundEp === epInt || epTargets.includes(String(foundEp)))) {
          episodeCandidates.push({
            url,
            score: 120 + seasonScore + (foundEp === epInt ? 20 : 0) + (dNorm.includes('انمي') || /s\d+e\d+/i.test(decoded) ? 10 : 0),
          });
        }
      } else if (/\/(?:season|serie)\//i.test(url)) {
        let sc = 60 + seasonScore;
        if (dNorm.includes('shippuden') && !queryNorms.some((qn) => qn.includes('shippuden'))) sc -= 80;
        if (dNorm.includes('boruto') && !queryNorms.some((qn) => qn.includes('boruto'))) sc -= 80;
        seasonCandidates.push({ url, score: sc });
      }
    }
    if (episodeCandidates.some((c) => c.score >= 160)) break;
  }

  episodeCandidates.sort((a, b) => b.score - a.score);
  if (episodeCandidates.length > 0 && episodeCandidates[0].score >= 120) {
    const servers = await extractEgyDeadEpisodeServersEdge(episodeCandidates[0].url, fetcher);
    if (servers.length > 0) return servers;
  }

  seasonCandidates.sort((a, b) => b.score - a.score);
  for (const sCand of seasonCandidates.slice(0, 2)) {
    const sRes = await fetcher(sCand.url, { timeoutMs: 5500 });
    if (!sRes.ok || !sRes.text) continue;
    const epRe = /href=["'](https?:\/\/[^"']*egydead\.live\/episode\/[^"'#?]+)["']/gi;
    let em: RegExpExecArray | null;
    while ((em = epRe.exec(sRes.text)) !== null) {
      const eUrl = em[1];
      let decoded = eUrl;
      try {
        decoded = decodeURIComponent(eUrl);
      } catch {}
      const foundEp = extractEpNumFromUrl(decoded);
      if (foundEp !== null && (foundEp === epInt || epTargets.includes(String(foundEp)))) {
        const servers = await extractEgyDeadEpisodeServersEdge(eUrl, fetcher);
        if (servers.length > 0) return servers;
      }
    }
  }
  return [];
}

// ============================================================================
// SOURCE 5 (DUBBED): modablajplus.com (Public Supabase REST API)
// ============================================================================

const UUID_RE_EDGE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getModablajHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    Accept: 'application/json',
    apikey: MODABLAJPLUS_PUBLIC_ANON_KEY,
    Authorization: `Bearer ${MODABLAJPLUS_PUBLIC_ANON_KEY}`,
    ...(extra || {}),
  };
}

function mapModablajStatus(raw?: string): string {
  const s = String(raw || '').toLowerCase();
  if (s === 'ongoing' || s === 'airing') return 'مستمر';
  if (s === 'upcoming') return 'قريباً';
  return 'مكتمل';
}

export async function fetchModablajPlusDubbedCatalogEdge(
  page = 1,
  search = '',
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
): Promise<{ items: EdgeDubbedCatalogItem[]; hasNext: boolean }> {
  if (!isSourceEnabled('modablajplus')) return { items: [], hasNext: false };
  const safePage = Math.max(1, page);
  const pageSize = 24;
  const offset = (safePage - 1) * pageSize;
  const apiOrigin = getModablajPlusApiOrigin();
  if (!apiOrigin.includes('supabase.co')) {
    // Guard against primary origin being modablajplus.com HTML mirror
    if (!MODABLAJPLUS_API_ORIGIN) return { items: [], hasNext: false };
  }
  const restBase = apiOrigin.includes('supabase.co') ? apiOrigin : MODABLAJPLUS_API_ORIGIN;

  try {
    const cleanQ = String(search || '')
      .replace(/[,()*%]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const qParts = [
      'select=id,title,title_original,cover_image_url,synopsis,release_year,status,genres,tags,external_rating',
      'published=eq.true',
      'approval_status=eq.approved',
      'order=updated_at.desc',
      `limit=${pageSize}`,
      `offset=${offset}`,
    ];
    if (cleanQ) {
      const enc = encodeURIComponent(cleanQ);
      qParts.push(`or=(title.ilike.*${enc}*,title_original.ilike.*${enc}*)`);
    }

    const res = await fetcher(`${restBase}/rest/v1/animes?${qParts.join('&')}`, {
      headers: getModablajHeaders({ Prefer: 'count=exact' }),
      timeoutMs: 6500,
    });
    if (!res.ok || !res.text) return { items: [], hasNext: false };

    let list: any[] = [];
    try {
      const parsed = JSON.parse(res.text);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      return { items: [], hasNext: false };
    }

    let total = 0;
    const rangeHdr = res.headers?.['content-range'] || '';
    const rangeMatch = rangeHdr.match(/\/(\d+)\s*$/);
    if (rangeMatch?.[1]) total = parseInt(rangeMatch[1], 10) || 0;

    const items: EdgeDubbedCatalogItem[] = [];
    for (const row of list) {
      const id = String(row?.id || '').trim();
      const title = String(row?.title || '').trim();
      if (!UUID_RE_EDGE.test(id) || !title) continue;
      const poster = String(row?.cover_image_url || '').trim();
      const ratingVal = Number(row?.external_rating);
      items.push({
        _id: `mp__${id}`,
        slug: id,
        title,
        posterUrl: parseSafeEdgePublicUrl(poster) ? poster : '',
        type: 'مدبلج',
        year: row?.release_year ? String(row.release_year) : undefined,
        rating: Number.isFinite(ratingVal) && ratingVal > 0 ? ratingVal : undefined,
        isDubbed: true,
        source: 'modablajplus',
        genres: Array.isArray(row?.genres) && row.genres.length > 0 ? row.genres.slice(0, 5) : ['مدبلج للعربية'],
        description: String(row?.synopsis || '').trim().slice(0, 260),
      });
    }

    const hasNext = total > 0 ? offset + items.length < total : items.length >= pageSize;
    return { items, hasNext };
  } catch {
    return { items: [], hasNext: false };
  }
}

export async function fetchModablajPlusDetailsByIdEdge(
  idOrUuid: string,
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
): Promise<EdgeSourceAnimeDetails | null> {
  const uuid = String(idOrUuid || '').replace(/^mp__/, '').trim();
  if (!UUID_RE_EDGE.test(uuid)) return null;
  const apiOrigin = getModablajPlusApiOrigin();
  const restBase = apiOrigin.includes('supabase.co') ? apiOrigin : MODABLAJPLUS_API_ORIGIN;

  try {
    const animeRes = await fetcher(
      `${restBase}/rest/v1/animes?id=eq.${encodeURIComponent(uuid)}&select=id,title,title_original,cover_image_url,synopsis,release_year,status,genres,seasons(id,season_number,title,episode_count)&limit=1`,
      { headers: getModablajHeaders(), timeoutMs: 6500 },
    );
    if (!animeRes.ok || !animeRes.text) return null;

    let rows: any[] = [];
    try {
      const parsed = JSON.parse(animeRes.text);
      if (Array.isArray(parsed)) rows = parsed;
    } catch {
      return null;
    }
    const anime = rows[0];
    if (!anime?.id) return null;

    const seasonsArr: any[] = Array.isArray(anime.seasons) ? anime.seasons : [];
    const seasonNumById = new Map<string, number>();
    const validSeasonIds: string[] = [];
    for (const s of seasonsArr) {
      const sid = String(s?.id || '').trim();
      if (UUID_RE_EDGE.test(sid)) {
        validSeasonIds.push(sid);
        seasonNumById.set(sid, Number(s?.season_number) || 1);
      }
    }

    const episodes: EdgeSourceEpisode[] = [];
    if (validSeasonIds.length > 0) {
      const epRes = await fetcher(
        `${restBase}/rest/v1/episodes?season_id=in.(${validSeasonIds.join(',')})&published=eq.true&approval_status=eq.approved&select=id,season_id,episode_number,title&order=episode_number.asc&limit=1000`,
        { headers: getModablajHeaders(), timeoutMs: 7000 },
      );
      if (epRes.ok && epRes.text) {
        try {
          const epRows = JSON.parse(epRes.text);
          if (Array.isArray(epRows)) {
            for (const ep of epRows) {
              const epId = String(ep?.id || '').trim();
              if (!UUID_RE_EDGE.test(epId)) continue;
              const sNum = seasonNumById.get(String(ep?.season_id || '')) || 1;
              const epNum = String(ep?.episode_number ?? episodes.length + 1);
              const rawTitle = String(ep?.title || '').trim();
              episodes.push({
                id: `mp_ep__${epId}`,
                num: epNum,
                title: rawTitle || `الحلقة ${epNum}`,
                link: `https://www.modablajplus.com/watch/${epId}`,
                seasonNumber: sNum,
              });
            }
          }
        } catch {}
      }
    }

    episodes.sort((a, b) => {
      if (a.seasonNumber !== b.seasonNumber) return a.seasonNumber - b.seasonNumber;
      return (parseInt(a.num, 10) || 0) - (parseInt(b.num, 10) || 0);
    });

    const poster = String(anime.cover_image_url || '').trim();
    return {
      source: 'modablajplus',
      id: `mp__${uuid}`,
      slug: uuid,
      title: String(anime.title || '').trim(),
      posterUrl: parseSafeEdgePublicUrl(poster) ? poster : '',
      description: String(anime.synopsis || '').trim(),
      status: mapModablajStatus(anime.status),
      year: anime.release_year ? String(anime.release_year) : undefined,
      isDubbed: true,
      genres:
        Array.isArray(anime.genres) && anime.genres.length > 0
          ? [...anime.genres, 'مدبلج للعربية']
          : ['مدبلج للعربية'],
      episodes,
    };
  } catch {
    return null;
  }
}

export async function extractModablajPlusEpisodeServersEdge(
  epIdOrUuid: string,
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
): Promise<EdgeSourceServer[]> {
  const uuid = String(epIdOrUuid || '').replace(/^mp_ep__/, '').trim();
  if (!UUID_RE_EDGE.test(uuid)) return [];
  const apiOrigin = getModablajPlusApiOrigin();
  const restBase = apiOrigin.includes('supabase.co') ? apiOrigin : MODABLAJPLUS_API_ORIGIN;

  try {
    const [srcRes, dlRes] = await Promise.all([
      fetcher(
        `${restBase}/rest/v1/episode_sources?episode_id=eq.${encodeURIComponent(uuid)}&select=source_url,source_type,quality,version,is_primary&order=is_primary.desc`,
        { headers: getModablajHeaders(), timeoutMs: 6000 },
      ),
      fetcher(
        `${restBase}/rest/v1/episode_download_links?episode_id=eq.${encodeURIComponent(uuid)}&select=server_name,download_url,quality`,
        { headers: getModablajHeaders(), timeoutMs: 5000 },
      ).catch(() => null),
    ]);

    const out: EdgeSourceServer[] = [];
    const seen = new Set<string>();

    if (srcRes.ok && srcRes.text) {
      try {
        const rows = JSON.parse(srcRes.text);
        if (Array.isArray(rows)) {
          rows.forEach((row, idx) => {
            const url = String(row?.source_url || '').trim();
            if (!url || seen.has(url) || !parseSafeEdgePublicUrl(url)) return;
            seen.add(url);
            const isM3u8 = /\.m3u8(\?|$)/i.test(url);
            const isMp4 = /\.mp4(\?|$)/i.test(url);
            const srcType = String(row?.source_type || '').toLowerCase();
            const type: 'hls' | 'direct' | 'iframe' = isM3u8
              ? 'hls'
              : isMp4
              ? 'direct'
              : srcType === 'embed' || srcType === 'iframe'
              ? 'iframe'
              : 'hls';
            const rawQuality = String(row?.quality || '').trim().toLowerCase();
            const quality: EdgeSourceServerQuality = rawQuality.includes('1080')
              ? '1080p'
              : rawQuality.includes('720')
              ? '720p'
              : rawQuality.includes('480')
              ? '480p'
              : 'auto';
            out.push({
              serverName: isM3u8
                ? `ModablajPlus HLS${idx > 0 ? ` ${idx + 1}` : ''}`
                : `ModablajPlus${idx > 0 ? ` ${idx + 1}` : ''}`,
              url,
              type,
              quality,
              category: 'watch',
              source: 'modablajplus',
            });
          });
        }
      } catch {}
    }

    if (dlRes && dlRes.ok && dlRes.text) {
      try {
        const rows = JSON.parse(dlRes.text);
        if (Array.isArray(rows)) {
          rows.forEach((row, idx) => {
            const url = String(row?.download_url || '').trim();
            if (!url || !parseSafeEdgePublicUrl(url)) return;
            const rawDlQ = String(row?.quality || '').trim().toLowerCase();
            const dlQuality: EdgeSourceServerQuality = rawDlQ.includes('1080')
              ? '1080p'
              : rawDlQ.includes('720')
              ? '720p'
              : rawDlQ.includes('480')
              ? '480p'
              : 'auto';
            out.push({
              serverName: String(row?.server_name || `ModablajPlus DL ${idx + 1}`).trim(),
              url,
              type: /\.m3u8(\?|$)/i.test(url) ? 'hls' : 'direct',
              quality: dlQuality,
              category: 'download',
              source: 'modablajplus',
            });
          });
        }
      } catch {}
    }

    return out;
  } catch {
    return [];
  }
}

// ============================================================================
// SOURCE 6 (DUBBED): watch-web1.stardima.de (DooPlay WordPress)
// ============================================================================

const STARDIMA_DUBBED_HINT_RE =
  /مدبلج|دبلج|mbc3|spacetoon|سبيستون|space-?power|cartoon-arabic|anime-arabic|\bdub\b|dubbed/i;

function rewriteStarDimaOrigin(rawUrl: string): string {
  const origin = getStarDimaOrigin().replace(/\/+$/, '');
  try {
    const parsed = new URL(rawUrl, `${origin}/`);
    if (/stardima\.(?:de|com|app|net|org)/i.test(parsed.hostname)) {
      return `${origin}${parsed.pathname}${parsed.search}`;
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

function unwrapStarDimaEmbedUrl(rawUrl: string): string {
  let u = String(rawUrl || '').trim();
  if (!u) return '';
  if (u.startsWith('//')) u = `https:${u}`;
  try {
    const parsed = new URL(u);
    if (parsed.hostname.toLowerCase().includes('strema.top')) {
      const inner = parsed.searchParams.get('url');
      if (inner && parseSafeEdgePublicUrl(inner)) {
        return inner.trim();
      }
    }
  } catch {}
  return u;
}

function parseStarDimaCards(
  html: string,
  options: { requireDubbedHint: boolean; defaultKind?: 'tv' | 'mv' },
): EdgeDubbedCatalogItem[] {
  const items: EdgeDubbedCatalogItem[] = [];
  const seen = new Set<string>();
  const artRe = /<article[^>]*class=["'][^"']*item[^"']*["'][^>]*>([\s\S]*?)<\/article>/gi;
  let m: RegExpExecArray | null;
  while ((m = artRe.exec(html)) !== null) {
    const block = m[1] || '';
    const hrefMatch = block.match(/href=["'](https?:\/\/[^"']+\/watch\/(tvshows|movies)\/([^"'/?#]+)\/?)["']/i);
    if (!hrefMatch?.[1]) continue;
    const kind: 'tv' | 'mv' = hrefMatch[2].toLowerCase() === 'movies' ? 'mv' : options.defaultKind || 'tv';
    let slug = hrefMatch[3] || '';
    try {
      slug = decodeURIComponent(slug);
    } catch {}
    if (!slug) continue;

    const titleRaw =
      block.match(/<h3[^>]*class=["'][^"']*title[^"']*["'][^>]*>([\s\S]*?)<\/h3>/i)?.[1] ||
      block.match(/alt=["']([^"']+)["']/i)?.[1] ||
      '';
    const title = stripHtmlTagsEdge(titleRaw).trim();
    if (!title) continue;

    // Exclude explicitly subtitled entries when filtering dubbed content
    if (options.requireDubbedHint) {
      const hay = `${title} ${slug}`;
      if (!STARDIMA_DUBBED_HINT_RE.test(hay)) continue;
    }

    const id = `sd__${kind}__${encodeBase64UrlUtf8Edge(slug)}`;
    if (seen.has(id)) continue;
    seen.add(id);

    const posterRaw =
      block.match(/(?:data-src|data-lazy-src|src)=["'](https?:\/\/[^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/i)?.[1] ||
      '';
    const yearRaw = block.match(/<span>\s*(\d{4})\s*<\/span>/i)?.[1] || '';

    items.push({
      _id: id,
      slug,
      title: title
        .replace(/^مشاهدة\s+/i, '')
        .replace(/^(?:كرتون|انمي|أنمي|فيلم كرتون|فلم الكرتون|فيلم)\s+/i, '')
        .trim() || title,
      posterUrl: parseSafeEdgePublicUrl(posterRaw) ? posterRaw : '',
      type: kind === 'mv' ? 'فيلم مدبلج' : 'مدبلج',
      year: yearRaw || undefined,
      isDubbed: true,
      source: 'stardima',
      genres: [kind === 'mv' ? 'فيلم مدبلج' : 'مدبلج للعربية'],
    });
  }
  return items;
}

function parseStarDimaSearchCards(html: string): EdgeDubbedCatalogItem[] {
  const items: EdgeDubbedCatalogItem[] = [];
  const seen = new Set<string>();
  const resRe = /<div[^>]*class=["']result-item["'][^>]*>([\s\S]*?)<\/article>/gi;
  let m: RegExpExecArray | null;
  while ((m = resRe.exec(html)) !== null) {
    const block = m[1] || '';
    const hrefMatch = block.match(/href=["'](https?:\/\/[^"']+\/watch\/(tvshows|movies)\/([^"'/?#]+)\/?)["']/i);
    if (!hrefMatch?.[1]) continue;
    const kind: 'tv' | 'mv' = hrefMatch[2].toLowerCase() === 'movies' ? 'mv' : 'tv';
    let slug = hrefMatch[3] || '';
    try {
      slug = decodeURIComponent(slug);
    } catch {}
    if (!slug) continue;

    const titleRaw =
      block.match(/<div[^>]*class=["']title["'][^>]*>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i)?.[1] ||
      block.match(/alt=["']([^"']+)["']/i)?.[1] ||
      '';
    const title = stripHtmlTagsEdge(titleRaw).trim();
    if (!title) continue;
    if (!STARDIMA_DUBBED_HINT_RE.test(`${title} ${slug}`)) continue;

    const id = `sd__${kind}__${encodeBase64UrlUtf8Edge(slug)}`;
    if (seen.has(id)) continue;
    seen.add(id);

    const posterRaw =
      block.match(/(?:data-src|src)=["'](https?:\/\/[^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/i)?.[1] || '';
    items.push({
      _id: id,
      slug,
      title,
      posterUrl: parseSafeEdgePublicUrl(posterRaw) ? posterRaw : '',
      type: kind === 'mv' ? 'فيلم مدبلج' : 'مدبلج',
      isDubbed: true,
      source: 'stardima',
      genres: [kind === 'mv' ? 'فيلم مدبلج' : 'مدبلج للعربية'],
    });
  }
  return items;
}

export async function fetchStarDimaDubbedCatalogEdge(
  page = 1,
  search = '',
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
): Promise<{ items: EdgeDubbedCatalogItem[]; hasNext: boolean }> {
  if (!isSourceEnabled('stardima')) return { items: [], hasNext: false };
  const safePage = Math.max(1, page);
  const origin = getStarDimaOrigin().replace(/\/+$/, '');
  const reqHeaders = { Referer: `${origin}/watch/` };

  try {
    if (search && search.trim()) {
      const sUrl = `${origin}/watch/?s=${encodeURIComponent(search.trim())}`;
      const res = await fetcher(sUrl, { headers: reqHeaders, timeoutMs: 6500 });
      if (!res.ok || !res.text) return { items: [], hasNext: false };
      return { items: parseStarDimaSearchCards(res.text), hasNext: false };
    }

    const tvUrl =
      safePage === 1 ? `${origin}/watch/tvshows/` : `${origin}/watch/tvshows/page/${safePage}/`;
    const mvUrl =
      safePage === 1
        ? `${origin}/watch/genre/movie_anime_cartoon_dub_arabic/`
        : `${origin}/watch/genre/movie_anime_cartoon_dub_arabic/page/${safePage}/`;

    const [tvRes, mvRes] = await Promise.all([
      fetcher(tvUrl, { headers: reqHeaders, timeoutMs: 6500 }).catch(() => null),
      fetcher(mvUrl, { headers: reqHeaders, timeoutMs: 6500 }).catch(() => null),
    ]);

    const tvItems =
      tvRes?.ok && tvRes.text
        ? parseStarDimaCards(tvRes.text, { requireDubbedHint: true, defaultKind: 'tv' })
        : [];
    const mvItems =
      mvRes?.ok && mvRes.text
        ? parseStarDimaCards(mvRes.text, { requireDubbedHint: false, defaultKind: 'mv' })
        : [];

    const out: EdgeDubbedCatalogItem[] = [];
    const maxLen = Math.max(tvItems.length, mvItems.length);
    for (let i = 0; i < maxLen; i++) {
      if (tvItems[i]) out.push(tvItems[i]);
      if (mvItems[i]) out.push(mvItems[i]);
    }
    const hasNext =
      Boolean(tvRes?.text && tvRes.text.includes(`/tvshows/page/${safePage + 1}/`)) ||
      Boolean(mvRes?.text && mvRes.text.includes(`/page/${safePage + 1}/`));

    return { items: out, hasNext };
  } catch {
    return { items: [], hasNext: false };
  }
}

export async function fetchStarDimaDetailsByIdEdge(
  idOrSlug: string,
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
): Promise<EdgeSourceAnimeDetails | null> {
  const raw = String(idOrSlug || '').trim();
  const match = raw.match(/^sd__(tv|mv)__(.+)$/);
  if (!match) return null;
  const kind = match[1] as 'tv' | 'mv';
  const encodedSlug = match[2];
  let slug = decodeBase64Utf8Edge(encodedSlug) || encodedSlug;
  try {
    if (/%[0-9A-Fa-f]{2}/.test(slug)) slug = decodeURIComponent(slug);
  } catch {}
  if (!slug) return null;

  const origin = getStarDimaOrigin().replace(/\/+$/, '');
  const segment = kind === 'mv' ? 'movies' : 'tvshows';
  const pageUrl = `${origin}/watch/${segment}/${encodeURIComponent(slug)}/`;
  if (!parseSafeEdgePublicUrl(pageUrl)) return null;

  try {
    const res = await fetcher(pageUrl, {
      headers: { Referer: `${origin}/watch/` },
      timeoutMs: 7000,
    });
    if (!res.ok || !res.text) return null;
    const html = res.text;

    const rawTitle =
      stripHtmlTagsEdge(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '') ||
      decodeHtmlEntitiesEdge(html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1] || '') ||
      slug.replace(/-/g, ' ');

    const posterRaw =
      html.match(/<div[^>]*class=["']poster["'][^>]*>[\s\S]{0,260}<img[^>]+src=["'](https?:\/\/[^"']+)["']/i)?.[1] ||
      html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["'](https?:[^"']+)["']/i)?.[1] ||
      '';

    const description = stripHtmlTagsEdge(
      html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
        html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
        '',
    );

    const episodes: EdgeSourceEpisode[] = [];
    const seenUrls = new Set<string>();

    if (kind === 'tv') {
      const liRe = /<li[^>]*class=["']mark-\d+["'][^>]*>([\s\S]*?)<\/li>/gi;
      let m: RegExpExecArray | null;
      while ((m = liRe.exec(html)) !== null) {
        const block = m[1] || '';
        const hrefMatch = block.match(/href=["'](https?:\/\/[^"']+\/watch\/episodes\/[^"'?#]+\/?)["']/i);
        if (!hrefMatch?.[1]) continue;
        const epUrl = rewriteStarDimaOrigin(hrefMatch[1]);
        if (seenUrls.has(epUrl) || !parseSafeEdgePublicUrl(epUrl)) continue;
        seenUrls.add(epUrl);

        const numPair = block.match(/class=["']numerando["'][^>]*>\s*(\d+)\s*[-–]\s*(\d+)\s*</i);
        const seasonNumber = numPair ? parseInt(numPair[1], 10) || 1 : 1;
        const epNum = numPair
          ? numPair[2]
          : parseEpisodeNumFromHrefOrText(epUrl, stripHtmlTagsEdge(block)) || String(episodes.length + 1);
        episodes.push({
          id: `sd_ep__${encodeBase64UrlUtf8Edge(epUrl)}`,
          num: epNum,
          title: `الحلقة ${epNum}`,
          link: epUrl,
          seasonNumber,
        });
      }

      // Fallback anchor scan if theme changes li class
      if (episodes.length === 0) {
        const epAnchorRe = /<a[^>]+href=["'](https?:\/\/[^"']+\/watch\/episodes\/[^"'?#]+\/?)["'][^>]*>([\s\S]*?)<\/a>/gi;
        let am: RegExpExecArray | null;
        while ((am = epAnchorRe.exec(html)) !== null) {
          const epUrl = rewriteStarDimaOrigin(am[1]);
          if (seenUrls.has(epUrl) || !parseSafeEdgePublicUrl(epUrl)) continue;
          seenUrls.add(epUrl);
          const epNum = parseEpisodeNumFromHrefOrText(epUrl, stripHtmlTagsEdge(am[2] || '')) || String(episodes.length + 1);
          episodes.push({
            id: `sd_ep__${encodeBase64UrlUtf8Edge(epUrl)}`,
            num: epNum,
            title: `الحلقة ${epNum}`,
            link: epUrl,
            seasonNumber: 1,
          });
        }
      }
    } else {
      episodes.push({
        id: `sd_ep__${encodeBase64UrlUtf8Edge(pageUrl)}`,
        num: '1',
        title: 'مشاهدة الفيلم المدبلج',
        link: pageUrl,
        seasonNumber: 1,
      });
    }

    episodes.sort((a, b) => {
      if (a.seasonNumber !== b.seasonNumber) return a.seasonNumber - b.seasonNumber;
      return (parseInt(a.num, 10) || 0) - (parseInt(b.num, 10) || 0);
    });

    return {
      source: 'stardima',
      id: raw,
      slug,
      title: rawTitle
        .replace(/\s*[-|–]\s*(?:ستارديما|StarDima).*$/i, '')
        .replace(/^مشاهدة\s+/i, '')
        .trim() || rawTitle,
      posterUrl: parseSafeEdgePublicUrl(posterRaw) ? posterRaw : '',
      description,
      status: 'مكتمل',
      isDubbed: true,
      genres: [kind === 'mv' ? 'فيلم مدبلج' : 'مدبلج للعربية'],
      episodes,
    };
  } catch {
    return null;
  }
}

export async function extractStarDimaEpisodeServersEdge(
  epIdOrUrl: string,
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
): Promise<EdgeSourceServer[]> {
  let targetUrl = '';
  if (epIdOrUrl.startsWith('sd_ep__')) {
    const decoded = decodeBase64Utf8Edge(epIdOrUrl.replace(/^sd_ep__/, ''));
    targetUrl = decoded ? rewriteStarDimaOrigin(decoded) : '';
  } else if (/stardima\.(?:de|com|app|net|org)/i.test(epIdOrUrl)) {
    targetUrl = rewriteStarDimaOrigin(epIdOrUrl);
  }
  if (!targetUrl || !parseSafeEdgePublicUrl(targetUrl)) return [];

  const origin = getStarDimaOrigin().replace(/\/+$/, '');
  const ajaxUrl = `${origin}/watch/wp-admin/admin-ajax.php`;

  try {
    const res = await fetcher(targetUrl, {
      headers: { Referer: `${origin}/watch/` },
      timeoutMs: 7000,
    });
    if (!res.ok || !res.text) return [];
    const html = res.text;

    const opts: Array<{ type: string; post: string; nume: string; label: string }> = [];
    const optRe =
      /<li[^>]*class=["'][^"']*dooplay_player_option[^"']*["'][^>]*>([\s\S]*?)<\/li>/gi;
    let m: RegExpExecArray | null;
    while ((m = optRe.exec(html)) !== null) {
      const openTag = m[0].slice(0, m[0].indexOf('>') + 1);
      const dataType = openTag.match(/data-type=["']([^"']+)["']/i)?.[1] || 'tv';
      const dataPost = openTag.match(/data-post=["'](\d+)["']/i)?.[1] || '';
      const dataNume = openTag.match(/data-nume=["']([^"']+)["']/i)?.[1] || '';
      if (!dataPost || !dataNume) continue;
      const label = stripHtmlTagsEdge(m[1] || '').trim() || `سيرفر ${dataNume}`;
      opts.push({ type: dataType, post: dataPost, nume: dataNume, label });
      if (opts.length >= 5) break;
    }

    const out: EdgeSourceServer[] = [];
    const seen = new Set<string>();

    if (opts.length > 0) {
      const ajaxResults = await Promise.all(
        opts.map(async (opt, idx) => {
          try {
            const ajaxRes = await fetcher(ajaxUrl, {
              method: 'POST',
              headers: {
                Referer: targetUrl,
                'X-Requested-With': 'XMLHttpRequest',
                'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
              },
              body: `action=doo_player_ajax&post=${encodeURIComponent(opt.post)}&nume=${encodeURIComponent(opt.nume)}&type=${encodeURIComponent(opt.type)}`,
              timeoutMs: 6500,
            });
            if (!ajaxRes.ok || !ajaxRes.text) return null;
            const parsed = JSON.parse(ajaxRes.text);
            const rawEmbed = String(parsed?.embed_url || '').trim();
            if (!rawEmbed) return null;
            const decodedEmbed = /^https?:\/\//i.test(rawEmbed)
              ? rawEmbed
              : decodeBase64Utf8Edge(rawEmbed) || '';
            const cleanEmbed = unwrapStarDimaEmbedUrl(decodedEmbed);
            if (!cleanEmbed || !parseSafeEdgePublicUrl(cleanEmbed)) return null;
            return {
              serverName: `StarDima ${idx + 1}`,
              url: cleanEmbed,
              type: (/\.(?:m3u8)(\?|$)/i.test(cleanEmbed)
                ? 'hls'
                : /\.(?:mp4)(\?|$)/i.test(cleanEmbed)
                ? 'direct'
                : 'iframe') as 'hls' | 'direct' | 'iframe',
              quality: 'auto' as EdgeSourceServerQuality,
              category: 'watch' as const,
              source: 'stardima' as const,
            };
          } catch {
            return null;
          }
        }),
      );

      for (const srv of ajaxResults) {
        if (srv && !seen.has(srv.url)) {
          seen.add(srv.url);
          out.push(srv);
        }
      }
    }

    // Inline iframe fallback if no AJAX player options exist
    if (out.length === 0) {
      const iframeRe = /<iframe[^>]+src=["'](https?:\/\/[^"']+)["']/gi;
      let im: RegExpExecArray | null;
      while ((im = iframeRe.exec(html)) !== null) {
        const cleanEmbed = unwrapStarDimaEmbedUrl(im[1]);
        if (!cleanEmbed || seen.has(cleanEmbed) || !parseSafeEdgePublicUrl(cleanEmbed)) continue;
        if (/google|recaptcha|facebook|doubleclick|googlesyndication/i.test(cleanEmbed)) continue;
        seen.add(cleanEmbed);
        out.push({
          serverName: `StarDima ${out.length + 1}`,
          url: cleanEmbed,
          type: 'iframe',
          quality: 'auto',
          category: 'watch',
          source: 'stardima',
        });
      }
    }

    return out;
  } catch {
    return [];
  }
}

// ============================================================================
// COMBINED DUBBED CATALOG (ModablajPlus + StarDima + SpacePowerFan + EgyDead)
// ============================================================================

export async function fetchCombinedDubbedCatalogEdge(
  page = 1,
  search = '',
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
): Promise<{ items: EdgeDubbedCatalogItem[]; hasNext: boolean }> {
  const safePage = Math.max(1, page);
  const [mpRes, sdRes, spfRes, egyRes] = await Promise.all([
    fetchModablajPlusDubbedCatalogEdge(safePage, search, fetcher).catch(() => ({ items: [], hasNext: false })),
    fetchStarDimaDubbedCatalogEdge(safePage, search, fetcher).catch(() => ({ items: [], hasNext: false })),
    fetchSpacePowerFanDubbedCatalogEdge(safePage, search, fetcher).catch(() => ({ items: [], hasNext: false })),
    search && search.trim()
      ? Promise.resolve({ items: [] as EdgeDubbedCatalogItem[], hasNext: false })
      : fetchEgyDeadDubbedCatalogEdge(safePage, fetcher).catch(() => ({ items: [], hasNext: false })),
  ]);

  const buckets = [mpRes.items, sdRes.items, spfRes.items, egyRes.items];
  const merged: EdgeDubbedCatalogItem[] = [];
  const seenKeys = new Set<string>();
  const maxLen = Math.max(...buckets.map((b) => b.length), 0);

  for (let i = 0; i < maxLen; i++) {
    for (const bucket of buckets) {
      const item = bucket[i];
      if (!item) continue;
      const norm = cleanSearchQueryEdge(item.title).toLowerCase();
      if (!seenKeys.has(`id:${item._id}`) && (!norm || !seenKeys.has(`t:${norm}`))) {
        seenKeys.add(`id:${item._id}`);
        if (norm) seenKeys.add(`t:${norm}`);
        merged.push(item);
      }
    }
  }

  return {
    items: merged,
    hasNext: mpRes.hasNext || sdRes.hasNext || spfRes.hasNext || egyRes.hasNext,
  };
}

// ============================================================================
// APK CLOUDFLARE-PROTECTED ANIME SOURCES (WitAnime + Anime3rb)
// Note: Executed directly on user devices via CapacitorHttp in APK or when unlocked
// ============================================================================

export async function extractWitAnimeEpisodeServersEdge(
  epIdOrUrl: string,
  candidateTitles: string[],
  epNum: string,
  seasonNumber = 1,
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
  alternateEpNums: string[] = [],
): Promise<EdgeSourceServer[]> {
  if (!isSourceEnabled('witanime') || isSourceCircuitOpen('witanime')) return [];
  const origins = getSourceOrigins('witanime', {
    fallbackOrigins: ['https://witanime.xyz', 'https://witanime.cyou'],
  });
  if (origins.length === 0) return [];

  const epTargets = Array.from(
    new Set([String(parseInt(epNum, 10) || epNum || '1'), ...alternateEpNums].filter(Boolean)),
  );

  const parseWitEpisodeHtml = (html: string): EdgeSourceServer[] => {
    const out: EdgeSourceServer[] = [];
    const seen = new Set<string>();
    const addLink = (rawLink: string, label: string, category: 'watch' | 'download') => {
      let clean = rawLink.trim();
      if (!/^https?:\/\//i.test(clean)) {
        const decoded = decodeBase64Utf8Edge(clean);
        if (/^https?:\/\//i.test(decoded)) clean = decoded.trim();
      }
      if (clean.startsWith('//')) clean = `https:${clean}`;
      if (!parseSafeEdgePublicUrl(clean) || isDeadLegacyHostUrl(clean) || isAdShortenerUrl(clean)) return;
      const key = `${category}:${clean}`;
      if (seen.has(key)) return;
      seen.add(key);
      const serverName = normalizeArabicHostName(label, clean);
      const quality: EdgeSourceServerQuality = isMultiQualityWatchHost(serverName, clean)
        ? 'multi'
        : mapHostQualityEdge(label);
      out.push({
        serverName,
        url: clean,
        type: /\.(?:mp4|mkv)(?:$|[?#])/i.test(clean) ? 'direct' : 'iframe',
        quality,
        category,
        source: 'witanime',
      });
    };

    // WitAnime embeds Base64 or plain URLs inside data-url attributes & server lists
    const dataUrlRe = /<a\b([^>]*data-url=["']([^"']+)["'][^>]*)>([\s\S]*?)<\/a>/gi;
    let m: RegExpExecArray | null;
    while ((m = dataUrlRe.exec(html)) !== null) {
      const label = stripHtmlTagsEdge(m[3] || '');
      addLink(decodeHtmlEntitiesEdge(m[2] || ''), label, 'watch');
    }

    const dlRe = /class=["'][^"']*download-link[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    while ((m = dlRe.exec(html)) !== null) {
      addLink(decodeHtmlEntitiesEdge(m[1] || ''), stripHtmlTagsEdge(m[2] || ''), 'download');
    }

    const iframeRe = /<iframe\b[^>]*src=["'](https?:[^"']+)["']/gi;
    while ((m = iframeRe.exec(html)) !== null) {
      const u = decodeHtmlEntitiesEdge(m[1] || '');
      if (!/googletagmanager|facebook|disqus|recaptcha/i.test(u)) {
        addLink(u, '', 'watch');
      }
    }

    return normalizeArabicServerList(out);
  };

  if (/^https?:\/\/[^/]*witanime\./i.test(epIdOrUrl)) {
    const res = await fetcher(epIdOrUrl, { timeoutMs: 5500 }).catch(() => null);
    if (res?.ok && res.text) {
      const parsed = parseWitEpisodeHtml(res.text);
      if (parsed.length > 0) return parsed;
    }
  }

  for (const origin of origins) {
    for (const rawTitle of candidateTitles.slice(0, 3)) {
      const cleanQ = cleanSearchQueryEdge(rawTitle);
      if (!cleanQ || cleanQ.length < 2) continue;

      const sRes = await fetcher(`${origin}/?search_param=animes&s=${encodeURIComponent(cleanQ)}`, {
        headers: { Referer: `${origin}/` },
        timeoutMs: 5200,
      }).catch(() => null);
      if (!sRes?.ok || !sRes.text) continue;

      const cands: Array<{ href: string; slug: string; title: string; score: number }> = [];
      const seenUrl = new Set<string>();
      const aRe = /<a\b[^>]*href=["']([^"']*\/anime\/([^/?#"']+)\/?)["'][^>]*>([\s\S]*?)<\/a>/gi;
      let am: RegExpExecArray | null;
      while ((am = aRe.exec(sRes.text)) !== null) {
        const href = am[1];
        const slug = am[2];
        if (!href || seenUrl.has(href)) continue;
        const txt = stripHtmlTagsEdge(am[3] || '') || slug.replace(/-/g, ' ');
        const sc = scoreTitleCandidateUnified(candidateTitles, txt, {
          candidateSlug: slug,
          preferredSeasonNum: seasonNumber,
        });
        if (sc >= 45) {
          seenUrl.add(href);
          cands.push({ href, slug, title: txt, score: sc });
        }
      }
      cands.sort((a, b) => b.score - a.score);

      for (const cand of cands.slice(0, 2)) {
        const aRes = await fetcher(cand.href, { headers: { Referer: `${origin}/` }, timeoutMs: 5200 }).catch(() => null);
        if (!aRes?.ok || !aRes.text) continue;

        let matchedEpUrl = '';
        for (const targetEp of epTargets) {
          const epRe = new RegExp(
            `href=["']([^"']*\\/episode\\/[^"']*-0*${targetEp}(?:\\/|\\?|#|$))["']`,
            'i',
          );
          const em = aRes.text.match(epRe);
          if (em?.[1]) {
            matchedEpUrl = em[1].startsWith('http') ? em[1] : `${origin}${em[1]}`;
            break;
          }
        }
        if (!matchedEpUrl) continue;

        const epRes = await fetcher(matchedEpUrl, { headers: { Referer: cand.href }, timeoutMs: 5500 }).catch(() => null);
        if (!epRes?.ok || !epRes.text) continue;
        const servers = parseWitEpisodeHtml(epRes.text);
        if (servers.length > 0) return servers;
      }
    }
  }
  return [];
}

export async function extractAnime3rbEpisodeServersEdge(
  epIdOrUrl: string,
  candidateTitles: string[],
  epNum: string,
  seasonNumber = 1,
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
  alternateEpNums: string[] = [],
): Promise<EdgeSourceServer[]> {
  if (!isSourceEnabled('anime3rb') || isSourceCircuitOpen('anime3rb')) return [];
  const origins = getSourceOrigins('anime3rb', { fallbackOrigins: ['https://anime3rb.com'] });
  if (origins.length === 0) return [];

  const epTargets = Array.from(
    new Set([String(parseInt(epNum, 10) || epNum || '1'), ...alternateEpNums].filter(Boolean)),
  );

  const parse3rbHtml = (html: string): EdgeSourceServer[] => {
    const out: EdgeSourceServer[] = [];
    const seen = new Set<string>();
    const addUrl = (u: string, label: string, category: 'watch' | 'download', forceType?: 'direct' | 'hls' | 'iframe') => {
      const clean = decodeHtmlEntitiesEdge(String(u || '').trim());
      if (!clean) return;
      const fixed = clean.startsWith('//') ? `https:${clean}` : clean;
      if (!parseSafeEdgePublicUrl(fixed) || isDeadLegacyHostUrl(fixed) || isAdShortenerUrl(fixed)) return;
      if (seen.has(`${category}:${fixed}`)) return;
      seen.add(`${category}:${fixed}`);
      const isHls = /\.m3u8(?:$|[?#])/i.test(fixed);
      const isMp4 = /\.(?:mp4|webm|mkv)(?:$|[?#])/i.test(fixed);
      const serverName = isMp4 || isHls ? (label || 'Anime3rb CDN') : normalizeArabicHostName(label, fixed);
      out.push({
        serverName,
        url: fixed,
        type: forceType || (isHls ? 'hls' : isMp4 ? 'direct' : 'iframe'),
        quality: mapHostQualityEdge(label) || '720p',
        category,
        source: 'anime3rb',
      });
    };

    // Direct MP4 / HLS embedded sources in player script
    const fileRe = /(?:file|src|url)\s*:\s*["'](https?:[^"']+\.(?:mp4|m3u8)[^"']*)["']/gi;
    let m: RegExpExecArray | null;
    while ((m = fileRe.exec(html)) !== null) {
      addUrl(m[1], 'Anime3rb Direct', 'watch');
    }

    const srcAttrRe = /<(?:iframe|source)\b[^>]*\bsrc=["'](https?:[^"']+)["']/gi;
    while ((m = srcAttrRe.exec(html)) !== null) {
      const u = m[1];
      if (!/googletagmanager|disqus|recaptcha|cloudflare|ads/i.test(u)) {
        addUrl(u, '', 'watch');
      }
    }

    const dlAttrRe = /href=["'](https?:[^"']*(?:download|mp4|files)[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
    while ((m = dlAttrRe.exec(html)) !== null) {
      if (/\.(?:mp4|mkv)|download/i.test(m[1])) {
        addUrl(m[1], stripHtmlTagsEdge(m[2] || '') || 'تحميل مباشر', 'download');
      }
    }

    return normalizeArabicServerList(out);
  };

  if (/^https?:\/\/[^/]*anime3rb\.com/i.test(epIdOrUrl)) {
    const res = await fetcher(epIdOrUrl, { timeoutMs: 5500 }).catch(() => null);
    if (res?.ok && res.text) {
      const parsed = parse3rbHtml(res.text);
      if (parsed.length > 0) return parsed;
    }
  }

  for (const origin of origins) {
    for (const rawTitle of candidateTitles.slice(0, 3)) {
      const cleanQ = cleanSearchQueryEdge(rawTitle);
      if (!cleanQ || cleanQ.length < 2) continue;

      const sRes = await fetcher(`${origin}/search?q=${encodeURIComponent(cleanQ)}`, {
        headers: { Referer: `${origin}/` },
        timeoutMs: 5200,
      }).catch(() => null);
      if (!sRes?.ok || !sRes.text) continue;

      const cands: Array<{ href: string; slug: string; score: number }> = [];
      const seenHref = new Set<string>();
      const titleRe = /<a\b[^>]*href=["']([^"']*\/titles\/([^/?#"']+)[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
      let am: RegExpExecArray | null;
      while ((am = titleRe.exec(sRes.text)) !== null) {
        const href = am[1].startsWith('http') ? am[1] : `${origin}${am[1]}`;
        const slug = am[2];
        if (!slug || seenHref.has(href)) continue;
        const txt = stripHtmlTagsEdge(am[3] || '') || slug.replace(/-/g, ' ');
        const sc = scoreTitleCandidateUnified(candidateTitles, txt, {
          candidateSlug: slug,
          preferredSeasonNum: seasonNumber,
        });
        if (sc >= 45) {
          seenHref.add(href);
          cands.push({ href, slug, score: sc });
        }
      }
      cands.sort((a, b) => b.score - a.score);

      for (const cand of cands.slice(0, 2)) {
        for (const targetEp of epTargets) {
          const epUrl = `${origin}/episode/${encodeURIComponent(cand.slug)}/${encodeURIComponent(targetEp)}`;
          const epRes = await fetcher(epUrl, { headers: { Referer: cand.href }, timeoutMs: 5500 }).catch(() => null);
          if (!epRes?.ok || !epRes.text) continue;
          const servers = parse3rbHtml(epRes.text);
          if (servers.length > 0) return servers;
        }
      }
    }
  }

  return [];
}

// ============================================================================
// AnimeNest (www.animenest.co) — Fast Next.js Arabic Streaming Source
// ============================================================================

async function searchAnimeNestSlugEdge(
  candidateTitles: string[],
  preferredSeasonNum = 1,
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
): Promise<{ slug: string; title: string; posterUrl: string; origin: string } | null> {
  if (!isSourceEnabled('animenest') || isSourceCircuitOpen('animenest')) return null;
  const origins = getSourceOrigins('animenest', { fallbackOrigins: [ANIMENEST_ORIGIN] });
  if (origins.length === 0) return null;

  const queries = Array.from(
    new Set(
      candidateTitles
        .map((t) => cleanSearchQueryEdge(t))
        .filter((t) => t && t.length >= 2),
    ),
  ).slice(0, 3);
  if (queries.length === 0) return null;

  let best: { slug: string; title: string; posterUrl: string; origin: string; score: number } | null = null;

  for (const origin of origins) {
    for (const q of queries) {
      const res = await fetcher(`${origin}/api/search?q=${encodeURIComponent(q)}`, {
        headers: { Referer: `${origin}/`, Accept: 'application/json' },
        timeoutMs: 4200,
      }).catch(() => null);
      if (!res?.ok || !res.text) continue;
      let parsed: any = null;
      try {
        parsed = JSON.parse(res.text);
      } catch {
        continue;
      }
      const items: any[] = Array.isArray(parsed?.results) ? parsed.results : [];
      for (const item of items) {
        const slug = String(item?.slug || item?.id || '').trim();
        const title = String(item?.title || slug.replace(/-/g, ' ')).trim();
        if (!slug) continue;
        const sc = scoreTitleCandidateUnified(candidateTitles, title, {
          candidateSlug: slug,
          preferredSeasonNum: preferredSeasonNum,
        });
        if (sc >= 52 && (!best || sc > best.score)) {
          best = {
            slug,
            title,
            posterUrl: typeof item?.coverImage === 'string' ? item.coverImage : '',
            origin,
            score: sc,
          };
        }
      }
      if (best && best.score >= 95) return best;
    }
  }
  return best;
}

export async function fetchAnimeNestDetailsEdge(
  candidateTitles: string[],
  preferredSeasonNum = 1,
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
): Promise<EdgeSourceAnimeDetails | null> {
  if (!isSourceEnabled('animenest') || isSourceCircuitOpen('animenest')) return null;
  const matched = await searchAnimeNestSlugEdge(candidateTitles, preferredSeasonNum, fetcher);
  if (!matched) return null;

  try {
    const res = await fetcher(`${matched.origin}/anime/${encodeURIComponent(matched.slug)}`, {
      headers: { Referer: `${matched.origin}/` },
      timeoutMs: 4800,
    });
    if (!res.ok || !res.text) return null;
    const html = res.text;
    const seenNums = new Set<string>();
    const episodes: EdgeSourceEpisode[] = [];
    const safeSlug = matched.slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const epRe = new RegExp(`/anime/${safeSlug}/episode/(\\d+(?:\\.\\d+)?)`, 'gi');
    let m: RegExpExecArray | null;
    while ((m = epRe.exec(html)) !== null) {
      const numStr = m[1];
      if (!numStr || seenNums.has(numStr)) continue;
      seenNums.add(numStr);
      const epUrl = `${matched.origin}/anime/${matched.slug}/episode/${numStr}`;
      episodes.push({
        id: `nest_ep__${encodeBase64UrlUtf8Edge(epUrl)}`,
        num: numStr,
        title: `الحلقة ${numStr}`,
        link: epUrl,
        seasonNumber: preferredSeasonNum > 1 ? preferredSeasonNum : 1,
      });
    }
    if (episodes.length === 0) return null;
    episodes.sort((a, b) => (parseFloat(a.num) || 0) - (parseFloat(b.num) || 0));
    return {
      source: 'animenest',
      id: `nest__${matched.slug}`,
      slug: matched.slug,
      title: matched.title,
      posterUrl: matched.posterUrl,
      description: '',
      status: '',
      episodes,
    };
  } catch {
    return null;
  }
}

function parseAnimeNestEpisodeServersHtml(html: string): EdgeSourceServer[] {
  const out: EdgeSourceServer[] = [];
  const seen = new Set<string>();
  const addLink = (rawUrl: string, rawLabel: string, rawQuality: string, category: 'watch' | 'download') => {
    let clean = decodeHtmlEntitiesEdge(String(rawUrl || ''))
      .replace(/\\u0026/gi, '&')
      .replace(/\\\//g, '/')
      .trim();
    if (clean.startsWith('//')) clean = `https:${clean}`;
    if (!parseSafeEdgePublicUrl(clean) || isDeadLegacyHostUrl(clean) || isAdShortenerUrl(clean)) return;
    const key = `${category}:${clean}`;
    if (seen.has(key)) return;
    seen.add(key);
    const serverName = normalizeArabicHostName(rawLabel, clean);
    const quality: EdgeSourceServerQuality = isMultiQualityWatchHost(serverName, clean)
      ? 'multi'
      : mapHostQualityEdge(rawQuality || rawLabel);
    out.push({
      serverName,
      url: clean,
      type: /\.(?:mp4|mkv)(?:$|[?#])/i.test(clean) ? 'direct' : 'iframe',
      quality,
      category,
      source: 'animenest',
    });
  };

  // Unescape Next.js RSC payload so JSON server objects match reliably
  const normalized = html.replace(/\\"/g, '"').replace(/\\u0026/gi, '&').replace(/\\\//g, '/');
  const srvRe = /"name"\s*:\s*"([^"]+)"\s*,\s*"embedUrl"\s*:\s*"(https?:[^"]+)"(?:\s*,\s*"quality"\s*:\s*"([^"]*)")?/gi;
  let m: RegExpExecArray | null;
  while ((m = srvRe.exec(normalized)) !== null) {
    addLink(m[2], m[1], m[3] || 'HD', 'watch');
  }

  // Collect download anchors (aria-label="تحميل من ..." or known file-hosting download URLs)
  const dlAnchorRe = /<a\b([^>]*href=["'](https?:\/\/[^"']+)["'][^>]*)>/gi;
  while ((m = dlAnchorRe.exec(normalized)) !== null) {
    const attrs = m[1] || '';
    const href = m[2] || '';
    if (/animenest\./i.test(href)) continue;
    const aria = attrs.match(/aria-label=["']([^"']+)["']/i)?.[1] || '';
    const isDlAria = /تحميل|download/i.test(aria);
    const isDlHost =
      /^https?:\/\/(?:[^/]*\.)?(?:megamax\.me\/d\/|mega\.nz\/(?:file\/|#!)|drive\.google\.com\/|mediafire\.com\/|gofile\.io\/|workupload\.com\/|vikingfile\.com\/|upns\.online\/|uqload\.[a-z]+\/(?!e(?:mbed)?[/-])|mp4upload\.com\/(?!embed-))/i.test(
        href,
      );
    if (!isDlAria && !isDlHost) continue;
    const hostFromAria = aria.match(/تحميل\s*من\s*([^\s]+)(?:\s*بجودة\s*([0-9]+p|FHD|HD|SD))?/i);
    addLink(href, hostFromAria?.[1] || '', hostFromAria?.[2] || aria || 'HD', 'download');
  }

  return normalizeArabicServerList(out);
}

export async function extractAnimeNestEpisodeServersEdge(
  epIdOrUrl: string,
  candidateTitles: string[],
  epNum: string,
  seasonNumber = 1,
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
  alternateEpNums: string[] = [],
): Promise<EdgeSourceServer[]> {
  if (!isSourceEnabled('animenest') || isSourceCircuitOpen('animenest')) return [];
  const origins = getSourceOrigins('animenest', { fallbackOrigins: [ANIMENEST_ORIGIN] });
  if (origins.length === 0) return [];

  if (epIdOrUrl.startsWith('nest_ep__')) {
    const decoded = decodeBase64Utf8Edge(epIdOrUrl.slice('nest_ep__'.length)).trim();
    if (decoded && parseSafeEdgePublicUrl(decoded)) {
      const res = await fetcher(decoded, { headers: { Referer: `${origins[0]}/` }, timeoutMs: 4500 }).catch(() => null);
      if (res?.ok && res.text) {
        const parsed = parseAnimeNestEpisodeServersHtml(res.text);
        if (parsed.length > 0) return parsed;
      }
    }
  }

  const matched = await searchAnimeNestSlugEdge(candidateTitles, seasonNumber, fetcher);
  if (!matched) return [];

  const cleanEp = String(parseInt(epNum, 10) || epNum || '1');
  const epTargets = [
    cleanEp,
    ...filterSafeAlternateEpisodeNums(cleanEp, alternateEpNums, matched.slug, seasonNumber),
  ];
  for (const targetEp of epTargets.slice(0, 3)) {
    const epUrl = `${matched.origin}/anime/${encodeURIComponent(matched.slug)}/episode/${encodeURIComponent(targetEp)}`;
    const res = await fetcher(epUrl, {
      headers: { Referer: `${matched.origin}/anime/${encodeURIComponent(matched.slug)}` },
      timeoutMs: 4500,
    }).catch(() => null);
    if (!res?.ok || !res.text) continue;
    const servers = parseAnimeNestEpisodeServersHtml(res.text);
    if (servers.length > 0) return servers;
  }
  return [];
}

// ============================================================================
// AnimeTna (animetna.com) — Fast Arabic WordPress Backup Source
// ============================================================================

function parseAnimeTnaEpisodeHtml(html: string): EdgeSourceServer[] {
  const out: EdgeSourceServer[] = [];
  const seen = new Set<string>();
  const addLink = (rawUrl: string, rawLabel: string, category: 'watch' | 'download') => {
    let clean = decodeHtmlEntitiesEdge(String(rawUrl || '')).trim();
    if (clean.startsWith('//')) clean = `https:${clean}`;
    // Ignore corrupted/hashed placeholder URLs emitted on some AnimeTna episodes (e.g. http://071d614c...)
    if (/^https?:\/\/[0-9a-f]{32,}\/?$/i.test(clean)) return;
    if (/vik1ngfile/i.test(clean) || /vik1ngfile/i.test(rawLabel)) return;
    if (!parseSafeEdgePublicUrl(clean) || isDeadLegacyHostUrl(clean) || isAdShortenerUrl(clean)) return;
    const key = `${category}:${clean}`;
    if (seen.has(key)) return;
    seen.add(key);
    const serverName = normalizeArabicHostName(rawLabel, clean);
    const quality: EdgeSourceServerQuality = isMultiQualityWatchHost(serverName, clean)
      ? 'multi'
      : mapHostQualityEdge(rawLabel);
    out.push({
      serverName,
      url: clean,
      type: /\.(?:mp4|mkv)(?:$|[?#])/i.test(clean) ? 'direct' : 'iframe',
      quality,
      category,
      source: 'animetna',
    });
  };

  const btnRe = /<button\b[^>]*data-src=["']([^"']+)["'][^>]*>([\s\S]*?)<\/button>/gi;
  let m: RegExpExecArray | null;
  while ((m = btnRe.exec(html)) !== null) {
    addLink(m[1], stripHtmlTagsEdge(m[2] || ''), 'watch');
  }

  return normalizeArabicServerList(out);
}

export async function extractAnimeTnaEpisodeServersEdge(
  epIdOrUrl: string,
  candidateTitles: string[],
  epNum: string,
  seasonNumber = 1,
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
  alternateEpNums: string[] = [],
): Promise<EdgeSourceServer[]> {
  if (!isSourceEnabled('animetna') || isSourceCircuitOpen('animetna')) return [];
  const origins = getSourceOrigins('animetna', { fallbackOrigins: [ANIMETNA_ORIGIN] });
  if (origins.length === 0) return [];

  if (epIdOrUrl.startsWith('tna_ep__')) {
    const decoded = decodeBase64Utf8Edge(epIdOrUrl.slice('tna_ep__'.length)).trim();
    if (decoded && parseSafeEdgePublicUrl(decoded)) {
      const res = await fetcher(decoded, { headers: { Referer: `${origins[0]}/` }, timeoutMs: 4500 }).catch(() => null);
      if (res?.ok && res.text) {
        const parsed = parseAnimeTnaEpisodeHtml(res.text);
        if (parsed.length > 0) return parsed;
      }
    }
  } else if (/^https?:\/\/[^/]*animetna\./i.test(epIdOrUrl)) {
    const res = await fetcher(epIdOrUrl, { headers: { Referer: `${origins[0]}/` }, timeoutMs: 4500 }).catch(() => null);
    if (res?.ok && res.text) {
      const parsed = parseAnimeTnaEpisodeHtml(res.text);
      if (parsed.length > 0) return parsed;
    }
  }

  const epTargets = Array.from(
    new Set([String(parseInt(epNum, 10) || epNum || '1'), ...alternateEpNums].filter(Boolean)),
  );
  const queries = Array.from(
    new Set(
      candidateTitles
        .map((t) => cleanSearchQueryEdge(t))
        .filter((t) => t && t.length >= 2),
    ),
  ).slice(0, 2);

  for (const origin of origins) {
    for (const q of queries) {
      const sRes = await fetcher(`${origin}/?s=${encodeURIComponent(q)}`, {
        headers: { Referer: `${origin}/` },
        timeoutMs: 4200,
      }).catch(() => null);
      if (!sRes?.ok || !sRes.text) continue;

      const cands: Array<{ href: string; slug: string; score: number }> = [];
      const seenHref = new Set<string>();
      const aRe = /<a\b[^>]*href=["'](https?:\/\/[^"']*animetna\.[^"']*\/anime\/([^/?#"']+)\/?)["'][^>]*>([\s\S]*?)<\/a>/gi;
      let am: RegExpExecArray | null;
      while ((am = aRe.exec(sRes.text)) !== null) {
        const href = am[1];
        const slug = am[2];
        if (!slug || seenHref.has(href)) continue;
        const txt = stripHtmlTagsEdge(am[3] || '') || slug.replace(/-/g, ' ');
        const sc = scoreTitleCandidateUnified(candidateTitles, txt, {
          candidateSlug: slug,
          preferredSeasonNum: seasonNumber,
        });
        if (sc >= 50) {
          seenHref.add(href);
          cands.push({ href, slug, score: sc });
        }
      }
      cands.sort((a, b) => b.score - a.score);

      for (const cand of cands.slice(0, 2)) {
        const aRes = await fetcher(cand.href, { headers: { Referer: `${origin}/` }, timeoutMs: 4200 }).catch(() => null);
        if (!aRes?.ok || !aRes.text) continue;
        const cleanBaseEp = String(parseInt(epNum, 10) || epNum || '1');
        const safeCandTargets = [
          cleanBaseEp,
          ...filterSafeAlternateEpisodeNums(cleanBaseEp, alternateEpNums, cand.slug, seasonNumber),
        ];
        for (const targetEp of safeCandTargets) {
          const epRe = new RegExp(
            `href=["'](https?:\\/\\/[^"']*animetna\\.[^"']*\\/episode\\/[^"']*-episode-0*${targetEp}(?:\\/|\\?|#|$))["']`,
            'i',
          );
          const em = aRes.text.match(epRe);
          if (!em?.[1]) continue;
          const epRes = await fetcher(em[1], { headers: { Referer: cand.href }, timeoutMs: 4500 }).catch(() => null);
          if (!epRes?.ok || !epRes.text) continue;
          const servers = parseAnimeTnaEpisodeHtml(epRes.text);
          if (servers.length > 0) return servers;
        }
      }
    }
  }
  return [];
}

export async function fetchAnimeNestRecentEpisodesEdge(
  page = 1,
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
): Promise<EdgeRecentEpisodeItem[]> {
  if (!isSourceEnabled('animenest') || isSourceCircuitOpen('animenest')) return [];
  const safePage = Math.max(1, Math.floor(Number(page) || 1));
  const origins = getSourceOrigins('animenest', { fallbackOrigins: [ANIMENEST_ORIGIN] });
  if (origins.length === 0) return [];

  for (const origin of origins) {
    const url =
      safePage <= 1
        ? `${origin}/recent-episodes`
        : `${origin}/recent-episodes?page=${safePage}`;
    try {
      const res = await fetcher(url, {
        headers: { Referer: `${origin}/` },
        timeoutMs: 5200,
      });
      if (!res?.ok || !res.text) {
        recordSourceFailure('animenest', origin, `recent HTTP ${res?.status || 0}`);
        continue;
      }

      const out: EdgeRecentEpisodeItem[] = [];
      const seen = new Set<string>();
      const cardRe =
        /<a\b[^>]*href=["'](\/anime\/([^"'?#]+?)\/episode\/(\d+(?:\.\d+)?))["'][^>]*class=["'][^"']*\bcard\b[^"']*["']([^>]*)>([\s\S]*?)<\/a>/gi;
      let m: RegExpExecArray | null;
      while ((m = cardRe.exec(res.text)) !== null) {
        const relPath = m[1] || '';
        const slug = m[2] || '';
        const epNum = String(m[3] || '').trim();
        const attrs = m[4] || '';
        const inner = m[5] || '';
        if (!relPath || !epNum) continue;

        const fullUrl = `${origin}${relPath}`;
        if (!parseSafeEdgePublicUrl(fullUrl) || seen.has(fullUrl)) continue;
        seen.add(fullUrl);

        const spanTitle = decodeHtmlEntitiesEdge(
          stripHtmlTagsEdge(inner.match(/<span[^>]*class=["'][^"']*card-title[^"']*["'][^>]*>([\s\S]*?)<\/span>/i)?.[1] || ''),
        ).trim();
        const ariaLabel = decodeHtmlEntitiesEdge(
          attrs.match(/aria-label=["']([^"']+)["']/i)?.[1] || '',
        )
          .replace(/\s*(?:الحلقة|حلقة)\s*\d+(?:\.\d+)?\s*$/i, '')
          .trim();
        const rawTitle = spanTitle || ariaLabel || slug.replace(/[-_]+/g, ' ').trim();
        if (!rawTitle || /مدبلج|\bdub(?:bed)?\b|إعلان|تريلر|\btrailer\b/i.test(rawTitle)) continue;

        let imageUrl =
          inner.match(/<img[^>]+src=["'](https?:\/\/[^"']+)["']/i)?.[1]?.trim() ||
          inner.match(/<source[^>]+srcSet=["'](https?:\/\/[^\s"',]+)/i)?.[1]?.trim() ||
          '';
        if (imageUrl && !parseSafeEdgePublicUrl(imageUrl)) {
          imageUrl = '';
        }
        const alIdMatch = imageUrl.match(/\/cover\/(?:medium|large|extraLarge)\/bx(\d+)-/i);
        const anilistId = alIdMatch ? parseInt(alIdMatch[1], 10) : undefined;
        if (imageUrl.includes('/cover/medium/')) {
          imageUrl = imageUrl.replace('/cover/medium/', '/cover/large/');
        }

        out.push({
          id: `nest_ep__${encodeBase64UrlUtf8Edge(fullUrl)}`,
          title: rawTitle,
          episode: epNum,
          imageUrl,
          link: fullUrl,
          source: 'animenest',
          ...(anilistId && Number.isFinite(anilistId) ? { anilistId } : {}),
        });
      }

      if (out.length > 0) {
        recordSourceSuccess('animenest', origin);
        return out;
      }
      recordSourceFailure('animenest', origin, 'recent empty parse');
    } catch (err: any) {
      recordSourceFailure('animenest', origin, err?.message || 'recent fetch error');
    }
  }
  return [];
}

export async function fetchAnimeTnaRecentEpisodesEdge(
  page = 1,
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
): Promise<EdgeRecentEpisodeItem[]> {
  if (!isSourceEnabled('animetna') || isSourceCircuitOpen('animetna')) return [];
  const safePage = Math.max(1, Math.floor(Number(page) || 1));
  const origins = getSourceOrigins('animetna', { fallbackOrigins: [ANIMETNA_ORIGIN] });
  if (origins.length === 0) return [];

  for (const origin of origins) {
    const candidateUrls =
      safePage <= 1
        ? [`${origin}/episodes/`, `${origin}/`]
        : [`${origin}/episodes/page/${safePage}/`];

    for (const url of candidateUrls) {
      try {
        const res = await fetcher(url, {
          headers: { Referer: `${origin}/` },
          timeoutMs: 5200,
        });
        if (!res?.ok || !res.text) {
          recordSourceFailure('animetna', origin, `recent HTTP ${res?.status || 0}`);
          continue;
        }

        const out: EdgeRecentEpisodeItem[] = [];
        const seen = new Set<string>();
        const articleRe = /<article\b[^>]*class=["'][^"']*card--episode[^"']*["'][^>]*>([\s\S]*?)<\/article>/gi;
        let am: RegExpExecArray | null;
        while ((am = articleRe.exec(res.text)) !== null) {
          const card = am[1] || '';
          const href = card.match(/<a\b[^>]*class=["'][^"']*card__media[^"']*["'][^>]*href=["'](https?:\/\/[^"']+)["']/i)?.[1]?.trim() || '';
          if (!href || !parseSafeEdgePublicUrl(href) || seen.has(href)) continue;
          seen.add(href);

          const typeLabel = stripHtmlTagsEdge(
            card.match(/<span\b[^>]*class=["'][^"']*card__type[^"']*["'][^>]*>([\s\S]*?)<\/span>/i)?.[1] || '',
          );
          if (/مدبلج/i.test(typeLabel)) continue;

          const titleFromHeading = decodeHtmlEntitiesEdge(
            stripHtmlTagsEdge(
              card.match(/<h3\b[^>]*class=["'][^"']*card__title[^"']*["'][^>]*>([\s\S]*?)<\/h3>/i)?.[1] || '',
            ),
          ).trim();
          const ariaLabel = decodeHtmlEntitiesEdge(
            card.match(/aria-label=["']([^"']+)["']/i)?.[1] || '',
          )
            .replace(/^فيلم\s+/i, '')
            .replace(/\s*(?:الحلقة|حلقة)\s*\d+(?:\.\d+)?\s*$/i, '')
            .trim();
          const title = titleFromHeading || ariaLabel;
          if (!title || /مدبلج|\bdub(?:bed)?\b|إعلان|تريلر|\btrailer\b/i.test(title)) continue;

          const epTagNum = card.match(/<span\b[^>]*class=["'][^"']*ep-tag[^"']*["'][^>]*>[\s\S]*?<b>\s*(\d+(?:\.\d+)?)\s*<\/b>/i)?.[1]?.trim() || '';
          const epHrefNum = href.match(/-episode-(\d+(?:\.\d+)?)(?:\/|\?|#|$)/i)?.[1]?.trim() || '';
          const isMovie = /فيلم|\bmovie\b/i.test(typeLabel) || /-movie\/?$/i.test(href);
          const epNum = epTagNum || epHrefNum || (isMovie ? '1' : '');
          if (!epNum) continue;

          let imageUrl = card.match(/<img[^>]+(?:data-src|src)=["'](https?:\/\/[^"']+)["']/i)?.[1]?.trim() || '';
          if (imageUrl && !parseSafeEdgePublicUrl(imageUrl)) {
            imageUrl = '';
          }
          const publishedAt = card.match(/<time\b[^>]*datetime=["']([^"']+)["']/i)?.[1]?.trim() || undefined;

          out.push({
            id: `tna_ep__${encodeBase64UrlUtf8Edge(href)}`,
            title,
            episode: epNum,
            imageUrl,
            link: href,
            source: 'animetna',
            ...(publishedAt ? { publishedAt } : {}),
          });
        }

        if (out.length > 0) {
          recordSourceSuccess('animetna', origin);
          return out;
        }
      } catch (err: any) {
        recordSourceFailure('animetna', origin, err?.message || 'recent fetch error');
      }
    }
  }
  return [];
}

// ============================================================================
// RistoAnime (ristoanime.cc) — Fast Arabic WordPress (TopAnime) Source
// ============================================================================

function normalizeRistoAnimeHostUrl(rawUrl: string): string {
  let clean = decodeHtmlEntitiesEdge(String(rawUrl || '')).trim();
  if (clean.startsWith('//')) clean = `https:${clean}`;
  // Strip stray ".html" suffix added by RistoAnime theme on mega.nz and sendvid embeds
  if (/mega\.nz\/embed\/[^"'#]+#[^"']+\.html$/i.test(clean)) {
    clean = clean.replace(/\.html$/i, '');
  } else if (/(?:sendvid\.com\/embed|hgcloud\.[a-z]+\/e|dhcplay\.[a-z]+\/e|voe\.[a-z]+\/e)\/[a-z0-9_-]+\.html$/i.test(clean)) {
    clean = clean.replace(/\.html$/i, '');
  }
  // Strip malformed mirror query string appended on uqload.vc embeds (e.g. ?e16.uqload.vc/i/...)
  if (/uqload\.vc\/e\/[a-z0-9_-]+\?e\d+\.uqload\.vc\//i.test(clean)) {
    clean = clean.split('?')[0];
  }
  return clean;
}

function cleanRistoAnimeDisplayTitle(raw: string): string {
  return decodeHtmlEntitiesEdge(stripHtmlTagsEdge(raw || ''))
    .replace(/جميع\s*حلقات/gi, ' ')
    .replace(/(?:^|\s)(?:مسلسلات|افلام|أفلام)\s*(?:انمي|أنمي)?(?=\s|$)/gi, ' ')
    .replace(/(?:^|\s)(?:انمي|أنمي|فيلم|فلم)(?=\s|$)/gi, ' ')
    .replace(/(?:الحلقة|حلقة)\s*\d+(?:\.\d+)?/gi, ' ')
    .replace(/(?:^|\s)و?الأخيرة(?=\s|$)|(?:^|\s)و?الاخيرة(?=\s|$)/gi, ' ')
    .replace(/(?:^|\s)مترجم[ةه]?(?=\s|$)|(?:^|\s)مدبلج[ةه]?(?=\s|$)/gi, ' ')
    .replace(/(?:أون|اون)\s*لاين/gi, ' ')
    .replace(/&#(?:8220|8221|8216|8217);|[“”‘’]/g, '"')
    .replace(/\s*\|\s*ristoanime.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseRistoAnimeWatchAndDownloadHtml(watchHtml: string, downloadHtml = ''): EdgeSourceServer[] {
  const out: EdgeSourceServer[] = [];
  const seen = new Set<string>();

  const addLink = (rawUrl: string, rawLabel: string, category: 'watch' | 'download') => {
    const clean = normalizeRistoAnimeHostUrl(decodeHtmlEntitiesEdge(rawUrl));
    if (!clean || !parseSafeEdgePublicUrl(clean)) return;
    try {
      const host = new URL(clean).hostname.toLowerCase();
      if (/(?:^|\.)ristoanime\.(?:cc|com|net|org|me|tv|live|to|in|co)$/i.test(host)) return;
    } catch {
      return;
    }
    if (isDeadLegacyHostUrl(clean) || isAdShortenerUrl(clean)) return;
    const key = `${category}:${clean}`;
    if (seen.has(key)) return;
    seen.add(key);
    const serverName = normalizeArabicHostName(rawLabel, clean);
    const quality: EdgeSourceServerQuality = isMultiQualityWatchHost(serverName, clean)
      ? 'multi'
      : mapHostQualityEdge(rawLabel);
    out.push({
      serverName,
      url: clean,
      type: /\.(?:mp4|mkv)(?:$|[?#])/i.test(clean) ? 'direct' : 'iframe',
      quality,
      category,
      source: 'ristoanime',
    });
  };

  if (watchHtml) {
    const ulMatch = watchHtml.match(/<ul[^>]+id=["']watch["'][^>]*>([\s\S]*?)<\/ul>/i);
    const scope = ulMatch ? ulMatch[1] : watchHtml;
    const liRe = /<li\b[^>]*data-watch=["']([^"']+)["'][^>]*>([\s\S]*?)<\/li>/gi;
    let m: RegExpExecArray | null;
    while ((m = liRe.exec(scope)) !== null) {
      addLink(m[1], stripHtmlTagsEdge(m[2] || ''), 'watch');
    }
  }

  if (downloadHtml) {
    // Strip <style> and <script> so CSS rules like ".ServersList.Download" never match instead of real HTML
    const strippedDlHtml = downloadHtml
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ');
    const dlBlock =
      strippedDlHtml.match(/class=["'][^"']*ServersList[^"']*Download[^"']*["'][^>]*>[\s\S]*?<\/ul>/i)?.[0] ||
      strippedDlHtml.match(/<ul\b[^>]*style=["'][^"']*flex-wrap[^"']*["'][^>]*>[\s\S]*?<\/ul>/i)?.[0] ||
      strippedDlHtml.match(/class=["'][^"']*goBack[^"']*["'][\s\S]*?<ul\b[^>]*>([\s\S]*?)<\/ul>/i)?.[1] ||
      strippedDlHtml;
    const aRe = /<a\b[^>]*href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let am: RegExpExecArray | null;
    while ((am = aRe.exec(dlBlock)) !== null) {
      const href = decodeHtmlEntitiesEdge(am[1] || '');
      let hostLower = '';
      try {
        hostLower = new URL(href).hostname.toLowerCase();
      } catch {
        continue;
      }
      if (
        /(?:^|\.)ristoanime\.(?:cc|com|net|org|me|tv|live|to|in|co)$/i.test(hostLower) ||
        /(?:twitter\.com|x\.com|facebook\.com|t\.me|telegram\.|discord\.|instagram\.com|youtube\.com|google\.com)/i.test(href)
      ) {
        continue;
      }
      const isKnownDlHost =
        /(?:mega\.nz\/(?:file\/|#!)|mp4upload\.com\/|uqload\.[a-z]+\/|upns\.online|mediafire\.com|gofile\.io|workupload\.com|vikingfile\.com|drive\.google\.com|megamax\.me|vidmoly\.|sendvid\.|dsvplay\.|dood)/i.test(
          href,
        );
      if (dlBlock === strippedDlHtml && !isKnownDlHost) continue;
      const innerNoSvg = (am[2] || '').replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, ' ');
      const em = innerNoSvg.match(/<em>([^<]+)<\/em>/i)?.[1] || '';
      addLink(href, em || stripHtmlTagsEdge(innerNoSvg), 'download');
    }
  }

  return normalizeArabicServerList(out);
}

async function fetchRistoEpisodeServersByPageUrl(
  episodePageUrl: string,
  origin: string,
  fetcher: EdgeSourceFetcher,
): Promise<EdgeSourceServer[]> {
  const baseUrl = String(episodePageUrl || '').trim().replace(/\/(?:watch|download)\/?$/i, '').replace(/\/+$/, '');
  if (!baseUrl || !parseSafeEdgePublicUrl(baseUrl)) return [];
  const watchUrl = `${baseUrl}/watch`;
  const dlUrl = `${baseUrl}/download`;
  const headers = { Referer: `${baseUrl}/` };

  const [watchRes, dlRes] = await Promise.all([
    fetcher(watchUrl, { headers, timeoutMs: 4800 }).catch(() => null),
    fetcher(dlUrl, { headers, timeoutMs: 4200 }).catch(() => null),
  ]);

  const parsed = parseRistoAnimeWatchAndDownloadHtml(
    watchRes?.ok ? watchRes.text : '',
    dlRes?.ok ? dlRes.text : '',
  );
  if (parsed.length > 0) {
    recordSourceSuccess('ristoanime', origin);
  }
  return parsed;
}

export async function extractRistoAnimeEpisodeServersEdge(
  epIdOrUrl: string,
  candidateTitles: string[],
  epNum: string,
  seasonNumber = 1,
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
  alternateEpNums: string[] = [],
): Promise<EdgeSourceServer[]> {
  if (!isSourceEnabled('ristoanime') || isSourceCircuitOpen('ristoanime')) return [];
  const origins = getSourceOrigins('ristoanime', { fallbackOrigins: [RISTOANIME_ORIGIN] });
  if (origins.length === 0) return [];
  const origin = origins[0];

  if (epIdOrUrl.startsWith('rst_ep__')) {
    const decoded = decodeBase64Utf8Edge(epIdOrUrl.slice('rst_ep__'.length)).trim();
    if (decoded && parseSafeEdgePublicUrl(decoded)) {
      const directServers = await fetchRistoEpisodeServersByPageUrl(decoded, origin, fetcher);
      if (directServers.length > 0) return directServers;
    }
  } else if (/^https?:\/\/[^/]*ristoanime\./i.test(epIdOrUrl)) {
    const directServers = await fetchRistoEpisodeServersByPageUrl(epIdOrUrl, origin, fetcher);
    if (directServers.length > 0) return directServers;
  }

  const epTargets = Array.from(
    new Set([String(parseInt(epNum, 10) || epNum || '1'), ...alternateEpNums].filter(Boolean)),
  );
  const queryList: string[] = [];
  const pushRistoQuery = (raw: string) => {
    const cleaned = cleanSearchQueryUnified(raw);
    if (cleaned && cleaned.length >= 2 && !queryList.includes(cleaned)) {
      queryList.push(cleaned);
    }
  };
  for (const t of candidateTitles || []) {
    // Prefer base title (without Season N / Nth Season) because RistoAnime stores seasons inside Arabic titles ("الموسم 2")
    const strippedSeason = String(t || '')
      .replace(/\b(?:season\s*\d+|\d+(?:st|nd|rd|th)\s+season|part\s*\d+|cour\s*\d+)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (strippedSeason.length >= 2) pushRistoQuery(strippedSeason);
    pushRistoQuery(t);
  }
  const queries = queryList.slice(0, 3);

  if (queries.length === 0) return [];

  for (const q of queries) {
    try {
      const ajaxRes = await fetcher(`${origin}/wp-content/themes/TopAnime/Ajaxt/Searching.php`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'X-Requested-With': 'XMLHttpRequest',
          Referer: `${origin}/`,
        },
        body: `search=${encodeURIComponent(q)}`,
        timeoutMs: 4500,
      });

      if (!ajaxRes?.ok || !ajaxRes.text) {
        recordSourceFailure('ristoanime', origin, `search HTTP ${ajaxRes?.status || 0}`);
        continue;
      }

      const candidates: Array<{ title: string; url: string; slug: string; year?: number }> = [];
      const seenUrls = new Set<string>();
      const liRe = /<li>([\s\S]*?)<\/li>/gi;
      let lm: RegExpExecArray | null;
      while ((lm = liRe.exec(ajaxRes.text)) !== null) {
        const block = lm[1] || '';
        const hrefMatch = block.match(/<h1[^>]*>\s*<a[^>]+href=["'](https?:\/\/[^"']*ristoanime\.[^"']*\/series\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
        if (!hrefMatch) continue;
        const url = hrefMatch[1].trim();
        if (seenUrls.has(url)) continue;
        seenUrls.add(url);
        const rawTitle = stripHtmlTagsEdge(hrefMatch[2] || '');
        const cleanTitle = cleanRistoAnimeDisplayTitle(rawTitle);
        const altTitle = cleanRistoAnimeDisplayTitle(block.match(/<img[^>]+alt=["']([^"']+)["']/i)?.[1] || '');
        const yearNum = Number(block.match(/\/release-year\/(\d{4})\//i)?.[1] || 0) || undefined;
        let slug = '';
        try {
          slug = decodeURIComponent(new URL(url).pathname).replace(/^\/series\//i, '').replace(/\/+$/, '');
        } catch {}
        candidates.push({
          title: cleanTitle || altTitle || rawTitle,
          url,
          slug,
          year: yearNum,
        });
      }

      if (candidates.length === 0) continue;

      const best = pickBestTitleMatch(candidateTitles, candidates, {
        preferredSeasonNum: seasonNumber,
        minScore: 48,
      });
      if (!best.item) continue;

      const seriesRes = await fetcher(best.item.url, {
        headers: { Referer: `${origin}/` },
        timeoutMs: 4800,
      }).catch(() => null);
      if (!seriesRes?.ok || !seriesRes.text) continue;

      const epBlock = seriesRes.text.match(/class=["'][^"']*EpisodesList[^"']*["'][\s\S]*/i)?.[0] || seriesRes.text;
      const epLinks: Array<{ url: string; num: string }> = [];
      const epRe = /<a\b[^>]+href=["'](https?:\/\/[^"']*ristoanime\.[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
      let em: RegExpExecArray | null;
      while ((em = epRe.exec(epBlock)) !== null) {
        const epUrl = em[1].trim();
        if (/\/series\/|\/category\/|\/genre\/|\/release-year\/|\/tag\//i.test(epUrl)) continue;
        let decodedPath = epUrl;
        try {
          decodedPath = decodeURIComponent(epUrl);
        } catch {}
        const label = stripHtmlTagsEdge(em[2] || '');
        const numMatch =
          label.match(/(?:الحلقة|حلقة)\s*(\d+(?:\.\d+)?)/i)?.[1] ||
          decodedPath.match(/(?:الحلقة|حلقة)[-\s]*(\d+(?:\.\d+)?)/i)?.[1] ||
          '';
        if (numMatch) {
          epLinks.push({ url: epUrl, num: String(parseInt(numMatch, 10) || numMatch) });
        }
      }

      const cleanBaseEp = String(parseInt(epNum, 10) || epNum || '1');
      const safeRistoTargets = [
        cleanBaseEp,
        ...filterSafeAlternateEpisodeNums(
          cleanBaseEp,
          alternateEpNums,
          `${best.item.title || ''} ${best.item.slug || ''}`,
          seasonNumber,
        ),
      ];
      for (const targetEp of safeRistoTargets) {
        const found = epLinks.find((e) => e.num === String(parseInt(targetEp, 10) || targetEp));
        if (!found) continue;
        const servers = await fetchRistoEpisodeServersByPageUrl(found.url, origin, fetcher);
        if (servers.length > 0) return servers;
      }
    } catch (err: any) {
      recordSourceFailure('ristoanime', origin, err?.message || 'extract error');
    }
  }

  // Fallback: WordPress REST search directly locates episode posts (handles season mismatches cleanly)
  for (const q of queries) {
    try {
      const wpRes = await fetcher(
        `${origin}/wp-json/wp/v2/search?search=${encodeURIComponent(q)}&per_page=20`,
        { headers: { Accept: 'application/json', Referer: `${origin}/` }, timeoutMs: 4800 },
      ).catch(() => null);
      if (!wpRes?.ok || !wpRes.text) continue;
      let items: Array<{ title?: string; url?: string }> = [];
      try {
        const parsed = JSON.parse(wpRes.text);
        if (Array.isArray(parsed)) items = parsed;
      } catch {
        continue;
      }
      const targetEpSet = new Set(epTargets.map((e) => String(parseInt(e, 10) || e)));
      const scoredEpCandidates: Array<{ title: string; url: string; score: number }> = [];
      for (const item of items) {
        const rawUrl = String(item?.url || '').trim();
        const rawTitle = decodeHtmlEntitiesEdge(String(item?.title || '')).trim();
        if (!rawUrl || !rawTitle || /\/series\/|\/category\/|\/genre\/|\/tag\/|\/release-year\//i.test(rawUrl)) {
          continue;
        }
        const epMatch =
          rawTitle.match(/(?:الحلقة|حلقة)\s*(\d+(?:\.\d+)?)/i)?.[1] ||
          (() => {
            try {
              return decodeURIComponent(rawUrl).match(/(?:الحلقة|حلقة)[-\s]*(\d+(?:\.\d+)?)/i)?.[1] || '';
            } catch {
              return '';
            }
          })();
        if (!epMatch) continue;
        const normalizedEp = String(parseInt(epMatch, 10) || epMatch);
        if (!targetEpSet.has(normalizedEp)) continue;
        const cleanedSeries = cleanRistoAnimeDisplayTitle(rawTitle);
        const sc = scoreTitleCandidateUnified(candidateTitles, cleanedSeries, {
          preferredSeasonNum: seasonNumber,
        });
        if (sc >= 48) {
          scoredEpCandidates.push({ title: cleanedSeries, url: rawUrl, score: sc });
        }
      }
      scoredEpCandidates.sort((a, b) => b.score - a.score);
      if (scoredEpCandidates.length > 0) {
        const servers = await fetchRistoEpisodeServersByPageUrl(scoredEpCandidates[0].url, origin, fetcher);
        if (servers.length > 0) return servers;
      }
    } catch {}
  }

  return [];
}

export async function fetchRistoAnimeRecentEpisodesEdge(
  page = 1,
  fetcher: EdgeSourceFetcher = defaultEdgeFetcher,
): Promise<EdgeRecentEpisodeItem[]> {
  if (!isSourceEnabled('ristoanime') || isSourceCircuitOpen('ristoanime')) return [];
  const safePage = Math.max(1, Math.floor(Number(page) || 1));
  const origins = getSourceOrigins('ristoanime', { fallbackOrigins: [RISTOANIME_ORIGIN] });
  if (origins.length === 0) return [];
  const origin = origins[0];

  const targetUrl = safePage <= 1 ? `${origin}/` : `${origin}/page/${safePage}/`;
  try {
    const res = await fetcher(targetUrl, {
      headers: { Referer: `${origin}/` },
      timeoutMs: 5200,
    });
    if (!res?.ok || !res.text) {
      recordSourceFailure('ristoanime', origin, `recent HTTP ${res?.status || 0}`);
      return [];
    }

    const out: EdgeRecentEpisodeItem[] = [];
    const seen = new Set<string>();
    const aRe = /<a\b[^>]+href=["'](https?:\/\/[^"']*ristoanime\.[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let m: RegExpExecArray | null;
    while ((m = aRe.exec(res.text)) !== null) {
      const href = m[1].trim();
      if (/\/(?:series|movies|views|filtering|time|contactus|dmca|privacy-policy|anime4up|witanime|category|genre|tag|release-year|wp-content)\//i.test(href)) {
        continue;
      }
      let decodedHref = href;
      try {
        decodedHref = decodeURIComponent(href);
      } catch {}
      if (!/(?:الحلقة|حلقة)/i.test(decodedHref)) continue;
      if (seen.has(href)) continue;

      const inner = m[2] || '';
      const epNum =
        decodedHref.match(/(?:الحلقة|حلقة)[-\s]*(\d+(?:\.\d+)?)/i)?.[1] ||
        stripHtmlTagsEdge(inner).match(/(?:الحلقة|حلقة)\s*(\d+(?:\.\d+)?)/i)?.[1] ||
        '';
      if (!epNum) continue;

      const rawText = stripHtmlTagsEdge(inner).replace(/^مسلسلات\s*انمي\s*/i, '').trim();
      const title = cleanRistoAnimeDisplayTitle(rawText);
      if (!title || title.length < 2 || /مدبلج|\bdub(?:bed)?\b/i.test(rawText)) continue;

      seen.add(href);
      let imageUrl = inner.match(/<img[^>]+(?:data-image|data-src|src)=["'](https?:\/\/[^"']+)["']/i)?.[1]?.trim() || '';
      if (imageUrl && !parseSafeEdgePublicUrl(imageUrl)) imageUrl = '';

      out.push({
        id: `rst_ep__${encodeBase64UrlUtf8Edge(href)}`,
        title,
        episode: String(parseInt(epNum, 10) || epNum),
        imageUrl,
        link: href,
        source: 'ristoanime',
      });
      if (out.length >= 24) break;
    }

    if (out.length > 0) {
      recordSourceSuccess('ristoanime', origin);
    }
    return out;
  } catch (err: any) {
    recordSourceFailure('ristoanime', origin, err?.message || 'recent fetch error');
    return [];
  }
}
