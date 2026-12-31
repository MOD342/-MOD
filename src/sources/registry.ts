// Pure-JS Central Sources Registry & Circuit Breaker
// Compatible with Node.js Express, Cloudflare Workers (--platform=neutral), Browser Vite, and Capacitor APK.
// Never import Node built-ins (fs, net, dns, Buffer, crypto) or DOM/Capacitor packages here.

import type {
  CircuitEntry,
  MediaCategory,
  SourceAdapterType,
  SourceConfig,
  SourcesRegistryConfig,
} from './types';

export type {
  CircuitEntry,
  MediaCategory,
  SourceAdapterType,
  SourceConfig,
  SourceDeepTestResult,
  SourceHealthProbeItem,
  SourcesRegistryConfig,
} from './types';

export const SOURCES_REGISTRY_STORAGE_KEY = 'otakumod_sources_registry_v1';
export const SOURCES_REGISTRY_CHANGED_EVENT = 'otaku:sources-registry-changed';
export const DEFAULT_FIREBASE_PROJECT_ID = 'gen-lang-client-0027450047';
export const DEFAULT_FIRESTORE_DATABASE_ID = 'ai-studio-e7753a6d-40ab-46a7-8917-2d049b0d59b5';

export const CIRCUIT_OPEN_DURATION_MS = 8 * 60 * 1000; // 8 minutes
export const CIRCUIT_FAILURE_THRESHOLD = 4;

export const DEFAULT_SOURCES_REGISTRY: SourcesRegistryConfig = {
  version: 5,
  updatedAtMs: 1,
  deletedIds: [],
  sources: [
    // ======================== ANIME SOURCES ========================
    {
      id: 'anime4up',
      name: 'Anime4Up',
      category: 'anime',
      adapter: 'arabic_html',
      enabled: true,
      priority: 1,
      origins: ['https://4n.zldct67.shop', 'https://4b.zby630s.shop', 'https://4v.yxqyziq.shop', 'https://animee4up.com', 'https://w1.anime4up.rest', 'https://4x.xnvnex4.shop'],
      referer: 'https://4n.zldct67.shop/',
      notes: 'المصدر العربي الأساسي الأسرع للحلقات الحديثة والأنميات (يبدّل نطاقاته الفرعية تلقائياً)',
    },
    {
      id: 'animenest',
      name: 'AnimeNest (سيرفرات سريعة)',
      category: 'anime',
      adapter: 'arabic_html',
      enabled: true,
      priority: 2,
      origins: ['https://www.animenest.co'],
      referer: 'https://www.animenest.co/',
      notes: 'مصدر عربي سريع بدون تحدي Cloudflare — يوفر VK Video وMegaMax وVidea وMega وMP4Upload وSendvid',
    },
    {
      id: 'modablajplus',
      name: 'ModablajPlus (مدبلج HD)',
      category: 'anime',
      adapter: 'arabic_html',
      enabled: true,
      priority: 2,
      origins: ['https://byywuozvwjnixqqhvxpe.supabase.co', 'https://www.modablajplus.com'],
      referer: 'https://www.modablajplus.com/',
      dubbedOnly: true,
      notes: 'مكتبة أنمي وكرتون مدبلج بالعربية (136+ عمل و9,700+ حلقة) مع روابط بث HLS 1080p مباشرة',
    },
    {
      id: 'stardima',
      name: 'StarDima (ستارديما مدبلج)',
      category: 'anime',
      adapter: 'arabic_html',
      enabled: true,
      priority: 3,
      origins: ['https://watch-web1.stardima.de', 'https://watch.stardima.com'],
      referer: 'https://watch-web1.stardima.de/watch/',
      dubbedOnly: true,
      notes: 'مسلسلات وأفلام كرتون وأنمي مدبلجة (سبيستون / MBC3) بدون تحدي Cloudflare عبر doo_player_ajax',
    },
    {
      id: 'egydead',
      name: 'EgyDead (مترجم ومدبلج)',
      category: 'anime',
      adapter: 'arabic_html',
      enabled: false,
      priority: 3,
      origins: ['https://tv12.egydead.live', 'https://tv10.egydead.live'],
      referer: 'https://tv12.egydead.live/',
      notes: 'معطّل حالياً — محمي بتحدي Cloudflare JS Challenge 403 على الجهاز والخادم',
    },
    {
      id: 'ristoanime',
      name: 'RistoAnime (ريسطو انمي)',
      category: 'anime',
      adapter: 'arabic_html',
      enabled: true,
      priority: 3,
      origins: ['https://ristoanime.cc'],
      referer: 'https://ristoanime.cc/',
      notes: 'مصدر عربي سريع بدون تحدي Cloudflare — يوفر Videa وSendvid وMP4Upload وVidmoly وVOE وUqload وMega وMediafire',
    },
    {
      id: 'animetna',
      name: 'AnimeTna (انميتنا)',
      category: 'anime',
      adapter: 'arabic_html',
      enabled: true,
      priority: 4,
      origins: ['https://animetna.com'],
      referer: 'https://animetna.com/',
      notes: 'مصدر عربي احتياطي سريع بدون تحدي Cloudflare — يفلتر تلقائياً الروابط المشفّرة أو التالفة',
    },
    {
      id: 'spacepowerfan',
      name: 'SpacePowerFan (مدبلج)',
      category: 'anime',
      adapter: 'arabic_html',
      enabled: false,
      priority: 4,
      origins: ['https://spacepowerfan.com'],
      referer: 'https://spacepowerfan.com/',
      dubbedOnly: true,
      notes: 'مكتبة الأنمي المدبلج — محمي حالياً بتحدي Cloudflare 403 في الاختبار المباشر',
    },
    {
      id: 'animerco',
      name: 'AnimeRco',
      category: 'anime',
      adapter: 'arabic_html',
      enabled: true,
      priority: 5,
      origins: ['https://jet.animerco.org', 'https://animerco.org'],
      referer: 'https://jet.animerco.org/',
      preferClientInApk: true,
      notes: 'محمي بسحابة Cloudflare — يُفضّل استخراجه مباشرة من APK',
    },
    {
      id: 'anime3rb',
      name: 'Anime3rb',
      category: 'anime',
      adapter: 'arabic_html',
      enabled: true,
      priority: 6,
      origins: ['https://anime3rb.com'],
      referer: 'https://anime3rb.com/',
      preferClientInApk: true,
      notes: 'محمي بسحابة Cloudflare — قد يفشل على APK عند وجود JS Challenge',
    },
    {
      id: 'shahiid',
      name: 'Shahiid Anime',
      category: 'anime',
      adapter: 'arabic_html',
      enabled: true,
      priority: 7,
      origins: ['https://shahiid-anime.net'],
      referer: 'https://shahiid-anime.net/',
      notes: 'مصدر عربي يعمل بثبات على الجهاز والخادم (HTTP 200 مع سيرفرات مشاهدة)',
    },
    {
      id: 'witanime',
      name: 'WitAnime (عبر الخادم)',
      category: 'anime',
      adapter: 'arabic_html',
      enabled: true,
      priority: 10,
      origins: ['https://witanime.vip', 'https://witanime.cyou'],
      referer: 'https://witanime.vip/',
      preferClientInApk: false,
      notes: 'يعمل بسرعة عبر Cloudflare Worker (HTTP 200 / 85ms) ويُوجَّه تلقائياً عبر الخادم في APK',
    },

    // ======================== MANGA / MANHWA SOURCES ========================
    {
      id: 'mangatime',
      name: 'MangaTime (مانجا تايم)',
      category: 'manga',
      adapter: 'mangatime_trpc',
      enabled: true,
      priority: 1,
      origins: ['https://mangatime.org'],
      referer: 'https://mangatime.org/',
      notes: 'الأسرع والأقوى عبر API مباشر مفتوح — يسد فجوات الأعمال الحديثة والمانهوا',
    },
    {
      id: 'olympus',
      name: 'Olympus / FareeqX',
      category: 'manga',
      adapter: 'olympus_html',
      enabled: true,
      priority: 2,
      origins: ['https://fareeqx.com', 'https://olympustaff.com'],
      referer: 'https://fareeqx.com/',
      preferClientInApk: true,
      notes: 'يعمل مباشرة داخل APK (HTTP 200) بينما يواجه 403 من الخادم — بعض الفصول الحديثة مقفلة/VIP',
    },
    {
      id: 'azora',
      name: 'Azora (أزورا)',
      category: 'manga',
      adapter: 'azora_api',
      enabled: true,
      priority: 3,
      origins: ['https://azorafly.com', 'https://azoramoon.com'],
      referer: 'https://azorafly.com/',
      preferClientInApk: true,
      notes: 'azoramoon.com يحوّل تلقائياً إلى azorafly.com — يعمل مباشرة داخل APK (HTTP 200) بينما يواجه 429 من الخادم',
    },
    {
      id: '3asq',
      name: '3asq (مانجا العاشق)',
      category: 'manga',
      adapter: 'madara_wp',
      enabled: true,
      priority: 4,
      origins: ['https://3asq.online', 'https://3asq.org'],
      referer: 'https://3asq.online/',
      notes: 'مانجا العاشق (3asq.online) مع مرآة 3asq.org — أساسي للكلاسيكيات الكاملة',
    },
    {
      id: 'onma',
      name: 'Onma (مانجا أونما)',
      category: 'manga',
      adapter: 'madara_wp',
      enabled: true,
      priority: 5,
      origins: ['https://onma.me'],
      referer: 'https://onma.me/',
      notes: 'مصدر عربي سريع ومستقر للمانجا الكلاسيكية مثل One Piece',
    },
    {
      id: 'mangatuk',
      name: 'MangaTuk (مانجاتك)',
      category: 'manga',
      adapter: 'mangatuk_api',
      enabled: true,
      priority: 6,
      origins: ['https://mangatuk.com'],
      referer: 'https://mangatuk.com/',
      notes: 'مصدر احتياطي سريع بمكتبة واسعة (مع فلتر منع محتوى البالغين)',
    },
    {
      id: 'lavascans',
      name: 'LavaScans (لافا سكانز)',
      category: 'manga',
      adapter: 'mangathemesia_wp',
      enabled: true,
      priority: 7,
      origins: ['https://lavascans.com'],
      referer: 'https://lavascans.com/',
      preferClientInApk: false,
      notes: 'تحدي Cloudflare JS Challenge 403 على الجهاز — يُوجَّه عبر الخادم بانتظار إعادة الفحص الفعلي بعد إصلاح حد subrequests',
    },
    {
      id: 'mangadex',
      name: 'MangaDex API',
      category: 'manga',
      adapter: 'mangadex_api',
      enabled: true,
      priority: 8,
      origins: ['https://api.mangadex.org'],
      referer: 'https://mangadex.org/',
      notes: 'واجهة MangaDex الرسمية (فصول عربية فقط) — تتطلب User-Agent خاص بالتطبيق لا متصفح Chrome',
    },
    {
      id: 'dilar',
      name: 'Dilar (مشفر)',
      category: 'manga',
      adapter: 'global_html',
      enabled: false,
      priority: 12,
      origins: ['https://dilar.tube'],
      referer: 'https://dilar.tube/',
      preferClientInApk: true,
      notes: 'معطّل حالياً — واجهة قراءة الفصول تتطلب جلسة مشفرة (426 DH_REQUIRED)',
    },
  ],
};

function cloneRegistry(cfg: SourcesRegistryConfig): SourcesRegistryConfig {
  return {
    version: cfg.version,
    updatedAtMs: cfg.updatedAtMs,
    updatedAtIso: cfg.updatedAtIso,
    updatedByEmail: cfg.updatedByEmail,
    deletedIds: Array.isArray(cfg.deletedIds) ? [...cfg.deletedIds] : [],
    sources: cfg.sources.map((s) => ({
      ...s,
      origins: [...s.origins],
    })),
  };
}

export function sanitizeSourceOriginUrl(rawUrl: string | null | undefined): string {
  if (!rawUrl) return '';
  let candidate = String(rawUrl).trim();
  if (!candidate) return '';
  if (!/^https?:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host.length < 3 ||
      !host.includes('.') ||
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '[::1]' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return '';
    }
    return parsed.origin.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function normalizeSourceConfig(raw: any, fallbackIndex = 50): SourceConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  if (!id) return null;

  const category: MediaCategory = raw.category === 'manga' ? 'manga' : 'anime';
  const validAdapters: SourceAdapterType[] = [
    'arabic_html',
    'okanime_html',
    'madara_wp',
    'mangathemesia_wp',
    'azora_api',
    'olympus_html',
    'mangatime_trpc',
    'mangatuk_api',
    'mangadex_api',
    'global_html',
    'custom_wp',
  ];
  const adapter: SourceAdapterType = validAdapters.includes(raw.adapter)
    ? raw.adapter
    : category === 'manga'
      ? 'madara_wp'
      : 'arabic_html';

  const rawOrigins = Array.isArray(raw.origins)
    ? raw.origins
    : typeof raw.origin === 'string'
      ? [raw.origin]
      : [];
  const origins: string[] = [];
  for (const o of rawOrigins) {
    const clean = sanitizeSourceOriginUrl(o);
    if (clean && !origins.includes(clean)) {
      origins.push(clean);
    }
  }
  if (origins.length === 0) return null;

  const refererClean = sanitizeSourceOriginUrl(raw.referer);

  return {
    id,
    name: String(raw.name || id).trim().slice(0, 60) || id,
    category,
    adapter,
    enabled: raw.enabled !== false,
    priority: Math.max(1, Math.min(999, Math.floor(Number(raw.priority) || fallbackIndex))),
    origins,
    referer: refererClean ? `${refererClean}/` : `${origins[0]}/`,
    ...(raw.preferClientInApk ? { preferClientInApk: true } : {}),
    ...(raw.dubbedOnly ? { dubbedOnly: true } : {}),
    ...(typeof raw.notes === 'string' && raw.notes.trim() ? { notes: raw.notes.trim().slice(0, 220) } : {}),
  };
}

export function normalizeSourcesRegistry(raw: any): SourcesRegistryConfig {
  const defaultCopy = cloneRegistry(DEFAULT_SOURCES_REGISTRY);
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.sources)) {
    return defaultCopy;
  }

  const normalizedIncoming = new Map<string, SourceConfig>();
  raw.sources.forEach((item: any, idx: number) => {
    const norm = normalizeSourceConfig(item, idx + 1);
    if (norm) normalizedIncoming.set(norm.id, norm);
  });

  if (normalizedIncoming.size === 0) {
    return defaultCopy;
  }

  const deletedSet = new Set<string>(
    Array.isArray(raw.deletedIds)
      ? raw.deletedIds
          .map((x: any) => String(x || '').trim().toLowerCase())
          .filter(Boolean)
      : [],
  );

  const incomingVersion = Number(raw.version || 0);
  const needsSchemaMigration = incomingVersion < DEFAULT_SOURCES_REGISTRY.version;
  // Sources whose default enabled flag was intentionally migrated in v5
  const v5EnabledMigrationIds = new Set(['egydead', 'witanime']);

  // Merge built-in sources with admin overrides, respecting admin deletions (deletedIds)
  const merged: SourceConfig[] = [];
  const seenIds = new Set<string>();

  for (const base of defaultCopy.sources) {
    if (deletedSet.has(base.id)) continue;
    const override = normalizedIncoming.get(base.id);
    if (override) {
      if (needsSchemaMigration) {
        const mergedOrigins = Array.from(new Set([...base.origins, ...override.origins]));
        const nextEnabled =
          incomingVersion < 5 && v5EnabledMigrationIds.has(base.id) ? base.enabled : override.enabled;
        merged.push({
          ...override,
          ...base,
          enabled: nextEnabled,
          priority: override.priority ?? base.priority,
          origins: mergedOrigins.length > 0 ? mergedOrigins : base.origins,
          referer: base.referer || `${(mergedOrigins[0] || base.origins[0])}/`,
        });
      } else {
        const mergedOrigins = Array.from(
          new Set([...(override.origins.length > 0 ? override.origins : []), ...base.origins]),
        );
        merged.push({
          ...base,
          ...override,
          origins: mergedOrigins.length > 0 ? mergedOrigins : base.origins,
          referer: override.referer || `${(mergedOrigins[0] || base.origins[0])}/`,
        });
      }
    } else {
      merged.push(base);
    }
    seenIds.add(base.id);
  }

  // Preserve custom admin-added sources (skip retired unwanted IDs unless renamed by user)
  const retiredIds = new Set(['myseed', 'hianime', 'weebcentral', 'mangapill', 'mangafire', 'allanime', 'okanime', 'swatmanga', 'aresnovel']);
  for (const [id, custom] of normalizedIncoming.entries()) {
    if (deletedSet.has(id)) continue;
    if (retiredIds.has(id) && Number(raw.version || 0) < DEFAULT_SOURCES_REGISTRY.version) continue;
    if (!seenIds.has(id)) {
      merged.push(custom);
    }
  }

  merged.sort((a, b) => a.priority - b.priority);

  const updatedAtMs = Number(raw.updatedAtMs || 0);
  return {
    version: Math.max(DEFAULT_SOURCES_REGISTRY.version, Number(raw.version) || 1),
    updatedAtMs: Number.isFinite(updatedAtMs) && updatedAtMs > 0 ? updatedAtMs : Date.now(),
    ...(typeof raw.updatedAtIso === 'string' ? { updatedAtIso: raw.updatedAtIso } : {}),
    ...(typeof raw.updatedByEmail === 'string' ? { updatedByEmail: raw.updatedByEmail } : {}),
    deletedIds: Array.from(deletedSet),
    sources: merged,
  };
}

// =========================================================================
// RUNTIME REGISTRY STATE
// =========================================================================
let runtimeRegistry: SourcesRegistryConfig = cloneRegistry(DEFAULT_SOURCES_REGISTRY);
let lastRemoteSyncAtMs = 0;
let inFlightRemoteSync: Promise<SourcesRegistryConfig | null> | null = null;

function readInitialBrowserStorage() {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
  try {
    const raw = localStorage.getItem(SOURCES_REGISTRY_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    runtimeRegistry = normalizeSourcesRegistry(parsed);
  } catch {}
}
readInitialBrowserStorage();

export function getSourcesRegistry(): SourcesRegistryConfig {
  return runtimeRegistry;
}

export function setRuntimeSourcesRegistry(rawConfig: any, persistLocal = true): SourcesRegistryConfig {
  const prevMs = runtimeRegistry.updatedAtMs || 0;
  const next = normalizeSourcesRegistry(rawConfig);
  if (prevMs > 0 && next.updatedAtMs > 0 && next.updatedAtMs < prevMs) {
    return runtimeRegistry;
  }
  runtimeRegistry = next;

  if (persistLocal && typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(SOURCES_REGISTRY_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(
        new CustomEvent(SOURCES_REGISTRY_CHANGED_EVENT, {
          detail: { updatedAtMs: next.updatedAtMs, count: next.sources.length },
        }),
      );
    } catch {}
  }

  return runtimeRegistry;
}

export function getSourceConfig(sourceId: string): SourceConfig | undefined {
  const cleanId = String(sourceId || '').trim().toLowerCase();
  return runtimeRegistry.sources.find((s) => s.id === cleanId);
}

export function getOrderedSources(
  category?: MediaCategory,
  options?: { includeDisabled?: boolean },
): SourceConfig[] {
  return runtimeRegistry.sources
    .filter((s) => {
      if (category && s.category !== category) return false;
      if (!options?.includeDisabled && !s.enabled) return false;
      return true;
    })
    .slice()
    .sort((a, b) => a.priority - b.priority);
}

// =========================================================================
// CIRCUIT BREAKER (IN-MEMORY FAST FAILOVER)
// =========================================================================
const circuitMap = new Map<string, CircuitEntry>();

function normalizeOriginKey(origin: string): string {
  return sanitizeSourceOriginUrl(origin) || String(origin || '').trim().replace(/\/+$/, '').toLowerCase();
}

export function isOriginCircuitOpen(origin: string, now = Date.now()): boolean {
  const key = normalizeOriginKey(origin);
  if (!key) return false;
  const entry = circuitMap.get(key);
  if (!entry) return false;
  if (entry.openUntilMs > now) return true;
  if (entry.openUntilMs > 0 && entry.openUntilMs <= now) {
    // Half-open recovery window: reset failures so one fresh attempt is allowed
    entry.openUntilMs = 0;
    entry.failures = 0;
  }
  return false;
}

export function isSourceCircuitOpen(sourceId: string, now = Date.now()): boolean {
  const cfg = getSourceConfig(sourceId);
  if (!cfg || !cfg.enabled || cfg.origins.length === 0) return true;
  return cfg.origins.every((origin) => isOriginCircuitOpen(origin, now));
}

export function isSourceEnabled(sourceId: string): boolean {
  const cfg = getSourceConfig(sourceId);
  return Boolean(cfg && cfg.enabled);
}

export function recordSourceSuccess(sourceId: string, origin: string, latencyMs?: number): void {
  const key = normalizeOriginKey(origin);
  if (!key) return;
  const now = Date.now();
  const prev = circuitMap.get(key);
  const cleanLatency =
    typeof latencyMs === 'number' && Number.isFinite(latencyMs) && latencyMs > 0
      ? Math.round(latencyMs)
      : prev?.avgLatencyMs;
  const nextAvgLatency =
    prev?.avgLatencyMs && cleanLatency
      ? Math.round(prev.avgLatencyMs * 0.6 + cleanLatency * 0.4)
      : cleanLatency;

  circuitMap.set(key, {
    sourceId: sourceId || prev?.sourceId || 'unknown',
    origin: key,
    failures: 0,
    openUntilMs: 0,
    lastStatus: 200,
    lastCheckedAtMs: now,
    lastSuccessAtMs: now,
    ...(nextAvgLatency ? { avgLatencyMs: nextAvgLatency } : {}),
  });
}

export function recordSourceFailure(
  sourceId: string,
  origin: string,
  statusOrError: number | string | unknown,
): void {
  const key = normalizeOriginKey(origin);
  if (!key) return;
  const now = Date.now();

  let status = 0;
  let errText = '';
  if (typeof statusOrError === 'number') {
    status = statusOrError;
    errText = `HTTP ${statusOrError}`;
  } else if (statusOrError && typeof statusOrError === 'object') {
    const anyErr = statusOrError as any;
    status = Number(anyErr.status || anyErr.statusCode || 0) || 0;
    errText = String(anyErr.message || anyErr.name || 'Network Error').slice(0, 140);
  } else {
    errText = String(statusOrError || 'Error').slice(0, 140);
    const m = errText.match(/\b(403|429|5\d{2})\b/);
    if (m) status = Number(m[1]);
  }

  // 404/400 mean resource missing for that anime/chapter, not server-down
  if (status === 400 || status === 404) {
    return;
  }

  const prev = circuitMap.get(key);
  const isImmediateSslDead =
    status === 520 ||
    status === 521 ||
    status === 522 ||
    status === 523 ||
    status === 525 ||
    status === 526;

  const nextFailures = (prev?.failures || 0) + (isImmediateSslDead ? CIRCUIT_FAILURE_THRESHOLD : 1);
  const shouldOpen = nextFailures >= CIRCUIT_FAILURE_THRESHOLD;

  circuitMap.set(key, {
    sourceId: sourceId || prev?.sourceId || 'unknown',
    origin: key,
    failures: nextFailures,
    openUntilMs: shouldOpen ? now + CIRCUIT_OPEN_DURATION_MS : 0,
    lastError: errText || (status ? `HTTP ${status}` : 'Failure'),
    ...(status > 0 ? { lastStatus: status } : {}),
    lastCheckedAtMs: now,
    ...(prev?.lastSuccessAtMs ? { lastSuccessAtMs: prev.lastSuccessAtMs } : {}),
    ...(prev?.avgLatencyMs ? { avgLatencyMs: prev.avgLatencyMs } : {}),
  });
}

export function resetCircuitBreaker(sourceIdOrOrigin?: string): void {
  if (!sourceIdOrOrigin) {
    circuitMap.clear();
    return;
  }
  const needle = sourceIdOrOrigin.trim().toLowerCase();
  for (const [key, entry] of circuitMap.entries()) {
    if (key.toLowerCase() === needle || entry.sourceId.toLowerCase() === needle) {
      circuitMap.delete(key);
    }
  }
}

export function getCircuitSnapshot(): Record<string, CircuitEntry> {
  const now = Date.now();
  const out: Record<string, CircuitEntry> = {};
  for (const [key, entry] of circuitMap.entries()) {
    out[key] = {
      ...entry,
      openUntilMs: entry.openUntilMs > now ? entry.openUntilMs : 0,
    };
  }
  return out;
}

const REDIRECT_CACHE_STORAGE_KEY = 'otakuhub_healed_origin_redirects_v1';
const REDIRECT_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export interface DiscoveredRedirectEntry {
  sourceId: string;
  fromOrigin: string;
  toOrigin: string;
  updatedAtMs: number;
}

const discoveredRedirectMap = new Map<string, DiscoveredRedirectEntry>();
let redirectsHydrated = false;

function hydrateDiscoveredRedirectsOnce(): void {
  if (redirectsHydrated) return;
  redirectsHydrated = true;
  try {
    if (typeof localStorage === 'undefined') return;
    const raw = localStorage.getItem(REDIRECT_CACHE_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return;
    const now = Date.now();
    for (const entry of Object.values(parsed as Record<string, any>)) {
      const sid = String(entry?.sourceId || '').trim();
      const fromO = sanitizeSourceOriginUrl(String(entry?.fromOrigin || ''));
      const toO = sanitizeSourceOriginUrl(String(entry?.toOrigin || ''));
      const ts = Number(entry?.updatedAtMs || 0);
      if (sid && fromO && toO && fromO !== toO && now - ts < REDIRECT_CACHE_TTL_MS) {
        discoveredRedirectMap.set(sid, { sourceId: sid, fromOrigin: fromO, toOrigin: toO, updatedAtMs: ts });
      }
    }
  } catch {}
}

function persistDiscoveredRedirects(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const out: Record<string, DiscoveredRedirectEntry> = {};
    for (const [k, v] of discoveredRedirectMap.entries()) {
      out[k] = v;
    }
    localStorage.setItem(REDIRECT_CACHE_STORAGE_KEY, JSON.stringify(out));
  } catch {}
}

function isSafeRedirectTarget(sourceId: string, toOrigin: string): boolean {
  const lower = toOrigin.toLowerCase();
  // Never hijack a source origin to API subdomains, ad networks, or challenge hosts
  if (
    lower.includes('api.mangatuk.') ||
    lower.includes('cloudflare.') ||
    lower.includes('google.') ||
    lower.includes('facebook.') ||
    lower.includes('shorte.') ||
    lower.includes('linkvertise.') ||
    lower.includes('adf.ly') ||
    lower.includes('ouo.')
  ) {
    return false;
  }
  const cfg = getSourceConfig(sourceId);
  if (cfg && !cfg.enabled) return false;
  return /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}$/i.test(lower);
}

/**
 * Records a live HTTP 301/302 redirect discovered during normal fetches or diagnostics
 * so subsequent requests jump directly to the active mirror without waiting for an APK rebuild.
 */
export function recordResolvedOriginRedirect(
  sourceId: string,
  fromOrigin: string,
  toOrigin: string,
): void {
  hydrateDiscoveredRedirectsOnce();
  const sid = String(sourceId || '').trim().toLowerCase();
  const cleanFrom = sanitizeSourceOriginUrl(fromOrigin);
  const cleanTo = sanitizeSourceOriginUrl(toOrigin);
  if (!sid || !cleanFrom || !cleanTo || cleanFrom === cleanTo) return;
  if (!isSafeRedirectTarget(sid, cleanTo)) return;
  if (isOriginCircuitOpen(cleanTo)) return;

  const prev = discoveredRedirectMap.get(sid);
  if (prev && prev.toOrigin === cleanTo && Date.now() - prev.updatedAtMs < 60_000) {
    return;
  }
  discoveredRedirectMap.set(sid, {
    sourceId: sid,
    fromOrigin: cleanFrom,
    toOrigin: cleanTo,
    updatedAtMs: Date.now(),
  });
  persistDiscoveredRedirects();
}

export function getDiscoveredRedirectsSnapshot(): DiscoveredRedirectEntry[] {
  hydrateDiscoveredRedirectsOnce();
  const now = Date.now();
  const out: DiscoveredRedirectEntry[] = [];
  for (const [sid, entry] of discoveredRedirectMap.entries()) {
    if (now - entry.updatedAtMs > REDIRECT_CACHE_TTL_MS) {
      discoveredRedirectMap.delete(sid);
      continue;
    }
    out.push({ ...entry });
  }
  return out;
}

const CF_BLOCKED_STORAGE_KEY = 'otakuhub_cf_blocked_origins_v1';
const CF_BLOCKED_TTL_MS = 6 * 60 * 60 * 1000;
const cfBlockedOriginsMap = new Map<string, number>();
let cfBlockedHydrated = false;

function hydrateCfBlockedOnce(): void {
  if (cfBlockedHydrated) return;
  cfBlockedHydrated = true;
  try {
    if (typeof localStorage === 'undefined') return;
    const raw = localStorage.getItem(CF_BLOCKED_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    const now = Date.now();
    if (parsed && typeof parsed === 'object') {
      for (const [origin, ts] of Object.entries(parsed)) {
        const clean = sanitizeSourceOriginUrl(origin);
        const until = Number(ts || 0);
        if (clean && until > now) cfBlockedOriginsMap.set(clean, until);
      }
    }
  } catch {}
}

function persistCfBlocked(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const now = Date.now();
    const obj: Record<string, number> = {};
    for (const [origin, until] of cfBlockedOriginsMap.entries()) {
      if (until > now) obj[origin] = until;
    }
    localStorage.setItem(CF_BLOCKED_STORAGE_KEY, JSON.stringify(obj));
  } catch {}
}

/**
 * Remembers origins that returned a Cloudflare JS Challenge on-device so subsequent APK
 * requests route immediately through the Worker edge proxy instead of stalling on 403.
 */
export function markOriginCloudflareBlocked(origin: string, ttlMs = CF_BLOCKED_TTL_MS): void {
  hydrateCfBlockedOnce();
  const clean = sanitizeSourceOriginUrl(origin);
  if (!clean) return;
  cfBlockedOriginsMap.set(clean, Date.now() + Math.max(60_000, ttlMs));
  persistCfBlocked();
}

export function isOriginCloudflareBlocked(origin: string): boolean {
  hydrateCfBlockedOnce();
  const clean = sanitizeSourceOriginUrl(origin);
  if (!clean) return false;
  const until = cfBlockedOriginsMap.get(clean) || 0;
  if (until <= Date.now()) {
    if (until > 0) {
      cfBlockedOriginsMap.delete(clean);
      persistCfBlocked();
    }
    return false;
  }
  return true;
}

/**
 * Strict SSRF guard for the Worker edge proxy: allows ONLY hostnames belonging to
 * registered sources (including disabled CF sources like WitAnime/SpacePowerFan so
 * Worker can fetch them when APK hits CF 403) or verified auto-healed mirrors.
 */
export function isAllowedSourceProxyHost(hostname: string): boolean {
  const host = String(hostname || '').trim().toLowerCase().replace(/^www\./, '');
  if (!host || !host.includes('.')) return false;
  const reg = getSourcesRegistry();
  for (const src of reg.sources) {
    for (const rawOrigin of src.origins || []) {
      try {
        const h = new URL(rawOrigin).hostname.toLowerCase().replace(/^www\./, '');
        if (h === host || host.endsWith(`.${h}`)) return true;
      } catch {}
    }
  }
  for (const redir of getDiscoveredRedirectsSnapshot()) {
    try {
      const h = new URL(redir.toOrigin).hostname.toLowerCase().replace(/^www\./, '');
      if (h === host || host.endsWith(`.${h}`)) return true;
    } catch {}
  }
  return false;
}

/**
 * Returns active origins for a source in priority order.
 * Automatically promotes any live self-healed redirect origin to position #1.
 * Skips origins whose Circuit Breaker is currently OPEN unless `includeOpenCircuits: true`
 * OR when `disabled` is checked. If a source is disabled by Admin, returns [].
 */
export function getSourceOrigins(
  sourceId: string,
  options?: { includeOpenCircuits?: boolean; fallbackOrigins?: string[] },
): string[] {
  hydrateDiscoveredRedirectsOnce();
  const cfg = getSourceConfig(sourceId);
  if (cfg && !cfg.enabled) return [];

  const baseOrigins =
    cfg && cfg.origins.length > 0
      ? cfg.origins
      : (options?.fallbackOrigins || []).map(sanitizeSourceOriginUrl).filter(Boolean);

  const healed = discoveredRedirectMap.get(String(sourceId || '').trim().toLowerCase());
  const hasFreshHealed =
    healed && Date.now() - healed.updatedAtMs < REDIRECT_CACHE_TTL_MS && isSafeRedirectTarget(sourceId, healed.toOrigin);

  const candidateOrigins = hasFreshHealed
    ? [healed.toOrigin, ...baseOrigins.filter((o) => o !== healed.toOrigin)]
    : baseOrigins;

  if (options?.includeOpenCircuits) {
    return [...candidateOrigins];
  }

  const healthy = candidateOrigins.filter((origin) => !isOriginCircuitOpen(origin));
  return healthy;
}

export function getPrimarySourceOrigin(sourceId: string, fallbackOrigin = ''): string {
  const active = getSourceOrigins(sourceId, { fallbackOrigins: fallbackOrigin ? [fallbackOrigin] : [] });
  if (active.length > 0) return active[0];
  const cfg = getSourceConfig(sourceId);
  if (cfg && cfg.enabled && cfg.origins.length > 0) return cfg.origins[0];
  return sanitizeSourceOriginUrl(fallbackOrigin) || fallbackOrigin;
}

export function getSourceReferer(sourceIdOrUrl: string): string {
  const clean = String(sourceIdOrUrl || '').trim();
  const direct = getSourceConfig(clean);
  if (direct) {
    const primary = getPrimarySourceOrigin(direct.id, direct.origins[0] || '');
    return direct.referer || (primary ? `${primary}/` : '');
  }
  const lower = clean.toLowerCase();
  for (const s of runtimeRegistry.sources) {
    if (s.origins.some((o) => lower.includes(o.replace(/^https?:\/\//, '').toLowerCase()))) {
      const primary = getPrimarySourceOrigin(s.id, s.origins[0] || '');
      return s.referer || (primary ? `${primary}/` : '');
    }
  }
  const sanitized = sanitizeSourceOriginUrl(clean);
  return sanitized ? `${sanitized}/` : '';
}

// =========================================================================
// FIRESTORE PUBLIC REST SYNC (SHARED BY WORKER, NODE & CLIENT)
// =========================================================================
function decodeFirestoreRestValue(val: any): any {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return String(val.stringValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('nullValue' in val) return null;
  if ('timestampValue' in val) {
    const ms = Date.parse(String(val.timestampValue));
    return Number.isFinite(ms) ? ms : String(val.timestampValue);
  }
  if ('arrayValue' in val) {
    const arr = Array.isArray(val.arrayValue?.values) ? val.arrayValue.values : [];
    return arr.map(decodeFirestoreRestValue).filter((v: any) => v !== undefined);
  }
  if ('mapValue' in val) {
    const fields = val.mapValue?.fields || {};
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(fields)) {
      const decoded = decodeFirestoreRestValue(v);
      if (decoded !== undefined) out[k] = decoded;
    }
    return out;
  }
  return undefined;
}

export function decodeFirestoreRestDocument(docJson: any): Record<string, any> | null {
  const fields = docJson?.fields;
  if (!fields || typeof fields !== 'object') return null;
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(fields)) {
    const decoded = decodeFirestoreRestValue(v);
    if (decoded !== undefined) out[k] = decoded;
  }
  return out;
}

export async function syncSourcesRegistryFromFirestoreRest(
  projectId = DEFAULT_FIREBASE_PROJECT_ID,
  databaseId = DEFAULT_FIRESTORE_DATABASE_ID,
  options?: { forceRefresh?: boolean; ttlMs?: number; timeoutMs?: number },
): Promise<SourcesRegistryConfig | null> {
  const now = Date.now();
  const ttlMs = options?.ttlMs ?? 5 * 60 * 1000;
  if (!options?.forceRefresh && lastRemoteSyncAtMs > 0 && now - lastRemoteSyncAtMs < ttlMs) {
    return runtimeRegistry;
  }
  if (inFlightRemoteSync && !options?.forceRefresh) {
    return inFlightRemoteSync;
  }

  const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId || DEFAULT_FIREBASE_PROJECT_ID,
  )}/databases/${encodeURIComponent(databaseId || DEFAULT_FIRESTORE_DATABASE_ID)}/documents/globalSettings/sourcesRegistry`;

  inFlightRemoteSync = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options?.timeoutMs ?? 4500);
    try {
      const res = await fetch(endpoint, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (!res.ok) return null;
      const json = await res.json();
      const decoded = decodeFirestoreRestDocument(json);
      if (!decoded || !Array.isArray(decoded.sources)) return null;
      lastRemoteSyncAtMs = Date.now();
      return setRuntimeSourcesRegistry(decoded, true);
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      inFlightRemoteSync = null;
    }
  })();

  return inFlightRemoteSync;
}
