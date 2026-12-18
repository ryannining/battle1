// Voxel character spec (gemini-code-1797313514678.md): 1 voxel = 0.1m, max 20 tall.
// Coordinate: right-handed Y-up, +X = character left, +Z = forward, ground y=0.

export type VoxelVec3 = [number, number, number];

export interface VoxelPart {
  size: VoxelVec3; // [sx, sy, sz] integer local bounding box
  pivot: VoxelVec3; // joint origin, world voxel coords (rest pose)
  offset: VoxelVec3; // local (0,0,0) corner in world voxel coords (rest pose)
  /** Optional parent part name for hierarchical forward kinematics ("" / "none" = root). */
  parent?: string;
  // sy strings, bottom (y=0) to top; each flattened sz*sx, row z=0..sz-1, x=0..sx-1
  layers: string[];
}

/** [timeRatio 0..1, [rotX,rotY,rotZ degrees], [posOffset dx,dy,dz] optional] */
export type VoxelKeyframe = [number, VoxelVec3, VoxelVec3?];

export interface VoxelAnimClip {
  duration: number; // seconds
  loop: boolean;
  tracks: Record<string, VoxelKeyframe[]>;
}

export interface VoxelLightDef {
  /** Self-illumination brightness multiplier (e.g. 1.4 = bright unshaded glow). */
  glow?: number;
  /** Optional frame blink pattern [onFrames, offFrames], e.g. [2, 2] = 2 frames ON, 2 frames OFF. */
  blink?: [number, number];
}

export interface VoxelCharacter {
  name?: string;
  /** 'fk' = child tracks are strictly local offsets relative to parent; omitted = legacy auto-compat. */
  rig?: 'fk' | 'flat';
  palette: Record<string, string>; // single-char key -> #RRGGBB, "0" = empty
  lights?: Record<string, VoxelLightDef>;
  parts: Record<string, VoxelPart>;
  animations: Record<string, VoxelAnimClip>;
}

export const REQUIRED_PARTS = ['pelvis', 'torso', 'head', 'armL', 'armR', 'legL', 'legR'] as const;
export const OPTIONAL_PARTS = ['weaponR', 'shieldL', 'backpack', 'tail'] as const;
export const REQUIRED_ANIMS = ['idle', 'walk', 'attack', 'death'] as const;

export interface VoxelValidation {
  errors: string[];
  warnings: string[];
  height: number; // estimated max top in neutral pose (voxels)
}

export interface LlmSettings {
  baseUrl: string; // e.g. https://api.openai.com/v1 (OpenAI-compatible)
  apiKey: string;
  model: string;
  temperature: number;
}

export interface VoxelChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  images?: string[]; // downscaled data URLs
  character?: VoxelCharacter; // assistant: resulting specimen
  version?: number;
  fixes?: string[];
  at: number;
  /** system error bubble: offer Retry with the failed prompt */
  isError?: boolean;
  retryText?: string;
  retryImages?: string[];
}

export type VoxelAssetKind = 'character' | 'prop';

/** Theme/registry kind (finer than generator mode): drives validation limits + animation contract. */
export type VoxelThemeKind = 'character' | 'siege' | 'tree' | 'grass' | 'rock' | 'structure' | 'wall';

/** Where a baked library specimen plugs into the main game sprite atlas. */
export type VoxelGameSlot =
  | { kind: 'tree'; variant: 0 | 1 | 2 | 3 | 4 | 5 }
  | { kind: 'structure'; id: string } // StructureType id (incl. wall_h/wall_v/wall_corner/rice_paddy)
  | { kind: 'unit'; id: string } // UnitTypeId (soldiers/cavalry: has attacker/defender)
  | { kind: 'siege'; id: string } // Siege engine id (no side split: idle/attack)
  | { kind: 'scatter'; id: string }; // grass/rock scatter keys: scatter_<id> in atlas

export interface VoxelLibraryEntry {
  id: string;
  name: string;
  at: number;
  character: VoxelCharacter;
  assetKind?: VoxelAssetKind;
  themeId?: string; // e.g. 'default' built-in theme pack
  registryId?: string; // static theme ID, see src/data/voxelAssetRegistry.ts
  gameSlot?: VoxelGameSlot;
  manifest?: BakeManifestLike;
  sheetDataUrl?: string; // baked spritesheet PNG data URL (optional)
}

/** Global lighting, downsampling & post-process settings stored per voxel theme and used for all bakes. */
export interface VoxelBakeSettings {
  /** Directional key sun intensity multiplier (0..2.0, default 1.0). */
  sunIntensity: number;
  /** Sky-dome & bounce ambient intensity multiplier (0..2.0, default 1.0). */
  ambientIntensity: number;
  /** Number of sky-dome AO hemisphere rays per surface face (0..16, default 5). */
  aoRays: number;
  /** Reuse per-voxel sky-dome AO across all 8 bake directions (default true). OFF re-traces the dome rays per direction, exactly like before the cache. */
  shareSkyVis: boolean;
  /** Max supersampling factor before downsample (1 = 1:1 game resolution / fastest, 2..4 = AA, default 3). */
  maxSupersample: number;
  /** Apply alpha-safe 3x3 unsharp sharpen kernel before downsampling (when supersample > 1). */
  sharpen: boolean;
  /** Display gamma correction applied to shaded colors (0.5..2.2, default 1.0). */
  gamma: number;
  /** Sun horizontal azimuth angle in degrees (0..360, default 151). */
  sunAzimuth: number;
  /** Sun elevation angle above horizon in degrees (15..85, default 58). */
  sunElevation: number;
  /** Kept building height fraction when breached/collapsed (0.12..0.75, default 0.34). */
  ruinHeightRatio: number;
  /** Kept wall/gate height fraction when breached/collapsed (0.08..0.60, default 0.22). */
  wallRuinHeightRatio: number;
  /** Rubble scatter radius multiplier relative to footprint span (0.05..0.40, default 0.16). */
  ruinSpread: number;
  /** Soot/char scorch mark intensity on collapsed edges & rubble (0..1, default 0.35). */
  ruinScorch: number;
}

export const DEFAULT_VOXEL_BAKE_SETTINGS: VoxelBakeSettings = {
  sunIntensity: 1.0,
  ambientIntensity: 1.0,
  aoRays: 5,
  shareSkyVis: true,
  maxSupersample: 3,
  sharpen: false,
  gamma: 1.0,
  sunAzimuth: 151,
  sunElevation: 58,
  ruinHeightRatio: 0.34,
  wallRuinHeightRatio: 0.22,
  ruinSpread: 0.16,
  ruinScorch: 0.35,
};

export function normalizeVoxelBakeSettings(raw?: Partial<VoxelBakeSettings> | null): VoxelBakeSettings {
  const clamp = (v: unknown, def: number, min: number, max: number) => {
    const n = typeof v === 'number' && Number.isFinite(v) ? v : def;
    return Math.max(min, Math.min(max, n));
  };
  return {
    sunIntensity: Math.round(clamp(raw?.sunIntensity, DEFAULT_VOXEL_BAKE_SETTINGS.sunIntensity, 0, 2) * 100) / 100,
    ambientIntensity: Math.round(clamp(raw?.ambientIntensity, DEFAULT_VOXEL_BAKE_SETTINGS.ambientIntensity, 0, 2) * 100) / 100,
    aoRays: Math.round(clamp(raw?.aoRays, DEFAULT_VOXEL_BAKE_SETTINGS.aoRays, 0, 16)),
    shareSkyVis: typeof raw?.shareSkyVis === 'boolean' ? raw.shareSkyVis : DEFAULT_VOXEL_BAKE_SETTINGS.shareSkyVis,
    maxSupersample: Math.round(clamp(raw?.maxSupersample, DEFAULT_VOXEL_BAKE_SETTINGS.maxSupersample, 1, 4)),
    sharpen: typeof raw?.sharpen === 'boolean' ? raw.sharpen : DEFAULT_VOXEL_BAKE_SETTINGS.sharpen,
    gamma: Math.round(clamp(raw?.gamma, DEFAULT_VOXEL_BAKE_SETTINGS.gamma, 0.5, 2.2) * 100) / 100,
    sunAzimuth: Math.round(clamp(raw?.sunAzimuth, DEFAULT_VOXEL_BAKE_SETTINGS.sunAzimuth, 0, 360)),
    sunElevation: Math.round(clamp(raw?.sunElevation, DEFAULT_VOXEL_BAKE_SETTINGS.sunElevation, 15, 85)),
    ruinHeightRatio: Math.round(clamp(raw?.ruinHeightRatio, DEFAULT_VOXEL_BAKE_SETTINGS.ruinHeightRatio, 0.12, 0.75) * 100) / 100,
    wallRuinHeightRatio: Math.round(clamp(raw?.wallRuinHeightRatio, DEFAULT_VOXEL_BAKE_SETTINGS.wallRuinHeightRatio, 0.08, 0.6) * 100) / 100,
    ruinSpread: Math.round(clamp(raw?.ruinSpread, DEFAULT_VOXEL_BAKE_SETTINGS.ruinSpread, 0.05, 0.4) * 100) / 100,
    ruinScorch: Math.round(clamp(raw?.ruinScorch, DEFAULT_VOXEL_BAKE_SETTINGS.ruinScorch, 0, 1) * 100) / 100,
  };
}

export function getSunVectorFromBake(bs: Pick<VoxelBakeSettings, 'sunAzimuth' | 'sunElevation'>): [number, number, number] {
  const azRad = (bs.sunAzimuth * Math.PI) / 180;
  const elRad = (bs.sunElevation * Math.PI) / 180;
  const cosEl = Math.cos(elRad);
  return [cosEl * Math.cos(azRad), Math.sin(elRad), cosEl * Math.sin(azRad)];
}

export function bakeSettingsEqual(a?: Partial<VoxelBakeSettings> | null, b?: Partial<VoxelBakeSettings> | null): boolean {
  const na = normalizeVoxelBakeSettings(a);
  const nb = normalizeVoxelBakeSettings(b);
  return (
    na.sunIntensity === nb.sunIntensity &&
    na.ambientIntensity === nb.ambientIntensity &&
    na.aoRays === nb.aoRays &&
    na.shareSkyVis === nb.shareSkyVis &&
    na.maxSupersample === nb.maxSupersample &&
    na.sharpen === nb.sharpen &&
    na.gamma === nb.gamma &&
    na.sunAzimuth === nb.sunAzimuth &&
    na.sunElevation === nb.sunElevation &&
    na.ruinHeightRatio === nb.ruinHeightRatio &&
    na.wallRuinHeightRatio === nb.wallRuinHeightRatio &&
    na.ruinSpread === nb.ruinSpread &&
    na.ruinScorch === nb.ruinScorch
  );
}

/** Structural copy of bake manifest (avoid circular import in types). */
export interface BakeManifestLike {
  spriteSize: number;
  cellWidth?: number;
  cellHeight?: number;
  pxPerVoxel?: number;
  cols: number;
  rows: number;
  frames: { key: string; angle: number; angle8?: number; anim: string; frame: number; x: number; y: number; w: number; h: number; anchorX: number; anchorY: number }[];
}

/** Game FacingAngle: 0 SE, 1 SW, 2 NE, 3 NW (matches src/types/game.ts).
 *  Yaw chosen so character forward (+Z) maps to the CENTER of each game quadrant
 *  (siegeEngine.vectorToIsoAngle): SE=+X, SW=+Z, NE=−Z, NW=−X in ground space.
 *  Result: SE/SW = 3/4 front (game front=true), NE/NW = 3/4 back (front=false). */
export type VoxelAngleId = 0 | 1 | 2 | 3;
export const VOXEL_ANGLES: { id: VoxelAngleId; label: string; sub: string; yawDeg: number }[] = [
  { id: 0, label: 'SE', sub: '↘', yawDeg: 90 },
  { id: 1, label: 'SW', sub: '↙', yawDeg: 0 },
  { id: 2, label: 'NE', sub: '↗', yawDeg: 180 },
  { id: 3, label: 'NW', sub: '↖', yawDeg: -90 },
];

/**
 * 8-direction bake ring (45° steps), rotational order starting SE.
 * Even indices (0,2,4,6) coincide with the game's 4 FacingAngles; odd indices
 * (S/W/N/E) are the interpolated smooth directions between game quadrants.
 * gameAngle maps each dir8 to the nearest game quadrant (vectorToIsoAngle).
 */
export type VoxelDir8 = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
export interface VoxelDir8Def { id: VoxelDir8; label: string; sub: string; yawDeg: number; gameAngle: VoxelAngleId }
export const VOXEL_8_ANGLES: VoxelDir8Def[] = [
  { id: 0, label: 'SE', sub: '↘', yawDeg: 90, gameAngle: 0 },
  { id: 1, label: 'S', sub: '↓', yawDeg: 45, gameAngle: 0 },
  { id: 2, label: 'SW', sub: '↙', yawDeg: 0, gameAngle: 1 },
  { id: 3, label: 'W', sub: '←', yawDeg: -45, gameAngle: 1 },
  { id: 4, label: 'NW', sub: '↖', yawDeg: -90, gameAngle: 3 },
  { id: 5, label: 'N', sub: '↑', yawDeg: -135, gameAngle: 2 },
  { id: 6, label: 'NE', sub: '↗', yawDeg: 180, gameAngle: 2 },
  { id: 7, label: 'E', sub: '→', yawDeg: 135, gameAngle: 0 },
];
/** Canonical dir8 index for each game FacingAngle: 0→0(SE), 1→2(SW), 2→6(NE), 3→4(NW). */
export const GAME_TO_DIR8: Record<VoxelAngleId, VoxelDir8> = { 0: 0, 1: 2, 2: 6, 3: 4 };
