import React, { useId } from 'react';
import {
  Wind,
  Swords,
  Skull,
  Sparkles,
  Moon,
  Flame,
  Crown,
  Eye,
  Zap,
  Heart,
  Shield,
  Star,
  Sun,
  Feather,
} from 'lucide-react';
import { StoreItem } from '../data/storeItems';

interface CommentCardDecorProps {
  card?: Partial<StoreItem> | null;
}

/**
 * Renders crafted collectible card artwork, ornate corner filigree, crests,
 * and 5-second settle ambience inside comment cards without obscuring text.
 */
export const CommentCardDecorLayer: React.FC<CommentCardDecorProps> = ({ card }) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!card) return null;

  const id = card.id || '';
  const design = card.commentCardDesign || '';
  const kind = card.commentCardKind;
  const decor = card.commentCardDecor;

  const g1 = `cg1_${uid}`;
  const g2 = `cg2_${uid}`;

  // Subtle corner filigree helper matching collectible RPG / anime cards
  const renderFiligree = (c1: string, c2: string, thick = 1.6) => (
    <svg
      viewBox="0 0 320 110"
      className="absolute inset-0 w-full h-full pointer-events-none select-none"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={g1} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={c1} />
          <stop offset="50%" stopColor={c2} />
          <stop offset="100%" stopColor={c1} />
        </linearGradient>
      </defs>
      {/* Top-left ornate bracket */}
      <path d="M2,22 L2,2 L26,2" fill="none" stroke={`url(#${g1})`} strokeWidth={thick} strokeLinecap="square" />
      <path d="M6,16 L6,6 L18,6" fill="none" stroke={c1} strokeWidth="0.7" opacity="0.55" />
      {/* Top-right ornate bracket */}
      <path d="M318,22 L318,2 L294,2" fill="none" stroke={`url(#${g1})`} strokeWidth={thick} strokeLinecap="square" />
      <path d="M314,16 L314,6 L302,6" fill="none" stroke={c1} strokeWidth="0.7" opacity="0.55" />
      {/* Bottom-left ornate bracket */}
      <path d="M2,88 L2,108 L26,108" fill="none" stroke={`url(#${g1})`} strokeWidth={thick} strokeLinecap="square" />
      <path d="M6,94 L6,104 L18,104" fill="none" stroke={c1} strokeWidth="0.7" opacity="0.55" />
      {/* Bottom-right ornate bracket */}
      <path d="M318,88 L318,108 L294,108" fill="none" stroke={`url(#${g1})`} strokeWidth={thick} strokeLinecap="square" />
      <path d="M314,94 L314,104 L302,104" fill="none" stroke={c1} strokeWidth="0.7" opacity="0.55" />
      {/* Center top diamond clasp */}
      <path d="M154,2 L160,7 L166,2 L160,-1 Z" fill={c1} opacity="0.75" />
    </svg>
  );

  // Bespoke Showcase Exclusive Card Designs (VIP-Only & Real-Money-Only)
  if (design === 'obsidian_royal' || id === 'cc_vip_obsidian_royal') {
    return (
      <div className="absolute inset-0 pointer-events-none overflow-hidden select-none" aria-hidden="true">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,rgba(251,191,36,0.18),transparent_55%),radial-gradient(ellipse_at_bottom_right,rgba(217,119,6,0.16),transparent_60%)] card-anim-settle" />
        <svg viewBox="0 0 320 110" className="absolute inset-0 w-full h-full opacity-90" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id={g2} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fef08a" />
              <stop offset="50%" stopColor="#d97706" />
              <stop offset="100%" stopColor="#78350f" />
            </linearGradient>
          </defs>
          {/* Floating golden sovereign crown crest on left edge */}
          <g transform="translate(22, 18)" opacity="0.52">
            <path d="M4,24 L8,4 L20,16 L30,0 L40,16 L52,4 L56,24 Z" fill={`url(#${g2})`} stroke="#451a03" strokeWidth="1" strokeLinejoin="round" />
            <rect x="6" y="25" width="48" height="6" rx="2" fill="#09090b" stroke={`url(#${g2})`} strokeWidth="1.2" />
            <circle cx="30" cy="28" r="2.2" fill="#fef08a" />
          </g>
          {/* Subtle diagonal obsidian blade sheen */}
          <path d="M0,108 L92,0 L118,0 L26,108 Z" fill="rgba(251,191,36,0.06)" />
          <path d="M235,108 L295,22 L318,22 L258,108 Z" fill="rgba(251,191,36,0.07)" />
          {/* Double inner royal border line */}
          <rect x="4" y="4" width="312" height="102" rx="9" fill="none" stroke={`url(#${g2})`} strokeWidth="0.9" opacity="0.6" />
        </svg>
        {renderFiligree('#fef08a', '#d97706', 2.2)}
      </div>
    );
  }

  if (design === 'phoenix_scroll' || id === 'cc_paid_phoenix_scroll') {
    return (
      <div className="absolute inset-0 pointer-events-none overflow-hidden select-none" aria-hidden="true">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_left,rgba(249,115,22,0.28),transparent_55%),radial-gradient(ellipse_at_right,rgba(225,29,72,0.22),transparent_60%)] card-anim-settle" />
        <svg viewBox="0 0 320 110" className="absolute inset-0 w-full h-full opacity-85" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id={g2} x1="0%" y1="100%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#e11d48" />
              <stop offset="55%" stopColor="#f97316" />
              <stop offset="100%" stopColor="#fef08a" />
            </linearGradient>
          </defs>
          {/* Sweeping phoenix flame wings hugging left & right */}
          <path d="M-8,96 C12,72 6,46 32,20 C24,42 36,56 54,48 C34,76 18,92 -8,96 Z" fill={`url(#${g2})`} opacity="0.52" />
          <path d="M328,14 C308,38 314,64 288,90 C296,68 284,54 266,62 C286,34 302,18 328,14 Z" fill={`url(#${g2})`} opacity="0.45" />
          <path d="M0,98 Q160,72 320,102" fill="none" stroke={`url(#${g2})`} strokeWidth="1.4" opacity="0.5" />
          <circle cx="48" cy="24" r="2.2" fill="#fef08a" opacity="0.85" />
          <circle cx="64" cy="36" r="1.5" fill="#fb923c" opacity="0.8" />
          <circle cx="272" cy="76" r="2" fill="#fef08a" opacity="0.75" />
        </svg>
        {renderFiligree('#fef08a', '#f97316', 2.2)}
      </div>
    );
  }

  if (design === 'leviathan_tide' || id === 'cc_paid_leviathan_tide') {
    return (
      <div className="absolute inset-0 pointer-events-none overflow-hidden select-none" aria-hidden="true">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_bottom_left,rgba(6,182,212,0.28),transparent_58%),radial-gradient(ellipse_at_top_right,rgba(59,130,246,0.22),transparent_55%)] card-anim-settle" />
        <svg viewBox="0 0 320 110" className="absolute inset-0 w-full h-full opacity-88" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id={g2} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#a5f3fc" />
              <stop offset="50%" stopColor="#06b6d4" />
              <stop offset="100%" stopColor="#1d4ed8" />
            </linearGradient>
          </defs>
          {/* Layered abyssal sea-dragon waves */}
          <path d="M0,82 Q52,44 108,74 T224,68 T320,54 L320,110 L0,110 Z" fill={`url(#${g2})`} opacity="0.28" />
          <path d="M0,92 Q68,58 134,88 T268,78 T320,72" fill="none" stroke="#a5f3fc" strokeWidth="1.5" opacity="0.6" />
          {/* Trident crest on left */}
          <g transform="translate(26, 20)" opacity="0.45">
            <path d="M18,0 L21,16 L31,8 L25,22 L18,46 L11,22 L5,8 L15,16 Z" fill={`url(#${g2})`} stroke="#e0f2fe" strokeWidth="0.7" />
          </g>
          {/* Glowing pearls */}
          <circle cx="88" cy="36" r="3" fill="#e0f2fe" opacity="0.7" />
          <circle cx="242" cy="24" r="2.2" fill="#a5f3fc" opacity="0.65" />
          <circle cx="288" cy="48" r="1.8" fill="#67e8f9" opacity="0.7" />
        </svg>
        {renderFiligree('#a5f3fc', '#0284c7', 2.2)}
      </div>
    );
  }

  if (id === 'cc_gear_fifth') {
    return (
      <div className="absolute inset-0 pointer-events-none overflow-hidden select-none" aria-hidden="true">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(255,255,255,0.22),transparent_48%),radial-gradient(circle_at_bottom_right,rgba(251,191,36,0.2),transparent_55%)] card-anim-settle" />
        <svg viewBox="0 0 320 110" className="absolute inset-0 w-full h-full opacity-75" preserveAspectRatio="xMidYMid slice">
          <path d="M8,76 C22,56 42,60 54,74 C66,58 88,62 96,78 C78,86 24,88 8,76 Z" fill="rgba(255,255,255,0.16)" stroke="#fde047" strokeWidth="1.2" />
          <path d="M236,30 C250,14 270,16 282,30 C294,16 310,20 318,34 C296,42 252,42 236,30 Z" fill="rgba(255,255,255,0.14)" stroke="#ffffff" strokeWidth="1" />
          <path d="M18,22 L28,12 L24,24 L36,16" fill="none" stroke="#fde047" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
        {renderFiligree('#fef9c3', '#f59e0b', 2)}
      </div>
    );
  }

  if (id === 'cc_unlimited_void') {
    return (
      <div className="absolute inset-0 pointer-events-none overflow-hidden select-none" aria-hidden="true">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_25%_35%,rgba(129,140,248,0.28),transparent_50%),radial-gradient(circle_at_80%_75%,rgba(56,189,248,0.22),transparent_50%)] card-anim-settle" />
        <svg viewBox="0 0 320 110" className="absolute inset-0 w-full h-full opacity-80" preserveAspectRatio="xMidYMid slice">
          <ellipse cx="64" cy="54" rx="56" ry="18" fill="none" stroke="#a5f3fc" strokeWidth="1.2" transform="rotate(-18 64 54)" opacity="0.65" />
          <ellipse cx="64" cy="54" rx="46" ry="14" fill="none" stroke="#c084fc" strokeWidth="1" strokeDasharray="5 4" transform="rotate(24 64 54)" opacity="0.6" />
          <circle cx="64" cy="54" r="10" fill="#05020d" stroke="#ffffff" strokeWidth="1.5" />
          <circle cx="240" cy="24" r="1.8" fill="#ffffff" />
          <circle cx="282" cy="64" r="2.2" fill="#a5f3fc" />
          <circle cx="195" cy="84" r="1.6" fill="#c084fc" />
        </svg>
        {renderFiligree('#e0f2fe', '#818cf8', 2)}
      </div>
    );
  }

  if (id === 'cc_sukuna_ember') {
    return (
      <div className="absolute inset-0 pointer-events-none overflow-hidden select-none" aria-hidden="true">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_bottom_left,rgba(225,29,72,0.3),transparent_55%)] card-anim-settle" />
        <svg viewBox="0 0 320 110" className="absolute inset-0 w-full h-full opacity-80" preserveAspectRatio="xMidYMid slice">
          <path d="M18,96 L64,12 M34,98 L76,22 M250,14 L298,86" stroke="rgba(251,113,133,0.45)" strokeWidth="1.8" strokeLinecap="round" />
          <rect x="20" y="34" width="44" height="4" rx="1.5" fill="rgba(225,29,72,0.55)" />
          <rect x="25" y="42" width="34" height="3" rx="1" fill="rgba(244,63,94,0.45)" />
          <rect x="28" y="38" width="4" height="58" fill="rgba(190,18,60,0.5)" />
          <rect x="52" y="38" width="4" height="58" fill="rgba(190,18,60,0.5)" />
        </svg>
        {renderFiligree('#fda4af', '#be123c', 2)}
      </div>
    );
  }

  if (id === 'cc_orv_starstream') {
    return (
      <div className="absolute inset-0 pointer-events-none overflow-hidden select-none" aria-hidden="true">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,rgba(199,210,254,0.24),transparent_55%),radial-gradient(ellipse_at_bottom_right,rgba(56,189,248,0.18),transparent_55%)] card-anim-settle" />
        <svg viewBox="0 0 320 110" className="absolute inset-0 w-full h-full opacity-85" preserveAspectRatio="xMidYMid slice">
          <path d="M22,74 L58,34 L104,48 L142,20 M218,84 L256,42 L298,58" fill="none" stroke="rgba(224,231,255,0.42)" strokeWidth="1.1" />
          <circle cx="22" cy="74" r="2.6" fill="#ffffff" />
          <circle cx="58" cy="34" r="3" fill="#fde047" />
          <circle cx="104" cy="48" r="2.2" fill="#e0f2fe" />
          <circle cx="142" cy="20" r="2.8" fill="#ffffff" />
          <circle cx="256" cy="42" r="2.6" fill="#fde047" />
          <circle cx="298" cy="58" r="2" fill="#e0f2fe" />
        </svg>
        {renderFiligree('#e0e7ff', '#6366f1', 2)}
      </div>
    );
  }

  if (kind === 'emoji' && decor) {
    const tokens = decor.split(/\s+/).filter(Boolean);
    return (
      <div className="absolute inset-0 pointer-events-none overflow-hidden select-none" aria-hidden="true">
        <div className="absolute -left-2 -bottom-2 text-4xl opacity-25 rotate-[-12deg]">
          {tokens[0] || '✨'}
        </div>
        {tokens[1] && (
          <div className="absolute left-14 top-2 text-lg opacity-25 rotate-[14deg]">
            {tokens[1]}
          </div>
        )}
        {tokens[2] && (
          <div className="absolute right-4 bottom-2 text-base opacity-25">
            {tokens[2]}
          </div>
        )}
        {renderFiligree('rgba(255,255,255,0.38)', 'rgba(255,255,255,0.12)', 1.3)}
      </div>
    );
  }

  if (kind === 'symbol') {
    const iconMap: Record<string, any> = {
      swords: Swords,
      skull: Skull,
      wind: Wind,
      moon: Moon,
      flame: Flame,
      crown: Crown,
      eye: Eye,
      zap: Zap,
      heart: Heart,
      shield: Shield,
      star: Star,
      sun: Sun,
      feather: Feather,
    };
    const SymbolIcon = (decor && iconMap[decor]) || Sparkles;
    return (
      <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
        <div className="absolute -left-3 -bottom-3 w-20 h-20 rounded-full border border-white/[0.12] flex items-center justify-center opacity-30">
          <SymbolIcon size={34} className={card.commentCardAccent || 'text-white'} />
        </div>
        <div className="absolute left-4 top-2.5 opacity-25">
          <SymbolIcon size={14} className={card.commentCardAccent || 'text-white'} />
        </div>
        {renderFiligree('rgba(255,255,255,0.42)', 'rgba(255,255,255,0.15)', 1.4)}
      </div>
    );
  }

  if (kind === 'art') {
    if (decor === 'crimson_moon') {
      return (
        <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
          <svg viewBox="0 0 240 100" className="absolute inset-0 w-full h-full opacity-45" preserveAspectRatio="xMidYMid slice">
            <circle cx="42" cy="36" r="24" fill="rgba(244,63,94,0.38)" />
            <circle cx="42" cy="36" r="18" fill="rgba(225,29,72,0.58)" />
            <path d="M12 72 C24 58, 46 60, 56 72 C68 62, 84 66, 90 76 C72 82, 28 82, 12 72 Z" fill="rgba(255,255,255,0.14)" stroke="rgba(244,63,94,0.58)" strokeWidth="1.2" />
            <path d="M150 28 C162 18, 180 20, 188 30 C196 24, 210 26, 214 34 C198 38, 162 38, 150 28 Z" fill="rgba(244,63,94,0.24)" />
          </svg>
          {renderFiligree('#fb7185', '#9f1239', 1.6)}
        </div>
      );
    }

    if (decor === 'ukiyo_wave') {
      return (
        <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
          <svg viewBox="0 0 240 100" className="absolute inset-0 w-full h-full opacity-45" preserveAspectRatio="xMidYMid slice">
            <path d="M0 78 Q40 42 84 70 T172 68 T240 58 L240 100 L0 100 Z" fill="rgba(56,189,248,0.26)" />
            <path d="M0 86 Q55 58 104 82 T204 78 T240 72" fill="none" stroke="rgba(165,243,252,0.58)" strokeWidth="1.6" />
            <circle cx="34" cy="48" r="3" fill="rgba(224,242,254,0.65)" />
            <circle cx="48" cy="40" r="2" fill="rgba(224,242,254,0.45)" />
          </svg>
          {renderFiligree('#7dd3fc', '#0369a1', 1.6)}
        </div>
      );
    }

    if (decor === 'torii_gate') {
      return (
        <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
          <svg viewBox="0 0 240 100" className="absolute inset-0 w-full h-full opacity-45" preserveAspectRatio="xMidYMid slice">
            <circle cx="46" cy="42" r="22" fill="rgba(249,115,22,0.26)" />
            <rect x="20" y="24" width="52" height="5" rx="2" fill="rgba(239,68,68,0.72)" />
            <rect x="24" y="34" width="44" height="3.5" rx="1" fill="rgba(239,68,68,0.55)" />
            <rect x="28" y="29" width="5" height="60" fill="rgba(220,38,38,0.62)" />
            <rect x="59" y="29" width="5" height="60" fill="rgba(220,38,38,0.62)" />
          </svg>
          {renderFiligree('#fdba74', '#dc2626', 1.6)}
        </div>
      );
    }

    if (decor === 'eclipse_ring') {
      return (
        <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
          <svg viewBox="0 0 240 100" className="absolute inset-0 w-full h-full opacity-50" preserveAspectRatio="xMidYMid slice">
            <circle cx="46" cy="48" r="26" fill="none" stroke="rgba(244,63,94,0.68)" strokeWidth="2.6" />
            <circle cx="46" cy="48" r="20" fill="rgba(0,0,0,0.7)" />
            <circle cx="52" cy="42" r="3" fill="rgba(254,205,211,0.85)" />
            <path d="M0 84 Q120 62 240 88" fill="none" stroke="rgba(244,63,94,0.42)" strokeWidth="1.2" />
          </svg>
          {renderFiligree('#fda4af', '#be123c', 1.8)}
        </div>
      );
    }

    if (decor === 'aurora_peaks') {
      return (
        <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
          <svg viewBox="0 0 240 100" className="absolute inset-0 w-full h-full opacity-45" preserveAspectRatio="xMidYMid slice">
            <polygon points="0,100 38,38 78,100" fill="rgba(45,212,191,0.24)" />
            <polygon points="48,100 92,48 138,100" fill="rgba(56,189,248,0.2)" />
            <path d="M0 24 Q65 4 130 28 T240 18" fill="none" stroke="rgba(110,231,183,0.52)" strokeWidth="2.5" />
            <path d="M0 34 Q80 12 150 38 T240 26" fill="none" stroke="rgba(125,211,252,0.38)" strokeWidth="1.5" />
          </svg>
          {renderFiligree('#6ee7b7', '#0284c7', 1.6)}
        </div>
      );
    }

    if (decor === 'bamboo_grove') {
      return (
        <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
          <svg viewBox="0 0 240 100" className="absolute inset-0 w-full h-full opacity-40" preserveAspectRatio="xMidYMid slice">
            <rect x="20" y="0" width="5" height="100" fill="rgba(52,211,153,0.5)" />
            <rect x="38" y="0" width="4" height="100" fill="rgba(16,185,129,0.38)" />
            <rect x="54" y="0" width="6" height="100" fill="rgba(52,211,153,0.42)" />
            <line x1="18" y1="30" x2="27" y2="30" stroke="rgba(209,250,229,0.72)" strokeWidth="1.5" />
            <line x1="52" y1="54" x2="62" y2="54" stroke="rgba(209,250,229,0.72)" strokeWidth="1.5" />
            <path d="M25 22 Q36 16 42 24" fill="rgba(52,211,153,0.5)" />
          </svg>
          {renderFiligree('#a7f3d0', '#059669', 1.6)}
        </div>
      );
    }

    if (decor === 'lotus_pond') {
      return (
        <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
          <svg viewBox="0 0 240 100" className="absolute inset-0 w-full h-full opacity-45" preserveAspectRatio="xMidYMid slice">
            <ellipse cx="44" cy="76" rx="28" ry="8" fill="rgba(56,189,248,0.24)" />
            <path d="M44 74 C36 58, 22 60, 26 70 C32 74, 40 74, 44 74 Z" fill="rgba(244,114,182,0.55)" />
            <path d="M44 74 C52 58, 66 60, 62 70 C56 74, 48 74, 44 74 Z" fill="rgba(244,114,182,0.55)" />
            <path d="M44 74 C38 52, 44 44, 44 44 C44 44, 50 52, 44 74 Z" fill="rgba(251,207,232,0.7)" />
          </svg>
          {renderFiligree('#fbcfe8', '#ec4899', 1.6)}
        </div>
      );
    }

    return (
      <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
        <svg viewBox="0 0 240 100" className="absolute inset-0 w-full h-full opacity-45" preserveAspectRatio="xMidYMid slice">
          <polygon points="18,100 34,26 50,100" fill="rgba(139,92,246,0.38)" />
          <polygon points="44,100 58,44 72,100" fill="rgba(167,139,250,0.28)" />
          <polygon points="175,100 192,38 208,100" fill="rgba(124,58,237,0.32)" />
          <circle cx="34" cy="22" r="4" fill="rgba(196,181,253,0.75)" />
        </svg>
        {renderFiligree('#c4b5fd', '#7c3aed', 1.6)}
      </div>
    );
  }

  if (kind === 'fx') {
    if (decor === 'cyber_scan') {
      return (
        <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
          <div className="absolute -left-8 -top-8 w-36 h-36 rounded-full bg-fuchsia-500/20 blur-2xl card-anim-settle" />
          <div className="absolute right-0 bottom-0 w-32 h-24 rounded-full bg-cyan-400/15 blur-xl" />
          <div className="absolute inset-0 opacity-20 bg-[linear-gradient(120deg,transparent_25%,rgba(232,121,249,0.28)_50%,transparent_75%)]" />
          {renderFiligree('#67e8f9', '#d946ef', 1.7)}
        </div>
      );
    }

    if (decor === 'golden_shimmer' || decor === 'starfield') {
      return (
        <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
          <div className="absolute -left-6 -top-6 w-32 h-32 rounded-full bg-amber-400/22 blur-2xl card-anim-settle" />
          <div className="absolute right-6 bottom-0 w-28 h-20 rounded-full bg-rose-500/15 blur-xl" />
          <span className="absolute left-8 top-3 text-xs text-amber-200/75">✦</span>
          <span className="absolute left-20 bottom-3 text-[10px] text-yellow-300/65">✦</span>
          <span className="absolute right-12 top-2.5 text-[10px] text-amber-200/55">✦</span>
          {renderFiligree('#fef08a', '#f59e0b', 1.7)}
        </div>
      );
    }

    if (decor === 'emerald_matrix') {
      return (
        <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
          <div className="absolute -left-6 -bottom-6 w-36 h-36 rounded-full bg-emerald-500/22 blur-2xl card-anim-settle" />
          <div className="absolute inset-0 opacity-20 bg-[repeating-linear-gradient(90deg,transparent,transparent_18px,rgba(52,211,153,0.24)_19px)]" />
          <span className="absolute left-10 top-2.5 text-[10px] font-mono text-emerald-300/55">101</span>
          <span className="absolute left-24 bottom-2.5 text-[10px] font-mono text-lime-300/45">011</span>
          {renderFiligree('#6ee7b7', '#10b981', 1.7)}
        </div>
      );
    }

    if (decor === 'crimson_ember') {
      return (
        <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
          <div className="absolute -left-8 bottom-0 w-36 h-36 rounded-full bg-orange-600/25 blur-2xl card-anim-settle" />
          <div className="absolute right-0 -top-6 w-28 h-24 rounded-full bg-rose-600/20 blur-xl" />
          <span className="absolute left-12 top-3 w-1.5 h-1.5 rounded-full bg-amber-300/80" />
          <span className="absolute left-24 bottom-4 w-1 h-1 rounded-full bg-orange-400/75" />
          <span className="absolute left-6 bottom-6 w-1 h-1 rounded-full bg-rose-300/75" />
          {renderFiligree('#fdba74', '#e11d48', 1.7)}
        </div>
      );
    }

    if (decor === 'frost_crystals') {
      return (
        <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
          <div className="absolute -left-8 -top-6 w-36 h-36 rounded-full bg-sky-400/22 blur-2xl card-anim-settle" />
          <div className="absolute right-0 bottom-0 w-32 h-24 rounded-full bg-cyan-300/15 blur-xl" />
          <span className="absolute left-10 top-3 text-xs text-cyan-100/75">❄</span>
          <span className="absolute left-24 bottom-3 text-[10px] text-sky-200/65">✧</span>
          <span className="absolute right-12 top-3 text-[10px] text-cyan-200/55">❄</span>
          {renderFiligree('#e0f2fe', '#38bdf8', 1.7)}
        </div>
      );
    }

    return (
      <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
        <div className="absolute -left-8 top-0 w-36 h-36 rounded-full bg-indigo-500/25 blur-2xl card-anim-settle" />
        <div className="absolute right-2 -bottom-6 w-28 h-28 rounded-full bg-sky-400/20 blur-xl" />
        <div className="absolute left-6 top-1/2 -translate-y-1/2 w-16 h-16 rounded-full border border-indigo-300/20" />
        {renderFiligree('#c7d2fe', '#6366f1', 1.7)}
      </div>
    );
  }

  return null;
};
