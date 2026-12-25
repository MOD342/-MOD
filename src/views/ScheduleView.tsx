import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { ChevronRight, Loader2, Clock, Search, AlertCircle, Star, Tv, Calendar, Layers, RefreshCw } from 'lucide-react';
import { getUnifiedWorkTitle, isNonAnimeMediaMatch } from '../utils/animeTitleCleaner';
import { cloudCatalogService } from '../services/cloudCatalogService';
import { clientCache } from '../utils/clientCache';
import PullToRefresh from '../components/PullToRefresh';
import { LongPressCopy } from '../components/LongPressCopy';
import { FALLBACK_POSTER_DATA_URL } from '../utils/posterFallback';
import CutoutHeaderBar from '../components/CutoutHeaderBar';
import ContainedArtwork from '../components/ContainedArtwork';
import {
  useGlobalLayoutMode,
  LayoutModeToggleButton,
  getLayoutGridClasses,
  getShortTypeCode,
  getArabicSeasonLabel,
} from '../utils/useViewLayoutMode';

interface ScheduleViewProps {
  onBack: () => void;
  onAnimeClick: (id: string) => void;
  initialDay?: string;
}

const DAYS = [
  { id: 'saturday', label: 'السبت' },
  { id: 'sunday', label: 'الأحد' },
  { id: 'monday', label: 'الإثنين' },
  { id: 'tuesday', label: 'الثلاثاء' },
  { id: 'wednesday', label: 'الأربعاء' },
  { id: 'thursday', label: 'الخميس' },
  { id: 'friday', label: 'الجمعة' },
];

const GENRE_AR_SCHEDULE_MAP: Record<string, string> = {
  Action: 'أكشن ⚔️',
  Adventure: 'مغامرات 🗺️',
  Comedy: 'كوميديا 🎭',
  Drama: 'دراما 😭',
  Fantasy: 'خيالي 🦄',
  Romance: 'رومانسي 💕',
  'Sci-Fi': 'خيال علمي 🚀',
  'Slice of Life': 'شريحة من الحياة 🌸',
  Supernatural: 'قوى خارقة 🔮',
  Suspense: 'إثارة ⏳',
  Mystery: 'غموض 🔍',
  Sports: 'رياضة ⚽',
  Horror: 'رعب 👻',
  Psychological: 'نفسي 🧠',
  Thriller: 'إثارة 🔥',
  Mecha: 'آليات 🤖',
  Music: 'موسيقى 🎵',
  Historical: 'تاريخي 📜',
};

// Helper to convert JST Broadcast to user's Local timezone
function getLocalBroadcastTime(jstTimeStr?: string, dayId?: string): string {
  try {
    if (!jstTimeStr || !jstTimeStr.includes(':')) {
      return '';
    }

    const [jstHour, jstMin] = jstTimeStr.split(':').map(Number);
    if (isNaN(jstHour) || isNaN(jstMin)) {
      return jstTimeStr;
    }

    const daysOrder = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    const targetDayIndex = dayId ? daysOrder.indexOf(dayId) : -1;

    const now = new Date();
    const currentDayIndex = now.getDay();
    const dayDiff = targetDayIndex !== -1 ? targetDayIndex - currentDayIndex : 0;
    const jstDate = new Date(now.getTime() + dayDiff * 24 * 60 * 60 * 1000);

    // UTC Hour = JST Hour - 9
    let utcHour = jstHour - 9;
    let dayShift = 0;
    if (utcHour < 0) {
      utcHour += 24;
      dayShift = -1;
    } else if (utcHour >= 24) {
      utcHour -= 24;
      dayShift = 1;
    }

    jstDate.setUTCHours(utcHour, jstMin, 0, 0);
    if (dayShift !== 0) {
      jstDate.setUTCDate(jstDate.getUTCDate() + dayShift);
    }

    return jstDate.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
  } catch {
    return jstTimeStr || '';
  }
}

export default function ScheduleView({ onBack, onAnimeClick, initialDay }: ScheduleViewProps) {
  const [selectedDay, setSelectedDay] = useState(() => {
    if (initialDay) return initialDay;
    const d = new Date().getDay();
    const map = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    return map[d];
  });

  const sanitizeScheduleList = useCallback((arr: any[]): any[] => {
    return (Array.isArray(arr) ? arr : []).filter((item: any) => {
      if (!item) return false;
      const fmt = String(item.format || item.type || '').toUpperCase();
      if (fmt === 'MUSIC') return false;
      return !isNonAnimeMediaMatch({
        countryOfOrigin: item.countryOfOrigin,
        format: item.format || item.type,
        title: item.romajiTitle || item.title || item.englishTitle || '',
        slug: item.slug || item.id || '',
      });
    });
  }, []);

  const fetchScheduleDayWithUpgrade = useCallback(async (dayId: string, forceBypass: boolean) => {
    const cleanUrl = `/api/anime/jikan-schedule?day=${dayId}`;
    const ts = forceBypass ? `&_t=${Date.now()}` : '';
    let json: any = null;
    try {
      const res = await fetch(`${cleanUrl}${ts}`, {
        cache: forceBypass ? 'no-store' : 'default',
      });
      if (res.ok) json = await res.json();
    } catch {}
    const isFb =
      !json?.success ||
      !Array.isArray(json.data) ||
      json.data.length === 0 ||
      json?.source === 'kitsu-fallback' ||
      json?.source === 'jikan-fallback';
    if (isFb) {
      try {
        const { handleFrontendFallback } = await import('../utils/frontendFallback');
        const fbRes = await handleFrontendFallback(cleanUrl);
        if (fbRes && fbRes.ok) {
          const fbJson = await fbRes.json().catch(() => null);
          if (fbJson?.success && Array.isArray(fbJson.data) && fbJson.data.length > 0) {
            json = fbJson;
          }
        }
      } catch {}
    }
    if (json?.success && Array.isArray(json.data)) {
      return sanitizeScheduleList(json.data);
    }
    return null;
  }, [sanitizeScheduleList]);

  const [schedule, setSchedule] = useState<any[]>(() => {
    const day = initialDay || ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][new Date().getDay()];
    const cached = clientCache.get<any[]>(`client_sched_v2_${day}`);
    return Array.isArray(cached) ? cached : [];
  });
  const [loading, setLoading] = useState<boolean>(() => {
    const day = initialDay || ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][new Date().getDay()];
    const cached = clientCache.get<any[]>(`client_sched_v2_${day}`);
    return !(Array.isArray(cached) && cached.length > 0);
  });
  const [refreshing, setRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'daily' | 'all-week'>('daily');
  const [allWeekData, setAllWeekData] = useState<Record<string, any[]>>({});
  const [weekLoading, setWeekLoading] = useState(false);
  const [layoutMode, cycleLayoutMode] = useGlobalLayoutMode();

  const fetchDailySchedule = useCallback(async (forceBypass = false) => {
    const cacheKey = `client_sched_v2_${selectedDay}`;
    setFetchError(false);
    if (!forceBypass) {
      const cached = clientCache.get<any[]>(cacheKey);
      if (Array.isArray(cached) && cached.length > 0) {
        setSchedule(sanitizeScheduleList(cached));
        setLoading(false);
        setRefreshing(false);
        return;
      }
    }
    if (forceBypass) setRefreshing(true);
    else setLoading(true);
    try {
      const list = await cloudCatalogService.getBundleWithCloud<any[]>({
        bundleId: `sched_v2_${selectedDay}`,
        kind: 'schedule',
        freshTtlMs: 24 * 60 * 60 * 1000,
        staleTtlMs: 7 * 24 * 60 * 60 * 1000,
        forceRefresh: forceBypass,
        countItems: (arr) => (Array.isArray(arr) ? arr.length : 0),
        fetchLive: () => fetchScheduleDayWithUpgrade(selectedDay, forceBypass),
        onData: (arr) => {
          if (Array.isArray(arr)) {
            const clean = sanitizeScheduleList(arr);
            setSchedule(clean);
            if (clean.length > 0) {
              clientCache.set(cacheKey, clean, 6 * 60 * 60 * 1000);
            }
            setLoading(false);
          }
        },
      });
      if (!list && schedule.length === 0) {
        setFetchError(true);
      }
    } catch (e) {
      console.error(e);
      if (schedule.length === 0) setFetchError(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [selectedDay, fetchScheduleDayWithUpgrade, sanitizeScheduleList]);

  const fetchFullWeek = useCallback(async (forceBypass = false) => {
    setFetchError(false);
    if (forceBypass) setRefreshing(true);
    else setWeekLoading(true);
    const dataMap: Record<string, any[]> = {};
    try {
      for (let i = 0; i < DAYS.length; i += 2) {
        const chunk = DAYS.slice(i, i + 2);
        await Promise.all(
          chunk.map(async (day) => {
            const cacheKey = `client_sched_v2_${day.id}`;
            if (!forceBypass) {
              const cached = clientCache.get<any[]>(cacheKey);
              if (Array.isArray(cached) && cached.length > 0) {
                dataMap[day.id] = sanitizeScheduleList(cached);
                return;
              }
            }
            try {
              const list = await cloudCatalogService.getBundleWithCloud<any[]>({
                bundleId: `sched_v2_${day.id}`,
                kind: 'schedule',
                freshTtlMs: 24 * 60 * 60 * 1000,
                staleTtlMs: 7 * 24 * 60 * 60 * 1000,
                forceRefresh: forceBypass,
                countItems: (arr) => (Array.isArray(arr) ? arr.length : 0),
                fetchLive: () => fetchScheduleDayWithUpgrade(day.id, forceBypass),
              });
              const resolved = Array.isArray(list) ? sanitizeScheduleList(list) : [];
              if (resolved.length > 0) {
                clientCache.set(cacheKey, resolved, 6 * 60 * 60 * 1000);
              }
              dataMap[day.id] = resolved;
            } catch {
              dataMap[day.id] = [];
            }
          }),
        );
      }
      setAllWeekData(dataMap);
    } catch (e) {
      console.error('Failed loading full week', e);
      setFetchError(true);
    } finally {
      setWeekLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (viewMode === 'daily') {
      fetchDailySchedule(false);
    }
  }, [selectedDay, viewMode, fetchDailySchedule]);

  useEffect(() => {
    if (viewMode === 'all-week' && Object.keys(allWeekData).length === 0) {
      fetchFullWeek(false);
    }
  }, [viewMode, fetchFullWeek]);

  const handleRefreshSchedule = async () => {
    if (viewMode === 'all-week') {
      await fetchFullWeek(true);
    } else {
      await fetchDailySchedule(true);
    }
  };

  const filteredSchedule = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return schedule;
    return schedule.filter((anime: any) => {
      return (
        anime.title?.toLowerCase().includes(q) ||
        anime.title_english?.toLowerCase().includes(q)
      );
    });
  }, [schedule, searchQuery]);

  const isListMode = layoutMode === 'list';
  const isLargeGrid = layoutMode === 'grid2';

  const renderAnimeItem = (anime: any, idx: number, dayId: string, keyPrefix: string) => {
    const localTime = getLocalBroadcastTime(anime.broadcast?.time, dayId);
    const cleanTitle = getUnifiedWorkTitle(anime, 'Anime');
    const poster =
      anime.images?.jpg?.large_image_url ||
      anime.images?.jpg?.image_url ||
      anime.posterUrl ||
      FALLBACK_POSTER_DATA_URL;
    const dayLabel = DAYS.find((d) => d.id === dayId)?.label || '';
    const score = anime.score && Number(anime.score) > 0 ? Number(anime.score).toFixed(1) : null;
    const shortType = getShortTypeCode(anime.type || 'TV');
    const seasonLabel = getArabicSeasonLabel(anime.season, anime.year || anime.aired?.prop?.from?.year);
    const episodesCount = anime.episodes ? `${anime.episodes} حلقة` : null;
    const genresList = Array.isArray(anime.genres)
      ? anime.genres
          .slice(0, 3)
          .map((g: any) => {
            const gName = typeof g === 'string' ? g : g?.name || '';
            return GENRE_AR_SCHEDULE_MAP[gName] || gName;
          })
          .filter(Boolean)
      : [];

    if (isListMode) {
      return (
        <div
          key={`${keyPrefix}-${anime._id || anime.mal_id || idx}-${idx}`}
          onClick={() => {
            const targetId = String(anime._id || anime.slug || anime.mal_id);
            import('../services/cloudCatalogService')
              .then(({ rememberAnimeSlugHint }) =>
                rememberAnimeSlugHint(targetId, {
                  title: cleanTitle,
                  okanimeSlug: anime.okanimeSlug || anime.slug,
                  anilistId: anime.anilistId,
                }),
              )
              .catch(() => {});
            onAnimeClick(targetId);
          }}
          className="cursor-pointer group flex items-stretch bg-neutral-900/95 hover:border-blue-500/60 rounded-xl transition-all overflow-hidden shadow-md min-h-[124px] sm:min-h-[132px]"
        >
          <div className="w-24 sm:w-28 shrink-0 bg-neutral-950 relative border-l border-white/10 overflow-hidden">
            <ContainedArtwork
              src={poster}
              alt={cleanTitle}
              loading="lazy"
              className="w-full h-full"
              imgClassName="group-hover:scale-105 transition-transform duration-300"
            />
          </div>

          <div className="flex-1 min-w-0 flex flex-col justify-center items-start text-right gap-1.5 p-2.5 sm:p-3">
            <h3
              className="w-full font-black text-sm sm:text-base text-white group-hover:text-blue-400 transition-colors line-clamp-2 leading-snug text-right"
              dir="auto"
            >
              <LongPressCopy text={cleanTitle}>{cleanTitle}</LongPressCopy>
            </h3>

            <div className="flex flex-wrap items-center justify-start gap-1.5 text-[10px] sm:text-xs font-bold">
              {score && (
                <span className="bg-yellow-500/15 text-yellow-400 px-2 py-0.5 rounded-lg flex items-center gap-1" dir="ltr">
                  <Star size={10} fill="currentColor" />
                  <span>{score}</span>
                </span>
              )}
              <span className="bg-neutral-800 text-neutral-200 px-2 py-0.5 rounded-lg flex items-center gap-1" dir="ltr">
                <Tv size={10} className="text-neutral-400" />
                <span>{shortType}</span>
              </span>
              {localTime && (
                <span className="bg-blue-600/20 text-blue-300 px-2 py-0.5 rounded-lg flex items-center gap-1">
                  <Clock size={10} />
                  <span>{localTime}</span>
                </span>
              )}
              {dayLabel && (
                <span className="bg-neutral-800 text-neutral-300 px-2 py-0.5 rounded-lg">
                  {dayLabel}
                </span>
              )}
              {seasonLabel && (
                <span className="flex items-center gap-1 bg-neutral-950/90 text-neutral-300 px-2 py-0.5 rounded-lg">
                  <Calendar size={10} className="text-neutral-400" />
                  <span>{seasonLabel}</span>
                </span>
              )}
              {episodesCount && (
                <span className="flex items-center gap-1 bg-neutral-950/90 text-neutral-300 px-2 py-0.5 rounded-lg">
                  <Layers size={10} className="text-neutral-400" />
                  <span>{episodesCount}</span>
                </span>
              )}
            </div>

            {genresList.length > 0 && (
              <div className="flex flex-wrap items-center justify-start gap-1 overflow-hidden pt-0.5">
                {genresList.map((g: string, i: number) => (
                  <span
                    key={i}
                    className="text-[10px] text-neutral-300 bg-neutral-950/80 px-2 py-0.5 rounded-md truncate"
                  >
                    {g}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      );
    }

    return (
      <div
        key={`${keyPrefix}-${anime._id || anime.mal_id || idx}-${idx}`}
        onClick={() => {
          const targetId = String(anime._id || anime.slug || anime.mal_id);
          import('../services/cloudCatalogService')
            .then(({ rememberAnimeSlugHint }) =>
              rememberAnimeSlugHint(targetId, {
                title: cleanTitle,
                okanimeSlug: anime.okanimeSlug || anime.slug,
                anilistId: anime.anilistId,
              }),
            )
            .catch(() => {});
          onAnimeClick(targetId);
        }}
        className="theme-keep-dark cursor-pointer group relative aspect-[3/4] overflow-hidden bg-neutral-950 border-b border-l border-white/10"
      >
        <ContainedArtwork
          src={poster}
          alt={cleanTitle}
          loading="lazy"
          className="w-full h-full"
          imgClassName="group-hover:scale-105 transition-transform duration-500"
        />

        <div className="absolute top-1.5 inset-x-1.5 z-10 flex items-center justify-between gap-1 pointer-events-none" dir="ltr">
          <div className="flex items-center gap-1">
            <span className="bg-black/85 text-white px-1.5 py-0.5 rounded text-[9px] sm:text-[10px] font-black uppercase tracking-tight">
              {shortType}
            </span>
            {score && (
              <span className="bg-black/85 text-yellow-400 px-1.5 py-0.5 rounded flex items-center gap-0.5 text-[9px] sm:text-[10px] font-black">
                <Star size={8} fill="currentColor" />
                <span>{score}</span>
              </span>
            )}
          </div>

          {localTime && (
            <span className="bg-blue-600/95 text-white px-1.5 py-0.5 rounded text-[9px] sm:text-[10px] font-black shadow flex items-center gap-0.5">
              <Clock size={8} />
              <span>{localTime}</span>
            </span>
          )}
        </div>

        <div
          className="absolute inset-x-0 bottom-0 z-10 pt-5 pb-2 px-2 bg-gradient-to-t from-black/85 via-black/45 to-transparent pointer-events-none flex flex-col justify-end"
          style={{ textShadow: '0 2px 6px rgba(0,0,0,0.98), 0 0 3px rgba(0,0,0,0.95)' }}
        >
          <h3
            className={`pointer-events-auto font-black ${
              isLargeGrid ? 'text-xs sm:text-sm' : 'text-[10px] sm:text-xs'
            } text-white group-hover:text-blue-400 transition-colors line-clamp-2 text-center leading-tight`}
            dir="auto"
          >
            <LongPressCopy text={cleanTitle}>{cleanTitle}</LongPressCopy>
          </h3>
        </div>
      </div>
    );
  };

  return (
    <PullToRefresh onRefresh={handleRefreshSchedule}>
    <div className="min-h-screen bg-black flex flex-col font-sans text-white pb-20" dir="rtl">
      <CutoutHeaderBar
        className="sticky top-0 z-30 bg-black/95 backdrop-blur-md border-b border-white/5 max-w-7xl w-full mx-auto"
        cutoutOptions={{ minLeftZonePx: 118, minRightZonePx: 102, compactMinLeftPx: 96, compactMinRightPx: 86 }}
        leftContent={
          <div className="flex items-center gap-1.5">
            <LayoutModeToggleButton mode={layoutMode} onToggle={cycleLayoutMode} />
            <div className="flex bg-neutral-900 p-0.5 rounded-xl text-[11px] font-bold shrink-0">
              <button
                onClick={() => setViewMode('daily')}
                className={`px-2 sm:px-3 py-1 rounded-lg transition cursor-pointer whitespace-nowrap ${
                  viewMode === 'daily'
                    ? 'bg-blue-600 text-white'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                يومي
              </button>
              <button
                onClick={() => setViewMode('all-week')}
                className={`px-2 sm:px-3 py-1 rounded-lg transition cursor-pointer whitespace-nowrap ${
                  viewMode === 'all-week'
                    ? 'bg-blue-600 text-white'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                الأسبوع
              </button>
            </div>
          </div>
        }
        rightContent={
          <div className="flex items-center gap-2 min-w-0">
            <button
              onClick={onBack}
              className="p-2 bg-neutral-900 rounded-xl hover:bg-neutral-800 transition text-neutral-300 hover:text-white cursor-pointer shrink-0"
              aria-label="الرجوع"
            >
              <ChevronRight size={18} />
            </button>
            <h1 className="font-black text-sm sm:text-base md:text-lg text-white truncate">
              جدول البث
            </h1>
          </div>
        }
      />

      <div className="max-w-7xl w-full mx-auto px-4 pt-3 pb-2 space-y-2.5">
        {viewMode === 'daily' && (
          <div className="flex overflow-x-auto hide-scrollbar gap-2 pb-1">
            {DAYS.map((day) => (
              <button
                key={day.id}
                onClick={() => setSelectedDay(day.id)}
                className={`px-4 py-1.5 font-bold text-xs rounded-xl whitespace-nowrap transition cursor-pointer ${
                  selectedDay === day.id
                    ? 'bg-blue-600 text-white'
                    : 'bg-neutral-900 text-neutral-400 hover:text-white'
                }`}
              >
                {day.label}
              </button>
            ))}
          </div>
        )}

        <div className="relative">
          <Search size={15} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-neutral-500" />
          <input
            type="text"
            placeholder="ابحث عن أنمي في الجدول..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-neutral-900/90 border border-neutral-800 rounded-xl pr-9 pl-3 py-2 text-xs font-bold text-white placeholder-neutral-500 focus:outline-none focus:border-blue-500 transition"
          />
        </div>
      </div>

      <div className={`flex-1 ${isListMode ? 'p-3 md:p-5' : 'p-0 md:p-4'} max-w-7xl w-full mx-auto`}>
        {(loading && viewMode === 'daily') || (weekLoading && viewMode === 'all-week') ? (
          <div className="flex flex-col items-center justify-center py-24 gap-3">
            <Loader2 className="animate-spin text-blue-500" size={30} />
            <span className="text-xs font-bold text-neutral-400">جاري تحميل الجدول...</span>
          </div>
        ) : viewMode === 'all-week' ? (
          <div className="space-y-6">
            {DAYS.map((day) => {
              const dayItems = allWeekData[day.id] || [];
              const q = searchQuery.trim().toLowerCase();
              const filteredDayItems = !q
                ? dayItems
                : dayItems.filter(
                    (anime: any) =>
                      anime.title?.toLowerCase().includes(q) ||
                      anime.title_english?.toLowerCase().includes(q)
                  );

              if (filteredDayItems.length === 0) return null;

              return (
                <div key={day.id} className="space-y-2.5">
                  <h2 className="text-sm font-black text-white border-r-4 border-blue-500 pr-2 mr-3 md:mr-0">
                    {day.label}
                  </h2>

                  <div className={getLayoutGridClasses(layoutMode)}>
                    {filteredDayItems.map((anime: any, idx: number) =>
                      renderAnimeItem(anime, idx, day.id, day.id)
                    )}
                  </div>
                </div>
              );
            })}

            {(Object.keys(allWeekData).length === 0 ||
              Object.values(allWeekData).flat().length === 0) && (
                <div className="flex flex-col items-center justify-center py-20 px-4 text-center space-y-3">
                  <AlertCircle className={fetchError ? 'text-rose-400' : 'text-neutral-600'} size={34} />
                  <p className="text-neutral-300 text-sm font-black">
                    {fetchError ? 'تعذر جلب جدول الأسبوع' : 'لا توجد بيانات متاحة حالياً'}
                  </p>
                  {fetchError && (
                    <button
                      onClick={handleRefreshSchedule}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black transition cursor-pointer"
                    >
                      <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
                      <span>إعادة المحاولة</span>
                    </button>
                  )}
                </div>
              )}
          </div>
        ) : filteredSchedule.length > 0 ? (
          <div className={getLayoutGridClasses(layoutMode)}>
            {filteredSchedule.map((anime: any, idx: number) =>
              renderAnimeItem(anime, idx, selectedDay, 'daily')
            )}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-24 px-4 text-center text-neutral-500 space-y-3">
            <AlertCircle className={fetchError ? 'text-rose-400' : 'text-neutral-600'} size={34} />
            <h4 className="font-black text-sm text-neutral-300">
              {fetchError ? 'تعذر الاتصال بخادم الجدول' : 'لا توجد نتائج مطابقة'}
            </h4>
            {fetchError && (
              <button
                onClick={handleRefreshSchedule}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black transition cursor-pointer"
              >
                <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
                <span>إعادة المحاولة</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
    </PullToRefresh>
  );
}
