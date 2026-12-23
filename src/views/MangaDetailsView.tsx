import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ChevronRight,
  BookOpen,
  Star,
  Heart,
  Download,
  List,
  Plus,
  Check,
  CheckCircle2,
  Tv,
  MessageCircle,
  Send,
  Loader2,
  AlertCircle,
  RefreshCw,
  X,
  ArrowUpDown,
  Search,
  Share2,
} from 'lucide-react';
import { shareContent, buildMangaSharePayload } from '../utils/shareHelper';
import { useAuth } from '../contexts/AuthContext';
import { mangaListService, getMangaRewards, type MangaEntry } from '../services/mangaListService';
import { getEconomyConfig } from '../services/economyConfigService';
import { listService, type CustomList, type MainListStatus, isActiveLibraryEntry, getCustomListColorOption } from '../services/listService';
import { getComments, addComment, type Comment } from '../services/animeInteractionService';
import { downloadManagerService, useDownloadQueue } from '../services/downloadManagerService';
import { clientCache } from '../utils/clientCache';
import { cloudCatalogService, rememberAnimeSlugHint, getWorkPreview } from '../services/cloudCatalogService';
import { useDeviceDisplay } from '../hooks/useDeviceDisplay';
import { useAutoHideOnPhoneScroll } from '../hooks/useAutoHideOnPhoneScroll';
import { computeCutoutBarGeometry } from '../utils/viewportMetrics';
import ViewportPortal from '../components/ViewportPortal';
import PullToRefresh from '../components/PullToRefresh';
import AnimeCommentItem from '../components/AnimeCommentItem';
import BatchChapterDownloadModal from '../components/BatchChapterDownloadModal';
import ImageLightboxModal from '../components/ImageLightboxModal';
import { LongPressCopy } from '../components/LongPressCopy';
import { translateGenreToArabic } from '../utils/genreTaxonomy';
import ContainedArtwork from '../components/ContainedArtwork';
import { getUnifiedWorkTitle } from '../utils/animeTitleCleaner';
import { requestSystemStoragePermission } from '../utils/systemPermissions';

interface MangaDetailsViewProps {
  mangaId: string;
  onBack: () => void;
  onMangaClick: (id: string) => void;
  onAnimeClick: (id: string) => void;
  onReadChapter: (params: {
    manga: any;
    chapter: any;
    chapters: any[];
    initialPage?: number;
    offlineItemId?: string;
  }) => void;
  onNavigateDownloads: () => void;
  onUserClick?: (userId: string) => void;
  onNavigate?: (view: string, props?: any) => void;
}

const READING_LISTS: { id: MainListStatus; label: string }[] = [
  { id: 'watching', label: 'أقرأه حالياً' },
  { id: 'completed', label: 'مكتمل' },
  { id: 'plan_to_watch', label: 'أنوي قراءته' },
  { id: 'on_hold', label: 'مؤجل' },
  { id: 'dropped', label: 'ملغي' },
];

function needsMangaArabicTranslation(text?: string | null): boolean {
  if (!text || typeof text !== 'string') return false;
  const trimmed = text.trim();
  if (trimmed.length < 15) return false;
  const arabicChars = (trimmed.match(/[\u0600-\u06FF]/g) || []).length;
  const latinWords = trimmed.match(/[A-Za-z]{3,}/g) || [];
  if (latinWords.length < 4) return false;
  const latinChars = (trimmed.match(/[A-Za-z]/g) || []).length;
  return (arabicChars < 20 || latinWords.length >= 12) && arabicChars < latinChars * 0.45;
}

function cleanMangaDescription(raw: unknown): string {
  const txt = String(raw || '');
  if (!txt.trim()) return '';
  return txt
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\[Written by.*?\]/gi, '')
    .replace(/\(Source:.*?\)/gi, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export default function MangaDetailsView({
  mangaId,
  onBack,
  onMangaClick,
  onAnimeClick,
  onReadChapter,
  onNavigateDownloads,
  onUserClick,
  onNavigate,
}: MangaDetailsViewProps) {
  const { user, userData, signIn } = useAuth();
  const display = useDeviceDisplay();
  const downloadQueue = useDownloadQueue();
  const {
    anchorRef: mangaTopBarRef,
    isAutoHideActive: autoHideMangaTopBar,
    isVisible: showMangaTopBar,
  } = useAutoHideOnPhoneScroll<HTMLDivElement>({ resetKey: mangaId });

  const [manga, setManga] = useState<any>(
    () => clientCache.get(`client_manga_details_v12_${mangaId}`) || getWorkPreview(mangaId) || null,
  );
  const [chapters, setChapters] = useState<any[]>(() => {
    const cached = clientCache.get(`client_manga_chapters_v14_${mangaId}`);
    return Array.isArray(cached) && cached.length > 0 ? cached : [];
  });
  const [loading, setLoading] = useState(
    () => !clientCache.get(`client_manga_details_v12_${mangaId}`) && !getWorkPreview(mangaId),
  );
  const [chaptersLoading, setChaptersLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const [activeTab, setActiveTab] = useState<'info' | 'chapters' | 'comments'>('info');
  const mangaTabsRef = React.useRef<HTMLDivElement>(null);
  const [isDescriptionExpanded, setIsDescriptionExpanded] = useState(false);

  const [chapterQuery, setChapterQuery] = useState('');
  const [chapterLangFilter, setChapterLangFilter] = useState<'all' | 'ar' | 'en'>('all');
  const userPickedLangFilterRef = React.useRef(false);
  const [sortDesc, setSortDesc] = useState(true);
  const [chapterPageIdx, setChapterPageIdx] = useState(0);
  const CHAPTERS_CHUNK_SIZE = 100;

  useEffect(() => {
    setIsDescriptionExpanded(false);
    userPickedLangFilterRef.current = false;
    setChapterLangFilter('all');
  }, [mangaId]);

  useEffect(() => {
    setChapterPageIdx(0);
  }, [mangaId, sortDesc, chapterQuery, chapterLangFilter]);

  const [userEntry, setUserEntry] = useState<MangaEntry | null>(null);
  const [customLists, setCustomLists] = useState<CustomList[]>([]);
  const [appRating, setAppRating] = useState<{ score: number; count: number }>({ score: 0, count: 0 });
  const [hoverRating, setHoverRating] = useState(0);

  const [showListModal, setShowListModal] = useState(false);
  const [showCompleteConfirm, setShowCompleteConfirm] = useState(false);
  const [completionNotice, setCompletionNotice] = useState<string | null>(null);
  const [newListName, setNewListName] = useState('');
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<{ src: string; caption?: string } | null>(null);

  // Comments tab state
  const [comments, setComments] = useState<Comment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [newComment, setNewComment] = useState('');
  const [isSpoiler, setIsSpoiler] = useState(false);
  const [submittingComment, setSubmittingComment] = useState(false);

  const commentThreadId = `manga:${mangaId}`;

  const loadUserState = useCallback(async () => {
    if (!user) {
      setUserEntry(null);
      setCustomLists([]);
      return;
    }
    try {
      const [entries, customs] = await Promise.all([
        mangaListService.getMangaEntries(user.id),
        listService.getCustomLists(user.id),
      ]);
      const found = entries.find((e) => e.id === String(mangaId) || e.mangaId === String(mangaId));
      setUserEntry(found || null);
      setCustomLists(customs);
    } catch {}
  }, [user, mangaId]);

  const fetchGenRef = React.useRef(0);
  const translatingDescRef = React.useRef<string | null>(null);

  const translateMangaDescIfNeeded = useCallback(
    (details: any, gen: number) => {
      if (!details || !needsMangaArabicTranslation(details.description)) return;
      const rawDesc = String(details.description || '').trim();
      const key = `${mangaId}:${rawDesc.slice(0, 60)}`;
      if (translatingDescRef.current === key) return;
      translatingDescRef.current = key;

      fetch('/api/anime/translate-synopsis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: rawDesc }),
      })
        .then((r) => r.json())
        .then((res) => {
          if (
            gen === fetchGenRef.current &&
            res?.success &&
            res.translated &&
            /[\u0600-\u06FF]/.test(res.translated)
          ) {
            const translatedText = String(res.translated).trim();
            setManga((prev: any) => {
              if (!prev) return prev;
              const next = { ...prev, description: translatedText };
              clientCache.set(`client_manga_details_v12_${mangaId}`, next, 6 * 60 * 60 * 1000);
              return next;
            });
          }
        })
        .catch(() => {})
        .finally(() => {
          if (translatingDescRef.current === key) {
            translatingDescRef.current = null;
          }
        });
    },
    [mangaId],
  );

  const fetchAll = useCallback(
    async (forceBypass = false) => {
      fetchGenRef.current += 1;
      const gen = fetchGenRef.current;
      const detailsCacheKey = `client_manga_details_v12_${mangaId}`;
      const chaptersCacheKey = `client_manga_chapters_v15_${mangaId}`;

      // Clean up legacy client caches for this manga if present
      clientCache.delete(`client_manga_details_v5_${mangaId}`);
      clientCache.delete(`client_manga_chapters_v5_${mangaId}`);
      clientCache.delete(`client_manga_details_v7_${mangaId}`);
      clientCache.delete(`client_manga_chapters_v7_${mangaId}`);
      clientCache.delete(`client_manga_details_v8_${mangaId}`);
      clientCache.delete(`client_manga_chapters_v8_${mangaId}`);
      clientCache.delete(`client_manga_details_v9_${mangaId}`);
      clientCache.delete(`client_manga_chapters_v9_${mangaId}`);
      clientCache.delete(`client_manga_details_v10_${mangaId}`);
      clientCache.delete(`client_manga_chapters_v10_${mangaId}`);
      clientCache.delete(`client_manga_details_v11_${mangaId}`);
      clientCache.delete(`client_manga_chapters_v11_${mangaId}`);
      clientCache.delete(`client_manga_chapters_v12_${mangaId}`);
      clientCache.delete(`client_manga_chapters_v13_${mangaId}`);
      clientCache.delete(`client_manga_chapters_v14_${mangaId}`);

      let hasShownManga = false;
      if (forceBypass) {
        clientCache.delete(detailsCacheKey);
        clientCache.delete(chaptersCacheKey);
      } else {
        const cachedDetails = clientCache.get<any>(detailsCacheKey);
        const cachedChapters = clientCache.get<any[]>(chaptersCacheKey);
        if (cachedDetails && Array.isArray(cachedChapters) && cachedChapters.length > 0) {
          const expected = Number(cachedDetails?.chaptersCount || 0);
          const nums = cachedChapters
            .map((c: any) => Number(c?.chapterNumber))
            .filter((n: number) => Number.isFinite(n) && n >= 0);
          const looksIncomplete =
            (expected >= 15 && cachedChapters.length < Math.floor(expected * 0.72)) ||
            (cachedChapters.length >= 10 && nums.length > 0 && Math.min(...nums) > 3);

          hasShownManga = true;
          setManga(cachedDetails);
          setChapters(cachedChapters);
          setLoading(false);
          translateMangaDescIfNeeded(cachedDetails, gen);
          void mangaListService.getMangaAppRating(String(cachedDetails._id || mangaId)).then(setAppRating);

          if (!looksIncomplete) {
            setChaptersLoading(false);
            return;
          }
          forceBypass = true;
        } else if (cachedDetails && String(cachedDetails.title || '').trim()) {
          hasShownManga = true;
          setManga(cachedDetails);
          setLoading(false);
          translateMangaDescIfNeeded(cachedDetails, gen);
          void mangaListService.getMangaAppRating(String(cachedDetails._id || mangaId)).then(setAppRating);
        } else {
          const preview = getWorkPreview(mangaId);
          if (preview && preview.title) {
            hasShownManga = true;
            setManga(preview);
            setLoading(false);
          } else {
            setLoading(true);
          }
        }
      }

      if (forceBypass && !hasShownManga) setLoading(true);
      setLoadError(false);
      setChaptersLoading(true);

      try {
        await cloudCatalogService.getMangaWithCloud(String(mangaId), {
          forceRefresh: forceBypass,
          onDetails: (details) => {
            if (gen !== fetchGenRef.current) return;
            hasShownManga = true;
            setManga(details);
            clientCache.set(detailsCacheKey, details, 6 * 60 * 60 * 1000);
            setLoading(false);
            setLoadError(false);
            translateMangaDescIfNeeded(details, gen);
            void mangaListService.getMangaAppRating(String(details._id || mangaId)).then(setAppRating);
          },
          onChapters: (chList, resolvedMdId) => {
            if (gen !== fetchGenRef.current) return;
            const safeList = Array.isArray(chList) ? chList : [];
            setChapters(safeList);
            if (safeList.length > 0) {
              clientCache.set(chaptersCacheKey, safeList, 30 * 60 * 1000);
            }
            if (resolvedMdId) {
              setManga((prev: any) =>
                prev && !prev.mangadexId ? { ...prev, mangadexId: resolvedMdId } : prev,
              );
            }
            setChaptersLoading(false);
          },
          onError: () => {
            if (!hasShownManga && gen === fetchGenRef.current) setLoadError(true);
          },
        });
      } catch {
        if (!hasShownManga && gen === fetchGenRef.current) setLoadError(true);
      } finally {
        if (gen === fetchGenRef.current) {
          setLoading(false);
          setChaptersLoading(false);
        }
      }
    },
    [mangaId, translateMangaDescIfNeeded],
  );

  useEffect(() => {
    const cleanId = String(mangaId || '').trim();
    if (!cleanId || cleanId === 'undefined' || cleanId === 'null' || cleanId === 'unknown') {
      setManga(null);
      setChapters([]);
      setLoading(false);
      setLoadError(true);
      return;
    }
    const cachedDetails = clientCache.get<any>(`client_manga_details_v12_${cleanId}`);
    const cachedChapters = clientCache.get<any[]>(`client_manga_chapters_v14_${cleanId}`);
    const preview = getWorkPreview(cleanId);
    const hasValidCached = Boolean(cachedDetails && String(cachedDetails.title || '').trim());
    setManga(hasValidCached ? cachedDetails : preview || null);
    setLoading(!hasValidCached && !preview);
    setChapters(Array.isArray(cachedChapters) && cachedChapters.length > 0 ? cachedChapters : []);
    void fetchAll(false);
  }, [mangaId]);

  useEffect(() => {
    void loadUserState();
    const onLibUpdate = () => void loadUserState();
    window.addEventListener('manga-library-updated', onLibUpdate);
    return () => window.removeEventListener('manga-library-updated', onLibUpdate);
  }, [loadUserState]);

  const loadCommentsList = useCallback(async () => {
    setCommentsLoading(true);
    try {
      const list = await getComments(commentThreadId);
      setComments(list);
    } finally {
      setCommentsLoading(false);
    }
  }, [commentThreadId]);

  useEffect(() => {
    if (activeTab === 'comments') {
      void loadCommentsList();
    }
  }, [activeTab, loadCommentsList]);

  const ascSortedChapters = useMemo(() => {
    return [...chapters].sort(
      (a, b) => (Number(a.chapterNumber) || 0) - (Number(b.chapterNumber) || 0),
    );
  }, [chapters]);

  const arChaptersCount = useMemo(
    () => ascSortedChapters.filter((c) => c?.language !== 'en').length,
    [ascSortedChapters],
  );
  const enChaptersCount = useMemo(
    () => ascSortedChapters.filter((c) => c?.language === 'en').length,
    [ascSortedChapters],
  );

  // Keep 'all' selected by default: backend always prefers Arabic per chapter and only merges English for missing/untranslated chapters,
  // so auto-forcing 'ar' would silently hide gap-filled chapters from the user. Users can still pick 'ar'/'en' manually.

  const displayedChapters = useMemo(() => {
    let list = [...ascSortedChapters];
    if (chapterLangFilter === 'ar') {
      list = list.filter((c) => c?.language !== 'en');
    } else if (chapterLangFilter === 'en') {
      list = list.filter((c) => c?.language === 'en');
    }
    if (sortDesc) list.reverse();
    if (chapterQuery.trim()) {
      const q = chapterQuery.trim().toLowerCase();
      list = list.filter(
        (c) =>
          String(c.num || '').toLowerCase().includes(q) ||
          String(c.title || '').toLowerCase().includes(q),
      );
    }
    return list;
  }, [ascSortedChapters, chapterLangFilter, sortDesc, chapterQuery]);

  const offlineMap = useMemo(() => {
    const map = new Map<string, string>();
    downloadQueue.forEach((item) => {
      if (
        item.itemType === 'chapter' &&
        item.status === 'completed' &&
        item.hasOfflineFile &&
        item.chapterId
      ) {
        map.set(item.chapterId, item.id);
      }
    });
    return map;
  }, [downloadQueue]);

  const isChapterRead = useCallback(
    (num: string | number) => {
      if (userEntry?.status === 'completed') return true;
      const n = Number(num);
      return Boolean(userEntry?.readChapters?.some((c) => Number(c) === n));
    },
    [userEntry],
  );

  const localHistoryItem = useMemo(() => {
    const history = mangaListService.getReadingHistory(user?.id);
    return history.find((h) => String(h.mangaId) === String(mangaId)) || null;
  }, [mangaId, user?.id, chapters.length]);

  const effectiveLastReadChapter =
    userEntry?.lastReadChapter !== undefined
      ? Number(userEntry.lastReadChapter)
      : localHistoryItem
        ? Number(localHistoryItem.chapterNum)
        : undefined;

  const effectiveLastReadPage =
    userEntry?.lastReadChapter !== undefined
      ? userEntry?.lastReadPage || 1
      : localHistoryItem?.pageIndex || 1;

  const resumeChapter = useMemo(() => {
    if (ascSortedChapters.length === 0) return null;
    if (effectiveLastReadChapter !== undefined) {
      const match = ascSortedChapters.find(
        (c) => Number(c.chapterNumber) === effectiveLastReadChapter,
      );
      if (match) return match;
    }
    return ascSortedChapters[0];
  }, [ascSortedChapters, effectiveLastReadChapter]);

  const handleToggleFavorite = async () => {
    if (!user) return signIn();
    if (!manga) return;
    const nextFav = !userEntry?.isFavorite;
    setUserEntry((prev) =>
      prev
        ? { ...prev, isFavorite: nextFav }
        : {
            id: String(manga._id),
            mangaId: String(manga._id),
            title: manga.title,
            posterUrl: manga.posterUrl,
            releaseYear: String(manga.releaseYear || ''),
            status: 'none',
            customLists: {},
            isFavorite: nextFav,
            addedAt: null,
            updatedAt: null,
          },
    );
    await mangaListService.saveMangaEntry(user.id, String(manga._id), {
      title: manga.title,
      posterUrl: manga.posterUrl,
      mediaFormat: manga.mediaFormat,
      countryOfOrigin: manga.countryOfOrigin,
      releaseYear: String(manga.releaseYear || ''),
      chaptersCount: manga.chaptersCount || chapters.length || undefined,
      isFavorite: nextFav,
    });
  };

  const isMangaOngoing = useMemo(() => {
    const st = String(manga?.status || '').toLowerCase();
    return (
      st.includes('releasing') ||
      st.includes('ongoing') ||
      st.includes('مستمر') ||
      st.includes('جاري')
    );
  }, [manga?.status]);

  const showTempNotice = useCallback((msg: string) => {
    setCompletionNotice(msg);
    window.setTimeout(() => {
      setCompletionNotice((curr) => (curr === msg ? null : curr));
    }, 3500);
  }, []);

  const executeCompleteStatus = async (claimReward: boolean) => {
    if (!user || !manga) return;
    setShowCompleteConfirm(false);
    await mangaListService.saveMangaEntry(user.id, String(manga._id), {
      title: manga.title,
      posterUrl: manga.posterUrl,
      mediaFormat: manga.mediaFormat,
      countryOfOrigin: manga.countryOfOrigin,
      releaseYear: String(manga.releaseYear || ''),
      chaptersCount: manga.chaptersCount || chapters.length || undefined,
      status: 'completed',
      customLists: userEntry?.customLists || {},
      awardCompletionReward: claimReward,
      skipCompletionReward: !claimReward,
    });
    if (!claimReward) {
      showTempNotice('تمت إضافة العمل إلى المكتملين بدون مكافأة');
    }
    void loadUserState();
  };

  const handleSelectListStatus = async (status: MainListStatus) => {
    if (!user) return signIn();
    if (!manga) return;
    const nextStatus = userEntry?.status === status ? 'none' : status;
    setShowListModal(false);

    if (nextStatus === 'completed') {
      if (isMangaOngoing) {
        showTempNotice('لا يمكن نقل عمل مستمر إلى قائمة مكتمل حالياً');
        return;
      }
      if (!userEntry?.completedXpClaimed) {
        setShowCompleteConfirm(true);
        return;
      }
    }

    await mangaListService.saveMangaEntry(user.id, String(manga._id), {
      title: manga.title,
      posterUrl: manga.posterUrl,
      mediaFormat: manga.mediaFormat,
      countryOfOrigin: manga.countryOfOrigin,
      releaseYear: String(manga.releaseYear || ''),
      chaptersCount: manga.chaptersCount || chapters.length || undefined,
      status: nextStatus,
      customLists: userEntry?.customLists || {},
    });
    void loadUserState();
  };

  const handleToggleCustomList = async (listId: string) => {
    if (!user) return signIn();
    if (!manga) return;
    const map = { ...(userEntry?.customLists || {}) };
    if (map[listId]) delete map[listId];
    else map[listId] = true;
    setShowListModal(false);
    await mangaListService.saveMangaEntry(user.id, String(manga._id), {
      title: manga.title,
      posterUrl: manga.posterUrl,
      mediaFormat: manga.mediaFormat,
      countryOfOrigin: manga.countryOfOrigin,
      releaseYear: String(manga.releaseYear || ''),
      chaptersCount: manga.chaptersCount || chapters.length || undefined,
      status: userEntry?.status || 'none',
      customLists: map,
    });
    void loadUserState();
  };

  const handleCreateCustomList = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !manga || !newListName.trim()) return;
    const id = await listService.createCustomList(user.id, newListName.trim());
    setNewListName('');
    await handleToggleCustomList(id);
  };

  const handleRate = async (score: number) => {
    if (!user) return signIn();
    if (!manga) return;
    const nextScore = userEntry?.score === score ? 0 : score;
    await mangaListService.saveMangaEntry(user.id, String(manga._id), {
      title: manga.title,
      posterUrl: manga.posterUrl,
      mediaFormat: manga.mediaFormat,
      countryOfOrigin: manga.countryOfOrigin,
      releaseYear: String(manga.releaseYear || ''),
      score: nextScore,
    });
    const fresh = await mangaListService.getMangaAppRating(String(manga._id));
    setAppRating(fresh);
    void loadUserState();
  };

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
      void loadCommentsList();
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleAddReply = async (parentId: string, text: string, spoiler: boolean) => {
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
    if (parentComment && parentComment.userId && parentComment.userId !== user.id) {
      void import('../services/notificationsService')
        .then(({ notificationsService }) =>
          notificationsService.createUserNotification(parentComment.userId, {
            title: '💬 رد جديد على تعليقك!',
            body: `${userData?.displayName || user.displayName || 'متابع'} رد على تعليقك في "${manga?.titleAr || manga?.title || 'المانجا'}": "${text.trim().slice(0, 50)}"`,
            type: 'social',
            imageUrl: manga?.posterUrl || undefined,
            linkTo: `manga_details:${mangaId}`,
            metadata: { mangaId, commentId: newId },
          }),
        )
        .catch(() => {});
    }
    void loadCommentsList();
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

  if (loading && !manga) {
    return (
      <div className="bg-black min-h-screen flex flex-col items-center justify-center gap-3 text-neutral-400" dir="rtl">
        <Loader2 className="animate-spin text-amber-400" size={38} />
        <span className="text-xs font-bold">جاري تحميل بيانات العمل...</span>
      </div>
    );
  }

  if (!manga || loadError || !String(manga.title || '').trim()) {
    return (
      <div className="bg-black min-h-screen flex flex-col items-center justify-center p-6 text-center gap-4" dir="rtl">
        <AlertCircle className="text-rose-500" size={44} />
        <div className="space-y-1 max-w-sm">
          <h2 className="text-base font-black text-white">تعذر تحميل تفاصيل العمل</h2>
          <p className="text-xs text-neutral-400">تحقق من اتصالك بالإنترنت ثم أعد المحاولة</p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={() => void fetchAll(true)}
            className="min-h-[44px] inline-flex items-center gap-2 px-4 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-black text-xs font-black cursor-pointer"
          >
            <RefreshCw size={14} />
            <span>إعادة المحاولة</span>
          </button>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('watch', { initialMediaKind: 'manga', initialOrigin: 'ALL' })}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-4 rounded-xl bg-neutral-900 border border-white/10 text-amber-300 text-xs font-black cursor-pointer"
            >
              <Search size={14} />
              <span>البحث في الكتالوج</span>
            </button>
          )}
          <button
            type="button"
            onClick={onBack}
            className="min-h-[44px] inline-flex items-center gap-1.5 px-4 rounded-xl bg-neutral-900 border border-white/10 text-neutral-200 text-xs font-black cursor-pointer"
          >
            <ChevronRight size={14} />
            <span>رجوع</span>
          </button>
        </div>
      </div>
    );
  }

  const isSaved = isActiveLibraryEntry(userEntry as any);
  const currentStatusLabel =
    READING_LISTS.find((l) => l.id === userEntry?.status)?.label ||
    (isSaved ? 'في قائمتك' : 'أضف لقائمتي');

  return (
    <PullToRefresh onRefresh={() => fetchAll(true)}>
      <div className="bg-black min-h-[100dvh] pb-24 text-white font-sans" dir="rtl">
        {/* Top Floating Controls */}
        {(() => {
          const barGeo = computeCutoutBarGeometry(display, {
            minLeftZonePx: 88,
            minRightZonePx: 48,
            compactMinLeftPx: 78,
            compactMinRightPx: 42,
            minTotalRowWidth: 140,
            rowHeight: 40,
          });
          const isFlankCenter =
            !display.isWideOrUnfolded &&
            !display.isLandscapePhone &&
            barGeo.mode === 'flank-center';
          const btnCls = barGeo.isCompact
            ? 'min-w-[36px] min-h-[36px] w-9 h-9'
            : 'min-w-[40px] min-h-[40px] w-10 h-10';
          return (
            <div
              ref={mangaTopBarRef}
              dir="ltr"
              style={{
                paddingTop: `${barGeo.headerTopPx}px`,
                paddingLeft: `${barGeo.paddingLeftPx}px`,
                paddingRight: `${barGeo.paddingRightPx}px`,
              }}
              className={`theme-keep-dark fixed top-0 inset-x-0 max-w-6xl mx-auto flex items-center justify-between z-50 pointer-events-none ${
                autoHideMangaTopBar
                  ? `transition-all duration-200 ${
                      showMangaTopBar
                        ? 'translate-y-0 opacity-100'
                        : '-translate-y-full opacity-0 [&_*]:pointer-events-none'
                    }`
                  : ''
              }`}
            >
              <div
                style={isFlankCenter ? { width: `${barGeo.leftZoneWidth}px` } : undefined}
                className="flex items-center justify-start gap-1.5 min-w-0"
              >
                <button
                  type="button"
                  onClick={handleToggleFavorite}
                  aria-label="المفضلة"
                  className={`${btnCls} bg-transparent border-0 rounded-none flex items-center justify-center pointer-events-auto cursor-pointer hover:scale-110 active:scale-95 transition-transform shrink-0 [filter:drop-shadow(0_2px_4px_rgba(0,0,0,0.95))_drop-shadow(0_0_8px_rgba(0,0,0,0.75))]`}
                >
                  <Heart
                    size={barGeo.isCompact ? 20 : 22}
                    strokeWidth={2.4}
                    fill={userEntry?.isFavorite ? '#FF1744' : 'none'}
                    className={userEntry?.isFavorite ? 'text-[#FF1744]' : 'text-rose-300'}
                  />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void shareContent(
                      buildMangaSharePayload({
                        _id: manga._id,
                        title: getUnifiedWorkTitle(manga, 'Manga'),
                        originLabel: manga.originLabel,
                        rating: manga.rating,
                        chaptersCount: manga.chaptersCount || chapters.length,
                      }),
                    )
                  }
                  aria-label="مشاركة العمل"
                  title="مشاركة العمل"
                  className={`${btnCls} bg-transparent border-0 rounded-none text-emerald-300 hover:text-emerald-200 flex items-center justify-center pointer-events-auto cursor-pointer hover:scale-110 active:scale-95 transition-transform shrink-0 [filter:drop-shadow(0_2px_4px_rgba(0,0,0,0.95))_drop-shadow(0_0_8px_rgba(0,0,0,0.75))]`}
                >
                  <Share2 size={barGeo.isCompact ? 18 : 20} strokeWidth={2.4} />
                </button>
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
                className="flex items-center justify-start min-w-0"
              >
                <button
                  type="button"
                  onClick={onBack}
                  aria-label="رجوع"
                  className={`${btnCls} bg-transparent border-0 rounded-none text-amber-300 hover:text-amber-200 flex items-center justify-center pointer-events-auto cursor-pointer hover:scale-110 active:scale-95 transition-transform [filter:drop-shadow(0_2px_4px_rgba(0,0,0,0.95))_drop-shadow(0_0_8px_rgba(0,0,0,0.75))]`}
                >
                  <ChevronRight size={barGeo.isCompact ? 23 : 25} strokeWidth={2.7} />
                </button>
              </div>
            </div>
          );
        })()}

        {/* Poster Hero (extended on phones down through action bar & tabs; adaptive cover/banner on wide screens) */}
        {(() => {
          const unifiedMangaTitle = getUnifiedWorkTitle(manga, 'Manga');
          const distinctHeroBanner =
            manga.bannerUrl && manga.bannerUrl !== manga.posterUrl ? manga.bannerUrl : '';
          const showCoverCardInHero = display.isWideOrUnfolded && Boolean(manga.posterUrl);
          const heroPosterSrc = display.isWideOrUnfolded
            ? distinctHeroBanner || manga.posterUrl || ''
            : manga.posterUrl || manga.bannerUrl || '';
          const hasDistinctHero = display.isWideOrUnfolded && Boolean(distinctHeroBanner);
          const subtitleWork =
            (manga.englishTitle && manga.englishTitle !== unifiedMangaTitle && manga.englishTitle) ||
            (manga.romajiTitle && manga.romajiTitle !== unifiedMangaTitle && manga.romajiTitle) ||
            '';

          const titleAndBadges = (
            <div
              onClick={(e) => e.stopPropagation()}
              style={{ textShadow: '0 2px 14px rgba(0,0,0,0.98), 0 0 24px rgba(0,0,0,0.92), 0 1px 4px rgba(0,0,0,0.95)' }}
              className="space-y-1 text-right"
            >
              <h1 className="text-xl sm:text-2xl md:text-3xl font-black text-white leading-tight [text-wrap:balance]">
                <LongPressCopy text={unifiedMangaTitle}>{unifiedMangaTitle}</LongPressCopy>
              </h1>
              {subtitleWork && (
                <p className="text-xs md:text-sm text-neutral-300 font-medium truncate">
                  {subtitleWork}
                </p>
              )}
            </div>
          );

          const primaryActionBar = (
            <div className="flex flex-col md:flex-row md:items-center gap-2.5">
              <button
                type="button"
                disabled={!resumeChapter}
                onClick={() =>
                  resumeChapter &&
                  onReadChapter({
                    manga,
                    chapter: resumeChapter,
                    chapters: ascSortedChapters,
                    initialPage:
                      effectiveLastReadChapter === Number(resumeChapter.chapterNumber)
                        ? effectiveLastReadPage
                        : 1,
                    offlineItemId: offlineMap.get(resumeChapter.id),
                  })
                }
                className="w-full md:w-auto md:min-w-[210px] min-h-[46px] px-4 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 disabled:opacity-40 text-black font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 transition cursor-pointer"
              >
                <BookOpen size={17} />
                <span>
                  {resumeChapter
                    ? effectiveLastReadChapter !== undefined
                      ? `استكمال الفصل ${resumeChapter.num}`
                      : `ابدأ القراءة · الفصل ${resumeChapter.num}`
                    : chaptersLoading
                      ? 'جاري تجهيز الفصول...'
                      : 'لا توجد فصول متاحة'}
                </span>
              </button>

              <div className="flex items-center flex-nowrap gap-2 md:flex-1">
                <button
                  type="button"
                  onClick={() => (user ? setShowListModal(true) : signIn())}
                  className={`flex-1 min-w-0 min-h-[46px] px-2.5 sm:px-4 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                    isSaved
                      ? 'bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/45 text-emerald-200 backdrop-blur-md'
                      : 'bg-black/70 hover:bg-neutral-800 border-white/15 text-white backdrop-blur-md'
                  }`}
                >
                  {isSaved ? <Check size={16} className="text-emerald-400 shrink-0" /> : <Plus size={16} className="shrink-0" />}
                  <span className="truncate">{currentStatusLabel}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('comments');
                    setTimeout(() => {
                      mangaTabsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }, 60);
                  }}
                  className="w-[46px] min-h-[46px] p-0 rounded-xl bg-black/70 hover:bg-neutral-800 border border-white/15 hover:border-amber-400/40 text-amber-300 backdrop-blur-md flex items-center justify-center transition cursor-pointer shrink-0"
                  title="التعليقات والنقاشات"
                  aria-label="التعليقات والنقاشات"
                >
                  <MessageCircle size={18} />
                </button>

                {manga.adaptedAnime?.id && (
                  <button
                    type="button"
                    onClick={() => {
                      const targetAnimeId = String(manga.adaptedAnime.id);
                      rememberAnimeSlugHint(targetAnimeId, {
                        title: manga.adaptedAnime.title,
                        anilistId: manga.adaptedAnime.anilistId,
                      });
                      onAnimeClick(targetAnimeId);
                    }}
                    className="min-h-[46px] px-2.5 sm:px-3.5 rounded-xl bg-purple-600/30 hover:bg-purple-600/45 border border-purple-400/45 text-purple-200 backdrop-blur-md text-[11px] sm:text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0 whitespace-nowrap"
                    title="شاهد الأنمي"
                  >
                    <Tv size={16} className="shrink-0" />
                    <span className="sm:hidden">الأنمي</span>
                    <span className="hidden sm:inline">شاهد الأنمي</span>
                  </button>
                )}
              </div>
            </div>
          );

          const tabsBar = (
            <div
              ref={mangaTabsRef}
              className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#0f0f13] border border-neutral-800"
            >
              {[
                { id: 'info', label: 'البيانات' },
                { id: 'chapters', label: `الفصول (${chapters.length})` },
                { id: 'comments', label: 'التعليقات' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id as any)}
                  className={`min-h-[44px] px-3 rounded-lg text-xs font-black transition cursor-pointer tabular-nums whitespace-nowrap ${
                    activeTab === t.id
                      ? 'bg-gradient-to-r from-amber-400 to-orange-400 text-black shadow-md shadow-amber-500/15'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          );

          if (!display.isWideOrUnfolded) {
            return (
              <>
                <div
                  onClick={() => {
                    if (heroPosterSrc) setLightboxImage({ src: heroPosterSrc, caption: unifiedMangaTitle });
                  }}
                  className="theme-keep-dark relative w-full bg-[#09090d] overflow-hidden cursor-zoom-in border-b border-white/10"
                >
                  <div className="absolute inset-0">
                    {heroPosterSrc && (
                      <ContainedArtwork
                        src={heroPosterSrc}
                        alt={unifiedMangaTitle}
                        loading="eager"
                        fetchPriority="high"
                        fit="cover"
                        imgClassName="object-[center_18%]"
                        className="w-full h-full"
                      />
                    )}
                  </div>
                  <div className="absolute inset-x-0 bottom-0 h-36 bg-gradient-to-t from-black via-black/75 to-transparent pointer-events-none" />

                  <div
                    className={`relative z-20 flex flex-col justify-end px-4 pb-4 space-y-2.5 ${
                      display.isCoverScreen ? 'min-h-[340px] pt-[150px]' : 'min-h-[420px] sm:min-h-[460px] pt-[210px]'
                    }`}
                  >
                    {titleAndBadges}
                    <div onClick={(e) => e.stopPropagation()}>
                      {primaryActionBar}
                    </div>
                  </div>
                </div>

                <div className="max-w-6xl mx-auto px-4 mt-2.5 relative z-10">
                  {tabsBar}
                </div>
              </>
            );
          }

          return (
            <>
              <div
                onClick={() => {
                  if (heroPosterSrc) setLightboxImage({ src: heroPosterSrc, caption: unifiedMangaTitle });
                }}
                className="theme-keep-dark relative w-full bg-[#0c0c10] overflow-hidden cursor-zoom-in h-[300px] md:h-[360px] lg:h-[420px] xl:h-[460px] border-b border-white/10"
              >
                {heroPosterSrc && (
                  <ContainedArtwork
                    src={heroPosterSrc}
                    alt={unifiedMangaTitle}
                    loading="eager"
                    fetchPriority="high"
                    fit="cover"
                    imgClassName={hasDistinctHero ? 'object-center' : 'object-[center_20%]'}
                    className="w-full h-full"
                  />
                )}
                <div className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-black/95 via-black/55 to-transparent pointer-events-none" />

                <div className="absolute inset-x-0 bottom-0 z-20 max-w-6xl mx-auto px-5 md:px-7 pb-5 flex items-end gap-5 lg:gap-7 pointer-events-none">
                  {showCoverCardInHero && manga.posterUrl && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setLightboxImage({ src: manga.posterUrl, caption: unifiedMangaTitle });
                      }}
                      aria-label="تكبير صورة الغلاف"
                      className="relative hidden md:block h-[200px] md:h-[250px] lg:h-[300px] xl:h-[340px] aspect-[2/3] rounded-2xl overflow-hidden border border-white/25 shadow-2xl shrink-0 bg-neutral-900 pointer-events-auto cursor-zoom-in hover:border-white/50 transition"
                    >
                      <ContainedArtwork
                        src={manga.posterUrl}
                        alt={unifiedMangaTitle}
                        loading="eager"
                        fetchPriority="high"
                        fit="cover"
                        imgClassName="object-[center_20%]"
                        className="w-full h-full"
                      />
                    </button>
                  )}
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="pointer-events-auto flex-1 min-w-0 flex flex-col gap-3 pb-1 text-right"
                  >
                    {titleAndBadges}
                    {primaryActionBar}
                  </div>
                </div>
              </div>

              <div className="max-w-6xl mx-auto px-5 md:px-7 pt-3">
                {tabsBar}
              </div>
            </>
          );
        })()}

        {/* Main Content Area */}
        <div className="max-w-6xl mx-auto px-4 md:px-6 pt-3.5 space-y-4">

          {/* Info Tab */}
          {activeTab === 'info' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                <div className="lg:col-span-8 bg-[#0f0f13] border border-neutral-800/90 rounded-2xl p-4 sm:p-5 space-y-3">
                  <h2 className="text-sm font-black text-white">القصة</h2>
                  {(() => {
                    const rawDesc = cleanMangaDescription(manga.description);
                    if (!rawDesc) {
                      if (manga.__isPreview || chaptersLoading) {
                        return (
                          <div className="space-y-2 py-1 animate-pulse">
                            <div className="h-3 bg-neutral-800 rounded w-full" />
                            <div className="h-3 bg-neutral-800 rounded w-11/12" />
                            <div className="h-3 bg-neutral-800 rounded w-3/4" />
                          </div>
                        );
                      }
                      return (
                        <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed">
                          لا توجد قصة متاحة لهذا العمل حالياً.
                        </p>
                      );
                    }
                    const isLongDesc = rawDesc.length > 220;
                    let displayDesc = rawDesc;
                    if (isLongDesc && !isDescriptionExpanded) {
                      const sliced = rawDesc.slice(0, 200);
                      const lastSpace = sliced.lastIndexOf(' ');
                      displayDesc = (lastSpace > 130 ? sliced.slice(0, lastSpace) : sliced).trimEnd() + '... ';
                    }
                    return (
                      <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed whitespace-pre-line">
                        {displayDesc}
                        {isLongDesc && (
                          <button
                            type="button"
                            onClick={() => setIsDescriptionExpanded((prev) => !prev)}
                            className="inline font-black text-amber-400 hover:text-amber-300 transition cursor-pointer px-1 align-baseline hover:underline underline-offset-4"
                          >
                            {isDescriptionExpanded ? ' عرض أقل' : 'عرض المزيد'}
                          </button>
                        )}
                      </p>
                    );
                  })()}
                  {Array.isArray(manga.genres) && manga.genres.length > 0 && (
                    <div className="pt-2 border-t border-white/5 flex flex-wrap items-center gap-1.5">
                      {manga.genres.map((g: string, gIdx: number) => (
                        <button
                          key={`${g}-${gIdx}`}
                          type="button"
                          onClick={() =>
                            onNavigate?.('watch', {
                              initialGenre: g,
                              initialMediaKind: 'manga',
                            })
                          }
                          className="min-h-[32px] text-[11px] bg-black/60 border border-white/10 hover:border-amber-400/60 hover:text-amber-300 px-3 py-1 rounded-full text-neutral-200 font-bold transition cursor-pointer"
                        >
                          {translateGenreToArabic(g)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* App Community Score + Work Details */}
                <div className="lg:col-span-4 flex flex-col gap-4">
                  <div className="bg-[#0f0f13] border border-neutral-800/90 rounded-2xl p-4 sm:p-5 space-y-3">
                    <h2 className="text-sm font-black text-white">تقييم القراء</h2>
                    <div className="flex items-center gap-4">
                      <div className="min-w-[76px] p-3 rounded-xl bg-black/50 border border-yellow-500/20 text-center">
                        <div className="text-2xl font-black text-yellow-400 tabular-nums">
                          {appRating.score || '?'}
                        </div>
                        <div className="text-[11px] text-neutral-400 tabular-nums">
                          من {appRating.count} تقييم
                        </div>
                      </div>
                      <div className="flex-1 space-y-2">
                        <div
                          className="flex items-center flex-wrap gap-0.5"
                          onMouseLeave={() => setHoverRating(0)}
                        >
                          {[...Array(10)].map((_, idx) => {
                            const val = idx + 1;
                            const active = hoverRating ? val <= hoverRating : val <= (userEntry?.score || 0);
                            return (
                              <button
                                key={val}
                                type="button"
                                onMouseEnter={() => setHoverRating(val)}
                                onClick={() => void handleRate(val)}
                                className="min-w-[26px] min-h-[36px] flex items-center justify-center cursor-pointer"
                                aria-label={`تقييم ${val} من 10`}
                              >
                                <Star
                                  size={15}
                                  fill={active ? 'currentColor' : 'none'}
                                  className={active ? 'text-yellow-400' : 'text-neutral-600'}
                                />
                              </button>
                            );
                          })}
                        </div>
                        <p className="text-[11px] text-neutral-400 font-bold tabular-nums">
                          {userEntry?.score
                            ? `تقييمك الحالي: ${userEntry.score} / 10`
                            : 'اضغط على النجوم لتقييم العمل'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {(() => {
                    const officialChapters = Number(manga.totalChapters || manga.officialChapters || manga.chaptersCount || 0);
                    const chaptersCountDetails = officialChapters > 0 ? officialChapters : chapters.length;

                    const authorsText =
                      Array.isArray(manga.authors) && manga.authors.length > 0
                        ? manga.authors.map((a: any) => (a.role ? `${a.name} (${a.role})` : a.name)).join(' · ')
                        : undefined;

                    const mangaMetaEntries: { label: string; value: any; fullWidth?: boolean }[] = [
                      { label: 'التقييم', value: Number(manga.rating) > 0 ? `★ ${Number(manga.rating).toFixed(1)} / 10` : undefined },
                      { label: 'النوع', value: manga.originLabel || 'مانجا' },
                      { label: 'الحالة', value: manga.status },
                      { label: 'عدد الفصول', value: chaptersCountDetails > 0 ? `${chaptersCountDetails} فصل` : undefined },
                      { label: 'عدد المجلدات', value: Number(manga.volumesCount) > 0 ? `${manga.volumesCount} مجلد` : undefined },
                      { label: 'سنة الإصدار', value: manga.releaseYear ? String(manga.releaseYear) : undefined },
                      { label: 'فريق العمل', value: authorsText, fullWidth: true },
                    ].filter((m) => m.value && String(m.value).trim().length > 0);

                    if (mangaMetaEntries.length === 0) return null;
                    return (
                      <div className="bg-[#0f0f13] border border-neutral-800/90 rounded-2xl p-4 sm:p-5 space-y-2.5">
                        <h4 className="text-xs font-bold text-neutral-300">تفاصيل العمل</h4>
                        <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 pt-1 border-t border-white/5">
                          {mangaMetaEntries.map((item) => (
                            <div
                              key={item.label}
                              className={`flex flex-col gap-0.5 min-w-0 ${item.fullWidth ? 'col-span-2 pt-1 border-t border-white/5' : ''}`}
                            >
                              <span className="text-[10px] font-bold text-neutral-500">{item.label}</span>
                              <span className={`text-xs font-bold text-neutral-200 tabular-nums ${item.fullWidth ? 'leading-relaxed' : 'truncate'}`}>
                                {item.value}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Related Works */}
              {Array.isArray(manga.related) && manga.related.length > 0 && (
                <section className="space-y-3">
                  <h3 className="text-sm font-black text-white">أعمال مرتبطة</h3>
                  <div
                    className={
                      display.isWideOrUnfolded
                        ? 'grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-3.5'
                        : 'flex gap-3 overflow-x-auto pb-2 hide-scrollbar snap-x snap-mandatory'
                    }
                  >
                    {manga.related.map((rel: any, idx: number) => (
                      <button
                        key={`rel-${rel.id}-${idx}`}
                        type="button"
                        onClick={() => onMangaClick(String(rel.id))}
                        className={`${
                          display.isWideOrUnfolded ? 'w-full' : 'snap-start w-[126px] sm:w-[148px] shrink-0'
                        } theme-keep-dark text-right group cursor-pointer relative aspect-[3/4] rounded-xl overflow-hidden bg-neutral-900 border border-white/10 hover:border-amber-400/60 transition-colors`}
                      >
                        {rel.posterUrl ? (
                          <ContainedArtwork
                            src={rel.posterUrl}
                            alt={rel.title}
                            loading="lazy"
                            className="w-full h-full"
                            imgClassName="group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-neutral-600">
                            <BookOpen size={22} />
                          </div>
                        )}
                        <div
                          className="absolute inset-x-0 bottom-0 z-10 pt-5 pb-2 px-2 bg-gradient-to-t from-black/85 via-black/45 to-transparent text-center"
                          style={{ textShadow: '0 2px 6px rgba(0,0,0,0.98), 0 0 3px rgba(0,0,0,0.95)' }}
                        >
                          <span className="text-[10px] text-neutral-200 font-bold block truncate">
                            {rel.relation} · {rel.originLabel}
                          </span>
                          <span className="text-xs font-black text-white group-hover:text-amber-300 transition-colors line-clamp-2 leading-snug block">
                            <LongPressCopy text={rel.title}>{rel.title}</LongPressCopy>
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* Recommendations */}
              {Array.isArray(manga.recommendations) && manga.recommendations.length > 0 && (
                <section className="space-y-3">
                  <h3 className="text-sm font-black text-white">أعمال مشابهة قد تعجبك</h3>
                  <div
                    className={
                      display.isWideOrUnfolded
                        ? 'grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-3.5'
                        : 'flex gap-3 overflow-x-auto pb-2 hide-scrollbar snap-x snap-mandatory'
                    }
                  >
                    {manga.recommendations.map((rec: any, idx: number) => (
                      <button
                        key={`rec-${rec._id}-${idx}`}
                        type="button"
                        onClick={() => onMangaClick(String(rec._id))}
                        className={`${
                          display.isWideOrUnfolded ? 'w-full' : 'snap-start w-[126px] sm:w-[148px] shrink-0'
                        } theme-keep-dark text-right group cursor-pointer relative aspect-[3/4] rounded-xl overflow-hidden bg-neutral-900 border border-white/10 hover:border-amber-400/60 transition-colors`}
                      >
                        {rec.posterUrl ? (
                          <ContainedArtwork
                            src={rec.posterUrl}
                            alt={rec.title}
                            loading="lazy"
                            className="w-full h-full"
                            imgClassName="group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-neutral-600">
                            <BookOpen size={22} />
                          </div>
                        )}
                        <div
                          className="absolute inset-x-0 bottom-0 z-10 pt-5 pb-2 px-2 bg-gradient-to-t from-black/85 via-black/45 to-transparent text-center"
                          style={{ textShadow: '0 2px 6px rgba(0,0,0,0.98), 0 0 3px rgba(0,0,0,0.95)' }}
                        >
                          <span className="text-[10px] text-amber-300 font-bold tabular-nums block truncate">
                            {rec.originLabel} · {rec.rating}
                          </span>
                          <span className="text-xs font-black text-white group-hover:text-amber-300 transition-colors line-clamp-2 leading-snug block">
                            <LongPressCopy text={rec.title}>{rec.title}</LongPressCopy>
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}

          {/* Chapters Tab */}
          {activeTab === 'chapters' && (
            <div className="space-y-3">
              {chapters.length > 0 && (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <div className="relative flex-1">
                    <Search size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-500" />
                    <input
                      type="text"
                      value={chapterQuery}
                      onChange={(e) => setChapterQuery(e.target.value)}
                      placeholder="ابحث برقم الفصل أو عنوانه..."
                      className="w-full min-h-[44px] bg-[#0f0f13] border border-neutral-800 rounded-xl pr-9 pl-3 text-xs font-bold text-white placeholder-neutral-500 focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void fetchAll(true)}
                      disabled={chaptersLoading}
                      title="تحديث قائمة الفصول"
                      aria-label="تحديث قائمة الفصول"
                      className="min-h-[44px] px-3 rounded-xl bg-[#0f0f13] hover:bg-neutral-800 border border-neutral-800 text-xs font-black text-neutral-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
                    >
                      <RefreshCw size={14} className={chaptersLoading ? 'animate-spin text-amber-400' : ''} />
                      <span>تحديث</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSortDesc((p) => !p)}
                      className="min-h-[44px] px-3.5 rounded-xl bg-[#0f0f13] hover:bg-neutral-800 border border-neutral-800 text-xs font-black text-neutral-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <ArrowUpDown size={14} />
                      <span>{sortDesc ? 'الأحدث أولاً' : 'الأقدم أولاً'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowBatchModal(true)}
                      className="min-h-[44px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-black flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Download size={14} />
                      <span>تنزيل متعدد</span>
                    </button>
                  </div>
                </div>
              )}

              {arChaptersCount > 0 && enChaptersCount > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  {[
                    { id: 'all' as const, label: `الكل (${chapters.length})` },
                    { id: 'ar' as const, label: `عربي (${arChaptersCount})` },
                    { id: 'en' as const, label: `إنجليزي (${enChaptersCount})` },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        userPickedLangFilterRef.current = true;
                        setChapterLangFilter(opt.id);
                      }}
                      className={`min-h-[38px] px-3.5 rounded-xl border text-xs font-black transition cursor-pointer tabular-nums whitespace-nowrap ${
                        chapterLangFilter === opt.id
                          ? 'bg-amber-400 border-amber-400 text-black shadow-md shadow-amber-500/15'
                          : 'bg-[#0f0f13] border-neutral-800 text-neutral-300 hover:border-neutral-600 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}

              {chaptersLoading ? (
                <div className="space-y-2">
                  {[...Array(6)].map((_, i) => (
                    <div key={i} className="h-16 rounded-xl bg-neutral-900 animate-pulse" />
                  ))}
                </div>
              ) : displayedChapters.length === 0 ? (
                <div className="bg-[#0f0f13] border border-neutral-800 rounded-2xl p-8 text-center space-y-3">
                  <p className="text-xs text-neutral-400 font-bold">
                    {chapterQuery.trim()
                      ? 'لا توجد فصول مطابقة لبحثك حالياً.'
                      : 'لا توجد فصول متاحة حالياً لهذا العمل.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      if (chapterQuery.trim()) setChapterQuery('');
                      else if (chapterLangFilter !== 'all') setChapterLangFilter('all');
                      else void fetchAll(true);
                    }}
                    className="min-h-[44px] px-4 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-xs font-black text-white inline-flex items-center gap-2 cursor-pointer transition"
                  >
                    <RefreshCw size={14} />
                    <span>
                      {chapterQuery.trim()
                        ? 'مسح البحث'
                        : chapterLangFilter !== 'all'
                          ? 'عرض كل اللغات'
                          : 'تحديث الفصول'}
                    </span>
                  </button>
                </div>
              ) : (
                <>
                  {arChaptersCount === 0 && enChaptersCount > 0 && (
                    <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl px-3.5 py-2.5 text-xs font-bold text-amber-200">
                      لا تتوفر فصول مترجمة للعربية لهذا العمل من المصادر الحالية؛ يتم عرض الفصول الإنجليزية المتاحة.
                    </div>
                  )}
                  {arChaptersCount > 0 && enChaptersCount > 0 && (
                    <div className="bg-sky-500/10 border border-sky-500/30 rounded-xl px-3.5 py-2.5 text-xs font-bold text-sky-200">
                      تم دمج الفصول الإنجليزية لتعويض الفصول الناقصة أو الأحدث غير المترجمة بعد.
                    </div>
                  )}
                  {(() => {
                    const { visibleChapters, chunkTabs } = (() => {
                      if (chapterQuery.trim()) {
                        return {
                          visibleChapters: displayedChapters,
                          chunkTabs: [] as { key: string; label: string; items: typeof displayedChapters }[],
                        };
                      }
                      const bucketsMap = new Map<number, { items: typeof displayedChapters; maxInt: number }>();
                      for (let i = 0; i < displayedChapters.length; i += 1) {
                        const ch = displayedChapters[i];
                        const rawNum = Number(ch?.chapterNumber ?? ch?.num);
                        const intNum = Number.isFinite(rawNum) && rawNum > 0 ? Math.max(1, Math.floor(rawNum)) : 1;
                        const bucketIdx = Math.floor((intNum - 1) / CHAPTERS_CHUNK_SIZE);
                        let bucket = bucketsMap.get(bucketIdx);
                        if (!bucket) {
                          bucket = { items: [], maxInt: intNum };
                          bucketsMap.set(bucketIdx, bucket);
                        }
                        bucket.items.push(ch);
                        if (intNum > bucket.maxInt) bucket.maxInt = intNum;
                      }
                      const sortedBucketEntries = Array.from(bucketsMap.entries()).sort((a, b) =>
                        sortDesc ? b[0] - a[0] : a[0] - b[0],
                      );
                      const highestBucketIdx =
                        sortedBucketEntries.length > 0
                          ? Math.max(...sortedBucketEntries.map(([idx]) => idx))
                          : 0;

                      if (sortedBucketEntries.length === 1 && displayedChapters.length > CHAPTERS_CHUNK_SIZE) {
                        const totalSubChunks = Math.ceil(displayedChapters.length / CHAPTERS_CHUNK_SIZE);
                        const tabs = Array.from({ length: totalSubChunks }).map((_, idx) => {
                          const start = idx * CHAPTERS_CHUNK_SIZE;
                          const sliceItems = displayedChapters.slice(start, start + CHAPTERS_CHUNK_SIZE);
                          const firstNum = sliceItems[0]?.num || start + 1;
                          const lastNum = sliceItems[sliceItems.length - 1]?.num || start + sliceItems.length;
                          return {
                            key: `ch-sub-${idx}`,
                            label: `${firstNum} - ${lastNum}`,
                            items: sliceItems,
                          };
                        });
                        const safeIdx = Math.min(chapterPageIdx, Math.max(0, tabs.length - 1));
                        return { visibleChapters: tabs[safeIdx]?.items || displayedChapters, chunkTabs: tabs };
                      }

                      if (sortedBucketEntries.length <= 1) {
                        return {
                          visibleChapters: displayedChapters,
                          chunkTabs: [] as { key: string; label: string; items: typeof displayedChapters }[],
                        };
                      }

                      const tabs = sortedBucketEntries.map(([bucketIdx, bucket]) => {
                        const rangeStart = bucketIdx * CHAPTERS_CHUNK_SIZE + 1;
                        const rangeEnd =
                          bucketIdx === highestBucketIdx
                            ? Math.max(rangeStart, bucket.maxInt)
                            : (bucketIdx + 1) * CHAPTERS_CHUNK_SIZE;
                        return {
                          key: `ch-bucket-${bucketIdx}`,
                          label: `${rangeStart} - ${rangeEnd}`,
                          items: bucket.items,
                        };
                      });
                      const safeIdx = Math.min(chapterPageIdx, Math.max(0, tabs.length - 1));
                      return { visibleChapters: tabs[safeIdx]?.items || displayedChapters, chunkTabs: tabs };
                    })();
                    const safePageIdx = Math.min(chapterPageIdx, Math.max(0, chunkTabs.length - 1));

                    return (
                      <>
                        {chunkTabs.length > 1 && (
                          <div className="flex items-center gap-2 overflow-x-auto pb-1.5 hide-scrollbar">
                            {chunkTabs.map((tab, chunkIdx) => {
                              const isActiveChunk = chunkIdx === safePageIdx;
                              return (
                                <button
                                  key={tab.key}
                                  type="button"
                                  onClick={() => setChapterPageIdx(chunkIdx)}
                                  className={`min-h-[40px] px-3.5 py-1.5 rounded-xl border text-xs font-black shrink-0 transition cursor-pointer whitespace-nowrap tabular-nums ${
                                    isActiveChunk
                                      ? 'bg-amber-400 border-amber-400 text-black shadow-md shadow-amber-500/15'
                                      : 'bg-[#0f0f13] border-neutral-800 text-neutral-300 hover:border-neutral-600 hover:text-white'
                                  }`}
                                >
                                  <span dir="ltr">{tab.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                          {visibleChapters.map((ch) => {
                            const read = isChapterRead(ch.num);
                            const isCurrentResume =
                              effectiveLastReadChapter !== undefined &&
                              Number(ch.chapterNumber) === effectiveLastReadChapter;
                            const offlineId = offlineMap.get(ch.id);
                            const cleanChapterTitle =
                              ch.title &&
                              !String(ch.title).trim().match(/^(?:chapter|ch\.?|الفصل)?\s*\d+(?:\.\d+)?$/i)
                                ? String(ch.title).trim()
                                : '';
                            return (
                              <div
                                key={ch.id}
                                className={`cv-row border rounded-xl p-3 flex items-center justify-between gap-2 transition ${
                                  isCurrentResume
                                    ? 'bg-amber-500/10 border-amber-400/70'
                                    : read
                                    ? 'bg-[#0f0f13] border-emerald-500/30 opacity-85'
                                    : 'bg-[#0f0f13] border-neutral-800 hover:border-amber-400/50'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    onReadChapter({
                                      manga,
                                      chapter: ch,
                                      chapters: ascSortedChapters,
                                      initialPage: isCurrentResume ? effectiveLastReadPage : 1,
                                      offlineItemId: offlineId,
                                    })
                                  }
                                  className="flex-1 min-w-0 text-right min-h-[44px] flex flex-col justify-center cursor-pointer"
                                >
                                  <div className="flex items-center gap-2">
                                    <span
                                      className={`text-sm font-black tabular-nums truncate ${
                                        isCurrentResume ? 'text-amber-300' : 'text-white'
                                      }`}
                                    >
                                      الفصل {ch.num}
                                    </span>
                                    {isCurrentResume && (
                                      <span className="text-[10px] font-black text-amber-300 shrink-0">
                                        · آخر قراءة
                                      </span>
                                    )}
                                    {read && !isCurrentResume && (
                                      <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
                                    )}
                                  </div>
                                  {cleanChapterTitle && (
                                    <span className="text-[11px] font-bold text-neutral-300 truncate">
                                      {cleanChapterTitle}
                                    </span>
                                  )}
                                  <span className="text-[11px] text-neutral-400 truncate tabular-nums">
                                    {ch.languageLabel || (ch.language === 'en' ? 'إنجليزي' : 'عربي')}
                                    {Number(ch.pagesCount) > 0 ? ` · ${ch.pagesCount} صفحة` : ''}
                                    {offlineId ? ' · محفوظ أوفلاين' : ''}
                                  </span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    void requestSystemStoragePermission();
                                    downloadManagerService.enqueueMangaBatch(
                                      { ...manga, title: getUnifiedWorkTitle(manga, 'مانجا') },
                                      [ch],
                                    );
                                    onNavigateDownloads();
                                  }}
                                  aria-label={`تنزيل الفصل ${ch.num}`}
                                  className="min-w-[44px] min-h-[44px] rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-300 hover:text-amber-300 flex items-center justify-center shrink-0 cursor-pointer transition"
                                >
                                  <Download size={16} />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </>
                    );
                  })()}
                </>
              )}
            </div>
          )}

          {/* Comments Tab */}
          {activeTab === 'comments' && (
            <div className="space-y-4">
              <form
                onSubmit={handlePostComment}
                className="bg-[#0f0f13] border border-neutral-800 rounded-2xl p-4 space-y-3"
              >
                <textarea
                  rows={2}
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  placeholder={user ? 'شارك رأيك أو نظرياتك حول هذا العمل...' : 'سجل دخولك لكتابة تعليق...'}
                  className="w-full bg-black/50 border border-neutral-800 rounded-xl p-3 text-xs sm:text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-amber-400 resize-none"
                />
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-xs text-neutral-300 font-bold cursor-pointer select-none min-h-[44px]">
                    <input
                      type="checkbox"
                      checked={isSpoiler}
                      onChange={(e) => setIsSpoiler(e.target.checked)}
                      className="rounded accent-amber-400"
                    />
                    <span>يحتوي على حرق أحداث</span>
                  </label>
                  <button
                    type="submit"
                    disabled={submittingComment || !newComment.trim()}
                    className="min-h-[44px] px-5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-black text-xs font-black flex items-center gap-2 cursor-pointer"
                  >
                    <Send size={14} />
                    <span>إرسال</span>
                  </button>
                </div>
              </form>

              {commentsLoading ? (
                <div className="py-10 flex justify-center">
                  <Loader2 className="animate-spin text-amber-400" size={24} />
                </div>
              ) : topLevelComments.length === 0 ? (
                <div className="bg-[#0f0f13] border border-neutral-800 rounded-2xl p-8 text-center text-xs text-neutral-400 font-bold">
                  لا توجد تعليقات حتى الآن. كن أول من يشارك رأيه!
                </div>
              ) : (
                <div className="space-y-3">
                  {topLevelComments.map((c) => (
                    <AnimeCommentItem
                      key={c.id}
                      comment={c}
                      user={user}
                      workPoster={manga?.posterUrl}
                      replies={repliesByParent[c.id || ''] || []}
                      onAddReply={handleAddReply}
                      onUserClick={onUserClick}
                      onDeleteLocally={(cid: string) =>
                        setComments((prev) => prev.filter((item) => item.id !== cid))
                      }
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Reading List Selection Modal */}
        <ViewportPortal>
          <AnimatePresence>
            {showListModal && (
              <div
                className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center sm:p-4 font-sans"
                style={{ height: 'var(--vv-height, 100dvh)' }}
                dir="rtl"
              >
                <div
                  onClick={() => setShowListModal(false)}
                  className="absolute inset-0 bg-black/80 backdrop-blur-sm"
                />
                <motion.div
                  initial={{ opacity: 0, y: 24 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 24 }}
                  className="relative w-full sm:max-w-md bg-[#0f0f13] border border-neutral-800 rounded-t-3xl sm:rounded-3xl p-5 space-y-4 z-10 max-h-[85dvh] overflow-y-auto"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-black text-white">إضافة إلى مكتبة القراءة</h3>
                    <button
                      type="button"
                      onClick={() => setShowListModal(false)}
                      aria-label="إغلاق"
                      className="min-w-[44px] min-h-[44px] rounded-xl bg-neutral-900 flex items-center justify-center text-neutral-400 hover:text-white cursor-pointer"
                    >
                      <X size={18} />
                    </button>
                  </div>

                  <div className="space-y-2">
                    {READING_LISTS.map((l) => {
                      const active = userEntry?.status === l.id;
                      return (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() => void handleSelectListStatus(l.id)}
                          className={`w-full min-h-[46px] px-4 rounded-xl border flex items-center justify-between text-xs font-black transition cursor-pointer ${
                            active
                              ? 'bg-amber-500/15 border-amber-400 text-amber-300'
                              : 'bg-neutral-900/70 border-neutral-800 text-neutral-300 hover:bg-neutral-800'
                          }`}
                        >
                          <span>{l.label}</span>
                          {active && <Check size={16} className="text-amber-400" />}
                        </button>
                      );
                    })}
                  </div>

                  {customLists.length > 0 && (
                    <div className="pt-2 border-t border-white/10 space-y-2">
                      <div className="text-xs font-bold text-neutral-400">قوائمك المخصصة</div>
                      {customLists.map((cl) => {
                        const checked = Boolean(userEntry?.customLists?.[cl.id]);
                        const colorOpt = getCustomListColorOption(cl.color);
                        return (
                          <button
                            key={cl.id}
                            type="button"
                            onClick={() => void handleToggleCustomList(cl.id)}
                            className={`w-full min-h-[44px] px-4 rounded-xl border flex items-center justify-between text-xs font-bold transition cursor-pointer ${
                              checked
                                ? colorOpt.inactiveClass
                                : 'bg-neutral-900/60 border-neutral-800 text-neutral-300'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${colorOpt.dotClass}`} />
                              <span className="truncate">{cl.name}</span>
                            </span>
                            {checked && <Check size={15} className="text-white shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <form onSubmit={handleCreateCustomList} className="flex gap-2 pt-2">
                    <input
                      type="text"
                      value={newListName}
                      onChange={(e) => setNewListName(e.target.value)}
                      placeholder="إنشاء قائمة جديدة..."
                      className="flex-1 min-h-[44px] bg-black/50 border border-neutral-800 rounded-xl px-3 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                    <button
                      type="submit"
                      className="min-h-[44px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-black cursor-pointer"
                    >
                      إنشاء
                    </button>
                  </form>
                </motion.div>
              </div>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {showCompleteConfirm && (() => {
              const totalCh = Number(manga.chaptersCount || chapters.length || 0);
              const reward = getMangaRewards(totalCh);
              const eco = getEconomyConfig();
              return (
                <div
                  className="fixed inset-0 z-[135] flex items-center justify-center p-4 font-sans"
                  style={{ height: 'var(--vv-height, 100dvh)' }}
                  dir="rtl"
                >
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onClick={() => setShowCompleteConfirm(false)}
                    className="absolute inset-0 bg-black/85 backdrop-blur-sm"
                  />
                  <motion.div
                    initial={{ opacity: 0, scale: 0.94, y: 12 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.94, y: 12 }}
                    className="relative w-full max-w-md bg-[#0f0f13] border border-amber-500/30 rounded-3xl p-5 space-y-4 z-10 shadow-2xl"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center text-amber-300 shrink-0">
                          <CheckCircle2 size={20} />
                        </div>
                        <div>
                          <h3 className="text-base font-black text-white">تأكيد إكمال العمل</h3>
                          <p className="text-[11px] font-bold text-neutral-400">
                            {totalCh > 0 ? `${totalCh} فصل مسجل` : 'إكمال يدوي للمكتبة'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowCompleteConfirm(false)}
                        aria-label="إغلاق"
                        className="w-9 h-9 rounded-xl bg-neutral-900 flex items-center justify-center text-neutral-400 hover:text-white cursor-pointer"
                      >
                        <X size={16} />
                      </button>
                    </div>

                    <div className="bg-amber-500/10 border border-amber-500/20 rounded-2xl p-3.5 space-y-1.5">
                      <p className="text-xs font-bold text-neutral-200 leading-relaxed">
                        اختر طريقة إضافة <span className="text-amber-300">{getUnifiedWorkTitle(manga, 'هذا العمل')}</span> إلى قائمة المكتملين:
                      </p>
                      <div className="flex items-center gap-3 pt-1 text-xs font-black">
                        <span className="text-amber-300">+{reward.xp} XP</span>
                        <span className="text-neutral-600">•</span>
                        <span className="text-emerald-300">+{reward.coins} كوينز</span>
                      </div>
                      <p className="text-[10px] font-bold text-neutral-400">
                        المكافآت اليدوية موحدة ومحدودة بـ {eco.manualCompleteDailyCap} أعمال يومياً للأنمي والمانجا معاً.
                      </p>
                    </div>

                    <div className="space-y-2.5">
                      <button
                        type="button"
                        onClick={() => void executeCompleteStatus(true)}
                        className="w-full min-h-[46px] px-4 rounded-2xl bg-gradient-to-l from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-black text-xs font-black transition cursor-pointer"
                      >
                        تأكيد الإكمال وحصد المكافأة
                      </button>
                      <button
                        type="button"
                        onClick={() => void executeCompleteStatus(false)}
                        className="w-full min-h-[44px] px-4 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 text-neutral-200 text-xs font-bold transition cursor-pointer"
                      >
                        قرأته سابقاً / إضافة سريعة للقائمة بدون مكافأة
                      </button>
                    </div>
                  </motion.div>
                </div>
              );
            })()}
          </AnimatePresence>

          <AnimatePresence>
            {completionNotice && (
              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 16 }}
                dir="rtl"
                className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[140] max-w-[90vw] px-4 py-2.5 rounded-2xl bg-[#111116]/95 border border-amber-500/35 text-xs font-bold text-amber-200 shadow-2xl flex items-center gap-2 backdrop-blur-md"
              >
                <AlertCircle size={15} className="text-amber-400 shrink-0" />
                <span>{completionNotice}</span>
              </motion.div>
            )}
          </AnimatePresence>
        </ViewportPortal>

        <BatchChapterDownloadModal
          isOpen={showBatchModal}
          onClose={() => setShowBatchModal(false)}
          manga={{
            _id: String(manga._id),
            mangadexId: manga.mangadexId || null,
            title: getUnifiedWorkTitle(manga, 'مانجا'),
            posterUrl: manga.posterUrl,
            mediaFormat: manga.mediaFormat,
          }}
          chapters={ascSortedChapters}
          isChapterRead={isChapterRead}
          onStartDownloads={onNavigateDownloads}
        />
        <ImageLightboxModal
          src={lightboxImage?.src || null}
          alt={getUnifiedWorkTitle(manga, 'مانجا')}
          caption={lightboxImage?.caption}
          onClose={() => setLightboxImage(null)}
        />
      </div>
    </PullToRefresh>
  );
}
