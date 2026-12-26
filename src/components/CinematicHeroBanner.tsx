import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, useMotionValue, animate, type AnimationPlaybackControls } from 'motion/react';
import { Star, ChevronLeft, ChevronRight, Film } from 'lucide-react';
import { useDeviceDisplay } from '../hooks/useDeviceDisplay';
import { LongPressCopy } from './LongPressCopy';
import { getUnifiedWorkTitle } from '../utils/animeTitleCleaner';
import type { BannerStyle } from '../types/platformConfig';
import {
  triggerStartIoNativeAdClick,
  triggerStartIoNativeAdImpression,
  useStartIoBannerAdSlide,
} from '../services/startIoService';

export interface HeroBannerItem {
  _id: string | number;
  title: string;
  posterUrl?: string;
  bannerUrl?: string;
  rating?: number;
  genres?: string[];
  originLabel?: string;
  chaptersCount?: number | null;
  status?: string;
  badgeText?: string;
  okanimeSlug?: string;
  slug?: string;
  anilistId?: number;
  isNativeAd?: boolean;
  nativeAdId?: string;
  nativeAdDescription?: string;
  nativeAdCta?: string;
}

interface CinematicHeroBannerProps {
  items: HeroBannerItem[];
  bannerStyle?: BannerStyle;
  accent?: 'anime' | 'manga';
  limit?: number;
  speedSeconds?: number;
  modeLabel?: string;
  isHomeMode?: boolean;
  enableNativeAd?: boolean;
  nativeAdPlacement?: 'bannerHomeAnime' | 'bannerMangaHub';
  onItemClick: (item: HeroBannerItem) => void;
}

const SLIDE_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

function BannerImage({
  src,
  alt,
  className = '',
  fallbackTitle,
  loading = 'lazy',
  fetchPriority = 'auto',
  onMeta,
}: {
  src?: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
  loading?: 'eager' | 'lazy';
  fetchPriority?: 'high' | 'low' | 'auto';
  onMeta?: (info: { ok: boolean; width: number; height: number }) => void;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`w-full h-full bg-gradient-to-br from-neutral-900 via-neutral-950 to-black flex flex-col items-center justify-center gap-2 text-neutral-600 select-none ${className}`}
      >
        <Film size={28} strokeWidth={1.5} />
        {fallbackTitle && (
          <span className="text-[11px] font-bold text-neutral-500 px-3 text-center line-clamp-1">
            {fallbackTitle}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={loading}
      decoding="async"
      fetchPriority={fetchPriority}
      referrerPolicy="no-referrer"
      draggable={false}
      onLoad={(e) => {
        const el = e.currentTarget;
        onMeta?.({ ok: true, width: el.naturalWidth || 0, height: el.naturalHeight || 0 });
      }}
      onError={() => {
        setFailed(true);
        onMeta?.({ ok: false, width: 0, height: 0 });
      }}
      className={className}
    />
  );
}

function formatSlideIndex(idx: number): string {
  return String(idx + 1).padStart(2, '0');
}

function isLowResOrNonWide(width: number, height: number): boolean {
  if (width <= 0 || height <= 0) return false;
  return width / height < 1.12 || width < 320;
}

/**
 * Smart wide banner renderer:
 * - Full-bleed crisp `object-cover` ONLY when the image is genuinely widescreen (ratio >= 1.25) and sharp (>= 480px wide).
 * - If a wide banner is missing, portrait, square, cropped oddly, or low-resolution, it gracefully renders a clean
 *   blurred ambient wash behind the uncropped artwork (`object-contain`) so nothing looks stretched, cut off, or blurry.
 */
function SmartWideBannerArtwork({
  bannerUrl,
  posterUrl,
  alt,
  loading = 'lazy',
  fetchPriority = 'auto',
  className = '',
  showForegroundOnFallback = true,
}: {
  bannerUrl?: string;
  posterUrl?: string;
  alt: string;
  loading?: 'eager' | 'lazy';
  fetchPriority?: 'high' | 'auto' | 'low';
  className?: string;
  showForegroundOnFallback?: boolean;
}) {
  const cleanBanner = (bannerUrl || '').trim();
  const cleanPoster = (posterUrl || '').trim();
  const distinctBanner = cleanBanner && cleanBanner !== cleanPoster ? cleanBanner : '';
  const initialSrc = distinctBanner || cleanPoster;

  const [usePosterFallback, setUsePosterFallback] = useState(false);
  const [nonWide, setNonWide] = useState(!distinctBanner);

  useEffect(() => {
    setUsePosterFallback(false);
    setNonWide(!distinctBanner);
  }, [distinctBanner, cleanPoster]);

  const activeSrc = usePosterFallback || !distinctBanner ? cleanPoster || initialSrc : distinctBanner;

  const handleMeta = useCallback(
    (info: { ok: boolean; width: number; height: number }) => {
      if (!info.ok) {
        if (!usePosterFallback && distinctBanner && cleanPoster) {
          setUsePosterFallback(true);
          setNonWide(true);
        }
        return;
      }
      setNonWide(isLowResOrNonWide(info.width, info.height));
    },
    [usePosterFallback, distinctBanner, cleanPoster],
  );

  if (!activeSrc) {
    return (
      <div
        className={`w-full h-full bg-gradient-to-br from-neutral-900 via-neutral-950 to-black flex flex-col items-center justify-center gap-2 text-neutral-600 select-none ${className}`}
      >
        <Film size={28} strokeWidth={1.5} />
      </div>
    );
  }

  return (
    <div className={`relative w-full h-full overflow-hidden bg-[#09090d] ${className}`}>
      {nonWide && (
        <img
          src={activeSrc}
          alt=""
          aria-hidden="true"
          decoding="async"
          referrerPolicy="no-referrer"
          draggable={false}
          className="absolute inset-0 w-full h-full object-cover object-center scale-110 blur-2xl opacity-55 pointer-events-none select-none"
        />
      )}
      {(!nonWide || showForegroundOnFallback) && (
        <BannerImage
          src={activeSrc}
          alt={alt}
          fallbackTitle={alt}
          loading={loading}
          fetchPriority={fetchPriority === 'low' ? 'auto' : fetchPriority}
          onMeta={handleMeta}
          className={
            nonWide
              ? 'relative z-[1] w-full h-full object-contain object-center drop-shadow-[0_14px_34px_rgba(0,0,0,0.85)] pointer-events-none select-none'
              : 'w-full h-full object-cover object-center pointer-events-none select-none'
          }
        />
      )}
    </div>
  );
}

/**
 * Crisp unblurred cover backdrop for the Editorial ("البطاقات التحريرية") banner:
 * Always displays the actual work artwork directly (never a blurred fog wash).
 */
function EditorialCoverBackdrop({
  bannerUrl,
  posterUrl,
  loading = 'lazy',
  fetchPriority = 'auto',
}: {
  bannerUrl?: string;
  posterUrl?: string;
  loading?: 'eager' | 'lazy';
  fetchPriority?: 'high' | 'low' | 'auto';
}) {
  const cleanBanner = (bannerUrl || '').trim();
  const cleanPoster = (posterUrl || '').trim();
  const hasDistinctBanner = Boolean(cleanBanner && cleanBanner !== cleanPoster);
  const initialSrc = hasDistinctBanner ? cleanBanner : cleanPoster;

  const [usePosterFallback, setUsePosterFallback] = useState(false);
  const [isPortraitImg, setIsPortraitImg] = useState(!hasDistinctBanner);

  useEffect(() => {
    setUsePosterFallback(false);
    setIsPortraitImg(!hasDistinctBanner);
  }, [hasDistinctBanner, cleanPoster]);

  const activeSrc = usePosterFallback || !hasDistinctBanner ? cleanPoster || initialSrc : cleanBanner;

  const handleMeta = useCallback(
    (info: { ok: boolean; width: number; height: number }) => {
      if (!info.ok) {
        if (!usePosterFallback && hasDistinctBanner && cleanPoster) {
          setUsePosterFallback(true);
          setIsPortraitImg(true);
        }
        return;
      }
      if (info.width > 0 && info.height > 0) {
        setIsPortraitImg(info.width / info.height < 1.12);
      }
    },
    [usePosterFallback, hasDistinctBanner, cleanPoster],
  );

  if (!activeSrc) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-neutral-900 via-neutral-950 to-black" />
    );
  }

  return (
    <BannerImage
      src={activeSrc}
      alt=""
      loading={loading}
      fetchPriority={fetchPriority === 'low' ? 'auto' : fetchPriority}
      onMeta={handleMeta}
      className={`w-full h-full object-cover pointer-events-none select-none ${
        isPortraitImg ? 'object-[center_20%]' : 'object-center'
      }`}
    />
  );
}

/**
 * Gallery Frame ("إطار المعرض") seamless continuous horizontal poster strip:
 * - Uses a real overflow-x-auto scrollable container (dir="ltr") so native touch swipe & desktop drag work freely.
 * - Driven by requestAnimationFrame with a float accumulator so slow scroll never stalls on Android WebView.
 * - Pauses only during active user pointer/touch/wheel interaction and reliably resumes after a short idle delay.
 */
function GalleryMarqueeStrip({
  items,
  isManga,
  speedSeconds,
  heightClass,
  prefersReducedMotion,
  onItemClick,
}: {
  items: HeroBannerItem[];
  isManga: boolean;
  speedSeconds: number;
  heightClass: string;
  prefersReducedMotion: boolean;
  onItemClick: (item: HeroBannerItem) => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const exactScrollRef = useRef<number>(0);
  const isInteractingRef = useRef<boolean>(false);
  const resumeTimerRef = useRef<number | null>(null);
  const isMouseDraggingRef = useRef<boolean>(false);
  const dragStartXRef = useRef<number>(0);
  const dragStartScrollRef = useRef<number>(0);
  const dragMovedRef = useRef<boolean>(false);

  const count = items.length;
  const minHalfCount = Math.max(8, count);
  const repeatTimes = count > 0 ? Math.ceil(minHalfCount / count) : 1;
  const galleryHalf = React.useMemo(() => {
    const out: HeroBannerItem[] = [];
    for (let r = 0; r < repeatTimes; r += 1) {
      out.push(...items);
    }
    return out;
  }, [items, repeatTimes]);
  const marqueeLoopItems = React.useMemo(
    () => [...galleryHalf, ...galleryHalf],
    [galleryHalf],
  );

  const scheduleResume = useCallback((delayMs = 1300) => {
    if (resumeTimerRef.current !== null) {
      window.clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
    resumeTimerRef.current = window.setTimeout(() => {
      resumeTimerRef.current = null;
      const el = scrollRef.current;
      if (el) {
        const half = el.scrollWidth / 2;
        let current = el.scrollLeft;
        if (half > 0) {
          while (current >= half) current -= half;
          while (current < 0) current += half;
          if (Math.abs(current - el.scrollLeft) > 1) {
            el.scrollLeft = current;
          }
        }
        exactScrollRef.current = current;
      }
      isInteractingRef.current = false;
    }, delayMs);
  }, []);

  const pauseTemporarily = useCallback(
    (delayMs = 1300) => {
      isInteractingRef.current = true;
      if (delayMs > 0) {
        scheduleResume(delayMs);
      } else if (resumeTimerRef.current !== null) {
        window.clearTimeout(resumeTimerRef.current);
        resumeTimerRef.current = null;
      }
    },
    [scheduleResume],
  );

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || prefersReducedMotion || count === 0) return;

    exactScrollRef.current = el.scrollLeft;
    // Gentle continuous speed in px/sec scaled modestly by admin speed setting
    const pxPerSec = Math.max(22, Math.min(48, 170 / Math.max(2, speedSeconds)));
    let rafId = 0;
    let lastTs = performance.now();

    const step = (ts: number) => {
      const dt = Math.min(0.1, Math.max(0, (ts - lastTs) / 1000));
      lastTs = ts;

      if (!isInteractingRef.current && !isMouseDraggingRef.current && !document.hidden) {
        const half = el.scrollWidth / 2;
        if (half > 20) {
          exactScrollRef.current += pxPerSec * dt;
          if (exactScrollRef.current >= half) {
            exactScrollRef.current -= half;
          } else if (exactScrollRef.current < 0) {
            exactScrollRef.current += half;
          }
          el.scrollLeft = exactScrollRef.current;
        }
      }
      rafId = window.requestAnimationFrame(step);
    };

    const handleVisibility = () => {
      lastTs = performance.now();
      if (!document.hidden) {
        exactScrollRef.current = el.scrollLeft;
      }
    };

    rafId = window.requestAnimationFrame(step);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (resumeTimerRef.current !== null) {
        window.clearTimeout(resumeTimerRef.current);
        resumeTimerRef.current = null;
      }
    };
  }, [count, prefersReducedMotion, speedSeconds]);

  const handleNativeScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    if (isInteractingRef.current || isMouseDraggingRef.current) {
      const half = el.scrollWidth / 2;
      if (half > 20) {
        if (el.scrollLeft >= half + 2) {
          el.scrollLeft -= half;
        } else if (el.scrollLeft <= 1 && dragMovedRef.current) {
          // Allow seamless backwards wrap only while actively dragging
          el.scrollLeft += half;
        }
      }
      exactScrollRef.current = el.scrollLeft;
      if (!isMouseDraggingRef.current) {
        scheduleResume(1200);
      }
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = scrollRef.current;
    if (!el) return;
    dragMovedRef.current = false;
    pauseTemporarily(0);

    if (e.pointerType === 'mouse' && e.button === 0) {
      isMouseDraggingRef.current = true;
      dragStartXRef.current = e.clientX;
      dragStartScrollRef.current = el.scrollLeft;
      el.setPointerCapture?.(e.pointerId);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = scrollRef.current;
    if (!el || !isMouseDraggingRef.current) return;
    const dx = e.clientX - dragStartXRef.current;
    if (Math.abs(dx) > 6) {
      dragMovedRef.current = true;
    }
    const half = el.scrollWidth / 2;
    let nextScroll = dragStartScrollRef.current - dx;
    if (half > 20) {
      while (nextScroll >= half) {
        nextScroll -= half;
        dragStartScrollRef.current -= half;
      }
      while (nextScroll < 0) {
        nextScroll += half;
        dragStartScrollRef.current += half;
      }
    }
    el.scrollLeft = nextScroll;
    exactScrollRef.current = nextScroll;
  };

  const handlePointerRelease = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isMouseDraggingRef.current) {
      isMouseDraggingRef.current = false;
      scrollRef.current?.releasePointerCapture?.(e.pointerId);
    }
    scheduleResume(1200);
    window.setTimeout(() => {
      dragMovedRef.current = false;
    }, 80);
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const el = scrollRef.current;
    if (!el) return;
    const absX = Math.abs(e.deltaX);
    const absY = Math.abs(e.deltaY);
    // Convert horizontal wheel or shift+wheel seamlessly; leave pure vertical scroll for page scrolling
    if (absX > 0 || e.shiftKey) {
      pauseTemporarily(1300);
      if (e.shiftKey && absX === 0 && absY > 0) {
        el.scrollLeft += e.deltaY;
      }
      exactScrollRef.current = el.scrollLeft;
    }
  };

  return (
    <section
      className="theme-keep-dark relative w-full overflow-hidden bg-[#09090d] select-none"
      aria-label="إطار المعرض"
      dir="ltr"
    >
      <div
        ref={scrollRef}
        onScroll={handleNativeScroll}
        onTouchStart={() => pauseTemporarily(0)}
        onTouchEnd={() => scheduleResume(1300)}
        onTouchCancel={() => scheduleResume(1000)}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerRelease}
        onPointerCancel={handlePointerRelease}
        onWheel={handleWheel}
        className={`flex flex-nowrap overflow-x-auto hide-scrollbar touch-pan-x cursor-grab active:cursor-grabbing ${heightClass}`}
      >
        {marqueeLoopItems.map((item, idx) => {
          const unifiedTitle = item.isNativeAd
            ? item.title
            : getUnifiedWorkTitle(item, 'Anime');
          const posterSrc = item.posterUrl || item.bannerUrl || '';
          const isDuplicateHalf = idx >= galleryHalf.length;

          return (
            <button
              key={`gallery-strip-${item._id}-${idx}`}
              type="button"
              onClick={() => {
                if (dragMovedRef.current) return;
                onItemClick(item);
              }}
              tabIndex={isDuplicateHalf ? -1 : 0}
              aria-hidden={isDuplicateHalf ? true : undefined}
              data-tv-focusable={isDuplicateHalf ? undefined : 'true'}
              className={`group/poster relative h-full aspect-[2/3] shrink-0 overflow-hidden bg-neutral-950 p-0 m-0 border-0 rounded-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset ${
                isManga ? 'focus-visible:ring-amber-400' : 'focus-visible:ring-[#FF1744]'
              }`}
            >
              <BannerImage
                src={posterSrc}
                alt={unifiedTitle}
                fallbackTitle={unifiedTitle}
                loading={idx < 6 ? 'eager' : 'lazy'}
                fetchPriority={idx < 3 ? 'high' : 'auto'}
                className="w-full h-full object-cover object-center transition-transform duration-500 ease-out group-hover/poster:scale-[1.04] pointer-events-none select-none"
              />
              <div
                dir="rtl"
                className="absolute inset-x-0 bottom-0 pt-14 pb-3 px-2.5 bg-gradient-to-t from-black/92 via-black/48 to-transparent text-right pointer-events-none"
                style={{ textShadow: '0 2px 10px rgba(0,0,0,0.98)' }}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[11px] sm:text-xs font-black text-white line-clamp-1 leading-snug">
                    {unifiedTitle}
                  </span>
                  {item.rating && item.rating > 0 ? (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-yellow-400 shrink-0 tabular-nums">
                      <Star size={10} fill="currentColor" />
                      {Number(item.rating).toFixed(1)}
                    </span>
                  ) : null}
                </div>
                {(item.isNativeAd || item.originLabel) && (
                  <span
                    className={`block text-[10px] font-bold mt-0.5 ${
                      item.isNativeAd
                        ? 'text-amber-300'
                        : isManga
                        ? 'text-amber-300/90'
                        : 'text-rose-300/90'
                    }`}
                  >
                    {item.isNativeAd
                      ? `إعلان · ${item.nativeAdCta || 'استكشف'}`
                      : item.originLabel}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Subtle top scrim so floating Home / Manga header buttons remain legible */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/60 via-black/22 to-transparent z-10"
      />
      {/* Subtle bottom blend into app background */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-[#09090d]/80 to-transparent z-10"
      />
    </section>
  );
}

function isNonPortrait(width: number, height: number): boolean {
  if (width <= 0 || height <= 0) return false;
  return width / height > 1.25;
}

/**
 * Smart portrait banner renderer:
 * - Full-bleed `object-cover` when the poster is vertical/square (ratio <= 1.25).
 * - If only a wide image is available, shows it cleanly uncropped over a blurred ambient wash.
 */
function SmartPortraitBannerArtwork({
  posterUrl,
  bannerUrl,
  alt,
  loading = 'lazy',
  fetchPriority = 'auto',
}: {
  posterUrl?: string;
  bannerUrl?: string;
  alt: string;
  loading?: 'eager' | 'lazy';
  fetchPriority?: 'high' | 'low' | 'auto';
}) {
  const cleanPoster = (posterUrl || '').trim();
  const cleanBanner = (bannerUrl || '').trim();
  const initialSrc = cleanPoster || cleanBanner;

  const [useFallback, setUseFallback] = useState(false);
  const [tooWide, setTooWide] = useState(!cleanPoster && Boolean(cleanBanner));

  useEffect(() => {
    setUseFallback(false);
    setTooWide(!cleanPoster && Boolean(cleanBanner));
  }, [cleanPoster, cleanBanner]);

  const activeSrc = useFallback && cleanBanner ? cleanBanner : initialSrc;

  const handleMeta = useCallback(
    (info: { ok: boolean; width: number; height: number }) => {
      if (!info.ok) {
        if (!useFallback && cleanBanner && cleanPoster && cleanBanner !== cleanPoster) {
          setUseFallback(true);
        }
        return;
      }
      setTooWide(isNonPortrait(info.width, info.height));
    },
    [useFallback, cleanBanner, cleanPoster],
  );

  if (!activeSrc) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-neutral-900 via-neutral-950 to-black flex flex-col items-center justify-center gap-2 text-neutral-600 select-none">
        <Film size={28} strokeWidth={1.5} />
      </div>
    );
  }

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#09090d]">
      {tooWide && (
        <img
          src={activeSrc}
          alt=""
          aria-hidden="true"
          decoding="async"
          referrerPolicy="no-referrer"
          draggable={false}
          className="absolute inset-0 w-full h-full object-cover object-center scale-110 blur-2xl opacity-55 pointer-events-none select-none"
        />
      )}
      <BannerImage
        src={activeSrc}
        alt={alt}
        fallbackTitle={alt}
        loading={loading}
        fetchPriority={fetchPriority}
        onMeta={handleMeta}
        className={
          tooWide
            ? 'relative z-[1] w-full h-full object-contain object-center drop-shadow-[0_14px_34px_rgba(0,0,0,0.85)] pointer-events-none select-none'
            : 'w-full h-full object-cover object-[center_18%] pointer-events-none select-none'
        }
      />
    </div>
  );
}

/**
 * Uniform full-bleed cinema visual layer:
 * Chooses portrait vs widescreen artwork based on the ACTUAL measured hero container aspect ratio
 * (width / height), not fragile viewport breakpoints.
 */
function UniformCinemaArtwork({
  item,
  isLandscape,
  loading = 'lazy',
  fetchPriority = 'auto',
}: {
  item: HeroBannerItem;
  isLandscape: boolean;
  loading?: 'eager' | 'lazy';
  fetchPriority?: 'high' | 'low' | 'auto';
}) {
  const unifiedTitle = getUnifiedWorkTitle(item, 'Anime');

  if (isLandscape) {
    return (
      <div className="absolute inset-0 w-full h-full pointer-events-none select-none">
        <SmartWideBannerArtwork
          bannerUrl={item.bannerUrl}
          posterUrl={item.posterUrl}
          alt={unifiedTitle}
          loading={loading}
          fetchPriority={fetchPriority}
        />
      </div>
    );
  }

  return (
    <div className="absolute inset-0 w-full h-full pointer-events-none select-none">
      <SmartPortraitBannerArtwork
        posterUrl={item.posterUrl}
        bannerUrl={item.bannerUrl}
        alt={unifiedTitle}
        loading={loading}
        fetchPriority={fetchPriority}
      />
    </div>
  );
}

export default function CinematicHeroBanner({
  items,
  bannerStyle = 'classic',
  accent = 'anime',
  limit = 5,
  speedSeconds = 5,
  modeLabel,
  isHomeMode = true,
  enableNativeAd = false,
  nativeAdPlacement,
  onItemClick,
}: CinematicHeroBannerProps) {
  const nativeAdSlide = useStartIoBannerAdSlide(enableNativeAd, nativeAdPlacement);
  const trackedNativeAdIdsRef = useRef<Set<string>>(new Set());
  const display = useDeviceDisplay();
  const useSideRail =
    !display.isTv &&
    !display.isTabletopPosture &&
    !display.isCoverScreen &&
    (display.isWideOrUnfolded || display.isLandscapePhone);

  const clampedLimit = Math.min(12, Math.max(1, Number(limit) || 5));
  const isGalleryStrip = bannerStyle === 'spotlight';
  const isPeekCarousel = bannerStyle === 'glass';

  const [containerWidth, setContainerWidth] = useState<number>(0);
  const [containerHeight, setContainerHeight] = useState<number>(0);

  const fallbackIsLandscape =
    useSideRail || display.isTv || display.isWideOrUnfolded || display.isLandscape;
  const isContainerLandscape =
    containerWidth > 0 && containerHeight > 0
      ? containerWidth / containerHeight >= 1.15
      : fallbackIsLandscape;

  const isClassicBanner = bannerStyle === 'classic';
  const isWideViewport =
    display.isTv ||
    display.isWideOrUnfolded ||
    display.isLandscape ||
    (!display.isCoverScreen &&
      (containerWidth >= 640 ||
        (containerWidth === 0 && typeof window !== 'undefined' && window.innerWidth >= 640)));
  const useWideClassicArtwork = isClassicBanner && isWideViewport;

  const wideItems = React.useMemo(() => {
    const withDistinctBanner = items.filter((it) => {
      const b = (it?.bannerUrl || '').trim();
      const p = (it?.posterUrl || '').trim();
      return Boolean(b && b !== p);
    });
    return withDistinctBanner.length > 0 ? withDistinctBanner : items;
  }, [items]);

  // "إطار المعرض" (spotlight) ignores portrait/landscape completely and always uses all posters.
  // "المسرح الكامل" (classic): vertical posters on phones (< 640px portrait), horizontal banners on wide/landscape/tablet/desktop/TV devices.
  const baseVisibleItems = isGalleryStrip
    ? items.slice(0, Math.max(clampedLimit, Math.min(items.length, 16)))
    : (useWideClassicArtwork || (!isClassicBanner && isContainerLandscape && !isPeekCarousel)
        ? wideItems
        : items
      ).slice(0, clampedLimit);
  const visibleItems = React.useMemo(() => {
    if (!nativeAdSlide || baseVisibleItems.length === 0) return baseVisibleItems;
    const out = [...baseVisibleItems];
    const insertAt = Math.min(out.length, 2);
    out.splice(insertAt, 0, nativeAdSlide);
    return out;
  }, [baseVisibleItems, nativeAdSlide]);
  const count = visibleItems.length;
  const hasMultiple = count > 1;
  const isManga = accent === 'manga';
  const durationSec = Math.max(2, Number(speedSeconds) || 5);

  // Seamless Infinite Track:
  // Single-slide styles: [last, ...items, first] (padCount = 1)
  // Glass Peek Carousel: [secondLast, last, ...items, first, second] (padCount = 2)
  const padCount = hasMultiple && !isGalleryStrip ? (isPeekCarousel ? 2 : 1) : 0;
  const trackItems = React.useMemo(() => {
    if (!hasMultiple || isGalleryStrip) return visibleItems;
    if (isPeekCarousel) {
      const prev2 = visibleItems[(count - 2 + count) % count];
      const prev1 = visibleItems[count - 1];
      const next1 = visibleItems[0];
      const next2 = visibleItems[1 % count];
      return [prev2, prev1, ...visibleItems, next1, next2];
    }
    return [visibleItems[count - 1], ...visibleItems, visibleItems[0]];
  }, [count, hasMultiple, isGalleryStrip, isPeekCarousel, visibleItems]);

  const [trackPos, setTrackPos] = useState<number>(padCount);
  const trackPosRef = useRef<number>(padCount);
  const [isDragging, setIsDragging] = useState(false);
  const [isPaused, setIsPaused] = useState(false);

  const viewportRef = useRef<HTMLDivElement>(null);
  const containerWidthRef = useRef<number>(0);
  const dragPreventClickRef = useRef(false);
  const animControlsRef = useRef<AnimationPlaybackControls | null>(null);
  const animRunIdRef = useRef<number>(0);
  const trackX = useMotionValue(0);

  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  const getGeometry = useCallback(
    (w: number) => {
      const safeW = Math.max(260, w);
      if (!isPeekCarousel) {
        return {
          cardWidth: safeW,
          gap: 0,
          itemStep: safeW,
          centerOffset: 0,
        };
      }
      const cardWidth = display.isShortLandscape
        ? 172
        : safeW < 520
        ? Math.min(272, Math.round(safeW * 0.72))
        : safeW < 900
        ? 296
        : display.isTv || display.isLargeDisplay
        ? 360
        : 324;
      const gap = safeW < 520 ? 12 : 18;
      const itemStep = cardWidth + gap;
      const centerOffset = (safeW - cardWidth) / 2;
      return { cardWidth, gap, itemStep, centerOffset };
    },
    [isPeekCarousel, display.isShortLandscape, display.isTv, display.isLargeDisplay],
  );

  const getTrackXForPos = useCallback(
    (pos: number, w: number) => {
      const g = getGeometry(w);
      return g.centerOffset - pos * g.itemStep;
    },
    [getGeometry],
  );

  const displayIdx = hasMultiple
    ? (((trackPos - padCount) % count) + count) % count
    : 0;

  const stopActiveAnimation = useCallback(() => {
    animRunIdRef.current += 1;
    if (animControlsRef.current) {
      animControlsRef.current.stop();
      animControlsRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (isGalleryStrip) return;
    const el = viewportRef.current;
    if (!el) return;

    const measure = () => {
      const rect = el.getBoundingClientRect();
      const w = rect.width || el.offsetWidth;
      const h = rect.height || el.offsetHeight;
      if (w > 0) {
        containerWidthRef.current = w;
        setContainerWidth(w);
        if (h > 0) setContainerHeight(h);
        stopActiveAnimation();
        trackX.set(getTrackXForPos(trackPosRef.current, w));
      }
    };

    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(measure);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [bannerStyle, count, getTrackXForPos, isGalleryStrip, stopActiveAnimation, trackX]);

  useEffect(() => {
    stopActiveAnimation();
    trackPosRef.current = padCount;
    setTrackPos(padCount);
    const w = containerWidthRef.current || viewportRef.current?.offsetWidth || 0;
    if (w > 0) {
      trackX.set(getTrackXForPos(padCount, w));
    }
  }, [count, bannerStyle, padCount, getTrackXForPos, stopActiveAnimation, trackX]);

  const animateToTrackPos = useCallback(
    (requestedPos: number, instant = false) => {
      if (!hasMultiple) return;
      const w =
        containerWidthRef.current ||
        viewportRef.current?.getBoundingClientRect().width ||
        (typeof window !== 'undefined' ? window.innerWidth : 375);

      stopActiveAnimation();

      const minPos = padCount - 1;
      const maxPos = count + padCount;

      let targetPos = requestedPos;
      if (trackPosRef.current >= maxPos && targetPos > maxPos) {
        trackPosRef.current = padCount;
        trackX.set(getTrackXForPos(padCount, w));
        targetPos = padCount + 1;
      } else if (trackPosRef.current <= minPos && targetPos < minPos) {
        trackPosRef.current = padCount + count - 1;
        trackX.set(getTrackXForPos(padCount + count - 1, w));
        targetPos = padCount + count - 2;
      }

      targetPos = Math.max(minPos, Math.min(maxPos, targetPos));
      trackPosRef.current = targetPos;
      setTrackPos(targetPos);

      if (instant || prefersReducedMotion) {
        const normalized =
          targetPos >= maxPos
            ? padCount
            : targetPos <= minPos
            ? padCount + count - 1
            : targetPos;
        trackPosRef.current = normalized;
        setTrackPos(normalized);
        trackX.set(getTrackXForPos(normalized, w));
        return;
      }

      const runId = animRunIdRef.current;
      const controls = animate(trackX, getTrackXForPos(targetPos, w), {
        duration: 0.5,
        ease: SLIDE_EASE,
      });
      animControlsRef.current = controls;

      controls.then(() => {
        if (animRunIdRef.current !== runId) return;
        animControlsRef.current = null;
        if (trackPosRef.current >= maxPos) {
          trackPosRef.current = padCount;
          trackX.set(getTrackXForPos(padCount, w));
          setTrackPos(padCount);
        } else if (trackPosRef.current <= minPos) {
          const wrapped = padCount + count - 1;
          trackPosRef.current = wrapped;
          trackX.set(getTrackXForPos(wrapped, w));
          setTrackPos(wrapped);
        }
      });
    },
    [count, getTrackXForPos, hasMultiple, padCount, prefersReducedMotion, stopActiveAnimation, trackX],
  );

  const goNext = useCallback(
    (e?: React.MouseEvent) => {
      e?.stopPropagation();
      if (!hasMultiple) return;
      animateToTrackPos(trackPosRef.current + 1);
    },
    [animateToTrackPos, hasMultiple],
  );

  const goPrev = useCallback(
    (e?: React.MouseEvent) => {
      e?.stopPropagation();
      if (!hasMultiple) return;
      animateToTrackPos(trackPosRef.current - 1);
    },
    [animateToTrackPos, hasMultiple],
  );

  const jumpToSlide = useCallback(
    (idx: number, e?: React.MouseEvent) => {
      e?.stopPropagation();
      if (!hasMultiple) return;
      const clamped = Math.max(0, Math.min(count - 1, idx));
      animateToTrackPos(clamped + padCount);
    },
    [animateToTrackPos, count, hasMultiple, padCount],
  );

  // Endless Auto-Advance (disabled for Gallery Frame CSS marquee)
  useEffect(() => {
    if (isGalleryStrip || !hasMultiple || isDragging || isPaused) return;
    const timer = setInterval(() => {
      animateToTrackPos(trackPosRef.current + 1);
    }, durationSec * 1000);
    return () => clearInterval(timer);
  }, [animateToTrackPos, durationSec, hasMultiple, isDragging, isGalleryStrip, isPaused]);

  // Fire Start.io native ad impression once when the ad slide is visible
  useEffect(() => {
    if (isGalleryStrip) {
      if (nativeAdSlide?.nativeAdId && !trackedNativeAdIdsRef.current.has(nativeAdSlide.nativeAdId)) {
        trackedNativeAdIdsRef.current.add(nativeAdSlide.nativeAdId);
        triggerStartIoNativeAdImpression(nativeAdSlide.nativeAdId);
      }
      return;
    }
    const current = visibleItems[displayIdx];
    if (current?.isNativeAd && current.nativeAdId && !trackedNativeAdIdsRef.current.has(current.nativeAdId)) {
      trackedNativeAdIdsRef.current.add(current.nativeAdId);
      triggerStartIoNativeAdImpression(current.nativeAdId);
    }
  }, [displayIdx, isGalleryStrip, nativeAdSlide, visibleItems]);

  const handleActivateItem = useCallback(
    (item: HeroBannerItem) => {
      if (item.isNativeAd) {
        triggerStartIoNativeAdClick(item.nativeAdId);
        return;
      }
      onItemClick(item);
    },
    [onItemClick],
  );

  if (count === 0) return null;

  const getBackdropSrc = (item: HeroBannerItem) =>
    item.bannerUrl || item.posterUrl || '';

  const getPosterSrc = (item: HeroBannerItem) =>
    item.posterUrl || item.bannerUrl || '';

  const buildMetaParts = (item: HeroBannerItem) => {
    const parts: string[] = [];
    if (item.originLabel) parts.push(item.originLabel);
    if (item.chaptersCount) parts.push(`${item.chaptersCount} فصل`);
    if (item.genres && item.genres.length > 0) {
      parts.push(item.genres.slice(0, 2).join(' · '));
    }
    return parts;
  };

  const renderKickerText = (item: HeroBannerItem, logicalIdx: number) => {
    if (item.isNativeAd) {
      return `إعلان · ${item.nativeAdCta || 'محتوى ممول'}`;
    }
    const source = item.badgeText || modeLabel || (isManga ? 'الأكثر قراءة' : 'المختارات');
    return `${formatSlideIndex(logicalIdx)} / ${formatSlideIndex(count - 1)} · ${source}`;
  };

  const handleDragStart = () => {
    if (!hasMultiple) return;
    stopActiveAnimation();
    const w = containerWidthRef.current || viewportRef.current?.offsetWidth || 375;
    if (trackPosRef.current >= count + padCount) {
      trackPosRef.current = padCount;
      trackX.set(getTrackXForPos(padCount, w));
      setTrackPos(padCount);
    } else if (trackPosRef.current <= padCount - 1) {
      const wrapped = padCount + count - 1;
      trackPosRef.current = wrapped;
      trackX.set(getTrackXForPos(wrapped, w));
      setTrackPos(wrapped);
    }
    setIsDragging(true);
    dragPreventClickRef.current = false;
  };

  const handleDrag = (_: any, info: { offset: { x: number } }) => {
    if (Math.abs(info.offset.x) > 8) {
      dragPreventClickRef.current = true;
    }
  };

  const handleDragEnd = (
    _: any,
    info: { offset: { x: number }; velocity: { x: number } },
  ) => {
    setIsDragging(false);
    const w = containerWidthRef.current || viewportRef.current?.offsetWidth || 375;
    const { itemStep } = getGeometry(w);
    const threshold = Math.min(itemStep * 0.18, 56);

    if (info.offset.x < -threshold || info.velocity.x < -260) {
      animateToTrackPos(trackPosRef.current + 1);
    } else if (info.offset.x > threshold || info.velocity.x > 260) {
      animateToTrackPos(trackPosRef.current - 1);
    } else {
      animateToTrackPos(trackPosRef.current);
    }

    setTimeout(() => {
      dragPreventClickRef.current = false;
    }, 60);
  };

  const effectiveWidth =
    containerWidth || (typeof window !== 'undefined' ? window.innerWidth : 1000);
  const geo = getGeometry(effectiveWidth);

  const trackDragProps = hasMultiple
    ? {
        drag: 'x' as const,
        style: { x: trackX },
        dragConstraints: {
          left: getTrackXForPos(count + padCount, effectiveWidth),
          right: getTrackXForPos(padCount - 1, effectiveWidth),
        },
        dragElastic: 0.08,
        dragMomentum: false,
        onDragStart: handleDragStart,
        onDrag: handleDrag,
        onDragEnd: handleDragEnd,
      }
    : isPeekCarousel
    ? { style: { x: getTrackXForPos(0, effectiveWidth) } }
    : {};

  const renderProgressBars = (className = '') => {
    if (!hasMultiple) return null;
    return (
      <div className={`flex items-center gap-1 ${className}`}>
        {visibleItems.map((_, idx) => {
          const isActive = idx === displayIdx;
          return (
            <button
              key={`prog-${idx}`}
              type="button"
              aria-label={`شريحة ${idx + 1}`}
              onClick={(e) => jumpToSlide(idx, e)}
              className="py-2 px-0.5 cursor-pointer group/dot flex items-center"
            >
              <span
                className={`relative block h-[3px] rounded-full overflow-hidden transition-all duration-300 ${
                  isActive
                    ? 'w-7 sm:w-9 bg-white/25'
                    : 'w-2 sm:w-2.5 bg-white/30 group-hover/dot:bg-white/60'
                }`}
              >
                {isActive && (
                  <motion.span
                    key={`fill-${displayIdx}-${isPaused || isDragging ? 'paused' : 'run'}`}
                    initial={{ scaleX: isPaused || isDragging ? 0.35 : 0 }}
                    animate={{ scaleX: isPaused || isDragging ? 0.35 : 1 }}
                    transition={
                      isPaused || isDragging
                        ? { duration: 0.15 }
                        : { duration: durationSec, ease: 'linear' }
                    }
                    className={`absolute inset-0 origin-right rounded-full ${
                      isManga ? 'bg-amber-400' : 'bg-[#FF1744]'
                    }`}
                  />
                )}
              </span>
            </button>
          );
        })}
      </div>
    );
  };

  const renderDesktopArrows = (insetClass = 'right-4 left-4') => {
    if (!hasMultiple) return null;
    const visibilityClass =
      display.isTv || display.isRemoteMode
        ? 'flex opacity-85 hover:opacity-100 focus:opacity-100'
        : 'hidden md:flex opacity-0 group-hover/banner:opacity-100 focus-visible:opacity-100';
    return (
      <>
        <button
          type="button"
          onClick={goPrev}
          aria-label="الشريحة السابقة"
          className={`${visibilityClass} absolute ${insetClass.split(' ')[0]} top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-black/65 hover:bg-black/90 text-white shadow-lg items-center justify-center transition-opacity duration-200 cursor-pointer`}
        >
          <ChevronRight size={20} />
        </button>
        <button
          type="button"
          onClick={goNext}
          aria-label="الشريحة التالية"
          className={`${visibilityClass} absolute ${insetClass.split(' ')[1]} top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-black/65 hover:bg-black/90 text-white shadow-lg items-center justify-center transition-opacity duration-200 cursor-pointer`}
        >
          <ChevronLeft size={20} />
        </button>
      </>
    );
  };

  // Inner top clearance when banner bleeds behind floating mobile Home / Manga controls
  const homeOverlayTopPad =
    isHomeMode && !useSideRail && !display.isTv
      ? 'pt-[calc(var(--cutout-band-top,2.75rem)+0.85rem)]'
      : display.isShortLandscape
      ? 'pt-3'
      : 'pt-[calc(var(--safe-top,0px)+1.5rem)] sm:pt-[calc(var(--safe-top,0px)+2rem)]';

  // ===========================================================================
  // STYLE 1: CLASSIC FULL-BLEED CINEMA STAGE (LARGEST / TALLEST SHOWCASE)
  // - Edge-to-edge top-0 full-bleed grand cinema stage with rich bottom vignette
  // ===========================================================================
  if (bannerStyle === 'classic') {
    return (
      <section
        ref={viewportRef}
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
        className="theme-keep-dark relative overflow-hidden w-full select-none touch-pan-y group/banner bg-[#09090d]"
      >
        <motion.div
          {...trackDragProps}
          className={`flex w-full will-change-transform ${
            hasMultiple ? 'cursor-grab active:cursor-grabbing' : ''
          }`}
          dir="ltr"
        >
          {trackItems.map((item, rawIdx) => {
            const logicalIdx = hasMultiple
              ? (((rawIdx - padCount) % count) + count) % count
              : 0;
            const isNear =
              !hasMultiple ||
              logicalIdx === displayIdx ||
              (logicalIdx + 1) % count === displayIdx ||
              (displayIdx + 1) % count === logicalIdx;
            const slideLoading: 'eager' | 'lazy' = isNear ? 'eager' : 'lazy';
            const slideFetchPriority: 'high' | 'auto' =
              logicalIdx === displayIdx ? 'high' : 'auto';
            const metaParts = buildMetaParts(item);

            return (
              <div
                key={`classic-${item._id}-${rawIdx}`}
                onClick={() => {
                  if (dragPreventClickRef.current) return;
                  handleActivateItem(item);
                }}
                dir="rtl"
                tabIndex={logicalIdx === displayIdx ? 0 : -1}
                data-tv-focusable="true"
                className={`theme-keep-dark w-full flex-[0_0_100%] cursor-pointer relative overflow-hidden ${
                  display.isCoverScreen
                    ? 'h-[345px]'
                    : display.isShortLandscape
                    ? 'h-[235px]'
                    : display.isTv || display.isLargeDisplay
                    ? 'h-[500px] lg:h-[570px] xl:h-[600px]'
                    : useWideClassicArtwork
                    ? 'h-[320px] sm:h-[395px] md:h-[470px] lg:h-[535px]'
                    : 'h-[470px]'
                }`}
              >
                <UniformCinemaArtwork
                  item={item}
                  isLandscape={useWideClassicArtwork}
                  loading={slideLoading}
                  fetchPriority={slideFetchPriority}
                />
                {/* Top & bottom cinema scrims for crisp floating header and title legibility */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/62 via-black/20 to-transparent z-[5]"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-[#09090d] via-black/52 to-transparent z-[5]"
                />

                <div
                  className="absolute inset-x-0 bottom-0 z-10 pt-14 pb-8 sm:pb-11 px-4 sm:px-8 md:px-12"
                  style={{ textShadow: '0 2px 14px rgba(0,0,0,0.98), 0 0 24px rgba(0,0,0,0.92), 0 1px 4px rgba(0,0,0,0.95)' }}
                >
                  <div className="max-w-7xl mx-auto">
                    <div className="max-w-xl space-y-1.5 sm:space-y-2.5">
                      <p
                        className={`text-[11px] sm:text-xs font-bold tracking-wide tabular-nums ${
                          isManga ? 'text-amber-300' : 'text-rose-300'
                        }`}
                      >
                        {renderKickerText(item, logicalIdx)}
                      </p>

                      <h2 className="text-xl sm:text-3xl md:text-[2.5rem] font-black text-white leading-[1.16] line-clamp-2 [text-wrap:balance] drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]">
                        {(() => {
                          const displayTitle = item.isNativeAd
                            ? item.title
                            : getUnifiedWorkTitle(item, 'Anime');
                          return <LongPressCopy text={displayTitle}>{displayTitle}</LongPressCopy>;
                        })()}
                      </h2>

                      {item.isNativeAd && item.nativeAdDescription && (
                        <p className="text-xs sm:text-sm text-neutral-200 line-clamp-2 max-w-lg">
                          {item.nativeAdDescription}
                        </p>
                      )}

                      <div className="flex items-center flex-wrap gap-x-2 gap-y-1 text-xs sm:text-[13px] text-neutral-100 font-semibold tabular-nums">
                        {item.rating && item.rating > 0 ? (
                          <span className="inline-flex items-center gap-1 text-yellow-400 font-bold">
                            <Star size={13} fill="currentColor" />
                            {Number(item.rating).toFixed(1)}
                          </span>
                        ) : null}
                        {metaParts.map((part, pIdx) => (
                          <React.Fragment key={pIdx}>
                            {(pIdx > 0 || (item.rating && item.rating > 0)) && (
                              <span className="text-neutral-300" aria-hidden="true">
                                ·
                              </span>
                            )}
                            <span className="truncate max-w-[160px] sm:max-w-xs">{part}</span>
                          </React.Fragment>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </motion.div>

        {renderDesktopArrows('right-4 left-4')}

        {hasMultiple && (
          <div className="absolute bottom-2.5 inset-x-0 z-30 flex justify-center pointer-events-auto">
            {renderProgressBars()}
          </div>
        )}
      </section>
    );
  }

  // ===========================================================================
  // STYLE 2: EDITORIAL FULL-BLEED BACKDROP + CRISP POSTER (COMPACT-MEDIUM HEIGHT)
  // - Full-bleed edge-to-edge top cover seamlessly reaching top-0
  // - Compact, fast-scanning editorial showcase clearly smaller than Classic & Spotlight
  // ===========================================================================
  if (bannerStyle === 'split') {
    return (
      <section
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
        className="theme-keep-dark w-full select-none bg-[#09090d]"
      >
        <div
          ref={viewportRef}
          className="theme-keep-dark relative w-full overflow-hidden bg-[#0b0b10] shadow-2xl touch-pan-y group/banner"
        >
          <motion.div
            {...trackDragProps}
            className={`flex w-full will-change-transform ${
              hasMultiple ? 'cursor-grab active:cursor-grabbing' : ''
            }`}
            dir="ltr"
          >
            {trackItems.map((item, rawIdx) => {
              const logicalIdx = hasMultiple
                ? (((rawIdx - padCount) % count) + count) % count
                : 0;
              const isNear =
                !hasMultiple ||
                logicalIdx === displayIdx ||
                (logicalIdx + 1) % count === displayIdx ||
                (displayIdx + 1) % count === logicalIdx;
              const slideLoading: 'eager' | 'lazy' = isNear ? 'eager' : 'lazy';
              const slideFetchPriority: 'high' | 'auto' =
                logicalIdx === displayIdx ? 'high' : 'auto';
              const metaParts = buildMetaParts(item);

              return (
                <div
                  key={`split-${item._id}-${rawIdx}`}
                  onClick={() => {
                    if (dragPreventClickRef.current) return;
                    handleActivateItem(item);
                  }}
                  dir="rtl"
                  tabIndex={logicalIdx === displayIdx ? 0 : -1}
                  data-tv-focusable="true"
                  className={`w-full flex-[0_0_100%] cursor-pointer relative overflow-hidden flex items-end ${
                    display.isCoverScreen
                      ? 'min-h-[250px]'
                      : display.isShortLandscape
                      ? 'min-h-[215px]'
                      : display.isTv || display.isLargeDisplay
                      ? 'min-h-[380px] lg:min-h-[420px]'
                      : 'min-h-[305px] sm:min-h-[315px] md:min-h-[340px] lg:min-h-[360px]'
                  }`}
                >
                  {/* Full-Bleed Crisp Cover Artwork Reaching Screen Top */}
                  <div className="absolute inset-0 pointer-events-none overflow-hidden">
                    <EditorialCoverBackdrop
                      bannerUrl={item.bannerUrl}
                      posterUrl={item.posterUrl}
                      loading={slideLoading}
                      fetchPriority={slideFetchPriority === 'high' ? 'auto' : 'low'}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#09090d] via-black/48 to-black/26" />
                    <div className="absolute inset-0 bg-gradient-to-l from-black/68 via-black/28 to-transparent" />
                  </div>

                  {/* Crisp Foreground Poster + Editorial Typography */}
                  <div
                    className={`relative z-10 w-full max-w-7xl mx-auto px-4 sm:px-8 md:px-10 ${homeOverlayTopPad} pb-8 sm:pb-10 flex items-center gap-4 sm:gap-7 md:gap-9`}
                    style={{ textShadow: '0 2px 12px rgba(0,0,0,0.95), 0 1px 4px rgba(0,0,0,0.9)' }}
                  >
                    <div
                      className={`relative ${
                        display.isCoverScreen ? 'w-22' : 'w-26 sm:w-32 md:w-38'
                      } aspect-[2/3] rounded-2xl overflow-hidden shadow-[0_20px_44px_rgba(0,0,0,0.88)] shrink-0 bg-neutral-950`}
                    >
                      <BannerImage
                        src={getPosterSrc(item)}
                        alt={item.isNativeAd ? item.title : getUnifiedWorkTitle(item, 'Anime')}
                        fallbackTitle={item.isNativeAd ? item.title : getUnifiedWorkTitle(item, 'Anime')}
                        loading={slideLoading}
                        fetchPriority={slideFetchPriority}
                        className="w-full h-full object-cover"
                      />
                    </div>

                    <div className="flex-1 min-w-0 flex flex-col justify-center gap-1.5 sm:gap-2.5 text-right">
                      <p
                        className={`text-[11px] sm:text-xs font-bold tabular-nums drop-shadow ${
                          isManga ? 'text-amber-300' : 'text-rose-300'
                        }`}
                      >
                        {renderKickerText(item, logicalIdx)}
                      </p>

                      <h2 className="text-lg sm:text-2xl md:text-[1.9rem] font-black text-white leading-snug line-clamp-2 [text-wrap:balance] drop-shadow">
                        {(() => {
                          const displayTitle = item.isNativeAd
                            ? item.title
                            : getUnifiedWorkTitle(item, 'Anime');
                          return <LongPressCopy text={displayTitle}>{displayTitle}</LongPressCopy>;
                        })()}
                      </h2>

                      {item.isNativeAd && item.nativeAdDescription && (
                        <p className="text-xs text-neutral-200 line-clamp-2 max-w-md">
                          {item.nativeAdDescription}
                        </p>
                      )}

                      <div className="flex items-center flex-wrap gap-x-2 gap-y-1 text-xs sm:text-[13px] text-neutral-100 font-semibold tabular-nums">
                        {item.rating && item.rating > 0 ? (
                          <span className="inline-flex items-center gap-1 text-yellow-400 font-bold">
                            <Star size={13} fill="currentColor" />
                            {Number(item.rating).toFixed(1)}
                          </span>
                        ) : null}
                        {metaParts.map((part, pIdx) => (
                          <React.Fragment key={pIdx}>
                            {(pIdx > 0 || (item.rating && item.rating > 0)) && (
                              <span className="text-neutral-300" aria-hidden="true">
                                ·
                              </span>
                            )}
                            <span className="truncate max-w-[160px] sm:max-w-xs">{part}</span>
                          </React.Fragment>
                        ))}
                      </div>

                      {!item.isNativeAd && item.status && (
                        <p className="text-[11px] text-neutral-300 font-medium">
                          {item.status}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </motion.div>

          {renderDesktopArrows('right-3 left-3')}

          {hasMultiple && (
            <div className="absolute bottom-2 inset-x-0 z-30 flex justify-center pointer-events-auto">
              {renderProgressBars()}
            </div>
          )}
        </div>
      </section>
    );
  }

  // ===========================================================================
  // STYLE 3: CONTINUOUS PORTRAIT PEEK GLASS CAROUSEL (LARGE PORTRAIT DECK)
  // - Full-bleed atmospheric backdrop reaching top-0 behind floating header buttons
  // - Spacious 3:4 portrait showcase cards giving substantial presence
  // ===========================================================================
  if (bannerStyle === 'glass') {
    const activeBackdrop = getBackdropSrc(visibleItems[displayIdx] || visibleItems[0]);

    return (
      <section
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
        className={`theme-keep-dark relative w-full overflow-hidden ${homeOverlayTopPad} pb-3 select-none bg-[#09090d]`}
      >
        {/* Full-Bleed Atmospheric Cover Backdrop Reaching top: 0 Behind Floating Header Controls */}
        {activeBackdrop && (
          <div className="absolute inset-0 pointer-events-none overflow-hidden">
            <img
              src={activeBackdrop}
              alt=""
              decoding="async"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-center opacity-35 transition-opacity duration-500"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-black/35 to-black/95" />
          </div>
        )}

        <div className="relative z-10 app-shell-container space-y-2.5">
          <div
            ref={viewportRef}
            className="relative overflow-hidden touch-pan-y group/banner py-1.5"
          >
            <motion.div
              {...trackDragProps}
              style={{
                ...(trackDragProps as any).style,
                gap: `${geo.gap}px`,
              }}
              className={`flex items-center will-change-transform ${
                hasMultiple ? 'cursor-grab active:cursor-grabbing' : ''
              }`}
              dir="ltr"
            >
              {trackItems.map((item, rawIdx) => {
                const logicalIdx = hasMultiple
                  ? (((rawIdx - padCount) % count) + count) % count
                  : 0;
                const isCentered = !hasMultiple || logicalIdx === displayIdx;
                const isNear =
                  !hasMultiple ||
                  logicalIdx === displayIdx ||
                  (logicalIdx + 1) % count === displayIdx ||
                  (displayIdx + 1) % count === logicalIdx;
                const metaParts = buildMetaParts(item);

                return (
                  <div
                    key={`glass-${item._id}-${rawIdx}`}
                    onClick={() => {
                      if (dragPreventClickRef.current) return;
                      if (!isCentered && hasMultiple) {
                        jumpToSlide(logicalIdx);
                      } else {
                        handleActivateItem(item);
                      }
                    }}
                    style={{ width: `${geo.cardWidth}px` }}
                    dir="rtl"
                    className={`theme-keep-dark shrink-0 cursor-pointer relative aspect-[3/4] rounded-[24px] overflow-hidden transition-[transform,opacity,box-shadow] duration-300 bg-neutral-900 ${
                      isCentered
                        ? isManga
                          ? 'scale-100 opacity-100 shadow-[0_24px_54px_rgba(0,0,0,0.82),0_0_0_1px_rgba(251,191,36,0.35)] z-10'
                          : 'scale-100 opacity-100 shadow-[0_24px_54px_rgba(0,0,0,0.82)] z-10'
                        : 'scale-[0.88] opacity-80 hover:opacity-100 shadow-[0_12px_28px_rgba(0,0,0,0.55)]'
                    }`}
                  >
                    <BannerImage
                      src={getPosterSrc(item)}
                      alt={item.isNativeAd ? item.title : getUnifiedWorkTitle(item, 'Anime')}
                      fallbackTitle={item.isNativeAd ? item.title : getUnifiedWorkTitle(item, 'Anime')}
                      loading={isNear ? 'eager' : 'lazy'}
                      fetchPriority={isCentered ? 'high' : 'auto'}
                      className="w-full h-full object-cover pointer-events-none select-none"
                    />

                    <div
                      className="absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/92 via-black/68 to-transparent pt-8 px-3.5 pb-3 space-y-1"
                      style={{ textShadow: '0 1px 6px rgba(0,0,0,0.95)' }}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-bold tabular-nums">
                        <span className={isManga ? 'text-amber-300' : 'text-rose-300'}>
                          {renderKickerText(item, logicalIdx)}
                        </span>
                        {item.rating && item.rating > 0 ? (
                          <span className="inline-flex items-center gap-1 text-yellow-400 shrink-0">
                            <Star size={11} fill="currentColor" />
                            {Number(item.rating).toFixed(1)}
                          </span>
                        ) : null}
                      </div>

                      <h2 className="text-sm sm:text-base font-black text-white line-clamp-1 [text-wrap:balance]">
                        {(() => {
                          const displayTitle = item.isNativeAd
                            ? item.title
                            : getUnifiedWorkTitle(item, 'Anime');
                          return <LongPressCopy text={displayTitle}>{displayTitle}</LongPressCopy>;
                        })()}
                      </h2>

                      {metaParts.length > 0 && (
                        <p className="text-[11px] text-neutral-300 truncate">
                          {metaParts.join(' · ')}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </motion.div>

            {renderDesktopArrows('right-4 left-4')}
          </div>

          {hasMultiple && (
            <div className="flex justify-center">
              {renderProgressBars()}
            </div>
          )}
        </div>
      </section>
    );
  }

  // ===========================================================================
  // STYLE 4: GALLERY FRAME ("إطار المعرض")
  // - Tightly bonded vertical posters (gap-0, zero separation)
  // - Real scrollable horizontal strip with continuous smooth auto-scroll
  // - Completely ignores portrait vs landscape orientation of the banner/device
  // ===========================================================================
  const galleryHeightClass = display.isCoverScreen
    ? 'h-[290px]'
    : display.isShortLandscape
    ? 'h-[225px]'
    : display.isTv || display.isLargeDisplay
    ? 'h-[470px] lg:h-[540px] xl:h-[560px]'
    : 'h-[390px] sm:h-[430px] md:h-[470px] lg:h-[510px]';

  return (
    <GalleryMarqueeStrip
      items={visibleItems}
      isManga={isManga}
      speedSeconds={durationSec}
      heightClass={galleryHeightClass}
      prefersReducedMotion={prefersReducedMotion}
      onItemClick={handleActivateItem}
    />
  );
}
