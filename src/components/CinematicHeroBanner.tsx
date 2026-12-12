import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, useMotionValue, animate, type AnimationPlaybackControls } from 'motion/react';
import { Star, ChevronLeft, ChevronRight, Film, ArrowUpLeft } from 'lucide-react';
import { useDeviceDisplay } from '../hooks/useDeviceDisplay';
import { LongPressCopy } from './LongPressCopy';
import type { BannerStyle } from '../types/platformConfig';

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
}

interface CinematicHeroBannerProps {
  items: HeroBannerItem[];
  bannerStyle?: BannerStyle;
  accent?: 'anime' | 'manga';
  limit?: number;
  speedSeconds?: number;
  modeLabel?: string;
  isHomeMode?: boolean;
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
}: {
  src?: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
  loading?: 'eager' | 'lazy';
  fetchPriority?: 'high' | 'low' | 'auto';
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
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

function formatSlideIndex(idx: number): string {
  return String(idx + 1).padStart(2, '0');
}

function hasGenuineWideBanner(item: HeroBannerItem): boolean {
  const b = (item.bannerUrl || '').trim();
  const p = (item.posterUrl || '').trim();
  return Boolean(b && b !== p);
}

/**
 * Uniform full-bleed cinema visual layer:
 * Every slide renders with the exact same edge-less full-bleed silhouette
 * (no switching between cinema style and card-box style mid-carousel).
 */
function UniformCinemaArtwork({
  item,
  loading = 'lazy',
  fetchPriority = 'auto',
}: {
  item: HeroBannerItem;
  loading?: 'eager' | 'lazy';
  fetchPriority?: 'high' | 'low' | 'auto';
}) {
  const wide = hasGenuineWideBanner(item);
  const posterSrc = item.posterUrl || item.bannerUrl || '';
  const wideSrc = wide ? item.bannerUrl || posterSrc : posterSrc;

  return (
    <>
      {/* Mobile (< 640px): Ambient blurred edge-to-edge backdrop + full contained artwork */}
      <BannerImage
        src={posterSrc}
        alt=""
        loading={loading}
        fetchPriority="low"
        className="sm:hidden absolute inset-0 w-full h-full object-cover object-center scale-110 blur-xl brightness-[0.38] saturate-125 pointer-events-none select-none"
      />
      <BannerImage
        src={posterSrc}
        alt={item.title}
        fallbackTitle={item.title}
        loading={loading}
        fetchPriority={fetchPriority}
        className="sm:hidden absolute inset-0 z-[1] w-full h-full object-contain object-center brightness-105 saturate-105 pointer-events-none select-none"
      />
      {/* Tablet & Desktop (>= 640px): Ambient blurred backdrop + full contained wide banner or poster */}
      <BannerImage
        src={wideSrc}
        alt=""
        loading={loading}
        fetchPriority="low"
        className="hidden sm:block absolute inset-0 w-full h-full object-cover object-center scale-110 blur-xl brightness-[0.38] saturate-125 pointer-events-none select-none"
      />
      <BannerImage
        src={wideSrc}
        alt={item.title}
        fallbackTitle={item.title}
        loading={loading}
        fetchPriority={fetchPriority}
        className="hidden sm:block absolute inset-0 z-[1] w-full h-full object-contain object-center brightness-105 saturate-105 pointer-events-none select-none"
      />
    </>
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
  onItemClick,
}: CinematicHeroBannerProps) {
  const display = useDeviceDisplay();
  const useSideRail =
    !display.isTv &&
    !display.isTabletopPosture &&
    !display.isCoverScreen &&
    (display.isWideOrUnfolded || display.isLandscapePhone);

  const clampedLimit = Math.min(10, Math.max(1, Number(limit) || 5));
  const visibleItems = items.slice(0, clampedLimit);
  const count = visibleItems.length;
  const hasMultiple = count > 1;
  const isManga = accent === 'manga';
  const durationSec = Math.max(2, Number(speedSeconds) || 5);
  const isPeekCarousel = bannerStyle === 'glass';

  // Seamless Infinite Track:
  // Single-slide styles: [last, ...items, first] (padCount = 1)
  // Glass Peek Carousel: [secondLast, last, ...items, first, second] (padCount = 2)
  const padCount = hasMultiple ? (isPeekCarousel ? 2 : 1) : 0;
  const trackItems = React.useMemo(() => {
    if (!hasMultiple) return visibleItems;
    if (isPeekCarousel) {
      const prev2 = visibleItems[(count - 2 + count) % count];
      const prev1 = visibleItems[count - 1];
      const next1 = visibleItems[0];
      const next2 = visibleItems[1 % count];
      return [prev2, prev1, ...visibleItems, next1, next2];
    }
    return [visibleItems[count - 1], ...visibleItems, visibleItems[0]];
  }, [count, hasMultiple, isPeekCarousel, visibleItems]);

  const [trackPos, setTrackPos] = useState<number>(padCount);
  const trackPosRef = useRef<number>(padCount);
  const [isDragging, setIsDragging] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [containerWidth, setContainerWidth] = useState<number>(0);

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
    const el = viewportRef.current;
    if (!el) return;

    const measure = () => {
      const w = el.getBoundingClientRect().width || el.offsetWidth;
      if (w > 0) {
        containerWidthRef.current = w;
        setContainerWidth(w);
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
  }, [bannerStyle, count, getTrackXForPos, stopActiveAnimation, trackX]);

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

  // Endless Auto-Advance
  useEffect(() => {
    if (!hasMultiple || isDragging || isPaused) return;
    const timer = setInterval(() => {
      animateToTrackPos(trackPosRef.current + 1);
    }, durationSec * 1000);
    return () => clearInterval(timer);
  }, [animateToTrackPos, durationSec, hasMultiple, isDragging, isPaused]);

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
          className={`${visibilityClass} absolute ${insetClass.split(' ')[0]} top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-black/75 hover:bg-black/95 border border-white/15 text-white items-center justify-center transition-opacity duration-200 cursor-pointer`}
        >
          <ChevronRight size={20} />
        </button>
        <button
          type="button"
          onClick={goNext}
          aria-label="الشريحة التالية"
          className={`${visibilityClass} absolute ${insetClass.split(' ')[1]} top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-black/75 hover:bg-black/95 border border-white/15 text-white items-center justify-center transition-opacity duration-200 cursor-pointer`}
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

  const topControlScrim = (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-x-0 top-0 z-10 bg-gradient-to-b ${
        isHomeMode && !useSideRail
          ? 'h-24 from-black/60 via-black/22 to-transparent'
          : 'h-16 from-black/45 via-black/15 to-transparent'
      }`}
    />
  );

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
                  onItemClick(item);
                }}
                dir="rtl"
                tabIndex={logicalIdx === displayIdx ? 0 : -1}
                data-tv-focusable="true"
                className={`theme-keep-dark w-full flex-[0_0_100%] cursor-pointer relative overflow-hidden ${
                  display.isCoverScreen
                    ? 'h-[325px]'
                    : display.isShortLandscape
                    ? 'h-[235px]'
                    : display.isTv || display.isLargeDisplay
                    ? 'h-[500px] lg:h-[570px] xl:h-[600px]'
                    : isHomeMode && !useSideRail
                    ? 'h-[500px] sm:h-[440px] md:h-[490px] lg:h-[540px]'
                    : 'h-[450px] sm:h-[410px] md:h-[455px] lg:h-[495px]'
                }`}
              >
                <UniformCinemaArtwork
                  item={item}
                  loading={slideLoading}
                  fetchPriority={slideFetchPriority}
                />

                {topControlScrim}

                <div
                  className="absolute inset-x-0 bottom-0 z-10 pt-14 pb-8 sm:pb-11 px-4 sm:px-8 md:px-12 bg-gradient-to-t from-black/88 via-black/45 to-transparent"
                  style={{ textShadow: '0 2px 12px rgba(0,0,0,0.95), 0 1px 4px rgba(0,0,0,0.9)' }}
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
                        <LongPressCopy text={item.title}>{item.title}</LongPressCopy>
                      </h2>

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
                    onItemClick(item);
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
                  {/* Full-Bleed Artwork Reaching Screen Top */}
                  <div className="absolute inset-0 pointer-events-none overflow-hidden">
                    <BannerImage
                      src={getBackdropSrc(item)}
                      alt=""
                      loading={slideLoading}
                      fetchPriority={slideFetchPriority === 'high' ? 'auto' : 'low'}
                      className="w-full h-full object-cover object-[center_20%] blur-[3px] scale-105 saturate-115"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/35" />
                  </div>

                  {topControlScrim}

                  {/* Crisp Foreground Poster + Editorial Typography */}
                  <div
                    className={`relative z-10 w-full max-w-7xl mx-auto px-4 sm:px-8 md:px-10 ${homeOverlayTopPad} pb-8 sm:pb-10 flex items-center gap-4 sm:gap-7 md:gap-9`}
                    style={{ textShadow: '0 2px 12px rgba(0,0,0,0.95), 0 1px 4px rgba(0,0,0,0.9)' }}
                  >
                    <div
                      className={`relative ${
                        display.isCoverScreen ? 'w-22' : 'w-26 sm:w-32 md:w-38'
                      } aspect-[2/3] rounded-2xl overflow-hidden ring-1 ring-white/25 shadow-[0_18px_40px_rgba(0,0,0,0.85)] shrink-0 bg-neutral-950`}
                    >
                      <BannerImage
                        src={getPosterSrc(item)}
                        alt=""
                        loading={slideLoading}
                        fetchPriority="low"
                        className="absolute inset-0 w-full h-full object-cover object-center scale-110 blur-lg brightness-[0.42] saturate-125 pointer-events-none select-none"
                      />
                      <BannerImage
                        src={getPosterSrc(item)}
                        alt={item.title}
                        fallbackTitle={item.title}
                        loading={slideLoading}
                        fetchPriority={slideFetchPriority}
                        className="relative z-[1] w-full h-full object-contain object-center"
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
                        <LongPressCopy text={item.title}>{item.title}</LongPressCopy>
                      </h2>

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

                      {item.status && (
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
              className="w-full h-full object-cover object-[center_20%] scale-110 blur-lg saturate-125 opacity-60 transition-opacity duration-500"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-black/15 to-black/90" />
          </div>
        )}

        {topControlScrim}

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
                        onItemClick(item);
                      }
                    }}
                    style={{ width: `${geo.cardWidth}px` }}
                    dir="rtl"
                    className={`theme-keep-dark shrink-0 cursor-pointer relative aspect-[3/4] rounded-[24px] overflow-hidden border transition-[transform,opacity,border-color,box-shadow] duration-300 bg-neutral-900 ${
                      isCentered
                        ? isManga
                          ? 'scale-100 opacity-100 border-amber-400/50 shadow-[0_22px_50px_rgba(0,0,0,0.75)] z-10'
                          : 'scale-100 opacity-100 border-white/25 shadow-[0_22px_50px_rgba(0,0,0,0.75)] z-10'
                        : 'scale-[0.88] opacity-85 border-white/10 hover:opacity-100'
                    }`}
                  >
                    <BannerImage
                      src={getPosterSrc(item)}
                      alt=""
                      loading={isNear ? 'eager' : 'lazy'}
                      fetchPriority="low"
                      className="absolute inset-0 w-full h-full object-cover object-center scale-110 blur-lg brightness-[0.42] saturate-125 pointer-events-none select-none"
                    />
                    <BannerImage
                      src={getPosterSrc(item)}
                      alt={item.title}
                      fallbackTitle={item.title}
                      loading={isNear ? 'eager' : 'lazy'}
                      fetchPriority={isCentered ? 'high' : 'auto'}
                      className="relative z-[1] w-full h-full object-contain object-center pointer-events-none select-none"
                    />

                    <div
                      className="absolute inset-x-0 bottom-0 z-10 bg-black/82 border-t border-white/15 px-3.5 py-2.5 space-y-1"
                      style={{ textShadow: '0 1px 4px rgba(0,0,0,0.9)' }}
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
                        <LongPressCopy text={item.title}>{item.title}</LongPressCopy>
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
  // STYLE 4: ARCHITECTURAL GALLERY STAGE + INTEGRATED COVER STRIP DOCK
  // - Distinct two-part editorial showcase (Framed 16:9 / 16:10 Gallery Window
  //   with studio art-mount fallback + crisp info column + integrated bottom cover strip)
  // - Full-bleed atmospheric backdrop spans from top: 0 behind the floating top bar
  // ===========================================================================
  const activeSpotlightItem = visibleItems[displayIdx] || visibleItems[0];
  const activeSpotlightBackdrop = getBackdropSrc(activeSpotlightItem);
  const activeSpotlightMeta = buildMetaParts(activeSpotlightItem);

  return (
    <section
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      className="theme-keep-dark relative w-full overflow-hidden bg-[#09090d] select-none"
      dir="rtl"
    >
      {/* Full-Bleed Top-to-Bottom Atmospheric Backdrop Behind Floating Header & Gallery */}
      {activeSpotlightBackdrop && (
        <div className="absolute inset-0 pointer-events-none overflow-hidden">
          <img
            src={activeSpotlightBackdrop}
            alt=""
            decoding="async"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-[center_20%] scale-110 blur-xl saturate-125 opacity-55 transition-opacity duration-500"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-[#09090d]/45 to-[#060608]/95" />
          <div
            className={`absolute inset-0 opacity-25 ${
              isManga
                ? 'bg-[radial-gradient(ellipse_at_top_left,rgba(245,158,11,0.45),transparent_58%)]'
                : 'bg-[radial-gradient(ellipse_at_top_left,rgba(255,23,68,0.45),transparent_58%)]'
            }`}
          />
        </div>
      )}

      {topControlScrim}

      {/* Architectural Gallery Showcase Area */}
      <div
        className={`relative z-10 app-shell-container px-3.5 sm:px-6 md:px-10 ${homeOverlayTopPad} pb-3.5 sm:pb-5`}
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 sm:gap-5 md:gap-8 items-center">
          {/* Framed Panoramic Gallery Window (Top on Mobile, Left/End in RTL Desktop) */}
          <div className="md:col-span-7 md:order-2">
            <div
              ref={viewportRef}
              className={`relative w-full overflow-hidden rounded-2xl border border-white/20 bg-neutral-950 shadow-[0_22px_55px_rgba(0,0,0,0.85)] touch-pan-y group/banner ${
                display.isCoverScreen ? 'aspect-[16/10]' : 'aspect-[16/9] sm:aspect-[16/10]'
              }`}
            >
              <motion.div
                {...trackDragProps}
                className={`flex h-full w-full will-change-transform ${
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
                  const wide = hasGenuineWideBanner(item);
                  const posterSrc = getPosterSrc(item);
                  const wideSrc = wide ? item.bannerUrl || posterSrc : posterSrc;

                  return (
                    <div
                      key={`spotlight-frame-${item._id}-${rawIdx}`}
                      onClick={() => {
                        if (dragPreventClickRef.current) return;
                        onItemClick(item);
                      }}
                      dir="rtl"
                      className="w-full h-full flex-[0_0_100%] cursor-pointer relative overflow-hidden bg-neutral-950"
                    >
                      {wide ? (
                        <div className="relative w-full h-full overflow-hidden">
                          <BannerImage
                            src={wideSrc}
                            alt=""
                            loading={slideLoading}
                            fetchPriority="low"
                            className="absolute inset-0 w-full h-full object-cover object-center scale-110 blur-xl brightness-[0.4] saturate-125 pointer-events-none select-none"
                          />
                          <BannerImage
                            src={wideSrc}
                            alt={item.title}
                            fallbackTitle={item.title}
                            loading={slideLoading}
                            fetchPriority={slideFetchPriority}
                            className="relative z-[1] w-full h-full object-contain object-center brightness-105 saturate-105 pointer-events-none select-none"
                          />
                        </div>
                      ) : (
                        /* Studio Art Mount for Vertical Posters inside Panoramic Gallery Window */
                        <div className="relative w-full h-full flex items-center justify-center overflow-hidden">
                          <BannerImage
                            src={posterSrc}
                            alt=""
                            loading={slideLoading}
                            fetchPriority="low"
                            className="absolute inset-0 w-full h-full object-cover object-center blur-md scale-110 brightness-50 saturate-125 pointer-events-none select-none"
                          />
                          <div className="relative z-10 h-[88%] aspect-[2/3] rounded-xl overflow-hidden border border-white/25 shadow-[0_16px_38px_rgba(0,0,0,0.85)] bg-neutral-950">
                            <BannerImage
                              src={posterSrc}
                              alt=""
                              loading={slideLoading}
                              fetchPriority="low"
                              className="absolute inset-0 w-full h-full object-cover object-center blur-lg scale-110 brightness-[0.42] saturate-125 pointer-events-none select-none"
                            />
                            <BannerImage
                              src={posterSrc}
                              alt={item.title}
                              fallbackTitle={item.title}
                              loading={slideLoading}
                              fetchPriority={slideFetchPriority}
                              className="relative z-[1] w-full h-full object-contain object-center pointer-events-none select-none"
                            />
                          </div>
                        </div>
                      )}
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-14 bg-gradient-to-t from-black/45 to-transparent" />
                    </div>
                  );
                })}
              </motion.div>

              {renderDesktopArrows('right-2.5 left-2.5')}
            </div>
          </div>

          {/* Clean Editorial Details Column (Below Gallery Window on Mobile, Right/Start in RTL Desktop) */}
          <div
            className="md:col-span-5 md:order-1 text-right space-y-1.5 sm:space-y-2.5"
            style={{ textShadow: '0 2px 12px rgba(0,0,0,0.9), 0 1px 4px rgba(0,0,0,0.85)' }}
          >
            <p
              className={`text-[11px] sm:text-xs font-bold tracking-wide tabular-nums ${
                isManga ? 'text-amber-300' : 'text-rose-300'
              }`}
            >
              {renderKickerText(activeSpotlightItem, displayIdx)}
            </p>

            <h2
              onClick={() => onItemClick(activeSpotlightItem)}
              className="text-lg sm:text-2xl md:text-3xl lg:text-[2.15rem] font-black text-white leading-[1.18] line-clamp-2 [text-wrap:balance] cursor-pointer hover:text-neutral-200 transition-colors"
            >
              <LongPressCopy text={activeSpotlightItem.title}>
                {activeSpotlightItem.title}
              </LongPressCopy>
            </h2>

            <div className="flex items-center flex-wrap gap-x-2 gap-y-1 text-xs sm:text-[13px] text-neutral-100 font-semibold tabular-nums">
              {activeSpotlightItem.rating && activeSpotlightItem.rating > 0 ? (
                <span className="inline-flex items-center gap-1 text-yellow-400 font-bold">
                  <Star size={13} fill="currentColor" />
                  {Number(activeSpotlightItem.rating).toFixed(1)}
                </span>
              ) : null}
              {activeSpotlightMeta.map((part, pIdx) => (
                <React.Fragment key={pIdx}>
                  {(pIdx > 0 || (activeSpotlightItem.rating && activeSpotlightItem.rating > 0)) && (
                    <span className="text-neutral-300" aria-hidden="true">
                      ·
                    </span>
                  )}
                  <span className="truncate max-w-[160px] sm:max-w-xs">{part}</span>
                </React.Fragment>
              ))}
            </div>

            {activeSpotlightItem.status && (
              <p className="hidden sm:block text-xs text-neutral-300 font-medium">
                {activeSpotlightItem.status}
              </p>
            )}

            <div className="pt-1 hidden md:flex items-center">
              <button
                type="button"
                onClick={() => onItemClick(activeSpotlightItem)}
                className={`min-h-[44px] inline-flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-black transition active:scale-[0.98] cursor-pointer border ${
                  isManga
                    ? 'bg-amber-400 hover:bg-amber-300 text-black border-amber-300/60 shadow-lg shadow-amber-500/20'
                    : 'bg-[#FF1744] hover:bg-rose-500 text-white border-rose-400/40 shadow-lg shadow-[#FF1744]/25'
                }`}
              >
                <span>{isManga ? 'قراءة العمل' : 'مشاهدة الآن'}</span>
                <ArrowUpLeft size={15} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {hasMultiple && (
        <div className="relative z-10 flex justify-center pb-2.5">
          {renderProgressBars()}
        </div>
      )}
    </section>
  );
}
