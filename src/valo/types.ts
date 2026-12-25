export type GamePhase =
  | 'TITLE'
  | 'BUY'
  | 'LIVE'
  | 'ROUND_END'
  | 'MATCH_END';

export type TeamSide = 'attack' | 'defend';
export type Difficulty = 'easy' | 'normal' | 'radiant';
export type WeaponId = 'classic' | 'spectre' | 'phantom' | 'vandal' | 'operator';
export type ShieldTier = 0 | 25 | 50;

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  thaiRole: string;
  cost: number;
  slot: 1 | 2; // 1 = primary, 2 = sidearm
  bodyDmg: number;
  headDmg: number;
  legDmg: number;
  fireRate: number; // shots per second
  magSize: number;
  reloadTime: number;
  auto: boolean;
  baseSpread: number;
  moveSpread: number;
  recoilPerShot: number;
  maxSpread: number;
  adsFov: number;
  color: string;
  range: number;
}

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  classic: {
    id: 'classic',
    name: 'Classic',
    thaiRole: 'ปืนพกประจำตัว',
    cost: 0,
    slot: 2,
    bodyDmg: 26,
    headDmg: 78,
    legDmg: 22,
    fireRate: 5.5,
    magSize: 12,
    reloadTime: 1.5,
    auto: false,
    baseSpread: 0.006,
    moveSpread: 0.032,
    recoilPerShot: 0.011,
    maxSpread: 0.055,
    adsFov: 64,
    color: '#94a3b8',
    range: 70,
  },
  spectre: {
    id: 'spectre',
    name: 'Spectre',
    thaiRole: 'ปืนกลเบา วิ่งยิงคล่อง',
    cost: 1600,
    slot: 1,
    bodyDmg: 26,
    headDmg: 78,
    legDmg: 22,
    fireRate: 11.2,
    magSize: 30,
    reloadTime: 1.9,
    auto: true,
    baseSpread: 0.009,
    moveSpread: 0.022,
    recoilPerShot: 0.007,
    maxSpread: 0.055,
    adsFov: 56,
    color: '#38bdf8',
    range: 65,
  },
  phantom: {
    id: 'phantom',
    name: 'Phantom',
    thaiRole: 'ไรเฟิลเก็บเสียง ยิงนิ่ง',
    cost: 2900,
    slot: 1,
    bodyDmg: 39,
    headDmg: 156,
    legDmg: 33,
    fireRate: 10.2,
    magSize: 30,
    reloadTime: 2.1,
    auto: true,
    baseSpread: 0.0025,
    moveSpread: 0.04,
    recoilPerShot: 0.0085,
    maxSpread: 0.062,
    adsFov: 50,
    color: '#18e0c1',
    range: 95,
  },
  vandal: {
    id: 'vandal',
    name: 'Vandal',
    thaiRole: 'ไรเฟิลแรงจัด นัดเดียวหัวหลุด',
    cost: 2900,
    slot: 1,
    bodyDmg: 42,
    headDmg: 168,
    legDmg: 35,
    fireRate: 8.8,
    magSize: 25,
    reloadTime: 2.15,
    auto: true,
    baseSpread: 0.002,
    moveSpread: 0.048,
    recoilPerShot: 0.011,
    maxSpread: 0.072,
    adsFov: 50,
    color: '#ff4655',
    range: 110,
  },
  operator: {
    id: 'operator',
    name: 'Operator',
    thaiRole: 'สไนเปอร์หนัก ยิงตัวเดียวจบ',
    cost: 4700,
    slot: 1,
    bodyDmg: 150,
    headDmg: 255,
    legDmg: 120,
    fireRate: 0.72,
    magSize: 5,
    reloadTime: 2.8,
    auto: false,
    baseSpread: 0.0005,
    moveSpread: 0.09,
    recoilPerShot: 0.03,
    maxSpread: 0.09,
    adsFov: 26,
    color: '#fbbf24',
    range: 140,
  },
};

export interface KillFeedItem {
  id: number;
  killer: string;
  killerTeam: 'ally' | 'enemy';
  victim: string;
  victimTeam: 'ally' | 'enemy';
  weapon: WeaponId | 'spike';
  headshot: boolean;
  time: number;
}

export interface MinimapActor {
  x: number;
  z: number;
  yaw: number;
  kind: 'player' | 'ally' | 'enemy' | 'spike' | 'smoke';
}

export interface MatchStats {
  kills: number;
  deaths: number;
  headshots: number;
  shotsFired: number;
  shotsHit: number;
  plants: number;
  defuses: number;
  bestStreak: number;
}

export interface CareerStats {
  matches: number;
  wins: number;
  kills: number;
  headshots: number;
  aces: number;
}

export interface SavedSettings {
  sensitivity: number;
  volume: number;
  side: TeamSide;
  difficulty: Difficulty;
  crosshairColor: string;
}

export interface HudState {
  phase: GamePhase;
  round: number;
  maxWins: number;
  allyScore: number;
  enemyScore: number;
  roundTimer: number;
  side: TeamSide;
  difficulty: Difficulty;
  pointerLocked: boolean;
  buyOpen: boolean;

  hp: number;
  shield: ShieldTier;
  maxShield: ShieldTier;
  credits: number;
  weapon: WeaponId;
  primaryWeapon: WeaponId | null;
  ammo: number;
  magSize: number;
  reloading: boolean;
  reloadProgress: number;
  ads: boolean;
  isScoped: boolean;
  crosshairSpread: number;

  flashCharges: number;
  smokeCharges: number;
  dashReady: boolean;
  dashCooldown: number;
  ultPoints: number;
  ultMax: number;
  overdriveActive: boolean;
  overdriveTimer: number;

  blindAlpha: number;
  damageFlash: number;
  healFlash: number;
  hitmarker: 'none' | 'body' | 'head';
  killStreak: number;
  killBannerId: number;
  killBannerText: string;

  spikeState: 'carried' | 'planted' | 'defused' | 'detonated';
  spikeSite: 'A' | 'B' | null;
  spikeTimer: number;
  plantPrompt: 'none' | 'plant' | 'defuse';
  plantProgress: number;
  nearSite: 'A' | 'B' | null;

  roundBannerTitle: string;
  roundBannerSub: string;
  roundBannerTone: 'win' | 'loss' | 'neutral';

  alliesAlive: number;
  enemiesAlive: number;
  allyTotal: number;
  enemyTotal: number;

  killfeed: KillFeedItem[];
  minimap: MinimapActor[];
  stats: MatchStats;
  matchWon: boolean;
}

export const ROUNDS_TO_WIN = 5;
export const BUY_TIME_SEC = 7.5;
export const LIVE_TIME_SEC = 85;
export const SPIKE_FUSE_SEC = 34;
export const PLANT_TIME_SEC = 2.4;
export const DEFUSE_TIME_SEC = 3.2;
