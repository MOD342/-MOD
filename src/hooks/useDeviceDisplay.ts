import { useState, useEffect } from 'react';
import { applyViewportAndCutoutMetrics, SafeViewportMetrics } from '../utils/viewportMetrics';

export interface DeviceDisplayState extends SafeViewportMetrics {
  isCoverScreen: boolean;
  isCompactPhone: boolean;
  isPhone: boolean;
  isLandscapePhone: boolean;
  isUnfoldedFoldable: boolean;
  isCompactTablet: boolean;
  isStandardTablet: boolean;
  isLargeTablet: boolean;
  isTablet: boolean;
  isLaptop: boolean;
  isDesktop: boolean;
  isLargeDisplay: boolean;
  isTv: boolean;
  isRemoteMode: boolean;
  isWideOrUnfolded: boolean;
  isBookPosture: boolean;
  isTabletopPosture: boolean;
  isLandscape: boolean;
  hasCameraCutout: boolean;
}

function buildState(m: SafeViewportMetrics): DeviceDisplayState {
  const isCoverScreen = m.formFactor === 'foldable-cover' || m.posture === 'cover';
  const isPhone = m.formFactor === 'phone' || isCoverScreen;
  const isLandscapePhone = isPhone && m.orientation === 'landscape';
  const isCompactPhone = isCoverScreen || (isPhone && m.shortSide < 380);
  const isUnfoldedFoldable = m.formFactor === 'foldable-unfolded';
  const isCompactTablet = m.formFactor === 'tablet-compact';
  const isStandardTablet = m.formFactor === 'tablet';
  const isLargeTablet = m.formFactor === 'tablet-large';
  const isTablet = isCompactTablet || isStandardTablet || isLargeTablet;
  const isLaptop = m.formFactor === 'laptop';
  const isLargeDisplay = m.formFactor === 'large-display';
  const isTv = m.formFactor === 'tv';
  const isDesktop = isLaptop || m.formFactor === 'desktop' || isLargeDisplay;
  const isBookPosture = m.posture === 'book';
  const isTabletopPosture = m.posture === 'tabletop';
  const isLandscape = m.orientation === 'landscape';
  const isWideOrUnfolded =
    isUnfoldedFoldable || isTablet || isDesktop || isTv;
  const hasCameraCutout = Boolean(m.cutoutRect?.visible);
  const isRemoteMode =
    isTv ||
    (typeof document !== 'undefined' && document.documentElement.dataset.inputMode === 'remote');

  return {
    ...m,
    isCoverScreen,
    isCompactPhone,
    isPhone,
    isLandscapePhone,
    isUnfoldedFoldable,
    isCompactTablet,
    isStandardTablet,
    isLargeTablet,
    isTablet,
    isLaptop,
    isDesktop,
    isLargeDisplay,
    isTv,
    isRemoteMode,
    isWideOrUnfolded,
    isBookPosture,
    isTabletopPosture,
    isLandscape,
    hasCameraCutout,
  };
}

export function useDeviceDisplay(): DeviceDisplayState {
  const [state, setState] = useState<DeviceDisplayState>(() =>
    buildState(applyViewportAndCutoutMetrics({ emitEvent: false }))
  );

  useEffect(() => {
    const handleDisplayChanged = (e: Event) => {
      const detail = (e as CustomEvent<SafeViewportMetrics>)?.detail;
      if (detail) {
        setState(buildState(detail));
      } else {
        setState(buildState(applyViewportAndCutoutMetrics()));
      }
    };

    const handleInputChanged = () => {
      setState(buildState(applyViewportAndCutoutMetrics()));
    };

    window.addEventListener('otaku:display-changed', handleDisplayChanged);
    window.addEventListener('otaku:input-mode-changed', handleInputChanged);
    return () => {
      window.removeEventListener('otaku:display-changed', handleDisplayChanged);
      window.removeEventListener('otaku:input-mode-changed', handleInputChanged);
    };
  }, []);

  return state;
}
