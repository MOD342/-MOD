import React, { useState, useEffect, useCallback } from 'react';
import {
  ChevronRight,
  Bell,
  BellRing,
  Trash2,
  Check,
  MessageSquare,
  Trophy,
  Play,
  Info,
  ShieldAlert,
  CheckCircle,
  Flame,
  Loader2,
  ChevronDown,
  ChevronUp,
  Swords,
  BookOpen,
  Download,
  Gift,
  Tv,
  Settings2,
  ExternalLink,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import {
  notificationsService,
  resolveNotificationTarget,
  AppNotification,
} from '../services/notificationsService';
import { useAuth } from '../contexts/AuthContext';
import { formatArabicDistanceToNow } from '../utils/dateFormatter';
import CutoutHeaderBar from '../components/CutoutHeaderBar';
import {
  checkSystemPermissionsStatus,
  requestSystemNotificationsPermission,
  openSystemAppSettings,
  sendTestSystemNotification,
  getBackgroundNotificationSupportInfo,
  type BackgroundNotificationSupportInfo,
  type UnifiedPermissionStatus,
} from '../utils/systemPermissions';
import {
  getNotificationPreferences,
  setNotificationPreferences,
  NOTIFICATION_PREFS_CHANGED_EVENT,
  type NotificationPreferences,
} from '../utils/appPreferences';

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
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const [osPermStatus, setOsPermStatus] = useState<UnifiedPermissionStatus>('default');
  const [bgInfo, setBgInfo] = useState<BackgroundNotificationSupportInfo | null>(null);
  const [notifPrefs, setNotifPrefs] = useState<NotificationPreferences>(() =>
    getNotificationPreferences(),
  );
  const [systemActionBusy, setSystemActionBusy] = useState(false);
  const [systemNotice, setSystemNotice] = useState<{
    tone: 'ok' | 'warn';
    text: string;
  } | null>(null);

  const syncSystemStatus = useCallback(async () => {
    const [summary, bg] = await Promise.all([
      checkSystemPermissionsStatus(),
      getBackgroundNotificationSupportInfo(),
    ]);
    setOsPermStatus(summary.notifications);
    setBgInfo(bg);
    setNotifPrefs(getNotificationPreferences());
  }, []);

  useEffect(() => {
    void syncSystemStatus();

    const handlePrefsChanged = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (detail) setNotifPrefs(detail);
      else setNotifPrefs(getNotificationPreferences());
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void syncSystemStatus();
      }
    };

    window.addEventListener(NOTIFICATION_PREFS_CHANGED_EVENT, handlePrefsChanged);
    window.addEventListener('focus', handleVisibility);
    document.addEventListener('visibilitychange', handleVisibility);

    let removed = false;
    let resumeHandle: { remove: () => Promise<void> } | null = null;
    if (Capacitor.isNativePlatform()) {
      CapacitorApp.addListener('resume', () => {
        void syncSystemStatus();
      })
        .then((h) => {
          if (removed) h.remove().catch(() => {});
          else resumeHandle = h;
        })
        .catch(() => {});
    }

    return () => {
      removed = true;
      window.removeEventListener(NOTIFICATION_PREFS_CHANGED_EVENT, handlePrefsChanged);
      window.removeEventListener('focus', handleVisibility);
      document.removeEventListener('visibilitychange', handleVisibility);
      resumeHandle?.remove().catch(() => {});
    };
  }, [syncSystemStatus]);

  const toggleExpand = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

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

  const handleEnableSystemNotifications = async () => {
    if (systemActionBusy) return;
    setSystemActionBusy(true);
    setSystemNotice(null);
    try {
      const nextStatus = await requestSystemNotificationsPermission();
      setOsPermStatus(nextStatus);
      if (nextStatus === 'granted') {
        const updated = setNotificationPreferences({ systemEnabled: true });
        setNotifPrefs(updated);
        setSystemNotice({
          tone: 'ok',
          text: 'تم تفعيل إشعارات النظام بنجاح! ستصلك التنبيهات حتى خارج التطبيق.',
        });
      } else if (nextStatus === 'denied') {
        setSystemNotice({
          tone: 'warn',
          text: Capacitor.isNativePlatform()
            ? 'الإذن مرفوض في إعدادات الجهاز؛ اضغط "فتح إعدادات النظام" لتفعيله.'
            : 'الإذن محظور في المتصفح؛ فعّل الإشعارات من إعدادات الموقع بجانب شريط العنوان.',
        });
      }
    } finally {
      setSystemActionBusy(false);
    }
  };

  const handleTestSystemNotification = async () => {
    if (systemActionBusy) return;
    setSystemActionBusy(true);
    setSystemNotice(null);
    try {
      const res = await sendTestSystemNotification();
      setOsPermStatus(res.status);
      setSystemNotice({
        tone: res.ok ? 'ok' : 'warn',
        text: res.message,
      });
    } finally {
      setSystemActionBusy(false);
    }
  };

  const handleOpenOsSettings = () => {
    const opened = openSystemAppSettings('notifications');
    setSystemNotice({
      tone: opened ? 'ok' : 'warn',
      text: opened
        ? 'تم فتح إعدادات إشعارات التطبيق بالنظام؛ عد بعد التفعيل.'
        : 'افتح إعدادات المتصفح أو الهاتف لتفعيل إذن الإشعارات لهذا التطبيق.',
    });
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

  const handleDeleteNotification = async (e: React.MouseEvent, n: AppNotification) => {
    e.stopPropagation();
    if (!user || (n as any).isGlobal) return;
    try {
      await notificationsService.deleteUserNotification(user.id, n.id);
      setNotifications((prev) => prev.filter((item) => item.id !== n.id));
    } catch (err) {
      console.error(err);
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
        {/* System Notifications Quick Control Bar */}
        <div className="mb-4 rounded-2xl border border-white/10 bg-zinc-950/80 p-3.5 sm:p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                  osPermStatus === 'granted' && notifPrefs.systemEnabled
                    ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-400'
                    : osPermStatus === 'denied'
                    ? 'bg-rose-500/12 border-rose-500/30 text-rose-400'
                    : 'bg-amber-500/12 border-amber-500/30 text-amber-400'
                }`}
              >
                <BellRing size={18} />
              </div>
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-black text-white">
                  {osPermStatus === 'unsupported'
                    ? 'إشعارات النظام غير متاحة على هذا المتصفح'
                    : osPermStatus === 'denied'
                    ? 'إشعارات النظام محظورة من الجهاز أو المتصفح'
                    : osPermStatus === 'default'
                    ? 'فعّل إشعارات النظام لتنبيهك خارج التطبيق'
                    : !notifPrefs.systemEnabled
                    ? 'إشعارات النظام موقوفة من إعدادات التطبيق'
                    : 'إشعارات النظام مفعّلة ونشطة'}
                </div>
                <div className="text-[11px] text-zinc-400 mt-0.5 leading-snug">
                  {osPermStatus === 'granted' && notifPrefs.systemEnabled
                    ? bgInfo?.platform === 'android'
                      ? bgInfo.nativeJobScheduled
                        ? 'مجدول الخلفية مفعّل: يفحص الحلقات والفصول والإعلانات دورياً حتى خارج التطبيق.'
                        : 'تنبيهات الحلقات والفصول والإعلانات تعمل في الخلفية فور مزامنة الجلسة.'
                      : bgInfo?.periodicSyncSupported
                        ? 'المزامنة الدورية مدعومة لتنبيهك بالحلقات والفصول خارج التطبيق.'
                        : 'المتصفح يوقف التبويبات المغلقة أحياناً؛ استخدم نسخة التطبيق لأفضل وصول خارج التطبيق.'
                    : 'تنبيهات للحلقات الجديدة، فصول المانجا المفضلة، والإعلانات والردود.'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {osPermStatus === 'default' && (
                <button
                  type="button"
                  onClick={handleEnableSystemNotifications}
                  disabled={systemActionBusy}
                  className="min-h-[38px] px-3.5 rounded-xl bg-[#FF1744] hover:bg-rose-600 disabled:opacity-50 text-white text-xs font-black flex items-center gap-1.5 transition cursor-pointer"
                >
                  {systemActionBusy ? <Loader2 size={14} className="animate-spin" /> : <BellRing size={14} />}
                  <span>تفعيل الآن</span>
                </button>
              )}

              {osPermStatus === 'denied' && (
                <button
                  type="button"
                  onClick={handleOpenOsSettings}
                  className="min-h-[38px] px-3.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-xs font-black flex items-center gap-1.5 transition cursor-pointer"
                >
                  <ExternalLink size={13} />
                  <span>فتح إعدادات النظام</span>
                </button>
              )}

              {osPermStatus === 'granted' && !notifPrefs.systemEnabled && (
                <button
                  type="button"
                  onClick={() => {
                    const updated = setNotificationPreferences({ systemEnabled: true });
                    setNotifPrefs(updated);
                    setSystemNotice({ tone: 'ok', text: 'تم إعادة تشغيل إشعارات النظام.' });
                  }}
                  className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center gap-1.5 transition cursor-pointer"
                >
                  <BellRing size={14} />
                  <span>تشغيل الإشعارات</span>
                </button>
              )}

              {osPermStatus === 'granted' && notifPrefs.systemEnabled && (
                <button
                  type="button"
                  onClick={handleTestSystemNotification}
                  disabled={systemActionBusy}
                  className="min-h-[38px] px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-zinc-200 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                >
                  {systemActionBusy ? <Loader2 size={13} className="animate-spin" /> : <Bell size={13} className="text-emerald-400" />}
                  <span>تجربة إشعار</span>
                </button>
              )}

              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('account_settings', { focusSection: 'notifications' })}
                  className="min-h-[38px] px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-zinc-300 hover:text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Settings2 size={13} />
                  <span>التفضيلات</span>
                </button>
              )}
            </div>
          </div>

          {systemNotice && (
            <div
              className={`rounded-xl px-3 py-2 text-[11px] font-bold border ${
                systemNotice.tone === 'ok'
                  ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                  : 'bg-amber-500/10 border-amber-500/25 text-amber-300'
              }`}
            >
              {systemNotice.text}
            </div>
          )}
        </div>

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
          <div className="divide-y divide-white/5 border border-white/10 rounded-2xl bg-zinc-950/40 overflow-hidden">
            <AnimatePresence mode="popLayout" initial={false}>
              {filteredNotifications.map((n, idx) => {
                const isGlobal = (n as any).isGlobal;
                const isUnread = !n.read && !isGlobal;
                const expanded = !!expandedIds[n.id];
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
                    className={`p-4 transition-colors cursor-pointer flex items-start gap-3.5 group ${
                      isUnread
                        ? 'bg-zinc-900/70 hover:bg-zinc-900'
                        : 'hover:bg-zinc-900/40'
                    }`}
                  >
                    {/* Thumbnail or Icon */}
                    <div className="w-11 h-11 bg-zinc-900 rounded-xl flex items-center justify-center shrink-0 overflow-hidden border border-white/10">
                      {n.imageUrl ? (
                        <img
                          src={n.imageUrl}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        getIcon(n.type, n.title)
                      )}
                    </div>

                    {/* Text Content */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <h4
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleExpand(e, n.id);
                          }}
                          className={`text-sm font-bold ${
                            expanded ? '' : 'line-clamp-1'
                          } ${
                            isGlobal
                              ? 'text-amber-400'
                              : isUnread
                              ? 'text-white'
                              : 'text-zinc-200'
                          }`}
                        >
                          {n.title}
                        </h4>

                        {/* Quiet inline metadata */}
                        <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 shrink-0 font-mono tabular-nums">
                          {isGlobal && <span className="text-amber-400/90 font-sans">إعلان</span>}
                          {!isGlobal && isUnread && (
                            <span className="text-[#FF1744] font-sans font-bold">جديد</span>
                          )}
                          {(isGlobal || isUnread) && <span aria-hidden="true">·</span>}
                          <span className="font-sans">{formatArabicDistanceToNow(n.createdAt)}</span>
                        </div>
                      </div>

                      <p
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleExpand(e, n.id);
                        }}
                        className={`text-xs leading-relaxed mt-1 ${
                          isUnread ? 'text-zinc-200' : 'text-zinc-400'
                        } ${expanded ? '' : 'line-clamp-2'}`}
                      >
                        {n.body}
                      </p>

                      {n.linkTo?.startsWith('arena_room:') && (
                        <div className="mt-2.5">
                          <span className="inline-flex items-center gap-1.5 bg-[#FF1744] hover:bg-rose-600 text-white text-xs font-bold px-3 py-1.5 rounded-lg transition">
                            <Swords size={13} />
                            <span>دخول الحلبة (#{n.linkTo.split(':')[1]})</span>
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Action Controls */}
                    <div className="flex items-center gap-1 shrink-0 self-center">
                      {isUnread && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleMarkAsRead(n);
                          }}
                          className="w-8 h-8 text-emerald-400 hover:bg-emerald-500/10 rounded-lg transition flex items-center justify-center cursor-pointer"
                          title="تحديد كمقروء"
                        >
                          <Check size={15} />
                        </button>
                      )}

                      {!isGlobal && (
                        <button
                          onClick={(e) => handleDeleteNotification(e, n)}
                          className="w-8 h-8 hover:bg-red-500/10 rounded-lg text-zinc-500 hover:text-red-400 transition flex items-center justify-center cursor-pointer"
                          title="حذف"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={(e) => toggleExpand(e, n.id)}
                        className="w-8 h-8 rounded-lg text-zinc-500 hover:text-white hover:bg-zinc-800 transition flex items-center justify-center cursor-pointer"
                        title={expanded ? 'تصغير' : 'توسيع'}
                      >
                        {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                      </button>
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
