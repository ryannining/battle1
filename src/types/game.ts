export type GameScreen =
  | 'TITLE_MENU'
  | 'SIEGE_BATTLE'
  | 'FORTRESS_EDITOR'
  | 'VOXEL_GENERATOR';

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
export type UnitAnimState = 'idle' | 'rest' | 'attack' | 'death';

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
export type RenderResolutionScale = 1 | 0.5;

export type UnitTypeId =
  | 'spearman'
  | 'shieldman'
  | 'halberdier'
  | 'archer'
  | 'crossbowman'
  | 'fire_archer'
  | 'laser_rifle'
  | 'heavy_cavalry'
  | 'horse_archer'
  | 'trebuchet'
  | 'siege_tower'
  | 'battering_ram'
  | 'ladder_crew';

export type FormationType =
  | 'line'
  | 'wedge'
  | 'square'
  | 'shield_wall'
  | 'loose'
  | 'siege_column';

export type WeatherType = 'clear' | 'rain' | 'fog' | 'gale' | 'snow';

export type TimeOfDay = 'dawn' | 'noon' | 'dusk' | 'night';

export type FactionSide = 'attacker' | 'defender';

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

export interface PlacedStructure {
  id: string;
  type: StructureType;
  x: number; // continuous world coordinate 0..1000
  y: number;
  angle: FacingAngle;
  hp: number;
  maxHp: number;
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
    /** Ranged ammo count (arrows/bolts). When depleted, the unit fights hand-to-hand. */
    ammo?: number;
  };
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
  skirmishSeed?: string;
  biome?: SkirmishBiome;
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
