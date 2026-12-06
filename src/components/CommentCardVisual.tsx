import React from 'react';
import { Wind, Swords, Skull, Sparkles } from 'lucide-react';
import { StoreItem } from '../data/storeItems';

interface CommentCardDecorProps {
  card?: Partial<StoreItem> | null;
}

/**
 * Renders decorative background layers (Emoji, Symbols, Vector Art, or Animated FX)
 * inside comment cards in StoreView, live preview, and AnimeCommentItem.
 */
export const CommentCardDecorLayer: React.FC<CommentCardDecorProps> = ({ card }) => {
  if (!card) return null;
  const kind = card.commentCardKind;
  const decor = card.commentCardDecor;

  if (kind === 'emoji' && decor) {
    const tokens = decor.split(/\s+/).filter(Boolean);
    return (
      <div className="absolute inset-0 pointer-events-none overflow-hidden select-none" aria-hidden="true">
        <div className="absolute -left-2 -bottom-2 text-4xl opacity-20 rotate-[-12deg]">
          {tokens[0] || '✨'}
        </div>
        {tokens[1] && (
          <div className="absolute left-12 top-2 text-lg opacity-25 rotate-[14deg]">
            {tokens[1]}
          </div>
        )}
        {tokens[2] && (
          <div className="absolute right-4 bottom-2 text-base opacity-20">
            {tokens[2]}
          </div>
        )}
      </div>
    );
  }

  if (kind === 'symbol') {
    const SymbolIcon =
      decor === 'swords' ? Swords : decor === 'skull' ? Skull : decor === 'wind' ? Wind : Sparkles;
    return (
      <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
        <div className="absolute -left-3 -bottom-3 w-20 h-20 rounded-full border border-white/[0.08] flex items-center justify-center opacity-25">
          <SymbolIcon size={34} className={card.commentCardAccent || 'text-white'} />
        </div>
        <div className="absolute left-4 top-2.5 opacity-20">
          <SymbolIcon size={14} className={card.commentCardAccent || 'text-white'} />
        </div>
      </div>
    );
  }

  if (kind === 'art') {
    if (decor === 'crimson_moon') {
      return (
        <svg
          viewBox="0 0 240 100"
          className="absolute inset-0 w-full h-full pointer-events-none opacity-35"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          <circle cx="42" cy="36" r="24" fill="rgba(244,63,94,0.35)" />
          <circle cx="42" cy="36" r="18" fill="rgba(225,29,72,0.55)" />
          <path
            d="M12 72 C24 58, 46 60, 56 72 C68 62, 84 66, 90 76 C72 82, 28 82, 12 72 Z"
            fill="rgba(255,255,255,0.12)"
            stroke="rgba(244,63,94,0.55)"
            strokeWidth="1.2"
          />
          <path
            d="M150 28 C162 18, 180 20, 188 30 C196 24, 210 26, 214 34 C198 38, 162 38, 150 28 Z"
            fill="rgba(244,63,94,0.22)"
          />
        </svg>
      );
    }

    if (decor === 'ukiyo_wave') {
      return (
        <svg
          viewBox="0 0 240 100"
          className="absolute inset-0 w-full h-full pointer-events-none opacity-35"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          <path
            d="M0 78 Q40 42 84 70 T172 68 T240 58 L240 100 L0 100 Z"
            fill="rgba(56,189,248,0.22)"
          />
          <path
            d="M0 86 Q55 58 104 82 T204 78 T240 72"
            fill="none"
            stroke="rgba(165,243,252,0.5)"
            strokeWidth="1.6"
          />
          <circle cx="34" cy="48" r="3" fill="rgba(224,242,254,0.65)" />
          <circle cx="48" cy="40" r="2" fill="rgba(224,242,254,0.45)" />
        </svg>
      );
    }

    // shadow_spires
    return (
      <svg
        viewBox="0 0 240 100"
        className="absolute inset-0 w-full h-full pointer-events-none opacity-35"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <polygon points="18,100 34,26 50,100" fill="rgba(139,92,246,0.35)" />
        <polygon points="44,100 58,44 72,100" fill="rgba(167,139,250,0.25)" />
        <polygon points="175,100 192,38 208,100" fill="rgba(124,58,237,0.28)" />
        <circle cx="34" cy="22" r="4" fill="rgba(196,181,253,0.7)" />
      </svg>
    );
  }

  if (kind === 'fx') {
    if (decor === 'cyber_scan') {
      return (
        <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
          <div className="absolute -left-8 -top-8 w-36 h-36 rounded-full bg-fuchsia-500/20 blur-2xl animate-pulse" />
          <div className="absolute right-0 bottom-0 w-32 h-24 rounded-full bg-cyan-400/15 blur-xl" />
          <div className="absolute inset-0 opacity-20 bg-[linear-gradient(120deg,transparent_25%,rgba(232,121,249,0.28)_50%,transparent_75%)]" />
        </div>
      );
    }

    if (decor === 'golden_shimmer' || decor === 'starfield') {
      return (
        <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
          <div className="absolute -left-6 -top-6 w-32 h-32 rounded-full bg-amber-400/20 blur-2xl animate-pulse" />
          <div className="absolute right-6 bottom-0 w-28 h-20 rounded-full bg-rose-500/15 blur-xl" />
          <span className="absolute left-8 top-3 text-xs text-amber-200/70 animate-pulse">✦</span>
          <span className="absolute left-20 bottom-3 text-[10px] text-yellow-300/60">✦</span>
          <span className="absolute right-12 top-2.5 text-[10px] text-amber-200/50">✦</span>
        </div>
      );
    }

    // nebula_glow
    return (
      <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
        <div className="absolute -left-8 top-0 w-36 h-36 rounded-full bg-indigo-500/25 blur-2xl animate-pulse" />
        <div className="absolute right-2 -bottom-6 w-28 h-28 rounded-full bg-sky-400/20 blur-xl" />
        <div className="absolute left-6 top-1/2 -translate-y-1/2 w-16 h-16 rounded-full border border-indigo-300/20" />
      </div>
    );
  }

  return null;
};
