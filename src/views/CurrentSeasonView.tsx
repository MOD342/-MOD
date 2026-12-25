import React, { useEffect, useState, useCallback } from 'react';
import { ChevronRight, Star, Tv, Calendar, RefreshCw, AlertCircle, Loader2 } from 'lucide-react';
import { clientCache } from '../utils/clientCache';
import { cloudCatalogService, rememberAnimeSlugHint } from '../services/cloudCatalogService';
import { LongPressCopy } from '../components/LongPressCopy';
import { getCuratedSeasonAnime } from '../data/curatedAnimeDatabase';
import PullToRefresh from '../components/PullToRefresh';
import { FALLBACK_POSTER_DATA_URL } from '../utils/posterFallback';
import CutoutHeaderBar from '../components/CutoutHeaderBar';
import ContainedArtwork from '../components/ContainedArtwork';
import { getUnifiedWorkTitle, isNonAnimeMediaMatch } from '../utils/animeTitleCleaner';

const SEASONS = [
  { value: 'now', label: 'الموسم الحالي' },
  { value: 'upcoming', label: 'المواسم القادمة' },
  { value: 'winter', label: 'شتاء' },
  { value: 'spring', label: 'ربيع' },
  { value: 'summer', label: 'صيف' },
  { value: 'fall', label: 'خريف' }
];

const SEASON_LABELS_AR: Record<string, string> = {
  winter: 'شتاء',
  spring: 'ربيع',
  summer: 'صيف',
  fall: 'خريف',
};

const currentYear = new Date().getFullYear();
const maxFutureYear = currentYear + 20;
const YEARS = Array.from({ length: maxFutureYear - 1980 + 1 }, (_, i) => maxFutureYear - i);
const UPCOMING_YEARS = Array.from({ length: maxFutureYear - currentYear + 1 }, (_, i) => currentYear + i);

const resolveSeasonAnimeId = (anime: any): string =>
  String(anime?._id || anime?.id || anime?.malId || (anime?.anilistId ? `al-${anime.anilistId}` : '') || '').trim();

const sanitizeSeasonList = (list: any[]): any[] => {
  const seen = new Set<string>();
  const out: any[] = [];
  for (const item of Array.isArray(list) ? list : []) {
    if (!item) continue;
    const fmt = String(item.format || item.type || '').toUpperCase();
    if (fmt === 'MUSIC') continue;
    if (
      isNonAnimeMediaMatch({
        countryOfOrigin: item.countryOfOrigin,
        format: item.format || item.type,
        title: item.romajiTitle || item.title || item.englishTitle || '',
        slug: item.slug || item.id || '',
      })
    ) continue;
    const rid = resolveSeasonAnimeId(item);
    if (!rid || seen.has(rid)) continue;
    seen.add(rid);
    out.push({ ...item, _id: rid, id: rid });
  }
  return out;
};

export default function CurrentSeasonView({ onBack, onAnimeClick }: { onBack: () => void, onAnimeClick: (id: string) => void }) {
  const [selectedSeason, setSelectedSeason] = useState('now');
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [animeList, setAnimeList] = useState<any[]>(() => {
    const cached = clientCache.get<any[]>('client_season_v4_now_' + currentYear);
    return (cached && cached.length > 0) ? sanitizeSeasonList(cached) : getCuratedSeasonAnime();
  });
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState(false);

  const buildSeasonUrl = useCallback((season: string, year: number, targetPage: number, forceBypass = false) => {
    const params = new URLSearchParams();
    if (season !== 'now') {
      params.set('season', season);
      if (year > 0) params.set('year', String(year));
    }
    params.set('page', String(targetPage));
    if (forceBypass) params.set('_t', String(Date.now()));
    return `/api/anime/season?${params.toString()}`;
  }, []);

  // Fetch season data via 3-tier Cloud Catalog (Device -> Shared Cloud -> Live)
  const loadSeasonData = useCallback(async (season: string, year: number, forceBypass = false) => {
    const cacheKey = `client_season_v4_${season}_${year}`;
    const cached = !forceBypass ? clientCache.get<any[]>(cacheKey) : null;
    const validCached = cached ? sanitizeSeasonList(cached) : null;
    setFetchError(false);
    setPage(1);

    if (forceBypass) {
      setRefreshing(true);
    } else if (validCached && validCached.length > 0) {
      setAnimeList(validCached);
      setHasNext(validCached.length >= 20);
      setLoading(false);
      setRefreshing(false);
      return;
    } else {
      setLoading(true);
    }

    try {
      const isDynamic = season === 'now' || season === 'upcoming' || year > currentYear;
      let lastHasNext = false;
      let serverConfirmedEmpty = false;
      const data = await cloudCatalogService.getBundleWithCloud<any[]>({
        bundleId: `season_v4_${season}_${year}`,
        kind: 'season',
        freshTtlMs: isDynamic ? 6 * 60 * 60 * 1000 : 30 * 24 * 60 * 60 * 1000,
        staleTtlMs: isDynamic ? 7 * 24 * 60 * 60 * 1000 : 90 * 24 * 60 * 60 * 1000,
        forceRefresh: forceBypass,
        countItems: (arr) => (Array.isArray(arr) ? arr.length : 0),
        fetchLive: async () => {
          const reqUrl = buildSeasonUrl(season, year, 1, forceBypass);
          const cleanReqUrl = buildSeasonUrl(season, year, 1, false);
          let json: any = null;
          try {
            const res = await fetch(reqUrl, { cache: forceBypass ? 'no-store' : 'default' });
            if (res.ok) json = await res.json();
          } catch {}

          const isFallback =
            !json?.success ||
            !Array.isArray(json.data) ||
            json.data.length === 0 ||
            json?.source === 'mal-official' ||
            json?.source === 'kitsu-fallback' ||
            json?.source === 'jikan-fallback';

          if (isFallback) {
            try {
              const { handleFrontendFallback } = await import('../utils/frontendFallback');
              const fbRes = await handleFrontendFallback(cleanReqUrl);
              if (fbRes && fbRes.ok) {
                const fbJson = await fbRes.json().catch(() => null);
                if (fbJson?.success && Array.isArray(fbJson.data) && fbJson.data.length > 0) {
                  json = fbJson;
                }
              }
            } catch {}
          }

          if (!json?.success || !Array.isArray(json.data)) return null;
          const cleaned = sanitizeSeasonList(json.data);
          lastHasNext = typeof json.hasNext === 'boolean' ? json.hasNext : cleaned.length >= 20;
          if (cleaned.length === 0) serverConfirmedEmpty = true;
          return cleaned.length > 0 ? cleaned : null;
        },
        onData: (list) => {
          const cleaned = sanitizeSeasonList(list);
          if (cleaned.length > 0) {
            setAnimeList(cleaned);
            setHasNext(lastHasNext || cleaned.length >= 20);
            setFetchError(false);
            clientCache.set(cacheKey, cleaned, 6 * 60 * 60 * 1000);
          }
          setLoading(false);
          setRefreshing(false);
        },
      });
      if (!data && (!validCached || validCached.length === 0)) {
        if (serverConfirmedEmpty || year > currentYear || season === 'upcoming') {
          setAnimeList([]);
          setHasNext(false);
          setFetchError(false);
        } else {
          setFetchError(true);
        }
      }
    } catch {
      if (!validCached || validCached.length === 0) {
        setFetchError(true);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [buildSeasonUrl]);

  const loadMoreSeason = useCallback(async () => {
    if (loadingMore || !hasNext) return;
    const nextPage = page + 1;
    setLoadingMore(true);
    try {
      const res = await fetch(buildSeasonUrl(selectedSeason, selectedYear, nextPage, false));
      if (!res.ok) {
        setHasNext(false);
        return;
      }
      const json = await res.json();
      const incoming = json?.success && Array.isArray(json.data) ? sanitizeSeasonList(json.data) : [];
      if (incoming.length === 0) {
        setHasNext(false);
        return;
      }
      setAnimeList((prev) => {
        const merged = sanitizeSeasonList([...prev, ...incoming]);
        clientCache.set(`client_season_v4_${selectedSeason}_${selectedYear}`, merged, 6 * 60 * 60 * 1000);
        return merged;
      });
      setPage(nextPage);
      setHasNext(typeof json.hasNext === 'boolean' ? json.hasNext : incoming.length >= 20);
    } catch {
      // keep existing items without wiping
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, hasNext, page, selectedSeason, selectedYear, buildSeasonUrl]);

  useEffect(() => {
    loadSeasonData(selectedSeason, selectedYear, false);
  }, [selectedSeason, selectedYear, loadSeasonData]);

  return (
    <PullToRefresh onRefresh={() => loadSeasonData(selectedSeason, selectedYear, true)}>
      <div className="min-h-screen bg-black text-white pb-24" id="current_season_container">
        {/* Header */}
        <CutoutHeaderBar
          className="sticky top-0 z-50 bg-black/90 backdrop-blur-md border-b border-white/5"
          cutoutOptions={{ minLeftZonePx: 40, minRightZonePx: 120, compactMinLeftPx: 32, compactMinRightPx: 96 }}
          rightContent={
            <div className="flex items-center gap-2.5 min-w-0">
              <button id="season_back_btn" onClick={onBack} className="p-2 bg-neutral-900 rounded-full hover:bg-neutral-800 transition cursor-pointer shrink-0">
                <ChevronRight size={20} />
              </button>
              <h1 className="font-black text-sm sm:text-lg md:text-xl truncate">تصفح المواسم والأرشيف</h1>
            </div>
          }
          belowContent={
            <div className="flex items-center gap-2">
              <div className="relative flex-1 md:flex-initial">
                <select
                  id="season_select_dropdown"
                  value={selectedSeason}
                  onChange={(e) => {
                    const nextSeason = e.target.value;
                    setSelectedSeason(nextSeason);
                    if (nextSeason === 'upcoming') {
                      setSelectedYear(0);
                    } else if (nextSeason !== 'now' && selectedYear === 0) {
                      setSelectedYear(currentYear);
                    }
                  }}
                  className="w-full md:w-44 bg-neutral-900 border border-neutral-800 rounded-xl px-3 py-2 text-xs font-bold text-white focus:outline-none focus:border-purple-500 cursor-pointer appearance-none text-right pr-8"
                  style={{ backgroundImage: `url("data:image/svg+xml;charset=UTF-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='%2394a3b8' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E")`, backgroundRepeat: 'no-repeat', backgroundPosition: 'left 8px center', backgroundSize: '12px' }}
                >
                  {SEASONS.map(s => (
                    <option key={s.value} value={s.value} className="bg-neutral-900 text-white font-bold">{s.label}</option>
                  ))}
                </select>
              </div>

              {selectedSeason !== 'now' && (
                <div className="relative flex-1 md:flex-initial">
                  <select
                    id="year_select_dropdown"
                    value={selectedYear}
                    onChange={(e) => setSelectedYear(Number(e.target.value))}
                    className="w-full md:w-40 bg-neutral-900 border border-neutral-800 rounded-xl px-3 py-2 text-xs font-bold text-white focus:outline-none focus:border-purple-500 cursor-pointer appearance-none text-right pr-8"
                    style={{ backgroundImage: `url("data:image/svg+xml;charset=UTF-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='%2394a3b8' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E")`, backgroundRepeat: 'no-repeat', backgroundPosition: 'left 8px center', backgroundSize: '12px' }}
                  >
                    {selectedSeason === 'upcoming' ? (
                      <>
                        <option value={0} className="bg-neutral-900 text-white font-bold">كل السنوات القادمة</option>
                        {UPCOMING_YEARS.map(y => (
                          <option key={y} value={y} className="bg-neutral-900 text-white font-bold">
                            {y === currentYear ? `${y} (الحالي)` : `${y} (قادم)`}
                          </option>
                        ))}
                      </>
                    ) : (
                      YEARS.map(y => (
                        <option key={y} value={y} className="bg-neutral-900 text-white font-bold">
                          {y === currentYear ? `${y} (الحالي)` : y > currentYear ? `${y} (قادم)` : y}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              )}
            </div>
          }
        />

        {/* Anime Grid */}
        <div className="p-4 max-w-7xl mx-auto space-y-5">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
            {loading ? (
              [...Array(10)].map((_, i) => (
                <div key={i} className="aspect-[3/4] bg-neutral-900/80 rounded-2xl animate-pulse"></div>
              ))
            ) : animeList.length > 0 ? (
              animeList.map((anime: any, idx: number) => {
                const targetId = resolveSeasonAnimeId(anime);
                return (
                  <div
                    key={`seasonal-${targetId || idx}-${idx}`}
                    onClick={() => {
                      if (!targetId) return;
                      rememberAnimeSlugHint(targetId, {
                        title: anime.title,
                        okanimeSlug: anime.okanimeSlug || anime.slug,
                        anilistId: anime.anilistId,
                        posterUrl: anime.posterUrl,
                        rating: anime.rating,
                        type: anime.type,
                        releaseYear: anime.releaseYear || anime.year,
                        status: anime.status,
                      });
                      onAnimeClick(targetId);
                    }}
                    onMouseEnter={() => {
                      if (!targetId) return;
                      rememberAnimeSlugHint(targetId, {
                        title: anime.title,
                        okanimeSlug: anime.okanimeSlug || anime.slug,
                        anilistId: anime.anilistId,
                      });
                      clientCache.prefetchDetails(targetId);
                    }}
                    className="theme-keep-dark cursor-pointer relative rounded-2xl overflow-hidden group transition-all duration-300 aspect-[3/4] bg-neutral-900 shadow-md hover:-translate-y-0.5 hover:shadow-lg hover:shadow-purple-500/15"
                  >
                    <ContainedArtwork
                      src={anime.posterUrl || FALLBACK_POSTER_DATA_URL}
                      alt={getUnifiedWorkTitle(anime, 'Anime')}
                      loading="lazy"
                      className="w-full h-full"
                      imgClassName="group-hover:scale-[1.03] transition-all duration-500"
                    />
                    <span className="absolute top-2 right-2 z-10 bg-black/65 backdrop-blur-md text-white px-2 py-1 rounded text-xs font-bold shadow-lg flex items-center gap-1 pointer-events-none">
                      {anime.rating ? (
                        <><Star size={10} className="text-yellow-400" fill="currentColor" /> {anime.rating}</>
                      ) : (
                        <span className="text-amber-300 text-[10px]">قريباً</span>
                      )}
                    </span>
                    {(() => {
                      const yrNum = Number(anime.releaseYear || anime.year || 0);
                      const isUpcomingCard = selectedSeason === 'upcoming' || anime.status === 'قادم' || yrNum > currentYear;
                      if (isUpcomingCard) {
                        const sKey = String(anime.season || '').toLowerCase();
                        const sLabel = SEASON_LABELS_AR[sKey] || '';
                        const badgeText = sLabel && yrNum > 0 ? `${sLabel} ${yrNum}` : yrNum > 0 ? `قادم ${yrNum}` : 'قادم';
                        return (
                          <span className="absolute top-2 left-2 z-10 bg-amber-500/90 text-black px-2 py-0.5 rounded text-[10px] font-black shadow-lg flex items-center gap-1 pointer-events-none">
                            <Calendar size={10} /> {badgeText}
                          </span>
                        );
                      }
                      if (selectedSeason === 'now') {
                        return (
                          <span className="absolute top-2 left-2 z-10 bg-purple-600 text-white px-2 py-0.5 rounded text-[10px] font-bold shadow-lg flex items-center gap-1 pointer-events-none"><Tv size={10} /> جديد</span>
                        );
                      }
                      return null;
                    })()}
                    <div
                      className="absolute inset-x-0 bottom-0 z-10 pt-5 pb-2.5 px-3 bg-gradient-to-t from-black/85 via-black/45 to-transparent flex flex-col justify-end pointer-events-none"
                      style={{ textShadow: '0 2px 6px rgba(0,0,0,0.98), 0 0 3px rgba(0,0,0,0.95)' }}
                    >
                      <h5 className="font-bold text-sm text-white line-clamp-2 text-right dir-rtl select-none pointer-events-auto">
                        {(() => {
                          const displayTitle = getUnifiedWorkTitle(anime, 'Anime');
                          return (
                            <LongPressCopy text={displayTitle} className="hover:text-purple-300 transition-colors">
                              {displayTitle}
                            </LongPressCopy>
                          );
                        })()}
                      </h5>
                      {anime.genres?.length > 0 && (
                        <p className="text-[10px] text-neutral-200 mt-0.5 line-clamp-1 text-right">{anime.genres.join(', ')}</p>
                      )}
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="col-span-full py-16 text-center text-neutral-500 flex flex-col items-center justify-center gap-3 bg-neutral-900/35 rounded-2xl">
                {fetchError ? (
                  <AlertCircle size={42} className="text-rose-500" />
                ) : (
                  <Calendar size={42} className="text-neutral-700" />
                )}
                <span className="text-sm font-bold text-neutral-300">
                  {fetchError
                    ? 'تعذر جلب أنميات الموسم'
                    : selectedSeason === 'upcoming' || selectedYear > currentYear
                    ? 'لا توجد أعمال معلنة لهذا الموسم المستقبلي حتى الآن'
                    : 'لا تتوفر أنميات للموسم المحدد حالياً'}
                </span>
                {fetchError && (
                  <button
                    onClick={() => loadSeasonData(selectedSeason, selectedYear, true)}
                    disabled={refreshing}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-black transition active:scale-95 cursor-pointer"
                  >
                    <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
                    <span>إعادة المحاولة</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {!loading && animeList.length > 0 && hasNext && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={loadMoreSeason}
                disabled={loadingMore}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-black shadow-md transition active:scale-95 cursor-pointer disabled:opacity-60"
              >
                {loadingMore ? (
                  <>
                    <Loader2 size={14} className="animate-spin text-purple-400" />
                    <span>جاري تحميل المزيد...</span>
                  </>
                ) : (
                  <span>عرض المزيد من أنميات الموسم</span>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </PullToRefresh>
  );
}

