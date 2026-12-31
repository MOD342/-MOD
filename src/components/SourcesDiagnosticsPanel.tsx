import React, { useMemo, useState } from 'react';
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Globe,
  ListChecks,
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
  getDiscoveredRedirectsSnapshot,
  getOrderedSources,
  getSourcesRegistry,
  recordResolvedOriginRedirect,
  type MediaCategory,
  type SourceConfig,
  type SourceDeepTestResult,
} from '../sources/registry';
import {
  detectRealCloudflareChallenge,
  runDeepSourcesDiagnostics,
  type DeepHttpFetcher,
  type DeepHttpResult,
} from '../sources/deepDiagnostics';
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

const STAGE_LABEL_AR: Record<SourceDeepTestResult['stageReached'], string> = {
  unreachable: 'فشل الاتصال',
  blocked: 'محجوب Cloudflare',
  home: 'اتصل فقط (بدون استخراج)',
  works: 'استخرج الأعمال فقط',
  items: 'استخرج الحلقات/الفصول',
  servers_or_pages: 'مكتمل (سيرفرات/صفحات)',
};

function isConnectedButEmpty(res: SourceDeepTestResult): boolean {
  return (
    res.reachable &&
    res.status >= 200 &&
    res.status < 400 &&
    !res.cloudflareChallenge &&
    res.worksCount === 0
  );
}

function isFullSuccess(res: SourceDeepTestResult): boolean {
  if (!res.ok) return false;
  if (res.category === 'anime') {
    return (res.watchServersCount || 0) + (res.downloadServersCount || 0) > 0;
  }
  return res.episodesOrChaptersCount > 0 || (res.samplePagesCount || 0) > 0;
}

async function copyTextSafely(text: string): Promise<boolean> {
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to textarea copy inside restricted WebViews/iframes
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', 'true');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function StageRow({
  ok,
  warn,
  label,
  detail,
}: {
  ok: boolean;
  warn?: boolean;
  label: string;
  detail: string;
}) {
  return (
    <div
      className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[11px] ${
        ok
          ? 'bg-emerald-500/10 text-emerald-200'
          : warn
            ? 'bg-amber-500/10 text-amber-200'
            : 'bg-zinc-900/90 text-zinc-400'
      }`}
    >
      <span className="flex items-center gap-1.5 font-bold shrink-0">
        {ok ? (
          <CheckCircle2 size={13} className="text-emerald-400 shrink-0" />
        ) : warn ? (
          <AlertTriangle size={13} className="text-amber-400 shrink-0" />
        ) : (
          <XCircle size={13} className="text-rose-400/90 shrink-0" />
        )}
        <span>{label}</span>
      </span>
      <span className="font-mono text-[10px] truncate text-left" dir="ltr">
        {detail}
      </span>
    </div>
  );
}

function DirectChecklistCard({ res }: { res: SourceDeepTestResult }) {
  const connected = res.reachable && res.status >= 200 && res.status < 400 && !res.cloudflareChallenge;
  const worksOk = res.worksCount > 0;
  const itemsOk = res.episodesOrChaptersCount > 0;
  const endCount =
    res.category === 'anime'
      ? (res.watchServersCount || 0) + (res.downloadServersCount || 0)
      : res.samplePagesCount || 0;
  const endOk = endCount > 0;
  const connectedEmpty = isConnectedButEmpty(res);

  const stage4Label = res.category === 'anime' ? '4. السيرفرات' : '4. صفحات القراءة';
  const stage4Detail =
    res.category === 'anime'
      ? `مشاهدة: ${res.watchServersCount ?? 0} | تحميل: ${res.downloadServersCount ?? 0}`
      : `صفحات عيّنة: ${res.samplePagesCount ?? 0}`;

  return (
    <div className="bg-zinc-950/90 rounded-xl p-3 space-y-2 border border-sky-500/20">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-black text-sky-300 flex items-center gap-1.5">
          <ListChecks size={13} />
          <span>نتيجة الفحص المباشر من الجهاز</span>
        </span>
        <span
          className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
            isFullSuccess(res)
              ? 'bg-emerald-500/15 text-emerald-300'
              : res.cloudflareChallenge
                ? 'bg-amber-500/15 text-amber-300'
                : connectedEmpty
                  ? 'bg-orange-500/20 text-orange-300'
                  : worksOk
                    ? 'bg-sky-500/15 text-sky-300'
                    : 'bg-rose-500/15 text-rose-300'
          }`}
        >
          {STAGE_LABEL_AR[res.stageReached]}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        <StageRow
          ok={connected}
          warn={res.cloudflareChallenge}
          label="1. الاتصال"
          detail={
            res.cloudflareChallenge
              ? `HTTP ${res.status} · CF Challenge`
              : `HTTP ${res.status} · ${res.latencyMs}ms`
          }
        />
        <StageRow
          ok={worksOk}
          warn={connected && !worksOk}
          label="2. استخراج الأعمال"
          detail={`${res.worksCount} عمل`}
        />
        <StageRow
          ok={itemsOk}
          warn={worksOk && !itemsOk}
          label={res.category === 'anime' ? '3. الحلقات' : '3. الفصول'}
          detail={
            res.category === 'manga' && (res.lockedCount || 0) > 0
              ? `${res.episodesOrChaptersCount} (مقفلة: ${res.lockedCount})`
              : `${res.episodesOrChaptersCount}`
          }
        />
        <StageRow ok={endOk} warn={itemsOk && !endOk} label={stage4Label} detail={stage4Detail} />
      </div>

      {connectedEmpty && (
        <div className="rounded-lg bg-orange-500/10 border border-orange-500/25 px-2.5 py-2 text-[10px] text-orange-200 leading-relaxed">
          <strong className="text-orange-300">اتصل الموقع لكن بدون استخراج:</strong>{' '}
          غالباً الصفحة تُعرض عبر JavaScript، أو تغيّر تصميم الموقع/النطاق، أو أعاد صفحة تحقق خفيفة غير قابلة للقراءة بـ CapacitorHttp.
        </div>
      )}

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
  );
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

  const [runningDirectAll, setRunningDirectAll] = useState(false);
  const [runningDirectId, setRunningDirectId] = useState<string | null>(null);
  const [directDeepResults, setDirectDeepResults] = useState<Record<string, SourceDeepTestResult>>({});
  const [directError, setDirectError] = useState<string | null>(null);

  const [apkTargetUrl, setApkTargetUrl] = useState<string>('https://4v.yxqyziq.shop');
  const [apkTestingId, setApkTestingId] = useState<string | null>(null);
  const [apkCustomResult, setApkCustomResult] = useState<ApkDirectProbeResult | null>(null);

  const [copiedReport, setCopiedReport] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);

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

  const createDeviceDirectFetcher = (): DeepHttpFetcher => {
    return async (url, headers, timeoutMs, init): Promise<DeepHttpResult> => {
      const startedAt = Date.now();
      const method = init?.method === 'POST' ? 'POST' : 'GET';

      if (isNativeApk && typeof CapacitorHttp?.request === 'function') {
        try {
          const capRes = await CapacitorHttp.request({
            url,
            method,
            headers,
            ...(method === 'POST' && init?.body !== undefined ? { data: init.body } : {}),
            connectTimeout: timeoutMs,
            readTimeout: timeoutMs,
            responseType: 'text',
          });
          const latencyMs = Math.max(1, Date.now() - startedAt);
          const status = Number(capRes?.status || 0);
          const text =
            capRes?.data === undefined || capRes?.data === null
              ? ''
              : typeof capRes.data === 'string'
                ? capRes.data
                : JSON.stringify(capRes.data);
          const resolvedUrl = String(capRes?.url || url);
          let finalOrigin = '';
          try {
            finalOrigin = new URL(resolvedUrl).origin;
          } catch {}
          const cfChallenge = detectRealCloudflareChallenge(status, text, capRes?.headers);
          return {
            ok: status >= 200 && status < 400 && !cfChallenge,
            status,
            url: resolvedUrl,
            finalOrigin,
            latencyMs,
            text,
            cfChallenge,
          };
        } catch (err: any) {
          return {
            ok: false,
            status: 0,
            url,
            finalOrigin: '',
            latencyMs: Math.max(1, Date.now() - startedAt),
            text: '',
            cfChallenge: false,
            error: `خطأ شبكة APK: ${String(err?.message || 'غير معروف').slice(0, 120)}`,
          };
        }
      }

      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const res = await fetch(url, {
          method,
          headers,
          body: method === 'POST' ? init?.body : undefined,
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
          error: isAbort
            ? 'انتهت المهلة (Timeout)'
            : 'منع المتصفح الطلب بسبب CORS — افتح التشخيص داخل تطبيق Android APK للفحص الفعلي.',
        };
      } finally {
        clearTimeout(timer);
      }
    };
  };

  const runDirectDeepTest = async (sourceId?: string) => {
    setDirectError(null);
    if (sourceId) setRunningDirectId(sourceId);
    else setRunningDirectAll(true);

    try {
      const results = await runDeepSourcesDiagnostics({
        sourceId,
        category: categoryFilter,
        includeDisabled: true,
        timeoutMs: 7000,
        fetcher: createDeviceDirectFetcher(),
      });
      setDirectDeepResults((prev) => {
        const next = { ...prev };
        for (const item of results) {
          next[item.sourceId] = item;
          if (item.ok && item.finalOrigin && item.finalOrigin !== item.origin) {
            recordResolvedOriginRedirect(item.sourceId, item.origin, item.finalOrigin);
          }
        }
        return next;
      });
    } catch (err: any) {
      setDirectError(err?.message || 'تعذر تنفيذ الفحص المباشر من الجهاز.');
    } finally {
      setRunningDirectAll(false);
      setRunningDirectId(null);
    }
  };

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
      setDeepError('الفحص عبر الخادم يتطلب تسجيل الدخول بحساب مشرف أو مالك.');
      return;
    }
    setDeepError(null);
    if (sourceId) setRunningId(sourceId);
    else setRunningAll(true);

    try {
      const headers = await getAuthHeaders();
      const targetUrl = resolveApiUrl('/api/system/sources-deep-test');

      const invokeOne = async (targetSourceId: string | undefined, refreshRegistry: boolean) => {
        const res = await fetch(targetUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            sourceId: targetSourceId,
            category: categoryFilter,
            refresh: refreshRegistry,
          }),
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success) {
          throw new Error(
            json?.message || `تعذر تنفيذ الفحص عبر الخادم (HTTP ${res.status}).`,
          );
        }
        if (json.runtime) setDeepRuntime(String(json.runtime));
        const items: SourceDeepTestResult[] = Array.isArray(json.results) ? json.results : [];
        if (items.length > 0) {
          setDeepResults((prev) => {
            const next = { ...prev };
            for (const item of items) {
              next[item.sourceId] = item;
            }
            return next;
          });
        }
      };

      if (sourceId) {
        await invokeOne(sourceId, true);
        return;
      }

      // Run per-source in small batches so Cloudflare Workers never exceeds the 50-subrequest cap per invocation.
      const targets = getOrderedSources(categoryFilter === 'all' ? undefined : categoryFilter, {
        includeDisabled: true,
      });
      const batchErrors: string[] = [];
      const concurrency = 2;
      for (let i = 0; i < targets.length; i += concurrency) {
        const batch = targets.slice(i, i + concurrency);
        await Promise.all(
          batch.map(async (src, offset) => {
            try {
              await invokeOne(src.id, i === 0 && offset === 0);
            } catch (err: any) {
              batchErrors.push(`${src.id}: ${err?.message || 'فشل'}`);
            }
          }),
        );
      }
      if (batchErrors.length > 0) {
        setDeepError(`تعذر فحص ${batchErrors.length} مصدر عبر الخادم (${batchErrors.slice(0, 2).join(' · ')}).`);
      }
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

    if (isNativeApk && typeof CapacitorHttp?.get === 'function') {
      try {
        const capRes = await CapacitorHttp.get({
          url: cleanUrl,
          headers,
          connectTimeout: 8000,
          readTimeout: 8000,
          responseType: 'text',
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
        const titleSnippet = body
          .match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]
          ?.replace(/\s+/g, ' ')
          .trim()
          .slice(0, 60);
        const ok = status >= 200 && status < 400 && !cfChallenge;
        let diagnosis = '';
        if (ok) {
          diagnosis = `نجح الاتصال المباشر عبر CapacitorHttp (OkHttp) (${body.length} bytes). استخدم زر «اختبار مباشر» في البطاقات لاختبار استخراج الأعمال والسيرفرات.`;
        } else if (cfChallenge) {
          diagnosis = `وصل الطلب ولكن Cloudflare أعاد تحدي JavaScript/Turnstile — مكتبة CapacitorHttp (OkHttp) لا تشغّل JavaScript.`;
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

  const handleApkTestCustom = async () => {
    if (!apkTargetUrl.trim()) return;
    setApkTestingId('__custom__');
    const isMd = /api\.mangadex\.org/i.test(apkTargetUrl);
    const result = await runDirectDeviceProbe(apkTargetUrl, '__custom__', isMd);
    setApkCustomResult(result);
    setApkTestingId(null);
  };

  const directSummary = useMemo(() => {
    const vals: SourceDeepTestResult[] = Object.values(directDeepResults);
    return {
      total: vals.length,
      fullOk: vals.filter((v) => isFullSuccess(v)).length,
      connectedEmpty: vals.filter((v) => isConnectedButEmpty(v)).length,
      cf: vals.filter((v) => v.cloudflareChallenge).length,
      failed: vals.filter(
        (v) => !isFullSuccess(v) && !isConnectedButEmpty(v) && !v.cloudflareChallenge,
      ).length,
    };
  }, [directDeepResults]);

  const serverSummary = useMemo(() => {
    const vals: SourceDeepTestResult[] = Object.values(deepResults);
    return {
      total: vals.length,
      ok: vals.filter((v) => v.ok).length,
      cf: vals.filter((v) => v.cloudflareChallenge).length,
      failed: vals.filter((v) => !v.ok && !v.cloudflareChallenge).length,
    };
  }, [deepResults]);

  const buildDiagnosticReport = (): string => {
    const now = new Date();
    const lines: string[] = [];
    lines.push('=== تقرير تشخيص مصادر OtakuHub ===');
    lines.push(`التاريخ: ${now.toISOString()} (${now.toLocaleString('ar-EG')})`);
    lines.push(
      `البيئة: ${isNativeApk ? 'Android APK (CapacitorHttp / OkHttp)' : 'Web Browser (fetch)'}`,
    );
    lines.push(
      `السجل: v${registry.version} | إجمالي المصادر: ${registry.sources.length} | الفلتر: ${categoryFilter}`,
    );
    lines.push(
      `الملخص المباشر: تم فحص ${directSummary.total} | سليمة بالكامل ${directSummary.fullOk} | اتصلت بدون استخراج ${directSummary.connectedEmpty} | Cloudflare ${directSummary.cf} | غير مكتملة/فاشلة ${directSummary.failed}`,
    );
    if (serverSummary.total > 0) {
      lines.push(
        `الملخص من الخادم (${deepRuntime || 'server'}): تم فحص ${serverSummary.total} | سليمة ${serverSummary.ok} | Cloudflare ${serverSummary.cf} | فاشلة ${serverSummary.failed}`,
      );
    }
    lines.push('');

    const formatEntry = (tag: string, r: SourceDeepTestResult): string => {
      const originInfo =
        r.finalOrigin && r.finalOrigin !== r.origin ? `${r.origin} -> ${r.finalOrigin}` : r.origin;
      const tail =
        r.category === 'anime'
          ? `watch=${r.watchServersCount ?? 0} dl=${r.downloadServersCount ?? 0}`
          : `locked=${r.lockedCount ?? 0} pages=${r.samplePagesCount ?? 0}`;
      const extras = [
        r.cloudflareChallenge ? 'CF_CHALLENGE' : '',
        r.note ? `note=${r.note}` : '',
        r.error ? `err=${r.error}` : '',
      ]
        .filter(Boolean)
        .join(' | ');
      return `[${tag}] ${r.name} (${r.sourceId}) | ${r.category} | enabled=${r.enabled} | stage=${r.stageReached} | HTTP ${r.status} | ${r.latencyMs}ms | works=${r.worksCount} items=${r.episodesOrChaptersCount} ${tail} | ${originInfo}${extras ? ` | ${extras}` : ''}`;
    };

    const allIds = sources.map((s) => s.id);
    let wroteAny = false;
    lines.push('--- نتائج الفحص المباشر من الجهاز ---');
    for (const id of allIds) {
      const r = directDeepResults[id];
      if (!r) continue;
      wroteAny = true;
      lines.push(formatEntry('DIRECT', r));
    }
    if (!wroteAny) {
      lines.push('(لم يُشغَّل الفحص المباشر بعد)');
    }

    if (serverSummary.total > 0) {
      lines.push('');
      lines.push('--- نتائج الفحص من الخادم ---');
      for (const id of allIds) {
        const r = deepResults[id];
        if (!r) continue;
        lines.push(formatEntry('SERVER', r));
      }
    }

    if (apkCustomResult) {
      lines.push('');
      lines.push('--- فحص الرابط المخصص ---');
      lines.push(
        `[CUSTOM] ${apkCustomResult.origin} | ${apkCustomResult.runtime} | HTTP ${apkCustomResult.status} | ${apkCustomResult.latencyMs}ms | ${apkCustomResult.bytes}B | cf=${apkCustomResult.cloudflareChallenge} | ${apkCustomResult.diagnosis}`,
      );
    }

    lines.push('');
    lines.push('=== نهاية التقرير ===');
    return lines.join('\n');
  };

  const handleCopyReport = async () => {
    const reportText = buildDiagnosticReport();
    const ok = await copyTextSafely(reportText);
    if (ok) {
      setCopiedReport(true);
      setCopyFeedback('تم نسخ التقرير الكامل — الصقه هنا أو أرسله للدعم.');
      setTimeout(() => {
        setCopiedReport(false);
        setCopyFeedback(null);
      }, 3000);
    } else {
      setCopyFeedback('تعذر النسخ التلقائي على هذا الجهاز.');
      setTimeout(() => setCopyFeedback(null), 3000);
    }
  };

  return (
    <div className="space-y-4">
      {/* Direct On-Device Full Extraction Checklist & Report */}
      <div className="bg-zinc-900/90 rounded-2xl p-4 space-y-3 border border-sky-500/25">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-sm font-black text-white flex items-center gap-2">
              <Smartphone size={16} className="text-sky-400" />
              <span>قائمة فحوصات المصادر المباشرة من التطبيق (بدون الويب)</span>
            </h3>
            <p className="text-[11px] text-zinc-400 leading-relaxed max-w-3xl">
              البيئة الحالية:{' '}
              <span className={isNativeApk ? 'text-emerald-400 font-bold' : 'text-amber-300 font-bold'}>
                {isNativeApk
                  ? 'Android APK (CapacitorHttp / OkHttp مفعّل)'
                  : 'متصفح ويب (CapacitorHttp غير متاح — يتأثر بـ CORS)'}
              </span>
              . يختبر هذا الفحص 4 مراحل فعلية لكل مصدر من جهازك مباشرة:
              <span className="text-zinc-200 font-bold">
                {' '}1) الاتصال ← 2) الأعمال ← 3) الحلقات/الفصول ← 4) السيرفرات/صفحات القراءة
              </span>
              ، ويكشف فوراً المصادر التي تتصل (HTTP 200) دون أن تستخرج شيئاً.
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
              onClick={() => runDirectDeepTest()}
              disabled={runningDirectAll}
              className="min-h-[42px] px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-black text-xs font-black flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <ListChecks size={15} className={runningDirectAll ? 'animate-pulse' : ''} />
              <span>{runningDirectAll ? 'جاري فحص المصادر...' : 'فحص جميع المصادر مباشرة'}</span>
            </button>

            <button
              type="button"
              onClick={handleCopyReport}
              className={`min-h-[42px] px-4 rounded-xl text-xs font-black flex items-center gap-2 cursor-pointer transition border ${
                copiedReport
                  ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                  : 'bg-zinc-800 hover:bg-zinc-700 border-zinc-700 text-white'
              }`}
            >
              {copiedReport ? <Check size={15} /> : <Copy size={15} />}
              <span>{copiedReport ? 'تم نسخ التقرير' : 'نسخ التقرير الكامل'}</span>
            </button>
          </div>
        </div>

        {copyFeedback && (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-[11px] font-bold text-emerald-200">
            {copyFeedback}
          </div>
        )}

        {directError && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs font-bold text-rose-200">
            {directError}
          </div>
        )}

        {(() => {
          const healed = getDiscoveredRedirectsSnapshot();
          if (healed.length === 0) return null;
          return (
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3 py-2 space-y-1">
              <div className="text-[11px] font-black text-emerald-300">
                نطاقات تم تحديثها تلقائياً (شفاء ذاتي دون إعادة بناء APK):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {healed.map((h) => (
                  <span
                    key={`${h.sourceId}-${h.toOrigin}`}
                    dir="ltr"
                    className="text-[10px] font-mono bg-zinc-950/80 text-emerald-200 px-2 py-0.5 rounded-md border border-emerald-500/20"
                  >
                    {h.sourceId}: {h.fromOrigin.replace(/^https?:\/\//, '')} → {h.toOrigin.replace(/^https?:\/\//, '')}
                  </span>
                ))}
              </div>
            </div>
          );
        })()}

        {directSummary.total > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            <div className="bg-zinc-950 rounded-xl p-2.5">
              <span className="text-[10px] text-zinc-400 block">تم فحصها</span>
              <strong className="text-base font-black text-white font-mono">{directSummary.total}</strong>
            </div>
            <div className="bg-zinc-950 rounded-xl p-2.5">
              <span className="text-[10px] text-zinc-400 block">سليمة بالكامل</span>
              <strong className="text-base font-black text-emerald-400 font-mono">{directSummary.fullOk}</strong>
            </div>
            <div className="bg-zinc-950 rounded-xl p-2.5 border border-orange-500/25">
              <span className="text-[10px] text-orange-300 block">اتصلت بدون استخراج</span>
              <strong className="text-base font-black text-orange-400 font-mono">
                {directSummary.connectedEmpty}
              </strong>
            </div>
            <div className="bg-zinc-950 rounded-xl p-2.5">
              <span className="text-[10px] text-zinc-400 block">Cloudflare</span>
              <strong className="text-base font-black text-amber-400 font-mono">{directSummary.cf}</strong>
            </div>
            <div className="bg-zinc-950 rounded-xl p-2.5">
              <span className="text-[10px] text-zinc-400 block">غير مكتملة / فاشلة</span>
              <strong className="text-base font-black text-rose-400 font-mono">{directSummary.failed}</strong>
            </div>
          </div>
        )}

        {/* Quick Custom URL Ping */}
        <div className="pt-2 border-t border-zinc-800/80 space-y-2">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              dir="ltr"
              value={apkTargetUrl}
              onChange={(e) => setApkTargetUrl(e.target.value)}
              placeholder="https://4v.yxqyziq.shop"
              className="flex-1 min-h-[40px] px-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-zinc-100 focus:outline-none focus:border-sky-500/60"
            />
            <button
              type="button"
              onClick={handleApkTestCustom}
              disabled={apkTestingId === '__custom__'}
              className="min-h-[40px] px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-sky-300 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Activity size={14} className={apkTestingId === '__custom__' ? 'animate-spin' : ''} />
              <span>{apkTestingId === '__custom__' ? 'جاري الاختبار...' : 'اختبر رابطاً مخصصاً'}</span>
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
                  <span className="bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded-md">
                    Cloudflare Challenge
                  </span>
                )}
              </div>
              <p className="text-[11px] opacity-90">{apkCustomResult.diagnosis}</p>
              {apkCustomResult.titleSnippet && (
                <p className="text-[10px] font-mono opacity-75">Title: {apkCustomResult.titleSnippet}</p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Optional Server-Side Deep Test (Admin / Staff) */}
      <div className="bg-zinc-900/90 rounded-2xl p-4 space-y-3 border border-zinc-800">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-black text-white flex items-center gap-2">
              <Server size={16} className="text-rose-400" />
              <span>مقارنة مع الفحص عبر الخادم (للمشرفين فقط)</span>
            </h3>
            <p className="text-[11px] text-zinc-400 mt-1">
              يفحص نفس المصادر من الخادم لمقارنة ما يعمل من هاتفك مقابل ما يعمل من الخادم.
              {deepRuntime && <span className="text-zinc-300 font-mono mr-2">[{deepRuntime}]</span>}
            </p>
          </div>
          <button
            type="button"
            onClick={() => runDeepTest()}
            disabled={runningAll || !isStaff}
            className="min-h-[40px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black flex items-center gap-2 cursor-pointer disabled:opacity-50 shrink-0"
          >
            <RefreshCw size={14} className={runningAll ? 'animate-spin' : ''} />
            <span>{runningAll ? 'جاري فحص الخادم...' : 'فحص جميع المصادر عبر الخادم'}</span>
          </button>
        </div>

        {serverSummary.total > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="bg-zinc-950 rounded-xl p-2.5">
              <span className="text-[10px] text-zinc-400 block">تم فحصها</span>
              <strong className="text-base font-black text-white font-mono">{serverSummary.total}</strong>
            </div>
            <div className="bg-zinc-950 rounded-xl p-2.5">
              <span className="text-[10px] text-zinc-400 block">سليمة وتعمل</span>
              <strong className="text-base font-black text-emerald-400 font-mono">{serverSummary.ok}</strong>
            </div>
            <div className="bg-zinc-950 rounded-xl p-2.5">
              <span className="text-[10px] text-zinc-400 block">محجوبة بـ Cloudflare</span>
              <strong className="text-base font-black text-amber-400 font-mono">{serverSummary.cf}</strong>
            </div>
            <div className="bg-zinc-950 rounded-xl p-2.5">
              <span className="text-[10px] text-zinc-400 block">فاشلة / تحتاج مراجعة</span>
              <strong className="text-base font-black text-rose-400 font-mono">{serverSummary.failed}</strong>
            </div>
          </div>
        )}

        {deepError && (
          <div className="bg-rose-500/10 border border-rose-500/30 text-rose-200 rounded-xl p-3 text-xs font-bold">
            {deepError}
          </div>
        )}
      </div>

      {/* Per-source Cards with Direct 4-stage Checklist */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {sources.map((src) => {
          const directRes = directDeepResults[src.id];
          const res = deepResults[src.id];
          const isDirectTestingThis = runningDirectId === src.id || runningDirectAll;
          const isTestingThis = runningId === src.id || runningAll;

          const cardBorder = directRes
            ? isFullSuccess(directRes)
              ? 'border-emerald-500/35'
              : isConnectedButEmpty(directRes)
                ? 'border-orange-500/40'
                : directRes.cloudflareChallenge
                  ? 'border-amber-500/35'
                  : 'border-rose-500/35'
            : res
              ? res.ok
                ? 'border-emerald-500/25'
                : res.cloudflareChallenge
                  ? 'border-amber-500/30'
                  : 'border-rose-500/30'
              : 'border-zinc-800';

          return (
            <div
              key={src.id}
              className={`bg-zinc-900/90 rounded-2xl p-4 space-y-3 border ${cardBorder} ${!src.enabled ? 'opacity-75' : ''}`}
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
                    onClick={() => runDirectDeepTest(src.id)}
                    disabled={isDirectTestingThis}
                    title="اختبار المراحل الأربع مباشرة من جهازك"
                    className="min-h-[38px] px-2.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 text-[11px] font-bold cursor-pointer flex items-center gap-1 disabled:opacity-50"
                  >
                    <Smartphone size={12} />
                    <span>{isDirectTestingThis ? 'جاري...' : 'اختبار مباشر'}</span>
                  </button>

                  {isStaff && (
                    <button
                      type="button"
                      onClick={() => runDeepTest(src.id)}
                      disabled={isTestingThis}
                      className="min-h-[38px] px-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white text-[11px] font-bold cursor-pointer flex items-center gap-1 disabled:opacity-50"
                    >
                      <RefreshCw size={12} className={isTestingThis ? 'animate-spin' : ''} />
                      <span>خادم</span>
                    </button>
                  )}
                </div>
              </div>

              {src.notes && <p className="text-[11px] text-zinc-400 leading-snug">{src.notes}</p>}

              {directRes && <DirectChecklistCard res={directRes} />}

              {res && (
                <div className="bg-zinc-950/90 rounded-xl p-3 space-y-2 text-[11px] border border-zinc-800/80">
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
                        خادم: {STAGE_LABEL_AR[res.stageReached]}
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
                          <strong className="text-xs font-mono text-emerald-300">
                            {res.watchServersCount ?? 0}
                          </strong>
                        </div>
                        <div className="bg-zinc-900 rounded-lg px-2 py-1.5">
                          <span className="text-[10px] text-zinc-400 flex items-center gap-1">
                            <Download size={10} /> التحميل
                          </span>
                          <strong className="text-xs font-mono text-cyan-300">
                            {res.downloadServersCount ?? 0}
                          </strong>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="bg-zinc-900 rounded-lg px-2 py-1.5">
                          <span className="text-[10px] text-zinc-400 flex items-center gap-1">
                            <Lock size={10} /> مقفلة
                          </span>
                          <strong
                            className={`text-xs font-mono ${
                              (res.lockedCount || 0) > 0 ? 'text-amber-300' : 'text-zinc-300'
                            }`}
                          >
                            {res.lockedCount ?? 0}
                          </strong>
                        </div>
                        <div className="bg-zinc-900 rounded-lg px-2 py-1.5">
                          <span className="text-[10px] text-zinc-400 block">صفحات عيّنة</span>
                          <strong className="text-xs font-mono text-cyan-300">
                            {res.samplePagesCount ?? 0}
                          </strong>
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
