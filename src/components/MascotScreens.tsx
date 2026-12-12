import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { RefreshCw, FolderDown, Sparkles, X, Wifi, CheckCircle2 } from 'lucide-react';
import appIconImg from '../assets/images/app_icon.png';
import ViewportPortal from './ViewportPortal';

const loadingPhrases = [
  'جاري تجهيز أحدث الحلقات والأعمال المفضلة لديك...',
  'تحضير القوائم والتصنيفات لتجربة تصفح سلسة...',
  'تجهيز مشغل المشاهدة وقارئ المانجا...',
];

interface MascotLoadingScreenProps {
  onComplete?: () => void;
  authLoading: boolean;
}

export function MascotLoadingScreen({ authLoading, onComplete }: MascotLoadingScreenProps) {
  const [phraseIndex, setPhraseIndex] = useState(0);
  const [minTimeElapsed, setMinTimeElapsed] = useState(false);
  const [iconError, setIconError] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setMinTimeElapsed(true);
    }, 1500);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!authLoading && minTimeElapsed && onComplete) {
      onComplete();
    }
  }, [authLoading, minTimeElapsed, onComplete]);

  useEffect(() => {
    const interval = setInterval(() => {
      setPhraseIndex((prev) => (prev + 1) % loadingPhrases.length);
    }, 3200);
    return () => clearInterval(interval);
  }, []);

  return (
    <ViewportPortal>
      <div
        className="fixed inset-0 bg-[#050508] z-[999999] flex flex-col items-center justify-center p-6 select-none overflow-hidden"
        style={{
          height: 'var(--vv-height, 100dvh)',
          paddingTop: 'calc(var(--safe-top, 0px) + 1.5rem)',
          paddingBottom: 'calc(var(--safe-bottom, 0px) + 1.5rem)',
        }}
        dir="rtl"
      >
        <div className="relative max-w-xs w-full flex flex-col items-center text-center gap-6 z-10">
          <div className="relative w-28 h-28">
            <div className="absolute -inset-2 rounded-[2rem] bg-gradient-to-tr from-[#FF1744]/25 via-purple-600/20 to-blue-600/25 blur-xl" />
            <div className="relative w-full h-full bg-[#0b0b10] rounded-[1.75rem] p-1.5 overflow-hidden border border-white/10 flex items-center justify-center shadow-2xl">
              {iconError ? (
                <div className="w-full h-full bg-gradient-to-br from-[#FF1744] via-purple-700 to-blue-800 rounded-[1.35rem] flex flex-col items-center justify-center text-white">
                  <Sparkles className="text-yellow-300 mb-1" size={30} />
                  <span className="text-sm font-black">اوتاكو MOD</span>
                </div>
              ) : (
                <img
                  src={appIconImg}
                  onError={() => setIconError(true)}
                  alt="اوتاكو MOD"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain rounded-[1.35rem] pointer-events-none"
                />
              )}
            </div>
          </div>

          <div className="space-y-2 w-full">
            <h1 className="text-xl font-black text-white tracking-tight">
              أوتاكو <span className="text-[#FF1744]">MOD</span>
            </h1>
            <p className="text-xs font-semibold text-neutral-400 min-h-[20px]">
              {loadingPhrases[phraseIndex]}
            </p>
            <div className="w-full h-1 bg-neutral-900 rounded-full overflow-hidden relative mt-3">
              <motion.div
                className="absolute top-0 bottom-0 bg-gradient-to-r from-[#FF1744] via-purple-500 to-blue-500 rounded-full"
                initial={{ left: '-40%', width: '40%' }}
                animate={{ left: '100%' }}
                transition={{ duration: 1.4, repeat: Infinity, ease: 'linear' }}
              />
            </div>
          </div>
        </div>
      </div>
    </ViewportPortal>
  );
}

function OfflineCloudIllustration() {
  return (
    <svg
      viewBox="0 0 160 118"
      className="w-36 h-28 mx-auto"
      fill="none"
      aria-hidden="true"
    >
      <ellipse cx="80" cy="102" rx="48" ry="8" fill="#18181f" />
      <path
        d="M48 84H115C126.046 84 135 75.046 135 64C135 53.776 127.326 45.344 117.424 44.142C114.231 28.645 100.517 17 84 17C65.724 17 50.816 31.281 49.855 49.318C38.689 51.078 30 60.752 30 72.4C30 78.806 38.059 84 48 84Z"
        fill="#16161f"
        stroke="#2d2d3d"
        strokeWidth="2.5"
      />
      <path
        d="M66 56C73.8 49.5 86.2 49.5 94 56"
        stroke="#525268"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M72.5 64C76.8 60.5 83.2 60.5 87.5 64"
        stroke="#525268"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <circle cx="80" cy="72" r="3" fill="#fb7185" />
      <path
        d="M58 76L102 36"
        stroke="#FF1744"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <circle cx="122" cy="24" r="10" fill="#2a1620" stroke="#fb7185" strokeWidth="2" />
      <path d="M122 19V25" stroke="#fda4af" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="122" cy="28.5" r="1.3" fill="#fda4af" />
    </svg>
  );
}

interface MascotOfflineScreenProps {
  onOpenDownloads?: () => void;
}

export function MascotOfflineScreen({ onOpenDownloads }: MascotOfflineScreenProps) {
  const [isOffline, setIsOffline] = useState(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );
  const [isDismissed, setIsDismissed] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [retryFeedback, setRetryFeedback] = useState<string | null>(null);
  const [reconnectedToast, setReconnectedToast] = useState(false);

  useEffect(() => {
    const handleOnline = () => {
      setIsOffline(false);
      setIsDismissed(false);
      setRetryFeedback(null);
      setReconnectedToast(true);
      setTimeout(() => setReconnectedToast(false), 3200);
    };
    const handleOffline = () => {
      setIsOffline(true);
      setIsDismissed(false);
      setRetryFeedback(null);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const triggerManualRetry = useCallback(async () => {
    if (isChecking) return;
    setIsChecking(true);
    setRetryFeedback(null);

    let online = typeof navigator !== 'undefined' ? navigator.onLine : true;
    if (online) {
      try {
        const controller = new AbortController();
        const tid = window.setTimeout(() => controller.abort(), 3000);
        await fetch(`/favicon.ico?_=${Date.now()}`, {
          method: 'HEAD',
          cache: 'no-store',
          signal: controller.signal,
        });
        window.clearTimeout(tid);
        online = true;
      } catch {
        online = typeof navigator !== 'undefined' ? navigator.onLine : false;
      }
    }

    setIsChecking(false);
    if (online) {
      setIsOffline(false);
      setIsDismissed(false);
      setReconnectedToast(true);
      setTimeout(() => setReconnectedToast(false), 3000);
    } else {
      setIsOffline(true);
      setRetryFeedback('ما زال الجهاز غير متصل بالشبكة. تحقق من الواي فاي أو بيانات الهاتف.');
    }
  }, [isChecking]);

  const handleGoOfflineDownloads = () => {
    setIsDismissed(true);
    onOpenDownloads?.();
  };

  return (
    <ViewportPortal>
      <AnimatePresence>
        {reconnectedToast && !isOffline && (
          <motion.div
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            style={{ top: 'calc(var(--cutout-header-top, var(--safe-top, 0px)) + 0.75rem)' }}
            className="fixed left-1/2 -translate-x-1/2 z-[999999] bg-emerald-950/95 border border-emerald-500/40 text-emerald-200 px-4 py-2 rounded-2xl shadow-2xl flex items-center gap-2 text-xs font-black backdrop-blur-md"
            dir="rtl"
          >
            <CheckCircle2 size={15} className="text-emerald-400 shrink-0" />
            <span>عاد الاتصال بالإنترنت</span>
          </motion.div>
        )}

        {isOffline && !isDismissed && (
          <div
            className="fixed inset-0 z-[999999] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
            style={{
              height: 'var(--vv-height, 100dvh)',
              paddingTop: 'calc(var(--safe-top, 0px) + 1rem)',
              paddingBottom: 'calc(var(--safe-bottom, 0px) + 1rem)',
            }}
            dir="rtl"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 20 }}
              transition={{ type: 'spring', stiffness: 320, damping: 28 }}
              className="w-full max-w-sm bg-[#101016] border border-white/10 rounded-3xl p-5 sm:p-6 shadow-[0_24px_60px_rgba(0,0,0,0.9)] relative overflow-hidden text-center"
              style={{
                maxHeight:
                  'calc(var(--vv-height, 100dvh) - var(--safe-top, 0px) - var(--safe-bottom, 0px) - 2rem)',
              }}
            >
              <button
                type="button"
                onClick={() => setIsDismissed(true)}
                aria-label="إغلاق التنبيه"
                className="absolute top-3.5 left-3.5 min-w-[44px] min-h-[44px] bg-white/5 hover:bg-white/10 border border-white/10 text-neutral-300 hover:text-white rounded-full flex items-center justify-center cursor-pointer transition"
              >
                <X size={18} />
              </button>

              <div className="pt-2">
                <OfflineCloudIllustration />
              </div>

              <div className="space-y-1.5 mt-2">
                <h3 className="text-white font-black text-base sm:text-lg">
                  لا يوجد اتصال بالإنترنت
                </h3>
                <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed">
                  انقطع الاتصال بالشبكة حالياً. تأكد من تفعيل الواي فاي أو بيانات الهاتف، أو تصفح أعمالك المحفوظة بدون إنترنت.
                </p>
              </div>

              <div className="mt-4 bg-white/[0.03] border border-white/5 rounded-2xl p-3 text-right space-y-1.5 text-[11px] text-neutral-400">
                <div className="flex items-center gap-2 text-neutral-300 font-bold">
                  <Wifi size={14} className="text-amber-400 shrink-0" />
                  <span>خطوات سريعة لإعادة الاتصال:</span>
                </div>
                <p>1. تأكد من إيقاف وضع الطيران وتفعيل Wi-Fi أو البيانات.</p>
                <p>2. عند عودة الشبكة سيُستأنف التصفح تلقائياً دون فقدان صفحتك.</p>
              </div>

              {retryFeedback && (
                <p className="mt-3 text-[11px] font-bold text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2">
                  {retryFeedback}
                </p>
              )}

              <div className="mt-5 space-y-2">
                <button
                  type="button"
                  disabled={isChecking}
                  onClick={() => void triggerManualRetry()}
                  className="w-full min-h-[46px] bg-[#FF1744] hover:bg-rose-600 disabled:opacity-60 text-white font-black text-xs sm:text-sm rounded-xl transition cursor-pointer flex items-center justify-center gap-2 shadow-lg shadow-rose-600/20"
                >
                  <RefreshCw size={15} className={isChecking ? 'animate-spin' : ''} />
                  <span>{isChecking ? 'جاري فحص الاتصال...' : 'إعادة فحص الاتصال'}</span>
                </button>

                {onOpenDownloads && (
                  <button
                    type="button"
                    onClick={handleGoOfflineDownloads}
                    className="w-full min-h-[44px] bg-white/8 hover:bg-white/12 text-white font-black text-xs rounded-xl transition cursor-pointer flex items-center justify-center gap-2 border border-white/10"
                  >
                    <FolderDown size={15} className="text-emerald-400" />
                    <span>تصفح التنزيلات بدون إنترنت</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setIsDismissed(true)}
                  className="w-full min-h-[44px] bg-transparent hover:bg-white/5 text-neutral-400 hover:text-neutral-200 font-bold text-xs rounded-xl transition cursor-pointer"
                >
                  متابعة التصفح في الوضع الحالي
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </ViewportPortal>
  );
}
