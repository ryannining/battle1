import type { VoxelCharacter } from './voxel';

export type GameScreen =
  | 'TITLE_MENU'
  | 'SIEGE_BATTLE'
  | 'FORTRESS_EDITOR'
  | 'VOXEL_GENERATOR'
  | 'BALANCE_LAB'
  | 'SANDBOX';

export type SkirmishBiome = 'river_valley' | 'highland_pass' | 'twin_plains';
export type SkirmishDifficulty = 'normal' | 'hard' | 'legendary';

export interface SkirmishSetupConfig {
  seed: string;
  biome: SkirmishBiome;
  difficulty: SkirmishDifficulty;
  playerFactionId: string;
  enemyFactionId: string;
  weather: WeatherType;
  timeOfDay: TimeOfDay;
}

export interface FortressBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  centerX: number;
  centerY: number;
}

export type LanguageMode = 'bilingual' | 'id' | 'en';

export type FacingAngle = 0 | 1 | 2 | 3; // 0: SE (↘), 1: SW (↙), 2: NE (↗), 3: NW (↖)
/** 8-direction ring: even = FacingAngle centers, odd = interpolated S/W/N/E. */
export type FacingAngle8 = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type UnitAnimState = 'move' | 'rest' | 'attack' | 'death';

export type TerrainType =
  | 'plains'
  | 'grass'
  | 'river'
  | 'ford'
  | 'road'
  | 'paddy'
  | 'trench'
  | 'forest'
  | 'hills';

export type StructureType =
  | 'none'
  | 'wall_h'
  | 'wall_v'
  | 'wall_corner'
  | 'gatehouse'
  | 'watchtower'
  | 'moat'
  | 'bridge'
  | 'palisade'
  | 'palace'
  | 'barracks'
  | 'granary'
  | 'market'
  | 'forge'
  | 'house'
  | 'rice_paddy'
  | 'camp';

export type BattleThemeId = 'three_kingdoms' | 'wars_on_mars' | 'grand_kingdom';
export type ProjectileBlendMode = 'additive' | 'normal' | 'subtract';
export type RenderResolutionScale = 1 | 0.75 | 0.5 | 0.4 | 0.35;

export type UnitTypeId =
  | 'spearman'
  | 'shieldman'
  | 'halberdier'
  | 'archer'
  | 'crossbowman'
  | 'fire_archer'
  | 'special_unit'
  | 'heavy_cavalry'
  | 'horse_archer'
  | 'heavy_artillery'
  | 'direct_artillery'
  | 'field_medic';

export function normalizeUnitTypeId(id: string): UnitTypeId {
  switch (id) {
    case 'trebuchet':
      return 'heavy_artillery';
    case 'battering_ram':
      return 'direct_artillery';
    case 'siege_tower':
      return 'field_medic';
    case 'ladder_crew':
      return 'spearman';
    default:
      return id as UnitTypeId;
  }
}

export type FormationType =
  | 'line'
  | 'wedge'
  | 'square'
  | 'shield_wall'
  | 'loose'
  | 'siege_column';

export type WeatherType = 'clear' | 'rain' | 'fog' | 'gale' | 'snow';

export type TimeOfDay = 'dawn' | 'noon' | 'dusk' | 'night';

export type FactionSide = 'attacker' | 'defender' | 'faction_2' | 'faction_3';

export type BattleMatchFormat = '1v1' | '1v2' | '2v1' | 'ffa3' | '2v2' | 'ffa4';

export type ThemeBalanceMode = 'composite' | 'total_hp' | 'total_attack' | 'total_cost' | 'none';

export interface BattleSlotSpec {
  side: FactionSide;
  teamId: number;
  factionId: string;
  name: string;
  tag: string;
  color: string;
  actorName: string;
  actorTitle?: string;
  templateId?: string;
  themeId?: string;
  isPlayer?: boolean;
}

export interface FortressTemplateStructure {
  id: string;
  type: StructureType;
  /** Local coordinate relative to fortress center (0,0). Canonical main gate faces RIGHT (+X). */
  lx: number;
  ly: number;
  angle: FacingAngle;
}

export interface FortressTemplate {
  id: string;
  name: string;
  description?: string;
  /** Half-extent radius around center (default 112 for 224x224 perimeter ring). */
  radius: number;
  /** Whether a water moat spline & moat bridges surround this fortress when placed on the map. */
  hasMoat: boolean;
  structures: FortressTemplateStructure[];
  updatedAt: number;
  builtin?: boolean;
}

export interface BilingualText {
  en: string;
  id: string;
}

export interface SplinePoint {
  x: number; // world coordinate 0..1000
  y: number; // world coordinate 0..1000
  width?: number; // optional per-node width for organic river widening/narrowing
}

export interface LandscapeSpline {
  id: string;
  kind: 'river' | 'road' | 'trench' | 'moat' | 'paddy_zone' | 'forest_zone';
  width: number;
  closed?: boolean;
  points: SplinePoint[];
}

export type CityBuildType = 'house' | 'rice_paddy' | 'market';

export interface PlacedStructure {
  id: string;
  type: StructureType;
  x: number; // continuous world coordinate 0..1000
  y: number;
  angle: FacingAngle;
  hp: number;
  maxHp: number;
  /** HP dasar sebelum multiplier tema (textConfig.structureHpMult) — acuan rescale tema. */
  baseMaxHp?: number;
  breached?: boolean;
  ownerSide?: FactionSide;
  isRepairing?: boolean;
  repairBlockedByEnemy?: boolean;
  rebuildCooldown?: number;
  rebuildCooldownMax?: number;
  towerCooldown?: number;
  /** How many times this structure has been destroyed (breached). */
  destroyCount?: number;
  /** Destroyed twice → permanently ruined: can never be repaired again. */
  permanentlyRuined?: boolean;
  /** In-game city building construction state (HP ramps 20% -> 100%, bonuses activate on completion). */
  isUnderConstruction?: boolean;
  buildProgress?: number;
  buildDuration?: number;
  /** True for player/AI extra city buildings constructed during battle (tracked for progressive cost & cap). */
  isExtraBuilt?: boolean;
}

export type ProjectileShape = 'line' | 'ball' | 'box';

export interface UnitProjectileSpec {
  /** Render primitive type: 'line' (garis), 'ball' (bola), or 'box' (kotak). */
  shape?: ProjectileShape;
  /** Velocity in meters/second (1 world unit ≈ 0.30 m). Very fast projectiles (>= 180 m/s at 50m) fire flat with ~0 launch angle. */
  speed: number;
  /** Visual streak length in world units (used by 'line'). */
  length: number;
  /** Projectile mass in kg (0 = massless energy/laser beam; heavier projectiles have steeper ballistic drop & impact). */
  weight: number;
  /** AoE splash damage radius in world units (0 = strictly single individual target). */
  areaRadius: number;
  /** Render color [r, g, b, a] in 0..1 (0..255 RGB values are auto-normalized). */
  color: [number, number, number, number];
  /** Per-projectile blend mode: 'additive' (e.g. laser/plasma) or 'normal' (bullets/arrows/shells). */
  blendMode: ProjectileBlendMode;
  /** Emit ember/smoke flight trail particles. */
  trail?: boolean;
  /** Diameter / pixel size for 'ball' and 'box' (or thick line tip). */
  size?: number;
}

export type UnitAttackSfxId =
  | 'auto'
  | 'none'
  | 'volley'
  | 'laserRifle'
  | 'plasmaBlast'
  | 'swordClash'
  | 'siegeImpact'
  | 'directArtillery'
  | 'horn'
  | 'drum';

export interface UnitImpactFxSpec {
  /** Explosion / fire-smoke burst intensity multiplier on impact (0..3, default 1). */
  explosionScale?: number;
  /** Optional RGB [0..1] override for explosion sparks & fire particles. */
  explosionColor?: [number, number, number];
  /** Blood droplet & ground splatter intensity multiplier on lethal hits (0..3, default 1). */
  bloodScale?: number;
  /** Knockback / fling velocity multiplier on lethal hits (0..3, default 1). */
  knockbackScale?: number;
  /** Override the synthesized sound played when this unit attacks ('auto' follows unit category, 'none' = silent). */
  attackSfx?: UnitAttackSfxId;
  /** Override the synthesized sound played when this unit's projectile HITS ('auto' = silent for small shots, boom for heavy ones; 'none' = silent). */
  impactSfx?: UnitAttackSfxId;
}

export interface UnitDefinition {
  id: UnitTypeId;
  name: BilingualText;
  role: BilingualText;
  category: 'infantry' | 'ranged' | 'cavalry' | 'siege';
  cost: {
    gold: number;
    grain: number;
    iron: number;
    timber: number;
    horses: number;
  };
  stats: {
    hp: number;
    attack: number;
    defense: number;
    speed: number;
    range: number;
    siegeDamage: number;
    soldiersPerSquad: number;
    spriteSize: number;
    /** Minimum turning radius in meters (0 = instant/humanoid; tanks ~10). */
    turnRadius: number;
    /** Physical footprint diameter in meters, used for spacing/collision (infantry ~0.45, tank ~3). */
    footprint: number;
    /** Ranged ammo count (arrows/bolts). When depleted, the unit fights hand-to-hand. */
    ammo?: number;
    /** Attacks/shots per second (overrides default reload time when set, e.g. rifle 1.2/s vs sniper 0.45/s). */
    attackRate?: number;
    /** Sebaran titik mendarat proyektil (world unit, 0 = presisi). Override tema: unitStats.scatter. */
    scatter?: number;
    /** Massa total unit (kg): penunggang + kuda + zirah, atau rangka mesin. Turunan
     * volume voxel model (1 voxel = 10cm) × densitas material. Dipakai fisika
     * terpental mayat (Δv = impulse/massa). Override tema: unitStats.massKg. */
    massKg?: number;
    /** Kemungkinan mundur/ngeper 0..100 untuk unit ini — mengabaikan
     * textConfig.retreatChancePct global tema. Override tema: unitStats.retreatChancePct. */
    retreatChancePct?: number;
  };
  projectile?: UnitProjectileSpec;
  requiredTech?: string;
}

export interface Officer {
  id: string;
  name: string;
  courtesyName: string;
  factionId: string;
  title: BilingualText;
  command: number;
  war: number;
  intel: number;
  politics: number;
  loyalty: number;
  popularity: number;
  recruitCost: number;
  recruited: boolean;
  specialSkill: {
    id: string;
    name: BilingualText;
    description: BilingualText;
    cooldownSec: number;
  };
  portraitPalette: {
    skin: string;
    robe: string;
    armor: string;
    trim: string;
    headgear: 'crown' | 'helmet' | 'scholar' | 'bandana' | 'plume';
    beard: 'long' | 'full' | 'goatee' | 'none';
  };
  /** Optional voxel character model (from active theme) used to render a 3D voxel portrait. */
  voxelCharacter?: VoxelCharacter;
  voxelSlot?: string;
  bio: BilingualText;
}

export interface CityData {
  id: string;
  name: string;
  factionId: string;
  mapX: number;
  mapY: number;
  population: number;
  irrigationLevel: number;
  irrigationTier: 1 | 2 | 3 | 4;
  taxRate: number;
  popSupport: number;
  garrisonStrength: number;
  wallLevel: number;
  fortressPresetId: string;
}

export interface FactionData {
  id: string;
  name: string;
  hanzi: string;
  color: string;
  bannerBg: string;
  rulerOfficerId: string;
  capitalCityId: string;
  description: BilingualText;
}

export interface TechNode {
  id: string;
  branch: 'military' | 'siege' | 'agriculture' | 'commerce';
  tier: 1 | 2 | 3 | 4;
  name: BilingualText;
  effect: BilingualText;
  cost: {
    gold: number;
    grain: number;
    iron: number;
    timber: number;
  };
  prereqIds: string[];
  modifiers: {
    infantryAttackPct?: number;
    rangedRangePct?: number;
    cavalrySpeedPct?: number;
    siegeDamagePct?: number;
    grainYieldPct?: number;
    goldIncomePct?: number;
    wallHpPct?: number;
  };
}

export interface CampaignPack {
  id: string;
  dynastyName: BilingualText;
  eraLabel: BilingualText;
  startYear: number;
  startSeason: 'Spring' | 'Summer' | 'Autumn' | 'Winter';
  factions: FactionData[];
  cities: CityData[];
  officers: Officer[];
  techTree: TechNode[];
  historicalEvents: {
    year: number;
    season: string;
    title: BilingualText;
    summary: BilingualText;
  }[];
}

export interface ResourcePool {
  gold: number;
  grain: number;
  timber: number;
  iron: number;
  stone: number;
  horses: number;
  population: number;
  trainedTroops: number;
}

export interface RecruitmentOrder {
  id: string;
  unitType: UnitTypeId;
  squadsCount: number;
  progress: number;
}

export interface TradeOffer {
  id: string;
  fromPlayer: string;
  fromFaction: string;
  offerResource: keyof Omit<ResourcePool, 'population' | 'trainedTroops'>;
  offerAmount: number;
  requestResource: keyof Omit<ResourcePool, 'population' | 'trainedTroops'>;
  requestAmount: number;
  status: 'open' | 'accepted' | 'cancelled';
  createdAt: number;
}

export interface FortressTileStructure {
  type: StructureType;
  hp: number;
  maxHp: number;
  breached?: boolean;
  ownerSide?: FactionSide;
}

/**
 * Opsi generator terrain (PLAN-AIR-DALAM, 24 Des 2026) — danau/laut & air dalam.
 * Semua angka dalam unit dunia (1 unit = 0,30 m). Default = terrain lama, tanpa danau.
 * Ambang & kedalaman dipilih dari pengukuran Fase 0: lantai alami ≈ -0,85 unit,
 * dasar sungai ≈ -0,85 — jadi ambang -6 dan galian -12 memisahkan air dalam
 * dari semua terrain alami dengan margin besar.
 */
export interface TerrainGenOptions {
  /** Seed integer (0 = bentuk lama). Mengubah seed mengubah kontur, danau, sungai & pohon. */
  seed?: number;
  /** Ambang air dalam: sel dengan tinggi < nilai ini = air dalam, tidak bisa dilewati. Default -3 (-0,9 m). */
  waterLevel?: number;
  /** Jumlah danau prosedural (0..6). Default 0. */
  lakeCount?: number;
  /** Radius danau (unit). Default 90. */
  lakeRadius?: number;
  /** Kedalaman galian danau/laut (unit, digali ke -nilai ini). Default 12 (-3,6 m). */
  lakeDepth?: number;
  /** Jumlah hutan prosedural berbentuk poligon acak (0..6). Default 0. */
  forestCount?: number;
  /** Radius dasar hutan poligon (unit). Default 175. */
  forestRadius?: number;
  /** Tepi peta = laut (mode pulau). Default false. */
  islandMode?: boolean;
  /** Lebar sabuk laut tepi peta (unit). Default 120. */
  islandWidth?: number;
  /** Mode kepulauan: beberapa pulau dipisah laut (diabaikan bila islandMode aktif). */
  archipelago?: boolean;
  /** Jumlah pulau mode kepulauan (1..8). Default 4. */
  islandCount?: number;
  /** Ukuran pulau (60..300). Default 300. */
  islandSize?: number;
  /** Tinggi tebing pulau di atas muka air (2..20). Default 7. */
  cliffHeight?: number;
  /** Skala tinggi bukit (amplitudo noise). Default 1 (0 = datar, 2 = pegunungan). */
  hillHeight?: number;
  /** Jumlah sungai prosedural (0..2). Default 0 (sungai dari spline gambar user). */
  riverCount?: number;
  /** Lebar sungai prosedural (unit). Default 18. */
  riverWidth?: number;
}

export interface MapTreeSpec {
  x: number;
  y: number;
  variant: number;
  flip: boolean;
  sizeTier: 0 | 1;
  tint: number;
}

export interface MapScatterSpec {
  x: number;
  y: number;
  kind: 'grass_tuft' | 'grass_tall' | 'rock_small' | 'rock_cluster' | 'rock_boulder' | 'rock_slab' | 'rock_spire';
  tint: number;
}

export interface MapFaunaSpec {
  species: string;
  x: number;
  y: number;
  speed?: number;
  spread?: number;
}

export const DEFAULT_TERRAIN_GEN: Required<TerrainGenOptions> = {
  seed: 0,
  waterLevel: -3,
  lakeCount: 0,
  lakeRadius: 90,
  lakeDepth: 12,
  forestCount: 0,
  forestRadius: 175,
  islandMode: false,
  islandWidth: 120,
  archipelago: false,
  islandCount: 4,
  islandSize: 300,
  cliffHeight: 7,
  hillHeight: 1,
  riverCount: 0,
  riverWidth: 18,
};

export interface FortressMapData {
  id: string;
  title: string;
  description: string;
  gridSize: number;
  terrain: TerrainType[][];
  structures: FortressTileStructure[][];
  // Continuous 2.5D Heightmap + Natural Splines + 4-Angle Placed Structures
  worldSize?: number;
  heightSize?: number;
  heightmap?: number[];
  splines?: LandscapeSpline[];
  placedStructures?: PlacedStructure[];
  townBounds?: FortressBounds[];
  battleSlots?: BattleSlotSpec[];
  skirmishSeed?: string;
  biome?: SkirmishBiome;
  noAutoNature?: boolean;
  /** Kepadatan pohon pohon 0..2 (1 = default). 0 = tanpa pohon. */
  treeDensity?: number;
  /** Opsi generator terrain (danau/laut/air dalam). Tanpa ini = terrain lama. */
  terrainGen?: TerrainGenOptions;
  /** Peta impor (pulau JSON): flora & scatter memakai posisi tersimpan, bukan acak. */
  placedTrees?: MapTreeSpec[];
  placedScatters?: MapScatterSpec[];
  /** Peta impor (pulau JSON): posisi fauna awal. */
  placedFauna?: MapFaunaSpec[];
  /** Nama pulau impor (kosong = peta prosedural). */
  islandName?: string;
  attackerSpawn: { x: number; y: number };
  defenderSpawn: { x: number; y: number };
  isPublic?: boolean;
  ownerId?: string;
}

export interface CampaignRuntimeState {
  campaignPackId: string;
  playerFactionId: string;
  activeCityId: string;
  year: number;
  seasonIndex: number;
  resources: ResourcePool;
  cities: Record<string, CityData>;
  officers: Record<string, Officer>;
  unlockedTechIds: string[];
  activeTechId: string | null;
  activeTechProgress: number;
  recruitmentQueue: RecruitmentOrder[];
  armyComposition: Record<UnitTypeId, number>;
  tradeOffers: TradeOffer[];
  logs: { id: string; text: BilingualText; timestamp: string }[];
}

export interface RoomPlayer {
  clientId: string;
  name: string;
  factionId: string;
  side: FactionSide;
  ready: boolean;
  resources: ResourcePool;
}

export interface MultiplayerRoomState {
  roomCode: string;
  mode: 'pvp_siege' | 'coop_campaign';
  hostId: string;
  status: 'lobby' | 'playing';
  fortressMapId: string;
  weather: WeatherType;
  timeOfDay: TimeOfDay;
  players: RoomPlayer[];
  chat: { id: string; sender: string; text: string; time: string }[];
  trades: TradeOffer[];
}
