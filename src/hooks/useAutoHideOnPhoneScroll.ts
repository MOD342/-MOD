import { useEffect, useRef, useState } from 'react';
import { useDeviceDisplay } from './useDeviceDisplay';

export interface AutoHideOnPhoneScrollOptions {
  enabled?: boolean;
  forceVisible?: boolean;
  resetKey?: unknown;
  thresholdPx?: number;
  hideAfterScrollY?: number;
}

/**
 * Auto-hides navigation/top bars on scroll down and reveals them on scroll up
 * strictly on phones (portrait, cover, and landscape phone), while keeping bars
 * permanently visible on tablets, unfolded foldables, laptops, desktops, and TVs.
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

  const isAutoHideActive = display.isPhone && !display.isTv && enabled;
  const [visible, setVisible] = useState(true);
  const lastScrollYRef = useRef(0);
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

    const handleScroll = () => {
      const el = anchorRef.current;
      if (el && el.getClientRects().length === 0) {
        return;
      }

      const currentY = window.scrollY || document.documentElement.scrollTop || 0;
      if (forceVisible || currentY <= 48) {
        setVisible(true);
        lastScrollYRef.current = currentY;
        return;
      }

      const delta = currentY - lastScrollYRef.current;
      if (Math.abs(delta) < thresholdPx) return;

      if (delta > 0 && currentY > hideAfterScrollY) {
        setVisible(false);
      } else if (delta < 0) {
        setVisible(true);
      }
      lastScrollYRef.current = currentY;
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [isAutoHideActive, forceVisible, thresholdPx, hideAfterScrollY]);

  return {
    anchorRef,
    isAutoHideActive,
    isVisible: !isAutoHideActive || forceVisible || visible,
  };
}
