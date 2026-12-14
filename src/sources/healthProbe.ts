// Pure-JS Pre-Cache Stream Health Probe, TTFB Scoring & Self-Healing Selector
// Compatible with Node.js Express, Cloudflare Workers (--platform=neutral), Browser Vite, and Capacitor APK.
// Never import Node built-ins (fs, net, dns, Buffer, crypto) or DOM/Capacitor packages here.

export interface StreamProbeResult {
  ok: boolean;
  url: string;
  finalUrl: string;
  status: number;
  mode: 'hls' | 'mp4' | 'unknown';
  contentType: string;
  contentLength?: number;
  ttfbMs: number;
  speedTier: 'fast' | 'medium' | 'slow';
  scoreBonus: number;
  publicNoReferer?: boolean;
  reason?: string;
}

export interface StreamProbeOptions {
  referer?: string;
  timeoutMs?: number;
  modeHint?: 'hls' | 'mp4';
  minBinaryBytes?: number;
  checkPublicNoReferer?: boolean;
  userAgent?: string;
}

export interface StreamCandidateInput {
  streamUrl: string;
  referer?: string;
  mode?: 'hls' | 'mp4';
  qualityTier?: string;
  priorityScore?: number;
}

const DEFAULT_PROBE_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export function parseSafeProbeHttpUrl(rawUrl: string | null | undefined): URL | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      !host ||
      host.length < 3 ||
      (!host.includes('.') && !host.includes(':')) ||
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      /^::ffff:(?:127\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.)/i.test(host) ||
      /^(?:fc|fd|fe80)/i.test(host)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function classifySpeed(ttfbMs: number): { speedTier: 'fast' | 'medium' | 'slow'; scoreBonus: number } {
  if (ttfbMs <= 450) return { speedTier: 'fast', scoreBonus: 35 };
  if (ttfbMs <= 950) return { speedTier: 'fast', scoreBonus: 22 };
  if (ttfbMs <= 1700) return { speedTier: 'medium', scoreBonus: 10 };
  if (ttfbMs <= 2600) return { speedTier: 'slow', scoreBonus: -5 };
  return { speedTier: 'slow', scoreBonus: -18 };
}

function parseTotalSizeFromHeaders(headers: Headers): number | undefined {
  const cr = headers.get('content-range') || '';
  const crMatch = cr.match(/\/(\d+)\s*$/);
  if (crMatch?.[1]) {
    const total = parseInt(crMatch[1], 10);
    if (Number.isFinite(total) && total > 0) return total;
  }
  const clRaw = headers.get('content-length');
  if (clRaw) {
    const cl = parseInt(clRaw, 10);
    if (Number.isFinite(cl) && cl > 0) {
      // Only trust Content-Length when response isn't a partial range slice lacking Content-Range
      if (!cr) return cl;
    }
  }
  return undefined;
}

function looksLikeDeadOrHtmlSnippet(snippetLower: string): boolean {
  if (!snippetLower) return false;
  return (
    snippetLower.startsWith('<!doctype') ||
    snippetLower.startsWith('<html') ||
    snippetLower.includes('<html') ||
    snippetLower.includes('<head>') ||
    snippetLower.includes('<body') ||
    snippetLower.includes('just a moment') ||
    snippetLower.includes('attention required') ||
    snippetLower.includes('cf-browser-verification') ||
    snippetLower.includes('access denied') ||
    snippetLower.includes('file was deleted') ||
    snippetLower.includes('video not found') ||
    snippetLower.includes('404 not found')
  );
}

async function readSnippetAndCancel(resp: Response, maxBytes = 3072, timeoutMs = 2200): Promise<string> {
  if (!resp.body || typeof resp.body.getReader !== 'function') {
    return '';
  }
  const reader = resp.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalRead = 0;

  try {
    while (totalRead < maxBytes) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const readRes = await Promise.race([
        reader.read().finally(() => {
          if (timer) clearTimeout(timer);
        }),
        new Promise<{ done: true; value?: undefined }>((resolve) => {
          timer = setTimeout(() => resolve({ done: true }), timeoutMs);
        }),
      ]);
      if (readRes.done || !readRes.value || readRes.value.byteLength === 0) {
        break;
      }
      chunks.push(readRes.value);
      totalRead += readRes.value.byteLength;
      if (totalRead >= 512) {
        // Enough bytes to check HTML / #EXTM3U header cleanly
        break;
      }
    }
  } catch {
    // Ignore stream termination errors after partial snippet read
  } finally {
    try {
      await reader.cancel();
    } catch {}
  }

  if (chunks.length === 0) return '';
  const merged = new Uint8Array(totalRead);
  let offset = 0;
  for (const ch of chunks) {
    merged.set(ch, offset);
    offset += ch.byteLength;
  }
  try {
    return new TextDecoder('utf-8', { fatal: false }).decode(merged.slice(0, maxBytes));
  } catch {
    return '';
  }
}

async function fetchFollowSafeManual(
  targetUrl: string,
  headers: Record<string, string>,
  timeoutMs: number,
): Promise<{ response: Response; finalUrl: string; ttfbMs: number } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = Date.now();
  let currentUrl = targetUrl;

  try {
    for (let hop = 0; hop <= 4; hop++) {
      const safe = parseSafeProbeHttpUrl(currentUrl);
      if (!safe) return null;

      const resp = await fetch(safe.toString(), {
        method: 'GET',
        headers,
        redirect: 'manual',
        signal: controller.signal,
      });

      if (
        (resp.status === 301 ||
          resp.status === 302 ||
          resp.status === 303 ||
          resp.status === 307 ||
          resp.status === 308) &&
        resp.headers.get('location')
      ) {
        try {
          await resp.body?.cancel();
        } catch {}
        const loc = resp.headers.get('location')!;
        const nextUrl = new URL(loc, safe.toString()).href;
        if (!parseSafeProbeHttpUrl(nextUrl)) return null;
        currentUrl = nextUrl;
        continue;
      }

      return {
        response: resp,
        finalUrl: resp.url && parseSafeProbeHttpUrl(resp.url) ? resp.url : safe.toString(),
        ttfbMs: Math.max(1, Date.now() - startedAt),
      };
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Probes a candidate playable video/HLS URL via lightweight Range GET (bytes=0-2047).
 * Rejects dead links, HTML/Cloudflare challenge pages, invalid HLS manifests, and <50KB stubs.
 */
export async function probePlayableStream(
  streamUrl: string,
  options: StreamProbeOptions = {},
): Promise<StreamProbeResult> {
  const timeoutMs = Math.max(800, Math.min(8000, Number(options.timeoutMs) || 3000));
  const minBinaryBytes = Math.max(1024, Number(options.minBinaryBytes) || 50 * 1024);
  const safeInitial = parseSafeProbeHttpUrl(streamUrl);

  if (!safeInitial) {
    return {
      ok: false,
      url: streamUrl,
      finalUrl: streamUrl,
      status: 0,
      mode: options.modeHint || 'unknown',
      contentType: '',
      ttfbMs: 9999,
      speedTier: 'slow',
      scoreBonus: -100,
      reason: 'unsafe_or_invalid_url',
    };
  }

  const reqHeaders: Record<string, string> = {
    'User-Agent': options.userAgent || DEFAULT_PROBE_UA,
    Accept: '*/*',
    Range: 'bytes=0-2047',
  };
  if (options.referer && parseSafeProbeHttpUrl(options.referer)) {
    reqHeaders.Referer = options.referer;
  }

  const fetched = await fetchFollowSafeManual(safeInitial.toString(), reqHeaders, timeoutMs);
  if (!fetched) {
    return {
      ok: false,
      url: streamUrl,
      finalUrl: streamUrl,
      status: 0,
      mode: options.modeHint || 'unknown',
      contentType: '',
      ttfbMs: timeoutMs,
      speedTier: 'slow',
      scoreBonus: -50,
      reason: 'network_or_timeout',
    };
  }

  const { response, finalUrl, ttfbMs } = fetched;
  const ct = (response.headers.get('content-type') || '').toLowerCase();
  const { speedTier, scoreBonus } = classifySpeed(ttfbMs);

  if (!response.ok && response.status !== 206) {
    try {
      await response.body?.cancel();
    } catch {}
    return {
      ok: false,
      url: streamUrl,
      finalUrl,
      status: response.status,
      mode: options.modeHint || 'unknown',
      contentType: ct,
      ttfbMs,
      speedTier,
      scoreBonus: -50,
      reason: `http_${response.status}`,
    };
  }

  if (
    ct.includes('text/html') ||
    ct.includes('application/xhtml') ||
    ct.includes('application/json') ||
    ct.includes('text/xml')
  ) {
    try {
      await response.body?.cancel();
    } catch {}
    return {
      ok: false,
      url: streamUrl,
      finalUrl,
      status: response.status,
      mode: options.modeHint || 'unknown',
      contentType: ct,
      ttfbMs,
      speedTier,
      scoreBonus: -50,
      reason: 'html_or_json_response',
    };
  }

  const isHlsCandidate =
    options.modeHint === 'hls' ||
    ct.includes('mpegurl') ||
    /\.m3u8(?:$|[?#])/i.test(finalUrl) ||
    /\.m3u8(?:$|[?#])/i.test(streamUrl);

  const totalSize = parseTotalSizeFromHeaders(response.headers);
  const snippet = await readSnippetAndCancel(response, 3072, Math.min(2000, timeoutMs));
  const snippetLower = snippet.trim().toLowerCase();

  if (looksLikeDeadOrHtmlSnippet(snippetLower)) {
    return {
      ok: false,
      url: streamUrl,
      finalUrl,
      status: response.status,
      mode: isHlsCandidate ? 'hls' : 'mp4',
      contentType: ct,
      contentLength: totalSize,
      ttfbMs,
      speedTier,
      scoreBonus: -50,
      reason: 'html_or_cf_challenge_body',
    };
  }

  if (isHlsCandidate) {
    const validHls = snippet.includes('#EXTM3U') && snippet.trim().length >= 15;
    if (!validHls) {
      return {
        ok: false,
        url: streamUrl,
        finalUrl,
        status: response.status,
        mode: 'hls',
        contentType: ct,
        contentLength: totalSize,
        ttfbMs,
        speedTier,
        scoreBonus: -50,
        reason: 'invalid_m3u8_manifest',
      };
    }

    let publicNoReferer = !options.referer;
    if (options.checkPublicNoReferer && options.referer) {
      const noRefProbe = await fetchFollowSafeManual(
        safeInitial.toString(),
        { 'User-Agent': reqHeaders['User-Agent'], Accept: '*/*' },
        Math.min(2400, timeoutMs),
      );
      if (noRefProbe && (noRefProbe.response.ok || noRefProbe.response.status === 206)) {
        const noRefSnip = await readSnippetAndCancel(noRefProbe.response, 1024, 1500);
        publicNoReferer = noRefSnip.includes('#EXTM3U');
      }
    }

    return {
      ok: true,
      url: streamUrl,
      finalUrl,
      status: response.status,
      mode: 'hls',
      contentType: ct || 'application/vnd.apple.mpegurl',
      contentLength: totalSize,
      ttfbMs,
      speedTier,
      scoreBonus,
      publicNoReferer,
    };
  }

  // Binary video (MP4 / WebM / MKV / direct CDN stream)
  if (totalSize !== undefined && totalSize < minBinaryBytes) {
    return {
      ok: false,
      url: streamUrl,
      finalUrl,
      status: response.status,
      mode: 'mp4',
      contentType: ct,
      contentLength: totalSize,
      ttfbMs,
      speedTier,
      scoreBonus: -50,
      reason: `binary_too_small_${totalSize}`,
    };
  }

  const acceptableBinaryCt =
    ct.startsWith('video/') ||
    ct.includes('application/octet-stream') ||
    ct.includes('binary/octet-stream') ||
    (totalSize !== undefined && totalSize >= minBinaryBytes);

  if (!acceptableBinaryCt || ct.includes('text/plain')) {
    return {
      ok: false,
      url: streamUrl,
      finalUrl,
      status: response.status,
      mode: 'mp4',
      contentType: ct,
      contentLength: totalSize,
      ttfbMs,
      speedTier,
      scoreBonus: -40,
      reason: 'non_video_content_type',
    };
  }

  let publicNoReferer = !options.referer;
  if (options.checkPublicNoReferer && options.referer) {
    const noRefProbe = await fetchFollowSafeManual(
      safeInitial.toString(),
      { 'User-Agent': reqHeaders['User-Agent'], Accept: '*/*', Range: 'bytes=0-2047' },
      Math.min(2400, timeoutMs),
    );
    if (noRefProbe && (noRefProbe.response.ok || noRefProbe.response.status === 206)) {
      const nct = (noRefProbe.response.headers.get('content-type') || '').toLowerCase();
      const nSnip = await readSnippetAndCancel(noRefProbe.response, 1024, 1500);
      publicNoReferer =
        !nct.includes('text/html') &&
        !nct.includes('application/json') &&
        !looksLikeDeadOrHtmlSnippet(nSnip.trim().toLowerCase());
    }
  }

  let resolvedTotalSize = totalSize;
  if (resolvedTotalSize === undefined && response.status === 200) {
    try {
      const headCtrl = new AbortController();
      const headTimer = setTimeout(() => headCtrl.abort(), 1600);
      const headResp = await fetch(finalUrl, {
        method: 'HEAD',
        headers: {
          'User-Agent': reqHeaders['User-Agent'],
          Accept: '*/*',
          ...(reqHeaders.Referer ? { Referer: reqHeaders.Referer } : {}),
        },
        signal: headCtrl.signal,
      }).finally(() => clearTimeout(headTimer));
      if (headResp.ok) {
        const hLen = Number(headResp.headers.get('content-length') || 0);
        if (Number.isFinite(hLen) && hLen > 0) resolvedTotalSize = hLen;
      }
    } catch {}
  }

  return {
    ok: true,
    url: streamUrl,
    finalUrl,
    status: response.status,
    mode: 'mp4',
    contentType: ct || 'video/mp4',
    contentLength: resolvedTotalSize,
    ttfbMs,
    speedTier,
    scoreBonus,
    publicNoReferer,
  };
}

/**
 * Self-healing candidate selector: probes candidate direct streams pre-cache,
 * rejects dead/broken streams, scores healthy ones by TTFB speed & base priority,
 * and falls back seamlessly to backup candidates when primary fails.
 */
export async function verifyAndSelectPlayableCandidate<T extends StreamCandidateInput>(
  candidates: T[],
  options: StreamProbeOptions & { batchSize?: number } = {},
): Promise<{
  selected: (T & { probe: StreamProbeResult }) | null;
  verified: Array<T & { probe: StreamProbeResult }>;
  rejectedCount: number;
}> {
  if (!Array.isArray(candidates) || candidates.length === 0) {
    return { selected: null, verified: [], rejectedCount: 0 };
  }

  const batchSize = Math.max(1, Math.min(3, Number(options.batchSize) || 2));
  const verified: Array<T & { probe: StreamProbeResult }> = [];
  let rejectedCount = 0;

  for (let i = 0; i < candidates.length; i += batchSize) {
    const batch = candidates.slice(i, i + batchSize);
    const probes = await Promise.all(
      batch.map((c) =>
        probePlayableStream(c.streamUrl, {
          ...options,
          referer: c.referer ?? options.referer,
          modeHint: c.mode ?? options.modeHint,
        }),
      ),
    );

    for (let j = 0; j < batch.length; j++) {
      const p = probes[j];
      if (p.ok) {
        verified.push({ ...batch[j], probe: p });
      } else {
        rejectedCount++;
      }
    }

    // Fast-return immediately if first batch produced a healthy, fast MP4 or HLS stream
    const hasFastHealthy = verified.some((v) => v.probe.speedTier === 'fast');
    if (hasFastHealthy && verified.some((v) => v.probe.mode === 'mp4')) {
      break;
    }
  }

  if (verified.length === 0) {
    return { selected: null, verified: [], rejectedCount };
  }

  verified.sort((a, b) => {
    const baseDiff =
      (Number(b.priorityScore || 0) + b.probe.scoreBonus) -
      (Number(a.priorityScore || 0) + a.probe.scoreBonus);
    if (baseDiff !== 0) return baseDiff;
    return a.probe.ttfbMs - b.probe.ttfbMs;
  });

  return {
    selected: verified[0],
    verified,
    rejectedCount,
  };
}
