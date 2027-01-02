import React, { useEffect, useState, useRef, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  SlidersHorizontal,
  MessageCircle,
  Send,
  Loader2,
  AlertCircle,
  RefreshCw,
  X,
  ZoomIn,
  ZoomOut,
  Columns2,
  BookOpen,
  Check,
  ArrowUpDown,
  Search,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { mangaListService } from '../services/mangaListService';
import { recordChapterRead } from '../services/gamificationService';
import { downloadManagerService } from '../services/downloadManagerService';
import { cloudCatalogService } from '../services/cloudCatalogService';
import { recordUserEngagement } from '../services/vastVideoService';
import { getComments, addComment, type Comment } from '../services/animeInteractionService';
import ViewportPortal from '../components/ViewportPortal';
import AnimeCommentItem from '../components/AnimeCommentItem';
import { useDeviceDisplay } from '../hooks/useDeviceDisplay';
import { computeCutoutBarGeometry } from '../utils/viewportMetrics';
import { getDataSaverEnabled } from '../utils/appPreferences';
import { resolveApiUrl } from '../utils/apiUrl';
import { REMOTE_ACTION_EVENT, type RemoteActionDetail } from '../utils/tvRemoteNavigation';
import { recordTelemetryError } from '../utils/errorTelemetry';
import { getMinChapterReadRewardSeconds } from '../utils/antiCheatEngine';

type ReaderMode = 'webtoon' | 'paged-rtl' | 'paged-ltr';
type ReaderBg = 'amoled' | 'dark' | 'sepia';
type ReaderQuality = 'high' | 'saver';

interface ReaderPrefs {
  mode: ReaderMode;
  bg: ReaderBg;
  quality: ReaderQuality;
  brightness: number;
  keepAwake: boolean;
  doublePage?: boolean;
}

const PREFS_KEY = 'manga_reader_prefs_v1';

function MangaPageImage({
  src,
  alt,
  loading = 'eager',
  fetchPriority = 'auto',
  isWebtoon = false,
  style,
  className,
  onError,
}: {
  src: string;
  alt: string;
  loading?: 'eager' | 'lazy';
  fetchPriority?: 'high' | 'low' | 'auto';
  isWebtoon?: boolean;
  style?: React.CSSProperties;
  className: string;
  onError: () => void;
}) {
  const [loaded, setLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  useEffect(() => {
    setLoaded(false);
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setLoaded(true);
      return;
    }
    const timer = window.setTimeout(() => {
      const curr = imgRef.current;
      if (!curr || !curr.complete || curr.naturalWidth === 0) {
        onErrorRef.current();
      }
    }, 15000);
    return () => window.clearTimeout(timer);
  }, [src]);

  return (
    <div
      className={`relative flex items-center justify-center ${
        isWebtoon
          ? `w-full ${loaded ? 'min-h-0' : 'min-h-[280px] sm:min-h-[380px] bg-white/[0.03]'}`
          : 'w-full h-full min-h-0'
      }`}
    >
      {!loaded && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <Loader2 size={22} className="animate-spin text-amber-400/75" />
        </div>
      )}
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        loading={loading}
        decoding="async"
        fetchPriority={fetchPriority}
        draggable={false}
        referrerPolicy="no-referrer"
        onLoad={() => setLoaded(true)}
        onError={onError}
        style={style}
        className={`${className} transition-opacity duration-200 ${loaded ? 'opacity-100' : 'opacity-0'}`}
      />
    </div>
  );
}

interface MangaReaderViewProps {
  manga: any;
  chapter: any;
  chapters: any[];
  initialPage?: number;
  offlineItemId?: string;
  onBack: () => void;
  onSelectChapter: (chapter: any) => void;
  onUserClick?: (userId: string) => void;
}

export default function MangaReaderView({
  manga,
  chapter,
  chapters,
  initialPage = 1,
  offlineItemId,
  onBack,
  onSelectChapter,
  onUserClick,
}: MangaReaderViewProps) {
  const { user, userData, signIn } = useAuth();
  const display = useDeviceDisplay();
  const isWideScreen = display.isWideOrUnfolded;

  const [prefs, setPrefs] = useState<ReaderPrefs>(() => {
    const defaultMode: ReaderMode =
      manga?.defaultReadingMode === 'webtoon' ? 'webtoon' : 'paged-rtl';
    const defaultQuality: ReaderQuality = getDataSaverEnabled() ? 'saver' : 'high';
    try {
      const saved = localStorage.getItem(PREFS_KEY);
      if (saved) {
        return {
          mode: defaultMode,
          bg: 'amoled',
          quality: defaultQuality,
          brightness: 100,
          keepAwake: true,
          doublePage: false,
          ...JSON.parse(saved),
        };
      }
    } catch {}
    return {
      mode: defaultMode,
      bg: 'amoled',
      quality: defaultQuality,
      brightness: 100,
      keepAwake: true,
      doublePage: false,
    };
  });

  const [pages, setPages] = useState<Array<{ index: number; url: string; fallbackUrl?: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState<number>(Math.max(1, initialPage));
  const [hudVisible, setHudVisible] = useState(true);
  const [showSettings, setShowSettings] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const [showChapterPicker, setShowChapterPicker] = useState(false);
  const [chapterSearch, setChapterSearch] = useState('');
  const [chapterSortDesc, setChapterSortDesc] = useState(true);
  const [chapterPickerRadius, setChapterPickerRadius] = useState(60);

  const [zoomScale, setZoomScale] = useState<number>(1);
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragOffsetX, setDragOffsetX] = useState<number>(0);
  const [isDraggingTrack, setIsDraggingTrack] = useState(false);
  const [snapAnimating, setSnapAnimating] = useState(false);

  const [usedFallbackSet, setUsedFallbackSet] = useState<Record<number, boolean>>({});
  const [usedAltRecoverySet, setUsedAltRecoverySet] = useState<Record<number, boolean>>({});
  const [brokenPageSet, setBrokenPageSet] = useState<Record<number, boolean>>({});
  const [retrySeedMap, setRetrySeedMap] = useState<Record<number, number>>({});

  // Chapter comments state
  const [comments, setComments] = useState<Comment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [newComment, setNewComment] = useState('');
  const [isSpoiler, setIsSpoiler] = useState(false);
  const [submittingComment, setSubmittingComment] = useState(false);

  const mainScrollRef = useRef<HTMLElement | null>(null);
  const pagedViewportRef = useRef<HTMLDivElement | null>(null);
  const activeChapterBtnRef = useRef<HTMLButtonElement | null>(null);
  const webtoonRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const recordedRef = useRef<string | null>(null);
  const chapterDwellSecondsRef = useRef<Record<string, number>>({});
  const [dwellTick, setDwellTick] = useState(0);
  const blobUrlsRef = useRef<string[]>([]);
  const snapTimerRef = useRef<number | null>(null);
  const lastTouchHandledAtRef = useRef<number>(0);
  const lastTapRef = useRef<{ time: number; x: number; y: number }>({ time: 0, x: 0, y: 0 });
  const gestureRef = useRef<{
    mode: 'none' | 'swipe' | 'pan' | 'pinch' | 'webtoon-pan';
    startX: number;
    startY: number;
    startTime: number;
    startPanX: number;
    startPanY: number;
    startScale: number;
    startPinchDist: number;
    moved: boolean;
    wasMultiTouch: boolean;
  }>({
    mode: 'none',
    startX: 0,
    startY: 0,
    startTime: 0,
    startPanX: 0,
    startPanY: 0,
    startScale: 1,
    startPinchDist: 0,
    moved: false,
    wasMultiTouch: false,
  });

  const isDoublePageActive = Boolean(prefs.doublePage && prefs.mode !== 'webtoon' && isWideScreen);

  const clampPan = useCallback(
    (x: number, y: number, scale: number) => {
      if (scale <= 1.01) return { x: 0, y: 0 };
      const rect = (pagedViewportRef.current || mainScrollRef.current)?.getBoundingClientRect();
      const maxX = Math.max(80, ((rect?.width || 360) * (scale - 1)) / 2 + 40);
      const maxY = Math.max(80, ((rect?.height || 640) * (scale - 1)) / 2 + 40);
      return {
        x: Math.max(-maxX, Math.min(maxX, x)),
        y: Math.max(-maxY, Math.min(maxY, y)),
      };
    },
    [],
  );

  const resetZoom = useCallback(() => {
    setZoomScale(1);
    setPanOffset({ x: 0, y: 0 });
  }, []);

  const stepZoom = useCallback(
    (delta: number) => {
      setZoomScale((prev) => {
        const next = Math.max(1, Math.min(3.5, Number((prev + delta).toFixed(2))));
        if (next <= 1.02) {
          setPanOffset({ x: 0, y: 0 });
          return 1;
        }
        setPanOffset((p) => clampPan(p.x, p.y, next));
        return next;
      });
    },
    [clampPan],
  );

  const updatePrefs = (patch: Partial<ReaderPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  // WakeLock best-effort
  useEffect(() => {
    if (!prefs.keepAwake || typeof navigator === 'undefined' || !(navigator as any).wakeLock) return;
    let lock: any = null;
    (navigator as any).wakeLock
      .request('screen')
      .then((l: any) => {
        lock = l;
      })
      .catch(() => {});
    return () => {
      try {
        lock?.release?.();
      } catch {}
    };
  }, [prefs.keepAwake]);

  const [fetchedChapters, setFetchedChapters] = useState<any[]>([]);

  useEffect(() => {
    if ((chapters && chapters.length > 0) || !manga?._id) return;
    let cancelled = false;
    void cloudCatalogService.getMangaChaptersOnlyWithCloud(manga).then((list) => {
      if (!cancelled && Array.isArray(list) && list.length > 0) {
        setFetchedChapters(list);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [chapters, manga?._id, manga?.mangadexId, manga?.title, manga?.englishTitle]);

  const activeChaptersList = useMemo(
    () => (chapters && chapters.length > 0 ? chapters : fetchedChapters),
    [chapters, fetchedChapters],
  );

  const sortedChapters = useMemo(() => {
    return [...activeChaptersList].sort(
      (a, b) => (Number(a.chapterNumber) || 0) - (Number(b.chapterNumber) || 0),
    );
  }, [activeChaptersList]);

  const currentIdx = useMemo(
    () =>
      sortedChapters.findIndex(
        (c) => c.id === chapter?.id || String(c.num) === String(chapter?.num),
      ),
    [sortedChapters, chapter?.id, chapter?.num],
  );
  const prevChapter = currentIdx > 0 ? sortedChapters[currentIdx - 1] : null;
  const nextChapter =
    currentIdx >= 0 && currentIdx < sortedChapters.length - 1
      ? sortedChapters[currentIdx + 1]
      : null;

  const revokeBlobUrls = () => {
    blobUrlsRef.current.forEach((u) => {
      try {
        URL.revokeObjectURL(u);
      } catch {}
    });
    blobUrlsRef.current = [];
  };

  const selfHealedRef = useRef<string | null>(null);

  const loadPages = useCallback(async (forceRefresh = false) => {
    revokeBlobUrls();
    setLoading(true);
    setErrorMsg(null);
    setUsedFallbackSet({});
    setUsedAltRecoverySet({});
    setBrokenPageSet({});
    setRetrySeedMap({});
    if (!forceRefresh) {
      setCurrentPage(Math.max(1, initialPage));
    }

    try {
      // Check offline pack first when requested or available
      const resolvedOfflineId =
        offlineItemId ||
        downloadManagerService
          .getSnapshot()
          .find(
            (q) =>
              q.itemType === 'chapter' &&
              q.status === 'completed' &&
              q.hasOfflineFile &&
              q.chapterId === String(chapter.id),
          )?.id;

      if (resolvedOfflineId) {
        const offlineUrls = await downloadManagerService.getOfflineChapterPages(resolvedOfflineId);
        if (offlineUrls && offlineUrls.length > 0) {
          blobUrlsRef.current = offlineUrls;
          setPages(offlineUrls.map((u, idx) => ({ index: idx + 1, url: u })));
          setLoading(false);
          return;
        }
      }

      const loadedPages = await cloudCatalogService.getChapterPagesWithCloud(
        String(chapter.id),
        String(manga?._id || 'unknown'),
        prefs.quality,
        forceRefresh,
      );
      if (Array.isArray(loadedPages) && loadedPages.length > 0) {
        setPages(loadedPages);
      } else {
        setErrorMsg('تعذر تحميل صفحات هذا الفصل حالياً.');
      }
    } catch (pageErr: any) {
      recordTelemetryError({
        source: 'network',
        severity: 'error',
        title: 'فشل تحميل صفحات فصل المانجا',
        message: pageErr?.message || String(pageErr || 'Manga chapter load error'),
        details: `mangaId=${String(manga?._id || 'unknown')} chapterId=${String(chapter?.id || 'unknown')}`,
      });
      setErrorMsg('انقطع الاتصال مؤقتاً أثناء تحميل صفحات الفصل.');
    } finally {
      setLoading(false);
    }
  }, [chapter?.id, manga?._id, offlineItemId, prefs.quality, initialPage]);

  useEffect(() => {
    void loadPages();
    recordUserEngagement();
    return () => {
      revokeBlobUrls();
    };
  }, [loadPages]);

  const preloadedImagesRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const prefetchedChapterIdRef = useRef<string | null>(null);

  // Preload previous + upcoming pages (with retained decode cache) & next chapter at 70% progress
  useEffect(() => {
    if (pages.length === 0) return;
    const dataSaver = getDataSaverEnabled() || prefs.quality === 'saver';
    const aheadCount = dataSaver ? 1 : isDoublePageActive ? 6 : 5;
    const maxCacheSize = dataSaver ? 16 : 36;
    const cache = preloadedImagesRef.current;

    const warmImageUrl = (rawUrl?: string) => {
      if (!rawUrl || rawUrl.startsWith('blob:') || cache.has(rawUrl)) return;
      while (cache.size >= maxCacheSize) {
        const oldestKey = cache.keys().next().value;
        if (oldestKey === undefined) break;
        cache.delete(oldestKey);
      }
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.src = rawUrl;
      if (!dataSaver && typeof img.decode === 'function') {
        img.decode().catch(() => {});
      }
      cache.set(rawUrl, img);
    };

    if (!dataSaver && currentPage > 1) {
      warmImageUrl(pages[currentPage - 2]?.url);
    }
    for (let offset = 1; offset <= aheadCount; offset++) {
      warmImageUrl(pages[currentPage - 1 + offset]?.url);
    }

    const prefetchTriggerPage = Math.max(1, Math.min(pages.length - 1, Math.floor(pages.length * 0.7)));
    if (
      !dataSaver &&
      nextChapter?.id &&
      currentPage >= prefetchTriggerPage &&
      prefetchedChapterIdRef.current !== String(nextChapter.id)
    ) {
      const targetChapterId = String(nextChapter.id);
      prefetchedChapterIdRef.current = targetChapterId;
      void cloudCatalogService
        .getChapterPagesWithCloud(
          targetChapterId,
          String(manga?._id || 'unknown'),
          prefs.quality,
        )
        .then((nextPages) => {
          if (Array.isArray(nextPages)) {
            for (const p of nextPages.slice(0, 6)) {
              warmImageUrl(p?.url);
            }
          }
        })
        .catch(() => {});
    }
  }, [currentPage, pages, isDoublePageActive, prefs.quality, nextChapter?.id, manga?._id]);

  // Track active visible reading time per chapter so instant-scroll/jump bots cannot farm chapter rewards
  useEffect(() => {
    if (!chapter?.id || !user?.id || pages.length === 0) return;
    const chId = chapter.id;
    const minSeconds = getMinChapterReadRewardSeconds(pages.length);
    const id = window.setInterval(() => {
      if (recordedRef.current === chId) {
        window.clearInterval(id);
        return;
      }
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      const next = (chapterDwellSecondsRef.current[chId] || 0) + 2;
      chapterDwellSecondsRef.current[chId] = next;
      if (next >= minSeconds && next - 2 < minSeconds) {
        setDwellTick((t) => t + 1);
      }
    }, 2000);
    return () => window.clearInterval(id);
  }, [chapter?.id, user?.id, pages.length]);

  // Persist reading progress & award chapter XP at >= 80% progress AND minimum active dwell time
  useEffect(() => {
    if (!manga || !chapter || pages.length === 0) return;
    mangaListService.recordReadingHistory(user?.id, {
      mangaId: String(manga._id),
      mangadexId: manga.mangadexId || null,
      title: manga.title,
      posterUrl: manga.posterUrl || '',
      mediaFormat: manga.mediaFormat,
      originLabel: manga.originLabel,
      chapterId: chapter.id,
      chapterNum: String(chapter.num),
      chapterTitle: chapter.title,
      pageIndex: currentPage,
      totalPages: pages.length,
      updatedAt: Date.now(),
    });

    const thresholdPage = Math.max(1, Math.floor(pages.length * 0.8));
    const minDwellSeconds = getMinChapterReadRewardSeconds(pages.length);
    const activeDwell = chapterDwellSecondsRef.current[chapter.id] || 0;
    if (
      currentPage >= thresholdPage &&
      activeDwell >= minDwellSeconds &&
      user?.id &&
      recordedRef.current !== chapter.id
    ) {
      recordedRef.current = chapter.id;
      void recordChapterRead(
        user.id,
        {
          _id: String(manga._id),
          title: manga.title,
          posterUrl: manga.posterUrl || '',
          mediaFormat: manga.mediaFormat,
          countryOfOrigin: manga.countryOfOrigin,
          releaseYear: manga.releaseYear,
          chaptersCount: manga.chaptersCount || sortedChapters.length,
        },
        Number(chapter.chapterNumber || chapter.num || 1),
        currentPage,
      );
    }
  }, [currentPage, pages.length, manga, chapter, user?.id, sortedChapters.length, dwellTick]);

  // Webtoon scroll observer scoped inside pinned mainScrollRef
  useEffect(() => {
    if (prefs.mode !== 'webtoon' || pages.length === 0) return;
    const obs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const pIdx = Number((entry.target as HTMLElement).dataset.pageIndex);
            if (pIdx > 0) setCurrentPage(pIdx);
          }
        }
      },
      { root: mainScrollRef.current, threshold: 0.35 },
    );

    Object.values(webtoonRefs.current).forEach((el) => {
      if (el instanceof HTMLElement) obs.observe(el);
    });
    return () => obs.disconnect();
  }, [prefs.mode, pages]);

  const pageStep = isDoublePageActive ? 2 : 1;

  const prevPageIndex = currentPage > 1 ? Math.max(1, currentPage - pageStep) : null;
  const lastVisiblePage = isDoublePageActive
    ? Math.min(pages.length, currentPage + 1)
    : currentPage;
  const nextPageIndex =
    pages.length > 0 && lastVisiblePage < pages.length
      ? Math.min(pages.length, currentPage + pageStep)
      : null;

  const goNextPage = useCallback(() => {
    if (nextPageIndex !== null) {
      setCurrentPage(nextPageIndex);
      resetZoom();
    } else if (nextChapter) {
      resetZoom();
      onSelectChapter(nextChapter);
    }
  }, [nextPageIndex, nextChapter, onSelectChapter, resetZoom]);

  const goPrevPage = useCallback(() => {
    if (prevPageIndex !== null) {
      setCurrentPage(prevPageIndex);
      resetZoom();
    } else if (prevChapter) {
      resetZoom();
      onSelectChapter(prevChapter);
    }
  }, [prevPageIndex, prevChapter, onSelectChapter, resetZoom]);

  // Reset zoom & snap timers when chapter changes
  useEffect(() => {
    resetZoom();
    setDragOffsetX(0);
    setSnapAnimating(false);
    setIsDraggingTrack(false);
    return () => {
      if (snapTimerRef.current) {
        window.clearTimeout(snapTimerRef.current);
        snapTimerRef.current = null;
      }
    };
  }, [chapter?.id, resetZoom]);

  // Reset chapter picker window when closing or changing filter
  useEffect(() => {
    if (!showChapterPicker) {
      setChapterPickerRadius(60);
      return;
    }
    const t = window.setTimeout(() => {
      activeChapterBtnRef.current?.scrollIntoView({ block: 'center', behavior: 'instant' as any });
    }, 60);
    return () => window.clearTimeout(t);
  }, [showChapterPicker]);

  const displayedChapters = useMemo(() => {
    const q = chapterSearch.trim().toLowerCase();
    const base = chapterSortDesc ? [...sortedChapters].reverse() : sortedChapters;
    if (!q) return base;
    return base.filter((c) => {
      const numStr = String(c.num || c.chapterNumber || '').toLowerCase();
      const titleStr = String(c.title || '').toLowerCase();
      return numStr.includes(q) || titleStr.includes(q);
    });
  }, [sortedChapters, chapterSearch, chapterSortDesc]);

  const chapterWindow = useMemo(() => {
    if (chapterSearch.trim() || displayedChapters.length <= chapterPickerRadius * 2 + 20) {
      return { items: displayedChapters, hiddenBefore: 0, hiddenAfter: 0 };
    }
    const activeIdx = displayedChapters.findIndex(
      (c) => c.id === chapter?.id || String(c.num) === String(chapter?.num),
    );
    const center = activeIdx >= 0 ? activeIdx : 0;
    const start = Math.max(0, center - chapterPickerRadius);
    const end = Math.min(displayedChapters.length, center + chapterPickerRadius + 1);
    return {
      items: displayedChapters.slice(start, end),
      hiddenBefore: start,
      hiddenAfter: displayedChapters.length - end,
    };
  }, [displayedChapters, chapterSearch, chapterPickerRadius, chapter?.id, chapter?.num]);

  // Keyboard & Smart TV Remote navigation across paged and webtoon modes
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (prefs.mode === 'webtoon') return;
      if (showComments || showSettings || showChapterPicker) return;
      const active = document.activeElement as HTMLElement | null;
      const tag = active?.tagName?.toLowerCase() || '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || active?.isContentEditable) return;

      const isRtl = prefs.mode === 'paged-rtl';
      // Zoom shortcuts work globally
      if (e.key === '+' || e.key === '=') {
        stepZoom(0.4);
      } else if (e.key === '-') {
        stepZoom(-0.4);
      } else if (e.key === '0') {
        resetZoom();
      } else if (active?.tagName?.toLowerCase() !== 'button' && active?.tagName?.toLowerCase() !== 'input') {
        // Fallback desktop arrow navigation when HUD buttons aren't focused
        if (e.key === 'ArrowLeft') {
          isRtl ? goNextPage() : goPrevPage();
        } else if (e.key === 'ArrowRight') {
          isRtl ? goPrevPage() : goNextPage();
        }
      }
    };

    const onRemoteAction = (ev: Event) => {
      const detail = (ev as CustomEvent<RemoteActionDetail>).detail;
      if (!detail) return;
      const { action } = detail;

      if (action === 'back') {
        ev.preventDefault();
        if (showChapterPicker) {
          setShowChapterPicker(false);
        } else if (showSettings) {
          setShowSettings(false);
        } else if (showComments) {
          setShowComments(false);
        } else {
          onBack();
        }
        return;
      }

      if (showComments || showSettings || showChapterPicker) return;

      if (action === 'next' && nextChapter) {
        ev.preventDefault();
        resetZoom();
        onSelectChapter(nextChapter);
        return;
      }
      if (action === 'prev' && prevChapter) {
        ev.preventDefault();
        resetZoom();
        onSelectChapter(prevChapter);
        return;
      }
      if (action === 'menu' || action === 'info' || action === 'select') {
        ev.preventDefault();
        setHudVisible((v) => !v);
        return;
      }

      if (prefs.mode === 'webtoon') {
        const scroller = mainScrollRef.current;
        if (!scroller) return;
        const stepPx = Math.max(240, Math.round((scroller.clientHeight || window.innerHeight) * 0.44));
        if (action === 'up' && scroller.scrollTop > 8) {
          ev.preventDefault();
          scroller.scrollBy({ top: -stepPx, behavior: 'smooth' });
        } else if (
          action === 'down' &&
          scroller.scrollTop + scroller.clientHeight < scroller.scrollHeight - 12
        ) {
          ev.preventDefault();
          scroller.scrollBy({ top: stepPx, behavior: 'smooth' });
        } else if (action === 'left' || action === 'right') {
          ev.preventDefault();
          scroller.scrollBy({ top: action === 'left' ? stepPx : -stepPx, behavior: 'smooth' });
        }
        return;
      }

      // Paged RTL / LTR
      const isRtl = prefs.mode === 'paged-rtl';
      if (action === 'left') {
        ev.preventDefault();
        isRtl ? goNextPage() : goPrevPage();
      } else if (action === 'right') {
        ev.preventDefault();
        isRtl ? goPrevPage() : goNextPage();
      }
    };

    window.addEventListener('keydown', onKey);
    window.addEventListener(REMOTE_ACTION_EVENT, onRemoteAction as EventListener);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener(REMOTE_ACTION_EVENT, onRemoteAction as EventListener);
    };
  }, [
    prefs.mode,
    showComments,
    showSettings,
    showChapterPicker,
    goNextPage,
    goPrevPage,
    nextChapter,
    prevChapter,
    onSelectChapter,
    onBack,
    stepZoom,
    resetZoom,
  ]);

  // Focus reader canvas initially on TV/remote mode so D-Pad page turning works right away
  useEffect(() => {
    if (loading || pages.length === 0 || showComments || showSettings || showChapterPicker) return;
    if (display.isTv || document.documentElement.dataset.inputMode === 'remote') {
      const active = document.activeElement;
      if (!active || active === document.body) {
        try {
          mainScrollRef.current?.focus({ preventScroll: true });
        } catch {}
      }
    }
  }, [loading, pages.length, display.isTv, showComments, showSettings, showChapterPicker]);

  // Auto-hide reader top/bottom HUD after 4s of inactivity while reading
  useEffect(() => {
    if (!hudVisible || showSettings || showComments || showChapterPicker || loading || errorMsg) return;
    let timerId: number | null = null;
    const armIdleHide = () => {
      if (timerId) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        setHudVisible(false);
      }, 4000);
    };
    armIdleHide();
    const events: Array<keyof WindowEventMap> = ['pointerdown', 'touchstart', 'scroll', 'keydown'];
    events.forEach((ev) => window.addEventListener(ev, armIdleHide, { passive: true, capture: true }));
    return () => {
      if (timerId) window.clearTimeout(timerId);
      events.forEach((ev) => window.removeEventListener(ev, armIdleHide, { capture: true } as any));
    };
  }, [hudVisible, showSettings, showComments, showChapterPicker, loading, errorMsg]);

  const handleViewportDoubleTap = useCallback(
    (clientX: number, clientY: number) => {
      if (zoomScale > 1.05) {
        resetZoom();
        return;
      }
      const nextScale = 2.2;
      const rect = (pagedViewportRef.current || mainScrollRef.current)?.getBoundingClientRect();
      if (rect && prefs.mode !== 'webtoon') {
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dx = (cx - clientX) * 0.85;
        const dy = (cy - clientY) * 0.85;
        setZoomScale(nextScale);
        setPanOffset(clampPan(dx, dy, nextScale));
      } else {
        setZoomScale(nextScale);
      }
    },
    [zoomScale, resetZoom, prefs.mode, clampPan],
  );

  const handleTapZoneAction = useCallback(
    (clientX: number) => {
      const now = Date.now();
      const dxTap = Math.abs(clientX - lastTapRef.current.x);
      if (now - lastTapRef.current.time < 270 && dxTap < 36) {
        lastTapRef.current = { time: 0, x: 0, y: 0 };
        handleViewportDoubleTap(clientX, window.innerHeight / 2);
        return;
      }
      lastTapRef.current = { time: now, x: clientX, y: 0 };

      if (prefs.mode !== 'webtoon' && zoomScale <= 1.02 && pagedViewportRef.current) {
        const rect = pagedViewportRef.current.getBoundingClientRect();
        const relX = (clientX - rect.left) / Math.max(1, rect.width);
        const isRtl = prefs.mode === 'paged-rtl';
        if (relX <= 0.24) {
          isRtl ? goNextPage() : goPrevPage();
          return;
        }
        if (relX >= 0.76) {
          isRtl ? goPrevPage() : goNextPage();
          return;
        }
      }
      setHudVisible((v) => !v);
    },
    [prefs.mode, zoomScale, handleViewportDoubleTap, goNextPage, goPrevPage],
  );

  const getTouchDistance = (t1: React.Touch, t2: React.Touch) =>
    Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);

  const commitSwipeResult = useCallback(
    (finalDx: number, elapsedMs: number) => {
      const vpWidth = pagedViewportRef.current?.clientWidth || window.innerWidth || 360;
      const isRtl = prefs.mode === 'paged-rtl';
      const velocity = finalDx / Math.max(1, elapsedMs);
      const triggerThreshold = Math.min(92, vpWidth * 0.22);

      const canGoLeftSlot = isRtl
        ? Boolean(nextPageIndex !== null || nextChapter)
        : Boolean(prevPageIndex !== null || prevChapter);
      const canGoRightSlot = isRtl
        ? Boolean(prevPageIndex !== null || prevChapter)
        : Boolean(nextPageIndex !== null || nextChapter);

      const pullLeftSlot = finalDx > triggerThreshold || (velocity > 0.38 && finalDx > 24);
      const pullRightSlot = finalDx < -triggerThreshold || (velocity < -0.38 && finalDx < -24);

      if (snapTimerRef.current) {
        window.clearTimeout(snapTimerRef.current);
        snapTimerRef.current = null;
      }

      if (pullLeftSlot && canGoLeftSlot) {
        setSnapAnimating(true);
        setDragOffsetX(vpWidth);
        snapTimerRef.current = window.setTimeout(() => {
          setSnapAnimating(false);
          setDragOffsetX(0);
          isRtl ? goNextPage() : goPrevPage();
        }, 190);
      } else if (pullRightSlot && canGoRightSlot) {
        setSnapAnimating(true);
        setDragOffsetX(-vpWidth);
        snapTimerRef.current = window.setTimeout(() => {
          setSnapAnimating(false);
          setDragOffsetX(0);
          isRtl ? goPrevPage() : goNextPage();
        }, 190);
      } else {
        setSnapAnimating(true);
        setDragOffsetX(0);
        snapTimerRef.current = window.setTimeout(() => {
          setSnapAnimating(false);
        }, 180);
      }
    },
    [prefs.mode, nextPageIndex, nextChapter, prevPageIndex, prevChapter, goNextPage, goPrevPage],
  );

  const handleReaderTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (snapAnimating) return;
    if (e.touches.length === 2) {
      const dist = getTouchDistance(e.touches[0], e.touches[1]);
      gestureRef.current = {
        ...gestureRef.current,
        mode: 'pinch',
        startScale: zoomScale,
        startPinchDist: Math.max(1, dist),
        moved: true,
        wasMultiTouch: true,
      };
      setIsDraggingTrack(false);
      setDragOffsetX(0);
      return;
    }

    if (e.touches.length === 1) {
      const t = e.touches[0];
      const zoomedIn = zoomScale > 1.02;
      gestureRef.current = {
        mode: prefs.mode === 'webtoon' ? (zoomedIn ? 'webtoon-pan' : 'none') : zoomedIn ? 'pan' : 'swipe',
        startX: t.clientX,
        startY: t.clientY,
        startTime: Date.now(),
        startPanX: panOffset.x,
        startPanY: panOffset.y,
        startScale: zoomScale,
        startPinchDist: 0,
        moved: false,
        wasMultiTouch: false,
      };
    }
  };

  const handleReaderTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (e.touches.length === 2) {
      if (g.mode !== 'pinch') {
        g.mode = 'pinch';
        g.startScale = zoomScale;
        g.startPinchDist = Math.max(1, getTouchDistance(e.touches[0], e.touches[1]));
      }
      const dist = getTouchDistance(e.touches[0], e.touches[1]);
      const nextScale = Math.max(1, Math.min(3.5, g.startScale * (dist / g.startPinchDist)));
      setZoomScale(nextScale);
      if (nextScale <= 1.02) {
        setPanOffset({ x: 0, y: 0 });
      } else {
        setPanOffset((p) => clampPan(p.x, p.y, nextScale));
      }
      g.moved = true;
      g.wasMultiTouch = true;
      return;
    }

    if (e.touches.length !== 1 || g.wasMultiTouch) return;
    const t = e.touches[0];
    const dx = t.clientX - g.startX;
    const dy = t.clientY - g.startY;
    if (Math.hypot(dx, dy) > 8) g.moved = true;

    if (g.mode === 'pan') {
      setPanOffset(clampPan(g.startPanX + dx, g.startPanY + dy, zoomScale));
      return;
    }

    if (g.mode === 'swipe' && prefs.mode !== 'webtoon') {
      if (!isDraggingTrack && Math.abs(dx) > 6 && Math.abs(dx) >= Math.abs(dy) * 0.8) {
        setIsDraggingTrack(true);
      }
      if (isDraggingTrack || Math.abs(dx) > 6) {
        const isRtl = prefs.mode === 'paged-rtl';
        const hasLeftDest = isRtl
          ? Boolean(nextPageIndex !== null || nextChapter)
          : Boolean(prevPageIndex !== null || prevChapter);
        const hasRightDest = isRtl
          ? Boolean(prevPageIndex !== null || prevChapter)
          : Boolean(nextPageIndex !== null || nextChapter);

        const dampedDx =
          (dx > 0 && !hasLeftDest) || (dx < 0 && !hasRightDest) ? dx * 0.28 : dx;
        setDragOffsetX(dampedDx);
      }
    }
  };

  const handleReaderTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    lastTouchHandledAtRef.current = Date.now();

    if (g.mode === 'pinch') {
      if (zoomScale <= 1.05) resetZoom();
      if (e.touches.length === 0) {
        g.mode = 'none';
        g.wasMultiTouch = false;
      }
      return;
    }

    if (g.mode === 'swipe' && isDraggingTrack) {
      setIsDraggingTrack(false);
      commitSwipeResult(dragOffsetX, Date.now() - g.startTime);
      g.mode = 'none';
      return;
    }

    setIsDraggingTrack(false);
    if (!g.moved && !g.wasMultiTouch && e.changedTouches.length > 0) {
      handleTapZoneAction(e.changedTouches[0].clientX);
    }
    g.mode = 'none';
  };

  const handleReaderMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 || snapAnimating) return;
    if (Date.now() - lastTouchHandledAtRef.current < 450) return;
    if (prefs.mode === 'webtoon' && zoomScale <= 1.02) return;
    const zoomedIn = zoomScale > 1.02;
    gestureRef.current = {
      mode: zoomedIn ? 'pan' : 'swipe',
      startX: e.clientX,
      startY: e.clientY,
      startTime: Date.now(),
      startPanX: panOffset.x,
      startPanY: panOffset.y,
      startScale: zoomScale,
      startPinchDist: 0,
      moved: false,
      wasMultiTouch: false,
    };
  };

  const handleReaderMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (g.mode !== 'pan' && g.mode !== 'swipe') return;
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    if (Math.hypot(dx, dy) > 6) g.moved = true;
    if (g.mode === 'pan') {
      setPanOffset(clampPan(g.startPanX + dx, g.startPanY + dy, zoomScale));
    } else if (g.mode === 'swipe' && prefs.mode !== 'webtoon') {
      if (!isDraggingTrack && Math.abs(dx) > 6) setIsDraggingTrack(true);
      if (Math.abs(dx) > 6) {
        const isRtl = prefs.mode === 'paged-rtl';
        const hasLeftDest = isRtl
          ? Boolean(nextPageIndex !== null || nextChapter)
          : Boolean(prevPageIndex !== null || prevChapter);
        const hasRightDest = isRtl
          ? Boolean(prevPageIndex !== null || prevChapter)
          : Boolean(nextPageIndex !== null || nextChapter);
        const dampedDx =
          (dx > 0 && !hasLeftDest) || (dx < 0 && !hasRightDest) ? dx * 0.28 : dx;
        setDragOffsetX(dampedDx);
      }
    }
  };

  const handleReaderMouseUp = (e: React.MouseEvent<HTMLDivElement>) => {
    if (Date.now() - lastTouchHandledAtRef.current < 450) return;
    const g = gestureRef.current;
    if (g.mode === 'swipe' && isDraggingTrack) {
      setIsDraggingTrack(false);
      commitSwipeResult(dragOffsetX, Date.now() - g.startTime);
      g.mode = 'none';
      return;
    }
    const wasMoved = g.moved;
    g.mode = 'none';
    setIsDraggingTrack(false);
    if (!wasMoved) {
      handleTapZoneAction(e.clientX);
    }
  };

  const handleToggleDoublePage = () => {
    if (isDoublePageActive) {
      updatePrefs({ doublePage: false });
    } else {
      updatePrefs({
        doublePage: true,
        mode: prefs.mode === 'webtoon' ? 'paged-rtl' : prefs.mode,
      });
    }
  };

  const commentThreadId = `m:${String(manga?._id || '').slice(0, 48)}:ch:${String(chapter?.num || '1').slice(0, 16)}`;

  const loadChapterComments = useCallback(async () => {
    setCommentsLoading(true);
    try {
      const list = await getComments(commentThreadId);
      setComments(list);
    } finally {
      setCommentsLoading(false);
    }
  }, [commentThreadId]);

  useEffect(() => {
    if (showComments) {
      void loadChapterComments();
    }
  }, [showComments, loadChapterComments]);

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return signIn();
    if (!newComment.trim() || submittingComment) return;
    setSubmittingComment(true);
    try {
      await addComment({
        animeId: commentThreadId,
        userId: user.id,
        userDisplayName: userData?.displayName || user.displayName || 'قارئ أوتاكو',
        userPhotoUrl: user.photoURL || undefined,
        text: newComment.trim(),
        likes: 0,
        dislikes: 0,
        isSpoiler,
        equippedAvatar: userData?.equippedAvatar || null,
        equippedFrame: userData?.equippedFrame || null,
        equippedTitle: userData?.equippedTitle || null,
        equippedBadge: userData?.equippedBadge || null,
      });
      setNewComment('');
      setIsSpoiler(false);
      void loadChapterComments();
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleReplyComment = async (parentId: string, text: string, spoiler: boolean) => {
    if (!user) return signIn();
    const newId = await addComment({
      animeId: commentThreadId,
      parentCommentId: parentId,
      userId: user.id,
      userDisplayName: userData?.displayName || user.displayName || 'قارئ أوتاكو',
      userPhotoUrl: user.photoURL || undefined,
      text: text.trim(),
      likes: 0,
      dislikes: 0,
      isSpoiler: spoiler,
      equippedAvatar: userData?.equippedAvatar || null,
      equippedFrame: userData?.equippedFrame || null,
      equippedTitle: userData?.equippedTitle || null,
      equippedBadge: userData?.equippedBadge || null,
    });
    const parentComment = comments.find((c) => c.id === parentId);
    const mangaIdStr = String(manga?._id || '').trim();
    if (parentComment && parentComment.userId && parentComment.userId !== user.id && mangaIdStr) {
      void import('../services/notificationsService')
        .then(({ notificationsService }) =>
          notificationsService.createUserNotification(parentComment.userId, {
            title: '💬 رد جديد على تعليقك!',
            body: `${userData?.displayName || user.displayName || 'متابع'} رد على تعليقك في الفصل ${chapter?.num || ''}: "${text.trim().slice(0, 50)}"`,
            type: 'social',
            imageUrl: manga?.posterUrl || undefined,
            linkTo: `manga_details:${mangaIdStr}`,
            metadata: { mangaId: mangaIdStr, commentId: newId },
          }),
        )
        .catch(() => {});
    }
    void loadChapterComments();
  };

  const topLevelComments = useMemo(
    () => comments.filter((c) => !c.parentCommentId),
    [comments],
  );
  const repliesByParent = useMemo(() => {
    const map: Record<string, Comment[]> = {};
    comments.forEach((c) => {
      if (c.parentCommentId) {
        if (!map[c.parentCommentId]) map[c.parentCommentId] = [];
        map[c.parentCommentId].push(c);
      }
    });
    return map;
  }, [comments]);

  const bgClass =
    prefs.bg === 'sepia'
      ? 'bg-[#f5f1e8] text-stone-900'
      : prefs.bg === 'dark'
        ? 'bg-[#141418] text-white'
        : 'theme-keep-dark bg-black text-white';

  const resolveReaderImgUrl = (raw?: string) => {
    const val = String(raw || '').trim();
    if (!val) return '';
    return val.startsWith('/api/') ? resolveApiUrl(val) : val;
  };

  const synthesizeAltRecoveryUrl = (primaryUrl: string): string | null => {
    if (!primaryUrl || primaryUrl.startsWith('blob:') || primaryUrl.startsWith('data:')) return null;
    try {
      if (primaryUrl.includes('/api/manga/image-proxy')) {
        const parsed = new URL(primaryUrl, window.location.origin);
        const inner = parsed.searchParams.get('url');
        if (inner && /^https?:\/\//i.test(inner)) return inner;
      } else if (/^https?:\/\//i.test(primaryUrl)) {
        return resolveApiUrl(`/api/manga/image-proxy?url=${encodeURIComponent(primaryUrl)}`);
      }
    } catch {}
    return null;
  };

  const getPageSrc = (p: { index: number; url: string; fallbackUrl?: string }) => {
    const primary = resolveReaderImgUrl(p.url);
    const fallback = resolveReaderImgUrl(p.fallbackUrl);
    let base = primary;
    if (usedAltRecoverySet[p.index]) {
      base = synthesizeAltRecoveryUrl(usedFallbackSet[p.index] && fallback ? fallback : primary) || fallback || primary;
    } else if (usedFallbackSet[p.index] && fallback && fallback !== primary) {
      base = fallback;
    }
    const seed = retrySeedMap[p.index];
    if (!seed || base.startsWith('blob:') || base.startsWith('data:')) return base;
    return `${base}${base.includes('?') ? '&' : '?'}r=${seed}`;
  };

  const handlePageError = (p: { index: number; url: string; fallbackUrl?: string }) => {
    const primary = resolveReaderImgUrl(p.url);
    const fallback = resolveReaderImgUrl(p.fallbackUrl);
    if (!usedFallbackSet[p.index] && fallback && fallback !== primary) {
      setUsedFallbackSet((prev) => ({ ...prev, [p.index]: true }));
      return;
    }
    const altUrl = synthesizeAltRecoveryUrl(usedFallbackSet[p.index] && fallback ? fallback : primary);
    if (!usedAltRecoverySet[p.index] && altUrl && altUrl !== primary && altUrl !== fallback) {
      setUsedAltRecoverySet((prev) => ({ ...prev, [p.index]: true }));
      return;
    }
    setBrokenPageSet((prev) => {
      const next = { ...prev, [p.index]: true };
      const brokenCount = Object.values(next).filter(Boolean).length;
      if (brokenCount >= 1 && chapter?.id && selfHealedRef.current !== String(chapter.id)) {
        selfHealedRef.current = String(chapter.id);
        void cloudCatalogService
          .reportBrokenChapterPages(String(chapter.id), prefs.quality)
          .then(() => loadPages(true));
      }
      return next;
    });
  };

  const handleRetryPage = (pageIdx: number) => {
    setBrokenPageSet((prev) => ({ ...prev, [pageIdx]: false }));
    setUsedFallbackSet((prev) => ({ ...prev, [pageIdx]: false }));
    setUsedAltRecoverySet((prev) => ({ ...prev, [pageIdx]: false }));
    setRetrySeedMap((prev) => ({ ...prev, [pageIdx]: Date.now() }));
  };

  const scrollToWebtoonPage = (pageIdx: number) => {
    setCurrentPage(pageIdx);
    const el = webtoonRefs.current[pageIdx];
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const activePagedObj = pages[currentPage - 1];
  const secondPagedObj = isDoublePageActive ? pages[currentPage] : undefined;
  const pageRangeText =
    isDoublePageActive && secondPagedObj
      ? `${currentPage}-${currentPage + 1}`
      : `${currentPage}`;

  const renderPagedImage = (
    pageObj: { index: number; url: string; fallbackUrl?: string },
    allowZoomTransform: boolean,
    loadingMode: 'eager' | 'lazy' = 'eager',
    priorityMode: 'high' | 'low' | 'auto' = 'auto',
  ) => {
    if (brokenPageSet[pageObj.index]) {
      return (
        <div
          onClick={(e) => e.stopPropagation()}
          onTouchEnd={(e) => e.stopPropagation()}
          className="flex flex-col items-center justify-center gap-3 p-6 w-full h-full"
        >
          <p className="text-xs font-bold opacity-80 tabular-nums">
            تعذر تحميل الصفحة {pageObj.index}
          </p>
          <button
            type="button"
            onClick={() => handleRetryPage(pageObj.index)}
            className="min-h-[42px] px-5 rounded-xl bg-[#FF1744] text-white text-xs font-black flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw size={14} />
            <span>إعادة المحاولة</span>
          </button>
        </div>
      );
    }

    return (
      <MangaPageImage
        src={getPageSrc(pageObj)}
        alt={`صفحة ${pageObj.index}`}
        loading={loadingMode}
        fetchPriority={priorityMode}
        onError={() => handlePageError(pageObj)}
        style={
          allowZoomTransform && zoomScale > 1.01
            ? {
                transform: `translate3d(${panOffset.x}px, ${panOffset.y}px, 0) scale(${zoomScale})`,
                transformOrigin: 'center center',
                transition: gestureRef.current.mode === 'pan' || gestureRef.current.mode === 'pinch' ? 'none' : 'transform 120ms ease-out',
              }
            : undefined
        }
        className="max-w-full max-h-full w-auto h-auto object-contain select-none will-change-transform"
      />
    );
  };

  const renderSpreadAt = (startIdx: number | null, boundaryChapter: any, boundaryLabel: string, allowZoom: boolean) => {
    if (startIdx === null) {
      if (!boundaryChapter) {
        return <div className="w-full h-full" />;
      }
      return (
        <div className="w-full h-full flex flex-col items-center justify-center gap-2 px-6 text-center opacity-80">
          <div className="w-12 h-12 rounded-2xl bg-white/10 flex items-center justify-center text-amber-300">
            <BookOpen size={22} />
          </div>
          <p className="text-sm font-black">{boundaryLabel}</p>
          <p className="text-xs font-bold opacity-75 tabular-nums">
            الفصل {boundaryChapter.num}
            {boundaryChapter.title && !String(boundaryChapter.title).includes(String(boundaryChapter.num))
              ? ` · ${boundaryChapter.title}`
              : ''}
          </p>
        </div>
      );
    }

    const first = pages[startIdx - 1];
    const second = isDoublePageActive ? pages[startIdx] : undefined;
    if (!first) return <div className="w-full h-full" />;

    if (isDoublePageActive && second) {
      return (
        <div
          dir={prefs.mode === 'paged-rtl' ? 'rtl' : 'ltr'}
          style={
            allowZoom && zoomScale > 1.01
              ? {
                  transform: `translate3d(${panOffset.x}px, ${panOffset.y}px, 0) scale(${zoomScale})`,
                  transformOrigin: 'center center',
                }
              : undefined
          }
          className="w-full max-w-6xl h-full min-h-0 grid grid-cols-2 gap-1.5 md:gap-3 items-center justify-items-center"
        >
          <div className="w-full h-full min-h-0 flex items-center justify-center overflow-hidden">
            {renderPagedImage(first, false, 'eager', allowZoom ? 'high' : 'low')}
          </div>
          <div className="w-full h-full min-h-0 flex items-center justify-center overflow-hidden">
            {renderPagedImage(second, false, 'eager', allowZoom ? 'high' : 'low')}
          </div>
        </div>
      );
    }

    return (
      <div className="w-full h-full min-h-0 flex items-center justify-center overflow-hidden">
        {renderPagedImage(first, allowZoom, 'eager', allowZoom ? 'high' : 'low')}
      </div>
    );
  };

  return (
    <div
      className={`h-[var(--vv-height,100dvh)] w-full ${bgClass} relative overflow-hidden select-none`}
      style={{ filter: prefs.brightness !== 100 ? `brightness(${prefs.brightness}%)` : undefined }}
      dir="rtl"
    >
      {/* Top Pinned Dynamic Bar */}
      <AnimatePresence>
        {hudVisible && (() => {
          const barGeo = computeCutoutBarGeometry(display, {
            minLeftZonePx: 140,
            minRightZonePx: 120,
            compactMinLeftPx: 112,
            compactMinRightPx: 96,
            minTotalRowWidth: 260,
            rowHeight: 40,
          });
          const isFlankCenter =
            !display.isWideOrUnfolded &&
            !display.isLandscapePhone &&
            barGeo.mode === 'flank-center';
          return (
          <motion.header
            initial={{ opacity: 0, y: -18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -18 }}
            transition={{ duration: 0.16 }}
            style={{
              paddingTop: `${Math.max(barGeo.headerTopPx, display.overscanY)}px`,
              paddingLeft: `${Math.max(barGeo.paddingLeftPx, display.overscanX)}px`,
              paddingRight: `${Math.max(barGeo.paddingRightPx, display.overscanX)}px`,
            }}
            className="theme-keep-dark fixed top-0 inset-x-0 z-40 bg-black/90 backdrop-blur-md border-b border-white/10 pb-2"
          >
            {isFlankCenter ? (
              <div dir="rtl" className="max-w-6xl mx-auto min-h-[40px] pt-0.5 text-right leading-snug after:content-[''] after:block after:clear-both">
                <div
                  dir="ltr"
                  style={{
                    float: 'left',
                    width: `${barGeo.leftZoneWidth + barGeo.cutoutSpacerWidth}px`,
                    minHeight: '40px',
                  }}
                  className="flex items-center justify-between gap-1 pl-1"
                >
                  <div className="flex items-center justify-start gap-1 sm:gap-1.5 min-w-0">
                    {isWideScreen && (
                      <button
                        type="button"
                        onClick={handleToggleDoublePage}
                        title="العرض المزدوج (صفحتان معاً)"
                        aria-label="العرض المزدوج للشاشة الكبيرة"
                        aria-pressed={isDoublePageActive}
                        className={`min-h-[42px] px-2.5 sm:px-3 rounded-xl text-xs font-black flex items-center gap-1.5 transition cursor-pointer ${
                          isDoublePageActive
                            ? 'bg-amber-400 border-amber-400 text-black shadow-md shadow-amber-500/20' : 'bg-neutral-900 hover:bg-neutral-800 text-neutral-200 hover:text-white'}`}
                      >
                        <Columns2 size={16} strokeWidth={2.2} />
                        <span className="hidden md:inline">عرض مزدوج</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowComments(true)}
                      aria-label="تعليقات الفصل"
                      className="min-w-[42px] min-h-[42px] rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white flex items-center justify-center cursor-pointer shrink-0 transition"
                    >
                      <MessageCircle size={17} />
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowSettings(true)}
                      aria-label="إعدادات القراءة"
                      className="min-w-[42px] min-h-[42px] rounded-xl bg-neutral-900 hover:bg-neutral-800 text-amber-300 flex items-center justify-center cursor-pointer shrink-0 transition"
                    >
                      <SlidersHorizontal size={17} />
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
                    type="button"
                    data-tv-back="true"
                    onClick={onBack}
                    aria-label="رجوع"
                    className="min-w-[42px] min-h-[42px] rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white inline-flex items-center justify-center align-middle ml-2 cursor-pointer transition"
                  >
                    <ChevronRight size={20} />
                  </button>
                  <h1 className="inline align-middle text-xs sm:text-sm font-black text-white whitespace-normal leading-tight">
                    {manga?.title}
                  </h1>
                  <div className="inline-flex flex-wrap items-center gap-1.5 mr-2 align-middle mt-0.5">
                    <button
                      type="button"
                      onClick={() => setShowChapterPicker(true)}
                      aria-label="عرض قائمة الفصول للانتقال السريع"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-[11px] font-black text-amber-300 transition cursor-pointer shrink-0 tabular-nums"
                    >
                      <span>
                        الفصل {chapter?.num}
                        {(() => {
                          const raw = chapter?.title ? String(chapter.title).trim() : '';
                          const cleaned = raw
                            .replace(/^(?:chapter|ch\.?|الفصل)\s*\d+(?:\.\d+)?\s*(?:[:\-–—|·]\s*)?/i, '')
                            .replace(/^[:\-–—|·]\s*/, '')
                            .trim();
                          return cleaned && !/^\d+(?:\.\d+)?$/.test(cleaned) && cleaned !== String(chapter?.num || '').trim()
                            ? ` : ${cleaned}`
                            : '';
                        })()}
                      </span>
                      <ChevronDown size={13} />
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div dir="ltr" className="max-w-6xl mx-auto flex items-center justify-between gap-2 pt-0.5">
                <div className="flex items-center justify-start gap-1.5 shrink-0 min-w-0">
                  {isWideScreen && (
                    <button
                      type="button"
                      onClick={handleToggleDoublePage}
                      title="العرض المزدوج (صفحتان معاً)"
                      aria-label="العرض المزدوج للشاشة الكبيرة"
                      aria-pressed={isDoublePageActive}
                      className={`min-h-[42px] px-2.5 sm:px-3 rounded-xl text-xs font-black flex items-center gap-1.5 transition cursor-pointer ${
                        isDoublePageActive
                          ? 'bg-amber-400 border-amber-400 text-black shadow-md shadow-amber-500/20' : 'bg-neutral-900 hover:bg-neutral-800 text-neutral-200 hover:text-white'}`}
                    >
                      <Columns2 size={16} strokeWidth={2.2} />
                      <span className="hidden md:inline">عرض مزدوج</span>
                    </button>
                  )}

                  <div className="flex items-center rounded-xl bg-neutral-900 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => stepZoom(-0.4)}
                      disabled={zoomScale <= 1.01}
                      aria-label="تصغير الصفحة"
                      className="w-10 min-h-[42px] hover:bg-neutral-800 disabled:opacity-35 text-white flex items-center justify-center cursor-pointer transition"
                    >
                      <ZoomOut size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => (zoomScale > 1.02 ? resetZoom() : stepZoom(1.0))}
                      aria-label="نسبة التكبير الحالية"
                      className="min-h-[42px] px-1.5 text-[10px] font-black text-amber-300 hover:bg-neutral-800 tabular-nums cursor-pointer transition min-w-[40px]"
                    >
                      {Math.round(zoomScale * 100)}%
                    </button>
                    <button
                      type="button"
                      onClick={() => stepZoom(0.4)}
                      disabled={zoomScale >= 3.45}
                      aria-label="تكبير الصفحة"
                      className="w-10 min-h-[42px] hover:bg-neutral-800 disabled:opacity-35 text-white flex items-center justify-center cursor-pointer transition"
                    >
                      <ZoomIn size={16} />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowComments(true)}
                    aria-label="تعليقات الفصل"
                    className="min-w-[42px] min-h-[42px] rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white flex items-center justify-center cursor-pointer shrink-0 transition"
                  >
                    <MessageCircle size={17} />
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowSettings(true)}
                    aria-label="إعدادات القراءة"
                    className="min-w-[42px] min-h-[42px] rounded-xl bg-neutral-900 hover:bg-neutral-800 text-amber-300 flex items-center justify-center cursor-pointer shrink-0 transition"
                  >
                    <SlidersHorizontal size={17} />
                  </button>
                </div>

                <div dir="rtl" className="flex-1 flex items-center justify-start gap-2 min-w-0">
                  <button
                    type="button"
                    data-tv-back="true"
                    onClick={onBack}
                    aria-label="رجوع"
                    className="min-w-[42px] min-h-[42px] rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white flex items-center justify-center shrink-0 cursor-pointer transition"
                  >
                    <ChevronRight size={20} />
                  </button>
                  <div className="min-w-0 flex-1">
                    <h1 className="text-xs sm:text-sm font-black text-white whitespace-normal leading-tight">
                      {manga?.title}
                    </h1>
                    <div className="flex flex-wrap items-center gap-1.5 mt-0.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => setShowChapterPicker(true)}
                        aria-label="عرض قائمة الفصول للانتقال السريع"
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-[11px] font-black text-amber-300 transition cursor-pointer shrink-0 tabular-nums"
                      >
                        <span>الفصل {chapter?.num}</span>
                        <ChevronDown size={13} />
                      </button>
                      {pages.length > 0 && (
                        <span className="text-[11px] text-neutral-400 font-bold tabular-nums whitespace-normal">
                          صفحة {pageRangeText} / {pages.length}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </motion.header>
          );
        })()}
      </AnimatePresence>

      {/* Main Reader Canvas */}
      <main
        ref={mainScrollRef}
        tabIndex={0}
        data-tv-trap-arrows={!showComments && !showSettings && !showChapterPicker ? 'true' : undefined}
        onClick={() => {
          if (Date.now() - lastTouchHandledAtRef.current < 450) return;
          if (prefs.mode === 'webtoon') setHudVisible((v) => !v);
        }}
        className={`w-full h-full relative flex flex-col outline-none ${
          prefs.mode === 'webtoon'
            ? 'overflow-y-auto overflow-x-auto overscroll-contain'
            : 'overflow-hidden'
        }`}
      >
        {loading ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 py-16">
            <Loader2 className="animate-spin text-amber-400" size={36} />
            <span className="text-xs font-bold opacity-75">جاري تحميل صفحات الفصل...</span>
          </div>
        ) : errorMsg ? (
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex-1 flex flex-col items-center justify-center gap-3 p-6 text-center"
          >
            <AlertCircle className="text-rose-500" size={40} />
            <p className="text-sm font-black">{errorMsg}</p>
            <button
              type="button"
              onClick={() => void loadPages(true)}
              className="min-h-[44px] px-5 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-black flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw size={14} />
              <span>إعادة المحاولة</span>
            </button>
          </div>
        ) : prefs.mode === 'webtoon' ? (
          <div
            onTouchStart={handleReaderTouchStart}
            onTouchMove={handleReaderTouchMove}
            onTouchEnd={handleReaderTouchEnd}
            onDoubleClick={(e) => handleViewportDoubleTap(e.clientX, e.clientY)}
            style={
              zoomScale > 1.01
                ? { width: `${Math.round(zoomScale * 100)}%`, maxWidth: `${Math.round(768 * zoomScale)}px` }
                : undefined
            }
            className="w-full max-w-3xl mx-auto pt-14 pb-20 transition-[width] duration-150"
          >
            {pages.map((p) => {
              const dist = Math.abs(p.index - currentPage);
              return (
                <div
                  key={p.index}
                  data-page-index={p.index}
                  ref={(el) => {
                    webtoonRefs.current[p.index] = el;
                  }}
                  className="w-full cv-auto"
                >
                  {brokenPageSet[p.index] ? (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="py-16 border-y border-white/10 flex flex-col items-center justify-center gap-2"
                    >
                      <p className="text-xs font-bold opacity-80 tabular-nums">
                        تعذر تحميل الصفحة {p.index}
                      </p>
                      <button
                        type="button"
                        onClick={() => handleRetryPage(p.index)}
                        className="min-h-[40px] px-4 rounded-xl bg-[#FF1744] text-white text-xs font-black flex items-center gap-1.5 cursor-pointer"
                      >
                        <RefreshCw size={13} />
                        <span>إعادة المحاولة</span>
                      </button>
                    </div>
                  ) : (
                    <MangaPageImage
                      src={getPageSrc(p)}
                      alt={`صفحة ${p.index}`}
                      isWebtoon
                      loading={dist <= 3 ? 'eager' : 'lazy'}
                      fetchPriority={dist <= 1 ? 'high' : 'auto'}
                      onError={() => handlePageError(p)}
                      className="w-full h-auto block select-none"
                    />
                  )}
                </div>
              );
            })}

            {/* Next Chapter End Bar */}
            <div
              onClick={(e) => e.stopPropagation()}
              className="p-6 flex items-center justify-center gap-3"
            >
              {prevChapter && (
                <button
                  type="button"
                  onClick={() => onSelectChapter(prevChapter)}
                  className="min-h-[46px] px-4 rounded-xl bg-neutral-900 text-white text-xs font-black cursor-pointer"
                >
                  الفصل السابق ({prevChapter.num})
                </button>
              )}
              {nextChapter && (
                <button
                  type="button"
                  onClick={() => onSelectChapter(nextChapter)}
                  className="min-h-[46px] px-5 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-black cursor-pointer"
                >
                  الفصل التالي ({nextChapter.num})
                </button>
              )}
            </div>
          </div>
        ) : (
          /* Paged RTL or LTR Finger-Tracking Carousel + Pinch/Double-Tap Zoom */
          <div
            ref={pagedViewportRef}
            onTouchStart={handleReaderTouchStart}
            onTouchMove={handleReaderTouchMove}
            onTouchEnd={handleReaderTouchEnd}
            onTouchCancel={() => {
              setIsDraggingTrack(false);
              setDragOffsetX(0);
              gestureRef.current.mode = 'none';
            }}
            onMouseDown={handleReaderMouseDown}
            onMouseMove={handleReaderMouseMove}
            onMouseUp={handleReaderMouseUp}
            onMouseLeave={() => {
              if (gestureRef.current.mode !== 'none') {
                setIsDraggingTrack(false);
                setDragOffsetX(0);
                gestureRef.current.mode = 'none';
              }
            }}
            style={{ touchAction: 'none' }}
            className="relative w-full h-full flex-1 min-h-0 overflow-hidden"
          >
            {(() => {
              const isRtl = prefs.mode === 'paged-rtl';
              const leftStart = isRtl ? nextPageIndex : prevPageIndex;
              const rightStart = isRtl ? prevPageIndex : nextPageIndex;
              const leftChapter = isRtl ? nextChapter : prevChapter;
              const rightChapter = isRtl ? prevChapter : nextChapter;
              const leftBoundaryLabel = isRtl ? 'الفصل التالي' : 'الفصل السابق';
              const rightBoundaryLabel = isRtl ? 'الفصل السابق' : 'الفصل التالي';

              return (
                <div
                  dir="ltr"
                  style={{
                    transform: `translate3d(calc(-100% + ${dragOffsetX}px), 0, 0)`,
                    transition: snapAnimating && !isDraggingTrack ? 'transform 190ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none',
                  }}
                  className="flex w-full h-full will-change-transform"
                >
                  {/* Visual Left Slot */}
                  <div className="w-full h-full shrink-0 flex items-center justify-center px-2 py-2 sm:px-3">
                    {renderSpreadAt(leftStart, leftChapter, leftBoundaryLabel, false)}
                  </div>

                  {/* Visual Center Slot (Active Page) */}
                  <div className="w-full h-full shrink-0 flex items-center justify-center px-2 py-2 sm:px-3">
                    {renderSpreadAt(currentPage, null, '', true)}
                  </div>

                  {/* Visual Right Slot */}
                  <div className="w-full h-full shrink-0 flex items-center justify-center px-2 py-2 sm:px-3">
                    {renderSpreadAt(rightStart, rightChapter, rightBoundaryLabel, false)}
                  </div>
                </div>
              );
            })()}
          </div>
        )}
      </main>

      {/* Bottom Pinned Dynamic Bar */}
      <AnimatePresence>
        {hudVisible && pages.length > 0 && (
          <motion.footer
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 18 }}
            transition={{ duration: 0.16 }}
            style={{ paddingBottom: 'calc(var(--safe-bottom, 0px) + var(--tv-overscan-y, 0px) + 0.45rem)' }}
            className="theme-keep-dark fixed bottom-0 inset-x-0 z-40 bg-black/90 backdrop-blur-md border-t border-white/10 px-3 sm:px-5 pt-2.5 tv-overscan-px"
          >
            <div className="max-w-6xl mx-auto flex items-center gap-3">
              <button
                type="button"
                disabled={!prevChapter}
                onClick={() => prevChapter && onSelectChapter(prevChapter)}
                className="min-h-[44px] px-3 rounded-xl bg-neutral-900 hover:bg-neutral-800 disabled:opacity-35 text-xs font-black text-white flex items-center gap-1 shrink-0 cursor-pointer transition"
              >
                <ChevronRight size={15} />
                <span className="hidden sm:inline">السابق</span>
              </button>

              <div className="flex-1 flex items-center gap-2.5">
                <input
                  type="range"
                  min={1}
                  max={pages.length}
                  value={currentPage}
                  onChange={(e) => {
                    const p = Number(e.target.value);
                    if (prefs.mode === 'webtoon') scrollToWebtoonPage(p);
                    else setCurrentPage(p);
                  }}
                  aria-label="شريط التنقل بين الصفحات"
                  className="flex-1 accent-amber-400 h-2 cursor-pointer"
                />
                <span className="text-xs font-black text-white tabular-nums shrink-0 min-w-[58px] text-center">
                  {pageRangeText} / {pages.length}
                </span>
              </div>

              <button
                type="button"
                disabled={!nextChapter}
                onClick={() => nextChapter && onSelectChapter(nextChapter)}
                className="min-h-[44px] px-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-35 text-xs font-black text-black flex items-center gap-1 shrink-0 cursor-pointer transition"
              >
                <span className="hidden sm:inline">التالي</span>
                <ChevronLeft size={15} />
              </button>
            </div>
          </motion.footer>
        )}
      </AnimatePresence>

      {/* Reader Settings Sheet */}
      <ViewportPortal>
        <AnimatePresence>
          {showSettings && (
            <div
              className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center sm:p-4 font-sans"
              style={{ height: 'var(--vv-height, 100dvh)' }}
              dir="rtl"
            >
              <div
                onClick={() => setShowSettings(false)}
                className="absolute inset-0 bg-black/80 backdrop-blur-sm"
              />
              <motion.div
                role="dialog"
                aria-modal="true"
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 24 }}
                className="theme-keep-dark relative w-full sm:max-w-md bg-[#0f0f13] rounded-t-3xl sm:rounded-3xl p-5 space-y-5 z-10 max-h-[85dvh] overflow-y-auto"
              >
                <div className="w-10 h-1 rounded-full bg-white/20 mx-auto -mt-1.5 sm:hidden" aria-hidden="true" />
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-black text-white">إعدادات القراءة</h3>
                  <button
                    type="button"
                    onClick={() => setShowSettings(false)}
                    aria-label="إغلاق"
                    className="min-w-[44px] min-h-[44px] rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-300 flex items-center justify-center cursor-pointer"
                  >
                    <X size={18} />
                  </button>
                </div>

                {/* Reading Mode */}
                <div className="space-y-2">
                  <span className="text-xs font-black text-neutral-300">نمط القراءة</span>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'webtoon', label: 'عمودي متصل' },
                      { id: 'paged-rtl', label: 'من اليمين' },
                      { id: 'paged-ltr', label: 'من اليسار' },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => updatePrefs({ mode: m.id as ReaderMode })}
                        className={`min-h-[44px] px-2 rounded-xl text-xs font-black cursor-pointer transition ${
                          prefs.mode === m.id
                            ? 'bg-amber-400 border-amber-400 text-black' : 'bg-neutral-900 border-neutral-800 text-neutral-300'}`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Large-screen Double Page Toggle */}
                {isWideScreen && (
                  <div className="space-y-2">
                    <span className="text-xs font-black text-neutral-300">العرض للشاشة الكبيرة</span>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => updatePrefs({ doublePage: false })}
                        className={`min-h-[44px] px-3 rounded-xl text-xs font-black cursor-pointer transition ${
                          !isDoublePageActive
                            ? 'bg-amber-400 border-amber-400 text-black' : 'bg-neutral-900 border-neutral-800 text-neutral-300'}`}
                      >
                        صفحة واحدة
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updatePrefs({
                            doublePage: true,
                            mode: prefs.mode === 'webtoon' ? 'paged-rtl' : prefs.mode,
                          })
                        }
                        className={`min-h-[44px] px-3 rounded-xl text-xs font-black cursor-pointer transition flex items-center justify-center gap-1.5 ${
                          isDoublePageActive
                            ? 'bg-amber-400 border-amber-400 text-black' : 'bg-neutral-900 border-neutral-800 text-neutral-300'}`}
                      >
                        <Columns2 size={15} />
                        <span>صفحتان معاً</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Canvas Background */}
                <div className="space-y-2">
                  <span className="text-xs font-black text-neutral-300">خلفية القارئ</span>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'amoled', label: 'أسود أموليد', swatch: '#000000' },
                      { id: 'dark', label: 'داكن مريح', swatch: '#141925' },
                      { id: 'sepia', label: 'ورقي دافئ', swatch: '#f4ecd8' },
                    ].map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => updatePrefs({ bg: b.id as ReaderBg })}
                        className={`min-h-[44px] px-2 rounded-xl text-xs font-black cursor-pointer transition flex items-center justify-center gap-1.5 ${
                          prefs.bg === b.id
                            ? 'bg-amber-400 border-amber-400 text-black' : 'bg-neutral-900 border-neutral-800 text-neutral-300'}`}
                      >
                        <span
                          className="w-3 h-3 rounded-full border border-white/30 shrink-0"
                          style={{ backgroundColor: b.swatch }}
                          aria-hidden="true"
                        />
                        <span>{b.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Image Quality */}
                <div className="space-y-2">
                  <span className="text-xs font-black text-neutral-300">دقة الصفحات</span>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { id: 'high', label: 'جودة أصلية عالية' },
                      { id: 'saver', label: 'توفير البيانات' },
                    ].map((q) => (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => updatePrefs({ quality: q.id as ReaderQuality })}
                        className={`min-h-[44px] px-3 rounded-xl text-xs font-black cursor-pointer transition ${
                          prefs.quality === q.id
                            ? 'bg-amber-400 border-amber-400 text-black' : 'bg-neutral-900 border-neutral-800 text-neutral-300'}`}
                      >
                        {q.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Brightness */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-black text-neutral-300 tabular-nums">
                    <span>السطوع</span>
                    <span>{prefs.brightness}%</span>
                  </div>
                  <input
                    type="range"
                    min={60}
                    max={110}
                    value={prefs.brightness}
                    onChange={(e) => updatePrefs({ brightness: Number(e.target.value) })}
                    className="w-full accent-amber-400"
                  />
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </ViewportPortal>

      {/* Chapter Comments Drawer */}
      <ViewportPortal>
        <AnimatePresence>
          {showComments && (
            <div
              className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center sm:p-4 font-sans"
              style={{ height: 'var(--vv-height, 100dvh)' }}
              dir="rtl"
            >
              <div
                onClick={() => setShowComments(false)}
                className="absolute inset-0 bg-black/80 backdrop-blur-sm"
              />
              <motion.div
                role="dialog"
                aria-modal="true"
                initial={{ opacity: 0, y: 28 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 24 }}
                className="theme-keep-dark relative w-full sm:max-w-xl max-h-[86dvh] bg-[#0f0f13] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden z-10"
              >
                <div className="w-10 h-1 rounded-full bg-white/20 mx-auto mt-2.5 sm:hidden" aria-hidden="true" />
                <div className="px-5 py-3.5 border-b border-neutral-800 flex items-center justify-between shrink-0">
                  <h3 className="text-sm font-black text-white">
                    تعليقات الفصل {chapter?.num}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowComments(false)}
                    aria-label="إغلاق"
                    className="min-w-[44px] min-h-[44px] rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-300 flex items-center justify-center cursor-pointer"
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-3">
                  {commentsLoading ? (
                    <div className="py-10 flex justify-center">
                      <Loader2 className="animate-spin text-amber-400" size={24} />
                    </div>
                  ) : topLevelComments.length === 0 ? (
                    <p className="text-center text-xs text-neutral-400 font-bold py-8">
                      لا توجد تعليقات على هذا الفصل بعد.
                    </p>
                  ) : (
                    topLevelComments.map((c) => (
                      <AnimeCommentItem
                        key={c.id}
                        comment={c}
                        user={user}
                        workPoster={manga?.posterUrl}
                        replies={repliesByParent[c.id || ''] || []}
                        onAddReply={handleReplyComment}
                        onUserClick={onUserClick}
                        onDeleteLocally={(cid: string) =>
                          setComments((prev) => prev.filter((item) => item.id !== cid))
                        }
                      />
                    ))
                  )}
                </div>

                <form
                  onSubmit={handlePostComment}
                  className="p-3.5 border-t border-neutral-800 bg-[#0c0c10] space-y-2 shrink-0"
                >
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newComment}
                      onChange={(e) => setNewComment(e.target.value)}
                      placeholder={user ? 'اكتب تعليقك على الفصل...' : 'سجل دخولك للتعليق'}
                      className="flex-1 min-h-[44px] bg-black/50 border border-neutral-800 rounded-xl px-3 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                    <button
                      type="submit"
                      disabled={submittingComment || !newComment.trim()}
                      className="min-h-[44px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-black text-xs font-black flex items-center gap-1 cursor-pointer"
                    >
                      <Send size={14} />
                      <span>إرسال</span>
                    </button>
                  </div>
                  <label className="flex items-center gap-2 text-[11px] text-neutral-400 font-bold cursor-pointer min-h-[36px]">
                    <input
                      type="checkbox"
                      checked={isSpoiler}
                      onChange={(e) => setIsSpoiler(e.target.checked)}
                      className="accent-amber-400"
                    />
                    <span>حرق أحداث</span>
                  </label>
                </form>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </ViewportPortal>

      {/* Chapter Switcher Modal */}
      <ViewportPortal>
        <AnimatePresence>
          {showChapterPicker && (
            <div
              className="fixed inset-0 z-[135] flex items-end sm:items-center justify-center sm:p-4 font-sans"
              style={{ height: 'var(--vv-height, 100dvh)' }}
              dir="rtl"
            >
              <div
                onClick={() => setShowChapterPicker(false)}
                className="absolute inset-0 bg-black/80 backdrop-blur-sm"
              />
              <motion.div
                role="dialog"
                aria-modal="true"
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 24 }}
                className="theme-keep-dark relative w-full sm:max-w-md max-h-[82dvh] bg-[#0f0f13] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden z-10 shadow-2xl"
              >
                <div className="w-10 h-1 rounded-full bg-white/20 mx-auto mt-2.5 sm:hidden" aria-hidden="true" />
                <div className="px-4 py-3 border-b border-neutral-800 flex items-center justify-between gap-2 shrink-0">
                  <div className="min-w-0">
                    <h3 className="text-sm font-black text-white flex items-center gap-2">
                      <BookOpen size={16} className="text-amber-400 shrink-0" />
                      <span>قائمة الفصول</span>
                      <span className="text-[11px] text-amber-300 bg-amber-500/15 px-2 py-0.5 rounded-full tabular-nums">
                        {sortedChapters.length}
                      </span>
                    </h3>
                    <p className="text-[11px] text-neutral-400 truncate mt-0.5">{manga?.title}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setChapterSortDesc((d) => !d)}
                      aria-label="تبديل ترتيب الفصول"
                      className="min-h-[42px] px-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <ArrowUpDown size={13} />
                      <span>{chapterSortDesc ? 'الأحدث' : 'الأقدم'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowChapterPicker(false)}
                      aria-label="إغلاق"
                      className="min-w-[42px] min-h-[42px] rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-300 flex items-center justify-center cursor-pointer"
                    >
                      <X size={17} />
                    </button>
                  </div>
                </div>

                <div className="px-4 py-2.5 border-b border-neutral-800/70 shrink-0">
                  <div className="relative">
                    <Search size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-500 pointer-events-none" />
                    <input
                      type="text"
                      value={chapterSearch}
                      onChange={(e) => setChapterSearch(e.target.value)}
                      placeholder="ابحث برقم الفصل أو العنوان..."
                      className="w-full min-h-[40px] bg-black/50 border border-neutral-800 focus:border-amber-400/60 rounded-xl pr-9 pl-3 text-xs text-white focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-3 space-y-1.5 overscroll-contain">
                  {chapterWindow.items.length === 0 ? (
                    <p className="text-center text-xs text-neutral-400 font-bold py-10">
                      لا توجد فصول مطابقة.
                    </p>
                  ) : (
                    <>
                      {chapterWindow.hiddenBefore > 0 && (
                        <button
                          type="button"
                          onClick={() => setChapterPickerRadius((r) => r + 150)}
                          className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-neutral-900/90 hover:bg-neutral-800 text-amber-300 text-xs font-black cursor-pointer"
                        >
                          عرض الفصول السابقة (+{chapterWindow.hiddenBefore})
                        </button>
                      )}
                      {chapterWindow.items.map((ch) => {
                        const isActive =
                          ch.id === chapter?.id || String(ch.num) === String(chapter?.num);
                        return (
                          <button
                            key={`${ch.id}-${ch.num}`}
                            ref={isActive ? activeChapterBtnRef : undefined}
                            type="button"
                            onClick={() => {
                              setShowChapterPicker(false);
                              if (!isActive) {
                                onSelectChapter(ch);
                              }
                            }}
                            className={`cv-row w-full min-h-[48px] px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-2 text-right transition cursor-pointer ${
                              isActive
                                ? 'bg-amber-500/15 border-amber-400/60 text-white' : 'bg-neutral-900/70 hover:bg-neutral-800/80 border-neutral-800/80 text-neutral-200'}`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`text-xs font-black tabular-nums truncate ${
                                    isActive ? 'text-amber-300' : 'text-white'
                                  }`}
                                >
                                  الفصل {ch.num}
                                  {(() => {
                                    const raw = ch.title ? String(ch.title).trim() : '';
                                    const cleaned = raw
                                      .replace(/^(?:chapter|ch\.?|الفصل)\s*\d+(?:\.\d+)?\s*(?:[:\-–—|·]\s*)?/i, '')
                                      .replace(/^[:\-–—|·]\s*/, '')
                                      .trim();
                                    return cleaned && !/^\d+(?:\.\d+)?$/.test(cleaned) && cleaned !== String(ch.num || '').trim()
                                      ? ` : ${cleaned}`
                                      : '';
                                  })()}
                                </span>
                                {ch.languageLabel && (
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-black/50 text-neutral-300 shrink-0">
                                    {ch.languageLabel}
                                  </span>
                                )}
                              </div>
                            </div>
                            {isActive && (
                              <span className="shrink-0 inline-flex items-center gap-1 text-[10px] font-black text-amber-300 bg-amber-500/20 px-2 py-1 rounded-lg">
                                <Check size={12} />
                                <span>الحالي</span>
                              </span>
                            )}
                          </button>
                        );
                      })}
                      {chapterWindow.hiddenAfter > 0 && (
                        <button
                          type="button"
                          onClick={() => setChapterPickerRadius((r) => r + 150)}
                          className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-neutral-900/90 hover:bg-neutral-800 text-amber-300 text-xs font-black cursor-pointer"
                        >
                          عرض المزيد من الفصول (+{chapterWindow.hiddenAfter})
                        </button>
                      )}
                    </>
                  )}
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </ViewportPortal>
    </div>
  );
}
