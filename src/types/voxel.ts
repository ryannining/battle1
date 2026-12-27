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

/** [timeRatio 0..1, [rotX,rotY,rotZ degrees], [posOffset dx,dy,dz] optional, visible optional] */
export type VoxelKeyframe = [number, VoxelVec3, VoxelVec3?, (boolean | { visible?: boolean })?];

export function isVoxelKeyframeVisible(k: VoxelKeyframe | readonly unknown[] | undefined | null): boolean {
  if (!Array.isArray(k) || k.length < 4) return true;
  const v = k[3];
  if (v === false) return false;
  if (v && typeof v === 'object' && (v as { visible?: unknown }).visible === false) return false;
  return true;
}

export interface VoxelAnimClip {
  duration: number; // seconds
  loop: boolean;
  tracks: Record<string, VoxelKeyframe[]>;
  /** Jumlah frame bake khusus klip ini (1..8). Bila diisi, mengalahkan
   *  default unit/artileri dan setting kategori (framesUnit/framesStructure/
   *  framesFlora) — dipakai untuk menghemat atlas. */
  frames?: number;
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
  /** Render model dengan yaw +180° (balik arah hadap) TANPA mengubah data voxel.
   * Dipatuhi semua jalur render: bake Canvas2D (resolveWorldPartTransforms), bake
   * path tracer WebGL (webglPathTracer + voxelPT), dan preview editor. */
  flipFacing180?: boolean;
  palette: Record<string, string>; // single-char key -> #RRGGBB, "0" = empty
  lights?: Record<string, VoxelLightDef>;
  parts: Record<string, VoxelPart>;
  animations: Record<string, VoxelAnimClip>;
}

export const REQUIRED_PARTS = ['pelvis', 'torso', 'head', 'armL', 'armR', 'legL', 'legR'] as const;
export const OPTIONAL_PARTS = ['weaponR', 'shieldL', 'backpack', 'tail'] as const;
export const REQUIRED_ANIMS = ['rest', 'move', 'attack', 'death'] as const;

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
  /** Directional key sun intensity multiplier (0..2.0, default 1.35 = PT file). */
  sunIntensity: number;
  /** Sky-dome & bounce ambient intensity multiplier (0..2.0, default 0.95 = PT file). */
  ambientIntensity: number;
  /** Number of sky-dome AO hemisphere rays per surface face (0..32, default 16 = PT file; PT uses it as SPP, CPU dome caps at 16). */
  aoRays: number;
  /** Reuse per-voxel sky-dome AO across all 8 bake directions (default true). OFF re-traces the dome rays per direction, exactly like before the cache. */
  shareSkyVis: boolean;
  /** Max supersampling factor before downsample (1 = 1:1 game resolution / fastest, 2..4 = AA, default 3). */
  maxSupersample: number;
  /** Apply alpha-safe 3x3 unsharp sharpen kernel before downsampling (when supersample > 1). */
  sharpen: boolean;
  /** Display gamma correction applied to shaded colors (0.5..2.2, default 1.15 = PT file). */
  gamma: number;
  /** Sun horizontal azimuth angle in degrees (0..360, default 180 = PT file). */
  sunAzimuth: number;
  /** Sun elevation angle above horizon in degrees (15..85, default 30 = PT file). */
  sunElevation: number;
  /** Kept building height fraction when breached/collapsed (0.12..0.75, default 0.34). */
  ruinHeightRatio: number;
  /** Kept wall/gate height fraction when breached/collapsed (0.08..0.60, default 0.22). */
  wallRuinHeightRatio: number;
  /** Rubble scatter radius multiplier relative to footprint span (0.05..0.40, default 0.16). */
  ruinSpread: number;
  /** Soot/char scorch mark intensity on collapsed edges & rubble (0..1, default 0.35). */
  ruinScorch: number;
  /** Berapa lapisan voxel terbawah yang dibuang saat voxelisasi flora besar
   *  (akar mengambang). 0 = jangan crop (rumput kecil aman), default 2. */
  floraCropVox: number;
  /** Resolusi voxelisasi versi HANCUR (multiplier ppv, 0.1..1, default 0.3):
   *  0.3 = voxelize ulang pada grid ~33cm sebelum collapse — bangunan berat
   *  tetap ringan. 1 = resolusi penuh. Dipakai preview & baking. */
  ruinVoxelPpv: number;
  /** Resolusi bake atlas per kategori (texel per voxel, Ryan 20 Des 2026 — bisa
   *  disetting di jendela Tema & Benteng, BUKAN hardcode): Bangunan 0.5..2 (default 1),
   *  Flora Fauna 0.5..2 (default 1), Karakter 0.5..2 (default 2), Bayangan 0.2..1 (default 0.5). */
  ppvBuilding: number;
  ppvFlora: number;
  ppvCharacter: number;
  ppvShadow: number;
  /** Jumlah frame bake per klip animasi (Ryan 22 Des 2026 — slider di panel bake
   *  tema, 1..8): Unit default 4 (rest/move/attack), Bangunan default 2 (kedip
   *  lampu), Flora default 4 (sway pohon — di-resample ke 8 key game). */
  framesUnit: number;
  framesStructure: number;
  framesFlora: number;
  /** Offset fase sampling animasi (0..1 siklus, default 0) — dipakai untuk
   *  memilih 2 frame loop (walk fauna: pose langkah kiri/kanan). Diatur dari
   *  Battleforge (preview) dan tersimpan di bakeSettings tema. */
  phaseOffset: number;
  /** Override jumlah frame per klip (1..8), kunci `${registryId}:${anim}`,
   *  mis. `siege.heavy_artillery:move: 2`. Mengalahkan `clip.frames` dan
   *  setting kategori. Hanya ada bila diisi (tidak mengotori tema lama). */
  clipFrames?: Record<string, number>;
}

export const DEFAULT_VOXEL_BAKE_SETTINGS: VoxelBakeSettings = {
  sunIntensity: 1.35,
  ambientIntensity: 0.95,
  aoRays: 16,
  shareSkyVis: true,
  maxSupersample: 3,
  sharpen: true,
  gamma: 1.15,
  sunAzimuth: 180,
  sunElevation: 30,
  ruinHeightRatio: 0.34,
  wallRuinHeightRatio: 0.22,
  ruinSpread: 0.16,
  ruinScorch: 0.35,
  floraCropVox: 2,
  ruinVoxelPpv: 0.3,
  ppvBuilding: 1,
  ppvFlora: 1,
  ppvCharacter: 2,
  ppvShadow: 0.5,
  framesUnit: 4,
  framesStructure: 2,
  framesFlora: 4,
  phaseOffset: 0,
};

export function normalizeVoxelBakeSettings(raw?: Partial<VoxelBakeSettings> | null): VoxelBakeSettings {
  const clamp = (v: unknown, def: number, min: number, max: number) => {
    const n = typeof v === 'number' && Number.isFinite(v) ? v : def;
    return Math.max(min, Math.min(max, n));
  };
  const clipFrames = normalizeClipFramesMap(raw?.clipFrames);
  return {
    sunIntensity: Math.round(clamp(raw?.sunIntensity, DEFAULT_VOXEL_BAKE_SETTINGS.sunIntensity, 0, 2) * 100) / 100,
    ambientIntensity: Math.round(clamp(raw?.ambientIntensity, DEFAULT_VOXEL_BAKE_SETTINGS.ambientIntensity, 0, 2) * 100) / 100,
    aoRays: Math.round(clamp(raw?.aoRays, DEFAULT_VOXEL_BAKE_SETTINGS.aoRays, 0, 32)),
    shareSkyVis: true,
    maxSupersample: Math.round(clamp(raw?.maxSupersample, DEFAULT_VOXEL_BAKE_SETTINGS.maxSupersample, 1, 4)),
    sharpen: typeof raw?.sharpen === 'boolean' ? raw.sharpen : DEFAULT_VOXEL_BAKE_SETTINGS.sharpen,
    gamma: Math.round(clamp(raw?.gamma, DEFAULT_VOXEL_BAKE_SETTINGS.gamma, 0.5, 2.2) * 100) / 100,
    sunAzimuth: Math.round(clamp(raw?.sunAzimuth, DEFAULT_VOXEL_BAKE_SETTINGS.sunAzimuth, 0, 360)),
    sunElevation: Math.round(clamp(raw?.sunElevation, DEFAULT_VOXEL_BAKE_SETTINGS.sunElevation, 15, 85)),
    ruinHeightRatio: Math.round(clamp(raw?.ruinHeightRatio, DEFAULT_VOXEL_BAKE_SETTINGS.ruinHeightRatio, 0.12, 0.75) * 100) / 100,
    wallRuinHeightRatio: Math.round(clamp(raw?.wallRuinHeightRatio, DEFAULT_VOXEL_BAKE_SETTINGS.wallRuinHeightRatio, 0.08, 0.6) * 100) / 100,
    ruinSpread: Math.round(clamp(raw?.ruinSpread, DEFAULT_VOXEL_BAKE_SETTINGS.ruinSpread, 0.05, 0.4) * 100) / 100,
    ruinScorch: Math.round(clamp(raw?.ruinScorch, DEFAULT_VOXEL_BAKE_SETTINGS.ruinScorch, 0, 1) * 100) / 100,
    floraCropVox: Math.round(clamp(raw?.floraCropVox, DEFAULT_VOXEL_BAKE_SETTINGS.floraCropVox, 0, 8)),
    ruinVoxelPpv: Math.round(clamp(raw?.ruinVoxelPpv, DEFAULT_VOXEL_BAKE_SETTINGS.ruinVoxelPpv, 0.1, 1) * 100) / 100,
    ppvBuilding: Math.round(clamp(raw?.ppvBuilding, DEFAULT_VOXEL_BAKE_SETTINGS.ppvBuilding, 0.5, 2) * 20) / 20,
    ppvFlora: Math.round(clamp(raw?.ppvFlora, DEFAULT_VOXEL_BAKE_SETTINGS.ppvFlora, 0.5, 2) * 20) / 20,
    ppvCharacter: Math.round(clamp(raw?.ppvCharacter, DEFAULT_VOXEL_BAKE_SETTINGS.ppvCharacter, 0.5, 2) * 20) / 20,
    ppvShadow: Math.round(clamp(raw?.ppvShadow, DEFAULT_VOXEL_BAKE_SETTINGS.ppvShadow, 0.2, 1) * 20) / 20,
    framesUnit: Math.round(clamp(raw?.framesUnit, DEFAULT_VOXEL_BAKE_SETTINGS.framesUnit, 1, 8)),
    framesStructure: Math.round(clamp(raw?.framesStructure, DEFAULT_VOXEL_BAKE_SETTINGS.framesStructure, 1, 8)),
    framesFlora: Math.round(clamp(raw?.framesFlora, DEFAULT_VOXEL_BAKE_SETTINGS.framesFlora, 1, 8)),
    phaseOffset: Math.round(clamp(raw?.phaseOffset, DEFAULT_VOXEL_BAKE_SETTINGS.phaseOffset, 0, 1) * 100) / 100,
    ...(clipFrames ? { clipFrames } : {}),
  };
}

/** Normalisasi map override frame klip (kunci `regId:anim`, nilai 1..8). */
export function normalizeClipFramesMap(
  raw: unknown,
): Record<string, number> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^[\w.-]+:[\w-]+$/.test(k)) continue;
    const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : NaN;
    if (!Number.isFinite(n)) continue;
    out[k] = Math.max(1, Math.min(8, n));
  }
  return Object.keys(out).length ? out : undefined;
}

/** Default frame bake per klip (Ryan 24 Des 2026): unit biasa rest 2, move 4,
 *  attack 4, death 3; artileri rest 1, move 4, attack 4. Dipakai bila aset
 *  tidak punya clip.frames dan tema tidak override `clipFrames`. */
export const DEFAULT_UNIT_CLIP_FRAMES: Readonly<Record<string, number>> = {
  rest: 2,
  move: 4,
  attack: 4,
  death: 3,
};
export const DEFAULT_ARTILLERY_CLIP_FRAMES: Readonly<Record<string, number>> = {
  rest: 1,
  move: 4,
  attack: 4,
};
const ARTILLERY_REGISTRY_IDS = new Set(['siege.heavy_artillery', 'siege.direct_artillery']);

/** Default frame per klip untuk aset ini; undefined = pakai fallback kategori. */
export function defaultClipFrameFor(
  kind: string | undefined,
  registryId: string | undefined,
  anim: string,
): number | undefined {
  const id = registryId ?? '';
  if (ARTILLERY_REGISTRY_IDS.has(id)) return DEFAULT_ARTILLERY_CLIP_FRAMES[anim];
  if (kind === 'character' || id.startsWith('char.') || id === 'support.field_medic') {
    return DEFAULT_UNIT_CLIP_FRAMES[anim];
  }
  return undefined;
}

/** Jumlah frame efektif satu klip: override tema > clip.frames > default unit/
 *  artileri > default kategori (1..8). */
export function resolveClipFrameCount(
  clip: { frames?: number } | undefined | null,
  fallback: number,
  override?: number,
  defaultFrames?: number,
): number {
  const pick = typeof override === 'number' && Number.isFinite(override)
    ? override
    : typeof clip?.frames === 'number' && Number.isFinite(clip.frames)
      ? clip.frames
      : typeof defaultFrames === 'number' && Number.isFinite(defaultFrames)
        ? defaultFrames
        : fallback;
  return Math.max(1, Math.min(8, Math.round(pick)));
}

/** Kategori aset untuk ppv bake atlas (Ryan 20 Des 2026 — 4 slider di Tema & Benteng). */
export type AtlasPpvCategory = 'building' | 'flora' | 'character' | 'shadow';

/** Slot game -> kategori ppv: unit/siege = Karakter, structure/wall = Bangunan,
 *  tree/scatter (pohon, rumput, batu, fauna) = Flora Fauna, sisanya Bangunan. */
export function atlasPpvCategoryForSlot(slot?: VoxelGameSlot | null, defKind?: string): AtlasPpvCategory {
  if (!slot) return 'building';
  if (slot.kind === 'unit' || slot.kind === 'siege') return 'character';
  if (slot.kind === 'structure' || defKind === 'wall') return 'building';
  if (slot.kind === 'tree' || slot.kind === 'scatter') return 'flora';
  return 'building';
}

/** ppv satu kategori dari bake settings tema (sudah dinormalisasi). */
export function atlasPpvForCategory(bs: Pick<VoxelBakeSettings, 'ppvBuilding' | 'ppvFlora' | 'ppvCharacter' | 'ppvShadow'>, category: AtlasPpvCategory): number {
  if (category === 'character') return bs.ppvCharacter;
  if (category === 'flora') return bs.ppvFlora;
  if (category === 'shadow') return bs.ppvShadow;
  return bs.ppvBuilding;
}

/** voxelCm voxelisasi HANCUR mengikuti `ruinVoxelPpv` (PLAN-VOXELIZER-CEPAT Fase 1b):
 *  0.5 -> 20cm (contoh Ryan), 0.3 -> 30cm, 1 -> 10cm (penuh). Selalu kelipatan
 *  10cm supaya hasil collapse bisa di-upsample balik ke grid 10cm dengan faktor
 *  bulat (ukuran dunia tetap benar — renderer menghitung ukuran dari jumlah
 *  voxel x 0,1 m dan TIDAK membaca voxelCm). */
export function ruinVoxelCm(bs: Pick<VoxelBakeSettings, 'ruinVoxelPpv'>): number {
  const mult = Math.max(0.1, Math.min(1, bs.ruinVoxelPpv));
  return 10 * Math.max(1, Math.round(1 / mult));
}

/** ppv satu slot game dari bake settings tema. */
export function atlasPpvForSlot(bs: Pick<VoxelBakeSettings, 'ppvBuilding' | 'ppvFlora' | 'ppvCharacter' | 'ppvShadow'>, slot?: VoxelGameSlot | null, defKind?: string): number {
  return atlasPpvForCategory(bs, atlasPpvCategoryForSlot(slot, defKind));
}

/**
 * PT-only bake settings (from the WebGL2 path tracer demo, testrender_testrender.html).
 * Stored per-theme alongside VoxelBakeSettings (`ptBakeSettings` in theme JSON and
 * per-theme localStorage), with global key `battle1_pt_bake_v1` as fallback.
 * SPP is NOT a separate field: the PT renderer uses theme `aoRays` as SPP
 * (aoMode 'ray' => clamp(aoRays || 16, 1, 128)).
 */
export interface VoxelPTBakeSettings {
  /** AO mode: 'ray' = path-traced dome AO, 'analytic' = cheap analytic AO, 'off' = no AO. */
  aoMode: 'ray' | 'analytic' | 'off';
  /** Shadow mode: 'dome' = dome-light shadows, 'sun' = sun-only shadows. */
  shadowMode: 'dome' | 'sun';
  /** Max ray travel distance for dome lights (1..64, default 18). */
  maxDomeDist: number;
  /** Soft shadows (penumbra) on/off. */
  softShadows: boolean;
  /** Sun penumbra size (0..0.2, default 0.045). Only used when softShadows is on. */
  sunSoftness: number;
  /** GI bounces (1..3, default 2). */
  giBounces: number;
  /** GI intensity multiplier (0..2, default 0.85). */
  giStrength: number;
  /** Pengali kegelapan ground shadow (0.2..3, default 1). */
  shadowDarkness: number;
  /** Lantern/emissive lights contribute to GI. */
  emissiveGI: boolean;
  /** Specular highlight strength (0..1, default 0.35). */
  specularStrength: number;
  /** Ground (terrain) bounce light strength in % (0..100, default 100). */
  groundBounceStrength: number;
  /** A-trous denoise after the PT passes (only in ray mode). */
  denoise: boolean;
  /** Tone mapping in the post pass: 'aces' or 'classic'. */
  toneMap: 'aces' | 'classic';
  /** Downsample filter: always 'lanczos'. */
  aaFilter: 'lanczos' | 'box' | 'bilinear';
  /** Bake renderer: always 'webgl2' path tracer. */
  renderer: 'webgl2' | 'canvas2d';
  /** Voxels per pixel at fit scale: 0 = auto-fit (min 1px), 1..4 = fixed. */
  voxelScale: number;
  /** Enable full GPU triangle Path Tracing for V4 polygon themes (legacy alias for v4RenderMode === 'v4_pt'). */
  v4UsePT?: boolean;
  /** Render/bake pipeline for V4 themes: 'v4_fast' (ShadowMap PCF), 'v4_pt' (Triangle PT), or 'v4_voxel' (voxelize into proven Voxel PT pipeline). */
  v4RenderMode?: 'v4_fast' | 'v4_pt' | 'v4_voxel';
  /**
   * Greedy meshing pada mode V4 → Voxelized (port voxelgenerator3 `meshFromVoxel`):
   * gabungkan face voxel se-warna se-plan jadi quad besar, lalu render/bake
   * lewat Triangle PT V4 dengan mesh itu (jauh lebih sedikit primitif).
   * false = jalur voxel per-voxel yang lama.
   */
  v4GreedyMesh?: boolean;
  /** ===== V4 PT BVH & optimasi (port voxelgenerator-v4-bvh — panel popup V4 renderer) ===== */
  /** Aktifkan jalur BVH stackless (false = brute-force O(N) legacy). */
  ptBvhEnabled: boolean;
  /** Split method BVH: 'sah' (trace terbaik) / 'mid' (build tercepat). */
  ptBvhSplit: 'sah' | 'mid';
  /** Triangle per leaf BVH (1..8). */
  ptBvhLeafSize: number;
  /** 3-texel bit-pack triangle (48B/tri, albedo RGB di-pack 1 float). */
  ptPack3Texels: boolean;
  /** Progressive ping-pong accumulation (SPP dibagi beberapa pass). */
  ptProgressive: boolean;
  /** SPP per pass saat progressive (1..16). */
  ptSppPerPass: number;
  /** QMC R2 low-discrepancy sampling (vs hash RNG). */
  ptQmcR2: boolean;
  /** Russian Roulette bounce termination. */
  ptRussianRoulette: boolean;
  /** À-trous wavelet denoise 4-pass (vs bilateral 5×5). */
  ptAtrous: boolean;
  /** Shadow anyHit early-out (false = closest-hit penuh untuk shadow ray). */
  ptShadowAnyHit: boolean;
  /** Kualitas kompilasi mesh: 'full' (Asli, 100% segmen), 'balanced' (Ringan, 72%), 'lowest' (Lowest, 45%). */
  ptMeshQuality: 'full' | 'balanced' | 'lowest';
  /** GShadow (sheet bayangan terpisah) dari Path Tracer, bukan PCF/raymarch.
   *  true = bayangan tanah dirender PT (sama dengan preview combined). */
  gshadowPT?: boolean;
}

export const DEFAULT_VOXEL_PT_BAKE_SETTINGS: VoxelPTBakeSettings = {
  aoMode: 'ray',
  shadowMode: 'dome',
  maxDomeDist: 18,
  softShadows: true,
  sunSoftness: 0.045,
  giBounces: 2,
  giStrength: 0.85,
  shadowDarkness: 1,
  emissiveGI: true,
  specularStrength: 0.35,
  groundBounceStrength: 100,
  denoise: true,
  toneMap: 'aces',
  aaFilter: 'lanczos',
  renderer: 'webgl2',
  voxelScale: 1,
  v4UsePT: false,
  v4RenderMode: 'v4_fast',
  v4GreedyMesh: true,
  ptBvhEnabled: true,
  ptBvhSplit: 'sah',
  ptBvhLeafSize: 2,
  ptPack3Texels: true,
  ptProgressive: true,
  ptSppPerPass: 4,
  ptQmcR2: true,
  ptRussianRoulette: true,
  ptAtrous: true,
  ptShadowAnyHit: true,
  ptMeshQuality: 'full',
  gshadowPT: true,
};

export function normalizeVoxelPTBakeSettings(raw?: Partial<VoxelPTBakeSettings> | null): VoxelPTBakeSettings {
  const d = DEFAULT_VOXEL_PT_BAKE_SETTINGS;
  const clamp = (v: unknown, def: number, min: number, max: number) => {
    const n = typeof v === 'number' && Number.isFinite(v) ? v : def;
    return Math.max(min, Math.min(max, n));
  };
  const oneOf = <T extends string>(v: unknown, def: T, allowed: readonly T[]): T =>
    typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : def;
  return {
    aoMode: oneOf(raw?.aoMode, d.aoMode, ['ray', 'analytic', 'off'] as const),
    shadowMode: oneOf(raw?.shadowMode, d.shadowMode, ['dome', 'sun'] as const),
    maxDomeDist: Math.round(clamp(raw?.maxDomeDist, d.maxDomeDist, 1, 64)),
    softShadows: typeof raw?.softShadows === 'boolean' ? raw.softShadows : d.softShadows,
    sunSoftness: Math.round(clamp(raw?.sunSoftness, d.sunSoftness, 0, 0.2) * 1000) / 1000,
    giBounces: Math.round(clamp(raw?.giBounces, d.giBounces, 1, 3)),
    giStrength: Math.round(clamp(raw?.giStrength, d.giStrength, 0, 2) * 100) / 100,
    shadowDarkness: Math.round(clamp(raw?.shadowDarkness, d.shadowDarkness, 0.2, 3) * 100) / 100,
    emissiveGI: typeof raw?.emissiveGI === 'boolean' ? raw.emissiveGI : d.emissiveGI,
    specularStrength: Math.round(clamp(raw?.specularStrength, d.specularStrength, 0, 1) * 100) / 100,
    groundBounceStrength: Math.round(clamp(raw?.groundBounceStrength, d.groundBounceStrength, 0, 100)),
    denoise: typeof raw?.denoise === 'boolean' ? raw.denoise : d.denoise,
    toneMap: oneOf(raw?.toneMap, d.toneMap, ['aces', 'classic'] as const),
    aaFilter: 'lanczos',
    renderer: 'webgl2',
    voxelScale: Math.round(clamp(raw?.voxelScale, d.voxelScale, 0, 4)),
    v4UsePT: typeof raw?.v4UsePT === 'boolean' ? raw.v4UsePT : (raw?.v4RenderMode === 'v4_pt'),
    v4RenderMode: oneOf(
      raw?.v4RenderMode ?? (raw?.v4UsePT ? 'v4_pt' : 'v4_fast'),
      d.v4RenderMode ?? 'v4_fast',
      ['v4_fast', 'v4_pt', 'v4_voxel'] as const,
    ),
    v4GreedyMesh: typeof raw?.v4GreedyMesh === 'boolean' ? raw.v4GreedyMesh : d.v4GreedyMesh,
    ptBvhEnabled: typeof raw?.ptBvhEnabled === 'boolean' ? raw.ptBvhEnabled : d.ptBvhEnabled,
    ptBvhSplit: oneOf(raw?.ptBvhSplit, d.ptBvhSplit, ['sah', 'mid'] as const),
    ptBvhLeafSize: Math.round(clamp(raw?.ptBvhLeafSize, d.ptBvhLeafSize, 1, 8)),
    ptPack3Texels: typeof raw?.ptPack3Texels === 'boolean' ? raw.ptPack3Texels : d.ptPack3Texels,
    ptProgressive: typeof raw?.ptProgressive === 'boolean' ? raw.ptProgressive : d.ptProgressive,
    ptSppPerPass: Math.round(clamp(raw?.ptSppPerPass, d.ptSppPerPass, 1, 16)),
    ptQmcR2: typeof raw?.ptQmcR2 === 'boolean' ? raw.ptQmcR2 : d.ptQmcR2,
    ptRussianRoulette: typeof raw?.ptRussianRoulette === 'boolean' ? raw.ptRussianRoulette : d.ptRussianRoulette,
    ptAtrous: typeof raw?.ptAtrous === 'boolean' ? raw.ptAtrous : d.ptAtrous,
    ptShadowAnyHit: typeof raw?.ptShadowAnyHit === 'boolean' ? raw.ptShadowAnyHit : d.ptShadowAnyHit,
    ptMeshQuality: oneOf(raw?.ptMeshQuality, d.ptMeshQuality, ['full', 'balanced', 'lowest'] as const),
    gshadowPT: typeof raw?.gshadowPT === 'boolean' ? raw.gshadowPT : (d.gshadowPT ?? true),
  };
}

export function getSunVectorFromBake(bs: Pick<VoxelBakeSettings, 'sunAzimuth' | 'sunElevation'>): [number, number, number] {
  const azRad = (bs.sunAzimuth * Math.PI) / 180;
  const elRad = (bs.sunElevation * Math.PI) / 180;
  const cosEl = Math.cos(elRad);
  return [cosEl * Math.cos(azRad), Math.sin(elRad), cosEl * Math.sin(azRad)];
}

/**
 * Perkiraan luas atlas (%) untuk ppv slider tertentu, dihitung dari manifest
 * atlas yang sedang dipakai (rect w/h + ppv per rect). Kategori dari prefix
 * key: gshadow_ = Bayangan, struct_ = Bangunan, tree_ atau scatter_ = Flora
 * Fauna, sisanya = Karakter. Dipakai UI Tema & Benteng (live) dan harness.
 * BUKAN simulasi shelf packing — shelf bisa tetap meluber walau luas < 100%
 * (Romance default 99.1% luas tapi shelf gagal); luas > 100% pasti tidak muat.
 */
export function estimateAtlasAreaPct(
  rects: Record<string, { w: number; h: number; ppv?: number }> | null | undefined,
  bs: Pick<VoxelBakeSettings, 'ppvBuilding' | 'ppvFlora' | 'ppvCharacter' | 'ppvShadow'>,
  manifestPpv?: number | null,
  atlasSize = 4096,
): number | null {
  if (!rects) return null;
  let area = 0;
  for (const [key, r] of Object.entries(rects)) {
    const eff = r.ppv || manifestPpv || 1;
    const target = key.startsWith('gshadow_')
      ? bs.ppvShadow
      : key.startsWith('struct_')
        ? bs.ppvBuilding
        : key.startsWith('tree_') || key.startsWith('scatter_')
          ? bs.ppvFlora
          : bs.ppvCharacter;
    const f = target / eff;
    area += r.w * f * (r.h * f);
  }
  return (area / (atlasSize * atlasSize)) * 100;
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
    na.ruinScorch === nb.ruinScorch &&
    na.floraCropVox === nb.floraCropVox &&
    na.ppvBuilding === nb.ppvBuilding &&
    na.ppvFlora === nb.ppvFlora &&
    na.ppvCharacter === nb.ppvCharacter &&
    na.ppvShadow === nb.ppvShadow &&
    JSON.stringify(na.clipFrames ?? {}) === JSON.stringify(nb.clipFrames ?? {})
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
