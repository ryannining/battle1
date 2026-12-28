/**
 * ruinV4.ts — Port mesin runtuh (Building Collapse / Ruin Engine) dari
 * `public/voxelgenerator4.html` (`applyVoxelRuin`, style 'collapsed') ke engine battle2.
 *
 * Perbaikan V4 atas port v3 lama (collapseVoxelCharacter lama):
 *   - Ledakan bomba primer + sekunder dengan noise fbm 3D (tepi retak alami)
 *   - Puing: chunk batu (2-3 lebar), skirt gundukan pinggir, chip serpihan,
 *     lalu 3 pass gravity settle + BFS grounding (tidak ada voxel melayang)
 *   - Cap lubang tabung terkurung (tunggul pohon / pilar tipis tetap tertutup rapat)
 *   - Gosong (scorch) bertingkat dengan varian palet per-warna asal
 *   - Bara (ember) emissive — menyala di render path tracing (jadi lampu GI)
 *
 * Semantik slider (Ryan 23 Des, permintaan produksi):
 *   - Slider gosong/bara HANYA mengatur JUMLAH voxel yang gosong/bara,
 *     BUKAN tingkat kegosongannya.
 *   - Tingkat kegosongan selalu random(20)+40% → 40%..60% per varian (fix).
 *   - Jumlah bara selalu 1/20 dari total voxel gosong.
 *   - Warna nyala bara random dari kuning → merah (4 tingkat × 3 varian
 *     kecerahan), glow-nya ikut acak — dirender emissive oleh path tracer.
 *
 * Grid runtuh dibatasi maxGrid 36..112 sel (default 72) persis generator V4 —
 * volume 3D path tracer untuk reruntuhan selalu kecil → hemat memori GPU dan
 * mengurangi risiko kehilangan konteks WebGL2 saat bake tema besar.
 */

import type { VoxelCharacter, VoxelLightDef } from '../types/voxel';

// ---------------------------------------------------------------------------
// Hash & noise (identik voxelgenerator4.html)
// ---------------------------------------------------------------------------

const GLYPHS =
  '123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ!@#$%^&*()-_=+[]{};:,.<>?/~|';

function hashRand(seed: number): number {
  let t = (seed | 0) ^ 2654435769;
  t = Math.imul(t ^ (t >>> 16), 2246822507);
  t = Math.imul(t ^ (t >>> 13), 3266489909);
  return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
}

function hash3(ix: number, iy: number, iz: number, seed: number): number {
  let h =
    Math.imul(ix, 374761393) +
    Math.imul(iy, 668265263) +
    Math.imul(iz, 2147483647) +
    Math.imul(seed, 1274126177);
  h = (h ^ (h >>> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function sstep(t: number): number {
  return t * t * (3 - 2 * t);
}

function noise3D(x: number, y: number, z: number, seed: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = sstep(x - ix), fy = sstep(y - iy), fz = sstep(z - iz);
  const c000 = hash3(ix, iy, iz, seed), c100 = hash3(ix + 1, iy, iz, seed);
  const c010 = hash3(ix, iy + 1, iz, seed), c110 = hash3(ix + 1, iy + 1, iz, seed);
  const c001 = hash3(ix, iy, iz + 1, seed), c101 = hash3(ix + 1, iy, iz + 1, seed);
  const c011 = hash3(ix, iy + 1, iz + 1, seed), c111 = hash3(ix + 1, iy + 1, iz + 1, seed);
  const x00 = c000 + (c100 - c000) * fx, x10 = c010 + (c110 - c010) * fx;
  const x01 = c001 + (c101 - c001) * fx, x11 = c011 + (c111 - c011) * fx;
  return (x00 + (x10 - x00) * fy) + ((x01 + (x11 - x01) * fy) - (x00 + (x10 - x00) * fy)) * fz;
}

function fbm3D(x: number, y: number, z: number, seed: number): number {
  return (
    noise3D(x, y, z, seed) * 0.58 +
    noise3D(x * 2.03 + 11.3, y * 2.03 + 5.7, z * 2.03 + 17.1, seed + 101) * 0.28 +
    noise3D(x * 4.11 + 3.1, y * 4.11 + 9.2, z * 4.11 + 2.4, seed + 257) * 0.14
  );
}

function tint255(r: number, g: number, b: number, tr: number, tg: number, tb: number, t: number): [number, number, number] {
  const l = Math.max(0, Math.min(1, t));
  return [Math.round(r * (1 - l) + tr * l), Math.round(g * (1 - l) + tg * l), Math.round(b * (1 - l) + tb * l)];
}

function rgb255Hex(r: number, g: number, b: number): string {
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}

function hexToRgb(hex: string, fallback: string): [number, number, number] {
  const m = /^#([0-9a-fA-F]{6})$/.exec((hex ?? '').trim());
  if (!m) {
    const mf = /^#([0-9a-fA-F]{6})$/.exec(fallback);
    const v = mf ? parseInt(mf[1], 16) : 0x888888;
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  }
  const v = parseInt(m[1], 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

function hex255(h: string): [number, number, number] {
  const rgb = hexToRgb(h, '#888888');
  return [rgb[0], rgb[1], rgb[2]];
}

// ---------------------------------------------------------------------------
// Bounds & pack grid (identik voxelgenerator4.html, diketik untuk battle2)
// ---------------------------------------------------------------------------

interface VoxBounds {
  mnX: number; mxX: number; mnY: number; mxY: number; mnZ: number; mxZ: number;
  valid: boolean;
}

function getVoxBounds(vox: VoxelCharacter): VoxBounds {
  let mnX = Infinity, mxX = -Infinity, mnY = Infinity, mxY = -Infinity, mnZ = Infinity, mxZ = -Infinity;
  for (const p of Object.values(vox.parts ?? {})) {
    const [sx, sy, sz] = p.size;
    const [ox, oy, oz] = p.offset;
    if (sx <= 0 || sy <= 0 || sz <= 0) continue;
    if (ox < mnX) mnX = ox; if (ox + sx - 1 > mxX) mxX = ox + sx - 1;
    if (oy < mnY) mnY = oy; if (oy + sy - 1 > mxY) mxY = oy + sy - 1;
    if (oz < mnZ) mnZ = oz; if (oz + sz - 1 > mxZ) mxZ = oz + sz - 1;
  }
  return { mnX, mxX, mnY, mxY, mnZ, mxZ, valid: Number.isFinite(mnX) };
}

interface PackedVoxGrid {
  sx: number; sy: number; sz: number;
  ox: number; oy: number; oz: number;
  grid: Uint8Array;
  palKeys: string[];
  palHex: string[];
  palRgb: Array<[number, number, number]>;
  voxelCm: number;
  voxelCount: number;
  sf: number;
}

function packVoxGrid(vox: VoxelCharacter, maxDim: number, padXZ: number): PackedVoxGrid {
  const b = getVoxBounds(vox);
  const palKeys: string[] = ['0'];
  const palHex: string[] = [''];
  const palRgb: Array<[number, number, number]> = [[0, 0, 0]];
  const c2i = new Uint8Array(128);
  for (const [k, hx] of Object.entries(vox.palette ?? {})) {
    if (k === '0' || !hx || k.length !== 1 || palKeys.length >= 254) continue;
    const idx = palKeys.length;
    palKeys.push(k);
    palHex.push(hx);
    palRgb.push(hex255(hx));
    const cd = k.charCodeAt(0);
    if (cd < 128) c2i[cd] = idx;
  }
  const empty: PackedVoxGrid = {
    sx: 0, sy: 0, sz: 0, ox: 0, oy: 0, oz: 0,
    grid: new Uint8Array(0), palKeys, palHex, palRgb,
    voxelCm: (vox as VoxelCharacter & { voxelCm?: number }).voxelCm ?? 10,
    voxelCount: 0, sf: 1,
  };
  if (!b.valid) return empty;

  const rSx = b.mxX - b.mnX + 1, rSy = b.mxY - b.mnY + 1, rSz = b.mxZ - b.mnZ + 1;
  const rMax = Math.max(rSx, rSy, rSz);
  const needDS = maxDim > 0 && rMax > maxDim;
  const sf = needDS ? rMax / maxDim : 1;
  const cSx = needDS ? Math.max(1, Math.round(rSx / sf)) : rSx;
  const cSy = needDS ? Math.max(1, Math.round(rSy / sf)) : rSy;
  const cSz = needDS ? Math.max(1, Math.round(rSz / sf)) : rSz;
  const sx = cSx + padXZ * 2, sy = cSy, sz = cSz + padXZ * 2;
  const grid = new Uint8Array(sx * sy * sz);
  const stY = sz * sx;
  let vCnt = 0;

  if (!needDS) {
    for (const p of Object.values(vox.parts ?? {})) {
      const [psx, psy, psz] = p.size;
      const [pox, poy, poz] = p.offset;
      const bx = pox - b.mnX + padXZ, by = poy - b.mnY, bz = poz - b.mnZ + padXZ;
      for (let y = 0; y < psy; y++) {
        const ly = p.layers[y];
        if (!ly) continue;
        const gy = (by + y) * stY;
        const ln = ly.length;
        for (let z = 0; z < psz; z++) {
          const gz = gy + (bz + z) * sx + bx;
          const lz = z * psx;
          for (let x = 0; x < psx; x++) {
            if (lz + x >= ln) break;
            const cd = ly.charCodeAt(lz + x);
            if (cd === 48 || cd >= 128) continue;
            const idx = c2i[cd];
            if (idx && grid[gz + x] === 0) {
              grid[gz + x] = idx;
              vCnt++;
            }
          }
        }
      }
    }
  } else {
    const pList = Object.values(vox.parts ?? {}).map((p) => ({
      psx: p.size[0], psy: p.size[1], psz: p.size[2],
      pox: p.offset[0] - b.mnX, poy: p.offset[1] - b.mnY, poz: p.offset[2] - b.mnZ,
      layers: p.layers,
    }));
    const cnts = new Uint16Array(palKeys.length);
    for (let dy = 0; dy < cSy; dy++) {
      const sy0 = Math.floor(dy * sf);
      const sy1 = Math.min(rSy - 1, Math.max(sy0, Math.floor((dy + 1) * sf) - 1));
      const syS = sy1 - sy0 > 2 ? Math.ceil((sy1 - sy0 + 1) / 3) : 1;
      const gy = dy * stY;
      for (let dz = 0; dz < cSz; dz++) {
        const sz0 = Math.floor(dz * sf);
        const sz1 = Math.min(rSz - 1, Math.max(sz0, Math.floor((dz + 1) * sf) - 1));
        const szS = sz1 - sz0 > 2 ? Math.ceil((sz1 - sz0 + 1) / 3) : 1;
        const gz = gy + (dz + padXZ) * sx + padXZ;
        for (let dx = 0; dx < cSx; dx++) {
          const sx0 = Math.floor(dx * sf);
          const sx1 = Math.min(rSx - 1, Math.max(sx0, Math.floor((dx + 1) * sf) - 1));
          const sxS = sx1 - sx0 > 2 ? Math.ceil((sx1 - sx0 + 1) / 3) : 1;
          let bi = 0, bc = 0, th = 0, ts = 0;
          const tch: number[] = [];
          for (let ry = sy0; ry <= sy1; ry += syS) {
            for (let rz = sz0; rz <= sz1; rz += szS) {
              for (let rx = sx0; rx <= sx1; rx += sxS) {
                ts++;
                let hit = 0;
                for (let pi = 0; pi < pList.length; pi++) {
                  const pt = pList[pi];
                  const lx = rx - pt.pox, ly = ry - pt.poy, lz = rz - pt.poz;
                  if (lx < 0 || lx >= pt.psx || ly < 0 || ly >= pt.psy || lz < 0 || lz >= pt.psz) continue;
                  const lr = pt.layers[ly];
                  if (!lr) continue;
                  const li = lz * pt.psx + lx;
                  if (li >= lr.length) continue;
                  const cd = lr.charCodeAt(li);
                  if (cd !== 48 && cd < 128) {
                    const idx = c2i[cd];
                    if (idx) { hit = idx; break; }
                  }
                }
                if (hit) {
                  th++;
                  if (cnts[hit] === 0) tch.push(hit);
                  const nc = ++cnts[hit];
                  if (nc > bc) { bc = nc; bi = hit; }
                }
              }
            }
          }
          for (let ti = 0; ti < tch.length; ti++) cnts[tch[ti]] = 0;
          if (bi && (th * 4 >= ts || (ts <= 4 && th >= 1))) {
            grid[gz + dx] = bi;
            vCnt++;
          }
        }
      }
    }
  }

  return {
    sx, sy, sz,
    ox: Math.round(b.mnX / sf) - padXZ,
    oy: Math.round(b.mnY / sf),
    oz: Math.round(b.mnZ / sf) - padXZ,
    grid,
    palKeys, palHex, palRgb,
    voxelCm: +(((vox as VoxelCharacter & { voxelCm?: number }).voxelCm ?? 10) * sf).toFixed(2),
    voxelCount: vCnt,
    sf,
  };
}

/** BFS grounding dari permukaan y=0..1 — voxel melayang diketahui lewat vis. */
function groundedBfs(grid: Uint8Array, sx: number, sy: number, sz: number, q: Int32Array): Uint8Array {
  const tot = sx * sy * sz, stY = sz * sx;
  const vis = new Uint8Array(tot);
  let hd = 0, tl = 0;
  const sL = Math.min(sy, 2);
  for (let y = 0; y < sL; y++) {
    const yo = y * stY;
    for (let z = 0; z < sz; z++) {
      const zo = yo + z * sx;
      for (let x = 0; x < sx; x++) {
        const i = zo + x;
        if (grid[i] !== 0 && vis[i] === 0 && (y === 0 || (y === 1 && grid[i - stY] === 0))) {
          vis[i] = 1;
          q[tl++] = i;
        }
      }
    }
  }
  while (hd < tl) {
    const cur = q[hd++];
    const rem = cur % stY;
    const y = (cur - rem) / stY;
    const z = (rem / sx) | 0;
    const x = rem - z * sx;
    if (x > 0 && grid[cur - 1] && !vis[cur - 1]) { vis[cur - 1] = 1; q[tl++] = cur - 1; }
    if (x + 1 < sx && grid[cur + 1] && !vis[cur + 1]) { vis[cur + 1] = 1; q[tl++] = cur + 1; }
    if (z > 0 && grid[cur - sx] && !vis[cur - sx]) { vis[cur - sx] = 1; q[tl++] = cur - sx; }
    if (z + 1 < sz && grid[cur + sx] && !vis[cur + sx]) { vis[cur + sx] = 1; q[tl++] = cur + sx; }
    if (y > 0 && grid[cur - stY] && !vis[cur - stY]) { vis[cur - stY] = 1; q[tl++] = cur - stY; }
    if (y + 1 < sy && grid[cur + stY] && !vis[cur + stY]) { vis[cur + stY] = 1; q[tl++] = cur + stY; }
  }
  return vis;
}

// ---------------------------------------------------------------------------
// Export packed grid → VoxelCharacter battle2
// ---------------------------------------------------------------------------

interface ExportedRuin {
  char: VoxelCharacter;
  emberKeys: string[];
  voxelCount: number;
}

function exportPacked(
  pk: PackedVoxGrid,
  id: string,
  name: string,
  emKeys: string[],
  emberGlow: Map<string, number> | null,
): ExportedRuin {
  const { sx, sy, sz, grid, palKeys, palHex } = pk;
  const stY = sz * sx;
  const used = new Uint8Array(palKeys.length);
  let x0 = sx, x1 = -1, y0 = sy, y1 = -1, z0 = sz, z1 = -1, cnt = 0;
  for (let y = 0; y < sy; y++) {
    const yo = y * stY;
    for (let z = 0; z < sz; z++) {
      const zo = yo + z * sx;
      for (let x = 0; x < sx; x++) {
        const v = grid[zo + x];
        if (!v) continue;
        cnt++;
        used[v] = 1;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        if (z < z0) z0 = z;
        if (z > z1) z1 = z;
      }
    }
  }
  const palOut: Record<string, string> = { '0': '' };
  for (let i = 1; i < palKeys.length; i++) if (used[i]) palOut[palKeys[i]] = palHex[i];

  const eS = new Set(emKeys ?? []);
  const emberUsed = Object.keys(palOut).filter((k) => k !== '0' && eS.has(k));

  if (!cnt) {
    return {
      char: {
        name,
        palette: palOut,
        parts: {},
        animations: { rest: { duration: 1, loop: true, tracks: {} } },
      },
      emberKeys: [],
      voxelCount: 0,
    };
  }

  const osX = x1 - x0 + 1, osY = y1 - y0 + 1, osZ = z1 - z0 + 1;

  // UPSAMPLE balik ke skala voxel SUMBER (fix ukuran dunia — Ryan 23 Des):
  // collapse bekerja pada grid ≤ maxGrid sel (hemat memori & anti-crash), tetapi
  // battle2 menghitung ukuran dunia dari JUMLAH VOXEL (world = px × 0.25/ppv,
  // 1 voxel = 0.1 m) — metadata voxelCm tidak dibaca. Tanpa upsample, reruntuhan
  // aset besar (pohon/bangunan tinggi) dirender jauh lebih kecil dari aslinya.
  // sf dibatasi 8× sebagai valve keamanan memori (input praktis ≤ ~150 sel).
  const sfUp = pk.sf > 1.0001 ? Math.min(8, pk.sf) : 1;
  const up = sfUp > 1;
  const uSx = up ? Math.round(osX * sfUp) : osX;
  const uSy = up ? Math.round(osY * sfUp) : osY;
  const uSz = up ? Math.round(osZ * sfUp) : osZ;
  const outW = uSx, outH = uSy, outD = uSz;

  const layers: string[] = [];
  const rc = new Array<string>(outW * outD);
  let cnt2 = 0;
  for (let y = 0; y < outH; y++) {
    const cy = up ? Math.min(osY - 1, Math.floor(y / sfUp)) : y;
    const yo = (y0 + cy) * stY;
    let di = 0;
    for (let z = 0; z < outD; z++) {
      const cz = up ? Math.min(osZ - 1, Math.floor(z / sfUp)) : z;
      const zo = yo + (z0 + cz) * sx + x0;
      for (let x = 0; x < outW; x++) {
        const cx = up ? Math.min(osX - 1, Math.floor(x / sfUp)) : x;
        const v = grid[zo + cx];
        rc[di++] = v ? palKeys[v] : '0';
        if (v) cnt2++;
      }
    }
    layers.push(rc.join(''));
  }

  // Bara → lights emissive battle2: path tracer (voxelPT/webglPathTracer)
  // membaca `lights` → palIsLight + lightPositions → bara BENAR-BENAR menyala
  // (emissive GI + NEE lantern) di hasil bake, bukan sekadar warna terang.
  let lights: Record<string, VoxelLightDef> | undefined;
  if (emberGlow && emberUsed.length) {
    lights = {};
    for (const k of emberUsed) {
      const g = emberGlow.get(k);
      if (g) lights[k] = { glow: g };
    }
    if (!Object.keys(lights).length) lights = undefined;
  }

  return {
    char: {
      name,
      palette: palOut,
      lights,
      parts: {
        ruin: {
          size: [outW, outH, outD],
          // offset/pivot diskalakan ke satuan voxel sumber (sejajar ukuran layer).
          pivot: [
            Math.round(((x0 + x1) * 0.5 + pk.ox) * sfUp),
            Math.round((y0 + pk.oy) * sfUp),
            Math.round(((z0 + z1) * 0.5 + pk.oz) * sfUp),
          ],
          offset: [
            Math.round((x0 + pk.ox) * sfUp),
            Math.round((y0 + pk.oy) * sfUp),
            Math.round((z0 + pk.oz) * sfUp),
          ],
          parent: '',
          layers,
        },
      },
      animations: { rest: { duration: 1, loop: true, tracks: {} } },
    },
    emberKeys: emberUsed,
    voxelCount: cnt2 || cnt,
  };
}

// ---------------------------------------------------------------------------
// applyVoxelRuin V4 — style 'collapsed'
// ---------------------------------------------------------------------------

export interface RuinV4Options {
  /** Tinggi bangunan yang tersisa 0.12..0.75 (slider Tinggi Runtuh). */
  heightRatio?: number;
  /** Sebaran puing 0.05..0.45 (slider Sebaran Puing). */
  spread?: number;
  /** Slider Gosong & Bara — HANYA jumlah, bukan tingkat kegosongan (0..1). */
  scorch?: number;
  /** Seed deterministik. */
  seed?: number;
  /** Batas dimensi grid runtuh 36..112 (default 72 — persis generator V4). */
  maxGrid?: number;
}

export interface RuinV4Stats {
  style: 'collapsed';
  floatingPruned: number;
  chunksDropped: number;
  rubbleVoxels: number;
  scorchedSlots: number;
  emberCount: number;
  originalVoxels: number;
  elapsedMs: number;
}

/** Warna bara kuning → merah (indeks 0 = paling kuning/panas). */
const EMBER_COLORS: Array<[number, number, number]> = [
  [255, 224, 58], // kuning
  [255, 138, 22], // oranye
  [242, 62, 24],  // merah
  [186, 36, 18],  // merah tua
];
/** Tingkat nyala per warna bara — kuning paling terang, merah tua paling redup. */
const EMBER_GLOWS = [2.3, 1.9, 1.5, 1.1];
/** Varian kecerahan bara (×1.0 / ×0.8 / ×0.62) — "tingkat nyala random". */
const EMBER_BRIGHT = [1.0, 0.8, 0.62];

export function applyVoxelRuinV4(
  vox: VoxelCharacter,
  opts: RuinV4Options = {},
): { char: VoxelCharacter; stats: RuinV4Stats } {
  const t0 = performance.now();
  const hR = Math.max(0.12, Math.min(0.75, opts.heightRatio ?? 0.38));
  const spr = Math.max(0.05, Math.min(0.45, opts.spread ?? 0.22));
  const sc = Math.max(0, Math.min(1, opts.scorch ?? 0.42));
  const seed = (opts.seed ?? 1337) | 0;
  const maxG = Math.max(36, Math.min(112, opts.maxGrid ?? 72));

  const rb = getVoxBounds(vox);
  if (!rb.valid) {
    return {
      char: { ...vox, name: `${vox.name ?? 'Aset'} (Hancur)` },
      stats: {
        style: 'collapsed', floatingPruned: 0, chunksDropped: 0, rubbleVoxels: 0,
        scorchedSlots: 0, emberCount: 0, originalVoxels: 0, elapsedMs: 0,
      },
    };
  }
  const estXZ = Math.min(maxG, Math.max(rb.mxX - rb.mnX + 1, rb.mxZ - rb.mnZ + 1));
  const padXZ = Math.max(4, Math.min(16, Math.round(estXZ * Math.max(0.12, spr * 0.65))));
  const pk = packVoxGrid(vox, maxG, padXZ);
  const { sx, sy, sz, grid } = pk;
  const tot = sx * sy * sz;
  const stY = sz * sx;
  const origV = pk.voxelCount;
  const failStats: RuinV4Stats = {
    style: 'collapsed', floatingPruned: 0, chunksDropped: 0, rubbleVoxels: 0,
    scorchedSlots: 0, emberCount: 0, originalVoxels: origV, elapsedMs: Number((performance.now() - t0).toFixed(1)),
  };
  if (!tot || !origV) {
    const out = exportPacked(pk, `${vox.name ?? 'aset'}_ruin`, `${vox.name ?? 'Aset'} (Hancur)`, [], null);
    return { char: out.char, stats: { ...failStats } };
  }

  let cX0 = sx, cX1 = 0, cZ0 = sz, cZ1 = 0, cY1 = 0;
  for (let y = 0; y < sy; y++) {
    const yo = y * stY;
    for (let z = 0; z < sz; z++) {
      const zo = yo + z * sx;
      for (let x = 0; x < sx; x++) {
        if (grid[zo + x]) {
          if (x < cX0) cX0 = x;
          if (x > cX1) cX1 = x;
          if (z < cZ0) cZ0 = z;
          if (z > cZ1) cZ1 = z;
          if (y > cY1) cY1 = y;
        }
      }
    }
  }
  const cW = Math.max(1, cX1 - cX0 + 1), cD = Math.max(1, cZ1 - cZ0 + 1), cH = Math.max(1, cY1 + 1);
  const cCX = (cX0 + cX1) * 0.5, cCZ = (cZ0 + cZ1) * 0.5;
  const cRad = Math.max(2, Math.hypot(cW, cD) * 0.5);
  const isWall = cH / Math.max(cW, cD) < 0.58;

  const bAng = hashRand(seed + 17) * Math.PI * 2;
  const sAng = bAng + Math.PI * (0.65 + hashRand(seed + 53) * 0.5);
  const bDX = Math.cos(bAng), bDZ = Math.sin(bAng);
  const bX = cCX + (hashRand(seed + 7) - 0.5) * cW * 0.16;
  const bZ = cCZ + (hashRand(seed + 13) - 0.5) * cD * 0.16;
  const bY = cH * Math.max(0.24, hR + 0.12);
  const bR = cRad * 0.86;
  const sX = cCX + Math.cos(sAng) * cW * 0.34;
  const sZ = cCZ + Math.sin(sAng) * cD * 0.34;
  const sY = cH * Math.min(0.88, hR + 0.28);
  const sR = cRad * 0.44;

  const carved = new Uint8Array(tot);
  const dmg = new Uint8Array(tot);
  const isRub = new Uint8Array(tot);
  const samps: Array<{ wx: number; wy: number; wz: number; ci: number }> = [];
  const sStride = Math.max(1, Math.floor(origV / 1400));
  let sTick = 0;

  const cutM = new Float32Array(sx * sz);
  const maxAH = isWall ? Math.min(0.68, hR * 1.15) : Math.min(0.88, hR * 1.75);
  for (let z = cZ0; z <= cZ1; z++) {
    const nz = (z - cCZ) / Math.max(1, cD * 0.5);
    const cr = z * sx;
    for (let x = cX0; x <= cX1; x++) {
      const nx = (x - cCX) / Math.max(1, cW * 0.5);
      const cb = Math.min(1, Math.abs(nx) * Math.abs(nz) * 1.45);
      const eb = Math.min(1, Math.max(Math.abs(nx), Math.abs(nz)));
      const stN = Math.round(fbm3D(x * 0.11, 0.5, z * 0.11, seed) * 6) / 6;
      const jg = (stN - 0.5) * 0.42;
      const rat = hR * (0.36 + eb * 0.68) + cb * 0.18 + jg * 0.85;
      cutM[cr + x] = Math.max(0, Math.max(0.06, Math.min(maxAH, rat)) * cH);
    }
  }

  const iBR = 1 / Math.max(1, bR), iSR = 1 / Math.max(1, sR);
  for (let y = 0; y < sy; y++) {
    const yo = y * stY;
    for (let z = cZ0; z <= cZ1; z++) {
      const zo = yo + z * sx;
      const cr = z * sx;
      for (let x = cX0; x <= cX1; x++) {
        const i = zo + x;
        const ci = grid[i];
        if (!ci) continue;
        const dB = Math.hypot(x - bX, (y - bY) * 1.08, z - bZ);
        const dS = Math.hypot(x - sX, (y - sY) * 1.15, z - sZ);
        const n3 = fbm3D(x * 0.14, y * 0.14, z * 0.14, seed + 409);
        const cutY = cutM[cr + x] + (n3 - 0.5) * cH * 0.14;
        let cv = y > cutY;
        if (!cv && dB < bR * (0.68 + n3 * 0.36) && y > Math.max(1, cH * 0.16)) cv = true;
        if (!cv && dS < sR * (0.65 + n3 * 0.35) && y > Math.max(1, cH * 0.22)) cv = true;
        if (cv) {
          grid[i] = 0;
          carved[i] = 1;
          sTick++;
          if (sTick % sStride === 0) samps.push({ wx: x, wy: y, wz: z, ci });
        } else {
          if (dB * iBR < 1.18) dmg[i] = 2;
          else if (dS * iSR < 1.25 || y >= cutY - 2.2) dmg[i] = 1;
        }
      }
    }
  }

  const q = new Int32Array(tot);
  const vis = groundedBfs(grid, sx, sy, sz, q);
  let pruned = 0;
  for (let y = 0; y < sy; y++) {
    const yo = y * stY;
    for (let z = 0; z < sz; z++) {
      const zo = yo + z * sx;
      for (let x = 0; x < sx; x++) {
        const i = zo + x;
        const ci = grid[i];
        if (ci && !vis[i]) {
          pruned++;
          if (pruned % Math.max(1, Math.floor(sStride * 0.6)) === 0) samps.push({ wx: x, wy: y, wz: z, ci });
          grid[i] = 0;
          carved[i] = 1;
          dmg[i] = 0;
        }
      }
    }
  }

  const top = new Int16Array(sx * sz).fill(-1);
  for (let y = 0; y < sy; y++) {
    const yo = y * stY;
    for (let z = 0; z < sz; z++) {
      const zo = yo + z * sx;
      const cr = z * sx;
      for (let x = 0; x < sx; x++) if (grid[zo + x]) top[cr + x] = y;
    }
  }

  // Cap lubang tabung terkurung kecil (tunggul pohon / pilar tipis)
  const capSeen = new Uint8Array(sx * sz);
  const capQ = new Int32Array(24);
  for (let y = 1; y < sy - 1; y++) {
    const yo = y * stY;
    for (let z = 1; z < sz - 1; z++) {
      const zo = yo + z * sx;
      const cr = z * sx;
      for (let x = 1; x < sx - 1; x++) {
        const idx = zo + x;
        if (grid[idx]) continue;
        const cL = grid[idx - 1], cR = grid[idx + 1], cB = grid[idx - sx], cF = grid[idx + sx];
        if (!(cL || cR || cB || cF)) continue;
        if (!((cL && carved[idx - 1 + stY]) || (cR && carved[idx + 1 + stY]) || (cB && carved[idx - sx + stY]) || (cF && carved[idx + sx + stY]))) continue;
        const k2 = cr + x;
        if (capSeen[k2] === y) continue;
        let qh = 0, qt = 0, closed = true, fCol = 0;
        capQ[qt++] = k2;
        capSeen[k2] = y;
        while (qh < qt) {
          const cl = capQ[qh++];
          const cx = cl % sx;
          const cz = (cl - cx) / sx;
          if (cx <= 0 || cx >= sx - 1 || cz <= 0 || cz >= sz - 1) { closed = false; break; }
          const nbs = [cl - 1, cl + 1, cl - sx, cl + sx];
          for (let k = 0; k < 4; k++) {
            const nb = nbs[k];
            const nc = grid[yo + nb];
            if (nc) { if (!fCol) fCol = nc; }
            else if (capSeen[nb] !== y) {
              if (qt >= 18) { closed = false; break; }
              capSeen[nb] = y;
              capQ[qt++] = nb;
            }
          }
          if (!closed) break;
        }
        if (closed && fCol) {
          for (let k = 0; k < qt; k++) {
            const cl = capQ[k];
            const fi = yo + cl;
            grid[fi] = fCol;
            if (dmg[fi] < 1) dmg[fi] = 1;
            if (y > top[cl]) top[cl] = y;
          }
        }
      }
    }
  }

  const baseCols: Array<{ x: number; z: number; ci: number }> = [];
  for (let z = 1; z < sz - 1; z++) {
    const cr = z * sx;
    for (let x = 1; x < sx - 1; x++) {
      const ty = top[cr + x];
      if (ty >= 0) {
        const ci = grid[ty * stY + cr + x];
        if (ci) baseCols.push({ x, z, ci });
      }
    }
  }

  const cRX = Math.max(2, cW * 0.5), cRZ = Math.max(2, cD * 0.5);
  const minAR = Math.max(2, Math.min(cRX, cRZ));
  const inEnv = (px: number, pz: number, ms: number): boolean => {
    if (px < 1 || px >= sx - 1 || pz < 1 || pz >= sz - 1) return false;
    const nx = (px - cCX) / cRX, nz = (pz - cCZ) / cRZ;
    const a = Math.atan2(nz, nx);
    return Math.hypot(nx, nz) <= ms * (0.76 + 0.30 * fbm3D(Math.cos(a) * 1.4 + 2.1, Math.sin(a) * 1.4 + 2.1, 0.5, seed + 701));
  };
  const maxRH = Math.max(4, Math.floor(cH * Math.max(0.32, hR * 0.9)));
  const maxSD = Math.max(3, Math.round(minAR * (0.34 + spr * 1.25)));
  const tChunks = Math.max(34, Math.min(220, Math.round(cRad * (3.2 + spr * 6.5))));
  let chDrop = 0, rubVox = 0;
  const putRub = (rx: number, ry: number, rz: number, ci: number, dm: number): boolean => {
    if (rx < 1 || rx >= sx - 1 || rz < 1 || rz >= sz - 1 || ry < 0 || ry >= sy || ry > maxRH) return false;
    const i = ry * stY + rz * sx + rx;
    if (grid[i]) return false;
    grid[i] = ci;
    isRub[i] = 1;
    if (dm > dmg[i]) dmg[i] = dm;
    if (ry > top[rz * sx + rx]) top[rz * sx + rx] = ry;
    rubVox++;
    return true;
  };

  if (samps.length) {
    for (let i = 0; i < tChunks; i++) {
      const sp = samps[Math.floor(hashRand(seed + i * 37 + 3) * samps.length)];
      const rA = hashRand(seed + i * 53 + 11) * Math.PI * 2;
      const rB = 0.12;
      const dX = Math.cos(rA) * (1 - rB) + bDX * rB;
      const dZ = Math.sin(rA) * (1 - rB) + bDZ * rB;
      const dL = Math.max(0.001, Math.hypot(dX, dZ));
      const fD = Math.pow(hashRand(seed + i * 71 + 19), 0.78) * maxSD;
      const cx = Math.round(sp.wx + (dX / dL) * fD * 0.75);
      const cz = Math.round(sp.wz + (dZ / dL) * fD * 0.75);
      if (!inEnv(cx, cz, 1.02 + spr * 0.65)) continue;
      const wC = hashRand(seed + i * 89 + 7) > 0.38 ? 3 : 2;
      const dC = hashRand(seed + i * 97 + 13) > 0.38 ? 3 : 2;
      const hC = hashRand(seed + i * 101 + 29) > 0.48 ? 2 : 1;
      const bH = top[cz * sx + cx] + 1;
      if (bH > maxRH) continue;
      let any = false;
      const cDm = hashRand(seed + i * 113) > 0.45 ? 1 : 2;
      for (let dy = 0; dy < hC; dy++) {
        for (let dz = 0; dz < dC; dz++) {
          for (let dx = 0; dx < wC; dx++) {
            if (dx > 0 && dz > 0 && dy > 0 && hashRand(seed + i * 131 + dx * 7 + dz * 13) > 0.52) continue;
            const px = cx + dx - ((wC - 1) >> 1);
            const pz = cz + dz - ((dC - 1) >> 1);
            if (px < 1 || px >= sx - 1 || pz < 1 || pz >= sz - 1) continue;
            const ly = Math.min(bH + dy, top[pz * sx + px] + 1);
            if (ly <= maxRH && putRub(px, ly, pz, sp.ci, cDm)) any = true;
          }
        }
      }
      if (any) chDrop++;
    }

    const skirts = Math.max(18, Math.min(84, Math.round(cRad * (1.3 + spr * 3.4))));
    const hasBC = baseCols.length > 0;
    for (let i = 0; i < skirts; i++) {
      const sp = samps[Math.floor(hashRand(seed + 1511 + i * 31) * samps.length)];
      const ang = hashRand(seed + 1607 + i * 17) * Math.PI * 2;
      let hx: number, hz: number;
      if (hasBC) {
        const an = baseCols[Math.floor(hashRand(seed + 1693 + i * 41) * baseCols.length)];
        const pd = 1 + hashRand(seed + 1709 + i * 47) * Math.max(2.5, minAR * (0.2 + spr * 0.72));
        hx = Math.round(an.x + Math.cos(ang) * pd);
        hz = Math.round(an.z + Math.sin(ang) * pd);
      } else {
        const ed = minAR * (0.42 + hashRand(seed + 1709 + i * 47) * (0.28 + spr * 0.65));
        hx = Math.round(cCX + Math.cos(ang) * ed);
        hz = Math.round(cCZ + Math.sin(ang) * ed);
      }
      if (!inEnv(hx, hz, 1.05 + spr * 0.65)) continue;
      const hr = hashRand(seed + 1801 + i * 19) > 0.5 ? 2 : 1;
      const hp = Math.max(1, Math.min(4, Math.round(1 + hashRand(seed + 1907 + i * 23) * (cH * 0.08 + 1.5))));
      const hd = hashRand(seed + 1999 + i * 13) > 0.5 ? 1 : 2;
      for (let dz = -hr; dz <= hr; dz++) {
        for (let dx = -hr; dx <= hr; dx++) {
          const d2 = Math.hypot(dx, dz);
          if (d2 > hr + 0.35) continue;
          const px = hx + dx, pz = hz + dz;
          if (px < 1 || px >= sx - 1 || pz < 1 || pz >= sz - 1) continue;
          const colH = Math.max(1, Math.round(hp * (1 - d2 / (hr + 0.85))));
          const st = Math.max(0, top[pz * sx + px] + 1);
          if (st > Math.max(5, Math.floor(cH * 0.25))) continue;
          for (let hy = 0; hy < colH; hy++) putRub(px, st + hy, pz, sp.ci, hd);
        }
      }
    }

    // Gravity settle 3 pass — puing menggelincir turun ke kolom lebih rendah
    const d4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let ps = 0; ps < 3; ps++) {
      for (let z = 1; z < sz - 1; z++) {
        const cr = z * sx;
        for (let x = 1; x < sx - 1; x++) {
          const ci = cr + x;
          const h = top[ci];
          if (h <= 0) continue;
          const ti = h * stY + ci;
          if (!isRub[ti]) continue;
          let bN = -1, bH = h;
          const sd = (x * 7 + z * 13 + ps + seed) & 3;
          for (let k = 0; k < 4; k++) {
            const dd = d4[(sd + k) & 3];
            const ni = (z + dd[1]) * sx + (x + dd[0]);
            if (top[ni] < bH) { bH = top[ni]; bN = ni; }
          }
          if (bN >= 0 && h - bH >= 2) {
            const dy = bH + 1;
            const di = dy * stY + bN;
            if (!grid[di]) {
              grid[di] = grid[ti];
              isRub[di] = 1;
              dmg[di] = dmg[ti];
              grid[ti] = 0;
              isRub[ti] = 0;
              dmg[ti] = 0;
              top[bN] = dy;
              let nt = h - 1;
              while (nt >= 0 && !grid[nt * stY + ci]) nt--;
              top[ci] = nt;
            }
          }
        }
      }
    }

    const chips = Math.min(90, Math.round(cRad * (1.1 + spr * 2.8)));
    for (let i = 0; i < chips; i++) {
      const sp = samps[Math.floor(hashRand(seed + 997 + i * 29) * samps.length)];
      const ang = hashRand(seed + 1103 + i * 43) * Math.PI * 2;
      const d = Math.pow(hashRand(seed + 1217 + i * 61), 0.72) * Math.max(3, minAR * (0.28 + spr * 0.92));
      const ax = hasBC ? baseCols[Math.floor(hashRand(seed + 1291 + i * 37) * baseCols.length)].x : sp.wx;
      const az = hasBC ? baseCols[Math.floor(hashRand(seed + 1319 + i * 41) * baseCols.length)].z : sp.wz;
      const px = Math.round(ax + Math.cos(ang) * d);
      const pz = Math.round(az + Math.sin(ang) * d);
      if (!inEnv(px, pz, 1.08 + spr * 0.72)) continue;
      const py = top[pz * sx + px] + 1;
      if (py <= Math.max(1, Math.floor(cH * 0.14))) putRub(px, py, pz, sp.ci, 1);
    }
  }

  const fVis = groundedBfs(grid, sx, sy, sz, q);
  for (let i = 0; i < tot; i++) {
    if (grid[i] && !fVis[i]) {
      grid[i] = 0;
      pruned++;
      if (isRub[i]) rubVox = Math.max(0, rubVox - 1);
    }
  }

  // ------------------------------------------------------------------
  // Palet: gosong + bara.
  // SEMANTIK SLIDER (Ryan 23 Des): slider sc HANYA mengatur JUMLAH.
  //   - Tingkat kegosongan varian = random(20)+40% → 0.40..0.60 (FIX).
  //   - Tint dasar palet sisa: fix 0.10 saat gosong aktif (bukan skala slider).
  //   - Jumlah bara = total gosong / 20 (selalu 1/20).
  //   - Warna bara random kuning→merah, nyala random 3 kecerahan.
  // ------------------------------------------------------------------
  const pKO = pk.palKeys.slice();
  const pHO = pk.palHex.slice();
  const pRO = pk.palRgb.slice();
  const bSc = sc > 0.03 ? 0.025 : 0; // 1/4 dari tint dasar lama (0.10)
  const usedG = new Set<string>(pKO);
  const emberKeys: string[] = Array.from(new Set((vox as VoxelCharacter & { emissiveKeys?: string[] }).emissiveKeys ?? []));
  const emberGlow = new Map<string, number>();

  const allocG = (): string | null => {
    for (let i = 0; i < GLYPHS.length; i++) {
      const g = GLYPHS[i];
      if (!usedG.has(g)) {
        usedG.add(g);
        return g;
      }
    }
    return null;
  };

  if (bSc > 0.005) {
    for (let i = 1; i < pHO.length; i++) {
      const rgb = tint255(pRO[i][0], pRO[i][1], pRO[i][2], 42, 34, 30, bSc);
      pRO[i] = rgb;
      pHO[i] = rgb255Hex(rgb[0], rgb[1], rgb[2]);
    }
  }

  const resCol = (r: number, g: number, b: number, em: boolean, glow?: number): number => {
    const gk = pKO.length < GLYPHS.length ? allocG() : null;
    if (gk) {
      const ni = pKO.length;
      pKO.push(gk);
      pHO.push(rgb255Hex(r, g, b));
      pRO.push([r, g, b]);
      if (em) {
        if (!emberKeys.includes(gk)) emberKeys.push(gk);
        emberGlow.set(gk, glow ?? 1.6);
      }
      return ni;
    }
    let bi = 1, bd = Infinity;
    for (let i = 1; i < pRO.length; i++) {
      const pr = pRO[i];
      const d = (pr[0] - r) ** 2 + (pr[1] - g) ** 2 + (pr[2] - b) ** 2;
      if (d < bd) { bd = d; bi = i; }
    }
    if (em && pKO[bi] && !emberKeys.includes(pKO[bi])) {
      emberKeys.push(pKO[bi]);
      emberGlow.set(pKO[bi], glow ?? 1.6);
    }
    return bi;
  };

  let scSlots = 0;
  const EMBER_VARIANTS = EMBER_BRIGHT.length * EMBER_COLORS.length;
  let emberSlots: number[] = [];
  if (sc > 0.03) {
    // 4 warna bara × 3 kecerahan = 12 slot palet, masing-masing punya glow.
    // Indeks slot disimpan eksplisit (resCol bisa jatuh ke nearest-match bila
    // glyph palet habis, jadi TIDAK boleh diasumsikan berurutan di ekor array).
    for (let br = 0; br < EMBER_BRIGHT.length; br++) {
      const f = EMBER_BRIGHT[br];
      for (let c = 0; c < EMBER_COLORS.length; c++) {
        const [r, g, b] = EMBER_COLORS[c];
        emberSlots.push(resCol(
          Math.min(255, Math.round(r * f)),
          Math.min(255, Math.round(g * f)),
          Math.min(255, Math.round(b * f)),
          true,
          +(EMBER_GLOWS[c] * f).toFixed(2),
        ));
      }
    }
  }

  const vCache = new Map<number, number>();
  const getDmg = (oi: number, tr: number): number => {
    if (sc <= 0.03) return oi;
    const k = (oi << 3) | (tr << 1);
    const hit = vCache.get(k);
    if (hit !== undefined) return hit;
    const src = pk.palRgb[oi];
    // TINGKAT KEGOSONGAN FIX: random(20)+40% → 0.40..0.60, TIDAK tergantung slider.
    const amt = 0.4 + hashRand(seed + (oi * 131 + tr * 57 + 61)) * 0.2;
    const rgb = tint255(src[0], src[1], src[2], tr === 2 ? 28 : 68, tr === 2 ? 23 : 60, tr === 2 ? 21 : 54, amt);
    const gk = pKO.length < GLYPHS.length ? allocG() : null;
    if (gk) {
      const ni = pKO.length;
      pKO.push(gk);
      pHO.push(rgb255Hex(rgb[0], rgb[1], rgb[2]));
      pRO.push(rgb);
      vCache.set(k, ni);
      scSlots++;
      return ni;
    }
    let bi = oi, bd = Infinity;
    for (let i = 1; i < pRO.length; i++) {
      const pr = pRO[i];
      const d = (pr[0] - rgb[0]) ** 2 + (pr[1] - rgb[1]) ** 2 + (pr[2] - rgb[2]) ** 2;
      if (d < bd) { bd = d; bi = i; }
    }
    vCache.set(k, bi);
    return bi;
  };

  let scTot = 0;
  let emberCount = 0;
  if (sc > 0.03) {
    const cands: Array<{ i: number; sc: number; rn: number }> = [];
    for (let y = 0; y < sy; y++) {
      const yo = y * stY;
      for (let z = 0; z < sz; z++) {
        const zo = yo + z * sx;
        for (let x = 0; x < sx; x++) {
          const i = zo + x;
          const oi = grid[i];
          if (!oi) continue;
          let tr = dmg[i];
          const adj =
            (y + 1 < sy && carved[i + stY]) ||
            (x > 0 && carved[i - 1]) ||
            (x + 1 < sx && carved[i + 1]) ||
            (z > 0 && carved[i - sx]) ||
            (z + 1 < sz && carved[i + sx]);
          if (adj && tr < 1) tr = 1;
          if (tr === 0) continue;
          // Kurangi efek gosong jadi 1/4 dari jumlah sebelumnya (hash independen).
          const qKeep = hashRand(seed + ((i * 2246822519) >>> 0) + 17);
          if (qKeep < 0.75) continue;
          const nH = fbm3D(x * 0.48, y * 0.48, z * 0.48, seed + 919);
          const rn = hashRand(seed + (((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) & 0x7fffffff));
          const heat = nH * 0.56 + rn * 0.44 + (adj ? 0.14 : 0) + (tr === 2 ? 0.06 : 0);
          // SLIDER = JUMLAH: threshold heat digeser oleh sc — makin tinggi
          // slider makin banyak voxel gosong; tingkat kegelapannya tetap 40-60%.
          let app = false;
          if (adj) {
            if (heat > 0.48 - sc * 0.14) { grid[i] = getDmg(oi, 2); app = true; }
            else if (rn > 0.24) { grid[i] = getDmg(oi, 1); app = true; }
          } else if (tr === 2 || isRub[i]) {
            if (heat > 0.46 - sc * 0.12) { grid[i] = getDmg(oi, 2); app = true; }
            else if (rn > 0.26) { grid[i] = getDmg(oi, 1); app = true; }
          } else if (rn > 0.28) {
            grid[i] = getDmg(oi, heat > 0.64 ? 2 : 1);
            app = true;
          }
          if (app) {
            scTot++;
            if (adj || tr === 2 || isRub[i]) cands.push({ i, sc: nH * 0.52 + rn * 0.48 + (adj ? 0.16 : 0), rn });
          }
        }
      }
    }

    // JUMLAH BARA SELALU 1/20 dari total voxel gosong.
    const tEm = Math.min(cands.length, Math.floor(scTot / 20));
    if (tEm > 0 && emberSlots.length) {
      cands.sort((a, b) => b.sc - a.sc);
      const nSlots = Math.min(EMBER_VARIANTS, emberSlots.length);
      for (let k = 0; k < tEm; k++) {
        const c = cands[k];
        // NYALA BARA RANDOM kuning → merah: pilih 1 dari 12 slot
        // (4 warna × 3 kecerahan) lewat hash deterministik per voxel.
        const pick = hashRand(seed + ((c.i * 2654435761) >>> 0) + 31);
        const slot = Math.min(nSlots - 1, Math.floor(pick * nSlots));
        grid[c.i] = emberSlots[slot];
        emberCount++;
      }
    }
  }

  const out = exportPacked(
    { ...pk, palKeys: pKO, palHex: pHO, palRgb: pRO },
    `${vox.name ?? 'aset'}_ruin`,
    `${vox.name ?? 'Aset'} (Hancur)`,
    emberKeys,
    emberGlow,
  );

  const stats: RuinV4Stats = {
    style: 'collapsed',
    floatingPruned: pruned,
    chunksDropped: chDrop,
    rubbleVoxels: rubVox,
    scorchedSlots: scSlots,
    emberCount,
    originalVoxels: origV,
    elapsedMs: Number((performance.now() - t0).toFixed(1)),
  };
  return { char: out.char, stats };
}
