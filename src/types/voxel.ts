// Voxel character spec (gemini-code-1797313514678.md): 1 voxel = 0.1m, max 20 tall.
// Coordinate: right-handed Y-up, +X = character left, +Z = forward, ground y=0.

export type VoxelVec3 = [number, number, number];

export interface VoxelPart {
  size: VoxelVec3; // [sx, sy, sz] integer local bounding box
  pivot: VoxelVec3; // joint origin, world voxel coords
  offset: VoxelVec3; // local (0,0,0) corner in world voxel coords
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
