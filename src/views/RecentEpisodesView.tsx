import React, { useEffect, useState } from 'react';
import { ChevronRight, ChevronLeft, RefreshCw, Play, Star, Calendar, Tv, AlertCircle } from 'lucide-react';
import { clientCache } from '../utils/clientCache';
import { recentEpisodesLocal, rememberAnimeSlugHint } from '../services/cloudCatalogService';
import { cleanAnimeTitle } from '../utils/animeTitleCleaner';
import PullToRefresh from '../components/PullToRefresh';
import { LongPressCopy } from '../components/LongPressCopy';
import { FALLBACK_POSTER_DATA_URL } from '../utils/posterFallback';
import {
  useGlobalLayoutMode,
  LayoutModeToggleButton,
  getLayoutGridClasses,
  getShortTypeCode,
  getArabicSeasonLabel,
  normalizeAnimeStatusAr,
} from '../utils/useViewLayoutMode';
import { useDeviceDisplay } from '../hooks/useDeviceDisplay';
import { computeCutoutBarGeometry } from '../utils/viewportMetrics';

export default function RecentEpisodesView({ onBack, onAnimeClick }: { onBack: () => void, onAnimeClick: (id: string, epNum?: string) => void }) {
  const [page, setPage] = useState<number>(1);
  const [hasNext, setHasNext] = useState<boolean>(() => recentEpisodesLocal.getCached(1)?.hasNext ?? true);
  const [episodes, setEpisodes] = useState<any[]>(() => recentEpisodesLocal.getCached(1)?.items || []);
  const [lastFetchedAt, setLastFetchedAt] = useState<number>(() => recentEpisodesLocal.getCached(1)?.fetchedAt || 0);
  const [loading, setLoading] = useState(() => !recentEpisodesLocal.getCached(1));
  const [refreshing, setRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState(false);
  const [layoutMode, cycleLayoutMode] = useGlobalLayoutMode();
  const display = useDeviceDisplay();

  const loadEpisodes = async (targetPage = 1, forceBypass = false) => {
    const safePage = Math.max(1, targetPage);
    setFetchError(false);

    // On normal mount/page-switch without explicit manual refresh, serve from device cache first and SWR-refresh if > 15m old
    if (!forceBypass) {
      const deviceCached = recentEpisodesLocal.getCached(safePage);
      if (deviceCached && deviceCached.items.length > 0) {
        setEpisodes(deviceCached.items);
        setHasNext(deviceCached.hasNext);
        setLastFetchedAt(deviceCached.fetchedAt);
        setLoading(false);

        const ageMs = Date.now() - (deviceCached.fetchedAt || 0);
        if (ageMs < 15 * 60 * 1000) {
          setRefreshing(false);
          return;
        }
        setRefreshing(true);
        try {
          const liveState = await recentEpisodesLocal.refreshFromLive(safePage, true);
          if (liveState && liveState.items.length > 0) {
            setEpisodes(liveState.items);
            setHasNext(liveState.hasNext);
            setLastFetchedAt(liveState.fetchedAt);
          }
        } catch {
        } finally {
          setRefreshing(false);
        }
        return;
      }
    }

    if (forceBypass) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    try {
      const liveState = await recentEpisodesLocal.refreshFromLive(safePage, forceBypass);
      if (liveState && liveState.items.length > 0) {
        setEpisodes(liveState.items);
        setHasNext(liveState.hasNext);
        setLastFetchedAt(liveState.fetchedAt);
        return;
      }

      if (episodes.length === 0) {
        setFetchError(true);
      }
    } catch (e) {
      console.warn('Failed to load recent episodes:', e);
      if (episodes.length === 0) {
        setFetchError(true);
      }
    } finally {
      setRefreshing(false);
      setLoading(false);
    }
  };

  const prevPageRef = React.useRef<number>(page);
  useEffect(() => {
    void loadEpisodes(page, false);
    if (prevPageRef.current !== page) {
      prevPageRef.current = page;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [page]);

  const handleNextPage = () => {
    if (loading || refreshing || !hasNext) return;
    setPage((prev) => prev + 1);
  };

  const handlePrevPage = () => {
    if (loading || refreshing || page <= 1) return;
    setPage((prev) => Math.max(1, prev - 1));
  };

  const displayEpisodes = episodes || [];
  const isListMode = layoutMode === 'list';
  const isLargeGrid = layoutMode === 'grid2';

  return (
    <PullToRefresh onRefresh={() => loadEpisodes(page, true)}>
    <div className="min-h-screen bg-black text-white pb-24" dir="rtl">
      {/* شريط العنوان العلوي - مثبت بأعلى الشاشة مع مراعاة النوتش والكاميرا */}
      {(() => {
        const barGeo = computeCutoutBarGeometry(display, {
          minLeftZonePx: 76,
          minRightZonePx: 110,
          compactMinLeftPx: 64,
          compactMinRightPx: 92,
          rowHeight: 40,
        });
        const isFlankCenter =
          !display.isWideOrUnfolded &&
          !display.isLandscapePhone &&
          barGeo.mode === 'flank-center';
        return (
          <div
            style={{
              paddingTop: `${barGeo.headerTopPx}px`,
              paddingLeft: `${barGeo.paddingLeftPx}px`,
              paddingRight: `${barGeo.paddingRightPx}px`,
            }}
            className="sticky top-0 z-30 bg-black/95 backdrop-blur-md border-b border-white/5 pb-2 max-w-7xl mx-auto tv-overscan-px"
          >
            {isFlankCenter ? (
              <div dir="rtl" className="min-h-[40px] text-right leading-snug after:content-[''] after:block after:clear-both pt-0.5">
                <div
                  dir="ltr"
                  style={{
                    float: 'left',
                    width: `${barGeo.leftZoneWidth + barGeo.cutoutSpacerWidth}px`,
                    minHeight: '40px',
                  }}
                  className="flex items-center justify-between gap-1 pl-1"
                >
                  <div className="flex items-center justify-start gap-1.5 min-w-0">
                    <LayoutModeToggleButton mode={layoutMode} onToggle={cycleLayoutMode} />
                    <button
                      type="button"
                      onClick={() => void loadEpisodes(page, true)}
                      disabled={refreshing || loading}
                      title="تحديث الحلقات"
                      aria-label="تحديث الحلقات"
                      className="p-2 rounded-full bg-transparent border-0 hover:bg-white/5 text-red-400 hover:text-red-300 flex items-center justify-center transition active:scale-90 disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw size={19} strokeWidth={2.35} className={refreshing ? 'animate-spin text-red-400' : 'text-red-400'} />
                    </button>
                  </div>
                  <div
                    aria-hidden="true"
                    className="shrink-0 pointer-events-none"
                    style={{ width: `${barGeo.cutoutSpacerWidth}px`, height: '1px' }}
                  />
                </div>
                <div dir="rtl" className="text-right">
                  <button
                    onClick={onBack}
                    className="w-9 h-9 inline-flex items-center justify-center align-middle ml-2 bg-neutral-900 rounded-xl hover:bg-neutral-800 transition text-neutral-300 hover:text-white cursor-pointer"
                    aria-label="الرجوع"
                  >
                    <ChevronRight size={18} />
                  </button>
                  <h1 className="inline align-middle font-black text-sm sm:text-base md:text-lg text-white whitespace-normal leading-tight">
                    أحدث الحلقات
                  </h1>
                  {lastFetchedAt > 0 && (
                    <span className="inline-block align-middle mr-1.5 text-[11px] font-bold text-neutral-400 whitespace-normal">
                      {recentEpisodesLocal.formatRelativeTimeAr(lastFetchedAt)}
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <div dir="ltr" className="flex flex-nowrap items-center justify-between gap-2 pt-0.5">
                <div className="flex items-center justify-start gap-1.5 shrink-0">
                  <LayoutModeToggleButton mode={layoutMode} onToggle={cycleLayoutMode} />
                  <button
                    type="button"
                    onClick={() => void loadEpisodes(page, true)}
                    disabled={refreshing || loading}
                    title="تحديث الحلقات"
                    aria-label="تحديث الحلقات"
                    className="p-2 rounded-full bg-transparent border-0 hover:bg-white/5 text-red-400 hover:text-red-300 flex items-center justify-center transition active:scale-90 disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw size={19} strokeWidth={2.35} className={refreshing ? 'animate-spin text-red-400' : 'text-red-400'} />
                  </button>
                </div>

                <div dir="rtl" className="flex-1 flex items-center justify-start gap-2 min-w-0">
                  <button
                    onClick={onBack}
                    data-tv-back="true"
                    className="w-9 h-9 flex items-center justify-center bg-neutral-900 rounded-xl hover:bg-neutral-800 transition text-neutral-300 hover:text-white cursor-pointer shrink-0"
                    aria-label="الرجوع"
                  >
                    <ChevronRight size={18} />
                  </button>
                  <div className="flex flex-wrap items-baseline gap-x-1.5 min-w-0">
                    <h1 className="font-black text-sm sm:text-base md:text-lg text-white whitespace-normal leading-tight">
                      أحدث الحلقات
                    </h1>
                    {lastFetchedAt > 0 && (
                      <span className="text-[11px] font-bold text-neutral-400 whitespace-normal">
                        {recentEpisodesLocal.formatRelativeTimeAr(lastFetchedAt)}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })()}
      
      {/* عرض الحلقات حسب الوضع المختار */}
      <div className={`${isListMode ? 'p-2 md:p-4' : 'p-0 md:p-4'} max-w-7xl mx-auto tv-overscan-px`}>
        <div className={getLayoutGridClasses(layoutMode, display.isCoverScreen, display.isShortLandscape)}>
          {loading ? (
            [...Array(18)].map((_, i) => (
              <div
                key={i}
                className={`${
                  isListMode ? 'h-32 rounded-xl' : 'aspect-[3/4]'
                } bg-neutral-900 animate-pulse border border-white/10`}
              />
            ))
          ) : (
            displayEpisodes.map((ep: any, idx: number) => {
              const rawAnimeObj = typeof ep.animeId === 'object' && ep.animeId !== null ? ep.animeId : null;
              const cleanTitle = cleanAnimeTitle(rawAnimeObj?.title || rawAnimeObj?.titleAr || ep.title || 'Anime');
              const epPoster = rawAnimeObj?.posterUrl || ep.thumbnailUrl || ep.posterUrl || rawAnimeObj?.thumbnailUrl || FALLBACK_POSTER_DATA_URL;
              const epNumber = ep.episodeNumber || (ep.title && ep.title.match(/الحلقة\s*(\d+)/)?.[1]) || '1';
              const rawAnimeStringId = typeof ep.animeId === 'string' ? ep.animeId.trim() : '';
              const animeTargetId = String(
                rawAnimeObj?._id ||
                rawAnimeObj?.id ||
                rawAnimeObj?.mal_id ||
                ep.mal_id ||
                rawAnimeStringId ||
                ep.okanimeSlug ||
                (cleanTitle ? `search-${cleanTitle}` : 'unknown')
              );
              const rawSlugHint = String(
                ep.okanimeSlug ||
                rawAnimeObj?.okanimeSlug ||
                (rawAnimeStringId && !/^\d+$/.test(rawAnimeStringId) ? rawAnimeStringId : '')
              ).trim();
              const shortType = getShortTypeCode(ep.type || rawAnimeObj?.type || 'TV');
              const ratingVal = ep.rating && ep.rating !== 'N/A' && Number(ep.rating) > 0 ? Number(ep.rating).toFixed(1) : null;
              const seasonLabel = getArabicSeasonLabel(ep.season, ep.year);
              const statusInfo = normalizeAnimeStatusAr(ep.status || 'يعرض حالياً');

              if (isListMode) {
                return (
                  <div
                    key={`recent-p${page}-${ep._id || idx}-${idx}`}
                    onClick={() => {
                      rememberAnimeSlugHint(animeTargetId, {
                        okanimeSlug: rawSlugHint,
                        title: cleanTitle,
                        anilistId: rawAnimeObj?.anilistId || ep.anilistId,
                      });
                      onAnimeClick(animeTargetId);
                    }}
                    onMouseEnter={() => {
                      rememberAnimeSlugHint(animeTargetId, {
                        okanimeSlug: rawSlugHint,
                        title: cleanTitle,
                        anilistId: rawAnimeObj?.anilistId || ep.anilistId,
                      });
                      clientCache.prefetchDetails(animeTargetId);
                    }}
                    className="cursor-pointer group flex items-stretch bg-neutral-900/95 border border-neutral-800/90 hover:border-red-500/60 rounded-xl transition-all overflow-hidden shadow-md min-h-[124px] sm:min-h-[132px]"
                  >
                    <div className="w-24 sm:w-28 shrink-0 bg-neutral-950 border-l border-white/10 relative overflow-hidden">
                      <img
                        src={epPoster}
                        onError={(e) => {
                          const target = e.currentTarget;
                          if (target.dataset.fbStep !== 'thumb' && target.src && target.src.includes('-poster.')) {
                            target.dataset.fbStep = 'thumb';
                            target.src = target.src.replace('-poster.', '-thumbnail.');
                          } else if (target.dataset.fbStep !== 'done') {
                            target.dataset.fbStep = 'done';
                            target.src = FALLBACK_POSTER_DATA_URL;
                          }
                        }}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        alt={cleanTitle}
                      />
                      <span className="absolute top-1.5 right-1.5 bg-red-600 text-white px-1.5 py-0.5 rounded text-[9px] font-black shadow" dir="ltr">
                        EP {epNumber}
                      </span>
                    </div>

                    <div className="flex-1 min-w-0 flex flex-col justify-center items-start text-right gap-1.5 p-2.5 sm:p-3">
                      <h5
                        className="w-full font-black text-sm sm:text-base text-white group-hover:text-red-400 transition-colors line-clamp-1 leading-snug text-right"
                        dir="auto"
                      >
                        <LongPressCopy text={cleanTitle}>{cleanTitle}</LongPressCopy>
                      </h5>

                      <div className="flex flex-wrap items-center justify-start gap-1.5 text-[10px] sm:text-xs font-bold">
                        <span className="bg-red-600/20 border border-red-500/30 text-red-300 px-2 py-0.5 rounded-lg font-black">
                          الحلقة {epNumber}
                        </span>
                        <span className="bg-neutral-800 text-neutral-200 px-2 py-0.5 rounded-lg flex items-center gap-1" dir="ltr">
                          <Tv size={10} className="text-neutral-400" />
                          <span>{shortType}</span>
                        </span>
                        {ratingVal && (
                          <span className="bg-yellow-500/15 border border-yellow-500/30 text-yellow-400 px-2 py-0.5 rounded-lg flex items-center gap-1" dir="ltr">
                            <Star size={10} fill="currentColor" />
                            <span>{ratingVal}</span>
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-start gap-1.5 text-[10px] text-neutral-400 font-bold">
                        {statusInfo && (
                          <span className={`border px-2 py-0.5 rounded-md ${statusInfo.colorClass}`}>
                            {statusInfo.label}
                          </span>
                        )}
                        {seasonLabel && (
                          <span className="flex items-center gap-1 bg-neutral-950/90 border border-white/10 text-neutral-300 px-2 py-0.5 rounded-md">
                            <Calendar size={10} className="text-neutral-400" />
                            <span>{seasonLabel}</span>
                          </span>
                        )}
                        <span className="bg-neutral-950/90 border border-white/10 text-neutral-300 px-2 py-0.5 rounded-md">
                          مترجم FHD
                        </span>
                      </div>
                    </div>

                    <div className="w-9 h-9 self-center rounded-xl bg-red-600/15 border border-red-500/30 text-red-400 group-hover:bg-red-600 group-hover:text-white flex items-center justify-center shrink-0 transition-colors ml-2.5">
                      <Play size={15} fill="currentColor" />
                    </div>
                  </div>
                );
              }

              // عرض الشبكة بدون فراغات + الاسم على البوستر + التقييم والنوع باختصار إنجليزي (3 حروف كحد أقصى)
              return (
                <div 
                  key={`recent-p${page}-${ep._id || idx}-${idx}`} 
                  onClick={() => {
                    rememberAnimeSlugHint(animeTargetId, {
                      okanimeSlug: rawSlugHint,
                      title: cleanTitle,
                      anilistId: rawAnimeObj?.anilistId || ep.anilistId,
                    });
                    onAnimeClick(animeTargetId);
                  }}
                  onMouseEnter={() => {
                    rememberAnimeSlugHint(animeTargetId, {
                      okanimeSlug: rawSlugHint,
                      title: cleanTitle,
                      anilistId: rawAnimeObj?.anilistId || ep.anilistId,
                    });
                    clientCache.prefetchDetails(animeTargetId);
                  }}
                  className="theme-keep-dark cursor-pointer group relative aspect-[3/4] overflow-hidden bg-neutral-950 border-b border-l border-white/10"
                >
                  <img 
                    src={epPoster} 
                    onError={(e) => {
                      const target = e.currentTarget;
                      if (target.dataset.fbStep !== 'thumb' && target.src && target.src.includes('-poster.')) {
                        target.dataset.fbStep = 'thumb';
                        target.src = target.src.replace('-poster.', '-thumbnail.');
                      } else if (target.dataset.fbStep !== 'done') {
                        target.dataset.fbStep = 'done';
                        target.src = FALLBACK_POSTER_DATA_URL;
                      }
                    }}
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" 
                    alt={cleanTitle} 
                  />

                  <div className="absolute top-1.5 inset-x-1.5 z-10 flex items-center justify-between gap-1 pointer-events-none" dir="ltr">
                    <div className="flex items-center gap-1">
                      <span className="bg-black/80 backdrop-blur-md text-white px-1.5 py-0.5 rounded text-[9px] sm:text-[10px] font-black border border-white/15 uppercase tracking-tight">
                        {shortType}
                      </span>
                      {ratingVal && (
                        <span className="bg-black/80 backdrop-blur-md text-yellow-400 px-1.5 py-0.5 rounded flex items-center gap-0.5 text-[9px] sm:text-[10px] font-black border border-white/15">
                          <Star size={8} fill="currentColor" />
                          <span>{ratingVal}</span>
                        </span>
                      )}
                    </div>

                    <span className="bg-red-600/95 backdrop-blur-md text-white px-1.5 py-0.5 rounded text-[9px] sm:text-[10px] font-black shadow">
                      EP {epNumber}
                    </span>
                  </div>

                  <div
                    className="absolute inset-x-0 bottom-0 pt-5 pb-2 px-2 bg-gradient-to-t from-black/85 via-black/45 to-transparent pointer-events-none flex flex-col justify-end"
                    style={{ textShadow: '0 2px 6px rgba(0,0,0,0.98), 0 0 3px rgba(0,0,0,0.95)' }}
                  >
                    <h5
                      className={`pointer-events-auto font-black ${
                        isLargeGrid ? 'text-xs sm:text-sm' : 'text-[10px] sm:text-xs'
                      } text-white group-hover:text-red-400 transition-colors line-clamp-2 text-center leading-tight`}
                      dir="auto"
                    >
                      <LongPressCopy text={cleanTitle}>{cleanTitle}</LongPressCopy>
                    </h5>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {!loading && displayEpisodes.length === 0 && (
          <div className="text-center py-16 m-4 bg-neutral-900/20 rounded-2xl border border-neutral-800/40 space-y-3">
            <AlertCircle className={`mx-auto ${fetchError ? 'text-rose-500' : 'text-neutral-500'}`} size={36} />
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-neutral-300">
                {fetchError ? 'تعذر تحميل الحلقات الحديثة' : 'لا توجد حلقات متوفرة في هذه الصفحة'}
              </h3>
              {fetchError && (
                <p className="text-xs text-neutral-500">تحقق من اتصالك بالإنترنت ثم أعد المحاولة</p>
              )}
            </div>
            {fetchError && (
              <button
                onClick={() => loadEpisodes(page, true)}
                disabled={refreshing}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black transition active:scale-95 cursor-pointer"
              >
                <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
                <span>إعادة المحاولة</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* أزرار التنقل بين الصفحات */}
      <div className="max-w-7xl mx-auto px-4 pt-5 pb-8 flex items-center justify-center gap-3">
        {page > 1 && (
          <button
            onClick={handlePrevPage}
            disabled={loading || refreshing}
            className="flex items-center gap-1.5 px-5 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-xs font-black text-white transition active:scale-95 disabled:opacity-50 cursor-pointer"
          >
            <ChevronRight size={16} />
            <span>السابق</span>
          </button>
        )}

        <div className="px-3.5 py-1.5 rounded-xl bg-neutral-950 border border-white/10 text-xs font-bold text-neutral-400">
          <span className="text-white font-black">{page}</span>
        </div>

        {hasNext && (
          <button
            onClick={handleNextPage}
            disabled={loading || refreshing}
            className="flex items-center gap-1.5 px-6 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-black text-white transition active:scale-95 disabled:opacity-50 cursor-pointer"
          >
            <span>التالي</span>
            <ChevronLeft size={16} />
          </button>
        )}
      </div>
    </div>
    </PullToRefresh>
  );
}
