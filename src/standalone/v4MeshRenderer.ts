/**
 * v4MeshRenderer.ts — Lightweight zero-dependency WebGL2 renderer for
 * forge-mesh-v4 (`parts[]`) and Mars V4 (`primitives[]`) JSON assets.
 *
 * Uses the exact same isometric orthographic projection and yaw convention
 * as battle2's voxelPathTracer so the original V4 mesh and baked voxel sprite
 * align side-by-side at every angle and animation frame.
 */

import { V4TrianglePathTracer } from './v4PathTracer';
import { groundV4Source, resolveV4MirrorX, v4AssetScale, type GreedyMeshResult } from './voxelSources';
import { expandDustforgeToForgeV4, isDustforgeAsset } from './svgCadExpand';
import { buildV4ProceduralAtlas, resolveV4Texture } from './v4ProceduralTex';

type Vec3 = [number, number, number];
type Mat3 = [number, number, number, number, number, number, number, number, number];

export interface V4AnimKeyframe {
  t: number;
  rot: Vec3;
  pos: Vec3;
  visible?: boolean;
}

export interface V4AnimClip {
  duration: number;
  loop: boolean;
  tracks: Record<string, V4AnimKeyframe[]>;
}

export interface V4RenderOptions {
  bg: 'light' | 'dark' | 'alpha';
  sunAzimuth: number;
  sunElevation: number;
  sunIntensity: number;
  ambientIntensity: number;
  mirrorX?: boolean;
  zoom?: number;
  panX?: number;
  panY?: number;
  /** Ukuran voxel bake (cm) — menentukan ukuran sel noise kanopi (default 10). */
  voxelCm?: number;
}

interface PartGeo {
  name: string;
  parent: string;
  pivot: Vec3;
  pos: Float32Array;
  norm: Float32Array;
  col: Float32Array;
  mat: Float32Array; // [emissive, rough, metal, opacity]
  tex: Float32Array; // [texId, scale, strength, bump]
  triCount: number;
  vao: WebGLVertexArrayObject | null;
  vbo: WebGLBuffer | null;
  vertCount: number;
  min: Vec3;
  max: Vec3;
}

interface RawMeshBuilder {
  pos: number[];
  norm: number[];
  col: number[];
  mat: number[];
  tex?: number[];
}

const DEFAULT_TEX: [number, number, number, number] = [0, 1, 0, 0];
let activeTex: [number, number, number, number] = DEFAULT_TEX;

// "Compile Mesh" (port voxelgenerator-v4-bvh): boost tessellation global.
// 'full' = 1 (Asli), 0.72 (Ringan), 0.45 (Lowest) — seperti meshQuality v3.
let tessBoostGlobal = 1;
export function setV4MeshTessBoost(v: number): void {
  tessBoostGlobal = Math.max(0.3, Math.min(1, v));
}
/** Baca boost aktif — dipakai cache (getOrVoxelizeV4) supaya hasil voxelisasi
 *  tidak dipakai ulang lintas kualitas compile (Asli/Ringan/Lowest). */
export function getV4MeshTessBoost(): number {
  return tessBoostGlobal;
}
const PART_MAP: Record<string, string> = {
  pelvis: 'pelvis',
  spine: 'torso',
  torso: 'torso',
  neck: 'head',
  head: 'head',
  leftUpperArm: 'armL',
  leftForearm: 'forearmL',
  leftHand: 'forearmL',
  rightUpperArm: 'armR',
  rightForearm: 'forearmR',
  rightHand: 'forearmR',
  leftThigh: 'legL',
  leftShin: 'shinL',
  leftFoot: 'shinL',
  rightThigh: 'legR',
  rightShin: 'shinR',
  rightFoot: 'shinR',
};

const CANON_PARENTS: Record<string, string> = {
  pelvis: '',
  torso: 'pelvis',
  head: 'torso',
  armL: 'torso',
  forearmL: 'armL',
  armR: 'torso',
  forearmR: 'armR',
  backpack: 'torso',
  wingL: 'torso',
  wingR: 'torso',
  weaponR: 'forearmR',
  weaponEx: 'weaponR',
  shieldL: 'forearmL',
  legL: 'pelvis',
  shinL: 'legL',
  legR: 'pelvis',
  shinR: 'legR',
  mountLegFL: 'pelvis',
  mountLegFR: 'pelvis',
  mountLegBL: 'pelvis',
  mountLegBR: 'pelvis',
};

function parseHex(hex: unknown, fallback = '#888888'): Vec3 {
  const s = typeof hex === 'string' ? hex.trim() : '';
  const m = /^#([0-9a-fA-F]{6})$/.exec(s);
  const v = m ? parseInt(m[1], 16) : parseInt(fallback.slice(1), 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

function lerpColor(a: Vec3, b: Vec3, t: number): Vec3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function sampleVertColor(
  t: number,
  bot: Vec3,
  mid: Vec3,
  top: Vec3
): Vec3 {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? lerpColor(bot, mid, c * 2) : lerpColor(mid, top, (c - 0.5) * 2);
}

function mulMat3(a: Mat3, b: Mat3): Mat3 {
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

function eulerXYZRad(rx: number, ry: number, rz: number): Mat3 {
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);
  const mx: Mat3 = [1, 0, 0, 0, cx, -sx, 0, sx, cx];
  const my: Mat3 = [cy, 0, sy, 0, 1, 0, -sy, 0, cy];
  const mz: Mat3 = [cz, -sz, 0, sz, cz, 0, 0, 0, 1];
  // THREE 'XYZ' (Battleforge `rot`): R = Rx * Ry * Rz.
  return mulMat3(mx, mulMat3(my, mz));
}

function eulerDegToMat3(deg: Vec3): Mat3 {
  const d = Math.PI / 180;
  return eulerXYZRad((deg[0] || 0) * d, (deg[1] || 0) * d, (deg[2] || 0) * d);
}

/** Euler pose ala THREE 'XYZ' (R = Rx * Ry * Rz) — samakan dengan Battleforge. */
function poseEulerDegToMat3(deg: Vec3): Mat3 {
  const d = Math.PI / 180;
  const rx = (deg[0] || 0) * d, ry = (deg[1] || 0) * d, rz = (deg[2] || 0) * d;
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);
  const mx: Mat3 = [1, 0, 0, 0, cx, -sx, 0, sx, cx];
  const my: Mat3 = [cy, 0, sy, 0, 1, 0, -sy, 0, cy];
  const mz: Mat3 = [cz, -sz, 0, sz, cz, 0, 0, 0, 1];
  return mulMat3(mx, mulMat3(my, mz));
}

function applyMat3(m: Mat3, v: Vec3): Vec3 {
  return [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
  ];
}

function sub3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function add3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function norm3(v: Vec3): Vec3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

function dot3(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function num(o: Record<string, unknown>, k: string, fb = 0): number {
  const v = o[k];
  return typeof v === 'number' && Number.isFinite(v) ? v : fb;
}

function pushTri(
  b: RawMeshBuilder,
  a: Vec3,
  bPt: Vec3,
  c: Vec3,
  colA: Vec3,
  colB: Vec3,
  colC: Vec3,
  mat: [number, number, number, number],
  smoothNormals?: [Vec3, Vec3, Vec3]
): void {
  const nFace = norm3(cross3(sub3(bPt, a), sub3(c, a)));
  const ns: [Vec3, Vec3, Vec3] = smoothNormals ?? [nFace, nFace, nFace];
  const pts: Vec3[] = [a, bPt, c];
  const cols: Vec3[] = [colA, colB, colC];
  for (let i = 0; i < 3; i++) {
    b.pos.push(pts[i][0], pts[i][1], pts[i][2]);
    b.norm.push(ns[i][0], ns[i][1], ns[i][2]);
    b.col.push(cols[i][0], cols[i][1], cols[i][2]);
    b.mat.push(mat[0], mat[1], mat[2], mat[3]);
    if (b.tex) b.tex.push(activeTex[0], activeTex[1], activeTex[2], activeTex[3]);
  }
}

function pushQuad(
  b: RawMeshBuilder,
  a: Vec3,
  bPt: Vec3,
  c: Vec3,
  d: Vec3,
  colA: Vec3,
  colB: Vec3,
  colC: Vec3,
  colD: Vec3,
  mat: [number, number, number, number],
  smoothNormals?: [Vec3, Vec3, Vec3, Vec3]
): void {
  if (smoothNormals) {
    pushTri(b, a, bPt, c, colA, colB, colC, mat, [smoothNormals[0], smoothNormals[1], smoothNormals[2]]);
    pushTri(b, a, c, d, colA, colC, colD, mat, [smoothNormals[0], smoothNormals[2], smoothNormals[3]]);
  } else {
    pushTri(b, a, bPt, c, colA, colB, colC, mat);
    pushTri(b, a, c, d, colA, colC, colD, mat);
  }
}

function xformBuilder(
  src: RawMeshBuilder,
  scale: Vec3,
  rot: Mat3,
  pos: Vec3,
  dst: RawMeshBuilder
): void {
  const n = src.pos.length / 3;
  for (let i = 0; i < n; i++) {
    const i3 = i * 3;
    const i4 = i * 4;
    const sv: Vec3 = [src.pos[i3] * scale[0], src.pos[i3 + 1] * scale[1], src.pos[i3 + 2] * scale[2]];
    const wp = add3(applyMat3(rot, sv), pos);
    const wn = norm3(applyMat3(rot, [src.norm[i3], src.norm[i3 + 1], src.norm[i3 + 2]]));
    dst.pos.push(wp[0], wp[1], wp[2]);
    dst.norm.push(wn[0], wn[1], wn[2]);
    dst.col.push(src.col[i3], src.col[i3 + 1], src.col[i3 + 2]);
    dst.mat.push(src.mat[i4], src.mat[i4 + 1], src.mat[i4 + 2], src.mat[i4 + 3]);
    if (dst.tex) {
      if (src.tex) dst.tex.push(src.tex[i4], src.tex[i4 + 1], src.tex[i4 + 2], src.tex[i4 + 3]);
      else dst.tex.push(activeTex[0], activeTex[1], activeTex[2], activeTex[3]);
    }
  }
}

function makeBasisFromAxis(dir: Vec3): { u: Vec3; v: Vec3; w: Vec3 } {
  const w = norm3(dir);
  const ref: Vec3 = Math.abs(w[1]) < 0.92 ? [0, 1, 0] : [1, 0, 0];
  const u = norm3(cross3(ref, w));
  const v = norm3(cross3(w, u));
  return { u, v, w };
}

function earClipTriangulate(poly: Array<[number, number]>): Array<[number, number, number]> {
  const n = poly.length;
  if (n < 3) return [];
  if (n === 3) return [[0, 1, 2]];
  let area = 0;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    area += a[0] * b[1] - b[0] * a[1];
  }
  const idx = Array.from({ length: n }, (_, i) => i);
  if (area < 0) idx.reverse();

  const cross2 = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) =>
    (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const ptInTri = (px: number, py: number, a: [number, number], b: [number, number], c: [number, number]) => {
    const c1 = cross2(a[0], a[1], b[0], b[1], px, py);
    const c2 = cross2(b[0], b[1], c[0], c[1], px, py);
    const c3 = cross2(c[0], c[1], a[0], a[1], px, py);
    return c1 >= -1e-7 && c2 >= -1e-7 && c3 >= -1e-7;
  };

  const tris: Array<[number, number, number]> = [];
  let guard = n * n + 10;
  while (idx.length > 3 && guard-- > 0) {
    let clipped = false;
    for (let i = 0; i < idx.length; i++) {
      const iPrev = idx[(i - 1 + idx.length) % idx.length];
      const iCurr = idx[i];
      const iNext = idx[(i + 1) % idx.length];
      const a = poly[iPrev], b = poly[iCurr], c = poly[iNext];
      if (cross2(a[0], a[1], b[0], b[1], c[0], c[1]) <= 1e-7) continue;
      let anyInside = false;
      for (let j = 0; j < idx.length; j++) {
        const k = idx[j];
        if (k === iPrev || k === iCurr || k === iNext) continue;
        const pk = poly[k];
        if (Math.hypot(pk[0] - a[0], pk[1] - a[1]) < 1e-6
         || Math.hypot(pk[0] - b[0], pk[1] - b[1]) < 1e-6
         || Math.hypot(pk[0] - c[0], pk[1] - c[1]) < 1e-6) continue;
        if (ptInTri(pk[0], pk[1], a, b, c)) {
          anyInside = true;
          break;
        }
      }
      if (!anyInside) {
        tris.push([iPrev, iCurr, iNext]);
        idx.splice(i, 1);
        clipped = true;
        break;
      }
    }
    if (!clipped) break;
  }
  if (idx.length === 3) tris.push([idx[0], idx[1], idx[2]]);
  return tris;
}

function buildPrimitiveGeometry(p: Record<string, unknown>, dst: RawMeshBuilder): void {
  const kind = String(p.kind || 'box');
  const mid = parseHex(p.color, '#999999');
  const top = parseHex(p.topColor, String(p.color || '#999999'));
  const bot = parseHex(p.botColor, String(p.color || '#999999'));
  const emissive = p.emissive ? Math.max(0.4, num(p, 'emissiveIntensity', 1.2)) : 0;
  const rough = Math.max(0.05, Math.min(1, num(p, 'roughness', 0.72)));
  const metal = Math.max(0, Math.min(1, num(p, 'metalness', 0.05)));
  // Ryan 23 Des: `opacity`/`density`/`dither` < 1 di V4 BUKAN transparansi — ini
  // penanda NOISE KANOPI (dither prosedural seukuran voxel/ppv) seperti dither
  // jalur voxelize (ditherKeeps). Dirender opaque dengan lubang + jitter warna
  // per sel. Kaca tetap translusen halus: ditandai opacity NEGATIF di buffer mat
  // (shader memakai abs untuk blend, tanda untuk membedakan kaca vs noise).
  const ditherRaw = num(p, 'opacity', num(p, 'density', num(p, 'dither', 1)));
  const ditherAlpha = Math.max(0.05, Math.min(1, ditherRaw));
  const glassAlpha = Math.max(0.25, Math.min(0.95, num(p, 'opacity', 0.55)));
  const mat: [number, number, number, number] = [emissive, rough, metal, p.glass ? -glassAlpha : ditherAlpha];
  const prevTex = activeTex;
  const rTex = resolveV4Texture(p.texture);
  activeTex = [rTex.id, rTex.scale, rTex.strength, rTex.bump];
  const isSmooth = p.shading === 'smooth';

  const rotArr = Array.isArray(p.rot) ? (p.rot as number[]) : [num(p, 'rotX', 0), num(p, 'rotY', 0), num(p, 'rotZ', 0)];
  const rotMat = eulerXYZRad(rotArr[0] || 0, rotArr[1] || 0, rotArr[2] || 0);
  const scArr = Array.isArray(p.scale) ? (p.scale as number[]) : [1, 1, 1];
  const sc: Vec3 = [scArr[0] ?? 1, scArr[1] ?? 1, scArr[2] ?? 1];
  let pos: Vec3 = Array.isArray(p.pos)
    ? [Number(p.pos[0]) || 0, Number(p.pos[1]) || 0, Number(p.pos[2]) || 0]
    : [num(p, 'cx', 0), num(p, 'cy', 0), num(p, 'cz', 0)];

  const tmp: RawMeshBuilder = { pos: [], norm: [], col: [], mat: [] };

  const addBox = (wBot: number, dBot: number, wTop: number, dTop: number, h: number, yCenter = 0) => {
    const h2 = h / 2;
    const y0 = yCenter - h2, y1 = yCenter + h2;
    const b0: Vec3 = [-wBot / 2, y0, -dBot / 2];
    const b1: Vec3 = [wBot / 2, y0, -dBot / 2];
    const b2: Vec3 = [wBot / 2, y0, dBot / 2];
    const b3: Vec3 = [-wBot / 2, y0, dBot / 2];
    const t0: Vec3 = [-wTop / 2, y1, -dTop / 2];
    const t1: Vec3 = [wTop / 2, y1, -dTop / 2];
    const t2: Vec3 = [wTop / 2, y1, dTop / 2];
    const t3: Vec3 = [-wTop / 2, y1, dTop / 2];
    const cB = sampleVertColor(0, bot, mid, top);
    const cT = sampleVertColor(1, bot, mid, top);
    pushQuad(tmp, b3, b2, t2, t3, cB, cB, cT, cT, mat); // +Z
    pushQuad(tmp, b1, b0, t0, t1, cB, cB, cT, cT, mat); // -Z
    pushQuad(tmp, b2, b1, t1, t2, cB, cB, cT, cT, mat); // +X
    pushQuad(tmp, b0, b3, t3, t0, cB, cB, cT, cT, mat); // -X
    pushQuad(tmp, t3, t2, t1, t0, cT, cT, cT, cT, mat); // +Y
    pushQuad(tmp, b0, b1, b2, b3, cB, cB, cB, cB, mat); // -Y
  };

  if (kind === 'ellipsoid') {
    const rx = Math.max(0.005, num(p, 'rx', 0.1));
    const ry = Math.max(0.005, num(p, 'ry', 0.1));
    const rz = Math.max(0.005, num(p, 'rz', 0.1));
    const segU = Math.max(4, Math.min(18, Math.round(num(p, 'radialSegs', 12) * tessBoostGlobal)));
    const segV = Math.max(6, Math.min(12, Math.round(num(p, 'heightSegs', 8))));
    const ring = (iv: number, iu: number): { pt: Vec3; n: Vec3; c: Vec3 } => {
      const v = iv / segV;
      const phi = v * Math.PI;
      const theta = (iu / segU) * Math.PI * 2;
      const nx = Math.sin(phi) * Math.cos(theta);
      const ny = Math.cos(phi);
      const nz = Math.sin(phi) * Math.sin(theta);
      return {
        pt: [nx * rx, ny * ry, nz * rz],
        n: norm3([nx / rx, ny / ry, nz / rz]),
        c: sampleVertColor((ny + 1) * 0.5, bot, mid, top),
      };
    };
    for (let iv = 0; iv < segV; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = ring(iv, iu);
        const bPt = ring(iv, iu + 1);
        const c = ring(iv + 1, iu + 1);
        const d = ring(iv + 1, iu);
        pushQuad(
          tmp,
          a.pt,
          bPt.pt,
          c.pt,
          d.pt,
          a.c,
          bPt.c,
          c.c,
          d.c,
          mat,
          isSmooth ? [a.n, bPt.n, c.n, d.n] : undefined
        );
      }
    }
  } else if (kind === 'cylinder' || kind === 'cone') {
    const hasSeg = p.y0 !== undefined && p.y1 !== undefined;
    let p0: Vec3, p1: Vec3;
    if (hasSeg) {
      const x0 = num(p, 'x0', 0), y0 = num(p, 'y0', 0), z0 = num(p, 'z0', 0);
      const x1 = p.x1 === undefined ? x0 : num(p, 'x1', x0);
      const y1 = num(p, 'y1', 0);
      const z1 = p.z1 === undefined ? z0 : num(p, 'z1', z0);
      p0 = [x0, y0, z0];
      p1 = [x1, y1, z1];
      pos = [0, 0, 0];
    } else {
      const h = Math.max(0.01, num(p, 'height', num(p, 'length', 0.2)));
      p0 = [0, -h / 2, 0];
      p1 = [0, h / 2, 0];
    }
    const r0 = Math.max(0.002, num(p, 'rBot', num(p, 'r', num(p, 'radius', num(p, 'radiusBot', 0.05)))));
    const r1 =
      kind === 'cone' && p.rTop === undefined && p.radiusTop === undefined
        ? 0.001
        : Math.max(0.001, num(p, 'rTop', num(p, 'radiusTop', r0)));
    const segs = Math.max(4, Math.min(20, Math.round(num(p, 'radialSegs', num(p, 'radialSegments', 10)) * tessBoostGlobal)));
    const axis = sub3(p1, p0);
    const len = Math.hypot(axis[0], axis[1], axis[2]) || 0.01;
    const { u, v } = makeBasisFromAxis(axis);
    const yMin = Math.min(p0[1], p1[1]);
    const yMax = Math.max(p0[1], p1[1]);
    const colOfY = (y: number) => sampleVertColor(yMax - yMin > 1e-4 ? (y - yMin) / (yMax - yMin) : 0.5, bot, mid, top);
    const ringPt = (center: Vec3, r: number, i: number): { pt: Vec3; n: Vec3 } => {
      const a = (i / segs) * Math.PI * 2;
      const cs = Math.cos(a), sn = Math.sin(a);
      const radial: Vec3 = [u[0] * cs + v[0] * sn, u[1] * cs + v[1] * sn, u[2] * cs + v[2] * sn];
      return { pt: add3(center, [radial[0] * r, radial[1] * r, radial[2] * r]), n: radial };
    };
    const c0 = colOfY(p0[1]);
    const c1 = colOfY(p1[1]);
    void len;
    for (let i = 0; i < segs; i++) {
      const a = ringPt(p0, r0, i);
      const bPt = ringPt(p0, r0, i + 1);
      const c = ringPt(p1, r1, i + 1);
      const d = ringPt(p1, r1, i);
      pushQuad(tmp, a.pt, bPt.pt, c.pt, d.pt, c0, c0, c1, c1, mat, isSmooth ? [a.n, bPt.n, c.n, d.n] : undefined);
      pushTri(tmp, p0, bPt.pt, a.pt, c0, c0, c0, mat);
      if (r1 > 0.002) pushTri(tmp, p1, d.pt, c.pt, c1, c1, c1, mat);
    }
  } else if (kind === 'capsule') {
    const r = Math.max(0.005, num(p, 'radius', 0.05));
    const hl = Math.max(0.005, num(p, 'length', 0.2) / 2);
    const segs = 10;
    const rings = [
      { y: -hl - r, r: 0.001 },
      { y: -hl - r * 0.6, r: r * 0.8 },
      { y: -hl, r },
      { y: hl, r },
      { y: hl + r * 0.6, r: r * 0.8 },
      { y: hl + r, r: 0.001 },
    ];
    for (let ir = 0; ir < rings.length - 1; ir++) {
      const A = rings[ir], B = rings[ir + 1];
      const tA = (A.y + hl + r) / (2 * (hl + r));
      const tB = (B.y + hl + r) / (2 * (hl + r));
      const cA = sampleVertColor(tA, bot, mid, top);
      const cB = sampleVertColor(tB, bot, mid, top);
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2;
        const a1 = ((i + 1) / segs) * Math.PI * 2;
        const pA0: Vec3 = [Math.cos(a0) * A.r, A.y, Math.sin(a0) * A.r];
        const pA1: Vec3 = [Math.cos(a1) * A.r, A.y, Math.sin(a1) * A.r];
        const pB1: Vec3 = [Math.cos(a1) * B.r, B.y, Math.sin(a1) * B.r];
        const pB0: Vec3 = [Math.cos(a0) * B.r, B.y, Math.sin(a0) * B.r];
        pushQuad(tmp, pA0, pA1, pB1, pB0, cA, cA, cB, cB, mat);
      }
    }
  } else if (kind === 'box' || kind === 'roundedBox' || kind === 'beveledBox') {
    const w = Math.max(0.005, num(p, 'w', num(p, 'sx', 0.1)));
    const h = Math.max(0.005, num(p, 'h', num(p, 'sy', 0.1)));
    const d = Math.max(0.005, num(p, 'd', num(p, 'sz', 0.1)));
    const rawBev = kind === 'box' ? 0 : num(p, 'bevel', num(p, 'radius', 0));
    const bev = Math.min(Math.max(0, rawBev), Math.min(w, h, d) * 0.42);
    if (bev > 0.002) {
      // Chamfered box: 6 inset main faces + 12 edge bevel strips + 8 corner bevel triangles
      const hx = w * 0.5, hy = h * 0.5, hz = d * 0.5;
      const ix = hx - bev, iy = hy - bev, iz = hz - bev;
      const cAt = (y: number) => sampleVertColor(y / h + 0.5, bot, mid, top);
      const q = (a: Vec3, bPt: Vec3, c: Vec3, dd: Vec3) =>
        pushQuad(tmp, a, bPt, c, dd, cAt(a[1]), cAt(bPt[1]), cAt(c[1]), cAt(dd[1]), mat);
      const t3 = (a: Vec3, bPt: Vec3, c: Vec3) =>
        pushTri(tmp, a, bPt, c, cAt(a[1]), cAt(bPt[1]), cAt(c[1]), mat);
      // 6 main inset faces
      q([-ix, hy, -iz], [ix, hy, -iz], [ix, hy, iz], [-ix, hy, iz]);         // +Y
      q([-ix, -hy, iz], [ix, -hy, iz], [ix, -hy, -iz], [-ix, -hy, -iz]);     // -Y
      q([-ix, -iy, hz], [ix, -iy, hz], [ix, iy, hz], [-ix, iy, hz]);         // +Z
      q([ix, -iy, -hz], [-ix, -iy, -hz], [-ix, iy, -hz], [ix, iy, -hz]);     // -Z
      q([hx, -iy, iz], [hx, -iy, -iz], [hx, iy, -iz], [hx, iy, iz]);         // +X
      q([-hx, -iy, -iz], [-hx, -iy, iz], [-hx, iy, iz], [-hx, iy, -iz]);     // -X
      // 4 top horizontal edge chamfers
      q([-ix, hy, iz], [ix, hy, iz], [ix, iy, hz], [-ix, iy, hz]);           // +Y+Z
      q([ix, hy, -iz], [-ix, hy, -iz], [-ix, iy, -hz], [ix, iy, -hz]);       // +Y-Z
      q([ix, hy, iz], [ix, hy, -iz], [hx, iy, -iz], [hx, iy, iz]);           // +Y+X
      q([-ix, hy, -iz], [-ix, hy, iz], [-hx, iy, iz], [-hx, iy, -iz]);       // +Y-X
      // 4 bottom horizontal edge chamfers
      q([-ix, -iy, hz], [ix, -iy, hz], [ix, -hy, iz], [-ix, -hy, iz]);       // -Y+Z
      q([ix, -iy, -hz], [-ix, -iy, -hz], [-ix, -hy, -iz], [ix, -hy, -iz]);   // -Y-Z
      q([hx, -iy, iz], [hx, -iy, -iz], [ix, -hy, -iz], [ix, -hy, iz]);       // -Y+X
      q([-hx, -iy, -iz], [-hx, -iy, iz], [-ix, -hy, iz], [-ix, -hy, -iz]);   // -Y-X
      // 4 vertical edge chamfers
      q([ix, -iy, hz], [hx, -iy, iz], [hx, iy, iz], [ix, iy, hz]);           // +X+Z
      q([-hx, -iy, iz], [-ix, -iy, hz], [-ix, iy, hz], [-hx, iy, iz]);       // -X+Z
      q([hx, -iy, -iz], [ix, -iy, -hz], [ix, iy, -hz], [hx, iy, -iz]);       // +X-Z
      q([-ix, -iy, -hz], [-hx, -iy, -iz], [-hx, iy, -iz], [-ix, iy, -hz]);   // -X-Z
      // 8 corner bevel triangles
      t3([ix, hy, iz], [hx, iy, iz], [ix, iy, hz]);
      t3([-ix, hy, iz], [-ix, iy, hz], [-hx, iy, iz]);
      t3([ix, hy, -iz], [ix, iy, -hz], [hx, iy, -iz]);
      t3([-ix, hy, -iz], [-hx, iy, -iz], [-ix, iy, -hz]);
      t3([ix, -hy, iz], [ix, -iy, hz], [hx, -iy, iz]);
      t3([-ix, -hy, iz], [-hx, -iy, iz], [-ix, -iy, hz]);
      t3([ix, -hy, -iz], [hx, -iy, -iz], [ix, -iy, -hz]);
      t3([-ix, -hy, -iz], [-ix, -iy, -hz], [-hx, -iy, -iz]);
    } else {
      addBox(w, d, w, d, h, 0);
    }
  } else if (kind === 'taperedBox') {
    const h = Math.max(0.005, num(p, 'h', num(p, 'height', 0.1)));
    const wBot = Math.max(0.005, num(p, 'wBot', 0.1));
    const dBot = Math.max(0.005, num(p, 'dBot', 0.1));
    const wTop = Math.max(0.005, num(p, 'wTop', wBot));
    const dTop = Math.max(0.005, num(p, 'dTop', dBot));
    if (p.cy === undefined && p.y0 !== undefined && !Array.isArray(p.pos)) {
      pos = [num(p, 'cx', 0), num(p, 'y0', 0) + h / 2, num(p, 'cz', 0)];
    }
    addBox(wBot, dBot, wTop, dTop, h, 0);
  } else if (kind === 'torus') {
    const R = Math.max(0.01, num(p, 'radius', num(p, 'r', 0.1)));
    const tr = Math.max(0.003, num(p, 'tubeRadius', 0.02));
    const segU = 16, segV = 8;
    const ptAt = (iu: number, iv: number): { pt: Vec3; n: Vec3; c: Vec3 } => {
      const u = (iu / segU) * Math.PI * 2;
      const v = (iv / segV) * Math.PI * 2;
      const cu = Math.cos(u), su = Math.sin(u);
      const cv = Math.cos(v), sv = Math.sin(v);
      const px = (R + tr * cv) * cu;
      const py = tr * sv;
      const pz = (R + tr * cv) * su;
      return { pt: [px, py, pz], n: norm3([cv * cu, sv, cv * su]), c: sampleVertColor((sv + 1) * 0.5, bot, mid, top) };
    };
    for (let iu = 0; iu < segU; iu++) {
      for (let iv = 0; iv < segV; iv++) {
        const a = ptAt(iu, iv);
        const bPt = ptAt(iu + 1, iv);
        const c = ptAt(iu + 1, iv + 1);
        const d = ptAt(iu, iv + 1);
        pushQuad(tmp, a.pt, bPt.pt, c.pt, d.pt, a.c, bPt.c, c.c, d.c, mat, isSmooth ? [a.n, bPt.n, c.n, d.n] : undefined);
      }
    }
  } else if (kind === 'lathe') {
    const rings = ((p.rings as Array<Record<string, unknown>>) ?? []).slice().sort((a, b) => num(a, 'y') - num(b, 'y'));
    if (rings.length >= 2) {
      const segs = Math.max(4, Math.min(20, Math.round(num(p, 'radialSegments', 10) * tessBoostGlobal)));
      const yMin = num(rings[0], 'y');
      const yMax = num(rings[rings.length - 1], 'y');
      const ringPt = (rg: Record<string, unknown>, i: number): Vec3 => {
        const a = (i / segs) * Math.PI * 2;
        const rx = num(rg, 'rx', 0.05);
        const rz = num(rg, 'rz', rx);
        return [num(rg, 'cx', 0) + Math.cos(a) * rx, num(rg, 'y', 0), num(rg, 'cz', 0) + Math.sin(a) * rz];
      };
      for (let ir = 0; ir < rings.length - 1; ir++) {
        const A = rings[ir], B = rings[ir + 1];
        const cA = A.color ? parseHex(A.color) : sampleVertColor(yMax - yMin > 1e-4 ? (num(A, 'y') - yMin) / (yMax - yMin) : 0.5, bot, mid, top);
        const cB = B.color ? parseHex(B.color) : sampleVertColor(yMax - yMin > 1e-4 ? (num(B, 'y') - yMin) / (yMax - yMin) : 0.5, bot, mid, top);
        for (let i = 0; i < segs; i++) {
          const pA0 = ringPt(A, i), pA1 = ringPt(A, i + 1);
          const pB1 = ringPt(B, i + 1), pB0 = ringPt(B, i);
          pushQuad(tmp, pA0, pA1, pB1, pB0, cA, cA, cB, cB, mat);
        }
      }
      // caps
      const bCenter: Vec3 = [num(rings[0], 'cx', 0), num(rings[0], 'y', 0), num(rings[0], 'cz', 0)];
      const tCenter: Vec3 = [num(rings[rings.length - 1], 'cx', 0), num(rings[rings.length - 1], 'y', 0), num(rings[rings.length - 1], 'cz', 0)];
      for (let i = 0; i < segs; i++) {
        pushTri(tmp, bCenter, ringPt(rings[0], i + 1), ringPt(rings[0], i), bot, bot, bot, mat);
        pushTri(tmp, tCenter, ringPt(rings[rings.length - 1], i), ringPt(rings[rings.length - 1], i + 1), top, top, top, mat);
      }
    }
  } else if (kind === 'tube') {
    const pts = (p.points as Array<Record<string, unknown>>) ?? [];
    if (pts.length >= 2) {
      const segs = Math.max(3, Math.min(14, Math.round(num(p, 'radialSegments', 7) * tessBoostGlobal)));
      // Parallel-transport frame avoids sudden 90° twists when tangent crosses vertical
      const tans: Vec3[] = pts.map((_, idx) => {
        const prev = pts[Math.max(0, idx - 1)];
        const next = pts[Math.min(pts.length - 1, idx + 1)];
        return norm3([num(next, 'x') - num(prev, 'x'), num(next, 'y') - num(prev, 'y'), num(next, 'z') - num(prev, 'z')]);
      });
      let { u: curU, v: curV } = makeBasisFromAxis(tans[0]);
      const rings: Vec3[][] = [];
      for (let idx = 0; idx < pts.length; idx++) {
        if (idx > 0) {
          const t = tans[idx];
          // Project previous U onto plane perpendicular to new tangent t
          const d = dot3(curU, t);
          let uProj: Vec3 = [curU[0] - t[0] * d, curU[1] - t[1] * d, curU[2] - t[2] * d];
          const ul = Math.hypot(uProj[0], uProj[1], uProj[2]);
          if (ul > 1e-4) {
            curU = [uProj[0] / ul, uProj[1] / ul, uProj[2] / ul];
            curV = norm3(cross3(t, curU));
          } else {
            ({ u: curU, v: curV } = makeBasisFromAxis(t));
          }
        }
        const pt = pts[idx];
        const center: Vec3 = [num(pt, 'x'), num(pt, 'y'), num(pt, 'z')];
        const rx = num(pt, 'rx', num(pt, 'r', 0.03));
        const rz = num(pt, 'rz', num(pt, 'r', rx));
        const prof = Array.isArray(p.profile) && (p.profile as Array<[number, number]>).length >= 3
          ? (p.profile as Array<[number, number]>)
          : null;
        const ring: Vec3[] = [];
        if (prof) {
          const tw = num(pt, 'twist', 0) * (Math.PI / 180);
          const ct = Math.cos(tw), st = Math.sin(tw);
          for (let i = 0; i <= prof.length; i++) {
            const [pu, pv] = prof[i % prof.length];
            const su = pu * rx, sv = pv * rz;
            const tu = su * ct - sv * st;
            const tv = su * st + sv * ct;
            ring.push([
              center[0] + curU[0] * tu + curV[0] * tv,
              center[1] + curU[1] * tu + curV[1] * tv,
              center[2] + curU[2] * tu + curV[2] * tv,
            ]);
          }
        } else {
          for (let i = 0; i <= segs; i++) {
            const a = (i / segs) * Math.PI * 2;
            const cs = Math.cos(a) * rx, sn = Math.sin(a) * rz;
            ring.push([center[0] + curU[0] * cs + curV[0] * sn, center[1] + curU[1] * cs + curV[1] * sn, center[2] + curU[2] * cs + curV[2] * sn]);
          }
        }
        rings.push(ring);
      }
      const ringSegs = rings[0].length - 1;
      for (let r = 0; r < rings.length - 1; r++) {
        const cA = sampleVertColor(r / (rings.length - 1), bot, mid, top);
        const cB = sampleVertColor((r + 1) / (rings.length - 1), bot, mid, top);
        for (let i = 0; i < ringSegs; i++) {
          pushQuad(tmp, rings[r][i], rings[r][i + 1], rings[r + 1][i + 1], rings[r + 1][i], cA, cA, cB, cB, mat);
        }
      }
      if (p.capped !== false && rings.length >= 2) {
        const prof = Array.isArray(p.profile) && (p.profile as Array<[number, number]>).length >= 3
          ? (p.profile as Array<[number, number]>)
          : null;
        if (prof) {
          const capTris = earClipTriangulate(prof);
          const r0 = rings[0], r1 = rings[rings.length - 1];
          for (const [i0, i1, i2] of capTris) {
            pushTri(tmp, r0[i0], r0[i2], r0[i1], bot, bot, bot, mat);
            pushTri(tmp, r1[i0], r1[i1], r1[i2], top, top, top, mat);
          }
        } else {
          const p0 = pts[0], p1 = pts[pts.length - 1];
          const c0: Vec3 = [num(p0, 'x'), num(p0, 'y'), num(p0, 'z')];
          const c1: Vec3 = [num(p1, 'x'), num(p1, 'y'), num(p1, 'z')];
          const r0 = rings[0], r1 = rings[rings.length - 1];
          for (let i = 0; i < ringSegs; i++) {
            pushTri(tmp, c0, r0[i + 1], r0[i], bot, bot, bot, mat);
            pushTri(tmp, c1, r1[i], r1[i + 1], top, top, top, mat);
          }
        }
      }
    }
  } else if (kind === 'extrude') {
    const poly = ((p.shape ?? p.contour) as Array<[number, number]>) ?? [];
    const holes = (Array.isArray(p.holes) ? (p.holes as Array<Array<[number, number]>>) : []).filter((h) => h.length >= 3);
    if (poly.length >= 3) {
      const depth = Math.max(0.005, num(p, 'depth', 0.05));
      const h2 = depth / 2;
      const axis = String(p.axis || 'z');
      const mapPt = (u: number, v: number, w: number): Vec3 =>
        axis === 'x' ? [w, u, v] : axis === 'y' ? [u, w, v] : [u, v, w];
      const emitWalls = (ring: Array<[number, number]>) => {
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i];
          const bPt = ring[(i + 1) % ring.length];
          const fA = mapPt(a[0], a[1], h2), fB = mapPt(bPt[0], bPt[1], h2);
          const bA = mapPt(a[0], a[1], -h2), bB = mapPt(bPt[0], bPt[1], -h2);
          pushQuad(tmp, bA, bB, fB, fA, bot, bot, top, top, mat);
        }
      };
      emitWalls(poly);
      for (const h of holes) emitWalls(h);

      // Bridge holes into outer contour using David Eberly's horizontal +X raycast method
      // (guaranteed non-intersecting even for concave wings & notches)
      let merged = poly.slice();
      const areaOf = (r: Array<[number, number]>) => {
        let s = 0;
        for (let i = 0; i < r.length; i++) {
          const a = r[i], b = r[(i + 1) % r.length];
          s += a[0] * b[1] - b[0] * a[1];
        }
        return s;
      };
      if (areaOf(merged) < 0) merged.reverse();
      // Sort holes rightmost-first so outer bridges never cross earlier holes
      const sortedHoles = holes
        .map((hRaw) => {
          const h = areaOf(hRaw) > 0 ? hRaw.slice().reverse() : hRaw.slice();
          let hi = 0;
          for (let i = 1; i < h.length; i++) if (h[i][0] > h[hi][0]) hi = i;
          return { h, hi, maxX: h[hi][0] };
        })
        .sort((a, b) => b.maxX - a.maxX);

      const ptInTri2 = (px: number, py: number, a: [number, number], b: [number, number], c: [number, number]) => {
        const cr = (x1: number, y1: number, x2: number, y2: number, x3: number, y3: number) =>
          (x2 - x1) * (y3 - y1) - (y2 - y1) * (x3 - x1);
        const c1 = cr(a[0], a[1], b[0], b[1], px, py);
        const c2 = cr(b[0], b[1], c[0], c[1], px, py);
        const c3 = cr(c[0], c[1], a[0], a[1], px, py);
        return (c1 >= -1e-7 && c2 >= -1e-7 && c3 >= -1e-7) || (c1 <= 1e-7 && c2 <= 1e-7 && c3 <= 1e-7);
      };

      for (const { h, hi } of sortedHoles) {
        const M = h[hi];
        // Find closest intersection I of ray M + t*(1,0) with any outer edge
        let bestIx = Infinity;
        let edgeIdx = 0;
        for (let i = 0; i < merged.length; i++) {
          const a = merged[i], b = merged[(i + 1) % merged.length];
          if ((a[1] > M[1]) === (b[1] > M[1])) continue;
          const t = (M[1] - a[1]) / (b[1] - a[1]);
          const ix = a[0] + t * (b[0] - a[0]);
          if (ix >= M[0] - 1e-7 && ix < bestIx) {
            bestIx = ix;
            edgeIdx = i;
          }
        }
        let oi: number;
        if (!Number.isFinite(bestIx)) {
          oi = 0;
          let bd = Infinity;
          for (let i = 0; i < merged.length; i++) {
            const d = Math.hypot(merged[i][0] - M[0], merged[i][1] - M[1]);
            if (d < bd) { bd = d; oi = i; }
          }
        } else {
          const a = merged[edgeIdx];
          const b = merged[(edgeIdx + 1) % merged.length];
          const Pidx = a[0] >= b[0] ? edgeIdx : (edgeIdx + 1) % merged.length;
          const P = merged[Pidx];
          const I: [number, number] = [bestIx, M[1]];
          oi = Pidx;
          let bestAngle = Infinity;
          for (let i = 0; i < merged.length; i++) {
            const R = merged[i];
            if (R[0] < M[0] - 1e-7 || i === Pidx) continue;
            if (!ptInTri2(R[0], R[1], M, I, P)) continue;
            const ang = Math.atan2(Math.abs(R[1] - M[1]), Math.max(1e-7, R[0] - M[0]));
            if (ang < bestAngle) {
              bestAngle = ang;
              oi = i;
            }
          }
        }
        const hRot = [...h.slice(hi), ...h.slice(0, hi), h[hi]];
        merged = [...merged.slice(0, oi + 1), ...hRot, merged[oi], ...merged.slice(oi + 1)];
      }
      const capTris = earClipTriangulate(merged);
      for (const [i0, i1, i2] of capTris) {
        const p0 = merged[i0], p1 = merged[i1], p2 = merged[i2];
        pushTri(tmp, mapPt(p0[0], p0[1], h2), mapPt(p1[0], p1[1], h2), mapPt(p2[0], p2[1], h2), mid, top, top, mat);
        pushTri(tmp, mapPt(p0[0], p0[1], -h2), mapPt(p2[0], p2[1], -h2), mapPt(p1[0], p1[1], -h2), bot, bot, bot, mat);
      }
    }
  } else if (kind === 'blade' || kind === 'frond') {
    const len = Math.max(0.02, num(p, 'bladeLength', num(p, 'length', 0.2)));
    const w = Math.max(0.005, num(p, 'bladeWidth', num(p, 'width', 0.04)));
    const th = Math.max(0.004, num(p, 'bladeThickness', 0.01));
    addBox(w, th, w * 0.25, th * 0.5, len, len / 2);
  } else if (kind === 'ribbon') {
    const h = Math.max(0.02, num(p, 'h', num(p, 'length', num(p, 'height', 0.3))));
    const wB = Math.max(0.005, num(p, 'widthBot', num(p, 'width', 0.15)));
    const wT = Math.max(0.005, num(p, 'widthTop', wB));
    addBox(wB, 0.012, wT, 0.012, h, 0);
  } else {
    addBox(0.1, 0.1, 0.1, 0.1, 0.1, 0);
  }

  xformBuilder(tmp, sc, rotMat, pos, dst);
  activeTex = prevTex;
}

/**
 * Tessellate satu part V4 menjadi segitiga (pos/norm/col/mat, posisi dalam
 * meter dunia, BELUM mirrorX — cermin diterapkan pemanggil saat menghitung
 * indeks voxel). Dipakai triangle surface voxelizer (voxel.ts) — samakan
 * voxelgenerator4.html: sample permukaan segitiga, bukan iterasi bbox.
 * buildPrimitiveGeometry sendiri tidak diekspor (RawMeshBuilder privat).
 */
export interface TessellatedV4Part {
  pos: number[];
  norm: number[];
  col: number[];
  mat: number[];
}
export function tessellateV4Part(p: Record<string, unknown>): TessellatedV4Part {
  const dst: RawMeshBuilder = { pos: [], norm: [], col: [], mat: [] };
  const k = String(p?.kind || '');
  if (k === 'svgExtrude' || k === 'svgSweep' || k === 'svgRevolve' || (k === 'extrude' && typeof p.d === 'string' && !Array.isArray(p.contour) && !Array.isArray(p.shape))) {
    const exp = expandDustforgeToForgeV4({ parts: [p] });
    const list = Array.isArray(exp.parts) ? (exp.parts as Array<Record<string, unknown>>) : [];
    for (const ep of list) buildPrimitiveGeometry(ep, dst);
    return dst;
  }
  buildPrimitiveGeometry(p, dst);
  return dst;
}

const VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec3 aCol;
layout(location = 3) in vec4 aMat;
layout(location = 4) in vec4 aTex;

uniform mat3 uBoneRot;
uniform vec3 uBoneTrans;
uniform mat3 uYawMat;
uniform float uMirrorX;
uniform vec2 uViewport;
uniform float uScale;
uniform vec2 uCenter;
uniform vec2 uPan;
uniform float uDepthScale;
uniform float uDepthBias;

out vec3 vNorm;
out vec3 vCol;
out vec4 vMat;
out vec3 vWorld;
flat out vec4 vTex;
out vec3 vTexPos;
out vec3 vTexNorm;
flat out mat3 vObjToWorld;

void main() {
  vec3 srcPos = vec3(aPos.x * uMirrorX, aPos.y, aPos.z);
  vec3 srcNorm = vec3(aNorm.x * uMirrorX, aNorm.y, aNorm.z);
  vec3 modelPos = uBoneRot * srcPos + uBoneTrans;
  vec3 modelNorm = uBoneRot * srcNorm;
  vec3 wp = uYawMat * modelPos;
  vec3 wn = normalize(uYawMat * modelNorm);

  float px = wp.x - wp.z;
  float py = (wp.x + wp.z) * 0.5 - wp.y;
  float sx = uCenter.x + uPan.x + px * uScale;
  float sy = uCenter.y + uPan.y + py * uScale;
  float depth = dot(wp, vec3(0.6325, 0.4472, 0.6325));

  float ndcX = (sx / uViewport.x) * 2.0 - 1.0;
  float ndcY = 1.0 - (sy / uViewport.y) * 2.0;
  float ndcZ = clamp(uDepthBias - depth * uDepthScale, -0.99, 0.99);

  vNorm = wn;
  vCol = aCol;
  vMat = aMat;
  vWorld = wp;
  vTex = aTex;
  vTexPos = srcPos;
  vTexNorm = srcNorm;
  vObjToWorld = uYawMat * uBoneRot;
  gl_Position = vec4(ndcX, ndcY, ndcZ, 1.0);
}`;

const FS = `#version 300 es
precision highp float;
in vec3 vNorm;
in vec3 vCol;
in vec4 vMat;
in vec3 vWorld;
flat in vec4 vTex;
in vec3 vTexPos;
in vec3 vTexNorm;
flat in mat3 vObjToWorld;

uniform vec3 uSunDir;
uniform float uSunIntensity;
uniform float uAmbientIntensity;
uniform int uUseShadow;
uniform mat3 uLightBasis;
uniform vec3 uLightCenter;
uniform float uLightRadius;
uniform float uShadowSoft;
uniform sampler2D uShadowTex;
uniform highp sampler2DArray uTexArray;
uniform float uGamma;
uniform int uToneMap;
/** Ukuran sel noise kanopi (meter) = ukuran voxel bake (ppv). 0 = nonaktif. */
uniform float uVoxelCm;

out vec4 oColor;

/** Hash sel prosedural untuk noise kanopi seukuran voxel (Dave Hoskins hash33). */
float cellHash(vec3 c) {
  vec3 p = fract(c * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}

float sampleShadow(vec3 wp, float ndl) {
  if (uUseShadow == 0) return 1.0;
  vec3 lp = uLightBasis * (wp - uLightCenter);
  float u = lp.x / uLightRadius * 0.5 + 0.5;
  float v = lp.y / uLightRadius * 0.5 + 0.5;
  float d = lp.z / (uLightRadius * 2.5) * 0.5 + 0.5;
  if (u < 0.0 || u > 1.0 || v < 0.0 || v > 1.0) return 1.0;
  float bias = max(0.004, 0.016 * (1.0 - ndl));
  float texel = (1.0 / 512.0) * (1.0 + uShadowSoft * 18.0);
  float vis = 0.0;
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      float sd = texture(uShadowTex, vec2(u, v) + vec2(float(x), float(y)) * texel).r;
      vis += (d - bias <= sd) ? 1.0 : 0.0;
    }
  }
  return vis / 9.0;
}

void main() {
  vec3 N = normalize(vNorm);
  vec3 V = normalize(vec3(0.6325, 0.4472, 0.6325));
  if (dot(N, V) < 0.0) N = -N;
  vec3 L = normalize(uSunDir);
  vec3 H = normalize(L + V);

  float emissive = vMat.x;
  float rough = vMat.y;
  float metal = vMat.z;
  // mat.w: negatif = kaca (blend halus), 0..1 = alpha noise kanopi (dither opaque)
  float matW = vMat.w;
  float opacity = abs(matW);
  bool canopyNoise = matW > 0.0 && opacity < 0.995 && uVoxelCm > 0.001;
  vec3 dCell = floor(vWorld / uVoxelCm);
  float cellRnd = cellHash(dCell);
  // Lubang daun: sel yang hash-nya >= alpha jadi bolong (langkah ditherKeeps jalur voxel)
  if (canopyNoise && cellRnd >= opacity) discard;

  float ndl = max(dot(N, L), 0.0);
  float sh = sampleShadow(vWorld, ndl);
  float hemi = N.y * 0.5 + 0.5;
  vec3 skyCol = vec3(0.76, 0.84, 0.98);
  vec3 gndCol = vec3(0.32, 0.28, 0.24);
  vec3 ambient = mix(gndCol, skyCol, hemi) * 0.55 * uAmbientIntensity;

  float specPow = mix(96.0, 10.0, rough * rough);
  float specStr = mix(0.06, 0.55, metal) * (1.0 - rough * 0.6);
  float spec = pow(max(dot(N, H), 0.0), specPow) * specStr * uSunIntensity * sh;
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0) * 0.14;

  // Jitter warna per sel → bercak rumpun daun (rimbun), bukan permukaan mulus
  vec3 base = vCol;
  // Per-part triplanar procedural texture (backward-compatible: vTex.x == 0 => no-op)
  if (vTex.x > 0.5) {
    float slice = floor(vTex.x + 0.5);
    float invS = 1.0 / max(0.05, vTex.y);
    float strength = vTex.z;
    float bump = vTex.w;
    vec3 nObj = normalize(vTexNorm);
    vec3 w = pow(abs(nObj), vec3(4.0));
    w /= (w.x + w.y + w.z + 1e-5);
    vec2 uvX = vTexPos.zy * invS;
    vec2 uvY = vTexPos.xz * invS;
    vec2 uvZ = vTexPos.xy * invS;
    vec3 tx = texture(uTexArray, vec3(uvX, slice)).rgb;
    vec3 ty = texture(uTexArray, vec3(uvY, slice)).rgb;
    vec3 tz = texture(uTexArray, vec3(uvZ, slice)).rgb;
    vec3 ts = tx * w.x + ty * w.y + tz * w.z;
    base *= mix(1.0, ts.r, strength);
    rough = clamp(rough + (ts.b - 0.5) * 0.55 * strength, 0.05, 1.0);
    if (bump > 0.01) {
      float eps = 1.0 / 128.0;
      float hxU = texture(uTexArray, vec3(uvX + vec2(eps, 0.0), slice)).g - texture(uTexArray, vec3(uvX - vec2(eps, 0.0), slice)).g;
      float hxV = texture(uTexArray, vec3(uvX + vec2(0.0, eps), slice)).g - texture(uTexArray, vec3(uvX - vec2(0.0, eps), slice)).g;
      float hyU = texture(uTexArray, vec3(uvY + vec2(eps, 0.0), slice)).g - texture(uTexArray, vec3(uvY - vec2(eps, 0.0), slice)).g;
      float hyV = texture(uTexArray, vec3(uvY + vec2(0.0, eps), slice)).g - texture(uTexArray, vec3(uvY - vec2(0.0, eps), slice)).g;
      float hzU = texture(uTexArray, vec3(uvZ + vec2(eps, 0.0), slice)).g - texture(uTexArray, vec3(uvZ - vec2(eps, 0.0), slice)).g;
      float hzV = texture(uTexArray, vec3(uvZ + vec2(0.0, eps), slice)).g - texture(uTexArray, vec3(uvZ - vec2(0.0, eps), slice)).g;
      vec3 gObj = vec3(0.0);
      gObj += vec3(0.0, hxV, hxU) * w.x;
      gObj += vec3(hyU, 0.0, hyV) * w.y;
      gObj += vec3(hzU, hzV, 0.0) * w.z;
      vec3 nPertObj = normalize(nObj - gObj * (bump * 3.2));
      vec3 nPertW = normalize(vObjToWorld * nPertObj);
      if (dot(nPertW, V) < 0.0) nPertW = -nPertW;
      N = nPertW;
      ndl = max(dot(N, L), 0.0);
      hemi = N.y * 0.5 + 0.5;
      ambient = mix(gndCol, skyCol, hemi) * 0.55 * uAmbientIntensity;
      specPow = mix(96.0, 10.0, rough * rough);
      specStr = mix(0.06, 0.55, metal) * (1.0 - rough * 0.6);
      spec = pow(max(dot(N, H), 0.0), specPow) * specStr * uSunIntensity * sh;
      fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0) * 0.14;
    }
  }
  if (canopyNoise) base *= 0.86 + 0.26 * fract(cellRnd * 7.31);
  vec3 lit = base * (ambient + vec3(1.0, 0.96, 0.88) * ndl * uSunIntensity * 0.92 * sh) + vec3(1.0, 0.97, 0.9) * spec + skyCol * fresnel * 0.3;
  if (emissive > 0.01) {
    lit = max(lit, base * (0.85 + emissive * 0.45));
  }
  // Tone mapping tidak dipakai di bake (tone ada di game sebagai filter akhir).
  float g = uGamma > 0.1 ? uGamma : 1.08;
  lit = pow(clamp(lit, 0.0, 1.0), vec3(1.0 / g));
  // Kaca (negatif) memblend seperti dulu; noise kanopi & solid = opaque penuh
  oColor = vec4(lit, matW < 0.0 ? opacity : 1.0);
}`;

const SHADOW_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
uniform mat3 uBoneRot;
uniform vec3 uBoneTrans;
uniform mat3 uYawMat;
uniform float uMirrorX;
uniform mat3 uLightBasis;
uniform vec3 uLightCenter;
uniform float uLightRadius;
void main() {
  vec3 srcPos = vec3(aPos.x * uMirrorX, aPos.y, aPos.z);
  vec3 wp = uYawMat * (uBoneRot * srcPos + uBoneTrans);
  vec3 lp = uLightBasis * (wp - uLightCenter);
  gl_Position = vec4(lp.x / uLightRadius, lp.y / uLightRadius, lp.z / (uLightRadius * 2.5), 1.0);
}`;

const SHADOW_FS = `#version 300 es
precision highp float;
out vec4 oCol;
void main() { oCol = vec4(1.0); }`;

const GROUND_VS = `#version 300 es
precision highp float;
uniform vec2 uViewport;
uniform float uScale;
uniform vec2 uCenter;
uniform float uRadius;
out vec3 vWorld;
void main() {
  vec2 c = vec2(gl_VertexID == 1 || gl_VertexID == 3 ? 1.0 : -1.0, gl_VertexID >= 2 ? 1.0 : -1.0);
  vec3 wp = vec3(c.x * uRadius, 0.001, c.y * uRadius);
  vWorld = wp;
  float px = wp.x - wp.z;
  float py = (wp.x + wp.z) * 0.5 - wp.y;
  float sx = uCenter.x + px * uScale;
  float sy = uCenter.y + py * uScale;
  gl_Position = vec4((sx / uViewport.x) * 2.0 - 1.0, 1.0 - (sy / uViewport.y) * 2.0, 0.999, 1.0);
}`;

const GROUND_FS = `#version 300 es
precision highp float;
in vec3 vWorld;
uniform mat3 uLightBasis;
uniform vec3 uLightCenter;
uniform float uLightRadius;
uniform float uShadowSoft;
uniform sampler2D uShadowTex;
uniform float uGamma;
uniform int uToneMap;
uniform int uShadowDataV2;
out vec4 oCol;
void main() {
  vec3 lp = uLightBasis * (vWorld - uLightCenter);
  float u = lp.x / uLightRadius * 0.5 + 0.5;
  float v = lp.y / uLightRadius * 0.5 + 0.5;
  float d = lp.z / (uLightRadius * 2.5) * 0.5 + 0.5;
  if (u < 0.0 || u > 1.0 || v < 0.0 || v > 1.0) discard;
  float texel = (1.0 / 512.0) * (1.0 + uShadowSoft * 22.0);
  float occ = 0.0;
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      float sd = texture(uShadowTex, vec2(u, v) + vec2(float(x), float(y)) * texel).r;
      occ += (d - 0.006 > sd) ? 1.0 : 0.0;
    }
  }
  float occFrac = occ / 9.0;
  if (occFrac < 0.01) discard;
  if (uShadowDataV2 == 1) {
    // webgl25d.ts uShadowDataV2 encoding: r = shadowAmt, g/b = caster height, a = coverage
    oCol = vec4(occFrac * 0.92, occFrac * 0.65, occFrac * 0.65, occFrac);
    return;
  }
  float alpha = occFrac * 0.68;
  oCol = vec4(0.075, 0.090, 0.130, alpha);
}`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error('V4 shader error: ' + log);
  }
  return s;
}

export class V4MeshRenderer {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null;
  private prog: WebGLProgram | null = null;
  private shadowProg: WebGLProgram | null = null;
  private groundProg: WebGLProgram | null = null;
  private shadowFbo: WebGLFramebuffer | null = null;
  private shadowTex: WebGLTexture | null = null;
  private procTexArray: WebGLTexture | null = null;
  private pt: V4TrianglePathTracer | null = null;
  private parts: PartGeo[] = [];
  private partMap = new Map<string, PartGeo>();
  /** Bone virtual humanoid tanpa geometri: spine & neck (pivot overall center). */
  private virtualBones = new Map<string, { pivot: Vec3; parent: string }>();
  private bounds = { min: [0, 0, 0] as Vec3, max: [0, 1, 0] as Vec3, height: 1, radius: 1 };
  private animations: Record<string, V4AnimClip> = {};
  public triCount = 0;
  public partCount = 0;
  public sourceKind = '';
  /** Stat greedy meshing terakhir (quad gabungan vs quad permukaan per-voxel). */
  public quadPairs = 0;
  public rawQuads = 0;
  /** Physical scale from the asset JSON (`voxelScale`, default 1). */
  private assetScale = 1;
  /** Konvensi cermin X dari sumber terakhir yang dimuat (resolveV4MirrorX). */
  private srcMirrorX = true;
  public isReady = false;
  get hasPT(): boolean { return !!this.pt?.supported; }
  /** Grow-only scratch buffer untuk vertex ter-posed (zero per-frame Float32Array alloc). */
  private posedScratch = new Float32Array(0);
  /** Grow-only scratch buffer untuk atribut procedural texture + object coords PT G-buffer. */
  private posedTexScratch = new Float32Array(0);
  /** Cache uniform location per WebGLProgram (zero string lookup di hot loop). */
  private uniCache = new Map<WebGLProgram, Record<string, WebGLUniformLocation | null>>();

  private uni(prog: WebGLProgram, name: string): WebGLUniformLocation | null {
    let m = this.uniCache.get(prog);
    if (!m) {
      m = Object.create(null) as Record<string, WebGLUniformLocation | null>;
      this.uniCache.set(prog, m);
    }
    let loc = m[name];
    if (loc === undefined) {
      loc = this.gl!.getUniformLocation(prog, name);
      m[name] = loc;
    }
    return loc;
  }

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.gl = canvas.getContext('webgl2', { antialias: true, alpha: true, preserveDrawingBuffer: true });
    if (this.gl) this.initProgram();
  }

  private initProgram(): void {
    const gl = this.gl!;
    const vs = compileShader(gl, gl.VERTEX_SHADER, VS);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FS);
    const p = gl.createProgram()!;
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error('V4 link error: ' + gl.getProgramInfoLog(p));
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    this.prog = p;

    const mkProg = (vSrc: string, fSrc: string) => {
      const a = compileShader(gl, gl.VERTEX_SHADER, vSrc);
      const b = compileShader(gl, gl.FRAGMENT_SHADER, fSrc);
      const pr = gl.createProgram()!;
      gl.attachShader(pr, a); gl.attachShader(pr, b); gl.linkProgram(pr);
      gl.deleteShader(a); gl.deleteShader(b);
      return pr;
    };
    this.shadowProg = mkProg(SHADOW_VS, SHADOW_FS);
    this.groundProg = mkProg(GROUND_VS, GROUND_FS);

    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT16, 512, 512, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_SHORT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    this.shadowTex = tex;
    this.shadowFbo = fbo;

    // Upload seamless procedural texture array (slice 0 = flat neutral, 1..11 = materials)
    const atlas = buildV4ProceduralAtlas();
    const tArr = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tArr);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA, atlas.size, atlas.size, atlas.layers, 0, gl.RGBA, gl.UNSIGNED_BYTE, atlas.data);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    this.procTexArray = tArr;
    try {
      this.pt = new V4TrianglePathTracer(gl);
    } catch (e) {
      console.warn('V4 triangle path tracer unavailable, using shadow map fallback', e);
      this.pt = null;
    }
  }

  clear(): void {
    const gl = this.gl;
    if (gl) {
      for (const pt of this.parts) {
        if (pt.vbo) gl.deleteBuffer(pt.vbo);
        if (pt.vao) gl.deleteVertexArray(pt.vao);
      }
    }
    this.parts = [];
    this.partMap.clear();
    this.virtualBones.clear();
    this.animations = {};
    this.triCount = 0;
    this.partCount = 0;
    this.quadPairs = 0;
    this.rawQuads = 0;
    this.isReady = false;
    this.clearCanvas('#12141a');
  }

  clearCanvas(bgColor: string): void {
    const gl = this.gl;
    if (!gl) return;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    if (bgColor === 'alpha') {
      gl.clearColor(0, 0, 0, 0);
    } else if (bgColor === 'light') {
      gl.clearColor(0.937, 0.902, 0.831, 1);
    } else {
      gl.clearColor(0.075, 0.082, 0.106, 1);
    }
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  }

  /**
   * Load either a `forge-mesh-v4` object (`parts[]`) or Mars V4 (`primitives[]`).
   * Pass `voxelAnims` (the converted battle2 animations dict) so both renders
   * share identical animation keyframes & durations.
   */
  loadAsset(src: Record<string, unknown>, voxelAnims?: Record<string, unknown>): void {
    this.clear();
    if (isDustforgeAsset(src)) src = expandDustforgeToForgeV4(src);
    // Grounding defensif: semua jalur render/bake V4 langsung (termasuk ruin,
    // merged weapon, localStorage, dan engine) melewati post-process yang sama.
    src = groundV4Source(src);
    this.assetScale = v4AssetScale(src);
    this.srcMirrorX = resolveV4MirrorX(src);
    const rawList = Array.isArray(src.parts)
      ? (src.parts as Array<Record<string, unknown>>)
      : Array.isArray(src.primitives)
        ? (src.primitives as Array<Record<string, unknown>>)
        : [];
    if (!rawList.length) return;
    this.sourceKind = Array.isArray(src.parts) ? 'forge-mesh-v4' : 'mars-v4';

    const builders = new Map<string, RawMeshBuilder>();
    for (const raw of rawList) {
      const partName = String(raw.part || 'body');
      const target = PART_MAP[partName] || partName;
      if (!builders.has(target)) builders.set(target, { pos: [], norm: [], col: [], mat: [], tex: [] });
      buildPrimitiveGeometry(raw, builders.get(target)!);
    }

    // Hirarki part eksplisit (partParents V4, nama mentah -> PART_MAP): tanpa
    // ini legFL/tail dsb. kehilangan induk (body) dan tidak ikut gerak badan.
    const extraParents: Record<string, string> = {};
    const rawParents = src.partParents;
    if (rawParents && typeof rawParents === 'object') {
      for (const [rawChild, rawParent] of Object.entries(rawParents as Record<string, unknown>)) {
        if (typeof rawParent !== 'string' || !rawParent) continue;
        const child = PART_MAP[rawChild] || rawChild;
        const parent = PART_MAP[rawParent] || rawParent;
        if (child !== parent) extraParents[child] = parent;
      }
    }

    // §2.4 — pivot eksplisit dari asset.bones (sama dengan Battleforge
    // autoRigger): menang atas pivot hasil bounds, mis. poros roda di pusat
    // roda sehingga roda berputar di tempat, bukan berayun lepas.
    const extraPivots: Record<string, Vec3> = {};
    const rawBones = src.bones;
    if (rawBones && typeof rawBones === 'object') {
      for (const [rawPart, spec] of Object.entries(rawBones as Record<string, unknown>)) {
        if (!spec || typeof spec !== 'object') continue;
        const piv = (spec as { pivot?: unknown }).pivot;
        if (
          !Array.isArray(piv) || piv.length !== 3 ||
          !piv.every((v) => typeof v === 'number' && Number.isFinite(v))
        ) continue;
        const name = PART_MAP[rawPart] || rawPart;
        extraPivots[name] = [piv[0] as number, piv[1] as number, piv[2] as number];
      }
    }

    this.finalizeParts(
      [...builders].map(([name, b]) => ({ name, pos: b.pos, norm: b.norm, col: b.col, mat: b.mat, tex: b.tex })),
      voxelAnims,
      extraParents,
      extraPivots,
    );
    this.isReady = this.parts.length > 0;
  }

  /**
   * Muat mesh greedy hasil `greedyMeshFromVoxelAsset` (voxelization + greedy
   * quad merge dari voxelgenerator3). Geometry sudah konvensi battle2 (cermin
   * X diterapkan saat voxelisasi, feet di y=0, 1 voxel = 0.1 m) — tanpa
   * grounding/cermin tambahan, skala aset sudah termasuk.
   */
  loadGreedyMesh(mesh: GreedyMeshResult, voxelAnims?: Record<string, unknown>): void {
    this.clear();
    this.assetScale = 1;
    this.srcMirrorX = false;
    this.sourceKind = 'v4-greedy-mesh';
    this.quadPairs = mesh.quadPairs;
    this.rawQuads = mesh.rawExposedQuads;
    const extraParents: Record<string, string> = {};
    for (const p of mesh.parts) {
      if (p.parent && p.parent !== p.name) extraParents[p.name] = p.parent;
    }
    this.finalizeParts(mesh.parts, voxelAnims, extraParents);
    this.isReady = this.parts.length > 0;
  }

  /**
   * Finalisasi bersama: bounds global → PartGeo per part + upload VBO/VAO →
   * pivot joint-aware → tabel animasi FK. Dipakai loadAsset (primitif) dan
   * loadGreedyMesh (quad greedy).
   */
  private finalizeParts(
    list: Array<{ name: string; pos: ArrayLike<number>; norm: ArrayLike<number>; col: ArrayLike<number>; mat: ArrayLike<number>; tex?: ArrayLike<number> }>,
    voxelAnims?: Record<string, unknown>,
    extraParents?: Record<string, string>,
    extraPivots?: Record<string, Vec3>,
  ): void {
    let gMinX = Infinity, gMinY = Infinity, gMinZ = Infinity;
    let gMaxX = -Infinity, gMaxY = -Infinity, gMaxZ = -Infinity;

    for (const b of list) {
      const { name } = b;
      const vc = b.pos.length / 3;
      if (vc === 0) continue;
      let mnX = Infinity, mnY = Infinity, mnZ = Infinity;
      let mxX = -Infinity, mxY = -Infinity, mxZ = -Infinity;
      for (let i = 0; i < b.pos.length; i += 3) {
        const x = b.pos[i], y = b.pos[i + 1], z = b.pos[i + 2];
        if (x < mnX) mnX = x; if (x > mxX) mxX = x;
        if (y < mnY) mnY = y; if (y > mxY) mxY = y;
        if (z < mnZ) mnZ = z; if (z > mxZ) mxZ = z;
      }
      if (mnX < gMinX) gMinX = mnX; if (mxX > gMaxX) gMaxX = mxX;
      if (mnY < gMinY) gMinY = mnY; if (mxY > gMaxY) gMaxY = mxY;
      if (mnZ < gMinZ) gMinZ = mnZ; if (mxZ > gMaxZ) gMaxZ = mxZ;

      const geo: PartGeo = {
        name,
        parent: extraParents?.[name] ?? CANON_PARENTS[name] ?? '',
        pivot: [(mnX + mxX) / 2, mnY, (mnZ + mxZ) / 2],
        pos: Float32Array.from(b.pos),
        norm: Float32Array.from(b.norm),
        col: Float32Array.from(b.col),
        mat: Float32Array.from(b.mat),
        tex: b.tex && b.tex.length === vc * 4 ? Float32Array.from(b.tex) : new Float32Array(vc * 4),
        triCount: Math.floor(vc / 3),
        vao: null,
        vbo: null,
        vertCount: vc,
        min: [mnX, mnY, mnZ],
        max: [mxX, mxY, mxZ],
      };

      // Joint-aware pivots matching humanoid rigs
      const cxP = (mnX + mxX) / 2, cyP = (mnY + mxY) / 2, czP = (mnZ + mxZ) / 2;
      if (name === 'pelvis') {
        // Pusat panggul (anchor 'center' Battleforge) — bukan (0,hipY,0),
        // karena badan aset bisa bergeser di X/Z (mis. senjata menggeser bbox).
        geo.pivot = [cxP, cyP, czP];
      } else if (name === 'torso') {
        // Pangkal bawah torso (anchor 'bottom' Battleforge).
        geo.pivot = [cxP, mnY, czP];
      } else if (name === 'head') {
        geo.pivot = [cxP, mnY, czP];
      } else if (
        name === 'armL' || name === 'forearmL' || name === 'armR' || name === 'forearmR' ||
        name === 'legL' || name === 'shinL' || name === 'legR' || name === 'shinR' ||
        name.startsWith('mountLeg') || /^(?:horseLeg|leg)(?:FL|FR|BL|BR|L|R)$/i.test(name)
      ) {
        // Kaki (manusia/kuadrupeda): sendi di ATAS part (hip/bahu), bukan di tanah.
        geo.pivot = [cxP, mxY, czP];
      } else if (/^wheel(?:FL|FR|BL|BR)$/i.test(name)) {
        // Roda: poros di pusat roda (bukan bawah) supaya berputar di tempat.
        geo.pivot = [cxP, cyP, czP];
      } else if (/^wing/i.test(name)) {
        // Sayap: engsel di sisi dalam X.
        geo.pivot = [Math.abs(mnX) <= Math.abs(mxX) ? mnX : mxX, cyP, czP];
      } else if (/^tail\d*$/i.test(name)) {
        // Ekor: pangkal di sisi depan (+Z) part.
        geo.pivot = [cxP, cyP, mxZ];
      } else if (name === 'body') {
        // Badan fauna/rig kustom: pusat (sama dengan anchor 'center' Battleforge).
        geo.pivot = [cxP, cyP, czP];
      }

      if (this.gl && this.prog) {
        const gl = this.gl;
        const interleaved = new Float32Array(vc * 17);
        for (let i = 0; i < vc; i++) {
          const o = i * 17, i3 = i * 3, i4 = i * 4;
          interleaved[o] = b.pos[i3];
          interleaved[o + 1] = b.pos[i3 + 1];
          interleaved[o + 2] = b.pos[i3 + 2];
          interleaved[o + 3] = b.norm[i3];
          interleaved[o + 4] = b.norm[i3 + 1];
          interleaved[o + 5] = b.norm[i3 + 2];
          interleaved[o + 6] = b.col[i3];
          interleaved[o + 7] = b.col[i3 + 1];
          interleaved[o + 8] = b.col[i3 + 2];
          interleaved[o + 9] = b.mat[i4];
          interleaved[o + 10] = b.mat[i4 + 1];
          interleaved[o + 11] = b.mat[i4 + 2];
          interleaved[o + 12] = b.mat[i4 + 3];
          interleaved[o + 13] = geo.tex[i4];
          interleaved[o + 14] = geo.tex[i4 + 1];
          interleaved[o + 15] = geo.tex[i4 + 2];
          interleaved[o + 16] = geo.tex[i4 + 3];
        }
        const vao = gl.createVertexArray()!;
        const vbo = gl.createBuffer()!;
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.bufferData(gl.ARRAY_BUFFER, interleaved, gl.STATIC_DRAW);
        const stride = 17 * 4;
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 3 * 4);
        gl.enableVertexAttribArray(2);
        gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 6 * 4);
        gl.enableVertexAttribArray(3);
        gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 9 * 4);
        gl.enableVertexAttribArray(4);
        gl.vertexAttribPointer(4, 4, gl.FLOAT, false, stride, 13 * 4);
        gl.bindVertexArray(null);
        geo.vao = vao;
        geo.vbo = vbo;
      }

      this.parts.push(geo);
      this.partMap.set(name, geo);
      this.triCount += geo.triCount;
    }

    // Ground center alignment (minY -> 0)
    const minY = Number.isFinite(gMinY) ? gMinY : 0;
    const cx = Number.isFinite(gMinX) ? (gMinX + gMaxX) / 2 : 0;
    const cz = Number.isFinite(gMinZ) ? (gMinZ + gMaxZ) / 2 : 0;
    const height = Math.max(0.1, Number.isFinite(gMaxY) ? gMaxY - minY : 1);
    const spanX = Math.max(0.1, gMaxX - gMinX);
    const spanZ = Math.max(0.1, gMaxZ - gMinZ);
    this.bounds = {
      min: [gMinX - cx, 0, gMinZ - cz],
      max: [gMaxX - cx, height, gMaxZ - cz],
      height,
      radius: Math.max(height, spanX, spanZ) * 0.65,
    };
    this.partCount = this.parts.length;

    // Induk untuk part kustom fauna (legFL/legFR/legBL/legBR, ekor, leher, sayap)
    // bila V4 tidak membawa partParents: ikut badan supaya tidak tertinggal saat
    // badan bergerak. Part kanonik yang induknya tidak ada (mis. bird tanpa
    // pelvis) juga jatuh ke body.
    for (const part of this.parts) {
      let parent = part.parent && part.parent !== part.name ? part.parent : '';
      if (parent && !this.partMap.has(parent)) parent = '';
      if (!parent) {
        const root = this.partMap.has('body') ? 'body' : this.partMap.has('torso') ? 'torso' : '';
        if (root && root !== part.name && (
          /^(?:mountLeg|horseLeg|leg)(?:FL|FR|BL|BR|L|R)$/i.test(part.name) ||
          /^wing/i.test(part.name) || /^tail\d*$/i.test(part.name) || /neck$/i.test(part.name) ||
          part.name === 'body'
        )) {
          parent = root;
        }
      }
      part.parent = parent === part.name ? '' : parent;
    }

    // Pivot pelvis/torso sudah memakai pusat geometri masing-masing (sama
    // dengan anchor Battleforge: pelvis 'center', torso 'bottom'). Jangan
    // dipaksa ke (0,hipY,0) — itu hanya benar bila badan tepat di X/Z=0.
    const weaponR = this.partMap.get('weaponR');
    const forearmR = this.partMap.get('forearmR');
    if (weaponR && forearmR) {
      weaponR.pivot = [(forearmR.min[0] + forearmR.max[0]) * 0.5, forearmR.min[1], (forearmR.min[2] + forearmR.max[2]) * 0.5];
    }
    const shieldL = this.partMap.get('shieldL');
    const forearmL = this.partMap.get('forearmL');
    if (shieldL && forearmL) {
      shieldL.pivot = [(forearmL.min[0] + forearmL.max[0]) * 0.5, forearmL.min[1], (forearmL.min[2] + forearmL.max[2]) * 0.5];
    }
    // §2.4 — pivot eksplisit asset.bones menang atas pivot bounds (Battleforge).
    if (extraPivots) {
      for (const part of this.parts) {
        const pv = extraPivots[part.name];
        if (pv) part.pivot = [pv[0], pv[1], pv[2]];
      }
    }

    // Bone virtual ala rig Battleforge: pelvis -> spine (overall center) -> torso
    // -> neck (overall center) -> head. Hanya aktif bila ada pelvis+torso;
    // rotasi nol pada spine/neck = identitas (aman untuk anim preset).
    const pelvis = this.partMap.get('pelvis');
    const torso = this.partMap.get('torso');
    if (pelvis && torso) {
      const oCenter: Vec3 = [(gMinX + gMaxX) * 0.5, (gMinY + gMaxY) * 0.5, (gMinZ + gMaxZ) * 0.5];
      this.virtualBones.set('spine', { pivot: oCenter, parent: 'pelvis' });
      torso.parent = 'spine';
      const head = this.partMap.get('head');
      if (head) {
        this.virtualBones.set('neck', { pivot: oCenter, parent: 'torso' });
        head.parent = 'neck';
      }
    }

    // Build shared animation table
    this.animations = {};
    if (voxelAnims) {
      for (const [clipName, rawClip] of Object.entries(voxelAnims)) {
        const rc = rawClip as { duration?: number; loop?: boolean; tracks?: Record<string, Array<[number, number[]?, number[]?, (boolean | { visible?: boolean })?]>> };
        if (!rc?.tracks) continue;
        const tracks: Record<string, V4AnimKeyframe[]> = {};
        for (const [pName, kfs] of Object.entries(rc.tracks)) {
          if (!Array.isArray(kfs) || !kfs.length) continue;
          tracks[pName] = kfs.map((k) => {
            const vRaw = k[3];
            const visible = vRaw === false || (vRaw && typeof vRaw === 'object' && vRaw.visible === false) ? false : true;
            return {
              t: k[0] ?? 0,
              rot: [k[1]?.[0] ?? 0, k[1]?.[1] ?? 0, k[1]?.[2] ?? 0],
              // Voxel pos offset is in 0.1m units
              pos: [(k[2]?.[0] ?? 0) * 0.1, (k[2]?.[1] ?? 0) * 0.1, (k[2]?.[2] ?? 0) * 0.1],
              visible,
            };
          });
        }
        this.animations[clipName] = {
          duration: Math.max(0.05, rc.duration || 1.2),
          loop: rc.loop !== false,
          tracks,
        };
      }
    }

    this.isReady = this.parts.length > 0;
  }

  private sampleTrack(clipName: string, timeSec: number): Map<string, { rot: Vec3; pos: Vec3; visible: boolean }> {
    const out = new Map<string, { rot: Vec3; pos: Vec3; visible: boolean }>();
    const clip = this.animations[clipName];
    if (!clip) return out;
    const rawT = timeSec / Math.max(0.01, clip.duration);
    const hasEndKf = clip.loop && Object.values(clip.tracks).some((kfs) => kfs.some((k) => k.t >= 1 - 1e-5));
    const tNorm = clip.loop
      ? (hasEndKf && Math.abs(rawT - 1) <= 1e-6 ? 1 : ((rawT % 1) + 1) % 1)
      : Math.max(0, Math.min(1, rawT));
    for (const [partName, kfs] of Object.entries(clip.tracks)) {
      if (!kfs.length) continue;
      let a = kfs[0], b = kfs[kfs.length - 1];
      for (let i = 0; i < kfs.length - 1; i++) {
        if (tNorm >= kfs[i].t && tNorm <= kfs[i + 1].t) {
          a = kfs[i];
          b = kfs[i + 1];
          break;
        }
      }
      const span = b.t - a.t;
      const f = span > 1e-5 ? Math.max(0, Math.min(1, (tNorm - a.t) / span)) : 0;
      const visKey = f >= 0.5 ? b : a;
      out.set(partName, {
        rot: [a.rot[0] + (b.rot[0] - a.rot[0]) * f, a.rot[1] + (b.rot[1] - a.rot[1]) * f, a.rot[2] + (b.rot[2] - a.rot[2]) * f],
        pos: [a.pos[0] + (b.pos[0] - a.pos[0]) * f, a.pos[1] + (b.pos[1] - a.pos[1]) * f, a.pos[2] + (b.pos[2] - a.pos[2]) * f],
        visible: visKey.visible !== false,
      });
    }
    return out;
  }

  private isPartHierarchyVisible(name: string, trackPose: Map<string, { visible: boolean }>, visiting = new Set<string>()): boolean {
    if (visiting.has(name)) return true;
    const pose = trackPose.get(name);
    if (pose && pose.visible === false) return false;
    const part = this.partMap.get(name);
    const vbone = part ? undefined : this.virtualBones.get(name);
    const parentRaw = part ? part.parent : vbone?.parent;
    if (!parentRaw || (!this.partMap.has(parentRaw) && !this.virtualBones.has(parentRaw))) return true;
    visiting.add(name);
    const parentVis = this.isPartHierarchyVisible(parentRaw, trackPose, visiting);
    visiting.delete(name);
    return parentVis;
  }

  render(yawDeg: number, animName: string, timeSec: number, opts: V4RenderOptions): void {
    const gl = this.gl;
    if (!gl || !this.prog || !this.isReady) {
      this.clearCanvas(opts.bg);
      return;
    }

    const W = this.canvas.width;
    const H = this.canvas.height;
    gl.viewport(0, 0, W, H);
    if (opts.bg === 'alpha') gl.clearColor(0, 0, 0, 0);
    else if (opts.bg === 'light') gl.clearColor(0.937, 0.902, 0.831, 1);
    else gl.clearColor(0.075, 0.082, 0.106, 1);

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(this.prog);

    const mirrorX = (typeof opts.mirrorX === 'boolean' ? opts.mirrorX : this.srcMirrorX) ? -1 : 1;
    const yawMat = eulerDegToMat3([0, yawDeg, 0]);
    // GLSL mat3 is column-major
    const yawMatCM = new Float32Array([
      yawMat[0], yawMat[3], yawMat[6],
      yawMat[1], yawMat[4], yawMat[7],
      yawMat[2], yawMat[5], yawMat[8],
    ]);

    const az = (opts.sunAzimuth * Math.PI) / 180;
    const el = (opts.sunElevation * Math.PI) / 180;
    const sunDir: Vec3 = [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)];

    const zoom = opts.zoom ?? 1;
    const fitScale = Math.min(W, H) * 0.56 / Math.max(0.25, this.bounds.height);
    const scale = fitScale * zoom;
    const midY = this.bounds.height * 0.5;
    const center: [number, number] = [W * 0.5, H * 0.5 + midY * scale];
    const depthScale = 0.25 / Math.max(0.5, this.bounds.radius * 2);

    gl.uniformMatrix3fv(gl.getUniformLocation(this.prog, 'uYawMat'), false, yawMatCM);
    gl.uniform1f(gl.getUniformLocation(this.prog, 'uMirrorX'), mirrorX);
    gl.uniform2f(gl.getUniformLocation(this.prog, 'uViewport'), W, H);
    gl.uniform1f(gl.getUniformLocation(this.prog, 'uScale'), scale);
    gl.uniform2f(gl.getUniformLocation(this.prog, 'uCenter'), center[0], center[1]);
    gl.uniform2f(gl.getUniformLocation(this.prog, 'uPan'), opts.panX ?? 0, opts.panY ?? 0);
    gl.uniform1f(gl.getUniformLocation(this.prog, 'uDepthScale'), depthScale);
    gl.uniform1f(gl.getUniformLocation(this.prog, 'uDepthBias'), 0.0);
    gl.uniform3f(gl.getUniformLocation(this.prog, 'uSunDir'), sunDir[0], sunDir[1], sunDir[2]);
    gl.uniform1f(gl.getUniformLocation(this.prog, 'uSunIntensity'), opts.sunIntensity);
    gl.uniform1f(gl.getUniformLocation(this.prog, 'uAmbientIntensity'), opts.ambientIntensity);
    gl.uniform1i(gl.getUniformLocation(this.prog, 'uUseShadow'), 0);
    if (this.procTexArray) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.procTexArray);
      gl.uniform1i(gl.getUniformLocation(this.prog, 'uTexArray'), 1);
      gl.activeTexture(gl.TEXTURE0);
    }
    // Ryan 23 Des: sel bolong kanopi = ½ voxel (5 cm @ ppv 10 cm) — 1 voxel penuh
    // terlalu bolong sehingga daunnya nyaris tak terlihat
    gl.uniform1f(gl.getUniformLocation(this.prog, 'uVoxelCm'), Math.max(0.005, (opts.voxelCm || 10) / 200));

    const trackPose = this.sampleTrack(animName, timeSec);
    const boneCache = new Map<string, { R: Mat3; t: Vec3 }>();
    const visiting = new Set<string>();
    const computeBone = (name: string): { R: Mat3; t: Vec3 } => {
      const hit = boneCache.get(name);
      if (hit) return hit;
      const part = this.partMap.get(name);
      const vbone = part ? undefined : this.virtualBones.get(name);
      if ((!part && !vbone) || visiting.has(name)) {
        return { R: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] };
      }
      visiting.add(name);
      const pose = trackPose.get(name) || { rot: [0, 0, 0] as Vec3, pos: [0, 0, 0] as Vec3 };
      const localR = poseEulerDegToMat3(pose.rot);
      const pivSrc = part ? part.pivot : vbone!.pivot;
      const piv: Vec3 = [pivSrc[0] * mirrorX, pivSrc[1], pivSrc[2]];
      const localT = sub3(add3(piv, pose.pos), applyMat3(localR, piv));
      const parentRaw = part ? part.parent : vbone!.parent;
      const parentName = parentRaw && (this.partMap.has(parentRaw) || this.virtualBones.has(parentRaw)) ? parentRaw : '';
      let res: { R: Mat3; t: Vec3 };
      if (parentName) {
        const P = computeBone(parentName);
        res = { R: mulMat3(P.R, localR), t: add3(applyMat3(P.R, localT), P.t) };
      } else {
        res = { R: localR, t: localT };
      }
      visiting.delete(name);
      boneCache.set(name, res);
      return res;
    };

    const uBoneRot = gl.getUniformLocation(this.prog, 'uBoneRot');
    const uBoneTrans = gl.getUniformLocation(this.prog, 'uBoneTrans');

    for (const part of this.parts) {
      if (!part.vao || !this.isPartHierarchyVisible(part.name, trackPose)) continue;
      const { R, t } = computeBone(part.name);
      const rCM = new Float32Array([R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]]);
      gl.uniformMatrix3fv(uBoneRot, false, rCM);
      gl.uniform3f(uBoneTrans, t[0], t[1], t[2]);
      gl.bindVertexArray(part.vao);
      gl.drawArrays(gl.TRIANGLES, 0, part.vertCount);
    }
    gl.bindVertexArray(null);
  }

  /**
   * Bake the V4 mesh directly to a 1× isometric RGBA sprite with supersampling (SSAA)
   * and an optional projected ground shadow — matching battle2's BakedWebGLOutput shape.
   */
  bakeSprite(
    yawDeg: number,
    animName: string,
    timeSec: number,
    opts: {
      voxelCm: number;
      ss: number;
      sunAzimuth: number;
      sunElevation: number;
      sunIntensity: number;
      ambientIntensity: number;
      mirrorX?: boolean;
      softShadows?: boolean;
      sunSoftness?: number;
      voxelScale?: number;
      aaFilter?: 'lanczos' | 'box' | 'bilinear';
      sharpen?: boolean;
      gamma?: number;
      toneMap?: 'aces' | 'classic';
      spp?: number;
      bounces?: number;
      giStrength?: number;
      shadowDarkness?: number;
      groundBounceStrength?: number;
      groundColor?: [number, number, number];
      denoise?: boolean;
      usePT?: boolean;
      /** BVH/optimasi path tracer (port voxelgenerator-v4-bvh) — diteruskan ke renderPT. */
      ptFlags?: import('./v4PathTracer').V4BvhPTFlags;
      /** Keep internal canvas at bake resolution (skip reallocating back to origW/origH during batch bakes). */
      keepCanvasSize?: boolean;
      /** GShadow sheet: render ground shadow lewat PT (ground-only), hasil di-encode rgb_z_v1. */
      groundAlphaOnly?: boolean;
      /** Sprite utama: trace sekali combined (mesh+ground), kembalikan mesh saja + ground layer
       *  terpisah (dipakai untuk crop bayangan tanpa ray tracing kedua). */
      captureGroundLayer?: boolean;
      /** Angkat mesh sebesar ini (meter) — bayangan mayat supaya caster di atas y=0. */
      liftY?: number;
      /** Lewati pembuatan/readback canvasSS (pakai GPU downsample langsung ke 1×). */
      skipCanvasSS?: boolean;
      /** Kembalikan canvas internal langsung sebagai canvas1x (hanya aman bila caller langsung drawImage). */
      reuseCanvas1x?: boolean;
      /** Exact atlas cell framing matching voxel.ts (eliminates fit<1 shrinking & clipping). */
      frameOverride?: {
        wRaw: number;
        hRaw: number;
        centerX: number;
        centerY: number;
        pxPerM: number;
        noGroundShadow?: boolean;
        /** Draw ONLY the cast ground shadow on y = 0 (for separated gshadow_* atlas sheets). */
        shadowOnly?: boolean;
      };
    }
  ): {
    canvas1x: HTMLCanvasElement;
    canvasSS: HTMLCanvasElement;
    w1x: number;
    h1x: number;
    wSS: number;
    hSS: number;
    ss: number;
    fitScale: number;
    anchorX: number;
    anchorY: number;
    bakeMs: number;
    faces: number;
    /** Layer bayangan ground-only (alpha = shadowAmt) dari trace yang sama saat captureGroundLayer. */
    groundCanvas1x?: HTMLCanvasElement;
    /** Mask coverage ground (putih = ada sampel ground) untuk downscale gshadow. */
    groundMask1x?: HTMLCanvasElement;
    /** Raw 1-byte/piksel top-down alpha & coverage dari GPU ground downscale (zero canvas/getImageData). */
    groundAlpha?: Uint8Array;
    groundCovered?: Uint8Array;
    groundW?: number;
    groundH?: number;
  } | null {
    if (!this.isReady || !this.gl || !this.prog) return null;
    const t0 = performance.now();
    const ss = Math.max(1, Math.min(4, Math.round(opts.ss || 3)));
    const fo = opts.frameOverride;
    // Split layer (satu trace → sprite + ground) hanya didukung jalur BVH.
    const splitGroundLayer = !!opts.captureGroundLayer && (opts.ptFlags ? opts.ptFlags.bvhEnabled : true);
    const effVoxScale = opts.voxelScale && opts.voxelScale > 0 ? opts.voxelScale : 1;
    const assetScale = this.assetScale > 0 ? this.assetScale : 1;
    // `voxelScale` from the asset JSON is a physical size multiplier: 2 = 2× sprite.
    const pxPerM = (fo ? fo.pxPerM : (100 / Math.max(0.5, opts.voxelCm || 10)) * effVoxScale) * assetScale;

    // Frame sprite generous enough to include cast ground shadow (or exact cell override for atlas packing)
    let wRaw: number;
    let hRaw: number;
    let centerSS: [number, number];
    if (fo) {
      wRaw = Math.max(1, Math.round(fo.wRaw));
      hRaw = Math.max(1, Math.round(fo.hRaw));
      centerSS = [fo.centerX * ss, fo.centerY * ss];
    } else {
      const hPx = Math.max(16, Math.ceil(this.bounds.height * pxPerM));
      const rPx = Math.max(16, Math.ceil(this.bounds.radius * pxPerM * 1.65));
      const pad = 12;
      wRaw = Math.min(512, Math.max(32, rPx * 2 + pad * 2));
      hRaw = Math.min(512, Math.max(32, Math.ceil(hPx * 1.45) + pad * 2));
      centerSS = [wRaw * ss * 0.5, hRaw * ss * 0.72];
    }
    const wSS = wRaw * ss;
    const hSS = hRaw * ss;

    const origW = this.canvas.width;
    const origH = this.canvas.height;
    const fitScale = pxPerM;
    const scaleSS = fitScale * ss;

    const gl = this.gl;
    const mirrorX = (typeof opts.mirrorX === 'boolean' ? opts.mirrorX : this.srcMirrorX) ? -1 : 1;
    const yawMat = eulerDegToMat3([0, yawDeg, 0]);
    const yawMatCM = new Float32Array([
      yawMat[0], yawMat[3], yawMat[6],
      yawMat[1], yawMat[4], yawMat[7],
      yawMat[2], yawMat[5], yawMat[8],
    ]);
    const az = (opts.sunAzimuth * Math.PI) / 180;
    const el = (opts.sunElevation * Math.PI) / 180;
    const sunDir: Vec3 = [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)];
    const depthScale = 0.25 / Math.max(0.5, this.bounds.radius * 2);

    const trackPose = this.sampleTrack(animName, timeSec);
    const boneCache = new Map<string, { R: Mat3; t: Vec3 }>();
    const visiting = new Set<string>();
    const computeBone = (name: string): { R: Mat3; t: Vec3 } => {
      const hit = boneCache.get(name);
      if (hit) return hit;
      const part = this.partMap.get(name);
      const vbone = part ? undefined : this.virtualBones.get(name);
      if ((!part && !vbone) || visiting.has(name)) {
        return { R: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] };
      }
      visiting.add(name);
      const pose = trackPose.get(name) || { rot: [0, 0, 0] as Vec3, pos: [0, 0, 0] as Vec3 };
      const localR = poseEulerDegToMat3(pose.rot);
      const pivSrc = part ? part.pivot : vbone!.pivot;
      const piv: Vec3 = [pivSrc[0] * mirrorX, pivSrc[1], pivSrc[2]];
      const localT = sub3(add3(piv, pose.pos), applyMat3(localR, piv));
      const parentRaw = part ? part.parent : vbone!.parent;
      const parentName = parentRaw && (this.partMap.has(parentRaw) || this.virtualBones.has(parentRaw)) ? parentRaw : '';
      let res: { R: Mat3; t: Vec3 };
      if (parentName) {
        const P = computeBone(parentName);
        res = { R: mulMat3(P.R, localR), t: add3(applyMat3(P.R, localT), P.t) };
      } else {
        res = { R: localR, t: localT };
      }
      visiting.delete(name);
      boneCache.set(name, res);
      return res;
    };

    // Real GPU Triangle Path Tracing path (multi-bounce GI + soft sun penumbra + emissive bounce + denoise)
    // ShadowOnly (gshadow) ikut PT bila groundAlphaOnly diminta — supaya bayangan sama dengan preview.
    if (opts.usePT !== false && (!fo?.shadowOnly || opts.groundAlphaOnly) && this.pt?.supported) {
      const liftY = opts.liftY ?? 0;
      const visibleParts: PartGeo[] = [];
      let totalVerts = 0;
      for (const part of this.parts) {
        if (!this.isPartHierarchyVisible(part.name, trackPose)) continue;
        visibleParts.push(part);
        totalVerts += part.vertCount;
      }
      const neededFloats = totalVerts * 13;
      if (this.posedScratch.length < neededFloats) {
        this.posedScratch = new Float32Array(Math.max(neededFloats, Math.max(4096, this.posedScratch.length * 2)));
      }
      const posed = this.posedScratch.subarray(0, neededFloats);
      let anyTex = false;
      for (const part of visibleParts) {
        const pt = part.tex;
        for (let i = 0; i < pt.length; i += 4) {
          if (pt[i] > 0.5) { anyTex = true; break; }
        }
        if (anyTex) break;
      }
      let posedTex: Float32Array | null = null;
      if (anyTex) {
        const needTex = totalVerts * 10;
        if (this.posedTexScratch.length < needTex) {
          this.posedTexScratch = new Float32Array(Math.max(needTex, Math.max(4096, this.posedTexScratch.length * 2)));
        }
        posedTex = this.posedTexScratch.subarray(0, needTex);
      }
      let cursor = 0;
      let mnX = Infinity, mnY = Infinity, mnZ = Infinity;
      let mxX = -Infinity, mxY = -Infinity, mxZ = -Infinity;
      const y00 = yawMat[0], y01 = yawMat[1], y02 = yawMat[2];
      const y10 = yawMat[3], y11 = yawMat[4], y12 = yawMat[5];
      const y20 = yawMat[6], y21 = yawMat[7], y22 = yawMat[8];
      for (const part of visibleParts) {
        const { R, t } = computeBone(part.name);
        const r00 = R[0], r01 = R[1], r02 = R[2];
        const r10 = R[3], r11 = R[4], r12 = R[5];
        const r20 = R[6], r21 = R[7], r22 = R[8];
        const tx = t[0], ty = t[1], tz = t[2];
        const pPos = part.pos, pNorm = part.norm, pCol = part.col, pMat = part.mat, pTex = part.tex;
        const vCount = part.vertCount;
        for (let i = 0; i < vCount; i++) {
          const i3 = i * 3, i4 = i * 4;
          const sx = pPos[i3] * mirrorX, sy = pPos[i3 + 1], sz = pPos[i3 + 2];
          const mpx = r00 * sx + r01 * sy + r02 * sz + tx;
          const mpy = r10 * sx + r11 * sy + r12 * sz + ty;
          const mpz = r20 * sx + r21 * sy + r22 * sz + tz;
          const wpx = y00 * mpx + y01 * mpy + y02 * mpz;
          const wpy = y10 * mpx + y11 * mpy + y12 * mpz + liftY;
          const wpz = y20 * mpx + y21 * mpy + y22 * mpz;
          const nsx = pNorm[i3] * mirrorX, nsy = pNorm[i3 + 1], nsz = pNorm[i3 + 2];
          const mnx = r00 * nsx + r01 * nsy + r02 * nsz;
          const mny = r10 * nsx + r11 * nsy + r12 * nsz;
          const mnz = r20 * nsx + r21 * nsy + r22 * nsz;
          let wnx = y00 * mnx + y01 * mny + y02 * mnz;
          let wny = y10 * mnx + y11 * mny + y12 * mnz;
          let wnz = y20 * mnx + y21 * mny + y22 * mnz;
          const nLen = Math.hypot(wnx, wny, wnz);
          if (nLen > 1e-8) { const inv = 1 / nLen; wnx *= inv; wny *= inv; wnz *= inv; }
          if (wpx < mnX) mnX = wpx; if (wpx > mxX) mxX = wpx;
          if (wpy < mnY) mnY = wpy; if (wpy > mxY) mxY = wpy;
          if (wpz < mnZ) mnZ = wpz; if (wpz > mxZ) mxZ = wpz;
          const o = cursor * 13;
          posed[o] = wpx; posed[o + 1] = wpy; posed[o + 2] = wpz;
          posed[o + 3] = wnx; posed[o + 4] = wny; posed[o + 5] = wnz;
          posed[o + 6] = pCol[i3]; posed[o + 7] = pCol[i3 + 1]; posed[o + 8] = pCol[i3 + 2];
          posed[o + 9] = pMat[i4]; posed[o + 10] = pMat[i4 + 1]; posed[o + 11] = pMat[i4 + 2]; posed[o + 12] = pMat[i4 + 3];
          if (posedTex) {
            const ot = cursor * 10;
            posedTex[ot] = pTex[i4]; posedTex[ot + 1] = pTex[i4 + 1]; posedTex[ot + 2] = pTex[i4 + 2]; posedTex[ot + 3] = pTex[i4 + 3];
            posedTex[ot + 4] = sx; posedTex[ot + 5] = sy; posedTex[ot + 6] = sz;
            posedTex[ot + 7] = nsx; posedTex[ot + 8] = nsy; posedTex[ot + 9] = nsz;
          }
          cursor++;
        }
      }
      if (!Number.isFinite(mnX)) {
        mnX = -0.1; mnY = 0; mnZ = -0.1;
        mxX = 0.1; mxY = 0.2; mxZ = 0.1;
      }
      if (animName === 'death' && liftY === 0 && Number.isFinite(mnY) && mnY < -0.005) {
        const autoLift = -mnY;
        for (let k = 0; k < cursor; k++) posed[k * 13 + 1] += autoLift;
        mxY += autoLift;
        mnY = 0;
      }
      const useGpuPost = !!opts.skipCanvasSS && (opts.ptFlags ? opts.ptFlags.bvhEnabled : true) && totalVerts >= 3;
      if (useGpuPost) {
        if (this.canvas.width !== wRaw || this.canvas.height !== hRaw) {
          this.canvas.width = wRaw;
          this.canvas.height = hRaw;
        }
      } else if (this.canvas.width !== wSS || this.canvas.height !== hSS) {
        this.canvas.width = wSS;
        this.canvas.height = hSS;
      }
      this.pt.renderPT(
        posed,
        totalVerts,
        [mnX - 0.02, Math.min(0, mnY) - 0.02, mnZ - 0.02],
        [mxX + 0.02, mxY + 0.02, mxZ + 0.02],
        {
          wSS, hSS, w1x: wRaw, h1x: hRaw, ss, fitScale,
          anchorX: wRaw * 0.5, anchorY: hRaw * 0.72,
          centerSS, scaleSS, depthScale,
          sunDir,
          sunIntensity: opts.sunIntensity,
          ambientIntensity: opts.ambientIntensity,
          sunSoftness: opts.sunSoftness ?? 0.045,
          spp: Math.max(1, Math.min(32, opts.spp ?? 12)),
          bounces: Math.max(1, Math.min(3, opts.bounces ?? 2)),
          giStrength: opts.giStrength ?? 0.85,
          shadowDarkness: opts.shadowDarkness ?? 1,
          groundBounceStrength: opts.groundBounceStrength ?? 1,
          groundColor: opts.groundColor,
          denoise: opts.denoise !== false,
          softShadows: true,
          gamma: opts.gamma ?? 1.15,
          toneMap: opts.toneMap ?? 'aces',
          noGroundShadow: opts.captureGroundLayer ? false : fo?.noGroundShadow,
          groundAlphaOnly: opts.groundAlphaOnly,
          captureGroundLayer: splitGroundLayer,
          skipFinalPost: useGpuPost,
          procTexArray: this.procTexArray,
          posedTex,
          bvhFlags: opts.ptFlags,
          // Ryan 23 Des: sel bolong kanopi = ½ voxel (5 cm @ ppv 10 cm)
          voxelCm: Math.max(0.005, (opts.voxelCm || 10) / 200),
        }
      );

      // Fast path: 100% GPU post + Lanczos-2/box/bilinear downsample + sharpen + compact 1× ground readback
      if (useGpuPost) {
        this.pt.presentDownsampled1x(
          wRaw,
          hRaw,
          ss,
          opts.aaFilter ?? 'lanczos',
          opts.sharpen ?? false,
          splitGroundLayer ? 1 : 0,
        );
        let canvas1x: HTMLCanvasElement;
        if (opts.reuseCanvas1x && !(opts.groundAlphaOnly && fo?.shadowOnly)) {
          canvas1x = this.canvas;
        } else {
          canvas1x = document.createElement('canvas');
          canvas1x.width = wRaw;
          canvas1x.height = hRaw;
          canvas1x.getContext('2d')!.drawImage(this.canvas, 0, 0);
        }
        let groundAlpha: Uint8Array | undefined;
        let groundCovered: Uint8Array | undefined;
        if (splitGroundLayer) {
          const g = this.pt.readGroundLayer1x(wRaw, hRaw, ss);
          if (g) {
            groundAlpha = g.alpha;
            groundCovered = g.covered;
          }
        }
        if (!opts.keepCanvasSize) {
          this.canvas.width = origW;
          this.canvas.height = origH;
        }
        if (opts.groundAlphaOnly && fo?.shadowOnly) encodeGroundShadowRgbZ(canvas1x);
        return {
          canvas1x,
          canvasSS: canvas1x,
          w1x: wRaw, h1x: hRaw, wSS, hSS, ss, fitScale,
          anchorX: wRaw * 0.5, anchorY: hRaw * 0.72,
          bakeMs: performance.now() - t0, faces: this.triCount,
          ...(groundAlpha && groundCovered ? { groundAlpha, groundCovered, groundW: wRaw, groundH: hRaw } : {}),
        };
      }
      const canvasSS = document.createElement('canvas');
      canvasSS.width = wSS; canvasSS.height = hSS;
      const ssCtx = canvasSS.getContext('2d')!;
      let groundSS: HTMLCanvasElement | null = null;
      let groundMaskSS: HTMLCanvasElement | null = null;
      if (splitGroundLayer) {
        // Satu trace → dua presentasi: mesh saja (sprite) dan ground saja (bayangan).
        if (this.pt.presentLayer(1)) ssCtx.drawImage(this.canvas, 0, 0);
        else ssCtx.drawImage(this.canvas, 0, 0);
        if (this.pt.presentLayer(2)) {
          groundSS = document.createElement('canvas');
          groundSS.width = wSS; groundSS.height = hSS;
          groundSS.getContext('2d')!.drawImage(this.canvas, 0, 0);
        }
        // Mask coverage ground: bedakan 'tanah tidak kena bayangan' (alpha 0) dari
        // 'tidak ada sampel ground' (tertutup mesh / luar bidang).
        if (this.pt.presentLayer(3)) {
          groundMaskSS = document.createElement('canvas');
          groundMaskSS.width = wSS; groundMaskSS.height = hSS;
          groundMaskSS.getContext('2d')!.drawImage(this.canvas, 0, 0);
        }
      } else {
        ssCtx.drawImage(this.canvas, 0, 0);
      }
      if (!opts.keepCanvasSize) {
        this.canvas.width = origW;
        this.canvas.height = origH;
      }

      const canvas1x = resolveV4SpriteSSAA(
        canvasSS,
        wRaw,
        hRaw,
        ss,
        opts.aaFilter ?? 'lanczos',
        opts.sharpen ?? false
      );
      let groundCanvas1x: HTMLCanvasElement | undefined;
      let groundMask1x: HTMLCanvasElement | undefined;
      if (groundSS) {
        if (ss <= 1) {
          groundCanvas1x = resolveV4SpriteSSAA(groundSS, wRaw, hRaw, ss, 'box', false);
          if (groundMaskSS) groundMask1x = resolveV4SpriteSSAA(groundMaskSS, wRaw, hRaw, ss, 'box', false);
        } else {
          // Ground layer: rata-rata alpha HANYA dari sampel ground (mask coverage),
          // supaya penumbra tetap lembut tapi siluet tidak memudar karena sampel kosong.
          const gctx = groundSS.getContext('2d', { willReadFrequently: true })!;
          const src = gctx.getImageData(0, 0, groundSS.width, groundSS.height).data;
          const gsw = groundSS.width;
          let mSrc: Uint8ClampedArray | null = null;
          if (groundMaskSS) {
            mSrc = groundMaskSS.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, groundMaskSS.width, groundMaskSS.height).data;
          }
          const gc = document.createElement('canvas');
          gc.width = wRaw; gc.height = hRaw;
          const g2 = gc.getContext('2d')!;
          const gimg = g2.createImageData(wRaw, hRaw);
          const gd = gimg.data;
          const gm = document.createElement('canvas');
          gm.width = wRaw; gm.height = hRaw;
          const gm2 = gm.getContext('2d')!;
          const gmimg = gm2.createImageData(wRaw, hRaw);
          const gmd = gmimg.data;
          for (let y = 0; y < hRaw; y++) {
            const sy0 = y * ss;
            for (let x = 0; x < wRaw; x++) {
              const sx0 = x * ss;
              let sumA = 0, cnt = 0, covered = false;
              for (let dy = 0; dy < ss; dy++) {
                const row = (sy0 + dy) * gsw;
                for (let dx = 0; dx < ss; dx++) {
                  const idx = (row + sx0 + dx) * 4 + 3;
                  const cov = mSrc ? mSrc[idx] > 0 : src[idx] > 8;
                  if (!cov) continue;
                  covered = true;
                  sumA += src[idx];
                  cnt++;
                }
              }
              const o = (y * wRaw + x) * 4;
              if (covered) {
                const a = cnt > 0 ? Math.round(sumA / cnt) : 0;
                gmd[o] = 255; gmd[o + 1] = 255; gmd[o + 2] = 255; gmd[o + 3] = 255;
                if (a > 8) { gd[o] = 19; gd[o + 1] = 23; gd[o + 2] = 33; gd[o + 3] = a; }
              }
            }
          }
          g2.putImageData(gimg, 0, 0);
          gm2.putImageData(gmimg, 0, 0);
          groundCanvas1x = gc;
          groundMask1x = gm;
        }
      }
      // GShadow sheet dari PT: encode rgb_z_v1 (R=shadowAmt, G/B=tinggi caster, A=coverage).
      // Tinggi caster (G/B) sementara 0 — belum di-merge dari jalur CPU.
      if (opts.groundAlphaOnly && fo?.shadowOnly) encodeGroundShadowRgbZ(canvas1x);
      return {
        canvas1x, canvasSS, w1x: wRaw, h1x: hRaw, wSS, hSS, ss, fitScale,
        anchorX: wRaw * 0.5, anchorY: hRaw * 0.72,
        bakeMs: performance.now() - t0, faces: this.triCount,
        ...(groundCanvas1x ? { groundCanvas1x } : {}),
        ...(groundMask1x ? { groundMask1x } : {}),
      };
    }

    // Shadow-map fallback if EXT_color_buffer_float is unavailable
    const { u: lU, v: lV, w: lW } = makeBasisFromAxis(sunDir);
    const lightBasisCM = new Float32Array([
      lU[0], lV[0], -lW[0],
      lU[1], lV[1], -lW[1],
      lU[2], lV[2], -lW[2],
    ]);
    const lightCenter: Vec3 = [0, this.bounds.height * 0.5, 0];
    const lightRadius = Math.max(1.2, this.bounds.radius * 1.9);
    const sunSoft = opts.sunSoftness ?? 0.045;

    // Pass 1: Real orthographic shadow map (512×512 depth buffer) from sunDir
    const useShadow = !fo?.noGroundShadow && !!(this.shadowProg && this.groundProg && this.shadowFbo && this.shadowTex);
    if (useShadow) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
      gl.viewport(0, 0, 512, 512);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      const sp = this.shadowProg!;
      gl.useProgram(sp);
      gl.uniformMatrix3fv(this.uni(sp, 'uYawMat'), false, yawMatCM);
      gl.uniform1f(this.uni(sp, 'uMirrorX'), mirrorX);
      gl.uniformMatrix3fv(this.uni(sp, 'uLightBasis'), false, lightBasisCM);
      gl.uniform3f(this.uni(sp, 'uLightCenter'), lightCenter[0], lightCenter[1], lightCenter[2]);
      gl.uniform1f(this.uni(sp, 'uLightRadius'), lightRadius);
      const suBoneRot = this.uni(sp, 'uBoneRot');
      const suBoneTrans = this.uni(sp, 'uBoneTrans');
      for (const part of this.parts) {
        if (!part.vao || !this.isPartHierarchyVisible(part.name, trackPose)) continue;
        const { R, t } = computeBone(part.name);
        const rCM = new Float32Array([R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]]);
        gl.uniformMatrix3fv(suBoneRot, false, rCM);
        gl.uniform3f(suBoneTrans, t[0], t[1], t[2]);
        gl.bindVertexArray(part.vao);
        gl.drawArrays(gl.TRIANGLES, 0, part.vertCount);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    // Resize main canvas temporarily for supersampled RGBA bake
    if (this.canvas.width !== wSS || this.canvas.height !== hSS) {
      this.canvas.width = wSS;
      this.canvas.height = hSS;
    }
    gl.viewport(0, 0, wSS, hSS);
    gl.clearColor(0, 0, 0, 0);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    if (useShadow) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
      // Pass 2: Exact silhouette ground shadow cast onto y = 0 plane via PCF
      gl.depthMask(false);
      const gp = this.groundProg!;
      gl.useProgram(gp);
      gl.uniform2f(this.uni(gp, 'uViewport'), wSS, hSS);
      gl.uniform1f(this.uni(gp, 'uScale'), scaleSS);
      gl.uniform2f(this.uni(gp, 'uCenter'), centerSS[0], centerSS[1]);
      gl.uniform1f(this.uni(gp, 'uRadius'), lightRadius * 1.4);
      gl.uniformMatrix3fv(this.uni(gp, 'uLightBasis'), false, lightBasisCM);
      gl.uniform3f(this.uni(gp, 'uLightCenter'), lightCenter[0], lightCenter[1], lightCenter[2]);
      gl.uniform1f(this.uni(gp, 'uLightRadius'), lightRadius);
      gl.uniform1f(this.uni(gp, 'uShadowSoft'), sunSoft);
      gl.uniform1i(this.uni(gp, 'uShadowTex'), 0);
      gl.uniform1i(this.uni(gp, 'uShadowDataV2'), fo?.shadowOnly ? 1 : 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.depthMask(true);
    }

    // Pass 3: Supersampled V4 mesh with self-shadowing PCF (skipped for shadowOnly gshadow_* sheets)
    if (!fo?.shadowOnly) {
      const mp = this.prog;
      gl.useProgram(mp);
      gl.uniformMatrix3fv(this.uni(mp, 'uYawMat'), false, yawMatCM);
      gl.uniform1f(this.uni(mp, 'uMirrorX'), mirrorX);
      gl.uniform2f(this.uni(mp, 'uViewport'), wSS, hSS);
      gl.uniform1f(this.uni(mp, 'uScale'), scaleSS);
      gl.uniform2f(this.uni(mp, 'uCenter'), centerSS[0], centerSS[1]);
      gl.uniform2f(this.uni(mp, 'uPan'), 0, 0);
      gl.uniform1f(this.uni(mp, 'uDepthScale'), depthScale);
      gl.uniform1f(this.uni(mp, 'uDepthBias'), 0.0);
      gl.uniform3f(this.uni(mp, 'uSunDir'), sunDir[0], sunDir[1], sunDir[2]);
      gl.uniform1f(this.uni(mp, 'uSunIntensity'), opts.sunIntensity);
      gl.uniform1f(this.uni(mp, 'uAmbientIntensity'), opts.ambientIntensity);
      gl.uniform1i(this.uni(mp, 'uUseShadow'), useShadow ? 1 : 0);
      // Ryan 23 Des: sel bolong kanopi = ½ voxel (5 cm @ ppv 10 cm)
      gl.uniform1f(this.uni(mp, 'uVoxelCm'), Math.max(0.005, (opts.voxelCm || 10) / 200));
      gl.uniformMatrix3fv(this.uni(mp, 'uLightBasis'), false, lightBasisCM);
      gl.uniform3f(this.uni(mp, 'uLightCenter'), lightCenter[0], lightCenter[1], lightCenter[2]);
      gl.uniform1f(this.uni(mp, 'uLightRadius'), lightRadius);
      gl.uniform1f(this.uni(mp, 'uShadowSoft'), sunSoft);
      gl.uniform1i(this.uni(mp, 'uShadowTex'), 0);
      if (this.procTexArray) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.procTexArray);
        gl.uniform1i(this.uni(mp, 'uTexArray'), 1);
        gl.activeTexture(gl.TEXTURE0);
      }
      gl.uniform1f(this.uni(mp, 'uGamma'), opts.gamma ?? 1.08);
      gl.uniform1i(this.uni(mp, 'uToneMap'), opts.toneMap === 'classic' ? 1 : 0);

      const uBoneRot = this.uni(mp, 'uBoneRot');
      const uBoneTrans = this.uni(mp, 'uBoneTrans');
      for (const part of this.parts) {
        if (!part.vao || !this.isPartHierarchyVisible(part.name, trackPose)) continue;
        const { R, t } = computeBone(part.name);
        const rCM = new Float32Array([R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]]);
        gl.uniformMatrix3fv(uBoneRot, false, rCM);
        gl.uniform3f(uBoneTrans, t[0], t[1], t[2]);
        gl.bindVertexArray(part.vao);
        gl.drawArrays(gl.TRIANGLES, 0, part.vertCount);
      }
      gl.bindVertexArray(null);
    }
    if (useShadow) gl.bindTexture(gl.TEXTURE_2D, null);

    // Direct downsample from WebGL canvas when skipCanvasSS is set (avoids extra full-res copy)
    const canvas1x = resolveV4SpriteSSAA(
      opts.skipCanvasSS ? this.canvas : (() => {
        const c = document.createElement('canvas');
        c.width = wSS; c.height = hSS;
        c.getContext('2d')!.drawImage(this.canvas, 0, 0);
        return c;
      })(),
      wRaw,
      hRaw,
      ss,
      opts.aaFilter ?? 'lanczos',
      opts.sharpen ?? false
    );
    const canvasSS = opts.skipCanvasSS ? canvas1x : (() => {
      const c = document.createElement('canvas');
      c.width = wSS; c.height = hSS;
      c.getContext('2d')!.drawImage(this.canvas, 0, 0);
      return c;
    })();

    // Restore live preview canvas dimensions unless batch bake keeps size
    if (!opts.keepCanvasSize) {
      this.canvas.width = origW;
      this.canvas.height = origH;
    }
    const anchorX = wRaw * 0.5;
    const anchorY = hRaw * 0.72;

    const bakeMs = performance.now() - t0;
    return {
      canvas1x,
      canvasSS,
      w1x: wRaw,
      h1x: hRaw,
      wSS,
      hSS,
      ss,
      fitScale,
      anchorX,
      anchorY,
      bakeMs,
      faces: this.triCount,
    };
  }
}

function sinc(x: number): number {
  if (Math.abs(x) < 1e-6) return 1;
  const px = Math.PI * x;
  return Math.sin(px) / px;
}

/**
 * Downsample supersampled RGBA canvas (`wRaw*ss × hRaw*ss`) to `1×` (`wRaw × hRaw`)
 * using exact clamped Lanczos-2, Box SSAA, or Bilinear, plus optional 3×3 unsharp mask.
 */
const IS_LITTLE_ENDIAN = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;

/** Encode alpha bayangan PT (straight canvas) ke format rgb_z_v1 yang dibaca SHADOW_FS:
 *  R = shadowAmt (alpha), G/B = tinggi caster (0 dulu), A = coverage (1 di dalam bayangan). */
export function encodeGroundShadowRgbZ(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  if (IS_LITTLE_ENDIAN) {
    const u32 = new Uint32Array(img.data.buffer, img.data.byteOffset, img.data.byteLength >>> 2);
    for (let i = 0; i < u32.length; i++) {
      const a = u32[i] >>> 24;
      u32[i] = a <= 8 ? 0 : (0xff000000 | a);
    }
  } else {
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3];
      if (a <= 8) {
        d[i] = 0; d[i + 1] = 0; d[i + 2] = 0; d[i + 3] = 0;
        continue;
      }
      d[i] = a; d[i + 1] = 0; d[i + 2] = 0; d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

let _lanczos2Cache = new Map<number, { rad: number; weights: Float32Array }>();
let _sharpenScratch = new Uint8ClampedArray(0);
let _ssaaScratchCanvas: HTMLCanvasElement | null = null;
let _ssaaScratchCtx: CanvasRenderingContext2D | null = null;

function getCpuLanczosWeights(ss: number): { rad: number; weights: Float32Array } {
  let hit = _lanczos2Cache.get(ss);
  if (hit) return hit;
  const a = 2;
  const rad = Math.ceil(a * ss);
  const weights = new Float32Array(rad * 2 + 1);
  for (let k = -rad; k <= rad; k++) {
    const t = k / ss;
    weights[k + rad] = Math.abs(t) < a ? sinc(t) * sinc(t / a) : 0;
  }
  hit = { rad, weights };
  _lanczos2Cache.set(ss, hit);
  return hit;
}

export function resolveV4SpriteSSAA(
  canvasSS: HTMLCanvasElement,
  wRaw: number,
  hRaw: number,
  ss: number,
  aaFilter: 'lanczos' | 'box' | 'bilinear' = 'lanczos',
  sharpen = false
): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = wRaw;
  out.height = hRaw;
  const octx = out.getContext('2d')!;

  if (ss <= 1) {
    octx.imageSmoothingEnabled = false;
    octx.drawImage(canvasSS, 0, 0, wRaw, hRaw);
  } else if (aaFilter === 'bilinear') {
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = 'high';
    octx.drawImage(canvasSS, 0, 0, wRaw, hRaw);
  } else {
    const wSS = canvasSS.width;
    const hSS = canvasSS.height;
    let sctx = canvasSS.getContext('2d', { willReadFrequently: true });
    if (!sctx) {
      // Source is a WebGL canvas — blit once to reusable 2D scratch canvas
      if (!_ssaaScratchCanvas || !_ssaaScratchCtx) {
        _ssaaScratchCanvas = document.createElement('canvas');
        _ssaaScratchCtx = _ssaaScratchCanvas.getContext('2d', { willReadFrequently: true })!;
      }
      if (_ssaaScratchCanvas.width < wSS) _ssaaScratchCanvas.width = wSS;
      if (_ssaaScratchCanvas.height < hSS) _ssaaScratchCanvas.height = hSS;
      _ssaaScratchCtx.clearRect(0, 0, wSS, hSS);
      _ssaaScratchCtx.drawImage(canvasSS, 0, 0);
      sctx = _ssaaScratchCtx;
    }
    const src = sctx.getImageData(0, 0, wSS, hSS).data;
    const srcU32 = IS_LITTLE_ENDIAN ? new Uint32Array(src.buffer, src.byteOffset, src.byteLength >>> 2) : null;
    const dstImg = octx.createImageData(wRaw, hRaw);
    const dst = dstImg.data;

    // Precompute active X bounds per source row — skips empty transparent tiles in O(1)
    const rowMinX = new Int32Array(hSS);
    const rowMaxX = new Int32Array(hSS);
    if (srcU32) {
      for (let y = 0; y < hSS; y++) {
        const row = y * wSS;
        let mn = wSS, mx = -1;
        for (let x = 0; x < wSS; x++) {
          if ((srcU32[row + x] >>> 24) !== 0) {
            if (x < mn) mn = x;
            mx = x;
          }
        }
        rowMinX[y] = mn;
        rowMaxX[y] = mx;
      }
    } else {
      for (let y = 0; y < hSS; y++) { rowMinX[y] = 0; rowMaxX[y] = wSS - 1; }
    }

    if (aaFilter === 'box') {
      const inv = 1 / (ss * ss);
      const inv255 = 1 / 255;
      for (let y = 0; y < hRaw; y++) {
        const sy0 = y * ss;
        let rMn = wSS, rMx = -1;
        for (let dy = 0; dy < ss; dy++) {
          const ry = sy0 + dy;
          if (rowMinX[ry] < rMn) rMn = rowMinX[ry];
          if (rowMaxX[ry] > rMx) rMx = rowMaxX[ry];
        }
        if (rMx < rMn) continue;
        const xStart = Math.max(0, Math.floor(rMn / ss));
        const xEnd = Math.min(wRaw - 1, Math.floor(rMx / ss));
        for (let x = xStart; x <= xEnd; x++) {
          const sx0 = x * ss;
          let r = 0, g = 0, b = 0, a = 0;
          for (let dy = 0; dy < ss; dy++) {
            const row = (sy0 + dy) * wSS;
            for (let dx = 0; dx < ss; dx++) {
              const p = row + sx0 + dx;
              if (srcU32 && (srcU32[p] >>> 24) === 0) continue;
              const i = p * 4;
              const sa = src[i + 3];
              const al = sa * inv255;
              r += src[i] * al; g += src[i + 1] * al; b += src[i + 2] * al; a += sa;
            }
          }
          const fa = a * inv;
          if (fa > 0.5) {
            const di = (y * wRaw + x) * 4;
            const pa = 255 / fa;
            dst[di] = Math.min(255, Math.max(0, Math.round(r * inv * pa)));
            dst[di + 1] = Math.min(255, Math.max(0, Math.round(g * inv * pa)));
            dst[di + 2] = Math.min(255, Math.max(0, Math.round(b * inv * pa)));
            dst[di + 3] = Math.min(255, Math.max(0, Math.round(fa)));
          }
        }
      }
    } else {
      // Clamped Lanczos-2 (a = 2) with premultiplied alpha + row-active early-out
      const { rad, weights } = getCpuLanczosWeights(ss);
      const maxK = rad * 2;
      const inv255 = 1 / 255;
      for (let y = 0; y < hRaw; y++) {
        const cy = (y + 0.5) * ss - 0.5;
        const iy0 = Math.max(0, Math.floor(cy) - rad);
        const iy1 = Math.min(hSS - 1, Math.floor(cy) + rad);
        let rMn = wSS, rMx = -1;
        for (let sy = iy0; sy <= iy1; sy++) {
          if (rowMinX[sy] < rMn) rMn = rowMinX[sy];
          if (rowMaxX[sy] > rMx) rMx = rowMaxX[sy];
        }
        if (rMx < rMn) continue;
        // Precompute Y weights for this output row
        const wyArr = new Float32Array(iy1 - iy0 + 1);
        for (let sy = iy0; sy <= iy1; sy++) {
          const ki = Math.round(sy - cy) + rad;
          wyArr[sy - iy0] = weights[ki < 0 ? 0 : ki > maxK ? maxK : ki];
        }
        const xStart = Math.max(0, Math.floor((rMn - rad) / ss));
        const xEnd = Math.min(wRaw - 1, Math.ceil((rMx + rad) / ss));
        for (let x = xStart; x <= xEnd; x++) {
          const cx = (x + 0.5) * ss - 0.5;
          const ix0 = Math.max(0, Math.floor(cx) - rad);
          const ix1 = Math.min(wSS - 1, Math.floor(cx) + rad);
          if (ix1 < rMn || ix0 > rMx) continue;
          const xLen = ix1 - ix0 + 1;
          // Precompute X weights once per output pixel (not per row)
          const wxOff = Math.round(ix0 - cx) + rad;
          let r = 0, g = 0, b = 0, al = 0, wSum = 0;
          let mnR = 255, mxR = 0, mnG = 255, mxG = 0, mnB = 255, mxB = 0;
          for (let sy = iy0; sy <= iy1; sy++) {
            const wy = wyArr[sy - iy0];
            if (wy === 0) continue;
            const sMn = rowMinX[sy], sMx = rowMaxX[sy];
            const row = sy * wSS;
            for (let dx = 0; dx < xLen; dx++) {
              const ki = wxOff + dx;
              const wx = weights[ki < 0 ? 0 : ki > maxK ? maxK : ki];
              if (wx === 0) continue;
              const w = wx * wy;
              wSum += w;
              const sx = ix0 + dx;
              if (sx < sMn || sx > sMx) continue;
              const p = row + sx;
              if (srcU32 && (srcU32[p] >>> 24) === 0) continue;
              const i = p * 4;
              const saByte = src[i + 3];
              const sa = saByte * inv255;
              const saw = sa * w;
              const sr = src[i], sg = src[i + 1], sb = src[i + 2];
              r += sr * saw; g += sg * saw; b += sb * saw; al += saw;
              if (saByte > 12) {
                if (sr < mnR) mnR = sr; if (sr > mxR) mxR = sr;
                if (sg < mnG) mnG = sg; if (sg > mxG) mxG = sg;
                if (sb < mnB) mnB = sb; if (sb > mxB) mxB = sb;
              }
            }
          }
          if (wSum > 1e-5) {
            const fa = Math.max(0, Math.min(1, al / wSum));
            if (fa > 0.004) {
              const di = (y * wRaw + x) * 4;
              const inv = 1 / (wSum * fa);
              dst[di] = Math.min(mxR, Math.max(mnR, Math.round(r * inv)));
              dst[di + 1] = Math.min(mxG, Math.max(mnG, Math.round(g * inv)));
              dst[di + 2] = Math.min(mxB, Math.max(mnB, Math.round(b * inv)));
              dst[di + 3] = Math.min(255, Math.max(0, Math.round(fa * 255)));
            }
          }
        }
      }
    }
    octx.putImageData(dstImg, 0, 0);
  }

  if (sharpen) {
    const img = octx.getImageData(0, 0, wRaw, hRaw);
    const d = img.data;
    if (_sharpenScratch.length < d.length) _sharpenScratch = new Uint8ClampedArray(d.length);
    const s = _sharpenScratch.subarray(0, d.length);
    s.set(d);
    const amt = 0.45;
    const rowStride = wRaw * 4;
    for (let y = 1; y < hRaw - 1; y++) {
      let i = y * rowStride + 4;
      for (let x = 1; x < wRaw - 1; x++, i += 4) {
        if (s[i + 3] < 20) continue;
        const l = i - 4, r = i + 4, u = i - rowStride, dn = i + rowStride;
        d[i] = Math.max(0, Math.min(255, Math.round(s[i] + (s[i] - (s[l] + s[r] + s[u] + s[dn]) * 0.25) * amt)));
        d[i + 1] = Math.max(0, Math.min(255, Math.round(s[i + 1] + (s[i + 1] - (s[l + 1] + s[r + 1] + s[u + 1] + s[dn + 1]) * 0.25) * amt)));
        d[i + 2] = Math.max(0, Math.min(255, Math.round(s[i + 2] + (s[i + 2] - (s[l + 2] + s[r + 2] + s[u + 2] + s[dn + 2]) * 0.25) * amt)));
      }
    }
    octx.putImageData(img, 0, 0);
  }
  return out;
}

export { dot3, expandDustforgeToForgeV4, isDustforgeAsset };
