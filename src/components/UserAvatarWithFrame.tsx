import React from 'react';
import { StoreItem, getAvatarShapeClass } from '../data/storeItems';
import { FrameArtworkLayer } from './FrameArtworkLayer';

interface UserAvatarWithFrameProps {
  avatarUrl: string;
  frame?: StoreItem | null;
  aura?: StoreItem | null;
  sizeClass?: string;
  imageStyle?: string;
  alt?: string;
  backdropClass?: string;
  fallbackBorderClass?: string;
  className?: string;
  compact?: boolean;
}

export default function UserAvatarWithFrame({
  avatarUrl,
  frame,
  aura,
  sizeClass = 'w-12 h-12',
  imageStyle = '',
  alt = 'صورة الحساب',
  backdropClass = 'bg-[#06060a]',
  fallbackBorderClass = 'border-2 border-neutral-800',
  className = '',
  compact = false,
}: UserAvatarWithFrameProps) {
  // Preserve every frame's true silhouette (circle, squircle, square, hexagon, octagon, triangle, rhombus)
  const effectiveShape = frame?.avatarShape || 'circle';
  const shapeClass = getAvatarShapeClass(effectiveShape);

  return (
    <div className={`relative ${sizeClass} flex items-center justify-center select-none shrink-0 ${className}`}>
      {aura && (
        <div
          className={`absolute ${compact ? '-inset-1' : '-inset-2'} ${shapeClass} pointer-events-none z-0 opacity-85 ${
            aura.auraStyle || ''
          } bg-gradient-to-tr ${aura.auraGradient || 'from-purple-500/40 to-amber-500/40'} ${
            compact ? 'blur-[2px]' : 'blur-[3px]'
          }`}
        />
      )}

      {!frame ? (
        <div
          className={`relative z-10 w-full h-full rounded-full overflow-hidden ${fallbackBorderClass} bg-[#0c0c0e] shadow-inner`}
        >
          <img
            src={avatarUrl}
            alt={alt}
            className={`w-full h-full object-cover object-[center_18%] ${imageStyle}`}
            referrerPolicy="no-referrer"
          />
        </div>
      ) : (
        <div className="relative z-10 w-full h-full flex items-center justify-center">
          {/* Avatar clipped strictly to its real silhouette shape so SVG rim aligns flush */}
          <div
            className={`relative z-10 w-full h-full ${shapeClass} ${backdropClass} overflow-hidden shadow-inner`}
          >
            <img
              src={avatarUrl}
              alt={alt}
              className={`w-full h-full object-cover object-[center_18%] ${imageStyle}`}
              referrerPolicy="no-referrer"
            />
          </div>
          {/* Shape-matched ornate vector crest / wings / crown / filigree */}
          <FrameArtworkLayer frame={frame} compact={compact} />
        </div>
      )}
    </div>
  );
}
