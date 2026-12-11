import React, { useState, useEffect, useMemo } from 'react';
import {
  UserCircle,
  Shield,
  LogOut,
  ChevronLeft,
  Star,
  Coins,
  LayoutGrid,
  History,
} from 'lucide-react';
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
import { preloadViewChunk } from '../utils/viewPreloader';

interface MoreViewProps {
  onNavigate: (view: string, props?: any) => void;
}

const TILE_PALETTES: Record<string, { bg: string; glow: string; primary: string; secondary: string }> = {
  profile: { bg: 'from-sky-950/90 via-sky-900/40 to-indigo-950/90', glow: '#38bdf8', primary: '#7dd3fc', secondary: '#0284c7' },
  history: { bg: 'from-amber-950/90 via-orange-900/40 to-stone-950/90', glow: '#f59e0b', primary: '#fcd34d', secondary: '#d97706' },
  account_settings: { bg: 'from-emerald-950/90 via-teal-900/40 to-slate-950/90', glow: '#34d399', primary: '#6ee7b7', secondary: '#059669' },
  profile_appearance: { bg: 'from-pink-950/90 via-fuchsia-900/40 to-purple-950/90', glow: '#f472b6', primary: '#f9a8d4', secondary: '#db2777' },
  favorites: { bg: 'from-rose-950/90 via-red-900/40 to-pink-950/90', glow: '#fb7185', primary: '#fda4af', secondary: '#e11d48' },
  downloads: { bg: 'from-violet-950/90 via-purple-900/40 to-indigo-950/90', glow: '#a78bfa', primary: '#c4b5fd', secondary: '#7c3aed' },
  notifications: { bg: 'from-indigo-950/90 via-blue-900/40 to-slate-950/90', glow: '#818cf8', primary: '#a5b4fc', secondary: '#4f46e5' },
  rewards: { bg: 'from-yellow-950/90 via-amber-900/40 to-orange-950/90', glow: '#facc15', primary: '#fde047', secondary: '#ca8a04' },
  level_perks: { bg: 'from-amber-950/90 via-yellow-900/40 to-rose-950/90', glow: '#fbbf24', primary: '#fde68a', secondary: '#d97706' },
  manga_hub: { bg: 'from-orange-950/90 via-amber-900/40 to-red-950/90', glow: '#fb923c', primary: '#fdba74', secondary: '#ea580c' },
  characters: { bg: 'from-fuchsia-950/90 via-purple-900/40 to-indigo-950/90', glow: '#e879f9', primary: '#f5d0fe', secondary: '#a855f7' },
  ai_chat: { bg: 'from-rose-950/90 via-fuchsia-900/40 to-slate-950/90', glow: '#f43f5e', primary: '#fda4af', secondary: '#be123c' },
  games: { bg: 'from-purple-950/90 via-violet-900/40 to-fuchsia-950/90', glow: '#c084fc', primary: '#d8b4fe', secondary: '#9333ea' },
  store: { bg: 'from-orange-950/90 via-rose-900/40 to-amber-950/90', glow: '#fb923c', primary: '#fed7aa', secondary: '#c2410c' },
  schedule: { bg: 'from-teal-950/90 via-emerald-900/40 to-cyan-950/90', glow: '#2dd4bf', primary: '#99f6e4', secondary: '#0d9488' },
  top_anime: { bg: 'from-amber-950/90 via-yellow-900/40 to-purple-950/90', glow: '#fbbf24', primary: '#fef08a', secondary: '#b45309' },
  anime_movies: { bg: 'from-red-950/90 via-rose-900/40 to-slate-950/90', glow: '#f87171', primary: '#fecaca', secondary: '#dc2626' },
  dubbed_anime: { bg: 'from-emerald-950/90 via-cyan-900/40 to-slate-950/90', glow: '#34d399', primary: '#a7f3d0', secondary: '#047857' },
  ad_support: { bg: 'from-amber-950/90 via-rose-900/40 to-purple-950/90', glow: '#f59e0b', primary: '#fde68a', secondary: '#d97706' },
  support_help: { bg: 'from-red-950/90 via-rose-900/40 to-zinc-950/90', glow: '#ff1744', primary: '#fda4af', secondary: '#be123c' },
  legal_about: { bg: 'from-purple-950/90 via-indigo-900/40 to-slate-950/90', glow: '#a855f7', primary: '#e9d5ff', secondary: '#7e22ce' },
  app_permissions: { bg: 'from-emerald-950/90 via-green-900/40 to-slate-950/90', glow: '#10b981', primary: '#a7f3d0', secondary: '#047857' },
  diagnostics: { bg: 'from-amber-950/90 via-orange-900/40 to-zinc-950/90', glow: '#f59e0b', primary: '#fde68a', secondary: '#b45309' },
  admin: { bg: 'from-red-950/90 via-rose-950/60 to-black', glow: '#ef4444', primary: '#fca5a5', secondary: '#991b1b' },
};

function TileArtPiece({ id }: { id: string }) {
  const palette = TILE_PALETTES[id] || TILE_PALETTES.legal_about;
  const artClass = 'w-12 h-12 sm:w-13 sm:h-13 relative z-10 drop-shadow-[0_4px_10px_rgba(0,0,0,0.45)] group-hover:scale-110 transition-transform duration-200';

  switch (id) {
    case 'profile':
      return (
        <svg viewBox="0 0 48 48" className={artClass}>
          <circle cx="24" cy="24" r="19" fill="none" stroke={palette.secondary} strokeWidth="1.6" strokeDasharray="4 3" opacity="0.75" />
          <circle cx="24" cy="18" r="6.5" fill={palette.primary} opacity="0.94" />
          <path d="M12 37c2.4-6.2 7.2-9 12-9s9.6 2.8 12 9" fill={palette.secondary} opacity="0.9" />
          <circle cx="35" cy="13" r="2.2" fill="#fff" opacity="0.9" />
        </svg>
      );
    case 'history':
      return (
        <svg viewBox="0 0 48 48" className={artClass}>
          <circle cx="24" cy="24" r="17" fill={palette.secondary} opacity="0.22" />
          <path d="M11 22a13 13 0 1 1 3 10" fill="none" stroke={palette.primary} strokeWidth="3" strokeLinecap="round" />
          <path d="M9 17l2 6 6-1.5" fill="none" stroke={palette.primary} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M24 15v9l6 3.5" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      );
    case 'account_settings':
      return (
        <svg viewBox="0 0 48 48" className={artClass}>
          <polygon points="24,6 39,15 39,33 24,42 9,33 9,15" fill={palette.secondary} opacity="0.3" stroke={palette.primary} strokeWidth="1.9" />
          <circle cx="24" cy="24" r="7" fill="none" stroke="#fff" strokeWidth="2.6" opacity="0.95" />
          <circle cx="24" cy="24" r="2.6" fill={palette.primary} />
          <path d="M24 11v4M24 33v4M13 17.5l3.5 2M31.5 28.5l3.5 2M35 17.5l-3.5 2M16.5 28.5l-3.5 2" stroke={palette.primary} strokeWidth="2.1" strokeLinecap="round" />
        </svg>
      );
    case 'profile_appearance':
      return (
        <svg viewBox="0 0 48 48" className={artClass}>
          <circle cx="19" cy="20" r="10.5" fill={palette.secondary} opacity="0.6" />
          <circle cx="29" cy="22" r="9.5" fill={palette.primary} opacity="0.5" />
          <path d="M14 34c5-7 13-13 21-16-2 8-8 16-16 20l-5-4z" fill="#fff" opacity="0.92" />
          <circle cx="34" cy="12" r="2.6" fill={palette.primary} />
        </svg>
      );
    case 'favorites':
      return (
        <svg viewBox="0 0 48 48" className={artClass}>
          <circle cx="24" cy="24" r="18" fill={palette.secondary} opacity="0.22" />
          <path d="M24 38s-12-7.5-12-16.2C12 16.8 16 13 20.5 13c2.2 0 3.5 1.3 3.5 2.4 0-1.1 1.3-2.4 3.5-2.4C32 13 36 16.8 36 21.8 36 30.5 24 38 24 38z" fill={palette.primary} />
          <path d="M18 18.5c-1.5 1-2.5 2.6-2.5 4.2" fill="none" stroke="#fff" strokeWidth="2.1" strokeLinecap="round" opacity="0.85" />
        </svg>
      );
    case 'downloads':
      return (
        <svg viewBox="0 0 48 48" className={artClass}>
          <rect x="9" y="29" width="30" height="9" rx="4" fill={palette.secondary} opacity="0.72" />
          <path d="M24 9v17m0 0l-6.5-6.5M24 26l6.5-6.5" fill="none" stroke={palette.primary} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="33" cy="33.5" r="1.8" fill="#fff" />
        </svg>
      );
    case 'notifications':
      return (
        <svg viewBox="0 0 48 48" className={artClass}>
          <path d="M14 29c0-7 3.5-14 10-14s10 7 10 14l3 4H11l3-4z" fill={palette.primary} opacity="0.92" />
          <circle cx="24" cy="36" r="3.2" fill={palette.secondary} />
          <circle cx="35" cy="13" r="4.2" fill="#ff1744" stroke="#09090f" strokeWidth="1.6" />
        </svg>
      );
    case 'rewards':
      return (
        <svg viewBox="0 0 48 48" className={artClass}>
          <rect x="11" y="21" width="26" height="17" rx="3.5" fill={palette.secondary} opacity="0.88" />
          <rect x="9" y="16" width="30" height="7" rx="2.5" fill={palette.primary} />
          <rect x="21.5" y="16" width="5" height="22" fill="#fff" opacity="0.78" />
          <path d="M24 16c-4.5 0-7-3-5.2-5.4 1.6-2 4.6.4 5.2 5.4zm0 0c4.5 0 7-3 5.2-5.4-1.6-2-4.6.4-5.2 5.4z" fill="#fde047" />
        </svg>
      );
    case 'level_perks':
      return (
        <svg viewBox="0 0 48 48" className={artClass}>
          <polygon points="24,7 39,19 24,41 9,19" fill={palette.secondary} opacity="0.34" stroke={palette.primary} strokeWidth="1.9" />
          <path d="M26 10l-9 15h8l-2 13 10-16h-8l1-12z" fill={palette.primary} />
        </svg>
      );
    case 'manga_hub':
      return (
        <svg viewBox="0 0 48 48" className={artClass}>
          <path d="M9 13c5-2 11-1 15 2v22c-4-3-10-4-15-2V13z" fill={palette.secondary} opacity="0.88" />
          <path d="M39 13c-5-2-11-1-15 2v22c4-3 10-4 15-2V13z" fill={palette.primary} opacity="0.94" />
          <path d="M13 19l7 1M13 25l7 1M28 20l7-1M28 26l7-1" stroke="#18121e" strokeWidth="1.8" strokeLinecap="round" opacity="0.6" />
        </svg>
      );
    case 'characters':
      return (
        <svg viewBox="0 0 48 48" className={artClass}>
          <circle cx="24" cy="24" r="18" fill={palette.secondary} opacity="0.22" />
          <circle cx="24" cy="17" r="6" fill={palette.primary} />
          <path d="M14 36c2-5.5 6-8 10-8s8 2.5 10 8" fill={palette.secondary} opacity="0.92" />
          <polygon points="36,9 37.6,12.5 41.2,13 38.6,15.5 39.2,19 36,17.2 32.8,19 33.4,15.5 30.8,13 34.4,12.5" fill="#fde047" />
        </svg>
      );
    case 'ai_chat':
      return (
        <svg viewBox="0 0 48 48" className={artClass}>
          <rect x="10" y="12" width="28" height="22" rx="8" fill={palette.secondary} opacity="0.88" />
          <circle cx="19" cy="23" r="3" fill="#fff" />
          <circle cx="29" cy="23" r="3" fill="#fff" />
          <path d="M24 6v6" stroke={palette.primary} strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="24" cy="6" r="2.5" fill={palette.primary} />
          <path d="M18 29c2 1.8 10 1.8 12 0" fill="none" stroke={palette.primary} strokeWidth="2.1" strokeLinecap="round" />
        </svg>
      );
    case 'games':
      return (
        <svg viewBox="0 0 48 48" className={artClass}>
          <circle cx="24" cy="24" r="17" fill="none" stroke={palette.primary} strokeWidth="1.5" strokeDasharray="3 3" opacity="0.7" />
          <path d="M12 36L35 13M36 36L13 13" stroke={palette.primary} strokeWidth="3.3" strokeLinecap="round" />
          <path d="M30 11l7 2-2 7M18 11l-7 2 2 7" fill="none" stroke="#fff" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'store':
      return (
        <svg viewBox="0 0 48 48" className={artClass}>
          <path d="M12 18h24l-2.5 19h-19L12 18z" fill={palette.secondary} opacity="0.9" />
          <path d="M18 18v-3a6 6 0 0 1 12 0v3" fill="none" stroke={palette.primary} strokeWidth="2.8" strokeLinecap="round" />
          <polygon points="24,22 26.5,27 31,27.5 27.5,30.5 28.5,35 24,32.5 19.5,35 20.5,30.5 17,27.5 21.5,27" fill="#fde047" />
        </svg>
      );
    case 'schedule':
      return (
        <svg viewBox="0 0 48 48" className={artClass}>
          <rect x="9" y="13" width="30" height="26" rx="5" fill={palette.secondary} opacity="0.76" />
          <rect x="9" y="13" width="30" height="8" rx="4" fill={palette.primary} />
          <circle cx="17" cy="28" r="2.2" fill="#fff" />
          <circle cx="24" cy="28" r="2.2" fill="#fff" />
          <circle cx="31" cy="28" r="2.2" fill={palette.primary} />
          <path d="M17 9v6M31 9v6" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      );
    case 'top_anime':
      return (
        <svg viewBox="0 0 48 48" className={artClass}>
          <circle cx="24" cy="24" r="17" fill={palette.secondary} opacity="0.24" />
          <path d="M10 32l3-15 11 7 11-7 3 15H10z" fill={palette.primary} />
          <circle cx="13" cy="14" r="2.2" fill="#fff" />
          <circle cx="24" cy="11" r="2.8" fill="#fde047" />
          <circle cx="35" cy="14" r="2.2" fill="#fff" />
        </svg>
      );
    case 'anime_movies':
      return (
        <svg viewBox="0 0 48 48" className={artClass}>
          <rect x="9" y="13" width="30" height="22" rx="4" fill={palette.secondary} opacity="0.86" />
          <polygon points="21,19 31,24 21,29" fill="#fff" />
          <path d="M13 16v3M20 16v3M28 16v3M35 16v3M13 29v3M20 29v3M28 29v3M35 29v3" stroke={palette.primary} strokeWidth="2.1" strokeLinecap="round" />
        </svg>
      );
    case 'dubbed_anime':
      return (
        <svg viewBox="0 0 48 48" className={artClass}>
          <rect x="19" y="10" width="10" height="17" rx="5" fill={palette.primary} />
          <path d="M13 23a11 11 0 0 0 22 0M24 34v5M18 39h12" fill="none" stroke={palette.secondary} strokeWidth="2.9" strokeLinecap="round" />
          <path d="M36 16c2 2 2 6 0 8M12 16c-2 2-2 6 0 8" fill="none" stroke="#fff" strokeWidth="1.9" strokeLinecap="round" opacity="0.75" />
        </svg>
      );
    case 'ad_support':
      return (
        <svg viewBox="0 0 48 48" className={artClass}>
          <circle cx="24" cy="24" r="16" fill={palette.secondary} opacity="0.28" />
          <path d="M15 26c0-5 4-9 9-9s9 4 9 9c0 5.5-9 11-9 11s-9-5.5-9-11z" fill={palette.primary} />
          <path d="M24 10l2 4 4 1-3 3 .5 4-3.5-2-3.5 2 .5-4-3-3 4-1z" fill="#fde047" />
        </svg>
      );
    case 'support_help':
      return (
        <svg viewBox="0 0 48 48" className={artClass}>
          <circle cx="24" cy="24" r="15" fill={palette.secondary} opacity="0.34" stroke={palette.primary} strokeWidth="2.1" />
          <path d="M19.5 18.5a4.7 4.7 0 0 1 9 1.7c0 3.1-4.5 3.8-4.5 6.8" fill="none" stroke="#fff" strokeWidth="2.9" strokeLinecap="round" />
          <circle cx="24" cy="32.5" r="2.1" fill={palette.primary} />
        </svg>
      );
    case 'legal_about':
      return (
        <svg viewBox="0 0 48 48" className={artClass}>
          <polygon points="24,8 40,24 24,40 8,24" fill={palette.secondary} opacity="0.38" stroke={palette.primary} strokeWidth="1.9" />
          <circle cx="24" cy="17" r="2.2" fill="#fff" />
          <path d="M24 22v10" stroke="#fff" strokeWidth="3.1" strokeLinecap="round" />
        </svg>
      );
    case 'app_permissions':
      return (
        <svg viewBox="0 0 48 48" className={artClass}>
          <path d="M24 9l13 5v9c0 8.5-5.5 14-13 17-7.5-3-13-8.5-13-17v-9l13-5z" fill={palette.secondary} opacity="0.76" />
          <path d="M18.5 24l4 4 7.5-8" fill="none" stroke="#fff" strokeWidth="2.9" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'diagnostics':
      return (
        <svg viewBox="0 0 48 48" className={artClass}>
          <rect x="9" y="11" width="30" height="26" rx="5" fill={palette.secondary} opacity="0.3" stroke={palette.primary} strokeWidth="1.7" />
          <path d="M12 26h5l3.5-8 5 13 3.5-7H36" fill="none" stroke={palette.primary} strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'admin':
    default:
      return (
        <svg viewBox="0 0 48 48" className={artClass}>
          <path d="M24 8l14 6v10c0 9-6 14.5-14 17-8-2.5-14-8-14-17V14l14-6z" fill={palette.secondary} opacity="0.9" />
          <polygon points="24,15 26.8,21 33,21.8 28.5,26 29.5,32 24,29 18.5,32 19.5,26 15,21.8 21.2,21" fill="#fff" />
        </svg>
      );
  }
}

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
        cutoutOptions={{ minLeftZonePx: 36, minRightZonePx: 88, compactMinLeftPx: 30, compactMinRightPx: 74 }}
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
              <div className="w-11 h-11 rounded-xl bg-[#FF1744]/10 border border-[#FF1744]/20 flex items-center justify-center text-[#FF1744] shrink-0">
                <UserCircle size={24} />
              </div>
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
          <div className="w-11 h-11 rounded-xl bg-[#FF1744]/10 border border-[#FF1744]/20 flex items-center justify-center text-[#FF1744] shrink-0">
            <History size={20} />
          </div>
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

      {/* الأقسام والأزرار المدمجة بقطع رسومية فنية */}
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
              <h4 className="text-xs font-bold text-neutral-400 flex items-center gap-1.5 px-1 select-none">
                <span className="w-1 h-3 bg-[#FF1744] rounded-full" />
                <span>{cat.title}</span>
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
                  const tilePalette = TILE_PALETTES[item.id] || TILE_PALETTES.legal_about;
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
                      className={`group relative overflow-hidden min-h-[88px] bg-gradient-to-br ${tilePalette.bg} border border-white/10 hover:border-[#FF1744]/50 rounded-2xl py-2 px-2 flex flex-col items-center justify-between gap-1 transition-all active:scale-95 cursor-pointer`}
                      id={`btn_more_menu_${item.id}`}
                    >
                      <div
                        className="absolute -top-4 -right-4 w-14 h-14 rounded-full blur-xl opacity-25 pointer-events-none"
                        style={{ backgroundColor: tilePalette.glow }}
                        aria-hidden="true"
                      />
                      <div className="flex-1 w-full flex items-center justify-center pt-0.5">
                        <TileArtPiece id={item.id} />
                      </div>
                      <span className="relative z-10 text-white font-bold text-[11px] sm:text-xs group-hover:text-[#FF1744] transition-colors truncate max-w-full leading-tight">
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
    </div>
  );
}
