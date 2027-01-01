import React, { useState, useEffect, useMemo } from 'react';
import { motion } from 'motion/react';
import {
  Crown,
  Sparkles,
  Shuffle,
  Star,
  Flame,
  Heart,
  Play,
  Calendar,
  Layers,
  Compass,
  Zap,
  Brain,
  Smile,
  Ghost,
  RefreshCw,
  AlertCircle,
  MessageSquare,
  Plus,
  ArrowRight,
  ChevronLeft,
  HelpCircle,
  Lightbulb,
  BookOpen,
} from 'lucide-react';
import {
  COMMUNITY_CATEGORIES,
  type CommunityPostCategory,
} from '../services/communityService';
import { clientCache } from '../utils/clientCache';
import { getUnifiedWorkTitle } from '../utils/animeTitleCleaner';
import PullToRefresh from '../components/PullToRefresh';
import CommunityFeedSection from '../components/CommunityFeedSection';
import { useAuth } from '../contexts/AuthContext';
import { useAutoHideOnPhoneScroll } from '../hooks/useAutoHideOnPhoneScroll';
import {
  useGlobalLayoutMode,
  LayoutModeToggleButton,
  getLayoutGridClasses,
  getShortTypeCode,
  getArabicSeasonLabel,
  normalizeAnimeStatusAr,
} from '../utils/useViewLayoutMode';

type EliteTab = 'feed' | 'discover' | 'hall_of_fame';

interface CommunityViewProps {
  onAnimeClick?: (id: string) => void;
  onMangaClick?: (id: string) => void;
  onNavigate?: (viewName: string, props?: any) => void;
  onUserClick?: (userId: string) => void;
  onBack?: () => void;
  initialTab?: EliteTab;
  focusCommentId?: string;
  focusPostId?: string;
}

const GENRE_TRANSLATIONS: Record<string, string> = {
  Action: 'أكشن',
  Adventure: 'مغامرات',
  Comedy: 'كوميديا',
  Drama: 'دراما',
  Fantasy: 'فانتازيا',
  Horror: 'رعب',
  Mystery: 'غموض',
  Romance: 'رومانسية',
  'Sci-Fi': 'خيال علمي',
  'Slice of Life': 'شريحة من الحياة',
  Sports: 'رياضة',
  Supernatural: 'خارق للطبيعة',
  Suspense: 'إثارة',
  Psychological: 'نفسي',
  Thriller: 'تشويق',
  Historical: 'تاريخي',
  Mecha: 'ميكا',
  School: 'مدرسي',
};

const MOOD_PRESETS = [
  {
    id: 'adrenaline',
    title: 'أكشن وحماس',
    subtitle: 'معارك ملحمية وقدرات خارقة',
    icon: Flame,
    genreId: '1',
    minScore: '8',
    selectedBg: 'bg-rose-600 text-white border-rose-600',
    iconBg: 'bg-rose-500/15 text-rose-500',
  },
  {
    id: 'mindgames',
    title: 'غموض ونفسي',
    subtitle: 'حبكات ذكية وألغاز مشوّقة',
    icon: Brain,
    genreId: '7',
    minScore: '8',
    selectedBg: 'bg-purple-600 text-white border-purple-600',
    iconBg: 'bg-purple-600/15 text-purple-500',
  },
  {
    id: 'fantasy_worlds',
    title: 'فانتازيا وسحر',
    subtitle: 'عوالم موازية ورحلات أسطورية',
    icon: Sparkles,
    genreId: '10',
    minScore: '7.5',
    selectedBg: 'bg-sky-600 text-white border-sky-600',
    iconBg: 'bg-sky-500/15 text-sky-500',
  },
  {
    id: 'emotional',
    title: 'دراما ومشاعر',
    subtitle: 'قصص إنسانية مؤثرة لا تُنسى',
    icon: Heart,
    genreId: '8',
    minScore: '8',
    selectedBg: 'bg-pink-600 text-white border-pink-600',
    iconBg: 'bg-pink-500/15 text-pink-500',
  },
  {
    id: 'laughter',
    title: 'كوميديا خفيفة',
    subtitle: 'مواقف طريفة لتغيير المزاج',
    icon: Smile,
    genreId: '4',
    minScore: '7.5',
    selectedBg: 'bg-amber-600 text-white border-amber-600',
    iconBg: 'bg-amber-500/15 text-amber-500',
  },
  {
    id: 'supernatural',
    title: 'خوارق وأسرار',
    subtitle: 'أرواح ولعنات وقوى غامضة',
    icon: Ghost,
    genreId: '37',
    minScore: '7.5',
    selectedBg: 'bg-emerald-600 text-white border-emerald-600',
    iconBg: 'bg-emerald-500/15 text-emerald-500',
  },
];

export default function CommunityView({
  onAnimeClick,
  onMangaClick,
  onUserClick,
  onBack,
  initialTab,
  focusPostId,
}: CommunityViewProps) {
  const { user, signIn } = useAuth();
  const [layoutMode, cycleLayoutMode] = useGlobalLayoutMode();
  const isListMode = layoutMode === 'list';

  const resolvedInitialTab: EliteTab | null = focusPostId
    ? 'feed'
    : initialTab === 'discover' || initialTab === 'hall_of_fame' || initialTab === 'feed'
      ? initialTab
      : null;

  const [activeTab, setActiveTab] = useState<EliteTab | null>(resolvedInitialTab);
  const [selectedFeedCategory, setSelectedFeedCategory] = useState<CommunityPostCategory | 'all'>('all');
  useEffect(() => {
    if (focusPostId) {
      setSelectedFeedCategory('all');
      setActiveTab('feed');
    } else if (initialTab === 'discover' || initialTab === 'hall_of_fame' || initialTab === 'feed') {
      setActiveTab(initialTab);
    }
  }, [focusPostId, initialTab]);
  const [composerOpen, setComposerOpen] = useState(false);
  const [feedRefreshSignal, setFeedRefreshSignal] = useState(0);

  const {
    anchorRef: communityHeaderRef,
    isAutoHideActive: autoHideCommunityHeader,
    isVisible: showCommunityHeader,
  } = useAutoHideOnPhoneScroll<HTMLDivElement>({ resetKey: activeTab || 'hub' });

  // Discover state
  const [selectedMood, setSelectedMood] = useState<string>('adrenaline');
  const [moodAnimeList, setMoodAnimeList] = useState<any[]>([]);
  const [loadingMood, setLoadingMood] = useState<boolean>(false);
  const [spotlightAnime, setSpotlightAnime] = useState<any | null>(null);
  const [spinningRoulette, setSpinningRoulette] = useState<boolean>(false);

  // Hall of Fame state
  const [fameFilter, setFameFilter] = useState<'score' | 'popularity' | 'airing'>('score');
  const [fameAnimeList, setFameAnimeList] = useState<any[]>([]);
  const [loadingFame, setLoadingFame] = useState<boolean>(false);

  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [tabError, setTabError] = useState<boolean>(false);

  const loadMoodTab = async (forceBypass = false) => {
    const preset = MOOD_PRESETS.find((m) => m.id === selectedMood) || MOOD_PRESETS[0];
    const cacheKey = `client_elite_mood_v2_${preset.id}`;
    setTabError(false);

    if (!forceBypass) {
      const cached = clientCache.get<any[]>(cacheKey);
      if (cached && cached.length > 0) {
        setMoodAnimeList(cached);
        setSpotlightAnime((curr: any) =>
          curr && cached.some((a) => a._id === curr._id)
            ? curr
            : cached[Math.floor(Math.random() * cached.length)],
        );
        setLoadingMood(false);
        return;
      }
    }

    if (forceBypass) setRefreshing(true);
    else setLoadingMood(true);

    try {
      const ts = forceBypass ? `&bypass=true&_t=${Date.now()}` : '';
      const res = await fetch(
        `/api/anime/search?genres=${preset.genreId}&min_score=${preset.minScore}&order_by=score&sort=desc&page=1${ts}`,
        forceBypass ? { cache: 'no-store' } : undefined,
      ).then((r) => r.json());
      if (res.success && Array.isArray(res.data) && res.data.length > 0) {
        clientCache.set(cacheKey, res.data, 2 * 60 * 60 * 1000);
        setMoodAnimeList(res.data);
        setSpotlightAnime(res.data[Math.floor(Math.random() * res.data.length)]);
      } else if (moodAnimeList.length === 0) {
        setTabError(true);
      }
    } catch (err) {
      console.error('Mood fetch error:', err);
      if (moodAnimeList.length === 0) setTabError(true);
    } finally {
      setLoadingMood(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (activeTab !== 'discover') return;
    void loadMoodTab(false);
  }, [selectedMood, activeTab]);

  const handleSpinRandomPick = () => {
    if (moodAnimeList.length === 0) return;
    setSpinningRoulette(true);
    setTimeout(() => {
      const candidates = moodAnimeList.filter((a) => a._id !== spotlightAnime?._id);
      const pool = candidates.length > 0 ? candidates : moodAnimeList;
      setSpotlightAnime(pool[Math.floor(Math.random() * pool.length)]);
      setSpinningRoulette(false);
    }, 320);
  };

  const loadHallOfFameTab = async (forceBypass = false) => {
    const cacheKey = `client_elite_fame_v2_${fameFilter}`;
    setTabError(false);

    if (!forceBypass) {
      const cached = clientCache.get<any[]>(cacheKey);
      if (cached && cached.length > 0) {
        setFameAnimeList(cached);
        setLoadingFame(false);
        return;
      }
    }

    if (forceBypass) setRefreshing(true);
    else setLoadingFame(true);

    let url = `/api/anime/search?order_by=score&sort=desc&page=1`;
    if (fameFilter === 'popularity') {
      url = `/api/anime/search?order_by=popularity&sort=asc&page=1`;
    } else if (fameFilter === 'airing') {
      url = `/api/anime/search?status=airing&order_by=score&sort=desc&page=1`;
    }
    if (forceBypass) url += `&bypass=true&_t=${Date.now()}`;

    try {
      const res = await fetch(url, forceBypass ? { cache: 'no-store' } : undefined).then((r) =>
        r.json(),
      );
      if (res.success && Array.isArray(res.data) && res.data.length > 0) {
        clientCache.set(cacheKey, res.data, 2 * 60 * 60 * 1000);
        setFameAnimeList(res.data);
      } else if (fameAnimeList.length === 0) {
        setTabError(true);
      }
    } catch (err) {
      console.error('Hall of fame error:', err);
      if (fameAnimeList.length === 0) setTabError(true);
    } finally {
      setLoadingFame(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (activeTab !== 'hall_of_fame') return;
    void loadHallOfFameTab(false);
  }, [activeTab, fameFilter]);

  const handleRefreshActiveTab = async () => {
    if (!activeTab) return;
    if (activeTab === 'feed') {
      setFeedRefreshSignal((s) => s + 1);
      return;
    }
    if (activeTab === 'discover') await loadMoodTab(true);
    else await loadHallOfFameTab(true);
  };

  const activeMoodPreset = useMemo(
    () => MOOD_PRESETS.find((m) => m.id === selectedMood) || MOOD_PRESETS[0],
    [selectedMood],
  );

  const renderAnimeCard = (anime: any, idx: number, showRankBadge = false) => {
    const cleanTitle = getUnifiedWorkTitle(anime, 'Anime');
    const typeCode = getShortTypeCode(anime.type);
    const ratingVal =
      anime.rating && Number(anime.rating) > 0 ? Number(anime.rating).toFixed(1) : '';
    const seasonLabel = getArabicSeasonLabel(anime.season, anime.releaseYear || anime.year);
    const statusInfo = normalizeAnimeStatusAr(anime.status);
    const rankNum = idx + 1;

    const getRankBadgeStyle = (rank: number) => {
      if (rank === 1) return 'bg-amber-400 text-black';
      if (rank === 2) return 'bg-slate-200 text-black';
      if (rank === 3) return 'bg-amber-700 text-white';
      return 'bg-black/80 text-white';
    };

    if (isListMode) {
      return (
        <div
          key={`${anime._id}-${idx}`}
          onClick={() => onAnimeClick?.(String(anime._id))}
          className="cursor-pointer group flex items-stretch py-3 px-2 border-b border-white/10 hover:bg-white/[0.03] transition-colors gap-3"
        >
          <div className="w-24 sm:w-28 aspect-[2/3] rounded-xl shrink-0 relative overflow-hidden bg-neutral-900">
            <img
              src={anime.posterUrl}
              alt={cleanTitle}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              loading="lazy"
              referrerPolicy="no-referrer"
            />
            {showRankBadge && (
              <span
                className={`absolute top-1.5 right-1.5 min-w-[24px] h-6 px-1.5 rounded-lg text-[10px] font-black flex items-center justify-center ${getRankBadgeStyle(rankNum)}`}
              >
                #{rankNum}
              </span>
            )}
          </div>
          <div className="flex-1 min-w-0 p-3 flex flex-col justify-between text-right gap-2">
            <h3
              className="text-sm sm:text-base font-black text-white group-hover:text-purple-500 transition-colors line-clamp-2 leading-snug"
              dir="auto"
            >
              {cleanTitle}
            </h3>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="bg-purple-600/15 text-purple-500 text-[10px] font-black px-2 py-0.5 rounded-md">
                {typeCode}
              </span>
              {ratingVal && (
                <span className="bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[10px] font-black px-2 py-0.5 rounded-md flex items-center gap-1">
                  <Star size={10} className="fill-current" />
                  {ratingVal}
                </span>
              )}
              {seasonLabel && (
                <span className="bg-app-surface-2 text-neutral-300 text-[10px] font-bold px-2 py-0.5 rounded-md flex items-center gap-1">
                  <Calendar size={10} className="text-sky-500" />
                  {seasonLabel}
                </span>
              )}
              {anime.episodesCount ? (
                <span className="bg-sky-500/15 text-sky-600 dark:text-sky-400 text-[10px] font-bold px-2 py-0.5 rounded-md flex items-center gap-1">
                  <Layers size={10} />
                  {anime.episodesCount} حلقة
                </span>
              ) : null}
              {statusInfo && (
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${statusInfo.colorClass}`}>
                  {statusInfo.label}
                </span>
              )}
            </div>

            {anime.genres && anime.genres.length > 0 && (
              <div className="flex flex-wrap items-center gap-1">
                {anime.genres.slice(0, 3).map((g: string, gi: number) => (
                  <span
                    key={gi}
                    className="text-[10px] font-bold text-neutral-300 bg-app-surface-2 px-2 py-0.5 rounded"
                  >
                    {GENRE_TRANSLATIONS[g] || g}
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
        key={`${anime._id}-${idx}`}
        onClick={() => onAnimeClick?.(String(anime._id))}
        className="theme-keep-dark cursor-pointer group relative aspect-[2/3] w-full bg-neutral-900 border-[0.5px] border-black/40 overflow-hidden"
      >
        <img
          src={anime.posterUrl}
          alt={cleanTitle}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          loading="lazy"
          referrerPolicy="no-referrer"
        />

        <div
          className="absolute top-1.5 inset-x-1.5 flex items-center justify-between pointer-events-none"
          dir="ltr"
        >
          <div className="flex items-center gap-1">
            {showRankBadge && (
              <span
                className={`px-1.5 py-0.5 rounded text-[9px] font-black leading-none ${getRankBadgeStyle(rankNum)}`}
              >
                #{rankNum}
              </span>
            )}
            <span className="bg-black/85 text-white text-[9px] font-black px-1.5 py-0.5 rounded uppercase tracking-wider leading-none">
              {typeCode}
            </span>
          </div>
          {ratingVal && (
            <span className="bg-black/85 text-amber-400 text-[9px] font-black px-1.5 py-0.5 rounded flex items-center gap-0.5 leading-none">
              ★ {ratingVal}
            </span>
          )}
        </div>

        <div
          className="absolute inset-x-0 bottom-0 pt-7 pb-2 px-2 bg-gradient-to-t from-black/90 via-black/55 to-transparent text-center"
          style={{ textShadow: '0 2px 6px rgba(0,0,0,0.98)' }}
        >
          <h3
            className="text-[11px] sm:text-xs font-black text-white line-clamp-2 leading-tight group-hover:text-purple-300 transition-colors"
            dir="auto"
          >
            {cleanTitle}
          </h3>
        </div>
      </div>
    );
  };

  return (
    <PullToRefresh onRefresh={handleRefreshActiveTab}>
      <div className="min-h-screen bg-app-canvas text-white font-sans pb-28 select-none" dir="rtl">
        {/* الشريط العلوي النظيف والموحد لجميع الثيمات */}
        <div
          ref={communityHeaderRef}
          style={{ paddingTop: 'var(--cutout-header-top, var(--safe-top, 0px))' }}
          className={`sticky top-0 z-30 bg-app-canvas/90 backdrop-blur-md border-b border-white/10 px-4 pb-2.5 ${
            autoHideCommunityHeader && activeTab !== null
              ? `transition-[transform,opacity] duration-200 will-change-transform ${
                  showCommunityHeader
                    ? 'translate-y-0 opacity-100 pointer-events-auto'
                    : '-translate-y-full opacity-0 pointer-events-none'
                }`
              : ''
          }`}
        >
          <div className="max-w-7xl mx-auto pt-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                {(activeTab !== null || onBack) && (
                  <button
                    type="button"
                    onClick={() => {
                      if (activeTab !== null) setActiveTab(null);
                      else onBack?.();
                    }}
                    aria-label="رجوع"
                    className="w-10 h-10 rounded-xl bg-app-surface-2 hover:bg-purple-600/15 flex items-center justify-center text-white transition cursor-pointer shrink-0"
                  >
                    <ArrowRight size={18} />
                  </button>
                )}
                <div className="w-9 h-9 rounded-xl bg-amber-500/15 flex items-center justify-center text-amber-500 shrink-0">
                  {activeTab === 'feed' ? (
                    <MessageSquare size={18} />
                  ) : activeTab === 'discover' ? (
                    <Compass size={18} />
                  ) : (
                    <Crown size={18} />
                  )}
                </div>
                <h1 className="text-base md:text-lg font-black tracking-tight text-white truncate">
                  {activeTab === 'feed'
                    ? 'المجتمع'
                    : activeTab === 'discover'
                      ? 'اكتشاف'
                      : activeTab === 'hall_of_fame'
                        ? 'الأساطير'
                        : 'النخبة'}
                </h1>
              </div>

              {activeTab === 'feed' ? (
                <button
                  type="button"
                  onClick={() => {
                    if (!user) void signIn('login');
                    else setComposerOpen(true);
                  }}
                  className="min-h-[40px] px-3.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-black flex items-center gap-1.5 shadow-sm transition cursor-pointer active:scale-95"
                >
                  <Plus size={15} />
                  <span>منشور</span>
                </button>
              ) : activeTab === 'discover' || activeTab === 'hall_of_fame' ? (
                <LayoutModeToggleButton mode={layoutMode} onToggle={cycleLayoutMode} />
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (!user) void signIn('login');
                    else {
                      setSelectedFeedCategory('all');
                      setActiveTab('feed');
                      setComposerOpen(true);
                    }
                  }}
                  className="min-h-[40px] px-3.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-black flex items-center gap-1.5 shadow-sm transition cursor-pointer active:scale-95"
                >
                  <Plus size={15} />
                  <span>منشور</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* محتوى الشاشة الرئيسية للنخبة (أزرار وأطر للاختيار) أو القسم المفتوح */}
        <div className="max-w-7xl mx-auto">
          {activeTab === null && (
            <div className="p-4 space-y-6 max-w-3xl mx-auto">
              {/* الأقسام الرئيسية */}
              <div className="space-y-2.5">
                <h2 className="text-xs font-black text-neutral-400 px-1">الأقسام الرئيسية</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFeedCategory('all');
                      setActiveTab('feed');
                    }}
                    className="p-4 rounded-2xl bg-app-surface border border-white/10 hover:border-purple-500/50 text-right flex flex-col justify-between gap-4 transition active:scale-[0.99] cursor-pointer"
                  >
                    <div className="flex items-center justify-between">
                      <div className="w-11 h-11 rounded-xl bg-purple-600/15 text-purple-400 flex items-center justify-center">
                        <MessageSquare size={22} />
                      </div>
                      <ChevronLeft size={16} className="text-neutral-500" />
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-sm font-black text-white">المجتمع العام</h3>
                      <p className="text-[11px] font-bold text-neutral-400 leading-snug">
                        جميع المنشورات والتفاعلات والتصويتات اليومية
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('discover')}
                    className="p-4 rounded-2xl bg-app-surface border border-white/10 hover:border-sky-500/50 text-right flex flex-col justify-between gap-4 transition active:scale-[0.99] cursor-pointer"
                  >
                    <div className="flex items-center justify-between">
                      <div className="w-11 h-11 rounded-xl bg-sky-500/15 text-sky-400 flex items-center justify-center">
                        <Compass size={22} />
                      </div>
                      <ChevronLeft size={16} className="text-neutral-500" />
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-sm font-black text-white">اكتشاف</h3>
                      <p className="text-[11px] font-bold text-neutral-400 leading-snug">
                        ترشيحات ذكية حسب مزاجك واقتراح عشوائي فوري
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('hall_of_fame')}
                    className="p-4 rounded-2xl bg-app-surface border border-white/10 hover:border-amber-500/50 text-right flex flex-col justify-between gap-4 transition active:scale-[0.99] cursor-pointer"
                  >
                    <div className="flex items-center justify-between">
                      <div className="w-11 h-11 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center">
                        <Crown size={22} />
                      </div>
                      <ChevronLeft size={16} className="text-neutral-500" />
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-sm font-black text-white">الأساطير</h3>
                      <p className="text-[11px] font-bold text-neutral-400 leading-snug">
                        الأعلى تقييماً والأكثر شعبية والأعمال المستمرة
                      </p>
                    </div>
                  </button>
                </div>
              </div>

              {/* مجموعات المجتمع (دخول مباشر للتصنيف المطلوب) */}
              <div className="space-y-2.5">
                <h2 className="text-xs font-black text-neutral-400 px-1">مجموعات المجتمع</h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {COMMUNITY_CATEGORIES.map((cat) => {
                    const iconMeta =
                      cat.id === 'discussion'
                        ? { Icon: MessageSquare, cls: 'bg-purple-600/15 text-purple-400', desc: 'حوارات الحلقات والأعمال' }
                        : cat.id === 'review'
                          ? { Icon: BookOpen, cls: 'bg-sky-500/15 text-sky-400', desc: 'انطباعات وتقييمات مفصلة' }
                          : cat.id === 'recommendation'
                            ? { Icon: Sparkles, cls: 'bg-emerald-500/15 text-emerald-400', desc: 'اقترح عملاً يستحق المشاهدة' }
                            : cat.id === 'question'
                              ? { Icon: HelpCircle, cls: 'bg-amber-500/15 text-amber-400', desc: 'استفسارات وتوصيات الأعضاء' }
                              : { Icon: Lightbulb, cls: 'bg-rose-500/15 text-rose-400', desc: 'تحليلات وتوقعات الأحداث' };
                    const Icon = iconMeta.Icon;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          setSelectedFeedCategory(cat.id);
                          setActiveTab('feed');
                        }}
                        className="p-3.5 rounded-2xl bg-app-surface border border-white/10 hover:border-purple-500/40 text-right flex flex-col gap-2.5 transition active:scale-[0.99] cursor-pointer"
                      >
                        <div className="flex items-center justify-between w-full">
                          <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${iconMeta.cls}`}>
                            <Icon size={17} />
                          </div>
                          <ChevronLeft size={15} className="text-neutral-500" />
                        </div>
                        <div className="space-y-0.5">
                          <h3 className="text-xs sm:text-sm font-black text-white">{cat.label}</h3>
                          <p className="text-[10px] font-bold text-neutral-400 leading-snug line-clamp-2">
                            {iconMeta.desc}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'feed' && (
            <CommunityFeedSection
              composerOpen={composerOpen}
              onComposerOpenChange={setComposerOpen}
              refreshSignal={feedRefreshSignal}
              focusPostId={focusPostId}
              initialCategory={selectedFeedCategory}
              onAnimeClick={onAnimeClick}
              onMangaClick={onMangaClick}
              onUserClick={onUserClick}
            />
          )}

          {activeTab === 'discover' && (
            <div className="space-y-4">
              {/* بطاقات المزاج — نصوص واضحة وغير مقتصة في كل الثيمات */}
              <div className="px-3 pt-3 md:px-4">
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                  {MOOD_PRESETS.map((mood) => {
                    const Icon = mood.icon;
                    const isSelected = selectedMood === mood.id;
                    return (
                      <button
                        key={mood.id}
                        type="button"
                        onClick={() => setSelectedMood(mood.id)}
                        className={`min-h-[98px] p-3 rounded-2xl border text-right transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                          isSelected
                            ? `${mood.selectedBg} shadow-md`
                            : 'bg-app-surface border-white/10 text-white hover:border-purple-500/40'
                        }`}
                      >
                        <div className="flex items-center justify-between w-full">
                          <div
                            className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                              isSelected ? 'bg-white/20 text-white' : mood.iconBg
                            }`}
                          >
                            <Icon size={16} />
                          </div>
                        </div>
                        <div className="space-y-0.5">
                          <h3
                            className={`text-xs font-black leading-snug ${
                              isSelected ? 'text-white' : 'text-white'
                            }`}
                          >
                            {mood.title}
                          </h3>
                          <p
                            className={`text-[10px] leading-snug line-clamp-2 ${
                              isSelected ? 'text-white/90' : 'text-neutral-400'
                            }`}
                          >
                            {mood.subtitle}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* بطاقة الاقتراح الفوري — متكيفة تلقائياً مع الوضع الفاتح والداكن و AMOLED */}
              {spotlightAnime && (
                <div className="px-3 md:px-4">
                  <motion.div
                    key={spotlightAnime._id}
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="relative py-2 border-b border-white/10"
                  >
                    <div className="relative z-10 flex items-stretch gap-3 p-3 sm:p-4">
                      <div
                        onClick={() => onAnimeClick?.(String(spotlightAnime._id))}
                        className="w-24 sm:w-28 aspect-[2/3] rounded-xl overflow-hidden shrink-0 shadow-md cursor-pointer group bg-neutral-900"
                      >
                        <img
                          src={spotlightAnime.posterUrl}
                          alt={spotlightAnime.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                          referrerPolicy="no-referrer"
                        />
                      </div>

                      <div className="flex-1 min-w-0 flex flex-col justify-between text-right gap-2">
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-lg bg-purple-600/15 text-purple-500">
                              <Zap size={11} className="fill-current" />
                              اقتراح لمزاجك
                            </span>

                            <button
                              type="button"
                              onClick={handleSpinRandomPick}
                              disabled={spinningRoulette}
                              className="inline-flex items-center gap-1 text-[11px] font-black px-2.5 py-1 rounded-xl bg-app-surface-2 hover:bg-purple-600/15 text-white transition cursor-pointer active:scale-95"
                            >
                              <Shuffle
                                size={12}
                                className={
                                  spinningRoulette
                                    ? 'animate-spin text-purple-500'
                                    : 'text-purple-500'
                                }
                              />
                              <span>غيره</span>
                            </button>
                          </div>

                          <h2
                            onClick={() => onAnimeClick?.(String(spotlightAnime._id))}
                            className="text-sm sm:text-base font-black text-white hover:text-purple-500 transition cursor-pointer line-clamp-2 leading-snug"
                            dir="auto"
                          >
                            {getUnifiedWorkTitle(spotlightAnime, 'Anime')}
                          </h2>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="bg-purple-600/15 text-purple-500 text-[10px] font-black px-2 py-0.5 rounded">
                              {getShortTypeCode(spotlightAnime.type)}
                            </span>
                            {spotlightAnime.rating > 0 && (
                              <span className="bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[10px] font-black px-2 py-0.5 rounded flex items-center gap-1">
                                <Star size={10} className="fill-current" />
                                {Number(spotlightAnime.rating).toFixed(1)}
                              </span>
                            )}
                            {getArabicSeasonLabel(
                              spotlightAnime.season,
                              spotlightAnime.releaseYear || spotlightAnime.year,
                            ) && (
                              <span className="bg-app-surface-2 text-neutral-300 text-[10px] font-bold px-2 py-0.5 rounded">
                                {getArabicSeasonLabel(
                                  spotlightAnime.season,
                                  spotlightAnime.releaseYear || spotlightAnime.year,
                                )}
                              </span>
                            )}
                            {spotlightAnime.episodesCount && (
                              <span className="bg-sky-500/15 text-sky-600 dark:text-sky-400 text-[10px] font-bold px-2 py-0.5 rounded">
                                {spotlightAnime.episodesCount} حلقة
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex flex-wrap gap-1">
                            {(spotlightAnime.genres || []).slice(0, 3).map((g: string, i: number) => (
                              <span
                                key={i}
                                className="text-[10px] font-bold text-neutral-300 bg-app-surface-2 px-2 py-0.5 rounded"
                              >
                                {GENRE_TRANSLATIONS[g] || g}
                              </span>
                            ))}
                          </div>

                          <button
                            type="button"
                            onClick={() => onAnimeClick?.(String(spotlightAnime._id))}
                            className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-black flex items-center gap-1.5 shadow-sm cursor-pointer shrink-0 active:scale-95 transition"
                          >
                            <Play size={12} className="fill-current" />
                            <span>مشاهدة</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                </div>
              )}

              {/* قائمة أنميات المزاج المختار */}
              <div className={isListMode ? 'p-3 md:p-4' : 'p-0 md:p-4'}>
                <div className="flex items-center justify-between px-3 mb-2">
                  <div className="flex items-center gap-2">
                    <Sparkles size={15} className="text-purple-500" />
                    <h3 className="text-xs sm:text-sm font-black text-white">
                      أفضل اختيارات: {activeMoodPreset.title}
                    </h3>
                  </div>
                  <span className="text-[11px] font-bold text-neutral-400">
                    {moodAnimeList.length} عمل
                  </span>
                </div>

                {loadingMood ? (
                  <div className={getLayoutGridClasses(layoutMode)}>
                    {[...Array(12)].map((_, i) => (
                      <div
                        key={i}
                        className={
                          isListMode
                            ? 'h-32 bg-app-surface rounded-2xl animate-pulse'
                            : 'aspect-[2/3] bg-app-surface animate-pulse border-[0.5px] border-black/20'
                        }
                      />
                    ))}
                  </div>
                ) : moodAnimeList.length === 0 ? (
                  <div className="text-center py-14 px-4 space-y-3">
                    <AlertCircle
                      className={`mx-auto ${tabError ? 'text-rose-500' : 'text-neutral-400'}`}
                      size={34}
                    />
                    <p className="text-xs font-bold text-neutral-300">
                      {tabError ? 'تعذر تحميل ترشيحات المزاج حالياً' : 'لا توجد ترشيحات حالياً'}
                    </p>
                    {tabError && (
                      <button
                        type="button"
                        onClick={() => void handleRefreshActiveTab()}
                        disabled={refreshing}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-black transition cursor-pointer"
                      >
                        <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
                        <span>إعادة المحاولة</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <div className={getLayoutGridClasses(layoutMode)}>
                    {moodAnimeList.map((anime, idx) => renderAnimeCard(anime, idx, false))}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'hall_of_fame' && (
            <div className="space-y-3">
              <div className="px-3 pt-3 md:px-4">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {(
                    [
                      { id: 'score', label: 'الأعلى تقييماً', icon: Crown },
                      { id: 'popularity', label: 'الأكثر شعبية', icon: Flame },
                      { id: 'airing', label: 'المستمر حالياً', icon: Zap },
                    ] as const
                  ).map((f) => {
                    const Icon = f.icon;
                    const active = fameFilter === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setFameFilter(f.id)}
                        className={`min-h-[38px] px-3.5 rounded-xl text-xs font-black flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-amber-600 text-white shadow-sm'
                            : 'bg-app-surface text-neutral-300 hover:text-white border border-white/10'
                        }`}
                      >
                        <Icon size={13} />
                        <span>{f.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className={isListMode ? 'p-3 md:p-4' : 'p-0 md:p-4'}>
                {loadingFame ? (
                  <div className={getLayoutGridClasses(layoutMode)}>
                    {[...Array(15)].map((_, i) => (
                      <div
                        key={i}
                        className={
                          isListMode
                            ? 'h-32 bg-app-surface rounded-2xl animate-pulse'
                            : 'aspect-[2/3] bg-app-surface animate-pulse border-[0.5px] border-black/20'
                        }
                      />
                    ))}
                  </div>
                ) : fameAnimeList.length === 0 ? (
                  <div className="text-center py-14 px-4 space-y-3">
                    <AlertCircle
                      className={`mx-auto ${tabError ? 'text-rose-500' : 'text-neutral-400'}`}
                      size={34}
                    />
                    <p className="text-xs font-bold text-neutral-300">
                      {tabError ? 'تعذر تحميل قائمة الأساطير حالياً' : 'لا توجد بيانات متاحة حالياً'}
                    </p>
                    {tabError && (
                      <button
                        type="button"
                        onClick={() => void handleRefreshActiveTab()}
                        disabled={refreshing}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-black transition cursor-pointer"
                      >
                        <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
                        <span>إعادة المحاولة</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <div className={getLayoutGridClasses(layoutMode)}>
                    {fameAnimeList.map((anime, idx) => renderAnimeCard(anime, idx, true))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </PullToRefresh>
  );
}
