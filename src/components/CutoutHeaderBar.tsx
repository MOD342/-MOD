import React from 'react';
import { useDeviceDisplay } from '../hooks/useDeviceDisplay';
import { useAutoHideOnPhoneScroll } from '../hooks/useAutoHideOnPhoneScroll';
import { computeCutoutBarGeometry, type CutoutBarOptions } from '../utils/viewportMetrics';

interface CutoutHeaderBarProps {
  /** Rendered on physical RIGHT (RTL start, e.g. Back button + Page Title) */
  rightContent: React.ReactNode;
  /** Rendered on physical LEFT (actions/toggles/badges) */
  leftContent?: React.ReactNode;
  /** Optional second row placed cleanly underneath the top cutout band (e.g. search bar, filters) */
  belowContent?: React.ReactNode;
  className?: string;
  innerMaxWidthClass?: string;
  cutoutOptions?: CutoutBarOptions;
  sticky?: boolean;
}

export default function CutoutHeaderBar({
  rightContent,
  leftContent,
  belowContent,
  className = 'z-30 bg-black/95 backdrop-blur-md border-b border-white/5',
  innerMaxWidthClass = 'max-w-7xl mx-auto',
  cutoutOptions,
  sticky = true,
}: CutoutHeaderBarProps) {
  const display = useDeviceDisplay();
  const {
    anchorRef: headerAnchorRef,
    isAutoHideActive,
    isVisible: isHeaderVisible,
  } = useAutoHideOnPhoneScroll<HTMLElement>({ enabled: sticky });
  const barGeo = computeCutoutBarGeometry(display, {
    minLeftZonePx: 54,
    minRightZonePx: 112,
    compactMinLeftPx: 42,
    compactMinRightPx: 88,
    minTotalRowWidth: 165,
    rowHeight: 40,
    ...cutoutOptions,
  });

  const isFlankCenter = !display.isWideOrUnfolded && !display.isLandscapePhone && barGeo.mode === 'flank-center';
  const hasLeftContent = Boolean(leftContent);
  const resolvedMaxWidthClass =
    innerMaxWidthClass === 'max-w-7xl mx-auto'
      ? 'app-shell-container'
      : innerMaxWidthClass;

  return (
    <header
      ref={headerAnchorRef}
      style={{
        paddingTop: display.isTv
          ? 'calc(var(--safe-top, 0px) + var(--tv-overscan-y, 12px))'
          : display.isShortLandscape
          ? 'max(6px, var(--safe-top, 0px))'
          : `${barGeo.headerTopPx}px`,
        paddingLeft: display.isTv
          ? 'calc(var(--safe-left, 0px) + var(--tv-overscan-x, 24px))'
          : `${barGeo.paddingLeftPx}px`,
        paddingRight: display.isTv
          ? 'calc(var(--safe-right, 0px) + var(--tv-overscan-x, 24px))'
          : `${barGeo.paddingRightPx}px`,
      }}
      className={`${sticky ? 'sticky top-0' : ''} ${display.isShortLandscape ? 'pb-1.5' : 'pb-2'} ${className} ${
        isAutoHideActive
          ? `transition-[transform,opacity] duration-200 will-change-transform ${
              isHeaderVisible
                ? 'translate-y-0 opacity-100 pointer-events-auto'
                : '-translate-y-full opacity-0 pointer-events-none'
            }`
          : ''
      }`}
    >
      <div className={resolvedMaxWidthClass}>
        {isFlankCenter ? (
          <div
            dir="rtl"
            className={`${
              barGeo.isCompact ? 'min-h-[38px]' : 'min-h-[42px]'
            } text-right leading-snug after:content-[''] after:block after:clear-both`}
          >
            <div
              dir="ltr"
              style={{
                float: 'left',
                width: `${barGeo.leftZoneWidth + barGeo.cutoutSpacerWidth}px`,
                minHeight: `${barGeo.isCompact ? 38 : 42}px`,
              }}
              className="flex items-center justify-between gap-1 pl-1"
            >
              <div className="flex items-center justify-start gap-1.5 min-w-0">
                {leftContent}
              </div>
              <div
                aria-hidden="true"
                className="shrink-0 pointer-events-none"
                style={{ width: `${barGeo.cutoutSpacerWidth}px`, height: '1px' }}
              />
            </div>

            <div
              dir="rtl"
              className="text-right [&>div]:!block [&>div>button]:!inline-flex [&>div>button]:!align-middle [&>div>button]:!ml-2 [&>div>svg]:!inline-flex [&>div>svg]:!align-middle [&>div>svg]:!ml-1.5 [&>div>div]:!inline [&_h1]:!inline [&_h1]:!whitespace-normal [&_h1]:!overflow-visible [&_h1]:!text-clip [&_p]:!block [&_p]:!mt-0.5 [&_p]:!whitespace-normal [&_span]:!whitespace-normal"
            >
              {rightContent}
            </div>
          </div>
        ) : (
          <div
            dir="ltr"
            className={`flex flex-nowrap items-center justify-between gap-2 ${
              display.isShortLandscape
                ? 'min-h-[34px]'
                : barGeo.isCompact
                ? 'min-h-[38px]'
                : 'min-h-[42px]'
            }`}
          >
            {hasLeftContent && (
              <div className="flex items-center justify-start gap-1.5 shrink-0">
                {leftContent}
              </div>
            )}

            <div
              dir="rtl"
              className="flex-1 flex items-center justify-start gap-2 min-w-0 [&_h1]:!whitespace-normal [&_h1]:!overflow-visible [&_h1]:!text-clip"
            >
              {rightContent}
            </div>
          </div>
        )}

        {belowContent && <div className="pt-2">{belowContent}</div>}
      </div>
    </header>
  );
}
