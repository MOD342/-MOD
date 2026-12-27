// Pure-JS Client & Edge Direct Stream Extractor (supports phone IP via CapacitorHttp or Worker fetch)
// Never import Node built-ins (fs, net, dns, Buffer, crypto) or DOM/Capacitor packages here.

import {
  buildGoogleDriveConfirmedUrlFromHtml,
  checkUqloadIsDeadOrPromoEdge,
  decodeBase64Utf8Edge,
  decodeHtmlEntitiesEdge,
  extractGoogleDriveFileId,
  isAnime4upVnxPlayerUrl,
  parseSafeEdgePublicUrl,
  type EdgeSourceFetcher,
} from '../utils/arabicSourcesEdge';

export interface ClientExtractedSource {
  file: string;
  label: string;
  type: 'mp4' | 'hls' | 'iframe';
  refererHint?: string;
}

export interface ClientExtractResult {
  directUrl: string;
  type: 'direct' | 'hls' | 'iframe';
  sources: ClientExtractedSource[];
  subtitles?: { file: string; label?: string; lang?: string }[];
  refererHint?: string;
  requiresRefererProxy?: boolean;
  isDead?: boolean;
}

export interface ClientExtractOptions {
  buildProxyUrl?: (mediaUrl: string, refererUrl: string) => string;
  timeoutMs?: number;
}

const STREAM_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const VIDEO_EXT_RE = /\.(?:mp4|webm|mkv|m4v|mov)(?:$|[?#])/i;

export function isStrictRefererStreamHost(url: string): boolean {
  const lower = String(url || '').toLowerCase();
  return (
    lower.includes('uqload') ||
    lower.includes('mp4upload') ||
    lower.includes('yourupload') ||
    lower.includes('lulustream') ||
    lower.includes('morencius') ||
    lower.includes('earnvids') ||
    lower.includes('vidhide') ||
    lower.includes('filelions') ||
    lower.includes('mixdrop')
  );
}

function toBase64UrlPure(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function randomBytesPure(len: number): Uint8Array {
  const arr = new Uint8Array(len);
  try {
    if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
      globalThis.crypto.getRandomValues(arr);
      return arr;
    }
  } catch {}
  for (let i = 0; i < len; i++) {
    arr[i] = Math.floor(Math.random() * 256);
  }
  return arr;
}

export function unpackDeanEdwardsPure(packed: string): string {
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
    const argsMatch = rest.match(
      /^\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(['"])([\s\S]*?)\3\.split\s*\(\s*['"]\|['"]\s*\)/,
    );
    if (!argsMatch) return '';
    const a = parseInt(argsMatch[1], 10);
    const c = parseInt(argsMatch[2], 10);
    const unesc = (str: string) =>
      str
        .replace(/\\'/g, "'")
        .replace(/\\"/g, '"')
        .replace(/\\n/g, '\n')
        .replace(/\\r/g, '\r')
        .replace(/\\t/g, '\t')
        .replace(/\\\\/g, '\\');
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
    return p.replace(/\b(\w+)\b/g, (word) =>
      Object.prototype.hasOwnProperty.call(dict, word) ? dict[word] : word,
    );
  } catch {
    return '';
  }
}

function videaRc4BytesPure(data: Uint8Array, key: Uint8Array): Uint8Array {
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

const DEFAULT_VIDEA_PURE_SECRET =
  'xHb0ZvME5q8CBcoQi6AngerDu3FGO9fkUlwPmLVY_RTzj2hJIS4NasXWKy1td7p';

async function fetchVideaXmlSourcesPure(
  vcode: string,
  xt: string,
  staticSecret: string,
  fetcher: EdgeSourceFetcher,
): Promise<{ file: string; label: string; type: 'mp4' | 'webm'; mimeType: string }[]> {
  const seed = toBase64UrlPure(randomBytesPure(6)).slice(0, 8);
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
  const xmlResp = await fetcher(xmlUrl, {
    headers: {
      'User-Agent': STREAM_UA,
      Referer: `https://videa.hu/player?v=${vcode}`,
    },
    timeoutMs: 5000,
  });
  if (!xmlResp.ok || !xmlResp.text) return [];
  const xs = xmlResp.headers?.['x-videa-xs'] || '';
  const rawBody = xmlResp.text;
  let plainXml = rawBody;
  if (!rawBody.trim().startsWith('<') && xs) {
    c.f = xs;
    const binStr = atob(rawBody);
    const rawBytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) rawBytes[i] = binStr.charCodeAt(i);
    const keyBytes = new TextEncoder().encode((c.b || '') + (c.i || '') + (c.e || '') + c.f);
    plainXml = new TextDecoder().decode(videaRc4BytesPure(rawBytes, keyBytes));
  }

  const results: { file: string; label: string; type: 'mp4' | 'webm'; mimeType: string; score: number }[] = [];
  const srcRe = /<video_source([^>]*)>([^<]+)<\/video_source>/gi;
  let m: RegExpExecArray | null;
  while ((m = srcRe.exec(plainXml)) !== null) {
    const attrs = m[1];
    let srcPath = m[2].trim().replace(/&amp;/g, '&');
    const name = attrs.match(/name=["']([^"']+)["']/i)?.[1] || '360p';
    const exp = attrs.match(/exp=["']([^"']+)["']/i)?.[1] || '';
    const mimeType = attrs.match(/mimetype=["']([^"']+)["']/i)?.[1] || 'video/mp4';
    const md5 =
      plainXml
        .match(new RegExp(`<hash_value_${name}>([^<]+)</hash_value_${name}>`, 'i'))?.[1]
        ?.trim() || '';
    if (srcPath.startsWith('//')) srcPath = `https:${srcPath}`;
    else if (srcPath.startsWith('/')) srcPath = `https://videa.hu${srcPath}`;
    const sep = srcPath.includes('?') ? '&' : '?';
    const finalUrl =
      md5 && exp ? `${srcPath}${sep}md5=${encodeURIComponent(md5)}&expires=${encodeURIComponent(exp)}` : srcPath;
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

async function extractVideaDirectPure(
  videaUrl: string,
  fetcher: EdgeSourceFetcher,
): Promise<{ file: string; label: string; type: 'mp4' | 'webm'; mimeType: string }[]> {
  try {
    const vMatch =
      videaUrl.match(/[?&]v=([A-Za-z0-9_-]+)/) ||
      videaUrl.match(/videa\.hu\/(?:player|videok\/[^/]+)\/([A-Za-z0-9_-]+)/i);
    if (!vMatch) return [];
    const vcode = vMatch[1];

    const playerResp = await fetcher(`https://videa.hu/player?v=${encodeURIComponent(vcode)}`, {
      headers: { 'User-Agent': STREAM_UA, Referer: 'https://videa.hu/' },
      timeoutMs: 5000,
    });
    if (!playerResp.ok || !playerResp.text) return [];
    const html = playerResp.text;
    const xt = html.match(/var\s+_xt\s*=\s*["']([^"']+)["']/)?.[1];
    if (!xt || xt.length < 64) return [];

    let sources = await fetchVideaXmlSourcesPure(vcode, xt, DEFAULT_VIDEA_PURE_SECRET, fetcher);
    if (sources.length > 0) return sources;

    // Fallback: refresh secret from player JS only if XML decryption fails (current secret is 63 chars)
    try {
      const jsPath = html.match(
        /src=["'](\/static\/uis\/player\/js\/VideaPlayerClasses\.min\.js[^"']*)["']/,
      )?.[1];
      if (jsPath) {
        const jr = await fetcher(`https://videa.hu${jsPath}`, {
          headers: { 'User-Agent': STREAM_UA, Referer: 'https://videa.hu/' },
          timeoutMs: 3500,
        });
        if (jr.ok && jr.text) {
          const sec = jr.text.match(
            /processEmbedParams\([^,]+,[^,]+,[^,]+,\s*["']([A-Za-z0-9_-]{60,68})["']\)/,
          )?.[1];
          if (sec && sec !== DEFAULT_VIDEA_PURE_SECRET) {
            sources = await fetchVideaXmlSourcesPure(vcode, xt, sec, fetcher);
            if (sources.length > 0) return sources;
          }
        }
      }
    } catch {}

    return [];
  } catch {
    return [];
  }
}

function extractStreamtapeLinkPure(html: string): string | null {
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
      if (s1) {
        url += s1[1];
        continue;
      }
      const s2 =
        term.match(/^\s*\(\s*['"]([^'"]*)['"]\s*\)\s*\.\s*substring\s*\(\s*(\d+)\s*\)\s*$/) ||
        term.match(/^\s*['"]([^'"]*)['"]\s*\.\s*substring\s*\(\s*(\d+)\s*\)\s*$/);
      if (s2) {
        url += s2[1].substring(parseInt(s2[2], 10));
        continue;
      }
      const s3 = term.match(/['"]([^'"]*)['"]/);
      if (s3) url += s3[1];
    }
    if (url.startsWith('//')) url = `https:${url}`;
    return url || null;
  } catch {
    return null;
  }
}

function isDeadEmbedHtmlPure(rawHtml: string): boolean {
  const visible = (rawHtml || '').replace(
    /<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>/gi,
    ' ',
  );
  return /(?:file is no longer available|as it expired or has been deleted|file was deleted|this video has been removed|this file has been removed|video has expired or was deleted|video has been deleted|file has been deleted|هذا الموقع غير رسمي|link expired)/i.test(
    visible,
  );
}

function isChallengeHtmlPure(rawHtml: string): boolean {
  return /(?:<title>\s*DDoS-Guard\s*<\/title>|cf-browser-verification|Just a moment\.\.\.|Attention Required!\s*\|\s*Cloudflare|Checking your browser before accessing)/i.test(
    rawHtml || '',
  );
}

function isFramingBlockedByHeadersPure(hdrs?: Record<string, string>): boolean {
  if (!hdrs) return false;
  const xfo = (hdrs['x-frame-options'] || '').toUpperCase();
  if (xfo.includes('DENY') || xfo.includes('SAMEORIGIN')) return true;
  const csp = (hdrs['content-security-policy'] || '').toLowerCase();
  const faMatch = csp.match(/frame-ancestors\s+([^;]+)/);
  if (faMatch && !faMatch[1].includes('*')) return true;
  return false;
}

export async function extractClientDirectStream(
  rawTargetUrl: string,
  fetcher: EdgeSourceFetcher,
  depth = 0,
  options: ClientExtractOptions = {},
): Promise<ClientExtractResult> {
  let targetUrl = String(rawTargetUrl || '').trim();
  const timeoutMs = options.timeoutMs || 5000;

  const wrapMaybeProxy = (mediaUrl: string, refererUrl: string): string =>
    options.buildProxyUrl ? options.buildProxyUrl(mediaUrl, refererUrl) : mediaUrl;

  try {
    const safeInitial = parseSafeEdgePublicUrl(targetUrl);
    if (!safeInitial) {
      return { directUrl: targetUrl, type: 'iframe', sources: [] };
    }

    // 1. SpacePowerFan embedded redirect wrapper
    if (targetUrl.includes('spacepowerfan.com/video-embed-page/')) {
      const innerRaw = safeInitial.searchParams.get('video_url') || '';
      let innerUrl = innerRaw;
      try {
        innerUrl = decodeURIComponent(innerRaw);
      } catch {}
      if (parseSafeEdgePublicUrl(innerUrl)) {
        const finalUrl = wrapMaybeProxy(innerUrl, 'https://spacepowerfan.com/');
        return {
          directUrl: finalUrl,
          type: 'direct',
          sources: [{ file: finalUrl, label: 'HD', type: 'mp4', refererHint: 'https://spacepowerfan.com/' }],
          refererHint: 'https://spacepowerfan.com/',
        };
      }
    }

    // 2. MySeed base64 embed wrapper
    if (depth === 0 && targetUrl.includes('myseed.pics/vid/')) {
      const idB64 = safeInitial.searchParams.get('id') || '';
      const decoded = decodeBase64Utf8Edge(idB64).trim();
      if (decoded && parseSafeEdgePublicUrl(decoded)) {
        return extractClientDirectStream(decoded, fetcher, depth + 1, options);
      }
    }

    // 3. Direct media extensions
    if (
      VIDEO_EXT_RE.test(safeInitial.pathname) ||
      VIDEO_EXT_RE.test(safeInitial.search) ||
      /\.m3u8(?:$|[?#])/i.test(targetUrl)
    ) {
      const isHls = /\.m3u8(?:$|[?#])/i.test(targetUrl);
      return {
        directUrl: targetUrl,
        type: isHls ? 'hls' : 'direct',
        sources: [{ file: targetUrl, label: 'HD', type: isHls ? 'hls' : 'mp4' }],
      };
    }

    // 4. VnxPlayer / Anime4up direct CDN (.m3u8 + Arabic .vtt)
    if (isAnime4upVnxPlayerUrl(targetUrl)) {
      try {
        const vnxOrigin = `${safeInitial.protocol}//${safeInitial.host}/`;
        const vnxResp = await fetcher(targetUrl, {
          headers: {
            'User-Agent': STREAM_UA,
            Referer: 'https://animee4up.com/',
            Accept: 'text/html,application/xhtml+xml,*/*',
          },
          timeoutMs: 5000,
        });
        if (vnxResp.ok && vnxResp.text) {
          const vnxHtml = vnxResp.text.replace(/\\\//g, '/').replace(/&amp;/g, '&');
          const cdnRaw =
            vnxHtml.match(/let\s+streamUrl\s*=\s*["'](https?:\/\/[^"'\s<>]+)["']/i)?.[1] ||
            vnxHtml.match(/(https?:\/\/[^"'\s<>]+\/\?token=[^"'\s<>]+)/i)?.[1] ||
            vnxHtml.match(/(https?:\/\/[^"'\s<>]+\.m3u8(?:\?[^"'\s<>]*)?)/i)?.[1] ||
            '';
          const vttRaw = vnxHtml.match(/(https?:\/\/[^"'\s<>]+\.vtt(?:\?[^"'\s<>]*)?)/i)?.[1] || '';
          if (cdnRaw && parseSafeEdgePublicUrl(cdnRaw)) {
            const finalHls = wrapMaybeProxy(cdnRaw, vnxOrigin);
            const subtitles: { file: string; label?: string; lang?: string }[] = [];
            if (vttRaw && parseSafeEdgePublicUrl(vttRaw)) {
              subtitles.push({
                file: wrapMaybeProxy(vttRaw, vnxOrigin),
                label: 'العربية',
                lang: 'ar',
              });
            }
            return {
              directUrl: finalHls,
              type: 'hls',
              sources: [{ file: finalHls, label: '1080p', type: 'hls', refererHint: vnxOrigin }],
              subtitles,
              refererHint: vnxOrigin,
            };
          }
        }
      } catch {}
      // Never fall back to iframe: VnxPlayer sends Content-Security-Policy frame-ancestors blocking external embeds
      return { directUrl: '', type: 'iframe', sources: [], isDead: true };
    }

    if (targetUrl.toLowerCase().includes('uqload') && !targetUrl.includes('/embed-')) {
      const uqNorm = targetUrl.match(
        /(https?:\/\/[^/]+\/)(?:e\/)?([A-Za-z0-9_-]+?)(?:\.html)?(?:[?#]|$)/i,
      );
      if (uqNorm && !uqNorm[2].startsWith('embed-')) {
        targetUrl = `${uqNorm[1]}embed-${uqNorm[2]}.html`;
      }
    }

    // 5. MegaMax / Share4Max Inertia multi-quality mirrors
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
          const pageResp = await fetcher(iframeUrl, {
            headers: { 'User-Agent': STREAM_UA, Referer: `${origin}/` },
            timeoutMs: 4500,
          });
          if (pageResp.ok && pageResp.text) {
            const inertiaVersion = pageResp.text.match(/"version"\s*:\s*"([a-f0-9]+)"/i)?.[1] || '';
            const partialResp = await fetcher(iframeUrl, {
              headers: {
                'User-Agent': STREAM_UA,
                'X-Inertia': 'true',
                ...(inertiaVersion ? { 'X-Inertia-Version': inertiaVersion } : {}),
                'X-Inertia-Partial-Component': 'files/mirror/video',
                'X-Inertia-Partial-Data': 'streams',
                'X-Requested-With': 'XMLHttpRequest',
                Referer: iframeUrl,
              },
              timeoutMs: 5000,
            });
            if (partialResp.ok && partialResp.text) {
              const json: any = JSON.parse(partialResp.text);
              const streamGroups: any[] = Array.isArray(json?.props?.streams?.data)
                ? json.props.streams.data
                : [];
              const preferredDrivers = [
                'videa',
                'sendvid',
                'mp4upload',
                'mixdrop',
                'lulustream',
                'earnvids',
                'streamwish',
                'uqload',
                'filemoon',
                'dood',
              ];
              const extractedSources: {
                file: string;
                label: string;
                type: 'mp4' | 'hls';
                rank: number;
                refererHint?: string;
                requiresProxy?: boolean;
              }[] = [];

              await Promise.all(
                streamGroups.slice(0, 4).map(async (grp) => {
                  const rawLabel = String(grp?.label || 'HD');
                  const cleanLabel =
                    rawLabel.match(/(1080p|720p|480p|360p)/i)?.[1]?.toLowerCase() || 'HD';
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
                    if (!parseSafeEdgePublicUrl(link)) continue;
                    const sub = await extractClientDirectStream(link, fetcher, 1, options).catch(() => null);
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
                        rank: resNum + (sub.type === 'direct' ? 15 : 0) + (sub.requiresRefererProxy ? -5 : 5),
                        refererHint: sub.refererHint,
                        requiresProxy: sub.requiresRefererProxy,
                      });
                      break;
                    }
                  }
                }),
              );

              if (extractedSources.length > 0) {
                extractedSources.sort((a, b) => b.rank - a.rank);
                const clean = extractedSources.map(({ file, label, type, refererHint }) => ({
                  file,
                  label,
                  type,
                  refererHint,
                }));
                return {
                  directUrl: clean[0].file,
                  type: clean[0].type === 'hls' ? 'hls' : 'direct',
                  sources: clean,
                  refererHint: extractedSources[0].refererHint,
                  requiresRefererProxy: extractedSources[0].requiresProxy,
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

    // 6. Google Drive using injected fetcher (client IP / APK friendly)
    const driveId = extractGoogleDriveFileId(targetUrl);
    if (driveId) {
      const preview = `https://drive.google.com/file/d/${driveId}/preview`;
      const initialDownloadUrl = `https://drive.usercontent.google.com/download?id=${driveId}&export=download&confirm=t`;
      const sources: ClientExtractedSource[] = [];
      try {
        const dlProbe = await fetcher(initialDownloadUrl, {
          method: 'GET',
          headers: {
            'User-Agent': STREAM_UA,
            Range: 'bytes=0-0',
            Accept: '*/*',
          },
          timeoutMs: 4500,
        });
        const ct = (dlProbe.headers?.['content-type'] || '').toLowerCase();
        if ((dlProbe.ok || dlProbe.status === 206) && (ct.startsWith('video/') || ct.includes('octet-stream'))) {
          const finalUrl = wrapMaybeProxy(dlProbe.url || initialDownloadUrl, 'https://drive.google.com/');
          sources.push({ file: finalUrl, label: 'FHD', type: 'mp4', refererHint: 'https://drive.google.com/' });
        } else if (ct.includes('text/html') && dlProbe.text) {
          if (!/sorry,\s*the file you have requested does not exist|file is in owner'?s trash/i.test(dlProbe.text)) {
            const confirmed = buildGoogleDriveConfirmedUrlFromHtml(
              dlProbe.text,
              dlProbe.url || initialDownloadUrl,
              driveId,
            );
            if (confirmed) {
              const finalUrl = wrapMaybeProxy(confirmed, 'https://drive.google.com/');
              sources.push({ file: finalUrl, label: 'FHD', type: 'mp4', refererHint: 'https://drive.google.com/' });
            }
          }
        }
      } catch {}
      sources.push({ file: preview, label: 'Drive Player', type: 'iframe' });
      const primary = sources[0];
      return {
        directUrl: primary.file,
        type: primary.type === 'iframe' ? 'iframe' : 'direct',
        sources,
        refererHint: primary.type === 'iframe' ? undefined : 'https://drive.google.com/',
        requiresRefererProxy: primary.type !== 'iframe',
      };
    }

    // 7. Fetch embed HTML page
    const reqHeaders: Record<string, string> = {
      'User-Agent': STREAM_UA,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'ar,en-US;q=0.9,en;q=0.8',
      Referer: `${safeInitial.protocol}//${safeInitial.hostname}/`,
    };
    const hostLower = safeInitial.hostname.toLowerCase();
    if (/lulustream|morencius|earnvids|vidhide|filelions/.test(hostLower)) {
      reqHeaders.Referer = 'https://megamax.me/';
    }

    const resp = await fetcher(targetUrl, { headers: reqHeaders, timeoutMs });
    if (!resp.ok) {
      if (resp.status === 410) {
        return { directUrl: '', type: 'iframe', sources: [], isDead: true };
      }
      if (resp.status === 404) {
        const errBody = resp.text || '';
        if (isDeadEmbedHtmlPure(errBody) || errBody.length < 4000) {
          return { directUrl: '', type: 'iframe', sources: [], isDead: true };
        }
      }
      return {
        directUrl: targetUrl,
        type: 'iframe',
        sources: [{ file: targetUrl, label: 'FHD', type: 'iframe' }],
      };
    }

    const ct = (resp.headers?.['content-type'] || '').toLowerCase();
    const cl = parseInt(resp.headers?.['content-length'] || '0', 10);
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

    let currentHtml = resp.text || '';
    if (isChallengeHtmlPure(currentHtml)) {
      return {
        directUrl: targetUrl,
        type: 'iframe',
        sources: [{ file: targetUrl, label: 'FHD', type: 'iframe' }],
      };
    }
    if (
      isDeadEmbedHtmlPure(currentHtml) ||
      (targetUrl.includes('ok.ru') &&
        currentHtml.includes('AnonymVKIDAutologin') &&
        !currentHtml.includes('data-options') &&
        !currentHtml.includes('flashvars'))
    ) {
      return { directUrl: '', type: 'iframe', sources: [], isDead: true };
    }

    let currentUrl = resp.url || targetUrl;
    let nestedIframeUrl = '';

    for (let hop = 0; hop < 2; hop++) {
      const iframeSrcRaw =
        currentHtml.match(
          /<iframe[^>]+src=["']([^"']*(?:embed|video|player|ok\.ru|govid|stream|v=|dood|tape)[^"']*)["']/i,
        )?.[1] ||
        currentHtml.match(/<iframe[^>]+(?:src|data-src)=["']([^"']+)["']/i)?.[1] ||
        '';
      let iframeSrc = decodeHtmlEntitiesEdge(iframeSrcRaw.trim());
      if (iframeSrc.startsWith('//')) iframeSrc = `https:${iframeSrc}`;
      else if (iframeSrc.startsWith('/')) {
        try {
          const p = new URL(currentUrl);
          iframeSrc = `${p.protocol}//${p.host}${iframeSrc}`;
        } catch {}
      }
      if (!iframeSrc || iframeSrc === currentUrl || !parseSafeEdgePublicUrl(iframeSrc)) break;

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
        const nr = await fetcher(iframeSrc, {
          headers: { ...reqHeaders, Referer: `${nParsed.protocol}//${nParsed.host}/` },
          timeoutMs: 4500,
        });
        if (!nr.ok) {
          if (nr.status === 410) {
            return { directUrl: '', type: 'iframe', sources: [], isDead: true };
          }
          break;
        }
        const nct = (nr.headers?.['content-type'] || '').toLowerCase();
        const ncl = parseInt(nr.headers?.['content-length'] || '0', 10);
        if (
          nct.startsWith('video/') ||
          nct.includes('mpegurl') ||
          (nct.includes('octet-stream') && ncl > 5 * 1024 * 1024)
        ) {
          const isHls = nct.includes('mpegurl') || nestedLower.includes('.m3u8');
          return {
            directUrl: iframeSrc,
            type: isHls ? 'hls' : 'direct',
            sources: [{ file: iframeSrc, label: 'HD', type: isHls ? 'hls' : 'mp4' }],
          };
        }
        currentHtml = nr.text || '';
        if (isDeadEmbedHtmlPure(currentHtml)) {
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
        const unpacked = unpackDeanEdwardsPure(code);
        if (unpacked) scriptBlocks.push(unpacked);
      }
    }
    const combinedCode = `${scriptBlocks.join('\n\n')}\n\n${html}`;
    const sources: ClientExtractedSource[] = [];

    // ok.ru multi-quality direct MP4 (IP-locked on user's phone when extracted client-side)
    if (currentUrl.includes('ok.ru')) {
      const match =
        html.match(/data-options="([^"]+)"/) ||
        html.match(/OK\.Player\.initPlayer\([^,]+,\s*([^)]+)\)/);
      if (match) {
        try {
          const decodedOptions = decodeHtmlEntitiesEdge(match[1])
            .replace(/\\"/g, '"')
            .replace(/\\u0022/g, '"');
          const json = JSON.parse(decodedOptions);
          const videos = json?.flashvars?.metadata
            ? JSON.parse(json.flashvars.metadata)?.videos
            : json?.videos;
          if (Array.isArray(videos)) {
            const labelMap: Record<string, string> = {
              mobile: '144p',
              lowest: '240p',
              low: '360p',
              sd: '480p',
              hd: '720p',
              full: '1080p',
            };
            videos.forEach((v: any) => {
              if (v?.url && v?.name) {
                sources.push({
                  file: String(v.url),
                  label: labelMap[v.name] || 'HD',
                  type: 'mp4',
                });
              }
            });
          }
        } catch {}
      }
    }

    // videa.hu RC4-encrypted multi-quality (strictly IP-locked)
    if (currentUrl.includes('videa.hu')) {
      const videaSrcs = await extractVideaDirectPure(currentUrl, fetcher);
      videaSrcs.forEach((vs) =>
        sources.push({ file: vs.file, label: vs.label, type: vs.type === 'webm' ? 'mp4' : vs.type }),
      );
    }

    // streamtape robotlink
    if (currentUrl.includes('streamtape') || currentUrl.includes('tape')) {
      const direct = extractStreamtapeLinkPure(combinedCode);
      if (direct) sources.push({ file: direct, label: 'HD', type: 'mp4' });
    }

    // 4shared
    if (currentUrl.includes('4shared.com')) {
      const sMatch =
        html.match(/<source\s+src=["'](https?:[^"']+\.mp4[^"']*)["']/i) ||
        combinedCode.match(/(https?:\/\/dc\d+\.4shared\.com\/[^\s'"]+\.mp4[^\s'"]*)/i);
      if (sMatch?.[1]) {
        return {
          directUrl: sMatch[1],
          type: 'direct',
          sources: [{ file: sMatch[1], label: 'FHD', type: 'mp4' }],
        };
      }
    }

    // streamwish / asnwish / hgcloud
    if (/asnwish|streamwish|awish|swish|sfastwish|flaswish|obeywish|cdnwish|hgcloud|dhcplay/.test(currentUrl)) {
      let wishCode = combinedCode;
      if (currentUrl.includes('hgcloud') || currentUrl.includes('dhcplay')) {
        const idM = currentUrl.match(/https?:\/\/[^/]+\/(?:[efd]\/)?([A-Za-z0-9_-]+?)(?:\.html)?(?:[?#]|$)/i);
        if (idM && !/^(?:main|style|embed|api|index)$/i.test(idM[1])) {
          try {
            const ar = await fetcher(`https://asnwish.com/e/${idM[1]}`, {
              headers: { ...reqHeaders, Referer: 'https://asnwish.com/' },
              timeoutMs: 3500,
            });
            if (ar.ok && ar.text) {
              wishCode = `${unpackDeanEdwardsPure(ar.text)}\n${ar.text}`;
            }
          } catch {}
        }
      }
      const hm =
        wishCode.match(/["']hls2["']\s*:\s*["'](https?:[^"']+\.m3u8[^"']*)["']/i) ||
        wishCode.match(/file\s*:\s*["'](https?:[^"']+\.m3u8[^"']*)["']/i) ||
        wishCode.match(/(https?:\/\/[^\s'"]+\/hls2\/[^\s'"]+\.m3u8[^\s'"]*)/i);
      if (hm?.[1]) {
        return {
          directUrl: hm[1],
          type: 'hls',
          sources: [{ file: hm[1], label: 'FHD', type: 'hls' }],
        };
      }
    }

    // uqload (supports dead/promo validation using injected fetcher)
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
        const deadOrPromo = await checkUqloadIsDeadOrPromoEdge(
          html,
          combinedCode,
          uqHls[1],
          true,
          uqReferer,
          fetcher,
        );
        if (deadOrPromo) return { directUrl: '', type: 'iframe', sources: [], isDead: true };
        const finalUrl = wrapMaybeProxy(uqHls[1], uqReferer);
        return {
          directUrl: finalUrl,
          type: 'hls',
          sources: [{ file: finalUrl, label: 'FHD', type: 'hls', refererHint: uqReferer }],
          refererHint: uqReferer,
          requiresRefererProxy: true,
        };
      }
      const uqMp4 =
        html.match(/sources\s*:\s*\[\s*['"](https?:[^'"]+\.mp4[^'"]*)['"]/i) ||
        combinedCode.match(/sources\s*:\s*\[\s*['"](https?:[^'"]+\.mp4[^'"]*)['"]/i) ||
        combinedCode.match(/file\s*:\s*['"](https?:[^'"]+\.mp4[^'"]*)['"]/i);
      if (uqMp4?.[1]) {
        const deadOrPromo = await checkUqloadIsDeadOrPromoEdge(
          html,
          combinedCode,
          uqMp4[1],
          false,
          uqReferer,
          fetcher,
        );
        if (deadOrPromo) return { directUrl: '', type: 'iframe', sources: [], isDead: true };
        const finalUrl = wrapMaybeProxy(uqMp4[1], uqReferer);
        return {
          directUrl: finalUrl,
          type: 'direct',
          sources: [{ file: finalUrl, label: 'HD', type: 'mp4', refererHint: uqReferer }],
          refererHint: uqReferer,
          requiresRefererProxy: true,
        };
      }
      if (!isDeadEmbedHtmlPure(html)) {
        return {
          directUrl: currentUrl,
          type: 'iframe',
          sources: [{ file: currentUrl, label: 'HD', type: 'iframe' }],
        };
      }
      return { directUrl: '', type: 'iframe', sources: [], isDead: true };
    }

    // vidmoly
    if (currentUrl.includes('vidmoly')) {
      const mm =
        html.match(/file\s*:\s*['"](https?:[^'"]+\.m3u8[^'"]*)['"]/i) ||
        combinedCode.match(/file\s*:\s*['"](https?:[^'"]+\.m3u8[^'"]*)['"]/i) ||
        combinedCode.match(/(https?:\/\/[^\s'"]+\/master\.m3u8[^\s'"]*)/i);
      if (mm?.[1]) {
        return {
          directUrl: mm[1],
          type: 'hls',
          sources: [{ file: mm[1], label: 'FHD', type: 'hls' }],
        };
      }
    }

    // sendvid
    if (currentUrl.includes('sendvid')) {
      const svm =
        html.match(/var\s+video_source\s*=\s*["'](https?:[^"']+\.mp4[^"']*)["']/i) ||
        html.match(/<source[^>]+src=["'](https?:[^"']+\.mp4[^"']*)["']/i) ||
        combinedCode.match(/(https?:\/\/[^\s"'<>]*sendvid\.com\/[^\s"'<>]*\.mp4[^\s"'<>]*)/i);
      if (svm?.[1]) {
        const directFirst = wrapMaybeProxy(svm[1], 'https://sendvid.com/');
        const outSources: ClientExtractedSource[] = [
          { file: directFirst, label: 'HD', type: 'mp4', refererHint: 'https://sendvid.com/' },
        ];
        if (directFirst !== svm[1]) {
          outSources.push({ file: svm[1], label: 'Direct', type: 'mp4', refererHint: 'https://sendvid.com/' });
        }
        return {
          directUrl: directFirst,
          type: 'direct',
          sources: outSources,
          refererHint: 'https://sendvid.com/',
        };
      }
    }

    // yourupload
    if (currentUrl.includes('yourupload.com')) {
      const yum =
        html.match(/property=["']og:video["']\s+content=["'](https?:[^"']+\.mp4[^"']*)["']/i) ||
        html.match(/file\s*:\s*['"](https?:\/\/vidcache\.net[^'"]+\.mp4[^'"]*)['"]/i);
      if (yum?.[1]) {
        const finalUrl = wrapMaybeProxy(yum[1], 'https://www.yourupload.com/');
        return {
          directUrl: finalUrl,
          type: 'direct',
          sources: [{ file: finalUrl, label: 'FHD', type: 'mp4', refererHint: 'https://www.yourupload.com/' }],
          refererHint: 'https://www.yourupload.com/',
          requiresRefererProxy: true,
        };
      }
    }

    // mp4upload
    if (currentUrl.includes('mp4upload.com')) {
      const m4 =
        combinedCode.match(/player\.src\s*\(\s*\{[^}]*src\s*:\s*["'](https?:\/\/[^"']+\.mp4[^"']*)["']/i) ||
        combinedCode.match(/src\s*:\s*["'](https?:\/\/[^"']+mp4upload\.com[^"']+\.mp4[^"']*)["']/i) ||
        combinedCode.match(/(https?:\/\/[a-z0-9]+\.mp4upload\.com(?::\d+)?\/d\/[^"'\s]+\/[^"'\s]+\.mp4)/i);
      if (m4?.[1]) {
        const finalUrl = wrapMaybeProxy(m4[1], 'https://www.mp4upload.com/');
        return {
          directUrl: finalUrl,
          type: 'direct',
          sources: [{ file: finalUrl, label: 'FHD', type: 'mp4', refererHint: 'https://www.mp4upload.com/' }],
          refererHint: 'https://www.mp4upload.com/',
          requiresRefererProxy: true,
        };
      }
    }

    // lulustream / earnvids / vidhide / filelions
    if (/lulustream|morencius|earnvids|vidhide|filelions/.test(currentUrl)) {
      const refOrigin = (() => {
        try {
          const u = new URL(currentUrl);
          return `${u.protocol}//${u.host}/`;
        } catch {
          return 'https://lulustream.com/';
        }
      })();
      const hm =
        combinedCode.match(/["']hls[234]?["']\s*:\s*["']((?:https?:)?\/\/[^"']+\.m3u8[^"']*)["']/i) ||
        combinedCode.match(/file\s*:\s*["']((?:https?:)?\/\/[^"']+\.m3u8[^"']*)["']/i) ||
        combinedCode.match(/((?:https?:)?\/\/[^\s"'<>]+\.m3u8[^\s"'<>]*)/i);
      if (hm?.[1]) {
        const hUrl = hm[1].startsWith('//') ? `https:${hm[1]}` : hm[1];
        const finalUrl = wrapMaybeProxy(hUrl, refOrigin);
        return {
          directUrl: finalUrl,
          type: 'hls',
          sources: [{ file: finalUrl, label: 'FHD', type: 'hls', refererHint: refOrigin }],
          refererHint: refOrigin,
          requiresRefererProxy: true,
        };
      }
    }

    // mixdrop
    if (currentUrl.includes('mixdrop')) {
      const refOrigin = (() => {
        try {
          const u = new URL(currentUrl);
          return `${u.protocol}//${u.host}/`;
        } catch {
          return 'https://mixdrop.ag/';
        }
      })();
      const mm =
        combinedCode.match(/(?:MDCore\.wurl|wurl|remp|delivery)\s*=\s*["']([^"']+)["']/i) ||
        combinedCode.match(/((?:https?:)?\/\/[^\s"'<>]*mxcontent\.net[^\s"'<>]*\.mp4[^\s"'<>]*)/i) ||
        combinedCode.match(/((?:https?:)?\/\/[^\s"'<>]+?mixdrop[^\s"'<>]+?\.mp4[^\s"'<>]*)/i);
      if (mm?.[1]) {
        const fUrl = mm[1].trim().startsWith('//') ? `https:${mm[1].trim()}` : mm[1].trim();
        if (fUrl.startsWith('http')) {
          const finalUrl = wrapMaybeProxy(fUrl, refOrigin);
          return {
            directUrl: finalUrl,
            type: 'direct',
            sources: [{ file: finalUrl, label: 'HD', type: 'mp4', refererHint: refOrigin }],
            refererHint: refOrigin,
            requiresRefererProxy: true,
          };
        }
      }
    }

    // dood / d000d
    if (/dood|d000d|d0o0d|ds2play|playmogo/.test(currentUrl)) {
      const md5Match = combinedCode.match(/\/(pass_md5\/[A-Za-z0-9_.-]*)/);
      if (md5Match) {
        try {
          const pu = new URL(currentUrl);
          const md5Url = `${pu.protocol}//${pu.host}/${md5Match[1]}`;
          const dr = await fetcher(md5Url, {
            headers: { ...reqHeaders, Referer: currentUrl, Accept: '*/*' },
            timeoutMs: 2500,
          });
          if (dr.ok && dr.text) {
            const tokVal = dr.text;
            const tokKey = md5Url.split('/').pop() || '';
            const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
            let rnd = '';
            for (let i = 0; i < 10; i++) rnd += chars.charAt(Math.floor(Math.random() * chars.length));
            sources.push({
              file: `${tokVal}${rnd}?token=${tokKey}&expiry=${Date.now()}`,
              label: 'HD',
              type: 'mp4',
              refererHint: currentUrl,
            });
          }
        } catch {}
      }
    }

    // Generic .m3u8 and .mp4 scan
    const m3u8Matches = Array.from(
      new Set(combinedCode.match(/(https?:\/\/[^\s'"<>\\]+\/[^\s'"<>\\]*?\.m3u8(?:\?[^\s'"<>\\]*)?)/gi) || []),
    ).filter((u) => {
      if (/google|facebook|analytics/i.test(u)) return false;
      try {
        return /\.m3u8$/i.test(new URL(u).pathname);
      } catch {
        return false;
      }
    });
    const mp4Matches = Array.from(
      new Set(combinedCode.match(/(https?:\/\/[^\s'"<>\\]+\/[^\s'"<>\\]*?\.mp4(?:\?[^\s'"<>\\]*)?)/gi) || []),
    ).filter((u) => {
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
      // Highest quality first when ok.ru/videa produced multiple resolutions
      const rankLabel = (lbl: string) => {
        const m = String(lbl || '').match(/(\d{3,4})p/i);
        return m ? parseInt(m[1], 10) : 720;
      };
      const mp4Src =
        sources
          .filter((s) => s.type === 'mp4')
          .sort((a, b) => rankLabel(b.label) - rankLabel(a.label))[0] || null;
      const hlsSrc = sources.find((s) => s.type === 'hls') || null;
      const primary = mp4Src || hlsSrc || sources[0];
      return {
        directUrl: primary.file,
        type: primary.type === 'hls' ? 'hls' : 'direct',
        sources,
        refererHint: primary.refererHint,
      };
    }

    if (
      currentUrl.includes('ok.ru') &&
      /Видео не найдено|видео удалено|видео заблокировано|video not found|has been deleted|has been removed|blocked by copyright|доступ к видео ограничен/i.test(
        html,
      )
    ) {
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
