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
  fit?: 'cover' | 'contain' | 'fill';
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
  fit = 'cover',
  onErrorFallback,
}: ContainedArtworkProps) {
  const [currentSrc, setCurrentSrc] = useState<string>(src || fallbackSrc);

  useEffect(() => {
    setCurrentSrc(src || fallbackSrc);
  }, [src, fallbackSrc]);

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

  const fitClass =
    fit === 'fill'
      ? 'object-fill'
      : fit === 'contain'
      ? 'object-contain'
      : 'object-cover';

  return (
    <div className={`relative overflow-hidden bg-neutral-950 ${className}`}>
      <img
        src={currentSrc}
        alt={alt}
        loading={loading}
        decoding={decoding}
        fetchPriority={fetchPriority}
        referrerPolicy="no-referrer"
        draggable={false}
        onError={handleError}
        className={`w-full h-full ${fitClass} pointer-events-none select-none ${imgClassName}`}
      />
    </div>
  );
}
