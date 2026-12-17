import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Bookmark,
  Trash2,
  Plus,
  FolderPlus,
  LogIn,
  ArrowUp,
  ArrowDown,
  Calendar,
  CheckCircle2,
  Star,
  Tv,
  Layers,
  CloudOff,
  AlertCircle,
  BookOpen,
  Pencil,
  Check,
  X,
  Palette,
  LayoutGrid,
  Grid3x3,
  LayoutList,
  SlidersHorizontal,
  Download,
  Upload,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  listService,
  CustomList,
  AnimeEntry,
  MainListStatus,
  isActiveLibraryEntry,
  computeLibraryStats,
  CUSTOM_LIST_COLORS,
  getCustomListColorOption,
} from '../services/listService';
import {
  mangaListService,
  MangaEntry,
  computeMangaStats,
} from '../services/mangaListService';
import { clientCache } from '../utils/clientCache';
import { getUnifiedWorkTitle } from '../utils/animeTitleCleaner';
import { exportLibraryBackupFile, importLibraryBackupJson } from '../services/backupService';
import PullToRefresh from '../components/PullToRefresh';
import { LongPressCopy } from '../components/LongPressCopy';
import { useDeviceDisplay } from '../hooks/useDeviceDisplay';
import { useAutoHideOnPhoneScroll } from '../hooks/useAutoHideOnPhoneScroll';
import { computeCutoutBarGeometry } from '../utils/viewportMetrics';
import {
  useGlobalLayoutMode,
  setSavedLayoutMode,
  type GlobalViewLayoutMode,
  getLayoutGridClasses,
  getShortTypeCode,
  getArabicSeasonLabel,
} from '../utils/useViewLayoutMode';
import { FALLBACK_POSTER_DATA_URL } from '../utils/posterFallback';
import { MediaKindSwitch } from '../components/MediaKindSwitch';
import ContainedArtwork from '../components/ContainedArtwork';

interface MyListsViewProps {
  onAnimeClick: (id: string) => void;
  onMangaClick?: (id: string) => void;
}

interface StatusTheme {
  id: 'all' | MainListStatus;
  label: string;
  dotClass: string;
  activeClass: string;
  inactiveClass: string;
  badgeClass: string;
}

const MAIN_LISTS: StatusTheme[] = [
  {
    id: 'all',
    label: 'الكل',
    dotClass: 'bg-purple-400',
    activeClass: 'bg-purple-600 text-white border-purple-400 shadow-lg shadow-purple-600/25',
    inactiveClass: 'bg-purple-500/10 text-purple-300 border-purple-500/30 hover:bg-purple-500/20',
    badgeClass: 'bg-purple-600/90 text-white border-purple-400/40',
  },
  {
    id: 'watching',
    label: 'أشاهده حالياً',
    dotClass: 'bg-emerald-400',
    activeClass: 'bg-emerald-600 text-white border-emerald-400 shadow-lg shadow-emerald-600/25',
    inactiveClass: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/20',
    badgeClass: 'bg-emerald-600/90 text-white border-emerald-400/40',
  },
  {
    id: 'completed',
    label: 'مكتمل',
    dotClass: 'bg-sky-400',
    activeClass: 'bg-sky-600 text-white border-sky-400 shadow-lg shadow-sky-600/25',
    inactiveClass: 'bg-sky-500/10 text-sky-300 border-sky-500/30 hover:bg-sky-500/20',
    badgeClass: 'bg-sky-600/90 text-white border-sky-400/40',
  },
  {
    id: 'plan_to_watch',
    label: 'أنوي مشاهدته',
    dotClass: 'bg-amber-400',
    activeClass: 'bg-amber-500 text-black border-amber-300 shadow-lg shadow-amber-500/25',
    inactiveClass: 'bg-amber-500/10 text-amber-300 border-amber-500/30 hover:bg-amber-500/20',
    badgeClass: 'bg-amber-500/95 text-black border-amber-300/50',
  },
  {
    id: 'on_hold',
    label: 'مؤجل',
    dotClass: 'bg-orange-400',
    activeClass: 'bg-orange-600 text-white border-orange-400 shadow-lg shadow-orange-600/25',
    inactiveClass: 'bg-orange-500/10 text-orange-300 border-orange-500/30 hover:bg-orange-500/20',
    badgeClass: 'bg-orange-600/90 text-white border-orange-400/40',
  },
  {
    id: 'dropped',
    label: 'ملغي',
    dotClass: 'bg-rose-400',
    activeClass: 'bg-rose-600 text-white border-rose-400 shadow-lg shadow-rose-600/25',
    inactiveClass: 'bg-rose-500/10 text-rose-300 border-rose-500/30 hover:bg-rose-500/20',
    badgeClass: 'bg-rose-600/90 text-white border-rose-400/40',
  },
];

const MANGA_LISTS: StatusTheme[] = [
  MAIN_LISTS[0],
  { ...MAIN_LISTS[1], label: 'أقرأه حالياً' },
  MAIN_LISTS[2],
  { ...MAIN_LISTS[3], label: 'أنوي قراءته' },
  MAIN_LISTS[4],
  MAIN_LISTS[5],
];

export default function MyListsView({ onAnimeClick, onMangaClick }: MyListsViewProps) {
  const { user, signIn, userData } = useAuth();
  const customCacheKey = user?.id ? `client_mylists_custom_${user.id}` : 'client_mylists_custom_guest';
  const entriesCacheKey = user?.id ? `client_mylists_entries_${user.id}` : 'client_mylists_entries_guest';
  const mangaEntriesCacheKey = user?.id ? `client_mylists_manga_${user.id}` : 'client_mylists_manga_guest';

  const [libraryTab, setLibraryTab] = useState<'anime' | 'manga'>('anime');
  const [activeListId, setActiveListId] = useState<string>('all');
  const [customLists, setCustomLists] = useState<CustomList[]>(() => {
    return clientCache.get<CustomList[]>(customCacheKey) || [];
  });
  const [entries, setEntries] = useState<AnimeEntry[]>(() => {
    return clientCache.get<AnimeEntry[]>(entriesCacheKey) || [];
  });
  const [mangaEntries, setMangaEntries] = useState<MangaEntry[]>(() => {
    return clientCache.get<MangaEntry[]>(mangaEntriesCacheKey) || [];
  });
  const [loading, setLoading] = useState(() => {
    return !clientCache.get(entriesCacheKey);
  });
  const [showListEditor, setShowListEditor] = useState(false);
  const [editingListId, setEditingListId] = useState<string | null>(null);
  const [listNameInput, setListNameInput] = useState('');
  const [listColorInput, setListColorInput] = useState<string>(CUSTOM_LIST_COLORS[0].id);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupStatusMsg, setBackupStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const [confirmDeleteListId, setConfirmDeleteListId] = useState<string | null>(null);
  const [savingList, setSavingList] = useState(false);

  const [sortBy, setSortBy] = useState<'date' | 'alpha' | 'score' | 'progress' | 'year'>('date');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [showViewSortMenu, setShowViewSortMenu] = useState(false);
  const viewSortMenuRef = useRef<HTMLDivElement>(null);
  const [layoutMode] = useGlobalLayoutMode();
  const display = useDeviceDisplay();
  const [fetchError, setFetchError] = useState(false);

  useEffect(() => {
    if (!showViewSortMenu) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (viewSortMenuRef.current && !viewSortMenuRef.current.contains(e.target as Node)) {
        setShowViewSortMenu(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowViewSortMenu(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [showViewSortMenu]);

  const isCloudAccount = Boolean(
    user && !user.id.startsWith('otaku_guest_') && user.providerIds?.[0] !== 'custom'
  );

  // Sync local state immediately when switching accounts
  useEffect(() => {
    const cachedCustom = clientCache.get<CustomList[]>(customCacheKey) || [];
    const cachedEntries = clientCache.get<AnimeEntry[]>(entriesCacheKey) || [];
    const cachedManga = clientCache.get<MangaEntry[]>(mangaEntriesCacheKey) || [];
    setCustomLists(cachedCustom);
    setEntries(cachedEntries);
    setMangaEntries(cachedManga);
    setLoading(cachedEntries.length === 0 && Boolean(user));
  }, [customCacheKey, entriesCacheKey, mangaEntriesCacheKey, user]);

  const loadData = useCallback(async (forceRefresh = false) => {
    if (!user) return;
    setFetchError(false);
    try {
      if (forceRefresh && isCloudAccount) {
        await listService.forceCloudSync(user.id).catch(() => {});
      } else if (forceRefresh) {
        listService.invalidateUserCache(user.id);
      }
      if (forceRefresh) {
        mangaListService.invalidateUserCache(user.id);
      }
      const [fetchedCustom, fetchedEntries, fetchedManga] = await Promise.all([
        listService.getCustomLists(user.id),
        listService.getAnimeEntries(user.id),
        mangaListService.getMangaEntries(user.id, forceRefresh).catch(() => []),
      ]);
      const getMillis = (val: any) => {
        if (!val) return 0;
        if (typeof val.toMillis === 'function') return val.toMillis();
        if (typeof val.toDate === 'function') return val.toDate().getTime();
        if (val.seconds !== undefined) return val.seconds * 1000 + (val.nanoseconds || 0) / 1000000;
        if (val instanceof Date) return val.getTime();
        if (typeof val === 'string' || typeof val === 'number') return new Date(val).getTime();
        return 0;
      };
      const sortedCustom = [...fetchedCustom].sort((a, b) => getMillis(b.createdAt) - getMillis(a.createdAt));
      setCustomLists(sortedCustom);
      setEntries(fetchedEntries);
      setMangaEntries(fetchedManga);
      clientCache.set(customCacheKey, sortedCustom, 60 * 60 * 1000);
      clientCache.set(entriesCacheKey, fetchedEntries, 60 * 60 * 1000);
      clientCache.set(mangaEntriesCacheKey, fetchedManga, 60 * 60 * 1000);
      void listService.reconcileUserStats(user.id, fetchedEntries, userData);
    } catch (e) {
      console.error(e);
      setFetchError(true);
    } finally {
      setLoading(false);
    }
  }, [user, isCloudAccount, customCacheKey, entriesCacheKey, mangaEntriesCacheKey, userData]);

  useEffect(() => {
    if (user) {
      void loadData(false);
    } else {
      setLoading(false);
    }
  }, [user, loadData]);

  useEffect(() => {
    if (!user) return;
    const onLibraryUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (!detail?.userId || detail.userId === user.id) {
        void loadData(false);
      }
    };
    window.addEventListener('otaku:library-updated', onLibraryUpdated);
    window.addEventListener('manga-library-updated', onLibraryUpdated);
    return () => {
      window.removeEventListener('otaku:library-updated', onLibraryUpdated);
      window.removeEventListener('manga-library-updated', onLibraryUpdated);
    };
  }, [user, loadData]);

  const {
    anchorRef: listsHeaderRef,
    isAutoHideActive: autoHideListsHeader,
    isVisible: showListsHeader,
  } = useAutoHideOnPhoneScroll<HTMLDivElement>({
    resetKey: libraryTab,
  });

  const openCreateListEditor = () => {
    setEditingListId(null);
    setListNameInput('');
    setListColorInput(CUSTOM_LIST_COLORS[customLists.length % CUSTOM_LIST_COLORS.length].id);
    setConfirmDeleteListId(null);
    setShowListEditor(true);
  };

  const openEditListEditor = (list: CustomList) => {
    setEditingListId(list.id);
    setListNameInput(list.name);
    setListColorInput(getCustomListColorOption(list.color).id);
    setConfirmDeleteListId(null);
    setShowListEditor(true);
  };

  const handleSaveList = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!user || !listNameInput.trim() || savingList) return;
    setSavingList(true);
    try {
      if (editingListId) {
        await listService.updateCustomList(user.id, editingListId, listNameInput.trim(), listColorInput);
      } else {
        const newId = await listService.createCustomList(user.id, listNameInput.trim(), listColorInput);
        setActiveListId(newId);
      }
      setListNameInput('');
      setEditingListId(null);
      setShowListEditor(false);
      void loadData(false);
    } catch (err) {
      console.error(err);
    } finally {
      setSavingList(false);
    }
  };

  const handleDeleteList = async (listId: string) => {
    if (!user) return;
    try {
      await listService.deleteCustomList(user.id, listId);
      if (activeListId === listId) setActiveListId('all');
      if (editingListId === listId) {
        setShowListEditor(false);
        setEditingListId(null);
      }
      setConfirmDeleteListId(null);
      void loadData(false);
    } catch (e) {
      console.error(e);
    }
  };

  const removeEntry = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!user) return;
    try {
      if (libraryTab === 'manga') {
        await mangaListService.removeMangaEntry(user.id, id);
        setMangaEntries((prev) => {
          const next = prev.filter((a) => a.id !== id);
          clientCache.set(mangaEntriesCacheKey, next, 60 * 60 * 1000);
          return next;
        });
      } else {
        await listService.removeAnimeEntry(user.id, id);
        setEntries((prev) => {
          const next = prev.filter((a) => a.id !== id);
          clientCache.set(entriesCacheKey, next, 60 * 60 * 1000);
          return next;
        });
      }
    } catch (err) {
      console.error(err);
    }
  };

  const libraryStats = useMemo(() => computeLibraryStats(entries), [entries]);
  const mangaStats = useMemo(() => computeMangaStats(mangaEntries, userData), [mangaEntries, userData]);

  const activeLists = libraryTab === 'manga' ? MANGA_LISTS : MAIN_LISTS;
  const activeSourceEntries = libraryTab === 'manga' ? mangaEntries : entries;

  const tabCounts = useMemo(() => {
    const counts: Record<string, number> = {
      all: 0,
      watching: 0,
      completed: 0,
      plan_to_watch: 0,
      on_hold: 0,
      dropped: 0,
    };
    activeSourceEntries.forEach((entry) => {
      if (isActiveLibraryEntry(entry as any)) {
        counts.all += 1;
      }
      if (entry.status && counts[entry.status] !== undefined) {
        counts[entry.status] += 1;
      }
      if (entry.customLists) {
        Object.entries(entry.customLists).forEach(([listId, active]) => {
          if (active) {
            counts[listId] = (counts[listId] || 0) + 1;
          }
        });
      }
    });
    return counts;
  }, [activeSourceEntries]);

  const currentDisplayEntries = useMemo(() => {
    const filtered = activeSourceEntries.filter((e) => {
      if (activeListId === 'all') {
        return isActiveLibraryEntry(e as any);
      }
      if (activeLists.some((m) => m.id === activeListId)) {
        return e.status === activeListId;
      }
      return e.customLists?.[activeListId] === true;
    });

    return [...filtered].sort((a: any, b: any) => {
      let comparison = 0;
      if (sortBy === 'alpha') {
        comparison = (a.title || '').localeCompare(b.title || '', 'ar');
      } else if (sortBy === 'score') {
        const sA = Number(a.score || 0);
        const sB = Number(b.score || 0);
        comparison = sA - sB;
      } else if (sortBy === 'progress') {
        const pA = libraryTab === 'manga'
          ? Number(a.lastReadChapter || (Array.isArray(a.readChapters) ? a.readChapters.length : 0) || a.progress || 0)
          : Number(Array.isArray(a.watchedEpisodes) && a.watchedEpisodes.length > 0 ? a.watchedEpisodes.length : (a.progress || 0));
        const pB = libraryTab === 'manga'
          ? Number(b.lastReadChapter || (Array.isArray(b.readChapters) ? b.readChapters.length : 0) || b.progress || 0)
          : Number(Array.isArray(b.watchedEpisodes) && b.watchedEpisodes.length > 0 ? b.watchedEpisodes.length : (b.progress || 0));
        comparison = pA - pB;
      } else if (sortBy === 'year') {
        comparison = parseInt(a.releaseYear || '0') - parseInt(b.releaseYear || '0');
      } else {
        const getMillis = (val: any) => {
          if (!val) return 0;
          if (typeof val.toMillis === 'function') return val.toMillis();
          if (typeof val.toDate === 'function') return val.toDate().getTime();
          if (val.seconds !== undefined) return val.seconds * 1000 + (val.nanoseconds || 0) / 1000000;
          if (val instanceof Date) return val.getTime();
          if (typeof val === 'string' || typeof val === 'number') return new Date(val).getTime();
          return 0;
        };
        comparison = getMillis(a.updatedAt || a.addedAt) - getMillis(b.updatedAt || b.addedAt);
      }
      if (comparison === 0) {
        comparison = (a.title || '').localeCompare(b.title || '', 'ar');
      }
      return sortOrder === 'desc' ? -comparison : comparison;
    });
  }, [activeSourceEntries, activeLists, activeListId, sortBy, sortOrder, libraryTab]);

  if (!user) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[70vh] p-4 text-center" dir="rtl">
        <div className="w-16 h-16 rounded-2xl bg-purple-600/20 flex items-center justify-center text-purple-400 mb-5">
          <Bookmark size={28} />
        </div>
        <h2 className="text-xl font-black text-white mb-2">قوائمك المحفوظة</h2>
        <p className="text-xs text-neutral-400 font-bold mb-6 max-w-sm">
          قم بتسجيل الدخول لإنشاء قوائم مخصصة، تتبع ما تشاهده، وحفظ الأنميات المفضلة لديك.
        </p>
        <button
          onClick={signIn}
          className="bg-purple-600 hover:bg-purple-500 text-white font-black text-xs px-6 py-3 rounded-xl flex items-center gap-2 transition shadow-lg shadow-purple-500/20 cursor-pointer"
        >
          <LogIn size={18} /> تسجيل الدخول باستخدام جوجل
        </button>
      </div>
    );
  }

  const isListMode = layoutMode === 'list';
  const isLargeGrid = layoutMode === 'grid2';

  return (
    <PullToRefresh onRefresh={() => loadData(true)}>
      <div className="min-h-screen bg-black text-white pb-24" dir="rtl">
        <div className="max-w-7xl mx-auto">
          {(() => {
            const barGeo = computeCutoutBarGeometry(display, {
              minLeftZonePx: 126,
              minRightZonePx: 72,
              compactMinLeftPx: 108,
              compactMinRightPx: 64,
              minTotalRowWidth: 204,
              rowHeight: 38,
            });
            const isFlankCenter =
              !display.isWideOrUnfolded &&
              !display.isLandscapePhone &&
              barGeo.mode === 'flank-center';
            const putLayoutInLeftZone = !isFlankCenter || barGeo.leftZoneWidth === 0 || barGeo.leftZoneWidth >= 104;
            const renderViewSortControl = (anchorLeft: boolean) => (
              <div className="relative shrink-0" ref={viewSortMenuRef}>
                <button
                  type="button"
                  onClick={() => setShowViewSortMenu((prev) => !prev)}
                  aria-expanded={showViewSortMenu}
                  aria-label="تخطيط العرض وفرز الأعمال"
                  title="تخطيط العرض والفرز"
                  className={`w-9 h-9 min-w-[36px] min-h-[36px] sm:w-10 sm:h-10 sm:min-w-[40px] sm:min-h-[40px] rounded-xl border flex items-center justify-center transition cursor-pointer ${
                    showViewSortMenu
                      ? libraryTab === 'manga'
                        ? 'bg-amber-400 text-black border-amber-300 shadow-lg shadow-amber-500/20'
                        : 'bg-purple-600 text-white border-purple-400 shadow-lg shadow-purple-600/25'
                      : 'bg-neutral-900 border-neutral-800 text-neutral-200 hover:text-white hover:border-neutral-700'
                  }`}
                >
                  <SlidersHorizontal size={16} />
                </button>

                <AnimatePresence>
                  {showViewSortMenu && (
                    <motion.div
                      initial={{ opacity: 0, y: -6, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -6, scale: 0.97 }}
                      transition={{ duration: 0.14 }}
                      dir="rtl"
                      className={`absolute top-full mt-2 w-[272px] sm:w-[300px] max-w-[calc(100vw-24px)] bg-[#101016] border border-white/15 rounded-2xl shadow-2xl shadow-black/95 p-3 z-50 space-y-3 ${
                        anchorLeft ? 'left-0' : 'right-0'
                      }`}
                    >
                        {/* قسم تخطيط العرض */}
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[11px] font-black text-neutral-400 px-0.5">
                            <span className="flex items-center gap-1.5">
                              <SlidersHorizontal size={12} className={libraryTab === 'manga' ? 'text-amber-400' : 'text-purple-400'} />
                              <span>تخطيط العرض</span>
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-1.5">
                            {(
                              [
                                { id: 'grid3', label: 'مصغّر', Icon: Grid3x3 },
                                { id: 'grid2', label: 'كبير', Icon: LayoutGrid },
                                { id: 'list', label: 'قائمة', Icon: LayoutList },
                              ] as { id: GlobalViewLayoutMode; label: string; Icon: any }[]
                            ).map(({ id, label, Icon }) => {
                              const active = layoutMode === id;
                              return (
                                <button
                                  key={id}
                                  type="button"
                                  onClick={() => setSavedLayoutMode(id)}
                                  className={`min-h-[42px] px-2 py-1.5 rounded-xl border text-[11px] font-black flex flex-col items-center justify-center gap-1 transition cursor-pointer ${
                                    active
                                      ? libraryTab === 'manga'
                                        ? 'bg-amber-400 text-black border-amber-300'
                                        : 'bg-purple-600 text-white border-purple-400'
                                      : 'bg-white/[0.04] border-white/10 text-neutral-300 hover:bg-white/[0.08] hover:text-white'
                                  }`}
                                >
                                  <Icon size={14} />
                                  <span>{label}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="border-t border-white/10 pt-2.5 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-black text-neutral-400">فرز الأعمال حسب</span>
                            <button
                              type="button"
                              onClick={() => setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
                              className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-[11px] font-black flex items-center gap-1.5 transition cursor-pointer ${
                                sortOrder === 'desc'
                                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300 hover:bg-emerald-500/25'
                                  : 'bg-sky-500/15 border-sky-500/35 text-sky-300 hover:bg-sky-500/25'
                              }`}
                            >
                              {sortOrder === 'desc' ? <ArrowDown size={13} /> : <ArrowUp size={13} />}
                              <span>{sortOrder === 'desc' ? 'تنازلي (الأعلى/الأحدث)' : 'تصاعدي (الأدنى/الأقدم)'}</span>
                            </button>
                          </div>

                          <div className="grid grid-cols-2 gap-1.5">
                            {(
                              [
                                { id: 'date', label: 'تاريخ التحديث' },
                                { id: 'alpha', label: 'الاسم أبجدياً' },
                                { id: 'score', label: 'التقييم' },
                                { id: 'progress', label: libraryTab === 'manga' ? 'الفصول المقروءة' : 'الحلقات المشاهدة' },
                                { id: 'year', label: 'سنة الإصدار' },
                              ] as { id: 'date' | 'alpha' | 'score' | 'progress' | 'year'; label: string }[]
                            ).map((opt) => {
                              const active = sortBy === opt.id;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => {
                                    if (sortBy === opt.id) {
                                      setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'));
                                    } else {
                                      setSortBy(opt.id);
                                      setSortOrder(opt.id === 'alpha' ? 'asc' : 'desc');
                                    }
                                  }}
                                  className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border text-[11px] font-black flex items-center justify-between gap-1.5 transition cursor-pointer ${
                                    active
                                      ? libraryTab === 'manga'
                                        ? 'bg-amber-400/20 border-amber-400/50 text-amber-300'
                                        : 'bg-purple-600/25 border-purple-400/60 text-purple-200'
                                      : 'bg-white/[0.04] border-white/10 text-neutral-300 hover:bg-white/[0.08] hover:text-white'
                                  } ${opt.id === 'year' ? 'col-span-2' : ''}`}
                                >
                                  <span className="truncate">{opt.label}</span>
                                  {active && (sortOrder === 'desc' ? <ArrowDown size={12} /> : <ArrowUp size={12} />)}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
            );
            return (
          <div
            ref={listsHeaderRef}
            style={{ paddingTop: `${barGeo.headerTopPx}px` }}
            className={`sticky top-0 z-30 bg-black/95 backdrop-blur-md border-b border-white/5 pb-2 space-y-2 tv-overscan-px ${
              autoHideListsHeader
                ? `transition-[transform,opacity] duration-200 will-change-transform ${
                    showListsHeader
                      ? 'translate-y-0 opacity-100 pointer-events-auto'
                      : '-translate-y-full opacity-0 pointer-events-none'
                  }`
                : ''
            }`}
          >
            <div
              dir="ltr"
              style={{
                paddingLeft: `${barGeo.paddingLeftPx}px`,
                paddingRight: `${barGeo.paddingRightPx}px`,
              }}
              className="flex flex-nowrap items-center justify-between gap-2 pt-0.5"
            >
              <div
                style={isFlankCenter ? { width: `${barGeo.leftZoneWidth}px` } : undefined}
                className="flex items-center justify-start gap-1.5 shrink-0 min-w-0"
              >
                <MediaKindSwitch
                  value={libraryTab}
                  onChange={setLibraryTab}
                  iconOnly={isFlankCenter}
                />
                {putLayoutInLeftZone && renderViewSortControl(true)}
              </div>

              {isFlankCenter && (
                <div
                  aria-hidden="true"
                  className="shrink-0 pointer-events-none"
                  style={{ width: `${barGeo.cutoutSpacerWidth}px`, height: '1px' }}
                />
              )}

              <div
                dir="rtl"
                style={isFlankCenter ? { width: `${barGeo.rightZoneWidth}px` } : undefined}
                className={`${isFlankCenter ? '' : 'flex-1'} flex items-center justify-between gap-1.5 min-w-0`}
              >
                <div className="min-w-0 flex items-center gap-2">
                  <h1 className="font-black text-sm sm:text-base md:text-lg text-white whitespace-nowrap leading-tight">مكتبتي</h1>
                  {!loading && !isFlankCenter && (
                    <span className="hidden sm:inline text-[11px] font-bold text-neutral-400 tabular-nums truncate">
                      {libraryTab === 'manga'
                        ? `· ${mangaStats.totalListCount} عمل`
                        : `· ${libraryStats.totalInLibrary} عمل`}
                    </span>
                  )}
                </div>
                {!putLayoutInLeftZone && renderViewSortControl(false)}
              </div>
            </div>

            <div className="px-3.5 md:px-5 space-y-2">

            <div className="flex gap-1.5 overflow-x-auto hide-scrollbar pb-0.5 pt-0.5 items-center">
              {activeLists.map((list) => {
                const count = tabCounts[list.id] || 0;
                const isSelected = activeListId === list.id;
                return (
                  <button
                    key={list.id}
                    type="button"
                    onClick={() => {
                      setActiveListId(list.id);
                      setConfirmDeleteListId(null);
                    }}
                    className={`min-h-[40px] px-3 py-1.5 text-[11px] font-bold rounded-xl whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 border ${
                      isSelected ? list.activeClass : list.inactiveClass
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full shrink-0 ${isSelected ? 'bg-current opacity-90' : list.dotClass}`} />
                    <span>{list.label}</span>
                    <span className={`text-[10px] font-mono tabular-nums ${isSelected ? 'opacity-90' : 'opacity-75'}`}>
                      ({count})
                    </span>
                  </button>
                );
              })}

              {customLists.length > 0 && (
                <div className="w-px h-6 bg-neutral-800 mx-0.5 shrink-0 self-center" />
              )}

              {customLists.map((list) => {
                const count = tabCounts[list.id] || 0;
                const isSelected = activeListId === list.id;
                const colorOpt = getCustomListColorOption(list.color);
                return (
                  <div key={list.id} className="relative flex items-center shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveListId(list.id);
                        setConfirmDeleteListId(null);
                      }}
                      className={`min-h-[40px] px-3 py-1.5 text-[11px] font-bold rounded-xl whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 border ${
                        isSelected ? colorOpt.activeClass : colorOpt.inactiveClass
                      }`}
                    >
                      <span className={`w-2 h-2 rounded-full shrink-0 ${isSelected ? 'bg-current opacity-90' : colorOpt.dotClass}`} />
                      <span>{list.name}</span>
                      <span className={`text-[10px] font-mono tabular-nums ${isSelected ? 'opacity-90' : 'opacity-75'}`}>({count})</span>
                    </button>
                  </div>
                );
              })}

              <button
                type="button"
                onClick={openCreateListEditor}
                className={`min-h-[40px] px-3 py-1.5 text-[11px] font-black rounded-xl whitespace-nowrap flex items-center gap-1 bg-neutral-900/70 text-neutral-300 hover:text-white border border-dashed border-neutral-700 shrink-0 cursor-pointer transition ${
                  libraryTab === 'manga' ? 'hover:border-amber-400/60' : 'hover:border-purple-500/60'
                }`}
              >
                <Plus size={12} /> قائمة جديدة
              </button>

              <input
                ref={backupInputRef}
                type="file"
                accept=".json,application/json"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file || backupBusy) return;
                  setBackupBusy(true);
                  setBackupStatusMsg(null);
                  try {
                    const text = await file.text();
                    const res = await importLibraryBackupJson(text, user?.id);
                    setBackupStatusMsg({
                      type: 'success',
                      text: `تم استيراد ${res.animeImported} أنمي و${res.mangaImported} مانجا${res.syncedToCloud ? ' ومزامنتها سحابياً' : ''}.`,
                    });
                    void loadData(false);
                  } catch (err: any) {
                    setBackupStatusMsg({
                      type: 'error',
                      text: err?.message || 'تعذر استيراد النسخة الاحتياطية.',
                    });
                  } finally {
                    setBackupBusy(false);
                  }
                }}
                className="hidden"
              />
              <button
                type="button"
                disabled={backupBusy}
                onClick={async () => {
                  if (backupBusy) return;
                  setBackupBusy(true);
                  setBackupStatusMsg(null);
                  try {
                    const res = await exportLibraryBackupFile(user?.id);
                    setBackupStatusMsg({
                      type: 'success',
                      text: `تم حفظ النسخة الاحتياطية (${res.counts.anime} أنمي · ${res.counts.manga} مانجا).`,
                    });
                  } catch (err: any) {
                    setBackupStatusMsg({
                      type: 'error',
                      text: err?.message || 'تعذر تصدير النسخة الاحتياطية.',
                    });
                  } finally {
                    setBackupBusy(false);
                  }
                }}
                title="تصدير نسخة احتياطية JSON"
                className="min-h-[40px] px-2.5 py-1.5 text-[11px] font-bold rounded-xl whitespace-nowrap flex items-center gap-1 bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 border border-sky-500/25 shrink-0 cursor-pointer transition disabled:opacity-50"
              >
                <Download size={12} /> تصدير
              </button>
              <button
                type="button"
                disabled={backupBusy}
                onClick={() => backupInputRef.current?.click()}
                title="استيراد نسخة احتياطية JSON"
                className="min-h-[40px] px-2.5 py-1.5 text-[11px] font-bold rounded-xl whitespace-nowrap flex items-center gap-1 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/25 shrink-0 cursor-pointer transition disabled:opacity-50"
              >
                <Upload size={12} /> استيراد
              </button>
            </div>

            {backupStatusMsg && (
              <div
                className={`px-3 py-2 rounded-xl border text-[11px] font-bold flex items-center justify-between gap-2 ${
                  backupStatusMsg.type === 'success'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                }`}
              >
                <span>{backupStatusMsg.text}</span>
                <button
                  type="button"
                  onClick={() => setBackupStatusMsg(null)}
                  className="text-current/70 hover:text-current cursor-pointer"
                  aria-label="إغلاق"
                >
                  <X size={13} />
                </button>
              </div>
            )}

            {(() => {
              const selectedCustomList = customLists.find((l) => l.id === activeListId);
              if (!selectedCustomList) return null;
              const selectedColor = getCustomListColorOption(selectedCustomList.color);
              return (
                <div className="flex flex-wrap items-center justify-between gap-2 bg-neutral-900/75 border border-white/10 rounded-xl px-3 py-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${selectedColor.dotClass}`} />
                    <span className="text-xs font-black text-white truncate">{selectedCustomList.name}</span>
                    <span className="text-[11px] font-bold text-neutral-400 tabular-nums">
                      ({tabCounts[selectedCustomList.id] || 0})
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditListEditor(selectedCustomList)}
                      className="min-h-[38px] px-3 py-1 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-neutral-200 hover:text-white text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                    >
                      <Pencil size={12} />
                      <span>تعديل</span>
                    </button>
                    {confirmDeleteListId === selectedCustomList.id ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleDeleteList(selectedCustomList.id)}
                          className="min-h-[38px] px-3 py-1 rounded-xl bg-red-600 hover:bg-red-500 text-white text-[11px] font-black flex items-center gap-1 transition cursor-pointer"
                        >
                          <Check size={12} />
                          <span>تأكيد الحذف</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteListId(null)}
                          className="min-h-[38px] px-3 py-1 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                        >
                          <X size={12} />
                          <span>إلغاء</span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteListId(selectedCustomList.id)}
                        className="min-h-[38px] px-3 py-1 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-red-400 text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                      >
                        <Trash2 size={12} />
                        <span>حذف</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}

            <AnimatePresence>
              {showListEditor && (
                <motion.form
                  onSubmit={handleSaveList}
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="bg-neutral-900/90 border border-white/10 rounded-2xl p-3 space-y-2.5 overflow-hidden"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-white flex items-center gap-1.5">
                      <Palette size={14} className={libraryTab === 'manga' ? 'text-amber-400' : 'text-purple-400'} />
                      <span>{editingListId ? 'تعديل القائمة المخصصة' : 'إنشاء قائمة مخصصة جديدة'}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setShowListEditor(false);
                        setEditingListId(null);
                      }}
                      className="w-9 h-9 rounded-xl bg-white/5 hover:bg-white/10 text-neutral-400 hover:text-white flex items-center justify-center cursor-pointer"
                      aria-label="إغلاق"
                    >
                      <X size={15} />
                    </button>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      placeholder="اسم القائمة المخصصة..."
                      value={listNameInput}
                      onChange={(e) => setListNameInput(e.target.value)}
                      maxLength={100}
                      className={`flex-1 min-h-[42px] bg-black/50 border border-neutral-700 rounded-xl px-3 py-2 text-xs text-white outline-none ${
                        libraryTab === 'manga' ? 'focus:border-amber-400' : 'focus:border-purple-500'
                      }`}
                      autoFocus
                    />
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="submit"
                        disabled={!listNameInput.trim() || savingList}
                        className={`min-h-[42px] px-4 py-2 rounded-xl font-black text-xs cursor-pointer transition disabled:opacity-40 ${
                          libraryTab === 'manga'
                            ? 'bg-amber-400 hover:bg-amber-300 text-black'
                            : 'bg-purple-600 hover:bg-purple-500 text-white'
                        }`}
                      >
                        {editingListId ? 'حفظ التعديل' : 'إنشاء'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowListEditor(false);
                          setEditingListId(null);
                        }}
                        className="min-h-[42px] bg-neutral-800 hover:bg-neutral-700 text-neutral-200 px-3 py-2 rounded-xl font-bold text-xs cursor-pointer transition"
                      >
                        إلغاء
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-bold text-neutral-400">لون القائمة:</span>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {CUSTOM_LIST_COLORS.map((colorOpt) => {
                        const picked = listColorInput === colorOpt.id;
                        return (
                          <button
                            key={colorOpt.id}
                            type="button"
                            onClick={() => setListColorInput(colorOpt.id)}
                            title={colorOpt.labelAr}
                            aria-label={colorOpt.labelAr}
                            className={`w-7 h-7 rounded-full flex items-center justify-center transition cursor-pointer border-2 ${
                              picked ? 'border-white scale-110 shadow-md' : 'border-transparent opacity-75 hover:opacity-100'
                            }`}
                            style={{ backgroundColor: colorOpt.hex }}
                          >
                            {picked && <Check size={13} className={colorOpt.id === 'amber' ? 'text-black' : 'text-white'} strokeWidth={3} />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </motion.form>
              )}
            </AnimatePresence>
            </div>
          </div>
            );
          })()}

          <div className={`${isListMode ? 'p-2 md:p-4' : 'p-0 md:p-4'} tv-overscan-px`}>
            {!isCloudAccount && (
              <div className={isListMode ? 'mb-2.5' : 'px-3 pt-2.5 pb-1 md:px-0 md:pt-0 md:pb-2.5'}>
                <button
                  onClick={signIn}
                  className="w-full sm:w-auto px-3 py-2 rounded-xl text-[11px] font-black flex items-center justify-center gap-1.5 border bg-amber-500/10 border-amber-500/30 text-amber-300 hover:bg-amber-500/20 transition cursor-pointer"
                >
                  <CloudOff size={13} />
                  <span>اربط حسابك لحفظ قوائمك سحابياً ومزامنتها</span>
                </button>
              </div>
            )}
            {loading ? (
              <div className={getLayoutGridClasses(layoutMode, display.isCoverScreen, display.isShortLandscape)}>
                {[...Array(14)].map((_, i) => (
                  <div
                    key={i}
                    className={`${
                      isListMode ? 'h-32 rounded-xl' : 'aspect-[3/4]'
                    } bg-neutral-900 animate-pulse border border-white/10`}
                  />
                ))}
              </div>
            ) : currentDisplayEntries.length > 0 ? (
              <div className={getLayoutGridClasses(layoutMode, display.isCoverScreen, display.isShortLandscape)}>
                {currentDisplayEntries.map((anime: any, idx) => {
                  const isManga = libraryTab === 'manga';
                  const cleanTitle = getUnifiedWorkTitle(anime, isManga ? 'Manga' : 'Anime');
                  const targetId = isManga ? (anime.mangaId || anime.id) : (anime.animeId || anime.id);
                  const matchedStatus = activeLists.find((m) => m.id === anime.status);
                  const statusInfo = matchedStatus?.label || (anime.isFavorite ? 'في المفضلة' : 'محفوظ');
                  const statusBadgeClass = matchedStatus?.badgeClass || 'bg-purple-600/85 text-white border-purple-400/40';
                  const shortType = isManga
                    ? (anime.mediaFormat === 'manhwa' ? 'مانهوا' : anime.mediaFormat === 'manhua' ? 'مانها' : 'مانجا')
                    : getShortTypeCode(anime.type || 'TV');
                  const scoreVal = typeof anime.score === 'number' && anime.score > 0 ? anime.score.toFixed(1) : null;
                  const seasonLabel = isManga
                    ? (anime.releaseYear ? `عام ${anime.releaseYear}` : '')
                    : getArabicSeasonLabel(anime.season, anime.releaseYear);
                  const unitProgress = isManga
                    ? (anime.lastReadChapter || (Array.isArray(anime.readChapters) ? anime.readChapters.length : 0) || anime.progress || 0)
                    : (Array.isArray(anime.watchedEpisodes) && anime.watchedEpisodes.length > 0
                        ? anime.watchedEpisodes.length
                        : (anime.progress || 0));
                  const totalUnits = isManga ? (anime.chaptersCount || 0) : (anime.episodesCount || 0);
                  const openEntry = () => {
                    if (isManga) onMangaClick?.(targetId);
                    else onAnimeClick(targetId);
                  };

                  if (isListMode) {
                    return (
                      <div
                        key={`${anime.id}-${idx}`}
                        onClick={openEntry}
                        onMouseEnter={() => {
                          if (!isManga) clientCache.prefetchDetails(targetId);
                        }}
                        className={`cursor-pointer group flex items-stretch bg-neutral-900/95 border border-neutral-800/90 rounded-xl transition-all overflow-hidden relative shadow-md min-h-[124px] sm:min-h-[132px] ${
                          isManga ? 'hover:border-amber-400/60' : 'hover:border-purple-500/60'
                        }`}
                      >
                        <div className="w-24 sm:w-28 shrink-0 bg-neutral-950 relative border-l border-white/10 overflow-hidden">
                          <ContainedArtwork
                            src={anime.posterUrl || FALLBACK_POSTER_DATA_URL}
                            alt={cleanTitle}
                            loading="lazy"
                            className="w-full h-full"
                            imgClassName="group-hover:scale-105 transition-transform duration-300"
                          />
                        </div>

                        <div className="flex-1 min-w-0 flex flex-col justify-center items-start text-right gap-1.5 p-2.5 sm:p-3">
                          <h3
                            className={`w-full font-black text-sm sm:text-base text-white transition-colors line-clamp-2 leading-snug text-right ${
                              isManga ? 'group-hover:text-amber-400' : 'group-hover:text-purple-400'
                            }`}
                            dir="auto"
                          >
                            <LongPressCopy text={cleanTitle}>{cleanTitle}</LongPressCopy>
                          </h3>

                          <div className="flex flex-wrap items-center justify-start gap-1.5 text-[10px] sm:text-xs font-bold">
                            {scoreVal && (
                              <span className="bg-yellow-500/15 border border-yellow-500/30 text-yellow-400 px-2 py-0.5 rounded-lg flex items-center gap-1 tabular-nums" dir="ltr">
                                <Star size={10} fill="currentColor" />
                                <span>{scoreVal}</span>
                              </span>
                            )}
                            <span className="bg-neutral-800 text-neutral-200 px-2 py-0.5 rounded-lg flex items-center gap-1">
                              {isManga ? <BookOpen size={10} className="text-amber-400" /> : <Tv size={10} className="text-neutral-400" />}
                              <span>{shortType}</span>
                            </span>
                            <span className={`border px-2 py-0.5 rounded-lg flex items-center gap-1 ${statusBadgeClass}`}>
                              <CheckCircle2 size={10} />
                              <span>{statusInfo}</span>
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center justify-start gap-1.5 text-[10px] text-neutral-400 font-bold">
                            {seasonLabel && (
                              <span className="flex items-center gap-1 bg-neutral-950/90 border border-white/10 text-neutral-300 px-2 py-0.5 rounded-md">
                                <Calendar size={10} className="text-neutral-400" />
                                <span>{seasonLabel}</span>
                              </span>
                            )}
                            {(unitProgress > 0 || totalUnits > 0) && (
                              <span className="flex items-center gap-1 bg-neutral-950/90 border border-white/10 text-neutral-300 px-2 py-0.5 rounded-md tabular-nums">
                                <Layers size={10} className="text-neutral-400" />
                                <span>
                                  {unitProgress} / {totalUnits > 0 ? totalUnits : '?'} {isManga ? 'فصل' : 'حلقة'}
                                </span>
                              </span>
                            )}
                          </div>
                        </div>

                        <button
                          title="حذف من المكتبة"
                          onClick={(e) => removeEntry(anime.id, e)}
                          className="w-11 h-11 min-w-[44px] min-h-[44px] self-center rounded-xl bg-neutral-800/80 flex items-center justify-center text-red-400 hover:bg-red-500 hover:text-white transition-colors shrink-0 ml-2.5 cursor-pointer"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={`${anime.id}-${idx}`}
                      onClick={openEntry}
                      onMouseEnter={() => {
                        if (!isManga) clientCache.prefetchDetails(targetId);
                      }}
                      className="theme-keep-dark cursor-pointer group relative aspect-[3/4] overflow-hidden bg-neutral-950 border-b border-l border-white/10 md:border md:rounded-2xl"
                    >
                      <ContainedArtwork
                        src={anime.posterUrl || FALLBACK_POSTER_DATA_URL}
                        alt={cleanTitle}
                        loading="lazy"
                        className="w-full h-full"
                        imgClassName="group-hover:scale-105 transition-transform duration-500"
                      />

                      <div className="absolute top-1.5 inset-x-1.5 z-10 flex items-center justify-between gap-1" dir="ltr">
                        <div className="flex items-center gap-1 pointer-events-none">
                          <span className="bg-black/85 text-white px-1.5 py-0.5 rounded text-[9px] sm:text-[10px] font-black border border-white/15 uppercase tracking-tight">
                            {shortType}
                          </span>
                          {scoreVal && (
                            <span className="bg-black/85 text-yellow-400 px-1.5 py-0.5 rounded flex items-center gap-0.5 text-[9px] sm:text-[10px] font-black border border-white/15 tabular-nums">
                              <Star size={8} fill="currentColor" />
                              <span>{scoreVal}</span>
                            </span>
                          )}
                        </div>

                        <button
                          title="حذف من المكتبة"
                          onClick={(e) => removeEntry(anime.id, e)}
                          className="w-8 h-8 rounded-lg bg-black/85 flex items-center justify-center text-red-400 hover:bg-red-500 hover:text-white transition-colors cursor-pointer border border-white/15"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>

                      <div
                        className="absolute inset-x-0 bottom-0 z-10 pt-5 pb-2 px-2 bg-gradient-to-t from-black/85 via-black/45 to-transparent pointer-events-none flex flex-col justify-end gap-1"
                        style={{ textShadow: '0 2px 6px rgba(0,0,0,0.98), 0 0 3px rgba(0,0,0,0.95)' }}
                      >
                        {activeListId === 'all' && (
                          <span className={`self-center text-[9px] font-black border px-1.5 py-0.5 rounded ${statusBadgeClass}`}>
                            {statusInfo}
                          </span>
                        )}
                        <h3
                          className={`pointer-events-auto font-black ${
                            isLargeGrid ? 'text-xs sm:text-sm' : 'text-[10px] sm:text-xs'
                          } text-white transition-colors line-clamp-2 text-center leading-tight ${
                            isManga ? 'group-hover:text-amber-400' : 'group-hover:text-purple-400'
                          }`}
                          dir="auto"
                        >
                          <LongPressCopy text={cleanTitle}>{cleanTitle}</LongPressCopy>
                        </h3>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-16 m-4 px-4 text-center border border-neutral-800/40 rounded-2xl bg-neutral-900/20 space-y-3">
                {fetchError ? (
                  <AlertCircle size={36} className="text-rose-400" />
                ) : (
                  <FolderPlus size={36} className="text-neutral-600" />
                )}
                <div>
                  <p className="text-neutral-300 font-bold text-sm mb-1">
                    {fetchError ? 'تعذر جلب القوائم من السحابة' : 'القائمة فارغة'}
                  </p>
                  <p className="text-xs text-neutral-500 max-w-xs leading-relaxed">
                    {fetchError
                      ? 'تأكد من اتصالك بالإنترنت ثم أعد المحاولة.'
                      : libraryTab === 'manga'
                        ? 'تصفح المانجا والمانهوا وقم بإضافتها إلى مكتبة القراءة لمتابعة فصولك لاحقاً.'
                        : 'تصفح الأنميات وقم بإضافتها إلى قوائمك من صفحة تفاصيل الأنمي لمتابعتها لاحقاً.'}
                  </p>
                </div>
                {fetchError && (
                  <button
                    onClick={() => void loadData(true)}
                    className={`min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                      libraryTab === 'manga'
                        ? 'bg-amber-400 hover:bg-amber-300 text-black'
                        : 'bg-purple-600 hover:bg-purple-500 text-white'
                    }`}
                  >
                    <span>إعادة المحاولة</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </PullToRefresh>
  );
}
