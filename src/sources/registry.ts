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
  version: 2,
  updatedAtMs: 1,
  sources: [
    // ======================== ANIME SOURCES ========================
    {
      id: 'anime4up',
      name: 'Anime4Up',
      category: 'anime',
      adapter: 'arabic_html',
      enabled: true,
      priority: 1,
      origins: ['https://animee4up.com', 'https://w1.anime4up.rest'],
      referer: 'https://animee4up.com/',
      notes: 'المصدر العربي الأساسي الأسرع للحلقات الحديثة والأنميات',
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
      id: 'egydead',
      name: 'EgyDead (مترجم ومدبلج)',
      category: 'anime',
      adapter: 'arabic_html',
      enabled: true,
      priority: 3,
      origins: ['https://tv10.egydead.live'],
      referer: 'https://tv10.egydead.live/',
      notes: 'مصدر عربي سريع للمترجم والمدبلج (Streamwish, DoodStream, VOE, Mixdrop, LuluStream)',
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
      id: 'myseed',
      name: 'MySeed TV',
      category: 'anime',
      adapter: 'arabic_html',
      enabled: true,
      priority: 5,
      origins: ['https://myseed.sbs', 'https://m.myseed.tv'],
      referer: 'https://myseed.sbs/',
      notes: 'دومين محدث myseed.sbs — سيرفرات عربية سريعة ومسلسلات كاملة',
    },
    {
      id: 'spacepowerfan',
      name: 'SpacePowerFan (مدبلج)',
      category: 'anime',
      adapter: 'arabic_html',
      enabled: true,
      priority: 4,
      origins: ['https://spacepowerfan.com'],
      referer: 'https://spacepowerfan.com/',
      dubbedOnly: true,
      notes: 'مكتبة الأنمي المدبلج (سبيستون والمدبلج العربي)',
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
      notes: 'محمي بسحابة Cloudflare — يُفضّل استخراجه مباشرة من APK',
    },
    {
      id: 'allanime',
      name: 'AllAnime (ترجمة إنجليزية)',
      category: 'anime',
      adapter: 'global_html',
      enabled: true,
      priority: 7,
      origins: ['https://api.allanime.day', 'https://allanime.day'],
      referer: 'https://allanime.to/',
      preferClientInApk: true,
      notes: 'مكتبة احتياطية عالمية بترجمة إنجليزية — تُستدعى عند انعدام السيرفرات العربية',
    },
    {
      id: 'shahiid',
      name: 'Shahiid Anime (متوقف)',
      category: 'anime',
      adapter: 'arabic_html',
      enabled: false,
      priority: 8,
      origins: ['https://shahiid-anime.net'],
      referer: 'https://shahiid-anime.net/',
      notes: 'معطّل مؤقتاً بسبب انتهاء المهلة (>9 ثوانٍ) لتسريع جلب السيرفرات',
    },
    {
      id: 'okanime',
      name: 'OkAnime (متوقف SSL)',
      category: 'anime',
      adapter: 'okanime_html',
      enabled: false,
      priority: 9,
      origins: ['https://ww3.okanime.xyz', 'https://ww4.okanime.xyz', 'https://okanime.xyz'],
      referer: 'https://ww3.okanime.xyz/',
      notes: 'معطّل مؤقتاً بسبب خطأ شهادة SSL (525)؛ فعّله عند عودة الدومين',
    },
    {
      id: 'witanime',
      name: 'WitAnime (محمي Cloudflare)',
      category: 'anime',
      adapter: 'arabic_html',
      enabled: false,
      priority: 12,
      origins: ['https://witanime.vip', 'https://witanime.xyz', 'https://witanime.cyou'],
      referer: 'https://witanime.vip/',
      preferClientInApk: true,
      notes: 'النطاق النشط witanime.vip محمي بـ Cloudflare JS Challenge — يُستخدم من APK فقط عند التفعيل',
    },
    {
      id: 'hianime',
      name: 'HiAnime (متوقف)',
      category: 'anime',
      adapter: 'global_html',
      enabled: false,
      priority: 11,
      origins: ['https://hianime.to', 'https://hianime.nz'],
      referer: 'https://hianime.to/',
      preferClientInApk: true,
      notes: 'معطّل مؤقتاً بسبب انتهاء المهلة (>9 ثوانٍ)',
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
      notes: 'أكبر مكتبة مانهوا عربية عبر الدومين الرسمي الجديد fareeqx.com',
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
      notes: 'المانجا والمانهوا العربية عبر API أزورا المباشر (azorafly.com)',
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
      notes: 'مصدر مانهوا عربي نشط ومفتوح بدون Cloudflare — يدعم ts_reader المباشر',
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
      preferClientInApk: true,
      notes: 'واجهة MangaDex العالمية الرسمية (يتم جلب الفصول العربية فقط)',
    },
    {
      id: 'weebcentral',
      name: 'WeebCentral',
      category: 'manga',
      adapter: 'global_html',
      enabled: false,
      priority: 9,
      origins: ['https://weebcentral.com'],
      referer: 'https://weebcentral.com/',
      notes: 'معطل — التطبيق يعرض الفصول العربية فقط',
    },
    {
      id: 'mangapill',
      name: 'MangaPill',
      category: 'manga',
      adapter: 'global_html',
      enabled: false,
      priority: 10,
      origins: ['https://mangapill.com'],
      referer: 'https://mangapill.com/',
      notes: 'معطل — التطبيق يعرض الفصول العربية فقط',
    },
    {
      id: 'mangafire',
      name: 'MangaFire',
      category: 'manga',
      adapter: 'global_html',
      enabled: false,
      priority: 11,
      origins: ['https://mangafire.to'],
      referer: 'https://mangafire.to/',
      notes: 'معطل — التطبيق يعرض الفصول العربية فقط',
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
    {
      id: 'swatmanga',
      name: 'SwatManga (متوقف)',
      category: 'manga',
      adapter: 'mangathemesia_wp',
      enabled: false,
      priority: 13,
      origins: ['https://swatmanga.com', 'https://mangaswat.com'],
      referer: 'https://swatmanga.com/',
      notes: 'معطّل حالياً بسبب توقف الموقع عن عرض الفصول لتسريع الجلب',
    },
    {
      id: 'aresnovel',
      name: 'AresManga / AresNovel (متوقف)',
      category: 'manga',
      adapter: 'mangathemesia_wp',
      enabled: false,
      priority: 14,
      origins: ['https://aresnovel.com'],
      referer: 'https://aresnovel.com/',
      notes: 'معطّل حالياً لأن الدومين متوقف (نطاق محجوز)',
    },
  ],
};

function cloneRegistry(cfg: SourcesRegistryConfig): SourcesRegistryConfig {
  return {
    version: cfg.version,
    updatedAtMs: cfg.updatedAtMs,
    updatedAtIso: cfg.updatedAtIso,
    updatedByEmail: cfg.updatedByEmail,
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

  // Merge built-in sources with admin overrides so newly added built-in adapters never disappear
  const merged: SourceConfig[] = [];
  const seenIds = new Set<string>();

  for (const base of defaultCopy.sources) {
    const override = normalizedIncoming.get(base.id);
    if (override) {
      merged.push({
        ...base,
        ...override,
        origins: override.origins.length > 0 ? override.origins : base.origins,
        referer: override.referer || `${(override.origins[0] || base.origins[0])}/`,
      });
    } else {
      merged.push(base);
    }
    seenIds.add(base.id);
  }

  // Preserve custom admin-added sources
  for (const [id, custom] of normalizedIncoming.entries()) {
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

/**
 * Returns active origins for a source in priority order.
 * Skips origins whose Circuit Breaker is currently OPEN unless `includeOpenCircuits: true`
 * OR when `disabled` is checked. If a source is disabled by Admin, returns [].
 */
export function getSourceOrigins(
  sourceId: string,
  options?: { includeOpenCircuits?: boolean; fallbackOrigins?: string[] },
): string[] {
  const cfg = getSourceConfig(sourceId);
  if (cfg && !cfg.enabled) return [];

  const candidateOrigins =
    cfg && cfg.origins.length > 0
      ? cfg.origins
      : (options?.fallbackOrigins || []).map(sanitizeSourceOriginUrl).filter(Boolean);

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
