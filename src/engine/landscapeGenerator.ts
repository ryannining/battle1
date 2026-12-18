import type {
  FacingAngle,
  FortressBounds,
  FortressMapData,
  LandscapeSpline,
  PlacedStructure,
  SplinePoint,
  StructureType,
} from '../types/game';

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

function smoothNoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash2d(ix, iy);
  const b = hash2d(ix + 1, iy);
  const c = hash2d(ix, iy + 1);
  const d = hash2d(ix + 1, iy + 1);
  return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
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
  trees: { x: number; y: number; variant: number; flip: boolean; sizeTier: 0 | 1; tint: number }[];
  scatters: {
    x: number;
    y: number;
    kind: 'grass_tuft' | 'grass_tall' | 'rock_small' | 'rock_cluster' | 'rock_boulder';
    tint: number;
  }[];
  townBounds: FortressBounds[];
}

export function buildContinuousLandscape(map: FortressMapData): ContinuousLandscape {
  const worldSize = map.worldSize ?? 1000;
  const heightSize = map.heightSize ?? 128;
  const splines: LandscapeSpline[] = map.splines ?? deriveSplinesFromLegacyMap(map);

  const sampledRivers = splines
    .filter((s) => s.kind === 'river')
    .map((s) => ({ width: s.width, pts: sampleSpline(s.points, 18) }));
  const sampledRoads = splines
    .filter((s) => s.kind === 'road')
    .map((s) => ({ width: s.width, pts: sampleSpline(s.points, 16) }));
  const sampledTrenches = splines
    .filter((s) => s.kind === 'trench')
    .map((s) => ({ width: s.width, pts: sampleSpline(s.points, 14) }));
  const sampledMoats = splines
    .filter((s) => s.kind === 'moat')
    .map((s) => ({ width: s.width, pts: sampleSpline(s.points, 10) }));
  const forestZones = splines
    .filter((s) => s.kind === 'forest_zone' && s.points.length >= 3)
    .map((s) => sampleClosedSpline(s.points, 10));

  const heightmap = new Float32Array(heightSize * heightSize);
  const terrainMasks = new Uint8Array(heightSize * heightSize * 4);

  for (let iy = 0; iy < heightSize; iy++) {
    for (let ix = 0; ix < heightSize; ix++) {
      const wx = (ix / (heightSize - 1)) * worldSize;
      const wy = (iy / (heightSize - 1)) * worldSize;
      const idx = iy * heightSize + ix;

      // Base heightmap: user sculpted or procedural rolling Chinese hills
      let h = map.heightmap?.[idx] ?? (
        smoothNoise(wx * 0.006, wy * 0.006) * 12 +
        smoothNoise(wx * 0.018, wy * 0.018) * 4
      );

      // Level fortress & outer moat terrace so walls and courtyard roads sit crisp & continuous
      if (!map.heightmap) {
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
      let grassMask = Math.max(0, Math.min(255, Math.round(smoothNoise(wx * 0.025 + 9, wy * 0.025) * 255)));
      if (forestZones.length > 0 && forestZones.some((fz) => pointInPolygon(wx, wy, fz))) {
        grassMask = 255;
      }

      for (const rd of sampledRoads) {
        const d = distanceToSpline(wx, wy, rd.pts);
        if (d < rd.width) {
          roadMask = Math.max(roadMask, Math.round((1 - d / rd.width) * 255));
        }
      }
      const crossingFlatten = 1 - (roadMask / 255) * 0.75;

      for (const r of sampledRivers) {
        const { dist: d, width: w } = distanceAndWidthToSpline(wx, wy, r.pts, r.width);
        if (d < w) {
          const factor = 1 - d / w;
          waterMask = Math.max(waterMask, Math.round(factor * 255));
          h -= factor * 2.0 * crossingFlatten;
        }
      }

      for (const m of sampledMoats) {
        const d = distanceToSpline(wx, wy, m.pts);
        if (d < m.width) {
          const factor = 1 - d / m.width;
          waterMask = Math.max(waterMask, Math.round(factor * 245));
          h -= factor * 1.4 * crossingFlatten;
        }
      }

      for (const tr of sampledTrenches) {
        const d = distanceToSpline(wx, wy, tr.pts);
        if (d < tr.width) {
          const factor = 1 - d / tr.width;
          trenchMask = Math.max(trenchMask, Math.round(factor * 255));
          h -= factor * 1.4;
        }
      }

      heightmap[idx] = h;
      terrainMasks[idx * 4 + 0] = waterMask;
      terrainMasks[idx * 4 + 1] = roadMask;
      terrainMasks[idx * 4 + 2] = trenchMask;
      terrainMasks[idx * 4 + 3] = grassMask;
    }
  }

  const townBounds: FortressBounds[] =
    map.townBounds && map.townBounds.length > 0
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

  const structures = map.placedStructures ?? [];

  // Lush dense forests (hutan) + riverbank sakura/willow belts + city courtyard gardens
  const trees: { x: number; y: number; variant: number; flip: boolean; sizeTier: 0 | 1; tint: number }[] = [];
  if (map.noAutoNature) {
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
      trees,
      scatters: [],
      townBounds,
    };
  }
  const margin = 48;
  const span = Math.max(200, worldSize - margin * 2);

  const canPlaceTree = (tx: number, ty: number, minTreeSpacing: number, allowTown = false): boolean => {
    if (tx < margin || tx > worldSize - margin || ty < margin || ty > worldSize - margin) return false;
    const ix = Math.floor((tx / worldSize) * (heightSize - 1));
    const iy = Math.floor((ty / worldSize) * (heightSize - 1));
    const maskIdx = (iy * heightSize + ix) * 4;
    if (terrainMasks[maskIdx] > 24) return false; // water
    if (terrainMasks[maskIdx + 1] > 28) return false; // road
    if (terrainMasks[maskIdx + 2] > 28) return false; // trench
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
    if (trees.some((tr) => Math.hypot(tr.x - tx, tr.y - ty) < minTreeSpacing)) return false;
    return true;
  };

  const isNearWater = (tx: number, ty: number): boolean => {
    const ix = Math.floor((tx / worldSize) * (heightSize - 1));
    const iy = Math.floor((ty / worldSize) * (heightSize - 1));
    for (let oy = -3; oy <= 3; oy++) {
      for (let ox = -3; ox <= 3; ox++) {
        const nx = Math.max(0, Math.min(heightSize - 1, ix + ox));
        const ny = Math.max(0, Math.min(heightSize - 1, iy + oy));
        if (terrainMasks[(ny * heightSize + nx) * 4] > 60) return true;
      }
    }
    return false;
  };

  // 1) Real dense woodland forests — several nuclei, each a thick patch of trees
  //    (tighter spacing + more trees per nucleus so hutan reads as a solid green mass)
  const forestCount = worldSize >= 1800 ? 18 : worldSize >= 1400 ? 14 : 6;
  for (let g = 0; g < forestCount; g++) {
    const gx = hash2d(g * 13 + 5, 71) * span + margin;
    const gy = hash2d(g * 13 + 5, 97) * span + margin;
    const groveVariant = g % 5 === 0 ? 1 : g % 4 === 3 ? 3 : g % 2 === 0 ? 0 : 2;
    const treesInForest = worldSize >= 1400 ? 90 : 55;
    const forestRadius = worldSize >= 1400 ? 150 : 125;
    const treeSpacing = 14;
    for (let k = 0; k < treesInForest; k++) {
      const ang = hash2d(g * 97 + k, 19) * Math.PI * 2;
      const rad = Math.sqrt(hash2d(g * 97 + k, 53)) * forestRadius;
      const tx = gx + Math.cos(ang) * rad;
      const ty = gy + Math.sin(ang) * rad;
      if (!canPlaceTree(tx, ty, treeSpacing)) continue;
      const nearW = isNearWater(tx, ty);
      const variant = nearW ? 1 : hash2d(g * 97 + k, 223) < 0.78 ? groveVariant : (groveVariant + 2) % 4;
      trees.push({
        x: tx,
        y: ty,
        variant,
        flip: hash2d(g * 97 + k, 131) > 0.5,
        sizeTier: hash2d(g * 97 + k, 157) > 0.38 ? 1 : 0,
        tint: 0.90 + hash2d(g * 97 + k, 181) * 0.14,
      });
    }
  }

  // 2) Riverbank willow/sakura ribbons + outer woodland scatter
  const outerAttempts = worldSize >= 1400 ? 220 : 90;
  for (let i = 0; i < outerAttempts; i++) {
    const tx = hash2d(i, 11) * span + margin;
    const ty = hash2d(i, 37) * span + margin;
    if (!canPlaceTree(tx, ty, 22)) continue;
    const nearW = isNearWater(tx, ty);
    const variant = nearW ? 1 : [0, 2, 0, 2, 3][i % 5];
    trees.push({
      x: tx,
      y: ty,
      variant,
      flip: hash2d(i, 131) > 0.5,
      sizeTier: hash2d(i, 157) > 0.45 ? 1 : 0,
      tint: 0.91 + hash2d(i, 181) * 0.13,
    });
  }

  // 3) Lush courtyard & plaza garden trees inside each fortified city (clear of walls, avenues & buildings)
  townBounds.forEach((tb, idx) => {
    const candidates: { x: number; y: number; variant: number; flip: boolean; sizeTier: 0 | 1; tint: number }[] = [
      { x: tb.minX + 24, y: tb.minY + 102, variant: 1, flip: false, sizeTier: 0, tint: 1.0 },
      { x: tb.maxX - 24, y: tb.minY + 102, variant: 2, flip: true, sizeTier: 0, tint: 0.97 },
      { x: tb.minX + 102, y: tb.minY + 24, variant: 1, flip: true, sizeTier: 0, tint: 0.99 },
      { x: tb.minX + 102, y: tb.maxY - 24, variant: 2, flip: false, sizeTier: 0, tint: 0.96 },
      { x: tb.minX + 58, y: tb.minY + 58, variant: (idx + 2) % 3, flip: idx % 2 === 0, sizeTier: 0, tint: 0.98 },
      { x: tb.maxX - 58, y: tb.maxY - 58, variant: (idx + 1) % 3, flip: idx % 2 === 1, sizeTier: 0, tint: 0.98 },
    ];
    for (const c of candidates) {
      if (canPlaceTree(c.x, c.y, 18, true)) trees.push(c);
    }
  });

  // Dense impassable forest groves inside closed forest_zone splines
  for (let zi = 0; zi < forestZones.length; zi++) {
    const poly = forestZones[zi];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of poly) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    const step = 15;
    for (let fy = Math.max(8, minY); fy <= Math.min(worldSize - 8, maxY); fy += step) {
      for (let fx = Math.max(8, minX); fx <= Math.min(worldSize - 8, maxX); fx += step) {
        const jx = fx + (hash2d(fx, fy + 17) - 0.5) * 11;
        const jy = fy + (hash2d(fx + 31, fy) - 0.5) * 11;
        if (!pointInPolygon(jx, jy, poly)) continue;
        const ix = Math.max(0, Math.min(heightSize - 1, Math.floor((jx / worldSize) * (heightSize - 1))));
        const iy = Math.max(0, Math.min(heightSize - 1, Math.floor((jy / worldSize) * (heightSize - 1))));
        const mIdx = (iy * heightSize + ix) * 4;
        if (terrainMasks[mIdx] > 24 || terrainMasks[mIdx + 1] > 28) continue;
        if (trees.some((tr) => Math.hypot(tr.x - jx, tr.y - jy) < 10)) continue;
        const roll = hash2d(jx + zi * 7, jy);
        trees.push({
          x: jx,
          y: jy,
          variant: roll < 0.25 ? 0 : roll < 0.5 ? 2 : roll < 0.66 ? 4 : roll < 0.82 ? 5 : roll < 0.93 ? 1 : 3,
          flip: hash2d(jy, jx) > 0.5,
          sizeTier: hash2d(jx * 2, jy * 2) > 0.4 ? 1 : 0,
          tint: 0.86 + hash2d(jx, jy) * 0.16,
        });
      }
    }
  }

  // 4) Dense natural riverside trees framing river headwaters & mouths all the way to map borders
  for (let ri = 0; ri < sampledRivers.length; ri++) {
    const rv = sampledRivers[ri];
    if (rv.pts.length < 2) continue;
    const endPts = [rv.pts[0], rv.pts[rv.pts.length - 1]];
    for (let ei = 0; ei < endPts.length; ei++) {
      const ep = endPts[ei];
      const cx = Math.max(12, Math.min(worldSize - 12, ep.x));
      const cy = Math.max(12, Math.min(worldSize - 12, ep.y));
      for (let k = 0; k < 56; k++) {
        const ang = hash2d(ri * 101 + ei * 53 + k, 29) * Math.PI * 2;
        const rad = 16 + Math.sqrt(hash2d(ri * 101 + ei * 53 + k, 73)) * 118;
        const tx = cx + Math.cos(ang) * rad;
        const ty = cy + Math.sin(ang) * rad;
        if (tx < 8 || tx > worldSize - 8 || ty < 8 || ty > worldSize - 8) continue;
        const ix = Math.max(0, Math.min(heightSize - 1, Math.floor((tx / worldSize) * (heightSize - 1))));
        const iy = Math.max(0, Math.min(heightSize - 1, Math.floor((ty / worldSize) * (heightSize - 1))));
        const mIdx = (iy * heightSize + ix) * 4;
        if (terrainMasks[mIdx] > 24 || terrainMasks[mIdx + 1] > 28) continue;
        if (townBounds.some((tb) => tx > tb.minX - 28 && tx < tb.maxX + 28 && ty > tb.minY - 28 && ty < tb.maxY + 28)) {
          continue;
        }
        if (trees.some((tr) => Math.hypot(tr.x - tx, tr.y - ty) < 11)) continue;
        trees.push({
          x: tx,
          y: ty,
          variant: k % 4 === 0 ? 1 : k % 3 === 0 ? 2 : 0,
          flip: hash2d(tx, ty) > 0.5,
          sizeTier: hash2d(ty, tx) > 0.35 ? 1 : 0,
          tint: 0.87 + hash2d(tx + k, ty) * 0.15,
        });
      }
    }
  }

  // Natural ground scatter pass: grass tufts, tall grass, small rocks, rock clusters & boulders
  const scatters: ContinuousLandscape['scatters'] = [];
  const scatterMargin = 38;
  const scatterSpan = Math.max(200, worldSize - scatterMargin * 2);
  const scatterAttempts = worldSize >= 1400 ? 1550 : 700;
  for (let i = 0; i < scatterAttempts; i++) {
    const sx = hash2d(i + 41, 211) * scatterSpan + scatterMargin;
    const sy = hash2d(i + 41, 307) * scatterSpan + scatterMargin;
    const ix = Math.max(0, Math.min(heightSize - 1, Math.floor((sx / worldSize) * (heightSize - 1))));
    const iy = Math.max(0, Math.min(heightSize - 1, Math.floor((sy / worldSize) * (heightSize - 1))));
    const mIdx = (iy * heightSize + ix) * 4;
    if (terrainMasks[mIdx] > 20 || terrainMasks[mIdx + 1] > 28 || terrainMasks[mIdx + 2] > 24) continue;
    const inTown = townBounds.some((tb) => sx > tb.minX - 18 && sx < tb.maxX + 18 && sy > tb.minY - 18 && sy < tb.maxY + 18);
    if (inTown) continue;
    const nearStruct = structures.some((st) => Math.hypot(st.x - sx, st.y - sy) < (st.type === 'rice_paddy' ? 42 : 28));
    if (nearStruct) continue;
    const nearTree = trees.some((tr) => Math.hypot(tr.x - sx, tr.y - sy) < 12);
    if (nearTree) continue;

    const elev = heightmap[iy * heightSize + ix];
    const grassness = terrainMasks[mIdx + 3] / 255;
    const roll = hash2d(i, 409);
    let kind: ContinuousLandscape['scatters'][number]['kind'];
    if (elev > 14 && roll < 0.52) {
      kind = roll < 0.18 ? 'rock_boulder' : roll < 0.34 ? 'rock_cluster' : 'rock_small';
    } else if (grassness < 0.45) {
      // Dirt/soil patches get more small pebbles & dry tufts
      kind = roll < 0.56 ? 'rock_small' : roll < 0.72 ? 'rock_cluster' : 'grass_tuft';
    } else if (roll < 0.16) {
      kind = 'rock_small';
    } else if (roll < 0.22) {
      kind = 'rock_cluster';
    } else if (roll < 0.72) {
      kind = 'grass_tuft';
    } else {
      kind = 'grass_tall';
    }
    scatters.push({ x: sx, y: sy, kind, tint: 0.88 + hash2d(i, 503) * 0.18 });
  }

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
    return map.placedStructures.map((s) => ({ ...s }));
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
