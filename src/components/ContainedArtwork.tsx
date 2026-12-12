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
  withAmbient?: boolean;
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
  withAmbient = true,
  onErrorFallback,
}: ContainedArtworkProps) {
  const [currentSrc, setCurrentSrc] = useState<string>(src || fallbackSrc);

  useEffect(() => {
    setCurrentSrc(src || fallbackSrc);
  }, [src, fallbackSrc]);

  const isFallback = !currentSrc || currentSrc === fallbackSrc || currentSrc.startsWith('data:image/svg+xml');

  const handleError = () => {
    if (onErrorFallback) {
      const next = onErrorFallback(currentSrc);
      if (next && next !== currentSrc) {
        setCurrentSrc(next);
        return;
      }
    }
    if (currentSrc !== fallbackSrc) {
      setCurrentSrc(fallbackSrc);
    }
  };

  return (
    <div className={`relative overflow-hidden bg-neutral-950 ${className}`}>
      {withAmbient && !isFallback && (
        <img
          src={currentSrc}
          alt=""
          aria-hidden="true"
          loading={loading}
          decoding="async"
          referrerPolicy="no-referrer"
          draggable={false}
          className="absolute inset-0 w-full h-full object-cover object-center scale-110 blur-xl brightness-[0.42] saturate-125 pointer-events-none select-none"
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
        onError={handleError}
        className={`relative z-[1] w-full h-full object-contain object-center pointer-events-none select-none ${imgClassName}`}
      />
    </div>
  );
}
