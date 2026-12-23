import React, { useId } from 'react';

export type FrameDesignId =
  | 'wood_carved'
  | 'forged_steel'
  | 'crystal_ice'
  | 'royal_bronze'
  | 'sakura_garland'
  | 'crimson_triangle'
  | 'flame_crest'
  | 'ruby_hex'
  | 'frost_crown'
  | 'plasma_hex'
  | 'pharaoh_gold'
  | 'imperial_laurel'
  | 'galaxy_orbit'
  | 'rose_vine'
  | 'cyber_hud'
  | 'nebula_star'
  | 'shinobi_plate'
  | 'emerald_octagon'
  | 'shinigami_gothic'
  | 'solar_halo'
  | 'void_rift'
  | 'wave_crest'
  | 'water_dragon'
  | 'shadow_monarch'
  | 'susanoo_armor'
  | 'haki_lightning'
  | 'cosmic_warp'
  | 'saiyan_aura'
  | 'pirate_king'
  | 'ultra_instinct'
  | 'eclipse_brand'
  | 'tokyo_kagune'
  | 'mob_psychic'
  | 'chainsaw_blade'
  | 'viking_rune'
  | 'geass_sigil'
  | 'menacing_kanji'
  | 'bankai_blade'
  | 'mecha_visor'
  | 'serious_fist'
  | 'ego_chains'
  | 'crow_wings'
  | 'idol_star'
  | 'turbo_arc'
  | 'kaiju_core'
  | 'shinsu_flow'
  | 'constellation_crown'
  | 'ink_brush'
  | 'alchemy_circle'
  | 'lotus_jade'
  | 'steampunk_gears'
  | 'midnight_opal'
  | 'obsidian_sovereign'
  | 'cosmic_phoenix'
  | 'abyss_leviathan';

type AvatarShape = 'circle' | 'squircle' | 'square' | 'hexagon' | 'octagon' | 'triangle' | 'rhombus';

export function resolveFrameDesign(frame?: { id?: string; frameDesign?: string; avatarShape?: string } | null): FrameDesignId {
  if (!frame) return 'royal_bronze';
  if (frame.frameDesign) return frame.frameDesign as FrameDesignId;
  switch (frame.id) {
    case 'fr_common_1': return 'wood_carved';
    case 'fr_common_2': return 'forged_steel';
    case 'fr_square_crystal': return 'crystal_ice';
    case 'fr_good_1': return 'royal_bronze';
    case 'fr_circle_sakura': return 'sakura_garland';
    case 'fr_triangle_crimson': return 'crimson_triangle';
    case 'fr_1': return 'flame_crest';
    case 'fr_hexagon_ruby': return 'ruby_hex';
    case 'fr_7': return 'frost_crown';
    case 'fr_new_plasma_hex': return 'plasma_hex';
    case 'fr_egypt_gold': return 'pharaoh_gold';
    case 'fr_octagon_gold': return 'imperial_laurel';
    case 'fr_9': return 'galaxy_orbit';
    case 'fr_new_rose_square': return 'rose_vine';
    case 'fr_new_cyber_squircle': return 'cyber_hud';
    case 'fr_squircle_star': return 'nebula_star';
    case 'fr_ninja_leaf': return 'shinobi_plate';
    case 'fr_octagon_emerald': return 'emerald_octagon';
    case 'fr_death_note': return 'shinigami_gothic';
    case 'fr_triangle_solar': return 'solar_halo';
    case 'fr_rhombus_void': return 'void_rift';
    case 'fr_2': return 'wave_crest';
    case 'fr_demon_slayer': return 'water_dragon';
    case 'fr_rhombus_shadow': return 'shadow_monarch';
    case 'fr_s_1': return 'susanoo_armor';
    case 'fr_3': return 'haki_lightning';
    case 'fr_cosmic_warp': return 'cosmic_warp';
    case 'fr_4': return 'saiyan_aura';
    case 'fr_10': return 'pirate_king';
    case 'fr_5': return 'ultra_instinct';
    case 'fr_berserk_eclipse': return 'eclipse_brand';
    case 'fr_ghoul_kagune': return 'tokyo_kagune';
    case 'fr_mob_100': return 'mob_psychic';
    case 'fr_chainsaw_rip': return 'chainsaw_blade';
    case 'fr_vinland_fjord': return 'viking_rune';
    case 'fr_geass_sigil': return 'geass_sigil';
    case 'fr_jojo_menacing': return 'menacing_kanji';
    case 'fr_bleach_bankai': return 'bankai_blade';
    case 'fr_eva_unit01': return 'mecha_visor';
    case 'fr_opm_serious': return 'serious_fist';
    case 'fr_bluelock_ego': return 'ego_chains';
    case 'fr_haikyuu_court': return 'crow_wings';
    case 'fr_oshinoko_star': return 'idol_star';
    case 'fr_dandadan_turbo': return 'turbo_arc';
    case 'fr_kaiju_no8': return 'kaiju_core';
    case 'fr_tog_shinsu': return 'shinsu_flow';
    case 'fr_orv_constellation': return 'constellation_crown';
    case 'fr_vagabond_ink': return 'ink_brush';
    case 'fr_fma_transmute': return 'alchemy_circle';
    case 'fr_jade_lotus': return 'lotus_jade';
    case 'fr_copper_steampunk': return 'steampunk_gears';
    case 'fr_midnight_opal': return 'midnight_opal';
    case 'fr_vip_obsidian_sovereign': return 'obsidian_sovereign';
    case 'fr_paid_cosmic_phoenix': return 'cosmic_phoenix';
    case 'fr_paid_abyss_leviathan': return 'abyss_leviathan';
    default: return 'royal_bronze';
  }
}

interface Palette {
  c1: string;
  c2: string;
  c3: string;
  accent: string;
  glow: string;
  dark: string;
}

const PALETTES: Record<FrameDesignId, Palette> = {
  wood_carved: { c1: '#d97706', c2: '#92400e', c3: '#451a03', accent: '#fde68a', glow: 'rgba(217,119,6,0.45)', dark: '#271204' },
  forged_steel: { c1: '#e2e8f0', c2: '#64748b', c3: '#1e293b', accent: '#f8fafc', glow: 'rgba(148,163,184,0.4)', dark: '#0f172a' },
  crystal_ice: { c1: '#e0f2fe', c2: '#38bdf8', c3: '#0284c7', accent: '#ffffff', glow: 'rgba(56,189,248,0.65)', dark: '#082f49' },
  royal_bronze: { c1: '#fcd34d', c2: '#b45309', c3: '#78350f', accent: '#fef3c7', glow: 'rgba(245,158,11,0.55)', dark: '#291504' },
  sakura_garland: { c1: '#fbcfe8', c2: '#f472b6', c3: '#be185d', accent: '#fff1f2', glow: 'rgba(244,114,182,0.65)', dark: '#4c0519' },
  crimson_triangle: { c1: '#fda4af', c2: '#e11d48', c3: '#881337', accent: '#ffe4e6', glow: 'rgba(225,29,72,0.65)', dark: '#2a050f' },
  flame_crest: { c1: '#fef08a', c2: '#f97316', c3: '#b91c1c', accent: '#ffffff', glow: 'rgba(249,115,22,0.75)', dark: '#431407' },
  ruby_hex: { c1: '#fecdd3', c2: '#dc2626', c3: '#7f1d1d', accent: '#fef2f2', glow: 'rgba(220,38,38,0.7)', dark: '#2b0909' },
  frost_crown: { c1: '#ffffff', c2: '#7dd3fc', c3: '#0369a1', accent: '#e0f2fe', glow: 'rgba(125,211,252,0.78)', dark: '#082f49' },
  plasma_hex: { c1: '#a5f3fc', c2: '#818cf8', c3: '#c026d3', accent: '#fdf4ff', glow: 'rgba(168,85,247,0.75)', dark: '#1e1b4b' },
  pharaoh_gold: { c1: '#fef08a', c2: '#f59e0b', c3: '#92400e', accent: '#38bdf8', glow: 'rgba(250,204,21,0.78)', dark: '#1c1917' },
  imperial_laurel: { c1: '#fef9c3', c2: '#eab308', c3: '#854d0e', accent: '#fde047', glow: 'rgba(234,179,8,0.72)', dark: '#261a02' },
  galaxy_orbit: { c1: '#c4b5fd', c2: '#6366f1', c3: '#ec4899', accent: '#e0f2fe', glow: 'rgba(129,140,248,0.8)', dark: '#0c0a24' },
  rose_vine: { c1: '#fecdd3', c2: '#e11d48', c3: '#065f46', accent: '#ffe4e6', glow: 'rgba(244,63,94,0.6)', dark: '#1a0a10' },
  cyber_hud: { c1: '#67e8f9', c2: '#0ea5e9', c3: '#a855f7', accent: '#22d3ee', glow: 'rgba(34,211,238,0.78)', dark: '#050816' },
  nebula_star: { c1: '#f0abfc', c2: '#8b5cf6', c3: '#06b6d4', accent: '#fef08a', glow: 'rgba(192,132,252,0.78)', dark: '#140c29' },
  shinobi_plate: { c1: '#e2e8f0', c2: '#64748b', c3: '#dc2626', accent: '#f1f5f9', glow: 'rgba(148,163,184,0.58)', dark: '#111827' },
  emerald_octagon: { c1: '#a7f3d0', c2: '#10b981', c3: '#064e3b', accent: '#ecfdf5', glow: 'rgba(16,185,129,0.72)', dark: '#022c22' },
  shinigami_gothic: { c1: '#e2e8f0', c2: '#475569', c3: '#991b1b', accent: '#f43f5e', glow: 'rgba(225,29,72,0.55)', dark: '#09090b' },
  solar_halo: { c1: '#ffffff', c2: '#facc15', c3: '#ea580c', accent: '#fef08a', glow: 'rgba(251,191,36,0.85)', dark: '#451a03' },
  void_rift: { c1: '#e879f9', c2: '#7e22ce', c3: '#09090b', accent: '#22d3ee', glow: 'rgba(168,85,247,0.85)', dark: '#05010a' },
  wave_crest: { c1: '#e0f2fe', c2: '#06b6d4', c3: '#1e3a8a', accent: '#bae6fd', glow: 'rgba(6,182,212,0.7)', dark: '#082f49' },
  water_dragon: { c1: '#a5f3fc', c2: '#0284c7', c3: '#1e40af', accent: '#f0f9ff', glow: 'rgba(56,189,248,0.78)', dark: '#071b36' },
  shadow_monarch: { c1: '#c084fc', c2: '#4c1d95', c3: '#09090b', accent: '#38bdf8', glow: 'rgba(139,92,246,0.9)', dark: '#05020d' },
  susanoo_armor: { c1: '#e879f9', c2: '#7e22ce', c3: '#312e81', accent: '#f5d0fe', glow: 'rgba(192,132,252,0.9)', dark: '#140826' },
  haki_lightning: { c1: '#fda4af', c2: '#e11d48', c3: '#09090b', accent: '#fbbf24', glow: 'rgba(244,63,94,0.95)', dark: '#120307' },
  cosmic_warp: { c1: '#67e8f9', c2: '#6366f1', c3: '#d946ef', accent: '#ffffff', glow: 'rgba(99,102,241,0.92)', dark: '#080620' },
  saiyan_aura: { c1: '#ffffff', c2: '#fde047', c3: '#f59e0b', accent: '#38bdf8', glow: 'rgba(250,204,21,0.95)', dark: '#3d2202' },
  pirate_king: { c1: '#fef9c3', c2: '#f59e0b', c3: '#b45309', accent: '#ef4444', glow: 'rgba(251,191,36,0.95)', dark: '#271203' },
  ultra_instinct: { c1: '#ffffff', c2: '#cbd5e1', c3: '#38bdf8', accent: '#e0f2fe', glow: 'rgba(226,232,240,0.95)', dark: '#0f172a' },
  eclipse_brand: { c1: '#ef4444', c2: '#7f1d1d', c3: '#09090b', accent: '#fca5a5', glow: 'rgba(220,38,38,0.92)', dark: '#090101' },
  tokyo_kagune: { c1: '#fb7185', c2: '#be123c', c3: '#18181b', accent: '#ffe4e6', glow: 'rgba(225,29,72,0.85)', dark: '#110306' },
  mob_psychic: { c1: '#67e8f9', c2: '#e879f9', c3: '#facc15', accent: '#ffffff', glow: 'rgba(232,121,249,0.88)', dark: '#0f0a21' },
  chainsaw_blade: { c1: '#fdba74', c2: '#ea580c', c3: '#3f3f46', accent: '#ef4444', glow: 'rgba(249,115,22,0.8)', dark: '#18181b' },
  viking_rune: { c1: '#cbd5e1', c2: '#64748b', c3: '#0f766e', accent: '#e0f2fe', glow: 'rgba(94,234,212,0.55)', dark: '#0c1618' },
  geass_sigil: { c1: '#f0abfc', c2: '#d946ef', c3: '#e11d48', accent: '#fda4af', glow: 'rgba(217,70,239,0.88)', dark: '#1a041a' },
  menacing_kanji: { c1: '#fde047', c2: '#a855f7', c3: '#ec4899', accent: '#fef08a', glow: 'rgba(168,85,247,0.82)', dark: '#180624' },
  bankai_blade: { c1: '#38bdf8', c2: '#1e293b', c3: '#09090b', accent: '#e0f2fe', glow: 'rgba(56,189,248,0.82)', dark: '#020617' },
  mecha_visor: { c1: '#a3e635', c2: '#7e22ce', c3: '#ea580c', accent: '#d9f99d', glow: 'rgba(163,230,53,0.78)', dark: '#160726' },
  serious_fist: { c1: '#fef08a', c2: '#f59e0b', c3: '#dc2626', accent: '#ffffff', glow: 'rgba(250,204,21,0.82)', dark: '#2d1202' },
  ego_chains: { c1: '#60a5fa', c2: '#1d4ed8', c3: '#0f172a', accent: '#22d3ee', glow: 'rgba(59,130,246,0.85)', dark: '#020617' },
  crow_wings: { c1: '#fdba74', c2: '#f97316', c3: '#18181b', accent: '#fef3c7', glow: 'rgba(251,146,60,0.75)', dark: '#09090b' },
  idol_star: { c1: '#f9a8d4', c2: '#c084fc', c3: '#67e8f9', accent: '#fef08a', glow: 'rgba(244,114,182,0.85)', dark: '#1f0826' },
  turbo_arc: { c1: '#5eead4', c2: '#f43f5e', c3: '#09090b', accent: '#ffffff', glow: 'rgba(45,212,191,0.82)', dark: '#060c10' },
  kaiju_core: { c1: '#5eead4', c2: '#0f766e', c3: '#18181b', accent: '#99f6e4', glow: 'rgba(20,184,166,0.82)', dark: '#041212' },
  shinsu_flow: { c1: '#7dd3fc', c2: '#2563eb', c3: '#fbbf24', accent: '#fef9c3', glow: 'rgba(56,189,248,0.82)', dark: '#07142b' },
  constellation_crown: { c1: '#ffffff', c2: '#c7d2fe', c3: '#6366f1', accent: '#fde047', glow: 'rgba(199,210,254,0.92)', dark: '#080b1f' },
  ink_brush: { c1: '#f5f5f4', c2: '#78716c', c3: '#0c0a09', accent: '#ef4444', glow: 'rgba(229,229,229,0.55)', dark: '#0c0a09' },
  alchemy_circle: { c1: '#fbbf24', c2: '#f43f5e', c3: '#7f1d1d', accent: '#fef08a', glow: 'rgba(244,63,94,0.78)', dark: '#1e0508' },
  lotus_jade: { c1: '#d1fae5', c2: '#10b981', c3: '#047857', accent: '#fef3c7', glow: 'rgba(52,211,153,0.72)', dark: '#022c22' },
  steampunk_gears: { c1: '#fcd34d', c2: '#d97706', c3: '#78350f', accent: '#fef3c7', glow: 'rgba(217,119,6,0.65)', dark: '#231002' },
  midnight_opal: { c1: '#c4b5fd', c2: '#38bdf8', c3: '#1e1b4b', accent: '#f0abfc', glow: 'rgba(129,140,248,0.75)', dark: '#09071f' },
  obsidian_sovereign: { c1: '#fef08a', c2: '#d97706', c3: '#09090b', accent: '#ffffff', glow: 'rgba(251,191,36,1)', dark: '#050507' },
  cosmic_phoenix: { c1: '#fef08a', c2: '#f97316', c3: '#e11d48', accent: '#ffffff', glow: 'rgba(249,115,22,1)', dark: '#1c0503' },
  abyss_leviathan: { c1: '#a5f3fc', c2: '#06b6d4', c3: '#3b82f6', accent: '#f0f9ff', glow: 'rgba(34,211,238,1)', dark: '#020b1a' },
};

// Exact vector silhouette matching Tailwind's getAvatarShapeClass() clip-paths & radii
function renderSilhouetteStroke(
  shape: AvatarShape,
  stroke: string,
  strokeWidth: number,
  options?: { dasharray?: string; opacity?: number; scale?: number; lineJoin?: 'round' | 'miter' }
) {
  const scale = options?.scale ?? 1;
  const cy = shape === 'triangle' ? 66.67 : 50;
  const transform =
    scale !== 1 ? `translate(50 ${cy}) scale(${scale}) translate(-50 ${-cy})` : undefined;
  const common = {
    fill: 'none',
    stroke,
    strokeWidth: strokeWidth / scale,
    strokeDasharray: options?.dasharray,
    opacity: options?.opacity,
    strokeLinejoin: options?.lineJoin || 'round',
    transform,
  };

  switch (shape) {
    case 'hexagon':
      return <polygon points="50,0 100,25 100,75 50,100 0,75 0,25" {...common} />;
    case 'octagon':
      return <polygon points="30,0 70,0 100,30 100,70 70,100 30,100 0,70 0,30" {...common} />;
    case 'triangle':
      return <polygon points="50,0 100,100 0,100" {...common} />;
    case 'rhombus':
      return <polygon points="50,0 100,50 50,100 0,50" {...common} />;
    case 'square':
      return <rect x="0" y="0" width="100" height="100" rx="13" ry="13" {...common} />;
    case 'squircle':
      return <rect x="0" y="0" width="100" height="100" rx="26" ry="26" {...common} />;
    default:
      return <circle cx="50" cy="50" r="50.5" {...common} />;
  }
}

function renderSilhouetteCutoutShape(shape: AvatarShape, fill: string, scale = 0.99) {
  const cy = shape === 'triangle' ? 66.67 : 50;
  const transform =
    scale !== 1 ? `translate(50 ${cy}) scale(${scale}) translate(-50 ${-cy})` : undefined;
  switch (shape) {
    case 'hexagon':
      return <polygon points="50,0 100,25 100,75 50,100 0,75 0,25" fill={fill} transform={transform} />;
    case 'octagon':
      return <polygon points="30,0 70,0 100,30 100,70 70,100 30,100 0,70 0,30" fill={fill} transform={transform} />;
    case 'triangle':
      return <polygon points="50,0 100,100 0,100" fill={fill} transform={transform} />;
    case 'rhombus':
      return <polygon points="50,0 100,50 50,100 0,50" fill={fill} transform={transform} />;
    case 'square':
      return <rect x="0" y="0" width="100" height="100" rx="13" ry="13" fill={fill} transform={transform} />;
    case 'squircle':
      return <rect x="0" y="0" width="100" height="100" rx="26" ry="26" fill={fill} transform={transform} />;
    default:
      return <circle cx="50" cy="50" r="49.5" fill={fill} transform={transform} />;
  }
}

// Corner jewel/stud positions matching each shape's real vertices
function getShapeVertices(shape: AvatarShape): [number, number][] {
  switch (shape) {
    case 'hexagon':
      return [[50, 0], [100, 25], [100, 75], [50, 100], [0, 75], [0, 25]];
    case 'octagon':
      return [[30, 0], [70, 0], [100, 30], [100, 70], [70, 100], [30, 100], [0, 70], [0, 30]];
    case 'triangle':
      return [[50, 0], [100, 100], [0, 100]];
    case 'rhombus':
      return [[50, 0], [100, 50], [50, 100], [0, 50]];
    case 'square':
      return [[6, 6], [94, 6], [94, 94], [6, 94]];
    case 'squircle':
      return [[13, 13], [87, 13], [87, 87], [13, 87]];
    default:
      return [[50, 0], [100, 50], [50, 100], [0, 50]];
  }
}

function radialGearPath(cx: number, cy: number, rOuter: number, rInner: number, teeth: number): string {
  const pts: string[] = [];
  const step = (Math.PI * 2) / (teeth * 2);
  for (let i = 0; i < teeth * 2; i++) {
    const a = i * step - Math.PI / 2;
    const r = i % 2 === 0 ? rOuter : rInner;
    pts.push(`${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`);
  }
  return `M${pts.join('L')}Z`;
}

function petalRing(count: number, radius: number, size: number, fill: string, stroke?: string) {
  return Array.from({ length: count }).map((_, i) => {
    const angle = (i * 360) / count;
    return (
      <g key={i} transform={`rotate(${angle} 50 50)`}>
        <path
          d={`M50,${50 - radius - size} Q${50 + size * 0.65},${50 - radius - size * 0.2} 50,${50 - radius + size * 0.35} Q${50 - size * 0.65},${50 - radius - size * 0.2} 50,${50 - radius - size} Z`}
          fill={fill}
          stroke={stroke || 'none'}
          strokeWidth={stroke ? 0.6 : 0}
        />
      </g>
    );
  });
}

function diamondStar(cx: number, cy: number, r: number, fill: string, opacity = 1) {
  return (
    <path
      d={`M${cx},${cy - r} L${cx + r * 0.28},${cy - r * 0.28} L${cx + r},${cy} L${cx + r * 0.28},${cy + r * 0.28} L${cx},${cy + r} L${cx - r * 0.28},${cy + r * 0.28} L${cx - r},${cy} L${cx - r * 0.28},${cy - r * 0.28} Z`}
      fill={fill}
      opacity={opacity}
    />
  );
}

interface FrameArtworkLayerProps {
  frame: { id?: string; frameDesign?: string; avatarShape?: string };
  compact?: boolean;
}

export const FrameArtworkLayer: React.FC<FrameArtworkLayerProps> = ({ frame, compact = false }) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const design = resolveFrameDesign(frame);
  const shape = (frame.avatarShape || 'circle') as AvatarShape;
  const p = PALETTES[design] || PALETTES.royal_bronze;
  const gMain = `fm_${uid}`;
  const gAlt = `fa_${uid}`;
  const gSoft = `fs_${uid}`;
  const mCut = `mc_${uid}`;
  const animSpin = compact ? '' : 'frame-anim-spin-slow';
  const animSpinRev = compact ? '' : 'frame-anim-spin-reverse';
  const animFloat = compact ? '' : 'frame-anim-float';
  const animBreathe = compact ? '' : 'frame-anim-breathe';

  const rim = (sw = 3.4, outer = true, dash?: string) => (
    <>
      {renderSilhouetteStroke(shape, `url(#${gMain})`, sw)}
      {outer &&
        renderSilhouetteStroke(shape, p.c1, 1.05, {
          scale: shape === 'triangle' ? 1.11 : 1.09,
          opacity: 0.72,
          dasharray: dash,
        })}
    </>
  );

  const vertexStuds = (r = 3.8) =>
    getShapeVertices(shape).map(([vx, vy], idx) => (
      <g key={idx}>
        {diamondStar(vx, vy, r, p.c1)}
        <circle cx={vx} cy={vy} r={r * 0.34} fill={p.accent} />
      </g>
    ));

  const renderOrnament = () => {
    switch (design) {
      case 'obsidian_sovereign':
        return (
          <>
            <circle cx="50" cy="50" r="59" fill="none" stroke={`url(#${gMain})`} strokeWidth="1.2" strokeDasharray="3 5" opacity="0.65" className={animSpin} style={{ transformOrigin: '50px 50px' }} />
            <path d={radialGearPath(50, 50, 57, 50, 12)} fill={p.dark} stroke={`url(#${gMain})`} strokeWidth="1.4" mask={`url(#${mCut})`} />
            {rim(3.2, false)}
            <path d="M-11,50 L-2,32 L-1,68 Z" fill={`url(#${gMain})`} stroke={p.dark} strokeWidth="1" />
            <path d="M111,50 L102,32 L101,68 Z" fill={`url(#${gMain})`} stroke={p.dark} strokeWidth="1" />
            <path d="M-7,28 L2,14 L6,29 Z" fill={`url(#${gAlt})`} />
            <path d="M107,28 L98,14 L94,29 Z" fill={`url(#${gAlt})`} />
            <g className={animFloat} style={{ transformOrigin: '50px -4px' }}>
              <path d="M29,-2 L34,-18 L43,-7 L50,-22 L57,-7 L66,-18 L71,-2 Z" fill={`url(#${gMain})`} stroke={p.dark} strokeWidth="1.2" strokeLinejoin="round" />
              <rect x="30" y="-4" width="40" height="5" rx="2" fill={p.dark} stroke={`url(#${gMain})`} strokeWidth="1.2" />
              <circle cx="50" cy="-1.5" r="2.2" fill="#fef08a" />
              <circle cx="38" cy="-1.5" r="1.4" fill="#fb7185" />
              <circle cx="62" cy="-1.5" r="1.4" fill="#fb7185" />
            </g>
            <path d="M40,98 L50,113 L60,98 L50,92 Z" fill={p.dark} stroke={`url(#${gMain})`} strokeWidth="1.5" />
            {diamondStar(50, 102, 4.5, p.c1)}
          </>
        );

      case 'cosmic_phoenix':
        return (
          <>
            <g className={animBreathe} style={{ transformOrigin: '50px 50px' }}>
              <path d="M6,58 C-14,50 -20,32 -12,12 C-6,26 -1,30 6,34 C-10,20 -8,4 2,-8 C1,8 7,16 14,22 C5,44 9,68 24,84 C8,79 -4,71 6,58 Z" fill={`url(#${gMain})`} opacity="0.92" stroke={p.c1} strokeWidth="0.7" />
              <path d="M94,58 C114,50 120,32 112,12 C106,26 101,30 94,34 C110,20 108,4 98,-8 C99,8 93,16 86,22 C95,44 91,68 76,84 C92,79 104,71 94,58 Z" fill={`url(#${gMain})`} opacity="0.92" stroke={p.c1} strokeWidth="0.7" />
            </g>
            <path d="M36,6 C34,-6 40,-16 50,-22 C60,-16 66,-6 64,6 C58,-2 53,-8 50,-11 C47,-8 42,-2 36,6 Z" fill={`url(#${gAlt})`} stroke={p.accent} strokeWidth="0.7" />
            <circle cx="50" cy="-12" r="2.8" fill="#ffffff" />
            {rim(3.8, true, '10 6')}
            <path d="M38,94 Q50,118 62,94 Q50,104 38,94 Z" fill={`url(#${gMain})`} stroke={p.c1} strokeWidth="0.8" />
          </>
        );

      case 'abyss_leviathan':
        return (
          <>
            <g className={animSpin} style={{ transformOrigin: '50px 50px' }}>
              <path d="M50,-10 A60,60 0 0,1 110,50" fill="none" stroke={p.c1} strokeWidth="2" strokeLinecap="round" opacity="0.7" />
              <path d="M50,110 A60,60 0 0,1 -10,50" fill="none" stroke={p.c2} strokeWidth="2" strokeLinecap="round" opacity="0.7" />
              <circle cx="109" cy="50" r="2.5" fill={p.accent} />
              <circle cx="-9" cy="50" r="2.5" fill={p.accent} />
            </g>
            <path d="M4,28 C-14,22 -18,40 -10,54 C-18,60 -12,76 4,74 C-2,60 -3,40 4,28 Z" fill={`url(#${gMain})`} stroke={p.c1} strokeWidth="0.9" />
            <path d="M96,28 C114,22 118,40 110,54 C118,60 112,76 96,74 C102,60 103,40 96,28 Z" fill={`url(#${gMain})`} stroke={p.c1} strokeWidth="0.9" />
            <path d="M50,-22 L54,-8 L64,-16 L60,-2 L68,2 L50,4 L32,2 L40,-2 L36,-16 L46,-8 Z" fill={`url(#${gMain})`} stroke={p.accent} strokeWidth="0.8" strokeLinejoin="round" />
            <circle cx="50" cy="-1" r="3.5" fill="#e0f2fe" stroke={p.c3} strokeWidth="1" />
            {rim(3.6, true)}
            <path d="M30,93 Q50,115 70,93 Q50,103 30,93 Z" fill={p.dark} stroke={p.c1} strokeWidth="1.2" />
            <circle cx="50" cy="103" r="4" fill="#e0f2fe" stroke={p.c2} strokeWidth="1.2" />
          </>
        );

      case 'susanoo_armor':
        return (
          <>
            <path d="M2,28 L-14,18 L-10,42 L-16,56 L-2,74 L7,66 C0,52 1,40 2,28 Z" fill={`url(#${gMain})`} stroke={p.c1} strokeWidth="0.9" />
            <path d="M98,28 L114,18 L110,42 L116,56 L102,74 L93,66 C100,52 99,40 98,28 Z" fill={`url(#${gMain})`} stroke={p.c1} strokeWidth="0.9" />
            <path d="M26,10 L10,-16 L36,2 L50,-14 L64,2 L90,-16 L74,10 Q50,-2 26,10 Z" fill={`url(#${gMain})`} stroke={p.accent} strokeWidth="1" strokeLinejoin="round" />
            <circle cx="50" cy="-2" r="3.4" fill={p.accent} />
            {rim(3.4, true)}
            <path d="M41,96 L50,111 L59,96 Z" fill={`url(#${gAlt})`} stroke={p.accent} strokeWidth="0.8" />
          </>
        );

      case 'haki_lightning':
        return (
          <>
            <g className={animBreathe} style={{ transformOrigin: '50px 50px' }}>
              <path d="M20,4 L2,-14 L18,-2 L8,14" fill="none" stroke={p.c2} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M80,4 L98,-14 L82,-2 L92,14" fill="none" stroke={p.c2} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M-2,48 L-18,38 L-8,52 L-16,66 L0,62" fill="none" stroke={p.c2} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M102,48 L118,38 L108,52 L116,66 L100,62" fill="none" stroke={p.c2} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M36,96 L28,114 L46,102 L56,116 L64,96" fill="none" stroke={p.accent} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </g>
            {renderSilhouetteStroke(shape, '#09090b', 6)}
            {rim(3.2, true, '8 5 2 5')}
            {diamondStar(50, -3, 5.5, p.accent)}
          </>
        );

      case 'pirate_king':
        return (
          <>
            {renderSilhouetteStroke(shape, p.c3, 5.5, { scale: 1.07 })}
            {renderSilhouetteStroke(shape, `url(#${gMain})`, 3.2, { scale: 1.07, dasharray: '7 4' })}
            {rim(3.2, false)}
            {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
              <path
                key={a}
                d="M50,-11 L53.5,0 L46.5,0 Z"
                transform={`rotate(${a} 50 50)`}
                fill={a % 90 === 0 ? p.c1 : p.c2}
                stroke={p.dark}
                strokeWidth="0.7"
              />
            ))}
            <g className={animFloat} style={{ transformOrigin: '50px -4px' }}>
              <path d="M28,0 L31,-16 L42,-5 L50,-20 L58,-5 L69,-16 L72,0 Z" fill={`url(#${gMain})`} stroke={p.dark} strokeWidth="1.2" strokeLinejoin="round" />
              <circle cx="50" cy="-7" r="3.4" fill={p.accent} stroke={p.c1} strokeWidth="0.9" />
            </g>
            <path d="M36,99 Q50,115 64,99 L60,96 Q50,107 40,96 Z" fill={`url(#${gMain})`} stroke={p.dark} strokeWidth="0.8" />
          </>
        );

      case 'ultra_instinct':
        return (
          <>
            <g className={animSpin} style={{ transformOrigin: '50px 50px' }} opacity="0.88">
              {petalRing(12, 48, 12, `url(#${gSoft})`, p.c1)}
            </g>
            {rim(3.4, true, '4 4')}
            {vertexStuds(5.5)}
          </>
        );

      case 'eclipse_brand':
        return (
          <>
            <path d={radialGearPath(50, 50, 61, 49, 16)} fill="#09090b" stroke={p.c2} strokeWidth="0.9" opacity="0.85" mask={`url(#${mCut})`} />
            {rim(3.6, false)}
            <path d="M50,-22 L60,-6 L50,4 L40,-6 Z" fill="#09090b" stroke={p.c1} strokeWidth="1.8" strokeLinejoin="round" />
            <path d="M50,-16 L50,2 M44,-9 L56,-9" stroke={p.accent} strokeWidth="1.6" strokeLinecap="round" />
            <path d="M40,99 Q42,110 44,100 M50,100 Q50,116 52,101 M58,98 Q60,108 62,99" fill="none" stroke={p.c1} strokeWidth="2" strokeLinecap="round" />
            {vertexStuds(3.6)}
          </>
        );

      case 'constellation_crown':
        return (
          <>
            <g className={animSpin} style={{ transformOrigin: '50px 50px' }}>
              <circle cx="50" cy="50" r="57" fill="none" stroke={p.c2} strokeWidth="0.9" strokeDasharray="2 5" opacity="0.75" />
            </g>
            <path d="M10,20 L26,-2 L42,-12 L58,-12 L74,-2 L90,20" fill="none" stroke={p.c1} strokeWidth="1.1" opacity="0.9" />
            <path d="M42,-12 L50,-20 L58,-12" fill="none" stroke={p.accent} strokeWidth="1.2" />
            {rim(3.2, true)}
            {diamondStar(10, 20, 4.2, '#ffffff')}
            {diamondStar(26, -2, 4.5, p.c2)}
            {diamondStar(50, -20, 6.2, p.accent)}
            {diamondStar(74, -2, 4.5, p.c2)}
            {diamondStar(90, 20, 4.2, '#ffffff')}
            <path d="M32,96 A22,22 0 0,0 68,96 A17,17 0 0,1 32,96 Z" fill={`url(#${gMain})`} />
          </>
        );

      case 'pharaoh_gold':
        return (
          <>
            <path d="M4,42 L-16,32 L-12,44 L-18,52 L-10,60 L4,62 Z" fill={`url(#${gMain})`} stroke={p.dark} strokeWidth="0.8" />
            <path d="M96,42 L116,32 L112,44 L118,52 L110,60 L96,62 Z" fill={`url(#${gMain})`} stroke={p.dark} strokeWidth="0.8" />
            <path d="M32,2 Q28,-12 38,-14 Q42,-2 42,2" fill="none" stroke={p.c1} strokeWidth="2.2" />
            <path d="M68,2 Q72,-12 62,-14 Q58,-2 58,2" fill="none" stroke={p.c1} strokeWidth="2.2" />
            <circle cx="50" cy="-7" r="7" fill={`url(#${gMain})`} stroke={p.dark} strokeWidth="1" />
            <circle cx="50" cy="-7" r="3.2" fill={p.accent} />
            {rim(3.8, true, '5 5')}
            {vertexStuds(3.2)}
          </>
        );

      case 'sakura_garland':
      case 'rose_vine':
        return (
          <>
            {rim(3.4, true, '6 4')}
            {getShapeVertices(shape).slice(0, 4).concat([[50, shape === 'triangle' ? -2 : -3]]).map(([x, y], i) => (
              <g key={i} transform={`translate(${x} ${y}) scale(${i === 4 ? 1.15 : 0.92})`}>
                {[0, 72, 144, 216, 288].map((a) => (
                  <ellipse key={a} cx="0" cy="-5.2" rx="3.2" ry="5" fill={i % 2 === 0 ? p.c1 : p.c2} transform={`rotate(${a})`} stroke={p.c3} strokeWidth="0.4" />
                ))}
                <circle cx="0" cy="0" r="2.2" fill="#fef08a" />
              </g>
            ))}
          </>
        );

      case 'imperial_laurel':
      case 'lotus_jade':
        return (
          <>
            {[-1, 1].map((dir) => (
              <g key={dir} transform={dir === -1 ? 'scale(-1,1) translate(-100,0)' : undefined}>
                {[20, 40, 60, 80, 100, 120, 140].map((deg, idx) => (
                  <path
                    key={idx}
                    d="M50,-5 Q56,-13 52,-19 Q44,-13 50,-5 Z"
                    transform={`rotate(${deg} 50 50)`}
                    fill={idx % 2 === 0 ? p.c1 : p.c2}
                    stroke={p.dark}
                    strokeWidth="0.45"
                  />
                ))}
              </g>
            ))}
            {rim(3.2, false)}
            <path d="M50,-16 Q58,-6 50,2 Q42,-6 50,-16 Z" fill={p.accent} stroke={p.c2} strokeWidth="0.9" />
            {vertexStuds(3)}
          </>
        );

      case 'flame_crest':
      case 'saiyan_aura':
        return (
          <>
            <g className={animBreathe} style={{ transformOrigin: '50px 50px' }}>
              {petalRing(10, 49, 13, `url(#${gMain})`, p.accent)}
            </g>
            <path d="M34,8 Q38,-10 50,-22 Q62,-10 66,8 Q56,-1 50,-9 Q44,-1 34,8 Z" fill={`url(#${gAlt})`} stroke={p.accent} strokeWidth="0.8" />
            {rim(3.4, false)}
          </>
        );

      case 'frost_crown':
      case 'crystal_ice':
        return (
          <>
            <path d="M26,8 L22,-10 L36,2 L50,-18 L64,2 L78,-10 L74,8 Z" fill={`url(#${gMain})`} stroke="#ffffff" strokeWidth="0.8" strokeLinejoin="round" />
            {rim(3.4, true)}
            {vertexStuds(4.6)}
          </>
        );

      case 'cyber_hud':
      case 'mecha_visor':
      case 'kaiju_core':
      case 'ego_chains':
        return (
          <>
            {rim(3.4, true, '16 6 3 6')}
            {/* Corner visor brackets */}
            <path d="M-6,22 L-6,4 L12,4 M106,22 L106,4 L88,4 M-6,78 L-6,96 L12,96 M106,78 L106,96 L88,96" fill="none" stroke={p.accent} strokeWidth="2.2" strokeLinecap="square" />
            <rect x="30" y="-8" width="12" height="3" rx="1.5" fill={p.accent} />
            <rect x="58" y="-8" width="12" height="3" rx="1.5" fill={p.accent} />
            <circle cx="-6" cy="50" r="2.6" fill={p.accent} />
            <circle cx="106" cy="50" r="2.6" fill={p.accent} />
          </>
        );

      case 'galaxy_orbit':
      case 'cosmic_warp':
      case 'nebula_star':
      case 'midnight_opal':
        return (
          <>
            <ellipse cx="50" cy="50" rx="64" ry="19" fill="none" stroke={`url(#${gMain})`} strokeWidth="2" transform="rotate(-24 50 50)" opacity="0.88" />
            <ellipse cx="50" cy="50" rx="61" ry="17" fill="none" stroke={p.accent} strokeWidth="1" strokeDasharray="6 4" transform="rotate(28 50 50)" opacity="0.65" />
            {rim(3.3, false)}
            <circle cx="106" cy="24" r="4" fill={p.accent} stroke={p.c2} strokeWidth="1" />
            {vertexStuds(4)}
          </>
        );

      case 'steampunk_gears':
        return (
          <>
            <g className={animSpin} style={{ transformOrigin: '88px 10px' }}>
              <path d={radialGearPath(88, 10, 14, 10, 8)} fill={`url(#${gMain})`} stroke={p.dark} strokeWidth="1" />
              <circle cx="88" cy="10" r="4.5" fill={p.dark} />
            </g>
            <g className={animSpinRev} style={{ transformOrigin: '10px 88px' }}>
              <path d={radialGearPath(10, 88, 15, 11, 9)} fill={`url(#${gAlt})`} stroke={p.dark} strokeWidth="1" />
              <circle cx="10" cy="88" r="5" fill={p.dark} />
            </g>
            {renderSilhouetteStroke(shape, p.c3, 4.4)}
            {rim(2.6, false)}
            {vertexStuds(3.2)}
          </>
        );

      case 'alchemy_circle':
      case 'geass_sigil':
        return (
          <>
            <g className={animSpin} style={{ transformOrigin: '50px 50px' }}>
              <circle cx="50" cy="50" r="58" fill="none" stroke={p.c1} strokeWidth="1.2" />
              <polygon points="50,-11 102,80 -2,80" fill="none" stroke={p.c1} strokeWidth="1" opacity="0.65" />
              <polygon points="50,111 102,20 -2,20" fill="none" stroke={p.accent} strokeWidth="1" opacity="0.65" />
            </g>
            {rim(3.3, false)}
            {vertexStuds(4)}
          </>
        );

      case 'shinobi_plate':
        return (
          <>
            {rim(3.3, false)}
            <rect x="20" y="-6" width="60" height="14" rx="4" fill={`url(#${gMain})`} stroke={p.dark} strokeWidth="1.2" />
            <circle cx="25" cy="1" r="1.5" fill={p.dark} />
            <circle cx="75" cy="1" r="1.5" fill={p.dark} />
            <path d="M45,4 Q50,-4 56,2 Q53,6 47,4 Z" fill={p.dark} opacity="0.85" />
            <path d="M36,96 L26,112 L34,108 L42,98 Z" fill={p.c3} stroke={p.dark} strokeWidth="0.6" />
            <path d="M64,96 L74,112 L66,108 L58,98 Z" fill={p.c3} stroke={p.dark} strokeWidth="0.6" />
          </>
        );

      case 'shinigami_gothic':
      case 'shadow_monarch':
        return (
          <>
            <path d="M18,16 L8,-4 L28,8 L50,-18 L72,8 L92,-4 L82,16" fill="none" stroke={`url(#${gMain})`} strokeWidth="2.6" strokeLinejoin="round" />
            <path d="M2,38 L-14,50 L2,64" fill={p.dark} stroke={p.accent} strokeWidth="1.4" />
            <path d="M98,38 L114,50 L98,64" fill={p.dark} stroke={p.accent} strokeWidth="1.4" />
            {rim(3.4, true)}
            <path d="M42,96 L50,113 L58,96 Z" fill={p.dark} stroke={p.accent} strokeWidth="1.2" />
          </>
        );

      case 'solar_halo':
        return (
          <>
            <g className={animSpin} style={{ transformOrigin: '50px 50px' }}>
              {Array.from({ length: 16 }).map((_, i) => (
                <path
                  key={i}
                  d="M50,-15 L52.5,-2 L47.5,-2 Z"
                  transform={`rotate(${i * 22.5} 50 50)`}
                  fill={i % 2 === 0 ? p.c1 : p.c2}
                  opacity={i % 2 === 0 ? 0.95 : 0.72}
                />
              ))}
            </g>
            {rim(3.4, false)}
            {vertexStuds(3.8)}
          </>
        );

      case 'wave_crest':
      case 'water_dragon':
      case 'shinsu_flow':
        return (
          <>
            <path d="M2,60 C-14,52 -16,28 2,14 C-4,26 0,38 8,44 C-2,48 -2,54 2,60 Z" fill={`url(#${gMain})`} opacity="0.95" />
            <path d="M98,40 C114,48 116,72 98,86 C104,74 100,62 92,56 C102,52 102,46 98,40 Z" fill={`url(#${gMain})`} opacity="0.95" />
            {rim(3.3, true, '14 6')}
            {vertexStuds(3.2)}
          </>
        );

      case 'chainsaw_blade':
        return (
          <>
            <g className={animSpin} style={{ transformOrigin: '50px 50px' }} mask={`url(#${mCut})`}>
              <path d={radialGearPath(50, 50, 59, 50, 20)} fill={`url(#${gAlt})`} stroke={p.dark} strokeWidth="0.9" />
            </g>
            {rim(3.4, false)}
            <path d="M40,-4 L50,-16 L60,-4 Z" fill={p.accent} stroke={p.dark} strokeWidth="0.8" />
          </>
        );

      case 'tokyo_kagune':
        return (
          <>
            <path d="M8,22 C-12,8 -20,30 -6,42 C-18,48 -14,72 4,72" fill="none" stroke={`url(#${gMain})`} strokeWidth="5.2" strokeLinecap="round" />
            <path d="M92,78 C112,92 120,70 106,58 C118,52 114,28 96,28" fill="none" stroke={`url(#${gMain})`} strokeWidth="5.2" strokeLinecap="round" />
            {rim(3.4, true)}
          </>
        );

      case 'crow_wings':
        return (
          <>
            <path d="M6,34 L-18,16 L-12,34 L-18,42 L-8,50 L-12,62 L4,68 C-2,52 -1,42 6,34 Z" fill={`url(#${gMain})`} stroke={p.dark} strokeWidth="0.8" />
            <path d="M94,34 L118,16 L112,34 L118,42 L108,50 L112,62 L96,68 C102,52 101,42 94,34 Z" fill={`url(#${gMain})`} stroke={p.dark} strokeWidth="0.8" />
            {rim(3.3, false)}
            {diamondStar(50, -5, 5, p.accent)}
          </>
        );

      case 'idol_star':
        return (
          <>
            {rim(3.3, true, '5 5')}
            <g className={animFloat} style={{ transformOrigin: '50px -8px' }}>
              {diamondStar(50, -8, 10, p.accent)}
              {diamondStar(50, -8, 5, p.c1)}
            </g>
            {vertexStuds(4.6)}
          </>
        );

      case 'ink_brush':
        return (
          <>
            {renderSilhouetteStroke(shape, p.c1, 4.8, { dasharray: '285 38' })}
            {renderSilhouetteStroke(shape, p.c2, 1.8, { scale: 1.07, dasharray: '180 120', opacity: 0.72 })}
            <rect x="78" y="76" width="16" height="16" rx="2.5" fill={p.accent} stroke="#fef2f2" strokeWidth="0.9" />
            <path d="M82,81 H90 M86,79 V89 M82,87 H90" stroke="#fef2f2" strokeWidth="1.2" strokeLinecap="round" />
          </>
        );

      case 'viking_rune':
        return (
          <>
            {rim(4.4, false)}
            <path d="M-2,40 L-13,30 L-13,70 L-2,60 Z" fill={`url(#${gMain})`} stroke={p.dark} strokeWidth="0.9" />
            <path d="M102,40 L113,30 L113,70 L102,60 Z" fill={`url(#${gMain})`} stroke={p.dark} strokeWidth="0.9" />
            {vertexStuds(3.8)}
          </>
        );

      case 'bankai_blade':
      case 'menacing_kanji':
      case 'mob_psychic':
      case 'turbo_arc':
      case 'serious_fist':
        return (
          <>
            {rim(3.3, true, '12 8')}
            <path d="M22,4 L8,-10 L26,-2 L42,-16 L50,-4 L58,-16 L74,-2 L92,-10 L78,4" fill="none" stroke={p.accent} strokeWidth="2.1" strokeLinejoin="round" strokeLinecap="round" />
            <path d="M-6,36 L4,50 L-6,64" fill="none" stroke={p.c1} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M106,36 L96,50 L106,64" fill="none" stroke={p.c1} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </>
        );

      default:
        return (
          <>
            {rim(3.8, true)}
            {vertexStuds(4.6)}
          </>
        );
    }
  };

  return (
    <svg
      viewBox="-24 -24 148 148"
      className={`pointer-events-none select-none overflow-visible ${compact ? 'drop-shadow-[0_0_4px_rgba(0,0,0,0.55)]' : ''}`}
      style={{
        position: 'absolute',
        inset: '-24%',
        width: '148%',
        height: '148%',
        zIndex: 25,
        filter: compact ? undefined : `drop-shadow(0 0 8px ${p.glow})`,
      }}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gMain} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={p.c1} />
          <stop offset="50%" stopColor={p.c2} />
          <stop offset="100%" stopColor={p.c3} />
        </linearGradient>
        <linearGradient id={gAlt} x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor={p.c3} />
          <stop offset="55%" stopColor={p.accent} />
          <stop offset="100%" stopColor={p.c1} />
        </linearGradient>
        <radialGradient id={gSoft} cx="50%" cy="50%" r="50%">
          <stop offset="40%" stopColor={p.c2} stopOpacity="0.4" />
          <stop offset="100%" stopColor={p.c1} stopOpacity="0.95" />
        </radialGradient>
        <mask id={mCut} maskUnits="userSpaceOnUse" x="-30" y="-30" width="160" height="160">
          <rect x="-30" y="-30" width="160" height="160" fill="#ffffff" />
          {renderSilhouetteCutoutShape(shape, '#000000', 0.99)}
        </mask>
      </defs>
      {renderOrnament()}
    </svg>
  );
};

export default FrameArtworkLayer;
