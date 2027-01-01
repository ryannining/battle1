import { UNIT_DEFINITIONS } from '../data/campaigns';
import { soundFX } from '../lib/audio';
import { hashMixFloat, hashMixInt, nextMulberry32 } from '../net/deterministicRng';
import {
  normalizeUnitTypeId,
  type BattleThemeId,
  type CityBuildType,
  type FacingAngle,
  type FacingAngle8,
  type FactionSide,
  type FormationType,
  type FortressBounds,
  type FortressMapData,
  type FortressTemplateStructure,
  type LanguageMode,
  type PlacedStructure,
  type ProjectileBlendMode,
  type ProjectileShape,
  type SkirmishDifficulty,
  type StructureType,
  type TerrainGenOptions,
  type TimeOfDay,
  type UnitAnimState,
  type UnitAttackSfxId,
  type UnitImpactFxSpec,
  type UnitProjectileSpec,
  type UnitTypeId,
  type WeatherType,
} from '../types/game';
import {
  buildContinuousLandscape,
  derivePlacedStructuresFromMap,
  isDeepWaterAt,
  pointInPolygon,
  TREE_MAX_HP,
  type ContinuousLandscape,
  type LandscapeTree,
} from './landscapeGenerator';
import type { AtlasSpriteRect, PixelSpriteAtlas } from './spriteAtlas';
import type { VoxelThemeTextConfig } from '../lib/voxelThemes';
import { battleThemeIdForVoxelTheme } from '../lib/voxelThemes';
import { rotateTemplateStructures } from '../lib/fortressTemplates';
import {
  sampleHeightAt,
  worldToIso25D,
  type LineDrawItem,
  type SpriteDrawItem,
} from './webgl25d';

// Snapshot of the built-in balance; theme `unitStats` patches are applied on top.
const BASE_UNIT_STATS: Record<string, Record<string, number | undefined>> = Object.fromEntries(
  Object.entries(UNIT_DEFINITIONS).map(([id, def]) => [id, { ...def.stats }]),
);

/** Apply per-theme stat overrides (hp/attack/speed/range/etc). Call before creating a battle. */
export function applyThemeUnitStats(overrides?: Record<string, unknown> | null): void {
  for (const [id, def] of Object.entries(UNIT_DEFINITIONS)) {
    const base = BASE_UNIT_STATS[id];
    if (!base) continue;
    // Ryan 22 Des: hapus dulu key non-base yang tersisa dari tema sebelumnya —
    // Object.assign saja TIDAK menghapus, jadi stat tema lama yang tak ada di base
    // (mis. unitStats.retreatChancePct) bocor ke tema berikutnya.
    const statRec = def.stats as unknown as Record<string, unknown>;
    for (const k of Object.keys(statRec)) {
      if (!(k in base)) delete statRec[k];
    }
    Object.assign(def.stats, base);
    const ov = overrides?.[id];
    if (!ov || typeof ov !== 'object') continue;
    for (const [k, v] of Object.entries(ov as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v)) (def.stats as unknown as Record<string, number>)[k] = v;
    }
  }
}

export function getBaseUnitStats(unitType: UnitTypeId): Record<string, number | undefined> {
  return { ...(BASE_UNIT_STATS[unitType] ?? UNIT_DEFINITIONS[unitType].stats) };
}

let _detSim: SiegeSimulation | null = null;

/** Deterministic PRNG when `sim.deterministicMode` is active; falls back to `Math.random()`. */
export function detRandom(): number {
  if (_detSim && _detSim.deterministicMode) {
    const { value, nextState } = nextMulberry32(_detSim.rngState ?? 0x12345678);
    _detSim.rngState = nextState;
    return value;
  }
  return Math.random();
}

/** Run `fn` with deterministic RNG bound to `sim` when `sim.deterministicMode` is enabled. */
export function withDeterministicSim<T>(sim: SiegeSimulation, fn: () => T): T {
  if (!sim.deterministicMode) return fn();
  const prev = _detSim;
  _detSim = sim;
  try {
    return fn();
  } finally {
    _detSim = prev;
  }
}

/** Compute a deterministic state checksum for multiplayer desync detection. */
export function computeSimChecksum(sim: SiegeSimulation): number {
  let h = 2166136261 | 0;
  h = hashMixInt(h, sim.tick);
  h = hashMixInt(h, sim.rngState ?? 0);
  h = hashMixInt(h, sim.nextSoldierId);
  h = hashMixInt(h, sim.nextSquadSeq);
  h = hashMixInt(h, sim.soldiers.length);
  h = hashMixInt(h, sim.squads.length);
  h = hashMixInt(h, sim.projectiles.length);
  h = hashMixFloat(h, sim.playerEconomy.gold, 10);
  h = hashMixFloat(h, sim.enemyEconomy.gold, 10);
  h = hashMixFloat(h, sim.playerPalaceHp, 10);
  h = hashMixFloat(h, sim.enemyPalaceHp, 10);
  const step = Math.max(1, Math.floor(sim.soldiers.length / 32));
  for (let i = 0; i < sim.soldiers.length; i += step) {
    const s = sim.soldiers[i];
    h = hashMixInt(h, s.id);
    h = hashMixFloat(h, s.wx, 10);
    h = hashMixFloat(h, s.wy, 10);
    h = hashMixFloat(h, s.hp, 10);
  }
  return h >>> 0;
}

/** Exchange goods (grain) for gold using the theme's goodsPerGoldRate (default 2 goods = 1 gold). */
export function tradeGoodsForGold(
  sim: SiegeSimulation,
  side: FactionSide,
  goodsAmount = 100,
): { ok: boolean; goodsSpent: number; goldGained: number; rate: number } {
  const rawRate = sim.sideThemeTextConfig?.[side]?.goodsPerGoldRate ?? sim.themeTextConfig?.goodsPerGoldRate;
  const rate = typeof rawRate === 'number' && Number.isFinite(rawRate) && rawRate > 0
    ? Math.min(50, Math.max(0.5, rawRate))
    : 2;
  const faction = getFaction(sim, side);
  const econ = faction.economy;
  const spend = Math.max(1, Math.round(goodsAmount));
  if (econ.grain < spend) {
    return { ok: false, goodsSpent: 0, goldGained: 0, rate };
  }
  const goldGained = Math.max(1, Math.floor(spend / rate));
  econ.grain = Math.max(0, econ.grain - spend);
  econ.gold += goldGained;
  return { ok: true, goodsSpent: spend, goldGained, rate };
}

/** Return effective unit stats for a given faction side (guest theme balanced overrides or main theme stats). */
export function getUnitStatsForSide(
  sim: Pick<SiegeSimulation, 'sideUnitStats'> | undefined | null,
  side: FactionSide | undefined,
  unitType: UnitTypeId,
) {
  const ov = side ? sim?.sideUnitStats?.[side]?.[unitType] : undefined;
  return (ov ?? UNIT_DEFINITIONS[unitType].stats) as typeof UNIT_DEFINITIONS[UnitTypeId]['stats'];
}

export const REPAIR_SAFE_RADIUS = 110;
export const MAX_SOLDIERS_PER_SIDE = 900;
export const MAX_PLAYER_SQUADS = 24;

export type SquadRole = 'attack' | 'defend' | 'rally';
/** deploy_gather: tentara masih keluar satu-per-satu dari barak/bengkel — skuad menunggu di titik keluar sampai lengkap. */
export type SquadAiMode = 'advance' | 'defend_base' | 'retreat_recover' | 'rally_gather' | 'rally_ready' | 'merge_seek' | 'deploy_gather';
export type SquadTraitId = 'fierce' | 'stalwart' | 'swift' | 'disciplined' | 'valiant' | 'cautious';

export interface SquadTraitProfile {
  id: SquadTraitId;
  labelId: string;
  labelEn: string;
  atkMult: number;
  defMult: number;
  spdMult: number;
  courage: number;
}

export const SQUAD_TRAITS: SquadTraitProfile[] = [
  { id: 'fierce', labelId: 'Beringas', labelEn: 'Fierce', atkMult: 1.14, defMult: 0.94, spdMult: 1.03, courage: 4 },
  { id: 'stalwart', labelId: 'Tangguh', labelEn: 'Stalwart', atkMult: 0.98, defMult: 1.16, spdMult: 0.96, courage: 8 },
  { id: 'swift', labelId: 'Cepat', labelEn: 'Swift', atkMult: 1.04, defMult: 0.96, spdMult: 1.14, courage: 0 },
  { id: 'disciplined', labelId: 'Disiplin', labelEn: 'Disciplined', atkMult: 1.02, defMult: 1.06, spdMult: 1.0, courage: 16 },
  { id: 'valiant', labelId: 'Pemberani', labelEn: 'Valiant', atkMult: 1.09, defMult: 1.07, spdMult: 1.03, courage: 12 },
  { id: 'cautious', labelId: 'Waspada', labelEn: 'Cautious', atkMult: 0.96, defMult: 1.04, spdMult: 1.08, courage: -12 },
];

export interface SkirmishRecruitOption {
  unitType: UnitTypeId;
  label: string;
  shortLabel: string;
  shortLabelEn?: string;
  goldCost: number;
  grainCost: number;
  popCost: number;
  count: number;
  trainTime: number;
  requires: 'barracks' | 'forge';
  defaultFormation: FormationType;
}

export const SKIRMISH_RECRUIT_CATALOG: SkirmishRecruitOption[] = [
  {
    unitType: 'shieldman',
    label: 'Frontline Guard',
    shortLabel: 'Garda',
    shortLabelEn: 'Guard',
    goldCost: 205,
    grainCost: 120,
    popCost: 32,
    count: 32,
    trainTime: 6.5,
    requires: 'barracks',
    defaultFormation: 'shield_wall',
  },
  {
    unitType: 'spearman',
    label: 'Melee Attacker',
    shortLabel: 'Dekat',
    shortLabelEn: 'Melee',
    goldCost: 190,
    grainCost: 115,
    popCost: 34,
    count: 34,
    trainTime: 5.5,
    requires: 'barracks',
    defaultFormation: 'line',
  },
  {
    unitType: 'halberdier',
    label: 'Heavy Melee',
    shortLabel: 'Serbu',
    shortLabelEn: 'Heavy',
    goldCost: 220,
    grainCost: 130,
    popCost: 16,
    count: 16,
    trainTime: 6.5,
    requires: 'barracks',
    defaultFormation: 'line',
  },
  {
    unitType: 'archer',
    label: 'Ranged Attacker',
    shortLabel: 'J.Jauh',
    shortLabelEn: 'Ranged',
    goldCost: 170,
    grainCost: 95,
    popCost: 20,
    count: 20,
    trainTime: 6.0,
    requires: 'barracks',
    defaultFormation: 'loose',
  },
  {
    unitType: 'crossbowman',
    label: 'Precision Ranged',
    shortLabel: 'Penembak',
    shortLabelEn: 'Crossbow',
    goldCost: 195,
    grainCost: 100,
    popCost: 16,
    count: 16,
    trainTime: 6.5,
    requires: 'barracks',
    defaultFormation: 'loose',
  },
  {
    unitType: 'fire_archer',
    label: 'Siege Ranged',
    shortLabel: 'Ledak/Api',
    shortLabelEn: 'Splash',
    goldCost: 200,
    grainCost: 105,
    popCost: 12,
    count: 12,
    trainTime: 7.0,
    requires: 'barracks',
    defaultFormation: 'loose',
  },
  {
    unitType: 'special_unit',
    label: 'Specialist Ranged',
    shortLabel: 'Khusus',
    shortLabelEn: 'Specialist',
    goldCost: 300,
    grainCost: 150,
    popCost: 10,
    count: 10,
    trainTime: 7.0,
    requires: 'barracks',
    defaultFormation: 'loose',
  },
  {
    unitType: 'heavy_cavalry',
    label: 'Fast Assault',
    shortLabel: 'S.Cepat',
    shortLabelEn: 'Fast',
    goldCost: 250,
    grainCost: 145,
    popCost: 8,
    count: 8,
    trainTime: 8.5,
    requires: 'barracks',
    defaultFormation: 'wedge',
  },
  {
    unitType: 'horse_archer',
    label: 'Mobile Skirmisher',
    shortLabel: 'Skirmish',
    shortLabelEn: 'Skirmish',
    goldCost: 230,
    grainCost: 130,
    popCost: 8,
    count: 8,
    trainTime: 7.5,
    requires: 'barracks',
    defaultFormation: 'loose',
  },
  {
    unitType: 'direct_artillery',
    label: 'Direct Artillery',
    shortLabel: 'Art.Lurus',
    shortLabelEn: 'Direct',
    goldCost: 245,
    grainCost: 75,
    popCost: 12,
    count: 6,
    trainTime: 9.0,
    requires: 'forge',
    defaultFormation: 'line',
  },
  {
    unitType: 'field_medic',
    label: 'Field Medic',
    shortLabel: 'Medis',
    shortLabelEn: 'Medic',
    goldCost: 170,
    grainCost: 85,
    popCost: 12,
    count: 8,
    trainTime: 8.0,
    requires: 'barracks',
    defaultFormation: 'loose',
  },
  {
    unitType: 'heavy_artillery',
    label: 'Heavy Artillery',
    shortLabel: 'Art.Berat',
    shortLabelEn: 'Artillery',
    goldCost: 360,
    grainCost: 100,
    popCost: 14,
    count: 3,
    trainTime: 11.5,
    requires: 'forge',
    defaultFormation: 'line',
  },
];

export const MARS_RECRUIT_CATALOG: SkirmishRecruitOption[] = [
  {
    unitType: 'shieldman',
    label: 'Exo-Shields',
    shortLabel: 'Exo-Shield',
    goldCost: 205,
    grainCost: 120,
    popCost: 32,
    count: 32,
    trainTime: 6.5,
    requires: 'barracks',
    defaultFormation: 'shield_wall',
  },
  {
    unitType: 'spearman',
    label: 'Shock Lancers',
    shortLabel: 'Lancer',
    goldCost: 190,
    grainCost: 115,
    popCost: 34,
    count: 34,
    trainTime: 5.5,
    requires: 'barracks',
    defaultFormation: 'line',
  },
  {
    unitType: 'special_unit',
    label: 'Laser Riflemen',
    shortLabel: 'Laser Rifle',
    goldCost: 185,
    grainCost: 95,
    popCost: 28,
    count: 28,
    trainTime: 6.2,
    requires: 'barracks',
    defaultFormation: 'loose',
  },
  {
    unitType: 'fire_archer',
    label: 'Plasma Pyros',
    shortLabel: 'Plasma Pyro',
    goldCost: 200,
    grainCost: 105,
    popCost: 28,
    count: 28,
    trainTime: 7.0,
    requires: 'barracks',
    defaultFormation: 'loose',
  },
  {
    unitType: 'heavy_cavalry',
    label: 'Rover Lancers',
    shortLabel: 'Rover Cav',
    goldCost: 250,
    grainCost: 145,
    popCost: 22,
    count: 22,
    trainTime: 8.5,
    requires: 'barracks',
    defaultFormation: 'wedge',
  },
  {
    unitType: 'direct_artillery',
    label: 'Direct Artillery (Rail)',
    shortLabel: 'Art.Rel',
    goldCost: 245,
    grainCost: 75,
    popCost: 12,
    count: 6,
    trainTime: 9.0,
    requires: 'forge',
    defaultFormation: 'line',
  },
  {
    unitType: 'field_medic',
    label: 'Field Medic',
    shortLabel: 'Medis',
    goldCost: 220,
    grainCost: 110,
    popCost: 12,
    count: 8,
    trainTime: 8.0,
    requires: 'barracks',
    defaultFormation: 'loose',
  },
  {
    unitType: 'heavy_artillery',
    label: 'Heavy Artillery (Plasma)',
    shortLabel: 'Art.Plasma',
    goldCost: 360,
    grainCost: 100,
    popCost: 14,
    count: 3,
    trainTime: 11.5,
    requires: 'forge',
    defaultFormation: 'line',
  },
];

export function getBaseRecruitOption(
  theme: BattleThemeId = 'three_kingdoms',
  unitType: UnitTypeId,
): SkirmishRecruitOption | undefined {
  const base = SKIRMISH_RECRUIT_CATALOG;
  const opt = base.find((o) => o.unitType === unitType);
  return opt ? { ...opt } : undefined;
}

export function estimateBalancedRecruitCost(
  theme: BattleThemeId,
  unitType: UnitTypeId,
  curStats: { hp: number; attack: number; defense: number; speed: number; range: number; siegeDamage: number },
  squadCount: number,
): { goldCost: number; grainCost: number; powerRatio: number } {
  const baseOpt = getBaseRecruitOption(theme, unitType);
  const baseStats = getBaseUnitStats(unitType);
  const bHp = Math.max(1, baseStats.hp ?? curStats.hp);
  const bAtk = Math.max(1, baseStats.attack ?? curStats.attack);
  const bDef = Math.max(0, baseStats.defense ?? curStats.defense);
  const bSpd = Math.max(1, baseStats.speed ?? curStats.speed);
  const bRng = Math.max(1, baseStats.range ?? curStats.range);
  const bSiege = Math.max(0, baseStats.siegeDamage ?? curStats.siegeDamage);
  const bCount = Math.max(1, baseOpt?.count ?? squadCount);

  const hpRatio = Math.max(0.25, curStats.hp / bHp);
  const atkRatio = Math.max(0.25, curStats.attack / bAtk);
  const defRatio = Math.max(0.5, (1 + curStats.defense * 0.04) / (1 + bDef * 0.04));
  const spdRatio = Math.max(0.6, 0.7 + 0.3 * (curStats.speed / bSpd));
  const rngRatio = bRng > 30 ? Math.max(0.6, 0.65 + 0.35 * (curStats.range / bRng)) : 1;
  const siegeRatio = bSiege > 10 ? Math.max(0.6, 0.7 + 0.3 * (curStats.siegeDamage / bSiege)) : 1;
  const countRatio = Math.max(0.2, squadCount / bCount);

  const powerRatio =
    Math.pow(hpRatio, 0.55) *
    Math.pow(atkRatio, 0.7) *
    Math.pow(defRatio, 0.5) *
    spdRatio *
    rngRatio *
    siegeRatio *
    countRatio;

  const baseGold = baseOpt?.goldCost ?? 200;
  const baseGrain = baseOpt?.grainCost ?? 100;
  const round5 = (n: number, min: number) => Math.max(min, Math.round(n / 5) * 5);
  return {
    goldCost: round5(baseGold * powerRatio, 20),
    grainCost: round5(baseGrain * powerRatio, 10),
    powerRatio,
  };
}

export function getRecruitCatalog(
  theme: BattleThemeId = 'three_kingdoms',
  lang: LanguageMode = 'id',
  textConfig?: VoxelThemeTextConfig,
): SkirmishRecruitOption[] {
  const base = SKIRMISH_RECRUIT_CATALOG;
  return base.map((opt) => {
    const custom = textConfig?.units?.[opt.unitType];
    const defaultShort = lang === 'en' ? (opt.shortLabelEn ?? opt.shortLabel) : opt.shortLabel;
    const customCount =
      typeof custom?.count === 'number' && Number.isFinite(custom.count) && custom.count >= 1
        ? Math.max(1, Math.min(200, Math.round(custom.count)))
        : undefined;
    const count = customCount ?? opt.count;
    const popCost =
      typeof custom?.popCost === 'number' && Number.isFinite(custom.popCost) && custom.popCost >= 1
        ? Math.round(custom.popCost)
        : customCount != null
          ? Math.max(1, Math.round((opt.popCost / Math.max(1, opt.count)) * customCount))
          : opt.popCost;
    const goldCost =
      typeof custom?.goldCost === 'number' && Number.isFinite(custom.goldCost) && custom.goldCost >= 1
        ? Math.round(custom.goldCost)
        : opt.goldCost;
    const grainCost =
      typeof custom?.grainCost === 'number' && Number.isFinite(custom.grainCost) && custom.grainCost >= 1
        ? Math.round(custom.grainCost)
        : opt.grainCost;
    return {
      ...opt,
      count,
      popCost,
      goldCost,
      grainCost,
      label: custom?.label?.trim() || opt.label,
      shortLabel: custom?.shortLabel?.trim() || defaultShort,
    };
  });
}

/**
 * Recruit catalog for one side in a (possibly multi-theme) battle. The side's
 * own theme text (unit names/prices/counts) wins, falling back to the battle's
 * main theme text; the base catalog follows the side's own voxel theme (Moon
 * plays the Mars catalog). Panel and engine MUST use this for the recruiting
 * side — using the main theme text here shows the wrong names/prices when the
 * player fights as a guest theme.
 */
export function getSideRecruitCatalog(
  sim: Pick<SiegeSimulation, 'battleTheme' | 'themeTextConfig' | 'sideThemeIds' | 'sideThemeTextConfig'>,
  side: FactionSide,
  lang: LanguageMode = 'id',
): SkirmishRecruitOption[] {
  const sideThemeId = sim.sideThemeIds?.[side];
  const theme = sideThemeId ? battleThemeIdForVoxelTheme(sideThemeId) : sim.battleTheme;
  const textConfig = sim.sideThemeTextConfig?.[side] ?? sim.themeTextConfig;
  return getRecruitCatalog(theme, lang, textConfig);
}

/** Balance Lab catalog: EXACTLY the main game's recruit roster (same types, same counts,
 * same costs) — Ryan: "jenis tentaranya sesuai game saja". */
export function getBalanceLabCatalog(
  theme: BattleThemeId = 'three_kingdoms',
  lang: LanguageMode = 'id',
  textConfig?: VoxelThemeTextConfig,
): SkirmishRecruitOption[] {
  return getRecruitCatalog(theme, lang, textConfig);
}

export interface ProductionQueueItem {
  id: string;
  side: FactionSide;
  unitType: UnitTypeId;
  role: SquadRole;
  popCost: number;
  requires: 'barracks' | 'forge';
  totalTime: number;
  remainingTime: number;
  pausedByDamage: boolean;
  /** Ryan 24 Des: spawn bertahap — skuad dibuat saat tentara pertama keluar, lalu 1 prajurit tiap totalTime/count detik. */
  squadId?: string;
  spawnedCount?: number;
  /** Spot produksi: tengah bangunan (spawn), pintu, AABB gedung, dan titik kumpul di luar. */
  exitSpot?: ProductionExitSpot;
  /** Ryan 24 Des: produksi selesai tapi menunggu seluruh prajurit selesai berjalan keluar gedung sebelum skuad dilepas. */
  awaitingExit?: boolean;
}

/** Ryan 24 Des: spot keluar produksi — prajurit muncul di tengah gedung, keluar lewat pintu, kumpul di exit. */
export interface ProductionExitSpot {
  /** Tengah bangunan produksi (posisi lahir prajurit). */
  spawnX: number;
  spawnY: number;
  /** Titik pintu (tepi luar bangunan arah staging). */
  doorX: number;
  doorY: number;
  /** AABB gedung produksi (untuk deteksi "sudah keluar"). */
  cx: number;
  cy: number;
  hx: number;
  hy: number;
  /** Titik kumpul formasi di sekitar keluar bangunan. */
  exitX: number;
  exitY: number;
}

export interface Soldier {
  id: number;
  squadId: string;
  side: FactionSide;
  unitType: UnitTypeId;
  wx: number;
  wy: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  cooldown: number;
  /** Ranged ammo left (arrows/bolts); 0 or undefined = no ammo (melee fallback). */
  arrowsLeft?: number;
  /** Ryan 21 Des: archer sedang kite-retreat (hp < 50%, musuh < 70% jarak tembak). */
  kiting?: boolean;
  offsetX: number;
  offsetY: number;
  scatterJitterX: number;
  scatterJitterY: number;
  angle: FacingAngle8;
  /** Continuous world heading (radians) used to enforce the turn radius. */
  heading?: number;
  animState: UnitAnimState;
  /** Waktu mulai animasi attack (detik sim) — animasi hanya berjalan sekali per serangan. */
  attackAnimStart?: number;
  /** Durasi animasi attack (detik), disesuaikan dengan reload supaya tidak lag. */
  attackAnimDur?: number;
  /** Proyektil yang menunggu animasi attack selesai sebelum dilepas. */
  pendingShot?: PendingShot;
  /** Stagger tembakan pertama ranged saat baru masuk jangkauan (sekali saja). */
  attackStaggerDone?: boolean;
  alive: boolean;
  deathTime: number;
  deathVx?: number;
  deathVy?: number;
  deathVz?: number;
  deathZ?: number;
  /** Cache sprite mayat statis (sudut saat mati + rect atlas) — dihitung sekali saat animasi mati selesai, dipakai ulang tiap frame. */
  corpseSprite?: { angle: FacingAngle8; r: AtlasSpriteRect };
  animSeed: number;
  isScout?: boolean;
  scoutIndex?: number;
  scoutTargetX?: number;
  scoutTargetY?: number;
  scoutCheckAt?: number;
  scoutCheckDist?: number;
  personalWps?: { x: number; y: number }[];
  personalNavVer?: number;
  personalPathAt?: number;
  personalGoalX?: number;
  personalGoalY?: number;
  stuckFrames?: number;
  cachedSepX?: number;
  cachedSepY?: number;
  /** Cached enemy target ID across a few ticks to avoid full spatial scans every tick. */
  cachedTargetId?: number;
  /** Short-lived ally-avoidance side commitment (see steerAroundAllies). */
  avoidSide?: number;
  avoidUntil?: number;
  /** Short-lived obstacle-corner sidestep commitment (8-dir sprite facing). */
  cornerEscapeUntil?: number;
  cornerEscapeAngle?: FacingAngle8;
  /** Committed 45°-quantized movement leg (shorter leg first, then re-evaluate). */
  moveLeg?: MoveLegState;
  /** Siege vehicle reversing maneuver (backs straight at <=25% forward speed). */
  reversing?: boolean;
  reverseStartedAt?: number;
  /** Balance Lab movement ghost trail sampled at 20 Hz (max 100 pts = 5s) for the clicked unit. */
  debugTrail?: { x: number; y: number; h: number }[];
  debugTrailNextAt?: number;
  /** Short decaying hit-shake/jitter timer (seconds) & amplitude (px). */
  hitShake?: number;
  hitShakeMag?: number;
  /** Ryan 24 Des: prajurit produksi masih DI DALAM bangunan — berjalan ter-script ke pintu (abaikan obstacle) sampai keluar, baru AI formasi ambil alih. Selesai saat mencapai pintu ATAU sudah di luar AABB gedung ATAU timeout. totalDist = jarak spawn→pintu untuk gradasi fade-in render. */
  buildingExit?: {
    doorX: number;
    doorY: number;
    cx: number;
    cy: number;
    hx: number;
    hy: number;
    startAt: number;
    totalDist: number;
  };
}

export type TacticalStance = 'attack' | 'hold' | 'retreat';

export interface Squad {
  id: string;
  name: string;
  side: FactionSide;
  factionId: string;
  color: string;
  unitType: UnitTypeId;
  formation: FormationType;
  role: SquadRole;
  aiMode: SquadAiMode;
  traitId: SquadTraitId;
  traitLabel: string;
  atkMult: number;
  defMult: number;
  spdMult: number;
  courage: number;
  initialCount: number;
  guardX: number;
  guardY: number;
  targetX: number;
  targetY: number;
  centerX: number;
  centerY: number;
  bannerSoldierId: number;
  cohesionRadius: number;
  stance: TacticalStance;
  morale: number;
  /** Other living friendly squads fighting within ~210u (comradery source). Updated in psy tick. */
  nearbyFriendlySquads?: number;
  /** Speed multiplier from fighting alongside allies (1..~1.18). Updated in psy tick. */
  allyComradeBonus?: number;
  selected: boolean;
  isScoutSquad?: boolean;
  manualHold?: boolean;
  /** Game-time of the last autonomous retreat trigger (terdesak). Gates rally snap-back. */
  lastRetreatAt?: number;
  /** Rally/regroup point used while retreating to recover. */
  retreatX?: number;
  retreatY?: number;
  /** True when the player explicitly ordered this squad to retreat (do not auto-cancel on nearby allies). */
  manualRetreat?: boolean;
  /** True when a depleted squad was auto-sent back to the rally point (cancelled if allies are nearby). */
  autoRetreatRally?: boolean;
  /** Game-time of the last rally snap-back / recovery rejoin. Retreat trigger is suppressed briefly after. */
  lastRallyAt?: number;
  /** Stuck-monitor state for rally/merge marches: last sampled center + time, last sampled distance-to-goal, consecutive no-progress samples, recovery attempts. */
  stuckCheckAt?: number;
  stuckCheckX?: number;
  stuckCheckY?: number;
  stuckCheckDist?: number;
  stuckCount?: number;
  stuckRecoveries?: number;
  /** True when the stuck monitor parked this squad as rally_ready because its flag could not be reached. Moving the flag re-routes it. */
  rallyUnreachable?: boolean;
  /** Id of the bigger same-type squad this squad is marching to merge into. */
  mergeTargetSquadId?: string;
  /** Ryan 23 Des: true saat skuad ditahan koordinator gelombang AI di titik staging — maju bersama begitu gelombang cukup besar. */
  waveStaging?: boolean;
  orderMoveTimer?: number;
  attackTargetSquadId?: string;
  attackTargetStructId?: string;
  waypoints?: { x: number; y: number }[];
  recentCornerWp?: { x: number; y: number; until: number };
  pathTargetX?: number;
  pathTargetY?: number;
  pathNavVersion?: number;
  pathRecomputeAt?: number;
  /** Balance Lab staging slot index (0..BALANCE_LAB_MAX_SQUADS_PER_SIDE-1). */
  balanceSlot?: number;
  /** Actual center velocity (world units/s) this tick — used to scale formation-slot approach speed. */
  centerVx?: number;
  centerVy?: number;
  /** Rigid formation-origin nudge that keeps the whole formation footprint clear of buildings. */
  formShiftTick?: number;
  formShiftX?: number;
  formShiftY?: number;
  /** Committed 45°-quantized movement leg for the squad center. */
  centerLeg?: MoveLegState;
}

export interface AmbientCitizen {
  id: number;
  side: FactionSide;
  role: 'townsfolk' | 'merchant' | 'laborer' | 'farmer' | 'fauna' | 'drone';
  wx: number;
  wy: number;
  safeX: number;
  safeY: number;
  waypoints: { x: number; y: number }[];
  wpIdx: number;
  waitTimer: number;
  speed: number;
  angle: FacingAngle8;
  /** PLAN-BBOX-1M F8b: komitmen sisi steer sudut bangunan (cermin
   *  avoidSide/avoidUntil prajurit di steerAroundAllies) — cegah steer
   *  bolak-balik sisi tiap tick sehingga warga bergetar di sudut rumah. */
  avoidSide?: number;
  avoidUntil?: number;
  /** PLAN-BBOX-1M F11: jangkar titik bypass yang dikomit — bila steer
   *  berbalik sisi (dua bypass skornya nyaris seri), warga tetap menuju
   *  titik ini sampai penghalang terlewati, bukan berosilasi. */
  avoidTx?: number;
  avoidTy?: number;
  /** PLAN-BBOX-1M F10b: pelacak kemajuan warga — bila tidak maju >=2 unit
   *  selama 6 detik menuju waypoint, waypoint dilewati (anti-stuck). */
  checkX?: number;
  checkY?: number;
  stuckTime?: number;
  /** PLAN-BBOX-1M F10d: latch mode lari — sekali bahaya terdeteksi, warga
   *  lari tiap tick sampai cek berkala menyatakan bahaya hilang. Tanpa
   *  latch, `danger` (variabel lokal, dicek 1 dari 8 tick) membuat warga
   *  lari hanya 1/8 tick dan 7/8 tick jalan ke waypoint — tidak pernah
   *  sampai ke safePt (probe: 0/20 sampai, median jarak akhir 180 unit). */
  fleeing?: boolean;
  /** PLAN-BBOX-1M F11: jalur nav grid ala prajurit (cermin personalWps /
   *  personalNavVer / personalGoalX / personalGoalY / personalPathAt /
   *  stuckFrames prajurit di :602-607) — warga tidak lagi steer langsung
   *  tanpa pathfinding: rute jauh dihitung findNavPath/A* sekali, lalu
   *  diikuti titik demi titik dengan steer + push-out + hysteresis yang
   *  sudah ada. Tanpa ini, di kota padat semua kandidat bypass steer
   *  jatuh di zona rumah tetangga (semua kena penalti sama) sehingga warga
   *  geser menyusuri dinding, bukan memutar. */
  personalWps?: { x: number; y: number }[];
  personalNavVer?: number;
  personalPathAt?: number;
  personalGoalX?: number;
  personalGoalY?: number;
  stuckFrames?: number;
  animSeed: number;
  tintR: number;
  tintG: number;
  tintB: number;
  visualType: UnitTypeId;
  customScatterId?: string;
  isMoving: boolean;
}

export interface Projectile {
  wx: number;
  wy: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  progress: number;
  speed: number;
  arcHeight: number;
  kind: 'arrow' | 'fire_arrow' | 'boulder' | 'laser' | 'plasma';
  side: FactionSide;
  /** Firing unit type, used for Balance Lab per-unit damage attribution. */
  unitType?: UnitTypeId;
  damage: number;
  siegeDamage: number;
  /** Render primitive shape: 'line' (garis), 'ball' (bola), or 'box' (kotak). */
  shape: ProjectileShape;
  /** Visual streak length in world units. */
  length: number;
  /** Projectile mass in kg (affects ballistic arc & heavy knockback). */
  weight: number;
  /** Splash area radius in world units (0 = strictly single individual target). */
  areaRadius: number;
  /** Render color [r,g,b,a] in 0..1. */
  color: [number, number, number, number];
  /** Per-projectile blend mode: 'additive' (glow/laser) or 'normal'. */
  blendMode: ProjectileBlendMode;
  trail?: boolean;
  size?: number;
  launchAngleDeg?: number;
}

/** Klip attack bawaan: 4 frame pada 7,2 fps (60% dari 12 fps) ≈ 0,556 dtk. */
export const ATTACK_ANIM_FRAMES = 4;
export const ATTACK_ANIM_FPS = 7.2;
export const ATTACK_ANIM_BASE_SEC = ATTACK_ANIM_FRAMES / ATTACK_ANIM_FPS;

// [anim-debug] Debug state animasi attack: track unit ber-id tertentu
// (default 1 = unit pertama yang direkrut). Log SETIAP PERUBAHAN state.
// Set ANIM_DEBUG = false setelah bug selesai.
let animDebugId: number | null = 1;
let animDebugLastLog = -1;
const animDebugLastState = new Map<number, string>();
const ANIM_DEBUG = false;
function animDebugLog(sim: SiegeSimulation, s: Soldier, tag: string): void {
  if (!ANIM_DEBUG) return;
  console.log(
    `[anim-debug] ${tag} id=${s.id} type=${s.unitType} state=${s.animState} ` +
      `attackActive=${attackAnimActive(sim, s)} dur=${(s.attackAnimDur ?? 0).toFixed(2)} ` +
      `sinceStart=${(sim.timeAccumulator - (s.attackAnimStart ?? 0)).toFixed(2)} ` +
      `cooldown=${s.cooldown.toFixed(2)} pendingShot=${s.pendingShot ? 'ya' : 'tidak'} ` +
      `vx=${s.vx.toFixed(2)} vy=${s.vy.toFixed(2)} wx=${s.wx.toFixed(1)} wy=${s.wy.toFixed(1)} t=${sim.timeAccumulator.toFixed(2)}`,
  );
}

/** Sinkronkan jumlah frame klip attack asli dari atlas ke sim — dipakai
 *  startAttackAnim agar durasi klip = frameCount/12fps (klip utuh, kecepatan
 *  menyesuaikan rate of fire). Panggil sekali setelah atlas siap (dari view). */
export function syncAttackClipFrames(sim: SiegeSimulation, atlas: PixelSpriteAtlas): void {
  const out: Record<string, number> = {};
  for (const type of Object.keys(UNIT_DEFINITIONS) as UnitTypeId[]) {
    for (const side of ['attacker', 'defender'] as FactionSide[]) {
      out[`${type}|${side}`] = atlas.getUnitClipFrames(type, side, 0, 'attack');
    }
  }
  sim.attackClipFrames = out;
}
export type PendingShotFallbackSfx =
  | 'none'
  | 'volley'
  | 'laser'
  | 'plasma'
  | 'heavy_siege'
  | 'direct'
  | 'structure_artillery';

/** Tembakan yang menunggu animasi attack selesai sebelum proyektil dilepas. */
export interface PendingShot {
  releaseAt: number;
  projectile: Omit<Projectile, 'wx' | 'wy' | 'startX' | 'startY' | 'progress'>;
  sfx: UnitAttackSfxId;
  sfxChance: number;
  sfxIntensity?: number;
  fallbackSfx: PendingShotFallbackSfx;
  laserMuzzle?: boolean;
}

function attackAnimActive(sim: SiegeSimulation, s: Soldier): boolean {
  return (
    s.attackAnimStart !== undefined &&
    sim.timeAccumulator - s.attackAnimStart < (s.attackAnimDur ?? ATTACK_ANIM_BASE_SEC)
  );
}

/** Mulai satu siklus animasi attack; durasi mengikuti reload supaya animasi
 *  selesai sebelum serangan berikutnya (tidak lag). */
function startAttackAnim(sim: SiegeSimulation, s: Soldier, reloadSec: number): number {
  // Klip utuh = jumlah frame asli klip attack aset (disinkronkan atlas via
  // syncAttackClipFrames). Kecepatan klip menyesuaikan rate of fire:
  // durasi natural = frameCount / 12fps; kalau itu melebihi jatah waktu reload,
  // klip dipercepat (durasi dipendekkan, semua frame tetap diputar sekali).
  const clipN = Math.max(1, sim.attackClipFrames?.[`${s.unitType}|${s.side}`] ?? ATTACK_ANIM_FRAMES);
  const naturalDur = clipN / ATTACK_ANIM_FPS;
  const dur = Math.max(0.05, Math.min(naturalDur, Math.max(0, reloadSec) * 0.85));
  s.attackAnimStart = sim.timeAccumulator;
  s.attackAnimDur = dur;
  s.animState = 'attack';
  if (ANIM_DEBUG && s.id === animDebugId) animDebugLog(sim, s, 'attack-start');
  return dur;
}

/** Lepas proyektil yang tertunda + putar suara/muzzle-nya. */
function firePendingShot(sim: SiegeSimulation, s: Soldier): void {
  const ps = s.pendingShot;
  if (!ps) return;
  s.pendingShot = undefined;
  sim.projectiles.push({
    ...ps.projectile,
    wx: s.wx,
    wy: s.wy,
    startX: s.wx,
    startY: s.wy,
    progress: 0,
  });
  if (ps.sfx !== 'auto') {
    if (ps.sfx !== 'none' && detRandom() < ps.sfxChance) {
      playUnitAttackSfx(ps.sfx, ps.sfxIntensity ?? 0.9);
    }
  } else {
    switch (ps.fallbackSfx) {
      case 'laser':
        if (detRandom() < 0.14) soundFX.playLaserRifle(0.85);
        break;
      case 'plasma':
        if (ps.projectile.unitType === 'heavy_artillery') soundFX.playSiegeImpact(0.75);
        else soundFX.playPlasmaBlast();
        break;
      case 'heavy_siege':
        soundFX.playSiegeImpact(0.75);
        break;
      case 'direct':
        soundFX.playDirectArtillery();
        break;
      case 'volley':
        if (detRandom() < 0.04) soundFX.playVolley();
        break;
      case 'structure_artillery':
        if (ps.projectile.kind === 'plasma' || ps.projectile.kind === 'laser') soundFX.playPlasmaBlast();
        else if (ps.projectile.unitType === 'direct_artillery') soundFX.playDirectArtillery();
        else soundFX.playSiegeImpact();
        break;
      default:
        break;
    }
  }
  if (ps.laserMuzzle && sim.particles.length < 600 && detRandom() < 0.45) {
    sim.particles.push({
      wx: s.wx,
      wy: s.wy,
      wz: 6,
      vx: 0,
      vy: 0,
      vz: 2,
      life: 0.08,
      maxLife: 0.08,
      r: s.side === 'attacker' ? 0.2 : getFaction(sim, s.side).soldTint[0],
      g: s.side === 'attacker' ? 0.95 : getFaction(sim, s.side).soldTint[1],
      b: s.side === 'attacker' ? 1.0 : getFaction(sim, s.side).soldTint[2],
      a: 0.92,
      size: 0.9,
    });
  }
}

export const WORLD_UNIT_METERS = 0.30; // 100 world units = 30m; 175 world units = 52.5m

/** Jalan mempercepat gerak unit +20%. */
export const ROAD_SPEED_BONUS = 1.2;

export function normalizeRgba(raw?: number[]): [number, number, number, number] {
  if (!raw || raw.length < 3) return [0.94, 0.89, 0.78, 0.95];
  const needsScale = raw[0] > 1 || raw[1] > 1 || raw[2] > 1;
  const r = Math.max(0, Math.min(1, needsScale ? raw[0] / 255 : raw[0]));
  const g = Math.max(0, Math.min(1, needsScale ? raw[1] / 255 : raw[1]));
  const b = Math.max(0, Math.min(1, needsScale ? raw[2] / 255 : raw[2]));
  const rawA = raw[3] ?? 1;
  const a = Math.max(0, Math.min(1, rawA > 1 ? rawA / 255 : rawA));
  return [r, g, b, a];
}

/**
 * Compute launch angle, peak parabolic arc height, and simulation progress speed
 * from physical distance (1 world unit = 0.30m), projectile velocity (m/s), and mass (kg).
 * Fast projectiles (rifle, laser, railgun) automatically shoot flat (arcHeight = 0).
 */

/** Effective ranged reach: drag-limited flight (speed + mass/air resistance), capped at 30 m. */
/** Base seconds between shots (before random cadence jitter) for scripted/AI fired units. */
export function unitReloadSeconds(unitType: UnitTypeId, isMars = false): number {
  switch (unitType) {
    case 'heavy_artillery': return isMars ? 5.8 : 6.2;
    case 'direct_artillery': return isMars ? 5.8 : 1.75;
    case 'special_unit': return 0.88;
    case 'crossbowman': return 2.0;
    default: return 1.55;
  }
}

/** Effective seconds between attacks honoring per-side/theme `attackRate` override. */
export function unitReloadSecondsFor(
  sim: Pick<SiegeSimulation, 'battleTheme' | 'sideUnitStats'> | undefined | null,
  side: FactionSide | undefined,
  unitType: UnitTypeId,
  fallbackMeleeSec = 0.85,
): number {
  const customRate = getUnitStatsForSide(sim, side, unitType).attackRate;
  if (typeof customRate === 'number' && Number.isFinite(customRate) && customRate > 0) {
    return 1 / Math.max(0.05, Math.min(10, customRate));
  }
  const cat = UNIT_DEFINITIONS[unitType].category;
  if (cat === 'ranged' || cat === 'siege') {
    return unitReloadSeconds(unitType, sim?.battleTheme === 'wars_on_mars');
  }
  return fallbackMeleeSec;
}

export function effectiveProjectileRangeWorld(
  unitType: UnitTypeId,
  specOverride?: Pick<UnitProjectileSpec, 'speed' | 'weight'> | null,
): number {
  const def = UNIT_DEFINITIONS[unitType];
  const spec = specOverride ?? def?.projectile;
  if (!spec) return def?.stats.range ?? 60;
  if (def.category === 'siege') return Math.min(def.stats.range * 0.5, 100);
  const v = Math.max(5, spec.speed || 38);
  const weight = spec.weight ?? 0;
  // Flat-trajectory bullets, lasers, and plasma (speed >= 200 or zero-weight beam)
  // bypass medieval arrow drag so their Tuning `range` is honored directly.
  if (v >= 200 || weight <= 0.001) {
    return Math.max(20, def.stats.range);
  }
  const mass = Math.max(0.01, weight > 0.001 ? weight : 0.02);
  // Quadratic-drag approximation: lighter arrows lose speed faster than heavy bolts/shells.
  const k = 0.55 / (mass * 100 + 1);
  const flightSec = 1.6;
  const dragMeters = Math.log(1 + k * v * flightSec) / k;
  const cappedMeters = Math.min(60, dragMeters * 0.5);
  return Math.max(20, Math.min(def.stats.range, cappedMeters / WORLD_UNIT_METERS));
}

/** Theme-aware effective range (server projectiles override global specs). */
export function effectiveRangeFor(
  sim: Pick<SiegeSimulation, 'battleTheme' | 'unitProjectiles'>,
  unitType: UnitTypeId,
): number {
  const def = UNIT_DEFINITIONS[unitType];
  if (!def?.projectile) return def?.stats.range ?? 60;
  const ov = sim.unitProjectiles?.[unitType];
  if (sim.battleTheme !== 'wars_on_mars' && !ov) {
    return effectiveProjectileRangeWorld(unitType, def.projectile);
  }
  let speed = def.projectile.speed;
  let weight = def.projectile.weight;
  if (sim.battleTheme === 'wars_on_mars' && unitType !== 'fire_archer' && unitType !== 'heavy_artillery') {
    speed = unitType === 'direct_artillery' ? 420 : 2200;
    weight = 0;
  } else if (sim.battleTheme === 'wars_on_mars' && unitType === 'heavy_artillery') {
    speed = 46;
    weight = 24;
  }
  if (ov) {
    if (typeof ov.speed === 'number' && Number.isFinite(ov.speed)) speed = Math.max(5, ov.speed);
    if (typeof ov.weight === 'number' && Number.isFinite(ov.weight)) weight = Math.max(0, ov.weight);
  }
  return effectiveProjectileRangeWorld(unitType, { speed, weight });
}

export function calcBallisticProjectile(
  distWorld: number,
  spec: Pick<UnitProjectileSpec, 'speed' | 'weight' | 'areaRadius'>,
  jitter = 1,
): { speed: number; arcHeight: number; launchAngleDeg: number } {
  const distMeters = Math.max(0.5, distWorld * WORLD_UNIT_METERS);
  const v = Math.max(5, (spec.speed || 38) * jitter);
  const weight = Math.max(0, spec.weight ?? 0);

  if (weight <= 0.001) {
    const flightSec = Math.max(0.08, Math.min(0.45, distMeters / Math.max(40, v)));
    return { speed: 1 / flightSec, arcHeight: 0, launchAngleDeg: 0 };
  }

  const gEff = 9.81 * Math.min(1.45, 0.85 + Math.log10(1 + weight) * 0.25);
  const ratio = (gEff * distMeters) / (v * v);
  const isHighArcIndirect = weight >= 12 && v <= 65;

  let launchAngleRad: number;
  if (isHighArcIndirect) {
    // High-angle indirect bombardment (howitzer / mortar / catapult) so shells arc high over walls
    const lowTheta = 0.5 * Math.asin(Math.min(0.95, Math.max(0.25, ratio)));
    launchAngleRad = Math.max(Math.PI * 0.20, Math.min(Math.PI * 0.38, Math.PI * 0.5 - lowTheta));
  } else if (ratio < 0.025) {
    // Flat direct trajectory (rifle, tank gun, railgun): negligible drop over 30–50m
    launchAngleRad = 0.5 * ratio;
  } else {
    launchAngleRad = 0.5 * Math.asin(Math.min(0.96, ratio));
  }

  const launchAngleDeg = (launchAngleRad * 180) / Math.PI;
  const arcHeight =
    launchAngleDeg < 1.2
      ? 0
      : Math.max(2, Math.min(92, distWorld * 0.25 * Math.tan(launchAngleRad) * 2.1));

  const cosTheta = Math.max(0.35, Math.cos(launchAngleRad));
  const rawFlight = distMeters / Math.max(10, v * cosTheta);
  const flightSec =
    v > 90
      ? Math.max(0.08, Math.min(0.58, rawFlight * 1.35))
      : Math.max(0.35, Math.min(5.2, rawFlight * 1.15));

  return {
    speed: 1 / flightSec,
    arcHeight,
    launchAngleDeg: Math.round(launchAngleDeg * 10) / 10,
  };
}

export function normalizeProjectileShape(raw: unknown, lengthFallback = 0): ProjectileShape {
  if (typeof raw === 'string') {
    const s = raw.trim().toLowerCase();
    if (s === 'line' || s === 'garis' || s === 'beam') return 'line';
    if (s === 'ball' || s === 'bola' || s === 'sphere' || s === 'circle' || s === 'orb') return 'ball';
    if (s === 'box' || s === 'kotak' || s === 'rect' || s === 'square') return 'box';
  }
  return lengthFallback > 0 ? 'line' : 'box';
}

export function resolveUnitProjectileSpec(
  sim: Pick<SiegeSimulation, 'battleTheme' | 'unitProjectiles'>,
  unitType: UnitTypeId,
  opts?: { side?: FactionSide; isFireBuff?: boolean; kindOverride?: Projectile['kind'] },
): UnitProjectileSpec & { shape: ProjectileShape } {
  const isMars = sim.battleTheme === 'wars_on_mars';
  const defSpec = UNIT_DEFINITIONS[unitType]?.projectile;
  const base: UnitProjectileSpec & { shape: ProjectileShape } = defSpec
    ? {
        ...defSpec,
        shape: normalizeProjectileShape(defSpec.shape, defSpec.length),
        color: [...defSpec.color] as [number, number, number, number],
      }
    : {
        shape: 'line',
        speed: 38,
        length: 4,
        weight: 0.05,
        areaRadius: 0,
        color: [0.94, 0.89, 0.78, 0.95],
        blendMode: 'normal',
        size: 2,
      };

  if (isMars && unitType !== 'fire_archer' && unitType !== 'heavy_artillery') {
    base.shape = 'line';
    base.speed = unitType === 'direct_artillery' ? 420 : 2200;
    base.length = 13;
    base.weight = 0;
    base.blendMode = 'additive';
    base.color = opts?.side === 'defender' ? [1.0, 0.30, 0.26, 0.88] : [0.25, 0.88, 1.0, 0.88];
  } else if (isMars && unitType === 'heavy_artillery') {
    base.shape = 'ball';
    base.speed = 46;
    base.length = 0;
    base.weight = 24;
    base.areaRadius = 13;
    base.blendMode = 'additive';
    base.trail = true;
    base.size = 5;
    base.color = [0.25, 0.95, 1.0, 0.95];
  }

  const ov = sim.unitProjectiles?.[unitType] as (Partial<UnitProjectileSpec> & { renderType?: unknown }) | undefined;
  if (ov) {
    if (typeof ov.speed === 'number' && Number.isFinite(ov.speed)) base.speed = Math.max(5, ov.speed);
    if (typeof ov.length === 'number' && Number.isFinite(ov.length)) base.length = Math.max(0, ov.length);
    if (typeof ov.weight === 'number' && Number.isFinite(ov.weight)) base.weight = Math.max(0, ov.weight);
    if (typeof ov.areaRadius === 'number' && Number.isFinite(ov.areaRadius)) base.areaRadius = Math.max(0, ov.areaRadius);
    if (Array.isArray(ov.color) && ov.color.length >= 3) base.color = normalizeRgba(ov.color);
    if (ov.blendMode === 'additive' || ov.blendMode === 'normal' || ov.blendMode === 'subtract') {
      base.blendMode = ov.blendMode;
    }
    if (typeof ov.trail === 'boolean') base.trail = ov.trail;
    if (typeof ov.size === 'number' && Number.isFinite(ov.size)) base.size = Math.max(1, ov.size);
    if (ov.shape !== undefined || ov.renderType !== undefined) {
      base.shape = normalizeProjectileShape(ov.shape ?? ov.renderType, base.length);
    } else if (typeof ov.length === 'number') {
      base.shape = base.length > 0 ? 'line' : 'ball';
    }
  } else if (opts?.kindOverride === 'laser') {
    base.shape = 'line';
    base.speed = 2200;
    base.length = 13;
    base.weight = 0;
    base.areaRadius = 0;
    base.blendMode = 'additive';
    base.color = opts?.side === 'defender' ? [1.0, 0.30, 0.26, 0.88] : [0.25, 0.88, 1.0, 0.88];
  } else if (opts?.isFireBuff && base.blendMode !== 'additive') {
    base.trail = true;
    base.areaRadius = Math.max(base.areaRadius, 7);
    base.color = [1.0, 0.65, 0.22, 0.98];
  }

  return base;
}

export function resolveUnitImpactFx(
  sim: Pick<SiegeSimulation, 'unitImpactFx'>,
  unitType?: UnitTypeId,
): { explosionScale: number; bloodScale: number; knockbackScale: number; explosionColor?: [number, number, number] } {
  const ov = unitType ? sim.unitImpactFx?.[unitType] : undefined;
  const clampScale = (v: unknown, def = 1) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(3, v)) : def;
  let explosionColor: [number, number, number] | undefined;
  if (Array.isArray(ov?.explosionColor) && ov.explosionColor.length >= 3) {
    const [r, g, b] = normalizeRgba([ov.explosionColor[0], ov.explosionColor[1], ov.explosionColor[2], 1]);
    explosionColor = [r, g, b];
  }
  return {
    explosionScale: clampScale(ov?.explosionScale, 1),
    bloodScale: clampScale(ov?.bloodScale, 1),
    knockbackScale: clampScale(ov?.knockbackScale, 1),
    ...(explosionColor ? { explosionColor } : {}),
  };
}

export function resolveUnitAttackSfx(
  sim: Pick<SiegeSimulation, 'unitImpactFx'>,
  unitType?: UnitTypeId,
): UnitAttackSfxId {
  const raw = unitType ? sim.unitImpactFx?.[unitType]?.attackSfx : undefined;
  switch (raw) {
    case 'none':
    case 'volley':
    case 'laserRifle':
    case 'plasmaBlast':
    case 'swordClash':
    case 'siegeImpact':
    case 'directArtillery':
    case 'horn':
    case 'drum':
      return raw;
    default:
      return 'auto';
  }
}

/**
 * Ryan 19 Des: SUARA KENA per unit (unitImpactFx[].impactSfx).
 * 'auto' = proyektil kecil senyap, proyektil besar/berat boom ledakan generik.
 * 'none' = benar-benar tanpa suara kena; selain itu memutar SFX pilihan user.
 */
export function resolveUnitImpactSfx(
  sim: Pick<SiegeSimulation, 'unitImpactFx'>,
  unitType?: UnitTypeId,
): UnitAttackSfxId {
  const raw = unitType ? sim.unitImpactFx?.[unitType]?.impactSfx : undefined;
  switch (raw) {
    case 'none':
    case 'volley':
    case 'laserRifle':
    case 'plasmaBlast':
    case 'swordClash':
    case 'siegeImpact':
    case 'directArtillery':
    case 'horn':
    case 'drum':
      return raw;
    default:
      return 'auto';
  }
}

/** Play the chosen synthesized attack sound for a unit. */
export function playUnitAttackSfx(sfx: UnitAttackSfxId, intensity = 1): void {
  switch (sfx) {
    case 'none':
      break;
    case 'volley':
      soundFX.playVolley();
      break;
    case 'laserRifle':
      soundFX.playLaserRifle(intensity);
      break;
    case 'plasmaBlast':
      soundFX.playPlasmaBlast();
      break;
    case 'swordClash':
      soundFX.playSwordClash(intensity);
      break;
    case 'siegeImpact':
      soundFX.playSiegeImpact();
      break;
    case 'directArtillery':
      soundFX.playDirectArtillery();
      break;
    case 'horn':
      soundFX.playHorn();
      break;
    case 'drum':
      soundFX.playDrum();
      break;
    default:
      break;
  }
}

export interface Particle {
  wx: number;
  wy: number;
  wz: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  r: number;
  g: number;
  b: number;
  a: number;
  size: number;
  spriteKind?: 'fire' | 'smoke';
  /** Gentle directional wind drift (world units/s), e.g. along projectile travel direction. */
  windX?: number;
  windY?: number;
  /** Per-second velocity damping so initial blast decelerates into a gentle drift. */
  drag?: number;
  /** Subtle rotating wind eddy phase/speed (radians & rad/s). */
  swirlPhase?: number;
  swirlSpeed?: number;
  /** When set, particle scales down toward 0.25× its size as life fades out. */
  shrinkFade?: boolean;
  /** Downward gravity acceleration (world height units/s²). */
  gravity?: number;
  /** When true, leaves a persistent ground debris square (bloodStains) on impact with wz <= 0. */
  leaveStain?: boolean;
  /** When true, leaves a persistent 2.5D baked rumble sprite (building debris) on impact with wz <= 0. */
  leaveRumble?: boolean;
  /** Variant index (0..19) for airborne rumble sprite rendering. */
  rumbleVariant?: number;
}

export interface BattleLogEntry {
  id: string;
  text: string;
  tone: 'info' | 'alert' | 'victory';
}

export interface StructureCollider {
  id: string;
  type: StructureType;
  ownerSide: FactionSide;
  cx: number;
  cy: number;
  hx: number;
  hy: number;
  st: PlacedStructure;
}

export interface ObstacleGrid {
  cellSize: number;
  cols: number;
  worldSize: number;
  cells: StructureCollider[][];
  all: StructureCollider[];
  teamBySide: Record<string, number>;
}

const ALL_SIDES: FactionSide[] = ['attacker', 'defender', 'faction_2', 'faction_3'];

export interface NavGrid {
  cellSize: number;
  cols: number;
  worldSize: number;
  attackerCost: Uint8Array;
  defenderCost: Uint8Array;
  sideCosts: Record<string, Uint8Array>;
  /** Faktor biaya A* per sel: <1 di jalan supaya pathfinder memilih jalan (lebih cepat). */
  roadCost?: Float32Array;
  // Reusable zero-GC A* scratch buffers
  gScore: Float32Array;
  fScore: Float32Array;
  parent: Int32Array;
  visited: Uint32Array;
  closed: Uint32Array;
  heap: Int32Array;
  searchId: number;
}

export interface SkirmishEconomy {
  gold: number;
  grain: number;
  incomeGold: number;
  incomeGrain: number;
  /** Gross gold income before soldier upkeep (incomeGold is the NET figure). */
  incomeGoldGross: number;
  /** Gold upkeep per second for living soldiers (aliveCount x rate). */
  upkeepGold: number;
  /** Smoothed gold per second actually spent on structure auto-repair (not part of incomeGold). */
  repairGoldRate: number;
  civilianPop: number;
  militaryPop: number;
  totalPop: number;
  popCap: number;
  popGrowthRate: number;
  hasBarracks: boolean;
  hasForge: boolean;
}

export interface FactionRuntimeState {
  side: FactionSide;
  teamId: number;
  name: string;
  tag: string;
  actorName: string;
  color: string;
  soldTint: [number, number, number];
  bannerTint: [number, number, number];
  town: FortressBounds;
  rallyPoint: { x: number; y: number };
  economy: SkirmishEconomy;
  palaceHp: number;
  palaceMaxHp: number;
  aliveCount: number;
  initialCount: number;
  kills: number;
  losses: number;
  recentKills: number;
  recentLosses: number;
  morale: number;
  aiDecisionTimer: number;
  aiWaveCount: number;
  /** Telemetri: jumlah skuad staging pada koordinator terakhir (deteksi perubahan untuk log). */
  aiLastStagedCount?: number;
  /** Ryan 23 Des: waktu game saat skuad pertama mulai menunggu gelombang (anti-deadlock). */
  aiWaveWaitSince?: number;
  /** Telemetri: waktu game log "alasan skip rekrut" terakhir (rate-limit). */
  aiLastSkipLogAt?: number;
  eliminated: boolean;
  isPlayer: boolean;
}

function parseHexTint(hex: string, strength: number): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean.length === 6 ? clean : 'D04030', 16);
  const fr = ((n >> 16) & 255) / 255;
  const fg = ((n >> 8) & 255) / 255;
  const fb = (n & 255) / 255;
  const base = 1 - strength;
  return [base + fr * strength, base + fg * strength, base + fb * strength];
}

function areSidesAlliedOnGrid(grid: ObstacleGrid, a: FactionSide, b: FactionSide): boolean {
  if (a === b) return true;
  const ta = grid.teamBySide[a];
  const tb = grid.teamBySide[b];
  return ta !== undefined && tb !== undefined && ta === tb;
}

export function getFaction(sim: SiegeSimulation, side: FactionSide): FactionRuntimeState {
  return sim.factionMap[side] ?? sim.factions[0];
}

export function isHostile(sim: SiegeSimulation, sideA: FactionSide, sideB: FactionSide): boolean {
  if (sideA === sideB) return false;
  return getFaction(sim, sideA).teamId !== getFaction(sim, sideB).teamId;
}

export function isPlayerTeam(sim: SiegeSimulation, side: FactionSide): boolean {
  return getFaction(sim, side).teamId === sim.playerTeamId;
}

export function isLocalViewerTeam(sim: SiegeSimulation, side: FactionSide): boolean {
  if (!sim.localViewerSide) return isPlayerTeam(sim, side);
  return getFaction(sim, side).teamId === getFaction(sim, sim.localViewerSide).teamId;
}

function findNearestEnemyTown(sim: SiegeSimulation, mySide: FactionSide, wx: number, wy: number): FortressBounds {
  let bestAlive: FortressBounds | null = null;
  let bestAliveD2 = Infinity;
  let bestAny: FortressBounds | null = null;
  let bestAnyD2 = Infinity;
  for (const f of sim.factions) {
    if (!isHostile(sim, f.side, mySide)) continue;
    const d2 = (f.town.centerX - wx) ** 2 + (f.town.centerY - wy) ** 2;
    if (!f.eliminated && d2 < bestAliveD2) {
      bestAliveD2 = d2;
      bestAlive = f.town;
    }
    if (d2 < bestAnyD2) {
      bestAnyD2 = d2;
      bestAny = f.town;
    }
  }
  return bestAlive ?? bestAny ?? sim.enemyTown;
}

export interface TreeProximityGrid {
  cell: number;
  cols: number;
  buckets: LandscapeTree[][];
}

export interface BloodStain {
  wx: number;
  wy: number;
  wz: number;
  size: number;
  r: number;
  g: number;
  b: number;
  a: number;
  /** True for explosion/rubble debris stains (renders even when gore is off). */
  isDebris?: boolean;
}

function getStructureImpactHeight(type: StructureType): number {
  switch (type) {
    case 'palace':
      return 14 + detRandom() * 10;
    case 'watchtower':
      return 13 + detRandom() * 9;
    case 'gatehouse':
    case 'wall_h':
    case 'wall_v':
    case 'wall_corner':
      return 8 + detRandom() * 6;
    case 'barracks':
    case 'granary':
    case 'forge':
    case 'house':
    case 'market':
    case 'camp':
      return 6 + detRandom() * 6;
    case 'palisade':
      return 3 + detRandom() * 3;
    default:
      return 4 + detRandom() * 4;
  }
}

function getRuinFxScale(type: StructureType): { fireScale: number; smokeScale: number } {
  switch (type) {
    case 'palace':
      return { fireScale: 1.45, smokeScale: 1.45 };
    case 'gatehouse':
    case 'watchtower':
      return { fireScale: 1.2, smokeScale: 1.25 };
    case 'barracks':
    case 'granary':
    case 'forge':
    case 'market':
      return { fireScale: 1.0, smokeScale: 1.05 };
    case 'house':
    case 'camp':
    case 'wall_h':
    case 'wall_v':
    case 'wall_corner':
      return { fireScale: 0.78, smokeScale: 0.82 };
    case 'palisade':
      return { fireScale: 0.55, smokeScale: 0.60 };
    default:
      return { fireScale: 0.85, smokeScale: 0.90 };
  }
}

function sampleImpactSurfaceColor(
  sim: SiegeSimulation,
  wx: number,
  wy: number,
  hitStructType?: StructureType,
): [number, number, number] {
  const j = (detRandom() - 0.5) * 0.08;
  const cl = (v: number) => Math.max(0.06, Math.min(0.95, v + j));
  if (hitStructType) {
    const roll = detRandom();
    if (roll < 0.55) {
      // Masonry / stone / brick tones
      const v = 0.42 + detRandom() * 0.22;
      return [cl(v * 1.03), cl(v), cl(v * 0.94)];
    }
    if (roll < 0.80) {
      // Timber / roof wood tones
      return [cl(0.46 + detRandom() * 0.12), cl(0.32 + detRandom() * 0.09), cl(0.20 + detRandom() * 0.06)];
    }
    // Scorched / dark slate
    const d = 0.22 + detRandom() * 0.12;
    return [cl(d), cl(d * 0.96), cl(d * 0.92)];
  }
  if (sim.battleTheme === 'wars_on_mars') {
    return [cl(0.56 + detRandom() * 0.16), cl(0.26 + detRandom() * 0.10), cl(0.15 + detRandom() * 0.07)];
  }
  const { heightSize, worldSize, terrainMasks } = sim.landscape;
  const hx = Math.max(0, Math.min(heightSize - 1, Math.floor((wx / worldSize) * (heightSize - 1))));
  const hy = Math.max(0, Math.min(heightSize - 1, Math.floor((wy / worldSize) * (heightSize - 1))));
  const idx = (hy * heightSize + hx) * 4;
  if (terrainMasks[idx] > 55 || terrainMasks[idx + 2] > 110) {
    // Water / wet mud
    return [cl(0.36 + detRandom() * 0.10), cl(0.44 + detRandom() * 0.12), cl(0.46 + detRandom() * 0.12)];
  }
  if (terrainMasks[idx + 1] > 70) {
    // Road / packed dirt
    return [cl(0.48 + detRandom() * 0.12), cl(0.40 + detRandom() * 0.10), cl(0.28 + detRandom() * 0.08)];
  }
  if (terrainMasks[idx + 3] > 60) {
    // Grass / turf / earth
    return [cl(0.30 + detRandom() * 0.12), cl(0.36 + detRandom() * 0.12), cl(0.18 + detRandom() * 0.08)];
  }
  // Dry soil / gravel
  return [cl(0.46 + detRandom() * 0.14), cl(0.38 + detRandom() * 0.10), cl(0.25 + detRandom() * 0.09)];
}

export interface FallenBanner {
  squadId: string;
  side: FactionSide;
  wx: number;
  wy: number;
  wz: number;
  fallTime: number;
  fallWallMs?: number;
  fallAngle: number;
  atlasIndex: number;
}

export interface RubbleDebrisItem {
  wx: number;
  wy: number;
  wz: number;
  variant: number;
  r?: number;
  g?: number;
  b?: number;
}

const MAX_RUBBLE_DEBRIS = 1200;

function pushRubbleDebris(
  sim: SiegeSimulation,
  wx: number,
  wy: number,
  rSrc: number,
  gSrc: number,
  bSrc: number,
  variant?: number,
): void {
  const { heightSize, worldSize, terrainMasks } = sim.landscape;
  const hx = Math.max(0, Math.min(heightSize - 1, Math.floor((wx / worldSize) * (heightSize - 1))));
  const hy = Math.max(0, Math.min(heightSize - 1, Math.floor((wy / worldSize) * (heightSize - 1))));
  const idx = (hy * heightSize + hx) * 4;
  if (terrainMasks[idx] > 55 || terrainMasks[idx + 2] > 110) return; // jangan taruh debris di atas air
  const og = sim.obstacleGrid;
  const oc = Math.floor(wx / og.cellSize);
  const or = Math.floor(wy / og.cellSize);
  if (oc >= 0 && or >= 0 && oc < og.cols && or < og.cols) {
    const colliders = og.cells[or * og.cols + oc];
    if (colliders) {
      for (let ci = 0; ci < colliders.length; ci++) {
        const c = colliders[ci];
        if (Math.abs(wx - c.cx) < c.hx && Math.abs(wy - c.cy) < c.hy) return;
      }
    }
  }
  if (!sim.rubbleDebris) sim.rubbleDebris = [];
  const lum = Math.max(0.25, (rSrc + gSrc + bSrc) / 3);
  const item: RubbleDebrisItem = {
    wx,
    wy,
    wz: sampleHeightAt(sim.landscape, wx, wy),
    variant: variant ?? Math.floor(detRandom() * 20),
    r: Math.min(1.0, (0.45 + (rSrc / lum) * 0.48) * 0.78),
    g: Math.min(1.0, (0.45 + (gSrc / lum) * 0.48) * 0.78),
    b: Math.min(1.0, (0.45 + (bSrc / lum) * 0.48) * 0.78),
  };
  if (sim.rubbleDebris.length >= MAX_RUBBLE_DEBRIS) {
    const victimIdx = Math.floor(detRandom() * sim.rubbleDebris.length);
    sim.rubbleDebris[victimIdx] = item;
  } else {
    sim.rubbleDebris.push(item);
  }
}

export interface SiegeSimulation {
  battleTheme: BattleThemeId;
  map: FortressMapData;
  landscape: ContinuousLandscape;
  /** Grid spasial pohon untuk cek kerusakan HP pohon di sekitar titik tempur. */
  treeGrid?: TreeProximityGrid;
  structures: PlacedStructure[];
  obstacleGrid: ObstacleGrid;
  navGrid: NavGrid;
  navVersion: number;
  squads: Squad[];
  soldiers: Soldier[];
  /** Settled corpses separated from sim.soldiers so active simulation loops only scan living units. */
  corpses?: Soldier[];
  ambientCitizens: AmbientCitizen[];
  projectiles: Projectile[];
  particles: Particle[];
  bloodStains: BloodStain[];
  rubbleDebris?: RubbleDebrisItem[];
  fallenBanners: FallenBanner[];
  orderPings: { wx: number; wy: number; life: number; maxLife: number; isAttack: boolean }[];
  weather: WeatherType;
  timeOfDay: TimeOfDay;
  difficulty: SkirmishDifficulty;
  playerColor: string;
  enemyColor: string;
  playerTeamId: number;
  factions: FactionRuntimeState[];
  factionMap: Record<string, FactionRuntimeState>;
  playerTown: FortressBounds;
  enemyTown: FortressBounds;
  playerRallyPoint: { x: number; y: number };
  playerEconomy: SkirmishEconomy;
  enemyEconomy: SkirmishEconomy;
  productionQueue: ProductionQueueItem[];
  playerKills: number;
  playerLosses: number;
  recentPlayerKills: number;
  recentPlayerLosses: number;
  playerMorale: number;
  enemyMorale: number;
  lastRetreatLogAt: number;
  trailSize: number;
  trailValues: Float32Array;
  trailBytes: Uint8Array;
  trailDirty: boolean;
  /** Ryan 23 Des: true saat ada pohon yang baru runtuh — view re-bake canopy AO. */
  canopyDirty?: boolean;
  /** Ryan 23 Des: timeAccumulator SFX runtuh pohon terakhir (pembatas suara). */
  treeCollapseSfxAt?: number;
  fogSize: number;
  fogBytes: Uint8Array;
  fogBytesByTeam?: Record<number, Uint8Array>;
  fogDirty: boolean;
  /** Ryan 26 Des: false = fog of war mati (seluruh peta terlihat). undefined = nyala. */
  fogOfWar?: boolean;
  localViewerSide?: FactionSide;
  /** Ryan 26 Des: true = mayat tidak hilang karena umur dan tidak pudar. undefined = perilaku lama. */
  keepCorpses?: boolean;
  /** true = percikan & bercak darah aktif (default true). false = nonaktifkan efek darah. */
  gore?: boolean;
  /** Jumlah frame klip attack asli per unit|side (disinkronkan atlas via syncAttackClipFrames). */
  attackClipFrames?: Record<string, number>;
  tempVisionZones: { wx: number; wy: number; radius: number; ttl: number; teamId?: number }[];
  scoutRespawnTimers: number[];
  autoRepairPlayer: boolean;
  autoAttackRecruits: boolean;
  damagedFriendlySafe: number;
  damagedFriendlyBlocked: number;
  playerPalaceHp: number;
  playerPalaceMaxHp: number;
  enemyPalaceHp: number;
  enemyPalaceMaxHp: number;
  nextSoldierId: number;
  nextSquadSeq: number;
  aiDecisionTimer: number;
  aiWaveCount: number;
  tick: number;
  timeAccumulator: number;
  rngState?: number;
  deterministicMode?: boolean;
  suppressAudio?: boolean;
  multiplayerPvp?: boolean;
  paused: boolean;
  speedMultiplier: 1 | 2 | 3;
  attackerInitialCount: number;
  defenderInitialCount: number;
  attackerAlive: number;
  defenderAlive: number;
  breachedGates: number;
  winner: FactionSide | null;
  continueAfterWin?: boolean;
  activeBuffs: {
    attackerFireBoostUntil: number;
    attackerSpeedBoostUntil: number;
    attackerDefenseBoostUntil: number;
  };
  unitProjectiles?: Partial<Record<string, Partial<UnitProjectileSpec>>>;
  unitImpactFx?: Partial<Record<string, UnitImpactFxSpec>>;
  /** Per-unit footprint spacing in world units (voxel bbox × 1.2), supplied by the theme loader. */
  unitSpacing?: Partial<Record<UnitTypeId, number>>;
  /** Ryan 19 Des: DEBUG Balance Lab — render lingkaran radius fisik tiap unit (collision footprint). */
  debugFootprint?: boolean;
  /** Selected soldier ID whose 20 Hz / 100-point ghost movement trail is recorded & drawn. */
  debugTrailSoldierId?: number | null;
  themeTextConfig?: VoxelThemeTextConfig;
  /** Multi-theme per-side overrides (index 0 = main theme atlas, 1..3 = guest theme atlases). */
  sideThemeIds?: Partial<Record<FactionSide, string>>;
  sideAtlasIndex?: Partial<Record<FactionSide, number>>;
  sideUnitStats?: Partial<Record<FactionSide, Record<string, Record<string, number | undefined>>>>;
  sideProjectiles?: Partial<Record<FactionSide, Partial<Record<string, Partial<UnitProjectileSpec>>>>>;
  sideImpactFx?: Partial<Record<FactionSide, Partial<Record<string, UnitImpactFxSpec>>>>;
  sideThemeTextConfig?: Partial<Record<FactionSide, VoxelThemeTextConfig>>;
  /** Per-town atlas slot index aligned with landscape.townBounds[0..3] (0 = main theme, 1..3 = guest). */
  townAtlasIndex?: number[];
  /** World-space blend radius outside guest fortress walls for terrain & flora/fauna blending. */
  townBlendRadius?: number;
  logs: BattleLogEntry[];
  /** Ryan 23 Des: ring buffer telemetri keputusan AI (1 baris per keputusan/15 dtk) — tampil di panel "Log AI" HUD, tidak mengganggu battle log pemain. */
  aiDebugLog: string[];
  /** Ryan 23 Des: hook opsional — dipanggil setiap baris log AI baru (dipakai view untuk mengarsip ke ai.txt via server). */
  onAiDebugLine?: (line: string) => void;
  /** Waktu game saat snapshot telemetri periodik terakhir. */
  aiTelemetryLastAt?: number;
  // --- Balance Lab sandbox mode (manual free spawn, no AI / economy / fog) ---
  sandboxMode?: boolean;
  sandboxStarted?: boolean;
  sandboxStartedAt?: number;
  sandboxEndedAt?: number;
  sandboxFirstBloodAt?: number;
  /** Outcome recorded when one side is wiped out (or stopped manually). */
  sandboxWinner?: FactionSide | 'draw' | null;
  /** True when the run ended automatically (one side wiped) or via "Akhiri". */
  sandboxStopped?: boolean;
  balanceStats?: Record<string, BalanceLabUnitStat>;
}

export interface BalanceLabUnitStat {
  side: FactionSide;
  unitType: UnitTypeId;
  squads: number;
  spawned: number;
  alive: number;
  losses: number;
  kills: number;
  damageDealt: number;
  healingDone: number;
}

export interface BalanceLabReport {
  winner: FactionSide | 'draw' | null;
  /** Outcome decided (one side wiped or manual stop). The sim may still run. */
  ended: boolean;
  /** Sim frozen by the user's manual "Akhiri". */
  stopped: boolean;
  durationSec: number;
  firstBloodSec: number | null;
  attackerAlive: number;
  defenderAlive: number;
  attackerSpawned: number;
  defenderSpawned: number;
  attackerLosses: number;
  defenderLosses: number;
  units: BalanceLabUnitStat[];
}

function balanceStatKey(side: FactionSide, unitType: UnitTypeId): string {
  return `${side}:${unitType}`;
}

function ensureBalanceStat(
  sim: SiegeSimulation,
  side: FactionSide,
  unitType: UnitTypeId,
): BalanceLabUnitStat {
  if (!sim.balanceStats) sim.balanceStats = {};
  const key = balanceStatKey(side, unitType);
  let stat = sim.balanceStats[key];
  if (!stat) {
    stat = {
      side,
      unitType,
      squads: 0,
      spawned: 0,
      alive: 0,
      losses: 0,
      kills: 0,
      damageDealt: 0,
      healingDone: 0,
    };
    sim.balanceStats[key] = stat;
  }
  return stat;
}

function recordBalanceDamage(
  sim: SiegeSimulation,
  side: FactionSide,
  unitType: UnitTypeId,
  amount: number,
) {
  if (!sim.sandboxMode || !Number.isFinite(amount) || amount <= 0) return;
  ensureBalanceStat(sim, side, unitType).damageDealt += amount;
}

function recordBalanceHeal(
  sim: SiegeSimulation,
  side: FactionSide,
  unitType: UnitTypeId,
  amount: number,
) {
  if (!sim.sandboxMode || !Number.isFinite(amount) || amount <= 0) return;
  ensureBalanceStat(sim, side, unitType).healingDone += amount;
}

function getStructureHalfExtents(
  st: PlacedStructure,
): { hx: number; hy: number; ox: number; oy: number; sortOffset: number } | null {
  // Voxel structures anchor their ground origin (0,0,0) directly at (st.x, st.y),
  // sized strictly at 1 voxel = 10cm (4 voxels = 1 world unit).
  switch (st.type) {
    case 'none':
    case 'moat':
    case 'bridge':
    case 'rice_paddy':
      return null;
    case 'wall_h':
      return { hx: 20, hy: 5, ox: 0, oy: 0, sortOffset: 0 };
    case 'wall_v':
      return { hx: 5, hy: 20, ox: 0, oy: 0, sortOffset: 0 };
    case 'wall_corner':
      return { hx: 13, hy: 13, ox: 0, oy: 0, sortOffset: 0 };
    case 'gatehouse': {
      const horiz = st.angle === 0 || st.angle === 2;
      return horiz
        ? { hx: 34, hy: 9, ox: 0, oy: 0, sortOffset: 0 }
        : { hx: 9, hy: 34, ox: 0, oy: 0, sortOffset: 0 };
    }
    case 'watchtower':
      return { hx: 12, hy: 12, ox: 0, oy: 0, sortOffset: 2 };
    case 'palace':
      return { hx: 22, hy: 17, ox: 0, oy: 0, sortOffset: 2 };
    case 'barracks':
      return { hx: 16, hy: 11, ox: 0, oy: 0, sortOffset: 0 };
    case 'granary':
      return { hx: 12, hy: 12, ox: 0, oy: 0, sortOffset: 0 };
    case 'forge':
      return { hx: 13, hy: 11, ox: 0, oy: 0, sortOffset: 0 };
    case 'market':
    case 'house': {
      // Rectangular city buildings: 90° rotations swap the collider extents.
      const vert = st.angle === 1 || st.angle === 3;
      const hx = st.type === 'market' ? 13 : 12;
      const hy = st.type === 'market' ? 11 : 10;
      return vert
        ? { hx: hy, hy: hx, ox: 0, oy: 0, sortOffset: 0 }
        : { hx, hy, ox: 0, oy: 0, sortOffset: 0 };
    }
    case 'camp':
      return { hx: 15, hy: 9, ox: 0, oy: 0, sortOffset: 0 };
    case 'palisade': {
      const horiz = st.angle === 0 || st.angle === 2;
      return horiz
        ? { hx: 16, hy: 4, ox: 0, oy: 0, sortOffset: 0 }
        : { hx: 4, hy: 16, ox: 0, oy: 0, sortOffset: 0 };
    }
    default:
      return null;
  }
}

// PLAN-BBOX-1M F9: strip vertikal gerbang (pengganti split-2 F7).
// Diukur dari sprite atlas gerbang yang di-bake (kerajaan_doraemon_v4,
// kerajaan_saiya, romance_3_kingdom, moon_cyberwar — semua angle 0-3):
// lubang terowongan yang tembus pandang ada di UV ~[0.25, 0.57] untuk gerbang
// horizontal (angle 0/2) dan ~[0.43, 0.75] untuk gerbang vertikal (angle 1/3),
// pusatnya bergeser +/-0.10 dari anchorX (bukan 0.50) karena muka depan
// gerbang (kedalaman 70 voxel = 23,3 unit) menggeser proyeksi isometrik.
// Strip: 6 — dua strip dinding kiri, dua strip lubang, dua strip dinding
// kanan. sortY tiap strip dihitung dari titik tanah di tengah stripnya
// (bukan dari setengah collider seperti F7 — collider 68 unit memampatkan
// rentang sortY jadi 19 unit iso, padahal sprite selebar r.w membentang
// ~42 unit iso; itu penyebab utama split-2 "tidak cukup").
// axisOffset = jarak (unit dunia) titik tanah strip dari pusat gerbang
// sepanjang sumbu panjangnya.
export function computeGatehouseStrips(rectW: number, anchorX: number, horizGate: boolean): { u0: number; u1: number; axisOffset: number }[] {
  const span = rectW / 1.12; // (wx-wy) yang dicakup rect: iso.x = (wx-wy)*1.12
  const shift = horizGate ? -0.10 : 0.10; // pusat lubang vs anchorX (terukur)
  const oL = anchorX + shift - 0.16; // tepi kiri lubang (setengah lebar 0.16 terukur)
  const oC = anchorX + shift; // tengah lubang
  const oR = anchorX + shift + 0.16; // tepi kanan lubang
  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
  const bounds = [0, clamp01(oL / 2), clamp01(oL), clamp01(oC), clamp01(oR), clamp01((oR + 1) / 2), 1];
  const out: { u0: number; u1: number; axisOffset: number }[] = [];
  for (let i = 0; i < bounds.length - 1; i++) {
    const f0 = bounds[i];
    const f1 = bounds[i + 1];
    if (f1 - f0 < 0.01) continue;
    const uvCenter = (f0 + f1) / 2;
    // Gerbang vertikal: sumbu panjang = Y; UV naik = (wx-wy) naik = wy turun.
    const axisOffset = (horizGate ? 1 : -1) * (uvCenter - anchorX) * span;
    out.push({ u0: f0, u1: f1, axisOffset });
  }
  return out;
}

export function buildObstacleGrid(
  structures: PlacedStructure[],
  worldSize = 1600,
  forestZones: { x: number; y: number }[][] = [],
  teamBySide: Record<string, number> = { attacker: 0, defender: 1, faction_2: 2, faction_3: 3 },
  landscape?: ContinuousLandscape,
): ObstacleGrid {
  const cellSize = 32;
  const cols = Math.ceil(worldSize / cellSize) + 1;
  const cells: StructureCollider[][] = Array.from({ length: cols * cols }, () => []);
  const all: StructureCollider[] = [];

  const registerCollider = (col: StructureCollider) => {
    all.push(col);
    const minCx = Math.max(0, Math.floor((col.cx - col.hx - 8) / cellSize));
    const maxCx = Math.min(cols - 1, Math.floor((col.cx + col.hx + 8) / cellSize));
    const minCy = Math.max(0, Math.floor((col.cy - col.hy - 8) / cellSize));
    const maxCy = Math.min(cols - 1, Math.floor((col.cy + col.hy + 8) / cellSize));
    for (let gy = minCy; gy <= maxCy; gy++) {
      for (let gx = minCx; gx <= maxCx; gx++) {
        cells[gy * cols + gx].push(col);
      }
    }
  };

  for (const st of structures) {
    const ext = getStructureHalfExtents(st);
    if (!ext) continue;
    // PLAN-BBOX-1M F7: gatehouse bukan satu AABB — daftarkan 2 pilar + 1 lubang.
    // Lubang bersih kontrak §C: >=100 voxel = 10 m ~= 33 world unit, di tengah
    // (OPEN_HALF = 16.5). Pilar tipe wall_h/wall_v (solid untuk semua pihak);
    // lubang tipe gatehouse (skip bila sekutu / solid bila musuh — logika skip
    // yang sudah ada). Daun pintu selalu terbuka jadi tidak ada yang menutup jalur.
    if (st.type === 'gatehouse') {
      const OPEN_HALF = 16.5;
      const horiz = st.angle === 0 || st.angle === 2;
      const ownerSide = st.ownerSide ?? 'defender';
      if (horiz) {
        const pillarHx = (ext.hx - OPEN_HALF) / 2;
        const pillarOff = OPEN_HALF + pillarHx;
        registerCollider({ id: `${st.id}:pillarL`, type: 'wall_h', ownerSide, cx: st.x + ext.ox - pillarOff, cy: st.y + ext.oy, hx: pillarHx, hy: ext.hy, st });
        registerCollider({ id: `${st.id}:pillarR`, type: 'wall_h', ownerSide, cx: st.x + ext.ox + pillarOff, cy: st.y + ext.oy, hx: pillarHx, hy: ext.hy, st });
        registerCollider({ id: `${st.id}:opening`, type: 'gatehouse', ownerSide, cx: st.x + ext.ox, cy: st.y + ext.oy, hx: OPEN_HALF, hy: ext.hy, st });
      } else {
        const pillarHy = (ext.hy - OPEN_HALF) / 2;
        const pillarOff = OPEN_HALF + pillarHy;
        registerCollider({ id: `${st.id}:pillarL`, type: 'wall_v', ownerSide, cx: st.x + ext.ox, cy: st.y + ext.oy - pillarOff, hx: ext.hx, hy: pillarHy, st });
        registerCollider({ id: `${st.id}:pillarR`, type: 'wall_v', ownerSide, cx: st.x + ext.ox, cy: st.y + ext.oy + pillarOff, hx: ext.hx, hy: pillarHy, st });
        registerCollider({ id: `${st.id}:opening`, type: 'gatehouse', ownerSide, cx: st.x + ext.ox, cy: st.y + ext.oy, hx: ext.hx, hy: OPEN_HALF, st });
      }
      continue;
    }
    registerCollider({
      id: st.id,
      type: st.type,
      ownerSide: st.ownerSide ?? 'defender',
      cx: st.x + ext.ox,
      cy: st.y + ext.oy,
      hx: ext.hx,
      hy: ext.hy,
      st,
    });
  }

  // Stamp impassable dense forest zones into obstacle grid (blocks troops & A* pathfinding)
  for (let zi = 0; zi < forestZones.length; zi++) {
    const poly = forestZones[zi];
    if (poly.length < 3) continue;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of poly) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    const step = 20;
    for (let fy = Math.max(8, minY); fy <= Math.min(worldSize - 8, maxY); fy += step) {
      for (let fx = Math.max(8, minX); fx <= Math.min(worldSize - 8, maxX); fx += step) {
        if (!pointInPolygon(fx, fy, poly)) continue;
        const dummySt: PlacedStructure = {
          id: `forest_obs_${zi}_${Math.round(fx)}_${Math.round(fy)}`,
          type: 'none',
          x: fx,
          y: fy,
          angle: 0,
          hp: 99999,
          maxHp: 99999,
          breached: false,
        };
        registerCollider({
          id: dummySt.id,
          type: 'wall_h',
          ownerSide: 'defender',
          cx: fx,
          cy: fy,
          hx: 11,
          hy: 11,
          st: dummySt,
        });
      }
    }
  }

  // PLAN-AIR-DALAM: air dalam (danau/laut) = penghalang seperti zona hutan.
  // Diturunkan dari TINGGI heightmap (h < deepWaterLevel), bukan nilai R —
  // sungai (R bisa 255) dangkal & tetap bisa dilewati. Collider dummy wall_h
  // step 20 hx/hy 11 (pola zona hutan) menutup A* + steer + push-out sekaligus.
  if (landscape) {
    const { heightSize, worldSize: ws, heightmap } = landscape;
    const level = landscape.deepWaterLevel ?? -6;
    for (let iy = 0; iy < heightSize; iy += 2) {
      for (let ix = 0; ix < heightSize; ix += 2) {
        if (heightmap[iy * heightSize + ix] >= level) continue;
        const dwx = (ix / (heightSize - 1)) * ws;
        const dwy = (iy / (heightSize - 1)) * ws;
        const dummySt: PlacedStructure = {
          id: `deepwater_obs_${Math.round(dwx)}_${Math.round(dwy)}`,
          type: 'none',
          x: dwx,
          y: dwy,
          angle: 0,
          hp: 99999,
          maxHp: 99999,
          breached: false,
        };
        registerCollider({
          id: dummySt.id,
          type: 'wall_h',
          ownerSide: 'defender',
          cx: dwx,
          cy: dwy,
          hx: 11,
          hy: 11,
          st: dummySt,
        });
      }
    }
  }

  return { cellSize, cols, worldSize, cells, all, teamBySide };
}

/** PLAN-AIR-DALAM: bangun ulang obstacle + nav grid sim dari struktur + landscape
 *  saat ini (dipakai rebuildTerrain Sandbox setelah landscape diganti). */
export function refreshSimObstacleGrids(sim: SiegeSimulation): void {
  const teamBySide: Record<string, number> = {};
  for (const f of sim.factions) teamBySide[f.side] = f.teamId;
  sim.obstacleGrid = buildObstacleGrid(
    sim.structures,
    sim.landscape.worldSize,
    sim.landscape.forestZones,
    teamBySide,
    sim.landscape,
  );
  rebuildNavGrid(sim.navGrid, sim.obstacleGrid);
  sim.navVersion += 1;
}

function roadCostFactor(roadMask: number): number {
  if (roadMask <= 36) return 1;
  const t = Math.min(1, (roadMask - 36) / 150);
  return 1 / (1 + (ROAD_SPEED_BONUS - 1) * t);
}

function roadMaskAt(landscape: ContinuousLandscape, wx: number, wy: number): number {
  const { heightSize, worldSize, terrainMasks } = landscape;
  const hx = Math.max(0, Math.min(heightSize - 1, Math.floor((wx / worldSize) * (heightSize - 1))));
  const hy = Math.max(0, Math.min(heightSize - 1, Math.floor((wy / worldSize) * (heightSize - 1))));
  return terrainMasks[(hy * heightSize + hx) * 4 + 1];
}

/** Faktor kecepatan di jalan (1 = bukan jalan, 1.2 = tengah jalan). */
function roadSpeedFactorAt(sim: SiegeSimulation, wx: number, wy: number): number {
  return 1 / roadCostFactor(roadMaskAt(sim.landscape, wx, wy));
}

function buildTreeProximityGrid(landscape: ContinuousLandscape): TreeProximityGrid {
  const cell = 34;
  const cols = Math.max(1, Math.ceil(landscape.worldSize / cell));
  const buckets: LandscapeTree[][] = Array.from({ length: cols * cols }, () => []);
  for (let i = 0; i < landscape.trees.length; i++) {
    const t = landscape.trees[i];
    if (t.inForestZone && (t.forestEdgeDist ?? 0) > 42) continue;
    const gx = Math.max(0, Math.min(cols - 1, Math.floor(t.x / cell)));
    const gy = Math.max(0, Math.min(cols - 1, Math.floor(t.y / cell)));
    buckets[gy * cols + gx].push(t);
  }
  return { cell, cols, buckets };
}

function createNavGrid(obstacleGrid: ObstacleGrid, landscape: ContinuousLandscape): NavGrid {
  const cellSize = 12;
  const cols = Math.ceil(obstacleGrid.worldSize / cellSize);
  const total = cols * cols;
  const sideCosts: Record<string, Uint8Array> = {};
  for (const s of ALL_SIDES) sideCosts[s] = new Uint8Array(total);
  const roadCost = new Float32Array(total);
  for (let gy = 0; gy < cols; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      const wx = (gx + 0.5) * cellSize;
      const wy = (gy + 0.5) * cellSize;
      roadCost[gy * cols + gx] = roadCostFactor(roadMaskAt(landscape, wx, wy));
    }
  }
  const nav: NavGrid = {
    cellSize,
    cols,
    worldSize: obstacleGrid.worldSize,
    attackerCost: sideCosts.attacker,
    defenderCost: sideCosts.defender,
    sideCosts,
    roadCost,
    gScore: new Float32Array(total),
    fScore: new Float32Array(total),
    parent: new Int32Array(total),
    visited: new Uint32Array(total),
    closed: new Uint32Array(total),
    heap: new Int32Array(total),
    searchId: 1,
  };
  rebuildNavGrid(nav, obstacleGrid);
  return nav;
}

/** Walls, palisades, and gatehouses become passable once breached; standalone buildings remain solid ruins. */
function isColliderPassable(c: StructureCollider): boolean {
  if (!c.st.breached && c.st.hp > 0) return false;
  return (
    c.type === 'wall_h' ||
    c.type === 'wall_v' ||
    c.type === 'wall_corner' ||
    c.type === 'palisade' ||
    c.type === 'gatehouse'
  );
}

function rebuildNavGrid(nav: NavGrid, obstacleGrid: ObstacleGrid) {
  if (_navPathCacheOwner === nav) _navPathCache.clear();
  for (const s of ALL_SIDES) nav.sideCosts[s]?.fill(0);
  const { cellSize, cols } = nav;

  // Stamp solid (2) and soft-clearance margin (1) cells for each intact obstacle
  const stampForSide = (gridArr: Uint8Array, side: FactionSide) => {
    for (let i = 0; i < obstacleGrid.all.length; i++) {
      const c = obstacleGrid.all[i];
      if (isColliderPassable(c)) continue;
      if (c.type === 'gatehouse' && areSidesAlliedOnGrid(obstacleGrid, c.ownerSide, side)) continue;

      // Keep generous corner padding on perimeter walls/towers, tighter margin on courtyard buildings so alleys stay passable
      const isPerimeterWall =
        c.type === 'wall_h' ||
        c.type === 'wall_v' ||
        c.type === 'wall_corner' ||
        c.type === 'watchtower' ||
        c.type === 'gatehouse' ||
        c.type === 'palisade';
      const softPad = isPerimeterWall ? 14 : 6;
      const solidPad = isPerimeterWall ? 4.8 : 3.33; // PLAN-BBOX-1M F1: offset keras 1 m (dulu 0,6 m); perimeter tetap 4.8
      const minGx = Math.max(0, Math.floor((c.cx - c.hx - softPad) / cellSize));
      const maxGx = Math.min(cols - 1, Math.floor((c.cx + c.hx + softPad) / cellSize));
      const minGy = Math.max(0, Math.floor((c.cy - c.hy - softPad) / cellSize));
      const maxGy = Math.min(cols - 1, Math.floor((c.cy + c.hy + softPad) / cellSize));

      for (let gy = minGy; gy <= maxGy; gy++) {
        const wy = (gy + 0.5) * cellSize;
        const dy = Math.abs(wy - c.cy);
        for (let gx = minGx; gx <= maxGx; gx++) {
          const wx = (gx + 0.5) * cellSize;
          const dx = Math.abs(wx - c.cx);
          const idx = gy * cols + gx;
          if (dx <= c.hx + solidPad && dy <= c.hy + solidPad) {
            gridArr[idx] = 2;
          } else if (gridArr[idx] === 0 && dx <= c.hx + softPad && dy <= c.hy + softPad) {
            gridArr[idx] = 1;
          }
        }
      }
    }
  };

  for (const s of ALL_SIDES) {
    stampForSide(nav.sideCosts[s], s);
  }
}

function hasClearNavLine(
  nav: NavGrid,
  side: FactionSide,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  allowGoalMargin = false,
  radiusPad = 0,
): boolean {
  const dist = Math.hypot(x1 - x0, y1 - y0);
  if (dist < 4) return true;
  const gridArr = nav.sideCosts[side] ?? nav.defenderCost;
  const { cellSize, cols } = nav;
  const steps = Math.max(2, Math.ceil(dist / 6));
  const maxStep = allowGoalMargin ? Math.max(1, steps - 1) : steps;
  const nx = -(y1 - y0) / dist;
  const ny = (x1 - x0) / dist;
  for (let s = 1; s <= maxStep; s++) {
    const t = s / steps;
    const wx = x0 + (x1 - x0) * t;
    const wy = y0 + (y1 - y0) * t;
    const gx = Math.max(0, Math.min(cols - 1, Math.floor(wx / cellSize)));
    const gy = Math.max(0, Math.min(cols - 1, Math.floor(wy / cellSize)));
    if (gridArr[gy * cols + gx] >= 2) return false;
    if (radiusPad > 0 && s < maxStep) {
      const lx = Math.max(0, Math.min(cols - 1, Math.floor((wx + nx * radiusPad) / cellSize)));
      const ly = Math.max(0, Math.min(cols - 1, Math.floor((wy + ny * radiusPad) / cellSize)));
      if (gridArr[ly * cols + lx] >= 2) return false;
      const rx = Math.max(0, Math.min(cols - 1, Math.floor((wx - nx * radiusPad) / cellSize)));
      const ry = Math.max(0, Math.min(cols - 1, Math.floor((wy - ny * radiusPad) / cellSize)));
      if (gridArr[ry * cols + rx] >= 2) return false;
    }
  }
  return true;
}

const NAV_DX = new Int8Array([1, -1, 0, 0, 1, 1, -1, -1]);
const NAV_DY = new Int8Array([0, 0, 1, -1, 1, -1, 1, -1]);
const NAV_COST = new Float64Array([1.0, 1.0, 1.0, 1.0, 1.4142, 1.4142, 1.4142, 1.4142]);
const _navRawPtsX = new Float64Array(512);
const _navRawPtsY = new Float64Array(512);
const _navRawPrefix = new Float64Array(512);
const _navPathCache = new Map<string, { x: number; y: number }[]>();
let _navPathCacheOwner: NavGrid | null = null;

/**
 * Fast 8-directional Grid A* pathfinder with line-of-sight string-pulling.
 * Routes infantry, cavalry, archers, AND siege engines cleanly around palisades,
 * walls, and building clusters without bunching or deadlocking.
 */
function findNavPath(
  nav: NavGrid,
  side: FactionSide,
  startX: number,
  startY: number,
  goalX: number,
  goalY: number,
): { x: number; y: number }[] {
  const straightDist = Math.hypot(goalX - startX, goalY - startY);
  if (straightDist < 20) return [{ x: goalX, y: goalY }];

  // Short-circuit hanya untuk jarak dekat. Jarak jauh tetap lewat A* agar
  // pathfinder bisa memilih jalan (lebih cepat) sebagai jalur tercepat.
  if (straightDist < 140 && hasClearNavLine(nav, side, startX, startY, goalX, goalY, true, 4.5)) {
    return [{ x: goalX, y: goalY }];
  }

  if (_navPathCacheOwner !== nav) {
    _navPathCache.clear();
    _navPathCacheOwner = nav;
  }
  const cacheKey = `${side}:${(startX / 24) | 0}:${(startY / 24) | 0}:${(goalX / 24) | 0}:${(goalY / 24) | 0}`;
  const cached = _navPathCache.get(cacheKey);
  if (cached) {
    const out = cached.slice();
    out[out.length - 1] = { x: goalX, y: goalY };
    return out;
  }

  const gridArr = nav.sideCosts[side] ?? nav.defenderCost;
  const roadCostArr = nav.roadCost;
  const { cellSize, cols, gScore, fScore, parent, visited, closed, heap } = nav;

  const findNearestOpenCell = (wx: number, wy: number, maxRad: number): { gx: number; gy: number } => {
    const bx = Math.max(1, Math.min(cols - 2, Math.floor(wx / cellSize)));
    const by = Math.max(1, Math.min(cols - 2, Math.floor(wy / cellSize)));
    if (gridArr[by * cols + bx] < 2) return { gx: bx, gy: by };
    let bestGx = bx;
    let bestGy = by;
    let bestD2 = Infinity;
    for (let r = 1; r <= maxRad; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const nx = bx + dx;
          const ny = by + dy;
          if (nx < 1 || ny < 1 || nx >= cols - 1 || ny >= cols - 1) continue;
          if (gridArr[ny * cols + nx] < 2) {
            const cx = (nx + 0.5) * cellSize;
            const cy = (ny + 0.5) * cellSize;
            const d2 = (cx - wx) ** 2 + (cy - wy) ** 2;
            if (d2 < bestD2) {
              bestD2 = d2;
              bestGx = nx;
              bestGy = ny;
            }
          }
        }
      }
      if (bestD2 < Infinity) return { gx: bestGx, gy: bestGy };
    }
    return { gx: bx, gy: by };
  };

  const sCell = findNearestOpenCell(startX, startY, 3);
  const gCell = findNearestOpenCell(goalX, goalY, 4);
  const startIdx = sCell.gy * cols + sCell.gx;
  const goalIdx = gCell.gy * cols + gCell.gx;
  if (startIdx === goalIdx) return [{ x: goalX, y: goalY }];

  nav.searchId += 1;
  if (nav.searchId >= 0xffffff00) {
    visited.fill(0);
    closed.fill(0);
    nav.searchId = 1;
  }
  const sid = nav.searchId;

  const octile = (ax: number, ay: number, bx: number, by: number) => {
    const dx = Math.abs(ax - bx);
    const dy = Math.abs(ay - by);
    return Math.max(dx, dy) + 0.4142 * Math.min(dx, dy);
  };

  let heapLen = 0;
  const heapPush = (nodeIdx: number) => {
    let i = heapLen++;
    heap[i] = nodeIdx;
    const f = fScore[nodeIdx];
    while (i > 0) {
      const p = (i - 1) >> 1;
      const pNode = heap[p];
      if (f >= fScore[pNode]) break;
      heap[i] = pNode;
      i = p;
    }
    heap[i] = nodeIdx;
  };
  const heapPop = (): number => {
    const top = heap[0];
    const last = heap[--heapLen];
    if (heapLen > 0) {
      let i = 0;
      const fLast = fScore[last];
      while (true) {
        let l = (i << 1) + 1;
        if (l >= heapLen) break;
        const r = l + 1;
        if (r < heapLen && fScore[heap[r]] < fScore[heap[l]]) l = r;
        if (fLast <= fScore[heap[l]]) break;
        heap[i] = heap[l];
        i = l;
      }
      heap[i] = last;
    }
    return top;
  };

  // Heuristik memakai biaya minimum (jalan) agar tetap admissible saat jalan
  // memiliki biaya lebih murah daripada rumput.
  const minStepFactor = 1 / ROAD_SPEED_BONUS;
  visited[startIdx] = sid;
  gScore[startIdx] = 0;
  fScore[startIdx] = octile(sCell.gx, sCell.gy, gCell.gx, gCell.gy) * minStepFactor;
  parent[startIdx] = -1;
  heapPush(startIdx);

  let reachedIdx = startIdx;
  let bestHeuristic = octile(sCell.gx, sCell.gy, gCell.gx, gCell.gy);
  let expansions = 0;
  const maxExpansions = 9000;

  while (heapLen > 0 && expansions < maxExpansions) {
    const cur = heapPop();
    if (closed[cur] === sid) continue;
    closed[cur] = sid;
    expansions++;

    if (cur === goalIdx) {
      reachedIdx = cur;
      break;
    }

    const cx = cur % cols;
    const cy = (cur - cx) / cols;
    const curG = gScore[cur];

    for (let d = 0; d < 8; d++) {
      const dx = NAV_DX[d];
      const dy = NAV_DY[d];
      const stepCost = NAV_COST[d];
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 1 || ny < 1 || nx >= cols - 1 || ny >= cols - 1) continue;
      const nIdx = ny * cols + nx;
      if (closed[nIdx] === sid) continue;

      const cellCode = gridArr[nIdx];
      if (cellCode >= 2) continue;

      // Prevent diagonal corner-cutting across solid obstacle corners
      if (dx !== 0 && dy !== 0) {
        if (gridArr[cy * cols + nx] >= 2 || gridArr[ny * cols + cx] >= 2) continue;
      }

      // Soft clearance buffer encourages squads to swing cleanly wide around fortress corners & palisades
      const terrainPenalty = cellCode === 1 ? 2.35 : 0;
      // Jalan lebih murah di A* (biaya = waktu tempuh) supaya unit memilih jalan.
      const roadFactor = roadCostArr ? roadCostArr[nIdx] : 1;
      const nextG = curG + stepCost * roadFactor + terrainPenalty;

      if (visited[nIdx] !== sid || nextG < gScore[nIdx]) {
        visited[nIdx] = sid;
        gScore[nIdx] = nextG;
        const h = octile(nx, ny, gCell.gx, gCell.gy);
        fScore[nIdx] = nextG + h * minStepFactor * 1.18;
        parent[nIdx] = cur;
        heapPush(nIdx);
        if (h < bestHeuristic) {
          bestHeuristic = h;
          reachedIdx = nIdx;
        }
      }
    }
  }

  if (reachedIdx === startIdx) {
    return [{ x: goalX, y: goalY }];
  }

  // Reconstruct raw grid world points into scratch buffers (reverse in-place)
  let rawCount = 0;
  let trace = reachedIdx;
  while (trace !== -1 && trace !== startIdx && rawCount < 400) {
    const tx = trace % cols;
    const ty = (trace - tx) / cols;
    _navRawPtsX[rawCount] = (tx + 0.5) * cellSize;
    _navRawPtsY[rawCount] = (ty + 0.5) * cellSize;
    rawCount++;
    trace = parent[trace];
  }
  for (let l = 0, r = rawCount - 1; l < r; l++, r--) {
    const tx = _navRawPtsX[l]; _navRawPtsX[l] = _navRawPtsX[r]; _navRawPtsX[r] = tx;
    const ty = _navRawPtsY[l]; _navRawPtsY[l] = _navRawPtsY[r]; _navRawPtsY[r] = ty;
  }
  _navRawPtsX[rawCount] = goalX;
  _navRawPtsY[rawCount] = goalY;
  rawCount++;

  // Biaya tempuh per sel (rumput = 1, jalan = <1, sel clearance = +2.35).
  // Dipakai untuk smoothing: jalur lurus hanya dipilih jika tidak lebih lambat
  // daripada mengikuti belokan jalan.
  const cellCostAt = (idx: number): number => {
    const roadF = roadCostArr ? roadCostArr[idx] : 1;
    return roadF + (gridArr[idx] === 1 ? 2.35 : 0);
  };
  const segmentCost = (ax: number, ay: number, bx: number, by: number): number => {
    const dist = Math.hypot(bx - ax, by - ay);
    if (dist < 0.001) return 0;
    const steps = Math.max(1, Math.ceil(dist / (cellSize * 0.5)));
    let acc = 0;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const wx = ax + (bx - ax) * t;
      const wy = ay + (by - ay) * t;
      const gx = Math.max(0, Math.min(cols - 1, Math.floor(wx / cellSize)));
      const gy = Math.max(0, Math.min(cols - 1, Math.floor(wy / cellSize)));
      acc += (dist / steps) * cellCostAt(gy * cols + gx);
    }
    return acc;
  };
  let prefixAcc = 0;
  let prevPx = startX;
  let prevPy = startY;
  for (let k = 0; k < rawCount; k++) {
    const rx = _navRawPtsX[k];
    const ry = _navRawPtsY[k];
    prefixAcc += segmentCost(prevPx, prevPy, rx, ry);
    _navRawPrefix[k] = prefixAcc;
    prevPx = rx;
    prevPy = ry;
  }

  // String-pull (line-of-sight smoothing) so squads march in crisp straight segments around obstacles
  const smoothed: { x: number; y: number }[] = [];
  let anchorX = startX;
  let anchorY = startY;
  let anchorIndex = -1;
  let i = 0;
  while (i < rawCount) {
    let furthest = i;
    const maxLook = Math.min(rawCount - 1, i + 18);
    for (let j = maxLook; j > i; j--) {
      const isFinal = j === rawCount - 1;
      const rjx = _navRawPtsX[j];
      const rjy = _navRawPtsY[j];
      if (!hasClearNavLine(nav, side, anchorX, anchorY, rjx, rjy, isFinal, 4.5)) continue;
      const rawSubCost = _navRawPrefix[j] - (anchorIndex >= 0 ? _navRawPrefix[anchorIndex] : 0);
      const candCost = segmentCost(anchorX, anchorY, rjx, rjy);
      if (candCost <= rawSubCost * 1.06 + 0.001) {
        furthest = j;
        break;
      }
    }
    const chosen = { x: _navRawPtsX[furthest], y: _navRawPtsY[furthest] };
    smoothed.push(chosen);
    anchorX = chosen.x;
    anchorY = chosen.y;
    anchorIndex = furthest;
    i = furthest + 1;
  }

  // Never start with a waypoint that steps backwards away from the goal; project laterally instead
  if (smoothed.length > 1 && straightDist > 12) {
    const fwdX = (goalX - startX) / straightDist;
    const fwdY = (goalY - startY) / straightDist;
    const first = smoothed[0];
    const proj = (first.x - startX) * fwdX + (first.y - startY) * fwdY;
    if (proj < -3) {
      const latX = first.x - fwdX * proj;
      const latY = first.y - fwdY * proj;
      if (
        hasClearNavLine(nav, side, startX, startY, latX, latY, false) &&
        hasClearNavLine(nav, side, latX, latY, smoothed[1].x, smoothed[1].y, smoothed.length === 2)
      ) {
        smoothed[0] = { x: latX, y: latY };
      } else if (
        hasClearNavLine(nav, side, startX, startY, smoothed[1].x, smoothed[1].y, smoothed.length === 2)
      ) {
        smoothed.shift();
      }
    }
  }

  const finalPath = smoothed.length > 0 ? smoothed : [{ x: goalX, y: goalY }];
  if (_navPathCache.size >= 256) _navPathCache.clear();
  _navPathCache.set(cacheKey, finalPath.slice());
  return finalPath;
}

const _colliderSeenScratch = new Set<StructureCollider>();

export function resolveObstacleCollision(
  grid: ObstacleGrid,
  wx: number,
  wy: number,
  radius: number,
  side: FactionSide,
  tangentSign = 0,
  slideDirX?: number,
  slideDirY?: number,
  prevX?: number,
  prevY?: number,
): { x: number; y: number; hitStructure: PlacedStructure | null } {
  const maxPos = grid.worldSize - 45;
  let x = Math.max(45, Math.min(maxPos, wx));
  let y = Math.max(45, Math.min(maxPos, wy));
  const refX = prevX !== undefined ? Math.max(45, Math.min(maxPos, prevX)) : x;
  const refY = prevY !== undefined ? Math.max(45, Math.min(maxPos, prevY)) : y;
  let hitStructure: PlacedStructure | null = null;

  // Swept segment-vs-AABB guard: prevent fast units or crowd physics from tunneling across thin walls in 1 frame
  if (prevX !== undefined && prevY !== undefined) {
    const segDx = x - refX;
    const segDy = y - refY;
    if (segDx * segDx + segDy * segDy > 4) {
      const gx0 = Math.max(0, Math.min(grid.cols - 1, Math.floor((Math.min(refX, x) - radius - 16) / grid.cellSize)));
      const gx1 = Math.max(0, Math.min(grid.cols - 1, Math.floor((Math.max(refX, x) + radius + 16) / grid.cellSize)));
      const gy0 = Math.max(0, Math.min(grid.cols - 1, Math.floor((Math.min(refY, y) - radius - 16) / grid.cellSize)));
      const gy1 = Math.max(0, Math.min(grid.cols - 1, Math.floor((Math.max(refY, y) + radius + 16) / grid.cellSize)));
      let bestT = 1.01;
      let hitCol: StructureCollider | null = null;
      let hitAxis: 'x' | 'y' = 'x';
      const seen = _colliderSeenScratch;
      seen.clear();

      for (let gy = gy0; gy <= gy1; gy++) {
        for (let gx = gx0; gx <= gx1; gx++) {
          const list = grid.cells[gy * grid.cols + gx];
          if (!list) continue;
          for (let i = 0; i < list.length; i++) {
            const c = list[i];
            if (seen.has(c)) continue;
            seen.add(c);
            if (isColliderPassable(c)) continue;
            if (c.type === 'gatehouse' && areSidesAlliedOnGrid(grid, side, c.ownerSide)) continue;

            const ex = c.hx + radius;
            const ey = c.hy + radius;
            let tMin = 0;
            let tMax = 1;
            let enterAxis: 'x' | 'y' = 'x';

            if (Math.abs(segDx) < 1e-6) {
              if (refX < c.cx - ex || refX > c.cx + ex) continue;
            } else {
              const inv = 1 / segDx;
              let t1 = (c.cx - ex - refX) * inv;
              let t2 = (c.cx + ex - refX) * inv;
              if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
              if (t1 > tMin) { tMin = t1; enterAxis = 'x'; }
              tMax = Math.min(tMax, t2);
              if (tMin > tMax) continue;
            }

            if (Math.abs(segDy) < 1e-6) {
              if (refY < c.cy - ey || refY > c.cy + ey) continue;
            } else {
              const inv = 1 / segDy;
              let t1 = (c.cy - ey - refY) * inv;
              let t2 = (c.cy + ey - refY) * inv;
              if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
              if (t1 > tMin) { tMin = t1; enterAxis = 'y'; }
              tMax = Math.min(tMax, t2);
              if (tMin > tMax) continue;
            }

            if (tMin > 0 && tMax >= tMin && tMin < bestT) {
              bestT = tMin;
              hitCol = c;
              hitAxis = enterAxis;
            }
          }
        }
      }

      if (hitCol) {
        hitStructure = hitCol.st;
        if (hitAxis === 'x') {
          const signX = refX >= hitCol.cx ? 1 : -1;
          x = hitCol.cx + signX * (hitCol.hx + radius + 0.05);
        } else {
          const signY = refY >= hitCol.cy ? 1 : -1;
          y = hitCol.cy + signY * (hitCol.hy + radius + 0.05);
        }
      }
    }
  }

  for (let pass = 0; pass < 3; pass++) {
    const gx = Math.max(0, Math.min(grid.cols - 1, Math.floor(x / grid.cellSize)));
    const gy = Math.max(0, Math.min(grid.cols - 1, Math.floor(y / grid.cellSize)));
    const list = grid.cells[gy * grid.cols + gx];
    if (!list || list.length === 0) break;

    let passHits = 0;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (isColliderPassable(c)) continue;
      // Friendly troops can sortie freely through friendly/allied intact gatehouses
      if (c.type === 'gatehouse' && areSidesAlliedOnGrid(grid, side, c.ownerSide)) continue;

      const dx = x - c.cx;
      const dy = y - c.cy;
      const ox = c.hx + radius - Math.abs(dx);
      const oy = c.hy + radius - Math.abs(dy);
      if (ox > 0 && oy > 0) {
        hitStructure = c.st;
        passHits++;
        // Anchor pushout direction to the soldier's PREVIOUS side of the wall so crowd pressure never pops units inside!
        const sideDx = refX - c.cx;
        const sideDy = refY - c.cy;
        const refOx = c.hx + radius - Math.abs(sideDx);
        const refOy = c.hy + radius - Math.abs(sideDy);
        const pushXAxis = prevX !== undefined && prevY !== undefined ? refOx < refOy : ox < oy;

        // Push cleanly out of the AABB only — NEVER inject a hardcoded 0.95u/1.45u
        // perpendicular teleport (caused tanks to slide sideways 8x faster than normal!).
        if (pushXAxis) {
          const signX = (prevX !== undefined ? sideDx : dx) >= 0 ? 1 : -1;
          x = c.cx + signX * (c.hx + radius + 0.08);
        } else {
          const signY = (prevY !== undefined ? sideDy : dy) >= 0 ? 1 : -1;
          y = c.cy + signY * (c.hy + radius + 0.08);
        }
      }
    }
    if (passHits === 0) break;
  }

  return {
    x: Math.max(45, Math.min(maxPos, x)),
    y: Math.max(45, Math.min(maxPos, y)),
    hitStructure,
  };
}

function isPointClearOfBuildings(
  grid: ObstacleGrid,
  wx: number,
  wy: number,
  pad: number,
  side: FactionSide,
): boolean {
  const gx0 = Math.max(0, Math.min(grid.cols - 1, Math.floor((wx - pad) / grid.cellSize)));
  const gx1 = Math.max(0, Math.min(grid.cols - 1, Math.floor((wx + pad) / grid.cellSize)));
  const gy0 = Math.max(0, Math.min(grid.cols - 1, Math.floor((wy - pad) / grid.cellSize)));
  const gy1 = Math.max(0, Math.min(grid.cols - 1, Math.floor((wy + pad) / grid.cellSize)));

  for (let gy = gy0; gy <= gy1; gy++) {
    for (let gx = gx0; gx <= gx1; gx++) {
      const list = grid.cells[gy * grid.cols + gx];
      if (!list) continue;
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (isColliderPassable(c)) continue;
        if (c.type === 'gatehouse' && areSidesAlliedOnGrid(grid, side, c.ownerSide)) continue;
        if (Math.abs(wx - c.cx) < c.hx + pad && Math.abs(wy - c.cy) < c.hy + pad) {
          return false;
        }
      }
    }
  }
  return true;
}

/**
 * If a squad's midpoint / formation center lands inside or straddling a building
 * (e.g. half the squad above and half below), shift the center cleanly outside
 * by the building's full width + clearance — prioritizing screen-right (+wx, -wy)
 * so both halves smoothly reunite on open ground instead of deadlocking.
 */
function shiftCenterClearOfBuildings(
  grid: ObstacleGrid,
  wx: number,
  wy: number,
  clearance: number,
  side: FactionSide,
  towardX?: number,
  towardY?: number,
): { x: number; y: number; shifted: boolean } {
  const maxPos = grid.worldSize - 65;
  let x = Math.max(65, Math.min(maxPos, wx));
  let y = Math.max(65, Math.min(maxPos, wy));
  let shifted = false;

  for (let pass = 0; pass < 2; pass++) {
    let blocking: StructureCollider | null = null;
    for (let i = 0; i < grid.all.length; i++) {
      const c = grid.all[i];
      if (isColliderPassable(c)) continue;
      if (c.type === 'gatehouse' && areSidesAlliedOnGrid(grid, side, c.ownerSide)) continue;
      if (c.type.startsWith('wall_')) continue;
      if (Math.abs(x - c.cx) < c.hx + clearance && Math.abs(y - c.cy) < c.hy + clearance) {
        blocking = c;
        break;
      }
    }
    if (!blocking) break;

    shifted = true;
    const c = blocking;
    const shiftX = c.hx + clearance + 5;
    const shiftY = c.hy + clearance + 5;
    // Candidate exits shifted cleanly by full building extent; progress toward destination dominates
    const candidates: { cx: number; cy: number; bias: number }[] = [
      { cx: c.cx + shiftX, cy: c.cy - shiftY * 0.55, bias: -4 },
      { cx: c.cx + shiftX, cy: c.cy - shiftY, bias: -3 },
      { cx: c.cx + shiftX, cy: c.cy, bias: -2 },
      { cx: c.cx, cy: c.cy - shiftY, bias: -2 },
      { cx: c.cx + shiftX, cy: c.cy + shiftY, bias: 0 },
      { cx: c.cx, cy: c.cy + shiftY, bias: 0 },
      { cx: c.cx - shiftX, cy: c.cy, bias: 0 },
      { cx: c.cx - shiftX, cy: c.cy - shiftY, bias: 1 },
      { cx: c.cx - shiftX, cy: c.cy + shiftY, bias: 1 },
    ];

    let bestX = x;
    let bestY = y;
    let bestScore = Infinity;
    const curDistToward =
      towardX !== undefined && towardY !== undefined ? Math.hypot(x - towardX, y - towardY) : 0;
    for (const cand of candidates) {
      const px = Math.max(65, Math.min(maxPos, cand.cx));
      const py = Math.max(65, Math.min(maxPos, cand.cy));
      const clearPenalty = isPointClearOfBuildings(grid, px, py, 5, side) ? 0 : 500;
      const distFromCur = Math.hypot(px - x, py - y) * 0.32;
      let towardTerm = 0;
      if (towardX !== undefined && towardY !== undefined) {
        const nextDistToward = Math.hypot(px - towardX, py - towardY);
        const recedePenalty = nextDistToward > curDistToward + 6 ? (nextDistToward - curDistToward) * 2.2 : 0;
        towardTerm = nextDistToward * 0.65 + recedePenalty;
      }
      const score = clearPenalty + cand.bias + distFromCur + towardTerm;
      if (score < bestScore) {
        bestScore = score;
        bestX = px;
        bestY = py;
      }
    }
    x = bestX;
    y = bestY;
  }

  return { x, y, shifted };
}

/**
 * Corner-steers a squad center or individual soldier around any non-wall building
 * directly blocking the segment from (fromX, fromY) to (destX, destY).
 */
export function steerAroundBlockingBuilding(
  grid: ObstacleGrid,
  fromX: number,
  fromY: number,
  destX: number,
  destY: number,
  pad: number,
  side: FactionSide,
  ignoreStructId?: string,
): { tx: number; ty: number; blocked: boolean } {
  const dx = destX - fromX;
  const dy = destY - fromY;
  const segLen = Math.hypot(dx, dy);
  if (segLen < 5) return { tx: destX, ty: destY, blocked: false };

  const minSegX = Math.min(fromX, destX);
  const maxSegX = Math.max(fromX, destX);
  const minSegY = Math.min(fromY, destY);
  const maxSegY = Math.max(fromY, destY);

  let hit: StructureCollider | null = null;
  let bestT = Infinity;

  for (let i = 0; i < grid.all.length; i++) {
    const c = grid.all[i];
    if (isColliderPassable(c)) continue;
    // Allow steering around watchtowers and wall_corner nodes; straight wall_h/wall_v panels are routed by NavGrid A*
    if (c.type === 'wall_h' || c.type === 'wall_v') continue;
    if (c.type === 'gatehouse' && areSidesAlliedOnGrid(grid, side, c.ownerSide)) continue;
    if (ignoreStructId && c.id === ignoreStructId) continue;

    const ex = c.hx + pad;
    const ey = c.hy + pad;
    if (
      c.cx + ex < minSegX ||
      c.cx - ex > maxSegX ||
      c.cy + ey < minSegY ||
      c.cy - ey > maxSegY
    ) {
      continue;
    }

    // Do not steer away if the destination is intentionally attacking this exact enemy building
    // (PLAN-BBOX-1M: sempat dipersempit ke "tujuan di dalam AABB+pad", tapi
    // harness membuktikan S2 memburuk 31 -> 364 tick tanpa manfaat — dikembalikan.)
    if (!areSidesAlliedOnGrid(grid, c.ownerSide, side) && Math.hypot(destX - c.cx, destY - c.cy) <= Math.hypot(c.hx, c.hy) + 8) {
      continue;
    }

    // Ray-vs-AABB slab intersection for t in [0, 0.96]
    let tMin = 0;
    let tMax = 0.96;
    if (Math.abs(dx) < 1e-5) {
      if (fromX < c.cx - ex || fromX > c.cx + ex) continue;
    } else {
      const invDx = 1 / dx;
      let t1 = (c.cx - ex - fromX) * invDx;
      let t2 = (c.cx + ex - fromX) * invDx;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) continue;
    }

    if (Math.abs(dy) < 1e-5) {
      if (fromY < c.cy - ey || fromY > c.cy + ey) continue;
    } else {
      const invDy = 1 / dy;
      let t1 = (c.cy - ey - fromY) * invDy;
      let t2 = (c.cy + ey - fromY) * invDy;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) continue;
    }

    if (tMax >= 0.02 && tMin < bestT) {
      bestT = tMin;
      hit = c;
    }
  }

  if (!hit) return { tx: destX, ty: destY, blocked: false };

  const maxPos = grid.worldSize - 55;
  const cxPad = hit.hx + pad + 14;
  const cyPad = hit.hy + pad + 14;
  const fwdX = dx / segLen;
  const fwdY = dy / segLen;
  const latX = -fwdY;
  const latY = fwdX;
  const latSpan = Math.abs(latX) * cxPad + Math.abs(latY) * cyPad + 3;

  // Prioritize pure lateral (sideways) bypass flanks perpendicular to destination, plus AABB corners
  const candidates = [
    { x: hit.cx + latX * latSpan, y: hit.cy + latY * latSpan, bias: -8 },
    { x: hit.cx - latX * latSpan, y: hit.cy - latY * latSpan, bias: -7 },
    { x: hit.cx + cxPad, y: hit.cy - cyPad, bias: -1 },
    { x: hit.cx + cxPad, y: hit.cy + cyPad, bias: 0 },
    { x: hit.cx - cxPad, y: hit.cy - cyPad, bias: 0 },
    { x: hit.cx - cxPad, y: hit.cy + cyPad, bias: 1 },
  ];

  let bestCorner = candidates[0];
  let bestScore = Infinity;
  for (const cn of candidates) {
    const px = Math.max(55, Math.min(maxPos, cn.x));
    const py = Math.max(55, Math.min(maxPos, cn.y));
    const blockedPenalty = isPointClearOfBuildings(grid, px, py, 3, side) ? 0 : 340;
    const stepX = px - fromX;
    const stepY = py - fromY;
    const fwdProj = stepX * fwdX + stepY * fwdY;
    const newDestDist = Math.hypot(destX - px, destY - py);
    // Heavily penalize moving backwards / farther away from destination -> prefer sideways bypass!
    const backwardPenalty = fwdProj < -1 ? 160 + Math.abs(fwdProj) * 6.5 : 0;
    const recedePenalty = newDestDist > segLen + 5 ? (newDestDist - segLen) * 3.0 : 0;
    // A bypass candidate that lands (almost) where we already stand makes zero
    // forward progress — but the detour term alone rewards it (detour ~= segLen,
    // the minimum possible), so a squad center / soldier pins forever in front of
    // a palisade or gate (observed: spearman frozen at (427,955) for 100+s while
    // the real bypass 46u away scored worse). Require real forward progress.
    const progressPenalty = fwdProj < 10 ? (10 - fwdProj) * 10 : 0;
    const detour = Math.hypot(stepX, stepY) + newDestDist;
    const score = detour + cn.bias + blockedPenalty + backwardPenalty + recedePenalty + progressPenalty;
    if (score < bestScore) {
      bestScore = score;
      bestCorner = { x: px, y: py, bias: cn.bias };
    }
  }

  return { tx: bestCorner.x, ty: bestCorner.y, blocked: true };
}

const _physLivingScratch: Soldier[] = [];
let _physCellHead = new Int32Array(8192);
let _physCap = 1024;
let _physNext = new Int32Array(_physCap);
let _physPreX = new Float32Array(_physCap);
let _physPreY = new Float32Array(_physCap);
let _physR = new Float32Array(_physCap);
let _physInvM = new Float32Array(_physCap);
let _physTouched = new Uint8Array(_physCap);
let _physDue = new Uint8Array(_physCap);

/** Antar unit collision dicek 1x per 50 tick per unit (49 tick bebas saling menyalip). */
const PHYS_COLLISION_INTERVAL = 50;
function physPhaseFor(id: number): number {
  return (Math.imul(id, 2654435761) >>> 0) % PHYS_COLLISION_INTERVAL;
}

function ensurePhysScratchCap(n: number) {
  if (n <= _physCap) return;
  while (_physCap < n) _physCap *= 2;
  _physNext = new Int32Array(_physCap);
  _physPreX = new Float32Array(_physCap);
  _physPreY = new Float32Array(_physCap);
  _physR = new Float32Array(_physCap);
  _physInvM = new Float32Array(_physCap);
  _physTouched = new Uint8Array(_physCap);
  _physDue = new Uint8Array(_physCap);
}

/**
 * Symmetric 2-body physics collision resolution (Position-Based Dynamics).
 * When any two soldiers collide, BOTH move apart proportionally to their inverse mass,
 * plus crossing squads gently slip sideways past each other so crowds never jam.
 */
function resolveSoldierPhysicsCollisions(sim: SiegeSimulation, precomputedLiving?: Soldier[]) {
  const CELL = 20;
  const living = _physLivingScratch;
  living.length = 0;

  if (precomputedLiving) {
    for (let i = 0; i < precomputedLiving.length; i++) {
      const s = precomputedLiving[i];
      if (s.alive) living.push(s);
    }
  } else {
    _livingSoldierByIdScratch.clear();
    for (let i = 0; i < sim.soldiers.length; i++) {
      const s = sim.soldiers[i];
      if (!s.alive) continue;
      _livingSoldierByIdScratch.set(s.id, s);
      living.push(s);
    }
  }

  const count = living.length;
  if (count < 2) return;

  ensurePhysScratchCap(count);
  // Hanya unit yang jadwal ceknya jatuh di tick ini yang diproses.
  let dueCount = 0;
  for (let i = 0; i < count; i++) {
    const due = (sim.tick + physPhaseFor(living[i].id)) % PHYS_COLLISION_INTERVAL === 0 ? 1 : 0;
    _physDue[i] = due;
    dueCount += due;
  }
  if (dueCount === 0) return;

  const gridCols = Math.max(1, Math.ceil(sim.landscape.worldSize / CELL) + 2);
  const gridTotal = gridCols * gridCols;
  if (_physCellHead.length < gridTotal) {
    let cap = _physCellHead.length;
    while (cap < gridTotal) cap *= 2;
    _physCellHead = new Int32Array(cap);
  }
  _physCellHead.fill(-1, 0, gridTotal);
  _physTouched.fill(0, 0, count);

  for (let i = 0; i < count; i++) {
    const s = living[i];
    const gx = Math.max(0, Math.min(gridCols - 1, Math.floor(s.wx / CELL)));
    const gy = Math.max(0, Math.min(gridCols - 1, Math.floor(s.wy / CELL)));
    const cellIdx = gy * gridCols + gx;
    _physNext[i] = _physCellHead[cellIdx];
    _physCellHead[cellIdx] = i;
    _physPreX[i] = s.wx;
    _physPreY[i] = s.wy;
    const u = s.unitType;
    const cat = UNIT_DEFINITIONS[u].category;
    _physR[i] = unitPhysRadiusFor(sim, u);
    _physInvM[i] = cat === 'siege' ? 0.22 : cat === 'cavalry' ? 0.58 : 1.0;
  }

  const maxPos = sim.landscape.worldSize - 45;

  for (let i = 0; i < count; i++) {
    if (!_physDue[i]) continue;
    const a = living[i];
    const rA = _physR[i];
    const invMA = _physInvM[i];
    const gx = Math.max(0, Math.min(gridCols - 1, Math.floor(a.wx / CELL)));
    const gy = Math.max(0, Math.min(gridCols - 1, Math.floor(a.wy / CELL)));
    const gy0 = Math.max(0, gy - 1);
    const gy1 = Math.min(gridCols - 1, gy + 1);
    const gx0 = Math.max(0, gx - 1);
    const gx1 = Math.min(gridCols - 1, gx + 1);

    for (let cy = gy0; cy <= gy1; cy++) {
      const rowOff = cy * gridCols;
      for (let cx = gx0; cx <= gx1; cx++) {
        for (let bIdx = _physCellHead[rowOff + cx]; bIdx !== -1; bIdx = _physNext[bIdx]) {
          if (bIdx === i) continue;
          const b = living[bIdx];

          const rB = _physR[bIdx];
          const minDist = rA + rB;
          const dx = b.wx - a.wx;
          const dy = b.wy - a.wy;
          const d2 = dx * dx + dy * dy;
          if (d2 >= minDist * minDist) continue;

          let dist = Math.sqrt(d2);
          let nx: number;
          let ny: number;
          if (dist < 1e-3) {
            const ang = ((a.id * 37 + b.id * 17) % 360) * (Math.PI / 180);
            nx = Math.cos(ang);
            ny = Math.sin(ang);
            dist = 0;
          } else {
            nx = dx / dist;
            ny = dy / dist;
          }

          // Hanya unit yang sedang dicek (a) yang didorong; b menunggu gilirannya sendiri.
          const invMB = _physInvM[bIdx];
          const overlap = minDist - dist;
          const totalInv = invMA + invMB;
          const wA = invMA / totalInv;
          const isBig = invMA < 0.8 || invMB < 0.8;
          if (isBig) {
            const axA = _facing8Cos[a.angle];
            const ayA = _facing8Sin[a.angle];
            const projA = -nx * axA - ny * ayA;
            const stepA = projA * overlap * 0.25 * wA;
            a.wx += axA * stepA;
            a.wy += ayA * stepA;
          } else {
            const push = overlap * 0.35;
            a.wx -= nx * push * wA;
            a.wy -= ny * push * wA;
          }

          _physTouched[i] = 1;
        }
      }
    }
  }

  // Keep physics-displaced soldiers cleanly outside buildings, walls, and map bounds (never pop across walls!)
  const obsGrid = sim.obstacleGrid;
  const obsCells = obsGrid.cells;
  const obsCols = obsGrid.cols;
  const obsCellSize = obsGrid.cellSize;
  for (let i = 0; i < count; i++) {
    if (!_physTouched[i]) continue;
    const s = living[i];
    if (s.buildingExit) continue;
    const oc = Math.floor(s.wx / obsCellSize);
    const or = Math.floor(s.wy / obsCellSize);
    const hasNearbyObs =
      oc <= 0 || oc >= obsCols - 1 || or <= 0 || or >= obsCols - 1 ||
      Boolean(obsCells[or * obsCols + oc]?.length);
    if (!hasNearbyObs) {
      s.wx = Math.max(45, Math.min(maxPos, s.wx));
      s.wy = Math.max(45, Math.min(maxPos, s.wy));
      continue;
    }
    const rad = Math.max(UNIT_DEFINITIONS[s.unitType].category === 'siege' ? 4.2 : 1.8, unitSpacingFor(sim, s.unitType) * 0.3);
    const resolved = resolveObstacleCollision(obsGrid, s.wx, s.wy, rad, s.side, 0, undefined, undefined, _physPreX[i], _physPreY[i]);
    s.wx = Math.max(45, Math.min(maxPos, resolved.x));
    s.wy = Math.max(45, Math.min(maxPos, resolved.y));
  }
}

function getBreachOrGateSteer(
  structures: PlacedStructure[],
  towns: FortressBounds[],
  fromX: number,
  fromY: number,
  destX: number,
  destY: number,
  side: FactionSide,
  teamBySide?: Record<string, number>,
): { tx: number; ty: number } {
  for (const ring of towns) {
    const fromOutside =
      fromX < ring.minX - 10 ||
      fromX > ring.maxX + 10 ||
      fromY < ring.minY - 10 ||
      fromY > ring.maxY + 10;
    const fromInside =
      fromX > ring.minX + 10 &&
      fromX < ring.maxX - 10 &&
      fromY > ring.minY + 10 &&
      fromY < ring.maxY - 10;
    const fromInDoorwayBand = !fromOutside && !fromInside;

    const destInside =
      destX > ring.minX + 10 &&
      destX < ring.maxX - 10 &&
      destY > ring.minY + 10 &&
      destY < ring.maxY - 10;
    const destOutside =
      destX < ring.minX - 10 ||
      destX > ring.maxX + 10 ||
      destY < ring.minY - 10 ||
      destY > ring.maxY + 10;

    const crossingIn = (fromOutside || fromInDoorwayBand) && destInside;
    const crossingOut = (fromInside || fromInDoorwayBand) && destOutside;

    if (crossingIn || crossingOut) {
      let bestPassable: PlacedStructure | null = null;
      let bestPassableD2 = Infinity;
      let bestGate: PlacedStructure | null = null;
      let bestGateD2 = Infinity;

      for (const st of structures) {
        const onRing =
          (Math.abs(st.x - ring.minX) < 16 && st.y >= ring.minY - 16 && st.y <= ring.maxY + 16) ||
          (Math.abs(st.x - ring.maxX) < 16 && st.y >= ring.minY - 16 && st.y <= ring.maxY + 16) ||
          (Math.abs(st.y - ring.minY) < 16 && st.x >= ring.minX - 16 && st.x <= ring.maxX + 16) ||
          (Math.abs(st.y - ring.maxY) < 16 && st.x >= ring.minX - 16 && st.x <= ring.maxX + 16);
        if (!onRing) continue;

        const d2 = (st.x - fromX) ** 2 + (st.y - fromY) ** 2;
        const sameTeam =
          st.ownerSide === side ||
          (teamBySide && st.ownerSide !== undefined && teamBySide[st.ownerSide] === teamBySide[side]);
        const isPassable =
          (st.breached && (st.type === 'gatehouse' || st.type.startsWith('wall_'))) ||
          (st.type === 'gatehouse' && !st.breached && Boolean(sameTeam));

        if (isPassable) {
          if (d2 < bestPassableD2) {
            bestPassableD2 = d2;
            bestPassable = st;
          }
        } else if (st.type === 'gatehouse' && !st.breached) {
          if (d2 < bestGateD2) {
            bestGateD2 = d2;
            bestGate = st;
          }
        }
      }

      if (bestPassable) {
        // Compute outward unit normal of the wall hosting this doorway
        let nx = 0;
        let ny = 0;
        let lateralDist = 0;
        if (Math.abs(bestPassable.x - ring.maxX) < 16) {
          nx = 1;
          lateralDist = Math.abs(fromY - bestPassable.y);
        } else if (Math.abs(bestPassable.x - ring.minX) < 16) {
          nx = -1;
          lateralDist = Math.abs(fromY - bestPassable.y);
        } else if (Math.abs(bestPassable.y - ring.maxY) < 16) {
          ny = 1;
          lateralDist = Math.abs(fromX - bestPassable.x);
        } else {
          ny = -1;
          lateralDist = Math.abs(fromX - bestPassable.x);
        }

        // dir = +1 when exiting fortress (outward), -1 when entering fortress (inward)
        const dir = crossingOut ? 1 : -1;

        // Phase 1: If off-center laterally, align cleanly to the doorway approach funnel first
        if (lateralDist > 15 && !fromInDoorwayBand) {
          return {
            tx: bestPassable.x - nx * dir * 18,
            ty: bestPassable.y - ny * dir * 18,
          };
        }
        // Phase 2: Push decisively 26 units PAST the doorway so units never stall on the threshold!
        return {
          tx: bestPassable.x + nx * dir * 26,
          ty: bestPassable.y + ny * dir * 26,
        };
      }
      if (bestGate) {
        return { tx: bestGate.x, ty: bestGate.y };
      }
    }
  }

  return { tx: destX, ty: destY };
}

/**
 * Hierarchical two-stage Gate-First pathfinder ("tuju pintu gerbang dulu"):
 * If start is inside a fortress and goal is outside (or vice versa), routes cleanly through the
 * best passable gatehouse / breach first before heading across open terrain.
 */
function findGateFirstNavPath(
  sim: SiegeSimulation,
  side: FactionSide,
  startX: number,
  startY: number,
  goalX: number,
  goalY: number,
): { x: number; y: number }[] {
  const teamBySide = sim.obstacleGrid.teamBySide;

  for (let fi = 0; fi < sim.factions.length; fi++) {
    const ring = sim.factions[fi].town;
    const startInside =
      startX >= ring.minX - 6 &&
      startX <= ring.maxX + 6 &&
      startY >= ring.minY - 6 &&
      startY <= ring.maxY + 6;
    const goalOutside =
      goalX < ring.minX - 10 ||
      goalX > ring.maxX + 10 ||
      goalY < ring.minY - 10 ||
      goalY > ring.maxY + 10;

    const goalInside =
      goalX > ring.minX + 10 &&
      goalX < ring.maxX - 10 &&
      goalY > ring.minY + 10 &&
      goalY < ring.maxY - 10;
    const startOutside =
      startX < ring.minX - 12 ||
      startX > ring.maxX + 12 ||
      startY < ring.minY - 12 ||
      startY > ring.maxY + 12;

    const exiting = startInside && goalOutside;
    const entering = startOutside && goalInside;
    if (!exiting && !entering) continue;

    let bestPortal: PlacedStructure | null = null;
    let bestScore = Infinity;

    for (const st of sim.structures) {
      const onRing =
        (Math.abs(st.x - ring.minX) < 16 && st.y >= ring.minY - 16 && st.y <= ring.maxY + 16) ||
        (Math.abs(st.x - ring.maxX) < 16 && st.y >= ring.minY - 16 && st.y <= ring.maxY + 16) ||
        (Math.abs(st.y - ring.minY) < 16 && st.x >= ring.minX - 16 && st.x <= ring.maxX + 16) ||
        (Math.abs(st.y - ring.maxY) < 16 && st.x >= ring.minX - 16 && st.x <= ring.maxX + 16);
      if (!onRing) continue;

      const sameTeam =
        st.ownerSide === side ||
        (st.ownerSide !== undefined && teamBySide[st.ownerSide] === teamBySide[side]);
      const isPassable =
        (st.breached && (st.type === 'gatehouse' || st.type.startsWith('wall_'))) ||
        (st.type === 'gatehouse' && !st.breached && sameTeam);
      if (!isPassable) continue;

      const score =
        Math.hypot(st.x - startX, st.y - startY) + 0.65 * Math.hypot(goalX - st.x, goalY - st.y);
      if (score < bestScore) {
        bestScore = score;
        bestPortal = st;
      }
    }

    if (bestPortal) {
      let nx = 0;
      let ny = 0;
      if (Math.abs(bestPortal.x - ring.maxX) < 16) nx = 1;
      else if (Math.abs(bestPortal.x - ring.minX) < 16) nx = -1;
      else if (Math.abs(bestPortal.y - ring.maxY) < 16) ny = 1;
      else ny = -1;

      const maxPos = sim.navGrid.worldSize - 50;
      const inPt = {
        x: Math.max(50, Math.min(maxPos, bestPortal.x - nx * 26)),
        y: Math.max(50, Math.min(maxPos, bestPortal.y - ny * 26)),
      };
      const outPt = {
        x: Math.max(50, Math.min(maxPos, bestPortal.x + nx * 38)),
        y: Math.max(50, Math.min(maxPos, bestPortal.y + ny * 38)),
      };

      const pts: { x: number; y: number }[] = [];
      if (exiting) {
        const dotOut = (startX - bestPortal.x) * nx + (startY - bestPortal.y) * ny;
        const lateralDist =
          Math.abs(nx) > 0.5 ? Math.abs(startY - bestPortal.y) : Math.abs(startX - bestPortal.x);
        // Any unit still inside/against the wall that isn't lined up with the open doorway MUST go cleanly to inPt first!
        if (dotOut < 4 && (dotOut < -10 || lateralDist > 14)) {
          if (Math.hypot(startX - inPt.x, startY - inPt.y) > 10) {
            pts.push(...findNavPath(sim.navGrid, side, startX, startY, inPt.x, inPt.y));
          } else {
            pts.push(inPt);
          }
        }
        pts.push(outPt);
        pts.push(...findNavPath(sim.navGrid, side, outPt.x, outPt.y, goalX, goalY));
      } else {
        // Entering through gate/breach
        pts.push(...findNavPath(sim.navGrid, side, startX, startY, outPt.x, outPt.y));
        pts.push(inPt);
        pts.push(...findNavPath(sim.navGrid, side, inPt.x, inPt.y, goalX, goalY));
      }

      const dedup: { x: number; y: number }[] = [];
      for (const p of pts) {
        const prev = dedup[dedup.length - 1];
        if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 8) {
          dedup.push(p);
        }
      }
      if (dedup.length > 0) return dedup;
    }
  }

  return findNavPath(sim.navGrid, side, startX, startY, goalX, goalY);
}

function vectorToIsoAngle(dx: number, dy: number): FacingAngle {
  const ix = dx - dy;
  const iy = dx + dy;
  if (ix >= 0 && iy >= 0) return 0; // SE
  if (ix < 0 && iy >= 0) return 1; // SW
  if (ix >= 0 && iy < 0) return 2; // NE
  return 3; // NW
}

/** 8-direction sprite ring from a world-space vector (matches VOXEL_8_ANGLES order). */
export function facing8FromVector(dx: number, dy: number): FacingAngle8 {
  const ix = dx - dy;
  const iy = dx + dy;
  const idx = Math.round(Math.atan2(iy, ix) / (Math.PI / 4)) - 1;
  return (((idx % 8) + 8) % 8) as FacingAngle8;
}

/** Cincin waypoint deterministik (seeded, tanpa Math.random agar replay tetap
 *  deterministik): 6-8 titik mengelilingi anchor dengan fase & radius bervariasi
 *  per hewan sehingga heading jalan menyebar ke hampir semua 8 arah sprite —
 *  pola segitiga 3 titik yang lama hanya memakai 3 heading (SE/SW/N) padahal
 *  atlas fauna membake 8 arah. */
function ringWaypoints(
  bx: number,
  by: number,
  spread: number,
  seed: number,
  ws: number,
  margin: number,
): { x: number; y: number }[] {
  const clamp = (v: number) => Math.max(margin, Math.min(ws - margin, v));
  const ringN = 6 + (seed % 3);
  const baseAng = ((seed * 137) % 360) * (Math.PI / 180);
  const wps: { x: number; y: number }[] = [];
  for (let k = 0; k < ringN; k++) {
    const ang = baseAng + (k / ringN) * Math.PI * 2 + (((seed * 31 + k * 17) % 13) - 6) * 0.045;
    const rad = spread * (0.55 + ((seed * 53 + k * 29) % 10) / 18);
    wps.push({ x: clamp(bx + Math.cos(ang) * rad * 1.5), y: clamp(by + Math.sin(ang) * rad) });
  }
  return wps;
}

/** Continuous world heading (radians) for a dir8 sprite index. */
export function worldHeadingFromFacing8(angle: FacingAngle8): number {
  const iso = ((angle + 1) * Math.PI) / 4;
  const ix = Math.cos(iso);
  const iy = Math.sin(iso);
  return Math.atan2(iy - ix, ix + iy);
}

/** Yaw rate (rad/s) implied by a unit's speed and minimum turning radius. Infinity = instant. */
/** Footprint radius in world units (1m ≈ 3.33u) used for spacing, collision and formation. */
export function unitFootprintWorld(unitType: UnitTypeId): number {
  const fp = UNIT_DEFINITIONS[unitType]?.stats.footprint ?? 0.45;
  return fp / WORLD_UNIT_METERS;
}

/** Theme-derived bbox spacing (voxel bbox × 1.2) with the legacy footprint fallback. */
export function unitSpacingFor(sim: Pick<SiegeSimulation, 'unitSpacing'>, unitType: UnitTypeId): number {
  return sim.unitSpacing?.[unitType] ?? unitFootprintWorld(unitType);
}

/**
 * Physical collision radius (world units) — satu sumber kebenaran untuk
 * dorong-dorongan fisika (resolveSoldierPhysicsCollisions), jangkauan melee vs
 * mesin siege, dan debug lingkaran radius di Balance Lab.
 */
export function unitPhysRadiusFor(sim: Pick<SiegeSimulation, 'unitSpacing'>, unitType: UnitTypeId): number {
  // Radius fisik diturunkan dari bbox voxel (spacing = bbox × 1.2 world units),
  // lalu dikompres 0.8× agar sedikit lebih ramping dari badan visual — jadi
  // pasukan kecil bisa nyalip/nyisip di celah yang dari bbox memang kosong.
  // Dulu ada floor per-kategori (infantry 2.0u, cavalry 2.9u, siege 5.2u): untuk
  // unit ber-bbox kecil (4 voxel ≈ 1.3u) gelembung dorongnya membengkak sampai
  // 2.4×–3.5× lebar badan, sehingga kerumunan macet/getar walau ruang terlihat
  // longgar. Unit besar tetap lebar karena spacing-nya memang besar dari bbox.
  const raw = unitSpacingFor(sim, unitType) * 0.45;
  return Math.max(0.45, raw * 0.8);
}

/**
 * Convert a theme voxel horizontal bbox (in voxels) to spacing in world units.
 * Density rule: bbox × 1.2. Physical scale: 1 voxel = 0.1 m, 1 world unit = 0.3 m.
 */
export function unitSpacingFromVoxelBbox(bboxVoxels: number): number {
  return (Math.max(4, bboxVoxels) * 1.2 * 0.1) / WORLD_UNIT_METERS;
}

/** Theme-controlled formation density (stored in textConfig.formationDensity, default 1). */
export function formationSpacingScaleFor(sim: Pick<SiegeSimulation, 'themeTextConfig'>): number {
  const raw = sim.themeTextConfig?.formationDensity;
  const density =
    typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0.4, Math.min(2.5, raw)) : 1;
  return 1 / density;
}

/**
 * Theme-controlled autonomous retreat likelihood (0..100).
 * Prioritas: unitStats.retreatChancePct per-unit (override tema) > textConfig.retreatChancePct
 * global tema > default 20 = troops only break under extreme morale — retreats should be rare.
 * 0 = almost never (only near-annihilation), 100 = old jittery behavior.
 */
export function retreatChancePctFor(
  sim: Pick<SiegeSimulation, 'themeTextConfig' | 'sideUnitStats'> | undefined | null,
  side?: FactionSide,
  unitType?: UnitTypeId,
): number {
  if (unitType) {
    const st = getUnitStatsForSide(sim, side, unitType) as { retreatChancePct?: number };
    const perUnit = st.retreatChancePct;
    if (typeof perUnit === 'number' && Number.isFinite(perUnit)) {
      return Math.max(0, Math.min(100, perUnit));
    }
  }
  const raw = sim?.themeTextConfig?.retreatChancePct;
  return typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, Math.min(100, raw)) : 20;
}

/**
 * Multiplier HP struktur untuk sisi pemilik struktur (sideThemeTextConfig > themeTextConfig > 1).
 * Dipakai applyThemeStructureHp, placeCityStructure, dan scaling damage artileri.
 */
export function structureHpMultFor(
  sim: Pick<SiegeSimulation, 'themeTextConfig' | 'sideThemeTextConfig'>,
  ownerSide: FactionSide | undefined,
): number {
  const read = (cfg: { structureHpMult?: number } | undefined | null): number => {
    const raw = cfg?.structureHpMult;
    return typeof raw === 'number' && Number.isFinite(raw) ? Math.max(1, Math.min(20, raw)) : 1;
  };
  const sideCfg = ownerSide ? sim.sideThemeTextConfig?.[ownerSide] : undefined;
  return read(sideCfg ?? (sim.themeTextConfig as { structureHpMult?: number } | undefined));
}

/**
 * Rescale HP bangunan/tembok mengikuti multiplier tema (textConfig.structureHpMult).
 * Ryan 22 Des: stat unit hasil Balance Lab naik (HA atk 200 dsb) tapi HP benteng masih
 * tabel lama (tembok 950) → 3 regu kavaleri membongkar benteng dalam hitungan detik.
 * Baseline: tembok = ±20× serangan trebuchet (atk 200 → tembok 3990, mult 4.2).
 * Idempoten: rescale selalu dari baseMaxHp; hp saat ini diskalakan proporsional.
 * Multi-tema: pakai mult tema sisi pemilik struktur (sideThemeTextConfig) > tema utama.
 */
export function applyThemeStructureHp(sim: SiegeSimulation): void {
  for (const st of sim.structures) {
    const base = st.baseMaxHp ?? (st.baseMaxHp = st.maxHp);
    const mult = structureHpMultFor(sim, st.ownerSide);
    const nextMax = Math.round(base * mult);
    if (nextMax === st.maxHp) continue;
    const ratio = st.maxHp > 0 ? nextMax / st.maxHp : 1;
    st.maxHp = nextMax;
    st.hp = Math.min(nextMax, Math.max(0, Math.round(st.hp * ratio)));
  }
}

/** Formation slot spacing (world units) matching the unit's voxel bbox or stats.footprint. */
function formationSlotSpacingFor(
  sim: Pick<SiegeSimulation, 'unitSpacing' | 'themeTextConfig'>,
  unitType: UnitTypeId,
): number {
  const def = UNIT_DEFINITIONS[unitType];
  const footprint = unitSpacingFor(sim, unitType);
  const base = Math.max(
    def.category === 'siege' ? 12 : def.category === 'cavalry' ? 4.8 : 2.8,
    Math.min(footprint * 1.05, def.category === 'cavalry' ? 12 : Infinity),
  );
  return Math.max(1.2, base * formationSpacingScaleFor(sim));
}

export function soldierTurnRate(unitType: UnitTypeId): number {
  const def = UNIT_DEFINITIONS[unitType];
  const radius = def?.stats.turnRadius ?? 0;
  if (radius <= 0) return Infinity;
  return Math.max(0.18, def.stats.speed / Math.max(1, radius / WORLD_UNIT_METERS));
}

/** Turn `s.heading` toward `desired` at the unit's yaw rate and refresh `s.angle`. Returns the applied heading. */
/** Deadzone hysteresis around 45° sector boundaries so units never flicker back and forth. */
function snapFacing8WithHysteresis(current: FacingAngle8, heading: number): FacingAngle8 {
  const curCenter = worldHeadingFromFacing8(current);
  const diff = Math.abs(Math.atan2(Math.sin(heading - curCenter), Math.cos(heading - curCenter)));
  // Half-sector (22.5°) + hysteresis margin (12°) = 34.5° (0.602 rad)
  if (diff <= 0.602) return current;
  return facing8FromVector(Math.cos(heading), Math.sin(heading));
}

function applySoldierTurn(s: Soldier, desired: number, dt: number): number {
  let rate = soldierTurnRate(s.unitType);
  if (!Number.isFinite(rate)) {
    s.heading = desired;
    s.angle = snapFacing8WithHysteresis(s.angle, desired);
    return desired;
  }
  // Anti-stuck pivot: unit dengan radius belok minimum (kavaleri, chariot, dsb)
  // bisa menabrak unit lain (mis. artileri yang berhenti) dan mengorbit tanpa
  // bisa berbelok cukup tajam (lingkaran beloknya lebih lebar dari jarak
  // manuver). Saat terdeteksi macet (stuckFrames naik ATAU sedang corner-escape),
  // izinkan memutar heading di tempat dengan rate berlipat agar dia lepas.
  // Aritileri berat/direct TIDAK ikut pivot ini — mereka sudah punya mekanik
  // mundur (reversing) sendiri untuk menciptakan ruang belok.
  const isSiegeArtillery = s.unitType === 'heavy_artillery' || s.unitType === 'direct_artillery';
  const stuckPivoting =
    !isSiegeArtillery &&
    ((s.stuckFrames ?? 0) >= 2 || s.cornerEscapeAngle !== undefined || s.reversing === true);
  if (stuckPivoting) rate *= 6;
  const cur = s.heading ?? desired;
  let diff = desired - cur;
  diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  const max = rate * Math.max(0, dt);
  s.heading = cur + Math.max(-max, Math.min(max, diff));
  s.angle = snapFacing8WithHysteresis(s.angle, s.heading);
  return s.heading;
}

/** Face a target only (no movement): tanks pivot slowly, infantry snaps. */
export function faceSoldierToward(s: Soldier, dx: number, dy: number, dt: number): void {
  if (Math.abs(dx) + Math.abs(dy) < 1e-6) return;
  applySoldierTurn(s, Math.atan2(dy, dx), dt);
}

export interface MoveLegState {
  angle?: FacingAngle8;
  remaining?: number;
  lastX?: number;
  lastY?: number;
}

function minLegForUnitType(unitType: UnitTypeId): number {
  const cat = UNIT_DEFINITIONS[unitType]?.category;
  return cat === 'siege' ? 3.5 : 0.8;
}

/**
 * Decompose target vector `(dx, dy)` into the two bounding 45° sprite directions
 * (`dirA`, `dirB`) such that `(dx, dy) = lenA * dirA + lenB * dirB`.
 * Commit to the shorter leg first (`min(lenA, lenB)`); once that leg's distance
 * is completed, re-evaluate so the remaining distance runs along a single direction
 * without zig-zagging in the middle of the path.
 */
function advanceMoveLeg(
  curX: number,
  curY: number,
  dx: number,
  dy: number,
  minLeg: number,
  state: MoveLegState,
): FacingAngle8 {
  ensureFacing8Lut();

  // Deduct actual forward progress made along the committed leg since the last tick.
  if (
    state.angle !== undefined &&
    state.remaining !== undefined &&
    state.lastX !== undefined &&
    state.lastY !== undefined
  ) {
    const prog =
      (curX - state.lastX) * _facing8Cos[state.angle] +
      (curY - state.lastY) * _facing8Sin[state.angle];
    if (prog > 0) state.remaining -= prog;
  }

  const twoPi = Math.PI * 2;
  const theta = Math.atan2(dy, dx);
  const thetaNorm = ((theta % twoPi) + twoPi) % twoPi;
  const sector = Math.floor(thetaNorm / (Math.PI / 4)) & 7;
  const dirA = sector as FacingAngle8;
  const dirB = ((sector + 1) & 7) as FacingAngle8;
  const cosA = _facing8Cos[dirA];
  const sinA = _facing8Sin[dirA];
  const cosB = _facing8Cos[dirB];
  const sinB = _facing8Sin[dirB];

  // Since dirB = dirA + 45°, det(dirA, dirB) = sin(45°) = 1 / sqrt(2).
  const lenA = Math.max(0, (dx * sinB - dy * cosB) * Math.SQRT2);
  const lenB = Math.max(0, (cosA * dy - sinA * dx) * Math.SQRT2);

  // Keep the committed leg while it still has remaining distance and remains one
  // of the two bounding 45° directions for the current target vector.
  const legValid =
    state.angle !== undefined &&
    (state.remaining ?? 0) > 0.05 &&
    (state.angle === dirA || state.angle === dirB);

  if (!legValid) {
    if (lenA <= minLeg && lenB <= minLeg) {
      state.angle = lenA >= lenB ? dirA : dirB;
      state.remaining = Math.max(lenA, lenB);
    } else if (lenA <= minLeg) {
      state.angle = dirB;
      state.remaining = lenB;
    } else if (lenB <= minLeg) {
      state.angle = dirA;
      state.remaining = lenA;
    } else if (lenA <= lenB) {
      state.angle = dirA;
      state.remaining = lenA;
    } else {
      state.angle = dirB;
      state.remaining = lenB;
    }
  }

  state.lastX = curX;
  state.lastY = curY;
  return state.angle!;
}

/** Reset any committed 45° movement leg so the next move re-evaluates from scratch. */
function clearSoldierMoveLeg(s: Soldier): void {
  s.moveLeg = undefined;
}

function resolveMoveLegAngle(s: Soldier, dx: number, dy: number): FacingAngle8 {
  return advanceMoveLeg(
    s.wx,
    s.wy,
    dx,
    dy,
    minLegForUnitType(s.unitType),
    (s.moveLeg ??= {}),
  );
}

/** Steering for a moving soldier: returns the heading it is allowed to travel along this frame. */
export function turnSoldierToward(s: Soldier, dx: number, dy: number, dt: number): number {
  const desired = Math.abs(dx) + Math.abs(dy) < 1e-6 ? (s.heading ?? 0) : Math.atan2(dy, dx);
  return applySoldierTurn(s, desired, dt);
}

/** Unit travel vector this frame — strictly locked to the unit's 8-direction
 *  sprite heading so NO unit may ever move sideways off its own facing vector. */
export function soldierMoveVector(s: Soldier, dx: number, dy: number, dt: number): { x: number; y: number } {
  const d = Math.hypot(dx, dy);
  if (d < 1e-6) {
    clearSoldierMoveLeg(s);
    return { x: 0, y: 0 };
  }
  const legAngle = resolveMoveLegAngle(s, dx, dy);
  applySoldierTurn(s, worldHeadingFromFacing8(legAngle), dt);
  const h8 = worldHeadingFromFacing8(s.angle);
  return { x: Math.cos(h8), y: Math.sin(h8) };
}

function getOrganicFormationOffset(
  index: number,
  total: number,
  formation: FormationType,
  spacing: number,
): { ox: number; oy: number } {
  const cols = Math.max(4, Math.ceil(Math.sqrt(total * 1.4)));
  const row = Math.floor(index / cols);
  const col = index % cols;
  const jitterX = (((index * 73) % 11) - 5) * 0.55;
  const jitterY = (((index * 41) % 11) - 5) * 0.55;
  const rows = Math.max(1, Math.ceil(total / cols));

  switch (formation) {
    case 'wedge': {
      const maxR = Math.floor((-1 + Math.sqrt(1 + 8 * Math.max(0, total - 1))) / 2);
      const r = Math.floor((-1 + Math.sqrt(1 + 8 * index)) / 2);
      const posInRow = index - (r * (r + 1)) / 2;
      const meanR = (2 * maxR) / 3;
      return {
        ox: (posInRow - r / 2) * spacing + jitterX,
        oy: (r - meanR) * spacing * 0.8 + jitterY,
      };
    }
    case 'square': {
      const side = Math.max(3, Math.ceil(Math.sqrt(total)));
      const sRows = Math.max(1, Math.ceil(total / side));
      return {
        ox: ((index % side) - (side - 1) / 2) * spacing + jitterX,
        oy: (Math.floor(index / side) - (sRows - 1) / 2) * spacing + jitterY,
      };
    }
    case 'shield_wall': {
      const tightCols = Math.max(5, Math.min(12, Math.ceil(total / 8)));
      const swRows = Math.max(1, Math.ceil(total / tightCols));
      return {
        ox: ((index % tightCols) - (tightCols - 1) / 2) * (spacing * 0.85) + jitterX * 0.45,
        oy: (Math.floor(index / tightCols) - (swRows - 1) / 2) * (spacing * 0.8) + jitterY * 0.45,
      };
    }
    case 'loose': {
      return {
        ox: (col - (cols - 1) / 2) * spacing * 1.5 + jitterX * 2.1,
        oy: (row - (rows - 1) / 2) * spacing * 1.3 + jitterY * 2.1,
      };
    }
    case 'siege_column': {
      const narrow = Math.max(2, Math.min(4, Math.ceil(total / 12)));
      const scRows = Math.max(1, Math.ceil(total / narrow));
      return {
        ox: ((index % narrow) - (narrow - 1) / 2) * spacing + jitterX,
        oy: (Math.floor(index / narrow) - (scRows - 1) / 2) * spacing + jitterY,
      };
    }
    case 'line':
    default:
      return {
        ox: (col - (cols - 1) / 2) * spacing + jitterX,
        oy: (row - (rows - 1) / 2) * spacing * 0.85 + jitterY,
      };
  }
}

function structureDisplayName(type: StructureType): string {
  switch (type) {
    case 'palace':
      return 'Command Citadel';
    case 'gatehouse':
      return 'Main Gatehouse';
    case 'watchtower':
      return 'Defense Tower';
    case 'barracks':
      return 'Barracks';
    case 'forge':
      return 'Armory Workshop';
    case 'granary':
      return 'Supply Depot';
    case 'house':
      return 'Rumah Penduduk';
    case 'market':
      return 'Pasar';
    case 'rice_paddy':
      return 'Sawah';
    case 'wall_h':
    case 'wall_v':
    case 'wall_corner':
      return 'Perimeter Wall';
    default:
      return 'Structure';
  }
}

function rollSquadTrait(): {
  traitId: SquadTraitId;
  traitLabel: string;
  atkMult: number;
  defMult: number;
  spdMult: number;
  courage: number;
} {
  const base = SQUAD_TRAITS[Math.floor(detRandom() * SQUAD_TRAITS.length)];
  const jitter = () => 0.94 + detRandom() * 0.12; // ±6% individual squad combat variance
  return {
    traitId: base.id,
    traitLabel: base.labelId,
    atkMult: Number((base.atkMult * jitter()).toFixed(3)),
    defMult: Number((base.defMult * jitter()).toFixed(3)),
    spdMult: Number((base.spdMult * jitter()).toFixed(3)),
    courage: Math.round(base.courage + (detRandom() - 0.5) * 8),
  };
}

export function getMoraleCombatMods(morale: number) {
  const m = Math.max(0, Math.min(100, morale));
  return {
    atkMult: 0.80 + (m / 100) * 0.40, // 0.85x at low morale -> 1.20x at 100 morale
    defMult: 0.82 + (m / 100) * 0.36, // 0.86x at low morale -> 1.18x at 100 morale
    // Ryan 23 Des: retreatBias di-cap +14 — dulu bisa membengkak +21 saat moral
    // faksi runtuh (menara musuh membunuh 30 menit) sehingga ambang jebol skuad
    // (~30-37) melebihi moral skuad yang sedang mars (~18-30) = mundur permanen.
    retreatBias: Math.min(14, (60 - m) * 0.45), // Positive when morale < 60 => troops break earlier
  };
}

function recordSoldierKill(sim: SiegeSimulation, victimSide: FactionSide) {
  const vf = getFaction(sim, victimSide);
  vf.losses += 1;
  vf.recentLosses += 1;
  if (vf.teamId !== sim.playerTeamId) {
    sim.playerKills += 1;
    sim.recentPlayerKills += 1;
  } else {
    sim.playerLosses += 1;
    sim.recentPlayerLosses += 1;
  }
}

function killSoldierWithImpact(
  sim: SiegeSimulation,
  victim: Soldier,
  hitFromX: number,
  hitFromY: number,
  heavyImpact = false,
  killer?: { side: FactionSide; unitType: UnitTypeId },
  impactOpts?: {
    knockbackMult?: number;
    bloodScale?: number;
    radialBlastDistRatio?: number;
    projWeight?: number;
    /** Impulse serangan dalam kg·m/s (berat proyektil × kecepatan tema). */
    impulseKgMs?: number;
  },
) {
  if (!victim.alive) return;
  victim.alive = false;
  victim.animState = 'death';
  victim.attackAnimStart = undefined;
  victim.attackAnimDur = undefined;
  victim.pendingShot = undefined;
  victim.deathTime = sim.timeAccumulator;
  if (victim.isScout) {
    sim.scoutRespawnTimers[victim.scoutIndex ?? 0] = 6.5;
  }
  recordSoldierKill(sim, victim.side);
  if (sim.sandboxMode) {
    if (sim.sandboxFirstBloodAt === undefined) sim.sandboxFirstBloodAt = sim.timeAccumulator;
    if (killer) ensureBalanceStat(sim, killer.side, killer.unitType).kills += 1;
  }

  const fx = resolveUnitImpactFx(sim, killer?.unitType);
  const kbMult = Math.max(0, Math.min(3.5, (impactOpts?.knockbackMult ?? 1) * fx.knockbackScale));
  const bloodScale = Math.max(0, Math.min(3, impactOpts?.bloodScale ?? fx.bloodScale));
  const expScale = fx.explosionScale;
  const radialFalloff =
    impactOpts?.radialBlastDistRatio !== undefined
      ? Math.max(0.55, 1.35 - impactOpts.radialBlastDistRatio * 0.7)
      : 1;

  const dx0 = victim.wx - hitFromX;
  const dy0 = victim.wy - hitFromY;
  const dist = Math.hypot(dx0, dy0);
  const fallbackAng = detRandom() * Math.PI * 2;
  const dx = dist > 0.05 ? dx0 / dist : Math.cos(fallbackAng);
  const dy = dist > 0.05 ? dy0 / dist : Math.sin(fallbackAng);
  const isSiege = UNIT_DEFINITIONS[victim.unitType].category === 'siege';

  // If the entire squad has just been wiped out, drop its regimental banner on the ground permanently.
  const victimSquad = sim.squads.find((q) => q.id === victim.squadId);
  if (victimSquad && !victimSquad.isScoutSquad) {
    let anyAliveInSquad = false;
    for (let i = 0; i < sim.soldiers.length; i++) {
      const m = sim.soldiers[i];
      if (m.alive && m.squadId === victim.squadId) {
        anyAliveInSquad = true;
        break;
      }
    }
    if (!anyAliveInSquad && !sim.fallenBanners.some((fb) => fb.squadId === victim.squadId)) {
      const dirSign = Math.abs(dx) > 0.08 ? (dx >= 0 ? 1 : -1) : (detRandom() < 0.5 ? 1 : -1);
      sim.fallenBanners.push({
        squadId: victimSquad.id,
        side: victimSquad.side,
        wx: victim.wx,
        wy: victim.wy,
        wz: sampleHeightAt(sim.landscape, victim.wx, victim.wy),
        fallTime: sim.timeAccumulator,
        fallWallMs: Date.now(),
        fallAngle: dirSign * (1.16 + detRandom() * 0.22),
        atlasIndex: sim.sideAtlasIndex?.[victimSquad.side] ?? 0,
      });
    }
  }
  // Ryan 21 Des 2026 — Fisika terpental mayat: impulse serangan (kg·m/s) vs massa
  // korban (kg, stats.massKg dari volume voxel + perlengkapan). Δv fisik = I/m,
  // lalu gameifikasi monoton (sqrt + cap) supaya rentang panah ↔ batu trebuchet
  // tetap muat di layar tanpa menghilangkan urutan fisikanya. Dulu: log10(berat)
  // memampatkan semua proyektil ke 0.45–2.2 (panah ≈ 1/5 batu trebuchet; secara
  // momentum beda 1:80+) dan massa korban dari bbox — tanpa kecepatan proyektil,
  // tanpa momentum penyerang melee. Akibatnya mayat horse_archer terpental ~7 m
  // kena panah 0.22 kg (Δv fisik cuma 0.02 m/s).
  const victimMass = Math.max(30, getUnitStatsForSide(sim, victim.side, victim.unitType).massKg ?? 85);
  let impulseKgMs: number;
  if (impactOpts?.impulseKgMs !== undefined) {
    // Proyektil: p = berat (kg) × kecepatan mulut senjata (m/s, dari tema)
    impulseKgMs = Math.max(0.5, impactOpts.impulseKgMs);
  } else {
    // Melee: massa penyerang × kecepatan kontak + dorongan senjata. Kavaleri
    // yang menanduk (heavyImpact) menghantam dengan kecepatan charge penuh —
    // inilah satu-satunya serangan yang secara fisika layak melemparkan mayat.
    const atkDef = killer ? UNIT_DEFINITIONS[killer.unitType] : undefined;
    const atkMass = Math.max(30, atkDef?.stats.massKg ?? 85);
    const contactMps = atkDef?.category === 'cavalry' ? (heavyImpact ? 3.2 : 1.8) : 0.8;
    impulseKgMs = atkMass * contactMps + (heavyImpact ? 45 : 22);
  }
  const dvMps = impulseKgMs / victimMass;
  // Ryan 22 Des — proyektil pakai multiplikator 9 (melee tetap 7.5): impuls
  // ledakan harus terasa melempar. Panah tetap kecil (dv ~0,1 m/s → <2 u/s).
  const flingMul = impactOpts?.impulseKgMs !== undefined ? 9 : 7.5;
  let flingU = flingMul * Math.sqrt(Math.max(0, dvMps) / 3) * kbMult * radialFalloff;
  if (heavyImpact) flingU *= 1.15;

  if (isSiege) {
    // Mesin siege massa ton-an tidak "terbang": hanya goresan geser kecil.
    const siegeFling = Math.min(2.5, Math.max(0, flingU) * 0.35);
    victim.deathVx = dx * siegeFling;
    victim.deathVy = dy * siegeFling;
    victim.deathVz = Math.min(5, 1 + Math.max(0, flingU) * 0.5);
    victim.deathZ = 0;
    soundFX.playSiegeCollapse();
    if (expScale > 0 && sim.particles.length < 750) {
      const puffCount = Math.min(14, Math.max(1, Math.round(5 * expScale)));
      for (let p = 0; p < puffCount; p++) {
        sim.particles.push({
          wx: victim.wx + (detRandom() - 0.5) * 8,
          wy: victim.wy + (detRandom() - 0.5) * 8,
          wz: 2 + detRandom() * 4,
          vx: (detRandom() - 0.5) * 14 * Math.max(0.7, expScale),
          vy: (detRandom() - 0.5) * 14 * Math.max(0.7, expScale),
          vz: 8 + detRandom() * 10,
          life: 1.0 + detRandom() * 0.7,
          maxLife: 1.7,
          r: p < Math.ceil(puffCount * 0.4) && fx.explosionColor ? fx.explosionColor[0] : 1,
          g: p < Math.ceil(puffCount * 0.4) && fx.explosionColor ? fx.explosionColor[1] : 1,
          b: p < Math.ceil(puffCount * 0.4) && fx.explosionColor ? fx.explosionColor[2] : 1,
          a: 0.72 + detRandom() * 0.25,
          size: (1.0 + detRandom() * 0.45) * Math.min(1.8, Math.max(0.65, expScale)),
          spriteKind: p < Math.ceil(puffCount * 0.4) ? 'fire' : 'smoke',
        });
      }
      for (let s = 0; s < 4; s++) {
        sim.particles.push({
          wx: victim.wx + (detRandom() - 0.5) * 6,
          wy: victim.wy + (detRandom() - 0.5) * 6,
          wz: 3,
          vx: (detRandom() - 0.5) * 26,
          vy: (detRandom() - 0.5) * 26,
          vz: 14 + detRandom() * 14,
          life: 0.65,
          maxLife: 0.65,
          r: 0.42,
          g: 0.28,
          b: 0.16,
          a: 0.95,
          size: 1.0,
        });
      }
    }
    return;
  }

  if (kbMult <= 0.01) {
    // knockbackScale 0 (tema) = mayat jatuh di tempat.
    victim.deathVx = 0;
    victim.deathVy = 0;
    victim.deathVz = 2;
  } else {
    // Ryan 22 Des — cap 12→22: dulu mayat guard kena batu HA (Δv fisik 10,7 m/s)
    // cuma bergeser ~3,5 u (≈1 lebar sprite) karena cap memotong impuls sebelum
    // drag; panah tetap kecil karena sqrt(dv/3) memang menghasilkan <3 u/s.
    const flingSpeed = Math.min(22, Math.max(0.4, flingU));
    victim.deathVx = dx * flingSpeed;
    victim.deathVy = dy * flingSpeed;
    victim.deathVz = Math.min(18, 1.2 + flingSpeed * 1.3);
  }
  victim.deathZ = 0.5;
  soundFX.playDeathCry(heavyImpact ? 1.05 : 0.85);

  if (!isSiege && sim.gore !== false && bloodScale > 0) {
    // Persistent ground blood stains: 2-4 tiny semi-transparent squares with randomized red tones around fallen soldier.
    const stainCount = 2 + Math.floor(detRandom() * 3);
    const stainCx = victim.wx + dx * 0.7;
    const stainCy = victim.wy + dy * 0.7;
    const stainScale = Math.min(1.5, Math.max(0.7, bloodScale));
    for (let k = 0; k < stainCount; k++) {
      const ang = detRandom() * Math.PI * 2;
      const distR = 0.5 + detRandom() * 2.2;
      const sx = stainCx + Math.cos(ang) * distR;
      const sy = stainCy + Math.sin(ang) * distR;
      const redTone = detRandom();
      sim.bloodStains.push({
        wx: sx,
        wy: sy,
        wz: sampleHeightAt(sim.landscape, sx, sy),
        size: (0.4 + detRandom() * 0.4) * stainScale,
        r: 0.26 + redTone * 0.56,
        g: 0.01 + detRandom() * (redTone > 0.65 ? 0.055 : 0.03),
        b: 0.01 + detRandom() * 0.038,
        a: 0.34 + detRandom() * 0.22,
      });
    }
  }

  if (sim.gore !== false && bloodScale > 0 && sim.particles.length < 750) {
    const baseDroplets = heavyImpact ? 5 : 3;
    const droplets = Math.min(15, Math.max(1, Math.round(baseDroplets * bloodScale)));
    for (let b = 0; b < droplets; b++) {
      sim.particles.push({
        wx: victim.wx,
        wy: victim.wy,
        wz: 2.5 + detRandom() * 2,
        vx: dx * (10 + detRandom() * 16) * Math.max(0.6, Math.min(1.8, kbMult)) + (detRandom() - 0.5) * 14,
        vy: dy * (10 + detRandom() * 16) * Math.max(0.6, Math.min(1.8, kbMult)) + (detRandom() - 0.5) * 14,
        vz: 8 + detRandom() * 12,
        life: 0.42 + detRandom() * 0.18,
        maxLife: 0.6,
        r: 0.68,
        g: 0.05,
        b: 0.05,
        a: 0.95,
        size: (0.55 + detRandom() * 0.3) * Math.min(1.75, Math.max(0.65, bloodScale)),
      });
    }
    if (bloodScale >= 0.35) {
      // Ground blood splatter pool
      sim.particles.push({
        wx: victim.wx + dx * 2,
        wy: victim.wy + dy * 2,
        wz: 0.2,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 4.0 + detRandom() * 2.0,
        maxLife: 6.0,
        r: 0.42,
        g: 0.03,
        b: 0.03,
        a: 0.72,
        size: (0.9 + detRandom() * 0.5) * Math.min(2.1, Math.max(0.55, bloodScale)),
      });
    }
  }
}

function getFortressGuardPost(sim: SiegeSimulation, side: FactionSide, salt = 0): { x: number; y: number } {
  const town = getFaction(sim, side).town;
  const otherTown = findNearestEnemyTown(sim, side, town.centerX, town.centerY);
  const isWestSide = town.centerX <= otherTown.centerX;
  const maxPos = sim.landscape.worldSize - 70;
  // Position guard & recovery posts cleanly beside gates and inside courtyard plazas (NEVER blocking narrow bridges!)
  const posts =
    isWestSide
      ? [
          { x: town.maxX + 78, y: town.centerY + 46 },
          { x: town.centerX + 46, y: town.minY - 72 },
          { x: town.maxX + 78, y: town.centerY - 46 },
          { x: town.centerX - 46, y: town.minY - 72 },
          { x: town.centerX + 34, y: town.centerY - 32 },
          { x: town.centerX - 32, y: town.centerY + 34 },
        ]
      : [
          { x: town.minX - 78, y: town.centerY - 46 },
          { x: town.centerX - 46, y: town.maxY + 72 },
          { x: town.minX - 78, y: town.centerY + 46 },
          { x: town.centerX + 46, y: town.maxY + 72 },
          { x: town.centerX - 34, y: town.centerY + 32 },
          { x: town.centerX + 32, y: town.centerY - 34 },
        ];
  const sIdx = Math.abs(salt);
  const pick = posts[sIdx % posts.length];
  const jitterX = ((sIdx % 3) - 1) * 10;
  const jitterY = (((sIdx * 7) % 3) - 1) * 10;
  const safe = resolveObstacleCollision(
    sim.obstacleGrid,
    Math.max(70, Math.min(maxPos, pick.x + jitterX)),
    Math.max(70, Math.min(maxPos, pick.y + jitterY)),
    12,
    side,
  );
  return {
    x: Math.max(70, Math.min(maxPos, safe.x)),
    y: Math.max(70, Math.min(maxPos, safe.y)),
  };
}

function pushBattleLog(sim: SiegeSimulation, text: string, tone: 'info' | 'alert' | 'victory') {
  sim.logs.unshift({
    id: `log_${sim.tick}_${detRandom().toString(36).slice(2, 6)}`,
    text,
    tone,
  });
  if (sim.logs.length > 16) sim.logs.pop();
}

function spawnSquadInternal(
  sim: Pick<
    SiegeSimulation,
    'obstacleGrid' | 'squads' | 'soldiers' | 'nextSoldierId' | 'unitSpacing' | 'themeTextConfig'
  >,
  params: {
    id: string;
    name: string;
    side: FactionSide;
    color: string;
    unitType: UnitTypeId;
    wx: number;
    wy: number;
    formation: FormationType;
    stance: TacticalStance;
    role: SquadRole;
    guardX?: number;
    guardY?: number;
    count: number;
    /** Ryan 24 Des: jumlah TOTAL anggota skuad (untuk initialCount/logika regroup). Default = count. */
    initialCount?: number;
    /** Ryan 24 Des: berapa prajurit yang langsung di-spawn (spawn bertahap produksi). Default = count. */
    soldiersToSpawn?: number;
  },
): Squad {
  const { id, name, side, color, unitType, wx, wy, formation, stance, role, count } = params;
  const totalMembers = params.initialCount ?? count;
  const soldiersToSpawn = Math.min(params.soldiersToSpawn ?? count, count);
  const def = UNIT_DEFINITIONS[unitType];
  const footprint = unitSpacingFor(sim, unitType);
  // Formation slots follow the unit's horizontal voxel bbox (× 1.2 density).
  // Cavalry slots are capped at 12u so wedge formations stay cohesive near gates.
  const spacing = formationSlotSpacingFor(sim, unitType);
  const rad = Math.max(def.category === 'siege' ? 4.2 : 1.8, footprint * 0.6);
  const trait = rollSquadTrait();

  const resolvedCmd = resolveObstacleCollision(sim.obstacleGrid, wx, wy, rad, side);
  const squad: Squad = {
    id,
    name,
    side,
    factionId: side,
    color,
    unitType,
    formation,
    role,
    aiMode: role === 'defend' ? 'defend_base' : 'advance',
    traitId: trait.traitId,
    traitLabel: trait.traitLabel,
    atkMult: trait.atkMult,
    defMult: trait.defMult,
    spdMult: trait.spdMult,
    courage: trait.courage,
    initialCount: totalMembers,
    guardX: params.guardX ?? resolvedCmd.x,
    guardY: params.guardY ?? resolvedCmd.y,
    targetX: resolvedCmd.x,
    targetY: resolvedCmd.y,
    centerX: resolvedCmd.x,
    centerY: resolvedCmd.y,
    bannerSoldierId: -1,
    cohesionRadius: def.category === 'siege' ? 32 : 44,
    stance,
    morale: Math.max(55, Math.min(95, 76 + Math.round(trait.courage * 0.5))),
    nearbyFriendlySquads: 0,
    allyComradeBonus: 1,
    selected: false,
  };
  sim.squads.push(squad);

  const simFull = sim as Partial<SiegeSimulation>;
  const initAngle: FacingAngle =
    simFull.factionMap?.[side]?.town && simFull.landscape
      ? simFull.factionMap[side].town.centerX <= simFull.landscape.worldSize * 0.5
        ? 2
        : 1
      : side === 'attacker'
        ? 2
        : 1;
  let bestBearerId = -1;
  let bestBearerD2 = Infinity;
  for (let i = 0; i < soldiersToSpawn; i++) {
    // Slot formasi dihitung dari index dalam skuad LENGKAP (totalMembers) supaya
    // prajurit yang keluar belakangan (spawn bertahap) menempati slot yang konsisten.
    const { ox, oy } = getOrganicFormationOffset(i, totalMembers, formation, spacing);
    const pos = resolveObstacleCollision(
      sim.obstacleGrid,
      resolvedCmd.x + ox,
      resolvedCmd.y + oy,
      rad,
      side,
    );
    const sid = sim.nextSoldierId++;
    const d2 = ox * ox + oy * oy;
    if (d2 < bestBearerD2) {
      bestBearerD2 = d2;
      bestBearerId = sid;
    }
    sim.soldiers.push({
      id: sid,
      squadId: id,
      side,
      unitType,
      wx: pos.x,
      wy: pos.y,
      vx: 0,
      vy: 0,
      hp: def.stats.hp,
      maxHp: def.stats.hp,
      cooldown: detRandom() * 1.0,
      arrowsLeft: def.stats.ammo ?? 0,
      offsetX: ox,
      offsetY: oy,
      scatterJitterX: (((i * 29) % 21) - 10) * 1.3,
      scatterJitterY: (((i * 53) % 21) - 10) * 1.3,
      angle: initAngle,
      heading: worldHeadingFromFacing8(initAngle),
      animState: 'rest',
      alive: true,
      deathTime: 0,
      animSeed: (i * 13) % 10,
    });
  }
  squad.bannerSoldierId = bestBearerId;
  return squad;
}

/**
 * Ryan 24 Des: tambahkan SATU prajurit ke skuad yang sedang keluar dari barak/
 * bengkel (spawn produksi bertahap). Prajurit MUNCUL DI TENGAH bangunan produksi
 * (spawnX/spawnY), lalu berjalan ter-script ke pintu (doorX/doorY) mengabaikan
 * obstacle sampai keluar — baru AI formasi mengambil alih. Slot formasi
 * mengikuti index prajurit dalam skuad lengkap supaya formasi akhir identik
 * dengan spawn instan.
 */
function addSquadSoldier(
  sim: SiegeSimulation,
  squad: Squad,
  formationIndex: number,
  totalMembers: number,
  spot: ProductionExitSpot,
): void {
  const def = UNIT_DEFINITIONS[squad.unitType];
  const spacing = formationSlotSpacingFor(sim, squad.unitType);
  const { ox, oy } = getOrganicFormationOffset(formationIndex, totalMembers, squad.formation, spacing);
  // Jitter menyebar di dalam bangunan (deterministik per index) supaya prajurit
  // tidak menumpuk di satu titik — TIDAK di-resolve terhadap obstacle supaya
  // prajurit benar-benar berada di dalam gedung saat "lahir".
  const jx = (((formationIndex % 7) - 3) * 2.2) + (detRandom() - 0.5) * 3;
  const jy = ((((formationIndex * 3) % 5) - 2) * 2.2) + (detRandom() - 0.5) * 3;
  const pos = { x: spot.spawnX + jx, y: spot.spawnY + jy };
  const fromBuilding = spot.doorX !== spot.exitX || spot.doorY !== spot.exitY || spot.hx > 0;
  const faceX = fromBuilding ? spot.doorX - pos.x : squad.targetX - pos.x;
  const faceY = fromBuilding ? spot.doorY - pos.y : squad.targetY - pos.y;
  const angle =
    Math.abs(faceX) + Math.abs(faceY) > 2 ? facing8FromVector(faceX, faceY) : 2;
  sim.soldiers.push({
    id: sim.nextSoldierId++,
    squadId: squad.id,
    side: squad.side,
    unitType: squad.unitType,
    wx: pos.x,
    wy: pos.y,
    vx: 0,
    vy: 0,
    hp: def.stats.hp,
    maxHp: def.stats.hp,
    cooldown: detRandom() * 1.0,
    arrowsLeft: def.stats.ammo ?? 0,
    offsetX: ox,
    offsetY: oy,
    scatterJitterX: (((formationIndex * 29) % 21) - 10) * 1.3,
    scatterJitterY: (((formationIndex * 53) % 21) - 10) * 1.3,
    angle,
    heading: worldHeadingFromFacing8(angle),
    animState: 'rest',
    alive: true,
    deathTime: 0,
    animSeed: (formationIndex * 13) % 10,
    buildingExit: fromBuilding
      ? {
          doorX: spot.doorX,
          doorY: spot.doorY,
          cx: spot.cx,
          cy: spot.cy,
          hx: spot.hx,
          hy: spot.hy,
          startAt: sim.timeAccumulator,
          totalDist: Math.max(1, Math.hypot(spot.doorX - pos.x, spot.doorY - pos.y)),
        }
      : undefined,
  });
}

export function createInitialSiegeSimulation(
  sourceMap: FortressMapData,
  _playerSide: FactionSide,
  playerColor: string,
  enemyColor: string,
  _armyCounts?: Partial<Record<UnitTypeId, number>>,
  weather: WeatherType = 'clear',
  timeOfDay: TimeOfDay = 'noon',
  difficulty: SkirmishDifficulty = 'normal',
  battleTheme: BattleThemeId = 'three_kingdoms',
  unitSpacing?: Partial<Record<UnitTypeId, number>>,
  deterministicSeed?: number,
): SiegeSimulation {
  const prevDet = _detSim;
  const initDet =
    deterministicSeed !== undefined
      ? ({ deterministicMode: true, rngState: deterministicSeed | 0 } as SiegeSimulation)
      : null;
  if (initDet) _detSim = initDet;
  try {
  const landscape = buildContinuousLandscape(sourceMap);
  const structures = derivePlacedStructuresFromMap(sourceMap).map((s) => ({
    ...s,
    isRepairing: false,
    repairBlockedByEnemy: false,
    rebuildCooldown: 0,
    rebuildCooldownMax: 0,
    towerCooldown: detRandom() * 1.2,
  }));
  const ws = landscape.worldSize;

  const rawSlots =
    sourceMap.battleSlots && sourceMap.battleSlots.length >= 2
      ? sourceMap.battleSlots
      : [
          {
            side: 'attacker' as FactionSide,
            teamId: 0,
            factionId: 'attacker',
            name: 'Benteng Anda',
            tag: 'P1',
            color: playerColor,
            actorName: 'Komandan',
            isPlayer: true,
          },
          {
            side: 'defender' as FactionSide,
            teamId: 1,
            factionId: 'defender',
            name: 'Benteng Musuh',
            tag: 'AI',
            color: enemyColor,
            actorName: 'Komandan Musuh',
            isPlayer: false,
          },
        ];

  const teamBySide: Record<string, number> = {};
  for (const sl of rawSlots) {
    teamBySide[sl.side] = sl.teamId;
  }

  const obstacleGrid = buildObstacleGrid(structures, ws, landscape.forestZones, teamBySide, landscape);
  const diffScale = difficulty === 'legendary' ? 1.22 : difficulty === 'hard' ? 1.10 : 1.0;
  const isMars = battleTheme === 'wars_on_mars';

  const makeDefaultTown = (i: number): FortressBounds => {
    if (i === 0) return { minX: 160, minY: ws - 384, maxX: 384, maxY: ws - 160, centerX: 272, centerY: ws - 272 };
    if (i === 1) return { minX: ws - 384, minY: 160, maxX: ws - 160, maxY: 384, centerX: ws - 272, centerY: 272 };
    if (i === 2) return { minX: 160, minY: 160, maxX: 384, maxY: 384, centerX: 272, centerY: 272 };
    return { minX: ws - 384, minY: ws - 384, maxX: ws - 160, maxY: ws - 160, centerX: ws - 272, centerY: ws - 272 };
  };

  const factions: FactionRuntimeState[] = rawSlots.map((sl, idx) => {
    const isPl = sl.isPlayer ?? sl.side === 'attacker';
    const town = landscape.townBounds[idx] ?? makeDefaultTown(idx);
    const scale = isPl ? 1.0 : diffScale;
    const baseGold = battleTheme === 'grand_kingdom' ? 1100 : 520;
    const baseGrain = battleTheme === 'grand_kingdom' ? 750 : 340;
    const baseCiv = battleTheme === 'grand_kingdom' ? 320 : 180;
    const civ = isPl ? baseCiv : Math.min(battleTheme === 'grand_kingdom' ? 460 : 260, Math.round(baseCiv * scale));
    const palace = structures.find((s) => s.type === 'palace' && s.ownerSide === sl.side);
    const color = sl.color || (idx === 0 ? playerColor : enemyColor);
    const halfWorld = ws * 0.5;
    return {
      side: sl.side,
      teamId: sl.teamId,
      name: sl.name,
      tag: sl.tag,
      actorName: sl.actorName,
      color,
      soldTint: parseHexTint(color, isPl ? 0.14 : 0.44),
      bannerTint: parseHexTint(color, 0.85),
      town,
      rallyPoint: {
        x:
          town.centerX <= halfWorld
            ? Math.min(ws - 80, town.maxX + 94)
            : Math.max(80, town.minX - 94),
        y: town.centerY,
      },
      economy: {
        gold: Math.round(baseGold * scale),
        grain: Math.round(baseGrain * scale),
        incomeGold: battleTheme === 'grand_kingdom' ? 10 : 6,
        incomeGoldGross: battleTheme === 'grand_kingdom' ? 10 : 6,
        upkeepGold: 0,
        repairGoldRate: 0,
        incomeGrain: battleTheme === 'grand_kingdom' ? 9 : 5,
        civilianPop: civ,
        militaryPop: 0,
        totalPop: civ,
        popCap: battleTheme === 'grand_kingdom' ? 560 : 302,
        popGrowthRate: battleTheme === 'grand_kingdom' ? 3.4 : 2.2,
        hasBarracks: true,
        hasForge: true,
      },
      palaceHp: palace?.hp ?? 2600,
      palaceMaxHp: palace?.maxHp ?? 2600,
      aliveCount: 0,
      initialCount: 0,
      kills: 0,
      losses: 0,
      recentKills: 0,
      recentLosses: 0,
      morale: 60,
      aiDecisionTimer: 1.0 + idx * 0.55,
      aiWaveCount: 0,
      eliminated: false,
      isPlayer: isPl,
    };
  });

  const factionMap: Record<string, FactionRuntimeState> = {};
  for (const f of factions) factionMap[f.side] = f;

  const playerSlot = factions.find((f) => f.isPlayer) ?? factions[0];
  const playerTeamId = playerSlot.teamId;
  const firstEnemySlot = factions.find((f) => f.teamId !== playerTeamId) ?? factions[1] ?? factions[0];
  const playerTown: FortressBounds = playerSlot.town;
  const enemyTown: FortressBounds = firstEnemySlot.town;

  const simStub = {
    obstacleGrid,
    squads: [] as Squad[],
    soldiers: [] as Soldier[],
    nextSoldierId: 1,
  };

  // Both sides start with 0 troops — build and rally your army from scratch!
  const atkCount = 0;
  const defCount = 0;

  const playerPalace = structures.find((s) => s.type === 'palace' && s.ownerSide === playerSlot.side);
  const enemyPalace = structures.find((s) => s.type === 'palace' && s.ownerSide === firstEnemySlot.side);

  const navGrid = createNavGrid(obstacleGrid, landscape);
  const treeGrid = buildTreeProximityGrid(landscape);

  // Seed lively townsfolk, bazaar merchants, laborers, and rice farmers for both cities!
  const ambientCitizens: AmbientCitizen[] = [];
  let cid = 1;
  const citizenPalettes: [number, number, number][] = [
    [1.12, 0.96, 0.72], // warm linen / ochre
    [0.86, 1.04, 0.78], // sage peasant tunic
    [1.10, 0.80, 0.68], // terracotta artisan
    [0.82, 0.92, 1.08], // slate merchant robe
    [1.06, 1.00, 0.84], // natural straw & hemp
  ];
  const seedCityCitizens = (side: FactionSide, town: FortressBounds) => {
    const own = structures.filter((st) => st.ownerSide === side);
    const markets = own.filter((st) => st.type === 'market');
    const houses = own.filter((st) => st.type === 'house');
    const granaries = own.filter((st) => st.type === 'granary');
    const paddies = own.filter((st) => st.type === 'rice_paddy');
    const palace = own.find((st) => st.type === 'palace');
    const plaza = { x: town.centerX, y: town.centerY };
    // PLAN-BBOX-1M F10a: titik di dalam zona bbox+1 m bangunan mana pun
    // (bukan cuma struktur asalnya) tidak boleh jadi waypoint / safePt.
    // Di kota padat, titik 17 unit dari rumah A bisa jatuh di dalam zona
    // rumah B (rumah berjarak ~30 unit) — warga jalan ke tembok dan stuck.
    const CLEAR = 3.33; // 1 m
    const insideExpanded = (x: number, y: number, st: PlacedStructure) => {
      const e = getStructureHalfExtents(st);
      if (!e) return false;
      return Math.abs(x - (st.x + e.ox)) < e.hx + CLEAR && Math.abs(y - (st.y + e.oy)) < e.hy + CLEAR;
    };
    const blockerAt = (x: number, y: number) => own.find((st) => insideExpanded(x, y, st));
    // Cari titik bersih terdekat dari titik asal (cincin radius membesar,
    // 8 arah per cincin); bila mentok, kembali ke plaza. Push-out sumbu saja
    // TIDAK cukup: bila dua zona bbox+1 m bertumpang tindih (mis. istana vs
    // rumah 30 unit di selatannya), titik berosilasi antar kedua zona dan
    // jatuh ke plaza — warga malah lari ke plaza jauh, bukan berlindung
    // dekat istana (harness S9: safePt jadi plaza 928,272, flee 0/20).
    const clearPt = (pt: { x: number; y: number }): { x: number; y: number } => {
      if (!blockerAt(pt.x, pt.y)) return { ...pt };
      for (let r = 4; r <= 40; r += 4) {
        for (let k = 0; k < 8; k++) {
          const ang = (k * Math.PI) / 4;
          const cand = { x: pt.x + Math.cos(ang) * r, y: pt.y + Math.sin(ang) * r };
          if (!blockerAt(cand.x, cand.y)) return cand;
        }
      }
      return { ...plaza };
    };
    // PLAN-BBOX-1M F10c: safePt di luar zona clearance istana, dihitung dari
    // extents istana (hy 17 + 3,33 + margin 2) — dulu palace.y + 18, hanya
    // 1 unit dari dinding, di dalam zona clearance: warga yang lari
    // mengorbit tembok istana dan tidak pernah sampai (harness S9: 0/19).
    const palaceExt = palace ? getStructureHalfExtents(palace) : null;
    const safePt = palace
      ? clearPt({ x: palace.x + (palaceExt?.ox ?? 0), y: palace.y + (palaceExt?.oy ?? 0) + (palaceExt?.hy ?? 17) + CLEAR + 2 })
      : plaza;

    const ptNear = (st: PlacedStructure, seed: number) => {
      const rad = st.type === 'rice_paddy' ? 16 : 17; // PLAN-BBOX-1M F6: waypoint di luar bbox+1 m (dulu 13 < hx 12/13 + 3.33)
      // PLAN-BBOX-1M F10a: putar sudut (golden angle) sampai titik bersih
      // dari SEMUA bangunan dekat; bila mentok, plaza.
      for (let i = 0; i < 8; i++) {
        const ang = ((seed + i) * 2.399) % (Math.PI * 2);
        const pt = { x: st.x + Math.cos(ang) * rad, y: st.y + Math.sin(ang) * rad };
        if (!blockerAt(pt.x, pt.y)) return pt;
      }
      return { ...plaza };
    };

    const addCitizen = (role: AmbientCitizen['role'], wps: { x: number; y: number }[], speed: number, idx: number) => {
      if (wps.length < 2) return;
      const cleanWps = wps.map((w) => clearPt(w));
      const start = cleanWps[0];
      const pal = citizenPalettes[(cid + idx) % citizenPalettes.length];
      ambientCitizens.push({
        id: cid++,
        side,
        role,
        wx: start.x,
        wy: start.y,
        safeX: safePt.x,
        safeY: safePt.y,
        waypoints: cleanWps,
        wpIdx: 1 % cleanWps.length,
        waitTimer: ((idx * 37) % 18) * 0.1,
        speed,
        angle: 0,
        checkX: start.x,
        checkY: start.y,
        stuckTime: 0,
        animSeed: idx % 2,
        tintR: pal[0],
        tintG: pal[1],
        tintB: pal[2],
        visualType: role === 'laborer' ? 'spearman' : 'archer',
        isMoving: true,
      });
    };

    // 14 Townsfolk & bazaar shoppers strolling along paved avenues & market stalls
    for (let i = 0; i < 14; i++) {
      const h = houses[i % Math.max(1, houses.length)];
      const m = markets[(i * 3) % Math.max(1, markets.length)];
      const wps: { x: number; y: number }[] = [];
      if (h) wps.push(ptNear(h, i + 1));
      wps.push({ x: town.centerX + ((i % 3) - 1) * 5, y: town.centerY + (((i + 1) % 3) - 1) * 5 });
      if (m) wps.push(ptNear(m, i + 4));
      if (palace && i % 3 === 0) wps.push({ x: palace.x + ((i % 2) * 2 - 1) * 27, y: palace.y + 18 }); // PLAN-BBOX-1M F6: di luar bbox istana+1 m (hx 22 + 3.33)
      addCitizen(i % 2 === 0 ? 'merchant' : 'townsfolk', wps, 3.6 + (i % 4) * 0.3, i);
    }

    // 8 Supply laborers shuttling between granaries, plaza, and markets
    for (let i = 0; i < 8; i++) {
      const g = granaries[i % Math.max(1, granaries.length)];
      const m = markets[i % Math.max(1, markets.length)];
      const wps: { x: number; y: number }[] = [];
      if (g) wps.push(ptNear(g, i + 7));
      wps.push({ x: town.centerX + ((i % 2) * 2 - 1) * 4, y: town.centerY });
      if (m) wps.push(ptNear(m, i + 2));
      addCitizen('laborer', wps, 3.9 + (i % 3) * 0.3, i + 20);
    }

    // 10 Rice farmers tending paddies & rear village cottages
    for (let i = 0; i < 10; i++) {
      const p = paddies[i % Math.max(1, paddies.length)];
      if (!p) continue;
      const cornerOff = [
        { x: -16, y: -16 },
        { x: 16, y: -16 },
        { x: 16, y: 16 },
        { x: -16, y: 16 },
      ];
      const base = i % 4;
      const wps = [
        { x: p.x + cornerOff[base].x, y: p.y + cornerOff[base].y },
        { x: p.x + cornerOff[(base + 1) % 4].x, y: p.y + cornerOff[(base + 1) % 4].y },
        { x: p.x + cornerOff[(base + 2) % 4].x, y: p.y + cornerOff[(base + 2) % 4].y },
      ];
      addCitizen('farmer', wps, 3.3 + (i % 3) * 0.25, i + 40);
    }
  };
  for (const f of factions) {
    seedCityCitizens(f.side, f.town);
  }

  // Seed roaming Mars Fauna (Sand-Crawlers) & Colony Recon Drones in the open valley
  if (sourceMap.placedFauna && sourceMap.placedFauna.length > 0) {
    // Peta pulau impor: fauna memakai posisi yang disimpan di file JSON.
    let wSeed = 0;
    for (const f of sourceMap.placedFauna) {
      wSeed++;
      const species = f.species.startsWith('fauna_') ? f.species : `fauna_${f.species}`;
      const spread = f.spread ?? (species === 'fauna_deer' ? 52 : species === 'fauna_drone' ? 46 : 28);
      const speed =
        f.speed ??
        (species === 'fauna_deer' ? 8 : species === 'fauna_lizard' ? 5.5 : species === 'fauna_junglefowl' ? 4.2 : species === 'fauna_crawler' ? 5.5 : 9);
      const wps = ringWaypoints(f.x, f.y, spread, wSeed, ws, 85);
      ambientCitizens.push({
        id: cid++,
        side: 'attacker',
        role: species === 'fauna_drone' ? 'drone' : 'fauna',
        wx: wps[0].x,
        wy: wps[0].y,
        safeX: wps[0].x,
        safeY: wps[0].y,
        waypoints: wps,
        wpIdx: 1,
        waitTimer: (wSeed % 5) * 0.45,
        speed,
        angle: (wSeed % 4) as FacingAngle,
        animSeed: wSeed,
        tintR: 1,
        tintG: 1,
        tintB: 1,
        visualType: 'spearman',
        customScatterId: species,
        isMoving: true,
      });
    }
  } else if (isMars) {
    const scatters = landscape.scatters ?? [];
    const crawlerCount = 16;
    for (let i = 0; i < crawlerCount; i++) {
      const anchor = scatters[(i * 17 + 5) % Math.max(1, scatters.length)];
      const bx = anchor ? anchor.x : 450 + ((i * 173) % 700);
      const by = anchor ? anchor.y : 450 + ((i * 251) % 700);
      // Cincin 6-8 waypoint per crawler: heading menyebar ke banyak arah
      // (dulu segitiga 3 titik = cuma 3 heading dari 8 arah yang dibake).
      const wps = ringWaypoints(bx, by, 34, i + 1, ws, 90);
      ambientCitizens.push({
        id: cid++,
        side: 'attacker',
        role: 'fauna',
        wx: wps[0].x,
        wy: wps[0].y,
        safeX: wps[0].x,
        safeY: wps[0].y,
        waypoints: wps,
        wpIdx: 1,
        waitTimer: (i % 4) * 0.5,
        speed: 5.5 + (i % 4) * 0.8,
        angle: (i % 4) as FacingAngle,
        animSeed: i,
        tintR: 1,
        tintG: 1,
        tintB: 1,
        visualType: 'spearman',
        customScatterId: 'fauna_crawler',
        isMoving: true,
      });
    }
    // Colony Recon Drones patrolling perimeter of all bases
    for (const f of factions) {
      const side = f.side;
      const town = f.town;
      for (let i = 0; i < 4; i++) {
        const off = 145 + i * 25;
        const wps = [
          { x: town.centerX - off, y: town.centerY - off * 0.5 },
          { x: town.centerX + off, y: town.centerY - off * 0.5 },
          { x: town.centerX + off, y: town.centerY + off * 0.5 },
          { x: town.centerX - off, y: town.centerY + off * 0.5 },
        ];
        ambientCitizens.push({
          id: cid++,
          side,
          role: 'drone',
          wx: wps[i % 4].x,
          wy: wps[i % 4].y,
          safeX: town.centerX,
          safeY: town.centerY,
          waypoints: wps,
          wpIdx: (i + 1) % 4,
          waitTimer: 0,
          speed: 9,
          angle: 0,
          animSeed: i,
          tintR: 1,
          tintG: 1,
          tintB: 1,
          visualType: 'spearman',
          customScatterId: 'fauna_drone',
          isMoving: true,
        });
      }
    }
  } else {
    // Three Kingdoms Wildlife: Kadal (Lizard), Kijang (Deer), Ayam Hutan (Jungle Fowl)
    const scatters = landscape.scatters ?? [];
    const trees = landscape.trees ?? [];
    const wildlifeSpecs: { scatterId: string; count: number; speed: number; useTrees: boolean }[] = [
      { scatterId: 'fauna_deer', count: 12, speed: 8, useTrees: true },
      { scatterId: 'fauna_lizard', count: 14, speed: 5.5, useTrees: false },
      { scatterId: 'fauna_junglefowl', count: 14, speed: 4.2, useTrees: true },
    ];
    let wSeed = 0;
    for (const spec of wildlifeSpecs) {
      for (let i = 0; i < spec.count; i++) {
        wSeed++;
        const anchor =
          spec.useTrees && trees.length > 0
            ? trees[(i * 19 + wSeed * 7) % trees.length]
            : scatters[(i * 23 + wSeed * 11) % Math.max(1, scatters.length)];
        const bx = anchor ? anchor.x : 420 + ((wSeed * 193) % 760);
        const by = anchor ? anchor.y : 420 + ((wSeed * 257) % 760);
        const spread = spec.scatterId === 'fauna_deer' ? 52 : 28;
        // Cincin 6-8 waypoint dengan fase & radius seeded per hewan: pola jalan
        // menyebar ke hampir semua 8 arah sprite (dulu segitiga 3 titik = hanya
        // SE/SW/N padahal atlas membake 8 arah — mubazir).
        const wps = ringWaypoints(bx, by, spread, wSeed, ws, 85);
        ambientCitizens.push({
          id: cid++,
          side: 'attacker',
          role: 'fauna',
          wx: wps[0].x,
          wy: wps[0].y,
          safeX: wps[0].x,
          safeY: wps[0].y,
          waypoints: wps,
          wpIdx: 1,
          waitTimer: (i % 5) * 0.45,
          speed: spec.speed + (i % 3) * 0.5,
          angle: (i % 4) as FacingAngle,
          animSeed: wSeed,
          tintR: 1,
          tintG: 1,
          tintB: 1,
          visualType: 'spearman',
          customScatterId: spec.scatterId,
          isMoving: true,
        });
      }
    }
  }

  const sim: SiegeSimulation = {
    battleTheme,
    ...(unitSpacing ? { unitSpacing } : {}),
    map: sourceMap,
    landscape,
    treeGrid,
    structures,
    obstacleGrid,
    navGrid,
    navVersion: 1,
    squads: simStub.squads,
    soldiers: simStub.soldiers,
    ambientCitizens,
    projectiles: [],
    particles: [],
    bloodStains: [],
    fallenBanners: [],
    gore: true,
    orderPings: [],
    weather,
    timeOfDay,
    difficulty,
    playerColor,
    enemyColor,
    playerTeamId,
    localViewerSide: _playerSide,
    factions,
    factionMap,
    playerTown,
    enemyTown,
    playerRallyPoint: { ...playerSlot.rallyPoint },
    playerEconomy: playerSlot.economy,
    enemyEconomy: firstEnemySlot.economy,
    productionQueue: [],
    playerKills: 0,
    playerLosses: 0,
    recentPlayerKills: 0,
    recentPlayerLosses: 0,
    playerMorale: 60,
    enemyMorale: 60,
    lastRetreatLogAt: -20,
    trailSize: 256,
    trailValues: new Float32Array(256 * 256),
    trailBytes: new Uint8Array(256 * 256),
    trailDirty: true,
    fogSize: 128,
    fogBytes: new Uint8Array(128 * 128),
    fogDirty: true,
    fogOfWar: true,
    tempVisionZones: [],
    scoutRespawnTimers: [0, 0, 0],
    autoRepairPlayer: true,
    autoAttackRecruits: true,
    damagedFriendlySafe: 0,
    damagedFriendlyBlocked: 0,
    playerPalaceHp: playerPalace?.hp ?? 2600,
    playerPalaceMaxHp: playerPalace?.maxHp ?? 2600,
    enemyPalaceHp: enemyPalace?.hp ?? 2600,
    enemyPalaceMaxHp: enemyPalace?.maxHp ?? 2600,
    nextSoldierId: simStub.nextSoldierId,
    nextSquadSeq: 100,
    aiDecisionTimer: 1.2,
    aiWaveCount: 0,
    tick: 0,
    timeAccumulator: 0,
    paused: false,
    speedMultiplier: 1,
    attackerInitialCount: atkCount,
    defenderInitialCount: defCount,
    attackerAlive: atkCount,
    defenderAlive: defCount,
    breachedGates: 0,
    winner: null,
    activeBuffs: {
      attackerFireBoostUntil: 0,
      attackerSpeedBoostUntil: 0,
      attackerDefenseBoostUntil: 0,
    },
    logs: [
      {
        id: 'init_1',
        text: `Skirmish Strategi (${sourceMap.title}): atur penduduk, ekonomi, dan komposisi pasukan!`,
        tone: 'info',
      },
      {
        id: 'init_2',
        text: 'Pasukan bertempur otonom & akan mundur memulihkan moral jika terdesak.',
        tone: 'info',
      },
    ],
    aiDebugLog: [],
  };

  refreshEconomyRates(sim);
  // Assign initial autonomous attack targets for attacking squads on both sides
  for (const sq of sim.squads) {
    if (sq.role === 'attack') {
      sq.stance = 'attack';
      pickAutonomousAttackTarget(sim, sq);
    }
  }

  // Spawn 3 individual autonomous archer scouts at player's barracks & initialize Fog of War
  sim.squads.push({
    id: 'player_scouts',
    name: 'Pemanah Pengintai',
    side: 'attacker',
    factionId: 'attacker',
    color: playerColor,
    unitType: 'archer',
    formation: 'loose',
    role: 'defend',
    aiMode: 'advance',
    traitId: 'swift',
    traitLabel: 'Pengintai',
    atkMult: 1,
    defMult: 1,
    spdMult: 1.15,
    courage: 100,
    initialCount: 0,
    guardX: playerTown.centerX,
    guardY: playerTown.centerY,
    targetX: playerTown.centerX,
    targetY: playerTown.centerY,
    centerX: -9999,
    centerY: -9999,
    bannerSoldierId: -1,
    cohesionRadius: 40,
    stance: 'hold',
    morale: 100,
    selected: false,
    isScoutSquad: true,
  });
  updateFogOfWar(sim);
  for (let i = 0; i < 3; i++) {
    spawnScoutSoldier(sim, i);
  }
  updateFogOfWar(sim);
  if (initDet) {
    sim.deterministicMode = true;
    sim.rngState = initDet.rngState;
  }

  return sim;
  } finally {
    _detSim = prevDet;
  }
}

export function addTempVision(
  sim: SiegeSimulation,
  wx: number,
  wy: number,
  radius: number,
  ttl = 3.5,
  teamId?: number,
): void {
  for (let i = 0; i < sim.tempVisionZones.length; i++) {
    const z = sim.tempVisionZones[i];
    if (z.teamId === teamId && (z.wx - wx) ** 2 + (z.wy - wy) ** 2 <= 35 * 35) {
      z.radius = Math.max(z.radius, radius);
      z.ttl = Math.max(z.ttl, ttl);
      return;
    }
  }
  if (sim.tempVisionZones.length < 40) {
    sim.tempVisionZones.push({ wx, wy, radius, ttl, ...(teamId !== undefined ? { teamId } : {}) });
  }
}

export function sampleFogAt(sim: SiegeSimulation, wx: number, wy: number): number {
  const fs = sim.fogSize;
  const gx = Math.max(0, Math.min(fs - 1, Math.floor((wx / sim.landscape.worldSize) * fs)));
  const gy = Math.max(0, Math.min(fs - 1, Math.floor((wy / sim.landscape.worldSize) * fs)));
  return sim.fogBytes[gy * fs + gx];
}

export function sampleTeamFogAt(sim: SiegeSimulation, teamId: number, wx: number, wy: number): number {
  const buf = sim.fogBytesByTeam?.[teamId] ?? sim.fogBytes;
  const fs = sim.fogSize;
  const gx = Math.max(0, Math.min(fs - 1, Math.floor((wx / sim.landscape.worldSize) * fs)));
  const gy = Math.max(0, Math.min(fs - 1, Math.floor((wy / sim.landscape.worldSize) * fs)));
  return buf[gy * fs + gx];
}

const _fogRevealedScratch = new Set<number>();

function updateFogGridForTeam(
  sim: SiegeSimulation,
  fog: Uint8Array,
  teamId: number,
  livingSoldiers?: Soldier[],
): void {
  const fs = sim.fogSize;
  const ws = sim.landscape.worldSize;
  const cellW = ws / fs;

  // Decay currently-visible (255) to explored (140); keep unexplored (0) dark
  for (let i = 0; i < fog.length; i++) {
    if (fog[i] > 140) fog[i] = 140;
  }

  const reveal = (wx: number, wy: number, radius: number) => {
    const cx = Math.floor((wx / ws) * fs);
    const cy = Math.floor((wy / ws) * fs);
    const rCells = Math.ceil(radius / cellW);
    const r2 = radius * radius;
    const x0 = Math.max(0, cx - rCells);
    const x1 = Math.min(fs - 1, cx + rCells);
    const y0 = Math.max(0, cy - rCells);
    const y1 = Math.min(fs - 1, cy + rCells);
    for (let gy = y0; gy <= y1; gy++) {
      const py = (gy + 0.5) * cellW - wy;
      const rem = r2 - py * py;
      if (rem < 0) continue;
      const half = Math.sqrt(rem);
      const gxMin = Math.max(x0, Math.ceil((wx - half) / cellW - 0.5));
      const gxMax = Math.min(x1, Math.floor((wx + half) / cellW - 0.5));
      const row = gy * fs;
      for (let gx = gxMin; gx <= gxMax; gx++) {
        fog[row + gx] = 255;
      }
    }
  };

  const revealed = _fogRevealedScratch;
  revealed.clear();
  const revealOnce = (wx: number, wy: number, radius: number) => {
    const cellKey = Math.floor(wx / cellW) + Math.floor(wy / cellW) * fs;
    const key = cellKey * 256 + radius;
    if (revealed.has(key)) return;
    revealed.add(key);
    reveal(wx, wy, radius);
  };

  for (const f of sim.factions) {
    if (f.teamId === teamId) {
      revealOnce(f.town.centerX, f.town.centerY, 185);
    }
  }
  for (let i = 0; i < sim.structures.length; i++) {
    const st = sim.structures[i];
    if (!st.ownerSide || getFaction(sim, st.ownerSide).teamId !== teamId || st.breached || st.hp <= 0) continue;
    const rad = st.type === 'palace' ? 190 : st.type === 'watchtower' ? 175 : 135;
    revealOnce(st.x, st.y, rad);
  }
  const fogSoldiers = livingSoldiers ?? sim.soldiers;
  for (let i = 0; i < fogSoldiers.length; i++) {
    const s = fogSoldiers[i];
    if (!s.alive || getFaction(sim, s.side).teamId !== teamId) continue;
    const rad = s.isScout ? 145 : s.animState === 'attack' ? 155 : 105;
    revealOnce(s.wx, s.wy, rad);
  }
  for (let i = 0; i < sim.tempVisionZones.length; i++) {
    const z = sim.tempVisionZones[i];
    if (z.teamId !== undefined && z.teamId !== teamId) continue;
    revealOnce(z.wx, z.wy, z.radius);
  }
}

function updateFogOfWar(sim: SiegeSimulation, livingSoldiers?: Soldier[]): void {
  const fs = sim.fogSize;
  const fog = sim.fogBytes;
  if (sim.sandboxMode) {
    if (fog[0] !== 255 || fog[fog.length - 1] !== 255) {
      fog.fill(255);
      sim.fogDirty = true;
    }
    return;
  }

  const viewerTeamId = sim.localViewerSide ? getFaction(sim, sim.localViewerSide).teamId : sim.playerTeamId;
  if (sim.multiplayerPvp) {
    if (!sim.fogBytesByTeam) sim.fogBytesByTeam = {};
    for (const f of sim.factions) {
      if (!sim.fogBytesByTeam[f.teamId]) {
        sim.fogBytesByTeam[f.teamId] = new Uint8Array(fs * fs);
      }
    }
    for (const tidStr of Object.keys(sim.fogBytesByTeam)) {
      const tid = Number(tidStr);
      updateFogGridForTeam(sim, sim.fogBytesByTeam[tid], tid, livingSoldiers);
    }
    const viewerBuf = sim.fogBytesByTeam[viewerTeamId];
    if (viewerBuf) {
      fog.set(viewerBuf);
    }
  } else {
    updateFogGridForTeam(sim, fog, viewerTeamId, livingSoldiers);
  }
  sim.fogDirty = true;
}

function pickScoutTarget(sim: SiegeSimulation, s: Soldier): { x: number; y: number } {
  const fs = sim.fogSize;
  const ws = sim.landscape.worldSize;
  const sTeam = getFaction(sim, s.side).teamId;
  const fog = sim.fogBytesByTeam?.[sTeam] ?? sim.fogBytes;

  // Pick a random unscouted (0) cell across the map; if all scouted, pick a random patrol point
  const unscouted: number[] = [];
  for (let gy = 6; gy < fs - 6; gy += 2) {
    const row = gy * fs;
    for (let gx = 6; gx < fs - 6; gx += 2) {
      if (fog[row + gx] === 0) {
        unscouted.push(row + gx);
      }
    }
  }
  if (unscouted.length > 0) {
    const pick = unscouted[Math.floor(detRandom() * unscouted.length)];
    const gx = pick % fs;
    const gy = Math.floor(pick / fs);
    return {
      x: ((gx + 0.5) / fs) * ws,
      y: ((gy + 0.5) / fs) * ws,
    };
  }
  return {
    x: 90 + detRandom() * (ws - 180),
    y: 90 + detRandom() * (ws - 180),
  };
}

function spawnScoutSoldier(sim: SiegeSimulation, scoutIndex: number): void {
  const bar = findNearestMedicResupplyBarracks(sim, 'attacker', sim.playerTown.centerX, sim.playerTown.centerY);
  const def = UNIT_DEFINITIONS.archer;
  const angleOffsets = [-18, 0, 18];
  const wx = Math.max(45, Math.min(sim.landscape.worldSize - 45, bar.x + 18));
  const wy = Math.max(45, Math.min(sim.landscape.worldSize - 45, bar.y + angleOffsets[scoutIndex % 3]));
  const scout: Soldier = {
    id: sim.nextSoldierId++,
    squadId: 'player_scouts',
    side: 'attacker',
    unitType: 'archer',
    wx,
    wy,
    vx: 0,
    vy: 0,
    hp: def.stats.hp,
    maxHp: def.stats.hp,
    cooldown: 0,
    arrowsLeft: def.stats.ammo ?? 24,
    offsetX: 0,
    offsetY: 0,
    scatterJitterX: 0,
    scatterJitterY: 0,
    angle: 0,
    animState: 'rest',
    alive: true,
    deathTime: 0,
    animSeed: scoutIndex * 31,
    isScout: true,
    scoutIndex,
  };
  const target = pickScoutTarget(sim, scout);
  scout.scoutTargetX = target.x;
  scout.scoutTargetY = target.y;
  sim.soldiers.push(scout);
}

/**
 * Gold upkeep per living soldier per second — same rate for the player and
 * the AI. At 0.05/s, 100 soldiers cost 5 gold/s and 200 cost 10/s, against
 * ~12 gold/s gross income at full population (intact economy). Note each
 * soldier also costs 1 civilian when recruited, so a big army shrinks the
 * civilian base that earns the income: net hits zero around ~150 soldiers
 * at full pop, which is the intended standing-army ceiling.
 */
export const UPKEEP_GOLD_PER_SOLDIER = 0.05 / 3;

export const CITY_BUILD_RADIUS = 260;
export const CITY_BUILD_CAP = 6;

export interface CityBuildOption {
  type: CityBuildType;
  labelId: string;
  labelEn: string;
  effectId: string;
  effectEn: string;
  baseGold: number;
  baseGrain: number;
  scaleStep: number;
  maxHp: number;
  buildDuration: number;
}

export const CITY_BUILD_CATALOG: CityBuildOption[] = [
  {
    type: 'house',
    labelId: 'Rumah',
    labelEn: 'House',
    effectId: '+48 Pop',
    effectEn: '+48 Pop',
    baseGold: 260,
    baseGrain: 160,
    scaleStep: 0.35,
    maxHp: 900,
    buildDuration: 10,
  },
  {
    type: 'rice_paddy',
    labelId: 'Sawah',
    labelEn: 'Paddy',
    effectId: '+Goods',
    effectEn: '+Goods',
    baseGold: 300,
    baseGrain: 120,
    scaleStep: 0.40,
    maxHp: 650,
    buildDuration: 12,
  },
  {
    type: 'market',
    labelId: 'Pasar',
    labelEn: 'Market',
    effectId: '+Gold',
    effectEn: '+Gold',
    baseGold: 360,
    baseGrain: 260,
    scaleStep: 0.45,
    maxHp: 900,
    buildDuration: 14,
  },
];

export function getCityBuildSpec(type: CityBuildType): CityBuildOption {
  return CITY_BUILD_CATALOG.find((c) => c.type === type) ?? CITY_BUILD_CATALOG[0];
}

export function getExtraCityBuildCount(
  sim: SiegeSimulation,
  side: FactionSide,
  type: CityBuildType,
): number {
  let count = 0;
  for (let i = 0; i < sim.structures.length; i++) {
    const st = sim.structures[i];
    if (st.ownerSide !== side || st.type !== type || !st.isExtraBuilt) continue;
    if (st.breached || st.hp <= 0) continue;
    count++;
  }
  return count;
}

export function getCityBuildCost(
  sim: SiegeSimulation,
  side: FactionSide,
  type: CityBuildType,
): { gold: number; grain: number; count: number; atCap: boolean } {
  const spec = getCityBuildSpec(type);
  const count = getExtraCityBuildCount(sim, side, type);
  const mult = Math.pow(1 + spec.scaleStep, count);
  return {
    gold: Math.round((spec.baseGold * mult) / 10) * 10,
    grain: Math.round((spec.baseGrain * mult) / 10) * 10,
    count,
    atCap: count >= CITY_BUILD_CAP,
  };
}

function getCityPlacementFootprint(type: CityBuildType, angle = 0): { hx: number; hy: number } {
  let hx = 12;
  let hy = 10;
  if (type === 'rice_paddy') {
    hx = 18;
    hy = 18;
  } else if (type === 'market') {
    hx = 13;
    hy = 11;
  }
  // 90° rotations swap the rectangular footprint.
  if (Math.abs(Math.round(angle)) % 2 === 1) return { hx: hy, hy: hx };
  return { hx, hy };
}

function isCitySpotWaterOrForest(
  landscape: ContinuousLandscape,
  wx: number,
  wy: number,
  hx: number,
  hy: number,
): 'water' | 'forest' | null {
  const hs = landscape.heightSize;
  const ws = landscape.worldSize;
  const masks = landscape.terrainMasks;
  const samples = [
    [wx, wy],
    [wx - hx, wy - hy],
    [wx + hx, wy - hy],
    [wx - hx, wy + hy],
    [wx + hx, wy + hy],
  ];
  for (let i = 0; i < samples.length; i++) {
    const sx = samples[i][0];
    const sy = samples[i][1];
    const mx = Math.max(0, Math.min(hs - 1, Math.floor((sx / ws) * hs)));
    const my = Math.max(0, Math.min(hs - 1, Math.floor((sy / ws) * hs)));
    const idx = (my * hs + mx) * 4;
    if (masks[idx] > 55 || masks[idx + 2] > 110) return 'water';
    if (isDeepWaterAt(landscape, sx, sy)) return 'water';
  }
  for (let zi = 0; zi < landscape.forestZones.length; zi++) {
    if (pointInPolygon(wx, wy, landscape.forestZones[zi])) return 'forest';
  }
  return null;
}

export function canPlaceCityStructure(
  sim: SiegeSimulation,
  side: FactionSide,
  type: CityBuildType,
  wx: number,
  wy: number,
  angle = 0,
): {
  ok: boolean;
  reason?: 'sandbox' | 'eliminated' | 'cap' | 'bounds' | 'radius' | 'water' | 'forest' | 'overlap';
} {
  if (sim.sandboxMode) return { ok: false, reason: 'sandbox' };
  const faction = getFaction(sim, side);
  if (!faction || faction.eliminated) return { ok: false, reason: 'eliminated' };
  if (getExtraCityBuildCount(sim, side, type) >= CITY_BUILD_CAP) return { ok: false, reason: 'cap' };

  const ws = sim.landscape.worldSize;
  const margin = 60;
  if (wx < margin || wy < margin || wx > ws - margin || wy > ws - margin) {
    return { ok: false, reason: 'bounds' };
  }
  const dxTown = wx - faction.town.centerX;
  const dyTown = wy - faction.town.centerY;
  if (dxTown * dxTown + dyTown * dyTown > CITY_BUILD_RADIUS * CITY_BUILD_RADIUS) {
    return { ok: false, reason: 'radius' };
  }

  const fp = getCityPlacementFootprint(type, angle);
  const blocked = isCitySpotWaterOrForest(sim.landscape, wx, wy, fp.hx, fp.hy);
  if (blocked) return { ok: false, reason: blocked };

  const pad = 6;
  for (let i = 0; i < sim.structures.length; i++) {
    const st = sim.structures[i];
    if (st.type === 'none' || st.type === 'moat') continue;
    if (st.breached || st.hp <= 0) continue;
    const ext = getStructureHalfExtents(st);
    const sx = ext ? ext.hx : st.type === 'rice_paddy' ? 18 : 14;
    const sy = ext ? ext.hy : st.type === 'rice_paddy' ? 18 : 14;
    if (Math.abs(wx - st.x) < fp.hx + sx + pad && Math.abs(wy - st.y) < fp.hy + sy + pad) {
      return { ok: false, reason: 'overlap' };
    }
  }
  return { ok: true };
}

export function placeCityStructure(
  sim: SiegeSimulation,
  side: FactionSide,
  type: CityBuildType,
  wx: number,
  wy: number,
  angle = 0,
): { ok: boolean; structure?: PlacedStructure; reason?: string } {
  const ang = (((Math.round(angle) % 4) + 4) % 4) as PlacedStructure['angle'];
  const valid = canPlaceCityStructure(sim, side, type, wx, wy, ang);
  if (!valid.ok) return { ok: false, reason: valid.reason };

  const faction = getFaction(sim, side);
  const econ = faction.economy;
  const cost = getCityBuildCost(sim, side, type);
  if (econ.gold < cost.gold || econ.grain < cost.grain) {
    return { ok: false, reason: 'funds' };
  }

  const spec = getCityBuildSpec(type);
  econ.gold = Math.max(0, econ.gold - cost.gold);
  econ.grain = Math.max(0, econ.grain - cost.grain);

  const st: PlacedStructure = {
    id: `city_${side}_${type}_${Math.floor(sim.timeAccumulator * 10)}_${sim.structures.length}`,
    type,
    x: wx,
    y: wy,
    angle: ang,
    hp: Math.round(spec.maxHp * 0.2),
    maxHp: spec.maxHp,
    baseMaxHp: spec.maxHp,
    breached: false,
    ownerSide: side,
    isRepairing: false,
    repairBlockedByEnemy: false,
    isUnderConstruction: true,
    buildProgress: 0,
    buildDuration: spec.buildDuration,
    isExtraBuilt: true,
  };
  // Bangunan baru dibangun mid-battle: terapkan multiplier HP tema langsung,
  // agar konsisten dengan struktur lain (applyThemeStructureHp hanya jalan saat tema berubah).
  {
    const mult = structureHpMultFor(sim, side);
    if (mult !== 1) {
      st.maxHp = Math.round(st.baseMaxHp! * mult);
      st.hp = Math.round(st.maxHp * 0.2);
    }
  }
  sim.structures.push(st);

  if (type !== 'rice_paddy') {
    const teamBySide: Record<string, number> = {};
    for (const f of sim.factions) teamBySide[f.side] = f.teamId;
    sim.obstacleGrid = buildObstacleGrid(
      sim.structures,
      sim.landscape.worldSize,
      sim.landscape.forestZones,
      teamBySide,
      sim.landscape,
    );
    for (let k = 0; k < sim.soldiers.length; k++) {
      const s = sim.soldiers[k];
      if (!s.alive) continue;
      if (Math.abs(s.wx - st.x) < 34 && Math.abs(s.wy - st.y) < 34) {
        // Ryan 24 Des: jangan usir prajurit yang masih keluar dari bangunan produksi.
        if (s.buildingExit) continue;
        const pushed = resolveObstacleCollision(sim.obstacleGrid, s.wx, s.wy, 2.2, s.side);
        s.wx = pushed.x;
        s.wy = pushed.y;
      }
    }
    rebuildNavGrid(sim.navGrid, sim.obstacleGrid);
    sim.navVersion += 1;
  }

  if (sim.particles.length < 620) {
    for (let k = 0; k < 8; k++) {
      const ang = (k / 8) * Math.PI * 2;
      sim.particles.push({
        wx: st.x + Math.cos(ang) * 10,
        wy: st.y + Math.sin(ang) * 8,
        wz: 2 + detRandom() * 6,
        vx: Math.cos(ang) * 10,
        vy: Math.sin(ang) * 8,
        vz: 8 + detRandom() * 6,
        life: 0.75,
        maxLife: 0.75,
        r: 0.86,
        g: 0.76,
        b: 0.56,
        a: 0.65,
        size: 1.4,
        spriteKind: 'smoke',
      });
    }
  }

  if (faction.isPlayer) {
    pushBattleLog(
      sim,
      `Membangun ${spec.labelId} (${spec.buildDuration} dtk · -${cost.gold}$ -${cost.grain}Gd).`,
      'info',
    );
    soundFX.playClick();
  } else {
    pushBattleLog(sim, `${faction.name} membangun ${spec.labelId} baru.`, 'info');
  }

  return { ok: true, structure: st };
}

function stepAICityBuilder(sim: SiegeSimulation, aiFaction: FactionRuntimeState) {
  if (sim.sandboxMode || aiFaction.eliminated) return;
  const side = aiFaction.side;
  const econ = aiFaction.economy;

  // Limit to 1 active construction at a time so AI stays disciplined
  for (let i = 0; i < sim.structures.length; i++) {
    const st = sim.structures[i];
    if (st.ownerSide === side && st.isUnderConstruction && !st.breached && st.hp > 0) return;
  }

  // Skip building if town is under heavy siege (3+ enemies within 280u)
  const town = aiFaction.town;
  let nearbyHostiles = 0;
  for (let i = 0; i < sim.soldiers.length; i++) {
    const s = sim.soldiers[i];
    if (!s.alive || !isHostile(sim, s.side, side)) continue;
    const dx = s.wx - town.centerX;
    const dy = s.wy - town.centerY;
    if (dx * dx + dy * dy < 280 * 280) {
      nearbyHostiles++;
      if (nearbyHostiles >= 3) return;
    }
  }

  const RESERVE_GOLD = 205;
  const RESERVE_GRAIN = 120;
  const canAfford = (type: CityBuildType) => {
    const cost = getCityBuildCost(sim, side, type);
    return !cost.atCap && econ.gold >= cost.gold + RESERVE_GOLD && econ.grain >= cost.grain + RESERVE_GRAIN;
  };

  let pick: CityBuildType | null = null;
  if (econ.popCap > 0 && econ.totalPop >= econ.popCap * 0.85 && canAfford('house')) {
    pick = 'house';
  } else if ((econ.incomeGrain < econ.incomeGoldGross * 0.72 || econ.grain < 220) && canAfford('rice_paddy')) {
    pick = 'rice_paddy';
  } else if (econ.civilianPop >= 180 && canAfford('market')) {
    pick = 'market';
  }
  if (!pick) return;

  const angleOffset = detRandom() * Math.PI * 2;
  const rings = [58, 88, 118, 148, 178, 208, 236];
  for (let ri = 0; ri < rings.length; ri++) {
    const r = rings[ri];
    const steps = 12;
    for (let si = 0; si < steps; si++) {
      const ang = angleOffset + (si / steps) * Math.PI * 2;
      const wx = town.centerX + Math.cos(ang) * r;
      const wy = town.centerY + Math.sin(ang) * r;
      if (canPlaceCityStructure(sim, side, pick, wx, wy).ok) {
        placeCityStructure(sim, side, pick, wx, wy);
        return;
      }
    }
  }
}

function refreshEconomyRates(sim: SiegeSimulation) {
  const aiMult = sim.difficulty === 'legendary' ? 1.30 : sim.difficulty === 'hard' ? 1.15 : 1.0;

  for (const f of sim.factions) {
    const side = f.side;
    const econ = f.economy;
    const mult = f.isPlayer ? 1.0 : aiMult;
    let palaceCount = 0;
    let houseCount = 0;
    let marketCount = 0;
    let granaryCount = 0;
    let paddyCount = 0;
    let hasBarracks = false;
    let hasForge = false;
    let ecoTotal = 0;
    let ecoFunctional = 0;

    for (const st of sim.structures) {
      if (st.ownerSide !== side) continue;
      if (st.isUnderConstruction) continue;
      const isEco =
        st.type === 'palace' ||
        st.type === 'house' ||
        st.type === 'market' ||
        st.type === 'granary' ||
        st.type === 'rice_paddy' ||
        st.type === 'barracks' ||
        st.type === 'forge';
      if (!isEco) continue;
      ecoTotal++;
      if (st.breached || st.hp <= 0) continue;
      ecoFunctional++;
      if (st.type === 'palace') palaceCount++;
      else if (st.type === 'house') houseCount++;
      else if (st.type === 'market') marketCount++;
      else if (st.type === 'granary') granaryCount++;
      else if (st.type === 'rice_paddy') paddyCount++;
      else if (st.type === 'barracks' && st.hp >= st.maxHp * 0.55) hasBarracks = true;
      else if (st.type === 'forge' && st.hp >= st.maxHp * 0.55) hasForge = true;
    }

    const aliveSide = f.aliveCount;
    const queuedPop = sim.productionQueue
      .filter((q) => q.side === side)
      .reduce((acc, q) => acc + q.popCost, 0);

    const militaryPop = aliveSide + queuedPop;
    const popCap = palaceCount * 110 + houseCount * 48;
    const civ = Math.max(0, Math.floor(econ.civilianPop));
    const totalPop = civ + militaryPop;

    const town = f.town;
    let underSiege = false;
    for (let i = 0; i < sim.soldiers.length; i++) {
      const s = sim.soldiers[i];
      if (!s.alive || !isHostile(sim, s.side, side)) continue;
      const dx = s.wx - town.centerX;
      const dy = s.wy - town.centerY;
      if (dx * dx + dy * dy < 340 * 340) {
        underSiege = true;
        break;
      }
    }

    const positiveGrowth =
      econ.grain > 1 && totalPop < popCap
        ? (palaceCount * 0.22 + paddyCount * 0.34 + granaryCount * 0.45) * mult
        : 0;

    const economyLost = ecoTotal > 0 ? 1 - ecoFunctional / ecoTotal : 0;
    const pressure = Math.min(1, economyLost * 1.1 + (underSiege ? 0.3 : 0));
    const bleed =
      economyLost > 0.02 || underSiege
        ? (0.06 + economyLost * 0.5 + (underSiege ? 0.22 : 0)) * mult
        : 0;
    const rawGrowth = positiveGrowth * Math.max(0, 1 - pressure) - bleed;

    // Income retuned ~1/8 of the old rates: at full pop (398 civ, intact
    // classic economy) gross is ~12 gold/s and ~10.7 goods/s instead of
    // ~97/~87, so one Tameng (205$) takes ~17-27s of income mid/late game
    // instead of ~2s, and the 9999 cap takes ~14 min of pure saving.
    const goldPerCiv = 0.009 + marketCount * 0.006 + palaceCount * 0.003;
    const grainPerCiv = 0.007 + paddyCount * 0.003 + granaryCount * 0.0035;
    const incomeGold = (0.15 + civ * goldPerCiv) * mult;
    const incomeGrain = (0.1 + civ * grainPerCiv) * mult;

    econ.militaryPop = militaryPop;
    econ.totalPop = totalPop;
    econ.popCap = popCap;
    econ.popGrowthRate = Number(rawGrowth.toFixed(2));
    // Soldier upkeep is deducted here: incomeGold is the NET figure the HUD
    // shows, so a big army visibly shrinks it. Upkeep counts LIVING soldiers
    // only (aliveCount) — troops still in training cost nothing yet.
    const upkeepGold = aliveSide * UPKEEP_GOLD_PER_SOLDIER;
    econ.upkeepGold = Number(upkeepGold.toFixed(1));
    econ.incomeGoldGross = Number(incomeGold.toFixed(1));
    econ.incomeGold = Number((incomeGold - upkeepGold).toFixed(1));
    econ.incomeGrain = Number(incomeGrain.toFixed(1));
    if (sim.sandboxMode) {
      // Balance Lab has no structures — keep the garrison flags forced on so
      // elimination-by-economy can never trigger from the periodic refresh.
      econ.hasBarracks = true;
      econ.hasForge = true;
    } else {
      econ.hasBarracks = hasBarracks;
      econ.hasForge = hasForge;
    }
  }
}

/** Nearest same-side, same-type squad with MORE living soldiers (within 600u). */
function findMergePartner(
  sim: SiegeSimulation,
  seeker: Squad,
  living: number,
  livingBySquad: Map<string, number>,
): Squad | null {
  let best: Squad | null = null;
  let bestD2 = 600 * 600;
  for (const q of sim.squads) {
    if (q.id === seeker.id || q.side !== seeker.side || q.unitType !== seeker.unitType) continue;
    if (q.isScoutSquad || q.aiMode === 'retreat_recover' || q.aiMode === 'deploy_gather') continue;
    const qAlive = livingBySquad.get(q.id) ?? 0;
    if (qAlive <= living) continue; // only merge UP into a bigger squad (no mutual chase)
    const d2 = (q.centerX - seeker.centerX) ** 2 + (q.centerY - seeker.centerY) ** 2;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = q;
    }
  }
  return best;
}

/** Send a depleted squad back to its own rally point to regroup (merge fallback). */
function fallbackSquadToRally(sim: SiegeSimulation, sq: Squad, living: number): void {
  // Ryan 23 Des: JANGAN overwrite role ke 'rally' — role asli (attack/defend)
  // dibutuhkan otak pasca-rally untuk menentukan mode pulih. Dulu role selalu
  // jadi 'rally' + AI tidak punya tombol "Serang" di bendera seperti pemain,
  // sehingga skuad AI yang habis parkir SELAMANYA di rumah dan tekanan serangan
  // AI meluruh seiring waktu.
  sq.aiMode = 'rally_gather';
  sq.stance = 'hold';
  sq.manualHold = false;
  sq.waveStaging = false; // Ryan 23 Des: jangan bawa flag staging saat pulang — bisa nyangkut selamanya.
  sq.attackTargetSquadId = undefined;
  sq.attackTargetStructId = undefined;
  sq.autoRetreatRally = true;
  sq.manualRetreat = false;
  const slot = getSquadRegroupPoint(sim, sq);
  sq.guardX = slot.x;
  sq.guardY = slot.y;
  sq.targetX = slot.x;
  sq.targetY = slot.y;
  pushBattleLog(sim, `${sq.name} tinggal ${living}/${sq.initialCount} — mundur ke titik kumpul untuk regroup!`, 'info');
}

/** Fold a depleted squad's living soldiers into the partner squad (no cap — total may exceed 24). */
function mergeSquadInto(sim: SiegeSimulation, seeker: Squad, partner: Squad): number {
  let moved = 0;
  for (const s of sim.soldiers) {
    if (!s.alive || s.squadId !== seeker.id) continue;
    s.squadId = partner.id;
    // Spread absorbed soldiers around the partner formation (golden-angle ring).
    const ang = (moved * 2.39996) % (Math.PI * 2);
    const rad = 8 + (moved % 4) * 4;
    s.offsetX = Math.cos(ang) * rad;
    s.offsetY = Math.sin(ang) * rad * 0.8;
    moved++;
  }
  if (moved === 0) return 0;
  const wasSelected = seeker.selected;
  sim.squads = sim.squads.filter((q) => q.id !== seeker.id);
  if (wasSelected) partner.selected = true;
  pushBattleLog(sim, `${seeker.name} bergabung dengan ${partner.name} (${moved} prajurit)!`, 'victory');
  soundFX.playDrum();
  return moved;
}

function computeRallySlot(
  sim: SiegeSimulation,
  unitType: UnitTypeId,
  seq: number,
  side: FactionSide = 'attacker',
): { x: number; y: number } {
  const rp = side === 'attacker' ? sim.playerRallyPoint : getFaction(sim, side).rallyPoint;
  const rx = rp.x;
  const ry = rp.y;
  const targetTown = findNearestEnemyTown(sim, side, rx, ry);
  const dx = targetTown.centerX - rx;
  const dy = targetTown.centerY - ry;
  const len = Math.max(1, Math.hypot(dx, dy));
  const ux = dx / len;
  const uy = dy / len;
  // Perpendicular vector for lateral spread
  const px = -uy;
  const py = ux;

  // Priority depth toward enemy:
  // 1. Cavalry / Mini EV in front (+32)
  // 2. Melee infantry & assault siege in vanguard (+10)
  // 3. Ranged / Laser Riflemen yield behind infantry (-24)
  // 4. Artillery / Trebuchet / Plasma Mortar far rear (-54)
  const cat = UNIT_DEFINITIONS[unitType].category;
  let forwardOffset = 10;
  if (cat === 'cavalry') forwardOffset = 32;
  else if (unitType === 'heavy_artillery') forwardOffset = -54;
  else if (cat === 'ranged') forwardOffset = -24;
  else if (cat === 'siege') forwardOffset = 6;

  const lateralSlot = ((seq % 5) - 2) * 24;
  const maxPos = sim.landscape.worldSize - 70;
  const rawX = Math.max(70, Math.min(maxPos, rx + ux * forwardOffset + px * lateralSlot));
  const rawY = Math.max(70, Math.min(maxPos, ry + uy * forwardOffset + py * lateralSlot));
  return resolveObstacleCollision(sim.obstacleGrid, rawX, rawY, 12, 'attacker');
}

/** Rally/regroup point ("tempat kumpul") used when a squad retreats or falls back. */
function getSquadRegroupPoint(sim: SiegeSimulation, sq: Squad): { x: number; y: number } {
  if (sq.side === 'attacker') {
    return computeRallySlot(sim, sq.unitType, Math.max(0, sim.squads.indexOf(sq)), sq.side);
  }
  const rp = getFaction(sim, sq.side).rallyPoint;
  const maxPos = sim.landscape.worldSize - 70;
  return resolveObstacleCollision(
    sim.obstacleGrid,
    Math.max(70, Math.min(maxPos, rp.x)),
    Math.max(70, Math.min(maxPos, rp.y)),
    12,
    sq.side,
  );
}

export function setPlayerRallyPoint(sim: SiegeSimulation, wx: number, wy: number, side: FactionSide = 'attacker') {
  const maxPos = sim.landscape.worldSize - 70;
  const clamped = {
    x: Math.max(70, Math.min(maxPos, wx)),
    y: Math.max(70, Math.min(maxPos, wy)),
  };
  if (side === 'attacker') {
    sim.playerRallyPoint = clamped;
  } else {
    const f = getFaction(sim, side);
    f.rallyPoint = clamped;
  }
  // Re-route any squads currently OTW to the rally flag — including ones the
  // stuck monitor parked as rally_ready at the nearest point of an unreachable
  // flag (rallyUnreachable): moving the flag must move them too. Squads
  // genuinely ready AT the flag are left alone.
  for (let i = 0; i < sim.squads.length; i++) {
    const sq = sim.squads[i];
    if (
      sq.side === side &&
      (sq.aiMode === 'rally_gather' || (sq.aiMode === 'rally_ready' && sq.rallyUnreachable))
    ) {
      const slot = computeRallySlot(sim, sq.unitType, i, side);
      sq.guardX = slot.x;
      sq.guardY = slot.y;
      sq.targetX = slot.x;
      sq.targetY = slot.y;
      if (sq.aiMode === 'rally_ready') {
        sq.aiMode = 'rally_gather';
        sq.manualHold = false;
      }
      sq.rallyUnreachable = false;
      sq.stuckCount = 0;
      sq.stuckRecoveries = 0;
    }
  }
  pushBattleLog(
    sim,
    `Bendera Titik Kumpul dipasang di (${Math.round(sim.playerRallyPoint.x)}, ${Math.round(sim.playerRallyPoint.y)}).`,
    'info',
  );
  soundFX.playDrum();
}

export function launchRallyWave(sim: SiegeSimulation, side: FactionSide = 'attacker'): number {
  const rp = side === 'attacker' ? sim.playerRallyPoint : getFaction(sim, side).rallyPoint;
  const rx = rp.x;
  const ry = rp.y;
  let launched = 0;
  for (const sq of sim.squads) {
    if (sq.side !== side) continue;
    // Gather squads still OTW are skipped by the readiness check below — except
    // one whose center already reached the flag (<=60u), which launches even
    // if a straggler is still on the way.
    const nearFlag = Math.hypot(sq.centerX - rx, sq.centerY - ry) <= 155;
    const isReadyAtFlag =
      sq.aiMode === 'rally_ready' ||
      (nearFlag && (sq.stance === 'hold' || sq.manualHold)) ||
      // Gather squad whose center already reached the flag: launch it even if
      // a straggler is still on the way — otherwise the Serang button can say
      // "Belum ada..." forever while the squad visibly waits at the flag.
      (sq.aiMode === 'rally_gather' && Math.hypot(sq.centerX - rx, sq.centerY - ry) <= 60);
    if (!isReadyAtFlag) continue;

    sq.role = 'attack';
    sq.aiMode = 'advance';
    sq.stance = 'attack';
    sq.manualHold = false;
    sq.orderMoveTimer = 0;
    sq.attackTargetSquadId = undefined;
    sq.attackTargetStructId = undefined;
    pickAutonomousAttackTarget(sim, sq);
    launched++;
  }
  if (launched > 0) {
    soundFX.playHorn();
    soundFX.playBattleShout('charge', 1.1);
    pushBattleLog(
      sim,
      `Bendera Kumpul diaktifkan! ${launched} skuadron yang sudah siap maju menyerang!`,
      'victory',
    );
  }
  return launched;
}

export function commandSelectedSquads(
  sim: SiegeSimulation,
  side: FactionSide,
  wx: number,
  wy: number,
): number {
  const selected = sim.squads.filter((s) => s.side === side && s.selected);
  if (selected.length === 0) return 0;

  const ownTown = getFaction(sim, side).town;
  const insideOwnBase =
    wx >= ownTown.minX - 28 &&
    wx <= ownTown.maxX + 28 &&
    wy >= ownTown.minY - 28 &&
    wy <= ownTown.maxY + 28;

  const maxCoord = sim.landscape.worldSize - 65;
  const clampedX = Math.max(65, Math.min(maxCoord, wx));
  const clampedY = Math.max(65, Math.min(maxCoord, wy));

  // Recenter each squad's formation on its actual living troops and measure its
  // real formation footprint. When multiple squads are bunched at the rally flag
  // (or after combat), centers can sit far from where the soldiers actually are;
  // starting a march without recentering made troops run backwards to stale
  // slots and jam against each other.
  const squadMeta = selected.map((sq) => {
    let sx = 0;
    let sy = 0;
    let sox = 0;
    let soy = 0;
    let n = 0;
    let hw = 6;
    let hh = 6;
    for (let i = 0; i < sim.soldiers.length; i++) {
      const s = sim.soldiers[i];
      if (!s.alive || s.squadId !== sq.id) continue;
      sx += s.wx;
      sy += s.wy;
      sox += s.offsetX;
      soy += s.offsetY;
      hw = Math.max(hw, Math.abs(s.offsetX));
      hh = Math.max(hh, Math.abs(s.offsetY));
      n++;
    }
    if (n > 0) {
      sq.centerX = Math.max(65, Math.min(maxCoord, sx / n - sox / n));
      sq.centerY = Math.max(65, Math.min(maxCoord, sy / n - soy / n));
    }
    sq.waypoints = undefined;
    sq.pathTargetX = undefined;
    sq.pathTargetY = undefined;
    sq.autoRetreatRally = false;
    sq.manualRetreat = false;
    const def = UNIT_DEFINITIONS[sq.unitType];
    const rad = Math.max(def.category === 'siege' ? 4.2 : 1.8, unitSpacingFor(sim, sq.unitType) * 0.3);
    // Radius needed around a building so EVERY formation slot clears it at rest.
    const clearance = Math.max(hw, hh) + rad + 6;
    return { sq, hw, hh, clearance };
  });

  // Arrange multi-squad destinations in a non-overlapping tactical grid sized to
  // each squad's formation footprint (fixed 28–32u spacing let wide formations —
  // artillery/cavalry/loose ranks — overlap permanently and jostle forever).
  const cols = Math.max(1, Math.ceil(Math.sqrt(selected.length)));
  const rows = Math.ceil(selected.length / cols);
  const maxW = Math.max(...squadMeta.map((m) => m.hw * 2));
  const maxH = Math.max(...squadMeta.map((m) => m.hh * 2));
  const spacingX = Math.max(28, maxW + 16);
  const spacingY = Math.max(28, maxH + 16);
  const blockW = (cols - 1) * spacingX;
  const blockH = (rows - 1) * spacingY;
  const limitMax = sim.landscape.worldSize - 65;
  const centerX = Math.max(65 + blockW / 2, Math.min(limitMax - blockW / 2, clampedX));
  const centerY = Math.max(65 + blockH / 2, Math.min(limitMax - blockH / 2, clampedY));

  squadMeta.forEach(({ sq, clearance }, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const ox = (col - (cols - 1) / 2) * spacingX;
    const oy = (row - (rows - 1) / 2) * spacingY;
    const tx = Math.max(65, Math.min(maxCoord, centerX + ox));
    const ty = Math.max(65, Math.min(maxCoord, centerY + oy));
    const clearDst = shiftCenterClearOfBuildings(sim.obstacleGrid, tx, ty, clearance, side, centerX, centerY);
    const resolved = resolveObstacleCollision(sim.obstacleGrid, clearDst.x, clearDst.y, 8, side);
    sq.targetX = Math.max(65, Math.min(maxCoord, resolved.x));
    sq.targetY = Math.max(65, Math.min(maxCoord, resolved.y));
    sq.stance = insideOwnBase ? 'hold' : 'attack';
    sq.manualHold = false;
    if (!insideOwnBase) sq.aiMode = 'advance';
    sq.orderMoveTimer = 3.2;
    sq.attackTargetSquadId = undefined;
    sq.attackTargetStructId = undefined;
  });

  if (side === 'attacker') {
    sim.orderPings.push({
      wx: clampedX,
      wy: clampedY,
      life: 0.65,
      maxLife: 0.65,
      isAttack: !insideOwnBase,
    });
    soundFX.playDrum();
    if (!insideOwnBase) {
      soundFX.playBattleShout('charge', 0.9);
    }
  }
  return selected.length;
}

export function recruitSkirmishSquad(
  sim: SiegeSimulation,
  side: FactionSide,
  unitType: UnitTypeId,
  role: SquadRole = 'attack',
): { ok: boolean; reason?: string } {
  const catalog = getSideRecruitCatalog(sim, side, 'id');
  const opt = catalog.find((c) => c.unitType === unitType);
  if (!opt) return { ok: false, reason: 'Unit tidak dikenal.' };

  const faction = getFaction(sim, side);
  const econ = faction.economy;
  const aliveSide = faction.aliveCount;
  const queuedSoldiers = sim.productionQueue
    .filter((q) => q.side === side)
    .reduce((acc, q) => acc + (catalog.find((o) => o.unitType === q.unitType)?.count ?? 0), 0);

  if (side === 'attacker') {
    // No hard cap on how many squads/groups the player can field — recruitment is
    // limited by TOTAL soldiers per side (MAX_SOLDIERS_PER_SIDE) and by the
    // civilian population quota (civilianPop) below.
  }
  if (aliveSide + queuedSoldiers + opt.count > MAX_SOLDIERS_PER_SIDE) {
    return { ok: false, reason: 'Kapasitas pasukan maksimum tercapai.' };
  }
  if (opt.requires === 'barracks' && !econ.hasBarracks) {
    return {
      ok: false,
      reason: 'Barak rusak/mogok! Amankan sekitar & perbaiki Barak terlebih dahulu.',
    };
  }
  if (opt.requires === 'forge' && !econ.hasForge) {
    return {
      ok: false,
      reason: 'Bengkel Senjata rusak/mogok! Perbaiki Bengkel Senjata terlebih dahulu.',
    };
  }
  if (Math.floor(econ.civilianPop) < opt.popCost) {
    return {
      ok: false,
      reason: `Penduduk sipil kurang! Butuh ${opt.popCost} warga (tersedia ${Math.floor(econ.civilianPop)}).`,
    };
  }
  if (econ.gold < opt.goldCost || econ.grain < opt.grainCost) {
    return { ok: false, reason: 'Uang atau Goods belum cukup.' };
  }

  econ.gold -= opt.goldCost;
  econ.grain -= opt.grainCost;
  econ.civilianPop = Math.max(0, econ.civilianPop - opt.popCost);
  refreshEconomyRates(sim);

  const itemId = `prod_${sim.nextSquadSeq++}`;
  sim.productionQueue.push({
    id: itemId,
    side,
    unitType,
    role,
    popCost: opt.popCost,
    requires: opt.requires,
    totalTime: opt.trainTime,
    remainingTime: opt.trainTime,
    pausedByDamage: false,
  });

  if (side === 'attacker') {
    const roleTag = role === 'defend' ? 'Bertahan' : role === 'rally' ? 'Kumpul' : 'Serang';
    pushBattleLog(
      sim,
      `Melatih ${opt.shortLabel} [${roleTag}] (${opt.trainTime.toFixed(0)}d · -${opt.popCost} warga).`,
      'info',
    );
    soundFX.playClick();
  }
  return { ok: true };
}

export function cancelProductionQueueItem(sim: SiegeSimulation, itemId: string): boolean {
  const idx = sim.productionQueue.findIndex((q) => q.id === itemId && q.side === 'attacker');
  if (idx === -1) return false;
  const item = sim.productionQueue[idx];
  const opt = getSideRecruitCatalog(sim, item.side, 'id').find((o) => o.unitType === item.unitType);
  if (opt) {
    sim.playerEconomy.gold += opt.goldCost;
    sim.playerEconomy.grain += opt.grainCost;
  }
  sim.playerEconomy.civilianPop += item.popCost;
  sim.productionQueue.splice(idx, 1);
  refreshEconomyRates(sim);
  // Ryan 24 Des: batal di tengah spawn bertahap — skuad sebagian langsung
  // dilepas memakai prajurit yang sudah keluar (jangan parkir selamanya).
  if (item.squadId) {
    releaseDeployingSquad(sim, item);
  }
  pushBattleLog(
    sim,
    `Produksi ${opt?.shortLabel ?? item.unitType} dibatalkan (emas, pangan & ${item.popCost} warga kembali).`,
    'info',
  );
  soundFX.playClick();
  return true;
}

export function activateTacticalBuff(
  sim: SiegeSimulation,
  kind: 'fire' | 'speed' | 'defense',
) {
  const duration = 12;
  if (kind === 'fire') {
    sim.activeBuffs.attackerFireBoostUntil = sim.timeAccumulator + duration;
    pushBattleLog(sim, 'Buff Taktis: Panah Api & Serbuan Api aktif (+45% daya hancur 12d)!', 'victory');
  } else if (kind === 'speed') {
    sim.activeBuffs.attackerSpeedBoostUntil = sim.timeAccumulator + duration;
    pushBattleLog(sim, 'Buff Taktis: Genderang Serbu aktif (+35% serangan & kecepatan 12d)!', 'victory');
  } else {
    sim.activeBuffs.attackerDefenseBoostUntil = sim.timeAccumulator + duration;
    pushBattleLog(sim, 'Buff Taktis: Tembok Perisai aktif (-30% kerusakan masuk 12d)!', 'victory');
  }
  soundFX.playHorn();
  soundFX.playBattleShout('charge', 1.0);
}

/**
 * Ryan 24 Des: titik produksi — prajurit MUNCUL DI TENGAH bangunan
 * (barak/bengkel/komando), berjalan keluar lewat "pintu" (tepi bangunan arah
 * staging), lalu berkumpul di sekitar titik keluar sebelum skuad dilepas.
 */
function computeProductionExit(
  sim: SiegeSimulation,
  side: FactionSide,
  requires: 'barracks' | 'forge',
): ProductionExitSpot {
  const producerCandidates = sim.structures.filter(
    (st) =>
      st.ownerSide === side &&
      st.type === requires &&
      !st.breached &&
      st.hp >= st.maxHp * 0.55,
  );
  const town = getFaction(sim, side).town;
  const otherTown = findNearestEnemyTown(sim, side, town.centerX, town.centerY);
  const isWestSide = town.centerX <= otherTown.centerX;
  producerCandidates.sort((a, b) => (isWestSide ? b.x - a.x : a.x - b.x));
  const producer = producerCandidates[0];
  const maxPos = sim.landscape.worldSize - 70;
  const rawSpawnX = producer
    ? producer.x + (isWestSide ? 36 : -36)
    : isWestSide
      ? town.maxX + 64
      : town.minX - 64;
  const rawSpawnY = producer
    ? producer.y + 20 + (detRandom() - 0.5) * 16
    : town.centerY + (detRandom() - 0.5) * 36;
  const safeSpawn = resolveObstacleCollision(
    sim.obstacleGrid,
    Math.max(70, Math.min(maxPos, rawSpawnX)),
    Math.max(70, Math.min(maxPos, rawSpawnY)),
    14,
    side,
  );
  const clearSpawn = shiftCenterClearOfBuildings(
    sim.obstacleGrid,
    safeSpawn.x,
    safeSpawn.y,
    14,
    side,
    town.centerX,
    town.centerY,
  );
  const exitX = Math.max(70, Math.min(maxPos, clearSpawn.x));
  const exitY = Math.max(70, Math.min(maxPos, clearSpawn.y));

  // Ada gedung produksi: prajurit muncul di TENGAH bangunan, lalu berjalan ke
  // pintu = titik tepi luar AABB gedung yang menghadap arah staging.
  if (producer) {
    const col = getStructureColliderAt(sim, producer);
    if (col) {
      const dirX = exitX - col.cx;
      const dirY = exitY - col.cy;
      const len = Math.max(0.001, Math.hypot(dirX, dirY));
      const ux = dirX / len;
      const uy = dirY / len;
      const tx = Math.abs(ux) > 1e-6 ? (col.hx + 3) / Math.abs(ux) : Infinity;
      const ty = Math.abs(uy) > 1e-6 ? (col.hy + 3) / Math.abs(uy) : Infinity;
      const edge = Math.min(tx, ty);
      return {
        spawnX: col.cx,
        spawnY: col.cy,
        doorX: col.cx + ux * edge,
        doorY: col.cy + uy * edge,
        cx: col.cx,
        cy: col.cy,
        hx: col.hx,
        hy: col.hy,
        exitX,
        exitY,
      };
    }
  }
  // Tanpa gedung/kolider: muncul langsung di titik keluar (perilaku lama).
  return { spawnX: exitX, spawnY: exitY, doorX: exitX, doorY: exitY, cx: exitX, cy: exitY, hx: 0, hy: 0, exitX, exitY };
}

/** Cari collider obstacle untuk sebuah struktur (daftar AABB bangunan per-cell). */
function getStructureColliderAt(sim: SiegeSimulation, st: PlacedStructure): StructureCollider | null {
  const grid = sim.obstacleGrid;
  const gx = Math.floor(st.x / grid.cellSize);
  const gy = Math.floor(st.y / grid.cellSize);
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = Math.max(0, Math.min(grid.cols - 1, gx + dx));
      const cy = Math.max(0, Math.min(grid.cols - 1, gy + dy));
      const list = grid.cells[cy * grid.cols + cx];
      if (!list) continue;
      for (let i = 0; i < list.length; i++) {
        if (list[i].st === st) return list[i];
      }
    }
  }
  return null;
}

/**
 * Ryan 24 Des: mulai skuad produksi — dipanggil saat prajurit PERTAMA keluar.
 * Skuad lahir dalam mode `deploy_gather`: diam di titik keluar sampai seluruh
 * anggota keluar (1 prajurit tiap totalTime/count detik), lalu dilepas oleh
 * releaseDeployingSquad sesuai mode aktif (attack/defend/rally).
 */
function beginDeployingSquad(sim: SiegeSimulation, item: ProductionQueueItem): void {
  const opt = getSideRecruitCatalog(sim, item.side, 'id').find((o) => o.unitType === item.unitType);
  if (!opt) return;
  const spot = computeProductionExit(sim, item.side, item.requires);
  item.exitSpot = spot;
  const seq = sim.nextSquadSeq++;
  const fState = getFaction(sim, item.side);
  const squad = spawnSquadInternal(sim, {
    id: `${item.side === 'attacker' ? 'pr' : item.side}_${seq}`,
    name: opt.shortLabel,
    side: item.side,
    color: fState.color,
    unitType: item.unitType,
    wx: spot.exitX,
    wy: spot.exitY,
    formation: opt.defaultFormation,
    stance: 'hold',
    role: item.role,
    count: opt.count,
    soldiersToSpawn: 0, // prajurit ditambahkan bertahap via addSquadSoldier
  });
  squad.aiMode = 'deploy_gather';
  squad.stance = 'hold';
  squad.targetX = spot.exitX;
  squad.targetY = spot.exitY;
  item.squadId = squad.id;
  item.spawnedCount = 0;
  // Prajurit pertama keluar sekarang — muncul di tengah bangunan produksi.
  addSquadSoldier(sim, squad, 0, opt.count, spot);
  item.spawnedCount = 1;
}

/**
 * Ryan 24 Des: keluarkan prajurit berikutnya bila progress produksi sudah cukup.
 * Misal 5 dtk / 20 unit → interval 0.25 dtk: tiap 0.25 dtk 1 prajurit muncul di
 * TENGAH barak/bengkel, berjalan keluar lewat pintu, lalu mengisi formasi di
 * sekitar titik keluar.
 */
function pumpDeployingSoldiers(sim: SiegeSimulation, item: ProductionQueueItem): void {
  const opt = getSideRecruitCatalog(sim, item.side, 'id').find((o) => o.unitType === item.unitType);
  if (!opt || !item.exitSpot) return;
  const squad = item.squadId ? sim.squads.find((q) => q.id === item.squadId) : undefined;
  if (!squad) return;
  const elapsed = Math.max(0, item.totalTime - Math.max(0, item.remainingTime));
  const interval = Math.max(0.05, item.totalTime / Math.max(1, opt.count));
  const shouldOut = Math.min(opt.count, 1 + Math.floor(elapsed / interval));
  let spawned = item.spawnedCount ?? 1;
  while (spawned < shouldOut) {
    addSquadSoldier(sim, squad, spawned, opt.count, item.exitSpot);
    spawned++;
  }
  item.spawnedCount = spawned;
}

/**
 * Ryan 24 Des: seluruh anggota sudah keluar — skuad bergerak BERSAMA sesuai
 * mode aktif produksi (attack → maju, defend → jaga benteng, rally → ke bendera).
 */
function releaseDeployingSquad(sim: SiegeSimulation, item: ProductionQueueItem): void {
  const squad = item.squadId ? sim.squads.find((q) => q.id === item.squadId) : undefined;
  if (!squad) return;
  const side = item.side;
  const opt = getSideRecruitCatalog(sim, side, 'id').find((o) => o.unitType === item.unitType);
  const squadIdx = sim.squads.indexOf(squad);

  if (item.role === 'defend') {
    squad.role = 'defend';
    squad.aiMode = 'defend_base';
    squad.stance = 'hold';
    const guardPost = getFortressGuardPost(sim, side, squadIdx);
    squad.guardX = guardPost.x;
    squad.guardY = guardPost.y;
    squad.targetX = guardPost.x;
    squad.targetY = guardPost.y;
    if (side === 'attacker') {
      pushBattleLog(
        sim,
        `${opt?.shortLabel ?? squad.name} (${squad.traitLabel}) lengkap & siap menjaga benteng!`,
        'info',
      );
      soundFX.playDrum();
    }
  } else if (item.role === 'rally' && side === 'attacker') {
    const slot = computeRallySlot(sim, item.unitType, squadIdx, item.side);
    squad.role = 'rally';
    squad.aiMode = 'rally_gather';
    squad.stance = 'hold';
    squad.guardX = slot.x;
    squad.guardY = slot.y;
    squad.targetX = slot.x;
    squad.targetY = slot.y;
    pushBattleLog(
      sim,
      `${opt?.shortLabel ?? squad.name} (${squad.traitLabel}) lengkap — menuju Bendera Titik Kumpul!`,
      'info',
    );
    soundFX.playDrum();
  } else {
    squad.role = 'attack';
    squad.aiMode = 'advance';
    squad.stance = 'attack';
    squad.attackTargetSquadId = undefined;
    squad.attackTargetStructId = undefined;
    pickAutonomousAttackTarget(sim, squad);
    if (side === 'attacker') {
      pushBattleLog(
        sim,
        `${opt?.shortLabel ?? squad.name} (${squad.traitLabel}) lengkap — maju menyerang musuh!`,
        'info',
      );
      soundFX.playDrum();
    }
  }

  // Pre-compute gate-first route waypoints supaya skuad yang baru lengkap selalu
  // menampilkan jalur & keluar dari gerbang dengan bersih (same as old finalize).
  if (Math.hypot(squad.targetX - squad.centerX, squad.targetY - squad.centerY) > 18) {
    squad.waypoints = findGateFirstNavPath(
      sim,
      side,
      squad.centerX,
      squad.centerY,
      squad.targetX,
      squad.targetY,
    );
    squad.pathTargetX = squad.targetX;
    squad.pathTargetY = squad.targetY;
    squad.pathNavVersion = sim.navVersion;
  }
}

export function setPlayerAutoAttack(sim: SiegeSimulation, enabled: boolean, silent = false) {
  sim.autoAttackRecruits = enabled;
  if (enabled) {
    const livingBySquad = new Map<string, number>();
    for (let i = 0; i < sim.soldiers.length; i++) {
      const s = sim.soldiers[i];
      if (s.alive) livingBySquad.set(s.squadId, (livingBySquad.get(s.squadId) ?? 0) + 1);
    }
    for (const sq of sim.squads) {
      if (sq.side !== 'attacker') continue;
      if ((livingBySquad.get(sq.id) ?? 0) <= 0) continue;
      sq.manualHold = false;
      if (sq.stance !== 'retreat') {
        sq.stance = 'attack';
        sq.orderMoveTimer = 0;
        if (!sq.attackTargetSquadId && !sq.attackTargetStructId) {
          pickAutonomousAttackTarget(sim, sq, livingBySquad);
        }
      }
    }
  }
  if (!silent) {
    pushBattleLog(
      sim,
      enabled
        ? 'Auto Serang AKTIF — seluruh pasukan & rekrutan baru otomatis mencari musuh!'
        : 'Auto Serang NONAKTIF — pasukan baru menunggu di Titik Kumpul.',
      'info',
    );
  }
}

function findNearestMedicResupplyBarracks(
  sim: SiegeSimulation,
  side: FactionSide,
  x: number,
  y: number,
): { x: number; y: number } {
  const ownTown = getFaction(sim, side).town;
  let bestX = ownTown.centerX;
  let bestY = ownTown.centerY;
  let bestScore = Infinity;
  for (let i = 0; i < sim.structures.length; i++) {
    const st = sim.structures[i];
    if (st.ownerSide !== side || st.breached || st.hp <= 0) continue;
    if (st.type !== 'barracks' && st.type !== 'camp' && st.type !== 'palace') continue;
    const weight = st.type === 'barracks' ? 1.0 : 2.5;
    const d2 = ((st.x - x) ** 2 + (st.y - y) ** 2) * weight;
    if (d2 < bestScore) {
      bestScore = d2;
      bestX = st.x;
      bestY = st.y;
    }
  }
  return { x: bestX, y: bestY };
}

function pickMedicSupportTarget(
  sim: SiegeSimulation,
  sq: Squad,
  livingCounts?: Map<string, number>,
): void {
  const maxCoord = sim.landscape.worldSize - 65;
  const ownTown = getFaction(sim, sq.side).town;
  const aliveBySquad = livingCounts ?? new Map<string, number>();
  const woundedBySquad = new Map<string, number>();
  let medicAlive = 0;
  let medicWithSupply = 0;

  _livingSoldierByIdScratch.clear();
  for (let i = 0; i < sim.soldiers.length; i++) {
    const s = sim.soldiers[i];
    if (!s.alive) continue;
    _livingSoldierByIdScratch.set(s.id, s);
    if (!livingCounts) {
      aliveBySquad.set(s.squadId, (aliveBySquad.get(s.squadId) ?? 0) + 1);
    }
    if (s.squadId === sq.id) {
      medicAlive++;
      if ((s.arrowsLeft ?? 0) > 0) medicWithSupply++;
    }
    if (
      s.side === sq.side &&
      s.hp < s.maxHp * 0.99 &&
      !(UNIT_DEFINITIONS[s.unitType].category === 'siege' && s.unitType !== 'field_medic')
    ) {
      woundedBySquad.set(s.squadId, (woundedBySquad.get(s.squadId) ?? 0) + 1);
    }
  }

  // If all living medics in this squad are out of medical supply, return to barracks to resupply
  if (medicAlive > 0 && medicWithSupply === 0) {
    const bar = findNearestMedicResupplyBarracks(sim, sq.side, sq.centerX, sq.centerY);
    sq.attackTargetSquadId = undefined;
    sq.attackTargetStructId = undefined;
    sq.targetX = Math.max(65, Math.min(maxCoord, bar.x));
    sq.targetY = Math.max(65, Math.min(maxCoord, bar.y));
    return;
  }

  const candidates: Array<{ ally: Squad; dist: number; wounded: number }> = [];
  for (const ally of sim.squads) {
    if (ally.isScoutSquad || ally.side !== sq.side || ally.id === sq.id || ally.unitType === 'field_medic') continue;
    if ((aliveBySquad.get(ally.id) ?? 0) <= 0) continue;
    const dist = Math.hypot(ally.centerX - sq.centerX, ally.centerY - sq.centerY);
    candidates.push({
      ally,
      dist,
      wounded: woundedBySquad.get(ally.id) ?? 0,
    });
  }

  // Prioritize allied squads that actually have wounded soldiers, sorted by distance;
  // otherwise keep following current healthy squad or pick a random allied squad
  const needingHelp = candidates.filter((c) => c.wounded > 0).sort((a, b) => a.dist - b.dist);
  const existingFollow = sq.attackTargetSquadId
    ? candidates.find((c) => c.ally.id === sq.attackTargetSquadId)
    : undefined;
  const randomPick =
    candidates.length > 0 ? candidates[Math.floor(detRandom() * candidates.length)] : null;
  const chosen = needingHelp[0] ?? existingFollow ?? randomPick;

  if (chosen) {
    const targetAlly = chosen.ally;
    sq.attackTargetSquadId = targetAlly.id;
    sq.attackTargetStructId = undefined;
    // Stay close enough to heal (~20u for wounded squads, ~28u behind healthy squads)
    const standoff = chosen.wounded > 0 ? 20 : 28;
    const dirX = ownTown.centerX - targetAlly.centerX;
    const dirY = ownTown.centerY - targetAlly.centerY;
    const dist = Math.hypot(dirX, dirY) || 1;
    sq.targetX = Math.max(65, Math.min(maxCoord, targetAlly.centerX + (dirX / dist) * standoff));
    sq.targetY = Math.max(65, Math.min(maxCoord, targetAlly.centerY + (dirY / dist) * standoff));
    return;
  }

  sq.attackTargetSquadId = undefined;
  sq.attackTargetStructId = undefined;
  sq.targetX = Math.max(65, Math.min(maxCoord, ownTown.centerX));
  sq.targetY = Math.max(65, Math.min(maxCoord, ownTown.centerY));
}

function autonomousStandoffFor(sim: SiegeSimulation, sq: Squad): number {
  const def = UNIT_DEFINITIONS[sq.unitType];
  const range = effectiveRangeFor(sim, sq.unitType);
  if (sq.unitType === 'heavy_artillery') {
    // Heavy artillery has a 95u minimum range: hold just outside it so it can
    // actually fire at squads too (Balance Lab has no structures to bombard).
    // In small Balance Lab arenas (400x400), cap standoff so siege engines don't
    // back straight into the map border away from enemies.
    if (sim.sandboxMode && sim.landscape.worldSize <= 500) {
      return Math.min(72, range * 0.65);
    }
    return Math.min(Math.max(96, range * 0.9), Math.max(96, range - 4));
  }
  if (def.category === 'siege') return Math.min(range * 0.78, 88);
  if (def.category === 'ranged') {
    // If all living soldiers in this ranged squad are out of ammo, charge into
    // melee instead of holding forever at firing standoff (prevents deadlock/freeze).
    let hasAmmo = false;
    for (let i = 0; i < sim.soldiers.length; i++) {
      const s = sim.soldiers[i];
      if (s.alive && s.squadId === sq.id && (s.arrowsLeft ?? 0) > 0) {
        hasAmmo = true;
        break;
      }
    }
    if (!hasAmmo) return 6;
    return Math.min(range * 0.65, 82);
  }
  return 6;
}

/** Ryan 25 Des: dorong sebuah titik keluar dari sebuah persegi (batas kota
 * musuh) sepanjang sinar dari pusat target melewati titik itu. Dipakai HA
 * supaya titik approach tidak pernah jatuh di dalam ring tembok saat skuad
 * masih di luar. Mengembalikan titik keluar + 4u, atau null kalau sinarnya
 * tidak keluar dari persegi dalam jarak dekat (titik terlalu dalam — jangan
 * teleport skuad ke seberang kota). */
function pushPointOutsideRect(
  px: number,
  py: number,
  cx: number,
  cy: number,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
): { x: number; y: number } | null {
  const dx = px - cx;
  const dy = py - cy;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  let tMin = -Infinity;
  let tMax = Infinity;
  if (Math.abs(ux) < 1e-9) {
    if (cx < minX || cx > maxX) return null;
  } else {
    let t1 = (minX - cx) / ux;
    let t2 = (maxX - cx) / ux;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
  }
  if (Math.abs(uy) < 1e-9) {
    if (cy < minY || cy > maxY) return null;
  } else {
    let t1 = (minY - cy) / uy;
    let t2 = (maxY - cy) / uy;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
  }
  if (tMax < 0 || tMin > tMax) return null;
  // Titik approach ada di t=len dari pusat target; keluar persegi harus dekat
  // (maks 60u di depannya) — kalau jauh, titiknya terlalu dalam.
  if (tMax - len > 60) return null;
  const t = tMax + 4;
  return { x: cx + ux * t, y: cy + uy * t };
}

function pickAutonomousAttackTarget(
  sim: SiegeSimulation,
  sq: Squad,
  livingCounts?: Map<string, number>,
): void {
  // Ryan 23 Des: skuad yang ditahan koordinator gelombang selalu mengarah ke
  // titik stagingnya (sq.targetX/Y sudah dipasang stepAIAttackWaves) sampai
  // gelombang dilepas — jangan timpa target dengan target otonom.
  if (sq.waveStaging) {
    sq.attackTargetSquadId = undefined;
    sq.attackTargetStructId = undefined;
    return;
  }
  const maxCoord = sim.landscape.worldSize - 65;
  const def = UNIT_DEFINITIONS[sq.unitType];
  const enemyTown = findNearestEnemyTown(sim, sq.side, sq.centerX, sq.centerY);

  // Build living count map if not supplied
  const aliveBySquad = livingCounts ?? new Map<string, number>();
  if (!livingCounts) {
    for (let i = 0; i < sim.soldiers.length; i++) {
      const s = sim.soldiers[i];
      if (s.alive) aliveBySquad.set(s.squadId, (aliveBySquad.get(s.squadId) ?? 0) + 1);
    }
  }

  // Count how many other allied squads are already targeting each enemy squad so squads fan out naturally
  const crowdByTarget = new Map<string, number>();
  for (const ally of sim.squads) {
    if (ally.side === sq.side && ally.id !== sq.id && ally.attackTargetSquadId) {
      crowdByTarget.set(
        ally.attackTargetSquadId,
        (crowdByTarget.get(ally.attackTargetSquadId) ?? 0) + 1,
      );
    }
  }

  // Field Medic: seek nearest allied squad needing healing (sorted by distance)
  if (sq.unitType === 'field_medic') {
    pickMedicSupportTarget(sim, sq, aliveBySquad);
    return;
  }

  // Siege units focus on nearest intact enemy structure (gates, towers, barracks, forge, walls, palace)
  if (def.category === 'siege') {
    let structTarget = findNearestEnemyStructureTarget(sim.structures, sq.centerX, sq.centerY, sq.side, (a, b) => isHostile(sim, a, b));
    if (sq.unitType === 'heavy_artillery' && structTarget) {
      // Ryan 25 Des: HA menyerang bangunan TERDEKAT dan TIDAK PERNAH masuk
      // benteng musuh. Kalau bangunan terdekat itu bangunan dalam (istana,
      // barak, rumah) padahal tembok/gerbang musuh masih utuh, HA harus
      // menghantam tembok/gerbang terdekat dulu — titik approach 110u dari
      // bangunan dalam bisa jatuh DI DALAM ring tembok, sehingga skuad
      // memathfind lewat gerbang/bobolan masuk ke benteng ("asal maju terus").
      const isOuterStructure = (t: StructureType): boolean =>
        t === 'wall_h' || t === 'wall_v' || t === 'wall_corner' || t === 'gatehouse' || t === 'palisade';
      if (!isOuterStructure(structTarget.st.type)) {
        const outerTarget = findNearestEnemyStructureTarget(
          sim.structures,
          sq.centerX,
          sq.centerY,
          sq.side,
          (a, b) => isHostile(sim, a, b),
          isOuterStructure,
        );
        if (outerTarget) structTarget = outerTarget;
      }
    }
    if (structTarget) {
      const st = structTarget.st;
      const ext = getStructureHalfExtents(st);
      const sx = st.x + (ext?.ox ?? 0);
      const sy = st.y + (ext?.oy ?? 0);
      sq.attackTargetSquadId = undefined;
      sq.attackTargetStructId = st.id;
      const dirX = sq.centerX - sx;
      const dirY = sq.centerY - sy;
      const dist = Math.hypot(dirX, dirY) || 1;
      if (sq.unitType === 'heavy_artillery') {
        // Ryan 22 Des: HA TIDAK PERNAH masuk benteng musuh — mengepung dari luar saja.
        // Standoff 110u (≥ min range laras 95u + margin) dari struktur utuh TERDEKAT;
        // zona hold [100..215] = window tembak bangunan. Karena target selalu struktur
        // terdekat, begitu tembok luar jebol HA bergeser ke cincin berikutnya DARI LUAR
        // (titik approach selalu di sisi sq → tidak pernah memathfind lewat gerbang).
        // Dulu: standoff 84u (effectiveRangeFor ter-ciput 88) → menempel tembok &
        // kondisi hold kosong (95..79) → HA merangsek masuk lewat gerbang jebolan.
        const standoff = 110;
        if (dist >= 100 && dist <= 215) {
          sq.targetX = sq.centerX;
          sq.targetY = sq.centerY;
        } else {
          let approachX = sx + (dirX / dist) * standoff;
          let approachY = sy + (dirY / dist) * standoff;
          // Ryan 25 Des: pengaman kedua — titik approach HA tidak boleh jatuh
          // di dalam batas kota musuh saat skuad masih di luar: dorong keluar
          // sepanjang garis tembak sampai di luar batas (+12u), supaya HA
          // selalu menembak dari luar ring tembok, bukan merangsek masuk.
          const boundMargin = 12;
          const bMinX = enemyTown.minX - boundMargin;
          const bMinY = enemyTown.minY - boundMargin;
          const bMaxX = enemyTown.maxX + boundMargin;
          const bMaxY = enemyTown.maxY + boundMargin;
          const squadOutside =
            sq.centerX < bMinX || sq.centerX > bMaxX || sq.centerY < bMinY || sq.centerY > bMaxY;
          const pointInside =
            approachX > bMinX && approachX < bMaxX && approachY > bMinY && approachY < bMaxY;
          if (squadOutside && pointInside) {
            const pushed = pushPointOutsideRect(approachX, approachY, sx, sy, bMinX, bMinY, bMaxX, bMaxY);
            if (pushed) {
              approachX = pushed.x;
              approachY = pushed.y;
            }
          }
          sq.targetX = Math.max(65, Math.min(maxCoord, approachX));
          sq.targetY = Math.max(65, Math.min(maxCoord, approachY));
        }
      } else {
        sq.targetX = Math.max(65, Math.min(maxCoord, sx + (dirX / dist) * 28));
        sq.targetY = Math.max(65, Math.min(maxCoord, sy + (dirY / dist) * 28));
      }
      return;
    }
  }

  // Combat squads (infantry, archers, cavalry): score nearest living enemy squads + exposed enemy military buildings
  let bestSquad: Squad | null = null;
  let bestSquadScore = Infinity;
  for (const enemy of sim.squads) {
    if (!isHostile(sim, enemy.side, sq.side)) continue;
    if ((aliveBySquad.get(enemy.id) ?? 0) <= 0) continue;
    const dist = Math.hypot(enemy.centerX - sq.centerX, enemy.centerY - sq.centerY);
    const alreadyTargeted = crowdByTarget.get(enemy.id) ?? 0;
    // Slight crowding penalty encourages multiple squads to pick distinct nearby enemy squads.
    // Keep it tiny in sandboxMode so armies engage the nearest enemy directly instead of crisscrossing.
    const score = dist + alreadyTargeted * (sim.sandboxMode ? 12 : 68);
    if (score < bestSquadScore) {
      bestSquadScore = score;
      bestSquad = enemy;
    }
  }

  // Also consider nearby exposed high-value enemy military buildings (barracks, forge, camp, watchtower)
  let bestStruct: PlacedStructure | null = null;
  let bestStructDist = Infinity;
  for (const st of sim.structures) {
    if (!st.ownerSide || !isHostile(sim, st.ownerSide, sq.side) || st.breached || st.hp <= 0 || st.isRepairing) continue;
    if (
      st.type !== 'barracks' &&
      st.type !== 'forge' &&
      st.type !== 'camp' &&
      st.type !== 'palace' &&
      st.type !== 'gatehouse' &&
      st.type !== 'watchtower'
    ) {
      continue;
    }
    const ext = getStructureHalfExtents(st);
    const sx = st.x + (ext?.ox ?? 0);
    const sy = st.y + (ext?.oy ?? 0);
    const d = Math.hypot(sx - sq.centerX, sy - sq.centerY);
    // Prefer military production buildings slightly over palace until troops are cleared
    const weighted = st.type === 'barracks' || st.type === 'forge' ? d * 0.92 : d;
    if (weighted < bestStructDist) {
      bestStructDist = weighted;
      bestStruct = st;
    }
  }

  // Choose nearest enemy squad unless an exposed enemy military building is substantially closer
  if (bestSquad && (!bestStruct || bestSquadScore <= bestStructDist + 110)) {
    let targetX = bestSquad.centerX;
    let targetY = bestSquad.centerY;
    // Scouts roam independently far apart, so their squad centroid can be an empty point.
    // Always aim at the actual nearest living scout soldier instead.
    if (bestSquad.isScoutSquad) {
      let bestSD = Infinity;
      for (let si = 0; si < sim.soldiers.length; si++) {
        const s = sim.soldiers[si];
        if (!s.alive || s.squadId !== bestSquad.id) continue;
        const sd = Math.hypot(s.wx - sq.centerX, s.wy - sq.centerY);
        if (sd < bestSD) {
          bestSD = sd;
          targetX = s.wx;
          targetY = s.wy;
        }
      }
    }
    sq.attackTargetSquadId = bestSquad.id;
    sq.attackTargetStructId = undefined;
    const dirX = sq.centerX - targetX;
    const dirY = sq.centerY - targetY;
    const dist = Math.hypot(dirX, dirY) || 1;
    // Ranged & siege hold at firing standoff; melee/cavalry charge directly into contact
    const standoff = autonomousStandoffFor(sim, sq);
    sq.targetX = Math.max(65, Math.min(maxCoord, targetX + (dirX / dist) * standoff));
    sq.targetY = Math.max(65, Math.min(maxCoord, targetY + (dirY / dist) * standoff));
    return;
  }

  if (bestStruct) {
    const ext = getStructureHalfExtents(bestStruct);
    const sx = bestStruct.x + (ext?.ox ?? 0);
    const sy = bestStruct.y + (ext?.oy ?? 0);
    sq.attackTargetSquadId = undefined;
    sq.attackTargetStructId = bestStruct.id;
    const dirX = sq.centerX - sx;
    const dirY = sq.centerY - sy;
    const dist = Math.hypot(dirX, dirY) || 1;
    const standoff = Math.max((ext?.hx ?? 16) + 10, 26);
    sq.targetX = Math.max(65, Math.min(maxCoord, sx + (dirX / dist) * standoff));
    sq.targetY = Math.max(65, Math.min(maxCoord, sy + (dirY / dist) * standoff));
    return;
  }

  // Fallback: march on enemy palace / town center
  sq.attackTargetSquadId = undefined;
  sq.attackTargetStructId = undefined;
  sq.targetX = Math.max(65, Math.min(maxCoord, enemyTown.centerX));
  sq.targetY = Math.max(65, Math.min(maxCoord, enemyTown.centerY));
}

export interface SquadConditionSnapshot {
  id: string;
  name: string;
  side: FactionSide;
  unitType: UnitTypeId;
  unitLabel: string;
  alive: number;
  initialCount: number;
  hpPct: number;
  morale: number;
  traitLabel: string;
  role: SquadRole;
  aiMode: SquadAiMode;
  stance: TacticalStance;
  manualHold: boolean;
  statusCode:
    | 'retreat_low_morale'
    | 'recovering_morale'
    | 'defend_guarding'
    | 'defend_intercept'
    | 'manual_hold'
    | 'fighting'
    | 'advancing';
  headline: string;
  explanation: string;
  targetSummary: string;
  canPromoteToAttack: boolean;
}

export function clearSquadSelection(sim: SiegeSimulation): void {
  for (const sq of sim.squads) {
    sq.selected = false;
  }
}

export function selectSquadAtWorld(
  sim: SiegeSimulation,
  wx: number,
  wy: number,
  maxDist = 20,
  side: FactionSide = 'attacker',
): Squad | null {
  const aliveBySq = new Map<string, number>();
  let bestPlayerSq: Squad | null = null;
  let bestPlayerD2 = maxDist * maxDist;
  let bestAnySq: Squad | null = null;
  let bestAnyD2 = maxDist * maxDist;

  _livingSoldierByIdScratch.clear();
  for (let i = 0; i < sim.soldiers.length; i++) {
    const s = sim.soldiers[i];
    if (!s.alive) continue;
    _livingSoldierByIdScratch.set(s.id, s);
    aliveBySq.set(s.squadId, (aliveBySq.get(s.squadId) ?? 0) + 1);
  }

  const sqById = new Map(sim.squads.map((q) => [q.id, q]));

  // Match individual soldiers first, plus squad banner/center anchor
  _livingSoldierByIdScratch.clear();
  for (let i = 0; i < sim.soldiers.length; i++) {
    const s = sim.soldiers[i];
    if (!s.alive) continue;
    _livingSoldierByIdScratch.set(s.id, s);
    const sq = sqById.get(s.squadId);
    if (!sq) continue;
    const d2 = (s.wx - wx) ** 2 + (s.wy - wy) ** 2;
    if (sq.side === side && d2 < bestPlayerD2) {
      bestPlayerD2 = d2;
      bestPlayerSq = sq;
    }
    if (d2 < bestAnyD2) {
      bestAnyD2 = d2;
      bestAnySq = sq;
    }
  }

  for (const sq of sim.squads) {
    if ((aliveBySq.get(sq.id) ?? 0) <= 0) continue;
    const d2 = (sq.centerX - wx) ** 2 + (sq.centerY - wy) ** 2;
    if (sq.side === side && d2 < bestPlayerD2) {
      bestPlayerD2 = d2;
      bestPlayerSq = sq;
    }
    if (d2 < bestAnyD2) {
      bestAnyD2 = d2;
      bestAnySq = sq;
    }
  }

  const hit = bestPlayerSq ?? bestAnySq;
  for (const sq of sim.squads) {
    sq.selected = Boolean(hit && sq.id === hit.id);
  }
  return hit;
}

export function promoteSquadToAttack(
  sim: SiegeSimulation,
  squadId: string,
  side: FactionSide = 'attacker',
): { ok: boolean; changed: boolean; squadName: string } {
  const sq = sim.squads.find((s) => s.id === squadId);
  if (!sq || sq.side !== side) {
    return { ok: false, changed: false, squadName: '' };
  }
  const alreadyAttacking =
    sq.role === 'attack' && sq.aiMode === 'advance' && sq.stance === 'attack' && !sq.manualHold;
  sq.role = 'attack';
  sq.aiMode = 'advance';
  sq.stance = 'attack';
  sq.manualHold = false;
  sq.orderMoveTimer = 0;
  // Rally morale slightly when ordered directly by commander so troops commit instead of breaking right back
  if (sq.morale < 58) sq.morale = 58;
  sq.attackTargetSquadId = undefined;
  sq.attackTargetStructId = undefined;
  sq.autoRetreatRally = false;
  sq.manualRetreat = false;
  pickAutonomousAttackTarget(sim, sq);

  if (!alreadyAttacking) {
    pushBattleLog(sim, `${sq.name} diperintahkan beralih ke mode MENYERANG!`, 'info');
    soundFX.playDrum();
    soundFX.playBattleShout('charge', 0.9);
  }
  return { ok: true, changed: !alreadyAttacking, squadName: sq.name };
}

export function setSquadCommandMode(
  sim: SiegeSimulation,
  squadId: string,
  mode: 'attack' | 'defend' | 'hold' | 'retreat' | 'rally',
  side: FactionSide = 'attacker',
): boolean {
  const sq = sim.squads.find((s) => s.id === squadId && s.side === side);
  if (!sq) return false;
  sq.orderMoveTimer = 0;
  sq.autoRetreatRally = false;
  sq.manualRetreat = false;
  if (mode === 'attack') {
    promoteSquadToAttack(sim, squadId, side);
    return true;
  }
  if (mode === 'defend') {
    sq.role = 'defend';
    sq.aiMode = 'defend_base';
    sq.stance = 'hold';
    sq.manualHold = false;
    sq.attackTargetSquadId = undefined;
    sq.attackTargetStructId = undefined;
    const guard = getFortressGuardPost(sim, sq.side, sq.id.charCodeAt(sq.id.length - 1));
    sq.guardX = guard.x;
    sq.guardY = guard.y;
    sq.targetX = guard.x;
    sq.targetY = guard.y;
    pushBattleLog(sim, `${sq.name} bertugas menjaga benteng.`, 'info');
    soundFX.playDrum();
    return true;
  }
  if (mode === 'hold') {
    sq.manualHold = true;
    sq.stance = 'hold';
    sq.attackTargetSquadId = undefined;
    sq.attackTargetStructId = undefined;
    sq.targetX = sq.centerX;
    sq.targetY = sq.centerY;
    pushBattleLog(sim, `${sq.name} menahan posisi di tempat.`, 'info');
    soundFX.playClick();
    return true;
  }
  if (mode === 'rally') {
    // Kumpul: the selected squad marches to the rally flag, same as recruit-rally.
    const slot = computeRallySlot(sim, sq.unitType, sim.squads.indexOf(sq), side);
    sq.role = 'rally';
    sq.aiMode = 'rally_gather';
    sq.stance = 'hold';
    sq.manualHold = false;
    sq.attackTargetSquadId = undefined;
    sq.attackTargetStructId = undefined;
    sq.guardX = slot.x;
    sq.guardY = slot.y;
    sq.targetX = slot.x;
    sq.targetY = slot.y;
    pushBattleLog(sim, `${sq.name} menuju Bendera Titik Kumpul!`, 'info');
    soundFX.playClick();
    return true;
  }
  // retreat
  sq.manualHold = false;
  sq.aiMode = 'retreat_recover';
  sq.stance = 'retreat';
  sq.manualRetreat = true;
  sq.attackTargetSquadId = undefined;
  sq.attackTargetStructId = undefined;
  const rally = getSquadRegroupPoint(sim, sq);
  sq.guardX = rally.x;
  sq.guardY = rally.y;
  sq.retreatX = rally.x;
  sq.retreatY = rally.y;
  sq.targetX = rally.x;
  sq.targetY = rally.y;
  pushBattleLog(sim, `${sq.name} diperintahkan mundur memulihkan diri di titik kumpul.`, 'info');
  soundFX.playClick();
  return true;
}

export interface ScreenCommandCamera {
  /** Kiri-atas viewport dalam ruang iso (camRef). */
  camX: number;
  camY: number;
  /** Zoom kamera (CSS px per unit iso). */
  zoom: number;
  /** Ukuran viewport dalam px (clientWidth/clientHeight canvas). */
  viewW: number;
  viewH: number;
}

/**
 * Ryan 24 Des: perintah mode massal untuk SEMUA skuad player yang TAMPAK di layar.
 * Dipakai shortcut Y/A/D dan tombol Serang/Bertahan/Kumpul di markas:
 * - 'rally'  : semua unit di layar jadi selected & mode KUMPUL ke titik yang dipasang.
 * - 'attack' : semua unit di layar jadi selected & mode SERANG.
 * - 'defend' : semua unit di layar jadi selected & mode BERTAHAN.
 * Mengembalikan jumlah skuad yang diperintah.
 */
export function commandScreenSquads(
  sim: SiegeSimulation,
  cam: ScreenCommandCamera,
  mode: 'attack' | 'defend' | 'rally',
  side: FactionSide = 'attacker',
): number {
  const margin = 56;
  const visibleIds = new Set<string>();
  for (let i = 0; i < sim.soldiers.length; i++) {
    const s = sim.soldiers[i];
    if (!s.alive || s.side !== side) continue;
    const iso = worldToIso25D(s.wx, s.wy, sampleHeightAt(sim.landscape, s.wx, s.wy));
    const sx = (iso.x - cam.camX) * cam.zoom;
    const sy = (iso.y - cam.camY) * cam.zoom;
    if (sx < -margin || sy < -margin || sx > cam.viewW + margin || sy > cam.viewH + margin) continue;
    visibleIds.add(s.squadId);
  }
  if (visibleIds.size === 0) return 0;

  let commanded = 0;
  for (let idx = 0; idx < sim.squads.length; idx++) {
    const sq = sim.squads[idx];
    if (sq.side !== side || !visibleIds.has(sq.id)) continue;
    // Skip skuad tanpa prajurit hidup (bangkai skuad tak perlu diperintah)
    let living = 0;
    for (let i = 0; i < sim.soldiers.length; i++) {
      const s = sim.soldiers[i];
      if (s.alive && s.squadId === sq.id) living++;
    }
    if (living <= 0) continue;

    sq.selected = true;
    sq.manualHold = false;
    sq.waveStaging = false;
    sq.orderMoveTimer = 0;
    sq.attackTargetSquadId = undefined;
    sq.attackTargetStructId = undefined;
    if (mode === 'attack') {
      sq.role = 'attack';
      sq.aiMode = 'advance';
      sq.stance = 'attack';
      if (sq.morale < 58) sq.morale = 58;
      pickAutonomousAttackTarget(sim, sq);
    } else if (mode === 'defend') {
      sq.role = 'defend';
      sq.aiMode = 'defend_base';
      sq.stance = 'hold';
      const guard = getFortressGuardPost(sim, sq.side, sq.id.charCodeAt(sq.id.length - 1));
      sq.guardX = guard.x;
      sq.guardY = guard.y;
      sq.targetX = guard.x;
      sq.targetY = guard.y;
    } else {
      const slot = computeRallySlot(sim, sq.unitType, idx, side);
      sq.role = 'rally';
      sq.aiMode = 'rally_gather';
      sq.stance = 'hold';
      sq.guardX = slot.x;
      sq.guardY = slot.y;
      sq.targetX = slot.x;
      sq.targetY = slot.y;
    }
    commanded++;
  }
  if (commanded <= 0) return 0;

  const modeTag = mode === 'attack' ? 'SERANG' : mode === 'defend' ? 'BERTAHAN' : 'KUMPUL';
  pushBattleLog(sim, `${commanded} skuadron di layar → mode ${modeTag}!`, 'info');
  if (mode === 'attack') {
    soundFX.playDrum();
    soundFX.playBattleShout('charge', 0.9);
  } else if (mode === 'defend') {
    soundFX.playDrum();
  } else {
    soundFX.playClick();
    soundFX.playDrum();
  }
  return commanded;
}

export function getSquadConditionSnapshot(
  sim: SiegeSimulation,
  squadId: string,
  lang: LanguageMode,
): SquadConditionSnapshot | null {
  const sq = sim.squads.find((s) => s.id === squadId);
  if (!sq) return null;

  let alive = 0;
  let totalHp = 0;
  let totalMaxHp = 0;
  let fightingCount = 0;
  for (let i = 0; i < sim.soldiers.length; i++) {
    const s = sim.soldiers[i];
    if (!s.alive || s.squadId !== sq.id) continue;
    alive++;
    totalHp += s.hp;
    totalMaxHp += s.maxHp;
    if (s.animState === 'attack') fightingCount++;
  }
  if (alive <= 0) return null;

  const hpPct = Math.round((totalHp / Math.max(1, totalMaxHp)) * 100);
  const morale = Math.round(sq.morale);
  const def = UNIT_DEFINITIONS[sq.unitType];
  const unitLabel = lang === 'en' ? def.name.en : def.name.id;
  const ownTown = sq.side === 'attacker' ? sim.playerTown : sim.enemyTown;
  const distToBase = Math.hypot(sq.centerX - ownTown.centerX, sq.centerY - ownTown.centerY);

  let targetSummary = lang === 'en' ? 'None' : 'Tidak ada';
  if (sq.aiMode === 'deploy_gather') {
    targetSummary = lang === 'en' ? 'Production Exit Point' : 'Titik Keluar Produksi';
  } else if (sq.attackTargetSquadId) {
    const tSq = sim.squads.find((q) => q.id === sq.attackTargetSquadId);
    targetSummary = tSq ? tSq.name : lang === 'en' ? 'Enemy Squad' : 'Regu Musuh';
  } else if (sq.attackTargetStructId) {
    const tSt = sim.structures.find((st) => st.id === sq.attackTargetStructId);
    targetSummary = tSt ? tSt.type.replace('_', ' ') : lang === 'en' ? 'Enemy Structure' : 'Struktur Musuh';
  } else if (sq.aiMode === 'defend_base') {
    targetSummary = lang === 'en' ? 'Fortress Guard Post' : 'Pos Jaga Benteng';
  } else if (sq.aiMode === 'retreat_recover') {
    targetSummary = lang === 'en' ? 'Fortress Rally Zone' : 'Area Pemulihan Benteng';
  } else if (sq.aiMode === 'rally_gather' || sq.aiMode === 'rally_ready') {
    targetSummary = lang === 'en' ? 'Rally Flag' : 'Bendera Kumpul';
  } else if (sq.aiMode === 'merge_seek') {
    const partner = sim.squads.find((q) => q.id === sq.mergeTargetSquadId);
    targetSummary = partner ? partner.name : lang === 'en' ? 'Same-type squad' : 'Skuad sejenis';
  }

  let statusCode: SquadConditionSnapshot['statusCode'] = 'advancing';
  let headline = '';
  let explanation = '';

  if (sq.aiMode === 'deploy_gather') {
    // Ryan 24 Des: skuad produksi masih mengeluarkan prajurit satu per satu.
    statusCode = 'advancing';
    headline =
      lang === 'en'
        ? `Deploying (${alive}/${sq.initialCount} out)`
        : `Keluar bertahap (${alive}/${sq.initialCount})`;
    explanation =
      lang === 'en'
        ? `Troops exit the barracks/forge one by one and gather at the exit. They will move together as one squad once complete.`
        : `Prajurit keluar dari barak/bengkel satu per satu lalu berkumpul di titik keluar. Setelah lengkap, skuad bergerak bersama sesuai mode aktif.`;
  } else if (sq.aiMode === 'rally_gather' || sq.aiMode === 'rally_ready') {
    statusCode = 'advancing';
    headline =
      sq.aiMode === 'rally_ready'
        ? lang === 'en'
          ? 'Ready at Rally Flag'
          : 'Siap di Bendera Kumpul'
        : lang === 'en'
          ? 'Rallying to Flag'
          : 'Menuju Bendera Kumpul';
    explanation =
      sq.aiMode === 'rally_ready'
        ? lang === 'en'
          ? 'Gathered at the rally flag — tap Serang on the flag to attack.'
          : 'Sudah berkumpul di bendera — tap Serang di bendera untuk menyerang.'
        : lang === 'en'
          ? 'Marching to the rally flag. Tap Serang on the flag once gathered.'
          : 'Bergerak menuju titik kumpul. Tap Serang di bendera setelah berkumpul.';
  } else if (sq.aiMode === 'merge_seek') {
    const partner = sim.squads.find((q) => q.id === sq.mergeTargetSquadId);
    statusCode = 'advancing';
    headline = lang === 'en' ? 'Merging with Allies' : 'Mencari Gabungan';
    explanation =
      lang === 'en'
        ? partner
          ? `Depleted (${alive}/${sq.initialCount}) — marching to join ${partner.name}.`
          : `Depleted (${alive}/${sq.initialCount}) — looking for a same-type squad to join.`
        : partner
          ? `Tinggal ${alive}/${sq.initialCount} — bergerak bergabung dengan ${partner.name}.`
          : `Tinggal ${alive}/${sq.initialCount} — mencari skuad sejenis untuk bergabung.`;
  } else if (sq.manualHold) {
    statusCode = 'manual_hold';
    headline = lang === 'en' ? 'Holding Position (Manual)' : 'Menahan Posisi (Manual)';
    explanation =
      lang === 'en'
        ? 'Ordered to stand fast here. Double-click or press Attack to resume advancing.'
        : 'Diperintahkan diam menahan posisi di sini. Klik 2× atau tekan Serang agar maju.';
  } else if (sq.aiMode === 'retreat_recover') {
    if (distToBase > 245) {
      statusCode = 'retreat_low_morale';
      headline =
        morale < 42
          ? lang === 'en'
            ? 'Afraid / Low Morale — Retreating'
            : 'Takut / Moral Rendah — Mundur'
          : lang === 'en'
            ? 'Outnumbered — Falling Back'
            : 'Terdesak — Mundur ke Benteng';
      explanation =
        lang === 'en'
          ? `Retreating toward fortress safety due to low morale (${morale}%) or heavy casualties (${alive}/${sq.initialCount} left).`
          : `Mundur ke benteng karena moral turun (${morale}%) atau kalah jumlah (${alive}/${sq.initialCount} tersisa).`;
    } else {
      statusCode = 'recovering_morale';
      headline = lang === 'en' ? 'Recovering Morale at Base' : 'Memulihkan Moral di Benteng';
      explanation =
        lang === 'en'
          ? `Resting & bandaging near fortress (morale ${morale}/70 needed before counter-attack). Double-click to force Attack now.`
          : `Beristirahat memulihkan moral (${morale}% → butuh ≥70% untuk serang balik otomatis). Klik 2× jika ingin langsung Serang.`;
    }
  } else if (sq.aiMode === 'defend_base') {
    if (sq.stance === 'attack' || fightingCount > 0) {
      statusCode = 'defend_intercept';
      headline = lang === 'en' ? 'Intercepting Threat!' : 'Menghadang Musuh!';
      explanation =
        lang === 'en'
          ? 'Enemies approached your fortress — this garrison is intercepting them.'
          : 'Musuh mendekati area benteng — regu penjaga ini sedang menyergapnya.';
    } else {
      statusCode = 'defend_guarding';
      headline = lang === 'en' ? 'Defending Fortress (Standby)' : 'Siaga Bertahan (Diam Menjaga)';
      explanation =
        lang === 'en'
          ? 'Assigned to guard the fortress perimeter; waiting until enemies come within 275m. Double-click squad to switch to Attack!'
          : 'Bertugas menjaga benteng dan diam karena belum ada musuh mendekat (< 275m). Klik 2× pasukan untuk mengubahnya ke Menyerang!';
    }
  } else if (fightingCount > 0) {
    statusCode = 'fighting';
    headline = lang === 'en' ? 'Engaged in Combat' : 'Sedang Bertempur';
    explanation =
      morale < 48
        ? lang === 'en'
          ? `Fighting under pressure (morale ${morale}% — may retreat if further overwhelmed).`
          : `Bertempur dalam tekanan (moral ${morale}% — berisiko mundur jika makin terdesak).`
        : lang === 'en'
          ? `Actively fighting target (${targetSummary}).`
          : `Aktif menggempur target (${targetSummary}).`;
  } else {
    statusCode = 'advancing';
    headline = lang === 'en' ? 'Advancing to Target' : 'Maju Menyerang Target';
    explanation =
      lang === 'en'
        ? `Marching autonomously toward ${targetSummary}.`
        : `Sedang bergerak menuju ${targetSummary}.`;
  }

  return {
    id: sq.id,
    name: sq.name,
    side: sq.side,
    unitType: sq.unitType,
    unitLabel,
    alive,
    initialCount: sq.initialCount,
    hpPct,
    morale,
    traitLabel: sq.traitLabel,
    role: sq.role,
    aiMode: sq.aiMode,
    stance: sq.stance,
    manualHold: Boolean(sq.manualHold),
    statusCode,
    headline,
    explanation,
    targetSummary,
    canPromoteToAttack:
      sq.side === 'attacker' &&
      (sq.role === 'defend' || sq.aiMode !== 'advance' || sq.stance !== 'attack' || Boolean(sq.manualHold)),
  };
}

export function setSelectedSquadsStance(sim: SiegeSimulation, stance: TacticalStance) {
  const selected = sim.squads.filter((s) => s.side === 'attacker' && s.selected);
  if (selected.length === 0) return;

  for (const sq of selected) {
    sq.stance = stance;
    sq.orderMoveTimer = 0;
    sq.manualHold = stance === 'hold';
    if (stance === 'retreat') {
      sq.attackTargetSquadId = undefined;
      sq.attackTargetStructId = undefined;
      // Rally safely to open outdoor staging ground outside fortress gate toward center
      const playerIsWest = sim.playerTown.centerX <= sim.enemyTown.centerX;
      const safeRetreat = resolveObstacleCollision(
        sim.obstacleGrid,
        (playerIsWest ? sim.playerTown.maxX + 74 : sim.playerTown.minX - 74) + (detRandom() - 0.5) * 34,
        sim.playerTown.centerY + (detRandom() - 0.5) * 48,
        12,
        'attacker',
      );
      sq.targetX = safeRetreat.x;
      sq.targetY = safeRetreat.y;
    } else if (stance === 'hold') {
      sq.attackTargetSquadId = undefined;
      sq.attackTargetStructId = undefined;
      sq.targetX = sq.centerX;
      sq.targetY = sq.centerY;
    } else if (stance === 'attack') {
      // Each squad autonomously chooses its own nearest enemy squad / military target!
      sq.attackTargetSquadId = undefined;
      sq.attackTargetStructId = undefined;
      pickAutonomousAttackTarget(sim, sq);
    }
  }
  const stanceLabel =
    stance === 'attack'
      ? 'Serang Otomatis (memilih target musuh terdekat)'
      : stance === 'retreat'
        ? 'Mundur ke Benteng'
        : 'Bertahan di Posisi';
  pushBattleLog(sim, `${selected.length} regu: ${stanceLabel}.`, 'info');
  soundFX.playDrum();
  if (stance === 'attack') {
    soundFX.playBattleShout('charge', 1.0);
  }
}

export function triggerRepairAllSafe(
  sim: SiegeSimulation,
  side: FactionSide,
): { started: number; blocked: number; cooling: number } {
  let started = 0;
  let blocked = 0;
  let cooling = 0;
  for (const st of sim.structures) {
    if (st.ownerSide !== side) continue;
    if (st.type === 'none' || st.type === 'moat' || st.type === 'bridge') continue;
    if (st.hp >= st.maxHp && !st.breached) continue;
    if (st.permanentlyRuined || st.isUnderConstruction) continue;
    if (st.repairBlockedByEnemy) {
      blocked++;
    } else if (st.breached && (st.rebuildCooldown ?? 0) > 0) {
      cooling++;
    } else {
      st.isRepairing = true;
      started++;
    }
  }
  if (side === 'attacker') {
    if (started > 0) {
      pushBattleLog(
        sim,
        `Memperbaiki ${started} struktur aman.${blocked > 0 ? ` (${blocked} terblokir musuh)` : ''}${cooling > 0 ? ` (${cooling} reruntuhan menunggu jeda)` : ''}`,
        'info',
      );
    } else if (cooling > 0 && blocked === 0) {
      pushBattleLog(
        sim,
        `${cooling} bangunan hancur masih dalam jeda pembersihan puing sebelum bisa diperbaiki.`,
        'info',
      );
    } else if (blocked > 0) {
      pushBattleLog(
        sim,
        `Tidak bisa memperbaiki ${blocked} struktur — singkirkan musuh di sekitar benteng dulu!`,
        'alert',
      );
    }
  }
  return { started, blocked, cooling };
}

export function clickRepairStructure(
  sim: SiegeSimulation,
  side: FactionSide,
  wx: number,
  wy: number,
): { status: 'none' | 'started' | 'blocked' | 'cooldown' | 'ruined'; structure?: PlacedStructure; cooldownSec?: number } {
  let best: PlacedStructure | null = null;
  let bestD2 = 30 * 30;
  for (const st of sim.structures) {
    if (st.ownerSide !== side) continue;
    if (st.type === 'none' || st.type === 'moat' || st.type === 'bridge') continue;
    if (st.isUnderConstruction) continue;
    if (st.hp >= st.maxHp && !st.breached) continue;
    const d2 = (st.x - wx) ** 2 + (st.y - wy) ** 2;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = st;
    }
  }
  if (!best) return { status: 'none' };
  if (best.permanentlyRuined) {
    pushBattleLog(
      sim,
      `${structureDisplayName(best.type)} sudah hancur permanen — tidak bisa diperbaiki lagi.`,
      'alert',
    );
    return { status: 'ruined', structure: best };
  }
  if (best.repairBlockedByEnemy) {
    pushBattleLog(
      sim,
      `Gagal memperbaiki ${structureDisplayName(best.type)} — masih ada musuh dalam jarak aman!`,
      'alert',
    );
    return { status: 'blocked', structure: best };
  }
  if (best.breached && (best.rebuildCooldown ?? 0) > 0) {
    const sec = Math.ceil(best.rebuildCooldown!);
    pushBattleLog(
      sim,
      `${structureDisplayName(best.type)} baru saja hancur — tunggu ${sec} dtk sebelum perbaikan dimulai.`,
      'info',
    );
    return { status: 'cooldown', structure: best, cooldownSec: sec };
  }
  best.isRepairing = true;
  pushBattleLog(sim, `Tukang mulai memperbaiki ${structureDisplayName(best.type)}.`, 'info');
  return { status: 'started', structure: best };
}

export function applySquadFormation(sim: SiegeSimulation, squadId: string, formation: FormationType) {
  const squad = sim.squads.find((s) => s.id === squadId);
  if (!squad) return;
  squad.formation = formation;
  const members = sim.soldiers.filter((s) => s.squadId === squadId && s.alive);
  const spacing = formationSlotSpacingFor(sim, squad.unitType);
  members.forEach((m, idx) => {
    const { ox, oy } = getOrganicFormationOffset(idx, members.length, formation, spacing);
    m.offsetX = ox;
    m.offsetY = oy;
  });
}

export function getWeatherModifiers(weather: WeatherType, timeOfDay: TimeOfDay) {
  let rangeMult = 1;
  let speedMult = 1;
  let fireMult = 1;
  let accuracyPenalty = 0;

  if (weather === 'rain') {
    rangeMult *= 0.85;
    speedMult *= 0.9;
    fireMult *= 0.72;
  } else if (weather === 'fog') {
    rangeMult *= 0.68;
    accuracyPenalty += 0.15;
  } else if (weather === 'gale') {
    fireMult *= 1.32;
    accuracyPenalty += 0.12;
  } else if (weather === 'snow') {
    speedMult *= 0.84;
    rangeMult *= 0.92;
  }

  if (timeOfDay === 'night') {
    rangeMult *= 0.78;
    accuracyPenalty += 0.1;
  } else if (timeOfDay === 'dusk' || timeOfDay === 'dawn') {
    rangeMult *= 0.92;
  }

  return { rangeMult, speedMult, fireMult, accuracyPenalty };
}

/** Ryan 23 Des: tipe struktur yang bisa diserang unit RANGED dari jarak jauh —
 *  sama dengan daftar canHit blok serangan bangunan prajurit. Tanpa filter ini
 *  finder selalu mengembalikan tembok terdekat (yang memang tidak bisa dipukul
 *  ranged) sehingga pemanah berdiri diam menatap tembok. */
function canRangedHitStructure(type: StructureType): boolean {
  return (
    type === 'gatehouse' ||
    type === 'palace' ||
    type === 'barracks' ||
    type === 'forge' ||
    type === 'granary' ||
    type === 'market' ||
    type === 'house' ||
    type === 'watchtower' ||
    type === 'camp' ||
    type === 'palisade'
  );
}

interface ActiveStructTarget {
  st: PlacedStructure;
  x: number;
  y: number;
  teamId: number;
  rangedHit: boolean;
}

const _activeTargetStructs: ActiveStructTarget[] = [];

function findNearestActiveEnemyStruct(
  wx: number,
  wy: number,
  myTeam: number,
  rangedOnly = false,
  watchtowerOnly = false,
): { st: PlacedStructure; distSq: number } | null {
  let bestSt: PlacedStructure | null = null;
  let bestD2 = Infinity;
  for (let i = 0; i < _activeTargetStructs.length; i++) {
    const t = _activeTargetStructs[i];
    if (t.teamId === myTeam) continue;
    if (rangedOnly && !t.rangedHit) continue;
    if (watchtowerOnly && t.st.type !== 'watchtower') continue;
    const dx = t.x - wx;
    const dy = t.y - wy;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      bestSt = t.st;
    }
  }
  return bestSt ? { st: bestSt, distSq: bestD2 } : null;
}

function findActiveEnemyStructInRange(
  wx: number,
  wy: number,
  myTeam: number,
  minDistSq: number,
  maxDistSq: number,
): { st: PlacedStructure; distSq: number } | null {
  let bestSt: PlacedStructure | null = null;
  let bestD2 = Infinity;
  for (let i = 0; i < _activeTargetStructs.length; i++) {
    const t = _activeTargetStructs[i];
    if (t.teamId === myTeam) continue;
    const dx = t.x - wx;
    const dy = t.y - wy;
    const d2 = dx * dx + dy * dy;
    if (d2 < minDistSq || d2 > maxDistSq) continue;
    if (d2 < bestD2) {
      bestD2 = d2;
      bestSt = t.st;
    }
  }
  return bestSt ? { st: bestSt, distSq: bestD2 } : null;
}

function findNearestEnemyStructureTarget(
  structures: PlacedStructure[],
  wx: number,
  wy: number,
  mySide: FactionSide,
  isHostileFn: (a: FactionSide, b: FactionSide) => boolean = (a, b) => a !== b,
  typeOk?: (type: StructureType) => boolean,
): { st: PlacedStructure; distSq: number } | null {
  let best: { st: PlacedStructure; distSq: number } | null = null;
  for (let i = 0; i < structures.length; i++) {
    const st = structures[i];
    if (
      !st.ownerSide ||
      !isHostileFn(st.ownerSide, mySide) ||
      st.breached ||
      st.hp <= 0 ||
      st.isRepairing ||
      st.type === 'none' ||
      st.type === 'moat' ||
      st.type === 'bridge' ||
      (typeOk && !typeOk(st.type))
    ) {
      continue;
    }
    const ext = getStructureHalfExtents(st);
    const dx = st.x + (ext?.ox ?? 0) - wx;
    const dy = st.y + (ext?.oy ?? 0) - wy;
    const d2 = dx * dx + dy * dy;
    if (!best || d2 < best.distSq) {
      best = { st, distSq: d2 };
    }
  }
  return best;
}

/** Ryan 22 Des: seperti findNearestEnemyStructureTarget tapi dengan jendela jarak
 * [minDistSq..maxDistSq] — dipakai mesin ballistic (HA/trebuchet & direct_artillery/
 * balista) yang tidak bisa menembak target terlalu dekat (min range fisik laras). */
function findEnemyStructureTargetInRange(
  structures: PlacedStructure[],
  wx: number,
  wy: number,
  mySide: FactionSide,
  minDistSq: number,
  maxDistSq: number,
  isHostileFn: (a: FactionSide, b: FactionSide) => boolean = (a, b) => a !== b,
): { st: PlacedStructure; distSq: number } | null {
  let best: { st: PlacedStructure; distSq: number } | null = null;
  for (let i = 0; i < structures.length; i++) {
    const st = structures[i];
    if (
      !st.ownerSide ||
      !isHostileFn(st.ownerSide, mySide) ||
      st.breached ||
      st.hp <= 0 ||
      st.isRepairing ||
      st.type === 'none' ||
      st.type === 'moat' ||
      st.type === 'bridge'
    ) {
      continue;
    }
    const ext = getStructureHalfExtents(st);
    const dx = st.x + (ext?.ox ?? 0) - wx;
    const dy = st.y + (ext?.oy ?? 0) - wy;
    const d2 = dx * dx + dy * dy;
    if (d2 < minDistSq || d2 > maxDistSq) continue;
    if (!best || d2 < best.distSq) {
      best = { st, distSq: d2 };
    }
  }
  return best;
}

function getDestroyedRebuildDelay(type: StructureType): number {
  if (
    type === 'gatehouse' ||
    type === 'watchtower' ||
    type === 'barracks' ||
    type === 'forge' ||
    type === 'granary' ||
    type === 'market' ||
    type === 'camp' ||
    type === 'palace'
  ) {
    return 14;
  }
  return 10;
}

// ---------------------------------------------------------------------------
// Ryan 23 Des — HP POHON & TITIK TEMPUR (pohon lebih megah bisa hancur).
// Semua pohon lahir dengan TREE_MAX_HP ≈ 1/10 HP tembok istana (wall = 900 → 90).
// Semua sumber damage area (panah api, ledakan artileri, gulung sabuk melee)
// mengikis HP pohon di sekitarnya secara GRADASI linear: penuh di titik benturan,
// mengecil sampai tepi radius. Pohon yang habis HP-nya RUNTUH dan berganti
// sprite `_breached` (batang tumbang + serasah, di-bake dari collapse kind 'tree').
// Radius dalam world unit: 1 unit = 0.30 m → 33 unit ≈ 10 m.
// ---------------------------------------------------------------------------
/** Radius gerus melee titik tempur ≈ 9 m. */
const TREE_CLASH_RADIUS = 30;
/** Damage per sweep (0.5 dtk) di pusat kerusuhan melee → pohon di garis depan roboh dalam ±35 dtk. */
const TREE_CLASH_HIT = 1.4;
/** Sweep titik tempur tiap 30 tick (0.5 dtk). */
const TREE_CLASH_SWEEP_TICKS = 30;
/** Falloff minimum di tepi radius supaya pohon tepi tetap tergerus sedikit. */
const TREE_FALLOFF_MIN = 0.15;

/**
 * Gerus HP semua pohon dalam `radius` dari titik (wx, wy) secara gradasi linear.
 * `fire` = sumber panah api/ledakan panas → serpihan daun tampil terbakar.
 * Murni visual: pohon runtuh tidak mengubah nav grid maupun pathfinding.
 * (Diekspor untuk harness/headless test.)
 */
export function damageTreesNear(
  sim: SiegeSimulation,
  wx: number,
  wy: number,
  radius: number,
  maxAmount: number,
  fire = false,
): void {
  if (maxAmount <= 0 || radius <= 0) return;
  const grid = sim.treeGrid;
  const r2 = radius * radius;
  let collapsedAny = false;
  if (grid) {
    const { cell, cols, buckets } = grid;
    const x0 = Math.max(0, Math.floor((wx - radius) / cell));
    const x1 = Math.min(cols - 1, Math.floor((wx + radius) / cell));
    const y0 = Math.max(0, Math.floor((wy - radius) / cell));
    const y1 = Math.min(cols - 1, Math.floor((wy + radius) / cell));
    for (let gy = y0; gy <= y1; gy++) {
      const rowOff = gy * cols;
      for (let gx = x0; gx <= x1; gx++) {
        const list = buckets[rowOff + gx];
        for (let i = 0; i < list.length; i++) {
          const t: LandscapeTree = list[i];
          if (t.collapsed || t.hp <= 0) continue;
          const dx = t.x - wx;
          const dy = t.y - wy;
          const d2 = dx * dx + dy * dy;
          if (d2 >= r2) continue;
          const falloff = Math.max(TREE_FALLOFF_MIN, 1 - Math.sqrt(d2) / radius);
          t.hp -= maxAmount * falloff;
          if (t.hp <= 0) {
            t.hp = 0;
            t.collapsed = true;
            collapsedAny = true;
            spawnTreeCollapseFx(sim, t.x, t.y, fire);
          }
        }
      }
    }
  } else {
    const trees = sim.landscape.trees;
    if (!trees.length) return;
    for (let i = 0; i < trees.length; i++) {
      const t: LandscapeTree = trees[i];
      if (t.collapsed || t.hp <= 0) continue;
      const dx = t.x - wx;
      const dy = t.y - wy;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r2) continue;
      const falloff = Math.max(TREE_FALLOFF_MIN, 1 - Math.sqrt(d2) / radius);
      t.hp -= maxAmount * falloff;
      if (t.hp <= 0) {
        t.hp = 0;
        t.collapsed = true;
        collapsedAny = true;
        spawnTreeCollapseFx(sim, t.x, t.y, fire);
      }
    }
  }
  if (collapsedAny) {
    sim.canopyDirty = true;
    // Suara runtuh dibatasi — satu ledakan bisa menjatuhkan beberapa pohon sekaligus.
    if (sim.timeAccumulator - (sim.treeCollapseSfxAt ?? -10) > 0.4) {
      sim.treeCollapseSfxAt = sim.timeAccumulator;
      soundFX.playSiegeCollapse();
    }
  }
}

/** Serpihan daun + kayu + debu tanah saat pohon runtuh (partikel, tanpa efek gameplay). */
function spawnTreeCollapseFx(sim: SiegeSimulation, wx: number, wy: number, scorched: boolean) {
  if (sim.particles.length >= 620) return;
  const leafR = scorched ? 0.34 : 0.42;
  const leafG = scorched ? 0.30 : 0.62;
  const leafB = scorched ? 0.26 : 0.24;
  // Rambutan daun berhamburan dari mahkota
  for (let k = 0; k < 9; k++) {
    const ang = (k / 9) * Math.PI * 2 + detRandom() * 0.6;
    const spd = 6 + detRandom() * 12;
    sim.particles.push({
      wx: wx + Math.cos(ang) * 4,
      wy: wy + Math.sin(ang) * 4,
      wz: 8 + detRandom() * 10,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      vz: 8 + detRandom() * 10,
      life: 0.9 + detRandom() * 0.6,
      maxLife: 1.5,
      r: leafR,
      g: leafG,
      b: leafB,
      a: 0.75,
      size: 1.1 + detRandom() * 0.8,
      spriteKind: 'smoke',
    });
  }
  // Serpihan kayu pecah dari batang
  for (let k = 0; k < 6; k++) {
    const ang = detRandom() * Math.PI * 2;
    const spd = 10 + detRandom() * 14;
    sim.particles.push({
      wx: wx + (detRandom() - 0.5) * 8,
      wy: wy + (detRandom() - 0.5) * 8,
      wz: 4 + detRandom() * 6,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      vz: 12 + detRandom() * 12,
      life: 0.55 + detRandom() * 0.3,
      maxLife: 0.85,
      r: scorched ? 0.30 : 0.46,
      g: scorched ? 0.25 : 0.33,
      b: scorched ? 0.22 : 0.20,
      a: 0.95,
      size: 1.6 + detRandom() * 1.0,
    });
  }
  // Debu tanah saat batang menghantam tanah
  sim.particles.push({
    wx,
    wy,
    wz: 2,
    vx: 0,
    vy: 0,
    vz: 3,
    life: 1.1,
    maxLife: 1.1,
    r: 0.8,
    g: 0.74,
    b: 0.62,
    a: 0.5,
    size: 2.4,
    spriteKind: 'smoke',
    shrinkFade: true,
  });
}

function applyStructureDamage(sim: SiegeSimulation, st: PlacedStructure, amount: number, sourceLabel: string) {
  if (st.breached || st.hp <= 0) return;
  st.hp -= amount;
  // Active combat damage immediately stops any repair work
  st.isRepairing = false;
  if (st.hp <= 0) {
    st.hp = 0;
    st.breached = true;
    st.isUnderConstruction = false;
    st.buildProgress = 0;
    st.destroyCount = (st.destroyCount ?? 0) + 1;
    if (st.destroyCount >= 2) st.permanentlyRuined = true;
    const delay = getDestroyedRebuildDelay(st.type);
    st.rebuildCooldown = delay;
    st.rebuildCooldownMax = delay;
    sim.breachedGates += 1;
    const ownerTag = st.ownerSide ? getFaction(sim, st.ownerSide).name : 'Benteng';
    pushBattleLog(
      sim,
      `${structureDisplayName(st.type)} (${ownerTag}) hancur oleh ${sourceLabel}!${
        st.permanentlyRuined ? ' Hancur permanen — tidak bisa diperbaiki lagi!' : ''
      }`,
      st.type === 'palace' ? 'victory' : 'alert',
    );
    soundFX.playSiegeImpact();
    soundFX.playBattleShout('victory', st.type === 'palace' ? 1.25 : 0.9);
    // Dramatic collapse GFX: dense brownish settling dust clouds (masking intact->ruin swap)
    // + flying masonry debris + extra permanent ground debris around the ruined perimeter.
    const ext = getStructureHalfExtents(st) ?? { ox: 0, oy: 0, hx: 12, hy: 12 };
    const sxCenter = st.x + ext.ox;
    const syCenter = st.y + ext.oy;
    const isMajor = st.type === 'palace' || st.type === 'gatehouse';
    const maxH = getStructureImpactHeight(st.type);

    // 1) Extra permanent 2.5D rumble debris clustered around the building's outer perimeter
    const groundCount = isMajor ? 16 : 10;
    for (let k = 0; k < groundCount; k++) {
      const ang = (k / groundCount) * Math.PI * 2 + (detRandom() - 0.5) * 0.4;
      const rx = ext.hx * (1.02 + detRandom() * 0.35);
      const ry = ext.hy * (1.02 + detRandom() * 0.35);
      const dx = sxCenter + Math.cos(ang) * rx;
      const dy = syCenter + Math.sin(ang) * ry;
      const dc = sampleImpactSurfaceColor(sim, dx, dy, st.type);
      pushRubbleDebris(sim, dx, dy, dc[0], dc[1], dc[2]);
    }

    // 2) Dense settling brownish collapse dust clouds + flying debris chunks
    if (sim.particles.length < 820) {
      const dustCount = isMajor ? 40 : 28;
      for (let k = 0; k < dustCount; k++) {
        const ang = (k / dustCount) * Math.PI * 2 + detRandom() * 0.5;
        const spread = 0.15 + detRandom() * 0.85;
        const px = sxCenter + Math.cos(ang) * ext.hx * spread;
        const py = syCenter + Math.sin(ang) * ext.hy * spread;
        const spd = 5 + detRandom() * 14;
        const brown = 0.34 + detRandom() * 0.18;
        sim.particles.push({
          wx: px,
          wy: py,
          wz: 1.5 + detRandom() * (maxH * 0.65),
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          vz: 0.5 + detRandom() * 3.5,
          gravity: 16,
          life: 2.6 + detRandom() * 1.0,
          maxLife: 3.6,
          r: brown * 1.10,
          g: brown * 0.88,
          b: brown * 0.62,
          a: 0.90 + detRandom() * 0.10,
          size: 2.8 + detRandom() * 1.6,
          spriteKind: 'smoke',
          drag: 1.4,
          swirlPhase: detRandom() * Math.PI * 2,
          swirlSpeed: (detRandom() < 0.5 ? -1 : 1) * 0.6,
        });
      }
      const chunkCount = isMajor ? 14 : 9;
      for (let k = 0; k < chunkCount; k++) {
        const ang = (k / chunkCount) * Math.PI * 2 + (detRandom() - 0.5) * 0.5;
        const spd = 7 + detRandom() * 12;
        const dc = sampleImpactSurfaceColor(sim, sxCenter, syCenter, st.type);
        sim.particles.push({
          wx: sxCenter + Math.cos(ang) * ext.hx * (0.3 + detRandom() * 0.5),
          wy: syCenter + Math.sin(ang) * ext.hy * (0.3 + detRandom() * 0.5),
          wz: 3 + detRandom() * maxH,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          vz: 16 + detRandom() * 22,
          life: 2.4,
          maxLife: 2.4,
          r: dc[0],
          g: dc[1],
          b: dc[2],
          a: 0.95,
          size: 2.0 + detRandom() * 1.4,
          gravity: 115,
          leaveRumble: true,
          rumbleVariant: Math.floor(detRandom() * 20),
        });
      }
    }
    rebuildNavGrid(sim.navGrid, sim.obstacleGrid);
    sim.navVersion += 1;
    refreshEconomyRates(sim);
  }
}

// ---------------------------------------------------------------------------
// Ryan 23 Des — TELEMETRI AI: ring buffer keputusan AI supaya perilaku AI bisa
// diaudit langsung dari dalam game (panel "Log AI" di HUD + console.log).
// ---------------------------------------------------------------------------
function pushAiDebugLog(sim: SiegeSimulation, line: string): void {
  const stamped = `[${Math.round(sim.timeAccumulator)}dtk] ${line}`;
  sim.aiDebugLog.unshift(stamped);
  if (sim.aiDebugLog.length > 80) sim.aiDebugLog.pop();
  // Ryan 23 Des (mati): mirror console + arsip ke server dihapus — membebani
  // FPS (stutter). Panel "Log AI" di HUD tetap tersedia dari ring buffer ini.
  try {
    sim.onAiDebugLine?.(stamped);
  } catch {
    /* arsip tidak boleh pernah mengganggu simulasi */
  }
}

/** Snapshot status satu faksi AI tiap 15 dtk game time: apa yang sedang dikerjakan semua skuadnya. */
function logAiFactionTelemetry(sim: SiegeSimulation): void {
  const playerTown = sim.playerTown;
  for (const f of sim.factions) {
    if (f.isPlayer || f.eliminated) continue;
    const squads = sim.squads.filter((sq) => sq.side === f.side);
    if (squads.length === 0) {
      pushAiDebugLog(sim, `${f.tag}: 0 skuad (econ gold=${Math.round(f.economy.gold)} grain=${Math.round(f.economy.grain)} civ=${Math.floor(f.economy.civilianPop)} barak=${f.economy.hasBarracks ? '✓' : '✗'} queue=${sim.productionQueue.filter((q) => q.side === f.side).length})`);
      continue;
    }
    const byMode = new Map<string, number>();
    let nearest = Infinity;
    let soldierCount = 0;
    for (const sq of squads) {
      const key = `${sq.aiMode}${sq.waveStaging ? '+stage' : ''}`;
      byMode.set(key, (byMode.get(key) ?? 0) + 1);
      const d = Math.hypot(sq.centerX - playerTown.centerX, sq.centerY - playerTown.centerY);
      if (d < nearest) nearest = d;
    }
    for (let i = 0; i < sim.soldiers.length; i++) {
      const s = sim.soldiers[i];
      if (s.alive && s.side === f.side) soldierCount++;
    }
    const parts = [...byMode.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${v} ${k}`);
    const eco = f.economy;
    const maxCiv = Math.max(0, Math.round(eco.popCap - eco.militaryPop));
    pushAiDebugLog(
      sim,
      `${f.tag}: ${squads.length} skuad ${soldierCount} prajurit [${parts.join(' | ')}] terdekat=${Math.round(nearest)}u ` +
        `wave=${f.aiWaveCount > 0 ? 'DILEPAS' : 'membangun'} staging=${squads.filter((sq) => sq.waveStaging).length} ` +
        `gold=${Math.round(eco.gold)} (gross ${eco.incomeGoldGross} - upkeep ${eco.upkeepGold} = net ${eco.incomeGold}) ` +
        `grain=${Math.round(eco.grain)} civ=${Math.floor(eco.civilianPop)}/${maxCiv} (cap ${eco.popCap}) ` +
        `barak=${eco.hasBarracks ? '✓' : '✗'}`,
    );
  }
}

// ---------------------------------------------------------------------------
// Ryan 23 Des — GELAMBANG SERANGAN AI (wave coordinator).
// Dulu skuad attack AI berangkat satu-satu begitu selesai dilatih → tiba
// piecemeal di depan benteng pemain dan habis ditembak 4 menara satu per satu.
// Sekarang skuad ditahan di titik staging ±330u dari kota musuh (di luar
// jangkauan menara 128u) sampai minimal AI_WAVE_MIN_SQUADS skuad siap, lalu
// SEMUA maju bersama. Skuad yang sudah dekat musuh (≤360u) tidak pernah
// ditahan, dan kalau kota sendiri diserang semua gelombang langsung dilepas.
// ---------------------------------------------------------------------------
const AI_WAVE_MIN_SQUADS = 3;
const AI_WAVE_STAGING_DIST = 330;
const AI_WAVE_COMMITTED_DIST = 360;
const AI_WAVE_BASE_THREAT_DIST = 300;
/** Ryan 23 Des: batas tunggu gelombang — setelah ini dilepas apa adanya (anti-deadlock ekonomi). */
const AI_WAVE_MAX_WAIT = 45;

/** Koordinator gelombang serangan untuk SATU faksi AI (non-pemain). Dipanggil
 *  bersama stepEnemyAI (±2.6–4 dtk sekali per faksi). */
function stepAIAttackWaves(sim: SiegeSimulation, aiFaction: FactionRuntimeState) {
  const side = aiFaction.side;
  const enemyTown = findNearestEnemyTown(sim, side, aiFaction.town.centerX, aiFaction.town.centerY);

  // Kota sendiri diancam? Semua tangan ke pertahanan — lepas staging & disarm.
  let baseUnderThreat = false;
  for (let i = 0; i < sim.soldiers.length; i++) {
    const s = sim.soldiers[i];
    if (!s.alive || !isHostile(sim, s.side, side)) continue;
    const d2 = (s.wx - aiFaction.town.centerX) ** 2 + (s.wy - aiFaction.town.centerY) ** 2;
    if (d2 < AI_WAVE_BASE_THREAT_DIST * AI_WAVE_BASE_THREAT_DIST) {
      baseUnderThreat = true;
      break;
    }
  }

  // Kumpulkan skuad attack yang masih hidup & belum committed (jauh dari musuh).
  const maxPos = sim.landscape.worldSize - 70;
  const pool: Squad[] = [];
  for (const sq of sim.squads) {
    if (sq.side !== side || sq.isScoutSquad || sq.unitType === 'field_medic') continue;
    if (sq.role !== 'attack' || sq.aiMode !== 'advance' || sq.stance === 'retreat' || sq.manualHold) {
      continue;
    }
    const dTown = Math.hypot(sq.centerX - enemyTown.centerX, sq.centerY - enemyTown.centerY);
    // Ryan 23 Des: skuad yang SUDAH menunggu di titik staging selalu masuk pool
    // walau jaraknya sudah "committed" (≤360u) — kalau tidak, dia keluar dari
    // daftar dan tidak pernah ikut dilepas (bug patung 330u di battle panjang).
    if (sq.waveStaging || (!baseUnderThreat && dTown > AI_WAVE_COMMITTED_DIST)) pool.push(sq);
  }

  const releaseStaged = () => {
    // Ryan 23 Des: lepas SEMUA skuad staging faksi ini (bukan hanya anggota pool)
    // — skuad yang sudah tiba di titik staging bisa saja keluar dari filter
    // "committed" (≤360u) dan kalau tidak dibersihkan dia jadi PATUNG selamanya
    // di 330u (waveStaging mengunci semua pembaruan target).
    for (const sq of sim.squads) {
      if (sq.side !== side || !sq.waveStaging) continue;
      sq.waveStaging = false;
      sq.attackTargetSquadId = undefined;
      sq.attackTargetStructId = undefined;
      pickAutonomousAttackTarget(sim, sq);
    }
  };

  if (baseUnderThreat) {
    if (pool.some((sq) => sq.waveStaging)) {
      pushAiDebugLog(sim, `${side}: kota diancam — gelombang dilepas SEMUA ke pertahanan!`);
    }
    releaseStaged();
    aiFaction.aiWaveCount = 0;
    return;
  }

  if (aiFaction.aiWaveCount > 0) {
    // Gelombang sedang bersenjata: semua maju bersama. Disarm ketika seluruh
    // anggota gelombang sudah committed / gugur → mulai bangun gelombang baru.
    releaseStaged();
    if (pool.length === 0) {
      aiFaction.aiWaveCount = 0;
      aiFaction.aiWaveWaitSince = undefined;
      pushAiDebugLog(sim, `${side}: gelombang selesai (committed/gugur) — bangun gelombang berikutnya.`);
    }
    return;
  }

  if (pool.length >= AI_WAVE_MIN_SQUADS) {
    // Cukup skuad siap → bersenjatakan gelombang: maju SEKALIGUS.
    aiFaction.aiWaveCount = 1;
    aiFaction.aiWaveWaitSince = undefined;
    pushAiDebugLog(sim, `${side}: GELAMBANG DILEPAS — ${pool.length} skuad maju bersama!`);
    releaseStaged();
    return;
  }

  // Ryan 23 Des: ANTI-DEADLOCK — kalau ekonomi AI bangkrut / skuad tidak kunjung
  // cukup 3, jangan simpan skuad selamanya di staging (dulu: 2 skuad duduk di
  // 332u sampai battle berakhir tanpa pernah menyerang). Setelah menunggu
  // AI_WAVE_MAX_WAIT dtk, lepas apa adanya — sedikit tekanan lebih baik daripada nol.
  const stagedNow = pool.filter((sq) => sq.waveStaging).length;
  if (stagedNow > 0) {
    if (aiFaction.aiWaveWaitSince === undefined) aiFaction.aiWaveWaitSince = sim.timeAccumulator;
    if (sim.timeAccumulator - aiFaction.aiWaveWaitSince >= AI_WAVE_MAX_WAIT) {
      aiFaction.aiWaveCount = 1;
      aiFaction.aiWaveWaitSince = undefined;
      pushAiDebugLog(sim, `${side}: gelombang kecil dilepas paksa — ${stagedNow} skuad menunggu ${AI_WAVE_MAX_WAIT}dtk tanpa bertambah.`);
      releaseStaged();
      return;
    }
  } else {
    aiFaction.aiWaveWaitSince = undefined;
  }

  // Belum cukup: tahan skuad yang masih jauh di titik staging (garis skuad → kota musuh).
  const stagingNow = pool.length;
  if (stagingNow > 0 && stagingNow !== (aiFaction.aiLastStagedCount ?? -1)) {
    pushAiDebugLog(
      sim,
      `${side}: menahan ${stagingNow} skuad di staging ±${AI_WAVE_STAGING_DIST}u (butuh ${AI_WAVE_MIN_SQUADS} untuk gelombang).`,
    );
  }
  aiFaction.aiLastStagedCount = stagingNow;
  for (const sq of pool) {
    const dTown = Math.hypot(sq.centerX - enemyTown.centerX, sq.centerY - enemyTown.centerY);
    if (dTown <= AI_WAVE_COMMITTED_DIST) continue;
    sq.waveStaging = true;
    sq.stance = 'attack';
    sq.attackTargetSquadId = undefined;
    sq.attackTargetStructId = undefined;
    const dx = sq.centerX - enemyTown.centerX;
    const dy = sq.centerY - enemyTown.centerY;
    const d = Math.max(1, Math.hypot(dx, dy));
    const rawX = enemyTown.centerX + (dx / d) * AI_WAVE_STAGING_DIST;
    const rawY = enemyTown.centerY + (dy / d) * AI_WAVE_STAGING_DIST;
    const safe = resolveObstacleCollision(sim.obstacleGrid, rawX, rawY, 12, side);
    sq.targetX = Math.max(70, Math.min(maxPos, safe.x));
    sq.targetY = Math.max(70, Math.min(maxPos, safe.y));
  }
}

function stepEnemyAI(sim: SiegeSimulation, aiFaction: FactionRuntimeState) {
  const side = aiFaction.side;
  const econ = aiFaction.economy;
  // Ryan 23 Des: telemetri keputusan rekrut — rate-limit 15 dtk supaya panel log
  // tidak dibanjiri saat AI memang sedang menahan diri (ekonomi belum cukup).
  const logSkip = (reason: string) => {
    if (sim.timeAccumulator - (aiFaction.aiLastSkipLogAt ?? -999) < 15) return;
    aiFaction.aiLastSkipLogAt = sim.timeAccumulator;
    pushAiDebugLog(sim, `${side}: tahan rekrut — ${reason}`);
  };
  // Ryan 23 Des: NABUNG UNTUK RUMAH saat pop mentok — kuota pop habis dipakai
  // pasukan sehingga penduduk (dan income) beku selamanya. Satu-satunya jalan
  // keluar adalah membangun Rumah (+48 kuota) seperti yang dilakukan pemain.
  // Dulu: begitu kas ≥ 140 langsung direkrut → tidak pernah cukup untuk Rumah
  // (465) → income beku 1.8/dtk → AI miskin permanen. Darurat di kota sendiri
  // tetap boleh rekrut pembela.
  const maxCivNow = Math.max(0, econ.popCap - econ.militaryPop);
  const popCapped = econ.civilianPop >= maxCivNow - 5;
  const enemyThreatNearBase = sim.soldiers.some(
    (s) =>
      s.alive &&
      isHostile(sim, s.side, side) &&
      Math.hypot(s.wx - aiFaction.town.centerX, s.wy - aiFaction.town.centerY) < 260,
  );
  if (popCapped && !enemyThreatNearBase) {
    const houseCost = getCityBuildCost(sim, side, 'house');
    if (!houseCost.atCap) {
      const saveTarget = houseCost.gold + 260; // biaya Rumah + cadangan rekrut
      if (econ.gold < saveTarget) {
        logSkip(`menghemat Rumah ${Math.round(econ.gold)}/${saveTarget} (pop penuh ${Math.floor(econ.civilianPop)}/${maxCivNow})`);
        return;
      }
    }
  }

  // Respect the exact same civilian population & Money/Goods costs!
  const queuedBySide = sim.productionQueue.filter((q) => q.side === side).length;
  if (queuedBySide >= 3) {
    logSkip('antrian produksi penuh (3 item)');
    return;
  }
  if (econ.civilianPop < 38) {
    // Preserve civilian economy floor!
    logSkip(`penduduk sipil ${Math.floor(econ.civilianPop)} < 38`);
    return;
  }

  // Ryan 23 Des: OTAK SAUDAGAR — grain menumpuk (pertumbuhan pop mentok kuota)
  // sementara kas kosong tidak bisa rekrut apa-apa. Kalau ada mekanik tukar
  // grain→gold untuk pemain, AI wajib pakai aturan yang sama. Jual 100-grain
  // per chunk sampai kas cukup untuk unit bagus atau grain mendekati cadangan.
  if (econ.gold < 140 && econ.grain >= 120) {
    let sold = 0;
    let gained = 0;
    while (econ.gold < 260 && econ.grain >= 120) {
      const res = tradeGoodsForGold(sim, side, 100);
      if (!res.ok) break;
      sold += res.goodsSpent;
      gained += res.goldGained;
    }
    if (sold > 0) {
      pushAiDebugLog(
        sim,
        `${side}: SAUDAGAR — jual ${sold} grain → ${gained} gold (kas kini ${Math.round(econ.gold)}, sisa grain ${Math.round(econ.grain)}).`,
      );
    }
  }

  // Ryan 23 Des: ANTI-KEBANGKRUTAN — battle panjang bisa membuat income bersih
  // ≤ 0 (upkeep pasukan besar > income penduduk yang menyusut) sehingga kas
  // membeku selamanya dan AI tidak pernah bisa rekrut lagi. Solusi: bubarukan
  // skuad paling habis yang sedang di rumah → upkeep turun, kuota pop lepas,
  // ekonomi pulih, rekrut jalan lagi. Dulu: AI frozen permanen (gold=9) dan
  // pemain tidak pernah diserang lagi di battle 40+ menit.
  if (econ.incomeGold <= 0 && econ.gold < 140 && econ.grain < 120) {
    const aliveBySq = new Map<string, number>();
    for (let i = 0; i < sim.soldiers.length; i++) {
      const s = sim.soldiers[i];
      if (!s.alive) continue;
      aliveBySq.set(s.squadId, (aliveBySq.get(s.squadId) ?? 0) + 1);
    }
    const ownSquads = sim.squads.filter((q) => q.side === side && !q.isScoutSquad);
    let worstSq: Squad | null = null;
    let worstRatio = 0.5;
    for (const sq of ownSquads) {
      const alive = aliveBySq.get(sq.id) ?? 0;
      if (alive <= 0) continue;
      const dHome = Math.hypot(sq.centerX - aiFaction.town.centerX, sq.centerY - aiFaction.town.centerY);
      if (dHome > 320) continue; // hanya skuad yang aman di rumah
      const ratio = alive / Math.max(1, sq.initialCount);
      if (ratio < worstRatio) {
        worstRatio = ratio;
        worstSq = sq;
      }
    }
    if (worstSq && ownSquads.length > 3) {
      const target = worstSq;
      const disbanded = aliveBySq.get(target.id) ?? 0;
      sim.soldiers = sim.soldiers.filter((s) => s.squadId !== target.id);
      sim.squads = sim.squads.filter((q) => q.id !== target.id);
      refreshEconomyRates(sim);
      pushAiDebugLog(
        sim,
        `${side}: KAS KOSONG (net=${econ.incomeGold}) — ${target.name} (${disbanded} prajurit) DIBUBARKAN agar upkeep & pop pulih.`,
      );
      return; // keputusan AI ini dipakai untuk pembubaran
    }
  }

  // Analyze hostile army composition to counter-recruit intelligently
  let pCav = 0;
  let pRanged = 0;
  let pInf = 0;
  for (let i = 0; i < sim.soldiers.length; i++) {
    const s = sim.soldiers[i];
    if (!s.alive || !isHostile(sim, s.side, side)) continue;
    const cat = UNIT_DEFINITIONS[s.unitType].category;
    if (cat === 'cavalry') pCav++;
    else if (cat === 'ranged') pRanged++;
    else if (cat === 'infantry') pInf++;
  }

  const isMars = sim.battleTheme === 'wars_on_mars';
  const rangedPick: UnitTypeId = isMars ? 'special_unit' : 'archer';
  // Ryan 23 Des: garnisun di-cap 3 — dulu AI menumpuk 5-7 skuad defend_base yang
  // hanya membakar upkeep di rumah sementara tekanan serangannya tinggal 1 skuad.
  let defendCount = 0;
  for (const sq of sim.squads) {
    if (sq.side === side && (sq.role === 'defend' || sq.aiMode === 'defend_base')) defendCount++;
  }
  const wantDefend = enemyThreatNearBase || detRandom() < 0.28;
  const role: SquadRole = wantDefend && defendCount < 3 ? 'defend' : 'attack';
  const roll = detRandom();
  let pick: UnitTypeId | null = null;

  if (econ.hasForge && econ.gold >= 360 && econ.grain >= 100 && roll < 0.16) pick = 'heavy_artillery';
  else if (econ.hasForge && econ.gold >= 250 && econ.grain >= 70 && roll < 0.26) pick = 'direct_artillery';
  else if (pCav > 28 && econ.hasBarracks && econ.gold >= 140 && econ.grain >= 85 && roll < 0.56) pick = 'spearman';
  else if (pRanged > 36 && econ.hasBarracks && econ.gold >= 275 && econ.grain >= 165 && roll < 0.58) pick = 'heavy_cavalry';
  else if (pInf > 45 && econ.hasBarracks && econ.gold >= 185 && econ.grain >= 95 && roll < 0.65) pick = rangedPick;
  else if (econ.hasBarracks && econ.gold >= 275 && econ.grain >= 165 && roll < 0.45) pick = 'heavy_cavalry';
  else if (econ.hasBarracks && econ.gold >= 215 && econ.grain >= 115 && roll < 0.62) pick = 'fire_archer';
  else if (econ.hasBarracks && econ.gold >= 185 && econ.grain >= 95 && roll < 0.78) pick = rangedPick;
  else if (econ.hasBarracks && econ.gold >= 160 && econ.grain >= 95 && roll < 0.90) pick = 'shieldman';
  else if (econ.hasBarracks && econ.gold >= 140 && econ.grain >= 85) pick = 'spearman';

  if (pick) {
    const res = recruitSkirmishSquad(sim, side, pick, role);
    if (res.ok) {
      pushAiDebugLog(
        sim,
        `${side}: REKRUT ${pick} role=${role === 'defend' ? 'BERTAHAN' : 'SERANG'} (sisa gold=${Math.round(econ.gold)} grain=${Math.round(econ.grain)} civ=${Math.floor(econ.civilianPop)})`,
      );
    } else {
      logSkip(`rekrut ${pick} gagal: ${res.reason ?? '?'}`);
    }
  } else {
    logSkip(`dana kurang untuk semua unit (gold=${Math.round(econ.gold)} grain=${Math.round(econ.grain)})`);
  }
}

/**
 * PLAN-BBOX-1M F6: gerak penduduk kota menghormati bbox bangunan (+1 m).
 * Dulu warga jalan lurus ke waypoint tanpa cek obstacle sama sekali sehingga
 * tembus tembok (harness S1: 20543 tick mentah). Sekarang: steer keliling
 * bangunan (clearance 1 m) + dorong keluar dari collider — pola yang sama
 * seperti prajurit. Dipakai cabang lari (flee) dan jalan (waypoint).
 */
/**
 * PLAN-BBOX-1M F11: warga mencontek prajurit — hitung ulang jalur warga
 * lewat findGateFirstNavPath (A* nav grid yang sama dengan prajurit).
 * Dipanggil hanya saat tujuan berubah / nav grid berubah / warga nyangkut
 * (stuckFrames), dijeda personalPathAt 0,55 dtk + stagger per id — bukan
 * tiap tick — supaya 20-40 warga tidak membanjiri A*.
 */
function recomputeCitizenPath(
  sim: SiegeSimulation,
  c: AmbientCitizen,
  goalX: number,
  goalY: number,
): void {
  const p = findGateFirstNavPath(sim, c.side, c.wx, c.wy, goalX, goalY);
  c.personalWps = p;
  c.personalNavVer = sim.navVersion;
  c.personalGoalX = goalX;
  c.personalGoalY = goalY;
  c.personalPathAt = sim.timeAccumulator + 0.55 + (c.id % 5) * 0.1;
}

/**
 * PLAN-BBOX-1M F11: titik tujuan SEGERA warga — cermin persis logika
 * personalWps prajurit (:9079-9165): tujuan dekat (< 18 unit) atau garis
 * lurusnya bersih (hasClearNavLine, pad 3,0) langsung ditempuh; bila tidak,
 * ikuti titik-titik A* (lewati titik yang sudah < 14 unit atau yang
 * berikutnya sudah segaris bersih), hitung ulang bila nav berubah / tujuan
 * bergeser > 26 unit. Bila jalur kosong dan masih dijeda throttle, jalan
 * lurus dulu ke tujuan (sama seperti prajurit) — bukan diam.
 */
function citizenPathDest(
  sim: SiegeSimulation,
  c: AmbientCitizen,
  goalX: number,
  goalY: number,
): { x: number; y: number } {
  const goalDist = Math.hypot(goalX - c.wx, goalY - c.wy);
  const goalClear =
    goalDist < 18 ||
    hasClearNavLine(sim.navGrid, c.side, c.wx, c.wy, goalX, goalY, true, 3.0);
  if (goalClear) {
    c.personalWps = undefined;
    return { x: goalX, y: goalY };
  }
  if (
    c.personalWps &&
    (c.personalNavVer !== sim.navVersion ||
      c.personalGoalX === undefined ||
      c.personalGoalY === undefined ||
      Math.hypot(goalX - c.personalGoalX, goalY - c.personalGoalY) > 26)
  ) {
    c.personalWps = undefined;
  }
  if (c.personalWps && c.personalWps.length > 0) {
    while (c.personalWps.length > 0) {
      if (Math.hypot(c.personalWps[0].x - c.wx, c.personalWps[0].y - c.wy) < 14) {
        c.personalWps.shift();
        continue;
      }
      if (
        c.personalWps.length > 1 &&
        hasClearNavLine(
          sim.navGrid,
          c.side,
          c.wx,
          c.wy,
          c.personalWps[1].x,
          c.personalWps[1].y,
          c.personalWps.length === 2,
          3.0,
        )
      ) {
        c.personalWps.shift();
        continue;
      }
      break;
    }
  }
  if (c.personalWps && c.personalWps.length > 0) return c.personalWps[0];
  if (sim.timeAccumulator >= (c.personalPathAt ?? 0)) {
    recomputeCitizenPath(sim, c, goalX, goalY);
    if (c.personalWps && c.personalWps.length > 0) return c.personalWps[0];
  }
  return { x: goalX, y: goalY };
}

function moveCitizenStep(
  sim: SiegeSimulation,
  c: AmbientCitizen,
  destX: number,
  destY: number,
  speed: number,
  dt: number,
): void {
  // PLAN-BBOX-1M F11: tujuan segera = titik jalur A* (nyontek prajurit),
  // bukan tujuan akhir langsung — steer di bawah hanya urusan lokal.
  const pathDest = citizenPathDest(sim, c, destX, destY);
  let steered = steerAroundBlockingBuilding(sim.obstacleGrid, c.wx, c.wy, pathDest.x, pathDest.y, 3.33, c.side);
  // PLAN-BBOX-1M F8b: komit satu sisi bypass sampai penghalang terlewati
  // (cermin avoidSide/avoidUntil prajurit) — steer tanpa komitmen bisa
  // bolak-balik sisi tiap tick di sudut rumah sehingga warga bergetar di tempat.
  const now = sim.timeAccumulator;
  if (steered.blocked) {
    const fdx = pathDest.x - c.wx;
    const fdy = pathDest.y - c.wy;
    const fLen = Math.hypot(fdx, fdy) || 1;
    const fx = fdx / fLen;
    const fy = fdy / fLen;
    const vx = steered.tx - c.wx;
    const vy = steered.ty - c.wy;
    const lat = vx * -fy + vy * fx;
    if (Math.abs(lat) > 0.5) {
      if (!c.avoidSide) {
        c.avoidSide = lat > 0 ? 1 : -1;
        c.avoidTx = steered.tx;
        c.avoidTy = steered.ty;
      }
      c.avoidUntil = now + 0.4;
      if (Math.sign(lat) !== c.avoidSide) {
        // PLAN-BBOX-1M F11: steer bisa bolak-balik antara dua bypass yang
        // skornya nyaris seri (probe: (599,453) vs (561,467) tiap tick di
        // mulut gang pasar) — cermin geometris F8b TIDAK cukup, karena titik
        // cerminnya bisa mengarah ke sisi yang sama sekali lain (tetap ke
        // arah tembok) sehingga warga berosilasi di tempat. Bila ada titik
        // bypass tersimpan di sisi yang dikomit dan masih di depan (searah
        // tujuan) serta belum tercapai, PAKAI titik itu — komit ke titik,
        // bukan cuma ke sisi. Bila tidak ada, jatuh ke cermin tervalidasi.
        const stx = c.avoidTx;
        const sty = c.avoidTy;
        let useStored = false;
        if (stx !== undefined && sty !== undefined) {
          const toStoredX = stx - c.wx;
          const toStoredY = sty - c.wy;
          const toGoalX = pathDest.x - c.wx;
          const toGoalY = pathDest.y - c.wy;
          const ahead = toStoredX * toGoalX + toStoredY * toGoalY > 0;
          const notReached = Math.hypot(toStoredX, toStoredY) > 4;
          useStored = ahead && notReached;
        }
        if (useStored) {
          steered = { tx: stx as number, ty: sty as number, blocked: true };
        } else {
          // Cerminkan titik bypass ke sisi yang dikomit (sumbu = garis lurus ke tujuan).
          const fwd = vx * fx + vy * fy;
          const px = -fy;
          const py = fx;
          const rx = fx * fwd - px * lat;
          const ry = fy * fwd - py * lat;
          // PLAN-BBOX-1M F11: cerminan TIDAK BOLEH mendarat di dalam bangunan —
          // bila gedungnya lebar dan warga menempel dindingnya, titik cermin
          // jatuh DI DALAM gedung (probe S9: warga id 3/9 terjepit di dinding
          // barat pasar (585,478), cermin mengarah ke (608,478) di dalam pasar,
          // push-out membatalkan tiap langkah -> stuck 6 dtk berulang, skip
          // waypoint 25x). Bila cermin tidak bersih, pakai bypass asli steer.
          if (isPointClearOfBuildings(sim.obstacleGrid, c.wx + rx, c.wy + ry, 3, c.side)) {
            steered = { tx: c.wx + rx, ty: c.wy + ry, blocked: true };
          }
        }
      } else {
        // Steer searah dengan sisi yang dikomit — simpan titiknya sebagai
        // jangkar komitmen (dipakai bila steer berikutnya berbalik sisi).
        c.avoidTx = steered.tx;
        c.avoidTy = steered.ty;
      }
    }
  } else if (c.avoidSide && (c.avoidUntil ?? 0) <= now) {
    c.avoidSide = undefined;
    c.avoidTx = undefined;
    c.avoidTy = undefined;
  }
  const dx = steered.tx - c.wx;
  const dy = steered.ty - c.wy;
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-6) return;
  const step = Math.min(dist, speed * dt);
  const prevX = c.wx;
  const prevY = c.wy;
  const pushed = resolveObstacleCollision(sim.obstacleGrid, c.wx + (dx / dist) * step, c.wy + (dy / dist) * step, 2.2, c.side, 0, undefined, undefined, c.wx, c.wy);
  c.wx = pushed.x;
  c.wy = pushed.y;
  // PLAN-BBOX-1M F11: deteksi nyangkut ala prajurit (:9194-9205) — push-out
  // kena bangunan ATAU gerakan nyata < 30% langkah (geser menyusuri dinding
  // saat nabrak nyaris tegak lurus) = 1 stuckFrame; 5 frame berturut-turut
  // langsung hitung ulang jalur A* (robot mainan: nabrak -> belok), jangan
  // tunggu timeout 6 detik F10b yang selama ini ke-reset oleh geseran itu.
  const moved = Math.hypot(c.wx - prevX, c.wy - prevY);
  if (dist > 4 && (pushed.hitStructure !== null || moved < step * 0.3)) {
    c.stuckFrames = (c.stuckFrames ?? 0) + 1;
    if (c.stuckFrames >= 5 && sim.timeAccumulator >= (c.personalPathAt ?? 0)) {
      recomputeCitizenPath(sim, c, destX, destY);
      c.stuckFrames = 0;
    }
  } else {
    c.stuckFrames = 0;
  }
  // PLAN-BBOX-1M F8a: snap facing dengan hysteresis 0,602 rad yang sama seperti
  // prajurit (snapFacing8WithHysteresis) — dulu facing8FromVector mentah tiap
  // tick sehingga sprite bolak-balik antar 2 arah di batas sektor.
  c.angle = snapFacing8WithHysteresis(c.angle, Math.atan2(dy, dx));
  c.isMoving = true;
}

const _soldierBucketGrid: (Soldier[] | undefined)[] = [];
const _soldierBucketDirty: number[] = [];
const _soldierBucketPool: Soldier[][] = [];
const _physRadTick: Partial<Record<UnitTypeId, number>> = {};
const _avoidScratch = { x: 0, y: 0 };
const _formShiftScratch = { x: 0, y: 0 };
const _moveVecTick = { x: 0, y: 0 };
const _squadMapScratch = new Map<string, Squad>();
const _livingBySquadScratch = new Map<string, number>();
const _livingMembersBySquadScratch = new Map<string, Soldier[]>();
const _livingMemberPool: Soldier[][] = [];
const _settledSquadsScratch = new Set<string>();
const _townsScratch: FortressBounds[] = [];
const _livingSoldierByIdScratch = new Map<number, Soldier>();
const _livingSoldiersScratch: Soldier[] = [];
let _lastSoldierArrayLen = -1;
let _lastSoldierOwner: SiegeSimulation | null = null;
const _baseThreatByTeam = new Map<number, Soldier | null>();
const _facing8Cos = new Float32Array(8);
const _facing8Sin = new Float32Array(8);
const _cornerEscapeOrdered: { idx: FacingAngle8; diff: number; signed: number }[] = Array.from(
  { length: 8 },
  (_, i) => ({ idx: i as FacingAngle8, diff: 0, signed: 0 }),
);
let _facing8LutReady = false;
function ensureFacing8Lut(): void {
  if (_facing8LutReady) return;
  for (let i = 0; i < 8; i++) {
    const h = worldHeadingFromFacing8(i as FacingAngle8);
    _facing8Cos[i] = Math.cos(h);
    _facing8Sin[i] = Math.sin(h);
  }
  _facing8LutReady = true;
}

export function stepSiegeSimulation(sim: SiegeSimulation, dtRaw: number) {
  if (sim.paused || (sim.winner && !sim.continueAfterWin) || (sim.sandboxMode && sim.sandboxStopped === true)) return;
  const prevDet = _detSim;
  if (sim.deterministicMode) _detSim = sim;
  try {
  ensureFacing8Lut();
  const dt = Math.min(0.05, dtRaw) * sim.speedMultiplier;
  sim.tick += 1;
  sim.timeAccumulator += dt;

  // Auto-respawn dead individual archer scouts at player's barracks
  for (let si = 0; si < sim.scoutRespawnTimers.length; si++) {
    if (sim.scoutRespawnTimers[si] > 0) {
      sim.scoutRespawnTimers[si] -= dt;
      if (sim.scoutRespawnTimers[si] <= 0) {
        sim.scoutRespawnTimers[si] = 0;
        if (!sim.winner && (sim.playerEconomy.hasBarracks || sim.playerPalaceHp > 0)) {
          spawnScoutSoldier(sim, si);
        }
      }
    }
  }
  for (let ti = sim.tempVisionZones.length - 1; ti >= 0; ti--) {
    sim.tempVisionZones[ti].ttl -= dt;
    if (sim.tempVisionZones[ti].ttl <= 0) {
      sim.tempVisionZones.splice(ti, 1);
    }
  }
  const mods = getWeatherModifiers(sim.weather, sim.timeOfDay);

  // Live Skirmish Civilian-Driven Economy & Gradual Population Growth (staggered off tick % 30 / % 6)
  if (sim.tick % 20 === 3) {
    refreshEconomyRates(sim);
  }
  const growSide = (econ: SkirmishEconomy) => {
    // Net income can be negative (upkeep > gross income); gold never goes
    // below 0 — no debt. The unpaid-upkeep morale penalty (below) is the
    // consequence instead of deaths.
    econ.gold = Math.min(9999, Math.max(0, econ.gold + econ.incomeGold * dt));
    econ.grain = Math.min(9999, econ.grain + econ.incomeGrain * dt);
    if (econ.popGrowthRate > 0 && econ.grain > 1) {
      const maxCiv = Math.max(0, econ.popCap - econ.militaryPop);
      if (econ.civilianPop < maxCiv) {
        econ.civilianPop = Math.min(maxCiv, econ.civilianPop + econ.popGrowthRate * dt);
      }
    } else if (econ.popGrowthRate < 0) {
      // War attrition bleed: population falls even without grain (siege casualties/fleeing)
      econ.civilianPop = Math.max(0, econ.civilianPop + econ.popGrowthRate * dt);
    }
  };
  for (const f of sim.factions) {
    if (!f.eliminated) growSide(f.economy);
  }

  // Army Morale System from Enemy Kills vs Own Losses (per faction)
  const decay = Math.exp(-dt * 0.045);
  sim.recentPlayerKills *= decay;
  sim.recentPlayerLosses *= decay;
  for (const f of sim.factions) {
    f.recentLosses *= decay;
    f.recentKills *= decay;
  }
  const overallRatio =
    (sim.playerKills - sim.playerLosses) / (sim.playerKills + sim.playerLosses + 24);
  const recentRatio =
    (sim.recentPlayerKills - sim.recentPlayerLosses) /
    (sim.recentPlayerKills + sim.recentPlayerLosses + 10);
  // Unpaid upkeep: a side at 0 gold with negative net income cannot pay its
  // soldiers — its army morale target drops 25 (troops fight worse and break
  // earlier). No deaths, no debt; having gold again restores morale by itself.
  const playerFaction = sim.factions.find((f) => f.teamId === sim.playerTeamId);
  const playerBroke =
    !!playerFaction && playerFaction.economy.gold <= 0 && playerFaction.economy.incomeGold < 0;
  const enemyBroke = sim.factions.some(
    (f) => f.teamId !== sim.playerTeamId && f.economy.gold <= 0 && f.economy.incomeGold < 0,
  );
  const targetPlayerMorale = Math.max(28, Math.min(100, 60 + overallRatio * 26 + recentRatio * 24 - (playerBroke ? 25 : 0)));
  const targetEnemyMorale = Math.max(28, Math.min(100, 60 - overallRatio * 26 - recentRatio * 24 - (enemyBroke ? 25 : 0)));
  // Ryan 23 Des: floor 12 → 28. Dulu battle 30+ menit menara membunuh terus
  // sampai moral faksi mentok 12 → retreatBias membengkak (+21) → SEMUA skuad
  // serangan jebol di tengah jalan ("maju dikit, balik terus" selamanya).
  sim.playerMorale += (targetPlayerMorale - sim.playerMorale) * Math.min(1, dt * 0.75);
  sim.enemyMorale += (targetEnemyMorale - sim.enemyMorale) * Math.min(1, dt * 0.75);
  for (const f of sim.factions) {
    f.morale = f.teamId === sim.playerTeamId ? sim.playerMorale : sim.enemyMorale;
  }

  const playerMoraleMods = getMoraleCombatMods(sim.playerMorale);
  const enemyMoraleMods = getMoraleCombatMods(sim.enemyMorale);

  // Flat array spatial grid (cell = 28 world units) — O(1) index, zero Map hashing & zero GC.
  const CELL = 28;
  const gridCols = Math.ceil(sim.landscape.worldSize / CELL) + 2;
  const gridSize = gridCols * gridCols;
  if (_soldierBucketGrid.length < gridSize) {
    _soldierBucketGrid.length = gridSize;
  }
  for (let i = 0; i < _soldierBucketDirty.length; i++) {
    const idx = _soldierBucketDirty[i];
    const arr = _soldierBucketGrid[idx];
    if (arr) {
      arr.length = 0;
      if (_soldierBucketPool.length < 1024) _soldierBucketPool.push(arr);
      _soldierBucketGrid[idx] = undefined;
    }
  }
  _soldierBucketDirty.length = 0;
  for (const k in _physRadTick) delete _physRadTick[k as UnitTypeId];
  const physRadFor = (ut: UnitTypeId): number => {
    let r = _physRadTick[ut];
    if (r === undefined) {
      r = unitPhysRadiusFor(sim, ut);
      _physRadTick[ut] = r;
    }
    return r;
  };
  const teamBySide = sim.obstacleGrid.teamBySide;
  const soldierMoveVectorTick = (s: Soldier, dx: number, dy: number): { x: number; y: number } => {
    const d = Math.hypot(dx, dy);
    if (d < 1e-6) {
      clearSoldierMoveLeg(s);
      _moveVecTick.x = 0;
      _moveVecTick.y = 0;
      return _moveVecTick;
    }
    const legAngle = resolveMoveLegAngle(s, dx, dy);
    applySoldierTurn(s, worldHeadingFromFacing8(legAngle), dt);
    _moveVecTick.x = _facing8Cos[s.angle];
    _moveVecTick.y = _facing8Sin[s.angle];
    return _moveVecTick;
  };

  _livingSoldierByIdScratch.clear();
  _livingSoldiersScratch.length = 0;
  for (let i = 0; i < sim.soldiers.length; i++) {
    const s = sim.soldiers[i];
    if (!s.alive) continue;
    _livingSoldierByIdScratch.set(s.id, s);
    _livingSoldiersScratch.push(s);
    const bcx = Math.max(0, Math.min(gridCols - 1, Math.floor(s.wx / CELL)));
    const bcy = Math.max(0, Math.min(gridCols - 1, Math.floor(s.wy / CELL)));
    const bIdx = bcy * gridCols + bcx;
    let arr = _soldierBucketGrid[bIdx];
    if (!arr) {
      arr = _soldierBucketPool.pop() ?? [];
      _soldierBucketGrid[bIdx] = arr;
      _soldierBucketDirty.push(bIdx);
    }
    arr.push(s);
  }
  _lastSoldierOwner = sim;
  _lastSoldierArrayLen = sim.soldiers.length;

  // Fog of war update staggered off % 30 / % 20 and uses pre-filtered living list (skips corpses!)
  if (sim.tick % 6 === 1) {
    updateFogOfWar(sim, _livingSoldiersScratch);
  }

  // Enemy-Free Structure Repair & Watchtower Defensive Fire
  let friendlySafeDamaged = 0;
  let friendlyBlockedDamaged = 0;
  const repairSpendBySide: Partial<Record<FactionSide, number>> = {};
  const safeR2 = REPAIR_SAFE_RADIUS * REPAIR_SAFE_RADIUS;
  const towerR2 = 128 * 128;

  for (let i = 0; i < sim.structures.length; i++) {
    const st = sim.structures[i];
    if (st.type === 'none' || st.type === 'moat' || st.type === 'bridge') continue;
    const owner: FactionSide = st.ownerSide ?? 'defender';

    // 1. Watchtower & Gatehouse automatic arrow defense
    if (!st.breached && st.hp > 0 && (st.type === 'watchtower' || st.type === 'gatehouse')) {
      st.towerCooldown = Math.max(0, (st.towerCooldown ?? 0) - dt);
      if (st.towerCooldown <= 0) {
        const cx = Math.floor(st.x / CELL);
        const cy = Math.floor(st.y / CELL);
        const ownerTeam = teamBySide[owner] ?? (owner === 'attacker' ? 0 : 1);
        const y0 = Math.max(0, cy - 4);
        const y1 = Math.min(gridCols - 1, cy + 4);
        const x0 = Math.max(0, cx - 4);
        const x1 = Math.min(gridCols - 1, cx + 4);
        let nearest: Soldier | null = null;
        let bestD2 = towerR2;
        for (let ry = y0; ry <= y1; ry++) {
          const rowOff = ry * gridCols;
          for (let rx = x0; rx <= x1; rx++) {
            const b = _soldierBucketGrid[rowOff + rx];
            if (!b) continue;
            for (let j = 0; j < b.length; j++) {
              const cand = b[j];
              if (!cand.alive) continue;
              const candTeam = teamBySide[cand.side] ?? (cand.side === 'attacker' ? 0 : 1);
              if (candTeam === ownerTeam) continue;
              if (isPlayerTeam(sim, owner) && sampleTeamFogAt(sim, ownerTeam, cand.wx, cand.wy) < 165) continue;
              const dxw = cand.wx - st.x;
              const dyw = cand.wy - st.y;
              const d2 = dxw * dxw + dyw * dyw;
              if (d2 < bestD2) {
                bestD2 = d2;
                nearest = cand;
              }
            }
          }
        }
        if (nearest) {
          const isMarsTower = sim.battleTheme === 'wars_on_mars';
          const towerProjKind: Projectile['kind'] = isMarsTower ? 'laser' : 'arrow';
          st.towerCooldown = isMarsTower
            ? st.type === 'watchtower'
              ? 1.15
              : 1.5
            : st.type === 'watchtower'
              ? 1.45
              : 1.85;
          const tx = nearest.wx + (detRandom() - 0.5) * (isMarsTower ? 4 : 8);
          const ty = nearest.wy + (detRandom() - 0.5) * (isMarsTower ? 4 : 8);
          const spec = resolveUnitProjectileSpec(sim, 'archer', {
            side: owner,
            kindOverride: isMarsTower ? 'laser' : 'arrow',
          });
          const motion = calcBallisticProjectile(Math.hypot(tx - st.x, ty - st.y), spec);
          sim.projectiles.push({
            wx: st.x,
            wy: st.y,
            startX: st.x,
            startY: st.y,
            targetX: tx,
            targetY: ty,
            progress: 0,
            speed: motion.speed,
            arcHeight: motion.arcHeight,
            kind: towerProjKind,
            side: owner,
            damage: isMarsTower ? 26 : 24,
            siegeDamage: 2,
            shape: spec.shape,
            length: spec.length,
            weight: spec.weight,
            areaRadius: spec.areaRadius,
            color: spec.color,
            blendMode: spec.blendMode,
            trail: spec.trail,
            size: spec.size,
            launchAngleDeg: motion.launchAngleDeg,
          });
          if (isMarsTower && detRandom() < 0.35) {
            soundFX.playLaserRifle(0.55);
          }
        } else {
          st.towerCooldown = 0.45;
        }
      }
    }

    // 1b. In-game City Building Construction Progress (HP ramps 20% -> 100%; bonuses unlock on completion)
    if (st.isUnderConstruction) {
      if (st.breached || st.hp <= 0) {
        st.isUnderConstruction = false;
        st.buildProgress = 0;
      } else {
        const dur = Math.max(1, st.buildDuration ?? 10);
        const prevProg = Math.max(0, Math.min(1, st.buildProgress ?? 0));
        const nextProg = Math.min(1, prevProg + dt / dur);
        st.buildProgress = nextProg;
        st.hp = Math.min(st.maxHp, st.hp + st.maxHp * 0.8 * (nextProg - prevProg));
        if (detRandom() < 0.08 && sim.particles.length < 620) {
          sim.particles.push({
            wx: st.x + (detRandom() - 0.5) * 18,
            wy: st.y + (detRandom() - 0.5) * 14,
            wz: 6 + detRandom() * 8,
            vx: (detRandom() - 0.5) * 5,
            vy: (detRandom() - 0.5) * 5,
            vz: 10 + detRandom() * 5,
            life: 0.5,
            maxLife: 0.5,
            r: 0.96,
            g: 0.84,
            b: 0.36,
            a: 0.85,
            size: 2.0,
          });
        }
        if (nextProg >= 1) {
          st.isUnderConstruction = false;
          st.buildProgress = 1;
          refreshEconomyRates(sim);
          if (sim.particles.length < 620) {
            for (let k = 0; k < 6; k++) {
              const ang = (k / 6) * Math.PI * 2;
              sim.particles.push({
                wx: st.x + Math.cos(ang) * 10,
                wy: st.y + Math.sin(ang) * 8,
                wz: 10,
                vx: Math.cos(ang) * 12,
                vy: Math.sin(ang) * 10,
                vz: 14,
                life: 0.65,
                maxLife: 0.65,
                r: 0.98,
                g: 0.90,
                b: 0.42,
                a: 0.95,
                size: 2.4,
              });
            }
          }
          if (getFaction(sim, owner).isPlayer) {
            pushBattleLog(sim, `${structureDisplayName(st.type)} selesai dibangun! Bonus ekonomi aktif.`, 'info');
            soundFX.playClick();
          }
        }
      }
      continue;
    }

    // 2. Enemy-Free Structure Repair Check & Execution
    const needsRepair = st.hp < st.maxHp || st.breached;
    if (!needsRepair) {
      st.isRepairing = false;
      st.repairBlockedByEnemy = false;
      st.rebuildCooldown = 0;
      st.rebuildCooldownMax = 0;
      continue;
    }

    // Permanently ruined structures (destroyed twice) can never be repaired again
    if (st.permanentlyRuined) {
      st.isRepairing = false;
      st.repairBlockedByEnemy = false;
      continue;
    }

    // Check spatial buckets for ANY living enemy within REPAIR_SAFE_RADIUS
    const cx = Math.floor(st.x / CELL);
    const cy = Math.floor(st.y / CELL);
    const ownerTeam = teamBySide[owner] ?? (owner === 'attacker' ? 0 : 1);
    const ry0 = Math.max(0, cy - 4);
    const ry1 = Math.min(gridCols - 1, cy + 4);
    const rx0 = Math.max(0, cx - 4);
    const rx1 = Math.min(gridCols - 1, cx + 4);
    let enemyNearby = false;
    for (let ry = ry0; ry <= ry1 && !enemyNearby; ry++) {
      const rowOff = ry * gridCols;
      for (let rx = rx0; rx <= rx1 && !enemyNearby; rx++) {
        const b = _soldierBucketGrid[rowOff + rx];
        if (!b) continue;
        for (let j = 0; j < b.length; j++) {
          const cand = b[j];
          if (!cand.alive) continue;
          if ((teamBySide[cand.side] ?? (cand.side === 'attacker' ? 0 : 1)) === ownerTeam) continue;
          const dxw = cand.wx - st.x;
          const dyw = cand.wy - st.y;
          if (dxw * dxw + dyw * dyw <= safeR2) {
            enemyNearby = true;
            break;
          }
        }
      }
    }

    st.repairBlockedByEnemy = enemyNearby;

    if (enemyNearby) {
      if (owner === 'attacker') friendlyBlockedDamaged++;
      st.isRepairing = false;
      continue;
    }

    // Destroyed structures must wait through a rubble-clearing cooldown once enemies are gone before repair starts
    if (st.breached && (st.rebuildCooldown ?? 0) > 0) {
      st.rebuildCooldown = Math.max(0, (st.rebuildCooldown ?? 0) - dt);
      st.isRepairing = false;
      continue;
    }

    if (owner === 'attacker') {
      friendlySafeDamaged++;
    }

    // Safe to repair! Check if auto-repair or manual repair is active
    const ownerFaction = getFaction(sim, owner);
    const econ = ownerFaction.economy;
    const wantsRepair =
      st.isRepairing ||
      (owner === 'attacker' && sim.autoRepairPlayer) ||
      (owner !== 'attacker' && econ.gold >= 20);

    if (wantsRepair && econ.gold >= 1) {
      st.isRepairing = true;
      const isWallOrGate =
        st.type === 'wall_h' ||
        st.type === 'wall_v' ||
        st.type === 'wall_corner' ||
        st.type === 'gatehouse' ||
        st.type === 'watchtower';
      // Repair speed scales down smoothly the farther the structure sits from its home fortress
      const ownTown = ownerFaction.town;
      const distFromFortress = Math.hypot(st.x - ownTown.centerX, st.y - ownTown.centerY);
      const excessDist = Math.max(0, distFromFortress - 150);
      const distSpeedMult = Math.max(0.22, 1 / (1 + excessDist / 190));

      // Ryan 25 Des: biaya perbaikan dipotong ke 10% — tarif lama (8,5/dtk x mult HP
      // tema) membuat total perbaikan satu bangunan jauh melebihi biaya bangunnya.
      const goldCostRate = (isWallOrGate ? 0.65 : 0.85) * distSpeedMult;
      // Ryan 22 Des: rate perbaikan TIDAK BOLEH melebihi kecepatan serangan satu
      // regu trebuchet milik sisi pemilik struktur. Cap = 30% × voli teoretis
      // 1 regu HA (siegeDamage × attackRate × count tema) × structureHpMult.
      // Default romance: 0,3×52×0,1×4×4,2 ≈ 26 hp/dtk < dps efektif 1 HA (±34,
      // terukur probe) → 1 trebuchet selalu menang lomba lawan perbaikan.
      // Biaya emas ikut ×mult agar emas-per-HP tetap.
      const hpMult = structureHpMultFor(sim, st.ownerSide);
      const haStats = getUnitStatsForSide(sim, st.ownerSide, 'heavy_artillery');
      const haCfg = (st.ownerSide ? sim.sideThemeTextConfig?.[st.ownerSide] : undefined) ?? sim.themeTextConfig;
      const haCount = (haCfg as { units?: Record<string, { count?: number }> } | undefined)?.units?.heavy_artillery?.count ?? 4;
      const capDps = 0.3 * (haStats.siegeDamage ?? 52) * (haStats.attackRate ?? 0.1) * haCount * hpMult;
      const healRate = capDps * distSpeedMult;
      // Only pay what we can afford, and scale the healing to what was paid:
      // an empty treasury must not repair for free, and HUD can report the drain.
      const desiredCost = goldCostRate * hpMult * dt;
      const paid = Math.min(desiredCost, Math.max(0, econ.gold));
      const payRatio = desiredCost > 0 ? paid / desiredCost : 0;
      if (paid > 0) {
        econ.gold = Math.max(0, econ.gold - paid);
        repairSpendBySide[owner] = (repairSpendBySide[owner] ?? 0) + paid;
      }
      st.hp = Math.min(st.maxHp, st.hp + healRate * dt * payRatio);

      // Warm golden construction sparks while repairing
      if (detRandom() < 0.14 && sim.particles.length < 620) {
        sim.particles.push({
          wx: st.x + (detRandom() - 0.5) * 16,
          wy: st.y + (detRandom() - 0.5) * 16,
          wz: 10 + detRandom() * 10,
          vx: (detRandom() - 0.5) * 6,
          vy: (detRandom() - 0.5) * 6,
          vz: 14,
          life: 0.55,
          maxLife: 0.55,
          r: 0.96,
          g: 0.84,
          b: 0.34,
          a: 0.95,
          size: 2.5,
        });
      }

      // Restore breached structure once repaired >= 60% HP!
      if (st.breached && st.hp >= st.maxHp * 0.6) {
        st.breached = false;
        // Gently push any soldiers standing inside the newly rebuilt structure outside its collider
        for (let k = 0; k < sim.soldiers.length; k++) {
          const s = sim.soldiers[k];
          if (!s.alive) continue;
          if (Math.abs(s.wx - st.x) < 38 && Math.abs(s.wy - st.y) < 38) {
            // Ryan 24 Des: jangan usir prajurit yang masih keluar dari bangunan produksi.
            if (s.buildingExit) continue;
            const pushed = resolveObstacleCollision(sim.obstacleGrid, s.wx, s.wy, 2.2, s.side);
            s.wx = pushed.x;
            s.wy = pushed.y;
          }
        }
        rebuildNavGrid(sim.navGrid, sim.obstacleGrid);
        sim.navVersion += 1;
        refreshEconomyRates(sim);
        if (owner === 'attacker') {
          pushBattleLog(sim, `${structureDisplayName(st.type)} selesai dibangun kembali!`, 'info');
        }
      }

      if (st.hp >= st.maxHp) {
        st.hp = st.maxHp;
        st.breached = false;
        st.isRepairing = false;
      }
    } else if (econ.gold < 1) {
      st.isRepairing = false;
    }
  }

  for (const f of sim.factions) {
    const spent = repairSpendBySide[f.side] ?? 0;
    const inst = dt > 0 ? spent / dt : 0;
    f.economy.repairGoldRate = Number((f.economy.repairGoldRate * 0.85 + inst * 0.15).toFixed(2));
  }

  sim.damagedFriendlySafe = friendlySafeDamaged;
  sim.damagedFriendlyBlocked = friendlyBlockedDamaged;

  // Step Unit Production Queues (1 active item per building per side; pauses if building is damaged/stalled)
  if (sim.productionQueue.length > 0) {
    const activeFacilities = new Set<string>();
    for (let i = 0; i < sim.productionQueue.length; i++) {
      const item = sim.productionQueue[i];
      const facKey = `${item.side}_${item.requires}`;
      const econ = getFaction(sim, item.side).economy;
      const facilityReady = item.requires === 'barracks' ? econ.hasBarracks : econ.hasForge;
      item.pausedByDamage = !facilityReady;
      // Ryan 24 Des: item yang menunggu prajurit keluar gedung tidak memblokir
      // item berikutnya di fasilitas yang sama (dan tidak di-decrement lagi).
      if (item.awaitingExit) continue;
      if (!activeFacilities.has(facKey)) {
        activeFacilities.add(facKey);
        if (facilityReady) {
          item.remainingTime -= dt;
          // Ryan 24 Des: spawn bertahap — selama progress pelatihan, 1 prajurit
          // keluar tiap totalTime/count detik dari TENGAH barak/bengkel/komando,
          // berjalan keluar lewat pintu lalu mengisi formasi di sekitar titik
          // keluar (mode deploy_gather).
          if (item.remainingTime > 0) {
            if (!item.squadId) beginDeployingSquad(sim, item);
            else pumpDeployingSoldiers(sim, item);
          }
        }
      }
    }
    for (let i = sim.productionQueue.length - 1; i >= 0; i--) {
      const finished = sim.productionQueue[i];
      if (finished.remainingTime > 0) continue;
      // Ryan 24 Des: pastikan seluruh anggota sudah lahir, lalu TUNGU semua
      // prajurit benar-benar selesai berjalan keluar gedung (buildingExit kosong)
      // — baru skuad dilepas bergerak bersama sesuai mode aktif.
      const sq = finished.squadId
        ? sim.squads.find((q) => q.id === finished.squadId)
        : undefined;
      if (sq) {
        pumpDeployingSoldiers(sim, finished);
        const stillInside = sim.soldiers.some(
          (s) => s.alive && s.squadId === sq.id && s.buildingExit,
        );
        if (stillInside) {
          finished.awaitingExit = true;
          continue;
        }
      }
      sim.productionQueue.splice(i, 1);
      releaseDeployingSquad(sim, finished);
    }
  }

  // Step ALL AI Commanders (hostile enemies + any AI allies!)
  const aiInterval = sim.difficulty === 'legendary' ? 2.6 : sim.difficulty === 'hard' ? 3.2 : 4.0;
  // Ryan 23 Des: snapshot telemetri AI tiap 15 dtk game time (panel Log AI).
  if (!sim.sandboxMode && sim.timeAccumulator - (sim.aiTelemetryLastAt ?? -15) >= 15) {
    sim.aiTelemetryLastAt = sim.timeAccumulator;
    logAiFactionTelemetry(sim);
  }
  // Step ALL AI Commanders — max 1 AI commander decision per frame so multi-AI ticks never stack!
  let aiSteppedThisTick = false;
  for (const f of sim.factions) {
    if (sim.sandboxMode) break;
    if (f.isPlayer || f.eliminated) continue;
    f.aiDecisionTimer -= dt;
    if (f.aiDecisionTimer <= 0 && !aiSteppedThisTick) {
      f.aiDecisionTimer = aiInterval + detRandom() * 0.45;
      stepEnemyAI(sim, f);
      // Ryan 23 Des: koordinator gelombang berjalan bersama keputusan AI.
      stepAIAttackWaves(sim, f);
      aiSteppedThisTick = true;
    }
  }
  if (!sim.sandboxMode) {
    for (let fi = 0; fi < sim.factions.length; fi++) {
      const f = sim.factions[fi];
      if (f.isPlayer || f.eliminated) continue;
      if ((sim.tick + fi * 40) % 240 === 120) {
        stepAICityBuilder(sim, f);
        break;
      }
    }
  }

  const towns = _townsScratch;
  towns.length = 0;
  for (let fi = 0; fi < sim.factions.length; fi++) towns.push(sim.factions[fi].town);

  // Single-pass living-by-squad + members bucket (skips dead corpses; refreshed only if spawns added soldiers)
  const livingMembersBySquad = _livingMembersBySquadScratch;
  for (const arr of livingMembersBySquad.values()) {
    arr.length = 0;
    if (_livingMemberPool.length < 256) _livingMemberPool.push(arr);
  }
  livingMembersBySquad.clear();
  const livingBySquad = _livingBySquadScratch;
  livingBySquad.clear();
  if (sim !== _lastSoldierOwner || sim.soldiers.length !== _lastSoldierArrayLen) {
    _lastSoldierOwner = sim;
    _livingSoldiersScratch.length = 0;
    _livingSoldierByIdScratch.clear();
    for (let i = 0; i < sim.soldiers.length; i++) {
      const s = sim.soldiers[i];
      if (!s.alive) continue;
      _livingSoldiersScratch.push(s);
      _livingSoldierByIdScratch.set(s.id, s);
    }
    _lastSoldierOwner = sim;
  _lastSoldierArrayLen = sim.soldiers.length;
  }
  for (let i = 0; i < _livingSoldiersScratch.length; i++) {
    const s = _livingSoldiersScratch[i];
    if (!s.alive) continue;
    let list = livingMembersBySquad.get(s.squadId);
    if (!list) {
      list = _livingMemberPool.pop() ?? [];
      livingMembersBySquad.set(s.squadId, list);
    }
    list.push(s);
  }
  for (const [sqId, list] of livingMembersBySquad) {
    livingBySquad.set(sqId, list.length);
  }

  // Build per-tick cache of active targetable structures for O(active) zero-closure lookups.
  _activeTargetStructs.length = 0;
  for (let i = 0; i < sim.structures.length; i++) {
    const st = sim.structures[i];
    if (
      !st.ownerSide ||
      st.breached ||
      st.hp <= 0 ||
      st.isRepairing ||
      st.type === 'none' ||
      st.type === 'moat' ||
      st.type === 'bridge'
    ) {
      continue;
    }
    const ext = getStructureHalfExtents(st);
    _activeTargetStructs.push({
      st,
      x: st.x + (ext?.ox ?? 0),
      y: st.y + (ext?.oy ?? 0),
      teamId: teamBySide[st.ownerSide] ?? (st.ownerSide === 'attacker' ? 0 : 1),
      rangedHit: canRangedHitStructure(st.type),
    });
  }

  // Autonomous Squad Tactical Psychology & Role Brain (time-sliced per squad so squads never spike on 1 frame!):
  // - Evaluates local balance, casualties, squad trait courage, and faction army morale
  // - Retreats to home fortress when losing/low morale -> recovers morale & light HP -> guards or rejoins counter-attack!
  {
    const psyDt = 0.5 * sim.speedMultiplier;
    const MORALE_MAX_RATE = 8; // morale points per game-second
    const applyMorale = (sq: Squad, next: number) => {
      const maxStep = MORALE_MAX_RATE * 2 * psyDt;
      sq.morale = Math.max(
        5,
        Math.min(100, Math.max(sq.morale - maxStep, Math.min(sq.morale + maxStep, next))),
      );
    };
    _baseThreatByTeam.clear();
    const getBaseThreatForTeam = (teamId: number, ownTown: FortressBounds): Soldier | null => {
      const cached = _baseThreatByTeam.get(teamId);
      if (cached !== undefined) return cached;
      const thrR = 275;
      const thrR2 = thrR * thrR;
      const tcx = Math.floor(ownTown.centerX / CELL);
      const tcy = Math.floor(ownTown.centerY / CELL);
      const rCells = Math.ceil(thrR / CELL);
      const ty0 = Math.max(0, tcy - rCells);
      const ty1 = Math.min(gridCols - 1, tcy + rCells);
      const tx0 = Math.max(0, tcx - rCells);
      const tx1 = Math.min(gridCols - 1, tcx + rCells);
      let threat: Soldier | null = null;
      let bestD2 = thrR2;
      for (let ry = ty0; ry <= ty1; ry++) {
        const rowOff = ry * gridCols;
        for (let rx = tx0; rx <= tx1; rx++) {
          const b = _soldierBucketGrid[rowOff + rx];
          if (!b) continue;
          for (let j = 0; j < b.length; j++) {
            const cand = b[j];
            if (!cand.alive) continue;
            if ((teamBySide[cand.side] ?? (cand.side === 'attacker' ? 0 : 1)) === teamId) continue;
            const d2 = (cand.wx - ownTown.centerX) ** 2 + (cand.wy - ownTown.centerY) ** 2;
            if (d2 < bestD2) {
              bestD2 = d2;
              threat = cand;
            }
          }
        }
      }
      _baseThreatByTeam.set(teamId, threat);
      return threat;
    };
    for (let sqIdx = 0; sqIdx < sim.squads.length; sqIdx++) {
      if ((sim.tick + sqIdx) % 30 !== 0) continue;
      const sq = sim.squads[sqIdx];
      const alive = livingBySquad.get(sq.id) ?? 0;
      if (alive <= 0) continue;

      // Ryan 22 Des: per-unit retreat likelihood — unitStats.retreatChancePct
      // (override per unit) > textConfig.retreatChancePct global > 20. Dipakai
      // break/rally threshold di bawah; 0% → 6, 20% → 16, 100% → 56.
      const retreatPctSq = retreatChancePctFor(sim, sq.side, sq.unitType);
      // Ryan 23 Des: SKALA GIGIH — dulu 6 + pct×0.5 (20% → ambang 16) bikin skuad
      // sering jebol & perang kurang habis-habisan. Sekarang 4 + pct×0.3
      // (20% → ambang ~10, nyaris cuma jebol saat benar-benar hancur).
      const retreatBaseSq = 4 + retreatPctSq * 0.3;
      const ownFaction = getFaction(sim, sq.side);
      const ownTown = ownFaction.town;
      const armyMorale = ownFaction.morale;
      const moraleMods = ownFaction.teamId === sim.playerTeamId ? playerMoraleMods : enemyMoraleMods;
      const distToOwnTown = Math.hypot(sq.centerX - ownTown.centerX, sq.centerY - ownTown.centerY);
      const survivingRatio = alive / Math.max(1, sq.initialCount);

      // Ryan 24 Des: skuad produksi masih MENGELUARKAN prajurit (deploy_gather) —
      // diam di titik keluar barak/bengkel sampai lengkap. Lewati seluruh logika
      // moral/mundur/merge: korban "-50%" palsu saat prajurit belum lengkap tidak
      // boleh memicu merge/retreat dini. Pelepasan dilakukan releaseDeployingSquad.
      if (sq.aiMode === 'deploy_gather') {
        sq.stance = 'hold';
        sq.manualHold = false;
        sq.targetX = sq.centerX;
        sq.targetY = sq.centerY;
        continue;
      }

      // Estimate local enemy vs friendly presence within 165u
      let localAllies = 0;
      let localEnemies = 0;
      const sqTeam = teamBySide[sq.side] ?? (sq.side === 'attacker' ? 0 : 1);
      const scx = Math.floor(sq.centerX / CELL);
      const scy = Math.floor(sq.centerY / CELL);
      const sy0 = Math.max(0, scy - 6);
      const sy1 = Math.min(gridCols - 1, scy + 6);
      const sx0 = Math.max(0, scx - 6);
      const sx1 = Math.min(gridCols - 1, scx + 6);
      for (let ry = sy0; ry <= sy1; ry++) {
        const rowOff = ry * gridCols;
        for (let rx = sx0; rx <= sx1; rx++) {
          const b = _soldierBucketGrid[rowOff + rx];
          if (!b) continue;
          for (let j = 0; j < b.length; j++) {
            const other = b[j];
            if (!other.alive) continue;
            const dxw = other.wx - sq.centerX;
            const dyw = other.wy - sq.centerY;
            if (dxw * dxw + dyw * dyw > 165 * 165) continue;
            if ((teamBySide[other.side] ?? (other.side === 'attacker' ? 0 : 1)) !== sqTeam) localEnemies++;
            else localAllies++;
          }
        }
      }

      // "20m x 20m" local support footprint around this squad (10m half-side
      // each axis): is there ANY other living friendly squad's soldier here?
      // Retreat/pull-back decisions must not be driven by this one squad's
      // head-count alone — if another friendly squad is still nearby, hold the line.
      const SUPPORT_HALF_WORLD = 10 / WORLD_UNIT_METERS;
      let hasNearbyFriendlySquad = false;
      {
        const minX = sq.centerX - SUPPORT_HALF_WORLD;
        const maxX = sq.centerX + SUPPORT_HALF_WORLD;
        const minY = sq.centerY - SUPPORT_HALF_WORLD;
        const maxY = sq.centerY + SUPPORT_HALF_WORLD;
        const c0x = Math.max(0, Math.floor(minX / CELL));
        const c1x = Math.min(gridCols - 1, Math.floor(maxX / CELL));
        const c0y = Math.max(0, Math.floor(minY / CELL));
        const c1y = Math.min(gridCols - 1, Math.floor(maxY / CELL));
        for (let cyc = c0y; cyc <= c1y && !hasNearbyFriendlySquad; cyc++) {
          const rowOff = cyc * gridCols;
          for (let cxc = c0x; cxc <= c1x && !hasNearbyFriendlySquad; cxc++) {
            const b = _soldierBucketGrid[rowOff + cxc];
            if (!b) continue;
            for (let j = 0; j < b.length; j++) {
              const other = b[j];
              if (!other.alive || other.squadId === sq.id) continue;
              if ((teamBySide[other.side] ?? (other.side === 'attacker' ? 0 : 1)) !== sqTeam) continue;
              if (other.wx >= minX && other.wx <= maxX && other.wy >= minY && other.wy <= maxY) {
                hasNearbyFriendlySquad = true;
                break;
              }
            }
          }
        }
      }

      // Count other LIVING friendly/allied squads fighting nearby (comradery source)
      let nearbyFriendlySquads = 0;
      for (const other of sim.squads) {
        if (other.id === sq.id || isHostile(sim, other.side, sq.side)) continue;
        if ((livingBySquad.get(other.id) ?? 0) <= 0) continue;
        const d2 = (other.centerX - sq.centerX) ** 2 + (other.centerY - sq.centerY) ** 2;
        if (d2 < 210 * 210) nearbyFriendlySquads++;
      }
      sq.nearbyFriendlySquads = nearbyFriendlySquads;

      // Check if own fortress / rear farms are currently threatened (O(1) spatial grid, cached per team)
      const baseThreat = getBaseThreatForTeam(sqTeam, ownTown);

      // Update squad morale (own fortress recovery radius = 250u, and the
      // squad's rally/regroup point counts as a safe recovery spot too).
      const nearRetreatPoint =
        sq.aiMode === 'retreat_recover' &&
        sq.retreatX !== undefined &&
        sq.retreatY !== undefined &&
        Math.hypot(sq.centerX - sq.retreatX, sq.centerY - sq.retreatY) <= 80;
      if (
        (distToOwnTown < 250 || nearRetreatPoint) &&
        localEnemies <= Math.max(2, localAllies * 0.85)
      ) {
        // Recovering in safety near home fortress
        applyMorale(sq, sq.morale + 15 * psyDt);
        if (sq.aiMode === 'retreat_recover') {
          // Light field bandaging while resting at home fortress
          const sqMembersHeal = livingMembersBySquad.get(sq.id);
          if (sqMembersHeal) {
            for (let i = 0; i < sqMembersHeal.length; i++) {
              const s = sqMembersHeal[i];
              if (s.alive && s.hp < s.maxHp) {
                s.hp = Math.min(s.maxHp, s.hp + 3.8 * psyDt);
              }
            }
          }
        }
      } else {
        const baseline = Math.max(18, Math.min(96, armyMorale + sq.courage));
        let delta = (baseline - sq.morale) * 0.14;
        if (localEnemies > localAllies * 1.35) delta -= 12;
        if (localEnemies > localAllies * 1.9) delta -= 12;
        if (survivingRatio < 0.65) delta -= (0.65 - survivingRatio) * 28;
        applyMorale(sq, sq.morale + delta * psyDt);
      }

      // Comradery: standing shoulder-to-shoulder with other friendly squads steadies
      // nerves (morale slowly recovers) and quickens the advance (speed), scaling with
      // how many friendly groups are nearby. Multiplier capped at ~1.18.
      const comradeMult = 1 + Math.min(0.18, nearbyFriendlySquads * 0.045);
      sq.allyComradeBonus = comradeMult;
      if (nearbyFriendlySquads >= 1) {
        applyMorale(sq, sq.morale + Math.min(6, nearbyFriendlySquads * 1.5) * psyDt);
      }

      // Rally: a broken / scared squad that runs into a solid friendly force snaps back —
      // morale jumps, it regroups and returns to the attack instead of fleeing all the way home.
      {
        const rallyBreak = Math.max(8, Math.min(72, retreatBaseSq + moraleMods.retreatBias - sq.courage * 0.7));
        const scared = sq.morale < rallyBreak || sq.aiMode === 'retreat_recover';
        if (
          nearbyFriendlySquads >= 2 &&
          localEnemies <= localAllies * 1.4 &&
          scared &&
          !(sq.aiMode === 'retreat_recover' && sq.manualRetreat)
        ) {
          applyMorale(sq, sq.morale + 12);
          if (sq.aiMode === 'retreat_recover') {
            if (!hasNearbyFriendlySquad) {
              // Cooldown 30 dtk game time sejak terakhir mundur: sekali skuad
              // memutuskan mundur karena ngeper, dia tetap mundur dulu — tidak
              // langsung balik menyerang sedetik kemudian lalu ngeper lagi.
              if (sim.timeAccumulator - (sq.lastRetreatAt ?? -999) < 30) continue;
              // Jangan tarik balik skuad yang sudah hancur (korban >64%): dia
              // butuh pulih di benteng, bukan langsung maju lagi.
              if (survivingRatio < 0.36) continue;
            }
            sq.manualRetreat = false;
            sq.aiMode = sq.role === 'attack' ? 'advance' : 'defend_base';
            sq.stance = 'attack';
            sq.waveStaging = false; // Ryan 23 Des: snap-back membersihkan flag staging yang nyangkut.
            sq.lastRallyAt = sim.timeAccumulator;
            sq.attackTargetSquadId = undefined;
            sq.attackTargetStructId = undefined;
            if (baseThreat) {
              sq.targetX = baseThreat.wx;
              sq.targetY = baseThreat.wy;
            } else {
              pickAutonomousAttackTarget(sim, sq, livingBySquad);
            }
            if (sq.side === 'attacker') {
              pushBattleLog(sim, `${sq.name} bersatu dengan kawan dan kembali menyerang!`, 'info');
            }
          }
        }
      }

      if (sq.manualHold) {
        // Ryan 23 Des: PELEPASAN OTOMATIS SKUAD AI yang hold di bendera kumpul
        // (rally_ready). Blok manualHold ini berada SEBELUM branch rally_ready
        // di bawah — semua skuad rally_ready memegang manualHold=true sehingga
        // tanpa pelepasan di sini skuad AI parkir SELAMANYA di rumah (AI tidak
        // punya tombol "Serang" di bendera seperti pemain).
        if (!ownFaction.isPlayer && sq.aiMode === 'rally_ready') {
          if (baseThreat) {
            // Musuh menjarah kota sendiri: intercept walau masih menunggu.
            pushAiDebugLog(sim, `${sq.side}: ${sq.name} hentikan tunggu di bendera — intercept penjarah kota!`);
            sq.stance = 'attack';
            sq.manualHold = false;
            sq.waveStaging = false;
            sq.attackTargetSquadId = undefined;
            sq.attackTargetStructId = undefined;
            sq.targetX = baseThreat.wx;
            sq.targetY = baseThreat.wy;
            continue;
          }
          const heldAtFlag = sim.timeAccumulator - (sq.lastRallyAt ?? sim.timeAccumulator);
          if (sq.morale >= 70 || heldAtFlag >= 30) {
            if (sq.role === 'rally') sq.role = 'attack'; // skuad lama (sebelum fix) yang role-nya sudah tertimpa
            pushAiDebugLog(
              sim,
              `${sq.side}: ${sq.name} pulih di bendera (${sq.morale >= 70 ? 'moral ok' : `tunggu ${Math.round(heldAtFlag)}dtk`}) — MAJU LAGI!`,
            );
            sq.aiMode = 'advance';
            sq.stance = 'attack';
            sq.manualHold = false;
            sq.waveStaging = false;
            sq.lastRallyAt = sim.timeAccumulator;
            sq.attackTargetSquadId = undefined;
            sq.attackTargetStructId = undefined;
            pickAutonomousAttackTarget(sim, sq, livingBySquad);
            continue;
          }
        }
        sq.stance = 'hold';
        sq.targetX = sq.centerX;
        sq.targetY = sq.centerY;
        continue;
      }

      // 1. Trigger autonomous retreat if losing or broken while away from home fortress (> 245u)
      // Ryan 19 Des: threshold dari slider "Kemungkinan Mundur" (default 20% =
      // moral ekstrim saja). overwhelmed-by-numbers juga di tengik: butuh odds
      // jauh lebih buruk + korban besar, bukan sekadar 1.7× dan <74% hidup.
      const breakThreshold = Math.max(8, Math.min(72, retreatBaseSq + moraleMods.retreatBias - sq.courage * 0.7));
      // Ryan 23 Des: mundur akibat kalah jumlah jauh lebih ekstrem — butuh 12+
      // musuh lokal, odds ≥ ~4×, DAN korban >60%. Dulu 10 musuh / 3× / 45%.
      const oddsGate = 4.4 - retreatPctSq * 0.02; // 20% → 4.0×, 100% → 2.4×
      const outnumberedBadly = localEnemies >= 12 && localEnemies > localAllies * oddsGate && survivingRatio < 0.4;
      const shattered = survivingRatio < 0.28 && localEnemies > 5;
      // Commitment window 15 dtk setelah rally snap-back: skuad yang baru saja
      // kembali menyerang tidak langsung ngeper lagi oleh fluktuasi moral/odds
      // sesaat — kecuali benar-benar hancur (shattered).
      const rallyCommit = sim.timeAccumulator - (sq.lastRallyAt ?? -999) < 15;
      if (
        !sim.sandboxMode &&
        sq.aiMode !== 'retreat_recover' &&
        sq.aiMode !== 'merge_seek' &&
        distToOwnTown > 245 &&
        !hasNearbyFriendlySquad &&
        (shattered || (!rallyCommit && (sq.morale < breakThreshold || outnumberedBadly)))
      ) {
        sq.aiMode = 'retreat_recover';
        sq.lastRetreatAt = sim.timeAccumulator;
        sq.stance = 'retreat';
        sq.autoRetreatRally = false;
        sq.manualRetreat = false;
        sq.waveStaging = false; // Ryan 23 Des: skuad pulang tidak membawa flag staging.
        sq.attackTargetSquadId = undefined;
        sq.attackTargetStructId = undefined;
        const rally = getSquadRegroupPoint(sim, sq);
        if (sq.role === 'attack') {
          sq.guardX = rally.x;
          sq.guardY = rally.y;
        }
        sq.retreatX = rally.x;
        sq.retreatY = rally.y;
        sq.targetX = rally.x;
        sq.targetY = rally.y;
        if (sq.side === 'attacker' && sim.timeAccumulator - sim.lastRetreatLogAt > 7) {
          sim.lastRetreatLogAt = sim.timeAccumulator;
          pushBattleLog(
            sim,
            `${sq.name} (${sq.traitLabel}) terdesak — mundur ke titik kumpul untuk memulihkan moral!`,
            'alert',
          );
        }
        continue;
      }

      // 2. While retreating / recovering at the rally point ("tempat kumpul")
      if (sq.aiMode === 'retreat_recover') {
        if (hasNearbyFriendlySquad && !sq.manualRetreat) {
          // A friendly squad is nearby (within the 20m x 20m support box):
          // stop retreating and rejoin the fight instead of running home.
          sq.lastRallyAt = sim.timeAccumulator;
          sq.waveStaging = false;
          sq.attackTargetSquadId = undefined;
          sq.attackTargetStructId = undefined;
          if (baseThreat) {
            sq.aiMode = 'defend_base';
            sq.stance = 'attack';
            sq.targetX = baseThreat.wx;
            sq.targetY = baseThreat.wy;
          } else if (sq.role === 'attack') {
            sq.aiMode = 'advance';
            sq.stance = 'attack';
            pickAutonomousAttackTarget(sim, sq, livingBySquad);
            if (sq.side === 'attacker') {
              pushBattleLog(sim, `${sq.name} melihat kawan di dekatnya — berhenti mundur dan kembali menyerang!`, 'info');
            }
          } else {
            sq.aiMode = 'defend_base';
            sq.stance = 'hold';
            sq.targetX = sq.guardX;
            sq.targetY = sq.guardY;
          }
          continue;
        }
        const retreatGoalX = sq.retreatX ?? sq.guardX;
        const retreatGoalY = sq.retreatY ?? sq.guardY;
        const distToRetreatGoal = Math.hypot(sq.centerX - retreatGoalX, sq.centerY - retreatGoalY);
        if (distToRetreatGoal > 36) {
          sq.stance = 'retreat';
          sq.targetX = retreatGoalX;
          sq.targetY = retreatGoalY;
        } else if (sq.morale >= 70) {
          // Recovered! Guard threatened fortress or rejoin counter-attack wave
          sq.lastRallyAt = sim.timeAccumulator;
          sq.manualRetreat = false;
          if (baseThreat) {
            sq.aiMode = 'defend_base';
            sq.stance = 'attack';
            sq.targetX = baseThreat.wx;
            sq.targetY = baseThreat.wy;
          } else if (sq.role === 'attack') {
            sq.aiMode = 'advance';
            sq.stance = 'attack';
            pickAutonomousAttackTarget(sim, sq, livingBySquad);
            if (sq.side === 'attacker') {
              pushBattleLog(sim, `${sq.name} pulih di titik kumpul dan kembali menyerang balik!`, 'info');
            }
          } else {
            sq.aiMode = 'defend_base';
            sq.stance = 'hold';
            sq.targetX = sq.guardX;
            sq.targetY = sq.guardY;
          }
        } else {
          sq.stance = 'hold';
          sq.targetX = retreatGoalX;
          sq.targetY = retreatGoalY;
        }
        continue;
      }

      // 2a. Depleted advance squad: auto-merge into the nearest BIGGER same-type
      // squad, or fall back to the rally point if none exists (Ryan 18 Des:
      // no button — automatic). Only for attacking squads; morale retreat,
      // rally and guard orders take precedence (their branches continued above).
      // Ryan 23 Des: commit window 25 dtk setelah pelepasan dari bendera —
      // skuad yang baru dilepas TIDAK BOLEH langsung di-yank aturan 50% ini.
      // Dulu: "MAJU LAGI" → 2 dtk kemudian "habis — pulang regroup" berulang
      // tiap beberapa detik tanpa skuad itu pernah sampai medan tempur.
      const releaseCommit = sim.timeAccumulator - (sq.lastRallyAt ?? -999) < 25;
      if (
        sq.aiMode === 'advance' &&
        !sq.manualHold &&
        alive > 0 &&
        alive < sq.initialCount * 0.5 &&
        !releaseCommit &&
        !hasNearbyFriendlySquad
      ) {
        const partner = findMergePartner(sim, sq, alive, livingBySquad);
        if (partner) {
          sq.aiMode = 'merge_seek';
          sq.mergeTargetSquadId = partner.id;
          sq.stance = 'hold';
          sq.manualHold = false;
          sq.attackTargetSquadId = undefined;
          sq.attackTargetStructId = undefined;
          sq.targetX = partner.centerX;
          sq.targetY = partner.centerY;
          pushBattleLog(sim, `${sq.name} tinggal ${alive}/${sq.initialCount} — mencari ${partner.name} untuk bergabung!`, 'info');
        } else if (!sim.sandboxMode) {
          if (distToOwnTown < 260) {
            // Ryan 23 Des: sudah di rumah & tidak ada partner merge — jadikan
            // GARNISUN benteng (defend_base tetap intercept musuh ±275u),
            // jangan parkir di bendera lalu di-lepas-pulang berulang.
            sq.aiMode = 'defend_base';
            sq.stance = 'hold';
            sq.manualHold = false;
            sq.waveStaging = false;
            sq.targetX = sq.guardX;
            sq.targetY = sq.guardY;
            pushAiDebugLog(sim, `${sq.side}: ${sq.name} habis (${alive}/${sq.initialCount}) tanpa partner — jaga benteng.`);
          } else {
            fallbackSquadToRally(sim, sq, alive);
            pushAiDebugLog(sim, `${sq.side}: ${sq.name} habis (${alive}/${sq.initialCount}) — pulang regroup, nanti dilepas lagi.`);
          }
        }
      }

      // 2b. Rally Gather -> Rally Ready (only lock ready once BOTH center AND living soldiers arrive near flag)
      if (sq.aiMode === 'rally_gather') {
        if (sq.autoRetreatRally && hasNearbyFriendlySquad) {
          // A depleted squad auto-falling back to rally saw friendly squads nearby:
          // stop retreating and rejoin the fight instead of running to the flag.
          sq.autoRetreatRally = false;
          sq.lastRallyAt = sim.timeAccumulator;
          sq.waveStaging = false;
          sq.attackTargetSquadId = undefined;
          sq.attackTargetStructId = undefined;
          if (baseThreat) {
            sq.aiMode = 'defend_base';
            sq.stance = 'attack';
            sq.targetX = baseThreat.wx;
            sq.targetY = baseThreat.wy;
          } else if (sq.role === 'attack') {
            sq.aiMode = 'advance';
            sq.stance = 'attack';
            pickAutonomousAttackTarget(sim, sq, livingBySquad);
          } else {
            sq.aiMode = 'defend_base';
            sq.stance = 'hold';
            sq.targetX = sq.guardX;
            sq.targetY = sq.guardY;
          }
          continue;
        }
        sq.stance = 'hold';
        const distToSlot = Math.hypot(sq.centerX - sq.targetX, sq.centerY - sq.targetY);
        // Ready once the center is at the slot and at least 80% of the living
        // squad has arrived — one straggler stuck at the gate must not veto
        // the whole squad (and the Serang button) forever. The arrival radius
        // scales with formation size: an 80-man cohort (~65u wide) must not be
        // judged by the same 52u ring as a 12-man scout band.
        if (distToSlot <= 24) {
          let livingSoldiers = 0;
          let nearSoldiers = 0;
          const arriveR = 44 + Math.sqrt(Math.max(1, sq.initialCount)) * 3.2;
          const arriveR2 = arriveR * arriveR;
          const sqMembersArr = livingMembersBySquad.get(sq.id);
          if (sqMembersArr) {
            for (let i = 0; i < sqMembersArr.length; i++) {
              const m = sqMembersArr[i];
              if (!m.alive) continue;
              livingSoldiers++;
              const d2 = (m.wx - sq.targetX) ** 2 + (m.wy - sq.targetY) ** 2;
              if (d2 <= arriveR2) nearSoldiers++;
            }
          }
          if (livingSoldiers > 0 && nearSoldiers >= Math.ceil(livingSoldiers * 0.8)) {
            sq.aiMode = 'rally_ready';
            sq.stance = 'hold';
            sq.manualHold = true;
            sq.autoRetreatRally = false;
            // Anchor timer tunggu-di-bendera (dipakai pelepasan otomatis AI di bawah).
            sq.lastRallyAt = sim.timeAccumulator;
            sq.targetX = sq.centerX;
            sq.targetY = sq.centerY;
          }
        }
        continue;
      }

      if (sq.aiMode === 'rally_ready') {
        // Ryan 23 Des: AI tidak punya tombol "Serang" di bendera — skuad AI yang
        // sudah berkumpul HARUS dilepas otomatis, jangan parkir selamanya.
        // Lepas saat moral pulih (≥76, aturan sama dengan retreat_recover) atau
        // setelah menunggu ≥30 dtk game time. Pemain tetap pegang kendali penuh.
        // Ancaman di kota sendiri selalu diintercept walau masih menunggu.
        if (!ownFaction.isPlayer) {
          if (baseThreat) {
            pushAiDebugLog(sim, `${sq.side}: ${sq.name} hentikan tunggu di bendera — intercept penjarah kota!`);
            sq.stance = 'attack';
            sq.manualHold = false;
            sq.waveStaging = false;
            sq.attackTargetSquadId = undefined;
            sq.attackTargetStructId = undefined;
            sq.targetX = baseThreat.wx;
            sq.targetY = baseThreat.wy;
            continue;
          }
          const heldAtFlag = sim.timeAccumulator - (sq.lastRallyAt ?? sim.timeAccumulator);
          if (sq.morale >= 70 || heldAtFlag >= 30) {
            if (sq.role === 'rally') sq.role = 'attack'; // skuad lama (sebelum fix) yang role-nya sudah tertimpa
            pushAiDebugLog(
              sim,
              `${sq.side}: ${sq.name} pulih di bendera (${sq.morale >= 70 ? 'moral ok' : `tunggu ${Math.round(heldAtFlag)}dtk`}) — MAJU LAGI!`,
            );
            sq.aiMode = 'advance';
            sq.stance = 'attack';
            sq.manualHold = false;
            sq.waveStaging = false;
            sq.lastRallyAt = sim.timeAccumulator;
            sq.attackTargetSquadId = undefined;
            sq.attackTargetStructId = undefined;
            pickAutonomousAttackTarget(sim, sq, livingBySquad);
            continue;
          }
        }
        sq.stance = 'hold';
        sq.manualHold = true;
        continue;
      }

      // 2c. Merge Seek: march to the partner squad; merge on arrival.
      if (sq.aiMode === 'merge_seek') {
        sq.stance = 'hold';
        const partner = sim.squads.find((q) => q.id === sq.mergeTargetSquadId);
        const partnerAlive = partner ? (livingBySquad.get(partner.id) ?? 0) : 0;
        if (!partner || partnerAlive <= 0) {
          // Partner gone: look for another bigger same-type squad, else rally point.
          sq.mergeTargetSquadId = undefined;
          const next = alive > 0 ? findMergePartner(sim, sq, alive, livingBySquad) : null;
          if (next) {
            sq.mergeTargetSquadId = next.id;
            sq.targetX = next.centerX;
            sq.targetY = next.centerY;
          } else {
            fallbackSquadToRally(sim, sq, alive);
          }
        } else {
          sq.targetX = partner.centerX;
          sq.targetY = partner.centerY;
          if (Math.hypot(sq.centerX - partner.centerX, sq.centerY - partner.centerY) <= 48) {
            mergeSquadInto(sim, sq, partner);
          }
        }
        continue;
      }

      // 3. Defend Base mode: intercept enemies approaching walls/farms, otherwise hold guard post
      if (sq.aiMode === 'defend_base') {
        if (baseThreat) {
          sq.stance = 'attack';
          sq.attackTargetSquadId = undefined;
          sq.attackTargetStructId = undefined;
          sq.targetX = baseThreat.wx;
          sq.targetY = baseThreat.wy;
        } else {
          sq.stance = 'hold';
          sq.attackTargetSquadId = undefined;
          sq.attackTargetStructId = undefined;
          sq.targetX = sq.guardX;
          sq.targetY = sq.guardY;
        }
        continue;
      }

      // 4. Advance mode: ensure attacking squads keep pressing autonomously
      if (sq.aiMode === 'advance' && sq.stance !== 'attack') {
        sq.stance = 'attack';
        pickAutonomousAttackTarget(sim, sq, livingBySquad);
      }
    }
  }

  // Commander banner & tactical anchor updates (leashed to living troops + standard-bearer handoff)
  let squadAstarBudget = 2;
  let astarCallBudget = 16;
  let astarDeadlineMs = 0;
  const consumeAstarBudget = (isSquad: boolean, urgent = false): boolean => {
    if (sim.deterministicMode) {
      if (!urgent && astarCallBudget <= 0) return false;
      astarCallBudget--;
    } else {
      const nowMs = performance.now();
      if (astarDeadlineMs === 0) {
        astarDeadlineMs = nowMs + 0.85; // strict <0.85ms A* ceiling per frame!
      } else if (!urgent && nowMs >= astarDeadlineMs) {
        return false;
      }
    }
    if (isSquad) {
      if (!urgent && squadAstarBudget <= 0) return false;
      squadAstarBudget--;
    }
    return true;
  };
  for (let sqIdx = 0; sqIdx < sim.squads.length; sqIdx++) {
    const sq = sim.squads[sqIdx];
    const members = livingMembersBySquad.get(sq.id) ?? [];
    if (members.length === 0) {
      sq.bannerSoldierId = -1;
      continue;
    }

    let sumX = 0;
    let sumY = 0;
    let sumOffX = 0;
    let sumOffY = 0;
    let fightingCount = 0;
    let hasLivingBearer = false;
    for (let i = 0; i < members.length; i++) {
      const m = members[i];
      sumX += m.wx;
      sumY += m.wy;
      sumOffX += m.offsetX;
      sumOffY += m.offsetY;
      if (m.animState === 'attack') fightingCount++;
      if (m.id === sq.bannerSoldierId) hasLivingBearer = true;
    }
    const maxCoord = sim.landscape.worldSize - 65;
    const avgX = sumX / members.length;
    const avgY = sumY / members.length;
    const rawAnchorX = Math.max(65, Math.min(maxCoord, avgX - sumOffX / members.length));
    const rawAnchorY = Math.max(65, Math.min(maxCoord, avgY - sumOffY / members.length));
    // If a split squad's midpoint lands inside a building, shift it cleanly to the right/open side by building width!
    const clearAnchor = shiftCenterClearOfBuildings(
      sim.obstacleGrid,
      rawAnchorX,
      rawAnchorY,
      14,
      sq.side,
      sq.targetX,
      sq.targetY,
    );
    const anchorX = clearAnchor.x;
    const anchorY = clearAnchor.y;
    if (sq.centerX < 0 || sq.centerY < 0 || (sq.isScoutSquad && sq.role === 'defend' && sq.stance === 'hold')) {
      sq.centerX = anchorX;
      sq.centerY = anchorY;
    }

    if (!hasLivingBearer) {
      let bestId = members[0].id;
      let bestD2 = Infinity;
      for (let i = 0; i < members.length; i++) {
        const m = members[i];
        const d2 = (m.wx - avgX) ** 2 + (m.wy - avgY) ** 2;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestId = m.id;
        }
      }
      sq.bannerSoldierId = bestId;
    }

    sq.targetX = Math.max(65, Math.min(maxCoord, sq.targetX));
    sq.targetY = Math.max(65, Math.min(maxCoord, sq.targetY));

    if (sq.orderMoveTimer && sq.orderMoveTimer > 0) {
      sq.orderMoveTimer = Math.max(0, sq.orderMoveTimer - dt);
    }
    const def = UNIT_DEFINITIONS[sq.unitType];
    const leashDist = Math.hypot(sq.centerX - anchorX, sq.centerY - anchorY);
    const activeMarchOrder = (sq.orderMoveTimer ?? 0) > 0;
    const inHeavyCombat =
      !activeMarchOrder && fightingCount > members.length * 0.3 && sq.stance !== 'retreat';
    const nearWallPerimeter = towns.some(
      (ring) =>
        (sq.centerX > ring.minX - 38 &&
          sq.centerX < ring.maxX + 38 &&
          sq.centerY > ring.minY - 38 &&
          sq.centerY < ring.maxY + 38) &&
        !(
          sq.centerX > ring.minX + 32 &&
          sq.centerX < ring.maxX - 32 &&
          sq.centerY > ring.minY + 32 &&
          sq.centerY < ring.maxY - 32
        ),
    );
    // Compute / refresh cached Grid A* path around palisades, walls, and building clusters
    const distToGoal = Math.hypot(sq.targetX - sq.centerX, sq.targetY - sq.centerY);
    if (distToGoal > 18) {
      const targetMoved =
        sq.pathTargetX === undefined ||
        sq.pathTargetY === undefined ||
        Math.hypot(sq.targetX - sq.pathTargetX, sq.targetY - sq.pathTargetY) > 24;
      const navChanged = sq.pathNavVersion !== sim.navVersion;
      const timerDue = sim.timeAccumulator >= (sq.pathRecomputeAt ?? 0);
      const curWpBlocked =
        sq.waypoints && sq.waypoints.length > 0
          ? !hasClearNavLine(
              sim.navGrid,
              sq.side,
              sq.centerX,
              sq.centerY,
              sq.waypoints[0].x,
              sq.waypoints[0].y,
              sq.waypoints.length === 1,
            )
          : true;
      const needsPath =
        !sq.waypoints ||
        sq.waypoints.length === 0 ||
        targetMoved ||
        navChanged ||
        (timerDue && curWpBlocked);

      if (needsPath) {
        const urgentSquadPath = !sq.waypoints || sq.waypoints.length === 0;
        if (consumeAstarBudget(true, urgentSquadPath)) {
          sq.waypoints = findGateFirstNavPath(
            sim,
            sq.side,
            sq.centerX,
            sq.centerY,
            sq.targetX,
            sq.targetY,
          );
          sq.pathTargetX = sq.targetX;
          sq.pathTargetY = sq.targetY;
          sq.pathNavVersion = sim.navVersion;
          sq.pathRecomputeAt = sim.timeAccumulator + 1.8 + (sq.id.charCodeAt(sq.id.length - 1) % 7) * 0.16;
        }
      }

      // Advance waypoints only when reached OR when BOTH nav-grid (with margin) and exact building check are clear to wp1
      while (sq.waypoints && sq.waypoints.length > 1) {
        const wp0 = sq.waypoints[0];
        const wp1 = sq.waypoints[1];
        const d0 = Math.hypot(wp0.x - sq.centerX, wp0.y - sq.centerY);
        const canSkip =
          d0 < 16 ||
          (d0 < 64 &&
            hasClearNavLine(
              sim.navGrid,
              sq.side,
              sq.centerX,
              sq.centerY,
              wp1.x,
              wp1.y,
              sq.waypoints.length === 2,
              5.5,
            ) &&
            !steerAroundBlockingBuilding(
              sim.obstacleGrid,
              sq.centerX,
              sq.centerY,
              wp1.x,
              wp1.y,
              def.category === 'siege' ? 7 : 9,
              sq.side,
              sq.attackTargetStructId,
            ).blocked);
        if (canSkip) {
          sq.recentCornerWp = { x: wp0.x, y: wp0.y, until: sim.timeAccumulator + 3.8 };
          sq.waypoints.shift();
        } else {
          break;
        }
      }
    } else {
      sq.waypoints = undefined;
    }

    const activeWp = sq.waypoints && sq.waypoints.length > 0 ? sq.waypoints[0] : { x: sq.targetX, y: sq.targetY };
    const hasDetourWp = Boolean(sq.waypoints && sq.waypoints.length > 1);
    // Cavalry keeps the tight 48u leash even with detour waypoints: its horses
    // lose time arcing through the gate funnel (minimum turning radius) while
    // the center races ahead at full speed, so with the loose 88u leash the
    // squad strings out over ~170u and the horses look like they circle the
    // gate. With 48u the center crawls at 0.22x once the horses trail >48u
    // and they close the gap at ~7 u/s, so the squad transits together.
    const maxLeash =
      def.category === 'cavalry'
        ? 48
        : nearWallPerimeter || activeMarchOrder || clearAnchor.shifted || hasDetourWp
          ? 88
          : 48;

    const prevCenterX = sq.centerX;
    const prevCenterY = sq.centerY;
    if (inHeavyCombat) {
      sq.centerLeg = undefined;
      // Only pull squad center back to soldiers during heavy melee combat
      const pull = Math.min(1, dt * 2.5);
      const pulled = resolveObstacleCollision(
        sim.obstacleGrid,
        sq.centerX + (anchorX - sq.centerX) * pull,
        sq.centerY + (anchorY - sq.centerY) * pull,
        def.category === 'siege' ? 4.2 : 2.0,
        sq.side,
        0,
        undefined,
        undefined,
        sq.centerX,
        sq.centerY,
      );
      const safeCenter = shiftCenterClearOfBuildings(
        sim.obstacleGrid,
        pulled.x,
        pulled.y,
        12,
        sq.side,
        activeWp.x,
        activeWp.y,
      );
      sq.centerX = Math.max(65, Math.min(maxCoord, safeCenter.x));
      sq.centerY = Math.max(65, Math.min(maxCoord, safeCenter.y));
    } else {
      const gateSteered =
        def.category !== 'siege' && !hasDetourWp
          ? getBreachOrGateSteer(
              sim.structures,
              towns,
              sq.centerX,
              sq.centerY,
              activeWp.x,
              activeWp.y,
              sq.side,
              sim.obstacleGrid.teamBySide,
            )
          : { tx: activeWp.x, ty: activeWp.y };

      const steered = steerAroundBlockingBuilding(
        sim.obstacleGrid,
        sq.centerX,
        sq.centerY,
        gateSteered.tx,
        gateSteered.ty,
        def.category === 'siege' ? 6 : 8,
        sq.side,
        sq.attackTargetStructId,
      );

      const cdx = steered.tx - sq.centerX;
      const cdy = steered.ty - sq.centerY;
      const cDist = Math.hypot(cdx, cdy);
      if (cDist > 2) {
        const retreatBoost = sq.stance === 'retreat' ? 1.2 : 1.0;
        // Only throttle squad center when troops lag BEHIND it. Never sprint the
        // center faster than the soldiers' own cruise speed: the old 1.35×
        // "anchorAhead" boost (0.72×1.35 = 0.972×) outran the 0.78× soldier
        // cruise, so any straggler could never catch up.
        const anchorAhead = (anchorX - sq.centerX) * cdx + (anchorY - sq.centerY) * cdy > 0;
        const leashThrottle = anchorAhead
          ? 1.0
          : leashDist > maxLeash
            ? 0.22
            : leashDist > maxLeash * 0.78
              ? 0.65
              : 1.0;
        // Formation pace matches the soldier cruise scale (0.78 × 0.25 × speed)
        // so every unit type actually advances at its declared movement speed.
        const cmdSpd =
          def.stats.speed * 0.78 * 0.25 * mods.speedMult * retreatBoost * leashThrottle *
          (sq.allyComradeBonus ?? 1) *
          roadSpeedFactorAt(sim, sq.centerX, sq.centerY);
        const step = Math.min(cDist, cmdSpd * dt);
        const clearAhead =
          Math.abs(steered.tx - gateSteered.tx) <= 0.5 &&
          Math.abs(steered.ty - gateSteered.ty) <= 0.5 &&
          hasClearNavLine(sim.navGrid, sq.side, sq.centerX, sq.centerY, activeWp.x, activeWp.y, true, 12);
        let moveCx: number;
        let moveCy: number;
        if (!clearAhead) {
          sq.centerLeg = undefined;
          moveCx = cdx / cDist;
          moveCy = cdy / cDist;
        } else {
          const legAngle = advanceMoveLeg(
            sq.centerX,
            sq.centerY,
            cdx,
            cdy,
            minLegForUnitType(sq.unitType),
            (sq.centerLeg ??= {}),
          );
          moveCx = _facing8Cos[legAngle];
          moveCy = _facing8Sin[legAngle];
        }
        const next = resolveObstacleCollision(
          sim.obstacleGrid,
          sq.centerX + moveCx * step,
          sq.centerY + moveCy * step,
          def.category === 'siege' ? 4.2 : 2.0,
          sq.side,
          1,
          cdx,
          cdy,
          sq.centerX,
          sq.centerY,
        );
        if (next.hitStructure !== null) sq.centerLeg = undefined;
        const safeNext = shiftCenterClearOfBuildings(
          sim.obstacleGrid,
          next.x,
          next.y,
          10,
          sq.side,
          activeWp.x,
          activeWp.y,
        );
        sq.centerX = Math.max(65, Math.min(maxCoord, safeNext.x));
        sq.centerY = Math.max(65, Math.min(maxCoord, safeNext.y));
      } else {
        sq.centerLeg = undefined;
        if (sq.stance === 'retreat') {
          sq.stance = 'hold';
        }
      }
    }
    sq.centerVx = (sq.centerX - prevCenterX) / Math.max(dt, 1e-4);
    sq.centerVy = (sq.centerY - prevCenterY) / Math.max(dt, 1e-4);

    // --- Squad-center stuck monitor (rally / merge marches only) ---
    // A center that cannot progress toward a distant destination used to sit
    // forever until the player moved the rally point (steer pin, dead-end
    // path, unreachable flag). Detect it and recover automatically instead.
    if (
      (sq.aiMode === 'rally_gather' || sq.aiMode === 'merge_seek') &&
      !inHeavyCombat &&
      sq.stance !== 'retreat'
    ) {
      const stuckGoalDist = Math.hypot(sq.targetX - sq.centerX, sq.targetY - sq.centerY);
      if (stuckGoalDist > 24) {
        const now = sim.timeAccumulator;
        if (sq.stuckCheckAt === undefined) {
          sq.stuckCheckAt = now;
          sq.stuckCheckX = sq.centerX;
          sq.stuckCheckY = sq.centerY;
          sq.stuckCheckDist = stuckGoalDist;
          sq.stuckCount = 0;
        } else if (now - sq.stuckCheckAt >= 5) {
          // Stuck = not CLOSING on the goal. Raw motion is not enough: a squad
          // sliding along an enemy wall at 0.27 u/s still moves, yet never gets
          // any nearer to its flag — that is stuck from the player's view.
          const closed = (sq.stuckCheckDist ?? stuckGoalDist) - stuckGoalDist;
          sq.stuckCount = closed < 1.5 ? (sq.stuckCount ?? 0) + 1 : 0;
          sq.stuckCheckAt = now;
          sq.stuckCheckX = sq.centerX;
          sq.stuckCheckY = sq.centerY;
          sq.stuckCheckDist = stuckGoalDist;
          if ((sq.stuckCount ?? 0) >= 2) {
            // 10 game-seconds without meaningful progress toward the goal.
            sq.stuckCount = 0;
            const recoveries = (sq.stuckRecoveries ?? 0) + 1;
            sq.stuckRecoveries = recoveries;
            if (recoveries === 1) {
              // First recovery: sidestep sideways and take a fresh path from
              // there. Breaks steer/path geometry pins without touching the
              // real target.
              const gx = sq.targetX - sq.centerX;
              const gy = sq.targetY - sq.centerY;
              const gl = Math.max(1, Math.hypot(gx, gy));
              const px = -gy / gl;
              const py = gx / gl;
              const sideA = { x: sq.centerX + px * 36, y: sq.centerY + py * 36 };
              const sideB = { x: sq.centerX - px * 36, y: sq.centerY - py * 36 };
              const clearA = hasClearNavLine(sim.navGrid, sq.side, sq.centerX, sq.centerY, sideA.x, sideA.y, false, 2.5);
              const stepTo = clearA ? sideA : sideB;
              const fresh = findGateFirstNavPath(sim, sq.side, stepTo.x, stepTo.y, sq.targetX, sq.targetY);
              sq.waypoints = fresh.length > 0 ? [stepTo, ...fresh] : [stepTo, { x: sq.targetX, y: sq.targetY }];
              sq.pathTargetX = sq.targetX;
              sq.pathTargetY = sq.targetY;
              sq.pathNavVersion = sim.navVersion;
              sq.pathRecomputeAt = sim.timeAccumulator + 8;
              pushBattleLog(sim, `${sq.name} terhenti di jalan — mencari jalur lain...`, 'info');
            } else if (sq.aiMode === 'rally_gather') {
              // Still stuck after a sidestep + fresh path: the destination
              // cannot be reached from here (e.g. flag inside a closed
              // fortress). Wait at the nearest point instead of pinning
              // forever — launchable via Serang, and moving the flag
              // re-routes the squad (rallyUnreachable).
              sq.aiMode = 'rally_ready';
              sq.manualHold = true;
              sq.rallyUnreachable = true;
              sq.waypoints = undefined;
              sq.stuckRecoveries = 0;
              pushBattleLog(sim, `${sq.name} tidak bisa mencapai titik kumpul — menunggu di posisi terdekat.`, 'info');
            } else {
              // merge_seek still stuck: give up on this partner, regroup at
              // the rally point via the normal fallback.
              fallbackSquadToRally(sim, sq, livingBySquad.get(sq.id) ?? 0);
              sq.stuckRecoveries = 0;
            }
          }
        }
      } else {
        sq.stuckCount = 0;
        sq.stuckRecoveries = 0;
        sq.stuckCheckAt = sim.timeAccumulator;
        sq.stuckCheckX = sq.centerX;
        sq.stuckCheckY = sq.centerY;
        sq.stuckCheckDist = stuckGoalDist;
      }
    }

    // Autonomous Attack Target Tracking, Periodic Mid-March Interception & Post-Victory Re-Targeting (time-sliced per squad!)
    const goalDist = Math.hypot(sq.targetX - sq.centerX, sq.targetY - sq.centerY);
    if ((sim.tick + sqIdx) % 20 === 0 && sq.stance === 'attack' && (sq.orderMoveTimer ?? 0) <= 0) {
      if (sq.unitType === 'field_medic') {
        pickMedicSupportTarget(sim, sq, livingBySquad);
        continue;
      }
      let needNewTarget = false;
      let curTargetDist = goalDist;

      if (sq.attackTargetSquadId) {
        const targetAlive = (livingBySquad.get(sq.attackTargetSquadId) ?? 0) > 0;
        const targetSq = sim.squads.find((s) => s.id === sq.attackTargetSquadId);
        if (!targetAlive || !targetSq) {
          // Won against assigned enemy squad -> immediately acquire next nearest target!
          sq.attackTargetSquadId = undefined;
          needNewTarget = true;
        } else {
          // Track moving enemy squad smoothly
          const dirX = sq.centerX - targetSq.centerX;
          const dirY = sq.centerY - targetSq.centerY;
          const dist = Math.hypot(dirX, dirY) || 1;
          curTargetDist = dist;
          const standoff = autonomousStandoffFor(sim, sq);
          sq.targetX = Math.max(65, Math.min(maxCoord, targetSq.centerX + (dirX / dist) * standoff));
          sq.targetY = Math.max(65, Math.min(maxCoord, targetSq.centerY + (dirY / dist) * standoff));
        }
      } else if (sq.attackTargetStructId) {
        const targetSt = sim.structures.find((st) => st.id === sq.attackTargetStructId);
        if (!targetSt || targetSt.breached || targetSt.hp <= 0) {
          // Destroyed assigned enemy structure -> pick next target!
          sq.attackTargetStructId = undefined;
          needNewTarget = true;
        } else if (def.category !== 'siege' && !sq.waveStaging && targetSt.type !== 'watchtower') {
          // Ryan 25 Des: menara musuh menembaki skuad yang lewat (jangkauan
          // 128u) — jangan asal maju ke gerbang sambil ditembaki; hancurkan
          // menara yang sedang mengancam dulu, baru lanjut ke target semula.
          const towerThreat = findNearestActiveEnemyStruct(
            sq.centerX,
            sq.centerY,
            teamBySide[sq.side] ?? (sq.side === 'attacker' ? 0 : 1),
            false,
            true,
          );
          if (towerThreat && towerThreat.distSq <= 140 * 140) {
            const tst = towerThreat.st;
            const tExt = getStructureHalfExtents(tst);
            const tsx = tst.x + (tExt?.ox ?? 0);
            const tsy = tst.y + (tExt?.oy ?? 0);
            const tDirX = sq.centerX - tsx;
            const tDirY = sq.centerY - tsy;
            const tDist = Math.hypot(tDirX, tDirY) || 1;
            const tStandoff = Math.max((tExt?.hx ?? 16) + 10, 26);
            sq.attackTargetSquadId = undefined;
            sq.attackTargetStructId = tst.id;
            sq.targetX = Math.max(65, Math.min(maxCoord, tsx + (tDirX / tDist) * tStandoff));
            sq.targetY = Math.max(65, Math.min(maxCoord, tsy + (tDirY / tDist) * tStandoff));
          }
        }
      } else if (goalDist < 24) {
        // Reached manual attack-move waypoint -> begin autonomous hunting
        needNewTarget = true;
      }

      // Periodic mid-march re-evaluation: if a closer enemy squad crosses our path, intercept it!
      const retargetBucket = Math.floor(sim.tick / 20) + sqIdx;
      // Ryan 23 Des: skuad yang sedang ditahan di titik staging gelombang tidak
      // boleh terkuras mengintercept musuh yang lewat — tunggu gelombang dilepas.
      if (!needNewTarget && !sq.waveStaging && def.category !== 'siege' && retargetBucket % 3 === 0) {
        let closerEnemy: Squad | null = null;
        let closerDist = sim.sandboxMode ? curTargetDist - 24 : Math.min(240, curTargetDist - 42);
        for (const enemy of sim.squads) {
          if (!isHostile(sim, enemy.side, sq.side) || enemy.id === sq.attackTargetSquadId) continue;
          if ((livingBySquad.get(enemy.id) ?? 0) <= 0) continue;
          const d = Math.hypot(enemy.centerX - sq.centerX, enemy.centerY - sq.centerY);
          if (d < closerDist) {
            closerDist = d;
            closerEnemy = enemy;
          }
        }
        if (closerEnemy) {
          sq.attackTargetSquadId = closerEnemy.id;
          sq.attackTargetStructId = undefined;
          const dirX = sq.centerX - closerEnemy.centerX;
          const dirY = sq.centerY - closerEnemy.centerY;
          const dist = Math.hypot(dirX, dirY) || 1;
          const standoff = autonomousStandoffFor(sim, sq);
          sq.targetX = Math.max(65, Math.min(maxCoord, closerEnemy.centerX + (dirX / dist) * standoff));
          sq.targetY = Math.max(65, Math.min(maxCoord, closerEnemy.centerY + (dirY / dist) * standoff));
        } else if (retargetBucket % 6 === 0) {
          // Ryan 25 Des: recheck prioritas target tiap ~2 detik (120 tick,
          // 1 tick = 1 frame). Dulu hanya saat masih jauh dari target
          // (>90u), jadi skuad yang sudah menempel bangunan tidak pernah
          // beralih ke pasukan musuh yang datang menyerang. Sekarang
          // re-scoring penuh (skuad musuh terdekat vs bangunan terdekat)
          // jalan terus, dekat maupun jauh.
          needNewTarget = true;
        }
      }

      if (needNewTarget) {
        pickAutonomousAttackTarget(sim, sq, livingBySquad);
      }
    }
  }

  const squadMap = _squadMapScratch;
  squadMap.clear();
  for (let i = 0; i < sim.squads.length; i++) squadMap.set(sim.squads[i].id, sim.squads[i]);
  // Strict per-frame A* budget + <0.85ms ceiling so pathfinding never spikes a single frame
  let soldierAstarBudget = _livingSoldierByIdScratch.size > 350 ? 2 : 3;

  // Local ally avoidance ("nyalip/nyisip"): if a friendly unit sits directly
  // in front on our path and is moving slower along that heading, bias the
  // desired vector to one side so the 8-dir facing picks the adjacent diagonal
  // and the unit walks around through the free bbox space instead of shoving
  // the blocker head-on. Symmetric units at the same pace just keep rank (no
  // weaving); dead-centre passes on the right deterministically.
  // Rigidly nudge the formation origin (not individual slots) so a wide squad
  // that stops/passes next to a building does not lose its internal spacing.
  // Per-slot pushout collapsed neighbors onto the same wall point (artillery
  // crews then blocked each other at the corner); translating the whole
  // footprint by the smallest exit vector keeps the formation rigid & spaced.
  const getSquadFormationShift = (sq: Squad): { x: number; y: number } => {
    if (sq.formShiftTick === sim.tick) {
      _formShiftScratch.x = sq.formShiftX ?? 0;
      _formShiftScratch.y = sq.formShiftY ?? 0;
      return _formShiftScratch;
    }
    // Only when the squad is settled/arriving: during transit, a rigid bbox
    // shift would swing wide formations wildly around narrow corners; the
    // per-soldier corner-escape handles moving traffic.
    const goalDistNow = Math.hypot(sq.targetX - sq.centerX, sq.targetY - sq.centerY);
    const centerSpdNow = Math.hypot(sq.centerVx ?? 0, sq.centerVy ?? 0);
    if (goalDistNow > 26 || centerSpdNow > 0.5) {
      sq.formShiftTick = sim.tick;
      sq.formShiftX = 0;
      sq.formShiftY = 0;
      _formShiftScratch.x = 0;
      _formShiftScratch.y = 0;
      return _formShiftScratch;
    }
    let minOx = Infinity;
    let maxOx = -Infinity;
    let minOy = Infinity;
    let maxOy = -Infinity;
    let maxRad = 0;
    const sqMembers = livingMembersBySquad.get(sq.id);
    const count = sqMembers ? sqMembers.length : 0;
    if (sqMembers) {
      for (let i = 0; i < sqMembers.length; i++) {
        const m = sqMembers[i];
        if (m.offsetX < minOx) minOx = m.offsetX;
        if (m.offsetX > maxOx) maxOx = m.offsetX;
        if (m.offsetY < minOy) minOy = m.offsetY;
        if (m.offsetY > maxOy) maxOy = m.offsetY;
        const rad = physRadFor(m.unitType);
        if (rad > maxRad) maxRad = rad;
      }
    }
    if (count === 0) {
      sq.formShiftTick = sim.tick;
      sq.formShiftX = 0;
      sq.formShiftY = 0;
      _formShiftScratch.x = 0;
      _formShiftScratch.y = 0;
      return _formShiftScratch;
    }
    const bx0Base = sq.centerX + minOx - maxRad;
    const bx1Base = sq.centerX + maxOx + maxRad;
    const by0Base = sq.centerY + minOy - maxRad;
    const by1Base = sq.centerY + maxOy + maxRad;
    let sx = 0;
    let sy = 0;
    const colliders = sim.obstacleGrid.all;
    for (let pass = 0; pass < 4; pass++) {
      const bx0 = bx0Base + sx;
      const bx1 = bx1Base + sx;
      const by0 = by0Base + sy;
      const by1 = by1Base + sy;
      let moved = false;
      for (let i = 0; i < colliders.length; i++) {
        const c = colliders[i];
        if (c.st.breached || c.st.hp <= 0) continue;
        if (c.type === 'gatehouse' && areSidesAlliedOnGrid(sim.obstacleGrid, sq.side, c.ownerSide)) continue;
        const ex0 = c.cx - c.hx;
        const ex1 = c.cx + c.hx;
        const ey0 = c.cy - c.hy;
        const ey1 = c.cy + c.hy;
        if (bx1 <= ex0 || bx0 >= ex1 || by1 <= ey0 || by0 >= ey1) continue;
        const pushR = ex1 - bx0 + 6;
        const pushL = bx1 - ex0 + 6;
        const pushD = ey1 - by0 + 6;
        const pushU = by1 - ey0 + 6;
        let best = pushR;
        let dx = pushR;
        let dy = 0;
        if (pushL < best) {
          best = pushL;
          dx = -pushL;
          dy = 0;
        }
        if (pushD < best) {
          best = pushD;
          dx = 0;
          dy = pushD;
        }
        if (pushU < best) {
          best = pushU;
          dx = 0;
          dy = -pushU;
        }
        sx += dx;
        sy += dy;
        moved = true;
        break;
      }
      if (!moved) break;
    }
    sq.formShiftTick = sim.tick;
    sq.formShiftX = sx;
    sq.formShiftY = sy;
    _formShiftScratch.x = sx;
    _formShiftScratch.y = sy;
    return _formShiftScratch;
  };

  // Preview the forward turning arc at the unit's yaw rate. Used by reversing
  // siege vehicles: after backing up far enough that this arc no longer hits a
  // building/corner, they can stop reversing and drive forward around it.
  const canDriveTurnArc = (s: Soldier, desiredHeading: number, rad: number, forwardSpd: number): boolean => {
    const rate = soldierTurnRate(s.unitType);
    if (!Number.isFinite(rate)) return true;
    let heading = s.heading ?? desiredHeading;
    let angle = s.angle;
    let x = s.wx;
    let y = s.wy;
    const startDiff = Math.atan2(Math.sin(desiredHeading - heading), Math.cos(desiredHeading - heading));
    const turnTime = Math.abs(startDiff) / Math.max(rate, 1e-3);
    const horizon = Math.min(4.5, Math.max(0.6, turnTime + 0.25));
    const dtSim = 0.1;
    const steps = Math.max(1, Math.ceil(horizon / dtSim));
    for (let k = 0; k < steps; k++) {
      const d = Math.atan2(Math.sin(desiredHeading - heading), Math.cos(desiredHeading - heading));
      const maxTurn = rate * dtSim;
      heading += Math.max(-maxTurn, Math.min(maxTurn, d));
      const curCenter = worldHeadingFromFacing8(angle);
      const snapDiff = Math.abs(Math.atan2(Math.sin(heading - curCenter), Math.cos(heading - curCenter)));
      if (snapDiff > 0.602) angle = facing8FromVector(Math.cos(heading), Math.sin(heading));
      const h8 = worldHeadingFromFacing8(angle);
      const stepLen = forwardSpd * dtSim;
      const nx = x + Math.cos(h8) * stepLen;
      const ny = y + Math.sin(h8) * stepLen;
      const res = resolveObstacleCollision(sim.obstacleGrid, nx, ny, rad, s.side, 0, undefined, undefined, x, y);
      if (res.hitStructure !== null && Math.hypot(res.x - x, res.y - y) < stepLen * 0.75) return false;
      x = res.x;
      y = res.y;
    }
    return true;
  };

  const steerAroundAllies = (
    s: Soldier,
    dx: number,
    dy: number,
    minDist: number,
  ): { x: number; y: number } => {
    const goalLenSq = dx * dx + dy * dy;
    if (goalLenSq <= minDist * minDist) {
      _avoidScratch.x = dx;
      _avoidScratch.y = dy;
      return _avoidScratch;
    }
    const goalLen = Math.sqrt(goalLenSq);
    const fwdX = dx / goalLen;
    const fwdY = dy / goalLen;
    const rSelf = physRadFor(s.unitType);
    const sTeam = teamBySide[s.side] ?? (s.side === 'attacker' ? 0 : 1);
    const sgx = Math.floor(s.wx / CELL);
    const sgy = Math.floor(s.wy / CELL);
    const ay0 = Math.max(0, sgy - 1);
    const ay1 = Math.min(gridCols - 1, sgy + 1);
    const ax0 = Math.max(0, sgx - 1);
    const ax1 = Math.min(gridCols - 1, sgx + 1);
    let bestW = 0;
    let bestLat = 0;
    for (let ry = ay0; ry <= ay1; ry++) {
      const rowOff = ry * gridCols;
      for (let rx = ax0; rx <= ax1; rx++) {
        const flist = _soldierBucketGrid[rowOff + rx];
        if (!flist) continue;
        for (let fj = 0; fj < flist.length; fj++) {
          const o = flist[fj];
          if (!o.alive || o.id === s.id) continue;
          if ((teamBySide[o.side] ?? (o.side === 'attacker' ? 0 : 1)) !== sTeam) continue;
          const rxw = o.wx - s.wx;
          const ryw = o.wy - s.wy;
          if (rxw > 8 || rxw < -8 || ryw > 8 || ryw < -8) continue;
          const rSum = rSelf + physRadFor(o.unitType);
          const maxR = rSum + 0.4;
          const d2 = rxw * rxw + ryw * ryw;
          if (d2 > maxR * maxR || d2 < 1e-6) continue;
          const ahead = rxw * fwdX + ryw * fwdY;
          if (ahead <= 0) continue;
          const lat = rxw * -fwdY + ryw * fwdX; // >0 = blocker to the left
          if (Math.abs(lat) > rSum * 0.9) continue;
          const myFwd = s.vx * fwdX + s.vy * fwdY;
          const otherFwd = o.vx * fwdX + o.vy * fwdY;
          if (myFwd > 0.5 && otherFwd > myFwd - 0.8) continue;
          const w = 1 - Math.abs(lat) / Math.max(0.01, rSum * 0.9);
          if (w > bestW) {
            bestW = w;
            bestLat = lat;
          }
        }
      }
    }
    const now = sim.timeAccumulator;
    let steerLeft = 0;
    if (bestW > 0) {
      // Commit to one sidestep side until the blocker is cleared — re-evaluating
      // the lateral sign mid-pass would flip the unit back and forth in place.
      if (!s.avoidSide) {
        s.avoidSide = bestLat > 0.4 ? -1 : bestLat < -0.4 ? 1 : -1;
      }
      s.avoidUntil = now + 0.4;
      steerLeft = s.avoidSide;
    } else if (s.avoidSide && (s.avoidUntil ?? 0) > now) {
      steerLeft = s.avoidSide;
    } else {
      s.avoidSide = undefined;
      _avoidScratch.x = dx;
      _avoidScratch.y = dy;
      return _avoidScratch;
    }
    const leftX = -fwdY;
    const leftY = fwdX;
    // Bearing ~50° off forward so the desired heading clears the 34.5° 8-dir
    // facing hysteresis and the sprite actually snaps to the diagonal sector.
    const mix = 1.2;
    let ndx = fwdX + leftX * steerLeft * mix;
    let ndy = fwdY + leftY * steerLeft * mix;
    const nl = Math.hypot(ndx, ndy) || 1;
    ndx /= nl;
    ndy /= nl;
    _avoidScratch.x = ndx * goalLen;
    _avoidScratch.y = ndy * goalLen;
    return _avoidScratch;
  };

  const moveMedicWithGatePath = (
    s: Soldier,
    sq: Squad,
    goalX: number,
    goalY: number,
    speed: number,
    sepX: number,
    sepY: number,
  ) => {
    let destX = goalX;
    let destY = goalY;
    const goalDist = Math.hypot(goalX - s.wx, goalY - s.wy);
    const goalClear =
      goalDist < 18 || hasClearNavLine(sim.navGrid, s.side, s.wx, s.wy, goalX, goalY, true, 3.0);

    if (goalClear) {
      s.personalWps = undefined;
    } else {
      if (
        s.personalWps &&
        (s.personalNavVer !== sim.navVersion ||
          s.personalGoalX === undefined ||
          s.personalGoalY === undefined ||
          Math.hypot(goalX - s.personalGoalX, goalY - s.personalGoalY) > 26)
      ) {
        s.personalWps = undefined;
      }
      if (s.personalWps && s.personalWps.length > 0) {
        while (s.personalWps.length > 0) {
          if (Math.hypot(s.personalWps[0].x - s.wx, s.personalWps[0].y - s.wy) < 14) {
            s.personalWps.shift();
            continue;
          }
          if (
            s.personalWps.length > 1 &&
            hasClearNavLine(sim.navGrid, s.side, s.wx, s.wy, s.personalWps[1].x, s.personalWps[1].y, s.personalWps.length === 2, 3.0)
          ) {
            s.personalWps.shift();
            continue;
          }
          break;
        }
      }
      if (s.personalWps && s.personalWps.length > 0) {
        destX = s.personalWps[0].x;
        destY = s.personalWps[0].y;
      } else {
        // Advance through squad waypoints if ahead of wp[0], instead of freezing on wp[0]
        let pickedSqWp: { x: number; y: number } | null = null;
        if (
          sq.waypoints &&
          sq.waypoints.length > 1 &&
          Math.hypot(goalX - sq.targetX, goalY - sq.targetY) < 40
        ) {
          for (let wi = 0; wi < sq.waypoints.length; wi++) {
            const wp = sq.waypoints[wi];
            const distWp = Math.hypot(wp.x - s.wx, wp.y - s.wy);
            if (wi < sq.waypoints.length - 1) {
              const nextWp = sq.waypoints[wi + 1];
              const pastWp =
                (s.wx - wp.x) * (nextWp.x - wp.x) + (s.wy - wp.y) * (nextWp.y - wp.y) >= 0;
              if (
                (distWp < 24 || pastWp) &&
                hasClearNavLine(sim.navGrid, s.side, s.wx, s.wy, nextWp.x, nextWp.y, wi + 1 === sq.waypoints.length - 1, 2.5)
              ) {
                continue;
              }
            } else if (distWp < 18) {
              continue;
            }
            if (hasClearNavLine(sim.navGrid, s.side, s.wx, s.wy, wp.x, wp.y, wi === sq.waypoints.length - 1, 2.5)) {
              pickedSqWp = wp;
            }
            break;
          }
        }
        if (pickedSqWp) {
          destX = pickedSqWp.x + s.offsetX * 0.14;
          destY = pickedSqWp.y + s.offsetY * 0.14;
        } else if (
          soldierAstarBudget > 0 &&
          (sim.timeAccumulator >= (s.personalPathAt ?? 0) || (s.stuckFrames ?? 0) >= 3) &&
          consumeAstarBudget(false)
        ) {
          soldierAstarBudget--;
          const p = findGateFirstNavPath(sim, s.side, s.wx, s.wy, goalX, goalY);
          s.personalWps = p;
          s.personalNavVer = sim.navVersion;
          s.personalGoalX = goalX;
          s.personalGoalY = goalY;
          s.personalPathAt = sim.timeAccumulator + 0.55 + (s.id % 5) * 0.1;
          if (p.length > 0) {
            destX = p[0].x;
            destY = p[0].y;
          }
        }
      }
    }

    const steered = steerAroundBlockingBuilding(sim.obstacleGrid, s.wx, s.wy, destX, destY, 3.33, s.side); // PLAN-BBOX-1M F1: clearance steer 1 m (dulu 2.6)
    const rawDx = steered.tx - s.wx + sepX * 2;
    const rawDy = steered.ty - s.wy + sepY * 2;
    const avoided = steerAroundAllies(s, rawDx, rawDy, 1.8);
    const dx = avoided.x;
    const dy = avoided.y;
    const d = Math.hypot(dx, dy) || 1;
    const step = Math.min(d, speed * dt);
    const move = soldierMoveVectorTick(s, dx, dy);
    s.vx = move.x * speed;
    s.vy = move.y * speed;
    const prevWx = s.wx;
    const prevWy = s.wy;
    const nextMedic = resolveObstacleCollision(
      sim.obstacleGrid,
      s.wx + move.x * step,
      s.wy + move.y * step,
      1.8,
      s.side,
      s.id % 2 === 0 ? 1 : -1,
      dx,
      dy,
      s.wx,
      s.wy,
    );
    s.wx = nextMedic.x;
    s.wy = nextMedic.y;
    const moved = Math.hypot(s.wx - prevWx, s.wy - prevWy);
    if (d > 4 && (nextMedic.hitStructure !== null || moved < step * 0.3)) {
      s.stuckFrames = (s.stuckFrames ?? 0) + 1;
      if (s.stuckFrames >= 5 && soldierAstarBudget > 0 && sim.timeAccumulator >= (s.personalPathAt ?? 0) && consumeAstarBudget(false)) {
        soldierAstarBudget--;
        s.personalWps = findGateFirstNavPath(sim, s.side, s.wx, s.wy, goalX, goalY);
        s.personalNavVer = sim.navVersion;
        s.personalGoalX = goalX;
        s.personalGoalY = goalY;
        s.personalPathAt = sim.timeAccumulator + 0.5;
        s.stuckFrames = 0;
      }
    } else {
      s.stuckFrames = 0;
    }
    // Bergerak bila progresnya signifikan (>=70% langkah); kalau tidak, berdiri.
    s.animState = attackAnimActive(sim, s)
      ? 'attack'
      : moved > step * 0.7
        ? 'move'
        : 'rest';
  };

  // Squads that have already gathered at the rally point: most living
  // members at rest near their slots. Their stragglers stop with the group
  // ("ikut diem") instead of vibrating/orbiting around their slot forever.
  _settledSquadsScratch.clear();
  const settledSquads = _settledSquadsScratch;
  for (const sq of sim.squads) {
    if (sq.aiMode !== 'rally_gather' && sq.aiMode !== 'rally_ready') continue;
    // Only a squad that is actually parked at its destination may hold its
    // stragglers near their slots; while marching, settledStop would freeze
    // soldiers for the first 12u of every move order.
    if (Math.hypot(sq.targetX - sq.centerX, sq.targetY - sq.centerY) > 24) continue;
    const members = livingMembersBySquad.get(sq.id);
    if (!members || members.length === 0) continue;
    let atRest = 0;
    for (const m of members) {
      const dSlot = Math.hypot(sq.centerX + m.offsetX - m.wx, sq.centerY + m.offsetY - m.wy);
      if (dSlot <= 4) atRest++;
    }
    if (atRest >= Math.ceil(members.length * 0.7)) settledSquads.add(sq.id);
  }

  // Individual Soldier AI: Organic Scatter + Commander Cohesion + 4-Angle Facing + Both-Sides Siege
  for (let i = 0; i < sim.soldiers.length; i++) {
    const s = sim.soldiers[i];
    if (!s.alive) {
      if (s.deathVx || s.deathVy || (s.deathZ ?? 0) > 0 || (s.deathVz ?? 0) !== 0) {
        const nx = Math.max(24, Math.min(sim.landscape.worldSize - 24, s.wx + (s.deathVx ?? 0) * dt));
        const ny = Math.max(24, Math.min(sim.landscape.worldSize - 24, s.wy + (s.deathVy ?? 0) * dt));
        const oc = Math.floor(nx / sim.obstacleGrid.cellSize);
        const or = Math.floor(ny / sim.obstacleGrid.cellSize);
        const colliders = sim.obstacleGrid.cells[or * sim.obstacleGrid.cols + oc];
        const hitWall =
          colliders &&
          colliders.some((c) => Math.abs(nx - c.cx) < c.hx && Math.abs(ny - c.cy) < c.hy);
        if (!hitWall) {
          s.wx = nx;
          s.wy = ny;
        } else {
          s.deathVx = 0;
          s.deathVy = 0;
        }
        // Ryan 22 Des — terpental mayat terasa: drag udara 0.06^dt terlalu brutal
        // (kecepatan setengah tiap 0,25 dtk) + saat mendarat velocity horizontal
        // di-nol-kan, jadi impuls ledakan terpotong di ~3,5 u geseran walau Δv
        // fisiknya 10+ m/s. Sekarang: drag udara lembut (0.22^dt), mendarat tidak
        // menghentikan geseran — lanjut dengan gesek tanah lebih kasar (0.10^dt).
        const grounded = (s.deathZ ?? 0) <= 0 && (s.deathVz ?? 0) === 0;
        const deathDrag = grounded ? Math.pow(0.10, dt) : Math.pow(0.22, dt);
        s.deathVx = (s.deathVx ?? 0) * deathDrag;
        s.deathVy = (s.deathVy ?? 0) * deathDrag;
        s.deathVz = (s.deathVz ?? 0) - 56 * dt;
        const nextZ = (s.deathZ ?? 0) + s.deathVz * dt;
        if (nextZ <= 0) {
          s.deathZ = 0;
          s.deathVz = 0;
        } else {
          s.deathZ = nextZ;
        }
        // Berhenti bersih saat mendarat & hampir diam (mayat tak "bergetar" abadi).
        if (
          (s.deathZ ?? 0) <= 0 &&
          (s.deathVz ?? 0) === 0 &&
          Math.hypot(s.deathVx ?? 0, s.deathVy ?? 0) < 0.35
        ) {
          s.deathVx = 0;
          s.deathVy = 0;
        }
      }
      if (
        UNIT_DEFINITIONS[s.unitType].category === 'siege' &&
        sim.timeAccumulator - s.deathTime < 18 &&
        sim.particles.length < 700
      ) {
        if (detRandom() < 0.08) {
          sim.particles.push({
            wx: s.wx + (detRandom() - 0.5) * 8,
            wy: s.wy + (detRandom() - 0.5) * 8,
            wz: 3 + detRandom() * 3,
            vx: (detRandom() - 0.5) * 4,
            vy: (detRandom() - 0.5) * 4,
            vz: 4.5 + detRandom() * 4,
            life: 1.1 + detRandom() * 0.7,
            maxLife: 1.8,
            r: 1,
            g: 1,
            b: 1,
            a: 0.35 + detRandom() * 0.35,
            size: 1.0 + detRandom() * 0.5,
            spriteKind: 'smoke',
          });
        }
        if (detRandom() < 0.045) {
          sim.particles.push({
            wx: s.wx + (detRandom() - 0.5) * 6,
            wy: s.wy + (detRandom() - 0.5) * 6,
            wz: 2 + detRandom() * 3,
            vx: (detRandom() - 0.5) * 2.5,
            vy: (detRandom() - 0.5) * 2.5,
            vz: 3.0 + detRandom() * 3,
            life: 0.55 + detRandom() * 0.35,
            maxLife: 0.9,
            r: 1,
            g: 1,
            b: 1,
            a: 0.65 + detRandom() * 0.3,
            size: 0.9 + detRandom() * 0.4,
            spriteKind: 'fire',
          });
        }
      }
      continue;
    }
    const sq = squadMap.get(s.squadId);
    if (!sq) continue;
    const def = UNIT_DEFINITIONS[s.unitType];
    const unitStats = getUnitStatsForSide(sim, s.side, s.unitType);
    s.cooldown = Math.max(0, s.cooldown - dt);
    if (s.hitShake && s.hitShake > 0) s.hitShake = Math.max(0, s.hitShake - dt);

    // Animasi attack hanya berjalan sekali per serangan; setelah selesai kembali rest.
    if (s.attackAnimStart !== undefined && !attackAnimActive(sim, s)) {
      s.attackAnimStart = undefined;
      s.attackAnimDur = undefined;
      if (s.animState === 'attack') s.animState = 'rest';
    }
    // Proyektil baru dilepas setelah animasi attack selesai. Failsafe: buang
    // tembakan tertunda yang sudah kedaluwarsa.
    if (s.pendingShot) {
      if (sim.timeAccumulator >= s.pendingShot.releaseAt) {
        if (ANIM_DEBUG && s.id === animDebugId) animDebugLog(sim, s, 'proyektil-lepas');
        firePendingShot(sim, s);
      } else if (sim.timeAccumulator >= s.pendingShot.releaseAt + 2) {
        s.pendingShot = undefined;
      }
    }
    // [anim-debug] log HANYA saat perubahan state animasi.
    if (ANIM_DEBUG && s.id === animDebugId) {
      const prev = animDebugLastState.get(s.id);
      if (prev !== s.animState) {
        animDebugLastState.set(s.id, s.animState);
        animDebugLog(sim, s, prev === undefined ? 'state-awal' : `STATE-BERUBAH ${prev} -> ${s.animState}`);
      }
    }

    // Ryan 24 Des: prajurit produksi masih DI DALAM bangunan — berjalan
    // ter-script ke pintu (mengabaikan obstacle) sampai keluar, baru AI
    // tempur/formasi mengambil alih. Visual: tentara "keluar dari gedung".
    if (s.buildingExit) {
      const bEx = s.buildingExit;
      const exDx = bEx.doorX - s.wx;
      const exDy = bEx.doorY - s.wy;
      const exDist = Math.hypot(exDx, exDy);
      // Selesai saat sudah dekat pintu ATAU dorongan kerumunan memuncatkannya
      // keluar AABB gedung (anti-osilasi jalan balik ke pintu).
      const outsideAabb =
        Math.abs(s.wx - bEx.cx) > bEx.hx + 1.5 || Math.abs(s.wy - bEx.cy) > bEx.hy + 1.5;
      const exitTimeout = sim.timeAccumulator - bEx.startAt > 6;
      if (
        !Number.isFinite(exDist) ||
        exDist <= 3.5 ||
        exDist > 400 ||
        outsideAabb ||
        exitTimeout
      ) {
        // Sudah di luar / data tak valid — serahkan ke AI normal.
        s.buildingExit = undefined;
      } else {
        // Lari keluar (cepat, ~2x mars) supaya dorongan kerumunan di dalam
        // gedung tidak melawan arah jalan dan prajurit tak osilasi di pintu.
        const exitSpd = Math.max(16, def.stats.speed * 0.5);
        const exitStep = Math.min(exDist, exitSpd * dt);
        const nx = exDx / exDist;
        const ny = exDy / exDist;
        s.wx += nx * exitStep;
        s.wy += ny * exitStep;
        s.vx = nx * exitSpd;
        s.vy = ny * exitSpd;
        s.heading = Math.atan2(ny, nx);
        s.angle = facing8FromVector(nx, ny);
        s.animState = 'move';
      }
      continue;
    }

    const cx = Math.floor(s.wx / CELL);
    const cy = Math.floor(s.wy / CELL);
    const isMedic = s.unitType === 'field_medic';
    const isDenseBattle = _livingSoldierByIdScratch.size > 250;
    // Always give ranged/artillery units an aggro sight radius LARGER than their
    // firing range — otherwise any enemy 0.1u outside `Range` makes `nearestEnemy`
    // become null and the soldier freezes in `Anim: rest` forever!
    const effAttackRange = effectiveRangeFor(sim, s.unitType);
    const senseRange =
      (isMedic
        ? 220
        : def.category === 'ranged' || def.category === 'siege'
          ? Math.max(effAttackRange + 80, 180)
          : Math.max(unitStats.range, 62)) * mods.rangeMult;
    const maxSearchCells = isDenseBattle ? 6 : 9;
    const searchCells = isMedic || def.category === 'ranged' || def.category === 'siege'
      ? Math.min(maxSearchCells, Math.max(isDenseBattle ? 4 : 5, Math.ceil(senseRange / CELL)))
      : (isDenseBattle ? 2 : 3);
    let nearestEnemy: Soldier | null = null;
    let nearestD2 = senseRange * senseRange;
    let lowestAllyRatio = 0.999;
    let woundedAlly: Soldier | null = null;
    let woundedAllyD2 = Infinity;

    const sTeam = teamBySide[s.side] ?? (s.side === 'attacker' ? 0 : 1);
    const sPhysRad = physRadFor(s.unitType);
    const updateSep = !isDenseBattle || ((sim.tick + i) & 3) === 0;
    let sepX = updateSep ? 0 : (s.cachedSepX ?? 0);
    let sepY = updateSep ? 0 : (s.cachedSepY ?? 0);
    let sepChecks = 0;
    const maxSepChecks = isDenseBattle ? 5 : 999;
    const spacingScale = formationSpacingScaleFor(sim) * (isDenseBattle ? 0.85 : 1.0);
    const ny0 = Math.max(0, cy - searchCells);
    const ny1 = Math.min(gridCols - 1, cy + searchCells);
    const nx0 = Math.max(0, cx - searchCells);
    const nx1 = Math.min(gridCols - 1, cx + searchCells);
    const sIsPlayer = !sim.sandboxMode && (def.category === 'ranged' || def.category === 'siege') ? isPlayerTeam(sim, s.side) : false;
    const sCheckFog = !sim.sandboxMode && (def.category === 'ranged' || def.category === 'siege');

    const skipOuterAllies = !isMedic && (!updateSep || sepChecks >= maxSepChecks);
    let skipWideEnemyScan = false;
    if (!isMedic && searchCells >= 4 && s.cachedTargetId !== undefined && ((sim.tick + s.id) & 3) !== 0) {
      const cached = _livingSoldierByIdScratch.get(s.cachedTargetId);
      if (cached && cached.alive) {
        const cdx = cached.wx - s.wx;
        const cdy = cached.wy - s.wy;
        const cd2 = cdx * cdx + cdy * cdy;
        if (
          cd2 <= nearestD2 &&
          (!sCheckFog ||
            (!sIsPlayer && cd2 <= 115 * 115) ||
            sampleTeamFogAt(sim, sTeam, cached.wx, cached.wy) >= 165)
        ) {
          nearestEnemy = cached;
          nearestD2 = cd2;
          skipWideEnemyScan = true;
        }
      }
    }
    if (!skipWideEnemyScan && isDenseBattle && !isMedic && searchCells >= 4 && ((sim.tick + s.id) & 1) !== 0) {
      skipWideEnemyScan = true;
    }
    const scanCells = skipWideEnemyScan ? (updateSep ? 1 : 0) : searchCells;
    if (scanCells > 0) {
      const scanNy0 = Math.max(0, cy - scanCells);
      const scanNy1 = Math.min(gridCols - 1, cy + scanCells);
      const scanNx0 = Math.max(0, cx - scanCells);
      const scanNx1 = Math.min(gridCols - 1, cx + scanCells);
      for (let ry = scanNy0; ry <= scanNy1; ry++) {
        const rowOff = ry * gridCols;
        const inSepRow = ry >= cy - 1 && ry <= cy + 1;
        for (let rx = scanNx0; rx <= scanNx1; rx++) {
          const b = _soldierBucketGrid[rowOff + rx];
          if (!b) continue;
          const inSepRing = inSepRow && rx >= cx - 1 && rx <= cx + 1;
          for (let j = 0; j < b.length; j++) {
            const other = b[j];
            if (!other.alive || other.id === s.id) continue;
            const oTeam = teamBySide[other.side] ?? (other.side === 'attacker' ? 0 : 1);
            if (oTeam === sTeam) {
              if (!isMedic && (skipOuterAllies || !inSepRing || sepChecks >= maxSepChecks)) continue;
              const ddx = other.wx - s.wx;
              const ddy = other.wy - s.wy;
              const d2 = ddx * ddx + ddy * ddy;
              if (isMedic && other.hp < other.maxHp && d2 <= 220 * 220 && !(UNIT_DEFINITIONS[other.unitType].category === 'siege' && other.unitType !== 'field_medic')) {
                const hpRatio = other.hp / Math.max(1, other.maxHp);
                if (hpRatio < lowestAllyRatio - 0.08 || (Math.abs(hpRatio - lowestAllyRatio) <= 0.08 && d2 < woundedAllyD2)) {
                  lowestAllyRatio = hpRatio;
                  woundedAlly = other;
                  woundedAllyD2 = d2;
                }
              }
              if (!updateSep || sepChecks >= maxSepChecks) continue;
              const sepDist = sPhysRad + physRadFor(other.unitType);
              if (d2 < sepDist * sepDist && d2 > 0.01) {
                const inv = 1 / Math.sqrt(d2);
                sepX -= ddx * inv;
                sepY -= ddy * inv;
                sepChecks++;
              }
              continue;
            }
            const ddx = other.wx - s.wx;
            const ddy = other.wy - s.wy;
            const d2 = ddx * ddx + ddy * ddy;
            if (d2 < nearestD2) {
              // AI / ranged units must not snipe into unseen darkness (disabled in Balance Lab sandbox)
              if (sCheckFog) {
                if ((sIsPlayer || sim.multiplayerPvp) && sampleTeamFogAt(sim, sTeam, other.wx, other.wy) < 165) continue;
                if (!sIsPlayer && !sim.multiplayerPvp && d2 > 115 * 115 && sampleFogAt(sim, s.wx, s.wy) < 165) continue;
              }
              nearestD2 = d2;
              nearestEnemy = other;
            }
          }
        }
      }
    }
    if (!skipWideEnemyScan || nearestEnemy !== null) {
      s.cachedTargetId = nearestEnemy ? nearestEnemy.id : undefined;
    }

    if (updateSep) {
      s.cachedSepX = sepX;
      s.cachedSepY = sepY;
    }

    // Individual Autonomous Archer Scout: patrols fog & kites ONLY while still in default hold/defend patrol mode;
    // when the player orders them to attack/retreat/march, they follow normal gate-first squad pathing!
    const scoutAutoPatrol =
      s.isScout && sq.role === 'defend' && sq.stance === 'hold' && (sq.orderMoveTimer ?? 0) <= 0;
    if (scoutAutoPatrol) {
      // Scout cruise speed, normalized to the same scale as every other
      // soldier (stats.speed x 0.78 x 0.25 ~= 4.5 u/s for an archer).
      // Scouts used raw stats.speed x 1.15 (~26 u/s) — ~6x faster than the
      // troops they scout for, so they visibly rocketed across the map.
      const scoutCruise =
        def.stats.speed * 0.78 * 0.25 * mods.speedMult * (sq.spdMult ?? 1) * 1.15 *
        roadSpeedFactorAt(sim, s.wx, s.wy);
      if (nearestEnemy && nearestD2 < 95 * 95) {
        const awayX = s.wx - nearestEnemy.wx;
        const awayY = s.wy - nearestEnemy.wy;
        const len = Math.hypot(awayX, awayY) || 1;
        const flee = soldierMoveVectorTick(s, awayX, awayY);
        s.vx = flee.x * scoutCruise * 1.35;
        s.vy = flee.y * scoutCruise * 1.35;
        const nextScout = resolveObstacleCollision(
          sim.obstacleGrid,
          s.wx + s.vx * dt,
          s.wy + s.vy * dt,
          1.8,
          s.side,
          0,
          s.vx,
          s.vy,
          s.wx,
          s.wy,
        );
        s.wx = nextScout.x;
        s.wy = nextScout.y;

        s.animState = attackAnimActive(sim, s) ? 'attack' : 'move';
        if (s.cooldown <= 0 && (s.arrowsLeft ?? 0) > 0 && nearestD2 <= Math.pow(effectiveRangeFor(sim, s.unitType) * mods.rangeMult, 2)) {
          s.cooldown = 1.35;
          s.arrowsLeft = (s.arrowsLeft ?? 0) - 1;
          const scoutSpec = resolveUnitProjectileSpec(sim, s.unitType, { side: s.side });
          const motion = calcBallisticProjectile(
            Math.hypot(nearestEnemy.wx - s.wx, nearestEnemy.wy - s.wy),
            scoutSpec,
          );
          const animDur = startAttackAnim(sim, s, s.cooldown);
          s.pendingShot = {
            releaseAt: sim.timeAccumulator + animDur,
            projectile: {
              targetX: nearestEnemy.wx,
              targetY: nearestEnemy.wy,
              speed: motion.speed,
              arcHeight: motion.arcHeight,
              kind: scoutSpec.blendMode === 'additive' ? 'laser' : 'arrow',
              side: s.side,
              unitType: s.unitType,
              damage: def.stats.attack * 0.85,
              siegeDamage: 0,
              shape: scoutSpec.shape,
              length: scoutSpec.length,
              weight: scoutSpec.weight,
              areaRadius: scoutSpec.areaRadius,
              color: scoutSpec.color,
              blendMode: scoutSpec.blendMode,
              trail: scoutSpec.trail,
              size: scoutSpec.size,
              launchAngleDeg: motion.launchAngleDeg,
            },
            sfx: 'auto',
            sfxChance: 0,
            fallbackSfx: 'none',
          };
        }
      } else {
        if (
          s.scoutTargetX === undefined ||
          s.scoutTargetY === undefined ||
          Math.hypot(s.scoutTargetX - s.wx, s.scoutTargetY - s.wy) < 28
        ) {
          const nextT = pickScoutTarget(sim, s);
          s.scoutTargetX = nextT.x;
          s.scoutTargetY = nextT.y;
          s.personalWps = undefined;
        }
        let scDestX = s.scoutTargetX;
        let scDestY = s.scoutTargetY;
        const scClear = hasClearNavLine(sim.navGrid, s.side, s.wx, s.wy, scDestX, scDestY, true, 2.5);
        if (scClear) {
          s.personalWps = undefined;
        } else {
          if (s.personalWps && s.personalWps.length > 0 && s.personalNavVer === sim.navVersion) {
            while (s.personalWps.length > 0 && Math.hypot(s.personalWps[0].x - s.wx, s.personalWps[0].y - s.wy) < 14) {
              s.personalWps.shift();
            }
          }
          if (s.personalWps && s.personalWps.length > 0 && s.personalNavVer === sim.navVersion) {
            scDestX = s.personalWps[0].x;
            scDestY = s.personalWps[0].y;
          } else if (
            (soldierAstarBudget > 0 || s.isScout) &&
            (sim.timeAccumulator >= (s.personalPathAt ?? 0) || (s.stuckFrames ?? 0) >= 3)
          ) {
            if (soldierAstarBudget > 0) soldierAstarBudget--;
            s.personalWps = findGateFirstNavPath(sim, s.side, s.wx, s.wy, scDestX, scDestY);
            s.personalNavVer = sim.navVersion;
            s.personalPathAt = sim.timeAccumulator + 0.7;
            if (s.personalWps.length > 0) {
              scDestX = s.personalWps[0].x;
              scDestY = s.personalWps[0].y;
            }
          }
        }
        const aroundScout = steerAroundBlockingBuilding(sim.obstacleGrid, s.wx, s.wy, scDestX, scDestY, 2.5, s.side);
        const dx = aroundScout.tx - s.wx;
        const dy = aroundScout.ty - s.wy;
        const d = Math.hypot(dx, dy) || 1;
        const patrol = soldierMoveVectorTick(s, dx, dy);
        s.vx = patrol.x * scoutCruise;
        s.vy = patrol.y * scoutCruise;
        const prevScX = s.wx;
        const prevScY = s.wy;
        const nextScout = resolveObstacleCollision(
          sim.obstacleGrid,
          s.wx + s.vx * dt,
          s.wy + s.vy * dt,
          1.8,
          s.side,
          s.id % 2 === 0 ? 1 : -1,
          s.vx,
          s.vy,
          s.wx,
          s.wy,
        );
        s.wx = nextScout.x;
        s.wy = nextScout.y;
        if (nextScout.hitStructure !== null || Math.hypot(s.wx - prevScX, s.wy - prevScY) < 0.15) {
          s.stuckFrames = (s.stuckFrames ?? 0) + 1;
          if (s.stuckFrames >= 8) {
            const nextT = pickScoutTarget(sim, s);
            s.scoutTargetX = nextT.x;
            s.scoutTargetY = nextT.y;
            s.personalWps = findGateFirstNavPath(sim, s.side, s.wx, s.wy, nextT.x, nextT.y);
            s.personalNavVer = sim.navVersion;
            s.stuckFrames = 0;
          }
        } else {
          s.stuckFrames = 0;
        }
        const scDistNow = Math.hypot(scDestX - s.wx, scDestY - s.wy);
        if (s.scoutCheckAt === undefined || sim.timeAccumulator - s.scoutCheckAt >= 2) {
          if (s.scoutCheckDist !== undefined && scDistNow > s.scoutCheckDist - 4) {
            const nextT = pickScoutTarget(sim, s);
            s.scoutTargetX = nextT.x;
            s.scoutTargetY = nextT.y;
            s.personalWps = undefined;
            s.stuckFrames = 0;
          }
          s.scoutCheckAt = sim.timeAccumulator;
          s.scoutCheckDist = scDistNow;
        }
        const scMoved = Math.hypot(s.wx - prevScX, s.wy - prevScY);
        s.animState = attackAnimActive(sim, s)
          ? 'attack'
          : scMoved > Math.max(0.02, Math.hypot(s.vx, s.vy) * dt * 0.7)
            ? 'move'
            : 'rest';
      }
      continue;
    }

    // Field Medic: must get close (<= 44u, clear line) to heal wounded allies & routes cleanly through gates
    if (isMedic) {
      const home = getFaction(sim, s.side).town;
      const healRangeSq = 14 * 14; // bandage up-close: dulu 44u (13 m) terasa cheat
      const hasSupply = (s.arrowsLeft ?? 0) > 0;
      const medicOrderMarch = (sq.orderMoveTimer ?? 0) > 0 || sq.stance === 'retreat';
      // Medics share the same soldier cruise scale as every other unit
      // (stats.speed × 0.78 × 0.25); previously they moved at raw stats.speed,
      // ~5× faster than their squad.
      const medicBoost =
        (isPlayerTeam(sim, s.side) && sim.timeAccumulator < sim.activeBuffs.attackerSpeedBoostUntil
          ? 1.35
          : 1) *
        (sq.spdMult ?? 1) *
        (sq.stance === 'retreat' ? 1.24 : 1.0) *
        (sq.allyComradeBonus ?? 1);
      const medicCruise =
        def.stats.speed * 0.78 * 0.25 * mods.speedMult * medicBoost *
        roadSpeedFactorAt(sim, s.wx, s.wy);

      if (!hasSupply) {
        // Out of medical supply -> return to nearest allied barracks via gate-first pathfinding!
        const bar = findNearestMedicResupplyBarracks(sim, s.side, s.wx, s.wy);
        const distToBar = Math.hypot(bar.x - s.wx, bar.y - s.wy);
        if (distToBar <= 34) {
          s.arrowsLeft = def.stats.ammo ?? 12;
          s.cooldown = 1.0;
          s.vx = 0;
          s.vy = 0;
          s.personalWps = undefined;
          s.stuckFrames = 0;
          s.animState = 'rest';
          if (sim.particles.length < 700) {
            sim.particles.push({
              wx: s.wx,
              wy: s.wy,
              wz: 4,
              vx: 0,
              vy: 0,
              vz: 10,
              life: 0.7,
              maxLife: 0.7,
              r: 0.35,
              g: 0.95,
              b: 0.82,
              a: 0.95,
              size: 2.2,
            });
          }
        } else {
          moveMedicWithGatePath(s, sq, bar.x, bar.y, medicCruise * 1.08, sepX, sepY);
        }
      } else if (!medicOrderMarch && nearestEnemy && nearestD2 < 52 * 52) {
        // Backline safety: kite away from approaching enemies toward home/backline via gate-aware path
        const awayX = s.wx - nearestEnemy.wx;
        const awayY = s.wy - nearestEnemy.wy;
        const homeX = home.centerX - s.wx;
        const homeY = home.centerY - s.wy;
        const mx = awayX + homeX * 0.35;
        const my = awayY + homeY * 0.35;
        const mLen = Math.hypot(mx, my) || 1;
        const maxPos = sim.landscape.worldSize - 65;
        const kiteX = Math.max(65, Math.min(maxPos, s.wx + (mx / mLen) * 65));
        const kiteY = Math.max(65, Math.min(maxPos, s.wy + (my / mLen) * 65));
        moveMedicWithGatePath(s, sq, kiteX, kiteY, medicCruise * 1.05, sepX, sepY);
      } else if (
        !medicOrderMarch &&
        woundedAlly &&
        woundedAllyD2 <= healRangeSq &&
        hasClearNavLine(sim.navGrid, s.side, s.wx, s.wy, woundedAlly.wx, woundedAlly.wy, false, 0)
      ) {
        s.vx = 0;
        s.vy = 0;
        s.personalWps = undefined;
        s.stuckFrames = 0;
        faceSoldierToward(s, woundedAlly.wx - s.wx, woundedAlly.wy - s.wy, dt);
        s.animState = attackAnimActive(sim, s) ? 'attack' : 'rest';
        if (s.cooldown <= 0) {
          s.cooldown = 1.45;
          startAttackAnim(sim, s, s.cooldown);
          s.arrowsLeft = Math.max(0, (s.arrowsLeft ?? 0) - 1);
          const healAmt = 20;
          recordBalanceHeal(sim, s.side, s.unitType, Math.min(healAmt, woundedAlly.maxHp - woundedAlly.hp));
          woundedAlly.hp = Math.min(woundedAlly.maxHp, woundedAlly.hp + healAmt);
          if (sim.particles.length < 700) {
            for (let hp = 0; hp < 3; hp++) {
              sim.particles.push({
                wx: woundedAlly.wx + (detRandom() - 0.5) * 6,
                wy: woundedAlly.wy + (detRandom() - 0.5) * 6,
                wz: 2 + detRandom() * 4,
                vx: (detRandom() - 0.5) * 3,
                vy: (detRandom() - 0.5) * 3,
                vz: 8 + detRandom() * 6,
                life: 0.75,
                maxLife: 0.75,
                r: 0.32,
                g: 0.96,
                b: 0.52,
                a: 0.95,
                size: 2.0,
              });
            }
          }
          // Splash heal up to 2 nearby wounded allies
          let splash = 0;
          const wCx = Math.max(0, Math.min(gridCols - 1, Math.floor(woundedAlly.wx / CELL)));
          const wCy = Math.max(0, Math.min(gridCols - 1, Math.floor(woundedAlly.wy / CELL)));
          const nearB = _soldierBucketGrid[wCy * gridCols + wCx];
          if (nearB) {
            for (let k = 0; k < nearB.length && splash < 2; k++) {
              const ally = nearB[k];
              if (
                ally.alive &&
                ally.side === s.side &&
                ally.id !== woundedAlly.id &&
                ally.hp < ally.maxHp &&
                !(UNIT_DEFINITIONS[ally.unitType].category === 'siege' && ally.unitType !== 'field_medic')
              ) {
                const ad2 = (ally.wx - woundedAlly.wx) ** 2 + (ally.wy - woundedAlly.wy) ** 2;
                if (ad2 <= 28 * 28) {
                  recordBalanceHeal(sim, s.side, s.unitType, Math.min(16, ally.maxHp - ally.hp));
                  ally.hp = Math.min(ally.maxHp, ally.hp + 16);
                  splash++;
                }
              }
            }
          }
        }
      } else {
        // March with the squad in its own formation slot; only break formation to
        // reach a wounded ally when not under a marching order. (Previously medics
        // walked to sq.targetX/Y — the squad's far destination — so they abandoned
        // formation, bunched up and jammed with other units.)
        const followAlly = !medicOrderMarch && woundedAlly !== null;
        const formShift = getSquadFormationShift(sq);
        const tx = followAlly ? woundedAlly!.wx : sq.centerX + s.offsetX + formShift.x;
        const ty = followAlly ? woundedAlly!.wy : sq.centerY + s.offsetY + formShift.y;
        const stopDist = followAlly ? 14 : 2.2;
        const d = Math.hypot(tx - s.wx, ty - s.wy);
        if (d > stopDist) {
          const catchUp = followAlly ? 1 : 1 + Math.min(0.35, Math.max(0, d - 6) / 40);
          moveMedicWithGatePath(s, sq, tx, ty, medicCruise * catchUp, sepX, sepY);
        } else {
          s.vx = 0;
          s.vy = 0;
          s.stuckFrames = 0;
          s.animState = 'rest';
        }
      }
      continue;
    }

    // Both sides' siege engines & melee stormers attack adjacent ENEMY structures (gates, walls, barracks, palace!)
    // Ryan 22 Des: PRIORITAS balista/trebuchet = bangunan. Mesin ballistic punya min
    // range fisik (HA 95u, direct 28u) — target difilter di jendela [minRange..maxRange]
    // supaya tidak lagi FREEZE menatap tembok yang terlalu dekat (dulu: anim attack
    // tanpa menembak, tanpa cooldown, tanpa fallback = lock permanen).
    // Ryan 23 Des: RANGED ikut menyerang bangunan saat skuadnya memang mengincar
    // area bangunan musuh (tidak sedang mengejar skuad prajurit). Dulu archer/
    // fire_archer tidak PERNAH bisa merusak struktur → skuad ranged AI tiba di
    // benteng pemain lalu berdiri diam berkumpul jadi sasaran menara.
    const rangedStructureSnipe =
      def.category === 'ranged' &&
      (s.arrowsLeft ?? 0) > 0 &&
      !sq.attackTargetSquadId &&
      // Hanya saat tujuan skuad memang di area bangunan musuh (dekat target),
      // supaya skuad yang masih mars jauh tidak membakar desa pinggir jalan.
      Math.hypot(sq.targetX - s.wx, sq.targetY - s.wy) < 190;
    // Ryan 25 Des: prajurit yang damage bangunannya kecil tidak fokus ke
    // bangunan kalau ada pasukan musuh dalam jangkauan serangnya — lawan
    // dulu. Yang damage bangunannya tinggi (artileri 78/110, fire_archer 44)
    // tetap fokus ke bangunan; sisanya 0–7 (infanteri/pemanah/kavaleri).
    // Melewatkan serangan bangunan di sini membuat cooldown tetap 0 sehingga
    // blok serang-prajurit setelahnya langsung melawan musuh itu.
    const lowSiegeDamage = (def.stats.siegeDamage ?? 0) < 20;
    const enemySoldierInRange =
      lowSiegeDamage &&
      nearestEnemy !== null &&
      nearestD2 <= (effectiveRangeFor(sim, s.unitType) * mods.rangeMult + 6) ** 2;
    if (sq.stance !== 'retreat' && (def.category !== 'ranged' || rangedStructureSnipe) && s.cooldown <= 0 && !enemySoldierInRange) {
      const isBallisticEngine = s.unitType === 'heavy_artillery' || s.unitType === 'direct_artillery';
      // Ryan 22 Des: untuk serangan BANGUNAN, mesin ballistic pakai range penuh tema
      // (HA 200, direct 125) — BUKAN effectiveRangeFor yang di-cap 88u (cap itu untuk
      // duel prajurit). Dulu: HA hanya bisa menembak tembok di jendela 95..100u.
      const maxHitDist = isBallisticEngine
        ? def.stats.range * mods.rangeMult + 12
        : def.category === 'siege'
          ? effectiveRangeFor(sim, s.unitType) * mods.rangeMult + 12
          : def.category === 'ranged'
            ? // Ryan 23 Des: ranged menembak bangunan dari jangkauan tembaknya,
              // bukan 42u (standoff archer 82u — dulu tidak pernah masuk jendela ini).
              def.stats.range * mods.rangeMult + 6
            : 42;
      const minRangeEngine = s.unitType === 'heavy_artillery' ? 95 : 28;
      let structTarget: { st: PlacedStructure; distSq: number } | null;
      const myTeam = teamBySide[s.side] ?? (s.side === 'attacker' ? 0 : 1);
      if (isBallisticEngine) {
        // Jendela [minRange..maxRange]: kalau struktur terdekat < minRange, ambil
        // struktur lain yang masih terjangkau — BUKAN diam menatap.
        structTarget = findActiveEnemyStructInRange(
          s.wx,
          s.wy,
          myTeam,
          minRangeEngine * minRangeEngine,
          maxHitDist * maxHitDist,
        );
        if (s.unitType === 'heavy_artillery' && sq.attackTargetStructId) {
          // Ryan 25 Des: HA menembak bangunan TERDEKAT yang sudah ditugaskan
          // ke skuadnya (target otonom = bangunan utuh terdekat) kalau masih
          // dalam jendela tembak — jangan menyebar ke bangunan lain cuma
          // karena posisinya sedikit lebih dekat dari prajurit ini.
          const assigned = sim.structures.find((st) => st.id === sq.attackTargetStructId);
          if (assigned && !assigned.breached && assigned.hp > 0 && !assigned.isRepairing) {
            const aExt = getStructureHalfExtents(assigned);
            const adx = assigned.x + (aExt?.ox ?? 0) - s.wx;
            const ady = assigned.y + (aExt?.oy ?? 0) - s.wy;
            const ad2 = adx * adx + ady * ady;
            if (ad2 >= minRangeEngine * minRangeEngine && ad2 <= maxHitDist * maxHitDist) {
              structTarget = { st: assigned, distSq: ad2 };
            }
          }
        }
      } else if (def.category === 'ranged') {
        // Ryan 23 Des: ranged hanya mengincar struktur yang memang bisa dipukulnya
        // (gerbang, istana, barak, menara, dsb) — BUKAN tembok terdekat.
        structTarget = findNearestActiveEnemyStruct(
          s.wx,
          s.wy,
          myTeam,
          true,
          false,
        );
      } else {
        structTarget = findNearestActiveEnemyStruct(s.wx, s.wy, myTeam, false, false);
      }
      if (structTarget && structTarget.distSq <= maxHitDist * maxHitDist) {
        const st = structTarget.st;
        const canHit =
          def.category === 'siege' ||
          st.type === 'gatehouse' ||
          st.type === 'palace' ||
          st.type === 'barracks' ||
          st.type === 'forge' ||
          st.type === 'granary' ||
          st.type === 'market' ||
          st.type === 'house' ||
          st.type === 'watchtower' ||
          st.type === 'camp' ||
          st.type === 'palisade';

        if (canHit) {
          faceSoldierToward(s, st.x - s.wx, st.y - s.wy, dt);
          // Unit stasioner menembak: nolkan velocity — vx/vy basi dari mars
          // terakhir membuat override siegeMoving di renderer memutar klip
          // move terus di sisa cooldown (harusnya rest/berhenti).
          s.vx = 0;
          s.vy = 0;

          if (s.unitType === 'heavy_artillery' || s.unitType === 'direct_artillery') {
            const minRange = s.unitType === 'heavy_artillery' ? 95 : 28;
            if (structTarget.distSq >= minRange * minRange) {
              const isDirectArtillery = s.unitType === 'direct_artillery';
              s.cooldown = isDirectArtillery ? 2.5 : 6.2;
              const tx = st.x + (detRandom() - 0.5) * (isDirectArtillery ? 8 : 14);
              const ty = st.y + (detRandom() - 0.5) * (isDirectArtillery ? 8 : 14);
              const spec = resolveUnitProjectileSpec(sim, s.unitType, {
                side: s.side,
                isFireBuff:
                  isPlayerTeam(sim, s.side) && sim.timeAccumulator < sim.activeBuffs.attackerFireBoostUntil,
              });
              const projKind: Projectile['kind'] = isDirectArtillery
                ? (spec.blendMode === 'additive' && spec.length >= 6 ? 'laser' : 'arrow')
                : (spec.blendMode === 'additive' ? 'plasma' : 'boulder');
              const motion = calcBallisticProjectile(
                Math.hypot(tx - s.wx, ty - s.wy),
                spec,
                isDirectArtillery ? 1.05 : 1,
              );
              const animDur = startAttackAnim(sim, s, s.cooldown);
              s.pendingShot = {
                releaseAt: sim.timeAccumulator + animDur,
                projectile: {
                  targetX: tx,
                  targetY: ty,
                  speed: motion.speed,
                  arcHeight: motion.arcHeight,
                  kind: projKind,
                  side: s.side,
                  unitType: s.unitType,
                  damage: def.stats.attack,
                  siegeDamage:
                    def.stats.siegeDamage *
                    (isPlayerTeam(sim, s.side) && sim.timeAccumulator < sim.activeBuffs.attackerFireBoostUntil
                      ? 1.45
                      : 1),
                  shape: spec.shape,
                  length: spec.length,
                  weight: spec.weight,
                  areaRadius: spec.areaRadius,
                  color: spec.color,
                  blendMode: spec.blendMode,
                  trail: spec.trail,
                  size: spec.size,
                  launchAngleDeg: motion.launchAngleDeg,
                },
                sfx: resolveUnitAttackSfx(sim, s.unitType),
                sfxChance: 1,
                sfxIntensity: 1,
                fallbackSfx: 'structure_artillery',
                laserMuzzle: projKind === 'laser',
              };
            } else {
              // Ryan 22 Des: pengaman anti-freeze — mesin tidak seharusnya sampai sini
              // (target sudah difilter [minRange..maxRange]), tapi jangan pernah lock
              // tanpa cooldown. Re-check target singkat lalu lanjut.
              s.cooldown = 0.5;
            }
          } else if (def.category === 'ranged') {
            // Ryan 23 Des: tembakan ranged ke bangunan — damage = siegeDamage unit
            // apa adanya (archer 2 chip; fire_archer 44 anti-struktur), cooldown
            // lebih lambat dari swing melee, dan tetap memakan 1 amunisi.
            s.cooldown = s.unitType === 'fire_archer' ? 2.2 : 2.8;
            startAttackAnim(sim, s, s.cooldown);
            s.arrowsLeft = Math.max(0, (s.arrowsLeft ?? 0) - 1);
            applyStructureDamage(sim, st, def.stats.siegeDamage, def.name.en);
            if (detRandom() < 0.4 && sim.particles.length < 620) {
              sim.particles.push({
                wx: st.x + (detRandom() - 0.5) * 10,
                wy: st.y + (detRandom() - 0.5) * 10,
                wz: 8 + detRandom() * 8,
                vx: (detRandom() - 0.5) * 8,
                vy: (detRandom() - 0.5) * 8,
                vz: 12,
                life: 0.4,
                maxLife: 0.4,
                r: 0.95,
                g: 0.6,
                b: 0.25,
                a: 0.85,
                size: 1.8,
              });
            }
            const rangedStructSfx = resolveUnitAttackSfx(sim, s.unitType);
            if (rangedStructSfx !== 'auto') playUnitAttackSfx(rangedStructSfx, 1);
          } else {
            s.cooldown = def.category === 'siege' ? 1.25 : 1.05;
            startAttackAnim(sim, s, s.cooldown);
            // Ryan 22 Des: HP benteng naik × structureHpMult (tema). Damage unit
            // kategori SIEGE ikut diskalakan ×mult agar pace artileri tidak berubah
            // (dulu: 3 kavaleri membongkar gatehouse 1500 HP dalam hitungan detik).
            const structMult = def.category === 'siege' ? structureHpMultFor(sim, st.ownerSide) : 1;
            applyStructureDamage(
              sim,
              st,
              def.category === 'siege'
                ? def.stats.siegeDamage * structMult
                : Math.max(8, def.stats.siegeDamage),
              def.name.en,
            );
            if (def.category === 'siege' || detRandom() < 0.22) {
              sim.particles.push({
                wx: st.x,
                wy: st.y,
                wz: 8,
                vx: (detRandom() - 0.5) * 14,
                vy: (detRandom() - 0.5) * 14,
                vz: 18,
                life: 0.45,
                maxLife: 0.45,
                r: 0.95,
                g: 0.55,
                b: 0.2,
                a: 0.9,
                size: 2.2,
              });
            }
          }
        }
      }
    }

    const effectiveStatsRange =
      (def.category === 'ranged' || s.unitType === 'horse_archer') && (s.arrowsLeft ?? 0) <= 0
        ? 26
        : effectiveRangeFor(sim, s.unitType);
    // Ryan 19 Des: melee mengukur jangkauan ke BADAN mesin siege, bukan titik pusatnya.
    // Radius fisik siege (unitSpacing voxel tema × 0.45, min 5.2u) bisa melebihi jarak
    // serang infanteri (mis. 10u), sehingga prajurit terus terdorong fisika keluar dan
    // mengintari mesin tanpa pernah menyerang. Bonus = radius fisik target + margin senjata.
    let attackReach = effectiveStatsRange * mods.rangeMult;
    if (
      nearestEnemy &&
      def.category !== 'ranged' &&
      def.category !== 'siege'
    ) {
      const attackerPhysR = unitPhysRadiusFor(sim, s.unitType);
      const targetPhysR = unitPhysRadiusFor(sim, nearestEnemy.unitType);
      if (UNIT_DEFINITIONS[nearestEnemy.unitType].category === 'siege') {
        // Ryan 19 Des: melee vs mesin siege diukur dari PERMUKAAN badan mesin
        // (radius fisiknya), bukan titik pusat. Floor-nya ring dorong fisika
        // (radius siege + radius prajurit) supaya prajurit tidak mengintar;
        // hasilnya mereka berhenti TEPAT pada jarak serang dari badan mesin.
        attackReach = Math.max(attackReach + targetPhysR, targetPhysR + attackerPhysR + 0.6);
      } else {
        // Floor melee vs melee to physical contact radius so themes with range < 5
        // never get stuck unable to swing after separation pushes soldiers apart.
        attackReach = Math.max(attackReach, attackerPhysR + targetPhysR + 0.8);
      }
    }
    const attackRangeSq = attackReach * attackReach;
    const minRangeSq =
      s.unitType === 'heavy_artillery'
        ? (sim.sandboxMode ? 24 * 24 : 95 * 95)
        : 0;
    const marchingOrderActive = (sq.orderMoveTimer ?? 0) > 0;
    // Organic push-in: ~30% of ranged/infantry soldiers advance slightly inside
    // max range so units naturally press forward instead of halting on the edge.
    const wantsCloserStep =
      def.category === 'ranged' &&
      (s.arrowsLeft ?? 0) > 0 &&
      sq.stance === 'attack' &&
      s.id % 10 < 3 &&
      nearestD2 > (attackReach * 0.72) ** 2;

    // ── Ryan 21 Des: archer kite-retreat ────────────────────────────────────
    // Busur kaki hanya bisa melepaskan anak panah ke target dalam FOV ±45° di
    // depan badan. Saat nyawa < 50% dan musuh menutup < 70% jarak tembak,
    // pemanah memutar badan dan LARI menjauh — musuh keluar dari FOV sehingga
    // tidak mungkin menembak sambil mundur. Latch bertahan sampai ia kembali
    // mendekati jarak tembak maksimum (0.85 × range), lalu menoleh & menembak.
    if (
      s.unitType === 'archer' &&
      sq.stance !== 'retreat' &&
      !marchingOrderActive &&
      (s.arrowsLeft ?? 0) > 0
    ) {
      if (
        !s.kiting &&
        nearestEnemy &&
        s.hp < s.maxHp * 0.5 &&
        nearestD2 < (attackReach * 0.7) ** 2
      ) {
        s.kiting = true;
      } else if (
        s.kiting &&
        (!nearestEnemy ||
          s.hp >= s.maxHp * 0.5 ||
          (s.arrowsLeft ?? 0) <= 0 ||
          nearestD2 >= (attackReach * 0.85) ** 2)
      ) {
        s.kiting = false;
      }
    }
    const kiteRetreat = s.kiting === true && sq.stance !== 'retreat' && !marchingOrderActive;

    if (
      sq.stance !== 'retreat' &&
      !marchingOrderActive &&
      nearestEnemy &&
      nearestD2 <= attackRangeSq &&
      nearestD2 >= minRangeSq &&
      !wantsCloserStep &&
      !kiteRetreat
    ) {
      faceSoldierToward(s, nearestEnemy.wx - s.wx, nearestEnemy.wy - s.wy, dt);

      // Stagger initial bow draw when a ranged squad first enters range so arrows don't clump into 1 simultaneous blob
      if (!s.attackStaggerDone && def.category === 'ranged' && s.cooldown <= 0) {
        s.cooldown = 0.06 + detRandom() * 1.15;
        s.attackStaggerDone = true;
      }

      // FOV ±45° (Ryan 21 Des): pemanah hanya bisa menembak target di depan
      // hadapannya (s.heading). Badan mengikuti arah gerak, jadi sambil lari
      // mundur — musuh ada di belakang — pemanah mekanis TIDAK BISA menembak.
      let archerFovOk = true;
      if (s.unitType === 'archer' && nearestEnemy) {
        const aim = Math.atan2(nearestEnemy.wy - s.wy, nearestEnemy.wx - s.wx);
        const diff = Math.atan2(Math.sin(aim - (s.heading ?? 0)), Math.cos(aim - (s.heading ?? 0)));
        archerFovOk = Math.abs(diff) <= Math.PI / 4;
      }

      if (s.cooldown <= 0) {
        const canVolley =
          archerFovOk &&
          (s.unitType === 'heavy_artillery' ||
            s.unitType === 'direct_artillery' ||
            // horse_archer (Mobile Skirmisher) categorinya 'cavalry' tapi
            // bertarung ranged — tanpa ini dia melee diam-diam (damage tanpa
            // proyektil = serangan "invisible").
            ((def.category === 'ranged' || s.unitType === 'horse_archer') && (s.arrowsLeft ?? 0) > 0));
        if (canVolley) {
          if (s.unitType === 'heavy_artillery') {
            s.cooldown = unitReloadSecondsFor(sim, s.side, s.unitType) * (0.9 + detRandom() * 0.2);
          } else if (s.unitType === 'direct_artillery') {
            s.cooldown = unitReloadSecondsFor(sim, s.side, s.unitType) * (0.9 + detRandom() * 0.2);
          } else {
            s.arrowsLeft = (s.arrowsLeft ?? 0) - 1;
            const baseReload = unitReloadSecondsFor(sim, s.side, s.unitType);
            // Randomize per-shot cadence around base reload so volleys ripple continuously instead of syncing up
            s.cooldown = baseReload * (0.74 + detRandom() * 0.54);
          }
          // Animasi attack mulai sekarang; proyektil dilepas setelah animasi selesai.
          const animDur = startAttackAnim(sim, s, s.cooldown);
          const releaseAt = sim.timeAccumulator + animDur;
          if (detRandom() > mods.accuracyPenalty) {
            const isFire =
              s.unitType === 'fire_archer' ||
              (isPlayerTeam(sim, s.side) && sim.timeAccumulator < sim.activeBuffs.attackerFireBoostUntil);
            const attackerMoraleMods = isPlayerTeam(sim, s.side) ? playerMoraleMods : enemyMoraleMods;
            const spec = resolveUnitProjectileSpec(sim, s.unitType, {
              side: s.side,
              isFireBuff: isFire,
            });
            const statScatter = getUnitStatsForSide(sim, s.side, s.unitType).scatter;
            const scatter =
              typeof statScatter === 'number' && statScatter >= 0
                ? statScatter
                : spec.areaRadius >= 10 ? 20 : spec.speed >= 250 ? 6 : 16; // 38→20 (22 Des): batu HA tak pernah membunuh; override tema: unitStats.scatter
            const tx = nearestEnemy.wx + (detRandom() - 0.5) * scatter;
            const ty = nearestEnemy.wy + (detRandom() - 0.5) * scatter;
            const kind: Projectile['kind'] =
              s.unitType === 'heavy_artillery'
                ? spec.blendMode === 'additive'
                  ? 'plasma'
                  : 'boulder'
                : spec.blendMode === 'additive' && spec.length >= 6
                  ? 'laser'
                  : isFire
                    ? 'fire_arrow'
                    : 'arrow';
            const motion = calcBallisticProjectile(
              Math.hypot(tx - s.wx, ty - s.wy),
              spec,
              spec.weight >= 10 ? 1 : 0.92 + detRandom() * 0.16,
            );
            const fallbackSfx: PendingShotFallbackSfx =
              kind === 'laser'
                ? 'laser'
                : kind === 'plasma'
                  ? 'plasma'
                  : s.unitType === 'heavy_artillery'
                    ? 'heavy_siege'
                    : s.unitType === 'direct_artillery'
                      ? 'direct'
                      : 'volley';
            s.pendingShot = {
              releaseAt,
              projectile: {
                targetX: tx,
                targetY: ty,
                speed: motion.speed,
                arcHeight: motion.arcHeight,
                kind,
                side: s.side,
                unitType: s.unitType,
                damage:
                  def.stats.attack *
                  sq.atkMult *
                  attackerMoraleMods.atkMult *
                  (isFire ? mods.fireMult : 1),
                siegeDamage: def.stats.siegeDamage * sq.atkMult,
                shape: spec.shape,
                length: spec.length,
                weight: spec.weight,
                areaRadius: spec.areaRadius,
                color: spec.color,
                blendMode: spec.blendMode,
                trail: spec.trail,
                size: spec.size,
                launchAngleDeg: motion.launchAngleDeg,
              },
              sfx: resolveUnitAttackSfx(sim, s.unitType),
              sfxChance: 0.2,
              sfxIntensity: 0.9,
              fallbackSfx,
              laserMuzzle: kind === 'laser',
            };
          }
        } else if (
          (def.category === 'ranged' || s.unitType === 'horse_archer') &&
          nearestD2 <= (26 * mods.rangeMult) ** 2
        ) {
          // Out of arrows -> fights hand-to-hand.
          s.cooldown = unitReloadSecondsFor(sim, s.side, s.unitType, 0.95);
          startAttackAnim(sim, s, s.cooldown);
          const attackerMoraleMods = isPlayerTeam(sim, s.side) ? playerMoraleMods : enemyMoraleMods;
          const defenderMoraleMods = isPlayerTeam(sim, nearestEnemy.side) ? playerMoraleMods : enemyMoraleMods;
          const victimSq = squadMap.get(nearestEnemy.squadId);
          const atkBonus =
            (isPlayerTeam(sim, s.side) && sim.timeAccumulator < sim.activeBuffs.attackerSpeedBoostUntil
              ? 1.35
              : 1) *
            sq.atkMult *
            attackerMoraleMods.atkMult;
          const defBuffMult =
            isPlayerTeam(sim, nearestEnemy.side) &&
            sim.timeAccumulator < sim.activeBuffs.attackerDefenseBoostUntil
              ? 0.70
              : 1;
          const effectiveDef =
            getUnitStatsForSide(sim, nearestEnemy.side, nearestEnemy.unitType).defense *
            (victimSq?.defMult ?? 1) *
            defenderMoraleMods.defMult;
          const dmg = Math.max(3, (unitStats.attack * 0.42 * atkBonus - effectiveDef * 0.35) * defBuffMult);
          recordBalanceDamage(sim, s.side, s.unitType, dmg);
          nearestEnemy.hp -= dmg;
          const meleeSfx = resolveUnitAttackSfx(sim, s.unitType);
          if (meleeSfx !== 'auto') {
            if (detRandom() < 0.35) playUnitAttackSfx(meleeSfx, 0.9);
          } else if (s.unitType === 'heavy_artillery') {
            soundFX.playSiegeImpact(0.75);
          } else if (s.unitType === 'direct_artillery') {
            soundFX.playDirectArtillery();
          } else if (detRandom() < 0.28) {
            soundFX.playSwordClash(0.8 + detRandom() * 0.4);
          }
          // Ryan 19 Des: unit dengan attackSfx kustom = hanya suara itu yang
          // bunyi; jangan tumpuk grunt generik di atasnya.
          if (meleeSfx === 'auto' && nearestEnemy.hp > 0 && detRandom() < 0.14) {
            soundFX.playHitGrunt(0.85);
          }
          if (nearestEnemy.hp <= 0) {
            killSoldierWithImpact(sim, nearestEnemy, s.wx, s.wy, false, {
              side: s.side,
              unitType: s.unitType,
            });
          }
        } else {
          s.cooldown = unitReloadSecondsFor(sim, s.side, s.unitType, 0.85);
          startAttackAnim(sim, s, s.cooldown);
          const attackerMoraleMods = isPlayerTeam(sim, s.side) ? playerMoraleMods : enemyMoraleMods;
          const defenderMoraleMods = isPlayerTeam(sim, nearestEnemy.side) ? playerMoraleMods : enemyMoraleMods;
          const victimSq = squadMap.get(nearestEnemy.squadId);
          const atkBonus =
            (isPlayerTeam(sim, s.side) && sim.timeAccumulator < sim.activeBuffs.attackerSpeedBoostUntil
              ? 1.35
              : 1) *
            sq.atkMult *
            attackerMoraleMods.atkMult;
          const defBuffMult =
            isPlayerTeam(sim, nearestEnemy.side) &&
            sim.timeAccumulator < sim.activeBuffs.attackerDefenseBoostUntil
              ? 0.70
              : 1;
          const effectiveDef =
            getUnitStatsForSide(sim, nearestEnemy.side, nearestEnemy.unitType).defense *
            (victimSq?.defMult ?? 1) *
            defenderMoraleMods.defMult;
          const victimCat = UNIT_DEFINITIONS[nearestEnemy.unitType].category;
          // Tactical rock-paper-scissors counter multipliers
          let counterMult = 1.0;
          if ((s.unitType === 'spearman' || s.unitType === 'halberdier') && victimCat === 'cavalry') {
            counterMult = 1.65;
          } else if (def.category === 'cavalry' && (victimCat === 'ranged' || victimCat === 'siege')) {
            counterMult = 1.35;
          }
          const dmg = Math.max(3, (unitStats.attack * atkBonus * counterMult - effectiveDef * 0.25) * defBuffMult);
          recordBalanceDamage(sim, s.side, s.unitType, dmg);
          nearestEnemy.hp -= dmg;
          const meleeSfx = resolveUnitAttackSfx(sim, s.unitType);
          if (meleeSfx !== 'auto') {
            if (detRandom() < 0.35) playUnitAttackSfx(meleeSfx, 0.9);
          } else if (s.unitType === 'heavy_artillery') {
            soundFX.playSiegeImpact(0.75);
          } else if (s.unitType === 'direct_artillery') {
            soundFX.playDirectArtillery();
          } else if (detRandom() < 0.28) {
            soundFX.playSwordClash(0.8 + detRandom() * 0.4);
          }
          // Ryan 19 Des: unit dengan attackSfx kustom = hanya suara itu yang
          // bunyi; jangan tumpuk grunt generik di atasnya.
          if (meleeSfx === 'auto' && nearestEnemy.hp > 0 && detRandom() < 0.14) {
            soundFX.playHitGrunt(0.85);
          }
          if (nearestEnemy.hp <= 0) {
            killSoldierWithImpact(
              sim,
              nearestEnemy,
              s.wx,
              s.wy,
              def.category === 'cavalry' || s.unitType === 'halberdier',
              { side: s.side, unitType: s.unitType },
            );
          }
        }
      }
    } else {
      const rad = Math.max(def.category === 'siege' ? 4.2 : 1.8, unitSpacingFor(sim, s.unitType) * 0.3);
      const formShift = getSquadFormationShift(sq);
      let formTargetX = sq.centerX + s.offsetX + formShift.x;
      let formTargetY = sq.centerY + s.offsetY + formShift.y;
      // The rigid formation shift above clears buildings for the whole squad;
      // here we only keep the target inside the map bounds.
      const formMaxPos = sim.obstacleGrid.worldSize - 45;
      formTargetX = Math.max(45, Math.min(formMaxPos, formTargetX));
      formTargetY = Math.max(45, Math.min(formMaxPos, formTargetY));
      // Squad-settle: stop with the group once most of the rally squad has
      // arrived (see settledSquads above); only applies near the own slot.
      const settledStop =
        settledSquads.has(sq.id) &&
        Math.hypot(formTargetX - s.wx, formTargetY - s.wy) <= 12;

      let destX = formTargetX;
      let destY = formTargetY;
      let isChasingEnemy = false;

      const isFollowingFreshOrder = (sq.orderMoveTimer ?? 0) > 0;
      if (
        !isFollowingFreshOrder &&
        nearestEnemy &&
        sq.stance !== 'hold' &&
        sq.stance !== 'retreat'
      ) {
        const distToCmd = Math.hypot(nearestEnemy.wx - sq.centerX, nearestEnemy.wy - sq.centerY);
        const maxChaseDist =
          def.category === 'ranged' || def.category === 'siege'
            ? Math.max(sq.cohesionRadius * 2.1, 180)
            : sq.cohesionRadius * 2.1;
        // Ranged soldiers outside effective range while attacking MUST step forward
        // instead of freezing in `rest` at Speed 0.0 with Cooldown 0.00s.
        if (distToCmd < maxChaseDist) {
          destX = nearestEnemy.wx + s.scatterJitterX * 0.22;
          destY = nearestEnemy.wy + s.scatterJitterY * 0.22;
          isChasingEnemy = true;
        }
      }
      // NOTE: formation-slot march must not add per-soldier scatter jitter.
      // The old `destX += scatterJitterX * 0.35` (up to ±4.5u) shifted every
      // soldier's marching target off its slot, causing tight ranks to overlap
      // and turn-limited units (cavalry/artillery) to veer and get stuck.
      // Organic variety already comes from the formation slot jitter itself.

      const rawGoalX = destX;
      const rawGoalY = destY;
      const goalDist = Math.hypot(rawGoalX - s.wx, rawGoalY - s.wy);
      const goalClear =
        goalDist < 18 || hasClearNavLine(sim.navGrid, s.side, s.wx, s.wy, rawGoalX, rawGoalY, true, 3.0);

      if (goalClear) {
        s.personalWps = undefined;
      } else {
        // Expire personal path immediately if the squad moved significantly or reached the final personal waypoint
        if (
          s.personalWps &&
          (s.personalNavVer !== sim.navVersion ||
            s.personalGoalX === undefined ||
            s.personalGoalY === undefined ||
            Math.hypot(rawGoalX - s.personalGoalX, rawGoalY - s.personalGoalY) > 26)
        ) {
          s.personalWps = undefined;
        }
        if (s.personalWps && s.personalWps.length > 0) {
          while (s.personalWps.length > 0) {
            const p0 = s.personalWps[0];
            if (Math.hypot(p0.x - s.wx, p0.y - s.wy) < 14) {
              s.personalWps.shift();
              continue;
            }
            if (
              s.personalWps.length > 1 &&
              hasClearNavLine(sim.navGrid, s.side, s.wx, s.wy, s.personalWps[1].x, s.personalWps[1].y, s.personalWps.length === 2, 3.0)
            ) {
              s.personalWps.shift();
              continue;
            }
            break;
          }
        }

        // 1. Follow existing personal A* detour if still valid
        if (s.personalWps && s.personalWps.length > 0) {
          destX = s.personalWps[0].x;
          destY = s.personalWps[0].y;
        } else if (
          sq.waypoints &&
          sq.waypoints.length > 1 &&
          hasClearNavLine(sim.navGrid, s.side, s.wx, s.wy, sq.waypoints[0].x, sq.waypoints[0].y, true, 2.5)
        ) {
          // 2. Funnel around the squad's current A* corner waypoint. Keep 0.75×
          // formation offsets: the old 0.14× compressed slots inside each
          // other's physical diameter (siege engines/artillery are ~14u wide and
          // jammed into a single point at every corner waypoint).
          const wp0 = sq.waypoints[0];
          destX = wp0.x + s.offsetX * 0.75;
          destY = wp0.y + s.offsetY * 0.75;
        } else if (
          sq.recentCornerWp &&
          sq.recentCornerWp.until > sim.timeAccumulator &&
          hasClearNavLine(sim.navGrid, s.side, s.wx, s.wy, sq.recentCornerWp.x, sq.recentCornerWp.y, true, 2.5)
        ) {
          // 3. Stragglers behind a fortress corner route cleanly via the corner waypoint the squad just rounded
          destX = sq.recentCornerWp.x + s.offsetX * 0.75;
          destY = sq.recentCornerWp.y + s.offsetY * 0.75;
        } else if (
          soldierAstarBudget > 0 &&
          (sim.timeAccumulator >= (s.personalPathAt ?? 0) || (s.stuckFrames ?? 0) >= 3) &&
          consumeAstarBudget(false)
        ) {
          // 4. Compute throttled personal A* escape path around walls & corner watchtowers
          soldierAstarBudget--;
          const p = findGateFirstNavPath(sim, s.side, s.wx, s.wy, rawGoalX, rawGoalY);
          s.personalWps = p;
          s.personalNavVer = sim.navVersion;
          s.personalGoalX = rawGoalX;
          s.personalGoalY = rawGoalY;
          s.personalPathAt = sim.timeAccumulator + 0.55 + (s.id % 5) * 0.1;
          if (p.length > 0) {
            destX = p[0].x;
            destY = p[0].y;
          }
        }
      }

      const hasSqDetour = Boolean(
        (sq.waypoints && sq.waypoints.length > 1) || (s.personalWps && s.personalWps.length > 1),
      );
      if (def.category !== 'siege') {
        const steered = !hasSqDetour
          ? getBreachOrGateSteer(
              sim.structures,
              towns,
              s.wx,
              s.wy,
              destX,
              destY,
              s.side,
              sim.obstacleGrid.teamBySide,
            )
          : { tx: destX, ty: destY };
        const aroundBld = steerAroundBlockingBuilding(
          sim.obstacleGrid,
          s.wx,
          s.wy,
          steered.tx,
          steered.ty,
          2.6,
          s.side,
          sq.attackTargetStructId,
        );
        destX = aroundBld.tx;
        destY = aroundBld.ty;
      } else {
        // Siege engines also steer cleanly around friendly palisades & buildings while marching
        const aroundBld = steerAroundBlockingBuilding(
          sim.obstacleGrid,
          s.wx,
          s.wy,
          destX,
          destY,
          4.8,
          s.side,
          sq.attackTargetStructId,
        );
        destX = aroundBld.tx;
        destY = aroundBld.ty;
      }

      // Damp separation jitter near the final goal: the neighbour-push sum
      // is comparable to the arrival radius, so it flips the desired heading
      // every tick and the soldier vibrates instead of settling. goalDist is
      // the distance to the soldier's own slot (rawGoalX/Y above).
      let dx = destX - s.wx;
      let dy = destY - s.wy;
      // Arrival distance grows with the unit's minimum turn radius: a horse
      // whose turn circle (~6.5u at cruise) is wider than the old fixed 1.8u
      // could orbit its slot forever without ever counting as arrived.
      const turnRate = soldierTurnRate(s.unitType);
      const arriveDist = Number.isFinite(turnRate)
        ? Math.max(1.8, Math.min(4, ((def.stats.turnRadius ?? 0) / WORLD_UNIT_METERS) * 0.1))
        : 1.8;
      // Kite-retreat: tujuan gerak sementara = titik menjauh dari musuh
      // terdekat (menjaga jarak tembak), bukan slot formasi / arah ke musuh.
      if (kiteRetreat && nearestEnemy) {
        const ex = s.wx - nearestEnemy.wx;
        const ey = s.wy - nearestEnemy.wy;
        const el = Math.hypot(ex, ey) || 1;
        dx = (ex / el) * 40;
        dy = (ey / el) * 40;
      }
      if (!kiteRetreat) {
        const avoided = steerAroundAllies(s, dx, dy, arriveDist);
        dx = avoided.x;
        dy = avoided.y;
      }
      const dist = Math.hypot(dx, dy);

      if (kiteRetreat || (dist > arriveDist && (!settledStop || isChasingEnemy))) {
        const spdBoost =
          (isPlayerTeam(sim, s.side) && sim.timeAccumulator < sim.activeBuffs.attackerSpeedBoostUntil
            ? 1.35
            : 1) *
          sq.spdMult *
          (sq.stance === 'retreat' ? 1.24 : 1.0) *
          (sq.allyComradeBonus ?? 1);
        // Slow down on final approach for units with a real turn radius:
        // at full speed the horse's turn circle is wider than its arrival
        // radius, so it orbits instead of stopping. Slower => tighter turn
        // circle => it can spiral into its slot. Infantry (infinite turn
        // rate) is unaffected. Only apply this when the formation slot itself
        // is nearly stationary — during a march the slot moves at ~0.92× the
        // soldier's max speed, so slowing down here made cavalry/artillery
        // permanently lag behind and oscillate around a point behind their slot.
        const baseSpd =
          def.stats.speed * 0.78 * 0.25 * mods.speedMult * spdBoost *
          roadSpeedFactorAt(sim, s.wx, s.wy);
        const slotSpeed = Math.hypot(sq.centerVx ?? 0, sq.centerVy ?? 0);
        const slowApproach = Number.isFinite(turnRate) && slotSpeed < baseSpd * 0.5;
        const approach = slowApproach ? Math.min(1, Math.max(0.5, dist / 14)) : 1;
        // Catch-up boost: a soldier knocked out of its formation slot (crowd
        // push, turn arc, regrouping after a move order) must be able to close
        // the gap quickly instead of trailing behind for the whole march at the
        // old 8% speed margin. Smooth ramp (1.0 → 1.35×) kicks in only when
        // more than ~6u off-slot, so steady-state formation speed is unchanged.
        const catchUp = kiteRetreat ? 1 : 1 + Math.min(0.35, Math.max(0, dist - 6) / 40);
        // Sprint panik saat kite: lari menyelamatkan diri lebih cepat dari langkah mars.
        const spd = baseSpd * approach * catchUp * (kiteRetreat ? 1.25 : 1);
        let step = Math.min(dist, spd * dt);
        const prevWx = s.wx;
        const prevWy = s.wy;
        const now = sim.timeAccumulator;
        const escaping = (s.cornerEscapeUntil ?? 0) > now && s.cornerEscapeAngle !== undefined;
        const canReverse = def.category === 'siege' && Number.isFinite(turnRate);
        let spdUsed = spd;
        let reversing = canReverse && s.reversing === true;
        if (reversing) {
          if (now - (s.reverseStartedAt ?? now) > 15) {
            s.reversing = false;
            reversing = false;
          } else if (
            ((sim.tick + s.id) & 7) === 0 &&
            canDriveTurnArc(s, Math.atan2(dy, dx), rad, baseSpd)
          ) {
            // Enough room behind us now: the forward turning arc is clear.
            s.reversing = false;
            reversing = false;
          }
        }
        let moveX: number;
        let moveY: number;
        if (reversing) {
          clearSoldierMoveLeg(s);
          // Back straight along the sprite's facing axis (no sideways slide),
          // capped at 25% of forward speed.
          moveX = -_facing8Cos[s.angle];
          moveY = -_facing8Sin[s.angle];
          spdUsed = baseSpd * 0.25;
          step = Math.min(dist, spdUsed * dt);
        } else if (escaping) {
          clearSoldierMoveLeg(s);
          const ea = s.cornerEscapeAngle!;
          moveX = _facing8Cos[ea];
          moveY = _facing8Sin[ea];
          s.angle = ea;
          s.heading = worldHeadingFromFacing8(ea);
        } else {
          const move = soldierMoveVectorTick(s, dx, dy);
          moveX = move.x;
          moveY = move.y;
        }
        let next = resolveObstacleCollision(
          sim.obstacleGrid,
          prevWx + moveX * step,
          prevWy + moveY * step,
          rad,
          s.side,
          s.id % 2 === 0 ? 1 : -1,
          dx,
          dy,
          prevWx,
          prevWy,
        );
        let movedStep = Math.hypot(next.x - prevWx, next.y - prevWy);

        // Corner pin escape: hysteresis on the 8-dir sprite facing can keep a
        // unit walking straight into a building/wall corner while the bearing
        // to its slot is already around the corner (advance -> pushed back ->
        // advance ... jitter for seconds). When the chosen 8-dir vector is
        // obstructed or makes no headway, lock onto the nearest 8-dir sector
        // that slides along the obstruction toward the clear side and hold it
        // briefly so it actually rounds the corner. Still strictly
        // sprite-direction movement (no sideways sliding).
        const goalLen0 = Math.hypot(dx, dy) || 1;
        const gdx0 = dx / goalLen0;
        const gdy0 = dy / goalLen0;
        const forwardStep = ((next.x - prevWx) * gdx0 + (next.y - prevWy) * gdy0) / Math.max(step, 1e-6);
        const hedged = next.hitStructure !== null || forwardStep < 0.35;
        if (reversing) {
          // While backing off: if the rear is blocked too, stop reversing and
          // let the normal forward/corner-escape logic handle it next frame.
          const backProg = ((next.x - prevWx) * moveX + (next.y - prevWy) * moveY) / Math.max(step, 1e-6);
          if ((next.hitStructure !== null && backProg < 0.3) || movedStep < step * 0.25) {
            s.reversing = false;
          }
        } else if (step > 1e-4) {
          let released = false;
          if (escaping && ((sim.tick + s.id) & 3) === 0) {
            // Hand control back to normal facing only once the direct 8-dir
            // toward the slot is clear over a short lookahead (a one-step gap
            // inside the collider clearance margin is not "clear" yet).
            const desiredAng = Math.atan2(dy, dx);
            const directIdx = facing8FromVector(Math.cos(desiredAng), Math.sin(desiredAng));
            const dh = worldHeadingFromFacing8(directIdx);
            const look = Math.min(dist, Math.max(step * 10, 0.35));
            const dprobe = resolveObstacleCollision(
              sim.obstacleGrid,
              prevWx + Math.cos(dh) * look,
              prevWy + Math.sin(dh) * look,
              rad,
              s.side,
              0,
              undefined,
              undefined,
              prevWx,
              prevWy,
            );
            const dpm = Math.hypot(dprobe.x - prevWx, dprobe.y - prevWy);
            if (dprobe.hitStructure === null && dpm >= look * 0.85) {
              s.cornerEscapeUntil = 0;
              s.cornerEscapeAngle = undefined;
              released = true;
            }
          }
          if (released) {
            // Normal facing resumes next frame.
          } else if (escaping) {
            // Committed sidestep must still have clear room ahead; if it is
            // a dead end as well, drop the commitment so the next frame can
            // pick another sector (stored preference tried first). Otherwise
            // keep it alive — sliding along the wall face counts as hedged
            // (little forward progress toward the slot yet) until the corner
            // or end of the obstruction is actually cleared.
            const look = Math.max(step * 4, 0.25);
            const lp = resolveObstacleCollision(
              sim.obstacleGrid,
              prevWx + moveX * look,
              prevWy + moveY * look,
              rad,
              s.side,
              0,
              undefined,
              undefined,
              prevWx,
              prevWy,
            );
            const lpm = Math.hypot(lp.x - prevWx, lp.y - prevWy);
            if (lpm < look * 0.35) {
              s.cornerEscapeUntil = 0;
            } else {
              s.cornerEscapeUntil = now + 1.2;
            }
          } else if (hedged) {
            let startedReverse = false;
            if (canReverse && next.hitStructure !== null && forwardStep < 0.45) {
              // Nose blocked against a building/corner: back straight along the
              // sprite's facing axis (max 25% forward speed) to create room for
              // the minimum turning radius. Reversal keeps s.angle unchanged.
              const backH = worldHeadingFromFacing8(s.angle);
              const bmx = -Math.cos(backH);
              const bmy = -Math.sin(backH);
              const rSpd = baseSpd * 0.25;
              const rStep = Math.min(dist, rSpd * dt);
              const look = Math.max(0.4, rStep * 8);
              if (rStep > 1e-4) {
                const lp = resolveObstacleCollision(
                  sim.obstacleGrid,
                  prevWx + bmx * look,
                  prevWy + bmy * look,
                  rad,
                  s.side,
                  0,
                  undefined,
                  undefined,
                  prevWx,
                  prevWy,
                );
                const lpm = Math.hypot(lp.x - prevWx, lp.y - prevWy);
                if (lpm >= look * 0.45) {
                  const rp = resolveObstacleCollision(
                    sim.obstacleGrid,
                    prevWx + bmx * rStep,
                    prevWy + bmy * rStep,
                    rad,
                    s.side,
                    0,
                    undefined,
                    undefined,
                    prevWx,
                    prevWy,
                  );
                  const rpm = Math.hypot(rp.x - prevWx, rp.y - prevWy);
                  if (rpm >= rStep * 0.25) {
                    s.reversing = true;
                    s.reverseStartedAt = now;
                    next = rp;
                    movedStep = rpm;
                    moveX = bmx;
                    moveY = bmy;
                    spdUsed = rSpd;
                    step = rStep;
                    startedReverse = true;
                  }
                }
              }
            }
            if (!startedReverse) {
              {
                const desiredAng = Math.atan2(dy, dx);
                const baseIdx = facing8FromVector(Math.cos(desiredAng), Math.sin(desiredAng));
              const baseCenter = worldHeadingFromFacing8(baseIdx);
              const desiredOffset = Math.atan2(
                Math.sin(desiredAng - baseCenter),
                Math.cos(desiredAng - baseCenter),
              );
              const ordered = _cornerEscapeOrdered;
              for (let idx = 0; idx < 8; idx++) {
                const h = worldHeadingFromFacing8(idx as FacingAngle8);
                const signed = Math.atan2(Math.sin(h - desiredAng), Math.cos(h - desiredAng));
                const slot = ordered[idx];
                slot.idx = idx as FacingAngle8;
                slot.diff = Math.abs(signed);
                slot.signed = signed;
              }
              ordered.sort((a, b) => {
                if (Math.abs(a.diff - b.diff) > 1e-3) return a.diff - b.diff;
                const am = Math.sign(a.signed) === Math.sign(desiredOffset) ? 0 : 1;
                const bm = Math.sign(b.signed) === Math.sign(desiredOffset) ? 0 : 1;
                return am - bm;
              });
              // If we've been sliding around this obstruction, keep the same
              // side instead of flip-flopping when the slot's bearing crosses 0.
              if (s.cornerEscapeAngle !== undefined) {
                const keepIdx = ordered.findIndex((c) => c.idx === s.cornerEscapeAngle);
                if (keepIdx > 0) {
                  const [keep] = ordered.splice(keepIdx, 1);
                  ordered.unshift(keep);
                }
              }
              // Look ahead past the collider clearance margin (a single step
              // can fit inside the 0.08u pushout cushion even when the sector
              // is a dead end into the wall). Prefer the sector that slides
              // with the most actual progress (usually along the obstacle face)
              // so the unit does not grind into the corner with its 45° x-part.
              const look = Math.max(step * 6, 0.3);
              let bestIdx: FacingAngle8 | null = null;
              let bestScore = -Infinity;
              let bestNext: { x: number; y: number; hitStructure: PlacedStructure | null } | null = null;
              let bestMx = 0;
              let bestMy = 0;
              let bestPm = 0;
              for (const cand of ordered) {
                if (cand.idx === s.angle || cand.diff > Math.PI * 0.75) continue;
                const h = worldHeadingFromFacing8(cand.idx);
                const mx = Math.cos(h);
                const my = Math.sin(h);
                const lp = resolveObstacleCollision(
                  sim.obstacleGrid,
                  prevWx + mx * look,
                  prevWy + my * look,
                  rad,
                  s.side,
                  0,
                  undefined,
                  undefined,
                  prevWx,
                  prevWy,
                );
                const lpm = Math.hypot(lp.x - prevWx, lp.y - prevWy);
                if (lpm < look * 0.35) continue;
                const sp = resolveObstacleCollision(
                  sim.obstacleGrid,
                  prevWx + mx * step,
                  prevWy + my * step,
                  rad,
                  s.side,
                  0,
                  undefined,
                  undefined,
                  prevWx,
                  prevWy,
                );
                const spm = Math.hypot(sp.x - prevWx, sp.y - prevWy);
                if (spm < step * 0.25) continue;
                const keepBonus = s.cornerEscapeAngle === cand.idx ? 0.15 : 0;
                const score = lpm / look - 0.18 * (cand.diff / (Math.PI / 2)) + keepBonus;
                if (score > bestScore) {
                  bestScore = score;
                  bestIdx = cand.idx;
                  bestNext = sp;
                  bestMx = mx;
                  bestMy = my;
                  bestPm = spm;
                }
              }
              if (bestIdx !== null && bestNext) {
                const h = worldHeadingFromFacing8(bestIdx);
                s.angle = bestIdx;
                s.heading = h;
                s.cornerEscapeAngle = bestIdx;
                s.cornerEscapeUntil = now + 1.2;
                next = bestNext;
                movedStep = bestPm;
                moveX = bestMx;
                moveY = bestMy;
              }
            }
            }
          } else if (s.cornerEscapeAngle !== undefined) {
            s.cornerEscapeAngle = undefined;
          }
        } else if (escaping) {
          s.cornerEscapeUntil = 0;
        }
        // Real velocity (previously never set on this path, so the arrow
        // renderer always fell back to slot direction and "moving" read 0).
        s.vx = moveX * spdUsed;
        s.vy = moveY * spdUsed;
        s.wx = next.x;
        s.wy = next.y;
        if (next.hitStructure !== null || movedStep < step * 0.5) {
          clearSoldierMoveLeg(s);
        }

        // Detect corner pin / zero-progress stalls and trigger fast corner escape
        if (dist > 4 && (next.hitStructure !== null || movedStep < step * 0.3)) {
          s.stuckFrames = (s.stuckFrames ?? 0) + 1;
          if (s.stuckFrames >= 5 && soldierAstarBudget > 0 && sim.timeAccumulator >= (s.personalPathAt ?? 0) && consumeAstarBudget(false)) {
            soldierAstarBudget--;
            s.personalWps = findGateFirstNavPath(sim, s.side, s.wx, s.wy, rawGoalX, rawGoalY);
            s.personalNavVer = sim.navVersion;
            s.personalGoalX = rawGoalX;
            s.personalGoalY = rawGoalY;
            s.personalPathAt = sim.timeAccumulator + 0.55;
            s.stuckFrames = 0;
          }
        } else {
          s.stuckFrames = 0;
        }

        // Konvensi atlas: game-key 'move' = klip stride JALAN, 'rest' = berdiri
        // diam. Jadi 'move' hanya saat benar-benar berpindah (movedStep cukup);
        // unit yang terhalang/micro-step saja harus 'rest' (berdiri), bukan
        // jalan di tempat. Animasi attack tetap prioritas.
        s.animState = attackAnimActive(sim, s)
          ? 'attack'
          : movedStep > step * 0.7
            ? 'move'
            : 'rest';
        s.attackStaggerDone = false;
      } else {
        clearSoldierMoveLeg(s);
        s.vx = 0;
        s.vy = 0;
        s.stuckFrames = 0;
        s.reversing = false;
        s.attackStaggerDone = false;
        // Berdiri diam (sisa cooldown attack / nunggu) = 'rest', BUKAN 'move'
        // — 'move' akan memutar klip jalan sehingga unit jalan di tempat.
        s.animState = attackAnimActive(sim, s) ? 'attack' : 'rest';
      }
    }
  }

  // Symmetric 2-body physics collision resolution (reuses pre-filtered living soldiers list!)
  resolveSoldierPhysicsCollisions(sim, _livingSoldiersScratch);

  // Record 20 Hz ghost trail (max 100 pts = 5s) strictly for the clicked Balance Lab unit
  if (sim.sandboxMode && sim.debugTrailSoldierId != null) {
    for (let i = 0; i < sim.soldiers.length; i++) {
      const s = sim.soldiers[i];
      if (s.id !== sim.debugTrailSoldierId || !s.alive) continue;
      if (sim.timeAccumulator >= (s.debugTrailNextAt ?? 0)) {
        if (!s.debugTrail) s.debugTrail = [];
        const h8 = worldHeadingFromFacing8(s.angle);
        const prev = s.debugTrail.length > 0 ? s.debugTrail[s.debugTrail.length - 1] : null;
        if (prev) {
          const mdx = s.wx - prev.x;
          const mdy = s.wy - prev.y;
          const mw = Math.hypot(mdx, mdy);
          if (mw > 0.05) {
            const mAng = Math.atan2(mdy, mdx);
            const errDeg = (Math.abs(Math.atan2(Math.sin(mAng - h8), Math.cos(mAng - h8))) * 180) / Math.PI;
            if (errDeg > 45 && mw > 0.6) {
              // reserved for future debug if needed
            }
          }
        }
        s.debugTrail.push({ x: s.wx, y: s.wy, h: h8 });
        if (s.debugTrail.length > 100) s.debugTrail.splice(0, s.debugTrail.length - 100);
        s.debugTrailNextAt = sim.timeAccumulator + 0.05; // 20 samples/sec
      }
      break;
    }
  }

  // Update projectiles
  for (let i = sim.projectiles.length - 1; i >= 0; i--) {
    const p = sim.projectiles[i];
    p.progress += p.speed * dt;
    p.wx = p.startX + (p.targetX - p.startX) * p.progress;
    p.wy = p.startY + (p.targetY - p.startY) * p.progress;

    if ((p.trail || p.kind === 'boulder' || p.kind === 'fire_arrow' || p.kind === 'plasma') && detRandom() < 0.5) {
      // Ryan 19 Des: partikel trail harus tepat di ketinggian proyektil —
      // dulu hanya terrain + arc (tanpa lerp base height start→target + offset
      // 5..3), sehingga trail selalu tampak menggantung di bawah proyektil.
      const trailBaseZ =
        sampleHeightAt(sim.landscape, p.startX, p.startY) + 5 +
        (sampleHeightAt(sim.landscape, p.targetX, p.targetY) + 3 -
         (sampleHeightAt(sim.landscape, p.startX, p.startY) + 5)) * p.progress;
      sim.particles.push({
        wx: p.wx,
        wy: p.wy,
        wz: trailBaseZ - sampleHeightAt(sim.landscape, p.wx, p.wy) + Math.sin(p.progress * Math.PI) * p.arcHeight,
        vx: 0,
        vy: 0,
        // Slow rise only — 8/s made aging dots float far above the path.
        vz: 2.5,
        life: 0.35,
        maxLife: 0.35,
        r: p.color[0],
        g: p.color[1],
        b: p.color[2],
        a: 0.85,
        // Same effective size the projectile renderer resolves for this
        // projectile, so trail dots read as the same caliber (was fixed 2-3).
        size: Math.max(2, Math.min(8, p.size ?? Math.max(3, Math.min(8, p.length || 4)))),
      });
    }

    if (p.progress >= 1) {
      // Temporarily reveal area hit by weapons/projectiles (and enemy firing origin if hitting visible troops)
      if (sim.multiplayerPvp) {
        const pTeamId = teamBySide[p.side] ?? (p.side === 'attacker' ? 0 : 1);
        const hitRad = p.areaRadius >= 10 ? 95 : 72;
        addTempVision(sim, p.targetX, p.targetY, hitRad, 3.5, pTeamId);
        for (const f of sim.factions) {
          if (f.teamId === pTeamId) continue;
          if (sampleTeamFogAt(sim, f.teamId, p.targetX, p.targetY) >= 140) {
            addTempVision(sim, p.targetX, p.targetY, hitRad, 3.5, f.teamId);
            addTempVision(sim, p.startX, p.startY, 68, 3.0, f.teamId);
          }
        }
      } else if (isLocalViewerTeam(sim, p.side) || sampleFogAt(sim, p.targetX, p.targetY) >= 140) {
        addTempVision(sim, p.targetX, p.targetY, p.areaRadius >= 10 ? 95 : 72, 3.5);
        if (!isLocalViewerTeam(sim, p.side)) {
          addTempVision(sim, p.startX, p.startY, 68, 3.0);
        }
      }
      // Radial splash when areaRadius > 0; strictly single target (maxHits=1) when areaRadius === 0!
      const isSingleTarget = p.areaRadius <= 0;
      const impactRadius = isSingleTarget ? 5.5 : p.areaRadius;
      const r2 = impactRadius * impactRadius;
      const maxHits = isSingleTarget ? 1 : Math.max(2, Math.round(p.areaRadius * 0.5));
      const isHeavyImpact = p.weight >= 8 || p.areaRadius >= 10;
      let hitCount = 0;
      const pTeam = teamBySide[p.side] ?? (p.side === 'attacker' ? 0 : 1);
      const cx = Math.floor(p.targetX / CELL);
      const cy = Math.floor(p.targetY / CELL);
      const py0 = Math.max(0, cy - 1);
      const py1 = Math.min(gridCols - 1, cy + 1);
      const px0 = Math.max(0, cx - 1);
      const px1 = Math.min(gridCols - 1, cx + 1);
      for (let ry = py0; ry <= py1 && hitCount < maxHits; ry++) {
        const rowOff = ry * gridCols;
        for (let rx = px0; rx <= px1 && hitCount < maxHits; rx++) {
          const b = _soldierBucketGrid[rowOff + rx];
          if (!b) continue;
          for (let bj = 0; bj < b.length; bj++) {
            const victim = b[bj];
            if (hitCount >= maxHits) break;
            if (!victim.alive) continue;
            if ((teamBySide[victim.side] ?? (victim.side === 'attacker' ? 0 : 1)) === pTeam) continue;
            const dxw = victim.wx - p.targetX;
            const dyw = victim.wy - p.targetY;
            const d2 = dxw * dxw + dyw * dyw;
            if (d2 <= r2) {
              const dist = Math.sqrt(d2);
              const falloff =
                !isSingleTarget
                  ? Math.max(0.35, 1 - (dist / impactRadius) * 0.65)
                  : 1;
              const victimSq = squadMap.get(victim.squadId);
              const vMoraleMods = isPlayerTeam(sim, victim.side) ? playerMoraleMods : enemyMoraleMods;
              const defBuffMult =
                isPlayerTeam(sim, victim.side) &&
                sim.timeAccumulator < sim.activeBuffs.attackerDefenseBoostUntil
                  ? 0.70
                  : 1;
              const armorScale = p.blendMode === 'additive' || p.weight === 0 ? 0.1 : 0.2;
              const armor =
                getUnitStatsForSide(sim, victim.side, victim.unitType).defense *
                (victimSq?.defMult ?? 1) *
                vMoraleMods.defMult *
                armorScale;
              // Shieldmen mitigate 35% of ranged projectile damage when holding/fighting
              const shieldMitigation =
                victim.unitType === 'shieldman' && victimSq?.stance !== 'retreat' ? 0.65 : 1.0;
              const finalDmg = Math.max(4, (p.damage * falloff - armor) * defBuffMult * shieldMitigation);
              if (p.unitType) recordBalanceDamage(sim, p.side, p.unitType, finalDmg);
              victim.hp -= finalDmg;
              // Impulse proyektil (kg·m/s) = berat × kecepatan mulut senjata tema (m/s).
              // Catatan: p.speed runtime = fraksi penerbangan/detik, BUKAN m/s.
              const muzzleMps = p.unitType
                ? Math.max(5, resolveUnitProjectileSpec(sim, p.unitType).speed || 38)
                : 38;
              const projImpulseKgMs = Math.max(0.05, p.weight || 0.05) * muzzleMps;
              // Getar kena pukul konsisten fisika terpental: Δv = impulse / massa korban
              const dvShakeMps =
                projImpulseKgMs /
                Math.max(30, getUnitStatsForSide(sim, victim.side, victim.unitType).massKg ?? 85);
              if (victim.hp > 0) {
                const hImp = Math.min(2.2, Math.max(0.3, Math.log10(1 + dvShakeMps * 10)));
                victim.hitShake = Math.max(victim.hitShake ?? 0, 0.10 + 0.07 * hImp);
                victim.hitShakeMag = Math.max(victim.hitShakeMag ?? 0, Math.min(0.9, (0.8 + 1.0 * hImp) * 0.25));
              }
              hitCount++;
              // Ryan 19 Des: unit dengan attack/impact SFX kustom (atau 'none')
              // = hanya suara pilihan user; grunt generik tidak bertumpuk.
              const attackerSfx = resolveUnitAttackSfx(sim, p.unitType);
              const impactSfx = resolveUnitImpactSfx(sim, p.unitType);
              if (
                attackerSfx === 'auto' &&
                impactSfx === 'auto' &&
                victim.hp > 0 &&
                detRandom() < 0.14
              ) {
                soundFX.playHitGrunt(0.8);
              }
              if (victim.hp <= 0) {
                killSoldierWithImpact(
                  sim,
                  victim,
                  isSingleTarget ? p.startX : p.targetX,
                  isSingleTarget ? p.startY : p.targetY,
                  isHeavyImpact,
                  p.unitType ? { side: p.side, unitType: p.unitType } : undefined,
                  {
                    projWeight: p.weight,
                    impulseKgMs: projImpulseKgMs,
                    ...(isSingleTarget ? {} : { radialBlastDistRatio: dist / Math.max(1, impactRadius) }),
                  },
                );
              }
            }
          }
        }
      }

      const impFx = resolveUnitImpactFx(sim, p.unitType);
      const expScale = impFx.explosionScale;
      const expRgb: [number, number, number] = impFx.explosionColor ?? [p.color[0], p.color[1], p.color[2]];

      // Projectile travel direction & kinetic energy scaling for dusty impacts
      const pdx = p.targetX - p.startX;
      const pdy = p.targetY - p.startY;
      const pLen = Math.hypot(pdx, pdy) || 1;
      const pDirX = pdx / pLen;
      const pDirY = pdy / pLen;
      const pWeight = Math.max(0.02, p.weight || 0.02);
      const pSpeed = Math.max(20, p.speed || 40);
      const kinetic = Math.max(0.01, pWeight * pSpeed * 0.04);
      // Small bullets/arrows -> ~0.35; heavy artillery/shells -> ~1.5..2.3
      const energyScale = Math.min(2.3, Math.max(0.32, Math.log10(1 + kinetic * 2.2) * 1.05));

      // Subtle kinetic dust puff for small/light impacts (arrows, rifles, plasma bolts)
      if (expScale > 0 && p.areaRadius < 6 && p.siegeDamage < 25 && sim.particles.length < 720) {
        if (detRandom() < 0.55) {
          const dSz = (0.34 + detRandom() * 0.14) * energyScale * Math.min(1.4, expScale) * 0.8;
          sim.particles.push({
            wx: p.targetX + (detRandom() - 0.5) * 2.4,
            wy: p.targetY + (detRandom() - 0.5) * 2.4,
            wz: 2,
            vx: (pDirX * (5 + detRandom() * 5) + (detRandom() - 0.5) * 4) * 0.4,
            vy: (pDirY * (5 + detRandom() * 5) + (detRandom() - 0.5) * 4) * 0.4,
            vz: (4 + detRandom() * 4) * 0.4,
            life: (0.42 + detRandom() * 0.25) * 2.0,
            maxLife: 1.34,
            r: 0.82,
            g: 0.76,
            b: 0.64,
            a: 0.36,
            size: dSz,
            spriteKind: 'smoke',
            windX: pDirX * 1.8,
            windY: pDirY * 1.8,
            drag: 1.1,
            swirlPhase: detRandom() * Math.PI * 2,
            swirlSpeed: (detRandom() < 0.5 ? -1 : 1) * (0.9 + detRandom() * 0.7),
            shrinkFade: true,
          });
        }
      }

      // Ryan 19 Des: SUARA KENA (Impact SFX) — sekali per proyektil saat mengenai.
      const impactSfxId = resolveUnitImpactSfx(sim, p.unitType);
      if (impactSfxId !== 'auto' && impactSfxId !== 'none') {
        playUnitAttackSfx(impactSfxId, 1);
      } else if (impactSfxId === 'auto' && (p.areaRadius >= 6 || p.siegeDamage >= 25)) {
        // Default 'auto': heavier projectiles trigger a deeper, longer rumble!
        soundFX.playSiegeImpact(energyScale);
      }

      if ((p.blendMode === 'additive' && hitCount > 0) || (expScale > 1.15 && hitCount > 0 && p.areaRadius < 6)) {
        // Ryan 19 Des: laser impact generik hanya untuk proyektil laser kecil (bukan artileri/tank additive).
        if (
          p.blendMode === 'additive' &&
          p.areaRadius < 6 &&
          p.siegeDamage < 25 &&
          resolveUnitAttackSfx(sim, p.unitType) === 'auto' &&
          impactSfxId === 'auto' &&
          detRandom() < 0.2
        ) {
          soundFX.playLaserImpact(0.7);
        }
        if (expScale > 0 && sim.particles.length < 750) {
          const sparkCount = Math.min(8, Math.max(1, Math.round(expScale * (p.blendMode === 'additive' ? 1.5 : 1))));
          for (let spk = 0; spk < sparkCount; spk++) {
            sim.particles.push({
              wx: p.targetX,
              wy: p.targetY,
              wz: 4,
              vx: (detRandom() - 0.5) * 22 * Math.max(0.7, expScale),
              vy: (detRandom() - 0.5) * 22 * Math.max(0.7, expScale),
              vz: 12 + detRandom() * 8,
              life: 0.24,
              maxLife: 0.24,
              r: expRgb[0],
              g: expRgb[1],
              b: expRgb[2],
              a: Math.min(1, p.color[3]),
              size: 2.2 * Math.min(2.0, Math.max(0.6, expScale)),
            });
          }
        }
      }

      // Ryan 23 Des: POHON ikut kena benturan — gradasi radius tergantung jenis
      // proyektil. Panah api & plasma = radius lebar + serpihan terbakar; ledakan
      // artileri = radius area ×2 dengan damage siege; anak panah biasa hanya
      // menggerus tipis (1 unit ≈ 0.3 m, jadi radius 26-30 ≈ 8-9 m).
      {
        let treeRadius = 4.5;
        let treeDmg = Math.min(7, Math.max(2.5, p.damage * 0.5));
        let treeFire = false;
        if (p.kind === 'fire_arrow') {
          treeRadius = Math.max(26, p.areaRadius * 2);
          treeDmg = Math.max(22, p.siegeDamage * 0.8);
          treeFire = true;
        } else if (p.kind === 'plasma' || p.blendMode === 'additive') {
          treeRadius = Math.max(30, p.areaRadius * 2);
          treeDmg = Math.max(30, p.siegeDamage * 0.9);
          treeFire = true;
        } else if (p.areaRadius >= 6 || p.siegeDamage >= 25) {
          treeRadius = Math.max(28, p.areaRadius * 2);
          treeDmg = Math.max(20, p.siegeDamage * 0.75);
        }
        damageTreesNear(sim, p.targetX, p.targetY, treeRadius, treeDmg, treeFire);
      }

      if (p.areaRadius >= 6 || p.siegeDamage >= 25) {
        const wall = findNearestActiveEnemyStruct(
          p.targetX,
          p.targetY,
          teamBySide[p.side] ?? (p.side === 'attacker' ? 0 : 1),
          false,
          false,
        );
        const hitStruct = wall && wall.distSq < 900 ? wall.st : undefined;
        if (hitStruct) {
          // Ryan 22 Des: damage artileri (kategori siege) ikut ×structureHpMult —
          // pace artileri vs benteng tetap walau HP struktur naik ×mult.
          const srcCat = p.unitType ? UNIT_DEFINITIONS[p.unitType as UnitTypeId]?.category : undefined;
          const pMult = srcCat === 'siege' ? structureHpMultFor(sim, hitStruct.ownerSide) : 1;
          applyStructureDamage(sim, hitStruct, p.siegeDamage * pMult, p.kind === 'plasma' ? 'Artileri Plasma' : 'Artileri Berat');
        }
        if (expScale > 0 && sim.particles.length < 750) {
          const impactWz = hitStruct ? getStructureImpactHeight(hitStruct.type) : 1.5 + detRandom() * 1.5;
          const puffScale = Math.min(2.4, Math.max(0.65, expScale * energyScale)) * 0.8;
          const puffCount = Math.min(16, Math.max(3, Math.round((p.areaRadius >= 10 ? 6 : 4) * (puffScale / 0.8))));
          for (let f = 0; f < puffCount; f++) {
            const ang = (f / puffCount) * Math.PI * 2 + detRandom() * 0.5;
            const spd = (6 + detRandom() * 14) * Math.max(0.7, puffScale) * 0.5;
            const isFire = f < Math.ceil(puffCount * 0.45);
            // Dust puffs drift slowly along the projectile's direction of travel (0.8x area, 2x slower fade/drift).
            const forwardBias = (isFire ? 3 : 8 + detRandom() * 6) * 0.4;
            const lifeDur = (isFire ? 0.45 : 1.05 + 0.35 * energyScale) + detRandom() * 0.45;
            const dustCol = isFire ? expRgb : sampleImpactSurfaceColor(sim, p.targetX, p.targetY, hitStruct?.type);
            sim.particles.push({
              wx: p.targetX + (detRandom() - 0.5) * 4.8 * Math.min(1.8, energyScale),
              wy: p.targetY + (detRandom() - 0.5) * 4.8 * Math.min(1.8, energyScale),
              wz: impactWz + (detRandom() - 0.5) * 2,
              vx: Math.cos(ang) * spd + pDirX * forwardBias,
              vy: Math.sin(ang) * spd + pDirY * forwardBias,
              vz: ((isFire ? 9 : 11) + detRandom() * 10 * Math.min(1.6, energyScale)) * 0.45,
              life: lifeDur * 2.0,
              maxLife: (isFire ? 0.8 : 1.45 + 0.35 * energyScale) * 2.0,
              r: isFire ? (impFx.explosionColor ? expRgb[0] : 1) : dustCol[0],
              g: isFire ? (impFx.explosionColor ? expRgb[1] : 0.62) : dustCol[1],
              b: isFire ? (impFx.explosionColor ? expRgb[2] : 0.18) : dustCol[2],
              a: isFire ? 0.92 : 0.62,
              size: (isFire ? 0.85 : 1.15) * Math.min(2.3, Math.max(0.55, puffScale)),
              spriteKind: isFire ? 'fire' : 'smoke',
              windX: pDirX * (isFire ? 1.25 : 3.25),
              windY: pDirY * (isFire ? 1.25 : 3.25),
              drag: isFire ? 0.9 : 1.05,
              swirlPhase: detRandom() * Math.PI * 2,
              swirlSpeed: (detRandom() < 0.5 ? -1 : 1) * (0.6 + detRandom() * 0.8),
              shrinkFade: true,
            });
          }
          // Square debris chunks colored by impact surface (reduced to 1/3 to avoid battlefield clutter)
          const debrisCount = Math.min(6, Math.max(1, Math.round(3 * expScale)));
          const baseOutAng = hitStruct ? Math.atan2(p.targetY - hitStruct.y, p.targetX - hitStruct.x) : 0;
          for (let k = 0; k < debrisCount; k++) {
            const ang = hitStruct
              ? baseOutAng + (detRandom() - 0.5) * 2.2
              : detRandom() * Math.PI * 2;
            const spd = (hitStruct ? 6 + detRandom() * 10 : 10 + detRandom() * 18) * Math.max(0.75, expScale);
            const dc = sampleImpactSurfaceColor(sim, p.targetX, p.targetY, hitStruct?.type);
            sim.particles.push({
              wx: p.targetX + (detRandom() - 0.5) * 6,
              wy: p.targetY + (detRandom() - 0.5) * 6,
              wz: impactWz,
              vx: Math.cos(ang) * spd + pDirX * 4,
              vy: Math.sin(ang) * spd + pDirY * 4,
              vz: 14 + detRandom() * 22,
              life: 2.2,
              maxLife: 2.2,
              r: dc[0],
              g: dc[1],
              b: dc[2],
              a: 0.95,
              size: 1.9,
              gravity: 115,
              leaveStain: !hitStruct,
              leaveRumble: Boolean(hitStruct),
              rumbleVariant: Math.floor(detRandom() * 20),
            });
          }
        }
      }
      const lastProjIdx = sim.projectiles.length - 1;
      if (i !== lastProjIdx) sim.projectiles[i] = sim.projectiles[lastProjIdx];
      sim.projectiles.pop();
    }
  }

  // Ryan 23 Des: TITIK TEMPUR → HP POHON (staggered off tick % 30; uses spatial treeGrid + living list!)
  if (sim.tick % TREE_CLASH_SWEEP_TICKS === 4) {
    for (let i = 0; i < _livingSoldiersScratch.length; i++) {
      const s = _livingSoldiersScratch[i];
      if (!s.alive || s.animState !== 'attack') continue;
      const cat = UNIT_DEFINITIONS[s.unitType].category;
      if (cat !== 'infantry' && cat !== 'cavalry') continue;
      damageTreesNear(sim, s.wx, s.wy, TREE_CLASH_RADIUS, TREE_CLASH_HIT, false);
    }
  }

  // Fixed flickering fire points & tall billowing wind-blown smoke on destroyed/damaged structures and destroyed artillery
  if (sim.tick % 4 === 2 && sim.particles.length < 720) {
    for (let i = 0; i < sim.structures.length; i++) {
      const st = sim.structures[i];
      if (st.type === 'none' || st.type === 'moat' || st.type === 'bridge') continue;
      if (st.hp >= st.maxHp * 0.6 && !st.breached) continue;
      if (st.isRepairing) continue;
      const hasFlame = st.breached || st.hp < st.maxHp * 0.35;
      const spots = ((Math.floor(st.x * 7 + st.y * 13) & 1) === 0) ? 1 : 2;
      const { fireScale, smokeScale } = getRuinFxScale(st.type);
      for (let sp = 0; sp < spots; sp++) {
        // Deterministic offset per structure & spot so flame flickers in the exact same location
        const seed = Math.sin((st.x * 12.9898 + st.y * 78.233 + sp * 41.7) * 0.1) * 43758.5453;
        const f1 = seed - Math.floor(seed);
        const f2 = (seed * 1.37) - Math.floor(seed * 1.37);
        const fx = st.x + (f1 - 0.5) * 10 * smokeScale;
        const fy = st.y + (f2 - 0.5) * 10 * smokeScale;
        const fz = st.breached ? 1.0 : 2.5;
        if (hasFlame) {
          sim.particles.push({
            wx: fx,
            wy: fy,
            wz: fz,
            vx: 0,
            vy: 0,
            vz: 0.5 + detRandom() * 0.8,
            life: 0.24 + detRandom() * 0.14,
            maxLife: 0.38,
            r: 0.92,
            g: 0.42 + detRandom() * 0.24,
            b: 0.08,
            a: 0.28 + detRandom() * 0.16,
            size: (1.25 + detRandom() * 0.75) * fireScale,
            spriteKind: 'fire',
          });
        }
        if (detRandom() < 0.78) {
          const ash = 0.13 + detRandom() * 0.10;
          sim.particles.push({
            wx: fx,
            wy: fy,
            wz: fz + 1.2,
            vx: (detRandom() - 0.5) * 1.4,
            vy: (detRandom() - 0.5) * 1.4,
            vz: (11.0 + detRandom() * 5.0) * (0.75 + 0.25 * smokeScale),
            windX: 4.5,
            windY: -2.8,
            drag: 0.25,
            life: 3.8 + detRandom() * 1.4,
            maxLife: 5.2,
            r: ash,
            g: ash * 0.96,
            b: ash * 0.92,
            a: 0.64 + detRandom() * 0.24,
            size: (0.95 + detRandom() * 0.45) * smokeScale,
            spriteKind: 'smoke',
            swirlPhase: detRandom() * Math.PI * 2,
            swirlSpeed: (detRandom() < 0.5 ? -1 : 1) * 0.6,
          });
        }
      }
    }
    // Destroyed siege artillery: smaller, grounded flickering fire + rising wind-blown smoke at wreckage
    for (let i = 0; i < sim.soldiers.length; i++) {
      const s = sim.soldiers[i];
      if (s.alive) continue;
      if (UNIT_DEFINITIONS[s.unitType].category !== 'siege') continue;
      if (sim.particles.length >= 720) break;
      const fx = s.wx + (((s.id * 7) % 5) - 2) * 0.6;
      const fy = s.wy + (((s.id * 11) % 5) - 2) * 0.6;
      const artFireScale = 0.42;
      const artSmokeScale = 0.45;
      sim.particles.push({
        wx: fx,
        wy: fy,
        wz: 0.8,
        vx: 0,
        vy: 0,
        vz: 0.4 + detRandom() * 0.6,
        life: 0.22 + detRandom() * 0.12,
        maxLife: 0.34,
        r: 0.90,
        g: 0.42 + detRandom() * 0.22,
        b: 0.08,
        a: 0.26 + detRandom() * 0.14,
        size: (1.15 + detRandom() * 0.65) * artFireScale,
        spriteKind: 'fire',
      });
      if (detRandom() < 0.65) {
        const ash = 0.16 + detRandom() * 0.12;
        sim.particles.push({
          wx: fx,
          wy: fy,
          wz: 1.8,
          vx: (detRandom() - 0.5) * 1.0,
          vy: (detRandom() - 0.5) * 1.0,
          vz: 9.5 + detRandom() * 4.0,
          windX: 4.5,
          windY: -2.8,
          drag: 0.25,
          life: 3.2 + detRandom() * 1.0,
          maxLife: 4.2,
          r: ash,
          g: ash * 0.96,
          b: ash * 0.92,
          a: 0.48 + detRandom() * 0.22,
          size: (0.80 + detRandom() * 0.35) * artSmokeScale,
          spriteKind: 'smoke',
          swirlPhase: detRandom() * Math.PI * 2,
          swirlSpeed: (detRandom() < 0.5 ? -1 : 1) * 0.6,
        });
      }
    }
  }

  // Update particles (supports velocity drag, gravity, ground debris landing, wind drift, and swirling dust)
  for (let i = sim.particles.length - 1; i >= 0; i--) {
    const pt = sim.particles[i];
    if (pt.drag && pt.drag > 0) {
      const damp = Math.max(0, 1 - pt.drag * dt);
      pt.vx *= damp;
      pt.vy *= damp;
      pt.vz *= damp;
    }
    if (pt.gravity) {
      pt.vz -= pt.gravity * dt;
    }
    pt.wx += (pt.vx + (pt.windX ?? 0)) * dt;
    pt.wy += (pt.vy + (pt.windY ?? 0)) * dt;
    pt.wz += pt.vz * dt;
    if (pt.swirlSpeed) pt.swirlPhase = (pt.swirlPhase ?? 0) + pt.swirlSpeed * dt;
    if (pt.gravity && pt.wz <= 0) {
      if (pt.spriteKind === 'smoke') {
        // Collapse dust settles on the ground and dissipates there
        pt.wz = 0;
        pt.vz = 0;
        pt.vx *= 0.85;
        pt.vy *= 0.85;
      } else {
        if (pt.leaveRumble) {
          pushRubbleDebris(sim, pt.wx, pt.wy, pt.r, pt.g, pt.b, pt.rumbleVariant);
        } else if (pt.leaveStain && sim.bloodStains.length < 2200) {
          sim.bloodStains.push({
            wx: pt.wx,
            wy: pt.wy,
            wz: sampleHeightAt(sim.landscape, pt.wx, pt.wy),
            size: 0.9,
            r: Math.max(0.08, pt.r * 0.85),
            g: Math.max(0.08, pt.g * 0.85),
            b: Math.max(0.08, pt.b * 0.85),
            a: 0.80,
            isDebris: true,
          });
        }
        const lastIdx = sim.particles.length - 1;
        if (i !== lastIdx) sim.particles[i] = sim.particles[lastIdx];
        sim.particles.pop();
        continue;
      }
    }
    pt.life -= dt;
    if (pt.life <= 0) {
      const lastIdx = sim.particles.length - 1;
      if (i !== lastIdx) sim.particles[i] = sim.particles[lastIdx];
      sim.particles.pop();
    }
  }

  // Update ground command order pings
  for (let i = sim.orderPings.length - 1; i >= 0; i--) {
    sim.orderPings[i].life -= dt;
    if (sim.orderPings[i].life <= 0) {
      sim.orderPings.splice(i, 1);
    }
  }

  // Update living ambient city citizens, merchants, laborers, and rice farmers
  const throttleCitizens = _livingSoldierByIdScratch.size > 250;
  if (!throttleCitizens || (sim.tick & 1) === 0) {
    const citDt = throttleCitizens ? dt * 2 : dt;
    for (let i = 0; i < sim.ambientCitizens.length; i++) {
      const c = sim.ambientCitizens[i];
      // Briefly check nearby enemy danger every few ticks to flee toward town center/palace
      let danger = false;
      if (((sim.tick >> (throttleCitizens ? 1 : 0)) + i) % 8 === 0) {
      const cx = Math.floor(c.wx / CELL);
      const cy = Math.floor(c.wy / CELL);
      // PLAN-BBOX-1M F10d: jendela +-3 sel (84 unit), bukan +-2 (56 unit):
      // radius bahaya 68 unit > 2 sel (CELL 28) sehingga musuh 57-68 unit
      // jauhnya searah sumbu (3 sel) lolos dari pencarian dan warga berhenti
      // lari di tengah jalan (probe: stuck di dSafe ~58).
      const cy0 = Math.max(0, cy - 3);
      const cy1 = Math.min(gridCols - 1, cy + 3);
      const cx0 = Math.max(0, cx - 3);
      const cx1 = Math.min(gridCols - 1, cx + 3);
      for (let ry = cy0; ry <= cy1 && !danger; ry++) {
        const rowOff = ry * gridCols;
        for (let rx = cx0; rx <= cx1 && !danger; rx++) {
          const b = _soldierBucketGrid[rowOff + rx];
          if (!b) continue;
          for (let k = 0; k < b.length; k++) {
            const s = b[k];
            if (s.alive && s.side !== c.side) {
              const dxw = s.wx - c.wx;
              const dyw = s.wy - c.wy;
              if (dxw * dxw + dyw * dyw < 68 * 68) {
                danger = true;
                break;
              }
            }
          }
        }
      }
    }
    // PLAN-BBOX-1M F10d: latch mode lari (lihat field fleeing).
    if (((sim.tick >> (throttleCitizens ? 1 : 0)) + i) % 8 === 0) c.fleeing = danger;
    if (danger || c.fleeing) {
      const dx = c.safeX - c.wx;
      const dy = c.safeY - c.wy;
      const dist = Math.hypot(dx, dy);
      if (dist > 6) {
        moveCitizenStep(sim, c, c.safeX, c.safeY, c.speed * 1.65, citDt);
        // PLAN-BBOX-1M F10b: warga yang lari tidak membawa timer stuck lama.
        c.checkX = c.wx; c.checkY = c.wy; c.stuckTime = 0;
      } else {
        c.isMoving = false;
      }
      continue;
    }

    if (c.waitTimer > 0) {
      c.waitTimer -= dt;
      c.isMoving = false;
      continue;
    }
    const wp = c.waypoints[c.wpIdx];
    if (!wp) continue;
    const dx = wp.x - c.wx;
    const dy = wp.y - c.wy;
    const dist = Math.hypot(dx, dy);
    if (dist <= 2.2) {
      c.wpIdx = (c.wpIdx + 1) % c.waypoints.length;
      c.waitTimer = c.role === 'farmer' ? 1.8 : 0.9 + ((c.id * 13) % 7) * 0.25;
      c.isMoving = false;
      c.checkX = c.wx; c.checkY = c.wy; c.stuckTime = 0;
    } else {
      // PLAN-BBOX-1M F10b: timeout stuck — bila tidak maju >=2 unit selama
      // 6 detik (mis. waypoint jatuh di zona bangunan / sudut tembok),
      // lewati waypoint ini daripada jalan di tempat selamanya.
      const moved = Math.hypot(c.wx - (c.checkX ?? c.wx), c.wy - (c.checkY ?? c.wy));
      let skipped = false;
      if (moved >= 2) {
        c.checkX = c.wx;
        c.checkY = c.wy;
        c.stuckTime = 0;
      } else {
        c.stuckTime = (c.stuckTime ?? 0) + citDt;
        if (c.stuckTime >= 6) {
          c.wpIdx = (c.wpIdx + 1) % c.waypoints.length;
          c.waitTimer = 0;
          c.stuckTime = 0;
          c.checkX = c.wx;
          c.checkY = c.wy;
          c.isMoving = false;
          skipped = true;
        }
      }
      if (!skipped) moveCitizenStep(sim, c, wp.x, wp.y, c.speed, citDt);
    }
  }
  }

  // Stamp moving soldier trails onto the 256x256 terrain trail map (living list only — skips corpses!)
  if (sim.tick % 2 === 0) {
    const tSize = sim.trailSize;
    const invWorld = (tSize - 1) / sim.landscape.worldSize;
    const tv = sim.trailValues;
    for (let i = 0; i < _livingSoldiersScratch.length; i++) {
      const s = _livingSoldiersScratch[i];
      if (!s.alive || s.animState === 'rest') continue;
      // Enemy footprints must not reveal units hidden by fog of war.
      if (!isLocalViewerTeam(sim, s.side) && sampleFogAt(sim, s.wx, s.wy) < 165) continue;
      const tx = Math.max(1, Math.min(tSize - 2, Math.round(s.wx * invWorld)));
      const ty = Math.max(1, Math.min(tSize - 2, Math.round(s.wy * invWorld)));
      const idx = ty * tSize + tx;
      const isHeavy =
        s.unitType === 'heavy_cavalry' ||
        s.unitType === 'horse_archer' ||
        s.unitType === 'heavy_artillery' ||
        s.unitType === 'direct_artillery';
      const dep = isHeavy ? 0.14 : 0.065;
      tv[idx] = Math.min(1, tv[idx] + dep);
      if (isHeavy) {
        tv[idx - 1] = Math.min(1, tv[idx - 1] + dep * 0.55);
        tv[idx + 1] = Math.min(1, tv[idx + 1] + dep * 0.55);
        tv[idx - tSize] = Math.min(1, tv[idx - tSize] + dep * 0.55);
        tv[idx + tSize] = Math.min(1, tv[idx + tSize] + dep * 0.55);
      }
    }
  }

  // Time-sliced trail decay: 1/8 of the 256x256 buffer per tick (same decay speed, 8x smaller per-frame peak!)
  {
    const decayRate =
      sim.weather === 'gale'
        ? 0.072
        : sim.weather === 'snow'
          ? 0.052
          : sim.weather === 'rain'
            ? 0.032
            : 0.028;
    const decayStep = decayRate * dt * 8;
    const tv = sim.trailValues;
    const tb = sim.trailBytes;
    const len = tv.length;
    const sliceIdx = sim.tick & 7;
    const start = (len * sliceIdx) >>> 3;
    const end = (len * (sliceIdx + 1)) >>> 3;
    let changed = false;
    for (let i = start; i < end; i++) {
      const v = tv[i];
      if (v > 0) {
        const nv = v > decayStep ? v - decayStep : 0;
        tv[i] = nv;
        const nb = Math.min(255, (nv * 255) | 0);
        if (tb[i] !== nb) {
          tb[i] = nb;
          changed = true;
        }
      } else if (tb[i] !== 0) {
        tb[i] = 0;
        changed = true;
      }
    }
    if (changed) sim.trailDirty = true;
  }

  // Tally living soldiers & Palace HP + ambient melee crowd clamor (living list only — skips corpses!)
  for (const f of sim.factions) f.aliveCount = 0;
  let atk = 0;
  let def = 0;
  let activeMeleeFighters = 0;
  let meleeSumX = 0;
  let meleeSumY = 0;
  for (let i = 0; i < _livingSoldiersScratch.length; i++) {
    const s = _livingSoldiersScratch[i];
    if (!s.alive) continue;
    const f = getFaction(sim, s.side);
    f.aliveCount++;
    if (f.teamId === sim.playerTeamId) atk++;
    else def++;
    // Ryan 19 Des: keramaian generik (sword clash + shout) hanya dihitung dari
    // prajurit tanpa suara kustom — unit berkustom tidak memicu keramaian default.
    if (
      s.animState === 'attack' &&
      UNIT_DEFINITIONS[s.unitType].category !== 'ranged' &&
      resolveUnitAttackSfx(sim, s.unitType) === 'auto'
    ) {
      activeMeleeFighters++;
      meleeSumX += s.wx;
      meleeSumY += s.wy;
    }
  }
  if (sim.tick % 18 === 0 && activeMeleeFighters >= 6) {
    const crowdIntensity = Math.min(1.25, 0.55 + activeMeleeFighters / 65);
    soundFX.playSwordClash(crowdIntensity);
    if (activeMeleeFighters >= 14 && detRandom() < 0.45) {
      soundFX.playBattleShout('clash', crowdIntensity);
    }
  }
  sim.attackerAlive = atk;
  sim.defenderAlive = def;

  // Move settled corpses out of sim.soldiers into sim.corpses, and prune expired/excess corpses above 1000
  if (sim.tick % 15 === 0 || sim.soldiers.length > 1050) {
    const corpses = sim.corpses ?? (sim.corpses = []);
    const nowAcc = sim.timeAccumulator;
    const expireCheck = !sim.keepCorpses;
    let writeIdx = 0;
    for (let i = 0; i < sim.soldiers.length; i++) {
      const s = sim.soldiers[i];
      if (!s.alive) {
        const isSettled =
          !s.deathVx &&
          !s.deathVy &&
          (s.deathZ ?? 0) <= 0 &&
          (s.deathVz ?? 0) === 0;
        const smokeDone =
          UNIT_DEFINITIONS[s.unitType].category !== 'siege' ||
          nowAcc - s.deathTime >= 18;
        if (isSettled && smokeDone && nowAcc - s.deathTime >= 0.8) {
          if (!expireCheck || nowAcc - s.deathTime <= 30) {
            corpses.push(s);
          }
          continue;
        }
      }
      if (writeIdx !== i) sim.soldiers[writeIdx] = s;
      writeIdx++;
    }
    sim.soldiers.length = writeIdx;

    const MAX_CORPSES = 1000;
    if (corpses.length > 0) {
      let cWrite = 0;
      if (expireCheck) {
        for (let i = 0; i < corpses.length; i++) {
          const c = corpses[i];
          if (nowAcc - c.deathTime > 30) continue;
          if (cWrite !== i) corpses[cWrite] = c;
          cWrite++;
        }
        corpses.length = cWrite;
      }
      if (corpses.length > MAX_CORPSES) {
        const toDrop = corpses.length - MAX_CORPSES;
        for (let k = 0; k < toDrop; k++) {
          const pick = Math.floor(detRandom() * corpses.length);
          const last = corpses.length - 1;
          if (pick !== last) corpses[pick] = corpses[last];
          corpses.pop();
        }
      }
    }
  }

  for (const f of sim.factions) {
    let pal: PlacedStructure | undefined;
    for (let i = 0; i < sim.structures.length; i++) {
      const st = sim.structures[i];
      if (st.type === 'palace' && st.ownerSide === f.side) {
        pal = st;
        break;
      }
    }
    f.palaceHp = Math.round(pal?.hp ?? 0);
    f.palaceMaxHp = pal?.maxHp ?? 2600;
    const palaceLost = Boolean(pal && (pal.breached || pal.hp <= 0));
    const armyDead = f.aliveCount === 0 && !f.economy.hasBarracks && !f.economy.hasForge;
    if (!sim.sandboxMode && !f.eliminated && (palaceLost || armyDead)) {
      f.eliminated = true;
      if (!f.isPlayer) {
        pushBattleLog(sim, `${f.name} (${f.tag}) tumbang dan tersingkir dari pertempuran!`, 'victory');
        soundFX.playHorn();
      }
    }
  }

  const playerSlot = sim.factions.find((f) => f.isPlayer) ?? sim.factions[0];
  const firstEnemySlot = sim.factions.find((f) => f.teamId !== sim.playerTeamId && !f.eliminated)
    ?? sim.factions.find((f) => f.teamId !== sim.playerTeamId)
    ?? sim.factions[1]
    ?? playerSlot;
  sim.playerPalaceHp = playerSlot.palaceHp;
  sim.playerPalaceMaxHp = playerSlot.palaceMaxHp;
  sim.enemyPalaceHp = firstEnemySlot.palaceHp;
  sim.enemyPalaceMaxHp = firstEnemySlot.palaceMaxHp;
  sim.enemyTown = firstEnemySlot.town;

  if (!sim.winner && !sim.sandboxMode) {
    const playerTeamAlive = sim.factions.some((f) => f.teamId === sim.playerTeamId && !f.eliminated);
    const enemyTeamAlive = sim.factions.some((f) => f.teamId !== sim.playerTeamId && !f.eliminated);
    if (!enemyTeamAlive) {
      sim.winner = 'attacker';
      pushBattleLog(sim, 'KEMENANGAN! Seluruh benteng musuh berhasil ditaklukkan!', 'victory');
    } else if (playerSlot.eliminated || !playerTeamAlive) {
      sim.winner = 'defender';
      pushBattleLog(sim, 'KEKALAHAN! Markas Utama Anda telah runtuh.', 'alert');
    }
  }

  // Balance Lab: automatically finish the run as soon as one army is wiped
  // out (both depleted = draw). The UI opens the combined report + tuning
  // panel so the result can be inspected and replayed immediately.
  if (sim.sandboxMode && sim.sandboxStarted && sim.sandboxWinner == null) {
    if (sim.attackerAlive === 0 && sim.defenderAlive === 0) {
      sim.sandboxWinner = 'draw';
      sim.sandboxEndedAt = sim.timeAccumulator;
      sim.sandboxStopped = true;
      pushBattleLog(sim, 'Seri — kedua pasukan habis! Pertempuran selesai.', 'info');
    } else if (sim.defenderAlive === 0) {
      sim.sandboxWinner = 'attacker';
      sim.sandboxEndedAt = sim.timeAccumulator;
      sim.sandboxStopped = true;
      pushBattleLog(sim, 'Pasukan KIRI menang — pasukan KANAN habis! Pertempuran selesai.', 'victory');
    } else if (sim.attackerAlive === 0) {
      sim.sandboxWinner = 'defender';
      sim.sandboxEndedAt = sim.timeAccumulator;
      sim.sandboxStopped = true;
      pushBattleLog(sim, 'Pasukan KANAN menang — pasukan KIRI habis! Pertempuran selesai.', 'victory');
    }
    if (sim.sandboxStopped) soundFX.playHorn();
  }
  } finally {
    _detSim = prevDet;
  }
}

export const BALANCE_LAB_WORLD_SIZE = 400;
export const BALANCE_LAB_MAX_SQUADS_PER_SIDE = 10;

/** Flat white-grid training ground used by the Balance Lab (no structures/trees/water). */
export function createBalanceLabMap(): FortressMapData {
  const ws = BALANCE_LAB_WORLD_SIZE;
  const hs = 64;
  const flat = new Array(hs * hs).fill(8);
  return {
    id: 'balance_lab_flat',
    title: 'Balance Lab',
    description: 'Flat white-grid battle sandbox',
    gridSize: 32,
    terrain: [],
    structures: [],
    worldSize: ws,
    heightSize: hs,
    heightmap: flat,
    noAutoNature: true,
    splines: [],
    // Small home bounds aligned with each side's lab corner (attacker bottom-left
    // rally/gate, defender top-right). Without these the engine falls back to the
    // default 1000-map castle bounds, making move orders inside the 400u lab get
    // misclassified as "inside own base" and sending retreat/defend posts to the
    // wrong corner.
    townBounds: [
      { minX: 30, minY: 235, maxX: 160, maxY: 370, centerX: 95, centerY: 302 },
      { minX: 240, minY: 30, maxX: 370, maxY: 165, centerX: 305, centerY: 98 },
    ],
    placedStructures: [],
    battleSlots: [
      {
        side: 'attacker',
        teamId: 0,
        factionId: 'lab_left',
        name: 'Left Army',
        tag: 'L',
        color: '#C0392B',
        actorName: 'Left Commander',
        isPlayer: true,
      },
      {
        side: 'defender',
        teamId: 1,
        factionId: 'lab_right',
        name: 'Right Army',
        tag: 'R',
        color: '#2563EB',
        actorName: 'Right Commander',
        isPlayer: false,
      },
    ],
    attackerSpawn: { x: 90, y: ws * 0.5 },
    defenderSpawn: { x: ws - 90, y: ws * 0.5 },
  };
}

/** The SINGLE rally flag per faction in the Balance Lab (Ryan: "titik kumpul ya per fraksi cuma 1").
 * Merah di ujung kiri peta '<', biru di ujung kanan '>' — mengikuti diagonal iso. */
export function balanceLabRallyPoint(side: FactionSide, worldSize: number): { x: number; y: number } {
  const r = Math.round(worldSize * 0.1875);
  return side === 'attacker'
    ? { x: r, y: worldSize - r }
    : { x: worldSize - r, y: r };
}

/** Recruit gate per faction: digeser ke arah tengah peta dari bendera fraksi
 * (di dalam zona aman pusat regu [0.1625, 0.8375]·ws), supaya regu baru
 * langsung terlihat BERJALAN menuju bendera tanpa kena snap clamp engine. */
export function balanceLabGate(side: FactionSide, worldSize: number): { x: number; y: number } {
  const rp = balanceLabRallyPoint(side, worldSize);
  const s = Math.round(worldSize * 0.14);
  const dx = side === 'attacker' ? s : -s;
  const dy = side === 'attacker' ? -s : s;
  return { x: rp.x + dx, y: rp.y + dy };
}

/** Offset formasi untuk regu ke-n yang berkumpul di bendera fraksi yang sama:
 * spiral golden-angle sehingga banyak regu memadat MENGELILINGI satu bendera. */
function balanceLabRallyOffset(n: number, worldSize: number): { x: number; y: number } {
  if (n <= 0) return { x: 0, y: 0 };
  const angle = n * 2.399963;
  const radius = 80 * (worldSize / 800) * Math.sqrt(n);
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
}

export function createBalanceLabSimulation(opts: {
  playerColor?: string;
  enemyColor?: string;
  battleTheme?: BattleThemeId;
  unitSpacing?: Partial<Record<UnitTypeId, number>>;
  weather?: WeatherType;
  timeOfDay?: TimeOfDay;
} = {}): SiegeSimulation {
  const map = createBalanceLabMap();
  const sim = createInitialSiegeSimulation(
    map,
    'attacker',
    opts.playerColor ?? '#C0392B',
    opts.enemyColor ?? '#2563EB',
    undefined,
    opts.weather ?? 'clear',
    opts.timeOfDay ?? 'noon',
    'normal',
    opts.battleTheme ?? 'three_kingdoms',
    opts.unitSpacing,
  );
  sim.sandboxMode = true;
  sim.sandboxStarted = false;
  sim.sandboxStartedAt = undefined;
  sim.sandboxWinner = null;
  sim.sandboxStopped = false;
  sim.sandboxEndedAt = undefined;
  sim.sandboxFirstBloodAt = undefined;
  sim.balanceStats = {};
  sim.structures = [];
  // Rebuild the obstacle/nav grids from the now-empty structure list.
  // createInitialSiegeSimulation derived a full default castle from the empty
  // Balance Lab map (invisible walls/camp/palisade) and baked it into both
  // grids; clearing sim.structures alone left phantom colliders that pinned
  // and jittered squads on otherwise empty ground.
  const labTeamBySide: Record<string, number> = {};
  for (const f of sim.factions) labTeamBySide[f.side] = f.teamId;
  sim.obstacleGrid = buildObstacleGrid(
    [],
    sim.landscape.worldSize,
    sim.landscape.forestZones,
    labTeamBySide,
    sim.landscape,
  );
  rebuildNavGrid(sim.navGrid, sim.obstacleGrid);
  sim.navVersion += 1;
  sim.squads = [];
  sim.soldiers = [];
  sim.ambientCitizens = [];
  sim.projectiles = [];
  sim.particles = [];
  sim.bloodStains = [];
  sim.rubbleDebris = [];
  sim.fallenBanners = [];
  sim.orderPings = [];
  sim.productionQueue = [];
  sim.logs = [];
  sim.scoutRespawnTimers = [0, 0, 0];
  sim.autoRepairPlayer = false;
  sim.autoAttackRecruits = false;
  sim.fogBytes.fill(255);
  sim.fogDirty = true;
  sim.trailValues.fill(0);
  sim.trailBytes.fill(0);
  sim.trailDirty = true;
  sim.nextSoldierId = 1;
  sim.nextSquadSeq = 1;
  sim.tick = 0;
  sim.timeAccumulator = 0;
  sim.playerKills = 0;
  sim.playerLosses = 0;
  sim.recentPlayerKills = 0;
  sim.recentPlayerLosses = 0;
  sim.playerMorale = 60;
  sim.enemyMorale = 60;
  sim.attackerAlive = 0;
  sim.defenderAlive = 0;
  sim.attackerInitialCount = 0;
  sim.defenderInitialCount = 0;
  sim.winner = null;
  for (const f of sim.factions) {
    f.aliveCount = 0;
    f.initialCount = 0;
    f.kills = 0;
    f.losses = 0;
    f.recentKills = 0;
    f.recentLosses = 0;
    f.eliminated = false;
    f.morale = 60;
    f.economy.gold = 0;
    f.economy.grain = 0;
    f.economy.incomeGold = 0;
    f.economy.incomeGoldGross = 0;
    f.economy.incomeGrain = 0;
    f.economy.upkeepGold = 0;
    f.economy.repairGoldRate = 0;
    f.economy.civilianPop = 0;
    f.economy.militaryPop = 0;
    f.economy.hasBarracks = true;
    f.economy.hasForge = true;
  }
  return sim;
}

/** Free immediate squad spawn for the Balance Lab (no economy / production queue / AI). */
export function spawnBalanceLabSquad(
  sim: SiegeSimulation,
  side: FactionSide,
  unitType: UnitTypeId,
): { ok: boolean; reason?: string; squadId?: string; slot?: { x: number; y: number }; count?: number } {
  if (!sim.sandboxMode) return { ok: false, reason: 'Not a sandbox simulation.' };
  if (sim.sandboxEndedAt != null) return { ok: false, reason: 'Battle already ended.' };
  const opt = getBalanceLabCatalog(sim.battleTheme, 'id', sim.themeTextConfig).find(
    (o) => o.unitType === unitType,
  );
  if (!opt) return { ok: false, reason: 'Unknown unit type.' };

  const usedSlots = new Set<number>();
  let aliveSide = 0;
  for (const q of sim.squads) {
    if (q.side === side && q.balanceSlot != null) usedSlots.add(q.balanceSlot);
  }
  for (const s of sim.soldiers) {
    if (s.alive && s.side === side) aliveSide++;
  }
  if (aliveSide + opt.count > MAX_SOLDIERS_PER_SIDE) {
    return { ok: false, reason: 'Side soldier capacity reached.' };
  }
  let slotIndex = -1;
  for (let i = 0; i < BALANCE_LAB_MAX_SQUADS_PER_SIDE; i++) {
    if (!usedSlots.has(i)) {
      slotIndex = i;
      break;
    }
  }
  if (slotIndex < 0) {
    return { ok: false, reason: `Max ${BALANCE_LAB_MAX_SQUADS_PER_SIDE} squads per side in Balance Lab.` };
  }

  const ws = sim.landscape.worldSize;
  // ONE rally flag per faction (red '<' left edge, blue '>' right edge): recruits
  // spawn at the faction gate and visibly MARCH to a spiral slot AROUND the flag.
  const gate = balanceLabGate(side, ws);
  const rp = balanceLabRallyPoint(side, ws);
  const off = balanceLabRallyOffset(slotIndex, ws);
  // Keep targets inside the engine's squad-center safe zone (±0.1625·ws) so the
  // commander never gets clamp-snapped away from its marching troops.
  const clamp = (v: number) => Math.min(ws * 0.8375, Math.max(ws * 0.1625, v));
  const spawnX = gate.x;
  const spawnY = gate.y;
  const tgtX = clamp(rp.x + off.x);
  const tgtY = clamp(rp.y + off.y);
  const seq = sim.nextSquadSeq++;
  const fState = getFaction(sim, side);
  const squad = spawnSquadInternal(sim, {
    id: `lab_${side}_${seq}`,
    name: opt.shortLabel,
    side,
    color: fState.color,
    unitType,
    wx: spawnX,
    wy: spawnY,
    formation: opt.defaultFormation,
    stance: 'hold',
    role: 'rally',
    guardX: tgtX,
    guardY: tgtY,
    count: opt.count,
  });
  squad.balanceSlot = slotIndex;
  squad.aiMode = 'rally_gather';
  squad.role = 'rally';
  squad.stance = 'hold';
  squad.manualHold = false;
  squad.guardX = tgtX;
  squad.guardY = tgtY;
  squad.targetX = tgtX;
  squad.targetY = tgtY;
  squad.centerX = spawnX;
  squad.centerY = spawnY;
  squad.stuckCheckAt = undefined;
  const stat = ensureBalanceStat(sim, side, unitType);
  stat.squads += 1;
  stat.spawned += opt.count;
  updateFogOfWar(sim);
  return { ok: true, squadId: squad.id, slot: { x: tgtX, y: tgtY }, count: opt.count };
}

/** Order every living squad on both sides to attack (Balance Lab Start button). */
export function orderBalanceLabAttack(sim: SiegeSimulation): number {
  if (!sim.sandboxMode || sim.sandboxEndedAt != null) return 0;
  // Require armies on BOTH sides — starting with one side empty would trip the
  // sandbox end-check on the very next tick (instant, meaningless "win").
  let leftAlive = 0;
  let rightAlive = 0;
  for (const s of sim.soldiers) {
    if (!s.alive) continue;
    if (s.side === 'attacker') leftAlive++;
    else rightAlive++;
  }
  if (leftAlive <= 0 || rightAlive <= 0) return 0;
  let ordered = 0;
  for (const sq of sim.squads) {
    let alive = 0;
    for (const s of sim.soldiers) {
      if (s.alive && s.squadId === sq.id) alive++;
    }
    if (alive <= 0) continue;
    sq.role = 'attack';
    sq.aiMode = 'advance';
    sq.stance = 'attack';
    sq.manualHold = false;
    sq.orderMoveTimer = 0;
    sq.attackTargetSquadId = undefined;
    sq.attackTargetStructId = undefined;
    sq.stuckCount = 0;
    sq.stuckRecoveries = 0;
    if (sq.morale < 58) sq.morale = 58;
    pickAutonomousAttackTarget(sim, sq);
    ordered++;
  }
  if (ordered > 0) {
    sim.sandboxStarted = true;
    if (sim.sandboxStartedAt == null) sim.sandboxStartedAt = sim.timeAccumulator;
    pushBattleLog(sim, 'Semua pasukan diperintahkan MENYERANG!', 'victory');
    soundFX.playHorn();
    soundFX.playBattleShout('charge', 0.9);
  }
  return ordered;
}

/**
 * Manual "Akhiri" (Balance Lab): stop the run and declare the winner by
 * remaining soldiers. If the outcome was already decided automatically (one
 * side wiped) that verdict is kept — this only freezes the simulation.
 */
export function endBalanceLabBattle(
  sim: SiegeSimulation,
): { ok: boolean; winner?: FactionSide | 'draw'; reason?: string } {
  if (!sim.sandboxMode) return { ok: false, reason: 'Not a sandbox simulation.' };
  if (sim.sandboxStopped) return { ok: false, reason: 'Already stopped.' };
  let atk = 0;
  let def = 0;
  for (const s of sim.soldiers) {
    if (!s.alive) continue;
    if (s.side === 'attacker') atk++;
    else def++;
  }
  const winner: FactionSide | 'draw' =
    atk === def ? 'draw' : atk > def ? 'attacker' : 'defender';
  if (sim.sandboxWinner == null) {
    sim.sandboxWinner = winner;
    sim.sandboxEndedAt = sim.timeAccumulator;
    pushBattleLog(
      sim,
      winner === 'draw'
        ? `Dihentikan manual — seri ${atk} vs ${def}.`
        : `Dihentikan manual — ${winner === 'attacker' ? 'Pasukan KIRI' : 'Pasukan KANAN'} unggul ${Math.max(atk, def)} vs ${Math.min(atk, def)}.`,
      'info',
    );
  }
  sim.sandboxStopped = true;
  return { ok: true, winner };
}

export function getBalanceLabReport(sim: SiegeSimulation): BalanceLabReport {
  const aliveMap = new Map<string, number>();
  for (const s of sim.soldiers) {
    if (!s.alive) continue;
    const key = balanceStatKey(s.side, s.unitType);
    aliveMap.set(key, (aliveMap.get(key) ?? 0) + 1);
  }
  const units: BalanceLabUnitStat[] = Object.entries(sim.balanceStats ?? {}).map(([key, raw]) => {
    const alive = aliveMap.get(key) ?? 0;
    return {
      ...raw,
      alive,
      losses: Math.max(0, raw.spawned - alive),
    };
  });
  let attackerSpawned = 0;
  let defenderSpawned = 0;
  let attackerAlive = 0;
  let defenderAlive = 0;
  let attackerLosses = 0;
  let defenderLosses = 0;
  for (const u of units) {
    if (u.side === 'attacker') {
      attackerSpawned += u.spawned;
      attackerAlive += u.alive;
      attackerLosses += u.losses;
    } else {
      defenderSpawned += u.spawned;
      defenderAlive += u.alive;
      defenderLosses += u.losses;
    }
  }
  const started = sim.sandboxStartedAt ?? 0;
  const winner = sim.sandboxWinner ?? null;
  const ended = winner != null || sim.sandboxStopped === true;
  const endTime = sim.sandboxEndedAt ?? sim.timeAccumulator;
  return {
    winner,
    ended,
    stopped: sim.sandboxStopped === true,
    durationSec: sim.sandboxStarted ? Math.max(0, endTime - started) : 0,
    firstBloodSec:
      sim.sandboxFirstBloodAt != null && sim.sandboxStarted
        ? Math.max(0, sim.sandboxFirstBloodAt - started)
        : null,
    attackerAlive,
    defenderAlive,
    attackerSpawned,
    defenderSpawned,
    attackerLosses,
    defenderLosses,
    units,
  };
}

const _frameSoldierById = new Map<number, Soldier>();
const _frameFirstAliveBySquad = new Map<string, Soldier>();
const _frameArrowSquadsScratch = new Map<string, { sq: Squad; r: number; g: number; b: number }>();
const _frameTownsScratch: FortressBounds[] = [];
const _frameSpritesOut: SpriteDrawItem[] = [];
const _frameShadowsOut: SpriteDrawItem[] = [];
const _spritePool: SpriteDrawItem[] = [];
const _shadowPool: SpriteDrawItem[] = [];

export function buildWebGLFrameData(
  sim: SiegeSimulation,
  atlas: PixelSpriteAtlas,
  camX: number,
  camY: number,
  viewportW: number,
  viewportH: number,
  showTrajectories = true,
  zoom = 1,
  extraAtlases?: PixelSpriteAtlas[],
) {
  const sprites = _frameSpritesOut;
  sprites.length = 0;
  const shadows = _frameShadowsOut;
  shadows.length = 0;
  const allocSprite = (): SpriteDrawItem => {
    const idx = sprites.length;
    let item = _spritePool[idx];
    if (!item) {
      item = {
        sortY: 0, depth: 0, x: 0, y: 0, w: 0, h: 0,
        u0: 0, v0: 0, u1: 0, v1: 0,
        tintR: 1, tintG: 1, tintB: 1, tintA: 1, emissive: 0,
      };
      _spritePool[idx] = item;
    } else {
      item.xray = undefined;
      item.floor = undefined;
      item.forestBottomAlpha = undefined;
      item.footX = undefined;
      item.footY = undefined;
      item.receiveShadowLight = undefined;
      item.shadowLightR = undefined;
      item.shadowLightG = undefined;
      item.shadowLightB = undefined;
      item.unitCasterShadow = undefined;
      item.atlasIndex = undefined;
      item.rot = undefined;
    }
    sprites.push(item);
    return item;
  };
  const useSepShadows = atlas.hasSeparatedShadows();
  const extraSepFlags = extraAtlases ? extraAtlases.map((a) => a.hasSeparatedShadows()) : null;
  const atlasFromIdx = (idx: number): PixelSpriteAtlas =>
    idx > 0 && extraAtlases && extraAtlases[idx - 1] ? extraAtlases[idx - 1] : atlas;
  const atlasHasSepFromIdx = (idx: number): boolean =>
    idx > 0 && extraSepFlags ? Boolean(extraSepFlags[idx - 1]) : useSepShadows;
  const resolveSideAtlasIdx = (side?: FactionSide): number => {
    const idx = (side && sim.sideAtlasIndex?.[side]) || 0;
    return idx > 0 && extraAtlases && extraAtlases[idx - 1] ? idx : 0;
  };
  const townBlendRadius = Math.max(40, sim.townBlendRadius ?? 220);
  const hasTownFloraBlend = Boolean(extraAtlases && extraAtlases.length > 0 && sim.townAtlasIndex?.some((v) => v > 0));
  const resolveWorldAtlasIdx = (wx: number, wy: number): number => {
    if (!hasTownFloraBlend || !sim.townAtlasIndex || !extraAtlases) {
      return 0;
    }
    let bestIdx = 0;
    let bestWeight = 0;
    const tbList = sim.landscape.townBounds;
    for (let i = 0; i < tbList.length && i < sim.townAtlasIndex.length; i++) {
      const aIdx = sim.townAtlasIndex[i] ?? 0;
      if (aIdx <= 0 || !extraAtlases[aIdx - 1]) continue;
      const tb = tbList[i];
      const dx = Math.max(tb.minX - wx, wx - tb.maxX, 0);
      const dy = Math.max(tb.minY - wy, wy - tb.maxY, 0);
      const dist = Math.max(dx, dy);
      if (dist >= townBlendRadius) continue;
      const t = Math.max(0, Math.min(1, dist / townBlendRadius));
      const w = 1 - t * t * (3 - 2 * t);
      if (w > bestWeight) {
        bestWeight = w;
        bestIdx = aIdx;
      }
    }
    if (bestIdx <= 0 || bestWeight <= 0.02) return 0;
    const s = Math.sin(wx * 12.9898 + wy * 78.233) * 43758.5453;
    const h = s - Math.floor(s);
    if (h < Math.min(1, bestWeight * 1.15)) {
      return bestIdx;
    }
    return 0;
  };
  const pushShadow = (
    key: string,
    isoX: number,
    isoY: number,
    alpha = 1,
    scale = 1,
    srcAtlas: PixelSpriteAtlas = atlas,
    atlasIndex = 0,
  ) => {
    if (!srcAtlas.hasSeparatedShadows()) return;
    const sr = srcAtlas.getGroundShadowSprite(key);
    if (!sr) return;
    const sw = sr.w * scale;
    const sh = sr.h * scale;
    const idx = shadows.length;
    let item = _shadowPool[idx];
    if (!item) {
      item = {
        sortY: 0, x: 0, y: 0, w: 0, h: 0,
        u0: 0, v0: 0, u1: 0, v1: 0,
        tintR: 1, tintG: 1, tintB: 1, tintA: alpha, emissive: 0,
      };
      _shadowPool[idx] = item;
    }
    item.sortY = isoY;
    item.x = isoX - sw * sr.anchorX;
    item.y = isoY - sh * sr.anchorY;
    item.w = sw;
    item.h = sh;
    item.u0 = sr.u0;
    item.v0 = sr.v0;
    item.u1 = sr.u1;
    item.v1 = sr.v1;
    item.tintR = 1;
    item.tintG = 1;
    item.tintB = 1;
    item.tintA = alpha;
    item.emissive = 0;
    item.atlasIndex = atlasIndex;
    item.unitCasterShadow = !key.startsWith('tree_') && !key.startsWith('struct_');
    shadows.push(item);
  };
  const groundRects: { x: number; y: number; w: number; h: number; r: number; g: number; b: number; a: number; isProj?: boolean; blendMode?: ProjectileBlendMode; circle?: boolean; softPlume?: boolean }[] = [];
  const rects: { x: number; y: number; w: number; h: number; r: number; g: number; b: number; a: number; isProj?: boolean; blendMode?: ProjectileBlendMode; circle?: boolean; softPlume?: boolean }[] = [];
  const lines: LineDrawItem[] = [];
  const projLines: LineDrawItem[] = [];
  const torchesWorld: { x: number; y: number }[] = [];
  // Semua animasi aset = 60% kecepatan lama: tick 7,2fps (dulu 12fps).
  // Tick MENTAH (tanpa % 8) agar getUnitSprite/getStructureSprite bisa modulo
  // frame count aslinya.
  const animTick = Math.floor(sim.timeAccumulator * 7.2);
  const animFrame = animTick % 8; // banner/tree: siklus tetap 8 tick
  // Fauna (scatter 2 frame langkah) pakai tick 2,4fps (dulu 4fps).
  // Tick mentah; getScatterSprite yang modulo.
  const scatterTick = Math.floor(sim.timeAccumulator * 2.4);
  const viewWorldW = viewportW / Math.max(0.25, zoom);
  const viewWorldH = viewportH / Math.max(0.25, zoom);
  const uiScale = 1 + (zoom - 1) * 0.45;
  const skipFogCheck = Boolean(sim.sandboxMode || sim.fogOfWar === false);

  // 1. Animated multi-tree forest groves from continuous landscape (4-frame wind sway + spatial phase wave)
  // Spatial isometric chunk cache + frustum culling + interior forest optimization:
  // Pohon interior hutan (tidak dilewati pasukan) tidak perlu shadow quad & depth/X-ray pass (floor = true).
  const treeBaseTick = Math.floor(sim.timeAccumulator * 2.52); // 60% dari 4,2fps
  type CachedTreeEntry = {
    tree: (typeof sim.landscape.trees)[number];
    isoX: number;
    isoY: number;
    h: number;
    depth: number;
    phase: number;
    atlasIdx: number;
    forestInterior: boolean;
    forestBottomAlpha: number | undefined;
    frames8: ReturnType<PixelSpriteAtlas['getTreeSprite']>[];
    hasSepShadow: boolean;
    normalShadowKey: string;
  };
  type TreeRenderChunk = {
    minIsoX: number;
    maxIsoX: number;
    minIsoY: number;
    maxIsoY: number;
    items: CachedTreeEntry[];
  };
  type TreeRenderCache = {
    landscape: ContinuousLandscape;
    count: number;
    first: unknown;
    last: unknown;
    atlas: PixelSpriteAtlas;
    atlasVersion: number;
    extraSig: string;
    chunks: TreeRenderChunk[];
  };
  const simWithCache = sim as SiegeSimulation & { _treeRenderCache?: TreeRenderCache };
  const treesArr = sim.landscape.trees;
  const treesLen = treesArr.length;
  const extraSig = extraAtlases ? extraAtlases.map((a) => `${a.version}`).join(',') : '';
  let treeCache = simWithCache._treeRenderCache;
  if (
    !treeCache ||
    treeCache.landscape !== sim.landscape ||
    treeCache.count !== treesLen ||
    treeCache.first !== treesArr[0] ||
    treeCache.last !== treesArr[treesLen - 1] ||
    treeCache.atlas !== atlas ||
    treeCache.atlasVersion !== atlas.version ||
    treeCache.extraSig !== extraSig
  ) {
    const CHUNK_ISO = 280;
    const chunkMap = new Map<string, TreeRenderChunk>();
    for (let i = 0; i < treesLen; i++) {
      const t = treesArr[i];
      const h = sampleHeightAt(sim.landscape, t.x, t.y);
      const isoX = (t.x - t.y) * 1.12;
      const isoY = (t.x + t.y) * 0.56 - h * 1.25;
      const tAtlasIdx = resolveWorldAtlasIdx(t.x, t.y);
      const tAtlas = atlasFromIdx(tAtlasIdx);
      const frames8 = new Array(8);
      for (let f = 0; f < 8; f++) {
        frames8[f] = tAtlas.getTreeSprite(t.variant, t.flip, t.sizeTier, f, false);
      }
      const hasSepShadow = atlasHasSepFromIdx(tAtlasIdx);
      const v6 = Math.abs(t.variant) % 6;
      const shIdx = v6 >= 4 ? v6 : (Math.abs(t.variant) % 4) + (t.flip ? 4 : 0) + (t.sizeTier === 1 ? 8 : 0);
      const normalShadowKey = v6 >= 4 ? `tree_hi${v6}` : `tree_${shIdx}`;
      const forestInterior = Boolean(t.inForestZone && (t.forestEdgeDist ?? 0) > 26);
      const forestBottomAlpha = t.inForestZone
        ? 0.5 * (1 - Math.max(0, Math.min(1, (t.forestEdgeDist ?? 0) / 45)))
        : undefined;

      const cx = Math.floor(isoX / CHUNK_ISO);
      const cy = Math.floor(isoY / CHUNK_ISO);
      const cKey = `${cx},${cy}`;
      let chunk = chunkMap.get(cKey);
      if (!chunk) {
        chunk = {
          minIsoX: isoX - 96,
          maxIsoX: isoX + 96,
          minIsoY: isoY - 140,
          maxIsoY: isoY + 80,
          items: [],
        };
        chunkMap.set(cKey, chunk);
      } else {
        if (isoX - 96 < chunk.minIsoX) chunk.minIsoX = isoX - 96;
        if (isoX + 96 > chunk.maxIsoX) chunk.maxIsoX = isoX + 96;
        if (isoY - 140 < chunk.minIsoY) chunk.minIsoY = isoY - 140;
        if (isoY + 80 > chunk.maxIsoY) chunk.maxIsoY = isoY + 80;
      }
      chunk.items.push({
        tree: t,
        isoX,
        isoY,
        h,
        depth: isoY + h * 1.70,
        phase: Math.abs(Math.floor(t.x * 0.09 + t.y * 0.05)) % 8,
        atlasIdx: tAtlasIdx,
        forestInterior,
        forestBottomAlpha,
        frames8,
        hasSepShadow,
        normalShadowKey,
      });
    }
    treeCache = {
      landscape: sim.landscape,
      count: treesLen,
      first: treesArr[0],
      last: treesArr[treesLen - 1],
      atlas,
      atlasVersion: atlas.version,
      extraSig,
      chunks: Array.from(chunkMap.values()),
    };
    simWithCache._treeRenderCache = treeCache;
  }

  const viewMaxX = camX + viewWorldW;
  const viewMaxY = camY + viewWorldH;
  const chunks = treeCache.chunks;
  for (let ci = 0; ci < chunks.length; ci++) {
    const ch = chunks[ci];
    if (ch.maxIsoX < camX || ch.minIsoX > viewMaxX || ch.maxIsoY < camY || ch.minIsoY > viewMaxY) continue;
    const items = ch.items;
    for (let i = 0; i < items.length; i++) {
      const entry = items[i];
      if (entry.isoX < camX - 80 || entry.isoX > viewMaxX + 80) continue;
      if (entry.isoY < camY - 80 || entry.isoY > viewMaxY + 80) continue;
      const t = entry.tree;
      const tAtlas = atlasFromIdx(entry.atlasIdx);
      const r = t.collapsed
        ? tAtlas.getTreeSprite(t.variant, t.flip, t.sizeTier, 0, true)
        : entry.frames8[(treeBaseTick + entry.phase) & 7];
      const tFog = skipFogCheck ? 255 : sampleFogAt(sim, t.x, t.y);
      const tFogMul = tFog < 80 ? 0.24 : tFog < 180 ? 0.72 : 1.0;
      const sp = allocSprite();
      sp.sortY = entry.isoY;
      sp.depth = entry.depth;
      sp.x = entry.isoX - r.w * r.anchorX;
      sp.y = entry.isoY - r.h * r.anchorY;
      sp.w = r.w;
      sp.h = r.h;
      sp.u0 = r.u0;
      sp.v0 = r.v0;
      sp.u1 = r.u1;
      sp.v1 = r.v1;
      sp.tintR = t.tint * tFogMul;
      sp.tintG = t.tint * tFogMul;
      sp.tintB = t.tint * tFogMul;
      sp.tintA = 1;
      sp.emissive = 0;
      sp.atlasIndex = entry.atlasIdx;
      if (entry.forestInterior) sp.floor = true;
      if (entry.forestBottomAlpha !== undefined) sp.forestBottomAlpha = entry.forestBottomAlpha;
      if (!entry.forestInterior && entry.hasSepShadow) {
        const v6 = Math.abs(t.variant) % 6;
        const breachedShKey = v6 >= 4 ? `tree_hi${v6}_breached` : `tree_${v6}_breached`;
        const shKey = t.collapsed && tAtlas.getGroundShadowSprite(breachedShKey) ? breachedShKey : entry.normalShadowKey;
        pushShadow(shKey, entry.isoX, entry.isoY, 1, 1, tAtlas, entry.atlasIdx);
      }
    }
  }

  // 1b. Ground scatter (grass tufts, tall grass, small rocks, rock clusters, boulders)
  for (let i = 0; i < sim.landscape.scatters.length; i++) {
    const sc = sim.landscape.scatters[i] as (typeof sim.landscape.scatters)[number] & { _ch?: number; _atlasIdx?: number };
    const flatIsoX = (sc.x - sc.y) * 1.12;
    if (flatIsoX < camX - 28 || flatIsoX > camX + viewWorldW + 28) continue;
    const flatIsoY = (sc.x + sc.y) * 0.56;
    if (flatIsoY < camY - 28 || flatIsoY > camY + viewWorldH + 96) continue;
    const h = sc._ch ?? (sc._ch = sampleHeightAt(sim.landscape, sc.x, sc.y));
    const isoX = flatIsoX;
    const isoY = flatIsoY - h * 1.25;
    if (isoY < camY - 24 || isoY > camY + viewWorldH + 24) {
      continue;
    }
    const scAtlasIdx = sc._atlasIdx ?? (sc._atlasIdx = resolveWorldAtlasIdx(sc.x, sc.y));
    const scAtlas = atlasFromIdx(scAtlasIdx);
    const r = scAtlas.getScatterSprite(sc.kind);
    if (!r) continue;
    const scFog = skipFogCheck ? 255 : sampleFogAt(sim, sc.x, sc.y);
    const scFogMul = scFog < 80 ? 0.24 : scFog < 180 ? 0.72 : 1.0;
    const sp = allocSprite();
    sp.sortY = isoY - (sc.kind === 'rock_boulder' || sc.kind === 'rock_spire' ? 0 : 12);
    sp.depth = isoY + h * 1.70;
    sp.x = isoX - r.w * r.anchorX;
    sp.y = isoY - r.h * r.anchorY;
    sp.w = r.w;
    sp.h = r.h;
    sp.u0 = r.u0;
    sp.v0 = r.v0;
    sp.u1 = r.u1;
    sp.v1 = r.v1;
    sp.tintR = sc.tint * scFogMul;
    sp.tintG = sc.tint * scFogMul;
    sp.tintB = sc.tint * scFogMul;
    sp.tintA = 1;
    sp.emissive = 0;
    // Skip tiny ground scatter from SSR/depth tag pass (zero visual change, huge win at >1000 sprites!)
    sp.floor = sc.kind !== 'rock_boulder' && sc.kind !== 'rock_spire';
    sp.atlasIndex = scAtlasIdx;
    if (atlasHasSepFromIdx(scAtlasIdx)) {
      pushShadow(`scatter_${sc.kind}`, isoX, isoY, 1, 1, scAtlas, scAtlasIdx);
    }
  }

  // 2. 4-Angle Fortress & Town Structures + Ownership Flags + Repair/Damage Bars
  const structFrame = animTick;
  for (let si = 0; si < sim.structures.length; si++) {
    const st = sim.structures[si];
    if (st.type === 'none' || st.type === 'moat') continue;
    if (
      (st.type === 'gatehouse' || st.type === 'watchtower' || st.type === 'camp' || st.type === 'palace') &&
      !st.breached &&
      torchesWorld.length < 16
    ) {
      torchesWorld.push({ x: st.x, y: st.y });
    }
    const flatIsoX = (st.x - st.y) * 1.12;
    if (flatIsoX < camX - 120 || flatIsoX > camX + viewWorldW + 120) continue;
    const flatIsoY = (st.x + st.y) * 0.56;
    if (flatIsoY < camY - 120 || flatIsoY > camY + viewWorldH + 180) continue;
    const rawH = sampleHeightAt(sim.landscape, st.x, st.y);
    const h = st.type === 'bridge' ? rawH + 2.2 : rawH;
    const isoX = flatIsoX;
    const isoY = flatIsoY - h * 1.25;
    if (isoY < camY - 110 || isoY > camY + viewWorldH + 110) {
      continue;
    }
    const stAtlasIdx = resolveSideAtlasIdx(st.ownerSide);
    const stAtlas = atlasFromIdx(stAtlasIdx);
    const structPhase = (Math.floor(st.x * 12.9) + Math.floor(st.y * 7.7)) % 8;
    const r = stAtlas.getStructureSprite(st.type, st.angle, Boolean(st.breached), structFrame + structPhase);
    const ext = getStructureHalfExtents(st);
    const isBuilding = Boolean(st.isUnderConstruction);
    const buildProg = Math.max(0, Math.min(1, st.buildProgress ?? 0));
    const repairPulse = !isBuilding && st.isRepairing ? 0.08 + 0.08 * Math.sin(sim.timeAccumulator * 15) : 0;
    const stFog = skipFogCheck ? 255 : sampleFogAt(sim, st.x, st.y);
    const stFogMul = stFog < 80 ? 0.24 : stFog < 180 ? 0.72 : 1.0;
    const drawH = r.h;
    const spriteTopY = isoY - drawH * r.anchorY;
    const pushStructSprite = (u0: number, u1: number, sx: number, sw: number, sortY: number, depth: number) => {
      const sp = allocSprite();
      sp.sortY = sortY;
      sp.depth = depth;
      sp.x = sx;
      sp.y = spriteTopY;
      sp.w = sw;
      sp.h = drawH;
      sp.u0 = u0;
      sp.v0 = r.v0;
      sp.u1 = u1;
      sp.v1 = r.v1;
      sp.tintR = (1 + repairPulse * 0.8) * stFogMul;
      sp.tintG = (1 + repairPulse * 0.65) * stFogMul;
      sp.tintB = (1 - repairPulse * 0.2) * stFogMul;
      sp.tintA = isBuilding ? 0.58 + 0.34 * buildProg : 1;
      sp.emissive = st.type === 'forge' && !st.breached && stFog >= 180 ? 0.25 : repairPulse * stFogMul;
      sp.floor = st.type === 'bridge' || st.type === 'rice_paddy';
      sp.atlasIndex = stAtlasIdx;
    };
    if (st.type === 'gatehouse' && ext) {
      const horizGate = ext.hx >= ext.hy;
      const x0 = isoX - r.w * r.anchorX;
      const sortOff = ext?.sortOffset ?? 0;
      const uSpan = r.u1 - r.u0;
      const gateDepth = isoY + h * 1.70;
      for (const strip of computeGatehouseStrips(r.w, r.anchorX, horizGate)) {
        const ax = horizGate ? st.x + strip.axisOffset : st.x;
        const ay = horizGate ? st.y : st.y + strip.axisOffset;
        const gIsoY = (ax + ay) * 0.56 - h * 1.25;
        pushStructSprite(
          r.u0 + strip.u0 * uSpan,
          r.u0 + strip.u1 * uSpan,
          x0 + strip.u0 * r.w,
          (strip.u1 - strip.u0) * r.w,
          gIsoY + sortOff,
          gateDepth,
        );
      }
    } else {
      pushStructSprite(
        r.u0,
        r.u1,
        isoX - r.w * r.anchorX,
        r.w,
        st.type === 'bridge' ? isoY - 45 : st.type === 'rice_paddy' ? isoY - 75 : isoY + (ext?.sortOffset ?? 0),
        isoY + h * 1.70 + (st.type === 'bridge' || st.type === 'rice_paddy' ? -8.0 : 0),
      );
    }
    if (atlasHasSepFromIdx(stAtlasIdx) && !isBuilding && st.type !== 'bridge' && st.type !== 'rice_paddy') {
      const brKey = `struct_${st.type}_${st.angle}_breached`;
      const shKey = st.breached && stAtlas.getGroundShadowSprite(brKey) ? brKey : `struct_${st.type}_${st.angle}`;
      pushShadow(shKey, isoX, isoY, 1, 1, stAtlas, stAtlasIdx);
    }

    if ((st.type === 'palace' || st.type === 'gatehouse') && !st.breached && st.ownerSide) {
      const b = stAtlas.getBannerSprite(st.ownerSide, animFrame);
      const bTint = getFaction(sim, st.ownerSide).bannerTint;
      const sp = allocSprite();
      sp.sortY = isoY + 4;
      sp.depth = isoY + h * 1.70 + 6;
      sp.x = isoX - b.w * b.anchorX;
      sp.y = spriteTopY - 1;
      sp.w = b.w;
      sp.h = b.h;
      sp.u0 = b.u0;
      sp.v0 = b.v0;
      sp.u1 = b.u1;
      sp.v1 = b.v1;
      sp.tintR = stFogMul * bTint[0];
      sp.atlasIndex = stAtlasIdx;
      sp.tintG = stFogMul * bTint[1];
      sp.tintB = stFogMul * bTint[2];
      sp.tintA = 1;
      sp.emissive = stFog >= 180 ? 0.2 : 0;
    }

    if (isBuilding) {
      const sx = (isoX - camX) * zoom;
      const sy = (spriteTopY - camY) * zoom - 5 * uiScale;
      const barW = Math.round(20 * uiScale);
      const barH = Math.max(2, Math.round(3 * uiScale));
      rects.push({ x: sx - barW * 0.5 - 1, y: sy - 1, w: barW + 2, h: barH + 2, r: 0.08, g: 0.06, b: 0.05, a: 0.90 });
      rects.push({ x: sx - barW * 0.5, y: sy, w: Math.max(1, barW * buildProg), h: barH, r: 0.98, g: 0.82, b: 0.30, a: 0.98 });
    } else if (st.type !== 'bridge' && (st.hp < st.maxHp || st.breached)) {
      const sx = (isoX - camX) * zoom;
      const sy = (spriteTopY - camY) * zoom - 5 * uiScale;
      const barW = Math.round((st.type === 'palace' ? 28 : st.type === 'gatehouse' ? 24 : 16) * uiScale);
      const barH = Math.max(2, Math.round(3 * uiScale));
      const cooling = Boolean(st.breached && (st.rebuildCooldown ?? 0) > 0);
      rects.push({ x: sx - barW * 0.5 - 1, y: sy - 1, w: barW + 2, h: barH + 2, r: 0.08, g: 0.06, b: 0.05, a: 0.88 });
      if (cooling) {
        const maxCd = Math.max(1, st.rebuildCooldownMax ?? 10);
        const cdRatio = Math.max(0, Math.min(1, (st.rebuildCooldown ?? 0) / maxCd));
        rects.push({ x: sx - barW * 0.5, y: sy, w: Math.max(1, barW * cdRatio), h: barH, r: 0.68, g: 0.62, b: 0.54, a: 0.92 });
      } else {
        const ratio = Math.max(0, Math.min(1, st.hp / st.maxHp));
        if (ratio > 0) {
          const cr = st.isRepairing ? 0.34 : st.repairBlockedByEnemy ? 0.92 : 0.95;
          const cg = st.isRepairing ? 0.88 : st.repairBlockedByEnemy ? 0.24 : 0.72;
          const cb = st.isRepairing ? 0.48 : st.repairBlockedByEnemy ? 0.2 : 0.24;
          rects.push({ x: sx - barW * 0.5, y: sy, w: Math.max(1, barW * ratio), h: barH, r: cr, g: cg, b: cb, a: 0.96 });
        }
      }
    }
  }

  // 2b. Persistent Soldier Blood Stains & Explosion Debris Squares
  if (sim.bloodStains.length > 0) {
    for (let bi = 0; bi < sim.bloodStains.length; bi++) {
      const st = sim.bloodStains[bi];
      if (!st.isDebris && sim.gore === false) continue;
      const bFlatX = (st.wx - st.wy) * 1.12;
      if (bFlatX < camX - 16 || bFlatX > camX + viewWorldW + 16) continue;
      const bFlatY = (st.wx + st.wy) * 0.56;
      if (bFlatY < camY - 24 || bFlatY > camY + viewWorldH + 64) continue;
      const isoY = bFlatY - st.wz * 1.25;
      if (isoY < camY - 16 || isoY > camY + viewWorldH + 16) continue;
      const fogV = skipFogCheck ? 255 : sampleFogAt(sim, st.wx, st.wy);
      if (!skipFogCheck && fogV < 80) continue;
      const fogMul = fogV < 180 ? 0.65 : 1.0;
      const sz = Math.max(0.75, st.size * zoom);
      groundRects.push({
        x: (bFlatX - camX) * zoom - sz * 0.5,
        y: (isoY - camY) * zoom - sz * 0.5,
        w: sz,
        h: sz,
        r: st.r * fogMul,
        g: st.g * fogMul,
        b: st.b * fogMul,
        a: st.a,
        circle: false,
      });
    }
  }

  // 2c. Persistent 2.5D Voxel Rubble Debris around destroyed buildings (rumble_0..19)
  if (sim.rubbleDebris && sim.rubbleDebris.length > 0) {
    const rumbles = atlas.getRumbleSprites();
    for (let ri = 0; ri < sim.rubbleDebris.length; ri++) {
      const rb = sim.rubbleDebris[ri];
      const bFlatX = (rb.wx - rb.wy) * 1.12;
      if (bFlatX < camX - 24 || bFlatX > camX + viewWorldW + 24) continue;
      const bFlatY = (rb.wx + rb.wy) * 0.56;
      if (bFlatY < camY - 32 || bFlatY > camY + viewWorldH + 72) continue;
      const isoY = bFlatY - rb.wz * 1.25;
      if (isoY < camY - 24 || isoY > camY + viewWorldH + 24) continue;
      const fogV = skipFogCheck ? 255 : sampleFogAt(sim, rb.wx, rb.wy);
      if (!skipFogCheck && fogV < 80) continue;
      const fogMul = fogV < 180 ? 0.65 : 1.0;
      if (rumbles.length > 0) {
        const rr = rumbles[rb.variant % rumbles.length];
        const sp = allocSprite();
        sp.atlasIndex = 0;
        sp.sortY = isoY + 1;
        sp.depth = isoY + rb.wz * 1.70 + 1;
        sp.x = bFlatX - rr.w * rr.anchorX;
        sp.y = isoY - rr.h * rr.anchorY;
        sp.w = rr.w;
        sp.h = rr.h;
        sp.u0 = rr.u0;
        sp.v0 = rr.v0;
        sp.u1 = rr.u1;
        sp.v1 = rr.v1;
        sp.tintR = (rb.r ?? 1) * fogMul;
        sp.tintG = (rb.g ?? 1) * fogMul;
        sp.tintB = (rb.b ?? 1) * fogMul;
        sp.tintA = 1;
      } else {
        const sz = Math.max(1.0, 0.95 * zoom);
        groundRects.push({
          x: (bFlatX - camX) * zoom - sz * 0.5,
          y: (isoY - camY) * zoom - sz * 0.5,
          w: sz,
          h: sz,
          r: 0.45 * fogMul,
          g: 0.42 * fogMul,
          b: 0.38 * fogMul,
          a: 0.82,
          circle: false,
        });
      }
    }
  }

  // 3. Living & Fallen Soldiers (4 angles x 4 states) + Siege Machines + Faction Palette Tint
  // Populate banner/first-alive lookup maps in the same pass (avoids an extra full scan below!).
  const soldierById = _frameSoldierById;
  soldierById.clear();
  const firstAliveBySquad = _frameFirstAliveBySquad;
  firstAliveBySquad.clear();
  const emitSoldierOrCorpse = (s: Soldier) => {
    if (s.alive) {
      soldierById.set(s.id, s);
      if (!firstAliveBySquad.has(s.squadId)) firstAliveBySquad.set(s.squadId, s);
    }
    const isSiegeUnit = UNIT_DEFINITIONS[s.unitType].category === 'siege';
    let corpseAlpha = 1;
    if (!s.alive && !sim.keepCorpses) {
      const deadAge = sim.timeAccumulator - s.deathTime;
      const maxCorpseAge = isSiegeUnit ? 24 : 28;
      const fadeStart = maxCorpseAge - 6;
      if (deadAge > maxCorpseAge) return;
      if (deadAge > fadeStart) {
        corpseAlpha = Math.max(0, 1 - (deadAge - fadeStart) / 6);
      }
    }
    const flatIsoX = (s.wx - s.wy) * 1.12;
    if (flatIsoX < camX - 42 || flatIsoX > camX + viewWorldW + 42) return;
    const flatIsoY = (s.wx + s.wy) * 0.56;
    if (flatIsoY < camY - 60 || flatIsoY > camY + viewWorldH + 120) return;
    if (!skipFogCheck && !isLocalViewerTeam(sim, s.side) && sampleFogAt(sim, s.wx, s.wy) < 165) {
      return;
    }
    let terrainH: number;
    if (!s.alive && !s.deathZ && !s.deathVx && !s.deathVy) {
      const sCached = s as Soldier & { _corpseH?: number };
      terrainH = sCached._corpseH ?? (sCached._corpseH = sampleHeightAt(sim.landscape, s.wx, s.wy));
    } else {
      terrainH = sampleHeightAt(sim.landscape, s.wx, s.wy);
    }
    const h = terrainH + (s.alive ? 0 : s.deathZ ?? 0);
    const isoX = flatIsoX;
    const isoY = flatIsoY - h * 1.25;
    if (isoY < camY - 36 || isoY > camY + viewWorldH + 36) {
      return;
    }
    const footIsoY = s.alive || !s.deathZ ? isoY : flatIsoY - terrainH * 1.25;

    const deadAgeSec = sim.timeAccumulator - s.deathTime;
    const sAtlasIdx = resolveSideAtlasIdx(s.side);
    const sAtlas = atlasFromIdx(sAtlasIdx);
    let unitFrame: number;
    if (!s.alive) {
      unitFrame = deadAgeSec < 0.25 ? 0 : Math.min(3, 1 + Math.floor((deadAgeSec - 0.25) * 6));
    } else if (s.animState === 'attack' && s.attackAnimStart !== undefined) {
      const clipN = Math.max(1, sAtlas.getUnitClipFrames(s.unitType, s.side, s.angle, 'attack'));
      const dur = Math.max(0.001, s.attackAnimDur ?? ATTACK_ANIM_BASE_SEC);
      const prog = Math.max(0, Math.min(0.999, (sim.timeAccumulator - s.attackAnimStart) / dur));
      unitFrame = Math.floor(prog * clipN);
    } else {
      unitFrame = animTick + s.animSeed;
    }
    const isSiegeEngine = s.unitType === 'heavy_artillery' || s.unitType === 'direct_artillery';
    const siegeMoving =
      isSiegeEngine && s.animState === 'move' && s.vx * s.vx + s.vy * s.vy > 0.36;
    const r = sAtlas.getUnitSprite(
      s.unitType,
      s.side,
      s.angle,
      s.alive ? (siegeMoving ? 'move' : s.animState) : 'death',
      unitFrame,
    );
    if (ANIM_DEBUG && s.id === animDebugId) {
      const animUsed = siegeMoving ? 'move(OVERRIDE siege)' : s.animState;
      const spriteSig = `${r.u0.toFixed(4)},${r.v0.toFixed(4)},${r.w}x${r.h}`;
      const prevRender = animDebugLastState.get(-s.id);
      const prevKey = animDebugLastState.get(-s.id - 100000) ?? '';
      if (prevRender !== animUsed || prevKey !== spriteSig) {
        animDebugLastState.set(-s.id, animUsed);
        animDebugLastState.set(-s.id - 100000, spriteSig);
        console.log(
          `[anim-debug] render id=${s.id} anim=${animUsed} frame=${unitFrame} rect=${spriteSig} angle=${s.angle} wx=${s.wx.toFixed(1)} wy=${s.wy.toFixed(1)}`,
        );
      }
    }

    const fTint = getFaction(sim, s.side).soldTint;
    const deadMul = 1;
    const drawH = r.h;
    const jAmp = !sim.paused && s.alive && s.hitShake && s.hitShake > 0 ? Math.min(0.9, (s.hitShakeMag ?? 0.4) * Math.min(1, s.hitShake / 0.12)) : 0;
    const jx = jAmp > 0 ? (detRandom() - 0.5) * 2 * jAmp : 0;
    const jy = jAmp > 0 ? (detRandom() - 0.5) * 2 * jAmp : 0;
    let spawnFade = 1;
    if (s.alive && s.buildingExit) {
      const bEx = s.buildingExit;
      const outsideAabb =
        Math.abs(s.wx - bEx.cx) > bEx.hx + 1.5 || Math.abs(s.wy - bEx.cy) > bEx.hy + 1.5;
      if (outsideAabb) {
        spawnFade = 1;
      } else {
        const remain = Math.hypot(bEx.doorX - s.wx, bEx.doorY - s.wy);
        const progress = 1 - Math.min(1, remain / Math.max(1, bEx.totalDist));
        spawnFade = Math.max(0.16, Math.min(0.96, 0.16 + progress * 0.92));
      }
    }
    const sp = allocSprite();
    sp.sortY = s.alive ? isoY : isoY - 1000;
    sp.depth = isoY + h * 1.70 + (s.alive ? 0 : -0.3);
    sp.x = isoX + jx - r.w * r.anchorX;
    sp.y = isoY + jy - drawH * r.anchorY;
    sp.w = r.w;
    sp.h = drawH;
    sp.u0 = r.u0;
    sp.v0 = r.v0;
    sp.u1 = r.u1;
    sp.v1 = r.v1;
    sp.tintR = fTint[0] * deadMul;
    sp.tintG = fTint[1] * deadMul;
    sp.tintB = fTint[2] * deadMul;
    sp.tintA = corpseAlpha * spawnFade;
    sp.emissive = 0;
    sp.xray = s.alive;
    sp.footX = isoX;
    sp.footY = footIsoY;
    sp.receiveShadowLight = true;
    sp.atlasIndex = sAtlasIdx;
    if (atlasHasSepFromIdx(sAtlasIdx)) {
      const uBase = `unit_${normalizeUnitTypeId(s.unitType)}_${s.angle}`;
      const brKey = `${uBase}_breached`;
      const shKey = !s.alive && sAtlas.getGroundShadowSprite(brKey) ? brKey : uBase;
      pushShadow(shKey, isoX, isoY, (s.alive ? 1 : corpseAlpha) * spawnFade, 1, sAtlas, sAtlasIdx);
    }
  };
  for (let i = 0; i < sim.soldiers.length; i++) {
    emitSoldierOrCorpse(sim.soldiers[i]);
  }
  if (sim.corpses) {
    for (let i = 0; i < sim.corpses.length; i++) {
      emitSoldierOrCorpse(sim.corpses[i]);
    }
  }

  // 3b. Living Ambient City Citizens, Bazaar Shoppers & Rice Farmers
  for (let i = 0; i < sim.ambientCitizens.length; i++) {
    const c = sim.ambientCitizens[i];
    const flatIsoX = (c.wx - c.wy) * 1.12;
    if (flatIsoX < camX - 36 || flatIsoX > camX + viewWorldW + 36) continue;
    const flatIsoY = (c.wx + c.wy) * 0.56;
    if (flatIsoY < camY - 50 || flatIsoY > camY + viewWorldH + 100) continue;
    const h = sampleHeightAt(sim.landscape, c.wx, c.wy);
    const isoX = flatIsoX;
    const isoY = flatIsoY - h * 1.25;
    if (isoY < camY - 30 || isoY > camY + viewWorldH + 30) {
      continue;
    }
    const cAtlasIdx = resolveSideAtlasIdx(c.side);
    const cAtlas = atlasFromIdx(cAtlasIdx);
    const frame = c.isMoving ? animTick + c.animSeed : 0;
    const scatterFrame = scatterTick + c.animSeed;
    const r =
      (c.customScatterId
        ? cAtlas.getScatterSprite(`${c.customScatterId}_${c.angle}_${scatterFrame}`) ??
          cAtlas.getScatterSprite(c.customScatterId)
        : null) ??
      cAtlas.getUnitSprite(c.visualType, c.side, c.angle, c.isMoving ? 'move' : 'rest', frame);
    const scale = c.customScatterId ? 1.0 : 0.88;
    const cw = r.w * scale;
    const ch = r.h * scale;
    const hoverY = c.role === 'drone' ? Math.sin(sim.timeAccumulator * 12 + c.animSeed) * 1.5 - 3 : 0;
    const cFog = skipFogCheck ? 255 : sampleFogAt(sim, c.wx, c.wy);
    const cFogMul = cFog < 80 ? 0.24 : cFog < 180 ? 0.72 : 1.0;
    const sp = allocSprite();
    sp.sortY = isoY;
    sp.depth = isoY + h * 1.70;
    sp.x = isoX - cw * r.anchorX;
    sp.y = isoY - ch * r.anchorY + hoverY;
    sp.atlasIndex = cAtlasIdx;
    sp.w = cw;
    sp.h = ch;
    sp.u0 = r.u0;
    sp.v0 = r.v0;
    sp.u1 = r.u1;
    sp.v1 = r.v1;
    sp.tintR = c.tintR * cFogMul;
    sp.tintG = c.tintG * cFogMul;
    sp.tintB = c.tintB * cFogMul;
    sp.tintA = 1;
    sp.emissive = 0;
    if (useSepShadows) {
      const shKey = c.customScatterId
        ? `scatter_${c.customScatterId}`
        : `unit_${normalizeUnitTypeId(c.visualType)}_${c.angle}`;
      pushShadow(shKey, isoX, isoY + hoverY, 1, scale);
    }
  }

  // 4. Regimental Banners carried directly by living Standard-Bearer soldiers
  // (soldierById & firstAliveBySquad already populated during step 3!)
  // 4a. Clean Static Thin Trajectory Lines for Moving Squads (toggleable ON/OFF)
  if (showTrajectories) {
    const towns = _frameTownsScratch;
    towns.length = 0;
    for (let fi = 0; fi < sim.factions.length; fi++) towns.push(sim.factions[fi].town);
    for (const sq of sim.squads) {
      let bearer = sq.bannerSoldierId >= 0 ? soldierById.get(sq.bannerSoldierId) : undefined;
      if (!bearer) {
        bearer = firstAliveBySquad.get(sq.id);
        if (bearer) sq.bannerSoldierId = bearer.id;
      }
      if (!bearer) continue;
      if (!isLocalViewerTeam(sim, sq.side) && sampleFogAt(sim, bearer.wx, bearer.wy) < 165) continue;

      const isPlayer = sq.side === 'attacker';
      if (!isPlayer) continue;
      if (sq.isScoutSquad && sq.role === 'defend' && sq.stance === 'hold') continue;
      const distToTarget = Math.hypot(sq.targetX - bearer.wx, sq.targetY - bearer.wy);
      const minMoveDist = isPlayer ? 16 : 26;
      if (distToTarget <= minMoveDist) continue;

      const def = UNIT_DEFINITIONS[sq.unitType];
      const waypoints: { wx: number; wy: number }[] = [{ wx: bearer.wx, wy: bearer.wy }];
      const firstLegBlocked =
        !hasClearNavLine(
          sim.navGrid,
          sq.side,
          bearer.wx,
          bearer.wy,
          sq.waypoints?.[0]?.x ?? sq.targetX,
          sq.waypoints?.[0]?.y ?? sq.targetY,
          true,
          2.5,
        );
      if (firstLegBlocked) {
        const sqAny = sq as Squad & {
          _previewPath?: { x: number; y: number }[];
          _previewTick?: number;
          _previewNavVer?: number;
          _previewTx?: number;
          _previewTy?: number;
        };
        const stale =
          !sqAny._previewPath ||
          sqAny._previewNavVer !== sim.navVersion ||
          Math.abs((sqAny._previewTx ?? 0) - sq.targetX) > 12 ||
          Math.abs((sqAny._previewTy ?? 0) - sq.targetY) > 12 ||
          sim.tick - (sqAny._previewTick ?? -999) >= 12;
        if (stale) {
          sqAny._previewPath = findGateFirstNavPath(sim, sq.side, bearer.wx, bearer.wy, sq.targetX, sq.targetY);
          sqAny._previewTick = sim.tick;
          sqAny._previewNavVer = sim.navVersion;
          sqAny._previewTx = sq.targetX;
          sqAny._previewTy = sq.targetY;
        }
        const bearerPath = sqAny._previewPath!;
        for (let bi = 0; bi < bearerPath.length; bi++) {
          waypoints.push({ wx: bearerPath[bi].x, wy: bearerPath[bi].y });
        }
      } else if (sq.waypoints && sq.waypoints.length > 0) {
        for (let wi = 0; wi < sq.waypoints.length; wi++) {
          waypoints.push({ wx: sq.waypoints[wi].x, wy: sq.waypoints[wi].y });
        }
      } else {
        if (def.category !== 'siege') {
          const steer = getBreachOrGateSteer(
            sim.structures,
            towns,
            bearer.wx,
            bearer.wy,
            sq.targetX,
            sq.targetY,
            sq.side,
            sim.obstacleGrid.teamBySide,
          );
          const dSteerToEnd = Math.hypot(steer.tx - sq.targetX, steer.ty - sq.targetY);
          const dSteerFromStart = Math.hypot(steer.tx - bearer.wx, steer.ty - bearer.wy);
          if (dSteerToEnd > 14 && dSteerFromStart > 14) {
            waypoints.push({ wx: steer.tx, wy: steer.ty });
          }
        }
        waypoints.push({ wx: sq.targetX, wy: sq.targetY });
      }

      const screenPts = waypoints.map((pt) => {
        const ph = sampleHeightAt(sim.landscape, pt.wx, pt.wy);
        const pIso = worldToIso25D(pt.wx, pt.wy, ph);
        return { x: (pIso.x - camX) * zoom, y: (pIso.y - camY) * zoom };
      });

      let r = 0.98;
      let g = 0.99;
      let b = 1.0;
      let a = 0.65;
      if (isPlayer) {
        if (sq.stance === 'attack') {
          r = 0.22;
          g = 0.98;
          b = 0.88;
          a = sq.selected ? 0.92 : 0.62;
        } else if (sq.stance === 'retreat') {
          r = 0.45;
          g = 0.86;
          b = 1.0;
          a = sq.selected ? 0.90 : 0.58;
        } else {
          r = 0.98;
          g = 0.99;
          b = 1.0;
          a = sq.selected ? 0.92 : 0.58;
        }
      } else {
        r = 1.0;
        g = 0.26;
        b = 0.34;
        a = 0.52;
      }

      const shadowAlpha = Math.min(0.55, a * 0.6);
      let lastUx = 0;
      let lastUy = 0;
      let hasDir = false;

      for (let segIdx = 0; segIdx < screenPts.length - 1; segIdx++) {
        const p0 = screenPts[segIdx];
        const p1 = screenPts[segIdx + 1];
        const dx = p1.x - p0.x;
        const dy = p1.y - p0.y;
        const segLen = Math.hypot(dx, dy);
        if (segLen < 6) continue;

        lastUx = dx / segLen;
        lastUy = dy / segLen;
        hasDir = true;

        // Clean thin color line (no dark shadow line underneath)
        lines.push({
          x0: p0.x,
          y0: p0.y,
          x1: p1.x,
          y1: p1.y,
          r,
          g,
          b,
          a,
        });
      }

      // Clean minimal 2-stroke V arrowhead at destination
      if (hasDir) {
        const endPt = screenPts[screenPts.length - 1];
        const perpX = -lastUy;
        const perpY = lastUx;
        const headLen = sq.selected ? 6.5 : 5.0;
        const headSpread = sq.selected ? 3.6 : 2.8;
        const tipAlpha = Math.min(0.98, a + 0.12);

        const lx = endPt.x - lastUx * headLen + perpX * headSpread;
        const ly = endPt.y - lastUy * headLen + perpY * headSpread;
        const rx = endPt.x - lastUx * headLen - perpX * headSpread;
        const ry = endPt.y - lastUy * headLen - perpY * headSpread;

        lines.push({ x0: endPt.x, y0: endPt.y, x1: lx, y1: ly, r, g, b, a: tipAlpha });
        lines.push({ x0: endPt.x, y0: endPt.y, x1: rx, y1: ry, r, g, b, a: tipAlpha });
      }


    }
  }


  // Per-soldier direction arrows:
  // - In normal battle (`showTrajectories`): shown for the SELECTED player squad.
  // - In Balance Lab (`sim.sandboxMode`): ALWAYS shown for all living soldiers on BOTH sides.
  if (showTrajectories || sim.sandboxMode) {
    const arrowSquads = _frameArrowSquadsScratch;
    arrowSquads.clear();
    for (const sq of sim.squads) {
      if (!sim.sandboxMode && (!sq.selected || sq.side !== 'attacker')) continue;
      let r = 0.98;
      let g = 0.99;
      let b = 1.0;
      if (sim.sandboxMode) {
        if (sq.side === 'attacker') {
          if (sq.stance === 'attack') {
            r = 0.96; g = 0.34; b = 0.22;
          } else {
            r = 0.85; g = 0.20; b = 0.16;
          }
        } else if (sq.stance === 'attack') {
          r = 0.22; g = 0.60; b = 1.0;
        } else {
          r = 0.15; g = 0.42; b = 0.94;
        }
      } else if (sq.stance === 'attack') {
        r = 0.22; g = 0.98; b = 0.88;
      } else if (sq.stance === 'retreat') {
        r = 0.45; g = 0.86; b = 1.0;
      }
      arrowSquads.set(sq.id, { sq, r, g, b });
    }
    if (arrowSquads.size > 0) {
      // Satu panah arah per GRUP (r3k 1 Jan): dulu satu panah per prajurit
      // (ratusan garis kecil menumpuk di peta), sekarang satu panah besar
      // per skuad dari pusat grup. Arahnya mengikuti pembawa panji grup itu
      // kalau bergerak, kalau diam mengikuti targetnya, kalau sudah di
      // target mengikuti heading-nya. Berlaku juga untuk panah skuad
      // terpilih di game utama (bukan hanya Sandbox) — laporkan kalau mau
      // game utama tetap per-prajurit.
      const ARROW_LEN = 20; // world unit — panah grup, jauh lebih besar dari panah prajurit (3,2)
      for (const { sq, r, g, b } of arrowSquads.values()) {
        if (lines.length >= 1020) break;
        let flag = sq.bannerSoldierId >= 0 ? soldierById.get(sq.bannerSoldierId) : undefined;
        if (!flag) {
          flag = firstAliveBySquad.get(sq.id);
          if (flag) sq.bannerSoldierId = flag.id;
        }
        if (!flag) continue;
        if (!isLocalViewerTeam(sim, sq.side) && sampleFogAt(sim, flag.wx, flag.wy) < 165) continue;
        const cx = sq.centerX, cy = sq.centerY;
        const cFlatX = (cx - cy) * 1.12;
        if (cFlatX < camX - 24 || cFlatX > camX + viewWorldW + 24) continue;
        const cFlatY = (cx + cy) * 0.56;
        if (cFlatY < camY - 32 || cFlatY > camY + viewWorldH + 96) continue;
        const sp = Math.hypot(flag.vx, flag.vy);
        let ux = 0, uy = 0;
        if (sp > 0.5) {
          ux = flag.vx / sp; uy = flag.vy / sp;
        } else {
          const tx = sq.targetX - cx, ty = sq.targetY - cy;
          const td = Math.hypot(tx, ty);
          if (td > 16) { ux = tx / td; uy = ty / td; }
          else { const hd = flag.heading ?? 0; ux = Math.cos(hd); uy = Math.sin(hd); }
        }
        const sH = sampleHeightAt(sim.landscape, cx, cy);
        const sIsoX = cFlatX;
        const sIsoY = cFlatY - sH * 1.25;
        if (sIsoY < camY - 24 || sIsoY > camY + viewWorldH + 24) continue;
        const exW = cx + ux * ARROW_LEN;
        const eyW = cy + uy * ARROW_LEN;
        const eIsoX = (exW - eyW) * 1.12;
        const eIsoY = (exW + eyW) * 0.56 - sH * 1.25;
        const ax0 = (sIsoX - camX) * zoom;
        const ay0 = (sIsoY - camY) * zoom;
        const ax1 = (eIsoX - camX) * zoom;
        const ay1 = (eIsoY - camY) * zoom;
        const alen = Math.hypot(ax1 - ax0, ay1 - ay0);
        if (alen < 0.8) continue;
        const auX = (ax1 - ax0) / alen;
        const auY = (ay1 - ay0) / alen;
        const apX = -auY;
        const apY = auX;
        const headLen = Math.max(1.6, alen * 0.34);
        const headSpread = Math.max(1.0, alen * 0.21);
        if (!sim.sandboxMode) {
          lines.push({ x0: ax0, y0: ay0 + 1, x1: ax1, y1: ay1 + 1, r: 0.05, g: 0.06, b: 0.09, a: 0.4 });
          lines.push({ x0: ax1, y0: ay1 + 1, x1: ax1 - auX * headLen + apX * headSpread, y1: ay1 - auY * headLen + apY * headSpread, r: 0.05, g: 0.06, b: 0.09, a: 0.4 });
          lines.push({ x0: ax1, y0: ay1 + 1, x1: ax1 - auX * headLen - apX * headSpread, y1: ay1 - auY * headLen - apY * headSpread, r: 0.05, g: 0.06, b: 0.09, a: 0.4 });
        }
        lines.push({ x0: ax0, y0: ay0, x1: ax1, y1: ay1, r, g, b, a: 0.85 });
        lines.push({ x0: ax1, y0: ay1, x1: ax1 - auX * headLen + apX * headSpread, y1: ay1 - auY * headLen + apY * headSpread, r, g, b, a: 0.85 });
        lines.push({ x0: ax1, y0: ay1, x1: ax1 - auX * headLen - apX * headSpread, y1: ay1 - auY * headLen - apY * headSpread, r, g, b, a: 0.85 });
      }
    }
  }

  const bannerFrame = Math.floor(sim.timeAccumulator * 18) % 4;
  for (const sq of sim.squads) {
    let bearer = sq.bannerSoldierId >= 0 ? soldierById.get(sq.bannerSoldierId) : undefined;
    if (!bearer) {
      bearer = firstAliveBySquad.get(sq.id);
      if (bearer) sq.bannerSoldierId = bearer.id;
    }
    if (!bearer) continue;
    const flatIsoX = (bearer.wx - bearer.wy) * 1.12;
    if (flatIsoX < camX - 40 || flatIsoX > camX + viewWorldW + 40) continue;
    const flatIsoY = (bearer.wx + bearer.wy) * 0.56;
    if (flatIsoY < camY - 60 || flatIsoY > camY + viewWorldH + 120) continue;
    if (!skipFogCheck && !isLocalViewerTeam(sim, sq.side) && sampleFogAt(sim, bearer.wx, bearer.wy) < 165) continue;

    const h = sampleHeightAt(sim.landscape, bearer.wx, bearer.wy);
    const isoX = flatIsoX;
    const isoY = flatIsoY - h * 1.25;
    if (isoY < camY - 40 || isoY > camY + viewWorldH + 40) continue;
    const bAtlasIdx = resolveSideAtlasIdx(sq.side);
    const bAtlas = atlasFromIdx(bAtlasIdx);
    const b = bAtlas.getBannerSprite(sq.side, bannerFrame);
    const bTint = getFaction(sim, sq.side).bannerTint;
    const sp = allocSprite();
    sp.sortY = isoY + 1;
    sp.depth = isoY + h * 1.70 + 3;
    sp.x = isoX - b.w * b.anchorX + 1.5;
    sp.y = isoY - b.h * b.anchorY - 3;
    sp.w = b.w;
    sp.h = b.h;
    sp.u0 = b.u0;
    sp.v0 = b.v0;
    sp.u1 = b.u1;
    sp.v1 = b.v1;
    sp.tintR = bTint[0];
    sp.tintG = bTint[1];
    sp.tintB = bTint[2];
    sp.tintA = 1;
    sp.emissive = 0.1;
    sp.atlasIndex = bAtlasIdx;

    if (sq.selected) {
      const sx = (isoX - camX) * zoom;
      const sy = (isoY - b.h * b.anchorY - camY) * zoom - 11 * uiScale;
      const bw = Math.round(16 * uiScale);
      const bh = Math.max(3, Math.round(3 * uiScale));
      rects.push({ x: sx - bw * 0.5 - 1, y: sy - 1, w: bw + 2, h: bh + 2, r: 0.08, g: 0.06, b: 0.04, a: 0.92 });
      rects.push({ x: sx - bw * 0.5, y: sy, w: bw, h: bh, r: 1.0, g: 0.84, b: 0.25, a: 1.0 });
    }
    if (sq.side === 'attacker' && (sq.aiMode === 'retreat_recover' || sq.aiMode === 'defend_base' || sq.manualHold)) {
      const sx = (isoX - camX) * zoom;
      const sy = (isoY - b.h * b.anchorY - camY) * zoom - 6 * uiScale;
      const isRetreat = sq.aiMode === 'retreat_recover';
      const isManual = Boolean(sq.manualHold);
      const sw = Math.round(10 * uiScale);
      const sh = Math.max(2, Math.round(2 * uiScale));
      rects.push({ x: sx - sw * 0.5 - 1, y: sy - 1, w: sw + 2, h: sh + 2, r: 0.08, g: 0.06, b: 0.05, a: 0.8 });
      rects.push({
        x: sx - sw * 0.5,
        y: sy,
        w: sw,
        h: sh,
        r: isManual ? 0.96 : isRetreat ? 0.38 : 0.32,
        g: isManual ? 0.74 : isRetreat ? 0.80 : 0.86,
        b: isManual ? 0.24 : isRetreat ? 0.98 : 0.52,
        a: 0.95,
      });
    }
  }

  // 4b. Persistent Fallen Squad Banners lying on the ground after squad wipeout
  if (sim.fallenBanners.length > 0) {
    for (let fi = 0; fi < sim.fallenBanners.length; fi++) {
      const fb = sim.fallenBanners[fi];
      const flatIsoX = (fb.wx - fb.wy) * 1.12;
      if (flatIsoX < camX - 40 || flatIsoX > camX + viewWorldW + 40) continue;
      const flatIsoY = (fb.wx + fb.wy) * 0.56;
      if (flatIsoY < camY - 60 || flatIsoY > camY + viewWorldH + 120) continue;
      const fogV = skipFogCheck ? 255 : sampleFogAt(sim, fb.wx, fb.wy);
      if (!skipFogCheck && !isLocalViewerTeam(sim, fb.side) && fogV < 80) continue;
      const isoX = flatIsoX;
      const isoY = flatIsoY - fb.wz * 1.25;
      if (isoY < camY - 40 || isoY > camY + viewWorldH + 40) continue;
      const bAtlasIdx = fb.atlasIndex > 0 && extraAtlases && extraAtlases[fb.atlasIndex - 1]
        ? fb.atlasIndex
        : resolveSideAtlasIdx(fb.side);
      const bAtlas = atlasFromIdx(bAtlasIdx);
      const b = bAtlas.getBannerSprite(fb.side, 0);
      const bTint = getFaction(sim, fb.side).bannerTint;
      const simAge = Math.max(0, sim.timeAccumulator - fb.fallTime);
      const matchFrozen = sim.winner !== null || (sim.sandboxMode && sim.sandboxStopped === true);
      const wallAge = !sim.paused && fb.fallWallMs !== undefined
        ? Math.max(0, (Date.now() - fb.fallWallMs) * 0.001)
        : 0;
      const effectiveAge = matchFrozen
        ? Math.max(simAge, sim.paused ? 0.32 : Math.max(0.08, wallAge))
        : simAge;
      const fallT = Math.min(1, effectiveAge / 0.32);
      const easeFall = 0.25 + 0.75 * (1 - (1 - fallT) * (1 - fallT));
      const rot = fb.fallAngle * easeFall;
      const fFog = !skipFogCheck && fogV < 180 ? 0.65 : 1.0;
      const groundShade = 0.82 * fFog;
      const gsz = Math.max(2, Math.round(2.6 * zoom));
      groundRects.push({
        x: (isoX - camX) * zoom - gsz * 0.6,
        y: (isoY - camY) * zoom - gsz * 0.35,
        w: gsz * 1.4,
        h: gsz * 0.8,
        r: 0.05,
        g: 0.04,
        b: 0.03,
        a: 0.42 * fFog,
        circle: false,
      });
      const sp = allocSprite();
      sp.sortY = isoY - 1020;
      sp.depth = isoY + fb.wz * 1.70 - 0.32;
      sp.x = isoX - b.w * b.anchorX + 1.5;
      sp.y = isoY - b.h * b.anchorY - 1.5;
      sp.w = b.w;
      sp.h = b.h * 0.88;
      sp.u0 = b.u0;
      sp.v0 = b.v0;
      sp.u1 = b.u1;
      sp.v1 = b.v1;
      sp.tintR = bTint[0] * groundShade;
      sp.tintG = bTint[1] * groundShade;
      sp.tintB = bTint[2] * groundShade;
      sp.tintA = 1;
      sp.emissive = 0;
      sp.floor = true;
      sp.rot = rot;
      sp.atlasIndex = bAtlasIdx;
    }
  }

  // 4c. Player Rally Point Flag (Gold/Cyan Beacon Ring + Flagpole + Waving Banner)
  // Hidden in Balance Lab: each squad gets its own rally marker below instead.
  if (!sim.sandboxMode) {
    const viewerRp =
      !sim.localViewerSide || sim.localViewerSide === 'attacker'
        ? sim.playerRallyPoint
        : getFaction(sim, sim.localViewerSide).rallyPoint;
    const rx = viewerRp.x;
    const ry = viewerRp.y;
    const rh = sampleHeightAt(sim.landscape, rx, ry);
    const rIso = worldToIso25D(rx, ry, rh);
    const sx = (rIso.x - camX) * zoom;
    const sy = (rIso.y - camY) * zoom;
    const pulse = 0.78 + 0.22 * Math.sin(sim.timeAccumulator * 4.2);

    // Isometric diamond ring on ground
    const ringR = 14;
    const pN = worldToIso25D(rx, ry - ringR, sampleHeightAt(sim.landscape, rx, ry - ringR));
    const pE = worldToIso25D(rx + ringR, ry, sampleHeightAt(sim.landscape, rx + ringR, ry));
    const pS = worldToIso25D(rx, ry + ringR, sampleHeightAt(sim.landscape, rx, ry + ringR));
    const pW = worldToIso25D(rx - ringR, ry, sampleHeightAt(sim.landscape, rx - ringR, ry));
    const pts = [pN, pE, pS, pW].map((pt) => ({ x: (pt.x - camX) * zoom, y: (pt.y - camY) * zoom }));
    for (let k = 0; k < 4; k++) {
      const a = pts[k];
      const b = pts[(k + 1) % 4];
      lines.push({ x0: a.x, y0: a.y, x1: b.x, y1: b.y, r: 0.98, g: 0.82, b: 0.24, a: 0.9 * pulse });
    }

    // Crisp Flagpole + Waving Gold-Crimson Rally Banner
    const poleH = Math.round(22 * uiScale);
    lines.push({ x0: sx, y0: sy, x1: sx, y1: sy - poleH, r: 0.95, g: 0.86, b: 0.55, a: 0.98 });
    const flagW = Math.round(12 * uiScale);
    const flagH = Math.round(7 * uiScale);
    const wave = Math.sin(sim.timeAccumulator * 18) * 1.5 * uiScale;
    rects.push({
      x: sx,
      y: sy - poleH,
      w: flagW,
      h: flagH,
      r: 0.96,
      g: 0.68,
      b: 0.16,
      a: 0.96,
    });
    rects.push({
      x: sx + flagW * 0.45,
      y: sy - poleH + Math.round(wave * 0.4),
      w: Math.max(2, Math.round(flagW * 0.55)),
      h: Math.max(2, Math.round(flagH * 0.65)),
      r: 0.85,
      g: 0.24,
      b: 0.18,
      a: 0.96,
    });
  } else {
    // Balance Lab faction rally flags — ONE per faction (red '<' left, blue '>' right),
    // visible from the moment the lab opens, gone once the battle starts (Serang).
    if (!sim.sandboxStarted) {
      for (const side of ['attacker', 'defender'] as const) {
        const rp = balanceLabRallyPoint(side, sim.landscape.worldSize);
        const rx = rp.x;
        const ry = rp.y;
        const rh = sampleHeightAt(sim.landscape, rx, ry);
        const rIso = worldToIso25D(rx, ry, rh);
        const sx = (rIso.x - camX) * zoom;
        const sy = (rIso.y - camY) * zoom;
        const isLeft = side === 'attacker';
        const cr = isLeft ? 0.95 : 0.16;
        const cg = isLeft ? 0.42 : 0.5;
        const cb = isLeft ? 0.24 : 0.98;
        const pulse = 0.78 + 0.22 * Math.sin(sim.timeAccumulator * 4 + (isLeft ? 0 : 2.5));
        const ringR = 34;
        const pN = worldToIso25D(rx, ry - ringR, sampleHeightAt(sim.landscape, rx, ry - ringR));
        const pE = worldToIso25D(rx + ringR, ry, sampleHeightAt(sim.landscape, rx + ringR, ry));
        const pS = worldToIso25D(rx, ry + ringR, sampleHeightAt(sim.landscape, rx, ry + ringR));
        const pW = worldToIso25D(rx - ringR, ry, sampleHeightAt(sim.landscape, rx - ringR, ry));
        const pts = [pN, pE, pS, pW].map((pt) => ({ x: (pt.x - camX) * zoom, y: (pt.y - camY) * zoom }));
        for (let k = 0; k < 4; k++) {
          const a = pts[k];
          const b = pts[(k + 1) % 4];
          // Double-stroke each edge so the ring stays crisp at half-res rendering.
          lines.push({ x0: a.x, y0: a.y, x1: b.x, y1: b.y, r: cr, g: cg, b: cb, a: pulse });
          lines.push({ x0: a.x, y0: a.y + 1.5, x1: b.x, y1: b.y + 1.5, r: cr, g: cg, b: cb, a: pulse * 0.7 });
        }
        // Flagpole + waving pennant above the ring
        const poleH = Math.round(22 * uiScale);
        lines.push({ x0: sx, y0: sy, x1: sx, y1: sy - poleH, r: 0.25, g: 0.22, b: 0.18, a: 0.9 });
        rects.push({
          x: sx + 1,
          y: sy - poleH,
          w: Math.round(11 * uiScale),
          h: Math.round(6 * uiScale),
          r: cr,
          g: cg,
          b: cb,
          a: 0.96,
        });
      }
    }
  }

  // 5. Projectiles & Particles (true 3D linear/parabolic height interpolation so lasers/arrows never bend over terrain!)
  const projScale = Math.max(1, Math.sqrt(zoom));
  for (let pi = 0; pi < sim.projectiles.length; pi++) {
    const p = sim.projectiles[pi];
    const pFlatX = (p.wx - p.wy) * 1.12;
    if (pFlatX < camX - 70 || pFlatX > camX + viewWorldW + 70) continue;
    const pFlatY = (p.wx + p.wy) * 0.56;
    if (pFlatY < camY - 120 || pFlatY > camY + viewWorldH + 180) continue;
    if (!skipFogCheck && !isLocalViewerTeam(sim, p.side) && sampleFogAt(sim, p.wx, p.wy) < 165) continue;
    const startH = sampleHeightAt(sim.landscape, p.startX, p.startY) + 5;
    const targetH = sampleHeightAt(sim.landscape, p.targetX, p.targetY) + 3;
    const baseZ = startH + (targetH - startH) * p.progress;
    const arcZ = Math.sin(p.progress * Math.PI) * p.arcHeight;
    const isoX = pFlatX;
    const isoY = pFlatY - (baseZ + arcZ) * 1.25;
    const sx = (isoX - camX) * zoom;
    const sy = (isoY - camY) * zoom;
    const pCol = p.color;
    const r = pCol ? pCol[0] : 0.94;
    const g = pCol ? pCol[1] : 0.89;
    const b = pCol ? pCol[2] : 0.78;
    const a = pCol ? pCol[3] : 0.95;
    const mode = p.blendMode ?? 'normal';
    const shape = p.shape ?? (p.length > 0 ? 'line' : 'box');
    if (shape === 'line') {
      const lenWorld = Math.max(3, p.length || 6);
      const totalDist = Math.max(1, Math.hypot(p.targetX - p.startX, p.targetY - p.startY));
      const streakFrac = Math.min(0.28, lenWorld / totalDist);
      const tailProg = Math.max(0, p.progress - streakFrac);
      const SEG = 4;
      let prevX = 0;
      let prevY = 0;
      let hasPrev = false;
      for (let segI = 0; segI <= SEG; segI++) {
        const segProg = tailProg + (p.progress - tailProg) * (segI / SEG);
        const cx = p.startX + (p.targetX - p.startX) * segProg;
        const cy = p.startY + (p.targetY - p.startY) * segProg;
        const cBaseZ = startH + (targetH - startH) * segProg;
        const cArcZ = Math.sin(segProg * Math.PI) * p.arcHeight;
        const cIsoX = (cx - cy) * 1.12;
        const cIsoY = (cx + cy) * 0.56 - (cBaseZ + cArcZ) * 1.25;
        const csx = (cIsoX - camX) * zoom;
        const csy = (cIsoY - camY) * zoom;
        if (hasPrev) {
          if (mode === 'additive') {
            projLines.push({ x0: prevX, y0: prevY, x1: csx, y1: csy, r, g, b, a: a * 0.45, blendMode: 'additive' });
            if (segI >= SEG - 1) {
              projLines.push({
                x0: prevX + (csx - prevX) * 0.4,
                y0: prevY + (csy - prevY) * 0.4,
                x1: csx,
                y1: csy,
                r: Math.min(1, r + 0.45),
                g: Math.min(1, g + 0.45),
                b: Math.min(1, b + 0.45),
                a: Math.min(1, a * 0.85),
                blendMode: 'additive',
              });
            }
          } else {
            projLines.push({ x0: prevX, y0: prevY, x1: csx, y1: csy, r, g, b, a, blendMode: mode });
          }
        }
        prevX = csx;
        prevY = csy;
        hasPrev = true;
      }
    } else {
      const isBall = shape === 'ball';
      const sz = Math.max(2, Math.round((p.size ?? Math.max(3, Math.min(8, p.length || 4))) * projScale));
      rects.push({ x: sx - sz * 0.5, y: sy - sz * 0.5, w: sz, h: sz, r, g, b, a, isProj: true, blendMode: mode, circle: isBall });
      if (mode === 'additive') {
        const core = Math.max(2, Math.round(sz * 0.45));
        rects.push({ x: sx - core * 0.5, y: sy - core * 0.5, w: core, h: core, r: 1, g: 1, b: 1, a: 1, isProj: true, blendMode: 'additive', circle: isBall });
      }
    }
  }

  const rumbleSprites = atlas.getRumbleSprites();
  for (let pi = 0; pi < sim.particles.length; pi++) {
    const pt = sim.particles[pi];
    const ptFlatX = (pt.wx - pt.wy) * 1.12;
    if (ptFlatX < camX - 40 || ptFlatX > camX + viewWorldW + 40) continue;
    const ptFlatY = (pt.wx + pt.wy) * 0.56;
    if (ptFlatY < camY - 60 || ptFlatY > camY + viewWorldH + 160) continue;
    const h = sampleHeightAt(sim.landscape, pt.wx, pt.wy);
    const isoX = ptFlatX;
    const isoY = ptFlatY - (h + pt.wz) * 1.25;
    if (isoY < camY - 40 || isoY > camY + viewWorldH + 40) continue;
    const lifeRatio = Math.max(0, Math.min(1, pt.life / pt.maxLife));
    const fadeAlpha = lifeRatio * pt.a;
    const ptFog = skipFogCheck ? 255 : sampleFogAt(sim, pt.wx, pt.wy);
    const ptFogMul = ptFog < 80 ? 0.24 : ptFog < 180 ? 0.72 : 1.0;
    if (pt.spriteKind) {
      const swirlR = pt.swirlSpeed ? (1 - lifeRatio) * 3.5 * Math.min(1.8, pt.size) : 0;
      const swX = swirlR ? Math.cos(pt.swirlPhase ?? 0) * swirlR : 0;
      const swY = swirlR ? Math.sin(pt.swirlPhase ?? 0) * swirlR * 0.5 : 0;
      const px = (isoX + swX - camX) * zoom;
      const py = (isoY + swY - camY) * zoom;
      const fadeIn = Math.min(1, (1 - lifeRatio) * 5.0 + 0.25);
      if (pt.spriteKind === 'fire') {
        const sizeScale = pt.shrinkFade ? (0.35 + 0.65 * lifeRatio) : (0.65 + 0.40 * Math.sin(lifeRatio * Math.PI));
        const rad = Math.max(2.0, 5.5 * pt.size * sizeScale * zoom);
        const outerA = fadeIn * lifeRatio * pt.a * 0.35 * ptFogMul;
        rects.push({
          x: px - rad * 0.5,
          y: py - rad * 0.5,
          w: rad,
          h: rad,
          r: Math.min(1, pt.r),
          g: Math.min(1, pt.g * (0.45 + 0.45 * lifeRatio)),
          b: Math.min(1, pt.b * 0.4 + 0.05),
          a: outerA,
          blendMode: 'additive',
          circle: true,
          softPlume: true,
        });
        const coreRad = rad * 0.55;
        rects.push({
          x: px - coreRad * 0.5,
          y: py - coreRad * 0.5,
          w: coreRad,
          h: coreRad,
          r: 1.0,
          g: 0.72 + 0.24 * lifeRatio,
          b: 0.25 + 0.35 * lifeRatio,
          a: Math.min(1, outerA * 1.65),
          blendMode: 'additive',
          circle: true,
          softPlume: true,
        });
      } else {
        const sizeScale = pt.shrinkFade ? (0.45 + 0.55 * lifeRatio) : (0.55 + (1 - lifeRatio) * 0.95);
        const rad = Math.max(4, 12.0 * pt.size * sizeScale * zoom);
        rects.push({
          x: px - rad * 0.5,
          y: py - rad * 0.5,
          w: rad,
          h: rad,
          r: pt.r * ptFogMul,
          g: pt.g * ptFogMul,
          b: pt.b * ptFogMul,
          a: fadeIn * lifeRatio * pt.a * ptFogMul,
          circle: true,
          softPlume: true,
        });
      }
      continue;
    }
    if (pt.leaveRumble && rumbleSprites.length > 0) {
      const rr = rumbleSprites[(pt.rumbleVariant ?? pi) % rumbleSprites.length];
      const lum = Math.max(0.25, (pt.r + pt.g + pt.b) / 3);
      const sp = allocSprite();
      sp.atlasIndex = 0;
      sp.sortY = isoY + 4;
      sp.depth = isoY + (h + pt.wz) * 1.70 + 2;
      sp.x = isoX - rr.w * rr.anchorX;
      sp.y = isoY - rr.h * rr.anchorY;
      sp.w = rr.w;
      sp.h = rr.h;
      sp.u0 = rr.u0;
      sp.v0 = rr.v0;
      sp.u1 = rr.u1;
      sp.v1 = rr.v1;
      sp.tintR = Math.min(1.0, (0.45 + (pt.r / lum) * 0.48) * 0.78) * ptFogMul;
      sp.tintG = Math.min(1.0, (0.45 + (pt.g / lum) * 0.48) * 0.78) * ptFogMul;
      sp.tintB = Math.min(1.0, (0.45 + (pt.b / lum) * 0.48) * 0.78) * ptFogMul;
      sp.tintA = 1;
      continue;
    }
    const sz = Math.max(1, Math.round(pt.size * projScale));
    rects.push({
      x: (isoX - camX) * zoom - sz * 0.5,
      y: (isoY - camY) * zoom - sz * 0.5,
      w: sz,
      h: sz,
      r: pt.r,
      g: pt.g,
      b: pt.b,
      a: fadeAlpha * ptFogMul,
    });
  }

  // 6. Screen-Space Weather Streaks (scaled by sim.timeAccumulator so 2x/3x speeds up weather too)
  const wTick = Math.floor(sim.timeAccumulator * 60);
  if (sim.weather === 'rain') {
    for (let i = 0; i < 160; i++) {
      const rx = ((i * 97 + wTick * 11) % (viewportW + 80)) - 40;
      const ry = ((i * 53 + wTick * 24) % (viewportH + 40)) - 20;
      rects.push({ x: rx, y: ry, w: 1, h: 10, r: 0.7, g: 0.85, b: 0.95, a: 0.35 });
    }
  } else if (sim.weather === 'snow') {
    for (let i = 0; i < 140; i++) {
      const rx = ((i * 89 + Math.floor(Math.sin(wTick * 0.04 + i) * 18) + wTick * 2) % viewportW);
      const ry = ((i * 71 + wTick * 4) % viewportH);
      rects.push({ x: rx, y: ry, w: 2, h: 2, r: 0.95, g: 0.97, b: 1.0, a: 0.7 });
    }
  } else if (sim.weather === 'gale') {
    for (let i = 0; i < 65; i++) {
      const rx = ((i * 113 + wTick * 19) % viewportW);
      const ry = ((i * 67 + Math.floor(Math.sin(wTick * 0.06 + i) * 12)) % viewportH);
      rects.push({ x: rx, y: ry, w: 7, h: 1, r: 0.85, g: 0.78, b: 0.62, a: 0.25 });
    }
  }

  // Ryan 19 Des: DEBUG Balance Lab — lingkaran radius fisik tiap unit (collision
  // footprint yang dipakai dorong-dorongan fisika; jangkauan melee vs mesin siege
  // diukur dari permukaan lingkaran ini). Hijau = pasukan player, merah = musuh,
  // kuning = mesin siege. Ellipse karena proyeksi iso (x ×1.12, y ×0.56).
  if (sim.sandboxMode && sim.debugFootprint) {
    const ISO_RX = 1.12 * Math.SQRT2;
    const ISO_RY = 0.56 * Math.SQRT2;
    for (let i = 0; i < sim.soldiers.length; i++) {
      const s = sim.soldiers[i];
      if (!s.alive) continue;
      const rWorld = unitPhysRadiusFor(sim, s.unitType);
      const rx = rWorld * ISO_RX * zoom;
      const ry = rWorld * ISO_RY * zoom;
      if (rx < 1.2) continue;
      const iso = worldToIso25D(s.wx, s.wy, sampleHeightAt(sim.landscape, s.wx, s.wy));
      const cx = (iso.x - camX) * zoom;
      const cy = (iso.y - camY) * zoom;
      if (cx + rx < 0 || cx - rx > viewportW || cy + ry < 0 || cy - ry > viewportH) continue;
      const isSiege = UNIT_DEFINITIONS[s.unitType].category === 'siege';
      const pr = isPlayerTeam(sim, s.side);
      const cr = isSiege ? 1.0 : pr ? 0.25 : 1.0;
      const cg = isSiege ? 0.82 : pr ? 0.95 : 0.38;
      const cb = isSiege ? 0.15 : pr ? 0.55 : 0.30;
      rects.push({ x: cx - rx, y: cy - ry, w: rx * 2, h: ry * 2, r: cr, g: cg, b: cb, a: isSiege ? 0.14 : 0.07, circle: true });
      const SEG = 24;
      for (let k = 0; k < SEG; k++) {
        const t0 = (k / SEG) * Math.PI * 2;
        const t1 = ((k + 1) / SEG) * Math.PI * 2;
        lines.push({
          x0: cx + Math.cos(t0) * rx,
          y0: cy + Math.sin(t0) * ry,
          x1: cx + Math.cos(t1) * rx,
          y1: cy + Math.sin(t1) * ry,
          r: cr,
          g: cg,
          b: cb,
          a: isSiege ? 0.56 : 0.38,
        });
      }

      // Debug attack-range arrow per unit along facing heading (shrinks to 26 when ranged runs out of ammo)
      const uDef = UNIT_DEFINITIONS[s.unitType];
      const outOfAmmo = uDef.category === 'ranged' && (s.arrowsLeft ?? 0) <= 0;
      const atkRangeW = outOfAmmo ? 26 : effectiveRangeFor(sim, s.unitType);
      const heading = s.heading ?? worldHeadingFromFacing8(s.angle);
      const tx = s.wx + Math.cos(heading) * atkRangeW;
      const ty = s.wy + Math.sin(heading) * atkRangeW;
      const tipIso = worldToIso25D(tx, ty, sampleHeightAt(sim.landscape, tx, ty));
      const tipX = (tipIso.x - camX) * zoom;
      const tipY = (tipIso.y - camY) * zoom;
      const dx = tipX - cx;
      const dy = tipY - cy;
      const len = Math.hypot(dx, dy);
      if (len > 3) {
        const ux = dx / len;
        const uy = dy / len;
        const head = Math.max(3.5, Math.min(6.5, len * 0.2));
        const ar = outOfAmmo ? 1.0 : pr ? 0.25 : 1.0;
        const ag = outOfAmmo ? 0.45 : pr ? 0.92 : 0.78;
        const ab = outOfAmmo ? 0.2 : pr ? 1.0 : 0.22;
        lines.push({ x0: cx, y0: cy, x1: tipX, y1: tipY, r: ar, g: ag, b: ab, a: 0.26 });
        lines.push({ x0: tipX, y0: tipY, x1: tipX - ux * head - uy * head * 0.48, y1: tipY - uy * head + ux * head * 0.48, r: ar, g: ag, b: ab, a: 0.42 });
        lines.push({ x0: tipX, y0: tipY, x1: tipX - ux * head + uy * head * 0.48, y1: tipY - uy * head - ux * head * 0.48, r: ar, g: ag, b: ab, a: 0.42 });
      }
    }
  }

  // Ghost movement trail (20 Hz, max 100 pts = 5s) strictly for the clicked unit in Balance Lab
  if (sim.sandboxMode && sim.debugTrailSoldierId != null) {
    for (let i = 0; i < sim.soldiers.length; i++) {
      const s = sim.soldiers[i];
      if (s.id !== sim.debugTrailSoldierId) continue;
      const trail = s.debugTrail;
      if (trail && trail.length > 0) {
        const pts: { x: number; y: number; wx: number; wy: number; h: number }[] = [];
        for (let k = 0; k < trail.length; k++) {
          const tp = trail[k];
          const ti = worldToIso25D(tp.x, tp.y, sampleHeightAt(sim.landscape, tp.x, tp.y));
          pts.push({ x: (ti.x - camX) * zoom, y: (ti.y - camY) * zoom, wx: tp.x, wy: tp.y, h: tp.h });
        }
        if (s.alive) {
          const ci = worldToIso25D(s.wx, s.wy, sampleHeightAt(sim.landscape, s.wx, s.wy));
          pts.push({ x: (ci.x - camX) * zoom, y: (ci.y - camY) * zoom, wx: s.wx, wy: s.wy, h: worldHeadingFromFacing8(s.angle) });
        }
        const n = pts.length;
        for (let k = 0; k < n; k++) {
          const t = n > 1 ? k / (n - 1) : 1;
          const alpha = 0.25 + t * 0.75;
          const p = pts[k];
          let lr = 0.25, lg = 0.95, lb = 0.55; // green = moving strictly along sprite vector
          if (k + 1 < n) {
            const p2 = pts[k + 1];
            const mw = Math.hypot(p2.wx - p.wx, p2.wy - p.wy);
            if (mw > 0.05) {
              const mAng = Math.atan2(p2.wy - p.wy, p2.wx - p.wx);
              const err = Math.abs(Math.atan2(Math.sin(mAng - p2.h), Math.cos(mAng - p2.h)));
              if (err > 0.35) { lr = 1.0; lg = 0.22; lb = 0.22; } // RED = real sliding (>20 deg off sprite heading)!
            }
            lines.push({ x0: p.x, y0: p.y, x1: p2.x, y1: p2.y, r: lr, g: lg, b: lb, a: alpha });
          }
          // Keep w < 3 so webgl25d dynamicGlow doesn't bloom debug dots into a bright white ball
          rects.push({ x: p.x - 1, y: p.y - 1, w: 2, h: 2, r: lr, g: lg, b: lb, a: alpha });
        }
      }
      break;
    }
  }

  return { shadows, sprites, groundRects, rects, lines, projLines, torchesWorld };
}

// ===== SANDBOX COMPAT (23 Des 2026) =====
// Sandbox helpers (ex-sandbox, merged into battle2 24 Des 2026).
// They call the non-exported spawnSquadInternal, so they live in this
// file; do not move them to a separate module without exporting it.
// sandbox-siege-shim.txt — SANDBOX COMPAT helpers (23 Des 2026).
// These 5 functions lived in the sandbox engine copy (20 Des) and were dropped
// when battle2 refactored them away (createBalanceLabSimulation etc.).
// SandboxView still calls them. This file is a SNIPPET, not compiled directly:
// scripts/sync-from-battle2.mjs appends it to src/engine/siegeEngine.ts
// (where spawnSquadInternal/getFaction/createInitialSiegeSimulation live).
// DO NOT edit the appended copy by hand — edit this file, then re-run the sync.
export function createCustomSandboxSimulation(opts: {
  worldSize?: number;
  heightSize?: number;
  battleTheme?: BattleThemeId;
  weather?: WeatherType;
  timeOfDay?: TimeOfDay;
  playerColor?: string;
  enemyColor?: string;
  splines?: FortressMapData['splines'];
  structures?: PlacedStructure[];
  terrainGen?: TerrainGenOptions;
  treeDensity?: number;
  // r3k 1 Jan: townBounds dari map (mis. kota yang diserang) — tanpa ini
  // sim memakai 2 kotak default di (ws*0.25, ws*0.5) & (ws*0.75, ws*0.5),
  // dan kotak di (400,800) itu menghapus pohon + menggambar lantai kota
  // padahal tidak ada kota di sana (kotak kota hantu).
  townBounds?: FortressMapData['townBounds'];
}): SiegeSimulation {
  const ws = Math.max(600, Math.min(2400, opts.worldSize ?? 1200));
  const map: FortressMapData = {
    id: 'battlesandbox_studio',
    title: 'Battle Sandbox',
    description: 'Custom diorama sandbox battlefield.',
    gridSize: 32,
    worldSize: ws,
    heightSize: opts.heightSize,
    terrain: [],
    structures: [],
    attackerSpawn: { x: ws * 0.25, y: ws * 0.5 },
    defenderSpawn: { x: ws * 0.75, y: ws * 0.5 },
    // Pola Balance Lab (createBalanceLabMap): townBounds eksplisit kecil
    // sejajar titik home tiap faksi — BUKAN kota hantu makeDefaultTown di
    // pojok peta (penyerang (272,928), bertahan (928,272) untuk ws=1200).
    // Sandbox: sejajar titik spawn (ws*0.25 / ws*0.75, ws*0.5), ukuran
    // absolut sama dengan Lab (~130x135). Dampak: KUMPUL tanpa titik jatuh
    // ke rallyPoint dekat spawn (bukan pojok peta); order di dalam kota
    // sendiri diklasifikasi terhadap kota yang benar. Tim C/D (slot 2/3)
    // sengaja tidak diisi -> fallback makeDefaultTown (tidak ada spawn tetap).
    townBounds: opts.townBounds ?? [
      { minX: ws * 0.25 - 65, minY: ws * 0.5 - 67, maxX: ws * 0.25 + 65, maxY: ws * 0.5 + 67, centerX: ws * 0.25, centerY: ws * 0.5 },
      { minX: ws * 0.75 - 65, minY: ws * 0.5 - 67, maxX: ws * 0.75 + 65, maxY: ws * 0.5 + 67, centerX: ws * 0.75, centerY: ws * 0.5 },
    ],
    splines: opts.splines ?? [],
    placedStructures: opts.structures ?? [],
    terrainGen: opts.terrainGen,
    treeDensity: opts.treeDensity,
    battleSlots: [
      { side: 'attacker', teamId: 0, factionId: 'team_a', name: 'Tim A', tag: 'A', color: opts.playerColor ?? '#E06853', actorName: 'Commander A', isPlayer: true },
      { side: 'defender', teamId: 1, factionId: 'team_b', name: 'Tim B', tag: 'B', color: opts.enemyColor ?? '#6FA5F2', actorName: 'Commander B', isPlayer: false },
      { side: 'faction_2', teamId: 2, factionId: 'team_c', name: 'Tim C', tag: 'C', color: '#54C77B', actorName: 'Commander C', isPlayer: false },
      { side: 'faction_3', teamId: 3, factionId: 'team_d', name: 'Tim D', tag: 'D', color: '#E6BA64', actorName: 'Commander D', isPlayer: false },
    ],
  };
  const sim = createInitialSiegeSimulation(
    map,
    'attacker',
    opts.playerColor ?? '#E06853',
    opts.enemyColor ?? '#6FA5F2',
    undefined,
    opts.weather ?? 'clear',
    opts.timeOfDay ?? 'noon',
    'normal',
    opts.battleTheme ?? 'three_kingdoms',
  );
  sim.sandboxMode = true;
  sim.showUnitArrows = false;
  sim.sandboxStarted = false;
  sim.sandboxWinner = null;
  sim.sandboxStopped = false;
  sim.paused = true;
  // Start with a completely blank battlefield (no auto-spawned fog scouts, no default structures)
  sim.squads = [];
  sim.soldiers = [];
  sim.bloodStains = [];
  sim.rubbleDebris = [];
  sim.fallenBanners = [];
  sim.scoutRespawnTimers = [0, 0, 0];
  if (!opts.structures || opts.structures.length === 0) {
    sim.structures = [];
  }
  // Samakan dengan createBalanceLabSimulation: createInitialSiegeSimulation
  // menurunkan kastil default penuh dari map kosong dan memanggangnya ke
  // obstacle + nav grid; mengosongkan sim.structures saja menyisakan collider
  // hantu (tembok/gatehouse tak kasat mata di tengah peta, x448..864 y160..608)
  // yang menjepit skuad — jalan di tempat / berdesakan (Bug A + Bug C).
  // Bangun ulang kedua grid dari daftar struktur saat ini.
  {
    const sbxTeamBySide: Record<string, number> = {};
    for (const f of sim.factions) sbxTeamBySide[f.side] = f.teamId;
    sim.obstacleGrid = buildObstacleGrid(
      sim.structures,
      sim.landscape.worldSize,
      sim.landscape.forestZones,
      sbxTeamBySide,
      sim.landscape,
    );
    rebuildNavGrid(sim.navGrid, sim.obstacleGrid);
    sim.navVersion += 1;
  }
  sim.fogBytes.fill(255);
  sim.fogDirty = true;
  return sim;
}

/** Spawn a free sandbox squad anywhere on the map with optional general label, morale & power-ups. */
export function spawnSandboxSquadAt(
  sim: SiegeSimulation,
  opts: {
    side: FactionSide;
    unitType: UnitTypeId;
    wx: number;
    wy: number;
    count: number;
    formation?: FormationType;
    label?: string;
    subtitle?: string;
    showBalloon?: boolean;
    morale?: number;
    atkMult?: number;
    defMult?: number;
    spdMult?: number;
    teamOrder?: 'hold' | 'rally' | 'attack';
    orderPoint?: { x: number; y: number };
  },
): Squad {
  const fState = getFaction(sim, opts.side);
  const seq = sim.nextSquadSeq++;
  const order = opts.teamOrder ?? 'attack';
  const pt = opts.orderPoint;
  const squad = spawnSquadInternal(sim, {
    id: `sbx_${opts.side}_${seq}`,
    name: opts.label || opts.unitType,
    side: opts.side,
    color: fState.color,
    unitType: opts.unitType,
    wx: opts.wx,
    wy: opts.wy,
    formation: opts.formation ?? 'line',
    stance: order === 'attack' ? 'attack' : 'hold',
    role: order === 'hold' ? 'defend' : order === 'rally' ? 'rally' : 'attack',
    guardX: pt ? pt.x : opts.wx,
    guardY: pt ? pt.y : opts.wy,
    count: Math.max(1, Math.min(200, Math.round(opts.count))),
  });
  squad.customLabel = opts.label;
  squad.customSubtitle = opts.subtitle;
  squad.showBalloon = opts.showBalloon ?? Boolean(opts.label);
  squad.moraleOverride = opts.morale;
  if (typeof opts.atkMult === 'number') squad.atkMult = opts.atkMult;
  if (typeof opts.defMult === 'number') squad.defMult = opts.defMult;
  if (typeof opts.spdMult === 'number') squad.spdMult = opts.spdMult;
  if (order === 'hold') {
    squad.aiMode = 'defend_base';
    squad.manualHold = true;
    squad.targetX = pt ? pt.x : opts.wx;
    squad.targetY = pt ? pt.y : opts.wy;
  } else if (order === 'rally') {
    squad.aiMode = 'rally_gather';
    squad.manualHold = false;
    squad.rallyUnreachable = false;
    squad.targetX = pt ? pt.x : fState.rallyPoint.x;
    squad.targetY = pt ? pt.y : fState.rallyPoint.y;
  } else {
    squad.aiMode = 'advance';
    squad.manualHold = false;
    if (pt) {
      sim.sandboxAttackPoints = { ...(sim.sandboxAttackPoints ?? {}), [opts.side]: { x: pt.x, y: pt.y } };
      squad.targetX = pt.x;
      squad.targetY = pt.y;
    } else {
      squad.targetX = opts.wx;
      squad.targetY = opts.wy;
    }
  }
  sim.fogBytes.fill(255);
  sim.fogDirty = true;
  return squad;
}

/** Apply a sandbox team-wide order (Tahan/Kumpul/Serang) and optional waypoint to every squad of a side. */
export function applySandboxTeamOrder(
  sim: SiegeSimulation,
  side: FactionSide,
  order: 'hold' | 'rally' | 'attack',
  point?: { x: number; y: number },
): void {
  const fState = getFaction(sim, side);
  if (point) {
    fState.rallyPoint = { x: point.x, y: point.y };
    if (side === 'attacker') {
      sim.playerRallyPoint = { x: point.x, y: point.y };
    }
    if (order === 'attack') {
      sim.sandboxAttackPoints = { ...(sim.sandboxAttackPoints ?? {}), [side]: { x: point.x, y: point.y } };
    }
  }
  for (const sq of sim.squads) {
    if (sq.side !== side) continue;
    sq.attackTargetSquadId = undefined;
    sq.attackTargetStructId = undefined;
    if (order === 'hold') {
      sq.role = 'defend';
      sq.aiMode = 'defend_base';
      sq.stance = 'hold';
      sq.manualHold = true;
      sq.guardX = point ? point.x : sq.centerX;
      sq.guardY = point ? point.y : sq.centerY;
      sq.targetX = sq.guardX;
      sq.targetY = sq.guardY;
    } else if (order === 'rally') {
      sq.role = 'rally';
      sq.aiMode = 'rally_gather';
      sq.stance = 'hold';
      sq.manualHold = false;
      sq.rallyUnreachable = false;
      const rx = point ? point.x : fState.rallyPoint.x;
      const ry = point ? point.y : fState.rallyPoint.y;
      sq.guardX = rx;
      sq.guardY = ry;
      sq.targetX = rx;
      sq.targetY = ry;
    } else {
      sq.role = 'attack';
      sq.aiMode = 'advance';
      sq.stance = 'attack';
      sq.manualHold = false;
      if (point) {
        sq.targetX = point.x;
        sq.targetY = point.y;
      }
    }
  }
}

/** Place a single sandbox structure freely anywhere on the map with rotation 0..3 and optional ruined/destroyed state. */
export function placeSandboxStructure(
  sim: SiegeSimulation,
  type: StructureType,
  side: FactionSide,
  wx: number,
  wy: number,
  angle: FacingAngle = 0,
  breached = false,
): PlacedStructure | null {
  // PLAN-AIR-DALAM F4: struktur tidak bisa ditaruh di air dalam.
  if (isDeepWaterAt(sim.landscape, wx, wy)) return null;
  const maxHp =
    type === 'palace' ? 3000 : type === 'gatehouse' ? 1800 : type === 'watchtower' ? 1200 : type.startsWith('wall_') ? 900 : 600;
  const st: PlacedStructure = {
    id: `sbx_st_${sim.structures.length}_${Date.now()}`,
    type,
    x: wx,
    y: wy,
    angle,
    hp: breached ? 0 : maxHp,
    maxHp,
    breached,
    ownerSide: side,
  };
  sim.structures.push(st);
  // PLAN-BBOX-1M F4: struktur runtime harus masuk grid — sebelumnya nav +
  // obstacle grid basi sehingga skuad jalan menembus bangunan baru di Sandbox
  // (harness S4: 3391 tick mentah). Sama seperti placeCityStructure.
  {
    const teamBySide: Record<string, number> = {};
    for (const f of sim.factions) teamBySide[f.side] = f.teamId;
    sim.obstacleGrid = buildObstacleGrid(
      sim.structures,
      sim.landscape.worldSize,
      sim.landscape.forestZones,
      teamBySide,
      sim.landscape,
    );
    rebuildNavGrid(sim.navGrid, sim.obstacleGrid);
    sim.navVersion += 1;
  }
  return st;
}

/** Place an entire FortressTemplate rotated by angle (0..3 -> 0/90/180/270 deg) at (wx, wy). */
export function placeSandboxTemplate(
  sim: SiegeSimulation,
  template: { structures: FortressTemplateStructure[] },
  side: FactionSide,
  wx: number,
  wy: number,
  angle: FacingAngle = 0,
  breached = false,
): PlacedStructure[] {
  // Pakai helper kanonik yang sama dengan game utama (skirmishGenerator):
  // rotasi posisi + tukar wall_h<->wall_v di rotasi ganjil + sudut -rot.
  // Duplikasi math lama di sini salah di dua hal: tembok tidak bertukar tipe
  // (wall_h tetap wall_h setelah 90°) dan sudut memakai +rot (cermin).
  const placed: PlacedStructure[] = [];
  for (const s of rotateTemplateStructures(template.structures, angle)) {
    const st = placeSandboxStructure(sim, s.type, side, wx + s.lx, wy + s.ly, s.angle, breached);
    if (st) placed.push(st);
  }
  return placed;
}
