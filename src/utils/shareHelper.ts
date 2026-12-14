export const PUBLIC_APP_SHARE_URL =
  'https://ais-pre-n66z4zqpsskq4rqmdhuz4r-358090555339.europe-west2.run.app';

export function resolveShareBaseUrl(): string {
  if (typeof window === 'undefined') return PUBLIC_APP_SHARE_URL;
  const origin = window.location.origin || '';
  if (
    origin.startsWith('https://') &&
    !origin.includes('localhost') &&
    !origin.includes('127.0.0.1') &&
    !origin.includes('ais-dev-')
  ) {
    return origin;
  }
  return PUBLIC_APP_SHARE_URL;
}

export function emitShareToast(title: string, body: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent('otaku:ephemeral-toast', {
      detail: {
        id: `share_${Date.now()}`,
        title,
        body,
        type: 'share',
      },
    }),
  );
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    if (typeof document !== 'undefined') {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', 'true');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    }
  } catch {}
  return false;
}

export async function shareContent(input: {
  title: string;
  text: string;
  url?: string;
}): Promise<'shared' | 'copied' | 'failed'> {
  const url = input.url || resolveShareBaseUrl();
  const fullText = `${input.text}\n${url}`.trim();

  // 1. Try native Capacitor Share plugin if installed on Android/iOS APK
  try {
    const cap = (window as any)?.Capacitor;
    const sharePlugin = cap?.Plugins?.Share;
    if (cap?.isNativePlatform?.() && sharePlugin && typeof sharePlugin.share === 'function') {
      await sharePlugin.share({
        title: input.title,
        text: input.text,
        url,
        dialogTitle: input.title,
      });
      return 'shared';
    }
  } catch (err: any) {
    if (err && /cancel|abort/i.test(String(err.message || err))) {
      return 'failed';
    }
  }

  // 2. Try standard Web Share API
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      await navigator.share({
        title: input.title,
        text: input.text,
        url,
      });
      return 'shared';
    }
  } catch (err: any) {
    if (err && (err.name === 'AbortError' || /cancel|abort/i.test(String(err.message || err)))) {
      return 'failed';
    }
  }

  // 3. Fallback to clipboard copy with non-blocking toast
  const copied = await copyTextSafe(fullText);
  if (copied) {
    emitShareToast('تم نسخ رابط المشاركة', 'يمكنك لصق الرابط وإرساله لأصدقائك الآن');
    return 'copied';
  }

  emitShareToast('تعذرت المشاركة', 'جرب نسخ الرابط يدوياً من المتصفح');
  return 'failed';
}

export function buildAppSharePayload() {
  const url = resolveShareBaseUrl();
  return {
    title: 'اوتاكو MOD — الأنمي والمانجا',
    text: 'شاهد أحدث حلقات الأنمي واقرأ فصول المانجا والمانهوا بالعربية مع مجتمع متكامل وتنزيلات أوفلاين على تطبيق اوتاكو MOD!',
    url,
  };
}

export function buildAnimeSharePayload(anime: {
  _id?: string | number;
  title?: string;
  rating?: number | string;
  episodesCount?: number | string;
}) {
  const url = resolveShareBaseUrl();
  const title = String(anime?.title || 'أنمي مميز').trim();
  const ratingPart = anime?.rating ? ` · التقييم ${anime.rating}★` : '';
  const epPart = anime?.episodesCount ? ` · ${anime.episodesCount} حلقة` : '';
  return {
    title: `${title} — اوتاكو MOD`,
    text: `أنصحك بمشاهدة أنمي "${title}"${ratingPart}${epPart} على تطبيق اوتاكو MOD!`,
    url,
  };
}

export function buildMangaSharePayload(manga: {
  _id?: string | number;
  title?: string;
  originLabel?: string;
  rating?: number | string;
  chaptersCount?: number | string;
}) {
  const url = resolveShareBaseUrl();
  const title = String(manga?.title || 'عمل مميز').trim();
  const kind = manga?.originLabel || 'مانجا';
  const ratingPart = manga?.rating && Number(manga.rating) > 0 ? ` · التقييم ${Number(manga.rating).toFixed(1)}★` : '';
  return {
    title: `${title} — اوتاكو MOD`,
    text: `اقرأ ${kind} "${title}"${ratingPart} على تطبيق اوتاكو MOD!`,
    url,
  };
}
