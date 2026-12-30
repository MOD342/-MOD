import React, { useMemo, useState } from 'react';
import AdScriptRunner from './AdScriptRunner';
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
  hideLabel = false,
  forceShow = false,
}: RemoteAdSlotProps) {
  const cfg = useRemoteAdsConfig();
  const [frameFailed, setFrameFailed] = useState(false);

  const active = useMemo(() => {
    if (forceShow) return Boolean(getRemoteAdSlotCode(cfg, slot).trim());
    return isRemoteAdSlotActive(cfg, placement, slot);
  }, [cfg, forceShow, placement, slot]);

  const snippet = getRemoteAdSlotCode(cfg, slot);
  const frameUrl = useMemo(() => buildRemoteAdFrameUrl(cfg, slot), [cfg, slot]);

  if (!active || !snippet.trim()) return null;

  const isBanner320 = slot === 'banner320';
  const isBanner300 = slot === 'banner300';

  const frameSizeClass = isBanner320
    ? 'w-[320px] max-w-full h-[54px]'
    : isBanner300
    ? 'w-[300px] max-w-full h-[258px]'
    : 'w-full max-w-3xl min-h-[168px]';

  const useCrossOriginFrame = cfg.useWorkerFrame && !frameFailed;

  return (
    <div className={`w-full flex flex-col items-center justify-center ${className}`}>
      <div
        className={`relative rounded-xl bg-zinc-950/65 overflow-hidden flex flex-col items-center justify-center ${
          isBanner320
            ? 'px-1.5 py-1 max-w-[336px] w-full'
            : isBanner300
            ? 'p-1.5 max-w-[316px] w-full'
            : 'p-2 w-full max-w-3xl'
        }`}
      >
        {!hideLabel && (
          <span className="text-[9px] font-bold tracking-wider text-zinc-500 leading-none mb-1 select-none">
            إعلان
          </span>
        )}
        {useCrossOriginFrame ? (
          <iframe
            key={`${slot}:${cfg.version}:${cfg.frameOrigin}`}
            src={frameUrl}
            title={`Advertisement ${slot}`}
            sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-same-origin"
            referrerPolicy="origin"
            loading="lazy"
            scrolling="no"
            onError={() => setFrameFailed(true)}
            className={`border-0 bg-transparent block mx-auto overflow-hidden ${frameSizeClass}`}
          />
        ) : (
          <AdScriptRunner scriptCode={snippet} compact={isBanner320} />
        )}
      </div>
    </div>
  );
}
