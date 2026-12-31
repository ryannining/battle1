import type { LandscapeTree } from "../engine/landscapeGenerator";
import type {
  FacingAngle,
  FactionSide,
  FormationType,
  LandscapeSpline,
  PlacedStructure,
  TerrainGenOptions,
  TimeOfDay,
  UnitTypeId,
  WeatherType,
} from './game';
import type { VideoTitleConfig } from '../lib/videoTitleOverlay';
import type { VoxelBakeSettings } from './voxel';

export type SandboxToolMode =
  | 'select'
  | 'erase'
  | 'unit'
  | 'structure'
  | 'template'
  | 'river'
  | 'road'
  | 'forest'
  | 'raise'
  | 'lower'
  | 'flatten'
  | 'tree'
  | 'scatter'
  | 'team_point';

export type SandboxTeamOrder = 'hold' | 'rally' | 'attack';

export type SandboxAspectPreset = 'full' | '9:16' | '16:9' | '4:5' | '1:1' | '4:3' | '21:9';

export interface SandboxGroupSpec {
  id: string;
  side: FactionSide;
  themeId: string;
  unitType: UnitTypeId;
  count: number;
  formation: FormationType;
  wx: number;
  wy: number;
  label?: string;
  subtitle?: string;
  showBalloon?: boolean;
  morale?: number; // 0..100
  atkMult?: number;
  defMult?: number;
  spdMult?: number;
}

export interface SandboxSceneData {
  version: 1;
  name: string;
  worldSize: number;
  /** Resolusi heightmap (default 128 bila tidak ada). Dipakai peta pulau impor. */
  heightSize?: number;
  mainThemeId: string;
  weather: WeatherType;
  timeOfDay: TimeOfDay;
  terrainBlendRadius: number;
  winOnPalaceDestroyed?: boolean;
  teamNames?: Partial<Record<FactionSide, string>>;
  teamThemeIds?: Partial<Record<FactionSide, string>>;
  teamOrders?: Partial<Record<FactionSide, SandboxTeamOrder>>;
  teamOrderPoints?: Partial<Record<FactionSide, Partial<Record<SandboxTeamOrder, { x: number; y: number }>>>>;
  terrainSeed?: string;
  terrainGen?: TerrainGenOptions;
  heightmap?: number[];
  bakeSettings?: VoxelBakeSettings;
  videoTitle?: VideoTitleConfig;
  splines: LandscapeSpline[];
  structures: PlacedStructure[];
  trees: LandscapeTree[]; // engine trees carry hp/maxHp/collapsed since 23 Des (tree destruction)
  scatters: Array<{ x: number; y: number; kind: 'grass_tuft' | 'grass_tall' | 'rock_small' | 'rock_cluster' | 'rock_boulder' | 'rock_slab' | 'rock_spire'; tint: number }>;
  groups: SandboxGroupSpec[];
}

export interface SandboxBakePreset {
  id: string;
  label: string;
  settings: Partial<VoxelBakeSettings>;
}

export const SANDBOX_BAKE_PRESETS: readonly SandboxBakePreset[] = [
  {
    id: 'day',
    label: 'Siang',
    settings: { sunIntensity: 1.35, ambientIntensity: 1.05, sunAzimuth: 318, sunElevation: 32, gamma: 1.9 },
  },
  {
    id: 'dusk',
    label: 'Senja',
    settings: { sunIntensity: 1.15, ambientIntensity: 0.72, sunAzimuth: 245, sunElevation: 16, gamma: 1.8 },
  },
  {
    id: 'dawn',
    label: 'Pagi',
    settings: { sunIntensity: 1.1, ambientIntensity: 0.85, sunAzimuth: 72, sunElevation: 18, gamma: 1.85 },
  },
  {
    id: 'night',
    label: 'Malam',
    settings: { sunIntensity: 0.35, ambientIntensity: 0.38, sunAzimuth: 20, sunElevation: 48, gamma: 1.65 },
  },
] as const;

export const SANDBOX_PLACEABLE_STRUCTURES: Array<{ type: PlacedStructure['type']; label: string }> = [
  { type: 'wall_h', label: 'Dinding H' },
  { type: 'wall_v', label: 'Dinding V' },
  { type: 'wall_corner', label: 'Sudut Dinding' },
  { type: 'gatehouse', label: 'Gerbang' },
  { type: 'watchtower', label: 'Menara' },
  { type: 'palace', label: 'Istana' },
  { type: 'barracks', label: 'Barak' },
  { type: 'forge', label: 'Bengkel' },
  { type: 'granary', label: 'Gudang' },
  { type: 'market', label: 'Pasar' },
  { type: 'house', label: 'Rumah' },
  { type: 'rice_paddy', label: 'Lahan' },
  { type: 'bridge', label: 'Jembatan' },
  { type: 'camp', label: 'Kemah' },
  { type: 'palisade', label: 'Pagar Kayu' },
];

export const SANDBOX_SIDE_META: Array<{ side: FactionSide; label: string; color: string }> = [
  { side: 'attacker', label: 'Tim A', color: '#E06853' },
  { side: 'defender', label: 'Tim B', color: '#6FA5F2' },
  { side: 'faction_2', label: 'Tim C', color: '#54C77B' },
  { side: 'faction_3', label: 'Tim D', color: '#E6BA64' },
];

export const SANDBOX_UNIT_TYPES: Array<{ id: UnitTypeId; label: string }> = [
  { id: 'shieldman', label: 'Guard' },
  { id: 'spearman', label: 'Spear' },
  { id: 'halberdier', label: 'Heavy' },
  { id: 'archer', label: 'Archer' },
  { id: 'crossbowman', label: 'Crossbow' },
  { id: 'fire_archer', label: 'Firebow' },
  { id: 'special_unit', label: 'Special' },
  { id: 'heavy_cavalry', label: 'Cavalry' },
  { id: 'horse_archer', label: 'Horsebow' },
  { id: 'heavy_artillery', label: 'Artillery' },
  { id: 'direct_artillery', label: 'Ballista' },
  { id: 'field_medic', label: 'Medic' },
];

export function nextRotation(angle: FacingAngle): FacingAngle {
  return ((angle + 1) % 4) as FacingAngle;
}

export function downloadSandboxScene(scene: SandboxSceneData): void {
  const blob = new Blob([JSON.stringify(scene, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${scene.name.toLowerCase().replace(/[^a-z0-9_-]+/g, '-') || 'sandbox-scene'}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ===== SANDBOX EXTENSION (23 Des 2026) =====
// Extra fields SandboxView needs that battle2's engine types don't carry.
// Module augmentation — this file is never overwritten by sync-from-battle2.mjs.
declare module '../engine/siegeEngine' {
  interface Squad {
    customLabel?: string;
    customSubtitle?: string;
    showBalloon?: boolean;
    moraleOverride?: number;
  }
  interface SiegeSimulation {
    showUnitArrows?: boolean;
    sandboxAttackPoints?: Partial<Record<FactionSide, { x: number; y: number }>>;
    winOnPalaceDestroyed?: boolean;
  }
}
