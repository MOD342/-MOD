import React, { useEffect, useMemo, useRef, useState } from 'react';
import AdScriptRunner from './AdScriptRunner';
import { useTheme } from '../contexts/ThemeContext';
import {
  buildRemoteAdFrameUrl,
  getRemoteAdSlotCode,
  isRemoteAdSlotActive,
  useRemoteAdsConfig,
  type RemoteAdsPlacements,
  type RemoteAdSlotName,
} from '../services/remoteAdsService';

interface RemoteAdSlotProps {
  slot: RemoteAdSlotName;
  placement: keyof RemoteAdsPlacements;
  className?: string;
  hideLabel?: boolean;
  forceShow?: boolean;
}

/**
 * Displays a remote-controlled ad slot (Adsterra or any future provider edited in AdminDashboard).
 * Defaults to a cross-origin iframe served from mod.z-mod342.workers.dev/api/ads/slot so the ad
 * network receives the registered domain while remaining completely isolated from the app DOM,
 * authentication tokens, localStorage, and AndroidNativeBridge.
 */
export default function RemoteAdSlot({
  slot,
  placement,
  className = '',
  forceShow = false,
}: RemoteAdSlotProps) {
  const cfg = useRemoteAdsConfig();
  const { resolvedTheme } = useTheme();
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [frameFailed, setFrameFailed] = useState(false);
  const [collapsedEmpty, setCollapsedEmpty] = useState(false);
  const [measuredHeight, setMeasuredHeight] = useState<number | null>(null);

  const colorScheme: 'dark' | 'light' = resolvedTheme === 'light' ? 'light' : 'dark';

  const active = useMemo(() => {
    if (forceShow) return Boolean(getRemoteAdSlotCode(cfg, slot).trim());
    return isRemoteAdSlotActive(cfg, placement, slot);
  }, [cfg, forceShow, placement, slot]);

  const snippet = getRemoteAdSlotCode(cfg, slot);
  const frameUrl = useMemo(
    () => buildRemoteAdFrameUrl(cfg, slot, colorScheme),
    [cfg, slot, colorScheme],
  );

  const expectedOrigin = useMemo(() => {
    try {
      return new URL(frameUrl).origin;
    } catch {
      return '';
    }
  }, [frameUrl]);

  useEffect(() => {
    setCollapsedEmpty(false);
    setMeasuredHeight(null);
  }, [frameUrl]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onMessage = (event: MessageEvent) => {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) return;
      if (expectedOrigin && event.origin !== expectedOrigin) return;
      const data = event.data;
      if (!data || data.source !== 'otaku-ad-slot' || data.slot !== slot) return;

      if (data.hasContent) {
        setCollapsedEmpty(false);
        const h = Number(data.height);
        if (slot === 'native' && Number.isFinite(h) && h >= 40) {
          setMeasuredHeight(Math.min(Math.max(Math.ceil(h), 90), 420));
        }
      } else if (data.timedOut) {
        setCollapsedEmpty(true);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [expectedOrigin, slot]);

  if (!active || !snippet.trim()) return null;

  const isBanner320 = slot === 'banner320';
  const isBanner300 = slot === 'banner300';

  const frameSizeClass = collapsedEmpty
    ? 'w-full h-0 opacity-0 pointer-events-none'
    : isBanner320
    ? 'w-[320px] max-w-full h-[54px]'
    : isBanner300
    ? 'w-[300px] max-w-full h-[258px]'
    : measuredHeight
    ? 'w-full max-w-3xl'
    : 'w-full max-w-3xl min-h-[120px]';

  const useCrossOriginFrame = cfg.useWorkerFrame && !frameFailed;
  const schemeClass = colorScheme === 'light' ? '[color-scheme:light]' : '[color-scheme:dark]';

  return (
    <div
      className={`w-full flex items-center justify-center ${
        collapsedEmpty ? 'h-0 overflow-hidden m-0 p-0' : className
      }`}
    >
      {useCrossOriginFrame ? (
        <iframe
          ref={iframeRef}
          key={`${slot}:${cfg.version}:${cfg.frameOrigin}:${colorScheme}`}
          src={frameUrl}
          title={`ad-${slot}`}
          sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-same-origin"
          referrerPolicy="origin"
          scrolling="no"
          onError={() => setFrameFailed(true)}
          style={
            !collapsedEmpty && slot === 'native' && measuredHeight
              ? { height: `${measuredHeight}px` }
              : undefined
          }
          className={`border-0 bg-transparent block mx-auto overflow-hidden ${schemeClass} ${frameSizeClass}`}
        />
      ) : (
        <AdScriptRunner scriptCode={snippet} compact={isBanner320} />
      )}
    </div>
  );
}
