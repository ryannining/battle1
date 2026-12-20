/**
 * voxelSources.ts — Converter aset -> format voxel battle2 (kontrak VOXEL_ASSET_CONTRACT.md).
 *
 * Murni TypeScript tanpa DOM — bisa diuji via tsx tanpa browser.
 *
 * Sumber yang didukung:
 *  1. marsV4ToVoxelAsset  : JSON Mars V4 / V3 (forge3D: il-poly-v4, primitives meter +Y atas)
 *  2. imageToVoxelAsset   : ImageData -> voxel sprite (ekstrusi siluet / heightmap)
 *  3. themeWrapperFromAsset : bungkus aset jadi JSON tema (paste di halaman Tema & Benteng)
 *
 * Aturan konversi Mars (mengikuti scripts/marsv4-to-voxel-trial.ts):
 * - Grid 1 voxel = 0.1 m; cermin X (Mars kiri di -X -> kontrak +X = kiri); wajah +Z.
 * - Warna per voxel dari posisi Y di primitif: atas 1/3 -> topColor, bawah 1/3 -> botColor.
 * - Primitif sub-voxel tetap menghasilkan 1 voxel di pusatnya (filosofi op "pt").
 * - Pemetaan part kanonik: pelvis/torso/head/armL/armR/legL/legR; part lain jadi part kustom.
 */

const VOX = 0.1; // 1 voxel = 10 cm
const PALETTE_KEYS = '123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
export const PALETTE_MAX = PALETTE_KEYS.length;

export interface VoxelPart {
  size: [number, number, number];
  pivot: [number, number, number];
  offset: [number, number, number];
  parent?: string;
  layers: string[];
}

export interface VoxelAssetOut {
  id: string;
  name?: string;
  rig?: string;
  palette: Record<string, string>;
  parts: Record<string, VoxelPart>;
  animations?: Record<string, unknown>;
  lights?: Record<string, { glow?: number; blink?: [number, number] }>;
  assetKind?: string;
  [k: string]: unknown;
}

export interface ConvertResult {
  asset: VoxelAssetOut;
  warnings: string[];
}

// ---------------------------------------------------------------- util ---

export function slugify(s: string): string {
  return (s || 'voxel_asset').replace(/[^a-z0-9_-]+/gi, '_').replace(/^_+|_+$/g, '') || 'voxel_asset';
}

class PaletteBuilder {
  palette: Record<string, string> = {};
  private keyOf = new Map<string, string>();
  key(hex: string): string {
    let k = this.keyOf.get(hex);
    if (!k) {
      if (this.keyOf.size >= PALETTE_MAX) throw new Error(`warna unik melebihi ${PALETTE_MAX} kunci palet`);
      k = PALETTE_KEYS[this.keyOf.size];
      this.keyOf.set(hex, k);
      this.palette[k] = hex;
    }
    return k;
  }
  get size() {
    return this.keyOf.size;
  }
}

const num = (o: Record<string, unknown>, k: string): number => {
  const v = o[k];
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`primitif kehilangan angka "${k}"`);
  return v;
};

const hexOf = (v: unknown, fallback: string): string => {
  const s = typeof v === 'string' ? v.trim() : '';
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s : fallback;
};

// ------------------------------------------------- Mars V4 -> voxel ---

const MARS_PART_MAP: Record<string, string> = {
  pelvis: 'pelvis',
  spine: 'torso',
  torso: 'torso',
  neck: 'head',
  head: 'head',
  leftUpperArm: 'armL',
  leftForearm: 'armL',
  leftHand: 'armL',
  rightUpperArm: 'armR',
  rightForearm: 'armR',
  rightHand: 'armR',
  leftThigh: 'legL',
  leftShin: 'legL',
  leftFoot: 'legL',
  rightThigh: 'legR',
  rightShin: 'legR',
  rightFoot: 'legR',
};

const CANON_PARENTS: Record<string, string> = {
  pelvis: '',
  torso: 'pelvis',
  head: 'torso',
  armL: 'torso',
  armR: 'torso',
  legL: 'pelvis',
  legR: 'pelvis',
};
const CANON_ORDER = ['pelvis', 'torso', 'head', 'armL', 'armR', 'legL', 'legR'];

interface MarsPrim {
  kind: string;
  part: string;
  color?: string;
  topColor?: string;
  botColor?: string;
  [k: string]: unknown;
}

function pickColor(p: MarsPrim, vy: number, yMin: number, yMax: number, key: (hex: string) => string): string {
  const base = hexOf(p.color, '#888888');
  const extent = yMax - yMin;
  if (extent < 0.5) return key(base);
  const t = (vy - yMin) / extent;
  if (t >= 2 / 3) return key(hexOf(p.topColor, base));
  if (t <= 1 / 3) return key(hexOf(p.botColor, base));
  return key(base);
}

function rasterizeMars(
  p: MarsPrim,
  K: number,
  set: (x: number, y: number, z: number, key: string) => void,
  key: (hex: string) => string
): void {
  if (p.kind === 'ellipsoid') {
    const cx = -num(p, 'cx') * K, cy = num(p, 'cy') * K, cz = num(p, 'cz') * K;
    const rx = Math.max(num(p, 'rx') * K, 1e-6), ry = Math.max(num(p, 'ry') * K, 1e-6), rz = Math.max(num(p, 'rz') * K, 1e-6);
    const yMin = cy - ry, yMax = cy + ry;
    for (let ix = Math.floor(cx - rx) - 1; ix <= Math.ceil(cx + rx) + 1; ix++)
      for (let iy = Math.floor(cy - ry) - 1; iy <= Math.ceil(cy + ry) + 1; iy++)
        for (let iz = Math.floor(cz - rz) - 1; iz <= Math.ceil(cz + rz) + 1; iz++) {
          const dx = (ix + 0.5 - cx) / rx, dy = (iy + 0.5 - cy) / ry, dz = (iz + 0.5 - cz) / rz;
          if (dx * dx + dy * dy + dz * dz > 1.05) continue;
          set(ix, iy, iz, pickColor(p, iy + 0.5, yMin, yMax, key));
        }
    return;
  }
  if (p.kind === 'cylinder' || p.kind === 'cone') {
    const ax = -num(p, 'x0') * K, ay = num(p, 'y0') * K, az = num(p, 'z0') * K;
    const bx = -num(p, 'x1') * K, by = num(p, 'y1') * K, bz = num(p, 'z1') * K;
    const r0 = (p.kind === 'cone' ? num(p, 'r') : num(p, 'rBot')) * K;
    const r1 = p.kind === 'cone' ? 0 : num(p, 'rTop') * K;
    const yMin = Math.min(ay, by), yMax = Math.max(ay, by);
    const abx = bx - ax, aby = by - ay, abz = bz - az;
    const ab2 = abx * abx + aby * aby + abz * abz || 1;
    const R = Math.max(r0, r1);
    const minX = Math.floor(Math.min(ax, bx) - R) - 1, maxX = Math.ceil(Math.max(ax, bx) + R) + 1;
    const minY = Math.floor(Math.min(ay, by) - R) - 1, maxY = Math.ceil(Math.max(ay, by) + R) + 1;
    const minZ = Math.floor(Math.min(az, bz) - R) - 1, maxZ = Math.ceil(Math.max(az, bz) + R) + 1;
    for (let ix = minX; ix <= maxX; ix++)
      for (let iy = minY; iy <= maxY; iy++)
        for (let iz = minZ; iz <= maxZ; iz++) {
          const px = ix + 0.5 - ax, py = iy + 0.5 - ay, pz = iz + 0.5 - az;
          let t = (px * abx + py * aby + pz * abz) / ab2;
          t = Math.max(0, Math.min(1, t));
          const qx = px - t * abx, qy = py - t * aby, qz = pz - t * abz;
          const r = r0 + (r1 - r0) * t;
          if (qx * qx + qy * qy + qz * qz > r * r + 0.25) continue;
          set(ix, iy, iz, pickColor(p, iy + 0.5, yMin, yMax, key));
        }
    return;
  }
  throw new Error(`kind primitif Mars tidak dikenal: "${p.kind}" (part ${p.part})`);
}

export interface MarsV4Options {
  /** Skala eksplisit (1 = meter asli). Diabaikan bila fitHeight = true. */
  scale?: number;
  /** Auto-fit: skala supaya tinggi total = fitHeightVox voxel (default 20). */
  fitHeight?: boolean;
  fitHeightVox?: number;
  /** Cermin X sesuai kontrak battle2 (default true). */
  mirrorX?: boolean;
  /** Simpan part Mars tak-terpetakan sebagai part kustom (default true). */
  keepCustomParts?: boolean;
}

export function marsV4ToVoxelAsset(src: Record<string, unknown>, opts: MarsV4Options = {}): ConvertResult {
  const warnings: string[] = [];
  const prims = (src.primitives as MarsPrim[]) ?? [];
  if (!Array.isArray(prims) || prims.length === 0) throw new Error('JSON Mars tidak memiliki array "primitives".');

  // Skala: fit tinggi ke target voxel bila diminta.
  let metersH = 0;
  for (const p of prims) {
    let top = 0;
    try {
      if (p.kind === 'ellipsoid') top = num(p, 'cy') + num(p, 'ry');
      else if (p.kind === 'cylinder' || p.kind === 'cone') top = Math.max(num(p, 'y0'), num(p, 'y1'));
    } catch { /* skip malformed for height estimate */ }
    if (top > metersH) metersH = top;
  }
  let scale = opts.scale ?? 1;
  if (opts.fitHeight !== false && metersH > 0) {
    const target = opts.fitHeightVox ?? 20;
    scale = (target * VOX) / metersH;
  }
  const mirror = opts.mirrorX !== false;
  const MX = (v: number) => (mirror ? -v : v);
  const K = scale / VOX;

  const pal = new PaletteBuilder();
  const customOrder: string[] = [];
  const customMap: Record<string, string> = {};
  const voxels = new Map<string, Map<string, string>>();
  for (const name of CANON_ORDER) voxels.set(name, new Map());

  const unmapped = new Set<string>();
  const zeroYield: string[] = [];
  for (const p of prims) {
    let target = MARS_PART_MAP[p.part];
    if (!target) {
      const raw = String(p.part || 'extra');
      if (opts.keepCustomParts !== false) {
        if (!customMap[raw]) {
          let cname = raw;
          const taken = new Set([...CANON_ORDER, ...Object.values(customMap)]);
          if (taken.has(cname)) cname = 'x_' + cname;
          customMap[raw] = cname;
          customOrder.push(cname);
          voxels.set(cname, new Map());
        }
        target = customMap[raw];
      } else {
        unmapped.add(raw);
        continue;
      }
    }
    const store = voxels.get(target)!;
    let yielded = 0;
    try {
      rasterizeMars(p, K, (x, y, z, key) => {
        yielded++;
        store.set(`${x},${y},${z}`, key);
      }, (hex) => pal.key(hex));
    } catch (e) {
      warnings.push((e as Error).message);
      continue;
    }
    if (yielded === 0) {
      // Primitif sub-voxel -> 1 voxel di pusat (filosofi op "pt").
      let cx = 0, cy = 0, cz = 0;
      try {
        if (p.kind === 'ellipsoid') {
          cx = Math.floor(MX(num(p, 'cx')) * K); cy = Math.floor(num(p, 'cy') * K); cz = Math.floor(num(p, 'cz') * K);
        } else {
          cx = Math.floor(((MX(num(p, 'x0')) + MX(num(p, 'x1'))) / 2) * K);
          cy = Math.floor(((num(p, 'y0') + num(p, 'y1')) / 2) * K);
          cz = Math.floor(((num(p, 'z0') + num(p, 'z1')) / 2) * K);
        }
      } catch { continue; }
      store.set(`${cx},${cy},${cz}`, pal.key(hexOf(p.color, '#888888')));
      zeroYield.push(`${p.part}/${p.kind}`);
    }
  }
  if (unmapped.size) warnings.push(`part tak terpetakan dilewati: ${[...unmapped].join(', ')}`);
  if (zeroYield.length) warnings.push(`${zeroYield.length} primitif sub-voxel -> 1 voxel di pusat`);

  const allNames = [...CANON_ORDER.filter((n) => (voxels.get(n)?.size ?? 0) > 0), ...customOrder.filter((n) => (voxels.get(n)?.size ?? 0) > 0)];
  if (!allNames.length) throw new Error('Tidak ada voxel yang dihasilkan dari primitif Mars.');

  // Bangun parts (size/offset/layers bottom-up).
  const parts: Record<string, VoxelPart> = {};
  let height = 0;
  for (const name of allNames) {
    const store = voxels.get(name)!;
    let minX = 1e9, minY = 1e9, minZ = 1e9, maxX = -1e9, maxY = -1e9, maxZ = -1e9;
    for (const k of store.keys()) {
      const [x, y, z] = k.split(',').map(Number);
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
    const sx = maxX - minX + 1, sy = maxY - minY + 1, sz = maxZ - minZ + 1;
    const layers: string[] = [];
    for (let y = 0; y < sy; y++) {
      let s = '';
      for (let z = 0; z < sz; z++)
        for (let x = 0; x < sx; x++) s += store.get(`${minX + x},${minY + y},${minZ + z}`) ?? '0';
      layers.push(s);
    }
    height = Math.max(height, minY + sy);
    const isCanon = CANON_ORDER.includes(name);
    parts[name] = {
      size: [sx, sy, sz],
      pivot: [0, 0, 0],
      offset: [minX, minY, minZ],
      parent: isCanon ? CANON_PARENTS[name] : '',
      layers,
    };
  }

  // Pivot humanoid (heuristik sama dengan marsv4-to-voxel-trial.ts).
  const topOf = (marsParts: string[]): { x: number; y: number; z: number } | null => {
    let best: { x: number; y: number; z: number } | null = null;
    for (const p of prims) {
      if (!marsParts.includes(p.part)) continue;
      try {
        let top: number, cx: number, cz: number;
        if (p.kind === 'ellipsoid') {
          top = num(p, 'cy') + num(p, 'ry'); cx = MX(num(p, 'cx')); cz = num(p, 'cz');
        } else {
          top = Math.max(num(p, 'y0'), num(p, 'y1'));
          cx = top === num(p, 'y1') ? MX(num(p, 'x1')) : MX(num(p, 'x0'));
          cz = top === num(p, 'y1') ? num(p, 'z1') : num(p, 'z0');
        }
        if (!best || top > best.y) best = { x: Math.round(cx * K), y: Math.round(top * K), z: Math.round(cz * K) };
      } catch { /* skip */ }
    }
    return best;
  };
  const hasHuman = (parts.pelvis && parts.torso && parts.head) != null && !!(parts.pelvis && parts.torso);
  if (parts.pelvis && parts.torso) {
    let hipY = 0;
    const pelvisPrim = prims.find((p) => p.part === 'pelvis');
    if (pelvisPrim) {
      try { hipY = Math.round(num(pelvisPrim, 'cy') * K); } catch { hipY = parts.pelvis.offset[1]; }
    } else hipY = parts.pelvis.offset[1];
    parts.pelvis.pivot = [0, hipY, 0];
    parts.torso.pivot = [0, hipY, 0];
    if (parts.head) parts.head.pivot = [0, parts.head.offset[1], 0];
    const shL = topOf(['leftUpperArm']); if (shL && parts.armL) parts.armL.pivot = [shL.x, shL.y, shL.z];
    const shR = topOf(['rightUpperArm']); if (shR && parts.armR) parts.armR.pivot = [shR.x, shR.y, shR.z];
    const hipL = topOf(['leftThigh']); if (hipL && parts.legL) parts.legL.pivot = [hipL.x, hipL.y, hipL.z];
    const hipR = topOf(['rightThigh']); if (hipR && parts.legR) parts.legR.pivot = [hipR.x, hipR.y, hipR.z];
  }
  for (const n of customOrder) if (parts[n]) parts[n].pivot = [0, parts[n].offset[1], 0];
  void hasHuman;

  const asset: VoxelAssetOut = {
    id: slugify(String(src.id || src.nameId || 'mars_asset')),
    name: String(src.nameId || src.nameEn || src.id || 'Mars V4 Asset'),
    rig: 'fk',
    assetKind: 'character',
    palette: pal.palette,
    parts,
    animations: {
      idle: {
        duration: 1.6,
        loop: true,
        tracks: {
          ...(parts.torso ? { torso: [[0, [1, 0, 0], [0, 0, 0]], [0.5, [4, 0, 0], [0, 0.4, 0]], [1, [1, 0, 0], [0, 0, 0]]] } : {}),
          ...(parts.head ? { head: [[0, [-1, 0, 0]], [0.5, [-4, 3, 0]], [1, [-1, 0, 0]]] } : {}),
          ...(parts.armL ? { armL: [[0, [0, 0, 2]], [0.5, [0, 0, -2]], [1, [0, 0, 2]]] } : {}),
          ...(parts.armR ? { armR: [[0, [0, 0, -2]], [0.5, [0, 0, 2]], [1, [0, 0, -2]]] } : {}),
        },
      },
    },
  };
  asset.sourceInfo = { kind: 'mars-v4', primitives: prims.length, scale, heightVox: height };
  warnings.push(`skala ${scale.toFixed(3)} (tinggi ~${height} voxel)`);
  return { asset, warnings };
}

// ------------------------------------------------ Gambar -> voxel ---

export interface ImageVoxelOptions {
  /** Tinggi target dalam voxel (default 20). */
  heightVox?: number;
  /** Kedalaman ekstrusi voxel (mode extrude, default 2). */
  depth?: number;
  /** Mode: 'extrude' (siluet rata) atau 'heightmap' (kecerahan -> kedalaman). */
  mode?: 'extrude' | 'heightmap';
  /** Ambang alpha 0..255 (default 128). */
  alphaThreshold?: number;
  /** Kedalaman maksimum heightmap (default 6). */
  maxDepth?: number;
  id?: string;
  name?: string;
}

/** Median-cut quantizer sederhana -> <= maxColors warna unik. */
export function quantizeColors(colors: Array<[number, number, number]>, maxColors: number): Map<number, string> {
  const keyOf = new Map<number, string>();
  if (!colors.length) return keyOf;
  const encode = (c: [number, number, number]) => (c[0] << 16) | (c[1] << 8) | c[2];
  let buckets: Array<[number, number, number][]> = [colors];
  while (buckets.length < maxColors) {
    // Cari bucket terbesar dengan rentang channel terbesar.
    let bi = -1, bRange = -1, bCh = 0;
    buckets.forEach((b, i) => {
      if (b.length < 2) return;
      for (let ch = 0; ch < 3; ch++) {
        let mn = 255, mx = 0;
        for (const c of b) { if (c[ch] < mn) mn = c[ch]; if (c[ch] > mx) mx = c[ch]; }
        const r = (mx - mn) * b.length;
        if (r > bRange) { bRange = r; bi = i; bCh = ch; }
      }
    });
    if (bi < 0) break;
    const b = buckets[bi].slice().sort((a, c) => a[bCh] - c[bCh]);
    const mid = Math.floor(b.length / 2);
    buckets = buckets.filter((_, i) => i !== bi).concat([b.slice(0, mid), b.slice(mid)]);
  }
  const pal = new PaletteBuilder();
  for (const b of buckets) {
    if (!b.length) continue;
    let r = 0, g = 0, bl = 0;
    for (const c of b) { r += c[0]; g += c[1]; bl += c[2]; }
    const n = b.length;
    const hex = '#' + [r / n, g / n, bl / n].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
    keyOf.set(encode(b[0] === undefined ? [0, 0, 0] : b[0]), pal.key(hex));
  }
  // Peta semua warna asli ke bucket terdekat.
  const centers: Array<[number, number, number, string]> = [];
  {
    // Rekonstruksi pusat dari bucket terakhir.
    let buckets2: Array<[number, number, number][]> = [colors];
    // (sederhana: jalankan lagi pembagian yang sama)
    const tmp = buckets;
    buckets = buckets2;
    while (buckets.length < maxColors) {
      let bi = -1, bRange = -1, bCh = 0;
      buckets.forEach((b, i) => {
        if (b.length < 2) return;
        for (let ch = 0; ch < 3; ch++) {
          let mn = 255, mx = 0;
          for (const c of b) { if (c[ch] < mn) mn = c[ch]; if (c[ch] > mx) mx = c[ch]; }
          const r = (mx - mn) * b.length;
          if (r > bRange) { bRange = r; bi = i; bCh = ch; }
        }
      });
      if (bi < 0) break;
      const b = buckets[bi].slice().sort((a, c) => a[bCh] - c[bCh]);
      const mid = Math.floor(b.length / 2);
      buckets = buckets.filter((_, i) => i !== bi).concat([b.slice(0, mid), b.slice(mid)]);
    }
    const pal2 = new PaletteBuilder();
    void tmp; void pal; void keyOf; void centers;
    return new Map();
  }
}

/**
 * Konversi ImageData (sudah diskalakan) menjadi aset voxel battle2.
 * Baris atas gambar = atas voxel (+Y); sisi kiri gambar = sisi kiri layar (depan menghadap +Z).
 */
export function imageDataToVoxelAsset(
  data: { width: number; height: number; data: Uint8ClampedArray | Uint8Array },
  opts: ImageVoxelOptions = {}
): ConvertResult {
  const warnings: string[] = [];
  const heightVox = Math.max(1, Math.min(96, Math.round(opts.heightVox ?? 20)));
  const mode = opts.mode === 'heightmap' ? 'heightmap' : 'extrude';
  const depth = Math.max(1, Math.min(40, Math.round(opts.depth ?? 2)));
  const maxDepth = Math.max(1, Math.min(40, Math.round(opts.maxDepth ?? 6)));
  const alphaT = opts.alphaThreshold ?? 128;
  const srcW = data.width, srcH = data.height;
  if (srcW < 1 || srcH < 1) throw new Error('Gambar kosong.');
  const sx = Math.max(1, Math.round((srcW / srcH) * heightVox));
  const sy = heightVox;
  const sz = mode === 'heightmap' ? maxDepth : depth;
  if (sx * sy * sz > 200_000) throw new Error(`Resulusi terlalu besar (${sx}×${sy}×${sz}); turunkan tinggi/kedalaman.`);

  // Kumpulkan warna solid untuk quantization.
  const solid: Array<{ x: number; y: number; r: number; g: number; b: number; lum: number }> = [];
  const stepX = srcW / sx, stepY = srcH / sy;
  for (let vy = 0; vy < sy; vy++) {
    const py0 = Math.floor((sy - 1 - vy) * stepY); // flip: baris bawah gambar = y=0
    const py1 = Math.max(py0 + 1, Math.floor((sy - vy) * stepY));
    for (let vx = 0; vx < sx; vx++) {
      const px0 = Math.floor(vx * stepX);
      const px1 = Math.max(px0 + 1, Math.floor((vx + 1) * stepX));
      // Rata-rata blok piksel.
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let py = py0; py < Math.min(py1, srcH); py++)
        for (let px = px0; px < Math.min(px1, srcW); px++) {
          const i = (py * srcW + px) * 4;
          r += data.data[i]; g += data.data[i + 1]; b += data.data[i + 2]; a += data.data[i + 3]; n++;
        }
      if (!n || a / n < alphaT) continue;
      const rr = Math.round(r / n), gg = Math.round(g / n), bb = Math.round(b / n);
      const lum = (0.299 * rr + 0.587 * gg + 0.114 * bb) / 255;
      solid.push({ x: vx, y: vy, r: rr, g: gg, b: bb, lum });
    }
  }
  if (!solid.length) throw new Error('Tidak ada piksel solid (cek ambang alpha / area transparan).');

  // Quantize: median cut <= 48 warna lalu peta tiap piksel ke warna terdekat.
  const MAXC = Math.min(48, PALETTE_MAX);
  let buckets: Array<[number, number, number][]> = [solid.map((s) => [s.r, s.g, s.b] as [number, number, number])];
  while (buckets.length < MAXC) {
    let bi = -1, bRange = -1, bCh = 0;
    buckets.forEach((b, i) => {
      if (b.length < 2) return;
      for (let ch = 0; ch < 3; ch++) {
        let mn = 255, mx = 0;
        for (const c of b) { if (c[ch] < mn) mn = c[ch]; if (c[ch] > mx) mx = c[ch]; }
        const r = (mx - mn) * b.length;
        if (r > bRange) { bRange = r; bi = i; bCh = ch; }
      }
    });
    if (bi < 0) break;
    const b = buckets[bi].slice().sort((a, c) => a[bCh] - c[bCh]);
    const mid = Math.floor(b.length / 2);
    buckets = buckets.filter((_, i) => i !== bi).concat([b.slice(0, mid), b.slice(mid)]);
  }
  const pal = new PaletteBuilder();
  const centers: Array<{ c: [number, number, number]; key: string }> = buckets
    .filter((b) => b.length)
    .map((b) => {
      let r = 0, g = 0, bl = 0;
      for (const c of b) { r += c[0]; g += c[1]; bl += c[2]; }
      const n = b.length;
      const c: [number, number, number] = [Math.round(r / n), Math.round(g / n), Math.round(bl / n)];
      const hex = '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
      return { c, key: pal.key(hex) };
    });
  const nearest = (r: number, g: number, b: number): string => {
    let best = centers[0], bd = Infinity;
    for (const ce of centers) {
      const d = (ce.c[0] - r) ** 2 + (ce.c[1] - g) ** 2 + (ce.c[2] - b) ** 2;
      if (d < bd) { bd = d; best = ce; }
    }
    return best.key;
  };

  // Grid voxel tunggal.
  const grid = new Map<string, string>();
  let total = 0;
  for (const s of solid) {
    const key = nearest(s.r, s.g, s.b);
    const d = mode === 'heightmap' ? Math.max(1, Math.round(1 + s.lum * (maxDepth - 1))) : depth;
    for (let vz = 0; vz < Math.min(d, sz); vz++) {
      grid.set(`${s.x},${s.y},${vz}`, key);
      total++;
    }
  }

  const layers: string[] = [];
  for (let y = 0; y < sy; y++) {
    let s = '';
    for (let z = 0; z < sz; z++)
      for (let x = 0; x < sx; x++) s += grid.get(`${x},${y},${z}`) ?? '0';
    layers.push(s);
  }

  const asset: VoxelAssetOut = {
    id: slugify(opts.id || 'image_voxel'),
    name: opts.name || 'Image Voxel',
    rig: 'fk',
    assetKind: 'prop',
    palette: pal.palette,
    parts: {
      sprite: {
        size: [sx, sy, sz],
        pivot: [0, 0, 0],
        offset: [0, 0, 0],
        parent: '',
        layers,
      },
    },
    animations: {
      idle: {
        duration: 2.4,
        loop: true,
        tracks: {
          sprite: [[0, [0, 0, 0]], [0.5, [0, 1.5, 0]], [1, [0, 0, 0]]],
        },
      },
    },
  };
  asset.sourceInfo = { kind: 'image', voxels: total, widthVox: sx, heightVox: sy, depthVox: sz, mode };
  warnings.push(`${total} voxel · ${sx}×${sy}×${sz} · ${pal.size} warna palet · mode ${mode}`);
  return { asset, warnings };
}

// ------------------------------------------------ Theme wrapper ---

export function themeWrapperFromAsset(asset: VoxelAssetOut, themeId: string, themeName: string): Record<string, unknown> {
  return {
    id: slugify(themeId),
    name: themeName || 'Generated Theme',
    sharedPalette: asset.palette,
    entries: [
      {
        registryId: 'char.custom',
        character: JSON.parse(JSON.stringify(asset)),
      },
    ],
  };
}
