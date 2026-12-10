import React from 'react';
import { StoreItem, getAvatarShapeClass } from '../data/storeItems';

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
  const shape = frame?.avatarShape || 'circle';
  const shapeClass = getAvatarShapeClass(shape);
  const isPolygon = ['hexagon', 'octagon', 'triangle', 'rhombus'].includes(shape);
  const isTriangle = shape === 'triangle';

  const outerPad = compact ? 'p-[2px]' : 'p-[3.5px]';
  const innerPad = compact ? 'p-[1.5px]' : 'p-[2px]';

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
      ) : isPolygon ? (
        <div className={`relative z-10 w-full h-full ${frame.frameGlow || ''}`}>
          <div
            className={`w-full h-full ${shapeClass} ${
              frame.frameGradient || 'bg-gradient-to-br from-amber-300 via-purple-500 to-indigo-600'
            } relative flex items-center justify-center`}
          >
            <div
              className={`w-full h-full ${shapeClass} ${backdropClass} flex items-center justify-center ${
                isTriangle
                  ? compact
                    ? 'scale-[0.84] origin-[50%_66.7%]'
                    : 'scale-[0.86] origin-[50%_66.7%]'
                  : compact
                  ? 'scale-[0.87] origin-center'
                  : 'scale-[0.89] origin-center'
              }`}
            >
              <div
                className={`w-full h-full ${shapeClass} overflow-hidden bg-neutral-950 ${
                  isTriangle ? 'scale-[0.93] origin-[50%_66.7%]' : 'scale-[0.94] origin-center'
                }`}
              >
                <img
                  src={avatarUrl}
                  alt={alt}
                  className={`w-full h-full object-cover object-[center_18%] ${imageStyle}`}
                  referrerPolicy="no-referrer"
                />
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className={`relative z-10 w-full h-full ${frame.frameGlow || ''}`}>
          <div
            className={`w-full h-full ${shapeClass} ${
              frame.frameGradient || 'bg-gradient-to-br from-amber-300 via-purple-500 to-indigo-600'
            } ${outerPad} shadow-lg`}
          >
            <div className={`w-full h-full ${shapeClass} ${backdropClass} ${innerPad}`}>
              <div className={`w-full h-full ${shapeClass} overflow-hidden bg-neutral-950`}>
                <img
                  src={avatarUrl}
                  alt={alt}
                  className={`w-full h-full object-cover object-[center_18%] ${imageStyle}`}
                  referrerPolicy="no-referrer"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
