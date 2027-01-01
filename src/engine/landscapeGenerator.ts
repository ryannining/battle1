import type {
  FacingAngle,
  FortressBounds,
  FortressMapData,
  LandscapeSpline,
  PlacedStructure,
  SplinePoint,
  StructureType,
  TerrainGenOptions,
} from '../types/game';
import { DEFAULT_TERRAIN_GEN } from '../types/game';

// Catmull-Rom spline sampling for natural organic rivers, roads, and trenches (NO grid!)
export function sampleSpline(points: SplinePoint[], samplesPerSeg = 16): SplinePoint[] {
  if (points.length < 2) return points;
  const out: SplinePoint[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    for (let s = 0; s < samplesPerSeg; s++) {
      const t = s / samplesPerSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      const w =
        p1.width != null && p2.width != null
          ? p1.width + (p2.width - p1.width) * (t * t * (3 - 2 * t))
          : p1.width ?? p2.width;
      out.push(w != null ? { x, y, width: w } : { x, y });
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

/**
 * Sampling spline dengan jarak antar titik sampel kira-kira `targetSpacing`.
 * Dipakai untuk jalan yang punya banyak titik kontrol (setelah dirapatkan tiap
 * ~22 unit): tetap halus tetapi jumlah titik sampel tidak meledak (dulu 16x lipat).
 */
export function sampleSplineAdaptive(
  points: SplinePoint[],
  targetSpacing = 10,
  maxPerSeg = 16,
): SplinePoint[] {
  if (points.length < 2) return points;
  const out: SplinePoint[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const segLen = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const n = Math.max(1, Math.min(maxPerSeg, Math.ceil(segLen / targetSpacing)));
    for (let s = 0; s < n; s++) {
      const t = s / n;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      const w =
        p1.width != null && p2.width != null
          ? p1.width + (p2.width - p1.width) * (t * t * (3 - 2 * t))
          : p1.width ?? p2.width;
      out.push(w != null ? { x, y, width: w } : { x, y });
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

export function distanceAndWidthToSpline(
  px: number,
  py: number,
  sampled: SplinePoint[],
  defaultWidth: number,
): { dist: number; width: number } {
  let minD2 = Infinity;
  let bestWidth = defaultWidth;
  for (let i = 0; i < sampled.length - 1; i++) {
    const ax = sampled[i].x;
    const ay = sampled[i].y;
    const bx = sampled[i + 1].x;
    const by = sampled[i + 1].y;
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const cx = ax + dx * t;
    const cy = ay + dy * t;
    const d2 = (px - cx) * (px - cx) + (py - cy) * (py - cy);
    if (d2 < minD2) {
      minD2 = d2;
      const wa = sampled[i].width ?? defaultWidth;
      const wb = sampled[i + 1].width ?? defaultWidth;
      bestWidth = wa + (wb - wa) * t;
    }
  }
  return { dist: Math.sqrt(minD2), width: bestWidth };
}

export function sampleClosedSpline(points: SplinePoint[], samplesPerSeg = 12): SplinePoint[] {
  if (points.length < 3) return points;
  const n = points.length;
  const out: SplinePoint[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let s = 0; s < samplesPerSeg; s++) {
      const t = s / samplesPerSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      out.push({ x, y });
    }
  }
  return out;
}

export function pointInPolygon(px: number, py: number, poly: SplinePoint[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function distanceToSpline(
  px: number,
  py: number,
  sampled: SplinePoint[],
): number {
  let minD2 = Infinity;
  for (let i = 0; i < sampled.length - 1; i++) {
    const ax = sampled[i].x;
    const ay = sampled[i].y;
    const bx = sampled[i + 1].x;
    const by = sampled[i + 1].y;
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const cx = ax + dx * t;
    const cy = ay + dy * t;
    const d2 = (px - cx) * (px - cx) + (py - cy) * (py - cy);
    if (d2 < minD2) minD2 = d2;
  }
  return Math.sqrt(minD2);
}

// Smooth value noise for organic terrain heightmap
function hash2d(ix: number, iy: number): number {
  const n = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothNoise(x: number, y: number, seed = 0): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const ox = seed * 104729;
  const oy = seed * 7919;
  const a = hash2d(ix + ox, iy + oy);
  const b = hash2d(ix + 1 + ox, iy + oy);
  const c = hash2d(ix + ox, iy + 1 + oy);
  const d = hash2d(ix + 1 + ox, iy + 1 + oy);
  return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
}

/** Ambang default air dalam (unit dunia, -0,9 m) — dinaikkan dari -6 agar danau lebih luas. */
export const DEFAULT_WATER_LEVEL = -3;

/** Seed string (mis. "AB12CD" dari tombol Acak Kontur) -> integer untuk generator. */
export function terrainSeedFromString(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % 100000;
}

/** true bila titik (wx, wy) berada di air dalam (tinggi < ambang). Sampling sel terdekat, sama seperti roadMaskAt. */
export function isDeepWaterAt(landscape: ContinuousLandscape, wx: number, wy: number): boolean {
  const { heightSize, worldSize, heightmap } = landscape;
  const hx = Math.max(0, Math.min(heightSize - 1, Math.floor((wx / worldSize) * (heightSize - 1))));
  const hy = Math.max(0, Math.min(heightSize - 1, Math.floor((wy / worldSize) * (heightSize - 1))));
  return heightmap[hy * heightSize + hx] < (landscape.deepWaterLevel ?? DEFAULT_WATER_LEVEL);
}

/** Sungai prosedural: random walk dari satu tepi ke tepi seberang, menghindar kota (margin 48). */
function genProceduralRiver(seed: number, worldSize: number, width: number, towns: FortressBounds[]): { width: number; pts: SplinePoint[] } {
  const rnd = (a: number, b: number) => hash2d(a + seed * 104729, b + seed * 7919);
  const vertical = rnd(1, 7) > 0.5;
  let x = vertical ? 60 + rnd(2, 7) * (worldSize - 120) : 60;
  let y = vertical ? 60 : 60 + rnd(3, 7) * (worldSize - 120);
  let ang = vertical ? Math.PI / 2 : 0;
  const pts: SplinePoint[] = [{ x, y, width }];
  const step = 46;
  for (let i = 0; i < 40; i++) {
    let nx = x + Math.cos(ang) * step;
    let ny = y + Math.sin(ang) * step;
    let ok = false;
    for (let attempt = 0; attempt < 4 && !ok; attempt++) {
      const inTown = towns.some((tb) => nx > tb.minX - 48 && nx < tb.maxX + 48 && ny > tb.minY - 48 && ny < tb.maxY + 48);
      const out = nx < 30 || nx > worldSize - 30 || ny < 30 || ny > worldSize - 30;
      if (!inTown && !out) { ok = true; break; }
      ang += 0.7;
      nx = x + Math.cos(ang) * step;
      ny = y + Math.sin(ang) * step;
    }
    if (!ok) break;
    x = nx;
    y = ny;
    pts.push({ x, y, width });
    ang += (rnd(10 + i, 21) - 0.5) * 0.55;
    if (x < 40 || x > worldSize - 40 || y < 40 || y > worldSize - 40) break;
  }
  return { width, pts };
}

/**
 * HP pohon di lapangan — Ryan 23 Des.
 * ≈ 1/10 HP tembok istana (wall_h/wall_v = 900) supaya rumpun pohon di tepi
 * medan tempur ikut roboh oleh panah api, ledakan artileri & pertempuran melee.
 * 1 world unit = 0.30 m (WORLD_UNIT_METERS), jadi radius damage 30 unit ≈ 9 m.
 */
export const TREE_MAX_HP = 90;

export interface LandscapeTree {
  x: number;
  y: number;
  variant: number;
  flip: boolean;
  sizeTier: 0 | 1;
  tint: number;
  hp: number;
  maxHp: number;
  collapsed: boolean;
  inForestZone?: boolean;
  forestEdgeDist?: number;
}

export interface ContinuousLandscape {
  worldSize: number; // 1000 x 1000 world units
  heightSize: number; // 128 x 128 heightmap
  heightmap: Float32Array;
  terrainMasks: Uint8Array; // RGBA per height cell: R=river/water, G=road, B=trench/moat, A=paddy/grass
  sampledRivers: { width: number; pts: SplinePoint[] }[];
  sampledRoads: { width: number; pts: SplinePoint[] }[];
  sampledTrenches: { width: number; pts: SplinePoint[] }[];
  sampledMoats: { width: number; pts: SplinePoint[] }[];
  forestZones: SplinePoint[][];
  /** PLAN-AIR-DALAM: ambang air dalam efektif yang dipakai saat landscape ini dibangun. */
  deepWaterLevel: number;
  /** PLAN-AIR-DALAM: opsi generator (sudah di-resolve + di-clamp) yang membangun landscape ini. */
  terrainGen: TerrainGenOptions;
  trees: LandscapeTree[];
  scatters: {
    x: number;
    y: number;
    kind: 'grass_tuft' | 'grass_tall' | 'rock_small' | 'rock_cluster' | 'rock_boulder' | 'rock_slab' | 'rock_spire';
    tint: number;
  }[];
  townBounds: FortressBounds[];
}

interface SplineSegEntry {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  wa: number;
  wb: number;
}

/** Grid spasial segmen spline (jalan/sungai/parit/moat) supaya query jarak per sel
 *  peta & per calon pohon tidak memindai semua segmen spline (dulu belasan juta
 *  kali per build). */
class SplineSegmentGrid {
  private static CELL = 64;
  private cells = new Map<number, SplineSegEntry[]>();

  constructor(splines: { width: number; pts: SplinePoint[] }[], pad = 0) {
    const cell = SplineSegmentGrid.CELL;
    for (const sp of splines) {
      const pts = sp.pts;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const e: SplineSegEntry = {
          ax: a.x,
          ay: a.y,
          bx: b.x,
          by: b.y,
          wa: a.width ?? sp.width,
          wb: b.width ?? sp.width,
        };
        const maxW = Math.max(e.wa, e.wb) + pad;
        const x0 = Math.floor((Math.min(a.x, b.x) - maxW) / cell);
        const x1 = Math.floor((Math.max(a.x, b.x) + maxW) / cell);
        const y0 = Math.floor((Math.min(a.y, b.y) - maxW) / cell);
        const y1 = Math.floor((Math.max(a.y, b.y) + maxW) / cell);
        for (let cy = y0; cy <= y1; cy++) {
          for (let cx = x0; cx <= x1; cx++) {
            const key = (cx + 512) * 1024 + (cy + 512);
            let arr = this.cells.get(key);
            if (!arr) {
              arr = [];
              this.cells.set(key, arr);
            }
            arr.push(e);
          }
        }
      }
    }
  }

  private near(px: number, py: number): SplineSegEntry[] | undefined {
    const cell = SplineSegmentGrid.CELL;
    const cx = Math.floor(px / cell);
    const cy = Math.floor(py / cell);
    return this.cells.get((cx + 512) * 1024 + (cy + 512));
  }

  /** Kekuatan tumpang tindih di titik (0..1); 1 = tepat di tengah jalur, 0 = di luar lebar. */
  influenceAt(px: number, py: number): number {
    const list = this.near(px, py);
    if (!list) return 0;
    let best = 0;
    for (const s of list) {
      const dx = s.bx - s.ax;
      const dy = s.by - s.ay;
      const len2 = dx * dx + dy * dy;
      let t = len2 > 0 ? ((px - s.ax) * dx + (py - s.ay) * dy) / len2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = px - (s.ax + dx * t);
      const ey = py - (s.ay + dy * t);
      const d2 = ex * ex + ey * ey;
      const w = s.wa + (s.wb - s.wa) * t;
      if (d2 < w * w) {
        const f = 1 - Math.sqrt(d2) / w;
        if (f > best) best = f;
      }
    }
    return best;
  }

  /** true bila titik berada dalam jarak `extra` dari tepi jalur. */
  hitsWithin(px: number, py: number, extra: number): boolean {
    const list = this.near(px, py);
    if (!list) return false;
    for (const s of list) {
      const dx = s.bx - s.ax;
      const dy = s.by - s.ay;
      const len2 = dx * dx + dy * dy;
      let t = len2 > 0 ? ((px - s.ax) * dx + (py - s.ay) * dy) / len2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = px - (s.ax + dx * t);
      const ey = py - (s.ay + dy * t);
      const lim = s.wa + (s.wb - s.wa) * t + extra;
      if (ex * ex + ey * ey <= lim * lim) return true;
    }
    return false;
  }
}

export type LandscapeProgressFn = (fraction: number) => void;

export function buildContinuousLandscape(
  map: FortressMapData,
  onProgress?: LandscapeProgressFn,
): ContinuousLandscape {
  const report = (fraction: number) => {
    if (onProgress) onProgress(Math.max(0, Math.min(1, fraction)));
  };
  const worldSize = map.worldSize ?? 1000;
  const heightSize = map.heightSize ?? 128;
  const splines: LandscapeSpline[] = map.splines ?? deriveSplinesFromLegacyMap(map);

  // PLAN-AIR-DALAM: opsi generator (danau/laut/air dalam) — resolve + clamp.
  const gen: Required<TerrainGenOptions> = { ...DEFAULT_TERRAIN_GEN, ...(map.terrainGen ?? {}) };
  gen.seed = Math.floor(gen.seed ?? 0);
  gen.waterLevel = Math.max(-10, Math.min(-3, gen.waterLevel));
  gen.lakeCount = Math.max(0, Math.min(6, Math.round(gen.lakeCount)));
  gen.lakeRadius = Math.max(40, Math.min(200, gen.lakeRadius));
  gen.lakeDepth = Math.max(4, Math.min(20, gen.lakeDepth));
  gen.forestCount = Math.max(0, Math.min(6, Math.round(gen.forestCount)));
  gen.forestRadius = Math.max(40, Math.min(320, gen.forestRadius));
  gen.islandWidth = Math.max(40, Math.min(300, gen.islandWidth));
  gen.hillHeight = Math.max(0, Math.min(2, gen.hillHeight));
  gen.riverCount = Math.max(0, Math.min(2, Math.round(gen.riverCount)));
  gen.riverWidth = Math.max(10, Math.min(40, gen.riverWidth));
  gen.archipelago = !!gen.archipelago;
  gen.islandCount = Math.max(1, Math.min(8, Math.round(gen.islandCount)));
  gen.islandSize = Math.max(40, Math.min(300, gen.islandSize));
  gen.cliffHeight = Math.max(2, Math.min(20, gen.cliffHeight));
  // Dasar galian danau/laut harus selalu di bawah level air supaya danau benar-benar berair.
  const deepFloor = Math.min(-gen.lakeDepth, gen.waterLevel - 0.5);
  // Hash lokal ber-seed untuk semua hash2d di dalam fungsi ini (pohon/scatter/danau/sungai).
  const sh = (a: number, b: number) => hash2d(a + gen.seed * 104729, b + gen.seed * 7919);

  // Pulau metaball: bentuk organik (lekuk + semenanjung), bukan kotak.
  // - Mode Pulau (islandMode): 1 pulau alami di tengah peta (menang atas mode kepulauan).
  // - Mode Kepulauan (archipelago): beberapa pulau di grid ber-jitter, dipisah laut.
  interface IslandLobe { x: number; y: number; r: number }
  const singleIsland = !!gen.islandMode;
  const useArchipelago = !!gen.archipelago && !singleIsland;
  const islandWarpAmt = worldSize * 0.045;
  const archIslands: { x: number; y: number; r: number; lobes: IslandLobe[] }[] = [];
  if (singleIsland || useArchipelago) {
    const ihsh = (a: number, b: number) => sh(a + 911, b + 577);
    const addIsland = (i: number, cx: number, cy: number, radius: number) => {
      const lobes: IslandLobe[] = [];
      lobes.push({
        x: cx + (ihsh(i * 7 + 1, 7) - 0.5) * radius * 0.25,
        y: cy + (ihsh(i * 7 + 2, 11) - 0.5) * radius * 0.25,
        r: radius * (0.82 + ihsh(i * 7 + 3, 13) * 0.14),
      });
      const lobeCount = 5 + Math.floor(ihsh(i * 7 + 4, 17) * 3);
      const rot = ihsh(i * 7 + 5, 19) * Math.PI * 2;
      for (let k = 0; k < lobeCount; k++) {
        const ang = rot + (k / lobeCount) * Math.PI * 2 + (ihsh(i * 29 + k * 3, 23) - 0.5) * 0.9;
        const dist = radius * (0.26 + ihsh(i * 31 + k * 3, 29) * 0.26);
        const lr = radius * (0.30 + ihsh(i * 37 + k * 3, 31) * 0.26);
        lobes.push({ x: cx + Math.cos(ang) * dist, y: cy + Math.sin(ang) * dist, r: lr });
      }
      // Semenanjung asimetris supaya garis pantai tidak bulat simetris.
      const penCount = 2 + Math.floor(ihsh(i * 41 + 2, 37) * 2);
      for (let k = 0; k < penCount; k++) {
        const ang = rot + ihsh(i * 43 + k * 5, 41) * Math.PI * 2;
        const dist = radius * (0.52 + ihsh(i * 47 + k * 5, 43) * 0.24);
        const lr = radius * (0.24 + ihsh(i * 53 + k * 5, 47) * 0.16);
        lobes.push({ x: cx + Math.cos(ang) * dist, y: cy + Math.sin(ang) * dist, r: lr });
      }
      archIslands.push({ x: cx, y: cy, r: radius * 1.3, lobes });
    };
    if (singleIsland) {
      // Pulau tunggal: bentuk lebar & alami supaya muat 2 benteng perang.
      // Ukuran diatur "Ukuran Pulau" (60..300); "Lebar Laut Tepi" membatasi maksimum.
      const sizeT = (Math.max(60, Math.min(300, gen.islandSize)) - 60) / 240;
      const seaCap = worldSize * 0.5 - Math.max(gen.islandWidth, 20) - worldSize * 0.02;
      const targetR = Math.min(worldSize * (0.16 + 0.24 * sizeT), seaCap);
      const RI = Math.max(worldSize * 0.10, targetR / 0.84);
      const cx = worldSize * 0.5 + (ihsh(3, 41) - 0.5) * worldSize * 0.03;
      const cy = worldSize * 0.5 + (ihsh(5, 59) - 0.5) * worldSize * 0.03;
      const lobes: IslandLobe[] = [];
      lobes.push({
        x: cx + (ihsh(1, 7) - 0.5) * RI * 0.10,
        y: cy + (ihsh(2, 11) - 0.5) * RI * 0.10,
        r: RI * 0.80,
      });
      const ringCount = 8 + Math.floor(ihsh(4, 17) * 3);
      const rot = ihsh(5, 19) * Math.PI * 2;
      for (let k = 0; k < ringCount; k++) {
        const ang = rot + (k / ringCount) * Math.PI * 2 + (ihsh(29 + k * 3, 23) - 0.5) * 0.45;
        const dist = RI * (0.46 + ihsh(31 + k * 3, 29) * 0.14);
        const lr = RI * (0.44 + ihsh(37 + k * 3, 31) * 0.18);
        lobes.push({ x: cx + Math.cos(ang) * dist, y: cy + Math.sin(ang) * dist, r: lr });
      }
      // Semenanjung asimetris supaya garis pantai tidak bulat simetris.
      const penCount = 2 + Math.floor(ihsh(41 + 2, 37) * 2);
      for (let k = 0; k < penCount; k++) {
        const ang = rot + ihsh(43 + k * 5, 41) * Math.PI * 2;
        const dist = RI * (0.72 + ihsh(47 + k * 5, 43) * 0.14);
        const lr = RI * (0.24 + ihsh(53 + k * 5, 47) * 0.12);
        lobes.push({ x: cx + Math.cos(ang) * dist, y: cy + Math.sin(ang) * dist, r: lr });
      }
      archIslands.push({ x: cx, y: cy, r: RI * 1.2, lobes });
    } else {
      const edgeMargin = 70;
      const cols = Math.ceil(Math.sqrt(gen.islandCount));
      const rows = Math.ceil(gen.islandCount / cols);
      const cellW = (worldSize - edgeMargin * 2) / cols;
      const cellH = (worldSize - edgeMargin * 2) / rows;
      const maxR = Math.max(40, Math.min(cellW, cellH) * 0.6);
      for (let i = 0; i < gen.islandCount; i++) {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const cx = edgeMargin + (col + 0.5) * cellW + (ihsh(i * 13 + 3, 41) - 0.5) * cellW * 0.08;
        const cy = edgeMargin + (row + 0.5) * cellH + (ihsh(i * 13 + 3, 59) - 0.5) * cellH * 0.08;
        const radius = Math.max(30, Math.min(gen.islandSize, maxR)) * (0.86 + ihsh(i * 17 + 5, 83) * 0.14);
        addIsland(i, cx, cy, radius);
      }
    }
  }
  // Field metaball pulau (0 = laut, makin besar = makin ke tengah daratan).
  // Mode pulau tunggal diberi distorsi noise supaya garis pantai berlekuk alami.
  const islandFieldAt = (wx: number, wy: number): number => {
    let sx = wx;
    let sy = wy;
    if (singleIsland) {
      sx += (smoothNoise(wx * 0.007 + 11, wy * 0.007 + 3, gen.seed + 101) - 0.5) * islandWarpAmt * 2;
      sy += (smoothNoise(wx * 0.007 + 37, wy * 0.007 + 19, gen.seed + 211) - 0.5) * islandWarpAmt * 2;
    }
    let sum = 0;
    for (let ii = 0; ii < archIslands.length; ii++) {
      const lobes = archIslands[ii].lobes;
      for (let bi = 0; bi < lobes.length; bi++) {
        const lb = lobes[bi];
        const dx = sx - lb.x;
        const dy = sy - lb.y;
        const d2 = (dx * dx + dy * dy) / (lb.r * lb.r);
        if (d2 < 1) {
          const k = 1 - d2;
          sum += k * k;
        }
      }
    }
    return sum;
  };
  // Danau di mode pulau tunggal harus muat di dalam daratan (tidak bocor ke laut).
  const lakeFitsIsland = (cx: number, cy: number, radius: number): boolean => {
    if (!singleIsland) return true;
    if (islandFieldAt(cx, cy) < 0.5) return false;
    const rr = radius * 1.75;
    for (let a = 0; a < 8; a++) {
      const ang = (a / 8) * Math.PI * 2;
      if (islandFieldAt(cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr) < 0.5) return false;
    }
    return true;
  };

  // Batas kota dipakai lebih awal (penghindar danau & sungai prosedural).
  const townBounds: FortressBounds[] =
    map.townBounds
      ? map.townBounds
      : [
          {
            minX: 425,
            minY: 125,
            maxX: 890,
            maxY: 645,
            centerX: 657,
            centerY: 385,
          },
        ];

  // PLAN-AIR-DALAM: sungai prosedural (random walk menghindar kota).
  const procRivers: { width: number; pts: SplinePoint[] }[] = [];
  for (let ri = 0; ri < gen.riverCount; ri++) {
    procRivers.push(genProceduralRiver(gen.seed * 31 + ri * 17 + 5, worldSize, gen.riverWidth, townBounds));
  }

  // PLAN-AIR-DALAM: danau prosedural — blob metaball (beberapa lobe bertumpuk
  // per danau, seeded) supaya bentuknya organik/tidak bulat, menjauhi
  // kota/pad benteng & titik spawn supaya benteng & pasukan awal tetap kering.
  interface LakeLobe { x: number; y: number; r: number }
  interface LakeBlob { x: number; y: number; r: number; lobes: LakeLobe[] }
  const makeLakeBlob = (cx: number, cy: number, radius: number, li: number): LakeBlob => {
    const lobes: LakeLobe[] = [];
    const hsh = (a: number, b: number) => sh(li * 37 + a, b);
    // Inti agak bergeser dari pusat supaya tidak simetris.
    lobes.push({
      x: cx + (hsh(1, 67) - 0.5) * radius * 0.35,
      y: cy + (hsh(2, 73) - 0.5) * radius * 0.35,
      r: radius * (0.70 + hsh(3, 79) * 0.25),
    });
    const lobeCount = 5 + Math.floor(hsh(4, 83) * 3); // 5..7 lobe
    const rot = hsh(5, 89) * Math.PI * 2;
    for (let k = 0; k < lobeCount; k++) {
      const ang = rot + (k / lobeCount) * Math.PI * 2 + (hsh(10 + k * 7, 97) - 0.5) * 1.1;
      const dist = radius * (0.40 + hsh(11 + k * 7, 101) * 0.45); // 0.40..0.85 R
      const lr = radius * (0.40 + hsh(12 + k * 7, 103) * 0.35); // 0.40..0.75 R
      lobes.push({ x: cx + Math.cos(ang) * dist, y: cy + Math.sin(ang) * dist, r: lr });
    }
    // Lengan/teluk tambahan (probabilistik) supaya siluet jauh dari bulat.
    if (hsh(6, 107) > 0.35) {
      const ang = rot + hsh(7, 109) * Math.PI * 2;
      const dist = radius * (0.80 + hsh(8, 113) * 0.25);
      lobes.push({
        x: cx + Math.cos(ang) * dist,
        y: cy + Math.sin(ang) * dist,
        r: radius * (0.30 + hsh(9, 127) * 0.18),
      });
    }
    return { x: cx, y: cy, r: radius * 1.75, lobes };
  };
  const lakes: LakeBlob[] = [];
  {
    // Radius efektif dibatasi agar danau muat di peta kecil; nilai UI tetap disimpan di gen.
    const baseLakeRadius = Math.min(gen.lakeRadius, Math.max(40, worldSize * 0.13));
    // Pad benteng default hanya ada saat map tidak mendefinisikan townBounds sendiri.
    // Map dengan townBounds eksplisit (Sandbox/Skirmish) tidak boleh diblokir area ini.
    const usingDefaultTown = !map.townBounds;
    const padRect = { minX: 400, minY: 100, maxX: 910, maxY: 665 };
    const placeLakes = (radius: number): LakeBlob[] => {
      const outerR = radius * 1.75;
      const avoid: { x: number; y: number; r: number }[] = [
        ...townBounds.map((tb) => ({ x: (tb.minX + tb.maxX) / 2, y: (tb.minY + tb.maxY) / 2, r: Math.max(tb.maxX - tb.minX, tb.maxY - tb.minY) / 2 + outerR + 25 })),
        ...(usingDefaultTown
          ? [{ x: (padRect.minX + padRect.maxX) / 2, y: (padRect.minY + padRect.maxY) / 2, r: Math.max(padRect.maxX - padRect.minX, padRect.maxY - padRect.minY) / 2 + outerR + 25 }]
          : []),
        { x: map.attackerSpawn.x, y: map.attackerSpawn.y, r: outerR + 25 },
        { x: map.defenderSpawn.x, y: map.defenderSpawn.y, r: outerR + 25 },
      ];
      // Margin agar seluruh lobe (termasuk lengan) tetap di dalam batas peta —
      // kalau menembus border heightmap, kontur poligon terpotong garis lurus.
      const lakeMargin = Math.min(outerR + 8, worldSize * 0.44);
      const span = Math.max(40, worldSize - lakeMargin * 2);
      const placedLakes: LakeBlob[] = [];
      const clearAt = (cx: number, cy: number) =>
        avoid.every((a) => Math.hypot(cx - a.x, cy - a.y) > a.r) &&
        placedLakes.every((l) => Math.hypot(cx - l.x, cy - l.y) > (l.r + outerR) * 0.9) &&
        lakeFitsIsland(cx, cy, radius);
      for (let li = 0; li < gen.lakeCount; li++) {
        let placed = false;
        for (let attempt = 0; attempt < 160 && !placed; attempt++) {
          const cx = lakeMargin + sh(li * 7 + attempt * 13 + 1, 11) * span;
          const cy = lakeMargin + sh(li * 7 + attempt * 13 + 1, 29) * span;
          if (clearAt(cx, cy)) {
            placedLakes.push(makeLakeBlob(cx, cy, radius, li));
            placed = true;
          }
        }
        if (!placed) {
          // Fallback deterministik: pilih titik grid dengan jarak aman terbesar.
          let best: { cx: number; cy: number; score: number } | null = null;
          const grid = 24;
          for (let gy = 0; gy <= grid; gy++) {
            for (let gx = 0; gx <= grid; gx++) {
                              const cx = lakeMargin + (gx / grid) * span;
                const cy = lakeMargin + (gy / grid) * span;
                if (!lakeFitsIsland(cx, cy, radius)) continue;
                let score = Infinity;
              for (const a of avoid) score = Math.min(score, Math.hypot(cx - a.x, cy - a.y) - a.r);
              for (const l of placedLakes) score = Math.min(score, Math.hypot(cx - l.x, cy - l.y) - (l.r + outerR) * 0.9);
              if (!best || score > best.score) best = { cx, cy, score };
            }
          }
          if (best && best.score > 0) {
            placedLakes.push(makeLakeBlob(best.cx, best.cy, radius, li));
            placed = true;
          }
        }
      }
      return placedLakes;
    };
    let bestLakes = placeLakes(baseLakeRadius);
    if (bestLakes.length < gen.lakeCount) {
      for (const scale of [0.8, 0.65, 0.5, 0.35]) {
        const candidate = placeLakes(Math.max(24, baseLakeRadius * scale));
        if (candidate.length > bestLakes.length) bestLakes = candidate;
        if (bestLakes.length >= gen.lakeCount) break;
      }
    }
    lakes.push(...bestLakes);
  }

  const sampledRivers = [
    ...splines
      .filter((s) => s.kind === 'river')
      .map((s) => ({ width: s.width, pts: sampleSplineAdaptive(s.points, 10, 18) })),
    ...procRivers.map((r) => ({ width: r.width, pts: sampleSplineAdaptive(r.pts, 10, 18) })),
  ];
  const sampledRoads = splines
    .filter((s) => s.kind === 'road')
    .map((s) => ({ width: s.width, pts: sampleSplineAdaptive(s.points, 9, 16) }));
  const sampledTrenches = splines
    .filter((s) => s.kind === 'trench')
    .map((s) => ({ width: s.width, pts: sampleSplineAdaptive(s.points, 10, 14) }));
  const sampledMoats = splines
    .filter((s) => s.kind === 'moat')
    .map((s) => ({ width: s.width, pts: sampleSpline(s.points, 10) }));
  const TREE_PATH_CLEARANCE = 10;
  const roadGrid = new SplineSegmentGrid(sampledRoads, TREE_PATH_CLEARANCE);
  const riverGrid = new SplineSegmentGrid(sampledRivers, TREE_PATH_CLEARANCE);
  const moatGrid = new SplineSegmentGrid(sampledMoats, TREE_PATH_CLEARANCE);
  const trenchGrid = new SplineSegmentGrid(sampledTrenches, TREE_PATH_CLEARANCE);
  report(0.03);
  const splineForestZones = splines
    .filter((s) => s.kind === 'forest_zone' && s.points.length >= 3)
    .map((s) => sampleClosedSpline(s.points, 10));

  // HUTAN ACAK: zona tidak bisa dilewati berbentuk poligon acak (segi berapapun),
  // ditempatkan menjauhi kota, spawn, danau & jalur. Pohon di dalamnya diisi spiral
  // dari dalam melingkar keluar pada tahap penanaman di bawah.
  const procForestZones: SplinePoint[][] = [];
  if (gen.forestCount > 0) {
    const baseForestRadius = Math.min(gen.forestRadius, Math.max(60, worldSize * 0.22));
    const edgePad = 16;
    const clearOfPaths = (x: number, y: number, extra: number): boolean => {
      for (const rv of sampledRivers) if (distanceAndWidthToSpline(x, y, rv.pts, rv.width).dist < rv.width * 0.5 + extra) return false;
      for (const rd of sampledRoads) if (distanceAndWidthToSpline(x, y, rd.pts, rd.width).dist < rd.width * 0.5 + extra) return false;
      for (const tr of sampledTrenches) if (distanceAndWidthToSpline(x, y, tr.pts, tr.width).dist < tr.width * 0.5 + extra) return false;
      for (const mt of sampledMoats) if (distanceAndWidthToSpline(x, y, mt.pts, mt.width).dist < mt.width * 0.5 + extra) return false;
      return true;
    };
    const inLake = (x: number, y: number, extra: number): boolean =>
      lakes.some((lk) => lk.lobes.some((lb) => Math.hypot(x - lb.x, y - lb.y) < lb.r + extra));
    const clearOfLandmarks = (x: number, y: number, r: number): boolean => {
      if (x < edgePad + r * 0.35 || y < edgePad + r * 0.35 || x > worldSize - edgePad - r * 0.35 || y > worldSize - edgePad - r * 0.35) return false;
      if (singleIsland && !lakeFitsIsland(x, y, r * 0.65)) return false;
      for (const tb of townBounds) {
        const tcx = (tb.minX + tb.maxX) / 2;
        const tcy = (tb.minY + tb.maxY) / 2;
        const tr = Math.max(tb.maxX - tb.minX, tb.maxY - tb.minY) / 2;
        if (Math.hypot(x - tcx, y - tcy) < tr + r + 26) return false;
      }
      if (Math.hypot(x - map.attackerSpawn.x, y - map.attackerSpawn.y) < r + 36) return false;
      if (Math.hypot(x - map.defenderSpawn.x, y - map.defenderSpawn.y) < r + 36) return false;
      if (inLake(x, y, r * 0.25 + 16)) return false;
      return true;
    };
    const makeForestPolygon = (cx: number, cy: number, radius: number, fi: number, attempt: number): SplinePoint[] | null => {
      const rnd = (a: number, b: number) => sh(fi * 503 + attempt * 97 + a, b + 331);
      const sides = 6 + Math.floor(rnd(1, 7) * 7); // 6..12 sisi acak
      const rot = rnd(2, 11) * Math.PI * 2;
      const stretchAng = rnd(3, 19) * Math.PI * 2;
      const aspect = 1.0 + rnd(4, 23) * 0.36;
      const cosS = Math.cos(stretchAng);
      const sinS = Math.sin(stretchAng);
      const lobeFreq = 2 + Math.floor(rnd(5, 29) * 3);
      const lobePhase = rnd(6, 31) * Math.PI * 2;
      const poly: SplinePoint[] = [];
      for (let k = 0; k < sides; k++) {
        const ang = rot + (k / sides) * Math.PI * 2 + (rnd(10 + k * 3, 13) - 0.5) * (Math.PI / sides) * 0.85;
        const harmonic = 1 + 0.14 * Math.sin(ang * lobeFreq + lobePhase);
        const rr = radius * harmonic * (0.64 + rnd(11 + k * 3, 17) * 0.50);
        let lx = Math.cos(ang) * rr;
        let ly = Math.sin(ang) * rr;
        // Elongasi ringan sepanjang sumbu acak agar bentuk tidak selalu bulat
        const sx = (lx * cosS + ly * sinS) * aspect;
        const sy = -lx * sinS + ly * cosS;
        lx = sx * cosS - sy * sinS;
        ly = sx * sinS + sy * cosS;
        const vx = cx + lx;
        const vy = cy + ly;
        if (vx < edgePad || vy < edgePad || vx > worldSize - edgePad || vy > worldSize - edgePad) return null;
        if (!clearOfPaths(vx, vy, 14)) return null;
        if (inLake(vx, vy, 14)) return null;
        if (singleIsland && islandFieldAt(vx, vy) < 0.5) return null;
        poly.push({ x: vx, y: vy });
      }
      // Titik tengah, titik interior & seperempat rusuk juga harus bebas jalur/air.
      if (!clearOfPaths(cx, cy, Math.min(28, radius * 0.25))) return null;
      for (let k = 0; k < sides; k++) {
        const a = poly[k];
        const b = poly[(k + 1) % sides];
        for (const t of [0.25, 0.5, 0.75]) {
          const mx = a.x + (b.x - a.x) * t;
          const my = a.y + (b.y - a.y) * t;
          if (!clearOfPaths(mx, my, 12) || inLake(mx, my, 12)) return null;
        }
        const ix = cx + (a.x - cx) * 0.45;
        const iy = cy + (a.y - cy) * 0.45;
        if (!clearOfPaths(ix, iy, 12) || inLake(ix, iy, 12)) return null;
      }
      return poly;
    };
    const overlapsZones = (poly: SplinePoint[], zones: SplinePoint[][], cx: number, cy: number): boolean => {
      if (zones.some((z) => pointInPolygon(cx, cy, z))) return true;
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        if (zones.some((z) => pointInPolygon(a.x, a.y, z) || pointInPolygon((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, z))) return true;
      }
      for (const z of zones) {
        for (let i = 0; i < z.length; i++) {
          const a = z[i];
          const b = z[(i + 1) % z.length];
          if (pointInPolygon(a.x, a.y, poly) || pointInPolygon((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, poly)) return true;
        }
      }
      return false;
    };

    // Urutan slot ukuran teracak deterministik agar variasi ukuran tersebar merata (sedang..besar)
    const sizeSlots = Array.from({ length: gen.forestCount }, (_, idx) => idx);
    for (let i = sizeSlots.length - 1; i > 0; i--) {
      const j = Math.floor(sh(i * 197 + 13, 401) * (i + 1));
      const tmp = sizeSlots[i];
      sizeSlots[i] = sizeSlots[j];
      sizeSlots[j] = tmp;
    }

    for (let fi = 0; fi < gen.forestCount; fi++) {
      const sizeMul =
        gen.forestCount <= 1
          ? 1.05 + sh(fi * 313 + 7, 191) * 0.45
          : 0.62 + ((sizeSlots[fi] + 0.15 + sh(fi * 313 + 7, 191) * 0.7) / gen.forestCount) * 0.93;
      const targetRadius = Math.max(48, Math.min(worldSize * 0.25, baseForestRadius * sizeMul));

      let placedPoly: SplinePoint[] | null = null;
      for (const scale of [1.0, 0.86, 0.74, 0.62, 0.50, 0.38]) {
        const r = Math.max(36, targetRadius * scale);
        const centerMargin = Math.max(44, Math.min(r * 0.55, worldSize * 0.22));
        const span = Math.max(40, worldSize - centerMargin * 2);
        for (let attempt = 0; attempt < 220; attempt++) {
          const cx = centerMargin + sh(fi * 419 + attempt * 53 + 3, 61) * span;
          const cy = centerMargin + sh(fi * 419 + attempt * 53 + 3, 83) * span;
          if (!clearOfLandmarks(cx, cy, r)) continue;
          if (!clearOfPaths(cx, cy, Math.min(28, r * 0.25))) continue;
          if (splineForestZones.some((z) => pointInPolygon(cx, cy, z))) continue;
          if (procForestZones.some((z) => pointInPolygon(cx, cy, z))) continue;
          const poly = makeForestPolygon(cx, cy, r, fi, attempt);
          if (!poly) continue;
          if (overlapsZones(poly, splineForestZones, cx, cy) || overlapsZones(poly, procForestZones, cx, cy)) continue;
          placedPoly = poly;
          break;
        }
        if (placedPoly) break;
      }
      if (placedPoly) procForestZones.push(placedPoly);
    }
  }
  const forestZones: SplinePoint[][] = [...splineForestZones, ...procForestZones];

  const heightmap = new Float32Array(heightSize * heightSize);
  const terrainMasks = new Uint8Array(heightSize * heightSize * 4);

  const heightProgressStep = Math.max(1, Math.floor(heightSize / 24));
  for (let iy = 0; iy < heightSize; iy++) {
    if (iy % heightProgressStep === 0) report(0.03 + 0.47 * (iy / heightSize));
    for (let ix = 0; ix < heightSize; ix++) {
      const wx = (ix / (heightSize - 1)) * worldSize;
      const wy = (iy / (heightSize - 1)) * worldSize;
      const idx = iy * heightSize + ix;
      const hasCustomHeight = !!map.heightmap && map.heightmap.length === heightSize * heightSize;

      // Base heightmap: user sculpted or procedural rolling Chinese hills
      let h = hasCustomHeight
        ? map.heightmap![idx]
        : (smoothNoise(wx * 0.006, wy * 0.006, gen.seed) * 12 +
            smoothNoise(wx * 0.018, wy * 0.018, gen.seed) * 4) * gen.hillHeight;

      // Level fortress & outer moat terrace so walls and courtyard roads sit crisp & continuous
      if (!hasCustomHeight) {
        const inCitadelPad = wx >= 400 && wx <= 910 && wy >= 100 && wy <= 665;
        if (inCitadelPad) {
          h = h * 0.15 + 6.5;
        }
        // Subtle rocky hills on far northwest/southwest perimeter
        if (wx < 115 && wy < 220) h += 14;
      }

      let waterMask = 0;
      let roadMask = 0;
      let trenchMask = 0;
      // grassMask (kanal A) dihitung di pass terpisah SETELAH danau/sungai/hutan
      // diketahui, supaya rumput & tanah mengikuti kondisi lahan, bukan acak.

      const roadFactor = roadGrid.influenceAt(wx, wy);
      if (roadFactor > 0) {
        roadMask = Math.max(roadMask, Math.round(roadFactor * 255));
      }
      const crossingFlatten = 1 - (roadMask / 255) * 0.75;

      const riverFactor = riverGrid.influenceAt(wx, wy);
      if (riverFactor > 0) {
        waterMask = Math.max(waterMask, Math.round(riverFactor * 255));
        h -= riverFactor * 2.0 * crossingFlatten;
      }

      const moatFactor = moatGrid.influenceAt(wx, wy);
      if (moatFactor > 0) {
        waterMask = Math.max(waterMask, Math.round(moatFactor * 245));
        h -= moatFactor * 1.4 * crossingFlatten;
      }

      const trenchFactor = trenchGrid.influenceAt(wx, wy);
      if (trenchFactor > 0) {
        trenchMask = Math.max(trenchMask, Math.round(trenchFactor * 255));
        h -= trenchFactor * 1.4;
      }

      // Peta impor (heightmap tersimpan) tidak diubah lagi oleh generator.
      // Mode pulau/kepulauan + danau hanya untuk peta prosedural.
      let landS = 1;
      if (!hasCustomHeight) {
        if (singleIsland || useArchipelago) {
          // Peta pulau/kepulauan: daratan = field metaball pulau; di luar pulau laut dalam.
          const islSum = islandFieldAt(wx, wy);
          // Transisi sempit (0.38..0.46) = tepi pulau curam -> tebing di renderer Fake Voxel.
          const land = Math.max(0, Math.min(1, (islSum - 0.38) / 0.08));
          landS = land * land * (3 - 2 * land);
          if (singleIsland) {
            // Jaga pulau tidak menyentuh tepi peta: selalu ada laut di pinggir.
            const edgeDist = Math.min(wx, wy, worldSize - wx, worldSize - wy);
            const bs = Math.max(0, Math.min(1, (edgeDist - worldSize * 0.012) / (worldSize * 0.038)));
            landS *= bs * bs * (3 - 2 * bs);
          }
          const topBase = gen.waterLevel + gen.cliffHeight;
          const topVar =
            (smoothNoise(wx * 0.006, wy * 0.006, gen.seed + 17) * 3.0 +
              smoothNoise(wx * 0.018, wy * 0.018, gen.seed + 31) * 1.2) *
            gen.hillHeight *
            0.5;
          const topH = topBase + topVar;
          // Lereng dasar laut landai (field 0.07..0.38): dari tepi pantai turun bertahap
          // ke deepFloor supaya gradasi warna dasar laut terlihat.
          const shelfT = Math.max(0, Math.min(1, (islSum - 0.07) / 0.31));
          const shelfS = shelfT * shelfT * (3 - 2 * shelfT);
          const baseH = deepFloor + (Math.min(gen.waterLevel - 0.4, topH) - deepFloor) * shelfS;
          h = baseH + (topH - baseH) * landS;
        }
      }

      // PLAN-AIR-DALAM: danau prosedural — blob metaball: jumlahkan kontribusi
      // semua lobe lalu saturasi halus (1 - exp(-k*sum)) supaya pantai organik
      // tanpa sambungan tajam antar-lobe.
      // Skirmish generator sudah membuat heightmap prosedural sendiri, jadi danau
      // tetap harus digali di atasnya. Peta impor (tanpa skirmishSeed) tidak diubah.
      const carveLakes = !hasCustomHeight || Boolean(map.skirmishSeed);
      if (carveLakes) {
        let lakeSum = 0;
        for (let li = 0; li < lakes.length; li++) {
          const lobes = lakes[li].lobes;
          for (let bi = 0; bi < lobes.length; bi++) {
            const lb = lobes[bi];
            const dx = wx - lb.x;
            const dy = wy - lb.y;
            const d2 = (dx * dx + dy * dy) / (lb.r * lb.r);
            if (d2 < 1) {
              const k = 1 - d2;
              lakeSum += k * k;
            }
          }
        }
        if (lakeSum > 0 && !useArchipelago) {
          // Di pulau tunggal danau dibatasi di dalam daratan (tidak bocor ke laut).
          const f = (1 - Math.exp(-lakeSum * 2.5)) * (singleIsland ? landS : 1);
          h = h * (1 - f) + deepFloor * f;
        }
      }

      // Danau TIDAK ditulis ke mask R (supaya shader terrain tidak mengecat air);
      // poligon danau dibentuk terpisah di renderer dengan scan heightmap < waterLevel.
      // Mask R tetap hanya untuk sungai & parit dari spline.

      heightmap[idx] = h;
      terrainMasks[idx * 4 + 0] = waterMask;
      terrainMasks[idx * 4 + 1] = roadMask;
      terrainMasks[idx * 4 + 2] = trenchMask;
    }
  }

  // Warna rumput & tanah (kanal A terrainMasks) dihitung SETELAH tinggi akhir
  // (danau/sungai) dan hutan diketahui: dekat air & hutan lebih subur (rumput),
  // lereng curam & tanah tinggi lebih kering (tanah terbuka). Noise cuma variasi.
  {
    const cellW = worldSize / Math.max(1, heightSize - 1);
    const cellD = cellW * Math.SQRT2;
    const nCells = heightSize * heightSize;
    const INF_D = 1e9;
    const waterDist = new Float32Array(nCells);
    for (let i = 0; i < nCells; i++) {
      const isWater = heightmap[i] < gen.waterLevel || terrainMasks[i * 4] > 24;
      waterDist[i] = isWater ? 0 : INF_D;
    }
    // Distance transform chamfer 2-pass: jarak (unit world) ke air terdekat.
    for (let iy = 0; iy < heightSize; iy++) {
      for (let ix = 0; ix < heightSize; ix++) {
        const i = iy * heightSize + ix;
        let d = waterDist[i];
        if (ix > 0) d = Math.min(d, waterDist[i - 1] + cellW);
        if (iy > 0) {
          d = Math.min(d, waterDist[i - heightSize] + cellW);
          if (ix > 0) d = Math.min(d, waterDist[i - heightSize - 1] + cellD);
          if (ix < heightSize - 1) d = Math.min(d, waterDist[i - heightSize + 1] + cellD);
        }
        waterDist[i] = d;
      }
    }
    for (let iy = heightSize - 1; iy >= 0; iy--) {
      for (let ix = heightSize - 1; ix >= 0; ix--) {
        const i = iy * heightSize + ix;
        let d = waterDist[i];
        if (ix < heightSize - 1) d = Math.min(d, waterDist[i + 1] + cellW);
        if (iy < heightSize - 1) {
          d = Math.min(d, waterDist[i + heightSize] + cellW);
          if (ix < heightSize - 1) d = Math.min(d, waterDist[i + heightSize + 1] + cellD);
          if (ix > 0) d = Math.min(d, waterDist[i + heightSize - 1] + cellD);
        }
        waterDist[i] = d;
      }
    }
    // Bounding box zona hutan untuk query jarak cepat.
    const forestBoxes = forestZones
      .filter((poly) => poly.length >= 3)
      .map((poly) => {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const p of poly) {
          if (p.x < minX) minX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.x > maxX) maxX = p.x;
          if (p.y > maxY) maxY = p.y;
        }
        return { poly, minX, minY, maxX, maxY };
      });
    const forestFringe = 42;
    const forestProxAt = (wx: number, wy: number): number => {
      let best = 0;
      for (const fz of forestBoxes) {
        if (wx < fz.minX - forestFringe || wx > fz.maxX + forestFringe || wy < fz.minY - forestFringe || wy > fz.maxY + forestFringe) continue;
        if (pointInPolygon(wx, wy, fz.poly)) return 1;
        let minD2 = forestFringe * forestFringe;
        const poly = fz.poly;
        for (let i = 0; i < poly.length; i++) {
          const a = poly[i];
          const b = poly[(i + 1) % poly.length];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const len2 = dx * dx + dy * dy;
          const t = len2 > 1e-6 ? Math.max(0, Math.min(1, ((wx - a.x) * dx + (wy - a.y) * dy) / len2)) : 0;
          const ex = a.x + dx * t - wx;
          const ey = a.y + dy * t - wy;
          const d2 = ex * ex + ey * ey;
          if (d2 < minD2) minD2 = d2;
        }
        if (minD2 < forestFringe * forestFringe) {
          const prox = 1 - Math.sqrt(minD2) / forestFringe;
          if (prox > best) best = prox;
        }
      }
      return best;
    };
    const hAt = (ix: number, iy: number): number => {
      const cx = Math.max(0, Math.min(heightSize - 1, ix));
      const cy = Math.max(0, Math.min(heightSize - 1, iy));
      return heightmap[cy * heightSize + cx];
    };
    for (let iy = 0; iy < heightSize; iy++) {
      const wy = (iy / (heightSize - 1)) * worldSize;
      for (let ix = 0; ix < heightSize; ix++) {
        const wx = (ix / (heightSize - 1)) * worldSize;
        const idx = iy * heightSize + ix;
        const patch = smoothNoise(wx * 0.011 + 3.7, wy * 0.011 + 1.3, gen.seed + 301);
        const micro = smoothNoise(wx * 0.042 + 7.1, wy * 0.042 + 5.9, gen.seed + 409);
        let v = 0.30 + patch * 0.34 + micro * 0.12;
        // Dekat air (danau/sungai): tanah lembap -> rumput lebih subur.
        const wDist = waterDist[idx];
        const moist = 1 - Math.max(0, Math.min(1, (wDist - 6) / 52));
        v += moist * moist * 0.32;
        // Di dalam / dekat hutan: rumput lebat.
        v += forestProxAt(wx, wy) * 0.30;
        // Lereng curam: tanah terbuka.
        const dxH = (hAt(ix + 1, iy) - hAt(ix - 1, iy)) / (2 * cellW);
        const dyH = (hAt(ix, iy + 1) - hAt(ix, iy - 1)) / (2 * cellW);
        const steep = Math.max(0, Math.min(1, (Math.hypot(dxH, dyH) - 0.28) / 0.55));
        v -= steep * 0.42;
        // Tanah tinggi lebih kering.
        const dry = Math.max(0, Math.min(1, (heightmap[idx] - gen.waterLevel - 10) / 14));
        v -= dry * 0.16;
        const gm = Math.max(0, Math.min(1, v));
        terrainMasks[idx * 4 + 3] = Math.round(gm * 255);
      }
    }
  }
  report(0.5);

  const structures = map.placedStructures ?? [];

  // Lush dense forests (hutan) + riverbank sakura/willow belts + city courtyard gardens
  const trees: LandscapeTree[] = [];
  const TREE_GRID_CELL = 24;
  const treeGridCols = Math.max(1, Math.ceil(worldSize / TREE_GRID_CELL));
  const treeGridBuckets: LandscapeTree[][] = Array.from({ length: treeGridCols * treeGridCols }, () => []);
  const hasTreeWithin = (tx: number, ty: number, minDist: number): boolean => {
    const r2 = minDist * minDist;
    const cx = Math.max(0, Math.min(treeGridCols - 1, Math.floor(tx / TREE_GRID_CELL)));
    const cy = Math.max(0, Math.min(treeGridCols - 1, Math.floor(ty / TREE_GRID_CELL)));
    const cr = Math.ceil(minDist / TREE_GRID_CELL);
    const x0 = Math.max(0, cx - cr);
    const x1 = Math.min(treeGridCols - 1, cx + cr);
    const y0 = Math.max(0, cy - cr);
    const y1 = Math.min(treeGridCols - 1, cy + cr);
    for (let gy = y0; gy <= y1; gy++) {
      const row = gy * treeGridCols;
      for (let gx = x0; gx <= x1; gx++) {
        const b = treeGridBuckets[row + gx];
        for (let i = 0; i < b.length; i++) {
          const tr = b[i];
          const dx = tr.x - tx;
          const dy = tr.y - ty;
          if (dx * dx + dy * dy < r2) return true;
        }
      }
    }
    return false;
  };
  /** Semua pohon lahir dengan HP penuh (TREE_MAX_HP ≈ 1/10 HP tembok istana). */
  const pushTree = (t: {
    x: number;
    y: number;
    variant: number;
    flip: boolean;
    sizeTier: 0 | 1;
    tint: number;
    inForestZone?: boolean;
    forestEdgeDist?: number;
  }) => {
    const item: LandscapeTree = { ...t, hp: TREE_MAX_HP, maxHp: TREE_MAX_HP, collapsed: false };
    trees.push(item);
    const gx = Math.max(0, Math.min(treeGridCols - 1, Math.floor(item.x / TREE_GRID_CELL)));
    const gy = Math.max(0, Math.min(treeGridCols - 1, Math.floor(item.y / TREE_GRID_CELL)));
    treeGridBuckets[gy * treeGridCols + gx].push(item);
  };

  const distanceToPolyEdges = (px: number, py: number, poly: SplinePoint[]): number => {
    let minD2 = Infinity;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len2 = dx * dx + dy * dy;
      const t = len2 > 1e-6 ? Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / len2)) : 0;
      const ex = a.x + dx * t - px;
      const ey = a.y + dy * t - py;
      const d2 = ex * ex + ey * ey;
      if (d2 < minD2) minD2 = d2;
    }
    return Math.sqrt(minD2);
  };

  const forestZoneMeta = forestZones
    .filter((poly) => poly.length >= 3)
    .map((poly) => {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      let cx = 0, cy = 0;
      for (const p of poly) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
        cx += p.x;
        cy += p.y;
      }
      cx /= poly.length;
      cy /= poly.length;
      let maxR = 0;
      for (const p of poly) maxR = Math.max(maxR, Math.hypot(p.x - cx, p.y - cy));
      let maxEdgeDist = pointInPolygon(cx, cy, poly) ? distanceToPolyEdges(cx, cy, poly) : 0;
      for (let gy = 0; gy < 12; gy++) {
        const sy = minY + ((gy + 0.5) / 12) * (maxY - minY);
        for (let gx = 0; gx < 12; gx++) {
          const sx = minX + ((gx + 0.5) / 12) * (maxX - minX);
          if (!pointInPolygon(sx, sy, poly)) continue;
          const d = distanceToPolyEdges(sx, sy, poly);
          if (d > maxEdgeDist) maxEdgeDist = d;
        }
      }
      return { poly, minX, minY, maxX, maxY, cx, cy, maxR, maxEdgeDist: Math.max(20, maxEdgeDist) };
    });

  const findForestZoneEdgeDist = (px: number, py: number): number => {
    for (let i = 0; i < forestZoneMeta.length; i++) {
      const m = forestZoneMeta[i];
      if (px < m.minX || px > m.maxX || py < m.minY || py > m.maxY) continue;
      if (pointInPolygon(px, py, m.poly)) return distanceToPolyEdges(px, py, m.poly);
    }
    return -1;
  };

  // Peta impor (pulau JSON): flora & scatter memakai posisi yang disimpan persis.
  if (Array.isArray(map.placedTrees) || Array.isArray(map.placedScatters)) {
    for (const t of map.placedTrees ?? []) {
      const edgeDist = findForestZoneEdgeDist(t.x, t.y);
      pushTree({
        x: t.x,
        y: t.y,
        variant: t.variant,
        flip: !!t.flip,
        sizeTier: t.sizeTier === 1 ? 1 : 0,
        tint: t.tint ?? 1,
        ...(edgeDist >= 0 ? { inForestZone: true, forestEdgeDist: edgeDist } : {}),
      });
    }
    const scatters: ContinuousLandscape['scatters'] = (map.placedScatters ?? []).map((sc) => ({
      x: sc.x,
      y: sc.y,
      kind: sc.kind,
      tint: sc.tint ?? 1,
    }));
    report(1);
    return {
      worldSize,
      heightSize,
      heightmap,
      terrainMasks,
      sampledRivers,
      sampledRoads,
      sampledTrenches,
      sampledMoats,
      forestZones,
      deepWaterLevel: gen.waterLevel,
      terrainGen: gen,
      trees,
      scatters,
      townBounds,
    };
  }
  if (map.noAutoNature) {
    report(1);
    return {
      worldSize,
      heightSize,
      heightmap,
      terrainMasks,
      sampledRivers,
      sampledRoads,
      sampledTrenches,
      sampledMoats,
      forestZones,
      deepWaterLevel: gen.waterLevel,
      terrainGen: gen,
      trees,
      scatters: [],
      townBounds,
    };
  }
  const margin = 48;
  const span = Math.max(200, worldSize - margin * 2);
  const treeDensity = Math.max(0, Math.min(2, map.treeDensity ?? 1));

  // Pohon tidak boleh tumbuh di dekat jalan/sungai/parit/moat (textarea spline asli).
  const isOnPathOrWater = (tx: number, ty: number): boolean =>
    roadGrid.hitsWithin(tx, ty, TREE_PATH_CLEARANCE) ||
    riverGrid.hitsWithin(tx, ty, TREE_PATH_CLEARANCE) ||
    moatGrid.hitsWithin(tx, ty, TREE_PATH_CLEARANCE) ||
    trenchGrid.hitsWithin(tx, ty, TREE_PATH_CLEARANCE);

  const canPlaceTree = (
    tx: number,
    ty: number,
    minTreeSpacing: number,
    allowTown = false,
    allowEdge = false,
  ): boolean => {
    const edgeMargin = allowEdge ? 12 : margin;
    if (tx < edgeMargin || tx > worldSize - edgeMargin || ty < edgeMargin || ty > worldSize - edgeMargin) return false;
    const ix = Math.floor((tx / worldSize) * (heightSize - 1));
    const iy = Math.floor((ty / worldSize) * (heightSize - 1));
    const maskIdx = (iy * heightSize + ix) * 4;
    if (terrainMasks[maskIdx] > 24) return false; // water
    if (heightmap[iy * heightSize + ix] < gen.waterLevel) return false; // danau
    if (terrainMasks[maskIdx + 1] > 28) return false; // road
    if (terrainMasks[maskIdx + 2] > 28) return false; // trench
    if (isOnPathOrWater(tx, ty)) return false; // exact road/river/moat/trench clearance
    if (!allowTown) {
      const inAnyTown = townBounds.some(
        (tb) => tx > tb.minX - 28 && tx < tb.maxX + 28 && ty > tb.minY - 28 && ty < tb.maxY + 28,
      );
      if (inAnyTown) return false;
    }
    if (
      structures.some(
        (st) =>
          Math.hypot(st.x - tx, st.y - ty) <
          (st.type === 'rice_paddy' ? 48 : st.type === 'palace' ? 38 : st.type === 'gatehouse' ? 40 : 28),
      )
    ) {
      return false;
    }
    if (hasTreeWithin(tx, ty, minTreeSpacing)) return false;
    return true;
  };

  const isNearWater = (tx: number, ty: number): boolean => {
    const ix = Math.floor((tx / worldSize) * (heightSize - 1));
    const iy = Math.floor((ty / worldSize) * (heightSize - 1));
    for (let oy = -3; oy <= 3; oy++) {
      for (let ox = -3; ox <= 3; ox++) {
        const nx = Math.max(0, Math.min(heightSize - 1, ix + ox));
        const ny = Math.max(0, Math.min(heightSize - 1, iy + oy));
        const nIdx = ny * heightSize + nx;
        if (terrainMasks[nIdx * 4] > 60) return true;
        if (heightmap[nIdx] < gen.waterLevel) return true;
      }
    }
    return false;
  };

  // 1) Real dense woodland forests — several nuclei, each a thick patch of trees
  //    (tighter spacing + more trees per nucleus so hutan reads as a solid green mass)
  // Kepadatan pohon dari slider menu: skala linear jumlah pohon (0..2 = 0..200%).
  const densityScale = Math.sqrt(treeDensity);
  const forestCount = Math.round((worldSize >= 1800 ? 18 : worldSize >= 1400 ? 14 : 6) * densityScale);
  for (let g = 0; g < forestCount; g++) {
    if (forestCount > 0) report(0.5 + 0.18 * (g / forestCount));
    const gx = sh(g * 13 + 5, 71) * span + margin;
    const gy = sh(g * 13 + 5, 97) * span + margin;
    const groveVariant = g % 5 === 0 ? 1 : g % 4 === 3 ? 3 : g % 2 === 0 ? 0 : 2;
    const treesInForest = Math.round((worldSize >= 1400 ? 90 : 55) * densityScale);
    const forestRadius = worldSize >= 1400 ? 150 : 125;
    const treeSpacing = 14;
    for (let k = 0; k < treesInForest; k++) {
      const ang = sh(g * 97 + k, 19) * Math.PI * 2;
      const rad = Math.sqrt(sh(g * 97 + k, 53)) * forestRadius;
      const tx = gx + Math.cos(ang) * rad;
      const ty = gy + Math.sin(ang) * rad;
      if (findForestZoneEdgeDist(tx, ty) >= 0) continue;
      if (!canPlaceTree(tx, ty, treeSpacing)) continue;
      const nearW = isNearWater(tx, ty);
      const variant = nearW ? 1 : sh(g * 97 + k, 223) < 0.78 ? groveVariant : (groveVariant + 2) % 4;
      pushTree({
        x: tx,
        y: ty,
        variant,
        flip: sh(g * 97 + k, 131) > 0.5,
        sizeTier: sh(g * 97 + k, 157) > 0.38 ? 1 : 0,
        tint: 0.90 + sh(g * 97 + k, 181) * 0.14,
      });
    }
  }

  report(0.69);
  // 2) Riverbank willow/sakura ribbons + outer woodland scatter
  const outerAttempts = Math.round((worldSize >= 1400 ? 220 : 90) * treeDensity);
  for (let i = 0; i < outerAttempts; i++) {
    const tx = sh(i, 11) * span + margin;
    const ty = sh(i, 37) * span + margin;
    if (findForestZoneEdgeDist(tx, ty) >= 0) continue;
    if (!canPlaceTree(tx, ty, 22)) continue;
    const nearW = isNearWater(tx, ty);
    const variant = nearW ? 1 : [0, 2, 0, 2, 3][i % 5];
    pushTree({
      x: tx,
      y: ty,
      variant,
      flip: sh(i, 131) > 0.5,
      sizeTier: sh(i, 157) > 0.45 ? 1 : 0,
      tint: 0.91 + sh(i, 181) * 0.13,
    });
  }

  // 3) Lush courtyard & plaza garden trees inside each fortified city (clear of walls, avenues & buildings)
  if (treeDensity > 0) townBounds.forEach((tb, idx) => {
    const candidates: { x: number; y: number; variant: number; flip: boolean; sizeTier: 0 | 1; tint: number }[] = [
      { x: tb.minX + 24, y: tb.minY + 102, variant: 1, flip: false, sizeTier: 0, tint: 1.0 },
      { x: tb.maxX - 24, y: tb.minY + 102, variant: 2, flip: true, sizeTier: 0, tint: 0.97 },
      { x: tb.minX + 102, y: tb.minY + 24, variant: 1, flip: true, sizeTier: 0, tint: 0.99 },
      { x: tb.minX + 102, y: tb.maxY - 24, variant: 2, flip: false, sizeTier: 0, tint: 0.96 },
      { x: tb.minX + 58, y: tb.minY + 58, variant: (idx + 2) % 3, flip: idx % 2 === 0, sizeTier: 0, tint: 0.98 },
      { x: tb.maxX - 58, y: tb.maxY - 58, variant: (idx + 1) % 3, flip: idx % 2 === 1, sizeTier: 0, tint: 0.98 },
    ];
    for (const c of candidates) {
      if (treeDensity < 1 && sh(c.x + 7, c.y + 11) >= treeDensity) continue;
      if (canPlaceTree(c.x, c.y, 18, true)) pushTree(c);
    }
  });

  report(0.73);
  // Dense impassable forest groves inside forest zones (spline + poligon acak).
  // Loop spiral dari dalam melingkar keluar: semakin ke tengah semakin rapat (~1.3x rata-rata),
  // hanya memakai tipe pinus (0), canopy (2), dan spreading (4) — tanpa bloom/pohon mati.
  const FOREST_ZONE_VARIANTS = [0, 2, 4] as const;
  for (let zi = 0; zi < forestZoneMeta.length; zi++) {
    const meta = forestZoneMeta[zi];
    const { poly, minX, minY, maxX, maxY, cx, cy, maxR, maxEdgeDist } = meta;
    if (treeDensity <= 0) continue;
    const zoneKeep = Math.min(1, treeDensity);
    // Kurangi kerapatan ~15% di hutan (jarak linier x1.085 -> area per pohon ~1.18x)
    const densityMul = (treeDensity > 1 ? 1 / Math.sqrt(treeDensity) : 1) * 1.085;
    const rnd = (a: number, b: number) => sh(zi * 907 + a, b + zi * 29);
    let theta = rnd(1, 7) * Math.PI * 2;
    let r = 2.8 * densityMul;
    for (let k = 0; k < 45000 && r <= maxR + 18; k++) {
      const spiralT = Math.max(0, Math.min(1, 1 - r / Math.max(1, maxR)));
      const baseStepAtR = (10.4 - 4.6 * Math.pow(spiralT, 0.75)) * densityMul;
      const step = baseStepAtR * (0.74 + rnd(k, 31) * 0.52);
      const jx = cx + Math.cos(theta) * r + (rnd(k, 37) - 0.5) * baseStepAtR * 0.72;
      const jy = cy + Math.sin(theta) * r + (rnd(k, 41) - 0.5) * baseStepAtR * 0.72;
      if (jx >= minX && jx <= maxX && jy >= minY && jy <= maxY && pointInPolygon(jx, jy, poly)) {
        const edgeDist = distanceToPolyEdges(jx, jy, poly);
        const centerT = Math.max(0, Math.min(1, edgeDist / maxEdgeDist));
        const smoothT = Math.pow(centerT, 0.75);
        const rimKeep = centerT < 0.14 ? 0.72 + 0.28 * (centerT / 0.14) : 1.0;
        if ((zoneKeep >= 1 || rnd(k, 43) < zoneKeep) && (rimKeep >= 1 || rnd(k, 47) < rimKeep)) {
          const localMinSpacing = (8.5 - 3.7 * smoothT) * densityMul;
          if (canPlaceTree(jx, jy, localMinSpacing, false, true)) {
            const vIdx = Math.min(2, Math.floor(rnd(k, 53) * 3));
            pushTree({
              x: jx,
              y: jy,
              variant: FOREST_ZONE_VARIANTS[vIdx],
              flip: rnd(k, 59) > 0.5,
              sizeTier: rnd(k, 61) < 0.46 + 0.28 * smoothT ? 1 : 0,
              tint: (0.88 - 0.08 * smoothT) + rnd(k, 67) * 0.14,
              inForestZone: true,
              forestEdgeDist: edgeDist,
            });
          }
        }
      }
      const dTheta = step / Math.max(baseStepAtR * 0.5, r);
      theta += dTheta;
      r += baseStepAtR * (0.85 + rnd(k, 71) * 0.3) * (dTheta / (Math.PI * 2));
    }
  }

  report(0.78);
  // 4) Dense natural riverside trees framing river headwaters & mouths all the way to map borders
  for (let ri = 0; ri < sampledRivers.length; ri++) {
    const rv = sampledRivers[ri];
    if (rv.pts.length < 2) continue;
    const endPts = [rv.pts[0], rv.pts[rv.pts.length - 1]];
    for (let ei = 0; ei < endPts.length; ei++) {
      const ep = endPts[ei];
      const cx = Math.max(12, Math.min(worldSize - 12, ep.x));
      const cy = Math.max(12, Math.min(worldSize - 12, ep.y));
      const riverTreeAttempts = Math.round(56 * treeDensity);
      for (let k = 0; k < riverTreeAttempts; k++) {
        const ang = sh(ri * 101 + ei * 53 + k, 29) * Math.PI * 2;
        const rad = 16 + Math.sqrt(sh(ri * 101 + ei * 53 + k, 73)) * 118;
        const tx = cx + Math.cos(ang) * rad;
        const ty = cy + Math.sin(ang) * rad;
        if (findForestZoneEdgeDist(tx, ty) >= 0) continue;
        if (!canPlaceTree(tx, ty, 11, false, true)) continue;
        pushTree({
          x: tx,
          y: ty,
          variant: k % 4 === 0 ? 1 : k % 3 === 0 ? 2 : 0,
          flip: sh(tx, ty) > 0.5,
          sizeTier: sh(ty, tx) > 0.35 ? 1 : 0,
          tint: 0.87 + sh(tx + k, ty) * 0.15,
        });
      }
    }
  }

  // 5) Pinggir hutan (r3k 1 Jan): pohon tersebar acak di LUAR tepi zona hutan
  //    — transisi dari hutan rapat ke padang terbuka, bukan tepi yang tajam.
  //    Pohon pinggir TIDAK masuk obstacle grid (hanya zona yang dicap
  //    impassable), jadi pasukan tetap bisa lewat di antaranya. Deterministik:
  //    semua acak memakai sh() yang di-seed gen.seed — seed sama = layout sama.
  //    Ladang/kota (lubang di dalam zona) tidak ditanami: kandidat dalam 420
  //    unit dari pusat kota bertahan dilewati supaya lahan pertanian tetap
  //    terbuka (420 menutup ladang kota r=350 m; desa 250 m ikut tertutup).
  if (treeDensity > 0) {
    const FRINGE_W = 90; // lebar sabuk pinggir (world unit, ~84 m)
    const FRINGE_STEP = 20;
    const defTown = townBounds.length
      ? townBounds.reduce((best, tb) => {
          const cx = (tb.minX + tb.maxX) / 2, cy = (tb.minY + tb.maxY) / 2;
          const bx = (best.minX + best.maxX) / 2, by = (best.minY + best.maxY) / 2;
          return Math.hypot(cx - map.defenderSpawn.x, cy - map.defenderSpawn.y) <
            Math.hypot(bx - map.defenderSpawn.x, by - map.defenderSpawn.y) ? tb : best;
        })
      : null;
    const defCx = defTown ? (defTown.minX + defTown.maxX) / 2 : -1e9;
    const defCy = defTown ? (defTown.minY + defTown.maxY) / 2 : -1e9;
    for (let zi = 0; zi < forestZoneMeta.length; zi++) {
      const meta = forestZoneMeta[zi];
      const { poly, minX, minY, maxX, maxY } = meta;
      const gx0 = Math.floor((minX - FRINGE_W) / FRINGE_STEP);
      const gx1 = Math.ceil((maxX + FRINGE_W) / FRINGE_STEP);
      const gy0 = Math.floor((minY - FRINGE_W) / FRINGE_STEP);
      const gy1 = Math.ceil((maxY + FRINGE_W) / FRINGE_STEP);
      for (let gy = gy0; gy <= gy1; gy++) {
        for (let gx = gx0; gx <= gx1; gx++) {
          // Offset +400 supaya kunci sh() tidak negatif & tidak bentrok antar zona.
          const hx = gx + 400, hy = gy + 400;
          const jx = gx * FRINGE_STEP + (sh(zi * 100003 + hx, hy) - 0.5) * FRINGE_STEP * 0.9;
          const jy = gy * FRINGE_STEP + (sh(zi * 100003 + hx, hy + 5000) - 0.5) * FRINGE_STEP * 0.9;
          if (jx < 0 || jx > worldSize || jy < 0 || jy > worldSize) continue;
          if (pointInPolygon(jx, jy, poly)) continue; // di dalam zona: sudah diisi spiral
          const d = distanceToPolyEdges(jx, jy, poly);
          if (d > FRINGE_W) continue;
          if (Math.hypot(jx - defCx, jy - defCy) < 420) continue; // lubang ladang/kota
          // Kerapatan menurun dari tepi ke luar (1 -> 0).
          const keep = (1 - d / FRINGE_W) * 0.55 * Math.min(1, treeDensity);
          if (sh(zi * 100003 + hx, hy + 9000) >= keep) continue;
          if (!canPlaceTree(jx, jy, 18)) continue;
          const nearW = isNearWater(jx, jy);
          const vIdx = Math.floor(sh(zi * 100003 + hx, hy + 13000) * 3);
          pushTree({
            x: jx,
            y: jy,
            variant: nearW ? 1 : FOREST_ZONE_VARIANTS[Math.min(2, vIdx)],
            flip: sh(zi * 100003 + hx, hy + 17000) > 0.5,
            sizeTier: sh(zi * 100003 + hx, hy + 19000) > 0.45 ? 1 : 0,
            tint: 0.88 + sh(zi * 100003 + hx, hy + 23000) * 0.13,
          });
        }
      }
    }
  }

  // Natural ground scatter pass: grass tufts, tall grass, small rocks, rock clusters & boulders
  const scatters: ContinuousLandscape['scatters'] = [];
  const scatterMargin = 38;
  const scatterSpan = Math.max(200, worldSize - scatterMargin * 2);
  const scatterAttempts = worldSize >= 1400 ? 1550 : 700;
  const scatterProgressStep = Math.max(1, Math.floor(scatterAttempts / 16));
  for (let i = 0; i < scatterAttempts; i++) {
    if (i % scatterProgressStep === 0) report(0.82 + 0.17 * (i / scatterAttempts));
    const sx = sh(i + 41, 211) * scatterSpan + scatterMargin;
    const sy = sh(i + 41, 307) * scatterSpan + scatterMargin;
    if (findForestZoneEdgeDist(sx, sy) >= 0) continue;
    const ix = Math.max(0, Math.min(heightSize - 1, Math.floor((sx / worldSize) * (heightSize - 1))));
    const iy = Math.max(0, Math.min(heightSize - 1, Math.floor((sy / worldSize) * (heightSize - 1))));
    const mIdx = (iy * heightSize + ix) * 4;
    if (terrainMasks[mIdx] > 20 || terrainMasks[mIdx + 1] > 28 || terrainMasks[mIdx + 2] > 24) continue;
    if (heightmap[iy * heightSize + ix] < gen.waterLevel) continue; // danau
    const inTown = townBounds.some((tb) => sx > tb.minX - 18 && sx < tb.maxX + 18 && sy > tb.minY - 18 && sy < tb.maxY + 18);
    if (inTown) continue;
    const nearStruct = structures.some((st) => Math.hypot(st.x - sx, st.y - sy) < (st.type === 'rice_paddy' ? 42 : 28));
    if (nearStruct) continue;
    if (hasTreeWithin(sx, sy, 12)) continue;

    const elev = heightmap[iy * heightSize + ix];
    const grassness = terrainMasks[mIdx + 3] / 255;
    const roll = sh(i, 409);
    let kind: ContinuousLandscape['scatters'][number]['kind'];
    if (elev > 14 && roll < 0.52) {
      kind = roll < 0.14 ? 'rock_boulder' : roll < 0.26 ? 'rock_spire' : roll < 0.39 ? 'rock_cluster' : 'rock_small';
    } else if (grassness < 0.45) {
      // Dirt/soil patches get more small pebbles, flat slabs & dry tufts
      kind = roll < 0.36 ? 'rock_small' : roll < 0.56 ? 'rock_slab' : roll < 0.72 ? 'rock_cluster' : 'grass_tuft';
    } else if (roll < 0.12) {
      kind = 'rock_small';
    } else if (roll < 0.18) {
      kind = 'rock_slab';
    } else if (roll < 0.22) {
      kind = 'rock_cluster';
    } else if (roll < 0.25) {
      kind = 'rock_spire';
    } else if (roll < 0.72) {
      kind = 'grass_tuft';
    } else {
      kind = 'grass_tall';
    }
    scatters.push({ x: sx, y: sy, kind, tint: 0.88 + sh(i, 503) * 0.18 });
  }

  report(1);
  return {
    worldSize,
    heightSize,
    heightmap,
    terrainMasks,
    sampledRivers,
    sampledRoads,
    sampledTrenches,
    sampledMoats,
    forestZones,
    deepWaterLevel: gen.waterLevel,
    terrainGen: gen,
    trees,
    scatters,
    townBounds,
  };
}

export function deriveSplinesFromLegacyMap(map: FortressMapData): LandscapeSpline[] {
  const splines: LandscapeSpline[] = [
    // Winding western river
    {
      id: 'river_west',
      kind: 'river',
      width: 26,
      points: [
        { x: 140, y: 20 },
        { x: 185, y: 180 },
        { x: 130, y: 360 },
        { x: 195, y: 560 },
        { x: 255, y: 740 },
        { x: 420, y: 890 },
        { x: 640, y: 950 },
      ],
    },
    // Main assault & paved stone city roads
    {
      id: 'road_west',
      kind: 'road',
      width: 22,
      points: [
        { x: 40, y: 392 },
        { x: 165, y: 392 },
        { x: 310, y: 392 },
        { x: 448, y: 392 },
        { x: 672, y: 392 },
        { x: 870, y: 392 },
      ],
    },
    {
      id: 'road_south',
      kind: 'road',
      width: 20,
      points: [
        { x: 520, y: 950 },
        { x: 575, y: 800 },
        { x: 648, y: 650 },
        { x: 672, y: 400 },
        { x: 672, y: 155 },
      ],
    },
    {
      id: 'road_courtyard_w',
      kind: 'road',
      width: 18,
      points: [
        { x: 520, y: 195 },
        { x: 520, y: 392 },
        { x: 520, y: 585 },
        { x: 785, y: 585 },
      ],
    },
    // Attacker dug siege trenches
    {
      id: 'trench_main',
      kind: 'trench',
      width: 11,
      points: [
        { x: 285, y: 215 },
        { x: 295, y: 335 },
        { x: 280, y: 485 },
        { x: 315, y: 615 },
      ],
    },
    // Straight crisp isometric outer moat
    {
      id: 'moat_outer',
      kind: 'moat',
      width: 16,
      points: [
        { x: 422, y: 132 },
        { x: 894, y: 132 },
        { x: 894, y: 644 },
        { x: 422, y: 644 },
        { x: 422, y: 132 },
      ],
    },
    // Inner citadel moat matching reference screenshot
    {
      id: 'moat_inner',
      kind: 'moat',
      width: 12,
      points: [
        { x: 558, y: 242 },
        { x: 782, y: 242 },
        { x: 782, y: 498 },
        { x: 558, y: 498 },
        { x: 558, y: 242 },
      ],
    },
  ];
  void map;
  return splines;
}

export function derivePlacedStructuresFromMap(map: FortressMapData): PlacedStructure[] {
  if (map.placedStructures && map.placedStructures.length > 0) {
    // baseMaxHp = acuan rescale HP oleh multiplier tema (textConfig.structureHpMult).
    return map.placedStructures.map((s) => ({ ...s, baseMaxHp: s.baseMaxHp ?? s.maxHp }));
  }

  const out: PlacedStructure[] = [];
  let sid = 1;
  const add = (
    type: StructureType,
    x: number,
    y: number,
    angle: FacingAngle = 0,
    ownerSide: 'attacker' | 'defender' = 'defender',
  ) => {
    const maxHp =
      type === 'palace'
        ? 2400
        : type === 'gatehouse'
          ? 1500
          : type === 'watchtower'
            ? 1200
            : 950;
    out.push({
      id: `st_${sid++}`,
      type,
      x,
      y,
      angle,
      hp: maxHp,
      maxHp,
      baseMaxHp: maxHp,
      breached: false,
      ownerSide,
    });
  };

  // Outer Fortress Walls (step = 32 world units => continuous 2:1 isometric masonry!)
  // x: 448..864 (step 32), y: 160..608 (step 32)
  for (let x = 480; x <= 832; x += 32) {
    if (x === 640) {
      add('gatehouse', 656, 160, 0);
      add('gatehouse', 656, 608, 0);
      x += 32; // Gatehouse spans two wall segments
    } else {
      add('wall_h', x, 160, 0);
      add('wall_h', x, 608, 0);
    }
  }
  for (let y = 192; y <= 576; y += 32) {
    if (y === 384) {
      add('gatehouse', 448, 400, 1);
      add('gatehouse', 864, 400, 1);
      y += 32;
    } else {
      // Skip duplicate wall directly beneath west intermediate watchtowers (288, 512)
      if (y !== 288 && y !== 512) {
        add('wall_v', 448, y, 1);
      }
      add('wall_v', 864, y, 1);
    }
  }

  // Outer Corner & Mid-Wall Watchtowers
  add('watchtower', 448, 160, 0);
  add('watchtower', 864, 160, 1);
  add('watchtower', 448, 608, 0);
  add('watchtower', 864, 608, 1);
  add('watchtower', 448, 288, 1);
  add('watchtower', 448, 512, 1);

  // No auto-placed bridges (17 Des 2026, pilihan Ryan): battle maps get their
  // structures from fortress templates (which no longer include bridges either).
  // Bridges can still be placed manually in the Fortress Editor, and the
  // structure.bridge voxel asset still exists. Note: moat/river are visual
  // splines only — movement is blocked by structure colliders + forest, never
  // by water — so troops can still cross; gate road anchors fall back to
  // outside the moat (see hasManualBridge in skirmishGenerator).

  // Inner Citadel Concentric Walls (x: 576..768, y: 256..480)
  // Gatehouse at x=672 spans ~624..720, so wall_h at 608 and 736 connect flush into its wings
  add('wall_h', 608, 256, 0);
  add('gatehouse', 672, 256, 0);
  add('wall_h', 736, 256, 0);
  add('wall_h', 608, 480, 0);
  add('gatehouse', 672, 480, 0);
  add('wall_h', 736, 480, 0);

  for (let y = 288; y <= 448; y += 32) {
    if (y === 352) {
      add('gatehouse', 576, 368, 1);
      add('gatehouse', 768, 368, 1);
      y += 32;
    } else {
      add('wall_v', 576, y, 1);
      add('wall_v', 768, y, 1);
    }
  }
  add('watchtower', 576, 256, 0);
  add('watchtower', 768, 256, 1);
  add('watchtower', 576, 480, 0);
  add('watchtower', 768, 480, 1);

  // Inner Imperial Palace & Citadel Compounds
  add('palace', 676, 362, 0);
  add('barracks', 620, 315, 1);
  add('granary', 725, 315, 0);
  add('forge', 620, 425, 1);
  add('market', 725, 425, 0);

  // Outer Ward City Compounds (matching courtyard architecture in screenshot)
  add('barracks', 502, 215, 0);
  add('house', 502, 290, 1);
  add('granary', 502, 485, 0);
  add('forge', 502, 555, 1);
  add('market', 812, 215, 1);
  add('house', 812, 295, 0);
  add('barracks', 812, 485, 1);
  add('granary', 812, 555, 0);
  add('house', 595, 555, 0);
  add('house', 725, 555, 1);

  // Attacker Siege Camps & Palisades
  add('camp', 100, 275, 0, 'attacker');
  add('camp', 100, 525, 0, 'attacker');
  add('palisade', 250, 255, 1, 'attacker');
  add('palisade', 250, 535, 1, 'attacker');

  return out;
}
