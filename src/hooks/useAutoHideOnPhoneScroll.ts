import { useEffect, useRef, useState } from 'react';
import { useDeviceDisplay } from './useDeviceDisplay';

export interface AutoHideOnPhoneScrollOptions {
  enabled?: boolean;
  forceVisible?: boolean;
  resetKey?: unknown;
  thresholdPx?: number;
  hideAfterScrollY?: number;
  idleHideMs?: number;
}

/**
 * Auto-hides floating top/bottom bars after inactivity (idleHideMs) or downward scroll,
 * and reveals them immediately on tap/touch/pointer/key or upward scroll on phones.
 * Keeps bars permanently visible on tablets, unfolded foldables, laptops, desktops, and TVs.
 */
export function useAutoHideOnPhoneScroll<T extends HTMLElement = HTMLElement>(
  options?: AutoHideOnPhoneScrollOptions,
) {
  const display = useDeviceDisplay();
  const enabled = options?.enabled ?? true;
  const forceVisible = options?.forceVisible ?? false;
  const resetKey = options?.resetKey;
  const thresholdPx = options?.thresholdPx ?? 12;
  const hideAfterScrollY = options?.hideAfterScrollY ?? 76;
  const idleHideMs = options?.idleHideMs ?? 4000;

  const isAutoHideActive = display.isPhone && !display.isTv && enabled;
  const [visible, setVisible] = useState(true);
  const lastScrollYRef = useRef(0);
  const idleTimerRef = useRef<number | null>(null);
  const anchorRef = useRef<T | null>(null);

  useEffect(() => {
    setVisible(true);
    if (typeof window !== 'undefined') {
      lastScrollYRef.current = window.scrollY || document.documentElement.scrollTop || 0;
    }
  }, [isAutoHideActive, resetKey]);

  useEffect(() => {
    if (forceVisible || !isAutoHideActive) {
      setVisible(true);
    }
  }, [forceVisible, isAutoHideActive]);

  useEffect(() => {
    if (typeof window === 'undefined' || !isAutoHideActive) {
      setVisible(true);
      return;
    }

    lastScrollYRef.current = window.scrollY || document.documentElement.scrollTop || 0;

    const clearIdleTimer = () => {
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
    };

    const scheduleIdleHide = () => {
      clearIdleTimer();
      if (forceVisible || idleHideMs <= 0) return;
      idleTimerRef.current = window.setTimeout(() => {
        const el = anchorRef.current;
        if (el && el.getClientRects().length === 0) return;
        setVisible(false);
      }, idleHideMs);
    };

    const wakeBars = () => {
      const el = anchorRef.current;
      if (el && el.getClientRects().length === 0) return;
      setVisible(true);
      scheduleIdleHide();
    };

    const handleScroll = () => {
      const el = anchorRef.current;
      if (el && el.getClientRects().length === 0) {
        return;
      }

      const currentY = window.scrollY || document.documentElement.scrollTop || 0;
      if (forceVisible || currentY <= 48) {
        setVisible(true);
        lastScrollYRef.current = currentY;
        scheduleIdleHide();
        return;
      }

      const delta = currentY - lastScrollYRef.current;
      if (Math.abs(delta) < thresholdPx) {
        return;
      }

      if (delta > 0 && currentY > hideAfterScrollY) {
        clearIdleTimer();
        setVisible(false);
      } else if (delta < 0) {
        setVisible(true);
        scheduleIdleHide();
      }
      lastScrollYRef.current = currentY;
    };

    scheduleIdleHide();
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('pointerdown', wakeBars, { passive: true, capture: true });
    window.addEventListener('touchstart', wakeBars, { passive: true, capture: true });
    window.addEventListener('keydown', wakeBars, { passive: true, capture: true });
    return () => {
      clearIdleTimer();
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('pointerdown', wakeBars, { capture: true } as any);
      window.removeEventListener('touchstart', wakeBars, { capture: true } as any);
      window.removeEventListener('keydown', wakeBars, { capture: true } as any);
    };
  }, [isAutoHideActive, forceVisible, thresholdPx, hideAfterScrollY, idleHideMs, resetKey]);

  return {
    anchorRef,
    isAutoHideActive,
    isVisible: !isAutoHideActive || forceVisible || visible,
  };
}
