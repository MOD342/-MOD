export const VIEW_IMPORTERS = {
  ExploreView: () => import('../views/ExploreView'),
  CommunityView: () => import('../views/CommunityView'),
  MyListsView: () => import('../views/MyListsView'),
  ProfileView: () => import('../views/ProfileView'),
  AccountSecurityView: () => import('../views/AccountSecurityView'),
  ProfileAppearanceView: () => import('../views/ProfileAppearanceView'),
  AnimeDetailsView: () => import('../views/AnimeDetailsView'),
  AnimeCommentsView: () => import('../views/AnimeCommentsView'),
  WatchView: () => import('../views/WatchView'),
  AdminDashboardView: () => import('../views/AdminDashboardView'),
  ScheduleView: () => import('../views/ScheduleView'),
  StoreView: () => import('../views/StoreView'),
  RecentEpisodesView: () => import('../views/RecentEpisodesView'),
  CurrentSeasonView: () => import('../views/CurrentSeasonView'),
  CatalogCollectionView: () => import('../views/CatalogCollectionView'),
  DownloadsView: () => import('../views/DownloadsView'),
  LevelPerksView: () => import('../views/LevelPerksView'),
  FavoritesView: () => import('../views/FavoritesView'),
  RewardsView: () => import('../views/RewardsView'),
  NotificationsView: () => import('../views/NotificationsView'),
  AiChatView: () => import('../views/AiChatView'),
  SupportPortalView: () => import('../views/SupportPortalView'),
  OtakuArenaHubView: () => import('../views/OtakuArenaHubView'),
  MangaHubView: () => import('../views/MangaHubView'),
  MangaDetailsView: () => import('../views/MangaDetailsView'),
  MangaReaderView: () => import('../views/MangaReaderView'),
  MoreView: () => import('../views/MoreView'),
  HistoryView: () => import('../views/HistoryView'),
  DiagnosticsView: () => import('../views/DiagnosticsView'),
  OnboardingView: () => import('../components/OnboardingView'),
  PermissionPromptModal: () => import('../components/PermissionPromptModal'),
  LegalAboutView: () => import('../views/LegalAboutView'),
};

const ROUTE_TO_IMPORTER: Record<string, () => Promise<any>> = {
  home: VIEW_IMPORTERS.MangaHubView,
  watch: VIEW_IMPORTERS.ExploreView,
  community: VIEW_IMPORTERS.CommunityView,
  lists: VIEW_IMPORTERS.MyListsView,
  more: VIEW_IMPORTERS.MoreView,
  profile: VIEW_IMPORTERS.ProfileView,
  other_profile: VIEW_IMPORTERS.ProfileView,
  account_settings: VIEW_IMPORTERS.AccountSecurityView,
  profile_appearance: VIEW_IMPORTERS.ProfileAppearanceView,
  anime_details: VIEW_IMPORTERS.AnimeDetailsView,
  anime_comments: VIEW_IMPORTERS.AnimeCommentsView,
  watch_episode: VIEW_IMPORTERS.WatchView,
  admin: VIEW_IMPORTERS.AdminDashboardView,
  schedule: VIEW_IMPORTERS.ScheduleView,
  store: VIEW_IMPORTERS.StoreView,
  recent_episodes: VIEW_IMPORTERS.RecentEpisodesView,
  current_season: VIEW_IMPORTERS.CurrentSeasonView,
  anime_movies: VIEW_IMPORTERS.CatalogCollectionView,
  top_anime: VIEW_IMPORTERS.CatalogCollectionView,
  dubbed_anime: VIEW_IMPORTERS.CatalogCollectionView,
  downloads: VIEW_IMPORTERS.DownloadsView,
  level_perks: VIEW_IMPORTERS.LevelPerksView,
  favorites: VIEW_IMPORTERS.FavoritesView,
  rewards: VIEW_IMPORTERS.RewardsView,
  notifications: VIEW_IMPORTERS.NotificationsView,
  ai_chat: VIEW_IMPORTERS.AiChatView,
  ad_support: VIEW_IMPORTERS.SupportPortalView,
  support_help: VIEW_IMPORTERS.SupportPortalView,
  support_suggestions: VIEW_IMPORTERS.SupportPortalView,
  support_donate: VIEW_IMPORTERS.SupportPortalView,
  support_chat: VIEW_IMPORTERS.SupportPortalView,
  support_news: VIEW_IMPORTERS.SupportPortalView,
  games: VIEW_IMPORTERS.OtakuArenaHubView,
  tournaments: VIEW_IMPORTERS.OtakuArenaHubView,
  leaderboard: VIEW_IMPORTERS.OtakuArenaHubView,
  suggestions_hub: VIEW_IMPORTERS.OtakuArenaHubView,
  manga_hub: VIEW_IMPORTERS.MangaHubView,
  manga_details: VIEW_IMPORTERS.MangaDetailsView,
  manga_reader: VIEW_IMPORTERS.MangaReaderView,
  history: VIEW_IMPORTERS.HistoryView,
  diagnostics: VIEW_IMPORTERS.DiagnosticsView,
  legal_privacy: VIEW_IMPORTERS.LegalAboutView,
  legal_terms: VIEW_IMPORTERS.LegalAboutView,
  legal_about: VIEW_IMPORTERS.LegalAboutView,
  legal_safety: VIEW_IMPORTERS.LegalAboutView,
  legal_view: VIEW_IMPORTERS.LegalAboutView,
};

const preloadedRouteSet = new Set<string>();

export function preloadViewChunk(routeName: string): void {
  if (!routeName || preloadedRouteSet.has(routeName)) return;
  const loader = ROUTE_TO_IMPORTER[routeName];
  if (!loader) return;
  preloadedRouteSet.add(routeName);
  loader().catch(() => {
    preloadedRouteSet.delete(routeName);
  });
}

let coreWarmStarted = false;
export function warmupCoreViewChunks(): void {
  if (coreWarmStarted || typeof window === 'undefined') return;
  coreWarmStarted = true;

  const tier1 = ['anime_details', 'anime_comments', 'manga_details', 'watch_episode', 'manga_reader'];
  const tier2 = ['watch', 'community', 'lists', 'more', 'profile', 'home', 'notifications'];
  const tier3 = [
    'recent_episodes',
    'current_season',
    'schedule',
    'downloads',
    'history',
    'favorites',
    'store',
    'profile_appearance',
    'account_settings',
    'anime_movies',
    'top_anime',
    'dubbed_anime',
    'manga_hub',
    'rewards',
    'ai_chat',
  ];

  const schedule = (cb: () => void, delayMs: number) => {
    const rIC = (window as any).requestIdleCallback;
    if (typeof rIC === 'function') {
      rIC(() => cb(), { timeout: delayMs + 400 });
    } else {
      window.setTimeout(cb, delayMs);
    }
  };

  schedule(() => tier1.forEach(preloadViewChunk), 250);
  schedule(() => tier2.forEach(preloadViewChunk), 700);
  schedule(() => tier3.forEach(preloadViewChunk), 1300);
}
