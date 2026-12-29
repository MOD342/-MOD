export type GamePhase =
  | 'menu'
  | 'playing'
  | 'paused'
  | 'shrine'
  | 'dojo_select'
  | 'mastery'
  | 'dead'
  | 'victory';

export type GameMode = 'campaign' | 'dojo';

export type SchoolId = 'lightning' | 'flame' | 'shadow';

export type BossId =
  | 'gate_warden'
  | 'twin_dancer'
  | 'iron_colossus'
  | 'mirage_self'
  | 'eclipse_sovereign'
  | 'true_eclipse';

export type EnemyKind =
  | 'swordsman'
  | 'archer'
  | 'brute'
  | 'assassin'
  | 'drummer';

export type TelegraphKind = 'none' | 'parry' | 'unblockable';

export interface PaletteDef {
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  horizonGlow: string;
  farMountain: string;
  midMountain: string;
  structure: string;
  groundTop: string;
  groundBody: string;
  groundEdge: string;
  accent: string;
  secondaryAccent: string;
  weatherColor: string;
  moonColor: string;
  moonGlow: string;
  fogColor: string;
  inkColor: string;
}

export interface WaveEntry {
  kind: EnemyKind;
  delay: number;
  side: 'left' | 'right';
}

export interface StationDef {
  index: number; // 0..4
  id: string;
  nameAr: string;
  subtitleAr: string;
  skillTestedAr: string;
  weather: 'rain' | 'petals' | 'ash' | 'mist' | 'eclipse';
  landmark: 'torii' | 'bridge' | 'pillars' | 'mirror' | 'throne';
  palette: PaletteDef;
  waves: WaveEntry[][];
  bossId: BossId;
  bossNameAr: string;
  bossTitleAr: string;
}

export interface AscensionDef {
  level: 1 | 2 | 3 | 4 | 5;
  numeral: string;
  nameAr: string;
  shortDescAr: string;
  changesAr: string[];
  visualShiftAr: string;
  // Mechanical multipliers & flags
  enemyHpMult: number;
  enemyDmgMult: number;
  bossHpMult: number;
  telegraphMult: number; // <1 means tighter telegraph
  parryWindowSec: number;
  parryPostureRewardMult: number;
  parryDamageMult: number;
  startingFlasks: number;
  healPerShrine: number; // 0 = no auto-heal on shrine
  spawnElites: boolean;
  bossStartsPhase2: boolean;
  cursedInkPools: boolean;
  antiDashPunish: boolean;
  bossLastStandEnrage: boolean;
  extraEnemyMove: boolean;
  secretFinalBoss: boolean;
  shardRewardMult: number;
  // Visual overrides
  moonTint?: string;
  moonScale?: number;
  bloodFilter?: string;
  stormLightning?: boolean;
  mangaHighContrast?: boolean;
  accentOverride?: string;
}

export interface SealDef {
  id: string;
  school: SchoolId;
  nameAr: string;
  descAr: string;
  rarity: 'common' | 'rare' | 'mythic';
}

export interface DuoSynergyDef {
  id: string;
  schools: [SchoolId, SchoolId];
  nameAr: string;
  descAr: string;
}

export interface PermanentUpgradeDef {
  id: 'vitality' | 'blade' | 'flasks' | 'focus' | 'resilience';
  nameAr: string;
  descAr: string;
  maxLevel: number;
  baseCost: number;
  costStep: number;
  perLevelLabel: string;
}

export interface InputState {
  moveX: number; // -1..1
  jumpHeld: boolean;
  attackHeld: boolean;
  // One-shot buffered triggers handled inside engine
  jumpPressedAt: number;
  attackPressedAt: number;
  attackReleasedAt: number;
  parryPressedAt: number;
  dashPressedAt: number;
  ougiPressedAt: number;
  healPressedAt: number;
}

export interface ScarfNode {
  x: number;
  y: number;
}

export interface PlayerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  grounded: boolean;
  coyoteTimer: number;
  jumpsLeft: number;
  hp: number;
  maxHp: number;
  focus: number; // 0..100 for Ougi
  flasks: number;
  maxFlasks: number;
  // Combat state
  action:
    | 'idle'
    | 'run'
    | 'jump'
    | 'fall'
    | 'attack1'
    | 'attack2'
    | 'attack3'
    | 'charge_slash'
    | 'parry'
    | 'parry_success'
    | 'dash'
    | 'execution'
    | 'ougi'
    | 'heal'
    | 'hurt'
    | 'dead';
  actionTimer: number;
  actionDuration: number;
  comboWindow: number;
  chargeTime: number;
  attackHitIds: Set<number>;
  parryCooldown: number;
  dashCooldown: number;
  dashCountRecent: number;
  dashResetTimer: number;
  invulnTimer: number;
  hurtFlash: number;
  healTimer: number;
  ougiSchool: SchoolId;
  scarf: ScarfNode[];
  animTime: number;
  stepTimer: number;
  squashX: number;
  squashY: number;
  lastMoveDir: -1 | 0 | 1;
  chargeSheathGlint: boolean;
  shadowEchoTimer: number;
  shadowEchoPending: boolean;
  shadowEchoX: number;
  shadowEchoY: number;
  shadowEchoFacing: 1 | -1;
  shadowEchoDamage: number;
  executionTargetId: number | null;
  burnBonus: boolean;
}

export interface EnemyState {
  id: number;
  kind: EnemyKind | 'boss';
  bossId?: BossId;
  nameAr: string;
  isElite: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  facing: 1 | -1;
  hp: number;
  maxHp: number;
  posture: number;
  maxPosture: number;
  postureBrokenTimer: number;
  postureDecayDelay: number;
  phase: 1 | 2 | 3;
  enraged: boolean;
  // AI state
  aiState: 'approach' | 'idle' | 'windup' | 'active' | 'recover' | 'retreat' | 'stunned' | 'buff' | 'transition' | 'dead';
  aiTimer: number;
  attackName: string;
  attackHitPlayer: boolean;
  attackHitsDone: number;
  attackComboTotal: number;
  attackComboStep: number;
  attackCooldown: number;
  telegraph: TelegraphKind;
  telegraphDuration: number;
  telegraphElapsed: number;
  // Status effects
  burnTimer: number;
  burnTickTimer: number;
  shockTimer: number;
  buffedTimer: number;
  hurtFlash: number;
  deadTimer: number;
  // Visual anim
  animTime: number;
  squashX: number;
  squashY: number;
  recoilTimer: number;
  patternIndex: number;
  lastPlayerDashPunishCd: number;
  // Boss specials
  cloneX?: number;
  cloneY?: number;
  cloneActive?: boolean;
  cloneTimer?: number;
}

export interface Projectile {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  fromPlayer: boolean;
  parryable: boolean;
  color: string;
  life: number;
  kind: 'arrow' | 'wave' | 'orb' | 'flame' | 'lightning' | 'shockwave' | 'blade';
  hitIds?: Set<number>;
}

export interface FallingSword {
  id: number;
  x: number;
  targetY: number;
  y: number;
  warnTimer: number;
  warnDuration: number;
  falling: boolean;
  impacted: boolean;
  life: number;
  damage: number;
  color: string;
}

export interface InkPool {
  x: number;
  width: number;
  life: number;
  maxLife: number;
  damagePerSec: number;
  kind: 'cursed' | 'flame';
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  gravity: number;
  drag: number;
  kind: 'spark' | 'ink' | 'ember' | 'ring' | 'line' | 'petal';
}

export interface WeatherDrop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
}

export interface SlashArc {
  x: number;
  y: number;
  radius: number;
  startAngle: number;
  endAngle: number;
  facing: 1 | -1;
  color: string;
  coreColor: string;
  life: number;
  maxLife: number;
  width: number;
  tilt?: number;
  isThrust?: boolean;
}

export interface Afterimage {
  x: number;
  y: number;
  facing: 1 | -1;
  action: PlayerState['action'];
  color: string;
  life: number;
  maxLife: number;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  size: number;
  life: number;
  maxLife: number;
}

export interface FloorMark {
  x: number;
  width: number;
  alpha: number;
  color: string;
  kind: 'splatter' | 'crack' | 'scorch';
}

export interface ShrineChoice {
  seals: SealDef[];
  eliteRouteUnlocked: boolean;
  canHeal: boolean;
  healAmount: number;
  nextStationIndex: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  mode: GameMode;
  ascension: 1 | 2 | 3 | 4 | 5;
  stationIndex: number;
  stationNameAr: string;
  waveIndex: number;
  totalWaves: number;
  isBossActive: boolean;
  activeBossId: BossId | null;
  isEliteRoute: boolean;
  bossNameAr: string;
  bossTitleAr: string;
  bossHp: number;
  bossMaxHp: number;
  bossPosture: number;
  bossMaxPosture: number;
  bossPhase: 1 | 2 | 3;
  bossEnraged: boolean;
  bossPostureBroken: boolean;
  hp: number;
  maxHp: number;
  focus: number;
  flasks: number;
  maxFlasks: number;
  comboCount: number;
  runTimeSec: number;
  parriesSuccess: number;
  parriesAttempted: number;
  damageTaken: number;
  enemiesDefeated: number;
  executionsCount: number;
  seals: SealDef[];
  activeSynergies: DuoSynergyDef[];
  primarySchool: SchoolId;
  shrineChoice: ShrineChoice | null;
  bannerText: string | null;
  bannerSubText: string | null;
  bannerAccent: string;
  deathKillerAr: string;
  deathAttackAr: string;
  deathHintAr: string;
  shardsEarnedThisRun: number;
  victoryRank: 'S+' | 'S' | 'A' | 'B' | 'C';
  unlockedNewAscension: number | null;
  noHitRun: boolean;
  secretDefeated: boolean;
  isMuted: boolean;
}

export interface BossMasteryRecord {
  wins: number;
  bestTimeSec: number | null;
  noHitAscensions: number[];
  unlockedDojo: boolean;
}

export interface MasterySaveData {
  version: number;
  unlockedAscension: 1 | 2 | 3 | 4 | 5;
  inkShards: number;
  totalRuns: number;
  totalDeaths: number;
  totalWins: number;
  bestRank: 'S+' | 'S' | 'A' | 'B' | 'C' | null;
  bestAscensionCleared: number;
  secretBossDefeated: boolean;
  muted: boolean;
  upgrades: Record<PermanentUpgradeDef['id'], number>;
  bosses: Record<BossId, BossMasteryRecord>;
  ascensionClears: Record<number, { wins: number; bestTimeSec: number | null; noHit: boolean }>;
}
