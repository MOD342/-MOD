import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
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
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { isStaffEmail } from '../services/moderationService';
import { recordEpisodeWatch } from '../services/gamificationService';
import { watchHistoryService } from '../services/listService';
import { recordUserEngagement } from '../services/vastVideoService';
import { recordTelemetryError } from '../utils/errorTelemetry';
import { db } from '../firebase';
import {
  collection,
  query,
  where,
  onSnapshot,
  addDoc,
  serverTimestamp,
  doc,
  updateDoc,
  increment
} from 'firebase/firestore';
import { cleanTitleName } from '../data/storeItems';
import { resolveStoreItemById } from '../services/storeCatalogService';
import UserAvatarWithFrame from '../components/UserAvatarWithFrame';
import NativeVideoGestureLayer, { type HlsQualityLevel } from '../components/NativeVideoGestureLayer';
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
import { requestSystemStoragePermission } from '../utils/systemPermissions';
import { downloadManagerService } from '../services/downloadManagerService';
import { useDeviceDisplay } from '../hooks/useDeviceDisplay';
import { computeCutoutBarGeometry } from '../utils/viewportMetrics';
import { isAnime4upVnxPlayerUrl, isDeadLegacyHostUrl, normalizeArabicHostName } from '../utils/arabicSourcesEdge';
import { REMOTE_ACTION_EVENT, type RemoteActionDetail } from '../utils/tvRemoteNavigation';
import { getUnifiedWorkTitle } from '../utils/animeTitleCleaner';
import {
  getAdaptiveNetworkProfile,
  pickBestAdaptiveMp4SourceIndex,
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
  const [discoveringMoreServers, setDiscoveringMoreServers] = useState(false);
  const [loadingBackupServers, setLoadingBackupServers] = useState(false);
  const [backupLoadedForEpKey, setBackupLoadedForEpKey] = useState<string | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [launchingExternalPlayer, setLaunchingExternalPlayer] = useState(false);
  const [launchingExternalDownload, setLaunchingExternalDownload] = useState(false);
  const [qualityPickerMode, setQualityPickerMode] = useState<'play' | 'download' | null>(null);
  const [downloadChoiceServer, setDownloadChoiceServer] = useState<{
    url: string;
    keyId: string;
    label: string;
    quality: string;
  } | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [downloadFeedback, setDownloadFeedback] = useState<{
    type: 'error' | 'success';
    text: string;
    actionUrl?: string;
    actionLabel?: string;
  } | null>(null);
  const activeBlobUrlRef = React.useRef<string | null>(null);
  const extractAbortRef = React.useRef<AbortController | null>(null);
  const discoveryAbortRef = React.useRef<AbortController | null>(null);
  const failedServerUrlsRef = React.useRef<Set<string>>(new Set());
  const serversRef = React.useRef<any[]>([]);
  const activeEpisodeKeyRef = React.useRef<string>('');
  const manualServerSelectedRef = React.useRef<boolean>(false);
  const autoBackupEpRef = React.useRef<string>('');
  const backupInFlightEpRef = React.useRef<string>('');
  const warmTimerRef = React.useRef<number | null>(null);
  const playerStageRef = React.useRef<HTMLDivElement | null>(null);
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const hlsInstanceRef = React.useRef<any>(null);
  const [preferDirectPlayer, setPreferDirectPlayer] = useState(true);
  const [hlsLevels, setHlsLevels] = useState<HlsQualityLevel[]>([]);
  const [selectedHlsLevel, setSelectedHlsLevel] = useState<number>(-1);
  const [isStageFullscreen, setIsStageFullscreen] = useState(false);
  const [iframeReloadSeed, setIframeReloadSeed] = useState(0);
  const { user, userData, userRole } = useAuth();
  const display = useDeviceDisplay();
  const unifiedAnimeTitle = getUnifiedWorkTitle(anime, 'أنمي');
  const [confirmDeleteChatId, setConfirmDeleteChatId] = useState<string | null>(null);
  const MIN_COMMENT_LEVEL = 5;
  const userLevel = userData?.level || 1;
  const isMod = userRole === 'owner' || userRole === 'admin' || userRole === 'moderator' || isStaffEmail(user?.email);

  // Real-time Watchroom Live Chat States
  const [liveComments, setLiveComments] = useState<any[]>([]);
  const [likedChatIds, setLikedChatIds] = useState<Record<string, boolean>>({});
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
          title: unifiedAnimeTitle,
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
      const serversCacheKey = `servers_v25_${epScopeKey}`;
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
        // Start playing the first reliable watch server immediately when caught; never interrupt an already-playing server
        if (!manualServerSelectedRef.current && (!initialized || (!initializedWithModern && listHasModern))) {
          initialized = true;
          if (listHasModern) initializedWithModern = true;
          const firstWatch = normalized.find((s: any) => s.category !== 'download') || normalized[0];
          if (firstWatch?.url) handleServerSelect(firstWatch.url, false, normalized);
        }
      };

      if (discoveryAbortRef.current) {
        try { discoveryAbortRef.current.abort(); } catch {}
      }
      const discoveryCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      discoveryAbortRef.current = discoveryCtrl;
      setDiscoveringMoreServers(true);

      void cloudCatalogService
        .getEpisodeServersProgressive(serverLookup, {
          signal: discoveryCtrl?.signal,
          onUpdate: (list, info) => {
            if (isCancelled || activeEpisodeKeyRef.current !== epScopeKey) return;
            if (Array.isArray(list) && list.length > 0) {
              applyResolvedServers(list);
            }
            if (info.completedSources >= info.totalSources) {
              setDiscoveringMoreServers(false);
            }
          },
        })
        .then((finalList) => {
          if (isCancelled || activeEpisodeKeyRef.current !== epScopeKey) return;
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
          if (discoveryAbortRef.current === discoveryCtrl) {
            discoveryAbortRef.current = null;
          }
          if (!isCancelled) {
            setLoadingServers(false);
            setDiscoveringMoreServers(false);
          }
        });
    }

    return () => {
      isCancelled = true;
      if (discoveryAbortRef.current) {
        try { discoveryAbortRef.current.abort(); } catch {}
        discoveryAbortRef.current = null;
      }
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
    const t = String(srv?.type || '').toLowerCase();
    if (isDeadLegacyHostUrl(u)) return -100;
    // Always prefer clean, ad-free direct native video streams (MP4/HLS) above iframe embeds
    if (t === 'direct' || u.includes('/api/anime/stream-proxy') || /\.(mp4|webm|mkv)(\?|$)/i.test(u)) return 200;
    if (t === 'hls' || /\.m3u8(\?|$)/i.test(u)) return 190;
    // Clean official multi-quality players with minimal/no popups
    if (n.includes('vk') || u.includes('vk.com') || u.includes('vkvideo')) return 140;
    if (n.includes('ok.ru') || u.includes('ok.ru')) return 134;
    if (n.includes('videa') || u.includes('videa')) return 132;
    if (n.includes('dailymotion') || u.includes('dailymotion')) return 128;
    if (n.includes('megamax') || u.includes('megamax') || u.includes('share4max')) return 124;
    // VnxPlayer hosts send CSP frame-ancestors blocking external iframes; rank below reliable embeddable hosts
    if (isAnime4upVnxPlayerUrl(u)) return 76;
    if (n.includes('مشغل مباشر s1')) return 118;
    if (n.includes('مشغل مباشر s2')) return 114;
    if (n.includes('مشغل مباشر') || n.includes('مشغل سحابي')) return 110;
    if (n.includes('sendvid') || u.includes('sendvid')) return 106;
    if (n.includes('mp4upload') || u.includes('mp4upload')) return 104;
    if (n.includes('drive') || u.includes('drive.google')) return 100;
    if (n.includes('mega') && !n.includes('megamax') && !u.includes('share4max')) return 92;
    // Popup-heavy third-party hosts strictly below clean hosts
    if (n.includes('streamwish') || u.includes('asnwish') || u.includes('filemoon')) return 48;
    if (n.includes('dood') || u.includes('dood') || u.includes('d000d') || u.includes('playmogo')) return 40;
    if (n.includes('voe') || u.includes('voe.')) return 36;
    if (n.includes('vidmoly') || u.includes('vidmoly')) return 30;
    if (n.includes('uqload') || u.includes('uqload')) return 18;
    if (n.includes('sibnet') || u.includes('sibnet')) return 10;
    return 55;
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

  // Follow device sensor orientation naturally during fullscreen (no forced upside-down landscape lock)
  useEffect(() => {
    const syncFsState = () => {
      const fsEl = document.fullscreenElement || (document as any).webkitFullscreenElement;
      setIsStageFullscreen(Boolean(fsEl));
      try {
        (screen?.orientation as any)?.unlock?.();
      } catch (_) {}
    };
    document.addEventListener('fullscreenchange', syncFsState);
    document.addEventListener('webkitfullscreenchange', syncFsState);
    return () => {
      document.removeEventListener('fullscreenchange', syncFsState);
      document.removeEventListener('webkitfullscreenchange', syncFsState);
    };
  }, []);

  // Attach hls.js lazily for .m3u8 streams on Android WebView, Chrome, Firefox, and Edge
  useEffect(() => {
    const prev = hlsInstanceRef.current;
    if (prev) {
      try { prev.destroy(); } catch {}
      hlsInstanceRef.current = null;
    }
    setHlsLevels([]);
    setSelectedHlsLevel(-1);
    const videoEl = videoRef.current;
    const streamUrl = extractedStream?.url || '';
    const isHls = extractedStream?.type === 'hls' && Boolean(streamUrl);
    if (!isHls || !videoEl) return;

    const hasNativeHls = Boolean(videoEl.canPlayType('application/vnd.apple.mpegurl'));
    if (hasNativeHls) {
      videoEl.src = streamUrl;
      return;
    }

    let cancelled = false;
    let netRetries = 0;
    let mediaRetries = 0;

    void import('hls.js')
      .then((mod) => {
        if (cancelled || !videoRef.current) return;
        const HlsCtor: any = mod.default || (mod as any).Hls;
        if (!HlsCtor || !HlsCtor.isSupported()) {
          if (resolvedIframeUrl || activeServerUrl) {
            setPreferDirectPlayer(false);
          }
          return;
        }
        const hls = new HlsCtor({
          enableWorker: true,
          lowLatencyMode: false,
          backBufferLength: 60,
          fragLoadingMaxRetry: 3,
          manifestLoadingMaxRetry: 2,
          manifestLoadingTimeOut: 12000,
        });
        hlsInstanceRef.current = hls;
        hls.loadSource(streamUrl);
        hls.attachMedia(videoRef.current);
        hls.on(HlsCtor.Events.MANIFEST_PARSED, () => {
          if (cancelled) return;
          try {
            const rawLevels: any[] = Array.isArray(hls.levels) ? hls.levels : [];
            const seenHeights = new Set<number>();
            const parsed: HlsQualityLevel[] = rawLevels
              .map((lvl, index) => ({
                index,
                height: Number(lvl?.height || 0),
                bitrate: Number(lvl?.bitrate || 0),
              }))
              .filter((lvl) => lvl.height > 0)
              .sort((a, b) => b.height - a.height || b.bitrate - a.bitrate)
              .filter((lvl) => {
                if (seenHeights.has(lvl.height)) return false;
                seenHeights.add(lvl.height);
                return true;
              });
            setHlsLevels(parsed);
            if (parsed.length > 1) {
              let preferred = '';
              try {
                preferred = String(
                  localStorage.getItem('otakuhub_preferred_download_quality_v1') || '',
                ).toUpperCase();
              } catch {}
              const targetHeight =
                preferred.includes('1080') || preferred === 'FHD'
                  ? 1080
                  : preferred.includes('720') || preferred === 'HD'
                    ? 720
                    : preferred.includes('480') || preferred === 'SD'
                      ? 480
                      : 0;
              if (targetHeight > 0) {
                const best = parsed.reduce((acc, cur) =>
                  Math.abs(cur.height - targetHeight) < Math.abs(acc.height - targetHeight) ? cur : acc,
                );
                if (best && Math.abs(best.height - targetHeight) <= 180) {
                  hls.currentLevel = best.index;
                  setSelectedHlsLevel(best.index);
                }
              }
            }
          } catch {}
          void videoRef.current?.play().catch(() => {});
        });
        hls.on(HlsCtor.Events.ERROR, (_ev: any, data: any) => {
          if (cancelled || !data?.fatal) return;
          if (data.type === HlsCtor.ErrorTypes.NETWORK_ERROR && netRetries < 1) {
            netRetries++;
            hls.startLoad();
            return;
          }
          if (data.type === HlsCtor.ErrorTypes.MEDIA_ERROR && mediaRetries < 1) {
            mediaRetries++;
            hls.recoverMediaError();
            return;
          }
          recordTelemetryError({
            source: 'network',
            severity: 'warning',
            title: 'تعذر تشغيل بث HLS المباشر',
            message: String(data?.details || data?.type || 'Fatal HLS error'),
            url: streamUrl,
          });
          try { hls.destroy(); } catch {}
          hlsInstanceRef.current = null;
          if (resolvedIframeUrl || activeServerUrl) {
            setPreferDirectPlayer(false);
            setActionNotice('تعذر بث HLS المباشر، تم التحويل إلى مشغل السيرفر المدمج.');
          }
        });
      })
      .catch(() => {
        if (!cancelled && (resolvedIframeUrl || activeServerUrl)) {
          setPreferDirectPlayer(false);
        }
      });

    return () => {
      cancelled = true;
      if (hlsInstanceRef.current) {
        try { hlsInstanceRef.current.destroy(); } catch {}
        hlsInstanceRef.current = null;
      }
    };
  }, [extractedStream?.url, extractedStream?.type, preferDirectPlayer, iframeReloadSeed, resolvedIframeUrl, activeServerUrl]);

  // Mark meaningful app engagement once the user actually opens an episode to watch
  useEffect(() => {
    if (episode?.id) {
      recordUserEngagement();
    }
  }, [episode?.id]);

  // Auto-failover stall watchdog: if a direct MP4/HLS stream hangs with no frame after 9s, switch automatically
  useEffect(() => {
    if (!preferDirectPlayer || !extractedStream?.url || deadServerError || extractingStream) return;
    const stallTimer = window.setTimeout(() => {
      const el = videoRef.current;
      if (!el || el.readyState >= 2 || el.currentTime > 0.25) return;
      if (resolvedIframeUrl) {
        setPreferDirectPlayer(false);
        setActionNotice('تأخر البث المباشر، تم التحويل تلقائياً إلى مشغل السيرفر المدمج.');
        return;
      }
      if (!activeServerUrl) return;
      const failedUrl = String(activeServerUrl);
      failedServerUrlsRef.current.add(failedUrl);
      const pool = serversRef.current || servers;
      const nextWatch = pool.find(
        (s: any) => s && s.category !== 'download' && s.url && !failedServerUrlsRef.current.has(s.url),
      );
      if (nextWatch?.url) {
        manualServerSelectedRef.current = false;
        setActionNotice(`تأخر السيرفر الحالي، تم التبديل تلقائياً إلى «${nextWatch.name || 'سيرفر بديل'}».`);
        handleServerSelect(nextWatch.url, false, pool);
      }
    }, 9000);
    return () => window.clearTimeout(stallTimer);
  }, [preferDirectPlayer, extractedStream?.url, deadServerError, extractingStream, resolvedIframeUrl, activeServerUrl, iframeReloadSeed]);

  const handleSelectHlsLevel = React.useCallback((levelIndex: number) => {
    setSelectedHlsLevel(levelIndex);
    const hls = hlsInstanceRef.current;
    if (hls) {
      try {
        hls.currentLevel = levelIndex;
      } catch {}
    }
  }, []);

  const toggleStageFullscreen = React.useCallback(async () => {
    const stage = playerStageRef.current;
    if (!stage) return;
    try {
      const fsEl = document.fullscreenElement || (document as any).webkitFullscreenElement;
      if (fsEl) {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if ((document as any).webkitExitFullscreen) (document as any).webkitExitFullscreen();
      } else {
        if (stage.requestFullscreen) await stage.requestFullscreen();
        else if ((stage as any).webkitRequestFullscreen) (stage as any).webkitRequestFullscreen();
      }
    } catch (_) {}
    try {
      (screen?.orientation as any)?.unlock?.();
    } catch (_) {}
  }, []);

  const handleSafeBack = React.useCallback(() => {
    try {
      (document.activeElement as HTMLElement | null)?.blur?.();
      window.focus?.();
    } catch (_) {}
    onBack();
  }, [onBack]);

  const handleRefreshServers = () => {
    if (!episode || loadingServers) return;
    failedServerUrlsRef.current.clear();
    manualServerSelectedRef.current = false;
    setResolvedIframeUrl(null);
    setDeadServerError(false);
    setBackupLoadedForEpKey(null);
    const activeSeasonNumber = episode?.seasonNumber || watchSeasonNum || 1;
    const epScopeKey = `${anime?._id || 'unknown'}_s_${activeSeasonNumber}_ep_${episode?.num || episode?.id || '1'}`;
    const serversCacheKey = `servers_v25_${epScopeKey}`;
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
    if (discoveryAbortRef.current) {
      try { discoveryAbortRef.current.abort(); } catch {}
    }
    const refreshCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    discoveryAbortRef.current = refreshCtrl;
    setLoadingServers(true);
    setDiscoveringMoreServers(true);
    setActionNotice(null);
    let refreshInitialized = false;
    const refreshWatchdog = window.setTimeout(() => {
      if (activeEpisodeKeyRef.current === epScopeKey) {
        setLoadingServers(false);
      }
    }, 9000);
    void cloudCatalogService
      .getEpisodeServersProgressive(lookupParams, {
        forceRefresh: true,
        signal: refreshCtrl?.signal,
        onUpdate: (list, info) => {
          if (activeEpisodeKeyRef.current !== epScopeKey) return;
          if (Array.isArray(list) && list.length > 0) {
            const normalized = normalizeWatchServersList(list);
            serversRef.current = normalized;
            setServers(normalized);
            setLoadingServers(false);
            const listHasModern = normalized.some((s: any) => {
              if (!s || s.category === 'download' || !s.url) return false;
              if (isDeadLegacyHostUrl(String(s.url))) return false;
              const h = `${s.serverName || ''} ${s.url || ''}`.toLowerCase();
              return !h.includes('sibnet');
            });
            if (listHasModern) {
              clientCache.set(serversCacheKey, normalized, 2 * 60 * 60 * 1000);
            }
            if (!refreshInitialized && !manualServerSelectedRef.current) {
              refreshInitialized = true;
              const firstWatch = normalized.find((s: any) => s.category !== 'download') || normalized[0];
              if (firstWatch?.url) handleServerSelect(firstWatch.url, false, normalized);
            }
          }
          if (info.completedSources >= info.totalSources) {
            setDiscoveringMoreServers(false);
          }
        },
      })
      .then((list) => {
        if (activeEpisodeKeyRef.current !== epScopeKey) return;
        if (!Array.isArray(list) || list.length === 0) {
          if (!refreshInitialized) {
            serversRef.current = [];
            setServers([]);
          }
        }
      })
      .catch(console.error)
      .finally(() => {
        window.clearTimeout(refreshWatchdog);
        if (discoveryAbortRef.current === refreshCtrl) {
          discoveryAbortRef.current = null;
        }
        if (activeEpisodeKeyRef.current === epScopeKey) {
          setLoadingServers(false);
          setDiscoveringMoreServers(false);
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

    const serversCacheKey = `servers_v25_${epScopeKey}`;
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
      .fetchBackupEpisodeServersWithMeta(lookupParams)
      .then(({ servers: backupList, meta: backupMeta }) => {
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
              : `تم إضافة ${newWatchServers.length} سيرفر جديد من المصدر الاحتياطي.`,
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
            const checked = backupMeta?.sourcesChecked ?? 0;
            const skipped = backupMeta?.circuitSkipped ?? 0;
            const timedOut = backupMeta?.timedOutCount ?? 0;
            const extraBits: string[] = [];
            if (checked > 0) extraBits.push(`فُحص ${checked} مصادر`);
            if (timedOut > 0) extraBits.push(`تأخر ${timedOut}`);
            if (skipped > 0) extraBits.push(`${skipped} متوقفة مؤقتاً`);
            const detail = extraBits.length > 0 ? ` (${extraBits.join('، ')})` : '';
            setActionNotice(`لا توجد سيرفرات إضافية مختلفة عن القائمة الحالية${detail}.`);
          }
        }
      })
      .catch((backupErr: any) => {
        recordTelemetryError({
          source: 'scraper',
          severity: 'warning',
          title: 'فشل جلب السيرفرات الاحتياطية',
          message: backupErr?.message || String(backupErr || 'Backup server fetch failed'),
          url: String(activeServerUrl || ''),
        });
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
    setPreferDirectPlayer(true);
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

    // Keep VK Video / Dailymotion / OK.ru / Videa inside their clean native multi-quality iframe players.
    // OK.ru & Videa sign direct CDN links to the extractor IP (403 on user's phone) and Videa serves VP9/WebM
    // for 480p/1080p, whereas their official embeds have no X-Frame-Options/frame-ancestors restrictions.
    const keepNativeMultiIframe =
      lower.includes('vk.com') ||
      lower.includes('vkvideo') ||
      lower.includes('dailymotion') ||
      lower.includes('ok.ru') ||
      lower.includes('videa.hu');

    const isExtractableHost =
      !keepNativeMultiIframe &&
      (isAnime4upVnxPlayerUrl(lower) ||
        lower.includes('player-gateway') ||
        lower.includes('drive.google') ||
        lower.includes('drive.usercontent') ||
        lower.includes('docs.google.com/file') ||
        lower.includes('gdrive') ||
        lower.includes('4shared') ||
        lower.includes('megamax') ||
        lower.includes('share4max') ||
        lower.includes('sendvid') ||
        lower.includes('mp4upload') ||
        lower.includes('yourupload') ||
        lower.includes('vidmoly') ||
        lower.includes('mixdrop') ||
        lower.includes('vidoza') ||
        lower.includes('filemoon') ||
        lower.includes('filelions') ||
        lower.includes('vidhide') ||
        lower.includes('dood') ||
        lower.includes('d000d') ||
        lower.includes('d0o0d') ||
        lower.includes('ds2play') ||
        lower.includes('playmogo') ||
        lower.includes('voe.') ||
        lower.includes('lulustream') ||
        lower.includes('luluvid') ||
        lower.includes('morencius') ||
        lower.includes('earnvids') ||
        lower.includes('asnwish') ||
        lower.includes('streamwish') ||
        lower.includes('wishfast') ||
        lower.includes('embedwish') ||
        lower.includes('awish') ||
        lower.includes('swish') ||
        lower.includes('sfastwish') ||
        lower.includes('flaswish') ||
        lower.includes('obeywish') ||
        lower.includes('cdnwish') ||
        lower.includes('hgcloud') ||
        lower.includes('dhcplay') ||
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
      // Generous timeout so direct HLS/MP4 extraction completes instead of falling back to blocked iframes
      const extractTimeoutMs =
        lower.includes('megamax') || lower.includes('share4max') ? 7500 : 8500;
      let didTimeout = false;
      const extractTimer = window.setTimeout(() => {
        didTimeout = true;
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
              setActionNotice('هذا السيرفر لا يعمل حالياً، جرّب سيرفراً آخر من القائمة أدناه.');
              setDeadServerError(true);
              setExtractingStream(false);
              return;
            }
            const pool = explicitServersList || serversRef.current || servers;
            const maxAutoAttempts = Math.min(8, Math.max(4, pool.filter((s: any) => s && s.category !== 'download').length));
            const nextWatch = failedServerUrlsRef.current.size < maxAutoAttempts
              ? pool.find(
                  (s: any) => s && s.category !== 'download' && s.url && !failedServerUrlsRef.current.has(s.url),
                )
              : null;
            if (nextWatch?.url) {
              const failedName = pool.find((s: any) => s?.url === url)?.name || 'السيرفر الحالي';
              const nextName = nextWatch.name || 'سيرفر بديل';
              setActionNotice(`تعذر تشغيل «${failedName}»، تم التبديل تلقائياً إلى «${nextName}».`);
              handleServerSelect(nextWatch.url, false, pool);
            } else if (
              activeEpisodeKeyRef.current === epScopeSnapshot &&
              autoBackupEpRef.current !== epScopeSnapshot &&
              backupLoadedForEpKey !== epScopeSnapshot &&
              !loadingBackupServers
            ) {
              autoBackupEpRef.current = epScopeSnapshot;
              setDeadServerError(false);
              setActionNotice('السيرفرات الحالية غير متاحة، جاري البحث تلقائياً عن مصدر بديل...');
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
            const initialIdx =
              streamType === 'direct' && mappedSources.length > 1
                ? pickBestAdaptiveMp4SourceIndex(mappedSources, netProf)
                : 0;
            const initialFile = mappedSources[initialIdx]?.file || ensureProxiedStreamUrl(directUrl);
            const initialType =
              mappedSources[initialIdx]?.type === 'hls' ? 'hls' : streamType;
            setExtractedStream({
              url: initialFile,
              type: initialType,
              sources: mappedSources,
              subtitles: rawSubtitles.filter(
                (sub: any) => sub && typeof sub.file === 'string' && (sub.file.startsWith('http') || sub.file.startsWith('/api/')),
              ),
            });
            scheduleNextServerWarm(url, explicitServersList || serversRef.current || servers, epScopeSnapshot);
          } else if (isAnime4upVnxPlayerUrl(url)) {
            // Unextracted VnxPlayer cannot play inside an iframe (CSP frame-ancestors); auto-switch to next server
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
            if (!userInitiated) {
              const pool = explicitServersList || serversRef.current || servers;
              const nextWatch = pool.find(
                (s: any) => s && s.category !== 'download' && s.url && !failedServerUrlsRef.current.has(s.url),
              );
              if (nextWatch?.url) {
                const failedName = pool.find((s: any) => s?.url === url)?.name || 'السيرفر الحالي';
                const nextName = nextWatch.name || 'سيرفر بديل';
                setActionNotice(`تعذر تشغيل «${failedName}»، تم التبديل تلقائياً إلى «${nextName}».`);
                handleServerSelect(nextWatch.url, false, pool);
                return;
              }
              if (
                activeEpisodeKeyRef.current === epScopeSnapshot &&
                autoBackupEpRef.current !== epScopeSnapshot &&
                backupLoadedForEpKey !== epScopeSnapshot &&
                !loadingBackupServers
              ) {
                autoBackupEpRef.current = epScopeSnapshot;
                setDeadServerError(false);
                setActionNotice('السيرفرات الحالية غير متاحة، جاري البحث تلقائياً عن مصدر بديل...');
                handleFetchBackupServers(true);
                return;
              }
            }
            setDeadServerError(true);
            setExtractingStream(false);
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
        .catch((extractErr: any) => {
          if (didTimeout && activeEpisodeKeyRef.current === epScopeSnapshot && extractAbortRef.current === ctrl) {
            if (isAnime4upVnxPlayerUrl(url)) {
              failedServerUrlsRef.current.add(url);
              const pool = explicitServersList || serversRef.current || servers;
              const nextWatch = pool.find(
                (s: any) => s && s.category !== 'download' && s.url && !failedServerUrlsRef.current.has(s.url),
              );
              if (nextWatch?.url && !userInitiated) {
                setActionNotice(`تأخر السيرفر الحالي، تم التبديل تلقائياً إلى «${nextWatch.name || 'سيرفر بديل'}».`);
                handleServerSelect(nextWatch.url, false, pool);
                return;
              }
              setActionNotice('تأخر هذا السيرفر عن الاستجابة، جرّب سيرفراً آخر من القائمة أدناه.');
              setDeadServerError(true);
            } else {
              setActionNotice('تأخر استخراج البث المباشر — تم التبديل إلى مشغل السيرفر فوراً.');
            }
            return;
          }
          const msg = String(extractErr?.message || extractErr || '');
          if (extractErr?.name !== 'AbortError' && !msg.toLowerCase().includes('abort')) {
            recordTelemetryError({
              source: 'scraper',
              severity: 'warning',
              title: 'فشل استخراج رابط التشغيل المباشر',
              message: msg || 'Stream extraction error',
              url: String(url || ''),
            });
          }
        })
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
      workTitle: unifiedAnimeTitle,
      englishTitle: anime?.englishTitle,
      romajiTitle: anime?.romajiTitle,
    });
    const saveRes = await saveBlobToStructuredDownloads(
      {
        itemType: 'episode',
        workTitle: unifiedAnimeTitle,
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
    void requestSystemStoragePermission();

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
            workTitle: unifiedAnimeTitle,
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
    } catch (dlErr: any) {
      recordTelemetryError({
        source: 'network',
        severity: 'error',
        title: 'فشل تحميل الحلقة',
        message: dlErr?.message || String(dlErr || 'Episode download error'),
      });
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

  const scoreServerForExternal = (url: string, serverName?: string, mode: 'play' | 'download' = 'play'): number => {
    const low = `${String(url || '')} ${String(serverName || '')}`.toLowerCase();
    let score = 0;
    if (low.startsWith('/api/anime/download')) score += mode === 'download' ? 120 : 20;
    if (/\.(mp4|m3u8|mkv)(\?|$)/i.test(low)) score += 95;
    if (low.includes('mp4upload')) score += 85;
    if (low.includes('ok.ru') || low.includes('odnoklassniki')) score += 80;
    if (low.includes('vk.com') || low.includes('vkvideo')) score += 78;
    if (low.includes('pixeldrain') || low.includes('gofile') || low.includes('mediafire') || low.includes('drive.google')) {
      score += mode === 'download' ? 88 : 50;
    }
    if (low.includes('megamax')) score += 72;
    if (low.includes('vidmoly') || low.includes('uqload') || low.includes('sibnet')) score += 68;
    if (low.includes('dailymotion') || low.includes('videa')) score += 62;
    if (low.includes('streamwish') || low.includes('filemoon') || low.includes('mixdrop') || low.includes('sendvid') || low.includes('dood')) {
      score += 55;
    }
    if (low.includes('streamtape')) score += 45;
    if (low.includes('mega.nz')) score += mode === 'download' ? 35 : -20;
    return score;
  };

  const getQualityMatchScoreForExternal = (
    rawQuality: string | undefined,
    selectedQuality: 'auto' | 'FHD' | 'HD' | 'SD',
  ): number => {
    if (selectedQuality === 'auto') return 0;
    const up = String(rawQuality || '').toUpperCase();
    const tier =
      up.includes('1080') || up.includes('FHD') || up.includes('FULL')
        ? 'FHD'
        : up.includes('480') || up.includes('360') || up.includes('SD') || up.includes('LOW')
          ? 'SD'
          : up.includes('720') || up.includes('HD')
            ? 'HD'
            : null;
    if (!tier) return 80;
    if (tier === selectedQuality) return 1000;
    if (selectedQuality === 'FHD') return tier === 'HD' ? 450 : 200;
    if (selectedQuality === 'HD') return tier === 'FHD' ? 480 : 440;
    return tier === 'HD' ? 450 : 200;
  };

  const buildRankedExternalServers = (
    mode: 'play' | 'download',
    selectedQuality: 'auto' | 'FHD' | 'HD' | 'SD' = 'auto',
  ) => {
    const primary = servers.filter((s) =>
      mode === 'download' ? s.category === 'download' : s.category !== 'download',
    );
    const secondary = servers.filter((s) =>
      mode === 'download' ? s.category !== 'download' : s.category === 'download',
    );
    const sortFn = (a: any, b: any) => {
      const qDiff =
        getQualityMatchScoreForExternal(b.quality, selectedQuality) -
        getQualityMatchScoreForExternal(a.quality, selectedQuality);
      if (qDiff !== 0) return qDiff;
      return scoreServerForExternal(b.url, b.serverName, mode) - scoreServerForExternal(a.url, a.serverName, mode);
    };
    const ordered =
      selectedQuality !== 'auto'
        ? [...servers].sort((a, b) => {
            const qDiff =
              getQualityMatchScoreForExternal(b.quality, selectedQuality) -
              getQualityMatchScoreForExternal(a.quality, selectedQuality);
            if (qDiff !== 0) return qDiff;
            const catA = mode === 'download' ? (a.category === 'download' ? 1 : 0) : (a.category !== 'download' ? 1 : 0);
            const catB = mode === 'download' ? (b.category === 'download' ? 1 : 0) : (b.category !== 'download' ? 1 : 0);
            if (catB !== catA) return catB - catA;
            return scoreServerForExternal(b.url, b.serverName, mode) - scoreServerForExternal(a.url, a.serverName, mode);
          })
        : [...primary.sort(sortFn), ...secondary.sort(sortFn)];
    const seen = new Set<string>();
    const unique: typeof ordered = [];
    for (const s of ordered) {
      const u = String(s?.url || '').trim();
      if (!u || seen.has(u)) continue;
      seen.add(u);
      unique.push(s);
    }
    return unique;
  };

  const handleLaunchExternalPlayer = async (selectedQuality: 'auto' | 'FHD' | 'HD' | 'SD' = 'auto') => {
    if (launchingExternalPlayer) return;
    setQualityPickerMode(null);
    setActionNotice(null);
    try {
      localStorage.setItem('otakuhub_preferred_download_quality_v1', selectedQuality);
    } catch {}

    // Strictly scan all episode servers independently — never follow the currently selected iframe server
    const rankedServers = buildRankedExternalServers('play', selectedQuality);
    const candidates = rankedServers.map((s) => String(s.url)).filter(Boolean);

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
          serverCandidates: rankedServers.map((s) => ({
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
      const epTitle = `${unifiedAnimeTitle} - ${episode?.title || `الحلقة ${episode?.num || 1}`}`;
      if (data?.success && data?.streamUrl) {
        if (
          selectedQuality !== 'auto' &&
          (data.usedFallbackQuality || (data.resolvedQuality && data.resolvedQuality !== selectedQuality))
        ) {
          setActionNotice(`تم التشغيل بأقرب جودة متوفرة (${data.resolvedQuality}).`);
        }
        const targetUrl = resolveAbsoluteApiUrlForExternalIntent(data.streamUrl);
        await openExternalPlayer(targetUrl, epTitle, data.mimeType || 'video/*');
      } else {
        const directFallback = rankedServers.find((s) => /\.(mp4|m3u8|mkv)(\?|$)/i.test(String(s.url || '')))?.url;
        if (directFallback) {
          await openExternalPlayer(resolveAbsoluteApiUrlForExternalIntent(String(directFallback)), epTitle, 'video/*');
        } else {
          setActionNotice('تعذر استخراج رابط تشغيل خارجي مباشر من السيرفرات المتاحة.');
        }
      }
    } catch {
      const directFallback = rankedServers.find((s) => /\.(mp4|m3u8|mkv)(\?|$)/i.test(String(s.url || '')))?.url;
      if (directFallback) {
        await openExternalPlayer(resolveAbsoluteApiUrlForExternalIntent(String(directFallback)), unifiedAnimeTitle, 'video/*');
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
    try {
      localStorage.setItem('otakuhub_preferred_download_quality_v1', selectedQuality);
    } catch {}

    // Strictly scan all download & watch servers independently — never follow the currently selected iframe server
    const rankedServers = buildRankedExternalServers('download', selectedQuality);
    const candidates = rankedServers.map((s) => String(s.url)).filter(Boolean);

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
          serverCandidates: rankedServers.map((s) => ({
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
      if (
        selectedQuality !== 'auto' &&
        (data.usedFallbackQuality || (data.resolvedQuality && data.resolvedQuality !== selectedQuality))
      ) {
        setActionNotice(`تم التوجيه بأقرب جودة متوفرة (${data.resolvedQuality}).`);
      }
      const filename = data.filename || `Anime-Ep-${episode?.num || 1}.mp4`;
      const targetUrl =
        (data.externalDirectUrl as string | null) ||
        resolveAbsoluteApiUrlForExternalIntent(data.downloadUrl);
      const dlLoc = resolveDownloadFolderLocation({
        itemType: 'episode',
        workTitle: unifiedAnimeTitle,
        englishTitle: anime?.englishTitle,
        romajiTitle: anime?.romajiTitle,
      });
      void requestSystemStoragePermission();
      await openDownloadManager(targetUrl, filename, data.externalDirectMime || 'video/mp4', dlLoc.relativeDir);
    } catch (extDlErr: any) {
      recordTelemetryError({
        source: 'network',
        severity: 'warning',
        title: 'فشل بدء التنزيل الخارجي',
        message: extDlErr?.message || String(extDlErr || 'External download error'),
      });
      setActionNotice('تعذر بدء التنزيل الخارجي، يرجى المحاولة مرة أخرى.');
    } finally {
      setLaunchingExternalDownload(false);
    }
  };

  const handleDownloadSpecificServerExternally = async (choice: {
    url: string;
    keyId: string;
    label: string;
    quality: string;
  }) => {
    setDownloadChoiceServer(null);
    if (launchingExternalDownload || downloadingKey) return;
    setDownloadFeedback(null);
    setActionNotice(null);

    const safeFileName = `${(anime?.englishTitle || anime?.title || 'Anime').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-') || 'Anime'}-Ep-${episode?.num || 1}.mp4`;
    const dlLoc = resolveDownloadFolderLocation({
      itemType: 'episode',
      workTitle: unifiedAnimeTitle,
      englishTitle: anime?.englishTitle,
      romajiTitle: anime?.romajiTitle,
    });

    if (choice.url.startsWith('/api/anime/download') || /\.(mp4|mkv|webm)(\?|$)/i.test(choice.url)) {
      void requestSystemStoragePermission();
      const targetUrl = resolveAbsoluteApiUrlForExternalIntent(choice.url);
      await openDownloadManager(targetUrl, safeFileName, 'video/mp4', dlLoc.relativeDir);
      return;
    }

    const qUp = String(choice.quality || '').toUpperCase();
    const specificPreferredQuality: 'auto' | 'FHD' | 'HD' | 'SD' =
      qUp.includes('1080') || qUp.includes('FHD')
        ? 'FHD'
        : qUp.includes('480') || qUp.includes('360') || qUp.includes('SD')
          ? 'SD'
          : qUp.includes('720') || qUp.includes('HD')
            ? 'HD'
            : 'auto';

    setDownloadingKey(choice.keyId);
    setLaunchingExternalDownload(true);
    try {
      const resp = await fetch(resolveApiUrl('/api/anime/resolve-download'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: choice.url,
          fallbackUrls: [],
          serverCandidates: [{ url: choice.url, quality: choice.quality, serverName: choice.label }],
          preferredQuality: specificPreferredQuality,
          title: anime?.englishTitle || anime?.title || 'Anime',
          ep: episode?.num || 1,
          preferExternal: true,
        }),
      });
      const data = await resp.json();
      if (data?.success && (data?.externalDirectUrl || data?.downloadUrl)) {
        const filename = data.filename || safeFileName;
        const targetUrl =
          (data.externalDirectUrl as string | null) ||
          resolveAbsoluteApiUrlForExternalIntent(data.downloadUrl);
        void requestSystemStoragePermission();
        await openDownloadManager(targetUrl, filename, data.externalDirectMime || 'video/mp4', dlLoc.relativeDir);
      } else {
        void requestSystemStoragePermission();
        await openDownloadManager(resolveAbsoluteApiUrlForExternalIntent(choice.url), safeFileName, 'video/mp4', dlLoc.relativeDir);
      }
    } catch {
      void requestSystemStoragePermission();
      await openDownloadManager(resolveAbsoluteApiUrlForExternalIntent(choice.url), safeFileName, 'video/mp4', dlLoc.relativeDir);
    } finally {
      setDownloadingKey(null);
      setLaunchingExternalDownload(false);
    }
  };

  const handleQueueCurrentEpisode = () => {
    if (!episode) return;
    let savedQuality: 'auto' | 'FHD' | 'HD' | 'SD' = 'auto';
    try {
      const raw = localStorage.getItem('otakuhub_preferred_download_quality_v1');
      if (raw === 'auto' || raw === 'FHD' || raw === 'HD' || raw === 'SD') {
        savedQuality = raw;
      }
    } catch {}
    void requestSystemStoragePermission();
    downloadManagerService.enqueueBatch(
      {
        _id: anime?._id || anime?.malId || 'anime',
        malId: anime?.malId,
        title: unifiedAnimeTitle,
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
      savedQuality,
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

  const handleLikeComment = async (chat: any) => {
    if (!user || !chat?.id) return;
    const chatId = String(chat.id);
    const wasLiked = Boolean(likedChatIds[chatId]);
    const isNewLike = !wasLiked;
    const currentLikes = Number(chat.likes || 0);
    const nextLikes = isNewLike ? currentLikes + 1 : Math.max(0, currentLikes - 1);

    setLikedChatIds((prev) => ({ ...prev, [chatId]: isNewLike }));

    if (isNewLike && chat.userId && chat.userId !== user.id) {
      const epCommentsId = `${anime?._id || ''}-ep-${episode?.num || '1'}`;
      const snippet = String(chat.text || '').trim();
      void import('../services/notificationsService')
        .then(({ notificationsService }) =>
          notificationsService.createUserNotification(String(chat.userId), {
            title: '👍 إعجاب جديد بتعليقك',
            body: `أُعجب ${userData?.displayName || user.displayName || 'أحد الأعضاء'} بتعليقك في الحلقة ${episode?.num || ''}: "${snippet.slice(0, 45)}${snippet.length > 45 ? '...' : ''}"`,
            type: 'social',
            imageUrl: anime?.posterUrl || undefined,
            linkTo: `watch_episode:${anime?._id}:${episode?.num || '1'}`,
            metadata: {
              animeId: anime?._id,
              episodeNumber: String(episode?.num || '1'),
              commentThreadId: epCommentsId,
              commentId: chatId,
            },
            dedupeKey: `like_comment_${user.id}_${chatId}`,
          }),
        )
        .catch(() => {});
    }

    try {
      await updateDoc(doc(db, 'comments', chatId), {
        likes: nextLikes,
      });
      if (chat.userId) {
        if (isNewLike) {
          void import('../services/gamificationService')
            .then(({ incrementInteraction }) => incrementInteraction(String(chat.userId), 'like'))
            .catch(() => {});
        } else {
          void updateDoc(doc(db, 'users', String(chat.userId)), {
            likesReceived: increment(-1),
          }).catch(() => {});
        }
      }
    } catch (e) {
      setLikedChatIds((prev) => ({ ...prev, [chatId]: wasLiked }));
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

  // Smart TV Remote & Keyboard Navigation Controls
  useEffect(() => {
    const onRemoteAction = (ev: Event) => {
      const detail = (ev as CustomEvent<RemoteActionDetail>).detail;
      if (!detail) return;
      const { action } = detail;

      if (downloadChoiceServer !== null) {
        if (action === 'back') {
          ev.preventDefault();
          setDownloadChoiceServer(null);
        }
        return;
      }

      if (qualityPickerMode !== null) {
        if (action === 'back') {
          ev.preventDefault();
          setQualityPickerMode(null);
        }
        return;
      }

      if (action === 'back') {
        ev.preventDefault();
        handleSafeBack();
        return;
      }

      if (action === 'play-pause' || action === 'play') {
        ev.preventDefault();
        openQualityPicker('play');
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
      }
    };

    window.addEventListener(REMOTE_ACTION_EVENT, onRemoteAction as EventListener);
    return () => {
      window.removeEventListener(REMOTE_ACTION_EVENT, onRemoteAction as EventListener);
    };
  }, [
    downloadChoiceServer,
    qualityPickerMode,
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
          !isSplitWatchLayout &&
          watchBarGeo.hasCutout &&
          watchBarGeo.mode !== 'below-safe-top';
        const collapsedPlayerTopPx = isSplitWatchLayout
          ? 0
          : watchBarGeo.hasCutout
          ? watchBarGeo.exactCutoutHeightPx
          : Math.max(0, Math.round(display.safeTop || 0));
        const activeServerObj = servers.find((s) => s.url === activeServerUrl);
        const activeServerLabel = activeServerUrl
          ? getCleanServerMainName(activeServerObj?.serverName || '', activeServerUrl, 0)
          : '';
        const watchStageBackdrop = anime?.bannerImage || anime?.posterUrl || anime?.thumbnailUrl || '';
        return (
        <div
          className={`w-full bg-black border-b border-neutral-900 shadow-2xl ${
            isSplitWatchLayout
              ? 'rounded-2xl overflow-hidden' : 'sticky top-0 z-50'}`}
          style={{
            paddingTop: showWatchCutoutBar ? `${watchBarGeo.headerTopPx}px` : `${collapsedPlayerTopPx}px`,
            height: display.isTabletopPosture ? 'var(--fold-top-pane, 46dvh)' : undefined,
          }}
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
                          onClick={onAnimeClick}
                          className="min-h-[38px] px-2.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-200 hover:text-white rounded-xl text-[11px] font-black transition cursor-pointer shrink-0 flex items-center gap-1"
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
                      aria-label="الرجوع"
                      title="رجوع"
                      className="inline-flex align-middle ml-2 min-h-[38px] px-2.5 bg-neutral-900 hover:bg-red-600/90 text-white rounded-xl items-center justify-center gap-1 transition-all select-none cursor-pointer active:scale-95"
                    >
                      <ChevronRight size={18} />
                      <span className="text-xs font-black">رجوع</span>
                    </button>
                    <span className="inline align-middle text-xs font-black text-white leading-snug">
                      {unifiedAnimeTitle}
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
                        onClick={onAnimeClick}
                        className="min-h-[38px] px-3 bg-neutral-900 hover:bg-neutral-800 text-neutral-200 hover:text-white rounded-xl text-[11px] font-black transition cursor-pointer shrink-0 flex items-center gap-1"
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
                      aria-label="الرجوع"
                      title="رجوع"
                      className="min-h-[38px] px-3 bg-neutral-900 hover:bg-red-600/90 text-white rounded-xl flex items-center justify-center gap-1.5 transition-all select-none cursor-pointer active:scale-95 shrink-0"
                    >
                      <ChevronRight size={18} />
                      <span className="text-xs font-black">رجوع</span>
                    </button>
                    <span className="text-xs font-black text-white line-clamp-2 leading-snug">
                      {unifiedAnimeTitle}
                    </span>
                  </div>
                </div>
              )
          )}

          {/* Embedded Server Player + Direct Stream + Ad/Redirect Shield + Natural Fullscreen */}
          {(() => {
            const rawEmbedUrl = resolvedIframeUrl || activeServerUrl || '';
            const embedUrl = rawEmbedUrl.includes('ok.ru/video/')
              ? rawEmbedUrl.replace(/ok\.ru\/video\/(\d+)/i, 'ok.ru/videoembed/$1')
              : rawEmbedUrl;
            const canNativeHls =
              typeof document !== 'undefined' &&
              Boolean(document.createElement('video').canPlayType('application/vnd.apple.mpegurl'));
            const canHlsViaMse =
              typeof window !== 'undefined' &&
              Boolean((window as any).MediaSource || (window as any).ManagedMediaSource);
            const canDirectHls =
              extractedStream?.type === 'hls' && (canNativeHls || canHlsViaMse);
            const canPlayDirectVideo =
              Boolean(extractedStream?.url) &&
              (extractedStream?.type === 'direct' || canDirectHls) &&
              (preferDirectPlayer || !embedUrl);
            const hasPlayableSource = Boolean(canPlayDirectVideo || embedUrl);

            return (
              <div
                ref={playerStageRef}
                className={`theme-keep-dark w-full bg-black relative overflow-hidden ${
                  isStageFullscreen
                    ? 'h-full w-full'
                    : display.isTabletopPosture
                      ? 'h-full'
                      : 'aspect-video max-h-[300px] sm:max-h-[420px] lg:max-h-[520px]'
                }`}
              >
                {loadingServers && !hasPlayableSource ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-neutral-950 p-4 text-center">
                    {watchStageBackdrop && (
                      <img
                        src={watchStageBackdrop}
                        alt={unifiedAnimeTitle}
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 w-full h-full object-cover object-center opacity-25"
                      />
                    )}
                    <div className="relative z-10 w-10 h-10 rounded-full border-2 border-purple-500 border-t-transparent animate-spin" />
                    <span className="relative z-10 text-xs sm:text-sm font-bold text-neutral-300">
                      جاري تجهيز سيرفر المشاهدة...
                    </span>
                  </div>
                ) : deadServerError && servers.filter((s) => s.category !== 'download').length === 0 ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center bg-neutral-950">
                    <div className="max-w-sm space-y-2.5">
                      <div className="w-12 h-12 mx-auto rounded-full bg-red-500/15 flex items-center justify-center">
                        <AlertCircle size={22} className="text-red-400" />
                      </div>
                      <p className="text-neutral-200 font-black text-xs sm:text-sm">
                        تعذر الوصول لروابط المشاهدة لهذه الحلقة حالياً
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={handleRefreshServers}
                          disabled={loadingServers}
                          className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-xs font-black transition cursor-pointer"
                        >
                          تحديث السيرفرات
                        </button>
                        <button
                          type="button"
                          onClick={handleFetchBackupServers}
                          disabled={loadingBackupServers}
                          className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-black flex items-center gap-1.5 transition cursor-pointer"
                        >
                          {loadingBackupServers && <Loader2 size={13} className="animate-spin" />}
                          <span>مصدر احتياطي</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : hasPlayableSource ? (
                  <>
                    {canPlayDirectVideo ? (
                      <>
                        <video
                          ref={videoRef}
                          key={`vid_${extractedStream?.type}_${extractedStream?.url}_${iframeReloadSeed}`}
                          src={extractedStream?.type === 'hls' && !canNativeHls ? undefined : extractedStream!.url}
                          poster={watchStageBackdrop || undefined}
                          controls
                          playsInline
                          autoPlay
                          preload="metadata"
                          className="w-full h-full bg-black object-contain"
                          onError={() => {
                            if (embedUrl) {
                              setPreferDirectPlayer(false);
                              setActionNotice('تعذر البث المباشر، جاري التحويل إلى مشغل السيرفر المدمج...');
                              return;
                            }
                            if (!activeServerUrl) {
                              setDeadServerError(true);
                              return;
                            }
                            const failedUrl = String(activeServerUrl);
                            failedServerUrlsRef.current.add(failedUrl);
                            if (episode) {
                              void cloudCatalogService.recordServerOutcome(
                                {
                                  url: episode.id || episode.link || '',
                                  animeId: anime?._id || anime?.malId,
                                  seasonNumber: episode?.seasonNumber || watchSeasonNum || 1,
                                  episodeNum: episode?.num,
                                },
                                failedUrl,
                                false,
                              );
                            }
                            const pool = serversRef.current || servers;
                            const maxAutoAttempts = Math.min(
                              8,
                              Math.max(4, pool.filter((s: any) => s && s.category !== 'download').length),
                            );
                            const nextWatch =
                              failedServerUrlsRef.current.size < maxAutoAttempts
                                ? pool.find(
                                    (s: any) =>
                                      s &&
                                      s.category !== 'download' &&
                                      s.url &&
                                      !failedServerUrlsRef.current.has(s.url),
                                  )
                                : null;
                            if (nextWatch?.url) {
                              manualServerSelectedRef.current = false;
                              const failedName =
                                pool.find((s: any) => s?.url === failedUrl)?.name || 'السيرفر الحالي';
                              const nextName = nextWatch.name || 'سيرفر بديل';
                              setActionNotice(`توقف «${failedName}»، تم التبديل تلقائياً إلى «${nextName}».`);
                              handleServerSelect(nextWatch.url, false, pool);
                            } else if (
                              activeEpisodeKeyRef.current &&
                              autoBackupEpRef.current !== activeEpisodeKeyRef.current &&
                              backupLoadedForEpKey !== activeEpisodeKeyRef.current &&
                              !loadingBackupServers
                            ) {
                              manualServerSelectedRef.current = false;
                              autoBackupEpRef.current = activeEpisodeKeyRef.current;
                              setDeadServerError(false);
                              setActionNotice('تعذر تشغيل السيرفرات الحالية، جاري جلب مصدر بديل...');
                              handleFetchBackupServers(true);
                            } else {
                              setDeadServerError(true);
                            }
                          }}
                        >
                          {(extractedStream?.subtitles || []).map((sub, idx) => (
                            <track
                              key={`${sub.file}_${idx}`}
                              kind="subtitles"
                              src={sub.file}
                              label={sub.label || 'العربية'}
                              srcLang={sub.lang || 'ar'}
                              default={idx === 0}
                            />
                          ))}
                        </video>
                        <NativeVideoGestureLayer
                          videoRef={videoRef}
                          hlsLevels={hlsLevels}
                          selectedHlsLevel={selectedHlsLevel}
                          onSelectHlsLevel={handleSelectHlsLevel}
                          onToggleFullscreen={toggleStageFullscreen}
                          sourceLabel={extractedStream?.type === 'hls' ? 'بث مباشر HLS' : 'فيديو مباشر'}
                        />
                      </>
                    ) : (() => {
                      const lowerEmbed = String(embedUrl || '').toLowerCase();
                      const needsNoReferrer =
                        lowerEmbed.includes('uqload') ||
                        lowerEmbed.includes('sibnet') ||
                        lowerEmbed.includes('vidmoly');
                      return (
                        <iframe
                          key={`iframe_${embedUrl}_${iframeReloadSeed}`}
                          src={embedUrl}
                          title={`${unifiedAnimeTitle} - ${activeServerLabel || 'المشغل'}`}
                          className="w-full h-full border-0 bg-black"
                          referrerPolicy={needsNoReferrer ? 'no-referrer' : 'strict-origin-when-cross-origin'}
                          allow="autoplay; fullscreen; encrypted-media; picture-in-picture; clipboard-write"
                          allowFullScreen
                        />
                      );
                    })()}
                  </>
                ) : (
                  <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center bg-neutral-950 space-y-2.5">
                    {watchStageBackdrop && (
                      <img
                        src={watchStageBackdrop}
                        alt={unifiedAnimeTitle}
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 w-full h-full object-cover object-center opacity-25"
                      />
                    )}
                    <div className="relative z-10 w-12 h-12 mx-auto rounded-full bg-neutral-900/90 flex items-center justify-center">
                      <Tv size={20} className="text-neutral-400" />
                    </div>
                    <p className="relative z-10 text-neutral-300 font-bold text-xs sm:text-sm">لا تتوفر روابط تشغيل حالياً</p>
                    <button
                      type="button"
                      onClick={handleFetchBackupServers}
                      disabled={loadingBackupServers}
                      className="relative z-10 min-h-[40px] px-4 py-1.5 rounded-xl bg-amber-600/85 hover:bg-amber-500 text-white text-xs font-black inline-flex items-center gap-1.5 transition cursor-pointer"
                    >
                      {loadingBackupServers && <Loader2 size={13} className="animate-spin" />}
                      <span>البحث في المصدر الاحتياطي</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })()}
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
        <div className="mb-5 space-y-2.5">
          {/* Row 1: Episode title on the right, Player controls (Shield, Reload, Fullscreen) directly opposite on the left */}
          {(() => {
            const controlEmbedUrl = resolvedIframeUrl || activeServerUrl || '';
            const controlCanNativeHls =
              typeof document !== 'undefined' &&
              Boolean(document.createElement('video').canPlayType('application/vnd.apple.mpegurl'));
            const controlCanHlsViaMse =
              typeof window !== 'undefined' &&
              Boolean((window as any).MediaSource || (window as any).ManagedMediaSource);
            const controlCanDirectHls =
              extractedStream?.type === 'hls' && (controlCanNativeHls || controlCanHlsViaMse);
            const controlCanPlayDirect =
              Boolean(extractedStream?.url) &&
              (extractedStream?.type === 'direct' || controlCanDirectHls) &&
              (preferDirectPlayer || !controlEmbedUrl);
            return (
              <div className="flex items-center justify-between gap-2.5">
                <h1 className="text-xl sm:text-2xl font-black text-white leading-tight tracking-tight truncate min-w-0">
                  {episode?.title || `الحلقة ${episode?.num}`}
                </h1>

                <div className="flex items-center gap-1.5 shrink-0">
                  {extractedStream?.url && controlEmbedUrl && (
                    <button
                      type="button"
                      onClick={() => setPreferDirectPlayer((v) => !v)}
                      className="h-9 px-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-[10px] font-black text-purple-200 cursor-pointer transition whitespace-nowrap"
                    >
                      {controlCanPlayDirect ? 'مشغل السيرفر' : 'مشغل مباشر'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIframeReloadSeed((n) => n + 1)}
                    aria-label="إعادة تحميل المشغل"
                    title="إعادة تحميل المشغل"
                    className="w-9 h-9 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-200 hover:text-white flex items-center justify-center cursor-pointer transition shrink-0"
                  >
                    <RefreshCw size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={toggleStageFullscreen}
                    aria-label={isStageFullscreen ? 'الخروج من ملء الشاشة' : 'ملء الشاشة'}
                    title={isStageFullscreen ? 'الخروج من ملء الشاشة' : 'ملء الشاشة'}
                    className="w-9 h-9 rounded-xl bg-neutral-900 hover:bg-purple-600/80 hover:border-purple-500/60 text-neutral-200 hover:text-white flex items-center justify-center cursor-pointer transition shrink-0"
                  >
                    {isStageFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Row 2: Anime title & Prev/Next episode navigation */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={() => {
                if (onAnimeClick) onAnimeClick();
                else onBack();
              }}
              className="text-xs sm:text-sm text-neutral-400 hover:text-purple-400 font-bold transition inline-flex items-center gap-1.5 cursor-pointer min-w-0"
            >
              <Tv size={13} className="text-purple-400 shrink-0" />
              <span className="truncate">{unifiedAnimeTitle}</span>
              {anime?.seasonsList?.length > 1 ? ` • الموسم ${watchSeasonNum}` : ''}
            </button>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={!prevEpisode}
                onClick={() => {
                  if (prevEpisode) {
                    setEpisode(prevEpisode);
                    if (onEpisodeSelect) onEpisodeSelect(prevEpisode);
                  }
                }}
                className="px-3.5 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 disabled:opacity-35 disabled:pointer-events-none text-xs font-black text-neutral-200 transition cursor-pointer"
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
        </div>

        {/* Quick Actions: External Player, Anime Page, External Download */}
        <div className="grid grid-cols-3 gap-2 mb-4">
          <button
            type="button"
            disabled={launchingExternalPlayer}
            onClick={() => openQualityPicker('play')}
            className="min-h-[48px] px-1.5 sm:px-3 py-2 rounded-xl bg-purple-500/15 hover:bg-purple-500/25 text-purple-100 text-[11px] sm:text-xs font-black flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 text-center leading-tight transition cursor-pointer disabled:opacity-60"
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
            className="min-h-[48px] px-1.5 sm:px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-100 text-[11px] sm:text-xs font-black flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 text-center leading-tight transition cursor-pointer"
          >
            <Tv size={15} className="text-rose-400 shrink-0" />
            <span>صفحة الأنمي</span>
          </button>

          <button
            type="button"
            disabled={launchingExternalDownload}
            onClick={() => openQualityPicker('download')}
            className="min-h-[48px] px-1.5 sm:px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-100 text-[11px] sm:text-xs font-black flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 text-center leading-tight transition cursor-pointer disabled:opacity-60"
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
          <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-neutral-900 text-xs font-bold text-neutral-300 flex items-center justify-between gap-2">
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
        <div className="flex bg-neutral-900/80 backdrop-blur-md rounded-xl p-1 mb-6 shadow-inner">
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
                 <div className="py-10 text-center flex flex-col items-center">
                    <Lock size={44} className="text-neutral-700 mb-3" />
                    <h3 className="text-white font-bold mb-1.5">غرفة الدردشة مقفلة</h3>
                    <p className="text-neutral-500 text-xs mb-4 max-w-sm leading-relaxed">
                      يجب أن تصل إلى المستوى {MIN_COMMENT_LEVEL} لفتح ميزة الدردشة والتعليق في غرف المشاهدة المباشرة للحلقات.
                    </p>
                    <span className="bg-neutral-800 text-neutral-400 text-[10px] font-black px-4 py-1.5 rounded-full">
                       مستواك الحالي: {userLevel}
                    </span>
                 </div>
               ) : (
                 <div className="py-2 flex flex-col h-[500px]">
                    {/* Chat Header */}
                    <div className="flex items-center justify-between border-b border-neutral-900 pb-3 mb-3 shrink-0">
                       <div className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                          <span className="text-xs font-black text-white/95">الدردشة الحية للحلقة</span>
                       </div>
                       <span className="text-[10px] text-[#FF1744] font-bold bg-red-500/10 px-2.5 py-1 rounded-full">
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
                                   
                                   <p className="text-xs text-neutral-300 mt-1 bg-neutral-900/40 p-2.5 rounded-2xl rounded-tr-none inline-block max-w-full break-words leading-relaxed text-right">
                                      {chat.text}
                                   </p>
                                   
                                   {/* Micro interactions */}
                                   <div className={`flex items-center gap-3 mt-1.5 transition-opacity ${
                                     confirmDeleteChatId === chat.id ? 'opacity-100' : 'opacity-85 md:opacity-0 md:group-hover:opacity-100'
                                   }`}>
                                      <button 
                                        onClick={() => handleLikeComment(chat)} 
                                        className={`min-h-[32px] px-1.5 text-[10px] font-bold transition flex items-center gap-1 cursor-pointer tabular-nums ${
                                          likedChatIds[chat.id] ? 'text-blue-400' : 'text-neutral-400 hover:text-blue-400'
                                        }`}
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

               <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8 gap-2 max-h-[420px] overflow-y-auto pr-1">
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
                         type="button"
                         onClick={() => setEpisode(ep)}
                         title={ep.title || `الحلقة ${ep.num}`}
                         className={`relative flex flex-col items-center justify-center min-h-[56px] px-2 py-2.5 rounded-xl border transition-all duration-200 cursor-pointer active:scale-95 ${
                           isActive
                             ? 'bg-purple-600/25 border-purple-500/70 ring-1 ring-purple-500/60 text-white shadow-[0_0_15px_rgba(168,85,247,0.2)]'
                             : 'bg-neutral-900/50 border-neutral-800/70 text-neutral-200 hover:bg-neutral-800/80 hover:border-neutral-600'
                         }`}
                       >
                         {isActive && (
                           <Play size={10} fill="currentColor" className="absolute top-1.5 right-1.5 text-purple-300" />
                         )}
                         <span className="text-sm font-black tabular-nums">{ep.num ?? idx + 1}</span>
                         <span className={`text-[9px] font-bold truncate max-w-full ${isActive ? 'text-purple-200' : 'text-neutral-500'}`}>
                           {isActive ? 'قيد التشغيل' : 'حلقة'}
                         </span>
                       </button>
                     );
                   })}
               </div>
            </div>
          )}

          {activeTab === 'servers' && (
            <div className="flex flex-col gap-4">
              {/* Sub-tabs selection */}
              <div className="grid grid-cols-2 bg-[#0a0a0a] rounded-xl p-1">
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
                <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0d0d12] rounded-xl p-3">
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
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-200 text-xs font-bold transition cursor-pointer whitespace-nowrap"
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
                    <div className="text-center text-neutral-400 font-bold p-8 rounded-2xl bg-[#0f0f0f]/40 flex flex-col items-center gap-3">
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
                            className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-600/20 hover:bg-amber-600/30 text-amber-200 text-xs font-black flex items-center gap-2 transition cursor-pointer disabled:opacity-50"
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
                        className={`p-3 rounded-xl text-xs font-bold flex flex-wrap items-center justify-between gap-2 ${
                          downloadFeedback.type ==='success' ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-amber-500/10 border-amber-500/30 text-amber-300'}`}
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
                                  workTitle: unifiedAnimeTitle,
                                  englishTitle: anime?.englishTitle,
                                  romajiTitle: anime?.romajiTitle,
                                });
                                void openDownloadManager(
                                  downloadFeedback.actionUrl,
                                  `${unifiedAnimeTitle}-Ep-${episode?.num || 1}.mp4`,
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

                    {discoveringMoreServers && (
                      <div className="flex items-center justify-center gap-2 py-1 text-[11px] font-bold text-purple-300/90">
                        <Loader2 size={12} className="animate-spin" />
                        <span>جاري التقاط المزيد من السيرفرات...</span>
                      </div>
                    )}

                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                      {displayList.map((s, i) => {
                        const isActive = activeServerUrl === s.url && serverSubTab === 'watch';
                        const mainName = getCleanServerMainName(s.serverName, s.url, i);
                        const isMulti = serverSubTab === 'watch' && isMultiQualityServer(s.serverName, s.url, s.quality);
                        const cleanQuality = getCleanQualityLabel(s.quality, isMulti);

                        let qualityBadgeColor = 'bg-amber-500/15 text-amber-400';
                        if (cleanQuality === 'متعدد') {
                          qualityBadgeColor = 'bg-emerald-500/15 text-emerald-300';
                        } else if (cleanQuality === 'FHD') {
                          qualityBadgeColor = 'bg-red-500/15 text-red-400';
                        } else if (cleanQuality === 'SD') {
                          qualityBadgeColor = 'bg-blue-500/15 text-blue-400';
                        }

                        if (serverSubTab === 'download') {
                          const isPrimaryDirect = s.url.startsWith('/api/anime/download');
                          const keyId = `dl_${i}_${s.url}`;
                          const isThisDownloading = downloadingKey === keyId;
                          return (
                            <button
                              key={keyId}
                              type="button"
                              disabled={Boolean(downloadingKey)}
                              onClick={() =>
                                setDownloadChoiceServer({
                                  url: s.url,
                                  keyId,
                                  label: isPrimaryDirect ? 'تحميل مباشر' : mainName,
                                  quality: cleanQuality,
                                })
                              }
                              className={`w-full min-h-[54px] rounded-xl px-2.5 py-2 flex items-center justify-between gap-2 text-right transition cursor-pointer disabled:opacity-60 border ${
                                isPrimaryDirect
                                  ? 'bg-indigo-950/35 border-indigo-500/45 hover:bg-indigo-900/40'
                                  : 'bg-[#0f0f0f] border-neutral-800/80 hover:bg-[#16161c] hover:border-indigo-500/45'
                              }`}
                            >
                              <span className="font-black text-xs text-neutral-100 truncate min-w-0 flex items-center gap-1.5">
                                {isThisDownloading && <Loader2 size={12} className="animate-spin text-indigo-400 shrink-0" />}
                                <span className="truncate">{isPrimaryDirect ? 'تحميل مباشر' : mainName}</span>
                              </span>
                              <span className={`text-[10px] font-black uppercase px-1.5 py-0.5 rounded shrink-0 ${qualityBadgeColor}`}>
                                {cleanQuality}
                              </span>
                            </button>
                          );
                        }

                        return (
                          <button
                            key={`w_${i}_${s.url}`}
                            type="button"
                            onClick={() => handleServerSelect(s.url, true)}
                            className={`w-full min-h-[54px] rounded-xl px-2.5 py-2 flex items-center justify-between gap-2 text-right transition cursor-pointer border ${
                              isActive
                                ? 'bg-purple-900/25 border-purple-500 ring-1 ring-purple-500/70'
                                : 'bg-[#0f0f0f] border-neutral-800/80 hover:bg-[#16161c] hover:border-neutral-700'
                            }`}
                          >
                            <span className="font-black text-xs text-neutral-100 truncate min-w-0 flex items-center gap-1.5">
                              {isActive && extractingStream && <Loader2 size={12} className="animate-spin text-purple-400 shrink-0" />}
                              <span className="truncate">{mainName}</span>
                            </span>
                            <span className={`text-[10px] font-black uppercase px-1.5 py-0.5 rounded shrink-0 ${qualityBadgeColor}`}>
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
                          className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 text-xs font-black flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 shrink-0"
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
            className="w-full sm:max-w-md bg-[#101014] border-t border-neutral-800 rounded-t-2xl sm:rounded-2xl p-4 sm:p-5 shadow-2xl space-y-4"
            style={{ paddingBottom: 'calc(1rem + var(--safe-bottom, 0px))' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    qualityPickerMode ==='play' ? 'bg-purple-500/15 border-purple-500/35 text-purple-300' : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'}`}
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
                className="w-9 h-9 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-400 hover:text-white flex items-center justify-center transition cursor-pointer shrink-0"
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
                    className={`w-full min-h-[54px] px-3.5 py-2.5 rounded-xl bg-neutral-900/90 hover:bg-neutral-800/90 ${
 qualityPickerMode ==='play' ? 'hover:border-purple-500/50' : 'hover:border-emerald-500/50'} flex items-center justify-between gap-3 text-right transition cursor-pointer`}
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
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-black shrink-0 ${opt.badgeClass}`}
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

      {/* Download Server Choice Modal: In-App vs External */}
      {downloadChoiceServer && (
        <div
          className="fixed inset-0 z-[105] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          dir="rtl"
          onClick={() => setDownloadChoiceServer(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full sm:max-w-md bg-[#101014] border-t border-neutral-800 rounded-t-2xl sm:rounded-2xl p-4 sm:p-5 shadow-2xl space-y-4"
            style={{ paddingBottom: 'calc(1rem + var(--safe-bottom, 0px))' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-500/35 text-indigo-300 flex items-center justify-center shrink-0">
                  <Download size={18} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-black text-white truncate">
                    طريقة تنزيل الحلقة
                  </h3>
                  <p className="text-[11px] text-neutral-400 font-bold mt-0.5 truncate">
                    {downloadChoiceServer.label} • {downloadChoiceServer.quality}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDownloadChoiceServer(null)}
                aria-label="إغلاق"
                className="w-9 h-9 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-400 hover:text-white flex items-center justify-center transition cursor-pointer shrink-0"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  const chosen = downloadChoiceServer;
                  setDownloadChoiceServer(null);
                  void handleDirectDownload(chosen.url, chosen.keyId);
                }}
                className="w-full min-h-[58px] px-4 py-3 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/45 flex items-center gap-3 text-right transition cursor-pointer"
              >
                <div className="w-9 h-9 rounded-lg bg-indigo-500/20 text-indigo-300 flex items-center justify-center shrink-0">
                  <Download size={18} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs sm:text-sm font-black text-white">تنزيل داخل التطبيق</p>
                  <p className="text-[11px] text-neutral-400 font-medium mt-0.5">
                    يُحفظ عبر مدير التنزيلات المدمج مع دعم الخلفية
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => void handleDownloadSpecificServerExternally(downloadChoiceServer)}
                className="w-full min-h-[58px] px-4 py-3 rounded-xl bg-emerald-600/15 hover:bg-emerald-600/25 border border-emerald-500/40 flex items-center gap-3 text-right transition cursor-pointer"
              >
                <div className="w-9 h-9 rounded-lg bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0">
                  <ExternalLink size={18} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs sm:text-sm font-black text-white">تنزيل خارجي</p>
                  <p className="text-[11px] text-neutral-400 font-medium mt-0.5">
                    إرسال الرابط مباشرة إلى مدير تنزيلات خارجي أو المتصفح
                  </p>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
}
