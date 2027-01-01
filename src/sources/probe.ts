// Pure-JS Live Sources Health Prober
// Strictly probes validated public origins registered in sources/registry.ts (no arbitrary URL SSRF).

import {
  getOrderedSources,
  getSourcesRegistry,
  isOriginCircuitOpen,
  recordSourceFailure,
  recordSourceSuccess,
  resetCircuitBreaker,
  sanitizeSourceOriginUrl,
  type MediaCategory,
  type SourceConfig,
  type SourceHealthProbeItem,
} from './registry';

const MODABLAJPLUS_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ5eXd1b3p2d2puaXhxcWh2eHBlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjUwMzQzMTYsImV4cCI6MjA4MDYxMDMxNn0.1qanm30qXBh-prN-klV9PWQZFByid9Q_smeXigLySVk';

function buildProbeTargetUrl(source: SourceConfig, origin: string): string {
  if (source.adapter === 'mangadex_api') {
    return `${origin}/ping`;
  }
  if (source.adapter === 'azora_api') {
    return `${origin}/api/query?perPage=1`;
  }
  if (source.id === 'modablajplus' && origin.includes('supabase.co')) {
    return `${origin}/rest/v1/animes?select=id&published=eq.true&limit=1`;
  }
  return `${origin}/`;
}

async function probeSingleOrigin(
  source: SourceConfig,
  rawOrigin: string,
  timeoutMs: number,
): Promise<SourceHealthProbeItem> {
  const origin = sanitizeSourceOriginUrl(rawOrigin);
  if (!origin) {
    return {
      sourceId: source.id,
      name: source.name,
      category: source.category,
      origin: rawOrigin,
      ok: false,
      status: 400,
      latencyMs: 0,
      error: 'Invalid or unsafe origin URL',
      circuitOpen: true,
    };
  }

  const targetUrl = buildProbeTargetUrl(source, origin);
  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const isMangaDex = source.adapter === 'mangadex_api';
    const isModablajSupabase = source.id === 'modablajplus' && origin.includes('supabase.co');
    const headers: Record<string, string> = isMangaDex
      ? {
          'User-Agent': 'OtakuHub/1.0',
          Accept: 'application/json',
        }
      : isModablajSupabase
        ? {
            Accept: 'application/json',
            apikey: MODABLAJPLUS_ANON_KEY,
            Authorization: `Bearer ${MODABLAJPLUS_ANON_KEY}`,
          }
        : {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            Accept: 'text/html,application/json,*/*;q=0.8',
            'Accept-Language': 'ar-EG,ar;q=0.9,en-US;q=0.8,en;q=0.7',
            Referer: source.referer || `${origin}/`,
          };
    const res = await fetch(targetUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers,
    });
    const latencyMs = Math.max(1, Date.now() - startedAt);
    try {
      await res.body?.cancel();
    } catch {}

    const status = Number(res.status || 0);
    // 2xx/3xx and 404 on root are reachable; 403/429/5xx indicate Cloudflare block or dead origin
    const ok = status >= 200 && status < 400;

    if (ok) {
      recordSourceSuccess(source.id, origin, latencyMs);
    } else if (status >= 500 || status === 403 || status === 429) {
      recordSourceFailure(source.id, origin, status);
    }

    let errorText: string | undefined;
    if (!ok) {
      if (status === 403) {
        errorText = source.preferClientInApk
          ? 'حماية Cloudflare 403 (قد لا يتجاوزها APK عند وجود JS Challenge)'
          : 'حماية Cloudflare 403';
      } else if (status >= 520 && status <= 526) {
        errorText = `نطاق متوقف / شهادة معطلة (${status})`;
      } else {
        errorText = `HTTP ${status}`;
      }
    }

    return {
      sourceId: source.id,
      name: source.name,
      category: source.category,
      origin,
      ok,
      status,
      latencyMs,
      ...(errorText ? { error: errorText } : {}),
      circuitOpen: isOriginCircuitOpen(origin),
    };
  } catch (err: any) {
    const latencyMs = Math.max(1, Date.now() - startedAt);
    const isAbort = err?.name === 'AbortError';
    const errMsg = isAbort ? 'انتهت مهلة الاتصال (Timeout)' : String(err?.message || 'Network error').slice(0, 120);
    recordSourceFailure(source.id, origin, isAbort ? 504 : errMsg);
    return {
      sourceId: source.id,
      name: source.name,
      category: source.category,
      origin,
      ok: false,
      status: isAbort ? 504 : 0,
      latencyMs,
      error: errMsg,
      circuitOpen: isOriginCircuitOpen(origin),
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function probeSourcesRegistryHealth(options?: {
  category?: MediaCategory | 'all';
  includeDisabled?: boolean;
  timeoutMs?: number;
  resetBeforeProbe?: boolean;
}): Promise<SourceHealthProbeItem[]> {
  const categoryFilter = options?.category === 'anime' || options?.category === 'manga' ? options.category : undefined;
  const timeoutMs = Math.max(1500, Math.min(8000, Number(options?.timeoutMs) || 3500));
  const sources = getOrderedSources(categoryFilter, { includeDisabled: options?.includeDisabled ?? true });

  if (options?.resetBeforeProbe) {
    for (const s of sources) {
      resetCircuitBreaker(s.id);
    }
  }

  const tasks: Array<() => Promise<SourceHealthProbeItem>> = [];
  for (const s of sources) {
    for (const origin of s.origins.slice(0, 2)) {
      tasks.push(() => probeSingleOrigin(s, origin, timeoutMs));
    }
  }

  const results: SourceHealthProbeItem[] = [];
  const concurrency = 6;
  for (let i = 0; i < tasks.length; i += concurrency) {
    const chunk = tasks.slice(i, i + concurrency);
    const settled = await Promise.all(chunk.map((fn) => fn()));
    results.push(...settled);
  }

  // Keep registry version visibility
  void getSourcesRegistry();
  return results;
}
