import React, { useState, useEffect, useMemo } from 'react';
import {
  LogOut,
  ChevronLeft,
  Star,
  Coins,
  LayoutGrid,
  Share2,
} from 'lucide-react';
import { shareContent, buildAppSharePayload } from '../utils/shareHelper';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '../contexts/AuthContext';
import { moderationService, isStaffEmail } from '../services/moderationService';
import { cleanTitleName } from '../data/storeItems';
import { useStoreCatalog } from '../services/storeCatalogService';
import { useDeviceDisplay } from '../hooks/useDeviceDisplay';
import { useDownloadQueue } from '../services/downloadManagerService';
import { watchHistoryService } from '../services/listService';
import { mangaListService } from '../services/mangaListService';
import { MAX_ACCOUNT_LEVEL, getRequiredXpForLevel } from '../utils/progressionEngine';
import CutoutHeaderBar from '../components/CutoutHeaderBar';
import UserAvatarWithFrame from '../components/UserAvatarWithFrame';
import MoreTileEmojiArt from '../components/MoreTileEmojiArt';
import { preloadViewChunk } from '../utils/viewPreloader';
import { APP_SIGNATURE, APP_VERSION } from '../utils/appInfo';

interface MoreViewProps {
  onNavigate: (view: string, props?: any) => void;
}

const TILE_ACCENT_GLOWS: Record<string, string> = {
  profile: '#38bdf8',
  history: '#f59e0b',
  account_settings: '#34d399',
  profile_appearance: '#f472b6',
  favorites: '#ff1744',
  downloads: '#8b5cf6',
  notifications: '#facc15',
  rewards: '#fb7185',
  level_perks: '#38bdf8',
  manga_hub: '#fb923c',
  characters: '#e879f9',
  ai_chat: '#f43f5e',
  games: '#a855f7',
  store: '#fb923c',
  schedule: '#2dd4bf',
  top_anime: '#fbbf24',
  anime_movies: '#ef4444',
  dubbed_anime: '#34d399',
  ad_support: '#f59e0b',
  support_help: '#ff1744',
  legal_about: '#818cf8',
  app_permissions: '#10b981',
  diagnostics: '#f59e0b',
  admin: '#ef4444',
};

export default function MoreView({ onNavigate }: MoreViewProps) {
  const { user, signIn, logout, userData, userRole } = useAuth();
  const display = useDeviceDisplay();
  const downloadQueue = useDownloadQueue();
  const activeDownloadsCount = useMemo(
    () =>
      downloadQueue.filter(
        (d) => d.status === 'queued' || d.status === 'resolving' || d.status === 'downloading',
      ).length,
    [downloadQueue],
  );
  const isDirectStaff = isStaffEmail(user?.email);
  const [isAdmin, setIsAdmin] = useState(() => isDirectStaff || userRole === 'admin' || userRole === 'owner' || userRole === 'moderator');

  useEffect(() => {
    const checkAdmin = async () => {
      if (user) {
        if (isStaffEmail(user.email) || userRole === 'admin' || userRole === 'owner' || userRole === 'moderator') {
          setIsAdmin(true);
          return;
        }
        try {
          const role = await moderationService.getCurrentUserRole(user);
          setIsAdmin(role === 'admin' || role === 'owner' || role === 'moderator' || isStaffEmail(user.email));
        } catch (e) {
          console.error("Error fetching role on More screen:", e);
        }
      } else {
        setIsAdmin(false);
      }
    };
    checkAdmin();
  }, [user, userRole]);

  const handleLogout = async () => {
    try {
      await logout();
      onNavigate('home');
    } catch(e) {
      console.error(e);
    }
  };

  const { resolveItem } = useStoreCatalog();

  // Safe equipped items calculations
  const equipped = useMemo(() => {
    const avatarId = userData?.equippedAvatar || null;
    const frameId = userData?.equippedFrame || null;
    const auraId = userData?.equippedAura || null;
    const titleId = userData?.equippedTitle || null;
    const badgeId = userData?.equippedBadge || null;

    return {
      avatar: resolveItem(avatarId),
      frame: resolveItem(frameId),
      aura: resolveItem(auraId),
      title: resolveItem(titleId),
      badge: resolveItem(badgeId),
    };
  }, [userData, resolveItem]);

  const currentLevel = Math.min(MAX_ACCOUNT_LEVEL, Math.max(1, Number(userData?.level || 1)));
  const xpNeededForNext = getRequiredXpForLevel(currentLevel);
  const currentXp = userData?.xp || 0;
  const levelProgress = Math.min(100, Math.max(0, (currentXp / xpNeededForNext) * 100));

  const avatarImg = equipped.avatar?.img || user?.photoURL || `https://api.dicebear.com/7.x/avataaars/svg?seed=${user?.id || 'Felix'}`;
  const historyTotalCount = useMemo(() => {
    const watchCount = watchHistoryService.getLocalHistory(user?.id, userData?.privacySettings).length;
    const readCount = mangaListService.getReadingHistory(user?.id, userData?.privacySettings).length;
    return watchCount + readCount;
  }, [user?.id, userData?.privacySettings]);

  const latestWatchItem = useMemo(() => {
    const list = watchHistoryService.getLocalHistory(user?.id, userData?.privacySettings);
    return Array.isArray(list) && list.length > 0 ? list[0] : null;
  }, [user?.id, userData?.privacySettings]);

  // تصنيفات مرتبة ومنسقة بتسميات موجزة من كلمة واحدة لتتسع بثلاثة أعمدة بوضوح
  const categories = [
    {
      title: 'حسابي',
      items: [
        { id: 'profile', label: 'ملفي' },
        { id: 'history', label: 'سجل المشاهدة' },
        { id: 'account_settings', label: 'الإعدادات' },
        { id: 'profile_appearance', label: 'المظهر' },
        { id: 'favorites', label: 'المفضلة' },
        { id: 'downloads', label: activeDownloadsCount > 0 ? `التنزيلات (${activeDownloadsCount})` : 'التنزيلات' },
        { id: 'notifications', label: 'الإشعارات' },
        { id: 'rewards', label: 'المكافآت' },
        { id: 'level_perks', label: 'الامتيازات' },
      ]
    },
    {
      title: 'الترفيه والمتجر',
      items: [
        { id: 'manga_hub', label: 'المانجا' },
        { id: 'characters', label: 'الشخصيات' },
        { id: 'ai_chat', label: 'مود' },
        { id: 'games', label: 'الحلبة' },
        { id: 'store', label: 'المتجر' },
        { id: 'schedule', label: 'المواعيد' },
        { id: 'top_anime', label: 'الأفضل' },
        { id: 'anime_movies', label: 'الأفلام' },
        { id: 'dubbed_anime', label: 'المدبلج' },
      ]
    },
    {
      title: 'النظام والدعم',
      items: [
        { id: 'ad_support', label: 'ادعمنا' },
        { id: 'support_help', label: 'المساعدة' },
        { id: 'legal_about', label: 'حول التطبيق' },
        { id: 'app_permissions', label: 'الأذونات' },
        ...(isAdmin || isDirectStaff || isStaffEmail(user?.email) || userRole === 'admin' || userRole === 'owner' || userRole === 'moderator'
          ? [
              { id: 'diagnostics', label: 'التشخيص' },
              { id: 'admin', label: 'الإدارة' },
            ]
          : [])
      ]
    }
  ];

  return (
    <div className="pb-24 pt-0 px-3.5 md:px-6 space-y-4 max-w-6xl mx-auto font-sans text-right" dir="rtl" id="container_more_view">
      
      {/* شريط عنوان مدمج وأنيق */}
      <CutoutHeaderBar
        className="sticky top-0 z-20 bg-black/95 backdrop-blur-md border-b border-white/5 -mx-3.5 md:-mx-6"
        innerMaxWidthClass="max-w-6xl mx-auto"
        cutoutOptions={{ minLeftZonePx: 52, minRightZonePx: 88, compactMinLeftPx: 44, compactMinRightPx: 74 }}
        leftContent={
          <button
            type="button"
            onClick={() => void shareContent(buildAppSharePayload())}
            aria-label="مشاركة التطبيق"
            title="مشاركة التطبيق مع الأصدقاء"
            className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-neutral-200 hover:text-emerald-400 flex items-center justify-center transition cursor-pointer shrink-0"
          >
            <Share2 size={17} />
          </button>
        }
        rightContent={
          <div className="flex items-center gap-2 min-w-0">
            <LayoutGrid className="text-[#FF1744] shrink-0" size={20} />
            <h1 className="text-base sm:text-lg font-black text-white truncate">المزيد</h1>
          </div>
        }
      />
      
      {/* بطاقة الحساب المدمجة */}
      <AnimatePresence mode="wait">
        {user ? (
          <motion.div 
            key="logged_in_card"
            initial={{ opacity: 0, y: 8 }} 
            animate={{ opacity: 1, y: 0 }} 
            exit={{ opacity: 0, y: -8 }}
            onPointerDown={() => preloadViewChunk('profile')}
            onMouseEnter={() => preloadViewChunk('profile')}
            onClick={() => onNavigate('profile')}
            className="bg-[#111115] hover:bg-[#16161c] border border-white/5 hover:border-white/15 rounded-2xl p-3.5 flex flex-col gap-3 shadow-lg cursor-pointer transition-colors"
            id="user_authenticated_profile"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {/* الصورة الشخصية */}
                <div className="relative shrink-0">
                  <UserAvatarWithFrame
                    avatarUrl={avatarImg}
                    frame={equipped.frame}
                    aura={equipped.aura}
                    sizeClass="w-14 h-14"
                    imageStyle={equipped.avatar?.imageStyle || ''}
                    backdropClass="bg-black"
                    fallbackBorderClass="ring-2 ring-neutral-800"
                    compact
                  />
                  <div className="absolute -bottom-1 -left-1 z-30 bg-[#FF1744] text-white text-[9px] font-black px-1.5 py-0.5 rounded-full border border-black flex items-center gap-0.5">
                    <Star size={8} className="fill-white" />
                    <span>{currentLevel}</span>
                  </div>
                </div>

                {/* الاسم واللقب */}
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h3 className={`font-bold text-sm truncate ${equipped.title ? equipped.title.color : 'text-white'}`}>
                      {user.displayName || 'أوتاكو مميز'}
                    </h3>
                    {equipped.badge?.icon && (
                      <span
                        title={equipped.badge.name}
                        aria-label={equipped.badge.name}
                        className="inline-flex items-center shrink-0"
                      >
                        {React.createElement(equipped.badge.icon, {
                          size: 13,
                          className: equipped.badge.color || 'text-yellow-400',
                        })}
                      </span>
                    )}
                  </div>
                  {equipped.title ? (
                    <p className={`text-[11px] font-bold truncate ${equipped.title.color || 'text-amber-400'}`}>
                      {cleanTitleName(equipped.title.name)}
                    </p>
                  ) : (
                    <p className="text-[11px] text-neutral-400 truncate">{user.email}</p>
                  )}
                </div>
              </div>

              {/* الكوينز */}
              <div className="shrink-0 bg-yellow-500/10 border border-yellow-500/20 px-2.5 py-1.5 rounded-xl flex items-center gap-1 text-yellow-400">
                <Coins size={13} />
                <span className="text-xs font-black tabular-nums">{userData?.coins || 0}</span>
              </div>
            </div>

            {/* شريط الخبرة المدمج */}
            <div className="flex items-center gap-2.5 pt-2 border-t border-white/5">
              <span className="text-[10px] text-neutral-400 font-medium shrink-0">
                {currentLevel >= MAX_ACCOUNT_LEVEL ? 'المستوى 100 (القمة)' : `المستوى ${currentLevel}`}
              </span>
              <div className="flex-1 h-2 bg-black rounded-full overflow-hidden border border-white/5">
                <div 
                  className="h-full rounded-full bg-gradient-to-r from-[#FF1744] to-rose-500 transition-all duration-500"
                  style={{ width: `${levelProgress}%` }}
                />
              </div>
              <span className="text-[10px] text-neutral-400 font-mono tabular-nums shrink-0">{currentXp}/{xpNeededForNext} XP</span>
            </div>
          </motion.div>
        ) : (
          <motion.div 
            key="logged_out_card"
            initial={{ opacity: 0, y: 8 }} 
            animate={{ opacity: 1, y: 0 }} 
            exit={{ opacity: 0, y: -8 }}
            className="bg-[#111115] border border-white/5 rounded-2xl p-4 flex items-center justify-between gap-3 shadow-lg"
            id="user_anonymous_welcome"
          >
            <div className="flex items-center gap-3 min-w-0">
              <MoreTileEmojiArt id="profile" className="w-11 h-11 shrink-0" />
              <div className="min-w-0">
                <h3 className="text-white font-bold text-sm">حساب الزائر</h3>
                <p className="text-[11px] text-neutral-400 truncate">سجل دخولك لحفظ المفضلة والمشاركة</p>
              </div>
            </div>

            <button
              id="btn_sign_in_more"
              onClick={() => signIn('login')}
              className="shrink-0 min-h-[44px] bg-[#FF1744] hover:bg-red-600 text-white font-bold py-2 px-5 rounded-xl transition cursor-pointer text-xs"
            >
              دخول
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* اختصار سجل المشاهدة والقراءة */}
      <button
        type="button"
        id="btn_more_continue_history"
        onPointerDown={() => preloadViewChunk('history')}
        onMouseEnter={() => preloadViewChunk('history')}
        onClick={() => onNavigate('history')}
        className="w-full min-h-[60px] bg-[#111115] hover:bg-[#16161d] border border-white/10 hover:border-[#FF1744]/40 rounded-2xl px-4 py-3 flex items-center justify-between gap-3 text-right transition-colors active:scale-[0.99] cursor-pointer"
      >
        <div className="flex items-center gap-3 min-w-0">
          <MoreTileEmojiArt id="history" className="w-10 h-10 shrink-0" />
          <div className="min-w-0">
            <h3 className="text-white font-bold text-sm truncate">سجل المشاهدة والقراءة</h3>
            <p className="text-[11px] text-neutral-400 truncate tabular-nums">
              {latestWatchItem
                ? `آخر مشاهدة: ${latestWatchItem.title} · الحلقة ${latestWatchItem.lastEpisode} (${historyTotalCount})`
                : historyTotalCount > 0
                  ? `${historyTotalCount} عناصر محفوظة للاستكمال`
                  : 'استعرض آخر الحلقات والفصول التي شاهدتها'}
            </p>
          </div>
        </div>
        <div className="shrink-0 text-neutral-300 flex items-center gap-1 text-xs font-bold">
          <span>سجل المشاهدة</span>
          <ChevronLeft size={16} />
        </div>
      </button>

      {/* الأقسام والأزرار المدمجة برسومات إيموجي ملونة */}
      <div
        className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start"
        style={display.isBookPosture ? { gap: 'var(--fold-hinge-gap, 24px)' } : undefined}
      >
        {categories.map((cat, catIdx) => {
          const visibleItems = cat.items.filter((item) => {
            const requiresLogin = ['profile', 'profile_appearance', 'games', 'leaderboard', 'store', 'admin', 'tournaments', 'notifications', 'rewards', 'level_perks'].includes(item.id);
            return Boolean(user || !requiresLogin);
          });

          if (visibleItems.length === 0) return null;

          return (
            <div key={catIdx} className="bg-[#111115] border border-white/5 rounded-2xl p-3 space-y-2.5 h-full">
              <h4 className="text-xs font-bold text-neutral-300 px-1 pb-1.5 border-b border-white/[0.06] select-none">
                {cat.title}
              </h4>

              <div
                className={`grid ${
                  display.isCoverScreen
                    ? 'grid-cols-2'
                    : display.isShortLandscape
                    ? 'grid-cols-4'
                    : 'grid-cols-3 sm:grid-cols-4 md:grid-cols-3'
                } gap-2`}
              >
                {visibleItems.map((item) => {
                  const glowColor = TILE_ACCENT_GLOWS[item.id] || '#818cf8';
                  return (
                    <button
                      key={item.id}
                      onPointerDown={() => {
                        if (item.id !== 'app_permissions') preloadViewChunk(item.id);
                      }}
                      onMouseEnter={() => {
                        if (item.id !== 'app_permissions') preloadViewChunk(item.id);
                      }}
                      onClick={() => {
                        if (item.id === 'app_permissions') {
                          window.dispatchEvent(new CustomEvent('open-permissions-modal'));
                        } else {
                          onNavigate(item.id);
                        }
                      }}
                      className="group relative overflow-hidden min-h-[92px] bg-[#161620] hover:bg-[#1e1e2b] border border-white/[0.08] hover:border-white/25 rounded-2xl py-2 px-2 flex flex-col items-center justify-between gap-1 transition-all duration-200 active:scale-95 cursor-pointer"
                      id={`btn_more_menu_${item.id}`}
                    >
                      <div
                        className="absolute inset-x-3 top-2 h-10 rounded-full blur-xl opacity-20 group-hover:opacity-35 pointer-events-none transition-opacity"
                        style={{ backgroundColor: glowColor }}
                        aria-hidden="true"
                      />
                      <div className="flex-1 w-full flex items-center justify-center">
                        <MoreTileEmojiArt id={item.id} />
                      </div>
                      <span className="relative z-10 text-white font-bold text-[11px] sm:text-xs group-hover:text-white transition-colors truncate max-w-full leading-tight">
                        {item.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* زر تسجيل الخروج المختصر */}
      {user && (
        <button 
          onClick={handleLogout}
          className="w-full min-h-[46px] bg-red-500/10 hover:bg-red-500/15 text-[#FF1744] border border-red-500/20 py-2.5 px-4 rounded-xl flex items-center justify-center gap-2 font-bold transition-all text-xs cursor-pointer"
          id="btn_logout_more"
        >
          <LogOut size={15} /> 
          <span>تسجيل الخروج</span>
        </button>
      )}

      {/* توقيع الإصدار الشخصي */}
      <div className="pt-2 pb-1 text-center">
        <button
          type="button"
          onClick={() => onNavigate('legal_about')}
          className="min-h-[44px] px-4 inline-flex items-center justify-center gap-2 text-[11px] font-bold text-neutral-500 hover:text-neutral-300 transition cursor-pointer"
        >
          <span>الإصدار {APP_VERSION}</span>
          <span>·</span>
          <span dir="ltr" className="font-mono tracking-wider text-neutral-400">{APP_SIGNATURE}</span>
        </button>
      </div>
    </div>
  );
}
