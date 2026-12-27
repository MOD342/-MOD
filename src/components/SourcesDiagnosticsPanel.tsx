import React, { useMemo, useState } from 'react';
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Download,
  Globe,
  Lock,
  Play,
  RefreshCw,
  Server,
  ShieldAlert,
  Smartphone,
  XCircle,
} from 'lucide-react';
import { auth } from '../firebase';
import {
  getOrderedSources,
  getSourcesRegistry,
  type MediaCategory,
  type SourceConfig,
  type SourceDeepTestResult,
} from '../sources/registry';
import { detectRealCloudflareChallenge } from '../sources/deepDiagnostics';
import { resolveApiUrl } from '../utils/apiUrl';

interface ApkDirectProbeResult {
  sourceId: string;
  origin: string;
  runtime: 'apk-capacitor-http' | 'web-fetch';
  ok: boolean;
  status: number;
  latencyMs: number;
  bytes: number;
  cloudflareChallenge: boolean;
  titleSnippet?: string;
  diagnosis: string;
}

export default function SourcesDiagnosticsPanel({
  isStaff,
}: {
  isStaff: boolean;
}) {
  const [categoryFilter, setCategoryFilter] = useState<'all' | MediaCategory>('all');
  const [runningAll, setRunningAll] = useState(false);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [deepResults, setDeepResults] = useState<Record<string, SourceDeepTestResult>>({});
  const [deepRuntime, setDeepRuntime] = useState<string>('');
  const [deepError, setDeepError] = useState<string | null>(null);

  const [apkTargetUrl, setApkTargetUrl] = useState<string>('https://animee4up.com');
  const [apkTestingId, setApkTestingId] = useState<string | null>(null);
  const [apkResults, setApkResults] = useState<Record<string, ApkDirectProbeResult>>({});
  const [apkCustomResult, setApkCustomResult] = useState<ApkDirectProbeResult | null>(null);

  const isNativeApk = useMemo(() => {
    try {
      return Capacitor.isNativePlatform();
    } catch {
      return false;
    }
  }, []);

  const registry = getSourcesRegistry();
  const sources: SourceConfig[] = useMemo(() => {
    return getOrderedSources(categoryFilter === 'all' ? undefined : categoryFilter, {
      includeDisabled: true,
    });
  }, [categoryFilter, registry.updatedAtMs]);

  const getAuthHeaders = async (): Promise<Record<string, string>> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    try {
      const token = await auth.currentUser?.getIdToken(false);
      if (token) headers.Authorization = `Bearer ${token}`;
    } catch {}
    return headers;
  };

  const runDeepTest = async (sourceId?: string) => {
    if (!isStaff) {
      setDeepError('الفحص العميق للمصادر يتطلب تسجيل الدخول بحساب مشرف أو مالك.');
      return;
    }
    setDeepError(null);
    if (sourceId) setRunningId(sourceId);
    else setRunningAll(true);

    try {
      const headers = await getAuthHeaders();
      const targetUrl = resolveApiUrl('/api/system/sources-deep-test');
      const res = await fetch(targetUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          sourceId,
          category: categoryFilter,
          refresh: true,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setDeepError(
          json?.message || `تعذر تنفيذ الفحص العميق (HTTP ${res.status}). تأكد من أن الخادم محدّث وأنك مسجل كمشرف.`,
        );
        return;
      }
      if (json.runtime) setDeepRuntime(String(json.runtime));
      const items: SourceDeepTestResult[] = Array.isArray(json.results) ? json.results : [];
      setDeepResults((prev) => {
        const next = { ...prev };
        for (const item of items) {
          next[item.sourceId] = item;
        }
        return next;
      });
    } catch (err: any) {
      setDeepError(err?.message || 'فشل الاتصال بنقطة الفحص العميق.');
    } finally {
      setRunningAll(false);
      setRunningId(null);
    }
  };

  const runDirectDeviceProbe = async (
    targetUrl: string,
    sourceId: string,
    isMangaDex = false,
  ): Promise<ApkDirectProbeResult> => {
    const cleanUrl = /^https?:\/\//i.test(targetUrl.trim())
      ? targetUrl.trim()
      : `https://${targetUrl.trim()}`;
    const startedAt = Date.now();
    const headers: Record<string, string> = isMangaDex
      ? { 'User-Agent': 'OtakuHub/1.0', Accept: 'application/json' }
      : {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'text/html,application/json,*/*;q=0.8',
          'Accept-Language': 'ar-EG,ar;q=0.9,en-US;q=0.8,en;q=0.7',
        };

    // Prefer native CapacitorHttp on APK (uses Android OkHttp, bypasses CORS)
    if (isNativeApk && typeof CapacitorHttp?.get === 'function') {
      try {
        const capRes = await CapacitorHttp.get({
          url: cleanUrl,
          headers,
          connectTimeout: 8000,
          readTimeout: 8000,
        });
        const latencyMs = Math.max(1, Date.now() - startedAt);
        const status = Number(capRes?.status || 0);
        const body =
          capRes?.data === undefined || capRes?.data === null
            ? ''
            : typeof capRes.data === 'string'
              ? capRes.data
              : JSON.stringify(capRes.data);
        const cfChallenge = detectRealCloudflareChallenge(status, body, capRes?.headers);
        const titleSnippet = body.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.replace(/\s+/g, ' ').trim().slice(0, 60);
        const ok = status >= 200 && status < 400 && !cfChallenge;
        let diagnosis = '';
        if (ok) {
          diagnosis = `نجح الجلب المباشر عبر CapacitorHttp (OkHttp) من جهازك!`;
        } else if (cfChallenge) {
          diagnosis = `وصل الطلب ولكن Cloudflare أعاد تحدي JavaScript/Turnstile — مكتبة CapacitorHttp (OkHttp) لا تشغّل JavaScript لذا لا تستطيع تجاوز هذا النوع من الحماية.`;
        } else if (status === 403) {
          diagnosis = `رفض الموقع الطلب (HTTP 403) حتى من IP هاتفك المباشر.`;
        } else {
          diagnosis = `استجابة HTTP ${status} عبر CapacitorHttp.`;
        }
        return {
          sourceId,
          origin: cleanUrl,
          runtime: 'apk-capacitor-http',
          ok,
          status,
          latencyMs,
          bytes: body.length,
          cloudflareChallenge: cfChallenge,
          titleSnippet,
          diagnosis,
        };
      } catch (err: any) {
        return {
          sourceId,
          origin: cleanUrl,
          runtime: 'apk-capacitor-http',
          ok: false,
          status: 0,
          latencyMs: Math.max(1, Date.now() - startedAt),
          bytes: 0,
          cloudflareChallenge: false,
          diagnosis: `خطأ شبكة داخل APK: ${String(err?.message || 'غير معروف').slice(0, 120)}`,
        };
      }
    }

    // Web browser diagnostic fetch (will usually hit CORS, which explains why APK is needed)
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 7000);
      const res = await fetch(cleanUrl, { method: 'GET', signal: ctrl.signal });
      clearTimeout(timer);
      const body = await res.text().catch(() => '');
      const latencyMs = Math.max(1, Date.now() - startedAt);
      const cfChallenge = detectRealCloudflareChallenge(res.status, body, res.headers);
      const ok = res.status >= 200 && res.status < 400 && !cfChallenge;
      return {
        sourceId,
        origin: cleanUrl,
        runtime: 'web-fetch',
        ok,
        status: res.status,
        latencyMs,
        bytes: body.length,
        cloudflareChallenge: cfChallenge,
        diagnosis: ok
          ? 'نجح الجلب المباشر من المتصفح (لا توجد حماية CORS أو Cloudflare).'
          : cfChallenge
            ? 'الموقع محمي بتحدي Cloudflare JS Challenge (لن يتجاوزه CapacitorHttp في APK أيضاً).'
            : `استجابة HTTP ${res.status} من المتصفح.`,
      };
    } catch {
      return {
        sourceId,
        origin: cleanUrl,
        runtime: 'web-fetch',
        ok: false,
        status: 0,
        latencyMs: Math.max(1, Date.now() - startedAt),
        bytes: 0,
        cloudflareChallenge: false,
        diagnosis:
          'أنت تفتح التشخيص من المتصفح (الويب) حيث يمنع CORS الطلب المباشر. افتح هذه الصفحة داخل تطبيق Android APK لاختبار CapacitorHttp الفعلي.',
      };
    }
  };

  const handleApkTestForSource = async (src: SourceConfig) => {
    setApkTestingId(src.id);
    const origin = src.adapter === 'mangadex_api' ? `${src.origins[0]}/ping` : src.origins[0];
    const result = await runDirectDeviceProbe(origin, src.id, src.adapter === 'mangadex_api');
    setApkResults((prev) => ({ ...prev, [src.id]: result }));
    setApkTestingId(null);
  };

  const handleApkTestCustom = async () => {
    if (!apkTargetUrl.trim()) return;
    setApkTestingId('__custom__');
    const isMd = /api\.mangadex\.org/i.test(apkTargetUrl);
    const result = await runDirectDeviceProbe(apkTargetUrl, '__custom__', isMd);
    setApkCustomResult(result);
    setApkTestingId(null);
  };

  const summary = useMemo(() => {
    const vals: SourceDeepTestResult[] = Object.values(deepResults);
    return {
      total: vals.length,
      ok: vals.filter((v) => v.ok).length,
      cf: vals.filter((v) => v.cloudflareChallenge).length,
      failed: vals.filter((v) => !v.ok && !v.cloudflareChallenge).length,
    };
  }, [deepResults]);

  return (
    <div className="space-y-4">
      {/* APK Direct Fetch / Cloudflare Bypass Tester */}
      <div className="bg-zinc-900/90 rounded-2xl p-4 space-y-3 border border-zinc-800">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1">
            <h3 className="text-sm font-black text-white flex items-center gap-2">
              <Smartphone size={16} className="text-sky-400" />
              <span>اختبار الجلب المباشر من APK وتجاوز Cloudflare</span>
            </h3>
            <p className="text-[11px] text-zinc-400 leading-relaxed max-w-3xl">
              البيئة الحالية:{' '}
              <span className={isNativeApk ? 'text-emerald-400 font-bold' : 'text-amber-300 font-bold'}>
                {isNativeApk ? 'تطبيق Android APK (CapacitorHttp / OkHttp مفعّل)' : 'متصفح ويب (CapacitorHttp غير متاح — يتأثر بـ CORS)'}
              </span>
              . ملاحظة مهمة: <span className="text-zinc-200 font-bold">CapacitorHttp</span> يتجاوز قيود CORS وحظر IP مراكز البيانات، لكنه <span className="text-rose-300 font-bold">لا يشغّل JavaScript</span> وبالتالي لا يتجاوز صفحات <span className="font-mono text-zinc-200">Cloudflare Just a moment / Turnstile</span>.
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            dir="ltr"
            value={apkTargetUrl}
            onChange={(e) => setApkTargetUrl(e.target.value)}
            placeholder="https://animee4up.com"
            className="flex-1 min-h-[42px] px-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-zinc-100 focus:outline-none focus:border-sky-500/60"
          />
          <button
            type="button"
            onClick={handleApkTestCustom}
            disabled={apkTestingId === '__custom__'}
            className="min-h-[42px] px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-black text-xs font-black flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Activity size={14} className={apkTestingId === '__custom__' ? 'animate-spin' : ''} />
            <span>{apkTestingId === '__custom__' ? 'جاري الاختبار...' : 'اختبر الرابط من جهازي'}</span>
          </button>
        </div>

        {apkCustomResult && (
          <div
            className={`rounded-xl p-3 text-xs space-y-1 border ${
              apkCustomResult.ok
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                : apkCustomResult.cloudflareChallenge
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
            }`}
          >
            <div className="flex flex-wrap items-center gap-2 font-bold">
              <span>{apkCustomResult.runtime === 'apk-capacitor-http' ? 'APK OkHttp' : 'Web Fetch'}</span>
              <span className="font-mono">HTTP {apkCustomResult.status}</span>
              <span className="font-mono">{apkCustomResult.latencyMs}ms</span>
              <span className="font-mono">{apkCustomResult.bytes} bytes</span>
              {apkCustomResult.cloudflareChallenge && (
                <span className="bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded-md">Cloudflare Challenge</span>
              )}
            </div>
            <p className="text-[11px] opacity-90">{apkCustomResult.diagnosis}</p>
            {apkCustomResult.titleSnippet && (
              <p className="text-[10px] font-mono opacity-75">Title: {apkCustomResult.titleSnippet}</p>
            )}
          </div>
        )}
      </div>

      {/* Deep Server-Side Source Test Controls */}
      <div className="bg-zinc-900/90 rounded-2xl p-4 space-y-3 border border-zinc-800">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-black text-white flex items-center gap-2">
              <Server size={16} className="text-rose-400" />
              <span>الفحص العميق لكل مصدر (الأعمال، الحلقات/الفصول، المشاهدة والتحميل)</span>
            </h3>
            <p className="text-[11px] text-zinc-400 mt-1">
              يختبر الخادم كل مصدر فعلياً خطوة بخطوة: الوصول ← الأعمال ← الحلقات/الفصول (ورصد الفصول المقفلة) ← سيرفرات المشاهدة والتحميل أو صفحات القراءة.
              {deepRuntime && <span className="text-zinc-300 font-mono mr-2">[{deepRuntime}]</span>}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-1 bg-zinc-950 p-1 rounded-xl">
              {(['all', 'anime', 'manga'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                    categoryFilter === cat ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {cat === 'all' ? 'الكل' : cat === 'anime' ? 'أنمي' : 'مانجا'}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => runDeepTest()}
              disabled={runningAll || !isStaff}
              className="min-h-[42px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={14} className={runningAll ? 'animate-spin' : ''} />
              <span>{runningAll ? 'جاري فحص جميع المصادر...' : 'فحص جميع المصادر عميقاً'}</span>
            </button>
          </div>
        </div>

        {summary.total > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="bg-zinc-950 rounded-xl p-2.5">
              <span className="text-[10px] text-zinc-400 block">تم فحصها</span>
              <strong className="text-base font-black text-white font-mono">{summary.total}</strong>
            </div>
            <div className="bg-zinc-950 rounded-xl p-2.5">
              <span className="text-[10px] text-zinc-400 block">سليمة وتعمل</span>
              <strong className="text-base font-black text-emerald-400 font-mono">{summary.ok}</strong>
            </div>
            <div className="bg-zinc-950 rounded-xl p-2.5">
              <span className="text-[10px] text-zinc-400 block">محجوبة بـ Cloudflare</span>
              <strong className="text-base font-black text-amber-400 font-mono">{summary.cf}</strong>
            </div>
            <div className="bg-zinc-950 rounded-xl p-2.5">
              <span className="text-[10px] text-zinc-400 block">فاشلة / تحتاج مراجعة</span>
              <strong className="text-base font-black text-rose-400 font-mono">{summary.failed}</strong>
            </div>
          </div>
        )}

        {deepError && (
          <div className="bg-rose-500/10 border border-rose-500/30 text-rose-200 rounded-xl p-3 text-xs font-bold">
            {deepError}
          </div>
        )}
      </div>

      {/* Per-source Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {sources.map((src) => {
          const res = deepResults[src.id];
          const apkRes = apkResults[src.id];
          const isTestingThis = runningId === src.id || runningAll;
          const isApkTestingThis = apkTestingId === src.id;

          return (
            <div
              key={src.id}
              className={`bg-zinc-900/90 rounded-2xl p-4 space-y-3 border ${
                res
                  ? res.ok
                    ? 'border-emerald-500/30'
                    : res.cloudflareChallenge
                      ? 'border-amber-500/35'
                      : 'border-rose-500/35'
                  : 'border-zinc-800'
              } ${!src.enabled ? 'opacity-70' : ''}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Globe size={14} className={src.category === 'anime' ? 'text-rose-400' : 'text-amber-400'} />
                    <span className="text-xs font-black text-white">{src.name}</span>
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                        src.category === 'anime'
                          ? 'bg-rose-500/15 text-rose-300'
                          : 'bg-amber-500/15 text-amber-300'
                      }`}
                    >
                      {src.category === 'anime' ? 'أنمي' : 'مانجا'}
                    </span>
                    {!src.enabled && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400">
                        معطّل
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] font-mono text-zinc-400 mt-1 truncate" dir="ltr">
                    {src.origins[0]}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleApkTestForSource(src)}
                    disabled={isApkTestingThis}
                    title="اختبار الجلب المباشر من الجهاز/APK"
                    className="min-h-[34px] px-2.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 text-[11px] font-bold cursor-pointer flex items-center gap-1 disabled:opacity-50"
                  >
                    <Smartphone size={12} />
                    <span>{isApkTestingThis ? '...' : 'APK'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => runDeepTest(src.id)}
                    disabled={isTestingThis || !isStaff}
                    className="min-h-[34px] px-3 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white text-[11px] font-bold cursor-pointer flex items-center gap-1 disabled:opacity-50"
                  >
                    <RefreshCw size={12} className={isTestingThis ? 'animate-spin' : ''} />
                    <span>فحص</span>
                  </button>
                </div>
              </div>

              {src.notes && <p className="text-[11px] text-zinc-400 leading-snug">{src.notes}</p>}

              {res && (
                <div className="bg-zinc-950/90 rounded-xl p-3 space-y-2 text-[11px]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-black">
                      {res.ok ? (
                        <CheckCircle2 size={14} className="text-emerald-400" />
                      ) : res.cloudflareChallenge ? (
                        <ShieldAlert size={14} className="text-amber-400" />
                      ) : (
                        <XCircle size={14} className="text-rose-400" />
                      )}
                      <span
                        className={
                          res.ok
                            ? 'text-emerald-300'
                            : res.cloudflareChallenge
                              ? 'text-amber-300'
                              : 'text-rose-300'
                        }
                      >
                        {res.ok
                          ? 'يعمل بنجاح'
                          : res.cloudflareChallenge
                            ? 'تحدي Cloudflare'
                            : 'فشل أو غير مكتمل'}
                      </span>
                    </span>
                    <span className="font-mono text-zinc-400">
                      HTTP {res.status} · {res.latencyMs}ms
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    <div className="bg-zinc-900 rounded-lg px-2 py-1.5">
                      <span className="text-[10px] text-zinc-400 block">الأعمال</span>
                      <strong className="text-xs font-mono text-white">{res.worksCount}</strong>
                    </div>
                    <div className="bg-zinc-900 rounded-lg px-2 py-1.5">
                      <span className="text-[10px] text-zinc-400 block">
                        {res.category === 'anime' ? 'الحلقات' : 'الفصول'}
                      </span>
                      <strong className="text-xs font-mono text-white">{res.episodesOrChaptersCount}</strong>
                    </div>
                    {res.category === 'anime' ? (
                      <>
                        <div className="bg-zinc-900 rounded-lg px-2 py-1.5">
                          <span className="text-[10px] text-zinc-400 flex items-center gap-1">
                            <Play size={10} /> المشاهدة
                          </span>
                          <strong className="text-xs font-mono text-emerald-300">{res.watchServersCount ?? 0}</strong>
                        </div>
                        <div className="bg-zinc-900 rounded-lg px-2 py-1.5">
                          <span className="text-[10px] text-zinc-400 flex items-center gap-1">
                            <Download size={10} /> التحميل
                          </span>
                          <strong className="text-xs font-mono text-cyan-300">{res.downloadServersCount ?? 0}</strong>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="bg-zinc-900 rounded-lg px-2 py-1.5">
                          <span className="text-[10px] text-zinc-400 flex items-center gap-1">
                            <Lock size={10} /> مقفلة
                          </span>
                          <strong className={`text-xs font-mono ${(res.lockedCount || 0) > 0 ? 'text-amber-300' : 'text-zinc-300'}`}>
                            {res.lockedCount ?? 0}
                          </strong>
                        </div>
                        <div className="bg-zinc-900 rounded-lg px-2 py-1.5">
                          <span className="text-[10px] text-zinc-400 block">صفحات عيّنة</span>
                          <strong className="text-xs font-mono text-cyan-300">{res.samplePagesCount ?? 0}</strong>
                        </div>
                      </>
                    )}
                  </div>

                  {res.sampleWorkTitle && (
                    <p className="text-[10px] text-zinc-400 truncate">عيّنة: {res.sampleWorkTitle}</p>
                  )}
                  {res.note && <p className="text-[10px] text-sky-300">{res.note}</p>}
                  {res.error && (
                    <p className="text-[10px] text-amber-300 flex items-start gap-1">
                      <AlertTriangle size={11} className="shrink-0 mt-0.5" />
                      <span>{res.error}</span>
                    </p>
                  )}
                </div>
              )}

              {apkRes && (
                <div
                  className={`rounded-xl px-3 py-2 text-[10px] border ${
                    apkRes.ok
                      ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-200'
                      : apkRes.cloudflareChallenge
                        ? 'bg-amber-500/10 border-amber-500/25 text-amber-200'
                        : 'bg-rose-500/10 border-rose-500/25 text-rose-200'
                  }`}
                >
                  <div className="font-bold font-mono">
                    {apkRes.runtime === 'apk-capacitor-http' ? 'APK OkHttp' : 'Web Fetch'} · HTTP {apkRes.status} · {apkRes.latencyMs}ms
                  </div>
                  <div className="mt-0.5 opacity-90">{apkRes.diagnosis}</div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Clear note answering whether Admin changes modify repo code */}
      <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-3.5 text-[11px] text-zinc-400 leading-relaxed">
        <strong className="text-zinc-200">معلومة مهمة:</strong> أي إضافة أو حذف أو تعديل رابط مصدر داخل لوحة الإدارة يُحفظ في قاعدة البيانات السحابية{' '}
        <span className="font-mono text-zinc-200">Firestore (globalSettings/sourcesRegistry)</span> ويُطبّق لحظياً على جميع نسخ التطبيق والخوادم، لكنه{' '}
        <strong className="text-amber-300">لا يغيّر ملفات الكود المصدري</strong> في المشروع.
      </div>
    </div>
  );
}
