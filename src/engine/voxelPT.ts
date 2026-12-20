// voxelPT.ts — WebGL2 path-tracing bake renderer, ported from
// testrender_testrender.html (Gemini's WebGL2 path tracer: G-buffer +
// path-trace passes + A-trous denoise + post).
//
// The code was de-minified, renamed for readability and typed. Renderer BEHAVIOUR is
// preserved exactly: the GLSL shaders in ./voxelPTShaders.ts are byte-identical to the
// demo (verified by sha256 against testrender_testrender.html). Two deliberate additions only:
//   1. bake() accepts an optional frameOverride + timeSec override (the atlas path
//      needs shared framing across jobs and the engine's own clip timing).
//   2. bake() also returns a 1x depth canvas, read back from the G-buffer and encoded
//      exactly like the CPU bake (enc = clamp(round(128 + z*(127/96)), 1, 255)), so the
//      atlas keeps writing its depth PNG + depthThemeUpdatedAt marker.
// The demo's Canvas2D fallback (Ye) is NOT ported: the engine's own CPU rasterizer
// (rasterizeVoxelBakeToCanvas) is the fallback instead.
// NOTE: shareSkyVis (Cache AO) is a CPU-path-only setting — the PT renderer ignores it.

import type {
  VoxelBakeSettings,
  VoxelCharacter,
  VoxelKeyframe,
  VoxelPart,
  VoxelPTBakeSettings,
} from '../types/voxel';
import {
  PT_DENOISE_FS,
  PT_DOWNSAMPLE_FS,
  PT_FULLSCREEN_VS,
  PT_GBUF_GROUND_FS,
  PT_GBUF_GROUND_VS,
  PT_GBUF_VOXEL_FS,
  PT_GBUF_VOXEL_VS,
  PT_PATHTRACE_FS,
  PT_POST_FS,
} from './voxelPTShaders';
import { normalizeThemeTerrainPalette, type TerrainColorKey, type ThemeTerrainPalette } from '../lib/voxelThemes';

/** Isometric view direction, identical to the CPU bake (src/engine/voxel.ts VIEW). */
export const PT_VIEW: [number, number, number] = [0.6325, 0.4472, 0.6325];

/** The 8 bake directions, same ids/yaw as the engine's VOXEL_8_ANGLES. */
export const PT_8_ANGLES = [
  { id: 'se', label: 'SE', yawDeg: 90 },
  { id: 's', label: 'S', yawDeg: 45 },
  { id: 'sw', label: 'SW', yawDeg: 0 },
  { id: 'w', label: 'W', yawDeg: -45 },
  { id: 'nw', label: 'NW', yawDeg: -90 },
  { id: 'n', label: 'N', yawDeg: -135 },
  { id: 'ne', label: 'NE', yawDeg: 180 },
  { id: 'e', label: 'E', yawDeg: 135 },
] as const;

export type PTVec3 = [number, number, number];
export type PTMat3 = number[]; // row-major 3x3

/** Theme bake settings + PT-only settings, merged — everything bake() reads. */
export type PTRenderSettings = VoxelBakeSettings & VoxelPTBakeSettings & {
  /** Theme terrain colours; ground bounce uses a representative ground mix. */
  terrainPalette?: ThemeTerrainPalette;
};

/** Ground-plane reflectance used for the path-traced ground bounce. */
export const PT_GROUND_REFLECTANCE = 0.30;

/** Ground bounce reaches at most this many voxels beyond the asset footprint. */
export const PT_GROUND_BOUNCE_RANGE = 3;

// Representative land coverage weights for the single-colour ground bounce.
const PT_GROUND_BOUNCE_MIX: readonly (readonly [TerrainColorKey, number])[] = [
  ['soilDry', 0.28],
  ['soilRich', 0.16],
  ['grassPrimary', 0.22],
  ['grassSecondary', 0.13],
  ['roadDirt', 0.09],
  ['stonePaver', 0.08],
  ['cliffStone', 0.04],
];

/** Average terrain-palette ground colour in the same 0..1 space as voxel colours. */
export function resolvePTGroundBounceColor(
  palette?: Partial<ThemeTerrainPalette> | null,
): [number, number, number] {
  const p = normalizeThemeTerrainPalette(palette);
  let r = 0;
  let g = 0;
  let b = 0;
  for (const [key, weight] of PT_GROUND_BOUNCE_MIX) {
    const clean = p[key].replace('#', '');
    const rgb = parseInt(clean, 16);
    r += ((rgb >> 16) & 255) * (weight / 255);
    g += ((rgb >> 8) & 255) * (weight / 255);
    b += (rgb & 255) * (weight / 255);
  }
  return [r, g, b];
}

export interface PTPartPrep {
  index: number;
  name: string;
  part: VoxelPart;
  sx: number;
  sy: number;
  sz: number;
  solidCount: number;
  solidX: Uint16Array;
  solidY: Uint16Array;
  solidZ: Uint16Array;
  solidPal: Uint16Array;
  surfCount: number;
  surfX: Uint16Array;
  surfY: Uint16Array;
  surfZ: Uint16Array;
  surfPal: Uint16Array;
  /** 6-bit face mask per surface voxel: +y=1, +z=2, -z=4, +x=8, -x=16, -y=32. */
  surfMask: Uint8Array;
  /** True when neither the part nor any ancestor has an animation track. */
  isStatic: boolean;
  ox0: number;
  oy0: number;
  oz0: number;
}

export interface PreparedPTAsset {
  asset: VoxelCharacter;
  palCount: number;
  palR: Uint8Array;
  palG: Uint8Array;
  palB: Uint8Array;
  palIsLight: Uint8Array;
  palGlow: Float32Array;
  palBlinkOn: Uint16Array;
  palBlinkOff: Uint16Array;
  palSpecular: Float32Array;
  palRoughness: Float32Array;
  partList: PTPartPrep[];
  partsByName: Record<string, PTPartPrep>;
  parentOf: Map<string, string | undefined>;
  totalSurfFaces: number;
  totalSolidVoxels: number;
  /** 2 uints per face: [packed xyz | pal | faceIdx<<12 | partIdx<<15]. */
  packedFaces: Uint32Array;
  faceCount: number;
  hasDynamicParts: boolean;
  animNames: string[];
}

export interface PTPosedPart {
  cp: PTPartPrep;
  /** World rotation (row-major 3x3), yaw already applied. */
  M: PTMat3;
  /** World translation. */
  T: PTVec3;
  /** True when M is an axis-aligned (0/±1) rotation — enables the integer splat path. */
  isExactAxis: boolean;
}

export interface PTVolume {
  bMinX: number;
  bMinY: number;
  bMinZ: number;
  gSx: number;
  gSy: number;
  gSz: number;
  bSx: number;
  bSy: number;
  bSz: number;
  wMinX: number;
  wMaxX: number;
  wMinY: number;
  wMaxY: number;
  wMinZ: number;
  wMaxZ: number;
  voxelPal: Uint8Array;
  brickOcc: Uint8Array;
  lightPositions: Float32Array;
  lightCount: number;
  versionKey: string;
}

/** Isometric bounds + depth range + ground rect, before fit-to-view. */
export interface PTFrameBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minDepth: number;
  maxDepth: number;
  groundMinX: number;
  groundMaxX: number;
  groundMinZ: number;
  groundMaxZ: number;
}

/** Full framing for one bake: bounds + fit scale + origin + output size. */
export interface PTFrame extends PTFrameBounds {
  fitScale: number;
  originX: number;
  groundY: number;
  baseW: number;
  baseH: number;
  /** Fit margin in 1x pixels (demo uses 2; the atlas uses PAD=1). */
  margin: number;
}

export interface PTBakeRequest {
  yawDeg: number;
  frame: number;
  animName: string;
  viewW: number;
  viewH: number;
  settings: PTRenderSettings;
  /** Explicit clip time in seconds. Default: frame/4 * clip duration (demo behaviour). */
  timeSec?: number;
  /** Explicit shared framing (atlas path). Default: auto-fit from Oe. */
  frameOverride?: PTFrame;
  /** 'combined' draws voxels+shadow together; 'none' draws tight voxels only; 'shadowOnly' draws only the ground shadow plane. */
  groundShadowMode?: 'combined' | 'none' | 'shadowOnly';
  shouldCancel?: () => boolean;
  onProgress?: (done: number, total: number) => void;
}

export interface PTBakeStats {
  bakeMs: number;
  gbufferMs: number;
  traceMs: number;
  denoiseMs: number;
  postMs: number;
  faces: number;
  spp: number;
  bounces: number;
  rayCountEst: number;
  lightCount: number;
  spriteW: number;
  spriteH: number;
  ss: number;
  renderer: 'webgl2';
  cacheHit: number;
  cacheMiss: number;
}

export interface PTBakeOutput {
  /** 1x colour canvas (shared scratch canvas — draw it out before the next bake). */
  canvas1x: HTMLCanvasElement;
  /** Lazy SS canvas (post-processed, unpremultiplied). */
  getCanvasSS: () => HTMLCanvasElement;
  /**
   * 1x per-pixel depth canvas, CPU-compatible encoding:
   * enc = clamp(round(128 + z * (127/96)), 1, 255), grayscale, A=255 on voxel
   * pixels, (0,0,0,0) elsewhere (empty + ground). Same scratch-canvas caveat as
   * canvas1x. Null only if the G-buffer readback failed.
   */
  depthCanvas: HTMLCanvasElement | null;
  w1x: number;
  h1x: number;
  wSS: number;
  hSS: number;
  ss: number;
  fitScale: number;
  stats: PTBakeStats;
}

// ---------------------------------------------------------------------------
// Math helpers (verbatim from the demo, renamed)
// ---------------------------------------------------------------------------

export function clampNum(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function mat3Mul(a: PTMat3, b: PTMat3): PTMat3 {
  const out: number[] = new Array(9);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      let s = 0;
      for (let k = 0; k < 3; k++) s += a[r * 3 + k] * b[k * 3 + c];
      out[r * 3 + c] = s;
    }
  }
  return out;
}

/** Euler degrees [rx, ry, rz] -> row-major 3x3 (same convention as the engine). */
export function eulerToMat3(eulerDeg: PTVec3): PTMat3 {
  const [t, s, n] = eulerDeg.map((v) => (v * Math.PI) / 180);
  const r = Math.cos(t);
  const a = Math.sin(t);
  const o = Math.cos(s);
  const i = Math.sin(s);
  const l = Math.cos(n);
  const c = Math.sin(n);
  return [
    o * l,
    -o * c,
    i,
    r * c + a * i * l,
    r * l - a * i * c,
    -a * o,
    a * c - r * i * l,
    a * l + r * i * c,
    r * o,
  ];
}

function mat3Vec(m: PTMat3, v: PTVec3): PTVec3 {
  return [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
  ];
}

function transposeMat3(m: PTMat3): PTMat3 {
  return [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
}

function vecSub(a: PTVec3, b: PTVec3): PTVec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function vecAdd(a: PTVec3, b: PTVec3): PTVec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

/** Isometric projection of a world point: [x - z, (x + z) * 0.5 - y]. */
export function projectIso(p: PTVec3): [number, number] {
  return [p[0] - p[2], (p[0] + p[2]) * 0.5 - p[1]];
}

/** Sun direction from azimuth/elevation degrees. */
export function sunVectorFromAzEl(azimuthDeg: number, elevationDeg: number): PTVec3 {
  const az = (azimuthDeg * Math.PI) / 180;
  const el = (elevationDeg * Math.PI) / 180;
  const c = Math.cos(el);
  return [c * Math.cos(az), Math.sin(el), c * Math.sin(az)];
}

// ---------------------------------------------------------------------------
// Material heuristic + parent resolution (verbatim from the demo)
// ---------------------------------------------------------------------------

/** Specular/roughness guess from a palette colour (non-light voxels only). */
export function specularRoughness(
  r: number,
  g: number,
  b: number,
  isLight: boolean,
): { spec: number; rough: number } {
  if (isLight) return { spec: 0, rough: 1 };
  const e = r / 255;
  const t = g / 255;
  const s = b / 255;
  const a = Math.max(e, t, s);
  const f = Math.min(e, t, s);
  const u = a > 1e-4 ? (a - f) / a : 0;
  return e > 0.72 && t > 0.5 && s < 0.55 && u > 0.35
    ? { spec: 0.75, rough: 0.24 }
    : (t > 0.35 && u > 0.25) || (s > 0.42 && u > 0.2) || (e > 0.55 && t < 0.25 && s < 0.25)
      ? { spec: 0.38, rough: 0.38 }
      : { spec: 0.08, rough: 0.85 };
}

/** Fallback parent candidates per part name (used when no explicit parent field). */
const PARENT_CANDIDATES: Record<string, string[]> = {
  pelvis: ['horseBody'],
  torso: ['pelvis', 'horseBody'],
  neck: ['torso', 'body'],
  head: ['torso', 'neck', 'body'],
  flag: ['torso', 'horseBody'],
  armL: ['torso', 'body'],
  armR: ['torso', 'body'],
};

/** Resolve a part's parent: explicit `parent` field first, else the fallback table. */
export function resolveParentName(
  partName: string,
  parts: Record<string, VoxelPart>,
): string | undefined {
  const part = parts[partName];
  if (!part) return undefined;
  if (part.parent !== undefined) {
    const e = String(part.parent).trim();
    if (!e || e === 'none' || e === 'root') return undefined;
    return e !== partName && parts[e] ? e : undefined;
  }
  const candidates = PARENT_CANDIDATES[partName];
  if (candidates) {
    for (const e of candidates) if (e !== partName && parts[e]) return e;
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Asset preparation (Ce in the demo) — same raw VoxelCharacter as the engine
// ---------------------------------------------------------------------------

const preparedCache = new WeakMap<VoxelCharacter, PreparedPTAsset>();

/**
 * Prepare a raw VoxelCharacter for the PT renderer: palette arrays, per-part
 * solid/surface voxel lists with 6-bit face masks, and the packed face buffer
 * the G-buffer vertex shader draws instanced. Cached per asset object.
 */
export function preparePTAsset(char: VoxelCharacter): PreparedPTAsset {
  const cached = preparedCache.get(char);
  if (cached) return cached;

  const palIndex = new Int16Array(65536).fill(-1);
  const palR: number[] = [];
  const palG: number[] = [];
  const palB: number[] = [];
  const palIsLight: number[] = [];
  const palGlow: number[] = [];
  const palBlinkOn: number[] = [];
  const palBlinkOff: number[] = [];
  const palSpecular: number[] = [];
  const palRoughness: number[] = [];
  const lights = char.lights || {};
  for (const [key, hex] of Object.entries(char.palette || {})) {
    if (key === '0' || !/^#[0-9a-fA-F]{6}$/.test(hex)) continue;
    const code = key.charCodeAt(0);
    const idx = palR.length;
    palIndex[code] = idx;
    const rgb = parseInt(hex.slice(1), 16);
    const r = (rgb >> 16) & 255;
    const g = (rgb >> 8) & 255;
    const b = rgb & 255;
    palR.push(r);
    palG.push(g);
    palB.push(b);
    const light = lights[key];
    if (light) {
      palIsLight.push(1);
      palGlow.push(light.glow || 1.5);
      palBlinkOn.push(light.blink ? light.blink[0] : 1);
      palBlinkOff.push(light.blink ? light.blink[1] : 0);
      palSpecular.push(0);
      palRoughness.push(1);
    } else {
      palIsLight.push(0);
      palGlow.push(0);
      palBlinkOn.push(1);
      palBlinkOff.push(0);
      const { spec, rough } = specularRoughness(r, g, b, false);
      palSpecular.push(spec);
      palRoughness.push(rough);
    }
  }

  const parts = char.parts || {};
  const parentOf = new Map<string, string | undefined>();
  for (const name of Object.keys(parts)) parentOf.set(name, resolveParentName(name, parts));

  const clips = Object.values(char.animations || {});
  const hasAnimMotion = (partName: string): boolean => {
    for (const clip of clips) {
      const track = clip.tracks && clip.tracks[partName];
      if (!track || !track.length) continue;
      for (const key of track) {
        const rot = key[1];
        const pos = key[2];
        if (
          (rot && (rot[0] !== 0 || rot[1] !== 0 || rot[2] !== 0)) ||
          (pos && (pos[0] !== 0 || pos[1] !== 0 || pos[2] !== 0))
        ) {
          return true;
        }
      }
    }
    return false;
  };
  const isPartStatic = (partName: string): boolean => {
    let cur: string | undefined = partName;
    const seen = new Set<string>();
    while (cur && !seen.has(cur)) {
      if (hasAnimMotion(cur)) return false;
      seen.add(cur);
      cur = parentOf.get(cur);
    }
    return true;
  };

  const partList: PTPartPrep[] = [];
  const partsByName: Record<string, PTPartPrep> = {};
  let totalSurfFaces = 0;
  let totalSolidVoxels = 0;
  let hasDynamicParts = false;

  for (const name of Object.keys(parts)) {
    const part = parts[name];
    const sx = part.size[0];
    const sy = part.size[1];
    const sz = part.size[2];
    if (sx <= 0 || sy <= 0 || sz <= 0) continue;
    const layers = part.layers || [];
    const vol = sx * sy * sz;
    const grid = new Int16Array(vol).fill(-1);
    let solid = 0;
    for (let y = 0; y < sy; y++) {
      const row = layers[y] || '';
      if (!row) continue;
      const base = y * sz * sx;
      for (let z = 0; z < sz; z++) {
        const v = z * sx;
        const rowBase = base + v;
        const take = Math.min(sx, row.length - v);
        for (let x = 0; x < take; x++) {
          const pal = palIndex[row.charCodeAt(v + x)];
          if (pal >= 0) {
            grid[rowBase + x] = pal;
            solid++;
          }
        }
      }
    }

    const isStatic = isPartStatic(name);
    if (!isStatic) hasDynamicParts = true;

    const solidX = new Uint16Array(solid);
    const solidY = new Uint16Array(solid);
    const solidZ = new Uint16Array(solid);
    const solidPal = new Uint16Array(solid);
    const surfX: number[] = [];
    const surfY: number[] = [];
    const surfZ: number[] = [];
    const surfPal: number[] = [];
    const surfMask: number[] = [];
    let w = 0;
    const rowSize = sx * sz;
    for (let y = 0; y < sy; y++) {
      const layerBase = y * rowSize;
      for (let z = 0; z < sz; z++) {
        const zBase = layerBase + z * sx;
        for (let x = 0; x < sx; x++) {
          const idx = zBase + x;
          const pal = grid[idx];
          if (pal < 0) continue;
          solidX[w] = x;
          solidY[w] = y;
          solidZ[w] = z;
          solidPal[w] = pal;
          w++;
          let mask = 0;
          // Out-of-range typed-array reads yield undefined; undefined < 0 is false,
          // so the edge tests below work exactly as in the demo.
          if (y === sy - 1 || grid[idx + rowSize] < 0) mask |= 1; // +y
          if (z === sz - 1 || grid[idx + sx] < 0) mask |= 2; // +z
          if (z === 0 || grid[idx - sx] < 0) mask |= 4; // -z
          if (x === sx - 1 || grid[idx + 1] < 0) mask |= 8; // +x
          if (x === 0 || grid[idx - 1] < 0) mask |= 16; // -x
          if (!isStatic && (y === 0 || grid[idx - rowSize] < 0)) mask |= 32; // -y
          if (mask !== 0) {
            surfX.push(x);
            surfY.push(y);
            surfZ.push(z);
            surfPal.push(pal);
            surfMask.push(mask);
            let bits = mask;
            while (bits) {
              totalSurfFaces += bits & 1;
              bits >>>= 1;
            }
          }
        }
      }
    }
    totalSolidVoxels += solid;

    const prep: PTPartPrep = {
      index: partList.length,
      name,
      part,
      sx,
      sy,
      sz,
      solidCount: solid,
      solidX,
      solidY,
      solidZ,
      solidPal,
      surfCount: surfX.length,
      surfX: Uint16Array.from(surfX),
      surfY: Uint16Array.from(surfY),
      surfZ: Uint16Array.from(surfZ),
      surfPal: Uint16Array.from(surfPal),
      surfMask: Uint8Array.from(surfMask),
      isStatic,
      ox0: part.offset[0] + 0.5,
      oy0: part.offset[1] + 0.5,
      oz0: part.offset[2] + 0.5,
    };
    partList.push(prep);
    partsByName[name] = prep;
  }

  const packedFaces = new Uint32Array(totalSurfFaces * 2);
  let write = 0;
  for (let p = 0; p < partList.length; p++) {
    const prep = partList[p];
    const partBits = (p & 4095) << 15;
    for (let s = 0; s < prep.surfCount; s++) {
      const mask = prep.surfMask[s];
      const packedXYZ =
        ((prep.surfX[s] & 1023) |
          ((prep.surfY[s] & 1023) << 10) |
          ((prep.surfZ[s] & 1023) << 20)) >>>
        0;
      const packedPal = prep.surfPal[s] & 4095;
      for (let face = 0; face < 6; face++) {
        if (mask & (1 << face)) {
          packedFaces[write] = packedXYZ;
          packedFaces[write + 1] = (packedPal | (face << 12) | partBits) >>> 0;
          write += 2;
        }
      }
    }
  }

  const prepared: PreparedPTAsset = {
    asset: char,
    palCount: palR.length,
    palR: Uint8Array.from(palR),
    palG: Uint8Array.from(palG),
    palB: Uint8Array.from(palB),
    palIsLight: Uint8Array.from(palIsLight),
    palGlow: Float32Array.from(palGlow),
    palBlinkOn: Uint16Array.from(palBlinkOn),
    palBlinkOff: Uint16Array.from(palBlinkOff),
    palSpecular: Float32Array.from(palSpecular),
    palRoughness: Float32Array.from(palRoughness),
    partList,
    partsByName,
    parentOf,
    totalSurfFaces,
    totalSolidVoxels,
    packedFaces,
    faceCount: write >>> 1,
    hasDynamicParts,
    animNames: Object.keys(char.animations || {}),
  };
  preparedCache.set(char, prepared);
  return prepared;
}

// ---------------------------------------------------------------------------
// Animation sampling + posing (yt / Be in the demo)
// ---------------------------------------------------------------------------

type AnimSample = { rot: PTVec3; pos: PTVec3 };

/** Sample all tracks of one clip at timeSec -> per-part {rot, pos} (degrees/voxels). */
export function samplePTAnimTracks(
  char: VoxelCharacter,
  animName: string,
  timeSec: number,
): Map<string, AnimSample> {
  const out = new Map<string, AnimSample>();
  const clip = char.animations && char.animations[animName];
  if (!clip) return out;
  const duration = Math.max(0.01, clip.duration || 1);
  let ratio = timeSec / duration;
  ratio = clip.loop ? ((ratio % 1) + 1) % 1 : clampNum(ratio, 0, 1);
  for (const partName of Object.keys(clip.tracks || {})) {
    const track = clip.tracks[partName] as VoxelKeyframe[] | undefined;
    if (!track || !track.length) continue;
    const sorted =
      track.length > 1 ? [...track].sort((a, b) => a[0] - b[0]) : track;
    let first = sorted[0];
    let last = sorted[sorted.length - 1];
    for (let i = 0; i < sorted.length - 1; i++) {
      if (ratio >= sorted[i][0] && ratio <= sorted[i + 1][0]) {
        first = sorted[i];
        last = sorted[i + 1];
        break;
      }
    }
    const span = Math.max(1e-6, last[0] - first[0]);
    const t = clampNum((ratio - first[0]) / span, 0, 1);
    const lerp = (a?: PTVec3, b?: PTVec3): PTVec3 => {
      const va: PTVec3 = a || [0, 0, 0];
      const vb: PTVec3 = b || [0, 0, 0];
      return [
        va[0] + (vb[0] - va[0]) * t,
        va[1] + (vb[1] - va[1]) * t,
        va[2] + (vb[2] - va[2]) * t,
      ];
    };
    out.set(partName, { rot: lerp(first[1], last[1]), pos: lerp(first[2], last[2]) });
  }
  return out;
}

/**
 * World transforms for every part at (animName, timeSec), with yawDeg applied.
 * Self-contained FK — do NOT unify with the engine's resolveWorldPartTransforms
 * (the CPU bake keeps its own posing; this one feeds the PT G-buffer + volume).
 */
export function computePTPose(
  prepared: PreparedPTAsset,
  animName: string,
  timeSec: number,
  yawDeg: number,
): PTPosedPart[] {
  const { asset, partList, parentOf } = prepared;
  const parts = asset.parts || {};
  const samples = samplePTAnimTracks(asset, animName, timeSec);
  const yawMat = eulerToMat3([0, yawDeg, 0]);
  const useFK =
    asset.rig === 'fk' || Object.values(parts).some((p) => p.parent !== undefined);
  const memo = new Map<string, { R: PTMat3; t: PTVec3 }>();
  const visiting = new Set<string>();

  const resolve = (partName: string): { R: PTMat3; t: PTVec3 } => {
    const cached = memo.get(partName);
    if (cached) return cached;
    const part = parts[partName];
    if (!part || visiting.has(partName)) {
      return { R: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] };
    }
    visiting.add(partName);
    const parentName = parentOf.get(partName);
    const parent =
      parentName && parentName !== partName ? resolve(parentName) : undefined;
    visiting.delete(partName);
    const sample = samples.get(partName) || { rot: [0, 0, 0], pos: [0, 0, 0] };
    const pivot: PTVec3 = part.pivot;
    let result: { R: PTMat3; t: PTVec3 };
    if (parent) {
      if (useFK) {
        const w = eulerToMat3(sample.rot);
        const r = vecSub(vecAdd(pivot, sample.pos), mat3Vec(w, pivot));
        result = { R: mat3Mul(parent.R, w), t: vecAdd(mat3Vec(parent.R, r), parent.t) };
      } else if (
        !(
          asset.animations &&
          asset.animations[animName] &&
          asset.animations[animName].tracks &&
          asset.animations[animName].tracks[partName] &&
          asset.animations[animName].tracks[partName].length
        )
      ) {
        result = parent;
      } else {
        const rot = eulerToMat3(sample.rot);
        const b = mat3Mul(transposeMat3(parent.R), rot);
        const h = vecSub(vecAdd(pivot, sample.pos), mat3Vec(b, pivot));
        result = { R: mat3Mul(parent.R, b), t: vecAdd(mat3Vec(parent.R, h), parent.t) };
      }
    } else {
      const w = eulerToMat3(sample.rot);
      result = { R: w, t: vecSub(vecAdd(pivot, sample.pos), mat3Vec(w, pivot)) };
    }
    memo.set(partName, result);
    return result;
  };

  const posed: PTPosedPart[] = [];
  for (const prep of partList) {
    const local = resolve(prep.name);
    const M = yawDeg === 0 ? local.R : mat3Mul(yawMat, local.R);
    const T = yawDeg === 0 ? local.t : mat3Vec(yawMat, local.t);
    const isExactAxis =
      Math.abs(Math.abs(M[0]) + Math.abs(M[1]) + Math.abs(M[2]) - 1) < 1e-4 &&
      Math.abs(Math.abs(M[3]) + Math.abs(M[4]) + Math.abs(M[5]) - 1) < 1e-4 &&
      Math.abs(Math.abs(M[6]) + Math.abs(M[7]) + Math.abs(M[8]) - 1) < 1e-4 &&
      (Math.abs(M[0]) < 1e-4 || Math.abs(Math.abs(M[0]) - 1) < 1e-4) &&
      (Math.abs(M[1]) < 1e-4 || Math.abs(Math.abs(M[1]) - 1) < 1e-4) &&
      (Math.abs(M[3]) < 1e-4 || Math.abs(Math.abs(M[3]) - 1) < 1e-4) &&
      (Math.abs(M[4]) < 1e-4 || Math.abs(Math.abs(M[4]) - 1) < 1e-4);
    posed.push({ cp: prep, M, T, isExactAxis });
  }
  return posed;
}

// ---------------------------------------------------------------------------
// Ray-traversal volume (tt / nt / ot in the demo)
// ---------------------------------------------------------------------------

interface PTWorldBounds {
  wMinX: number;
  wMaxX: number;
  wMinY: number;
  wMaxY: number;
  wMinZ: number;
  wMaxZ: number;
}

/** World-space bounds of the posed parts (voxel centres: offset+0.5 .. +size-1). */
function computePTWorldBounds(posed: PTPosedPart[]): PTWorldBounds {
  let wMinX = Infinity;
  let wMaxX = -Infinity;
  let wMinY = Infinity;
  let wMaxY = -Infinity;
  let wMinZ = Infinity;
  let wMaxZ = -Infinity;
  for (const { cp, M, T } of posed) {
    for (const mx of [0, cp.sx - 1]) {
      for (const my of [0, cp.sy - 1]) {
        for (const mz of [0, cp.sz - 1]) {
          const vx = cp.ox0 + mx;
          const vy = cp.oy0 + my;
          const vz = cp.oz0 + mz;
          const wx = M[0] * vx + M[1] * vy + M[2] * vz + T[0];
          const wy = M[3] * vx + M[4] * vy + M[5] * vz + T[1];
          const wz = M[6] * vx + M[7] * vy + M[8] * vz + T[2];
          if (wx < wMinX) wMinX = wx;
          if (wx > wMaxX) wMaxX = wx;
          if (wy < wMinY) wMinY = wy;
          if (wy > wMaxY) wMaxY = wy;
          if (wz < wMinZ) wMinZ = wz;
          if (wz > wMaxZ) wMaxZ = wz;
        }
      }
    }
  }
  return { wMinX, wMaxX, wMinY, wMaxY, wMinZ, wMaxZ };
}

/**
 * Splat one posed part's solid voxels into the volume grids.
 * Signature mirrors the demo: (posed, palIsLight, voxelPal, brickOcc,
 * bMinX, bMinY, bMinZ, gSx, gSy, gSz, bSx, bSy, lightsOut).
 */
function splatPTPartToVolume(
  posed: PTPosedPart,
  palIsLight: Uint8Array,
  voxelPal: Uint8Array,
  brickOcc: Uint8Array,
  bMinX: number,
  bMinY: number,
  bMinZ: number,
  gSx: number,
  gSy: number,
  gSz: number,
  bSx: number,
  bSy: number,
  lightsOut: number[],
): void {
  const { cp, M, T } = posed;
  const { solidCount, solidX, solidY, solidZ, solidPal, ox0, oy0, oz0 } = cp;
  const rowLen = gSx;
  const sliceLen = gSx * gSy;
  const brickRow = bSx;
  const brickSlice = bSx * bSy;
  const m00 = M[0];
  const m01 = M[1];
  const m02 = M[2];
  const tx = T[0];
  const m10 = M[3];
  const m11 = M[4];
  const m12 = M[5];
  const ty = T[1];
  const m20 = M[6];
  const m21 = M[7];
  const m22 = M[8];
  const tz = T[2];

  if (posed.isExactAxis) {
    const r00 = Math.round(m00);
    const r01 = Math.round(m01);
    const r02 = Math.round(m02);
    const r10 = Math.round(m10);
    const r11 = Math.round(m11);
    const r12 = Math.round(m12);
    const r20 = Math.round(m20);
    const r21 = Math.round(m21);
    const r22 = Math.round(m22);
    const originX = Math.floor(m00 * ox0 + m01 * oy0 + m02 * oz0 + tx) - bMinX;
    const originY = Math.floor(m10 * ox0 + m11 * oy0 + m12 * oz0 + ty) - bMinY;
    const originZ = Math.floor(m20 * ox0 + m21 * oy0 + m22 * oz0 + tz) - bMinZ;
    for (let v = 0; v < solidCount; v++) {
      const lx = solidX[v];
      const ly = solidY[v];
      const lz = solidZ[v];
      const gx = originX + r00 * lx + r01 * ly + r02 * lz;
      const gy = originY + r10 * lx + r11 * ly + r12 * lz;
      const gz = originZ + r20 * lx + r21 * ly + r22 * lz;
      if (gx >= 0 && gx < gSx && gy >= 0 && gy < gSy && gz >= 0 && gz < gSz) {
        const pal = solidPal[v];
        const flat = gz * sliceLen + gy * rowLen + gx;
        voxelPal[flat] = (pal + 1) & 255;
        brickOcc[(gz >>> 2) * brickSlice + (gy >>> 2) * brickRow + (gx >>> 2)] = 1;
        if (palIsLight[pal]) {
          lightsOut.push(bMinX + gx + 0.5, bMinY + gy + 0.5, bMinZ + gz + 0.5, pal);
        }
      }
    }
    return;
  }

  const originX = m00 * ox0 + m01 * oy0 + m02 * oz0 + tx;
  const originY = m10 * ox0 + m11 * oy0 + m12 * oz0 + ty;
  const originZ = m20 * ox0 + m21 * oy0 + m22 * oz0 + tz;
  for (let v = 0; v < solidCount; v++) {
    const lx = solidX[v];
    const ly = solidY[v];
    const lz = solidZ[v];
    const wx = originX + m00 * lx + m01 * ly + m02 * lz;
    const wy = originY + m10 * lx + m11 * ly + m12 * lz;
    const wz = originZ + m20 * lx + m21 * ly + m22 * lz;
    const gx = Math.floor(wx) - bMinX;
    const gy = Math.floor(wy) - bMinY;
    const gz = Math.floor(wz) - bMinZ;
    if (gx >= 0 && gx < gSx && gy >= 0 && gy < gSy && gz >= 0 && gz < gSz) {
      const pal = solidPal[v];
      const flat = gz * sliceLen + gy * rowLen + gx;
      voxelPal[flat] = (pal + 1) & 255;
      brickOcc[(gz >>> 2) * brickSlice + (gy >>> 2) * brickRow + (gx >>> 2)] = 1;
      if (palIsLight[pal]) lightsOut.push(wx, wy, wz, pal);
    }
  }
}

interface PTStaticVolume {
  bMinX: number;
  bMinY: number;
  bMinZ: number;
  gSx: number;
  gSy: number;
  gSz: number;
  bSx: number;
  bSy: number;
  bSz: number;
  wMinX: number;
  wMaxX: number;
  wMinY: number;
  wMaxY: number;
  wMinZ: number;
  wMaxZ: number;
  staticVoxelPal: Uint8Array;
  staticBrickOcc: Uint8Array;
  staticLights: number[];
}

const staticVolumeCache = new WeakMap<PreparedPTAsset, PTStaticVolume>();

/**
 * Build the ray-traversal volume for (animName, timeSec). Static parts are
 * splatted once per asset and cached; dynamic parts are re-splatted per pose.
 * NOTE (demo behaviour, kept): the volume bounds come from the static pose,
 * so dynamic voxels outside the static bounds are clipped from the ray
 * volume (the G-buffer sprite itself is unaffected — it uses packedFaces).
 */
export function buildPTVolume(
  prepared: PreparedPTAsset,
  animName: string,
  timeSec: number,
  max3DSize = 2048,
): { preparedZero: PTPosedPart[]; volume: PTVolume } {
  const posedZero = computePTPose(prepared, animName, timeSec, 0);
  let cached = staticVolumeCache.get(prepared);
  if (!cached) {
    const bounds = computePTWorldBounds(posedZero);
    const margin = 10;
    const bMinX = Math.floor(bounds.wMinX) - margin;
    const bMinY = Math.floor(bounds.wMinY) - margin;
    const bMinZ = Math.floor(bounds.wMinZ) - margin;
    const gSx = Math.min(
      max3DSize,
      Math.max(8, Math.ceil(bounds.wMaxX) - bMinX + margin + 2),
    );
    const gSy = Math.min(
      max3DSize,
      Math.max(8, Math.ceil(bounds.wMaxY) - bMinY + margin + 2),
    );
    const gSz = Math.min(
      max3DSize,
      Math.max(8, Math.ceil(bounds.wMaxZ) - bMinZ + margin + 2),
    );
    const bSx = (gSx + 3) >>> 2;
    const bSy = (gSy + 3) >>> 2;
    const bSz = (gSz + 3) >>> 2;
    const voxelPal = new Uint8Array(gSx * gSy * gSz);
    const brickOcc = new Uint8Array(bSx * bSy * bSz);
    const lights: number[] = [];
    for (const part of posedZero) {
      if (part.cp.isStatic) {
        splatPTPartToVolume(
          part,
          prepared.palIsLight,
          voxelPal,
          brickOcc,
          bMinX,
          bMinY,
          bMinZ,
          gSx,
          gSy,
          gSz,
          bSx,
          bSy,
          lights,
        );
      }
    }
    cached = {
      bMinX,
      bMinY,
      bMinZ,
      gSx,
      gSy,
      gSz,
      bSx,
      bSy,
      bSz,
      wMinX: bounds.wMinX,
      wMaxX: bounds.wMaxX,
      wMinY: bounds.wMinY,
      wMaxY: bounds.wMaxY,
      wMinZ: bounds.wMinZ,
      wMaxZ: bounds.wMaxZ,
      staticVoxelPal: voxelPal,
      staticBrickOcc: brickOcc,
      staticLights: lights,
    };
    staticVolumeCache.set(prepared, cached);
  }

  const worldBounds = prepared.hasDynamicParts
    ? computePTWorldBounds(posedZero)
    : cached;
  const voxelPal = new Uint8Array(cached.staticVoxelPal);
  const brickOcc = new Uint8Array(cached.staticBrickOcc);
  const lights = [...cached.staticLights];
  if (prepared.hasDynamicParts) {
    for (const part of posedZero) {
      if (!part.cp.isStatic) {
        splatPTPartToVolume(
          part,
          prepared.palIsLight,
          voxelPal,
          brickOcc,
          cached.bMinX,
          cached.bMinY,
          cached.bMinZ,
          cached.gSx,
          cached.gSy,
          cached.gSz,
          cached.bSx,
          cached.bSy,
          lights,
        );
      }
    }
  }

  const lightCount = lights.length >>> 2;
  const maxLights = 256;
  const stride = lightCount > maxLights ? Math.ceil(lightCount / maxLights) : 1;
  const take = Math.min(maxLights, Math.ceil(lightCount / stride));
  const lightPositions = new Float32Array(maxLights * 4);
  let written = 0;
  for (let i = 0; i < lightCount && written < take; i += stride) {
    const src = i * 4;
    const dst = written * 4;
    lightPositions[dst] = lights[src];
    lightPositions[dst + 1] = lights[src + 1];
    lightPositions[dst + 2] = lights[src + 2];
    lightPositions[dst + 3] = lights[src + 3];
    written++;
  }

  return {
    preparedZero: posedZero,
    volume: {
      bMinX: cached.bMinX,
      bMinY: cached.bMinY,
      bMinZ: cached.bMinZ,
      gSx: cached.gSx,
      gSy: cached.gSy,
      gSz: cached.gSz,
      bSx: cached.bSx,
      bSy: cached.bSy,
      bSz: cached.bSz,
      wMinX: worldBounds.wMinX,
      wMaxX: worldBounds.wMaxX,
      wMinY: worldBounds.wMinY,
      wMaxY: worldBounds.wMaxY,
      wMinZ: worldBounds.wMinZ,
      wMaxZ: worldBounds.wMaxZ,
      voxelPal,
      brickOcc,
      lightPositions,
      lightCount: written,
      versionKey: `${animName}:${timeSec.toFixed(4)}`,
    },
  };
}

// ---------------------------------------------------------------------------
// Framing (Oe in the demo, split in two so the atlas can override the fit)
// ---------------------------------------------------------------------------

/**
 * Isometric bounds + depth range + ground rect for the posed parts.
 * With wantGroundShadow=false the ground-shadow spread and the ground-corner
 * loop are skipped (bounds cover voxel corners only, like the CPU path).
 */
export function computePTFrameBounds(
  posed: PTPosedPart[],
  sunVec: PTVec3,
  maxDomeDist: number,
  sunSoftness: number,
  wantGroundShadow = true,
): PTFrameBounds {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minDepth = Infinity;
  let maxDepth = -Infinity;
  let worldMinX = Infinity;
  let worldMaxX = -Infinity;
  let worldMinZ = Infinity;
  let worldMaxZ = -Infinity;

  const sunYClamped = Math.max(0.16, sunVec[1]);
  const groundSpread = Math.max(0.14, sunVec[1] - sunSoftness * 0.7);
  const shadowDx = sunVec[0] / sunYClamped;
  const shadowDz = sunVec[2] / sunYClamped;
  const shadowMaxH = 520 * groundSpread;
  const penumbra = Math.min(0.16, sunSoftness * 1.35);

  for (const { cp, M, T } of posed) {
    const x0 = cp.part.offset[0];
    const x1 = x0 + cp.sx;
    const y0 = cp.part.offset[1];
    const y1 = y0 + cp.sy;
    const z0 = cp.part.offset[2];
    const z1 = z0 + cp.sz;
    for (const cx of [x0, x1]) {
      for (const cy of [y0, y1]) {
        for (const cz of [z0, z1]) {
          const wx = M[0] * cx + M[1] * cy + M[2] * cz + T[0];
          const wy = M[3] * cx + M[4] * cy + M[5] * cz + T[1];
          const wz = M[6] * cx + M[7] * cy + M[8] * cz + T[2];
          if (wx < worldMinX) worldMinX = wx;
          if (wx > worldMaxX) worldMaxX = wx;
          if (wz < worldMinZ) worldMinZ = wz;
          if (wz > worldMaxZ) worldMaxZ = wz;
          if (wantGroundShadow) {
            const h = Math.min(Math.max(0, wy), shadowMaxH);
            if (h > 0) {
              const sx = wx - shadowDx * h;
              const sz = wz - shadowDz * h;
              const q = h * penumbra;
              if (sx - q < worldMinX) worldMinX = sx - q;
              if (sx + q > worldMaxX) worldMaxX = sx + q;
              if (sz - q < worldMinZ) worldMinZ = sz - q;
              if (sz + q > worldMaxZ) worldMaxZ = sz + q;
            }
          }
          const [isoX, isoY] = projectIso([wx, wy, wz]);
          const depth =
            wx * PT_VIEW[0] + wy * PT_VIEW[1] + wz * PT_VIEW[2];
          if (isoX < minX) minX = isoX;
          if (isoX > maxX) maxX = isoX;
          if (isoY < minY) minY = isoY;
          if (isoY > maxY) maxY = isoY;
          if (depth < minDepth) minDepth = depth;
          if (depth > maxDepth) maxDepth = depth;
        }
      }
    }
  }

  const spread = Math.min(18, Math.ceil(maxDomeDist * 0.65) + 4);
  const groundMinX = Math.floor(worldMinX - spread);
  const groundMaxX = Math.ceil(worldMaxX + spread);
  const groundMinZ = Math.floor(worldMinZ - spread);
  const groundMaxZ = Math.ceil(worldMaxZ + spread);

  if (wantGroundShadow) {
    for (const gx of [groundMinX, groundMaxX]) {
      for (const gz of [groundMinZ, groundMaxZ]) {
        const [isoX, isoY] = projectIso([gx, 0, gz]);
        const depth = gx * PT_VIEW[0] + gz * PT_VIEW[2];
        if (isoX < minX) minX = isoX;
        if (isoX > maxX) maxX = isoX;
        if (isoY < minY) minY = isoY;
        if (isoY > maxY) maxY = isoY;
        if (depth < minDepth) minDepth = depth;
        if (depth > maxDepth) maxDepth = depth;
      }
    }
  }

  return {
    minX,
    maxX,
    minY,
    maxY,
    minDepth: Number.isFinite(minDepth) ? minDepth : 0,
    maxDepth: Number.isFinite(maxDepth) ? maxDepth : 1,
    groundMinX,
    groundMaxX,
    groundMinZ,
    groundMaxZ,
  };
}

/**
 * Fit the frame bounds into a view (viewW x viewH, 1x pixels).
 * voxelScale > 0 uses it directly as the fit scale (px/voxel — the demo's
 * "1 px/vox" default); 0 means auto-fit (clamped to >= 1 px/voxel).
 * The `margin` field of PTFrame is NOT set here — the caller sets it
 * (demo: 2; atlas: PAD=1) because it feeds the uMargin uniform, not the fit.
 */
export function fitPTFrame(
  bounds: PTFrameBounds,
  viewW: number,
  viewH: number,
  voxelScale = 1,
): Omit<PTFrame, keyof PTFrameBounds | 'margin'> {
  const w = Math.max(1, bounds.maxX - bounds.minX);
  const h = Math.max(1, bounds.maxY - bounds.minY);
  let scale: number;
  if (voxelScale > 0) {
    scale = voxelScale;
  } else {
    const fitMargin = Math.max(2, Math.min(viewW, viewH) * 0.04);
    scale = Math.max(
      1,
      Math.min((viewW - fitMargin * 2) / w, (viewH - fitMargin * 2) / h),
    );
  }
  return {
    fitScale: scale,
    originX: -bounds.minX * scale,
    groundY: -bounds.minY * scale,
    baseW: Math.max(4, Math.ceil(w * scale) + 4),
    baseH: Math.max(4, Math.ceil(h * scale) + 4),
  };
}

/**
 * Full framing bounds for one (direction, anim, frame) job, for the atlas
 * shared-bounds pass (union of the CPU bounds and these decides the cell
 * size; minDepth/maxDepth + the ground rect feed the PT frameOverride).
 */
export function measurePTBakeBounds(
  char: VoxelCharacter,
  yawDeg: number,
  animName: string,
  timeSec: number,
  wantGroundShadow: boolean,
  settings: PTRenderSettings,
): PTFrameBounds {
  const prepared = preparePTAsset(char);
  const posed = computePTPose(prepared, animName, timeSec, yawDeg);
  const sun = sunVectorFromAzEl(settings.sunAzimuth, settings.sunElevation);
  const softness = settings.softShadows ? settings.sunSoftness : 0;
  return computePTFrameBounds(
    posed,
    sun,
    settings.maxDomeDist,
    softness,
    wantGroundShadow,
  );
}

/** Un-premultiply alpha on a canvas (the demo's `at`), used for the SS canvas. */
export function unpremultiplyAlphaCanvas(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = img.data;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a === 0 || a === 255) continue;
    const s = 255 / a;
    data[i] = Math.min(255, Math.round(data[i] * s));
    data[i + 1] = Math.min(255, Math.round(data[i + 1] * s));
    data[i + 2] = Math.min(255, Math.round(data[i + 2] * s));
  }
  ctx.putImageData(img, 0, 0);
}

// ---------------------------------------------------------------------------
// GL helpers (ft / Ue / Le in the demo)
// ---------------------------------------------------------------------------

function compilePTShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('PT: createShader failed');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) || 'Shader compile error';
    gl.deleteShader(shader);
    throw new Error(log);
  }
  return shader;
}

function linkPTProgram(
  gl: WebGL2RenderingContext,
  vsSource: string,
  fsSource: string,
): WebGLProgram {
  const vs = compilePTShader(gl, gl.VERTEX_SHADER, vsSource);
  const fs = compilePTShader(gl, gl.FRAGMENT_SHADER, fsSource);
  const prog = gl.createProgram();
  if (!prog) throw new Error('PT: createProgram failed');
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog) || 'Program link error';
    gl.deleteProgram(prog);
    throw new Error(log);
  }
  return prog;
}

function createPTTexture(
  gl: WebGL2RenderingContext,
  w: number,
  h: number,
  internalFormat: number,
  format: number,
  type: number,
): WebGLTexture {
  const tex = gl.createTexture();
  if (!tex) throw new Error('PT: createTexture failed');
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, w, h, 0, format, type, null);
  return tex;
}

/** Convert a Uint16 half-float array (HALF_FLOAT readPixels) to Float32. */
export function halfFloatToFloat32(src: Uint16Array): Float32Array {
  const out = new Float32Array(src.length);
  for (let i = 0; i < src.length; i++) {
    const h = src[i];
    const sign = h & 0x8000 ? -1 : 1;
    const exp = (h >> 10) & 0x1f;
    const mant = h & 0x3ff;
    let v: number;
    if (exp === 0) v = mant * Math.pow(2, -24);
    else if (exp === 31) v = mant === 0 ? Infinity : NaN;
    else v = (1 + mant / 1024) * Math.pow(2, exp - 15);
    out[i] = sign * v;
  }
  return out;
}

/**
 * CPU-compatible depth encode (same formula as rasterizeVoxelBakeToCanvas):
 * enc = clamp(round(128 + z * (127/96)), 1, 255). Pure — unit-testable in node.
 */
export function encodePTDepthValue(z: number): number {
  return clampNum(Math.round(128 + z * (127 / 96)), 1, 255);
}

// ---------------------------------------------------------------------------
// VoxelPTRenderer (We / qe in the demo) — the WebGL2 path-tracing renderer
// ---------------------------------------------------------------------------

export class VoxelPTRenderer {
  private gl: WebGL2RenderingContext;
  private hasFloatRT: boolean;
  private hasFloat32RT: boolean;
  private max3DSize: number;
  private maxTex2DSize: number;
  private contextLost = false;

  private uploadedAsset: PreparedPTAsset | null = null;
  private uploadedVolumeKey = '';
  private uploadedPaletteKey = '';

  private rtW = 0;
  private rtH = 0;
  private rtW1x = 0;
  private rtH1x = 0;

  private texPos: WebGLTexture | null = null;
  private texNorm: WebGLTexture | null = null;
  private texAlbedo: WebGLTexture | null = null;
  private rboDepth: WebGLRenderbuffer | null = null;
  private texPing: (WebGLTexture | null)[] = [null, null];
  private texPostSS: WebGLTexture | null = null;
  private texDownH: WebGLTexture | null = null;
  private texOut1x: WebGLTexture | null = null;

  private pixelBuf1x: Uint8Array | null = null;
  private pixelBufSS: Uint8Array | null = null;

  private progGBufVoxel: WebGLProgram;
  private progGBufGround: WebGLProgram;
  private progPathTrace: WebGLProgram;
  private progDenoise: WebGLProgram;
  private progPostTone: WebGLProgram;
  private progDownsample: WebGLProgram;

  private emptyVao: WebGLVertexArrayObject | null;
  private faceVao: WebGLVertexArrayObject | null;
  private faceVbo: WebGLBuffer | null;
  private texPartMat: WebGLTexture | null;
  private texPalette: WebGLTexture | null;
  private texLight: WebGLTexture | null;
  private texVoxel3D: WebGLTexture | null;
  private texBrick3D: WebGLTexture | null;
  private fboGBuf: WebGLFramebuffer | null;
  private fboPing: (WebGLFramebuffer | null)[] = [null, null];
  private fboPostSS: WebGLFramebuffer | null;
  private fboDownH: WebGLFramebuffer | null;
  private fboOut1x: WebGLFramebuffer | null;

  private scratchCanvas1x: HTMLCanvasElement;
  private scratchCanvasSS: HTMLCanvasElement;
  private scratchDepthCanvas: HTMLCanvasElement;

  constructor() {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      depth: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('WebGL2 tidak didukung oleh browser ini.');
    this.gl = gl;
    const floatExt = gl.getExtension('EXT_color_buffer_float');
    const halfExt = gl.getExtension('EXT_color_buffer_half_float');
    this.hasFloat32RT = !!floatExt;
    this.hasFloatRT = !!(floatExt || halfExt);
    if (!this.hasFloatRT) {
      throw new Error(
        'Ekstensi EXT_color_buffer_float tidak tersedia untuk WebGL2 Path Tracer.',
      );
    }
    this.max3DSize = gl.getParameter(gl.MAX_3D_TEXTURE_SIZE) || 256;
    this.maxTex2DSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096;
    this.progGBufVoxel = linkPTProgram(gl, PT_GBUF_VOXEL_VS, PT_GBUF_VOXEL_FS);
    this.progGBufGround = linkPTProgram(gl, PT_GBUF_GROUND_VS, PT_GBUF_GROUND_FS);
    this.progPathTrace = linkPTProgram(gl, PT_FULLSCREEN_VS, PT_PATHTRACE_FS);
    this.progDenoise = linkPTProgram(gl, PT_FULLSCREEN_VS, PT_DENOISE_FS);
    this.progPostTone = linkPTProgram(gl, PT_FULLSCREEN_VS, PT_POST_FS);
    this.progDownsample = linkPTProgram(gl, PT_FULLSCREEN_VS, PT_DOWNSAMPLE_FS);
    this.emptyVao = gl.createVertexArray();
    this.faceVao = gl.createVertexArray();
    this.faceVbo = gl.createBuffer();
    this.texPartMat = gl.createTexture();
    this.texPalette = gl.createTexture();
    this.texLight = gl.createTexture();
    this.texVoxel3D = gl.createTexture();
    this.texBrick3D = gl.createTexture();
    this.fboGBuf = gl.createFramebuffer();
    this.fboPing = [gl.createFramebuffer(), gl.createFramebuffer()];
    this.fboPostSS = gl.createFramebuffer();
    this.fboDownH = gl.createFramebuffer();
    this.fboOut1x = gl.createFramebuffer();
    this.scratchCanvas1x = document.createElement('canvas');
    this.scratchCanvasSS = document.createElement('canvas');
    this.scratchDepthCanvas = document.createElement('canvas');
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.contextLost = true;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      this.uploadedAsset = null;
      this.uploadedVolumeKey = '';
    });
  }

  get isContextLost(): boolean {
    return this.contextLost;
  }

  private ensureRenderTargets(wSS: number, hSS: number, w1x: number, h1x: number): void {
    const gl = this.gl;
    if (this.rtW === wSS && this.rtH === hSS && this.rtW1x === w1x && this.rtH1x === h1x) {
      return;
    }
    const del = (t: WebGLTexture | null) => t && gl.deleteTexture(t);
    del(this.texPos);
    del(this.texNorm);
    del(this.texAlbedo);
    del(this.texPing[0]);
    del(this.texPing[1]);
    del(this.texPostSS);
    del(this.texDownH);
    del(this.texOut1x);
    if (this.rboDepth) gl.deleteRenderbuffer(this.rboDepth);
    this.rtW = wSS;
    this.rtH = hSS;
    this.rtW1x = w1x;
    this.rtH1x = h1x;
    this.texPos = createPTTexture(gl, wSS, hSS, gl.RGBA32F, gl.RGBA, gl.FLOAT);
    this.texNorm = createPTTexture(gl, wSS, hSS, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT);
    this.texAlbedo = createPTTexture(gl, wSS, hSS, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
    this.rboDepth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.rboDepth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, wSS, hSS);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboGBuf);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texPos, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, this.texNorm, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT2, gl.TEXTURE_2D, this.texAlbedo, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.rboDepth);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2]);
    for (let a = 0; a < 2; a++) {
      this.texPing[a] = createPTTexture(gl, wSS, hSS, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboPing[a]);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texPing[a], 0);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    }
    this.texPostSS = createPTTexture(gl, wSS, hSS, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboPostSS);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texPostSS, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    this.texDownH = createPTTexture(gl, w1x, hSS, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboDownH);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texDownH, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    this.texOut1x = createPTTexture(gl, w1x, h1x, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboOut1x);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texOut1x, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private uploadAssetGeometry(prepared: PreparedPTAsset): void {
    if (this.uploadedAsset === prepared) return;
    const gl = this.gl;
    gl.bindVertexArray(this.faceVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.faceVbo);
    gl.bufferData(gl.ARRAY_BUFFER, prepared.packedFaces, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribIPointer(0, 2, gl.UNSIGNED_INT, 8, 0);
    gl.vertexAttribDivisor(0, 1);
    gl.bindVertexArray(null);
    this.uploadedAsset = prepared;
    this.uploadedVolumeKey = '';
    this.uploadedPaletteKey = '';
  }

  private uploadPalette(prepared: PreparedPTAsset, frame: number): void {
    const key = `${prepared.palCount}:${frame}`;
    if (this.uploadedPaletteKey === key && this.uploadedAsset === prepared) return;
    const gl = this.gl;
    const tex = new Float32Array(256 * 2 * 4);
    for (let s = 0; s < prepared.palCount && s < 256; s++) {
      let r = prepared.palR[s] / 255;
      let g = prepared.palG[s] / 255;
      let b = prepared.palB[s] / 255;
      const isLight = prepared.palIsLight[s];
      let glow = prepared.palGlow[s];
      if (isLight) {
        const on = prepared.palBlinkOn[s];
        const off = prepared.palBlinkOff[s];
        if (!(off === 0 || frame % (on + off) < on)) {
          r *= 0.22;
          g *= 0.22;
          b *= 0.22;
          glow = 0.35;
        }
      }
      const row0 = s * 4;
      tex[row0] = r;
      tex[row0 + 1] = g;
      tex[row0 + 2] = b;
      tex[row0 + 3] = prepared.palRoughness[s];
      const row1 = (256 + s) * 4;
      tex[row1] = prepared.palSpecular[s];
      tex[row1 + 1] = glow;
      tex[row1 + 2] = isLight;
      tex[row1 + 3] = 1;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.texPalette);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 256, 2, 0, gl.RGBA, gl.FLOAT, tex);
    this.uploadedPaletteKey = key;
  }

  private uploadVolume(prepared: PreparedPTAsset, volume: PTVolume, frame: number): void {
    const gl = this.gl;
    if (this.uploadedVolumeKey !== volume.versionKey) {
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.bindTexture(gl.TEXTURE_3D, this.texVoxel3D);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8UI, volume.gSx, volume.gSy, volume.gSz, 0, gl.RED_INTEGER, gl.UNSIGNED_BYTE, volume.voxelPal);
      gl.bindTexture(gl.TEXTURE_3D, this.texBrick3D);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8UI, volume.bSx, volume.bSy, volume.bSz, 0, gl.RED_INTEGER, gl.UNSIGNED_BYTE, volume.brickOcc);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      this.uploadedVolumeKey = volume.versionKey;
    }
    const tex = new Float32Array(256 * 2 * 4);
    for (let s = 0; s < volume.lightCount; s++) {
      const src = s * 4;
      const palIdx = Math.round(volume.lightPositions[src + 3]);
      tex[src] = volume.lightPositions[src];
      tex[src + 1] = volume.lightPositions[src + 1];
      tex[src + 2] = volume.lightPositions[src + 2];
      tex[src + 3] = 1;
      const on = prepared.palBlinkOn[palIdx] || 1;
      const off = prepared.palBlinkOff[palIdx] || 0;
      const lit = off === 0 || frame % (on + off) < on;
      const glow = lit ? prepared.palGlow[palIdx] || 1.5 : 0;
      const dst = (256 + s) * 4;
      tex[dst] = (prepared.palR[palIdx] / 255) * glow;
      tex[dst + 1] = (prepared.palG[palIdx] / 255) * glow;
      tex[dst + 2] = (prepared.palB[palIdx] / 255) * glow;
      tex[dst + 3] = lit ? 1 : 0;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.texLight);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 256, 2, 0, gl.RGBA, gl.FLOAT, tex);
  }

  private uploadPartMatrices(posedZero: PTPosedPart[]): void {
    const gl = this.gl;
    const count = Math.max(1, posedZero.length);
    const tex = new Float32Array(4 * count * 4);
    for (let t = 0; t < posedZero.length; t++) {
      const { cp, M, T } = posedZero[t];
      const o = t * 16;
      tex[o + 0] = M[0];
      tex[o + 1] = M[1];
      tex[o + 2] = M[2];
      tex[o + 3] = T[0];
      tex[o + 4] = M[3];
      tex[o + 5] = M[4];
      tex[o + 6] = M[5];
      tex[o + 7] = T[1];
      tex[o + 8] = M[6];
      tex[o + 9] = M[7];
      tex[o + 10] = M[8];
      tex[o + 11] = T[2];
      tex[o + 12] = cp.ox0;
      tex[o + 13] = cp.oy0;
      tex[o + 14] = cp.oz0;
      tex[o + 15] = 0;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.texPartMat);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 4, count, 0, gl.RGBA, gl.FLOAT, tex);
  }

  private readbackToCanvas(
    fbo: WebGLFramebuffer | null,
    w: number,
    h: number,
    canvas: HTMLCanvasElement,
    is1x: boolean,
  ): void {
    const gl = this.gl;
    const size = w * h * 4;
    let buf = is1x ? this.pixelBuf1x : this.pixelBufSS;
    if (!buf || buf.length !== size) {
      buf = new Uint8Array(size);
      if (is1x) this.pixelBuf1x = buf;
      else this.pixelBufSS = buf;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const img = ctx.createImageData(w, h);
    const data = img.data;
    const row = w * 4;
    for (let y = 0; y < h; y++) {
      const src = (h - 1 - y) * row;
      const dst = y * row;
      data.set(buf.subarray(src, src + row), dst);
    }
    ctx.putImageData(img, 0, 0);
  }

  private runPostOnly(
    settings: PTRenderSettings,
    prev: PTBakeOutput,
    denoisedPingIdx: number,
    shadowDataPass = false,
  ): PTBakeOutput {
    const start = performance.now();
    const gl = this.gl;
    this.runPostPipeline(settings, denoisedPingIdx, prev.wSS, prev.hSS, prev.w1x, prev.h1x, shadowDataPass);
    gl.finish();
    this.readbackToCanvas(this.fboOut1x, prev.w1x, prev.h1x, this.scratchCanvas1x, true);
    let ssReady = false;
    const getCanvasSS = () => {
      if (!ssReady) {
        this.readbackToCanvas(this.fboPostSS, prev.wSS, prev.hSS, this.scratchCanvasSS, false);
        unpremultiplyAlphaCanvas(this.scratchCanvasSS);
        ssReady = true;
      }
      return this.scratchCanvasSS;
    };
    const postMs = performance.now() - start;
    return {
      ...prev,
      canvas1x: this.scratchCanvas1x,
      getCanvasSS,
      stats: { ...prev.stats, postMs },
    };
  }

  private runPostPipeline(
    settings: PTRenderSettings,
    denoisedPingIdx: number,
    wSS: number,
    hSS: number,
    w1x: number,
    h1x: number,
    shadowDataPass = false,
  ): void {
    const gl = this.gl;
    const pingTex = this.texPing[denoisedPingIdx];
    const shadowPassInt = shadowDataPass ? 1 : 0;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboPostSS);
    gl.viewport(0, 0, wSS, hSS);
    gl.useProgram(this.progPostTone);
    gl.bindVertexArray(this.emptyVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, pingTex);
    gl.uniform1i(gl.getUniformLocation(this.progPostTone, 'uColorTex'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.texPos);
    gl.uniform1i(gl.getUniformLocation(this.progPostTone, 'uPosTex'), 1);
    const invGamma =
      Math.abs(settings.gamma - 1) >= 0.005
        ? 1 / Math.max(0.5, Math.min(2.2, settings.gamma))
        : 1;
    gl.uniform1f(gl.getUniformLocation(this.progPostTone, 'uInvGamma'), invGamma);
    gl.uniform1i(gl.getUniformLocation(this.progPostTone, 'uToneMap'), settings.toneMap === 'aces' ? 1 : 0);
    gl.uniform1i(gl.getUniformLocation(this.progPostTone, 'uSharpen'), settings.sharpen ? 1 : 0);
    gl.uniform1f(gl.getUniformLocation(this.progPostTone, 'uSharpAmount'), 0.42);
    gl.uniform1i(gl.getUniformLocation(this.progPostTone, 'uShadowDataPass'), shadowPassInt);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const filter = settings.aaFilter === 'lanczos' ? 0 : settings.aaFilter === 'box' ? 1 : 2;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboDownH);
    gl.viewport(0, 0, w1x, hSS);
    gl.useProgram(this.progDownsample);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texPostSS);
    gl.uniform1i(gl.getUniformLocation(this.progDownsample, 'uSrcTex'), 0);
    gl.uniform2i(gl.getUniformLocation(this.progDownsample, 'uSrcSize'), wSS, hSS);
    gl.uniform2i(gl.getUniformLocation(this.progDownsample, 'uDstSize'), w1x, hSS);
    gl.uniform1i(gl.getUniformLocation(this.progDownsample, 'uAxis'), 0);
    gl.uniform1i(gl.getUniformLocation(this.progDownsample, 'uFilter'), filter);
    gl.uniform1f(gl.getUniformLocation(this.progDownsample, 'uSS'), settings.maxSupersample);
    gl.uniform1i(gl.getUniformLocation(this.progDownsample, 'uUnpremul'), 0);
    gl.uniform1i(gl.getUniformLocation(this.progDownsample, 'uShadowDataPass'), shadowPassInt);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboOut1x);
    gl.viewport(0, 0, w1x, h1x);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texDownH);
    gl.uniform2i(gl.getUniformLocation(this.progDownsample, 'uSrcSize'), w1x, hSS);
    gl.uniform2i(gl.getUniformLocation(this.progDownsample, 'uDstSize'), w1x, h1x);
    gl.uniform1i(gl.getUniformLocation(this.progDownsample, 'uAxis'), 1);
    gl.uniform1i(gl.getUniformLocation(this.progDownsample, 'uUnpremul'), 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /**
   * Read the per-pixel depth out of the G-buffer and encode it exactly like
   * the CPU bake. Must be called right after the G-buffer pass (while the
   * G-buffer textures hold this bake's data).
   *
   * How it maps to the CPU encoding: the CPU writes, per voxel pixel,
   * depth = dot(voxelCenter, VIEW) + nDot*0.5 — i.e. the depth of the FACE
   * CENTER. The G-buffer's texNorm.a (vDepth) is dot(surfacePoint, VIEW),
   * which AT the face center is the very same value (the face plane sits
   * 0.5 along the normal from the voxel center). So zBuf = vDepth directly
   * — the 0.5*nDot bias must NOT be added again. Within one face the PT
   * depth varies smoothly (true surface depth) while the CPU holds it
   * constant; the max over each ss x ss block picks the nearest surface,
   * matching the z-buffer's "larger depth wins" rule. Expected difference
   * vs the CPU depth: 0 on most pixels, occasionally +-1 enc level.
   * Validity comes from texPos.a: 1.0 = voxel, 2.0 = ground, 0.0 = empty
   * (ground and empty both encode as 0, like the CPU path).
   * Returns null if the readback fails (caller must degrade gracefully).
   */
  private readPTDepth(
    wSS: number,
    hSS: number,
    w1x: number,
    h1x: number,
    ss: number,
  ): HTMLCanvasElement | null {
    try {
      const gl = this.gl;
      const count = wSS * hSS * 4;
      let posF: Float32Array;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboGBuf);
      if (this.hasFloat32RT) {
        const buf = new Float32Array(count);
        gl.readBuffer(gl.COLOR_ATTACHMENT0);
        gl.readPixels(0, 0, wSS, hSS, gl.RGBA, gl.FLOAT, buf);
        posF = buf;
      } else {
        const buf = new Uint16Array(count);
        gl.readBuffer(gl.COLOR_ATTACHMENT0);
        gl.readPixels(0, 0, wSS, hSS, gl.RGBA, gl.HALF_FLOAT, buf);
        posF = halfFloatToFloat32(buf);
      }
      const normH = new Uint16Array(count);
      gl.readBuffer(gl.COLOR_ATTACHMENT1);
      gl.readPixels(0, 0, wSS, hSS, gl.RGBA, gl.HALF_FLOAT, normH);
      const normF = halfFloatToFloat32(normH);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);

      const zMax = new Float32Array(w1x * h1x).fill(-Infinity);
      for (let y = 0; y < hSS; y++) {
        const srcRow = (hSS - 1 - y) * wSS; // readPixels is bottom-up; flip to top-down
        const dstY = Math.floor(y / ss);
        for (let x = 0; x < wSS; x++) {
          const i = (srcRow + x) * 4;
          const posA = posF[i + 3];
          if (posA < 0.5 || posA > 1.5) continue; // empty (0.0) or ground (2.0)
          const z = normF[i + 3]; // vDepth = dot(surfacePoint, VIEW)
          const di = dstY * w1x + Math.floor(x / ss);
          if (z > zMax[di]) zMax[di] = z;
        }
      }

      const canvas = this.scratchDepthCanvas;
      canvas.width = w1x;
      canvas.height = h1x;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      const img = ctx.createImageData(w1x, h1x);
      const data = img.data;
      for (let p = 0; p < w1x * h1x; p++) {
        const z = zMax[p];
        if (z === -Infinity) continue; // stays (0,0,0,0): empty or ground
        const enc = encodePTDepthValue(z);
        data[p * 4] = enc;
        data[p * 4 + 1] = enc;
        data[p * 4 + 2] = enc;
        data[p * 4 + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      return canvas;
    } catch (e) {
      console.warn('PT depth readback failed:', e);
      return null;
    }
  }

  async bake(
    char: VoxelCharacter,
    req: PTBakeRequest,
  ): Promise<{ output: PTBakeOutput; denoisedPingIdx: number }> {
    const start = performance.now();
    const gl = this.gl;
    const settings = req.settings;
    const clip = char.animations?.[req.animName];
    const timeSec =
      req.timeSec ?? (clip ? (req.frame / 4) * (clip.duration || 3.6) : 0);
    const prepared = preparePTAsset(char);
    this.uploadAssetGeometry(prepared);
    this.uploadPalette(prepared, req.frame);
    const { volume, preparedZero } = buildPTVolume(
      prepared,
      req.animName,
      timeSec,
      this.max3DSize,
    );
    this.uploadVolume(prepared, volume, req.frame);
    this.uploadPartMatrices(preparedZero);

    // Framing: the atlas passes a shared frame (frameOverride); otherwise
    // auto-frame from this job's pose (demo behaviour, incl. voxelScale).
    let frame: PTFrame;
    if (req.frameOverride) {
      frame = req.frameOverride;
    } else {
      const posed =
        req.yawDeg === 0
          ? preparedZero
          : computePTPose(prepared, req.animName, timeSec, req.yawDeg);
      const sunVec = sunVectorFromAzEl(settings.sunAzimuth, settings.sunElevation);
      const softness = settings.softShadows ? settings.sunSoftness : 0;
      const bounds = computePTFrameBounds(
        posed,
        sunVec,
        settings.maxDomeDist,
        softness,
        true,
      );
      frame = {
        ...bounds,
        ...fitPTFrame(bounds, req.viewW, req.viewH, settings.voxelScale ?? 1),
        margin: 2,
      };
    }

    const w1x = frame.baseW;
    const h1x = frame.baseH;
    let ss = Math.max(1, Math.min(4, Math.round(settings.maxSupersample)));
    for (
      ;
      ss > 1 && (w1x * ss > this.maxTex2DSize || h1x * ss > this.maxTex2DSize);
    ) {
      ss--;
    }
    const wSS = w1x * ss;
    const hSS = h1x * ss;
    const marginPx = frame.margin * ss;
    const sc = frame.fitScale * ss;
    this.ensureRenderTargets(wSS, hSS, w1x, h1x);

    const gbufStart = performance.now();
    const yawMat = eulerToMat3([0, req.yawDeg, 0]);
    const invYawMat = eulerToMat3([0, -req.yawDeg, 0]);
    // uniformMatrix3fv takes column-major; transpose the row-major matrices.
    const yawMatCM = new Float32Array([
      yawMat[0], yawMat[3], yawMat[6],
      yawMat[1], yawMat[4], yawMat[7],
      yawMat[2], yawMat[5], yawMat[8],
    ]);
    const invYawMatCM = new Float32Array([
      invYawMat[0], invYawMat[3], invYawMat[6],
      invYawMat[1], invYawMat[4], invYawMat[7],
      invYawMat[2], invYawMat[5], invYawMat[8],
    ]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboGBuf);
    gl.viewport(0, 0, wSS, hSS);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.depthMask(true);
    gl.clearBufferfv(gl.COLOR, 0, new Float32Array([0, 0, 0, 0]));
    gl.clearBufferfv(gl.COLOR, 1, new Float32Array([0, 1, 0, 0]));
    gl.clearBufferfv(gl.COLOR, 2, new Float32Array([0, 0, 0, 0]));
    gl.clearBufferfi(gl.DEPTH_STENCIL, 0, 1, 0);
    const groundMode = req.groundShadowMode ?? 'combined';
    if (groundMode !== 'shadowOnly') {
      gl.useProgram(this.progGBufVoxel);
      gl.bindVertexArray(this.faceVao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.texPartMat);
      gl.uniform1i(gl.getUniformLocation(this.progGBufVoxel, 'uPartMatTex'), 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.texPalette);
      gl.uniform1i(gl.getUniformLocation(this.progGBufVoxel, 'uPaletteTex'), 1);
      gl.uniformMatrix3fv(gl.getUniformLocation(this.progGBufVoxel, 'uYawMat'), false, yawMatCM);
      gl.uniform3f(gl.getUniformLocation(this.progGBufVoxel, 'uViewVec'), PT_VIEW[0], PT_VIEW[1], PT_VIEW[2]);
      gl.uniform2f(gl.getUniformLocation(this.progGBufVoxel, 'uBufSize'), wSS, hSS);
      gl.uniform2f(gl.getUniformLocation(this.progGBufVoxel, 'uDepthRange'), frame.minDepth - 2, frame.maxDepth + 2);
      gl.uniform1f(gl.getUniformLocation(this.progGBufVoxel, 'uOriginX'), frame.originX);
      gl.uniform1f(gl.getUniformLocation(this.progGBufVoxel, 'uGroundY'), frame.groundY);
      gl.uniform1f(gl.getUniformLocation(this.progGBufVoxel, 'uSc'), sc);
      gl.uniform1f(gl.getUniformLocation(this.progGBufVoxel, 'uSS'), ss);
      gl.uniform1f(gl.getUniformLocation(this.progGBufVoxel, 'uMargin'), marginPx);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, prepared.faceCount);
    }
    if (groundMode !== 'none') {
      gl.useProgram(this.progGBufGround);
      gl.bindVertexArray(this.emptyVao);
      gl.uniformMatrix3fv(gl.getUniformLocation(this.progGBufGround, 'uInvYawMat'), false, invYawMatCM);
      gl.uniform3f(gl.getUniformLocation(this.progGBufGround, 'uViewVec'), PT_VIEW[0], PT_VIEW[1], PT_VIEW[2]);
      gl.uniform4f(gl.getUniformLocation(this.progGBufGround, 'uGroundRect'), frame.groundMinX, frame.groundMaxX, frame.groundMinZ, frame.groundMaxZ);
      gl.uniform2f(gl.getUniformLocation(this.progGBufGround, 'uBufSize'), wSS, hSS);
      gl.uniform2f(gl.getUniformLocation(this.progGBufGround, 'uDepthRange'), frame.minDepth - 2, frame.maxDepth + 2);
      gl.uniform1f(gl.getUniformLocation(this.progGBufGround, 'uOriginX'), frame.originX);
      gl.uniform1f(gl.getUniformLocation(this.progGBufGround, 'uGroundY'), frame.groundY);
      gl.uniform1f(gl.getUniformLocation(this.progGBufGround, 'uSc'), sc);
      gl.uniform1f(gl.getUniformLocation(this.progGBufGround, 'uSS'), ss);
      gl.uniform1f(gl.getUniformLocation(this.progGBufGround, 'uMargin'), marginPx);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.disable(gl.DEPTH_TEST);
    gl.finish();

    // Depth comes from the G-buffer before the PT passes touch the textures.
    const depthCanvas = groundMode === 'shadowOnly' ? null : this.readPTDepth(wSS, hSS, w1x, h1x, ss);

    const gbufferMs = performance.now() - gbufStart;
    const traceStart = performance.now();
    const totalSamples =
      settings.aoMode === 'ray'
        ? Math.max(1, Math.min(128, Math.round(settings.aoRays || 16)))
        : 1;
    const samplesPerPass = totalSamples <= 16 ? totalSamples : 8;
    const passes = Math.ceil(totalSamples / samplesPerPass);
    const sunVec = sunVectorFromAzEl(settings.sunAzimuth, settings.sunElevation);
    const sunDirModel = mat3Vec(invYawMat, sunVec);
    const viewDirModel = mat3Vec(invYawMat, PT_VIEW);
    const groundBounceColor = resolvePTGroundBounceColor(settings.terrainPalette);
    let denoisedPingIdx = 0;
    const aoModeInt = settings.aoMode === 'off' ? 0 : settings.aoMode === 'analytic' ? 1 : 2;
    for (let pass = 0; pass < passes; pass++) {
      if (req.shouldCancel && req.shouldCancel()) {
        throw new DOMException('Cancelled', 'AbortError');
      }
      const outIdx = pass % 2;
      const inIdx = 1 - outIdx;
      const samplesThisPass =
        pass === passes - 1 ? totalSamples - pass * samplesPerPass : samplesPerPass;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboPing[outIdx]);
      gl.viewport(0, 0, wSS, hSS);
      gl.useProgram(this.progPathTrace);
      gl.bindVertexArray(this.emptyVao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.texPos);
      gl.uniform1i(gl.getUniformLocation(this.progPathTrace, 'uPosTex'), 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.texNorm);
      gl.uniform1i(gl.getUniformLocation(this.progPathTrace, 'uNormTex'), 1);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.texAlbedo);
      gl.uniform1i(gl.getUniformLocation(this.progPathTrace, 'uAlbedoTex'), 2);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, this.texPing[inIdx]);
      gl.uniform1i(gl.getUniformLocation(this.progPathTrace, 'uAccumTex'), 3);
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_3D, this.texVoxel3D);
      gl.uniform1i(gl.getUniformLocation(this.progPathTrace, 'uVoxelTex'), 4);
      gl.activeTexture(gl.TEXTURE5);
      gl.bindTexture(gl.TEXTURE_3D, this.texBrick3D);
      gl.uniform1i(gl.getUniformLocation(this.progPathTrace, 'uBrickTex'), 5);
      gl.activeTexture(gl.TEXTURE6);
      gl.bindTexture(gl.TEXTURE_2D, this.texPalette);
      gl.uniform1i(gl.getUniformLocation(this.progPathTrace, 'uPaletteTex'), 6);
      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D, this.texLight);
      gl.uniform1i(gl.getUniformLocation(this.progPathTrace, 'uLightTex'), 7);
      gl.uniform3i(gl.getUniformLocation(this.progPathTrace, 'uGridMin'), volume.bMinX, volume.bMinY, volume.bMinZ);
      gl.uniform3i(gl.getUniformLocation(this.progPathTrace, 'uGridSize'), volume.gSx, volume.gSy, volume.gSz);
      gl.uniform3i(gl.getUniformLocation(this.progPathTrace, 'uBrickSize'), volume.bSx, volume.bSy, volume.bSz);
      gl.uniform3f(gl.getUniformLocation(this.progPathTrace, 'uSunDir'), sunDirModel[0], sunDirModel[1], sunDirModel[2]);
      gl.uniform3f(gl.getUniformLocation(this.progPathTrace, 'uViewDirModel'), viewDirModel[0], viewDirModel[1], viewDirModel[2]);
      gl.uniform1f(gl.getUniformLocation(this.progPathTrace, 'uSunIntensity'), settings.sunIntensity);
      gl.uniform1f(gl.getUniformLocation(this.progPathTrace, 'uAmbientIntensity'), settings.ambientIntensity);
      gl.uniform1f(gl.getUniformLocation(this.progPathTrace, 'uMaxDomeDist'), settings.maxDomeDist);
      gl.uniform1f(gl.getUniformLocation(this.progPathTrace, 'uSunSoftness'), settings.softShadows ? settings.sunSoftness : 0);
      gl.uniform1f(gl.getUniformLocation(this.progPathTrace, 'uGiStrength'), settings.giStrength);
      gl.uniform1f(gl.getUniformLocation(this.progPathTrace, 'uSpecStrength'), settings.specularStrength);
      gl.uniform3f(gl.getUniformLocation(this.progPathTrace, 'uGroundColor'), groundBounceColor[0], groundBounceColor[1], groundBounceColor[2]);
      gl.uniform1f(gl.getUniformLocation(this.progPathTrace, 'uGroundReflectance'), PT_GROUND_REFLECTANCE);
      gl.uniform1f(gl.getUniformLocation(this.progPathTrace, 'uGroundBounceRange'), PT_GROUND_BOUNCE_RANGE);
      gl.uniform1f(
        gl.getUniformLocation(this.progPathTrace, 'uGroundBounceStrength'),
        Math.max(0, Math.min(100, settings.groundBounceStrength ?? 100)) / 100,
      );
      gl.uniform1i(gl.getUniformLocation(this.progPathTrace, 'uBounces'), Math.max(1, Math.min(3, settings.giBounces)));
      gl.uniform1i(gl.getUniformLocation(this.progPathTrace, 'uSamplesPerPass'), samplesThisPass);
      gl.uniform1i(gl.getUniformLocation(this.progPathTrace, 'uPassIndex'), pass);
      gl.uniform1i(gl.getUniformLocation(this.progPathTrace, 'uTotalSamples'), totalSamples);
      gl.uniform1i(gl.getUniformLocation(this.progPathTrace, 'uAoMode'), aoModeInt);
      gl.uniform1i(gl.getUniformLocation(this.progPathTrace, 'uShadowMode'), settings.shadowMode === 'sun' ? 1 : 0);
      gl.uniform1i(gl.getUniformLocation(this.progPathTrace, 'uEmissiveGI'), settings.emissiveGI ? 1 : 0);
      gl.uniform1i(gl.getUniformLocation(this.progPathTrace, 'uLightCount'), volume.lightCount);
      gl.uniform1i(gl.getUniformLocation(this.progPathTrace, 'uShadowDataPass'), groundMode === 'shadowOnly' ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      denoisedPingIdx = outIdx;
      if (pass < passes - 1) {
        gl.flush();
        if (req.onProgress) {
          req.onProgress(Math.min(totalSamples, (pass + 1) * samplesPerPass), totalSamples);
        }
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }
    gl.finish();
    const traceMs = performance.now() - traceStart;
    const denoiseStart = performance.now();
    const runFullDenoise = groundMode !== 'shadowOnly' && settings.denoise && settings.aoMode === 'ray';
    const runGroundDenoise =
      groundMode !== 'none' &&
      !runFullDenoise &&
      (settings.denoise || settings.softShadows) &&
      (settings.aoMode !== 'off' || groundMode === 'shadowOnly');
    if (runFullDenoise || runGroundDenoise) {
      const steps = runFullDenoise ? [1, 2, 4, 8] : [1, 2, 4];
      gl.useProgram(this.progDenoise);
      gl.bindVertexArray(this.emptyVao);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.texPos);
      gl.uniform1i(gl.getUniformLocation(this.progDenoise, 'uPosTex'), 1);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.texNorm);
      gl.uniform1i(gl.getUniformLocation(this.progDenoise, 'uNormTex'), 2);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, this.texAlbedo);
      gl.uniform1i(gl.getUniformLocation(this.progDenoise, 'uAlbedoTex'), 3);
      gl.uniform1i(gl.getUniformLocation(this.progDenoise, 'uGroundOnly'), runGroundDenoise ? 1 : 0);
      for (const step of steps) {
        const dstIdx = 1 - denoisedPingIdx;
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboPing[dstIdx]);
        gl.viewport(0, 0, wSS, hSS);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.texPing[denoisedPingIdx]);
        gl.uniform1i(gl.getUniformLocation(this.progDenoise, 'uColorTex'), 0);
        gl.uniform1i(gl.getUniformLocation(this.progDenoise, 'uStepSize'), step);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        denoisedPingIdx = dstIdx;
      }
      gl.finish();
    }
    const denoiseMs = performance.now() - denoiseStart;
    const postStart = performance.now();
    this.runPostPipeline(settings, denoisedPingIdx, wSS, hSS, w1x, h1x, groundMode === 'shadowOnly');
    gl.finish();
    this.readbackToCanvas(this.fboOut1x, w1x, h1x, this.scratchCanvas1x, true);
    let ssReady = false;
    const getCanvasSS = () => {
      if (!ssReady) {
        this.readbackToCanvas(this.fboPostSS, wSS, hSS, this.scratchCanvasSS, false);
        unpremultiplyAlphaCanvas(this.scratchCanvasSS);
        ssReady = true;
      }
      return this.scratchCanvasSS;
    };
    const postMs = performance.now() - postStart;
    const bakeMs = performance.now() - start;
    const rayCountEst = Math.round(wSS * hSS * 0.55);
    const bounces = settings.aoMode === 'ray' ? settings.giBounces : 1;
    const output: PTBakeOutput = {
      canvas1x: this.scratchCanvas1x,
      getCanvasSS,
      depthCanvas,
      w1x,
      h1x,
      wSS,
      hSS,
      ss,
      fitScale: frame.fitScale,
      stats: {
        bakeMs,
        gbufferMs,
        traceMs,
        denoiseMs,
        postMs,
        faces: prepared.faceCount,
        spp: totalSamples,
        bounces,
        rayCountEst: rayCountEst * totalSamples * (1 + bounces),
        lightCount: volume.lightCount,
        spriteW: w1x,
        spriteH: h1x,
        ss,
        renderer: 'webgl2',
        cacheHit: req.yawDeg !== PT_8_ANGLES[0].yawDeg ? 1 : 0,
        cacheMiss: 0,
      },
    };
    return { output, denoisedPingIdx };
  }

  dispose(): void {
    const gl = this.gl;
    gl.deleteProgram(this.progGBufVoxel);
    gl.deleteProgram(this.progGBufGround);
    gl.deleteProgram(this.progPathTrace);
    gl.deleteProgram(this.progDenoise);
    gl.deleteProgram(this.progPostTone);
    gl.deleteProgram(this.progDownsample);
  }
}

/**
 * Create a PT renderer, or null when WebGL2 / the float render-target
 * extension is unavailable (caller falls back to the CPU bake — same
 * pattern as the demo, which falls back to its Canvas2D renderer).
 */
export function createPTRenderer(): VoxelPTRenderer | null {
  try {
    return new VoxelPTRenderer();
  } catch (e) {
    console.warn('VoxelPTRenderer unavailable, using CPU bake:', e);
    return null;
  }
}
