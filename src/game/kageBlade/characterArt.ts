import type { EnemyState, PlayerState } from './types';

// Helper for smooth easing curves
export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function easeOutCubic(t: number): number {
  const k = 1 - clamp01(t);
  return 1 - k * k * k;
}

export function easeInOutQuad(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

// Compute 2-bone IK knee/elbow position (always bends naturally)
function solveTwoBoneIK(
  hipX: number,
  hipY: number,
  footX: number,
  footY: number,
  len1: number,
  len2: number,
  bendDir: 1 | -1,
): { jx: number; jy: number } {
  const dx = footX - hipX;
  const dy = footY - hipY;
  const dist = Math.max(0.001, Math.min(len1 + len2 - 0.5, Math.hypot(dx, dy)));
  const baseAng = Math.atan2(dy, dx);
  const cosA = Math.max(-1, Math.min(1, (len1 * len1 + dist * dist - len2 * len2) / (2 * len1 * dist)));
  const ang = baseAng + bendDir * Math.acos(cosA);
  return {
    jx: hipX + Math.cos(ang) * len1,
    jy: hipY + Math.sin(ang) * len1,
  };
}

// Draw a tapered brush-painted limb segment
function drawLimb(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  w1: number,
  w2: number,
  color: string,
) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1 + nx * w1 * 0.5, y1 + ny * w1 * 0.5);
  ctx.lineTo(x2 + nx * w2 * 0.5, y2 + ny * w2 * 0.5);
  ctx.lineTo(x2 - nx * w2 * 0.5, y2 - ny * w2 * 0.5);
  ctx.lineTo(x1 - nx * w1 * 0.5, y1 - ny * w1 * 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x1, y1, w1 * 0.5, 0, Math.PI * 2);
  ctx.arc(x2, y2, w2 * 0.5, 0, Math.PI * 2);
  ctx.fill();
}

// Draw curved Japanese katana / odachi with wrapped hilt, ornate tsuba, gleaming fuller, and curved tip
export function drawKatana(
  ctx: CanvasRenderingContext2D,
  length: number,
  curve: number,
  glowColor: string,
  bladeColor = '#eef4fa',
  glowAlpha = 0.45,
  hiltLen = 19,
  thick = 4.2,
  isHeavy = false,
) {
  // Wrapped Tsuka hilt
  ctx.strokeStyle = '#151218';
  ctx.lineWidth = isHeavy ? 6 : 4.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-hiltLen, 0);
  ctx.lineTo(0, 0);
  ctx.stroke();

  // Diamond tsuka-ito wrapping accents
  ctx.strokeStyle = glowColor;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 1.6;
  for (let i = -hiltLen + 3; i < -2; i += 4.5) {
    ctx.beginPath();
    ctx.moveTo(i, -2);
    ctx.lineTo(i + 2, 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Tsuba ornate guard
  ctx.fillStyle = '#d9b15f';
  ctx.fillRect(-1.5, isHeavy ? -9 : -6.5, 3.6, isHeavy ? 18 : 13);

  // Outer elemental aura along the curved blade
  if (glowAlpha > 0.02) {
    ctx.save();
    ctx.globalAlpha = glowAlpha;
    ctx.strokeStyle = glowColor;
    ctx.lineWidth = thick * 2.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(1, 0);
    ctx.quadraticCurveTo(length * 0.52, -curve, length, -curve * 0.65);
    ctx.stroke();
    ctx.restore();
  }

  // Tapered curved steel blade polygon
  ctx.fillStyle = bladeColor;
  ctx.beginPath();
  ctx.moveTo(1.5, -thick * 0.55);
  ctx.quadraticCurveTo(length * 0.55, -curve - thick * 0.48, length, -curve * 0.65);
  ctx.quadraticCurveTo(length * 0.52, -curve + thick * 0.42, 1.5, thick * 0.55);
  ctx.closePath();
  ctx.fill();

  // Sharp white hamon edge highlight
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(2, -thick * 0.42);
  ctx.quadraticCurveTo(length * 0.55, -curve - thick * 0.35, length - 2, -curve * 0.62);
  ctx.stroke();
}

function drawCurvedPolearm(
  ctx: CanvasRenderingContext2D,
  shaftLen: number,
  bladeLen: number,
  accent: string,
  empowered: boolean,
) {
  // Shaft
  ctx.strokeStyle = '#241a1d';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-shaftLen * 0.42, 0);
  ctx.lineTo(shaftLen * 0.58, 0);
  ctx.stroke();

  // Gold collar rings
  ctx.fillStyle = '#d9b15f';
  ctx.fillRect(shaftLen * 0.54, -4, 6, 8);
  ctx.fillRect(-shaftLen * 0.42, -3.5, 5, 7);

  // Naginata curved blade head
  ctx.save();
  ctx.translate(shaftLen * 0.58, 0);
  drawKatana(ctx, bladeLen, 8, empowered ? '#ff3a4d' : accent, '#eef3f8', empowered ? 0.72 : 0.3, 4, 7.2, true);
  ctx.restore();
}

function drawWarHammer(
  ctx: CanvasRenderingContext2D,
  shaftLen: number,
  empowered: boolean,
) {
  ctx.strokeStyle = '#211b1d';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-26, 0);
  ctx.lineTo(shaftLen, 0);
  ctx.stroke();

  // Massive iron Kanabo/War hammer head
  ctx.fillStyle = '#232229';
  ctx.fillRect(shaftLen - 16, -24, 34, 48);
  ctx.strokeStyle = empowered ? '#ff5a2c' : '#8a929e';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(shaftLen - 16, -24, 34, 48);

  // Glowing molten fissure lines when Phase 2+
  if (empowered) {
    ctx.strokeStyle = '#ff9234';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(shaftLen - 10, -14);
    ctx.lineTo(shaftLen + 12, -2);
    ctx.lineTo(shaftLen - 8, 12);
    ctx.stroke();
  }
}

interface SamuraiPose {
  hipY: number;
  torsoLean: number; // radians forward
  headTilt: number;
  frontFootX: number;
  frontFootY: number;
  backFootX: number;
  backFootY: number;
  handX: number;
  handY: number;
  offHandX: number;
  offHandY: number;
  bladeAngle: number;
  coatFlare: number;
}

function computePlayerPose(p: PlayerState, time: number): SamuraiPose {
  const prog = p.actionDuration > 0 ? clamp01(1 - p.actionTimer / p.actionDuration) : 0;

  // Base breathing combat stance (gedan-no-kamae)
  const breath = Math.sin(time * 3.8);
  let pose: SamuraiPose = {
    hipY: -40 + breath * 1.6,
    torsoLean: 0.16 + breath * 0.025,
    headTilt: -0.1,
    frontFootX: 16,
    frontFootY: 0,
    backFootX: -16,
    backFootY: 0,
    handX: 12,
    handY: -52 + breath * 1.6,
    offHandX: -10,
    offHandY: -48 + breath * 1.4,
    bladeAngle: 0.42, // Low diagonal poised katana!
    coatFlare: -0.25 + Math.sin(time * 4.5) * 0.12,
  };

  if (p.action === 'run') {
    const t = p.animTime * 16;
    const s = Math.sin(t);
    const c = Math.cos(t);
    // Aggressive forward anime/samurai sprint with trailing blade!
    pose = {
      hipY: -38 + Math.abs(s) * -4.5,
      torsoLean: 0.48 + s * 0.05,
      headTilt: -0.32,
      frontFootX: s * 28,
      frontFootY: Math.min(0, -c * 15),
      backFootX: -s * 28,
      backFootY: Math.min(0, c * 15),
      handX: -12,
      handY: -50 + s * 3,
      offHandX: 14,
      offHandY: -54 - s * 4,
      bladeAngle: -2.82 + Math.sin(t * 0.5) * 0.06, // Trailing flat behind body!
      coatFlare: -0.95 + Math.sin(t * 2) * 0.16,
    };
  } else if (p.action === 'jump') {
    pose = {
      hipY: -46,
      torsoLean: 0.24,
      headTilt: -0.2,
      frontFootX: 18,
      frontFootY: -12,
      backFootX: -18,
      backFootY: -4,
      handX: -4,
      handY: -62,
      offHandX: 16,
      offHandY: -60,
      bladeAngle: -2.2,
      coatFlare: -0.5,
    };
  } else if (p.action === 'fall') {
    pose = {
      hipY: -42,
      torsoLean: 0.34,
      headTilt: 0.1,
      frontFootX: 14,
      frontFootY: -2,
      backFootX: -20,
      backFootY: -10,
      handX: 16,
      handY: -54,
      offHandX: -14,
      offHandY: -62,
      bladeAngle: -0.75,
      coatFlare: -1.15,
    };
  } else if (p.action === 'attack1') {
    // 3-phase: Anticipation (0..0.28) -> Explosive Downward Cut (0.28..0.52) -> Follow-through (0.52..1)
    if (prog < 0.28) {
      const k = easeOutCubic(prog / 0.28);
      pose = {
        hipY: lerp(-40, -35, k),
        torsoLean: lerp(0.16, -0.28, k),
        headTilt: 0.12,
        frontFootX: 18,
        frontFootY: 0,
        backFootX: -18,
        backFootY: 0,
        handX: lerp(12, -16, k),
        handY: lerp(-52, -88, k),
        offHandX: -12,
        offHandY: -78,
        bladeAngle: lerp(0.42, -2.15, k),
        coatFlare: -0.1,
      };
    } else if (prog < 0.56) {
      const k = easeOutCubic((prog - 0.28) / 0.28);
      pose = {
        hipY: lerp(-35, -34, k),
        torsoLean: lerp(-0.28, 0.56, k),
        headTilt: -0.25,
        frontFootX: lerp(18, 28, k),
        frontFootY: 0,
        backFootX: -24,
        backFootY: 0,
        handX: lerp(-16, 30, k),
        handY: lerp(-88, -32, k),
        offHandX: -18,
        offHandY: -54,
        bladeAngle: lerp(-2.15, 0.88, k),
        coatFlare: -0.95,
      };
    } else {
      const k = easeInOutQuad((prog - 0.56) / 0.44);
      pose = {
        hipY: lerp(-34, -40, k),
        torsoLean: lerp(0.56, 0.22, k),
        headTilt: -0.1,
        frontFootX: lerp(28, 18, k),
        frontFootY: 0,
        backFootX: lerp(-24, -18, k),
        backFootY: 0,
        handX: lerp(30, 16, k),
        handY: lerp(-32, -48, k),
        offHandX: lerp(-18, -8, k),
        offHandY: lerp(-54, -48, k),
        bladeAngle: lerp(0.88, 0.45, k),
        coatFlare: lerp(-0.95, -0.35, k),
      };
    }
  } else if (p.action === 'attack2') {
    // Low crouch -> Whipping rising upward slash!
    if (prog < 0.26) {
      const k = easeOutCubic(prog / 0.26);
      pose = {
        hipY: -33,
        torsoLean: lerp(0.2, 0.48, k),
        headTilt: -0.18,
        frontFootX: 20,
        frontFootY: 0,
        backFootX: -22,
        backFootY: 0,
        handX: lerp(16, -20, k),
        handY: lerp(-46, -26, k),
        offHandX: -10,
        offHandY: -38,
        bladeAngle: lerp(0.5, 2.5, k),
        coatFlare: -0.6,
      };
    } else {
      const k = easeOutCubic((prog - 0.26) / 0.74);
      pose = {
        hipY: lerp(-33, -44, k * 0.6),
        torsoLean: lerp(0.48, -0.22, Math.min(1, k * 1.4)),
        headTilt: -0.05,
        frontFootX: 24,
        frontFootY: 0,
        backFootX: -20,
        backFootY: 0,
        handX: lerp(-20, 26, Math.min(1, k * 1.6)),
        handY: lerp(-26, -84, Math.min(1, k * 1.6)),
        offHandX: -14,
        offHandY: -46,
        bladeAngle: lerp(2.5, -1.05, Math.min(1, k * 1.7)),
        coatFlare: -0.85,
      };
    }
  } else if (p.action === 'attack3' || p.action === 'charge_slash' || p.action === 'execution') {
    // Explosive full-body Iaido lunge cleave!
    if (prog < 0.22) {
      const k = easeOutCubic(prog / 0.22);
      pose = {
        hipY: -30,
        torsoLean: 0.56,
        headTilt: -0.35,
        frontFootX: 20,
        frontFootY: 0,
        backFootX: -26,
        backFootY: 0,
        handX: lerp(0, -18, k),
        handY: -36,
        offHandX: -2,
        offHandY: -36,
        bladeAngle: Math.PI, // Sheathed tight at hip!
        coatFlare: -0.45,
      };
    } else {
      const k = easeOutCubic((prog - 0.22) / 0.35);
      pose = {
        hipY: -32,
        torsoLean: 0.66,
        headTilt: -0.42,
        frontFootX: 34,
        frontFootY: 0,
        backFootX: -30,
        backFootY: 0,
        handX: lerp(-18, 34, k),
        handY: -46,
        offHandX: -24,
        offHandY: -42,
        bladeAngle: lerp(Math.PI, 0.08, k),
        coatFlare: -1.25,
      };
    }
  } else if (p.action === 'parry') {
    // High braced diagonal guard
    pose = {
      hipY: -35,
      torsoLean: -0.08,
      headTilt: 0.04,
      frontFootX: 20,
      frontFootY: 0,
      backFootX: -22,
      backFootY: 0,
      handX: 18,
      handY: -56,
      offHandX: 12,
      offHandY: -62,
      bladeAngle: -1.18,
      coatFlare: -0.45,
    };
  } else if (p.action === 'parry_success') {
    pose = {
      hipY: -33,
      torsoLean: -0.26,
      headTilt: 0.14,
      frontFootX: 24,
      frontFootY: 0,
      backFootX: -26,
      backFootY: 0,
      handX: 28,
      handY: -68,
      offHandX: -22,
      offHandY: -58,
      bladeAngle: -1.52,
      coatFlare: -1.1,
    };
  } else if (p.action === 'dash') {
    pose = {
      hipY: -32,
      torsoLean: 0.88,
      headTilt: -0.58,
      frontFootX: 26,
      frontFootY: -4,
      backFootX: -36,
      backFootY: -10,
      handX: -22,
      handY: -44,
      offHandX: 12,
      offHandY: -42,
      bladeAngle: -3.05,
      coatFlare: -1.45,
    };
  } else if (p.action === 'hurt') {
    pose = {
      hipY: -35,
      torsoLean: -0.46,
      headTilt: -0.25,
      frontFootX: 12,
      frontFootY: 0,
      backFootX: -20,
      backFootY: 0,
      handX: -6,
      handY: -44,
      offHandX: 14,
      offHandY: -58,
      bladeAngle: 1.4,
      coatFlare: 0.35,
    };
  } else if (p.action === 'ougi') {
    pose = {
      hipY: -32,
      torsoLean: 0.35,
      headTilt: -0.2,
      frontFootX: 28,
      frontFootY: 0,
      backFootX: -26,
      backFootY: 0,
      handX: 30,
      handY: -66,
      offHandX: -24,
      offHandY: -62,
      bladeAngle: -0.35,
      coatFlare: -1.35,
    };
  }

  return pose;
}

export function drawHeroSamurai(
  ctx: CanvasRenderingContext2D,
  p: PlayerState,
  schoolColor: string,
  isManga: boolean,
  isReflection: boolean,
  time: number,
) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(p.facing * p.squashX, p.squashY);

  // Ground ambient contact shadow
  if (!isReflection) {
    const airRatio = Math.max(0.35, 1 - Math.abs(p.y - 500) / 280);
    ctx.fillStyle = 'rgba(0,0,0,0.52)';
    ctx.beginPath();
    ctx.ellipse(0, 3, 28 * airRatio, 6.5 * airRatio, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const pose = computePlayerPose(p, time);
  const scale = 1.24; // Bold heroic warrior proportion!
  ctx.scale(scale, scale);

  const inkDark = p.hurtFlash > 0 ? '#ffffff' : '#0b0c10';
  const clothDark = p.hurtFlash > 0 ? '#ffe6e6' : (isManga ? '#121212' : '#181a24');
  const trim = p.chargeTime >= 0.48 || p.focus >= 100 ? '#ffe280' : schoolColor;

  const hipX = 0;
  const hipY = pose.hipY;

  // Back leg (IK)
  const backKnee = solveTwoBoneIK(hipX - 3, hipY, pose.backFootX, pose.backFootY, 22, 22, 1);
  drawLimb(ctx, hipX - 3, hipY, backKnee.jx, backKnee.jy, 11, 9, inkDark);
  drawLimb(ctx, backKnee.jx, backKnee.jy, pose.backFootX, pose.backFootY, 9, 6, '#141418');
  // White samurai ankle wrap (kyahan)
  ctx.strokeStyle = 'rgba(235,230,220,0.65)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(lerp(backKnee.jx, pose.backFootX, 0.55), lerp(backKnee.jy, pose.backFootY, 0.55));
  ctx.lineTo(lerp(backKnee.jx, pose.backFootX, 0.85), lerp(backKnee.jy, pose.backFootY, 0.85));
  ctx.stroke();

  // Flowing Haori Coat back tail (dynamic flare!)
  ctx.fillStyle = clothDark;
  ctx.beginPath();
  ctx.moveTo(hipX - 6, hipY - 18);
  const coatLen = 42;
  const fx = hipX - 18 + Math.sin(pose.coatFlare) * coatLen * 0.65;
  const fy = hipY + 26 + pose.coatFlare * 10;
  ctx.quadraticCurveTo(hipX - 24, hipY + 6, fx, fy);
  ctx.lineTo(fx + 22, fy - 4);
  ctx.quadraticCurveTo(hipX + 2, hipY + 12, hipX + 6, hipY - 10);
  ctx.closePath();
  ctx.fill();
  // Coat trim stripe
  ctx.strokeStyle = trim;
  ctx.globalAlpha = 0.7;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(fx + 2, fy - 1);
  ctx.lineTo(fx + 20, fy - 5);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Front leg (IK)
  const frontKnee = solveTwoBoneIK(hipX + 3, hipY, pose.frontFootX, pose.frontFootY, 22, 22, 1);
  drawLimb(ctx, hipX + 3, hipY, frontKnee.jx, frontKnee.jy, 12, 9.5, '#090a0d');
  drawLimb(ctx, frontKnee.jx, frontKnee.jy, pose.frontFootX, pose.frontFootY, 9.5, 6.2, '#101014');

  // Torso (rotated around hip)
  ctx.save();
  ctx.translate(hipX, hipY);
  ctx.rotate(pose.torsoLean);

  // Back arm
  const backShX = -4;
  const backShY = -28;
  drawLimb(ctx, backShX, backShY, pose.offHandX, pose.offHandY - hipY, 8.5, 6, inkDark);

  // Layered chest torso + haori kimono cross
  ctx.fillStyle = clothDark;
  ctx.beginPath();
  ctx.moveTo(-11, -30);
  ctx.lineTo(12, -30);
  ctx.lineTo(10, 4);
  ctx.lineTo(-10, 4);
  ctx.closePath();
  ctx.fill();

  // Obi sash belt (crimson/gold)
  ctx.fillStyle = isManga ? '#f2c14e' : '#c92a3b';
  ctx.fillRect(-10, -4, 21, 7);

  // Diagonal kimono collar highlight
  ctx.strokeStyle = '#efe9dc';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-3, -29);
  ctx.lineTo(8, -8);
  ctx.stroke();

  // Ornate armored shoulder plate (sode)
  ctx.fillStyle = '#1d1f29';
  ctx.beginPath();
  ctx.moveTo(-14, -31);
  ctx.lineTo(4, -33);
  ctx.lineTo(2, -19);
  ctx.lineTo(-16, -22);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = trim;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Head + Conical Ronin Straw Hat (Kasa)
  ctx.save();
  ctx.translate(1, -37);
  ctx.rotate(pose.headTilt);

  ctx.fillStyle = inkDark;
  ctx.beginPath();
  ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
  ctx.fill();

  // Glowing focused anime eye slit + subtle trail
  ctx.fillStyle = p.focus >= 100 ? '#ffe280' : '#ff4757';
  ctx.fillRect(3, -1.5, 5, 2.2);

  // Wide expressive straw Kasa hat with subtle bamboo rib highlight
  ctx.fillStyle = p.hurtFlash > 0 ? '#ffffff' : '#1b1a1d';
  ctx.beginPath();
  ctx.moveTo(-27, -2);
  ctx.quadraticCurveTo(0, -18, 27, -2);
  ctx.quadraticCurveTo(0, 2, -27, -2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = p.focus >= 100 ? '#ffe280' : 'rgba(255,244,224,0.45)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-26, -2);
  ctx.quadraticCurveTo(0, -17, 26, -2);
  ctx.stroke();

  ctx.restore(); // end head
  ctx.restore(); // end torso

  // Scabbard (saya) strapped at waist
  ctx.save();
  ctx.translate(hipX - 4, hipY - 2);
  ctx.rotate(0.45);
  ctx.strokeStyle = '#18141c';
  ctx.lineWidth = 4.2;
  ctx.beginPath();
  ctx.moveTo(-42, 0);
  ctx.lineTo(14, 0);
  ctx.stroke();
  ctx.restore();

  // Front arm holding Katana
  const shX = hipX + Math.sin(pose.torsoLean) * 26;
  const shY = hipY - Math.cos(pose.torsoLean) * 26;
  const elbow = solveTwoBoneIK(shX, shY, pose.handX, pose.handY, 17, 17, -1);
  drawLimb(ctx, shX, shY, elbow.jx, elbow.jy, 9.5, 7.5, clothDark);
  drawLimb(ctx, elbow.jx, elbow.jy, pose.handX, pose.handY, 7.5, 5.5, inkDark);

  // Curved Japanese Katana in hand
  ctx.save();
  ctx.translate(pose.handX, pose.handY);
  ctx.rotate(pose.bladeAngle);
  drawKatana(
    ctx,
    58,
    5.5,
    trim,
    '#f4f8fc',
    p.action === 'attack1' || p.action === 'attack2' || p.action === 'attack3' || p.action === 'charge_slash' ? 0.85 : 0.25,
    18,
    4.3,
    false,
  );
  // Iaijutsu glint when charge is ready!
  if (p.chargeTime >= 0.48) {
    const gr = 10 + Math.sin(time * 28) * 3;
    ctx.fillStyle = '#fff9d6';
    ctx.beginPath();
    ctx.moveTo(0, -gr);
    ctx.lineTo(2.5, -2.5);
    ctx.lineTo(gr, 0);
    ctx.lineTo(2.5, 2.5);
    ctx.lineTo(0, gr);
    ctx.lineTo(-2.5, 2.5);
    ctx.lineTo(-gr, 0);
    ctx.lineTo(-2.5, -2.5);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  ctx.restore();
}

export function drawArticulatedEnemy(
  ctx: CanvasRenderingContext2D,
  e: EnemyState,
  accent: string,
  isManga: boolean,
  time: number,
) {
  ctx.save();
  ctx.translate(e.x, e.y);
  ctx.scale(e.facing * e.squashX, e.squashY);

  // Recoil lean when struck
  const recoil = e.recoilTimer > 0 ? -0.28 * (e.recoilTimer / 0.18) : 0;
  ctx.rotate(recoil);

  // Ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.beginPath();
  ctx.ellipse(0, 3, e.w * 0.62, 7.5, 0, 0, Math.PI * 2);
  ctx.fill();

  const isBoss = e.kind === 'boss';
  const scale = isBoss ? e.h / 98 : e.h / 70;
  ctx.scale(scale, scale);

  const windupProg = e.aiState === 'windup' && e.telegraphDuration > 0
    ? easeOutCubic(e.telegraphElapsed / e.telegraphDuration)
    : 0;
  const isActive = e.aiState === 'active';
  const isStunned = e.aiState === 'stunned';
  const walk = e.aiState === 'approach' || e.aiState === 'retreat' ? Math.sin(e.animTime * 11) : 0;
  const breath = Math.sin(time * 3.2 + e.id);

  const bodyCol = e.hurtFlash > 0 ? '#ffffff' : (isManga ? '#0c0c0f' : '#16141d');
  const armorCol = e.hurtFlash > 0 ? '#fff2f2' : '#26232e';
  const eyeCol = isStunned ? '#ffe280' : e.enraged ? '#ff1f38' : (e.isElite ? '#f2c14e' : accent);
  const trim = e.phase >= 2 || e.enraged ? '#ff3a4d' : (e.isElite ? '#f2c14e' : accent);

  // Compute expressive combat lean & weapon angle per state
  let hipY = -36 + Math.abs(walk) * -3 + breath * 1.4;
  let torsoLean = walk !== 0 ? 0.2 : 0.08;
  let weaponAngle = -0.35;
  let handX = 16;
  let handY = -48;

  if (e.aiState === 'windup') {
    // DRAMATIC coil back so players can READ the strike purely from body language!
    torsoLean = lerp(0.08, -0.38, windupProg);
    hipY = lerp(-36, -32, windupProg);
    weaponAngle = lerp(-0.35, -2.05, windupProg);
    handX = lerp(16, -18, windupProg);
    handY = lerp(-48, -74, windupProg);
  } else if (isActive) {
    torsoLean = 0.48;
    hipY = -33;
    weaponAngle = 0.58;
    handX = 28;
    handY = -38;
  } else if (isStunned) {
    torsoLean = 0.42;
    hipY = -28;
    weaponAngle = 1.45;
    handX = 6;
    handY = -24;
  } else if (e.aiState === 'recover') {
    torsoLean = 0.34;
    hipY = -33;
    weaponAngle = 0.85;
    handX = 20;
    handY = -36;
  }

  // Flowing Boss / Samurai War Mantle (Cape)
  if (isBoss || e.kind === 'assassin') {
    ctx.fillStyle = e.bossId === 'twin_dancer'
      ? '#461120'
      : e.bossId === 'eclipse_sovereign' || e.bossId === 'true_eclipse'
        ? '#1a060b'
        : '#1e1925';
    const capeWave = Math.sin(time * 5.2 + e.id) * 9;
    ctx.beginPath();
    ctx.moveTo(-10, hipY - 30);
    ctx.quadraticCurveTo(-36, hipY + 2, -46 + capeWave, -6);
    ctx.lineTo(-10, -8);
    ctx.closePath();
    ctx.fill();
    if (isBoss) {
      ctx.strokeStyle = trim;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-44 + capeWave, -7);
      ctx.lineTo(-12, -9);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  // Articulated legs
  const bFootX = -14 - walk * 18;
  const fFootX = 14 + walk * 18;
  const bKnee = solveTwoBoneIK(-4, hipY, bFootX, 0, 20, 20, 1);
  const fKnee = solveTwoBoneIK(4, hipY, fFootX, 0, 20, 20, 1);
  drawLimb(ctx, -4, hipY, bKnee.jx, bKnee.jy, 11, 8.5, bodyCol);
  drawLimb(ctx, bKnee.jx, bKnee.jy, bFootX, 0, 8.5, 6.5, '#0e0d12');
  drawLimb(ctx, 4, hipY, fKnee.jx, fKnee.jy, 12, 9, armorCol);
  drawLimb(ctx, fKnee.jx, fKnee.jy, fFootX, 0, 9, 6.5, bodyCol);

  // Torso
  ctx.save();
  ctx.translate(0, hipY);
  ctx.rotate(torsoLean);

  const wScale = e.kind === 'brute' || e.bossId === 'iron_colossus' ? 1.38 : 1;
  ctx.fillStyle = bodyCol;
  ctx.beginPath();
  ctx.moveTo(-15 * wScale, -32);
  ctx.lineTo(15 * wScale, -32);
  ctx.lineTo(11 * wScale, 4);
  ctx.lineTo(-11 * wScale, 4);
  ctx.closePath();
  ctx.fill();

  // Armored chest plates (cuirass)
  ctx.fillStyle = armorCol;
  ctx.fillRect(-13 * wScale, -28, 26 * wScale, 16);
  ctx.strokeStyle = trim;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-13 * wScale, -18);
  ctx.lineTo(13 * wScale, -18);
  ctx.stroke();

  // Layered shoulder sode pauldrons
  ctx.fillStyle = armorCol;
  ctx.beginPath();
  ctx.moveTo(-19 * wScale, -32);
  ctx.lineTo(-4 * wScale, -34);
  ctx.lineTo(-6 * wScale, -18);
  ctx.lineTo(-22 * wScale, -20);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = trim;
  ctx.stroke();

  // Head + signature headgear
  ctx.fillStyle = bodyCol;
  ctx.beginPath();
  ctx.arc(1, -40, 10, 0, Math.PI * 2);
  ctx.fill();

  if (e.bossId === 'eclipse_sovereign' || e.bossId === 'true_eclipse') {
    // Rotating shattered solar crown halo
    ctx.save();
    ctx.translate(1, -42);
    ctx.strokeStyle = e.bossId === 'true_eclipse' ? '#f2c14e' : '#ff2339';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(0, 0, 22, Math.PI * 0.72 + time * 0.4, Math.PI * 2.28 + time * 0.4);
    ctx.stroke();
    ctx.restore();
  } else if (e.bossId === 'gate_warden' || e.bossId === 'iron_colossus' || e.kind === 'brute') {
    // Menacing curved Oni horns
    ctx.strokeStyle = e.phase >= 2 ? '#ffe280' : trim;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(-6, -46);
    ctx.quadraticCurveTo(-18, -56, -16, -68);
    ctx.moveTo(7, -46);
    ctx.quadraticCurveTo(18, -56, 17, -68);
    ctx.stroke();
  } else if (e.bossId === 'twin_dancer' || e.bossId === 'mirage_self') {
    // Sharp conical assassin hat / Kitsune crest
    ctx.fillStyle = '#1b161f';
    ctx.beginPath();
    ctx.moveTo(-26, -42);
    ctx.lineTo(1, -60);
    ctx.lineTo(28, -42);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = trim;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  } else if (e.kind === 'swordsman') {
    // Ashigaru iron kabuto
    ctx.fillStyle = '#1d1c24';
    ctx.beginPath();
    ctx.moveTo(-16, -42);
    ctx.quadraticCurveTo(1, -55, 18, -42);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#d9b15f';
    ctx.beginPath();
    ctx.moveTo(4, -48);
    ctx.lineTo(12, -56);
    ctx.lineTo(7, -46);
    ctx.closePath();
    ctx.fill();
  }

  // Glowing menacing eyes
  ctx.fillStyle = eyeCol;
  ctx.fillRect(4, -42, 5.5, 2.5);

  ctx.restore(); // end torso

  // Arm & Signature Weapon
  const elbow = solveTwoBoneIK(6, hipY - 24, handX, handY, 16, 16, -1);
  drawLimb(ctx, 6, hipY - 24, elbow.jx, elbow.jy, 9, 7, armorCol);
  drawLimb(ctx, elbow.jx, elbow.jy, handX, handY, 7, 5.5, bodyCol);

  ctx.save();
  ctx.translate(handX, handY);
  ctx.rotate(weaponAngle);

  if (e.kind === 'archer') {
    ctx.rotate(-weaponAngle);
    ctx.strokeStyle = '#c89b6e';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(8, 0, 22, -1.15, 1.15);
    ctx.stroke();
    ctx.strokeStyle = '#f5eee0';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(16, -20);
    ctx.lineTo(e.aiState === 'windup' ? -4 : 16, 0);
    ctx.lineTo(16, 20);
    ctx.stroke();
  } else if (e.kind === 'drummer') {
    ctx.rotate(-weaponAngle);
    ctx.fillStyle = '#b93722';
    ctx.beginPath();
    ctx.arc(10, 4, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#f2c14e';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  } else if (e.bossId === 'gate_warden') {
    drawCurvedPolearm(ctx, 74, 34, trim, e.phase >= 2);
  } else if (e.bossId === 'iron_colossus') {
    drawWarHammer(ctx, 56, e.phase >= 2);
  } else if (e.kind === 'brute') {
    drawWarHammer(ctx, 42, e.isElite);
  } else if (e.bossId === 'eclipse_sovereign' || e.bossId === 'true_eclipse') {
    drawKatana(ctx, 84, 8, e.bossId === 'true_eclipse' ? '#f2c14e' : '#ff2339', '#eef3f8', 0.65, 22, 6, true);
  } else if (e.bossId === 'twin_dancer') {
    drawKatana(ctx, 54, 7, '#ff3a4d', '#f5f7fa', 0.55, 14, 4, false);
  } else {
    drawKatana(ctx, e.kind === 'assassin' ? 38 : 48, 5, trim, '#e2e9f2', 0.25, 14, 3.8, false);
  }

  ctx.restore();
  ctx.restore();
}
