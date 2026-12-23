import React, { useEffect, useState } from 'react';
import { User as UserIcon } from 'lucide-react';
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
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [avatarUrl]);

  // Preserve every frame's true silhouette (circle, squircle, square, hexagon, octagon, triangle, rhombus)
  const effectiveShape = frame?.avatarShape || 'circle';
  const shapeClass = getAvatarShapeClass(effectiveShape);
  const safeSrc = typeof avatarUrl === 'string' ? avatarUrl.trim() : '';
  const showImage = Boolean(safeSrc) && !imgFailed;

  const avatarContent = showImage ? (
    <img
      src={safeSrc}
      alt={alt}
      onError={() => setImgFailed(true)}
      className={`w-full h-full object-cover object-[center_18%] ${imageStyle}`}
      referrerPolicy="no-referrer"
    />
  ) : (
    <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-zinc-800 via-zinc-900 to-zinc-950 text-zinc-400">
      <UserIcon className={compact ? 'w-1/2 h-1/2' : 'w-[46%] h-[46%]'} />
    </div>
  );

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
          {avatarContent}
        </div>
      ) : (
        <div className="relative z-10 w-full h-full flex items-center justify-center">
          {/* Avatar clipped strictly to its real silhouette shape so SVG rim aligns flush */}
          <div
            className={`relative z-10 w-full h-full ${shapeClass} ${backdropClass} overflow-hidden shadow-inner`}
          >
            {avatarContent}
          </div>
          {/* Shape-matched ornate vector crest / wings / crown / filigree */}
          <FrameArtworkLayer frame={frame} compact={compact} />
        </div>
      )}
    </div>
  );
}
