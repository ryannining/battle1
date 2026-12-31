import type { ProjectileBlendMode, TimeOfDay, WeatherType } from '../types/game';
import { getSunVectorFromBake, normalizeVoxelBakeSettings, type VoxelBakeSettings } from '../types/voxel';
import type { ThemeTerrainPalette } from '../lib/voxelThemes';
import type { ContinuousLandscape } from './landscapeGenerator';
import type { PixelSpriteAtlas } from './spriteAtlas';

const _hexRgbCache = new Map<string, Float32Array>();
const _hexValidRe = /^[0-9a-fA-F]{6}$/;

function hexToRgb01(hex: string | undefined, fallback: Float32Array): Float32Array {
  if (!hex) return fallback;
  const cached = _hexRgbCache.get(hex);
  if (cached) return cached;
  const clean = hex.trim().replace(/^#/, '');
  if (!_hexValidRe.test(clean)) return fallback;
  const rgb = new Float32Array([
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
  ]);
  if (_hexRgbCache.size < 256) _hexRgbCache.set(hex, rgb);
  return rgb;
}

const DEF_SOIL_DRY_MARS = new Float32Array([0.56, 0.39, 0.29]);
const DEF_SOIL_DRY_NORM = new Float32Array([0.61, 0.50, 0.34]);
const DEF_SOIL_RICH_MARS = new Float32Array([0.46, 0.31, 0.23]);
const DEF_SOIL_RICH_NORM = new Float32Array([0.49, 0.39, 0.25]);
const DEF_GRASS1_MARS = new Float32Array([0.49, 0.35, 0.27]);
const DEF_GRASS1_VOX = new Float32Array([0.43, 0.53, 0.21]);
const DEF_GRASS1_SMOOTH = new Float32Array([0.36, 0.45, 0.21]);
const DEF_GRASS2_MARS = new Float32Array([0.42, 0.30, 0.24]);
const DEF_GRASS2_VOX = new Float32Array([0.58, 0.67, 0.27]);
const DEF_GRASS2_SMOOTH = new Float32Array([0.46, 0.55, 0.27]);
const DEF_ROAD_MARS = new Float32Array([0.41, 0.34, 0.31]);
const DEF_ROAD_NORM = new Float32Array([0.62, 0.50, 0.35]);
const DEF_STONE_MARS = new Float32Array([0.46, 0.45, 0.43]);
const DEF_STONE_NORM = new Float32Array([0.65, 0.63, 0.58]);
const DEF_CLIFF_MARS = new Float32Array([0.43, 0.34, 0.30]);
const DEF_CLIFF_NORM = new Float32Array([0.51, 0.51, 0.47]);
const DEF_WATER_S_MARS = new Float32Array([0.28, 0.50, 0.58]);
const DEF_WATER_S_NORM = new Float32Array([0.26, 0.62, 0.74]);
const DEF_WATER_D_MARS = new Float32Array([0.14, 0.28, 0.38]);
const DEF_WATER_D_NORM = new Float32Array([0.11, 0.34, 0.48]);
const DEF_HAZE_DAY_MARS = new Float32Array([0.82, 0.58, 0.44]);
const DEF_HAZE_DAY_NORM = new Float32Array([0.76, 0.82, 0.88]);
const SHADOW_COL_BROWN = new Float32Array([0.14, 0.15, 0.18]);
const SHADOW_COL_STUDIO = new Float32Array([0.20, 0.22, 0.26]);
const SHADOW_COL_NIGHT = new Float32Array([0.36, 0.40, 0.48]);
const SHADOW_COL_DAY = new Float32Array([0.15, 0.18, 0.24]);

// Randomized wind direction & cloud layout seed per game launch
const LAUNCH_WIND_ANGLE = Math.random() * Math.PI * 2;
const LAUNCH_WIND_DIR = new Float32Array([
  Math.cos(LAUNCH_WIND_ANGLE),
  Math.sin(LAUNCH_WIND_ANGLE),
]);
const LAUNCH_CLOUD_SEED = new Float32Array([
  Math.random() * 512 + 19.3,
  Math.random() * 512 + 73.7,
]);

export function worldToIso25D(wx: number, wy: number, h = 0): { x: number; y: number } {
  return {
    x: (wx - wy) * 1.12,
    y: (wx + wy) * 0.56 - h * 1.25,
  };
}

export function iso25DToWorld(ix: number, iy: number): { wx: number; wy: number } {
  const a = ix / 1.12; // wx - wy
  const b = iy / 0.56; // wx + wy
  return {
    wx: (a + b) * 0.5,
    wy: (b - a) * 0.5,
  };
}

export function sampleHeightAt(landscape: ContinuousLandscape, wx: number, wy: number): number {
  const u = Math.max(0, Math.min(1, wx / landscape.worldSize)) * (landscape.heightSize - 1);
  const v = Math.max(0, Math.min(1, wy / landscape.worldSize)) * (landscape.heightSize - 1);
  const x0 = Math.floor(u);
  const y0 = Math.floor(v);
  const x1 = Math.min(landscape.heightSize - 1, x0 + 1);
  const y1 = Math.min(landscape.heightSize - 1, y0 + 1);
  const fx = u - x0;
  const fy = v - y0;
  const hs = landscape.heightSize;
  const h00 = landscape.heightmap[y0 * hs + x0];
  const h10 = landscape.heightmap[y0 * hs + x1];
  const h01 = landscape.heightmap[y1 * hs + x0];
  const h11 = landscape.heightmap[y1 * hs + x1];
  return (h00 * (1 - fx) + h10 * fx) * (1 - fy) + (h01 * (1 - fx) + h11 * fx) * fy;
}

/**
 * Geometri air terjun (port terrainv3.html): pita vertikal mengikuti garis
 * tengah sungai pada ruas yang menurun (slope > 0.08, total drop >= 1.2).
 * Fungsi murni — bisa diuji harness node tanpa WebGL. Mengembalikan array
 * vertex datar, 6 float per vertex: (x, y, z, u, v, totalArc).
 */
export function buildWaterfallVerts(
  landscape: ContinuousLandscape,
  waterLevel: number,
): number[] {
  const wfVerts: number[] = [];
  const wfCols = 8;
  const emitWaterfallRun = (
    runPts: { x: number; y: number; w: number; z: number }[],
    descending: boolean,
  ) => {
    if (runPts.length < 2) return;
    const ordered = descending ? runPts : runPts.slice().reverse();
    const totalDrop = Math.max(0, ordered[0].z - ordered[ordered.length - 1].z);
    if (totalDrop < 1.2) return;
    const arc = [0];
    for (let k = 1; k < ordered.length; k++)
      arc.push(
        arc[k - 1] +
          Math.hypot(ordered[k].x - ordered[k - 1].x, ordered[k].y - ordered[k - 1].y),
      );
    const totalArc = Math.max(1, arc[arc.length - 1]);
    const rings: { x: number; y: number; z: number; u: number; v: number }[][] = [];
    for (let k = 0; k < ordered.length; k++) {
      const p = ordered[k];
      const prev = ordered[Math.max(0, k - 1)];
      const next = ordered[Math.min(ordered.length - 1, k + 1)];
      const tx = next.x - prev.x;
      const ty = next.y - prev.y;
      const tLen = Math.hypot(tx, ty) || 1;
      const nx = -ty / tLen;
      const ny = tx / tLen;
      const halfW = p.w * 0.68;
      const vCoord = arc[k] / totalArc;
      const ring: { x: number; y: number; z: number; u: number; v: number }[] = [];
      for (let c = 0; c <= wfCols; c++) {
        const u = c / wfCols;
        const off = (u * 2 - 1) * halfW;
        const wx = p.x + nx * off;
        const wy = p.y + ny * off;
        ring.push({
          x: wx,
          y: wy,
          z: Math.max(sampleHeightAt(landscape, wx, wy) + 0.18, waterLevel + 0.12),
          u,
          v: vCoord,
        });
      }
      rings.push(ring);
    }
    for (let k = 0; k < rings.length - 1; k++) {
      const rA = rings[k];
      const rB = rings[k + 1];
      for (let c = 0; c < wfCols; c++) {
        const a0 = rA[c];
        const a1 = rA[c + 1];
        const b0 = rB[c];
        const b1 = rB[c + 1];
        wfVerts.push(
          a0.x, a0.y, a0.z, a0.u, a0.v, totalArc,
          a1.x, a1.y, a1.z, a1.u, a1.v, totalArc,
          b1.x, b1.y, b1.z, b1.u, b1.v, totalArc,
        );
        wfVerts.push(
          a0.x, a0.y, a0.z, a0.u, a0.v, totalArc,
          b1.x, b1.y, b1.z, b1.u, b1.v, totalArc,
          b0.x, b0.y, b0.z, b0.u, b0.v, totalArc,
        );
      }
    }
  };
  for (const sp of landscape.sampledRivers || []) {
    const pts = sp.pts || [];
    if (pts.length < 2) continue;
    let run: { x: number; y: number; w: number; z: number }[] = [];
    let runDir = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const segLen = Math.hypot(b.x - a.x, b.y - a.y);
      if (segLen < 0.5) continue;
      const za = sampleHeightAt(landscape, a.x, a.y);
      const zb = sampleHeightAt(landscape, b.x, b.y);
      const slope = (za - zb) / segLen;
      const segDir = slope > 0.08 ? 1 : slope < -0.08 ? -1 : 0;
      if (segDir !== 0 && (runDir === 0 || segDir === runDir)) {
        if (run.length === 0)
          run.push({ x: a.x, y: a.y, w: a.width ?? sp.width, z: za });
        run.push({ x: b.x, y: b.y, w: b.width ?? sp.width, z: zb });
        runDir = segDir;
      } else {
        if (run.length >= 2) emitWaterfallRun(run, runDir > 0);
        run = [];
        runDir = 0;
        if (segDir !== 0) {
          run.push({ x: a.x, y: a.y, w: a.width ?? sp.width, z: za });
          run.push({ x: b.x, y: b.y, w: b.width ?? sp.width, z: zb });
          runDir = segDir;
        }
      }
    }
    if (run.length >= 2) emitWaterfallRun(run, runDir > 0);
  }
  return wfVerts;
}

export function screenIsoToWorld(
  landscape: ContinuousLandscape,
  ix: number,
  iy: number,
): { wx: number; wy: number } {
  let est = iso25DToWorld(ix, iy);
  for (let i = 0; i < 3; i++) {
    const h = sampleHeightAt(landscape, est.wx, est.wy);
    est = iso25DToWorld(ix, iy + h * 1.25);
  }
  return est;
}

export interface TerrainAaaSettings {
  giBounce: number;
  creviceAo: number;
  cliffShadow: number;
  shoreFoam: number;
  waterCaustics: number;
  grassOverhang: number;
  acesToneMap: boolean;
}

export const DEFAULT_TERRAIN_AAA: TerrainAaaSettings = {
  giBounce: 0.8,
  creviceAo: 1,
  cliffShadow: 1,
  shoreFoam: 1,
  waterCaustics: 0.9,
  grassOverhang: 1.45,
  acesToneMap: true,
};

/**
 * Bakes cliff cast shadow (R), crevice AO (G), hemisphere sky exposure (B) and
 * normalized distance to shore (A) into an RGBA8 map. Ported from terrainv3.
 */
export function computeTerrainGiMap(
  landscape: ContinuousLandscape,
  light: { sunAzimuth: number; sunElevation: number },
): Uint8Array {
  const cl = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
  const hs = landscape.heightSize;
  const ws = landscape.worldSize;
  const hm = landscape.heightmap;
  const masks = landscape.terrainMasks;
  const wl = landscape.deepWaterLevel;
  const cellWorld = ws / Math.max(1, hs - 1);
  const n = hs * hs;
  const rawShadow = new Float32Array(n);
  const smoothShadow = new Float32Array(n);
  const aoArr = new Float32Array(n);
  const skyArr = new Float32Array(n);
  const azRad = (light.sunAzimuth * Math.PI) / 180;
  const elRad = (cl(light.sunElevation, 12, 86) * Math.PI) / 180;
  const dirX = Math.cos(azRad);
  const dirY = Math.sin(azRad);
  const heightPerCellSlope = Math.tan(elRad) * (cellWorld / 2.35);
  const marchSteps = 22;
  const aoDirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7071, 0.7071], [-0.7071, 0.7071], [0.7071, -0.7071], [-0.7071, -0.7071]];
  for (let y = 0; y < hs; y++) {
    for (let x = 0; x < hs; x++) {
      const idx = y * hs + x;
      const hOrigin = Math.max(hm[idx], wl + 0.05);
      let maxOccl = 0;
      for (let s = 1; s <= marchSteps; s++) {
        const distCells = s * 0.85;
        const sx = x + dirX * distCells;
        const sy = y + dirY * distCells;
        if (sx < 0 || sx > hs - 1 || sy < 0 || sy > hs - 1) break;
        const ix0 = Math.floor(sx);
        const iy0 = Math.floor(sy);
        const ix1 = Math.min(hs - 1, ix0 + 1);
        const iy1 = Math.min(hs - 1, iy0 + 1);
        const fx = sx - ix0;
        const fy = sy - iy0;
        const hSample =
          (hm[iy0 * hs + ix0] * (1 - fx) + hm[iy0 * hs + ix1] * fx) * (1 - fy) +
          (hm[iy1 * hs + ix0] * (1 - fx) + hm[iy1 * hs + ix1] * fx) * fy;
        const excess = hSample - (hOrigin + distCells * heightPerCellSlope);
        if (excess > 0) {
          const weighted = Math.min(1, excess / (0.55 + distCells * 0.14)) * (1 - (s / (marchSteps + 2)) * 0.35);
          if (weighted > maxOccl) maxOccl = weighted;
          if (maxOccl >= 0.98) break;
        }
      }
      rawShadow[idx] = 1 - maxOccl;
      let occSum = 0;
      let skySum = 0;
      for (let d = 0; d < 8; d++) {
        let bestAngle = 0;
        for (let r = 1; r <= 3; r++) {
          const nx = cl(Math.round(x + aoDirs[d][0] * r * 1.15), 0, hs - 1);
          const ny = cl(Math.round(y + aoDirs[d][1] * r * 1.15), 0, hs - 1);
          const dh = hm[ny * hs + nx] - hOrigin;
          if (dh > 0.05) {
            const slope = dh / (r * 2.4);
            if (slope > bestAngle) bestAngle = slope;
          }
        }
        const ho = bestAngle / (1 + bestAngle);
        occSum += ho;
        skySum += 1 - ho;
      }
      aoArr[idx] = cl(1 - (occSum / 8) * 1.35, 0.28, 1);
      skyArr[idx] = cl(skySum / 8, 0.2, 1);
    }
  }
  for (let y = 0; y < hs; y++) {
    for (let x = 0; x < hs; x++) {
      const i = y * hs + x;
      smoothShadow[i] =
        rawShadow[i] * 0.44 +
        (rawShadow[y * hs + Math.max(0, x - 1)] +
          rawShadow[y * hs + Math.min(hs - 1, x + 1)] +
          rawShadow[Math.max(0, y - 1) * hs + x] +
          rawShadow[Math.min(hs - 1, y + 1) * hs + x]) *
          0.14;
    }
  }
  const INF = 1e6;
  const distToShore = new Float32Array(n);
  const isW = (i: number) => hm[i] < wl || masks[i * 4] > 90;
  for (let y = 0; y < hs; y++) {
    for (let x = 0; x < hs; x++) {
      const idx = y * hs + x;
      const wHere = isW(idx);
      let edge = false;
      if (x > 0 && isW(idx - 1) !== wHere) edge = true;
      if (x < hs - 1 && isW(idx + 1) !== wHere) edge = true;
      if (y > 0 && isW(idx - hs) !== wHere) edge = true;
      if (y < hs - 1 && isW(idx + hs) !== wHere) edge = true;
      distToShore[idx] = edge ? 0 : INF;
    }
  }
  for (let y = 0; y < hs; y++) {
    for (let x = 0; x < hs; x++) {
      const i = y * hs + x;
      let b = distToShore[i];
      if (x > 0) b = Math.min(b, distToShore[i - 1] + 1);
      if (y > 0) b = Math.min(b, distToShore[i - hs] + 1);
      if (x > 0 && y > 0) b = Math.min(b, distToShore[i - hs - 1] + 1.414);
      if (x < hs - 1 && y > 0) b = Math.min(b, distToShore[i - hs + 1] + 1.414);
      distToShore[i] = b;
    }
  }
  for (let y = hs - 1; y >= 0; y--) {
    for (let x = hs - 1; x >= 0; x--) {
      const i = y * hs + x;
      let b = distToShore[i];
      if (x < hs - 1) b = Math.min(b, distToShore[i + 1] + 1);
      if (y < hs - 1) b = Math.min(b, distToShore[i + hs] + 1);
      if (x < hs - 1 && y < hs - 1) b = Math.min(b, distToShore[i + hs + 1] + 1.414);
      if (x > 0 && y < hs - 1) b = Math.min(b, distToShore[i + hs - 1] + 1.414);
      distToShore[i] = b;
    }
  }
  const out = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    out[i * 4] = cl(Math.round(smoothShadow[i] * 255), 0, 255);
    out[i * 4 + 1] = cl(Math.round(aoArr[i] * 255), 0, 255);
    out[i * 4 + 2] = cl(Math.round(skyArr[i] * 255), 0, 255);
    out[i * 4 + 3] = cl(Math.round(Math.min(1, distToShore[i] / 12) * 255), 0, 255);
  }
  return out;
}

export interface SpriteDrawItem {
  sortY: number;
  depth?: number;
  x: number;
  y: number;
  w: number;
  h: number;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  tintR: number;
  tintG: number;
  tintB: number;
  tintA: number;
  emissive: number;
  xray?: boolean;
  floor?: boolean;
  /** Khusus pohon di poligon hutan: alpha di tepi paling bawah sprite (0..0.5), naik ke 1.0 di 50% tinggi sprite. */
  forestBottomAlpha?: number;
  footX?: number;
  footY?: number;
  /** Opt-in: sprite ikut digelapkan oleh shadow di lightmap (sampel 3 titik per unit). */
  receiveShadowLight?: boolean;
  /** Hasil sampel lightmap per unit (dicatat sebelum ground shadow unit ditulis). */
  shadowLightR?: number;
  shadowLightG?: number;
  shadowLightB?: number;
  /**
   * Ground-shadow quad milik caster bergerak (pasukan/siege/warga/props kecil).
   * Ditulis ke lightmap SETELAH kegelapan unit dicatat, supaya unit tidak
   * menggelapkan dirinya sendiri.
   */
  unitCasterShadow?: boolean;
  /** Optional multi-theme atlas slot (0 = main theme atlas, 1..3 = guest theme atlases). */
  atlasIndex?: number;
  /** Optional screen-space rotation in radians around bottom-center pivot (e.g. fallen squad banner). */
  rot?: number;
}

export interface ZBufferEffects {
  enabled: boolean;
  xraySilhouette: boolean;
  softParticles: boolean;
  dynamicGlow: boolean;
  ssao: boolean;
  depthHaze: boolean;
  depthOfField: boolean;
  ssr: boolean;
  debugZBuffer: boolean;
}

// Launch default (17 Des 2026, pilihan Ryan): hanya fake voxel + diorama
// (depthOfField) + SSR yang aktif. Efek lain dimatikan secara default;
// pengguna tetap bisa menyalakannya manual dari menu grafik.
export const DEFAULT_ZBUFFER_EFFECTS: ZBufferEffects = {
  enabled: true,
  xraySilhouette: false,
  softParticles: false,
  dynamicGlow: false,
  ssao: false,
  depthHaze: false,
  depthOfField: true,
  ssr: true,
  debugZBuffer: false,
};

export interface LineDrawItem {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  r: number;
  g: number;
  b: number;
  a: number;
  blendMode?: ProjectileBlendMode;
}

const TERRAIN_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aWorldPos;
layout(location = 1) in float aHeight;
layout(location = 2) in vec3 aNormal;

uniform vec2 uCam;
uniform vec2 uViewport;
uniform float uWorldSize;
uniform float uZoom;
uniform float uDepthMax;

out vec2 vUv;
out vec2 vWorldPos;
out float vHeight;
out vec3 vNormal;

void main() {
  vUv = aWorldPos / uWorldSize;
  vWorldPos = aWorldPos;
  vHeight = aHeight;
  vNormal = aNormal;

  float isoX = ((aWorldPos.x - aWorldPos.y) * 1.12 - uCam.x) * uZoom;
  float isoY = ((aWorldPos.x + aWorldPos.y) * 0.56 - aHeight * 1.25 - uCam.y) * uZoom;
  float depthWorld = (aWorldPos.x + aWorldPos.y) * 0.56 + aHeight * 0.45 - 1.2;
  float ndcZ = 1.0 - 2.0 * clamp(depthWorld / max(1.0, uDepthMax), 0.001, 0.999);

  float ndcX = (isoX / uViewport.x) * 2.0 - 1.0;
  float ndcY = 1.0 - (isoY / uViewport.y) * 2.0;
  gl_Position = vec4(ndcX, ndcY, ndcZ, 1.0);
}
`;

const TERRAIN_DEPTH_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aWorldPos;
layout(location = 1) in float aHeight;

uniform vec2 uCam;
uniform vec2 uViewport;
uniform float uZoom;
uniform float uDepthMax;

void main() {
  float isoX = ((aWorldPos.x - aWorldPos.y) * 1.12 - uCam.x) * uZoom;
  float isoY = ((aWorldPos.x + aWorldPos.y) * 0.56 - aHeight * 1.25 - uCam.y) * uZoom;
  float depthWorld = (aWorldPos.x + aWorldPos.y) * 0.56 + aHeight * 0.45 - 1.2;
  float ndcZ = 1.0 - 2.0 * clamp(depthWorld / max(1.0, uDepthMax), 0.001, 0.999);
  float ndcX = (isoX / uViewport.x) * 2.0 - 1.0;
  float ndcY = 1.0 - (isoY / uViewport.y) * 2.0;
  gl_Position = vec4(ndcX, ndcY, ndcZ, 1.0);
}
`;

const CLOUD_FS = `#version 300 es
precision highp float;

in vec2 vUv;

uniform sampler2D uNoiseTex;
uniform float uWorldSize;
uniform float uTime;
uniform vec2 uWindDir;
uniform vec2 uCloudSeed;
uniform float uGaleFactor;
uniform float uRainFactor;
uniform float uNightFactor;

out vec4 outColor;

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return texture(uNoiseTex, (i + u + 0.5) * (1.0 / 256.0)).r;
}

float cloudFbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    v += a * noise(p);
    p = rot * p * 2.04 + vec2(17.1, 31.7);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 worldPos = vUv * uWorldSize;
  float windSpd = 3.1 * mix(1.0, 1.65, clamp(uGaleFactor, 0.0, 1.0));
  vec2 driftPos = worldPos - uWindDir * (uTime * windSpd) + uCloudSeed;
  float evolve = uTime * 0.032;
  vec2 q = driftPos * 0.0048333; // 3x larger cloud shadows
  vec2 warp = vec2(
    cloudFbm(q + vec2(1.7, 9.2) + evolve * 0.24),
    cloudFbm(q + vec2(8.3, 2.8) - evolve * 0.19)
  );
  float base = cloudFbm(q + (warp - 0.5) * 0.90 + vec2(evolve * 0.16, -evolve * 0.11));
  float billow = cloudFbm(q * 2.10 + (warp - 0.5) * 1.10 - vec2(evolve * 0.20, evolve * 0.14));
  float cloudShape = base * 0.66 + billow * 0.34;
  float edgeLo = mix(0.515, 0.44, clamp(uRainFactor, 0.0, 1.0));
  float edgeHi = edgeLo + 0.18;
  float mask = smoothstep(edgeLo, edgeHi, cloudShape);
  float nightDim = 1.0 - clamp(uNightFactor, 0.0, 1.0) * 0.68;
  outColor = vec4(mask * nightDim, 0.0, 0.0, 1.0);
}
`;

const TERRAIN_FS = `#version 300 es
precision highp float;

in vec2 vUv;
in vec2 vWorldPos;
in float vHeight;
in vec3 vNormal;

uniform sampler2D uMaskTex;
uniform sampler2D uTrailTex;
uniform sampler2D uFogExploreTex;
uniform sampler2D uHeightTex;
uniform sampler2D uShadowLightTex;
uniform sampler2D uCanopyTex;
uniform sampler2D uGiTex;
uniform sampler2D uNoiseTex;
uniform sampler2D uCloudTex;
uniform sampler2D uSmoothBedTex; // R = bilinear effHeight, G = precomputed 9-tap lakeBedSmooth
uniform vec2 uBedUvScale;
uniform vec2 uBedUvBias;
uniform vec2 uViewport;
// Ukuran piksel FBO tempat terrain benar-benar digambar (bisa setengah viewport).
// Dipakai hanya untuk sampling light buffer berbasis gl_FragCoord.
uniform vec2 uFragViewport;
uniform float uWorldSize;
uniform float uHeightSize;
uniform float uZoom;
uniform float uVoxelTerrain;
uniform float uWaterLevel;
uniform float uWaterDepthMax;
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbientColor;
uniform float uNightFactor;
uniform float uRainFactor;
uniform float uSnowFactor;
uniform float uFogFactor;
uniform float uGaleFactor;
uniform float uMarsTheme;
uniform float uTerrainDetail;
uniform float uGrassShader; // 1 = garis rumput berdiri di area hijau (bawah gelap, atas terang)
uniform float uDetailContrast; // Ryan 19 Des: 0 = lembut/datar, 1 = standar, 2 = kasar (dari tema)
uniform vec3 uColSoilDry;
uniform vec3 uColSoilRich;
uniform vec3 uColGrass1;
uniform vec3 uColGrass2;
uniform vec3 uColRoad;
uniform vec3 uColStone;
uniform vec3 uColCliff;
uniform vec3 uColWaterShallow;
uniform vec3 uColWaterDeep;
uniform vec2 uTorches[16];
uniform int uTorchCount;
uniform vec4 uTownBounds[4];
uniform int uTownCount;
uniform int uTownPaletteActive[4];
uniform float uTownBlendRadius;
uniform vec3 uTownSoilDry[4];
uniform vec3 uTownSoilRich[4];
uniform vec3 uTownGrass1[4];
uniform vec3 uTownGrass2[4];
uniform vec3 uTownRoad[4];
uniform vec3 uTownStone[4];
uniform vec3 uTownCliff[4];
uniform vec3 uTownWaterShallow[4];
uniform vec3 uTownWaterDeep[4];
uniform float uWhiteStudio;
uniform float uWireframe; // debug: 1 = render garis triangle mesh terrain
uniform float uLightDebug; // debug: 1 = render pencahayaan murni (grayscale, tanpa albedo)
uniform float uHeightDebug; // debug: 1 = render ketinggian (biru rendah -> merah tinggi)
uniform float uWaterPaint; // debug: 0 = matikan shader air di terrain (murni terrain)
uniform float uMinTerrainZ; // tinggi terrain minimum (dasar laut terdalam)
uniform float uHideDeepBed; // 1 = terrain di dasar terdalam (tertutup air) tidak dirender
uniform sampler2D uWaterFieldTex; // field danau (0=land, 1=basin) — gate shader air sungai vs danau
uniform vec2 uWindDir;

// AAA Upgrade Uniforms
uniform float uAaaEnabled;
uniform float uAaaGiBounce;
uniform float uAaaCreviceAo;
uniform float uAaaCliffShadow;
uniform float uAaaShoreFoam;
uniform float uAaaCaustics;
uniform float uAaaGrassOverhang;
uniform float uAaaAces;

out vec4 outColor;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// 1-tap hardware bilinear cubic-Hermite value noise (replaces 4x hash3 per call)
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return texture(uNoiseTex, (i + u + 0.5) * (1.0 / 256.0)).r;
}

float quantizeTerrainHeight(vec2 wp, float worldToH, int maxIdx, float voxH, float invVoxH) {
  vec2 uv = clamp(wp * worldToH, 0.0, float(maxIdx));
  ivec2 p = clamp(ivec2(floor(uv + 0.5)), ivec2(0), ivec2(maxIdx));
  float h = texelFetch(uHeightTex, p, 0).r;
  return floor(h * invVoxH + 0.5) * voxH;
}

float smoothBedAt(vec2 wp, float invWorldSize) {
  vec2 uv = clamp(wp * invWorldSize, 0.0, 1.0) * uBedUvScale + uBedUvBias;
  return texture(uSmoothBedTex, uv).r;
}

float lakeBedSmoothAt(vec2 uv) {
  return texture(uSmoothBedTex, uv * uBedUvScale + uBedUvBias).g;
}

void main() {
  vec2 hitPos = vWorldPos;
  float hitZ = vHeight;
  vec3 hitNormal = vNormal;
  int hitFace = 0; // 0 = top/smooth, 1 = +X riser wall, 2 = +Y riser wall
  float hitColH = vHeight;
  float stepDrop = 0.0;
  float riserFrac = 0.0;
  float topContactAO = 1.0;
  float topEdgeRim = 0.0;
  const float VOX_W = 1.8;
  const float VOX_H = 1.5;
  const float INV_VOX_H = 1.0 / VOX_H;
  float invWorldSize = 1.0 / max(1.0, uWorldSize);
  float maxHIdxF = max(1.0, uHeightSize - 1.0);
  int maxHIdx = max(0, int(uHeightSize) - 1);
  float worldToH = maxHIdxF * invWorldSize;

  // Permukaan air danau = bidang datar z = uWaterLevel. Untuk tiap piksel,
  // cari titik perpotongan sinar isometrik dengan bidang itu; jika dasarnya
  // tenggelam dan terrain di piksel tidak lebih tinggi dari air, piksel itu
  // menampilkan air datar (proyeksi benar, tanpa menggeser/menonjolkan terrain).
  const float RAY_XY_PER_Z = 1.25 / 1.12;
  vec2 preUv = clamp(vWorldPos * invWorldSize, 0.0, 1.0);
  vec2 flatWaterPos = vWorldPos + vec2(RAY_XY_PER_Z) * (uWaterLevel - vHeight);
  // Precomputed 9-tap disk-convolved bed height (1 texture tap instead of 36 texelFetches!)
  bool flatWater = false;
  if (vHeight <= uWaterLevel + 0.06) {
    flatWater = lakeBedSmoothAt(preUv) < uWaterLevel - 0.06;
  }

  // Saat fake voxel aktif: area air tidak ikut di-terrace dan memakai heightmap
  // halus, jadi permukaan air memakai shader air yang sama dengan mode smooth
  // (riak, kilau, foam) sementara daratan tetap bervolume voxel.
  float preWaterMask = texture(uMaskTex, preUv).r;
  if (uVoxelTerrain > 0.5 && !flatWater && preWaterMask < 0.16) {
    float leadZ = 2.2 * VOX_H;
    float zStart = vHeight + leadZ;
    vec2 posStart = vWorldPos + vec2(RAY_XY_PER_Z * leadZ);
    vec2 colF = posStart / VOX_W;
    ivec2 col = ivec2(floor(colF));
    float invRate = VOX_W / RAY_XY_PER_Z;
    float sMaxX = max(1e-4, colF.x - float(col.x)) * invRate;
    float sMaxY = max(1e-4, colF.y - float(col.y)) * invRate;
    float sPrev = 0.0;
    float sLimit = 4.4 * VOX_H;
    int hitAxis = -1;
    bool foundHit = false;
    float prevColH = vHeight;

    for (int stepIdx = 0; stepIdx < 8; stepIdx++) {
      float zEntry = zStart - sPrev;
      vec2 colCenter = (vec2(col) + 0.5) * VOX_W;
      float colH = quantizeTerrainHeight(colCenter, worldToH, maxHIdx, VOX_H, INV_VOX_H);

      if (stepIdx > 0 && zEntry < colH) {
        hitFace = (hitAxis == 0) ? 1 : 2;
        hitNormal = (hitAxis == 0) ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
        hitPos = posStart - vec2(RAY_XY_PER_Z) * sPrev;
        hitZ = zEntry;
        hitColH = colH;
        riserFrac = clamp((colH - zEntry) * INV_VOX_H, 0.0, 4.0);
        // Reuse previous iteration's column height instead of re-fetching!
        stepDrop = max(0.0, colH - prevColH);
        // Smooth chamfer bevel at top lip and bottom foot of each voxel step + anti-alias sub-pixel grazing edges
        float stepUnits = max(0.25, stepDrop * INV_VOX_H);
        float topBevel = smoothstep(0.0, min(0.28, stepUnits * 0.42), riserFrac);
        float botBevel = 1.0 - smoothstep(stepUnits - min(0.26, stepUnits * 0.38), stepUnits, riserFrac);
        float bevelWeight = min(topBevel, botBevel);
        hitNormal = normalize(mix(vec3(0.0, 0.0, 1.0), hitNormal, bevelWeight * 0.88));
        foundHit = true;
        break;
      }

      float sNext = min(sMaxX, sMaxY);
      float zExit = zStart - sNext;
      if (zExit <= colH || sNext > sLimit) {
        float sHit = clamp(zStart - colH, 0.0, sLimit);
        hitFace = 0;
        hitNormal = vec3(0.0, 0.0, 1.0);
        hitPos = posStart - vec2(RAY_XY_PER_Z) * sHit;
        hitZ = colH;
        hitColH = colH;
        // Soft inner contour Contact AO from taller uphill neighbors (-X / -Y) + gentle lip bevel
        // Guard each neighbor lookup by localUv (always skips at least 2 of 4 fetches!)
        vec2 localUv = fract(hitPos / VOX_W);
        if (localUv.x < 0.62) {
          float hUpX = quantizeTerrainHeight(colCenter - vec2(VOX_W, 0.0), worldToH, maxHIdx, VOX_H, INV_VOX_H);
          if (hUpX > colH + 0.1) {
            float aoX = smoothstep(0.0, 0.62, localUv.x);
            topContactAO *= mix(0.84, 1.0, aoX);
            hitNormal = normalize(mix(vec3(0.28, 0.0, 0.96), hitNormal, smoothstep(0.0, 0.30, localUv.x)));
          }
        } else if (localUv.x > 0.72) {
          float hDnX = quantizeTerrainHeight(colCenter + vec2(VOX_W, 0.0), worldToH, maxHIdx, VOX_H, INV_VOX_H);
          if (colH > hDnX + 0.1) {
            topEdgeRim = max(topEdgeRim, smoothstep(0.72, 1.0, localUv.x));
          }
        }
        if (localUv.y < 0.62) {
          float hUpY = quantizeTerrainHeight(colCenter - vec2(0.0, VOX_W), worldToH, maxHIdx, VOX_H, INV_VOX_H);
          if (hUpY > colH + 0.1) {
            float aoY = smoothstep(0.0, 0.62, localUv.y);
            topContactAO *= mix(0.82, 1.0, aoY);
            hitNormal = normalize(mix(vec3(0.0, 0.28, 0.96), hitNormal, smoothstep(0.0, 0.30, localUv.y)));
          }
        } else if (localUv.y > 0.72) {
          float hDnY = quantizeTerrainHeight(colCenter + vec2(0.0, VOX_W), worldToH, maxHIdx, VOX_H, INV_VOX_H);
          if (colH > hDnY + 0.1) {
            topEdgeRim = max(topEdgeRim, smoothstep(0.72, 1.0, localUv.y));
          }
        }
        foundHit = true;
        break;
      }

      prevColH = colH;
      if (sMaxX < sMaxY) {
        sPrev = sMaxX;
        sMaxX += invRate;
        col.x -= 1;
        hitAxis = 0;
      } else {
        sPrev = sMaxY;
        sMaxY += invRate;
        col.y -= 1;
        hitAxis = 1;
      }
    }

    if (!foundHit) {
      hitPos = vWorldPos;
      hitZ = vHeight;
      hitNormal = vNormal;
    }
  }

  if (flatWater) {
    hitPos = flatWaterPos;
    hitZ = uWaterLevel;
    hitNormal = vec3(0.0, 0.0, 1.0);
    hitFace = 0;
    stepDrop = 0.0;
    riserFrac = 0.0;
    topContactAO = 1.0;
  }

  float bedSmooth = uWaterLevel;
  if (flatWater) {
    bedSmooth = smoothBedAt(flatWaterPos, invWorldSize);
    // Terrain yang tertutup penuh air di kedalaman minimum (dasar terdalam) tidak
    // perlu dirender: polygon air opak sudah menutupinya. Hanya dilewati saat air tampil.
    if (uHideDeepBed > 0.5 && bedSmooth <= uMinTerrainZ + 0.05) discard;
  }

  vec2 sampleUv = clamp(hitPos * invWorldSize, 0.0, 1.0);
  vec4 mask = texture(uMaskTex, sampleUv);
  vec4 giData = texture(uGiTex, sampleUv);
  // Mask air (R) hanya untuk sungai/parit; danau TIDAK ditulis ke mask R.
  // Jadi air sungai boleh masuk sampai bawah tepi poligon danau — sambungan
  // sungai-danau tidak putus (poligon danau menimpa di atasnya).
  float nonLakeWater = mask.r;
  // Ryan: air danau TIDAK dirender di terrain shader lagi — digantikan poligon
  // air terpisah (water fill polygon, forge3D style) yang dirender setelah
  // terrain. LakeAmt dinolkan; nonLakeWater (sungai/parit bermask) tetap.
  float lakeAmt = 0.0;
  // Shader air terrain HANYA untuk sungai/parit: mask air yang berada di
  // area/tepi danau (field >= 0.40, di-gate sebelum masuk band shallow)
  // tidak dirender — itu wilayah water fill polygon. (Ryan: perbaikan permanen
  // dari rim cyan di pinggir cekungan yang dikeluhkan berulang.)
  float fieldV = texture(uWaterFieldTex, preUv).r;
  // Gate sungai boleh memudar hanya SETELAH masuk area poligon danau (field
  // 0.46–0.54), supaya tidak ada celah antara ujung sungai dan tepi danau.
  float riverGate = 1.0 - smoothstep(0.48, 0.58, fieldV);
  float water = uWaterPaint > 0.5 ? nonLakeWater * riverGate : 0.0;
  float road = mask.g;
  float trench = mask.b;
  float grassVar = mask.a;

  // Rotated, domain-warped 3-octave FBM (can be toggled OFF in Settings for max FPS)
  float n1 = 0.5;
  float n2 = 0.5;
  float n3 = 0.5;
  float n4 = 0.5;
  vec2 voxPos = hitPos;
  float clod = 0.0;
  float fineGrain = 0.0;
  float detail = 0.5;
  float grassBlend = smoothstep(0.32, 0.68, grassVar);
  float pebble = 0.0;
  float tuft = 0.5;
  float subVoxHash = 0.5;

  if (uTerrainDetail > 0.5) {
    // THE fake-voxel noise path, used in BOTH modes: toggling Fake Voxel
    // changes only the terracing geometry, never the ground texture.
    float subVox = VOX_W * 0.5;
    vec2 subId = floor(hitPos / subVox);
    voxPos = (subId + 0.5) * subVox;
    subVoxHash = hash(subId);
    // Crisp micro-voxel FBM aligned to world-space sub-voxel grid
    float zoomFade = smoothstep(0.22, 0.58, uZoom);
    mat2 rot2 = mat2(0.80, -0.60, 0.60, 0.80);
    n1 = noise(voxPos * 0.06);
    n2 = noise((rot2 * voxPos) * 0.24);
    n3 = noise(voxPos * 0.55);
    n4 = mix(0.5, subVoxHash, zoomFade);
    clod = (n4 - 0.5) * 0.055;
    fineGrain = (n4 - 0.5) * 0.04;
    detail = n1 * 0.45 + n2 * 0.30 + n3 * 0.15 + n4 * 0.10;
    float grassRaw = grassVar * 0.58 + (n1 * 0.45 + n2 * 0.35 + n3 * 0.20) * 0.42;
    grassBlend = smoothstep(0.32, 0.58, grassRaw + (n4 - 0.5) * 0.12);
    pebble = step(0.88, n3 * 0.45 + subVoxHash * 0.55) * zoomFade;
    tuft = smoothstep(0.30, 0.70, n3 * 0.55 + n4 * 0.45);
  }

  // Ryan 19 Des: kontras variasi detail (dari tema, 0..2). Delta noise mikro
  // diskalakan di sekitar nilai tengahnya — 1.0 = tampilan standar lama.
  float dCon = clamp(uDetailContrast, 0.0, 2.0);
  detail = 0.5 + (detail - 0.5) * dCon;
  grassBlend = clamp(0.5 + (grassBlend - 0.5) * dCon, 0.0, 1.0);
  tuft = clamp(0.5 + (tuft - 0.5) * dCon, 0.0, 1.0);
  pebble *= clamp(dCon, 0.0, 1.5);
  clod *= dCon;
  fineGrain *= dCon;

  vec3 colSoilDry = uColSoilDry;
  vec3 colSoilRich = uColSoilRich;
  vec3 colGrass1 = uColGrass1;
  vec3 colGrass2 = uColGrass2;
  vec3 colRoad = uColRoad;
  vec3 colStone = uColStone;
  vec3 colCliff = uColCliff;
  vec3 colWaterShallow = uColWaterShallow;
  vec3 colWaterDeep = uColWaterDeep;

  // Blend guest theme terrain palettes smoothly around their respective fortresses
  if (uTownCount > 0) {
    float blendRad = max(12.0, uTownBlendRadius);
    float edgeNoise = (n1 - 0.5) * 56.0 + (n2 - 0.5) * 28.0;
    for (int i = 0; i < 4; i++) {
      if (i >= uTownCount) break;
      if (uTownPaletteActive[i] == 0) continue;
      vec4 tb = uTownBounds[i];
      float distBox = max(
        max(tb.x - hitPos.x, hitPos.x - tb.z),
        max(tb.y - hitPos.y, hitPos.y - tb.w)
      );
      float blendW = 1.0 - smoothstep(-8.0, blendRad, distBox + edgeNoise);
      if (blendW > 0.002) {
        colSoilDry = mix(colSoilDry, uTownSoilDry[i], blendW);
        colSoilRich = mix(colSoilRich, uTownSoilRich[i], blendW);
        colGrass1 = mix(colGrass1, uTownGrass1[i], blendW);
        colGrass2 = mix(colGrass2, uTownGrass2[i], blendW);
        colRoad = mix(colRoad, uTownRoad[i], blendW);
        colStone = mix(colStone, uTownStone[i], blendW);
        colCliff = mix(colCliff, uTownCliff[i], blendW);
        colWaterShallow = mix(colWaterShallow, uTownWaterShallow[i], blendW);
        colWaterDeep = mix(colWaterDeep, uTownWaterDeep[i], blendW);
      }
    }
  }

  vec3 dryLoam = colSoilDry;
  vec3 richEarth = colSoilRich;
  vec3 grassOlive = colGrass1;
  vec3 grassLush = colGrass2;

  vec3 soil = mix(richEarth, dryLoam, smoothstep(0.25, 0.75, n1 * 0.55 + n3 * 0.45));
  soil += (n4 - 0.5) * 0.07 * dCon + clod;
  soil = mix(soil, soil * 0.84 + vec3(0.06, 0.05, 0.04), pebble * 0.45);

  vec3 meadow = mix(grassOlive, grassLush, tuft);
  meadow += (n4 - 0.5) * 0.06 * dCon + fineGrain * 0.85;

  vec3 ground = mix(soil, meadow, grassBlend) + fineGrain * (1.0 - grassBlend * 0.25);
  vec3 topGrassSample = meadow;

  // Road & Stone Courtyard Paver spline blending across all generated Fortresses
  bool insideFortress = false;
  for (int i = 0; i < 4; i++) {
    if (i >= uTownCount) break;
    vec4 tb = uTownBounds[i];
    if (hitPos.x > tb.x - 10.0 && hitPos.x < tb.z + 10.0 && hitPos.y > tb.y - 10.0 && hitPos.y < tb.w + 10.0) {
      insideFortress = true;
      break;
    }
  }
  vec3 dirtTrack = mix(colRoad * 1.10, colRoad * 0.88, n2 * 0.6 + n3 * 0.4);
  dirtTrack += (n4 - 0.5) * 0.08 + clod * 0.65;
  dirtTrack = mix(dirtTrack, dirtTrack * 0.84 + vec3(0.06, 0.05, 0.04), pebble * 0.45);

  vec2 tileId = floor(voxPos * 0.45);
  vec2 tileUv = fract(voxPos * 0.45);
  float seam = min(min(tileUv.x, 1.0 - tileUv.x), min(tileUv.y, 1.0 - tileUv.y));
  float mortar = 1.0 - smoothstep(0.03, 0.10, seam);
  float tileVar = uTerrainDetail > 0.5 ? (hash(tileId) - 0.5) * 0.12 : 0.0;
  vec3 stonePaver = mix(colStone * 1.08, colStone * 0.91, n2 * 0.5 + n3 * 0.5) + tileVar + fineGrain * 0.6;
  stonePaver = mix(stonePaver, stonePaver * 0.68, mortar * 0.55);
  vec3 roadColor = insideFortress ? stonePaver : dirtTrack;
  float roadDither = (uTerrainDetail > 0.5) ? (subVoxHash - 0.5) * 0.22 : 0.0;
  float roadMaskAmt = smoothstep(0.18, 0.52, road + roadDither);
  if (!insideFortress) {
    // Subtle twin-rut shading inside braided dirt tracks
    float centerRut = 1.0 - smoothstep(0.0, 0.16, abs(road - 0.68));
    roadColor *= (1.0 - centerRut * 0.10);
  }
  ground = mix(ground, roadColor, roadMaskAmt);
  if (insideFortress) {
    // Subtle warm packed stone courtyard tint inside town walls
    ground = mix(ground, stonePaver * 0.96, 0.24);
  }

  // Siege trench spline shading with dark timber lip
  vec3 trenchColor = vec3(0.30, 0.22, 0.14);
  ground = mix(ground, trenchColor, smoothstep(0.15, 0.65, trench));

  // Snow dusting on hills & high ground
  if (uSnowFactor > 0.01) {
    float snowMask = smoothstep(0.35, 0.85, detail + (hitZ * 0.02)) * uSnowFactor * (1.0 - smoothstep(0.2, 0.6, water));
    ground = mix(ground, vec3(0.84, 0.88, 0.92), snowMask * 0.72);
  }

  // Dynamic troop footprint & wheel-rut trails that gradually recover according to weather
  float rawTrail = texture(uTrailTex, sampleUv).r;
  float landTrail = smoothstep(0.03, 0.88, rawTrail) * (1.0 - smoothstep(0.24, 0.56, water));
  if (landTrail > 0.005) {
    float surfaceScale = insideFortress ? 0.34 : 1.0;
    float tAmt = landTrail * surfaceScale;
    float trackGrain = 0.84 + 0.32 * noise(voxPos * 0.45);
    vec3 clearTrack = vec3(0.41, 0.33, 0.22) * trackGrain;
    vec3 mudTrack = vec3(0.23, 0.18, 0.13) * trackGrain;
    vec3 snowTrack = vec3(0.38, 0.39, 0.40) * trackGrain;
    vec3 dustTrack = vec3(0.55, 0.45, 0.31) * trackGrain;

    vec3 trailColor = clearTrack;
    trailColor = mix(trailColor, dustTrack, uGaleFactor * 0.85);
    trailColor = mix(trailColor, mudTrack, uRainFactor * 0.92);
    trailColor = mix(trailColor, snowTrack, uSnowFactor * 0.88);
    float trailOpacity = mix(0.62, 0.78, max(uRainFactor, uSnowFactor));
    ground = mix(ground, trailColor, clamp(tAmt * trailOpacity, 0.0, 0.82));
  }

  // Slope-based Grey Rocky Cliff Stone on sharp terrain inclines (both Smooth & Voxel modes)
  float slopeFlat = clamp(normalize(vNormal).z, 0.0, 1.0);
  float slopeRock = 1.0 - smoothstep(0.76, 0.935, slopeFlat);
  if (slopeRock > 0.01) {
    vec3 greyStoneBase = mix(vec3(0.44, 0.46, 0.50), colCliff * vec3(0.88, 0.91, 0.95), 0.35);
    float rockFacet = uTerrainDetail > 0.5
      ? (n2 * 0.55 + n3 * 0.45 - 0.5) * 0.22 + (n4 - 0.5) * 0.08
      : (floor(noise(hitPos * 0.16) * 4.0) / 4.0 - 0.5) * 0.10;
    float rockStrata = 1.0 - (uTerrainDetail > 0.5 ? 0.14 : 0.06) * (1.0 - smoothstep(0.0, 0.18, abs(fract(hitZ / 2.2) - 0.5)));
    vec3 steepStone = greyStoneBase * (1.0 + rockFacet) * rockStrata;
    ground = mix(ground, steepStone, clamp(slopeRock * 0.95, 0.0, 0.95));
  }

  // Stepped Voxel Cliff Faces, Rock Strata & Overhanging Grass Lip (AAA)
  if (uVoxelTerrain > 0.5 && hitFace > 0) {
    float isCliff = smoothstep(1.6 * VOX_H, 3.0 * VOX_H, stepDrop);
    if (isCliff > 0.01) {
      vec2 rockBlock = vec2(floor(hitPos.x / (VOX_W * 1.5)) + floor(hitPos.y / (VOX_W * 1.5)), floor(hitZ / (VOX_H * 1.25)));
      float strata = hash(rockBlock);
      float crack = 1.0 - smoothstep(0.0, 0.16, abs(fract(hitZ / (VOX_H * 1.6)) - 0.5));
      vec3 cliffGrey = mix(vec3(0.46, 0.48, 0.52), colCliff * vec3(0.90, 0.92, 0.96), 0.42);
      vec3 cliffStone = cliffGrey * mix(1.12, 0.82, strata);
      cliffStone *= 1.0 - crack * 0.14 * uAaaEnabled;
      ground = mix(ground, cliffStone, isCliff * 0.95);

      // Overhanging Grass/Moss Cap on top cliff edge
      if (uAaaEnabled > 0.5 && uAaaGrassOverhang > 0.01) {
        float colNoise = hash(vec2(floor(hitPos.x / VOX_W), floor(hitPos.y / VOX_W)));
        float lipDepth = (0.22 + 0.26 * colNoise) * uAaaGrassOverhang;
        float onLip = 1.0 - smoothstep(max(0.05, lipDepth - 0.16), lipDepth + 0.10, riserFrac);
        float lipShadow = 1.0 - smoothstep(lipDepth, lipDepth + 0.28, riserFrac);
        float lipAmt = onLip * isCliff * grassBlend * clamp(uAaaGrassOverhang, 0.0, 1.0);
        ground *= mix(1.0, 0.78, lipShadow * isCliff * grassBlend * 0.75);
        ground = mix(ground, topGrassSample * 0.92, lipAmt * 0.92);
      }
    }
    float baseShadow = 1.0 - smoothstep(0.55, 0.98, fract(riserFrac));
    ground *= mix(uAaaEnabled > 0.5 ? 0.86 : 0.94, 1.0, baseShadow);
  } else if (uVoxelTerrain > 0.5) {
    ground *= topContactAO;
  }

  // Natural Coastal Bank + Wet Shoreline Darkening near Water Level (AAA Land-Water Intersection)
  float wetSpecular = 0.0;
  if (uAaaEnabled > 0.5 && uAaaShoreFoam > 0.01 && water < 0.45) {
    vec2 bankVoxPos = (floor(hitPos / VOX_W) + 0.5) * VOX_W;
    float bankH = uVoxelTerrain > 0.5 ? quantizeTerrainHeight(bankVoxPos, worldToH, maxHIdx, VOX_H, INV_VOX_H) : hitZ;
    float heightAboveWater = mix(hitZ, bankH, 0.72) - uWaterLevel;
    float shoreProx = 1.0 - smoothstep(0.02, 0.22, giData.a);
    float bankTide = 0.82 + 0.18 * noise(voxPos * 0.42);
    // Gentle sandy/earthy coastal transition (skip steep rocky cliff slopes)
    if (hitFace == 0 && slopeRock < 0.6) {
      float aaaSandBand = (1.0 - smoothstep(-0.2, 1.4, heightAboveWater)) * shoreProx * bankTide * (1.0 - slopeRock);
      vec3 shoreSand = mix(colSoilDry, colRoad, 0.55) * 0.94 + (n4 - 0.5) * 0.06;
      ground = mix(ground, shoreSand, clamp(aaaSandBand * 0.72, 0.0, 0.78));
    }
    // Wet darkening right along waterline & submerged shallow shelf
    float wetBand = (1.0 - smoothstep(-0.35, 0.95, heightAboveWater)) * shoreProx;
    float tidalNoise = 0.76 + 0.24 * noise(voxPos * 0.48);
    float wetFactor = clamp(wetBand * tidalNoise * clamp(uAaaShoreFoam, 0.0, 1.25), 0.0, 1.0);
    vec3 wetTint = mix(ground * vec3(0.56, 0.60, 0.66), colSoilRich * 0.54, 0.22);
    ground = mix(ground, wetTint, wetFactor * 0.82);
    wetSpecular = wetFactor * 0.22;
  }

  // Jembatan ford tetap dipakai grassBlend di bawah (port shader sungai terrainv3).
  float fordMask = smoothstep(0.14, 0.56, road);

  // Procedural Rivers / Streams Water Shader — PORT terrainv3.html
  // (matching lake depth ramp, bank-directed waves & steep-slope waterfall)
  float waterReflect = 0.0;
  if (water > 0.02) {
    if (!flatWater) {
      bedSmooth = smoothBedAt(hitPos, invWorldSize);
    }
    float stepWaveT = floor(uTime * 5.0) / 5.0;
    vec2 qRiverPos = floor(hitPos / 0.9 + 0.5) * 0.9;
    // Balanced counter-scrolling ripples so water shimmers calmly without 1-way treadmill look
    float rFine1 = noise(qRiverPos * 0.82 + vec2(uTime * 0.22, -uTime * 0.16));
    float rFine2 = noise(qRiverPos * 1.42 + vec2(-uTime * 0.20, uTime * 0.18));
    float ripple = (rFine1 * 0.6 + rFine2 * 0.4) - 0.5;
    float glint = smoothstep(0.24, 0.35, ripple);

    // Seamless depth-graded blue ramp matching WATER_FILL_FS (shallow turquoise -> cerulean -> deep navy)
    float wDepth = clamp((uWaterLevel - bedSmooth) / max(3.0, uWaterDepthMax), 0.0, 1.0);
    float bankToMid = smoothstep(0.06, 0.68, water);
    float depthNorm = clamp(max(bankToMid * 0.52, wDepth), 0.0, 1.0);
    vec3 cShallow = mix(colWaterShallow * 1.15, vec3(0.36, 0.84, 0.88), 0.28);
    vec3 cMid = mix(colWaterShallow * 0.70, colWaterDeep, 0.65);
    vec3 cDeep = colWaterDeep * vec3(0.36, 0.48, 0.75);
    vec3 waterCol = uAaaEnabled > 0.5
      ? mix(mix(cShallow, cMid, smoothstep(0.02, 0.44, depthNorm)), cDeep, smoothstep(0.34, 0.94, depthNorm))
      : mix(colWaterShallow, colWaterDeep, clamp(0.18 + depthNorm * 0.82, 0.0, 1.0));

    waterCol += vec3(0.06, 0.11, 0.14) * ripple + vec3(0.15, 0.20, 0.23) * glint;

    // Bank-directed foam waves (water=0 at banks, water=1 at center -> +stepWaveT rolls OUTWARD to BOTH banks)
    float edgeFoamAmt = 0.0;
    if (uAaaEnabled > 0.5 && uAaaShoreFoam > 0.01) {
      if (uVoxelTerrain > 0.5) {
        float riverSubVox = VOX_W * 0.5;
        vec2 riverSubId = floor(hitPos / riverSubVox);
        vec2 riverVoxPos = (riverSubId + 0.5) * riverSubVox;
        float blockCell = hash(floor(riverSubId / 1.0));
        float swayNoise = noise(riverVoxPos * 0.65 + vec2(stepWaveT * 0.22, -stepWaveT * 0.18));
        float ringWave = sin(water * 14.0 + stepWaveT * 2.6 + (swayNoise - 0.5) * 1.4) * 0.5 + 0.5;
        float rimBand = step(0.06, water) * (1.0 - step(0.28, water));
        float midBand = step(0.28, water) * (1.0 - step(0.62, water));
        float f1 = rimBand * step(0.42, swayNoise * 0.58 + blockCell * 0.34 + ringWave * 0.22);
        float f2 = midBand * smoothstep(0.42, 0.88, ringWave) * step(0.56, swayNoise * 0.6 + blockCell * 0.4);
        edgeFoamAmt = clamp((f1 * 0.32 + f2 * 0.20) * uAaaShoreFoam, 0.0, 0.36);
      } else {
        float bankZone = smoothstep(0.04, 0.16, water) * (1.0 - smoothstep(0.24, 0.84, water));
        float surfWave = sin(water * 14.0 + stepWaveT * 2.6 + (rFine1 - 0.5) * 2.0) * 0.5 + 0.5;
        float foamCrest = pow(surfWave, 2.2) * smoothstep(0.30, 0.72, rFine1);
        float rimEdge = (1.0 - smoothstep(0.08, 0.36, water)) * smoothstep(0.28, 0.74, rFine2);
        edgeFoamAmt = clamp((foamCrest * 0.28 + rimEdge * 0.22) * bankZone * uAaaShoreFoam, 0.0, 0.34);
      }
    } else if (uAaaEnabled <= 0.5) {
      float bankZone = smoothstep(0.06, 0.22, water) * (1.0 - smoothstep(0.34, 0.72, water));
      float surfWave = sin(water * 12.0 + uTime * 2.6) * 0.5 + 0.5;
      edgeFoamAmt = clamp(bankZone * (0.16 + 0.22 * surfWave), 0.0, 0.32);
    }

    vec3 foamTint = vec3(0.84, 0.90, 0.95);
    waterCol = mix(waterCol, foamTint, edgeFoamAmt);

    // Soft dynamic steep-slope waterfall transition underneath the continuous 3D waterfall ribbon
    float isSteepWater = smoothstep(0.12, 0.68, slopeRock);
    if (hitFace > 0) isSteepWater = max(isSteepWater, 0.45);
    if (isSteepWater > 0.02) {
      vec2 fallDir = normalize(vNormal.xy + vec2(1e-4, 0.0));
      vec2 crossDir = vec2(-fallDir.y, fallDir.x);
      float uAcross = dot(hitPos, crossDir);
      float vAlong = hitFace > 0 ? hitZ : -dot(hitPos, fallDir);
      float fallClock = uVoxelTerrain > 0.5 ? stepWaveT * 1.4 : uTime;
      float streak1 = noise(vec2(uAcross * 0.72, vAlong * 0.32 + fallClock * 3.2));
      float streak2 = noise(vec2(uAcross * 0.44 + 3.1, vAlong * 0.22 + fallClock * 2.4));
      float froth = smoothstep(0.45, 0.82, streak1 * 0.6 + streak2 * 0.4);
      vec3 cascadeCol = mix(cMid * 1.08, vec3(0.84, 0.91, 0.96), froth * 0.55 + 0.08);
      waterCol = mix(waterCol, cascadeCol, isSteepWater * 0.62);
    }

    float waterAlpha = smoothstep(0.05, 0.48, water);
    waterReflect = waterAlpha;
    ground = mix(ground, waterCol, waterAlpha);
  }

  // Flat studio mode: 1 = off-white (Fortress Editor), 2 = warm gray-brown (Balance Lab)
  if (uWhiteStudio > 0.5) {
    bool brownGray = uWhiteStudio > 1.5;
    vec3 stCol = brownGray ? vec3(0.40, 0.36, 0.31) : vec3(0.955, 0.96, 0.968);
    if (insideFortress) stCol = brownGray ? vec3(0.44, 0.40, 0.35) : vec3(0.915, 0.93, 0.955);
    vec2 gUv = abs(fract(hitPos / 32.0 - 0.5) - 0.5) * 32.0;
    float gLine = 1.0 - smoothstep(0.45, 0.95, min(gUv.x, gUv.y));
    stCol = mix(stCol, brownGray ? vec3(0.31, 0.28, 0.24) : vec3(0.82, 0.85, 0.90), gLine * 0.55);
    if (uTownCount > 0) {
      vec4 tb = uTownBounds[0];
      float edgeDist = abs(max(max(tb.x - hitPos.x, hitPos.x - tb.z), max(tb.y - hitPos.y, hitPos.y - tb.w)));
      float ringBorder = 1.0 - smoothstep(1.2, 2.4, edgeDist);
      stCol = mix(stCol, vec3(0.32, 0.54, 0.84), ringBorder * 0.65);
    }
    if (water > 0.20) {
      float flowSpd = 0.25;
      float rFine = noise(voxPos * 0.85 + vec2(uTime * 0.5 * flowSpd, -uTime * 0.3 * flowSpd));
      vec3 moatCol = mix(vec3(0.32, 0.72, 0.84), vec3(0.18, 0.48, 0.66), smoothstep(0.24, 0.85, water));
      moatCol += vec3(0.06, 0.08, 0.09) * (rFine - 0.5);
      stCol = mix(stCol, moatCol, smoothstep(0.20, 0.42, water));
    }
    vec3 stShadowLight = texture(uShadowLightTex, gl_FragCoord.xy / max(vec2(1.0), uFragViewport)).rgb;
    stCol *= stShadowLight;
    outColor = vec4(stCol, 1.0);
    return;
  }

  // Flowing Meadow Wind Waves with rich dark-green noise & strong light/shadow contrast
  if (uGrassShader > 0.5 && hitFace == 0 && slopeRock < 0.55) {
    float grassAmt = clamp(
      grassBlend * (1.0 - slopeRock * 1.5) * (1.0 - roadMaskAmt) * (1.0 - smoothstep(0.02, 0.25, water)) *
      (1.0 - smoothstep(0.12, 0.45, trench)) * (1.0 - smoothstep(0.10, 0.50, fordMask)) *
      (1.0 - (insideFortress ? 0.85 : 0.0)) * (1.0 - smoothstep(0.25, 0.75, uSnowFactor)),
      0.0, 1.0);
    if (grassAmt > 0.02) {
      vec2 windDir = uWindDir;
      vec2 perpDir = vec2(-windDir.y, windDir.x);
      float along = dot(hitPos, windDir);
      float across = dot(hitPos, perpDir);
      float spd = mix(1.0, 1.75, clamp(uGaleFactor, 0.0, 1.0));
      float t = uTime * spd;

      // Multi-scale dark-green clump & directional blade noise ("hijau tua") so grass has rich depth
      float darkClump = noise(hitPos * 0.34 + vec2(3.1, 7.7));
      float darkBlade = noise(vec2(along * 0.72 - t * 0.30, across * 2.25));
      float darkMicro = noise(vec2(along * 1.55, across * 4.10));
      float darkMask = smoothstep(0.24, 0.80, darkClump * 0.48 + darkBlade * 0.32 + darkMicro * 0.20);
      vec3 deepGreen = mix(ground * vec3(0.46, 0.62, 0.40), colGrass1 * vec3(0.48, 0.64, 0.40), 0.35);
      vec3 texturedGrass = mix(ground, deepGreen, darkMask * 0.56);

      // Low-frequency domain warp so wave fronts curve organically rather than marching in straight lines
      float warp = noise(hitPos * 0.036 - windDir * (t * 0.22));
      float gustEnv = smoothstep(0.24, 0.82, noise(vec2(along * 0.028 - t * 0.14, across * 0.034 + t * 0.05)));

      // Two overlapping traveling swells that rise, shimmer, and dissipate like ripples
      float wave1 = sin(along * 0.14 - t * 1.45 + warp * 3.6 + cos(across * 0.065 + t * 0.32) * 1.15);
      float wave2 = sin(along * 0.23 - t * 1.95 + across * 0.085 - warp * 2.2);
      float swell = wave1 * 0.64 + wave2 * 0.36;

      float crest = smoothstep(0.14, 0.88, swell) * (0.28 + 0.72 * gustEnv);
      float trough = smoothstep(-0.18, -0.88, swell) * (0.35 + 0.65 * gustEnv);

      // Soft wind-aligned blade shimmer inside wave crests (bright crest lift reduced, dark troughs preserved)
      float brushed = noise(vec2(along * 0.46 - t * 0.90, across * 1.95));
      float shimmer = crest * mix(0.55, 1.25, smoothstep(0.22, 0.82, brushed));

      vec3 troughCol = deepGreen * vec3(0.84, 0.92, 0.82);
      vec3 crestCol = ground * vec3(1.14, 1.19, 1.03) + vec3(0.022, 0.036, 0.006);
      vec3 waveGround = mix(texturedGrass, troughCol, trough * 0.70);
      waveGround = mix(waveGround, crestCol, clamp(shimmer * 0.44, 0.0, 0.46));
      ground = mix(ground, waveGround, grassAmt);
    }
  }

  // Wet rain darkening
  if (uRainFactor > 0.01) {
    ground *= (1.0 - uRainFactor * 0.14);
  }

  // 2.5D Directional Lighting + Precomputed AAA Global Illumination & Cast Shadows
  float zoomAA = smoothstep(0.35, 0.85, uZoom);
  float edgeSlopeAA = 1.0 - smoothstep(0.35, 1.15, fwidth(hitZ) / max(0.01, VOX_H));
  vec3 softVoxelN = normalize(mix(normalize(vNormal), hitNormal, zoomAA * mix(0.42, 1.0, edgeSlopeAA)));
  vec3 surfNormal = mix(softVoxelN, vec3(0.0, 0.0, 1.0), smoothstep(0.22, 0.45, water));
  vec3 sunN = normalize(uSunDir);
  float rawDot = dot(surfNormal, sunN);
  float diff = clamp((rawDot + 0.28) / 1.28, 0.0, 1.0);
  if (uVoxelTerrain > 0.5 && hitFace > 0) diff = max(diff, 0.36);

  // Sprite Shadow Light Buffer (trees, scatter rocks) + Precomputed Cloud Shadow Texture (1 tap!)
  vec3 shadowLight = texture(uShadowLightTex, gl_FragCoord.xy / max(vec2(1.0), uFragViewport)).rgb;
  float cloudSh = (uWhiteStudio > 0.5) ? 0.0 : texture(uCloudTex, sampleUv).r;
  float cloudSun = 1.0 - cloudSh * 0.588;
  vec3 cloudCoolTint = mix(vec3(1.0), vec3(0.86, 0.916, 1.028), cloudSh);

  vec3 lit;
  if (uAaaEnabled > 0.5) {
    // Baked cliff cast shadow, cavity AO & hemisphere sky exposure
    float castShadow = mix(1.0, giData.r, clamp(uAaaCliffShadow, 0.0, 1.4));
    float cavityAo = mix(1.0, giData.g, clamp(uAaaCreviceAo, 0.0, 1.4));
    float skyVis = giData.b;

    // Hemisphere ambient: warm golden ground fill + cool zenith sky
    vec3 skyFill = uAmbientColor * mix(vec3(0.76, 0.86, 1.08), vec3(0.95, 0.96, 1.02), skyVis) * cloudCoolTint;
    // Bounced GI from sunlit horizontal ground onto vertical cliff faces and shadow areas
    float bounceMask = (hitFace > 0 ? 0.55 : 0.22) + (1.0 - diff * castShadow * cloudSun) * 0.35;
    vec3 warmBounce = vec3(0.46, 0.34, 0.20) * uSunColor * bounceMask * uAaaGiBounce * (0.45 + 0.55 * skyVis) * mix(1.0, 0.72, cloudSh);

    // Subtle crisp sun rim on voxel cliff ledges
    float treeSunPass = smoothstep(0.45, 0.95, (shadowLight.r + shadowLight.g + shadowLight.b) / 3.0);
    vec3 rimGlow = vec3(1.0, 0.92, 0.72) * uSunColor * topEdgeRim * min(castShadow, treeSunPass) * cloudSun * 0.24;

    // Combine tree shadow and terrain AO/cliff shadow with min() so shadowed slopes never double-darken
    vec3 unoccludedLit = ground * (skyFill + warmBounce + uSunColor * diff * cloudSun * 0.84);
    vec3 terrainAoLit = ground * ((skyFill + warmBounce) * cavityAo + uSunColor * diff * castShadow * cloudSun * 0.84);
    vec3 treeShadedLit = unoccludedLit * shadowLight;

    // Wet shoreline specular glint
    vec3 halfVec = normalize(sunN + vec3(-0.35, -0.35, 0.86));
    float spec = pow(max(0.0, dot(surfNormal, halfVec)), 24.0) * wetSpecular * min(castShadow, treeSunPass) * cloudSun;

    lit = min(terrainAoLit, treeShadedLit) + rimGlow + vec3(0.95, 0.98, 1.0) * spec;
  } else {
    lit = ground * (uAmbientColor * cloudCoolTint + uSunColor * diff * cloudSun * 0.82) * shadowLight;
  }

  // Warm flickering torch point lights at Dusk/Night (tight, grounded radius + clamped sum so terrain never glows)
  if (uNightFactor > 0.05) {
    float flicker = 0.94 + 0.06 * sin(uTime * 11.0 + hitPos.x * 0.1);
    float torchSum = 0.0;
    for (int i = 0; i < 16; i++) {
      if (i >= uTorchCount) break;
      float d = distance(hitPos, uTorches[i]);
      float atten = max(0.0, 1.0 - d / 44.0);
      torchSum += atten * atten * atten;
    }
    torchSum = min(0.85, torchSum);
    lit += ground * vec3(1.0, 0.54, 0.24) * torchSum * uNightFactor * 0.62 * flicker;
  }

  // Volumetric drifting fog wash
  if (uFogFactor > 0.01) {
    float fogNoise = noise(hitPos * 0.014 + vec2(uTime * 0.12, uTime * 0.06));
    float fogAmt = smoothstep(0.25, 0.85, fogNoise) * uFogFactor * 0.55;
    vec3 fogColor = mix(vec3(0.76, 0.79, 0.77), vec3(0.16, 0.20, 0.28), uNightFactor);
    lit = mix(lit, fogColor, fogAmt);
  }

  // Scouting Fog of War: unscouted (0.0) is dark, previously scouted (0.55) is softly dimmed, active vision (1.0) is bright
  float explore = texture(uFogExploreTex, sampleUv).r;
  float visBright = mix(0.22, 0.72, smoothstep(0.05, 0.50, explore));
  visBright = mix(visBright, 1.0, smoothstep(0.60, 0.95, explore));
  lit *= visBright;

  // Debug FIELD danau: hijau = field tinggi (dalam basin), gelap = rendah
  // (luar danau). Dipakai utk menyetel threshold gate shader air sungai.
  if (uHeightDebug > 1.5) {
    float fv = texture(uWaterFieldTex, clamp(vWorldPos / max(1.0, uWorldSize), 0.0, 1.0)).r;
    outColor = vec4(0.05, fv, 0.05, 1.0);
    return;
  }
  // Debug ketinggian BINARY: hitZ = muka air (toleransi 0.02) -> BIRU,
  // selain itu -> MERAH. Tanpa gradasi — memperlihatkan bentuk mesh yang
  // tepat berada di ketinggian air.
  if (uHeightDebug > 0.5) {
    float isWaterLevel = 1.0 - step(0.02, abs(hitZ - uWaterLevel));
    outColor = mix(vec4(1.0, 0.0, 0.0, 1.0), vec4(0.0, 0.35, 1.0, 1.0), isWaterLevel);
    return;
  }
  // Debug lighting murni: grayscale dari istilah cahaya SAJA (ambient + sun
  // diffuse + shadow buffer + fog-of-war), tanpa albedo warna terrain/air —
  // untuk memeriksa perubahan lighting mendadak di perbatasan flat/naik.
  if (uLightDebug > 0.5) {
    float shD = uAaaEnabled > 0.5 ? min(mix(1.0, giData.r, clamp(uAaaCliffShadow, 0.0, 1.4)), mix(1.0, giData.g, clamp(uAaaCreviceAo, 0.0, 1.4))) : 1.0;
    vec3 lightOnly = min(vec3(uAmbientColor + uSunColor * diff * 0.82) * shD, (uAmbientColor + uSunColor * diff * 0.82) * shadowLight) * visBright;
    float l = clamp((lightOnly.r + lightOnly.g + lightOnly.b) / 3.0 * 0.6, 0.0, 1.0);
    outColor = vec4(vec3(l), 1.0);
    return;
  }
  outColor = vec4(lit, 1.0 - clamp(waterReflect, 0.0, 0.9) * 0.85);

  // Debug wireframe (prosedural FS): mesh = grid per-cell + diagonal. Tipis
  // (smoothstep 0.25..0.6) supaya tidak menelan permukaan.
  if (uWireframe > 0.5) {
    float cellSz = uWorldSize / max(1.0, uHeightSize - 1.0);
    vec2 c = fract(hitPos / cellSz);
    vec2 w = fwidth(c) + vec2(1e-4);
    float dGrid = min(min(c.x, 1.0 - c.x) / w.x, min(c.y, 1.0 - c.y) / w.y);
    float dDiag = abs(c.x + c.y - 1.0) / max(1e-4, w.x + w.y);
    float line = 1.0 - smoothstep(0.25, 0.6, min(dGrid, dDiag));
    outColor = vec4(mix(outColor.rgb, vec3(1.0, 0.15, 0.1), line * 0.75), 1.0);
  }
}
`;

// Water fill polygon (gaya forge3D): poligon air mulus hasil trace kontur di
// CPU, dirender setelah terrain dengan warna transparan.
const WATER_FILL_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aWorldPos;
uniform vec2 uCam;
uniform vec2 uViewport;
uniform float uZoom;
uniform float uDepthMax;
uniform float uSurfaceZ;
out vec2 vWorldPos;
void main() {
  vWorldPos = aWorldPos;
  float isoX = ((aWorldPos.x - aWorldPos.y) * 1.12 - uCam.x) * uZoom;
  float isoY = ((aWorldPos.x + aWorldPos.y) * 0.56 - uSurfaceZ * 1.25 - uCam.y) * uZoom;
  float depthWorld = (aWorldPos.x + aWorldPos.y) * 0.56 + uSurfaceZ * 0.45 - 1.2;
  float ndcX = (isoX / uViewport.x) * 2.0 - 1.0;
  float ndcZ = 1.0 - 2.0 * clamp(depthWorld / max(1.0, uDepthMax), 0.001, 0.999);
  gl_Position = vec4(ndcX, 1.0 - (isoY / uViewport.y) * 2.0, ndcZ, 1.0);
}
`;

const WATER_FILL_FS = `#version 300 es
precision highp float;
in vec2 vWorldPos;
uniform vec4 uColor;
uniform vec3 uLightTint;
uniform vec3 uSunColor;
uniform vec3 uAmbientColor;
uniform float uTime;
uniform vec3 uColShallow;
uniform vec3 uColDeep;
uniform sampler2D uFieldTex;
uniform sampler2D uMaskTex;
uniform sampler2D uHeightTex;
uniform sampler2D uShadowLightTex;
uniform sampler2D uFogExploreTex;
uniform sampler2D uGiTex;
uniform sampler2D uNoiseTex;
uniform sampler2D uCloudTex;
uniform sampler2D uSmoothBedTex;
uniform vec2 uBedUvScale;
uniform vec2 uBedUvBias;
uniform vec2 uFragViewport;
uniform float uWorldSize;
uniform float uHeightSize;
uniform float uVoxelTerrain;
uniform float uSurfaceZ;
uniform float uWaterDepthMax;

// AAA Water Uniforms (Depth-graded blue water + transparent shoreline foam blending cleanly into terrain)
uniform float uAaaEnabled;
uniform float uAaaCliffShadow;
uniform float uAaaShoreFoam;
uniform float uAaaCaustics;
uniform float uAaaAces;

out vec4 outColor;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// 1-tap hardware bilinear cubic-Hermite value noise
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return texture(uNoiseTex, (i + u + 0.5) * (1.0 / 256.0)).r;
}

float smoothBedAt(vec2 wp, float invWorldSize) {
  vec2 uv = clamp(wp * invWorldSize, 0.0, 1.0) * uBedUvScale + uBedUvBias;
  return texture(uSmoothBedTex, uv).r;
}

float quantizeHeightAt(vec2 wp, float worldToH, int maxIdx, float voxH, float invVoxH) {
  vec2 uv = clamp(wp * worldToH, 0.0, float(maxIdx));
  ivec2 p = clamp(ivec2(floor(uv + 0.5)), ivec2(0), ivec2(maxIdx));
  float h = texelFetch(uHeightTex, p, 0).r;
  return floor(h * invVoxH + 0.5) * voxH;
}

float causticNet(vec2 p, float t) {
  vec2 uv1 = p * 0.34 + vec2(t * 0.38, -t * 0.29);
  vec2 uv2 = p * 0.41 - vec2(t * 0.31, t * 0.44);
  float w1 = sin(uv1.x * 2.2 + cos(uv1.y * 2.1 + t * 0.95));
  float w2 = cos(uv2.y * 2.3 + sin(uv2.x * 2.0 - t * 0.85));
  float crest = 1.0 - abs(w1 + w2) * 0.5;
  return pow(clamp(crest, 0.0, 1.0), 3.0);
}

vec3 acesFilmic(vec3 x) {
  float a = 2.51;
  float b = 0.03;
  float c = 2.43;
  float d = 0.59;
  float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main() {
  float invWorldSize = 1.0 / max(1.0, uWorldSize);
  float maxHIdxF = max(1.0, uHeightSize - 1.0);
  int maxHIdx = max(0, int(uHeightSize) - 1);
  float worldToH = maxHIdxF * invWorldSize;
  vec2 uv = clamp(vWorldPos * invWorldSize, 0.0, 1.0);
  float v = texture(uFieldTex, uv).r;
  if (v < 0.02) discard;

  vec4 giData = texture(uGiTex, uv);
  float cliffCastShadow = mix(1.0, giData.r, clamp(uAaaCliffShadow, 0.0, 1.4));
  float shoreCrevice = giData.g;
  float shoreDist = giData.a * 12.0;

  // Clip water accurately behind any raised voxel column along the camera view ray (only needed near shore)
  const float VOX_W = 1.8;
  const float VOX_H = 1.5;
  const float INV_VOX_H = 1.0 / VOX_H;
  const float RAY_XY_PER_Z = 1.25 / 1.12;
  if (uVoxelTerrain > 0.5 && shoreDist < 2.2) {
    ivec2 prevCol = ivec2(-999999);
    for (int k = 0; k < 10; k++) {
      float dz = float(k) * 0.65;
      vec2 sp = vWorldPos + vec2(RAY_XY_PER_Z * dz);
      ivec2 col = ivec2(floor(sp / VOX_W));
      if (col != prevCol) {
        prevCol = col;
        float colH = quantizeHeightAt((vec2(col) + 0.5) * VOX_W, worldToH, maxHIdx, VOX_H, INV_VOX_H);
        if (colH > uSurfaceZ + dz + 0.03) discard;
      }
    }
  }

  // Smooth shoreline when Fake Voxel is OFF; voxel-stepped shoreline when Fake Voxel is ON
  vec2 voxPos = (floor(vWorldPos / VOX_W) + 0.5) * VOX_W;
  vec2 subVoxPos = (floor(vWorldPos / (VOX_W * 0.5)) + 0.5) * (VOX_W * 0.5);

  float bedH = smoothBedAt(vWorldPos, invWorldSize);
  float terrainZ = bedH;
  if (uVoxelTerrain > 0.5 && shoreDist < 2.4) {
    float voxSmoothH = smoothBedAt(voxPos, invWorldSize);
    float voxBedH = quantizeHeightAt(voxPos, worldToH, maxHIdx, VOX_H, INV_VOX_H);
    terrainZ = mix(voxSmoothH, voxBedH, 0.78);
  }
  float waterDepth = uSurfaceZ - terrainZ;
  float rawDepth = max(0.0, uSurfaceZ - bedH);
  if (waterDepth < -0.35) discard;

  // Quantized world sample for retro crisp pixel ripples & foam
  vec2 qPos = floor(vWorldPos / 0.9 + 0.5) * 0.9;

  // True Terrain-Depth Blue Gradient: shallow turquoise shelf -> cerulean -> deep dark navy-blue
  float depthNorm = clamp(rawDepth / max(3.0, uWaterDepthMax), 0.0, 1.0);
  float shallowToMid = smoothstep(0.02, 0.42, depthNorm);
  float midToAbyss = smoothstep(0.32, 0.94, depthNorm);
  vec3 cShallow = mix(uColShallow * 1.15, vec3(0.36, 0.84, 0.88), 0.28);
  vec3 cMid = mix(uColShallow * 0.70, uColDeep, 0.65);
  vec3 cDeep = uColDeep * vec3(0.36, 0.48, 0.75);
  vec3 col = uAaaEnabled > 0.5
    ? mix(mix(cShallow, cMid, shallowToMid), cDeep, midToAbyss)
    : mix(uColShallow, uColDeep, clamp(0.18 + depthNorm * 0.82, 0.0, 1.0));

  // Calm water ripples & gentle glints across basin
  float r1 = noise(qPos * 0.82 + vec2(uTime * 0.48, -uTime * 0.34));
  float r2 = noise(qPos * 1.42 - vec2(uTime * 0.38, uTime * 0.52));
  float ripple = (r1 * 0.6 + r2 * 0.4) - 0.5;
  float glint = smoothstep(0.24, 0.35, ripple) * (uAaaEnabled > 0.5 ? cliffCastShadow : 1.0);

  // Caustics hanya untuk danau/laut. Sungai (mask R) tidak memakai caustic.
  float riverMask = texture(uMaskTex, uv).r;
  float riverCausticGate = 1.0 - smoothstep(0.05, 0.25, riverMask);
  if (uAaaEnabled > 0.5 && uAaaCaustics > 0.01 && riverCausticGate > 0.01) {
    float cAmt = causticNet(qPos, uTime);
    float shallowBias = mix(0.85, 0.14, smoothstep(0.05, 0.72, depthNorm));
    float causMask = cAmt * shallowBias * cliffCastShadow * uAaaCaustics * riverCausticGate;
    col += vec3(0.18, 0.30, 0.35) * causMask * 0.42;
  }

  col += vec3(0.06, 0.11, 0.14) * ripple + vec3(0.18, 0.23, 0.26) * glint;

  float foamGate = riverCausticGate;

  // Smooth organic edge when Fake Voxel is OFF, voxel-aligned edge when Fake Voxel is ON
  float voxEdgeNoise = (uVoxelTerrain > 0.5 && shoreDist < 2.2) ? (hash(floor(subVoxPos / 0.9)) - 0.5) * 0.14 : 0.0;
  float waterBodyAlpha = uVoxelTerrain > 0.5
    ? smoothstep(-0.02, 0.72, waterDepth + voxEdgeNoise)
    : smoothstep(-0.08, 0.72, waterDepth);

  vec3 waterLayerCol = col * uLightTint;
  float foamAlpha = 0.0;
  vec3 foamLayerCol = vec3(0.84, 0.90, 0.95) * (uAmbientColor + uSunColor * 0.56);

  if (uAaaEnabled > 0.5 && uAaaShoreFoam > 0.01 && shoreDist < 2.8) {
    float stepWaveT = floor(uTime * 5.0) / 5.0;
    float waterPresent = smoothstep(0.06, 0.35, waterBodyAlpha);

    if (uVoxelTerrain > 0.5) {
      // Fake Voxel ON: crisp square-aligned translucent foam rolling INWARD from water to 1-3 voxel shoreline
      float foamActive = waterPresent * foamGate;
      if (foamActive > 0.001) {
        float hN1 = quantizeHeightAt(voxPos + vec2(0.0, VOX_W), worldToH, maxHIdx, VOX_H, INV_VOX_H);
        float hS1 = quantizeHeightAt(voxPos - vec2(0.0, VOX_W), worldToH, maxHIdx, VOX_H, INV_VOX_H);
        float hE1 = quantizeHeightAt(voxPos + vec2(VOX_W, 0.0), worldToH, maxHIdx, VOX_H, INV_VOX_H);
        float hW1 = quantizeHeightAt(voxPos - vec2(VOX_W, 0.0), worldToH, maxHIdx, VOX_H, INV_VOX_H);
        float hNE1 = quantizeHeightAt(voxPos + vec2(VOX_W, VOX_W), worldToH, maxHIdx, VOX_H, INV_VOX_H);
        float hNW1 = quantizeHeightAt(voxPos + vec2(-VOX_W, VOX_W), worldToH, maxHIdx, VOX_H, INV_VOX_H);
        float hSE1 = quantizeHeightAt(voxPos + vec2(VOX_W, -VOX_W), worldToH, maxHIdx, VOX_H, INV_VOX_H);
        float hSW1 = quantizeHeightAt(voxPos + vec2(-VOX_W, -VOX_W), worldToH, maxHIdx, VOX_H, INV_VOX_H);
        float maxRing1 = max(max(max(hN1, hS1), max(hE1, hW1)), max(max(hNE1, hNW1), max(hSE1, hSW1)));

        float onShore1 = step(uSurfaceZ - 0.25, maxRing1);
        float onShore2 = 0.0;
        float onShore3 = 0.0;
        if (onShore1 < 0.5) {
          float hN2 = quantizeHeightAt(voxPos + vec2(0.0, VOX_W * 2.0), worldToH, maxHIdx, VOX_H, INV_VOX_H);
          float hS2 = quantizeHeightAt(voxPos - vec2(0.0, VOX_W * 2.0), worldToH, maxHIdx, VOX_H, INV_VOX_H);
          float hE2 = quantizeHeightAt(voxPos + vec2(VOX_W * 2.0, 0.0), worldToH, maxHIdx, VOX_H, INV_VOX_H);
          float hW2 = quantizeHeightAt(voxPos - vec2(VOX_W * 2.0, 0.0), worldToH, maxHIdx, VOX_H, INV_VOX_H);
          float maxRing2 = max(max(hN2, hS2), max(hE2, hW2));
          onShore2 = step(uSurfaceZ - 0.25, maxRing2);
          if (onShore2 < 0.5) {
            float hN3 = quantizeHeightAt(voxPos + vec2(0.0, VOX_W * 3.0), worldToH, maxHIdx, VOX_H, INV_VOX_H);
            float hS3 = quantizeHeightAt(voxPos - vec2(0.0, VOX_W * 3.0), worldToH, maxHIdx, VOX_H, INV_VOX_H);
            float hE3 = quantizeHeightAt(voxPos + vec2(VOX_W * 3.0, 0.0), worldToH, maxHIdx, VOX_H, INV_VOX_H);
            float hW3 = quantizeHeightAt(voxPos - vec2(VOX_W * 3.0, 0.0), worldToH, maxHIdx, VOX_H, INV_VOX_H);
            float maxRing3 = max(max(hN3, hS3), max(hE3, hW3));
            onShore3 = step(uSurfaceZ - 0.25, maxRing3);
          }
        }
        float shallowEdge = step(waterDepth, 0.85) * smoothstep(0.0, 0.15, waterDepth);
        float ring1Mask = max(onShore1, shallowEdge);

        float contactShade = mix(0.86, 1.0, (1.0 - onShore1 * 0.55) * mix(0.80, 1.0, shoreCrevice));
        waterLayerCol *= contactShade;

        float blockCell = hash(floor(subVoxPos / 0.9));
        float swayNoise = noise(subVoxPos * 0.65 + vec2(stepWaveT * 0.35, -stepWaveT * 0.25));
        // Positive +stepWaveT moves wave crests INWARD from sea/lake toward shore (shoreDist -> 0)
        float ringWave = sin(shoreDist * 2.5 + stepWaveT * 2.6 + (swayNoise - 0.5) * 1.4) * 0.5 + 0.5;

        float foamR1 = ring1Mask * step(0.42, swayNoise * 0.58 + blockCell * 0.34 + ringWave * 0.22);
        float foamR2 = onShore2 * smoothstep(0.42, 0.88, ringWave) * step(0.56, swayNoise * 0.6 + blockCell * 0.4);
        float foamR3 = onShore3 * smoothstep(0.50, 0.92, ringWave) * step(0.70, blockCell * 0.55 + swayNoise * 0.45);

        foamAlpha = clamp((foamR1 * 0.34 + foamR2 * 0.22 + foamR3 * 0.14) * foamActive * uAaaShoreFoam, 0.0, 0.38);
      }
    } else {
      // Smooth terrain mode: waves roll INWARD from lake/sea toward shore (+stepWaveT)
      float shoreBand = (1.0 - smoothstep(0.55, 2.35, shoreDist)) * waterPresent;
      float contactShade = mix(0.88, 1.0, smoothstep(0.0, 1.0, waterDepth) * mix(0.82, 1.0, shoreCrevice));
      waterLayerCol *= contactShade;

      float surfWave = sin(shoreDist * 2.6 + stepWaveT * 2.6 + (r1 - 0.5) * 2.0) * 0.5 + 0.5;
      float foamCrest = pow(surfWave, 2.2) * smoothstep(0.32, 0.74, r1);
      float rimEdge = (1.0 - smoothstep(0.04, 0.72, waterDepth)) * smoothstep(0.28, 0.74, r2);
      foamAlpha = clamp((foamCrest * 0.28 + rimEdge * 0.20) * shoreBand * foamGate * uAaaShoreFoam, 0.0, 0.36);
    }
  } else if (!(uAaaEnabled > 0.5 && uAaaShoreFoam > 0.01) && shoreDist < 2.6) {
    float shoreBand = smoothstep(0.0, 0.35, waterDepth) * (1.0 - smoothstep(0.55, 1.85, waterDepth));
    float shoreWave = sin(shoreDist * 2.4 + uTime * 2.6) * 0.5 + 0.5;
    foamAlpha = clamp(shoreBand * (0.20 + 0.26 * shoreWave) * foamGate, 0.0, 0.36);
  }

  // Porter-Duff Over: Transparent White Foam OVER Depth-Faded Shoreline Water
  float wA = clamp(waterBodyAlpha, 0.0, 1.0);
  float fShadowFade = uAaaEnabled > 0.5 ? mix(0.65, 1.0, min(cliffCastShadow, shoreCrevice)) : 1.0;
  float fA = clamp(foamAlpha * fShadowFade, 0.0, 1.0);
  float outA = fA + wA * (1.0 - fA);
  if (outA < 0.01) discard;
  vec3 outRgb = (foamLayerCol * fA + waterLayerCol * wA * (1.0 - fA)) / max(outA, 1e-4);

  // Combine Cliff Cast Shadow, Crevice AO & Tree/Sprite Shadow with min() so water & foam inside AO/cliff shade match terrain without double-darkening
  vec3 cliffShadowTint = uAaaEnabled > 0.5
    ? mix(vec3(0.34, 0.44, 0.60), vec3(1.0), cliffCastShadow)
    : vec3(1.0);
  vec3 aoTint = uAaaEnabled > 0.5
    ? mix(vec3(0.42, 0.48, 0.56), vec3(1.0), shoreCrevice)
    : vec3(1.0);
  vec3 shadowLight = texture(uShadowLightTex, gl_FragCoord.xy / max(vec2(1.0), uFragViewport)).rgb;
  outRgb *= min(min(cliffShadowTint, aoTint), shadowLight);
  float waterCloudSh = texture(uCloudTex, uv).r;
  outRgb *= mix(vec3(1.0), vec3(0.58, 0.65, 0.762), waterCloudSh);

  // Fog of War visibility
  float explore = texture(uFogExploreTex, uv).r;
  float visBright = mix(0.22, 0.72, smoothstep(0.05, 0.50, explore));
  visBright = mix(visBright, 1.0, smoothstep(0.60, 0.95, explore));
  outRgb *= visBright;

  outColor = vec4(outRgb, uColor.a * outA);
}
`;


// Air terjun di sungai yang menurun — port LANGSUNG dari public/terrainv3.html
// (WATERFALL_VS / WATERFALL_FS verbatim). Dirender setelah water fill, sebelum skirt.
const WATERFALL_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aWorldPos;
layout(location = 1) in float aZ;
layout(location = 2) in vec2 aUv;
layout(location = 3) in float aDrop;
uniform vec2 uCam;
uniform vec2 uViewport;
uniform float uZoom;
uniform float uDepthMax;
out vec2 vWorldPos;
out float vZ;
out vec2 vUv;
out float vDrop;
void main() {
  vWorldPos = aWorldPos;
  vZ = aZ;
  vUv = aUv;
  vDrop = aDrop;
  float isoX = ((aWorldPos.x - aWorldPos.y) * 1.12 - uCam.x) * uZoom;
  float isoY = ((aWorldPos.x + aWorldPos.y) * 0.56 - aZ * 1.25 - uCam.y) * uZoom;
  float depthWorld = (aWorldPos.x + aWorldPos.y) * 0.56 + aZ * 0.45 - 0.8;
  float ndcX = (isoX / uViewport.x) * 2.0 - 1.0;
  float ndcY = 1.0 - (isoY / uViewport.y) * 2.0;
  float ndcZ = 1.0 - 2.0 * clamp(depthWorld / max(1.0, uDepthMax), 0.001, 0.999);
  gl_Position = vec4(ndcX, ndcY, ndcZ, 1.0);
}`;

const WATERFALL_FS = `#version 300 es
precision highp float;
in vec2 vWorldPos;
in float vZ;
in vec2 vUv;
in float vDrop;
uniform float uTime;
uniform float uWorldSize;
uniform float uVoxelTerrain;
uniform vec2 uFragViewport;
uniform vec3 uColShallow;
uniform vec3 uColDeep;
uniform vec3 uSunColor;
uniform vec3 uAmbientColor;
uniform float uAaaEnabled;
uniform float uAaaCliffShadow;
uniform float uAaaAces;
uniform sampler2D uGiTex;
uniform sampler2D uShadowLightTex;
uniform sampler2D uFogExploreTex;
uniform sampler2D uMaskTex;
uniform sampler2D uNoiseTex;
uniform sampler2D uCloudTex;
out vec4 outColor;

// 1-tap hardware bilinear cubic-Hermite value noise
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return texture(uNoiseTex, (i + u + 0.5) * (1.0 / 256.0)).r;
}

vec3 acesFilmic(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  vec2 uv = clamp(vWorldPos / max(1.0, uWorldSize), 0.0, 1.0);
  // Tightly mask to actual river water footprint so foam never bleeds onto dry green banks
  float riverMask = texture(uMaskTex, uv).r;
  float maskFade = smoothstep(0.16, 0.52, riverMask);
  float sideFade = smoothstep(0.02, 0.24, vUv.x) * (1.0 - smoothstep(0.76, 0.98, vUv.x));
  if (sideFade * maskFade < 0.02) discard;

  // Continuous world-space arc coordinate (vDrop carries total arc length scale factor)
  float tClock = uVoxelTerrain > 0.5 ? floor(uTime * 7.0) / 7.0 : uTime;
  vec2 worldQ = uVoxelTerrain > 0.5
    ? floor(vWorldPos / 1.35 + 0.5) * 1.35
    : vWorldPos;
  float uFlow = uVoxelTerrain > 0.5 ? floor(vUv.x * 18.0) / 18.0 : vUv.x;
  float vFlow = uVoxelTerrain > 0.5 ? floor(vUv.y * max(10.0, vDrop * 1.1)) / max(10.0, vDrop * 1.1) : vUv.y;

  // Softly organic jittered start & end fade so top lip and plunge pool never form a straight cut line
  float edgeWarp = (noise(worldQ * 0.22) - 0.5) * 0.14;
  float topFade = smoothstep(0.0, 0.20, vUv.y + edgeWarp);
  float botFade = 1.0 - smoothstep(0.78, 1.0, vUv.y + edgeWarp * 0.8);
  float endFade = topFade * botFade;
  if (endFade < 0.02) discard;

  float fallSpeed = 1.65 + clamp(vDrop * 0.05, 0.0, 1.2);
  float flowScale = max(2.0, vDrop * 0.18);
  float s1 = noise(vec2(uFlow * 9.5 + (noise(worldQ * 0.15) - 0.5) * 1.2, vFlow * flowScale - tClock * fallSpeed));
  float s2 = noise(vec2(uFlow * 16.5 + 4.7, vFlow * (flowScale * 1.75) - tClock * fallSpeed * 1.38));
  float streaks = smoothstep(0.40, 0.80, s1 * 0.60 + s2 * 0.40);

  // Broken organic crest near real top spill and bubbling splash mist near real bottom pool
  float lipBand = smoothstep(0.04, 0.16, vUv.y + edgeWarp) * (1.0 - smoothstep(0.16, 0.34, vUv.y + edgeWarp));
  float lipFoam = lipBand * smoothstep(0.32, 0.78, s2 + s1 * 0.35) * 0.55;
  float splashPulse = sin(tClock * 4.2 + uFlow * 10.5) * 0.5 + 0.5;
  float splashBand = smoothstep(0.68, 0.84, vUv.y + edgeWarp * 0.7) * (1.0 - smoothstep(0.86, 1.0, vUv.y + edgeWarp * 0.7));
  float splashFoam = splashBand * smoothstep(0.28, 0.74, s1 + splashPulse * 0.25) * 0.68;

  vec3 cShallow = mix(uColShallow * 1.08, vec3(0.34, 0.80, 0.86), 0.24);
  vec3 cDeep = mix(uColShallow * 0.68, uColDeep, 0.62);
  vec3 coreCol = mix(cDeep, cShallow, 0.30 + streaks * 0.45);
  vec3 foamCol = vec3(0.85, 0.91, 0.96);

  float foamAmt = clamp(streaks * 0.48 + lipFoam + splashFoam, 0.0, 0.95);
  vec3 rgb = mix(coreCol, foamCol, foamAmt) * (uAmbientColor + uSunColor * 0.60);

  vec4 giData = texture(uGiTex, uv);
  float cliffCastShadow = mix(1.0, giData.r, clamp(uAaaCliffShadow, 0.0, 1.4));
  float shoreCrevice = giData.g;
  vec3 cliffShadowTint = uAaaEnabled > 0.5 ? mix(vec3(0.36, 0.46, 0.62), vec3(1.0), cliffCastShadow) : vec3(1.0);
  vec3 aoTint = uAaaEnabled > 0.5 ? mix(vec3(0.45, 0.50, 0.58), vec3(1.0), shoreCrevice) : vec3(1.0);
  vec3 shadowLight = texture(uShadowLightTex, gl_FragCoord.xy / max(vec2(1.0), uFragViewport)).rgb;
  rgb *= min(min(cliffShadowTint, aoTint), shadowLight);
  float wfCloudSh = texture(uCloudTex, uv).r;
  rgb *= mix(vec3(1.0), vec3(0.58, 0.65, 0.762), wfCloudSh);

  float explore = texture(uFogExploreTex, uv).r;
  float visBright = mix(0.22, 0.72, smoothstep(0.05, 0.50, explore));
  visBright = mix(visBright, 1.0, smoothstep(0.60, 0.95, explore));
  rgb *= visBright;

  if (uAaaEnabled > 0.5 && uAaaAces > 0.5) {
    rgb = acesFilmic(rgb * 1.04);
  }

  float alpha = sideFade * maskFade * endFade * clamp(0.48 + foamAmt * 0.36, 0.0, 0.82);
  outColor = vec4(rgb, alpha);
}`;

// Dinding samping diorama peta (tepi +X dan +Y yang menghadap kamera): penutup laut
// turun ke dasar + lempeng tanah/batu. Area air memakai warna air tapi lebih gelap
// dan makin gelap ke bawah (balok dinding).
const SKIRT_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aWorldPos;
layout(location = 1) in float aZ;
layout(location = 2) in float aBed;
layout(location = 3) in float aEdge;
uniform vec2 uCam;
uniform vec2 uViewport;
uniform float uZoom;
uniform float uDepthMax;
out vec2 vWorldPos;
out float vZ;
out float vBed;
out float vEdge;
void main() {
  vWorldPos = aWorldPos;
  vZ = aZ;
  vBed = aBed;
  vEdge = aEdge;
  float isoX = ((aWorldPos.x - aWorldPos.y) * 1.12 - uCam.x) * uZoom;
  float isoY = ((aWorldPos.x + aWorldPos.y) * 0.56 - aZ * 1.25 - uCam.y) * uZoom;
  float depthWorld = (aWorldPos.x + aWorldPos.y) * 0.56 + aZ * 0.45 - 1.2;
  float ndcX = (isoX / uViewport.x) * 2.0 - 1.0;
  float ndcY = 1.0 - (isoY / uViewport.y) * 2.0;
  float ndcZ = 1.0 - 2.0 * clamp(depthWorld / max(1.0, uDepthMax), 0.001, 0.999);
  gl_Position = vec4(ndcX, ndcY, ndcZ, 1.0);
}
`;
const SKIRT_FS = `#version 300 es
precision highp float;
in vec2 vWorldPos;
in float vZ;
in float vBed;
in float vEdge;
uniform float uWaterLevel;
uniform float uBaseZ;
uniform float uTime;
uniform vec3 uWaterTint;
uniform vec3 uColWaterShallow;
uniform vec3 uColWaterDeep;
uniform vec3 uColSoilDry;
uniform vec3 uColSoilRich;
uniform vec3 uColGrass1;
uniform vec3 uColGrass2;
uniform vec3 uColCliff;
uniform vec3 uTintX;
uniform vec3 uTintY;
uniform float uAaaEnabled;
uniform float uAaaAces;
uniform sampler2D uNoiseTex;
out vec4 outColor;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return texture(uNoiseTex, (i + u + 0.5) * (1.0 / 256.0)).r;
}
vec3 acesFilmic(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  float z = vZ;
  float bed = vBed;
  float along = vEdge < 0.5 ? vWorldPos.y : vWorldPos.x;
  vec3 tint = vEdge < 0.5 ? uTintX : uTintY;
  vec3 col;
  if (bed < uWaterLevel - 0.02) {
    col = mix(uColWaterShallow, uColWaterDeep, 0.42);
    float r1 = noise(vec2(along * 0.85 + uTime * 0.55, z * 0.85 - uTime * 0.38));
    float r2 = noise(vec2(along * 1.45 - uTime * 0.45, z * 1.45 + uTime * 0.62));
    float ripple = (r1 * 0.6 + r2 * 0.4) - 0.5;
    float glint = smoothstep(0.22, 0.34, ripple);
    col += vec3(0.08, 0.13, 0.16) * ripple + vec3(0.14, 0.19, 0.22) * glint;
    col *= uWaterTint;
    col *= mix(vec3(1.0), tint / max(uWaterTint, vec3(0.001)), 0.82);
    float dep = clamp((uWaterLevel - z) / max(1.0, uWaterLevel - uBaseZ), 0.0, 1.0);
    col *= mix(0.84, 0.44, smoothstep(0.0, 1.0, dep));
  } else {
    float top = bed;
    float t = clamp((top - z) / max(1.0, top - uBaseZ), 0.0, 1.0);
    float rowH = 5.0;
    vec2 bid = vec2(floor(along / 15.0), floor(z / rowH));
    float bvar = hash(bid);
    float seamZ = fract(z / rowH);
    float seam = 1.0 - smoothstep(0.0, 0.10, min(seamZ, 1.0 - seamZ));
    vec3 soil = mix(uColSoilRich, uColSoilDry, 0.30 + 0.35 * bvar);
    vec3 rock = mix(uColCliff * 0.66, vec3(0.25, 0.28, 0.33), 0.62);
    rock *= 0.85 + 0.30 * bvar;
    float rockT = smoothstep(0.20, 0.36, t + (hash(vec2(floor(along / 22.0), 7.0)) - 0.5) * 0.12);
    col = mix(soil, rock, rockT);
    col *= mix(1.0, 0.52, t);
    col *= 1.0 - seam * 0.16;
    float lip = 1.0 - smoothstep(0.0, 1.6, max(0.0, bed - z));
    col = mix(col, mix(uColGrass1, uColGrass2, bvar) * 0.84, lip * 0.9);
    col *= tint;
  }
  outColor = vec4(col, 1.0);
}
`;

const SPRITE_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aCorner; // 0..1 quad
layout(location = 1) in vec4 aPosSize; // x, y, w, h (screen-space iso minus cam)
layout(location = 2) in vec4 aUvRect;  // u0, v0, u1, v1
layout(location = 3) in vec4 aTint;    // r, g, b, a
layout(location = 4) in float aEmissive;
layout(location = 5) in float aBaseDepth;
layout(location = 6) in float aXray;
layout(location = 7) in vec3 aShadowLight; // recorded lightmap multiplier per unit (rgb, 1 = terang)
layout(location = 8) in float aRot;

uniform vec2 uViewport;
uniform float uDepthMax;
uniform highp int uPassMode;

out vec2 vUv;
out vec4 vTint;
out float vEmissive;
out float vBaseDepth;
out float vXray;
out float vLocalY;
out vec3 vFootShadowLight;

void main() {
  // Early vertex-stage culling: reject non-matching instances before rasterizer runs!
  // Ryan 24 Des: pass 3 (x-ray silhouette) menerima alpha < 0.98 supaya prajurit
  // yang masih keluar gedung tampak sebagai siluet transparan bergradasi.
  if (
    (uPassMode == 1 && (aXray < -0.5 || aTint.a < 0.98)) ||
    (uPassMode == 2 && aTint.a < 0.98) ||
    (uPassMode == 3 && (aXray < 0.5 || aTint.a < 0.05)) ||
    (uPassMode == 4 && aTint.a >= 0.98) ||
    (uPassMode == 5 && (aXray >= -0.5 || aTint.a < 0.98)) ||
    (uPassMode == 6 && (aXray < -0.5 || aTint.a < 0.98))
  ) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  vec2 localOff = aCorner * aPosSize.zw;
  if (abs(aRot) > 0.0001) {
    vec2 pivot = vec2(aPosSize.z * 0.5, aPosSize.w * 0.90);
    vec2 d = localOff - pivot;
    float cs = cos(aRot);
    float sn = sin(aRot);
    localOff = pivot + vec2(d.x * cs - d.y * sn, d.x * sn + d.y * cs);
  }
  vec2 pxPos = aPosSize.xy + localOff;
  float ndcX = (pxPos.x / uViewport.x) * 2.0 - 1.0;
  float ndcY = 1.0 - (pxPos.y / uViewport.y) * 2.0;
  float ndcZ = uPassMode == 6
    ? 0.9995
    : 1.0 - 2.0 * clamp(aBaseDepth / max(1.0, uDepthMax), 0.001, 0.999);
  gl_Position = vec4(ndcX, ndcY, ndcZ, 1.0);

  vUv = mix(aUvRect.xy, aUvRect.zw, aCorner);
  vTint = aTint;
  vEmissive = aEmissive;
  vBaseDepth = aBaseDepth;
  vXray = aXray;
  vLocalY = aCorner.y;

  // Kegelapan unit sudah dicatat per unit dari lightmap (3 titik sampel) sebelum
  // ground shadow unit ditulis ke lightmap — clamp agar unit di kolong tetap terbaca.
  vFootShadowLight = uPassMode == 0 ? max(aShadowLight, vec3(0.46)) : vec3(1.0);
}
`;

// Painter-order sprite shader. Modes: 0 = legacy color, 1 = opaque depth/alpha tag pass,
// 2 = ground shadow, 3 = xray silhouette, 4 = fading/alpha sprite, 5 = floor, 6 = AA edge.
const SPRITE_FLAT_FS = `#version 300 es
precision highp float;

in vec2 vUv;
in vec4 vTint;
in float vEmissive;
in float vBaseDepth;
in float vXray;
in float vLocalY;
in vec3 vFootShadowLight;

uniform sampler2D uAtlasTex;
uniform vec3 uSpriteLight;
uniform highp int uPassMode;
uniform float uHasSepShadows;
uniform float uAaaEnabled;
uniform float uAaaAces;

out vec4 outColor;

vec3 acesFilmic(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  vec4 tex = texture(uAtlasTex, vUv);
  if (tex.a < 0.01) discard;

  if (uPassMode == 1) {
    if (vXray < -0.5 || tex.a < 0.90 || vTint.a < 0.98) discard;
  } else if (uPassMode == 2) {
    if (vTint.a < 0.98 || (tex.a >= 0.90 && vXray >= -0.5)) discard;
  } else if (uPassMode == 5) {
    if (vTint.a < 0.98 || vXray >= -0.5) discard;
  } else if (uPassMode == 3) {
    if (vXray < 0.5 || tex.a < 0.85 || vTint.a < 0.05) discard;
    vec3 silCol = mix(vTint.rgb, vec3(0.95, 0.95, 1.0), 0.25);
    outColor = vec4(silCol, 0.42 * vTint.a);
    return;
  } else if (uPassMode == 4) {
    if (vTint.a >= 0.98) discard;
  } else if (uPassMode == 6) {
    float minA = uHasSepShadows > 0.5 ? 0.02 : 0.50;
    if (vXray < -0.5 || vTint.a < 0.98 || tex.a < minA || tex.a >= 0.90) discard;
  }

  float treeFade = 1.0;
  if (vXray < -1.5) {
    float bottomAlpha = clamp(-2.0 - vXray, 0.0, 0.5);
    float gradT = clamp((1.0 - vLocalY) * 2.0, 0.0, 1.0);
    treeFade = mix(bottomAlpha, 1.0, gradT);
  }

  if (uPassMode == 0) {
    // Premultiplied fast path: atlas is already premultiplied on upload (UNPACK_PREMULTIPLY_ALPHA_WEBGL).
    // Blend mode for pass 0 is (gl.ONE, gl.ONE_MINUS_SRC_ALPHA) -> zero per-pixel division/clamp!
    float effA = vTint.a * treeFade;
    vec3 premulLit = mix(tex.rgb * uSpriteLight * vFootShadowLight, tex.rgb * 1.25, vEmissive) * (vTint.rgb * effA);
    outColor = vec4(premulLit, tex.a * effA);
    return;
  }

  vec3 texRgb = clamp(tex.rgb / max(tex.a, 0.004), 0.0, 1.0);
  vec3 lit = mix(texRgb * uSpriteLight * vFootShadowLight, texRgb * 1.25, vEmissive) * vTint.rgb;
  outColor = vec4(lit, uPassMode == 1 ? 0.94 : tex.a * vTint.a * treeFade);
}
`;

// Lightweight SSR alpha-tag pass: avoids lighting/shadow ALU when full depth pass is off.
const SSR_TAG_FS = `#version 300 es
precision highp float;

in vec2 vUv;
in vec4 vTint;
in float vXray;

uniform sampler2D uAtlasTex;

out vec4 outColor;

void main() {
  if (vXray < -0.5 || vTint.a < 0.98) discard;
  float a = texture(uAtlasTex, vUv).a;
  if (a < 0.90) discard;
  outColor = vec4(0.0, 0.0, 0.0, 0.94);
}
`;

// Light Buffer shadow shader: outputs multiplicative light factor for gl.blendEquation(gl.MIN)
const SHADOW_FS = `#version 300 es
precision highp float;

in vec2 vUv;
in vec4 vTint;
in float vXray;

uniform sampler2D uAtlasTex;
uniform highp int uPassMode; // 0 = separated gshadow_* sprite, 2 = legacy embedded shadow pixels
uniform float uShadowStrength;
uniform vec3 uShadowColor;
uniform float uShadowDataV2;
uniform float uShadowAtlasR8; // 1 = atlas bayangan terpisah gl.R8 (hanya channel R)

layout(location = 0) out vec4 oLight;

void main() {
  vec4 tex = texture(uAtlasTex, vUv);
  if (uShadowDataV2 > 0.5 && uPassMode == 0) {
    float rawAmt;
    if (uShadowAtlasR8 > 0.5) {
      // R8: .r = shadowAmt, tidak ada coverage alpha (di WebGL2 .gba = 0,0,1).
      rawAmt = clamp(tex.r * vTint.a * uShadowStrength, 0.0, 1.0);
    } else {
      float cov = clamp(tex.a, 0.0, 1.0);
      if (cov < 0.02) discard;
      rawAmt = clamp(tex.r * vTint.a * uShadowStrength, 0.0, 1.0);
    }
    float shadowAmt = pow(rawAmt, 1.35);
    oLight = vec4(mix(vec3(1.0), uShadowColor, shadowAmt), 1.0);
  } else {
    if (tex.a < 0.01) discard;
    if (uPassMode == 2 && (vTint.a < 0.98 || tex.a >= 0.90 || vXray < -0.5)) discard;
    float rawAmt = clamp(tex.a * vTint.a * uShadowStrength, 0.0, 1.0);
    float shadowAmt = pow(rawAmt, 1.35);
    oLight = vec4(mix(vec3(1.0), uShadowColor, shadowAmt), 1.0);
  }
}
`;

// Forest zone polygon lightmap shader: matches tree ground shadow darkness via gl.MIN
const FOREST_SHADOW_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aIsoPos;
layout(location = 1) in float aFade;

uniform vec2 uCam;
uniform float uZoom;
uniform vec2 uViewport;

out float vFade;

void main() {
  vec2 pxPos = (aIsoPos - uCam) * uZoom;
  float ndcX = (pxPos.x / uViewport.x) * 2.0 - 1.0;
  float ndcY = 1.0 - (pxPos.y / uViewport.y) * 2.0;
  gl_Position = vec4(ndcX, ndcY, 0.0, 1.0);
  vFade = aFade;
}
`;

const FOREST_SHADOW_FS = `#version 300 es
precision highp float;

in float vFade;

uniform float uForestShadowAmt;
uniform float uShadowStrength;
uniform vec3 uShadowColor;

layout(location = 0) out vec4 oLight;

void main() {
  float rawAmt = clamp(uForestShadowAmt * vFade * uShadowStrength, 0.0, 1.0);
  float shadowAmt = pow(rawAmt, 1.35);
  vec3 baseLight = mix(vec3(1.0), uShadowColor, shadowAmt);
  vec3 deepLight = mix(baseLight, uShadowColor * 0.45, shadowAmt);
  oLight = vec4(deepLight, 1.0);
}
`;

const PARTICLE_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aRect; // x, y, w, h
layout(location = 2) in vec4 aColor;

uniform vec2 uViewport;
uniform float uCamY;
uniform float uZoom;
uniform float uDepthMax;

out vec4 vColor;
out float vApproxDepth;
out float vIsSoft;
out float vIsCircle;
out float vIsSoftPlume;
out vec2 vLocalUv;

void main() {
  vec2 absSize = abs(aRect.zw);
  vec2 pxPos = aRect.xy + aCorner * absSize;
  float ndcX = (pxPos.x / uViewport.x) * 2.0 - 1.0;
  float ndcY = 1.0 - (pxPos.y / uViewport.y) * 2.0;
  gl_Position = vec4(ndcX, ndcY, 0.0, 1.0);
  vColor = aColor;
  vLocalUv = aCorner;
  vIsCircle = aRect.z < 0.0 ? 1.0 : 0.0;
  vIsSoftPlume = aRect.w < 0.0 ? 1.0 : 0.0;
  float approxWorld = uCamY + pxPos.y / max(0.25, uZoom);
  vApproxDepth = 1.0 - clamp(approxWorld / max(1.0, uDepthMax), 0.001, 0.999);
  vIsSoft = (absSize.x >= 3.0 && absSize.y >= 3.0) ? 1.0 : 0.0;
}
`;

const PARTICLE_FS = `#version 300 es
precision highp float;
in vec4 vColor;
in float vApproxDepth;
in float vIsSoft;
in float vIsCircle;
in float vIsSoftPlume;
in vec2 vLocalUv;

uniform sampler2D uDepthTex;
uniform vec2 uViewport;
uniform float uSoftParticles;

out vec4 outColor;

void main() {
  float a = vColor.a;
  if (vIsCircle > 0.5) {
    float d = length(vLocalUv - vec2(0.5)) * 2.0;
    float mask = vIsSoftPlume > 0.5
      ? (1.0 - smoothstep(0.30, 1.0, d))
      : (1.0 - smoothstep(0.76, 1.0, d));
    if (mask <= 0.01) discard;
    a *= mask;
  }
  if (uSoftParticles > 0.5 && vIsSoft > 0.5) {
    float sceneD = texture(uDepthTex, gl_FragCoord.xy / uViewport).r;
    float diff = abs(sceneD - vApproxDepth);
    a *= smoothstep(0.0, 0.0028, diff);
  }
  outColor = vec4(vColor.rgb, a);
}
`;

const POST_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
out vec2 vUv;
void main() {
  vUv = aCorner;
  gl_Position = vec4(aCorner * 2.0 - 1.0, 0.0, 1.0);
}
`;

const BLIT_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
out vec4 outColor;
void main() {
  outColor = texture(uTex, vUv);
}
`;

// Final global post pass: brightness + optional ACES on the whole frame.
const TONEMAP_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform float uBrightness;
uniform float uAcesToneMap;
out vec4 outColor;
vec3 acesFilmic(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
void main() {
  vec4 base = texture(uTex, vUv);
  vec3 col = base.rgb * uBrightness;
  if (uAcesToneMap > 0.5) col = acesFilmic(col * 0.82);
  outColor = vec4(col, 1.0);
}
`;

const POST_FS = `#version 300 es
precision highp float;

in vec2 vUv;
uniform sampler2D uSceneTex;
uniform sampler2D uDepthTex;
uniform vec2 uViewport;
uniform float uSsao;
uniform float uDepthHaze;
uniform float uDof;
uniform float uDynamicGlow;
uniform float uSsr;
uniform float uHasDepth;
uniform float uDebugZ;
uniform float uTime;
uniform float uNightFactor;
uniform float uMarsTheme;
uniform vec3 uColHazeDay;
uniform vec3 uGlowPos[12]; // uv.x, uv.y, radiusUv
uniform vec3 uGlowCol[12];
uniform int uGlowCount;
uniform float uBrightness;
uniform float uAcesToneMap;

out vec4 outColor;

vec3 acesFilmic(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  vec4 base = texture(uSceneTex, vUv);
  float dCenter = uHasDepth > 0.5 ? texture(uDepthTex, vUv).r : 0.5;
  if (uDebugZ > 0.5) {
    float vis = clamp(1.0 - dCenter, 0.0, 1.0);
    // Brighter = closer to camera; subtle cyan if depth was never written (1.0)
    vec3 dbg = dCenter >= 0.999 ? vec3(0.0, 0.35, 0.45) : vec3(vis);
    outColor = vec4(dbg, 1.0);
    return;
  }
  vec3 col = base.rgb;

  // 7. Screen-Space Reflections (SSR) on rivers & moats (3 short crisp steps)
  if (uSsr > 0.5 && base.a < 0.88) {
    float waterMask = clamp((0.90 - base.a) * 1.35, 0.0, 1.0);
    float w1 = sin(vUv.y * 190.0 + vUv.x * 85.0 + uTime * 3.2);
    float w2 = cos(vUv.y * 115.0 - vUv.x * 130.0 - uTime * 2.4);
    float waveX = (w1 * w2) * 0.0026;
    float waveY = (w1 + w2) * 0.0009;
    int dryCount = 0;
    for (int k = 1; k <= 3; k++) {
      float stepFrac = float(k) / 3.0;
      vec2 rUv = vUv + vec2(waveX * stepFrac, float(k) * 0.0075 + waveY);
      if (rUv.y > 0.995) break;
      vec4 hitSample = texture(uSceneTex, rUv);
      if (hitSample.a > 0.90 && hitSample.a < 0.975) {
        vec2 mirrorUv = min(vec2(0.995), vUv + vec2(waveX * 1.2, float(k) * 0.0105 + waveY));
        vec4 mirSample = texture(uSceneTex, mirrorUv);
        vec3 reflCol = (mirSample.a > 0.90 && mirSample.a < 0.975) ? mirSample.rgb : hitSample.rgb;
        float fade = (1.0 - stepFrac * 0.65) * waterMask;
        col = mix(col, reflCol * vec3(0.84, 0.92, 0.98), fade * 0.42);
        break;
      } else if (hitSample.a >= 0.975) {
        dryCount++;
        if (dryCount > 1) break;
      }
    }
  }

  // 4. SSAO (2 diagonal symmetric pairs = 4 fetches instead of 8, zero darkening on flat ground)
  if (uSsao > 0.5 && dCenter < 0.998) {
    vec2 px = 1.0 / uViewport;
    float occ = 0.0;
    vec2 pairs[2] = vec2[](
      vec2(0.707, 0.707),
      vec2(-0.707, 0.707)
    );
    for (int i = 0; i < 2; i++) {
      vec2 stepUv = pairs[i] * px * 3.0;
      float dPlus = texture(uDepthTex, vUv + stepUv).r;
      float dMinus = texture(uDepthTex, vUv - stepUv).r;
      float avgDiff = dCenter - 0.5 * (dPlus + dMinus);
      if (avgDiff > 0.00035 && avgDiff < 0.009) {
        occ += smoothstep(0.00035, 0.0025, avgDiff);
      }
    }
    col *= (1.0 - (occ * 0.5) * 0.42);
  }

  // 6. Depth of Field (Tilt-Shift Diorama) - crisp center focus, pronounced miniature bokeh top/bottom
  if (uDof > 0.5) {
    float edgeDist = abs(vUv.y - 0.50);
    float coc;
    if (uHasDepth > 0.5) {
      float focusD = texture(uDepthTex, vec2(0.5, 0.5)).r;
      float depthDiff = (dCenter < 0.998 && focusD < 0.998) ? abs(dCenter - focusD) * 0.95 : 0.0;
      coc = smoothstep(0.13, 0.44, edgeDist + depthDiff);
    } else {
      // Zero extra depth pass: isometric screen Y directly tracks diorama focus depth
      coc = smoothstep(0.13, 0.44, edgeDist * 1.45);
    }
    if (coc > 0.03) {
      vec2 aspectPx = vec2(1.0 / max(1.0, uViewport.x), 1.0 / max(1.0, uViewport.y));
      float blurPx = max(2.4, uViewport.y * 0.0052) * coc;
      vec2 rad = aspectPx * blurPx * 0.72;
      vec3 accum = col * 0.28;
      accum += texture(uSceneTex, clamp(vUv + vec2(rad.x, rad.y), 0.002, 0.998)).rgb * 0.18;
      accum += texture(uSceneTex, clamp(vUv + vec2(-rad.x, rad.y), 0.002, 0.998)).rgb * 0.18;
      accum += texture(uSceneTex, clamp(vUv + vec2(rad.x, -rad.y), 0.002, 0.998)).rgb * 0.18;
      accum += texture(uSceneTex, clamp(vUv + vec2(-rad.x, -rad.y), 0.002, 0.998)).rgb * 0.18;
      col = mix(col, accum, clamp(coc * 0.92, 0.0, 0.92));
    }
    // Subtle tilt-shift miniature saturation & contrast pop
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    col = clamp(mix(vec3(lum), col, 1.12), 0.0, 1.0);
  }

  // 3. Dynamic Glow / Point Lights (lasers, fire, explosions)
  if (uDynamicGlow > 0.5 && uGlowCount > 0) {
    float aspect = uViewport.x / max(1.0, uViewport.y);
    for (int i = 0; i < 12; i++) {
      if (i >= uGlowCount) break;
      vec2 delta = (vUv - uGlowPos[i].xy) * vec2(aspect, 1.0);
      float dist = length(delta);
      float rad = max(0.01, uGlowPos[i].z);
      if (dist < rad) {
        float atten = 1.0 - dist / rad;
        atten = atten * atten;
        col += uGlowCol[i] * atten * (0.48 + 0.32 * uNightFactor);
      }
    }
  }

  // 5. Atmospheric Depth Haze
  if (uDepthHaze > 0.5) {
    float hazeAmt = smoothstep(0.22, 0.82, dCenter) * 0.24;
    vec3 hazeCol = mix(uColHazeDay, vec3(0.14, 0.18, 0.28), uNightFactor);
    col = mix(col, hazeCol, hazeAmt);
  }

  col *= uBrightness;
  if (uAcesToneMap > 0.5) col = acesFilmic(col * 0.82);
  outColor = vec4(col, 1.0);
}
`;

const LINE_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPos;
layout(location = 1) in vec4 aColor;

uniform vec2 uViewport;

out vec4 vColor;

void main() {
  float ndcX = (aPos.x / uViewport.x) * 2.0 - 1.0;
  float ndcY = 1.0 - (aPos.y / uViewport.y) * 2.0;
  gl_Position = vec4(ndcX, ndcY, 0.0, 1.0);
  vColor = aColor;
}
`;

function compileProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram {
  const vs = gl.createShader(gl.VERTEX_SHADER)!;
  gl.shaderSource(vs, vsSrc);
  gl.compileShader(vs);
  if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
    throw new Error(`VS compile error: ${gl.getShaderInfoLog(vs)}`);
  }
  const fs = gl.createShader(gl.FRAGMENT_SHADER)!;
  gl.shaderSource(fs, fsSrc);
  gl.compileShader(fs);
  if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
    throw new Error(`FS compile error: ${gl.getShaderInfoLog(fs)}`);
  }
  const prog = gl.createProgram()!;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error(`Program link error: ${gl.getProgramInfoLog(prog)}`);
  }
  return prog;
}

const MAX_INSTANCES = 24000;
const MAX_PARTICLES = 4096;
const MAX_LINES = 1024;

export class WebGL25DRenderer {
  private gl: WebGL2RenderingContext;
  private terrainProg: WebGLProgram;
  private terrainDepthProg: WebGLProgram;
  private cloudProg: WebGLProgram;
  private spriteFlatProg: WebGLProgram;
  private ssrTagProg: WebGLProgram;
  private shadowProg: WebGLProgram;
  private forestShadowProg: WebGLProgram;
  private particleProg: WebGLProgram;
  private lineProg: WebGLProgram;
  private aaLineProg: WebGLProgram;
  private aaLineVao: WebGLVertexArrayObject;
  private aaLineBuf: WebGLBuffer;
  private aaLineData = new Float32Array(MAX_LINES * 9);
  private postProg: WebGLProgram;
  private blitProg: WebGLProgram;
  private tonemapProg: WebGLProgram;
  private uniformCache = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  private torchArr = new Float32Array(32);
  private glowPos = new Float32Array(36);
  private glowCol = new Float32Array(36);

  private terrainVao: WebGLVertexArrayObject;
  private terrainVbo: WebGLBuffer;
  private terrainIbo: WebGLBuffer;
  private terrainVertexCount = 0;
  private terrainChunks: Array<{
    byteOffset: number;
    count: number;
    minIsoX: number;
    maxIsoX: number;
    minIsoY: number;
    maxIsoY: number;
  }> = [];
  private waterLevel = -3;
  /** Debug wireframe triangle terrain (toggle via toggleWireframe / localStorage). */
  private wireframe = false;
  /** Poligon air (forge3D style): mesh fill hasil trace kontur di CPU. */
  private skirtProg: WebGLProgram | null = null;
  private skirtVao: WebGLVertexArrayObject | null = null;
  private skirtVbo: WebGLBuffer | null = null;
  private skirtVertexCount = 0;
  private skirtBaseZ = -60;
  private minTerrainZ = -12;

  private waterFillProg: WebGLProgram | null = null;
  private waterFillVao: WebGLVertexArrayObject | null = null;
  private waterFillVbo: WebGLBuffer | null = null;
  /** Tekstur field air (blur sub 0..1) untuk foam tepi & gradasi kedalaman polygon. */
  private waterFieldTex: WebGLTexture | null = null;
  private waterFillVertexCount = 0;

  // Air terjun (port terrainv3.html): program + geometri pita sungai menurun.
  private waterfallProg: WebGLProgram | null = null;
  private waterfallVao: WebGLVertexArrayObject | null = null;
  private waterfallVbo: WebGLBuffer | null = null;
  private waterfallVertexCount = 0;
  private waterDepthMax = 4;
  private maskTex: WebGLTexture;
  private heightTex: WebGLTexture;
  private smoothBedTex: WebGLTexture;
  private bedUvScaleX = 1;
  private bedUvScaleY = 1;
  private bedUvBiasX = 0;
  private bedUvBiasY = 0;
  private noiseTex: WebGLTexture;
  private cloudFbo: WebGLFramebuffer;
  private cloudTex: WebGLTexture;
  private lastCloudTime = -999;
  private lastCloudGale = -1;
  private lastCloudRain = -1;
  private lastCloudNight = -1;
  private lastCloudWorldSize = -1;
  private heightSize = 128;
  private trailTex: WebGLTexture;
  private trailTexSize = 256;
  private fogTex: WebGLTexture;
  private fogTexSize = 128;
  private canopyTex: WebGLTexture;
  private canopyBytes = new Uint8Array(128 * 128 * 2);
  private giTex: WebGLTexture;
  private giBytes: Uint8Array | null = null;
  private lastBakedAz = -999;
  private lastBakedEl = -999;
  private currentLandscape: ContinuousLandscape | null = null;

  private atlasTex: WebGLTexture;
  private shadowAtlasTex: WebGLTexture | null = null;
  private hasHeightEncodedShadows = false;
  private extraAtlases: {
    atlasTex: WebGLTexture;
    shadowAtlasTex: WebGLTexture | null;
    hasHeightEncodedShadows: boolean;
    version: number;
    shadowVersion: number;
    canvas: HTMLCanvasElement;
  }[] = [];
  private townPaletteActive = new Int32Array(4);
  private townSoilDry = new Float32Array(12);
  private townSoilRich = new Float32Array(12);
  private townGrass1 = new Float32Array(12);
  private townGrass2 = new Float32Array(12);
  private townRoad = new Float32Array(12);
  private townStone = new Float32Array(12);
  private townCliff = new Float32Array(12);
  private townWaterShallow = new Float32Array(12);
  private townWaterDeep = new Float32Array(12);
  private quadBuf: WebGLBuffer;
  private spriteVao: WebGLVertexArrayObject;
  private spriteInstanceBuf: WebGLBuffer;
  private shadowVao: WebGLVertexArrayObject;
  private shadowInstanceBuf: WebGLBuffer;
  private forestPolyVao: WebGLVertexArrayObject;
  private forestPolyVbo: WebGLBuffer;
  private forestPolyVertexCount = 0;
  private forestPolyVersion = 0;
  private forestShadowAmt = 0.68;
  private spriteData = new Float32Array(MAX_INSTANCES * 19);

  private particleVao: WebGLVertexArrayObject;
  private particleInstanceBuf: WebGLBuffer;
  private particleData = new Float32Array(MAX_PARTICLES * 8);

  private lineVao: WebGLVertexArrayObject;
  private lineBuf: WebGLBuffer;
  private lineData = new Float32Array(MAX_LINES * 12);
  private projRectsBuf: { x: number; y: number; w: number; h: number; r: number; g: number; b: number; a: number; isProj?: boolean; blendMode?: ProjectileBlendMode; circle?: boolean; softPlume?: boolean }[] = [];
  private postRectsBuf: { x: number; y: number; w: number; h: number; r: number; g: number; b: number; a: number; isProj?: boolean; blendMode?: ProjectileBlendMode; circle?: boolean; softPlume?: boolean }[] = [];
  private lineBlendBuckets: Record<ProjectileBlendMode, LineDrawItem[]> = { normal: [], additive: [], subtract: [] };
  private rectBlendBuckets: Record<ProjectileBlendMode, { x: number; y: number; w: number; h: number; r: number; g: number; b: number; a: number; isProj?: boolean; blendMode?: ProjectileBlendMode; circle?: boolean; softPlume?: boolean }[]> = { normal: [], additive: [], subtract: [] };
  private atlasGroupPool: Array<{ slotIdx: number; list: SpriteDrawItem[] }> = [];
  private singleAtlasGroup: Array<{ slotIdx: number; list: SpriteDrawItem[] }> = [{ slotIdx: 0, list: [] }];
  private uploadedGroupPool: Array<{ slotIdx: number; first: number; count: number; hasXray: boolean; atlasTex: WebGLTexture }> = [];
  private lastLightStateKey = '';
  private sunDirVec = new Float32Array(3);
  private sunColorVec = new Float32Array(3);
  private ambientColorVec = new Float32Array(3);
  private spriteLightVec = new Float32Array(3);
  private waterLightVec = new Float32Array(3);
  private waterTintVec = new Float32Array(3);
  private skirtTintXVec = new Float32Array(3);
  private skirtTintYVec = new Float32Array(3);
  private aaaScratch: TerrainAaaSettings = { ...DEFAULT_TERRAIN_AAA };

  private postVao: WebGLVertexArrayObject;
  private terrainFbo: WebGLFramebuffer;
  private terrainColorTex: WebGLTexture;
  private terrainFboW = 0;
  private terrainFboH = 0;
  /** Filter aktif untuk atlas + blit terrain low-res (false = Pixelated/NEAREST). */
  private bilinearFiltering = true;
  private sceneFbo: WebGLFramebuffer;
  private sceneColorTex: WebGLTexture;
  private sceneDepthTex: WebGLTexture;
  private lightFbo: WebGLFramebuffer;
  private lightTex: WebGLTexture;
  private lightSampleFbo: WebGLFramebuffer;
  private lightSampleTex: WebGLTexture;
  /** Hasil readback lightmap tanpa ground shadow unit (kuartal-res) untuk sampel 3 titik per unit. */
  private lightSampleBuf: Uint8Array | null = null;
  private lightSampleW = 0;
  private lightSampleH = 0;
  private shadowSampleTmp = new Float32Array(3);
  private fboW = 0;
  private fboH = 0;
  private lightW = 0;
  private lightH = 0;
  private lightCacheHash = 0;
  private atlasBuckets: SpriteDrawItem[][] = [];
  private sortF32 = new Float32Array(1);
  private sortU32 = new Uint32Array(this.sortF32.buffer);
  private sortKeysA = new Uint32Array(4096);
  private sortKeysB = new Uint32Array(4096);
  private sortItemsB: SpriteDrawItem[] = [];
  private sortCounts = new Int32Array(256);

  private radixSortSprites(sprites: SpriteDrawItem[]): void {
    const n = sprites.length;
    if (n <= 1) return;
    if (n < 48) {
      for (let i = 1; i < n; i++) {
        const cur = sprites[i];
        const key = cur.sortY;
        let j = i - 1;
        while (j >= 0 && sprites[j].sortY > key) {
          sprites[j + 1] = sprites[j];
          j--;
        }
        sprites[j + 1] = cur;
      }
      return;
    }
    if (this.sortKeysA.length < n) {
      let cap = this.sortKeysA.length;
      while (cap < n) cap *= 2;
      this.sortKeysA = new Uint32Array(cap);
      this.sortKeysB = new Uint32Array(cap);
    }
    if (this.sortItemsB.length < n) {
      this.sortItemsB.length = n;
    }
    const f32 = this.sortF32;
    const u32 = this.sortU32;
    let keysSrc = this.sortKeysA;
    let keysDst = this.sortKeysB;
    for (let i = 0; i < n; i++) {
      f32[0] = sprites[i].sortY;
      const bits = u32[0];
      keysSrc[i] = (bits & 0x80000000) !== 0 ? (~bits >>> 0) : ((bits ^ 0x80000000) >>> 0);
    }
    const counts = this.sortCounts;
    let itemsSrc: SpriteDrawItem[] = sprites;
    let itemsDst: SpriteDrawItem[] = this.sortItemsB;
    for (let pass = 0; pass < 4; pass++) {
      const shift = pass * 8;
      counts.fill(0);
      for (let i = 0; i < n; i++) {
        counts[(keysSrc[i] >>> shift) & 0xff]++;
      }
      // Skip pass if all keys share the same byte
      let allSame = false;
      for (let b = 0; b < 256; b++) {
        if (counts[b] === n) {
          allSame = true;
          break;
        }
      }
      if (allSame) continue;
      let acc = 0;
      for (let b = 0; b < 256; b++) {
        const c = counts[b];
        counts[b] = acc;
        acc += c;
      }
      for (let i = 0; i < n; i++) {
        const k = keysSrc[i];
        const pos = counts[(k >>> shift) & 0xff]++;
        keysDst[pos] = k;
        itemsDst[pos] = itemsSrc[i];
      }
      const tk = keysSrc; keysSrc = keysDst; keysDst = tk;
      const ti = itemsSrc; itemsSrc = itemsDst; itemsDst = ti;
    }
    if (itemsSrc !== sprites) {
      for (let i = 0; i < n; i++) sprites[i] = itemsSrc[i];
    }
  }

  private worldSize = 1000;
  private townBounds = new Float32Array(16);
  private townCount = 0;

  constructor(canvas: HTMLCanvasElement, atlas: PixelSpriteAtlas, landscape: ContinuousLandscape) {
    // Wireframe default OFF (tekan K di Sandbox utk toggle); localStorage hanya
    // dipakai bila eksplisit di-set via toggleWireframe.
    this.wireframe = false;
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      throw new Error('WebGL2 is required for the 2.5D Isometric Renderer.');
    }
    this.gl = gl;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    this.terrainProg = compileProgram(gl, TERRAIN_VS, TERRAIN_FS);
    this.waterFillProg = compileProgram(gl, WATER_FILL_VS, WATER_FILL_FS);
    this.waterfallProg = compileProgram(gl, WATERFALL_VS, WATERFALL_FS);
    this.skirtProg = compileProgram(gl, SKIRT_VS, SKIRT_FS);
    this.terrainDepthProg = compileProgram(
      gl,
      TERRAIN_DEPTH_VS,
      `#version 300 es\nprecision highp float;\nvoid main() {}`,
    );
    this.cloudProg = compileProgram(gl, POST_VS, CLOUD_FS);
    this.spriteFlatProg = compileProgram(gl, SPRITE_VS, SPRITE_FLAT_FS);
    this.ssrTagProg = compileProgram(gl, SPRITE_VS, SSR_TAG_FS);
    this.shadowProg = compileProgram(gl, SPRITE_VS, SHADOW_FS);
    this.forestShadowProg = compileProgram(gl, FOREST_SHADOW_VS, FOREST_SHADOW_FS);
    this.particleProg = compileProgram(gl, PARTICLE_VS, PARTICLE_FS);
    this.lineProg = compileProgram(gl, LINE_VS, `
      #version 300 es
      precision highp float;
      in vec4 vColor;
      out vec4 outColor;
      void main() { outColor = vColor; }
    `.trim());
    // Smooth anti-aliased thin ribbon lines (instanced quads with SDF edge feather)
    this.aaLineProg = compileProgram(gl, `
      #version 300 es
      precision highp float;
      layout(location = 0) in vec2 aP0;
      layout(location = 1) in vec2 aP1;
      layout(location = 2) in vec4 aCol;
      layout(location = 3) in float aHalfW;
      uniform vec2 uViewport;
      out vec4 vColor;
      out float vDist;
      out float vHalfW;
      void main() {
        vec2 corners[6] = vec2[6](
          vec2(0.0, -1.0), vec2(1.0, -1.0), vec2(0.0, 1.0),
          vec2(0.0, 1.0),  vec2(1.0, -1.0), vec2(1.0, 1.0)
        );
        vec2 c = corners[gl_VertexID];
        vec2 dir = aP1 - aP0;
        float len = max(0.001, length(dir));
        vec2 u = dir / len;
        vec2 n = vec2(-u.y, u.x);
        float pad = aHalfW + 0.85;
        vec2 p = mix(aP0, aP1, c.x) + n * (c.y * pad);
        vec2 ndc = (p / uViewport) * 2.0 - 1.0;
        gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);
        vColor = aCol;
        vDist = c.y * pad;
        vHalfW = aHalfW;
      }
    `.trim(), `
      #version 300 es
      precision highp float;
      in vec4 vColor;
      in float vDist;
      in float vHalfW;
      out vec4 outColor;
      void main() {
        float edge = abs(vDist) - max(0.0, vHalfW - 0.35);
        float aa = 1.0 - smoothstep(0.0, 1.15, edge);
        float a = vColor.a * aa;
        if (a < 0.005) discard;
        outColor = vec4(vColor.rgb, a);
      }
    `.trim());
    this.postProg = compileProgram(gl, POST_VS, POST_FS);
    this.blitProg = compileProgram(gl, POST_VS, BLIT_FS);
    this.tonemapProg = compileProgram(gl, POST_VS, TONEMAP_FS);

    this.terrainFbo = gl.createFramebuffer()!;
    this.terrainColorTex = gl.createTexture()!;
    this.atlasTex = gl.createTexture()!;
    this.sceneFbo = gl.createFramebuffer()!;
    this.sceneColorTex = gl.createTexture()!;
    this.sceneDepthTex = gl.createTexture()!;
    this.lightFbo = gl.createFramebuffer()!;
    this.lightTex = gl.createTexture()!;
    this.lightSampleFbo = gl.createFramebuffer()!;
    this.lightSampleTex = gl.createTexture()!;
    this.refreshAtlas(atlas);

    this.maskTex = gl.createTexture()!;
    this.heightTex = gl.createTexture()!;
    this.smoothBedTex = gl.createTexture()!;
    this.noiseTex = gl.createTexture()!;
    {
      // Seamless 256x256 value-noise texture (exact cubic-Hermite lookup in shaders)
      const nSize = 256;
      const nBytes = new Uint8Array(nSize * nSize);
      let s = 0x9e3779b9;
      for (let i = 0; i < nBytes.length; i++) {
        // Fast deterministic xorshift32 hash -> uniform [0..255]
        s ^= s << 13;
        s ^= s >>> 17;
        s ^= s << 5;
        nBytes[i] = (s >>> 24) & 0xff;
      }
      gl.bindTexture(gl.TEXTURE_2D, this.noiseTex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, nSize, nSize, 0, gl.RED, gl.UNSIGNED_BYTE, nBytes);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    }
    this.cloudFbo = gl.createFramebuffer()!;
    this.cloudTex = gl.createTexture()!;
    {
      // 128x128 world-space cloud shadow map (updated ~12 Hz instead of 48 hashes/pixel!)
      gl.bindTexture(gl.TEXTURE_2D, this.cloudTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 128, 128, 0, gl.RED, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.cloudFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.cloudTex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    this.trailTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.trailTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.R8,
      this.trailTexSize,
      this.trailTexSize,
      0,
      gl.RED,
      gl.UNSIGNED_BYTE,
      new Uint8Array(this.trailTexSize * this.trailTexSize),
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    this.fogTex = gl.createTexture()!;
    this.canopyTex = gl.createTexture()!;
    this.giTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.canopyTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, 128, 128, 0, gl.RG, gl.UNSIGNED_BYTE, this.canopyBytes);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindTexture(gl.TEXTURE_2D, this.fogTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const initFog = new Uint8Array(this.fogTexSize * this.fogTexSize);
    initFog.fill(255);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.R8,
      this.fogTexSize,
      this.fogTexSize,
      0,
      gl.RED,
      gl.UNSIGNED_BYTE,
      initFog,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    this.terrainVao = gl.createVertexArray()!;
    this.terrainVbo = gl.createBuffer()!;
    this.terrainIbo = gl.createBuffer()!;
    gl.bindVertexArray(this.terrainVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.terrainVbo);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.terrainIbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 24, 8);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 24, 12);
    gl.bindVertexArray(null);

    // Forest zone polygon VAO/VBO for lightmap rendering (isoX, isoY, edgeFade)
    this.forestPolyVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.forestPolyVao);
    this.forestPolyVbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.forestPolyVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 12, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 12, 8);
    gl.bindVertexArray(null);

    this.uploadLandscape(landscape);

    // Instanced quad geometry for sprites
    this.spriteVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.spriteVao);
    const quadVerts = new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]);
    this.quadBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, quadVerts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    this.spriteInstanceBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteInstanceBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.spriteData.byteLength, gl.DYNAMIC_DRAW);
    const stride = 19 * 4;
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 16);
    gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 32);
    gl.vertexAttribDivisor(3, 1);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 1, gl.FLOAT, false, stride, 48);
    gl.vertexAttribDivisor(4, 1);
    gl.enableVertexAttribArray(5);
    gl.vertexAttribPointer(5, 1, gl.FLOAT, false, stride, 52);
    gl.vertexAttribDivisor(5, 1);
    gl.enableVertexAttribArray(6);
    gl.vertexAttribPointer(6, 1, gl.FLOAT, false, stride, 56);
    gl.vertexAttribDivisor(6, 1);
    gl.enableVertexAttribArray(7);
    gl.vertexAttribPointer(7, 3, gl.FLOAT, false, stride, 60);
    gl.vertexAttribDivisor(7, 1);
    gl.enableVertexAttribArray(8);
    gl.vertexAttribPointer(8, 1, gl.FLOAT, false, stride, 72);
    gl.vertexAttribDivisor(8, 1);

    // Separate shadow VAO/buffer so shadow draw and sprite draw never overwrite
    // an in-flight GPU instance buffer (avoids implicit driver pipeline stalls).
    this.shadowVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.shadowVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.shadowInstanceBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.shadowInstanceBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.spriteData.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 16);
    gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 32);
    gl.vertexAttribDivisor(3, 1);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 1, gl.FLOAT, false, stride, 48);
    gl.vertexAttribDivisor(4, 1);
    gl.enableVertexAttribArray(5);
    gl.vertexAttribPointer(5, 1, gl.FLOAT, false, stride, 52);
    gl.vertexAttribDivisor(5, 1);
    gl.enableVertexAttribArray(6);
    gl.vertexAttribPointer(6, 1, gl.FLOAT, false, stride, 56);
    gl.vertexAttribDivisor(6, 1);
    gl.enableVertexAttribArray(7);
    gl.vertexAttribPointer(7, 3, gl.FLOAT, false, stride, 60);
    gl.vertexAttribDivisor(7, 1);
    gl.enableVertexAttribArray(8);
    gl.vertexAttribPointer(8, 1, gl.FLOAT, false, stride, 72);
    gl.vertexAttribDivisor(8, 1);

    // Fullscreen quad VAO for Z-buffer post-processing
    this.postVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.postVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // Instanced quad geometry for particles/projectiles/weather
    this.particleVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.particleVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    this.particleInstanceBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.particleInstanceBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.particleData.byteLength, gl.DYNAMIC_DRAW);
    const pStride = 8 * 4;
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, pStride, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, pStride, 16);
    gl.vertexAttribDivisor(2, 1);

    // Thin vector lines for tactical squad trajectories
    this.lineVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.lineVao);
    this.lineBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.lineData.byteLength, gl.DYNAMIC_DRAW);
    const lStride = 6 * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, lStride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, lStride, 8);

    // Instanced anti-aliased thin lines for tactical/debug overlays
    this.aaLineVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.aaLineVao);
    this.aaLineBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.aaLineBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.aaLineData.byteLength, gl.DYNAMIC_DRAW);
    const aaStride = 9 * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, aaStride, 0);
    gl.vertexAttribDivisor(0, 1);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, aaStride, 2 * 4);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, aaStride, 4 * 4);
    gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, aaStride, 8 * 4);
    gl.vertexAttribDivisor(3, 1);

    gl.bindVertexArray(null);
  }

  private uLoc(prog: WebGLProgram, name: string): WebGLUniformLocation | null {
    let map = this.uniformCache.get(prog);
    if (!map) {
      map = new Map();
      this.uniformCache.set(prog, map);
    }
    let loc = map.get(name);
    if (loc === undefined) {
      loc = this.gl.getUniformLocation(prog, name);
      map.set(name, loc);
    }
    return loc;
  }

  /** Upload kanvas shadow atlas (grayscale opaque) sebagai tekstur gl.R8 (1 byte/piksel dari channel R). */
  private uploadShadowAtlasTexture(tex: WebGLTexture, img: HTMLCanvasElement) {
    const gl = this.gl;
    const w = img.width;
    const h = img.height;
    if (w < 1 || h < 1) return;
    const sctx = img.getContext('2d', { willReadFrequently: true });
    if (!sctx) return;
    const data = sctx.getImageData(0, 0, w, h).data;
    const r8 = new Uint8Array(w * h);
    for (let i = 0, j = 0; i < data.length; i += 4, j++) r8[j] = data[i];
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    // Lebar tekstur R8 bisa bukan kelipatan 4 — UNPACK_ALIGNMENT 1 wajib.
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, r8);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, this.bilinearFiltering ? gl.LINEAR_MIPMAP_NEAREST : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, this.bilinearFiltering ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  public refreshAtlas(atlas: PixelSpriteAtlas) {
    const gl = this.gl;
    this.hasHeightEncodedShadows = typeof atlas.hasHeightEncodedShadows === 'function'
      ? atlas.hasHeightEncodedShadows()
      : false;
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    // Premultiply on upload so mipmaps and bilinear filtering never bleed dark transparent (0,0,0,0) borders into sprite edges
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas.canvas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    // Smooth mipmapped downscale & smooth bilinear magnification so edges and soft shadows never turn blocky
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, this.bilinearFiltering ? gl.LINEAR_MIPMAP_NEAREST : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, this.bilinearFiltering ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    // Shadow atlas terpisah (gl.R8) bila tema punya kanvas bayangan sendiri.
    const shadowImage = typeof atlas.getShadowImage === 'function' ? atlas.getShadowImage() : null;
    if (shadowImage) {
      if (!this.shadowAtlasTex) this.shadowAtlasTex = gl.createTexture();
      this.uploadShadowAtlasTexture(this.shadowAtlasTex, shadowImage);
    } else if (this.shadowAtlasTex) {
      gl.deleteTexture(this.shadowAtlasTex);
      this.shadowAtlasTex = null;
    }
    this.forestShadowAmt = this.sampleTreeShadowStrength(atlas);
    this.lastLightStateKey = '';
    this.lightCacheHash = 0;
  }

  /**
   * Sampel piksel ground shadow pohon (gshadow_tree_*) dari atlas untuk mendapatkan
   * nilai kegelapan yang mewakili bayangan pohon (inti umbra, mengabaikan penumbra tipis).
   */
  private sampleTreeShadowStrength(atlas: PixelSpriteAtlas): number {
    const fallback = 0.68;
    if (typeof atlas.getGroundShadowSprite !== 'function') return fallback;
    const shadowImage = typeof atlas.getShadowImage === 'function' ? atlas.getShadowImage() : null;
    const srcCanvas = shadowImage ?? atlas.canvas;
    if (!srcCanvas || srcCanvas.width < 1 || srcCanvas.height < 1) return fallback;
    const ctx = srcCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return fallback;
    const isSepR8 = Boolean(shadowImage);
    const isV2 = this.hasHeightEncodedShadows;
    const keys = ['tree_0', 'tree_2', 'tree_4', 'tree_1', 'tree_3', 'tree_hi4', 'tree_hi5'];
    const hist = new Uint32Array(256);
    let sumCore = 0;
    let countCore = 0;
    for (let ki = 0; ki < keys.length; ki++) {
      const rect = atlas.getGroundShadowSprite(keys[ki]);
      if (!rect) continue;
      const px = Math.max(0, Math.floor(rect.u0 * srcCanvas.width));
      const py = Math.max(0, Math.floor(rect.v0 * srcCanvas.height));
      const pw = Math.max(1, Math.min(srcCanvas.width - px, Math.ceil((rect.u1 - rect.u0) * srcCanvas.width)));
      const ph = Math.max(1, Math.min(srcCanvas.height - py, Math.ceil((rect.v1 - rect.v0) * srcCanvas.height)));
      let imgData: ImageData;
      try {
        imgData = ctx.getImageData(px, py, pw, ph);
      } catch {
        continue;
      }
      const data = imgData.data;
      hist.fill(0);
      let maxVal = 0;
      for (let i = 0; i < data.length; i += 4) {
        let val = 0;
        if (isSepR8) {
          val = data[i];
        } else if (isV2) {
          if (data[i + 3] < 5) continue;
          val = data[i];
        } else {
          val = data[i + 3];
          if (val >= 230) continue; // legacy: tex.a >= 0.90 di-discard SHADOW_FS
        }
        if (val <= 12) continue;
        hist[val]++;
        if (val > maxVal) maxVal = val;
      }
      if (maxVal <= 12) continue;
      let totalCnt = 0;
      for (let v = 13; v <= maxVal; v++) totalCnt += hist[v];
      if (totalCnt === 0) continue;
      // Ambil persentil ke-92 dari piksel bayangan non-kosong agar mewakili kegelapan inti (umbra) pohon.
      const targetRank = Math.max(1, Math.floor(totalCnt * 0.92));
      let accRank = 0;
      let p92Val = maxVal;
      for (let v = 13; v <= maxVal; v++) {
        accRank += hist[v];
        if (accRank >= targetRank) {
          p92Val = v;
          break;
        }
      }
      sumCore += p92Val / 255;
      countCore++;
    }
    if (countCore === 0) return fallback;
    return Math.max(0.15, Math.min(0.98, sumCore / countCore));
  }

  /** Upload/cache guest theme atlases (mapped to SpriteDrawItem.atlasIndex = 1, 2, 3...). */
  public setExtraAtlases(atlases: PixelSpriteAtlas[]) {
    const gl = this.gl;
    // Grow slots if needed
    while (this.extraAtlases.length < atlases.length) {
      this.extraAtlases.push({
        atlasTex: gl.createTexture()!,
        shadowAtlasTex: null,
        hasHeightEncodedShadows: false,
        version: -1,
        shadowVersion: -1,
        canvas: atlases[this.extraAtlases.length].canvas,
      });
    }
    // Delete unused trailing slots
    while (this.extraAtlases.length > atlases.length) {
      const removed = this.extraAtlases.pop()!;
      gl.deleteTexture(removed.atlasTex);
      if (removed.shadowAtlasTex) gl.deleteTexture(removed.shadowAtlasTex);
    }
    for (let i = 0; i < atlases.length; i++) {
      const atlas = atlases[i];
      const slot = this.extraAtlases[i];
      const shadowImage = typeof atlas.getShadowImage === 'function' ? atlas.getShadowImage() : null;
      const shadowVersion = typeof atlas.shadowVersion === 'number' ? atlas.shadowVersion : 0;
      if (slot.canvas === atlas.canvas && slot.version === atlas.version && slot.shadowVersion === shadowVersion) continue;
      slot.canvas = atlas.canvas;
      slot.version = atlas.version;
      slot.shadowVersion = shadowVersion;
      slot.hasHeightEncodedShadows = typeof atlas.hasHeightEncodedShadows === 'function'
        ? atlas.hasHeightEncodedShadows()
        : false;
      gl.bindTexture(gl.TEXTURE_2D, slot.atlasTex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas.canvas);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, this.bilinearFiltering ? gl.LINEAR_MIPMAP_NEAREST : gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, this.bilinearFiltering ? gl.LINEAR : gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (shadowImage) {
        if (!slot.shadowAtlasTex) slot.shadowAtlasTex = gl.createTexture();
        this.uploadShadowAtlasTexture(slot.shadowAtlasTex, shadowImage);
      } else if (slot.shadowAtlasTex) {
        gl.deleteTexture(slot.shadowAtlasTex);
        slot.shadowAtlasTex = null;
      }
    }
  }

  private ensureTerrainFbo(w: number, h: number) {
    if (this.terrainFboW === w && this.terrainFboH === h) return;
    const gl = this.gl;
    this.terrainFboW = w;
    this.terrainFboH = h;
    gl.bindTexture(gl.TEXTURE_2D, this.terrainColorTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const terrainFilter = this.bilinearFiltering ? gl.LINEAR : gl.NEAREST;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, terrainFilter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, terrainFilter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.terrainFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.terrainColorTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private ensureSceneFbo(w: number, h: number) {
    if (this.fboW === w && this.fboH === h) return;
    const gl = this.gl;
    this.fboW = w;
    this.fboH = h;
    gl.bindTexture(gl.TEXTURE_2D, this.sceneColorTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    gl.bindTexture(gl.TEXTURE_2D, this.sceneDepthTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.sceneColorTex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.sceneDepthTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private ensureLightFbo(w: number, h: number, sampleW: number, sampleH: number) {
    const gl = this.gl;
    if (this.lightW !== w || this.lightH !== h) {
      this.lightW = w;
      this.lightH = h;
      this.lightCacheHash = 0;
      gl.bindTexture(gl.TEXTURE_2D, this.lightTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.lightFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.lightTex, 0);
    }
    if (this.lightSampleW !== sampleW || this.lightSampleH !== sampleH) {
      this.lightSampleW = sampleW;
      this.lightSampleH = sampleH;
      gl.bindTexture(gl.TEXTURE_2D, this.lightSampleTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, sampleW, sampleH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.lightSampleFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.lightSampleTex, 0);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /**
   * Catat tingkat kegelapan per unit dari lightmap (tanpa ground shadow unit).
   * 3 titik selebar badan unit di garis kaki (kiri, tengah, kanan) di-bilinear-sample,
   * lalu dirata-rata dan disimpan di sprite sebagai shadowLightR/G/B.
   */
  private applyShadowLightSamples(
    sprites: SpriteDrawItem[],
    lightW: number,
    lightH: number,
    viewportW: number,
    viewportH: number,
    camX: number,
    camY: number,
    zoom: number,
  ): void {
    const buf = this.lightSampleBuf;
    if (!buf || this.lightSampleW !== lightW || this.lightSampleH !== lightH) return;
    const invW = 1 / Math.max(1, viewportW);
    const invH = 1 / Math.max(1, viewportH);
    const tmp = this.shadowSampleTmp;
    const sample = (sx: number, sy: number) => {
      const u = Math.min(1, Math.max(0, sx * invW));
      const v = Math.min(1, Math.max(0, 1 - sy * invH));
      const tx = Math.min(lightW - 1, Math.max(0, u * lightW - 0.5));
      const ty = Math.min(lightH - 1, Math.max(0, v * lightH - 0.5));
      const x0 = Math.floor(tx);
      const y0 = Math.floor(ty);
      const x1 = Math.min(lightW - 1, x0 + 1);
      const y1 = Math.min(lightH - 1, y0 + 1);
      const fx = tx - x0;
      const fy = ty - y0;
      const o00 = (y0 * lightW + x0) * 4;
      const o10 = (y0 * lightW + x1) * 4;
      const o01 = (y1 * lightW + x0) * 4;
      const o11 = (y1 * lightW + x1) * 4;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;
      tmp[0] = (buf[o00] * w00 + buf[o10] * w10 + buf[o01] * w01 + buf[o11] * w11) / 255;
      tmp[1] = (buf[o00 + 1] * w00 + buf[o10 + 1] * w10 + buf[o01 + 1] * w01 + buf[o11 + 1] * w11) / 255;
      tmp[2] = (buf[o00 + 2] * w00 + buf[o10 + 2] * w10 + buf[o01 + 2] * w01 + buf[o11 + 2] * w11) / 255;
    };
    for (let i = 0; i < sprites.length; i++) {
      const s = sprites[i];
      if (!s.receiveShadowLight) continue;
      const fxWorld = s.footX ?? (s.x + s.w * 0.5);
      const fyWorld = s.footY ?? (s.y + s.h * 0.85);
      const sxBase = (fxWorld - camX) * zoom;
      const sy = (fyWorld - camY) * zoom;
      const halfSpan = s.w * 0.3 * zoom;
      let r = 0;
      let g = 0;
      let b = 0;
      for (let k = -1; k <= 1; k++) {
        sample(sxBase + k * halfSpan, sy);
        r += tmp[0];
        g += tmp[1];
        b += tmp[2];
      }
      s.shadowLightR = r / 3;
      s.shadowLightG = g / 3;
      s.shadowLightB = b / 3;
    }
  }

  public uploadTrails(bytes: Uint8Array, size: number) {
    const gl = this.gl;
    if (gl.isContextLost()) return;
    gl.bindTexture(gl.TEXTURE_2D, this.trailTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    if (size !== this.trailTexSize) {
      this.trailTexSize = size;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, size, size, 0, gl.RED, gl.UNSIGNED_BYTE, bytes);
    } else {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, size, size, gl.RED, gl.UNSIGNED_BYTE, bytes);
    }
  }

  public uploadFog(bytes: Uint8Array, size: number) {
    const gl = this.gl;
    if (gl.isContextLost()) return;
    gl.bindTexture(gl.TEXTURE_2D, this.fogTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    if (size !== this.fogTexSize) {
      this.fogTexSize = size;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, size, size, 0, gl.RED, gl.UNSIGNED_BYTE, bytes);
    } else {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, size, size, gl.RED, gl.UNSIGNED_BYTE, bytes);
    }
  }

  /** Bake soft Canopy Ambient Occlusion (128x128 R8) from tree density in landscape.trees. */
  public updateCanopyAO(landscape: ContinuousLandscape) {
    const gl = this.gl;
    const size = 128;
    const acc = new Float32Array(size * size);
    const ws = Math.max(1, landscape.worldSize);
    const trees = landscape.trees ?? [];
    for (let i = 0; i < trees.length; i++) {
      const t = trees[i];
      const radWorld = t.sizeTier === 1 ? 52 : 40;
      const weight = t.sizeTier === 1 ? 0.34 : 0.25;
      const cx = (t.x / ws) * (size - 1);
      const cy = (t.y / ws) * (size - 1);
      const rCells = Math.max(2, (radWorld / ws) * (size - 1));
      const x0 = Math.max(0, Math.floor(cx - rCells));
      const x1 = Math.min(size - 1, Math.ceil(cx + rCells));
      const y0 = Math.max(0, Math.floor(cy - rCells));
      const y1 = Math.min(size - 1, Math.ceil(cy + rCells));
      const invR2 = 1 / (rCells * rCells);
      for (let gy = y0; gy <= y1; gy++) {
        const dy = gy - cy;
        for (let gx = x0; gx <= x1; gx++) {
          const dx = gx - cx;
          const d2 = (dx * dx + dy * dy) * invR2;
          if (d2 >= 1) continue;
          const falloff = (1 - d2) * (1 - d2);
          acc[gy * size + gx] += weight * falloff;
        }
      }
    }
    // Forest zone radial ground shade: darker toward polygon center (G channel, polygons only)
    const zoneShade = new Float32Array(size * size);
    const zones = landscape.forestZones ?? [];
    if (zones.length > 0) {
      const inPoly = (x: number, y: number, poly: { x: number; y: number }[]) => {
        let inside = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const xi = poly[i].x;
          const yi = poly[i].y;
          const xj = poly[j].x;
          const yj = poly[j].y;
          if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
        }
        return inside;
      };
      const zoneData = zones
        .filter((p) => p.length >= 3)
        .map((p) => {
          let cx = 0;
          let cy = 0;
          for (const q of p) {
            cx += q.x;
            cy += q.y;
          }
          cx /= p.length;
          cy /= p.length;
          let maxR = 1;
          for (const q of p) maxR = Math.max(maxR, Math.hypot(q.x - cx, q.y - cy));
          return { p, cx, cy, maxR };
        });
      for (let gy = 0; gy < size; gy++) {
        const wy = (gy / (size - 1)) * ws;
        for (let gx = 0; gx < size; gx++) {
          const wx = (gx / (size - 1)) * ws;
          let shade = 0;
          for (const z of zoneData) {
            if (!inPoly(wx, wy, z.p)) continue;
            const t = Math.max(0, 1 - Math.hypot(wx - z.cx, wy - z.cy) / z.maxR);
            const s = t * t * (3 - 2 * t);
            if (s > shade) shade = s;
          }
          if (shade > 0) zoneShade[gy * size + gx] = shade;
        }
      }
    }
    const out = this.canopyBytes;
    for (let i = 0; i < acc.length; i++) {
      // Soft shoulder curve so sparse trees shade lightly and dense groves deepen richly
      const v = 1 - Math.exp(-acc[i] * 1.15);
      out[i * 2] = Math.min(255, Math.max(0, Math.round(v * 255)));
      out[i * 2 + 1] = Math.min(255, Math.max(0, Math.round(zoneShade[i] * 255)));
    }
    gl.bindTexture(gl.TEXTURE_2D, this.canopyTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, size, size, gl.RG, gl.UNSIGNED_BYTE, out);
  }

  /**
   * Bangun mesh segitiga untuk poligon hutan (forestZones) agar bisa dirender ke lightmap
   * dengan elevasi tinggi terrain dan feather tepi yang halus.
   */
  private buildForestZoneMesh(landscape: ContinuousLandscape) {
    const gl = this.gl;
    const zones = landscape.forestZones ?? [];
    const verts: number[] = [];

    const distToPolyEdges = (px: number, py: number, poly: { x: number; y: number }[]): number => {
      let minD2 = Infinity;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const ax = poly[j].x;
        const ay = poly[j].y;
        const bx = poly[i].x;
        const by = poly[i].y;
        const dx = bx - ax;
        const dy = by - ay;
        const len2 = dx * dx + dy * dy;
        let t = len2 > 1e-8 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
        const qx = ax + t * dx;
        const qy = ay + t * dy;
        const d2 = (px - qx) * (px - qx) + (py - qy) * (py - qy);
        if (d2 < minD2) minD2 = d2;
      }
      return Math.sqrt(minD2);
    };

    const pointInTri = (px: number, py: number, ax: number, ay: number, bx: number, by: number, cx: number, cy: number): boolean => {
      const c1 = (bx - ax) * (py - ay) - (by - ay) * (px - ax);
      const c2 = (cx - bx) * (py - by) - (cy - by) * (px - bx);
      const c3 = (ax - cx) * (py - cy) - (ay - cy) * (px - cx);
      return c1 >= -1e-6 && c2 >= -1e-6 && c3 >= -1e-6;
    };

    const featherWidth = 22;

    for (let zi = 0; zi < zones.length; zi++) {
      const raw = zones[zi];
      if (!raw || raw.length < 3) continue;
      const pts: { x: number; y: number }[] = [];
      for (let i = 0; i < raw.length; i++) {
        const p = raw[i];
        const prev = pts[pts.length - 1];
        if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 0.05) {
          pts.push({ x: p.x, y: p.y });
        }
      }
      if (pts.length >= 2 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) <= 0.05) {
        pts.pop();
      }
      if (pts.length < 3) continue;

      let area2 = 0;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        area2 += pts[j].x * pts[i].y - pts[i].x * pts[j].y;
      }
      if (Math.abs(area2) < 1e-3) continue;
      if (area2 < 0) pts.reverse();

      // Ear clipping triangulation
      const indices: number[] = [];
      for (let i = 0; i < pts.length; i++) indices.push(i);
      let tris: Array<[number, number, number, number, number, number]> = [];
      let guard = pts.length * pts.length + 16;
      while (indices.length > 3 && guard-- > 0) {
        let clipped = false;
        const m = indices.length;
        for (let i = 0; i < m; i++) {
          const i0 = indices[(i - 1 + m) % m];
          const i1 = indices[i];
          const i2 = indices[(i + 1) % m];
          const a = pts[i0];
          const b = pts[i1];
          const c = pts[i2];
          const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
          if (cross <= 1e-5) continue;
          let containsOther = false;
          for (let j = 0; j < m; j++) {
            const idx = indices[j];
            if (idx === i0 || idx === i1 || idx === i2) continue;
            if (pointInTri(pts[idx].x, pts[idx].y, a.x, a.y, b.x, b.y, c.x, c.y)) {
              containsOther = true;
              break;
            }
          }
          if (containsOther) continue;
          tris.push([a.x, a.y, b.x, b.y, c.x, c.y]);
          indices.splice(i, 1);
          clipped = true;
          break;
        }
        if (!clipped) break;
      }
      if (indices.length === 3) {
        const a = pts[indices[0]];
        const b = pts[indices[1]];
        const c = pts[indices[2]];
        tris.push([a.x, a.y, b.x, b.y, c.x, c.y]);
      }

      // Midpoint subdivision for accurate terrain height sampling & smooth interior feathering
      for (let pass = 0; pass < 4 && tris.length < 4096; pass++) {
        let anySplit = false;
        const nextTris: Array<[number, number, number, number, number, number]> = [];
        for (let ti = 0; ti < tris.length; ti++) {
          const [ax, ay, bx, by, cx, cy] = tris[ti];
          const maxLen = Math.max(
            Math.hypot(bx - ax, by - ay),
            Math.hypot(cx - bx, cy - by),
            Math.hypot(ax - cx, ay - cy),
          );
          if (maxLen > 30 && nextTris.length + 4 <= 4096) {
            const mabx = (ax + bx) * 0.5;
            const maby = (ay + by) * 0.5;
            const mbcx = (bx + cx) * 0.5;
            const mbcy = (by + cy) * 0.5;
            const mcax = (cx + ax) * 0.5;
            const mcay = (cy + ay) * 0.5;
            nextTris.push([ax, ay, mabx, maby, mcax, mcay]);
            nextTris.push([mabx, maby, bx, by, mbcx, mbcy]);
            nextTris.push([mcax, mcay, mbcx, mbcy, cx, cy]);
            nextTris.push([mabx, maby, mbcx, mbcy, mcax, mcay]);
            anySplit = true;
          } else {
            nextTris.push(tris[ti]);
          }
        }
        tris = nextTris;
        if (!anySplit) break;
      }

      const pushVert = (wx: number, wy: number) => {
        const h = sampleHeightAt(landscape, wx, wy);
        const iso = worldToIso25D(wx, wy, h);
        const ed = distToPolyEdges(wx, wy, pts);
        const t = Math.max(0, Math.min(1, ed / featherWidth));
        const fade = t * t * (3 - 2 * t);
        verts.push(iso.x, iso.y, fade);
      };

      for (let ti = 0; ti < tris.length; ti++) {
        const [ax, ay, bx, by, cx, cy] = tris[ti];
        pushVert(ax, ay);
        pushVert(bx, by);
        pushVert(cx, cy);
      }
    }

    this.forestPolyVertexCount = (verts.length / 3) | 0;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.forestPolyVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    this.forestPolyVersion++;
    this.lastLightStateKey = '';
    this.lightCacheHash = 0;
  }

  private rebakeGi(landscape: ContinuousLandscape, light: { sunAzimuth: number; sunElevation: number }) {
    const gl = this.gl;
    const hs = landscape.heightSize;
    this.giBytes = computeTerrainGiMap(landscape, light);
    this.lastBakedAz = light.sunAzimuth;
    this.lastBakedEl = light.sunElevation;
    gl.bindTexture(gl.TEXTURE_2D, this.giTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, hs, hs, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.giBytes);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  public uploadLandscape(landscape: ContinuousLandscape) {
    this.currentLandscape = landscape;
    this.updateCanopyAO(landscape);
    this.buildForestZoneMesh(landscape);
    this.rebakeGi(landscape, { sunAzimuth: 307, sunElevation: 24 });
    const gl = this.gl;
    this.worldSize = landscape.worldSize;
    this.townCount = Math.min(4, landscape.townBounds.length);
    for (let i = 0; i < this.townCount; i++) {
      const tb = landscape.townBounds[i];
      this.townBounds[i * 4 + 0] = tb.minX;
      this.townBounds[i * 4 + 1] = tb.minY;
      this.townBounds[i * 4 + 2] = tb.maxX;
      this.townBounds[i * 4 + 3] = tb.maxY;
    }
    const hs = landscape.heightSize;
    this.heightSize = hs;
    const cells = hs - 1;
    const step = landscape.worldSize / cells;
    this.waterLevel = typeof landscape.deepWaterLevel === 'number' ? landscape.deepWaterLevel : -3;
    this.waterDepthMax = Math.max(1.5, (landscape.terrainGen?.lakeDepth ?? 10) + this.waterLevel);


    // Pre-bake riverbank step drops directly into R32F heightmap so TERRAIN_FS DDA skips all mask fetches!
    const effHeights = new Float32Array(hs * hs);
    const masks = landscape.terrainMasks;
    for (let i = 0; i < hs * hs; i++) {
      const mr = masks[i * 4] / 255;
      let drop = 0;
      if (mr > 0.36) {
        drop = 0.85;
      } else if (mr > 0.24) {
        const t = (mr - 0.24) / 0.32;
        drop = t * t * (3 - 2 * t) * 0.85;
      }
      effHeights[i] = landscape.heightmap[i] - drop;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.heightTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, hs, hs, 0, gl.RED, gl.FLOAT, effHeights);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    // Precompute RG16F hardware-bilinear bed texture:
    //   R = effHeight (replaces 4-tap manual smoothBedAt in TERRAIN_FS & WATER_FILL_FS)
    //   G = 9-tap disk-convolved lakeBedSmooth (replaces 36-tap lakeBedSmoothAt in TERRAIN_FS!)
    {
      const ws = Math.max(1, landscape.worldSize);
      const maxI = Math.max(0, hs - 2);
      const maxF = Math.max(1, hs - 1);
      const sampleEff = (wx: number, wy: number): number => {
        const u = Math.max(0, Math.min(1, wx / ws)) * maxF;
        const v = Math.max(0, Math.min(1, wy / ws)) * maxF;
        const x0 = Math.max(0, Math.min(maxI, Math.floor(u)));
        const y0 = Math.max(0, Math.min(maxI, Math.floor(v)));
        const fx = u - x0;
        const fy = v - y0;
        const row0 = y0 * hs + x0;
        const row1 = (y0 + 1) * hs + x0;
        const h00 = effHeights[row0];
        const h10 = effHeights[row0 + 1];
        const h01 = effHeights[row1];
        const h11 = effHeights[row1 + 1];
        return (h00 + (h10 - h00) * fx) * (1 - fy) + (h01 + (h11 - h01) * fx) * fy;
      };
      const c = 0.70710678;
      const ringR = (ws / Math.max(1, hs)) * 5.0;
      const rx = [ringR, ringR * c, 0, -ringR * c, -ringR, -ringR * c, 0, ringR * c];
      const ry = [0, ringR * c, ringR, ringR * c, 0, -ringR * c, -ringR, -ringR * c];
      const smoothBedData = new Float32Array(hs * hs * 2);
      for (let y = 0; y < hs; y++) {
        const wy = y * step;
        for (let x = 0; x < hs; x++) {
          const wx = x * step;
          const idx = y * hs + x;
          let acc = 0;
          for (let d = 0; d < 8; d++) {
            acc += sampleEff(wx + rx[d], wy + ry[d]);
          }
          const hC = effHeights[idx];
          smoothBedData[idx * 2] = hC;
          smoothBedData[idx * 2 + 1] = (hC * 2 + acc) * 0.1;
        }
      }
      this.bedUvScaleX = (hs - 1) / Math.max(1, hs);
      this.bedUvScaleY = this.bedUvScaleX;
      this.bedUvBiasX = 0.5 / Math.max(1, hs);
      this.bedUvBiasY = this.bedUvBiasX;
      gl.bindTexture(gl.TEXTURE_2D, this.smoothBedTex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, hs, hs, 0, gl.RG, gl.FLOAT, smoothBedData);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    this.lastCloudTime = -999;

    // Upload smooth terrain mask texture
    gl.bindTexture(gl.TEXTURE_2D, this.maskTex);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      hs,
      hs,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      landscape.terrainMasks,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    // Compute vertex normals from heightmap
    const normals = new Float32Array(hs * hs * 3);
    for (let y = 0; y < hs; y++) {
      for (let x = 0; x < hs; x++) {
        const hL = landscape.heightmap[y * hs + Math.max(0, x - 1)];
        const hR = landscape.heightmap[y * hs + Math.min(hs - 1, x + 1)];
        const hD = landscape.heightmap[Math.max(0, y - 1) * hs + x];
        const hU = landscape.heightmap[Math.min(hs - 1, y + 1) * hs + x];
        const nx = (hL - hR) / (2 * step);
        const ny = (hD - hU) / (2 * step);
        const nz = 1.0;
        const len = Math.hypot(nx, ny, nz);
        const i = (y * hs + x) * 3;
        normals[i] = nx / len;
        normals[i + 1] = ny / len;
        normals[i + 2] = nz / len;
      }
    }

    // Build indexed unique-vertex terrain mesh (6x fewer vertices than unindexed!)
    // partitioned into 8x8 spatial chunks with exact iso-screen AABBs for frustum culling.
    const verts = new Float32Array(hs * hs * 6);
    let ptr = 0;
    for (let iy = 0; iy < hs; iy++) {
      const wy = iy * step;
      for (let ix = 0; ix < hs; ix++) {
        const idx = iy * hs + ix;
        verts[ptr++] = ix * step;
        verts[ptr++] = wy;
        verts[ptr++] = landscape.heightmap[idx];
        verts[ptr++] = normals[idx * 3];
        verts[ptr++] = normals[idx * 3 + 1];
        verts[ptr++] = normals[idx * 3 + 2];
      }
    }

    const indices = new Uint32Array(cells * cells * 6);
    const chunkDiv = 8;
    const chunks: typeof this.terrainChunks = [];
    let iPtr = 0;
    for (let cy = 0; cy < chunkDiv; cy++) {
      const y0 = Math.floor((cy * cells) / chunkDiv);
      const y1 = Math.floor(((cy + 1) * cells) / chunkDiv);
      if (y1 <= y0) continue;
      for (let cx = 0; cx < chunkDiv; cx++) {
        const x0 = Math.floor((cx * cells) / chunkDiv);
        const x1 = Math.floor(((cx + 1) * cells) / chunkDiv);
        if (x1 <= x0) continue;
        const startIdx = iPtr;
        let minIsoX = Infinity;
        let maxIsoX = -Infinity;
        let minIsoY = Infinity;
        let maxIsoY = -Infinity;
        for (let y = y0; y <= y1; y++) {
          const wy = y * step;
          for (let x = x0; x <= x1; x++) {
            const wx = x * step;
            const h = landscape.heightmap[y * hs + x];
            const isoX = (wx - wy) * 1.12;
            const isoY = (wx + wy) * 0.56 - h * 1.25;
            if (isoX < minIsoX) minIsoX = isoX;
            if (isoX > maxIsoX) maxIsoX = isoX;
            if (isoY < minIsoY) minIsoY = isoY;
            if (isoY > maxIsoY) maxIsoY = isoY;
          }
        }
        for (let y = y0; y < y1; y++) {
          const row0 = y * hs;
          const row1 = (y + 1) * hs;
          for (let x = x0; x < x1; x++) {
            const v00 = row0 + x;
            const v10 = v00 + 1;
            const v01 = row1 + x;
            const v11 = v01 + 1;
            indices[iPtr++] = v00;
            indices[iPtr++] = v10;
            indices[iPtr++] = v01;
            indices[iPtr++] = v01;
            indices[iPtr++] = v10;
            indices[iPtr++] = v11;
          }
        }
        chunks.push({
          byteOffset: startIdx * 4,
          count: iPtr - startIdx,
          minIsoX,
          maxIsoX,
          minIsoY,
          maxIsoY,
        });
      }
    }
    this.terrainChunks = chunks;
    this.terrainVertexCount = iPtr;

    gl.bindVertexArray(this.terrainVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.terrainVbo);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.terrainIbo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.DYNAMIC_DRAW);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);

    // --- Water fill polygon (forge3D style) ---
    // 1) Tandai sel tenggelam dari heightmap (CPU, sekali per upload).
    // 2) Trace tepi kontur (border antara sel air & darat) -> loop staircase.
    // 3) Chaikin 2 iterasi -> poligon mulus tanpa undakan.
    // 4) Ear clipping -> triangle, dirender sebagai quad transparan pasca terrain.
    interface PP { x: number; y: number }
    const wl = this.waterLevel;
    const sub = (idx: number) => landscape.heightmap[idx] < wl;
    // 1) Field sub (1=air, 0=darat) di-blur (2 pass box 3x3) supaya kontur
    //    tidak berundak per sel.
    const field = new Float32Array(hs * hs);
    const tmpF = new Float32Array(hs * hs);
    for (let i = 0; i < hs * hs; i++) field[i] = sub(i) ? 1 : 0;
    for (let pass = 0; pass < 2; pass++) {
      const src = pass === 0 ? field : tmpF;
      const dst = pass === 0 ? tmpF : field;
      for (let y = 0; y < hs; y++) {
        for (let x = 0; x < hs; x++) {
          let sum = 0, cnt = 0;
          for (let dy = -1; dy <= 1; dy++) {
            const yy = y + dy;
            if (yy < 0 || yy >= hs) continue;
            for (let dx = -1; dx <= 1; dx++) {
              const xx = x + dx;
              if (xx < 0 || xx >= hs) continue;
              sum += src[yy * hs + xx]; cnt++;
            }
          }
          dst[y * hs + x] = sum / cnt;
        }
      }
    }
    // 2) Marching squares dengan INTERPOLASI: titik kontur diletakkan di sepanjang
    //    edge cell di mana field melintasi 0.5 — hasil segmen diagonal mulus.
    //    Grid di-padding 1 sel darat (nilai 0) di semua sisi supaya air yang
    //    menyentuh tepi peta (mode pulau) tetap membentuk loop tertutup.
    const pSize = hs + 2;
    const pField = new Float32Array(pSize * pSize);
    for (let y = 0; y < hs; y++) {
      pField.set(field.subarray(y * hs, (y + 1) * hs), (y + 1) * pSize + 1);
    }
    const pts = new Map<string, PP>();
    const edgeKey = (kind: 'h' | 'v', x: number, y: number) => `${kind}${x}_${y}`;
    const edgePoint = (kind: 'h' | 'v', x: number, y: number): PP => {
      const k = edgeKey(kind, x, y);
      let p = pts.get(k);
      if (!p) {
        const a = pField[y * pSize + x];
        const b = kind === 'h' ? pField[y * pSize + x + 1] : pField[(y + 1) * pSize + x];
        const t = Math.max(0, Math.min(1, (0.5 - a) / (b - a || 1e-6)));
        p = kind === 'h'
          ? { x: (x - 1 + t) * step, y: (y - 1) * step }
          : { x: (x - 1) * step, y: (y - 1 + t) * step };
        pts.set(k, p);
      }
      return p;
    };
    const segList: Array<{ a: string; b: string; used: boolean }> = [];
    const addSeg = (ka: string, kb: string) => {
      if (ka === kb) return;
      segList.push({ a: ka, b: kb, used: false });
    };
    for (let y = 0; y < pSize - 1; y++) {
      for (let x = 0; x < pSize - 1; x++) {
        const tl = pField[y * pSize + x];
        const tr = pField[y * pSize + x + 1];
        const bl = pField[(y + 1) * pSize + x];
        const br = pField[(y + 1) * pSize + x + 1];
        let code = 0;
        if (tl >= 0.5) code |= 1;
        if (tr >= 0.5) code |= 2;
        if (br >= 0.5) code |= 4;
        if (bl >= 0.5) code |= 8;
        if (code === 0 || code === 15) continue;
        const eT = edgePoint('h', x, y);
        const kB = edgeKey('h', x, y);
        const eB = edgePoint('h', x, y + 1);
        const kB2 = edgeKey('h', x, y + 1);
        const eL = edgePoint('v', x, y);
        const kL = edgeKey('v', x, y);
        const eR = edgePoint('v', x + 1, y);
        const kR = edgeKey('v', x + 1, y);
        switch (code) {
          case 1: case 14: addSeg(kL, kB); break;
          case 2: case 13: addSeg(kB, kR); break;
          case 3: case 12: addSeg(kL, kR); break;
          case 4: case 11: addSeg(kB2, kR); break;
          case 6: case 9: addSeg(kB, kB2); break;
          case 7: case 8: addSeg(kL, kB2); break;
          case 5: addSeg(kL, kB); addSeg(kB2, kR); break;  // saddle (default)
          case 10: addSeg(kB, kR); addSeg(kL, kB2); break; // saddle (default)
          default: break;
        }
        void eT;
      }
    }
    // 3) Rangkai segmen jadi loop tertutup.
    const loops: PP[][] = [];
    const polyT0 = (typeof performance !== 'undefined') ? performance.now() : 0;
    for (const e of segList) {
      if (e.used) continue;
      e.used = true;
      const loop: PP[] = [pts.get(e.a)!, pts.get(e.b)!];
      let cur = e.b;
      for (let guard = 0; guard < segList.length + 4; guard++) {
        const nxt = segList.find((o) => !o.used && (o.a === cur || o.b === cur));
        if (!nxt) break;
        nxt.used = true;
        cur = nxt.a === cur ? nxt.b : nxt.a;
        const p = pts.get(cur)!;
        if (Math.hypot(p.x - loop[0].x, p.y - loop[0].y) < 0.01) break;
        loop.push(p);
      }
      if (loop.length >= 3) loops.push(loop);
    }
    // 4) Chaikin 3 iterasi untuk finishing halus.
    const chaikin = (poly: PP[], iters: number): PP[] => {
      let p = poly;
      for (let it = 0; it < iters; it++) {
        const q: PP[] = [];
        const n = p.length;
        for (let i = 0; i < n; i++) {
          const A = p[i], B = p[(i + 1) % n];
          q.push({ x: A.x * 0.75 + B.x * 0.25, y: A.y * 0.75 + B.y * 0.25 });
          q.push({ x: A.x * 0.25 + B.x * 0.75, y: A.y * 0.25 + B.y * 0.75 });
        }
        p = q;
      }
      return p;
    };
    const pointInTri = (P: PP, A: PP, B: PP, C: PP): boolean => {
      const d = (B.x - A.x) * (C.y - A.y) - (C.x - A.x) * (B.y - A.y);
      const dd = d === 0 ? 1e-9 : d;
      // Barycentric (v = bobot C, w = bobot B). Dulu tandanya terbalik sehingga
      // menguji segitiga cermin: ear yang valid diblokir, ear yang salah lolos ->
      // sisa poligon macet dan danau besar bolong hitam.
      const v = ((P.x - A.x) * (C.y - A.y) - (P.y - A.y) * (C.x - A.x)) / dd;
      const w = ((B.x - A.x) * (P.y - A.y) - (B.y - A.y) * (P.x - A.x)) / dd;
      return v >= -1e-4 && w >= -1e-4 && v + w <= 1.0001;
    };
    const triangulate = (poly: PP[]): number[] => {
      let area = 0;
      for (let i = 0; i < poly.length; i++) {
        const A = poly[i], B = poly[(i + 1) % poly.length];
        area += A.x * B.y - B.x * A.y;
      }
      const idxs = poly.map((_, i) => i);
      if (area < 0) idxs.reverse();
      const tris: number[] = [];
      let guard = 0;
      while (idxs.length > 3 && guard++ < 5000) {
        let clipped = false;
        const n = idxs.length;
        for (let i = 0; i < n; i++) {
          const i0 = idxs[(i + n - 1) % n], i1 = idxs[i], i2 = idxs[(i + 1) % n];
          const A = poly[i0], B = poly[i1], C = poly[i2];
          if ((B.x - A.x) * (C.y - A.y) - (C.x - A.x) * (B.y - A.y) <= 0) continue;
          let contains = false;
          for (const j of idxs) {
            if (j === i0 || j === i1 || j === i2) continue;
            if (pointInTri(poly[j], A, B, C)) { contains = true; break; }
          }
          if (contains) continue;
          tris.push(i0, i1, i2);
          idxs.splice(i, 1);
          clipped = true;
          break;
        }
        if (clipped) continue;
        // Fallback: sisa poligon sliver (titik hampir segaris). Buang verteks
        // dengan |cross| terkecil supaya semua area tetap tertutup (tanpa lubang).
        let bi = 0;
        let best = Infinity;
        for (let i = 0; i < n; i++) {
          const i0 = idxs[(i + n - 1) % n], i1 = idxs[i], i2 = idxs[(i + 1) % n];
          const A = poly[i0], B = poly[i1], C = poly[i2];
          const cr = (B.x - A.x) * (C.y - A.y) - (C.x - A.x) * (B.y - A.y);
          if (cr > 0) { best = 0; bi = i; break; }
          if (Math.abs(cr) < best) { best = Math.abs(cr); bi = i; }
        }
        tris.push(idxs[(bi + n - 1) % n], idxs[bi], idxs[(bi + 1) % n]);
        idxs.splice(bi, 1);
      }
      if (idxs.length === 3) tris.push(idxs[0], idxs[1], idxs[2]);
      return tris;
    };
    const fillVerts: number[] = [];
    let fillTriTotal = 0;
    for (const loop0 of loops) {
      let loop = chaikin(loop0, 2);
      // Decimation: ear clipping O(n^2..3) — batasi titik hasil Chaikin (yang
      // menggandakan jumlah) supaya triangulasi tidak membekukan halaman.
      if (loop.length > 150) {
        const stepN = Math.ceil(loop.length / 150);
        const slim: PP[] = [];
        for (let i = 0; i < loop.length; i += stepN) slim.push(loop[i]);
        loop = slim;
      }
      // Ekspansi kecil keluar (dari centroid) supaya tepi poligon tidak tertelan
      // baris terrain pertama di bibir pantai.
      let cx = 0, cy = 0;
      for (const p of loop) { cx += p.x; cy += p.y; }
      cx /= loop.length; cy /= loop.length;
      loop = loop.map((p) => {
        const dx = p.x - cx, dy = p.y - cy;
        const len = Math.hypot(dx, dy) || 1;
        return { x: p.x + (dx / len) * 5.0, y: p.y + (dy / len) * 5.0 };
      });
      const tris = triangulate(loop);
      for (const ti of tris) {
        fillVerts.push(loop[ti].x, loop[ti].y);
        fillTriTotal++;
      }
    }
    if (!this.waterFillVao) {
      this.waterFillVao = gl.createVertexArray()!;
      this.waterFillVbo = gl.createBuffer()!;
      gl.bindVertexArray(this.waterFillVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.waterFillVbo);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
      gl.bindVertexArray(null);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.waterFillVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(fillVerts), gl.DYNAMIC_DRAW);
    // fillTriTotal = jumlah VERTEX (bukan triangle — tris adalah daftar indeks,
    // tiap indeks = 1 vertex). Dulu dikali 3 -> draw call minta 3x data buffer
    // -> GL_INVALID_OPERATION "Vertex buffer is not big enough".
    this.waterFillVertexCount = fillTriTotal;
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    // Upload field air sebagai tekstur R8 utk FS polygon (foam tepi + gradasi).
    if (!this.waterFieldTex) this.waterFieldTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.waterFieldTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const fieldBytes = new Uint8Array(hs * hs);
    for (let i = 0; i < hs * hs; i++) fieldBytes[i] = Math.round(Math.max(0, Math.min(1, field[i])) * 255);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, hs, hs, 0, gl.RED, gl.UNSIGNED_BYTE, fieldBytes);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindTexture(gl.TEXTURE_2D, null);
    console.log(`[water-fill] selesai: segmen=${segList.length}, loops=${loops.length}, vertex=${fillTriTotal}, triangle=${fillTriTotal / 3}, waktu=${((typeof performance !== 'undefined' ? performance.now() : 0) - polyT0).toFixed(1)}ms`);

    // ---- Dinding samping diorama (tepi +X dan +Y yang menghadap kamera) ----
    // Menutup laut dari muka air turun ke dasar, lalu lempeng tanah/batu turun ke alas.
    const wlSurface = this.waterLevel + 0.15;
    let minBedH = Infinity;
    for (let i = 0; i < hs * hs; i++) if (landscape.heightmap[i] < minBedH) minBedH = landscape.heightmap[i];
    this.minTerrainZ = minBedH;
    const slabThick = Math.max(28, Math.min(80, landscape.worldSize * 0.075));
    const ws = landscape.worldSize;
    const baseZ = Math.min(minBedH, this.waterLevel - 6) - slabThick;
    this.skirtBaseZ = baseZ;
    const skirtVerts: number[] = [];
    const pushSkirtEdge = (edge: number) => {
      const pts: { wx: number; wy: number; bed: number; topZ: number }[] = [];
      for (let i = 0; i < hs; i++) {
        let wx: number, wy: number, bed: number;
        if (edge === 0) {
          wx = ws;
          wy = i * step;
          bed = landscape.heightmap[i * hs + (hs - 1)];
        } else {
          wx = i * step;
          wy = ws;
          bed = landscape.heightmap[(hs - 1) * hs + i];
        }
        pts.push({ wx, wy, bed, topZ: Math.max(bed, wlSurface) });
      }
      const put = (p: { wx: number; wy: number; bed: number }, z: number) => {
        skirtVerts.push(p.wx, p.wy, z, p.bed, edge);
      };
      for (let i = 0; i < hs - 1; i++) {
        const a = pts[i],
          b = pts[i + 1];
        put(a, a.topZ);
        put(b, b.topZ);
        put(b, baseZ);
        put(a, a.topZ);
        put(b, baseZ);
        put(a, baseZ);
      }
    };
    pushSkirtEdge(0);
    pushSkirtEdge(1);
    if (!this.skirtVao) {
      this.skirtVao = gl.createVertexArray()!;
      this.skirtVbo = gl.createBuffer()!;
      gl.bindVertexArray(this.skirtVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.skirtVbo);
      const st = 5 * 4;
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, st, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 1, gl.FLOAT, false, st, 8);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 1, gl.FLOAT, false, st, 12);
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 1, gl.FLOAT, false, st, 16);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skirtVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(skirtVerts), gl.DYNAMIC_DRAW);
    this.skirtVertexCount = skirtVerts.length / 5;
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);

    // ---- Air terjun di sungai yang menurun (port terrainv3.html) ----
    // Geometri dihitung fungsi murni buildWaterfallVerts (di atas); di sini
    // tinggal upload ke VBO. Logika sama persis dengan terrainv3.
    const wfVerts = buildWaterfallVerts(landscape, this.waterLevel);
    if (!this.waterfallVao) {
      this.waterfallVao = gl.createVertexArray()!;
      this.waterfallVbo = gl.createBuffer()!;
      gl.bindVertexArray(this.waterfallVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.waterfallVbo);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 24, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 24, 8);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 24, 12);
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 24, 20);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.waterfallVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(wfVerts), gl.DYNAMIC_DRAW);
    this.waterfallVertexCount = wfVerts.length / 6;
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  /** Debug: nyalakan/matikan wireframe triangle terrain. Persist di localStorage. */
  /** Debug lighting murni (grayscale). Toggle session-only. */
  private lightDebug = false;

  public toggleLightDebug(on?: boolean): boolean {
    this.lightDebug = on ?? !this.lightDebug;
    return this.lightDebug;
  }

  private heightDebug = 0;

  public toggleHeightDebug(on?: number | boolean): number {
    this.heightDebug = on === undefined
      ? (this.heightDebug === 0 ? 1 : this.heightDebug === 1 ? 2 : 0)
      : (on ? 1 : 0);
    return this.heightDebug;
  }

  /** Debug: sembunyikan poligon air (untuk memeriksa render di bawahnya). */
  private waterPolygonVisible = true;

  public toggleWaterPolygon(on?: boolean): boolean {
    this.waterPolygonVisible = on ?? !this.waterPolygonVisible;
    return this.waterPolygonVisible;
  }

  /** Debug: matikan shader air di terrain (sungai & sisa mask) — murni terrain. */
  private terrainWaterPaint = true;

  public toggleTerrainWaterPaint(on?: boolean): boolean {
    this.terrainWaterPaint = on ?? !this.terrainWaterPaint;
    return this.terrainWaterPaint;
  }

  public toggleWireframe(on?: boolean): boolean {
    this.wireframe = on ?? !this.wireframe;
    try {
      window.localStorage.setItem('battle2_wireframe', this.wireframe ? '1' : '0');
    } catch { /* ignore */ }
    return this.wireframe;
  }

  public setBilinearFiltering(enabled: boolean) {
    const gl = this.gl;
    this.bilinearFiltering = enabled;
    const minF = enabled ? gl.LINEAR_MIPMAP_NEAREST : gl.NEAREST;
    const magF = enabled ? gl.LINEAR : gl.NEAREST;
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, minF);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, magF);
    if (this.shadowAtlasTex) {
      gl.bindTexture(gl.TEXTURE_2D, this.shadowAtlasTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, minF);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, magF);
    }
    for (let i = 0; i < this.extraAtlases.length; i++) {
      gl.bindTexture(gl.TEXTURE_2D, this.extraAtlases[i].atlasTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, minF);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, magF);
      if (this.extraAtlases[i].shadowAtlasTex) {
        gl.bindTexture(gl.TEXTURE_2D, this.extraAtlases[i].shadowAtlasTex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, minF);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, magF);
      }
    }
    // Blit terrain low-res juga ikut filter ini: Pixelated = NEAREST (blok tegas).
    gl.bindTexture(gl.TEXTURE_2D, this.terrainColorTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, enabled ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, magF);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  public renderFrame(params: {
    viewportW: number;
    viewportH: number;
    camX: number;
    camY: number;
    zoom?: number;
    timeSec: number;
    weather: WeatherType;
    timeOfDay: TimeOfDay;
    marsTheme?: boolean;
    terrainPalette?: ThemeTerrainPalette;
    /** Optional per-town guest theme terrain palettes aligned with landscape.townBounds[0..3]. */
    townPalettes?: Array<ThemeTerrainPalette | undefined>;
    /** Blend radius in world units outside each guest fortress wall (default 240). */
    terrainBlendRadius?: number;
    terrainDetail?: boolean;
    /** Garis rumput berdiri di area hijau (bawah gelap, atas terang). Default ON. */
    grassShader?: boolean;
    voxelTerrain?: boolean;
    /** Render terrain (shader paling berat) ke FBO setengah resolusi lalu di-upscale; sprite tetap tajam. */
    terrainLowRes?: boolean;
    whiteStudio?: boolean;
    /** Warm gray-brown studio floor (Balance Lab) — whiteStudio must also be on. */
    studioBrownGray?: boolean;
    bakeSettings?: Partial<VoxelBakeSettings>;
    /** AAA terrain GI/ACES upgrades (default ON, matches terrainv3 defaults). */
    aaaEnabled?: boolean;
    aaaSettings?: Partial<TerrainAaaSettings>;
    /** Global brightness 0..100 (default 50 = neutral exposure 1.0). */
    brightness?: number;
    projectileBlend?: ProjectileBlendMode;
    zEffects?: ZBufferEffects;
    torchesWorld: { x: number; y: number }[];
    shadows?: SpriteDrawItem[];
    sprites: SpriteDrawItem[];
    groundRects?: { x: number; y: number; w: number; h: number; r: number; g: number; b: number; a: number; isProj?: boolean; blendMode?: ProjectileBlendMode; circle?: boolean; softPlume?: boolean }[];
    rects: { x: number; y: number; w: number; h: number; r: number; g: number; b: number; a: number; isProj?: boolean; blendMode?: ProjectileBlendMode; circle?: boolean; softPlume?: boolean }[];
    lines?: LineDrawItem[];
    projLines?: LineDrawItem[];
  }) {
    const gl = this.gl;
    const {
      viewportW,
      viewportH,
      camX,
      camY,
      zoom = 1,
      timeSec,
      weather,
      timeOfDay,
      marsTheme = false,
      terrainPalette,
      townPalettes,
      terrainBlendRadius = 240,
      terrainDetail = true,
      grassShader = true,
      voxelTerrain = true,
      terrainLowRes = false,
      whiteStudio = false,
      studioBrownGray = false,
      bakeSettings,
      aaaEnabled = true,
      aaaSettings,
      brightness = 50,
      projectileBlend = 'additive',
      zEffects = DEFAULT_ZBUFFER_EFFECTS,
      torchesWorld,
      shadows = [],
      sprites,
      groundRects = [],
      rects,
      lines = [],
      projLines = [],
    } = params;

    if (viewportW <= 0 || viewportH <= 0) return;

    // Depth sprite + terrain depth passes ONLY needed when an effect actually reads sceneDepthTex.
    // Default DoF uses isometric tilt-shift Y directly; SSR only needs the lightweight alpha-tag pass.
    const zNeedsDepth = Boolean(
      zEffects.xraySilhouette ||
      zEffects.softParticles ||
      zEffects.ssao ||
      zEffects.depthHaze ||
      zEffects.debugZBuffer,
    );
    const zNeedsSsrTag = Boolean(zEffects.enabled && zEffects.ssr);
    const useZBuf = zEffects.enabled && zNeedsDepth;
    const usePost = zEffects.enabled && (zNeedsDepth || zEffects.depthOfField || zEffects.ssr || zEffects.dynamicGlow);
    const depthMax = this.worldSize * 1.15 + 160.0;

    // Day/Night & Weather lighting constants (computed before Light Buffer pass)
    const rainFactor = weather === 'rain' ? 1.0 : 0.0;
    const snowFactor = weather === 'snow' ? 1.0 : 0.0;
    const fogFactor = weather === 'fog' ? 1.0 : weather === 'rain' ? 0.22 : 0.0;
    const galeFactor = weather === 'gale' ? 1.0 : 0.0;

    let shadowStrength = 1.0;
    if (timeOfDay === 'dawn' || timeOfDay === 'dusk') shadowStrength *= 0.78;
    else if (timeOfDay === 'night') shadowStrength *= 0.35;
    if (weather === 'fog') shadowStrength *= 0.50;
    else if (weather === 'rain') shadowStrength *= 0.65;
    const shadowColor = whiteStudio
      ? (studioBrownGray ? SHADOW_COL_BROWN : SHADOW_COL_STUDIO)
      : timeOfDay === 'night'
        ? SHADOW_COL_NIGHT
        : SHADOW_COL_DAY;

    const INSTANCE_FLOATS = 19;
    const INSTANCE_BYTES = INSTANCE_FLOATS * 4;
    const bindSpriteInstanceOffset = (firstInstance: number) => {
      const off = firstInstance * INSTANCE_BYTES;
      gl.vertexAttribPointer(1, 4, gl.FLOAT, false, INSTANCE_BYTES, off + 0);
      gl.vertexAttribPointer(2, 4, gl.FLOAT, false, INSTANCE_BYTES, off + 16);
      gl.vertexAttribPointer(3, 4, gl.FLOAT, false, INSTANCE_BYTES, off + 32);
      gl.vertexAttribPointer(4, 1, gl.FLOAT, false, INSTANCE_BYTES, off + 48);
      gl.vertexAttribPointer(5, 1, gl.FLOAT, false, INSTANCE_BYTES, off + 52);
      gl.vertexAttribPointer(6, 1, gl.FLOAT, false, INSTANCE_BYTES, off + 56);
      gl.vertexAttribPointer(7, 3, gl.FLOAT, false, INSTANCE_BYTES, off + 60);
      gl.vertexAttribPointer(8, 1, gl.FLOAT, false, INSTANCE_BYTES, off + 72);
    };

    const packSortedSprites = (
      list: SpriteDrawItem[],
      maxSlot: number,
      targetBuf: WebGLBuffer,
    ): number => {
      let total = 0;
      let gOut = 0;
      const cullPad = 8;
      const n = Math.min(MAX_INSTANCES, list.length);
      let curSlot = -1;
      let runFirst = 0;
      let runHasXray = false;

      const flushRun = () => {
        const count = total - runFirst;
        if (count <= 0) return;
        const atlasTex =
          curSlot > 0 && curSlot <= this.extraAtlases.length
            ? this.extraAtlases[curSlot - 1].atlasTex
            : this.atlasTex;
        let entry = this.uploadedGroupPool[gOut];
        if (!entry) {
          entry = { slotIdx: curSlot, first: runFirst, count, hasXray: runHasXray, atlasTex };
          this.uploadedGroupPool[gOut] = entry;
        } else {
          entry.slotIdx = curSlot;
          entry.first = runFirst;
          entry.count = count;
          entry.hasXray = runHasXray;
          entry.atlasTex = atlasTex;
        }
        gOut++;
      };

      for (let i = 0; i < n; i++) {
        const s = list[i];
        const sx = (s.x - camX) * zoom;
        const sy = (s.y - camY) * zoom;
        const sw = Math.max(0.5, s.w * zoom);
        const sh = Math.max(0.5, s.h * zoom);
        const rotPad = s.rot ? Math.max(sw, sh) : 0;
        if (sx - rotPad > viewportW + cullPad || sy - rotPad > viewportH + cullPad || sx + sw + rotPad < -cullPad || sy + sh + rotPad < -cullPad) continue;

        const slotIdx = maxSlot === 0 ? 0 : Math.min(maxSlot, Math.max(0, s.atlasIndex ?? 0));
        if (slotIdx !== curSlot) {
          flushRun();
          curSlot = slotIdx;
          runFirst = total;
          runHasXray = false;
        }
        if (s.xray) runHasXray = true;

        const base = total * INSTANCE_FLOATS;
        this.spriteData[base + 0] = sx;
        this.spriteData[base + 1] = sy;
        this.spriteData[base + 2] = sw;
        this.spriteData[base + 3] = sh;
        this.spriteData[base + 4] = s.u0;
        this.spriteData[base + 5] = s.v0;
        this.spriteData[base + 6] = s.u1;
        this.spriteData[base + 7] = s.v1;
        this.spriteData[base + 8] = s.tintR;
        this.spriteData[base + 9] = s.tintG;
        this.spriteData[base + 10] = s.tintB;
        this.spriteData[base + 11] = s.tintA;
        this.spriteData[base + 12] = s.emissive;
        this.spriteData[base + 13] = s.depth ?? s.sortY;
        this.spriteData[base + 14] = s.forestBottomAlpha !== undefined
          ? -2.0 - Math.max(0, Math.min(0.5, s.forestBottomAlpha))
          : s.floor ? -1.0 : s.xray ? 1.0 : 0.0;
        this.spriteData[base + 15] = s.receiveShadowLight ? (s.shadowLightR ?? 1) : 1;
        this.spriteData[base + 16] = s.receiveShadowLight ? (s.shadowLightG ?? 1) : 1;
        this.spriteData[base + 17] = s.receiveShadowLight ? (s.shadowLightB ?? 1) : 1;
        this.spriteData[base + 18] = s.rot ?? 0;
        total++;
      }
      flushRun();
      this.uploadedGroupPool.length = gOut;
      if (total > 0) {
        // Single orphaned upload per frame: NEVER overwrites an in-flight GPU buffer!
        gl.bindBuffer(gl.ARRAY_BUFFER, targetBuf);
        gl.bufferData(gl.ARRAY_BUFFER, this.spriteData.subarray(0, total * INSTANCE_FLOATS), gl.STREAM_DRAW);
      }
      return total;
    };

    const packAndDrawShadows = (groups: Array<{ slotIdx: number; list: SpriteDrawItem[] }>, unitCasters: boolean) => {
      let total = 0;
      const cullPad = 8;
      let startIdx = 0;
      const batchFirsts: number[] = [];
      const batchCounts: number[] = [];
      const batchSlots: number[] = [];
      for (let gi = 0; gi < groups.length; gi++) {
        const g = groups[gi];
        const list = g.list;
        startIdx = total;
        const n = Math.min(MAX_INSTANCES - total, list.length);
        for (let i = 0; i < n; i++) {
          const s = list[i];
          if (Boolean(s.unitCasterShadow) !== unitCasters) continue;
          const sx = (s.x - camX) * zoom;
          const sy = (s.y - camY) * zoom;
          const sw = Math.max(0.5, s.w * zoom);
          const sh = Math.max(0.5, s.h * zoom);
          if (sx > viewportW + cullPad || sy > viewportH + cullPad || sx + sw < -cullPad || sy + sh < -cullPad) continue;
          const base = total * INSTANCE_FLOATS;
          this.spriteData[base + 0] = sx;
          this.spriteData[base + 1] = sy;
          this.spriteData[base + 2] = sw;
          this.spriteData[base + 3] = sh;
          this.spriteData[base + 4] = s.u0;
          this.spriteData[base + 5] = s.v0;
          this.spriteData[base + 6] = s.u1;
          this.spriteData[base + 7] = s.v1;
          this.spriteData[base + 8] = 1;
          this.spriteData[base + 9] = 1;
          this.spriteData[base + 10] = 1;
          this.spriteData[base + 11] = s.tintA;
          this.spriteData[base + 12] = 0;
          this.spriteData[base + 13] = s.depth ?? s.sortY;
          this.spriteData[base + 14] = s.forestBottomAlpha !== undefined
          ? -2.0 - Math.max(0, Math.min(0.5, s.forestBottomAlpha))
          : s.floor ? -1.0 : s.xray ? 1.0 : 0.0;
          this.spriteData[base + 15] = 1;
          this.spriteData[base + 16] = 1;
          this.spriteData[base + 17] = 1;
          this.spriteData[base + 18] = 0;
          total++;
        }
        if (total > startIdx) {
          batchFirsts.push(startIdx);
          batchCounts.push(total - startIdx);
          batchSlots.push(g.slotIdx);
        }
      }
      if (total <= 0) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.shadowInstanceBuf);
      gl.bufferData(gl.ARRAY_BUFFER, this.spriteData.subarray(0, total * INSTANCE_FLOATS), gl.STREAM_DRAW);
      for (let bi = 0; bi < batchSlots.length; bi++) {
        const slotIdx = batchSlots[bi];
        let atlasTex = this.atlasTex;
        let shadowTex: WebGLTexture | null = this.shadowAtlasTex;
        let shadowV2 = this.hasHeightEncodedShadows;
        if (slotIdx > 0 && slotIdx <= this.extraAtlases.length) {
          const extra = this.extraAtlases[slotIdx - 1];
          atlasTex = extra.atlasTex;
          shadowTex = extra.shadowAtlasTex ?? null;
          shadowV2 = extra.hasHeightEncodedShadows;
        }
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, shadowTex ?? atlasTex);
        gl.uniform1f(this.uLoc(this.shadowProg, 'uShadowDataV2'), shadowV2 ? 1.0 : 0.0);
        gl.uniform1f(this.uLoc(this.shadowProg, 'uShadowAtlasR8'), shadowTex ? 1.0 : 0.0);
        bindSpriteInstanceOffset(batchFirsts[bi]);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, batchCounts[bi]);
      }
      if (batchSlots.length > 1) bindSpriteInstanceOffset(0);
    };

    // Sort main sprites once up front (O(N) zero-GC radix sort)
    this.radixSortSprites(sprites);

    // Phase 0: Pre-render ground shadows into FULL-RES Light Buffer (lightTex) using gl.MIN
    // Full-res preserves 1:1 ppvShadow=1 atlas sharpness; quarter-res lightSampleFbo is used only for unit readback.
    const lightW = Math.max(1, viewportW);
    const lightH = Math.max(1, viewportH);
    const sampleW = Math.max(1, viewportW >> 2);
    const sampleH = Math.max(1, viewportH >> 2);
    const hasSepShadows = shadows.length > 0;
    const shadowSrcList = hasSepShadows ? shadows : sprites;
    const maxAtlasSlot = this.extraAtlases.length;

    // Reusable per-atlas buckets: avoids per-frame filter() and group wrapper allocations.
    const collectAtlasGroups = (list: SpriteDrawItem[], maxSlot: number) => {
      if (maxSlot === 0) {
        this.singleAtlasGroup[0].list = list;
        return this.singleAtlasGroup;
      }
      for (let slotIdx = 0; slotIdx <= maxSlot; slotIdx++) {
        let bucket = this.atlasBuckets[slotIdx];
        if (!bucket) {
          bucket = [];
          this.atlasBuckets[slotIdx] = bucket;
        }
        bucket.length = 0;
      }
      for (let i = 0; i < list.length; i++) {
        const s = list[i];
        const bucket = this.atlasBuckets[s.atlasIndex ?? 0];
        if (bucket) bucket.push(s);
      }
      let gCount = 0;
      for (let slotIdx = 0; slotIdx <= maxSlot; slotIdx++) {
        const bucket = this.atlasBuckets[slotIdx];
        if (bucket.length > 0) {
          let entry = this.atlasGroupPool[gCount];
          if (!entry) {
            entry = { slotIdx, list: bucket };
            this.atlasGroupPool[gCount] = entry;
          } else {
            entry.slotIdx = slotIdx;
            entry.list = bucket;
          }
          gCount++;
        }
      }
      this.atlasGroupPool.length = gCount;
      return this.atlasGroupPool;
    };

    if (this.lightW !== lightW || this.lightH !== lightH || this.lightSampleW !== sampleW || this.lightSampleH !== sampleH) {
      this.ensureLightFbo(lightW, lightH, sampleW, sampleH);
      this.lightCacheHash = 0;
      this.lastLightStateKey = '';
    }
    // O(1) camera/light check first: skip the 16k-op per-shadow hash whenever camera or lighting moved!
    const shadowListLimit = Math.min(shadowSrcList.length, MAX_INSTANCES);
    const hasForestPoly = this.forestPolyVertexCount > 0 && this.forestShadowAmt > 0.005;
    const lightStateKey = `${lightW},${lightH},${hasSepShadows ? 1 : 0},${Math.round(camX * 64)},${Math.round(camY * 64)},${Math.round(zoom * 1024)},${viewportW},${viewportH},${Math.round(shadowStrength * 256)},${Math.round(shadowColor[0] * 256)},${Math.round(shadowColor[1] * 256)},${Math.round(shadowColor[2] * 256)},${shadowListLimit},${this.forestPolyVersion},${Math.round(this.forestShadowAmt * 256)}`;
    let lightDirty = true;
    if (lightStateKey === this.lastLightStateKey) {
      let lightHash = (2166136261 ^ shadowListLimit) >>> 0;
      for (let i = 0; i < shadowListLimit; i++) {
        const s = shadowSrcList[i];
        lightHash = Math.imul(lightHash ^ (((s.x * 256) | 0) >>> 0), 16777619) >>> 0;
        lightHash = Math.imul(lightHash ^ (((s.y * 256) | 0) >>> 0), 16777619) >>> 0;
        lightHash = Math.imul(lightHash ^ (((s.u0 * 4096) | 0) >>> 0), 16777619) >>> 0;
        lightHash = Math.imul(lightHash ^ (((s.tintA * 256) | 0) >>> 0), 16777619) >>> 0;
      }
      lightDirty = lightHash !== this.lightCacheHash;
      this.lightCacheHash = lightHash;
    } else {
      this.lastLightStateKey = lightStateKey;
      this.lightCacheHash = 0;
    }

    if (lightDirty) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.lightFbo);
      gl.viewport(0, 0, lightW, lightH);
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.clearColor(1.0, 1.0, 1.0, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      if (shadowSrcList.length > 0 || hasForestPoly) {
        gl.enable(gl.BLEND);
        gl.blendEquation(gl.MIN);
        gl.blendFunc(gl.ONE, gl.ONE);

        // Phase 0a-1: area poligon hutan di lightmap (kegelapan disamakan dengan sampel ground shadow pohon).
        if (hasForestPoly) {
          gl.bindVertexArray(this.forestPolyVao);
          gl.useProgram(this.forestShadowProg);
          gl.uniform2f(this.uLoc(this.forestShadowProg, 'uCam'), camX, camY);
          gl.uniform1f(this.uLoc(this.forestShadowProg, 'uZoom'), zoom);
          gl.uniform2f(this.uLoc(this.forestShadowProg, 'uViewport'), viewportW, viewportH);
          gl.uniform1f(this.uLoc(this.forestShadowProg, 'uForestShadowAmt'), this.forestShadowAmt);
          gl.uniform1f(this.uLoc(this.forestShadowProg, 'uShadowStrength'), shadowStrength);
          gl.uniform3fv(this.uLoc(this.forestShadowProg, 'uShadowColor'), shadowColor);
          gl.drawArrays(gl.TRIANGLES, 0, this.forestPolyVertexCount);
        }

        let shadowGroups: Array<{ slotIdx: number; list: SpriteDrawItem[] }> | null = null;
        if (shadowSrcList.length > 0) {
          gl.bindVertexArray(this.shadowVao);
          gl.useProgram(this.shadowProg);
          gl.uniform1i(this.uLoc(this.shadowProg, 'uAtlasTex'), 0);
          gl.uniform2f(this.uLoc(this.shadowProg, 'uViewport'), viewportW, viewportH);
          gl.uniform1f(this.uLoc(this.shadowProg, 'uDepthMax'), depthMax);
          gl.uniform1i(this.uLoc(this.shadowProg, 'uPassMode'), hasSepShadows ? 0 : 2);
          gl.uniform1f(this.uLoc(this.shadowProg, 'uShadowStrength'), shadowStrength);
          gl.uniform3fv(this.uLoc(this.shadowProg, 'uShadowColor'), shadowColor);
          shadowGroups = collectAtlasGroups(shadowSrcList, maxAtlasSlot);

          // Phase 0a-2: bayangan statis (bangunan/pohon) dulu.
          packAndDrawShadows(shadowGroups, false);
        }

        // Catat lightmap kuartal-res tanpa ground shadow unit untuk sampel kegelapan per unit.
        if (!this.lightSampleBuf || this.lightSampleBuf.length !== sampleW * sampleH * 4) {
          this.lightSampleBuf = new Uint8Array(sampleW * sampleH * 4);
        }
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.lightFbo);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.lightSampleFbo);
        gl.blitFramebuffer(0, 0, lightW, lightH, 0, 0, sampleW, sampleH, gl.COLOR_BUFFER_BIT, gl.LINEAR);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.lightSampleFbo);
        gl.readPixels(0, 0, sampleW, sampleH, gl.RGBA, gl.UNSIGNED_BYTE, this.lightSampleBuf);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.lightFbo);

        // Phase 0b: ground shadow unit (pasukan, siege, warga, props kecil) ditulis
        // SETELAH sampel dicatat, supaya unit tidak menggelapkan dirinya sendiri.
        if (shadowGroups) {
          packAndDrawShadows(shadowGroups, true);
        }

        gl.blendEquation(gl.FUNC_ADD);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      } else {
        this.lightSampleBuf = null;
      }
    }
    // Terapkan kegelapan tercatat ke sprite (3 titik per unit dari lightmap).
    this.applyShadowLightSamples(sprites, sampleW, sampleH, viewportW, viewportH, camX, camY, zoom);

    // Selalu render seluruh scene ke FBO agar brightness + ACES bisa diterapkan global di pass akhir.
    this.ensureSceneFbo(viewportW, viewportH);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFbo);
    gl.viewport(0, 0, viewportW, viewportH);
    gl.disable(gl.DEPTH_TEST);
    gl.clearColor(0.11, 0.09, 0.07, 1.0);
    if (useZBuf) {
      gl.depthMask(true);
      gl.clearDepth(1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.depthMask(false);
    } else {
      gl.depthMask(false);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }

    // Day/Night & Weather lighting constants (synced to theme Global Lighting sun direction & intensities)
    const bs = normalizeVoxelBakeSettings(bakeSettings);
    const aaa = this.aaaScratch;
    aaa.giBounce = aaaSettings?.giBounce ?? DEFAULT_TERRAIN_AAA.giBounce;
    aaa.creviceAo = aaaSettings?.creviceAo ?? DEFAULT_TERRAIN_AAA.creviceAo;
    aaa.cliffShadow = aaaSettings?.cliffShadow ?? DEFAULT_TERRAIN_AAA.cliffShadow;
    aaa.shoreFoam = aaaSettings?.shoreFoam ?? DEFAULT_TERRAIN_AAA.shoreFoam;
    aaa.waterCaustics = aaaSettings?.waterCaustics ?? DEFAULT_TERRAIN_AAA.waterCaustics;
    aaa.grassOverhang = aaaSettings?.grassOverhang ?? DEFAULT_TERRAIN_AAA.grassOverhang;
    aaa.acesToneMap = aaaSettings?.acesToneMap ?? DEFAULT_TERRAIN_AAA.acesToneMap;
    // 50% = neutral (exposure 1.0); 0% = 0.5x, 100% = 1.5x.
    const brightnessExposure = 0.5 + Math.max(0, Math.min(100, brightness)) / 100;
    const finalAcesOn = aaaEnabled && aaa.acesToneMap && !whiteStudio;
    if (this.currentLandscape && (Math.abs(bs.sunAzimuth - this.lastBakedAz) > 0.5 || Math.abs(bs.sunElevation - this.lastBakedEl) > 0.5)) {
      this.rebakeGi(this.currentLandscape, { sunAzimuth: bs.sunAzimuth, sunElevation: bs.sunElevation });
    }
    const [svx, svy, svz] = getSunVectorFromBake(bs);
    const sunDir = this.sunDirVec;
    const sunColor = this.sunColorVec;
    const ambientColor = this.ambientColorVec;
    const spriteLight = this.spriteLightVec;
    let nightFactor = 0.0;

    if (timeOfDay === 'dawn') {
      const sunMul = Math.max(0.35, bs.sunIntensity);
      const ambMul = Math.max(0.4, bs.ambientIntensity);
      sunDir[0] = Math.abs(svx) + 0.35; sunDir[1] = svz * 0.6; sunDir[2] = Math.min(svy, 0.46);
      sunColor[0] = 0.85 * sunMul; sunColor[1] = 0.56 * sunMul; sunColor[2] = 0.34 * sunMul;
      ambientColor[0] = 0.52 * ambMul; ambientColor[1] = 0.42 * ambMul; ambientColor[2] = 0.40 * ambMul;
      spriteLight[0] = 1.0; spriteLight[1] = 0.85; spriteLight[2] = 0.72;
      nightFactor = 0.25;
    } else if (timeOfDay === 'dusk') {
      const sunMul = Math.max(0.35, bs.sunIntensity);
      const ambMul = Math.max(0.4, bs.ambientIntensity);
      sunDir[0] = -(Math.abs(svx) + 0.35); sunDir[1] = svz * 0.6; sunDir[2] = Math.min(svy, 0.42);
      sunColor[0] = 0.86 * sunMul; sunColor[1] = 0.44 * sunMul; sunColor[2] = 0.28 * sunMul;
      ambientColor[0] = 0.46 * ambMul; ambientColor[1] = 0.34 * ambMul; ambientColor[2] = 0.36 * ambMul;
      spriteLight[0] = 0.95; spriteLight[1] = 0.72; spriteLight[2] = 0.62;
      nightFactor = 0.58;
    } else if (timeOfDay === 'night') {
      sunDir[0] = 0.4; sunDir[1] = 0.3; sunDir[2] = 0.75;
      sunColor[0] = 0.24; sunColor[1] = 0.32; sunColor[2] = 0.52;
      ambientColor[0] = 0.22; ambientColor[1] = 0.27; ambientColor[2] = 0.40;
      spriteLight[0] = 0.52; spriteLight[1] = 0.58; spriteLight[2] = 0.74;
      nightFactor = 1.0;
    } else {
      sunDir[0] = svx; sunDir[1] = svz; sunDir[2] = svy;
      sunColor[0] = 0.78 * bs.sunIntensity; sunColor[1] = 0.74 * bs.sunIntensity; sunColor[2] = 0.66 * bs.sunIntensity;
      ambientColor[0] = 0.58 * bs.ambientIntensity; ambientColor[1] = 0.56 * bs.ambientIntensity; ambientColor[2] = 0.52 * bs.ambientIntensity;
      spriteLight[0] = 1.0; spriteLight[1] = 0.98; spriteLight[2] = 0.94;
    }

    // 1. Update offscreen world-space cloud shadow map (~12 Hz instead of 48 hashes per pixel!)
    if (
      !whiteStudio &&
      (Math.abs(timeSec - this.lastCloudTime) >= 0.08 ||
        galeFactor !== this.lastCloudGale ||
        rainFactor !== this.lastCloudRain ||
        nightFactor !== this.lastCloudNight ||
        this.worldSize !== this.lastCloudWorldSize)
    ) {
      this.lastCloudTime = timeSec;
      this.lastCloudGale = galeFactor;
      this.lastCloudRain = rainFactor;
      this.lastCloudNight = nightFactor;
      this.lastCloudWorldSize = this.worldSize;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.cloudFbo);
      gl.viewport(0, 0, 128, 128);
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.disable(gl.BLEND);
      gl.useProgram(this.cloudProg);
      gl.bindVertexArray(this.postVao);
      gl.activeTexture(gl.TEXTURE8);
      gl.bindTexture(gl.TEXTURE_2D, this.noiseTex);
      gl.uniform1i(this.uLoc(this.cloudProg, 'uNoiseTex'), 8);
      gl.uniform1f(this.uLoc(this.cloudProg, 'uWorldSize'), this.worldSize);
      gl.uniform1f(this.uLoc(this.cloudProg, 'uTime'), timeSec);
      gl.uniform2fv(this.uLoc(this.cloudProg, 'uWindDir'), LAUNCH_WIND_DIR);
      gl.uniform2fv(this.uLoc(this.cloudProg, 'uCloudSeed'), LAUNCH_CLOUD_SEED);
      gl.uniform1f(this.uLoc(this.cloudProg, 'uGaleFactor'), galeFactor);
      gl.uniform1f(this.uLoc(this.cloudProg, 'uRainFactor'), rainFactor);
      gl.uniform1f(this.uLoc(this.cloudProg, 'uNightFactor'), nightFactor);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    // Bind sceneFbo when terrain renders directly at full resolution
    if (!terrainLowRes) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFbo);
      gl.viewport(0, 0, viewportW, viewportH);
    }

    // 1b. Render Continuous Heightmap & Spline Terrain multiplied by Light Buffer (disable BLEND so water alpha writes cleanly to sceneColor.a)
    const terrainW = terrainLowRes ? Math.max(1, viewportW >> 1) : viewportW;
    const terrainH = terrainLowRes ? Math.max(1, viewportH >> 1) : viewportH;
    if (terrainLowRes) {
      this.ensureTerrainFbo(terrainW, terrainH);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.terrainFbo);
      gl.viewport(0, 0, terrainW, terrainH);
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      // Bersihkan FBO tiap frame: area di luar mesh terrain tidak boleh menyimpan
      // piksel frame lama saat kamera panning.
      gl.clearColor(0.11, 0.09, 0.07, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.disable(gl.BLEND);
    gl.useProgram(this.terrainProg);
    gl.bindVertexArray(this.terrainVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.maskTex);
    gl.uniform1i(this.uLoc(this.terrainProg, 'uMaskTex'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.trailTex);
    gl.uniform1i(this.uLoc(this.terrainProg, 'uTrailTex'), 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.fogTex);
    gl.uniform1i(this.uLoc(this.terrainProg, 'uFogExploreTex'), 2);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.heightTex);
    gl.uniform1i(this.uLoc(this.terrainProg, 'uHeightTex'), 3);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, this.lightTex);
    gl.uniform1i(this.uLoc(this.terrainProg, 'uShadowLightTex'), 4);
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, this.canopyTex);
    gl.uniform1i(this.uLoc(this.terrainProg, 'uCanopyTex'), 5);
    gl.activeTexture(gl.TEXTURE6);
    gl.bindTexture(gl.TEXTURE_2D, this.waterFieldTex);
    gl.uniform1i(this.uLoc(this.terrainProg, 'uWaterFieldTex'), 6);
    gl.activeTexture(gl.TEXTURE8);
    gl.bindTexture(gl.TEXTURE_2D, this.noiseTex);
    gl.uniform1i(this.uLoc(this.terrainProg, 'uNoiseTex'), 8);
    gl.activeTexture(gl.TEXTURE9);
    gl.bindTexture(gl.TEXTURE_2D, this.cloudTex);
    gl.uniform1i(this.uLoc(this.terrainProg, 'uCloudTex'), 9);
    gl.activeTexture(gl.TEXTURE10);
    gl.bindTexture(gl.TEXTURE_2D, this.smoothBedTex);
    gl.uniform1i(this.uLoc(this.terrainProg, 'uSmoothBedTex'), 10);
    gl.uniform2f(this.uLoc(this.terrainProg, 'uBedUvScale'), this.bedUvScaleX, this.bedUvScaleY);
    gl.uniform2f(this.uLoc(this.terrainProg, 'uBedUvBias'), this.bedUvBiasX, this.bedUvBiasY);
    gl.uniform2f(this.uLoc(this.terrainProg, 'uCam'), camX, camY);
    gl.uniform2f(this.uLoc(this.terrainProg, 'uViewport'), viewportW, viewportH);
    gl.uniform2f(this.uLoc(this.terrainProg, 'uFragViewport'), terrainW, terrainH);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uWorldSize'), this.worldSize);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uHeightSize'), this.heightSize);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uZoom'), zoom);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uDepthMax'), depthMax);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uTime'), timeSec);
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uSunDir'), sunDir);
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uSunColor'), sunColor);
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uAmbientColor'), ambientColor);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uNightFactor'), nightFactor);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uRainFactor'), rainFactor);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uSnowFactor'), snowFactor);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uFogFactor'), fogFactor);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uGaleFactor'), galeFactor);
    gl.uniform2fv(this.uLoc(this.terrainProg, 'uWindDir'), LAUNCH_WIND_DIR);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uMarsTheme'), marsTheme ? 1.0 : 0.0);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uTerrainDetail'), terrainDetail ? 1.0 : 0.0);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uGrassShader'), grassShader ? 1.0 : 0.0);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uVoxelTerrain'), voxelTerrain ? 1.0 : 0.0);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uWaterLevel'), this.waterLevel);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uWireframe'), this.wireframe ? 1.0 : 0.0);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uLightDebug'), this.lightDebug ? 1.0 : 0.0);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uHeightDebug'), this.heightDebug);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uWaterPaint'), this.terrainWaterPaint ? 1.0 : 0.0);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uWaterDepthMax'), this.waterDepthMax);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uMinTerrainZ'), this.minTerrainZ);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uHideDeepBed'), this.waterPolygonVisible && !this.wireframe ? 1.0 : 0.0);
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, this.giTex);
    gl.uniform1i(this.uLoc(this.terrainProg, 'uGiTex'), 7);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uAaaEnabled'), aaaEnabled ? 1.0 : 0.0);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uAaaGiBounce'), aaa.giBounce);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uAaaCreviceAo'), aaa.creviceAo);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uAaaCliffShadow'), aaa.cliffShadow);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uAaaShoreFoam'), aaa.shoreFoam);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uAaaCaustics'), aaa.waterCaustics);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uAaaGrassOverhang'), aaa.grassOverhang);

    const defSoilDry = marsTheme ? DEF_SOIL_DRY_MARS : DEF_SOIL_DRY_NORM;
    const defSoilRich = marsTheme ? DEF_SOIL_RICH_MARS : DEF_SOIL_RICH_NORM;
    const defGrass1 = marsTheme ? DEF_GRASS1_MARS : (voxelTerrain ? DEF_GRASS1_VOX : DEF_GRASS1_SMOOTH);
    const defGrass2 = marsTheme ? DEF_GRASS2_MARS : (voxelTerrain ? DEF_GRASS2_VOX : DEF_GRASS2_SMOOTH);
    const defRoad = marsTheme ? DEF_ROAD_MARS : DEF_ROAD_NORM;
    const defStone = marsTheme ? DEF_STONE_MARS : DEF_STONE_NORM;
    const defCliff = marsTheme ? DEF_CLIFF_MARS : DEF_CLIFF_NORM;
    const defWaterS = marsTheme ? DEF_WATER_S_MARS : DEF_WATER_S_NORM;
    const defWaterD = marsTheme ? DEF_WATER_D_MARS : DEF_WATER_D_NORM;
    const defHazeDay = marsTheme ? DEF_HAZE_DAY_MARS : DEF_HAZE_DAY_NORM;

    gl.uniform1f(
      this.uLoc(this.terrainProg, 'uDetailContrast'),
      Math.min(2, Math.max(0, terrainPalette?.detailContrast ?? 1)),
    );
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uColSoilDry'), hexToRgb01(terrainPalette?.soilDry, defSoilDry));
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uColSoilRich'), hexToRgb01(terrainPalette?.soilRich, defSoilRich));
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uColGrass1'), hexToRgb01(terrainPalette?.grassPrimary, defGrass1));
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uColGrass2'), hexToRgb01(terrainPalette?.grassSecondary, defGrass2));
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uColRoad'), hexToRgb01(terrainPalette?.roadDirt, defRoad));
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uColStone'), hexToRgb01(terrainPalette?.stonePaver, defStone));
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uColCliff'), hexToRgb01(terrainPalette?.cliffStone, defCliff));
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uColWaterShallow'), hexToRgb01(terrainPalette?.waterShallow, defWaterS));
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uColWaterDeep'), hexToRgb01(terrainPalette?.waterDeep, defWaterD));

    const torchArr = this.torchArr;
    torchArr.fill(0);
    const count = Math.min(16, torchesWorld.length);
    for (let i = 0; i < count; i++) {
      torchArr[i * 2] = torchesWorld[i].x;
      torchArr[i * 2 + 1] = torchesWorld[i].y;
    }
    gl.uniform2fv(this.uLoc(this.terrainProg, 'uTorches[0]'), torchArr);
    gl.uniform1i(this.uLoc(this.terrainProg, 'uTorchCount'), count);
    gl.uniform4fv(this.uLoc(this.terrainProg, 'uTownBounds[0]'), this.townBounds);
    gl.uniform1i(this.uLoc(this.terrainProg, 'uTownCount'), this.townCount);
    this.townPaletteActive.fill(0);
    for (let i = 0; i < this.townCount; i++) {
      const tp = townPalettes?.[i];
      if (!tp) continue;
      this.townPaletteActive[i] = 1;
      const off = i * 3;
      this.townSoilDry.set(hexToRgb01(tp.soilDry, defSoilDry), off);
      this.townSoilRich.set(hexToRgb01(tp.soilRich, defSoilRich), off);
      this.townGrass1.set(hexToRgb01(tp.grassPrimary, defGrass1), off);
      this.townGrass2.set(hexToRgb01(tp.grassSecondary, defGrass2), off);
      this.townRoad.set(hexToRgb01(tp.roadDirt, defRoad), off);
      this.townStone.set(hexToRgb01(tp.stonePaver, defStone), off);
      this.townCliff.set(hexToRgb01(tp.cliffStone, defCliff), off);
      this.townWaterShallow.set(hexToRgb01(tp.waterShallow, defWaterS), off);
      this.townWaterDeep.set(hexToRgb01(tp.waterDeep, defWaterD), off);
    }
    gl.uniform1iv(this.uLoc(this.terrainProg, 'uTownPaletteActive[0]'), this.townPaletteActive);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uTownBlendRadius'), terrainBlendRadius);
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uTownSoilDry[0]'), this.townSoilDry);
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uTownSoilRich[0]'), this.townSoilRich);
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uTownGrass1[0]'), this.townGrass1);
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uTownGrass2[0]'), this.townGrass2);
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uTownRoad[0]'), this.townRoad);
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uTownStone[0]'), this.townStone);
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uTownCliff[0]'), this.townCliff);
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uTownWaterShallow[0]'), this.townWaterShallow);
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uTownWaterDeep[0]'), this.townWaterDeep);
    // uWhiteStudio: 0 = normal terrain, 1 = off-white studio (Fortress Editor),
    // 2 = warm gray-brown studio (Balance Lab).
    gl.uniform1f(this.uLoc(this.terrainProg, 'uWhiteStudio'), whiteStudio ? (studioBrownGray ? 2.0 : 1.0) : 0.0);
    // Frustum-culled indexed terrain draw (shared by terrainProg & terrainDepthProg)
    const invZoom = 1 / Math.max(0.05, zoom);
    const cullPad = 48;
    const visMinIsoX = camX - cullPad;
    const visMaxIsoX = camX + viewportW * invZoom + cullPad;
    const visMinIsoY = camY - cullPad;
    const visMaxIsoY = camY + viewportH * invZoom + cullPad;
    const drawVisibleTerrainChunks = () => {
      const chunks = this.terrainChunks;
      for (let i = 0; i < chunks.length; i++) {
        const c = chunks[i];
        if (c.maxIsoX < visMinIsoX || c.minIsoX > visMaxIsoX || c.maxIsoY < visMinIsoY || c.minIsoY > visMaxIsoY) continue;
        gl.drawElements(gl.TRIANGLES, c.count, gl.UNSIGNED_INT, c.byteOffset);
      }
    };
    drawVisibleTerrainChunks();
    // Water fill polygon: dirender SETELAH terrain, warna biru transparan,
    // z = muka air + offset kecil supaya menang (forge3D style).
    if (this.waterPolygonVisible && this.waterFillVertexCount > 0 && this.waterFillProg) {
      gl.enable(gl.BLEND);
      // RGB: Porter-Duff Over; Alpha: turunkan alpha agar danau memicu pass SSR (< 0.88) di POST_FS
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(this.waterFillProg);
      gl.uniform2f(this.uLoc(this.waterFillProg, 'uCam'), camX, camY);
      gl.uniform2f(this.uLoc(this.waterFillProg, 'uViewport'), viewportW, viewportH);
      gl.uniform2f(this.uLoc(this.waterFillProg, 'uFragViewport'), terrainW, terrainH);
      gl.uniform1f(this.uLoc(this.waterFillProg, 'uZoom'), zoom);
      gl.uniform1f(this.uLoc(this.waterFillProg, 'uDepthMax'), depthMax);
      gl.uniform1f(this.uLoc(this.waterFillProg, 'uSurfaceZ'), this.waterLevel + 0.15);
      gl.uniform4f(this.uLoc(this.waterFillProg, 'uColor'), 0.10, 0.42, 0.78, 1.0); // solid, sama seperti air sungai di tengah
      gl.uniform1f(this.uLoc(this.waterFillProg, 'uTime'), timeSec);
      gl.uniform1f(this.uLoc(this.waterFillProg, 'uWorldSize'), this.worldSize);
      gl.uniform1f(this.uLoc(this.waterFillProg, 'uHeightSize'), this.heightSize);
      gl.uniform1f(this.uLoc(this.waterFillProg, 'uVoxelTerrain'), voxelTerrain ? 1.0 : 0.0);
      gl.uniform1f(this.uLoc(this.waterFillProg, 'uWaterDepthMax'), Math.max(3.5, this.waterLevel - this.minTerrainZ));
      gl.uniform3fv(this.uLoc(this.waterFillProg, 'uSunColor'), sunColor);
      gl.uniform3fv(this.uLoc(this.waterFillProg, 'uAmbientColor'), ambientColor);
      gl.uniform1f(this.uLoc(this.waterFillProg, 'uAaaEnabled'), aaaEnabled ? 1.0 : 0.0);
      gl.uniform1f(this.uLoc(this.waterFillProg, 'uAaaCliffShadow'), aaa.cliffShadow);
      gl.uniform1f(this.uLoc(this.waterFillProg, 'uAaaShoreFoam'), aaa.shoreFoam);
      gl.uniform1f(this.uLoc(this.waterFillProg, 'uAaaCaustics'), aaa.waterCaustics);
      gl.uniform1i(this.uLoc(this.waterFillProg, 'uNoiseTex'), 8);
      gl.uniform1i(this.uLoc(this.waterFillProg, 'uCloudTex'), 9);
      gl.uniform1i(this.uLoc(this.waterFillProg, 'uSmoothBedTex'), 10);
      gl.uniform2f(this.uLoc(this.waterFillProg, 'uBedUvScale'), this.bedUvScaleX, this.bedUvScaleY);
      gl.uniform2f(this.uLoc(this.waterFillProg, 'uBedUvBias'), this.bedUvBiasX, this.bedUvBiasY);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, this.heightTex);
      gl.uniform1i(this.uLoc(this.waterFillProg, 'uHeightTex'), 3);
      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D, this.giTex);
      gl.uniform1i(this.uLoc(this.waterFillProg, 'uGiTex'), 7);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.waterFieldTex);
      gl.uniform1i(this.uLoc(this.waterFillProg, 'uFieldTex'), 1);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.maskTex);
      gl.uniform1i(this.uLoc(this.waterFillProg, 'uMaskTex'), 0);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.fogTex);
      gl.uniform1i(this.uLoc(this.waterFillProg, 'uFogExploreTex'), 2);
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, this.lightTex);
      gl.uniform1i(this.uLoc(this.waterFillProg, 'uShadowLightTex'), 4);
      gl.uniform3fv(this.uLoc(this.waterFillProg, 'uColShallow'), hexToRgb01(terrainPalette?.waterShallow, defWaterS));
      gl.uniform3fv(this.uLoc(this.waterFillProg, 'uColDeep'), hexToRgb01(terrainPalette?.waterDeep, defWaterD));
      // Tint lighting tema — samakan persis dengan shader terrain: arah matahari
      // dinormalisasi + wrap diffuse (rawDot + 0.28) / 1.28, normal air = atas.
      const sunLen = Math.hypot(sunDir[0], sunDir[1], sunDir[2]) || 1;
      const sunUp = sunDir[2] / sunLen;
      const sunDiff = Math.max(0, Math.min(1, (sunUp + 0.28) / 1.28));
      const wLight = this.waterLightVec;
      wLight[0] = ambientColor[0] + sunColor[0] * sunDiff * 0.82;
      wLight[1] = ambientColor[1] + sunColor[1] * sunDiff * 0.82;
      wLight[2] = ambientColor[2] + sunColor[2] * sunDiff * 0.82;
      gl.uniform3fv(this.uLoc(this.waterFillProg, 'uLightTint'), wLight);
      gl.bindVertexArray(this.waterFillVao);
      gl.drawArrays(gl.TRIANGLES, 0, this.waterFillVertexCount);
      gl.bindVertexArray(null);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    }

    // Air terjun di sungai yang menurun (port terrainv3.html): dirender SETELAH
    // water fill, SEBELUM skirt — sama seperti terrainv3.
    if (
      this.waterPolygonVisible &&
      this.waterfallVertexCount > 0 &&
      this.waterfallVao &&
      this.waterfallProg
    ) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(this.waterfallProg);
      gl.uniform2f(this.uLoc(this.waterfallProg, 'uCam'), camX, camY);
      gl.uniform2f(this.uLoc(this.waterfallProg, 'uViewport'), viewportW, viewportH);
      gl.uniform2f(this.uLoc(this.waterfallProg, 'uFragViewport'), terrainW, terrainH);
      gl.uniform1f(this.uLoc(this.waterfallProg, 'uZoom'), zoom);
      gl.uniform1f(this.uLoc(this.waterfallProg, 'uDepthMax'), depthMax);
      gl.uniform1f(this.uLoc(this.waterfallProg, 'uTime'), timeSec);
      gl.uniform1f(this.uLoc(this.waterfallProg, 'uWorldSize'), this.worldSize);
      gl.uniform1f(this.uLoc(this.waterfallProg, 'uVoxelTerrain'), voxelTerrain ? 1.0 : 0.0);
      gl.uniform3fv(
        this.uLoc(this.waterfallProg, 'uColShallow'),
        hexToRgb01(terrainPalette?.waterShallow, defWaterS),
      );
      gl.uniform3fv(
        this.uLoc(this.waterfallProg, 'uColDeep'),
        hexToRgb01(terrainPalette?.waterDeep, defWaterD),
      );
      gl.uniform3fv(this.uLoc(this.waterfallProg, 'uSunColor'), sunColor);
      gl.uniform3fv(this.uLoc(this.waterfallProg, 'uAmbientColor'), ambientColor);
      gl.uniform1f(this.uLoc(this.waterfallProg, 'uAaaEnabled'), aaaEnabled ? 1.0 : 0.0);
      gl.uniform1f(this.uLoc(this.waterfallProg, 'uAaaCliffShadow'), aaa.cliffShadow);
      gl.uniform1f(this.uLoc(this.waterfallProg, 'uAaaAces'), aaa.acesToneMap ? 1.0 : 0.0);
      gl.uniform1i(this.uLoc(this.waterfallProg, 'uNoiseTex'), 8);
      gl.uniform1i(this.uLoc(this.waterfallProg, 'uCloudTex'), 9);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.maskTex);
      gl.uniform1i(this.uLoc(this.waterfallProg, 'uMaskTex'), 0);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.fogTex);
      gl.uniform1i(this.uLoc(this.waterfallProg, 'uFogExploreTex'), 2);
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, this.lightTex);
      gl.uniform1i(this.uLoc(this.waterfallProg, 'uShadowLightTex'), 4);
      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D, this.giTex);
      gl.uniform1i(this.uLoc(this.waterfallProg, 'uGiTex'), 7);
      gl.bindVertexArray(this.waterfallVao);
      gl.drawArrays(gl.TRIANGLES, 0, this.waterfallVertexCount);
      gl.bindVertexArray(null);
    }
    // Dinding samping diorama peta (warna air lebih gelap + lempeng tanah/batu).
    if (this.skirtVertexCount > 0 && this.skirtProg && this.skirtVao && !this.wireframe) {
      gl.disable(gl.BLEND);
      gl.useProgram(this.skirtProg);
      gl.uniform2f(this.uLoc(this.skirtProg, 'uCam'), camX, camY);
      gl.uniform2f(this.uLoc(this.skirtProg, 'uViewport'), viewportW, viewportH);
      gl.uniform1f(this.uLoc(this.skirtProg, 'uZoom'), zoom);
      gl.uniform1f(this.uLoc(this.skirtProg, 'uDepthMax'), depthMax);
      gl.uniform1f(this.uLoc(this.skirtProg, 'uWaterLevel'), this.waterLevel);
      gl.uniform1f(this.uLoc(this.skirtProg, 'uBaseZ'), this.skirtBaseZ);
      gl.uniform1f(this.uLoc(this.skirtProg, 'uTime'), timeSec);
      gl.uniform1f(this.uLoc(this.skirtProg, 'uAaaEnabled'), aaaEnabled ? 1.0 : 0.0);
      const sunLenW = Math.hypot(sunDir[0], sunDir[1], sunDir[2]) || 1;
      const wDiff = Math.max(0, Math.min(1, (sunDir[2] / sunLenW + 0.28) / 1.28));
      const wt = this.waterTintVec;
      wt[0] = ambientColor[0] + sunColor[0] * wDiff * 0.82;
      wt[1] = ambientColor[1] + sunColor[1] * wDiff * 0.82;
      wt[2] = ambientColor[2] + sunColor[2] * wDiff * 0.82;
      gl.uniform3fv(this.uLoc(this.skirtProg, 'uWaterTint'), wt);
      gl.uniform3fv(this.uLoc(this.skirtProg, 'uColWaterShallow'), hexToRgb01(terrainPalette?.waterShallow, defWaterS));
      gl.uniform3fv(this.uLoc(this.skirtProg, 'uColWaterDeep'), hexToRgb01(terrainPalette?.waterDeep, defWaterD));
      gl.uniform3fv(this.uLoc(this.skirtProg, 'uColSoilDry'), hexToRgb01(terrainPalette?.soilDry, defSoilDry));
      gl.uniform3fv(this.uLoc(this.skirtProg, 'uColSoilRich'), hexToRgb01(terrainPalette?.soilRich, defSoilRich));
      gl.uniform3fv(this.uLoc(this.skirtProg, 'uColGrass1'), hexToRgb01(terrainPalette?.grassPrimary, defGrass1));
      gl.uniform3fv(this.uLoc(this.skirtProg, 'uColGrass2'), hexToRgb01(terrainPalette?.grassSecondary, defGrass2));
      gl.uniform3fv(this.uLoc(this.skirtProg, 'uColCliff'), hexToRgb01(terrainPalette?.cliffStone, defCliff));
      const invSunLen = 1 / sunLenW;
      const sdx = sunDir[0] * invSunLen;
      const sdy = sunDir[1] * invSunLen;
      const diffX = Math.max(0.32, Math.min(1, (sdx + 0.28) / 1.28));
      const diffY = Math.max(0.32, Math.min(1, (sdy + 0.28) / 1.28));
      this.skirtTintXVec[0] = ambientColor[0] + sunColor[0] * diffX * 0.82;
      this.skirtTintXVec[1] = ambientColor[1] + sunColor[1] * diffX * 0.82;
      this.skirtTintXVec[2] = ambientColor[2] + sunColor[2] * diffX * 0.82;
      this.skirtTintYVec[0] = ambientColor[0] + sunColor[0] * diffY * 0.82;
      this.skirtTintYVec[1] = ambientColor[1] + sunColor[1] * diffY * 0.82;
      this.skirtTintYVec[2] = ambientColor[2] + sunColor[2] * diffY * 0.82;
      gl.uniform3fv(this.uLoc(this.skirtProg, 'uTintX'), this.skirtTintXVec);
      gl.uniform3fv(this.uLoc(this.skirtProg, 'uTintY'), this.skirtTintYVec);
      gl.uniform1i(this.uLoc(this.skirtProg, 'uNoiseTex'), 8);
      gl.bindVertexArray(this.skirtVao);
      gl.drawArrays(gl.TRIANGLES, 0, this.skirtVertexCount);
      gl.bindVertexArray(null);
      gl.enable(gl.BLEND);
    }
    if (terrainLowRes) {
      // Blit terrain setengah resolusi ke target utama; sprite tetap dirender resolusi penuh.
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFbo);
      gl.viewport(0, 0, viewportW, viewportH);
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.disable(gl.BLEND);
      gl.useProgram(this.blitProg);
      gl.bindVertexArray(this.postVao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.terrainColorTex);
      gl.uniform1i(this.uLoc(this.blitProg, 'uTex'), 0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    gl.enable(gl.BLEND);

    const applyBlendMode = (mode: ProjectileBlendMode) => {
      if (mode === 'additive') {
        gl.blendEquation(gl.FUNC_ADD);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      } else if (mode === 'subtract') {
        gl.blendEquation(gl.FUNC_REVERSE_SUBTRACT);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      } else {
        gl.blendEquation(gl.FUNC_ADD);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      }
    };

    const BLEND_MODES: readonly ProjectileBlendMode[] = ['normal', 'additive', 'subtract'];

    const drawRectsPass = (list: typeof rects, soft: boolean) => {
      if (list.length <= 0) return;
      gl.useProgram(this.particleProg);
      gl.bindVertexArray(this.particleVao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, soft ? this.sceneDepthTex : null);
      gl.uniform1i(this.uLoc(this.particleProg, 'uDepthTex'), 0);
      gl.uniform2f(this.uLoc(this.particleProg, 'uViewport'), viewportW, viewportH);
      gl.uniform1f(this.uLoc(this.particleProg, 'uCamY'), camY);
      gl.uniform1f(this.uLoc(this.particleProg, 'uZoom'), zoom);
      gl.uniform1f(this.uLoc(this.particleProg, 'uDepthMax'), depthMax);
      gl.uniform1f(this.uLoc(this.particleProg, 'uSoftParticles'), soft ? 1.0 : 0.0);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.particleInstanceBuf);
      const groups = this.rectBlendBuckets;
      for (let offset = 0; offset < list.length; offset += MAX_PARTICLES) {
        const end = Math.min(list.length, offset + MAX_PARTICLES);
        groups.normal.length = 0;
        groups.additive.length = 0;
        groups.subtract.length = 0;
        for (let i = offset; i < end; i++) {
          const r = list[i];
          groups[r.blendMode ?? 'normal'].push(r);
        }
        for (let mi = 0; mi < 3; mi++) {
          const mode = BLEND_MODES[mi];
          const batch = groups[mode];
          if (batch.length === 0) continue;
          for (let i = 0; i < batch.length; i++) {
            const r = batch[i];
            const base = i * 8;
            this.particleData[base + 0] = r.x;
            this.particleData[base + 1] = r.y;
            this.particleData[base + 2] = r.circle ? -Math.abs(r.w) : Math.abs(r.w);
            this.particleData[base + 3] = r.softPlume ? -Math.abs(r.h) : Math.abs(r.h);
            this.particleData[base + 4] = r.r;
            this.particleData[base + 5] = r.g;
            this.particleData[base + 6] = r.b;
            this.particleData[base + 7] = r.a;
          }
          applyBlendMode(mode);
          gl.bufferData(gl.ARRAY_BUFFER, this.particleData.subarray(0, batch.length * 8), gl.STREAM_DRAW);
          gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, batch.length);
        }
      }
      applyBlendMode('normal');
    };

    // 1b. Persistent Ground Decals (blood stains, scorch dots) rendered strictly beneath sprites
    if (groundRects.length > 0) {
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      drawRectsPass(groundRects, false);
    }

    // 2. Upload & draw all 2.5D Voxel Sprites (already sorted before Light Buffer pass)
    if (sprites.length > 0) {
      gl.bindVertexArray(this.spriteVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteInstanceBuf);

      gl.useProgram(this.spriteFlatProg);
      gl.uniform1i(this.uLoc(this.spriteFlatProg, 'uAtlasTex'), 0);
      gl.uniform2f(this.uLoc(this.spriteFlatProg, 'uViewport'), viewportW, viewportH);
      gl.uniform1f(this.uLoc(this.spriteFlatProg, 'uDepthMax'), depthMax);
      gl.uniform3fv(this.uLoc(this.spriteFlatProg, 'uSpriteLight'), spriteLight);
      gl.uniform1f(this.uLoc(this.spriteFlatProg, 'uHasSepShadows'), hasSepShadows ? 1.0 : 0.0);
      gl.uniform1f(this.uLoc(this.spriteFlatProg, 'uAaaEnabled'), aaaEnabled ? 1.0 : 0.0);
      const passModeLoc = this.uLoc(this.spriteFlatProg, 'uPassMode');

      // Single orphaned upload of ALL visible sprites in sorted sortY painter's order
      // (run-length batched by atlas slot so multi-theme battles never break Z-sorting!).
      packSortedSprites(sprites, maxAtlasSlot, this.spriteInstanceBuf);
      const uploadedCount = this.uploadedGroupPool.length;
      let anyXray = false;

      // Painter-order premultiplied color pass (zero per-pixel division, zero re-uploads!).
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.uniform1i(passModeLoc, 0);

      for (let ui = 0; ui < uploadedCount; ui++) {
        const u = this.uploadedGroupPool[ui];
        if (u.hasXray) anyXray = true;
        bindSpriteInstanceOffset(u.first);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, u.atlasTex);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, u.count);
      }

      if (useZBuf) {
        // Full depth + SSR alpha tag for post-processing effects that read sceneDepthTex
        gl.disable(gl.BLEND);
        gl.colorMask(false, false, false, true);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.ALWAYS);
        gl.depthMask(true);
        gl.uniform1i(passModeLoc, 1);
        for (let ui = 0; ui < uploadedCount; ui++) {
          const u = this.uploadedGroupPool[ui];
          bindSpriteInstanceOffset(u.first);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, u.atlasTex);
          gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, u.count);
        }
        gl.colorMask(true, true, true, true);

        // X-Ray Silhouette for units occluded behind walls/trees
        if (zEffects.xraySilhouette && anyXray) {
          gl.enable(gl.BLEND);
          gl.blendEquation(gl.FUNC_ADD);
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
          gl.depthFunc(gl.GREATER);
          gl.depthMask(false);
          gl.uniform1i(passModeLoc, 3);
          for (let ui = 0; ui < uploadedCount; ui++) {
            const u = this.uploadedGroupPool[ui];
            if (!u.hasXray) continue;
            bindSpriteInstanceOffset(u.first);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, u.atlasTex);
            gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, u.count);
          }
        }

        // Fill terrain depth only when a post-effect reads the depth buffer
        if (zEffects.ssao || zEffects.depthHaze || zEffects.softParticles || zEffects.debugZBuffer) {
          gl.enable(gl.DEPTH_TEST);
          gl.depthFunc(gl.LESS);
          gl.depthMask(true);
          gl.colorMask(false, false, false, false);
          gl.useProgram(this.terrainDepthProg);
          gl.bindVertexArray(this.terrainVao);
          gl.uniform2f(this.uLoc(this.terrainDepthProg, 'uCam'), camX, camY);
          gl.uniform2f(this.uLoc(this.terrainDepthProg, 'uViewport'), viewportW, viewportH);
          gl.uniform1f(this.uLoc(this.terrainDepthProg, 'uZoom'), zoom);
          gl.uniform1f(this.uLoc(this.terrainDepthProg, 'uDepthMax'), depthMax);
          drawVisibleTerrainChunks();
          gl.colorMask(true, true, true, true);
        }
      } else if (zNeedsSsrTag) {
        // Lightweight SSR alpha-tag only (zero re-uploads, zero depth writes, zero lighting/shadow ALU!)
        gl.disable(gl.BLEND);
        gl.disable(gl.DEPTH_TEST);
        gl.depthMask(false);
        gl.colorMask(false, false, false, true);
        gl.useProgram(this.ssrTagProg);
        gl.uniform1i(this.uLoc(this.ssrTagProg, 'uAtlasTex'), 0);
        gl.uniform2f(this.uLoc(this.ssrTagProg, 'uViewport'), viewportW, viewportH);
        gl.uniform1f(this.uLoc(this.ssrTagProg, 'uDepthMax'), depthMax);
        gl.uniform1i(this.uLoc(this.ssrTagProg, 'uPassMode'), 1);
        for (let ui = 0; ui < uploadedCount; ui++) {
          const u = this.uploadedGroupPool[ui];
          bindSpriteInstanceOffset(u.first);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, u.atlasTex);
          gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, u.count);
        }
        gl.colorMask(true, true, true, true);
      }
      if (uploadedCount > 1) bindSpriteInstanceOffset(0);

      gl.enable(gl.BLEND);
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.colorMask(true, true, true, true);
    }

    const drawProjLinesPass = () => {
      const projLineCount = Math.min(MAX_LINES, projLines.length);
      if (projLineCount <= 0) return;
      const groups = this.lineBlendBuckets;
      groups.normal.length = 0;
      groups.additive.length = 0;
      groups.subtract.length = 0;
      for (let i = 0; i < projLineCount; i++) {
        const ln = projLines[i];
        groups[ln.blendMode ?? projectileBlend].push(ln);
      }
      gl.useProgram(this.aaLineProg);
      gl.bindVertexArray(this.aaLineVao);
      gl.uniform2f(this.uLoc(this.aaLineProg, 'uViewport'), viewportW, viewportH);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.aaLineBuf);
      for (let mi = 0; mi < 3; mi++) {
        const mode = BLEND_MODES[mi];
        const list = groups[mode];
        if (list.length === 0) continue;
        const hw = mode === 'additive' ? 0.72 : 0.62;
        for (let i = 0; i < list.length; i++) {
          const ln = list[i];
          const base = i * 9;
          this.aaLineData[base + 0] = ln.x0;
          this.aaLineData[base + 1] = ln.y0;
          this.aaLineData[base + 2] = ln.x1;
          this.aaLineData[base + 3] = ln.y1;
          this.aaLineData[base + 4] = ln.r;
          this.aaLineData[base + 5] = ln.g;
          this.aaLineData[base + 6] = ln.b;
          this.aaLineData[base + 7] = ln.a;
          this.aaLineData[base + 8] = hw;
        }
        applyBlendMode(mode);
        gl.bufferData(gl.ARRAY_BUFFER, this.aaLineData.subarray(0, list.length * 9), gl.STREAM_DRAW);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, list.length);
      }
      gl.bindVertexArray(null);
      applyBlendMode('normal');
    };

    const projInScene = zEffects.enabled && zEffects.depthOfField;
    this.projRectsBuf.length = 0;
    this.postRectsBuf.length = 0;
    if (projInScene) {
      for (let i = 0; i < rects.length; i++) {
        const r = rects[i];
        if (r.isProj) this.projRectsBuf.push(r);
        else this.postRectsBuf.push(r);
      }
      // Draw projectiles into sceneFbo before post-processing so they receive Diorama DoF blur
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      drawProjLinesPass();
      if (this.projRectsBuf.length > 0) drawRectsPass(this.projRectsBuf, false);
    }

    // 2b. Draw Clean Thin Anti-Aliased Tactical / Debug Lines (instanced SDF quads)
    const lineCount = Math.min(MAX_LINES, lines.length);
    if (lineCount > 0) {
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      for (let i = 0; i < lineCount; i++) {
        const ln = lines[i];
        const base = i * 9;
        this.aaLineData[base + 0] = ln.x0;
        this.aaLineData[base + 1] = ln.y0;
        this.aaLineData[base + 2] = ln.x1;
        this.aaLineData[base + 3] = ln.y1;
        this.aaLineData[base + 4] = ln.r;
        this.aaLineData[base + 5] = ln.g;
        this.aaLineData[base + 6] = ln.b;
        this.aaLineData[base + 7] = ln.a;
        this.aaLineData[base + 8] = 0.35; // ultra-thin crisp AA line
      }
      gl.useProgram(this.aaLineProg);
      gl.bindVertexArray(this.aaLineVao);
      gl.uniform2f(this.uLoc(this.aaLineProg, 'uViewport'), viewportW, viewportH);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.aaLineBuf);
      gl.bufferData(gl.ARRAY_BUFFER, this.aaLineData.subarray(0, lineCount * 9), gl.STREAM_DRAW);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, lineCount);
      gl.bindVertexArray(null);
    }

    // 2c. Draw Projectile Laser Beams (if not already drawn into sceneFbo for DoF)
    if (!projInScene) {
      drawProjLinesPass();
    }

    // 3. Draw Remaining Particles, Selection Brackets & Weather Streaks (ke sceneFbo)
    const postRects = projInScene ? this.postRectsBuf : rects;
    drawRectsPass(postRects, false);

    // 4. Final global composite: Z effects (opsional) + brightness + ACES untuk seluruh frame.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.viewport(0, 0, viewportW, viewportH);
    gl.disable(gl.BLEND);
    if (usePost) {
      const glowPos = this.glowPos;
      const glowCol = this.glowCol;
      glowPos.fill(0);
      glowCol.fill(0);
      let glowCount = 0;
      if (zEffects.dynamicGlow) {
        for (let i = 0; i < projLines.length && glowCount < 12; i++) {
          const ln = projLines[i];
          if ((ln.blendMode ?? projectileBlend) !== 'additive') continue;
          const gx = (ln.x0 + ln.x1) * 0.5 / viewportW;
          const gy = 1.0 - ((ln.y0 + ln.y1) * 0.5 / viewportH);
          if (gx < -0.1 || gx > 1.1 || gy < -0.1 || gy > 1.1) continue;
          glowPos[glowCount * 3 + 0] = gx;
          glowPos[glowCount * 3 + 1] = gy;
          // Tight tracer glow so infantry rifle volleys don't create giant blinding halos
          glowPos[glowCount * 3 + 2] = 0.018;
          glowCol[glowCount * 3 + 0] = ln.r * 0.65;
          glowCol[glowCount * 3 + 1] = ln.g * 0.65;
          glowCol[glowCount * 3 + 2] = ln.b * 0.65;
          glowCount++;
        }
        for (let i = 0; i < rects.length && glowCount < 12; i++) {
          const r = rects[i];
          if (r.w < 3 || r.a < 0.45 || (r.r < 0.7 && r.g < 0.7)) continue;
          const gx = (r.x + r.w * 0.5) / viewportW;
          const gy = 1.0 - (r.y + r.h * 0.5) / viewportH;
          if (gx < -0.1 || gx > 1.1 || gy < -0.1 || gy > 1.1) continue;
          glowPos[glowCount * 3 + 0] = gx;
          glowPos[glowCount * 3 + 1] = gy;
          // Scale glow with particle size: small muzzle flash stays tiny, large explosions stay bright
          glowPos[glowCount * 3 + 2] = Math.min(0.075, Math.max(0.018, r.w * 0.006));
          glowCol[glowCount * 3 + 0] = r.r;
          glowCol[glowCount * 3 + 1] = r.g;
          glowCol[glowCount * 3 + 2] = r.b;
          glowCount++;
        }
      }

      gl.useProgram(this.postProg);
      gl.bindVertexArray(this.postVao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.sceneColorTex);
      gl.uniform1i(this.uLoc(this.postProg, 'uSceneTex'), 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.sceneDepthTex);
      gl.uniform1i(this.uLoc(this.postProg, 'uDepthTex'), 1);
      gl.uniform2f(this.uLoc(this.postProg, 'uViewport'), viewportW, viewportH);
      gl.uniform1f(this.uLoc(this.postProg, 'uSsao'), zEffects.ssao ? 1.0 : 0.0);
      gl.uniform1f(this.uLoc(this.postProg, 'uDepthHaze'), zEffects.depthHaze ? 1.0 : 0.0);
      gl.uniform1f(this.uLoc(this.postProg, 'uDof'), zEffects.depthOfField ? 1.0 : 0.0);
      gl.uniform1f(this.uLoc(this.postProg, 'uDynamicGlow'), zEffects.dynamicGlow ? 1.0 : 0.0);
      gl.uniform1f(this.uLoc(this.postProg, 'uSsr'), zEffects.ssr ? 1.0 : 0.0);
      gl.uniform1f(this.uLoc(this.postProg, 'uHasDepth'), useZBuf ? 1.0 : 0.0);
      gl.uniform1f(this.uLoc(this.postProg, 'uDebugZ'), zEffects.debugZBuffer ? 1.0 : 0.0);
      gl.uniform1f(this.uLoc(this.postProg, 'uTime'), timeSec);
      gl.uniform1f(this.uLoc(this.postProg, 'uNightFactor'), nightFactor);
      gl.uniform1f(this.uLoc(this.postProg, 'uMarsTheme'), marsTheme ? 1.0 : 0.0);
      gl.uniform3fv(this.uLoc(this.postProg, 'uColHazeDay'), hexToRgb01(terrainPalette?.hazeDay, defHazeDay));
      gl.uniform3fv(this.uLoc(this.postProg, 'uGlowPos[0]'), glowPos);
      gl.uniform3fv(this.uLoc(this.postProg, 'uGlowCol[0]'), glowCol);
      gl.uniform1i(this.uLoc(this.postProg, 'uGlowCount'), glowCount);
      gl.uniform1f(this.uLoc(this.postProg, 'uBrightness'), brightnessExposure);
      gl.uniform1f(this.uLoc(this.postProg, 'uAcesToneMap'), finalAcesOn ? 1.0 : 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    } else {
      gl.useProgram(this.tonemapProg);
      gl.bindVertexArray(this.postVao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.sceneColorTex);
      gl.uniform1i(this.uLoc(this.tonemapProg, 'uTex'), 0);
      gl.uniform1f(this.uLoc(this.tonemapProg, 'uBrightness'), brightnessExposure);
      gl.uniform1f(this.uLoc(this.tonemapProg, 'uAcesToneMap'), finalAcesOn ? 1.0 : 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    gl.bindVertexArray(null);
  }

  public dispose() {
    const gl = this.gl;
    gl.deleteBuffer(this.terrainVbo);
    gl.deleteBuffer(this.terrainIbo);
    gl.deleteBuffer(this.quadBuf);
    gl.deleteBuffer(this.spriteInstanceBuf);
    gl.deleteBuffer(this.shadowInstanceBuf);
    gl.deleteBuffer(this.forestPolyVbo);
    gl.deleteBuffer(this.particleInstanceBuf);
    gl.deleteBuffer(this.lineBuf);
    gl.deleteVertexArray(this.terrainVao);
    gl.deleteVertexArray(this.spriteVao);
    gl.deleteVertexArray(this.shadowVao);
    gl.deleteVertexArray(this.forestPolyVao);
    gl.deleteVertexArray(this.particleVao);
    gl.deleteVertexArray(this.lineVao);
    gl.deleteVertexArray(this.postVao);
    gl.deleteTexture(this.maskTex);
    gl.deleteTexture(this.trailTex);
    gl.deleteTexture(this.fogTex);
    gl.deleteTexture(this.atlasTex);
    if (this.shadowAtlasTex) gl.deleteTexture(this.shadowAtlasTex);
    for (const extra of this.extraAtlases) {
      gl.deleteTexture(extra.atlasTex);
      if (extra.shadowAtlasTex) gl.deleteTexture(extra.shadowAtlasTex);
    }
    gl.deleteTexture(this.sceneColorTex);
    gl.deleteTexture(this.sceneDepthTex);
    gl.deleteTexture(this.terrainColorTex);
    gl.deleteTexture(this.lightTex);
    gl.deleteTexture(this.lightSampleTex);
    gl.deleteTexture(this.giTex);
    gl.deleteTexture(this.smoothBedTex);
    gl.deleteTexture(this.noiseTex);
    gl.deleteTexture(this.cloudTex);
    gl.deleteFramebuffer(this.sceneFbo);
    gl.deleteFramebuffer(this.lightFbo);
    gl.deleteFramebuffer(this.lightSampleFbo);
    gl.deleteFramebuffer(this.terrainFbo);
    gl.deleteFramebuffer(this.cloudFbo);
    gl.deleteProgram(this.terrainProg);
    gl.deleteProgram(this.terrainDepthProg);
    gl.deleteProgram(this.cloudProg);
    gl.deleteProgram(this.spriteFlatProg);
    gl.deleteProgram(this.ssrTagProg);
    gl.deleteProgram(this.shadowProg);
    gl.deleteProgram(this.forestShadowProg);
    gl.deleteProgram(this.particleProg);
    gl.deleteProgram(this.lineProg);
    gl.deleteProgram(this.postProg);
    gl.deleteProgram(this.blitProg);
    gl.deleteProgram(this.tonemapProg);
  }
}
