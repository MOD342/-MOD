// Pure-JS Global Subtitled Anime Multi-Source Fallback (AllAnime GraphQL + HiAnime HTML/AJAX)
// Strictly subordinate to Arabic sources: only invoked when Arabic servers fail or in explicit backup mode.
// Compatible with Node.js Express, Cloudflare Workers (--platform=neutral), Browser Vite, and Capacitor APK.

import {
  getSourceOrigins,
  isOriginCircuitOpen,
  isSourceCircuitOpen,
  isSourceEnabled,
  recordSourceFailure,
  recordSourceSuccess,
} from './registry';
import {
  cleanSearchQueryUnified,
  decodeHtmlEntitiesPure,
  scoreTitleCandidateUnified,
} from './titleMatcher';
import {
  isDeadLegacyHostUrl,
  parseSafeEdgePublicUrl,
  type EdgeSourceFetchInit,
  type EdgeSourceFetchResponse,
  type EdgeSourceFetcher,
  type EdgeSourceServer,
} from '../utils/arabicSourcesEdge';

export interface GlobalAnimeFallbackOptions {
  includeApkPreferred?: boolean;
  alternateEpNums?: string[];
  timeoutMs?: number;
}

const GLOBAL_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

async function defaultGlobalFetcher(
  url: string,
  init: EdgeSourceFetchInit = {},
): Promise<EdgeSourceFetchResponse> {
  const safe = parseSafeEdgePublicUrl(url);
  if (!safe) {
    return { ok: false, status: 400, url, headers: {}, text: '' };
  }
  const timeoutMs = Math.max(1200, Math.min(12000, init.timeoutMs || 4500));
  try {
    const resp = await fetch(safe.toString(), {
      method: init.method || 'GET',
      headers: {
        'User-Agent': GLOBAL_UA,
        Accept: 'application/json,text/html,application/xhtml+xml,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        ...(init.headers || {}),
      },
      body: init.body,
      signal: AbortSignal.timeout(timeoutMs),
    });
    const hdrs: Record<string, string> = {};
    try {
      resp.headers.forEach((v, k) => {
        hdrs[k.toLowerCase()] = v;
      });
    } catch {}
    const text = init.method === 'HEAD' ? '' : await resp.text();
    return {
      ok: resp.ok,
      status: resp.status,
      url: resp.url || safe.toString(),
      headers: hdrs,
      text,
    };
  } catch {
    return { ok: false, status: 502, url: safe.toString(), headers: {}, text: '' };
  }
}

function decodeAllAnimeXor56(raw: string): string {
  const s = String(raw || '').trim();
  if (!s.startsWith('--')) return s;
  const hex = s.slice(2);
  let out = '';
  for (let i = 0; i + 1 < hex.length; i += 2) {
    const byte = parseInt(hex.slice(i, i + 2), 16);
    if (!Number.isFinite(byte)) continue;
    out += String.fromCharCode(byte ^ 56);
  }
  return out;
}

const ALLANIME_SEARCH_GQL =
  'query($search:SearchInput,$limit:Int,$page:Int,$translationType:VaildTranslationTypeEnumType,$countryOrigin:VaildCountryOriginEnumType){shows(search:$search,limit:$limit,page:$page,translationType:$translationType,countryOrigin:$countryOrigin){edges{_id name englishName nativeName availableEpisodes}}}';

const ALLANIME_EPISODE_GQL =
  'query($showId:String!,$translationType:VaildTranslationTypeEnumType!,$episodeString:String!){episode(showId:$showId,translationType:$translationType,episodeString:$episodeString){episodeString sourceUrls}}';

async function extractAllAnimeEpisodeServers(
  candidateTitles: string[],
  epTargets: string[],
  seasonNumber: number,
  fetcher: EdgeSourceFetcher,
): Promise<EdgeSourceServer[]> {
  if (!isSourceEnabled('allanime') || isSourceCircuitOpen('allanime')) return [];
  const origins = getSourceOrigins('allanime', {
    fallbackOrigins: ['https://api.allanime.day', 'https://allanime.day'],
  });
  const apiOrigin =
    origins.find((o) => o.includes('api.') && !isOriginCircuitOpen(o)) ||
    origins.find((o) => !isOriginCircuitOpen(o)) ||
    'https://api.allanime.day';
  const webOrigin = origins.find((o) => !o.includes('api.')) || 'https://allanime.day';
  if (isOriginCircuitOpen(apiOrigin)) return [];

  const cleanQueries = Array.from(
    new Set(
      candidateTitles
        .map((t) => cleanSearchQueryUnified(t))
        .filter((q) => q.length >= 2 && /[a-z0-9]/i.test(q)),
    ),
  ).slice(0, 3);
  if (cleanQueries.length === 0) return [];

  const startedAt = Date.now();
  try {
    let bestShow: { id: string; score: number } | null = null;
    for (const q of cleanQueries) {
      const vars = JSON.stringify({
        search: { allowAdult: false, allowUnknown: false, query: q },
        limit: 12,
        page: 1,
        translationType: 'sub',
        countryOrigin: 'ALL',
      });
      const url = `${apiOrigin}/api?variables=${encodeURIComponent(vars)}&query=${encodeURIComponent(ALLANIME_SEARCH_GQL)}`;
      const res = await fetcher(url, {
        headers: { Referer: 'https://allanime.to/', Accept: 'application/json' },
        timeoutMs: 3200,
      });
      if (!res.ok || !res.text) {
        if (res.status >= 500 || res.status === 403 || res.status === 429) {
          recordSourceFailure('allanime', apiOrigin, res.status);
        }
        continue;
      }
      recordSourceSuccess('allanime', apiOrigin, Date.now() - startedAt);
      const parsed: any = JSON.parse(res.text);
      const edges: any[] = Array.isArray(parsed?.data?.shows?.edges) ? parsed.data.shows.edges : [];
      for (const item of edges) {
        const id = String(item?._id || '').trim();
        if (!id) continue;
        const titlesToCheck = [item?.englishName, item?.name].filter(
          (v): v is string => typeof v === 'string' && v.trim().length > 0,
        );
        for (const ct of titlesToCheck) {
          const sc = scoreTitleCandidateUnified(candidateTitles, ct, {
            preferredSeasonNum: seasonNumber,
          });
          if (sc >= 42 && (!bestShow || sc > bestShow.score)) {
            bestShow = { id, score: sc };
          }
        }
      }
      if (bestShow && bestShow.score >= 100) break;
    }

    if (!bestShow) return [];

    let sourceEntries: any[] = [];
    for (const epStr of epTargets.slice(0, 2)) {
      const epVars = JSON.stringify({
        showId: bestShow.id,
        translationType: 'sub',
        episodeString: String(epStr),
      });
      const epUrl = `${apiOrigin}/api?variables=${encodeURIComponent(epVars)}&query=${encodeURIComponent(ALLANIME_EPISODE_GQL)}`;
      const epRes = await fetcher(epUrl, {
        headers: { Referer: 'https://allanime.to/', Accept: 'application/json' },
        timeoutMs: 3000,
      });
      if (!epRes.ok || !epRes.text) continue;
      const epJson: any = JSON.parse(epRes.text);
      const list = epJson?.data?.episode?.sourceUrls;
      if (Array.isArray(list) && list.length > 0) {
        sourceEntries = list;
        break;
      }
    }

    if (sourceEntries.length === 0) return [];

    const outServers: EdgeSourceServer[] = [];
    const seenUrls = new Set<string>();
    const clockTargets: { clockUrl: string; label: string }[] = [];

    for (const entry of sourceEntries) {
      const rawUrl = String(entry?.sourceUrl || '').trim();
      const sName = String(entry?.sourceName || 'AllAnime').trim();
      if (!rawUrl) continue;
      let decoded = decodeAllAnimeXor56(rawUrl).trim();
      if (!decoded) continue;

      if (decoded.startsWith('/apivtwo/')) {
        const fixedPath = decoded.replace('/clock?', '/clock.json?');
        clockTargets.push({ clockUrl: `${webOrigin}${fixedPath}`, label: sName });
        continue;
      }

      if (decoded.startsWith('//')) decoded = `https:${decoded}`;
      if (!parseSafeEdgePublicUrl(decoded) || isDeadLegacyHostUrl(decoded)) continue;
      if (seenUrls.has(decoded)) continue;
      seenUrls.add(decoded);

      const lower = decoded.toLowerCase();
      const isHls = lower.includes('.m3u8');
      const isMp4 = /\.(?:mp4|webm)(?:$|[?#])/i.test(lower);
      outServers.push({
        serverName: `${sName || 'AllAnime'} (EN Sub)`,
        url: decoded,
        type: isHls ? 'hls' : isMp4 ? 'direct' : 'iframe',
        quality: isHls ? '1080p' : '720p',
        category: 'watch',
        source: 'allanime',
      });
    }

    if (clockTargets.length > 0) {
      await Promise.allSettled(
        clockTargets.slice(0, 4).map(async (ct) => {
          const cr = await fetcher(ct.clockUrl, {
            headers: { Referer: 'https://allanime.to/', Accept: 'application/json' },
            timeoutMs: 2600,
          });
          if (!cr.ok || !cr.text) return;
          const cJson: any = JSON.parse(cr.text);
          const links: any[] = Array.isArray(cJson?.links) ? cJson.links : [];
          for (const lk of links.slice(0, 3)) {
            let linkUrl = String(lk?.link || '').trim();
            if (!linkUrl) continue;
            if (linkUrl.startsWith('//')) linkUrl = `https:${linkUrl}`;
            if (!parseSafeEdgePublicUrl(linkUrl) || isDeadLegacyHostUrl(linkUrl)) continue;
            if (seenUrls.has(linkUrl)) continue;
            // Skip signed links that strictly fail browser playback due to custom non-referer headers
            if (lk?.headers && (lk.headers.Origin || lk.headers.Authorization)) continue;
            seenUrls.add(linkUrl);

            const isHls = Boolean(lk?.hls) || /\.m3u8(?:$|[?#])/i.test(linkUrl);
            const isMp4 = Boolean(lk?.mp4) || /\.mp4(?:$|[?#])/i.test(linkUrl);
            const resStr = String(lk?.resolutionStr || '').trim();
            const q = /1080/i.test(resStr)
              ? '1080p'
              : /480|360/i.test(resStr)
              ? '480p'
              : '720p';
            outServers.push({
              serverName: `AllAnime ${resStr || ct.label} (EN Sub)`.replace(/\s+/g, ' ').trim(),
              url: linkUrl,
              type: isHls ? 'hls' : isMp4 ? 'direct' : 'iframe',
              quality: q,
              category: 'watch',
              source: 'allanime',
            });
          }
        }),
      );
    }

    return outServers;
  } catch (err) {
    recordSourceFailure('allanime', apiOrigin, err);
    return [];
  }
}

async function extractHiAnimeEpisodeServers(
  candidateTitles: string[],
  epTargets: string[],
  seasonNumber: number,
  fetcher: EdgeSourceFetcher,
): Promise<EdgeSourceServer[]> {
  if (!isSourceEnabled('hianime') || isSourceCircuitOpen('hianime')) return [];
  const origins = getSourceOrigins('hianime', {
    fallbackOrigins: ['https://hianime.to', 'https://hianime.nz'],
  }).filter((o) => !isOriginCircuitOpen(o));
  if (origins.length === 0) return [];

  const cleanQueries = Array.from(
    new Set(
      candidateTitles
        .map((t) => cleanSearchQueryUnified(t))
        .filter((q) => q.length >= 2 && /[a-z0-9]/i.test(q)),
    ),
  ).slice(0, 2);
  if (cleanQueries.length === 0) return [];

  const startedAt = Date.now();
  for (const origin of origins.slice(0, 2)) {
    try {
      let bestMatch: { id: string; slugPath: string; score: number } | null = null;
      for (const q of cleanQueries) {
        const searchRes = await fetcher(`${origin}/search?keyword=${encodeURIComponent(q)}`, {
          headers: { Referer: `${origin}/` },
          timeoutMs: 3200,
        });
        if (!searchRes.ok || !searchRes.text) {
          if (searchRes.status === 403 || searchRes.status === 429 || searchRes.status >= 500) {
            recordSourceFailure('hianime', origin, searchRes.status);
            break;
          }
          continue;
        }
        recordSourceSuccess('hianime', origin, Date.now() - startedAt);
        const cardRe =
          /<a[^>]+href=["'](\/[^"'?#]+-(\d+)(?:\?[^"']*)?)["'][^>]*title=["']([^"']+)["'][^>]*class=["'][^"']*film-name[^"']*["']|<a[^>]+class=["'][^"']*film-name[^"']*["'][^>]+href=["'](\/[^"'?#]+-(\d+)(?:\?[^"']*)?)["'][^>]*title=["']([^"']+)["']/gi;
        let m: RegExpExecArray | null;
        while ((m = cardRe.exec(searchRes.text)) !== null) {
          const slugPath = m[1] || m[4] || '';
          const numericId = m[2] || m[5] || '';
          const rawTitle = decodeHtmlEntitiesPure(m[3] || m[6] || '');
          if (!numericId || !rawTitle) continue;
          const sc = scoreTitleCandidateUnified(candidateTitles, rawTitle, {
            candidateSlug: slugPath,
            preferredSeasonNum: seasonNumber,
          });
          if (sc >= 45 && (!bestMatch || sc > bestMatch.score)) {
            bestMatch = { id: numericId, slugPath, score: sc };
          }
        }
        if (bestMatch && bestMatch.score >= 100) break;
      }

      if (!bestMatch) continue;

      const ajaxHeaders = {
        Referer: `${origin}/watch${bestMatch.slugPath}`,
        'X-Requested-With': 'XMLHttpRequest',
        Accept: 'application/json, text/javascript, */*; q=0.01',
      };
      const epListRes = await fetcher(`${origin}/ajax/v2/episode/list/${bestMatch.id}`, {
        headers: ajaxHeaders,
        timeoutMs: 3000,
      });
      if (!epListRes.ok || !epListRes.text) continue;
      const epListJson: any = JSON.parse(epListRes.text);
      const epListHtml = String(epListJson?.html || '');
      if (!epListHtml) continue;

      let matchedEpId = '';
      for (const epNumTarget of epTargets.slice(0, 2)) {
        const cleanEp = String(epNumTarget).trim();
        const epMatch = epListHtml.match(
          new RegExp(
            `data-number=["']0*${cleanEp.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["'][^>]*data-id=["'](\\d+)["']|data-id=["'](\\d+)["'][^>]*data-number=["']0*${cleanEp.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["']`,
            'i',
          ),
        );
        matchedEpId = epMatch?.[1] || epMatch?.[2] || '';
        if (matchedEpId) break;
      }
      if (!matchedEpId) continue;

      const srvRes = await fetcher(`${origin}/ajax/v2/episode/servers?episodeId=${matchedEpId}`, {
        headers: ajaxHeaders,
        timeoutMs: 2800,
      });
      if (!srvRes.ok || !srvRes.text) continue;
      const srvJson: any = JSON.parse(srvRes.text);
      const srvHtml = String(srvJson?.html || '');
      if (!srvHtml) continue;

      const subServerIds: { id: string; label: string }[] = [];
      const srvBlockRe =
        /<div[^>]+class=["'][^"']*server-item[^"']*["'][^>]*data-type=["']sub["'][^>]*data-id=["'](\d+)["'][^>]*>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/gi;
      let sm: RegExpExecArray | null;
      while ((sm = srvBlockRe.exec(srvHtml)) !== null) {
        const sid = sm[1];
        const label = decodeHtmlEntitiesPure(sm[2].replace(/<[^>]+>/g, ' ')).trim() || 'HiAnime';
        if (sid) subServerIds.push({ id: sid, label });
      }
      if (subServerIds.length === 0) continue;

      const resolved: EdgeSourceServer[] = [];
      await Promise.allSettled(
        subServerIds.slice(0, 3).map(async (item) => {
          const srcRes = await fetcher(`${origin}/ajax/v2/episode/sources?id=${item.id}`, {
            headers: ajaxHeaders,
            timeoutMs: 2600,
          });
          if (!srcRes.ok || !srcRes.text) return;
          const srcJson: any = JSON.parse(srcRes.text);
          const link = String(srcJson?.link || '').trim();
          if (!link || !parseSafeEdgePublicUrl(link) || isDeadLegacyHostUrl(link)) return;
          resolved.push({
            serverName: `HiAnime ${item.label} (EN Sub)`.replace(/\s+/g, ' ').trim(),
            url: link,
            type: /\.m3u8(?:$|[?#])/i.test(link) ? 'hls' : 'iframe',
            quality: '1080p',
            category: 'watch',
            source: 'hianime',
          });
        }),
      );

      if (resolved.length > 0) return resolved;
    } catch (err) {
      recordSourceFailure('hianime', origin, err);
    }
  }

  return [];
}

/**
 * Queries global English-subtitled sources (AllAnime GraphQL + optional HiAnime in APK)
 * STRICTLY as a last-resort fallback when Arabic sources return 0 servers or in backup mode.
 */
export async function extractGlobalAnimeEpisodeServers(
  candidateTitles: string[],
  epNum: string | number,
  seasonNumber = 1,
  fetcher: EdgeSourceFetcher = defaultGlobalFetcher,
  options: GlobalAnimeFallbackOptions = {},
): Promise<EdgeSourceServer[]> {
  if (!Array.isArray(candidateTitles) || candidateTitles.length === 0) return [];
  const epTargets = Array.from(
    new Set(
      [String(epNum || '1').trim(), ...(options.alternateEpNums || [])].filter(Boolean),
    ),
  );
  const timeoutMs = Math.max(1500, Math.min(8000, options.timeoutMs || 3800));

  const tasks: Promise<EdgeSourceServer[]>[] = [
    extractAllAnimeEpisodeServers(candidateTitles, epTargets, seasonNumber, fetcher).catch(() => []),
  ];
  if (options.includeApkPreferred) {
    tasks.push(
      extractHiAnimeEpisodeServers(candidateTitles, epTargets, seasonNumber, fetcher).catch(() => []),
    );
  }

  const settled = await Promise.race([
    Promise.all(tasks),
    new Promise<EdgeSourceServer[][]>((resolve) => setTimeout(() => resolve([]), timeoutMs)),
  ]);

  const combined: EdgeSourceServer[] = [];
  const seen = new Set<string>();
  for (const group of settled) {
    for (const srv of group || []) {
      if (!srv?.url || seen.has(srv.url)) continue;
      seen.add(srv.url);
      combined.push(srv);
    }
  }
  return combined;
}
