// Pure-JS connectors for MangaTime (tRPC API) and MangaTuk (REST Catalog API).
// Compatible with Node.js Express, Cloudflare Workers, Browser Vite, and Capacitor APK.
// Uses AbortController + setTimeout (never AbortSignal.timeout) and no Node built-ins.

import {
  getPrimarySourceOrigin,
  isSourceEnabled,
  recordSourceFailure,
  recordSourceSuccess,
} from './registry';

export interface ArabicApiChapterItem {
  id: string;
  num: string;
  chapterNumber: number;
  volume: string | null;
  title: string;
  language: 'ar';
  languageLabel: string;
  pagesCount: number;
  publishAt: string;
}

export interface ArabicApiProviderResult {
  sourceId: 'mangatime' | 'mangatuk';
  score: number;
  items: ArabicApiChapterItem[];
}

export type TitleMatchScorer = (candidateTitle: string, extraPenaltyTerms?: string[]) => number;

async function fetchJsonWithTimeout(
  url: string,
  headers: Record<string, string>,
  timeoutMs: number,
  sourceId: 'mangatime' | 'mangatuk',
  origin: string,
): Promise<any | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const t0 = Date.now();
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    if (!res.ok) {
      if (res.status >= 500 || res.status === 403 || res.status === 429) {
        recordSourceFailure(sourceId, origin, res.status);
      }
      return null;
    }
    const text = await res.text();
    recordSourceSuccess(sourceId, origin, Date.now() - t0);
    return JSON.parse(text);
  } catch (err) {
    recordSourceFailure(sourceId, origin, err);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function normalizeChapterNumToken(rawNum: unknown): { num: string; chapterNumber: number } | null {
  if (rawNum === null || rawNum === undefined) return null;
  const parsed = Number(String(rawNum).trim().replace(',', '.'));
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 10000) return null;
  const numStr = Number.isInteger(parsed) ? String(parsed) : String(parsed);
  return { num: numStr, chapterNumber: parsed };
}

function buildTrpcBatchUrl(origin: string, proc: string, input: Record<string, unknown>): string {
  const payload = JSON.stringify({ '0': { json: input } });
  return `${origin}/api/trpc/${proc}?batch=1&input=${encodeURIComponent(payload)}`;
}

// =========================================================================
// MANGATIME.ORG (Public Fastify + tRPC JSON API)
// =========================================================================
const MANGATIME_DEFAULT_ORIGIN = 'https://mangatime.org';

export function getMangaTimeOrigin(): string {
  return getPrimarySourceOrigin('mangatime', MANGATIME_DEFAULT_ORIGIN) || MANGATIME_DEFAULT_ORIGIN;
}

export async function searchMangaTimeChapters(
  cleanTitles: string[],
  scoreTitleMatch: TitleMatchScorer,
): Promise<ArabicApiProviderResult> {
  const empty: ArabicApiProviderResult = { sourceId: 'mangatime', score: 0, items: [] };
  if (!isSourceEnabled('mangatime') || cleanTitles.length === 0) return empty;

  const origin = getMangaTimeOrigin();
  const headers: Record<string, string> = {
    Accept: 'application/json',
    Referer: `${origin}/`,
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0 Safari/537.36',
  };

  type MtCandidate = { slug: string; score: number; chapterCount: number; isColored: boolean };
  const candidateMap = new Map<string, MtCandidate>();

  const searchQueries = cleanTitles.slice(0, 4);
  for (const qt of searchQueries) {
    const input = {
      json: {
        query: qt,
        mode: 'page',
        tab: 'all',
        literal: false,
        kinds: [],
        status: [],
        genres: [],
        sort: null,
        limit: 8,
      },
      meta: { values: { sort: ['undefined'] }, v: 1 },
    };
    const url = `${origin}/api/trpc/search.unified?input=${encodeURIComponent(JSON.stringify(input))}`;
    const json = await fetchJsonWithTimeout(url, headers, 7000, 'mangatime', origin);
    const worksObj = json?.result?.data?.json?.works;
    const works: any[] = Array.isArray(worksObj) ? worksObj : Array.isArray(worksObj?.items) ? worksObj.items : [];
    for (const w of works) {
      const slug = String(w?.slug || '').trim();
      if (!slug) continue;
      const chCount = Number(w?.chapterCount ?? 0) || 0;
      if (chCount <= 0) continue;
      const titleCandidates = [w?.title, w?.nameEn, w?.nameAr]
        .map((t) => String(t || '').trim())
        .filter(Boolean);
      let bestScore = 0;
      for (const tc of titleCandidates) {
        const sc = scoreTitleMatch(tc, ['sbs', 'vivre card', 'databook', 'episode a', 'academy', 'special one shot', 'one shot']);
        if (sc > bestScore) bestScore = sc;
      }
      if (bestScore < 72) continue;
      const isColored = /colored|ملون/i.test(`${slug} ${titleCandidates.join(' ')}`);
      const prev = candidateMap.get(slug);
      if (!prev || bestScore > prev.score || (bestScore === prev.score && chCount > prev.chapterCount)) {
        candidateMap.set(slug, { slug, score: bestScore, chapterCount: chCount, isColored });
      }
    }
    const strongExact = Array.from(candidateMap.values()).some(
      (c) => !c.isColored && c.score >= 105 && c.chapterCount >= 5,
    );
    if (strongExact) break;
  }

  if (candidateMap.size === 0) return empty;

  const sorted = Array.from(candidateMap.values()).sort((a, b) => {
    if (Math.abs(b.score - a.score) > 10) return b.score - a.score;
    if (a.isColored !== b.isColored) return a.isColored ? 1 : -1;
    return b.chapterCount - a.chapterCount;
  });

  const best = sorted[0];
  const seriesJson = await fetchJsonWithTimeout(
    buildTrpcBatchUrl(origin, 'content.getSeriesBySlug', { slug: best.slug }),
    headers,
    7000,
    'mangatime',
    origin,
  );
  const series = Array.isArray(seriesJson) ? seriesJson[0]?.result?.data?.json : seriesJson?.result?.data?.json;
  const seriesId = String(series?.id || series?._id || '').trim();
  if (!seriesId) return empty;

  const rawChapters: any[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 4; page++) {
    const reqInput: Record<string, unknown> = { seriesId, limit: 1000 };
    if (cursor) reqInput.cursor = cursor;
    const chJson = await fetchJsonWithTimeout(
      buildTrpcBatchUrl(origin, 'content.getChapters', reqInput),
      headers,
      8000,
      'mangatime',
      origin,
    );
    const chData = Array.isArray(chJson) ? chJson[0]?.result?.data?.json : chJson?.result?.data?.json;
    const batch: any[] = Array.isArray(chData?.chapters) ? chData.chapters : [];
    if (batch.length === 0) break;
    rawChapters.push(...batch);
    if (!chData?.hasMore || !chData?.nextCursor) break;
    cursor = String(chData.nextCursor);
  }

  const seen = new Set<string>();
  const items: ArabicApiChapterItem[] = [];
  for (const ch of rawChapters) {
    if (!ch) continue;
    // Skip locked, paid, or blocked chapters so users never hit paywall errors
    if (ch.isBlocked === true || ch.isPremium === true || ch.isUnlocked === false || Number(ch.price || 0) > 0) {
      continue;
    }
    const lang = String(ch.language || 'ar').toLowerCase();
    if (lang && lang !== 'ar') continue;
    const tok = normalizeChapterNumToken(ch.number ?? ch.chapterNumber);
    if (!tok) continue;
    if (seen.has(tok.num)) continue;
    seen.add(tok.num);
    items.push({
      id: `mangatime::${best.slug}::${tok.num}`,
      num: tok.num,
      chapterNumber: tok.chapterNumber,
      volume: ch.volume !== null && ch.volume !== undefined ? String(ch.volume) : null,
      title: `الفصل ${tok.num}`,
      language: 'ar',
      languageLabel: 'عربي (MangaTime)',
      pagesCount: Number(ch.pageCount || 0) || 0,
      publishAt: String(ch.publishedAt || ch.createdAt || new Date().toISOString()),
    });
  }

  if (items.length === 0) return empty;
  items.sort((a, b) => b.chapterNumber - a.chapterNumber);
  return { sourceId: 'mangatime', score: best.score, items };
}

export async function fetchMangaTimeChapterPages(chapterId: string): Promise<string[]> {
  const parts = String(chapterId || '').split('::');
  const slug = parts[1];
  const chNumStr = parts[2];
  const chNum = Number(chNumStr);
  if (!slug || !chNumStr || !Number.isFinite(chNum)) {
    throw new Error('معرف الفصل غير صالح.');
  }
  const origin = getMangaTimeOrigin();
  const headers: Record<string, string> = {
    Accept: 'application/json',
    Referer: `${origin}/`,
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0 Safari/537.36',
  };
  const json = await fetchJsonWithTimeout(
    buildTrpcBatchUrl(origin, 'content.getChapterPages', { seriesSlug: slug, chapterNumber: chNum }),
    headers,
    9000,
    'mangatime',
    origin,
  );
  const data = Array.isArray(json) ? json[0]?.result?.data?.json : json?.result?.data?.json;
  if (!data) throw new Error('تعذر فتح صفحات الفصل من MangaTime حالياً.');
  if (data.isUnlocked === false || (data.isPremium === true && Number(data.price || 0) > 0)) {
    throw new Error('هذا الفصل مقفل أو غير متاح حالياً من المصدر.');
  }
  const rawPages: any[] = Array.isArray(data.pages) ? data.pages : [];
  const out: string[] = [];
  for (const p of rawPages) {
    const rawUrl = typeof p === 'string' ? p : String(p?.url || p?.imageUrl || p?.src || '').trim();
    if (!rawUrl) continue;
    const fullUrl = rawUrl.startsWith('http') ? rawUrl : `${origin}${rawUrl.startsWith('/') ? '' : '/'}${rawUrl}`;
    if (!out.includes(fullUrl)) out.push(fullUrl);
  }
  if (out.length === 0) throw new Error('تعذر العثور على صور هذا الفصل حالياً.');
  return out;
}

// =========================================================================
// MANGATUK.COM (Public REST Catalog API — strictly mature=exclude)
// =========================================================================
const MANGATUK_DEFAULT_ORIGIN = 'https://mangatuk.com';
const MANGATUK_API_BASE = 'https://api.mangatuk.com/api/catalog';

export function getMangaTukOrigin(): string {
  return getPrimarySourceOrigin('mangatuk', MANGATUK_DEFAULT_ORIGIN) || MANGATUK_DEFAULT_ORIGIN;
}

export async function searchMangaTukChapters(
  cleanTitles: string[],
  scoreTitleMatch: TitleMatchScorer,
): Promise<ArabicApiProviderResult> {
  const empty: ArabicApiProviderResult = { sourceId: 'mangatuk', score: 0, items: [] };
  if (!isSourceEnabled('mangatuk') || cleanTitles.length === 0) return empty;

  const origin = getMangaTukOrigin();
  const headers: Record<string, string> = {
    Accept: 'application/json',
    Origin: origin,
    Referer: `${origin}/`,
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0 Safari/537.36',
  };

  type TukCandidate = { slug: string; score: number; chapterCount: number; isColored: boolean };
  const candidateMap = new Map<string, TukCandidate>();

  for (const qt of cleanTitles.slice(0, 3)) {
    const searchUrl = `${MANGATUK_API_BASE}/search?q=${encodeURIComponent(qt)}&limit=8&mature=exclude`;
    const json = await fetchJsonWithTimeout(searchUrl, headers, 7000, 'mangatuk', origin);
    const list: any[] = Array.isArray(json?.data) ? json.data : [];
    for (const s of list) {
      if (!s || s.isMature === true) continue;
      const slug = String(s.slug || '').trim();
      if (!slug) continue;
      const chCount = Number(s.chapterCount ?? s.chaptersCount ?? 0) || 0;
      if (chCount <= 0) continue;
      const titlesToScore = [
        String(s.title || '').trim(),
        ...String(s.associatedNames || '')
          .split(/\r?\n/)
          .map((x) => x.trim())
          .filter((x) => x.length >= 2 && /[a-zA-Z0-9\u0600-\u06FF]/.test(x))
          .slice(0, 6),
      ].filter(Boolean);
      let bestScore = 0;
      for (const tc of titlesToScore) {
        const sc = scoreTitleMatch(tc, ['gakuen', 'side story', 'spin off', 'doujinshi', 'novel', 'colored']);
        if (sc > bestScore) bestScore = sc;
      }
      if (bestScore < 72) continue;
      const isColored = /colored|ملون/i.test(`${slug} ${String(s.title || '')}`);
      const prev = candidateMap.get(slug);
      if (!prev || bestScore > prev.score || (bestScore === prev.score && chCount > prev.chapterCount)) {
        candidateMap.set(slug, { slug, score: bestScore, chapterCount: chCount, isColored });
      }
    }
    const strongExact = Array.from(candidateMap.values()).some(
      (c) => !c.isColored && c.score >= 105 && c.chapterCount >= 5,
    );
    if (strongExact) break;
  }

  if (candidateMap.size === 0) return empty;

  const sorted = Array.from(candidateMap.values()).sort((a, b) => {
    if (Math.abs(b.score - a.score) > 10) return b.score - a.score;
    if (a.isColored !== b.isColored) return a.isColored ? 1 : -1;
    return b.chapterCount - a.chapterCount;
  });

  const best = sorted[0];
  const seriesData = await fetchJsonWithTimeout(
    `${MANGATUK_API_BASE}/series/by-slug/${encodeURIComponent(best.slug)}`,
    headers,
    8000,
    'mangatuk',
    origin,
  );
  if (!seriesData || seriesData.isMature === true) return empty;
  const rawChapters: any[] = Array.isArray(seriesData.chapters) ? seriesData.chapters : [];

  const seen = new Set<string>();
  const items: ArabicApiChapterItem[] = [];
  for (const ch of rawChapters) {
    if (!ch || ch.deletedAt) continue;
    // Enforce adult-content and paywall filtering at chapter level
    if (ch.isAdult === true || ch.locked === true || Number(ch.coinValue || 0) > 0) continue;
    const chSlug = String(ch.slug || '').trim();
    const tok = normalizeChapterNumToken(ch.number);
    if (!tok || !chSlug) continue;
    if (seen.has(tok.num)) continue;
    seen.add(tok.num);
    items.push({
      id: `mangatuk::${best.slug}::${chSlug}`,
      num: tok.num,
      chapterNumber: tok.chapterNumber,
      volume: null,
      title: `الفصل ${tok.num}`,
      language: 'ar',
      languageLabel: 'عربي (MangaTuk)',
      pagesCount: 0,
      publishAt: String(ch.publishedAt || ch.createdAt || new Date().toISOString()),
    });
  }

  if (items.length === 0) return empty;
  items.sort((a, b) => b.chapterNumber - a.chapterNumber);
  return { sourceId: 'mangatuk', score: best.score, items };
}

export async function fetchMangaTukChapterPages(chapterId: string): Promise<string[]> {
  const parts = String(chapterId || '').split('::');
  const slug = parts[1];
  const chSlug = parts[2];
  if (!slug || !chSlug) throw new Error('معرف الفصل غير صالح.');
  const origin = getMangaTukOrigin();
  const headers: Record<string, string> = {
    Accept: 'application/json',
    Origin: origin,
    Referer: `${origin}/`,
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0 Safari/537.36',
  };
  const data = await fetchJsonWithTimeout(
    `${MANGATUK_API_BASE}/chapters/by-slug/${encodeURIComponent(slug)}/${encodeURIComponent(chSlug)}`,
    headers,
    9000,
    'mangatuk',
    origin,
  );
  if (!data) throw new Error('تعذر فتح صفحات الفصل من MangaTuk حالياً.');
  if (data.isAdult === true || data.series?.isMature === true) {
    throw new Error('هذا الفصل غير متاح وفق إعدادات المحتوى.');
  }
  if (data.locked === true || Number(data.coinValue || 0) > 0) {
    throw new Error('هذا الفصل مقفل أو يتطلب عملات على المصدر.');
  }
  const rawPages: any[] = Array.isArray(data.pages) ? [...data.pages] : [];
  rawPages.sort((a, b) => (Number(a?.number) || 0) - (Number(b?.number) || 0));
  const out: string[] = [];
  for (const p of rawPages) {
    const imgUrl = String(p?.imageUrl || p?.url || '').trim();
    if (imgUrl && /^https?:\/\//i.test(imgUrl) && !out.includes(imgUrl)) {
      out.push(imgUrl);
    }
  }
  if (out.length === 0) throw new Error('تعذر العثور على صور هذا الفصل حالياً.');
  return out;
}
