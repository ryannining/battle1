/**
 * ruinCollapse.ts — Deterministic procedural ruin / destroyed-building generator
 * for both Polygon (`forge-mesh-v4`) and Voxel (`battle2`) assets.
 *
 * Uses the same parameter contract as battle2's VOXEL_ASSET_CONTRACT.md:
 *   - ruinHeightRatio (0.12..0.75, default 0.34)
 *   - ruinSpread      (0.05..0.40, default 0.16)
 *   - ruinScorch      (0..1,       default 0.35)
 */

import type { VoxelAssetOut, VoxelPart } from './voxelSources';

export interface RuinOptions {
  heightRatio?: number;
  spread?: number;
  scorch?: number;
  seed?: number;
}

function hash01(seed: number): number {
  let x = (seed | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

function scorchHex(hex: unknown, amount: number): string {
  const s = typeof hex === 'string' ? hex.trim() : '#666666';
  const m = /^#([0-9a-fA-F]{6})$/.exec(s);
  if (!m) return '#443f3b';
  const v = parseInt(m[1], 16);
  const r = (v >> 16) & 255;
  const g = (v >> 8) & 255;
  const b = v & 255;
  const t = Math.max(0, Math.min(1, amount));
  // Warm charcoal ash target (#2c2623)
  const nr = Math.round(r * (1 - t) + 44 * t);
  const ng = Math.round(g * (1 - t) + 38 * t);
  const nb = Math.round(b * (1 - t) + 35 * t);
  return '#' + [nr, ng, nb].map((c) => c.toString(16).padStart(2, '0')).join('');
}

function getPartY(p: Record<string, unknown>): number {
  if (typeof p.cy === 'number') return p.cy;
  if (typeof p.y0 === 'number' && typeof p.y1 === 'number') return (p.y0 + p.y1) * 0.5;
  if (typeof p.y0 === 'number') return p.y0 + (typeof p.h === 'number' ? p.h * 0.5 : 0);
  if (Array.isArray(p.pos)) return Number(p.pos[1] ?? 0);
  if (Array.isArray(p.points) && p.points.length) {
    const ys = (p.points as Array<{ y?: number }>).map((pt) => Number(pt.y ?? 0));
    return ys.reduce((a, b) => a + b, 0) / ys.length;
  }
  if (Array.isArray(p.rings) && p.rings.length) {
    const ys = (p.rings as Array<{ y?: number }>).map((r) => Number(r.y ?? 0));
    return ys.reduce((a, b) => a + b, 0) / ys.length;
  }
  return 0;
}

function getPartMinMaxY(p: Record<string, unknown>): [number, number] {
  if (p.kind === 'tube' && Array.isArray(p.points) && p.points.length) {
    let mn = Infinity, mx = -Infinity;
    for (const pt of p.points as Array<{ y?: number; r?: number }>) {
      const y = Number(pt.y ?? 0), r = Number(pt.r ?? 0.03);
      if (y - r < mn) mn = y - r;
      if (y + r > mx) mx = y + r;
    }
    return [mn, mx];
  }
  if (Array.isArray(p.rings) && p.rings.length) {
    let mn = Infinity, mx = -Infinity;
    const baseY = Array.isArray(p.pos) ? Number(p.pos[1] ?? 0) : 0;
    for (const rg of p.rings as Array<{ y?: number }>) {
      const y = baseY + Number(rg.y ?? 0);
      if (y < mn) mn = y;
      if (y > mx) mx = y;
    }
    return [mn, mx];
  }
  const cy = getPartY(p);
  const hh = typeof p.ry === 'number' ? p.ry
    : typeof p.sy === 'number' ? p.sy * 0.5
    : typeof p.h === 'number' ? p.h * 0.5
    : typeof p.depth === 'number' ? p.depth * 0.5
    : 0.08;
  return [cy - hh, cy + hh];
}

/**
 * Procedurally collapse a `forge-mesh-v4` asset into tilted rubble slabs and scorched foundations.
 * Deterministic per `seed` and part index.
 */
export function collapseV4Asset(src: Record<string, unknown>, opts: RuinOptions = {}): Record<string, unknown> {
  const heightRatio = Math.max(0.12, Math.min(0.75, opts.heightRatio ?? 0.34));
  const spread = Math.max(0.05, Math.min(0.45, opts.spread ?? 0.16));
  const scorch = Math.max(0, Math.min(1, opts.scorch ?? 0.35));
  const seed = opts.seed ?? 1337;

  const rawParts = Array.isArray(src.parts) ? (src.parts as Array<Record<string, unknown>>) : [];
  if (!rawParts.length) return src;

  let minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of rawParts) {
    const y = getPartY(p);
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    const x = typeof p.cx === 'number' ? p.cx : Array.isArray(p.pos) ? Number(p.pos[0] ?? 0) : 0;
    const z = typeof p.cz === 'number' ? p.cz : Array.isArray(p.pos) ? Number(p.pos[2] ?? 0) : 0;
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const H = Math.max(0.5, maxY - minY);
  const footR = Math.max(0.8, Math.hypot(maxX - minX, maxZ - minZ) * 0.5);
  const cutY = minY + H * heightRatio;

  const collapsedParts: Array<Record<string, unknown>> = [];
  rawParts.forEach((orig, idx) => {
    const p: Record<string, unknown> = JSON.parse(JSON.stringify(orig));
    const y = getPartY(p);
    const r0 = hash01(seed + idx * 31 + 1);
    const r1 = hash01(seed + idx * 31 + 7);
    const r2 = hash01(seed + idx * 31 + 13);
    const r3 = hash01(seed + idx * 31 + 19);

    const isUpper = y > cutY;
    // Drop small top details occasionally to make silhouette feel truly broken
    if (isUpper && r3 > 0.84) return;

    // Darken/scorch colors (stronger on collapsed upper pieces)
    const scAmt = Math.min(0.9, scorch * (isUpper ? 1.15 : 0.72) + r0 * 0.15);
    if (typeof p.color === 'string') p.color = scorchHex(p.color, scAmt);
    if (typeof p.topColor === 'string') p.topColor = scorchHex(p.topColor, scAmt * 0.9);
    if (typeof p.botColor === 'string') p.botColor = scorchHex(p.botColor, Math.min(0.95, scAmt * 1.25));
    // Kill most emissive lights on broken ruins
    if (p.emissive && r2 > 0.25) p.emissive = false;

    if (isUpper) {
      // Collapse upper part down toward ground with outward scatter & tilt
      const angle = r0 * Math.PI * 2;
      const dist = footR * spread * (0.4 + r1 * 1.4);
      const dx = Math.cos(angle) * dist;
      const dz = Math.sin(angle) * dist;
      // Drop upper part all the way to the ground (y=0) with slight rubble stacking — zero floating pieces!
      const [pMinY, pMaxY] = getPartMinMaxY(p);
      const halfH = Math.max(0.03, (pMaxY - pMinY) * 0.5);
      const targetBottomY = minY + (r2 < 0.65 ? 0 : halfH * 0.35);
      const dy = targetBottomY - pMinY;
      const tiltX = (r0 - 0.5) * 1.15;
      const tiltY = (r1 - 0.5) * 0.85;
      const tiltZ = (r2 - 0.5) * 1.15;

      if (p.kind === 'cylinder' || p.kind === 'cone') {
        if (typeof p.y0 === 'number' && typeof p.y1 === 'number') {
          p.x0 = Number(p.x0 ?? 0) + dx;
          p.x1 = Number(p.x1 ?? p.x0 ?? 0) + dx + (r0 - 0.5) * 0.25;
          p.y0 = Math.max(minY, Number(p.y0) + dy);
          p.y1 = Math.max(minY + 0.05, Number(p.y1) + dy - (r1 * 0.25));
          p.z0 = Number(p.z0 ?? 0) + dz;
          p.z1 = Number(p.z1 ?? p.z0 ?? 0) + dz + (r2 - 0.5) * 0.25;
          collapsedParts.push(p);
          return;
        }
      }
      if (p.kind === 'tube' && Array.isArray(p.points)) {
        p.points = (p.points as Array<Record<string, unknown>>).map((pt) => ({
          ...pt,
          x: Number(pt.x ?? 0) + dx,
          y: Math.max(minY, Number(pt.y ?? 0) + dy),
          z: Number(pt.z ?? 0) + dz,
        }));
        collapsedParts.push(p);
        return;
      }

      if (Array.isArray(p.pos)) {
        const bp = p.pos as number[];
        p.pos = [(bp[0] || 0) + dx, Math.max(minY, (bp[1] || 0) + dy), (bp[2] || 0) + dz];
      } else {
        p.cx = Number(p.cx ?? 0) + dx;
        if (typeof p.y0 === 'number') p.y0 = Math.max(minY, p.y0 + dy);
        else p.cy = Math.max(minY, Number(p.cy ?? 0) + dy);
        p.cz = Number(p.cz ?? 0) + dz;
      }

      const rot = Array.isArray(p.rot)
        ? (p.rot as number[]).slice()
        : [Number(p.rotX ?? 0), Number(p.rotY ?? 0), Number(p.rotZ ?? 0)];
      rot[0] = (rot[0] || 0) + tiltX;
      rot[1] = (rot[1] || 0) + tiltY;
      rot[2] = (rot[2] || 0) + tiltZ;
      p.rot = rot;
      delete p.rotX; delete p.rotY; delete p.rotZ;
    }

    collapsedParts.push(p);
  });

  return {
    ...src,
    id: `${String(src.id || 'asset')}_ruin`,
    name: `${String(src.name || src.id || 'Asset')} (Hancur)`,
    parts: collapsedParts,
  };
}

/**
 * Lightweight deterministic voxel ruin generator:
 * - Asymmetric corner-impact height cut (`ruinHeightRatio`)
 * - Drops broken upper voxels down as scattered rubble (`ruinSpread`)
 * - Scorches palette keys toward warm charcoal (`ruinScorch`)
 */
export function collapseVoxelAsset(base: VoxelAssetOut, opts: RuinOptions = {}): VoxelAssetOut {
  const heightRatio = Math.max(0.12, Math.min(0.75, opts.heightRatio ?? 0.34));
  const spread = Math.max(0.05, Math.min(0.45, opts.spread ?? 0.16));
  const scorch = Math.max(0, Math.min(1, opts.scorch ?? 0.35));
  const seed = opts.seed ?? 1337;

  const out: VoxelAssetOut = JSON.parse(JSON.stringify(base));
  out.id = `${out.id || 'asset'}_ruin`;
  out.name = `${out.name || out.id} (Hancur)`;

  // Scorch palette colors
  for (const [k, hex] of Object.entries(out.palette || {})) {
    if (k === '0') continue;
    out.palette[k] = scorchHex(hex, scorch);
  }
  delete out.lights;

  // Compute global voxel bbox
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of Object.values(out.parts || {})) {
    const [sx, sy, sz] = p.size;
    const [ox, oy, oz] = p.offset;
    if (ox < minX) minX = ox; if (ox + sx - 1 > maxX) maxX = ox + sx - 1;
    if (oy < minY) minY = oy; if (oy + sy - 1 > maxY) maxY = oy + sy - 1;
    if (oz < minZ) minZ = oz; if (oz + sz - 1 > maxZ) maxZ = oz + sz - 1;
  }
  if (!Number.isFinite(minY)) return out;
  const H = Math.max(1, maxY - minY + 1);
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const spanX = Math.max(1, maxX - minX + 1);
  const spanZ = Math.max(1, maxZ - minZ + 1);

  const grid = new Map<string, string>();
  const rubbleHeights = new Map<string, number>();
  let idx = 0;

  for (const p of Object.values(out.parts || {})) {
    const [sx, sy, sz] = p.size;
    const [ox, oy, oz] = p.offset;
    for (let y = 0; y < sy; y++) {
      const layer = p.layers[y] || '';
      const wy = oy + y;
      for (let z = 0; z < sz; z++) {
        const wz = oz + z;
        for (let x = 0; x < sx; x++) {
          const ch = layer[z * sx + x];
          if (!ch || ch === '0') continue;
          const wx = ox + x;
          // Asymmetric corner-impact slope: one corner stands taller, opposite side crushed low
          const diag = ((wx - minX) / spanX) * 0.55 + ((wz - minZ) / spanZ) * 0.45;
          const jag = (hash01(seed + wx * 17 + wz * 31) - 0.5) * 0.16;
          const localCut = minY + Math.max(1, Math.round(H * (heightRatio + (diag - 0.5) * 0.36 + jag)));
          if (wy <= localCut) {
            grid.set(`${wx},${wy},${wz}`, ch);
            const colKey = `${wx},${wz}`;
            if ((rubbleHeights.get(colKey) ?? minY - 1) < wy) rubbleHeights.set(colKey, wy);
          } else {
            // Drop subset of upper voxels as scattered rubble piles near ground
            idx++;
            if (hash01(seed + idx * 13) > 0.32) continue;
            const rA = hash01(seed + idx * 29 + 3) * Math.PI * 2;
            const rD = hash01(seed + idx * 41 + 9) * Math.max(spanX, spanZ) * spread;
            const tx = Math.round(wx + Math.cos(rA) * rD);
            const tz = Math.round(wz + Math.sin(rA) * rD);
            const colKey = `${tx},${tz}`;
            const curH = rubbleHeights.get(colKey) ?? (minY - 1);
            const ty = Math.min(localCut, curH + 1);
            if (ty - minY < H * 0.35 && Math.hypot(tx - cx, tz - cz) < Math.max(spanX, spanZ) * 0.95) {
              grid.set(`${tx},${ty},${tz}`, ch);
              rubbleHeights.set(colKey, ty);
            }
          }
        }
      }
    }
  }

  let rMinX = Infinity, rMaxX = -Infinity, rMinY = Infinity, rMaxY = -Infinity, rMinZ = Infinity, rMaxZ = -Infinity;
  for (const k of grid.keys()) {
    const [x, y, z] = k.split(',').map(Number);
    if (x < rMinX) rMinX = x; if (x > rMaxX) rMaxX = x;
    if (y < rMinY) rMinY = y; if (y > rMaxY) rMaxY = y;
    if (z < rMinZ) rMinZ = z; if (z > rMaxZ) rMaxZ = z;
  }
  if (!Number.isFinite(rMinX)) return out;

  const sx = rMaxX - rMinX + 1;
  const sy = rMaxY - rMinY + 1;
  const sz = rMaxZ - rMinZ + 1;
  const layers: string[] = [];
  for (let y = 0; y < sy; y++) {
    let s = '';
    for (let z = 0; z < sz; z++) {
      for (let x = 0; x < sx; x++) s += grid.get(`${rMinX + x},${rMinY + y},${rMinZ + z}`) ?? '0';
    }
    layers.push(s);
  }
  const ruinPart: VoxelPart = {
    size: [sx, sy, sz],
    pivot: [Math.round((rMinX + rMaxX) * 0.5), rMinY, Math.round((rMinZ + rMaxZ) * 0.5)],
    offset: [rMinX, rMinY, rMinZ],
    parent: '',
    layers,
  };
  out.parts = { ruin: ruinPart };
  delete out.animations;
  return out;
}
