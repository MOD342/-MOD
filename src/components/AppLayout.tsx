import {
  UserCircle,
  PlaySquare,
  Crown,
  Home,
  Bookmark,
  MoreHorizontal,
  Shuffle,
  Bell,
  Bot,
} from 'lucide-react';
import { ReactNode, useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import NotificationsModal from './NotificationsModal';
import { db, auth } from '../firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, query, where, limit, onSnapshot } from 'firebase/firestore';
import { useDeviceDisplay } from '../hooks/useDeviceDisplay';
import { useAutoHideOnPhoneScroll } from '../hooks/useAutoHideOnPhoneScroll';
import { computeCutoutBarGeometry } from '../utils/viewportMetrics';
import type { HomeMode } from '../utils/appPreferences';
import { isEphemeralSelfActivityNotification } from '../services/notificationsService';
import { preloadViewChunk } from '../utils/viewPreloader';
import { useStoreCatalog } from '../services/storeCatalogService';
import UserAvatarWithFrame from './UserAvatarWithFrame';

export function AppLayout({
  children,
  activeTab,
  setActiveTab,
  onNavigateTo,
  homeMode = 'anime',
  onToggleHomeMode,
  canToggleHomeMode = true,
}: {
  children: ReactNode;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  onNavigateTo: (view: string, props?: any) => void;
  homeMode?: HomeMode;
  onToggleHomeMode?: () => void;
  canToggleHomeMode?: boolean;
}) {
  const { user, userData, signIn } = useAuth();
  const display = useDeviceDisplay();
  const [showNotifications, setShowNotifications] = useState(false);
  const [unreadNotifsCount, setUnreadNotifsCount] = useState(0);
  const [authUid, setAuthUid] = useState<string | null>(() => auth.currentUser?.uid || null);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (fbUser) => {
      setAuthUid(fbUser?.uid || null);
    });
    return () => unsubAuth();
  }, []);

  const { resolveItem } = useStoreCatalog();

  const navAvatarItem = userData?.equippedAvatar
    ? resolveItem(userData.equippedAvatar) || null
    : null;
  const navFrameItem = userData?.equippedFrame
    ? resolveItem(userData.equippedFrame) || null
    : null;
  const navAvatarUrl = navAvatarItem?.img || user?.photoURL || '';

  const isTvBar = display.isTv;
  // Use Side Rail on tablets, unfolded foldables (book mode), desktop/laptop, and rotated phones (so bottom dock doesn't steal scarce vertical space)
  const useSideRail =
    !isTvBar &&
    !display.isTabletopPosture &&
    !display.isCoverScreen &&
    (display.isWideOrUnfolded || display.isLandscapePhone);

  const {
    anchorRef: layoutAnchorRef,
    isAutoHideActive: autoHidePhoneNav,
    isVisible: showPhoneNav,
  } = useAutoHideOnPhoneScroll<HTMLDivElement>({
    enabled: !isTvBar && !useSideRail,
    resetKey: activeTab,
  });

  useEffect(() => {
    if (!user || !authUid || authUid !== user.id) {
      setUnreadNotifsCount(0);
      return;
    }

    const q = query(
      collection(db, 'users', user.id, 'notifications'),
      where('read', '==', false),
      limit(50)
    );
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        let count = 0;
        snapshot.forEach((d) => {
          if (!isEphemeralSelfActivityNotification(d.data())) {
            count += 1;
          }
        });
        setUnreadNotifsCount(count);
      },
      (err) => {
        console.warn('Real-time notifications counter error:', err);
      }
    );

    return () => unsub();
  }, [user?.id, authUid]);

  const handleRandomAnime = () => {
    onNavigateTo('anime_details', { id: 'random', t: Date.now() });
  };

  const navItems = [
    { id: 'home', icon: Home, label: 'الرئيسية' },
    { id: 'watch', icon: PlaySquare, label: 'الأنمي' },
    { id: 'community', icon: Crown, label: 'النخبة' },
    { id: 'lists', icon: Bookmark, label: 'قائمتي' },
    { id: 'more', icon: MoreHorizontal, label: 'المزيد' },
  ];

  const isCompactSideRail = display.isLandscapePhone;

  return (
    <div
      ref={layoutAnchorRef}
      className={`min-h-[100dvh] w-full bg-black text-neutral-200 font-sans relative ${
        isTvBar
          ? 'pb-12'
          : useSideRail
          ? isCompactSideRail
            ? 'pb-6 pt-0 pr-[64px]'
            : 'pb-10 pt-0 pr-[76px] xl:pr-56'
          : 'pb-24 pt-0'
      }`}
      style={{
        paddingLeft: isTvBar
          ? 'calc(var(--safe-left, 0px) + var(--tv-overscan-x, 0px))'
          : 'var(--safe-left, 0px)',
        paddingRight: isTvBar
          ? 'calc(var(--safe-right, 0px) + var(--tv-overscan-x, 0px))'
          : undefined,
        paddingBottom: isTvBar
          ? 'calc(var(--safe-bottom, 0px) + var(--tv-overscan-y, 0px) + 2rem)'
          : useSideRail
          ? 'calc(var(--safe-bottom, 0px) + 1.5rem)'
          : 'calc(var(--safe-bottom, 0px) + 5.75rem)',
      }}
      dir="rtl"
    >
      {/* Dedicated Smart TV 10-Foot Top Focus Navigation Bar */}
      {isTvBar && (
        <header
          aria-label="شريط التنقل الرئيسي للتلفاز"
          style={{
            paddingTop: 'calc(var(--safe-top, 0px) + var(--tv-overscan-y, 16px))',
            paddingLeft: 'calc(var(--safe-left, 0px) + var(--tv-overscan-x, 28px))',
            paddingRight: 'calc(var(--safe-right, 0px) + var(--tv-overscan-x, 28px))',
          }}
          className="sticky top-0 z-50 w-full bg-[#07070b]/95 backdrop-blur-xl border-b border-white/10 pb-3 shadow-2xl"
        >
          <div className="app-shell-container flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (activeTab !== 'home') setActiveTab('home');
                  if (canToggleHomeMode) onToggleHomeMode?.();
                }}
                className="min-h-[48px] px-4 py-2 rounded-2xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 transition cursor-pointer flex items-center gap-2 shrink-0"
              >
                <span
                  className={`text-base font-black whitespace-nowrap text-transparent bg-clip-text ${
                    homeMode === 'manga'
                      ? 'bg-gradient-to-l from-amber-300 via-orange-400 to-[#FF1744]'
                      : 'bg-gradient-to-l from-blue-400 via-indigo-400 to-[#FF1744]'
                  }`}
                >
                  اوتاكو MOD
                </span>
              </button>

              <nav className="flex items-center gap-2">
                {navItems.map((tab) => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onPointerDown={() => preloadViewChunk(tab.id)}
                      onMouseEnter={() => preloadViewChunk(tab.id)}
                      onClick={() => setActiveTab(tab.id)}
                      className={`min-h-[48px] px-4 py-2 rounded-2xl flex items-center gap-2 text-sm font-black transition cursor-pointer whitespace-nowrap ${
                        isActive
                          ? 'bg-[#FF1744] text-white shadow-[0_0_24px_rgba(255,23,68,0.4)]'
                          : 'bg-white/[0.03] text-neutral-300 hover:text-white hover:bg-white/[0.08] border border-white/5'
                      }`}
                    >
                      <Icon size={18} strokeWidth={isActive ? 2.4 : 2} className="shrink-0" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onPointerDown={() => preloadViewChunk('anime_details')}
                onMouseEnter={() => preloadViewChunk('anime_details')}
                onClick={handleRandomAnime}
                title="أنمي عشوائي"
                className="min-h-[48px] px-3.5 py-2 rounded-2xl bg-amber-500/12 hover:bg-amber-500/20 border border-amber-500/25 text-amber-300 text-xs font-black flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
              >
                <Shuffle size={17} />
                <span>عشوائي</span>
              </button>

              <button
                type="button"
                onPointerDown={() => preloadViewChunk('ai_chat')}
                onMouseEnter={() => preloadViewChunk('ai_chat')}
                onClick={() => window.dispatchEvent(new Event('open-ai-chat'))}
                title="مود (MOD)"
                className="min-h-[48px] px-3.5 py-2 rounded-2xl bg-rose-500/12 hover:bg-rose-500/20 border border-rose-500/25 text-rose-300 text-xs font-black flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
              >
                <Bot size={17} />
                <span>MOD</span>
              </button>

              {user && (
                <button
                  type="button"
                  onPointerDown={() => preloadViewChunk('notifications')}
                  onMouseEnter={() => preloadViewChunk('notifications')}
                  onClick={() => onNavigateTo('notifications')}
                  aria-label="الإشعارات"
                  className="min-h-[48px] min-w-[48px] px-3 rounded-2xl bg-blue-500/12 hover:bg-blue-500/20 border border-blue-500/25 text-blue-300 flex items-center justify-center relative transition cursor-pointer"
                >
                  <Bell size={18} />
                  {unreadNotifsCount > 0 && (
                    <span className="absolute -top-1 -left-1 bg-red-600 text-white text-[10px] font-black min-w-[18px] h-[18px] px-1 rounded-full flex items-center justify-center border border-black tabular-nums">
                      {unreadNotifsCount > 99 ? '99+' : unreadNotifsCount}
                    </span>
                  )}
                </button>
              )}

              <button
                type="button"
                onPointerDown={() => user && preloadViewChunk('profile')}
                onMouseEnter={() => user && preloadViewChunk('profile')}
                onClick={() => (user ? onNavigateTo('profile') : signIn('login'))}
                className="min-h-[48px] px-3.5 py-1.5 rounded-2xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 flex items-center gap-2 transition cursor-pointer"
              >
                {user ? (
                  navAvatarUrl ? (
                    <UserAvatarWithFrame
                      avatarUrl={navAvatarUrl}
                      frame={navFrameItem}
                      sizeClass="w-8 h-8"
                      imageStyle={navAvatarItem?.imageStyle || ''}
                      alt="Profile"
                      backdropClass="bg-[#07070b]"
                      fallbackBorderClass="border border-purple-500/40"
                      compact
                    />
                  ) : (
                    <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-blue-600 to-purple-600 flex items-center justify-center font-black text-xs text-white shrink-0">
                      {user.displayName ? user.displayName.charAt(0).toUpperCase() : 'U'}
                    </div>
                  )
                ) : (
                  <UserCircle size={20} className="text-[#FF1744] shrink-0" />
                )}
                <span className="text-xs font-black text-white max-w-[130px] truncate">
                  {user ? user.displayName || 'حسابي' : 'دخول'}
                </span>
              </button>
            </div>
          </div>
        </header>
      )}

      {/* Side Navigation Rail for Tablets, Unfolded Foldables, Laptop, Desktop & Rotated Landscape Phones */}
      {useSideRail && (
        <aside
          aria-label="التنقل الرئيسي"
          style={{
            paddingTop: isCompactSideRail
              ? 'calc(var(--safe-top, 0px) + 0.5rem)'
              : 'calc(var(--safe-top, 0px) + 1rem)',
            paddingBottom: isCompactSideRail
              ? 'calc(var(--safe-bottom, 0px) + 0.5rem)'
              : 'calc(var(--safe-bottom, 0px) + 1rem)',
            paddingRight: 'var(--safe-right, 0px)',
          }}
          className={`fixed top-0 right-0 bottom-0 ${
            isCompactSideRail
              ? 'w-[64px] px-1.5'
              : 'w-[76px] xl:w-56 px-2.5 xl:px-3.5'
          } bg-[#07070b]/[0.97] border-l border-white/10 z-50 flex flex-col justify-between select-none shadow-2xl overflow-y-auto hide-scrollbar`}
        >
          <div className={isCompactSideRail ? 'space-y-2' : 'space-y-4'}>
            {/* Brand / Mode Switcher */}
            <button
              type="button"
              onClick={() => {
                if (activeTab !== 'home') setActiveTab('home');
                if (canToggleHomeMode) onToggleHomeMode?.();
              }}
              title={
                canToggleHomeMode
                  ? homeMode === 'anime'
                    ? 'التبديل إلى رئيسية المانجا والمانهوا'
                    : 'التبديل إلى رئيسية الأنمي'
                  : 'اوتاكو MOD'
              }
              className={`w-full flex items-center justify-center ${
                isCompactSideRail ? 'px-1.5 py-2' : 'xl:justify-start gap-2 px-3 py-2.5'
              } rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/10 transition cursor-pointer`}
            >
              <span
                className={`text-sm font-black truncate hidden ${
                  isCompactSideRail ? '' : 'xl:inline-block'
                } leading-normal py-0.5 text-transparent bg-clip-text transition-all ${
                  homeMode === 'manga'
                    ? 'bg-gradient-to-l from-amber-300 via-orange-400 to-[#FF1744]'
                    : 'bg-gradient-to-l from-blue-400 via-indigo-400 to-[#FF1744]'
                }`}
              >
                اوتاكو MOD
              </span>
              <span
                className={`text-[11px] font-black ${
                  isCompactSideRail ? 'inline-block' : 'xl:hidden inline-block'
                } leading-normal py-0.5 text-transparent bg-clip-text ${
                  homeMode === 'manga'
                    ? 'bg-gradient-to-l from-amber-300 via-orange-400 to-[#FF1744]'
                    : 'bg-gradient-to-l from-blue-400 via-indigo-400 to-[#FF1744]'
                }`}
              >
                MOD
              </span>
            </button>

            {/* Profile Quick Entry */}
            <button
              type="button"
              onPointerDown={() => user && preloadViewChunk('profile')}
              onMouseEnter={() => user && preloadViewChunk('profile')}
              onClick={() => (user ? onNavigateTo('profile') : signIn('login'))}
              className={`w-full flex items-center gap-3 ${
                isCompactSideRail ? 'p-1.5 justify-center' : 'p-2 justify-center xl:justify-start'
              } rounded-xl hover:bg-white/5 transition cursor-pointer`}
              title={user ? 'الملف الشخصي' : 'تسجيل الدخول'}
            >
              {user ? (
                navAvatarUrl ? (
                  <UserAvatarWithFrame
                    avatarUrl={navAvatarUrl}
                    frame={navFrameItem}
                    sizeClass={isCompactSideRail ? 'w-8 h-8' : 'w-9 h-9'}
                    imageStyle={navAvatarItem?.imageStyle || ''}
                    alt="Profile"
                    backdropClass="bg-[#07070b]"
                    fallbackBorderClass="border border-purple-500/40"
                    compact
                  />
                ) : (
                  <div className={`${isCompactSideRail ? 'w-8 h-8' : 'w-9 h-9'} rounded-full bg-gradient-to-tr from-blue-600 to-purple-600 flex items-center justify-center font-black text-xs text-white shrink-0`}>
                    {user.displayName ? user.displayName.charAt(0).toUpperCase() : 'U'}
                  </div>
                )
              ) : (
                <div className={`${isCompactSideRail ? 'w-8 h-8' : 'w-9 h-9'} rounded-full bg-[#FF1744]/15 border border-[#FF1744]/30 flex items-center justify-center text-[#FF1744] shrink-0`}>
                  <UserCircle size={isCompactSideRail ? 18 : 20} />
                </div>
              )}
              {!isCompactSideRail && (
                <div className="hidden xl:flex flex-col items-start min-w-0">
                  <span className="text-xs font-black text-white truncate max-w-[125px]">
                    {user ? user.displayName || 'الملف الشخصي' : 'حسابي'}
                  </span>
                  <span className="text-[10px] text-neutral-400 truncate max-w-[125px]">
                    {user ? 'عرض الملف الشخصي' : 'تسجيل الدخول'}
                  </span>
                </div>
              )}
            </button>

            {/* Primary Navigation Links */}
            <nav className={`flex flex-col ${isCompactSideRail ? 'gap-1' : 'gap-1.5'}`}>
              {navItems.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onPointerDown={() => preloadViewChunk(tab.id)}
                    onMouseEnter={() => preloadViewChunk(tab.id)}
                    onClick={() => setActiveTab(tab.id)}
                    title={tab.label}
                    className={`w-full ${
                      isCompactSideRail
                        ? 'min-h-[38px] px-2 py-1.5 justify-center'
                        : 'min-h-[44px] px-3 py-2.5 justify-center xl:justify-start'
                    } flex items-center gap-3 rounded-xl transition cursor-pointer ${
                      isActive
                        ? 'bg-[#FF1744]/15 text-white border border-[#FF1744]/35 font-black'
                        : 'text-neutral-400 hover:text-white hover:bg-white/5 font-bold border border-transparent'
                    }`}
                  >
                    <Icon
                      strokeWidth={isActive ? 2.4 : 2}
                      size={isCompactSideRail ? 18 : 20}
                      className={isActive ? 'text-[#FF1744] shrink-0' : 'shrink-0'}
                    />
                    {!isCompactSideRail && (
                      <span className="hidden xl:inline text-xs whitespace-nowrap">{tab.label}</span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Utility Triggers */}
          <div className={`flex flex-col ${isCompactSideRail ? 'gap-1 pt-2' : 'gap-1.5 pt-3'} border-t border-white/10`}>
            <button
              onPointerDown={() => preloadViewChunk('anime_details')}
              onMouseEnter={() => preloadViewChunk('anime_details')}
              onClick={handleRandomAnime}
              title="أنمي عشوائي"
              className={`w-full ${
                isCompactSideRail ? 'min-h-[36px] px-2 py-1.5 justify-center' : 'min-h-[44px] px-3 py-2 justify-center xl:justify-start'
              } flex items-center gap-3 rounded-xl text-orange-400 hover:bg-orange-500/10 transition cursor-pointer`}
            >
              <Shuffle size={isCompactSideRail ? 16 : 18} className="shrink-0" />
              {!isCompactSideRail && (
                <span className="hidden xl:inline text-xs font-bold whitespace-nowrap">أنمي عشوائي</span>
              )}
            </button>

            {user && (
              <button
                onPointerDown={() => preloadViewChunk('notifications')}
                onMouseEnter={() => preloadViewChunk('notifications')}
                onClick={() => onNavigateTo('notifications')}
                title="الإشعارات"
                className={`w-full ${
                  isCompactSideRail ? 'min-h-[36px] px-2 py-1.5 justify-center' : 'min-h-[44px] px-3 py-2 justify-center xl:justify-start'
                } flex items-center gap-3 rounded-xl text-blue-400 hover:bg-blue-500/10 transition cursor-pointer relative`}
              >
                <div className="relative shrink-0">
                  <Bell size={isCompactSideRail ? 16 : 18} />
                  {unreadNotifsCount > 0 && (
                    <span className="absolute -top-1.5 -left-1.5 bg-red-600 text-white text-[10px] font-black min-w-[16px] h-4 px-1 rounded-full flex items-center justify-center border border-black tabular-nums">
                      {unreadNotifsCount > 99 ? '99+' : unreadNotifsCount}
                    </span>
                  )}
                </div>
                {!isCompactSideRail && (
                  <span className="hidden xl:inline text-xs font-bold whitespace-nowrap">الإشعارات</span>
                )}
              </button>
            )}

            <button
              onPointerDown={() => preloadViewChunk('ai_chat')}
              onMouseEnter={() => preloadViewChunk('ai_chat')}
              onClick={() => window.dispatchEvent(new Event('open-ai-chat'))}
              title="مود (MOD)"
              className={`w-full ${
                isCompactSideRail ? 'min-h-[36px] px-2 py-1.5 justify-center' : 'min-h-[44px] px-3 py-2 justify-center xl:justify-start'
              } flex items-center gap-3 rounded-xl text-rose-400 hover:bg-rose-500/10 transition cursor-pointer`}
            >
              <Bot size={isCompactSideRail ? 16 : 18} className="shrink-0" />
              {!isCompactSideRail && (
                <span className="hidden xl:inline text-xs font-bold whitespace-nowrap">مود (MOD)</span>
              )}
            </button>
          </div>
        </aside>
      )}

      {/* Camera-Cutout Aligned Floating Buttons for Portrait Phones & Cover Screens on Home */}
      {!isTvBar && !useSideRail && activeTab === 'home' && (() => {
        const barGeo = computeCutoutBarGeometry(display, {
          minLeftZonePx: 108,
          minRightZonePx: 112,
          compactMinLeftPx: 88,
          compactMinRightPx: 92,
          minTotalRowWidth: 196,
          rowHeight: 38,
        });
        const isFlankCenter = barGeo.mode === 'flank-center';
        const isCompact = barGeo.isCompact || (isFlankCenter && barGeo.leftZoneWidth > 0 && barGeo.leftZoneWidth < 132);
        const btnSizeClass = isCompact
          ? 'w-8 h-8 min-w-[32px] min-h-[32px]'
          : 'w-10 h-10 min-w-[40px] min-h-[40px]';
        const floatingBtnSurface =
          'rounded-full bg-black/55 backdrop-blur-md border border-white/20 shadow-[0_4px_16px_rgba(0,0,0,0.65)] pointer-events-auto transition-all duration-200 active:scale-95 cursor-pointer shrink-0';

        return (
          <header
            aria-label="أزرار التنقل السريع العلوية"
            style={{
              paddingTop: `${barGeo.headerTopPx}px`,
              paddingBottom: '0px',
              paddingLeft: `${barGeo.paddingLeftPx}px`,
              paddingRight: `${barGeo.paddingRightPx}px`,
            }}
            className={`theme-keep-dark fixed top-0 left-0 right-0 w-full z-50 bg-transparent border-0 shadow-none pointer-events-none ${
              autoHidePhoneNav
                ? `transition-all duration-200 ${
                    showPhoneNav
                      ? 'translate-y-0 opacity-100'
                      : '-translate-y-full opacity-0 [&_*]:pointer-events-none'
                  }`
                : ''
            }`}
          >
            <div
              dir="ltr"
              className={`w-full max-w-7xl mx-auto flex items-center justify-between ${
                isCompact ? 'min-h-[36px]' : 'min-h-[40px]'
              }`}
            >
              {/* Physical Left Side: Distinctive Floating Action Buttons */}
              <div
                style={isFlankCenter ? { width: `${barGeo.leftZoneWidth}px` } : undefined}
                className={`flex items-center justify-start ${isCompact ? 'gap-1' : 'gap-1.5'} shrink-0 min-w-0`}
              >
                <button
                  type="button"
                  onPointerDown={() => preloadViewChunk('ai_chat')}
                  onClick={() => window.dispatchEvent(new Event('open-ai-chat'))}
                  aria-label="مود (MOD)"
                  title="مود (MOD)"
                  className={`${btnSizeClass} ${floatingBtnSurface} flex items-center justify-center text-rose-400 hover:bg-rose-500/30 hover:border-rose-400/55 hover:text-white`}
                >
                  <Bot size={isCompact ? 16 : 18} strokeWidth={2.2} />
                </button>
                <button
                  type="button"
                  onPointerDown={() => preloadViewChunk('anime_details')}
                  onClick={handleRandomAnime}
                  aria-label="أنمي عشوائي"
                  title="أنمي عشوائي"
                  className={`${btnSizeClass} ${floatingBtnSurface} flex items-center justify-center text-amber-300 hover:bg-amber-500/30 hover:border-amber-400/55 hover:text-white`}
                >
                  <Shuffle size={isCompact ? 16 : 18} strokeWidth={2.2} />
                </button>
                {user && (
                  <button
                    type="button"
                    onPointerDown={() => preloadViewChunk('notifications')}
                    onClick={() => onNavigateTo('notifications')}
                    aria-label="الإشعارات"
                    title="الإشعارات"
                    className={`${btnSizeClass} ${floatingBtnSurface} relative flex items-center justify-center text-sky-400 hover:bg-sky-500/30 hover:border-sky-400/55 hover:text-white`}
                  >
                    <Bell size={isCompact ? 16 : 18} strokeWidth={2.2} />
                    {unreadNotifsCount > 0 && (
                      <span className="absolute -top-0.5 -left-0.5 bg-red-600 text-white text-[9px] font-black min-w-[15px] h-[15px] px-1 rounded-full flex items-center justify-center border border-black/80 tabular-nums shadow">
                        {unreadNotifsCount > 99 ? '99+' : unreadNotifsCount}
                      </span>
                    )}
                  </button>
                )}
              </div>

              {/* Exact Dead Spacer for Physical Center Camera Cutout */}
              {isFlankCenter && (
                <div
                  aria-hidden="true"
                  className="shrink-0 pointer-events-none"
                  style={{ width: `${barGeo.cutoutSpacerWidth}px`, height: '1px' }}
                />
              )}

              {/* Physical Right Side (RTL Start): Unified Floating Profile + Brand Mode Capsule */}
              <div
                dir="rtl"
                style={isFlankCenter ? { maxWidth: `${barGeo.rightZoneWidth}px` } : undefined}
                className="flex items-center justify-start min-w-0"
              >
                <div
                  className={`inline-flex items-center rounded-full bg-black/55 backdrop-blur-md border border-white/20 shadow-[0_4px_16px_rgba(0,0,0,0.65)] pointer-events-auto max-w-full overflow-hidden hover:border-white/35 transition-colors ${
                    isCompact ? 'min-h-[36px] p-0.5 gap-0.5' : 'min-h-[40px] p-0.5 gap-1'
                  }`}
                >
                  <button
                    type="button"
                    onPointerDown={() => preloadViewChunk('profile')}
                    onClick={() => onNavigateTo('profile')}
                    aria-label={user ? 'الملف الشخصي' : 'حسابي وتسجيل الدخول'}
                    title={user ? 'الملف الشخصي' : 'حسابي وتسجيل الدخول'}
                    className={`${isCompact ? 'w-8 h-8' : 'w-9 h-9'} rounded-full flex items-center justify-center shrink-0 hover:bg-white/10 active:scale-95 transition cursor-pointer`}
                  >
                    {user ? (
                      navAvatarUrl ? (
                        <UserAvatarWithFrame
                          avatarUrl={navAvatarUrl}
                          frame={navFrameItem}
                          sizeClass={isCompact ? 'w-7 h-7' : 'w-8 h-8'}
                          imageStyle={navAvatarItem?.imageStyle || ''}
                          alt="Profile"
                          backdropClass="bg-black"
                          fallbackBorderClass="border border-purple-400/60"
                          compact
                        />
                      ) : (
                        <div className={`${isCompact ? 'w-7 h-7' : 'w-8 h-8'} rounded-full bg-gradient-to-tr from-blue-600 to-purple-600 flex items-center justify-center font-black text-xs text-white shrink-0`}>
                          {user.displayName ? user.displayName.charAt(0).toUpperCase() : 'U'}
                        </div>
                      )
                    ) : (
                      <UserCircle size={isCompact ? 19 : 21} className="text-[#FF1744]" />
                    )}
                  </button>

                  <span aria-hidden="true" className="w-px h-4 bg-white/15 shrink-0" />

                  <button
                    type="button"
                    onClick={() => {
                      if (canToggleHomeMode) onToggleHomeMode?.();
                    }}
                    aria-label={
                      canToggleHomeMode
                        ? homeMode === 'anime'
                          ? 'التبديل إلى رئيسية المانجا والمانهوا'
                          : 'التبديل إلى رئيسية الأنمي'
                        : 'اوتاكو MOD'
                    }
                    title={
                      canToggleHomeMode
                        ? homeMode === 'anime'
                          ? 'اضغط للتبديل إلى المانجا والمانهوا'
                          : 'اضغط للتبديل إلى الأنمي'
                        : 'اوتاكو MOD'
                    }
                    className={`${isCompact ? 'min-h-[32px] px-1.5' : 'min-h-[36px] px-2'} rounded-full flex items-center justify-center hover:bg-white/10 active:scale-95 transition cursor-pointer min-w-0`}
                  >
                    <span
                      className={`${
                        isCompact || (isFlankCenter && barGeo.rightZoneWidth < 138)
                          ? 'text-[11px]'
                          : 'text-[13px] sm:text-sm'
                      } font-black tracking-tight whitespace-nowrap truncate inline-block leading-normal py-0.5 text-transparent bg-clip-text drop-shadow ${
                        homeMode === 'manga'
                          ? 'bg-gradient-to-l from-amber-300 via-orange-400 to-[#FF1744]'
                          : 'bg-gradient-to-l from-blue-400 via-indigo-400 to-[#FF1744]'
                      }`}
                    >
                      اوتاكو MOD
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </header>
        );
      })()}

      {/* Main Content Area */}
      <main
        className="w-full h-full mt-0"
        style={{
          paddingTop:
            !isTvBar && useSideRail && activeTab !== 'home'
              ? isCompactSideRail
                ? 'var(--safe-top, 0px)'
                : 'var(--cutout-header-top, var(--safe-top, 0px))'
              : '0px',
          paddingRight: useSideRail || isTvBar ? '0px' : 'var(--safe-right, 0px)',
        }}
      >
        {children}
      </main>

      {showNotifications && (
        <NotificationsModal
          onClose={() => setShowNotifications(false)}
          onNavigate={(route, params) => {
            setShowNotifications(false);
            onNavigateTo(route, params);
          }}
        />
      )}

      {/* Thumb-Zone Floating Bottom Nav for Portrait Phones, Cover Screens & Tabletop Posture */}
      {!isTvBar && !useSideRail && (
        <div
          style={{ bottom: 'calc(var(--safe-bottom, 0px) + 0.75rem)' }}
          className={`app-bottom-dock fixed left-0 right-0 mx-auto w-[calc(100%-1.5rem)] max-w-[440px] bg-[#090b12]/45 backdrop-blur-2xl backdrop-saturate-150 border border-white/15 rounded-2xl py-1.5 px-2 shadow-[0_12px_36px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.12)] z-50 ${
            autoHidePhoneNav
              ? `transition-all duration-200 ${
                  showPhoneNav ? 'translate-y-0 opacity-100' : 'translate-y-24 opacity-0 pointer-events-none'
                }`
              : ''
          }`}
        >
          <div className="flex justify-between items-center w-full">
            {navItems.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onPointerDown={() => preloadViewChunk(tab.id)}
                  onMouseEnter={() => preloadViewChunk(tab.id)}
                  onClick={() => setActiveTab(tab.id)}
                  aria-label={tab.label}
                  className={`flex flex-col items-center justify-center min-h-[44px] py-0.5 px-1 rounded-xl transition-all duration-200 flex-1 cursor-pointer ${
                    isActive
                      ? 'text-blue-400'
                      : 'text-neutral-400/85 hover:text-neutral-200'
                  }`}
                >
                  <Icon
                    strokeWidth={isActive ? 2.5 : 1.9}
                    size={isActive ? 25 : 20}
                    className={`transition-all duration-200 ${
                      isActive ? 'drop-shadow-[0_0_8px_rgba(96,165,250,0.45)]' : ''
                    }`}
                  />
                  {isActive && (
                    <span className="text-[11px] font-black leading-none mt-0.5 whitespace-nowrap">
                      {tab.label}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

