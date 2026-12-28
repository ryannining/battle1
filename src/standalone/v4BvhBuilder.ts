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

function ensureSoA(n: number): TriSoA {
  if (!_soaScratch || _soaCap < n) {
    const cap = Math.max(n, Math.max(1024, _soaCap * 2));
    _soaCap = cap;
    _soaScratch = {
      v0x: new Float32Array(cap), v0y: new Float32Array(cap), v0z: new Float32Array(cap),
      e1x: new Float32Array(cap), e1y: new Float32Array(cap), e1z: new Float32Array(cap),
      e2x: new Float32Array(cap), e2y: new Float32Array(cap), e2z: new Float32Array(cap),
      cr: new Float32Array(cap), cg: new Float32Array(cap), cb: new Float32Array(cap),
      emissive: new Float32Array(cap),
      rough: new Float32Array(cap),
      metal: new Float32Array(cap),
      alpha: new Float32Array(cap),
      minX: new Float32Array(cap), minY: new Float32Array(cap), minZ: new Float32Array(cap),
      maxX: new Float32Array(cap), maxY: new Float32Array(cap), maxZ: new Float32Array(cap),
      cx: new Float32Array(cap), cy: new Float32Array(cap), cz: new Float32Array(cap),
    };
    _idxScratch = new Int32Array(cap);
  }
  return _soaScratch;
}

// Reusable grow-only scratch buffers (zero per-frame allocations & zero FlatNode objects).
let _soaScratch: TriSoA | null = null;
let _soaCap = 0;
let _idxScratch = new Int32Array(0);
let _nodeCap = 0;
let _nMinX = new Float32Array(0);
let _nMinY = new Float32Array(0);
let _nMinZ = new Float32Array(0);
let _nMaxX = new Float32Array(0);
let _nMaxY = new Float32Array(0);
let _nMaxZ = new Float32Array(0);
let _nRightOrStart = new Int32Array(0);
let _nCount = new Int32Array(0);
let _nSkipIdx = new Int32Array(0);

function ensureNodeCap(needed: number): void {
  if (_nodeCap >= needed) return;
  const cap = Math.max(needed, Math.max(2048, _nodeCap * 2));
  const growF = (old: Float32Array) => { const a = new Float32Array(cap); a.set(old); return a; };
  const growI = (old: Int32Array) => { const a = new Int32Array(cap); a.set(old); return a; };
  _nMinX = growF(_nMinX); _nMinY = growF(_nMinY); _nMinZ = growF(_nMinZ);
  _nMaxX = growF(_nMaxX); _nMaxY = growF(_nMaxY); _nMaxZ = growF(_nMaxZ);
  _nRightOrStart = growI(_nRightOrStart);
  _nCount = growI(_nCount);
  _nSkipIdx = growI(_nSkipIdx);
  _nodeCap = cap;
}

const BIN_COUNT = 12;
const _binMinX = new Float32Array(BIN_COUNT);
const _binMinY = new Float32Array(BIN_COUNT);
const _binMinZ = new Float32Array(BIN_COUNT);
const _binMaxX = new Float32Array(BIN_COUNT);
const _binMaxY = new Float32Array(BIN_COUNT);
const _binMaxZ = new Float32Array(BIN_COUNT);
const _binCnt = new Int32Array(BIN_COUNT);
const _leftArea = new Float32Array(BIN_COUNT - 1);
const _leftCnt = new Int32Array(BIN_COUNT - 1);
const _rightArea = new Float32Array(BIN_COUNT - 1);
const _rightCnt = new Int32Array(BIN_COUNT - 1);

function buildBvhCore(
  t: TriSoA,
  n: number,
  splitMethod: BvhSplitMethod,
  leafSize: number,
): {
  nodeCount: number;
  order: Int32Array;
  leafCount: number;
  maxDepth: number;
  rootMin: [number, number, number];
  rootMax: [number, number, number];
} {
  const indices = _idxScratch;
  for (let i = 0; i < n; i++) indices[i] = i;

  ensureNodeCap(Math.max(16, n * 2));
  let nodeLen = 0;
  const order = new Int32Array(n);
  let orderLen = 0;
  let leafCount = 0;
  let maxDepth = 0;

  const tMinX = t.minX, tMinY = t.minY, tMinZ = t.minZ;
  const tMaxX = t.maxX, tMaxY = t.maxY, tMaxZ = t.maxZ;
  const tCx = t.cx, tCy = t.cy, tCz = t.cz;

  const buildNode = (start: number, end: number, depth: number): number => {
    if (depth > maxDepth) maxDepth = depth;
    const nodeIdx = nodeLen++;
    if (nodeLen > _nodeCap) ensureNodeCap(nodeLen);

    let mnX = Infinity, mnY = Infinity, mnZ = Infinity;
    let mxX = -Infinity, mxY = -Infinity, mxZ = -Infinity;
    let cMinX = Infinity, cMinY = Infinity, cMinZ = Infinity;
    let cMaxX = -Infinity, cMaxY = -Infinity, cMaxZ = -Infinity;
    for (let i = start; i < end; i++) {
      const ti = indices[i];
      const x0 = tMinX[ti], y0 = tMinY[ti], z0 = tMinZ[ti];
      const x1 = tMaxX[ti], y1 = tMaxY[ti], z1 = tMaxZ[ti];
      if (x0 < mnX) mnX = x0; if (y0 < mnY) mnY = y0; if (z0 < mnZ) mnZ = z0;
      if (x1 > mxX) mxX = x1; if (y1 > mxY) mxY = y1; if (z1 > mxZ) mxZ = z1;
      const cx = tCx[ti], cy = tCy[ti], cz = tCz[ti];
      if (cx < cMinX) cMinX = cx; if (cy < cMinY) cMinY = cy; if (cz < cMinZ) cMinZ = cz;
      if (cx > cMaxX) cMaxX = cx; if (cy > cMaxY) cMaxY = cy; if (cz > cMaxZ) cMaxZ = cz;
    }

    // Padding tipis agar AABB tidak zero-thickness pada quad axis-aligned
    mnX -= 1e-4; mnY -= 1e-4; mnZ -= 1e-4;
    mxX += 1e-4; mxY += 1e-4; mxZ += 1e-4;
    _nMinX[nodeIdx] = mnX; _nMinY[nodeIdx] = mnY; _nMinZ[nodeIdx] = mnZ;
    _nMaxX[nodeIdx] = mxX; _nMaxY[nodeIdx] = mxY; _nMaxZ[nodeIdx] = mxZ;
    _nSkipIdx[nodeIdx] = -1;

    const count = end - start;
    if (count <= leafSize || depth >= 22) {
      _nRightOrStart[nodeIdx] = orderLen;
      _nCount[nodeIdx] = count;
      for (let i = start; i < end; i++) order[orderLen++] = indices[i];
      leafCount++;
      return nodeIdx;
    }

    let bestAxis = -1;
    let bestSplit = 0;
    let bestCost = count;
    const parentArea = Math.max(1e-8, surfaceArea(mnX, mnY, mnZ, mxX, mxY, mxZ));

    if (splitMethod === 'sah') {
      for (let axis = 0; axis < 3; axis++) {
        const cMn = axis === 0 ? cMinX : axis === 1 ? cMinY : cMinZ;
        const cMx = axis === 0 ? cMaxX : axis === 1 ? cMaxY : cMaxZ;
        const span = cMx - cMn;
        if (span < 1e-6) continue;
        for (let b = 0; b < BIN_COUNT; b++) {
          _binMinX[b] = Infinity; _binMinY[b] = Infinity; _binMinZ[b] = Infinity;
          _binMaxX[b] = -Infinity; _binMaxY[b] = -Infinity; _binMaxZ[b] = -Infinity;
          _binCnt[b] = 0;
        }
        const cArr = axis === 0 ? tCx : axis === 1 ? tCy : tCz;
        const invSpan = BIN_COUNT / span;
        for (let i = start; i < end; i++) {
          const ti = indices[i];
          let b = ((cArr[ti] - cMn) * invSpan) | 0;
          if (b < 0) b = 0;
          else if (b >= BIN_COUNT) b = BIN_COUNT - 1;
          _binCnt[b]++;
          const x0 = tMinX[ti], y0 = tMinY[ti], z0 = tMinZ[ti];
          const x1 = tMaxX[ti], y1 = tMaxY[ti], z1 = tMaxZ[ti];
          if (x0 < _binMinX[b]) _binMinX[b] = x0;
          if (y0 < _binMinY[b]) _binMinY[b] = y0;
          if (z0 < _binMinZ[b]) _binMinZ[b] = z0;
          if (x1 > _binMaxX[b]) _binMaxX[b] = x1;
          if (y1 > _binMaxY[b]) _binMaxY[b] = y1;
          if (z1 > _binMaxZ[b]) _binMaxZ[b] = z1;
        }

        let lx0 = Infinity, ly0 = Infinity, lz0 = Infinity;
        let lx1 = -Infinity, ly1 = -Infinity, lz1 = -Infinity;
        let lc = 0;
        for (let b = 0; b < BIN_COUNT - 1; b++) {
          if (_binCnt[b] > 0) {
            if (_binMinX[b] < lx0) lx0 = _binMinX[b];
            if (_binMinY[b] < ly0) ly0 = _binMinY[b];
            if (_binMinZ[b] < lz0) lz0 = _binMinZ[b];
            if (_binMaxX[b] > lx1) lx1 = _binMaxX[b];
            if (_binMaxY[b] > ly1) ly1 = _binMaxY[b];
            if (_binMaxZ[b] > lz1) lz1 = _binMaxZ[b];
            lc += _binCnt[b];
          }
          _leftCnt[b] = lc;
          _leftArea[b] = lc > 0 ? surfaceArea(lx0, ly0, lz0, lx1, ly1, lz1) : 0;
        }

        let rx0 = Infinity, ry0 = Infinity, rz0 = Infinity;
        let rx1 = -Infinity, ry1 = -Infinity, rz1 = -Infinity;
        let rc = 0;
        for (let b = BIN_COUNT - 1; b >= 1; b--) {
          if (_binCnt[b] > 0) {
            if (_binMinX[b] < rx0) rx0 = _binMinX[b];
            if (_binMinY[b] < ry0) ry0 = _binMinY[b];
            if (_binMinZ[b] < rz0) rz0 = _binMinZ[b];
            if (_binMaxX[b] > rx1) rx1 = _binMaxX[b];
            if (_binMaxY[b] > ry1) ry1 = _binMaxY[b];
            if (_binMaxZ[b] > rz1) rz1 = _binMaxZ[b];
            rc += _binCnt[b];
          }
          _rightCnt[b - 1] = rc;
          _rightArea[b - 1] = rc > 0 ? surfaceArea(rx0, ry0, rz0, rx1, ry1, rz1) : 0;
        }

        const invParent = 1 / parentArea;
        for (let b = 0; b < BIN_COUNT - 1; b++) {
          const lCount = _leftCnt[b], rCount = _rightCnt[b];
          if (lCount === 0 || rCount === 0) continue;
          const cost = 0.5 + (_leftArea[b] * lCount + _rightArea[b] * rCount) * invParent;
          if (cost < bestCost) {
            bestCost = cost;
            bestAxis = axis;
            bestSplit = cMn + ((b + 1) / BIN_COUNT) * span;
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
      _nRightOrStart[nodeIdx] = orderLen;
      _nCount[nodeIdx] = count;
      for (let i = start; i < end; i++) order[orderLen++] = indices[i];
      leafCount++;
      return nodeIdx;
    }

    const splitArr = bestAxis === 0 ? tCx : bestAxis === 1 ? tCy : tCz;
    let mid = start;
    for (let i = start; i < end; i++) {
      const ti = indices[i];
      if (splitArr[ti] < bestSplit) {
        indices[i] = indices[mid];
        indices[mid] = ti;
        mid++;
      }
    }
    if (mid === start || mid === end) mid = (start + end) >> 1;

    buildNode(start, mid, depth + 1);
    const rightIdx = buildNode(mid, end, depth + 1);
    _nRightOrStart[nodeIdx] = rightIdx;
    _nCount[nodeIdx] = 0;
    return nodeIdx;
  };

  if (n > 0) buildNode(0, n, 0);

  // Skip-pointer (rope) traversal stackless — iterative with small fixed stack
  if (nodeLen > 0) {
    const fillSkips = (idx: number, nextSkip: number) => {
      _nSkipIdx[idx] = nextSkip;
      if (_nCount[idx] === 0) {
        const r = _nRightOrStart[idx];
        fillSkips(idx + 1, r);
        fillSkips(r, nextSkip);
      }
    };
    fillSkips(0, -1);
  }

  return {
    nodeCount: nodeLen,
    order,
    leafCount,
    maxDepth,
    rootMin: nodeLen ? [_nMinX[0], _nMinY[0], _nMinZ[0]] : [0, 0, 0],
    rootMax: nodeLen ? [_nMaxX[0], _nMaxY[0], _nMaxZ[0]] : [0, 0, 0],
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
  const t = ensureSoA(triCount);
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
  const totalNodeTexels = Math.max(2, built.nodeCount * 2);
  const nodeTexH = Math.max(1, Math.ceil(totalNodeTexels / BVH_TEX_WIDTH));
  const nodeData = new Float32Array(BVH_TEX_WIDTH * nodeTexH * 4);
  for (let i = 0; i < built.nodeCount; i++) {
    const base = i * 8;
    nodeData[base] = _nMinX[i];
    nodeData[base + 1] = _nMinY[i];
    nodeData[base + 2] = _nMinZ[i];
    nodeData[base + 3] = _nRightOrStart[i];
    nodeData[base + 4] = _nMaxX[i];
    nodeData[base + 5] = _nMaxY[i];
    nodeData[base + 6] = _nMaxZ[i];
    const cnt = _nCount[i];
    const skip = _nSkipIdx[i];
    nodeData[base + 7] = cnt > 0 ? cnt : skip < 0 ? 0 : -1 - skip;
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
    nodeCount: built.nodeCount,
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
