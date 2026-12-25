/**
 * v4BvhBuilder.ts — Binned SAH / Median BVH builder untuk V4 path tracer battle2.
 *
 * Port dari public/voxelgenerator-v4-bvh.zip (bvhBuilder.ts) yang disederhanakan
 * untuk pipeline bake battle2: input = buffer vertex ter-posed (13 float/vert,
 * interleaved pos3/norm3/col3/mat4) yang sudah di world space — jadi cukup SATU
 * BVH global dengan skip-pointer stackless (TLAS+BLAS tidak relevan karena
 * geometry sudah ter-posed per frame).
 *
 * Layout node texture (2 texel RGBA32F per node):
 *   tex0 = (min.xyz, rightOrStart)  — leaf: indeks triangle pertama
 *   tex1 = (max.xyz, countOrSkip)   — leaf: >0 = jumlah tri; internal: (-1 - skipIdx)
 *
 * OPTIMASI MEMORI (Ryan 23 Des): data triangle disimpan Structure-of-Arrays
 * (Float32Array per komponen) — BUKAN array objek `BuildTri` per triangle.
 * Untuk 100 ribu tri: ~100 B/tri typed array vs ~210 B/tri objek + 100 rb
 * alokasi objek (GC storm saat bake atlas 45 aset × 8 sudut). Permutasi leaf
 * memakai Int32Array — triangle TIDAK diduplikasi saat reordering.
 */

export const BVH_TEX_WIDTH = 1024;

export type BvhSplitMethod = 'sah' | 'mid';

export interface V4BvhBuildFlags {
  /** 'sah' = binned SAH (trace terbaik), 'mid' = median split (build tercepat). */
  splitMethod: BvhSplitMethod;
  /** Maksimum triangle per leaf (1..16, default 2). */
  leafSize: number;
  /** 3 texel/tri (48B, albedo RGB di-pack 1 float) vs 4 texel/tri (64B). */
  pack3Texels: boolean;
}

/** Data triangle SoA — tiap komponen satu Float32Array sepanjang triCount. */
interface TriSoA {
  v0x: Float32Array; v0y: Float32Array; v0z: Float32Array;
  e1x: Float32Array; e1y: Float32Array; e1z: Float32Array;
  e2x: Float32Array; e2y: Float32Array; e2z: Float32Array;
  cr: Float32Array; cg: Float32Array; cb: Float32Array;
  emissive: Float32Array;
  rough: Float32Array;
  metal: Float32Array;
  alpha: Float32Array;
  minX: Float32Array; minY: Float32Array; minZ: Float32Array;
  maxX: Float32Array; maxY: Float32Array; maxZ: Float32Array;
  cx: Float32Array; cy: Float32Array; cz: Float32Array;
}

interface FlatNode {
  minX: number; minY: number; minZ: number;
  maxX: number; maxY: number; maxZ: number;
  rightOrStart: number;
  count: number; // >0 leaf, 0 internal
  skipIdx: number; // -1 = exit
}

export interface BuiltWorldBvh {
  nodeData: Float32Array;
  nodeTexH: number;
  nodeCount: number;
  triData: Float32Array;
  triTexH: number;
  triCount: number;
  pack3: boolean;
  leafCount: number;
  maxDepth: number;
  buildMs: number;
  /** Bounds triangle saja (tanpa ground plane) — untuk AABB fast-reject shader. */
  triMin: [number, number, number];
  triMax: [number, number, number];
}

function surfaceArea(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): number {
  const dx = Math.max(0, maxX - minX);
  const dy = Math.max(0, maxY - minY);
  const dz = Math.max(0, maxZ - minZ);
  return 2 * (dx * dy + dy * dz + dz * dx);
}

function packRgbFloat(r: number, g: number, b: number): number {
  const ri = Math.max(0, Math.min(255, Math.round(r * 255)));
  const gi = Math.max(0, Math.min(255, Math.round(g * 255)));
  const bi = Math.max(0, Math.min(255, Math.round(b * 255)));
  // Integer 24-bit muat presisi di mantissa float32
  return ri * 65536 + gi * 256 + bi;
}

function buildBvhCore(
  t: TriSoA,
  n: number,
  splitMethod: BvhSplitMethod,
  leafSize: number,
): {
  nodes: FlatNode[];
  order: Int32Array;
  leafCount: number;
  maxDepth: number;
  rootMin: [number, number, number];
  rootMax: [number, number, number];
} {
  const indices = new Int32Array(n);
  for (let i = 0; i < n; i++) indices[i] = i;

  const nodes: FlatNode[] = [];
  const order = new Int32Array(n);
  let orderLen = 0;
  let leafCount = 0;
  let maxDepth = 0;

  const BIN_COUNT = 12;
  const binMinX = new Float32Array(BIN_COUNT);
  const binMinY = new Float32Array(BIN_COUNT);
  const binMinZ = new Float32Array(BIN_COUNT);
  const binMaxX = new Float32Array(BIN_COUNT);
  const binMaxY = new Float32Array(BIN_COUNT);
  const binMaxZ = new Float32Array(BIN_COUNT);
  const binCnt = new Int32Array(BIN_COUNT);
  const leftArea = new Float32Array(BIN_COUNT - 1);
  const leftCnt = new Int32Array(BIN_COUNT - 1);
  const rightArea = new Float32Array(BIN_COUNT - 1);
  const rightCnt = new Int32Array(BIN_COUNT - 1);

  const buildNode = (start: number, end: number, depth: number): number => {
    if (depth > maxDepth) maxDepth = depth;
    const nodeIdx = nodes.length;
    const node: FlatNode = {
      minX: Infinity, minY: Infinity, minZ: Infinity,
      maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity,
      rightOrStart: 0, count: 0, skipIdx: -1,
    };
    nodes.push(node);

    let cMinX = Infinity, cMinY = Infinity, cMinZ = Infinity;
    let cMaxX = -Infinity, cMaxY = -Infinity, cMaxZ = -Infinity;
    for (let i = start; i < end; i++) {
      const ti = indices[i];
      if (t.minX[ti] < node.minX) node.minX = t.minX[ti];
      if (t.minY[ti] < node.minY) node.minY = t.minY[ti];
      if (t.minZ[ti] < node.minZ) node.minZ = t.minZ[ti];
      if (t.maxX[ti] > node.maxX) node.maxX = t.maxX[ti];
      if (t.maxY[ti] > node.maxY) node.maxY = t.maxY[ti];
      if (t.maxZ[ti] > node.maxZ) node.maxZ = t.maxZ[ti];
      if (t.cx[ti] < cMinX) cMinX = t.cx[ti];
      if (t.cy[ti] < cMinY) cMinY = t.cy[ti];
      if (t.cz[ti] < cMinZ) cMinZ = t.cz[ti];
      if (t.cx[ti] > cMaxX) cMaxX = t.cx[ti];
      if (t.cy[ti] > cMaxY) cMaxY = t.cy[ti];
      if (t.cz[ti] > cMaxZ) cMaxZ = t.cz[ti];
    }

    // Padding tipis agar AABB tidak zero-thickness pada quad axis-aligned
    node.minX -= 1e-4; node.minY -= 1e-4; node.minZ -= 1e-4;
    node.maxX += 1e-4; node.maxY += 1e-4; node.maxZ += 1e-4;

    const count = end - start;
    const makeLeaf = () => {
      node.rightOrStart = orderLen;
      node.count = count;
      for (let i = start; i < end; i++) order[orderLen++] = indices[i];
      leafCount++;
    };

    if (count <= leafSize || depth >= 22) {
      makeLeaf();
      return nodeIdx;
    }

    let bestAxis = -1;
    let bestSplit = 0;
    let bestCost = count; // Biaya tanpa split (Ct=1, Ci=1 dinormalisasi)
    const parentArea = Math.max(1e-8, surfaceArea(node.minX, node.minY, node.minZ, node.maxX, node.maxY, node.maxZ));

    if (splitMethod === 'sah') {
      const cMins = [cMinX, cMinY, cMinZ];
      const cMaxs = [cMaxX, cMaxY, cMaxZ];
      for (let axis = 0; axis < 3; axis++) {
        const span = cMaxs[axis] - cMins[axis];
        if (span < 1e-6) continue;
        for (let b = 0; b < BIN_COUNT; b++) {
          binMinX[b] = Infinity; binMinY[b] = Infinity; binMinZ[b] = Infinity;
          binMaxX[b] = -Infinity; binMaxY[b] = -Infinity; binMaxZ[b] = -Infinity;
          binCnt[b] = 0;
        }
        const invSpan = BIN_COUNT / span;
        for (let i = start; i < end; i++) {
          const ti = indices[i];
          const c = axis === 0 ? t.cx[ti] : axis === 1 ? t.cy[ti] : t.cz[ti];
          const b = Math.min(BIN_COUNT - 1, Math.max(0, Math.floor((c - cMins[axis]) * invSpan)));
          binCnt[b]++;
          if (t.minX[ti] < binMinX[b]) binMinX[b] = t.minX[ti];
          if (t.minY[ti] < binMinY[b]) binMinY[b] = t.minY[ti];
          if (t.minZ[ti] < binMinZ[b]) binMinZ[b] = t.minZ[ti];
          if (t.maxX[ti] > binMaxX[b]) binMaxX[b] = t.maxX[ti];
          if (t.maxY[ti] > binMaxY[b]) binMaxY[b] = t.maxY[ti];
          if (t.maxZ[ti] > binMaxZ[b]) binMaxZ[b] = t.maxZ[ti];
        }

        let lx0 = Infinity, ly0 = Infinity, lz0 = Infinity;
        let lx1 = -Infinity, ly1 = -Infinity, lz1 = -Infinity;
        let lc = 0;
        for (let b = 0; b < BIN_COUNT - 1; b++) {
          if (binCnt[b] > 0) {
            if (binMinX[b] < lx0) lx0 = binMinX[b];
            if (binMinY[b] < ly0) ly0 = binMinY[b];
            if (binMinZ[b] < lz0) lz0 = binMinZ[b];
            if (binMaxX[b] > lx1) lx1 = binMaxX[b];
            if (binMaxY[b] > ly1) ly1 = binMaxY[b];
            if (binMaxZ[b] > lz1) lz1 = binMaxZ[b];
            lc += binCnt[b];
          }
          leftCnt[b] = lc;
          leftArea[b] = lc > 0 ? surfaceArea(lx0, ly0, lz0, lx1, ly1, lz1) : 0;
        }

        let rx0 = Infinity, ry0 = Infinity, rz0 = Infinity;
        let rx1 = -Infinity, ry1 = -Infinity, rz1 = -Infinity;
        let rc = 0;
        for (let b = BIN_COUNT - 1; b >= 1; b--) {
          if (binCnt[b] > 0) {
            if (binMinX[b] < rx0) rx0 = binMinX[b];
            if (binMinY[b] < ry0) ry0 = binMinY[b];
            if (binMinZ[b] < rz0) rz0 = binMinZ[b];
            if (binMaxX[b] > rx1) rx1 = binMaxX[b];
            if (binMaxY[b] > ry1) ry1 = binMaxY[b];
            if (binMaxZ[b] > rz1) rz1 = binMaxZ[b];
            rc += binCnt[b];
          }
          rightCnt[b - 1] = rc;
          rightArea[b - 1] = rc > 0 ? surfaceArea(rx0, ry0, rz0, rx1, ry1, rz1) : 0;
        }

        for (let b = 0; b < BIN_COUNT - 1; b++) {
          if (leftCnt[b] === 0 || rightCnt[b] === 0) continue;
          // SAH standar Ct=0.5, Ci=1.0
          const cost = 0.5 + (leftArea[b] * leftCnt[b] + rightArea[b] * rightCnt[b]) / parentArea;
          if (cost < bestCost) {
            bestCost = cost;
            bestAxis = axis;
            bestSplit = cMins[axis] + ((b + 1) / BIN_COUNT) * span;
          }
        }
      }
    } else {
      const dx = cMaxX - cMinX;
      const dy = cMaxY - cMinY;
      const dz = cMaxZ - cMinZ;
      bestAxis = dx >= dy && dx >= dz ? 0 : dy >= dz ? 1 : 2;
      bestSplit = bestAxis === 0 ? (cMinX + cMaxX) * 0.5 : bestAxis === 1 ? (cMinY + cMaxY) * 0.5 : (cMinZ + cMaxZ) * 0.5;
    }

    if (bestAxis < 0) {
      makeLeaf();
      return nodeIdx;
    }

    let mid = start;
    for (let i = start; i < end; i++) {
      const ti = indices[i];
      const c = bestAxis === 0 ? t.cx[ti] : bestAxis === 1 ? t.cy[ti] : t.cz[ti];
      if (c < bestSplit) {
        const tmp = indices[mid];
        indices[mid] = indices[i];
        indices[i] = tmp;
        mid++;
      }
    }
    if (mid === start || mid === end) mid = (start + end) >> 1; // fallback median

    // Pre-order: anak kiri selalu nodeIdx + 1
    buildNode(start, mid, depth + 1);
    const rightIdx = buildNode(mid, end, depth + 1);
    node.rightOrStart = rightIdx;
    node.count = 0;
    return nodeIdx;
  };

  if (n > 0) buildNode(0, n, 0);

  // Skip-pointer (rope) untuk traversal stackless
  const fillSkips = (idx: number, nextSkip: number) => {
    const node = nodes[idx];
    node.skipIdx = nextSkip;
    if (node.count === 0) {
      fillSkips(idx + 1, node.rightOrStart);
      fillSkips(node.rightOrStart, nextSkip);
    }
  };
  if (nodes.length > 0) fillSkips(0, -1);

  return {
    nodes,
    order,
    leafCount,
    maxDepth,
    rootMin: nodes.length ? [nodes[0].minX, nodes[0].minY, nodes[0].minZ] : [0, 0, 0],
    rootMax: nodes.length ? [nodes[0].maxX, nodes[0].maxY, nodes[0].maxZ] : [0, 0, 0],
  };
}

/** SoA kosong sepanjang n — satu alokasi per komponen (nol objek per-triangle). */
function allocTriSoA(n: number): TriSoA {
  return {
    v0x: new Float32Array(n), v0y: new Float32Array(n), v0z: new Float32Array(n),
    e1x: new Float32Array(n), e1y: new Float32Array(n), e1z: new Float32Array(n),
    e2x: new Float32Array(n), e2y: new Float32Array(n), e2z: new Float32Array(n),
    cr: new Float32Array(n), cg: new Float32Array(n), cb: new Float32Array(n),
    emissive: new Float32Array(n),
    rough: new Float32Array(n),
    metal: new Float32Array(n),
    alpha: new Float32Array(n),
    minX: new Float32Array(n), minY: new Float32Array(n), minZ: new Float32Array(n),
    maxX: new Float32Array(n), maxY: new Float32Array(n), maxZ: new Float32Array(n),
    cx: new Float32Array(n), cy: new Float32Array(n), cz: new Float32Array(n),
  };
}

/**
 * Bangun BVH global world-space dari buffer vertex ter-posed (13 float/vert).
 * Ini yang dipakai bake atlas & preview battle2: geometry sudah di world space,
 * jadi satu BVH flat dengan skip-pointer adalah arsitektur yang tepat.
 */
export function buildWorldBvhFromPosed(
  posedInterleaved: Float32Array,
  vertCount: number,
  flags: V4BvhBuildFlags,
): BuiltWorldBvh {
  const t0 = performance.now();
  const triCount = Math.max(0, Math.floor(vertCount / 3));
  const t = allocTriSoA(triCount);
  let bx0 = Infinity, by0 = Infinity, bz0 = Infinity, bx1 = -Infinity, by1 = -Infinity, bz1 = -Infinity;
  for (let i = 0; i < triCount; i++) {
    const a = i * 3 * 13;
    const b = (i * 3 + 1) * 13;
    const c = (i * 3 + 2) * 13;
    const v0x = posedInterleaved[a], v0y = posedInterleaved[a + 1], v0z = posedInterleaved[a + 2];
    const v1x = posedInterleaved[b], v1y = posedInterleaved[b + 1], v1z = posedInterleaved[b + 2];
    const v2x = posedInterleaved[c], v2y = posedInterleaved[c + 1], v2z = posedInterleaved[c + 2];
    const minX = Math.min(v0x, v1x, v2x), maxX = Math.max(v0x, v1x, v2x);
    const minY = Math.min(v0y, v1y, v2y), maxY = Math.max(v0y, v1y, v2y);
    const minZ = Math.min(v0z, v1z, v2z), maxZ = Math.max(v0z, v1z, v2z);
    if (minX < bx0) bx0 = minX; if (maxX > bx1) bx1 = maxX;
    if (minY < by0) by0 = minY; if (maxY > by1) by1 = maxY;
    if (minZ < bz0) bz0 = minZ; if (maxZ > bz1) bz1 = maxZ;
    t.v0x[i] = v0x; t.v0y[i] = v0y; t.v0z[i] = v0z;
    t.e1x[i] = v1x - v0x; t.e1y[i] = v1y - v0y; t.e1z[i] = v1z - v0z;
    t.e2x[i] = v2x - v0x; t.e2y[i] = v2y - v0y; t.e2z[i] = v2z - v0z;
    t.cr[i] = (posedInterleaved[a + 6] + posedInterleaved[b + 6] + posedInterleaved[c + 6]) / 3;
    t.cg[i] = (posedInterleaved[a + 7] + posedInterleaved[b + 7] + posedInterleaved[c + 7]) / 3;
    t.cb[i] = (posedInterleaved[a + 8] + posedInterleaved[b + 8] + posedInterleaved[c + 8]) / 3;
    t.emissive[i] = posedInterleaved[a + 9];
    t.rough[i] = posedInterleaved[a + 10];
    t.metal[i] = posedInterleaved[a + 11];
    t.alpha[i] = posedInterleaved[a + 12];
    t.minX[i] = minX; t.minY[i] = minY; t.minZ[i] = minZ;
    t.maxX[i] = maxX; t.maxY[i] = maxY; t.maxZ[i] = maxZ;
    t.cx[i] = (v0x + v1x + v2x) / 3;
    t.cy[i] = (v0y + v1y + v2y) / 3;
    t.cz[i] = (v0z + v1z + v2z) / 3;
  }

  const built = buildBvhCore(t, triCount, flags.splitMethod, Math.max(1, Math.min(16, Math.round(flags.leafSize))));

  // Pack node texture
  const totalNodeTexels = Math.max(2, built.nodes.length * 2);
  const nodeTexH = Math.max(1, Math.ceil(totalNodeTexels / BVH_TEX_WIDTH));
  const nodeData = new Float32Array(BVH_TEX_WIDTH * nodeTexH * 4);
  for (let i = 0; i < built.nodes.length; i++) {
    const nd = built.nodes[i];
    const base = i * 8;
    nodeData[base] = nd.minX;
    nodeData[base + 1] = nd.minY;
    nodeData[base + 2] = nd.minZ;
    nodeData[base + 3] = nd.rightOrStart;
    nodeData[base + 4] = nd.maxX;
    nodeData[base + 5] = nd.maxY;
    nodeData[base + 6] = nd.maxZ;
    nodeData[base + 7] = nd.count > 0 ? nd.count : nd.skipIdx < 0 ? 0 : -1 - nd.skipIdx;
  }

  // Pack triangle texture (3 atau 4 texel per tri) — baca SoA lewat permutasi leaf.
  const tpt = flags.pack3Texels ? 3 : 4;
  const triTexH = Math.max(1, Math.ceil(Math.max(tpt, triCount * tpt) / BVH_TEX_WIDTH));
  const triData = new Float32Array(BVH_TEX_WIDTH * triTexH * 4);
  const order = built.order;
  for (let i = 0; i < triCount; i++) {
    const src = order[i];
    const base = i * tpt * 4;
    if (flags.pack3Texels) {
      // 3-texel compact (48B/tri = hemat 25% bandwidth): albedo di-pack 1 float.
      // Ryan 23 Des: texel2.w membawa alpha noise kanopi (rough texel tidak
      // pernah dipakai shader BVH) — negatif = kaca, >=0.995 = solid.
      triData[base] = t.v0x[src]; triData[base + 1] = t.v0y[src]; triData[base + 2] = t.v0z[src];
      triData[base + 3] = t.emissive[src];
      triData[base + 4] = t.e1x[src]; triData[base + 5] = t.e1y[src]; triData[base + 6] = t.e1z[src];
      triData[base + 7] = packRgbFloat(t.cr[src], t.cg[src], t.cb[src]);
      triData[base + 8] = t.e2x[src]; triData[base + 9] = t.e2y[src]; triData[base + 10] = t.e2z[src];
      triData[base + 11] = t.alpha[src];
    } else {
      triData[base] = t.v0x[src]; triData[base + 1] = t.v0y[src]; triData[base + 2] = t.v0z[src];
      triData[base + 3] = t.emissive[src];
      triData[base + 4] = t.e1x[src]; triData[base + 5] = t.e1y[src]; triData[base + 6] = t.e1z[src];
      triData[base + 7] = t.rough[src];
      triData[base + 8] = t.e2x[src]; triData[base + 9] = t.e2y[src]; triData[base + 10] = t.e2z[src];
      triData[base + 11] = t.metal[src];
      triData[base + 12] = t.cr[src]; triData[base + 13] = t.cg[src]; triData[base + 14] = t.cb[src];
      triData[base + 15] = t.alpha[src];
    }
  }

  return {
    nodeData,
    nodeTexH,
    nodeCount: built.nodes.length,
    triData,
    triTexH,
    triCount,
    pack3: !!flags.pack3Texels,
    leafCount: built.leafCount,
    maxDepth: built.maxDepth,
    buildMs: performance.now() - t0,
    triMin: [Number.isFinite(bx0) ? bx0 : 0, Number.isFinite(by0) ? by0 : 0, Number.isFinite(bz0) ? bz0 : 0],
    triMax: [Number.isFinite(bx1) ? bx1 : 1, Number.isFinite(by1) ? by1 : 1, Number.isFinite(bz1) ? bz1 : 1],
  };
}
