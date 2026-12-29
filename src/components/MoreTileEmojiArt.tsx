import React, { useId } from 'react';

interface MoreTileEmojiArtProps {
  id: string;
  className?: string;
}

/**
 * Rich, multi-layered, gradient-shaded emoji-style SVG illustrations for MoreView tiles.
 * Every SVG uses a unique scoped prefix via React useId() so gradient/filter IDs never collide.
 */
export default function MoreTileEmojiArt({
  id,
  className = 'w-13 h-13 sm:w-14 sm:h-14',
}: MoreTileEmojiArtProps) {
  const rawId = useId();
  const p = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const g = (name: string) => `${p}_${name}`;

  const baseClass = `${className} relative z-10 select-none drop-shadow-[0_6px_12px_rgba(0,0,0,0.45)] group-hover:scale-110 group-hover:-translate-y-0.5 transition-transform duration-200 ease-out`;

  switch (id) {
    case 'profile':
      return (
        <svg viewBox="0 0 64 64" className={baseClass} aria-hidden="true">
          <defs>
            <linearGradient id={g('bg')} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#1d4ed8" />
            </linearGradient>
            <linearGradient id={g('bust')} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="100%" stopColor="#bae6fd" />
            </linearGradient>
            <clipPath id={g('clip')}>
              <circle cx="32" cy="32" r="25" />
            </clipPath>
          </defs>
          {/* Glossy Sky-Blue Portrait Medallion */}
          <circle cx="32" cy="32" r="26" fill={`url(#${g('bg')})`} stroke="#93c5fd" strokeWidth="1.5" />
          <ellipse cx="24" cy="14" rx="13" ry="5" fill="#fff" opacity="0.24" />
          <g clipPath={`url(#${g('clip')})`}>
            {/* Sculpted 3D Head & Shoulders Silhouette (no uncanny face details) */}
            <circle cx="32" cy="24.5" r="9.5" fill={`url(#${g('bust')})`} />
            <path
              d="M12 56c2.5-11 9.5-17 20-17s17.5 6 20 17z"
              fill={`url(#${g('bust')})`}
            />
          </g>
          {/* Golden Sparkle Badge */}
          <circle cx="49" cy="15" r="5.5" fill="#facc15" stroke="#1e293b" strokeWidth="2" />
          <path d="M49 11.8l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z" fill="#fff" />
        </svg>
      );

    case 'history':
      return (
        <svg viewBox="0 0 64 64" className={baseClass} aria-hidden="true">
          <defs>
            <linearGradient id={g('rim')} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fde047" />
              <stop offset="55%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#b45309" />
            </linearGradient>
            <radialGradient id={g('face')} cx="45%" cy="35%" r="65%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="100%" stopColor="#fef3c7" />
            </radialGradient>
            <linearGradient id={g('arc')} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fb7185" />
              <stop offset="100%" stopColor="#e11d48" />
            </linearGradient>
          </defs>
          {/* Top crown button */}
          <rect x="28" y="5" width="8" height="6" rx="2" fill={`url(#${g('rim')})`} />
          <rect x="25" y="4" width="14" height="3.5" rx="1.7" fill="#fde047" />
          {/* Outer Gold Watch Case */}
          <circle cx="32" cy="34" r="24" fill={`url(#${g('rim')})`} />
          {/* Dial Face */}
          <circle cx="32" cy="34" r="19" fill={`url(#${g('face')})`} />
          {/* Hour markers */}
          <circle cx="32" cy="18.5" r="1.5" fill="#92400e" />
          <circle cx="47.5" cy="34" r="1.5" fill="#92400e" />
          <circle cx="32" cy="49.5" r="1.5" fill="#92400e" />
          <circle cx="16.5" cy="34" r="1.5" fill="#92400e" />
          {/* Clock Hands */}
          <path d="M32 34V23" stroke="#1e293b" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M32 34l8.5 5" stroke="#e11d48" strokeWidth="2.8" strokeLinecap="round" />
          <circle cx="32" cy="34" r="3" fill="#f59e0b" stroke="#fff" strokeWidth="1" />
          {/* Rewind Arrow Accent */}
          <path d="M12 24a21 21 0 0 1 11-12" fill="none" stroke={`url(#${g('arc')})`} strokeWidth="4.2" strokeLinecap="round" />
          <polygon points="8,24 16,28 16,19" fill="#e11d48" />
        </svg>
      );

    case 'account_settings':
      return (
        <svg viewBox="0 0 64 64" className={baseClass} aria-hidden="true">
          <defs>
            <linearGradient id={g('gear')} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#e2e8f0" />
              <stop offset="50%" stopColor="#94a3b8" />
              <stop offset="100%" stopColor="#475569" />
            </linearGradient>
            <linearGradient id={g('emerald')} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#34d399" />
              <stop offset="100%" stopColor="#059669" />
            </linearGradient>
          </defs>
          {/* Gear Teeth */}
          <g fill={`url(#${g('gear')})`}>
            <rect x="27" y="6" width="10" height="52" rx="3.5" />
            <rect x="6" y="27" width="52" height="10" rx="3.5" />
            <rect x="27" y="6" width="10" height="52" rx="3.5" transform="rotate(45 32 32)" />
            <rect x="27" y="6" width="10" height="52" rx="3.5" transform="rotate(-45 32 32)" />
          </g>
          <circle cx="32" cy="32" r="19" fill={`url(#${g('gear')})`} />
          <circle cx="32" cy="32" r="14" fill="#1e293b" />
          <circle cx="32" cy="32" r="10.5" fill={`url(#${g('emerald')})`} />
          <circle cx="32" cy="32" r="4.8" fill="#ecfdf5" />
          {/* Glossy highlight */}
          <path d="M21 20a15 15 0 0 1 19-2" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" opacity="0.55" />
        </svg>
      );

    case 'profile_appearance':
      return (
        <svg viewBox="0 0 64 64" className={baseClass} aria-hidden="true">
          <defs>
            <linearGradient id={g('wood')} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fde68a" />
              <stop offset="55%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#b45309" />
            </linearGradient>
            <linearGradient id={g('brush')} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#f472b6" />
              <stop offset="100%" stopColor="#9333ea" />
            </linearGradient>
          </defs>
          {/* Artist Palette */}
          <path
            d="M32 10C17 10 8 20 8 33c0 11 8.5 19 19 19 4 0 6.5-2.5 5.5-6-.8-2.8 1.5-5 4.8-5h5.2c7 0 12.5-5.2 12.5-12.5C55 18 45 10 32 10z"
            fill={`url(#${g('wood')})`}
          />
          {/* Thumb hole */}
          <circle cx="21" cy="41" r="4.2" fill="#18181f" />
          {/* Vivid Paint Blobs */}
          <circle cx="21" cy="23" r="4.6" fill="#ff1744" />
          <circle cx="32" cy="18" r="4.6" fill="#facc15" />
          <circle cx="43.5" cy="23.5" r="4.6" fill="#38bdf8" />
          <circle cx="44" cy="34.5" r="4.2" fill="#34d399" />
          {/* Specular dots on paint */}
          <circle cx="19.8" cy="21.6" r="1.2" fill="#fff" opacity="0.7" />
          <circle cx="30.8" cy="16.6" r="1.2" fill="#fff" opacity="0.7" />
          <circle cx="42.3" cy="22.1" r="1.2" fill="#fff" opacity="0.7" />
          {/* Angled Paintbrush */}
          <path d="M35 45l17-22c1.5-2 4.5-.2 3.2 2L40 48l-5-3z" fill={`url(#${g('brush')})`} />
          <path d="M32 51c-2.5 3-6.5 3.5-8 1.8 1.2-2.2 2.2-6 5.5-7l4.5 3.2c-.5.8-1.2 1.4-2 2z" fill="#ec4899" />
        </svg>
      );

    case 'favorites':
      return (
        <svg viewBox="0 0 64 64" className={baseClass} aria-hidden="true">
          <defs>
            <linearGradient id={g('heart')} x1="0.2" y1="0" x2="0.8" y2="1">
              <stop offset="0%" stopColor="#ff758f" />
              <stop offset="45%" stopColor="#ff1744" />
              <stop offset="100%" stopColor="#9f1239" />
            </linearGradient>
          </defs>
          {/* Plump 3D Emoji Heart */}
          <path
            d="M32 54.5S8 39.5 8 22.8C8 14.5 14.5 9 21.8 9c4.4 0 8.1 2.2 10.2 5.4C34.1 11.2 37.8 9 42.2 9 49.5 9 56 14.5 56 22.8 56 39.5 32 54.5 32 54.5z"
            fill={`url(#${g('heart')})`}
          />
          {/* Glossy specular curve */}
          <path d="M16.5 17.5c2.2-2.5 5.4-3.2 7.8-2" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" opacity="0.7" />
          <ellipse cx="15.5" cy="22.5" rx="2" ry="3.4" fill="#fff" opacity="0.4" transform="rotate(-15 15.5 22.5)" />
          {/* Gold Star Sparkles */}
          <path d="M51 9l1.8 4.2L57 15l-4.2 1.8L51 21l-1.8-4.2L45 15l4.2-1.8z" fill="#fde047" />
          <path d="M13 43l1.2 2.8 2.8 1.2-2.8 1.2L13 51l-1.2-2.8L9 47l2.8-1.2z" fill="#fda4af" />
        </svg>
      );

    case 'downloads':
      return (
        <svg viewBox="0 0 64 64" className={baseClass} aria-hidden="true">
          <defs>
            <linearGradient id={g('tray')} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#8b5cf6" />
              <stop offset="100%" stopColor="#4c1d95" />
            </linearGradient>
            <linearGradient id={g('arrow')} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#67e8f9" />
              <stop offset="100%" stopColor="#06b6d4" />
            </linearGradient>
          </defs>
          {/* Cloud / Tray base */}
          <rect x="8" y="39" width="48" height="15" rx="7.5" fill={`url(#${g('tray')})`} />
          <rect x="12" y="42" width="40" height="4" rx="2" fill="#a78bfa" opacity="0.35" />
          {/* Glowing indicator dots */}
          <circle cx="46" cy="46.5" r="2.8" fill="#34d399" />
          <circle cx="38" cy="46.5" r="2" fill="#e9d5ff" opacity="0.7" />
          {/* Bold 3D Arrow */}
          <path
            d="M26 9h12v17h8.5L32 41 17.5 26H26V9z"
            fill={`url(#${g('arrow')})`}
            stroke="#fff"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <rect x="28.5" y="11" width="3" height="14" rx="1.5" fill="#fff" opacity="0.5" />
        </svg>
      );

    case 'notifications':
      return (
        <svg viewBox="0 0 64 64" className={baseClass} aria-hidden="true">
          <defs>
            <linearGradient id={g('bell')} x1="0.2" y1="0" x2="0.8" y2="1">
              <stop offset="0%" stopColor="#fef08a" />
              <stop offset="50%" stopColor="#facc15" />
              <stop offset="100%" stopColor="#d97706" />
            </linearGradient>
          </defs>
          {/* Clapper */}
          <circle cx="32" cy="51" r="6" fill="#b45309" />
          <circle cx="31" cy="50" r="3" fill="#fbbf24" />
          {/* Bell Body */}
          <path
            d="M32 9c-9.5 0-16 7.5-16 18.5 0 7.2-3 11.8-6 15.5h44c-3-3.7-6-8.3-6-15.5C48 16.5 41.5 9 32 9z"
            fill={`url(#${g('bell')})`}
          />
          {/* Top loop */}
          <circle cx="32" cy="8.5" r="3.5" fill="#fde047" />
          {/* Bell rim */}
          <rect x="9" y="40.5" width="46" height="6" rx="3" fill="#f59e0b" />
          {/* Highlight */}
          <path d="M22 18c-2 3-3 7.5-3 12" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity="0.65" />
          {/* Red Alert Badge */}
          <circle cx="47" cy="16" r="8" fill="#ff1744" stroke="#14141c" strokeWidth="2.5" />
          <circle cx="45" cy="14" r="2" fill="#fff" opacity="0.65" />
        </svg>
      );

    case 'rewards':
      return (
        <svg viewBox="0 0 64 64" className={baseClass} aria-hidden="true">
          <defs>
            <linearGradient id={g('box')} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fb7185" />
              <stop offset="100%" stopColor="#be123c" />
            </linearGradient>
            <linearGradient id={g('lid')} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#fda4af" />
              <stop offset="100%" stopColor="#e11d48" />
            </linearGradient>
            <linearGradient id={g('ribbon')} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fef08a" />
              <stop offset="100%" stopColor="#eab308" />
            </linearGradient>
          </defs>
          {/* Box Body */}
          <rect x="12" y="27" width="40" height="27" rx="5" fill={`url(#${g('box')})`} />
          {/* Lid */}
          <rect x="8" y="19" width="48" height="10" rx="4" fill={`url(#${g('lid')})`} />
          {/* Golden Ribbons */}
          <rect x="27.5" y="19" width="9" height="35" fill={`url(#${g('ribbon')})`} />
          <rect x="12" y="37" width="40" height="6" fill={`url(#${g('ribbon')})`} opacity="0.85" />
          {/* Puffy Bow */}
          <path d="M32 19c-8 0-13-4.5-10.5-8.8C24 6 29.5 11.5 32 19z" fill="#fde047" />
          <path d="M32 19c8 0 13-4.5 10.5-8.8C40 6 34.5 11.5 32 19z" fill="#facc15" />
          <circle cx="32" cy="18.5" r="3.5" fill="#fef08a" />
          {/* Sparkles */}
          <path d="M52 8l1.4 3.2L56.5 12.5l-3.1 1.4L52 17l-1.4-3.1L47.5 12.5l3.1-1.3z" fill="#fde047" />
        </svg>
      );

    case 'level_perks':
      return (
        <svg viewBox="0 0 64 64" className={baseClass} aria-hidden="true">
          <defs>
            <linearGradient id={g('gem1')} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#67e8f9" />
              <stop offset="100%" stopColor="#0284c7" />
            </linearGradient>
            <linearGradient id={g('bolt')} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fef08a" />
              <stop offset="100%" stopColor="#f59e0b" />
            </linearGradient>
          </defs>
          {/* Faceted Diamond */}
          <polygon points="18,12 46,12 56,25 32,54 8,25" fill={`url(#${g('gem1')})`} />
          <polygon points="18,12 32,25 8,25" fill="#a5f3fc" opacity="0.7" />
          <polygon points="46,12 56,25 32,25" fill="#38bdf8" opacity="0.85" />
          <polygon points="18,12 46,12 32,25" fill="#e0f2fe" opacity="0.85" />
          <polygon points="8,25 32,25 32,54" fill="#0ea5e9" opacity="0.75" />
          {/* Golden Lightning Overlay */}
          <path
            d="M35 16L22 34h10l-3 15 15-20H34l1-13z"
            fill={`url(#${g('bolt')})`}
            stroke="#fff"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'manga_hub':
      return (
        <svg viewBox="0 0 64 64" className={baseClass} aria-hidden="true">
          <defs>
            <linearGradient id={g('cover')} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fb923c" />
              <stop offset="100%" stopColor="#ea580c" />
            </linearGradient>
          </defs>
          {/* Book Outer Cover */}
          <rect x="6" y="13" width="52" height="39" rx="5" fill={`url(#${g('cover')})`} />
          {/* Left Page */}
          <path d="M10 16c7-2.5 16-1.5 22 2.5v29c-6-4-15-5-22-2.5V16z" fill="#fffbeb" />
          {/* Right Page */}
          <path d="M54 16c-7-2.5-16-1.5-22 2.5v29c6-4 15-5 22-2.5V16z" fill="#ffffff" />
          {/* Manga Panels */}
          <rect x="13" y="21" width="15" height="9" rx="1.5" fill="#fed7aa" />
          <rect x="13" y="33" width="7" height="8" rx="1.5" fill="#cbd5e1" />
          <rect x="22" y="33" width="6" height="8" rx="1.5" fill="#fecaca" />
          <rect x="36" y="21" width="15" height="11" rx="1.5" fill="#bae6fd" />
          <rect x="36" y="35" width="15" height="6" rx="1.5" fill="#fde68a" />
          {/* Red Bookmark */}
          <path d="M30 47v10l3.5-2.8L37 57V47z" fill="#ff1744" />
        </svg>
      );

    case 'characters':
      return (
        <svg viewBox="0 0 64 64" className={baseClass} aria-hidden="true">
          <defs>
            <linearGradient id={g('aura')} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#c084fc" />
              <stop offset="100%" stopColor="#6d28d9" />
            </linearGradient>
            <linearGradient id={g('heroFront')} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="100%" stopColor="#fbcfe8" />
            </linearGradient>
            <linearGradient id={g('heroBack')} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#a5f3fc" />
              <stop offset="100%" stopColor="#38bdf8" />
            </linearGradient>
            <clipPath id={g('charClip')}>
              <circle cx="32" cy="32" r="25" />
            </clipPath>
          </defs>
          {/* Violet Emblem Backdrop */}
          <circle cx="32" cy="32" r="26" fill={`url(#${g('aura')})`} stroke="#e9d5ff" strokeWidth="1.5" />
          <ellipse cx="24" cy="14" rx="13" ry="5" fill="#fff" opacity="0.22" />
          <g clipPath={`url(#${g('charClip')})`}>
            {/* Companion Sculpted Bust (Back-Right) */}
            <circle cx="42" cy="25" r="7" fill={`url(#${g('heroBack')})`} opacity="0.92" />
            <path
              d="M29 56c1.5-8.5 6.5-13 13-13s11.5 4.5 13 13z"
              fill={`url(#${g('heroBack')})`}
              opacity="0.9"
            />
            {/* Lead Sculpted Bust (Front-Left) */}
            <circle cx="25" cy="27" r="9" fill={`url(#${g('heroFront')})`} />
            <path
              d="M7 57c2-10.5 8.5-15.5 18-15.5s16 5 18 15.5z"
              fill={`url(#${g('heroFront')})`}
            />
          </g>
          {/* Shining Gold Star Accent */}
          <path
            d="M49 9l1.9 4.2 4.6.6-3.3 3.2.8 4.6-4-2.2-4 2.2.8-4.6-3.3-3.2 4.6-.6z"
            fill="#fde047"
            stroke="#b45309"
            strokeWidth="1"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'ai_chat':
      return (
        <svg viewBox="0 0 64 64" className={baseClass} aria-hidden="true">
          <defs>
            <linearGradient id={g('head')} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="100%" stopColor="#cbd5e1" />
            </linearGradient>
            <linearGradient id={g('visor')} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#1e1b4b" />
              <stop offset="100%" stopColor="#09090f" />
            </linearGradient>
          </defs>
          {/* Antenna */}
          <path d="M32 10v8" stroke="#f43f5e" strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="32" cy="9" r="4.2" fill="#ff1744" />
          {/* Ear pods */}
          <rect x="6" y="27" width="6" height="14" rx="3" fill="#f43f5e" />
          <rect x="52" y="27" width="6" height="14" rx="3" fill="#f43f5e" />
          {/* Cute Rounded Robot Head */}
          <rect x="11" y="17" width="42" height="35" rx="14" fill={`url(#${g('head')})`} />
          {/* Dark Glossy Visor */}
          <rect x="16" y="23" width="32" height="21" rx="9" fill={`url(#${g('visor')})`} />
          {/* Cute Glowing Kawaii Eyes */}
          <circle cx="24.5" cy="32.5" r="3.6" fill="#38bdf8" />
          <circle cx="39.5" cy="32.5" r="3.6" fill="#38bdf8" />
          <circle cx="23.5" cy="31.3" r="1.3" fill="#fff" />
          <circle cx="38.5" cy="31.3" r="1.3" fill="#fff" />
          {/* Rosy Cheeks & Happy Smile */}
          <ellipse cx="21" cy="37" rx="2.5" ry="1.3" fill="#fb7185" opacity="0.7" />
          <ellipse cx="43" cy="37" rx="2.5" ry="1.3" fill="#fb7185" opacity="0.7" />
          <path d="M28.5 37.5c1.8 2 5.2 2 7 0" fill="none" stroke="#67e8f9" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );

    case 'kage_blade':
    case 'games':
      return (
        <svg viewBox="0 0 64 64" className={baseClass} aria-hidden="true">
          <defs>
            <linearGradient id={g('arenaShield')} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#9333ea" />
              <stop offset="50%" stopColor="#6d28d9" />
              <stop offset="100%" stopColor="#3b0764" />
            </linearGradient>
            <linearGradient id={g('arenaGold')} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fef08a" />
              <stop offset="50%" stopColor="#facc15" />
              <stop offset="100%" stopColor="#d97706" />
            </linearGradient>
            <linearGradient id={g('katana')} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="60%" stopColor="#cbd5e1" />
              <stop offset="100%" stopColor="#64748b" />
            </linearGradient>
            <radialGradient id={g('core')} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#fef08a" />
              <stop offset="45%" stopColor="#f43f5e" />
              <stop offset="100%" stopColor="#a855f7" stopOpacity="0" />
            </radialGradient>
          </defs>
          {/* Twin Crossed Katana Blades Behind Crest */}
          <path d="M13 48L50 10l4 2-36 40-5-4z" fill={`url(#${g('katana')})`} />
          <path d="M51 48L14 10l-4 2 36 40 5-4z" fill={`url(#${g('katana')})`} />
          {/* Tsuba Guards & Grips */}
          <path d="M9 44l10 10" stroke={`url(#${g('arenaGold')})`} strokeWidth="3.8" strokeLinecap="round" />
          <path d="M13 50l-6 6" stroke="#ef4444" strokeWidth="4.2" strokeLinecap="round" />
          <path d="M55 44L45 54" stroke={`url(#${g('arenaGold')})`} strokeWidth="3.8" strokeLinecap="round" />
          <path d="M51 50l6 6" stroke="#38bdf8" strokeWidth="4.2" strokeLinecap="round" />
          {/* Arena Battle Shield Crest */}
          <path
            d="M32 13l16 6.5v13.5c0 11.2-7.2 19-16 23-8.8-4-16-11.8-16-23V19.5L32 13z"
            fill={`url(#${g('arenaShield')})`}
            stroke={`url(#${g('arenaGold')})`}
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          {/* Inner Bevel Ring */}
          <path
            d="M32 18l11 4.5v10c0 8.2-4.8 14-11 17-6.2-3-11-8.8-11-17v-10L32 18z"
            fill="#1e1b4b"
            opacity="0.65"
          />
          {/* Blazing Clash Energy Core */}
          <circle cx="32" cy="33" r="10.5" fill={`url(#${g('core')})`} />
          {/* Glowing Battle Star Spark */}
          <path
            d="M32 22.5l2.5 6.3 6.5 2.2-6.5 2.2-2.5 6.3-2.5-6.3-6.5-2.2 6.5-2.2z"
            fill="#fef08a"
            stroke="#f97316"
            strokeWidth="1"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'store':
      return (
        <svg viewBox="0 0 64 64" className={baseClass} aria-hidden="true">
          <defs>
            <linearGradient id={g('shopWall')} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fef3c7" />
              <stop offset="100%" stopColor="#fde68a" />
            </linearGradient>
            <linearGradient id={g('window')} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#0284c7" />
            </linearGradient>
            <linearGradient id={g('door')} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fb923c" />
              <stop offset="100%" stopColor="#c2410c" />
            </linearGradient>
          </defs>
          {/* Boutique Building Base */}
          <rect x="11" y="25" width="42" height="29" rx="5" fill={`url(#${g('shopWall')})`} stroke="#d97706" strokeWidth="1.4" />
          {/* Ground Shadow Strip */}
          <rect x="8" y="52" width="48" height="4" rx="2" fill="#92400e" />
          {/* Showcase Window & Warm Door */}
          <rect x="16" y="33" width="17" height="13" rx="3" fill={`url(#${g('window')})`} stroke="#0369a1" strokeWidth="1.3" />
          <path d="M19 36l5 7M24 35l4 6" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" opacity="0.55" />
          <rect x="37" y="33" width="11" height="19" rx="2.5" fill={`url(#${g('door')})`} />
          <circle cx="45.5" cy="43" r="1.3" fill="#fef08a" />
          {/* Striped Market Awning */}
          <path d="M8 20l4-9h40l4 9z" fill="#ef4444" stroke="#b91c1c" strokeWidth="1.2" strokeLinejoin="round" />
          <polygon points="18,11 24,11 22,20 15,20" fill="#fff" />
          <polygon points="30,11 34,11 34,20 30,20" fill="#fff" />
          <polygon points="40,11 46,11 49,20 42,20" fill="#fff" />
          {/* Scalloped Awning Trim */}
          <circle cx="13" cy="22" r="5" fill="#dc2626" />
          <circle cx="22.5" cy="22" r="5" fill="#f8fafc" />
          <circle cx="32" cy="22" r="5" fill="#dc2626" />
          <circle cx="41.5" cy="22" r="5" fill="#f8fafc" />
          <circle cx="51" cy="22" r="5" fill="#dc2626" />
          {/* Sparkling Floating Gold Coin */}
          <circle cx="49" cy="12" r="7.5" fill="#facc15" stroke="#b45309" strokeWidth="1.8" />
          <path
            d="M49 8l1.2 2.5 2.7.4-2 1.9.5 2.7-2.4-1.3-2.4 1.3.5-2.7-2-1.9 2.7-.4z"
            fill="#92400e"
          />
        </svg>
      );

    case 'schedule':
      return (
        <svg viewBox="0 0 64 64" className={baseClass} aria-hidden="true">
          <defs>
            <linearGradient id={g('top')} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#fb7185" />
              <stop offset="100%" stopColor="#e11d48" />
            </linearGradient>
          </defs>
          {/* Calendar Base */}
          <rect x="10" y="13" width="44" height="42" rx="7" fill="#ffffff" />
          <rect x="10" y="13" width="44" height="13" rx="6" fill={`url(#${g('top')})`} />
          {/* Binding Rings */}
          <rect x="20" y="8" width="5" height="10" rx="2.5" fill="#94a3b8" />
          <rect x="39" y="8" width="5" height="10" rx="2.5" fill="#94a3b8" />
          {/* Colorful Date Squares */}
          <rect x="16" y="31" width="7" height="6" rx="1.8" fill="#cbd5e1" />
          <rect x="28.5" y="31" width="7" height="6" rx="1.8" fill="#cbd5e1" />
          <rect x="41" y="31" width="7" height="6" rx="1.8" fill="#14b8a6" />
          <rect x="16" y="42" width="7" height="6" rx="1.8" fill="#cbd5e1" />
          <rect x="28.5" y="42" width="7" height="6" rx="1.8" fill="#f59e0b" />
          <rect x="41" y="42" width="7" height="6" rx="1.8" fill="#cbd5e1" />
        </svg>
      );

    case 'top_anime':
      return (
        <svg viewBox="0 0 64 64" className={baseClass} aria-hidden="true">
          <defs>
            <linearGradient id={g('cup')} x1="0.1" y1="0" x2="0.9" y2="1">
              <stop offset="0%" stopColor="#fef08a" />
              <stop offset="45%" stopColor="#facc15" />
              <stop offset="100%" stopColor="#d97706" />
            </linearGradient>
            <linearGradient id={g('base')} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#92400e" />
              <stop offset="50%" stopColor="#b45309" />
              <stop offset="100%" stopColor="#78350f" />
            </linearGradient>
          </defs>
          {/* Trophy Handles */}
          <path
            d="M17 16H10.5c-2.2 0-3.5 1.8-3.2 4 .7 5.8 4.2 10.5 10.7 12"
            fill="none"
            stroke="#fbbf24"
            strokeWidth="4.2"
            strokeLinecap="round"
          />
          <path
            d="M47 16h6.5c2.2 0 3.5 1.8 3.2 4-.7 5.8-4.2 10.5-10.7 12"
            fill="none"
            stroke="#f59e0b"
            strokeWidth="4.2"
            strokeLinecap="round"
          />
          {/* Stem & Pedestal Base */}
          <rect x="28" y="37" width="8" height="10" fill="#d97706" />
          <rect x="21" y="45" width="22" height="5" rx="2.5" fill="#fbbf24" />
          <rect x="16" y="49" width="32" height="7" rx="3.5" fill={`url(#${g('base')})`} />
          {/* Main Cup Bowl */}
          <path
            d="M16 11h32v13c0 9.5-7 16.5-16 16.5S16 33.5 16 24V11z"
            fill={`url(#${g('cup')})`}
          />
          {/* Rim Lip */}
          <rect x="14" y="9" width="36" height="5" rx="2.5" fill="#fef9c3" />
          {/* Glossy Highlight */}
          <path d="M21 17v8c0 4 1.8 7.2 4 9" fill="none" stroke="#fff" strokeWidth="2.8" strokeLinecap="round" opacity="0.55" />
          {/* Center Ruby Star */}
          <path
            d="M32 18.5l1.9 4 4.4.6-3.2 3.1.8 4.4-3.9-2.1-3.9 2.1.8-4.4-3.2-3.1 4.4-.6z"
            fill="#ff1744"
            stroke="#fff"
            strokeWidth="1"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'anime_movies':
      return (
        <svg viewBox="0 0 64 64" className={baseClass} aria-hidden="true">
          <defs>
            <linearGradient id={g('slate')} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#334155" />
              <stop offset="100%" stopColor="#0f172a" />
            </linearGradient>
          </defs>
          {/* Clapper Board Base */}
          <rect x="9" y="23" width="46" height="31" rx="5" fill={`url(#${g('slate')})`} stroke="#475569" strokeWidth="1.4" />
          {/* Angled Clapper Top */}
          <path d="M9 21l44-9 2 8-44 9-2-8z" fill="#1e293b" />
          {/* Crisp White Diagonal Stripes */}
          <polygon points="16,20 22,19 25,26 19,27" fill="#fff" />
          <polygon points="29,17.5 35,16.5 38,23.5 32,24.5" fill="#fff" />
          <polygon points="42,15 48,14 51,21 45,22" fill="#fff" />
          {/* Red Cinema Play Circle */}
          <circle cx="32" cy="39" r="10" fill="#ff1744" />
          <polygon points="29.5,34 38.5,39 29.5,44" fill="#fff" />
        </svg>
      );

    case 'dubbed_anime':
      return (
        <svg viewBox="0 0 64 64" className={baseClass} aria-hidden="true">
          <defs>
            <linearGradient id={g('mic')} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#6ee7b7" />
              <stop offset="100%" stopColor="#059669" />
            </linearGradient>
          </defs>
          {/* Mic Capsule */}
          <rect x="23" y="10" width="18" height="26" rx="9" fill={`url(#${g('mic')})`} />
          <path d="M25 18h14M25 23h14M25 28h14" stroke="#064e3b" strokeWidth="1.8" strokeLinecap="round" opacity="0.55" />
          {/* Stand Cradle */}
          <path d="M16 28a16 16 0 0 0 32 0" fill="none" stroke="#e2e8f0" strokeWidth="3.8" strokeLinecap="round" />
          <path d="M32 44v9M22 53h20" stroke="#94a3b8" strokeWidth="3.8" strokeLinecap="round" />
          {/* Vibrant Sound Waves */}
          <path d="M51 17c3 3.5 3 10.5 0 14" fill="none" stroke="#fde047" strokeWidth="3" strokeLinecap="round" />
          <path d="M13 17c-3 3.5-3 10.5 0 14" fill="none" stroke="#fde047" strokeWidth="3" strokeLinecap="round" />
        </svg>
      );

    case 'ad_support':
      return (
        <svg viewBox="0 0 64 64" className={baseClass} aria-hidden="true">
          <defs>
            <linearGradient id={g('coin')} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fef08a" />
              <stop offset="55%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#b45309" />
            </linearGradient>
          </defs>
          <circle cx="32" cy="32" r="24" fill={`url(#${g('coin')})`} />
          <circle cx="32" cy="32" r="19" fill="#fbbf24" stroke="#fef9c3" strokeWidth="1.6" />
          {/* Heart in Center */}
          <path d="M32 42s-10-6.5-10-13c0-3.5 2.7-6 5.8-6 2 0 3.4 1 4.2 2.4.8-1.4 2.2-2.4 4.2-2.4 3.1 0 5.8 2.5 5.8 6 0 6.5-10 13-10 13z" fill="#ff1744" />
          <path d="M52 12l1.6 3.4L57 17l-3.4 1.6L52 22l-1.6-3.4L47 17l3.4-1.6z" fill="#fef08a" />
        </svg>
      );

    case 'support_help':
      return (
        <svg viewBox="0 0 64 64" className={baseClass} aria-hidden="true">
          {/* Colorful Lifebuoy Emoji */}
          <circle cx="32" cy="32" r="23" fill="#ffffff" />
          <path d="M32 9a23 23 0 0 1 20 11.5l-10 5.8A11.5 11.5 0 0 0 32 20.5V9z" fill="#ff1744" />
          <path d="M52 43.5A23 23 0 0 1 32 55V43.5a11.5 11.5 0 0 0 10-5.8l10 5.8z" fill="#ff1744" />
          <path d="M12 43.5A23 23 0 0 1 12 20.5l10 5.8a11.5 11.5 0 0 0 0 11.4l-10 5.8z" fill="#ff1744" />
          <circle cx="32" cy="32" r="11" fill="#14141c" />
          <circle cx="32" cy="32" r="23" fill="none" stroke="#e2e8f0" strokeWidth="1.5" opacity="0.6" />
        </svg>
      );

    case 'legal_about':
      return (
        <svg viewBox="0 0 64 64" className={baseClass} aria-hidden="true">
          <defs>
            <linearGradient id={g('orb')} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#a855f7" />
              <stop offset="100%" stopColor="#4f46e5" />
            </linearGradient>
          </defs>
          <rect x="10" y="10" width="44" height="44" rx="14" fill={`url(#${g('orb')})`} />
          <ellipse cx="25" cy="18" rx="11" ry="4" fill="#fff" opacity="0.25" />
          <circle cx="32" cy="21" r="3.8" fill="#fde047" />
          <rect x="28.5" y="29" width="7" height="17" rx="3.5" fill="#ffffff" />
        </svg>
      );

    case 'app_permissions':
      return (
        <svg viewBox="0 0 64 64" className={baseClass} aria-hidden="true">
          <defs>
            <linearGradient id={g('shield')} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#34d399" />
              <stop offset="100%" stopColor="#047857" />
            </linearGradient>
          </defs>
          <path d="M32 7l21 8v15c0 14.5-9 23.5-21 28-12-4.5-21-13.5-21-28V15l21-8z" fill={`url(#${g('shield')})`} />
          <path d="M32 12l16 6v12c0 11.5-6.8 18.8-16 22.5V12z" fill="#6ee7b7" opacity="0.22" />
          <path d="M22 33l7 7 14-15" fill="none" stroke="#ffffff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    case 'diagnostics':
      return (
        <svg viewBox="0 0 64 64" className={baseClass} aria-hidden="true">
          <defs>
            <linearGradient id={g('screen')} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#1e293b" />
              <stop offset="100%" stopColor="#090d16" />
            </linearGradient>
          </defs>
          <rect x="8" y="12" width="48" height="40" rx="9" fill={`url(#${g('screen')})`} stroke="#f59e0b" strokeWidth="2.5" />
          <path d="M13 35h8l5-14 7 21 5-11h13" fill="none" stroke="#34d399" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="49" cy="21" r="3" fill="#f59e0b" />
        </svg>
      );

    case 'admin':
    default:
      return (
        <svg viewBox="0 0 64 64" className={baseClass} aria-hidden="true">
          <defs>
            <linearGradient id={g('adm')} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ff1744" />
              <stop offset="100%" stopColor="#7f1d1d" />
            </linearGradient>
          </defs>
          <path d="M32 7l22 9v14c0 14.5-9.5 23.5-22 28-12.5-4.5-22-13.5-22-28V16l22-9z" fill={`url(#${g('adm')})`} stroke="#fde047" strokeWidth="2" />
          <path d="M32 18l3.8 8 8.7 1.2-6.3 6.1 1.5 8.7-7.7-4.1-7.7 4.1 1.5-8.7-6.3-6.1 8.7-1.2z" fill="#fde047" />
        </svg>
      );
  }
}
