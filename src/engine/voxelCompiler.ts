import { VoxelAsset, VoxelPart, VIEW_VEC } from './types';

export type Mat3 = [
  number, number, number,
  number, number, number,
  number, number, number
];

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function matMul(a: Mat3, b: Mat3): Mat3 {
  return [
    a[0] * b[0] + a[1] * b[3] + a[2] * b[6],
    a[0] * b[1] + a[1] * b[4] + a[2] * b[7],
    a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
    a[3] * b[0] + a[4] * b[3] + a[5] * b[6],
    a[3] * b[1] + a[4] * b[4] + a[5] * b[7],
    a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
    a[6] * b[0] + a[7] * b[3] + a[8] * b[6],
    a[6] * b[1] + a[7] * b[4] + a[8] * b[7],
    a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
  ];
}

export function rotMatXYZ(deg: number[]): Mat3 {
  const rx = (deg[0] || 0) * Math.PI / 180;
  const ry = (deg[1] || 0) * Math.PI / 180;
  const rz = (deg[2] || 0) * Math.PI / 180;
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);
  const Rx: Mat3 = [1, 0, 0, 0, cx, -sx, 0, sx, cx];
  const Ry: Mat3 = [cy, 0, sy, 0, 1, 0, -sy, 0, cy];
  const Rz: Mat3 = [cz, -sz, 0, sz, cz, 0, 0, 0, 1];
  return matMul(Rz, matMul(Ry, Rx));
}

export function applyMat(m: Mat3, v: [number, number, number]): [number, number, number] {
  return [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
  ];
}

export function transposeMat(m: Mat3): Mat3 {
  return [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
}

export function sub3(a: [number, number, number], b: [number, number, number]): [number, number, number] {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function add3(a: [number, number, number], b: [number, number, number]): [number, number, number] {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function projectIso(p: [number, number, number]): [number, number] {
  return [p[0] - p[2], (p[0] + p[2]) * 0.5 - p[1]];
}

export function getSunVector(sunAzimuth: number, sunElevation: number): [number, number, number] {
  const az = sunAzimuth * Math.PI / 180;
  const el = sunElevation * Math.PI / 180;
  const cosEl = Math.cos(el);
  return [cosEl * Math.cos(az), Math.sin(el), cosEl * Math.sin(az)];
}

export interface CompiledPart {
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
  surfMask: Uint8Array;
  isStatic: boolean;
  ox0: number;
  oy0: number;
  oz0: number;
}

export interface CompiledAsset {
  asset: VoxelAsset;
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
  partList: CompiledPart[];
  partsByName: Record<string, CompiledPart>;
  parentOf: Map<string, string | undefined>;
  totalSurfFaces: number;
  totalSolidVoxels: number;
  // Packed static instanced face buffer: 2 uint32s per face
  packedFaces: Uint32Array;
  faceCount: number;
  hasDynamicParts: boolean;
  animNames: string[];
}

const DEFAULT_PART_PARENTS: Record<string, string[]> = {
  pelvis: ['horseBody'],
  torso: ['pelvis', 'horseBody'],
  neck: ['torso', 'body'],
  head: ['torso', 'neck', 'body'],
  flag: ['torso', 'horseBody'],
  armL: ['torso', 'body'],
  armR: ['torso', 'body'],
};

function resolvePartParent(partName: string, parts: Record<string, VoxelPart>): string | undefined {
  const part = parts[partName];
  if (!part) return undefined;
  if (part.parent !== undefined) {
    const p = String(part.parent).trim();
    if (!p || p === 'none' || p === 'root') return undefined;
    return p !== partName && parts[p] ? p : undefined;
  }
  const cands = DEFAULT_PART_PARENTS[partName];
  if (!cands) return undefined;
  for (const c of cands) if (c !== partName && parts[c]) return c;
  return undefined;
}

function classifyMaterial(r: number, g: number, b: number, isLight: boolean): { spec: number; rough: number } {
  if (isLight) return { spec: 0.0, rough: 1.0 };
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const maxC = Math.max(rn, gn, bn);
  const minC = Math.min(rn, gn, bn);
  const sat = maxC > 1e-4 ? (maxC - minC) / maxC : 0;
  // Gold / brass ornaments (warm high luminance yellow-orange)
  if (rn > 0.72 && gn > 0.50 && bn < 0.55 && sat > 0.35) {
    return { spec: 0.75, rough: 0.24 };
  }
  // Glazed roof tiles / jade / water / lacquered red
  if ((gn > 0.35 && sat > 0.25) || (bn > 0.42 && sat > 0.2) || (rn > 0.55 && gn < 0.25 && bn < 0.25)) {
    return { spec: 0.38, rough: 0.38 };
  }
  // Matte stone / wood / foliage
  return { spec: 0.08, rough: 0.85 };
}

const compiledCache = new WeakMap<VoxelAsset, CompiledAsset>();

export function getCompiledAsset(asset: VoxelAsset): CompiledAsset {
  const hit = compiledCache.get(asset);
  if (hit) return hit;

  const charToPal = new Int16Array(65536).fill(-1);
  const palR: number[] = [];
  const palG: number[] = [];
  const palB: number[] = [];
  const palIsLight: number[] = [];
  const palGlow: number[] = [];
  const palBlinkOn: number[] = [];
  const palBlinkOff: number[] = [];
  const palSpec: number[] = [];
  const palRough: number[] = [];

  const lights = asset.lights || {};
  for (const [k, hex] of Object.entries(asset.palette || {})) {
    if (k === '0' || !/^#[0-9a-fA-F]{6}$/.test(hex)) continue;
    const code = k.charCodeAt(0);
    const id = palR.length;
    charToPal[code] = id;
    const n = parseInt(hex.slice(1), 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    palR.push(r);
    palG.push(g);
    palB.push(b);
    const ld = lights[k];
    if (ld) {
      palIsLight.push(1);
      palGlow.push(ld.glow || 1.5);
      palBlinkOn.push(ld.blink ? ld.blink[0] : 1);
      palBlinkOff.push(ld.blink ? ld.blink[1] : 0);
      palSpec.push(0);
      palRough.push(1);
    } else {
      palIsLight.push(0);
      palGlow.push(0);
      palBlinkOn.push(1);
      palBlinkOff.push(0);
      const mat = classifyMaterial(r, g, b, false);
      palSpec.push(mat.spec);
      palRough.push(mat.rough);
    }
  }

  const parts = asset.parts || {};
  const parentOf = new Map<string, string | undefined>();
  for (const name of Object.keys(parts)) {
    parentOf.set(name, resolvePartParent(name, parts));
  }

  const anims = Object.values(asset.animations || {});
  const partHasMotion = (name: string): boolean => {
    for (const clip of anims) {
      const tr = clip.tracks && clip.tracks[name];
      if (!tr || !tr.length) continue;
      for (const kf of tr) {
        const r = kf[1], p = kf[2];
        if (r && (r[0] !== 0 || r[1] !== 0 || r[2] !== 0)) return true;
        if (p && (p[0] !== 0 || p[1] !== 0 || p[2] !== 0)) return true;
      }
    }
    return false;
  };
  const isPartStatic = (name: string): boolean => {
    let cur: string | undefined = name;
    const seen = new Set<string>();
    while (cur && !seen.has(cur)) {
      if (partHasMotion(cur)) return false;
      seen.add(cur);
      cur = parentOf.get(cur);
    }
    return true;
  };

  const partList: CompiledPart[] = [];
  const partsByName: Record<string, CompiledPart> = {};
  let totalSurfFaces = 0;
  let totalSolidVoxels = 0;
  let hasDynamicParts = false;

  for (const name of Object.keys(parts)) {
    const part = parts[name];
    const sx = part.size[0], sy = part.size[1], sz = part.size[2];
    if (sx <= 0 || sy <= 0 || sz <= 0) continue;
    const layers = part.layers || [];
    const total = sx * sy * sz;
    const gridPal = new Int16Array(total).fill(-1);
    let solidCount = 0;

    for (let y = 0; y < sy; y++) {
      const layer = layers[y] || '';
      if (!layer) continue;
      const yOff = y * sz * sx;
      for (let z = 0; z < sz; z++) {
        const rowOff = z * sx;
        const gOff = yOff + rowOff;
        const maxX = Math.min(sx, layer.length - rowOff);
        for (let x = 0; x < maxX; x++) {
          const pId = charToPal[layer.charCodeAt(rowOff + x)];
          if (pId >= 0) {
            gridPal[gOff + x] = pId;
            solidCount++;
          }
        }
      }
    }

    const isStatic = isPartStatic(name);
    if (!isStatic) hasDynamicParts = true;

    const solidX = new Uint16Array(solidCount);
    const solidY = new Uint16Array(solidCount);
    const solidZ = new Uint16Array(solidCount);
    const solidPal = new Uint16Array(solidCount);
    const tmpSurfX: number[] = [];
    const tmpSurfY: number[] = [];
    const tmpSurfZ: number[] = [];
    const tmpSurfPal: number[] = [];
    const tmpSurfMask: number[] = [];
    let si = 0;
    const layerStride = sx * sz;

    for (let y = 0; y < sy; y++) {
      const yOff = y * layerStride;
      for (let z = 0; z < sz; z++) {
        const zOff = yOff + z * sx;
        for (let x = 0; x < sx; x++) {
          const idx = zOff + x;
          const pId = gridPal[idx];
          if (pId < 0) continue;
          solidX[si] = x;
          solidY[si] = y;
          solidZ[si] = z;
          solidPal[si] = pId;
          si++;

          let mask = 0;
          if (y === sy - 1 || gridPal[idx + layerStride] < 0) mask |= 1;  // +Y
          if (z === sz - 1 || gridPal[idx + sx] < 0)          mask |= 2;  // +Z
          if (z === 0      || gridPal[idx - sx] < 0)          mask |= 4;  // -Z
          if (x === sx - 1 || gridPal[idx + 1] < 0)           mask |= 8;  // +X
          if (x === 0      || gridPal[idx - 1] < 0)           mask |= 16; // -X
          if (!isStatic && (y === 0 || gridPal[idx - layerStride] < 0)) mask |= 32; // -Y for tilting dynamic parts
          if (mask !== 0) {
            tmpSurfX.push(x);
            tmpSurfY.push(y);
            tmpSurfZ.push(z);
            tmpSurfPal.push(pId);
            tmpSurfMask.push(mask);
            // Count exposed bits
            let m = mask;
            while (m) {
              totalSurfFaces += m & 1;
              m >>>= 1;
            }
          }
        }
      }
    }

    totalSolidVoxels += solidCount;
    const cp: CompiledPart = {
      index: partList.length,
      name,
      part,
      sx,
      sy,
      sz,
      solidCount,
      solidX,
      solidY,
      solidZ,
      solidPal,
      surfCount: tmpSurfX.length,
      surfX: Uint16Array.from(tmpSurfX),
      surfY: Uint16Array.from(tmpSurfY),
      surfZ: Uint16Array.from(tmpSurfZ),
      surfPal: Uint16Array.from(tmpSurfPal),
      surfMask: Uint8Array.from(tmpSurfMask),
      isStatic,
      ox0: part.offset[0] + 0.5,
      oy0: part.offset[1] + 0.5,
      oz0: part.offset[2] + 0.5,
    };
    partList.push(cp);
    partsByName[name] = cp;
  }

  // Pack all exposed faces into a flat Uint32Array (2 uint32s per face) for single-VBO WebGL2 instanced rendering
  const packedFaces = new Uint32Array(totalSurfFaces * 2);
  let fiOut = 0;
  for (let pi = 0; pi < partList.length; pi++) {
    const cp = partList[pi];
    const sX = cp.surfX, sY = cp.surfY, sZ = cp.surfZ, sP = cp.surfPal, sM = cp.surfMask;
    const pIdxBits = (pi & 4095) << 15;
    for (let i = 0; i < cp.surfCount; i++) {
      const mask = sM[i];
      const w0 = (sX[i] & 1023) | ((sY[i] & 1023) << 10) | ((sZ[i] & 1023) << 20);
      const palBits = sP[i] & 4095;
      for (let fi = 0; fi < 6; fi++) {
        if (mask & (1 << fi)) {
          packedFaces[fiOut] = w0 >>> 0;
          packedFaces[fiOut + 1] = (palBits | (fi << 12) | pIdxBits) >>> 0;
          fiOut += 2;
        }
      }
    }
  }

  const compiled: CompiledAsset = {
    asset,
    palCount: palR.length,
    palR: Uint8Array.from(palR),
    palG: Uint8Array.from(palG),
    palB: Uint8Array.from(palB),
    palIsLight: Uint8Array.from(palIsLight),
    palGlow: Float32Array.from(palGlow),
    palBlinkOn: Uint16Array.from(palBlinkOn),
    palBlinkOff: Uint16Array.from(palBlinkOff),
    palSpecular: Float32Array.from(palSpec),
    palRoughness: Float32Array.from(palRough),
    partList,
    partsByName,
    parentOf,
    totalSurfFaces,
    totalSolidVoxels,
    packedFaces,
    faceCount: fiOut >>> 1,
    hasDynamicParts,
    animNames: Object.keys(asset.animations || {}),
  };

  compiledCache.set(asset, compiled);
  return compiled;
}


export function samplePose(
  asset: VoxelAsset,
  clipName: string,
  timeSec: number
): Map<string, { rot: [number, number, number]; pos: [number, number, number] }> {
  const pose = new Map<string, { rot: [number, number, number]; pos: [number, number, number] }>();

  const clip = asset.animations?.[clipName];
  if (!clip) return pose;
  const dur = Math.max(0.01, clip.duration || 1);
  const rawT = timeSec / dur;
  const hasEndKf = clip.loop && Object.values(clip.tracks || {}).some((keys) => Array.isArray(keys) && keys.some((k) => k[0] >= 1 - 1e-5));
  const t = clip.loop
    ? (hasEndKf && Math.abs(rawT - 1) <= 1e-6 ? 1 : ((rawT % 1) + 1) % 1)
    : clamp(rawT, 0, 1);

  for (const part of Object.keys(clip.tracks || {})) {
    const keys = clip.tracks[part];
    if (!keys || !keys.length) continue;
    const sorted = keys.length > 1 ? [...keys].sort((a, b) => a[0] - b[0]) : keys;
    let a = sorted[0], b = sorted[sorted.length - 1];
    for (let i = 0; i < sorted.length - 1; i++) {
      if (t >= sorted[i][0] && t <= sorted[i + 1][0]) {
        a = sorted[i];
        b = sorted[i + 1];
        break;
      }
    }
    const span = Math.max(1e-6, b[0] - a[0]);
    const f = clamp((t - a[0]) / span, 0, 1);
    const lerp3 = (p?: number[], q?: number[]): [number, number, number] => {
      const pp = p || [0, 0, 0];
      const qq = q || [0, 0, 0];
      return [
        pp[0] + (qq[0] - pp[0]) * f,
        pp[1] + (qq[1] - pp[1]) * f,
        pp[2] + (qq[2] - pp[2]) * f,
      ];
    };
    pose.set(part, { rot: lerp3(a[1], b[1]), pos: lerp3(a[2], b[2]) });
  }
  return pose;
}

export interface PreparedPart {
  cp: CompiledPart;
  M: Mat3;
  T: [number, number, number];
  isExactAxis: boolean;
}

export function resolvePartTransforms(
  compiled: CompiledAsset,
  anim: string,
  timeSec: number,
  yawDeg: number
): PreparedPart[] {
  const { asset, partList, parentOf } = compiled;
  const parts = asset.parts || {};
  const pose = samplePose(asset, anim, timeSec);
  const yawMat = rotMatXYZ([0, yawDeg, 0]);
  const hasExplicitFK =
    asset.rig === 'fk' || Object.values(parts).some((p) => p.parent !== undefined);

  const modelXform = new Map<string, { R: Mat3; t: [number, number, number] }>();
  const visiting = new Set<string>();

  const resolveModel = (name: string): { R: Mat3; t: [number, number, number] } => {
    const hit = modelXform.get(name);
    if (hit) return hit;
    const part = parts[name];
    if (!part || visiting.has(name)) {
      return { R: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] };
    }
    visiting.add(name);
    const parentName = parentOf.get(name);
    const wp = parentName && parentName !== name ? resolveModel(parentName) : undefined;
    visiting.delete(name);

    const p = pose.get(name) || { rot: [0, 0, 0], pos: [0, 0, 0] };
    let res: { R: Mat3; t: [number, number, number] };

    if (!wp) {
      const R = rotMatXYZ(p.rot);
      res = { R, t: sub3(add3(part.pivot, p.pos), applyMat(R, part.pivot)) };
    } else if (hasExplicitFK) {
      const Rl = rotMatXYZ(p.rot);
      const tl = sub3(add3(part.pivot, p.pos), applyMat(Rl, part.pivot));
      res = { R: matMul(wp.R, Rl), t: add3(applyMat(wp.R, tl), wp.t) };
    } else {
      const hasTrack = Boolean(asset.animations?.[anim]?.tracks?.[name]?.length);
      if (!hasTrack) {
        res = wp;
      } else {
        const Rdesired = rotMatXYZ(p.rot);
        const Rl = matMul(transposeMat(wp.R), Rdesired);
        const tl = sub3(add3(part.pivot, p.pos), applyMat(Rl, part.pivot));
        res = { R: matMul(wp.R, Rl), t: add3(applyMat(wp.R, tl), wp.t) };
      }
    }
    modelXform.set(name, res);
    return res;
  };

  const out: PreparedPart[] = [];
  for (let i = 0; i < partList.length; i++) {
    const cp = partList[i];
    const w = resolveModel(cp.name);
    const M = yawDeg === 0 ? w.R : matMul(yawMat, w.R);
    const T = yawDeg === 0 ? w.t : applyMat(yawMat, w.t);
    const isExactAxis =
      Math.abs(Math.abs(M[0]) + Math.abs(M[1]) + Math.abs(M[2]) - 1) < 1e-4 &&
      Math.abs(Math.abs(M[3]) + Math.abs(M[4]) + Math.abs(M[5]) - 1) < 1e-4 &&
      Math.abs(Math.abs(M[6]) + Math.abs(M[7]) + Math.abs(M[8]) - 1) < 1e-4 &&
      (Math.abs(M[0]) < 1e-4 || Math.abs(Math.abs(M[0]) - 1) < 1e-4) &&
      (Math.abs(M[1]) < 1e-4 || Math.abs(Math.abs(M[1]) - 1) < 1e-4) &&
      (Math.abs(M[3]) < 1e-4 || Math.abs(Math.abs(M[3]) - 1) < 1e-4) &&
      (Math.abs(M[4]) < 1e-4 || Math.abs(Math.abs(M[4]) - 1) < 1e-4);
    out.push({ cp, M, T, isExactAxis });
  }
  return out;
}

export interface ModelVolume {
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
  voxelPal: Uint8Array; // 0 = empty, 1..palCount = palId + 1 (or 255 wrap check)
  brickOcc: Uint8Array; // 4x4x4 coarse brick occupancy (0 or 1)
  lightPositions: Float32Array; // [x, y, z, palId] * lightCount
  lightCount: number;
  versionKey: string;
}

interface StaticModelCache {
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
  staticLights: number[]; // x, y, z, palId
  /** Light statis di-pack sekali — frame statis memakai ulang (zero-copy). */
  staticLightPositions: Float32Array;
  staticLightCount: number;
  /** Scratch pose dinamis per aset — dialokasikan sekali, dipakai ulang tiap frame. */
  dynVoxelPal?: Uint8Array;
  dynBrickOcc?: Uint8Array;
  dynLights?: number[];
  dynLightPositions?: Float32Array;
}

const staticVolCache = new WeakMap<CompiledAsset, StaticModelCache>();

function computeModelBounds(prepared: PreparedPart[]) {
  let wMinX = Infinity, wMaxX = -Infinity;
  let wMinY = Infinity, wMaxY = -Infinity;
  let wMinZ = Infinity, wMaxZ = -Infinity;
  for (const prt of prepared) {
    const { cp, M, T } = prt;
    for (const dx of [0, cp.sx - 1]) {
      for (const dy of [0, cp.sy - 1]) {
        for (const dz of [0, cp.sz - 1]) {
          const wx = cp.ox0 + dx, wy = cp.oy0 + dy, wz = cp.oz0 + dz;
          const cx = M[0] * wx + M[1] * wy + M[2] * wz + T[0];
          const cy = M[3] * wx + M[4] * wy + M[5] * wz + T[1];
          const cz = M[6] * wx + M[7] * wy + M[8] * wz + T[2];
          if (cx < wMinX) wMinX = cx; if (cx > wMaxX) wMaxX = cx;
          if (cy < wMinY) wMinY = cy; if (cy > wMaxY) wMaxY = cy;
          if (cz < wMinZ) wMinZ = cz; if (cz > wMaxZ) wMaxZ = cz;
        }
      }
    }
  }
  return { wMinX, wMaxX, wMinY, wMaxY, wMinZ, wMaxZ };
}

function stampPartVolume(
  prt: PreparedPart,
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
  lightOut: number[]
) {
  const { cp, M, T } = prt;
  const { solidCount, solidX, solidY, solidZ, solidPal, ox0, oy0, oz0 } = cp;
  const gRow = gSx, gSlice = gSx * gSy;
  const bRow = bSx, bSlice = bSx * bSy;
  const m0 = M[0], m1 = M[1], m2 = M[2], t0 = T[0];
  const m3 = M[3], m4 = M[4], m5 = M[5], t1 = T[1];
  const m6 = M[6], m7 = M[7], m8 = M[8], t2 = T[2];

  if (prt.isExactAxis) {
    const im0 = Math.round(m0), im1 = Math.round(m1), im2 = Math.round(m2);
    const im3 = Math.round(m3), im4 = Math.round(m4), im5 = Math.round(m5);
    const im6 = Math.round(m6), im7 = Math.round(m7), im8 = Math.round(m8);
    const baseIx = Math.floor(m0 * ox0 + m1 * oy0 + m2 * oz0 + t0) - bMinX;
    const baseIy = Math.floor(m3 * ox0 + m4 * oy0 + m5 * oz0 + t1) - bMinY;
    const baseIz = Math.floor(m6 * ox0 + m7 * oy0 + m8 * oz0 + t2) - bMinZ;
    for (let i = 0; i < solidCount; i++) {
      const x = solidX[i], y = solidY[i], z = solidZ[i];
      const ix = baseIx + im0 * x + im1 * y + im2 * z;
      const iy = baseIy + im3 * x + im4 * y + im5 * z;
      const iz = baseIz + im6 * x + im7 * y + im8 * z;
      if (ix >= 0 && ix < gSx && iy >= 0 && iy < gSy && iz >= 0 && iz < gSz) {
        const pId = solidPal[i];
        const vi = iz * gSlice + iy * gRow + ix;
        voxelPal[vi] = (pId + 1) & 255;
        brickOcc[(iz >>> 2) * bSlice + (iy >>> 2) * bRow + (ix >>> 2)] = 1;
        if (palIsLight[pId]) {
          lightOut.push(bMinX + ix + 0.5, bMinY + iy + 0.5, bMinZ + iz + 0.5, pId);
        }
      }
    }
    return;
  }

  const bx0 = m0 * ox0 + m1 * oy0 + m2 * oz0 + t0;
  const by0 = m3 * ox0 + m4 * oy0 + m5 * oz0 + t1;
  const bz0 = m6 * ox0 + m7 * oy0 + m8 * oz0 + t2;
  for (let i = 0; i < solidCount; i++) {
    const x = solidX[i], y = solidY[i], z = solidZ[i];
    const wx = bx0 + m0 * x + m1 * y + m2 * z;
    const wy = by0 + m3 * x + m4 * y + m5 * z;
    const wz = bz0 + m6 * x + m7 * y + m8 * z;
    const ix = Math.floor(wx) - bMinX;
    const iy = Math.floor(wy) - bMinY;
    const iz = Math.floor(wz) - bMinZ;
    if (ix >= 0 && ix < gSx && iy >= 0 && iy < gSy && iz >= 0 && iz < gSz) {
      const pId = solidPal[i];
      const vi = iz * gSlice + iy * gRow + ix;
      voxelPal[vi] = (pId + 1) & 255;
      brickOcc[(iz >>> 2) * bSlice + (iy >>> 2) * bRow + (ix >>> 2)] = 1;
      if (palIsLight[pId]) {
        lightOut.push(wx, wy, wz, pId);
      }
    }
  }
}

export function buildModelSpaceVolume(
  compiled: CompiledAsset,
  anim: string,
  timeSec: number,
  maxTex3DSize = 2048
): { volume: ModelVolume; preparedZero: PreparedPart[] } {
  const preparedZero = resolvePartTransforms(compiled, anim, timeSec, 0);
  let sc = staticVolCache.get(compiled);

  if (!sc) {
    const b = computeModelBounds(preparedZero);
    const PAD = 10;
    const bMinX = Math.floor(b.wMinX) - PAD;
    const bMinY = Math.floor(b.wMinY) - PAD;
    const bMinZ = Math.floor(b.wMinZ) - PAD;
    const gSx = Math.min(maxTex3DSize, Math.max(8, Math.ceil(b.wMaxX) - bMinX + PAD + 2));
    const gSy = Math.min(maxTex3DSize, Math.max(8, Math.ceil(b.wMaxY) - bMinY + PAD + 2));
    const gSz = Math.min(maxTex3DSize, Math.max(8, Math.ceil(b.wMaxZ) - bMinZ + PAD + 2));
    const bSx = (gSx + 3) >>> 2;
    const bSy = (gSy + 3) >>> 2;
    const bSz = (gSz + 3) >>> 2;

    const staticVoxelPal = new Uint8Array(gSx * gSy * gSz);
    const staticBrickOcc = new Uint8Array(bSx * bSy * bSz);
    const staticLights: number[] = [];

    for (const prt of preparedZero) {
      if (prt.cp.isStatic) {
        stampPartVolume(
          prt,
          compiled.palIsLight,
          staticVoxelPal,
          staticBrickOcc,
          bMinX, bMinY, bMinZ,
          gSx, gSy, gSz,
          bSx, bSy,
          staticLights
        );
      }
    }

    sc = {
      bMinX, bMinY, bMinZ,
      gSx, gSy, gSz,
      bSx, bSy, bSz,
      wMinX: b.wMinX, wMaxX: b.wMaxX,
      wMinY: b.wMinY, wMaxY: b.wMaxY,
      wMinZ: b.wMinZ, wMaxZ: b.wMaxZ,
      staticVoxelPal,
      staticBrickOcc,
      staticLights,
      staticLightPositions: packLights(staticLights),
      staticLightCount: packedLightCount(staticLights),
    };
    staticVolCache.set(compiled, sc);
  }

  const dynBounds = compiled.hasDynamicParts ? computeModelBounds(preparedZero) : sc;

  if (!compiled.hasDynamicParts) {
    // Aset statis murni: volume cache DIPAKAI LANGSUNG (zero-copy per frame) —
    // versionKey konstan agar uploadVolume melewati re-upload 3D texture di
    // semua sudut/frame bake (hemat bandwidth & memori).
    return {
      preparedZero,
      volume: {
        bMinX: sc.bMinX,
        bMinY: sc.bMinY,
        bMinZ: sc.bMinZ,
        gSx: sc.gSx,
        gSy: sc.gSy,
        gSz: sc.gSz,
        bSx: sc.bSx,
        bSy: sc.bSy,
        bSz: sc.bSz,
        wMinX: dynBounds.wMinX,
        wMaxX: dynBounds.wMaxX,
        wMinY: dynBounds.wMinY,
        wMaxY: dynBounds.wMaxY,
        wMinZ: dynBounds.wMinZ,
        wMaxZ: dynBounds.wMaxZ,
        voxelPal: sc.staticVoxelPal,
        brickOcc: sc.staticBrickOcc,
        lightPositions: sc.staticLightPositions,
        lightCount: sc.staticLightCount,
        versionKey: 'static',
      },
    };
  }

  // Pose dinamis: salin ke scratch per-aset (alokasi sekali, zero-GC per frame).
  if (!sc.dynVoxelPal) {
    sc.dynVoxelPal = new Uint8Array(sc.staticVoxelPal.length);
    sc.dynBrickOcc = new Uint8Array(sc.staticBrickOcc.length);
    sc.dynLights = [];
    sc.dynLightPositions = new Float32Array(256 * 4);
  }
  const voxelPal = sc.dynVoxelPal;
  const brickOcc = sc.dynBrickOcc!;
  voxelPal.set(sc.staticVoxelPal);
  brickOcc.set(sc.staticBrickOcc);
  const lights = sc.dynLights!;
  lights.length = 0;
  const sl = sc.staticLights;
  for (let i = 0; i < sl.length; i++) lights.push(sl[i]);

  for (const prt of preparedZero) {
    if (!prt.cp.isStatic) {
      stampPartVolume(
        prt,
        compiled.palIsLight,
        voxelPal,
        brickOcc,
        sc.bMinX, sc.bMinY, sc.bMinZ,
        sc.gSx, sc.gSy, sc.gSz,
        sc.bSx, sc.bSy,
        lights
      );
    }
  }

  // Subsample light list if > 256 so NEE stays bounded & super fast
  const lightPositions = sc.dynLightPositions!;
  const outLi = unpackLights(lights, lightPositions);

  return {
    preparedZero,
    volume: {
      bMinX: sc.bMinX,
      bMinY: sc.bMinY,
      bMinZ: sc.bMinZ,
      gSx: sc.gSx,
      gSy: sc.gSy,
      gSz: sc.gSz,
      bSx: sc.bSx,
      bSy: sc.bSy,
      bSz: sc.bSz,
      wMinX: dynBounds.wMinX,
      wMaxX: dynBounds.wMaxX,
      wMinY: dynBounds.wMinY,
      wMaxY: dynBounds.wMaxY,
      wMinZ: dynBounds.wMinZ,
      wMaxZ: dynBounds.wMaxZ,
      voxelPal,
      brickOcc,
      lightPositions,
      lightCount: outLi,
      versionKey: `${anim}:${timeSec.toFixed(4)}`,
    },
  };
}

/** Pack daftar light mentah (x,y,z,palId)*n ke texture row 256×4 float (maks 256 lampu). */
function packLights(raw: number[]): Float32Array {
  const rawLightCount = raw.length >>> 2;
  const maxLights = 256;
  const step = rawLightCount > maxLights ? Math.ceil(rawLightCount / maxLights) : 1;
  const lightCount = Math.min(maxLights, Math.ceil(rawLightCount / step));
  const packed = new Float32Array(maxLights * 4);
  let outLi = 0;
  for (let i = 0; i < rawLightCount && outLi < lightCount; i += step) {
    const src = i * 4;
    const dst = outLi * 4;
    packed[dst] = raw[src];
    packed[dst + 1] = raw[src + 1];
    packed[dst + 2] = raw[src + 2];
    packed[dst + 3] = raw[src + 3];
    outLi++;
  }
  return packed;
}

function packedLightCount(raw: number[]): number {
  const rawLightCount = raw.length >>> 2;
  const maxLights = 256;
  const step = rawLightCount > maxLights ? Math.ceil(rawLightCount / maxLights) : 1;
  return Math.min(maxLights, Math.ceil(rawLightCount / step));
}

/** Pack daftar light dinamis ke buffer scratch yang sudah dialokasikan. */
function unpackLights(raw: number[], packed: Float32Array): number {
  const rawLightCount = raw.length >>> 2;
  const maxLights = 256;
  const step = rawLightCount > maxLights ? Math.ceil(rawLightCount / maxLights) : 1;
  const lightCount = Math.min(maxLights, Math.ceil(rawLightCount / step));
  let outLi = 0;
  for (let i = 0; i < rawLightCount && outLi < lightCount; i += step) {
    const src = i * 4;
    const dst = outLi * 4;
    packed[dst] = raw[src];
    packed[dst + 1] = raw[src + 1];
    packed[dst + 2] = raw[src + 2];
    packed[dst + 3] = raw[src + 3];
    outLi++;
  }
  return outLi;
}

export interface SpriteBounds {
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
  fitScale: number;
  originX: number;
  groundY: number;
  baseW: number;
  baseH: number;
}

export function computeSpriteBounds(
  preparedWorld: PreparedPart[],
  sunWorld: [number, number, number],
  viewW: number,
  viewH: number,
  maxDomeDist: number,
  sunSoftness = 0.05,
  voxelScale = 1
): SpriteBounds {
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minDepth = Infinity, maxDepth = -Infinity;
  let gMinX = Infinity, gMaxX = -Infinity;
  let gMinZ = Infinity, gMaxZ = -Infinity;

  const sunDy = Math.max(0.16, sunWorld[1]);
  const effDy = Math.max(0.14, sunWorld[1] - sunSoftness * 0.7);
  const sunSlopeX = sunWorld[0] / sunDy;
  const sunSlopeZ = sunWorld[2] / sunDy;
  const maxRayVert = 520.0 * effDy;
  const penumbraSlope = Math.min(0.16, sunSoftness * 1.35);

  for (const prt of preparedWorld) {
    const { cp, M, T } = prt;
    const x0 = prt.cp.part.offset[0], x1 = x0 + cp.sx;
    const y0 = prt.cp.part.offset[1], y1 = y0 + cp.sy;
    const z0 = prt.cp.part.offset[2], z1 = z0 + cp.sz;
    for (const wx of [x0, x1]) {
      for (const wy of [y0, y1]) {
        for (const wz of [z0, z1]) {
          const cx = M[0] * wx + M[1] * wy + M[2] * wz + T[0];
          const cy = M[3] * wx + M[4] * wy + M[5] * wz + T[1];
          const cz = M[6] * wx + M[7] * wy + M[8] * wz + T[2];

          if (cx < gMinX) gMinX = cx; if (cx > gMaxX) gMaxX = cx;
          if (cz < gMinZ) gMinZ = cz; if (cz > gMaxZ) gMaxZ = cz;

          // Project this corner's cast shadow onto y = 0 along -sunWorld (with cone penumbra pad)
          const h = Math.min(Math.max(0, cy), maxRayVert);
          if (h > 0) {
            const sx = cx - sunSlopeX * h;
            const sz = cz - sunSlopeZ * h;
            const pPad = h * penumbraSlope;
            if (sx - pPad < gMinX) gMinX = sx - pPad;
            if (sx + pPad > gMaxX) gMaxX = sx + pPad;
            if (sz - pPad < gMinZ) gMinZ = sz - pPad;
            if (sz + pPad > gMaxZ) gMaxZ = sz + pPad;
          }

          const [px, py] = projectIso([cx, cy, cz]);
          const d = cx * VIEW_VEC[0] + cy * VIEW_VEC[1] + cz * VIEW_VEC[2];
          if (px < minX) minX = px; if (px > maxX) maxX = px;
          if (py < minY) minY = py; if (py > maxY) maxY = py;
          if (d < minDepth) minDepth = d; if (d > maxDepth) maxDepth = d;
        }
      }
    }
  }

  const domePad = Math.min(18, Math.ceil(maxDomeDist * 0.65) + 4);
  const groundMinX = Math.floor(gMinX - domePad);
  const groundMaxX = Math.ceil(gMaxX + domePad);
  const groundMinZ = Math.floor(gMinZ - domePad);
  const groundMaxZ = Math.ceil(gMaxZ + domePad);

  for (const gx of [groundMinX, groundMaxX]) {
    for (const gz of [groundMinZ, groundMaxZ]) {
      const [px, py] = projectIso([gx, 0, gz]);
      const d = gx * VIEW_VEC[0] + gz * VIEW_VEC[2];
      if (px < minX) minX = px; if (px > maxX) maxX = px;
      if (py < minY) minY = py; if (py > maxY) maxY = py;
      if (d < minDepth) minDepth = d; if (d > maxDepth) maxDepth = d;
    }
  }

  const bw = Math.max(1, maxX - minX);
  const bh = Math.max(1, maxY - minY);
  let fitScale: number;
  if (voxelScale > 0) {
    fitScale = voxelScale;
  } else {
    const pad = Math.max(2, Math.min(viewW, viewH) * 0.04);
    fitScale = Math.max(1, Math.min((viewW - pad * 2) / bw, (viewH - pad * 2) / bh));
  }
  // Map (minX, minY) directly to (0, 0) inside the tight sprite canvas (plus symmetric 2px margin)
  const originX = -minX * fitScale;
  const groundY = -minY * fitScale;
  const baseW = Math.max(4, Math.ceil(bw * fitScale) + 4);
  const baseH = Math.max(4, Math.ceil(bh * fitScale) + 4);

  return {
    minX, maxX, minY, maxY,
    minDepth: Number.isFinite(minDepth) ? minDepth : 0,
    maxDepth: Number.isFinite(maxDepth) ? maxDepth : 1,
    groundMinX, groundMaxX, groundMinZ, groundMaxZ,
    fitScale, originX, groundY, baseW, baseH,
  };
}
