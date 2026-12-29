import { kageAudio } from './audio';
import {
  ASCENSIONS,
  BOSS_META,
  DEATH_HINTS,
  DUO_SYNERGIES,
  FIXED_DT,
  GROUND_Y,
  PERMANENT_UPGRADES,
  SEALS,
  STATIONS,
  WORLD_WIDTH,
} from './data';
import { renderKageScene } from './renderer';
import { loadMasterySave, persistMasterySave, rankWeight } from './storage';
import type {
  Afterimage,
  AscensionDef,
  BossId,
  DuoSynergyDef,
  EnemyKind,
  EnemyState,
  FallingSword,
  FloatingText,
  FloorMark,
  GameMode,
  GamePhase,
  HudSnapshot,
  InkPool,
  InputState,
  MasterySaveData,
  Particle,
  PermanentUpgradeDef,
  PlayerState,
  Projectile,
  SchoolId,
  SealDef,
  ShrineChoice,
  SlashArc,
  StationDef,
  WeatherDrop,
} from './types';

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onSaveUpdate: (save: MasterySaveData) => void;
  onHaptic?: (kind: 'light' | 'medium' | 'heavy') => void;
}

const INPUT_BUFFER_SEC = 0.145;
const COYOTE_SEC = 0.11;
const GRAVITY = 1950;
const PLAYER_RUN_SPEED = 420;
const PLAYER_JUMP_VY = -730;
const PLAYER_DASH_SPEED = 940;

export class KageBladeEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private callbacks: EngineCallbacks;

  private rafId: number | null = null;
  private lastFrameMs = 0;
  private accumulator = 0;
  private simTime = 0;
  private hudSyncTimer = 0;
  private entityIdCounter = 1;

  // Persistent save
  private save: MasterySaveData;

  // Game flow
  private phase: GamePhase = 'menu';
  private mode: GameMode = 'campaign';
  private ascensionDef: AscensionDef = ASCENSIONS[0];
  private stationIndex = 0;
  private waveIndex = 0;
  private isEliteRoute = false;
  private spawnQueue: Array<{ kind: EnemyKind; atTime: number; side: 'left' | 'right' }> = [];
  private waveTimer = 0;
  private bossSpawned = false;
  private activeBossId: BossId | null = null;
  private secretTriggered = false;
  private bossDefeatedDelay = 0;
  private shrineChoice: ShrineChoice | null = null;

  // Time & Juice
  private hitstopTimer = 0;
  private slowMoTimer = 0;
  private timeScale = 1;
  private impactFrameTimer = 0;
  private impactFrameColor = '#fff';
  private shakeMag = 0;
  private shakeX = 0;
  private shakeY = 0;
  private camX = WORLD_WIDTH / 2;
  private camY = 0;
  private camZoom = 1;
  private targetZoom = 1;
  private lightningFlash = 0;
  private lightningTimer = 5;
  private taikoBeatTimer = 0;

  // Banners
  private bannerText: string | null = null;
  private bannerSubText: string | null = null;
  private bannerAccent = '#e23b49';
  private bannerTimer = 0;

  // Entities
  private player: PlayerState;
  private enemies: EnemyState[] = [];
  private projectiles: Projectile[] = [];
  private fallingSwords: FallingSword[] = [];
  private inkPools: InkPool[] = [];
  private particles: Particle[] = [];
  private weather: WeatherDrop[] = [];
  private slashArcs: SlashArc[] = [];
  private afterimages: Afterimage[] = [];
  private floatingTexts: FloatingText[] = [];
  private floorMarks: FloorMark[] = [];

  // Run stats & build
  private seals: SealDef[] = [];
  private sealIds = new Set<string>();
  private runTimeSec = 0;
  private comboCount = 0;
  private comboDecayTimer = 0;
  private parriesSuccess = 0;
  private parriesAttempted = 0;
  private damageTaken = 0;
  private enemiesDefeated = 0;
  private executionsCount = 0;
  private deathKillerAr = '';
  private deathAttackAr = '';
  private deathHintAr = '';
  private shardsEarnedThisRun = 0;
  private victoryRank: HudSnapshot['victoryRank'] = 'B';
  private unlockedNewAscension: number | null = null;
  private secretDefeated = false;

  // Input
  private input: InputState = {
    moveX: 0,
    jumpHeld: false,
    attackHeld: false,
    jumpPressedAt: -10,
    attackPressedAt: -10,
    attackReleasedAt: -10,
    parryPressedAt: -10,
    dashPressedAt: -10,
    ougiPressedAt: -10,
    healPressedAt: -10,
  };

  private keyState = { left: false, right: false };

  constructor(canvas: HTMLCanvasElement, callbacks: EngineCallbacks) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not initialize 2D context');
    this.ctx = context;
    this.callbacks = callbacks;

    this.save = loadMasterySave();
    kageAudio.setMuted(this.save.muted);

    this.player = this.createPlayer();
    this.initWeather();
    this.seedAmbientMenuScene();
  }

  public getSave(): MasterySaveData {
    return this.save;
  }

  public startLoop() {
    if (this.rafId !== null) return;
    this.lastFrameMs = performance.now();
    const tick = (now: number) => {
      const rawDt = Math.min(0.05, Math.max(0, (now - this.lastFrameMs) / 1000));
      this.lastFrameMs = now;

      this.accumulator += rawDt;
      while (this.accumulator >= FIXED_DT) {
        this.step(FIXED_DT);
        this.accumulator -= FIXED_DT;
      }

      this.render();

      this.hudSyncTimer += rawDt;
      if (this.hudSyncTimer >= 0.05) {
        this.hudSyncTimer = 0;
        this.emitHud();
      }

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
    this.emitHud();
    this.callbacks.onSaveUpdate(this.save);
  }

  public destroy() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public resize(width: number, height: number) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.max(1, Math.floor(width * dpr));
    this.canvas.height = Math.max(1, Math.floor(height * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  public setMuted(muted: boolean) {
    kageAudio.setMuted(muted);
    this.save = { ...this.save, muted };
    persistMasterySave(this.save);
    this.callbacks.onSaveUpdate(this.save);
    this.emitHud();
  }

  public setPhase(next: GamePhase) {
    kageAudio.unlock();
    this.phase = next;
    if (next === 'menu') {
      this.seedAmbientMenuScene();
    }
    this.emitHud();
  }

  public togglePause() {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.emitHud();
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      this.lastFrameMs = performance.now();
      this.emitHud();
    }
  }

  public purchaseUpgrade(id: PermanentUpgradeDef['id']) {
    const def = PERMANENT_UPGRADES.find((u) => u.id === id);
    if (!def) return;
    const current = this.save.upgrades[id] || 0;
    if (current >= def.maxLevel) return;
    const cost = def.baseCost + current * def.costStep;
    if (this.save.inkShards < cost) return;

    this.save = {
      ...this.save,
      inkShards: this.save.inkShards - cost,
      upgrades: {
        ...this.save.upgrades,
        [id]: current + 1,
      },
    };
    persistMasterySave(this.save);
    kageAudio.shrineChime();
    this.callbacks.onSaveUpdate(this.save);
    this.emitHud();
  }

  public startCampaign(ascensionLevel: 1 | 2 | 3 | 4 | 5) {
    kageAudio.unlock();
    const clamped = Math.min(this.save.unlockedAscension, Math.max(1, ascensionLevel)) as 1 | 2 | 3 | 4 | 5;
    this.ascensionDef = ASCENSIONS[clamped - 1];
    this.mode = 'campaign';
    this.stationIndex = 0;
    this.isEliteRoute = false;
    this.secretTriggered = false;
    this.secretDefeated = false;
    this.resetRunStats();
    this.seals = [];
    this.sealIds.clear();
    this.player = this.createPlayer();
    this.save = { ...this.save, totalRuns: this.save.totalRuns + 1 };
    persistMasterySave(this.save);
    this.callbacks.onSaveUpdate(this.save);

    this.enterStation(0, false);
    this.phase = 'playing';
    kageAudio.gong(0.32);
    this.emitHud();
  }

  public startDojoBoss(bossId: BossId, ascensionLevel: 1 | 2 | 3 | 4 | 5) {
    kageAudio.unlock();
    const clamped = Math.min(this.save.unlockedAscension, Math.max(1, ascensionLevel)) as 1 | 2 | 3 | 4 | 5;
    this.ascensionDef = ASCENSIONS[clamped - 1];
    this.mode = 'dojo';
    this.isEliteRoute = false;
    this.secretTriggered = false;
    this.secretDefeated = false;
    this.resetRunStats();
    this.seals = [];
    this.sealIds.clear();
    this.player = this.createPlayer();
    // Grant a starter flask buffer in Dojo
    this.player.maxFlasks = Math.max(3, this.player.maxFlasks);
    this.player.flasks = this.player.maxFlasks;

    const meta = BOSS_META[bossId];
    this.stationIndex = meta.stationIndex;
    this.clearArenaEntities();
    this.waveIndex = STATIONS[this.stationIndex].waves.length;
    this.spawnQueue = [];
    this.bossSpawned = true;
    this.spawnBoss(bossId);
    this.phase = 'playing';
    kageAudio.gong(0.35);
    this.emitHud();
  }

  public selectShrineSeal(sealId: string, chooseEliteRoute: boolean) {
    const seal = SEALS.find((s) => s.id === sealId);
    if (seal && !this.sealIds.has(seal.id)) {
      this.seals.push(seal);
      this.sealIds.add(seal.id);
    }
    this.player.ougiSchool = this.getPrimarySchool();

    // Auto-heal depending on ascension tier
    if (this.ascensionDef.healPerShrine > 0) {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + this.ascensionDef.healPerShrine);
    }
    // Restore 1 flask on stations 2 & 4 (not on Ascension 5!)
    if (this.ascensionDef.level < 5 && this.player.flasks < this.player.maxFlasks) {
      this.player.flasks += 1;
    }

    this.shrineChoice = null;
    kageAudio.shrineChime();
    const nextIdx = this.stationIndex + 1;
    this.enterStation(nextIdx, chooseEliteRoute);
    this.phase = 'playing';
    this.emitHud();
  }

  // Controls API (both keyboard & touch)
  public setMoveX(val: number) {
    this.input.moveX = Math.max(-1, Math.min(1, val));
  }

  public setKey(dir: 'left' | 'right', down: boolean) {
    this.keyState[dir] = down;
    this.input.moveX = (this.keyState.right ? 1 : 0) - (this.keyState.left ? 1 : 0);
  }

  public pressJump() {
    kageAudio.unlock();
    this.input.jumpHeld = true;
    this.input.jumpPressedAt = this.simTime;
  }

  public releaseJump() {
    this.input.jumpHeld = false;
    if (this.player.vy < -260) {
      this.player.vy *= 0.56;
    }
  }

  public pressAttack() {
    kageAudio.unlock();
    this.input.attackHeld = true;
    this.input.attackPressedAt = this.simTime;
  }

  public releaseAttack() {
    this.input.attackHeld = false;
    this.input.attackReleasedAt = this.simTime;
  }

  public pressParry() {
    kageAudio.unlock();
    this.input.parryPressedAt = this.simTime;
  }

  public pressDash() {
    kageAudio.unlock();
    this.input.dashPressedAt = this.simTime;
  }

  public pressOugi() {
    kageAudio.unlock();
    this.input.ougiPressedAt = this.simTime;
  }

  public pressHeal() {
    kageAudio.unlock();
    this.input.healPressedAt = this.simTime;
  }

  private getPrimarySchool(): SchoolId {
    const counts: Record<SchoolId, number> = { lightning: 0, flame: 0, shadow: 0 };
    for (const s of this.seals) counts[s.school]++;
    if (counts.flame > counts.lightning && counts.flame >= counts.shadow) return 'flame';
    if (counts.shadow > counts.lightning && counts.shadow > counts.flame) return 'shadow';
    return 'lightning';
  }

  private getActiveSynergies(): DuoSynergyDef[] {
    const present = new Set(this.seals.map((s) => s.school));
    return DUO_SYNERGIES.filter((syn) => present.has(syn.schools[0]) && present.has(syn.schools[1]));
  }

  private hasSynergy(id: string): boolean {
    const present = new Set(this.seals.map((s) => s.school));
    const syn = DUO_SYNERGIES.find((s) => s.id === id);
    return Boolean(syn && present.has(syn.schools[0]) && present.has(syn.schools[1]));
  }

  private createPlayer(): PlayerState {
    const maxHp = 100 + (this.save.upgrades.vitality || 0) * 12;
    const flasks = this.ascensionDef.startingFlasks;
    const startX = WORLD_WIDTH * 0.28;
    const scarf = Array.from({ length: 8 }, (_, i) => ({ x: startX - i * 8, y: GROUND_Y - 58 }));
    return {
      x: startX,
      y: GROUND_Y,
      vx: 0,
      vy: 0,
      facing: 1,
      grounded: true,
      coyoteTimer: COYOTE_SEC,
      jumpsLeft: 2,
      hp: maxHp,
      maxHp,
      focus: 25,
      flasks,
      maxFlasks: flasks,
      action: 'idle',
      actionTimer: 0,
      actionDuration: 0,
      comboWindow: 0,
      chargeTime: 0,
      attackHitIds: new Set(),
      parryCooldown: 0,
      dashCooldown: 0,
      dashCountRecent: 0,
      dashResetTimer: 0,
      invulnTimer: 0,
      hurtFlash: 0,
      healTimer: 0,
      ougiSchool: 'lightning',
      scarf,
      animTime: 0,
      stepTimer: 0,
      squashX: 1,
      squashY: 1,
      lastMoveDir: 0,
      chargeSheathGlint: false,
      shadowEchoTimer: 0,
      shadowEchoPending: false,
      shadowEchoX: startX,
      shadowEchoY: GROUND_Y,
      shadowEchoFacing: 1,
      shadowEchoDamage: 0,
      executionTargetId: null,
      burnBonus: false,
    };
  }

  private resetRunStats() {
    this.runTimeSec = 0;
    this.comboCount = 0;
    this.comboDecayTimer = 0;
    this.parriesSuccess = 0;
    this.parriesAttempted = 0;
    this.damageTaken = 0;
    this.enemiesDefeated = 0;
    this.executionsCount = 0;
    this.deathKillerAr = '';
    this.deathAttackAr = '';
    this.deathHintAr = '';
    this.shardsEarnedThisRun = 0;
    this.unlockedNewAscension = null;
    this.bossDefeatedDelay = 0;
  }

  private clearArenaEntities() {
    this.enemies = [];
    this.projectiles = [];
    this.fallingSwords = [];
    this.inkPools = [];
    this.particles = [];
    this.slashArcs = [];
    this.afterimages = [];
    this.floatingTexts = [];
    this.floorMarks = [];
    this.player.x = WORLD_WIDTH * 0.28;
    this.player.y = GROUND_Y;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.facing = 1;
    this.camX = this.player.x + 180;
  }

  private seedAmbientMenuScene() {
    this.clearArenaEntities();
    this.stationIndex = Math.min(4, Math.max(0, this.save.unlockedAscension - 1));
    this.ascensionDef = ASCENSIONS[this.save.unlockedAscension - 1];
    this.player.x = WORLD_WIDTH * 0.44;
    this.player.y = GROUND_Y;
    this.camX = WORLD_WIDTH * 0.5;
  }

  private enterStation(idx: number, eliteRoute: boolean) {
    this.stationIndex = idx;
    this.isEliteRoute = eliteRoute;
    this.clearArenaEntities();
    this.waveIndex = 0;
    this.bossSpawned = false;
    this.activeBossId = null;
    const station = STATIONS[idx];
    this.showBanner(
      `${station.subtitleAr}: ${station.nameAr}`,
      eliteRoute ? 'مسار النخبة — مكافأة نادرة ومخاطرة أعلى' : station.skillTestedAr,
      this.ascensionDef.accentOverride || station.palette.accent,
      2.6,
    );
    this.startWave(0);
  }

  private startWave(wIdx: number) {
    const station = STATIONS[this.stationIndex];
    const wave = station.waves[wIdx];
    this.waveIndex = wIdx;
    this.waveTimer = 0;
    this.spawnQueue = wave.map((entry) => ({
      kind: entry.kind,
      atTime: entry.delay,
      side: entry.side,
    }));
    if (this.isEliteRoute) {
      // Elite route adds an extra fierce challenger
      this.spawnQueue.push({
        kind: wIdx === 0 ? 'brute' : 'assassin',
        atTime: 1.8,
        side: wIdx % 2 === 0 ? 'left' : 'right',
      });
    }
  }

  private spawnEnemy(kind: EnemyKind, side: 'left' | 'right', forceElite = false) {
    const asc = this.ascensionDef;
    const x = side === 'right' ? Math.min(WORLD_WIDTH - 90, this.player.x + 420 + Math.random() * 140) : Math.max(90, this.player.x - 420 - Math.random() * 140);
    const isElite = forceElite || (asc.spawnElites && Math.random() < (this.isEliteRoute ? 0.48 : 0.25));
    const eliteMult = isElite ? 1.45 : 1;

    const baseStats: Record<EnemyKind, { hp: number; posture: number; w: number; h: number; nameAr: string }> = {
      swordsman: { hp: 80, posture: 70, w: 42, h: 74, nameAr: 'سيّاف الضباب' },
      archer: { hp: 56, posture: 45, w: 38, h: 72, nameAr: 'رامي القصر' },
      brute: { hp: 145, posture: 120, w: 58, h: 90, nameAr: 'الحارس المدرّع' },
      assassin: { hp: 70, posture: 58, w: 38, h: 70, nameAr: 'قاتل الظل' },
      drummer: { hp: 66, posture: 52, w: 42, h: 72, nameAr: 'طبّال الحرب' },
    };

    const st = baseStats[kind];
    const maxHp = Math.round(st.hp * asc.enemyHpMult * eliteMult);
    const maxPosture = Math.round(st.posture * (isElite ? 1.25 : 1));

    this.enemies.push({
      id: this.entityIdCounter++,
      kind,
      nameAr: isElite ? `${st.nameAr} (نخبة)` : st.nameAr,
      isElite,
      x,
      y: GROUND_Y,
      vx: 0,
      vy: 0,
      w: st.w,
      h: st.h,
      facing: x > this.player.x ? -1 : 1,
      hp: maxHp,
      maxHp,
      posture: 0,
      maxPosture,
      postureBrokenTimer: 0,
      postureDecayDelay: 0,
      phase: 1,
      enraged: false,
      aiState: 'approach',
      aiTimer: 0.35 + Math.random() * 0.4,
      attackName: '',
      attackHitPlayer: false,
      attackHitsDone: 0,
      attackComboTotal: 1,
      attackComboStep: 0,
      attackCooldown: 0.5 + Math.random() * 0.5,
      telegraph: 'none',
      telegraphDuration: 0.4,
      telegraphElapsed: 0,
      burnTimer: 0,
      burnTickTimer: 0,
      shockTimer: 0,
      buffedTimer: 0,
      hurtFlash: 0,
      deadTimer: 0.5,
      animTime: Math.random() * 5,
      squashX: 1,
      squashY: 1,
      recoilTimer: 0,
      patternIndex: 0,
      lastPlayerDashPunishCd: 0,
    });
    this.spawnRing(x, GROUND_Y - 36, isElite ? '#f2c14e' : '#e23b49', 48);
  }

  private spawnBoss(bossId: BossId) {
    const asc = this.ascensionDef;
    const meta = BOSS_META[bossId];
    this.activeBossId = bossId;

    // Unlock this boss in the Dojo simply by encountering it!
    if (!this.save.bosses[bossId].unlockedDojo) {
      this.save = {
        ...this.save,
        bosses: {
          ...this.save.bosses,
          [bossId]: { ...this.save.bosses[bossId], unlockedDojo: true },
        },
      };
      persistMasterySave(this.save);
      this.callbacks.onSaveUpdate(this.save);
    }

    const baseHp: Record<BossId, number> = {
      gate_warden: 420,
      twin_dancer: 500,
      iron_colossus: 640,
      mirage_self: 580,
      eclipse_sovereign: 780,
      true_eclipse: 860,
    };

    const basePosture: Record<BossId, number> = {
      gate_warden: 165,
      twin_dancer: 175,
      iron_colossus: 230,
      mirage_self: 190,
      eclipse_sovereign: 250,
      true_eclipse: 265,
    };

    const bx = Math.min(WORLD_WIDTH - 190, Math.max(this.player.x + 360, WORLD_WIDTH * 0.72));
    const maxHp = Math.round(baseHp[bossId] * asc.bossHpMult);
    const maxPosture = Math.round(basePosture[bossId] * (1 + (asc.level - 1) * 0.1));

    this.enemies.push({
      id: this.entityIdCounter++,
      kind: 'boss',
      bossId,
      nameAr: meta.nameAr,
      isElite: true,
      x: bx,
      y: GROUND_Y,
      vx: 0,
      vy: 0,
      w: bossId === 'iron_colossus' ? 84 : 62,
      h: bossId === 'iron_colossus' ? 128 : 112,
      facing: -1,
      hp: maxHp,
      maxHp,
      posture: 0,
      maxPosture,
      postureBrokenTimer: 0,
      postureDecayDelay: 0,
      phase: asc.bossStartsPhase2 || bossId === 'true_eclipse' ? 2 : 1,
      enraged: bossId === 'true_eclipse',
      aiState: 'idle',
      aiTimer: 1.0,
      attackName: '',
      attackHitPlayer: false,
      attackHitsDone: 0,
      attackComboTotal: 1,
      attackComboStep: 0,
      attackCooldown: 0.9,
      telegraph: 'none',
      telegraphDuration: 0.5,
      telegraphElapsed: 0,
      burnTimer: 0,
      burnTickTimer: 0,
      shockTimer: 0,
      buffedTimer: 0,
      hurtFlash: 0,
      deadTimer: 0.9,
      animTime: 0,
      squashX: 1,
      squashY: 1,
      recoilTimer: 0,
      patternIndex: 0,
      lastPlayerDashPunishCd: 0,
      cloneActive: false,
    });

    this.showBanner(
      meta.nameAr,
      bossId === 'true_eclipse' ? 'مواجهة العرش الخامس السرية' : meta.titleAr,
      bossId === 'true_eclipse' ? '#f2c14e' : '#ff2940',
      2.6,
    );
    kageAudio.gong(0.5);
    this.shake(10);
    this.spawnRing(bx, GROUND_Y - 56, '#ff2940', 110);
  }

  private initWeather() {
    this.weather = Array.from({ length: 70 }, () => ({
      x: Math.random() * 1400,
      y: Math.random() * 640,
      vx: -90 - Math.random() * 60,
      vy: 140 + Math.random() * 240,
      size: 1.6 + Math.random() * 2.4,
      alpha: 0.2 + Math.random() * 0.55,
      phase: Math.random() * Math.PI * 2,
    }));
  }

  private step(rawDt: number) {
    // Pause freezes simulation completely
    if (this.phase === 'paused') return;

    // Banner timer runs even on transitions
    if (this.bannerTimer > 0) {
      this.bannerTimer -= rawDt;
      if (this.bannerTimer <= 0) {
        this.bannerText = null;
        this.bannerSubText = null;
      }
    }

    // Impact frame pause
    if (this.impactFrameTimer > 0) {
      this.impactFrameTimer -= rawDt;
      return;
    }

    // Hitstop
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= rawDt;
      this.updateShake(rawDt);
      return;
    }

    // Slow motion (parry / execution)
    if (this.slowMoTimer > 0) {
      this.slowMoTimer -= rawDt;
      this.timeScale = 0.22;
      this.targetZoom = 1.07;
    } else {
      this.timeScale += (1 - this.timeScale) * 0.16;
      this.targetZoom = 1;
    }
    this.camZoom += (this.targetZoom - this.camZoom) * 0.14;

    const dt = rawDt * this.timeScale;
    this.simTime += dt;

    // Update weather always (menu atmosphere too!)
    this.updateWeather(rawDt);
    this.updateScarf(rawDt);

    // Storm lightning on Ascension 3
    if (this.ascensionDef.stormLightning) {
      this.lightningTimer -= rawDt;
      if (this.lightningTimer <= 0) {
        this.lightningFlash = 1;
        this.lightningTimer = 3.2 + Math.random() * 4.8;
      }
    }
    if (this.lightningFlash > 0) this.lightningFlash = Math.max(0, this.lightningFlash - rawDt * 2.8);

    if (this.phase !== 'playing') {
      this.updateParticles(rawDt);
      this.updateShake(rawDt);
      return;
    }

    this.runTimeSec += rawDt;

    // Subtle taiko heartbeat pulse during bosses or low HP
    const activeBoss = this.getActiveBoss();
    if (activeBoss) {
      this.taikoBeatTimer -= rawDt;
      const beatInterval = activeBoss.phase >= 3 || activeBoss.enraged ? 0.56 : activeBoss.phase === 2 ? 0.72 : 0.95;
      if (this.taikoBeatTimer <= 0) {
        this.taikoBeatTimer = beatInterval;
        kageAudio.taikoPulse(activeBoss.phase >= 2 ? 0.85 : 0.45);
      }
    }

    // Combo decay
    if (this.comboCount > 0) {
      this.comboDecayTimer -= rawDt;
      if (this.comboDecayTimer <= 0) this.comboCount = 0;
    }

    // Station wave progression
    this.updateWaveSpawner(dt);

    // Entities
    this.updatePlayer(dt);
    this.updateEnemies(dt);
    this.updateProjectiles(dt);
    this.updateFallingSwords(dt);
    this.updateInkPools(dt);
    this.updateParticles(dt);
    this.updateEffects(dt);
    this.updateCamera(rawDt);
    this.updateShake(rawDt);
  }

  private updateWaveSpawner(dt: number) {
    if (this.mode === 'dojo' || this.bossDefeatedDelay > 0) {
      if (this.bossDefeatedDelay > 0) {
        this.bossDefeatedDelay -= dt;
        if (this.bossDefeatedDelay <= 0) {
          this.handleBossCleared();
        }
      }
      return;
    }

    const station = STATIONS[this.stationIndex];

    if (!this.bossSpawned) {
      this.waveTimer += dt;
      while (this.spawnQueue.length > 0 && this.spawnQueue[0].atTime <= this.waveTimer) {
        const next = this.spawnQueue.shift()!;
        this.spawnEnemy(next.kind, next.side, false);
      }

      const aliveCount = this.enemies.filter((e) => e.aiState !== 'dead').length;
      if (this.spawnQueue.length === 0 && aliveCount === 0) {
        if (this.waveIndex + 1 < station.waves.length) {
          this.startWave(this.waveIndex + 1);
          this.showFloating(this.player.x, GROUND_Y - 120, 'الموجة التالية', '#ffd85e', 18);
        } else {
          this.bossSpawned = true;
          this.spawnBoss(station.bossId);
        }
      }
    }
  }

  private getActiveBoss(): EnemyState | null {
    return this.enemies.find((e) => e.kind === 'boss' && e.aiState !== 'dead') || null;
  }

  private updatePlayer(dt: number) {
    const p = this.player;
    p.animTime += dt;
    if (p.parryCooldown > 0) p.parryCooldown -= dt;
    if (p.dashCooldown > 0) p.dashCooldown -= dt;
    if (p.dashResetTimer > 0) {
      p.dashResetTimer -= dt;
      if (p.dashResetTimer <= 0) p.dashCountRecent = 0;
    }
    if (p.invulnTimer > 0) p.invulnTimer -= dt;
    if (p.hurtFlash > 0) p.hurtFlash -= dt;
    if (p.comboWindow > 0) p.comboWindow -= dt;

    // Shadow echo delayed strike (from Shadow seal)
    if (p.shadowEchoPending) {
      p.shadowEchoTimer -= dt;
      if (p.shadowEchoTimer <= 0) {
        p.shadowEchoPending = false;
        this.executeShadowEcho();
      }
    }

    // Input buffering helpers
    const buffered = (pressedAt: number) => this.simTime - pressedAt <= INPUT_BUFFER_SEC;
    const tempoMult = this.sealIds.has('l_tempo') ? 0.82 : 1;

    // Charge slash tracking
    if (this.input.attackHeld && ['idle', 'run', 'jump', 'fall'].includes(p.action)) {
      p.chargeTime += dt;
    } else if (!this.input.attackHeld) {
      if (p.chargeTime >= 0.48 && ['idle', 'run', 'jump', 'fall'].includes(p.action)) {
        this.startPlayerChargeSlash();
      }
      p.chargeTime = 0;
    }

    // Action state progression
    if (p.actionTimer > 0) {
      p.actionTimer -= dt;
      if (p.action === 'dash') {
        if (Math.random() < 0.75) {
          this.afterimages.push({
            x: p.x,
            y: p.y,
            facing: p.facing,
            action: 'dash',
            color: this.getPrimarySchool() === 'lightning' ? '#6ec8ff' : this.getPrimarySchool() === 'flame' ? '#ff6a33' : '#b56bff',
            life: 0.22,
            maxLife: 0.22,
          });
        }
        // Lightning Dash Arc seal
        if (this.sealIds.has('l_dash_arc')) {
          for (const e of this.enemies) {
            if (e.aiState !== 'dead' && !p.attackHitIds.has(e.id) && Math.abs(e.x - p.x) < 62 && Math.abs(e.y - p.y) < 80) {
              p.attackHitIds.add(e.id);
              this.damageEnemy(e, this.computePlayerDamage(16, 'lightning'), 14, 'lightning', false);
            }
          }
        }
      }

      if (p.actionTimer <= 0) {
        p.action = p.grounded ? (Math.abs(p.vx) > 20 ? 'run' : 'idle') : (p.vy < 0 ? 'jump' : 'fall');
      }
    }

    const canAct = ['idle', 'run', 'jump', 'fall'].includes(p.action);
    const canCancel = p.action === 'attack1' || p.action === 'attack2' || p.action === 'parry_success';

    // Ougi (Ultimate)
    if (buffered(this.input.ougiPressedAt) && p.focus >= 100 && (canAct || canCancel)) {
      this.input.ougiPressedAt = -10;
      this.triggerOugi();
    }

    // Heal Flask
    if (buffered(this.input.healPressedAt) && p.flasks > 0 && p.hp < p.maxHp && canAct && p.grounded) {
      this.input.healPressedAt = -10;
      this.triggerHeal();
    }

    // Parry (can cancel out of light attacks for razor-sharp feel!)
    if (buffered(this.input.parryPressedAt) && p.parryCooldown <= 0 && (canAct || canCancel)) {
      this.input.parryPressedAt = -10;
      p.action = 'parry';
      p.actionDuration = this.ascensionDef.parryWindowSec + 0.08;
      p.actionTimer = p.actionDuration;
      p.parryCooldown = 0.34;
      p.vx *= 0.25;
      this.parriesAttempted++;
      kageAudio.slash(1.6);
    }

    // Dash
    if (buffered(this.input.dashPressedAt) && p.dashCooldown <= 0 && (canAct || canCancel || p.action === 'attack3')) {
      this.input.dashPressedAt = -10;
      const dir = Math.abs(this.input.moveX) > 0.1 ? (this.input.moveX > 0 ? 1 : -1) : p.facing;
      p.facing = dir;
      p.action = 'dash';
      p.actionDuration = 0.2;
      p.actionTimer = 0.2;
      p.dashCooldown = (this.sealIds.has('l_tempo') ? 0.34 : 0.44);
      p.invulnTimer = this.sealIds.has('s_blink_guard') ? 0.32 : 0.24;
      p.burnBonus = this.sealIds.has('s_blink_guard');
      p.vx = dir * PLAYER_DASH_SPEED;
      p.vy = 0;
      p.squashX = 1.28;
      p.squashY = 0.78;
      p.attackHitIds.clear();
      p.dashCountRecent++;
      p.dashResetTimer = 2.4;
      kageAudio.dash();
      this.spawnDustPuff(p.x, GROUND_Y, -dir as 1 | -1, 6);
      this.spawnInkBurst(p.x, p.y - 26, '#0d0e14', 6, 180);
    }

    // Attack / Execution
    if (buffered(this.input.attackPressedAt) && (canAct || (p.action === 'attack1' && p.actionTimer < 0.12) || (p.action === 'attack2' && p.actionTimer < 0.12))) {
      this.input.attackPressedAt = -10;
      const stunned = this.findExecutableEnemy();
      if (stunned) {
        this.performExecution(stunned);
      } else {
        this.startLightCombo(tempoMult);
      }
    }

    // Jump & Coyote Time
    if (buffered(this.input.jumpPressedAt) && (p.coyoteTimer > 0 || p.jumpsLeft > 0) && (canAct || canCancel)) {
      this.input.jumpPressedAt = -10;
      p.vy = PLAYER_JUMP_VY;
      p.grounded = false;
      p.squashX = 0.82;
      p.squashY = 1.22;
      if (p.coyoteTimer > 0) {
        p.coyoteTimer = 0;
        p.jumpsLeft = 1;
        this.spawnDustPuff(p.x, GROUND_Y, 1, 3);
        this.spawnDustPuff(p.x, GROUND_Y, -1, 3);
      } else {
        p.jumpsLeft = Math.max(0, p.jumpsLeft - 1);
        this.spawnRing(p.x, p.y - 4, '#fff', 26);
      }
      p.action = 'jump';
      kageAudio.dash();
    }

    // Smooth elastic squash & stretch spring recovery
    p.squashX += (1 - p.squashX) * Math.min(1, dt * 16);
    p.squashY += (1 - p.squashY) * Math.min(1, dt * 16);

    // Horizontal movement with dust puffs & turn-around skid!
    if (canAct) {
      if (Math.abs(this.input.moveX) > 0.08) {
        const moveDir: -1 | 1 = this.input.moveX > 0 ? 1 : -1;
        if (p.grounded && p.lastMoveDir !== 0 && p.lastMoveDir !== moveDir && Math.abs(p.vx) > 150) {
          this.spawnDustPuff(p.x, GROUND_Y, p.lastMoveDir, 5);
          p.squashX = 1.12;
          p.squashY = 0.9;
        }
        p.lastMoveDir = moveDir;
        p.facing = moveDir;
        const speedMult = this.sealIds.has('l_tempo') ? 1.1 : 1;
        p.vx += (this.input.moveX * PLAYER_RUN_SPEED * speedMult - p.vx) * 0.28;
        if (p.grounded) {
          p.stepTimer -= dt;
          if (p.stepTimer <= 0) {
            p.stepTimer = 0.2;
            this.spawnDustPuff(p.x - p.facing * 12, GROUND_Y, -p.facing as 1 | -1, 2);
          }
        }
      } else {
        p.lastMoveDir = 0;
        p.vx *= 0.72;
        if (Math.abs(p.vx) < 8) p.vx = 0;
      }
      if (p.grounded) p.action = Math.abs(p.vx) > 25 ? 'run' : 'idle';
      else p.action = p.vy < 0 ? 'jump' : 'fall';
    } else if (p.action !== 'dash') {
      p.vx *= 0.84;
    }

    // Physics integration
    p.x += p.vx * dt;
    p.x = Math.max(66, Math.min(WORLD_WIDTH - 66, p.x));

    if (p.action !== 'dash') {
      p.vy += GRAVITY * dt;
      p.y += p.vy * dt;
    }

    if (p.y >= GROUND_Y) {
      p.y = GROUND_Y;
      p.vy = 0;
      if (!p.grounded) {
        p.grounded = true;
        p.squashX = 1.24;
        p.squashY = 0.78;
        this.spawnDustPuff(p.x, GROUND_Y, 1, 4);
        this.spawnDustPuff(p.x, GROUND_Y, -1, 4);
      }
      p.coyoteTimer = COYOTE_SEC;
      p.jumpsLeft = 2;
    } else {
      p.grounded = false;
      p.coyoteTimer = Math.max(0, p.coyoteTimer - dt);
    }
  }

  private findExecutableEnemy(): EnemyState | null {
    for (const e of this.enemies) {
      if (e.aiState === 'stunned' && Math.abs(e.x - this.player.x) < 135 && Math.abs(e.y - this.player.y) < 90) {
        return e;
      }
    }
    return null;
  }

  private computePlayerDamage(base: number, school?: SchoolId): number {
    const bladeBonus = 1 + (this.save.upgrades.blade || 0) * 0.07;
    const dashBonus = this.player.burnBonus ? 1.28 : 1;
    let dmg = base * bladeBonus * dashBonus;
    if (school === 'lightning' && this.hasSynergy('syn_hellstorm')) {
      dmg *= 1.35;
    }
    return Math.round(dmg);
  }

  private startLightCombo(tempoMult: number) {
    const p = this.player;
    const nextAction =
      p.action === 'attack1'
        ? 'attack2'
        : p.action === 'attack2'
          ? 'attack3'
          : p.comboWindow > 0 && p.action !== 'attack3'
            ? 'attack2'
            : 'attack1';

    p.action = nextAction;
    const dur = (nextAction === 'attack3' ? 0.3 : 0.22) * tempoMult;
    p.actionDuration = dur;
    p.actionTimer = dur;
    p.comboWindow = 0.45;
    p.attackHitIds.clear();

    // Forward lunge micro-step + squash/stretch for juicy combat momentum
    p.vx = p.facing * (nextAction === 'attack3' ? 320 : 185);
    p.squashX = nextAction === 'attack3' ? 1.2 : 1.1;
    p.squashY = nextAction === 'attack3' ? 0.86 : 0.92;

    const school = this.getPrimarySchool();
    const color = school === 'lightning' ? '#6ec8ff' : school === 'flame' ? '#ff6a33' : '#d27bff';
    const baseDmg = nextAction === 'attack3' ? 32 : nextAction === 'attack2' ? 22 : 19;
    const reach = nextAction === 'attack3' ? 124 : 102;

    this.slashArcs.push({
      x: p.x + p.facing * 20,
      y: p.y - 52,
      radius: nextAction === 'attack3' ? 88 : 74,
      startAngle: nextAction === 'attack2' ? 0.95 : -1.55,
      endAngle: nextAction === 'attack2' ? -1.4 : 1.1,
      facing: p.facing,
      color,
      coreColor: '#ffffff',
      life: 0.2,
      maxLife: 0.2,
      width: nextAction === 'attack3' ? 28 : 22,
      tilt: nextAction === 'attack1' ? 0.14 : nextAction === 'attack2' ? -0.18 : 0.02,
      isThrust: nextAction === 'attack3',
    });

    kageAudio.slash(nextAction === 'attack3' ? 0.82 : nextAction === 'attack2' ? 1.15 : 1);

    let hitAny = false;
    for (const e of this.enemies) {
      if (e.aiState === 'dead') continue;
      const dx = (e.x - p.x) * p.facing;
      if (dx > -22 && dx < reach + e.w * 0.45 && Math.abs(e.y - p.y) < 100) {
        hitAny = true;
        const dmg = this.computePlayerDamage(baseDmg, school);
        const postureDmg = nextAction === 'attack3' ? 24 : 13;
        this.damageEnemy(e, dmg, postureDmg, school, nextAction === 'attack3');

        // Judgment Lightning seal on 3rd combo hit
        if (nextAction === 'attack3' && this.sealIds.has('l_judgment')) {
          this.spawnBolt(e.x, e.y - 40);
          this.damageEnemy(e, this.computePlayerDamage(24, 'lightning'), 14, 'lightning', true);
        }
        // Shadow echo after heavy combo hit
        if (nextAction === 'attack3' && this.sealIds.has('s_echo_strike')) {
          this.queueShadowEcho(e.x - p.facing * 26, e.y, p.facing, 18);
        }
      }
    }

    if (hitAny) {
      p.burnBonus = false;
    }
  }

  private startPlayerChargeSlash() {
    const p = this.player;
    p.action = 'charge_slash';
    p.actionDuration = 0.34;
    p.actionTimer = 0.34;
    p.vx = p.facing * 360;
    p.attackHitIds.clear();
    kageAudio.slash(0.68);
    kageAudio.hit(true);
    this.shake(6);

    const school = this.getPrimarySchool();
    const color = school === 'flame' ? '#ff5733' : '#ffd85e';
    this.slashArcs.push({
      x: p.x + p.facing * 32,
      y: p.y - 52,
      radius: 138,
      startAngle: -1.45,
      endAngle: 1.25,
      facing: p.facing,
      color,
      coreColor: '#ffffff',
      life: 0.28,
      maxLife: 0.28,
      width: 34,
      isThrust: true,
    });

    for (const e of this.enemies) {
      if (e.aiState === 'dead') continue;
      const dx = (e.x - p.x) * p.facing;
      if (dx > -24 && dx < 145 + e.w * 0.4 && Math.abs(e.y - p.y) < 110) {
        this.damageEnemy(e, this.computePlayerDamage(54, school), 42, school, true);
        if (this.sealIds.has('s_echo_strike')) {
          this.queueShadowEcho(e.x - p.facing * 30, e.y, p.facing, 26);
        }
      }
    }

    // Flame Charge Wave seal
    if (this.sealIds.has('f_charge_wave')) {
      this.projectiles.push({
        id: this.entityIdCounter++,
        x: p.x + p.facing * 42,
        y: GROUND_Y - 36,
        vx: p.facing * 620,
        vy: 0,
        radius: 26,
        damage: this.computePlayerDamage(34, 'flame'),
        fromPlayer: true,
        parryable: false,
        color: '#ff6a2b',
        life: 1.2,
        kind: 'flame',
        hitIds: new Set(),
      });
    }
    p.burnBonus = false;
  }

  private performExecution(target: EnemyState) {
    const p = this.player;
    p.action = 'execution';
    p.actionDuration = 0.45;
    p.actionTimer = 0.45;
    p.invulnTimer = 0.7;
    p.facing = target.x >= p.x ? 1 : -1;
    p.x = target.x - p.facing * 36;
    this.executionsCount++;

    const execMult = this.sealIds.has('s_executioner') ? 1.4 : 1;
    const base = target.kind === 'boss' ? Math.round(target.maxHp * 0.22) : target.hp + 999;
    const dmg = Math.round(base * execMult);

    this.impactFrameTimer = 0.085;
    this.impactFrameColor = '#000';
    this.slowMoTimer = 0.24;
    this.shake(14);
    kageAudio.execution();
    this.callbacks.onHaptic?.('heavy');

    // Recover health & focus on execution
    const heal = this.sealIds.has('f_phoenix') ? 22 : 12;
    p.hp = Math.min(p.maxHp, p.hp + heal);
    p.focus = Math.min(100, p.focus + 22);

    this.damageEnemy(target, dmg, 0, this.getPrimarySchool(), true);
    target.posture = 0;
    if (target.hp > 0) {
      target.aiState = 'recover';
      target.aiTimer = 0.65;
    }

    this.showFloating(target.x, target.y - target.h - 24, 'إعدام!', '#ffd85e', 24);
    this.spawnRing(target.x, target.y - target.h * 0.5, '#ffd85e', 105);
    this.spawnInkBurst(target.x, target.y - target.h * 0.5, '#ff1f38', 20, 380);

    // Synergy or Phoenix flame burst
    if (this.sealIds.has('f_phoenix') || this.hasSynergy('syn_eclipse_ash')) {
      this.inkPools.push({
        x: target.x,
        width: 170,
        life: 3.6,
        maxLife: 3.6,
        damagePerSec: 18,
        kind: 'flame',
      });
    }
  }

  private triggerOugi() {
    const p = this.player;
    p.focus = 0;
    p.action = 'ougi';
    p.actionDuration = 0.52;
    p.actionTimer = 0.52;
    p.invulnTimer = 0.85;

    const school = this.getPrimarySchool();
    this.impactFrameTimer = 0.11;
    this.impactFrameColor = '#fff';
    this.slowMoTimer = 0.3;
    this.shake(16);
    kageAudio.ougi();
    this.callbacks.onHaptic?.('heavy');

    const title = school === 'lightning' ? 'رعد السماء!' : school === 'flame' ? 'لهب الكسوف!' : 'مائة ظلّ!';
    const color = school === 'lightning' ? '#6ec8ff' : school === 'flame' ? '#ff5733' : '#d27bff';
    this.showFloating(p.x, p.y - 115, title, color, 26);

    for (const e of this.enemies) {
      if (e.aiState === 'dead') continue;
      if (Math.abs(e.x - p.x) < 520) {
        const dmg = this.computePlayerDamage(school === 'flame' ? 115 : 95, school);
        this.damageEnemy(e, dmg, 65, school, true);
        if (school === 'lightning') this.spawnBolt(e.x, e.y - 50);
        if (school === 'flame') e.burnTimer = 4.5;
      }
    }
    this.spawnRing(p.x, p.y - 44, color, 210);
    if (this.hasSynergy('syn_eclipse_ash')) {
      this.inkPools.push({ x: p.x, width: 320, life: 4, maxLife: 4, damagePerSec: 22, kind: 'flame' });
    }
  }

  private triggerHeal() {
    const p = this.player;
    p.flasks--;
    const healBonus = 1 + (this.save.upgrades.flasks || 0) * 0.1;
    const amount = Math.round(p.maxHp * 0.44 * healBonus);
    p.hp = Math.min(p.maxHp, p.hp + amount);
    p.action = 'heal';
    p.actionDuration = 0.28;
    p.actionTimer = 0.28;
    p.vx = 0;
    kageAudio.heal();
    this.spawnRing(p.x, p.y - 38, '#4be3a0', 62);
    this.showFloating(p.x, p.y - 94, `+${amount}`, '#54f0ab', 20);
  }

  private queueShadowEcho(x: number, y: number, facing: 1 | -1, damage: number) {
    this.player.shadowEchoPending = true;
    this.player.shadowEchoTimer = 0.24;
    this.player.shadowEchoX = x;
    this.player.shadowEchoY = y;
    this.player.shadowEchoFacing = facing;
    this.player.shadowEchoDamage = damage;
  }

  private executeShadowEcho() {
    const p = this.player;
    this.afterimages.push({
      x: p.shadowEchoX,
      y: p.shadowEchoY,
      facing: p.shadowEchoFacing,
      action: 'attack3',
      color: '#c06bff',
      life: 0.28,
      maxLife: 0.28,
    });
    kageAudio.slash(1.45);
    for (const e of this.enemies) {
      if (e.aiState !== 'dead' && Math.abs(e.x - p.shadowEchoX) < 120) {
        this.damageEnemy(e, this.computePlayerDamage(p.shadowEchoDamage, 'shadow'), 14, 'shadow', false);
        if (this.hasSynergy('syn_ghost_bolt')) {
          this.spawnBolt(e.x, e.y - 40);
          this.damageEnemy(e, this.computePlayerDamage(16, 'lightning'), 10, 'lightning', false);
        }
      }
    }
  }

  private damageEnemy(e: EnemyState, dmg: number, postureDmg: number, school: SchoolId, heavy: boolean) {
    if (e.aiState === 'dead') return;

    e.hp = Math.max(0, e.hp - dmg);
    e.hurtFlash = 0.12;
    e.recoilTimer = heavy ? 0.18 : 0.11;
    e.squashX = heavy ? 0.78 : 0.88;
    e.squashY = heavy ? 1.18 : 1.08;
    if (e.kind !== 'boss') {
      e.vx = this.player.facing * (heavy ? 240 : 120);
    }
    e.postureDecayDelay = 2.1;

    // Contact-point sparks right between blade & armor
    const contactX = (this.player.x + e.x) * 0.5;
    const contactY = e.y - e.h * 0.56;
    this.spawnSparks(contactX, contactY, heavy ? '#ffe280' : '#ffd1dc', heavy ? 11 : 6);

    // Flame seal applies burning
    if (this.sealIds.has('f_ember_blade') && school === 'flame') {
      e.burnTimer = Math.max(e.burnTimer, 3.2);
    }

    // Combo & focus build
    this.comboCount++;
    this.comboDecayTimer = 3.2;
    const focusMult = 1 + (this.save.upgrades.focus || 0) * 0.12;
    this.player.focus = Math.min(100, this.player.focus + (heavy ? 9 : 5) * focusMult);

    if (e.aiState !== 'stunned') {
      const postureBonus = this.sealIds.has('f_crimson_guard') ? 1.25 : 1;
      e.posture = Math.min(e.maxPosture, e.posture + postureDmg * postureBonus);
      if (e.posture >= e.maxPosture) {
        this.breakEnemyPosture(e);
      }
    }

    this.hitstopTimer = Math.max(this.hitstopTimer, heavy ? 0.065 : 0.032);
    this.shake(heavy ? 7 : 3);
    kageAudio.hit(heavy);
    this.callbacks.onHaptic?.(heavy ? 'medium' : 'light');

    const color = heavy ? '#ffd85e' : '#ffffff';
    this.showFloating(e.x + (Math.random() - 0.5) * 28, e.y - e.h + 10, `${dmg}`, color, heavy ? 20 : 15);
    this.spawnInkBurst(e.x, e.y - e.h * 0.5, e.kind === 'boss' ? '#ff2940' : '#090a0e', heavy ? 11 : 6, 260);
    this.addFloorMark(e.x, heavy ? 34 : 20, '#090a0e', 'splatter');

    // Boss phase transitions & Ascension 5 Last Stand Enrage
    if (e.kind === 'boss') {
      const ratio = e.hp / e.maxHp;
      if (e.phase === 1 && ratio <= 0.58) {
        e.phase = 2;
        e.aiState = 'transition';
        e.aiTimer = 0.7;
        e.telegraph = 'none';
        this.spawnRing(e.x, e.y - 56, '#ff2940', 140);
        this.shake(11);
        kageAudio.gong(0.45);
        this.showFloating(e.x, e.y - e.h - 24, 'المرحلة الثانية!', '#ff3a4d', 22);
      }
      if ((e.bossId === 'eclipse_sovereign' || e.bossId === 'true_eclipse') && e.phase === 2 && ratio <= 0.3) {
        e.phase = 3;
        e.enraged = true;
        e.aiState = 'transition';
        e.aiTimer = 0.8;
        this.spawnRing(e.x, e.y - 56, '#f2c14e', 170);
        this.shake(13);
        kageAudio.gong(0.5);
        this.showFloating(e.x, e.y - e.h - 26, 'المرحلة الأخيرة!', '#f2c14e', 24);
      }
      if (this.ascensionDef.bossLastStandEnrage && !e.enraged && ratio <= 0.16 && e.hp > 0) {
        e.enraged = true;
        this.spawnRing(e.x, e.y - 56, '#ff1f38', 130);
        this.showFloating(e.x, e.y - e.h - 26, 'غضب أخير!', '#ff1f38', 22);
      }
    }

    if (e.hp <= 0) {
      this.killEnemy(e);
    }
  }

  private breakEnemyPosture(e: EnemyState) {
    e.aiState = 'stunned';
    e.aiTimer = this.sealIds.has('s_executioner') ? 3.5 : 2.6;
    e.telegraph = 'none';
    e.vx = -e.facing * 200;
    this.slowMoTimer = 0.2;
    this.shake(10);
    kageAudio.postureBreak();
    this.callbacks.onHaptic?.('heavy');
    this.spawnRing(e.x, e.y - e.h * 0.5, '#ffd85e', 95);
    this.showFloating(e.x, e.y - e.h - 30, 'انكسر التوازن!', '#ffd85e', 21);
  }

  private killEnemy(e: EnemyState) {
    e.aiState = 'dead';
    e.deadTimer = e.kind === 'boss' ? 0.9 : 0.48;
    e.telegraph = 'none';
    this.enemiesDefeated++;
    this.spawnInkBurst(e.x, e.y - e.h * 0.5, '#09090d', e.kind === 'boss' ? 32 : 14, 360);
    this.addFloorMark(e.x, e.kind === 'boss' ? 78 : 42, '#08080b', 'splatter');

    if (e.kind === 'boss') {
      this.impactFrameTimer = 0.12;
      this.impactFrameColor = '#000';
      this.slowMoTimer = 0.36;
      this.shake(16);
      kageAudio.gong(0.6);
      this.bossDefeatedDelay = 1.45;
      this.showFloating(e.x, e.y - e.h - 24, 'تم إسقاط الخصم!', '#ffd85e', 24);
      // Clear lingering projectiles / swords
      this.projectiles = [];
      this.fallingSwords = [];
    }
  }

  private updateEnemies(dt: number) {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.animTime += dt;
      e.squashX += (1 - e.squashX) * Math.min(1, dt * 14);
      e.squashY += (1 - e.squashY) * Math.min(1, dt * 14);
      if (e.recoilTimer > 0) e.recoilTimer -= dt;
      if (e.hurtFlash > 0) e.hurtFlash -= dt;
      if (e.buffedTimer > 0) e.buffedTimer -= dt;
      if (e.lastPlayerDashPunishCd > 0) e.lastPlayerDashPunishCd -= dt;

      if (e.burnTimer > 0 && e.aiState !== 'dead') {
        e.burnTimer -= dt;
        e.burnTickTimer -= dt;
        if (e.burnTickTimer <= 0) {
          e.burnTickTimer = 0.55;
          const bd = 8;
          e.hp = Math.max(1, e.hp - bd);
          this.showFloating(e.x, e.y - e.h + 16, `${bd}`, '#ff8c42', 12);
        }
      }

      if (e.aiState === 'dead') {
        e.deadTimer -= dt;
        if (e.deadTimer <= 0) this.enemies.splice(i, 1);
        continue;
      }

      // Posture gradual decay
      if (e.aiState !== 'stunned') {
        if (e.postureDecayDelay > 0) e.postureDecayDelay -= dt;
        else if (e.posture > 0) e.posture = Math.max(0, e.posture - 8 * dt);
      }

      if (e.aiState === 'stunned' || e.aiState === 'transition') {
        e.aiTimer -= dt;
        e.vx *= 0.85;
        e.x = Math.max(70, Math.min(WORLD_WIDTH - 70, e.x + e.vx * dt));
        if (e.aiTimer <= 0) {
          if (e.aiState === 'stunned') e.posture = e.maxPosture * 0.25;
          e.aiState = 'approach';
          e.attackCooldown = 0.55;
        }
        continue;
      }

      if (e.kind === 'boss') {
        this.updateBossAI(e, dt);
      } else {
        this.updateRegularEnemyAI(e, dt);
      }

      e.x = Math.max(70, Math.min(WORLD_WIDTH - 70, e.x + e.vx * dt));
    }
  }

  private updateRegularEnemyAI(e: EnemyState, dt: number) {
    const p = this.player;
    const dx = p.x - e.x;
    const absDx = Math.abs(dx);
    const dir = dx >= 0 ? 1 : -1;
    const enragedSpeed = e.buffedTimer > 0 || e.isElite ? 1.24 : 1;
    if (e.attackCooldown > 0) e.attackCooldown -= dt;

    if (e.aiState === 'windup') {
      e.telegraphElapsed += dt;
      e.vx *= 0.8;
      if (e.telegraphElapsed >= e.telegraphDuration) {
        e.aiState = 'active';
        e.aiTimer = 0.16;
        e.attackHitPlayer = false;
        if (e.kind === 'archer') {
          this.fireEnemyProjectile(e, 'arrow', dir * 560, 0, 14, true, '#ffcf70');
          kageAudio.slash(1.7);
        } else {
          e.vx = e.facing * (e.kind === 'assassin' ? 540 : e.kind === 'brute' ? 190 : 280);
          kageAudio.slash(e.kind === 'brute' ? 0.65 : 1.0);
        }
      }
      return;
    }

    if (e.aiState === 'active') {
      e.aiTimer -= dt;
      if (!e.attackHitPlayer && e.kind !== 'archer') {
        const hitRange = e.kind === 'brute' ? 98 : 76;
        if (absDx < hitRange && Math.abs(p.y - e.y) < 88) {
          e.attackHitPlayer = true;
          const dmg = e.kind === 'brute' ? 22 : e.kind === 'assassin' ? 16 : 13;
          this.resolveEnemyHitOnPlayer(e, dmg, e.telegraph === 'parry', e.attackName || 'ضربة العدو');
        }
      }
      if (e.aiTimer <= 0) {
        e.aiState = 'recover';
        e.aiTimer = e.kind === 'brute' ? 0.72 : 0.48;
        e.telegraph = 'none';
      }
      return;
    }

    if (e.aiState === 'recover') {
      e.aiTimer -= dt;
      e.vx *= 0.8;
      if (e.aiTimer <= 0) {
        e.aiState = 'approach';
        e.attackCooldown = (0.75 + Math.random() * 0.5) / enragedSpeed;
      }
      return;
    }

    // Approach / Positioning
    e.facing = dir;
    if (e.kind === 'drummer') {
      if (absDx < 240) e.vx = -dir * 110;
      else if (absDx > 390) e.vx = dir * 130;
      else e.vx *= 0.8;
      if (e.attackCooldown <= 0) {
        e.attackCooldown = 4.2;
        kageAudio.taikoPulse(0.95);
        this.spawnRing(e.x, e.y - 36, '#ff9f43', 180);
        for (const ally of this.enemies) {
          if (ally.id !== e.id && ally.aiState !== 'dead') ally.buffedTimer = 5.0;
        }
        this.showFloating(e.x, e.y - 84, 'تعزيز الحرب!', '#ffbe55', 14);
      }
      return;
    }

    if (e.kind === 'archer') {
      if (absDx < 220) e.vx = -dir * 140;
      else if (absDx > 480) e.vx = dir * 160;
      else e.vx *= 0.8;
      if (e.attackCooldown <= 0 && absDx < 620) {
        e.aiState = 'windup';
        e.telegraph = 'parry';
        e.telegraphDuration = 0.62 * this.ascensionDef.telegraphMult;
        e.telegraphElapsed = 0;
        e.attackName = 'سهم';
        kageAudio.telegraph('parry');
      }
      return;
    }

    const desiredRange = e.kind === 'brute' ? 100 : e.kind === 'assassin' ? 150 : 92;
    if (absDx > desiredRange) {
      const spd = (e.kind === 'assassin' ? 260 : e.kind === 'brute' ? 145 : 195) * enragedSpeed;
      e.vx = dir * spd;
    } else {
      e.vx *= 0.78;
    }

    if (e.attackCooldown <= 0 && absDx < (e.kind === 'assassin' ? 210 : 128)) {
      e.aiState = 'windup';
      const unblockable = e.kind === 'brute' && (this.ascensionDef.extraEnemyMove || Math.random() < 0.45);
      e.telegraph = unblockable ? 'unblockable' : 'parry';
      e.telegraphDuration = (e.kind === 'brute' ? 0.64 : e.kind === 'assassin' ? 0.42 : 0.48) * this.ascensionDef.telegraphMult;
      e.telegraphElapsed = 0;
      e.attackName = unblockable ? 'ضربة الأرض القرمزية' : 'الطعنة المستقيمة';
      kageAudio.telegraph(e.telegraph);
    }
  }

  private updateBossAI(e: EnemyState, dt: number) {
    const p = this.player;
    const dx = p.x - e.x;
    const absDx = Math.abs(dx);
    const dir = dx >= 0 ? 1 : -1;
    const spdScale = (e.enraged ? 1.28 : e.phase >= 2 ? 1.16 : 1) * (1 + (this.ascensionDef.level - 1) * 0.04);
    const teleScale = this.ascensionDef.telegraphMult * (e.enraged ? 0.86 : 1);

    if (e.attackCooldown > 0) e.attackCooldown -= dt;

    // Ascension 5 Anti-Dash Punish
    if (this.ascensionDef.antiDashPunish && p.dashCountRecent >= 3 && e.lastPlayerDashPunishCd <= 0 && e.aiState === 'approach') {
      e.lastPlayerDashPunishCd = 5.5;
      e.aiState = 'windup';
      e.facing = dir;
      e.telegraph = 'unblockable';
      e.telegraphDuration = 0.36;
      e.telegraphElapsed = 0;
      e.attackName = 'قطع الكسوف';
      e.attackComboTotal = 1;
      e.attackComboStep = 0;
      kageAudio.telegraph('unblockable');
      this.showFloating(e.x, e.y - e.h - 24, 'كشف الاندفاع!', '#ff3a4d', 15);
      return;
    }

    if (e.aiState === 'windup') {
      e.telegraphElapsed += dt;
      e.vx *= 0.82;
      if (e.telegraphElapsed >= e.telegraphDuration) {
        e.aiState = 'active';
        e.aiTimer = 0.22;
        e.attackHitPlayer = false;
        this.performBossActiveStrike(e, dir);
      }
      return;
    }

    if (e.aiState === 'active') {
      e.aiTimer -= dt;
      if (!e.attackHitPlayer && e.attackName !== 'سيوف الخسوف' && e.attackName !== 'سيل الرماد') {
        const range = e.bossId === 'iron_colossus' ? 132 : 112;
        if (absDx < range && Math.abs(p.y - e.y) < 106) {
          e.attackHitPlayer = true;
          const baseDmg = e.bossId === 'iron_colossus' ? 24 : e.bossId === 'true_eclipse' ? 26 : 19;
          this.resolveEnemyHitOnPlayer(e, baseDmg, e.telegraph === 'parry', e.attackName);
        }
      }
      if (e.aiTimer <= 0) {
        // Multi-hit combos (e.g., Twin Dancer 3-hit flurry or True Eclipse chains)
        if (e.attackComboStep + 1 < e.attackComboTotal) {
          e.attackComboStep++;
          e.aiState = 'windup';
          e.facing = dir;
          e.telegraph = 'parry';
          e.telegraphDuration = 0.27 * teleScale;
          e.telegraphElapsed = 0;
          kageAudio.telegraph('parry');
          return;
        }
        e.aiState = 'recover';
        e.aiTimer = (e.enraged ? 0.42 : 0.62) / (e.phase >= 2 ? 1.12 : 1);
        e.telegraph = 'none';
      }
      return;
    }

    if (e.aiState === 'recover') {
      e.aiTimer -= dt;
      e.vx *= 0.82;
      if (e.aiTimer <= 0) {
        e.aiState = 'approach';
        e.attackCooldown = (0.55 + Math.random() * 0.35) / spdScale;
      }
      return;
    }

    // Approach
    e.facing = dir;
    const stopDist = e.bossId === 'iron_colossus' ? 145 : 122;
    if (absDx > stopDist) {
      e.vx = dir * (e.bossId === 'twin_dancer' || e.bossId === 'mirage_self' ? 280 : 185) * spdScale;
    } else {
      e.vx *= 0.78;
    }

    if (e.attackCooldown <= 0) {
      this.pickNextBossPattern(e, teleScale, absDx);
    }
  }

  private pickNextBossPattern(e: EnemyState, teleScale: number, absDx: number) {
    e.patternIndex = (e.patternIndex + 1) % 3;
    e.attackComboStep = 0;
    e.attackComboTotal = 1;
    e.aiState = 'windup';
    e.telegraphElapsed = 0;

    switch (e.bossId) {
      case 'gate_warden': {
        if (e.patternIndex === 1) {
          e.attackName = 'ضربة الأرض القرمزية';
          e.telegraph = 'unblockable';
          e.telegraphDuration = 0.68 * teleScale;
        } else if (e.patternIndex === 2 && e.phase >= 2) {
          e.attackName = 'الطعنة المستقيمة';
          e.telegraph = 'parry';
          e.telegraphDuration = 0.44 * teleScale;
          e.attackComboTotal = 2;
        } else {
          e.attackName = 'الطعنة المستقيمة';
          e.telegraph = 'parry';
          e.telegraphDuration = 0.5 * teleScale;
        }
        break;
      }
      case 'twin_dancer': {
        if (e.patternIndex === 0 || absDx < 220) {
          e.attackName = 'سلسلة النصلين';
          e.telegraph = 'parry';
          e.telegraphDuration = 0.42 * teleScale;
          e.attackComboTotal = e.phase >= 2 ? 3 : 2;
        } else {
          e.attackName = 'الهبوط القرمزي';
          e.telegraph = 'unblockable';
          e.telegraphDuration = 0.58 * teleScale;
        }
        break;
      }
      case 'iron_colossus': {
        if (e.patternIndex === 0) {
          e.attackName = 'مطرقة الزلزال';
          e.telegraph = 'unblockable';
          e.telegraphDuration = 0.72 * teleScale;
        } else if (e.patternIndex === 1) {
          e.attackName = 'سيل الرماد';
          e.telegraph = 'unblockable';
          e.telegraphDuration = 0.56 * teleScale;
        } else {
          e.attackName = 'الطعنة المستقيمة';
          e.telegraph = 'parry';
          e.telegraphDuration = 0.54 * teleScale;
        }
        break;
      }
      case 'mirage_self': {
        if (e.patternIndex === 1) {
          e.attackName = 'قطع الكسوف';
          e.telegraph = 'unblockable';
          e.telegraphDuration = 0.48 * teleScale;
        } else {
          e.attackName = 'ضربة السراب';
          e.telegraph = 'parry';
          e.telegraphDuration = 0.4 * teleScale;
          e.attackComboTotal = e.phase >= 2 ? 3 : 2;
        }
        break;
      }
      case 'eclipse_sovereign':
      case 'true_eclipse': {
        if (e.patternIndex === 0) {
          e.attackName = 'سيوف الخسوف';
          e.telegraph = 'unblockable';
          e.telegraphDuration = 0.52 * teleScale;
        } else if (e.patternIndex === 1) {
          e.attackName = 'سلسلة النصلين';
          e.telegraph = 'parry';
          e.telegraphDuration = 0.36 * teleScale;
          e.attackComboTotal = e.bossId === 'true_eclipse' || e.phase >= 3 ? 3 : 2;
        } else {
          e.attackName = 'قطع الكسوف';
          e.telegraph = 'unblockable';
          e.telegraphDuration = 0.48 * teleScale;
        }
        break;
      }
    }
    kageAudio.telegraph(e.telegraph === 'unblockable' ? 'unblockable' : 'parry');
  }

  private performBossActiveStrike(e: EnemyState, dir: 1 | -1) {
    kageAudio.slash(e.bossId === 'iron_colossus' ? 0.6 : 0.92);
    this.shake(e.telegraph === 'unblockable' ? 7 : 4);

    if (e.attackName === 'ضربة الأرض القرمزية' || e.attackName === 'مطرقة الزلزال') {
      this.fireEnemyProjectile(e, 'shockwave', dir * 480, 0, 22, false, '#ff2e44');
      if (e.phase >= 2 || e.attackName === 'مطرقة الزلزال') {
        this.fireEnemyProjectile(e, 'shockwave', -dir * 420, 0, 18, false, '#ff5c38');
      }
      this.addFloorMark(e.x, 82, '#14080a', 'crack');
      if (this.ascensionDef.cursedInkPools) {
        this.inkPools.push({ x: e.x + dir * 130, width: 120, life: 5.5, maxLife: 5.5, damagePerSec: 16, kind: 'cursed' });
      }
    } else if (e.attackName === 'سيل الرماد') {
      for (let k = -1; k <= 1; k++) {
        this.fallingSwords.push({
          id: this.entityIdCounter++,
          x: Math.max(100, Math.min(WORLD_WIDTH - 100, this.player.x + k * 140)),
          targetY: GROUND_Y,
          y: -40,
          warnTimer: 0.72,
          warnDuration: 0.72,
          falling: false,
          impacted: false,
          life: 1.5,
          damage: 20,
          color: '#ff6a33',
        });
      }
    } else if (e.attackName === 'سيوف الخسوف') {
      const count = e.bossId === 'true_eclipse' || e.phase >= 3 ? 5 : 3;
      const startX = Math.max(160, this.player.x - (count - 1) * 75);
      for (let s = 0; s < count; s++) {
        this.fallingSwords.push({
          id: this.entityIdCounter++,
          x: Math.min(WORLD_WIDTH - 120, startX + s * 150 + (Math.random() - 0.5) * 30),
          targetY: GROUND_Y,
          y: -60,
          warnTimer: 0.76 + s * 0.14,
          warnDuration: 0.76 + s * 0.14,
          falling: false,
          impacted: false,
          life: 1.6,
          damage: e.bossId === 'true_eclipse' ? 25 : 21,
          color: e.bossId === 'true_eclipse' ? '#f2c14e' : '#ff2339',
        });
      }
    } else {
      // Lunge forward melee
      const lunge = e.bossId === 'twin_dancer' || e.bossId === 'mirage_self' || e.bossId === 'true_eclipse' ? 620 : 380;
      e.vx = dir * lunge;
      this.slashArcs.push({
        x: e.x + dir * 24,
        y: e.y - e.h * 0.55,
        radius: e.bossId === 'iron_colossus' ? 92 : 76,
        startAngle: -1.1,
        endAngle: 1.0,
        facing: dir,
        color: e.telegraph === 'unblockable' ? '#ff1f38' : '#e6ebf0',
        coreColor: '#ffffff',
        life: 0.18,
        maxLife: 0.18,
        width: 16,
      });
    }

    if (e.phase >= 2 && (e.bossId === 'twin_dancer' || e.bossId === 'mirage_self')) {
      e.cloneActive = true;
      e.cloneX = e.x - dir * 160;
      e.cloneY = e.y;
    }
  }

  private resolveEnemyHitOnPlayer(attacker: EnemyState | null, rawDmg: number, parryable: boolean, attackName: string) {
    const p = this.player;
    if (p.invulnTimer > 0 || p.action === 'execution' || p.action === 'ougi') return;

    // Check PERFECT PARRY!
    if (parryable && (p.action === 'parry' || p.action === 'parry_success')) {
      this.onPerfectParry(attacker, attackName);
      return;
    }

    const dmg = Math.max(4, Math.round(rawDmg * this.ascensionDef.enemyDmgMult));
    p.hp = Math.max(0, p.hp - dmg);
    p.hurtFlash = 0.22;
    p.invulnTimer = 0.55;
    p.vx = attacker ? (p.x >= attacker.x ? 1 : -1) * 260 : -p.facing * 200;
    this.damageTaken += dmg;
    this.comboCount = 0;
    this.hitstopTimer = 0.055;
    this.shake(9);
    kageAudio.hurt();
    this.callbacks.onHaptic?.('heavy');
    this.showFloating(p.x, p.y - 84, `-${dmg}`, '#ff3b4d', 19);
    this.spawnInkBurst(p.x, p.y - 40, '#ff1f38', 12, 240);

    if (p.hp <= 0) {
      this.handlePlayerDeath(attacker?.nameAr || 'خطر الساحة', attackName);
    }
  }

  private onPerfectParry(attacker: EnemyState | null, _attackName: string) {
    const p = this.player;
    p.action = 'parry_success';
    p.actionTimer = 0.24;
    p.invulnTimer = 0.3;
    p.parryCooldown = 0.06; // Reward consecutive parries! (Sekiro flurry bliss)
    this.parriesSuccess++;
    this.comboCount++;
    this.comboDecayTimer = 3.5;

    const focusGain = (this.sealIds.has('s_focus_leech') ? 22 : 12) * (1 + (this.save.upgrades.focus || 0) * 0.12);
    p.focus = Math.min(100, p.focus + focusGain);
    if (this.sealIds.has('s_focus_leech')) {
      p.hp = Math.min(p.maxHp, p.hp + 5);
    }

    this.slowMoTimer = 0.24;
    this.hitstopTimer = 0.07;
    this.shake(9);
    kageAudio.parryPerfect();
    this.callbacks.onHaptic?.('medium');

    this.spawnRing(p.x + p.facing * 22, p.y - 42, '#ffe280', 84);
    this.spawnSparks(p.x + p.facing * 22, p.y - 42, '#ffe280', 18);
    this.showFloating(p.x, p.y - 102, 'صدّ مثالي!', '#ffe280', 22);

    if (attacker && attacker.aiState !== 'dead') {
      const postureReward = (attacker.kind === 'boss' ? 38 : 52) * this.ascensionDef.parryPostureRewardMult * (this.sealIds.has('f_crimson_guard') ? 1.25 : 1);
      const riposteDmg = Math.round(14 * this.ascensionDef.parryDamageMult);
      attacker.posture = Math.min(attacker.maxPosture, attacker.posture + postureReward);
      attacker.hp = Math.max(1, attacker.hp - riposteDmg);
      attacker.vx = -attacker.facing * 180;
      if (attacker.posture >= attacker.maxPosture) {
        this.breakEnemyPosture(attacker);
      }
      // Shadow echo on parry
      if (this.sealIds.has('s_echo_strike')) {
        this.queueShadowEcho(attacker.x - p.facing * 26, attacker.y, p.facing, 20);
      }
    }

    // Lightning Parry Chain seal
    if (this.sealIds.has('l_parry_chain')) {
      for (const e of this.enemies) {
        if (e.aiState !== 'dead' && Math.abs(e.x - p.x) < 280) {
          this.spawnBolt(e.x, e.y - 42);
          this.damageEnemy(e, this.computePlayerDamage(22, 'lightning'), 16, 'lightning', false);
        }
      }
    }
  }

  private fireEnemyProjectile(
    e: EnemyState,
    kind: Projectile['kind'],
    vx: number,
    vy: number,
    damage: number,
    parryable: boolean,
    color: string,
  ) {
    this.projectiles.push({
      id: this.entityIdCounter++,
      x: e.x + e.facing * 28,
      y: kind === 'shockwave' ? GROUND_Y - 12 : e.y - e.h * 0.56,
      vx,
      vy,
      radius: kind === 'shockwave' ? 22 : 10,
      damage,
      fromPlayer: false,
      parryable,
      color,
      life: 3.0,
      kind,
    });
  }

  private updateProjectiles(dt: number) {
    const p = this.player;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life -= dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      if (pr.life <= 0 || pr.x < 20 || pr.x > WORLD_WIDTH - 20) {
        this.projectiles.splice(i, 1);
        continue;
      }

      if (pr.fromPlayer) {
        for (const e of this.enemies) {
          if (e.aiState !== 'dead' && !pr.hitIds?.has(e.id) && Math.abs(e.x - pr.x) < e.w * 0.65 + pr.radius && Math.abs(e.y - e.h * 0.5 - pr.y) < e.h * 0.6 + pr.radius) {
            pr.hitIds?.add(e.id);
            this.damageEnemy(e, pr.damage, 16, pr.kind === 'flame' ? 'flame' : 'lightning', true);
          }
        }
      } else {
        const hitPlayer =
          Math.abs(p.x - pr.x) < 28 + pr.radius &&
          (pr.kind === 'shockwave' ? p.y > GROUND_Y - 46 : Math.abs(p.y - 40 - pr.y) < 38 + pr.radius);

        if (hitPlayer) {
          if (pr.parryable && (p.action === 'parry' || p.action === 'parry_success')) {
            // Deflect projectile back!
            pr.fromPlayer = true;
            pr.vx = -pr.vx * 1.45;
            pr.damage = 38;
            pr.hitIds = new Set();
            pr.color = '#ffe280';
            this.onPerfectParry(null, 'سهم');
          } else if (p.invulnTimer <= 0) {
            this.resolveEnemyHitOnPlayer(null, pr.damage, false, pr.kind === 'arrow' ? 'سهم' : 'ضربة الأرض القرمزية');
            this.projectiles.splice(i, 1);
          }
        }
      }
    }
  }

  private updateFallingSwords(dt: number) {
    const p = this.player;
    for (let i = this.fallingSwords.length - 1; i >= 0; i--) {
      const sw = this.fallingSwords[i];
      if (!sw.falling) {
        sw.warnTimer -= dt;
        if (sw.warnTimer <= 0) {
          sw.falling = true;
          sw.y = 40;
          kageAudio.slash(1.2);
        }
      } else if (!sw.impacted) {
        sw.y += 1650 * dt;
        if (sw.y >= sw.targetY) {
          sw.y = sw.targetY;
          sw.impacted = true;
          this.shake(5);
          kageAudio.hit(true);
          this.spawnInkBurst(sw.x, GROUND_Y, sw.color, 9, 210);
          this.addFloorMark(sw.x, 26, '#0c0608', 'crack');
          if (Math.abs(p.x - sw.x) < 34 && p.y > GROUND_Y - 76 && p.invulnTimer <= 0) {
            this.resolveEnemyHitOnPlayer(null, sw.damage, false, 'سيوف الخسوف');
          }
        }
      } else {
        sw.life -= dt;
        if (sw.life <= 0) this.fallingSwords.splice(i, 1);
      }
    }
  }

  private updateInkPools(dt: number) {
    const p = this.player;
    for (let i = this.inkPools.length - 1; i >= 0; i--) {
      const pool = this.inkPools[i];
      pool.life -= dt;
      if (pool.life <= 0) {
        this.inkPools.splice(i, 1);
        continue;
      }
      if (pool.kind === 'cursed') {
        if (Math.abs(p.x - pool.x) < pool.width * 0.48 && p.y >= GROUND_Y - 10 && p.invulnTimer <= 0) {
          p.hp = Math.max(0, p.hp - pool.damagePerSec * dt);
          this.damageTaken += pool.damagePerSec * dt;
          if (p.hp <= 0) this.handlePlayerDeath('الحبر المسموم', 'بقعة الحبر');
        }
      } else {
        for (const e of this.enemies) {
          if (e.aiState !== 'dead' && Math.abs(e.x - pool.x) < pool.width * 0.5) {
            e.hp = Math.max(1, e.hp - pool.damagePerSec * dt);
            e.posture = Math.min(e.maxPosture, e.posture + 10 * dt);
          }
        }
      }
    }
  }

  private handleBossCleared() {
    const bossId = this.activeBossId;
    if (!bossId) return;

    const prevBossRec = this.save.bosses[bossId];
    const isNoHit = this.damageTaken === 0;
    const nextNoHit = isNoHit && !prevBossRec.noHitAscensions.includes(this.ascensionDef.level)
      ? [...prevBossRec.noHitAscensions, this.ascensionDef.level]
      : prevBossRec.noHitAscensions;

    const updatedBosses = {
      ...this.save.bosses,
      [bossId]: {
        wins: prevBossRec.wins + 1,
        bestTimeSec: prevBossRec.bestTimeSec === null ? this.runTimeSec : Math.min(prevBossRec.bestTimeSec, this.runTimeSec),
        noHitAscensions: nextNoHit,
        unlockedDojo: true,
      },
    };

    this.save = { ...this.save, bosses: updatedBosses };

    // Dojo victory returns cleanly to victory screen
    if (this.mode === 'dojo') {
      const shards = this.computeShards(40);
      this.shardsEarnedThisRun = shards;
      this.save = { ...this.save, inkShards: this.save.inkShards + shards };
      persistMasterySave(this.save);
      this.victoryRank = isNoHit ? 'S+' : this.damageTaken < 40 ? 'S' : 'A';
      this.phase = 'victory';
      this.callbacks.onSaveUpdate(this.save);
      this.emitHud();
      return;
    }

    // Ascension 5 secret boss right after Eclipse Sovereign!
    if (bossId === 'eclipse_sovereign' && this.ascensionDef.secretFinalBoss && !this.secretTriggered) {
      this.secretTriggered = true;
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + Math.round(this.player.maxHp * 0.4));
      this.spawnBoss('true_eclipse');
      return;
    }

    // Final campaign victory!
    if (this.stationIndex >= STATIONS.length - 1) {
      this.completeCampaignVictory(bossId === 'true_eclipse');
      return;
    }

    // Open Shrine between stations (choose 1 of 3 seals + route)
    this.openShrine(this.stationIndex + 1);
  }

  private openShrine(nextStationIdx: number) {
    const available = SEALS.filter((s) => !this.sealIds.has(s.id));
    const shuffled = [...available].sort(() => Math.random() - 0.5).slice(0, 3);
    this.shrineChoice = {
      seals: shuffled,
      eliteRouteUnlocked: nextStationIdx >= 1,
      canHeal: this.ascensionDef.healPerShrine > 0,
      healAmount: this.ascensionDef.healPerShrine,
      nextStationIndex: nextStationIdx,
    };
    this.phase = 'shrine';
    kageAudio.shrineChime();
    this.emitHud();
  }

  private completeCampaignVictory(beatSecret: boolean) {
    const noHit = this.damageTaken === 0;
    const parryRate = this.parriesAttempted > 0 ? this.parriesSuccess / this.parriesAttempted : 0;
    const rank: HudSnapshot['victoryRank'] = noHit
      ? 'S+'
      : this.damageTaken < 60 && parryRate >= 0.45
        ? 'S'
        : this.damageTaken < 140
          ? 'A'
          : this.damageTaken < 240
            ? 'B'
            : 'C';

    this.victoryRank = rank;
    this.secretDefeated = beatSecret;

    const shards = this.computeShards(180 + (beatSecret ? 220 : 0) + (noHit ? 140 : 0));
    this.shardsEarnedThisRun = shards;

    let unlockedNew: number | null = null;
    if (this.ascensionDef.level === this.save.unlockedAscension && this.save.unlockedAscension < 5) {
      unlockedNew = this.save.unlockedAscension + 1;
    }

    const prevClear = this.save.ascensionClears[this.ascensionDef.level] || { wins: 0, bestTimeSec: null, noHit: false };

    this.save = {
      ...this.save,
      inkShards: this.save.inkShards + shards,
      totalWins: this.save.totalWins + 1,
      unlockedAscension: (unlockedNew ? (unlockedNew as 1 | 2 | 3 | 4 | 5) : this.save.unlockedAscension),
      bestAscensionCleared: Math.max(this.save.bestAscensionCleared, this.ascensionDef.level),
      bestRank: rankWeight(rank) > rankWeight(this.save.bestRank) ? rank : this.save.bestRank,
      secretBossDefeated: this.save.secretBossDefeated || beatSecret,
      ascensionClears: {
        ...this.save.ascensionClears,
        [this.ascensionDef.level]: {
          wins: prevClear.wins + 1,
          bestTimeSec: prevClear.bestTimeSec === null ? this.runTimeSec : Math.min(prevClear.bestTimeSec, this.runTimeSec),
          noHit: prevClear.noHit || noHit,
        },
      },
    };
    this.unlockedNewAscension = unlockedNew;
    persistMasterySave(this.save);
    this.callbacks.onSaveUpdate(this.save);
    kageAudio.shrineChime();
    this.phase = 'victory';
    this.emitHud();
  }

  private handlePlayerDeath(killerAr: string, attackName: string) {
    this.player.action = 'dead';
    this.deathKillerAr = killerAr;
    this.deathAttackAr = attackName;
    this.deathHintAr = DEATH_HINTS[attackName] || DEATH_HINTS.default;

    const shards = this.computeShards(20 + this.stationIndex * 22 + this.enemiesDefeated * 3);
    this.shardsEarnedThisRun = shards;
    this.save = {
      ...this.save,
      totalDeaths: this.save.totalDeaths + 1,
      inkShards: this.save.inkShards + shards,
    };
    persistMasterySave(this.save);
    this.callbacks.onSaveUpdate(this.save);
    this.phase = 'dead';
    kageAudio.gong(0.55);
    this.emitHud();
  }

  private computeShards(base: number): number {
    const resBonus = 1 + (this.save.upgrades.resilience || 0) * 0.15;
    return Math.round(base * this.ascensionDef.shardRewardMult * resBonus);
  }

  private updateScarf(dt: number) {
    const p = this.player;
    const anchorX = p.x - p.facing * 8;
    const anchorY = p.y - 58;
    p.scarf[0].x = anchorX;
    p.scarf[0].y = anchorY;
    const windX = -p.facing * 120 - p.vx * 0.25 + Math.sin(this.simTime * 6) * 45;
    for (let i = 1; i < p.scarf.length; i++) {
      const prev = p.scarf[i - 1];
      const cur = p.scarf[i];
      cur.x += windX * dt * 0.6;
      cur.y += (Math.sin(this.simTime * 9 + i) * 35 + 22) * dt;
      const dx = cur.x - prev.x;
      const dy = cur.y - prev.y;
      const dist = Math.hypot(dx, dy) || 1;
      const segLen = 9;
      if (dist > segLen) {
        cur.x = prev.x + (dx / dist) * segLen;
        cur.y = prev.y + (dy / dist) * segLen;
      }
    }
  }

  private updateWeather(dt: number) {
    const type = this.ascensionDef.stormLightning ? 'rain' : STATIONS[this.stationIndex].weather;
    for (const d of this.weather) {
      if (type === 'rain') {
        d.x += d.vx * dt * 2.2;
        d.y += d.vy * dt * 2.2;
      } else if (type === 'petals') {
        d.x += (d.vx * 0.55 + Math.sin(this.simTime * 2 + d.phase) * 32) * dt;
        d.y += d.vy * 0.28 * dt;
      } else if (type === 'ash' || type === 'eclipse') {
        d.x += Math.sin(this.simTime + d.phase) * 28 * dt;
        d.y -= d.vy * 0.22 * dt;
      } else {
        d.x += d.vx * 0.2 * dt;
        d.y += Math.sin(this.simTime + d.phase) * 18 * dt;
      }
    }
  }

  private updateParticles(dt: number) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      if (pt.kind === 'ring') {
        pt.size += pt.vx * dt;
      } else {
        pt.vy += pt.gravity * dt;
        pt.vx *= 1 - pt.drag * dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
      }
    }
  }

  private updateEffects(dt: number) {
    for (let i = this.slashArcs.length - 1; i >= 0; i--) {
      this.slashArcs[i].life -= dt;
      if (this.slashArcs[i].life <= 0) this.slashArcs.splice(i, 1);
    }
    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      this.afterimages[i].life -= dt;
      if (this.afterimages[i].life <= 0) this.afterimages.splice(i, 1);
    }
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      ft.y += ft.vy * dt;
      if (ft.life <= 0) this.floatingTexts.splice(i, 1);
    }
  }

  private updateCamera(dt: number) {
    const boss = this.getActiveBoss();
    const targetX = boss
      ? (this.player.x * 0.58 + boss.x * 0.42)
      : this.player.x + this.player.facing * 78;
    const clampedX = Math.max(380, Math.min(WORLD_WIDTH - 380, targetX));
    this.camX += (clampedX - this.camX) * Math.min(1, dt * 6.5);
  }

  private shake(mag: number) {
    this.shakeMag = Math.max(this.shakeMag, mag);
  }

  private updateShake(dt: number) {
    if (this.shakeMag > 0.2) {
      this.shakeX = (Math.random() - 0.5) * 2 * this.shakeMag;
      this.shakeY = (Math.random() - 0.5) * 2 * this.shakeMag;
      this.shakeMag *= Math.pow(0.001, dt);
    } else {
      this.shakeX = 0;
      this.shakeY = 0;
      this.shakeMag = 0;
    }
  }

  private spawnRing(x: number, y: number, color: string, endRadius: number) {
    this.particles.push({
      x,
      y,
      vx: endRadius * 3.8,
      vy: 0,
      size: 10,
      color,
      alpha: 0.9,
      life: 0.28,
      maxLife: 0.28,
      gravity: 0,
      drag: 0,
      kind: 'ring',
    });
  }

  private spawnDustPuff(x: number, y: number, dir: 1 | -1, count: number) {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 14,
        y: y - 3 - Math.random() * 6,
        vx: dir * (55 + Math.random() * 110),
        vy: -24 - Math.random() * 65,
        size: 3.5 + Math.random() * 5,
        color: '#d8d4c8',
        alpha: 0.42,
        life: 0.28 + Math.random() * 0.2,
        maxLife: 0.48,
        gravity: -40,
        drag: 3.2,
        kind: 'ink',
      });
    }
  }

  private spawnSparks(x: number, y: number, color: string, count: number) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 220 + Math.random() * 420;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 60,
        size: 3 + Math.random() * 4,
        color,
        alpha: 1,
        life: 0.26 + Math.random() * 0.18,
        maxLife: 0.44,
        gravity: 420,
        drag: 2.2,
        kind: 'line',
      });
    }
  }

  private spawnInkBurst(x: number, y: number, color: string, count: number, speed: number) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.4 + Math.random() * 0.8);
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 90,
        size: 3 + Math.random() * 5,
        color,
        alpha: 0.9,
        life: 0.3 + Math.random() * 0.25,
        maxLife: 0.55,
        gravity: 560,
        drag: 1.8,
        kind: 'ink',
      });
    }
  }

  private spawnBolt(x: number, y: number) {
    for (let i = 0; i < 6; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 24,
        y: y - i * 48,
        vx: (Math.random() - 0.5) * 160,
        vy: 380,
        size: 5,
        color: '#88dcff',
        alpha: 1,
        life: 0.18,
        maxLife: 0.18,
        gravity: 0,
        drag: 0,
        kind: 'line',
      });
    }
    this.spawnRing(x, y, '#6ec8ff', 68);
  }

  private addFloorMark(x: number, width: number, color: string, kind: FloorMark['kind']) {
    this.floorMarks.push({ x, width, alpha: 0.55, color, kind });
    if (this.floorMarks.length > 28) this.floorMarks.shift();
  }

  private showFloating(x: number, y: number, text: string, color: string, size: number) {
    this.floatingTexts.push({ x, y, vy: -52, text, color, size, life: 0.72, maxLife: 0.72 });
  }

  private showBanner(text: string, subText: string, accent: string, duration: number) {
    this.bannerText = text;
    this.bannerSubText = subText;
    this.bannerAccent = accent;
    this.bannerTimer = duration;
  }

  private render() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = this.canvas.width / dpr;
    const h = this.canvas.height / dpr;
    if (w <= 0 || h <= 0) return;

    renderKageScene(this.ctx, w, h, {
      station: STATIONS[this.stationIndex],
      ascension: this.ascensionDef,
      time: this.simTime,
      camX: this.camX,
      camY: this.camY,
      camZoom: this.camZoom,
      shakeX: this.shakeX,
      shakeY: this.shakeY,
      impactFrameTimer: this.impactFrameTimer,
      impactFrameColor: this.impactFrameColor,
      lightningFlash: this.lightningFlash,
      player: this.player,
      enemies: this.enemies,
      projectiles: this.projectiles,
      fallingSwords: this.fallingSwords,
      inkPools: this.inkPools,
      particles: this.particles,
      weather: this.weather,
      slashArcs: this.slashArcs,
      afterimages: this.afterimages,
      floatingTexts: this.floatingTexts,
      floorMarks: this.floorMarks,
      primarySchool: this.getPrimarySchool(),
      activeBoss: this.getActiveBoss(),
    });
  }

  private emitHud() {
    const station = STATIONS[this.stationIndex];
    const boss = this.getActiveBoss();

    this.callbacks.onHudUpdate({
      phase: this.phase,
      mode: this.mode,
      ascension: this.ascensionDef.level,
      stationIndex: this.stationIndex,
      stationNameAr: station.nameAr,
      waveIndex: this.waveIndex,
      totalWaves: station.waves.length,
      isBossActive: Boolean(boss),
      activeBossId: boss?.bossId || this.activeBossId,
      isEliteRoute: this.isEliteRoute,
      bossNameAr: boss?.nameAr || '',
      bossTitleAr: boss?.bossId ? BOSS_META[boss.bossId].titleAr : '',
      bossHp: boss?.hp || 0,
      bossMaxHp: boss?.maxHp || 1,
      bossPosture: boss?.posture || 0,
      bossMaxPosture: boss?.maxPosture || 1,
      bossPhase: boss?.phase || 1,
      bossEnraged: Boolean(boss?.enraged),
      bossPostureBroken: boss?.aiState === 'stunned',
      hp: Math.ceil(this.player.hp),
      maxHp: this.player.maxHp,
      focus: Math.round(this.player.focus),
      flasks: this.player.flasks,
      maxFlasks: this.player.maxFlasks,
      comboCount: this.comboCount,
      runTimeSec: this.runTimeSec,
      parriesSuccess: this.parriesSuccess,
      parriesAttempted: this.parriesAttempted,
      damageTaken: Math.round(this.damageTaken),
      enemiesDefeated: this.enemiesDefeated,
      executionsCount: this.executionsCount,
      seals: this.seals,
      activeSynergies: this.getActiveSynergies(),
      primarySchool: this.getPrimarySchool(),
      shrineChoice: this.shrineChoice,
      bannerText: this.bannerText,
      bannerSubText: this.bannerSubText,
      bannerAccent: this.bannerAccent,
      deathKillerAr: this.deathKillerAr,
      deathAttackAr: this.deathAttackAr,
      deathHintAr: this.deathHintAr,
      shardsEarnedThisRun: this.shardsEarnedThisRun,
      victoryRank: this.victoryRank,
      unlockedNewAscension: this.unlockedNewAscension,
      noHitRun: this.damageTaken === 0,
      secretDefeated: this.secretDefeated,
      isMuted: kageAudio.isMuted(),
    });
  }
}
