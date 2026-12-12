import React, { useState, useEffect } from 'react';
import {
  ChevronRight,
  Bell,
  Trash2,
  MessageSquare,
  Trophy,
  Play,
  Info,
  ShieldAlert,
  CheckCircle,
  Flame,
  Loader2,
  Swords,
  BookOpen,
  Download,
  Gift,
  Tv,
  Settings2,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import {
  notificationsService,
  resolveNotificationTarget,
  AppNotification,
} from '../services/notificationsService';
import { useAuth } from '../contexts/AuthContext';
import { formatArabicDistanceToNow } from '../utils/dateFormatter';
import CutoutHeaderBar from '../components/CutoutHeaderBar';
import ContainedArtwork from '../components/ContainedArtwork';

interface NotificationsViewProps {
  onBack: () => void;
  onNavigate?: (route: string, params?: any) => void;
}

type NotificationCategory = 'all' | 'social' | 'episodes' | 'system';

function getNotifTimestampMs(n: AppNotification): number {
  if (n.createdAt?.toMillis) return n.createdAt.toMillis();
  if (n.createdAt?.toDate) return n.createdAt.toDate().getTime();
  return 0;
}

function buildSortedNotifsList(globals: AppNotification[], userNotifs: AppNotification[]): AppNotification[] {
  const globalsWithFlag = globals.map((n) => ({ ...n, isGlobal: true, read: true }));
  const merged = [...globalsWithFlag, ...userNotifs];
  merged.sort((a, b) => getNotifTimestampMs(b) - getNotifTimestampMs(a));
  return merged;
}

export default function NotificationsView({ onBack, onNavigate }: NotificationsViewProps) {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState<AppNotification[]>(() => {
    const g = notificationsService.peekGlobalNotificationsSync();
    const u = notificationsService.peekUserNotificationsSync(user?.id);
    return buildSortedNotifsList(g, u);
  });
  const [loading, setLoading] = useState<boolean>(() => {
    const g = notificationsService.peekGlobalNotificationsSync();
    const u = notificationsService.peekUserNotificationsSync(user?.id);
    return g.length === 0 && u.length === 0;
  });
  const [activeCategory, setActiveCategory] = useState<NotificationCategory>('all');
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  useEffect(() => {
    loadNotifications();
  }, [user]);

  const loadNotifications = async () => {
    const cachedGlobals = notificationsService.peekGlobalNotificationsSync();
    const cachedUser = notificationsService.peekUserNotificationsSync(user?.id);
    if (cachedGlobals.length === 0 && cachedUser.length === 0 && notifications.length === 0) {
      setLoading(true);
    }

    try {
      const [globals, userNotifs] = await Promise.all([
        notificationsService.getGlobalNotifications(),
        user ? notificationsService.getUserNotifications(user.id) : Promise.resolve([]),
      ]);
      setNotifications(buildSortedNotifsList(globals, userNotifs));
    } catch (e) {
      console.error('Error loading notifications', e);
    } finally {
      setLoading(false);
    }
  };

  const handleMarkAsRead = async (n: AppNotification) => {
    if (!user || n.read || (n as any).isGlobal) return;
    try {
      await notificationsService.markAsRead(user.id, n.id);
      setNotifications((prev) =>
        prev.map((item) => (item.id === n.id ? { ...item, read: true } : item))
      );
    } catch (err) {
      console.error(err);
    }
  };

  const handleMarkAllAsRead = async () => {
    if (!user) return;
    try {
      const unreadUserNotifs = notifications.filter((n) => !n.read && !(n as any).isGlobal);
      const promises = unreadUserNotifs.map((n) => notificationsService.markAsRead(user.id, n.id));
      await Promise.all(promises);

      setNotifications((prev) =>
        prev.map((n) => (!(n as any).isGlobal ? { ...n, read: true } : n))
      );
    } catch (e) {
      console.error(e);
    }
  };

  const handleClearAll = async () => {
    if (!user) return;
    try {
      await notificationsService.clearAllUserNotifications(user.id);
      setNotifications((prev) => prev.filter((n) => (n as any).isGlobal));
      setConfirmClearAll(false);
    } catch (err) {
      console.error(err);
    }
  };

  const handleNotificationClick = async (n: AppNotification) => {
    if (user && !n.read && !(n as any).isGlobal) {
      await handleMarkAsRead(n);
    }

    const target = resolveNotificationTarget(n.linkTo, n.metadata);
    if (!target) return;
    onNavigate?.(target.route, target.params);
  };

  const getIcon = (type: string, titleText: string) => {
    const isLike = titleText?.includes('إعجاب') || titleText?.includes('عجب');
    if (isLike && type === 'social') {
      return <Flame size={16} className="text-orange-500" />;
    }
    switch (type) {
      case 'tournament':
        return <Trophy size={15} className="text-amber-400" />;
      case 'episode':
        return <Play size={15} className="text-[#FF1744] fill-current" />;
      case 'anime':
        return <Tv size={15} className="text-rose-400" />;
      case 'manga':
        return <BookOpen size={15} className="text-purple-400" />;
      case 'download':
        return <Download size={15} className="text-emerald-400" />;
      case 'reward':
        return <Gift size={15} className="text-amber-400" />;
      case 'social':
        return <MessageSquare size={15} className="text-emerald-400" />;
      case 'system':
        return <ShieldAlert size={15} className="text-sky-400" />;
      default:
        return <Info size={15} className="text-zinc-400" />;
    }
  };

  const unreadCount = notifications.filter((n) => !n.read && !(n as any).isGlobal).length;

  const isEpisodeOrManga = (n: AppNotification) =>
    n.type === 'episode' || n.type === 'anime' || n.type === 'manga';

  const isSystemType = (n: AppNotification) =>
    n.type === 'system' ||
    n.type === 'tournament' ||
    n.type === 'reward' ||
    n.type === 'download' ||
    Boolean((n as any).isGlobal);

  const filteredNotifications = notifications.filter((n) => {
    if (activeCategory === 'all') return true;
    if (activeCategory === 'social') return n.type === 'social';
    if (activeCategory === 'episodes') return isEpisodeOrManga(n);
    if (activeCategory === 'system') return isSystemType(n);
    return true;
  });

  const getCategoryCount = (cat: NotificationCategory) => {
    if (cat === 'all') return notifications.length;
    if (cat === 'social') return notifications.filter((n) => n.type === 'social').length;
    if (cat === 'episodes') return notifications.filter(isEpisodeOrManga).length;
    if (cat === 'system') return notifications.filter(isSystemType).length;
    return 0;
  };

  return (
    <div
      className="min-h-screen bg-black pb-20 font-sans text-right select-none"
      dir="rtl"
    >
      <CutoutHeaderBar
        className="sticky top-0 z-30 bg-black/95 backdrop-blur-md border-b border-white/10 mb-4"
        innerMaxWidthClass="max-w-4xl mx-auto"
        cutoutOptions={{ minLeftZonePx: 94, minRightZonePx: 112, compactMinLeftPx: 76, compactMinRightPx: 92 }}
        leftContent={
          <div className="flex items-center gap-1.5">
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('account_settings', { focusSection: 'notifications' })}
                title="إعدادات الإشعارات"
                className="w-9 h-9 bg-zinc-900 hover:bg-zinc-800 border border-white/10 rounded-xl text-zinc-300 hover:text-white transition flex items-center justify-center cursor-pointer active:scale-95 shrink-0"
              >
                <Settings2 size={16} />
              </button>
            )}
            {user && notifications.length > 0 && (
              <>
                {unreadCount > 0 && (
                  <button
                    onClick={handleMarkAllAsRead}
                    title="قراءة الكل"
                    className="bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-[11px] sm:text-xs font-bold text-zinc-200 hover:text-white transition py-2 px-2.5 sm:px-3.5 rounded-xl flex items-center gap-1 active:scale-95 cursor-pointer whitespace-nowrap"
                  >
                    <CheckCircle size={13} className="text-emerald-400 shrink-0" />
                    <span>قراءة الكل</span>
                  </button>
                )}
                {notifications.some((n) => !(n as any).isGlobal) && !confirmClearAll && (
                  <button
                    onClick={() => setConfirmClearAll(true)}
                    title="مسح الكل"
                    className="text-[11px] sm:text-xs font-bold text-zinc-400 hover:text-red-400 transition px-2 py-2 rounded-xl hover:bg-zinc-900 cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 size={14} className="sm:hidden" />
                    <span className="hidden sm:inline">مسح الكل</span>
                  </button>
                )}
                {confirmClearAll && (
                  <div className="flex items-center gap-1 bg-zinc-900 border border-red-500/30 rounded-xl p-1">
                    <button
                      onClick={handleClearAll}
                      className="px-2 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-white text-[11px] font-bold cursor-pointer"
                    >
                      حذف
                    </button>
                    <button
                      onClick={() => setConfirmClearAll(false)}
                      className="px-1.5 py-1 rounded-lg text-zinc-400 hover:text-white text-[11px] font-bold cursor-pointer"
                    >
                      إلغاء
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        }
        rightContent={
          <div className="flex items-center gap-2 min-w-0">
            <button
              onClick={onBack}
              className="w-10 h-10 bg-zinc-900/90 hover:bg-zinc-800 border border-white/10 rounded-xl text-zinc-300 hover:text-white transition flex items-center justify-center cursor-pointer active:scale-95 shrink-0"
              aria-label="الرجوع"
            >
              <ChevronRight size={20} />
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="text-white font-black text-base sm:text-lg tracking-tight truncate">الإشعارات</h1>
              {unreadCount > 0 && (
                <span className="hidden sm:inline text-xs font-mono tabular-nums text-zinc-400 shrink-0">
                  · {unreadCount} غير مقروء
                </span>
              )}
            </div>
          </div>
        }
      />

      <div className="max-w-4xl mx-auto px-4">
        {/* Segmented Category Filter Controls */}
        <div className="flex items-center gap-1.5 p-1 bg-zinc-950 border border-white/10 rounded-xl mb-5 overflow-x-auto hide-scrollbar">
          {[
            { id: 'all', label: 'الكل', count: getCategoryCount('all') },
            { id: 'social', label: 'التفاعلات', count: getCategoryCount('social') },
            { id: 'episodes', label: 'الحلقات والفصول', count: getCategoryCount('episodes') },
            { id: 'system', label: 'النظام', count: getCategoryCount('system') }
          ].map((tab) => {
            const isSelected = activeCategory === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveCategory(tab.id as NotificationCategory)}
                className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold shrink-0 transition flex items-center justify-center gap-1.5 cursor-pointer ${
                  isSelected
                    ? 'bg-zinc-800 text-white shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <span>{tab.label}</span>
                {tab.count > 0 && (
                  <span
                    className={`text-[11px] font-mono tabular-nums ${
                      isSelected ? 'text-zinc-300' : 'text-zinc-500'
                    }`}
                  >
                    ({tab.count})
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Notifications List */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="animate-spin text-zinc-400" size={22} />
          </div>
        ) : filteredNotifications.length === 0 ? (
          <div className="py-20 text-center flex flex-col items-center justify-center border border-white/5 rounded-2xl bg-zinc-950/40">
            <div className="w-12 h-12 rounded-2xl bg-zinc-900/80 border border-white/10 flex items-center justify-center text-zinc-500 mb-3">
              <Bell size={20} />
            </div>
            <p className="text-sm font-bold text-zinc-400">لا توجد إشعارات</p>
          </div>
        ) : (
          <div className="space-y-2.5">
            <AnimatePresence mode="popLayout" initial={false}>
              {filteredNotifications.map((n, idx) => {
                const isGlobal = (n as any).isGlobal;
                const isUnread = !n.read && !isGlobal;
                const notifKey = `${isGlobal ? 'global' : 'user'}-${n.id || idx}-${idx}`;

                return (
                  <motion.div
                    key={notifKey}
                    layoutId={`notif-${notifKey}`}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, x: -20 }}
                    transition={{ duration: 0.18 }}
                    onClick={() => handleNotificationClick(n)}
                    className={`relative p-4 rounded-2xl border transition-all cursor-pointer flex items-start gap-3.5 group overflow-hidden ${
                      isUnread
                        ? 'bg-[#131122] border-purple-400/55 shadow-[0_0_24px_-6px_rgba(168,85,247,0.45)] hover:border-purple-400/80'
                        : 'bg-zinc-950/65 border-white/[0.06] opacity-75 hover:opacity-95 hover:bg-zinc-900/55'
                    }`}
                  >
                    {isUnread && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-y-2 right-0 w-1 rounded-l-full bg-gradient-to-b from-rose-500 via-purple-400 to-fuchsia-500 shadow-[0_0_10px_rgba(168,85,247,0.9)]"
                      />
                    )}

                    {/* Thumbnail or Icon */}
                    <div
                      className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 overflow-hidden border ${
                        isUnread
                          ? 'bg-zinc-900 border-purple-400/40 shadow-[0_0_12px_rgba(168,85,247,0.28)]'
                          : 'bg-zinc-900/80 border-white/10'
                      }`}
                    >
                      {n.imageUrl ? (
                        <ContainedArtwork
                          src={n.imageUrl}
                          alt=""
                          className="w-full h-full"
                        />
                      ) : (
                        getIcon(n.type, n.title)
                      )}
                    </div>

                    {/* Full Unclamped Text Content */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <h4
                          className={`text-sm leading-snug ${
                            isGlobal
                              ? 'font-bold text-amber-400'
                              : isUnread
                              ? 'font-black text-white'
                              : 'font-semibold text-zinc-300'
                          }`}
                        >
                          {n.title}
                        </h4>

                        {/* Quiet inline metadata */}
                        <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 shrink-0 font-mono tabular-nums pt-0.5">
                          {isGlobal && <span className="text-amber-400/90 font-sans">إعلان</span>}
                          {!isGlobal && isUnread && (
                            <span className="inline-block w-2 h-2 rounded-full bg-purple-400 shadow-[0_0_8px_rgba(192,132,252,0.95)]" aria-label="غير مقروء" />
                          )}
                          <span className="font-sans">{formatArabicDistanceToNow(n.createdAt)}</span>
                        </div>
                      </div>

                      {n.body && (
                        <p
                          className={`text-xs leading-relaxed mt-1.5 whitespace-pre-line break-words ${
                            isUnread ? 'text-zinc-200' : 'text-zinc-400'
                          }`}
                        >
                          {n.body}
                        </p>
                      )}

                      {n.linkTo?.startsWith('arena_room:') && (
                        <div className="mt-2.5">
                          <span className="inline-flex items-center gap-1.5 bg-[#FF1744] hover:bg-rose-600 text-white text-xs font-bold px-3 py-1.5 rounded-lg transition">
                            <Swords size={13} />
                            <span>دخول الحلبة (#{n.linkTo.split(':')[1]})</span>
                          </span>
                        </div>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        )}
      </div>
    </div>
  );
}
