/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, Suspense, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { AppLayout } from './components/AppLayout';
import { Loader2 } from 'lucide-react';
import HomeView from './views/HomeView';
import { useAuth } from './contexts/AuthContext';
import { collection, doc, query, orderBy, limit, onSnapshot } from 'firebase/firestore';
import { onAuthStateChanged } from 'firebase/auth';
import { db, auth } from './firebase';
import { isStaffEmail } from './services/moderationService';
import {
  DEFAULT_DUAL_HOME_CONFIG,
  normalizeDualHomeConfig,
  readCachedSliderSettings,
  writeCachedSliderSettings,
  type DualHomeConfig,
} from './types/platformConfig';
import { parseIncomingAppLink } from './utils/shareHelper';
import { consumePendingDiagnosticsTab } from './utils/errorTelemetry';
import { lazyWithRetry } from './utils/lazyWithRetry';
import { VIEW_IMPORTERS, preloadViewChunk, warmupCoreViewChunks } from './utils/viewPreloader';
import { ViewportPortal } from './components/ViewportPortal';
import { SwipeableToastItem } from './components/SwipeableToastItem';
import { applyViewportAndCutoutMetrics } from './utils/viewportMetrics';
import { ViewErrorBoundary } from './components/GlobalErrorBoundary';
import { rememberAnimeSlugHint } from './services/cloudCatalogService';
import { isEphemeralSelfActivityNotification } from './services/notificationsService';
import {
  getDefaultHomeMode,
  getPersonalizedAdsEnabled,
  isOnboardingCompleted,
  shouldAllowNotificationByType,
  syncPersonalizedAdsConsentToNative,
  HOME_MODE_CHANGED_EVENT,
  ONBOARDING_RESET_EVENT,
  type HomeMode,
} from './utils/appPreferences';
import {
  fetchStartIoConfigFromFirestore,
  maybeShowStartIoAppOpenOncePerDay,
  showStartIoInterstitial,
} from './services/startIoService';
import { fetchRemoteAdsConfigFromFirestore } from './services/remoteAdsService';
import DailyVastInterstitialModal from './components/DailyVastInterstitialModal';
import { AppUpdateModal } from './components/AppUpdateModal';
import {
  fetchAppUpdateStatus,
  getDismissedUpdateVersion,
  compareSemver,
  type AppUpdateStatus,
} from './services/appUpdateService';
import { isUserVipActive } from './services/storeCatalogService';

const ExploreView = lazyWithRetry(VIEW_IMPORTERS.ExploreView, 'ExploreView');
const CommunityView = lazyWithRetry(VIEW_IMPORTERS.CommunityView, 'CommunityView');
const CharactersView = lazyWithRetry(VIEW_IMPORTERS.CharactersView, 'CharactersView');
const CharacterDetailsView = lazyWithRetry(VIEW_IMPORTERS.CharacterDetailsView, 'CharacterDetailsView');
const MyListsView = lazyWithRetry(VIEW_IMPORTERS.MyListsView, 'MyListsView');
const ProfileView = lazyWithRetry(VIEW_IMPORTERS.ProfileView, 'ProfileView');
const AccountSecurityView = lazyWithRetry(VIEW_IMPORTERS.AccountSecurityView, 'AccountSecurityView');
const ProfileAppearanceView = lazyWithRetry(VIEW_IMPORTERS.ProfileAppearanceView, 'ProfileAppearanceView');
const AnimeDetailsView = lazyWithRetry(VIEW_IMPORTERS.AnimeDetailsView, 'AnimeDetailsView');
const AnimeCommentsView = lazyWithRetry(VIEW_IMPORTERS.AnimeCommentsView, 'AnimeCommentsView');
const WatchView = lazyWithRetry(VIEW_IMPORTERS.WatchView, 'WatchView');
const AdminDashboardView = lazyWithRetry(VIEW_IMPORTERS.AdminDashboardView, 'AdminDashboardView');
const ScheduleView = lazyWithRetry(VIEW_IMPORTERS.ScheduleView, 'ScheduleView');
const StoreView = lazyWithRetry(VIEW_IMPORTERS.StoreView, 'StoreView');
const RecentEpisodesView = lazyWithRetry(VIEW_IMPORTERS.RecentEpisodesView, 'RecentEpisodesView');
const CurrentSeasonView = lazyWithRetry(VIEW_IMPORTERS.CurrentSeasonView, 'CurrentSeasonView');
const CatalogCollectionView = lazyWithRetry(VIEW_IMPORTERS.CatalogCollectionView, 'CatalogCollectionView');
const DownloadsView = lazyWithRetry(VIEW_IMPORTERS.DownloadsView, 'DownloadsView');
const LevelPerksView = lazyWithRetry(VIEW_IMPORTERS.LevelPerksView, 'LevelPerksView');
const FavoritesView = lazyWithRetry(VIEW_IMPORTERS.FavoritesView, 'FavoritesView');
const RewardsView = lazyWithRetry(VIEW_IMPORTERS.RewardsView, 'RewardsView');
const NotificationsView = lazyWithRetry(VIEW_IMPORTERS.NotificationsView, 'NotificationsView');
const AiChatView = lazyWithRetry(VIEW_IMPORTERS.AiChatView, 'AiChatView');
const SupportPortalView = lazyWithRetry(VIEW_IMPORTERS.SupportPortalView, 'SupportPortalView');
const MangaHubView = lazyWithRetry(VIEW_IMPORTERS.MangaHubView, 'MangaHubView');
const MangaDetailsView = lazyWithRetry(VIEW_IMPORTERS.MangaDetailsView, 'MangaDetailsView');
const MangaReaderView = lazyWithRetry(VIEW_IMPORTERS.MangaReaderView, 'MangaReaderView');
const MoreView = lazyWithRetry(VIEW_IMPORTERS.MoreView, 'MoreView');
const HistoryView = lazyWithRetry(VIEW_IMPORTERS.HistoryView, 'HistoryView');
const DiagnosticsView = lazyWithRetry(VIEW_IMPORTERS.DiagnosticsView, 'DiagnosticsView');
const OnboardingView = lazyWithRetry(VIEW_IMPORTERS.OnboardingView, 'OnboardingView');
const PermissionPromptModal = lazyWithRetry(VIEW_IMPORTERS.PermissionPromptModal, 'PermissionPromptModal');
const LegalAboutView = lazyWithRetry(VIEW_IMPORTERS.LegalAboutView, 'LegalAboutView');

import { MascotLoadingScreen, MascotOfflineScreen } from './components/MascotScreens';

const ViewFallback = () => (
  <div className="flex flex-col items-center justify-center min-h-[50vh] text-neutral-400 gap-4" dir="rtl">
    <Loader2 className="animate-spin text-purple-500" size={36} />
    <span className="text-sm font-bold font-mono text-neutral-500 bg-neutral-900/40 border border-white/5 py-1 px-4 rounded-full">جاري تحميل الصفحة...</span>
  </div>
);

type StackEntry = { uid: string; name: string; props?: any };

let viewUidCounter = 0;
function createStackEntry(name: string, props?: any): StackEntry {
  viewUidCounter += 1;
  return { uid: `v_${viewUidCounter}_${name}`, name, props };
}

const FULLSCREEN_VIEW_NAMES = new Set([
  'profile',
  'account_settings',
  'profile_appearance',
  'diagnostics',
  'ai_chat',
  'level_perks',
  'anime_details',
  'anime_comments',
  'watch_episode',
  'manga_hub',
  'manga_details',
  'manga_reader',
  'admin',
  'store',
  'schedule',
  'recent_episodes',
  'current_season',
  'anime_movies',
  'top_anime',
  'dubbed_anime',
  'downloads',
  'rewards',
  'other_profile',
  'favorites',
  'history',
  'notifications',
  'ad_support',
  'support_help',
  'support_suggestions',
  'support_donate',
  'support_chat',
  'support_news',
  'legal_privacy',
  'legal_terms',
  'legal_about',
  'legal_safety',
  'legal_view',
  'characters',
  'character_details',
]);

const BASE_TAB_NAMES = new Set(['home', 'watch', 'community', 'lists', 'more']);

export default function App() {
  const { banInfo, user, userData, userRole, loading } = useAuth();
  const isAdmin = userRole === 'owner' || userRole === 'admin' || userRole === 'moderator' || isStaffEmail(user?.email) || isStaffEmail(auth.currentUser?.email);
  const [activeTab, setActiveTab ] = useState('home');
  const [showSplash, setShowSplash] = useState(false);
  const [askPermissions, setAskPermissions] = useState(false);
  const [onboardingDone, setOnboardingDone] = useState<boolean>(isOnboardingCompleted);
  const sessionStartTsRef = useRef<number>(Date.now());
  const startIoConfigRef = useRef<Awaited<ReturnType<typeof fetchStartIoConfigFromFirestore>> | null>(null);
  const [homeMode, setHomeMode] = useState<HomeMode>(getDefaultHomeMode);
  const [dualHomeConfig, setDualHomeConfig] = useState<DualHomeConfig>(() => {
    const cached = readCachedSliderSettings();
    return cached?.dualHomeConfig
      ? normalizeDualHomeConfig(cached.dualHomeConfig)
      : DEFAULT_DUAL_HOME_CONFIG;
  });
  const [viewStack, setViewStack] = useState<StackEntry[]>(() => {
    if (typeof window !== 'undefined') {
      const pendingTab = consumePendingDiagnosticsTab();
      const params = new URLSearchParams(window.location.search);
      const hasDiagQuery = params.has('diagnostics') || params.get('view') === 'diagnostics';
      const hasDiagHash = window.location.hash.includes('diagnostics');
      if (pendingTab || hasDiagQuery || hasDiagHash) {
        return [createStackEntry('home'), createStackEntry('diagnostics', { initialTab: pendingTab || 'tests' })];
      }
      const deepLink = parseIncomingAppLink(window.location.href);
      if (deepLink) {
        if (deepLink.isTab) {
          return [createStackEntry(deepLink.route, deepLink.params)];
        }
        return [createStackEntry('home'), createStackEntry(deepLink.route, deepLink.params)];
      }
    }
    return [createStackEntry('home')];
  });
  const lastHandledDeepLinkRef = useRef<string>('');
  const [visitedBaseTabs, setVisitedBaseTabs] = useState<StackEntry[]>(() => [viewStack[0]]);
  const visitedBaseTabsRef = useRef<StackEntry[]>(visitedBaseTabs);
  const [activeToasts, setActiveToasts] = useState<any[]>([]);
  const [authUid, setAuthUid] = useState<string | null>(() => auth.currentUser?.uid || null);
  const presentedToastKeysRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setAuthUid(fbUser?.uid || null);
    });
    return () => unsub();
  }, []);

  const dismissToast = useCallback((toastId: string) => {
    setActiveToasts(prev => prev.filter(t => t.id !== toastId));
  }, []);

  const triggerToast = useCallback((notif: any) => {
    if (
      !notif?.isEphemeral &&
      !notif?.isAdminNotification &&
      !shouldAllowNotificationByType(notif?.type, Boolean(notif?.isGlobal))
    ) {
      return;
    }

    const now = Date.now();
    const idKey = notif?.id ? `id:${String(notif.id)}` : '';
    const dedupeKey = notif?.metadata?.dedupeKey ? `dedupe:${String(notif.metadata.dedupeKey)}` : '';
    const contentKey =
      !notif?.isEphemeral && notif?.title
        ? `cnt:${String(notif.type || '')}:${String(notif.title)}:${String(notif.linkTo || '')}`
        : '';

    const seenMap = presentedToastKeysRef.current;
    if (seenMap.size > 160) {
      for (const [k, ts] of seenMap.entries()) {
        if (k.startsWith('cnt:') && now - ts > 120_000) seenMap.delete(k);
      }
    }

    if (
      (idKey && seenMap.has(idKey)) ||
      (dedupeKey && seenMap.has(dedupeKey)) ||
      (contentKey && seenMap.has(contentKey) && now - (seenMap.get(contentKey) || 0) < 90_000)
    ) {
      return;
    }

    if (idKey) seenMap.set(idKey, now);
    if (dedupeKey) seenMap.set(dedupeKey, now);
    if (contentKey) seenMap.set(contentKey, now);

    setActiveToasts(prev => {
      if (prev.some(t => t.id === notif.id)) return prev;
      return [...prev.slice(-2), notif];
    });

    // إرسال إشعار للنظام فقط عند استحقاقه كإشعار خارجي غير مكرر (الإعلامات اللحظية بدون سجل لا تُرسل للنظام)
    if (!notif?.isEphemeral && typeof document !== 'undefined' && document.visibilityState !== 'visible') {
      void (async () => {
        try {
          const [
            { shouldMirrorFirestoreNotificationToOS, mapNotificationTypeToChannel },
            { dispatchNativeSystemNotification },
          ] = await Promise.all([
            import('./services/externalNotificationEngine'),
            import('./utils/systemPermissions'),
          ]);
          if (shouldMirrorFirestoreNotificationToOS(notif)) {
            const osTag = String(
              notif.metadata?.dedupeKey ||
                (notif.isGlobal ? `global:${notif.id}` : `otaku_${notif.id}`),
            ).slice(0, 96);
            void dispatchNativeSystemNotification({
              id: notif.metadata?.dedupeKey || notif.id,
              title: notif.title || 'إشعار جديد',
              body: notif.body || '',
              imageUrl: notif.imageUrl,
              tag: osTag,
              channel: mapNotificationTypeToChannel(notif.type, Boolean(notif.isGlobal)),
              extra: {
                linkTo: notif.linkTo,
                metadata: notif.metadata,
                notifId: !notif.isGlobal && !notif.isAdminNotification ? notif.id : undefined,
              },
              onClick: () => handleToastClick(notif),
            });
          }
        } catch {}
      })();
    }
  }, []);

  useEffect(() => {
    if (!user) {
      setActiveToasts([]);
      return;
    }

    const sessionStartTime = Date.now();
    const seenIds = new Set<string>();

    const getDocCreatedTime = (data: any) => {
      if (!data) return Date.now();
      if (data.createdAt?.toMillis) return data.createdAt.toMillis();
      if (data.createdAt?.toDate) return data.createdAt.toDate().getTime();
      if (data.createdAt instanceof Date) return data.createdAt.getTime();
      if (typeof data.createdAt === 'number') return data.createdAt;
      if (typeof data.createdAt === 'string') {
        const p = Date.parse(data.createdAt);
        if (!isNaN(p)) return p;
      }
      if (data.addedAt?.toMillis) return data.addedAt.toMillis();
      if (data.addedAt?.toDate) return data.addedAt.toDate().getTime();
      if (typeof data.addedAt === 'string') {
        const p = Date.parse(data.addedAt);
        if (!isNaN(p)) return p;
      }
      return Date.now();
    };

    let disposed = false;
    let unsubUserNotifs = () => {};
    let unsubGlobalNotifs = () => {};
    let unsubAdminReports = () => {};
    let unsubAdminSuggestions = () => {};
    let unsubAdminRecommendations = () => {};
    let isInitialUserSnapshot = true;
    let isInitialGlobalSnapshot = true;

    const attachTimer = setTimeout(() => {
      if (disposed) return;

      // 1. Listen to real-time User Specific Notifications (attached reliably whenever Firebase Auth UID matches)
      unsubUserNotifs = (authUid && authUid === user.id)
        ? onSnapshot(
            query(collection(db, 'users', user.id, 'notifications'), orderBy('createdAt', 'desc'), limit(10)),
            (snapshot) => {
              let hasNew = false;
              const initialPass = isInitialUserSnapshot;
              isInitialUserSnapshot = false;

              snapshot.docChanges().forEach((change) => {
                if (change.type === 'added') {
                  hasNew = true;
                  const data = change.doc.data();
                  const id = change.doc.id;
                  if (seenIds.has(id)) return;
                  seenIds.add(id);

                  const notifType = String(data.type || '').toLowerCase();
                  if (notifType === 'episode' || notifType === 'anime' || notifType === 'manga') {
                    return;
                  }
                  if (isEphemeralSelfActivityNotification(data)) {
                    return;
                  }
                  if (data.read) return;

                  const createdTime = getDocCreatedTime(data);
                  const isFreshDuringMount = createdTime >= sessionStartTime - 8000;
                  if (!initialPass || isFreshDuringMount) {
                    triggerToast({ id, ...data });
                  }
                }
              });
              if (hasNew) {
                void import('./services/notificationsService')
                  .then(({ notificationsService }) => notificationsService.clearUserCache(user.id))
                  .catch(() => {});
              }
            },
            (err) => console.warn("Real-time toast error:", err)
          )
        : () => {};

      // 2. Listen to real-time Global Notifications
      unsubGlobalNotifs = onSnapshot(
        query(collection(db, 'globalNotifications'), orderBy('createdAt', 'desc'), limit(5)),
        (snapshot) => {
          let hasNewGlobal = false;
          const initialPass = isInitialGlobalSnapshot;
          isInitialGlobalSnapshot = false;

          snapshot.docChanges().forEach((change) => {
            if (change.type === 'added') {
              hasNewGlobal = true;
              const data = change.doc.data();
              const id = change.doc.id;
              void import('./services/externalNotificationEngine')
                .then(({ recordKnownGlobalNotificationId }) => recordKnownGlobalNotificationId(id))
                .catch(() => {});
              if (seenIds.has(id)) return;
              seenIds.add(id);
              const createdTime = getDocCreatedTime(data);
              if (!initialPass || createdTime >= sessionStartTime - 8000) {
                triggerToast({ id, ...data, isGlobal: true });
              }
            }
          });
          if (hasNewGlobal) {
            void import('./services/notificationsService')
              .then(({ notificationsService }) => notificationsService.clearGlobalCache())
              .catch(() => {});
          }
        },
        (err) => console.warn("Real-time global toast error:", err)
      );

      // 3. Listen to Administration Events (Reports, Suggestions, Recommendations) in Real-time
      if (isAdmin) {
        unsubAdminReports = onSnapshot(
          query(collection(db, 'reports'), orderBy('createdAt', 'desc'), limit(1)),
          (snapshot) => {
            snapshot.docChanges().forEach((change) => {
              if (change.type === 'added') {
                const data = change.doc.data();
                const id = change.doc.id;
                const createdTime = getDocCreatedTime(data);
                if (createdTime >= sessionStartTime - 4000 && !seenIds.has(id)) {
                  seenIds.add(id);
                  triggerToast({
                    id,
                    title: '⚠️ بلاغ أمني جديد 🛡️',
                    body: `بلاغ عن محتوى مخالف بمستوى (${data.type === 'comment' ? 'تعليق مخالف' : 'محتوى مخالف'}). السبب: ${data.reason || 'غير محدد'}`,
                    type: 'admin_report',
                    linkTo: 'admin:reports',
                    isAdminNotification: true
                  });
                }
              }
            });
          },
          (err) => console.warn("Admin real-time reports error:", err)
        );

        unsubAdminSuggestions = onSnapshot(
          query(collection(db, 'suggestions'), orderBy('createdAt', 'desc'), limit(1)),
          (snapshot) => {
            snapshot.docChanges().forEach((change) => {
              if (change.type === 'added') {
                const data = change.doc.data();
                const id = change.doc.id;
                const createdTime = getDocCreatedTime(data);
                if (createdTime >= sessionStartTime - 4000 && !seenIds.has(id)) {
                  seenIds.add(id);
                  const isComplaint = data.type === 'complaint';
                  triggerToast({
                    id,
                    title: isComplaint ? '🚨 شكوى إدارية جديدة' : '💡 مقترح جديد للمنصة',
                    body: `"${data.title || data.text || ''}" - بواسطة: ${data.userName || 'عضو مجهول'}`,
                    type: 'admin_suggestion',
                    linkTo: 'admin:suggestions_moderation',
                    isAdminNotification: true
                  });
                }
              }
            });
          },
          (err) => console.warn("Admin real-time suggestions error:", err)
        );

        unsubAdminRecommendations = onSnapshot(
          query(collection(db, 'recommendations'), orderBy('createdAt', 'desc'), limit(1)),
          (snapshot) => {
            snapshot.docChanges().forEach((change) => {
              if (change.type === 'added') {
                const data = change.doc.data();
                const id = change.doc.id;
                const createdTime = getDocCreatedTime(data);
                if (createdTime >= sessionStartTime - 4000 && data.status === 'pending' && !seenIds.has(id)) {
                  seenIds.add(id);
                  triggerToast({
                    id,
                    title: '📖 توصية جديدة بانتظار الاعتماد',
                    body: `توصية لـ "${data.targetAnimeTitle || 'أنمي'}" من العضو: ${data.userDisplayName || 'عضو مجهول'}`,
                    type: 'admin_recommendation',
                    linkTo: 'admin:recommendations',
                    isAdminNotification: true
                  });
                }
              }
            });
          },
          (err) => console.warn("Admin real-time recommendations error:", err)
        );
      }
    }, 100);

    return () => {
      disposed = true;
      clearTimeout(attachTimer);
      unsubUserNotifs();
      unsubGlobalNotifs();
      unsubAdminReports();
      unsubAdminSuggestions();
      unsubAdminRecommendations();
    };
  }, [user?.id, authUid, userRole]);

  const navigateByLinkTo = useCallback((linkTo?: string, metadata?: any) => {
    void import('./services/notificationsService')
      .then(({ resolveNotificationTarget }) => {
        const target = resolveNotificationTarget(linkTo, metadata);
        if (!target) return;
        const animeId = target.params?.id || target.params?.animeId || metadata?.animeId;
        if (animeId && (metadata?.okanimeSlug || metadata?.title)) {
          rememberAnimeSlugHint(String(animeId), {
            okanimeSlug: metadata?.okanimeSlug,
            title: metadata?.title,
          });
        }
        if (target.isTab) {
          handleTabChange(target.route);
        } else {
          navigateTo(target.route, target.params);
        }
      })
      .catch(() => {});
  }, []);

  const handleToastClick = useCallback((toast: any) => {
    setActiveToasts(prev => prev.filter(t => t.id !== toast.id));
    if (toast?.id && !toast.isEphemeral && !toast.isGlobal && !toast.isAdminNotification && auth.currentUser?.uid) {
      const uid = auth.currentUser.uid;
      void import('./services/notificationsService')
        .then(({ notificationsService }) => notificationsService.markAsRead(uid, String(toast.id)))
        .catch(() => {});
    }
    navigateByLinkTo(toast.linkTo, toast.metadata);
  }, [navigateByLinkTo]);

  useEffect(() => {
    const handleOpenChat = () => {
      setViewStack(prev => (prev[prev.length - 1]?.name === 'ai_chat' ? prev : [...prev, createStackEntry('ai_chat')]));
    };
    const handleOpenPermissions = () => {
      localStorage.removeItem('mod_permissions_prompted');
      setAskPermissions(true);
    };
    const handleOpenDiagnostics = (e: Event) => {
      const initialTab = (e as CustomEvent)?.detail?.initialTab || 'errors';
      setViewStack(prev => {
        const last = prev[prev.length - 1];
        if (last?.name === 'diagnostics') {
          return [...prev.slice(0, -1), { ...last, props: { initialTab } }];
        }
        return [...prev, createStackEntry('diagnostics', { initialTab })];
      });
    };
    const handleOpenLegal = (e: Event) => {
      const section = (e as CustomEvent)?.detail?.section || 'privacy';
      setViewStack(prev => [...prev, createStackEntry('legal_view', { section })]);
    };
    const handleDefaultHomeChanged = (e: Event) => {
      const nextMode = (e as CustomEvent)?.detail?.mode;
      if (nextMode === 'anime' || nextMode === 'manga') {
        setHomeMode(nextMode);
      }
    };
    const handleOnboardingReset = () => {
      setOnboardingDone(false);
    };
    window.addEventListener('open-ai-chat', handleOpenChat);
    window.addEventListener('open-permissions-modal', handleOpenPermissions);
    window.addEventListener('otaku:open-diagnostics', handleOpenDiagnostics);
    window.addEventListener('open-legal-view', handleOpenLegal);
    window.addEventListener(HOME_MODE_CHANGED_EVENT, handleDefaultHomeChanged);
    window.addEventListener(ONBOARDING_RESET_EVENT, handleOnboardingReset);

    // Prompt for permissions on mount only AFTER onboarding is completed
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (typeof window !== 'undefined' && isOnboardingCompleted()) {
      const prompted = localStorage.getItem('mod_permissions_prompted');
      if (prompted !== 'true') {
        timer = setTimeout(() => {
          setAskPermissions(true);
        }, 800);
      }
    }

    // Silent background warm-up ping for external backend (never blocks UI)
    const runHealthWarmup = () => {
      import('./utils/apiUrl')
        .then(({ resolveApiBaseHost }) => {
          const externalHost = resolveApiBaseHost();
          if (externalHost) {
            fetch(`${externalHost}/api/system/health`, { method: 'GET', mode: 'cors' }).catch(() => {});
          }
        })
        .catch(() => {});
    };

    const warmTimer = setTimeout(() => {
      runHealthWarmup();
      import('./utils/clientCacheBudget')
        .then(({ scheduleIdleCacheBudgetMaintenance }) => scheduleIdleCacheBudgetMaintenance())
        .catch(() => {});
    }, 3200);
    window.addEventListener('otaku:api-url-changed', runHealthWarmup);
    warmupCoreViewChunks();

    return () => {
      if (timer) clearTimeout(timer);
      clearTimeout(warmTimer);
      window.removeEventListener('otaku:api-url-changed', runHealthWarmup);
      window.removeEventListener('open-ai-chat', handleOpenChat);
      window.removeEventListener('open-permissions-modal', handleOpenPermissions);
      window.removeEventListener('otaku:open-diagnostics', handleOpenDiagnostics);
      window.removeEventListener('open-legal-view', handleOpenLegal);
      window.removeEventListener(HOME_MODE_CHANGED_EVENT, handleDefaultHomeChanged);
      window.removeEventListener(ONBOARDING_RESET_EVENT, handleOnboardingReset);
    };
  }, []);

  const currentView = viewStack[viewStack.length - 1];
  const [exitToastVisible, setExitToastVisible] = useState(false);
  const lastBackPressRef = useRef<number>(0);
  const viewStackRef = useRef(viewStack);
  const activeTabRef = useRef(activeTab);
  const askPermissionsRef = useRef(askPermissions);
  const homeModeRef = useRef<HomeMode>(homeMode);
  const scrollPositionsRef = useRef<Map<string, number>>(new Map());
  const prevTopUidRef = useRef<string | null>(null);

  useEffect(() => {
    homeModeRef.current = homeMode;
  }, [homeMode]);

  // المزامنة الحتمية العالمية للرابط الدائم (Firestore onSnapshot + REST fallback + Resume/Online refresh)
  // تضمن تحديث الرابط لجميع المستخدمين والزوار فوراً تحت أي ظرف حتى عند تعطل الخادم القديم
  useEffect(() => {
    let disposed = false;

    const applyApiConfigPayload = (data: any) => {
      if (!data || disposed) return;
      import('./utils/apiUrl')
        .then(({ parseTimestampMs, syncGlobalPermanentApiUrlFromConfig }) => {
          if (disposed) return;
          const tsMs = Number(data.updatedAtMs || 0) || parseTimestampMs(data.updatedAt);
          syncGlobalPermanentApiUrlFromConfig(data.permanentApiUrl, tsMs);
        })
        .catch(() => {});
    };

    const applySourcesRegistryPayload = (data: any) => {
      if (!data || disposed) return;
      import('./sources/registry')
        .then(({ setRuntimeSourcesRegistry }) => {
          if (!disposed) setRuntimeSourcesRegistry(data, true);
        })
        .catch(() => {});
    };

    const unsubApiConfig = onSnapshot(
      doc(db, 'globalSettings', 'apiConfig'),
      (snap) => {
        if (!snap.exists()) return;
        applyApiConfigPayload(snap.data());
      },
      () => {},
    );

    const unsubSourcesRegistry = onSnapshot(
      doc(db, 'globalSettings', 'sourcesRegistry'),
      (snap) => {
        if (!snap.exists()) return;
        applySourcesRegistryPayload(snap.data());
      },
      () => {},
    );

    let lastRestRefreshAt = 0;
    const runRestRefresh = (force = false) => {
      if (disposed) return;
      const now = Date.now();
      if (!force && now - lastRestRefreshAt < 90_000) return;
      lastRestRefreshAt = now;
      import('./utils/apiUrl')
        .then(({ fetchGlobalApiConfigViaRest }) => fetchGlobalApiConfigViaRest())
        .catch(() => {});
      import('./utils/sourcesSync')
        .then(({ fetchGlobalSourcesRegistryViaRest }) => fetchGlobalSourcesRegistryViaRest())
        .catch(() => {});
    };

    // Run REST config refresh shortly after initial frame so first paint and primary feed get network priority
    const initialRestTimer = setTimeout(() => runRestRefresh(true), 1200);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        runRestRefresh(false);
      }
    };
    const handleOnline = () => runRestRefresh(false);

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);

    return () => {
      disposed = true;
      clearTimeout(initialRestTimer);
      unsubApiConfig();
      unsubSourcesRegistry();
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  const [pendingAppUpdate, setPendingAppUpdate] = useState<AppUpdateStatus | null>(null);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      fetchAppUpdateStatus()
        .then((status) => {
          if (cancelled || !status.hasUpdate) return;
          if (!status.isForced) {
            const dismissed = getDismissedUpdateVersion();
            if (dismissed && compareSemver(status.latestVersion, dismissed) <= 0) return;
          }
          setPendingAppUpdate(status);
        })
        .catch(() => {});
    }, 3500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  // الاستماع اللحظي لإعدادات الإدارة الخاصة بالشاشتين الرئيسيتين (الأنمي والمانجا)
  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'globalSettings', 'slider'),
      (snap) => {
        if (!snap.exists()) return;
        const rawData = snap.data() as any;
        const cfg = normalizeDualHomeConfig(rawData?.dualHomeConfig);
        setDualHomeConfig(cfg);
        writeCachedSliderSettings({ ...(readCachedSliderSettings() || {}), ...rawData, dualHomeConfig: cfg });
        if (!cfg.enableMangaHome) {
          setHomeMode('anime');
        } else if (!cfg.enableAnimeHome) {
          setHomeMode('manga');
        } else {
          try {
            if (!localStorage.getItem('anime_mod_default_home_mode')) {
              setHomeMode(cfg.defaultVisitorHome);
            }
          } catch {}
        }
      },
      () => {},
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    viewStackRef.current = viewStack;
  }, [viewStack]);

  useEffect(() => {
    visitedBaseTabsRef.current = visitedBaseTabs;
  }, [visitedBaseTabs]);

  useEffect(() => {
    const uid = currentView?.uid;
    if (!uid) return;
    if (prevTopUidRef.current === uid) return;
    prevTopUidRef.current = uid;

    const savedY = scrollPositionsRef.current.get(uid);
    const targetY = typeof savedY === 'number' ? savedY : 0;
    if (targetY === 0) {
      window.scrollTo(0, 0);
      return;
    }
    window.scrollTo(0, targetY);
    const raf = requestAnimationFrame(() => {
      window.scrollTo({ top: targetY, behavior: 'auto' });
    });
    return () => cancelAnimationFrame(raf);
  }, [currentView?.uid]);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  useEffect(() => {
    askPermissionsRef.current = askPermissions;
  }, [askPermissions]);

  // تشغيل محرك إشعارات الاكتشاف والحلقات/الأعمال الجديدة داخل وخارج التطبيق بشكل مؤجل بعد استقرار الإقلاع
  useEffect(() => {
    let disposed = false;
    let cleanupDiscovery: (() => void) | null = null;
    let cleanupNativeTap: (() => void) | null = null;
    let cleanupFcm: (() => void) | null = null;

    const handleLocalEpisodeToast = (event: Event) => {
      const detail = (event as CustomEvent)?.detail;
      if (detail && detail.id) {
        triggerToast(detail);
      }
    };
    const handleEphemeralToast = (event: Event) => {
      const detail = (event as CustomEvent)?.detail;
      if (detail && (detail.title || detail.body)) {
        triggerToast({
          id: detail.id || `ephemeral_${Date.now()}`,
          isEphemeral: true,
          ...detail,
        });
      }
    };
    window.addEventListener('otaku:local-episode-toast', handleLocalEpisodeToast);
    window.addEventListener('otaku:ephemeral-toast', handleEphemeralToast);

    const swWarmTimer = setTimeout(() => {
      if (disposed) return;
      if (
        !Capacitor.isNativePlatform() &&
        typeof window !== 'undefined' &&
        'serviceWorker' in navigator &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        void import('./utils/systemPermissions')
          .then(({ registerNotificationServiceWorker }) => registerNotificationServiceWorker())
          .catch(() => {});
      }
    }, 400);

    const timer = setTimeout(() => {
      if (disposed) return;
      void import('./services/externalNotificationEngine')
        .then(({ initExternalDiscoveryNotifications }) => {
          if (disposed) return;
          cleanupDiscovery = initExternalDiscoveryNotifications({
            getHomeMode: () => homeModeRef.current,
            getUserId: () => auth.currentUser?.uid || null,
            onNavigateLink: (linkTo, metadata) => navigateByLinkTo(linkTo, metadata),
            onForegroundEpisodeAlert: (notif) => triggerToast(notif),
          });
        })
        .catch(() => {});

      void import('./services/fcmPushService')
        .then(({ initFcmPushEngine }) => {
          if (disposed) return;
          cleanupFcm = initFcmPushEngine({
            getUserId: () => auth.currentUser?.uid || null,
            onNavigateLink: (linkTo, metadata) => navigateByLinkTo(linkTo, metadata),
            onForegroundPush: (notif) => triggerToast(notif),
          });
        })
        .catch(() => {});

      void import('./utils/systemPermissions')
        .then(({ registerNativeNotificationTapListener }) => {
          if (disposed) return;
          cleanupNativeTap = registerNativeNotificationTapListener((extra) => {
            if (extra?.notifId && auth.currentUser?.uid) {
              const uid = auth.currentUser.uid;
              void import('./services/notificationsService')
                .then(({ notificationsService }) =>
                  notificationsService.markAsRead(uid, String(extra.notifId)),
                )
                .catch(() => {});
            }
            if (extra?.linkTo || extra?.metadata) {
              navigateByLinkTo(extra.linkTo ? String(extra.linkTo) : undefined, extra.metadata);
            }
          });
        })
        .catch(() => {});

      if (typeof window !== 'undefined') {
        try {
          const url = new URL(window.location.href);
          const notifLink = url.searchParams.get('notifLink');
          const notifId = url.searchParams.get('notifId');
          if (notifLink || notifId) {
            url.searchParams.delete('notifLink');
            url.searchParams.delete('notifId');
            window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
            if (notifId && auth.currentUser?.uid) {
              const uid = auth.currentUser.uid;
              void import('./services/notificationsService')
                .then(({ notificationsService }) => notificationsService.markAsRead(uid, notifId))
                .catch(() => {});
            }
            if (notifLink) {
              navigateByLinkTo(notifLink);
            }
          }
        } catch {}
      }
    }, 3500);

    return () => {
      disposed = true;
      clearTimeout(swWarmTimer);
      clearTimeout(timer);
      window.removeEventListener('otaku:local-episode-toast', handleLocalEpisodeToast);
      window.removeEventListener('otaku:ephemeral-toast', handleEphemeralToast);
      cleanupDiscovery?.();
      cleanupNativeTap?.();
      cleanupFcm?.();
    };
  }, [navigateByLinkTo]);

  // تفعيل وضع ملء الشاشة الأصلي في أندرويد (Capacitor StatusBar) مع قراءة أبعاد النتوء والشاشة
  useEffect(() => {
    applyViewportAndCutoutMetrics();
    void fetchRemoteAdsConfigFromFirestore().catch(() => {});
    if (!Capacitor.isNativePlatform()) return;
    syncPersonalizedAdsConsentToNative(getPersonalizedAdsEnabled());
    void fetchStartIoConfigFromFirestore()
      .then((cfg) => {
        startIoConfigRef.current = cfg;
      })
      .catch(() => {});
    if (!Capacitor.isPluginAvailable('StatusBar')) return;
    try {
      StatusBar.setOverlaysWebView({ overlay: true }).catch(() => {});
      StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
      StatusBar.hide().catch(() => {});
    } catch {}
  }, []);

  // عرض إعلان فتح التطبيق (مرة واحدة يومياً) فقط بعد تجاوز شاشة الترحيب والأذونات
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    if (!onboardingDone || askPermissions || banInfo?.isBanned) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      if (cancelled) return;
      maybeShowStartIoAppOpenOncePerDay(startIoConfigRef.current || undefined, 'appOpenLaunch');
    }, 1500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [onboardingDone, askPermissions, banInfo?.isBanned]);

  const getOrCreateBaseTab = (tab: string): StackEntry => {
    const existing = visitedBaseTabsRef.current.find((e) => e.name === tab);
    if (existing) return existing;
    const created = createStackEntry(tab);
    let nextTabs: StackEntry[];
    if (tab === 'home') {
      nextTabs = [created, ...visitedBaseTabsRef.current.filter((e) => e.name !== 'home').slice(-1)];
    } else {
      const homeEntry = visitedBaseTabsRef.current.find((e) => e.name === 'home');
      nextTabs = homeEntry ? [homeEntry, created] : [created];
    }
    visitedBaseTabsRef.current = nextTabs;
    setVisitedBaseTabs(nextTabs);
    return created;
  };

  const navigateTo = (viewName: string, props?: any, options?: { replaceTop?: boolean }) => {
    preloadViewChunk(viewName);
    const activeTop = viewStackRef.current[viewStackRef.current.length - 1];
    if (activeTop && !options?.replaceTop && typeof window !== 'undefined') {
      scrollPositionsRef.current.set(activeTop.uid, window.scrollY || 0);
      if (scrollPositionsRef.current.size > 30) {
        const firstKey = scrollPositionsRef.current.keys().next().value;
        if (firstKey) scrollPositionsRef.current.delete(firstKey);
      }
    }
    setViewStack(prev => {
      if (options?.replaceTop && prev.length > 0 && prev[prev.length - 1].name === viewName) {
        scrollPositionsRef.current.delete(prev[prev.length - 1].uid);
        return [...prev.slice(0, -1), createStackEntry(viewName, props)];
      }
      const bounded = prev.length >= 30 ? prev.slice(-29) : prev;
      return [...bounded, createStackEntry(viewName, props)];
    });
    if (!Capacitor.isNativePlatform() && !options?.replaceTop) {
      try {
        window.history.pushState({ view: viewName, depth: viewStackRef.current.length }, '');
      } catch {}
    }
  };

  const goBack = () => {
    const prevTop = viewStackRef.current[viewStackRef.current.length - 1];
    const leavingMediaView = prevTop?.name === 'watch_episode' || prevTop?.name === 'manga_reader';
    if (prevTop) {
      scrollPositionsRef.current.delete(prevTop.uid);
    }
    if (viewStackRef.current.length > 1) {
      const nextTop = viewStackRef.current[viewStackRef.current.length - 2];
      if (nextTop && BASE_TAB_NAMES.has(nextTop.name) && activeTabRef.current !== nextTop.name) {
        setActiveTab(nextTop.name);
      }
      setViewStack(prev => prev.slice(0, -1));
    } else if (activeTabRef.current !== 'home' || prevTop?.name !== 'home') {
      setActiveTab('home');
      setViewStack([getOrCreateBaseTab('home')]);
    }
    if (
      leavingMediaView &&
      Capacitor.isNativePlatform() &&
      Date.now() - sessionStartTsRef.current >= 60_000
    ) {
      const interstitialPlacement =
        prevTop?.name === 'watch_episode' ? 'interstitialExitEpisode' : 'interstitialExitManga';
      setTimeout(() => {
        showStartIoInterstitial(startIoConfigRef.current || undefined, interstitialPlacement);
      }, 350);
    }
  };

  const handleTabChange = (tab: string) => {
    preloadViewChunk(tab);
    const activeTop = viewStackRef.current[viewStackRef.current.length - 1];
    if (activeTop && typeof window !== 'undefined') {
      scrollPositionsRef.current.set(activeTop.uid, window.scrollY || 0);
    }
    if (activeTop?.name === tab && viewStackRef.current.length === 1) {
      if (typeof window !== 'undefined' && window.scrollY > 0) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return;
    }
    setActiveTab(tab);
    const targetEntry = BASE_TAB_NAMES.has(tab) ? getOrCreateBaseTab(tab) : createStackEntry(tab);
    setViewStack([targetEntry]);
    if (!Capacitor.isNativePlatform()) {
      try {
        window.history.pushState({ view: tab, depth: 0 }, '');
      } catch {}
    }
  };

  // دعم زر الرجوع بالنظام (Android Hardware Back Button عبر @capacitor/app) للرجوع داخل الصفحات والخروج النظيف من الرئيسية
  useEffect(() => {
    const isNative = Capacitor.isNativePlatform();

    const handleHardwareBackAction = (): boolean => {
      if (askPermissionsRef.current) {
        setAskPermissions(false);
        return true;
      }

      // 0. الخروج أولاً من وضع ملء الشاشة لمشغل الفيديو أو قارئ المانجا قبل إغلاق الصفحة
      const exitWatchFullscreen = (window as any).__otakuExitWatchFullscreen;
      if (typeof exitWatchFullscreen === 'function' && exitWatchFullscreen()) {
        if (!isNative) {
          try {
            window.history.pushState({ view: 'watch_episode', depth: viewStackRef.current.length }, '');
          } catch {}
        }
        return true;
      }

      // 1. إذا كانت هناك صفحات فرعية مفتوحة نعود خطوة واحدة للخلف داخل التطبيق
      if (viewStackRef.current.length > 1) {
        const popped = viewStackRef.current[viewStackRef.current.length - 1];
        if (popped) scrollPositionsRef.current.delete(popped.uid);
        const nextTop = viewStackRef.current[viewStackRef.current.length - 2];
        if (nextTop && BASE_TAB_NAMES.has(nextTop.name) && activeTabRef.current !== nextTop.name) {
          setActiveTab(nextTop.name);
        }
        setViewStack(prev => prev.slice(0, -1));
        return true;
      }

      // 2. إذا كان المستخدم في تبويب آخر أو شاشة مستقلة غير الرئيسية نرجعه إلى الرئيسية
      const curTopName = viewStackRef.current[0]?.name;
      if (activeTabRef.current !== 'home' || (curTopName && curTopName !== 'home')) {
        setActiveTab('home');
        setViewStack([getOrCreateBaseTab('home')]);
        return true;
      }

      // 3. في الشاشة الرئيسية: ضغطة ثانية سريعة تخرج من التطبيق نهائياً عبر @capacitor/app
      const now = Date.now();
      if (now - lastBackPressRef.current < 2200) {
        CapacitorApp.exitApp().catch(() => {
          const navApp = (navigator as any)?.app;
          if (navApp?.exitApp) navApp.exitApp();
        });
        return false;
      }

      lastBackPressRef.current = now;
      setExitToastVisible(true);
      setTimeout(() => setExitToastVisible(false), 2200);
      if (!isNative) {
        try {
          window.history.pushState({ view: 'home', depth: 0 }, '');
        } catch {}
      }
      return true;
    };

    (window as any).handleAndroidBack = handleHardwareBackAction;

    if (isNative) {
      let listenerRemoved = false;
      let listenerHandle: { remove: () => Promise<void> } | null = null;
      CapacitorApp.addListener('backButton', () => {
        handleHardwareBackAction();
      })
        .then((handle) => {
          if (listenerRemoved) {
            handle.remove().catch(() => {});
          } else {
            listenerHandle = handle;
          }
        })
        .catch(() => {});

      return () => {
        listenerRemoved = true;
        listenerHandle?.remove().catch(() => {});
      };
    }

    try {
      window.history.replaceState({ view: 'home', depth: 0 }, '');
      window.history.pushState({ view: 'home', depth: 0 }, '');
    } catch {}

    const onPopState = () => {
      handleHardwareBackAction();
    };

    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
    };
  }, []);

  // Sync activeTab if initial deep link opened a base tab directly (e.g., /community)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const initial = parseIncomingAppLink(window.location.href);
    if (initial) {
      lastHandledDeepLinkRef.current = initial.canonicalKey;
      if (initial.isTab && BASE_TAB_NAMES.has(initial.route)) {
        setActiveTab(initial.route);
      }
    }
  }, []);

  // Deep-link handling for Android App Links (https://mod.z-mod342.workers.dev/...) & otakumod:// scheme
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let disposed = false;
    let urlOpenHandle: { remove: () => Promise<void> } | null = null;

    const handleIncomingUrl = (rawUrl?: string | null) => {
      const parsed = parseIncomingAppLink(rawUrl);
      if (!parsed) return;
      if (lastHandledDeepLinkRef.current === parsed.canonicalKey) return;
      lastHandledDeepLinkRef.current = parsed.canonicalKey;
      setTimeout(() => {
        if (lastHandledDeepLinkRef.current === parsed.canonicalKey) {
          lastHandledDeepLinkRef.current = '';
        }
      }, 4000);

      if (parsed.isTab && BASE_TAB_NAMES.has(parsed.route)) {
        handleTabChange(parsed.route);
      } else {
        navigateTo(parsed.route, parsed.params);
      }
    };

    CapacitorApp.getLaunchUrl()
      .then((res) => {
        if (!disposed && res?.url) {
          handleIncomingUrl(res.url);
        }
      })
      .catch(() => {});

    CapacitorApp.addListener('appUrlOpen', (event) => {
      if (!disposed && event?.url) {
        handleIncomingUrl(event.url);
      }
    })
      .then((handle) => {
        if (disposed) {
          handle.remove().catch(() => {});
        } else {
          urlOpenHandle = handle;
        }
      })
      .catch(() => {});

    return () => {
      disposed = true;
      urlOpenHandle?.remove().catch(() => {});
    };
  }, []);

  const canToggleHomeMode = dualHomeConfig.enableAnimeHome && dualHomeConfig.enableMangaHome;
  const effectiveHomeMode: HomeMode = !dualHomeConfig.enableMangaHome
    ? 'anime'
    : !dualHomeConfig.enableAnimeHome
    ? 'manga'
    : homeMode;

  if (showSplash) {
    return (
      <MascotLoadingScreen 
        authLoading={loading} 
        onComplete={() => {
          setShowSplash(false);
          if (typeof window !== 'undefined' && isOnboardingCompleted()) {
            const prompted = localStorage.getItem('mod_permissions_prompted');
            if (prompted !== 'true') {
              setAskPermissions(true);
            }
          }
        }} 
      />
    );
  }

  if (!onboardingDone) {
    return (
      <Suspense fallback={<ViewFallback />}>
        <OnboardingView
          onComplete={(chosenHome) => {
            setHomeMode(chosenHome);
            setOnboardingDone(true);
            setActiveTab('home');
            setViewStack([getOrCreateBaseTab('home')]);
            if (typeof window !== 'undefined') {
              const prompted = localStorage.getItem('mod_permissions_prompted');
              if (prompted !== 'true') {
                setTimeout(() => setAskPermissions(true), 250);
              }
            }
          }}
        />
      </Suspense>
    );
  }

  if (askPermissions) {
    return (
      <Suspense fallback={<ViewFallback />}>
        <PermissionPromptModal forceOpen={true} onComplete={() => setAskPermissions(false)} />
      </Suspense>
    );
  }

  if (banInfo && banInfo.isBanned) {
    return (
      <div className="min-h-screen bg-app-canvas text-white flex flex-col items-center justify-center p-6 text-center select-none" dir="rtl">
        <div className="bg-app-surface border border-red-500/20 max-w-md w-full rounded-2xl p-8 space-y-6 shadow-2xl relative overflow-hidden">
          <div className="absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r from-red-600 via-orange-500 to-red-600 animate-pulse"></div>
          <div className="w-20 h-20 bg-red-600/10 border border-red-500/15 rounded-full flex items-center justify-center mx-auto text-4xl shadow-lg ring-4 ring-red-600/5">
            🚫
          </div>
          
          <div className="space-y-2 animate-fadeIn">
            <h1 className="text-xl font-black text-white tracking-tight">تم حظر حسابك بقرار إشرافي</h1>
            <p className="text-xs text-neutral-400 leading-relaxed">لقد تم تعليق حسابك نهائياً من دخول منصة أوتاكو هاب لمخالفتك شروط وقواعد الاستخدام والآداب العامة.</p>
          </div>

          <div className="bg-app-surface border border-white/5 rounded-xl p-4 text-right space-y-2">
            <span className="text-[10px] font-bold text-neutral-500 block uppercase tracking-wider font-mono">سبب الحظر الإداري:</span>
            <p className="text-sm font-bold text-red-400 leading-relaxed">{banInfo.reason || 'مخالفة معايير مجتمع أوتاكو هاب وتكرار السلوكيات السلبية والسبام.'}</p>
          </div>

          <div className="text-xs text-neutral-500 font-semibold space-y-1">
            <p>إذا كنت ترى أن هذا القرار متسرع أو به خطأ، يمكنك التواصل مع الدعم الفني لتقديم التماس.</p>
            <p className="text-[10px] font-mono text-neutral-600 mt-2">معرف المستخدم المتأثر (ID): {user?.id || 'N/A'}</p>
          </div>
        </div>
      </div>
    );
  }

  const renderEntryView = (entry: StackEntry) => {
    switch (entry.name) {
      case 'home':
        return (
          <div className="w-full">
            {effectiveHomeMode === 'manga' ? (
              <Suspense fallback={<ViewFallback />}>
                <MangaHubView
                  isHomeMode
                  onMangaClick={(id) => navigateTo('manga_details', { id })}
                  onReadMangaChapter={(params) => navigateTo('manga_reader', params)}
                  onOpenSearch={(params) => {
                    setActiveTab('watch');
                    navigateTo('watch', {
                      initialMediaKind: 'manga',
                      initialOrigin: params?.origin,
                      initialGenre: params?.genre,
                      initialQuery: params?.query,
                    });
                  }}
                />
              </Suspense>
            ) : (
              <HomeView
                onAnimeClick={(id, epNum) => navigateTo('anime_details', { id, autoplayEpisode: epNum })}
                onMangaClick={(id) => navigateTo('manga_details', { id })}
                onNavigateToMangaHub={() => setHomeMode('manga')}
                onReadMangaChapter={(params) => navigateTo('manga_reader', params)}
                onSearchCategory={(cat) => {
                  setActiveTab('watch');
                  navigateTo('watch', { initialGenre: cat, initialMediaKind: 'anime' });
                }}
                onNavigateToSchedule={(day) => navigateTo('schedule', { initialDay: day })}
                onNavigateToRecent={() => navigateTo('recent_episodes')}
                onNavigateToSeason={() => navigateTo('current_season')}
                onNavigateToMovies={() => navigateTo('anime_movies')}
                onNavigateToTopAnime={() => navigateTo('top_anime')}
                onNavigateToDubbed={() => navigateTo('dubbed_anime')}
                onNavigateToExploreSort={(orderBy, sortOrder) => {
                  setActiveTab('watch');
                  navigateTo('watch', {
                    initialMediaKind: 'anime',
                    initialOrderBy: orderBy,
                    initialSortOrder: sortOrder || (orderBy === 'popularity' ? 'asc' : 'desc'),
                  });
                }}
              />
            )}
          </div>
        );
      case 'watch': 
        return (
          <ExploreView
            onAnimeClick={(id) => navigateTo('anime_details', { id })}
            onMangaClick={(id) => navigateTo('manga_details', { id })}
            initialQuery={entry.props?.initialQuery}
            initialGenre={entry.props?.initialGenre}
            initialMediaKind={entry.props?.initialMediaKind}
            initialOrigin={entry.props?.initialOrigin}
            initialOrderBy={entry.props?.initialOrderBy}
            initialSortOrder={entry.props?.initialSortOrder}
            onNavigate={navigateTo}
          />
        );
      case 'community':
        return (
          <CommunityView
            focusCommentId={entry.props?.focusCommentId}
            focusPostId={entry.props?.focusPostId}
            initialTab={entry.props?.initialTab}
            onUserClick={(userId) => navigateTo('other_profile', { userId })}
            onAnimeClick={(id) => navigateTo('anime_details', { id })}
            onMangaClick={(id) => navigateTo('manga_details', { id })}
            onNavigate={navigateTo}
          />
        );
      case 'characters':
        return (
          <CharactersView
            onBack={goBack}
            onAnimeClick={(id) => navigateTo('anime_details', { id })}
            onMangaClick={(id) => navigateTo('manga_details', { id })}
            onNavigate={navigateTo}
          />
        );
      case 'character_details':
        return (
          <CharacterDetailsView
            character={entry.props?.character || null}
            onBack={goBack}
            onAnimeClick={(id) => navigateTo('anime_details', { id })}
            onMangaClick={(id) => navigateTo('manga_details', { id })}
            onOpenStoreItem={(searchQuery, itemType) => {
              navigateTo('store', {
                initialSearch: searchQuery,
                initialTab:
                  itemType === 'avatar' ||
                  itemType === 'banner' ||
                  itemType === 'frame' ||
                  itemType === 'comment_card'
                    ? itemType
                    : 'avatar',
              });
            }}
          />
        );
      case 'lists':
        return <MyListsView onAnimeClick={(id) => navigateTo('anime_details', { id })} onMangaClick={(id) => navigateTo('manga_details', { id })} />;
      case 'more':
        return <MoreView onNavigate={navigateTo} />;
      case 'manga_hub':
        return (
          <MangaHubView
            onBack={goBack}
            onMangaClick={(id) => navigateTo('manga_details', { id })}
            onOpenSearch={(params) => {
              setActiveTab('watch');
              navigateTo('watch', {
                initialMediaKind: 'manga',
                initialOrigin: params?.origin,
                initialGenre: params?.genre,
                initialQuery: params?.query,
              });
            }}
          />
        );
      case 'manga_details':
        return (
          <MangaDetailsView
            key={entry.props?.id}
            mangaId={entry.props?.id}
            onBack={goBack}
            onMangaClick={(id) => navigateTo('manga_details', { id })}
            onAnimeClick={(id) => navigateTo('anime_details', { id })}
            onReadChapter={(params) => navigateTo('manga_reader', params)}
            onNavigateDownloads={() => navigateTo('downloads')}
            onUserClick={(userId) => navigateTo('other_profile', { userId })}
            onNavigate={navigateTo}
          />
        );
      case 'manga_reader':
        return (
          <MangaReaderView
            key={`${entry.props?.manga?._id || ''}-${entry.props?.chapter?.id || ''}`}
            manga={entry.props?.manga}
            chapter={entry.props?.chapter}
            chapters={entry.props?.chapters || []}
            initialPage={entry.props?.initialPage}
            offlineItemId={entry.props?.offlineItemId}
            onBack={goBack}
            onSelectChapter={(ch) =>
              navigateTo(
                'manga_reader',
                {
                  ...entry.props,
                  chapter: ch,
                  initialPage: 1,
                  offlineItemId: undefined,
                },
                { replaceTop: true },
              )
            }
            onUserClick={(userId) => navigateTo('other_profile', { userId })}
          />
        );
      case 'profile':
        return (
          <ProfileView
            openSettingsInitially={entry.props?.openSettingsInitially}
            onAdminClick={() => navigateTo('admin')}
            onRewardsClick={() => navigateTo('rewards')}
            onLevelPerksClick={() => navigateTo('level_perks')}
            onOpenAccountSettings={() => navigateTo('account_settings')}
            onOpenAppearance={() => navigateTo('profile_appearance')}
            onNavigate={(view, props) => {
              if (view === 'community') {
                handleTabChange('community');
                if (props?.focusPostId || props?.initialTab) {
                  navigateTo('community', props);
                }
              } else {
                navigateTo(view, props);
              }
            }}
            onBack={() => (viewStackRef.current.length > 1 ? goBack() : handleTabChange('home'))}
          />
        );
      case 'account_settings':
        return (
          <AccountSecurityView
            onBack={goBack}
            onOpenAppearance={() => navigateTo('profile_appearance')}
            onLogout={() => handleTabChange('home')}
            onOpenLegal={(section) => navigateTo('legal_view', { section })}
            focusSection={entry.props?.focusSection}
          />
        );
      case 'profile_appearance':
        return (
          <ProfileAppearanceView
            onBack={goBack}
            onNavigateToStore={() => navigateTo('store')}
          />
        );
      case 'other_profile':
        return (
          <ProfileView
            userId={entry.props?.userId}
            onBack={goBack}
            onNavigate={(view, props) => {
              if (view === 'community') {
                handleTabChange('community');
                if (props?.focusPostId || props?.initialTab) {
                  navigateTo('community', props);
                }
              } else {
                navigateTo(view, props);
              }
            }}
          />
        );
      case 'anime_details':
        return (
          <AnimeDetailsView
            key={entry.props?.t || entry.props?.id}
            id={entry.props?.id}
            showComments={entry.props?.showComments}
            focusCommentId={entry.props?.focusCommentId}
            autoplayEpisode={entry.props?.autoplayEpisode}
            onBack={goBack}
            onHome={() => handleTabChange('home')}
            onWatch={(ep, anime) => {
              const activeTop = viewStackRef.current[viewStackRef.current.length - 1];
              if (activeTop && typeof window !== 'undefined') {
                scrollPositionsRef.current.set(activeTop.uid, window.scrollY || 0);
              }
              setViewStack((prev) => {
                const updated = prev.map((stackItem, idx) =>
                  idx === prev.length - 1 && stackItem.name === 'anime_details' && stackItem.props?.autoplayEpisode
                    ? { ...stackItem, props: { ...stackItem.props, autoplayEpisode: undefined } }
                    : stackItem
                );
                const bounded = updated.length >= 30 ? updated.slice(-29) : updated;
                return [...bounded, createStackEntry('watch_episode', { episode: ep, anime })];
              });
              if (!Capacitor.isNativePlatform()) {
                try {
                  window.history.pushState({ view: 'watch_episode', depth: viewStackRef.current.length }, '');
                } catch {}
              }
            }}
            onAnimeClick={(id, epNum) => navigateTo('anime_details', id === 'random' ? { id: 'random', t: Date.now() } : { id, autoplayEpisode: epNum }, id === 'random' ? { replaceTop: true } : undefined)}
            onMangaClick={(id) => navigateTo('manga_details', { id })}
            onNavigate={navigateTo}
          />
        );
      case 'anime_comments':
        return (
          <AnimeCommentsView
            animeId={entry.props?.animeId}
            animePreview={entry.props?.animePreview}
            focusCommentId={entry.props?.focusCommentId}
            onBack={goBack}
            onAnimeClick={(id) => navigateTo('anime_details', { id })}
            onMangaClick={(id) => navigateTo('manga_details', { id })}
            onUserClick={(userId) => navigateTo('other_profile', { userId })}
          />
        );
      case 'watch_episode':
        return (
          <WatchView
            key={`${entry.props?.anime?._id || ''}-${entry.props?.episode?.id || entry.props?.episode?.num || ''}`}
            onBack={goBack}
            episode={entry.props?.episode}
            anime={entry.props?.anime}
            onAnimeClick={() => {
              const targetAnimeId = entry.props?.anime?._id || entry.props?.anime?.malId;
              const prevView = viewStack[viewStack.length - 2];
              if (prevView && prevView.name === 'anime_details') {
                goBack();
              } else if (targetAnimeId) {
                navigateTo('anime_details', { id: targetAnimeId });
              } else {
                goBack();
              }
            }}
            onOpenDownloads={() => navigateTo('downloads')}
          />
        );
      case 'admin':
        if (!isAdmin && userRole !== 'owner' && userRole !== 'admin' && userRole !== 'moderator') {
          return (
            <div className="min-h-screen bg-zinc-950 flex items-center justify-center p-6 selection:bg-rose-600/50 selection:text-white animate-fadeIn" dir="rtl" id="app_unauthorized_guard">
              <div className="bg-zinc-900 border border-zinc-800 p-8 rounded-2xl text-center max-w-sm w-full shadow-xl">
                <h2 className="text-zinc-100 text-lg font-bold mb-2">القسم مغلق للعامة 🛡️</h2>
                <p className="text-zinc-400 text-xs leading-relaxed">
                  هذه الزاوية الإشرافية والتحليلية مخصصة فقط لأعضاء طاقم الدعم والرقابة المعتمدين لمنصة الأوتوكو.
                </p>
                <button 
                  onClick={goBack} 
                  className="mt-6 w-full bg-zinc-800 hover:bg-zinc-750 text-zinc-100 font-semibold py-2 rounded-xl text-xs transition cursor-pointer border border-zinc-700/60"
                >
                  العودة للخلف
                </button>
              </div>
            </div>
          );
        }
        return <AdminDashboardView onBack={goBack} initialTab={entry.props?.initialTab} onNavigate={(view, props) => {
          if (view === 'community') {
            handleTabChange('community');
          } else {
            navigateTo(view, props);
          }
        }} />;
      case 'schedule':
        return <ScheduleView onBack={goBack} onAnimeClick={(id) => navigateTo('anime_details', { id })} initialDay={entry.props?.initialDay} />;
      case 'store':
        return (
          <StoreView
            onBack={goBack}
            onNavigate={navigateTo}
            initialTab={entry.props?.initialTab}
            initialSearch={entry.props?.initialSearch}
          />
        );
      case 'recent_episodes':
        return <RecentEpisodesView onBack={goBack} onAnimeClick={(id) => navigateTo('anime_details', { id })} />;
      case 'current_season':
        return <CurrentSeasonView onBack={goBack} onAnimeClick={(id) => navigateTo('anime_details', { id })} />;
      case 'anime_movies':
        return <CatalogCollectionView mode="movies" onBack={goBack} onAnimeClick={(id) => navigateTo('anime_details', { id })} />;
      case 'top_anime':
        return <CatalogCollectionView mode="top" onBack={goBack} onAnimeClick={(id) => navigateTo('anime_details', { id })} />;
      case 'dubbed_anime':
        return <CatalogCollectionView mode="dubbed" onBack={goBack} onAnimeClick={(id) => navigateTo('anime_details', { id })} />;
      case 'downloads':
        return (
          <DownloadsView
            onBack={goBack}
            onExplore={() => handleTabChange('watch')}
            onOpenAnime={(id) => navigateTo('anime_details', { id })}
            onOpenManga={(id) => navigateTo('manga_details', { id })}
            onOpenOfflineChapter={async (item) => {
              const targetMangaId = String(item.mangaId || item.animeId || '');
              const { downloadManagerService } = await import('./services/downloadManagerService');
              const siblingOfflineChapters = downloadManagerService
                .getSnapshot()
                .filter(
                  (q) =>
                    q.itemType === 'chapter' &&
                    q.status === 'completed' &&
                    q.hasOfflineFile &&
                    String(q.mangaId || q.animeId || '') === targetMangaId,
                )
                .map((q) => ({
                  id: q.chapterId || q.episodeUrl,
                  num: q.chapterNum || q.episodeNum,
                  chapterNumber: Number(q.chapterNum || q.episodeNum || 1),
                  title: q.chapterTitle || q.episodeTitle,
                }))
                .sort((a, b) => a.chapterNumber - b.chapterNumber);

              navigateTo('manga_reader', {
                manga: {
                  _id: targetMangaId,
                  mangadexId: item.mangadexId,
                  title: item.animeTitle,
                  posterUrl: item.posterUrl,
                  mediaFormat: item.mediaFormat,
                  defaultReadingMode:
                    item.mediaFormat === 'manhwa' || item.mediaFormat === 'manhua'
                      ? 'webtoon'
                      : 'paged',
                },
                chapter: {
                  id: item.chapterId || item.episodeUrl,
                  num: item.chapterNum || item.episodeNum,
                  chapterNumber: Number(item.chapterNum || item.episodeNum || 1),
                  title: item.chapterTitle || item.episodeTitle,
                },
                chapters: siblingOfflineChapters,
                offlineItemId: item.id,
              });
            }}
          />
        );
      case 'level_perks':
        return <LevelPerksView onBack={goBack} onNavigateToStore={() => navigateTo('store')} />;
      case 'rewards':
        return <RewardsView onBack={goBack} />;
      case 'favorites':
        return <FavoritesView onBack={goBack} onAnimeClick={(id) => navigateTo('anime_details', { id })} />;
      case 'history':
        return (
          <HistoryView
            onBack={goBack}
            onResumeAnime={(id, epNum) => navigateTo('anime_details', { id, autoplayEpisode: epNum })}
            onResumeMangaDetails={(id) => navigateTo('manga_details', { id })}
            onReadMangaChapter={(params) => navigateTo('manga_reader', params)}
          />
        );
      case 'notifications':
        return <NotificationsView onBack={goBack} onNavigate={navigateTo} />;
      case 'diagnostics':
        if (!isAdmin && userRole !== 'owner' && userRole !== 'admin' && userRole !== 'moderator') {
          return (
            <div className="min-h-screen bg-zinc-950 flex items-center justify-center p-6 animate-fadeIn" dir="rtl" id="app_diagnostics_unauthorized_guard">
              <div className="bg-zinc-900 border border-zinc-800 p-8 rounded-2xl text-center max-w-sm w-full shadow-xl">
                <h2 className="text-zinc-100 text-lg font-bold mb-2">القسم مخصص للإدارة فقط 🛡️</h2>
                <p className="text-zinc-400 text-xs leading-relaxed">
                  أدوات التشخيص والفحص متاحة حصرياً لأعضاء الإدارة وطاقم الدعم الفني.
                </p>
                <button
                  onClick={goBack}
                  className="mt-6 w-full bg-zinc-800 hover:bg-zinc-700 text-zinc-100 font-semibold py-2 rounded-xl text-xs transition cursor-pointer border border-zinc-700/60"
                >
                  العودة للخلف
                </button>
              </div>
            </div>
          );
        }
        return <DiagnosticsView onBack={goBack} initialTab={entry.props?.initialTab} />;
      case 'ai_chat':
        return <AiChatView onBack={goBack} onNavigate={navigateTo} onMangaClick={(id) => navigateTo('manga_details', { id })} />;
      case 'ad_support':
        return <SupportPortalView onBack={goBack} initialTab="rewards" />;
      case 'support_help':
        return <SupportPortalView onBack={goBack} initialTab="tickets" />;
      case 'support_suggestions':
        return <SupportPortalView onBack={goBack} initialTab="suggestions" />;
      case 'support_donate':
        return <SupportPortalView onBack={goBack} initialTab="donate" />;
      case 'support_chat':
        return <SupportPortalView onBack={goBack} initialTab="chat" />;
      case 'support_news':
        return <SupportPortalView onBack={goBack} initialTab="news" />;
      case 'legal_privacy':
        return <LegalAboutView onBack={goBack} initialSection="privacy" onOpenAccountSettings={() => navigateTo('account_settings')} />;
      case 'legal_terms':
        return <LegalAboutView onBack={goBack} initialSection="terms" onOpenAccountSettings={() => navigateTo('account_settings')} />;
      case 'legal_about':
        return <LegalAboutView onBack={goBack} initialSection="about" onOpenAccountSettings={() => navigateTo('account_settings')} />;
      case 'legal_safety':
        return <LegalAboutView onBack={goBack} initialSection="data_safety" onOpenAccountSettings={() => navigateTo('account_settings')} />;
      case 'legal_view':
        return <LegalAboutView onBack={goBack} initialSection={entry.props?.section || 'about'} onOpenAccountSettings={() => navigateTo('account_settings')} />;
      default:
        return (
          <HomeView
            onAnimeClick={(id) => navigateTo('anime_details', { id })}
            onMangaClick={(id) => navigateTo('manga_details', { id })}
            onNavigateToMangaHub={() => navigateTo('manga_hub')}
            onReadMangaChapter={(params) => navigateTo('manga_reader', params)}
            onNavigateToSchedule={(day) => navigateTo('schedule', { initialDay: day })}
            onNavigateToRecent={() => navigateTo('recent_episodes')}
            onNavigateToSeason={() => navigateTo('current_season')}
            onNavigateToMovies={() => navigateTo('anime_movies')}
            onNavigateToTopAnime={() => navigateTo('top_anime')}
            onNavigateToDubbed={() => navigateTo('dubbed_anime')}
            onNavigateToExploreSort={(orderBy, sortOrder) => {
              setActiveTab('watch');
              navigateTo('watch', {
                initialMediaKind: 'anime',
                initialOrderBy: orderBy,
                initialSortOrder: sortOrder || (orderBy === 'popularity' ? 'asc' : 'desc'),
              });
            }}
          />
        );
    }
  };

  // Do not show AppLayout (top/bottom navs) if we are in fullscreen views like profile, details or watch
  const isFullScreenView = FULLSCREEN_VIEW_NAMES.has(currentView.name);
  const fullScreenEntries = viewStack.filter((e) => FULLSCREEN_VIEW_NAMES.has(e.name));
  const layoutStackEntries = viewStack.filter((e) => !FULLSCREEN_VIEW_NAMES.has(e.name));
  const visitedUids = new Set(visitedBaseTabs.map((e) => e.uid));
  const layoutEntries = [
    ...visitedBaseTabs,
    ...layoutStackEntries.filter((e) => !visitedUids.has(e.uid)),
  ];
  const keptFullScreenUids = new Set<string>();
  let nonMediaKept = 0;
  for (let i = fullScreenEntries.length - 1; i >= 0; i--) {
    const e = fullScreenEntries[i];
    const isTop = e.uid === currentView.uid;
    const isMediaView = e.name === 'watch_episode' || e.name === 'manga_reader';
    if (isMediaView) {
      if (isTop) keptFullScreenUids.add(e.uid);
    } else if (nonMediaKept < 1 || isTop) {
      keptFullScreenUids.add(e.uid);
      nonMediaKept += 1;
    }
  }

  return (
    <>
      <MascotOfflineScreen onOpenDownloads={() => navigateTo('downloads')} />
      <ViewportPortal>
        <AnimatePresence>
          {exitToastVisible && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              style={{ bottom: 'calc(var(--safe-bottom, 0px) + 5.75rem)' }}
              className="fixed left-1/2 -translate-x-1/2 z-[99999] bg-zinc-900/95 border border-white/15 text-white text-xs font-bold px-5 py-2.5 rounded-full shadow-2xl backdrop-blur-md pointer-events-none whitespace-nowrap"
              dir="rtl"
            >
              اضغط زر الرجوع مرة أخرى للخروج من التطبيق
            </motion.div>
          )}
        </AnimatePresence>
        {/* Real-time Swipeable Toast Notifications Overlay pinned inside visible screen below camera cutout */}
        <div
          style={{
            top: 'calc(var(--cutout-header-top, var(--safe-top, 0px)) + 0.35rem)',
            paddingLeft: 'var(--safe-left, 0px)',
            paddingRight: 'var(--safe-right, 0px)',
          }}
          className="fixed right-3 left-3 sm:left-auto sm:right-6 sm:w-[380px] z-[99999] flex flex-col gap-2.5 pointer-events-none"
          dir="rtl"
        >
        <AnimatePresence mode="popLayout">
          {activeToasts.map((toast, idx) => (
            <SwipeableToastItem
              key={toast.id || `toast-${idx}`}
              toast={toast}
              onDismiss={dismissToast}
              onClick={handleToastClick}
            />
          ))}
        </AnimatePresence>
      </div>
      </ViewportPortal>

      {/* Keep recent fullscreen views mounted (bounded to top 3 non-media + active player) so scroll/state survive back without RAM bloat */}
      {isFullScreenView && (
        <div className="block">
          {fullScreenEntries.map((entry) => {
            const isTop = entry.uid === currentView.uid;
            if (!keptFullScreenUids.has(entry.uid)) return null;
            return (
              <div
                key={entry.uid}
                style={{
                  display: isTop ? 'block' : 'none',
                  paddingTop:
                    entry.name === 'diagnostics' || entry.name === 'ai_chat'
                      ? 'var(--cutout-header-top, var(--safe-top, 0px))'
                      : '0px',
                  paddingBottom: 'var(--safe-bottom, 0px)',
                  paddingLeft: 'var(--safe-left, 0px)',
                  paddingRight: 'var(--safe-right, 0px)',
                }}
                className="h-full w-full bg-black min-h-[100dvh] relative"
              >
                <ViewErrorBoundary
                  viewName={entry.name}
                  resetKey={entry.uid}
                  onGoHome={() => handleTabChange('home')}
                >
                  <Suspense fallback={<ViewFallback />}>
                    {renderEntryView(entry)}
                  </Suspense>
                </ViewErrorBoundary>
              </div>
            );
          })}
        </div>
      )}

      {/* Keep non-fullscreen AppLayout views alive while navigating into details/watch so search results and scroll survive */}
      <div className={isFullScreenView ? 'hidden' : 'block'}>
        <AppLayout
          activeTab={activeTab}
          setActiveTab={handleTabChange}
          onNavigateTo={navigateTo}
          homeMode={effectiveHomeMode}
          canToggleHomeMode={canToggleHomeMode}
          onToggleHomeMode={
            canToggleHomeMode
              ? () => setHomeMode((prev) => (prev === 'anime' ? 'manga' : 'anime'))
              : undefined
          }
        >
          {layoutEntries.map((entry) => {
            const isTop = !isFullScreenView && entry.uid === currentView.uid;
            return (
              <div
                key={entry.uid}
                style={{ display: isTop ? 'block' : 'none' }}
                className="h-full w-full"
              >
                <ViewErrorBoundary
                  viewName={entry.name}
                  resetKey={entry.uid}
                  onGoHome={() => handleTabChange('home')}
                >
                  <Suspense fallback={<ViewFallback />}>
                    {renderEntryView(entry)}
                  </Suspense>
                </ViewErrorBoundary>
              </div>
            );
          })}
        </AppLayout>
      </div>

      <DailyVastInterstitialModal
        canShow={
          onboardingDone &&
          !askPermissions &&
          !banInfo?.isBanned &&
          currentView.name !== 'watch' &&
          currentView.name !== 'manga_reader'
        }
        isVip={isUserVipActive(userData)}
      />

      <AppUpdateModal
        status={
          pendingAppUpdate &&
          onboardingDone &&
          !askPermissions &&
          (pendingAppUpdate.isForced ||
            (currentView.name !== 'watch' && currentView.name !== 'manga_reader'))
            ? pendingAppUpdate
            : null
        }
        onClose={() => setPendingAppUpdate(null)}
      />
    </>
  );
}
