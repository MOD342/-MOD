export const PUBLIC_APP_SHARE_URL = 'https://mod.z-mod342.workers.dev';
export const APP_CUSTOM_SCHEME = 'otakumod';

export interface ParsedAppLink {
  route: string;
  params?: Record<string, any>;
  isTab?: boolean;
  canonicalKey: string;
}

const ALLOWED_HTTPS_HOST_SUFFIXES = [
  '.workers.dev',
  '.run.app',
  '.vercel.app',
  '.pages.dev',
];

function isSafeSegment(value: string, maxLen = 128): boolean {
  if (!value || value.length > maxLen) return false;
  // Disallow control chars, angle brackets, quotes, backslashes, or whitespace
  return !/[\u0000-\u001F\u007F<>"'`\\\s]/.test(value);
}

function safeDecode(raw: string): string {
  try {
    return decodeURIComponent(raw).trim();
  } catch {
    return raw.trim();
  }
}

export function resolveShareBaseUrl(): string {
  if (typeof window === 'undefined') return PUBLIC_APP_SHARE_URL;
  try {
    const cap = (window as any)?.Capacitor;
    if (cap?.isNativePlatform?.()) return PUBLIC_APP_SHARE_URL;
  } catch {}
  const origin = window.location.origin || '';
  if (
    origin.startsWith('https://') &&
    !origin.includes('localhost') &&
    !origin.includes('127.0.0.1') &&
    !origin.includes('ais-dev-') &&
    !origin.includes('ais-pre-')
  ) {
    return origin.replace(/\/+$/, '');
  }
  return PUBLIC_APP_SHARE_URL;
}

export function parseIncomingAppLink(rawUrl?: string | null): ParsedAppLink | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return null;

  let protocol = '';
  let hostname = '';
  let pathname = '';
  let search = '';
  let hash = '';

  try {
    const u = new URL(trimmed, PUBLIC_APP_SHARE_URL);
    protocol = u.protocol.toLowerCase();
    hostname = u.hostname.toLowerCase();
    pathname = u.pathname || '';
    search = u.search || '';
    hash = u.hash || '';
  } catch {
    return null;
  }

  const isCustomScheme =
    protocol === `${APP_CUSTOM_SCHEME}:` || protocol === 'com.otakuhub.app:';
  const isHttp = protocol === 'https:' || protocol === 'http:';
  if (!isCustomScheme && !isHttp) return null;

  // For HTTP/HTTPS, ensure the URL points to our own origin or a known app host
  if (isHttp) {
    const curHost =
      typeof window !== 'undefined' ? (window.location.hostname || '').toLowerCase() : '';
    const isOwnHost =
      hostname === 'mod.z-mod342.workers.dev' ||
      (curHost && hostname === curHost) ||
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      ALLOWED_HTTPS_HOST_SUFFIXES.some((sfx) => hostname.endsWith(sfx));
    if (!isOwnHost) return null;
  }

  // Custom scheme puts the first segment in `hostname` (e.g., otakumod://anime/123 -> host='anime', path='/123')
  let normalizedPath = pathname;
  if (isCustomScheme && hostname) {
    normalizedPath = `/${hostname}${pathname.startsWith('/') ? pathname : `/${pathname}`}`;
  }

  // Support hash routing like #/anime/123 or #/manga/456
  if ((!normalizedPath || normalizedPath === '/') && hash.startsWith('#/')) {
    const hashRaw = hash.slice(1);
    const qIdx = hashRaw.indexOf('?');
    normalizedPath = qIdx >= 0 ? hashRaw.slice(0, qIdx) : hashRaw;
    if (!search && qIdx >= 0) search = hashRaw.slice(qIdx);
  }

  const cleanPath = normalizedPath.replace(/\/+$/, '') || '/';
  const parts = cleanPath
    .split('/')
    .filter(Boolean)
    .map(safeDecode);
  const params = new URLSearchParams(search);

  const parsePositiveEp = (val: string | null): number | undefined => {
    if (!val) return undefined;
    const n = Number(val);
    if (Number.isFinite(n) && n > 0 && n < 50000) return Math.floor(n);
    return undefined;
  };

  // 1. Path-based deep links
  if (parts[0] === 'anime' && parts[1] && isSafeSegment(parts[1])) {
    const ep = parsePositiveEp(params.get('ep') || params.get('episode'));
    const animeId = parts[1];
    return {
      route: 'anime_details',
      params: ep ? { id: animeId, autoplayEpisode: ep } : { id: animeId },
      canonicalKey: `anime:${animeId}:${ep || ''}`,
    };
  }

  if (parts[0] === 'watch' && parts[1] && isSafeSegment(parts[1])) {
    const ep = parsePositiveEp(parts[2] || params.get('ep') || params.get('episode'));
    const animeId = parts[1];
    return {
      route: 'anime_details',
      params: { id: animeId, autoplayEpisode: ep || 1 },
      canonicalKey: `watch:${animeId}:${ep || 1}`,
    };
  }

  if ((parts[0] === 'manga' || parts[0] === 'read') && parts[1] && isSafeSegment(parts[1])) {
    const mangaId = parts[1];
    return {
      route: 'manga_details',
      params: { id: mangaId },
      canonicalKey: `manga:${mangaId}`,
    };
  }

  if ((parts[0] === 'user' || parts[0] === 'profile') && parts[1] && isSafeSegment(parts[1])) {
    const userId = parts[1];
    return {
      route: 'other_profile',
      params: { userId },
      canonicalKey: `user:${userId}`,
    };
  }

  if ((parts[0] === 'post' || parts[0] === 'community') && parts[1] && isSafeSegment(parts[1], 128)) {
    const postId = parts[1];
    return {
      route: 'community',
      isTab: true,
      params: { initialTab: 'feed', focusPostId: postId },
      canonicalKey: `post:${postId}`,
    };
  }

  if (parts.length === 1) {
    const section = parts[0].toLowerCase();
    if (section === 'manga') {
      return { route: 'manga_hub', canonicalKey: 'section:manga_hub' };
    }
    if (section === 'recent' || section === 'recent_episodes' || section === 'recent-episodes') {
      return { route: 'recent_episodes', canonicalKey: 'section:recent' };
    }
    if (section === 'schedule') {
      return { route: 'schedule', canonicalKey: 'section:schedule' };
    }
    if (section === 'community') {
      return { route: 'community', isTab: true, canonicalKey: 'section:community' };
    }
    if (section === 'rewards') {
      return { route: 'rewards', canonicalKey: 'section:rewards' };
    }
    if (section === 'downloads') {
      return { route: 'downloads', canonicalKey: 'section:downloads' };
    }
  }

  // 2. Query-parameter deep links (/?anime=123&ep=5, /?manga=456, /?user=UID, /?room=CODE)
  const qAnime = params.get('anime') || params.get('animeId');
  if (qAnime && isSafeSegment(qAnime)) {
    const ep = parsePositiveEp(params.get('ep') || params.get('episode'));
    return {
      route: 'anime_details',
      params: ep ? { id: qAnime, autoplayEpisode: ep } : { id: qAnime },
      canonicalKey: `anime:${qAnime}:${ep || ''}`,
    };
  }

  const qManga = params.get('manga') || params.get('mangaId');
  if (qManga && isSafeSegment(qManga)) {
    return {
      route: 'manga_details',
      params: { id: qManga },
      canonicalKey: `manga:${qManga}`,
    };
  }

  const qUser = params.get('user') || params.get('userId');
  if (qUser && isSafeSegment(qUser)) {
    return {
      route: 'other_profile',
      params: { userId: qUser },
      canonicalKey: `user:${qUser}`,
    };
  }

  const qPost = params.get('post') || params.get('postId');
  if (qPost && isSafeSegment(qPost, 128)) {
    return {
      route: 'community',
      isTab: true,
      params: { initialTab: 'feed', focusPostId: qPost },
      canonicalKey: `post:${qPost}`,
    };
  }

  const qView = (params.get('view') || '').toLowerCase();
  if (qView === 'community') {
    return { route: 'community', isTab: true, canonicalKey: 'view:community' };
  }
  if (qView === 'manga' || qView === 'manga_hub') {
    return { route: 'manga_hub', canonicalKey: 'view:manga_hub' };
  }
  if (qView === 'recent' || qView === 'recent_episodes') {
    return { route: 'recent_episodes', canonicalKey: 'view:recent_episodes' };
  }
  if (qView === 'schedule') {
    return { route: 'schedule', canonicalKey: 'view:schedule' };
  }
  if (qView === 'rewards') {
    return { route: 'rewards', canonicalKey: 'view:rewards' };
  }

  return null;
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
    emitShareToast('تم نسخ رابط المشاركة', 'يمكنك لصق الرابط ومشاركته — يفتح العمل مباشرة داخل التطبيق أو المتصفح');
    return 'copied';
  }

  emitShareToast('تعذرت المشاركة', 'جرب نسخ الرابط يدوياً من المتصفح');
  return 'failed';
}

export function buildAppSharePayload() {
  const url = `${resolveShareBaseUrl()}/`;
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
  episodeNumber?: number | string;
}) {
  const base = resolveShareBaseUrl();
  const rawId = anime?._id !== undefined && anime?._id !== null ? String(anime._id).trim() : '';
  const epNum =
    anime?.episodeNumber !== undefined && anime?.episodeNumber !== null && String(anime.episodeNumber).trim()
      ? String(anime.episodeNumber).trim()
      : '';
  const url = rawId
    ? `${base}/anime/${encodeURIComponent(rawId)}${epNum ? `?ep=${encodeURIComponent(epNum)}` : ''}`
    : `${base}/`;
  const title = String(anime?.title || 'أنمي مميز').trim();
  const ratingPart = anime?.rating ? ` · التقييم ${anime.rating}★` : '';
  const epPart = epNum
    ? ` — الحلقة ${epNum}`
    : anime?.episodesCount
      ? ` · ${anime.episodesCount} حلقة`
      : '';
  return {
    title: `${title}${epNum ? ` (الحلقة ${epNum})` : ''} — اوتاكو MOD`,
    text: `أنصحك بمشاهدة أنمي "${title}"${epPart}${ratingPart} مباشرة على تطبيق اوتاكو MOD!`,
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
  const base = resolveShareBaseUrl();
  const rawId = manga?._id !== undefined && manga?._id !== null ? String(manga._id).trim() : '';
  const url = rawId ? `${base}/manga/${encodeURIComponent(rawId)}` : `${base}/manga`;
  const title = String(manga?.title || 'عمل مميز').trim();
  const kind = manga?.originLabel || 'مانجا';
  const ratingPart = manga?.rating && Number(manga.rating) > 0 ? ` · التقييم ${Number(manga.rating).toFixed(1)}★` : '';
  return {
    title: `${title} — اوتاكو MOD`,
    text: `اقرأ ${kind} "${title}"${ratingPart} مباشرة على تطبيق اوتاكو MOD!`,
    url,
  };
}

export function buildProfileSharePayload(profile: {
  uid?: string;
  displayName?: string;
  level?: number;
}) {
  const base = resolveShareBaseUrl();
  const uid = String(profile?.uid || '').trim();
  const name = String(profile?.displayName || 'عضو اوتاكو MOD').trim();
  const url = uid ? `${base}/user/${encodeURIComponent(uid)}` : `${base}/`;
  const levelPart = profile?.level ? ` (المستوى ${profile.level})` : '';
  return {
    title: `${name} — اوتاكو MOD`,
    text: `شاهد حساب "${name}"${levelPart} وقوائم الأنمي والمانجا الخاصة به على تطبيق اوتاكو MOD!`,
    url,
  };
}

export function buildCommunityPostSharePayload(post: {
  id: string;
  authorName?: string;
  content?: string;
  linkedWorkTitle?: string;
}) {
  const base = resolveShareBaseUrl();
  const postId = String(post?.id || '').trim();
  const author = String(post?.authorName || 'عضو المجتمع').trim();
  const snippet = String(post?.content || post?.linkedWorkTitle || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
  const url = postId ? `${base}/post/${encodeURIComponent(postId)}` : `${base}/community`;
  return {
    title: `منشور من ${author} — اوتاكو MOD`,
    text: snippet
      ? `${author}: "${snippet}" — اقرأ المنشور وشارك برأيك داخل تطبيق اوتاكو MOD`
      : `شاهد منشور ${author} في مجتمع تطبيق اوتاكو MOD!`,
    url,
  };
}
