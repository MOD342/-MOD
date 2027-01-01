import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  ChevronRight,
  Shield,
  ShieldAlert,
  ShieldCheck,
  UserX,
  Users,
  Activity,
  Trash2,
  Check,
  AlertTriangle,
  ExternalLink,
  Search,
  MessageSquare,
  BellRing,
  Settings,
  X,
  Lock,
  Lightbulb,
  LayoutDashboard,
  RefreshCw,
  Copy,
  Send,
  Sliders,
  Coins,
  VolumeX,
  Gamepad2,
  Crown,
  Sparkles,
  CheckCircle2,
  XCircle,
  Clock,
  Filter,
  ArrowUpDown,
  ChevronLeft,
  Server,
  Wrench,
  Eye,
  EyeOff,
  Pin,
  Gift,
  Ticket,
  History,
  Zap
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { moderationService, RoleLevel, GlobalRole, ModPermissions, AuditLogEntry, PromoCodeEntry, isPermanentOwnerIdentity, getAdminAuthHeaders, ServerVerifiedSession } from '../services/moderationService';
import {
  DEFAULT_STARTIO_APP_ID,
  DEFAULT_STARTIO_PLACEMENTS,
  normalizeStartIoPlacements,
  saveCachedStartIoConfig,
  type StartIoPlacements,
} from '../services/startIoService';
import {
  DEFAULT_REMOTE_ADS_CONFIG,
  normalizeRemoteAdsConfig,
  saveCachedRemoteAdsConfig,
  type RemoteAdsConfig,
} from '../services/remoteAdsService';
import { notificationsService } from '../services/notificationsService';
import { Recommendation } from '../services/animeInteractionService';
import { auth, db } from '../firebase';
import { collection, query, limit, onSnapshot, doc, getDoc, setDoc, updateDoc, deleteDoc, deleteField, increment, serverTimestamp, arrayUnion, arrayRemove, addDoc } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { AdminDashboardProvider } from './admin/AdminDashboardContext';
import { AdminOverviewTab } from './admin/AdminOverviewTab';
import { AdminModerationTab } from './admin/AdminModerationTab';
import { AdminCommunityTab } from './admin/AdminCommunityTab';
import { AdminBroadcastTab } from './admin/AdminBroadcastTab';
import { AdminPlatformTab } from './admin/AdminPlatformTab';
import ViewportPortal from '../components/ViewportPortal';
import { useDeviceDisplay } from '../hooks/useDeviceDisplay';
import {
  useStoreCatalog,
  getAllKnownStoreItems,
  saveCustomStoreCatalog,
  CustomStoreItemRecord,
} from '../services/storeCatalogService';
import type { StoreItem } from '../data/storeItems';
import {
  DEFAULT_PRODUCTION_API_URL,
  getEffectivePermanentApiUrl,
  normalizeRemoteApiUrl,
  parseTimestampMs,
  probePermanentApiHealth,
  syncGlobalPermanentApiUrlFromConfig,
  type ApiHealthProbeResult,
} from '../utils/apiUrl';
import {
  BANNER_STYLE_OPTIONS,
  DEFAULT_DUAL_HOME_CONFIG,
  normalizeDualHomeConfig,
  writeCachedAnimeCuration,
  writeCachedMangaCuration,
  writeCachedSliderSettings,
  type AnimeSliderMode,
  type BannerCustomItem,
  type BannerStyle,
  type DualHomeConfig,
  type MangaSliderMode,
} from '../types/platformConfig';
import {
  DEFAULT_SOURCES_REGISTRY,
  getCircuitSnapshot,
  getSourcesRegistry,
  normalizeSourcesRegistry,
  resetCircuitBreaker,
  setRuntimeSourcesRegistry,
  type CircuitEntry,
  type SourceConfig,
  type SourceHealthProbeItem,
  type SourcesRegistryConfig,
} from '../sources/registry';

type MainWorkspace = 'overview' | 'moderation' | 'community' | 'broadcast' | 'platform';
type ModerationSubTab = 'live_content' | 'reports' | 'recommendations' | 'suggestions' | 'audit';
type CommunitySubTab = 'members' | 'roles' | 'bans' | 'promos';
type PlatformSubTab = 'slider' | 'homes' | 'curation' | 'links_ads' | 'custom_store' | 'orders_economy' | 'sources' | 'queue' | 'maintenance';

export default function AdminDashboardView({
  onBack,
  onNavigate,
  initialTab
}: {
  onBack: () => void;
  onNavigate?: (view: string, data?: any) => void;
  initialTab?: string;
}) {
  const { user: authUser, userRole: contextRole } = useAuth();
  const display = useDeviceDisplay();
  const { customItems } = useStoreCatalog();
  const allKnownStoreItems = useMemo(() => getAllKnownStoreItems().filter((i) => i.type !== 'aura'), [customItems]);
  const isDirectStaff =
    isPermanentOwnerIdentity(authUser?.uid || authUser?.id, authUser?.email, authUser?.emailVerified) ||
    isPermanentOwnerIdentity(auth.currentUser?.uid, auth.currentUser?.email, auth.currentUser?.emailVerified);
  const [role, setRole] = useState<RoleLevel | null>(
    isDirectStaff ? 'owner' : contextRole && contextRole !== 'user' ? contextRole : null
  );
  const [serverSession, setServerSession] = useState<ServerVerifiedSession | null>(null);
  const [isServerVerifying, setIsServerVerifying] = useState<boolean>(true);

  // Navigation State: 5 Clean Workspaces instead of 11 cluttered tabs
  const [workspace, setWorkspace] = useState<MainWorkspace>(() => {
    if (initialTab === 'reports' || initialTab === 'recommendations' || initialTab === 'suggestions_moderation') {
      return 'moderation';
    }
    if (initialTab === 'slider' || initialTab === 'homes' || initialTab === 'links_ads' || initialTab === 'sources') {
      return 'platform';
    }
    if (initialTab === 'broadcast') return 'broadcast';
    return 'overview';
  });
  const [modSubTab, setModSubTab] = useState<ModerationSubTab>(() => {
    if (initialTab === 'recommendations') return 'recommendations';
    if (initialTab === 'suggestions_moderation') return 'suggestions';
    if (initialTab === 'reports') return 'reports';
    return 'live_content';
  });
  const [commSubTab, setCommSubTab] = useState<CommunitySubTab>('members');
  const [platformSubTab, setPlatformSubTab] = useState<PlatformSubTab>(() => {
    if (initialTab === 'homes') return 'homes';
    if (initialTab === 'links_ads') return 'links_ads';
    if (initialTab === 'sources') return 'sources';
    return 'slider';
  });

  // Data Collections (Real-time synced with Firestore)
  const [usersInfo, setUsersInfo] = useState<GlobalRole[]>([]);
  const [bannedUsers, setBannedUsers] = useState<any[]>([]);
  const [reports, setReports] = useState<any[]>([]);
  const [allUsers, setAllUsers] = useState<any[]>([]);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [suggestionsList, setSuggestionsList] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [promoCodesList, setPromoCodesList] = useState<PromoCodeEntry[]>([]);
  const [auditTypeFilter, setAuditTypeFilter] = useState<string>('all');

  // Live Content Inspector States (All comments, community posts, arena feed, leaks)
  const [liveComments, setLiveComments] = useState<any[]>([]);
  const [liveArenaPosts, setLiveArenaPosts] = useState<any[]>([]);
  const [liveLeaks, setLiveLeaks] = useState<any[]>([]);
  const [liveContentSource, setLiveContentSource] = useState<'all' | 'anime_comments' | 'community_posts' | 'arena_feed' | 'leaks'>('all');
  const [liveContentSearch, setLiveContentSearch] = useState('');
  const [selectedContentIds, setSelectedContentIds] = useState<string[]>([]);
  const [editingLiveCommentId, setEditingLiveCommentId] = useState<string | null>(null);
  const [editingLiveCommentText, setEditingLiveCommentText] = useState('');

  // Promo Codes & Mass Grant States
  const [newPromoCode, setNewPromoCode] = useState('');
  const [newPromoCoins, setNewPromoCoins] = useState<number>(250);
  const [newPromoXp, setNewPromoXp] = useState<number>(500);
  const [newPromoMaxUses, setNewPromoMaxUses] = useState<number>(50);
  const [isCreatingPromo, setIsCreatingPromo] = useState(false);
  const [massGrantCoins, setMassGrantCoins] = useState<number>(100);
  const [massGrantXp, setMassGrantXp] = useState<number>(200);
  const [massGrantSegment, setMassGrantSegment] = useState<'all' | 'active_30' | 'elite'>('all');
  const [isGrantingMass, setIsGrantingMass] = useState(false);

  // Content Curation States (Pinning & Hiding — Anime & Manga/Manhwa)
  const [curationMediaType, setCurationMediaType] = useState<'anime' | 'manga'>('anime');
  const [pinnedAnimeList, setPinnedAnimeList] = useState<any[]>([]);
  const [hiddenAnimeList, setHiddenAnimeList] = useState<any[]>([]);
  const [pinnedMangaList, setPinnedMangaList] = useState<any[]>([]);
  const [hiddenMangaList, setHiddenMangaList] = useState<any[]>([]);
  const [curationSearchQuery, setCurationSearchQuery] = useState('');
  const [curationSearchResults, setCurationSearchResults] = useState<any[]>([]);
  const [isSearchingCurationAnime, setIsSearchingCurationAnime] = useState(false);
  const [pinEpisodeInput, setPinEpisodeInput] = useState('مُثبت');
  const [pinChapterInput, setPinChapterInput] = useState('مُثبت');
  const [isSavingCuration, setIsSavingCuration] = useState(false);
  const [modPerms, setModPerms] = useState<ModPermissions>({
    canBan: false,
    canNotify: false,
    canManageSettings: false,
    canViewRoles: false
  });

  // Moderation & Filter States
  const [reportFilter, setReportFilter] = useState<'pending' | 'resolved' | 'all'>('all');
  const [recStatusFilter, setRecStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [searchRecQuery, setSearchRecQuery] = useState('');
  const [recIdBeingRejected, setRecIdBeingRejected] = useState<string | null>(null);
  const [recRejectionReasonInput, setRecRejectionReasonInput] = useState('');
  const [recIdBeingDeleted, setRecIdBeingDeleted] = useState<string | null>(null);
  const [resolvedAnimeMeta, setResolvedAnimeMeta] = useState<Record<string, { title: string; posterUrl: string }>>({});
  const [suggestionsFilter, setSuggestionsFilter] = useState<'all' | 'suggestion' | 'complaint'>('all');
  const [suggestionBeingDeleted, setSuggestionBeingDeleted] = useState<string | null>(null);
  const [replyingSuggestion, setReplyingSuggestion] = useState<any | null>(null);
  const [suggestionReplyText, setSuggestionReplyText] = useState('');

  // Community & Member Management States
  const [searchUserQuery, setSearchUserQuery] = useState('');
  const [userFilterBy, setUserFilterBy] = useState<'all' | 'muted' | 'gamesRestricted' | 'coinsRestricted' | 'staff'>('all');
  const [userSortBy, setUserSortBy] = useState<'default' | 'coins' | 'level' | 'xp'>('default');
  const [editingUser, setEditingUser] = useState<any>(null);
  const [editingCoins, setEditingCoins] = useState<number>(0);
  const [editingXP, setEditingXP] = useState<number>(0);
  const [editingLevel, setEditingLevel] = useState<number>(1);
  const [editingIsMuted, setEditingIsMuted] = useState<boolean>(false);
  const [editingIsGamesRestricted, setEditingIsGamesRestricted] = useState<boolean>(false);
  const [editingIsCoinsRestricted, setEditingIsCoinsRestricted] = useState<boolean>(false);
  const [isUpdatingUser, setIsUpdatingUser] = useState(false);

  // Roles & Bans States
  const [roleSearchQuery, setRoleSearchQuery] = useState('');
  const [selectedSearchUser, setSelectedSearchUser] = useState<any>(null);
  const [userIdInput, setUserIdInput] = useState('');
  const [roleInput, setRoleInput] = useState<RoleLevel>('moderator');
  const [banReasonInput, setBanReasonInput] = useState('مخالفة قوانين وشروط المنصة');
  const [confirmDemoteUid, setConfirmDemoteUid] = useState<string | null>(null);
  const [editingPermissionsMod, setEditingPermissionsMod] = useState<any>(null);
  const [modCustomPerms, setModCustomPerms] = useState({
    canBan: false,
    canNotify: false,
    canManageSettings: false,
    canViewRoles: false
  });

  // Broadcast & Notification States
  const [notifTitle, setNotifTitle] = useState('');
  const [notifBody, setNotifBody] = useState('');
  const [notifType, setNotifType] = useState('system');
  const [notifImageUrl, setNotifImageUrl] = useState('');
  const [notifTargetChoice, setNotifTargetChoice] = useState<'all' | 'specific'>('all');
  const [notifTargetUid, setNotifTargetUid] = useState('');
  const [interactiveLinkChoice, setInteractiveLinkChoice] = useState<'none' | 'rewards' | 'recent_episodes' | 'manga_hub' | 'games' | 'leaderboard' | 'community' | 'anime'>('none');
  const [animeSearchQuery, setAnimeSearchQuery] = useState('');
  const [animeSuggestions, setAnimeSuggestions] = useState<any[]>([]);
  const [isSearchingAnime, setIsSearchingAnime] = useState(false);
  const [selectedNotifAnime, setSelectedNotifAnime] = useState<any>(null);
  const [isSendingNotif, setIsSendingNotif] = useState(false);

  // Platform Settings & Dual Home / Banner States
  const [sliderLimit, setSliderLimit] = useState(5);
  const [sliderSeason, setSliderSeason] = useState('auto');
  const [sliderMode, setSliderMode] = useState<AnimeSliderMode>('best_season');
  const [animeBannerStyle, setAnimeBannerStyle] = useState<BannerStyle>('classic');
  const [customSliderAnime, setCustomSliderAnime] = useState<BannerCustomItem[]>([]);
  const [sliderSearchQuery, setSliderSearchQuery] = useState('');
  const [sliderSearchResults, setSliderSearchResults] = useState<any[]>([]);
  const [isSearchingSliderAnime, setIsSearchingSliderAnime] = useState(false);
  const [sliderSpeed, setSliderSpeed] = useState(4);
  const [globalAnnouncement, setGlobalAnnouncement] = useState('');

  // Manga Banner & Dual Home Config States
  const [mangaBannerStyle, setMangaBannerStyle] = useState<BannerStyle>('split');
  const [mangaBannerLimit, setMangaBannerLimit] = useState(5);
  const [mangaSliderMode, setMangaSliderMode] = useState<MangaSliderMode>('trending');
  const [customMangaBanner, setCustomMangaBanner] = useState<BannerCustomItem[]>([]);
  const [mangaBannerSearchQuery, setMangaBannerSearchQuery] = useState('');
  const [mangaBannerSearchResults, setMangaBannerSearchResults] = useState<any[]>([]);
  const [isSearchingMangaBanner, setIsSearchingMangaBanner] = useState(false);
  const [mangaBannerSpeed, setMangaBannerSpeed] = useState(5);
  const [mangaAnnouncement, setMangaAnnouncement] = useState('');
  const [dualHomeConfig, setDualHomeConfig] = useState<DualHomeConfig>(DEFAULT_DUAL_HOME_CONFIG);

  const [helpTelegramUrl, setHelpTelegramUrl] = useState('https://t.me/+St876s24-2I4N2U0');
  const [groupTelegramUrl, setGroupTelegramUrl] = useState('https://t.me/+pW720892GZRkN2I0');
  const [donateTelegramUrl, setDonateTelegramUrl] = useState('https://t.me/Mod_342');
  const [monetizationMode, setMonetizationMode] = useState<'startio' | 'simulation' | 'direct_link' | 'script' | 'hybrid'>('startio');
  const [directLinkUrl, setDirectLinkUrl] = useState('https://uplcm.com/4/11992531');
  const [backupDirectLinkUrl, setBackupDirectLinkUrl] = useState('https://www.profitableratecpmnetwork.com/xw38hehu?key=f928ec53ec71574a775e118d9d0b4f38');
  const [videoAdUrl, setVideoAdUrl] = useState('');
  const [vastTagUrl, setVastTagUrl] = useState('');
  const [admobRewardedId, setAdmobRewardedId] = useState('');
  const [startIoEnabled, setStartIoEnabled] = useState(true);
  const [startIoAppId, setStartIoAppId] = useState(DEFAULT_STARTIO_APP_ID);
  const [startIoAppOpenEnabled, setStartIoAppOpenEnabled] = useState(true);
  const [startIoRewardedEnabled, setStartIoRewardedEnabled] = useState(true);
  const [startIoInterstitialEnabled, setStartIoInterstitialEnabled] = useState(true);
  const [startIoBannerEnabled, setStartIoBannerEnabled] = useState(true);
  const [startIoPlacements, setStartIoPlacements] = useState<StartIoPlacements>({ ...DEFAULT_STARTIO_PLACEMENTS });
  const [remoteAdsConfig, setRemoteAdsConfig] = useState<RemoteAdsConfig>({ ...DEFAULT_REMOTE_ADS_CONFIG });
  const [scriptCode, setScriptCode] = useState('');
  const [requireClickVerification, setRequireClickVerification] = useState(true);
  const [adCooldownSeconds, setAdCooldownSeconds] = useState(20);
  const [stayTime, setStayTime] = useState(30);
  const [adRewardCoins, setAdRewardCoins] = useState(35);
  const [adRewardXp, setAdRewardXp] = useState(120);
  const [adDailyLimit, setAdDailyLimit] = useState(20);
  const [customAdsList, setCustomAdsList] = useState<
    Array<{
      id: string;
      sponsor: string;
      title: string;
      bannerUrl: string;
      targetUrl: string;
      buttonText?: string;
    }>
  >([]);
  const [newAdSponsor, setNewAdSponsor] = useState('');
  const [newAdTitle, setNewAdTitle] = useState('');
  const [newAdBannerUrl, setNewAdBannerUrl] = useState('');
  const [newAdTargetUrl, setNewAdTargetUrl] = useState('');
  const [newAdButtonText, setNewAdButtonText] = useState('انضم الآن');
  const [enableAdCosmeticTrials, setEnableAdCosmeticTrials] = useState(true);
  const [enableVipShowcase, setEnableVipShowcase] = useState(true);
  const [adStatsData, setAdStatsData] = useState<{
    totalViews: number;
    totalCoinsDistributed: number;
    totalXpDistributed: number;
    dailyViews?: Record<string, number>;
    lastViewAt?: string;
  }>({
    totalViews: 0,
    totalCoinsDistributed: 0,
    totalXpDistributed: 0,
    dailyViews: {}
  });
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const lastHydratedSettingsUidRef = useRef<string | null>(null);

  // Scraper Queue & Maintenance States
  const [queueStatus, setQueueStatus] = useState<any>(null);
  const [queueTaskName, setQueueTaskName] = useState('preWarmDashboard');
  const [queueTaskData, setQueueTaskData] = useState('');
  const [isSubmittingQueueTask, setIsSubmittingQueueTask] = useState(false);
  const [expandedJobId, setExpandedJobId] = useState<string | null>(null);
  const [confirmResetModal, setConfirmResetModal] = useState(false);
  const [isResettingAll, setIsResettingAll] = useState(false);
  const [confirmFactoryWipeModal, setConfirmFactoryWipeModal] = useState(false);
  const [isFactoryWiping, setIsFactoryWiping] = useState(false);

  // Global Permanent API URL Control States
  const [activeGlobalApiUrl, setActiveGlobalApiUrl] = useState<string>(() => getEffectivePermanentApiUrl());
  const [permanentApiUrlInput, _setPermanentApiUrlInput] = useState<string>(() => getEffectivePermanentApiUrl());
  const apiUrlDirtyRef = useRef<boolean>(false);
  const setPermanentApiUrlInput = (val: string) => {
    apiUrlDirtyRef.current = true;
    _setPermanentApiUrlInput(val);
  };
  const [apiUrlUpdatedAtIso, setApiUrlUpdatedAtIso] = useState<string>('');
  const [apiUrlUpdatedBy, setApiUrlUpdatedBy] = useState<string>('');
  const [isTestingApiUrl, setIsTestingApiUrl] = useState<boolean>(false);
  const [isSavingApiUrl, setIsSavingApiUrl] = useState<boolean>(false);
  const [apiUrlTestResult, setApiUrlTestResult] = useState<ApiHealthProbeResult | null>(null);

  // Dynamic Sources Registry & Circuit Breaker States
  const [sourcesRegistryDraft, _setSourcesRegistryDraft] = useState<SourcesRegistryConfig>(() => getSourcesRegistry());
  const sourcesDirtyRef = useRef<boolean>(false);
  const setSourcesRegistryDraft = (
    updater: SourcesRegistryConfig | ((prev: SourcesRegistryConfig) => SourcesRegistryConfig),
  ) => {
    sourcesDirtyRef.current = true;
    _setSourcesRegistryDraft(updater);
  };
  const [sourcesHealthMap, setSourcesHealthMap] = useState<Record<string, SourceHealthProbeItem[]>>({});
  const [sourcesCircuits, setSourcesCircuits] = useState<Record<string, CircuitEntry>>(() => getCircuitSnapshot());
  const [sourcesProbeRuntime, setSourcesProbeRuntime] = useState<string>('');
  const [isTestingSources, setIsTestingSources] = useState<boolean>(false);
  const [isSavingSources, setIsSavingSources] = useState<boolean>(false);
  const [isResettingCircuits, setIsResettingCircuits] = useState<boolean>(false);

  // Toast Feedback
  const [toast, setToast] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const notify = (text: string, type: 'success' | 'error' = 'success') => {
    setToast({ text, type });
    setTimeout(() => setToast(null), 4000);
  };

  // Helper: Resolve User Name & Match Search
  const getUserNameByUid = (uid: string) => {
    if (!uid) return 'عضو غير معروف';
    const found = allUsers.find(
      u => u.uid === uid || u.id === uid || (u.username && u.username.toLowerCase() === uid.toLowerCase())
    );
    if (found) return found.displayName || found.username || uid;
    return uid.slice(0, 10);
  };

  const resolveUserByUsernameOrUid = (input: string) => {
    const clean = input.trim().replace(/^@/, '');
    const lower = clean.toLowerCase();
    const found = allUsers.find(
      u =>
        (u.username && u.username.toLowerCase() === lower) ||
        u.uid === clean ||
        u.id === clean ||
        (u.email && u.email.toLowerCase() === lower) ||
        (u.displayName && u.displayName.trim().toLowerCase() === lower)
    );
    return found ? found.uid || found.id : clean;
  };

  const matchesUserSearch = (u: any, q: string) => {
    if (!q.trim()) return true;
    const cleanQ = q.toLowerCase().trim().replace(/^@/, '');
    return (
      (u.displayName || '').toLowerCase().includes(cleanQ) ||
      (u.username || '').toLowerCase().includes(cleanQ) ||
      (u.uid || '').toLowerCase().includes(cleanQ) ||
      (u.email || '').toLowerCase().includes(cleanQ)
    );
  };

  // Cumulative XP / Level Math
  const calculateTotalCumulativeXp = (lvl: number, currentXp: number): number => {
    let total = 0;
    for (let i = 1; i < lvl; i++) {
      total += Math.floor(Math.pow(i, 1.5) * 500) + 500;
    }
    return total + currentXp;
  };

  const calculateLevelAndXpFromTotal = (totalXp: number): { level: number; xp: number } => {
    let lvl = 1;
    let remainingXp = Math.max(0, totalXp);
    let req = Math.floor(Math.pow(lvl, 1.5) * 500) + 500;
    while (remainingXp >= req && lvl < 100) {
      remainingXp -= req;
      lvl++;
      req = Math.floor(Math.pow(lvl, 1.5) * 500) + 500;
    }
    if (lvl >= 100) {
      lvl = 100;
      if (remainingXp > req) remainingXp = req;
    }
    return { level: lvl, xp: remainingXp };
  };

  // Initial Load & Real-Time Firestore Listeners
  useEffect(() => {
    if (
      isPermanentOwnerIdentity(authUser?.uid || authUser?.id, authUser?.email, authUser?.emailVerified) ||
      isPermanentOwnerIdentity(auth.currentUser?.uid, auth.currentUser?.email, auth.currentUser?.emailVerified)
    ) {
      setRole('owner');
    } else if (contextRole && contextRole !== 'user') {
      setRole(contextRole);
    }

    let unsubReports: any;
    let unsubBans: any;
    let unsubRoles: any;
    let unsubPerms: any;
    let unsubUsers: any;
    let unsubRecs: any;
    let unsubSuggestions: any;
    let unsubAudit: any;
    let unsubPromos: any;
    let unsubComments: any;
    let unsubArena: any;
    let unsubLeaks: any;
    let unsubApiConfig: any;
    let unsubSourcesRegistry: any;

    const initRealtimeSync = async () => {
      try {
        const [sliderCfg, tgCfg, monCfg, curCfg, mangaCurCfg, apiCfg, sourcesCfg] = await Promise.all([
          moderationService.getGlobalSettings('slider'),
          moderationService.getGlobalSettings('telegramLinks'),
          moderationService.getGlobalSettings('monetization'),
          moderationService.getGlobalSettings('animeCuration'),
          moderationService.getGlobalSettings('mangaCuration'),
          moderationService.getGlobalSettings('apiConfig'),
          moderationService.getGlobalSettings('sourcesRegistry')
        ]);
        const activeTag = typeof document !== 'undefined' ? document.activeElement?.tagName : undefined;
        const isTypingInForm = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';
        const isEditingApiUrl =
          typeof document !== 'undefined' &&
          document.activeElement?.getAttribute('data-admin-api-url') === 'true';
        const currentUid = auth.currentUser?.uid || authUser?.uid || authUser?.id || 'anon';
        const shouldHydrateSettings = lastHydratedSettingsUidRef.current !== currentUid;

        if (sourcesCfg && Array.isArray(sourcesCfg.sources)) {
          const normSources = setRuntimeSourcesRegistry(sourcesCfg, true);
          if (!sourcesDirtyRef.current) {
            _setSourcesRegistryDraft(normSources);
          }
        }

        if (apiCfg?.permanentApiUrl) {
          const clean = normalizeRemoteApiUrl(apiCfg.permanentApiUrl);
          if (clean) {
            setActiveGlobalApiUrl(clean);
            if (!apiUrlDirtyRef.current && !isEditingApiUrl) {
              _setPermanentApiUrlInput(clean);
            }
            syncGlobalPermanentApiUrlFromConfig(clean, apiCfg.updatedAtMs || parseTimestampMs(apiCfg.updatedAt));
          }
          if (apiCfg.updatedAtIso) setApiUrlUpdatedAtIso(String(apiCfg.updatedAtIso));
          if (apiCfg.updatedByEmail) setApiUrlUpdatedBy(String(apiCfg.updatedByEmail));
        }
        if (sliderCfg && shouldHydrateSettings && !isTypingInForm) {
          lastHydratedSettingsUidRef.current = currentUid;
          const normalizedDualHome = normalizeDualHomeConfig(sliderCfg.dualHomeConfig);
          setSliderLimit(Math.min(10, Math.max(1, Number(sliderCfg.limit) || 5)));
          setSliderSeason(sliderCfg.season || 'auto');
          setSliderMode(sliderCfg.sliderMode || 'best_season');
          setAnimeBannerStyle(sliderCfg.animeBannerStyle || 'classic');
          if (Array.isArray(sliderCfg.customAnime)) setCustomSliderAnime(sliderCfg.customAnime);
          setSliderSpeed(Math.min(15, Math.max(2, Number(sliderCfg.speed) || 4)));
          setGlobalAnnouncement(sliderCfg.globalAnnouncement || '');

          setMangaBannerStyle(sliderCfg.mangaBannerStyle || 'split');
          setMangaBannerLimit(Math.min(10, Math.max(1, Number(sliderCfg.mangaBannerLimit) || 5)));
          setMangaSliderMode(sliderCfg.mangaSliderMode || 'trending');
          if (Array.isArray(sliderCfg.customMangaBanner)) setCustomMangaBanner(sliderCfg.customMangaBanner);
          setMangaBannerSpeed(Math.min(15, Math.max(2, Number(sliderCfg.mangaBannerSpeed) || 5)));
          setMangaAnnouncement(sliderCfg.mangaAnnouncement || '');
          setDualHomeConfig(normalizedDualHome);
          writeCachedSliderSettings({ ...sliderCfg, dualHomeConfig: normalizedDualHome });
        }
        if (curCfg) {
          const pAnime = Array.isArray(curCfg.pinnedAnime) ? curCfg.pinnedAnime : [];
          const hAnime = Array.isArray(curCfg.hiddenAnime) ? curCfg.hiddenAnime : [];
          setPinnedAnimeList(pAnime);
          setHiddenAnimeList(hAnime);
          writeCachedAnimeCuration({ pinnedAnime: pAnime, hiddenAnime: hAnime });
        }
        if (mangaCurCfg) {
          const pManga = Array.isArray(mangaCurCfg.pinnedManga) ? mangaCurCfg.pinnedManga : [];
          const hManga = Array.isArray(mangaCurCfg.hiddenManga) ? mangaCurCfg.hiddenManga : [];
          setPinnedMangaList(pManga);
          setHiddenMangaList(hManga);
          writeCachedMangaCuration({ pinnedManga: pManga, hiddenManga: hManga });
        }
        if (tgCfg && shouldHydrateSettings && !isTypingInForm) {
          if (tgCfg.helpTelegramUrl) setHelpTelegramUrl(tgCfg.helpTelegramUrl);
          if (tgCfg.groupTelegramUrl) setGroupTelegramUrl(tgCfg.groupTelegramUrl);
          if (tgCfg.donateTelegramUrl) setDonateTelegramUrl(tgCfg.donateTelegramUrl);
        }
        if (monCfg && shouldHydrateSettings && !isTypingInForm) {
          if (monCfg.mode) setMonetizationMode(monCfg.mode);
          if (monCfg.directLinkUrl && !monCfg.directLinkUrl.includes('effectivecpmnetwork.com')) {
            setDirectLinkUrl(monCfg.directLinkUrl);
          }
          if (monCfg.backupDirectLinkUrl) setBackupDirectLinkUrl(monCfg.backupDirectLinkUrl);
          if (monCfg.videoAdUrl !== undefined) setVideoAdUrl(monCfg.videoAdUrl);
          if (monCfg.vastTagUrl !== undefined) setVastTagUrl(monCfg.vastTagUrl);
          if (monCfg.admobRewardedId !== undefined) setAdmobRewardedId(monCfg.admobRewardedId);
          if (monCfg.startIoEnabled !== undefined) setStartIoEnabled(Boolean(monCfg.startIoEnabled));
          if (monCfg.startIoAppId !== undefined) {
            setStartIoAppId(String(monCfg.startIoAppId || '').trim() || DEFAULT_STARTIO_APP_ID);
          }
          if (monCfg.startIoAppOpenEnabled !== undefined) setStartIoAppOpenEnabled(Boolean(monCfg.startIoAppOpenEnabled));
          if (monCfg.startIoRewardedEnabled !== undefined) setStartIoRewardedEnabled(Boolean(monCfg.startIoRewardedEnabled));
          if (monCfg.startIoInterstitialEnabled !== undefined) setStartIoInterstitialEnabled(Boolean(monCfg.startIoInterstitialEnabled));
          if (monCfg.startIoBannerEnabled !== undefined) setStartIoBannerEnabled(Boolean(monCfg.startIoBannerEnabled));
          if (monCfg.startIoPlacements && typeof monCfg.startIoPlacements === 'object') {
            setStartIoPlacements(normalizeStartIoPlacements(monCfg.startIoPlacements));
          }
          if (monCfg.remoteAds && typeof monCfg.remoteAds === 'object') {
            setRemoteAdsConfig(normalizeRemoteAdsConfig(monCfg.remoteAds));
          }
          if (monCfg.scriptCode !== undefined) setScriptCode(monCfg.scriptCode);
          if (monCfg.requireClickVerification !== undefined) setRequireClickVerification(Boolean(monCfg.requireClickVerification));
          if (monCfg.cooldownSeconds !== undefined && Number.isFinite(Number(monCfg.cooldownSeconds))) {
            setAdCooldownSeconds(Math.max(0, Number(monCfg.cooldownSeconds)));
          }
          if (monCfg.stayTime !== undefined) setStayTime(Math.max(30, Number(monCfg.stayTime) || 30));
          if (monCfg.rewardCoins !== undefined && Number.isFinite(Number(monCfg.rewardCoins))) {
            setAdRewardCoins(Math.max(0, Number(monCfg.rewardCoins)));
          }
          if (monCfg.rewardXp !== undefined && Number.isFinite(Number(monCfg.rewardXp))) {
            setAdRewardXp(Math.max(0, Number(monCfg.rewardXp)));
          }
          if (monCfg.dailyLimit !== undefined && Number.isFinite(Number(monCfg.dailyLimit))) {
            setAdDailyLimit(Math.max(1, Number(monCfg.dailyLimit)));
          }
          if (monCfg.enableAdCosmeticTrials !== undefined) setEnableAdCosmeticTrials(Boolean(monCfg.enableAdCosmeticTrials));
          if (monCfg.enableVipShowcase !== undefined) setEnableVipShowcase(Boolean(monCfg.enableVipShowcase));
          if (Array.isArray(monCfg.customAds)) setCustomAdsList(monCfg.customAds);
        }

        const adStatsCfg = await moderationService.getGlobalSettings('adStats');
        if (adStatsCfg) {
          setAdStatsData({
            totalViews: Number(adStatsCfg.totalViews) || 0,
            totalCoinsDistributed: Number(adStatsCfg.totalCoinsDistributed) || 0,
            totalXpDistributed: Number(adStatsCfg.totalXpDistributed) || 0,
            dailyViews: adStatsCfg.dailyViews || {},
            lastViewAt: adStatsCfg.lastViewAt
          });
        }
      } catch {}

      // Verify session & permissions server-side via Firebase Admin SDK
      setIsServerVerifying(true);
      const verifiedSession = await moderationService.verifyServerAdminSession();
      setIsServerVerifying(false);

      let curRole: RoleLevel = 'user';
      if (verifiedSession) {
        setServerSession(verifiedSession);
        curRole = verifiedSession.role;
        setRole(verifiedSession.role);
        setModPerms(verifiedSession.permissions);
      } else {
        curRole = await moderationService.getCurrentUserRole(authUser);
        setRole(curRole);
        if (auth.currentUser?.uid) {
          const myDoc = await getDoc(doc(db, 'globalRoles', auth.currentUser.uid)).catch(() => null);
          if (myDoc && myDoc.exists()) {
            const d = myDoc.data();
            setModPerms({
              canBan: d.canBan ?? false,
              canNotify: d.canNotify ?? false,
              canManageSettings: d.canManageSettings ?? false,
              canViewRoles: d.canViewRoles ?? false
            });
          }
        }
      }

      if (curRole === 'user' && !isPermanentOwnerIdentity(authUser?.uid || authUser?.id, authUser?.email, authUser?.emailVerified)) return;

      moderationService.getAllUsers().then(fetched => {
        if (fetched.length > 0) setAllUsers(fetched);
      });

      let lastSnapshotErrAt = 0;
      const reportListenerError = (label: string) => (err: any) => {
        console.warn(`[AdminDashboard] listener failed (${label}):`, err?.message || err);
        const now = Date.now();
        if (now - lastSnapshotErrAt > 12000) {
          lastSnapshotErrAt = now;
          notify(`تعذر تحديث ${label} (${err?.code === 'permission-denied' ? 'تحقق من صلاحيات الحساب' : 'خطأ في الاتصال'})`, 'error');
        }
      };

      unsubReports = onSnapshot(
        query(collection(db, 'reports'), limit(200)),
        snap => {
          const list: any[] = [];
          snap.forEach(d => list.push({ id: d.id, ...d.data() }));
          list.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
          setReports(list);
        },
        reportListenerError('البلاغات')
      );

      unsubBans = onSnapshot(
        query(collection(db, 'bannedUsers'), limit(300)),
        snap => {
          const list: any[] = [];
          snap.forEach(d => list.push({ id: d.id, uid: d.id, ...d.data() }));
          setBannedUsers(list);
        },
        reportListenerError('قائمة الحظر')
      );

      unsubRoles = onSnapshot(
        query(collection(db, 'globalRoles'), limit(200)),
        snap => {
          const list: any[] = [];
          snap.forEach(d => list.push({ id: d.id, uid: d.id, ...d.data() }));
          setUsersInfo(list);
        },
        reportListenerError('الرتب والصلاحيات')
      );

      unsubUsers = onSnapshot(
        query(collection(db, 'users'), limit(300)),
        snap => {
          const list: any[] = [];
          snap.forEach(d => list.push({ id: d.id, uid: d.id, ...d.data() }));
          setAllUsers(list);
        },
        reportListenerError('قائمة الأعضاء')
      );

      unsubRecs = onSnapshot(
        query(collection(db, 'recommendations'), limit(200)),
        snap => {
          const list: any[] = [];
          snap.forEach(d => list.push({ id: d.id, ...d.data() }));
          list.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
          setRecommendations(list as Recommendation[]);
        },
        reportListenerError('التوصيات')
      );

      unsubSuggestions = onSnapshot(
        query(collection(db, 'suggestions'), limit(200)),
        snap => {
          const list: any[] = [];
          snap.forEach(d => list.push({ id: d.id, ...d.data() }));
          list.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
          setSuggestionsList(list);
        },
        reportListenerError('الاقتراحات')
      );

      unsubAudit = onSnapshot(
        query(collection(db, 'auditLogs'), limit(120)),
        snap => {
          const list: any[] = [];
          snap.forEach(d => list.push({ id: d.id, ...d.data() }));
          list.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
          setAuditLogs(list.slice(0, 100));
        },
        reportListenerError('سجل الإدارة')
      );

      unsubPromos = onSnapshot(
        query(collection(db, 'promoCodes'), limit(150)),
        snap => {
          const list: any[] = [];
          snap.forEach(d => list.push({ id: d.id, ...d.data() }));
          list.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
          setPromoCodesList(list);
        },
        reportListenerError('الأكواد')
      );

      unsubComments = onSnapshot(
        query(collection(db, 'comments'), limit(200)),
        snap => {
          const list: any[] = [];
          snap.forEach(d => list.push({ id: d.id, _collection: 'comments', ...d.data() }));
          list.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
          setLiveComments(list);
        },
        reportListenerError('التعليقات')
      );

      unsubArena = onSnapshot(
        query(collection(db, 'arenaFeed'), limit(150)),
        snap => {
          const list: any[] = [];
          snap.forEach(d => list.push({ id: d.id, _collection: 'arenaFeed', ...d.data() }));
          list.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
          setLiveArenaPosts(list);
        },
        reportListenerError('منشورات الحلبة')
      );

      unsubLeaks = onSnapshot(
        query(collection(db, 'otakuLeaks'), limit(150)),
        snap => {
          const list: any[] = [];
          snap.forEach(d => list.push({ id: d.id, _collection: 'otakuLeaks', ...d.data() }));
          list.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
          setLiveLeaks(list);
        },
        reportListenerError('التسريبات')
      );

      unsubApiConfig = onSnapshot(
        doc(db, 'globalSettings', 'apiConfig'),
        (snap) => {
          if (!snap.exists()) return;
          const d = snap.data() as any;
          const clean = normalizeRemoteApiUrl(d?.permanentApiUrl);
          if (clean) {
            setActiveGlobalApiUrl(clean);
            syncGlobalPermanentApiUrlFromConfig(clean, d?.updatedAtMs || parseTimestampMs(d?.updatedAt));
          }
          if (d?.updatedAtIso) setApiUrlUpdatedAtIso(String(d.updatedAtIso));
          if (d?.updatedByEmail) setApiUrlUpdatedBy(String(d.updatedByEmail));
        },
        reportListenerError('إعدادات الخادم')
      );

      unsubSourcesRegistry = onSnapshot(
        doc(db, 'globalSettings', 'sourcesRegistry'),
        (snap) => {
          if (!snap.exists()) return;
          const d = snap.data() as any;
          if (d && Array.isArray(d.sources)) {
            const synced = setRuntimeSourcesRegistry(d, true);
            if (!sourcesDirtyRef.current) {
              _setSourcesRegistryDraft(synced);
            }
          }
        },
        reportListenerError('سجل المصادر')
      );

      if (auth.currentUser?.uid) {
        unsubPerms = onSnapshot(
          doc(db, 'globalRoles', auth.currentUser.uid),
          snap => {
            if (snap.exists()) {
              const d = snap.data();
              setModPerms({
                canBan: d.canBan ?? false,
                canNotify: d.canNotify ?? false,
                canManageSettings: d.canManageSettings ?? false,
                canViewRoles: d.canViewRoles ?? false
              });
            }
          },
          reportListenerError('صلاحيات المشرف')
        );
      }
    };

    initRealtimeSync();
    return () => {
      if (unsubReports) unsubReports();
      if (unsubBans) unsubBans();
      if (unsubRoles) unsubRoles();
      if (unsubPerms) unsubPerms();
      if (unsubUsers) unsubUsers();
      if (unsubRecs) unsubRecs();
      if (unsubSuggestions) unsubSuggestions();
      if (unsubAudit) unsubAudit();
      if (unsubPromos) unsubPromos();
      if (unsubComments) unsubComments();
      if (unsubArena) unsubArena();
      if (unsubLeaks) unsubLeaks();
      if (unsubApiConfig) unsubApiConfig();
      if (unsubSourcesRegistry) unsubSourcesRegistry();
    };
  }, [authUser, contextRole]);

  // Poll Scraper Queue when viewing queue sub-tab (authenticated via Firebase Admin SDK token)
  useEffect(() => {
    if (workspace !== 'platform' || platformSubTab !== 'queue') return;
    const fetchStatus = async () => {
      try {
        const { res, data } = await fetchAdminCacheJson('/api/queue/status');
        if (res.ok && data?.success) setQueueStatus(data);
      } catch {}
    };
    fetchStatus();
    const interval = setInterval(fetchStatus, 3000);
    return () => clearInterval(interval);
  }, [workspace, platformSubTab]);

  // Real Anime Search for Broadcast Notification Link (Fixed!)
  useEffect(() => {
    const q = animeSearchQuery.trim();
    if (interactiveLinkChoice !== 'anime' || q.length < 2 || selectedNotifAnime) {
      setAnimeSuggestions([]);
      setIsSearchingAnime(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsSearchingAnime(true);
      try {
        const res = await fetch(`/api/anime/search?q=${encodeURIComponent(q)}`, {
          signal: controller.signal
        });
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          setAnimeSuggestions(json.data.slice(0, 10));
        } else {
          setAnimeSuggestions([]);
        }
      } catch (e: any) {
        if (e?.name !== 'AbortError') setAnimeSuggestions([]);
      } finally {
        if (!controller.signal.aborted) setIsSearchingAnime(false);
      }
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [animeSearchQuery, interactiveLinkChoice, selectedNotifAnime]);

  // Real Anime Search for Custom Slider
  useEffect(() => {
    const q = sliderSearchQuery.trim();
    if (sliderMode !== 'custom' || q.length < 2) {
      setSliderSearchResults([]);
      setIsSearchingSliderAnime(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsSearchingSliderAnime(true);
      try {
        const res = await fetch(`/api/anime/search?q=${encodeURIComponent(q)}`, {
          signal: controller.signal
        });
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          setSliderSearchResults(json.data.slice(0, 10));
        } else {
          setSliderSearchResults([]);
        }
      } catch (e: any) {
        if (e?.name !== 'AbortError') setSliderSearchResults([]);
      } finally {
        if (!controller.signal.aborted) setIsSearchingSliderAnime(false);
      }
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [sliderSearchQuery, sliderMode]);

  // Real Manga/Manhwa Search for Custom Manga Banner
  useEffect(() => {
    const q = mangaBannerSearchQuery.trim();
    if (mangaSliderMode !== 'custom' || q.length < 2) {
      setMangaBannerSearchResults([]);
      setIsSearchingMangaBanner(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsSearchingMangaBanner(true);
      try {
        const res = await fetch(`/api/manga/search?q=${encodeURIComponent(q)}`, {
          signal: controller.signal
        });
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          setMangaBannerSearchResults(json.data.slice(0, 10));
        } else {
          setMangaBannerSearchResults([]);
        }
      } catch (e: any) {
        if (e?.name !== 'AbortError') setMangaBannerSearchResults([]);
      } finally {
        if (!controller.signal.aborted) setIsSearchingMangaBanner(false);
      }
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [mangaBannerSearchQuery, mangaSliderMode]);

  // Real Anime / Manga Search for Content Curation (Pinning & Hiding)
  useEffect(() => {
    const q = curationSearchQuery.trim();
    if (workspace !== 'platform' || platformSubTab !== 'curation' || q.length < 2) {
      setCurationSearchResults([]);
      setIsSearchingCurationAnime(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsSearchingCurationAnime(true);
      try {
        const endpoint =
          curationMediaType === 'manga'
            ? `/api/manga/search?q=${encodeURIComponent(q)}`
            : `/api/anime/search?q=${encodeURIComponent(q)}`;
        const res = await fetch(endpoint, { signal: controller.signal });
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          setCurationSearchResults(json.data.slice(0, 12));
        } else {
          setCurationSearchResults([]);
        }
      } catch (e: any) {
        if (e?.name !== 'AbortError') setCurationSearchResults([]);
      } finally {
        if (!controller.signal.aborted) setIsSearchingCurationAnime(false);
      }
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [curationSearchQuery, workspace, platformSubTab, curationMediaType]);

  // Auto-resolve missing anime titles & posters for older recommendations and self-heal Firestore docs
  useEffect(() => {
    if (recommendations.length === 0) return;

    const missingIds = new Set<string>();
    recommendations.forEach(rec => {
      if (rec.animeId && (!rec.animeTitle || rec.animeTitle === 'أنمي' || !rec.animePosterUrl)) {
        if (!resolvedAnimeMeta[rec.animeId]) missingIds.add(String(rec.animeId));
      }
      if (rec.targetAnimeId && !rec.targetAnimePosterUrl) {
        if (!resolvedAnimeMeta[rec.targetAnimeId]) missingIds.add(String(rec.targetAnimeId));
      }
    });

    if (missingIds.size === 0) return;

    let cancelled = false;
    (async () => {
      const newlyFetched: Record<string, { title: string; posterUrl: string }> = {};
      for (const animeId of Array.from(missingIds)) {
        if (cancelled) break;
        try {
          const res = await fetch(`/api/anime/details/${encodeURIComponent(animeId)}`);
          const json = await res.json();
          const data = json?.data || json;
          if (data && (data.title || data.posterUrl)) {
            newlyFetched[animeId] = {
              title: data.title || animeId,
              posterUrl: data.posterUrl || ''
            };
          }
        } catch {}
      }

      if (cancelled || Object.keys(newlyFetched).length === 0) return;
      setResolvedAnimeMeta(prev => ({ ...prev, ...newlyFetched }));

      // Self-heal Firestore recommendation docs so they permanently store both anime titles & posters
      for (const rec of recommendations) {
        if (!rec.id) continue;
        const patch: Record<string, string> = {};
        const srcMeta = newlyFetched[rec.animeId] || resolvedAnimeMeta[rec.animeId];
        const tgtMeta = newlyFetched[rec.targetAnimeId] || resolvedAnimeMeta[rec.targetAnimeId];

        if ((!rec.animeTitle || rec.animeTitle === 'أنمي') && srcMeta?.title) {
          patch.animeTitle = srcMeta.title;
        }
        if (!rec.animePosterUrl && srcMeta?.posterUrl) {
          patch.animePosterUrl = srcMeta.posterUrl;
        }
        if (!rec.targetAnimePosterUrl && tgtMeta?.posterUrl) {
          patch.targetAnimePosterUrl = tgtMeta.posterUrl;
        }

        if (Object.keys(patch).length > 0) {
          updateDoc(doc(db, 'recommendations', rec.id), patch).catch(() => {});
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [recommendations]);

  const writeAudit = (actionType: string, targetLabel: string, details: string) => {
    const myProfile = allUsers.find(u => u.uid === auth.currentUser?.uid);
    const actorName = myProfile?.displayName || authUser?.displayName || authUser?.email || 'مشرف';
    moderationService.logAuditAction({
      actionType,
      targetLabel,
      details,
      actorName,
      actorRole: role || 'staff'
    });
  };

  // Computed Metrics
  const pendingReportsCount = useMemo(() => reports.filter(r => r.status === 'pending').length, [reports]);
  const pendingRecsCount = useMemo(
    () => recommendations.filter(r => (r.status || 'approved') === 'pending').length,
    [recommendations]
  );
  const totalModerationBadge = pendingReportsCount + pendingRecsCount + suggestionsList.length;

  // Unified Live Content Stream (Comments + Community Posts + Arena Feed + Leaks)
  const unifiedLiveContent = useMemo(() => {
    const items: any[] = [];

    liveComments.forEach(c => {
      const isComm = c.animeId === 'community' || c.animeId === 'community_reply';
      items.push({
        uniqueKey: `comments:${c.id}`,
        id: c.id,
        collectionName: 'comments',
        sourceType: isComm ? 'community_posts' : 'anime_comments',
        sourceLabel: isComm ? (c.animeId === 'community_reply' ? 'رد في المجتمع' : 'منشور مجتمع') : `تعليق أنمي (${c.animeId})`,
        authorId: c.userId || '',
        authorName: c.userDisplayName || getUserNameByUid(c.userId),
        text: c.text || '',
        isSpoiler: !!c.isSpoiler,
        animeId: c.animeId || '',
        likes: c.likes || 0,
        createdAtSec: c.createdAt?.seconds || 0
      });
    });

    liveArenaPosts.forEach(p => {
      items.push({
        uniqueKey: `arenaFeed:${p.id}`,
        id: p.id,
        collectionName: 'arenaFeed',
        sourceType: 'arena_feed',
        sourceLabel: 'منشور ساحة الأوتاكو',
        authorId: p.authorId || '',
        authorName: p.authorName || getUserNameByUid(p.authorId),
        text: p.content || p.text || p.title || '',
        isSpoiler: false,
        animeId: 'arena',
        likes: p.likes || 0,
        createdAtSec: p.createdAt?.seconds || 0
      });
    });

    liveLeaks.forEach(l => {
      items.push({
        uniqueKey: `otakuLeaks:${l.id}`,
        id: l.id,
        collectionName: 'otakuLeaks',
        sourceType: 'leaks',
        sourceLabel: `تسريب / خبر (${l.tag || 'عام'})`,
        authorId: l.authorId || '',
        authorName: l.source || 'ناشر تسريبات',
        text: `${l.title ? l.title + ' — ' : ''}${l.summary || ''}`,
        isSpoiler: false,
        animeId: 'leaks',
        likes: l.likes || 0,
        createdAtSec: l.createdAt?.seconds || 0
      });
    });

    items.sort((a, b) => b.createdAtSec - a.createdAtSec);
    return items;
  }, [liveComments, liveArenaPosts, liveLeaks, allUsers]);

  const filteredLiveContent = useMemo(() => {
    return unifiedLiveContent.filter(item => {
      if (liveContentSource !== 'all' && item.sourceType !== liveContentSource) return false;
      const q = liveContentSearch.toLowerCase().trim();
      if (!q) return true;
      return (
        (item.text || '').toLowerCase().includes(q) ||
        (item.authorName || '').toLowerCase().includes(q) ||
        (item.authorId || '').toLowerCase().includes(q) ||
        (item.sourceLabel || '').toLowerCase().includes(q)
      );
    });
  }, [unifiedLiveContent, liveContentSource, liveContentSearch]);

  const toggleSelectContentItem = (uniqueKey: string) => {
    setSelectedContentIds(prev =>
      prev.includes(uniqueKey) ? prev.filter(k => k !== uniqueKey) : [...prev, uniqueKey]
    );
  };

  const toggleSelectAllVisibleContent = () => {
    const visibleKeys = filteredLiveContent.slice(0, 60).map(i => i.uniqueKey);
    const allSelected = visibleKeys.length > 0 && visibleKeys.every(k => selectedContentIds.includes(k));
    if (allSelected) {
      setSelectedContentIds(prev => prev.filter(k => !visibleKeys.includes(k)));
    } else {
      setSelectedContentIds(Array.from(new Set([...selectedContentIds, ...visibleKeys])));
    }
  };

  const handleDeleteSingleLiveItem = async (item: any) => {
    try {
      await moderationService.authorizeServerModerationAction('delete_content', item.id, {
        collectionName: item.collectionName,
      });
      await deleteDoc(doc(db, item.collectionName, item.id));
      setSelectedContentIds(prev => prev.filter(k => k !== item.uniqueKey));
      writeAudit('report', item.authorName || item.id, `حذف مباشر لـ ${item.sourceLabel}: "${(item.text || '').slice(0, 40)}"`);
      notify('تم حذف المحتوى فوراً');
    } catch (err: any) {
      notify(err?.message || 'تعذر حذف المحتوى', 'error');
    }
  };

  const handleBulkDeleteSelectedContent = async () => {
    if (selectedContentIds.length === 0) return;
    try {
      await moderationService.authorizeServerModerationAction('delete_content', 'bulk_delete', {
        count: selectedContentIds.length,
      });
      const toDelete = unifiedLiveContent.filter(i => selectedContentIds.includes(i.uniqueKey));
      await Promise.all(
        toDelete.map(item => deleteDoc(doc(db, item.collectionName, item.id)).catch(() => {}))
      );
      writeAudit('report', `${toDelete.length} عنصر محتوى`, `حذف جماعي لـ ${toDelete.length} منشور/تعليق محدد`);
      setSelectedContentIds([]);
      notify(`تم حذف ${toDelete.length} عنصر محدد بنجاح`);
    } catch (err: any) {
      notify(err?.message || 'حدث خطأ أثناء الحذف الجماعي', 'error');
    }
  };

  const handleToggleLiveCommentSpoiler = async (item: any) => {
    if (item.collectionName !== 'comments') return;
    try {
      await moderationService.authorizeServerModerationAction('edit_comment', item.id, {
        isSpoiler: !item.isSpoiler,
      });
      await updateDoc(doc(db, 'comments', item.id), {
        isSpoiler: !item.isSpoiler
      });
      notify(!item.isSpoiler ? 'تم وضع علامة حرق (Spoiler) على التعليق' : 'تمت إزالة علامة الحرق');
    } catch (err: any) {
      notify(err?.message || 'تعذر تحديث حالة الحرق', 'error');
    }
  };

  const handleSaveLiveCommentEdit = async (item: any) => {
    if (!editingLiveCommentText.trim() || item.collectionName !== 'comments') return;
    try {
      await moderationService.authorizeServerModerationAction('edit_comment', item.id);
      await updateDoc(doc(db, 'comments', item.id), {
        text: editingLiveCommentText.trim()
      });
      writeAudit('report', item.authorName || item.id, `تعديل نص تعليق إدارياً`);
      setEditingLiveCommentId(null);
      setEditingLiveCommentText('');
      notify('تم حفظ تعديل التعليق بنجاح');
    } catch (err: any) {
      notify(err?.message || 'تعذر تعديل التعليق', 'error');
    }
  };

  const handleQuickMuteAuthor = async (authorId: string, authorName: string) => {
    if (!authorId) return;
    try {
      const targetUser = allUsers.find(u => u.uid === authorId || u.id === authorId);
      const nextMute = !(targetUser?.isMuted);
      await moderationService.restrictMember(authorId, { isMuted: nextMute });
      writeAudit('member_edit', authorName, nextMute ? 'كتم العضو من النشر والتعليق' : 'فك كتم العضو');
      notify(nextMute ? `تم كتم العضو (${authorName}) من التعليق والنشر` : `تم فك الكتم عن (${authorName})`);
    } catch (err: any) {
      notify(err?.message || 'تعذر تطبيق الكتم على العضو', 'error');
    }
  };

  const statsMetrics = useMemo(() => {
    const totalUsersCount = allUsers.length || 1;
    let totalCoins = 0;
    let totalXP = 0;
    let maxLevel = 1;
    let sumLevels = 0;

    allUsers.forEach(u => {
      totalCoins += Number(u.coins || 0);
      totalXP += Number(u.xp || 0);
      const lvl = Number(u.level || 1);
      sumLevels += lvl;
      if (lvl > maxLevel) maxLevel = lvl;
    });

    return {
      totalUsers: allUsers.length,
      totalBans: bannedUsers.length,
      totalStaff: usersInfo.length || 1,
      pendingReports: pendingReportsCount,
      resolvedReports: reports.filter(r => r.status !== 'pending').length,
      pendingRecs: pendingRecsCount,
      approvedRecs: recommendations.filter(r => (r.status || 'approved') === 'approved').length,
      mutedCount: allUsers.filter(u => u.isMuted).length,
      restrictedCount: allUsers.filter(u => u.isGamesRestricted || u.isCoinsRestricted).length,
      totalCoins,
      totalXP,
      maxLevel,
      avgCoins: Math.round(totalCoins / totalUsersCount),
      avgLevel: Math.round((sumLevels / totalUsersCount) * 10) / 10,
      segments: {
        starter: allUsers.filter(u => (u.level || 1) <= 5).length,
        regular: allUsers.filter(u => (u.level || 1) > 5 && (u.level || 1) <= 15).length,
        veteran: allUsers.filter(u => (u.level || 1) > 15 && (u.level || 1) <= 30).length,
        elite: allUsers.filter(u => (u.level || 1) > 30).length
      }
    };
  }, [allUsers, bannedUsers, usersInfo, reports, recommendations, pendingReportsCount, pendingRecsCount]);

  // Handlers
  const handleResolveReport = async (
    report: any,
    resolution: 'deleted_content' | 'dismissed'
  ) => {
    try {
      await moderationService.resolveReport(report.id, resolution, report.contentType, report.contentId);
      writeAudit(
        'report',
        getUserNameByUid(report.authorId || report.reporterId),
        resolution === 'deleted_content' ? `حذف محتوى مخالف (${report.reason})` : `تجاهل وإغلاق بلاغ (${report.reason})`
      );
      notify(resolution === 'deleted_content' ? 'تم حذف المحتوى المخالف وإغلاق البلاغ' : 'تم حفظ وتجاهل البلاغ');
    } catch (err: any) {
      notify(err?.message || 'تعذر معالجة البلاغ', 'error');
    }
  };

  const handleApproveRec = async (rec: any) => {
    try {
      await moderationService.authorizeServerModerationAction('manage_recommendations', rec.id, {
        status: 'approved',
      });
      const recRef = doc(db, 'recommendations', rec.id);
      await updateDoc(recRef, {
        status: 'approved',
        rejectionReason: deleteField()
      });
      if (rec.status !== 'approved' && rec.userId) {
        await updateDoc(doc(db, 'users', rec.userId), {
          approvedRecommendationsCount: increment(1),
          recommendationsAccepted: increment(1)
        }).catch(() => {});
      }
      if (rec.userId) {
        await notificationsService.createUserNotification(rec.userId, {
          title: 'تم اعتماد توصيتك',
          body: `تمت الموافقة على توصيتك لأنمي "${rec.targetAnimeTitle}".`,
          type: 'social',
          imageUrl: rec.targetAnimePosterUrl || rec.animePosterUrl || '',
          linkTo: `anime_details:${rec.animeId}`
        });
      }
      writeAudit('recommendation', rec.targetAnimeTitle || 'توصية', `اعتماد توصية العضو ${getUserNameByUid(rec.userId)}`);
      notify('تم قبول ونشر التوصية');
    } catch (err: any) {
      notify(err?.message || 'فشل في قبول التوصية', 'error');
    }
  };

  const handleRejectRec = async (rec: any, reason: string) => {
    if (!reason.trim()) {
      notify('يرجى كتابة سبب الرفض', 'error');
      return;
    }
    try {
      await moderationService.authorizeServerModerationAction('manage_recommendations', rec.id, {
        status: 'rejected',
      });
      await updateDoc(doc(db, 'recommendations', rec.id), {
        status: 'rejected',
        rejectionReason: reason.trim()
      });
      if (rec.status === 'approved' && rec.userId) {
        await updateDoc(doc(db, 'users', rec.userId), {
          approvedRecommendationsCount: increment(-1),
          recommendationsAccepted: increment(-1)
        }).catch(() => {});
      }
      if (rec.userId) {
        await notificationsService.createUserNotification(rec.userId, {
          title: 'تحديث بخصوص توصيتك',
          body: `لم تتم الموافقة على توصيتك لـ "${rec.targetAnimeTitle}". السبب: ${reason.trim()}`,
          type: 'system',
          imageUrl: rec.targetAnimePosterUrl || rec.animePosterUrl || '',
          linkTo: 'rewards'
        });
      }
      writeAudit('recommendation', rec.targetAnimeTitle || 'توصية', `رفض توصية (${reason.trim()})`);
      setRecIdBeingRejected(null);
      setRecRejectionReasonInput('');
      notify('تم رفض التوصية وإشعار العضو');
    } catch (err: any) {
      notify(err?.message || 'فشل في رفض التوصية', 'error');
    }
  };

  const handleDeleteRec = async (recId: string) => {
    try {
      const rec = recommendations.find(r => r.id === recId);
      await moderationService.deleteRecommendation(recId);
      if (rec && rec.status === 'approved' && rec.userId) {
        await updateDoc(doc(db, 'users', rec.userId), {
          approvedRecommendationsCount: increment(-1),
          recommendationsAccepted: increment(-1)
        }).catch(() => {});
      }
      writeAudit('recommendation', rec?.targetAnimeTitle || recId, 'حذف نهائي للتوصية');
      setRecIdBeingDeleted(null);
      notify('تم حذف التوصية نهائياً');
    } catch (err: any) {
      notify(err?.message || 'فشل حذف التوصية', 'error');
    }
  };

  const handleDeleteSuggestion = async (id: string) => {
    try {
      await moderationService.authorizeServerModerationAction('manage_suggestions', id);
      await deleteDoc(doc(db, 'suggestions', id));
      setSuggestionBeingDeleted(null);
      notify('تمت أرشفة وحذف الرسالة');
    } catch (err: any) {
      notify(err?.message || 'فشل حذف الرسالة', 'error');
    }
  };

  const handleReplyToSuggestion = async (s: any) => {
    if (!suggestionReplyText.trim()) return;
    try {
      await moderationService.authorizeServerModerationAction('manage_suggestions', s.id);
      await updateDoc(doc(db, 'suggestions', s.id), {
        adminReply: suggestionReplyText.trim(),
        repliedAt: serverTimestamp(),
        repliedBy: authUser?.displayName || 'الإدارة',
        status: 'replied'
      });
      if (s.userId && s.userId !== 'guest_user') {
        await notificationsService.createUserNotification(s.userId, {
          title: s.type === 'complaint' ? 'رد الإدارة على تذكرتك / شكواك' : 'رد الإدارة على اقتراحك',
          body: suggestionReplyText.trim(),
          type: 'system',
          linkTo: 'support_suggestions'
        });
      }
      writeAudit('suggestion', s.displayName || 'عضو', `رد على تذكرة: ${suggestionReplyText.trim().slice(0, 60)}`);
      setReplyingSuggestion(null);
      setSuggestionReplyText('');
      notify('تم حفظ الرد على التذكرة وإرساله لإشعارات العضو');
    } catch (err: any) {
      notify(err?.message || 'تعذر إرسال الرد', 'error');
    }
  };

  const handleUpdateSuggestionStatus = async (s: any, newStatus: 'pending' | 'in_progress' | 'replied' | 'resolved') => {
    try {
      await moderationService.authorizeServerModerationAction('manage_suggestions', s.id, {
        status: newStatus,
      });
      await updateDoc(doc(db, 'suggestions', s.id), {
        status: newStatus
      });
      notify('تم تحديث حالة التذكرة');
    } catch (err: any) {
      notify(err?.message || 'تعذر تحديث حالة التذكرة', 'error');
    }
  };

  const handleUpdateUserStats = async () => {
    if (!editingUser) return;
    try {
      setIsUpdatingUser(true);
      const { level: finalLevel, xp: finalXp } = calculateLevelAndXpFromTotal(editingXP);
      await moderationService.updateUserCoinsAndXP(editingUser.uid, editingCoins, finalXp, finalLevel);
      await moderationService.restrictMember(editingUser.uid, {
        isMuted: editingIsMuted,
        isGamesRestricted: editingIsGamesRestricted,
        isCoinsRestricted: editingIsCoinsRestricted
      });
      writeAudit(
        'member_edit',
        editingUser.displayName || editingUser.username || editingUser.uid,
        `تعديل الرصيد (${editingCoins} كوينز، Lvl ${finalLevel})${editingIsMuted ? ' + كتم' : ''}`
      );
      setEditingUser(null);
      notify('تم تحديث بيانات وصلاحيات العضو');
    } catch (err: any) {
      notify(err?.message || 'فشل تحديث بيانات العضو', 'error');
    } finally {
      setIsUpdatingUser(false);
    }
  };

  const handleGrantStoreItemToUser = async (targetUser: any, item: StoreItem) => {
    if (!targetUser?.uid || !item?.id) return;
    try {
      await updateDoc(doc(db, 'users', targetUser.uid), {
        purchasedItems: arrayUnion(item.id),
      });
      await addDoc(collection(db, 'storeGiftLogs'), {
        senderId: auth.currentUser?.uid || authUser?.id || 'admin',
        senderName: authUser?.displayName || 'الإدارة',
        recipientId: targetUser.uid,
        recipientName: targetUser.displayName || targetUser.username || 'عضو',
        itemId: item.id,
        itemName: item.name,
        price: 0,
        giftMode: 'admin_grant',
        recipientLevelAtGift: Number(targetUser.level || 1),
        createdAt: serverTimestamp(),
      }).catch(() => {});
      await notificationsService.createUserNotification(targetUser.uid, {
        title: 'منحة خاصة من الإدارة',
        body: `تم منحك عنصر "${item.name}" مباشرة في حقيبتك بالمتجر. يمكنك تجهيزه الآن مهما كان مستواك.`,
        type: 'reward',
        linkTo: 'store',
        metadata: { isStoreGift: true, itemId: item.id },
      });
      writeAudit(
        'member_edit',
        targetUser.displayName || targetUser.username || targetUser.uid,
        `منح عنصر متجر مجاني: ${item.name} (${item.id})`
      );
      setEditingUser((prev: any) =>
        prev && prev.uid === targetUser.uid
          ? {
              ...prev,
              purchasedItems: Array.from(new Set([...(prev.purchasedItems || []), item.id])),
            }
          : prev
      );
      notify(`تم منح "${item.name}" إلى ${targetUser.displayName || targetUser.username}`);
    } catch (err: any) {
      notify(err?.message || 'تعذر منح العنصر للعضو', 'error');
    }
  };

  const handleRevokeStoreItemFromUser = async (targetUser: any, itemId: string) => {
    if (!targetUser?.uid || !itemId) return;
    try {
      const updates: Record<string, any> = {
        purchasedItems: arrayRemove(itemId),
      };
      if (targetUser.equippedAvatar === itemId) updates.equippedAvatar = null;
      if (targetUser.equippedBanner === itemId) updates.equippedBanner = null;
      if (targetUser.equippedFrame === itemId) updates.equippedFrame = null;
      if (targetUser.equippedCommentCard === itemId) updates.equippedCommentCard = null;
      if (targetUser.equippedTitle === itemId) updates.equippedTitle = null;
      if (targetUser.equippedBadge === itemId) updates.equippedBadge = null;

      await updateDoc(doc(db, 'users', targetUser.uid), updates);
      writeAudit(
        'member_edit',
        targetUser.displayName || targetUser.username || targetUser.uid,
        `سحب عنصر متجر: ${itemId}`
      );
      setEditingUser((prev: any) =>
        prev && prev.uid === targetUser.uid
          ? {
              ...prev,
              purchasedItems: (prev.purchasedItems || []).filter((id: string) => id !== itemId),
            }
          : prev
      );
      notify('تم سحب العنصر من حقيبة العضو');
    } catch (err: any) {
      notify(err?.message || 'تعذر سحب العنصر', 'error');
    }
  };

  const handleSetUserVip = async (
    targetUser: any,
    tier: 'none' | 'vip' | 'vip_plus',
    days: number
  ) => {
    if (!targetUser?.uid) return;
    try {
      const vipUntil =
        tier === 'none'
          ? 0
          : days === -1
            ? -1
            : Date.now() + Math.max(1, days) * 24 * 60 * 60 * 1000;
      await updateDoc(doc(db, 'users', targetUser.uid), {
        vipTier: tier,
        vipUntil,
      });
      if (tier !== 'none') {
        await notificationsService.createUserNotification(targetUser.uid, {
          title: 'تم تفعيل عضوية VIP في حسابك!',
          body:
            days === -1
              ? 'حصلت على عضوية VIP دائمة! استمتع بتجاوز قيود المستوى بالمتجر وتجربة العناصر فوراً.'
              : `تم تفعيل عضوية ${tier === 'vip_plus' ? 'VIP+' : 'VIP'} لحسابك لمدة ${days} يوماً.`,
          type: 'reward',
          linkTo: 'store',
        });
      }
      writeAudit(
        'member_edit',
        targetUser.displayName || targetUser.username || targetUser.uid,
        tier === 'none' ? 'إزالة عضوية VIP' : `منح عضوية ${tier} (${days === -1 ? 'دائم' : `${days} يوم`})`
      );
      setEditingUser((prev: any) =>
        prev && prev.uid === targetUser.uid ? { ...prev, vipTier: tier, vipUntil } : prev
      );
      notify(tier === 'none' ? 'تمت إزالة عضوية VIP' : 'تم تحديث عضوية VIP بنجاح');
    } catch (err: any) {
      notify(err?.message || 'تعذر تحديث حالة VIP', 'error');
    }
  };

  const handleAssignRole = async () => {
    if (!userIdInput.trim()) {
      notify('يرجى اختيار عضو أو كتابة المعرّف أولاً', 'error');
      return;
    }
    try {
      const resolvedUid = resolveUserByUsernameOrUid(userIdInput);
      await moderationService.assignRole(resolvedUid, roleInput);
      writeAudit('role', getUserNameByUid(resolvedUid), `تغيير الرتبة إلى ${roleInput}`);
      setUserIdInput('');
      setSelectedSearchUser(null);
      setRoleSearchQuery('');
      notify('تم تحديث رتبة العضو بنجاح');
    } catch (err: any) {
      notify(err?.message || 'تعذر تعيين الرتبة', 'error');
    }
  };

  const handleDemoteStaff = async (uid: string) => {
    try {
      await moderationService.assignRole(uid, 'user');
      writeAudit('role', getUserNameByUid(uid), 'سحب الصلاحيات وإعادته لرتبة عضو');
      setConfirmDemoteUid(null);
      notify('تم سحب الصلاحيات وإعادة العضو إلى رتبة مستخدم');
    } catch (err: any) {
      notify(err?.message || 'فشل سحب الصلاحيات', 'error');
    }
  };

  const handleSaveModCustomPermissions = async () => {
    if (!editingPermissionsMod) return;
    try {
      await moderationService.authorizeServerModerationAction(
        'manage_mod_permissions',
        editingPermissionsMod.uid,
        modCustomPerms
      );
      await updateDoc(doc(db, 'globalRoles', editingPermissionsMod.uid), {
        canBan: modCustomPerms.canBan,
        canNotify: modCustomPerms.canNotify,
        canManageSettings: modCustomPerms.canManageSettings,
        canViewRoles: modCustomPerms.canViewRoles
      });
      writeAudit('role', getUserNameByUid(editingPermissionsMod.uid), 'تحديث الصلاحيات الفرعية للمشرف');
      setEditingPermissionsMod(null);
      notify('تم حفظ صلاحيات المشرف');
    } catch (err: any) {
      notify(err?.message || 'فشل حفظ الصلاحيات', 'error');
    }
  };

  const handleBan = async (directUid?: string) => {
    const targetInput = directUid || userIdInput;
    if (!targetInput.trim()) {
      notify('يرجى تحديد معرّف العضو المراد حظره', 'error');
      return;
    }
    try {
      const resolvedUid = resolveUserByUsernameOrUid(targetInput);
      const reason = banReasonInput.trim() || 'مخالفة شروط المنصة';
      await moderationService.banUser(resolvedUid, reason);
      writeAudit('ban', getUserNameByUid(resolvedUid), `حظر الحساب — السبب: ${reason}`);
      setUserIdInput('');
      notify('تم حظر الحساب وإضافته لقائمة المبعدين');
    } catch (err: any) {
      notify(err?.message || 'تعذر حظر الحساب', 'error');
    }
  };

  const handleUnban = async (uid: string) => {
    try {
      await moderationService.unbanUser(uid);
      writeAudit('ban', getUserNameByUid(uid), 'رفع الحظر عن الحساب');
      notify('تم رفع الحظر عن الحساب');
    } catch (err: any) {
      notify(err?.message || 'تعذر رفع الحظر', 'error');
    }
  };

  const handleCreatePromoCode = async () => {
    const clean = newPromoCode.trim().toUpperCase().replace(/\s+/g, '');
    if (!clean) {
      notify('يرجى كتابة رمز الكود أولاً (مثل OTAKU500)', 'error');
      return;
    }
    try {
      setIsCreatingPromo(true);
      await moderationService.createPromoCode({
        code: clean,
        rewardCoins: newPromoCoins,
        rewardXp: newPromoXp,
        maxUses: newPromoMaxUses
      });
      writeAudit('promo', clean, `إنشاء كود هدية (+${newPromoCoins} كوينز، +${newPromoXp} XP، لـ ${newPromoMaxUses} عضو)`);
      setNewPromoCode('');
      notify(`تم إنشاء كود المكافأة (${clean}) بنجاح`);
    } catch {
      notify('تعذر إنشاء كود المكافأة', 'error');
    } finally {
      setIsCreatingPromo(false);
    }
  };

  const handleTogglePromo = async (promo: PromoCodeEntry) => {
    try {
      await moderationService.togglePromoCode(promo.id, !promo.active);
      writeAudit('promo', promo.code, promo.active ? 'إيقاف كود المكافأة مؤقتاً' : 'إعادة تفعيل كود المكافأة');
      notify(promo.active ? 'تم إيقاف الكود مؤقتاً' : 'تم تفعيل الكود');
    } catch {
      notify('فشل تحديث حالة الكود', 'error');
    }
  };

  const handleDeletePromo = async (codeId: string) => {
    try {
      await moderationService.deletePromoCode(codeId);
      writeAudit('promo', codeId, 'حذف كود المكافأة نهائياً');
      notify('تم حذف كود المكافأة');
    } catch {
      notify('فشل حذف الكود', 'error');
    }
  };

  const handleMassGrant = async () => {
    if (massGrantCoins <= 0 && massGrantXp <= 0) {
      notify('يرجى تحديد قيمة الكوينز أو الخبرة المراد إهداؤها', 'error');
      return;
    }
    try {
      setIsGrantingMass(true);
      const count = await moderationService.massGrantReward({
        coins: massGrantCoins,
        xp: massGrantXp,
        segment: massGrantSegment
      });
      await notificationsService.createGlobalNotification({
        title: '🎁 هدية جماعية من الإدارة!',
        body: `تم منح +${massGrantCoins} كوينز و +${massGrantXp} XP لحسابك بمناسبة فعاليات المنصة!`,
        type: 'reward',
        linkTo: 'rewards',
        metadata: { fromAdmin: true }
      });
      writeAudit(
        'promo',
        `إهداء جماعي (${count} عضو)`,
        `منح +${massGrantCoins} كوينز و +${massGrantXp} XP لشريحة (${massGrantSegment})`
      );
      notify(`تم إهداء المكافأة بنجاح إلى ${count} عضو وإرسال إشعار عام!`);
    } catch {
      notify('تعذر تنفيذ الإهداء الجماعي', 'error');
    } finally {
      setIsGrantingMass(false);
    }
  };

  const saveAnimeCuration = async (nextPinned?: any[], nextHidden?: any[]) => {
    const pList = nextPinned !== undefined ? nextPinned : pinnedAnimeList;
    const hList = nextHidden !== undefined ? nextHidden : hiddenAnimeList;
    try {
      setIsSavingCuration(true);
      const payload = {
        pinnedAnime: pList,
        hiddenAnime: hList,
        updatedAt: new Date().toISOString()
      };
      await moderationService.updateGlobalSettings('animeCuration', payload);
      writeCachedAnimeCuration({ pinnedAnime: pList, hiddenAnime: hList });
      writeAudit(
        'settings',
        'تخصيص وتثبيت الأنميات',
        `تحديث القائمة (${pList.length} أنمي مثبت، ${hList.length} أنمي مخفي)`
      );
      notify('تم حفظ وتطبيق إعدادات تثبيت وإخفاء الأنميات فوراً');
    } catch (err: any) {
      notify(err?.message || 'تعذر حفظ إعدادات الفلترة والتثبيت', 'error');
    } finally {
      setIsSavingCuration(false);
    }
  };

  const saveMangaCuration = async (nextPinned?: any[], nextHidden?: any[]) => {
    const pList = nextPinned !== undefined ? nextPinned : pinnedMangaList;
    const hList = nextHidden !== undefined ? nextHidden : hiddenMangaList;
    try {
      setIsSavingCuration(true);
      const payload = {
        pinnedManga: pList,
        hiddenManga: hList,
        updatedAt: new Date().toISOString()
      };
      await moderationService.updateGlobalSettings('mangaCuration', payload);
      writeCachedMangaCuration({ pinnedManga: pList, hiddenManga: hList });
      writeAudit(
        'settings',
        'تخصيص وتثبيت المانجا والمانهوا',
        `تحديث القائمة (${pList.length} عمل مثبت، ${hList.length} عمل مخفي)`
      );
      notify('تم حفظ وتطبيق إعدادات تثبيت وإخفاء المانجا والمانهوا فوراً');
    } catch (err: any) {
      notify(err?.message || 'تعذر حفظ إعدادات تثبيت المانجا والمانهوا', 'error');
    } finally {
      setIsSavingCuration(false);
    }
  };

  const handleSendNotification = async () => {
    if (!notifTitle.trim() || !notifBody.trim()) return;
    const isSpecific = notifTargetChoice === 'specific';
    if (isSpecific && !notifTargetUid.trim()) {
      notify('يرجى اختيار العضو المستلم أو إدخال معرّفه أولاً', 'error');
      return;
    }
    const resolvedUid = isSpecific ? resolveUserByUsernameOrUid(notifTargetUid) : 'all';
    if (isSpecific && !resolvedUid) {
      notify('تعذر تحديد العضو المستلم', 'error');
      return;
    }
    try {
      setIsSendingNotif(true);
      await moderationService.authorizeServerModerationAction('send_broadcast', resolvedUid);
      let finalLink = '';
      if (interactiveLinkChoice === 'rewards') finalLink = 'rewards';
      else if (interactiveLinkChoice === 'recent_episodes') finalLink = 'recent_episodes';
      else if (interactiveLinkChoice === 'manga_hub') finalLink = 'manga_hub';
      else if (interactiveLinkChoice === 'games') finalLink = 'games';
      else if (interactiveLinkChoice === 'leaderboard') finalLink = 'leaderboard';
      else if (interactiveLinkChoice === 'community') finalLink = 'community';
      else if (interactiveLinkChoice === 'anime' && selectedNotifAnime) {
        const targetId = selectedNotifAnime._id || selectedNotifAnime.mal_id || selectedNotifAnime.id;
        finalLink = `anime_details:${targetId}`;
      }

      const imageToUse =
        notifImageUrl.trim() ||
        (interactiveLinkChoice === 'anime' && selectedNotifAnime?.posterUrl ? selectedNotifAnime.posterUrl : undefined);

      if (isSpecific) {
        await notificationsService.createUserNotification(resolvedUid, {
          title: notifTitle.trim(),
          body: notifBody.trim(),
          type: notifType as any,
          imageUrl: imageToUse,
          linkTo: finalLink || undefined,
          metadata: { fromAdmin: true }
        });
      } else {
        await notificationsService.createGlobalNotification({
          title: notifTitle.trim(),
          body: notifBody.trim(),
          type: notifType as any,
          imageUrl: imageToUse,
          linkTo: finalLink || undefined,
          metadata: { fromAdmin: true }
        });
      }

      writeAudit(
        'broadcast',
        isSpecific ? getUserNameByUid(resolvedUid) : 'جميع الأعضاء',
        `إرسال إشعار: "${notifTitle.trim()}"`
      );
      setNotifTitle('');
      setNotifBody('');
      setNotifImageUrl('');
      setSelectedNotifAnime(null);
      setAnimeSearchQuery('');
      setAnimeSuggestions([]);
      setInteractiveLinkChoice('none');
      notify(isSpecific ? `تم إرسال الإشعار إلى ${getUserNameByUid(resolvedUid)} بنجاح` : 'تم بث الإشعار لجميع الأعضاء بنجاح');
    } catch (err: any) {
      notify(err?.message || 'حدث خطأ أثناء إرسال الإشعار', 'error');
    } finally {
      setIsSendingNotif(false);
    }
  };

  const saveSliderSettings = async () => {
    try {
      setIsSavingSettings(true);
      const clampedAnimeLimit = Math.min(10, Math.max(1, Number(sliderLimit) || 5));
      const clampedMangaLimit = Math.min(10, Math.max(1, Number(mangaBannerLimit) || 5));
      const clampedAnimeSpeed = Math.min(15, Math.max(2, Number(sliderSpeed) || 4));
      const clampedMangaSpeed = Math.min(15, Math.max(2, Number(mangaBannerSpeed) || 5));
      const safeDualHome: DualHomeConfig = {
        ...dualHomeConfig,
        enableAnimeHome: dualHomeConfig.enableAnimeHome || !dualHomeConfig.enableMangaHome,
        enableMangaHome: dualHomeConfig.enableMangaHome,
        defaultVisitorHome:
          !dualHomeConfig.enableMangaHome
            ? 'anime'
            : !dualHomeConfig.enableAnimeHome
            ? 'manga'
            : dualHomeConfig.defaultVisitorHome,
      };
      setSliderLimit(clampedAnimeLimit);
      setMangaBannerLimit(clampedMangaLimit);
      setSliderSpeed(clampedAnimeSpeed);
      setMangaBannerSpeed(clampedMangaSpeed);
      setDualHomeConfig(safeDualHome);

      const updatedAt = new Date().toISOString();
      const payload = {
        limit: clampedAnimeLimit,
        season: sliderSeason,
        sliderMode,
        animeBannerStyle,
        customAnime: customSliderAnime.slice(0, 10),
        speed: clampedAnimeSpeed,
        globalAnnouncement,
        mangaBannerStyle,
        mangaBannerLimit: clampedMangaLimit,
        mangaSliderMode,
        customMangaBanner: customMangaBanner.slice(0, 10),
        mangaBannerSpeed: clampedMangaSpeed,
        mangaAnnouncement,
        dualHomeConfig: safeDualHome,
        updatedAt,
      };
      const tgPayload = {
        helpTelegramUrl,
        groupTelegramUrl,
        donateTelegramUrl,
        updatedAt,
      };
      const nextRemoteAds: RemoteAdsConfig = normalizeRemoteAdsConfig({
        ...remoteAdsConfig,
        version: (Number(remoteAdsConfig.version) || 1) + 1,
      });
      const monPayload = {
        mode: monetizationMode,
        directLinkUrl: nextRemoteAds.directLinkUrl || directLinkUrl,
        backupDirectLinkUrl,
        videoAdUrl,
        vastTagUrl: nextRemoteAds.vastTagUrl || vastTagUrl,
        admobRewardedId,
        startIoEnabled,
        startIoAppId: startIoAppId.trim() || DEFAULT_STARTIO_APP_ID,
        startIoAppOpenEnabled,
        startIoRewardedEnabled,
        startIoInterstitialEnabled,
        startIoBannerEnabled,
        startIoPlacements,
        remoteAds: nextRemoteAds,
        scriptCode,
        requireClickVerification,
        cooldownSeconds: adCooldownSeconds,
        stayTime,
        rewardCoins: adRewardCoins,
        rewardXp: adRewardXp,
        dailyLimit: adDailyLimit,
        enableAdCosmeticTrials,
        enableVipShowcase,
        customAds: customAdsList,
        updatedAt,
      };

      const [sliderRes, tgRes, monRes] = await Promise.allSettled([
        moderationService.updateGlobalSettings('slider', payload),
        moderationService.updateGlobalSettings('telegramLinks', tgPayload),
        moderationService.updateGlobalSettings('monetization', monPayload),
      ]);

      if (sliderRes.status === 'fulfilled') {
        writeCachedSliderSettings(payload);
      }
      if (monRes.status === 'fulfilled') {
        saveCachedStartIoConfig({
          startIoEnabled,
          startIoAppId: startIoAppId.trim() || DEFAULT_STARTIO_APP_ID,
          startIoAppOpenEnabled,
          startIoRewardedEnabled,
          startIoInterstitialEnabled,
          startIoBannerEnabled,
          startIoPlacements,
        });
        setRemoteAdsConfig(nextRemoteAds);
        saveCachedRemoteAdsConfig(nextRemoteAds);
        setDoc(
          doc(db, 'globalSettings', 'economyConfig'),
          {
            adRewardCoins,
            adRewardXp,
            adDailyLimit,
            updatedAt,
          },
          { merge: true }
        ).catch(() => {});
      }

      const failures: string[] = [];
      if (sliderRes.status === 'rejected') failures.push(`البانرات والشاشة الرئيسية: ${sliderRes.reason?.message || 'خطأ غير معروف'}`);
      if (tgRes.status === 'rejected') failures.push(`روابط تيليجرام: ${tgRes.reason?.message || 'خطأ غير معروف'}`);
      if (monRes.status === 'rejected') failures.push(`الإعلانات: ${monRes.reason?.message || 'خطأ غير معروف'}`);

      if (failures.length === 3) {
        throw new Error(failures[0]);
      }

      writeAudit(
        'settings',
        'إعدادات الشاشتين والبانرات',
        `تحديث بانر الأنمي (${animeBannerStyle}/${sliderMode}/${clampedAnimeLimit}) وبانر المانجا (${mangaBannerStyle}/${clampedMangaLimit}) وإعدادات الشاشتين`
      );
      if (failures.length > 0) {
        notify(
          sliderRes.status === 'fulfilled'
            ? `تم حفظ البانرات، وتعذر حفظ: ${failures.join(' | ')}`
            : `تعذر حفظ: ${failures.join(' | ')}`,
          'error',
        );
      } else {
        notify('تم حفظ ومزامنة إعدادات الشاشتين والبانرات والمنصة بنجاح');
      }
    } catch (err: any) {
      notify(err?.message || 'فشل حفظ الإعدادات', 'error');
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleTestPermanentApiUrl = async (overrideUrl?: string) => {
    const candidate = (overrideUrl ?? permanentApiUrlInput).trim();
    try {
      setIsTestingApiUrl(true);
      const res = await probePermanentApiHealth(candidate, 8000);
      setApiUrlTestResult(res);
      if (res.ok) {
        setPermanentApiUrlInput(res.url);
        notify(res.message);
      } else {
        notify(res.message, 'error');
      }
    } catch (err: any) {
      notify(err?.message || 'تعذر فحص الرابط الدائم', 'error');
    } finally {
      setIsTestingApiUrl(false);
    }
  };

  const handleSavePermanentApiUrl = async (resetToDefault = false) => {
    try {
      setIsSavingApiUrl(true);
      const targetUrl = resetToDefault ? DEFAULT_PRODUCTION_API_URL : permanentApiUrlInput;
      const saved = await moderationService.updateGlobalApiConfig({
        permanentApiUrl: targetUrl,
        previousApiUrl: activeGlobalApiUrl,
        resetToDefault,
      });

      setActiveGlobalApiUrl(saved.permanentApiUrl);
      apiUrlDirtyRef.current = false;
      _setPermanentApiUrlInput(saved.permanentApiUrl);
      setApiUrlUpdatedAtIso(new Date(saved.updatedAtMs).toISOString());
      setApiUrlUpdatedBy((auth.currentUser?.email || authUser?.email || 'الإدارة').toLowerCase());
      setApiUrlTestResult(null);

      writeAudit(
        'settings',
        'الرابط الدائم للخادم',
        resetToDefault
          ? `استعادة الرابط الدائم الافتراضي: ${saved.permanentApiUrl}`
          : `تغيير وتعميم الرابط الدائم لجميع المستخدمين إلى: ${saved.permanentApiUrl}`,
      );

      notify(
        resetToDefault
          ? `تمت استعادة الرابط الدائم الافتراضي وتعميمه لجميع المستخدمين (${saved.permanentApiUrl})`
          : `تم حفظ وتعميم الرابط الدائم الجديد لجميع المستخدمين فوراً (${saved.permanentApiUrl})`,
      );

      // Silent live verification probe in background without blocking save
      probePermanentApiHealth(saved.permanentApiUrl, 6000)
        .then((probe) => setApiUrlTestResult(probe))
        .catch(() => {});
    } catch (err: any) {
      notify(err?.message || 'تعذر حفظ الرابط الدائم', 'error');
    } finally {
      setIsSavingApiUrl(false);
    }
  };

  const [cacheStats, setCacheStats] = useState<any>(null);
  const [isUpdatingCacheMode, setIsUpdatingCacheMode] = useState(false);

  const fetchAdminCacheJson = async (url: string, init: RequestInit = {}) => {
    let headers = await getAdminAuthHeaders();
    let res = await fetch(url, { ...init, headers: { ...headers, ...(init.headers || {}) } });
    if (res.status === 401) {
      headers = await getAdminAuthHeaders(true);
      res = await fetch(url, { ...init, headers: { ...headers, ...(init.headers || {}) } });
    }
    const data = await res.json().catch(() => null);
    return { res, data };
  };

  const handleTestAllSourcesHealth = async (
    categoryFilter: 'all' | 'anime' | 'manga' = 'all',
    resetBeforeProbe = false,
  ) => {
    try {
      setIsTestingSources(true);
      const { res, data } = await fetchAdminCacheJson(
        `/api/system/sources-health?category=${categoryFilter}&refresh=1${resetBeforeProbe ? '&reset=1' : ''}`,
      );
      if (!res.ok || !data?.success) {
        notify(data?.message || 'تعذر فحص حالة المصادر من الخادم.', 'error');
        return;
      }
      const grouped: Record<string, SourceHealthProbeItem[]> = {};
      const items: SourceHealthProbeItem[] = Array.isArray(data.results) ? data.results : [];
      for (const item of items) {
        if (!grouped[item.sourceId]) grouped[item.sourceId] = [];
        grouped[item.sourceId].push(item);
      }
      setSourcesHealthMap((prev) => (categoryFilter === 'all' ? grouped : { ...prev, ...grouped }));
      if (data.circuits && typeof data.circuits === 'object') {
        setSourcesCircuits(data.circuits);
      }
      if (data.runtime) setSourcesProbeRuntime(String(data.runtime));
      const okCount = items.filter((i) => i.ok).length;
      const failCount = items.length - okCount;
      notify(`اكتمل الفحص الحي: ${okCount} مرآة متاحة، ${failCount} محجوبة أو معطلة.`);
    } catch (err: any) {
      notify(err?.message || 'تعذر فحص المصادر حالياً.', 'error');
    } finally {
      setIsTestingSources(false);
    }
  };

  const handleSaveSourcesRegistry = async (resetToDefault = false) => {
    try {
      setIsSavingSources(true);
      const payload = resetToDefault ? DEFAULT_SOURCES_REGISTRY : sourcesRegistryDraft;
      const saved = await moderationService.updateGlobalSourcesRegistry(payload);
      sourcesDirtyRef.current = false;
      _setSourcesRegistryDraft(saved);

      // Trigger backend/worker circuit clear + remote sync so new domains activate immediately
      await fetchAdminCacheJson('/api/system/sources-circuit/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      })
        .then(({ data }) => {
          if (data?.circuits) setSourcesCircuits(data.circuits);
        })
        .catch(() => {});

      writeAudit(
        'settings',
        'سجل المصادر والمرايا',
        resetToDefault
          ? 'استعادة السجل الافتراضي لمصادر الأنمي والمانجا وتعميمه للجميع'
          : `حفظ وتعميم سجل المصادر والمرايا (${saved.sources.filter((s: SourceConfig) => s.enabled).length}/${saved.sources.length} مصدر نشط)`,
      );

      notify(
        resetToDefault
          ? 'تمت استعادة المصادر الافتراضية وتعميمها على الويب والـ APK والسحابة.'
          : 'تم حفظ وتعميم سجل المصادر والمرايا لجميع المستخدمين والخوادم فوراً.',
      );
    } catch (err: any) {
      notify(err?.message || 'تعذر حفظ سجل المصادر.', 'error');
    } finally {
      setIsSavingSources(false);
    }
  };

  const handleResetSourceCircuit = async (sourceId?: string) => {
    try {
      setIsResettingCircuits(true);
      resetCircuitBreaker(sourceId);
      setSourcesCircuits(getCircuitSnapshot());
      const { res, data } = await fetchAdminCacheJson('/api/system/sources-circuit/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sourceId }),
      });
      if (res.ok && data?.circuits) {
        setSourcesCircuits(data.circuits);
      }
      notify(
        sourceId
          ? `تم تصفير قاطع الدائرة للمصدر (${sourceId}) وإعادة فتحه.`
          : 'تم تصفير كافة قواطع الدائرة بنجاح.',
      );
    } catch (err: any) {
      notify(err?.message || 'تعذر تصفير قاطع الدائرة.', 'error');
    } finally {
      setIsResettingCircuits(false);
    }
  };

  const loadCacheEngineStats = async () => {
    try {
      const { res, data } = await fetchAdminCacheJson('/api/cache/stats');
      if (res.ok && data?.success && data?.data?.stats) {
        setCacheStats(data.data.stats);
      }
    } catch {}
  };

  useEffect(() => {
    if (workspace === 'platform' && platformSubTab === 'maintenance') {
      loadCacheEngineStats();
      const t = setInterval(loadCacheEngineStats, 4000);
      return () => clearInterval(t);
    }
  }, [workspace, platformSubTab]);

  const handleToggleServerCacheMode = async (newMode: '10k_smart_ram' | 'zero_live') => {
    try {
      setIsUpdatingCacheMode(true);
      const { res, data } = await fetchAdminCacheJson('/api/cache/mode', {
        method: 'POST',
        body: JSON.stringify({ mode: newMode })
      });
      if (res.ok && data?.success && data?.data?.stats) {
        setCacheStats(data.data.stats);
        notify(
          newMode === '10k_smart_ram'
            ? 'تم تفعيل محرك 10,000+ مستخدم (دمج الطلبات المتزامنة + ذاكرة RAM اللحظية بدون ملفات)'
            : 'تم التحويل إلى وضع الاتصال المباشر الحي 100% (Zero-Cache Live)'
        );
      } else {
        notify(data?.message || 'تعذر تغيير وضع محرك التخزين اللحظي', 'error');
      }
    } catch (err: any) {
      notify(err?.message || 'تعذر تغيير وضع محرك التخزين اللحظي', 'error');
    } finally {
      setIsUpdatingCacheMode(false);
    }
  };

  const handlePurgeRamCacheNow = async () => {
    try {
      setIsUpdatingCacheMode(true);
      const { res, data } = await fetchAdminCacheJson('/api/cache/clear', { method: 'POST' });
      if (!res.ok || data?.success === false) {
        throw new Error(data?.message || 'رفض الخادم تفريغ الذاكرة');
      }
      await loadCacheEngineStats();
      notify('تم تفريغ ذاكرة RAM اللحظية بالكامل بنجاح');
    } catch (err: any) {
      notify(err?.message || 'تعذر تفريغ ذاكرة RAM اللحظية', 'error');
    } finally {
      setIsUpdatingCacheMode(false);
    }
  };

  const handleAddQueueJob = async () => {
    try {
      setIsSubmittingQueueTask(true);
      let parsedData = {};
      if (queueTaskData.trim()) {
        if (queueTaskName === 'fetchAnimeDetails') parsedData = { animeId: queueTaskData.trim() };
        else if (queueTaskName === 'fetchEpisodeServers') parsedData = { episodeId: queueTaskData.trim() };
        else {
          try {
            parsedData = JSON.parse(queueTaskData.trim());
          } catch {
            parsedData = { rawInput: queueTaskData.trim() };
          }
        }
      }
      const { res, data } = await fetchAdminCacheJson('/api/queue/add', {
        method: 'POST',
        body: JSON.stringify({ name: queueTaskName, data: parsedData, maxRetries: 2 })
      });
      if (res.ok && data?.success) {
        notify(data?.queueMode === 'cloudflare-edge'
          ? (data?.message || 'تمت معالجة الطلب على حافة Cloudflare')
          : `تمت جدولة المهمة (${data.jobId})`);
        setQueueTaskData('');
        const { res: stRes, data: stData } = await fetchAdminCacheJson('/api/queue/status');
        if (stRes.ok && stData?.success) setQueueStatus(stData);
      } else {
        notify(data?.message || 'تعذر جدولة المهمة', 'error');
      }
    } catch (err: any) {
      notify(err?.message || 'فشل الاتصال بمحرك المهام', 'error');
    } finally {
      setIsSubmittingQueueTask(false);
    }
  };

  const handleClearQueueLogs = async () => {
    try {
      const { res, data } = await fetchAdminCacheJson('/api/queue/clear', { method: 'POST' });
      if (res.ok && data?.success) {
        notify('تم تصفية سجل المهام');
        setQueueStatus((prev: any) =>
          prev ? { ...prev, jobs: [], stats: { pending: 0, active: 0, completed: 0, failed: 0, total: 0 } } : null
        );
      } else {
        notify(data?.message || 'فشل تصفية السجل', 'error');
      }
    } catch (err: any) {
      notify(err?.message || 'فشل تصفية السجل', 'error');
    }
  };

  const [isPurgingAllCaches, setIsPurgingAllCaches] = useState(false);

  const handlePurgeAllSystemCaches = async () => {
    try {
      setIsPurgingAllCaches(true);
      await moderationService.authorizeServerModerationAction('manage_cache_queue');
      const headers = await getAdminAuthHeaders();

      // 1. Purge Server Multi-Tier Cache (node-cache + .cache/*.json + Redis + Queue)
      await fetch('/api/cache/clear', { method: 'POST', headers }).catch(() => {});

      // 2. Purge All Cloud Firestore Catalog Caches (without touching users, lists, comments, or settings)
      let cloudRes = { deletedDocs: 0, collectionsCleared: 0, permissionLimited: false };
      try {
        cloudRes = await moderationService.purgeAllCloudCaches();
      } catch (cloudErr) {
        console.warn('[handlePurgeAllSystemCaches] Cloud purge skipped:', cloudErr);
      }

      // 3. Purge ALL Client Memory, LocalStorage Caches, SessionStorage, IndexedDB & CacheStorage
      const { clientCache } = await import('../utils/clientCache');
      await clientCache.purgeAllCachesOnly();

      await loadCacheEngineStats().catch(() => {});

      writeAudit(
        'settings',
        'تخزين المنصة (Cache)',
        `تفريغ شامل لجميع الكاشات (محلي + خادم + سحابي: ${cloudRes.deletedDocs} مستند سحابي)`
      );

      if (cloudRes.permissionLimited && cloudRes.deletedDocs === 0) {
        notify('تم تفريغ كاش الخادم والجهاز بنجاح (تنظيف الكاش السحابي يتطلب صلاحية Admin/Owner).');
      } else {
        notify(
          `تم تفريغ جميع الكاشات والتخزين المؤقت بالكامل (محلي + الخادم + السحابة: ${cloudRes.deletedDocs} سجل) مع الحفاظ على الحسابات والقوائم!`
        );
      }
    } catch (err: any) {
      notify(err?.message || 'حدث خطأ أثناء تفريغ التخزين المؤقت', 'error');
    } finally {
      setIsPurgingAllCaches(false);
    }
  };

  const handleResetAllAccounts = async () => {
    try {
      setIsResettingAll(true);
      await moderationService.resetAllAccounts();
      setConfirmResetModal(false);
      notify('تم تصفير وإعادة تهيئة حسابات المنصة بالكامل');
    } catch (err: any) {
      notify(err?.message || 'فشلت عملية تصفير الحسابات', 'error');
    } finally {
      setIsResettingAll(false);
    }
  };

  const handleFactoryWipeForLaunch = async () => {
    try {
      setIsFactoryWiping(true);
      // 1. Wipe all Firestore collections, accounts, subcollections, and cloud caches (validates server-side Owner role first)
      const resStats = await moderationService.factoryWipeForLaunch();

      // 2. Wipe Server Multi-Tier Cache (.cache/*.json, node-cache, Redis, ScraperQueue) with Admin SDK token
      const headers = await getAdminAuthHeaders();
      await fetch('/api/system/factory-reset', { method: 'POST', headers }).catch(() => {});

      // 3. Wipe Client Memory, LocalStorage, SessionStorage, and Service Worker Caches
      const { clientCache } = await import('../utils/clientCache');
      clientCache.clear();
      try {
        sessionStorage.clear();
      } catch {}
      if (typeof window !== 'undefined' && 'caches' in window) {
        try {
          const names = await caches.keys();
          await Promise.all(names.map((name) => caches.delete(name)));
        } catch {}
      }

      setConfirmFactoryWipeModal(false);
      notify(
        `تم تنظيف الخوادم وحذف ${resStats.deletedUsers} حساب و ${resStats.deletedDocs} سجل وجميع النسخ والكاشات بنجاح — التطبيق جاهز للإطلاق!`
      );
    } catch (err: any) {
      notify(err?.message || 'حدث خطأ أثناء التنظيف الشامل للإطلاق', 'error');
    } finally {
      setIsFactoryWiping(false);
    }
  };

  // Loading & Unauthorized States
  if (role === null) {
    return (
      <div className="min-h-screen bg-app-canvas flex items-center justify-center p-6" dir="rtl">
        <div className="flex flex-col items-center gap-3">
          <div className="w-9 h-9 border-2 border-[#FF1744] border-t-transparent rounded-full animate-spin" />
          <p className="text-zinc-400 text-xs font-bold">جاري التحقق من صلاحيات الإدارة...</p>
        </div>
      </div>
    );
  }

  if (role === 'user' && !isDirectStaff) {
    return (
      <div className="min-h-screen bg-app-canvas flex items-center justify-center p-6" dir="rtl">
        <div className="bg-app-surface p-7 rounded-2xl text-center max-w-sm w-full space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-rose-500/10 flex items-center justify-center mx-auto text-rose-500">
            <ShieldAlert size={24} />
          </div>
          <div className="space-y-1">
            <h2 className="text-white text-base font-black">منطقة مخصصة للإدارة</h2>
            <p className="text-zinc-400 text-xs leading-relaxed">
              لا تملك صلاحيات الوصول إلى مركز التحكم والإشراف.
            </p>
          </div>
          <button
            onClick={onBack}
            className="w-full bg-zinc-800 hover:bg-zinc-700 text-white font-bold py-2.5 rounded-xl text-xs transition cursor-pointer"
          >
            العودة للرئيسية
          </button>
        </div>
      </div>
    );
  }

  const canAccessBroadcast = role === 'owner' || role === 'admin' || modPerms.canNotify;
  const canAccessPlatform = role === 'owner' || role === 'admin' || modPerms.canManageSettings;

  const mainNavItems: {
    id: MainWorkspace;
    label: string;
    icon: React.ElementType;
    badge?: number;
    hidden?: boolean;
  }[] = [
    { id: 'overview', label: 'نظرة عامة', icon: LayoutDashboard },
    { id: 'moderation', label: 'الرقابة والمحتوى', icon: ShieldAlert, badge: totalModerationBadge },
    { id: 'community', label: 'الأعضاء والرتب', icon: Users },
    { id: 'broadcast', label: 'الإشعارات والبث', icon: BellRing, hidden: !canAccessBroadcast },
    { id: 'platform', label: 'إعدادات المنصة', icon: Sliders, hidden: !canAccessPlatform }
  ];

  const suggestedRoleUsers =
    roleSearchQuery.trim().length > 0
      ? allUsers.filter(u => matchesUserSearch(u, roleSearchQuery)).slice(0, 8)
      : allUsers.slice(0, 6);

  return (
    <div className="min-h-screen bg-app-canvas text-zinc-100 pb-24 font-sans" dir="rtl">
      {/* Top Command Bar */}
      <header
        className="sticky top-0 z-40 bg-app-canvas/95 backdrop-blur-md border-b border-zinc-800/80"
        style={{ paddingTop: 'var(--cutout-header-top, var(--safe-top, 0px))' }}
      >
        <div className={`max-w-7xl mx-auto ${display.isCoverScreen ? 'px-3' : 'px-4 md:px-6'} min-h-[60px] py-2 flex items-center justify-between gap-2.5`}>
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              onClick={onBack}
              className="w-11 h-11 rounded-xl bg-zinc-900 flex items-center justify-center text-zinc-300 hover:text-white hover:border-zinc-700 transition cursor-pointer shrink-0"
              title="رجوع"
            >
              <ChevronRight size={19} />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-sm md:text-base font-black text-white tracking-tight truncate">مركز الإدارة والإعدادات</h1>
                <span className="text-[11px] font-bold text-amber-400 shrink-0">
                  · {role === 'owner' ? 'المالك' : role === 'admin' ? 'مدير' : 'مشرف'}
                </span>
              </div>
              <p className="text-[11px] text-zinc-500 hidden sm:block truncate">
                إدارة فورية متزامنة مع قاعدة البيانات
              </p>
            </div>
          </div>

          {/* Quick KPI Triggers in Header */}
          <div className="flex items-center gap-2 shrink-0">
            {pendingReportsCount > 0 && (
              <button
                onClick={() => {
                  setWorkspace('moderation');
                  setModSubTab('reports');
                }}
                className="min-h-[40px] flex items-center gap-1.5 px-3 rounded-xl bg-rose-500/10 text-rose-400 text-xs font-bold tabular-nums cursor-pointer hover:bg-rose-500/15 transition"
              >
                <ShieldAlert size={14} />
                <span>{pendingReportsCount} بلاغ</span>
              </button>
            )}
            {pendingRecsCount > 0 && !display.isCoverScreen && (
              <button
                onClick={() => {
                  setWorkspace('moderation');
                  setModSubTab('recommendations');
                  setRecStatusFilter('pending');
                }}
                className="min-h-[40px] flex items-center gap-1.5 px-3 rounded-xl bg-amber-500/10 text-amber-400 text-xs font-bold tabular-nums cursor-pointer hover:bg-amber-500/15 transition"
              >
                <Lightbulb size={14} />
                <span>{pendingRecsCount} توصية</span>
              </button>
            )}
          </div>
        </div>

        {/* Main 5-Workspace Navigation Bar */}
        <div className={`max-w-7xl mx-auto ${display.isCoverScreen ? 'px-3' : 'px-4 md:px-6'} border-t border-zinc-900/80`}>
          <div className="flex items-center gap-1.5 overflow-x-auto hide-scrollbar py-2">
            {mainNavItems
              .filter(item => !item.hidden)
              .map(item => {
                const Icon = item.icon;
                const active = workspace === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => setWorkspace(item.id)}
                    className={`min-h-[44px] flex items-center gap-2 px-3.5 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                      active
                        ? 'bg-[#FF1744] text-white shadow-[0_2px_12px_rgba(255,23,68,0.3)]'
                        : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900'
                    }`}
                  >
                    <Icon size={15} />
                    <span>{item.label}</span>
                    {item.badge !== undefined && item.badge > 0 && (
                      <span className="text-[11px] font-black font-mono tabular-nums opacity-90">
                        ({item.badge})
                      </span>
                    )}
                  </button>
                );
              })}
          </div>
        </div>
      </header>

      {/* Floating Toast Notification */}
      <ViewportPortal>
        <AnimatePresence>
          {toast && (
            <motion.div
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              style={{ top: 'calc(var(--cutout-header-top, var(--safe-top, 0px)) + 0.35rem)' }}
              className="fixed left-1/2 -translate-x-1/2 z-[9999] max-w-md w-[92%]"
            >
              <div
                className={`px-4 py-3 rounded-xl shadow-2xl flex items-center justify-between gap-3 text-xs font-bold backdrop-blur-md ${
                  toast.type ==='error' ? 'bg-rose-950/90 border-rose-500/40 text-rose-200' : 'bg-emerald-950/90 border-emerald-500/40 text-emerald-200'}`}
              >
                <div className="flex items-center gap-2">
                  {toast.type === 'error' ? <AlertTriangle size={15} /> : <CheckCircle2 size={15} />}
                  <span>{toast.text}</span>
                </div>
                <button onClick={() => setToast(null)} className="w-8 h-8 flex items-center justify-center opacity-70 hover:opacity-100 cursor-pointer">
                  <X size={15} />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </ViewportPortal>

      {/* Main Content Container */}
      <main className={`max-w-7xl mx-auto ${display.isCoverScreen ? 'px-3' : 'px-4 md:px-6'} pt-5`}>
        <AdminDashboardProvider
          value={{
            onBack,
            onNavigate,
            authUser,
            isDirectStaff,
            role,
            setRole,
            serverSession,
            setServerSession,
            isServerVerifying,
            setIsServerVerifying,
            workspace,
            setWorkspace,
            modSubTab,
            setModSubTab,
            commSubTab,
            setCommSubTab,
            platformSubTab,
            setPlatformSubTab,
            usersInfo,
            setUsersInfo,
            bannedUsers,
            setBannedUsers,
            reports,
            setReports,
            allUsers,
            setAllUsers,
            recommendations,
            setRecommendations,
            suggestionsList,
            setSuggestionsList,
            auditLogs,
            setAuditLogs,
            promoCodesList,
            setPromoCodesList,
            auditTypeFilter,
            setAuditTypeFilter,
            liveComments,
            setLiveComments,
            liveArenaPosts,
            setLiveArenaPosts,
            liveLeaks,
            setLiveLeaks,
            liveContentSource,
            setLiveContentSource,
            liveContentSearch,
            setLiveContentSearch,
            selectedContentIds,
            setSelectedContentIds,
            editingLiveCommentId,
            setEditingLiveCommentId,
            editingLiveCommentText,
            setEditingLiveCommentText,
            newPromoCode,
            setNewPromoCode,
            newPromoCoins,
            setNewPromoCoins,
            newPromoXp,
            setNewPromoXp,
            newPromoMaxUses,
            setNewPromoMaxUses,
            isCreatingPromo,
            setIsCreatingPromo,
            massGrantCoins,
            setMassGrantCoins,
            massGrantXp,
            setMassGrantXp,
            massGrantSegment,
            setMassGrantSegment,
            isGrantingMass,
            setIsGrantingMass,
            curationMediaType,
            setCurationMediaType,
            pinnedAnimeList,
            setPinnedAnimeList,
            hiddenAnimeList,
            setHiddenAnimeList,
            pinnedMangaList,
            setPinnedMangaList,
            hiddenMangaList,
            setHiddenMangaList,
            curationSearchQuery,
            setCurationSearchQuery,
            curationSearchResults,
            setCurationSearchResults,
            isSearchingCurationAnime,
            setIsSearchingCurationAnime,
            pinEpisodeInput,
            setPinEpisodeInput,
            pinChapterInput,
            setPinChapterInput,
            saveMangaCuration,
            isSavingCuration,
            setIsSavingCuration,
            modPerms,
            setModPerms,
            reportFilter,
            setReportFilter,
            recStatusFilter,
            setRecStatusFilter,
            searchRecQuery,
            setSearchRecQuery,
            recIdBeingRejected,
            setRecIdBeingRejected,
            recRejectionReasonInput,
            setRecRejectionReasonInput,
            recIdBeingDeleted,
            setRecIdBeingDeleted,
            resolvedAnimeMeta,
            setResolvedAnimeMeta,
            suggestionsFilter,
            setSuggestionsFilter,
            suggestionBeingDeleted,
            setSuggestionBeingDeleted,
            replyingSuggestion,
            setReplyingSuggestion,
            suggestionReplyText,
            setSuggestionReplyText,
            searchUserQuery,
            setSearchUserQuery,
            userFilterBy,
            setUserFilterBy,
            userSortBy,
            setUserSortBy,
            editingUser,
            setEditingUser,
            editingCoins,
            setEditingCoins,
            editingXP,
            setEditingXP,
            editingLevel,
            setEditingLevel,
            editingIsMuted,
            setEditingIsMuted,
            editingIsGamesRestricted,
            setEditingIsGamesRestricted,
            editingIsCoinsRestricted,
            setEditingIsCoinsRestricted,
            isUpdatingUser,
            setIsUpdatingUser,
            roleSearchQuery,
            setRoleSearchQuery,
            selectedSearchUser,
            setSelectedSearchUser,
            userIdInput,
            setUserIdInput,
            roleInput,
            setRoleInput,
            banReasonInput,
            setBanReasonInput,
            confirmDemoteUid,
            setConfirmDemoteUid,
            editingPermissionsMod,
            setEditingPermissionsMod,
            modCustomPerms,
            setModCustomPerms,
            notifTitle,
            setNotifTitle,
            notifBody,
            setNotifBody,
            notifType,
            setNotifType,
            notifImageUrl,
            setNotifImageUrl,
            notifTargetChoice,
            setNotifTargetChoice,
            notifTargetUid,
            setNotifTargetUid,
            interactiveLinkChoice,
            setInteractiveLinkChoice,
            animeSearchQuery,
            setAnimeSearchQuery,
            animeSuggestions,
            setAnimeSuggestions,
            isSearchingAnime,
            setIsSearchingAnime,
            selectedNotifAnime,
            setSelectedNotifAnime,
            isSendingNotif,
            setIsSendingNotif,
            sliderLimit,
            setSliderLimit,
            sliderSeason,
            setSliderSeason,
            sliderMode,
            setSliderMode,
            animeBannerStyle,
            setAnimeBannerStyle,
            customSliderAnime,
            setCustomSliderAnime,
            sliderSearchQuery,
            setSliderSearchQuery,
            sliderSearchResults,
            setSliderSearchResults,
            isSearchingSliderAnime,
            setIsSearchingSliderAnime,
            sliderSpeed,
            setSliderSpeed,
            globalAnnouncement,
            setGlobalAnnouncement,
            mangaBannerStyle,
            setMangaBannerStyle,
            mangaBannerLimit,
            setMangaBannerLimit,
            mangaSliderMode,
            setMangaSliderMode,
            customMangaBanner,
            setCustomMangaBanner,
            mangaBannerSearchQuery,
            setMangaBannerSearchQuery,
            mangaBannerSearchResults,
            setMangaBannerSearchResults,
            isSearchingMangaBanner,
            setIsSearchingMangaBanner,
            mangaBannerSpeed,
            setMangaBannerSpeed,
            mangaAnnouncement,
            setMangaAnnouncement,
            dualHomeConfig,
            setDualHomeConfig,
            bannerStyleOptions: BANNER_STYLE_OPTIONS,
            helpTelegramUrl,
            setHelpTelegramUrl,
            groupTelegramUrl,
            setGroupTelegramUrl,
            donateTelegramUrl,
            setDonateTelegramUrl,
            monetizationMode,
            setMonetizationMode,
            directLinkUrl,
            setDirectLinkUrl,
            backupDirectLinkUrl,
            setBackupDirectLinkUrl,
            videoAdUrl,
            setVideoAdUrl,
            vastTagUrl,
            setVastTagUrl,
            admobRewardedId,
            setAdmobRewardedId,
            startIoEnabled,
            setStartIoEnabled,
            startIoAppId,
            setStartIoAppId,
            startIoAppOpenEnabled,
            setStartIoAppOpenEnabled,
            startIoRewardedEnabled,
            setStartIoRewardedEnabled,
            startIoInterstitialEnabled,
            setStartIoInterstitialEnabled,
            startIoBannerEnabled,
            setStartIoBannerEnabled,
            startIoPlacements,
            setStartIoPlacements,
            remoteAdsConfig,
            setRemoteAdsConfig,
            scriptCode,
            setScriptCode,
            requireClickVerification,
            setRequireClickVerification,
            adCooldownSeconds,
            setAdCooldownSeconds,
            stayTime,
            setStayTime,
            adRewardCoins,
            setAdRewardCoins,
            adRewardXp,
            setAdRewardXp,
            adDailyLimit,
            setAdDailyLimit,
            enableAdCosmeticTrials,
            setEnableAdCosmeticTrials,
            enableVipShowcase,
            setEnableVipShowcase,
            customAdsList,
            setCustomAdsList,
            newAdSponsor,
            setNewAdSponsor,
            newAdTitle,
            setNewAdTitle,
            newAdBannerUrl,
            setNewAdBannerUrl,
            newAdTargetUrl,
            setNewAdTargetUrl,
            newAdButtonText,
            setNewAdButtonText,
            adStatsData,
            setAdStatsData,
            isSavingSettings,
            setIsSavingSettings,
            customStoreItems: customItems,
            allKnownStoreItems,
            saveCustomStoreCatalog: async (items: CustomStoreItemRecord[]) => {
              await saveCustomStoreCatalog(items);
              writeAudit('settings', 'عناصر المتجر الخاصة', `حفظ ${items.length} عنصر مخصص`);
            },
            handleGrantStoreItemToUser,
            handleRevokeStoreItemFromUser,
            handleSetUserVip,
            queueStatus,
            setQueueStatus,
            queueTaskName,
            setQueueTaskName,
            queueTaskData,
            setQueueTaskData,
            isSubmittingQueueTask,
            setIsSubmittingQueueTask,
            expandedJobId,
            setExpandedJobId,
            confirmResetModal,
            setConfirmResetModal,
            isResettingAll,
            setIsResettingAll,
            confirmFactoryWipeModal,
            setConfirmFactoryWipeModal,
            isFactoryWiping,
            setIsFactoryWiping,
            toast,
            setToast,
            notify,
            getUserNameByUid,
            resolveUserByUsernameOrUid,
            matchesUserSearch,
            calculateTotalCumulativeXp,
            calculateLevelAndXpFromTotal,
            writeAudit,
            pendingReportsCount,
            pendingRecsCount,
            totalModerationBadge,
            unifiedLiveContent,
            filteredLiveContent,
            toggleSelectContentItem,
            toggleSelectAllVisibleContent,
            handleDeleteSingleLiveItem,
            handleBulkDeleteSelectedContent,
            handleToggleLiveCommentSpoiler,
            handleSaveLiveCommentEdit,
            handleQuickMuteAuthor,
            statsMetrics,
            handleResolveReport,
            handleApproveRec,
            handleRejectRec,
            handleDeleteRec,
            handleDeleteSuggestion,
            handleReplyToSuggestion,
            handleUpdateSuggestionStatus,
            handleUpdateUserStats,
            handleAssignRole,
            handleDemoteStaff,
            handleSaveModCustomPermissions,
            handleBan,
            handleUnban,
            handleCreatePromoCode,
            handleTogglePromo,
            handleDeletePromo,
            handleMassGrant,
            saveAnimeCuration,
            handleSendNotification,
            saveSliderSettings,
            cacheStats,
            setCacheStats,
            isUpdatingCacheMode,
            setIsUpdatingCacheMode,
            loadCacheEngineStats,
            handleToggleServerCacheMode,
            handlePurgeRamCacheNow,
            handleAddQueueJob,
            handleClearQueueLogs,
            isPurgingAllCaches,
            setIsPurgingAllCaches,
            handlePurgeAllSystemCaches,
            handleResetAllAccounts,
            handleFactoryWipeForLaunch,
            activeGlobalApiUrl,
            permanentApiUrlInput,
            setPermanentApiUrlInput,
            apiUrlUpdatedAtIso,
            apiUrlUpdatedBy,
            isTestingApiUrl,
            isSavingApiUrl,
            apiUrlTestResult,
            setApiUrlTestResult,
            handleTestPermanentApiUrl,
            handleSavePermanentApiUrl,
            defaultProductionApiUrl: DEFAULT_PRODUCTION_API_URL,
            sourcesRegistryDraft,
            setSourcesRegistryDraft,
            sourcesHealthMap,
            sourcesCircuits,
            sourcesProbeRuntime,
            isTestingSources,
            isSavingSources,
            isResettingCircuits,
            handleTestAllSourcesHealth,
            handleSaveSourcesRegistry,
            handleResetSourceCircuit,
            canAccessBroadcast,
            canAccessPlatform,
            suggestedRoleUsers
          }}
        >
          <AdminOverviewTab />
          <AdminModerationTab />
          <AdminCommunityTab />
          <AdminBroadcastTab />
          <AdminPlatformTab />
        </AdminDashboardProvider>
      </main>
    </div>
  );
}

