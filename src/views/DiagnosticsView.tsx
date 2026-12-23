import React, { useState, useEffect, useMemo } from 'react';
import {
  Activity,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Copy,
  Check,
  RefreshCw,
  ArrowLeft,
  Settings,
  Terminal,
  Search,
  Globe,
  Layers,
  Clock,
  Trash2,
  Play,
  Sparkles,
  Bug,
  ShieldCheck,
  Cpu,
  Download,
  Server,
} from 'lucide-react';
import { db, auth } from '../firebase';
import { collection, getDocs, limit, query } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { isStaffEmail } from '../services/moderationService';
import { clientCache } from '../utils/clientCache';
import { STORE_ITEMS } from '../data/storeItems';
import { rawNativeFetch, isRunningInAPKOrExternalShell } from '../main';
import {
  clearCustomApiHostOverride,
  getConfiguredEnvApiUrl,
  getEffectivePermanentApiUrl,
  GLOBAL_API_URL_CHANGED_EVENT,
  isEphemeralCloudHost,
  resolveApiUrl,
  setCustomApiHostOverride,
} from '../utils/apiUrl';
import {
  TelemetryEvent,
  TelemetrySource,
  DiagnosticsTabKey,
  subscribeTelemetry,
  clearTelemetryEvents,
  getTelemetryEvents,
  detectDeploymentEnvironment,
  recordTelemetryError,
} from '../utils/errorTelemetry';

interface TestResult {
  id: string;
  name: string;
  category:
    | 'system'
    | 'routing'
    | 'api'
    | 'manga'
    | 'scraping'
    | 'fallback'
    | 'firebase'
    | 'ai'
    | 'store'
    | 'storage'
    | 'telemetry';
  status: 'idle' | 'running' | 'success' | 'failed' | 'warning';
  latency?: number;
  details?: string;
  desc: string;
}

interface AiAnomalyItem {
  title: string;
  severity: string;
  affectedArea: string;
  rootCause: string;
  fixSteps: string[];
}

interface AiDiagnosticReport {
  overallStatus: 'healthy' | 'degraded' | 'critical' | string;
  healthScore: number;
  summary: string;
  vercelDiagnosis: string;
  priorityAction: string;
  anomalies: AiAnomalyItem[];
  recommendedActions: string[];
  engineLabel: string;
  generatedAt: string;
}

const INITIAL_TESTS: TestResult[] = [
  {
    id: 'env',
    name: '1. بيئة التشغيل والاستضافة (Cloudflare / Node / APK)',
    category: 'system',
    status: 'idle',
    desc: 'فحص النطاق الحالي، المنصة، المتغير VITE_API_URL، الخادم المخصص، وحالة الاتصال.',
  },
  {
    id: 'vercel_trap',
    name: '2. سلامة مسارات الـ API وترويسات Edge (JSON / HTML)',
    category: 'routing',
    status: 'idle',
    desc: 'التحقق من إرجاع JSON حقيقي وعدم استبداله بصفحة HTML مع قراءة ترويسات Cloudflare (cf-placement / cf-ray).',
  },
  {
    id: 'edge_cache_probe',
    name: '3. كفاءة الكاش السحابي (Cloudflare Edge Cache HIT/MISS)',
    category: 'routing',
    status: 'idle',
    desc: 'إرسال طلبين متتاليين إلى /api/anime/top للتحقق من تفعيل X-Edge-Cache وتسارع الاستجابة.',
  },
  {
    id: 'dashboard_recent',
    name: '4. الرئيسية (/api/dashboard) وأحدث الحلقات وتطابقهما',
    category: 'api',
    status: 'idle',
    desc: 'فحص امتلاء جميع أقسام الرئيسية الـ 8 (بما فيها الأفلام والجدول) ومطابقتها مع /api/anime/recent.',
  },
  {
    id: 'anime_catalog_suite',
    name: '5. مسارات كتالوج الأنمي (Top / Season / Movies / Schedule / Dubbed)',
    category: 'api',
    status: 'idle',
    desc: 'اختبار متوازٍ لخمسة مسارات أنمي مع إظهار المصدر (AniList / Jikan / Kitsu) وزمن كل مسار.',
  },
  {
    id: 'anime_search_probe',
    name: '6. محرك بحث الأنمي (/api/anime/search)',
    category: 'api',
    status: 'idle',
    desc: 'فحص استجابة البحث المباشر عن "naruto" والتحقق من عدد النتائج وسرعتها.',
  },
  {
    id: 'details_benchmark',
    name: '7. تفاصيل الأنمي القياسية (AoT / Death Note)',
    category: 'scraping',
    status: 'idle',
    desc: 'قياس سرعة فتح صفحة تفاصيل أنمي كامل (حلقات، شخصيات، مواسم مرتبطة، توصيات، صور).',
  },
  {
    id: 'scraping_servers',
    name: '8. كشط أحدث حلقة وسيرفرات المشاهدة والتحميل',
    category: 'scraping',
    status: 'idle',
    desc: 'اختبار حي لمساري التفاصيل والسيرفرات لأحدث حلقة منشورة من المصدر.',
  },
  {
    id: 'manga_engine_suite',
    name: '9. محرك المانجا والمانهوا (Hub / Trending / Latest / Chapters / Search)',
    category: 'manga',
    status: 'idle',
    desc: 'اختبار شامل لكل مسارات المانجا والتحقق من امتلاء رفوف KR / JP / CN وسرعتها.',
  },
  {
    id: 'manga_image_proxy',
    name: '10. وكيل صور المانجا (/api/manga/image-proxy)',
    category: 'manga',
    status: 'idle',
    desc: 'التحقق من قدرة الخادم على جلب صور MangaDex بدون حظر 403 أو أخطاء CORS.',
  },
  {
    id: 'fallback_engine',
    name: '11. المصادر العالمية مباشرة من المتصفح (AniList / Jikan / Kitsu / MangaDex)',
    category: 'fallback',
    status: 'idle',
    desc: 'فحص مباشر من جهازك للتمييز بين حظر كلاودفلاير وبين مشكلة في اتصال الإنترنت لديك.',
  },
  {
    id: 'sources_health_admin',
    name: '12. صحة مصادر الكشط والقواطع (/api/system/sources-health)',
    category: 'scraping',
    status: 'idle',
    desc: 'قراءة حالة المصادر العربية الحية والقواطع المفتوحة (يتطلب حساب مشرف).',
  },
  {
    id: 'firebase_rules',
    name: '13. Firebase Auth و Firestore Rules وزمن الاستجابة',
    category: 'firebase',
    status: 'idle',
    desc: 'اختبار قراءة فعلي لـ globalNotifications وبيانات المستخدم وحالة الدومين المصرح به.',
  },
  {
    id: 'ai_engine',
    name: '14. جاهزية خادم الذكاء الاصطناعي (Gemini AI)',
    category: 'ai',
    status: 'idle',
    desc: 'التحقق من توفر GEMINI_API_KEY على الخادم ونقطة /api/ai/diagnostics/health.',
  },
  {
    id: 'cache_cron',
    name: '15. صحة الخادم والكاش والمجدول (/api/system/health)',
    category: 'system',
    status: 'idle',
    desc: 'فحص بيئة التشغيل (Cloudflare Workers أو Node.js)، وربط BACKEND_API_URL، والمهام المجدولة.',
  },
  {
    id: 'store_integrity',
    name: '16. تدقيق المتجر (التكرار، VIP، المدفوع، والتداخل)',
    category: 'store',
    status: 'idle',
    desc: 'فحص فعلي لكتالوج المتجر للتأكد من عدم وجود عناصر مكررة أو تداخل بين VIP والمدفوع أو معرفات تالفة.',
  },
  {
    id: 'legal_pwa_probe',
    name: '17. الصفحات القانونية و Service Worker والإشعارات',
    category: 'system',
    status: 'idle',
    desc: 'التحقق من عمل /privacy-policy و/terms و/account-deletion وحالة إشعارات المتصفح.',
  },
  {
    id: 'client_storage',
    name: '18. التخزين المحلي (Storage / IndexedDB) وجرد أخطاء الجلسة',
    category: 'storage',
    status: 'idle',
    desc: 'فحص localStorage وsessionStorage وIndexedDB وحصر كل الأخطاء الملتقطة في الجلسة.',
  },
];

export default function DiagnosticsView({
  onBack,
  initialTab,
}: {
  onBack: () => void;
  initialTab?: DiagnosticsTabKey;
}) {
  const { user, userRole } = useAuth();
  const [activeTab, setActiveTab] = useState<DiagnosticsTabKey>(initialTab || 'tests');
  const [customHost, setCustomHost] = useState<string>('');
  const [savedHost, setSavedHost] = useState<string>('');
  const [customRoute, setCustomRoute] = useState<string>('/api/dashboard');
  const [routeTesting, setRouteTesting] = useState(false);
  const [routeResult, setRouteResult] = useState<any>(null);
  const [testing, setTesting] = useState(false);
  const [copiedLog, setCopiedLog] = useState(false);
  const [copiedAiReport, setCopiedAiReport] = useState(false);
  const [cacheStats, setCacheStats] = useState<any>(null);
  const [cacheClearing, setCacheClearing] = useState(false);
  const [schedulerJobs, setSchedulerJobs] = useState<any[]>([]);
  const [triggeringJob, setTriggeringJob] = useState<string | null>(null);
  const [schedulerActionFeedback, setSchedulerActionFeedback] = useState<string | null>(null);

  const [telemetryEvents, setTelemetryEvents] = useState<TelemetryEvent[]>([]);
  const [errorFilter, setErrorFilter] = useState<'all' | TelemetrySource>('all');
  const [testFilter, setTestFilter] = useState<'all' | 'failed' | 'warning' | 'success'>('all');
  const [tests, setTests] = useState<TestResult[]>(INITIAL_TESTS);

  const [aiAnalyzing, setAiAnalyzing] = useState(false);
  const [aiReport, setAiReport] = useState<AiDiagnosticReport | null>(null);
  const [aiErrorMsg, setAiErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (initialTab) setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    return subscribeTelemetry(setTelemetryEvents);
  }, []);

  const envInfo = useMemo(() => detectDeploymentEnvironment(), []);

  const validEnvHost = getConfiguredEnvApiUrl() || getEffectivePermanentApiUrl();

  const isWebOrigin =
    typeof window !== 'undefined' &&
    window.location.protocol.startsWith('http') &&
    !(window.location.hostname === 'localhost' && !window.location.port);

  const defaultApiHost =
    validEnvHost || (isWebOrigin ? window.location.origin : '') || '';

  const resolveRawTargetUrl = (apiPath: string): string => {
    const cleanPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
    return resolveApiUrl(cleanPath);
  };

  useEffect(() => {
    const rawStored = localStorage.getItem('custom_api_host') || '';
    const isLegacyHost = isEphemeralCloudHost(rawStored);
    if (isLegacyHost) {
      clearCustomApiHostOverride();
    }
    const stored = (!isLegacyHost && rawStored) || defaultApiHost;
    setCustomHost(stored);
    setSavedHost(stored);
    void runAllTests();

    const onGlobalUrlChange = () => {
      const latestDefault = getEffectivePermanentApiUrl();
      setCustomHost(latestDefault);
      setSavedHost(latestDefault);
    };
    window.addEventListener(GLOBAL_API_URL_CHANGED_EVENT, onGlobalUrlChange);
    return () => window.removeEventListener(GLOBAL_API_URL_CHANGED_EVENT, onGlobalUrlChange);
  }, [defaultApiHost]);

  const updateTestStatus = (id: string, updates: Partial<TestResult>) => {
    setTests((prev) => prev.map((t) => (t.id === id ? { ...t, ...updates } : t)));
  };

  const saveCustomHostHandler = () => {
    const trimmed = customHost.trim().replace(/\/+$/, '');
    if (!trimmed || trimmed === defaultApiHost) {
      clearCustomApiHostOverride();
      setSavedHost(defaultApiHost);
    } else {
      const normalized = setCustomApiHostOverride(trimmed);
      setSavedHost(normalized || trimmed);
    }
    void runAllTests();
  };

  const resetHostHandler = () => {
    clearCustomApiHostOverride();
    const latestDefault = getEffectivePermanentApiUrl();
    setCustomHost(latestDefault);
    setSavedHost(latestDefault);
    void runAllTests();
  };

  const getAuthHeaders = async (): Promise<Record<string, string>> => {
    try {
      if (auth.currentUser) {
        const token = await auth.currentUser.getIdToken();
        if (token) {
          return { Authorization: `Bearer ${token}` };
        }
      }
    } catch {}
    return {};
  };

  const safeRawFetchJson = async (
    apiPath: string,
    init?: RequestInit,
    timeoutMs = 12000,
    allowCache = false,
  ) => {
    const targetUrl = resolveRawTargetUrl(apiPath);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const t0 = Date.now();
    try {
      const res = await rawNativeFetch(targetUrl, {
        ...(init || {}),
        cache: allowCache ? 'default' : 'no-store',
        signal: controller.signal,
      });
      const latency = Date.now() - t0;
      const contentType = res.headers.get('content-type') || '';
      const edgeCache = res.headers.get('x-edge-cache') || '';
      const hybridFallback = res.headers.get('x-hybrid-fallback') || '';
      const cfPlacement = res.headers.get('cf-placement') || '';
      const cfRay = res.headers.get('cf-ray') || '';
      const serverHeader = res.headers.get('server') || '';
      const text = await res.text();
      let json: any = null;
      let isJson = false;
      try {
        json = JSON.parse(text);
        isJson = true;
      } catch {}
      return {
        ok: res.ok,
        status: res.status,
        latency,
        contentType,
        edgeCache,
        hybridFallback,
        cfPlacement,
        cfRay,
        serverHeader,
        isHtml: contentType.includes('text/html') || text.trim().toLowerCase().startsWith('<!doctype'),
        isJson,
        json,
        rawSnippet: text.slice(0, 300),
        targetUrl,
        error: null as string | null,
      };
    } catch (err: any) {
      return {
        ok: false,
        status: 0,
        latency: Date.now() - t0,
        contentType: '',
        edgeCache: '',
        hybridFallback: '',
        cfPlacement: '',
        cfRay: '',
        serverHeader: '',
        isHtml: false,
        isJson: false,
        json: null,
        rawSnippet: '',
        targetUrl,
        error: err?.message || String(err),
      };
    } finally {
      clearTimeout(timer);
    }
  };

  const runAllTests = async (): Promise<TestResult[]> => {
    if (testing) return tests;
    setTesting(true);
    const snapshotMap = new Map<string, TestResult>();
    const setAndTrack = (id: string, updates: Partial<TestResult>) => {
      updateTestStatus(id, updates);
      const base = INITIAL_TESTS.find((t) => t.id === id)!;
      snapshotMap.set(id, { ...base, ...(snapshotMap.get(id) || {}), ...updates });
    };

    setTests(
      INITIAL_TESTS.map((t) => ({
        ...t,
        status: 'running',
        details: undefined,
        latency: undefined,
      }))
    );

    const authHeaders = await getAuthHeaders();
    const isStaffUser = Boolean(
      auth.currentUser &&
        (isStaffEmail(auth.currentUser.email) ||
          ['owner', 'admin', 'moderator'].includes(userRole || ''))
    );

    // 1. Environment Check
    const envFlags: string[] = [];
    if (envInfo.platform === 'vercel') {
      envFlags.push('⚠️ تعمل الآن على Vercel: تأكد من نشر مسارات الخادم كـ Serverless Functions أو ضبط خادم API خارجي.');
    }
    if (isRunningInAPKOrExternalShell()) {
      envFlags.push('📱 يعمل داخل غلاف APK / تطبيق خارجي.');
    }
    if (envInfo.viteApiUrlRaw.includes('your-public-deployed')) {
      envFlags.push('ℹ️ تم رصد متغير VITE_API_URL بوصف افتراضي وتم تحييده تلقائياً على الويب.');
    }
    setAndTrack('env', {
      status: envInfo.online ? (envInfo.platform === 'vercel' ? 'warning' : 'success') : 'failed',
      latency: 1,
      details: JSON.stringify(
        {
          platform: envInfo.platformLabelAr,
          origin: envInfo.origin,
          hostname: envInfo.hostname,
          https: envInfo.isHttps,
          online: envInfo.online,
          activeApiHost: savedHost || defaultApiHost || 'نفس النطاق',
          viteApiUrl: envInfo.viteApiUrlRaw || '(غير مضبوط)',
          customApiHost: envInfo.configuredCustomHost || 'افتراضي',
          notes: envFlags,
        },
        null,
        2
      ),
    });

    // 2. Raw API & Edge Routing Trap Check
    const probeGenres = await safeRawFetchJson('/api/anime/genres', undefined, 9000);
    if (probeGenres.error) {
      setAndTrack('vercel_trap', {
        status: 'failed',
        latency: probeGenres.latency,
        details: `فشل الاتصال الخام بالمسار: ${probeGenres.targetUrl}\nالخطأ: ${probeGenres.error}\nالسبب المرجح: تعذر الوصول للخادم أو حظر CORS.`,
      });
    } else if (probeGenres.isHtml) {
      setAndTrack('vercel_trap', {
        status: 'failed',
        latency: probeGenres.latency,
        details:
          `🚨 شذوذ Static SPA مكتشف!\n` +
          `المسار ${probeGenres.targetUrl} أرجع HTTP ${probeGenres.status} (${probeGenres.contentType}) كصفحة HTML بدلاً من JSON.\n` +
          `السبب: الخادم الخلفي غير مشغّل على هذه الاستضافة وتُعاد توجيه /api/* إلى index.html.`,
      });
    } else if (probeGenres.ok && probeGenres.isJson) {
      setAndTrack('vercel_trap', {
        status: 'success',
        latency: probeGenres.latency,
        details:
          `HTTP ${probeGenres.status} JSON سليم (${probeGenres.latency}ms)\n` +
          `• URL: ${probeGenres.targetUrl}\n` +
          `• Server: ${probeGenres.serverHeader || 'default'} | cf-placement: ${probeGenres.cfPlacement || 'edge (direct)'} | cf-ray: ${probeGenres.cfRay || '-'}\n` +
          `• X-Edge-Cache: ${probeGenres.edgeCache || '-'} | X-Hybrid-Fallback: ${probeGenres.hybridFallback || '0'}`,
      });
    } else {
      setAndTrack('vercel_trap', {
        status: 'failed',
        latency: probeGenres.latency,
        details: `HTTP ${probeGenres.status} (${probeGenres.contentType})\nمقتطف: ${probeGenres.rawSnippet}`,
      });
    }

    // 3. Edge Cache HIT/MISS Probe
    const c1 = await safeRawFetchJson('/api/anime/top?page=1', undefined, 10000, true);
    const c2 = await safeRawFetchJson('/api/anime/top?page=1', undefined, 8000, true);
    const hitWorking = c2.edgeCache.toUpperCase() === 'HIT' || c1.edgeCache.toUpperCase() === 'HIT';
    const topCount = Array.isArray(c2.json?.data) ? c2.json.data.length : 0;
    setAndTrack('edge_cache_probe', {
      status: !c2.ok || topCount === 0 ? 'failed' : hitWorking ? 'success' : 'warning',
      latency: c2.latency,
      details:
        `• الطلب الأول: HTTP ${c1.status} | ${c1.latency}ms | X-Edge-Cache=${c1.edgeCache || '-'} | source=${c1.json?.source || 'primary'}\n` +
        `• الطلب الثاني: HTTP ${c2.status} | ${c2.latency}ms | X-Edge-Cache=${c2.edgeCache || '-'} | عدد العناصر=${topCount}\n` +
        (hitWorking
          ? '✅ كاش Cloudflare CDN يعمل بنجاح ويسرّع الطلبات المتكررة.'
          : '⚠️ لم يُرصد ترويس X-Edge-Cache=HIT (قد يكون الخادم Node.js بدون CDN أو الاستجابة تحمل hybridFallback).'),
    });

    // 4. Dashboard vs Recent Consistency Probe
    let topRecentEpisode: { id: string; ep: string; title: string; link: string } | null = null;
    const daysList = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    const todayName = daysList[new Date().getDay()];
    const [dashRes, recentRes] = await Promise.all([
      safeRawFetchJson(`/api/dashboard?day=${todayName}&season=auto&sliderMode=best_season`, undefined, 16000),
      safeRawFetchJson('/api/anime/recent?page=1', undefined, 14000),
    ]);

    if (dashRes.error || recentRes.error || dashRes.isHtml || recentRes.isHtml) {
      setAndTrack('dashboard_recent', {
        status: 'failed',
        latency: Math.max(dashRes.latency, recentRes.latency),
        details:
          `فشل جلب بيانات الخادم المباشر:\n` +
          `• /api/dashboard => HTTP ${dashRes.status} ${dashRes.isHtml ? '(أرجع HTML بدل JSON)' : dashRes.error || ''}\n` +
          `• /api/anime/recent => HTTP ${recentRes.status} ${recentRes.isHtml ? '(أرجع HTML بدل JSON)' : recentRes.error || ''}`,
      });
    } else {
      const dashData = dashRes.json?.data || {};
      const dashRecent = Array.isArray(dashData.recentEpisodes) ? dashData.recentEpisodes : [];
      const recentList = Array.isArray(recentRes.json?.data) ? recentRes.json.data : [];

      const topDash = dashRecent[0]?.animeId?.title || dashRecent[0]?.title || '';
      const topRecent = recentList[0]?.title || '';
      const titlesMatch = Boolean(topDash && topRecent && topDash.toLowerCase() === topRecent.toLowerCase());

      if (recentList[0]) {
        topRecentEpisode = {
          id: recentList[0].animeId || 'unknown',
          ep: String(recentList[0].episodeNumber || recentList[0].episode || '1'),
          title: recentList[0].title || '',
          link: recentList[0].link || '',
        };
      }

      const missingParts: string[] = [];
      if (!dashData.top5?.length) missingParts.push('top5 فارغ');
      if (!dashRecent.length) missingParts.push('أحدث الحلقات في الرئيسية فارغة');
      if (!recentList.length) missingParts.push('/api/anime/recent فارغ');
      if (!dashData.currentSeason?.length) missingParts.push('الموسم الحالي فارغ');
      if (!dashData.movies?.length) missingParts.push('الأفلام فارغة');
      if (!dashData.topAnime?.length) missingParts.push('الأكثر تقييماً فارغ');
      if (!dashData.schedule?.length) missingParts.push('الجدول فارغ');
      if (topDash && topRecent && !titlesMatch) {
        missingParts.push(`عدم تطابق أول حلقة: (${topDash}) ≠ (${topRecent})`);
      }

      const dashRecentSrc = dashRes.json?.recentSource || 'unknown';
      const recentSrc = recentRes.json?.source || 'unknown';
      const firstEpNum = recentList[0]?.episodeNumber || recentList[0]?.episode || '-';
      const firstHost = (() => {
        try {
          const lk = String(recentList[0]?.link || '');
          return lk.startsWith('http') ? new URL(lk).hostname : lk.startsWith('/') ? 'internal-fallback' : '-';
        } catch {
          return '-';
        }
      })();
      if (recentSrc === 'kitsu-fallback' || dashRecentSrc === 'kitsu-fallback') {
        missingParts.push('أحدث الحلقات عادت من بديل Kitsu (لم يستجب المصدر العربي مؤقتاً على هذه العقدة)');
      }

      setAndTrack('dashboard_recent', {
        status: missingParts.length === 0 ? 'success' : dashData.top5?.length ? 'warning' : 'failed',
        latency: Math.max(dashRes.latency, recentRes.latency),
        details:
          `• /api/dashboard (${dashRes.latency}ms | cache=${dashRes.edgeCache || '-'} | recentSrc=${dashRecentSrc}):\n` +
          `  top5=${dashData.top5?.length || 0} | recent=${dashRecent.length} | popular=${dashData.popular?.length || 0} | season=${dashData.currentSeason?.length || 0} | schedule=${dashData.schedule?.length || 0} | movies=${dashData.movies?.length || 0} | topAnime=${dashData.topAnime?.length || 0} | dubbed=${dashData.dubbedAnime?.length || 0}\n` +
          `• /api/anime/recent (${recentRes.latency}ms | src=${recentSrc}): count=${recentList.length}\n` +
          `• الحلقة #1: ${topDash || 'لا يوجد'} ↔ ${topRecent || 'لا يوجد'} (ep ${firstEpNum} | ${firstHost})\n` +
          (missingParts.length ? `⚠️ ملاحظات: ${missingParts.join(' | ')}` : '✅ جميع أقسام الرئيسية الثمانية ممتلئة ومتطابقة.'),
      });
    }

    // 5. Anime Catalog Suite (Parallel)
    const [topR, seaR, movR, schR, dubR] = await Promise.all([
      safeRawFetchJson('/api/anime/top?page=2', undefined, 12000),
      safeRawFetchJson('/api/anime/season?season=auto', undefined, 12000),
      safeRawFetchJson('/api/anime/movies?page=1', undefined, 12000),
      safeRawFetchJson(`/api/anime/schedule?day=${todayName}`, undefined, 12000),
      safeRawFetchJson('/api/anime/dubbed?page=1', undefined, 12000),
    ]);
    const catChecks = [
      { label: 'top', r: topR },
      { label: 'season', r: seaR },
      { label: 'movies', r: movR },
      { label: 'schedule', r: schR },
      { label: 'dubbed', r: dubR },
    ];
    const catLines = catChecks.map(({ label, r }) => {
      const cnt = Array.isArray(r.json?.data) ? r.json.data.length : 0;
      const flag = r.ok && cnt > 0 && !r.json?.hybridFallback ? '✅' : '❌';
      return `${flag} ${label.padEnd(8)} HTTP ${r.status} | ${r.latency}ms | count=${cnt} | src=${r.json?.source || (r.json?.hybridFallback ? 'HYBRID_FB' : 'primary')}`;
    });
    const catOkCount = catChecks.filter(({ r }) => r.ok && Array.isArray(r.json?.data) && r.json.data.length > 0 && !r.json?.hybridFallback).length;
    setAndTrack('anime_catalog_suite', {
      status: catOkCount === catChecks.length ? 'success' : catOkCount >= 3 ? 'warning' : 'failed',
      latency: Math.max(...catChecks.map((x) => x.r.latency)),
      details: catLines.join('\n') + `\nالنتيجة: ${catOkCount}/${catChecks.length} مسارات ممتلئة`,
    });

    // 6. Anime Search Probe
    const srchRes = await safeRawFetchJson('/api/anime/search?q=naruto', undefined, 12000);
    const srchCount = Array.isArray(srchRes.json?.data) ? srchRes.json.data.length : 0;
    setAndTrack('anime_search_probe', {
      status: srchRes.ok && srchCount > 0 ? 'success' : srchRes.isHtml ? 'failed' : 'warning',
      latency: srchRes.latency,
      details:
        `HTTP ${srchRes.status} (${srchRes.latency}ms)\n` +
        `• الاستعلام: naruto | عدد النتائج: ${srchCount} | source: ${srchRes.json?.source || 'primary'}\n` +
        (srchCount > 0 ? `• أول نتيجة: ${srchRes.json.data[0]?.title || '-'}` : `⚠️ لا توجد نتائج أو خطأ: ${srchRes.error || srchRes.rawSnippet}`),
    });

    // 7. Anime Details Benchmark (AoT & Death Note)
    const [detAot, detDn, clientCharsAot] = await Promise.all([
      safeRawFetchJson('/api/anime/details/16498?title=Shingeki%20no%20Kyojin', undefined, 16000),
      safeRawFetchJson('/api/anime/details/1535?title=Death%20Note', undefined, 16000),
      fetch('https://graphql.anilist.co', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          query: 'query ($idMal: Int) { Media(idMal: $idMal, type: ANIME) { characters(perPage: 6) { nodes { id } } } }',
          variables: { idMal: 16498 },
        }),
        signal: AbortSignal.timeout(5000),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((j: any) => (Array.isArray(j?.data?.Media?.characters?.nodes) ? j.data.Media.characters.nodes.length : 0))
        .catch(() => 0),
    ]);
    const fmtDet = (label: string, r: typeof detAot) => {
      const d = r.json?.data || {};
      const eps = Array.isArray(d.episodes) ? d.episodes.length : 0;
      const official = Number(d.totalEpisodes || d.officialEpisodes || 0);
      const chars = Array.isArray(d.characters) ? d.characters.length : 0;
      const rel = Array.isArray(d.related) ? d.related.length : 0;
      const recs = Array.isArray(d.jikanRecommendations) ? d.jikanRecommendations.length : 0;
      const pics = Array.isArray(d.pictures) ? d.pictures.length : 0;
      const mark = r.ok && eps > 0 ? '✅' : '❌';
      return `${mark} ${label}: HTTP ${r.status} | ${r.latency}ms | cache=${r.edgeCache || '-'} | eps=${eps}${official ? `/${official}` : ''} | srvChars=${chars} | rel=${rel} | recs=${recs} | pics=${pics}`;
    };
    const bothDetOk = detAot.ok && detDn.ok && (detAot.json?.data?.episodes?.length || 0) > 0 && (detDn.json?.data?.episodes?.length || 0) > 0;
    const anyServerChars =
      (detAot.json?.data?.characters?.length || 0) > 0 || (detDn.json?.data?.characters?.length || 0) > 0;
    const hasMetaRelRecs =
      (detAot.json?.data?.related?.length || 0) > 0 || (detAot.json?.data?.jikanRecommendations?.length || 0) > 0;
    const charsOk = anyServerChars || clientCharsAot > 0;
    setAndTrack('details_benchmark', {
      status: !bothDetOk ? 'failed' : charsOk || hasMetaRelRecs ? 'success' : 'warning',
      latency: Math.max(detAot.latency, detDn.latency),
      details:
        `${fmtDet('Attack on Titan', detAot)}\n${fmtDet('Death Note', detDn)}\n` +
        (!anyServerChars && clientCharsAot > 0
          ? `✅ الشخصيات تعمل مباشرة من جهاز المستخدم (${clientCharsAot}+ شخصية) لتجاوز تقييد AniList لعناوين Cloudflare.`
          : !anyServerChars && hasMetaRelRecs
          ? 'ℹ️ المواسم المرتبطة والتوصيات تعمل من MAL، وتُجلب الشخصيات من جهاز المستخدم عند فتح التفاصيل.'
          : ''),
    });

    // 8. Live Latest Episode & Servers Scraping Probe
    if (!topRecentEpisode || !topRecentEpisode.id) {
      setAndTrack('scraping_servers', {
        status: probeGenres.isHtml ? 'failed' : 'warning',
        latency: 0,
        details: 'تعذر اختبار استخراج التفاصيل والسيرفرات لعدم توفر حلقة حية من مسار /api/anime/recent.',
      });
    } else {
      const detRes = await safeRawFetchJson(`/api/anime/details/${encodeURIComponent(topRecentEpisode.id)}`, undefined, 14000);
      const srvRes = await safeRawFetchJson(
        '/api/anime/servers',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: topRecentEpisode.link,
            animeId: topRecentEpisode.id,
            episodeNum: topRecentEpisode.ep,
            animeTitle: topRecentEpisode.title,
          }),
        },
        16000
      );

      const serversArr = Array.isArray(srvRes.json?.data) ? srvRes.json.data : [];
      const watchCount = serversArr.filter((s: any) => s.category !== 'download').length;
      const downloadCount = serversArr.filter((s: any) => s.category === 'download').length;

      const okScrape = detRes.ok && srvRes.ok && serversArr.length > 0;
      setAndTrack('scraping_servers', {
        status: okScrape ? 'success' : srvRes.isHtml ? 'failed' : 'warning',
        latency: detRes.latency + srvRes.latency,
        details:
          `الأنمي المختبر: ${topRecentEpisode.title} (الحلقة ${topRecentEpisode.ep})\n` +
          `• تفاصيل الأنمي: HTTP ${detRes.status} (${detRes.latency}ms) — حلقات: ${detRes.json?.data?.episodes?.length || 0}\n` +
          `• سيرفرات الحلقة: HTTP ${srvRes.status} (${srvRes.latency}ms) — مشاهدة: ${watchCount} | تحميل: ${downloadCount}\n` +
          (serversArr.length === 0 ? `⚠️ مقتطف رد السيرفرات: ${srvRes.rawSnippet || srvRes.error || 'قائمة فارغة'}` : `• أول سيرفر: ${serversArr[0]?.name || serversArr[0]?.serverName || '-'}`),
      });
    }

    // 9. Manga / Manhwa Engine Suite
    const [mHub, mTr, mLat, mCh, mSrch] = await Promise.all([
      safeRawFetchJson('/api/manga/hub', undefined, 12000),
      safeRawFetchJson('/api/manga/trending', undefined, 10000),
      safeRawFetchJson('/api/manga/latest', undefined, 10000),
      safeRawFetchJson('/api/manga/recent-chapters', undefined, 12000),
      safeRawFetchJson('/api/manga/search?q=berserk', undefined, 12000),
    ]);
    const hubData = mHub.json?.data || {};
    const mLines = [
      `${mHub.ok && !mHub.json?.hybridFallback ? '✅' : '❌'} hub: ${mHub.latency}ms | src=${mHub.json?.source || 'primary'} | tr=${hubData.trending?.length || 0} lat=${hubData.latest?.length || 0} top=${hubData.topRated?.length || 0} kr=${hubData.manhwaKr?.length || 0} jp=${hubData.mangaJp?.length || 0} cn=${hubData.manhuaCn?.length || 0} comp=${hubData.completed?.length || 0} rom=${hubData.romanceDrama?.length || 0}`,
      `${mTr.ok && (mTr.json?.data?.length || 0) > 0 ? '✅' : '❌'} trending: ${mTr.latency}ms | count=${mTr.json?.data?.length || 0}`,
      `${mLat.ok && (mLat.json?.data?.length || 0) > 0 ? '✅' : '❌'} latest: ${mLat.latency}ms | count=${mLat.json?.data?.length || 0}`,
      `${mCh.ok && (mCh.json?.data?.length || 0) > 0 ? '✅' : '❌'} recent-chapters: ${mCh.latency}ms | count=${mCh.json?.data?.length || 0}`,
      `${mSrch.ok && (mSrch.json?.data?.length || 0) > 0 ? '✅' : '❌'} search(berserk): ${mSrch.latency}ms | count=${mSrch.json?.data?.length || 0}`,
    ];
    const mOk = [mHub, mTr, mLat, mCh, mSrch].filter((r) => r.ok && !r.json?.hybridFallback).length;
    setAndTrack('manga_engine_suite', {
      status: mOk === 5 && (hubData.completed?.length || 0) > 0 ? 'success' : mOk >= 4 ? 'warning' : 'failed',
      latency: Math.max(mHub.latency, mTr.latency, mLat.latency, mCh.latency, mSrch.latency),
      details: mLines.join('\n'),
    });

    // 10. Manga Image Proxy Probe
    const samplePoster = hubData.trending?.[0]?.posterUrl || '';
    if (!samplePoster) {
      setAndTrack('manga_image_proxy', {
        status: 'warning',
        latency: 0,
        details: 'لا يوجد رابط صورة مانجا متاح لاختبار الوكيل.',
      });
    } else {
      const t0 = Date.now();
      try {
        const proxyTarget = samplePoster.startsWith('/api/')
          ? resolveRawTargetUrl(samplePoster)
          : samplePoster;
        const imgResp = await rawNativeFetch(proxyTarget, { cache: 'no-store' });
        const lat = Date.now() - t0;
        const ct = imgResp.headers.get('content-type') || '';
        const isImg = imgResp.ok && ct.startsWith('image/');
        setAndTrack('manga_image_proxy', {
          status: isImg ? 'success' : 'failed',
          latency: lat,
          details: `HTTP ${imgResp.status} (${lat}ms) | Content-Type: ${ct || '-'}\nURL: ${proxyTarget.slice(0, 140)}`,
        });
      } catch (e: any) {
        setAndTrack('manga_image_proxy', {
          status: 'failed',
          latency: Date.now() - t0,
          details: `فشل تحميل صورة المانجا عبر الوكيل: ${e?.message || e}`,
        });
      }
    }

    // 11. Direct Client-Side Upstream Providers Probe (AniList / Jikan / Kitsu / MangaDex)
    const probeDirect = async (label: string, url: string, init?: RequestInit) => {
      const ctrl = new AbortController();
      const tm = setTimeout(() => ctrl.abort(), 5000);
      const t0 = Date.now();
      try {
        const r = await rawNativeFetch(url, { ...(init || {}), signal: ctrl.signal });
        return `${r.ok ? '✅' : '⚠️'} ${label.padEnd(9)} HTTP ${r.status} (${Date.now() - t0}ms)`;
      } catch (e: any) {
        return `❌ ${label.padEnd(9)} فشل/مهلة (${Date.now() - t0}ms): ${e?.name === 'AbortError' ? 'Timeout' : e?.message || e}`;
      } finally {
        clearTimeout(tm);
      }
    };
    const tUp = Date.now();
    const [pAni, pJik, pKit, pMd] = await Promise.all([
      probeDirect('AniList', 'https://graphql.anilist.co', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ query: 'query { Page(page:1,perPage:1){ media(type:ANIME){ id } } }' }),
      }),
      probeDirect('Jikan', 'https://api.jikan.moe/v4/top/anime?limit=1'),
      probeDirect('Kitsu', 'https://kitsu.io/api/edge/anime?page[limit]=1'),
      probeDirect('MangaDex', 'https://api.mangadex.org/manga?limit=1'),
    ]);
    const directLines = [pAni, pJik, pKit, pMd];
    const directOkCount = directLines.filter((l) => l.startsWith('✅')).length;
    setAndTrack('fallback_engine', {
      status: directOkCount >= 3 ? 'success' : directOkCount >= 1 ? 'warning' : 'failed',
      latency: Date.now() - tUp,
      details:
        directLines.join('\n') +
        `\n💡 إذا عملت هنا وفشلت في الخادم، فالمشكلة حظر IP على الاستضافة (مثل Cloudflare) وليس من جهازك.`,
    });

    // 12. Admin Sources Registry Health Probe
    if (!isStaffUser || !authHeaders.Authorization) {
      setAndTrack('sources_health_admin', {
        status: 'warning',
        latency: 0,
        details: 'سجّل الدخول بحساب مشرف/مالك لفحص حالة كل مصدر عربي (anime4up, okanime, shahiid, azora, olympus...) والقواطع المفتوحة.',
      });
    } else {
      const shRes = await safeRawFetchJson('/api/system/sources-health', { headers: authHeaders }, 12000);
      if (!shRes.ok || !shRes.isJson || shRes.json?.hybridFallback) {
        setAndTrack('sources_health_admin', {
          status: 'failed',
          latency: shRes.latency,
          details: shRes.json?.hybridFallback
            ? 'المسار /api/system/sources-health غير مفعّل في موجه الخادم الحالي (hybridFallback).'
            : `HTTP ${shRes.status}: ${shRes.error || shRes.rawSnippet}`,
        });
      } else {
        const rows: any[] =
          shRes.json?.results || shRes.json?.data?.sources || shRes.json?.data?.results || shRes.json?.sources || [];
        const online = rows.filter((s) => s.ok || s.status === 'online' || s.healthy || s.reachable).length;
        const lines = rows.slice(0, 14).map((s) => {
          const ok = s.ok || s.status === 'online' || s.healthy || s.reachable;
          const label = s.id || s.sourceId || s.name || 'source';
          const statusTxt = s.status || (ok ? 'online' : 'unreachable');
          const lat = s.latencyMs ?? s.latency;
          return `${ok ? '✅' : '❌'} ${label}: ${statusTxt} ${lat ? `(${lat}ms)` : ''} ${s.circuitOpen ? '[CIRCUIT OPEN]' : ''}`;
        });
        setAndTrack('sources_health_admin', {
          status: rows.length === 0 ? 'warning' : online === rows.length ? 'success' : online > 0 ? 'warning' : 'failed',
          latency: shRes.latency,
          details: `المصادر المتصلة: ${online}/${rows.length}\n${lines.join('\n')}`,
        });
      }
    }

    // 13. Real Firebase Firestore & Auth Probe
    try {
      const t0 = Date.now();
      const snap = await getDocs(query(collection(db, 'globalNotifications'), limit(1)));
      const latency = Date.now() - t0;
      let userRuleNote = 'المستخدم غير مسجل الدخول حالياً (تم فحص القراءة العامة فقط).';
      let ruleWarning = false;

      if (auth.currentUser) {
        try {
          await getDocs(query(collection(db, 'users', auth.currentUser.uid, 'animeEntries'), limit(1)));
          userRuleNote = `✅ قراءة مجموعة المستخدم الخاصة ناجحة (UID: ${auth.currentUser.uid}).`;
        } catch (ruleErr: any) {
          ruleWarning = true;
          userRuleNote = `⚠️ خطأ صلاحيات في مجموعة المستخدم: ${ruleErr?.code || ruleErr?.message}`;
        }
      }

      setAndTrack('firebase_rules', {
        status: ruleWarning ? 'warning' : 'success',
        latency,
        details:
          `Project ID: ${db?.app?.options?.projectId}\n` +
          `Auth Domain: ${auth?.app?.options?.authDomain}\n` +
          `Current Host: ${typeof window !== 'undefined' ? window.location.hostname : '-'}\n` +
          `Auth User: ${auth.currentUser?.email || auth.currentUser?.uid || 'زائر'} (Role: ${userRole || 'guest'})\n` +
          `قراءة globalNotifications: ناجحة (${snap.docs.length} سجل في ${latency}ms)\n` +
          `${userRuleNote}\n` +
          `💡 تأكد من وجود "${typeof window !== 'undefined' ? window.location.hostname : ''}" في Firebase → Auth → Authorized Domains.`,
      });
    } catch (e: any) {
      recordTelemetryError({
        source: 'firestore',
        severity: 'error',
        title: 'فشل فحص Firestore في التشخيص',
        message: e?.message || String(e),
      });
      setAndTrack('firebase_rules', {
        status: 'failed',
        latency: 0,
        details: `فشل الاتصال أو الصلاحيات في Firestore:\nالكود: ${e?.code || 'unknown'}\nالرسالة: ${e?.message || String(e)}`,
      });
    }

    // 14. Server-Side Gemini AI Readiness Probe
    const aiHealth = await safeRawFetchJson('/api/ai/diagnostics/health', undefined, 8000);
    if (aiHealth.ok && aiHealth.isJson && aiHealth.json?.data) {
      const configured = Boolean(aiHealth.json.data.aiConfigured);
      setAndTrack('ai_engine', {
        status: configured ? 'success' : 'warning',
        latency: aiHealth.latency,
        details:
          `محرك التحليل: ${aiHealth.json.data.model}\n` +
          `توفر GEMINI_API_KEY على الخادم: ${configured ? 'نعم (مفعل)' : 'لا — مفقود في متغيرات البيئة!'}\n` +
          `بيئة التشغيل الخلفية: ${aiHealth.json.data.runtime} (${aiHealth.json.data.nodeVersion || 'edge'})`,
      });
    } else {
      setAndTrack('ai_engine', {
        status: aiHealth.status === 404 || aiHealth.json?.hybridFallback ? 'warning' : 'failed',
        latency: aiHealth.latency,
        details:
          `نقطة /api/ai/diagnostics/health غير متاحة أو مفقودة على هذه الاستضافة:\n` +
          `HTTP ${aiHealth.status} ${aiHealth.isHtml ? '(HTML)' : aiHealth.json?.hybridFallback ? '(Cloudflare Edge — استخدم POST /api/ai/chat)' : aiHealth.error || aiHealth.rawSnippet}`,
      });
    }

    // 15. System Health / Cache / Scheduler Probe (supports both Node wrapped & Cloudflare flat payloads)
    const healthRes = await safeRawFetchJson('/api/system/health', undefined, 8000);
    const hPayload = healthRes.json?.data || healthRes.json || {};
    const isCfWorker = hPayload.runtime === 'cloudflare-workers';

    if (healthRes.ok && healthRes.isJson) {
      setCacheStats(hPayload.cache || null);
      setSchedulerJobs(hPayload.scheduler?.jobs || []);
    }

    let adminAuthNote = '';
    let adminAuthFailed = false;
    if (isStaffUser && authHeaders.Authorization) {
      const [cacheRes, schedRes] = await Promise.all([
        safeRawFetchJson('/api/cache/stats', { headers: authHeaders }, 8000),
        safeRawFetchJson('/api/scheduler/status', { headers: authHeaders }, 8000),
      ]);
      if (cacheRes.ok && cacheRes.isJson) setCacheStats(cacheRes.json.data?.stats || null);
      if (schedRes.ok && schedRes.isJson) setSchedulerJobs(schedRes.json.data?.jobs || []);
      if (!cacheRes.ok || !schedRes.ok) {
        adminAuthFailed = true;
        adminAuthNote = `\n⚠️ تعذر التحقق الإداري: /api/cache/stats=${cacheRes.status} | /api/scheduler/status=${schedRes.status}`;
      } else {
        adminAuthNote = `\n🔐 توثيق الإدارة (Bearer Token): مفعل وصالح (${cacheRes.status})`;
      }
    } else {
      adminAuthNote = '\nℹ️ مسارات إدارة الكاش والمجدول محمية لحسابات الإدارة فقط.';
    }

    if (!healthRes.ok || healthRes.isHtml) {
      setAndTrack('cache_cron', {
        status: 'failed',
        latency: healthRes.latency,
        details: `تعذر فحص /api/system/health => HTTP ${healthRes.status} ${healthRes.isHtml ? '(HTML)' : healthRes.error || ''}`,
      });
    } else {
      const c = hPayload.cache;
      const sc = hPayload.scheduler;
      setAndTrack('cache_cron', {
        status: adminAuthFailed ? 'warning' : 'success',
        latency: healthRes.latency,
        details:
          `• الحالة: ${hPayload.status || (hPayload.ok ? 'healthy' : 'unknown')} | البيئة: ${hPayload.runtime || 'node'}\n` +
          (isCfWorker
            ? `• Cloudflare Workers: hasBackendProxy=${Boolean(hPayload.hasBackendProxy)} | publicUrl=${hPayload.publicUrl || '-'}\n` +
              `• الكاش: Cloudflare CDN Edge Cache (يُفحص في الاختبار #3)`
            : `• الكاش: مفاتيح=${c?.keysCount ?? 0} | إصابات SWR=${c?.staleHits ?? 0} | الدقة=${c?.hitRatioPercent ?? 0}%\n• المهام المجدولة: ${sc?.totalJobs ?? 0}`) +
          adminAuthNote,
      });
    }

    // 16. Store Catalog Integrity Audit
    try {
      const idCounts = new Map<string, number>();
      let vipCount = 0;
      let paidCount = 0;
      let bothCount = 0;
      let paidWithCoinPrice = 0;
      let missingAsset = 0;
      for (const item of STORE_ITEMS) {
        idCounts.set(item.id, (idCounts.get(item.id) || 0) + 1);
        const isVip = Boolean(item.vipOnly);
        const isPaid = Boolean(item.realPriceLabel);
        if (isVip) vipCount++;
        if (isPaid) paidCount++;
        if (isVip && isPaid) bothCount++;
        if (isPaid && Number(item.price || 0) > 0) paidWithCoinPrice++;
        if ((item.type === 'avatar' || item.type === 'banner') && !item.img) missingAsset++;
      }
      const dupes = [...idCounts.entries()].filter(([, n]) => n > 1).map(([id]) => id);
      const okStore = dupes.length === 0 && bothCount === 0 && paidWithCoinPrice === 0 && missingAsset === 0;
      setAndTrack('store_integrity', {
        status: okStore ? 'success' : 'failed',
        latency: 2,
        details:
          `• إجمالي العناصر: ${STORE_ITEMS.length}\n` +
          `• VIP فقط: ${vipCount} | شراء مادي فقط: ${paidCount}\n` +
          `• معرفات مكررة: ${dupes.length}${dupes.length ? ` (${dupes.slice(0, 5).join(', ')})` : ''}\n` +
          `• تداخل VIP + مدفوع: ${bothCount} | مدفوع بسعر كوينز: ${paidWithCoinPrice} | صور ناقصة: ${missingAsset}`,
      });
    } catch (e: any) {
      setAndTrack('store_integrity', {
        status: 'failed',
        latency: 0,
        details: `خطأ في تدقيق المتجر: ${e?.message || e}`,
      });
    }

    // 17. Legal Pages, Service Worker & Notifications Check
    const [pPriv, pTerms, pDel] = await Promise.all([
      safeRawFetchJson('/privacy-policy', undefined, 8000),
      safeRawFetchJson('/terms', undefined, 8000),
      safeRawFetchJson('/account-deletion', undefined, 8000),
    ]);
    const swSupport = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
    const notifPerm = typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';
    const legalOk = pPriv.status === 200 && pTerms.status === 200 && pDel.status === 200;
    setAndTrack('legal_pwa_probe', {
      status: legalOk ? 'success' : 'warning',
      latency: Math.max(pPriv.latency, pTerms.latency, pDel.latency),
      details:
        `• /privacy-policy: HTTP ${pPriv.status} (${pPriv.latency}ms)\n` +
        `• /terms: HTTP ${pTerms.status} (${pTerms.latency}ms)\n` +
        `• /account-deletion: HTTP ${pDel.status} (${pDel.latency}ms)\n` +
        `• Service Worker: ${swSupport ? 'مدعوم' : 'غير مدعوم'} | إذن الإشعارات: ${notifPerm}`,
    });

    // 18. Browser Storage & Telemetry Errors Audit
    try {
      localStorage.setItem('__diag_probe', '1');
      localStorage.removeItem('__diag_probe');
      sessionStorage.setItem('__diag_probe', '1');
      sessionStorage.removeItem('__diag_probe');
      const clientStats = clientCache.getStats();
      const latestTelemetry = getTelemetryEvents();
      const criticalErrs = latestTelemetry.filter((e) => e.severity === 'error').length;
      setAndTrack('client_storage', {
        status: criticalErrs > 0 ? 'warning' : 'success',
        latency: 2,
        details:
          `• localStorage & sessionStorage: يعملان | IndexedDB: ${typeof indexedDB !== 'undefined' ? 'متاح' : 'غير متاح'}\n` +
          `• كاش الذاكرة L1: ${clientStats.memoryItemsCount} عنصر | مفاتيح التخزين المحلي: ${clientStats.localStorageKeysCount}\n` +
          `• أخطاء الجلسة الملتقطة: ${latestTelemetry.length} (حرجة: ${criticalErrs} | تحذيرات: ${latestTelemetry.filter((e) => e.severity === 'warning').length})`,
      });
    } catch (e: any) {
      setAndTrack('client_storage', {
        status: 'failed',
        latency: 0,
        details: `مشكلة في التخزين المحلي للمتصفح: ${e?.message || e}`,
      });
    }

    setTesting(false);
    return INITIAL_TESTS.map((base) => snapshotMap.get(base.id) || base);
  };

  const buildLocalFallbackAnalysis = (currentTests: TestResult[]): AiDiagnosticReport => {
    const failedTests = currentTests.filter((t) => t.status === 'failed');
    const warningTests = currentTests.filter((t) => t.status === 'warning');
    const anomalies: AiAnomalyItem[] = [];

    const htmlTrap = currentTests.find((t) => t.id === 'vercel_trap' && t.details?.includes('HTML'));
    if (htmlTrap || envInfo.platform === 'vercel') {
      anomalies.push({
        title: 'نشر الواجهة فقط على Vercel دون مسارات الخادم (API Routes)',
        severity: htmlTrap ? 'critical' : 'warning',
        affectedArea: 'Vercel Routing / Express Backend',
        rootCause:
          'تستضيف Vercel ملفات Vite الثابتة (dist/) وتعيد توجيه طلبات /api/* إلى index.html (أو 404) لأن server.ts لا يعمل تلقائياً كخادم دائم على Vercel.',
        fixSteps: [
          'إما ربط التطبيق بخادم Node/Express خارجي يدعم CORS عبر custom_api_host في أدوات التشخيص،',
          'أو إضافة Vercel Serverless Function في مجلد api/ مع ملف vercel.json لتمرير /api/* إلى دالة الخادم.',
        ],
      });
    }

    const aiProbe = currentTests.find((t) => t.id === 'ai_engine');
    if (aiProbe && (aiProbe.status === 'failed' || aiProbe.details?.includes('مفقود'))) {
      anomalies.push({
        title: 'تعطل أو غياب مفتاح الذكاء الاصطناعي GEMINI_API_KEY',
        severity: 'warning',
        affectedArea: 'Server-Side Gemini AI',
        rootCause: 'المتغير GEMINI_API_KEY غير مضبوط في إعدادات المتغيرات/الأسرار على الاستضافة.',
        fixSteps: [
          envInfo.platform === 'vercel'
            ? 'أضف GEMINI_API_KEY في لوحة تحكم Vercel تحت Settings > Environment Variables ثم أعد النشر.'
            : 'أضف GEMINI_API_KEY كسر (Secret) في لوحة Cloudflare Workers تحت Settings > Variables and Secrets ثم أعد النشر.',
        ],
      });
    }

    for (const ft of failedTests) {
      if (ft.id === 'vercel_trap' && htmlTrap) continue;
      anomalies.push({
        title: `فشل اختبار: ${ft.name}`,
        severity: 'critical',
        affectedArea: ft.category,
        rootCause: ft.details || ft.desc,
        fixSteps: ['راجع تفاصيل الاختبار وسجل الأخطاء لمعالجة الخطأ الموضح.'],
      });
    }

    if (telemetryEvents.length > 0 && anomalies.length === 0) {
      anomalies.push({
        title: `وجود ${telemetryEvents.length} خطأ/تحذير مسجل أثناء التصفح`,
        severity: 'warning',
        affectedArea: 'Runtime / Telemetry',
        rootCause: telemetryEvents[0].message,
        fixSteps: ['افتح تبويب سجل الأخطاء الموجه لفحص الرسالة والمسار الكاملين.'],
      });
    }

    const score = Math.max(
      10,
      100 - failedTests.length * 18 - warningTests.length * 7 - Math.min(20, telemetryEvents.length * 2)
    );

    return {
      overallStatus: score >= 80 ? 'healthy' : score >= 50 ? 'degraded' : 'critical',
      healthScore: score,
      summary:
        anomalies.length === 0
          ? 'جميع الفحوصات الأساسية تعمل بشكل مستقر دون شذوذ ظاهر.'
          : `تم رصد ${failedTests.length} اختباراً فاشلاً و ${warningTests.length} تنبيهاً و ${telemetryEvents.length} حدث خطأ في الجلسة.`,
      vercelDiagnosis:
        htmlTrap
          ? 'على هذا النطاق تعيد مسارات /api/* صفحة HTML بدل JSON مما يثبت أن خادم Node الخلفي غير متصل بهذه الواجهة.'
          : envInfo.platform === 'vercel'
          ? 'التطبيق يعمل على Vercel؛ تأكد من إضافة نطاق Vercel إلى Firebase Authorized Domains وضبط متغيرات البيئة.'
          : 'البيئة الحالية تعمل بخادم API متصل بنجاح.',
      priorityAction:
        anomalies[0]?.fixSteps[0] || 'راقب سجل الأخطاء أثناء استخدام التطبيق وأعد الفحص إذا ظهر خلل.',
      anomalies,
      recommendedActions: [
        'التأكد من إرجاع JSON سليم من كافة مسارات /api/*',
        'إضافة نطاق الاستضافة الخارجي إلى Firebase Authentication Authorized Domains',
        'تصدير التقرير الكامل ومراجعة الأخطاء الحرجة أولاً',
      ],
      engineLabel: 'التحليل الآلي المحلي (تعذر الوصول لنقطة Gemini AI)',
      generatedAt: new Date().toLocaleString('ar-EG'),
    };
  };

  const runAiAnalysis = async () => {
    if (aiAnalyzing) return;
    setAiAnalyzing(true);
    setAiErrorMsg(null);
    setActiveTab('ai-report');

    let latestTestsForFallback = tests;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    try {
      const latestTests = tests.some((t) => t.status === 'idle') ? await runAllTests() : tests;
      latestTestsForFallback = latestTests;
      const liveTelemetry = getTelemetryEvents();

      const controller = new AbortController();
      timeoutId = setTimeout(() => controller.abort(), 28000);

      const targetUrl = resolveRawTargetUrl('/api/ai/analyze-diagnostics');
      const res = await rawNativeFetch(targetUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          environment: envInfo,
          tests: latestTests,
          telemetryErrors: liveTelemetry,
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const json = await res.json();
        if (json?.success && json.data) {
          const rawData = json.data;
          const normStatus = (() => {
            const s = String(rawData.overallStatus || '').toLowerCase();
            if (s === 'healthy' || s.includes('سليم')) return 'healthy';
            if (s === 'critical' || s.includes('حرج')) return 'critical';
            return 'degraded';
          })() as 'healthy' | 'degraded' | 'critical';
          const normAnomalies = Array.isArray(rawData.anomalies)
            ? rawData.anomalies.map((a: any) => {
                const sv = String(a?.severity || '').toLowerCase();
                const severity =
                  sv === 'critical' || sv.includes('حرج')
                    ? 'critical'
                    : sv === 'info' || sv.includes('منخفض') || sv.includes('معلومة')
                    ? 'info'
                    : 'warning';
                return { ...a, severity };
              })
            : [];
          setAiReport({
            ...rawData,
            overallStatus: normStatus,
            anomalies: normAnomalies,
            engineLabel: `Gemini AI (${json.engine || 'gemini-3.5-flash-lite'})`,
            generatedAt: new Date().toLocaleString('ar-EG'),
          });
          return;
        }
      }

      let serverMsg = `HTTP ${res.status}`;
      try {
        const errJson = await res.json();
        if (errJson?.message) serverMsg = errJson.message;
      } catch {}

      setAiErrorMsg(`تعذر التحليل السحابي عبر Gemini (${serverMsg}) — تم توليد تحليل آلي محلي بديل.`);
      setAiReport(buildLocalFallbackAnalysis(latestTests));
    } catch (err: any) {
      const msg = err?.name === 'AbortError' ? 'انتهت مهلة انتظار الخادم (28 ثانية)' : err?.message || String(err);
      setAiErrorMsg(`فشل الاتصال بمحرك الذكاء الاصطناعي (${msg}) — تم توليد تحليل آلي محلي.`);
      setAiReport(buildLocalFallbackAnalysis(latestTestsForFallback));
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
      setAiAnalyzing(false);
    }
  };

  const handleClearCache = async () => {
    setCacheClearing(true);
    setSchedulerActionFeedback(null);
    try {
      clientCache.clear();
      try {
        sessionStorage.clear();
      } catch {}
      const authHeaders = await getAuthHeaders();
      if (!authHeaders.Authorization) {
        setSchedulerActionFeedback('ℹ️ تم تفريغ كاش المتصفح المحلي (تفريغ كاش الخادم يتطلب تسجيل الدخول كمشرف).');
        return;
      }
      const res = await rawNativeFetch(resolveRawTargetUrl('/api/cache/clear'), {
        method: 'POST',
        headers: authHeaders,
      });
      if (res.ok) {
        setCacheStats((prev: any) => (prev ? { ...prev, keysCount: 0, hits: 0, misses: 0 } : null));
        setSchedulerActionFeedback('✅ تم تفريغ كاش المتصفح والخادم بنجاح.');
        void runAllTests();
      } else {
        const errJson = await res.json().catch(() => ({}));
        setSchedulerActionFeedback(`⚠️ تم تفريغ كاش المتصفح، ولكن الخادم ردّ (${res.status}): ${errJson?.message || 'صلاحية مشرف مطلوبة'}`);
      }
    } catch (e: any) {
      setSchedulerActionFeedback(`❌ فشل تفريغ الكاش: ${e?.message || e}`);
    } finally {
      setCacheClearing(false);
    }
  };

  const handleTriggerJob = async (jobId: string) => {
    setTriggeringJob(jobId);
    setSchedulerActionFeedback(null);
    try {
      const authHeaders = await getAuthHeaders();
      if (!authHeaders.Authorization) {
        setSchedulerActionFeedback('⚠️ تشغيل مهام الخادم يتطلب تسجيل الدخول بحساب مشرف/مدير.');
        return;
      }
      const res = await rawNativeFetch(resolveRawTargetUrl(`/api/scheduler/run/${jobId}`), {
        method: 'POST',
        headers: authHeaders,
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        setSchedulerActionFeedback(`✅ ${json.message} (${json.durationMs || 0}ms)`);
        const statusRes = await rawNativeFetch(resolveRawTargetUrl('/api/system/health'));
        if (statusRes.ok) {
          const statusJson = await statusRes.json();
          setSchedulerJobs(statusJson.data?.scheduler?.jobs || []);
        }
      } else {
        setSchedulerActionFeedback(`❌ فشل (${res.status}): ${json.message || 'غير مصرح'}`);
      }
    } catch (e: any) {
      setSchedulerActionFeedback(`❌ خطأ: ${e.message}`);
    } finally {
      setTriggeringJob(null);
      setTimeout(() => setSchedulerActionFeedback(null), 6000);
    }
  };

  const testSingleRoute = async () => {
    if (routeTesting || !customRoute.trim()) return;
    setRouteTesting(true);
    setRouteResult(null);

    const route = customRoute.trim().startsWith('/') ? customRoute.trim() : `/${customRoute.trim()}`;
    const targetUrl = route.startsWith('/api') ? resolveRawTargetUrl(route) : route;
    const t0 = Date.now();
    try {
      const response = await rawNativeFetch(targetUrl, { cache: 'no-store' });
      const latency = Date.now() - t0;
      const headersObj: Record<string, string> = {};
      response.headers.forEach((v, k) => {
        headersObj[k] = v;
      });
      let body = await response.text();
      let isJson = false;
      try {
        const parsed = JSON.parse(body);
        body = JSON.stringify(parsed, null, 2);
        isJson = true;
      } catch {
        body = body.slice(0, 1500);
      }

      setRouteResult({
        success: response.ok && isJson,
        targetUrl,
        status: response.status,
        statusText: response.statusText,
        latency,
        headers: headersObj,
        isJson,
        body,
      });
    } catch (err: any) {
      setRouteResult({
        success: false,
        targetUrl,
        latency: Date.now() - t0,
        error: err.message || String(err),
        tip: 'تحقق من توفر الخادم أو سياسات CORS.',
      });
    } finally {
      setRouteTesting(false);
    }
  };

  const generateDiagnosticReport = () => {
    let report = `====================================================\n`;
    report += `📱 تقرير الفحص الشامل والأخطاء - اوتاكو MOD\n`;
    report += `الوقت: ${new Date().toLocaleString('ar-EG')}\n`;
    report += `البيئة: ${envInfo.platformLabelAr} (${envInfo.origin})\n`;
    report += `====================================================\n\n`;

    report += `🔍 [1] نتائج الاختبارات (${tests.length}):\n`;
    tests.forEach((t, i) => {
      const symbol =
        t.status === 'success'
          ? '✅'
          : t.status === 'failed'
          ? '❌'
          : t.status === 'warning'
          ? '⚠️'
          : '⏳';
      report += `${i + 1}. ${symbol} ${t.name} (${t.latency ?? 0}ms)\n`;
      if (t.details) report += `   ${t.details.replace(/\n/g, '\n   ')}\n`;
    });

    report += `\n🐞 [2] الأخطاء المسجلة في الجلسة (${telemetryEvents.length}):\n`;
    telemetryEvents.forEach((e, i) => {
      report += `${i + 1}. [${e.source}/${e.severity}] ${e.title} (x${e.count}): ${e.message}\n`;
      if (e.url) report += `   URL: ${e.url}\n`;
    });

    if (aiReport) {
      report += `\n🤖 [3] تقرير تحليل الشذوذ (${aiReport.engineLabel}):\n`;
      report += `نسبة الصحة: ${aiReport.healthScore}% | الحالة: ${aiReport.overallStatus}\n`;
      report += `الملخص: ${aiReport.summary}\n`;
      report += `تشخيص الاستضافة (${envInfo.platformLabelAr}): ${aiReport.vercelDiagnosis}\n`;
      report += `الإجراء الأهم: ${aiReport.priorityAction}\n`;
      aiReport.anomalies.forEach((a, idx) => {
        report += `- شذوذ ${idx + 1} [${a.severity}]: ${a.title}\n  السبب: ${a.rootCause}\n  الحل: ${a.fixSteps.join(' | ')}\n`;
      });
    }

    return report;
  };

  const copyTextSafely = async (text: string): Promise<boolean> => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {}
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      ta.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  };

  const formatAiReportText = (r: AiDiagnosticReport): string => {
    let text = `🤖 تقرير تحليل الشذوذ (${r.engineLabel})\n`;
    text += `الوقت: ${r.generatedAt}\n`;
    text += `نسبة الصحة: ${r.healthScore}% | الحالة: ${r.overallStatus}\n`;
    text += `الملخص: ${r.summary}\n`;
    text += `تشخيص الاستضافة (${envInfo.platformLabelAr}): ${r.vercelDiagnosis}\n`;
    text += `الإجراء الأهم: ${r.priorityAction}\n`;
    if (r.anomalies.length > 0) {
      text += `\nالشذوذات المكتشفة (${r.anomalies.length}):\n`;
      r.anomalies.forEach((a, idx) => {
        text += `${idx + 1}. [${a.severity}] ${a.title}\n   السبب: ${a.rootCause}\n   الحل: ${a.fixSteps.join(' | ')}\n`;
      });
    }
    if (r.recommendedActions?.length > 0) {
      text += `\nتوصيات إضافية:\n- ${r.recommendedActions.join('\n- ')}\n`;
    }
    return text;
  };

  const handleCopyLog = async () => {
    const ok = await copyTextSafely(generateDiagnosticReport());
    if (ok) {
      setCopiedLog(true);
      setTimeout(() => setCopiedLog(false), 2000);
    }
  };

  const handleCopyAiReport = async () => {
    if (!aiReport) return;
    const ok = await copyTextSafely(formatAiReportText(aiReport));
    if (ok) {
      setCopiedAiReport(true);
      setTimeout(() => setCopiedAiReport(false), 2000);
    }
  };

  const handleDownloadJsonReport = () => {
    const payload = {
      generatedAt: new Date().toISOString(),
      environment: envInfo,
      tests,
      telemetryEvents,
      aiReport,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `otaku-diagnostics-${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const filteredEvents = useMemo(() => {
    if (errorFilter === 'all') return telemetryEvents;
    return telemetryEvents.filter((e) => e.source === errorFilter);
  }, [telemetryEvents, errorFilter]);

  const counts = useMemo(() => {
    return {
      success: tests.filter((t) => t.status === 'success').length,
      warning: tests.filter((t) => t.status === 'warning').length,
      failed: tests.filter((t) => t.status === 'failed').length,
      errors: telemetryEvents.filter((e) => e.severity === 'error').length,
    };
  }, [tests, telemetryEvents]);

  return (
    <div
      className="pb-24 pt-4 px-4 max-w-5xl mx-auto font-sans text-right min-h-screen bg-zinc-950 text-zinc-100"
      dir="rtl"
      id="diagnostics_panel_parent"
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between border-b border-zinc-900 pb-4 mb-5">
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 text-zinc-300 hover:text-white transition bg-zinc-900 border border-zinc-800 py-1.5 px-3 rounded-xl text-xs cursor-pointer"
        >
          <ArrowLeft size={14} />
          <span>الرجوع</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            onClick={handleCopyLog}
            className="flex items-center gap-1.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-800 py-1.5 px-3 rounded-xl text-xs font-bold cursor-pointer"
          >
            <Copy size={13} className={copiedLog ? 'text-emerald-400' : 'text-zinc-400'} />
            <span>{copiedLog ? 'تم النسخ' : 'نسخ التقرير'}</span>
          </button>
          <button
            onClick={handleDownloadJsonReport}
            className="flex items-center gap-1.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-800 py-1.5 px-3 rounded-xl text-xs font-bold cursor-pointer"
          >
            <Download size={13} className="text-zinc-400" />
            <span>JSON</span>
          </button>
        </div>
      </div>

      {/* Hero Summary Card */}
      <div className="bg-gradient-to-l from-rose-950/25 via-zinc-900 to-zinc-900 border border-zinc-800 p-5 rounded-2xl mb-5 shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400 shrink-0">
              <Activity size={24} className={testing ? 'animate-pulse' : ''} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-black text-white">
                  مركز رصد الأخطاء وتشخيص الشذوذ بالذكاء الاصطناعي
                </h1>
                <span className="text-[10px] font-bold bg-zinc-800 text-zinc-300 border border-zinc-700 px-2 py-0.5 rounded-full">
                  {envInfo.platformLabelAr}
                </span>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed mt-1">
                تُوجّه جميع أخطاء الواجهة والشبكة وFirestore تلقائياً إلى هذه الشاشة، مع فحوصات حقيقية متعددة الطبقات وتقرير ذكاء اصطناعي لكشف مشاكل Vercel والخادم.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              onClick={() => void runAllTests()}
              disabled={testing}
              className="flex items-center gap-1.5 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold py-2.5 px-3.5 rounded-xl border border-zinc-700 transition cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={14} className={testing ? 'animate-spin text-rose-400' : ''} />
              <span>{testing ? 'جاري الفحص...' : 'تشغيل كل الاختبارات'}</span>
            </button>
            <button
              onClick={() => void runAiAnalysis()}
              disabled={aiAnalyzing}
              className="flex items-center gap-1.5 bg-gradient-to-r from-rose-600 to-purple-600 hover:from-rose-500 hover:to-purple-500 text-white text-xs font-black py-2.5 px-4 rounded-xl shadow-lg transition cursor-pointer disabled:opacity-50"
            >
              <Sparkles size={14} className={aiAnalyzing ? 'animate-spin' : ''} />
              <span>{aiAnalyzing ? 'جاري التحليل...' : 'تحليل وتوليد تقرير AI'}</span>
            </button>
          </div>
        </div>

        {/* Status Metrics Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-4 pt-4 border-t border-white/5 text-center">
          <div className="bg-zinc-950/80 border border-zinc-800 rounded-xl p-2.5">
            <span className="text-[10px] text-zinc-400 block">اختبارات سليمة</span>
            <strong className="text-base font-black text-emerald-400 font-mono">{counts.success}</strong>
          </div>
          <div className="bg-zinc-950/80 border border-zinc-800 rounded-xl p-2.5">
            <span className="text-[10px] text-zinc-400 block">تحذيرات</span>
            <strong className="text-base font-black text-amber-400 font-mono">{counts.warning}</strong>
          </div>
          <div className="bg-zinc-950/80 border border-zinc-800 rounded-xl p-2.5">
            <span className="text-[10px] text-zinc-400 block">فحوصات فاشلة</span>
            <strong className="text-base font-black text-rose-400 font-mono">{counts.failed}</strong>
          </div>
          <div className="bg-zinc-950/80 border border-zinc-800 rounded-xl p-2.5">
            <span className="text-[10px] text-zinc-400 block">أخطاء ملتقطة</span>
            <strong className="text-base font-black text-purple-400 font-mono">{telemetryEvents.length}</strong>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-2 mb-5 hide-scrollbar">
        {[
          { id: 'tests', label: `الاختبارات الشاملة (${INITIAL_TESTS.length})`, icon: ShieldCheck },
          { id: 'errors', label: `سجل الأخطاء الموجه (${telemetryEvents.length})`, icon: Bug },
          { id: 'ai-report', label: 'تقرير الذكاء الاصطناعي', icon: Cpu },
          { id: 'tools', label: 'أدوات الشبكة والكاش', icon: Settings },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as DiagnosticsTabKey)}
              className={`flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap border transition cursor-pointer ${
                active
                  ? 'bg-rose-600 text-white border-rose-500 shadow-lg shadow-rose-950/30'
                  : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white hover:border-zinc-700'
              }`}
            >
              <Icon size={14} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: Multi-Layer Automated Tests */}
      {activeTab === 'tests' && (
        <div className="space-y-3" id="tests_container">
          <div className="flex flex-wrap items-center gap-1.5 bg-zinc-900/70 border border-zinc-800 rounded-xl p-2.5">
            {[
              { id: 'all', label: `الكل (${tests.length})` },
              { id: 'failed', label: `فاشلة (${counts.failed})` },
              { id: 'warning', label: `تحذيرات (${counts.warning})` },
              { id: 'success', label: `سليمة (${counts.success})` },
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => setTestFilter(f.id as any)}
                className={`px-3 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer border ${
                  testFilter === f.id
                    ? 'bg-zinc-100 text-zinc-950 border-white'
                    : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          {tests
            .filter((t) => testFilter === 'all' || t.status === testFilter)
            .map((t) => (
            <div
              key={t.id}
              className="bg-[#0c0c0e] border border-zinc-900 hover:border-zinc-800 rounded-xl p-4 transition-all"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5 shrink-0">
                    {t.status === 'success' && <CheckCircle2 size={17} className="text-emerald-500" />}
                    {t.status === 'failed' && <XCircle size={17} className="text-rose-500" />}
                    {t.status === 'warning' && <AlertTriangle size={17} className="text-amber-500" />}
                    {t.status === 'running' && <RefreshCw size={17} className="text-zinc-400 animate-spin" />}
                    {t.status === 'idle' && <Terminal size={17} className="text-zinc-600" />}
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-zinc-100 flex flex-wrap items-center gap-2">
                      <span>{t.name}</span>
                      {t.latency !== undefined && (
                        <span
                          className={`text-[10px] font-mono px-2 py-0.5 rounded-md ${
                            t.latency < 500
                              ? 'bg-emerald-500/10 text-emerald-400'
                              : 'bg-amber-500/10 text-amber-400'
                          }`}
                        >
                          {t.latency}ms
                        </span>
                      )}
                    </h4>
                    <p className="text-[11px] text-zinc-400 mt-0.5">{t.desc}</p>
                  </div>
                </div>
              </div>

              {t.details && (
                <div className="mt-3 bg-zinc-950 p-3 rounded-lg border border-zinc-800/80">
                  <pre
                    className="text-[10px] font-mono text-zinc-300 whitespace-pre-wrap break-all text-left max-h-52 overflow-y-auto"
                    dir="ltr"
                  >
                    {t.details}
                  </pre>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* TAB 2: Centralized Error Telemetry Inbox */}
      {activeTab === 'errors' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-zinc-900 border border-zinc-800 rounded-xl p-3">
            <div className="flex flex-wrap gap-1.5">
              {[
                { key: 'all', label: 'الكل' },
                { key: 'network', label: 'الشبكة وAPI' },
                { key: 'firestore', label: 'Firestore' },
                { key: 'react', label: 'الواجهة React' },
                { key: 'runtime', label: 'Runtime JS' },
                { key: 'promise', label: 'Promises' },
                { key: 'console', label: 'Console' },
              ].map((f) => (
                <button
                  key={f.key}
                  onClick={() => setErrorFilter(f.key as any)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer border ${
                    errorFilter === f.key
                      ? 'bg-rose-600/20 border-rose-500 text-rose-300'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <button
              onClick={clearTelemetryEvents}
              disabled={telemetryEvents.length === 0}
              className="flex items-center gap-1 text-xs font-bold bg-zinc-950 hover:bg-rose-950/40 text-zinc-300 hover:text-rose-300 border border-zinc-800 px-3 py-1.5 rounded-lg transition cursor-pointer disabled:opacity-40"
            >
              <Trash2 size={13} />
              <span>مسح السجل</span>
            </button>
          </div>

          {filteredEvents.length === 0 ? (
            <div className="bg-zinc-900/60 border border-zinc-800 rounded-2xl p-8 text-center space-y-2">
              <CheckCircle2 size={32} className="text-emerald-500 mx-auto" />
              <h3 className="text-sm font-bold text-zinc-200">لا توجد أخطاء مسجلة في هذه الفئة</h3>
              <p className="text-xs text-zinc-400">
                أي خطأ يحدث في الشبكة أو الواجهة أو Firebase أثناء تصفحك سيظهر هنا تلقائياً مع تفاصيله الكاملة.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredEvents.map((ev) => (
                <div
                  key={ev.id}
                  className={`bg-zinc-900 border rounded-xl p-4 space-y-2 ${
                    ev.severity === 'error'
                      ? 'border-rose-500/30'
                      : 'border-amber-500/30'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold ${
                          ev.severity === 'error'
                            ? 'bg-rose-500/15 text-rose-400'
                            : 'bg-amber-500/15 text-amber-400'
                        }`}
                      >
                        {ev.source.toUpperCase()}
                      </span>
                      <h4 className="text-xs font-bold text-white">{ev.title}</h4>
                      {ev.count > 1 && (
                        <span className="text-[10px] font-mono bg-zinc-800 text-zinc-300 px-1.5 py-0.5 rounded">
                          ×{ev.count}
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] font-mono text-zinc-500">
                      {new Date(ev.timestamp).toLocaleTimeString('ar-EG')}
                    </span>
                  </div>

                  <p className="text-xs text-rose-200/90 break-words">{ev.message}</p>

                  {ev.url && (
                    <div className="text-[10px] font-mono text-zinc-400 break-all" dir="ltr">
                      Target: {ev.url} {ev.statusCode ? `(HTTP ${ev.statusCode})` : ''}
                    </div>
                  )}

                  {(ev.details || ev.stack) && (
                    <pre
                      className="text-[10px] font-mono bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-zinc-400 overflow-x-auto max-h-40 whitespace-pre-wrap break-all text-left"
                      dir="ltr"
                    >
                      {ev.details || ev.stack}
                    </pre>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: AI Anomaly Report */}
      {activeTab === 'ai-report' && (
        <div className="space-y-4">
          {aiErrorMsg && (
            <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 text-xs text-amber-200 flex items-center gap-2">
              <AlertTriangle size={16} className="shrink-0 text-amber-400" />
              <span>{aiErrorMsg}</span>
            </div>
          )}

          {!aiReport ? (
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-8 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-purple-500/15 border border-purple-500/30 flex items-center justify-center text-purple-400 mx-auto">
                <Sparkles size={28} />
              </div>
              <div className="max-w-md mx-auto space-y-1.5">
                <h3 className="text-sm font-black text-white">تقرير الذكاء الاصطناعي لكشف الشذوذ</h3>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  اضغط على الزر أدناه لإرسال نتائج الاختبارات العشرة وسجل الأخطاء وبيئة الاستضافة إلى الذكاء الاصطناعي واستخراج تقرير مفصل يحدد مكان الخلل وخطوات الحل.
                </p>
              </div>
              <button
                onClick={() => void runAiAnalysis()}
                disabled={aiAnalyzing}
                className="inline-flex items-center gap-2 bg-gradient-to-r from-rose-600 to-purple-600 hover:from-rose-500 hover:to-purple-500 text-white text-xs font-black px-5 py-3 rounded-xl transition cursor-pointer disabled:opacity-50"
              >
                <Sparkles size={15} className={aiAnalyzing ? 'animate-spin' : ''} />
                <span>{aiAnalyzing ? 'جاري فحص الشذوذ وتوليد التقرير...' : 'إنشاء التقرير الآن'}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Top Report Summary */}
              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-3">
                  <div className="flex items-center gap-3">
                    <div
                      className={`text-xl font-black font-mono px-3 py-1.5 rounded-xl border ${
                        aiReport.healthScore >= 80
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                          : aiReport.healthScore >= 50
                          ? 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                          : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                      }`}
                    >
                      {aiReport.healthScore}%
                    </div>
                    <div>
                      <h3 className="text-sm font-black text-white">الخلاصة التشخيصية</h3>
                      <span className="text-[11px] text-zinc-400">
                        {aiReport.engineLabel} • {aiReport.generatedAt}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => void handleCopyAiReport()}
                      className="flex items-center gap-1.5 bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 text-xs font-bold px-3 py-2 rounded-xl border border-emerald-500/30 cursor-pointer"
                    >
                      {copiedAiReport ? <Check size={13} /> : <Copy size={13} />}
                      <span>{copiedAiReport ? 'تم النسخ' : 'نسخ تقرير AI'}</span>
                    </button>
                    <button
                      onClick={() => void runAiAnalysis()}
                      disabled={aiAnalyzing}
                      className="flex items-center gap-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold px-3 py-2 rounded-xl border border-zinc-700 cursor-pointer"
                    >
                      <RefreshCw size={13} className={aiAnalyzing ? 'animate-spin' : ''} />
                      <span>تحديث التحليل</span>
                    </button>
                  </div>
                </div>

                <p className="text-xs text-zinc-200 leading-relaxed">{aiReport.summary}</p>

                <div className="bg-rose-500/10 border border-rose-500/25 rounded-xl p-3.5 space-y-1">
                  <span className="text-[11px] font-black text-rose-300 block">الإجراء الأهم الآن:</span>
                  <p className="text-xs text-zinc-100">{aiReport.priorityAction}</p>
                </div>

                <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3.5 space-y-1">
                  <span className="text-[11px] font-black text-sky-300 flex items-center gap-1.5">
                    <Server size={13} />
                    <span>تقييم بيئة النشر ({envInfo.platformLabelAr}):</span>
                  </span>
                  <p className="text-xs text-zinc-300 leading-relaxed">{aiReport.vercelDiagnosis}</p>
                </div>
              </div>

              {/* Anomalies List */}
              <div className="space-y-3">
                <h4 className="text-xs font-black text-zinc-300 px-1">
                  الشذوذات المكتشفة ({aiReport.anomalies.length})
                </h4>
                {aiReport.anomalies.length === 0 ? (
                  <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 text-xs text-emerald-400">
                    لم يتم رصد أي شذوذات جوهرية في البيانات المرسلة.
                  </div>
                ) : (
                  aiReport.anomalies.map((item, idx) => (
                    <div
                      key={idx}
                      className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h5 className="text-xs font-black text-white">{item.title}</h5>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] bg-zinc-800 text-zinc-300 px-2 py-0.5 rounded font-mono">
                            {item.affectedArea}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                              item.severity === 'critical'
                                ? 'bg-rose-500/15 text-rose-400'
                                : item.severity === 'warning'
                                ? 'bg-amber-500/15 text-amber-400'
                                : 'bg-sky-500/15 text-sky-400'
                            }`}
                          >
                            {item.severity === 'critical'
                              ? 'حرج'
                              : item.severity === 'warning'
                              ? 'تحذير'
                              : 'معلومة'}
                          </span>
                        </div>
                      </div>
                      <p className="text-xs text-zinc-300 leading-relaxed">{item.rootCause}</p>
                      <ul className="space-y-1 text-[11px] text-zinc-400 list-disc list-inside pr-1">
                        {item.fixSteps.map((step, sIdx) => (
                          <li key={sIdx}>{step}</li>
                        ))}
                      </ul>
                    </div>
                  ))
                )}
              </div>

              {/* Recommended Actions */}
              {aiReport.recommendedActions?.length > 0 && (
                <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-2">
                  <h4 className="text-xs font-black text-zinc-200">قائمة التحقق الموصى بها:</h4>
                  <ul className="space-y-1.5 text-xs text-zinc-300 list-decimal list-inside pr-1">
                    {aiReport.recommendedActions.map((act, idx) => (
                      <li key={idx}>{act}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: Network, Cache, Cron & Manual Endpoint Tools */}
      {activeTab === 'tools' && (
        <div className="space-y-5">
          {/* Custom API Host Config */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 shadow-md" id="custom_api_settings_box">
            <h3 className="text-sm font-bold text-zinc-200 mb-2 flex items-center gap-2">
              <Settings size={16} className="text-rose-500" />
              <span>ربط خادم API خارجي (مفيد عند نشر الواجهة الثابتة على Vercel أو APK)</span>
            </h3>
            <p className="text-xs text-zinc-400 mb-4 leading-relaxed">
              إذا نشرت الواجهة فقط على Vercel وتعمل الخلفية على خادم خارجي، أدخل رابط الخادم هنا لتوجيه طلبات{' '}
              <code className="text-xs font-mono bg-zinc-800 px-1.5 py-0.5 rounded text-rose-400">/api/...</code> إليه.
            </p>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={customHost}
                onChange={(e) => setCustomHost(e.target.value)}
                placeholder="مثال: https://your-api-server.com"
                className="flex-1 bg-zinc-950 border border-zinc-800 focus:border-rose-500 rounded-xl px-4 py-2.5 text-xs font-mono text-zinc-300 outline-none text-left"
                dir="ltr"
              />
              <button
                onClick={saveCustomHostHandler}
                className="bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold px-4 py-2.5 rounded-xl transition cursor-pointer shrink-0"
              >
                حفظ وتطبيق
              </button>
              <button
                onClick={resetHostHandler}
                className="bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-bold px-4 py-2.5 rounded-xl transition cursor-pointer shrink-0 border border-zinc-700"
              >
                إعادة للأصل
              </button>
            </div>

            {savedHost && (
              <div
                className="mt-3 flex items-center gap-1.5 bg-zinc-950/50 p-2.5 rounded-xl border border-zinc-800 text-[11px] text-zinc-400 font-mono"
                dir="ltr"
              >
                <Globe size={12} className="text-emerald-500" />
                <span>Active Host: {savedHost}</span>
              </div>
            )}
          </div>

          {/* Cache & Scheduler */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5">
              <div className="flex items-center justify-between mb-3 border-b border-zinc-800 pb-3">
                <div className="flex items-center gap-2">
                  <Layers size={18} className="text-rose-500" />
                  <h3 className="text-sm font-bold text-zinc-100">الكاش (node-cache)</h3>
                </div>
                <button
                  onClick={handleClearCache}
                  disabled={cacheClearing}
                  className="flex items-center gap-1.5 bg-zinc-800 hover:bg-rose-950/40 text-zinc-300 text-xs font-semibold px-3 py-1.5 rounded-xl border border-zinc-700 transition cursor-pointer"
                >
                  <Trash2 size={13} className={cacheClearing ? 'animate-spin' : ''} />
                  <span>{cacheClearing ? 'جاري التفريغ...' : 'تفريغ الكاش'}</span>
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <div className="bg-zinc-950 p-2.5 rounded-xl border border-zinc-800">
                  <span className="text-[10px] text-zinc-500 block">المفاتيح</span>
                  <strong className="text-sm font-mono">{cacheStats?.keysCount ?? 0}</strong>
                </div>
                <div className="bg-zinc-950 p-2.5 rounded-xl border border-zinc-800">
                  <span className="text-[10px] text-zinc-500 block">Hits</span>
                  <strong className="text-sm font-mono text-emerald-400">{cacheStats?.hits ?? 0}</strong>
                </div>
                <div className="bg-zinc-950 p-2.5 rounded-xl border border-zinc-800">
                  <span className="text-[10px] text-zinc-500 block">Misses</span>
                  <strong className="text-sm font-mono text-amber-400">{cacheStats?.misses ?? 0}</strong>
                </div>
                <div className="bg-zinc-950 p-2.5 rounded-xl border border-zinc-800">
                  <span className="text-[10px] text-zinc-500 block">الدقة</span>
                  <strong className="text-sm font-mono text-rose-400">{cacheStats?.hitRatioPercent ?? 0}%</strong>
                </div>
              </div>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5">
              <div className="flex items-center justify-between mb-3 border-b border-zinc-800 pb-3">
                <div className="flex items-center gap-2">
                  <Clock size={18} className="text-emerald-500" />
                  <h3 className="text-sm font-bold text-zinc-100">مجدول المهام الخلفي</h3>
                </div>
                <span className="text-[10px] font-mono text-zinc-400">Jobs: {schedulerJobs.length}</span>
              </div>
              {schedulerActionFeedback && (
                <div className="mb-3 p-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-200">
                  {schedulerActionFeedback}
                </div>
              )}
              <div className="space-y-2">
                {[
                  { id: 'recent-anime-24h', label: 'تحديث الأنميات الحديثة', cron: '0 0 * * *' },
                  { id: 'scrape-links-12h', label: 'تحديث روابط المشاهدة والتحميل', cron: '0 */12 * * *' },
                ].map((job) => (
                  <div
                    key={job.id}
                    className="bg-zinc-950 p-3 rounded-xl border border-zinc-800 flex items-center justify-between gap-2"
                  >
                    <div>
                      <span className="text-[10px] font-mono text-rose-400 block">{job.cron}</span>
                      <span className="text-xs font-bold text-zinc-200">{job.label}</span>
                    </div>
                    <button
                      onClick={() => handleTriggerJob(job.id)}
                      disabled={triggeringJob === job.id}
                      className="flex items-center gap-1 bg-zinc-800 hover:bg-rose-600 text-zinc-200 text-xs font-semibold px-3 py-1.5 rounded-lg border border-zinc-700 transition cursor-pointer"
                    >
                      <Play size={12} />
                      <span>{triggeringJob === job.id ? 'يعمل...' : 'تشغيل'}</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Raw Route Tester */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5" id="manual_endpoint_test_panel">
            <h3 className="text-sm font-bold text-zinc-200 mb-3 flex items-center gap-2">
              <Search size={16} className="text-rose-500" />
              <span>مختبر المسارات الخام (Raw Request Tester)</span>
            </h3>
            <div className="flex flex-wrap gap-1.5 mb-3">
              {[
                '/api/system/health',
                '/api/dashboard',
                '/api/anime/top',
                '/api/anime/season',
                '/api/anime/movies',
                '/api/anime/schedule',
                '/api/anime/dubbed',
                '/api/anime/recent',
                '/api/anime/details/16498?title=Shingeki%20no%20Kyojin',
                '/api/manga/hub',
                '/api/manga/recent-chapters',
              ].map((preset) => (
                <button
                  key={preset}
                  onClick={() => setCustomRoute(preset)}
                  className="text-[10px] font-mono bg-zinc-950 hover:bg-zinc-800 text-zinc-400 hover:text-white border border-zinc-800 px-2 py-1 rounded-lg transition cursor-pointer"
                  dir="ltr"
                >
                  {preset}
                </button>
              ))}
            </div>
            <div className="flex gap-2 mb-4">
              <input
                type="text"
                value={customRoute}
                onChange={(e) => setCustomRoute(e.target.value)}
                placeholder="/api/dashboard"
                className="flex-1 bg-zinc-950 border border-zinc-800 focus:border-rose-500 rounded-xl px-4 py-2.5 text-xs font-mono text-zinc-300 outline-none text-left"
                dir="ltr"
              />
              <button
                onClick={testSingleRoute}
                disabled={routeTesting || !customRoute.trim()}
                className="bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold px-5 py-2.5 rounded-xl border border-zinc-700 cursor-pointer"
              >
                {routeTesting ? 'جاري الفحص...' : 'اختبار المسار'}
              </button>
            </div>

            {routeResult && (
              <div className="bg-zinc-950 rounded-xl p-4 border border-zinc-800 space-y-2.5">
                <div className="flex items-center justify-between text-xs border-b border-zinc-900 pb-2">
                  <span className="font-mono text-zinc-400" dir="ltr">
                    {routeResult.targetUrl}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded font-mono font-bold text-[10px] ${
                      routeResult.success ? 'bg-emerald-500/15 text-emerald-400' : 'bg-rose-500/15 text-rose-400'
                    }`}
                  >
                    {routeResult.status ? `HTTP ${routeResult.status}` : 'FAILED'} • {routeResult.latency}ms
                  </span>
                </div>
                {routeResult.error ? (
                  <p className="text-xs font-mono text-rose-400">{routeResult.error}</p>
                ) : (
                  <pre
                    className="text-[10px] font-mono text-zinc-300 max-h-60 overflow-y-auto whitespace-pre-wrap break-all text-left"
                    dir="ltr"
                  >
                    {routeResult.body}
                  </pre>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
