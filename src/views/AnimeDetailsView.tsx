import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Play, Star, List, MessageCircle, Heart, Share2, Info, ChevronRight, Loader2, Users, Youtube, X, Plus, LogIn, ThumbsUp, ThumbsDown, Copy, Reply, Flag, EyeOff, Eye, Edit2, Trash2, ShieldCheck, CheckSquare, CheckCircle2, PlayCircle, Trophy, Send, Flame, Download, Lightbulb, Home, RefreshCw, AlertCircle, BookOpen } from 'lucide-react';
import { Search } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { db } from '../firebase';
import { doc, updateDoc, increment, collection, query, where, getDocs } from 'firebase/firestore';
import { listService, CustomList, MainListStatus, AnimeEntry, getAnimeRewards, isActiveLibraryEntry, getCustomListColorOption } from '../services/listService';
import { Recommendation, getApprovedRecommendations, addRecommendation, Comment, getComments, addComment, updateCommentInteraction, updateRecommendationInteraction } from '../services/animeInteractionService';
import { notificationsService } from '../services/notificationsService';
import { isStaffEmail } from '../services/moderationService';
import { clientCache } from '../utils/clientCache';
import { cloudCatalogService, rememberAnimeSlugHint, getAnimeSlugHint, rememberMangaHint, getRecentEpisodeTitleForAnime, getWorkPreview } from '../services/cloudCatalogService';
import { LongPressCopy } from '../components/LongPressCopy';
import { openExternalUrl } from '../utils/externalNavigation';
import ViewportPortal from '../components/ViewportPortal';
import PullToRefresh from '../components/PullToRefresh';
import BatchDownloadModal from '../components/BatchDownloadModal';
import { useDeviceDisplay } from '../hooks/useDeviceDisplay';
import { useAutoHideOnPhoneScroll } from '../hooks/useAutoHideOnPhoneScroll';
import { computeCutoutBarGeometry } from '../utils/viewportMetrics';
import { FALLBACK_POSTER_DATA_URL } from '../utils/posterFallback';
import { preloadViewChunk } from '../utils/viewPreloader';
import { cleanAnimeTitle, getUnifiedWorkTitle, isGarbageAnimeBadgeTitle } from '../utils/animeTitleCleaner';
import { downloadImageInApp } from '../utils/imageDownloadHelper';
import ContainedArtwork from '../components/ContainedArtwork';
import { shareContent, buildAnimeSharePayload } from '../utils/shareHelper';
import { fetchAnimeFillerMap, type EpisodeFillerMap } from '../services/fillerService';

function RecommendationItem({ rec, user, isMod, onDelete }: any) {
  const [likes, setLikes] = useState(rec.likes || 0);
  const [dislikes, setDislikes] = useState(rec.dislikes || 0);
  const [userVote, setUserVote] = useState<'like'|'dislike'|null>(null);

  const handleLike = async () => {
    if (!user) return;
    const isNewLike = userVote !== 'like';
    const newLikes = isNewLike ? likes + 1 : Math.max(0, likes - 1);
    let newDislikes = dislikes;
    if (userVote === 'dislike') newDislikes = Math.max(0, newDislikes - 1);
    setLikes(newLikes);
    setDislikes(newDislikes);
    setUserVote(isNewLike ? 'like' : null);

    if (isNewLike && rec.userId && rec.userId !== user.id) {
      const targetAnimeId = String(rec.animeId || rec.targetAnimeId || '');
      void notificationsService.createUserNotification(rec.userId, {
        title: '👍 إعجاب جديد بتوصيتك!',
        body: `أُعجب ${user.displayName || 'أحد الأعضاء'} بتوصيتك لـ "${rec.targetAnimeTitle || 'أنمي'}"`,
        type: 'social',
        linkTo: targetAnimeId ? `anime_details:${targetAnimeId}` : 'notifications',
        metadata: {
          ...(targetAnimeId ? { animeId: targetAnimeId } : {}),
          recommendationId: rec.id,
        },
        dedupeKey: `like_rec_${user.id}_${rec.id}`,
      });
    }

    await updateRecommendationInteraction(rec.id, { likes: newLikes, dislikes: newDislikes });
    
    if (isNewLike) {
      import('../services/gamificationService').then(({ incrementInteraction }) => {
        incrementInteraction(rec.userId, 'like');
      });
    } else {
      try {
        const uRef = doc(db, 'users', rec.userId);
        await updateDoc(uRef, { likesReceived: increment(-1) });
      } catch (e) {}
    }
  };

  const handleDislike = async () => {
    if (!user) return;
    const isNewDislike = userVote !== 'dislike';
    const newDislikes = isNewDislike ? dislikes + 1 : dislikes - 1;
    let newLikes = likes;
    if (userVote === 'like') newLikes -= 1;
    setDislikes(newDislikes);
    setLikes(newLikes);
    setUserVote(isNewDislike ? 'dislike' : null);
    await updateRecommendationInteraction(rec.id, { likes: newLikes, dislikes: newDislikes });
  };

  return (
    <div className="bg-app-surface flex gap-4 p-4 rounded-xl shadow-md relative group">
       {isMod && (
          <button onClick={() => onDelete(rec.id)} className="absolute top-2 left-2 p-2 bg-red-600/10 text-red-500 rounded-lg opacity-0 group-hover:opacity-100 transition hover:bg-red-600/20 z-20">
            <Trash2 size={14} />
          </button>
        )}
        
        <div className="flex flex-col gap-2 flex-1">
          <div className="flex justify-between items-start">
            <div>
              <span className="bg-green-500/20 text-green-400 text-[10px] font-bold px-2 py-0.5 rounded-sm line-clamp-1">{rec.targetAnimeTitle}</span>
            </div>
          </div>
          <p className="text-xs text-neutral-300 leading-relaxed bg-app-surface-2 p-3 rounded-lg">
            "{rec.reason}"
          </p>
          <div className="flex items-center gap-4 mt-2">
             <button onClick={handleLike} className={`flex items-center gap-1.5 text-xs transition ${userVote === 'like' ? 'text-blue-500' : 'text-neutral-500 hover:text-blue-400'}`}>
               <ThumbsUp size={14} /> <span>{likes}</span>
             </button>
             <button onClick={handleDislike} className={`flex items-center gap-1.5 text-xs transition ${userVote === 'dislike' ? 'text-red-500' : 'text-neutral-500 hover:text-red-400'}`}>
               <ThumbsDown size={14} /> <span>{dislikes}</span>
             </button>
          </div>
        </div>
    </div>
  );
}
import { moderationService } from '../services/moderationService';
import AnimeCommentItem from '../components/AnimeCommentItem';
import RelatedAnimeCard from '../components/RelatedAnimeCard';

interface AnimeDetailsProps {
  id?: string;
  showComments?: boolean;
  focusCommentId?: string;
  autoplayEpisode?: string;
  onBack: () => void;
  onHome?: () => void;
  onWatch: (episode: any, anime: any) => void;
  onAnimeClick?: (id: string, autoplayEpisode?: string) => void;
  onMangaClick?: (id: string) => void;
  onNavigate?: (view: string, props?: any) => void;
}

const MAIN_LISTS: { id: MainListStatus, label: string, icon: React.ElementType, color: string }[] = [
  { id: 'watching', label: 'أشاهده حالياً', icon: PlayCircle, color: 'text-green-500' },
  { id: 'completed', label: 'مكتمل', icon: CheckSquare, color: 'text-blue-500' },
  { id: 'plan_to_watch', label: 'أنوي مشاهدته', icon: List, color: 'text-purple-500' },
  { id: 'on_hold', label: 'مؤجل', icon: Info, color: 'text-yellow-500' },
  { id: 'dropped', label: 'ملغي', icon: Trash2, color: 'text-neutral-500' },
];

const normalizeFranchiseTitle = (title?: string | null): string =>
  String(title || '')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const extractFranchiseRoot = (rawTitle?: string | null): string => {
  const s = String(rawTitle || '').trim();
  if (!s) return '';
  const beforeDelim = s.split(/\s*[:：\-–—]\s*/)[0] || s;
  const cleaned = beforeDelim
    .replace(/\b(?:the\s+)?(?:movie|film|ova|ona|specials?|recap|summary|gaiden|side\s*story|extra|cm|pv|pilot|short)\b/gi, ' ')
    .replace(/\b(?:season|cour|part|stage|chapter)\s*\d+\b/gi, ' ')
    .replace(/\b\d+(?:st|nd|rd|th)\s*(?:season|cour|part)\b/gi, ' ')
    .replace(/\b(?:final|second|third|fourth|fifth|new)\s+season\b/gi, ' ')
    .replace(/\b(?:II|III|IV|V|VI)\b/g, ' ')
    .replace(/(?:الموسم|الجزء|القسم|فيلم|أوفا|أونا|خاصة)\s*(?:\d+|الأول|الثاني|الثالث|الرابع|الخامس)?/g, ' ');
  const norm = normalizeFranchiseTitle(cleaned);
  if (!norm) return '';
  const words = norm.split(' ').filter(Boolean);
  if (words.length >= 2 || norm.length >= 10) return norm;
  return '';
};

const isFranchiseMatchInRec = (
  rec: { id?: any; anilistId?: any; title?: string | null },
  blockedIds: Set<string>,
  blockedTitles: Set<string>,
  franchiseRoots: string[],
): boolean => {
  const idStr = String(rec.id || '').trim();
  const alStr = rec.anilistId ? String(rec.anilistId).trim() : '';
  if (idStr && (blockedIds.has(idStr) || blockedIds.has(idStr.replace(/^al-/, '')))) return true;
  if (alStr && (blockedIds.has(alStr) || blockedIds.has(`al-${alStr}`))) return true;
  const recNorm = normalizeFranchiseTitle(rec.title);
  if (!recNorm) return false;
  if (blockedTitles.has(recNorm)) return true;
  for (const root of franchiseRoots) {
    if (recNorm === root || recNorm.startsWith(`${root} `)) return true;
  }
  return false;
};

const GENRES_AR_MAP: Record<string, string> = {
  action: 'أكشن',
  adventure: 'مغامرات',
  comedy: 'كوميدي',
  drama: 'دراما',
  fantasy: 'فانتازيا',
  mystery: 'غموض',
  romance: 'رومانسي',
  'sci-fi': 'خيال علمي',
  'science fiction': 'خيال علمي',
  'slice of life': 'شريحة من الحياة',
  sports: 'رياضي',
  supernatural: 'خوارق',
  suspense: 'إثارة',
  thriller: 'إثارة وتشويق',
  psychological: 'نفسي',
  horror: 'رعب',
  isekai: 'إيسيكاي',
  'martial arts': 'فنون قتالية',
  historical: 'تاريخي',
  mecha: 'ميكا',
  music: 'موسيقى',
  school: 'مدرسي',
  military: 'عسكري',
  shounen: 'شونين',
  seinen: 'سينين',
  shoujo: 'شوجو',
  josei: 'جوسي',
  parody: 'محاكاة ساخرة',
  superpower: 'قوى خارقة',
  'super power': 'قوى خارقة',
  demons: 'شياطين',
  vampire: 'مصاصي دماء',
  space: 'فضاء',
  game: 'ألعاب',
  samurai: 'ساموراي',
  magic: 'سحر',
  police: 'شرطة',
  detective: 'تحقيق',
  mythology: 'أساطير',
  gore: 'دموي',
  'award winning': 'حائز على جوائز',
  gourmet: 'طهي',
  'mahou shoujo': 'فتيات سحريات',
  ecchi: 'إيتشي',
  'avant garde': 'طليعي',
};

function toArabicGenre(genre: string): string {
  if (!genre) return '';
  const trimmed = String(genre).trim();
  if (/[\u0600-\u06FF]/.test(trimmed)) return trimmed;
  return GENRES_AR_MAP[trimmed.toLowerCase()] || trimmed;
}

function needsSynopsisArabicTranslation(text?: string | null): boolean {
  if (!text || typeof text !== 'string') return false;
  const trimmed = text.trim();
  if (trimmed.length < 15) return false;
  const arabicChars = (trimmed.match(/[\u0600-\u06FF]/g) || []).length;
  const latinWords = trimmed.match(/[A-Za-z]{3,}/g) || [];
  if (latinWords.length < 4) return false;
  const latinChars = (trimmed.match(/[A-Za-z]/g) || []).length;
  return (arabicChars < 20 || latinWords.length >= 12) && arabicChars < latinChars * 0.45;
}

const RELATION_TYPES_AR: Record<string, string> = {
  'Sequel': 'تكملة',
  'Prequel': 'قصة سابقة',
  'Alternative setting': 'قصة بديلة',
  'Alternative version': 'نسخة بديلة',
  'Side story': 'قصة جانبية',
  'Summary': 'ملخص',
  'Full story': 'قصة كاملة',
  'Parent story': 'القصة الرئيسية',
  'Spin-off': 'عمل مشتق',
  'Adaptation': 'اقتباس',
  'Character': 'شخصية',
  'Other': 'أخرى'
};

const RECENT_RANDOM_IDS: string[] = [];

function recordRandomAnimeSeen(animeId?: string | number, malId?: string | number) {
  const candidates = [animeId, malId]
    .map((v) => (v !== undefined && v !== null ? String(v).trim() : ''))
    .filter((v) => v && v !== 'random' && v !== 'unknown');
  for (const c of candidates) {
    const idx = RECENT_RANDOM_IDS.indexOf(c);
    if (idx !== -1) RECENT_RANDOM_IDS.splice(idx, 1);
    RECENT_RANDOM_IDS.push(c);
  }
  while (RECENT_RANDOM_IDS.length > 25) {
    RECENT_RANDOM_IDS.shift();
  }
}

function cleanSynopsisText(raw: unknown): string {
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

function createTimeoutSignal(ms: number): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const timer = window.setTimeout(() => {
    controller.abort();
  }, ms);
  return {
    signal: controller.signal,
    cleanup: () => window.clearTimeout(timer),
  };
}

function isAbortOrTimeoutError(err: any): boolean {
  return Boolean(
    err &&
      (err.name === 'AbortError' ||
        err.name === 'TimeoutError' ||
        err.code === 20 ||
        /aborted|timed?\s*out/i.test(String(err.message || '')))
  );
}

export default function AnimeDetailsView({ id, showComments = false, focusCommentId, autoplayEpisode, onBack, onHome, onWatch, onAnimeClick, onMangaClick, onNavigate }: AnimeDetailsProps) {
  const { user, signIn, userRole, userData } = useAuth();
  const [anime, setAnime] = useState<any>(() => {
    if (!id || id === 'random') return null;
    const c = clientCache.get<any>(`client_anime_details_v15_${id}`);
    if (c && !isGarbageAnimeBadgeTitle(c.title)) return c;
    const p = getWorkPreview(id);
    return p && !isGarbageAnimeBadgeTitle(p.title) ? p : null;
  });
  const [loading, setLoading] = useState<boolean>(() => {
    if (!id || id === 'random') return true;
    const c = clientCache.get<any>(`client_anime_details_v15_${id}`);
    const p = getWorkPreview(id);
    const hasC = Boolean(c && !isGarbageAnimeBadgeTitle(c.title));
    const hasP = Boolean(p && !isGarbageAnimeBadgeTitle(p.title));
    return !hasC && !hasP;
  });
  const [refreshingDetails, setRefreshingDetails] = useState<boolean>(() => {
    if (!id || id === 'random') return false;
    const c = clientCache.get<any>(`client_anime_details_v15_${id}`);
    const p = getWorkPreview(id);
    const hasC = Boolean(c && !isGarbageAnimeBadgeTitle(c.title));
    const hasP = Boolean(p && !isGarbageAnimeBadgeTitle(p.title));
    return !hasC && hasP;
  });
  const [randomLoading, setRandomLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [appRating, setAppRating] = useState<{score: number, count: number}>({score: 0, count: 0});
  const display = useDeviceDisplay();
  const [showListModal, setShowListModal] = useState(false);
  const {
    anchorRef: detailsTopBarRef,
    isAutoHideActive: autoHideDetailsBar,
    isVisible: showDetailsBar,
  } = useAutoHideOnPhoneScroll<HTMLDivElement>({ resetKey: id });

  const consumedAutoplayRef = React.useRef<string | null>(null);

  const resolvedRecentTitle = anime ? getRecentEpisodeTitleForAnime(anime, id) : null;
  const displayAnimeTitle = anime
    ? getUnifiedWorkTitle(anime, resolvedRecentTitle || 'Anime')
    : '';
  const animeDisplayTitle = displayAnimeTitle || anime?.title || '';

  // Autoplay episode if specified (single-shot per id+episode so synopsis updates/back-navigation never loop)
  useEffect(() => {
    if (anime && autoplayEpisode) {
      const key = `${id}:${autoplayEpisode}`;
      if (consumedAutoplayRef.current === key) return;
      const targetEp = anime.episodes?.find((e: any) => e.num === autoplayEpisode || e.title?.includes(autoplayEpisode) || e.num === parseInt(autoplayEpisode).toString());
      if (targetEp) {
        consumedAutoplayRef.current = key;
        const resolvedSeason =
          targetEp.seasonNumber && Number(targetEp.seasonNumber) > 1
            ? Number(targetEp.seasonNumber)
            : Number(anime.activeSeason || 1);
        console.log(`[Autoplay] Launching watch player for episode ${autoplayEpisode}`);
        onWatch(
          { ...targetEp, seasonNumber: resolvedSeason },
          {
            ...anime,
            title: animeDisplayTitle || anime.title,
            ...(resolvedRecentTitle ? { recentMatchedTitle: resolvedRecentTitle } : {}),
          },
        );
      }
    }
  }, [id, anime, animeDisplayTitle, resolvedRecentTitle, autoplayEpisode, onWatch]);
  
  const [userEntry, setUserEntry] = useState<AnimeEntry | null>(null);
  const [customLists, setCustomLists] = useState<CustomList[]>([]);
  const [newListName, setNewListName] = useState('');
  const [creatingCustomList, setCreatingCustomList] = useState(false);
  const [isLoadingLists, setIsLoadingLists] = useState(false);
  const [activeTab, setActiveTab] = useState<'story' | 'episodes' | 'characters' | 'photos' | 'recommendations'>('story');
  const [photoDownloadFeedback, setPhotoDownloadFeedback] = useState<string | null>(null);
  const [isDescriptionExpanded, setIsDescriptionExpanded] = useState(false);
  const [visibleCharactersLimit, setVisibleCharactersLimit] = useState(30);

  useEffect(() => {
    setIsDescriptionExpanded(false);
    setVisibleCharactersLimit(30);
    setPictures([]);
    setSelectedPhoto(null);
    fetchedPicturesKeyRef.current = null;
    fetchedCharactersKeyRef.current = null;
  }, [id]);

  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [showAddRecModal, setShowAddRecModal] = useState(false);
  const [recSearchQuery, setRecSearchQuery] = useState('');
  const [recSearchResults, setRecSearchResults] = useState<any[]>([]);
  const [searchingRecs, setSearchingRecs] = useState(false);
  const [selectedRecAnime, setSelectedRecAnime] = useState<any>(null);
  const [recReason, setRecReason] = useState('');
  const [submittingRec, setSubmittingRec] = useState(false);
  const [recFeedback, setRecFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [confirmDeleteRecId, setConfirmDeleteRecId] = useState<string | null>(null);
  const [deletingRec, setDeletingRec] = useState(false);

  useEffect(() => {
    if (!recFeedback) return;
    const t = setTimeout(() => setRecFeedback(null), 4500);
    return () => clearTimeout(t);
  }, [recFeedback]);

  useEffect(() => {
    const q = recSearchQuery.trim();
    if (q.length < 2 || selectedRecAnime) {
      setRecSearchResults([]);
      setSearchingRecs(false);
      return;
    }

    const controller = new AbortController();
    const delayDebounceFn = setTimeout(async () => {
      setSearchingRecs(true);
      try {
        const res = await fetch(`/api/anime/search?q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
        });
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          setRecSearchResults(json.data.slice(0, 15));
        } else {
          setRecSearchResults([]);
        }
      } catch (e: any) {
        if (e?.name !== 'AbortError') {
          console.error(e);
        }
      } finally {
        if (!controller.signal.aborted) {
          setSearchingRecs(false);
        }
      }
    }, 350);

    return () => {
      clearTimeout(delayDebounceFn);
      controller.abort();
    };
  }, [recSearchQuery, selectedRecAnime]);

  const [pictures, setPictures] = useState<string[]>([]);
  const [loadingPictures, setLoadingPictures] = useState(false);
  const [selectedPhoto, setSelectedPhoto] = useState<string | null>(null);
  const [downloadingPhoto, setDownloadingPhoto] = useState(false);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [selectedSeasonNum, setSelectedSeasonNum] = useState<number>(1);
  const [episodeFilterQuery, setEpisodeFilterQuery] = useState<string>('');
  const [episodeSortDesc, setEpisodeSortDesc] = useState<boolean>(false);
  const [episodePageIdx, setEpisodePageIdx] = useState<number>(0);
  const [showBatchDownloadModal, setShowBatchDownloadModal] = useState<boolean>(false);
  const [fillerMap, setFillerMap] = useState<EpisodeFillerMap>({});
  const [hideFillers, setHideFillers] = useState<boolean>(false);

  const EPISODES_CHUNK_SIZE = 100;

  useEffect(() => {
    if (anime) {
      const defaultSeason = anime.activeSeason || anime.seasonsList?.[0]?.seasonNumber || 1;
      setSelectedSeasonNum(defaultSeason);
    }
  }, [anime?._id, anime?.activeSeason]);

  const activeSeasonEpisodes = React.useMemo(() => {
    if (!anime) return [];
    const eps = Array.isArray(anime.episodes) ? anime.episodes : [];
    if (eps.length > 0) return eps;
    if (anime.status === 'قادم') return [];
    return eps;
  }, [anime]);

  useEffect(() => {
    setEpisodePageIdx(0);
  }, [anime?._id, selectedSeasonNum, episodeSortDesc, episodeFilterQuery, hideFillers]);

  useEffect(() => {
    let cancelled = false;
    setFillerMap({});
    setHideFillers(false);
    const malIdVal = anime?.malId || (/^\d+$/.test(String(anime?._id || '')) ? anime?._id : '');
    if (activeTab !== 'episodes' || !malIdVal) return;
    void fetchAnimeFillerMap(malIdVal).then((map) => {
      if (!cancelled) setFillerMap(map);
    });
    return () => {
      cancelled = true;
    };
  }, [activeTab, anime?.malId, anime?._id]);

  const prefetchedSeasonKeyRef = React.useRef<string>('');
  const fetchGenerationRef = React.useRef(0);
  const fetchAbortRef = React.useRef<AbortController | null>(null);
  const fetchedPicturesKeyRef = React.useRef<string | null>(null);
  const fetchedCharactersKeyRef = React.useRef<string | null>(null);
  const enrichedCharactersKeysRef = React.useRef<Set<string>>(new Set());
  const enrichedSectionsKeysRef = React.useRef<Set<string>>(new Set());
  const [loadingCharacters, setLoadingCharacters] = useState(false);
  const [loadingSections, setLoadingSections] = useState(false);
  const translatingSynopsisRef = React.useRef<string | null>(null);

  const translateSynopsisIfNeeded = useCallback((dataObj: any, generation: number) => {
    if (!dataObj) return;
    const rawDesc = cleanSynopsisText(dataObj.description);
    if (!rawDesc || !needsSynopsisArabicTranslation(rawDesc)) return;
    const targetKey = `${id}:${rawDesc.slice(0, 60)}`;
    if (translatingSynopsisRef.current === targetKey) return;
    translatingSynopsisRef.current = targetKey;

    const targetId = String(dataObj._id || (id !== 'random' ? id : '') || dataObj.malId || '');
    const applyTranslated = (rawArabic: string) => {
      if (generation !== fetchGenerationRef.current) return;
      const translatedText = cleanSynopsisText(rawArabic);
      if (!translatedText || needsSynopsisArabicTranslation(translatedText)) return;
      setAnime((prev: any) => {
        if (!prev) return prev;
        const next = { ...prev, description: translatedText };
        if (id && id !== 'random') {
          clientCache.set(`client_anime_details_v15_${id}`, next, 12 * 60 * 60 * 1000);
        }
        if (next._id && next._id !== 'random') {
          clientCache.set(`client_anime_details_v15_${next._id}`, next, 12 * 60 * 60 * 1000);
        }
        return next;
      });
      if (targetId) {
        void cloudCatalogService.updateCachedAnimeSynopsis(targetId, translatedText);
      }
      if (id && id !== 'random' && id !== targetId) {
        void cloudCatalogService.updateCachedAnimeSynopsis(String(id), translatedText);
      }
    };

    const translateDirectClient = async (sourceText: string): Promise<string> => {
      try {
        const sliced = sourceText.slice(0, 1400);
        const r = await fetch(
          `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=ar&dt=t&q=${encodeURIComponent(sliced)}`,
        );
        if (r.ok) {
          const json: any = await r.json();
          if (Array.isArray(json) && Array.isArray(json[0])) {
            const out = json[0].map((p: any) => p?.[0] || '').join('').trim();
            if (out && !needsSynopsisArabicTranslation(out)) return out;
          }
        }
      } catch {}
      try {
        const r2 = await fetch(
          `https://api.mymemory.translated.net/get?q=${encodeURIComponent(sourceText.slice(0, 480))}&langpair=en|ar`,
        );
        if (r2.ok) {
          const j2: any = await r2.json();
          const out2 = String(j2?.responseData?.translatedText || '').trim();
          if (out2 && !needsSynopsisArabicTranslation(out2)) return out2;
        }
      } catch {}
      return '';
    };

    fetch('/api/anime/translate-synopsis', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ animeId: targetId || undefined, text: rawDesc }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then(async (res) => {
        if (
          res?.success &&
          res.translated &&
          !needsSynopsisArabicTranslation(String(res.translated))
        ) {
          applyTranslated(String(res.translated));
          return;
        }
        const directOut = await translateDirectClient(rawDesc);
        if (directOut) applyTranslated(directOut);
      })
      .catch(async () => {
        const directOut = await translateDirectClient(rawDesc);
        if (directOut) applyTranslated(directOut);
      })
      .finally(() => {
        if (translatingSynopsisRef.current === targetKey) {
          translatingSynopsisRef.current = null;
        }
      });
  }, [id]);

  const fetchDetails = useCallback(async (forceBypass = false) => {
    const cleanTargetId = String(id || '').trim();
    if (!cleanTargetId || cleanTargetId === 'undefined' || cleanTargetId === 'null' || cleanTargetId === 'unknown') {
      setLoading(false);
      setLoadError(true);
      return;
    }
    fetchGenerationRef.current += 1;
    const generation = fetchGenerationRef.current;
    fetchAbortRef.current?.abort();
    const controller = new AbortController();
    fetchAbortRef.current = controller;

    setLoadError(false);
    let hasCachedData = false;

    if (id === 'random') {
      setRandomLoading(true);
      setLoading(true);
      try {
        const excludeSet = new Set(RECENT_RANDOM_IDS);
        if (anime?._id) excludeSet.add(String(anime._id));
        if (anime?.malId) excludeSet.add(String(anime.malId));
        const qs = new URLSearchParams();
        if (excludeSet.size > 0) qs.set('exclude', Array.from(excludeSet).join(','));
        qs.set('_r', String(Date.now()));

        const timeoutId = setTimeout(() => controller.abort(), 14000);
        try {
          const res = await fetch(`/api/anime/details/random?${qs.toString()}`, {
            cache: 'no-store',
            signal: controller.signal,
          });
          clearTimeout(timeoutId);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const json = await res.json();
          if (generation !== fetchGenerationRef.current) return;

          const data = json?.data;
          if (json?.success && data) {
            recordRandomAnimeSeen(data._id, data.malId);
            if (data._id && data._id !== 'random') {
              clientCache.set(`client_anime_details_v15_${data._id}`, data, 12 * 60 * 60 * 1000);
            }
            setAnime(data);
            setLoadError(false);
            translateSynopsisIfNeeded(data, generation);
            import('../services/listService').then(({ listService }) => {
              listService.getAnimeAppRating(data._id || data.malId).then((r) => {
                if (generation === fetchGenerationRef.current) setAppRating(r);
              });
            });
          } else {
            setLoadError(true);
          }
        } catch (err: any) {
          clearTimeout(timeoutId);
          if (err?.name !== 'AbortError' && generation === fetchGenerationRef.current) {
            setLoadError(true);
          }
        }
      } finally {
        if (generation === fetchGenerationRef.current) {
          setLoading(false);
          setRefreshingDetails(false);
          setRandomLoading(false);
        }
      }
      return;
    }

    try {
      if (!forceBypass) {
        const cached = clientCache.get<any>(`client_anime_details_v15_${id}`);
        const isUpcoming = /قادم|upcoming|not_yet_released/i.test(String(cached?.status || ''));
        const cachedEps: any[] = Array.isArray(cached?.episodes) ? cached.episodes : [];
        const cachedMaxEp = cachedEps.reduce((m, e) => {
          const n = parseInt(String(e?.num ?? 0), 10);
          return Number.isFinite(n) && n > m ? n : m;
        }, 0);
        const hasValidEpisodes = isUpcoming || (cachedEps.length > 0 && cachedMaxEp <= cachedEps.length + 5);
        const hasSections =
          !cached ||
          isUpcoming ||
          (Array.isArray(cached.characters) &&
            cached.characters.length > 0 &&
            Array.isArray(cached.jikanRecommendations) &&
            cached.jikanRecommendations.length > 0);
        const cachedTitle = String(cached?.title || '').trim();
        const cachedHasValidTitle = cachedTitle.length > 0 && !isGarbageAnimeBadgeTitle(cachedTitle);
        const hintTitle = String(getAnimeSlugHint(id)?.title || '').trim().toLowerCase();
        const hintMatchesCache = (() => {
          if (!hintTitle || hintTitle.length < 2 || !cachedTitle || isGarbageAnimeBadgeTitle(hintTitle)) return true;
          const cleanH = hintTitle.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 2);
          if (cleanH.length === 0) return true;
          const pool = `${cached.title || ''} ${cached.englishTitle || ''} ${cached.romajiTitle || ''}`.toLowerCase();
          return cleanH.some((w) => pool.includes(w));
        })();
        const cachedReleaseYear = Number(cached?.releaseYear || 0);
        const openedFromRecent = Boolean(getAnimeSlugHint(id)?.fromRecent);
        const isStaleUpcomingFromRecent = openedFromRecent && isUpcoming && cachedEps.length === 0;
        const isSuspiciousFutureCompleted =
          cachedReleaseYear > new Date().getFullYear() && String(cached?.status || '').includes('مكتمل');
        if (
          cached &&
          cachedHasValidTitle &&
          hintMatchesCache &&
          hasValidEpisodes &&
          !isStaleUpcomingFromRecent &&
          !isSuspiciousFutureCompleted
        ) {
          setAnime(cached);
          setLoading(false);
          hasCachedData = true;
          setRefreshingDetails(
            !hasSections ||
              Number(cached.catalogSchemaVersion || 0) < 13 ||
              !cached.description ||
              cached.description === 'جاري تحديث قصة وتفاصيل هذا الأنمي قريباً.',
          );
          translateSynopsisIfNeeded(cached, generation);
        } else {
          const preview = getWorkPreview(cleanTargetId);
          if (preview && preview.title && !isGarbageAnimeBadgeTitle(preview.title)) {
            setAnime(preview);
            setLoading(false);
            setRefreshingDetails(true);
          } else {
            setAnime(null);
            setLoading(true);
            setRefreshingDetails(true);
          }
        }
      } else {
        fetchedCharactersKeyRef.current = null;
        fetchedPicturesKeyRef.current = null;
        setRefreshingDetails(true);
        if (!anime) setLoading(true);
      }
    } catch {
      setLoading(true);
    }

    const hasExistingFullAnime = Boolean(
      hasCachedData ||
        (anime &&
          !anime.__isPreview &&
          !isGarbageAnimeBadgeTitle(anime.title) &&
          String(anime._id || anime.malId || '') === String(id || '')),
    );

    try {
      let resolvedFullData = false;
      let resolvedAnyMeta = false;
      const hint = getAnimeSlugHint(String(id));

      const normalizeIncomingAnime = (raw: any) => {
        if (!raw || typeof raw !== 'object') return null;
        const rawTitle = String(raw.title || '').trim();
        const safeTitle =
          rawTitle && !isGarbageAnimeBadgeTitle(rawTitle)
            ? rawTitle
            : getUnifiedWorkTitle(raw, '');
        if (!safeTitle || isGarbageAnimeBadgeTitle(safeTitle)) return null;
        const normalizedId = String(raw._id || raw.malId || (id !== 'random' ? id : '') || '').trim();
        return {
          ...raw,
          ...(normalizedId ? { _id: normalizedId } : {}),
          title: safeTitle,
        };
      };

      const mergeAnimePayload = (prev: any, incoming: any, isPartial: boolean) => {
        if (!incoming || typeof incoming !== 'object') return prev;
        const normalizedId = String(incoming._id || incoming.malId || (id !== 'random' ? id : '') || '').trim();
        const normalizedIncoming = normalizedId ? { ...incoming, _id: normalizedId } : incoming;
        if (!prev || prev.__isPreview || String(prev._id || prev.malId || '') !== String(normalizedIncoming._id || normalizedIncoming.malId || id)) {
          return isPartial ? { ...normalizedIncoming, __isPartialMeta: true } : normalizedIncoming;
        }
        const prevEps = Array.isArray(prev.episodes) ? prev.episodes : [];
        const nextEps = Array.isArray(normalizedIncoming.episodes) ? normalizedIncoming.episodes : [];
        const mergedEps = nextEps.length > 0 ? nextEps : prevEps;
        const prevSeasons = Array.isArray(prev.seasonsList) ? prev.seasonsList : [];
        const nextSeasons = Array.isArray(normalizedIncoming.seasonsList) ? normalizedIncoming.seasonsList : [];
        const prevChars = Array.isArray(prev.characters) ? prev.characters : [];
        const nextChars = Array.isArray(normalizedIncoming.characters) ? normalizedIncoming.characters : [];
        const prevRel = Array.isArray(prev.related) ? prev.related : [];
        const nextRel = Array.isArray(normalizedIncoming.related) ? normalizedIncoming.related : [];
        const prevRecs = Array.isArray(prev.jikanRecommendations) ? prev.jikanRecommendations : [];
        const nextRecs = Array.isArray(normalizedIncoming.jikanRecommendations) ? normalizedIncoming.jikanRecommendations : [];
        const prevPics = Array.isArray(prev.pictures) ? prev.pictures : [];
        const nextPics = Array.isArray(normalizedIncoming.pictures) ? normalizedIncoming.pictures : [];
        const prevDesc = String(prev.description || '');
        const nextDesc = String(normalizedIncoming.description || '');
        const keepArabicDesc = /[\u0600-\u06FF]/.test(prevDesc) && !/[\u0600-\u06FF]/.test(nextDesc);

        const normalizedStatus = (() => {
          const nextSt = String(normalizedIncoming.status || prev.status || '').trim();
          if (mergedEps.length > 0 && /قادم|upcoming|not[_ ]yet/i.test(nextSt)) {
            return 'مستمر';
          }
          return nextSt;
        })();

        return {
          ...prev,
          ...normalizedIncoming,
          ...(normalizedStatus ? { status: normalizedStatus } : {}),
          description: keepArabicDesc ? prevDesc : (nextDesc || prevDesc),
          episodes: mergedEps,
          seasonsList: nextSeasons.length > 0 ? nextSeasons : prevSeasons,
          characters: nextChars.length >= prevChars.length ? nextChars : prevChars,
          related: nextRel.length >= prevRel.length ? nextRel : prevRel,
          jikanRecommendations: nextRecs.length >= prevRecs.length ? nextRecs : prevRecs,
          pictures: Array.from(new Set([...nextPics, ...prevPics].filter(Boolean))),
          __isPartialMeta: isPartial && mergedEps.length === 0,
        };
      };

      const handleResolvedAnime = (rawData: any, isPartialMeta = false) => {
        if (generation !== fetchGenerationRef.current) return;
        const data = normalizeIncomingAnime(rawData);
        if (!data) return;
        if (isPartialMeta) {
          if (resolvedFullData) return;
          resolvedAnyMeta = true;
          setAnime((prev: any) => mergeAnimePayload(prev, data, true));
          setLoading(false);
          setLoadError(false);
          translateSynopsisIfNeeded(data, generation);
          return;
        }
        resolvedFullData = true;
        resolvedAnyMeta = true;
        setAnime((prev: any) => mergeAnimePayload(prev, data, false));
        setLoading(false);
        setLoadError(false);
        clientCache.set(`client_anime_details_v15_${id}`, data, 12 * 60 * 60 * 1000);
        translateSynopsisIfNeeded(data, generation);
        import('../services/listService').then(({ listService }) => {
          listService.getAnimeAppRating(data._id || id).then((r) => {
            if (generation === fetchGenerationRef.current) setAppRating(r);
          });
        }).catch(() => {});
      };

      // Wave 1 (fast priority metadata): fetch title, poster, banner, story, details, seasons, recs & initial chars/pics without waiting for Arabic episode scrapers
      const isDirectDubbed =
        String(id).startsWith('spf__') ||
        String(id).startsWith('egy__') ||
        String(id).startsWith('mp__') ||
        String(id).startsWith('sd__');
      if (!hasCachedData && !forceBypass && !isDirectDubbed && id !== 'random') {
        const metaQs = new URLSearchParams({ mode: 'meta' });
        if (hint?.title) metaQs.set('title', hint.title);
        if (hint?.anilistId) metaQs.set('alId', String(hint.anilistId));
        const metaTimeout = createTimeoutSignal(6500);
        void fetch(`/api/anime/details/${encodeURIComponent(String(id))}?${metaQs.toString()}`, {
          signal: metaTimeout.signal,
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((j) => {
            if (j?.success && j?.data) {
              const isActuallyFull = Array.isArray(j.data.episodes) && j.data.episodes.length > 0 && !j.partial;
              handleResolvedAnime(j.data, !isActuallyFull);
            }
          })
          .catch(() => {})
          .finally(metaTimeout.cleanup);
      }

      const result = await cloudCatalogService.getAnimeDetailsWithCloud(String(id), {
        forceRefresh: forceBypass,
        onData: (data) => handleResolvedAnime(data, false),
        onError: () => {},
      });
      if (result) {
        handleResolvedAnime(result, false);
      }
      if (!result && !resolvedFullData && generation === fetchGenerationRef.current) {
        try {
          const qs = new URLSearchParams();
          if (hint?.title) qs.set('title', hint.title);
          if (hint?.okanimeSlug) qs.set('slug', hint.okanimeSlug);
          if (hint?.anilistId) qs.set('alId', String(hint.anilistId));
          const fbMod = await import('../utils/frontendFallback');
          const fbPath = `/api/anime/details/${encodeURIComponent(String(id))}${qs.toString() ? `?${qs.toString()}` : ''}`;
          const fbRes = await Promise.race([
            fbMod.handleFrontendFallback(fbPath),
            new Promise<null>((r) => setTimeout(() => r(null), 5000)),
          ]);
          const fbJson = fbRes ? await fbRes.json().catch(() => null) : null;
          if (fbJson?.success && fbJson?.data) {
            handleResolvedAnime(fbJson.data, false);
          }
        } catch {}
      }
      if (!resolvedFullData && !resolvedAnyMeta && !hasCachedData && !hasExistingFullAnime && generation === fetchGenerationRef.current) {
        setLoadError(true);
      }
    } catch (err) {
      console.error(err);
      if (!hasCachedData && !hasExistingFullAnime && generation === fetchGenerationRef.current) setLoadError(true);
    } finally {
      if (generation === fetchGenerationRef.current) {
        setLoading(false);
        setRefreshingDetails(false);
      }
    }
  }, [id, translateSynopsisIfNeeded]);

  useEffect(() => {
    void fetchDetails(false);
    return () => {
      fetchAbortRef.current?.abort();
    };
  }, [id, fetchDetails]);

  useEffect(() => {
    const recTargetId = String(anime?._id || '').trim();
    if (!recTargetId) return;
    getApprovedRecommendations(recTargetId).then(setRecommendations).catch(() => {});
  }, [anime?._id]);

  useEffect(() => {
    if (!anime) return;
    const basePics = Array.from(
      new Set(
        [
          ...(Array.isArray(anime.pictures) ? anime.pictures : []),
          anime.bannerUrl,
          anime.posterUrl,
        ].filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
      )
    );
    if (basePics.length > 0) {
      setPictures((prev) => {
        const next = Array.from(new Set([...prev, ...basePics]));
        return next.length === prev.length ? prev : next;
      });
    }

    const lacksDistinctBanner = !anime.bannerUrl || anime.bannerUrl === anime.posterUrl;
    if (activeTab === 'photos' || (lacksDistinctBanner && basePics.length <= 2)) {
      const targetPicId =
        anime.malId ||
        (/^\d+$/.test(String(anime._id || '')) ? anime._id : '') ||
        (/^\d+$/.test(String(id || '')) ? id : '') ||
        anime._id ||
        id;
      const picKey = String(targetPicId || '');
      const attemptKey = `${picKey}:${activeTab}`;
      if (!picKey || fetchedPicturesKeyRef.current === attemptKey || (activeTab !== 'photos' && basePics.length > 2) || basePics.length >= 6) {
        return;
      }
      fetchedPicturesKeyRef.current = attemptKey;

      let cancelled = false;
      const isPhotosPriority = activeTab === 'photos';
      if (isPhotosPriority && basePics.length <= 1) setLoadingPictures(true);
      const qs = new URLSearchParams();
      if (anime.malId) qs.set('malId', String(anime.malId));
      if (anime.englishTitle || anime.title) qs.set('title', String(anime.englishTitle || anime.title));

      const loadPicturesTask = async () => {
        if (cancelled) return;
        let collected: string[] = [...basePics];
        const picTimeout = createTimeoutSignal(8000);
        try {
          const res = await fetch(`/api/anime/pictures/${encodeURIComponent(picKey)}?${qs.toString()}`, {
            signal: picTimeout.signal,
          });
          const data = await res.json().catch(() => null);
          if (data?.success && Array.isArray(data.pictures) && data.pictures.length > 0) {
            collected = Array.from(new Set([...data.pictures, ...collected].filter(Boolean)));
          }
        } catch (err) {
          if (!isAbortOrTimeoutError(err)) {
            console.error('Error loading pictures:', err);
          }
        } finally {
          picTimeout.cleanup();
        }

        if ((isPhotosPriority && collected.length <= 2) || collected.length === 0) {
          const malNum = Number(anime.malId || (/^\d+$/.test(String(anime._id || '')) ? anime._id : 0));
          const rawAl = Number(anime.anilistId || 0);
          const alNum = rawAl > 0 && rawAl !== malNum ? rawAl : 0;
          const searchTitle = getUnifiedWorkTitle(anime, '');
          const gQuery = alNum > 0
            ? `query ($id: Int) { Media(id: $id, type: ANIME) { bannerImage coverImage { extraLarge } streamingEpisodes { thumbnail } } }`
            : malNum > 0
            ? `query ($idMal: Int) { Media(idMal: $idMal, type: ANIME) { bannerImage coverImage { extraLarge } streamingEpisodes { thumbnail } } }`
            : `query ($search: String) { Media(search: $search, type: ANIME) { bannerImage coverImage { extraLarge } streamingEpisodes { thumbnail } } }`;
          const gVars = alNum > 0 ? { id: alNum } : malNum > 0 ? { idMal: malNum } : { search: searchTitle };

          const alPicTimeout = createTimeoutSignal(4500);
          const jikanPicTimeout = createTimeoutSignal(4500);
          const [alRes, jikanRes] = await Promise.all([
            (alNum || malNum || (searchTitle && searchTitle !== 'Anime'))
              ? fetch('https://graphql.anilist.co', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                  body: JSON.stringify({ query: gQuery, variables: gVars }),
                  signal: alPicTimeout.signal,
                })
                  .then((r) => (r.ok ? r.json() : null))
                  .catch(() => null)
                  .finally(alPicTimeout.cleanup)
              : (alPicTimeout.cleanup(), Promise.resolve(null)),
            malNum > 0
              ? fetch(`https://api.jikan.moe/v4/anime/${malNum}/pictures`, {
                  signal: jikanPicTimeout.signal,
                })
                  .then((r) => (r.ok ? r.json() : null))
                  .catch(() => null)
                  .finally(jikanPicTimeout.cleanup)
              : (jikanPicTimeout.cleanup(), Promise.resolve(null)),
          ]);

          const alNode = alRes?.data?.Media;
          const alExtras = [
            alNode?.bannerImage,
            alNode?.coverImage?.extraLarge,
            ...(Array.isArray(alNode?.streamingEpisodes)
              ? alNode.streamingEpisodes.map((se: any) => se?.thumbnail).slice(0, 12)
              : []),
          ];
          const jikanExtras = Array.isArray(jikanRes?.data)
            ? jikanRes.data.map((p: any) => p?.jpg?.large_image_url || p?.webp?.large_image_url || p?.jpg?.image_url)
            : [];

          collected = Array.from(new Set([...collected, ...alExtras, ...jikanExtras].filter((u): u is string => typeof u === 'string' && u.startsWith('http'))));
        }

        if (!cancelled) {
          if (collected.length > 0) {
            setPictures(collected);
          } else {
            fetchedPicturesKeyRef.current = null;
          }
          setLoadingPictures(false);
        }
      };

      // Priority boost: run immediately when user is on the Photos tab; gently defer otherwise
      const deferTimer = isPhotosPriority ? null : window.setTimeout(() => void loadPicturesTask(), 450);
      if (isPhotosPriority) void loadPicturesTask();

      return () => {
        cancelled = true;
        if (deferTimer !== null) window.clearTimeout(deferTimer);
      };
    }
  }, [activeTab, anime, id]);

  // إكمال الشخصيات والمواسم المرتبطة والتوصيات تلقائياً من AniList / Jikan عند نقصها
  useEffect(() => {
    if (!anime || anime.__isPreview) return;

    const currentCharCount = Array.isArray(anime.characters) ? anime.characters.length : 0;
    const currentRelCount = Array.isArray(anime.related) ? anime.related.length : 0;
    const currentRecsCount = Array.isArray(anime.jikanRecommendations) ? anime.jikanRecommendations.length : 0;
    const key = String(anime._id || anime.malId || anime.anilistId || id || '').trim();
    if (!key) return;

    const needsCharacters =
      currentCharCount <= 25 &&
      !(currentCharCount > 0 && enrichedCharactersKeysRef.current.has(key));
    const needsRelations =
      currentRelCount <= 2 &&
      !enrichedSectionsKeysRef.current.has(key);
    const needsRecommendations =
      currentRecsCount === 0 &&
      !enrichedSectionsKeysRef.current.has(key);

    if (!needsCharacters && !needsRelations && !needsRecommendations) return;
    const attemptToken = `${key}:${activeTab}:${needsCharacters ? 'C' : ''}${needsRelations ? 'R' : ''}${needsRecommendations ? 'M' : ''}`;
    if (fetchedCharactersKeyRef.current === attemptToken) return;

    fetchedCharactersKeyRef.current = attemptToken;
    let cancelled = false;
    if (needsCharacters) setLoadingCharacters(true);
    if (needsRelations || needsRecommendations) setLoadingSections(true);

    const resolveSections = async () => {
      try {
        const malNum = Number(anime.malId || (/^\d+$/.test(String(anime._id || '')) ? anime._id : 0));
        const rawAl = Number(anime.anilistId || 0);
        const safeAlNum = rawAl > 0 && rawAl !== malNum ? rawAl : 0;
        const rawSearchName = getUnifiedWorkTitle(anime, '');
        const searchName = (
          anime.englishTitle ||
          anime.romajiTitle ||
          rawSearchName
            .replace(/(?:مدبلج(?:\s+للعربية|\s+عربي)?|مترجم|دبلجة|arabic\s*dub|dubbed|\(dub\)|\[dub\])/gi, '')
            .replace(/(?:الموسم|الجزء|season|part)\s*\d+/gi, '')
            .replace(/\s{2,}/g, ' ')
            .trim()
        ).trim();
        const charSelection = `{
          edges {
            role
            node { id name { full native } image { large medium } favourites description siteUrl }
            voiceActors(language: JAPANESE, sort: [FAVOURITES_DESC, RELEVANCE]) {
              id name { full } image { large medium }
            }
          }
        }`;
        const coreFields = `
          id idMal genres bannerImage format episodes season seasonYear duration averageScore
          title { romaji english native }
          streamingEpisodes { thumbnail }
          charactersPage1: characters(page: 1, perPage: 25, sort: [ROLE, FAVOURITES_DESC]) ${charSelection}
          relations {
            edges {
              relationType(version: 2)
              node {
                id idMal type format status episodes
                seasonYear startDate { year }
                title { romaji english native }
                coverImage { extraLarge large }
                averageScore
              }
            }
          }
          recommendations(page: 1, perPage: 12, sort: [RATING_DESC]) {
            nodes {
              mediaRecommendation {
                id idMal type format averageScore
                title { romaji english }
                coverImage { extraLarge large }
              }
            }
          }
        `;

        const queryAniList = async (q: string, vars: any) => {
          const t = createTimeoutSignal(7500);
          try {
            const resp = await fetch('https://graphql.anilist.co', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
              body: JSON.stringify({ query: q, variables: vars }),
              signal: t.signal,
            }).catch(() => null);
            return resp?.ok ? resp.json().catch(() => null) : null;
          } finally {
            t.cleanup();
          }
        };

        let mNode: any = null;
        if (safeAlNum > 0) {
          const j = await queryAniList(`query ($id: Int) { Media(id: $id, type: ANIME) { ${coreFields} } }`, { id: safeAlNum });
          mNode = j?.data?.Media || null;
        }
        if (!mNode && malNum > 0) {
          const j = await queryAniList(`query ($idMal: Int) { Media(idMal: $idMal, type: ANIME) { ${coreFields} } }`, { idMal: malNum });
          mNode = j?.data?.Media || null;
        }
        if (!mNode && searchName && searchName !== 'Anime') {
          const j = await queryAniList(`query ($search: String) { Media(search: $search, type: ANIME) { ${coreFields} } }`, { search: searchName });
          mNode = j?.data?.Media || null;
        }

        let mappedChars: any[] = [];
        let mappedRelated: any[] = [];
        let mappedRecs: any[] = [];
        let extraBanner = '';
        let extraPics: string[] = [];

        if (mNode) {
          extraBanner = mNode.bannerImage || '';
          extraPics = [
            mNode.bannerImage,
            ...(Array.isArray(mNode.streamingEpisodes) ? mNode.streamingEpisodes.map((se: any) => se?.thumbnail).slice(0, 12) : []),
          ].filter((u): u is string => typeof u === 'string' && u.startsWith('http'));

          let allCharEdges = [...(mNode.charactersPage1?.edges || [])];
          if (needsCharacters && allCharEdges.length >= 20 && mNode.id) {
            const extraJ = await queryAniList(
              `query ($id: Int) {
                Media(id: $id, type: ANIME) {
                  charactersPage2: characters(page: 2, perPage: 25, sort: [ROLE, FAVOURITES_DESC]) ${charSelection}
                  charactersPage3: characters(page: 3, perPage: 25, sort: [ROLE, FAVOURITES_DESC]) ${charSelection}
                  charactersPage4: characters(page: 4, perPage: 25, sort: [ROLE, FAVOURITES_DESC]) ${charSelection}
                }
              }`,
              { id: mNode.id },
            );
            const ex = extraJ?.data?.Media;
            if (ex) {
              allCharEdges = [
                ...allCharEdges,
                ...(ex.charactersPage2?.edges || []),
                ...(ex.charactersPage3?.edges || []),
                ...(ex.charactersPage4?.edges || []),
              ];
            }
          }

          const seenCharIds = new Set<string>();
          mappedChars = allCharEdges
            .filter((edge: any) => {
              const cid = String(edge?.node?.id || edge?.node?.name?.full || '').trim();
              if (!cid || seenCharIds.has(cid)) return false;
              seenCharIds.add(cid);
              return true;
            })
            .slice(0, 100)
            .map((edge: any) => {
              const va = edge?.voiceActors?.[0];
              const r = String(edge?.role || '').toUpperCase();
              return {
                id: edge?.node?.id,
                name: edge?.node?.name?.full || 'شخصية',
                nativeName: edge?.node?.name?.native || '',
                role: r === 'MAIN' ? 'رئيسي' : 'ثانوي',
                imageUrl: edge?.node?.image?.large || edge?.node?.image?.medium || '',
                favorites: Number(edge?.node?.favourites || 0),
                about: edge?.node?.description || '',
                siteUrl: edge?.node?.siteUrl || '',
                voiceActor: va ? { id: va.id, name: va.name?.full || '', imageUrl: va.image?.large || va.image?.medium || '' } : null,
              };
            })
            .filter((c: any) => c.name);

          const relMap: Record<string, string> = {
            SEQUEL: 'تكملة',
            PREQUEL: 'قصة سابقة',
            SIDE_STORY: 'قصة جانبية',
            SPIN_OFF: 'عمل مشتق',
            ALTERNATIVE: 'نسخة بديلة',
            PARENT: 'القصة الرئيسية',
            FULL_STORY: 'القصة الكاملة',
            SUMMARY: 'ملخص',
            OTHER: 'أخرى',
          };
          const bannedRelTypes = new Set(['CHARACTER', 'ADAPTATION']);
          const bannedFormats = new Set(['MANGA', 'NOVEL', 'ONE_SHOT', 'MUSIC']);
          const EXPAND_REL_SET = new Set(['PREQUEL', 'SEQUEL', 'PARENT', 'FULL_STORY', 'ALTERNATIVE', 'SIDE_STORY', 'SPIN_OFF']);
          const TIMELINE_REL_SET = new Set(['PREQUEL', 'SEQUEL', 'PARENT', 'FULL_STORY']);
          const seenRelIds = new Set<string>();
          if (mNode.id) seenRelIds.add(`al-${mNode.id}`);
          if (mNode.idMal) seenRelIds.add(String(mNode.idMal));
          if (malNum > 0) seenRelIds.add(String(malNum));
          const expandedRelAniIds = new Set<number>();
          if (mNode.id) expandedRelAniIds.add(Number(mNode.id));
          const relFrontier = new Map<number, 'Prequel' | 'Sequel' | 'Related'>();

          const pushDirectRelEdge = (edge: any, overrideLabel?: string) => {
            const node = edge?.node;
            if (!node) return;
            const rt = String(edge.relationType || '').toUpperCase();
            const fmt = String(node.format || node.type || 'TV').toUpperCase();
            if (bannedRelTypes.has(rt) || bannedFormats.has(fmt) || node.type !== 'ANIME') return;
            const malKey = node.idMal ? String(node.idMal) : '';
            const aniKey = node.id ? `al-${node.id}` : '';
            if (!malKey && !aniKey) return;
            if ((malKey && seenRelIds.has(malKey)) || (aniKey && seenRelIds.has(aniKey))) return;
            const rawTitle = cleanAnimeTitle(node.title?.english || node.title?.romaji || node.title?.native || '');
            if (!rawTitle || isGarbageAnimeBadgeTitle(rawTitle)) return;
            if (/\bx\b|crossover|dream 9|kyutai panic|nisshin|cup noodle|hungry days/i.test(`${rawTitle} ${node.title?.romaji || ''}`)) return;
            if (malKey) seenRelIds.add(malKey);
            if (aniKey) seenRelIds.add(aniKey);
            mappedRelated.push({
              relation: overrideLabel || relMap[rt] || edge.relationType || 'مرتبط',
              type: fmt,
              format: fmt,
              name: rawTitle,
              englishTitle: node.title?.english || '',
              romajiTitle: node.title?.romaji || '',
              mal_id: node.idMal || undefined,
              anilistId: node.id || undefined,
              posterUrl: node.coverImage?.extraLarge || node.coverImage?.large || undefined,
              year: node.seasonYear || node.startDate?.year || undefined,
              episodes: node.episodes || undefined,
              rating: node.averageScore ? Number((node.averageScore / 10).toFixed(1)) : undefined,
            });
          };

          for (const edge of mNode.relations?.edges || []) {
            const node = edge?.node;
            if (!node) continue;
            const rt = String(edge.relationType || '').toUpperCase();
            if (bannedRelTypes.has(rt) || node.type !== 'ANIME') continue;
            pushDirectRelEdge(edge);
            const h1Id = Number(node.id || 0);
            if (h1Id && !expandedRelAniIds.has(h1Id) && EXPAND_REL_SET.has(rt)) {
              const dir: 'Prequel' | 'Sequel' | 'Related' =
                rt === 'PREQUEL' || rt === 'PARENT' ? 'Prequel' : rt === 'SEQUEL' ? 'Sequel' : 'Related';
              relFrontier.set(h1Id, dir);
            }
          }

          // Multi-hop expansion (e.g. Special/OVA -> PARENT TV Series -> Sequel Movies / Side Stories)
          if (needsRelations && relFrontier.size > 0) {
            const batchRelQuery = `
              query ($ids: [Int]) {
                Page(page: 1, perPage: 50) {
                  media(id_in: $ids, type: ANIME) {
                    id
                    relations {
                      edges {
                        relationType(version: 2)
                        node {
                          id idMal type format status episodes
                          seasonYear startDate { year }
                          title { romaji english native }
                          coverImage { extraLarge large }
                          averageScore
                        }
                      }
                    }
                  }
                }
              }
            `;
            for (let round = 0; round < 2 && relFrontier.size > 0 && mappedRelated.length < 48; round++) {
              const entries = Array.from(relFrontier.entries()).slice(0, 25);
              const batchIds = entries.map(([rid]) => rid);
              const dirById = new Map(entries);
              batchIds.forEach((rid) => {
                relFrontier.delete(rid);
                expandedRelAniIds.add(rid);
              });
              const bd = await queryAniList(batchRelQuery, { ids: batchIds });
              for (const bMedia of bd?.data?.Page?.media || []) {
                const parentDir = dirById.get(Number(bMedia?.id)) || 'Related';
                for (const subEdge of bMedia?.relations?.edges || []) {
                  const subNode = subEdge?.node;
                  const srt = String(subEdge?.relationType || '').toUpperCase();
                  if (!subNode || bannedRelTypes.has(srt) || srt === 'OTHER' || subNode.type !== 'ANIME') continue;
                  if (parentDir === 'Related' && !TIMELINE_REL_SET.has(srt) && srt !== 'SIDE_STORY' && srt !== 'SPIN_OFF') continue;
                  let overrideLabel = relMap[srt] || subEdge.relationType || 'مرتبط';
                  if (parentDir === 'Prequel' && (srt === 'PREQUEL' || srt === 'PARENT')) overrideLabel = 'قصة سابقة';
                  else if (parentDir === 'Sequel' && srt === 'SEQUEL') overrideLabel = 'تكملة';
                  pushDirectRelEdge(subEdge, overrideLabel);
                  const nextId = Number(subNode.id || 0);
                  if (nextId && !expandedRelAniIds.has(nextId) && EXPAND_REL_SET.has(srt) && (parentDir !== 'Related' || TIMELINE_REL_SET.has(srt))) {
                    relFrontier.set(
                      nextId,
                      parentDir === 'Prequel' && (srt === 'PREQUEL' || srt === 'PARENT')
                        ? 'Prequel'
                        : parentDir === 'Sequel' && srt === 'SEQUEL'
                        ? 'Sequel'
                        : 'Related',
                    );
                  }
                }
              }
            }
          }

          const blockedRecIds = new Set<string>();
          const blockedRecTitles = new Set<string>();
          const recFranchiseRoots = new Set<string>();
          const seedBlocked = (t?: string | null) => {
            const norm = normalizeFranchiseTitle(t);
            if (norm) blockedRecTitles.add(norm);
            const root = extractFranchiseRoot(t);
            if (root) recFranchiseRoots.add(root);
          };
          if (mNode.id) { blockedRecIds.add(String(mNode.id)); blockedRecIds.add(`al-${mNode.id}`); }
          if (mNode.idMal) blockedRecIds.add(String(mNode.idMal));
          seedBlocked(mNode.title?.english);
          seedBlocked(mNode.title?.romaji);
          seedBlocked(anime.title);
          seedBlocked(anime.englishTitle);
          for (const rel of [...(anime.related || []), ...mappedRelated]) {
            if (rel?.mal_id) blockedRecIds.add(String(rel.mal_id));
            if (rel?.anilistId) { blockedRecIds.add(String(rel.anilistId)); blockedRecIds.add(`al-${rel.anilistId}`); }
            if (rel?.id) blockedRecIds.add(String(rel.id));
            const rNorm = normalizeFranchiseTitle(rel?.englishTitle || rel?.name);
            if (rNorm) blockedRecTitles.add(rNorm);
            const rrNorm = normalizeFranchiseTitle(rel?.romajiTitle);
            if (rrNorm) blockedRecTitles.add(rrNorm);
          }
          const recRootsArr = Array.from(recFranchiseRoots);

          const seenRecIds = new Set<string>();
          for (const recNode of mNode.recommendations?.nodes || []) {
            const mr = recNode?.mediaRecommendation;
            if (!mr || mr.type !== 'ANIME') continue;
            const recId = String(mr.idMal || (mr.id ? `al-${mr.id}` : '')).trim();
            if (!recId || seenRecIds.has(recId)) continue;
            const title = cleanAnimeTitle(mr.title?.english || mr.title?.romaji || '');
            if (!title || isGarbageAnimeBadgeTitle(title)) continue;
            if (isFranchiseMatchInRec({ id: recId, anilistId: mr.id, title }, blockedRecIds, blockedRecTitles, recRootsArr)) continue;
            seenRecIds.add(recId);
            mappedRecs.push({
              id: recId,
              anilistId: mr.id || undefined,
              title,
              posterUrl: mr.coverImage?.extraLarge || mr.coverImage?.large || '',
              score: mr.averageScore ? Number((mr.averageScore / 10).toFixed(1)) : null,
            });
          }
        }

        // Jikan fallback for any missing section
        const needJikanChars = needsCharacters && mappedChars.length === 0;
        const needJikanRel = needsRelations && mappedRelated.length === 0;
        const needJikanRecs = needsRecommendations && mappedRecs.length === 0;

        if (needJikanChars || needJikanRel || needJikanRecs) {
          let effectiveMal = Number(mNode?.idMal || malNum || 0);
          if (!effectiveMal && searchName && searchName !== 'Anime') {
            const jSearchRes = await fetch(
              `https://api.jikan.moe/v4/anime?q=${encodeURIComponent(searchName)}&limit=1&sfw=true`,
            ).catch(() => null);
            const jSearchJson = await jSearchRes?.json().catch(() => null);
            effectiveMal = Number(jSearchJson?.data?.[0]?.mal_id || 0);
          }

          if (effectiveMal > 0) {
            const [jCharsJson, jRelJson, jRecsJson] = await Promise.all([
              needJikanChars
                ? fetch(`https://api.jikan.moe/v4/anime/${effectiveMal}/characters`).then((r) => (r.ok ? r.json() : null)).catch(() => null)
                : Promise.resolve(null),
              needJikanRel
                ? fetch(`https://api.jikan.moe/v4/anime/${effectiveMal}/relations`).then((r) => (r.ok ? r.json() : null)).catch(() => null)
                : Promise.resolve(null),
              needJikanRecs
                ? fetch(`https://api.jikan.moe/v4/anime/${effectiveMal}/recommendations`).then((r) => (r.ok ? r.json() : null)).catch(() => null)
                : Promise.resolve(null),
            ]);

            if (needJikanChars && Array.isArray(jCharsJson?.data)) {
              mappedChars = jCharsJson.data.slice(0, 100).map((c: any) => {
                const va = Array.isArray(c.voice_actors) ? c.voice_actors.find((v: any) => v.language === 'Japanese') || c.voice_actors[0] : null;
                return {
                  id: c.character?.mal_id,
                  name: c.character?.name || 'شخصية',
                  role: c.role === 'Main' ? 'رئيسي' : 'ثانوي',
                  imageUrl: c.character?.images?.webp?.image_url || c.character?.images?.jpg?.image_url || '',
                  favorites: Number(c.favorites || 0),
                  voiceActor: va ? { id: va.person?.mal_id, name: va.person?.name || '', imageUrl: va.person?.images?.jpg?.image_url || '' } : null,
                };
              });
            }

            if (needJikanRel && Array.isArray(jRelJson?.data)) {
              for (const relGroup of jRelJson.data) {
                const relLabel = RELATION_TYPES_AR[relGroup.relation] || relGroup.relation || 'مرتبط';
                for (const entry of relGroup.entry || []) {
                  if (String(entry.type || '').toLowerCase() !== 'anime') continue;
                  const cleanN = cleanAnimeTitle(entry.name || '');
                  if (!cleanN || isGarbageAnimeBadgeTitle(cleanN)) continue;
                  mappedRelated.push({
                    relation: relLabel,
                    type: 'TV',
                    format: 'TV',
                    name: cleanN,
                    mal_id: entry.mal_id,
                  });
                }
              }
            }

            if (needJikanRecs && Array.isArray(jRecsJson?.data)) {
              mappedRecs = jRecsJson.data.slice(0, 14).map((rec: any) => ({
                id: String(rec.entry?.mal_id || ''),
                title: cleanAnimeTitle(rec.entry?.title || ''),
                posterUrl: rec.entry?.images?.webp?.large_image_url || rec.entry?.images?.jpg?.large_image_url || rec.entry?.images?.jpg?.image_url || '',
                score: null,
              })).filter((r: any) => r.id && r.title && !isGarbageAnimeBadgeTitle(r.title));
            }
          }
        }

        // Last-resort genre recommendations on AniList if recs are still empty
        if (needsRecommendations && mappedRecs.length === 0) {
          const genresList = (Array.isArray(mNode?.genres) && mNode.genres.length > 0 ? mNode.genres : Array.isArray(anime.genres) ? anime.genres : []).slice(0, 2);
          if (genresList.length > 0) {
            const simJson = await queryAniList(
              `query ($genres: [String]) {
                Page(page: 1, perPage: 14) {
                  media(genre_in: $genres, type: ANIME, sort: [POPULARITY_DESC]) {
                    id idMal format averageScore
                    title { english romaji }
                    coverImage { extraLarge large }
                  }
                }
              }`,
              { genres: genresList },
            );
            const curAl = Number(mNode?.id || safeAlNum || 0);
            const curMal = Number(mNode?.idMal || malNum || 0);
            for (const m of simJson?.data?.Page?.media || []) {
              if ((curAl && m.id === curAl) || (curMal && m.idMal === curMal)) continue;
              const t = cleanAnimeTitle(m.title?.english || m.title?.romaji || '');
              if (!t || isGarbageAnimeBadgeTitle(t)) continue;
              mappedRecs.push({
                id: String(m.idMal || `al-${m.id}`),
                anilistId: m.id,
                title: t,
                posterUrl: m.coverImage?.extraLarge || m.coverImage?.large || '',
                score: m.averageScore ? Number((m.averageScore / 10).toFixed(1)) : null,
              });
              if (mappedRecs.length >= 12) break;
            }
          }
        }

        if (!cancelled) {
          enrichedSectionsKeysRef.current.add(key);
          if (mappedChars.length > 0) {
            enrichedCharactersKeysRef.current.add(key);
          }

          if (mappedChars.length > 0 || mappedRelated.length > 0 || mappedRecs.length > 0 || extraBanner || extraPics.length > 0) {
            setAnime((prev: any) => {
              if (!prev) return prev;
              const prevCharsLen = Array.isArray(prev.characters) ? prev.characters.length : 0;
              const prevRelLen = Array.isArray(prev.related) ? prev.related.length : 0;
              const prevRecsLen = Array.isArray(prev.jikanRecommendations) ? prev.jikanRecommendations.length : 0;
              const prevPics = Array.isArray(prev.pictures) ? prev.pictures : [];
              const mergedPics = extraPics.length > 0
                ? Array.from(new Set([...prevPics, ...extraPics]))
                : prevPics;

              const next = {
                ...prev,
                ...(mNode?.id ? { anilistId: mNode.id } : {}),
                ...(mNode?.idMal && !prev.malId ? { malId: mNode.idMal } : {}),
                ...(Number(mNode?.episodes || 0) > 0 && !prev.totalEpisodes
                  ? { totalEpisodes: Number(mNode.episodes), officialEpisodes: Number(mNode.episodes) }
                  : {}),
                ...(mNode?.season && mNode?.seasonYear && (!prev.anilistId || !prev.season)
                  ? { season: `${mNode.season} ${mNode.seasonYear}` }
                  : {}),
                ...(mNode?.duration && !prev.duration ? { duration: `${mNode.duration} دقيقة` } : {}),
                ...(extraBanner && (!prev.bannerUrl || prev.bannerUrl === prev.posterUrl) ? { bannerUrl: extraBanner } : {}),
                ...(mergedPics.length > prevPics.length ? { pictures: mergedPics } : {}),
                ...(mappedChars.length > prevCharsLen ? { characters: mappedChars } : {}),
                ...(mappedRelated.length > prevRelLen ? { related: mappedRelated } : {}),
                ...(prevRecsLen === 0 && mappedRecs.length > 0 ? { jikanRecommendations: mappedRecs } : {}),
              };
              if (id && id !== 'random') {
                clientCache.set(`client_anime_details_v15_${id}`, next, 12 * 60 * 60 * 1000);
              }
              return next;
            });
          }
        }
      } catch {
        if (!cancelled) fetchedCharactersKeyRef.current = null;
      } finally {
        if (!cancelled) {
          setLoadingCharacters(false);
          setLoadingSections(false);
        }
      }
    };

    // Priority boost: run immediately when the user is viewing a tab that needs this wave; gently defer while browsing Episodes/Photos
    const isTabPriority =
      (activeTab === 'characters' && needsCharacters) ||
      ((activeTab === 'story' || activeTab === 'recommendations') && (needsRelations || needsRecommendations));
    const deferTimer = isTabPriority ? null : window.setTimeout(() => void resolveSections(), 550);
    if (isTabPriority) void resolveSections();
    return () => {
      cancelled = true;
      if (deferTimer !== null) window.clearTimeout(deferTimer);
    };
  }, [activeTab, anime?._id, anime?.malId, anime?.anilistId, anime?.__isPreview, anime?.isDubbed, anime?.characters?.length, anime?.related?.length, anime?.jikanRecommendations?.length, id]);

  const handleDownloadImage = async (url: string) => {
    try {
      setDownloadingPhoto(true);
      setPhotoDownloadFeedback(null);
      const result = await downloadImageInApp(url, `${animeDisplayTitle || anime?.title || 'anime'}-image`);
      setPhotoDownloadFeedback(
        result.ok ? result.locationLabel || 'تم تنزيل الصورة بنجاح' : result.error || 'تعذر تنزيل الصورة حالياً.'
      );
      window.setTimeout(() => setPhotoDownloadFeedback(null), 3200);
    } finally {
      setDownloadingPhoto(false);
    }
  };

  const currentAnimeIdKey = String(anime?._id || '').trim();
  const currentAnimeMalKey = String(anime?.malId || '').trim();

  const loadUserData = useCallback(async () => {
    if (!user || (!currentAnimeIdKey && !currentAnimeMalKey && (!id || id === 'random'))) return;
    setIsLoadingLists(true);
    try {
      const [allCustom, allEntries] = await Promise.all([
        listService.getCustomLists(user.id),
        listService.getAnimeEntries(user.id)
      ]);
      setCustomLists(allCustom);
      const candidateIds = new Set(
        [currentAnimeIdKey, currentAnimeMalKey, id !== 'random' ? id : '']
          .map((v) => String(v || '').trim())
          .filter(Boolean),
      );
      const entry = allEntries.find(
        (e) => candidateIds.has(String(e.id || '').trim()) || candidateIds.has(String(e.animeId || '').trim()),
      );
      setUserEntry(entry || null);
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoadingLists(false);
    }
  }, [user, currentAnimeIdKey, currentAnimeMalKey, id]);

  useEffect(() => {
    if (user && (currentAnimeIdKey || currentAnimeMalKey)) {
      void loadUserData();
    }
  }, [user, currentAnimeIdKey, currentAnimeMalKey, loadUserData]);

  useEffect(() => {
    if (!user || (!currentAnimeIdKey && !currentAnimeMalKey)) return;
    const onLibraryUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (!detail?.userId || detail.userId === user.id) {
        void loadUserData();
      }
    };
    window.addEventListener('otaku:library-updated', onLibraryUpdated);
    return () => window.removeEventListener('otaku:library-updated', onLibraryUpdated);
  }, [user, currentAnimeIdKey, currentAnimeMalKey, loadUserData]);

  const [showQuizModal, setShowQuizModal] = useState(false);
  const [quizData, setQuizData] = useState<any>(null);
  const [quizLoading, setQuizLoading] = useState(false);
  const [quizError, setQuizError] = useState('');
  const [pendingUpdate, setPendingUpdate] = useState<{status?: MainListStatus, watchedEpisodes?: number[]} | null>(null);
  const [showCelebration, setShowCelebration] = useState(false);
  const [celebrationDetails, setCelebrationDetails] = useState<{coins: number, xp: number} | null>(null);

  const normalizeEpisodeNum = (numVal: any, fallbackIdx: number = 1, titleStr: string = ''): number => {
    if (typeof numVal === 'number' && !isNaN(numVal) && numVal > 0) return numVal;
    const direct = Number(numVal);
    if (!isNaN(direct) && direct > 0) return direct;
    const match = String(numVal || titleStr || '').match(/\d+/);
    if (match) {
      const parsed = parseInt(match[0], 10);
      if (!isNaN(parsed) && parsed > 0) return parsed;
    }
    return fallbackIdx;
  };

  const isEpisodeWatched = (epNum: number): boolean => {
    if (userEntry?.status === 'completed') return true;
    const watched = userEntry?.watchedEpisodes || [];
    return watched.some((w: any) => Number(w) === Number(epNum));
  };

  const isAnimeOngoingOrUpcoming = React.useMemo(() => {
    if (!anime) return false;
    const st = String(anime.status || '').toLowerCase().trim();
    if (
      st.includes('now') ||
      st.includes('airing') ||
      st.includes('releasing') ||
      st.includes('ongoing') ||
      st.includes('مستمر') ||
      st.includes('يعرض') ||
      st.includes('not yet') ||
      st.includes('upcoming') ||
      st.includes('قادم')
    ) {
      return true;
    }
    return false;
  }, [anime]);

  const currentSeasonNumber = React.useMemo(() => {
    if (!anime) return 1;
    const titleStr = `${anime.englishTitle || ''} ${anime.title || ''} ${anime.romajiTitle || ''}`;
    const m =
      titleStr.match(/(?:season|cour)\s*(\d+)/i) ||
      titleStr.match(/(?:^|\s|[:-])s(\d+)(?:\s|$|:|-)/i) ||
      titleStr.match(/(\d+)(?:nd|rd|th)\s*season/i) ||
      titleStr.match(/(?:الموسم|موسم)\s*(\d+)/i);
    if (m && m[1]) return parseInt(m[1], 10);
    if (/(?:^|\s|:)II(?:\s|$|:)/i.test(titleStr) || /second season|الموسم الثاني/i.test(titleStr)) return 2;
    if (/(?:^|\s|:)III(?:\s|$|:)/i.test(titleStr) || /third season|الموسم الثالث/i.test(titleStr)) return 3;
    if (/(?:^|\s|:)IV(?:\s|$|:)/i.test(titleStr) || /fourth season|الموسم الرابع|final season/i.test(titleStr)) return 4;
    if (/(?:^|\s|:)V(?:\s|$|:)/i.test(titleStr) || /fifth season|الموسم الخامس/i.test(titleStr)) return 5;
    if (Array.isArray(anime.related) && anime.related.length > 0) {
      const tvPrequelCount = anime.related.filter((rel: any) => {
        const fmt = String(rel?.format || rel?.type || 'TV').toUpperCase();
        const rk = String(rel?.relation || '').toLowerCase().trim();
        const yearOk = !anime.releaseYear || !rel?.year || Number(rel.year) <= Number(anime.releaseYear);
        return (fmt === 'TV' || fmt === 'ONA' || fmt === 'ANIME') && yearOk && (rk === 'prequel' || rk === 'قصة سابقة');
      }).length;
      if (tvPrequelCount > 0) return tvPrequelCount + 1;
    }
    return Number(selectedSeasonNum || anime.activeSeason || 1);
  }, [anime, selectedSeasonNum]);

  const currentSeasonLabelAr = React.useMemo(() => {
    const n = currentSeasonNumber;
    const ordinals: Record<number, string> = {
      1: 'الموسم الأول',
      2: 'الموسم الثاني',
      3: 'الموسم الثالث',
      4: 'الموسم الرابع',
      5: 'الموسم الخامس',
      6: 'الموسم السادس',
      7: 'الموسم السابع',
      8: 'الموسم الثامن',
      9: 'الموسم التاسع',
      10: 'الموسم العاشر',
    };
    return ordinals[n] || `الموسم ${n}`;
  }, [currentSeasonNumber]);

  const fetchQuiz = async () => {
    setQuizLoading(true);
    setQuizError('');
    setQuizData(null);
    try {
       const qs = new URLSearchParams();
       qs.set('title', String(anime?.title || ''));
       if (anime?.englishTitle) qs.set('englishTitle', String(anime.englishTitle));
       qs.set('season', String(currentSeasonNumber));
       if (anime?.episodesCount || anime?.episodes?.length) {
         qs.set('episodesCount', String(anime.episodes?.length || anime.episodesCount || ''));
       }
       if (anime?.description) {
         qs.set('synopsis', String(anime.description).slice(0, 600));
       }
       if (Array.isArray(anime?.characters) && anime.characters.length > 0) {
         const charNames = anime.characters.slice(0, 8).map((c: any) => c.name).filter(Boolean).join(', ');
         if (charNames) qs.set('characters', charNames);
       }
       const res = await fetch(`/api/ai/anti-cheat?${qs.toString()}`);
       const json = await res.json();
       if (json.success) {
          setQuizData(json.data);
       } else {
          setQuizError(json.message || 'فشل تحميل الاختبار');
       }
    } catch (e) {
       setQuizError('خطأ في الاتصال بنظام التحقق الذكي');
    } finally {
       setQuizLoading(false);
    }
  };

  const executeStatusUpdate = async (updateData: {status?: MainListStatus, watchedEpisodes?: number[], extraXp?: number, extraCoins?: number, skipCompletionReward?: boolean}) => {
    if (!user || !anime) return;
    
    const animeTotalEpisodes = anime.episodesCount || anime.episodes?.length || 0;
    let targetStatus = updateData.status !== undefined ? updateData.status : (userEntry?.status || 'none');
    if (targetStatus === 'completed' && isAnimeOngoingOrUpcoming) {
      targetStatus = 'watching';
    }
    const rawWatched = updateData.watchedEpisodes !== undefined ? updateData.watchedEpisodes : (userEntry?.watchedEpisodes || []);
    const targetWatched = Array.from(new Set<number>(rawWatched.map((n: any) => Number(n)).filter((n: number) => !isNaN(n) && n > 0))).sort((a, b) => a - b);
    const allEpisodeNums = activeSeasonEpisodes.length > 0
      ? activeSeasonEpisodes.map((ep: any, i: number) => normalizeEpisodeNum(ep.num, i + 1, ep.title))
      : Array.from({ length: animeTotalEpisodes }, (_, i) => i + 1);
    const finalWatched = targetStatus === 'completed' && allEpisodeNums.length > 0
      ? Array.from(new Set<number>([...targetWatched, ...allEpisodeNums])).sort((a, b) => a - b)
      : targetWatched;
    const progressToSave = targetStatus === 'completed' && animeTotalEpisodes > 0 
      ? animeTotalEpisodes 
      : finalWatched.length;

    const previousEntry = userEntry;
    
    // Optimistic local update!
    setUserEntry({
      id: anime._id || id,
      title: animeDisplayTitle || anime.title,
      posterUrl: anime.posterUrl,
      releaseYear: anime.releaseYear || '',
      status: targetStatus,
      customLists: userEntry?.customLists || {},
      score: userEntry?.score,
      isFavorite: userEntry?.isFavorite,
      watchedEpisodes: finalWatched,
      episodesCount: animeTotalEpisodes,
      progress: progressToSave,
      addedAt: userEntry?.addedAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });
    
    setShowListModal(false);

    try {
      await listService.saveAnimeEntry(user.id, anime._id || id, {
        title: animeDisplayTitle || anime.title,
        posterUrl: anime.posterUrl,
        releaseYear: anime.releaseYear,
        status: targetStatus,
        customLists: userEntry?.customLists || {},
        score: userEntry?.score,
        watchedEpisodes: finalWatched,
        episodesCount: animeTotalEpisodes,
        progress: progressToSave,
        extraXp: updateData.extraXp,
        extraCoins: updateData.extraCoins,
        skipCompletionReward: updateData.skipCompletionReward
      });
      loadUserData();
    } catch (e) {
      console.error(e);
      setUserEntry(previousEntry);
    }
  };

  const handleUpdateStatus = async (status: MainListStatus) => {
    if (!user || !anime) return;
    
    if (status === 'completed' && isAnimeOngoingOrUpcoming) {
      return;
    }

    const updatedStatus = userEntry?.status === status ? 'none' : status;
    
    if (updatedStatus === 'completed') {
       // Anti-cheat quiz
       setShowListModal(false);
       setPendingUpdate({ status: 'completed' });
       setShowQuizModal(true);
       fetchQuiz();
       return;
    }
    
    executeStatusUpdate({ status: updatedStatus });
  };

  const handleUpdateScore = async (score: number) => {
    if (!user || !anime) return signIn();
    
    const previousEntry = userEntry;
    const newScore = userEntry?.score === score ? 0 : score;
    
    // Optimistic Update!
    setUserEntry(prev => {
      if (!prev) return null;
      return { ...prev, score: newScore };
    });

    try {
      await listService.saveAnimeEntry(user.id, anime._id, {
        title: animeDisplayTitle || anime.title,
        posterUrl: anime.posterUrl,
        releaseYear: anime.releaseYear,
        status: userEntry?.status || 'none',
        customLists: userEntry?.customLists || {},
        score: newScore,
        watchedEpisodes: userEntry?.watchedEpisodes || []
      });
      // Real-time instantaneous app rating sync!
      const freshRating = await listService.getAnimeAppRating(anime._id);
      setAppRating(freshRating);
      
      loadUserData();
    } catch (e) {
      console.error(e);
      setUserEntry(previousEntry);
    }
  };

  const handleEnterEpisode = (ep: any, fallbackIdx: number) => {
    const epNum = normalizeEpisodeNum(ep.num, fallbackIdx, ep.title);
    if (user && anime) {
      const currentWatched = (userEntry?.watchedEpisodes || []).map((n: any) => Number(n)).filter((n: number) => !isNaN(n) && n > 0);
      if (!currentWatched.includes(epNum)) {
        const newWatched = [...currentWatched, epNum].sort((a, b) => a - b);
        const currentStatus = userEntry?.status && userEntry.status !== 'none' ? userEntry.status : 'watching';
        const animeTotalEpisodes = anime.episodesCount || anime.episodes?.length || 0;

        setUserEntry(prev => ({
          id: anime._id,
          title: animeDisplayTitle || anime.title,
          posterUrl: anime.posterUrl,
          releaseYear: anime.releaseYear || '',
          status: currentStatus,
          customLists: prev?.customLists || {},
          score: prev?.score,
          isFavorite: prev?.isFavorite,
          watchedEpisodes: newWatched,
          episodesCount: animeTotalEpisodes,
          progress: newWatched.length,
          addedAt: prev?.addedAt || new Date().toISOString(),
          updatedAt: new Date().toISOString()
        }));

        listService.saveAnimeEntry(user.id, anime._id, {
          title: animeDisplayTitle || anime.title,
          posterUrl: anime.posterUrl,
          releaseYear: anime.releaseYear || '',
          status: currentStatus,
          customLists: userEntry?.customLists || {},
          score: userEntry?.score,
          watchedEpisodes: newWatched,
          episodesCount: animeTotalEpisodes,
          progress: newWatched.length
        }).catch(console.error);
      }
    }
    const resolvedSeason =
      ep?.seasonNumber && Number(ep.seasonNumber) > 1
        ? Number(ep.seasonNumber)
        : currentSeasonNumber;
    onWatch(
      { ...ep, num: epNum, seasonNumber: resolvedSeason },
      {
        ...anime,
        title: animeDisplayTitle || anime.title,
        ...(resolvedRecentTitle ? { recentMatchedTitle: resolvedRecentTitle } : {}),
        episodes: activeSeasonEpisodes,
      },
    );
  };

  const handleToggleWatchedEpisode = async (rawEpNum: number | string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (!user || !anime) return signIn();
    try {
      const epMalId = normalizeEpisodeNum(rawEpNum, 1);
      const currentWatched = (userEntry?.watchedEpisodes || []).map((n: any) => Number(n)).filter((n: number) => !isNaN(n) && n > 0);
      const isWatched = currentWatched.includes(epMalId);
      const newWatched = isWatched ? currentWatched.filter(id => id !== epMalId) : [...currentWatched, epMalId].sort((a, b) => a - b);
      
      const totalEps = anime.episodesCount || activeSeasonEpisodes.length || 0;
      const canAutoComplete = !isAnimeOngoingOrUpcoming && totalEps > 0 && newWatched.length >= totalEps && userEntry?.status !== 'completed';
      const newStatus = canAutoComplete
        ? 'completed'
        : (userEntry?.status && userEntry.status !== 'none' ? userEntry.status : (newWatched.length > 0 ? 'watching' : 'none'));
      
      if (newStatus === 'completed' && userEntry?.status !== 'completed') {
         // Anti-cheat quiz applies if they finish watching all episodes of a completed season
         setPendingUpdate({ status: 'completed', watchedEpisodes: newWatched });
         setShowQuizModal(true);
         fetchQuiz();
         return;
      }

      // Optimistic Update!
      setUserEntry(prev => {
        if (!prev) {
          return {
            id: anime._id,
            title: animeDisplayTitle || anime.title,
            posterUrl: anime.posterUrl,
            releaseYear: anime.releaseYear || '',
            status: newStatus,
            customLists: {},
            watchedEpisodes: newWatched,
            episodesCount: totalEps,
            progress: newWatched.length,
            addedAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          };
        }
        return {
          ...prev,
          title: animeDisplayTitle || prev.title,
          watchedEpisodes: newWatched,
          status: newStatus,
          progress: newWatched.length
        };
      });
      
      await executeStatusUpdate({ status: newStatus, watchedEpisodes: newWatched });
    } catch (err) {
      console.error(err);
    }
  };

  const handleToggleCustomList = async (listId: string) => {
    if (!user || !anime) return;
    
    const currentMap = userEntry?.customLists || {};
    const newMap = { ...currentMap };
    if (newMap[listId]) {
      delete newMap[listId];
    } else {
      newMap[listId] = true;
    }
    
    const previousEntry = userEntry;
    
    // Optimistic Update!
    setUserEntry(prev => {
      if (!prev) return null;
      return { ...prev, customLists: newMap };
    });
    
    setShowListModal(false);

    try {
      await listService.saveAnimeEntry(user.id, anime._id, {
        title: animeDisplayTitle || anime.title,
        posterUrl: anime.posterUrl,
        releaseYear: anime.releaseYear,
        status: userEntry?.status || 'none',
        customLists: newMap,
        score: userEntry?.score,
        watchedEpisodes: userEntry?.watchedEpisodes || []
      });
      loadUserData();
    } catch (e) {
      console.error(e);
      setUserEntry(previousEntry);
    }
  };

  const handleCreateAndToggleList = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !anime || !newListName.trim()) return;
    try {
      setCreatingCustomList(true);
      const listId = await listService.createCustomList(user.id, newListName.trim());
      setNewListName('');
      
      const currentMap = userEntry?.customLists || {};
      const newMap = { ...currentMap, [listId]: true };
      
      setUserEntry(prev => {
        if (!prev) return null;
        return { ...prev, customLists: newMap };
      });
      
      await listService.saveAnimeEntry(user.id, anime._id, {
        title: animeDisplayTitle || anime.title,
        posterUrl: anime.posterUrl,
        releaseYear: anime.releaseYear,
        status: userEntry?.status || 'none',
        customLists: newMap,
        score: userEntry?.score,
        watchedEpisodes: userEntry?.watchedEpisodes || []
      });
      
      const freshCustom = await listService.getCustomLists(user.id);
      setCustomLists(freshCustom);
      loadUserData();
      setShowListModal(false);
    } catch (err) {
      console.error(err);
    } finally {
      setCreatingCustomList(false);
    }
  };

  const normalizeRecTitle = (title?: string | null) =>
    String(title || '')
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const isAnimeAlreadyRecommended = (targetIdRaw: any, targetTitleRaw?: string | null): boolean => {
    const tId = String(targetIdRaw || '').trim();
    const tNorm = normalizeRecTitle(targetTitleRaw);
    const currentId = String(anime?._id || id || '').trim();
    const currentNorm = normalizeRecTitle(anime?.title);

    if ((tId && currentId && tId === currentId) || (tNorm && currentNorm && tNorm === currentNorm)) {
      return true;
    }

    for (const r of recommendations) {
      const isSource = String(r.animeId) === currentId;
      const otherId = String(isSource ? r.targetAnimeId : r.animeId).trim();
      const otherTitleNorm = normalizeRecTitle(isSource ? r.targetAnimeTitle : r.animeTitle);
      if ((tId && otherId === tId) || (tNorm && otherTitleNorm && otherTitleNorm === tNorm)) {
        return true;
      }
    }

    for (const jr of anime?.jikanRecommendations || []) {
      const jrId = String(jr?.id || '').trim();
      const jrNorm = normalizeRecTitle(jr?.title);
      if ((tId && jrId && jrId === tId) || (tNorm && jrNorm && jrNorm === tNorm)) {
        return true;
      }
    }

    return false;
  };

  const handleAddRec = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !anime || !selectedRecAnime || !recReason.trim()) return;
    const targetId = selectedRecAnime._id || selectedRecAnime.id;

    if (isAnimeAlreadyRecommended(targetId, selectedRecAnime.title)) {
      setRecFeedback({
        type: 'error',
        message: 'هذه التوصية موجودة بالفعل لهذا الأنمي، تم تجاهل الإضافة المكررة.',
      });
      setShowAddRecModal(false);
      setRecSearchQuery('');
      setSelectedRecAnime(null);
      setRecReason('');
      return;
    }

    setSubmittingRec(true);
    try {
      const result = await addRecommendation({
        animeId: anime._id || id,
        animeTitle: anime.title,
        animePosterUrl: anime.posterUrl,
        targetAnimeId: targetId,
        targetAnimeTitle: selectedRecAnime.title,
        targetAnimePosterUrl: selectedRecAnime.posterUrl,
        reason: recReason,
        userId: user.id,
      });

      if (result && result.added === false) {
        setRecFeedback({
          type: 'error',
          message: 'هذه التوصية موجودة بالفعل أو قيد المراجعة، تم تجاهل التكرار.',
        });
        setShowAddRecModal(false);
        setRecSearchQuery('');
        setSelectedRecAnime(null);
        setRecReason('');
        return;
      }

      setRecFeedback({
        type: 'success',
        message: 'تم تقديم توصيتك بنجاح! ستظهر على الصفحة فور مراجعتها واعتمادها من الإدارة. ✨',
      });
      // Create global notification for recommendation (only if admin or owner)
      if (userRole === 'admin' || userRole === 'owner' || isStaffEmail(user?.email)) {
        await notificationsService.createGlobalNotification({
          title: '💡 توصية أنمي جديدة!',
          body: `تمت إضافة ترشيح لـ "${anime.title}": لفت الانتباه وتوصية بـ "${selectedRecAnime.title}" للتفاصيل اضغط هنا!`,
          type: 'social',
          imageUrl: anime.posterUrl,
          linkTo: `anime_details:${anime._id}`
        });
      }
      setShowAddRecModal(false);
      setRecSearchQuery('');
      setSelectedRecAnime(null);
      setRecReason('');
    } catch (error) {
      console.error(error);
      setRecFeedback({
        type: 'error',
        message: 'تعذر إرسال التوصية حالياً، يرجى المحاولة مرة أخرى.',
      });
    } finally {
      setSubmittingRec(false);
    }
  };

  // Removed handleAddComment and parseMentionsAndNotify

  const handleDeleteRec = (_recId: string, trueRecId: string) => {
    setConfirmDeleteRecId(trueRecId);
  };

  const executeDeleteRec = async () => {
    if (!confirmDeleteRecId) return;
    setDeletingRec(true);
    try {
      await moderationService.deleteRecommendation(confirmDeleteRecId);
      setRecommendations(prev => prev.filter(r => r.id !== confirmDeleteRecId));
      setConfirmDeleteRecId(null);
      setRecFeedback({
        type: 'success',
        message: 'تم حذف التوصية بنجاح.',
      });
    } catch (error) {
      console.error(error);
      setRecFeedback({
        type: 'error',
        message: 'حدث خطأ أثناء حذف التوصية.',
      });
    } finally {
      setDeletingRec(false);
    }
  };

  const isMod = userRole === 'owner' || userRole === 'admin' || userRole === 'moderator' || isStaffEmail(user?.email);

  if (loading && !anime) {
    return (
      <div className="bg-black min-h-screen flex flex-col items-center justify-center gap-3 text-neutral-400">
        <Loader2 className="animate-spin text-purple-500" size={40} />
        <span className="text-xs font-bold">جاري تحميل تفاصيل الأنمي...</span>
      </div>
    );
  }

  if (!anime || !String(anime.title || '').trim()) {
    return (
      <div className="bg-black min-h-screen flex flex-col items-center justify-center p-6 text-center gap-4" dir="rtl">
        <AlertCircle className="text-rose-500" size={44} />
        <div className="space-y-1 max-w-sm">
          <h2 className="text-base font-black text-white">تعذر تحميل تفاصيل الأنمي</h2>
          <p className="text-xs text-neutral-400">تحقق من اتصالك بالإنترنت ثم أعد المحاولة</p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => void fetchDetails(true)}
            disabled={refreshingDetails}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-black transition cursor-pointer"
          >
            <RefreshCw size={14} className={refreshingDetails ? 'animate-spin' : ''} />
            <span>إعادة المحاولة</span>
          </button>
          <button
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-neutral-900 text-neutral-200 text-xs font-black transition cursor-pointer"
          >
            <ChevronRight size={14} />
            <span>رجوع</span>
          </button>
        </div>
      </div>
    );
  }

  const isSaved = isActiveLibraryEntry(userEntry);

  return (
    <PullToRefresh onRefresh={() => fetchDetails(true)}>
      {/* Camera-Cutout Aware Floating Top Navbar */}
      {(() => {
        const barGeo = computeCutoutBarGeometry(display, {
          minLeftZonePx: 120,
          minRightZonePx: 84,
          compactMinLeftPx: 104,
          compactMinRightPx: 72,
          minTotalRowWidth: 190,
          rowHeight: 40,
        });
        const isFlankCenter =
          !display.isWideOrUnfolded &&
          !display.isLandscapePhone &&
          barGeo.mode === 'flank-center';
        const isCompact = barGeo.isCompact;
        const btnCls = isCompact
          ? 'min-w-[36px] min-h-[36px] w-9 h-9'
          : 'min-w-[40px] min-h-[40px] w-10 h-10';
        return (
          <div
            ref={detailsTopBarRef}
            dir="ltr"
            style={{
              paddingTop: `${barGeo.headerTopPx}px`,
              paddingLeft: `${barGeo.paddingLeftPx}px`,
              paddingRight: `${barGeo.paddingRightPx}px`,
            }}
            className={`theme-keep-dark fixed top-0 right-0 left-0 max-w-7xl mx-auto flex items-center justify-between z-[60] top-bar pointer-events-none ${
              autoHideDetailsBar
                ? `transition-all duration-200 ${
                    showDetailsBar
                      ? 'translate-y-0 opacity-100'
                      : '-translate-y-full opacity-0 [&_*]:pointer-events-none'
                  }`
                : ''
            }`}
          >
            {/* Physical Left: Bare Colored Icon-Only Buttons (Favorite + Random + Share) */}
            <div
              style={isFlankCenter ? { width: `${barGeo.leftZoneWidth}px` } : undefined}
              className={`flex items-center justify-start ${isCompact ? 'gap-1' : 'gap-1.5'} min-w-0`}
            >
              <button
                type="button"
                onClick={() => {
                  if (!user) return signIn();
                  const targetAnimeId = String(anime._id || id || anime.malId || '').trim();
                  if (!targetAnimeId) return;
                  const newStatus = !userEntry?.isFavorite;
                  const previousEntry = userEntry;
                  const animeTotalEpisodes = anime.episodesCount || anime.episodes?.length || 0;
                  setUserEntry(prev => ({
                    id: prev?.id || targetAnimeId,
                    animeId: prev?.animeId || targetAnimeId,
                    title: prev?.title || animeDisplayTitle || anime.title,
                    posterUrl: prev?.posterUrl || anime.posterUrl || '',
                    releaseYear: prev?.releaseYear || anime.releaseYear || '',
                    status: prev?.status || 'none',
                    customLists: prev?.customLists || {},
                    score: prev?.score,
                    watchedEpisodes: prev?.watchedEpisodes || [],
                    episodesCount: prev?.episodesCount || animeTotalEpisodes,
                    progress: prev?.progress || (prev?.watchedEpisodes?.length || 0),
                    addedAt: prev?.addedAt || new Date().toISOString(),
                    updatedAt: new Date().toISOString(),
                    isFavorite: newStatus,
                  }));
                  setRecFeedback({
                    type: 'success',
                    message: newStatus ? 'تمت إضافة الأنمي إلى المفضلة ❤️' : 'تمت إزالة الأنمي من المفضلة',
                  });
                  listService
                    .saveAnimeEntry(user.id, targetAnimeId, {
                      title: animeDisplayTitle || anime.title,
                      posterUrl: anime.posterUrl,
                      releaseYear: anime.releaseYear || '',
                      isFavorite: newStatus,
                    })
                    .then(() => loadUserData())
                    .catch((err) => {
                      console.error('Failed to toggle favorite:', err);
                      setUserEntry(previousEntry);
                      setRecFeedback({
                        type: 'error',
                        message: 'تعذر تحديث المفضلة، يرجى المحاولة مرة أخرى.',
                      });
                    });
                }}
                title="المفضلة"
                aria-label="المفضلة"
                className={`${btnCls} bg-transparent border-0 rounded-none flex items-center justify-center hover:scale-110 active:scale-95 transition-transform duration-200 pointer-events-auto cursor-pointer shrink-0 [filter:drop-shadow(0_2px_4px_rgba(0,0,0,0.95))_drop-shadow(0_0_8px_rgba(0,0,0,0.75))]`}
              >
                <Heart
                  size={isCompact ? 20 : 22}
                  strokeWidth={2.4}
                  fill={userEntry?.isFavorite ? '#FF1744' : 'transparent'}
                  className={userEntry?.isFavorite ? 'text-[#FF1744]' : 'text-rose-300'}
                />
              </button>
              <button
                disabled={randomLoading || loading}
                onClick={() => {
                  if (randomLoading || loading) return;
                  recordRandomAnimeSeen(anime?._id, anime?.malId);
                  if (id === 'random') {
                    void fetchDetails(true);
                  } else if (onAnimeClick) {
                    onAnimeClick('random');
                  }
                }}
                title="أنمي عشوائي"
                aria-label="أنمي عشوائي"
                className={`${btnCls} bg-transparent border-0 rounded-none flex items-center justify-center text-violet-300 hover:text-violet-200 hover:scale-110 active:scale-95 disabled:opacity-50 transition-transform duration-200 pointer-events-auto cursor-pointer shrink-0 [filter:drop-shadow(0_2px_4px_rgba(0,0,0,0.95))_drop-shadow(0_0_8px_rgba(0,0,0,0.75))]`}
              >
                {randomLoading ? (
                  <Loader2 size={isCompact ? 19 : 21} className="animate-spin text-violet-300" />
                ) : (
                  <svg
                    width={isCompact ? '19' : '21'}
                    height={isCompact ? '19' : '21'}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M16 3h5v5" />
                    <path d="M4 20L21 3" />
                    <path d="M21 16v5h-5" />
                    <path d="M15 15l6 6" />
                    <path d="M4 4l5 5" />
                  </svg>
                )}
              </button>
              <button
                type="button"
                onClick={() =>
                  void shareContent(
                    buildAnimeSharePayload({
                      _id: anime._id,
                      title: animeDisplayTitle,
                      rating: anime.rating || anime.score,
                      episodesCount: anime.episodes?.length || anime.episodesCount,
                    }),
                  )
                }
                title="مشاركة الأنمي"
                aria-label="مشاركة الأنمي"
                className={`${btnCls} bg-transparent border-0 rounded-none flex items-center justify-center text-emerald-300 hover:text-emerald-200 hover:scale-110 active:scale-95 transition-transform duration-200 pointer-events-auto cursor-pointer shrink-0 [filter:drop-shadow(0_2px_4px_rgba(0,0,0,0.95))_drop-shadow(0_0_8px_rgba(0,0,0,0.75))]`}
              >
                <Share2 size={isCompact ? 18 : 20} strokeWidth={2.4} />
              </button>
            </div>

            {isFlankCenter && (
              <div
                aria-hidden="true"
                className="shrink-0 pointer-events-none"
                style={{ width: `${barGeo.cutoutSpacerWidth}px`, height: '1px' }}
              />
            )}

            {/* Physical Right (RTL Start): Back + Home (Bare Colored Icons) */}
            <div
              dir="rtl"
              style={isFlankCenter ? { width: `${barGeo.rightZoneWidth}px` } : undefined}
              className={`flex items-center justify-start ${isCompact ? 'gap-1' : 'gap-1.5'} min-w-0`}
            >
              <button
                onClick={onBack}
                title="رجوع"
                aria-label="رجوع"
                className={`${btnCls} bg-transparent border-0 rounded-none flex items-center justify-center text-amber-300 hover:text-amber-200 hover:scale-110 active:scale-95 transition-transform duration-200 pointer-events-auto cursor-pointer shrink-0 [filter:drop-shadow(0_2px_4px_rgba(0,0,0,0.95))_drop-shadow(0_0_8px_rgba(0,0,0,0.75))]`}
              >
                <ChevronRight size={isCompact ? 23 : 25} strokeWidth={2.7} />
              </button>
              <button
                onClick={() => {
                  if (onHome) onHome();
                  else if (onNavigate) onNavigate('home');
                  else onBack();
                }}
                title="الصفحة الرئيسية"
                aria-label="الصفحة الرئيسية"
                className={`${btnCls} bg-transparent border-0 rounded-none flex items-center justify-center text-sky-300 hover:text-sky-200 hover:scale-110 active:scale-95 transition-transform duration-200 pointer-events-auto cursor-pointer shrink-0 [filter:drop-shadow(0_2px_4px_rgba(0,0,0,0.95))_drop-shadow(0_0_8px_rgba(0,0,0,0.75))]`}
              >
                <Home size={isCompact ? 19 : 21} strokeWidth={2.4} />
              </button>
            </div>
          </div>
        );
      })()}

    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="bg-black min-h-[100dvh] pb-24"
    >

      {(() => {
        const posterBasename = String(anime.posterUrl || '').split('/').pop()?.split('?')[0] || '';
        const distinctHeroBanner =
          [
            anime.bannerUrl,
            ...pictures,
            ...(Array.isArray(anime.pictures) ? anime.pictures : []),
          ].find((u) => {
            if (typeof u !== 'string' || !u.trim()) return false;
            if (u === anime.posterUrl) return false;
            const lower = u.toLowerCase();
            if (lower.includes('/cover/small') || lower.includes('/cover/medium')) return false;
            if (posterBasename && u.includes(posterBasename) && u.includes('/cover/')) return false;
            if (u !== anime.bannerUrl && (lower.includes('/images/anime/') || lower.includes('/cover/'))) {
              return false;
            }
            return true;
          }) || '';
        const showCoverCardInHero = display.isWideOrUnfolded && Boolean(anime.posterUrl);
        const heroBgSrc = display.isWideOrUnfolded
          ? distinctHeroBanner ||
            anime.posterUrl ||
            FALLBACK_POSTER_DATA_URL
          : anime.posterUrl ||
            distinctHeroBanner ||
            FALLBACK_POSTER_DATA_URL;
        const hasDistinctHero = display.isWideOrUnfolded && Boolean(distinctHeroBanner);
        const currentUtcYear = new Date().getFullYear();
        const parsedReleaseYear =
          Number(anime.releaseYear || 0) ||
          Number(String(anime.season || '').match(/\b(20\d{2})\b/)?.[1] || 0);
        const hasPlayableEpisodesNow =
          activeSeasonEpisodes.length > 0 || (Array.isArray(anime.episodes) && anime.episodes.length > 0);
        const statusLabel = (() => {
          const st = String(anime.status || '').toLowerCase().trim();
          const isExplicitlyUpcoming =
            st.includes('not yet') || st.includes('not_yet') || st.includes('upcoming') || st.includes('قادم');
          const isExplicitlyAiring =
            st.includes('now') || st.includes('airing') || st.includes('releasing') || st.includes('ongoing') || st.includes('مستمر') || st.includes('يعرض');
          const isExplicitlyFinished =
            st.includes('finished') || st.includes('complete') || st.includes('مكتمل') || st.includes('منتهي');
          if (hasPlayableEpisodesNow && isExplicitlyUpcoming) return 'مستمر';
          if (isExplicitlyUpcoming) return 'قادم';
          if (isExplicitlyAiring) return 'مستمر';
          if (isExplicitlyFinished) return 'مكتمل';
          if (!hasPlayableEpisodesNow && parsedReleaseYear > currentUtcYear) return 'قادم';
          return anime.status || 'مستمر';
        })();
        const effectiveTotalEpisodes = statusLabel === 'قادم'
          ? 0
          : activeSeasonEpisodes.length || anime.episodes?.length || Number(anime.episodesCount) || 0;

        const actionRow = (
          <div className="flex items-center flex-nowrap gap-1.5 shrink-0">
            <button
              onClick={() => {
                if (!user) signIn();
                else setShowListModal(true);
              }}
              className={`min-h-[38px] px-3.5 rounded-xl font-black text-xs flex items-center justify-center gap-1.5 transition text-white cursor-pointer whitespace-nowrap flex-1 sm:flex-initial shadow-[0_4px_16px_rgba(0,0,0,0.65)] ${
                isSaved
                  ? userEntry.status === 'watching'
                    ? 'bg-green-600 hover:bg-green-500'
                    : userEntry.status === 'completed'
                      ? 'bg-blue-600 hover:bg-blue-500'
                      : userEntry.status === 'plan_to_watch'
                        ? 'bg-purple-600 hover:bg-purple-500'
                        : userEntry.status === 'on_hold'
                          ? 'bg-yellow-600 hover:bg-yellow-500 text-yellow-900 border-none'
                          : userEntry.status === 'dropped'
                            ? 'bg-neutral-600 hover:bg-neutral-500'
                            : 'bg-[#FF1744] hover:bg-red-600'
                  : 'bg-[#FF1744] hover:bg-red-600 shadow-[0_4px_18px_rgba(255,23,68,0.45),0_4px_14px_rgba(0,0,0,0.65)]'
              }`}
            >
              {(() => {
                if (!isSaved) return <><Plus size={15} className="shrink-0" /><span className="truncate">أضف للقائمة</span></>;
                const activeList = MAIN_LISTS.find(l => l.id === userEntry.status);
                if (activeList) {
                  const Icon = activeList.icon;
                  return <><Icon size={15} className="shrink-0" /><span className="truncate">{activeList.label}</span></>;
                }
                return <><List size={15} className="shrink-0" /><span className="truncate">في قائمتك</span></>;
              })()}
            </button>

            <button
              onPointerDown={() => preloadViewChunk('anime_comments')}
              onMouseEnter={() => preloadViewChunk('anime_comments')}
              onClick={() => {
                if (anime) {
                  onNavigate?.('anime_comments', {
                    animeId: anime._id || id,
                    animePreview: {
                      _id: anime._id || id,
                      title: animeDisplayTitle || anime.title,
                      posterUrl: anime.posterUrl,
                    },
                  });
                }
              }}
              className="w-[38px] min-h-[38px] p-0 bg-[#17171b]/90 rounded-xl flex items-center justify-center text-[#FF1744] hover:bg-neutral-800 hover:border-[#FF1744]/50 transition shrink-0 cursor-pointer select-none shadow-[0_4px_16px_rgba(0,0,0,0.65)]"
              title="النقاشات والتعليقات"
              aria-label="النقاشات والتعليقات"
            >
              <MessageCircle size={16} />
            </button>

            {anime.sourceManga?.id && (
              <button
                type="button"
                onClick={() => {
                  const targetMangaId = String(anime.sourceManga.id);
                  rememberMangaHint(targetMangaId, {
                    title: anime.sourceManga.title,
                    englishTitle: anime.sourceManga.englishTitle || anime.sourceManga.title,
                    romajiTitle: anime.sourceManga.romajiTitle,
                  });
                  if (onMangaClick) onMangaClick(targetMangaId);
                  else onNavigate?.('manga_details', { id: targetMangaId });
                }}
                className="min-h-[38px] px-3 rounded-xl bg-[#17171b]/90 hover:bg-amber-500/20 text-amber-300 font-black text-[11px] flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0 whitespace-nowrap shadow-[0_4px_16px_rgba(0,0,0,0.65)]"
                title={`اقرأ ${anime.sourceManga.originLabel || 'المانجا'}`}
              >
                <BookOpen size={14} className="shrink-0" />
                <span>{anime.sourceManga.originLabel || 'المانجا'}</span>
              </button>
            )}
          </div>
        );

        const tabButtons = (withDropShadow = false) => (
          <div className="flex gap-1.5 overflow-x-auto hide-scrollbar min-w-0">
            {[
              { id: 'story', label: 'البيانات' },
              { id: 'episodes', label: `الحلقات (${effectiveTotalEpisodes})` },
              { id: 'characters', label: `الشخصيات (${anime.characters?.length || 0})` },
              { id: 'photos', label: 'صور الأنمي' }
            ].map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as any)}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl whitespace-nowrap shrink-0 text-xs font-bold transition-colors cursor-pointer ${
                  withDropShadow ? 'shadow-[0_4px_14px_rgba(0,0,0,0.65)]' : ''} ${
                  activeTab === tab.id
                    ? 'bg-[#FF1744] text-white border-[#FF1744]' : withDropShadow
                    ? 'bg-[#17171b]/88 text-neutral-100 hover:text-white' : 'bg-app-surface text-neutral-300 hover:text-white border-neutral-800'}`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        );

        const tabsRow = (
          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 border-b border-neutral-800/80 pb-2.5 mt-3">
            {tabButtons(false)}
            {actionRow}
          </div>
        );

        if (!display.isWideOrUnfolded) {
          return (
            <div
              onClick={() => {
                if (heroBgSrc) setSelectedPhoto(heroBgSrc);
              }}
              className="theme-keep-dark relative w-full bg-[#09090d] overflow-hidden cursor-zoom-in border-b border-white/10"
            >
              <div className="absolute inset-0">
                <ContainedArtwork
                  src={heroBgSrc}
                  alt={animeDisplayTitle}
                  loading="eager"
                  fetchPriority="high"
                  fit="cover"
                  imgClassName="object-[center_18%]"
                  className="w-full h-full"
                  onErrorFallback={(cur) => {
                    if (cur.includes('-poster.')) return cur.replace('-poster.', '-thumbnail.');
                    if (anime.posterUrl && cur !== anime.posterUrl) return anime.posterUrl;
                    return null;
                  }}
                />
              </div>

              <div
                className={`relative z-20 flex flex-col justify-end px-4 pb-3.5 gap-2.5 ${
                  display.isCoverScreen ? 'min-h-[380px] pt-[155px]' : 'min-h-[470px] sm:min-h-[500px] pt-[215px]'
                }`}
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="space-y-1 text-right"
                  style={{ textShadow: '0 2px 10px rgba(0,0,0,0.95), 0 0 18px rgba(0,0,0,0.85), 0 1px 3px rgba(0,0,0,1)' }}
                >
                  <h1 className="text-xl sm:text-2xl font-black text-white leading-tight [text-wrap:balance]">
                    <LongPressCopy text={animeDisplayTitle}>
                      {animeDisplayTitle}
                    </LongPressCopy>
                  </h1>
                  {anime.englishTitle && anime.englishTitle !== animeDisplayTitle && (
                    <p className="text-xs text-neutral-100 font-bold truncate">
                      {anime.englishTitle}
                    </p>
                  )}
                </div>

                {/* Actions ABOVE tabs on mobile, both floating over the unobstructed artwork with shadows */}
                <div onClick={(e) => e.stopPropagation()}>
                  {actionRow}
                </div>

                <div onClick={(e) => e.stopPropagation()}>
                  {tabButtons(true)}
                </div>
              </div>
            </div>
          );
        }

        return (
          <>
            {/* Desktop atmospheric cover banner with compact poster positioned on the RIGHT (RTL) */}
            <div
              onClick={() => {
                if (heroBgSrc) setSelectedPhoto(heroBgSrc);
              }}
              className="theme-keep-dark relative w-full bg-[#09090d] overflow-hidden cursor-zoom-in h-[290px] md:h-[340px] lg:h-[390px] xl:h-[430px] border-b border-white/10"
            >
              <ContainedArtwork
                src={heroBgSrc}
                alt={animeDisplayTitle}
                loading="eager"
                fetchPriority="high"
                fit="cover"
                smartWideFallback
                imgClassName={hasDistinctHero ? 'object-center' : 'object-[center_20%]'}
                className="w-full h-full"
                onErrorFallback={(cur) => {
                  if (cur.includes('-poster.')) return cur.replace('-poster.', '-thumbnail.');
                  if (anime.posterUrl && cur !== anime.posterUrl) return anime.posterUrl;
                  return null;
                }}
              />
              <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-black/95 via-black/50 to-transparent pointer-events-none" />

              <div
                className="absolute inset-x-0 bottom-0 z-20 max-w-6xl mx-auto px-5 md:px-7 pb-5 flex items-end justify-between gap-5 lg:gap-7 pointer-events-none"
              >
                {showCoverCardInHero && anime.posterUrl && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (anime.posterUrl) setSelectedPhoto(anime.posterUrl);
                    }}
                    aria-label="تكبير صورة الأنمي"
                    className="relative h-[156px] md:h-[192px] lg:h-[228px] xl:h-[256px] aspect-[2/3] rounded-2xl overflow-hidden shadow-2xl shrink-0 bg-neutral-900 pointer-events-auto cursor-zoom-in transition"
                  >
                    <ContainedArtwork
                      src={anime.posterUrl}
                      alt={animeDisplayTitle}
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
                  className="pointer-events-auto flex-1 min-w-0 flex flex-col justify-end pb-1 text-right"
                >
                  <div
                    className="space-y-1"
                    style={{ textShadow: '0 2px 14px rgba(0,0,0,0.98), 0 0 24px rgba(0,0,0,0.9)' }}
                  >
                    <h1 className="text-2xl md:text-3xl lg:text-4xl font-black text-white leading-tight [text-wrap:balance]">
                      <LongPressCopy text={animeDisplayTitle}>
                        {animeDisplayTitle}
                      </LongPressCopy>
                    </h1>
                    {anime.englishTitle && anime.englishTitle !== animeDisplayTitle && (
                      <p className="text-xs md:text-sm text-neutral-300 font-medium truncate">
                        {anime.englishTitle}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="max-w-6xl mx-auto px-5 md:px-7 mt-1 relative z-10">
              {tabsRow}
            </div>
          </>
        );
      })()}

      <div className="max-w-6xl mx-auto px-4 md:px-6 mt-4 relative z-10 space-y-4">
        {loadError && (
          <div className="flex items-center justify-between gap-3 bg-rose-500/10 rounded-xl px-3.5 py-2.5 text-xs text-rose-200">
            <span className="font-bold">تم عرض البيانات المتوفرة؛ تعذر تحديث بعض التفاصيل من الخادم الآن.</span>
            <button
              type="button"
              onClick={() => void fetchDetails(true)}
              disabled={refreshingDetails}
              className="shrink-0 min-h-[36px] px-3 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-black inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw size={12} className={refreshingDetails ? 'animate-spin' : ''} />
              <span>تحديث</span>
            </button>
          </div>
        )}

        {/* Tab Content */}
        {activeTab === 'story' && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
            {/* Borderless synopsis so the story reads directly on the page surface */}
            <div className="py-2 space-y-2.5 border-b border-white/10">
              <div className="flex items-center justify-between">
                <h3 className="text-white font-bold flex items-center gap-2 text-sm sm:text-base"><Info size={16} className="text-[#FF1744]"/> قصة الأنمي</h3>
              </div>
              {(() => {
                const rawDesc = cleanSynopsisText(anime.description);
                if (!rawDesc) {
                  if (refreshingDetails || anime.__isPreview) {
                    return (
                      <div className="space-y-2 py-1 animate-pulse">
                        <div className="h-3 bg-neutral-800 rounded w-full" />
                        <div className="h-3 bg-neutral-800 rounded w-11/12" />
                        <div className="h-3 bg-neutral-800 rounded w-3/4" />
                      </div>
                    );
                  }
                  return <p className="text-neutral-300 text-xs sm:text-sm leading-relaxed">لا توجد قصة متاحة لهذا العمل حالياً.</p>;
                }
                const canCollapseOnSmallScreen = !display.isWideOrUnfolded && rawDesc.length > 220;
                let displayDesc = rawDesc;
                if (canCollapseOnSmallScreen && !isDescriptionExpanded) {
                  const sliced = rawDesc.slice(0, 200);
                  const lastSpace = sliced.lastIndexOf(' ');
                  displayDesc = (lastSpace > 130 ? sliced.slice(0, lastSpace) : sliced).trimEnd() + '... ';
                }
                return (
                  <p className="text-neutral-200 text-xs sm:text-sm leading-7 whitespace-pre-line max-w-[85ch]">
                    {displayDesc}
                    {canCollapseOnSmallScreen && (
                      <button
                        type="button"
                        onClick={() => setIsDescriptionExpanded((prev) => !prev)}
                        className="inline font-black text-[#FF1744] hover:text-rose-400 transition cursor-pointer px-1 align-baseline hover:underline underline-offset-4"
                      >
                        {isDescriptionExpanded ? ' عرض أقل' : 'عرض المزيد'}
                      </button>
                    )}
                  </p>
                );
              })()}
              {Array.isArray(anime.genres) && anime.genres.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-2 border-t border-white/5">
                  {anime.genres.map((g: string, idx: number) => (
                    <button
                      key={`${g}-${idx}`}
                      type="button"
                      onClick={() =>
                        onNavigate?.('watch', {
                          initialGenre: g,
                          initialMediaKind: 'anime',
                        })
                      }
                      className="min-h-[34px] text-[11px] bg-app-surface hover:border-purple-500/60 hover:text-purple-300 px-3 py-1 rounded-lg text-neutral-300 font-bold transition cursor-pointer whitespace-nowrap"
                    >
                      {toArabicGenre(g)}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Balanced Details + User Rating row directly on page canvas */}
            <div className={`grid gap-6 items-start pb-5 border-b border-white/10 ${display.isBookPosture || display.isWideOrUnfolded ? 'grid-cols-1 md:grid-cols-12' : 'grid-cols-1'}`} style={display.isBookPosture ? { columnGap: 'calc(var(--fold-hinge-gap, 0px) + 1.5rem)' } : undefined}>
              {(() => {
                const parsedYearMeta =
                  Number(anime.releaseYear || 0) ||
                  Number(String(anime.season || '').match(/\b(20\d{2})\b/)?.[1] || 0);
                const statusStrMeta = String(anime.status || '').toLowerCase().trim();
                const hasEpsMeta =
                  activeSeasonEpisodes.length > 0 || (Array.isArray(anime.episodes) && anime.episodes.length > 0);
                const isStatusUpcomingMeta =
                  statusStrMeta.includes('قادم') ||
                  statusStrMeta.includes('upcoming') ||
                  statusStrMeta.includes('not yet') ||
                  statusStrMeta.includes('not_yet');
                const isStatusActiveOrDoneMeta =
                  statusStrMeta.includes('مستمر') ||
                  statusStrMeta.includes('airing') ||
                  statusStrMeta.includes('releasing') ||
                  statusStrMeta.includes('مكتمل') ||
                  statusStrMeta.includes('finished');
                const isUpcomingAnime =
                  !hasEpsMeta &&
                  (isStatusUpcomingMeta ||
                    (!isStatusActiveOrDoneMeta && parsedYearMeta > new Date().getFullYear()));
                const displayStatusMeta = isUpcomingAnime
                  ? 'قادم'
                  : hasEpsMeta && isStatusUpcomingMeta
                  ? 'مستمر'
                  : anime.status;
                const officialEps = Number(anime.totalEpisodes || anime.officialEpisodes || 0);
                const fallbackEps = Number(anime.episodesCount || 0) || anime.episodes?.length || 0;
                const isOngoingAnime = !isUpcomingAnime && String(displayStatusMeta || '').includes('مستمر');
                const totalEpsLabel = isUpcomingAnime
                  ? officialEps > 0
                    ? `${officialEps} حلقة (معلنة)`
                    : 'لم يبدأ العرض بعد'
                  : officialEps > 0
                  ? `${officialEps} حلقة`
                  : fallbackEps > 0
                  ? isOngoingAnime
                    ? `${fallbackEps} حلقة (مستمر)`
                    : `${fallbackEps} حلقة`
                  : isOngoingAnime
                  ? 'مستمر'
                  : undefined;
                const rankSidebar = Number(anime.rank || anime.popularity || 0);
                const showSeasonSidebar = !['MOVIE', 'OVA', 'SPECIAL', 'MUSIC'].includes(String(anime.type || 'TV').toUpperCase());

                const metaEntries: { label: string; value: any }[] = [
                  { label: 'التقييم', value: !isUpcomingAnime && (anime.rating || anime.score) ? `★ ${anime.rating || anime.score} / 10` : anime.rating && anime.rating !== 8.4 ? `★ ${anime.rating} / 10` : undefined },
                  { label: 'الترتيب العالمي', value: rankSidebar > 0 ? `#${rankSidebar}` : undefined },
                  { label: 'رقم الموسم', value: showSeasonSidebar ? currentSeasonLabelAr : undefined },
                  { label: 'النوع', value: anime.type },
                  { label: 'الحالة', value: displayStatusMeta },
                  { label: isUpcomingAnime ? 'الحلقات المعلنة' : 'عدد الحلقات', value: totalEpsLabel },
                  { label: 'الاستوديو', value: anime.studio && anime.studio !== 'Studio' ? anime.studio : undefined },
                  { label: 'سنة العرض', value: anime.releaseYear && String(anime.releaseYear) !== 'غير معروف' ? String(anime.releaseYear) : undefined },
                  { label: 'الموسم', value: anime.season },
                  { label: 'الصوت / النسخة', value: anime.isDubbed ? 'مدبلج للعربية' : undefined },
                  { label: 'مدة الحلقة', value: anime.duration },
                  { label: 'المصدر', value: anime.source },
                ].filter((m) => m.value && String(m.value).trim().length > 0);
                if (metaEntries.length === 0) return null;
                return (
                  <div className={`${display.isBookPosture || display.isWideOrUnfolded ? 'md:col-span-7 lg:col-span-8' : ''} py-1 space-y-2.5 flex flex-col`}>
                    <h4 className="text-xs sm:text-sm font-black text-white">تفاصيل العمل</h4>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-3 pt-1">
                      {metaEntries.map((item) => (
                        <div
                          key={item.label}
                          className="flex flex-col gap-0.5 min-w-0"
                        >
                          <span className="text-[10px] font-bold text-neutral-500">{item.label}</span>
                          <span className="text-xs font-bold text-neutral-200 tabular-nums truncate">
                            {item.value}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

              <div className={`${display.isBookPosture || display.isWideOrUnfolded ? 'md:col-span-5 lg:col-span-4 md:border-r md:border-white/10 md:pr-5' : 'pt-4 border-t border-white/10'} flex flex-col justify-center gap-2.5`}>
                <h3 className="text-white font-black flex items-center gap-2 text-xs sm:text-sm"><Star size={15} className="text-yellow-500"/> تقييم المستخدمين</h3>
                <div className="flex gap-4 items-center">
                  <div className="flex flex-col items-center justify-center min-w-[64px]">
                     <span className="text-3xl font-black text-yellow-500 leading-none tabular-nums">{appRating.score || '?'}</span>
                     <span className="text-[10px] font-bold text-neutral-500 mt-1 tabular-nums">من {appRating.count} تقييم</span>
                  </div>
                  <div className="flex-1 min-w-0">
                     <div className="flex gap-0.5 mb-1.5 flex-wrap" onMouseLeave={() => setHoverRating(0)}>
                       {[...Array(10)].map((_, i) => {
                         const starVal = i + 1;
                         const isActive = hoverRating ? starVal <= hoverRating : starVal <= (userEntry?.score || 0);
                         return (
                           <Star
                             key={i}
                             size={14}
                             className={`cursor-pointer transition-colors ${isActive ? "text-yellow-500" : "text-neutral-700"} hover:scale-110`}
                             fill={isActive ? "currentColor" : "none"}
                             onMouseEnter={() => setHoverRating(starVal)}
                             onClick={() => handleUpdateScore(starVal)}
                           />
                         );
                       })}
                     </div>
                     <p className="text-[11px] text-[#B0B0B0] font-bold">
                       {userEntry?.score ? `تقييمك: ${userEntry.score} من 10` : 'التقييم يعتمد بالكامل على مستخدمي التطبيق فقط.'}
                     </p>
                  </div>
                </div>
              </div>
            </div>

            {(() => {
              const isRelationsLoading = Boolean(loading || refreshingDetails || anime?.__isPreview || loadingSections);
              const excludedTypes = ['manga', 'novel', 'light_novel', 'one_shot', 'manhwa', 'manhua', 'doujinshi', 'music'];
              const stopWords = new Set([
                'the', 'and', 'of', 'in', 'to', 'a', 'an', 'no', 'ni', 'wa', 'ga', 'wo', 'o',
                'season', 'part', 'cour', 'movie', 'film', 'ova', 'ona', 'special', 'tv',
                'series', 'animation', 'anime', 'episode', 'chapter', 'arc', 'saga', 'story',
                'new', 'final', 'second', 'third', 'fourth', 'first', '2nd', '3rd', '4th'
              ]);

              const extractKeywords = (...titles: (string | undefined)[]): string[] => {
                const words = new Set<string>();
                for (const t of titles) {
                  if (!t) continue;
                  t.toLowerCase()
                    .replace(/[^a-z0-9\s]/g, ' ')
                    .split(/\s+/)
                    .filter(w => w.length >= 3 && !stopWords.has(w) && !/^\d+$/.test(w))
                    .forEach(w => words.add(w));
                }
                return Array.from(words);
              };

              const franchiseKeywords = extractKeywords(anime.title, anime.englishTitle);

              const normalizeTitleForCompare = (t: string): string =>
                String(t || '')
                  .toLowerCase()
                  .replace(/[^a-z0-9\u0600-\u06FF]/g, '')
                  .trim();

              const currentMalId = String(anime.malId || '');
              const currentId = String(anime._id || '');
              const currentNormTitle = normalizeTitleForCompare(anime.title || '');
              const currentNormEng = normalizeTitleForCompare(anime.englishTitle || '');

              // فلترة الأعمال المرتبطة لاستبعاد المانجا والشخصيات والكروس أوفر التجاري فقط دون حذف أجزاء السلسلة ذات العناوين المختلفة
              const relatedItems = (anime.related || []).filter((rel: any) => {
                const t = String(rel.type || rel.format || '').toLowerCase();
                if (excludedTypes.includes(t)) return false;

                const relTypeLower = String(rel.relation || '').toLowerCase().trim();
                if (relTypeLower === 'character' || relTypeLower === 'adaptation' || relTypeLower === 'شخصية' || relTypeLower === 'اقتباس') {
                  return false;
                }

                const relName = String(rel.name || '');
                const relFullText = `${relName} ${rel.romajiTitle || ''} ${rel.englishTitle || ''}`.toLowerCase();

                // استبعاد حلقات الكروس أوفر التجارية والمشتركة مع أنميات أخرى
                if (/\bx\b|crossover|dream 9|kyutai panic|nisshin|cup noodle|hungry days/i.test(relFullText)) {
                  return false;
                }

                // استبعاد أنمي شهير غير مرتبط تماماً إذا كانت العلاقة غير مباشرة ولا تشترك في كلمات السلسلة
                if (franchiseKeywords.length > 0 && (relTypeLower === 'other' || relTypeLower === 'إضافي')) {
                  const matchesFranchise = franchiseKeywords.some(kw => relFullText.includes(kw));
                  const unrelatedFamous = /dragon ball|sazae|heidi|astro boy|kochikame|toriko|kiki|conan|lupin|gintama|naruto|bleach/i;
                  if (!matchesFranchise && unrelatedFamous.test(relFullText)) {
                    return false;
                  }
                }

                return true;
              });

              const romanToInt = (tok: string): number | null => {
                const map: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7 };
                return map[tok.toUpperCase()] || null;
              };

              const isFinalChaptersTitle = (titleStr: string): boolean =>
                /\b(?:final\s+chapters?|kanketsu-hen|the\s+last\s+arc|الفصول\s+الختامية)\b/i.test(titleStr || '');

              const isFinalSeasonTitle = (titleStr: string): boolean =>
                /\b(?:the\s+final(?:\s+season)?|final\s+season|الموسم\s+الأخير|الموسم\s+الاخير)\b/i.test(titleStr || '') ||
                isFinalChaptersTitle(titleStr);

              const extractPartNum = (titleStr: string): number | null => {
                if (!titleStr) return null;
                const mNum =
                  titleStr.match(/(?:part|cour|الجزء|القسم|كور)\s*(\d+)/i) ||
                  titleStr.match(/(\d+)(?:st|nd|rd|th)\s*(?:part|cour)/i);
                if (mNum && mNum[1]) return parseInt(mNum[1], 10);
                const mRoman = titleStr.match(/\b(?:part|cour)\s*(I|II|III|IV|V)\b/i);
                if (mRoman && mRoman[1]) return romanToInt(mRoman[1]);
                if (/الجزء\s*الأول|الجزء\s*الاول|first\s+part/i.test(titleStr)) return 1;
                if (/الجزء\s*الثاني|second\s+part/i.test(titleStr)) return 2;
                if (/الجزء\s*الثالث|third\s+part/i.test(titleStr)) return 3;
                if (/الجزء\s*الرابع|fourth\s+part/i.test(titleStr)) return 4;
                return null;
              };

              const extractExplicitSeasonNum = (titleStr: string): number | null => {
                if (!titleStr) return null;
                const stripped = titleStr.replace(/\b(?:part|cour)\s*(?:\d+|I|II|III|IV|V)\b/gi, ' ');
                const m =
                  stripped.match(/(?:season|s)\s*(\d+)/i) ||
                  stripped.match(/(\d+)(?:st|nd|rd|th)\s*season/i) ||
                  stripped.match(/(?:الموسم|موسم)\s*(\d+)/i);
                if (m && m[1]) return parseInt(m[1], 10);
                if (/first\s+season|الموسم\s*(?:الأول|الاول)/i.test(stripped)) return 1;
                if (/second\s+season|الموسم\s*الثاني/i.test(stripped)) return 2;
                if (/third\s+season|الموسم\s*الثالث/i.test(stripped)) return 3;
                if (/fourth\s+season|الموسم\s*الرابع/i.test(stripped)) return 4;
                if (/fifth\s+season|الموسم\s*الخامس/i.test(stripped)) return 5;
                if (/sixth\s+season|الموسم\s*السادس/i.test(stripped)) return 6;
                const mRomanSeason = stripped.match(/(?:^|\s|[:：\-–—])(II|III|IV|V|VI)(?=$|\s|[:：\-–—])/i);
                if (mRomanSeason && mRomanSeason[1]) return romanToInt(mRomanSeason[1]);
                return null;
              };

              const inferEffectiveFormat = (item: any): string => {
                const rawFmt = String(item.format || item.type || 'TV').toUpperCase();
                const fullName = `${item.name || ''} ${item.englishTitle || ''} ${item.romajiTitle || ''}`.toLowerCase();
                const relLow = String(item.relation || '').toLowerCase();
                if (rawFmt !== 'TV' && rawFmt !== 'ANIME') return rawFmt;
                if (/\b(?:the\s+)?movie\b|\bfilm\b|gekijouban|eien to jidou/i.test(fullName)) return 'MOVIE';
                if (/\bova\b/i.test(fullName)) return 'OVA';
                if (/\bona\b/i.test(fullName)) return 'ONA';
                if (relLow.includes('summary') || relLow.includes('ملخص') || /\b(?:recollections?|recap|summary)\b/i.test(fullName)) return 'SUMMARY';
                if (/\bspecial\b/i.test(fullName)) return 'SPECIAL';
                return rawFmt;
              };

              // إزالة التكرار ومنع ظهور الأنمي المفتوح حالياً داخل قائمته المرتبطة
              const seenIds = new Set<string>();
              if (currentMalId) seenIds.add(currentMalId);
              if (currentId) seenIds.add(currentId);
              if (anime.anilistId) seenIds.add(String(anime.anilistId));

              const rawCombined: any[] = [];
              for (const item of relatedItems) {
                const key = String(item.mal_id || item.anilistId || item.name);
                const altKey = item.anilistId ? String(item.anilistId) : '';
                if (seenIds.has(key) || (altKey && seenIds.has(altKey))) continue;

                const itemNorm = normalizeTitleForCompare(item.name || '');
                const relKind = String(item.relation || '').toLowerCase().trim();
                const isTimelineRel =
                  relKind === 'prequel' ||
                  relKind === 'sequel' ||
                  relKind === 'parent story' ||
                  relKind === 'قصة سابقة' ||
                  relKind === 'تكملة';
                const sameTitle =
                  (currentNormTitle && itemNorm === currentNormTitle) ||
                  (currentNormEng && itemNorm === currentNormEng);
                const itemFmt = inferEffectiveFormat(item);
                const currentFmt = String(anime.type || 'TV').toUpperCase();
                if (!isTimelineRel && sameTitle && itemFmt === currentFmt && relKind !== 'alternative version') {
                  continue;
                }

                seenIds.add(key);
                if (altKey) seenIds.add(altKey);
                rawCombined.push({ ...item, _inferredFmt: itemFmt });
              }

              if (rawCombined.length === 0 && !isRelationsLoading) {
                return null;
              }

              const currentFullTitle = `${anime.englishTitle || ''} ${anime.title || ''}`.trim();
              const currentTitleSeason = extractExplicitSeasonNum(currentFullTitle) || (!isFinalSeasonTitle(currentFullTitle) ? Number(anime.activeSeason) || 1 : null);
              const currentYear = Number(anime.releaseYear) || new Date().getFullYear();
              const currentIsTV = String(anime.type || 'TV').toUpperCase().includes('TV');

              const tvTimeline: any[] = [];
              if (currentIsTV) {
                tvTimeline.push({
                  isCurrent: true,
                  mal_id: Number(anime.malId || anime._id) || 0,
                  year: currentYear,
                  explicitSeason: currentTitleSeason,
                  partNum: extractPartNum(currentFullTitle),
                  isFinal: isFinalSeasonTitle(currentFullTitle),
                  isFinalChapters: isFinalChaptersTitle(currentFullTitle),
                });
              }

              rawCombined.forEach((item) => {
                const fmt = String(item._inferredFmt || item.format || item.type || 'TV').toUpperCase();
                const relLower = String(item.relation || '').trim().toLowerCase();
                const fullT = `${item.englishTitle || ''} ${item.name || ''} ${item.romajiTitle || ''}`.trim();
                const exp = extractExplicitSeasonNum(fullT);
                const partNum = extractPartNum(fullT);
                const isFinal = isFinalSeasonTitle(fullT);
                const isFinalCh = isFinalChaptersTitle(fullT);

                const isTimelineRelation =
                  relLower === 'prequel' ||
                  relLower === 'sequel' ||
                  relLower === 'parent story' ||
                  relLower === 'قصة سابقة' ||
                  relLower === 'تكملة' ||
                  relLower === 'القصة الرئيسية';

                const isTrueSeason =
                  (fmt === 'TV' || fmt === 'ANIME') &&
                  (isTimelineRelation || exp !== null || isFinal);

                if (isTrueSeason) {
                  let estYear = Number(item.year) || 0;
                  if (!estYear) {
                    if (isFinal) estYear = currentYear + 5;
                    else if (relLower === 'prequel' || relLower === 'قصة سابقة' || relLower === 'parent story' || relLower === 'القصة الرئيسية') estYear = currentYear - 1;
                    else if (relLower === 'sequel' || relLower === 'تكملة') estYear = currentYear + 1;
                    else estYear = currentYear;
                  }
                  tvTimeline.push({
                    isCurrent: false,
                    itemRef: item,
                    mal_id: Number(item.mal_id) || 999999,
                    year: estYear,
                    explicitSeason: exp,
                    partNum,
                    isFinal,
                    isFinalChapters: isFinalCh,
                  });
                }
              });

              tvTimeline.sort((a, b) => {
                if (a.isFinal !== b.isFinal) return a.isFinal ? 1 : -1;
                if (a.explicitSeason && b.explicitSeason && a.explicitSeason !== b.explicitSeason) {
                  return a.explicitSeason - b.explicitSeason;
                }
                if (a.year !== b.year) return a.year - b.year;
                if ((a.partNum || 1) !== (b.partNum || 1)) return (a.partNum || 1) - (b.partNum || 1);
                return a.mal_id - b.mal_id;
              });

              // Group parts belonging to the SAME season (Part 1, Part 2, Part 3 / Final Season Part 1, Part 2)
              let nextSeason = 1;
              let lastSeasonNum = 0;
              let lastWasFinal = false;
              let lastPartNum = 0;

              tvTimeline.forEach((entry, idx) => {
                if (entry.isFinal) {
                  const pLabel = entry.isFinalChapters
                    ? 'الفصول الختامية'
                    : entry.partNum && entry.partNum >= 1
                    ? `الموسم الأخير - ج${entry.partNum}`
                    : 'الموسم الأخير';
                  if (!entry.isCurrent && entry.itemRef) {
                    entry.itemRef.badge = pLabel;
                    entry.itemRef.relation = pLabel;
                    entry.itemRef._sortOrder = 90 + (entry.isFinalChapters ? 8 : (entry.partNum || 1));
                  }
                  lastWasFinal = true;
                  lastPartNum = entry.partNum || 1;
                  return;
                }

                let assignedSeason: number;
                const isNextPartOfSameSeason =
                  !entry.explicitSeason &&
                  !lastWasFinal &&
                  idx > 0 &&
                  entry.partNum !== null &&
                  entry.partNum > 1 &&
                  lastSeasonNum > 0 &&
                  entry.partNum > lastPartNum;

                if (entry.explicitSeason) {
                  assignedSeason = entry.explicitSeason;
                } else if (isNextPartOfSameSeason) {
                  assignedSeason = lastSeasonNum;
                } else {
                  assignedSeason = nextSeason;
                }

                if (assignedSeason >= nextSeason) {
                  nextSeason = assignedSeason + 1;
                }
                lastSeasonNum = assignedSeason;
                lastWasFinal = false;
                lastPartNum = entry.partNum || 1;

                if (!entry.isCurrent && entry.itemRef) {
                  const hasMultiplePartsInSeason = tvTimeline.some(
                    (o) =>
                      o !== entry &&
                      !o.isFinal &&
                      (o.explicitSeason === assignedSeason || (!o.explicitSeason && Math.abs(o.year - entry.year) <= 1 && o.partNum && o.partNum !== entry.partNum)),
                  );
                  const showPart = entry.partNum !== null && (entry.partNum > 1 || hasMultiplePartsInSeason);
                  const label = showPart ? `الموسم ${assignedSeason} - ج${entry.partNum}` : `الموسم ${assignedSeason}`;
                  entry.itemRef.badge = label;
                  entry.itemRef.relation = label;
                  entry.itemRef._sortOrder = assignedSeason * 10 + (entry.partNum || 0);
                }
              });

              rawCombined.forEach((item) => {
                if (item._sortOrder) return;
                const fmt = String(item._inferredFmt || item.format || item.type || '').toUpperCase();
                const relLower = String(item.relation || '').trim().toLowerCase();

                if (fmt === 'MOVIE') {
                  item.badge = 'فيلم';
                  item._sortOrder = 200 + (Number(item.year) || 0) * 0.001;
                } else if (fmt === 'SUMMARY' || relLower.includes('summary') || relLower.includes('ملخص')) {
                  item.badge = 'ملخص';
                  item._sortOrder = 250;
                } else if (fmt === 'OVA') {
                  item.badge = 'أوفا';
                  item._sortOrder = 210;
                } else if (fmt === 'ONA') {
                  item.badge = 'أونا';
                  item._sortOrder = 220;
                } else if (fmt === 'SPECIAL' || fmt === 'TV_SHORT') {
                  item.badge = 'خاصة';
                  item._sortOrder = 230;
                } else if (relLower.includes('alternative')) {
                  item.badge = 'نسخة بديلة';
                  item._sortOrder = 240;
                } else if (relLower.includes('full story')) {
                  item.badge = 'القصة الكاملة';
                  item._sortOrder = 255;
                } else if (relLower.includes('side') || relLower.includes('spin')) {
                  item.badge = 'قصة جانبية';
                  item._sortOrder = 260;
                } else {
                  item.badge = 'مرتبط';
                  item._sortOrder = 270;
                }
              });

              rawCombined.sort((a, b) => (a._sortOrder || 999) - (b._sortOrder || 999));

              const gridColsClass = display.isCoverScreen
                ? 'grid-cols-2'
                : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6';

              return (
                <div className="py-2 pb-5 border-b border-white/10 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-white font-black flex items-center gap-2 text-sm sm:text-base">
                      <List size={16} className="text-[#FF1744]" /> المواسم والأجزاء المرتبطة
                    </h3>
                    {isRelationsLoading && (
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-neutral-400">
                        <Loader2 size={12} className="animate-spin text-[#FF1744]" />
                        <span>{rawCombined.length === 0 ? 'جاري التحميل...' : 'جاري التحديث...'}</span>
                      </span>
                    )}
                  </div>

                  {rawCombined.length === 0 ? (
                    <div className="space-y-2.5">
                      <div className={`grid gap-3 pt-1 ${gridColsClass}`}>
                        {[0, 1, 2, 3].map((skIdx) => (
                          <div
                            key={skIdx}
                            className={`w-full aspect-[2/3] rounded-xl bg-neutral-800/50 animate-pulse flex flex-col justify-end p-2.5 ${
 skIdx >= 2 && display.isCoverScreen ? 'hidden' : ''}`}
                          >
                            <div className="h-2.5 w-3/4 rounded bg-neutral-700/70 mx-auto" />
                          </div>
                        ))}
                      </div>
                      <p className="text-[11px] text-neutral-400 text-center">
                        جاري التحقق من وجود مواسم أو أجزاء مرتبطة...
                      </p>
                    </div>
                  ) : (
                    <div className={`grid gap-3 pt-1 ${gridColsClass}`}>
                      {rawCombined.map((rel: any, idx: number) => (
                        <RelatedAnimeCard
                          key={`${rel.mal_id || rel.anilistId || idx}-${idx}`}
                          rel={rel}
                          onClick={() => {
                            const targetRelId = rel.mal_id
                              ? String(rel.mal_id)
                              : rel.anilistId
                              ? `al-${rel.anilistId}`
                              : rel.id
                              ? String(rel.id)
                              : '';
                            if (onAnimeClick && targetRelId) {
                              rememberAnimeSlugHint(targetRelId, {
                                title: getUnifiedWorkTitle(rel, rel.name),
                                anilistId: rel.anilistId,
                              });
                              onAnimeClick(targetRelId);
                            }
                          }}
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Combined Jikan & User Recommendations */}
            {(() => {
              const isRecsLoading = Boolean(loading || refreshingDetails || anime?.__isPreview || loadingSections);
              const combined = [
                ...recommendations.map(r => {
                  const isSource = String(r.animeId) === String(anime._id);
                  return {
                    title: isSource ? r.targetAnimeTitle : (r.animeTitle || 'أنمي'),
                    reason: r.reason,
                    id: isSource ? r.targetAnimeId : r.animeId,
                    anilistId: undefined as number | undefined,
                    trueId: r.id,
                    isUser: true,
                    posterUrl: isSource ? (r.targetAnimePosterUrl || null) : (r.animePosterUrl || null)
                  };
                }),
                ...(anime.jikanRecommendations || []).map((jr: any) => ({
                  title: getUnifiedWorkTitle(jr, String(jr.title || 'Anime')),
                  posterUrl: jr.posterUrl,
                  id: jr.id || (jr.anilistId ? `al-${jr.anilistId}` : ''),
                  anilistId: jr.anilistId,
                  trueId: null,
                  isUser: false,
                }))
              ];
              const blockedRelIds = new Set<string>();
              const blockedRelTitles = new Set<string>();
              const franchiseRootsSet = new Set<string>();
              const addTitleRoot = (t?: string | null) => {
                const norm = normalizeFranchiseTitle(t);
                if (norm) blockedRelTitles.add(norm);
                const root = extractFranchiseRoot(t);
                if (root) franchiseRootsSet.add(root);
              };
              if (anime._id) blockedRelIds.add(String(anime._id));
              if (anime.malId) blockedRelIds.add(String(anime.malId));
              if (anime.anilistId) {
                blockedRelIds.add(String(anime.anilistId));
                blockedRelIds.add(`al-${anime.anilistId}`);
              }
              addTitleRoot(anime.title);
              addTitleRoot(anime.englishTitle);
              addTitleRoot(anime.romajiTitle);
              for (const rel of anime.related || []) {
                if (rel?.mal_id) blockedRelIds.add(String(rel.mal_id));
                if (rel?.anilistId) {
                  blockedRelIds.add(String(rel.anilistId));
                  blockedRelIds.add(`al-${rel.anilistId}`);
                }
                if (rel?.id) blockedRelIds.add(String(rel.id));
                const rn1 = normalizeFranchiseTitle(rel?.name);
                const rn2 = normalizeFranchiseTitle(rel?.englishTitle);
                const rn3 = normalizeFranchiseTitle(rel?.romajiTitle);
                if (rn1) blockedRelTitles.add(rn1);
                if (rn2) blockedRelTitles.add(rn2);
                if (rn3) blockedRelTitles.add(rn3);
              }
              const franchiseRoots = Array.from(franchiseRootsSet);

              const seenIds = new Set<string>();
              const seenTitles = new Set<string>();
              const filteredRecs = combined.filter((item) => {
                const idKey = String(item.id || '').trim();
                const titleKey = normalizeRecTitle(item.title);
                if ((idKey && seenIds.has(idKey)) || (titleKey && seenTitles.has(titleKey))) {
                  return false;
                }
                if (!item.isUser && isFranchiseMatchInRec(item, blockedRelIds, blockedRelTitles, franchiseRoots)) {
                  return false;
                }
                if (idKey) seenIds.add(idKey);
                if (titleKey) seenTitles.add(titleKey);
                return true;
              });

              return (
                <div className="py-2 space-y-3">
                  <div className="flex justify-between items-center gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <h3 className="text-white font-black flex items-center gap-2 text-sm sm:text-base">
                        <Lightbulb size={16} className="text-[#FF1744]" /> أعمال مقترحة
                      </h3>
                      {isRecsLoading && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-400">
                          <Loader2 size={12} className="animate-spin text-[#FF1744]" />
                          <span>{filteredRecs.length === 0 ? 'جاري التحميل...' : 'تحديث...'}</span>
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (!user) return signIn();
                        setShowAddRecModal(true);
                      }}
                      className="text-xs text-[#FF1744] hover:text-rose-400 font-black px-2 py-1.5 transition flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      <Plus size={14} /> أضف توصية
                    </button>
                  </div>

                  {filteredRecs.length > 0 ? (
                    <div className="flex overflow-x-auto hide-scrollbar gap-3 pb-2 snap-x snap-mandatory">
                      {filteredRecs.map((rec, i) => (
                        <div
                          key={`${rec.id || rec.title}-${i}`}
                          onClick={() => {
                            const targetRecId = String(rec.id || (rec.anilistId ? `al-${rec.anilistId}` : '') || '').trim();
                            if (onAnimeClick && targetRecId) {
                              rememberAnimeSlugHint(targetRecId, { title: rec.title, anilistId: rec.anilistId });
                              onAnimeClick(targetRecId);
                            }
                          }}
                          className="snap-start theme-keep-dark w-28 sm:w-32 shrink-0 relative group cursor-pointer"
                        >
                          {rec.isUser && isMod && rec.trueId && (
                            <button onClick={(e) => { e.stopPropagation(); handleDeleteRec('', rec.trueId); }} className="absolute z-20 top-1 left-1 p-1.5 bg-red-600/80 rounded-md text-white opacity-0 group-hover:opacity-100 transition shadow">
                              <Trash2 size={12} />
                            </button>
                          )}
                          <div className="w-28 sm:w-32 aspect-[2/3] rounded-xl overflow-hidden bg-app-surface shadow-lg group-hover:border-[#FF1744] transition-colors relative">
                             {rec.posterUrl ? (
                               <ContainedArtwork
                                 src={rec.posterUrl}
                                 alt={rec.title}
                                 loading="lazy"
                                 className="w-full h-full"
                                 imgClassName="group-hover:scale-105 transition-transform duration-300"
                               />
                             ) : (
                               <div className="w-full h-full flex flex-col p-2 items-center justify-center bg-neutral-900">
                                 <Lightbulb size={24} className="text-[#FF1744] mb-2" />
                                 <span className="text-[9px] text-[#B0B0B0] text-center px-1 font-bold">توصية أنمي</span>
                               </div>
                             )}
                             {rec.isUser && (
                               <div className="absolute top-1 right-1 z-10 bg-green-600 text-white text-[9px] font-bold px-1.5 py-0.5 rounded">توصية عضو</div>
                             )}
                             <div
                               className="absolute inset-x-0 bottom-0 z-10 pt-5 pb-1.5 px-1.5 bg-gradient-to-t from-black/90 via-black/50 to-transparent text-center"
                               style={{ textShadow: '0 2px 6px rgba(0,0,0,0.98), 0 0 3px rgba(0,0,0,0.95)' }}
                             >
                               <h4 className="text-[11px] font-bold text-white group-hover:text-[#FF1744] transition-colors line-clamp-2 leading-snug">{rec.title}</h4>
                             </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : isRecsLoading ? (
                    <div className="flex overflow-x-auto hide-scrollbar gap-3 pb-2">
                      {[0, 1, 2, 3, 4].map((skIdx) => (
                        <div
                          key={skIdx}
                          className="w-28 sm:w-32 aspect-[2/3] shrink-0 rounded-xl bg-neutral-800/50 animate-pulse"
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="text-center py-8 text-neutral-500 font-bold text-xs">
                      لا توجد توصيات حتى الآن. كن أول من يضيف توصية!
                    </div>
                  )}
                </div>
              );
            })()}

          </motion.div>
        )}

        {activeTab === 'characters' && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
            {loadingCharacters && (!anime.characters || anime.characters.length === 0) ? (
              <div className="flex flex-col items-center justify-center py-12 gap-2">
                <Loader2 className="animate-spin text-[#FF1744]" size={22} />
                <p className="text-xs text-neutral-400 font-bold">جاري تحميل الشخصيات...</p>
              </div>
            ) : anime.characters && anime.characters.length > 0 ? (
              <div className="space-y-3">
                {anime.isDubbed && (
                  <p className="text-[11px] font-bold text-amber-400 pb-2 border-b border-white/10">
                    ملاحظة: بيانات الشخصيات ومؤدي الأصوات المعروضة تعود للنسخة اليابانية الأصلية من العمل.
                  </p>
                )}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-0">
                  {anime.characters.slice(0, visibleCharactersLimit).map((char: any, idx: number) => (
                    <button
                      key={`${char.id}-${idx}`}
                      type="button"
                      onClick={() =>
                        onNavigate?.('character_details', {
                          character: {
                            ...char,
                            anime: {
                              id: anime._id || anime.malId,
                              title: getUnifiedWorkTitle(anime),
                              posterUrl: anime.posterUrl || anime.thumbnailUrl,
                              rating: anime.rating,
                              type: anime.type,
                              year: anime.releaseYear || anime.year || null,
                            },
                          },
                        })
                      }
                      className="cv-row py-2.5 border-b border-white/10 hover:bg-white/[0.03] flex justify-between items-stretch min-h-16 relative group transition-colors cursor-pointer text-right w-full"
                    >
                      <div className="flex gap-2.5 w-1/2 overflow-hidden">
                         <ContainedArtwork
                           src={char.imageUrl || FALLBACK_POSTER_DATA_URL}
                           alt={char.name}
                           loading="lazy"
                           className="w-12 h-16 rounded-lg shrink-0"
                         />
                         <div className="flex flex-col py-1 justify-between min-w-0 pr-0.5">
                            <h4 className="text-[11px] md:text-xs font-bold text-white group-hover:text-[#FF1744] transition-colors truncate">{char.name}</h4>
                            <span className="text-[10px] text-[#FF1744] font-bold">{char.role}</span>
                         </div>
                      </div>
                      {char.voiceActor && (
                        <div className="flex gap-2.5 w-1/2 justify-end text-left pl-0.5 overflow-hidden">
                           <div className="flex flex-col py-1 justify-between items-end min-w-0">
                              <h4 className="text-[11px] md:text-xs font-bold text-neutral-200 truncate w-full text-left">{char.voiceActor.name}</h4>
                              <span className="text-[9px] text-neutral-500 font-bold">مؤدي ياباني</span>
                           </div>
                           <ContainedArtwork
                             src={char.voiceActor.imageUrl || FALLBACK_POSTER_DATA_URL}
                             alt={char.voiceActor.name}
                             loading="lazy"
                             className="w-12 h-16 rounded-lg shrink-0"
                           />
                        </div>
                      )}
                    </button>
                  ))}
                </div>
                {anime.characters.length > visibleCharactersLimit && (
                  <div className="flex items-center justify-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setVisibleCharactersLimit((prev) => prev + 30)}
                      className="min-h-[40px] px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] text-xs font-black text-white transition cursor-pointer"
                    >
                      عرض المزيد (+{Math.min(30, anime.characters.length - visibleCharactersLimit)})
                    </button>
                    {anime.characters.length - visibleCharactersLimit > 30 && (
                      <button
                        type="button"
                        onClick={() => setVisibleCharactersLimit(anime.characters.length)}
                        className="min-h-[40px] px-4 rounded-xl bg-[#FF1744]/15 hover:bg-[#FF1744]/25 text-xs font-black text-[#FF1744] transition cursor-pointer"
                      >
                        عرض الكل ({anime.characters.length})
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="text-center py-8 text-neutral-500 text-xs font-bold">لا توجد تفاصيل عن الشخصيات حالياً.</div>
            )}
          </motion.div>
        )}

        {activeTab === 'episodes' && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-3">
             {activeSeasonEpisodes && activeSeasonEpisodes.length > 0 ? (() => {
               const fillerCount = activeSeasonEpisodes.reduce((acc: number, ep: any, origIdx: number) => {
                 const epIdx = normalizeEpisodeNum(ep?.num, origIdx + 1, ep?.title);
                 return acc + (fillerMap[Math.floor(epIdx)]?.filler ? 1 : 0);
               }, 0);
               return (
               <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                 {activeSeasonEpisodes.length > 6 && (
                   <input
                     type="text"
                     value={episodeFilterQuery}
                     onChange={(e) => setEpisodeFilterQuery(e.target.value)}
                     placeholder="ابحث برقم الحلقة..."
                     className="flex-1 min-h-[44px] bg-app-surface border border-neutral-800 rounded-xl px-3.5 py-2 text-xs font-bold text-white placeholder-neutral-500 focus:outline-none focus:border-[#FF1744] transition text-right"
                   />
                 )}
                 <div className="flex items-center gap-2 flex-wrap sm:mr-auto">
                   {fillerCount > 0 && (
                     <button
                       type="button"
                       onClick={() => setHideFillers((v) => !v)}
                       className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-black transition shrink-0 cursor-pointer whitespace-nowrap border ${
                         hideFillers
                           ? 'bg-amber-500/20 border-amber-400/50 text-amber-300'
                           : 'bg-app-surface border-neutral-800 text-neutral-300 hover:bg-neutral-800'
                       }`}
                     >
                       {hideFillers ? `إظهار الفيلر (${fillerCount})` : `إخفاء الفيلر (${fillerCount})`}
                     </button>
                   )}
                   {activeSeasonEpisodes.length > 6 && (
                     <button
                       type="button"
                       onClick={() => setEpisodeSortDesc(!episodeSortDesc)}
                       className="min-h-[44px] px-3.5 py-2 rounded-xl bg-app-surface hover:bg-neutral-800 text-xs font-black text-neutral-300 transition shrink-0 cursor-pointer whitespace-nowrap"
                     >
                       {episodeSortDesc ? 'الأحدث أولاً ↓' : 'الأقدم أولاً ↑'}
                     </button>
                   )}
                   <button
                     type="button"
                     onClick={() => setShowBatchDownloadModal(true)}
                     className="min-h-[44px] px-4 py-2 rounded-xl bg-[#FF1744] hover:bg-red-600 text-white text-xs font-black flex items-center justify-center gap-1.5 transition shrink-0 cursor-pointer whitespace-nowrap shadow-md shadow-red-600/20"
                   >
                     <Download size={15} />
                     <span>تنزيل عدة حلقات</span>
                   </button>
                 </div>
               </div>
               );
             })() : null}
             {activeSeasonEpisodes && activeSeasonEpisodes.length > 0 ? (() => {
               const indexed = activeSeasonEpisodes.map((ep: any, origIdx: number) => ({
                 ep,
                 origFallback: origIdx + 1,
               }));
               let list = indexed;
               if (hideFillers) {
                 list = list.filter(({ ep, origFallback }) => {
                   const epIdx = normalizeEpisodeNum(ep?.num, origFallback, ep?.title);
                   return !fillerMap[Math.floor(epIdx)]?.filler;
                 });
               }
               const trimmedQuery = episodeFilterQuery.trim().toLowerCase();
               if (trimmedQuery) {
                 list = list.filter(
                   ({ ep }) =>
                     String(ep.num || '').toLowerCase().includes(trimmedQuery) ||
                     String(ep.title || '').toLowerCase().includes(trimmedQuery),
                 );
               }
               if (episodeSortDesc) {
                 list = [...list].reverse();
               }

               const { visibleList, chunkTabs } = (() => {
                 if (trimmedQuery) {
                   return { visibleList: list, chunkTabs: [] as { key: string; label: string; items: typeof list }[] };
                 }
                 const bucketsMap = new Map<number, { items: typeof list; maxInt: number }>();
                 for (const item of list) {
                   const epNum = normalizeEpisodeNum(item.ep?.num, item.origFallback, item.ep?.title);
                   const intNum = Math.max(1, Math.floor(epNum));
                   const bucketIdx = Math.floor((intNum - 1) / EPISODES_CHUNK_SIZE);
                   let bucket = bucketsMap.get(bucketIdx);
                   if (!bucket) {
                     bucket = { items: [], maxInt: intNum };
                     bucketsMap.set(bucketIdx, bucket);
                   }
                   bucket.items.push(item);
                   if (intNum > bucket.maxInt) bucket.maxInt = intNum;
                 }
                 const sortedBucketEntries = Array.from(bucketsMap.entries()).sort((a, b) =>
                   episodeSortDesc ? b[0] - a[0] : a[0] - b[0],
                 );
                 const highestBucketIdx =
                   sortedBucketEntries.length > 0
                     ? Math.max(...sortedBucketEntries.map(([idx]) => idx))
                     : 0;

                 if (sortedBucketEntries.length === 1 && list.length > EPISODES_CHUNK_SIZE) {
                   const totalSubChunks = Math.ceil(list.length / EPISODES_CHUNK_SIZE);
                   const tabs = Array.from({ length: totalSubChunks }).map((_, idx) => {
                     const start = idx * EPISODES_CHUNK_SIZE;
                     const sliceItems = list.slice(start, start + EPISODES_CHUNK_SIZE);
                     const firstNum = normalizeEpisodeNum(
                       sliceItems[0]?.ep?.num,
                       sliceItems[0]?.origFallback || start + 1,
                       sliceItems[0]?.ep?.title,
                     );
                     const lastItem = sliceItems[sliceItems.length - 1];
                     const lastNum = normalizeEpisodeNum(
                       lastItem?.ep?.num,
                       lastItem?.origFallback || start + sliceItems.length,
                       lastItem?.ep?.title,
                     );
                     return {
                       key: `sub-${idx}`,
                       label: `${firstNum} - ${lastNum}`,
                       items: sliceItems,
                     };
                   });
                   const safeIdx = Math.min(episodePageIdx, Math.max(0, tabs.length - 1));
                   return { visibleList: tabs[safeIdx]?.items || list, chunkTabs: tabs };
                 }

                 if (sortedBucketEntries.length <= 1) {
                   return { visibleList: list, chunkTabs: [] as { key: string; label: string; items: typeof list }[] };
                 }

                 const tabs = sortedBucketEntries.map(([bucketIdx, bucket]) => {
                   const rangeStart = bucketIdx * EPISODES_CHUNK_SIZE + 1;
                   const rangeEnd =
                     bucketIdx === highestBucketIdx
                       ? Math.max(rangeStart, bucket.maxInt)
                       : (bucketIdx + 1) * EPISODES_CHUNK_SIZE;
                   return {
                     key: `bucket-${bucketIdx}`,
                     label: `${rangeStart} - ${rangeEnd}`,
                     items: bucket.items,
                   };
                 });
                 const safeIdx = Math.min(episodePageIdx, Math.max(0, tabs.length - 1));
                 return { visibleList: tabs[safeIdx]?.items || list, chunkTabs: tabs };
               })();
               const safePageIdx = Math.min(episodePageIdx, Math.max(0, chunkTabs.length - 1));

               return (
                 <>
                   {chunkTabs.length > 1 && (
                     <div className="flex items-center gap-2 overflow-x-auto pb-1.5 no-scrollbar">
                       {chunkTabs.map((tab, chunkIdx) => {
                         const isActiveChunk = chunkIdx === safePageIdx;
                         return (
                           <button
                             key={tab.key}
                             type="button"
                             onClick={() => setEpisodePageIdx(chunkIdx)}
                             className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-black shrink-0 transition cursor-pointer whitespace-nowrap tabular-nums ${
                               isActiveChunk
                                 ? 'bg-[#FF1744] border-[#FF1744] text-white shadow-md shadow-red-600/20' : 'bg-app-surface border-neutral-800 text-neutral-300 hover:border-neutral-600 hover:text-white'}`}
                           >
                             <span dir="ltr">{tab.label}</span>
                           </button>
                         );
                       })}
                     </div>
                   )}
                   <div className={`grid gap-3 ${display.isCoverScreen ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'}`}>
                     {visibleList.map(({ ep, origFallback }, idx) => {
                       const epIdx = normalizeEpisodeNum(ep.num, origFallback, ep.title);
                       const isWatched = isEpisodeWatched(epIdx);
                       const epFlags = fillerMap[Math.floor(epIdx)];
                       return (
                         <div
                           key={`${ep.id}-${origFallback}-${idx}`}
                           onClick={() => handleEnterEpisode(ep, origFallback)}
                           className={`cv-row w-full bg-app-surface ${isWatched ? 'border-green-500/35' : epFlags?.filler ? 'border-amber-500/30' : 'border-neutral-800 hover:border-neutral-700'} rounded-xl ${display.isCoverScreen ? 'p-3' : 'p-4'} flex justify-between items-center gap-2 transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.99] group shadow-md cursor-pointer relative overflow-hidden`}
                         >
                           {/* Left Side: Title & Info aligned appropriately */}
                           <div className="flex flex-col text-right dir-rtl min-w-0 pr-1">
                             <div className="flex items-center gap-2 flex-wrap">
                               <h4 className="font-bold text-white text-sm group-hover:text-red-500 transition line-clamp-1">
                                 {ep.title || `الحلقة ${epIdx}`}
                               </h4>
                               {epFlags?.filler && (
                                 <span className="text-[9px] font-black bg-amber-500/15 text-amber-300 border border-amber-500/30 px-1.5 py-0.5 rounded-md shrink-0">
                                   فيلر
                                 </span>
                               )}
                               {!epFlags?.filler && epFlags?.recap && (
                                 <span className="text-[9px] font-black bg-sky-500/15 text-sky-300 border border-sky-500/30 px-1.5 py-0.5 rounded-md shrink-0">
                                   ملخص
                                 </span>
                               )}
                               {isWatched && (
                                 <span className="text-[9px] font-black bg-green-500/15 text-green-400 border-green-500/30 px-1.5 py-0.5 rounded-md shrink-0">
                                   تمت المشاهدة
                                 </span>
                               )}
                             </div>
                             <span className="text-[10px] text-neutral-400 mt-0.5 truncate">
                               {anime.seasonsList && anime.seasonsList.length > 1 ? `الموسم ${selectedSeasonNum} • ` : ''}رقم الحلقة {epIdx} مترجمة للعربية
                             </span>
                           </div>

                           {/* Right Side: Episode marking toggle (Opposite edge checkbox layout) */}
                           <button
                             onClick={(e) => {
                               e.stopPropagation();
                               handleToggleWatchedEpisode(epIdx, e);
                             }}
                             className={`min-w-[42px] min-h-[42px] flex items-center justify-center shrink-0 rounded-xl transition-all cursor-pointer ${
                               isWatched
                                 ? 'bg-green-500/20 text-green-500 border-green-500/30' : 'bg-neutral-800 text-neutral-400 border-neutral-700 hover:border-neutral-500 hover:text-white'} z-10 active:scale-95`}
                             title={isWatched ? "إلغاء تحديد المشاهدة" : "تحديد كمشاهدة"}
                           >
                             {isWatched ? (
                               <CheckSquare size={18} />
                             ) : (
                               <div className="w-[18px] h-[18px] border-2 border-neutral-500 rounded transition group-hover:border-neutral-400" />
                             )}
                           </button>
                         </div>
                       );
                     })}
                   </div>
                 </>
               );
             })() : (refreshingDetails || anime.__isPreview) ? (
               <div className={`grid gap-3 ${display.isCoverScreen ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'}`}>
                 {[...Array(6)].map((_, idx) => (
                   <div key={idx} className="h-16 rounded-xl bg-app-surface animate-pulse" />
                 ))}
               </div>
             ) : (() => {
               const openedFromRecentEmpty = Boolean(getAnimeSlugHint(String(id))?.fromRecent);
               const showUpcomingNotice = anime.status === 'قادم' && !openedFromRecentEmpty;
               return (
                 <div className="text-center py-10 text-sm font-bold text-neutral-400 bg-app-surface rounded-2xl space-y-1.5 p-4">
                   <p className="text-white font-black">
                     {showUpcomingNotice
                       ? `هذا الأنمي قادم في ${anime.season || 'الموسم القادم'} ولم يبدأ عرضه بعد!`
                       : openedFromRecentEmpty && anime.status === 'قادم'
                       ? 'جاري مزامنة الحلقة الجديدة من المصادر حالياً'
                       : 'لا توجد حلقات متاحة حالياً'}
                   </p>
                   {showUpcomingNotice && (
                     <p className="text-xs text-neutral-400">
                       أضفه إلى قائمة «أنوي مشاهدته» ليصلك تنبيه فور نزول الحلقة الأولى.
                     </p>
                   )}
                 </div>
               );
             })()}
          </motion.div>
        )}

        {activeTab === 'photos' && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-4 pb-28">
            {loadingPictures ? (
              <div className="flex flex-col items-center justify-center py-20 gap-2">
                <Loader2 className="animate-spin text-[#FF1744]" size={20} />
                <p className="text-xs text-neutral-500 font-bold">جاري تحميل البوم الصور...</p>
              </div>
            ) : pictures.length === 0 ? (
              <div className="text-center py-10 text-xs font-bold text-neutral-500 bg-app-surface rounded-2xl">
                لا توجد صور متوفرة لهذا الأنمي حالياً.
              </div>
            ) : (
              <div className={`grid gap-3 ${display.isCoverScreen ? 'grid-cols-1' : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4'}`}>
                {pictures.map((picUrl, idx) => (
                  <motion.div
                    key={idx}
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => setSelectedPhoto(picUrl)}
                    className="cv-auto aspect-[4/3] bg-neutral-900 rounded-xl overflow-hidden shadow-md cursor-pointer relative group"
                  >
                    <ContainedArtwork
                      src={picUrl}
                      alt={`anime-picture-${idx}`}
                      loading="lazy"
                      className="w-full h-full"
                      imgClassName="group-hover:brightness-110 transition duration-300"
                    />
                    <div className="absolute inset-0 z-10 bg-black/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
                      <span className="bg-black/70 backdrop-blur text-[10px] text-white px-2.5 py-1 rounded-full font-bold">توسيع الصورة 🔍</span>
                    </div>
                  </motion.div>
                ))}
              </div>
            )}
          </motion.div>
        )}

      </div>

      <ViewportPortal>
      <AnimatePresence>
        {selectedPhoto && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSelectedPhoto(null)}
            style={{
              height: 'var(--vv-height, 100dvh)',
              paddingTop: 'calc(var(--safe-top, 0px) + 1rem)',
              paddingBottom: 'calc(var(--safe-bottom, 0px) + 1rem)',
            }}
            className="theme-keep-dark fixed inset-0 z-[120] bg-black/95 backdrop-blur-md flex flex-col items-center justify-center p-4"
          >
            <div 
              onClick={(e) => e.stopPropagation()} 
              className="relative max-w-3xl w-full flex flex-col items-center gap-3 bg-transparent animate-fadeIn text-right"
              dir="rtl"
            >
              <div className="w-full flex items-center justify-between gap-3 px-1">
                <span className="text-xs sm:text-sm font-bold text-neutral-200 truncate">
                  {animeDisplayTitle || anime.title}
                </span>
                <button 
                  type="button"
                  onClick={() => setSelectedPhoto(null)}
                  aria-label="إغلاق"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-neutral-900 text-neutral-300 hover:text-white hover:bg-red-500/10 hover:border-red-500/20 transition cursor-pointer shrink-0 shadow-md"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="w-full max-h-[75vh] flex items-center justify-center rounded-2xl overflow-hidden bg-neutral-950/75 shadow-2xl relative select-none p-1">
                <img 
                  src={selectedPhoto} 
                  alt="Magnified Anime" 
                  className="max-h-[72vh] w-auto max-w-full rounded-xl object-contain pointer-events-none shadow-2xl"
                  referrerPolicy="no-referrer"
                />
              </div>

              <div className="flex flex-col items-center gap-2 w-full justify-center">
                <button
                  type="button"
                  onClick={() => handleDownloadImage(selectedPhoto)}
                  className="bg-[#FF1744] hover:bg-rose-600 active:scale-95 text-white font-black text-xs py-3 px-6 rounded-xl transition flex items-center justify-center gap-2 shadow-[0_4px_16px_rgba(255,23,68,0.45)] cursor-pointer select-none"
                >
                  {downloadingPhoto ? (
                    <Loader2 size={15} className="animate-spin text-white" />
                  ) : (
                    <Download size={15} />
                  )}
                  <span>تنزيل الصورة بأقصى دقة جودة</span>
                </button>
                {photoDownloadFeedback && (
                  <p
                    className={`text-xs font-bold px-3 py-1.5 rounded-lg ${
                      photoDownloadFeedback.includes('تعذر')
                        ? 'bg-rose-500/20 text-rose-300'
                        : 'bg-emerald-500/20 text-emerald-300'
                    }`}
                  >
                    {photoDownloadFeedback}
                  </p>
                )}
              </div>
            </div>
          </motion.div>
        )}

        {showAddRecModal && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowAddRecModal(false)}
            style={{
              height: 'var(--vv-height, 100dvh)',
              paddingTop: 'calc(var(--safe-top, 0px) + 1rem)',
              paddingBottom: 'calc(var(--safe-bottom, 0px) + 1rem)',
            }}
            className="fixed inset-0 z-[100] bg-black/90 backdrop-blur flex items-center justify-center p-4"
          >
            <motion.div 
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-app-surface rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[88vh]"
            >
              <div className="flex justify-between items-center p-4 border-b border-neutral-800 shrink-0">
                <h3 className="font-black text-white text-base">إضافة توصية</h3>
                <button 
                  type="button"
                  onClick={() => setShowAddRecModal(false)}
                  className="w-8 h-8 flex items-center justify-center rounded-full bg-neutral-800 text-neutral-400 hover:text-white hover:bg-[#FF1744] transition cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
              <form onSubmit={handleAddRec} className="p-4 space-y-4 overflow-y-auto flex-1">
                <div className="bg-app-surface rounded-xl p-2.5 flex items-center gap-2.5">
                  {anime.posterUrl && (
                    <ContainedArtwork
                      src={anime.posterUrl}
                      alt={anime.title}
                      className="w-9 h-12 rounded-lg shrink-0"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <span className="text-[10px] text-neutral-400 font-bold block">توصية لمحبي هذا الأنمي:</span>
                    <p className="text-xs font-black text-white truncate">{anime.title}</p>
                  </div>
                </div>

                <div>
                  <label className="text-xs text-neutral-400 font-bold mb-1.5 block">ابحث عن الأنمي المشابه الذي تقترحه</label>
                  {!selectedRecAnime ? (
                    <div className="space-y-2">
                      <div className="relative">
                        <div className="absolute inset-y-0 right-3 flex items-center pointer-events-none">
                          {searchingRecs ? <Loader2 size={16} className="text-[#FF1744] animate-spin" /> : <Search size={16} className="text-neutral-500" />}
                        </div>
                        <input 
                          type="text" 
                          value={recSearchQuery}
                          onChange={e => setRecSearchQuery(e.target.value)}
                          placeholder="اكتب اسم الأنمي بالعربية أو الإنجليزية..."
                          className="w-full bg-app-surface border border-neutral-700 rounded-xl pr-10 pl-8 py-2.5 text-white text-xs font-bold focus:border-[#FF1744] outline-none transition"
                        />
                        {recSearchQuery && (
                          <button
                            type="button"
                            onClick={() => {
                              setRecSearchQuery('');
                              setRecSearchResults([]);
                            }}
                            className="absolute inset-y-0 left-2.5 flex items-center text-neutral-500 hover:text-white"
                          >
                            <X size={14} />
                          </button>
                        )}
                      </div>

                      {recSearchQuery.trim().length >= 2 && (
                        <div className="bg-app-surface rounded-xl max-h-56 overflow-y-auto overscroll-contain divide-y divide-neutral-800/60 shadow-inner">
                          {searchingRecs && recSearchResults.length === 0 ? (
                            <div className="flex items-center justify-center gap-2 py-6 text-xs text-neutral-400 font-bold">
                              <Loader2 size={15} className="animate-spin text-[#FF1744]" />
                              <span>جاري البحث عن الأنمي...</span>
                            </div>
                          ) : recSearchResults.length > 0 ? (
                            recSearchResults.map((res, sIdx) => {
                              const resId = res._id || res.id;
                              const alreadyAdded = isAnimeAlreadyRecommended(resId, res.title);
                              return (
                                <button
                                  type="button"
                                  disabled={alreadyAdded}
                                  key={`${res._id || ''}-${sIdx}`}
                                  onClick={() => {
                                    if (alreadyAdded) return;
                                    setSelectedRecAnime(res);
                                    setRecSearchResults([]);
                                    setRecSearchQuery(res.title);
                                  }}
                                  className={`w-full flex items-center gap-3 p-2.5 transition text-right ${
                                    alreadyAdded
                                      ? 'opacity-50 cursor-not-allowed bg-neutral-900/50'
                                      : 'hover:bg-neutral-800/80 active:bg-neutral-800 cursor-pointer'
                                  }`}
                                >
                                  <ContainedArtwork
                                    src={res.posterUrl}
                                    alt={res.title}
                                    className="w-9 h-12 rounded-lg shrink-0"
                                  />
                                  <div className="min-w-0 flex-1">
                                    <p className="text-xs font-bold text-white line-clamp-1">{res.title}</p>
                                    <div className="flex items-center gap-2 mt-0.5">
                                      {alreadyAdded ? (
                                        <span className="text-[10px] text-amber-400 font-bold">موصى به بالفعل</span>
                                      ) : res.status ? (
                                        <span className="text-[10px] text-neutral-400 font-semibold">{res.status}</span>
                                      ) : null}
                                    </div>
                                  </div>
                                </button>
                              );
                            })
                          ) : !searchingRecs ? (
                            <div className="py-5 text-center text-xs text-neutral-500 font-bold">
                              لم يتم العثور على نتائج مطابقة
                            </div>
                          ) : null}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center justify-between bg-app-surface rounded-xl p-2.5 shrink-0">
                      <div className="flex items-center gap-3 min-w-0">
                         <ContainedArtwork src={selectedRecAnime.posterUrl} alt={selectedRecAnime.title} className="w-10 h-14 rounded-lg shrink-0" />
                         <span className="text-xs font-bold text-white line-clamp-2">{selectedRecAnime.title}</span>
                      </div>
                      <button type="button" onClick={() => { setSelectedRecAnime(null); setRecSearchQuery(''); }} className="p-2 text-neutral-400 hover:text-white transition shrink-0 cursor-pointer">
                        <X size={16} />
                      </button>
                    </div>
                  )}
                </div>
                <div>
                  <label className="text-xs text-neutral-400 font-bold mb-1.5 block">سبب التوصية</label>
                  <textarea 
                    value={recReason}
                    onChange={e => setRecReason(e.target.value)}
                    placeholder="لماذا تنصح بمشاهدة هذا الأنمي؟"
                    className="w-full bg-app-surface border border-neutral-700 rounded-xl px-3 py-2 text-white text-xs font-medium focus:border-[#FF1744] outline-none min-h-[80px]"
                    required
                  />
                </div>
                <button 
                  type="submit" 
                  disabled={submittingRec || !selectedRecAnime || !recReason.trim()}
                  className="w-full bg-[#FF1744] hover:bg-red-600 disabled:opacity-50 text-white font-black text-xs py-3 rounded-xl transition flex justify-center items-center cursor-pointer"
                >
                  {submittingRec ? <Loader2 size={16} className="animate-spin" /> : "إرسال التوصية"}
                </button>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      </ViewportPortal>

      <ViewportPortal>
      <AnimatePresence>
        {showListModal && user && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            style={{
              height: 'var(--vv-height, 100dvh)',
              paddingTop: 'calc(var(--safe-top, 0px) + 1rem)',
              paddingBottom: 'calc(var(--safe-bottom, 0px) + 1rem)',
            }}
            className="fixed inset-0 z-[100] bg-black/90 backdrop-blur flex items-center justify-center p-4"
          >
            <motion.div 
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="w-full max-w-sm bg-neutral-900 rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[85vh]"
            >
              <div className="flex justify-between items-center p-4 border-b border-white/5">
                <h3 className="font-black text-white text-md">إدارة القوائم والتصنيف</h3>
                <button 
                  onClick={() => setShowListModal(false)}
                  className="w-8 h-8 flex items-center justify-center rounded-full bg-neutral-800 text-neutral-400 hover:text-white hover:bg-neutral-700 transition"
                >
                  <X size={18} />
                </button>
              </div>
              
              <div className="p-4 overflow-y-auto hide-scrollbar space-y-6 flex-1">
                <div>
                    <h4 className="text-xs font-bold text-neutral-500 mb-3 uppercase tracking-wider">القوائم الرئيسية</h4>
                    <div className="space-y-2">
                      {MAIN_LISTS.map(list => {
                         const isActive = userEntry?.status === list.id;
                         const isBlockedCompleted = list.id === 'completed' && isAnimeOngoingOrUpcoming;
                         const Icon = list.icon;
                         return (
                           <button 
                             key={list.id}
                             disabled={isBlockedCompleted}
                             onClick={() => {
                               if (isBlockedCompleted) return;
                               handleUpdateStatus(list.id);
                             }}
                             className={`w-full flex items-center justify-between p-3 rounded-xl transition-all duration-300 ${
                                isBlockedCompleted
                                  ? 'bg-[#121212]/60 border-neutral-800/60 opacity-50 cursor-not-allowed' : isActive
                                    ? 'bg-neutral-800 border-neutral-600 shadow-md ring-1 ring-white/10 cursor-pointer' : 'bg-app-surface border-neutral-800 hover:border-neutral-700 cursor-pointer'}`}
                           >
                              <div className="flex items-center gap-3">
                                <Icon size={18} className={isBlockedCompleted ? 'text-neutral-600' : list.color} />
                                <div className="flex flex-col items-start text-right">
                                  <span className={`text-sm font-bold ${isBlockedCompleted ? 'text-neutral-500' : isActive ? 'text-white' : 'text-neutral-300'}`}>{list.label}</span>
                                  {isBlockedCompleted && (
                                    <span className="text-[10px] font-bold text-amber-500/90 mt-0.5">
                                      غير متاح لأن الأنمي يعرض حالياً ولم يكتمل بعد
                                    </span>
                                  )}
                                </div>
                              </div>
                             {isActive && !isBlockedCompleted && <div className={`w-2 h-2 rounded-full ${list.color.replace('text-', 'bg-')} shadow-[0_0_10px_currentColor] ${list.color}`} />}
                           </button>
                         )
                      })}
                    </div>
                </div>
 
                <div>
                   <div className="flex justify-between items-center mb-3">
                      <h4 className="text-xs font-bold text-neutral-500 uppercase tracking-wider">القوائم المخصصة</h4>
                      <span className="text-[10px] text-neutral-400 font-bold bg-white/5 px-1.5 py-0.5 rounded">{customLists.length} قوائم</span>
                   </div>
                   
                   {customLists.length > 0 ? (
                     <div className="space-y-2 mb-4 max-h-[160px] overflow-y-auto hide-scrollbar pr-0.5">
                       {customLists.map(list => {
                          const isActive = userEntry?.customLists?.[list.id] === true;
                          const colorOpt = getCustomListColorOption(list.color);
                          return (
                            <button 
                              key={list.id}
                              onClick={() => handleToggleCustomList(list.id)}
                              className={`w-full flex items-center justify-between p-3 rounded-xl transition-all duration-300 cursor-pointer ${
                                 isActive ? colorOpt.inactiveClass : 'bg-app-surface border-neutral-800 hover:border-neutral-700'}`}
                            >
                              <span className="flex items-center gap-2.5 min-w-0">
                                <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${colorOpt.dotClass}`} />
                                <span className={`text-sm font-bold truncate ${isActive ? 'text-white' : 'text-neutral-300'}`}>{list.name}</span>
                              </span>
                              <div className={`w-5 h-5 rounded flex items-center justify-center transition-all shrink-0 ${isActive ? 'border-white/50 bg-white/15' : 'border-neutral-700'}`}>
                                 {isActive && <span className="text-white text-xs font-black">✓</span>}
                              </div>
                            </button>
                          )
                       })}
                     </div>
                   ) : (
                     <p className="text-[10px] text-neutral-500 text-center py-2 mb-3 bg-white/2 border border-dashed border-neutral-800 rounded-xl">لا توجد قوائم مخصصة بعد</p>
                   )}

                   {/* Quick custom list creator */}
                   <div className="pt-3 border-t border-neutral-800">
                      <h5 className="text-[10px] font-bold text-neutral-400 mb-2">إنشاء قائمة مخصصة جديدة وسريعة:</h5>
                      <form onSubmit={handleCreateAndToggleList} className="flex gap-2">
                        <input 
                          type="text"
                          value={newListName || ''}
                          onChange={(e) => setNewListName(e.target.value)}
                          placeholder="اكتب اسم القائمة..."
                          className="flex-1 text-xs bg-app-surface border border-neutral-800 rounded-xl px-3 py-2 text-white outline-none focus:border-red-500 transition-colors"
                          maxLength={25}
                        />
                        <button 
                          type="submit" 
                          disabled={creatingCustomList || !newListName.trim()}
                          className="px-3.5 py-2 bg-red-600 text-white text-xs font-black rounded-xl hover:bg-red-500 transition disabled:opacity-40"
                        >
                          {creatingCustomList ? '...' : 'إنشاء'}
                        </button>
                      </form>
                   </div>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}

        {showCelebration && celebrationDetails && (
          <motion.div 
            initial={{ opacity: 0 }} 
            animate={{ opacity: 1 }} 
            exit={{ opacity: 0 }}
            style={{
              height: 'var(--vv-height, 100dvh)',
              paddingTop: 'calc(var(--safe-top, 0px) + 1rem)',
              paddingBottom: 'calc(var(--safe-bottom, 0px) + 1rem)',
            }}
            className="theme-keep-dark fixed inset-0 bg-black/95 z-[150] flex items-center justify-center p-4 backdrop-blur-md"
          >
            <div className="bg-[#121212] w-full max-w-md rounded-3xl overflow-hidden shadow-[0_0_50px_rgba(234,179,8,0.15)] relative text-center text-white font-sans">
              <div className="absolute top-0 right-0 left-0 h-1.5 bg-gradient-to-r from-yellow-500 via-amber-400 to-orange-500" />
              
              <div className="p-8 space-y-6">
                <div className="flex justify-center">
                  <motion.div 
                    initial={{ scale: 0.5, rotate: -20 }}
                    animate={{ scale: 1, rotate: 0 }}
                    transition={{ type: "spring", stiffness: 200, damping: 15 }}
                    className="w-24 h-24 bg-gradient-to-tr from-yellow-500 to-amber-600 rounded-full flex items-center justify-center shadow-[0_0_30px_rgba(234,179,8,0.4)]"
                  >
                    <Trophy size={48} className="text-[#0a0a0c] -ml-0.5" />
                  </motion.div>
                </div>

                <div className="space-y-2">
                  <h3 className="text-2xl font-black text-transparent bg-gradient-to-r from-yellow-400 to-amber-200 bg-clip-text">تم اجتياز اختبار المشاهدة!</h3>
                  <p className="text-neutral-400 text-xs text-center leading-relaxed">لقد قمت بإثبات مشاهدة أنمي <span className="text-white font-bold">"{anime?.title}"</span> بنجاح وحصلت على جوائز المشاهد الحقيقية كاملة بعد اجتياز فحص منع الغش!</p>
                </div>

                <div className="grid grid-cols-2 gap-3 bg-white/5 p-4 rounded-2xl">
                  <div className="flex flex-col items-center p-3 bg-black/40 rounded-xl">
                    <span className="text-2xl font-black text-yellow-500">+{celebrationDetails.coins}</span>
                    <span className="text-[10px] text-neutral-400 font-bold mt-1">كوينز أوتاكو</span>
                  </div>
                  <div className="flex flex-col items-center p-3 bg-black/40 rounded-xl">
                    <span className="text-2xl font-black text-sky-400">+{celebrationDetails.xp}</span>
                    <span className="text-[10px] text-neutral-400 font-bold mt-1">خبرة (XP)</span>
                  </div>
                </div>

                <p className="text-[10px] text-yellow-500/80 bg-yellow-500/10 py-2.5 px-3 rounded-xl text-center leading-normal font-bold">
                   🚀 تمت إضافة الجوائز لرصيدك، وتم تصنيف الأنمي في قائمتك كـ "مكتمل" بنجاح!
                </p>

                <button 
                  onClick={() => {
                     setShowCelebration(false);
                     setCelebrationDetails(null);
                  }}
                  className="w-full py-3.5 bg-gradient-to-r from-yellow-500 to-amber-600 hover:from-yellow-400 hover:to-amber-500 text-black rounded-xl font-black text-xs transition duration-300 shadow-lg shadow-yellow-500/10 active:scale-95"
                >
                  استلام المكافآت والمتابعة
                </button>
              </div>
            </div>
          </motion.div>
        )}

        {showQuizModal && (
          <motion.div 
            initial={{ opacity: 0 }} 
            animate={{ opacity: 1 }} 
            exit={{ opacity: 0 }}
            style={{
              height: 'var(--vv-height, 100dvh)',
              paddingTop: 'calc(var(--safe-top, 0px) + 1rem)',
              paddingBottom: 'calc(var(--safe-bottom, 0px) + 1rem)',
            }}
            className="fixed inset-0 bg-black/90 z-[150] flex items-center justify-center p-4 backdrop-blur-sm"
          >
            <div className="bg-app-surface w-full max-w-md rounded-2xl overflow-hidden shadow-2xl relative">
              <div className="absolute top-0 right-0 left-0 h-1 bg-gradient-to-r from-red-500 to-orange-500 opacity-50" />
              <div className="p-4 border-b border-white/5 flex justify-between items-center bg-app-canvas">
                <h3 className="font-black text-white flex items-center gap-2"><ShieldCheck size={18} className="text-red-500" /> نظام منع الغش</h3>
                <button 
                  onClick={() => {
                    setShowQuizModal(false);
                    setPendingUpdate(null);
                  }}
                  className="p-1.5 hover:bg-white/10 rounded-lg text-neutral-400 transition"
                >
                  <X size={16} />
                </button>
              </div>
               <div className="p-6">
                 {quizLoading && (
                   <div className="flex flex-col items-center py-6">
                      <div className="w-10 h-10 border-4 border-red-500/20 border-t-red-500 rounded-full animate-spin mb-4" />
                      <p className="text-sm font-bold text-neutral-400">جاري تجهيز سؤال التحقق من مشاهدة الموسم {currentSeasonNumber}...</p>
                   </div>
                 )}
                 {quizError && !quizLoading && (
                   <div className="text-center py-4">
                     <p className="text-red-400 mb-4 font-bold text-sm">{quizError}</p>
                     <button onClick={fetchQuiz} className="bg-red-500/20 text-red-500 px-4 py-2 flex items-center justify-center gap-2 w-full rounded-lg font-bold hover:bg-red-500/30 transition cursor-pointer">
                       حاول بسؤال آخر
                     </button>
                   </div>
                 )}
                 {quizData && !quizLoading && (
                   <div className="space-y-4">
                      <div className="bg-red-500/10 rounded-xl p-4">
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <span className="text-[10px] text-red-400 font-bold bg-red-400/10 px-2 py-0.5 rounded">
                            إثبات مشاهدة {anime?.title} {currentSeasonNumber > 1 ? `(الموسم ${currentSeasonNumber})` : ''} بالكامل
                          </span>
                        </div>
                        <p className="text-sm leading-relaxed font-bold text-white">{String(quizData.question || '').replace(/<[^>]*>/g, '')}</p>
                      </div>
                      <div className="space-y-2">
                        {quizData.options.map((opt: string, idx: number) => (
                           <button 
                             key={idx}
                             onClick={() => {
                               if (idx === quizData.correct) {
                                  setShowQuizModal(false);
                                  
                                  const isCompletedTransition = (pendingUpdate?.status === 'completed' || pendingUpdate === null) && userEntry?.status !== 'completed';
                                  let rewardDetails = { coins: 50, xp: 250 };
                                  if (user && anime) {
                                     const baseEpsCount = anime.episodesCount || anime.episodes?.length || 0;
                                     rewardDetails = getAnimeRewards(baseEpsCount);
                                  }

                                  if (isCompletedTransition && user) {
                                     setCelebrationDetails(rewardDetails);
                                     setShowCelebration(true);
                                  }
                                  
                                  const extraXp = 0;
                                  const extraCoins = 0;
                                  
                                  if (pendingUpdate) {
                                    executeStatusUpdate({ ...pendingUpdate, extraXp, extraCoins });
                                  } else {
                                    executeStatusUpdate({ status: 'completed', extraXp, extraCoins });
                                  }
                                  setPendingUpdate(null);
                               } else {
                                 setQuizData(null);
                                 setQuizError('إجابة خاطئة! يبدو أنك لم تشاهد الأنمي جيداً.');
                               }
                             }}
                             className="w-full bg-app-surface hover:bg-red-500/20 hover:border-red-500/50 text-right p-3 rounded-xl transition text-sm font-bold text-neutral-300"
                           >
                             {opt}
                           </button>
                        ))}
                      </div>
                   </div>
                 )}
                 <div className="mt-4 pt-3 border-t border-white/5 text-center">
                   <button
                     type="button"
                     onClick={() => {
                       setShowQuizModal(false);
                       if (pendingUpdate) {
                         executeStatusUpdate({ ...pendingUpdate, extraXp: 0, extraCoins: 0, skipCompletionReward: true });
                       } else {
                         executeStatusUpdate({ status: 'completed', extraXp: 0, extraCoins: 0, skipCompletionReward: true });
                       }
                       setPendingUpdate(null);
                     }}
                     className="w-full py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-[11px] font-bold text-neutral-300 hover:text-white transition cursor-pointer"
                   >
                     شاهدته سابقاً / إضافة سريعة للقائمة بدون مكافأة
                   </button>
                 </div>
              </div>
            </div>
          </motion.div>
        )}
        {confirmDeleteRecId && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !deletingRec && setConfirmDeleteRecId(null)}
            style={{
              height: 'var(--vv-height, 100dvh)',
              paddingTop: 'calc(var(--safe-top, 0px) + 1rem)',
              paddingBottom: 'calc(var(--safe-bottom, 0px) + 1rem)',
            }}
            className="fixed inset-0 bg-black/85 z-[160] flex items-center justify-center p-4 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.92, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.92, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xs bg-app-surface rounded-2xl p-5 shadow-2xl text-right space-y-4"
            >
              <div className="flex items-center gap-2.5 text-red-400">
                <div className="w-9 h-9 rounded-xl bg-red-500/15 flex items-center justify-center shrink-0">
                  <Trash2 size={18} />
                </div>
                <h3 className="text-sm font-black text-white">حذف التوصية</h3>
              </div>
              <p className="text-xs text-neutral-300 leading-relaxed">
                هل أنت متأكد من رغبتك في حذف هذه التوصية نهائياً؟
              </p>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={deletingRec}
                  onClick={executeDeleteRec}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-xs font-black transition flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {deletingRec ? <Loader2 size={14} className="animate-spin" /> : 'حذف التوصية'}
                </button>
                <button
                  type="button"
                  disabled={deletingRec}
                  onClick={() => setConfirmDeleteRecId(null)}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 disabled:opacity-50 text-neutral-200 text-xs font-bold transition cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      </ViewportPortal>

      <ViewportPortal>
        <AnimatePresence>
          {recFeedback && (
            <motion.div
              initial={{ opacity: 0, y: -16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -16, scale: 0.96 }}
              style={{ top: 'calc(var(--safe-top, 0px) + 1rem)' }}
              className="fixed inset-x-4 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 z-[200] max-w-md mx-auto pointer-events-auto"
            >
              <div
                className={`flex items-center gap-2.5 px-4 py-3 rounded-2xl shadow-2xl backdrop-blur-md text-xs font-bold ${
                  recFeedback.type ==='success' ? 'bg-emerald-950/95 border-emerald-500/40 text-emerald-100' : 'bg-red-950/95 border-red-500/40 text-red-100'}`}
              >
                {recFeedback.type === 'success' ? (
                  <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                ) : (
                  <AlertCircle size={16} className="text-red-400 shrink-0" />
                )}
                <span className="flex-1 leading-relaxed">{recFeedback.message}</span>
                <button
                  type="button"
                  onClick={() => setRecFeedback(null)}
                  className="p-1 rounded-lg hover:bg-white/10 text-neutral-300 transition shrink-0 cursor-pointer"
                >
                  <X size={14} />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </ViewportPortal>
      {anime && activeSeasonEpisodes && activeSeasonEpisodes.length > 0 && (
        <BatchDownloadModal
          isOpen={showBatchDownloadModal}
          onClose={() => setShowBatchDownloadModal(false)}
          anime={{
            ...anime,
            title: animeDisplayTitle || anime.title,
            ...(resolvedRecentTitle ? { recentMatchedTitle: resolvedRecentTitle } : {}),
          }}
          episodes={activeSeasonEpisodes}
          seasonNumber={selectedSeasonNum}
          isEpisodeWatched={isEpisodeWatched}
          onStartDownloads={() => {
            if (onNavigate) {
              onNavigate('downloads');
            }
          }}
        />
      )}
    </motion.div>
    </PullToRefresh>
  );
}
