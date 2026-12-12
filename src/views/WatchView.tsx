import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import Hls from 'hls.js';
import {
  MessageSquare,
  Download,
  Server,
  Play,
  ListVideo,
  Tv,
  ThumbsUp,
  Trash2,
  Send,
  Loader2,
  Lock,
  Copy,
  Check,
  AlertCircle,
  ExternalLink,
  FolderDown,
  RefreshCw,
  X,
  ChevronRight,
  SlidersHorizontal,
  Maximize2,
  Minimize2
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { isStaffEmail } from '../services/moderationService';
import { recordEpisodeWatch } from '../services/gamificationService';
import { watchHistoryService } from '../services/listService';
import { db } from '../firebase';
import {
  collection,
  query,
  where,
  onSnapshot,
  addDoc,
  serverTimestamp,
  doc,
  updateDoc
} from 'firebase/firestore';
import { cleanTitleName } from '../data/storeItems';
import { resolveStoreItemById } from '../services/storeCatalogService';
import UserAvatarWithFrame from '../components/UserAvatarWithFrame';
import { clientCache } from '../utils/clientCache';
import { cloudCatalogService, isExtractableWatchUrlClient } from '../services/cloudCatalogService';
import {
  resolveApiUrl,
  resolveAbsoluteApiUrlForExternalIntent,
} from '../utils/apiUrl';
import { openDownloadManager, openExternalPlayer } from '../utils/externalNavigation';
import {
  resolveDownloadFolderLocation,
  saveBlobToStructuredDownloads,
} from '../utils/deviceDownloadStorage';
import { downloadManagerService } from '../services/downloadManagerService';
import { useDeviceDisplay } from '../hooks/useDeviceDisplay';
import { computeCutoutBarGeometry } from '../utils/viewportMetrics';
import { isDeadLegacyHostUrl, normalizeArabicHostName } from '../utils/arabicSourcesEdge';
import { REMOTE_ACTION_EVENT, type RemoteActionDetail } from '../utils/tvRemoteNavigation';
import {
  getAdaptiveNetworkProfile,
  normalizeHlsLevels,
  pickBestAdaptiveMp4SourceIndex,
  pickDowngradedMp4Source,
  selectHlsAutoLevelCap,
  type AdaptiveNetworkProfile,
  type HlsQualityLevelOption,
} from '../sources/adaptiveQuality';

interface WatchViewProps {
  onBack: () => void;
  episode?: any;
  anime?: any;
  onEpisodeSelect?: (ep: any) => void;
  onAnimeClick?: () => void;
  onOpenDownloads?: () => void;
}

export default function WatchView({ onBack, episode: initialEpisode, anime, onEpisodeSelect, onAnimeClick, onOpenDownloads }: WatchViewProps) {
  const [episode, setEpisode] = useState(initialEpisode);
  const [activeTab, setActiveTab] = useState<'servers' | 'episodes' | 'comments'>('servers');
  const [serverSubTab, setServerSubTab] = useState<'watch' | 'download'>('watch');
  const [servers, setServers] = useState<any[]>([]);
  const [activeServerUrl, setActiveServerUrl] = useState<string | null>(null);
  const [resolvedIframeUrl, setResolvedIframeUrl] = useState<string | null>(null);
  const [extractedStream, setExtractedStream] = useState<{
    url: string;
    type: 'direct' | 'hls';
    sources?: { file: string; label: string; type: string }[];
    subtitles?: { file: string; label?: string; lang?: string }[];
  } | null>(null);
  const [extractingStream, setExtractingStream] = useState(false);
  const [deadServerError, setDeadServerError] = useState(false);
  const [loadingServers, setLoadingServers] = useState(false);
  const [loadingBackupServers, setLoadingBackupServers] = useState(false);
  const [backupLoadedForEpKey, setBackupLoadedForEpKey] = useState<string | null>(null);
  const [copiedDownloadUrl, setCopiedDownloadUrl] = useState<string | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [launchingExternalPlayer, setLaunchingExternalPlayer] = useState(false);
  const [launchingExternalDownload, setLaunchingExternalDownload] = useState(false);
  const [qualityPickerMode, setQualityPickerMode] = useState<'play' | 'download' | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [isPlayerFullscreen, setIsPlayerFullscreen] = useState(false);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const isAnyFullscreenRef = React.useRef(false);
  const [hlsLevels, setHlsLevels] = useState<HlsQualityLevelOption[]>([]);
  const [selectedHlsLevel, setSelectedHlsLevel] = useState<number>(-1);
  const [activeAutoHeight, setActiveAutoHeight] = useState<number | null>(null);
  const [qualityMenuOpen, setQualityMenuOpen] = useState(false);
  const [networkProfile, setNetworkProfile] = useState<AdaptiveNetworkProfile>(() =>
    getAdaptiveNetworkProfile(),
  );
  const [downloadFeedback, setDownloadFeedback] = useState<{
    type: 'error' | 'success';
    text: string;
    actionUrl?: string;
    actionLabel?: string;
  } | null>(null);
  const activeBlobUrlRef = React.useRef<string | null>(null);
  const extractAbortRef = React.useRef<AbortController | null>(null);
  const failedServerUrlsRef = React.useRef<Set<string>>(new Set());
  const serversRef = React.useRef<any[]>([]);
  const activeEpisodeKeyRef = React.useRef<string>('');
  const manualServerSelectedRef = React.useRef<boolean>(false);
  const autoBackupEpRef = React.useRef<string>('');
  const backupInFlightEpRef = React.useRef<string>('');
  const warmTimerRef = React.useRef<number | null>(null);
  const playerContainerRef = React.useRef<HTMLDivElement | null>(null);
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const hlsInstanceRef = React.useRef<Hls | null>(null);
  const stallTimestampsRef = React.useRef<number[]>([]);
  const autoDowngradedUrlRef = React.useRef<string>('');
  const { user, userData, userRole } = useAuth();
  const display = useDeviceDisplay();
  const [confirmDeleteChatId, setConfirmDeleteChatId] = useState<string | null>(null);
  const MIN_COMMENT_LEVEL = 5;
  const userLevel = userData?.level || 1;
  const isMod = userRole === 'owner' || userRole === 'admin' || userRole === 'moderator' || isStaffEmail(user?.email);

  // Real-time Watchroom Live Chat States
  const [liveComments, setLiveComments] = useState<any[]>([]);
  const [newChatText, setNewChatText] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [episodeSearchQuery, setEpisodeSearchQuery] = useState('');
  const watchSeasonNum = Number(
    episode?.seasonNumber || anime?.activeSeason || anime?.seasonsList?.[0]?.seasonNumber || 1,
  );

  const currentSeasonEpisodes = React.useMemo(() => {
    if (Array.isArray(anime?.seasonsList) && anime.seasonsList.length > 0) {
      const found = anime.seasonsList.find((s: any) => Number(s.seasonNumber) === Number(watchSeasonNum));
      if (found && Array.isArray(found.episodes) && found.episodes.length > 0) {
        return found.episodes;
      }
    }
    return anime?.episodes || [];
  }, [anime, watchSeasonNum]);
  
  useEffect(() => {
    if (anime && episode) {
      const parseEpisodeNumber = (numVal: any, titleStr: string): number => {
        if (numVal !== undefined && numVal !== null && !isNaN(Number(numVal))) return Number(numVal);
        const text = String(numVal || titleStr || '');
        const match = text.match(/\d+/);
        if (match) {
          const parsed = parseInt(match[0], 10);
          if (!isNaN(parsed)) return parsed;
        }
        return 1;
      };
      const epNum = parseEpisodeNumber(episode?.num, episode?.title || '');

      // Save to user-scoped Continue Watching history immediately (works for guests & cloud users without leaking across accounts)
      if (anime?._id) {
        const totalEps = Number(anime?.episodesCount || anime?.episodes?.length || 0);
        const pct = totalEps > 0 ? Math.min(95, Math.max(15, Math.round((epNum / totalEps) * 100))) : 35;
        watchHistoryService.recordWatch(user?.id, {
          id: String(anime._id),
          title: anime.title || 'أنمي',
          posterUrl: anime.posterUrl || anime.thumbnailUrl || '',
          lastEpisode: String(epNum),
          progress: pct,
        });
      }

      if (user) {
        recordEpisodeWatch(user.id, anime, epNum).catch(console.error);
      }
    }

    let isCancelled = false;
    let watchdogTimer: number | null = null;

    // Fetch Servers with 3-tier cloud server intelligence (RAM/IDB -> Shared Cloud -> Live Scraper)
    if (episode) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      failedServerUrlsRef.current.clear();
      manualServerSelectedRef.current = false;
      setResolvedIframeUrl(null);
      setDeadServerError(false);
      setLoadingBackupServers(false);
      setBackupLoadedForEpKey(null);
      setActionNotice(null);

      const activeSeasonNumber = episode?.seasonNumber || watchSeasonNum || 1;
      const epScopeKey = `${anime?._id || 'unknown'}_s_${activeSeasonNumber}_ep_${episode?.num || episode?.id || '1'}`;
      activeEpisodeKeyRef.current = epScopeKey;
      autoBackupEpRef.current = '';
      backupInFlightEpRef.current = '';
      if (warmTimerRef.current !== null) {
        window.clearTimeout(warmTimerRef.current);
        warmTimerRef.current = null;
      }
      const serversCacheKey = `servers_v23_${epScopeKey}`;
      const cachedServers = clientCache.get<any[]>(serversCacheKey);
      const hasModernWatch = (arr: any[]) =>
        Array.isArray(arr) &&
        arr.some((s: any) => {
          if (!s || s.category === 'download' || !s.url) return false;
          if (isDeadLegacyHostUrl(String(s.url))) return false;
          const h = `${s.serverName || ''} ${s.url || ''}`.toLowerCase();
          return !h.includes('sibnet');
        });
      let initialized = false;
      let initializedWithModern = false;

      if (
        cachedServers &&
        Array.isArray(cachedServers) &&
        hasModernWatch(cachedServers)
      ) {
        const normalized = normalizeWatchServersList(cachedServers);
        initialized = true;
        initializedWithModern = true;
        serversRef.current = normalized;
        setServers(normalized);
        setLoadingServers(false);
        const firstWatch = normalized.find((s: any) => s.category !== 'download') || normalized[0];
        if (firstWatch?.url) handleServerSelect(firstWatch.url, false, normalized);
      } else {
        setLoadingServers(true);
        serversRef.current = [];
        setServers([]);
        setActiveServerUrl(null);
        setResolvedIframeUrl(null);
        setExtractedStream(null);
        setExtractingStream(false);
      }

      // Hard watchdog guaranteeing "جاري تحميل خيارات المشاهدة..." never stays stuck indefinitely
      watchdogTimer = window.setTimeout(() => {
        if (!isCancelled && activeEpisodeKeyRef.current === epScopeKey) {
          setLoadingServers(false);
        }
      }, 9000);

      const serverLookup = {
        url: episode.id || episode.link || '',
        animeId: anime?._id || anime?.malId,
        animeTitle: anime?.englishTitle || anime?.title,
        englishTitle: anime?.englishTitle || anime?.title,
        romajiTitle: anime?.romajiTitle,
        okanimeSlug: anime?.okanimeSlug,
        seasonNumber: activeSeasonNumber,
        episodeNum: episode?.num,
      };

      const applyResolvedServers = (rawList: any[]) => {
        if (isCancelled || !Array.isArray(rawList) || rawList.length === 0) return;
        const normalized = normalizeWatchServersList(rawList);
        const listHasModern = hasModernWatch(normalized);
        serversRef.current = normalized;
        setServers(normalized);
        setLoadingServers(false);
        if (listHasModern) {
          clientCache.set(serversCacheKey, normalized, 2 * 60 * 60 * 1000);
        }
        if (!manualServerSelectedRef.current && (!initialized || (!initializedWithModern && listHasModern))) {
          initialized = true;
          if (listHasModern) initializedWithModern = true;
          const firstWatch = normalized.find((s: any) => s.category !== 'download') || normalized[0];
          if (firstWatch?.url) handleServerSelect(firstWatch.url, false, normalized);
        }
      };

      void cloudCatalogService
        .getEpisodeServersWithCloud(serverLookup, {
          onData: (list) => {
            if (isCancelled) return;
            applyResolvedServers(list);
          },
        })
        .then((finalList) => {
          if (isCancelled) return;
          if (Array.isArray(finalList) && finalList.length > 0) {
            applyResolvedServers(finalList);
            const normalizedFinal = normalizeWatchServersList(finalList);
            const hasWatchServer = normalizedFinal.some(
              (s: any) => s && s.category !== 'download' && s.url && !isDeadLegacyHostUrl(String(s.url)),
            );
            if (!hasWatchServer && !manualServerSelectedRef.current && autoBackupEpRef.current !== epScopeKey) {
              autoBackupEpRef.current = epScopeKey;
              handleFetchBackupServers(true);
            }
          } else if (!initialized) {
            serversRef.current = [];
            setServers([]);
            setActiveServerUrl(null);
            if (autoBackupEpRef.current !== epScopeKey) {
              autoBackupEpRef.current = epScopeKey;
              handleFetchBackupServers(true);
            }
          }
        })
        .catch(console.error)
        .finally(() => {
          if (watchdogTimer !== null) {
            window.clearTimeout(watchdogTimer);
            watchdogTimer = null;
          }
          if (!isCancelled) setLoadingServers(false);
        });
    }

    return () => {
      isCancelled = true;
      if (watchdogTimer !== null) {
        window.clearTimeout(watchdogTimer);
      }
      if (warmTimerRef.current !== null) {
        window.clearTimeout(warmTimerRef.current);
        warmTimerRef.current = null;
      }
    };
  }, [anime?._id, anime?.malId, anime?.okanimeSlug, episode?.id, episode?.num, episode?.seasonNumber]);

  // Smart background prefetching for the next episode once current playback is ready
  useEffect(() => {
    if (!anime || !episode || loadingServers || !activeServerUrl || deadServerError) return;
    const episodesList = currentSeasonEpisodes;
    if (!Array.isArray(episodesList) || episodesList.length <= 1) return;

    const currentIdx = episodesList.findIndex(
      (ep: any) => ep.id === episode?.id || String(ep.num) === String(episode?.num),
    );
    if (currentIdx === -1) return;

    const isDescending =
      parseInt(episodesList[0]?.num || 0, 10) >
      parseInt(episodesList[episodesList.length - 1]?.num || 0, 10);
    const nextEp = isDescending
      ? currentIdx > 0
        ? episodesList[currentIdx - 1]
        : null
      : currentIdx < episodesList.length - 1
        ? episodesList[currentIdx + 1]
        : null;

    if (!nextEp) return;

    const timer = window.setTimeout(() => {
      void cloudCatalogService.prefetchEpisodeServers({
        url: nextEp.id || nextEp.link || '',
        animeId: anime?._id || anime?.malId,
        animeTitle: anime?.englishTitle || anime?.title,
        englishTitle: anime?.englishTitle || anime?.title,
        romajiTitle: anime?.romajiTitle,
        okanimeSlug: anime?.okanimeSlug,
        seasonNumber: nextEp?.seasonNumber || watchSeasonNum || 1,
        episodeNum: nextEp?.num,
      });
    }, 3500);

    return () => {
      window.clearTimeout(timer);
    };
  }, [anime, episode, currentSeasonEpisodes, watchSeasonNum, loadingServers, activeServerUrl, deadServerError]);

  // Read comments in real time for specific watch room
  useEffect(() => {
    if (!anime || !episode) return;
    
    setLiveComments([]); // reset
    
    const epCommentsId = `${anime._id}-ep-${episode.num}`;
    const q = query(
      collection(db, 'comments'),
      where('animeId', '==', epCommentsId)
    );
    
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const list = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
      // Sort chronologically on the client to circumvent custom index requirements
      list.sort((a: any, b: any) => {
        const timeA = a.createdAt?.seconds || 0;
        const timeB = b.createdAt?.seconds || 0;
        return timeA - timeB;
      });
      setLiveComments(list);
    }, (error) => {
      console.error("Real-time watchroom comments snapshot error", error);
    });
    
    return () => unsubscribe();
  }, [anime, episode]);

  // دالة تنظيف اسم السيرفر بدون أي أسماء مواقع خارجية أو أرقام مبهمة
  const getCleanServerMainName = (rawName: string, urlStr: string, idx: number): string => {
    const normalized = normalizeArabicHostName(rawName, urlStr);
    if (normalized && !/^\d+$/.test(normalized)) {
      return normalized;
    }
    return `مشغل ${idx + 1}`;
  };

  const isMultiQualityServer = (rawName?: string, urlStr?: string, rawQuality?: string): boolean => {
    if (String(rawQuality || '').toLowerCase() === 'multi') return true;
    const h = `${rawName || ''} ${urlStr || ''}`.toLowerCase();
    return (
      /\bvk\b/i.test(rawName || '') ||
      h.includes('vk video') ||
      h.includes('vk.com') ||
      h.includes('vkvideo') ||
      h.includes('ok.ru') ||
      h.includes('dailymotion') ||
      h.includes('videa') ||
      h.includes('megamax') ||
      h.includes('share4max')
    );
  };

  const getServerPriorityRank = (srv: any): number => {
    const n = String(srv?.serverName || '').toLowerCase();
    const u = String(srv?.url || '').toLowerCase();
    if (isDeadLegacyHostUrl(u)) return -100;
    if (n.includes('vk') || u.includes('vk.com') || u.includes('vkvideo')) return 130;
    if (n.includes('ok.ru') || u.includes('ok.ru')) return 122;
    if (n.includes('مشغل مباشر s1') || u.includes('anime4up-s1')) return 119;
    if (n.includes('dailymotion') || u.includes('dailymotion')) return 118;
    if (n.includes('مشغل مباشر s2') || u.includes('anime4up-s2')) return 117;
    if (n.includes('مشغل مباشر') || n.includes('مشغل سحابي') || u.includes('o4zpxow') || u.includes('nku67qv') || u.includes('4g.')) return 115;
    if (n.includes('videa') || u.includes('videa')) return 115;
    if (n.includes('megamax') || u.includes('megamax') || u.includes('share4max')) return 112;
    if (n.includes('mega') && !n.includes('megamax') && !u.includes('share4max')) return 100;
    if (n.includes('sendvid') || u.includes('sendvid')) return 95;
    if (n.includes('mp4upload') || u.includes('mp4upload')) return 90;
    if (n.includes('drive') || u.includes('drive.google')) return 85;
    if (n.includes('uqload') || u.includes('uqload')) return 15;
    if (n.includes('streamwish') || u.includes('asnwish') || u.includes('filemoon')) return 70;
    if (n.includes('dood') || u.includes('dood') || u.includes('d000d') || u.includes('playmogo')) return 60;
    if (n.includes('voe') || u.includes('voe.')) return 55;
    if (n.includes('vidmoly') || u.includes('vidmoly')) return 45;
    if (n.includes('sibnet') || u.includes('sibnet')) return 10;
    return 50;
  };

  const normalizeWatchServersList = (list: any[]): any[] => {
    const watches: any[] = [];
    const downloads: any[] = [];
    const seenMegaIds = new Set<string>();
    const seenUrls = new Set<string>();

    for (const s of list || []) {
      if (!s || !s.url) continue;
      const rawUrl = String(s.url).trim();
      if (!rawUrl || isDeadLegacyHostUrl(rawUrl)) continue;
      const cleanName = normalizeArabicHostName(String(s.serverName || ''), rawUrl);

      if (s.category === 'download') {
        const dlKey = `d:${rawUrl}`;
        if (seenUrls.has(dlKey)) continue;
        seenUrls.add(dlKey);
        downloads.push({ ...s, serverName: s.serverName === 'تحميل مباشر' ? 'تحميل مباشر' : cleanName });
        continue;
      }

      const megaMatch = rawUrl.match(/https?:\/\/[^/]*(?:megamax|share4max)[^/]*\/(?:iframe|e)\/([A-Za-z0-9_-]+)/i);
      if (megaMatch) {
        if (seenMegaIds.has(megaMatch[1])) continue;
        seenMegaIds.add(megaMatch[1]);
        const canonicalUrl = rawUrl.replace(/\/e\/([A-Za-z0-9_-]+)/i, '/iframe/$1');
        const megaWatchKey = `w:${canonicalUrl}`;
        if (seenUrls.has(megaWatchKey)) continue;
        seenUrls.add(megaWatchKey);
        watches.push({ ...s, serverName: cleanName, url: canonicalUrl, quality: 'multi' });
        continue;
      }

      const watchKey = `w:${rawUrl}`;
      if (seenUrls.has(watchKey)) continue;
      seenUrls.add(watchKey);
      const isMulti = isMultiQualityServer(cleanName, rawUrl, s.quality);
      watches.push({ ...s, serverName: cleanName, ...(isMulti ? { quality: 'multi' } : {}) });
    }

    watches.sort((a, b) => getServerPriorityRank(b) - getServerPriorityRank(a));
    return [...watches, ...downloads];
  };

  // دالة توحيد رمز الجودة ليكون متعدد أو FHD أو HD أو SD
  const getCleanQualityLabel = (q?: string, isMulti?: boolean): 'متعدد' | 'FHD' | 'HD' | 'SD' => {
    const lower = String(q || '').toLowerCase();
    if (isMulti || lower === 'multi') return 'متعدد';
    if (lower.includes('1080') || lower.includes('fhd')) return 'FHD';
    if (lower.includes('480') || lower.includes('360') || lower.includes('sd')) return 'SD';
    return 'HD';
  };

  // حظر صامت للنوافذ المنبثقة والإعلانات غير المرغوبة
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const originalOpen = window.open;
    const AD_BLOCK_KEYWORDS = [
      'pop', 'adserver', 'ads.', '/ads', 'click', 'traffic', 'bet', 'casino',
      'bonus', 'cash', 'doubleclick', 'googlesyndication', 'propeller', 'exoclick',
      'adsterra', 'monetag', 'hilltopads', 'juicyads', 'onclick', 'acscdn',
      'adtng', 'cuty.io', 'ouo.io', 'exe.io', 'clk.sh', 'linkvertise', 'shorte.st',
      'adf.ly', 'bc.vc', 'shrink', 'redirect', 'tracker', 'telemetry'
    ];

    window.open = function(url?: string | URL, target?: string, features?: string) {
      const urlStr = String(url || '').toLowerCase();
      if (!urlStr || urlStr === 'about:blank' || AD_BLOCK_KEYWORDS.some(k => urlStr.includes(k))) {
        return null;
      }
      return originalOpen.call(window, url, target, features);
    };

    return () => {
      window.open = originalOpen;
      if (extractAbortRef.current) {
        try { extractAbortRef.current.abort(); } catch (_) {}
      }
      if (activeBlobUrlRef.current) {
        try { URL.revokeObjectURL(activeBlobUrlRef.current); } catch (_) {}
        activeBlobUrlRef.current = null;
      }
    };
  }, []);

  // Sync fullscreen state & Escape handler
  useEffect(() => {
    const onFsChange = () => {
      const fsEl =
        document.fullscreenElement ||
        (document as any).webkitFullscreenElement ||
        (document as any).mozFullScreenElement;
      const activeNative = Boolean(fsEl);
      setIsNativeFullscreen(activeNative);
      if (!activeNative) {
        try { (screen.orientation as any)?.unlock?.(); } catch (_) {}
        // Only clear CSS fallback when user exited native fullscreen that was attached to our container
        setIsPlayerFullscreen((prev) => (prev ? false : prev));
      } else {
        // Lock landscape softly when browser enters fullscreen on mobile if permitted
        try { (screen.orientation as any)?.lock?.('landscape')?.catch?.(() => {}); } catch (_) {}
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isAnyFullscreenRef.current) {
        setIsPlayerFullscreen(false);
        try { (screen.orientation as any)?.unlock?.(); } catch (_) {}
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    document.addEventListener('mozfullscreenchange', onFsChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
      document.removeEventListener('mozfullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  useEffect(() => {
    const syncNetwork = () => {
      const nextProfile = getAdaptiveNetworkProfile();
      setNetworkProfile(nextProfile);
      const hls = hlsInstanceRef.current;
      if (hls && Array.isArray(hls.levels) && hls.levels.length > 0 && selectedHlsLevel === -1) {
        hls.autoLevelCapping = selectHlsAutoLevelCap(hls.levels, nextProfile.maxAutoHeightCap);
      }
    };
    const conn = typeof navigator !== 'undefined' ? (navigator as any).connection : null;
    conn?.addEventListener?.('change', syncNetwork);
    window.addEventListener('online', syncNetwork);
    window.addEventListener('storage', syncNetwork);
    return () => {
      conn?.removeEventListener?.('change', syncNetwork);
      window.removeEventListener('online', syncNetwork);
      window.removeEventListener('storage', syncNetwork);
    };
  }, [selectedHlsLevel]);

  useEffect(() => {
    if (hlsInstanceRef.current) {
      try { hlsInstanceRef.current.destroy(); } catch (_) {}
      hlsInstanceRef.current = null;
    }
    setHlsLevels([]);
    setSelectedHlsLevel(-1);
    setActiveAutoHeight(null);
    setQualityMenuOpen(false);
    stallTimestampsRef.current = [];

    const videoEl = videoRef.current;
    if (!extractedStream || !videoEl) return;

    if (extractedStream.type === 'hls') {
      if (Hls.isSupported()) {
        const profile = getAdaptiveNetworkProfile();
        setNetworkProfile(profile);
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          capLevelToPlayerSize: true,
          startFragPrefetch: true,
          maxBufferLength: profile.maxBufferLength,
          maxMaxBufferLength: profile.saveData ? 32 : 60,
          backBufferLength: 20,
          abrEwmaDefaultEstimate: profile.recommendedStartBitrate,
          manifestLoadingMaxRetry: 3,
          levelLoadingMaxRetry: 3,
          fragLoadingMaxRetry: 4,
        });
        hlsInstanceRef.current = hls;
        let networkRetries = 0;
        let mediaRetries = 0;
        hls.loadSource(extractedStream.url);
        hls.attachMedia(videoEl);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          const parsedLevels = normalizeHlsLevels(hls.levels || []);
          setHlsLevels(parsedLevels);
          const capIdx = selectHlsAutoLevelCap(hls.levels || [], profile.maxAutoHeightCap);
          hls.autoLevelCapping = capIdx;
          try {
            if (videoEl.textTracks && videoEl.textTracks.length > 0) {
              for (let i = 0; i < videoEl.textTracks.length; i++) {
                videoEl.textTracks[i].mode = i === 0 ? 'showing' : 'disabled';
              }
            }
          } catch {}
          videoEl.play().catch(() => {});
        });
        hls.on(Hls.Events.LEVEL_SWITCHED, (_evt, data) => {
          const lvl = hls.levels?.[data.level];
          if (lvl?.height) {
            setActiveAutoHeight(lvl.height);
          }
        });
        hls.on(Hls.Events.ERROR, (_evt, data) => {
          if (!data.fatal) return;
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR && networkRetries < 2) {
            networkRetries += 1;
            try {
              hls.startLoad();
              return;
            } catch (_) {}
          }
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRetries < 1) {
            mediaRetries += 1;
            try {
              hls.recoverMediaError();
              return;
            } catch (_) {}
          }
          try { hls.destroy(); } catch (_) {}
          hlsInstanceRef.current = null;
          setExtractedStream(null);
        });
      } else if (videoEl.canPlayType('application/vnd.apple.mpegurl')) {
        videoEl.src = extractedStream.url;
        videoEl.play().catch(() => {});
      }
    }

    return () => {
      if (hlsInstanceRef.current) {
        try { hlsInstanceRef.current.destroy(); } catch (_) {}
        hlsInstanceRef.current = null;
      }
    };
  }, [extractedStream?.url, extractedStream?.type]);

  const exitAnyFullscreenAndOrientation = React.useCallback(async () => {
    const fsEl =
      document.fullscreenElement ||
      (document as any).webkitFullscreenElement ||
      (document as any).mozFullScreenElement;
    if (fsEl) {
      try {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if ((document as any).webkitExitFullscreen) (document as any).webkitExitFullscreen();
      } catch (_) {}
    }
    try { (screen.orientation as any)?.unlock?.(); } catch (_) {}
    setIsPlayerFullscreen(false);
  }, []);

  const handleSafeBack = React.useCallback(() => {
    try {
      (document.activeElement as HTMLElement | null)?.blur?.();
      window.focus?.();
    } catch (_) {}
    void exitAnyFullscreenAndOrientation();
    onBack();
  }, [exitAnyFullscreenAndOrientation, onBack]);

  const togglePlayerFullscreen = React.useCallback(async () => {
    const fsEl =
      document.fullscreenElement ||
      (document as any).webkitFullscreenElement ||
      (document as any).mozFullScreenElement;
    if (fsEl || isPlayerFullscreen || isNativeFullscreen) {
      await exitAnyFullscreenAndOrientation();
      return;
    }

    // Activate CSS theater fullscreen immediately and attempt native OS fullscreen without breaking playback
    setIsPlayerFullscreen(true);
    try { (screen.orientation as any)?.lock?.('landscape')?.catch?.(() => {}); } catch (_) {}

    const target = playerContainerRef.current || videoRef.current;
    if (!target) return;
    try {
      if (typeof target.requestFullscreen === 'function') {
        await target.requestFullscreen();
      } else if (typeof (target as any).webkitRequestFullscreen === 'function') {
        (target as any).webkitRequestFullscreen();
      } else if (videoRef.current && typeof (videoRef.current as any).webkitEnterFullscreen === 'function') {
        (videoRef.current as any).webkitEnterFullscreen();
      }
    } catch {
      // Keep CSS theater fullscreen active seamlessly when WebView/platform declines native requestFullscreen
    }
  }, [isPlayerFullscreen, isNativeFullscreen, exitAnyFullscreenAndOrientation]);

  useEffect(() => {
    isAnyFullscreenRef.current = Boolean(isPlayerFullscreen || isNativeFullscreen);
  }, [isPlayerFullscreen, isNativeFullscreen]);

  // Expose fullscreen exit interceptor using ref so state changes NEVER trigger premature unmount cleanup
  useEffect(() => {
    (window as any).__otakuExitWatchFullscreen = () => {
      const fsEl =
        document.fullscreenElement ||
        (document as any).webkitFullscreenElement ||
        (document as any).mozFullScreenElement;
      if (fsEl || isAnyFullscreenRef.current) {
        void exitAnyFullscreenAndOrientation();
        return true;
      }
      return false;
    };
    return () => {
      if ((window as any).__otakuExitWatchFullscreen) {
        delete (window as any).__otakuExitWatchFullscreen;
      }
      void exitAnyFullscreenAndOrientation();
    };
  }, [exitAnyFullscreenAndOrientation]);

  const handleRefreshServers = () => {
    if (!episode || loadingServers) return;
    failedServerUrlsRef.current.clear();
    manualServerSelectedRef.current = false;
    setResolvedIframeUrl(null);
    setDeadServerError(false);
    setBackupLoadedForEpKey(null);
    const activeSeasonNumber = episode?.seasonNumber || watchSeasonNum || 1;
    const epScopeKey = `${anime?._id || 'unknown'}_s_${activeSeasonNumber}_ep_${episode?.num || episode?.id || '1'}`;
    const serversCacheKey = `servers_v23_${epScopeKey}`;
    clientCache.delete(serversCacheKey);
    const lookupParams = {
      url: episode.id || episode.link || '',
      animeId: anime?._id || anime?.malId,
      animeTitle: anime?.englishTitle || anime?.title,
      englishTitle: anime?.englishTitle || anime?.title,
      romajiTitle: anime?.romajiTitle,
      okanimeSlug: anime?.okanimeSlug,
      seasonNumber: activeSeasonNumber,
      episodeNum: episode?.num,
    };
    void cloudCatalogService.invalidateEpisodeServersCache(lookupParams);
    setLoadingServers(true);
    setActionNotice(null);
    const refreshWatchdog = window.setTimeout(() => {
      if (activeEpisodeKeyRef.current === epScopeKey) {
        setLoadingServers(false);
      }
    }, 9000);
    void cloudCatalogService
      .getEpisodeServersWithCloud(lookupParams, { forceRefresh: true })
      .then((list) => {
        if (activeEpisodeKeyRef.current !== epScopeKey) return;
        if (Array.isArray(list) && list.length > 0) {
          const normalized = normalizeWatchServersList(list);
          serversRef.current = normalized;
          setServers(normalized);
          const listHasModern = normalized.some((s: any) => {
            if (!s || s.category === 'download' || !s.url) return false;
            if (isDeadLegacyHostUrl(String(s.url))) return false;
            const h = `${s.serverName || ''} ${s.url || ''}`.toLowerCase();
            return !h.includes('sibnet');
          });
          if (listHasModern) {
            clientCache.set(serversCacheKey, normalized, 2 * 60 * 60 * 1000);
          }
          const firstWatch = normalized.find((s: any) => s.category !== 'download') || normalized[0];
          if (firstWatch?.url) handleServerSelect(firstWatch.url, false, normalized);
        } else {
          serversRef.current = [];
          setServers([]);
        }
      })
      .catch(console.error)
      .finally(() => {
        window.clearTimeout(refreshWatchdog);
        if (activeEpisodeKeyRef.current === epScopeKey) {
          setLoadingServers(false);
        }
      });
  };

  const scheduleNextServerWarm = (currentUrl: string, pool: any[], epScopeSnapshot: string) => {
    if (warmTimerRef.current !== null) {
      window.clearTimeout(warmTimerRef.current);
      warmTimerRef.current = null;
    }
    if (!Array.isArray(pool) || pool.length === 0) return;
    const candidate = pool.find(
      (s: any) =>
        s &&
        s.category !== 'download' &&
        s.url &&
        s.url !== currentUrl &&
        !failedServerUrlsRef.current.has(s.url) &&
        isExtractableWatchUrlClient(String(s.url)),
    );
    if (!candidate?.url) return;
    warmTimerRef.current = window.setTimeout(() => {
      warmTimerRef.current = null;
      if (activeEpisodeKeyRef.current !== epScopeSnapshot) return;
      void cloudCatalogService.extractStreamWithCache(String(candidate.url)).catch(() => {});
    }, 600);
  };

  const handleFetchBackupServers = (silentAutoOrEvent: boolean | unknown = false) => {
    const silentAuto = silentAutoOrEvent === true;
    if (!episode || loadingBackupServers) return;
    const activeSeasonNumber = episode?.seasonNumber || watchSeasonNum || 1;
    const epScopeKey = `${anime?._id || 'unknown'}_s_${activeSeasonNumber}_ep_${episode?.num || episode?.id || '1'}`;
    if (backupInFlightEpRef.current === epScopeKey) return;
    backupInFlightEpRef.current = epScopeKey;

    const serversCacheKey = `servers_v23_${epScopeKey}`;
    const lookupParams = {
      url: episode.id || episode.link || '',
      animeId: anime?._id || anime?.malId,
      animeTitle: anime?.englishTitle || anime?.title,
      englishTitle: anime?.englishTitle || anime?.title,
      romajiTitle: anime?.romajiTitle,
      okanimeSlug: anime?.okanimeSlug,
      seasonNumber: activeSeasonNumber,
      episodeNum: episode?.num,
    };

    setLoadingBackupServers(true);
    setActionNotice(null);
    void cloudCatalogService
      .fetchBackupEpisodeServers(lookupParams)
      .then((backupList) => {
        if (activeEpisodeKeyRef.current !== epScopeKey) return;
        setBackupLoadedForEpKey(epScopeKey);

        const prevList = serversRef.current || [];
        const prevWatchUrls = new Set(
          prevList.filter((s: any) => s && s.category !== 'download' && s.url).map((s: any) => String(s.url).trim()),
        );
        const merged = normalizeWatchServersList([...prevList, ...(Array.isArray(backupList) ? backupList : [])]);
        const newWatchServers = merged.filter(
          (s: any) => s && s.category !== 'download' && s.url && !prevWatchUrls.has(String(s.url).trim()),
        );

        serversRef.current = merged;
        setServers(merged);
        if (merged.length > 0) {
          clientCache.set(serversCacheKey, merged, 2 * 60 * 60 * 1000);
        }

        const currentActiveFailed =
          !activeServerUrl || failedServerUrlsRef.current.has(String(activeServerUrl));

        if (newWatchServers.length > 0) {
          setActionNotice(
            silentAuto
              ? `تم جلب ${newWatchServers.length} سيرفر من المصدر الاحتياطي تلقائياً.`
              : `تم إضافة ${newWatchServers.length} سيرفر من المصدر الاحتياطي.`,
          );
          if ((!manualServerSelectedRef.current || !silentAuto) && (deadServerError || currentActiveFailed)) {
            const candidate =
              newWatchServers.find((s: any) => !failedServerUrlsRef.current.has(s.url)) ||
              newWatchServers[0];
            if (candidate?.url) {
              setDeadServerError(false);
              handleServerSelect(candidate.url, false, merged);
            }
          }
        } else {
          if (silentAuto && currentActiveFailed) {
            setDeadServerError(true);
            setExtractingStream(false);
          }
          if (!silentAuto) {
            setActionNotice('لم يتم العثور على سيرفرات إضافية في المصدر الاحتياطي لهذه الحلقة.');
          }
        }
      })
      .catch(() => {
        if (activeEpisodeKeyRef.current === epScopeKey) {
          const currentActiveFailed =
            !activeServerUrl || failedServerUrlsRef.current.has(String(activeServerUrl));
          if (silentAuto && currentActiveFailed) {
            setDeadServerError(true);
            setExtractingStream(false);
          } else {
            setActionNotice('تعذر الاتصال بالمصدر الاحتياطي حالياً، حاول مرة أخرى.');
          }
        }
      })
      .finally(() => {
        if (backupInFlightEpRef.current === epScopeKey) {
          backupInFlightEpRef.current = '';
        }
        if (activeEpisodeKeyRef.current === epScopeKey) {
          setLoadingBackupServers(false);
        }
      });
  };

  const handleServerSelect = (url: string, userInitiated = false, explicitServersList?: any[]) => {
    const epScopeSnapshot = activeEpisodeKeyRef.current;
    if (userInitiated) {
      manualServerSelectedRef.current = true;
      if (url) {
        cloudCatalogService.setPreferredServerHost(url);
      }
    }
    setActiveServerUrl(url);
    setResolvedIframeUrl(null);
    setDeadServerError(false);
    setExtractedStream(null);
    if (warmTimerRef.current !== null) {
      window.clearTimeout(warmTimerRef.current);
      warmTimerRef.current = null;
    }
    if (extractAbortRef.current) {
      try { extractAbortRef.current.abort(); } catch (_) {}
      extractAbortRef.current = null;
    }

    const activePool = explicitServersList || serversRef.current || servers;
    const lower = (url || '').toLowerCase();
    const isDirectVideoOrProxy =
      lower.includes('/api/anime/stream-proxy') ||
      /\.(mp4|m3u8|webm)(\?|$)/i.test(lower);
    if (isDirectVideoOrProxy) {
      const resolvedDirect = resolveApiUrl(url);
      const isHlsStream = lower.includes('.m3u8');
      setExtractedStream({
        url: resolvedDirect,
        type: isHlsStream ? 'hls' : 'direct',
        sources: [{ file: resolvedDirect, label: 'HD', type: isHlsStream ? 'hls' : 'mp4' }],
      });
      setExtractingStream(false);
      scheduleNextServerWarm(url, activePool, epScopeSnapshot);
      return;
    }

    // Keep VK Video / Dailymotion inside their clean native multi-quality iframe players
    const keepNativeMultiIframe =
      lower.includes('vk.com') ||
      lower.includes('vkvideo') ||
      lower.includes('dailymotion');

    const isExtractableHost =
      !keepNativeMultiIframe &&
      (lower.includes('ok.ru') ||
        lower.includes('o4zpxow') ||
        lower.includes('nku67qv') ||
        lower.includes('okvmwyc') ||
        lower.includes('4g.') ||
        lower.includes('4q.') ||
        lower.includes('4p.') ||
        lower.includes('4i.') ||
        lower.includes('4u.') ||
        lower.includes('anime4up-s') ||
        lower.includes('player-gateway') ||
        lower.includes('drive.google') ||
        lower.includes('drive.usercontent') ||
        lower.includes('docs.google.com/file') ||
        lower.includes('gdrive') ||
        lower.includes('megamax') ||
        lower.includes('share4max') ||
        lower.includes('sendvid') ||
        lower.includes('mp4upload') ||
        lower.includes('yourupload') ||
        lower.includes('videa.hu') ||
        lower.includes('vidmoly') ||
        lower.includes('mixdrop') ||
        lower.includes('vidoza') ||
        lower.includes('filemoon') ||
        lower.includes('dood') ||
        lower.includes('d000d') ||
        lower.includes('playmogo') ||
        lower.includes('voe.') ||
        lower.includes('lulustream') ||
        lower.includes('morencius') ||
        lower.includes('earnvids') ||
        lower.includes('asnwish') ||
        lower.includes('streamwish') ||
        lower.includes('uqload') ||
        lower.includes('streamtape'));

    const shouldExtract = isExtractableHost && typeof AbortController !== 'undefined';
    setExtractingStream(shouldExtract);

    if (!shouldExtract) {
      scheduleNextServerWarm(url, activePool, epScopeSnapshot);
      return;
    }

    if (shouldExtract) {
      const ctrl = new AbortController();
      extractAbortRef.current = ctrl;
      const isInstantCleanIframeHost =
        lower.includes('megamax') ||
        lower.includes('share4max') ||
        lower.includes('videa.hu') ||
        lower.includes('sendvid') ||
        lower.includes('mp4upload') ||
        lower.includes('yourupload');
      // Tight client timeout so extraction never blocks playback behind an eternal spinner
      const extractTimeoutMs = isInstantCleanIframeHost ? 4200 : 6500;
      const extractTimer = window.setTimeout(() => {
        try { ctrl.abort(); } catch (_) {}
      }, extractTimeoutMs);

      cloudCatalogService
        .extractStreamWithCache(url, ctrl.signal)
        .then(res => {
          if (ctrl.signal.aborted) return;
          if (res?.isDead || res?.data?.isDead) {
            failedServerUrlsRef.current.add(url);
            if (episode) {
              void cloudCatalogService.recordServerOutcome(
                {
                  url: episode.id || episode.link || '',
                  animeId: anime?._id || anime?.malId,
                  seasonNumber: episode?.seasonNumber || watchSeasonNum || 1,
                  episodeNum: episode?.num,
                },
                url,
                false,
              );
            }
            if (userInitiated) {
              setDeadServerError(true);
              setExtractingStream(false);
              return;
            }
            const pool = explicitServersList || serversRef.current || servers;
            const nextWatch = failedServerUrlsRef.current.size < 3
              ? pool.find(
                  (s: any) => s && s.category !== 'download' && s.url && !failedServerUrlsRef.current.has(s.url),
                )
              : null;
            if (nextWatch?.url) {
              handleServerSelect(nextWatch.url, false, pool);
            } else if (
              activeEpisodeKeyRef.current === epScopeSnapshot &&
              autoBackupEpRef.current !== epScopeSnapshot &&
              backupLoadedForEpKey !== epScopeSnapshot &&
              !loadingBackupServers
            ) {
              autoBackupEpRef.current = epScopeSnapshot;
              setDeadServerError(false);
              handleFetchBackupServers(true);
            } else {
              setDeadServerError(true);
              setExtractingStream(false);
            }
            return;
          }
          const directUrl = res?.data?.directUrl;
          const streamType = res?.data?.type;
          const sources = Array.isArray(res?.data?.sources) ? res.data.sources : [];
          if (
            res?.success &&
            typeof directUrl === 'string' &&
            (directUrl.startsWith('http') || directUrl.startsWith('/api/')) &&
            (streamType === 'direct' || streamType === 'hls')
          ) {
            const ensureProxiedStreamUrl = (rawFile: string): string => {
              const trimmed = String(rawFile || '').trim();
              if (!trimmed) return '';
              if (
                /^https?:\/\//i.test(trimmed) &&
                !trimmed.includes('/api/anime/stream-proxy') &&
                (trimmed.toLowerCase().includes('uqload') || lower.includes('uqload'))
              ) {
                let uqRef = 'https://uqload.vc/';
                try {
                  const parsed = new URL(url);
                  if (parsed.hostname.toLowerCase().includes('uqload')) {
                    uqRef = `${parsed.protocol}//${parsed.host}/`;
                  }
                } catch {}
                return resolveApiUrl(
                  `/api/anime/stream-proxy?url=${encodeURIComponent(trimmed)}&referer=${encodeURIComponent(uqRef)}`
                );
              }
              return resolveApiUrl(trimmed);
            };
            const rawSubtitles = Array.isArray(res?.data?.subtitles) ? res.data.subtitles : [];
            const mappedSources = sources.map((src: any) => ({
              ...src,
              file: ensureProxiedStreamUrl(String(src.file || '')),
            }));
            const netProf = getAdaptiveNetworkProfile();
            setNetworkProfile(netProf);
            const initialIdx =
              streamType === 'direct' && mappedSources.length > 1
                ? pickBestAdaptiveMp4SourceIndex(mappedSources, netProf)
                : 0;
            const initialFile = mappedSources[initialIdx]?.file || ensureProxiedStreamUrl(directUrl);
            const initialType =
              mappedSources[initialIdx]?.type === 'hls' ? 'hls' : streamType;
            autoDowngradedUrlRef.current = '';
            setExtractedStream({
              url: initialFile,
              type: initialType,
              sources: mappedSources,
              subtitles: rawSubtitles.filter((sub: any) => sub && typeof sub.file === 'string' && sub.file.startsWith('http')),
            });
            scheduleNextServerWarm(url, explicitServersList || serversRef.current || servers, epScopeSnapshot);
          } else if (
            res?.success &&
            typeof directUrl === 'string' &&
            directUrl.startsWith('http') &&
            streamType === 'iframe' &&
            directUrl !== url
          ) {
            setResolvedIframeUrl(directUrl);
            scheduleNextServerWarm(url, explicitServersList || serversRef.current || servers, epScopeSnapshot);
          } else {
            scheduleNextServerWarm(url, explicitServersList || serversRef.current || servers, epScopeSnapshot);
          }
        })
        .catch(() => {})
        .finally(() => {
          window.clearTimeout(extractTimer);
          // Only clear spinner if this request is still the active extraction (guards rapid server switching)
          if (extractAbortRef.current === ctrl) {
            extractAbortRef.current = null;
            setExtractingStream(false);
          }
        });
    }
  };

  const triggerHiddenAnchor = (hrefUrl: string, downloadName?: string) => {
    const a = document.createElement('a');
    a.href = hrefUrl;
    if (downloadName) a.download = downloadName;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const downloadViaAuthenticatedFetch = async (
    downloadUrl: string,
    filename: string,
    expectedSizeBytes?: number | null,
  ) => {
    setDownloadFeedback({
      type: 'success',
      text: 'جاري تجهيز الملف للتحميل...',
    });

    const isSameOriginDownload =
      downloadUrl.startsWith('/') ||
      (typeof window !== 'undefined' && downloadUrl.startsWith(window.location.origin));
    const resp = await fetch(downloadUrl, {
      credentials: isSameOriginDownload ? 'include' : 'omit',
    });
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    if (!resp.ok || ct.includes('text/html') || !resp.body) {
      throw new Error('تعذر بدء تحميل الملف، يرجى تجربة خيار آخر.');
    }

    const totalBytes = Number(resp.headers.get('content-length') || expectedSizeBytes || 0);
    const reader = resp.body.getReader();

    const formatProgress = (loaded: number) => {
      const loadedMb = (loaded / (1024 * 1024)).toFixed(1);
      if (totalBytes > 0) {
        const totalMb = (totalBytes / (1024 * 1024)).toFixed(1);
        const pct = Math.min(99, Math.round((loaded / totalBytes) * 100));
        return `جاري التنزيل: ${pct}% (${loadedMb} / ${totalMb} MB)...`;
      }
      return `جاري التنزيل: ${loadedMb} MB...`;
    };

    // استخدام File System Access API إن توفر لحفظ الملف مباشرة على القرص بدون استهلاك الذاكرة
    if (typeof (window as any).showSaveFilePicker === 'function') {
      try {
        const handle = await (window as any).showSaveFilePicker({
          suggestedName: filename,
          types: [{ description: 'MP4 Video', accept: { 'video/mp4': ['.mp4'] } }],
        });
        const writable = await handle.createWritable();
        let loaded = 0;
        let lastUiUpdate = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          await writable.write(value);
          loaded += value.byteLength;
          const now = Date.now();
          if (now - lastUiUpdate > 350) {
            lastUiUpdate = now;
            setDownloadFeedback({ type: 'success', text: formatProgress(loaded) });
          }
        }
        await writable.close();
        setDownloadFeedback({ type: 'success', text: `تم حفظ الحلقة بنجاح: ${filename}` });
        setTimeout(() => setDownloadFeedback(null), 6000);
        return;
      } catch (pickerErr: any) {
        if (pickerErr?.name === 'AbortError') {
          try { await reader.cancel(); } catch (_) {}
          setDownloadFeedback(null);
          return;
        }
        // Fallback to Blob if showSaveFilePicker is blocked inside iframe
      }
    }

    const chunks: BlobPart[] = [];
    let loaded = 0;
    let lastUiUpdate = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      loaded += value.byteLength;
      const now = Date.now();
      if (now - lastUiUpdate > 350) {
        lastUiUpdate = now;
        setDownloadFeedback({ type: 'success', text: formatProgress(loaded) });
      }
    }

    if (activeBlobUrlRef.current) {
      try { URL.revokeObjectURL(activeBlobUrlRef.current); } catch (_) {}
      activeBlobUrlRef.current = null;
    }

    const blob = new Blob(chunks, { type: ct.startsWith('video/') ? ct : 'video/mp4' });
    const folderLoc = resolveDownloadFolderLocation({
      itemType: 'episode',
      workTitle: anime?.title,
      englishTitle: anime?.englishTitle,
      romajiTitle: anime?.romajiTitle,
    });
    const saveRes = await saveBlobToStructuredDownloads(
      {
        itemType: 'episode',
        workTitle: anime?.title,
        englishTitle: anime?.englishTitle,
        romajiTitle: anime?.romajiTitle,
      },
      filename,
      blob,
      { mimeType: blob.type || 'video/mp4', allowBrowserAnchorFallback: false },
    );

    const blobUrl = URL.createObjectURL(blob);
    activeBlobUrlRef.current = blobUrl;
    if (!saveRes.savedToPublicDownloads) {
      triggerHiddenAnchor(blobUrl, filename);
    }

    const finalMb = (loaded / (1024 * 1024)).toFixed(1);
    setDownloadFeedback({
      type: 'success',
      text: saveRes.savedToPublicDownloads
        ? `تم الحفظ (${finalMb} MB) في: ${saveRes.displayPath}`
        : `اكتمل التجهيز (${finalMb} MB): ${filename} (${folderLoc.displayDir})`,
      actionUrl: blobUrl,
      actionLabel: `حفظ الملف الآن (${finalMb} MB)`,
    });
  };

  const handleDirectDownload = async (primaryUrl: string, keyId: string) => {
    if (downloadingKey) return;
    setDownloadingKey(keyId);
    setDownloadFeedback(null);

    try {
      const candidateUrls = Array.from(
        new Set([
          primaryUrl,
          ...servers.filter((s) => s.category === 'download').map((s) => s.url),
          ...servers.filter((s) => s.category !== 'download').map((s) => s.url),
        ])
      ).filter(Boolean);

      const isAndroid = /Android/i.test(navigator.userAgent);
      const isInIframe = typeof window !== 'undefined' && window.self !== window.top;
      const isLocalNativeOrigin =
        window.location.protocol === 'capacitor:' ||
        window.location.protocol === 'file:' ||
        (window.location.hostname === 'localhost' && !window.location.port);
      const isRestrictedPreviewContext = isInIframe || isLocalNativeOrigin;

      const resp = await fetch(resolveApiUrl('/api/anime/resolve-download'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: primaryUrl,
          fallbackUrls: candidateUrls,
          title: anime?.englishTitle || anime?.title || 'Anime',
          ep: episode?.num || 1,
          preferExternal: isAndroid && primaryUrl.includes('/api/anime/download'),
        }),
      });

      const data = await resp.json();
      const serverOutcomeParams = episode
        ? {
            url: episode.id || episode.link || '',
            animeId: anime?._id || anime?.malId,
            seasonNumber: episode?.seasonNumber || watchSeasonNum || 1,
            episodeNum: episode?.num,
          }
        : null;

      if (!data?.success || !data?.downloadUrl) {
        if (serverOutcomeParams) {
          void cloudCatalogService.recordServerOutcome(serverOutcomeParams, primaryUrl, false);
        }
        setDownloadFeedback({
          type: 'error',
          text: data?.message || 'تعذر تجهيز رابط التحميل لهذه الحلقة، يرجى تجربة خيار آخر.',
        });
        return;
      }

      if (serverOutcomeParams) {
        void cloudCatalogService.recordServerOutcome(serverOutcomeParams, primaryUrl, true);
      }

      const filename = data.filename || `Anime-Ep-${episode?.num || 1}.mp4`;
      const resolvedDownloadUrl = resolveApiUrl(data.downloadUrl);

      if (!isRestrictedPreviewContext) {
        triggerHiddenAnchor(resolvedDownloadUrl, filename);
        setDownloadFeedback({
          type: 'success',
          text: `بدأ التحميل: ${filename}`,
          actionUrl: resolvedDownloadUrl,
          actionLabel: 'إعادة التحميل',
        });
        return;
      }

      if (isAndroid) {
        const directTargetUrl =
          (data.externalDirectUrl as string | null) ||
          resolveAbsoluteApiUrlForExternalIntent(data.downloadUrl);
        const admMime = data.externalDirectMime || 'video/mp4';
        if (directTargetUrl && /^https?:\/\//i.test(directTargetUrl)) {
          const dlLoc = resolveDownloadFolderLocation({
            itemType: 'episode',
            workTitle: anime?.title,
            englishTitle: anime?.englishTitle,
            romajiTitle: anime?.romajiTitle,
          });
          const launched = await openDownloadManager(directTargetUrl, filename, admMime, dlLoc.relativeDir);
          if (launched) {
            setDownloadFeedback({
              type: 'success',
              text: `تم بدء التحميل: ${filename} (${dlLoc.displayDir})`,
              actionUrl: directTargetUrl,
              actionLabel: 'إعادة المحاولة',
            });
            return;
          }
        }
      }

      await downloadViaAuthenticatedFetch(resolvedDownloadUrl, filename, data.sizeBytes);
    } catch {
      setDownloadFeedback({
        type: 'error',
        text: 'تعذر إكمال التحميل، يرجى المحاولة مرة أخرى أو اختيار خيار آخر.',
      });
    } finally {
      setDownloadingKey(null);
    }
  };

  const matchQualityTierFromLabel = (raw?: string | null): 'FHD' | 'HD' | 'SD' | null => {
    const l = String(raw || '').toLowerCase();
    if (!l) return null;
    if (l.includes('1080') || l.includes('fhd') || l.includes('full')) return 'FHD';
    if (l.includes('720') || l.includes('hd')) return 'HD';
    if (l.includes('480') || l.includes('360') || l.includes('240') || l.includes('sd')) return 'SD';
    return null;
  };

  const detectedQualityInfo = React.useMemo(() => {
    const available = new Set<'FHD' | 'HD' | 'SD'>();
    let hasMulti = false;
    for (const src of extractedStream?.sources || []) {
      const t = matchQualityTierFromLabel(src?.label);
      if (t) available.add(t);
    }
    for (const s of servers) {
      if (isMultiQualityServer(s?.serverName, s?.url, s?.quality)) {
        hasMulti = true;
      }
      const t = matchQualityTierFromLabel(s?.quality);
      if (t) available.add(t);
    }
    return { available, hasMulti };
  }, [servers, extractedStream?.sources]);

  const openQualityPicker = (mode: 'play' | 'download') => {
    if ((mode === 'play' && launchingExternalPlayer) || (mode === 'download' && launchingExternalDownload)) return;
    setActionNotice(null);
    if (servers.length === 0 && !activeServerUrl && !extractedStream?.url) {
      setActionNotice(
        mode === 'play'
          ? 'لا تتوفر روابط تشغيل حالياً.'
          : 'لا تتوفر روابط تنزيل لهذه الحلقة حالياً.',
      );
      return;
    }
    setQualityPickerMode(mode);
  };

  const handleLaunchExternalPlayer = async (selectedQuality: 'auto' | 'FHD' | 'HD' | 'SD' = 'auto') => {
    if (launchingExternalPlayer) return;
    setQualityPickerMode(null);
    setActionNotice(null);

    if (extractedStream?.sources && extractedStream.sources.length > 0) {
      const directMp4Sources = extractedStream.sources.filter(
        (src) => src.file && src.type !== 'iframe' && src.type !== 'hls',
      );
      const exactMatch =
        selectedQuality === 'auto'
          ? directMp4Sources[0]
          : directMp4Sources.find((src) => matchQualityTierFromLabel(src.label) === selectedQuality);
      if (exactMatch?.file) {
        const absUrl = resolveAbsoluteApiUrlForExternalIntent(exactMatch.file);
        const epTitle = `${anime?.title || 'أنمي'} - ${episode?.title || `الحلقة ${episode?.num || 1}`}`;
        const ok = await openExternalPlayer(absUrl, epTitle, 'video/*');
        if (!ok) {
          setActionNotice('تعذر فتح المشغل الخارجي على هذا الجهاز.');
        }
        return;
      }
    }

    if (selectedQuality === 'auto' && extractedStream?.url && extractedStream.type === 'direct') {
      const absUrl = resolveAbsoluteApiUrlForExternalIntent(extractedStream.url);
      const epTitle = `${anime?.title || 'أنمي'} - ${episode?.title || `الحلقة ${episode?.num || 1}`}`;
      const ok = await openExternalPlayer(absUrl, epTitle, 'video/*');
      if (!ok) {
        setActionNotice('تعذر فتح المشغل الخارجي على هذا الجهاز.');
      }
      return;
    }

    const candidates = Array.from(
      new Set([
        ...(activeServerUrl ? [activeServerUrl] : []),
        ...servers.filter((s) => s.category !== 'download').map((s) => s.url),
        ...servers.filter((s) => s.category === 'download').map((s) => s.url),
      ]),
    ).filter(Boolean);

    if (candidates.length === 0) {
      setActionNotice('لا تتوفر روابط تشغيل حالياً.');
      return;
    }

    setLaunchingExternalPlayer(true);
    try {
      const resp = await fetch(resolveApiUrl('/api/anime/resolve-play'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: candidates[0],
          fallbackUrls: candidates.slice(1),
          serverCandidates: servers.map((s) => ({
            url: s.url,
            quality: s.quality,
            serverName: s.serverName,
            category: s.category,
          })),
          preferredQuality: selectedQuality,
          title: anime?.englishTitle || anime?.title || 'Anime',
          ep: episode?.num || 1,
        }),
      });
      const data = await resp.json();
      const epTitle = `${anime?.title || 'أنمي'} - ${episode?.title || `الحلقة ${episode?.num || 1}`}`;
      if (data?.success && data?.streamUrl) {
        if (selectedQuality !== 'auto' && data.resolvedQuality && data.resolvedQuality !== selectedQuality) {
          setActionNotice(`تم التشغيل بأقرب جودة متوفرة (${data.resolvedQuality}).`);
        }
        const targetUrl = resolveAbsoluteApiUrlForExternalIntent(data.streamUrl);
        await openExternalPlayer(targetUrl, epTitle, data.mimeType || 'video/*');
      } else if (activeServerUrl) {
        await openExternalPlayer(activeServerUrl, epTitle, 'video/*');
      } else {
        setActionNotice('تعذر تجهيز رابط التشغيل الخارجي، يرجى تجربة سيرفر آخر.');
      }
    } catch {
      if (activeServerUrl) {
        await openExternalPlayer(activeServerUrl, anime?.title || 'Anime', 'video/*');
      } else {
        setActionNotice('تعذر فتح المشغل الخارجي، يرجى المحاولة مجدداً.');
      }
    } finally {
      setLaunchingExternalPlayer(false);
    }
  };

  const handleLaunchExternalDownload = async (selectedQuality: 'auto' | 'FHD' | 'HD' | 'SD' = 'auto') => {
    if (launchingExternalDownload) return;
    setQualityPickerMode(null);
    setActionNotice(null);

    const dlCandidates = servers.filter((s) => s.category === 'download').map((s) => s.url);
    const watchCandidates = servers.filter((s) => s.category !== 'download').map((s) => s.url);
    const candidates = Array.from(new Set([...dlCandidates, ...watchCandidates])).filter(Boolean);

    if (candidates.length === 0) {
      setActionNotice('لا تتوفر روابط تنزيل لهذه الحلقة حالياً.');
      return;
    }

    setLaunchingExternalDownload(true);
    try {
      const resp = await fetch(resolveApiUrl('/api/anime/resolve-download'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: candidates[0],
          fallbackUrls: candidates.slice(1),
          serverCandidates: servers.map((s) => ({
            url: s.url,
            quality: s.quality,
            serverName: s.serverName,
            category: s.category,
          })),
          preferredQuality: selectedQuality,
          title: anime?.englishTitle || anime?.title || 'Anime',
          ep: episode?.num || 1,
          preferExternal: true,
        }),
      });
      const data = await resp.json();
      if (!data?.success || !data?.downloadUrl) {
        setActionNotice(data?.message || 'تعذر تجهيز رابط التنزيل الخارجي، يرجى المحاولة مجدداً.');
        return;
      }
      if (data.usedFallbackQuality && data.resolvedQuality) {
        setActionNotice(`تم التوجيه بأقرب جودة متوفرة (${data.resolvedQuality}).`);
      }
      const filename = data.filename || `Anime-Ep-${episode?.num || 1}.mp4`;
      const targetUrl =
        (data.externalDirectUrl as string | null) ||
        resolveAbsoluteApiUrlForExternalIntent(data.downloadUrl);
      const dlLoc = resolveDownloadFolderLocation({
        itemType: 'episode',
        workTitle: anime?.title,
        englishTitle: anime?.englishTitle,
        romajiTitle: anime?.romajiTitle,
      });
      await openDownloadManager(targetUrl, filename, data.externalDirectMime || 'video/mp4', dlLoc.relativeDir);
    } catch {
      setActionNotice('تعذر بدء التنزيل الخارجي، يرجى المحاولة مرة أخرى.');
    } finally {
      setLaunchingExternalDownload(false);
    }
  };

  const handleQueueCurrentEpisode = () => {
    if (!episode) return;
    downloadManagerService.enqueueBatch(
      {
        _id: anime?._id || anime?.malId || 'anime',
        malId: anime?.malId,
        title: anime?.title || 'أنمي',
        englishTitle: anime?.englishTitle,
        romajiTitle: anime?.romajiTitle,
        okanimeSlug: anime?.okanimeSlug,
        posterUrl: anime?.posterUrl || anime?.thumbnailUrl,
      },
      [
        {
          id: episode.id,
          link: episode.link,
          num: episode.num || 1,
          title: episode.title || `الحلقة ${episode.num || 1}`,
          seasonNumber: watchSeasonNum,
        },
      ],
      'auto',
      'internal',
    );
    if (onOpenDownloads) {
      onOpenDownloads();
    } else {
      setActionNotice('تمت إضافة الحلقة إلى مدير التنزيلات الداخلي.');
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!newChatText.trim()) return;
    if (userLevel < MIN_COMMENT_LEVEL) return;
    
    setSendingChat(true);
    try {
      const epCommentsId = `${anime._id}-ep-${episode.num}`;
      const commentPayload: any = {
        animeId: epCommentsId,
        userId: user.id,
        userDisplayName: userData?.displayName || user.displayName || 'نينجا مجهول',
        text: newChatText.trim(),
        likes: 0,
        dislikes: 0,
        createdAt: serverTimestamp()
      };
      
      // Inject cosmetics if they are present
      if (user.photoURL) commentPayload.userPhotoUrl = user.photoURL;
      if (userData?.equippedAvatar) commentPayload.equippedAvatar = userData.equippedAvatar;
      if (userData?.equippedFrame) commentPayload.equippedFrame = userData.equippedFrame;
      if (userData?.equippedTitle) commentPayload.equippedTitle = userData.equippedTitle;
      if (userData?.equippedBadge) commentPayload.equippedBadge = userData.equippedBadge;

      await addDoc(collection(db, 'comments'), commentPayload);
      setNewChatText('');
      
      // Increment gamification points
      try {
        const { incrementInteraction } = await import('../services/gamificationService');
        await incrementInteraction(user.id, 'comment');
      } catch (err) {}
    } catch (err) {
      console.error("Failed to post watchroom chat", err);
    } finally {
      setSendingChat(false);
    }
  };

  const handleLikeComment = async (chatId: string, currentLikes: number) => {
    if (!user) return;
    try {
      await updateDoc(doc(db, 'comments', chatId), {
        likes: currentLikes + 1
      });
    } catch (e) {
      console.error("Error liking comment", e);
    }
  };

  const handleDeleteComment = async (chatId: string) => {
    try {
      const { moderationService } = await import('../services/moderationService');
      await moderationService.deleteComment(chatId);
      setConfirmDeleteChatId(null);
    } catch (e) {
      console.error("Error deleting comment", e);
    }
  };

  // Find next and previous episode in the current season list
  const getAdjacentEpisodes = () => {
    const episodesList = currentSeasonEpisodes;
    if (!episodesList || episodesList.length <= 1) return { prevEpisode: null, nextEpisode: null };
    const currentIdx = episodesList.findIndex(
      (ep: any) => ep.id === episode?.id || String(ep.num) === String(episode?.num)
    );
    if (currentIdx === -1) return { prevEpisode: null, nextEpisode: null };

    const isDescending =
      parseInt(episodesList[0]?.num || 0, 10) >
      parseInt(episodesList[episodesList.length - 1]?.num || 0, 10);

    if (isDescending) {
      return {
        nextEpisode: currentIdx > 0 ? episodesList[currentIdx - 1] : null,
        prevEpisode: currentIdx < episodesList.length - 1 ? episodesList[currentIdx + 1] : null,
      };
    } else {
      return {
        prevEpisode: currentIdx > 0 ? episodesList[currentIdx - 1] : null,
        nextEpisode: currentIdx < episodesList.length - 1 ? episodesList[currentIdx + 1] : null,
      };
    }
  };

  const { prevEpisode, nextEpisode } = getAdjacentEpisodes();
  const isSplitWatchLayout =
    !display.isTabletopPosture &&
    !display.isLandscapePhone &&
    (display.isBookPosture || display.isDesktop || display.viewportWidth >= 1024);

  // Smart TV Remote & Keyboard Playback Controls
  useEffect(() => {
    const seekVideoBy = (deltaSeconds: number) => {
      const videoEl = videoRef.current;
      if (!videoEl || !Number.isFinite(videoEl.duration || 0)) return;
      try {
        const nextTime = Math.max(0, Math.min(videoEl.duration || Number.MAX_SAFE_INTEGER, (videoEl.currentTime || 0) + deltaSeconds));
        videoEl.currentTime = nextTime;
      } catch {}
    };

    const onRemoteAction = (ev: Event) => {
      const detail = (ev as CustomEvent<RemoteActionDetail>).detail;
      if (!detail) return;
      const { action } = detail;

      if (qualityPickerMode !== null) {
        if (action === 'back') {
          ev.preventDefault();
          setQualityPickerMode(null);
        }
        return;
      }

      if (action === 'back') {
        ev.preventDefault();
        const fsEl =
          document.fullscreenElement ||
          (document as any).webkitFullscreenElement ||
          (document as any).mozFullScreenElement;
        if (fsEl || isPlayerFullscreen) {
          void exitAnyFullscreenAndOrientation();
        } else {
          handleSafeBack();
        }
        return;
      }

      const videoEl = videoRef.current;
      if (action === 'play-pause' && videoEl) {
        ev.preventDefault();
        if (videoEl.paused) void videoEl.play().catch(() => {});
        else videoEl.pause();
        return;
      }
      if (action === 'play' && videoEl) {
        ev.preventDefault();
        void videoEl.play().catch(() => {});
        return;
      }
      if ((action === 'pause' || action === 'stop') && videoEl) {
        ev.preventDefault();
        videoEl.pause();
        return;
      }
      if (action === 'seek-forward' && videoEl) {
        ev.preventDefault();
        seekVideoBy(10);
        return;
      }
      if (action === 'seek-backward' && videoEl) {
        ev.preventDefault();
        seekVideoBy(-10);
        return;
      }
      if (action === 'next' && nextEpisode) {
        ev.preventDefault();
        setEpisode(nextEpisode);
        if (onEpisodeSelect) onEpisodeSelect(nextEpisode);
        return;
      }
      if (action === 'prev' && prevEpisode) {
        ev.preventDefault();
        setEpisode(prevEpisode);
        if (onEpisodeSelect) onEpisodeSelect(prevEpisode);
        return;
      }
      if (
        (action === 'left' || action === 'right') &&
        videoEl &&
        (isPlayerFullscreen || document.activeElement === videoEl || playerContainerRef.current?.contains(document.activeElement))
      ) {
        ev.preventDefault();
        seekVideoBy(action === 'right' ? 10 : -10);
      }
    };

    const onPlayerKeyDown = (e: KeyboardEvent) => {
      if (qualityPickerMode !== null) return;
      const active = document.activeElement as HTMLElement | null;
      const tag = active?.tagName?.toLowerCase() || '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || active?.isContentEditable) return;

      const videoEl = videoRef.current;
      const key = e.key.toLowerCase();
      if (key === 'k' && videoEl) {
        e.preventDefault();
        if (videoEl.paused) void videoEl.play().catch(() => {});
        else videoEl.pause();
      } else if (e.key === ' ' && videoEl && tag !== 'button' && tag !== 'a') {
        e.preventDefault();
        if (videoEl.paused) void videoEl.play().catch(() => {});
        else videoEl.pause();
      } else if (key === 'm' && videoEl) {
        e.preventDefault();
        videoEl.muted = !videoEl.muted;
      } else if (key === 'f' && (videoEl || playerContainerRef.current)) {
        e.preventDefault();
        void togglePlayerFullscreen();
      } else if (key === 'j' && videoEl) {
        e.preventDefault();
        seekVideoBy(-10);
      } else if (key === 'l' && videoEl) {
        e.preventDefault();
        seekVideoBy(10);
      }
    };

    window.addEventListener(REMOTE_ACTION_EVENT, onRemoteAction as EventListener);
    window.addEventListener('keydown', onPlayerKeyDown);
    return () => {
      window.removeEventListener(REMOTE_ACTION_EVENT, onRemoteAction as EventListener);
      window.removeEventListener('keydown', onPlayerKeyDown);
    };
  }, [
    qualityPickerMode,
    isPlayerFullscreen,
    togglePlayerFullscreen,
    exitAnyFullscreenAndOrientation,
    handleSafeBack,
    nextEpisode,
    prevEpisode,
    onEpisodeSelect,
  ]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className={`bg-[#050505] min-h-[var(--vv-height,100dvh)] ${
        isSplitWatchLayout
          ? 'grid grid-cols-12 items-start app-shell-container mx-auto px-4 lg:px-6 pt-4 pb-10 tv-overscan-px tv-overscan-py'
          : 'flex flex-col'
      }`}
      style={
        isSplitWatchLayout
          ? { columnGap: 'calc(var(--fold-hinge-gap, 0px) + 1.25rem)' }
          : undefined
      }
      dir="rtl"
    >
      {/* Video Player Column / Tabletop Upper Pane */}
      <div
        className={
          isSplitWatchLayout
            ? `${display.isBookPosture ? 'col-span-6' : 'col-span-7 xl:col-span-8'} sticky top-4 space-y-4`
            : 'contents'
        }
      >
      {(() => {
        const watchBarGeo = computeCutoutBarGeometry(display, {
          minLeftZonePx: 76,
          minRightZonePx: 76,
          compactMinLeftPx: 58,
          compactMinRightPx: 58,
          minTotalRowWidth: 160,
          rowHeight: 40,
        });
        const isFlankCenter =
          !isSplitWatchLayout &&
          !display.isLandscapePhone &&
          watchBarGeo.mode === 'flank-center';
        const showWatchCutoutBar =
          !isPlayerFullscreen &&
          !isSplitWatchLayout &&
          watchBarGeo.hasCutout &&
          watchBarGeo.mode !== 'below-safe-top';
        const collapsedPlayerTopPx = isSplitWatchLayout
          ? 0
          : watchBarGeo.hasCutout
          ? watchBarGeo.exactCutoutHeightPx
          : Math.max(0, Math.round(display.safeTop || 0));
        return (
        <div
          ref={playerContainerRef}
          data-tv-trap-arrows={isPlayerFullscreen && Boolean(extractedStream) ? 'true' : undefined}
          className={
            isPlayerFullscreen
              ? 'fixed inset-0 z-[9999] w-screen h-[100dvh] bg-black flex items-center justify-center'
              : `w-full bg-black border-b border-neutral-900 shadow-2xl ${
                  isSplitWatchLayout
                    ? 'rounded-2xl overflow-hidden border border-white/10'
                    : 'sticky top-0 z-50'
                }`
          }
          style={
            isPlayerFullscreen
              ? { paddingTop: 'var(--safe-top, 0px)' }
                : {
                    paddingTop: showWatchCutoutBar ? `${watchBarGeo.headerTopPx}px` : `${collapsedPlayerTopPx}px`,
                    height: display.isTabletopPosture ? 'var(--fold-top-pane, 46dvh)' : undefined,
                  }
          }
        >
          {showWatchCutoutBar && (
              isFlankCenter ? (
                <div
                  dir="rtl"
                  style={{
                    paddingLeft: `${watchBarGeo.paddingLeftPx}px`,
                    paddingRight: `${watchBarGeo.paddingRightPx}px`,
                  }}
                  className="py-1 bg-neutral-950/95 border-b border-white/10 text-right leading-snug after:content-[''] after:block after:clear-both"
                >
                  <div
                    dir="ltr"
                    style={{
                      float: 'left',
                      width: `${watchBarGeo.leftZoneWidth + watchBarGeo.cutoutSpacerWidth}px`,
                      minHeight: '40px',
                    }}
                    className="flex items-center justify-between gap-1 pl-1"
                  >
                    <div className="flex items-center justify-start gap-1.5 min-w-0">
                      {onAnimeClick ? (
                        <button
                          type="button"
                          onClick={() => {
                            void exitAnyFullscreenAndOrientation();
                            onAnimeClick();
                          }}
                          className="min-h-[38px] px-2.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-200 hover:text-white rounded-xl border border-white/10 text-[11px] font-black transition cursor-pointer shrink-0 flex items-center gap-1"
                        >
                          <Tv size={14} className="text-purple-400" />
                          <span>التفاصيل</span>
                        </button>
                      ) : null}
                      <span dir="rtl" className="text-[11px] font-bold text-purple-300 truncate">
                        ح {episode?.num || 1}
                      </span>
                    </div>
                    <div
                      aria-hidden="true"
                      className="shrink-0 pointer-events-none"
                      style={{ width: `${watchBarGeo.cutoutSpacerWidth}px`, height: '1px' }}
                    />
                  </div>

                  <div dir="rtl" className="text-right">
                    <button
                      type="button"
                      data-tv-back="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSafeBack();
                      }}
                      aria-label="الرجوع والخروج من المشغل"
                      title="رجوع"
                      className="inline-flex align-middle ml-2 min-h-[38px] px-2.5 bg-neutral-900 hover:bg-red-600/90 text-white rounded-xl items-center justify-center gap-1 border border-white/15 transition-all select-none cursor-pointer active:scale-95"
                    >
                      <ChevronRight size={18} />
                      <span className="text-xs font-black">رجوع</span>
                    </button>
                    <span className="inline align-middle text-xs font-black text-white leading-snug">
                      {anime?.title || 'غرفة المشاهدة'}
                    </span>
                  </div>
                </div>
              ) : (
                <div
                  dir="ltr"
                  style={{
                    paddingLeft: `${watchBarGeo.paddingLeftPx}px`,
                    paddingRight: `${watchBarGeo.paddingRightPx}px`,
                  }}
                  className="flex items-center justify-between gap-2 py-1 bg-neutral-950/95 border-b border-white/10"
                >
                  <div className="flex items-center justify-start gap-2 shrink-0">
                    {onAnimeClick && (
                      <button
                        type="button"
                        onClick={() => {
                          void exitAnyFullscreenAndOrientation();
                          onAnimeClick();
                        }}
                        className="min-h-[38px] px-3 bg-neutral-900 hover:bg-neutral-800 text-neutral-200 hover:text-white rounded-xl border border-white/10 text-[11px] font-black transition cursor-pointer shrink-0 flex items-center gap-1"
                      >
                        <Tv size={14} className="text-purple-400" />
                        <span>التفاصيل</span>
                      </button>
                    )}
                    <span dir="rtl" className="text-[11px] font-bold text-purple-300 whitespace-nowrap">
                      الحلقة {episode?.num || 1}
                    </span>
                  </div>

                  <div dir="rtl" className="flex-1 flex items-center justify-start gap-2 min-w-0">
                    <button
                      type="button"
                      data-tv-back="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSafeBack();
                      }}
                      aria-label="الرجوع والخروج من المشغل"
                      title="رجوع"
                      className="min-h-[38px] px-3 bg-neutral-900 hover:bg-red-600/90 text-white rounded-xl flex items-center justify-center gap-1.5 border border-white/15 transition-all select-none cursor-pointer active:scale-95 shrink-0"
                    >
                      <ChevronRight size={18} />
                      <span className="text-xs font-black">رجوع</span>
                    </button>
                    <span className="text-xs font-black text-white line-clamp-2 leading-snug">
                      {anime?.title || 'غرفة المشاهدة'}
                    </span>
                  </div>
                </div>
              )
          )}

          <div className={`theme-keep-dark w-full bg-black relative flex flex-col justify-between overflow-hidden group ${
            isPlayerFullscreen || display.isTabletopPosture ? 'h-full' : 'aspect-video'
          }`}>
            {(extractedStream || activeServerUrl) && !loadingServers && !extractingStream && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void togglePlayerFullscreen();
                }}
                aria-label={isPlayerFullscreen ? 'تصغير الشاشة' : 'تكبير ملء الشاشة'}
                title={isPlayerFullscreen ? 'تصغير الشاشة' : 'ملء الشاشة'}
                className="absolute top-3 left-3 z-40 w-9 h-9 rounded-xl bg-black/70 hover:bg-black/90 text-white border border-white/15 backdrop-blur-md flex items-center justify-center transition opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 cursor-pointer"
              >
                {isPlayerFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
              </button>
            )}
            <div className="absolute inset-0 flex items-center justify-center bg-neutral-950">
              {loadingServers || extractingStream ? (
                <div className="flex flex-col items-center gap-3 px-4 text-center">
                  <div className="w-10 h-10 rounded-full border-2 border-purple-500 border-t-transparent animate-spin" />
                  <span className="text-xs sm:text-sm font-bold text-neutral-400">
                    {loadingServers ? 'جاري تجهيز الحلقة...' : 'جاري تجهيز البث المباشر...'}
                  </span>
                </div>
              ) : extractedStream && (extractedStream.type === 'direct' || extractedStream.type === 'hls') ? (
                <div className="w-full h-full relative bg-black">
                  {((extractedStream.type === 'hls' && hlsLevels.length >= 2) ||
                    (Array.isArray(extractedStream.sources) && extractedStream.sources.length > 1)) && (
                    <div className="absolute top-14 right-3 z-30 flex flex-col items-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setQualityMenuOpen((v) => !v)}
                        className="px-2.5 py-1.5 rounded-xl bg-black/75 hover:bg-black/90 backdrop-blur-md border border-white/15 text-white text-[11px] font-bold flex items-center gap-1.5 transition cursor-pointer"
                      >
                        <SlidersHorizontal size={13} className="text-purple-400" />
                        <span>
                          {extractedStream.type === 'hls' && hlsLevels.length >= 2
                            ? selectedHlsLevel === -1
                              ? `تلقائي${activeAutoHeight ? ` (${activeAutoHeight}p)` : ''}`
                              : hlsLevels.find((l) => l.index === selectedHlsLevel)?.label || 'HD'
                            : extractedStream.sources?.find((s) => s.file === extractedStream.url)?.label || 'HD'}
                        </span>
                      </button>

                      {qualityMenuOpen && (
                        <div className="min-w-[190px] bg-neutral-950/95 backdrop-blur-md border border-white/15 rounded-xl p-2 shadow-2xl flex flex-col gap-1">
                          <div className="px-2 py-1 text-[10px] text-neutral-400 font-medium border-b border-white/10">
                            {networkProfile.labelAr}
                          </div>

                          {extractedStream.type === 'hls' && hlsLevels.length >= 2 ? (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  const hls = hlsInstanceRef.current;
                                  if (hls) {
                                    hls.currentLevel = -1;
                                    hls.autoLevelCapping = selectHlsAutoLevelCap(
                                      hls.levels || [],
                                      networkProfile.maxAutoHeightCap,
                                    );
                                  }
                                  setSelectedHlsLevel(-1);
                                  setQualityMenuOpen(false);
                                }}
                                className={`w-full text-right px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center justify-between transition cursor-pointer ${
                                  selectedHlsLevel === -1
                                    ? 'bg-purple-600 text-white'
                                    : 'text-neutral-300 hover:bg-white/10'
                                }`}
                              >
                                <span>تلقائي (متكيف)</span>
                                {activeAutoHeight && selectedHlsLevel === -1 && (
                                  <span className="text-[10px] opacity-80">{activeAutoHeight}p</span>
                                )}
                              </button>
                              {hlsLevels.map((lvl) => (
                                <button
                                  key={`hls-lvl-${lvl.index}`}
                                  type="button"
                                  onClick={() => {
                                    const hls = hlsInstanceRef.current;
                                    if (hls) {
                                      hls.autoLevelCapping = -1;
                                      hls.currentLevel = lvl.index;
                                    }
                                    setSelectedHlsLevel(lvl.index);
                                    setQualityMenuOpen(false);
                                  }}
                                  className={`w-full text-right px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center justify-between transition cursor-pointer ${
                                    selectedHlsLevel === lvl.index
                                      ? 'bg-purple-600 text-white'
                                      : 'text-neutral-300 hover:bg-white/10'
                                  }`}
                                >
                                  <span>{lvl.label}</span>
                                  {lvl.bitrate > 0 && (
                                    <span className="text-[10px] opacity-70">
                                      {(lvl.bitrate / 1_000_000).toFixed(1)} Mbps
                                    </span>
                                  )}
                                </button>
                              ))}
                            </>
                          ) : (
                            extractedStream.sources?.map((src, idx) => {
                              const isSel = extractedStream.url === src.file;
                              return (
                                <button
                                  key={`${src.label}-${idx}`}
                                  type="button"
                                  onClick={() => {
                                    setQualityMenuOpen(false);
                                    setExtractedStream((prev) =>
                                      prev
                                        ? {
                                            ...prev,
                                            url: src.file,
                                            type: src.type === 'hls' ? 'hls' : 'direct',
                                          }
                                        : prev,
                                    );
                                  }}
                                  className={`w-full text-right px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center justify-between transition cursor-pointer ${
                                    isSel
                                      ? 'bg-purple-600 text-white'
                                      : 'text-neutral-300 hover:bg-white/10'
                                  }`}
                                >
                                  <span>{src.label}</span>
                                  {isSel && <Check size={12} />}
                                </button>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                  )}
                  <video
                    ref={videoRef}
                    key={extractedStream.type === 'hls' ? 'hls-player' : extractedStream.url}
                    src={extractedStream.type === 'hls' ? undefined : extractedStream.url}
                    crossOrigin={extractedStream.subtitles?.length ? 'anonymous' : undefined}
                    controls
                    autoPlay
                    playsInline
                    onWaiting={() => {
                      if (
                        extractedStream.type === 'direct' &&
                        Array.isArray(extractedStream.sources) &&
                        extractedStream.sources.length > 1
                      ) {
                        const now = Date.now();
                        stallTimestampsRef.current = stallTimestampsRef.current
                          .filter((t) => now - t < 18_000)
                          .concat(now);
                        if (
                          stallTimestampsRef.current.length >= 2 &&
                          autoDowngradedUrlRef.current !== extractedStream.url
                        ) {
                          const lowerSrc = pickDowngradedMp4Source(
                            extractedStream.sources,
                            extractedStream.url,
                          );
                          if (lowerSrc) {
                            const resumeTime = videoRef.current?.currentTime || 0;
                            autoDowngradedUrlRef.current = lowerSrc.file;
                            stallTimestampsRef.current = [];
                            setActionNotice(
                              `تم ضبط الجودة تلقائياً إلى ${lowerSrc.label} لاستقرار البث مع سرعة الإنترنت`,
                            );
                            setExtractedStream((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    url: lowerSrc.file,
                                    type: lowerSrc.type === 'hls' ? 'hls' : 'direct',
                                  }
                                : prev,
                            );
                            if (resumeTime > 2) {
                              window.setTimeout(() => {
                                try {
                                  if (videoRef.current && videoRef.current.readyState >= 1) {
                                    videoRef.current.currentTime = resumeTime;
                                  }
                                } catch {}
                              }, 450);
                            }
                          }
                        }
                      }
                    }}
                    onCanPlay={() => {
                      if (activeServerUrl && episode) {
                        void cloudCatalogService.recordServerOutcome(
                          {
                            url: episode.id || episode.link || '',
                            animeId: anime?._id || anime?.malId,
                            seasonNumber: episode?.seasonNumber || watchSeasonNum || 1,
                            episodeNum: episode?.num,
                          },
                          activeServerUrl,
                          true,
                        );
                      }
                    }}
                    onError={() => {
                      if (activeServerUrl && episode) {
                        void cloudCatalogService.recordServerOutcome(
                          {
                            url: episode.id || episode.link || '',
                            animeId: anime?._id || anime?.malId,
                            seasonNumber: episode?.seasonNumber || watchSeasonNum || 1,
                            episodeNum: episode?.num,
                          },
                          activeServerUrl,
                          false,
                        );
                      }
                      setExtractedStream(null);
                    }}
                    className="w-full h-full bg-black"
                  >
                    {Array.isArray(extractedStream.subtitles) &&
                      extractedStream.subtitles.map((sub, sIdx) => (
                        <track
                          key={`${sub.file}-${sIdx}`}
                          kind="subtitles"
                          src={sub.file}
                          srcLang={sub.lang || 'ar'}
                          label={sub.label || 'العربية'}
                          default={sIdx === 0}
                        />
                      ))}
                  </video>
                </div>
              ) : deadServerError ? (
                <div className="text-center px-4">
                  <div className="w-14 h-14 mx-auto rounded-full bg-red-500/10 border border-red-500/30 flex items-center justify-center mb-3">
                    <AlertCircle size={24} className="text-red-400" />
                  </div>
                  <p className="text-neutral-200 font-black text-xs sm:text-sm mb-1.5">
                    تعذر تشغيل هذا السيرفر لأن الملف غير متاح حالياً
                  </p>
                  <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2">
                    {(() => {
                      const nextCandidate = servers.find(
                        (s: any) =>
                          s &&
                          s.category !== 'download' &&
                          s.url &&
                          s.url !== activeServerUrl &&
                          !failedServerUrlsRef.current.has(s.url),
                      );
                      if (!nextCandidate?.url) return null;
                      return (
                        <button
                          type="button"
                          onClick={() => handleServerSelect(nextCandidate.url, true)}
                          className="px-3.5 py-1.5 rounded-xl bg-emerald-600/85 hover:bg-emerald-500 text-white text-xs font-black transition cursor-pointer"
                        >
                          تجربة سيرفر آخر
                        </button>
                      );
                    })()}
                    <button
                      type="button"
                      onClick={handleRefreshServers}
                      disabled={loadingServers}
                      className="px-3.5 py-1.5 rounded-xl bg-purple-600/80 hover:bg-purple-500 disabled:opacity-50 text-white text-xs font-black transition cursor-pointer"
                    >
                      تحديث السيرفرات
                    </button>
                    <button
                      type="button"
                      onClick={handleFetchBackupServers}
                      disabled={loadingBackupServers}
                      className="px-3.5 py-1.5 rounded-xl bg-amber-600/85 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-black flex items-center gap-1.5 transition cursor-pointer"
                    >
                      {loadingBackupServers && <Loader2 size={13} className="animate-spin" />}
                      <span>مصدر احتياطي</span>
                    </button>
                  </div>
                </div>
              ) : activeServerUrl ? (
                (() => {
                  const effectiveIframeTarget = resolvedIframeUrl || activeServerUrl;
                  const lowerSrv = effectiveIframeTarget.toLowerCase();
                  const isMegaMax = lowerSrv.includes('megamax') || lowerSrv.includes('share4max');
                  let iframeSrc = resolveApiUrl(effectiveIframeTarget);
                  if (isMegaMax) {
                    iframeSrc = iframeSrc.replace(/\/e\/([A-Za-z0-9_-]+)/i, '/iframe/$1');
                    if (!iframeSrc.includes('nt=')) {
                      iframeSrc += (iframeSrc.includes('?') ? '&' : '?') + 'nt=1';
                    }
                  }
                  const gDriveId =
                    effectiveIframeTarget.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)/i)?.[1] ||
                    effectiveIframeTarget.match(/(?:drive\.google\.com|drive\.usercontent\.google\.com|docs\.google\.com)\/.*?[?&]id=([A-Za-z0-9_-]+)/i)?.[1];
                  if (gDriveId) {
                    iframeSrc = `https://drive.google.com/file/d/${gDriveId}/preview`;
                  }
                  const isCleanTrustedHost =
                    lowerSrv.includes('vk.com') ||
                    lowerSrv.includes('vkvideo') ||
                    lowerSrv.includes('ok.ru') ||
                    lowerSrv.includes('dailymotion') ||
                    lowerSrv.includes('videa.hu') ||
                    lowerSrv.includes('drive.google') ||
                    lowerSrv.includes('drive.usercontent') ||
                    lowerSrv.includes('docs.google.com/file') ||
                    lowerSrv.includes('mega.nz') ||
                    isMegaMax ||
                    lowerSrv.includes('uqload') ||
                    lowerSrv.includes('sendvid') ||
                    lowerSrv.includes('mp4upload') ||
                    lowerSrv.includes('yourupload');

                  return (
                    <div className="w-full h-full relative bg-black">
                      <iframe
                        key={iframeSrc}
                        src={iframeSrc}
                        title={episode?.title || `الحلقة ${episode?.num}`}
                        className="w-full h-full border-0"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                        allowFullScreen
                        referrerPolicy="no-referrer"
                        sandbox={
                          isCleanTrustedHost
                            ? undefined
                            : 'allow-scripts allow-same-origin allow-forms allow-presentation allow-orientation-lock'
                        }
                      />
                    </div>
                  );
                })()
              ) : (
                <div className="text-center">
                  <div className="w-14 h-14 mx-auto rounded-full bg-neutral-900/80 border border-neutral-800 flex items-center justify-center mb-3">
                    <Play size={22} fill="currentColor" className="text-neutral-500 ml-1" />
                  </div>
                  <p className="text-neutral-500 font-bold text-xs sm:text-sm">لا تتوفر خيارات تشغيل حالياً</p>
                </div>
              )}
            </div>
          </div>
        </div>
        );
        })()}
      </div>

      {/* Info, Controls, Servers, Episodes & Chat Column */}
      <div
        className={
          isSplitWatchLayout
            ? `${display.isBookPosture ? 'col-span-6' : 'col-span-5 xl:col-span-4'} overflow-y-auto max-h-[calc(var(--vv-height,100dvh)-2.5rem)] pb-10 pr-1`
            : 'p-3.5 sm:p-4 flex-1 overflow-y-auto pb-24 transition-all duration-300'
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-black text-white leading-tight mb-1 tracking-tight">
                {episode?.title || `الحلقة ${episode?.num}`}
              </h1>
              <button
                type="button"
                onClick={() => {
                  void exitAnyFullscreenAndOrientation();
                  if (onAnimeClick) onAnimeClick();
                  else onBack();
                }}
                className="text-xs sm:text-sm text-neutral-400 hover:text-purple-400 font-bold transition inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Tv size={13} className="text-purple-400 shrink-0" />
                <span className="truncate">{anime?.title || 'أنمي'}</span>
                {anime?.seasonsList?.length > 1 ? ` • الموسم ${watchSeasonNum}` : ''}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!prevEpisode}
              onClick={() => {
                if (prevEpisode) {
                  setEpisode(prevEpisode);
                  if (onEpisodeSelect) onEpisodeSelect(prevEpisode);
                }
              }}
              className="px-3.5 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 disabled:opacity-35 disabled:pointer-events-none border border-neutral-800 text-xs font-black text-neutral-200 transition cursor-pointer"
            >
              الحلقة السابقة
            </button>
            <button
              type="button"
              disabled={!nextEpisode}
              onClick={() => {
                if (nextEpisode) {
                  setEpisode(nextEpisode);
                  if (onEpisodeSelect) onEpisodeSelect(nextEpisode);
                }
              }}
              className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-35 disabled:pointer-events-none text-xs font-black text-white shadow-md shadow-purple-600/20 transition cursor-pointer"
            >
              الحلقة التالية
            </button>
          </div>
        </div>

        {/* Quick Actions: External Player, Anime Page, External Download */}
        <div className="grid grid-cols-3 gap-2 mb-4">
          <button
            type="button"
            disabled={launchingExternalPlayer}
            onClick={() => openQualityPicker('play')}
            className="min-h-[48px] px-1.5 sm:px-3 py-2 rounded-xl bg-purple-500/15 hover:bg-purple-500/25 border border-purple-500/40 text-purple-100 text-[11px] sm:text-xs font-black flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 text-center leading-tight transition cursor-pointer disabled:opacity-60"
          >
            {launchingExternalPlayer ? (
              <Loader2 size={15} className="animate-spin text-purple-400 shrink-0" />
            ) : (
              <ExternalLink size={15} className="text-purple-400 shrink-0" />
            )}
            <span>المشغل الخارجي</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (onAnimeClick) onAnimeClick();
              else onBack();
            }}
            className="min-h-[48px] px-1.5 sm:px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-100 text-[11px] sm:text-xs font-black flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 text-center leading-tight transition cursor-pointer"
          >
            <Tv size={15} className="text-rose-400 shrink-0" />
            <span>صفحة الأنمي</span>
          </button>

          <button
            type="button"
            disabled={launchingExternalDownload}
            onClick={() => openQualityPicker('download')}
            className="min-h-[48px] px-1.5 sm:px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-100 text-[11px] sm:text-xs font-black flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 text-center leading-tight transition cursor-pointer disabled:opacity-60"
          >
            {launchingExternalDownload ? (
              <Loader2 size={15} className="animate-spin text-emerald-400 shrink-0" />
            ) : (
              <Download size={15} className="text-emerald-400 shrink-0" />
            )}
            <span>التنزيل الخارجي</span>
          </button>
        </div>

        {actionNotice && (
          <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-xs font-bold text-neutral-300 flex items-center justify-between gap-2">
            <span>{actionNotice}</span>
            <button
              type="button"
              onClick={() => setActionNotice(null)}
              className="text-neutral-500 hover:text-white text-xs font-black cursor-pointer"
            >
              إغلاق
            </button>
          </div>
        )}

        {/* Tabs */}
        <div className="flex bg-neutral-900/80 backdrop-blur-md rounded-xl p-1 mb-6 shadow-inner border border-neutral-800/50">
          <button 
            onClick={() => setActiveTab('episodes')}
            className={`flex-1 py-1.5 md:py-2.5 text-[10px] md:text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 transition-all duration-300 ${activeTab === 'episodes' ? 'bg-[#151515] text-white shadow-sm ring-1 ring-white/10' : 'text-neutral-500 hover:text-neutral-300'}`}
          >
            <ListVideo size={14} /> الحلقات
          </button>
          <button 
            onClick={() => setActiveTab('servers')}
            className={`flex-1 py-1.5 md:py-2.5 text-[10px] md:text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 transition-all duration-300 ${activeTab === 'servers' ? 'bg-[#151515] text-white shadow-sm ring-1 ring-white/10' : 'text-neutral-500 hover:text-neutral-300'}`}
          >
            <Server size={14} /> السيرفرات
          </button>
          <button 
            onClick={() => setActiveTab('comments')}
            className={`flex-1 overflow-hidden relative py-1.5 md:py-2.5 text-[10px] md:text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 transition-all duration-300 ${activeTab === 'comments' ? 'bg-[#151515] text-white shadow-sm ring-1 ring-white/10' : 'text-neutral-500 hover:text-neutral-300'}`}
          >
            <MessageSquare size={14} /> التعليقات
          </button>
        </div>

        {/* Active Tab Content */}
        <motion.div
           key={activeTab}
           initial={{ opacity: 0, y: 10 }}
           animate={{ opacity: 1, y: 0 }}
           transition={{ duration: 0.2 }}
        >
          {activeTab === 'comments' && (
             <div className="w-full">
               {userLevel < MIN_COMMENT_LEVEL ? (
                 <div className="bg-neutral-900/30 border border-neutral-800/50 rounded-2xl p-8 text-center flex flex-col items-center">
                    <Lock size={44} className="text-neutral-700 mb-3" />
                    <h3 className="text-white font-bold mb-1.5">غرفة الدردشة مقفلة</h3>
                    <p className="text-neutral-500 text-xs mb-4 max-w-sm leading-relaxed">
                      يجب أن تصل إلى المستوى {MIN_COMMENT_LEVEL} لفتح ميزة الدردشة والتعليق في غرف المشاهدة المباشرة للحلقات.
                    </p>
                    <span className="bg-neutral-800 text-neutral-400 text-[10px] font-black px-4 py-1.5 rounded-full border border-neutral-700/50">
                       مستواك الحالي: {userLevel}
                    </span>
                 </div>
               ) : (
                 <div className="bg-neutral-950/60 border border-neutral-900 rounded-2xl p-4 flex flex-col h-[500px]">
                    {/* Chat Header */}
                    <div className="flex items-center justify-between border-b border-neutral-900 pb-3 mb-3 shrink-0">
                       <div className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                          <span className="text-xs font-black text-white/95">الدردشة الحية للحلقة</span>
                       </div>
                       <span className="text-[10px] text-[#FF1744] font-bold bg-red-500/10 border border-red-500/20 px-2.5 py-1 rounded-full">
                          {liveComments.length} تعليق نشط
                       </span>
                    </div>

                    {/* Chat Message Scroll Panel */}
                    <div 
                      className="flex-1 overflow-y-auto space-y-4 mb-4 pr-1 scrollbar-thin scrollbar-thumb-neutral-800 scroll-smooth flex flex-col" 
                      dir="rtl"
                      ref={(el) => {
                        if (el) {
                          el.scrollTop = el.scrollHeight;
                        }
                      }}
                    >
                       {liveComments.length === 0 ? (
                         <div className="flex-1 flex flex-col items-center justify-center text-center p-6 my-auto">
                            <MessageSquare size={36} className="text-neutral-800 mb-3 animate-bounce" />
                            <h4 className="text-xs font-black text-neutral-400 mb-1">هدوء في الغرفة...</h4>
                            <p className="text-[10px] text-neutral-600 max-w-xs leading-relaxed">كن أول من يعلق أو يشارك أفكاره حول هذه الحلقة مع بقية المتابعين!</p>
                         </div>
                       ) : (
                         liveComments.map((chat: any, cIdx: number) => {
                           const chatAvatar = resolveStoreItemById(chat.equippedAvatar);
                           const chatFrame = resolveStoreItemById(chat.equippedFrame);
                           const chatTitle = resolveStoreItemById(chat.equippedTitle);
                           const chatBadge = resolveStoreItemById(chat.equippedBadge);
                           
                           return (
                             <div key={`${chat.id || cIdx}-${cIdx}`} className="flex gap-2.5 items-start group">
                                {/* Cosmetic Avatar Container */}
                                <UserAvatarWithFrame
                                  avatarUrl={chatAvatar?.img || chat.userPhotoUrl || "https://api.dicebear.com/7.x/avataaars/svg?seed=" + chat.userId}
                                  frame={chatFrame}
                                  sizeClass="w-8 h-8"
                                  imageStyle={chatAvatar?.imageStyle || ''}
                                  alt="chat-avatar"
                                  backdropClass="bg-neutral-900"
                                  fallbackBorderClass="border border-neutral-800"
                                  compact
                                />

                                {/* Message block */}
                                <div className="flex-1 text-right">
                                   <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className={`text-[11px] font-black ${chatTitle ? chatTitle.color : 'text-neutral-200'}`}>
                                         {chat.userDisplayName}
                                      </span>
                                      {chatBadge?.icon && (
                                         <span
                                           className="inline-flex items-center justify-center shrink-0"
                                           title={chatBadge.name}
                                           aria-label={chatBadge.name}
                                         >
                                            {React.createElement(chatBadge.icon, { size: 11, className: chatBadge.color })}
                                         </span>
                                      )}
                                      {chatTitle && (
                                         <span className={`text-[10px] font-bold ${chatTitle.color}`}>
                                            · {cleanTitleName(chatTitle.name)}
                                         </span>
                                      )}
                                   </div>
                                   
                                   <p className="text-xs text-neutral-300 mt-1 bg-neutral-900/40 p-2.5 rounded-2xl rounded-tr-none border border-neutral-900 inline-block max-w-full break-words leading-relaxed text-right">
                                      {chat.text}
                                   </p>
                                   
                                   {/* Micro interactions */}
                                   <div className={`flex items-center gap-3 mt-1.5 transition-opacity ${
                                     confirmDeleteChatId === chat.id ? 'opacity-100' : 'opacity-85 md:opacity-0 md:group-hover:opacity-100'
                                   }`}>
                                      <button 
                                        onClick={() => handleLikeComment(chat.id, chat.likes || 0)} 
                                        className="min-h-[32px] px-1.5 text-[10px] font-bold text-neutral-400 hover:text-blue-400 transition flex items-center gap-1 cursor-pointer tabular-nums"
                                      >
                                         <ThumbsUp size={11} /> {chat.likes || 0}
                                      </button>
                                      {isMod && (
                                         confirmDeleteChatId === chat.id ? (
                                           <div className="flex items-center gap-1.5">
                                             <span className="text-[10px] font-bold text-rose-400">تأكيد الحذف؟</span>
                                             <button
                                               onClick={() => handleDeleteComment(chat.id)}
                                               className="min-h-[28px] px-2 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-black cursor-pointer"
                                             >
                                               حذف
                                             </button>
                                             <button
                                               onClick={() => setConfirmDeleteChatId(null)}
                                               className="min-h-[28px] px-2 rounded-md bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-[10px] font-bold cursor-pointer"
                                             >
                                               إلغاء
                                             </button>
                                           </div>
                                         ) : (
                                           <button 
                                             onClick={() => setConfirmDeleteChatId(chat.id)} 
                                             className="min-h-[32px] px-1.5 text-[10px] font-bold text-neutral-400 hover:text-red-500 transition flex items-center gap-1 cursor-pointer"
                                           >
                                              <Trash2 size={11} /> حذف
                                           </button>
                                         )
                                      )}
                                   </div>
                                </div>
                             </div>
                           );
                         })
                       )}
                    </div>

                    {/* Message submission interface */}
                    <form onSubmit={handleSendChat} className="flex gap-2 mt-auto shrink-0 relative z-10">
                       <input 
                         type="text" 
                         value={newChatText}
                         onChange={e => setNewChatText(e.target.value)}
                         placeholder="اكتب رسالة لغرفة المشاهدة..." 
                         className="flex-1 bg-[#101010] border border-neutral-800 text-xs text-neutral-200 rounded-xl px-4 py-3 focus:outline-none focus:border-purple-600 transition text-right" 
                         disabled={sendingChat}
                       />
                       <button 
                         type="submit" 
                         disabled={sendingChat || !newChatText.trim()}
                         className="bg-purple-600 hover:bg-purple-700 disabled:opacity-40 text-white font-extrabold text-xs px-5 rounded-xl transition flex items-center justify-center shrink-0 shadow-lg shadow-purple-500/10"
                       >
                          {sendingChat ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                       </button>
                    </form>
                 </div>
               )}
             </div>
          )}

          {activeTab === 'episodes' && (
            <div className="space-y-3">
               {currentSeasonEpisodes.length > 8 && (
                 <div className="relative">
                   <input
                     type="text"
                     value={episodeSearchQuery}
                     onChange={(e) => setEpisodeSearchQuery(e.target.value)}
                     placeholder="ابحث برقم الحلقة للانتقال السريع..."
                     className="w-full bg-[#0d0d0d] border border-neutral-800 rounded-xl px-4 py-2.5 text-xs font-bold text-white placeholder-neutral-500 focus:outline-none focus:border-purple-500 transition text-right"
                   />
                 </div>
               )}

               <div className="grid gap-2 max-h-[420px] overflow-y-auto pr-1">
                 {currentSeasonEpisodes
                   .filter((ep: any) => {
                     if (!episodeSearchQuery.trim()) return true;
                     const q = episodeSearchQuery.trim().toLowerCase();
                     return String(ep.num || '').includes(q) || String(ep.title || '').toLowerCase().includes(q);
                   })
                   .map((ep: any, idx: number) => {
                     const isActive = ep.id === episode?.id || (String(ep.num) === String(episode?.num) && Number(ep.seasonNumber || 1) === Number(episode?.seasonNumber || 1));
                     return (
                       <button 
                         key={`${ep.id}-${idx}`}
                         onClick={() => setEpisode(ep)}
                         className={`flex items-center justify-between p-3.5 rounded-xl border transition-all duration-200 cursor-pointer ${isActive ? 'bg-purple-900/20 border-purple-500/50 ring-1 ring-purple-500/50 shadow-[0_0_15px_rgba(168,85,247,0.15)]' : 'bg-neutral-900/30 border-neutral-800/50 hover:bg-neutral-800/80 hover:border-neutral-700'}`}
                       >
                         <div className="flex items-center gap-3">
                           <div className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${isActive ? 'bg-purple-600 text-white shadow-md' : 'bg-neutral-800 text-neutral-400'}`}>
                             <Play size={14} fill={isActive ? "currentColor" : "none"} />
                           </div>
                           <div className="text-right">
                             <h4 className={`font-bold text-sm ${isActive ? 'text-purple-50' : 'text-neutral-200'}`}>
                               {ep.title || `الحلقة ${ep.num}`}
                             </h4>
                             <span className="text-[10px] text-neutral-400">
                               {anime?.seasonsList?.length > 1 ? `الموسم ${watchSeasonNum} • ` : ''}الحلقة {ep.num} مترجمة للعربية
                             </span>
                           </div>
                         </div>
                         {isActive && (
                           <span className="text-[10px] font-black bg-purple-600/20 text-purple-300 border border-purple-500/30 px-2.5 py-1 rounded-lg">
                             قيد التشغيل الآن
                           </span>
                         )}
                       </button>
                     );
                   })}
               </div>
            </div>
          )}

          {activeTab === 'servers' && (
            <div className="flex flex-col gap-4">
              {/* Sub-tabs selection */}
              <div className="grid grid-cols-2 bg-[#0a0a0a] border border-neutral-900 rounded-xl p-1">
                <button
                  type="button"
                  onClick={() => setServerSubTab('watch')}
                  className={`py-2 px-3 rounded-lg text-xs font-black transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    serverSubTab === 'watch' 
                      ? 'bg-purple-600 text-white shadow-lg shadow-purple-600/10' 
                      : 'text-neutral-400 hover:text-neutral-200 bg-transparent'
                  }`}
                >
                  <span className="text-sm">📺</span>
                  <span>مشاهدة</span>
                </button>
                <button
                  type="button"
                  onClick={() => setServerSubTab('download')}
                  className={`py-2 px-3 rounded-lg text-xs font-black transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    serverSubTab === 'download' 
                      ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/10' 
                      : 'text-neutral-400 hover:text-neutral-200 bg-transparent'
                  }`}
                >
                  <span className="text-sm">📥</span>
                  <span>تحميل</span>
                </button>
              </div>

              {serverSubTab === 'download' && (
                <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0d0d12] border border-neutral-800/80 rounded-xl p-3">
                  <button
                    type="button"
                    onClick={handleQueueCurrentEpisode}
                    className="min-h-[40px] flex-1 px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                  >
                    <FolderDown size={15} />
                    <span>إضافة لمدير التنزيلات</span>
                  </button>
                  {onOpenDownloads && (
                    <button
                      type="button"
                      onClick={onOpenDownloads}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-200 text-xs font-bold transition cursor-pointer whitespace-nowrap"
                    >
                      فتح المدير
                    </button>
                  )}
                </div>
              )}

              {loadingServers ? (
                <div className="flex flex-col items-center justify-center py-12 text-neutral-500 gap-3">
                   <div className="h-0.5 w-16 bg-neutral-800 rounded overflow-hidden">
                     <div className="h-full bg-purple-500 animate-pulse" style={{ width: '60%'}}></div>
                   </div>
                   <span className="text-xs font-bold tracking-wide">جاري تحميل خيارات المشاهدة...</span>
                </div>
              ) : (() => {
                const displayList = servers.filter(s => {
                  if (serverSubTab === 'download') {
                    return s.category === 'download';
                  } else {
                    return s.category !== 'download';
                  }
                });

                if (displayList.length === 0) {
                  return (
                    <div className="text-center text-neutral-400 font-bold p-8 border border-neutral-800/80 rounded-2xl bg-[#0f0f0f]/40 flex flex-col items-center gap-3">
                      <p>
                        {serverSubTab === 'download'
                          ? 'لا تتوفر روابط تحميل حالياً.'
                          : 'لا تتوفر خيارات مشاهدة لهذه الحلقة حالياً.'}
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={handleRefreshServers}
                          disabled={loadingServers}
                          className="min-h-[44px] px-4 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-white text-xs font-black flex items-center gap-2 transition cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw size={14} className={loadingServers ? 'animate-spin' : ''} />
                          <span>إعادة جلب الخيارات</span>
                        </button>
                        {serverSubTab === 'watch' && (
                          <button
                            type="button"
                            onClick={handleFetchBackupServers}
                            disabled={loadingBackupServers}
                            className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-600/20 hover:bg-amber-600/30 border border-amber-500/40 text-amber-200 text-xs font-black flex items-center gap-2 transition cursor-pointer disabled:opacity-50"
                          >
                            {loadingBackupServers ? <Loader2 size={14} className="animate-spin" /> : <Server size={14} />}
                            <span>مصدر احتياطي</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                }

                return (
                  <div className="space-y-3">
                    {serverSubTab === 'download' && downloadFeedback && (
                      <div
                        className={`p-3 rounded-xl text-xs font-bold flex flex-wrap items-center justify-between gap-2 border ${
                          downloadFeedback.type === 'success'
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                            : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {downloadFeedback.type === 'success' ? (
                            <Check size={15} className="shrink-0" />
                          ) : (
                            <AlertCircle size={15} className="shrink-0" />
                          )}
                          <span>{downloadFeedback.text}</span>
                        </div>
                        {downloadFeedback.actionUrl && (
                          <a
                            href={downloadFeedback.actionUrl}
                            download={
                              downloadFeedback.actionUrl.startsWith('blob:') || downloadFeedback.actionUrl.startsWith('/')
                                ? `${anime?.englishTitle || anime?.title || 'Anime'}-Ep-${episode?.num || 1}.mp4`
                                : undefined
                            }
                            onClick={(e) => {
                              if (downloadFeedback.actionUrl && /^https?:\/\//i.test(downloadFeedback.actionUrl)) {
                                e.preventDefault();
                                const dlLoc = resolveDownloadFolderLocation({
                                  itemType: 'episode',
                                  workTitle: anime?.title,
                                  englishTitle: anime?.englishTitle,
                                  romajiTitle: anime?.romajiTitle,
                                });
                                void openDownloadManager(
                                  downloadFeedback.actionUrl,
                                  `${anime?.englishTitle || anime?.title || 'Anime'}-Ep-${episode?.num || 1}.mp4`,
                                  'video/mp4',
                                  dlLoc.relativeDir
                                );
                              }
                            }}
                            target={downloadFeedback.actionUrl.startsWith('http') ? '_blank' : undefined}
                            rel="noopener noreferrer"
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black shrink-0 transition"
                          >
                            {downloadFeedback.actionLabel || 'حفظ الملف'}
                          </a>
                        )}
                      </div>
                    )}

                    <div className={`grid gap-2.5 ${display.isCoverScreen ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'}`}>
                      {displayList.map((s, i) => {
                        const isActive = activeServerUrl === s.url && serverSubTab === 'watch';
                        const mainName = getCleanServerMainName(s.serverName, s.url, i);
                        const isMulti = serverSubTab === 'watch' && isMultiQualityServer(s.serverName, s.url, s.quality);
                        const cleanQuality = getCleanQualityLabel(s.quality, isMulti);

                        let qualityBadgeColor = 'bg-amber-500/15 text-amber-400 border border-amber-500/30';
                        if (cleanQuality === 'متعدد') {
                          qualityBadgeColor = 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35';
                        } else if (cleanQuality === 'FHD') {
                          qualityBadgeColor = 'bg-red-500/15 text-red-400 border border-red-500/30';
                        } else if (cleanQuality === 'SD') {
                          qualityBadgeColor = 'bg-blue-500/15 text-blue-400 border border-blue-500/30';
                        }

                        if (serverSubTab === 'download') {
                          const isPrimaryDirect = s.url.startsWith('/api/anime/download');
                          const keyId = `dl_${i}_${s.url}`;
                          const isThisDownloading = downloadingKey === keyId;
                          return (
                            <div
                              key={i}
                              className={`w-full relative overflow-hidden rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 group transition-all duration-300 border ${
                                isPrimaryDirect
                                  ? 'col-span-2 bg-gradient-to-r from-indigo-950/40 via-purple-950/30 to-[#0f0f0f] border-indigo-500/40 shadow-lg shadow-indigo-950/20'
                                  : 'bg-[#0f0f0f] border-neutral-800/80 hover:bg-[#151515] hover:border-indigo-500/50'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className={`p-2.5 rounded-xl transition-colors shrink-0 ${
                                  isPrimaryDirect
                                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                                    : 'bg-neutral-800 text-indigo-400 group-hover:bg-indigo-600 group-hover:text-white'
                                }`}>
                                  <Download size={18} />
                                </div>
                                <div className="flex flex-col min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-black text-xs sm:text-sm text-neutral-100 group-hover:text-white truncate">
                                      {isPrimaryDirect ? 'تحميل مباشر' : mainName}
                                    </span>
                                    {isPrimaryDirect && (
                                      <span className="bg-amber-500/20 text-amber-300 text-[9px] font-black px-1.5 py-0.5 rounded border border-amber-500/30">
                                        موصى به
                                      </span>
                                    )}
                                  </div>
                                  <span className="text-[10px] text-neutral-400">
                                    {isPrimaryDirect ? 'تحميل الحلقة مباشرة بصيغة MP4' : 'تنزيل مباشر بصيغة MP4'}
                                  </span>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                                <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-md ${qualityBadgeColor}`}>
                                  {cleanQuality}
                                </span>

                                <button
                                  type="button"
                                  onClick={() => {
                                    const fullUrl = s.url.startsWith('/') ? `${window.location.origin}${s.url}` : s.url;
                                    if (navigator?.clipboard?.writeText) {
                                      navigator.clipboard.writeText(fullUrl).then(() => {
                                        setCopiedDownloadUrl(s.url);
                                        setTimeout(() => setCopiedDownloadUrl(null), 2000);
                                      }).catch(() => {});
                                    }
                                  }}
                                  className="p-2 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 transition border border-neutral-700/50 cursor-pointer"
                                  title="نسخ الرابط"
                                >
                                  {copiedDownloadUrl === s.url ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                                </button>

                                <button
                                  type="button"
                                  disabled={Boolean(downloadingKey)}
                                  onClick={() => handleDirectDownload(s.url, keyId)}
                                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white font-black text-xs transition shadow-md shadow-indigo-600/20 flex items-center gap-1.5 cursor-pointer"
                                >
                                  {isThisDownloading ? (
                                    <>
                                      <Loader2 size={14} className="animate-spin" />
                                      <span>جاري التجهيز...</span>
                                    </>
                                  ) : (
                                    <>
                                      <Download size={14} />
                                      <span>تنزيل</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            </div>
                          );
                        }

                      return (
                        <button
                          key={i}
                          type="button"
                          onClick={() => handleServerSelect(s.url, true)}
                          className={`w-full relative overflow-hidden rounded-xl p-3.5 flex items-center justify-between group transition-all duration-300 border cursor-pointer ${
                            isActive 
                              ? 'bg-purple-900/15 border-purple-500 ring-1 ring-purple-500 shadow-[0_0_20px_rgba(168,85,247,0.12)]'
                              : 'bg-[#0f0f0f] border-neutral-800/80 hover:bg-[#151515] hover:border-neutral-700'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className={`p-2 rounded-lg transition-colors shrink-0 ${
                              isActive 
                                ? 'bg-purple-500 shadow-lg shadow-purple-500/30 text-white' 
                                : 'bg-neutral-800 text-neutral-400 group-hover:bg-neutral-700 group-hover:text-white'
                            }`}>
                              <Server size={16} />
                            </div>
                            <span className={`font-black text-xs sm:text-sm truncate transition-colors ${
                              isActive ? 'text-white' : 'text-neutral-200 group-hover:text-white'
                            }`}>
                              {mainName}
                            </span>
                          </div>
                          <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-md shrink-0 ${qualityBadgeColor}`}>
                            {cleanQuality}
                          </span>
                        </button>
                      );
                    })}
                    </div>
                    {serverSubTab === 'watch' && (
                      <div className="pt-1 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-neutral-500">
                          {backupLoadedForEpKey === activeEpisodeKeyRef.current
                            ? 'تم دمج نتائج المصدر الاحتياطي'
                            : 'تواجه مشكلة في السيرفرات الحالية؟'}
                        </span>
                        <button
                          type="button"
                          onClick={handleFetchBackupServers}
                          disabled={loadingBackupServers}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/35 text-amber-300 text-xs font-black flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 shrink-0"
                        >
                          {loadingBackupServers ? (
                            <>
                              <Loader2 size={13} className="animate-spin" />
                              <span>جاري البحث...</span>
                            </>
                          ) : (
                            <>
                              <Server size={13} />
                              <span>مصدر احتياطي</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}
        </motion.div>
      </div>

      {/* Pre-redirect Quality Selection Modal */}
      {qualityPickerMode && (
        <div
          className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          dir="rtl"
          onClick={() => setQualityPickerMode(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full sm:max-w-md bg-[#101014] border-t sm:border border-neutral-800 rounded-t-2xl sm:rounded-2xl p-4 sm:p-5 shadow-2xl space-y-4"
            style={{ paddingBottom: 'calc(1rem + var(--safe-bottom, 0px))' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                    qualityPickerMode === 'play'
                      ? 'bg-purple-500/15 border-purple-500/35 text-purple-300'
                      : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                  }`}
                >
                  {qualityPickerMode === 'play' ? <ExternalLink size={18} /> : <Download size={18} />}
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-black text-white">
                    {qualityPickerMode === 'play'
                      ? 'اختر جودة التشغيل الخارجي'
                      : 'اختر جودة التنزيل الخارجي'}
                  </h3>
                  <p className="text-[11px] text-neutral-400 font-bold mt-0.5">
                    {episode?.title || `الحلقة ${episode?.num || 1}`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setQualityPickerMode(null)}
                aria-label="إغلاق"
                className="w-9 h-9 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-400 hover:text-white flex items-center justify-center transition cursor-pointer shrink-0"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-2">
              {(
                [
                  {
                    id: 'auto' as const,
                    title: 'تلقائي (أعلى جودة متاحة)',
                    subtitle: 'يختار أفضل وأسرع رابط متوفر للحلقة تلقائياً',
                    badge: 'تلقائي',
                    badgeClass: 'bg-purple-500/15 text-purple-300 border-purple-500/35',
                  },
                  {
                    id: 'FHD' as const,
                    title: 'جودة فائقة الوضوح • 1080p',
                    subtitle: 'أفضل تفاصيل للصورة (حجم أكبر)',
                    badge: 'FHD',
                    badgeClass: 'bg-red-500/15 text-red-300 border-red-500/35',
                  },
                  {
                    id: 'HD' as const,
                    title: 'جودة عالية متوازنة • 720p',
                    subtitle: 'وضوح ممتاز مع سرعة تحميل وتشغيل عالية',
                    badge: 'HD',
                    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
                  },
                  {
                    id: 'SD' as const,
                    title: 'جودة اقتصادية خفيفة • 480p',
                    subtitle: 'مناسبة لتوفير البيانات والإنترنت البطيء',
                    badge: 'SD',
                    badgeClass: 'bg-blue-500/15 text-blue-300 border-blue-500/35',
                  },
                ] as const
              ).map((opt) => {
                const isDetected =
                  opt.id !== 'auto' &&
                  (detectedQualityInfo.available.has(opt.id) || detectedQualityInfo.hasMulti);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      qualityPickerMode === 'play'
                        ? void handleLaunchExternalPlayer(opt.id)
                        : void handleLaunchExternalDownload(opt.id)
                    }
                    className={`w-full min-h-[54px] px-3.5 py-2.5 rounded-xl bg-neutral-900/90 hover:bg-neutral-800/90 border border-neutral-800 ${
                      qualityPickerMode === 'play'
                        ? 'hover:border-purple-500/50'
                        : 'hover:border-emerald-500/50'
                    } flex items-center justify-between gap-3 text-right transition cursor-pointer`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs sm:text-sm font-black text-white">
                          {opt.title}
                        </span>
                        {isDetected && (
                          <span className="text-[10px] font-bold text-emerald-400">
                            • متوفرة
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-neutral-400 font-medium mt-0.5">
                        {opt.subtitle}
                      </p>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-black border shrink-0 ${opt.badgeClass}`}
                    >
                      {opt.badge}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
}
