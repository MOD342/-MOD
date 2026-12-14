/// <reference types="vite/client" />
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { AuthProvider } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { GlobalErrorBoundary } from './components/GlobalErrorBoundary';
import { clientCache } from './utils/clientCache';
import { initGlobalErrorTelemetry, recordTelemetryError } from './utils/errorTelemetry';
import {
  DEFAULT_PRODUCTION_API_URL,
  getEffectivePermanentApiUrl,
  hasModernWatchServers,
  isEphemeralCloudHost,
  isRunningInAPKOrExternalShell,
  resolveApiBaseHost,
  resolveApiUrl,
  rewriteRelativeApiUrlsInPayload,
} from './utils/apiUrl';
import { installExternalNavigationBridge } from './utils/externalNavigation';
import { initViewportAndCutoutTracking } from './utils/viewportMetrics';
import { initTvRemoteNavigation } from './utils/tvRemoteNavigation';

export { isRunningInAPKOrExternalShell };

const originalFetch = window.fetch.bind(window);
export const rawNativeFetch = originalFetch;

try {
  initGlobalErrorTelemetry();
  installExternalNavigationBridge();
  initViewportAndCutoutTracking();
  initTvRemoteNavigation();
} catch {}

if (typeof document !== 'undefined') {
  const isEditableTarget = (target: EventTarget | null): boolean => {
    if (!target || typeof (target as HTMLElement).closest !== 'function') return false;
    return Boolean(
      (target as HTMLElement).closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]'),
    );
  };
  const guardNonInputEvent = (event: Event) => {
    if (!isEditableTarget(event.target)) {
      event.preventDefault();
    }
  };
  document.addEventListener('selectstart', guardNonInputEvent);
  document.addEventListener('contextmenu', guardNonInputEvent);
  document.addEventListener('copy', guardNonInputEvent);
  document.addEventListener('cut', guardNonInputEvent);
}

// تنظيف أي حالة تعطل أو روابط معاينة سحابية مؤقتة من التخزين المحلي عند بدء التطبيق
try {
  clientCache.cleanLegacyCacheOnly();
  localStorage.removeItem('is_api_unreachable');
  const storedCustomHost = localStorage.getItem('custom_api_host');
  if (storedCustomHost && isEphemeralCloudHost(storedCustomHost)) {
    localStorage.removeItem('custom_api_host');
  }
} catch {}

function extractApiRelativePath(urlString: string): string {
  if (!urlString) return '';
  if (urlString.startsWith('/api')) return urlString;
  const idx = urlString.indexOf('/api/');
  return idx !== -1 ? urlString.slice(idx) : urlString;
}

function resolveFetchInput(input: RequestInfo | URL): RequestInfo | URL {
  if (typeof input === 'string') {
    return resolveApiUrl(input);
  }
  if (input instanceof URL) {
    const asString = input.toString();
    if (asString.startsWith('/api')) {
      return resolveApiUrl(asString);
    }
    return input;
  }
  if (typeof Request !== 'undefined' && input instanceof Request) {
    const rawUrl = input.url || '';
    // إذا كان Request يشير إلى الأصل المحلي (/api/...) نقوم بتحويله لرابط الخادم الخارجي الثابت
    if (typeof window !== 'undefined' && rawUrl.startsWith(`${window.location.origin}/api`)) {
      const relativeApi = rawUrl.slice(window.location.origin.length);
      const targetUrl = resolveApiUrl(relativeApi);
      if (targetUrl !== relativeApi) {
        return new Request(targetUrl, input);
      }
    }
  }
  return input;
}

function isCorruptedRecentEpisodesPayload(items: unknown): boolean {
  if (!Array.isArray(items) || items.length === 0) return true;
  let missingPosters = 0;
  for (const item of items) {
    if (!item || typeof item !== 'object') {
      missingPosters++;
      continue;
    }
    const obj = item as Record<string, any>;
    const t = String(obj.animeId?.title || obj.title || '').trim();
    if (
      /^\d{1,2}:\d{2}\s+/.test(t) ||
      /^(?:TV|OVA|ONA|OLA|Movie|Special)(?:[\s·\-:]*\d+(?:\.\d+)?)?$/i.test(t) ||
      /^\d+(?:\.\d+)?$/.test(t)
    ) {
      return true;
    }
    const p = String(
      obj.animeId?.posterUrl || obj.posterUrl || obj.imageUrl || obj.thumbnailUrl || '',
    ).trim();
    if (!/^https?:\/\//i.test(p) || p.includes('item.poster')) {
      missingPosters++;
    }
  }
  return missingPosters >= Math.ceil(items.length * 0.5);
}

function sanitizeCorruptedDashboardRecent(apiRelativePath: string, parsedJson: any): boolean {
  if (
    apiRelativePath.startsWith('/api/dashboard') &&
    parsedJson?.data &&
    Array.isArray(parsedJson.data.recentEpisodes) &&
    parsedJson.data.recentEpisodes.length > 0 &&
    isCorruptedRecentEpisodesPayload(parsedJson.data.recentEpisodes)
  ) {
    parsedJson.data.recentEpisodes = [];
    return true;
  }
  return false;
}

function isEmptyApiJsonPayload(apiRelativePath: string, parsedJson: any): boolean {
  if (!parsedJson || typeof parsedJson !== 'object') return true;
  if (parsedJson.success === false) return true;
  if (apiRelativePath.startsWith('/api/dashboard')) {
    const d = parsedJson.data;
    if (!d || typeof d !== 'object') return true;
    const hasTop = Array.isArray(d.top5) && d.top5.length > 0;
    const hasRecent =
      Array.isArray(d.recentEpisodes) && !isCorruptedRecentEpisodesPayload(d.recentEpisodes);
    const hasPopular = Array.isArray(d.popular) && d.popular.length > 0;
    const hasSeason = Array.isArray(d.currentSeason) && d.currentSeason.length > 0;
    return !(hasTop && (hasRecent || hasPopular || hasSeason));
  }
  if (apiRelativePath.startsWith('/api/anime/recent')) {
    return isCorruptedRecentEpisodesPayload(parsedJson.data);
  }
  if (
    apiRelativePath.startsWith('/api/anime/season') ||
    apiRelativePath.startsWith('/api/anime/movies') ||
    apiRelativePath.startsWith('/api/anime/top') ||
    apiRelativePath.startsWith('/api/anime/servers') ||
    apiRelativePath.startsWith('/api/anime/characters')
  ) {
    return !Array.isArray(parsedJson.data) || parsedJson.data.length === 0;
  }
  if (apiRelativePath.startsWith('/api/anime/character')) {
    return !parsedJson.data || typeof parsedJson.data !== 'object';
  }
  return false;
}

function isIncompleteAnimeDetailsResponse(apiRelativePath: string, parsedJson: any): boolean {
  if (!apiRelativePath.startsWith('/api/anime/details/')) return false;
  const d = parsedJson?.data;
  if (!d || typeof d !== 'object' || !String(d.title || '').trim()) return true;
  if (d.isDubbed || /قادم|upcoming|not_yet_released/i.test(String(d.status || ''))) return false;
  return !Array.isArray(d.episodes) || d.episodes.length === 0;
}

// معترض الشبكة الهجين لتطبيق الـ APK: يوجه طلبات /api إلى VITE_API_URL أو المضيف الثابت مع CapacitorHttp وطبقة بديلة تلقائية
async function smartFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const urlString =
    typeof input === 'string'
      ? input
      : input instanceof URL
      ? input.toString()
      : input && typeof (input as Request).url === 'string'
      ? (input as Request).url
      : '';

  if (urlString && urlString.includes('/api/')) {
    const isNativeApk = Capacitor.isNativePlatform();
    const isApkLocalShell = isRunningInAPKOrExternalShell();
    const configuredHost = resolveApiBaseHost();
    const apiRelativePath = extractApiRelativePath(urlString);

    const rawPathname = apiRelativePath.split('?')[0];
    const isAiChatEndpoint = rawPathname === '/api/ai/chat';
    const isStreamingOrBinaryEndpoint =
      rawPathname === '/api/anime/download-stream' ||
      rawPathname === '/api/anime/stream-proxy' ||
      rawPathname === '/api/anime/download' ||
      rawPathname.startsWith('/api/anime/play-stream/') ||
      rawPathname === '/api/manga/image-proxy';

    if (isStreamingOrBinaryEndpoint) {
      const resolvedStreamInput = resolveFetchInput(input);
      const streamLabel =
        typeof resolvedStreamInput === 'string'
          ? resolvedStreamInput
          : resolvedStreamInput instanceof URL
          ? resolvedStreamInput.toString()
          : (resolvedStreamInput as Request).url || '';
      const streamInit = init ? { ...init } : undefined;
      if (
        streamInit &&
        streamLabel.startsWith('http') &&
        typeof window !== 'undefined' &&
        !streamLabel.startsWith(window.location.origin)
      ) {
        streamInit.credentials = 'omit';
      }
      return originalFetch(resolvedStreamInput, streamInit);
    }

    const isNonFallbackResolveEndpoint =
      rawPathname === '/api/anime/resolve-download' ||
      rawPathname === '/api/anime/resolve-play' ||
      rawPathname === '/api/anime/extract';

    // داخل حزمة APK بدون خادم خلفي ثابت مهيأ، استخدم المحرك المباشر فوراً (ما عدا الدردشة الحية وتجهيز الروابط المباشرة)
    if (
      isApkLocalShell &&
      !configuredHost &&
      apiRelativePath.startsWith('/api/') &&
      !isAiChatEndpoint &&
      !isNonFallbackResolveEndpoint
    ) {
      const { handleFrontendFallback } = await import('./utils/frontendFallback');
      const fbRes = await handleFrontendFallback(apiRelativePath, init);
      if (fbRes) return fbRes;
    }

    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (
      isOffline &&
      apiRelativePath.startsWith('/api/') &&
      !isAiChatEndpoint &&
      !isNonFallbackResolveEndpoint
    ) {
      const { handleFrontendFallback } = await import('./utils/frontendFallback');
      const fbRes = await handleFrontendFallback(apiRelativePath, init);
      if (fbRes) return fbRes;
    }

    const resolvedInput = resolveFetchInput(input);
    const resolvedUrlLabel =
      typeof resolvedInput === 'string'
        ? resolvedInput
        : resolvedInput instanceof URL
        ? resolvedInput.toString()
        : (resolvedInput as Request).url || urlString;

    const isServersEndpoint = rawPathname === '/api/anime/servers';
    const isMangaEndpoint = rawPathname.startsWith('/api/manga/');
    const isLongCatalogEndpoint =
      isMangaEndpoint || rawPathname.startsWith('/api/anime/details/');
    const timeoutMs = isOffline
      ? 1200
      : isNonFallbackResolveEndpoint
      ? 4500
      : isMangaEndpoint
      ? 4800
      : isAiChatEndpoint
      ? 15000
      : isLongCatalogEndpoint
      ? 4800
      : isServersEndpoint
      ? 4500
      : 3400;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    let bestLegacyServersResponse: Response | null = null;
    let primaryBackendRespondedJson = false;
    let primaryDetailsFallbackResponse: Response | null = null;

    const buildSafeOptions = (signal?: AbortSignal, crossOrigin = false): RequestInit => {
      const fetchOptions: RequestInit = init ? { ...init } : {};
      if (
        fetchOptions.headers &&
        typeof fetchOptions.headers === 'object' &&
        !(fetchOptions.headers instanceof Headers) &&
        !Array.isArray(fetchOptions.headers)
      ) {
        const cleanHeaders: Record<string, string> = {};
        for (const [k, v] of Object.entries(fetchOptions.headers)) {
          const lowerK = k.toLowerCase();
          if (lowerK !== 'cache-control' && lowerK !== 'pragma') {
            cleanHeaders[k] = String(v);
          }
        }
        fetchOptions.headers = cleanHeaders;
      }
      if (signal && !fetchOptions.signal) {
        fetchOptions.signal = signal;
      }
      if (crossOrigin) {
        fetchOptions.credentials = 'omit';
      } else if (!fetchOptions.credentials) {
        fetchOptions.credentials = 'same-origin';
      }
      return fetchOptions;
    };

    try {
      const fetchOptions = buildSafeOptions(
        controller.signal,
        resolvedUrlLabel.startsWith('http') &&
          typeof window !== 'undefined' &&
          !resolvedUrlLabel.startsWith(window.location.origin),
      );

      const maxAttempts = 1;
      let res: Response | null = null;
      let contentType = '';
      let lastFetchErr: any = null;

      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        try {
          res = await originalFetch(resolvedInput, fetchOptions);
          contentType = res.headers.get('content-type') || '';
          lastFetchErr = null;
          break;
        } catch (fetchErr: any) {
          lastFetchErr = fetchErr;
          throw fetchErr;
        }
      }

      if (lastFetchErr || !res) {
        throw lastFetchErr || new Error('Network request failed');
      }

      if (res.headers.get('x-hybrid-fallback') === '1') {
        const { handleFrontendFallback } = await import('./utils/frontendFallback');
        const fbRes = await handleFrontendFallback(apiRelativePath, init);
        return fbRes || res;
      }

      if (
        (isAiChatEndpoint ||
          isNonFallbackResolveEndpoint ||
          rawPathname === '/api/manga/pages' ||
          rawPathname === '/api/anime/translate-synopsis' ||
          rawPathname.startsWith('/api/anime/pictures') ||
          rawPathname === '/api/anime/genres' ||
          rawPathname === '/api/manga/genres') &&
        contentType.includes('application/json')
      ) {
        return res;
      }

      if (contentType.includes('application/json') && res.status >= 200 && res.status < 300) {
        primaryBackendRespondedJson = true;
        try {
          const cloned = res.clone();
          const parsed = await cloned.json();
          if (parsed && parsed.hybridFallback === true) {
            const { handleFrontendFallback } = await import('./utils/frontendFallback');
            const fbRes = await handleFrontendFallback(apiRelativePath, init);
            return fbRes || res;
          }
          if (!isEmptyApiJsonPayload(apiRelativePath, parsed)) {
            if (isServersEndpoint && !hasModernWatchServers(parsed?.data)) {
              bestLegacyServersResponse = res;
            } else if (isIncompleteAnimeDetailsResponse(apiRelativePath, parsed)) {
              primaryDetailsFallbackResponse = res;
            } else if (sanitizeCorruptedDashboardRecent(apiRelativePath, parsed)) {
              return new Response(JSON.stringify(parsed), {
                status: res.status,
                headers: { 'Content-Type': 'application/json; charset=utf-8' },
              });
            } else {
              return res;
            }
          } else if (isServersEndpoint && !isNativeApk) {
            // Same-origin full-stack backend already ran OkAnime + Anime4up and found 0 servers -> return cleanly instead of hanging 30s on double fallbacks
            return res;
          }
        } catch {
          return res;
        }
      } else if (contentType.includes('text/html') || res.status >= 400) {
        recordTelemetryError({
          source: 'network',
          severity: res.status >= 500 ? 'error' : 'warning',
          title: `استجابة خادم غير مكتملة (${res.status})`,
          message: `المسار ${apiRelativePath} أرجع رمز ${res.status} — تم التحويل للمحرك البديل.`,
          url: resolvedUrlLabel,
          statusCode: res.status,
        });
      }
    } catch (err: any) {
      // في تطبيق الـ APK عند تعذر fetch بسبب CORS/شبكة، نجرب CapacitorHttp الأصلي لخادم Cloudflare / الخادم الخلفي أولاً
      if (isNativeApk && resolvedUrlLabel.startsWith('http')) {
        try {
          const method = (init?.method || 'GET').toUpperCase();
          let parsedBody: any = undefined;
          if (init?.body && typeof init.body === 'string') {
            try {
              parsedBody = JSON.parse(init.body);
            } catch {
              parsedBody = init.body;
            }
          }
          const forwardedCapHeaders: Record<string, string> = {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          };
          if (init?.headers) {
            if (init.headers instanceof Headers) {
              init.headers.forEach((v, k) => { forwardedCapHeaders[k] = v; });
            } else if (Array.isArray(init.headers)) {
              for (const [k, v] of init.headers) forwardedCapHeaders[k] = String(v);
            } else if (typeof init.headers === 'object') {
              for (const [k, v] of Object.entries(init.headers)) {
                forwardedCapHeaders[k] = String(v);
              }
            }
          }
          const capRes = await CapacitorHttp.request({
            url: resolvedUrlLabel,
            method,
            headers: forwardedCapHeaders,
            data: parsedBody,
            connectTimeout: isAiChatEndpoint ? 20000 : 12000,
            readTimeout: isAiChatEndpoint ? 20000 : 12000,
          });
          if (capRes && capRes.data) {
            let payload: any = capRes.data;
            if (typeof capRes.data === 'string') {
              try {
                payload = JSON.parse(capRes.data);
              } catch {
                payload = null;
              }
            }
            if (!payload) throw new Error('Invalid JSON from native HTTP');
            if (isAiChatEndpoint) {
              return new Response(JSON.stringify(payload), {
                status: capRes.status || 200,
                headers: { 'Content-Type': 'application/json; charset=utf-8' },
              });
            }
            if (capRes.status >= 200 && capRes.status < 300 && !isEmptyApiJsonPayload(apiRelativePath, payload)) {
              const capResponse = new Response(JSON.stringify(payload), {
                status: capRes.status,
                headers: { 'Content-Type': 'application/json; charset=utf-8' },
              });
              if (isServersEndpoint && !hasModernWatchServers(payload?.data)) {
                bestLegacyServersResponse = capResponse;
              } else {
                return capResponse;
              }
            }
          }
        } catch {}
      }

      recordTelemetryError({
        source: 'network',
        severity: 'error',
        title: 'تعذر الاتصال بالخادم الخلفي (Network / CORS / Timeout)',
        message: err?.message || `فشل جلب ${apiRelativePath}`,
        url: resolvedUrlLabel,
        stack: err?.stack,
      });
    } finally {
      clearTimeout(timeoutId);
    }

    if (isAiChatEndpoint) {
      return new Response(
        JSON.stringify({
          success: false,
          message: 'تعذر الاتصال بخادم الدردشة الآن. تأكد من الاتصال وأعد المحاولة.',
        }),
        {
          status: 503,
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
        },
      );
    }

    // إذا رد الخادم المحلي فعلياً بسيرفرات قديمة على صفحة مشاهدة الويب، نختصر مهلة المصدر السحابي ولا نغرق المستخدم بانتظار مزدوج
    if (primaryBackendRespondedJson && isServersEndpoint && bestLegacyServersResponse && !isNativeApk) {
      return bestLegacyServersResponse;
    }

    // طبقة صمود سحابية: عند تعطل الخادم المحلي أو عدم رده، نجرب الخادم السحابي الدائم بمهلة سريعة
    let workerAttempted = false;
    const productionBase = getEffectivePermanentApiUrl();
    const alreadyTargetedProduction =
      Boolean(productionBase) && resolvedUrlLabel.startsWith(productionBase);
    if (
      !isOffline &&
      productionBase &&
      apiRelativePath.startsWith('/api/') &&
      !alreadyTargetedProduction
    ) {
      workerAttempted = true;
      const workerUrl = `${productionBase}${apiRelativePath}`;
      const workerController = new AbortController();
      const workerTimer = setTimeout(
        () => workerController.abort(),
        isNonFallbackResolveEndpoint || isServersEndpoint ? 3200 : 3400,
      );
      try {
        const workerOpts = buildSafeOptions(
          init?.signal ? undefined : workerController.signal,
          true,
        );
        if (init?.signal) {
          workerOpts.signal = init.signal;
        }
        const workerRes = await originalFetch(workerUrl, workerOpts);
        const workerCt = workerRes.headers.get('content-type') || '';
        if (workerRes.ok && workerCt.includes('application/json')) {
          const parsedWorker = await workerRes.json();
          const workerDetailsIncomplete = isIncompleteAnimeDetailsResponse(apiRelativePath, parsedWorker);
          const hasWorkerPayload =
            parsedWorker &&
            typeof parsedWorker === 'object' &&
            !workerDetailsIncomplete &&
            (isNonFallbackResolveEndpoint
              ? parsedWorker.success === true || parsedWorker.isDead === true || parsedWorker.data?.isDead === true
              : !isEmptyApiJsonPayload(apiRelativePath, parsedWorker));
          if (hasWorkerPayload) {
            sanitizeCorruptedDashboardRecent(apiRelativePath, parsedWorker);
            const rewritten = rewriteRelativeApiUrlsInPayload(parsedWorker, productionBase);
            const wrappedRes = new Response(JSON.stringify(rewritten), {
              status: workerRes.status,
              headers: { 'Content-Type': 'application/json; charset=utf-8' },
            });
            if (isServersEndpoint) {
              if (hasModernWatchServers(rewritten?.data)) {
                return wrappedRes;
              }
              if (!bestLegacyServersResponse) {
                bestLegacyServersResponse = wrappedRes;
              }
            } else {
              return wrappedRes;
            }
          }
        }
      } catch {
      } finally {
        clearTimeout(workerTimer);
      }
    }

    // في حال تعذر الوصول للخادم الثابت أو عادت بيانات فارغة، يتولى محرك الجلب المباشر المهمة دون تعطل الواجهة
    const { handleFrontendFallback } = await import('./utils/frontendFallback');
    const fbInit: RequestInit = workerAttempted
      ? {
          ...(init || {}),
          headers: {
            ...((init?.headers && !(init.headers instanceof Headers) && !Array.isArray(init.headers))
              ? (init.headers as Record<string, string>)
              : {}),
            'x-skip-worker-fallback': '1',
          },
        }
      : (init || {});
    const fbRes = await handleFrontendFallback(apiRelativePath, fbInit);
    if (fbRes) {
      if (isServersEndpoint && bestLegacyServersResponse) {
        try {
          const fbJson = await fbRes.clone().json();
          if (hasModernWatchServers(fbJson?.data)) {
            return fbRes;
          }
          if (!Array.isArray(fbJson?.data) || fbJson.data.length === 0) {
            return bestLegacyServersResponse;
          }
        } catch {
          return bestLegacyServersResponse;
        }
      }
      if (primaryDetailsFallbackResponse) {
        try {
          const fbJson = await fbRes.clone().json();
          if (isIncompleteAnimeDetailsResponse(apiRelativePath, fbJson)) {
            return primaryDetailsFallbackResponse;
          }
        } catch {}
      }
      return fbRes;
    }

    if (bestLegacyServersResponse) {
      return bestLegacyServersResponse;
    }
    if (primaryDetailsFallbackResponse) {
      return primaryDetailsFallbackResponse;
    }

    return originalFetch(resolvedInput, init);
  }

  return originalFetch(input, init);
}

try {
  Object.defineProperty(window, 'fetch', {
    value: smartFetch,
    writable: true,
    configurable: true,
    enumerable: true,
  });
} catch {
  try {
    (window as any).fetch = smartFetch;
  } catch {}
}

createRoot(document.getElementById('root')!).render(
  <GlobalErrorBoundary>
    <ThemeProvider>
      <AuthProvider>
        <App />
      </AuthProvider>
    </ThemeProvider>
  </GlobalErrorBoundary>,
);
