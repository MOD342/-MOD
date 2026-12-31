import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ExternalLink, Pause, Play, Volume2, VolumeX, X } from 'lucide-react';
import ViewportPortal from './ViewportPortal';
import { openExternalUrl } from '../utils/externalNavigation';
import { useRemoteAdsConfig } from '../services/remoteAdsService';
import {
  fireVastBeacons,
  markDailyVastOpenShownToday,
  resolveVastVideoAd,
  shouldShowDailyVastOpenToday,
  type ResolvedVastVideoAd,
} from '../services/vastVideoService';

interface DailyVastInterstitialModalProps {
  /** Whether app startup gates (onboarding/permissions/ban/watch) allow showing daily video ad */
  canShow: boolean;
  /** Skip daily app-open interstitial for active VIP members */
  isVip?: boolean;
}

/**
 * Full-screen in-app VAST 3.0 daily video interstitial (HilltopAds or any remote VAST tag).
 * Shows at most once per calendar day, never leaves the app, never blocks startup if VAST fails,
 * and always provides a clear skip button after the short skip offset.
 */
export default function DailyVastInterstitialModal({
  canShow,
  isVip = false,
}: DailyVastInterstitialModalProps) {
  const remoteAds = useRemoteAdsConfig();
  const [adData, setAdData] = useState<ResolvedVastVideoAd | null>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [isPaused, setIsPaused] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [duration, setDuration] = useState(20);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const attemptedRef = useRef(false);
  const startedFiredRef = useRef(false);
  const completedFiredRef = useRef(false);
  const maxElapsedRef = useRef(0);
  const skipUnlockedRef = useRef(false);

  const allowed =
    canShow &&
    !isVip &&
    remoteAds.enabled &&
    remoteAds.provider !== 'off' &&
    remoteAds.placements.dailyAppOpenVideo !== false &&
    Boolean(remoteAds.vastTagUrl?.trim());

  useEffect(() => {
    if (!allowed || attemptedRef.current) return;
    if (!shouldShowDailyVastOpenToday()) return;

    let cancelled = false;
    const timer = setTimeout(async () => {
      if (cancelled || attemptedRef.current) return;
      attemptedRef.current = true;
      const resolved = await resolveVastVideoAd(remoteAds.vastTagUrl, remoteAds.frameOrigin);
      if (cancelled || !resolved?.videoUrl) return;
      setDuration(Math.max(8, resolved.durationSeconds || 20));
      setElapsed(0);
      maxElapsedRef.current = 0;
      skipUnlockedRef.current = false;
      setIsMuted(true);
      setIsPaused(false);
      startedFiredRef.current = false;
      completedFiredRef.current = false;
      setAdData(resolved);
    }, 1800);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [allowed, remoteAds.vastTagUrl, remoteAds.frameOrigin]);

  const stopAndReleaseVideo = () => {
    const v = videoRef.current;
    if (!v) return;
    try {
      v.pause();
      v.removeAttribute('src');
      v.load();
    } catch {}
  };

  const closeAd = () => {
    stopAndReleaseVideo();
    setIsVisible(false);
    setAdData(null);
  };

  const handleVideoReady = () => {
    if (!adData || isVisible) return;
    markDailyVastOpenShownToday();
    setIsVisible(true);
    if (!startedFiredRef.current) {
      startedFiredRef.current = true;
      fireVastBeacons(adData.impressions);
      fireVastBeacons(adData.startTracking);
    }
    videoRef.current?.play().catch(() => {});
  };

  const handleVideoEnded = () => {
    if (adData && !completedFiredRef.current) {
      completedFiredRef.current = true;
      fireVastBeacons(adData.completeTracking);
    }
    closeAd();
  };

  const handleVideoError = () => {
    closeAd();
  };

  const skipThreshold = adData
    ? Math.max(3, Math.min(15, duration, adData.skipOffsetSeconds || 5))
    : 5;
  if (elapsed >= skipThreshold) {
    skipUnlockedRef.current = true;
  }
  const canSkip = skipUnlockedRef.current || elapsed >= skipThreshold;
  const remainingToSkip = canSkip ? 0 : Math.max(0, Math.ceil(skipThreshold - elapsed));
  const progressPct = duration > 0 ? Math.min(100, (elapsed / duration) * 100) : 0;

  if (!adData) return null;

  return (
    <ViewportPortal>
      <AnimatePresence>
        <motion.div
          key="daily-vast-interstitial"
          initial={{ opacity: 0 }}
          animate={{ opacity: isVisible ? 1 : 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
          className={`fixed inset-0 z-[120] bg-black flex flex-col ${
            isVisible ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
          style={{
            paddingTop: 'var(--safe-top, 0px)',
            paddingBottom: 'var(--safe-bottom, 0px)',
            paddingLeft: 'var(--safe-left, 0px)',
            paddingRight: 'var(--safe-right, 0px)',
          }}
          dir="rtl"
          id="daily_vast_interstitial_modal"
        >
          <div className="relative flex-1 w-full bg-black overflow-hidden flex items-center justify-center">
            <video
              ref={videoRef}
              src={adData.videoUrl}
              autoPlay
              playsInline
              muted={isMuted}
              preload="auto"
              onCanPlay={handleVideoReady}
              onLoadedMetadata={(e) => {
                const d = e.currentTarget.duration;
                if (Number.isFinite(d) && d >= 5 && d <= 120) {
                  setDuration(Math.round(d));
                }
              }}
              onTimeUpdate={(e) => {
                const t = e.currentTarget.currentTime || 0;
                if (t > maxElapsedRef.current) {
                  maxElapsedRef.current = t;
                  setElapsed(t);
                }
              }}
              onEnded={handleVideoEnded}
              onError={handleVideoError}
              className="w-full h-full object-contain bg-black"
            />

            {/* Minimal Top Floating Scrim */}
            <div className="absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-black/75 to-transparent pointer-events-none z-10" />
            {/* Minimal Bottom Floating Scrim */}
            <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/85 to-transparent pointer-events-none z-10" />

            {/* Top Floating Controls */}
            <div className="absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-2 px-4 pt-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const next = !isMuted;
                    setIsMuted(next);
                    if (videoRef.current) videoRef.current.muted = next;
                  }}
                  aria-label={isMuted ? 'تشغيل الصوت' : 'كتم الصوت'}
                  className="w-10 h-10 rounded-full bg-black/65 hover:bg-zinc-900/90 text-white flex items-center justify-center backdrop-blur-md transition cursor-pointer"
                >
                  {isMuted ? <VolumeX size={17} /> : <Volume2 size={17} />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const v = videoRef.current;
                    if (!v) return;
                    if (v.paused) {
                      setIsPaused(false);
                      v.play().catch(() => {});
                    } else {
                      setIsPaused(true);
                      v.pause();
                    }
                  }}
                  aria-label={isPaused ? 'تشغيل' : 'إيقاف مؤقت'}
                  className="w-10 h-10 rounded-full bg-black/65 hover:bg-zinc-900/90 text-white flex items-center justify-center backdrop-blur-md transition cursor-pointer"
                >
                  {isPaused ? <Play size={16} className="fill-white" /> : <Pause size={16} />}
                </button>
              </div>

              <button
                type="button"
                disabled={!canSkip}
                onClick={closeAd}
                className={`min-h-[40px] px-4 rounded-full text-xs font-black flex items-center gap-1.5 backdrop-blur-md transition ${
                  canSkip
                    ? 'bg-white text-black hover:bg-zinc-200 cursor-pointer shadow-lg'
                    : 'bg-black/65 text-white cursor-default'
                }`}
                id="btn_skip_daily_vast_ad"
              >
                {canSkip ? (
                  <>
                    <X size={15} />
                    <span>تخطي</span>
                  </>
                ) : (
                  <span className="tabular-nums">تخطي بعد {remainingToSkip}ث</span>
                )}
              </button>
            </div>

            {/* Bottom Optional CTA + Sleek Progress Bar */}
            <div className="absolute inset-x-0 bottom-0 z-20 px-4 pb-4 space-y-3">
              {adData.clickThroughUrl && (
                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={() => openExternalUrl(adData.clickThroughUrl)}
                    className="min-h-[44px] px-6 rounded-full bg-[#FF1744] hover:bg-red-600 text-white text-xs sm:text-sm font-black flex items-center gap-2 shadow-xl shadow-red-600/35 transition cursor-pointer"
                  >
                    <ExternalLink size={15} />
                    <span>معرفة المزيد</span>
                  </button>
                </div>
              )}
              <div className="w-full h-1.5 rounded-full bg-white/20 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-l from-amber-400 via-[#FF1744] to-rose-500 transition-all duration-200"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
    </ViewportPortal>
  );
}
