import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Users,
  Search,
  SlidersHorizontal,
  Check,
  X,
  Heart,
  Mic,
  ShoppingBag,
  ArrowRight,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { clientCache } from '../utils/clientCache';
import { getUnifiedWorkTitle } from '../utils/animeTitleCleaner';
import PullToRefresh from '../components/PullToRefresh';
import ContainedArtwork from '../components/ContainedArtwork';
import ViewportPortal from '../components/ViewportPortal';
import { useAutoHideOnPhoneScroll } from '../hooks/useAutoHideOnPhoneScroll';
import { matchCharacterStoreItems } from '../components/CharacterDetailsModal';
import { getAllKnownStoreItems, useStoreCatalog } from '../services/storeCatalogService';
import {
  useGlobalLayoutMode,
  LayoutModeToggleButton,
  getLayoutGridClasses,
} from '../utils/useViewLayoutMode';

interface CharactersViewProps {
  onBack?: () => void;
  onAnimeClick?: (id: string) => void;
  onMangaClick?: (id: string) => void;
  onNavigate?: (viewName: string, props?: any) => void;
}

const CHAR_FILTER_OPTIONS = [
  { id: 'all' as const, label: 'الأكثر شعبية' },
  { id: 'manga' as const, label: 'شخصيات المانجا' },
  { id: 'main' as const, label: 'أبطال رئيسيون' },
];

export default function CharactersView({
  onBack,
  onNavigate,
}: CharactersViewProps) {
  const [layoutMode, cycleLayoutMode] = useGlobalLayoutMode();
  const isListMode = layoutMode === 'list';
  const { customItems } = useStoreCatalog();
  const allStoreItems = useMemo(() => getAllKnownStoreItems(), [customItems]);

  const [charactersList, setCharactersList] = useState<any[]>([]);
  const [loadingCharacters, setLoadingCharacters] = useState<boolean>(true);
  const [loadingMoreChars, setLoadingMoreChars] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [tabError, setTabError] = useState<boolean>(false);
  const [charPage, setCharPage] = useState<number>(1);
  const [hasMoreChars, setHasMoreChars] = useState<boolean>(false);
  const [charFilter, setCharFilter] = useState<'all' | 'manga' | 'main'>('all');
  const [filterOpen, setFilterOpen] = useState<boolean>(false);
  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [characterSearch, setCharacterSearch] = useState<string>('');
  const [debouncedCharSearch, setDebouncedCharSearch] = useState<string>('');
  const charsLoadMoreRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const {
    anchorRef: headerRef,
    isAutoHideActive: autoHideHeader,
    isVisible: showHeader,
  } = useAutoHideOnPhoneScroll<HTMLDivElement>({
    resetKey: charFilter,
    forceVisible: searchOpen || filterOpen,
  });

  useEffect(() => {
    if (searchOpen) {
      const t = window.setTimeout(() => searchInputRef.current?.focus(), 60);
      return () => window.clearTimeout(t);
    }
  }, [searchOpen]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedCharSearch(characterSearch.trim());
    }, 380);
    return () => clearTimeout(timer);
  }, [characterSearch]);

  const loadCharacters = async (forceBypass = false, targetPage = 1, append = false) => {
    const cacheKey = `client_elite_chars_v4_${charFilter}_${debouncedCharSearch || 'all'}_p${targetPage}`;
    setTabError(false);

    if (!forceBypass && !append && targetPage === 1) {
      const cached = clientCache.get<{ items: any[]; hasNextPage: boolean }>(cacheKey);
      if (cached && Array.isArray(cached.items) && cached.items.length > 0) {
        setCharactersList(cached.items);
        setCharPage(1);
        setHasMoreChars(Boolean(cached.hasNextPage));
        setLoadingCharacters(false);
        return;
      }
    }

    if (append) setLoadingMoreChars(true);
    else if (forceBypass) setRefreshing(true);
    else setLoadingCharacters(true);

    const qs = new URLSearchParams();
    qs.set('page', String(targetPage));
    qs.set('filter', charFilter);
    if (debouncedCharSearch) qs.set('q', debouncedCharSearch);
    if (forceBypass) {
      qs.set('bypass', 'true');
      qs.set('_t', String(Date.now()));
    }

    try {
      const res = await fetch(
        `/api/anime/characters?${qs.toString()}`,
        forceBypass ? { cache: 'no-store' } : undefined,
      ).then((r) => r.json());

      if (res.success && Array.isArray(res.data)) {
        const nextItems = res.data;
        const hasNext =
          typeof res.hasNextPage === 'boolean' ? res.hasNextPage : nextItems.length >= 24;
        if (nextItems.length > 0 && targetPage === 1 && !append) {
          clientCache.set(cacheKey, { items: nextItems, hasNextPage: hasNext }, 2 * 60 * 60 * 1000);
        }
        setCharPage(targetPage);
        setHasMoreChars(hasNext);
        setCharactersList((prev) => {
          if (!append) return nextItems;
          const seen = new Set(prev.map((c) => String(c.id)));
          return [...prev, ...nextItems.filter((c: any) => !seen.has(String(c.id)))];
        });
        if (!append && nextItems.length === 0 && !debouncedCharSearch) {
          setTabError(true);
        }
      } else if (!append && charactersList.length === 0) {
        setTabError(true);
      }
    } catch (err) {
      console.error('Characters fetch error:', err);
      if (!append && charactersList.length === 0) setTabError(true);
    } finally {
      setLoadingCharacters(false);
      setLoadingMoreChars(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    setCharPage(1);
    void loadCharacters(false, 1, false);
  }, [debouncedCharSearch, charFilter]);

  useEffect(() => {
    if (!hasMoreChars || loadingCharacters || loadingMoreChars) return;
    const el = charsLoadMoreRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          void loadCharacters(false, charPage + 1, true);
        }
      },
      { rootMargin: '360px 0px' },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [hasMoreChars, loadingCharacters, loadingMoreChars, charPage, debouncedCharSearch, charFilter]);

  const openCharacterScreen = (char: any) => {
    onNavigate?.('character_details', { character: char });
  };

  const closeSearchMode = () => {
    setSearchOpen(false);
    setCharacterSearch('');
  };

  const activeFilterLabel =
    CHAR_FILTER_OPTIONS.find((opt) => opt.id === charFilter)?.label || 'تصفية';

  return (
    <PullToRefresh onRefresh={() => loadCharacters(true, 1, false)}>
      <div className="min-h-screen bg-app-canvas text-white font-sans pb-28 select-none" dir="rtl">
        <div
          ref={headerRef}
          style={{ paddingTop: 'var(--cutout-header-top, var(--safe-top, 0px))' }}
          className={`sticky top-0 z-30 bg-app-canvas/92 backdrop-blur-md border-b border-white/10 px-3 sm:px-4 ${
            autoHideHeader
              ? `transition-[transform,opacity] duration-200 will-change-transform ${
                  showHeader
                    ? 'translate-y-0 opacity-100 pointer-events-auto'
                    : '-translate-y-full opacity-0 pointer-events-none'
                }`
              : ''
          }`}
        >
          <div className="max-w-7xl mx-auto h-14 flex items-center gap-2">
            {searchOpen ? (
              <>
                <button
                  type="button"
                  onClick={closeSearchMode}
                  aria-label="إغلاق البحث"
                  className="w-10 h-10 rounded-xl bg-app-surface-2 hover:bg-purple-600/15 flex items-center justify-center text-white transition cursor-pointer shrink-0"
                >
                  <ArrowRight size={18} />
                </button>
                <div className="relative flex-1 min-w-0">
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={characterSearch}
                    onChange={(e) => setCharacterSearch(e.target.value)}
                    placeholder="ابحث عن شخصية..."
                    className="w-full h-10 bg-app-surface-2 border border-white/10 focus:border-purple-500 rounded-xl pr-3.5 pl-9 text-sm text-white placeholder:text-neutral-400 focus:outline-none transition"
                  />
                  {characterSearch && (
                    <button
                      type="button"
                      onClick={() => setCharacterSearch('')}
                      aria-label="مسح البحث"
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white cursor-pointer"
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  {onBack && (
                    <button
                      type="button"
                      onClick={onBack}
                      aria-label="رجوع"
                      className="w-10 h-10 rounded-xl bg-app-surface-2 hover:bg-purple-600/15 flex items-center justify-center text-white transition cursor-pointer shrink-0"
                    >
                      <ArrowRight size={18} />
                    </button>
                  )}
                  <h1 className="text-base md:text-lg font-black tracking-tight text-white truncate">
                    الشخصيات
                  </h1>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setFilterOpen(true)}
                    aria-label={`تصفية: ${activeFilterLabel}`}
                    className={`h-10 px-3 rounded-xl flex items-center gap-1.5 text-xs font-black transition cursor-pointer border ${
                      charFilter !== 'all'
                        ? 'bg-purple-600 border-purple-600 text-white'
                        : 'bg-app-surface-2 border-white/10 text-neutral-200 hover:border-purple-500/40'
                    }`}
                  >
                    <SlidersHorizontal size={15} />
                    <span>تصفية</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSearchOpen(true)}
                    aria-label="بحث"
                    className="w-10 h-10 rounded-xl bg-app-surface-2 border border-white/10 hover:border-purple-500/40 flex items-center justify-center text-neutral-200 hover:text-white transition cursor-pointer"
                  >
                    <Search size={17} />
                  </button>

                  <LayoutModeToggleButton mode={layoutMode} onToggle={cycleLayoutMode} />
                </div>
              </>
            )}
          </div>
        </div>

        <div className="max-w-7xl mx-auto">
          <div className={isListMode ? 'p-3 md:p-4' : 'p-0 md:p-4'}>
            {loadingCharacters ? (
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
            ) : charactersList.length === 0 ? (
              <div className="text-center py-16 px-4 text-neutral-400 space-y-3">
                <Users size={40} className="mx-auto opacity-50" />
                <p className="text-sm font-bold text-neutral-300">
                  {tabError ? 'تعذر جلب الشخصيات حالياً' : 'لم يتم العثور على شخصيات مطابقة'}
                </p>
                {tabError && (
                  <button
                    type="button"
                    onClick={() => void loadCharacters(true, 1, false)}
                    disabled={refreshing}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-black transition cursor-pointer"
                  >
                    <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
                    <span>إعادة المحاولة</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <div className={getLayoutGridClasses(layoutMode)}>
                  {charactersList.map((char, idx) => {
                    const favCount =
                      char.favorites >= 1000
                        ? `${(char.favorites / 1000).toFixed(1)}K`
                        : String(char.favorites || 0);
                    const hasValidRank = typeof char.rank === 'number' && char.rank > 0;
                    const storeHits = matchCharacterStoreItems(char, allStoreItems);

                    if (isListMode) {
                      return (
                        <div
                          key={`${char.id}-${idx}`}
                          onClick={() => openCharacterScreen(char)}
                          className="cursor-pointer group flex items-stretch py-3 px-2 border-b border-white/10 hover:bg-white/[0.03] transition-colors gap-3"
                        >
                          <div className="theme-keep-dark w-24 sm:w-28 aspect-[2/3] rounded-xl shrink-0 relative overflow-hidden bg-neutral-900">
                            <ContainedArtwork
                              src={char.imageUrl}
                              alt={char.name}
                              loading="lazy"
                              className="w-full h-full"
                              imgClassName="group-hover:scale-105 transition-transform duration-500"
                            />
                            {hasValidRank && (
                              <span className="absolute top-1.5 right-1.5 z-10 bg-black/85 text-amber-400 text-[10px] font-black px-1.5 py-0.5 rounded-md">
                                #{char.rank}
                              </span>
                            )}
                          </div>

                          <div className="flex-1 min-w-0 py-0.5 flex flex-col justify-between text-right gap-1.5">
                            <div>
                              <h3
                                className="text-sm sm:text-base font-black text-white group-hover:text-purple-400 transition-colors line-clamp-2 leading-snug"
                                dir="auto"
                              >
                                {char.name}
                              </h3>
                              {char.nativeName && (
                                <p className="text-[11px] text-neutral-400 font-bold line-clamp-1 mt-0.5">
                                  {char.nativeName}
                                </p>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-bold text-neutral-400">
                              <span className="text-rose-400 inline-flex items-center gap-1 font-black">
                                <Heart size={10} className="fill-current" />
                                {favCount} معجب
                              </span>
                              {char.role && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-purple-400">{char.role}</span>
                                </>
                              )}
                              {char.voiceActor?.name && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="inline-flex items-center gap-1 truncate max-w-[160px]">
                                    <Mic size={10} className="text-sky-400 shrink-0" />
                                    <span className="truncate">{char.voiceActor.name}</span>
                                  </span>
                                </>
                              )}
                              {storeHits.length > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-amber-400 inline-flex items-center gap-1">
                                    <ShoppingBag size={10} />
                                    بالمتجر ({storeHits.length})
                                  </span>
                                </>
                              )}
                            </div>

                            {char.anime?.title && (
                              <div className="pt-1">
                                <span className="text-[11px] font-bold text-neutral-400 line-clamp-1">
                                  العمل:{' '}
                                  <strong className="text-white">
                                    {getUnifiedWorkTitle(char.anime, 'Anime')}
                                  </strong>
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={`${char.id}-${idx}`}
                        onClick={() => openCharacterScreen(char)}
                        className="theme-keep-dark cursor-pointer group relative aspect-[2/3] w-full bg-neutral-900 border-[0.5px] border-white/10 overflow-hidden"
                      >
                        <ContainedArtwork
                          src={char.imageUrl}
                          alt={char.name}
                          loading="lazy"
                          className="w-full h-full"
                          imgClassName="group-hover:scale-105 transition-transform duration-500"
                        />

                        <div
                          className="absolute top-1.5 inset-x-1.5 z-10 flex items-center justify-between pointer-events-none gap-1"
                          dir="ltr"
                        >
                          {hasValidRank ? (
                            <span className="bg-black/85 text-amber-400 text-[9px] font-black px-1.5 py-0.5 rounded leading-none">
                              #{char.rank}
                            </span>
                          ) : (
                            <span />
                          )}
                          <div className="flex items-center gap-1">
                            {storeHits.length > 0 && (
                              <span className="bg-amber-500 text-black text-[9px] font-black p-0.5 rounded leading-none flex items-center">
                                <ShoppingBag size={9} />
                              </span>
                            )}
                            <span className="bg-black/85 text-rose-400 text-[9px] font-black px-1.5 py-0.5 rounded flex items-center gap-0.5 leading-none">
                              ♥ {favCount}
                            </span>
                          </div>
                        </div>

                        <div
                          className="absolute inset-x-0 bottom-0 z-10 pt-8 pb-2 px-2 bg-gradient-to-t from-black/90 via-black/55 to-transparent text-center"
                          style={{ textShadow: '0 2px 6px rgba(0,0,0,0.98)' }}
                        >
                          <h3
                            className="text-[11px] sm:text-xs font-black text-white line-clamp-2 leading-tight group-hover:text-purple-300 transition-colors"
                            dir="auto"
                          >
                            {char.name}
                          </h3>
                          {char.anime?.title && (
                            <p
                              className="text-[9px] font-bold text-neutral-200 line-clamp-1 mt-0.5"
                              dir="auto"
                            >
                              {getUnifiedWorkTitle(char.anime, 'Anime')}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {hasMoreChars && (
                  <div ref={charsLoadMoreRef} className="flex justify-center pt-1 pb-4 px-3">
                    <button
                      type="button"
                      disabled={loadingMoreChars}
                      onClick={() => void loadCharacters(false, charPage + 1, true)}
                      className="min-h-[44px] px-6 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-black flex items-center gap-2 transition cursor-pointer disabled:opacity-50 shadow-sm"
                    >
                      {loadingMoreChars ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <Users size={14} />
                      )}
                      <span>{loadingMoreChars ? 'جاري التحميل...' : 'عرض المزيد من الشخصيات'}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Clean Filter Sheet */}
        {filterOpen && (
          <ViewportPortal>
            <div
              onClick={() => setFilterOpen(false)}
              className="fixed inset-0 z-[120] bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                dir="rtl"
                className="w-full sm:max-w-sm bg-app-surface border-t sm:border border-white/10 rounded-t-3xl sm:rounded-3xl p-4 pb-6 space-y-3 shadow-2xl"
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-black text-white">تصفية الشخصيات</h2>
                  <button
                    type="button"
                    onClick={() => setFilterOpen(false)}
                    aria-label="إغلاق"
                    className="w-8 h-8 rounded-full bg-white/[0.06] flex items-center justify-center text-neutral-300 hover:text-white cursor-pointer"
                  >
                    <X size={16} />
                  </button>
                </div>

                <div className="space-y-1.5">
                  {CHAR_FILTER_OPTIONS.map((opt) => {
                    const active = charFilter === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setCharFilter(opt.id);
                          setFilterOpen(false);
                        }}
                        className={`w-full h-11 px-4 rounded-xl flex items-center justify-between text-xs font-black transition cursor-pointer ${
                          active
                            ? 'bg-purple-600 text-white'
                            : 'bg-app-surface-2 text-neutral-200 hover:bg-purple-600/15'
                        }`}
                      >
                        <span>{opt.label}</span>
                        {active && <Check size={16} />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </ViewportPortal>
        )}
      </div>
    </PullToRefresh>
  );
}
