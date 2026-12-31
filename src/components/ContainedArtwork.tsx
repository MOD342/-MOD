import React, { useEffect, useState } from 'react';
import { FALLBACK_POSTER_DATA_URL } from '../utils/posterFallback';

interface ContainedArtworkProps {
  src?: string | null;
  alt: string;
  fallbackSrc?: string;
  loading?: 'eager' | 'lazy';
  decoding?: 'async' | 'sync' | 'auto';
  fetchPriority?: 'high' | 'low' | 'auto';
  className?: string;
  imgClassName?: string;
  fit?: 'cover' | 'contain';
  withAmbient?: boolean;
  smartWideFallback?: boolean;
  onErrorFallback?: (currentSrc: string) => string | null;
}

export default function ContainedArtwork({
  src,
  alt,
  fallbackSrc = FALLBACK_POSTER_DATA_URL,
  loading = 'lazy',
  decoding = 'async',
  fetchPriority = 'auto',
  className = 'w-full h-full',
  imgClassName = '',
  fit = 'cover',
  smartWideFallback = false,
  onErrorFallback,
}: ContainedArtworkProps) {
  const normalizedSrc = typeof src === 'string' && src.trim() ? src.trim() : fallbackSrc;
  const [currentSrc, setCurrentSrc] = useState<string>(normalizedSrc);
  const [isNonWide, setIsNonWide] = useState(false);

  useEffect(() => {
    setCurrentSrc(normalizedSrc);
    setIsNonWide(false);
  }, [normalizedSrc]);

  const handleLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    if (!smartWideFallback) return;
    const el = e.currentTarget;
    const w = el.naturalWidth || 0;
    const h = el.naturalHeight || 0;
    if (w > 0 && h > 0) {
      setIsNonWide(w / h < 1.25 || w < 480);
    }
  };

  const handleError = () => {
    if (onErrorFallback) {
      const next = onErrorFallback(currentSrc);
      if (next && next !== currentSrc) {
        setCurrentSrc(next);
        setIsNonWide(false);
        return;
      }
    }
    if (currentSrc !== fallbackSrc) {
      setCurrentSrc(fallbackSrc);
      setIsNonWide(false);
    }
  };

  const useAmbientContain = smartWideFallback && isNonWide;
  const fitClass = useAmbientContain || fit === 'contain' ? 'object-contain' : 'object-cover';

  return (
    <div className={`relative overflow-hidden bg-neutral-950 ${className}`}>
      {useAmbientContain && (
        <img
          src={currentSrc}
          alt=""
          aria-hidden="true"
          decoding="async"
          referrerPolicy="no-referrer"
          draggable={false}
          className="absolute inset-0 w-full h-full object-cover object-center scale-110 blur-2xl opacity-55 pointer-events-none select-none"
        />
      )}
      <img
        src={currentSrc}
        alt={alt}
        loading={loading}
        decoding={decoding}
        fetchPriority={fetchPriority}
        referrerPolicy="no-referrer"
        draggable={false}
        onLoad={handleLoad}
        onError={handleError}
        className={`${useAmbientContain ? 'relative z-[1] drop-shadow-[0_14px_34px_rgba(0,0,0,0.85)]' : ''} w-full h-full ${fitClass} pointer-events-none select-none ${useAmbientContain ? 'object-center' : imgClassName}`}
      />
    </div>
  );
}
