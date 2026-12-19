import { Capacitor } from '@capacitor/core';

export type DeviceFormFactor =
  | 'foldable-cover'
  | 'phone'
  | 'foldable-unfolded'
  | 'tablet-compact'
  | 'tablet'
  | 'tablet-large'
  | 'laptop'
  | 'desktop'
  | 'large-display'
  | 'tv';

export type TvOsPlatform =
  | 'none'
  | 'android-tv'
  | 'google-tv'
  | 'fire-tv'
  | 'tizen'
  | 'webos'
  | 'vidaa'
  | 'nettv'
  | 'console'
  | 'generic-tv';

export type ScreenSizeTier = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '4k';

export type FoldPosture = 'flat' | 'book' | 'tabletop' | 'cover';

export interface FoldSegmentRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type CutoutShape = 'circle' | 'pill' | 'notch' | 'none';
export type CutoutPosition = 'center' | 'left' | 'right';

export interface CutoutGeometry {
  visible: boolean;
  left: number;
  top: number;
  width: number;
  height: number;
  radius: number;
  shape: CutoutShape;
  position: CutoutPosition;
}

export interface SafeViewportMetrics {
  safeTop: number;
  safeBottom: number;
  safeLeft: number;
  safeRight: number;
  viewportHeight: number;
  viewportWidth: number;
  shortSide: number;
  longSide: number;
  devicePixelRatio: number;
  hasNotch: boolean;
  isTouchDevice: boolean;
  hasPointerNone: boolean;
  hasHoverSupport: boolean;
  orientation: 'portrait' | 'landscape';
  rotationAngle: number;
  screenOrientationType: string;
  isShortLandscape: boolean;
  formFactor: DeviceFormFactor;
  detectedFormFactor: DeviceFormFactor;
  screenTier: ScreenSizeTier;
  tvOsPlatform: TvOsPlatform;
  posture: FoldPosture;
  isFoldable: boolean;
  hingeGap: number;
  leftPaneWidth: number;
  rightPaneWidth: number;
  topPaneHeight: number;
  bottomPaneHeight: number;
  overscanX: number;
  overscanY: number;
  cutoutRect: CutoutGeometry;
}

const EMPTY_CUTOUT: CutoutGeometry = {
  visible: false,
  left: 0,
  top: 0,
  width: 0,
  height: 0,
  radius: 0,
  shape: 'none',
  position: 'center',
};

let trackingInitialized = false;
let lastBroadcastSignature = '';
let envInsetsCache: { top: number; bottom: number; left: number; right: number } | null = null;
let rafPending = false;
let stableHeightBaseline: { width: number; height: number; orientation: 'portrait' | 'landscape' } | null = null;

function measureCssEnvInsets(forceRefresh = false): { top: number; bottom: number; left: number; right: number } {
  if (!forceRefresh && envInsetsCache) {
    return envInsetsCache;
  }
  if (typeof document === 'undefined' || !document.body) {
    return { top: 0, bottom: 0, left: 0, right: 0 };
  }
  try {
    const probe = document.createElement('div');
    probe.style.cssText =
      'position:fixed;visibility:hidden;pointer-events:none;margin:0;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px);';
    document.body.appendChild(probe);
    const computed = window.getComputedStyle(probe);
    const result = {
      top: parseFloat(computed.paddingTop || '0') || 0,
      bottom: parseFloat(computed.paddingBottom || '0') || 0,
      left: parseFloat(computed.paddingLeft || '0') || 0,
      right: parseFloat(computed.paddingRight || '0') || 0,
    };
    document.body.removeChild(probe);
    envInsetsCache = result;
    return result;
  } catch {
    return { top: 0, bottom: 0, left: 0, right: 0 };
  }
}

function getWindowSegments(vvWidth: number, vvHeight: number): FoldSegmentRect[] {
  if (typeof window === 'undefined') return [];
  try {
    const vv = window.visualViewport as (VisualViewport & { segments?: DOMRect[] }) | null;
    if (vv && Array.isArray(vv.segments) && vv.segments.length > 1) {
      return vv.segments.map((s) => ({
        left: Math.round(s.left),
        top: Math.round(s.top),
        width: Math.round(s.width),
        height: Math.round(s.height),
      }));
    }

    const legacyGetter = (window as any).getWindowSegments;
    if (typeof legacyGetter === 'function') {
      const segs = legacyGetter.call(window);
      if (Array.isArray(segs) && segs.length > 1) {
        return segs.map((s: any) => ({
          left: Math.round(s.left || 0),
          top: Math.round(s.top || 0),
          width: Math.round(s.width || 0),
          height: Math.round(s.height || 0),
        }));
      }
    }

    // Fallback: inspect CSS Viewport Segments Media Queries if exposed by browser/WebView
    const hasHorizSegments = window.matchMedia?.('(horizontal-viewport-segments: 2)').matches;
    const hasVertSegments = window.matchMedia?.('(vertical-viewport-segments: 2)').matches;
    if (hasHorizSegments && vvWidth > 0) {
      const half = Math.floor(vvWidth / 2);
      return [
        { left: 0, top: 0, width: half, height: vvHeight },
        { left: half, top: 0, width: vvWidth - half, height: vvHeight },
      ];
    }
    if (hasVertSegments && vvHeight > 0) {
      const half = Math.floor(vvHeight / 2);
      return [
        { left: 0, top: 0, width: vvWidth, height: half },
        { left: 0, top: half, width: vvWidth, height: vvHeight - half },
      ];
    }
  } catch {}
  return [];
}

function detectPrimaryTouchCapability(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.matchMedia?.('(pointer: coarse)').matches) return true;
    const finePrimary = window.matchMedia?.('(pointer: fine)').matches;
    if (Capacitor.isNativePlatform() && !finePrimary) return true;
    return false;
  } catch {
    return false;
  }
}

function detectTouchCapability(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return (
      window.matchMedia?.('(pointer: coarse)').matches ||
      window.matchMedia?.('(any-pointer: coarse)').matches ||
      navigator.maxTouchPoints > 0 ||
      Capacitor.isNativePlatform()
    );
  } catch {
    return false;
  }
}

function detectTvPlatform(
  isTouchDevice: boolean,
  hasPointerNone: boolean,
  viewportWidth: number,
  viewportHeight: number,
  androidInsets?: { isTv?: boolean; leanback?: boolean },
): TvOsPlatform {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return 'none';
  if (androidInsets?.isTv || androidInsets?.leanback) return 'android-tv';

  const ua = navigator.userAgent || '';

  // Amazon Fire TV models (AFTB, AFTS, AFTM, AFTT, AFTN, AFTK, AFTR, AFTJM, AFTMM, Silk TV)
  if (/AFT[A-Z0-9]+|FireTV|Fire\s*TV|Silk.*(?:TV|Large)/i.test(ua)) {
    return 'fire-tv';
  }
  // Google TV & Chromecast with Google TV
  if (/GoogleTV|Chromecast.*TV/i.test(ua)) {
    return 'google-tv';
  }
  // Android TV / Leanback / Bravia / Nvidia Shield / Xiaomi MiBox / ADT
  if (/Android.*(?:TV|Leanback)|BRAVIA|MIBOX|SHIELD|Nexus Player|ADT-\d|SmartTV.*Android/i.test(ua)) {
    return 'android-tv';
  }
  // Samsung Smart TV (Tizen / Maple)
  if (/Tizen|SMART-TV|Maple|SamsungBrowser.*TV/i.test(ua)) {
    return 'tizen';
  }
  // LG Smart TV (webOS / NetCast)
  if (/Web0S|webOS|NetCast|LGE.*TV/i.test(ua)) {
    return 'webos';
  }
  // Hisense / Toshiba VIDAA
  if (/VIDAA|Hisense/i.test(ua)) {
    return 'vidaa';
  }
  // Philips / Panasonic Viera / Sharp AQUOS / HbbTV / Opera TV / Roku
  if (/HbbTV|Viera|NetTV|AQUOS|Opera\s*TV|CE-HTML|PHILIPS|SonyCEBrowser|CrKey|AppleTV/i.test(ua)) {
    return 'nettv';
  }
  // Game Consoles connected to TV displays
  if (/Xbox|PlayStation|Nintendo/i.test(ua)) {
    return 'console';
  }
  // Generic Smart TV WebViews or pointer-less living-room displays
  if (/SmartTV|Smart-TV|Large\s*Screen|DTV/i.test(ua)) {
    return 'generic-tv';
  }
  // Heuristic: non-touch, no mouse pointer (`pointer: none`) on a wide 16:9 canvas
  if (hasPointerNone && !isTouchDevice && viewportWidth >= 960 && viewportHeight >= 520) {
    return 'generic-tv';
  }

  return 'none';
}

function isEditableElementFocused(): boolean {
  if (typeof document === 'undefined') return false;
  const el = document.activeElement as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName.toLowerCase();
  if (tag === 'textarea' || tag === 'select') return true;
  if (tag === 'input') {
    const type = ((el as HTMLInputElement).type || 'text').toLowerCase();
    return !['button', 'submit', 'reset', 'checkbox', 'radio', 'range', 'file'].includes(type);
  }
  return Boolean(el.isContentEditable);
}

function resolveScreenOrientation(
  viewportWidth: number,
  viewportHeight: number,
  usePhysicalScreenOrientation = false,
): {
  orientation: 'portrait' | 'landscape';
  rotationAngle: number;
  screenOrientationType: string;
} {
  const fallbackOrientation: 'portrait' | 'landscape' =
    viewportWidth > viewportHeight ? 'landscape' : 'portrait';
  if (typeof window === 'undefined') {
    return {
      orientation: fallbackOrientation,
      rotationAngle: fallbackOrientation === 'landscape' ? 90 : 0,
      screenOrientationType: fallbackOrientation === 'landscape' ? 'landscape-primary' : 'portrait-primary',
    };
  }
  try {
    const so = window.screen?.orientation;
    const soType = so?.type || '';
    const legacyAngle = typeof (window as any).orientation === 'number' ? Number((window as any).orientation) : null;
    const angle = typeof so?.angle === 'number' ? so.angle : legacyAngle ?? (fallbackOrientation === 'landscape' ? 90 : 0);
    const normalizedAngle = ((angle % 360) + 360) % 360;

    let orientation: 'portrait' | 'landscape' = fallbackOrientation;
    if (usePhysicalScreenOrientation && soType) {
      if (soType.startsWith('portrait')) orientation = 'portrait';
      else if (soType.startsWith('landscape')) orientation = 'landscape';
    } else if (usePhysicalScreenOrientation && typeof legacyAngle === 'number') {
      orientation = normalizedAngle === 90 || normalizedAngle === 270 ? 'landscape' : 'portrait';
    }

    const type =
      soType ||
      (orientation === 'landscape'
        ? normalizedAngle === 270
          ? 'landscape-secondary'
          : 'landscape-primary'
        : normalizedAngle === 180
        ? 'portrait-secondary'
        : 'portrait-primary');
    return {
      orientation,
      rotationAngle: normalizedAngle,
      screenOrientationType: type,
    };
  } catch {
    return {
      orientation: fallbackOrientation,
      rotationAngle: fallbackOrientation === 'landscape' ? 90 : 0,
      screenOrientationType: fallbackOrientation === 'landscape' ? 'landscape-primary' : 'portrait-primary',
    };
  }
}

function resolveScreenTier(viewportWidth: number): ScreenSizeTier {
  if (viewportWidth < 380) return 'xs';
  if (viewportWidth < 640) return 'sm';
  if (viewportWidth < 900) return 'md';
  if (viewportWidth < 1280) return 'lg';
  if (viewportWidth < 1600) return 'xl';
  if (viewportWidth < 2200) return '2xl';
  return '4k';
}

function resolveCutoutGeometry(
  rawCutout:
    | {
        visible?: boolean;
        left?: number;
        top?: number;
        width?: number;
        height?: number;
        radius?: number;
        shape?: string;
        position?: string;
      }
    | undefined,
  safeTop: number,
  viewportWidth: number,
): CutoutGeometry {
  if (rawCutout) {
    const w = Math.max(0, Math.round(Number(rawCutout.width || 0)));
    const h = Math.max(0, Math.round(Number(rawCutout.height || 0)));
    if (rawCutout.visible && w > 0 && h > 0) {
      const left = Math.max(0, Math.round(Number(rawCutout.left || 0)));
      const top = Math.max(0, Math.round(Number(rawCutout.top || 0)));
      const radius = Math.max(0, Math.round(Number(rawCutout.radius || Math.ceil(Math.min(w, h) / 2))));
      const shapeRaw = String(rawCutout.shape || '').toLowerCase();
      const shape: CutoutShape =
        shapeRaw === 'notch' && w > 125
          ? 'notch'
          : shapeRaw === 'pill' || shapeRaw === 'circle'
          ? (shapeRaw as CutoutShape)
          : top <= 2 && w > 125
          ? 'notch'
          : w / Math.max(1, h) >= 1.45
          ? 'pill'
          : 'circle';
      const posRaw = String(rawCutout.position || '').toLowerCase();
      let position: CutoutPosition = 'center';
      if (posRaw === 'left' || posRaw === 'right' || posRaw === 'center') {
        position = posRaw as CutoutPosition;
      } else if (viewportWidth > 0) {
        const centerX = left + w / 2;
        if (centerX < viewportWidth * 0.36) position = 'left';
        else if (centerX > viewportWidth * 0.64) position = 'right';
      }
      return { visible: true, left, top, width: w, height: h, radius, shape, position };
    }
    if (rawCutout.visible === false) {
      return { ...EMPTY_CUTOUT };
    }
  }

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const isAndroidPlatform =
    (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') ||
    /android/i.test(ua);

  // Android punch-hole vs wide notch fallback when WindowInsets cutout bounds aren't exposed yet
  if (isAndroidPlatform && safeTop >= 20 && viewportWidth > 0) {
    if (safeTop <= 68) {
      const size = 24;
      return {
        visible: true,
        left: Math.round((viewportWidth - size) / 2),
        top: Math.max(4, Math.round((safeTop - size) / 2)),
        width: size,
        height: size,
        radius: 12,
        shape: 'circle',
        position: 'center',
      };
    }
    const notchWidth = Math.round(Math.min(viewportWidth * 0.54, 200));
    return {
      visible: true,
      left: Math.round((viewportWidth - notchWidth) / 2),
      top: 0,
      width: notchWidth,
      height: Math.round(safeTop),
      radius: 12,
      shape: 'notch',
      position: 'center',
    };
  }

  // iOS (iPhone X/11/12/13/14/15/16 Notch & Dynamic Island) or non-Android safeTop >= 28
  if (!rawCutout && safeTop >= 28 && viewportWidth > 0) {
    const notchWidth = Math.round(Math.min(viewportWidth * 0.56, 210));
    return {
      visible: true,
      left: Math.round((viewportWidth - notchWidth) / 2),
      top: 0,
      width: notchWidth,
      height: Math.round(safeTop),
      radius: 14,
      shape: 'notch',
      position: 'center',
    };
  }

  return { ...EMPTY_CUTOUT };
}

export function applyViewportAndCutoutMetrics(options?: { emitEvent?: boolean }): SafeViewportMetrics {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return {
      safeTop: 0,
      safeBottom: 0,
      safeLeft: 0,
      safeRight: 0,
      viewportHeight: 0,
      viewportWidth: 0,
      shortSide: 0,
      longSide: 0,
      devicePixelRatio: 1,
      hasNotch: false,
      isTouchDevice: false,
      hasPointerNone: false,
      hasHoverSupport: true,
      orientation: 'portrait',
      rotationAngle: 0,
      screenOrientationType: 'portrait-primary',
      isShortLandscape: false,
      formFactor: 'desktop',
      detectedFormFactor: 'desktop',
      screenTier: 'lg',
      tvOsPlatform: 'none',
      posture: 'flat',
      isFoldable: false,
      hingeGap: 0,
      leftPaneWidth: 0,
      rightPaneWidth: 0,
      topPaneHeight: 0,
      bottomPaneHeight: 0,
      overscanX: 0,
      overscanY: 0,
      cutoutRect: { ...EMPTY_CUTOUT },
    };
  }

  const root = document.documentElement;
  const vv = window.visualViewport;
  const vvHeight = Math.round(vv?.height || window.innerHeight || 0);
  const vvWidth = Math.round(vv?.width || window.innerWidth || 0);
  const layoutWidth = Math.round(window.innerWidth || vvWidth || 0);
  const layoutHeight = Math.round(window.innerHeight || vvHeight || 0);

  const isPrimaryTouch = detectPrimaryTouchCapability();
  const isTouchDevice = detectTouchCapability();
  const hasPointerNone = Boolean(window.matchMedia?.('(pointer: none)').matches);
  const hasHoverSupport = Boolean(window.matchMedia?.('(hover: hover)').matches);

  const androidInsets = (window as any).__ANDROID_INSETS__ as
    | {
        top?: number;
        bottom?: number;
        left?: number;
        right?: number;
        cutoutTop?: number;
        hingeGap?: number;
        posture?: FoldPosture;
        isTv?: boolean;
        leanback?: boolean;
        cutout?: {
          visible?: boolean;
          left?: number;
          top?: number;
          width?: number;
          height?: number;
          radius?: number;
          shape?: CutoutShape;
          position?: CutoutPosition;
        };
      }
    | undefined;

  const tvOsPlatform = detectTvPlatform(
    isTouchDevice,
    hasPointerNone,
    layoutWidth,
    layoutHeight,
    androidInsets,
  );

  const usePhysicalOrientation =
    (isPrimaryTouch || Capacitor.isNativePlatform()) && tvOsPlatform === 'none';

  const { orientation, rotationAngle, screenOrientationType } = resolveScreenOrientation(
    layoutWidth,
    layoutHeight,
    usePhysicalOrientation,
  );

  // Stabilize layout height against virtual keyboard opening & mobile URL bar scroll collapse
  // so opening search/comments or scrolling never flips formFactor or portrait<->landscape!
  let stableWidth = layoutWidth;
  let stableHeight = layoutHeight;
  if (usePhysicalOrientation && layoutWidth > 0 && layoutHeight > 0) {
    const keyboardLikelyOpen =
      isEditableElementFocused() ||
      (vvHeight > 0 && layoutHeight > 0 && vvHeight < layoutHeight * 0.8);

    if (
      stableHeightBaseline &&
      stableHeightBaseline.orientation === orientation &&
      Math.abs(stableHeightBaseline.width - layoutWidth) <= 24
    ) {
      if (keyboardLikelyOpen || layoutHeight < stableHeightBaseline.height * 0.82) {
        stableHeight = stableHeightBaseline.height;
      } else {
        stableHeight = Math.max(layoutHeight, stableHeightBaseline.height);
        stableHeightBaseline.height = stableHeight;
      }
    } else if (!keyboardLikelyOpen) {
      stableHeightBaseline = { width: layoutWidth, height: layoutHeight, orientation };
    } else if (typeof window.screen?.availHeight === 'number' && window.screen.availHeight > layoutHeight) {
      stableHeight = Math.max(layoutHeight, Math.round(window.screen.availHeight * 0.9));
    }
  }

  const viewportHeight = stableHeight;
  const viewportWidth = stableWidth;
  const shortSide = Math.min(viewportWidth, viewportHeight);
  const longSide = Math.max(viewportWidth, viewportHeight);
  const devicePixelRatio = Number(window.devicePixelRatio || 1);

  const { top: envTop, bottom: envBottom, left: envLeft, right: envRight } = measureCssEnvInsets(false);

  let safeTop = Math.max(envTop, Number(androidInsets?.top || 0), Number(androidInsets?.cutoutTop || 0));
  const safeBottom = Math.max(envBottom, Number(androidInsets?.bottom || 0));
  const safeLeft = Math.max(envLeft, Number(androidInsets?.left || 0));
  const safeRight = Math.max(envRight, Number(androidInsets?.right || 0));

  if (safeTop === 0 && Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android' && !androidInsets) {
    const aspect = longSide > 0 && shortSide > 0 ? longSide / shortSide : 0;
    if (aspect >= 1.95 && viewportHeight >= viewportWidth) {
      safeTop = 28;
    }
  }

  const aspectRatio = viewportHeight > 0 ? viewportWidth / viewportHeight : 1;
  const tallAspect = viewportWidth > 0 ? viewportHeight / viewportWidth : 1;

  // Foldable & Multi-Segment Detection (W3C Device Posture + Window Segments + Geometry)
  const segments = getWindowSegments(viewportWidth, viewportHeight);
  const devicePostureType: string | undefined = (navigator as any)?.devicePosture?.type;
  const hasNativeFoldPosture =
    devicePostureType === 'folded' || Boolean(androidInsets?.posture && androidInsets.posture !== 'flat');

  let hingeGap = Math.max(0, Number(androidInsets?.hingeGap || 0));
  let leftPaneWidth = Math.floor(viewportWidth / 2);
  let rightPaneWidth = viewportWidth - leftPaneWidth;
  let topPaneHeight = Math.floor(viewportHeight / 2);
  let bottomPaneHeight = viewportHeight - topPaneHeight;

  let posture: FoldPosture = 'flat';
  let detectedFormFactor: DeviceFormFactor = 'phone';
  let isFoldable = false;

  if (tvOsPlatform !== 'none') {
    detectedFormFactor = 'tv';
  } else if (segments.length >= 2) {
    isFoldable = true;
    const s0 = segments[0];
    const s1 = segments[1];
    // Horizontal side-by-side panes (Book mode)
    if (Math.abs(s0.left - s1.left) > 20 && Math.abs(s0.top - s1.top) < 20) {
      posture = 'book';
      leftPaneWidth = s0.width;
      rightPaneWidth = s1.width;
      hingeGap = Math.max(hingeGap, Math.max(0, s1.left - (s0.left + s0.width)));
    } else if (Math.abs(s0.top - s1.top) > 20) {
      // Vertical top-bottom panes (Tabletop / Flex mode)
      posture = 'tabletop';
      topPaneHeight = s0.height;
      bottomPaneHeight = s1.height;
      hingeGap = Math.max(hingeGap, Math.max(0, s1.top - (s0.top + s0.height)));
    }
    detectedFormFactor = posture === 'book' ? 'foldable-unfolded' : 'tablet';
  } else if (hasNativeFoldPosture) {
    isFoldable = true;
    posture = androidInsets?.posture || (orientation === 'landscape' ? 'book' : 'tabletop');
    detectedFormFactor = posture === 'book' ? 'foldable-unfolded' : 'tablet';
  } else if (viewportWidth > 0 && viewportHeight > 0) {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
    const isIpadOrTabletUa =
      /iPad|Tablet|Nexus\s?(7|9|10)|SM-T|SM-X|Lenovo.*Tab|Pixel Tablet/i.test(ua) ||
      (/Macintosh/i.test(ua) && isTouchDevice && navigator.maxTouchPoints > 1);

    // Tall outer cover screen of foldables (e.g., Galaxy Z Fold outer cover <=332px CSS wide)
    if (viewportWidth <= 332 && tallAspect >= 2.22) {
      isFoldable = true;
      posture = 'cover';
      detectedFormFactor = 'foldable-cover';
    } else if (
      isPrimaryTouch &&
      viewportWidth >= 560 &&
      viewportWidth <= 960 &&
      aspectRatio >= 0.78 &&
      aspectRatio <= 1.34
    ) {
      // Unfolded inner foldable canvas (squarish dual-pane dimensions)
      isFoldable = true;
      posture = 'book';
      detectedFormFactor = 'foldable-unfolded';
      hingeGap = Math.max(hingeGap, 16);
    } else if (shortSide < 540 && (isPrimaryTouch || isTouchDevice)) {
      // True phone in EITHER portrait or landscape (prevents rotated phones from misclassifying as tablets)
      detectedFormFactor = viewportWidth <= 332 && tallAspect >= 2.22 ? 'foldable-cover' : 'phone';
    } else if (shortSide < 540) {
      // Narrow browser window on desktop -> phone layout
      detectedFormFactor = 'phone';
    } else if (isPrimaryTouch || isIpadOrTabletUa || (shortSide >= 540 && viewportWidth < 1024)) {
      // Tablets & Slates of all sizes (7-8" compact, 9-11" standard, 12.9-14"+ Pro/Ultra)
      if (shortSide < 700 && longSide < 1050) {
        detectedFormFactor = 'tablet-compact';
      } else if (shortSide >= 900 || longSide >= 1260) {
        detectedFormFactor = 'tablet-large';
      } else {
        detectedFormFactor = 'tablet';
      }
    } else if (viewportWidth >= 2200) {
      detectedFormFactor = 'large-display';
    } else if (viewportWidth >= 1440) {
      detectedFormFactor = 'desktop';
    } else {
      detectedFormFactor = 'laptop';
    }
  }

  // Automatic device classification strictly from detected hardware & orientation
  const formFactor: DeviceFormFactor = detectedFormFactor;

  const isTvMode = formFactor === 'tv';
  const isShortLandscape =
    orientation === 'landscape' &&
    viewportHeight < 540 &&
    (formFactor === 'phone' || formFactor === 'tablet-compact');

  // Automatic TV safe overscan margins (protects against CRT/LCD/LED TV bezel clipping)
  const overscanX = isTvMode ? Math.max(20, Math.round(viewportWidth * 0.025)) : 0;
  const overscanY = isTvMode ? Math.max(14, Math.round(viewportHeight * 0.02)) : 0;

  const cutoutRect =
    isTvMode || formFactor === 'desktop' || formFactor === 'laptop' || formFactor === 'large-display'
      ? { ...EMPTY_CUTOUT }
      : resolveCutoutGeometry(androidInsets?.cutout, safeTop, viewportWidth);
  const hasNotch = !isTvMode && (cutoutRect.visible || safeTop > 0 || safeLeft > 0 || safeRight > 0);
  const screenTier = resolveScreenTier(viewportWidth);

  root.style.setProperty('--safe-top', `${Math.round(safeTop)}px`);
  root.style.setProperty('--safe-bottom', `${Math.round(safeBottom)}px`);
  root.style.setProperty('--safe-left', `${Math.round(safeLeft)}px`);
  root.style.setProperty('--safe-right', `${Math.round(safeRight)}px`);
  root.style.setProperty('--tv-overscan-x', `${Math.round(overscanX)}px`);
  root.style.setProperty('--tv-overscan-y', `${Math.round(overscanY)}px`);
  root.style.setProperty(
    '--app-max-width',
    isTvMode || formFactor === 'large-display'
      ? '1720px'
      : formFactor === 'desktop'
      ? '1500px'
      : '1320px',
  );
  root.style.setProperty('--fold-hinge-gap', `${Math.round(hingeGap)}px`);
  root.style.setProperty('--fold-left-pane', `${Math.round(leftPaneWidth)}px`);
  root.style.setProperty('--fold-right-pane', `${Math.round(rightPaneWidth)}px`);
  root.style.setProperty('--fold-top-pane', `${Math.round(topPaneHeight)}px`);
  root.style.setProperty('--fold-bottom-pane', `${Math.round(bottomPaneHeight)}px`);

  const clearLeft =
    cutoutRect.visible && cutoutRect.position === 'left'
      ? Math.max(0, cutoutRect.left + cutoutRect.width + 10)
      : 0;
  const clearRight =
    cutoutRect.visible && cutoutRect.position === 'right' && viewportWidth > 0
      ? Math.max(0, viewportWidth - cutoutRect.left + 10)
      : 0;

  const provisionalMetrics: SafeViewportMetrics = {
    safeTop: Math.round(safeTop),
    safeBottom: Math.round(safeBottom),
    safeLeft: Math.round(safeLeft),
    safeRight: Math.round(safeRight),
    viewportHeight,
    viewportWidth,
    shortSide,
    longSide,
    devicePixelRatio,
    hasNotch,
    isTouchDevice,
    hasPointerNone,
    hasHoverSupport,
    orientation,
    rotationAngle,
    screenOrientationType,
    isShortLandscape,
    formFactor,
    detectedFormFactor,
    screenTier,
    tvOsPlatform,
    posture,
    isFoldable,
    hingeGap: Math.round(hingeGap),
    leftPaneWidth: Math.round(leftPaneWidth),
    rightPaneWidth: Math.round(rightPaneWidth),
    topPaneHeight: Math.round(topPaneHeight),
    bottomPaneHeight: Math.round(bottomPaneHeight),
    overscanX,
    overscanY,
    cutoutRect,
  };

  const cutoutBarGeo = computeCutoutBarGeometry(provisionalMetrics, {
    minLeftZonePx: 92,
    minRightZonePx: 92,
    compactMinLeftPx: 70,
    compactMinRightPx: 70,
    minTotalRowWidth: 180,
    rowHeight: 40,
  });

  root.style.setProperty('--cutout-left', `${cutoutRect.left}px`);
  root.style.setProperty('--cutout-top', `${cutoutRect.top}px`);
  root.style.setProperty('--cutout-width', `${cutoutRect.width}px`);
  root.style.setProperty('--cutout-height', `${cutoutRect.height}px`);
  root.style.setProperty('--cutout-radius', `${cutoutRect.radius}px`);
  root.style.setProperty('--cutout-clear-left', `${clearLeft}px`);
  root.style.setProperty('--cutout-clear-right', `${clearRight}px`);
  root.style.setProperty('--cutout-header-top', `${cutoutBarGeo.headerTopPx}px`);
  root.style.setProperty('--cutout-band-top', `${cutoutBarGeo.bandBottomPx}px`);
  root.style.setProperty('--safe-top-exact', `${cutoutBarGeo.exactCutoutHeightPx}px`);

  if (vvHeight > 0) {
    root.style.setProperty('--vv-height', `${vvHeight}px`);
  }
  if (vvWidth > 0) {
    root.style.setProperty('--vv-width', `${vvWidth}px`);
  }

  root.dataset.device = formFactor;
  root.dataset.detectedDevice = detectedFormFactor;
  root.dataset.screenTier = screenTier;
  root.dataset.posture = posture;
  root.dataset.orientation = orientation;
  root.dataset.shortLandscape = isShortLandscape ? 'true' : 'false';
  root.dataset.tvOs = tvOsPlatform;
  root.dataset.pointer = isPrimaryTouch ? 'touch' : hasPointerNone ? 'none' : 'fine';
  root.dataset.cutoutShape = cutoutRect.shape;
  root.dataset.cutoutPos = cutoutRect.position;

  root.dataset.tvFocus = isTvMode || root.dataset.inputMode === 'remote' ? 'true' : 'false';

  const metrics = provisionalMetrics;

  const sig = `${formFactor}|${posture}|${orientation}|${isShortLandscape}|${tvOsPlatform}|${metrics.hingeGap}|${metrics.safeTop}|${cutoutRect.visible ? `${cutoutRect.shape}:${cutoutRect.position}:${cutoutRect.left}:${cutoutRect.top}:${cutoutRect.width}x${cutoutRect.height}` : 'no-cutout'}`;
  if (options?.emitEvent !== false && sig !== lastBroadcastSignature) {
    lastBroadcastSignature = sig;
    const notify = () => {
      try {
        window.dispatchEvent(new CustomEvent('otaku:display-changed', { detail: metrics }));
      } catch {}
    };
    if (typeof queueMicrotask === 'function') {
      queueMicrotask(notify);
    } else {
      window.setTimeout(notify, 0);
    }
  }

  return metrics;
}

export interface CutoutBarOptions {
  minLeftZonePx?: number;
  minRightZonePx?: number;
  compactMinLeftPx?: number;
  compactMinRightPx?: number;
  minTotalRowWidth?: number;
  rowHeight?: number;
}

export interface CutoutBarGeometry {
  mode: 'flank-center' | 'offset-left' | 'offset-right' | 'below-safe-top';
  hasCutout: boolean;
  isCompact: boolean;
  exactCutoutHeightPx: number;
  headerTopPx: number;
  bandBottomPx: number;
  paddingLeftPx: number;
  paddingRightPx: number;
  leftZoneWidth: number;
  cutoutSpacerWidth: number;
  rightZoneWidth: number;
  cutoutBorderRadius: string;
}

export function computeCutoutBarGeometry(
  display: SafeViewportMetrics,
  options?: CutoutBarOptions,
): CutoutBarGeometry {
  const cutout = display.cutoutRect;
  const vw = Math.max(0, Number(display.viewportWidth || 0));
  const safeTop = Math.max(0, Number(display.safeTop || 0));
  const safeLeft = Math.max(0, Number(display.safeLeft || 0));
  const safeRight = Math.max(0, Number(display.safeRight || 0));
  const hasCutout = Boolean(cutout?.visible && cutout.width > 0 && cutout.height > 0);

  const rowHeight = Math.max(32, Number(options?.rowHeight || 40));
  const minLeftNormal = Math.max(40, Number(options?.minLeftZonePx ?? 124));
  const minRightNormal = Math.max(40, Number(options?.minRightZonePx ?? 130));
  const minLeftCompact = Math.max(36, Number(options?.compactMinLeftPx ?? Math.round(minLeftNormal * 0.84)));
  const minRightCompact = Math.max(36, Number(options?.compactMinRightPx ?? Math.round(minRightNormal * 0.84)));
  const minTotalRowWidth = Math.max(120, Number(options?.minTotalRowWidth ?? 210));

  const exactCutoutHeightPx = hasCutout
    ? Math.round(Math.max(safeTop, cutout.top + cutout.height))
    : Math.round(safeTop);

  const cutoutBorderRadius =
    cutout?.shape === 'notch'
      ? '0 0 12px 12px'
      : `${Math.max(4, cutout?.radius || Math.ceil((cutout?.height || 22) / 2))}px`;

  if (hasCutout && vw > 0) {
    const cutoutCenterY = cutout.top + cutout.height / 2;
    // Balanced comfortable clearance away from top screen bezel while staying aligned beside punch-hole
    const alignedTop = Math.max(10, Math.round(cutoutCenterY - rowHeight / 2) + 6);
    const isWideSystemNotch = cutout.shape === 'notch' && cutout.width > 125;

    if (cutout.position === 'center') {
      const basePadL = Math.max(8, safeLeft + 8);
      const basePadR = Math.max(8, safeRight + 8);
      const guardGap = 3;
      const leftZone = cutout.left - guardGap - basePadL;
      const rightZone = vw - basePadR - (cutout.left + cutout.width + guardGap);

      const fitsNormal =
        !isWideSystemNotch && vw >= 300 && leftZone >= minLeftNormal && rightZone >= minRightNormal;
      const fitsCompact =
        !isWideSystemNotch &&
        !fitsNormal &&
        vw >= 260 &&
        leftZone >= minLeftCompact &&
        rightZone >= minRightCompact;

      if (fitsNormal || fitsCompact) {
        const effectiveRowH = fitsCompact ? Math.min(rowHeight, 36) : rowHeight;
        const compactAlignedTop = Math.max(10, Math.round(cutoutCenterY - effectiveRowH / 2) + 6);
        const bandBottom = Math.max(
          compactAlignedTop + effectiveRowH + 8,
          exactCutoutHeightPx + 10,
        );
        return {
          mode: 'flank-center',
          hasCutout: true,
          isCompact: fitsCompact,
          exactCutoutHeightPx,
          headerTopPx: compactAlignedTop,
          bandBottomPx: Math.round(bandBottom),
          paddingLeftPx: basePadL,
          paddingRightPx: basePadR,
          leftZoneWidth: Math.round(leftZone),
          cutoutSpacerWidth: Math.round(cutout.width + guardGap * 2),
          rightZoneWidth: Math.round(rightZone),
          cutoutBorderRadius,
        };
      }

      // Large/wide notch or tight cover screen: position cleanly below cutout with comfortable breathing space
      const belowNotchTop = exactCutoutHeightPx + 10;
      return {
        mode: 'below-safe-top',
        hasCutout: true,
        isCompact: vw > 0 && vw < 360,
        exactCutoutHeightPx,
        headerTopPx: belowNotchTop,
        bandBottomPx: Math.round(belowNotchTop + rowHeight + 6),
        paddingLeftPx: Math.max(10, safeLeft + 10),
        paddingRightPx: Math.max(10, safeRight + 10),
        leftZoneWidth: 0,
        cutoutSpacerWidth: 0,
        rightZoneWidth: 0,
        cutoutBorderRadius,
      };
    }

    if (cutout.position === 'left') {
      const padL = Math.max(safeLeft + 10, cutout.left + cutout.width + 6);
      const padR = Math.max(safeRight + 10, 10);
      const remaining = vw - padL - padR;
      const fitsBeside = !isWideSystemNotch && remaining >= Math.round(minTotalRowWidth * 0.82);

      if (fitsBeside) {
        const isCompact = remaining < minTotalRowWidth;
        const effectiveRowH = isCompact ? Math.min(rowHeight, 36) : rowHeight;
        const bandBottom = Math.max(alignedTop + effectiveRowH + 8, exactCutoutHeightPx + 10);
        return {
          mode: 'offset-left',
          hasCutout: true,
          isCompact,
          exactCutoutHeightPx,
          headerTopPx: alignedTop,
          bandBottomPx: Math.round(bandBottom),
          paddingLeftPx: Math.round(padL),
          paddingRightPx: Math.round(padR),
          leftZoneWidth: 0,
          cutoutSpacerWidth: 0,
          rightZoneWidth: 0,
          cutoutBorderRadius,
        };
      }

      const belowLeftTop = exactCutoutHeightPx + 10;
      return {
        mode: 'below-safe-top',
        hasCutout: true,
        isCompact: vw > 0 && vw < 360,
        exactCutoutHeightPx,
        headerTopPx: belowLeftTop,
        bandBottomPx: Math.round(belowLeftTop + rowHeight + 6),
        paddingLeftPx: Math.max(10, safeLeft + 10),
        paddingRightPx: Math.max(10, safeRight + 10),
        leftZoneWidth: 0,
        cutoutSpacerWidth: 0,
        rightZoneWidth: 0,
        cutoutBorderRadius,
      };
    }

    if (cutout.position === 'right') {
      const padL = Math.max(safeLeft + 10, 10);
      const padR = Math.max(safeRight + 10, vw - cutout.left + 6);
      const remaining = vw - padL - padR;
      const fitsBeside = !isWideSystemNotch && remaining >= Math.round(minTotalRowWidth * 0.82);

      if (fitsBeside) {
        const isCompact = remaining < minTotalRowWidth;
        const effectiveRowH = isCompact ? Math.min(rowHeight, 36) : rowHeight;
        const bandBottom = Math.max(alignedTop + effectiveRowH + 8, exactCutoutHeightPx + 10);
        return {
          mode: 'offset-right',
          hasCutout: true,
          isCompact,
          exactCutoutHeightPx,
          headerTopPx: alignedTop,
          bandBottomPx: Math.round(bandBottom),
          paddingLeftPx: Math.round(padL),
          paddingRightPx: Math.round(padR),
          leftZoneWidth: 0,
          cutoutSpacerWidth: 0,
          rightZoneWidth: 0,
          cutoutBorderRadius,
        };
      }

      const belowRightTop = exactCutoutHeightPx + 10;
      return {
        mode: 'below-safe-top',
        hasCutout: true,
        isCompact: vw > 0 && vw < 360,
        exactCutoutHeightPx,
        headerTopPx: belowRightTop,
        bandBottomPx: Math.round(belowRightTop + rowHeight + 6),
        paddingLeftPx: Math.max(10, safeLeft + 10),
        paddingRightPx: Math.max(10, safeRight + 10),
        leftZoneWidth: 0,
        cutoutSpacerWidth: 0,
        rightZoneWidth: 0,
        cutoutBorderRadius,
      };
    }
  }

  // No cutout detected: comfortable top clearance away from top screen frame
  const baseSafeTop = Math.round(safeTop);
  const comfortableTop = Math.max(10, baseSafeTop + 8);
  return {
    mode: 'below-safe-top',
    hasCutout,
    isCompact: vw > 0 && vw < 360,
    exactCutoutHeightPx: baseSafeTop,
    headerTopPx: comfortableTop,
    bandBottomPx: Math.round(comfortableTop + rowHeight + 6),
    paddingLeftPx: Math.round(Math.max(10, safeLeft + 10)),
    paddingRightPx: Math.round(Math.max(10, safeRight + 10)),
    leftZoneWidth: 0,
    cutoutSpacerWidth: 0,
    rightZoneWidth: 0,
    cutoutBorderRadius,
  };
}

export function initViewportAndCutoutTracking(): void {
  if (trackingInitialized || typeof window === 'undefined') return;
  trackingInitialized = true;

  const sync = (invalidateEnv = false) => {
    if (invalidateEnv) envInsetsCache = null;
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      applyViewportAndCutoutMetrics();
    });
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => sync(true), { once: true });
  } else {
    measureCssEnvInsets(true);
    applyViewportAndCutoutMetrics();
  }

  window.addEventListener('resize', () => sync(true), { passive: true });
  window.addEventListener(
    'orientationchange',
    () => {
      sync(true);
      window.setTimeout(() => sync(true), 120);
      window.setTimeout(() => sync(true), 320);
    },
    { passive: true },
  );
  try {
    window.screen?.orientation?.addEventListener?.('change', () => {
      sync(true);
      window.setTimeout(() => sync(true), 120);
    });
  } catch {}
  window.addEventListener('android-insets-updated', () => sync(true));
  window.visualViewport?.addEventListener('resize', () => sync(false));

  // Listen to W3C Device Posture API changes when supported (fold / unfold transitions)
  try {
    const dp = (navigator as any)?.devicePosture;
    if (dp && typeof dp.addEventListener === 'function') {
      dp.addEventListener('change', () => sync(true));
    }
  } catch {}

  // Listen to CSS Viewport Segments media query transitions
  try {
    const hq = window.matchMedia?.('(horizontal-viewport-segments: 2)');
    const vq = window.matchMedia?.('(vertical-viewport-segments: 2)');
    hq?.addEventListener?.('change', () => sync(true));
    vq?.addEventListener?.('change', () => sync(true));
  } catch {}
}

