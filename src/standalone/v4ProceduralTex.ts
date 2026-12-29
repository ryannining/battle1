/**
 * v4ProceduralTex.ts — Zero-dependency seamless procedural tile generator
 * for forge-mesh-v4 per-part triplanar textures (WebGL2 sampler2DArray).
 *
 * Backward-compatible: parts without `texture` get texId = 0 (neutral flat).
 * All tiles are deterministic, seamless (periodic modulo N), and packed into:
 *   R = albedo multiplier (centered ~0.88–1.0, grooves darker)
 *   G = height map (0..1) for triplanar finite-difference bump mapping
 *   B = roughness bias (0.5 = neutral, >0.5 rougher, <0.5 glossier)
 *   A = 255
 */

export type V4TextureKind =
  | 'none'
  | 'brick'
  | 'stone'
  | 'cobble'
  | 'roof_tile'
  | 'concrete'
  | 'plaster'
  | 'wood_plank'
  | 'metal_panel'
  | 'corrugated'
  | 'fabric'
  | 'thatch';

export interface V4TextureSpec {
  kind: V4TextureKind;
  /** World metres per tile repeat (default varies by material, e.g. 1.0–2.4 m). */
  scale?: number;
  /** Albedo modulation strength 0..1 (default per material). */
  strength?: number;
  /** Bump/normal relief strength 0..1 (default per material). */
  bump?: number;
}

export interface V4ResolvedTexture {
  id: number;
  scale: number;
  strength: number;
  bump: number;
}

export const V4_TEX_KINDS: V4TextureKind[] = [
  'none',        // 0
  'brick',       // 1
  'stone',       // 2
  'cobble',      // 3
  'roof_tile',   // 4
  'concrete',    // 5
  'plaster',     // 6
  'wood_plank',  // 7
  'metal_panel', // 8
  'corrugated',  // 9
  'fabric',      // 10
  'thatch',      // 11
];

const TEX_ID_MAP: Record<string, number> = {
  none: 0,
  brick: 1,
  bricks: 1,
  bata: 1,
  stone: 2,
  ashlar: 2,
  batu: 2,
  cobble: 3,
  cobblestone: 3,
  roof_tile: 4,
  roof: 4,
  tile: 4,
  genteng: 4,
  kawara: 4,
  concrete: 5,
  beton: 5,
  plaster: 6,
  stucco: 6,
  plester: 6,
  wood_plank: 7,
  wood: 7,
  plank: 7,
  kayu: 7,
  metal_panel: 8,
  metal: 8,
  panel: 8,
  armor: 8,
  corrugated: 9,
  container: 9,
  ribbed: 9,
  fabric: 10,
  canvas: 10,
  sandbag: 10,
  tenda: 10,
  thatch: 11,
  straw: 11,
  jerami: 11,
};

const TEX_DEFAULTS: Record<number, { scale: number; strength: number; bump: number }> = {
  0:  { scale: 1.0, strength: 0.0,  bump: 0.0 },
  1:  { scale: 1.8, strength: 0.72, bump: 0.78 }, // brick
  2:  { scale: 2.6, strength: 0.70, bump: 0.80 }, // stone
  3:  { scale: 2.2, strength: 0.75, bump: 0.85 }, // cobble
  4:  { scale: 1.6, strength: 0.72, bump: 0.88 }, // roof_tile
  5:  { scale: 2.8, strength: 0.50, bump: 0.55 }, // concrete
  6:  { scale: 2.2, strength: 0.42, bump: 0.45 }, // plaster
  7:  { scale: 2.2, strength: 0.65, bump: 0.62 }, // wood_plank
  8:  { scale: 2.4, strength: 0.58, bump: 0.70 }, // metal_panel
  9:  { scale: 1.6, strength: 0.62, bump: 0.85 }, // corrugated
  10: { scale: 1.2, strength: 0.48, bump: 0.52 }, // fabric
  11: { scale: 1.8, strength: 0.68, bump: 0.72 }, // thatch
};

export function resolveV4Texture(raw: unknown): V4ResolvedTexture {
  if (!raw) return { id: 0, scale: 1, strength: 0, bump: 0 };
  if (typeof raw === 'string') {
    const id = TEX_ID_MAP[raw.trim().toLowerCase()] ?? 0;
    const d = TEX_DEFAULTS[id] ?? TEX_DEFAULTS[0];
    return { id, scale: d.scale, strength: d.strength, bump: d.bump };
  }
  if (typeof raw === 'object') {
    const o = raw as Record<string, unknown>;
    const k = typeof o.kind === 'string' ? o.kind.trim().toLowerCase() : 'none';
    const id = TEX_ID_MAP[k] ?? 0;
    if (id === 0) return { id: 0, scale: 1, strength: 0, bump: 0 };
    const d = TEX_DEFAULTS[id];
    const scale = typeof o.scale === 'number' && Number.isFinite(o.scale) && o.scale > 0.05 ? o.scale : d.scale;
    const strength = typeof o.strength === 'number' && Number.isFinite(o.strength) ? Math.max(0, Math.min(1, o.strength)) : d.strength;
    const bump = typeof o.bump === 'number' && Number.isFinite(o.bump) ? Math.max(0, Math.min(1, o.bump)) : d.bump;
    return { id, scale, strength, bump };
  }
  return { id: 0, scale: 1, strength: 0, bump: 0 };
}

export const V4_TEX_SIZE = 128;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function hash2(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function tileNoise(x: number, y: number, period: number, seed: number): number {
  const px = ((x % period) + period) % period;
  const py = ((y % period) + period) % period;
  const x0 = Math.floor(px), y0 = Math.floor(py);
  const x1 = (x0 + 1) % period, y1 = (y0 + 1) % period;
  const fx = px - x0, fy = py - y0;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash2(x0, y0, seed);
  const b = hash2(x1, y0, seed);
  const c = hash2(x0, y1, seed);
  const d = hash2(x1, y1, seed);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}

function fbmTile(u: number, v: number, baseFreq: number, octaves: number, seed: number): number {
  let sum = 0, amp = 0.5, norm = 0;
  let freq = baseFreq;
  for (let i = 0; i < octaves; i++) {
    sum += tileNoise(u * freq, v * freq, freq, seed + i * 31) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

/** Generate packed RGBA bytes for all 12 slices (128 * 128 * 12 * 4). */
export function buildV4ProceduralAtlas(): { data: Uint8Array; size: number; layers: number } {
  const S = V4_TEX_SIZE;
  const layers = V4_TEX_KINDS.length;
  const data = new Uint8Array(S * S * layers * 4);

  for (let slice = 0; slice < layers; slice++) {
    const baseOff = slice * S * S * 4;
    for (let y = 0; y < S; y++) {
      const v = (y + 0.5) / S;
      for (let x = 0; x < S; x++) {
        const u = (x + 0.5) / S;
        let alb = 1.0;
        let h = 0.5;
        let rgh = 0.5;

        if (slice === 0) {
          // Neutral flat
          alb = 1.0; h = 0.5; rgh = 0.5;
        } else if (slice === 1) {
          // Brick (running bond: 4 cols x 8 rows)
          const rows = 8, cols = 4;
          const ry = Math.floor(v * rows);
          const off = (ry % 2) * 0.5;
          const fu = (u * cols + off) % 1;
          const fv = (v * rows) % 1;
          const cx = Math.floor(u * cols + off) % cols;
          const groutX = 0.055;
          const groutY = 0.095;
          const inMortar = fu < groutX || fu > 1 - groutX || fv < groutY || fv > 1 - groutY;
          const noise = fbmTile(u, v, 16, 3, 11);
          const tone = 0.84 + 0.24 * hash2(cx, ry, 7);
          if (inMortar) {
            alb = 0.48 + 0.14 * noise;
            h = 0.12 + 0.08 * noise;
            rgh = 0.78;
          } else {
            const dx = Math.min(fu - groutX, 1 - groutX - fu) / 0.09;
            const dy = Math.min(fv - groutY, 1 - groutY - fv) / 0.14;
            const bevel = clamp01(Math.min(dx, dy));
            alb = tone * (0.86 + 0.18 * noise) * (0.88 + 0.12 * bevel);
            h = 0.42 + 0.42 * bevel + 0.12 * noise;
            rgh = 0.55 + 0.15 * (1 - noise);
          }
        } else if (slice === 2) {
          // Stone ashlar (irregular coursed blocks)
          const rows = 4;
          const ry = Math.floor(v * rows);
          const fv = (v * rows) % 1;
          const cols = ry % 2 === 0 ? 3 : 2;
          const shift = hash2(ry, 1, 23) * 0.5;
          const bu = (u * cols + shift) % 1;
          const cx = Math.floor(u * cols + shift) % cols;
          const n1 = fbmTile(u, v, 12, 3, 29);
          const warp = (n1 - 0.5) * 0.04;
          const joint = 0.05;
          const dx = Math.min(bu + warp, 1 - bu - warp);
          const dy = Math.min(fv + warp, 1 - fv - warp);
          const dEdge = Math.min(dx, dy);
          if (dEdge < joint) {
            alb = 0.46 + 0.14 * n1;
            h = 0.12 + 0.1 * n1;
            rgh = 0.8;
          } else {
            const bevel = clamp01((dEdge - joint) / 0.12);
            const tone = 0.82 + 0.28 * hash2(cx, ry, 41);
            alb = tone * (0.82 + 0.24 * n1) * (0.88 + 0.12 * bevel);
            h = 0.38 + 0.42 * bevel + 0.18 * n1;
            rgh = 0.58 + 0.2 * (1 - n1);
          }
        } else if (slice === 3) {
          // Cobble (periodic Voronoi cells)
          const grid = 5;
          const gx = u * grid, gy = v * grid;
          const ix = Math.floor(gx), iy = Math.floor(gy);
          let d1 = 9, d2 = 9, cid = 0;
          for (let oy = -1; oy <= 1; oy++) {
            for (let ox = -1; ox <= 1; ox++) {
              const nx = (ix + ox + grid) % grid;
              const ny = (iy + oy + grid) % grid;
              const px = ix + ox + 0.18 + 0.64 * hash2(nx, ny, 53);
              const py = iy + oy + 0.18 + 0.64 * hash2(nx, ny, 67);
              const dist = Math.hypot(gx - px, gy - py);
              if (dist < d1) { d2 = d1; d1 = dist; cid = hash2(nx, ny, 71); }
              else if (dist < d2) { d2 = dist; }
            }
          }
          const edge = d2 - d1;
          const n = fbmTile(u, v, 16, 2, 79);
          const dome = clamp01((edge - 0.06) / 0.26);
          if (edge < 0.065) {
            alb = 0.38 + 0.14 * n;
            h = 0.08 + 0.08 * n;
            rgh = 0.82;
          } else {
            alb = (0.76 + 0.28 * cid) * (0.82 + 0.22 * dome) * (0.9 + 0.14 * n);
            h = 0.22 + 0.62 * Math.sqrt(dome) + 0.1 * n;
            rgh = 0.45 + 0.22 * (1 - dome);
          }
        } else if (slice === 4) {
          // Roof tile (overlapping scalloped kawara/terracotta rows)
          const rows = 6, cols = 6;
          const rv = v * rows;
          const ry = Math.floor(rv);
          const fv = rv - ry;
          const off = (ry % 2) * 0.5;
          const ru = u * cols + off;
          const rx = Math.floor(ru) % cols;
          const fu = ru - Math.floor(ru);
          const arc = Math.sin(fu * Math.PI); // 0 at edges, 1 at crest
          const lip = fv < 0.16 ? fv / 0.16 : 1.0;
          const slope = 0.25 + 0.75 * fv;
          const n = fbmTile(u, v, 16, 2, 97);
          const tone = 0.84 + 0.22 * hash2(rx, ry, 103);
          alb = tone * (0.62 + 0.38 * arc) * (0.58 + 0.42 * lip) * (0.92 + 0.1 * n);
          h = clamp01(0.12 + 0.46 * slope * (0.55 + 0.45 * arc) + 0.32 * lip * arc);
          rgh = 0.42 + 0.24 * (1 - arc);
        } else if (slice === 5) {
          // Concrete (mottled grit + subtle panel joints + tie holes)
          const nLow = fbmTile(u, v, 6, 3, 131);
          const nHi = fbmTile(u, v, 24, 2, 149);
          const panels = 2;
          const pu = (u * panels) % 1;
          const pv = (v * panels) % 1;
          const seam = pu < 0.025 || pu > 0.975 || pv < 0.025 || pv > 0.975;
          const tie = (Math.hypot(pu - 0.14, pv - 0.14) < 0.026 ||
                       Math.hypot(pu - 0.86, pv - 0.14) < 0.026 ||
                       Math.hypot(pu - 0.14, pv - 0.86) < 0.026 ||
                       Math.hypot(pu - 0.86, pv - 0.86) < 0.026);
          if (seam) {
            alb = 0.62;
            h = 0.20;
            rgh = 0.72;
          } else if (tie) {
            alb = 0.56;
            h = 0.18;
            rgh = 0.76;
          } else {
            alb = 0.84 + 0.16 * nLow + 0.08 * (nHi - 0.5);
            h = 0.48 + 0.24 * (nLow - 0.5) + 0.22 * (nHi - 0.5);
            rgh = 0.56 + 0.2 * (1 - nLow);
          }
        } else if (slice === 6) {
          // Plaster / stucco
          const nLow = fbmTile(u, v, 8, 3, 163);
          const nHi = fbmTile(u, v, 32, 2, 179);
          alb = 0.88 + 0.14 * (nLow - 0.5) + 0.08 * (nHi - 0.5);
          h = 0.5 + 0.22 * (nLow - 0.5) + 0.26 * (nHi - 0.5);
          rgh = 0.68 + 0.14 * (nHi - 0.5);
        } else if (slice === 7) {
          // Wood plank (horizontal planks + grain + knots)
          const planks = 6;
          const py = v * planks;
          const idx = Math.floor(py);
          const fv = py - idx;
          const seam = fv < 0.06 || fv > 0.94;
          const grain = fbmTile(u * 0.5, v * 4 + idx * 0.37, 8, 3, 193 + idx);
          const ring = 0.5 + 0.5 * Math.sin((fv * 6 + grain * 2.2) * Math.PI * 2);
          const tone = 0.82 + 0.26 * hash2(idx, 2, 211);
          const endJoint = Math.abs(((u + hash2(idx, 5, 223)) % 1) - 0.5) < 0.012;
          if (seam || endJoint) {
            alb = 0.44;
            h = 0.14;
            rgh = 0.78;
          } else {
            alb = tone * (0.84 + 0.2 * ring) * (0.9 + 0.12 * grain);
            h = 0.46 + 0.22 * ring + 0.16 * grain;
            rgh = 0.54 + 0.18 * (1 - ring);
          }
        } else if (slice === 8) {
          // Metal armor panel (beveled plates + panel lines + corner rivets)
          const cols = 2, rows = 2;
          const pu = (u * cols) % 1;
          const pv = (v * rows) % 1;
          const ix = Math.floor(u * cols);
          const iy = Math.floor(v * rows);
          const dx = Math.min(pu, 1 - pu);
          const dy = Math.min(pv, 1 - pv);
          const dEdge = Math.min(dx, dy);
          const brushed = fbmTile(u, v * 0.5, 16, 2, 251);
          const tone = 0.90 + 0.14 * hash2(ix, iy, 263);
          const dRiv = Math.min(
            Math.hypot(pu - 0.09, pv - 0.09),
            Math.hypot(pu - 0.91, pv - 0.09),
            Math.hypot(pu - 0.09, pv - 0.91),
            Math.hypot(pu - 0.91, pv - 0.91),
          );
          if (dEdge < 0.032) {
            alb = 0.50;
            h = 0.12;
            rgh = 0.72;
          } else if (dRiv < 0.042) {
            const rb = clamp01(1 - dRiv / 0.042);
            alb = 0.78 + 0.26 * rb;
            h = 0.65 + 0.34 * rb;
            rgh = 0.28;
          } else {
            const bev = clamp01((dEdge - 0.032) / 0.06);
            alb = tone * (0.9 + 0.1 * brushed) * (0.86 + 0.14 * bev);
            h = 0.42 + 0.28 * bev + 0.06 * brushed;
            rgh = 0.42 + 0.14 * (1 - brushed);
          }
        } else if (slice === 9) {
          // Corrugated metal (ISO container / sheet metal ribs)
          const ribs = 10;
          const wave = 0.5 + 0.5 * Math.sin(u * ribs * Math.PI * 2);
          const n = fbmTile(u, v, 16, 2, 277);
          const ridge = clamp01((wave - 0.18) / 0.64);
          alb = (0.72 + 0.30 * ridge) * (0.94 + 0.08 * n);
          h = 0.14 + 0.78 * ridge;
          rgh = 0.34 + 0.22 * (1 - ridge);
        } else if (slice === 10) {
          // Fabric / canvas / sandbag weave
          const weaveX = 0.5 + 0.5 * Math.sin(u * 28 * Math.PI * 2);
          const weaveY = 0.5 + 0.5 * Math.sin(v * 28 * Math.PI * 2);
          const weave = (weaveX * 0.5 + weaveY * 0.5);
          const fold = fbmTile(u, v, 6, 3, 307);
          alb = (0.82 + 0.16 * weave) * (0.88 + 0.18 * fold);
          h = 0.36 + 0.28 * weave + 0.24 * fold;
          rgh = 0.78 + 0.12 * (1 - weave);
        } else if (slice === 11) {
          // Thatch / layered straw
          const tiers = 5;
          const tv = (v * tiers) % 1;
          const strands = fbmTile(u * 6, v * 0.5, 16, 3, 331);
          const overlap = tv < 0.14 ? tv / 0.14 : 1.0;
          alb = (0.72 + 0.32 * strands) * (0.64 + 0.36 * overlap);
          h = clamp01(0.2 + 0.45 * tv + 0.32 * strands);
          rgh = 0.76 + 0.16 * (1 - strands);
        }

        const i = baseOff + (y * S + x) * 4;
        data[i] = Math.round(clamp01(alb) * 255);
        data[i + 1] = Math.round(clamp01(h) * 255);
        data[i + 2] = Math.round(clamp01(rgh) * 255);
        data[i + 3] = 255;
      }
    }
  }

  return { data, size: S, layers };
}

let cachedAtlas: { data: Uint8Array; size: number; layers: number } | null = null;

function sampleTileBilinear(
  data: Uint8Array,
  size: number,
  slice: number,
  u: number,
  v: number,
): number {
  const fu = (((u * size) % size) + size) % size;
  const fv = (((v * size) % size) + size) % size;
  const x0 = Math.floor(fu) % size;
  const y0 = Math.floor(fv) % size;
  const x1 = (x0 + 1) % size;
  const y1 = (y0 + 1) % size;
  const tx = fu - Math.floor(fu);
  const ty = fv - Math.floor(fv);
  const base = slice * size * size * 4;
  const a = data[base + (y0 * size + x0) * 4] / 255;
  const b = data[base + (y0 * size + x1) * 4] / 255;
  const c = data[base + (y1 * size + x0) * 4] / 255;
  const d = data[base + (y1 * size + x1) * 4] / 255;
  return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
}

/**
 * Pure-CPU triplanar albedo multiplier (matches WebGL2 shader) for V4 Voxelizer.
 * Returns multiplier in ~0.35..1.15 (1.0 when tex.id === 0).
 */
export function sampleV4ProceduralAlbedo(
  tex: V4ResolvedTexture,
  x: number,
  y: number,
  z: number,
  nx: number,
  ny: number,
  nz: number,
): number {
  if (tex.id <= 0 || tex.strength <= 0) return 1.0;
  if (!cachedAtlas) cachedAtlas = buildV4ProceduralAtlas();
  const { data, size } = cachedAtlas;
  const invS = 1.0 / Math.max(0.05, tex.scale);
  const ax = Math.pow(Math.abs(nx), 4);
  const ay = Math.pow(Math.abs(ny), 4);
  const az = Math.pow(Math.abs(nz), 4);
  const wSum = ax + ay + az + 1e-6;
  const rx = sampleTileBilinear(data, size, tex.id, z * invS, y * invS);
  const ry = sampleTileBilinear(data, size, tex.id, x * invS, z * invS);
  const rz = sampleTileBilinear(data, size, tex.id, x * invS, y * invS);
  const m = (rx * ax + ry * ay + rz * az) / wSum;
  return 1.0 + (m - 1.0) * tex.strength;
}
