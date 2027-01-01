import * as cheerio from 'cheerio';
import { serverCache } from './cacheService';
import { anilistService } from './anilistService';
import { resolveIdMapping, upsertIdMapping } from './idMappingService';
import { cleanAnimeTitle, isGarbageAnimeBadgeTitle } from '../utils/animeTitleCleaner';
import {
  CURATED_ANIME_LIST,
  getCuratedAnimeById
} from '../data/curatedAnimeDatabase';
import { isSafePublicHttpUrl, validateSafePublicHttpUrl } from '../api/helpers/urlSafety';
import {
  getPrimarySourceOrigin,
  getSourceConfig,
  getSourceOrigins,
  isOriginCircuitOpen,
  isSourceCircuitOpen,
  isSourceEnabled,
  recordSourceFailure,
  recordSourceSuccess,
} from '../sources/registry';
import {
  buildEpisodeLookupCandidates,
  cleanSearchQueryUnified,
  extractSeasonAndPartFromTitle,
  scoreTitleCandidateUnified,
} from '../sources/titleMatcher';
import { extractGlobalAnimeEpisodeServers } from '../sources/animeGlobalSubs';
import { assessServerCoverage, deriveDownloadServersFromWatch } from '../utils/serverCoordination';
import {
  fetchAnime4upRecentEpisodesEdge,
  fetchAnime4upDetailsEdge,
  extractAnime4upEpisodeServersEdge,
  extractAnimeNestEpisodeServersEdge,
  extractRistoAnimeEpisodeServersEdge,
  fetchShahiidRecentEpisodesEdge,
  fetchShahiidAnimeDetailsEdge,
  extractShahiidAnimeEpisodeServersEdge,
  fetchMySeedDetailsEdge,
  extractMySeedEpisodeServersEdge,
  fetchSpacePowerFanDetailsBySlugEdge,
  extractSpacePowerFanEpisodeServersEdge,
  fetchEgyDeadDetailsBySlugEdge,
  extractEgyDeadEpisodeServersEdge,
  extractEgyDeadSubbedEpisodeServersEdge,
  fetchModablajPlusDetailsByIdEdge,
  extractModablajPlusEpisodeServersEdge,
  fetchStarDimaDetailsByIdEdge,
  extractStarDimaEpisodeServersEdge,
  fetchCombinedDubbedCatalogEdge,
  isMultiQualityWatchHost as isEdgeMultiQualityHost,
  isReliableModernWatchHost,
  isDeadLegacyHostUrl,
  normalizeArabicHostName,
  normalizeArabicServerList,
  getArabicServerReliabilityScore,
  isAdShortenerUrl as isEdgeAdShortenerUrl,
} from '../utils/arabicSourcesEdge';

export const IS_EXTERNAL_FETCH_DISABLED = false; // محرك الجلب المتعدد: OkAnime + Anime4up + Shahiid + MySeed + SpacePowerFan + EgyDead

const activeScraperJikanLocks = new Map<string, Promise<any>>();

export interface AnimeItem {
  id: string;
  title: string;
  episode?: string;
  link: string;
  imageUrl: string;
  rating?: number;
  malId?: string;
  anilistId?: number;
  okanimeSlug?: string;
}

export interface EpisodeServer {
  serverName: string;
  url: string;
  type: 'iframe' | 'direct';
  quality?: '1080p' | '720p' | '480p' | 'multi' | 'auto';
  category?: 'watch' | 'download';
}

export interface SeasonEpisodesGroup {
  seasonId: string;
  seasonTitle: string;
  title?: string;
  seasonNumber: number;
  episodes: { id: string; num: string; title: string; link: string; seasonNumber?: number }[];
}

export class ScraperService {
  // 1. الموقع الاحتياطي / الديناميكي: OkAnime (تتحدث المرايا والأولوية تلقائياً من السجل المركزي)
  private get primaryOrigin(): string {
    return getPrimarySourceOrigin('okanime', 'https://ww3.okanime.xyz');
  }

  private readonly defaultHeaders = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'Accept-Language': 'ar-EG,ar;q=0.9,en-US;q=0.8,en;q=0.7',
  };

  private inFlightScrape = new Map<string, Promise<any>>();

  private coalesceScrape<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const existing = this.inFlightScrape.get(key);
    if (existing) return existing as Promise<T>;
    const p = fn().finally(() => {
      this.inFlightScrape.delete(key);
    });
    this.inFlightScrape.set(key, p);
    return p;
  }

  /**
   * جلب HTML من OkAnime مع دعم تخطي الدوائر المفتوحة والتبديل التلقائي بين المرايا
   */
  private async fetchOkanimeHtml(path: string, timeoutMs = 8000): Promise<string> {
    if (IS_EXTERNAL_FETCH_DISABLED) {
      throw new Error('External web scraping is paused.');
    }
    if (!isSourceEnabled('okanime')) {
      throw new Error('OkAnime source is disabled');
    }

    const candidates: string[] = [];
    if (/^https?:\/\//i.test(path)) {
      try {
        const parsed = new URL(path);
        if (!isOriginCircuitOpen(parsed.origin)) {
          candidates.push(path);
        }
        const rel = `${parsed.pathname}${parsed.search}`;
        for (const origin of getSourceOrigins('okanime')) {
          const alt = `${origin}${rel}`;
          if (!candidates.includes(alt)) candidates.push(alt);
        }
      } catch {
        candidates.push(path);
      }
    } else {
      const rel = path.startsWith('/') ? path : `/${path}`;
      for (const origin of getSourceOrigins('okanime')) {
        candidates.push(`${origin}${rel}`);
      }
    }

    if (candidates.length === 0) {
      throw new Error('OkAnime circuit breaker open or disabled');
    }

    let lastErr: Error = new Error('OkAnime fetch failed');
    const perMirrorTimeout = candidates.length > 1 ? Math.min(timeoutMs, 3800) : timeoutMs;

    for (const targetUrl of candidates) {
      const origin = (() => {
        try { return new URL(targetUrl).origin; } catch { return this.primaryOrigin; }
      })();
      if (isOriginCircuitOpen(origin)) continue;
      const startedAt = Date.now();
      try {
        const res = await fetch(targetUrl, {
          headers: this.defaultHeaders,
          signal: AbortSignal.timeout(perMirrorTimeout),
        });
        if (!res.ok) {
          recordSourceFailure('okanime', origin, res.status);
          lastErr = new Error(`OkAnime HTTP ${res.status}`);
          continue;
        }
        const text = await res.text();
        if (text.length < 3000) {
          lastErr = new Error('OkAnime response too short');
          continue;
        }
        recordSourceSuccess('okanime', origin, Date.now() - startedAt);
        return text;
      } catch (err: any) {
        recordSourceFailure('okanime', origin, err);
        lastErr = err instanceof Error ? err : new Error(String(err || 'OkAnime error'));
      }
    }

    throw lastErr;
  }

  private mapOkanimeQuality(raw: string): '1080p' | '720p' | '480p' | 'auto' {
    const q = (raw || '').toUpperCase();
    if (q.includes('FHD') || q.includes('1080')) return '1080p';
    if (q.includes('SD') || q.includes('480') || q.includes('360')) return '480p';
    if (q.includes('HD') || q.includes('720')) return '720p';
    return '720p';
  }

  private normalizeOkanimeHostName(raw: string, url: string): string {
    return normalizeArabicHostName(raw, url);
  }

  private isMultiQualityWatchHost(serverName: string, url: string): boolean {
    const lower = `${serverName} ${url}`.toLowerCase();
    return (
      lower.includes('vk video') ||
      lower.includes('vk.com') ||
      lower.includes('vkvideo') ||
      lower.includes('ok.ru') ||
      lower.includes('dailymotion') ||
      lower.includes('videa') ||
      lower.includes('megamax') ||
      lower.includes('share4max')
    );
  }

  private async searchOkanimeSlug(query: string): Promise<string | null> {
    const cleanQ = (query || '').trim();
    if (!cleanQ) return null;
    return serverCache.getOrFetch<string | null>(
      `okanime_search_v3:${cleanQ.toLowerCase()}`,
      async () => {
        try {
          const html = await this.fetchOkanimeHtml(`/search?q=${encodeURIComponent(cleanQ)}`, 4200);
          const $ = cheerio.load(html);
          const results: { slug: string; title: string; href: string; isUpcoming?: boolean }[] = [];

          $('.anime-card').each((_, el) => {
            if ($(el).closest('aside').length > 0) return;
            const href = ($(el).find('a[href*="/anime/"]').first().attr('href') || '').trim();
            if (!href || href.includes('${')) return;
            const slug = this.extractAnimeSlugFromUrl(href);
            if (!slug) return;
            const titleCand = (
              $(el).find('.anime-title h4 a, .anime-title h4, h4 a, h4').first().text() ||
              $(el).find('img').attr('alt') ||
              $(el).find('a[href*="/anime/"]').first().attr('title') ||
              ''
            ).replace(/\s+/g, ' ').trim();
            const title = !isGarbageAnimeBadgeTitle(titleCand) ? titleCand : slug.replace(/-/g, ' ');
            const badge = $(el).text();
            const isUpcoming = badge.includes('قادم') || badge.toLowerCase().includes('upcoming');
            if (!results.some(r => r.slug === slug)) {
              results.push({ slug, title, href, isUpcoming });
            }
          });

          if (results.length === 0) {
            $('a[href*="/anime/"]').each((_, el) => {
              if ($(el).closest('aside').length > 0) return;
              const href = ($(el).attr('href') || '').trim();
              if (!href || href.includes('${')) return;
              const slug = this.extractAnimeSlugFromUrl(href);
              if (!slug) return;
              const rawText = ($(el).text() || $(el).find('img').attr('alt') || '').replace(/\s+/g, ' ').trim();
              const isNoise = !rawText || /^\d+\s*حلقة|^عدد الحلقات|^مشاهدة/i.test(rawText);
              const title = isNoise ? slug.replace(/-/g, ' ') : rawText;
              const existing = results.find(r => r.slug === slug);
              if (!existing) {
                results.push({ slug, title, href });
              } else if (!isNoise && existing.title === slug.replace(/-/g, ' ')) {
                existing.title = title;
              }
            });
          }

          return this.scoreSearchCandidates(cleanQ, results).slug;
        } catch {
          return null;
        }
      },
      2 * 60 * 60 * 1000
    );
  }

  private async extractOkanimeEpisodeServers(
    animeSlug: string,
    epNum: string | number,
    candidateTitles: string[],
    directEpisodePath?: string,
    alreadyTriedSlugs?: Set<string>
  ): Promise<{ watch: EpisodeServer[]; download: EpisodeServer[]; seriesExistsMissingEp: boolean }> {
    const watch: EpisodeServer[] = [];
    const download: EpisodeServer[] = [];
    let seriesExistsMissingEp = false;
    if (IS_EXTERNAL_FETCH_DISABLED) return { watch, download, seriesExistsMissingEp };

    const epStr = String(parseInt(String(epNum), 10) || epNum).trim();
    const triedSlugs = alreadyTriedSlugs || new Set<string>();
    let html = '';

    // 1. بناء قائمة مسارات الحلقة المباشرة والمحاولة السريعة
    const epPaths: string[] = [];
    if (directEpisodePath && directEpisodePath.includes('/episode/')) {
      epPaths.push(directEpisodePath);
    }

    const slugsToTry: string[] = [];
    const pushSlug = (s: string) => {
      if (s && !triedSlugs.has(s) && !slugsToTry.includes(s)) {
        slugsToTry.push(s);
      }
    };
    if (animeSlug) pushSlug(animeSlug);
    for (const t of candidateTitles) {
      const normalized = t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
      if (normalized) pushSlug(normalized);
    }

    for (const slug of slugsToTry.slice(0, 4)) {
      triedSlugs.add(slug);
      const p = `/episode/${slug}-episode-${epStr}`;
      if (!epPaths.includes(p)) epPaths.push(p);
      const padded = epStr.padStart(2, '0');
      if (padded !== epStr) {
        const pp = `/episode/${slug}-episode-${padded}`;
        if (!epPaths.includes(pp)) epPaths.push(pp);
      }
    }

    const candidatePaths = epPaths.slice(0, 4);
    if (candidatePaths.length > 0) {
      const pathAttempts = candidatePaths.map((epPath) =>
        this.fetchOkanimeHtml(epPath, 2100).then((fetched) => {
          if (fetched && (fetched.includes('setServer(') || fetched.includes('data-server') || fetched.includes('ep-link'))) {
            return fetched;
          }
          throw new Error('no servers');
        }),
      );
      html = await Promise.any(pathAttempts).catch(() => '');
    }

    // If primary animeSlug exists on OkAnime check its page to confirm if episode simply isn't archived there
    if (!html && animeSlug) {
      try {
        const animePageHtml = await this.fetchOkanimeHtml(`/anime/${animeSlug}`, 2200);
        if (animePageHtml && animePageHtml.includes('animepage-main-col')) {
          const $a = cheerio.load(animePageHtml);
          let matchedEpHref = '';
          $a('.animepage-main-col a[href*="/episode/"], a[href*="/episode/"]').each((_, el) => {
            if (matchedEpHref || $a(el).closest('aside').length > 0) return;
            const href = ($a(el).attr('href') || '').trim();
            if (new RegExp(`-episode-0*${epStr}(?:$|\\?|#|/)`, 'i').test(href)) {
              matchedEpHref = href;
            }
          });
          if (matchedEpHref) {
            html = await this.fetchOkanimeHtml(matchedEpHref, 2200).catch(() => '');
          } else {
            seriesExistsMissingEp = true;
          }
        }
      } catch {}
    }

    // 2. إن لم ينجح المسار المباشر ولم يؤكد غياب الحلقة فقط في السلسلة الصحيحة، نبحث في ww3.okanime.xyz بالتوازي
    if (!html && !seriesExistsMissingEp && candidateTitles.length > 0) {
      const padded = epStr.padStart(2, '0');
      const foundSlugs = await Promise.all(
        candidateTitles.slice(0, 2).map((tc) => this.searchOkanimeSlug(tc).catch(() => null)),
      );
      const uniqueNewSlugs = Array.from(
        new Set(foundSlugs.filter((s): s is string => Boolean(s && !triedSlugs.has(s)))),
      );
      for (const s of uniqueNewSlugs) triedSlugs.add(s);

      if (uniqueNewSlugs.length > 0) {
        const retryPaths: string[] = [];
        for (const foundSlug of uniqueNewSlugs.slice(0, 2)) {
          retryPaths.push(`/episode/${foundSlug}-episode-${epStr}`);
          if (padded !== epStr) retryPaths.push(`/episode/${foundSlug}-episode-${padded}`);
        }
        html = await Promise.any(
          retryPaths.map((rp) =>
            this.fetchOkanimeHtml(rp, 2100).then((fetched) => {
              if (fetched && (fetched.includes('setServer(') || fetched.includes('data-server') || fetched.includes('ep-link'))) {
                return fetched;
              }
              throw new Error('no servers');
            }),
          ),
        ).catch(() => '');

        if (!html && uniqueNewSlugs[0]) {
          try {
            const animePageHtml = await this.fetchOkanimeHtml(`/anime/${uniqueNewSlugs[0]}`, 2100);
            const $a = cheerio.load(animePageHtml);
            let matchedEpHref = '';
            $a('.animepage-main-col a[href*="/episode/"], a[href*="/episode/"]').each((_, el) => {
              if (matchedEpHref || $a(el).closest('aside').length > 0) return;
              const href = ($a(el).attr('href') || '').trim();
              if (new RegExp(`-episode-0*${epStr}(?:$|\\?|#|/)`, 'i').test(href)) {
                matchedEpHref = href;
              }
            });
            if (matchedEpHref) {
              html = await this.fetchOkanimeHtml(matchedEpHref, 2100).catch(() => '');
            }
          } catch {}
        }
      }
    }

    if (!html) return { watch, download, seriesExistsMissingEp };

    const $ = cheerio.load(html);

    // أ. استخراج سيرفرات المشاهدة من [data-server] و @click / x-on:click="setServer('...')"
    $('[data-server]').each((_, el) => {
      const rawServer = ($(el).attr('data-server') || '').trim();
      const clickAttr = $(el).attr('@click') || $(el).attr('x-on:click') || $(el).attr('onclick') || '';
      const urlMatch = clickAttr.match(/setServer\(['"]([^'"]+)['"]\)/i);
      if (!urlMatch || !urlMatch[1]) return;

      const embedUrl = urlMatch[1]
        .replace(/\\u0026/g, '&')
        .replace(/&amp;/g, '&')
        .trim();
      if (!embedUrl.startsWith('http')) return;

      const qText = $(el).find('span').first().text().trim() || $(el).text().trim();
      const serverName = this.normalizeOkanimeHostName(rawServer, embedUrl);
      const quality: EpisodeServer['quality'] = this.isMultiQualityWatchHost(serverName, embedUrl)
        ? 'multi'
        : this.mapOkanimeQuality(qText);

      // Deduplicate MegaMax entries sharing the same hashId (preferring /iframe/)
      const megaMatch = embedUrl.match(/https?:\/\/[^/]*(?:megamax|share4max)[^/]*\/(?:iframe|e)\/([A-Za-z0-9_-]+)/i);
      if (megaMatch) {
        const canonicalMegaUrl = embedUrl.replace(/\/e\/([A-Za-z0-9_-]+)/i, '/iframe/$1');
        const existingIdx = watch.findIndex((s) => s.url.includes(megaMatch[1]));
        if (existingIdx !== -1) {
          if (embedUrl.includes('/iframe/')) {
            watch[existingIdx].url = canonicalMegaUrl;
          }
          return;
        }
        watch.push({
          serverName,
          url: canonicalMegaUrl,
          type: 'iframe',
          quality: 'multi',
          category: 'watch',
        });
        return;
      }

      if (!watch.some(s => s.url === embedUrl)) {
        watch.push({
          serverName,
          url: embedUrl,
          type: 'iframe',
          quality,
          category: 'watch'
        });
      }
    });

    // التقط أي استدعاءات setServer متبقية لم يشملها [data-server]
    const setServerRegex = /setServer\(\s*['"](https?:[^'"]+)['"]\s*\)/gi;
    let setMatch: RegExpExecArray | null;
    while ((setMatch = setServerRegex.exec(html)) !== null) {
      const embedUrl = setMatch[1].replace(/\\u0026/g, '&').replace(/&amp;/g, '&').trim();
      if (!embedUrl.startsWith('http') || watch.some(s => s.url === embedUrl)) continue;
      const serverName = this.normalizeOkanimeHostName('', embedUrl);
      watch.push({
        serverName,
        url: embedUrl,
        type: 'iframe',
        quality: this.isMultiQualityWatchHost(serverName, embedUrl) ? 'multi' : '720p',
        category: 'watch',
      });
    }

    // ب. استخراج روابط التحميل الحقيقية المرفقة بالحلقة (Mega / MP4Upload / Google Drive / MediaFire...)
    $('a.ep-link[href^="http"], a[data-umami-event-host][href^="http"]').each((_, el) => {
      const href = ($(el).attr('href') || '').trim();
      if (!href || href.includes('okanime.xyz')) return;
      const hostAttr = ($(el).attr('data-umami-event-host') || '').trim();
      const spanQual = $(el).find('span').first().text().trim() || $(el).text().trim();
      const quality = this.mapOkanimeQuality(spanQual);
      const serverName = this.normalizeOkanimeHostName(hostAttr, href);

      if (!download.some(s => s.url === href)) {
        download.push({
          serverName,
          url: href,
          type: 'direct',
          quality,
          category: 'download'
        });
      }
    });

    return { watch, download, seriesExistsMissingEp };
  }

  private jikanQueuePromise: Promise<void> = Promise.resolve();

  private async safeFetchJikan(url: string, retries = 3, ttlMs = 15 * 60 * 1000): Promise<any> {
    if (IS_EXTERNAL_FETCH_DISABLED) {
      const cached = await this.getCached<any>(url);
      if (cached) return cached;
      const stale = await serverCache.get<any>(url, true);
      if (stale) return stale;
      return null;
    }
    const isRandom = url.includes('random');

    let finalTtl = ttlMs;
    if (ttlMs === 15 * 60 * 1000 || ttlMs === 30 * 60 * 1000) {
      if (url.includes('/schedules') || url.includes('/watch/episodes')) {
        finalTtl = 6 * 60 * 60 * 1000;
      } else if (url.includes('/anime/') && (url.includes('/full') || url.includes('/characters') || url.includes('/relations'))) {
        finalTtl = 24 * 60 * 60 * 1000;
      } else {
        finalTtl = 2 * 60 * 60 * 1000;
      }
    }

    if (!isRandom) {
      const fresh = await this.getCached<any>(url);
      if (fresh) return fresh;

      const stale = await serverCache.get<any>(url, true);
      if (stale) {
        if (!activeScraperJikanLocks.has(url)) {
          const bgPromise = this.performRawJikanFetch(url, retries, finalTtl)
            .then((data) => {
              activeScraperJikanLocks.delete(url);
              return data;
            })
            .catch(() => {
              activeScraperJikanLocks.delete(url);
            });
          activeScraperJikanLocks.set(url, bgPromise);
        }
        return stale;
      }
    }

    let pendingPromise = activeScraperJikanLocks.get(url);
    if (pendingPromise) return pendingPromise;

    const freshFetchPromise = this.performRawJikanFetch(url, retries, finalTtl)
      .then((data) => {
        activeScraperJikanLocks.delete(url);
        return data;
      })
      .catch((err) => {
        activeScraperJikanLocks.delete(url);
        throw err;
      });

    activeScraperJikanLocks.set(url, freshFetchPromise);
    return freshFetchPromise;
  }

  private async performRawJikanFetch(url: string, retries: number, finalTtl: number): Promise<any> {
    const isRandom = url.includes('random');

    for (let attempt = 1; attempt <= retries; attempt++) {
      await this.jikanQueuePromise;
      let resolveQueue: () => void = () => {};
      this.jikanQueuePromise = new Promise(resolve => {
        resolveQueue = resolve;
      });

      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(5000) });

        if (response.status === 429) {
          setTimeout(resolveQueue, 2500);
          await new Promise(r => setTimeout(r, 2000 * attempt));
          continue;
        }

        if (response.status === 504 || response.status === 502 || response.status === 503) {
          setTimeout(resolveQueue, 500);
          const staleFallback = await serverCache.get(url, true);
          if (staleFallback !== null) return staleFallback;
          return null;
        }

        setTimeout(resolveQueue, 500);

        if (!response.ok) {
          throw new Error(`Jikan status ${response.status}`);
        }

        const data = await response.json();
        if (data) {
          if (!isRandom) {
            await this.setCache(url, data, finalTtl);
          }
          return data;
        }
      } catch (err: any) {
        setTimeout(resolveQueue, 500);
        if (attempt === retries) {
          const staleFallback = await serverCache.get(url, true);
          if (staleFallback !== null) return staleFallback;
          return null;
        }
        await new Promise(r => setTimeout(r, 500 * attempt));
      }
    }
    return null;
  }

  private async getCached<T>(key: string): Promise<T | null> {
    return serverCache.get<T>(key);
  }

  private async setCache<T>(key: string, data: T, ttlMs: number): Promise<void> {
    await serverCache.set<T>(key, data, ttlMs);
  }

  private extractAnimeSlugFromUrl(href: string): string {
    if (!href) return '';
    try {
      const u = href.startsWith('http') ? new URL(href) : new URL(href, this.primaryOrigin);
      const parts = u.pathname.split('/').filter(Boolean);
      const animeIdx = parts.findIndex(p => p === 'anime' || p === 'anime-p' || p === 'series');
      if (animeIdx !== -1 && parts[animeIdx + 1]) {
        return parts[animeIdx + 1];
      }
      const epIdx = parts.findIndex(p => p === 'episode');
      if (epIdx !== -1 && parts[epIdx + 1]) {
        return parts[epIdx + 1].replace(/-episode-\d+.*$/i, '');
      }
      return parts.pop() || '';
    } catch {
      return href.split('/').filter(Boolean).pop() || '';
    }
  }

  /**
   * تحليل صفحة أنمي من الموقع الأساسي OkAnime (ww3.okanime.xyz)
   */
  private parseOkanimeDocument($: cheerio.CheerioAPI, rawSlug: string) {
    let rawTitle =
      $('h1.animepage-h1').first().text().trim() ||
      $('h1').first().text().trim() ||
      $('meta[property="og:title"]').attr('content') ||
      rawSlug;

    rawTitle = rawTitle
      .replace(/-\s*أوك انمي.*$/i, '')
      .replace(/-\s*OkAnime.*$/i, '')
      .replace(/^جميع\s*حلقات\s*/i, '')
      .replace(/^انمي\s+/i, '')
      .replace(/\s*مترجم.*$/i, '')
      .trim();

    const cleanedTitle = cleanAnimeTitle(rawTitle);
    const title = !isGarbageAnimeBadgeTitle(cleanedTitle) ? cleanedTitle : (cleanAnimeTitle(rawSlug.replace(/-/g, ' ')) || rawSlug.replace(/-/g, ' '));

    const posterUrl =
      $('img.animepage-poster').first().attr('src') ||
      $('img.animepage-poster').first().attr('data-src') ||
      $('meta[property="og:image"]').attr('content') ||
      '';

    const description =
      $('.animepage-synopsis .synopsis-text').first().text().trim() ||
      $('meta[property="og:description"]').attr('content') ||
      '';

    const infoMap: Record<string, string> = {};
    const knownKeys = ['النوع', 'الحالة', 'الموسم', 'سنة العرض', 'عدد الحلقات', 'مدة الحلقة', 'تقييم MAL'];
    $('.animepage-meta > *').each((_, el) => {
      const txt = $(el).text().replace(/\s+/g, ' ').trim();
      if (!txt) return;
      for (const k of knownKeys) {
        if (txt.startsWith(k)) {
          const val = txt.slice(k.length).replace(/^[:\s]+/, '').trim();
          if (val) infoMap[k] = val;
          break;
        }
      }
    });

    const genres: string[] = [];
    $('.animepage-genres a.genre-tag, .animepage-genres a').each((_, el) => {
      const g = $(el).text().trim();
      if (g && !genres.includes(g)) genres.push(g);
    });

    const ratingMatch = (infoMap['تقييم MAL'] || '').match(/(\d+(?:\.\d+)?)/);
    const rating = ratingMatch ? Math.min(10, parseFloat(ratingMatch[1])) : 8.5;

    const episodes: {
      id: string;
      num: string;
      title: string;
      link: string;
      seasonNumber?: number;
      serversCount: number;
    }[] = [];

    const epAnchorNodes = $('.animepage-main-col a[href*="/episode/"]').length > 0
      ? $('.animepage-main-col a[href*="/episode/"]')
      : $('a[href*="/episode/"]').filter((_, el) => $(el).closest('aside').length === 0);

    epAnchorNodes.each((_, el) => {
      const href = ($(el).attr('href') || '').trim();
      if (!href) return;
      const numMatch = href.match(/-episode-(\d+)(?:$|\/|\?|#)/i) || $(el).text().match(/(\d+)/);
      if (!numMatch || !numMatch[1]) return;

      const parsedNum = parseInt(numMatch[1], 10);
      if (!parsedNum || isNaN(parsedNum)) return;
      const epNum = String(parsedNum);
      const fullLink = href.startsWith('http')
        ? href
        : `${this.primaryOrigin}${href.startsWith('/') ? href : '/' + href}`;

      if (!episodes.some(e => e.num === epNum)) {
        episodes.push({
          id: `${rawSlug}__ep__${epNum}`,
          num: epNum,
          title: `الحلقة ${epNum}`,
          link: fullLink,
          seasonNumber: 1,
          serversCount: 1
        });
      }
    });

    episodes.sort((a, b) => (parseInt(a.num, 10) || 0) - (parseInt(b.num, 10) || 0));

    return {
      slug: rawSlug,
      title,
      rawTitle,
      posterUrl,
      description,
      infoMap,
      genres,
      rating,
      episodes
    };
  }

  /**
   * فك وتجميع قائمة "الأكثر شعبية اليوم":
   * - أولاً: من الموقع الأساسي #1 OkAnime (ww3.okanime.xyz/state/currently-airing)
   * - ثانياً (مساعد): من أحدث الحلقات الحية على w1.anime4up.rest عند تعذر الأساسي
   */
  public async getPopularToday(forceBypass = false): Promise<AnimeItem[]> {
    const cacheKey = 'popular_today_okanime_v3';
    if (!forceBypass) {
      const cached = await this.getCached<AnimeItem[]>(cacheKey);
      if (cached && cached.length > 0 && !cached.some((it) => isGarbageAnimeBadgeTitle(it?.title))) return cached;
    }

    return this.coalesceScrape(cacheKey, async () => {
      if (!forceBypass) {
        const cached = await this.getCached<AnimeItem[]>(cacheKey);
        if (cached && cached.length > 0 && !cached.some((it) => isGarbageAnimeBadgeTitle(it?.title))) return cached;
      }

    try {
      const html = await this.fetchOkanimeHtml('/state/currently-airing', 6000);
      const $ = cheerio.load(html);
      const items: AnimeItem[] = [];
      const seen = new Set<string>();

      $('.anime-card:not(.episode-card)').each((_, el) => {
        if ($(el).closest('aside').length > 0) return;
        const href = $(el).find('a[href*="/anime/"]').first().attr('href') || '';
        const slug = this.extractAnimeSlugFromUrl(href);
        if (!slug || seen.has(slug)) return;

        const headingTitle = $(el).find('.anime-title h4 a, .anime-title h4, h4 a, h4').first().text().replace(/\s+/g, ' ').trim();
        const imgAlt = ($(el).find('img').first().attr('alt') || '').replace(/\s+/g, ' ').trim();
        const linkTitle = ($(el).find('a[href*="/anime/"]').first().attr('title') || '').replace(/\s+/g, ' ').trim();
        const rawTitle = [headingTitle, imgAlt, linkTitle, slug.replace(/-/g, ' ')].find(
          (cand) => cand && !isGarbageAnimeBadgeTitle(cand),
        ) || '';
        if (!rawTitle) return;
        const resolvedTitle = cleanAnimeTitle(rawTitle);
        const safeTitle = !isGarbageAnimeBadgeTitle(resolvedTitle) ? resolvedTitle : (cleanAnimeTitle(slug.replace(/-/g, ' ')) || slug.replace(/-/g, ' '));

        const badgeText = $(el).find('.ep-number-badge, .badge').text().trim();
        const epMatch = badgeText.match(/(\d+)/);
        const epNum = epMatch ? epMatch[1] : '1';
        const img = $(el).find('img').first().attr('src') || $(el).find('img').first().attr('data-src') || '';

        seen.add(slug);
        items.push({
          id: slug,
          title: safeTitle,
          episode: epNum,
          link: `${this.primaryOrigin}/anime/${slug}`,
          imageUrl: img,
          rating: 8.7
        });
      });

      if (items.length > 0) {
        await this.setCache(cacheKey, items, 30 * 60 * 1000);
        return items;
      }
    } catch {}

    try {
      const a4uRecent = await fetchAnime4upRecentEpisodesEdge(1).catch(() => []);
      const backupList = a4uRecent.length > 0 ? a4uRecent : await fetchShahiidRecentEpisodesEdge(1).catch(() => []);
      if (backupList.length > 0) {
        const mapped: AnimeItem[] = backupList.slice(0, 18).map((r) => ({
          id: `search-${cleanAnimeTitle(r.title) || r.title}`,
          title: cleanAnimeTitle(r.title) || r.title,
          episode: r.episode,
          link: r.link,
          imageUrl: r.imageUrl,
          rating: 8.5
        }));
        await this.setCache(cacheKey, mapped, 30 * 60 * 1000);
        return mapped;
      }
      return [];
    } catch {
      return [];
    }
    });
  }

  /**
   * 1. أحدث الحلقات المترجمة:
   * - أولاً (الأساسي #1): من ww3.okanime.xyz/recently-uploaded-episodes
   * - ثانياً (المساعد #2): من صندوق .bixbox.ongoing في animedar.net عند تعذر الأساسي
   */
  public async getRecentEpisodes(forceBypass = false, page = 1): Promise<AnimeItem[]> {
    const safePage = Math.max(1, Math.floor(Number(page) || 1));
    if (IS_EXTERNAL_FETCH_DISABLED) {
      return CURATED_ANIME_LIST.map((anime) => ({
        id: String(anime.mal_id),
        title: anime.title_english || anime.title,
        episode: String(anime.latestEpisode),
        link: `/anime/${anime.mal_id}/episode/${anime.latestEpisode}`,
        imageUrl: anime.posterUrl,
        rating: anime.rating
      }));
    }

    const cacheKey = `recent_episodes_active_v5_page_${safePage}`;
    const hasBadRecentTitle = (arr?: AnimeItem[] | null) =>
      !arr ||
      arr.length === 0 ||
      arr.some((it) => !it?.title || String(it.title).trim().toLowerCase() === 'anime' || isGarbageAnimeBadgeTitle(it.title));
    if (!forceBypass) {
      const cached = await this.getCached<AnimeItem[]>(cacheKey);
      if (!hasBadRecentTitle(cached)) return cached!;
    } else {
      await serverCache.delete(cacheKey);
      if (safePage === 1) {
        await serverCache.delete('recent_episodes');
      }
    }

    return this.coalesceScrape(`${cacheKey}${forceBypass ? ':force' : ''}`, async () => {

    try {
      const validItems: AnimeItem[] = [];
      const seenSlugs = new Set<string>();

      // الترتيب التلقائي حسب أولوية السجل المركزي وقاطع الدائرة (المصادر النشطة فقط)
      const okActive = isSourceEnabled('okanime') && !isSourceCircuitOpen('okanime');
      const a4uPriority = getSourceConfig('anime4up')?.priority ?? 1;
      const okPriority = getSourceConfig('okanime')?.priority ?? 9;
      const tryOkFirst = okActive && okPriority < a4uPriority;

      const tryFetchOkanimeRecent = async () => {
        if (!isSourceEnabled('okanime') || isSourceCircuitOpen('okanime')) return;
        const okPath = safePage > 1 ? `/recently-uploaded-episodes?page=${safePage}` : '/recently-uploaded-episodes';
        const okHtml = await this.fetchOkanimeHtml(okPath, 6000).catch(() => '');
        if (!okHtml) return;
        const $ok = cheerio.load(okHtml);
        $ok('[data-track-card="episode"]').each((_, el) => {
          if ($ok(el).closest('aside').length > 0) return;
          const href = $ok(el).find('a[href*="/episode/"]').first().attr('href') || '';
          const trackSlug = ($ok(el).attr('data-track-anime') || '').trim();
          const slug = trackSlug || this.extractAnimeSlugFromUrl(href);
          if (!slug || seenSlugs.has(slug)) return;

          const epAttr = ($ok(el).attr('data-umami-event-episode_number') || '').trim();
          const badgeText = $ok(el).find('.ep-number-badge').text().trim();
          const epMatch = epAttr.match(/^(\d+)$/) || href.match(/-episode-(\d+)/i) || badgeText.match(/(\d+)/);
          if (!epMatch || !epMatch[1]) return;

          const epNum = epMatch[1];
          const stripEpSuffix = (s: string) =>
            s
              .replace(/\s+/g, ' ')
              .replace(/\s*الحلقة\s*\d+.*$/i, '')
              .replace(/\s*مترجمة.*$/i, '')
              .trim();
          const headingCand = stripEpSuffix($ok(el).find('.anime-title h4 a, .anime-title h4, h4 a, h4').first().text());
          const imgAltCand = stripEpSuffix($ok(el).find('img').first().attr('alt') || '');
          const linkTitleCand = stripEpSuffix($ok(el).find('a').first().attr('title') || '');
          const rawTitle = [headingCand, imgAltCand, linkTitleCand, slug.replace(/-/g, ' ')].find(
            (cand) => cand && !isGarbageAnimeBadgeTitle(cand),
          ) || slug.replace(/-/g, ' ');
          const cleaned = cleanAnimeTitle(rawTitle);
          const safeTitle = !isGarbageAnimeBadgeTitle(cleaned)
            ? cleaned
            : (cleanAnimeTitle(slug.replace(/-/g, ' ')) || slug.replace(/-/g, ' '));

          const img =
            $ok(el).find('.episode-image img, img').first().attr('src') ||
            $ok(el).find('.episode-image img, img').first().attr('data-src') ||
            '';

          const fullLink = href.startsWith('http')
            ? href
            : `${this.primaryOrigin}/episode/${slug}-episode-${epNum}`;

          const rawMalAttr = ($ok(el).attr('data-umami-event-mal_id') || '').trim();
          const malId = /^\d+$/.test(rawMalAttr) ? rawMalAttr : undefined;
          seenSlugs.add(slug);
          validItems.push({
            id: `${slug}__ep__${epNum}`,
            title: safeTitle,
            episode: epNum,
            link: fullLink,
            imageUrl: img,
            rating: 8.6,
            malId,
            okanimeSlug: slug,
          });
        });
      };

      const safeRecentTitle = (rawTitle: string, link?: string): string => {
        const cleaned = cleanAnimeTitle(rawTitle);
        if (cleaned && cleaned !== 'Anime' && !isGarbageAnimeBadgeTitle(cleaned)) return cleaned;
        if (link) {
          try {
            const decoded = decodeURIComponent(String(link));
            const seg = decoded
              .replace(/^https?:\/\/[^/]+/i, '')
              .split('/')
              .filter(Boolean)
              .pop() || '';
            const slugClean = seg
              .replace(/-(?:ep|episode)-?\d+.*$/i, '')
              .replace(/-\d+$/i, '')
              .replace(/[-_]+/g, ' ')
              .trim();
            const fromSlug = cleanAnimeTitle(slugClean);
            if (fromSlug && fromSlug !== 'Anime' && !isGarbageAnimeBadgeTitle(fromSlug)) {
              return fromSlug;
            }
          } catch {}
        }
        return '';
      };

      const tryFetchAnime4upRecent = async () => {
        const a4uRecent = await fetchAnime4upRecentEpisodesEdge(safePage).catch(() => []);
        for (const item of a4uRecent) {
          if (seenSlugs.has(item.id)) continue;
          const resolvedTitle = safeRecentTitle(item.title, item.link);
          if (!resolvedTitle) continue;
          seenSlugs.add(item.id);
          validItems.push({
            id: item.id,
            title: resolvedTitle,
            episode: item.episode,
            link: item.link,
            imageUrl: item.imageUrl,
            rating: 8.5,
          });
        }
      };

      const tryFetchShahiidRecent = async () => {
        const shahiidRecent = await fetchShahiidRecentEpisodesEdge(safePage).catch(() => []);
        for (const item of shahiidRecent) {
          if (seenSlugs.has(item.id)) continue;
          const resolvedTitle = safeRecentTitle(item.title, item.link);
          if (!resolvedTitle) continue;
          seenSlugs.add(item.id);
          validItems.push({
            id: item.id,
            title: resolvedTitle,
            episode: item.episode,
            link: item.link,
            imageUrl: item.imageUrl,
            rating: 8.5,
          });
        }
      };

      if (tryOkFirst) {
        await tryFetchOkanimeRecent();
        if (validItems.length === 0) await tryFetchAnime4upRecent();
        if (validItems.length === 0) await tryFetchShahiidRecent();
      } else {
        await tryFetchAnime4upRecent();
        if (validItems.length === 0) await tryFetchShahiidRecent();
        if (validItems.length === 0) await tryFetchOkanimeRecent();
      }

      if (validItems.length > 0) {
        const enrichedItems = await anilistService
          .batchResolveRecentAnimePosters(validItems)
          .catch(() => validItems);
        await this.setCache(cacheKey, enrichedItems, 5 * 60 * 1000);
        if (safePage === 1) {
          await this.setCache('recent_episodes', enrichedItems, 5 * 60 * 1000);
        }
        return enrichedItems;
      }

      throw new Error('No recent episodes found from OkAnime, Anime4up, or Shahiid');
    } catch {
      const stale = await serverCache.get<AnimeItem[]>(cacheKey, true);
      if (stale && stale.length > 0) return stale;
      if (safePage === 1) {
        const stalePage1 = await serverCache.get<AnimeItem[]>('recent_episodes', true);
        if (stalePage1 && stalePage1.length > 0) return stalePage1;
        try {
          const airing = await anilistService.getSeasonAnime(undefined, undefined, 20);
          if (airing.length > 0) {
            return airing.map((a: any) => ({
              id: `${a.mal_id}-episode-${Math.max(1, Number(a.latestEpisode || a.episodes || 1))}`,
              title: cleanAnimeTitle(a.title_english || a.title) || a.title_english || a.title,
              episode: String(a.latestEpisode || a.episodes || 1),
              link: `/anime/${a.mal_id}`,
              imageUrl: a.images?.jpg?.large_image_url || a.images?.jpg?.image_url || '',
              rating: a.score || 8.4,
              malId: a.mal_id ? String(a.mal_id) : undefined,
            }));
          }
        } catch {}
      }
      if (safePage > 1) return [];
      return [];
    }
    });
  }

  /**
   * 2. جدول البث المباشر المطابق للمصدر الأساسي ww3.okanime.xyz/schedule
   */
  public async getScheduleByDayMap(forceBypass = false): Promise<Record<string, any[]>> {
    const cacheKey = 'schedule_okanime_week_v2';
    if (!forceBypass) {
      const cached = await this.getCached<Record<string, any[]>>(cacheKey);
      if (cached && Object.keys(cached).length > 0) return cached;
    } else {
      await serverCache.delete(cacheKey);
    }

    return this.coalesceScrape(`${cacheKey}${forceBypass ? ':force' : ''}`, async () => {

    const sectionDayMap: Record<string, string> = {
      schedule_day_5: 'saturday',
      schedule_day_6: 'sunday',
      schedule_day_0: 'monday',
      schedule_day_1: 'tuesday',
      schedule_day_2: 'wednesday',
      schedule_day_3: 'thursday',
      schedule_day_4: 'friday',
    };

    try {
      const html = await this.fetchOkanimeHtml('/schedule', 7000);
      const $ = cheerio.load(html);
      const weekMap: Record<string, any[]> = {
        saturday: [],
        sunday: [],
        monday: [],
        tuesday: [],
        wednesday: [],
        thursday: [],
        friday: [],
      };

      $('[data-track-section^="schedule_day_"]').each((_, secEl) => {
        const secAttr = ($(secEl).attr('data-track-section') || '').trim();
        let dayKey = sectionDayMap[secAttr];
        if (!dayKey) {
          const heading = $(secEl).find('h2, h3, .schedule-day-title').first().text();
          if (heading.includes('السبت')) dayKey = 'saturday';
          else if (heading.includes('الأحد') || heading.includes('الاحد')) dayKey = 'sunday';
          else if (heading.includes('الإثنين') || heading.includes('الاثنين')) dayKey = 'monday';
          else if (heading.includes('الثلاثاء')) dayKey = 'tuesday';
          else if (heading.includes('الأربعاء') || heading.includes('الاربعاء')) dayKey = 'wednesday';
          else if (heading.includes('الخميس')) dayKey = 'thursday';
          else if (heading.includes('الجمعة')) dayKey = 'friday';
        }
        if (!dayKey) return;

        $(secEl).find('.schedule-row').each((__, rowEl) => {
          const href = ($(rowEl).attr('href') || '').trim();
          const slug = ($(rowEl).attr('data-track-anime') || this.extractAnimeSlugFromUrl(href)).trim();
          const malAttr = ($(rowEl).attr('data-umami-event-mal_id') || '').trim();
          const malNum = /^\d+$/.test(malAttr) ? Number(malAttr) : undefined;
          const posterUrl =
            $(rowEl).find('img.schedule-poster, img').first().attr('src') ||
            $(rowEl).find('img.schedule-poster, img').first().attr('data-src') ||
            '';
          const rawTitle = $(rowEl).find('.schedule-row-title').first().text().replace(/\s+/g, ' ').trim();
          if (!rawTitle && !slug) return;
          const title = cleanAnimeTitle(rawTitle) || rawTitle || slug;
          const type = $(rowEl).find('.schedule-type-badge').first().text().replace(/\s+/g, ' ').trim() || 'TV';
          const timeStr = $(rowEl).find('.schedule-row-time').first().text().trim();

          let epCount: number | undefined;
          let ratingScore: number | undefined;
          $(rowEl).find('span').each((___, spEl) => {
            const spTxt = $(spEl).text().trim();
            const epM = spTxt.match(/(\d+)\s*حلقة/);
            if (epM && !epCount) epCount = parseInt(epM[1], 10);
            const rateM = spTxt.match(/★\s*(\d+(?:\.\d+)?)/);
            if (rateM && !ratingScore) ratingScore = parseFloat(rateM[1]);
          });

          const targetId = slug || (malNum ? String(malNum) : title);
          if (!weekMap[dayKey].some((item) => String(item._id) === String(targetId))) {
            weekMap[dayKey].push({
              _id: targetId,
              id: targetId,
              slug,
              mal_id: malNum,
              title,
              title_english: title,
              posterUrl,
              imageUrl: posterUrl,
              images: {
                jpg: {
                  large_image_url: posterUrl,
                  image_url: posterUrl,
                },
              },
              rating: ratingScore || null,
              score: ratingScore || 0,
              episodes: epCount || undefined,
              episodesCount: epCount ? String(epCount) : undefined,
              type,
              broadcast: {
                time: timeStr || '',
                day: dayKey,
              },
              link: href || `${this.primaryOrigin}/anime/${slug}`,
            });
          }
        });
      });

      const hasAny = Object.values(weekMap).some((arr) => arr.length > 0);
      if (hasAny) {
        await this.setCache(cacheKey, weekMap, 2 * 60 * 60 * 1000);
        return weekMap;
      }
    } catch {}

    const stale = await serverCache.get<Record<string, any[]>>(cacheKey, true);
    if (stale && Object.keys(stale).length > 0) return stale;
    return {};
    });
  }

  public async getSchedule(day?: string, forceBypass = false): Promise<AnimeItem[]> {
    const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    const targetDay = (day && days.includes(day.toLowerCase()) ? day.toLowerCase() : days[new Date().getDay()]);

    const weekMap = await this.getScheduleByDayMap(forceBypass).catch(() => ({} as Record<string, any[]>));
    if (weekMap && Array.isArray(weekMap[targetDay]) && weekMap[targetDay].length > 0) {
      return weekMap[targetDay];
    }

    try {
      const { anilistService } = await import('./anilistService');
      const aniSchedule = await anilistService.getScheduleByDay(targetDay).catch(() => []);
      if (aniSchedule && aniSchedule.length > 0) {
        return aniSchedule.map((anime: any) => ({
          id: String(anime.mal_id),
          title: anime.title_english || anime.title,
          episode: String(anime.EpisodeNumber || 1),
          link: `/anime/${anime.mal_id}/`,
          imageUrl: anime.images?.jpg?.large_image_url || anime.images?.jpg?.image_url || '',
          rating: anime.score || 8.0
        }));
      }
    } catch {}

    return [];
  }

  private async parseOkanimeCatalogListing(
    pathWithQuery: string,
    defaultType: string
  ): Promise<{ items: any[]; hasNext: boolean }> {
    const html = await this.fetchOkanimeHtml(pathWithQuery, 7000);
    const $ = cheerio.load(html);
    const items: any[] = [];
    const seen = new Set<string>();

    $('.anime-card').each((_, el) => {
      if ($(el).closest('aside').length > 0) return;
      const href = ($(el).find('a[href*="/anime/"]').first().attr('href') || '').trim();
      const slug = this.extractAnimeSlugFromUrl(href);
      if (!slug || seen.has(slug)) return;

      const headingCand = $(el).find('.anime-title h4 a, .anime-title h4, h4 a, h4').first().text().replace(/\s+/g, ' ').trim();
      const imgAltCand = ($(el).find('img').first().attr('alt') || '').replace(/\s+/g, ' ').trim();
      const linkTitleCand = ($(el).find('a[href*="/anime/"]').first().attr('title') || '').replace(/\s+/g, ' ').trim();
      const rawTitle = [headingCand, imgAltCand, linkTitleCand, slug.replace(/-/g, ' ')].find(
        (cand) => cand && !isGarbageAnimeBadgeTitle(cand),
      ) || '';
      if (!rawTitle) return;
      const cleanedTitle = cleanAnimeTitle(rawTitle);
      const safeTitle = !isGarbageAnimeBadgeTitle(cleanedTitle) ? cleanedTitle : (cleanAnimeTitle(slug.replace(/-/g, ' ')) || slug.replace(/-/g, ' '));

      const posterUrl =
        $(el).find('img').first().attr('src') ||
        $(el).find('img').first().attr('data-src') ||
        '';
      const epText = $(el).find('.anime-title h5, h5').first().text().trim();
      const epMatch = epText.match(/(\d+)/);
      const episodesCount = epMatch ? parseInt(epMatch[1], 10) : undefined;
      const type = $(el).find('.anime-details small').first().text().replace(/\s+/g, ' ').trim() || defaultType;
      const genres = $(el)
        .find('.anime-details ul li')
        .map((__, li) => $(li).text().replace(/\s+/g, ' ').trim())
        .get()
        .filter(Boolean);
      const description = $(el).find('.anime-details p').first().text().replace(/\s+/g, ' ').trim();

      seen.add(slug);
      items.push({
        _id: slug,
        id: slug,
        slug,
        title: safeTitle,
        posterUrl,
        imageUrl: posterUrl,
        type,
        episodesCount: episodesCount || (defaultType === 'فيلم' ? 1 : undefined),
        genres,
        description,
        link: href.startsWith('http') ? href : `${this.primaryOrigin}/anime/${slug}`,
      });
    });

    const pageMatch = pathWithQuery.match(/[?&]page=(\d+)/);
    const currentPage = pageMatch ? parseInt(pageMatch[1], 10) : 1;
    let hasNext = false;
    $('.pagination a').each((_, aEl) => {
      const aHref = ($(aEl).attr('href') || '').trim();
      const rel = ($(aEl).attr('rel') || '').toLowerCase();
      if (rel === 'next' || aHref.includes(`page=${currentPage + 1}`)) {
        hasNext = true;
      }
    });
    if (!hasNext && items.length >= 28) hasNext = true;

    return { items, hasNext };
  }

  public async getAnimeMovies(page = 1, forceBypass = false): Promise<{ items: any[]; hasNext: boolean }> {
    const safePage = Math.max(1, Math.floor(Number(page) || 1));
    const cacheKey = `okanime_movies_v1_p_${safePage}`;
    if (!forceBypass) {
      const cached = await this.getCached<{ items: any[]; hasNext: boolean }>(cacheKey);
      if (cached && cached.items?.length > 0) return cached;
    } else {
      await serverCache.delete(cacheKey);
    }

    return this.coalesceScrape(`${cacheKey}${forceBypass ? ':force' : ''}`, async () => {
    try {
      const path = safePage > 1 ? `/anime-movies?page=${safePage}` : '/anime-movies';
      const result = await this.parseOkanimeCatalogListing(path, 'فيلم');
      if (result.items.length > 0) {
        await this.setCache(cacheKey, result, 60 * 60 * 1000);
        return result;
      }
    } catch {}

    try {
      const globalMovies = await anilistService.getTopCatalogPage(safePage, 'MOVIE', 28);
      if (globalMovies.items.length > 0) {
        const mapped = {
          items: globalMovies.items.map((m: any) => {
            const idStr = String(m.mal_id || m._id || '');
            const poster = m.images?.jpg?.large_image_url || m.images?.jpg?.image_url || '';
            const title = cleanAnimeTitle(m.title_english || m.title) || m.title_english || m.title;
            return {
              _id: idStr,
              id: idStr,
              mal_id: m.mal_id,
              title,
              posterUrl: poster,
              imageUrl: poster,
              rating: m.score || 8.4,
              type: 'فيلم',
              episodesCount: m.episodes || 1,
              genres: Array.isArray(m.genres) ? m.genres.map((g: any) => g.name).filter(Boolean) : [],
            };
          }),
          hasNext: globalMovies.hasNext,
        };
        await this.setCache(cacheKey, mapped, 30 * 60 * 1000);
        return mapped;
      }
    } catch {}

    const stale = await serverCache.get<{ items: any[]; hasNext: boolean }>(cacheKey, true);
    if (stale && stale.items?.length > 0) return stale;
    return { items: [], hasNext: false };
    });
  }

  public async getTopAnime(page = 1, forceBypass = false): Promise<{ items: any[]; hasNext: boolean }> {
    const safePage = Math.max(1, Math.floor(Number(page) || 1));
    const cacheKey = `okanime_top_v1_p_${safePage}`;
    if (!forceBypass) {
      const cached = await this.getCached<{ items: any[]; hasNext: boolean }>(cacheKey);
      if (cached && cached.items?.length > 0) return cached;
    } else {
      await serverCache.delete(cacheKey);
    }

    return this.coalesceScrape(`${cacheKey}${forceBypass ? ':force' : ''}`, async () => {
    try {
      const path = safePage > 1 ? `/top-anime?page=${safePage}` : '/top-anime';
      const result = await this.parseOkanimeCatalogListing(path, 'مسلسل');
      if (result.items.length > 0) {
        await this.setCache(cacheKey, result, 60 * 60 * 1000);
        return result;
      }
    } catch {}

    try {
      const globalTop = await anilistService.getTopCatalogPage(safePage, undefined, 28);
      if (globalTop.items.length > 0) {
        const mapped = {
          items: globalTop.items.map((m: any) => {
            const idStr = String(m.mal_id || m._id || '');
            const poster = m.images?.jpg?.large_image_url || m.images?.jpg?.image_url || '';
            const title = cleanAnimeTitle(m.title_english || m.title) || m.title_english || m.title;
            return {
              _id: idStr,
              id: idStr,
              mal_id: m.mal_id,
              title,
              posterUrl: poster,
              imageUrl: poster,
              rating: m.score || 8.5,
              type: 'مسلسل',
              episodesCount: m.episodes || undefined,
              genres: Array.isArray(m.genres) ? m.genres.map((g: any) => g.name).filter(Boolean) : [],
            };
          }),
          hasNext: globalTop.hasNext,
        };
        await this.setCache(cacheKey, mapped, 30 * 60 * 1000);
        return mapped;
      }
    } catch {}

    const stale = await serverCache.get<{ items: any[]; hasNext: boolean }>(cacheKey, true);
    if (stale && stale.items?.length > 0) return stale;
    if (safePage === 1) {
      return {
        items: CURATED_ANIME_LIST.map((a) => ({
          _id: String(a.mal_id),
          id: String(a.mal_id),
          mal_id: a.mal_id,
          title: a.title_english || a.title,
          posterUrl: a.posterUrl,
          imageUrl: a.posterUrl,
          rating: a.rating,
          type: 'مسلسل',
          episodesCount: a.latestEpisode,
        })),
        hasNext: false,
      };
    }
    return { items: [], hasNext: false };
    });
  }

  private cleanQueryForSearch(query: string): string {
    return cleanSearchQueryUnified(query);
  }

  private extractTargetSeasonNumber(query: string): number {
    return extractSeasonAndPartFromTitle(query).seasonNumber;
  }

  private scoreSearchCandidates(
    query: string,
    results: { slug: string; title: string; href: string; isUpcoming?: boolean }[]
  ): { slug: string | null; score: number } {
    if (!results || results.length === 0) return { slug: null, score: -999 };

    const targetSeason = this.extractTargetSeasonNumber(query);
    let bestSlug: string | null = null;
    let highestScore = -999;

    for (const item of results) {
      const score = scoreTitleCandidateUnified(query, item.title || item.slug, {
        candidateSlug: item.slug,
        preferredSeasonNum: targetSeason,
        isUpcoming: item.isUpcoming,
      });
      if (score > highestScore) {
        highestScore = score;
        bestSlug = item.slug;
      }
    }

    if (highestScore < 45) {
      return { slug: null, score: highestScore };
    }
    return { slug: bestSlug, score: highestScore };
  }

  /**
   * 3. البحث الذكي في الموقع الأساسي ww3.okanime.xyz
   */
  public async searchAnime(query: string): Promise<string | null> {
    if (!query || !query.trim()) return null;
    if (IS_EXTERNAL_FETCH_DISABLED) {
      const q = query.toLowerCase().trim();
      const match = CURATED_ANIME_LIST.find(a =>
        a.title.toLowerCase().includes(q) ||
        a.title_english.toLowerCase().includes(q)
      );
      return match ? String(match.mal_id) : String(CURATED_ANIME_LIST[0].mal_id);
    }

    const normalizedKey = query.toLowerCase().trim();
    const cacheKey = `search_okanime_primary_v4:${normalizedKey}`;
    const cached = await this.getCached<string | null>(cacheKey);
    if (cached !== null) return cached;

    return this.coalesceScrape(cacheKey, async () => {
      if (!isSourceEnabled('okanime') || isSourceCircuitOpen('okanime')) return null;
      const trySearchOk = async (qStr: string): Promise<string | null> => {
        try {
          const okHtml = await this.fetchOkanimeHtml(`/search?q=${encodeURIComponent(qStr)}`, 2800);
          const $ok = cheerio.load(okHtml);
          const okResults: { slug: string; title: string; href: string; isUpcoming?: boolean }[] = [];

          $ok('.anime-card').each((_, el) => {
            if ($ok(el).closest('aside').length > 0) return;
            const href = $ok(el).find('a[href*="/anime/"]').first().attr('href') || '';
            if (!href || href.includes('${')) return;
            const slug = this.extractAnimeSlugFromUrl(href);
            if (!slug) return;

            const rawTitleCand = (
              $ok(el).find('.anime-title h4 a, .anime-title h4, h4 a, h4').first().text() ||
              $ok(el).find('img').attr('alt') ||
              $ok(el).find('a[href*="/anime/"]').first().attr('title') ||
              ''
            ).replace(/\s+/g, ' ').trim();
            const title = !isGarbageAnimeBadgeTitle(rawTitleCand) ? rawTitleCand : slug.replace(/-/g, ' ');

            const badge = $ok(el).text();
            const isUpcoming = badge.includes('قادم') || badge.toLowerCase().includes('upcoming');

            if (title && !okResults.some(r => r.slug === slug)) {
              okResults.push({ slug, title, href, isUpcoming });
            }
          });

          if (okResults.length > 0) {
            const scored = this.scoreSearchCandidates(qStr, okResults);
            return scored.slug;
          }
        } catch {}
        return null;
      };

      const directHit = await trySearchOk(query.trim());
      if (directHit) {
        await this.setCache(cacheKey, directHit, 24 * 60 * 60 * 1000);
        return directHit;
      }

      const cleaned = this.cleanQueryForSearch(query);
      if (cleaned && cleaned !== query.trim() && cleaned.length >= 2) {
        const cleanedHit = await trySearchOk(cleaned);
        if (cleanedHit) {
          await this.setCache(cacheKey, cleanedHit, 24 * 60 * 60 * 1000);
          return cleanedHit;
        }
      }
      return null;
    });
  }

  /**
   * 3.5. جلب قائمة الأنميات المدبلجة (SpacePowerFan + EgyDead)
   */
  public async getDubbedAnimeCatalog(
    page = 1,
    search = '',
    forceBypass = false,
  ): Promise<{ items: any[]; hasNext: boolean }> {
    const safePage = Math.max(1, page);
    const cacheKey = `dubbed_catalog_v1_p_${safePage}_q_${(search || '').trim().toLowerCase()}`;
    if (!forceBypass) {
      const cached = await this.getCached<{ items: any[]; hasNext: boolean }>(cacheKey);
      if (cached && cached.items?.length > 0) return cached;
    }
    const res = await fetchCombinedDubbedCatalogEdge(safePage, search).catch(() => ({
      items: [],
      hasNext: false,
    }));
    if (res.items.length > 0) {
      await this.setCache(cacheKey, res, 60 * 60 * 1000);
    }
    return res;
  }

  /**
   * 4. جلب تفاصيل الأنمي والحلقات من OkAnime + المصادر الاحتياطية (Anime4up / MySeed) والمدبلجة (SpacePowerFan / EgyDead)
   */
  public async getAnimeDetails(animeId: string, preferredSeasonNum?: number): Promise<any> {
    if (IS_EXTERNAL_FETCH_DISABLED) {
      return getCuratedAnimeById(animeId);
    }

    const rawId = String(animeId || '').trim();
    if (rawId.startsWith('spf__')) {
      const spf = await fetchSpacePowerFanDetailsBySlugEdge(rawId).catch(() => null);
      if (spf) {
        return {
          _id: spf.id,
          title: spf.title,
          posterUrl: spf.posterUrl,
          description: spf.description,
          episodes: spf.episodes,
          seasonsList: spf.episodes.length > 0 ? [{
            seasonId: spf.id,
            seasonTitle: 'الحلقات المدبلجة',
            title: 'الحلقات المدبلجة',
            seasonNumber: 1,
            episodes: spf.episodes,
          }] : [],
          genres: spf.genres || ['مدبلج للعربية'],
          rating: 8.4,
          status: spf.status || 'مكتمل',
          type: 'مدبلج',
          isDubbed: true,
          episodesCount: String(spf.episodes.length),
          releaseYear: '2025',
        };
      }
      return null;
    }

    if (rawId.startsWith('egy__')) {
      const egy = await fetchEgyDeadDetailsBySlugEdge(rawId).catch(() => null);
      if (egy) {
        return {
          _id: egy.id,
          title: egy.title,
          posterUrl: egy.posterUrl,
          description: egy.description,
          episodes: egy.episodes,
          seasonsList: egy.episodes.length > 0 ? [{
            seasonId: egy.id,
            seasonTitle: 'الحلقات المدبلجة',
            title: 'الحلقات المدبلجة',
            seasonNumber: 1,
            episodes: egy.episodes,
          }] : [],
          genres: egy.genres || ['مدبلج للعربية'],
          rating: 8.4,
          status: egy.status || 'مكتمل',
          type: 'مدبلج',
          isDubbed: true,
          episodesCount: String(egy.episodes.length),
          releaseYear: '2025',
        };
      }
      return null;
    }

    if (rawId.startsWith('mp__') || rawId.startsWith('sd__')) {
      const dub = rawId.startsWith('mp__')
        ? await fetchModablajPlusDetailsByIdEdge(rawId).catch(() => null)
        : await fetchStarDimaDetailsByIdEdge(rawId).catch(() => null);
      if (dub) {
        const grouped = new Map<number, typeof dub.episodes>();
        for (const ep of dub.episodes) {
          const s = ep.seasonNumber || 1;
          if (!grouped.has(s)) grouped.set(s, []);
          grouped.get(s)!.push(ep);
        }
        const seasonsList = Array.from(grouped.entries())
          .sort((a, b) => a[0] - b[0])
          .map(([seasonNumber, eps]) => ({
            seasonId: `${dub.id}_s${seasonNumber}`,
            seasonTitle: grouped.size > 1 ? `الموسم ${seasonNumber}` : 'الحلقات المدبلجة',
            title: grouped.size > 1 ? `الموسم ${seasonNumber}` : 'الحلقات المدبلجة',
            seasonNumber,
            episodes: eps,
          }));
        return {
          _id: dub.id,
          title: dub.title,
          posterUrl: dub.posterUrl,
          description: dub.description,
          episodes: dub.episodes,
          seasonsList,
          genres: dub.genres || ['مدبلج للعربية'],
          rating: 8.4,
          status: dub.status || 'مكتمل',
          type: 'مدبلج',
          isDubbed: true,
          episodesCount: String(dub.episodes.length),
          releaseYear: dub.year || '2025',
        };
      }
      return null;
    }

    let cleanSlug = rawId;
    if (cleanSlug.includes('__ep__')) {
      cleanSlug = cleanSlug.split('__ep__')[0];
    }
    if (cleanSlug.startsWith('http')) {
      cleanSlug = this.extractAnimeSlugFromUrl(cleanSlug);
    }
    cleanSlug = cleanSlug.replace(/^\/+|\/+$/g, '');

    const cacheKey = `anime_okanime_primary_v2:${cleanSlug}:s${preferredSeasonNum || 'auto'}`;
    const cached = await this.getCached<any>(cacheKey);
    if (cached && Array.isArray(cached.episodes) && cached.episodes.length > 0) return cached;

    return this.coalesceScrape(cacheKey, async () => {
    // 1. المحاولة من الموقع الأساسي #1: ww3.okanime.xyz
    let okanimeResult: any = null;
    try {
      if (!isSourceEnabled('okanime') || isSourceCircuitOpen('okanime')) {
        throw new Error('OkAnime disabled');
      }
      const okHtml = await this.fetchOkanimeHtml(`/anime/${cleanSlug}`, 2800);
      const $ok = cheerio.load(okHtml);
      const parsed = this.parseOkanimeDocument($ok, cleanSlug);

      if (parsed.title && parsed.title.length > 1) {
        const seasonNumber = this.extractTargetSeasonNumber(parsed.rawTitle + ' ' + cleanSlug) || preferredSeasonNum || 1;
        const formattedEpisodes = parsed.episodes.map(ep => ({
          id: ep.id,
          num: ep.num,
          title: ep.title,
          link: ep.link,
          seasonNumber
        }));

        const seasonsData: SeasonEpisodesGroup[] = [];
        if (formattedEpisodes.length > 0) {
          seasonsData.push({
            seasonId: cleanSlug,
            seasonTitle: `الموسم ${seasonNumber}`,
            title: `الموسم ${seasonNumber}`,
            seasonNumber,
            episodes: formattedEpisodes
          });
        }

        const statusRaw = parsed.infoMap['الحالة'] || 'مستمر';
        let status = 'مستمر';
        if (statusRaw.includes('مكتمل') || statusRaw.toLowerCase().includes('completed')) status = 'مكتمل';
        else if (statusRaw.includes('قادم') || statusRaw.toLowerCase().includes('upcoming')) status = 'قادم';

        okanimeResult = {
          _id: cleanSlug,
          title: parsed.title,
          posterUrl: parsed.posterUrl || 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 300 420%22%3E%3Crect width=%22300%22 height=%22420%22 fill=%22%2312131c%22/%3E%3C/svg%3E',
          description: parsed.description,
          episodes: formattedEpisodes,
          seasonsList: seasonsData,
          genres: parsed.genres.length > 0 ? parsed.genres : ['أكشن', 'فانتازيا'],
          rating: parsed.rating,
          status,
          type: parsed.infoMap['النوع'] || 'TV',
          episodesCount: formattedEpisodes.length > 0 ? String(formattedEpisodes.length) : (parsed.infoMap['عدد الحلقات'] || '0'),
          releaseYear: parsed.infoMap['سنة العرض'] || '2025',
          season: parsed.infoMap['الموسم'] || '2025',
          duration: parsed.infoMap['مدة الحلقة'] || '24 د',
          studio: 'Studio'
        };

        const maxOkEpReal = formattedEpisodes.reduce((m, ep) => Math.max(m, parseInt(String(ep.num || 0), 10) || 0), 0);
        const okHasEpGaps = maxOkEpReal > formattedEpisodes.length + 5;
        const isOngoingAnime = status === 'مستمر';
        if (formattedEpisodes.length > 0 && !okHasEpGaps && !isOngoingAnime) {
          await this.setCache(cacheKey, okanimeResult, 30 * 60 * 1000);
          return okanimeResult;
        }
      }
    } catch {}

    // 2. الاحتياطي #2: w1.anime4up.rest + shahiid-anime.net بالتوازي ثم m.myseed.tv
    const fallbackCandidates = [
      okanimeResult?.title || '',
      cleanSlug.replace(/-/g, ' '),
    ].filter(Boolean);

    if (fallbackCandidates.length > 0) {
      const raceEdge = <T,>(p: Promise<T>, ms: number) =>
        Promise.race([p.catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), ms))]);
      const [a4uRes, shahiidRes] = await Promise.allSettled([
        isSourceCircuitOpen('anime4up') ? Promise.resolve(null) : raceEdge(fetchAnime4upDetailsEdge(fallbackCandidates, preferredSeasonNum || 1), 2400),
        isSourceCircuitOpen('shahiid') ? Promise.resolve(null) : raceEdge(fetchShahiidAnimeDetailsEdge(fallbackCandidates, preferredSeasonNum || 1), 2400),
      ]);
      const a4uDetails = a4uRes.status === 'fulfilled' ? a4uRes.value : null;
      const shahiidDetails = shahiidRes.status === 'fulfilled' ? shahiidRes.value : null;
      const bestExtra =
        a4uDetails && shahiidDetails
          ? (shahiidDetails.episodes.length > a4uDetails.episodes.length ? shahiidDetails : a4uDetails)
          : a4uDetails || shahiidDetails;

      const unionMap = new Map<number, any>();
      const ingest = (eps: any[]) => {
        for (const ep of eps) {
          const n = parseInt(String(ep?.num || 0), 10);
          if (!Number.isFinite(n) || n <= 0) continue;
          const existing = unionMap.get(n);
          if (!existing || (existing?.isSynthesized && !ep?.isSynthesized)) {
            unionMap.set(n, ep);
          }
        }
      };
      const baseOkEps: any[] = Array.isArray(okanimeResult?.episodes) ? okanimeResult.episodes : [];
      const ranked = [
        baseOkEps,
        a4uDetails?.episodes || [],
        shahiidDetails?.episodes || [],
      ].sort((a, b) => b.length - a.length);
      for (const list of ranked) ingest(list);

      const mergedEpisodes = Array.from(unionMap.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([, ep]) => ep);

      if (mergedEpisodes.length > 0 && (mergedEpisodes.length > baseOkEps.length || (bestExtra && bestExtra.episodes.length > baseOkEps.length))) {
        const resObj = okanimeResult
          ? {
              ...okanimeResult,
              episodes: mergedEpisodes,
              episodesCount: String(mergedEpisodes.length),
              airedEpisodes: mergedEpisodes.length,
              seasonsList: [{
                seasonId: cleanSlug,
                seasonTitle: `الموسم ${preferredSeasonNum || 1}`,
                title: `الموسم ${preferredSeasonNum || 1}`,
                seasonNumber: preferredSeasonNum || 1,
                episodes: mergedEpisodes,
              }],
            }
          : {
              _id: bestExtra?.slug || cleanSlug,
              title: bestExtra?.title || cleanSlug.replace(/-/g, ' '),
              posterUrl: bestExtra?.posterUrl || '',
              description: bestExtra?.description || '',
              episodes: mergedEpisodes,
              seasonsList: [{
                seasonId: bestExtra?.slug || cleanSlug,
                seasonTitle: `الموسم ${preferredSeasonNum || 1}`,
                title: `الموسم ${preferredSeasonNum || 1}`,
                seasonNumber: preferredSeasonNum || 1,
                episodes: mergedEpisodes,
              }],
              genres: ['أكشن', 'فانتازيا'],
              rating: 8.5,
              status: bestExtra?.status || 'مستمر',
              type: 'TV',
              episodesCount: String(mergedEpisodes.length),
              airedEpisodes: mergedEpisodes.length,
              releaseYear: '2025',
              season: '2025',
              studio: 'Studio'
            };
        await this.setCache(cacheKey, resObj, 30 * 60 * 1000);
        return resObj;
      }

      const mySeedDetails = isSourceCircuitOpen('myseed')
        ? null
        : await raceEdge(fetchMySeedDetailsEdge(fallbackCandidates, preferredSeasonNum || 1), 2200);
      if (mySeedDetails && mySeedDetails.episodes.length > 0) {
        const resObj = okanimeResult
          ? {
              ...okanimeResult,
              episodes: mySeedDetails.episodes,
              episodesCount: String(mySeedDetails.episodes.length),
              seasonsList: [{
                seasonId: cleanSlug,
                seasonTitle: `الموسم ${preferredSeasonNum || 1}`,
                title: `الموسم ${preferredSeasonNum || 1}`,
                seasonNumber: preferredSeasonNum || 1,
                episodes: mySeedDetails.episodes,
              }],
            }
          : {
              _id: mySeedDetails.slug,
              title: mySeedDetails.title,
              posterUrl: mySeedDetails.posterUrl,
              description: mySeedDetails.description,
              episodes: mySeedDetails.episodes,
              seasonsList: [{
                seasonId: mySeedDetails.slug,
                seasonTitle: `الموسم ${preferredSeasonNum || 1}`,
                title: `الموسم ${preferredSeasonNum || 1}`,
                seasonNumber: preferredSeasonNum || 1,
                episodes: mySeedDetails.episodes,
              }],
              genres: ['أكشن', 'فانتازيا'],
              rating: 8.4,
              status: mySeedDetails.status,
              type: 'TV',
              episodesCount: String(mySeedDetails.episodes.length),
              releaseYear: '2025',
              season: '2025',
              studio: 'Studio'
            };
        await this.setCache(cacheKey, resObj, 30 * 60 * 1000);
        return resObj;
      }
    }

    return okanimeResult;
    });
  }

  public async getFallbackAnimeDetailsFromSources(
    candidateTitles: string[],
    preferredSeasonNum?: number,
  ): Promise<any | null> {
    if (IS_EXTERNAL_FETCH_DISABLED || !candidateTitles.length) return null;
    const seasonNum = Math.max(1, Number(preferredSeasonNum) || 1);
    const raceEdge = <T,>(p: Promise<T>, ms: number) =>
      Promise.race([p.catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), ms))]);
    const [a4uRes, shahiidRes] = await Promise.allSettled([
      isSourceCircuitOpen('anime4up') ? Promise.resolve(null) : raceEdge(fetchAnime4upDetailsEdge(candidateTitles, seasonNum), 2400),
      isSourceCircuitOpen('shahiid') ? Promise.resolve(null) : raceEdge(fetchShahiidAnimeDetailsEdge(candidateTitles, seasonNum), 2400),
    ]);
    const a4u = a4uRes.status === 'fulfilled' ? a4uRes.value : null;
    const shahiid = shahiidRes.status === 'fulfilled' ? shahiidRes.value : null;
    const bestExtra =
      a4u && shahiid
        ? (shahiid.episodes.length > a4u.episodes.length ? shahiid : a4u)
        : a4u || shahiid;
    if (bestExtra && bestExtra.episodes.length > 0) {
      return {
        _id: bestExtra.slug,
        title: bestExtra.title,
        posterUrl: bestExtra.posterUrl,
        description: bestExtra.description,
        episodes: bestExtra.episodes,
        seasonsList: [{
          seasonId: bestExtra.slug,
          seasonTitle: `الموسم ${seasonNum}`,
          title: `الموسم ${seasonNum}`,
          seasonNumber: seasonNum,
          episodes: bestExtra.episodes,
        }],
        genres: ['أكشن', 'مغامرات'],
        rating: 8.5,
        status: bestExtra.status || 'مكتمل',
        type: 'TV',
        episodesCount: String(bestExtra.episodes.length),
      };
    }

    const ms = isSourceCircuitOpen('myseed')
      ? null
      : await raceEdge(fetchMySeedDetailsEdge(candidateTitles, seasonNum), 2200);
    if (ms && ms.episodes.length > 0) {
      return {
        _id: ms.slug,
        title: ms.title,
        posterUrl: ms.posterUrl,
        description: ms.description,
        episodes: ms.episodes,
        seasonsList: [{
          seasonId: ms.slug,
          seasonTitle: `الموسم ${seasonNum}`,
          title: `الموسم ${seasonNum}`,
          seasonNumber: seasonNum,
          episodes: ms.episodes,
        }],
        genres: ['أكشن', 'مغامرات'],
        rating: 8.4,
        status: ms.status || 'مستمر',
        type: 'TV',
        episodesCount: String(ms.episodes.length),
      };
    }
    return null;
  }

  /**
   * 5. استخراج سيرفرات المشاهدة والتحميل للحلقة:
   * - أولاً: المصادر المباشرة المحددة (SpacePowerFan / EgyDead / Anime4up / MySeed) عند وجود البادئة
   * - ثانياً: OkAnime (ww3.okanime.xyz) ثم التكميل الفوري عبر w1.anime4up.rest + m.myseed.tv عند نقص السيرفرات الحديثة
   */
  public async getEpisodeServers(
    episodeId: string,
    animeId?: string,
    episodeNum?: string | number,
    seasonNumber?: number | string,
    animeTitle?: string,
    englishTitle?: string,
    romajiTitle?: string,
    okanimeSlug?: string,
    sourceMode: 'auto' | 'backup' = 'auto'
  ): Promise<EpisodeServer[]> {
    const rawInput = String(episodeId || '').trim();
    const isBackupMode = sourceMode === 'backup';
    let jikanId = animeId ? String(animeId) : '';
    let epNum = episodeNum ? String(episodeNum) : '1';
    const explicitSeason = seasonNumber ? Number(seasonNumber) : 1;
    let directEpPath = '';

    if (rawInput.includes('/episode/') && !rawInput.startsWith('a4u_ep__') && !rawInput.startsWith('egy_ep__') && !rawInput.startsWith('shahiid_ep__')) {
      try {
        const u = rawInput.startsWith('http') ? new URL(rawInput) : new URL(rawInput, this.primaryOrigin);
        directEpPath = u.pathname;
        const epMatch = directEpPath.match(/-episode-(\d+)/i);
        if (epMatch && !episodeNum) epNum = epMatch[1];
      } catch {}
    }

    if (rawInput.includes('__ep__')) {
      const [slugPart, numPart] = rawInput.split('__ep__');
      if (numPart) epNum = numPart;
      if (slugPart && (!animeId || /^\d+$/.test(String(animeId)))) {
        animeId = slugPart;
      }
    } else if (rawInput.includes('-episode-') && !rawInput.startsWith('http')) {
      const match = rawInput.match(/^(.+?)-episode-(\d+)$/);
      if (match) {
        if (/^\d+$/.test(match[1]) && !jikanId) {
          jikanId = match[1];
        } else if (!animeId || /^\d+$/.test(String(animeId))) {
          animeId = match[1];
        }
        if (!episodeNum) epNum = match[2];
      }
    }

    const cacheKey = `servers_v23_multi:${sourceMode}:${episodeId}:${jikanId}:${okanimeSlug || ''}:${romajiTitle || animeTitle || englishTitle || ''}:${explicitSeason}:${epNum}`;
    const cachedServers = await this.getCached<EpisodeServer[]>(cacheKey);
    if (cachedServers && Array.isArray(cachedServers) && cachedServers.length > 0) {
      return cachedServers;
    }

    return this.coalesceScrape(cacheKey, async () => {
    try {
      const candidateTitles: string[] = [];
      const pushCandidateTitle = (raw: unknown) => {
        const cleanT = typeof raw === 'string' ? raw.trim() : '';
        if (!cleanT) return;
        if (!candidateTitles.includes(cleanT)) candidateTitles.push(cleanT);
        const parts = cleanT.split(/[:\-–]/).map(s => s.trim()).filter(s => s.length >= 3);
        for (const part of parts) {
          if (!candidateTitles.includes(part)) candidateTitles.push(part);
        }
      };

      const mappedAnime = resolveIdMapping({
        id: animeId || jikanId || undefined,
        mediaType: 'anime',
        malId: /^\d+$/.test(jikanId) ? jikanId : undefined,
        slug: okanimeSlug || undefined,
        title: romajiTitle || englishTitle || animeTitle || undefined,
      });
      if (mappedAnime?.malId && (!jikanId || !/^\d+$/.test(jikanId))) {
        jikanId = String(mappedAnime.malId);
      }

      pushCandidateTitle(romajiTitle);
      pushCandidateTitle(englishTitle);
      pushCandidateTitle(animeTitle);
      if (mappedAnime) {
        pushCandidateTitle(mappedAnime.romajiTitle);
        pushCandidateTitle(mappedAnime.englishTitle);
        pushCandidateTitle(mappedAnime.title);
      }

      // Direct source routing (SpacePowerFan, EgyDead, Anime4up, MySeed)
      let directSourceServers: EpisodeServer[] | null = null;
      const toEpisodeServer = (s: {
        serverName: string;
        url: string;
        type: 'iframe' | 'direct' | 'hls';
        quality: '1080p' | '720p' | '480p' | 'auto' | 'multi';
        category: 'watch' | 'download';
      }): EpisodeServer => ({
        serverName: s.serverName,
        url: s.url,
        type: s.type === 'hls' || s.type === 'direct' ? 'direct' : 'iframe',
        quality: s.quality,
        category: s.category,
      });

      if (rawInput.startsWith('mp_ep__')) {
        directSourceServers = (await extractModablajPlusEpisodeServersEdge(rawInput).catch(() => [])).map(toEpisodeServer);
      } else if (rawInput.startsWith('sd_ep__') || /stardima\.(?:de|com|app)/i.test(rawInput)) {
        directSourceServers = (await extractStarDimaEpisodeServersEdge(rawInput).catch(() => [])).map(toEpisodeServer);
      } else if (rawInput.startsWith('spf_ep__') || rawInput.includes('spacepowerfan.com/')) {
        directSourceServers = (await extractSpacePowerFanEpisodeServersEdge(rawInput).catch(() => [])).map(toEpisodeServer);
        if (isBackupMode && candidateTitles.length > 0) {
          const extraMs = (await extractMySeedEpisodeServersEdge('', [...candidateTitles, `${candidateTitles[0]} مدبلج`], epNum, explicitSeason).catch(() => [])).map(toEpisodeServer);
          directSourceServers = [...directSourceServers, ...extraMs];
        }
      } else if (rawInput.startsWith('egy_ep__') || rawInput.includes('egydead.live/')) {
        directSourceServers = (await extractEgyDeadEpisodeServersEdge(rawInput).catch(() => [])).map(toEpisodeServer);
        if (isBackupMode && candidateTitles.length > 0) {
          const extraMs = (await extractMySeedEpisodeServersEdge('', [...candidateTitles, `${candidateTitles[0]} مدبلج`], epNum, explicitSeason).catch(() => [])).map(toEpisodeServer);
          directSourceServers = [...directSourceServers, ...extraMs];
        }
      } else if (rawInput.startsWith('a4u_ep__') || /animee?4up\./i.test(rawInput)) {
        directSourceServers = (await extractAnime4upEpisodeServersEdge(rawInput, candidateTitles, epNum, explicitSeason).catch(() => [])).map(toEpisodeServer);
        if (isBackupMode && candidateTitles.length > 0) {
          const [shRes, msRes] = await Promise.allSettled([
            extractShahiidAnimeEpisodeServersEdge('', candidateTitles, epNum, explicitSeason),
            extractMySeedEpisodeServersEdge('', candidateTitles, epNum, explicitSeason),
          ]);
          const extraSh = shRes.status === 'fulfilled' ? shRes.value.map(toEpisodeServer) : [];
          const extraMs = msRes.status === 'fulfilled' ? msRes.value.map(toEpisodeServer) : [];
          directSourceServers = [...directSourceServers, ...extraSh, ...extraMs];
        }
      } else if (rawInput.startsWith('shahiid_ep__') || rawInput.includes('shahiid-anime.')) {
        directSourceServers = (await extractShahiidAnimeEpisodeServersEdge(rawInput, candidateTitles, epNum, explicitSeason).catch(() => [])).map(toEpisodeServer);
        if (isBackupMode && candidateTitles.length > 0) {
          const [a4uRes, msRes] = await Promise.allSettled([
            extractAnime4upEpisodeServersEdge('', candidateTitles, epNum, explicitSeason),
            extractMySeedEpisodeServersEdge('', candidateTitles, epNum, explicitSeason),
          ]);
          const extraA4u = a4uRes.status === 'fulfilled' ? a4uRes.value.map(toEpisodeServer) : [];
          const extraMs = msRes.status === 'fulfilled' ? msRes.value.map(toEpisodeServer) : [];
          directSourceServers = [...directSourceServers, ...extraA4u, ...extraMs];
        }
      } else if (rawInput.startsWith('nest_ep__') || rawInput.includes('animenest.')) {
        directSourceServers = (await extractAnimeNestEpisodeServersEdge(rawInput, candidateTitles, epNum, explicitSeason).catch(() => [])).map(toEpisodeServer);
      } else if (rawInput.startsWith('rst_ep__') || rawInput.includes('ristoanime.')) {
        directSourceServers = (await extractRistoAnimeEpisodeServersEdge(rawInput, candidateTitles, epNum, explicitSeason).catch(() => [])).map(toEpisodeServer);
      } else if (rawInput.startsWith('myseed_ep__') || rawInput.includes('myseed.')) {
        directSourceServers = (await extractMySeedEpisodeServersEdge(rawInput, candidateTitles, epNum, explicitSeason).catch(() => [])).map(toEpisodeServer);
      }

      if (directSourceServers && directSourceServers.length > 0) {
        const directCov = assessServerCoverage(directSourceServers);
        // If direct source already has both watch AND download servers, return immediately.
        // Otherwise seed watchServers/downloadServers and let parallel coordination fill the missing half.
        if (!directCov.needsWatch && !directCov.needsDownload) {
          const normalizedDirect = normalizeArabicServerList(directSourceServers) as EpisodeServer[];
          await this.setCache(cacheKey, normalizedDirect, 10 * 60 * 1000);
          return normalizedDirect;
        }
      }

      let resolvedPrimarySlug = '';
      if (okanimeSlug && !/^\d+$/.test(String(okanimeSlug)) && !String(okanimeSlug).startsWith('search-')) {
        resolvedPrimarySlug = String(okanimeSlug).trim();
      } else if (rawInput.includes('__ep__')) {
        resolvedPrimarySlug = rawInput.split('__ep__')[0];
      } else if (rawInput.startsWith('http') || rawInput.includes('/episode/')) {
        resolvedPrimarySlug = this.extractAnimeSlugFromUrl(rawInput);
      } else if (animeId && !/^\d+$/.test(String(animeId)) && !String(animeId).startsWith('search-')) {
        resolvedPrimarySlug = String(animeId);
      } else if (mappedAnime?.slugs?.okanime) {
        resolvedPrimarySlug = mappedAnime.slugs.okanime;
      }

      if (
        resolvedPrimarySlug &&
        !resolvedPrimarySlug.startsWith('spf__') &&
        !resolvedPrimarySlug.startsWith('egy__') &&
        !resolvedPrimarySlug.startsWith('mp__') &&
        !resolvedPrimarySlug.startsWith('sd__')
      ) {
        pushCandidateTitle(resolvedPrimarySlug.replace(/-/g, ' '));
      }

      const watchServers: EpisodeServer[] = [];
      const downloadServers: EpisodeServer[] = [];
      const triedOkanimeSlugs = new Set<string>();

      if (directSourceServers && directSourceServers.length > 0) {
        for (const ds of directSourceServers) {
          if (ds.category === 'watch' && !watchServers.some((s) => s.url === ds.url)) {
            watchServers.push(ds);
          } else if (ds.category === 'download' && !downloadServers.some((d) => d.url === ds.url)) {
            downloadServers.push(ds);
          }
        }
      }

      const mergeEdgeServers = (list: any[]) => {
        for (const srv of list || []) {
          const mapped: EpisodeServer = {
            serverName: srv.serverName,
            url: srv.url,
            type: srv.type === 'hls' ? 'direct' : srv.type,
            quality: srv.quality,
            category: srv.category,
          };
          if (mapped.category === 'watch' && !watchServers.some(s => s.url === mapped.url)) {
            watchServers.push(mapped);
          } else if (mapped.category === 'download' && !downloadServers.some(d => d.url === mapped.url)) {
            downloadServers.push(mapped);
          }
        }
      };

      // وضع الاحتياطي المعزز: يجمع anime4up + animenest + ristoanime + egydead + shahiid بالتوازي
      if (isBackupMode) {
        if (candidateTitles.length === 0 && (jikanId || animeTitle || englishTitle)) {
          try {
            const { anilistService } = await import('./anilistService');
            const quickTitles = await Promise.race([
              jikanId && /^\d+$/.test(jikanId)
                ? anilistService.getAnimeTitlesQuick(jikanId).catch(() => null)
                : Promise.resolve(null),
              new Promise<null>((resolve) => setTimeout(() => resolve(null), 2000))
            ]);
            const enTitle = quickTitles?.english || animeTitle || '';
            const aniRomaji = quickTitles?.romaji || '';
            const syns: string[] = Array.isArray(quickTitles?.synonyms) ? quickTitles.synonyms : [];
            for (const t of [aniRomaji, enTitle, animeTitle || '', ...syns.slice(0, 3)]) {
              pushCandidateTitle(t);
            }
          } catch {}
        }
        const backupSettled = candidateTitles.length > 0
          ? await Promise.race([
              Promise.allSettled([
                isSourceEnabled('anime4up') && !isSourceCircuitOpen('anime4up')
                  ? extractAnime4upEpisodeServersEdge('', candidateTitles, epNum, explicitSeason)
                  : Promise.resolve([]),
                isSourceEnabled('animenest') && !isSourceCircuitOpen('animenest')
                  ? extractAnimeNestEpisodeServersEdge('', candidateTitles, epNum, explicitSeason)
                  : Promise.resolve([]),
                isSourceEnabled('ristoanime') && !isSourceCircuitOpen('ristoanime')
                  ? extractRistoAnimeEpisodeServersEdge('', candidateTitles, epNum, explicitSeason)
                  : Promise.resolve([]),
                isSourceEnabled('egydead') && !isSourceCircuitOpen('egydead')
                  ? extractEgyDeadSubbedEpisodeServersEdge(candidateTitles, epNum, explicitSeason)
                  : Promise.resolve([]),
                isSourceEnabled('shahiid') && !isSourceCircuitOpen('shahiid')
                  ? extractShahiidAnimeEpisodeServersEdge('', candidateTitles, epNum, explicitSeason)
                  : Promise.resolve([]),
                extractGlobalAnimeEpisodeServers(candidateTitles, epNum, explicitSeason, undefined, {
                  includeApkPreferred: false,
                  timeoutMs: 3800,
                }),
              ]),
              new Promise<PromiseSettledResult<any[]>[]>((resolve) =>
                setTimeout(
                  () =>
                    resolve([
                      { status: 'fulfilled', value: [] },
                      { status: 'fulfilled', value: [] },
                      { status: 'fulfilled', value: [] },
                      { status: 'fulfilled', value: [] },
                      { status: 'fulfilled', value: [] },
                      { status: 'fulfilled', value: [] },
                    ]),
                  7800,
                ),
              ),
            ])
          : [];
        for (const r of backupSettled) {
          if (r.status === 'fulfilled' && Array.isArray(r.value)) {
            mergeEdgeServers(r.value);
          }
        }
      // الوضع التلقائي: سباق فوري متوازٍ يدمج كافة المصادر العربية الموثوقة (مهلة قصوى 7.8 ث)
      } else {
        let globalAltEpTargets: string[] = [];
        const runAutoScrape = async () => {
          const okanimePromise = (isSourceEnabled('okanime') && !isSourceCircuitOpen('okanime') && (resolvedPrimarySlug || directEpPath || candidateTitles.length > 0))
            ? this.extractOkanimeEpisodeServers(
                resolvedPrimarySlug,
                epNum,
                candidateTitles,
                directEpPath,
                triedOkanimeSlugs
              ).catch(() => ({ watch: [] as EpisodeServer[], download: [] as EpisodeServer[], seriesExistsMissingEp: false }))
            : Promise.resolve({ watch: [] as EpisodeServer[], download: [] as EpisodeServer[], seriesExistsMissingEp: false });

          const anime4upPromise =
            isSourceEnabled('anime4up') && !isSourceCircuitOpen('anime4up') && candidateTitles.length > 0
              ? extractAnime4upEpisodeServersEdge('', candidateTitles, epNum, explicitSeason).catch(() => [])
              : Promise.resolve([]);

          const animenestPromise =
            isSourceEnabled('animenest') && !isSourceCircuitOpen('animenest') && candidateTitles.length > 0
              ? extractAnimeNestEpisodeServersEdge('', candidateTitles, epNum, explicitSeason).catch(() => [])
              : Promise.resolve([]);

          const ristoanimePromise =
            isSourceEnabled('ristoanime') && !isSourceCircuitOpen('ristoanime') && candidateTitles.length > 0
              ? extractRistoAnimeEpisodeServersEdge('', candidateTitles, epNum, explicitSeason).catch(() => [])
              : Promise.resolve([]);

          const egydeadPromise =
            isSourceEnabled('egydead') && !isSourceCircuitOpen('egydead') && candidateTitles.length > 0
              ? extractEgyDeadSubbedEpisodeServersEdge(candidateTitles, epNum, explicitSeason).catch(() => [])
              : Promise.resolve([]);

          const shahiidPromise =
            isSourceEnabled('shahiid') && !isSourceCircuitOpen('shahiid') && candidateTitles.length > 0
              ? extractShahiidAnimeEpisodeServersEdge('', candidateTitles, epNum, explicitSeason).catch(() => [])
              : Promise.resolve([]);

          let okanimeMissingEpFlag = false;
          let a4uCount = 0;
          let a4uSettled = !(isSourceEnabled('anime4up') && !isSourceCircuitOpen('anime4up') && candidateTitles.length > 0);
          let nestSettled = !(isSourceEnabled('animenest') && !isSourceCircuitOpen('animenest') && candidateTitles.length > 0);
          let ristoSettled = !(isSourceEnabled('ristoanime') && !isSourceCircuitOpen('ristoanime') && candidateTitles.length > 0);

          // Race all active Arabic sources concurrently; wait for Anime4Up + AnimeNest + RistoAnime before early exit
          await new Promise<void>((resolve) => {
            let settled = 0;
            let done = false;
            let graceTimer: ReturnType<typeof setTimeout> | null = null;
            const finish = () => {
              if (done) return;
              done = true;
              if (graceTimer) clearTimeout(graceTimer);
              clearTimeout(hardTimer);
              resolve();
            };
            const hardTimer = setTimeout(finish, 7200);

            const checkEarlyReady = () => {
              settled += 1;
              if (settled >= 6) {
                finish();
                return;
              }
              const modernCount = watchServers.filter((s) =>
                isReliableModernWatchHost(s.serverName || '', s.url || ''),
              ).length;
              if (!graceTimer && a4uSettled && nestSettled && ristoSettled && modernCount >= 4 && downloadServers.length > 0) {
                graceTimer = setTimeout(finish, 1200);
              }
            };

            void okanimePromise.then((res) => {
              okanimeMissingEpFlag = Boolean(res.seriesExistsMissingEp);
              for (const w of res.watch) {
                if (!watchServers.some((s) => s.url === w.url)) watchServers.push(w);
              }
              for (const d of res.download) {
                if (!downloadServers.some((s) => s.url === d.url && s.quality === d.quality)) downloadServers.push(d);
              }
              checkEarlyReady();
            });

            void anime4upPromise.then((res) => {
              a4uSettled = true;
              a4uCount = Array.isArray(res) ? res.length : 0;
              mergeEdgeServers(res);
              checkEarlyReady();
            });

            void animenestPromise.then((res) => {
              nestSettled = true;
              mergeEdgeServers(res);
              checkEarlyReady();
            });

            void ristoanimePromise.then((res) => {
              ristoSettled = true;
              mergeEdgeServers(res);
              checkEarlyReady();
            });

            void egydeadPromise.then((res) => {
              mergeEdgeServers(res);
              checkEarlyReady();
            });

            void shahiidPromise.then((res) => {
              mergeEdgeServers(res);
              checkEarlyReady();
            });
          });

          // 2. إن لم نعثر على سيرفرات حديثة بعد، نحسم Romaji / Synonyms بسرعة عبر AniList ثم نبحث بالتوازي
          const hasReliableAfterParallel = watchServers.some((s) =>
            isReliableModernWatchHost(s.serverName || '', s.url || '')
          );
          if ((watchServers.length === 0 || downloadServers.length === 0 || !hasReliableAfterParallel) && (jikanId || animeTitle || englishTitle)) {
            try {
              const prevCount = candidateTitles.length;
              const { anilistService } = await import('./anilistService');
              const quickTitles = await Promise.race([
                jikanId && /^\d+$/.test(jikanId)
                  ? anilistService.getAnimeTitlesQuick(jikanId).catch(() => null)
                  : (englishTitle || animeTitle)
                  ? anilistService.getAnimeTitlesQuick(String(englishTitle || animeTitle)).catch(() => null)
                  : Promise.resolve(null),
                new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500))
              ]);

              if (quickTitles?.malId && (!jikanId || !/^\d+$/.test(jikanId))) {
                jikanId = String(quickTitles.malId);
              }

              const enTitle = quickTitles?.english || animeTitle || '';
              const aniRomaji = quickTitles?.romaji || '';
              const syns: string[] = Array.isArray(quickTitles?.synonyms) ? quickTitles.synonyms : [];
              for (const t of [aniRomaji, enTitle, animeTitle || '', ...syns.slice(0, 3)]) {
                pushCandidateTitle(t);
              }

              const gotNewTitles = candidateTitles.length > prevCount;
              const retryOkPromise =
                isSourceEnabled('okanime') && !isSourceCircuitOpen('okanime') && watchServers.length === 0 && !okanimeMissingEpFlag
                  ? (async () => {
                      if (!resolvedPrimarySlug && candidateTitles.length > 0) {
                        const slugMatches = await Promise.all(
                          candidateTitles.slice(0, 2).map((cand) => this.searchOkanimeSlug(cand).catch(() => null)),
                        );
                        resolvedPrimarySlug = slugMatches.find(Boolean) || '';
                      }
                      return this.extractOkanimeEpisodeServers(
                        resolvedPrimarySlug,
                        epNum,
                        candidateTitles,
                        directEpPath,
                        triedOkanimeSlugs
                      ).catch(() => ({ watch: [], download: [], seriesExistsMissingEp: false }));
                    })()
                  : Promise.resolve({ watch: [], download: [], seriesExistsMissingEp: false });

              const altEpTargets = quickTitles?.precedingEpisodes
                ? buildEpisodeLookupCandidates(epNum, { precedingEpisodes: quickTitles.precedingEpisodes }).slice(1)
                : [];
              globalAltEpTargets = altEpTargets;
              const retryA4uPromise =
                isSourceEnabled('anime4up') && !isSourceCircuitOpen('anime4up') && (gotNewTitles || a4uCount === 0 || altEpTargets.length > 0)
                  ? extractAnime4upEpisodeServersEdge('', candidateTitles, epNum, explicitSeason, undefined, altEpTargets).catch(() => [])
                  : Promise.resolve([]);

              const retryEgyDeadPromise =
                isSourceEnabled('egydead') && !isSourceCircuitOpen('egydead') && (gotNewTitles || altEpTargets.length > 0)
                  ? extractEgyDeadSubbedEpisodeServersEdge(candidateTitles, epNum, explicitSeason, undefined, altEpTargets).catch(() => [])
                  : Promise.resolve([]);

              const retryShahiidPromise =
                isSourceEnabled('shahiid') && !isSourceCircuitOpen('shahiid') && (gotNewTitles || altEpTargets.length > 0)
                  ? extractShahiidAnimeEpisodeServersEdge('', candidateTitles, epNum, explicitSeason, undefined, altEpTargets).catch(() => [])
                  : Promise.resolve([]);

              const [secondOk, secondA4u, secondEgyDead, secondShahiid] = await Promise.race([
                Promise.all([retryOkPromise, retryA4uPromise, retryEgyDeadPromise, retryShahiidPromise]),
                new Promise<[{ watch: any[]; download: any[]; seriesExistsMissingEp: boolean }, any[], any[], any[]]>((resolve) =>
                  setTimeout(() => resolve([{ watch: [], download: [], seriesExistsMissingEp: false }, [], [], []]), 2600)
                ),
              ]);

              for (const w of secondOk.watch) {
                if (!watchServers.some(s => s.url === w.url)) watchServers.push(w);
              }
              for (const d of secondOk.download) {
                if (!downloadServers.some(s => s.url === d.url && s.quality === d.quality)) downloadServers.push(d);
              }
              mergeEdgeServers(secondA4u);
              mergeEdgeServers(secondEgyDead);
              mergeEdgeServers(secondShahiid);
            } catch {}
          }
        };

        await Promise.race([
          runAutoScrape(),
          new Promise<void>((resolve) => setTimeout(resolve, 9200)),
        ]);

        if (watchServers.filter((w) => !isDeadLegacyHostUrl(w.url)).length === 0 && candidateTitles.length > 0) {
          const globalFallback = await extractGlobalAnimeEpisodeServers(
            candidateTitles,
            epNum,
            explicitSeason,
            undefined,
            {
              includeApkPreferred: false,
              alternateEpNums: globalAltEpTargets,
              timeoutMs: 3800,
            },
          ).catch(() => []);
          mergeEdgeServers(globalFallback);
        }
      }

      const activeWatchServers = watchServers.filter(w => !isDeadLegacyHostUrl(w.url));

      for (const w of activeWatchServers) {
        w.serverName = normalizeArabicHostName(w.serverName, w.url);
        if (isEdgeMultiQualityHost(w.serverName, w.url)) {
          w.quality = 'multi';
        }
      }

      activeWatchServers.sort(
        (a, b) =>
          getArabicServerReliabilityScore(b.serverName, b.url) -
          getArabicServerReliabilityScore(a.serverName, a.url)
      );

      const { derived: derivedDownloads, proxyDownload } = deriveDownloadServersFromWatch(
        activeWatchServers,
        downloadServers,
        epNum,
        animeTitle || candidateTitles[0] || 'Anime',
      );
      for (const d of derivedDownloads) {
        downloadServers.push({
          serverName: d.serverName,
          url: d.url,
          type: 'direct',
          quality: (d.quality || '720p') as EpisodeServer['quality'],
          category: 'download',
        });
      }

      const cleanDownloadServers = downloadServers
        .filter(d => !isEdgeAdShortenerUrl(d.url) && !isDeadLegacyHostUrl(d.url))
        .sort(
          (a, b) =>
            getArabicServerReliabilityScore(b.serverName, b.url) -
            getArabicServerReliabilityScore(a.serverName, a.url)
        );

      const extraDownloads: EpisodeServer[] = proxyDownload
        ? [
            {
              serverName: proxyDownload.serverName,
              url: proxyDownload.url,
              type: 'direct',
              quality: '1080p',
              category: 'download',
            },
          ]
        : [];

      const finalServers = normalizeArabicServerList([
        ...activeWatchServers.map(w => ({ ...w, quality: w.quality || '720p', category: 'watch' as const })),
        ...extraDownloads.map(d => ({ ...d, quality: d.quality || '1080p', category: 'download' as const })),
        ...cleanDownloadServers.map(d => ({ ...d, quality: d.quality || '720p', category: 'download' as const })),
      ]) as EpisodeServer[];

      if (finalServers.length > 0) {
        await this.setCache(cacheKey, finalServers, 10 * 60 * 1000);
        upsertIdMapping({
          id: animeId || jikanId || resolvedPrimarySlug || undefined,
          mediaType: 'anime',
          malId: /^\d+$/.test(jikanId) ? Number(jikanId) : undefined,
          title: animeTitle || candidateTitles[0],
          englishTitle: englishTitle || undefined,
          romajiTitle: romajiTitle || undefined,
          slugs: resolvedPrimarySlug ? { okanime: resolvedPrimarySlug } : undefined,
        });
      }
      return finalServers;
    } catch {
      return [];
    }
    });
  }
}
