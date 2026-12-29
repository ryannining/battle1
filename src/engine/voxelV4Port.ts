/**
 * voxelV4Port.ts — Port langsung voxelizer `voxelizeMesh` dari
 * `public/voxelgenerator4.html` ke engine bake battle2.
 *
 * Dipakai jalur V4 yang butuh voxel (terutama HANCUR): bangun segitiga V4
 * lewat `tessellateV4Part` (geometri yang sama dengan V4MeshRenderer), lalu
 * rasterisasi PERMUKAAN segitiga seperti v4.html — sampling barycentric tanpa
 * cap, palet di-quantize 20 tingkat/channel + cache warna, key voxel integer
 * packed (bukan string), part dikelompokkan per nama part. Output VoxelCharacter
 * siap dimasukkan ke `applyVoxelRuinV4` / `collapseVoxelCharacter`.
 *
 * Parameter & rumus mengikuti v4.html; bedanya hanya implementasi internal
 * (Map integer + cache angka) supaya cepat di main thread.
 */

import type { VoxelCharacter, VoxelPart } from '../types/voxel';
import { tessellateV4Part } from '../standalone/v4MeshRenderer';
import { expandDustforgeToForgeV4, isDustforgeAsset } from '../standalone/svgCadExpand';
import { groundV4Source, resolveV4MirrorX, v4AssetScale } from '../standalone/voxelSources';

const GLYPHS = '123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ!@#$%^&*()-_=+[]{};:,.<>?/~|';

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v * 255))).toString(16).padStart(2, '0'))
      .join('')
  );
}

function packVox(x: number, y: number, z: number): number {
  return ((x + 512) << 20) | ((y + 512) << 10) | (z + 512);
}

interface VoxColorEntry {
  r: number;
  g: number;
  b: number;
  em: boolean;
  gl: boolean;
}

export interface VoxelizeV4FastOptions {
  /** Resolusi voxel cm (default 10). */
  voxelCm?: number;
  /** Paksa cermin X; kosong = field mirrorX sumber / default format. */
  mirrorX?: boolean;
}

export interface VoxelizeV4FastResult extends VoxelCharacter {
  voxelCm: number;
  voxelCount: number;
  dims: [number, number, number];
}

/**
 * Voxelisasi aset V4 (forge-mesh-v4 `parts[]` atau Mars `primitives[]`)
 * menjadi VoxelCharacter dengan algoritma `voxelizeMesh` v4.html.
 */
export function voxelizeV4AssetFast(
  rawSrc: Record<string, unknown>,
  opts: VoxelizeV4FastOptions = {},
): VoxelizeV4FastResult {
  if (isDustforgeAsset(rawSrc)) rawSrc = expandDustforgeToForgeV4(rawSrc);
  const src = groundV4Source(rawSrc);
  const rawStep = Math.max(0.05, (opts.voxelCm ?? 10) / 100);
  const scale = v4AssetScale(src);
  const mirror = resolveV4MirrorX(src, opts.mirrorX);

  const rawParts = (
    Array.isArray(src.parts) ? src.parts : Array.isArray(src.primitives) ? src.primitives : []
  ) as Array<Record<string, unknown>>;

  // Bounds mesh (meter) untuk step pengaman maxSpan/1024 seperti v4.html.
  let bMinX = Infinity, bMaxX = -Infinity, bMinY = Infinity, bMaxY = -Infinity, bMinZ = Infinity, bMaxZ = -Infinity;
  // Kumpulkan segitiga per part (grup nama part, seperti buildV4Mesh v4.html).
  interface PartTris {
    name: string;
    pos: number[];
    col: number[];
    mat: number[];
  }
  const groups = new Map<string, PartTris>();
  for (let pi = 0; pi < rawParts.length; pi++) {
    const p = rawParts[pi];
    if (!p || typeof p !== 'object' || Array.isArray(p)) continue;
    const name = String((p && (p as Record<string, unknown>).part) || 'body');
    let mesh: { pos: number[]; norm: number[]; col: number[]; mat: number[] };
    try {
      mesh = tessellateV4Part(p);
    } catch {
      continue;
    }
    if (!mesh.pos.length) continue;
    let grp = groups.get(name);
    if (!grp) {
      grp = { name, pos: [], col: [], mat: [] };
      groups.set(name, grp);
    }
    const pos = mesh.pos;
    const col = mesh.col;
    const mat = mesh.mat;
    grp.pos.push(...pos);
    grp.col.push(...col);
    grp.mat.push(...mat);
    for (let i = 0; i < pos.length; i += 3) {
      const x = pos[i], y = pos[i + 1], z = pos[i + 2];
      if (x < bMinX) bMinX = x; if (x > bMaxX) bMaxX = x;
      if (y < bMinY) bMinY = y; if (y > bMaxY) bMaxY = y;
      if (z < bMinZ) bMinZ = z; if (z > bMaxZ) bMaxZ = z;
    }
  }
  const maxSpan = Number.isFinite(bMinX)
    ? Math.max(0.1, bMaxX - bMinX, bMaxY - bMinY, bMaxZ - bMinZ)
    : 0.1;
  const step = Math.max(rawStep, maxSpan / 1024);
  const invRaw = 1 / step; // v4.html memakai 1/step (tanpa voxelScale)
  const useScale = Math.abs(scale - 1) > 1e-9;

  const pal: Record<string, string> = { '0': '' };
  const entries: VoxColorEntry[] = [];
  const colorCache = new Map<number, number>(); // key quantized -> kode glyph (1..N)
  const glyphOf = (code: number): string => GLYPHS[code - 1];

  const colorCode = (r: number, g: number, b: number, em: boolean, gl: boolean): number => {
    const rq = Math.round(Math.max(0, Math.min(1, r)) * 20);
    const gq = Math.round(Math.max(0, Math.min(1, g)) * 20);
    const bq = Math.round(Math.max(0, Math.min(1, b)) * 20);
    const ck = (((rq * 21 + gq) * 21 + bq) * 2 + (em ? 1 : 0)) * 2 + (gl ? 1 : 0);
    const hit = colorCache.get(ck);
    if (hit !== undefined) return hit;
    const rr = rq / 20, gg = gq / 20, bb = bq / 20;
    let bk = 0, bd = Infinity;
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      if (e.em !== em || e.gl !== gl) continue;
      const d = (e.r - rr) * (e.r - rr) + (e.g - gg) * (e.g - gg) + (e.b - bb) * (e.b - bb);
      if (d < bd) { bd = d; bk = i + 1; }
    }
    if (bk && (bd < 0.004 || entries.length >= GLYPHS.length)) {
      colorCache.set(ck, bk);
      return bk;
    }
    if (entries.length >= GLYPHS.length) {
      // Palet penuh: pakai entri terdekat (sama seperti v4.html yang berhenti menambah).
      colorCache.set(ck, bk || 1);
      return bk || 1;
    }
    const code = entries.length + 1;
    entries.push({ r: rr, g: gg, b: bb, em, gl });
    pal[glyphOf(code)] = rgbToHex(rr, gg, bb);
    colorCache.set(ck, code);
    return code;
  };

  let gx0 = Infinity, gx1 = -Infinity, gy0 = Infinity, gy1 = -Infinity, gz0 = Infinity, gz1 = -Infinity;
  let occ = 0;
  const partsOut: Record<string, VoxelPart> = {};

  const invEff = useScale ? scale / step : invRaw;
  const mirrorSign = mirror ? -1 : 1;

  for (const grp of groups.values()) {
    const g = new Map<number, number>(); // packed key -> kode warna (1..N)
    const p = grp.pos, c = grp.col, m = grp.mat;
    const triCount = Math.floor(p.length / 9);
    for (let t = 0; t < triCount; t++) {
      const i0 = t * 9;
      const m0 = t * 12;
      const ax = p[i0], ay = p[i0 + 1], az = p[i0 + 2];
      const bx = p[i0 + 3], by = p[i0 + 4], bz = p[i0 + 5];
      const dx = p[i0 + 6], dy = p[i0 + 7], dz = p[i0 + 8];
      const code = colorCode(
        (c[i0] + c[i0 + 3] + c[i0 + 6]) / 3,
        (c[i0 + 1] + c[i0 + 4] + c[i0 + 7]) / 3,
        (c[i0 + 2] + c[i0 + 5] + c[i0 + 8]) / 3,
        m[m0] > 0.1,
        m[m0 + 3] < 0.92 && m[m0 + 3] >= 0,
      );
      const maxE = Math.max(
        Math.hypot(bx - ax, by - ay, bz - az),
        Math.hypot(dx - ax, dy - ay, dz - az),
        Math.hypot(dx - bx, dy - by, dz - bz),
      ) * invEff;
      const st = Math.max(1, Math.ceil(maxE * 1.45));
      const rec = (x: number, y: number, z: number): void => {
        let wx = mirrorSign * Math.floor(x * invEff);
        const wy = Math.floor(y * invEff);
        const wz = Math.floor(z * invEff);
        // v4.html clamp -500..500 (pack 10-bit).
        if (wx < -500) wx = -500; else if (wx > 500) wx = 500;
        let cy = wy; if (cy < -500) cy = -500; else if (cy > 500) cy = 500;
        let cz = wz; if (cz < -500) cz = -500; else if (cz > 500) cz = 500;
        const pk = packVox(wx, cy, cz);
        if (!g.has(pk)) {
          g.set(pk, code);
          occ++;
          if (wx < gx0) gx0 = wx; if (wx > gx1) gx1 = wx;
          if (cy < gy0) gy0 = cy; if (cy > gy1) gy1 = cy;
          if (cz < gz0) gz0 = cz; if (cz > gz1) gz1 = cz;
        }
      };
      if (st === 1) {
        rec((ax + bx + dx) / 3, (ay + by + dy) / 3, (az + bz + dz) / 3);
        continue;
      }
      for (let i = 0; i <= st; i++) {
        const u = i / st;
        const mj = st - i;
        for (let j = 0; j <= mj; j++) {
          const v = j / st;
          const w = 1 - u - v;
          rec(
            w * ax + u * bx + v * dx,
            w * ay + u * by + v * dy,
            w * az + u * bz + v * dz,
          );
        }
      }
    }
    if (!g.size) continue;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const pk of g.keys()) {
      const x = ((pk >>> 20) & 1023) - 512;
      const y = ((pk >>> 10) & 1023) - 512;
      const z = (pk & 1023) - 512;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    const sx = x1 - x0 + 1, sy = y1 - y0 + 1, sz = z1 - z0 + 1;
    const layers: string[] = [];
    const row = new Array<string>(sx);
    for (let y = 0; y < sy; y++) {
      let line = '';
      const yk = y0 + y;
      for (let z = 0; z < sz; z++) {
        const zk = z0 + z;
        for (let x = 0; x < sx; x++) {
          const code = g.get(packVox(x0 + x, yk, zk));
          row[x] = code ? glyphOf(code) : '0';
        }
        line += row.join('');
      }
      layers.push(line);
    }
    partsOut[grp.name] = {
      size: [sx, sy, sz],
      pivot: [Math.round((x0 + x1) * 0.5), y0, Math.round((z0 + z1) * 0.5)],
      offset: [x0, y0, z0],
      parent: '',
      layers,
    };
  }

  return {
    id: String(src.id || src.name || 'v4_asset'),
    name: String(src.name || src.id || 'V4 Asset'),
    palette: pal,
    parts: partsOut,
    animations: { rest: { duration: 1, loop: true, tracks: {} } },
    voxelCm: Number((step * 100).toFixed(2)),
    voxelCount: occ,
    dims: Number.isFinite(gx0) ? [gx1 - gx0 + 1, gy1 - gy0 + 1, gz1 - gz0 + 1] : [0, 0, 0],
  } as VoxelizeV4FastResult;
}
