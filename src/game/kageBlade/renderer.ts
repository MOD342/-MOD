import { drawArticulatedEnemy, drawHeroSamurai } from './characterArt';
import { GROUND_Y, WORLD_WIDTH } from './data';
import type {
  Afterimage,
  AscensionDef,
  EnemyState,
  FallingSword,
  FloatingText,
  FloorMark,
  InkPool,
  Particle,
  PlayerState,
  Projectile,
  SchoolId,
  SlashArc,
  StationDef,
  WeatherDrop,
} from './types';

export interface RenderContextState {
  station: StationDef;
  ascension: AscensionDef;
  time: number;
  camX: number;
  camY: number;
  camZoom: number;
  shakeX: number;
  shakeY: number;
  impactFrameTimer: number;
  impactFrameColor: string;
  lightningFlash: number;
  player: PlayerState;
  enemies: EnemyState[];
  projectiles: Projectile[];
  fallingSwords: FallingSword[];
  inkPools: InkPool[];
  particles: Particle[];
  weather: WeatherDrop[];
  slashArcs: SlashArc[];
  afterimages: Afterimage[];
  floatingTexts: FloatingText[];
  floorMarks: FloorMark[];
  primarySchool: SchoolId;
  activeBoss: EnemyState | null;
}

const SCHOOL_COLORS: Record<SchoolId, { main: string; core: string }> = {
  lightning: { main: '#6ec8ff', core: '#ffffff' },
  flame: { main: '#ff5733', core: '#ffe29a' },
  shadow: { main: '#c56eff', core: '#f6dcff' },
};

export function renderKageScene(
  ctx: CanvasRenderingContext2D,
  viewW: number,
  viewH: number,
  s: RenderContextState,
) {
  const { station, ascension, time } = s;
  const pal = station.palette;
  const isManga = Boolean(ascension.mangaHighContrast);
  const accentColor = ascension.accentOverride || pal.accent;

  // Tighter heroic camera framing so samurai & bosses feel HUGE and weighty!
  const virtualH = 515;
  const scale = viewH / virtualH;
  const virtualW = viewW / scale;
  const groundOffsetY = virtualH - GROUND_Y - 72; // Keep rich floor & sky balance

  ctx.save();

  // Impact frame (Manga black & white flash with speedlines)
  if (s.impactFrameTimer > 0) {
    renderImpactFrame(ctx, viewW, viewH, s.impactFrameColor, s.player, s.camX, scale, virtualW, virtualH, groundOffsetY);
    ctx.restore();
    return;
  }

  // Background Sky
  const skyGrad = ctx.createLinearGradient(0, 0, 0, viewH);
  if (isManga) {
    skyGrad.addColorStop(0, '#070707');
    skyGrad.addColorStop(0.55, '#191919');
    skyGrad.addColorStop(1, '#2b2416');
  } else {
    skyGrad.addColorStop(0, pal.skyTop);
    skyGrad.addColorStop(0.58, pal.skyMid);
    skyGrad.addColorStop(1, pal.skyBottom);
  }
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, viewW, viewH);

  // Apply virtual coordinate space + camera shake & zoom
  ctx.save();
  ctx.translate(viewW / 2 + s.shakeX * scale, viewH / 2 + s.shakeY * scale);
  ctx.scale(scale * s.camZoom, scale * s.camZoom);
  ctx.translate(-virtualW / 2, -virtualH / 2);

  // Moon / Eclipse Sun
  const moonX = virtualW * 0.56 - (s.camX - WORLD_WIDTH / 2) * 0.04;
  const moonY = 148 + (station.index === 4 ? -12 : 0);
  const moonR = (station.index === 4 ? 82 : 64) * (ascension.moonScale || 1);
  const moonColor = isManga ? '#050505' : (ascension.moonTint || pal.moonColor);
  const moonGlow = isManga ? 'rgba(242, 193, 78, 0.55)' : (ascension.level === 2 ? 'rgba(235, 38, 52, 0.42)' : pal.moonGlow);

  const glowGrad = ctx.createRadialGradient(moonX, moonY, moonR * 0.45, moonX, moonY, moonR * 2.6);
  glowGrad.addColorStop(0, moonGlow);
  glowGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glowGrad;
  ctx.beginPath();
  ctx.arc(moonX, moonY, moonR * 2.6, 0, Math.PI * 2);
  ctx.fill();

  if (station.index === 4 || isManga) {
    ctx.strokeStyle = isManga ? '#f2c14e' : accentColor;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR + 3, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#050304';
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = moonColor;
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = isManga ? 'rgba(20,20,20,0.45)' : pal.skyMid;
    ctx.globalAlpha = 0.25;
    ctx.beginPath();
    ctx.ellipse(moonX + Math.sin(time * 0.25) * 18 - 25, moonY + 14, moonR * 1.15, 11, -0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  const horizonScreenY = GROUND_Y + groundOffsetY;

  // Horizon atmospheric glow (creates sharp figure-ground separation!)
  const hGlow = ctx.createLinearGradient(0, horizonScreenY - 190, 0, horizonScreenY);
  hGlow.addColorStop(0, 'rgba(0,0,0,0)');
  hGlow.addColorStop(1, isManga ? 'rgba(242,193,78,0.16)' : pal.horizonGlow);
  ctx.fillStyle = hGlow;
  ctx.fillRect(0, horizonScreenY - 190, virtualW, 190);

  // Far & Mid Mountains (parallax)
  drawMountainRange(ctx, virtualW, horizonScreenY, s.camX * 0.14, 155, 5, isManga ? '#121212' : pal.farMountain, 1.3);
  drawMountainRange(ctx, virtualW, horizonScreenY, s.camX * 0.3, 108, 7, isManga ? '#1c1c1c' : pal.midMountain, 2.7);

  // Distant Japanese Pagoda silhouettes on mid-horizon
  drawDistantPagoda(ctx, virtualW * 0.24 - ((s.camX * 0.22) % 600), horizonScreenY, 0.72, isManga ? '#0f0f10' : pal.midMountain);
  drawDistantPagoda(ctx, virtualW * 0.8 - ((s.camX * 0.22) % 600), horizonScreenY, 0.56, isManga ? '#0f0f10' : pal.midMountain);

  // Rolling ground fog ribbon separating silhouettes cleanly from background
  const fogGrad = ctx.createLinearGradient(0, horizonScreenY - 95, 0, horizonScreenY);
  fogGrad.addColorStop(0, 'rgba(255,255,255,0)');
  fogGrad.addColorStop(1, isManga ? 'rgba(255,255,255,0.09)' : pal.fogColor);
  ctx.fillStyle = fogGrad;
  ctx.fillRect(0, horizonScreenY - 95 + Math.sin(time * 0.6) * 4, virtualW, 95);

  // World-space transform
  const worldOffsetX = virtualW / 2 - s.camX;
  const worldOffsetY = groundOffsetY - s.camY;
  ctx.save();
  ctx.translate(worldOffsetX, worldOffsetY);

  // Station Landmark Architecture
  drawLandmark(ctx, station, ascension, time, isManga, accentColor);

  // Hanging glowing lanterns
  drawLanterns(ctx, station, ascension, time, isManga);

  // Arena bounds torii pillars
  drawArenaBoundary(ctx, 40, GROUND_Y, isManga ? '#f2c14e' : accentColor, isManga ? '#0a0a0a' : pal.structure);
  drawArenaBoundary(ctx, WORLD_WIDTH - 40, GROUND_Y, isManga ? '#f2c14e' : accentColor, isManga ? '#0a0a0a' : pal.structure);

  // Ground Surface
  drawGround(ctx, station, ascension, isManga, accentColor);

  // Mirror water reflection on Station 4
  if (station.landmark === 'mirror') {
    ctx.save();
    ctx.globalAlpha = 0.24;
    ctx.translate(0, GROUND_Y * 2);
    ctx.scale(1, -0.52);
    drawHeroSamurai(ctx, s.player, SCHOOL_COLORS[s.primarySchool].main, isManga, true, time);
    for (const e of s.enemies) {
      if (e.aiState !== 'dead') drawArticulatedEnemy(ctx, e, accentColor, isManga, time);
    }
    ctx.restore();
  }

  // Persistent Floor Marks (ink splatters, scorch marks, cracks)
  for (const m of s.floorMarks) {
    ctx.save();
    ctx.globalAlpha = m.alpha;
    ctx.fillStyle = m.color;
    ctx.beginPath();
    ctx.ellipse(m.x, GROUND_Y + 3, m.width, m.kind === 'crack' ? 2.5 : 4.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Cursed Ink / Flame Pools on the Ground
  for (const pool of s.inkPools) {
    const fade = Math.min(1, pool.life / 0.6);
    ctx.save();
    ctx.globalAlpha = fade * (0.72 + Math.sin(time * 8 + pool.x) * 0.14);
    if (pool.kind === 'cursed') {
      ctx.fillStyle = '#09030f';
      ctx.beginPath();
      ctx.ellipse(pool.x, GROUND_Y + 2, pool.width / 2, 7.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#c83cff';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      const fg = ctx.createLinearGradient(pool.x, GROUND_Y - 16, pool.x, GROUND_Y + 4);
      fg.addColorStop(0, 'rgba(255, 190, 60, 0)');
      fg.addColorStop(0.6, 'rgba(255, 92, 36, 0.82)');
      fg.addColorStop(1, 'rgba(180, 22, 12, 0.96)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.ellipse(pool.x, GROUND_Y, pool.width / 2, 11, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Flowing dash / shadow echo afterimages (articulated tinted silhouettes!)
  for (const img of s.afterimages) {
    const a = img.life / img.maxLife;
    ctx.save();
    ctx.globalAlpha = a * 0.42;
    ctx.translate(img.x, img.y);
    ctx.scale(img.facing, 1);
    ctx.fillStyle = img.color;
    // Dynamic forward-leaning ink dash streak
    ctx.beginPath();
    ctx.moveTo(-24, -44);
    ctx.lineTo(20, -68);
    ctx.lineTo(30, -40);
    ctx.lineTo(-10, -4);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, -68, 22, 5, -0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Falling Hanging Swords
  for (const sw of s.fallingSwords) {
    drawFallingSword(ctx, sw, time);
  }

  // Enemies & Bosses (Full articulated rigs!)
  for (const e of s.enemies) {
    drawEnemy(ctx, e, accentColor, isManga, time);
  }

  // Player Samurai (Full articulated rig + flowing scarf physics!)
  drawPlayerScarf(ctx, s.player, isManga);
  drawHeroSamurai(ctx, s.player, SCHOOL_COLORS[s.primarySchool].main, isManga, false, time);

  // Charge aura & Parry shield ring
  if (s.player.chargeTime > 0.16 && s.player.action !== 'charge_slash') {
    const ratio = Math.min(1, s.player.chargeTime / 0.48);
    ctx.save();
    ctx.strokeStyle = ratio >= 1 ? '#ffe280' : SCHOOL_COLORS[s.primarySchool].main;
    ctx.lineWidth = 2 + ratio * 3;
    ctx.globalAlpha = 0.65 + Math.sin(time * 24) * 0.25;
    ctx.beginPath();
    ctx.arc(s.player.x, s.player.y - 46, 28 + ratio * 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  if (s.player.action === 'parry' || s.player.action === 'parry_success') {
    ctx.save();
    const isSuccess = s.player.action === 'parry_success';
    ctx.strokeStyle = isSuccess ? '#ffd85e' : '#ffffff';
    ctx.lineWidth = isSuccess ? 5.5 : 3.2;
    ctx.globalAlpha = isSuccess ? 0.96 : 0.85;
    ctx.beginPath();
    ctx.arc(s.player.x + s.player.facing * 26, s.player.y - 48, isSuccess ? 46 : 32, -Math.PI * 0.62, Math.PI * 0.62, s.player.facing === -1);
    ctx.stroke();
    ctx.restore();
  }

  // Tapered Calligraphy Slash Smears!
  for (const arc of s.slashArcs) {
    drawCalligraphySlash(ctx, arc);
  }

  // Projectiles
  for (const p of s.projectiles) {
    drawProjectile(ctx, p);
  }

  // Particles (sparks, dust plumes, ink droplets, rings)
  for (const pt of s.particles) {
    const a = Math.max(0, (pt.life / pt.maxLife) * pt.alpha);
    ctx.save();
    ctx.globalAlpha = a;
    if (pt.kind === 'ring') {
      ctx.strokeStyle = pt.color;
      ctx.lineWidth = 3.2 * (pt.life / pt.maxLife) + 0.8;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.stroke();
    } else if (pt.kind === 'line') {
      ctx.strokeStyle = pt.color;
      ctx.lineWidth = Math.max(1.5, pt.size * 0.42);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y);
      ctx.lineTo(pt.x - pt.vx * 0.05, pt.y - pt.vy * 0.05);
      ctx.stroke();
    } else if (pt.kind === 'petal') {
      ctx.fillStyle = pt.color;
      ctx.translate(pt.x, pt.y);
      ctx.rotate(pt.life * 6);
      ctx.beginPath();
      ctx.ellipse(0, 0, pt.size, pt.size * 0.48, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Floating combat texts
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const ft of s.floatingTexts) {
    const a = Math.min(1, (ft.life / ft.maxLife) * 1.6);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = `900 ${ft.size}px "Cairo", "Tajawal", sans-serif`;
    ctx.strokeStyle = 'rgba(0,0,0,0.88)';
    ctx.lineWidth = 4;
    ctx.strokeText(ft.text, ft.x, ft.y);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, ft.x, ft.y);
    ctx.restore();
  }

  ctx.restore(); // End world-space

  // Foreground weather
  drawWeather(ctx, virtualW, virtualH, station, ascension, s.weather, isManga, time);

  ctx.restore(); // End virtual scale

  if (ascension.bloodFilter) {
    ctx.fillStyle = ascension.bloodFilter;
    ctx.fillRect(0, 0, viewW, viewH);
  }
  if (s.lightningFlash > 0) {
    ctx.fillStyle = `rgba(220, 240, 255, ${s.lightningFlash * 0.42})`;
    ctx.fillRect(0, 0, viewW, viewH);
  }

  // Dramatic cinema vignette
  const vig = ctx.createRadialGradient(viewW / 2, viewH / 2, Math.min(viewW, viewH) * 0.34, viewW / 2, viewH / 2, Math.max(viewW, viewH) * 0.72);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, isManga ? 'rgba(0,0,0,0.68)' : 'rgba(0,0,0,0.44)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, viewW, viewH);

  // Low HP crimson pulse border
  if (s.player.hp > 0 && s.player.hp / s.player.maxHp < 0.3) {
    const pulse = 0.2 + Math.sin(time * 7) * 0.12;
    const lp = ctx.createRadialGradient(viewW / 2, viewH / 2, viewW * 0.28, viewW / 2, viewH / 2, viewW * 0.65);
    lp.addColorStop(0, 'rgba(220, 20, 40, 0)');
    lp.addColorStop(1, `rgba(220, 20, 40, ${pulse})`);
    ctx.fillStyle = lp;
    ctx.fillRect(0, 0, viewW, viewH);
  }

  ctx.restore();
}

function drawPlayerScarf(ctx: CanvasRenderingContext2D, p: PlayerState, isManga: boolean) {
  if (p.scarf.length < 2) return;
  ctx.save();
  ctx.strokeStyle = isManga ? '#f2c14e' : '#df2a3a';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < p.scarf.length - 1; i++) {
    const w = 10.5 - (i / p.scarf.length) * 7.5;
    ctx.lineWidth = Math.max(2, w);
    ctx.beginPath();
    ctx.moveTo(p.scarf[i].x, p.scarf[i].y);
    ctx.lineTo(p.scarf[i + 1].x, p.scarf[i + 1].y);
    ctx.stroke();
  }
  ctx.restore();
}

// Expressive tapered calligraphy crescent slash smear (replaces flat line arc!)
function drawCalligraphySlash(ctx: CanvasRenderingContext2D, arc: SlashArc) {
  const t = arc.life / arc.maxLife;
  ctx.save();
  ctx.translate(arc.x, arc.y);
  if (arc.facing === -1) ctx.scale(-1, 1);
  if (arc.tilt) ctx.rotate(arc.tilt);
  ctx.globalAlpha = Math.pow(t, 0.55);

  if (arc.isThrust) {
    const len = arc.radius * (1.25 + (1 - t) * 0.55);
    const h = arc.width * t;
    ctx.fillStyle = arc.color;
    ctx.beginPath();
    ctx.moveTo(-24, 0);
    ctx.quadraticCurveTo(len * 0.55, -h, len, 0);
    ctx.quadraticCurveTo(len * 0.55, h, -24, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = arc.coreColor;
    ctx.beginPath();
    ctx.moveTo(-10, 0);
    ctx.quadraticCurveTo(len * 0.55, -h * 0.42, len * 0.96, 0);
    ctx.quadraticCurveTo(len * 0.55, h * 0.42, -10, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    return;
  }

  // Tapered crescent blade brush polygon
  const segs = 14;
  const outerPts: Array<{ x: number; y: number }> = [];
  const innerPts: Array<{ x: number; y: number }> = [];

  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const ang = arc.startAngle + (arc.endAngle - arc.startAngle) * u;
    // Taper to crisp needle tips at both ends, bold widest center
    const thickness = Math.sin(u * Math.PI) * arc.width * t;
    const rOut = arc.radius + thickness * 0.55;
    const rIn = arc.radius - thickness * 0.95;
    outerPts.push({ x: Math.cos(ang) * rOut, y: Math.sin(ang) * rOut });
    innerPts.push({ x: Math.cos(ang) * rIn, y: Math.sin(ang) * rIn });
  }

  // Main elemental ink body
  ctx.fillStyle = arc.color;
  ctx.beginPath();
  ctx.moveTo(outerPts[0].x, outerPts[0].y);
  for (let i = 1; i < outerPts.length; i++) ctx.lineTo(outerPts[i].x, outerPts[i].y);
  for (let i = innerPts.length - 1; i >= 0; i--) ctx.lineTo(innerPts[i].x, innerPts[i].y);
  ctx.closePath();
  ctx.fill();

  // Sharp bright inner white blade flash
  const dir = arc.endAngle >= arc.startAngle ? 1 : -1;
  ctx.strokeStyle = arc.coreColor;
  ctx.lineWidth = Math.max(1.8, arc.width * t * 0.28);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 0, arc.radius + 1, arc.startAngle + 0.08 * dir, arc.endAngle - 0.08 * dir, dir < 0);
  ctx.stroke();

  ctx.restore();
}

function drawEnemy(
  ctx: CanvasRenderingContext2D,
  e: EnemyState,
  accent: string,
  isManga: boolean,
  time: number,
) {
  if (e.aiState === 'dead') {
    const fade = Math.max(0, e.deadTimer / 0.5);
    ctx.save();
    ctx.globalAlpha = fade;
    drawArticulatedEnemy(ctx, e, accent, isManga, time);
    ctx.restore();
    return;
  }

  // Boss shadow clone for twin_dancer / mirage_self
  if (e.cloneActive && e.cloneX !== undefined && e.cloneY !== undefined) {
    ctx.save();
    ctx.globalAlpha = 0.42;
    drawArticulatedEnemy(ctx, { ...e, x: e.cloneX, y: e.cloneY, facing: e.facing === 1 ? -1 : 1 }, '#c06bff', isManga, time);
    ctx.restore();
  }

  // Golden Elite / Enraged aura
  if (e.isElite || e.enraged) {
    ctx.save();
    ctx.strokeStyle = e.enraged ? '#ff2c3f' : '#f2c14e';
    ctx.lineWidth = 2.4;
    ctx.globalAlpha = 0.4 + Math.sin(time * 9) * 0.2;
    ctx.beginPath();
    ctx.ellipse(e.x, e.y - e.h * 0.52, e.w * 0.72, e.h * 0.6, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Drummer buff aura
  if (e.buffedTimer > 0) {
    ctx.save();
    ctx.strokeStyle = '#ff9f43';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(e.x, e.y - e.h * 0.45, e.w * 0.68, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  drawArticulatedEnemy(ctx, e, accent, isManga, time);

  // Crisp telegraph glint
  if (e.telegraph !== 'none' && e.aiState === 'windup') {
    const progress = e.telegraphDuration > 0 ? Math.min(1, e.telegraphElapsed / e.telegraphDuration) : 0.5;
    const gx = e.x + e.facing * (e.w * 0.46);
    const gy = e.y - e.h * 0.78;
    const isUnblockable = e.telegraph === 'unblockable';
    const color = isUnblockable ? '#ff1f38' : '#fff7d6';
    const r = (1 - progress * 0.35) * (isUnblockable ? 25 : 20);

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = isUnblockable ? 3.8 : 2.8;
    ctx.globalAlpha = 0.92;
    ctx.beginPath();
    ctx.arc(gx, gy, r + 10 * (1 - progress), 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(gx, gy - r);
    ctx.lineTo(gx + 5, gy - 5);
    ctx.lineTo(gx + r, gy);
    ctx.lineTo(gx + 5, gy + 5);
    ctx.lineTo(gx, gy + r);
    ctx.lineTo(gx - 5, gy + 5);
    ctx.lineTo(gx - r, gy);
    ctx.lineTo(gx - 5, gy - 5);
    ctx.closePath();
    ctx.fill();

    ctx.font = '900 13px "Cairo", "Tajawal", sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeStyle = 'rgba(0,0,0,0.92)';
    ctx.lineWidth = 3.5;
    const label = isUnblockable ? 'تفادَ!' : 'صدّ!';
    ctx.strokeText(label, e.x, e.y - e.h - 28);
    ctx.fillStyle = isUnblockable ? '#ff4657' : '#ffe88a';
    ctx.fillText(label, e.x, e.y - e.h - 28);
    ctx.restore();
  }

  // Posture-broken Execution Marker
  if (e.aiState === 'stunned') {
    const pulse = 1 + Math.sin(time * 16) * 0.14;
    ctx.save();
    ctx.translate(e.x, e.y - e.h * 0.56);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = '#ff1f38';
    ctx.strokeStyle = '#ffd85e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.font = '900 14px "Cairo", "Tajawal", sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 4;
    ctx.strokeText('إعدام!', e.x, e.y - e.h - 24);
    ctx.fillStyle = '#ffd85e';
    ctx.fillText('إعدام!', e.x, e.y - e.h - 24);
    ctx.restore();
  }

  // Burn flame wisp
  if (e.burnTimer > 0) {
    ctx.fillStyle = '#ff7226';
    ctx.beginPath();
    ctx.arc(e.x - 10, e.y - e.h * 0.4 + Math.sin(time * 18) * 6, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Regular Enemy HP + Posture bar
  if (e.kind !== 'boss') {
    const bw = Math.max(44, e.w);
    const bx = e.x - bw / 2;
    const by = e.y - e.h - 18;
    ctx.fillStyle = 'rgba(0,0,0,0.78)';
    ctx.fillRect(bx - 1, by - 1, bw + 2, 10);
    ctx.fillStyle = e.isElite ? '#f2c14e' : '#e23b49';
    ctx.fillRect(bx, by, bw * Math.max(0, e.hp / e.maxHp), 5);
    ctx.fillStyle = e.aiState === 'stunned' ? '#ff2c3f' : '#f5cf6e';
    ctx.fillRect(bx, by + 6, bw * Math.min(1, e.posture / e.maxPosture), 2.5);
  }
}

function renderImpactFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  flashColor: string,
  player: PlayerState,
  camX: number,
  scale: number,
  virtualW: number,
  _virtualH: number,
  groundOffsetY: number,
) {
  ctx.fillStyle = flashColor === '#000' ? '#050505' : '#f7f4eb';
  ctx.fillRect(0, 0, w, h);

  const px = (player.x - camX + virtualW / 2) * scale;
  const py = (player.y + groundOffsetY - 48) * scale;

  ctx.strokeStyle = flashColor === '#000' ? '#f7f4eb' : '#0b0b0b';
  ctx.lineCap = 'round';
  for (let i = 0; i < 40; i++) {
    const angle = (i / 40) * Math.PI * 2 + (i % 3) * 0.04;
    const r0 = 70 + (i % 5) * 28;
    const r1 = Math.max(w, h) * 1.15;
    ctx.lineWidth = i % 4 === 0 ? 5.5 : 2.2;
    ctx.beginPath();
    ctx.moveTo(px + Math.cos(angle) * r0, py + Math.sin(angle) * r0);
    ctx.lineTo(px + Math.cos(angle) * r1, py + Math.sin(angle) * r1);
    ctx.stroke();
  }

  ctx.strokeStyle = flashColor === '#000' ? '#f2c14e' : '#e02435';
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.moveTo(px - w * 0.7, py + h * 0.14);
  ctx.lineTo(px + w * 0.7, py - h * 0.14);
  ctx.stroke();
}

function drawMountainRange(
  ctx: CanvasRenderingContext2D,
  w: number,
  groundY: number,
  offset: number,
  height: number,
  peaks: number,
  color: string,
  seed: number,
) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-100, groundY + 120);
  const seg = (w + 260) / (peaks * 2);
  for (let i = -2; i <= peaks * 2 + 2; i++) {
    const x = i * seg - ((offset % (seg * 2)) + seg * 2) % (seg * 2);
    const wave = Math.sin(i * 1.7 + seed) * 0.35 + Math.cos(i * 0.8 + seed * 2) * 0.25;
    const y = groundY - height * (0.45 + Math.abs(wave));
    ctx.lineTo(x, y);
  }
  ctx.lineTo(w + 180, groundY + 120);
  ctx.closePath();
  ctx.fill();
}

function drawDistantPagoda(
  ctx: CanvasRenderingContext2D,
  x: number,
  groundY: number,
  s: number,
  color: string,
) {
  ctx.save();
  ctx.translate(x, groundY);
  ctx.scale(s, s);
  ctx.fillStyle = color;
  ctx.fillRect(-16, -150, 32, 150);
  for (let tier = 0; tier < 3; tier++) {
    const y = -50 - tier * 42;
    const rw = 44 - tier * 6;
    ctx.beginPath();
    ctx.moveTo(-rw, y);
    ctx.quadraticCurveTo(0, y - 18, rw, y);
    ctx.quadraticCurveTo(0, y - 4, -rw, y);
    ctx.closePath();
    ctx.fill();
  }
  // Spire
  ctx.fillRect(-2, -196, 4, 48);
  ctx.restore();
}

function drawLandmark(
  ctx: CanvasRenderingContext2D,
  station: StationDef,
  ascension: AscensionDef,
  time: number,
  isManga: boolean,
  accent: string,
) {
  const structColor = isManga ? '#0a0a0a' : station.palette.structure;
  const trimColor = isManga ? '#f2c14e' : accent;

  if (station.landmark === 'torii') {
    const gatePositions = [320, 740, 1160];
    gatePositions.forEach((gx, idx) => {
      const h = idx === 1 ? 250 : 185;
      const w = idx === 1 ? 210 : 145;
      ctx.fillStyle = idx === 1 && !isManga ? '#2b0e12' : structColor;
      ctx.fillRect(gx - w / 2, GROUND_Y - h, 18, h);
      ctx.fillRect(gx + w / 2 - 18, GROUND_Y - h, 18, h);
      ctx.fillRect(gx - w / 2 - 22, GROUND_Y - h + 38, w + 44, 14);
      // Curved upturned kasagi beam
      ctx.fillStyle = idx === 1 ? trimColor : structColor;
      ctx.beginPath();
      ctx.moveTo(gx - w / 2 - 42, GROUND_Y - h - 12);
      ctx.quadraticCurveTo(gx, GROUND_Y - h + 6, gx + w / 2 + 42, GROUND_Y - h - 12);
      ctx.lineTo(gx + w / 2 + 36, GROUND_Y - h + 8);
      ctx.quadraticCurveTo(gx, GROUND_Y - h + 18, gx - w / 2 - 36, GROUND_Y - h + 8);
      ctx.closePath();
      ctx.fill();
    });
  } else if (station.landmark === 'bridge') {
    ctx.fillStyle = structColor;
    ctx.fillRect(0, GROUND_Y - 56, WORLD_WIDTH, 10);
    for (let x = 80; x < WORLD_WIDTH; x += 120) {
      ctx.fillRect(x - 7, GROUND_Y - 72, 14, 72);
      ctx.fillStyle = trimColor;
      ctx.fillRect(x - 9, GROUND_Y - 76, 18, 6);
      ctx.fillStyle = structColor;
    }
  } else if (station.landmark === 'pillars') {
    const xs = [200, 480, 740, 1000, 1280];
    xs.forEach((px, i) => {
      const h = i === 2 ? 240 : 160 + (i % 2) * 52;
      ctx.fillStyle = structColor;
      ctx.fillRect(px - 22, GROUND_Y - h, 44, h);
      ctx.beginPath();
      ctx.moveTo(px - 22, GROUND_Y - h);
      ctx.lineTo(px - 6, GROUND_Y - h - 22);
      ctx.lineTo(px + 12, GROUND_Y - h - 8);
      ctx.lineTo(px + 22, GROUND_Y - h - 26);
      ctx.lineTo(px + 22, GROUND_Y - h);
      ctx.closePath();
      ctx.fill();
      if (i % 2 === 0 || ascension.level >= 2) {
        ctx.fillStyle = trimColor;
        ctx.globalAlpha = 0.28 + Math.sin(time * 2 + i) * 0.1;
        ctx.fillRect(px - 4, GROUND_Y - h + 30, 8, h - 50);
        ctx.globalAlpha = 1;
      }
    });
  } else if (station.landmark === 'mirror') {
    [280, 740, 1200].forEach((gx, i) => {
      const h = i === 1 ? 265 : 200;
      ctx.strokeStyle = isManga ? '#f2c14e' : '#7bc3f0';
      ctx.lineWidth = 3;
      ctx.globalAlpha = 0.3;
      ctx.strokeRect(gx - 58, GROUND_Y - h, 116, h);
      ctx.globalAlpha = 1;
      ctx.fillStyle = structColor;
      ctx.fillRect(gx - 68, GROUND_Y - h, 14, h);
      ctx.fillRect(gx + 54, GROUND_Y - h, 14, h);
      ctx.fillRect(gx - 82, GROUND_Y - h - 8, 164, 14);
    });
  } else if (station.landmark === 'throne') {
    ctx.fillStyle = structColor;
    ctx.fillRect(600, GROUND_Y - 12, 280, 12);
    ctx.fillRect(640, GROUND_Y - 24, 200, 12);
    [520, 960].forEach((sx) => {
      ctx.beginPath();
      ctx.moveTo(sx - 28, GROUND_Y);
      ctx.lineTo(sx, GROUND_Y - 270);
      ctx.lineTo(sx + 28, GROUND_Y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = trimColor;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.42;
      ctx.stroke();
      ctx.globalAlpha = 1;
    });
  }
}

function drawLanterns(
  ctx: CanvasRenderingContext2D,
  station: StationDef,
  ascension: AscensionDef,
  time: number,
  isManga: boolean,
) {
  const count = station.landmark === 'bridge' ? 10 : 5;
  const glowColor = isManga
    ? 'rgba(242, 193, 78, 0.5)'
    : ascension.level === 2
      ? 'rgba(255, 50, 62, 0.58)'
      : 'rgba(255, 198, 108, 0.48)';
  const coreColor = isManga ? '#f2c14e' : ascension.level === 2 ? '#ff4d5a' : '#ffcf7d';

  for (let i = 0; i < count; i++) {
    const x = 130 + (i / (count - 1)) * (WORLD_WIDTH - 260);
    const sway = Math.sin(time * 1.4 + i * 1.1) * 4;
    const baseY = station.landmark === 'bridge' ? GROUND_Y - 104 : 262 + (i % 2) * 30;

    ctx.strokeStyle = 'rgba(20,20,20,0.6)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x, baseY - 140);
    ctx.lineTo(x + sway, baseY);
    ctx.stroke();

    const lg = ctx.createRadialGradient(x + sway, baseY + 10, 2, x + sway, baseY + 10, 44);
    lg.addColorStop(0, glowColor);
    lg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.arc(x + sway, baseY + 10, 44, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = coreColor;
    ctx.beginPath();
    ctx.ellipse(x + sway, baseY + 10, 7, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#090909';
    ctx.fillRect(x + sway - 6, baseY - 2, 12, 3);
    ctx.fillRect(x + sway - 6, baseY + 20, 12, 3);
  }
}

function drawArenaBoundary(ctx: CanvasRenderingContext2D, x: number, groundY: number, accent: string, dark: string) {
  ctx.fillStyle = dark;
  ctx.fillRect(x - 10, groundY - 140, 20, 140);
  ctx.fillStyle = accent;
  ctx.globalAlpha = 0.7;
  ctx.fillRect(x - 13, groundY - 146, 26, 8);
  ctx.globalAlpha = 1;
}

function drawGround(
  ctx: CanvasRenderingContext2D,
  station: StationDef,
  ascension: AscensionDef,
  isManga: boolean,
  accent: string,
) {
  const pal = station.palette;
  ctx.fillStyle = isManga ? '#0f0f0f' : pal.groundBody;
  ctx.fillRect(-200, GROUND_Y, WORLD_WIDTH + 400, 260);

  const gTop = ctx.createLinearGradient(0, GROUND_Y, 0, GROUND_Y + 34);
  gTop.addColorStop(0, isManga ? '#2e2e2e' : pal.groundTop);
  gTop.addColorStop(1, isManga ? '#0f0f0f' : pal.groundBody);
  ctx.fillStyle = gTop;
  ctx.fillRect(-200, GROUND_Y, WORLD_WIDTH + 400, 34);

  // Subtle wet specular sheen edge along the walkway
  ctx.fillStyle = isManga ? '#f2c14e' : (ascension.level === 2 ? accent : pal.groundEdge);
  ctx.globalAlpha = isManga ? 0.65 : 0.78;
  ctx.fillRect(-200, GROUND_Y, WORLD_WIDTH + 400, 3);
  ctx.globalAlpha = 1;

  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 2;
  for (let x = 0; x < WORLD_WIDTH; x += 92) {
    ctx.beginPath();
    ctx.moveTo(x, GROUND_Y);
    ctx.lineTo(x - 14, GROUND_Y + 34);
    ctx.stroke();
  }
}

function drawFallingSword(ctx: CanvasRenderingContext2D, sw: FallingSword, time: number) {
  ctx.save();
  if (!sw.falling) {
    const p = 1 - sw.warnTimer / sw.warnDuration;
    ctx.fillStyle = sw.color;
    ctx.globalAlpha = 0.14 + p * 0.34;
    ctx.fillRect(sw.x - 16 * (1 - p * 0.4), 0, 32 * (1 - p * 0.4), sw.targetY);

    ctx.strokeStyle = sw.color;
    ctx.lineWidth = 2 + p * 2;
    ctx.globalAlpha = 0.65;
    ctx.beginPath();
    ctx.moveTo(sw.x, 0);
    ctx.lineTo(sw.x, sw.targetY);
    ctx.stroke();

    ctx.globalAlpha = 0.95;
    ctx.translate(sw.x, 120 + Math.sin(time * 12 + sw.id) * 6);
    drawBladeGraphic(ctx, sw.color);
  } else {
    ctx.translate(sw.x, sw.y);
    drawBladeGraphic(ctx, sw.color);
  }
  ctx.restore();
}

function drawBladeGraphic(ctx: CanvasRenderingContext2D, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(-5, -48, 10, 86);
  ctx.fillStyle = '#fff';
  ctx.fillRect(-2, -46, 4, 82);
  ctx.fillStyle = '#f2c14e';
  ctx.fillRect(-14, -46, 28, 6);
  ctx.beginPath();
  ctx.moveTo(-5, 38);
  ctx.lineTo(0, 56);
  ctx.lineTo(5, 38);
  ctx.closePath();
  ctx.fill();
}

function drawProjectile(ctx: CanvasRenderingContext2D, p: Projectile) {
  ctx.save();
  ctx.translate(p.x, p.y);
  const angle = Math.atan2(p.vy, p.vx);
  ctx.rotate(angle);

  if (p.kind === 'shockwave') {
    ctx.rotate(-angle);
    const dir = p.vx >= 0 ? 1 : -1;
    ctx.scale(dir, 1);
    ctx.fillStyle = p.color;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.moveTo(-26, 8);
    ctx.lineTo(-4, -p.radius * 2.5);
    ctx.lineTo(22, 8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.stroke();
  } else if (p.kind === 'wave' || p.kind === 'flame') {
    ctx.strokeStyle = p.color;
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(-8, 0, p.radius * 1.45, -0.9, 0.9);
    ctx.stroke();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(-8, 0, p.radius * 1.4, -0.7, 0.7);
    ctx.stroke();
  } else if (p.kind === 'arrow') {
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-18, 0);
    ctx.lineTo(12, 0);
    ctx.stroke();
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.moveTo(16, 0);
    ctx.lineTo(7, -4);
    ctx.lineTo(7, 4);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(0, 0, p.radius * 0.45, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawWeather(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  station: StationDef,
  ascension: AscensionDef,
  drops: WeatherDrop[],
  isManga: boolean,
  time: number,
) {
  ctx.save();
  const type = ascension.stormLightning ? 'rain' : station.weather;
  const color = isManga ? 'rgba(242,193,78,0.6)' : station.palette.weatherColor;
  ctx.fillStyle = color;
  ctx.strokeStyle = color;

  for (const d of drops) {
    const x = ((d.x % w) + w) % w;
    const y = ((d.y % h) + h) % h;
    ctx.globalAlpha = d.alpha;
    if (type === 'rain') {
      ctx.lineWidth = ascension.stormLightning ? 1.8 : 1.1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + d.vx * 0.04, y + d.size * 6);
      ctx.stroke();
    } else if (type === 'petals') {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(time * 2 + d.phase);
      ctx.beginPath();
      ctx.ellipse(0, 0, d.size * 1.4, d.size * 0.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(x, y, d.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}
