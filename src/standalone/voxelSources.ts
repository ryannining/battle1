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
import { expandDustforgeToForgeV4, isDustforgeAsset } from './svgCadExpand';
import { resolveV4Texture, sampleV4ProceduralAlbedo } from './v4ProceduralTex';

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

/**
 * Asset-level physical scale stored in a V4 JSON (`voxelScale`, default 1).
 * The voxelizer multiplies its meter->voxel factor by this value, so
 * `voxelScale: 2` produces an asset twice as large (2× voxels at 10 cm/voxel).
 */
export function v4AssetScale(src: Record<string, unknown> | null | undefined): number {
  const raw = src?.voxelScale;
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw.replace(',', '.')) : 1;
  if (!Number.isFinite(n) || n <= 0) return 1;
  return Math.max(0.1, Math.min(8, n));
}

class PaletteBuilder {
  palette: Record<string, string> = {};
  private keyOf = new Map<string, string>();
  private rgbCache = new Map<string, [number, number, number]>();
  key(hex: string): string {
    let k = this.keyOf.get(hex);
    if (!k) {
      if (this.keyOf.size >= PALETTE_MAX) {
        // Palet penuh: SNAP ke warna palet terdekat (jauh lebih baik daripada
        // gagal total — aset V4 ber-gradient bisa >61 warna unik, mis. bengkel
        // 265 part). DeltaEuclidean sRGB; hasil visual hampir tak terbedakan.
        const [r, g, b] = this.rgb(hex);
        let bestKey = PALETTE_KEYS[0];
        let bestD = Infinity;
        for (const [pk, ph] of this.keyOf) {
          const [pr, pg, pb] = this.rgb(ph);
          const dr = r - pr, dg = g - pg, db = b - pb;
          const d = dr * dr * 3 + dg * dg * 6 + db * db * 2;
          if (d < bestD) { bestD = d; bestKey = pk; }
        }
        this.keyOf.set(hex, bestKey);
        return bestKey;
      }
      k = PALETTE_KEYS[this.keyOf.size];
      this.keyOf.set(hex, k);
      this.palette[k] = hex;
    }
    return k;
  }
  private rgb(hex: string): [number, number, number] {
    const hit = this.rgbCache.get(hex);
    if (hit) return hit;
    const v: [number, number, number] = [
      parseInt(hex.slice(1, 3), 16) || 0,
      parseInt(hex.slice(3, 5), 16) || 0,
      parseInt(hex.slice(5, 7), 16) || 0,
    ];
    this.rgbCache.set(hex, v);
    return v;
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
  // Nama kanonik yang ditulis langsung oleh authoring Mars/forge: identitas,
  // jangan sampai jatuh ke part kustom `x_*` (hierarki & pivot humanoid hilang).
  armL: 'armL',
  forearmL: 'forearmL',
  armR: 'armR',
  forearmR: 'forearmR',
  legL: 'legL',
  shinL: 'shinL',
  legR: 'legR',
  shinR: 'shinR',
  weaponR: 'weaponR',
  weaponEx: 'weaponEx',
  shieldL: 'shieldL',
};

const CANON_PARENTS: Record<string, string> = {
  pelvis: '',
  torso: 'pelvis',
  head: 'torso',
  armL: 'torso',
  forearmL: 'armL',
  armR: 'torso',
  forearmR: 'armR',
  weaponR: 'forearmR',
  weaponEx: 'weaponR',
  shieldL: 'forearmL',
  backpack: 'torso',
  wingL: 'torso',
  wingR: 'torso',
  legL: 'pelvis',
  shinL: 'legL',
  legR: 'pelvis',
  shinR: 'legR',
};
const CANON_ORDER = ['pelvis', 'torso', 'head', 'armL', 'forearmL', 'armR', 'forearmR', 'legL', 'shinL', 'legR', 'shinR', 'weaponR', 'shieldL'];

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

/** Opacity/density/dither part (0..1) -> angka alpha, atau null bila solid/tidak diisi. */
function parseDitherAlpha(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(1, n));
}

/**
 * Hash 3D deterministik untuk dither / perforasi part semi-transparan
 * (kanopi daun, semak, asap, kaca, perisai). Koordinat grid lokal/aligned
 * `(ix, iy, iz)` membuat pola stabil antar-bake dan antar-rotasi.
 * Alpha >= 0.995 berarti solid (selalu lolos).
 */
function ditherKeeps(ix: number, iy: number, iz: number, alpha: number): boolean {
  if (alpha >= 0.995) return true;
  let h = ((ix * 73856093) ^ (iy * 19349663) ^ (iz * 83492791)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0;
  const thresh = ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  return thresh < alpha;
}

function* rasterizeMars(
  p: MarsPrim,
  K: number,
  set: (x: number, y: number, z: number, key: string) => void,
  key: (hex: string) => string,
  prog: { voxelsDone: number },
): Generator<void, void, void> {
  // Fase 1: penghitung kunjungan + waktu yield terakhir (generator).
  let voxVisited = 0;
  let lastYieldVox = 0;
  let lastYieldAt = performance.now();
  if (p.kind === 'ellipsoid') {
    const cx = -num(p, 'cx') * K, cy = num(p, 'cy') * K, cz = num(p, 'cz') * K;
    const rx = Math.max(num(p, 'rx') * K, 1e-6), ry = Math.max(num(p, 'ry') * K, 1e-6), rz = Math.max(num(p, 'rz') * K, 1e-6);
    const yMin = cy - ry, yMax = cy + ry;
    for (let ix = Math.floor(cx - rx) - 1; ix <= Math.ceil(cx + rx) + 1; ix++)
      for (let iy = Math.floor(cy - ry) - 1; iy <= Math.ceil(cy + ry) + 1; iy++)
        for (let iz = Math.floor(cz - rz) - 1; iz <= Math.ceil(cz + rz) + 1; iz++) {
          if ((++voxVisited & 1023) === 0) {
            const now = performance.now();
            if (now - lastYieldAt >= 50) {
              lastYieldAt = now;
              prog.voxelsDone += voxVisited - lastYieldVox;
              lastYieldVox = voxVisited;
              yield;
            }
          }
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
          if ((++voxVisited & 1023) === 0) {
            const now = performance.now();
            if (now - lastYieldAt >= 50) {
              lastYieldAt = now;
              prog.voxelsDone += voxVisited - lastYieldVox;
              lastYieldVox = voxVisited;
              yield;
            }
          }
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

/**
 * Resolusi konvensi cermin X untuk sumber V4. Urutan prioritas:
 * 1. `opts.mirrorX` — niat eksplisit pemanggil (mis. checkbox "Cermin X" standalone).
 * 2. Field `mirrorX` di JSON sumber (disematkan oleh export standalone).
 * 3. Default: TANPA cermin (false) untuk semua format — file aset sudah
 *    benar kiri/kanannya (Ryan 26 Des). Cermin hanya dipakai bila field
 *    `mirrorX: true` atau opts pemanggil memintanya.
 */
export function resolveV4MirrorX(
  src: Record<string, unknown> | null | undefined,
  optsMirrorX?: boolean,
): boolean {
  if (typeof optsMirrorX === 'boolean') return optsMirrorX;
  if (src && typeof src === 'object') {
    if (typeof src.mirrorX === 'boolean') return src.mirrorX;
    const sv = typeof src.schemaVersion === 'string' ? (src.schemaVersion as string).toLowerCase() : '';
    if (sv.includes('mars-poly-v4')) return false;
    if (!Array.isArray(src.parts) && Array.isArray(src.primitives) && (src.primitives as unknown[]).length > 0) return false;
  }
  return false;
}

export interface MarsV4Options {
  /** Skala eksplisit (1 = meter asli). Diabaikan bila fitHeight = true. */
  scale?: number;
  /** Auto-fit: skala supaya tinggi total = fitHeightVox voxel (default 20). */
  fitHeight?: boolean;
  fitHeightVox?: number;
  /** Ukuran 1 voxel dalam cm (mis. 10 = standar battle2). Menimpa fitHeight bila diisi. */
  voxelCm?: number;
  /** Paksa cermin X (true) atau tanpa cermin (false). Kosong = field `mirrorX` sumber, lalu default per-format (resolveV4MirrorX). */
  mirrorX?: boolean;
  /** Simpan part Mars tak-terpetakan sebagai part kustom (default true). */
  keepCustomParts?: boolean;
  /** Override global opacity dither 0..1 untuk semua primitif (menimpa opacity/density/dither per-part). */
  opacity?: number;
  /** Lapisan voxel terbawah yang dibuang pada flora besar (default 2; 0 = jangan crop). */
  floraCropVox?: number;
}

function* marsV4ToVoxelAssetGen(
  rawSrc: Record<string, unknown>,
  opts: MarsV4Options = {},
): Generator<VoxelProgress, ConvertResult, void> {
  const warnings: string[] = [];
  // primitives[] dengan kind gaya forge (box/beveledBox/lathe/tube/…) = asset
  // dustforge: delegasikan ke converter forge — converter Mars hanya kenal kind
  // Mars murni (cylinder/cone/ellipsoid) dan akan MEMBUANG part forge-style.
  if (isDustforgeAsset(rawSrc)) {
    return yield* forgeMeshV4ToVoxelAssetGen(expandDustforgeToForgeV4(rawSrc), opts as ForgeMeshV4Options);
  }
  // Grounding post-process sebelum rasterisasi (flora/bangunan/karakter/fauna darat,
  // kecuali drone/burung/pesawat/fx/senjata).
  const src = groundV4Source(rawSrc);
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
  let K: number;
  if (opts.voxelCm !== undefined) {
    // Ukuran voxel eksplisit: K = meter -> voxel = 1 / ukuranVoxelMeter.
    K = 1 / (opts.voxelCm / 100);
    void scale;
  } else {
    if (opts.fitHeight !== false && metersH > 0) {
      const target = opts.fitHeightVox ?? 20;
      scale = (target * VOX) / metersH;
    }
    K = scale / VOX;
  }
  // `voxelScale` in the V4 JSON scales the whole asset (2 = twice as large).
  K *= v4AssetScale(src);
  const mirror = resolveV4MirrorX(src, opts.mirrorX);
  const MX = (v: number) => (mirror ? -v : v);

  const pal = new PaletteBuilder();
  const customOrder: string[] = [];
  const customMap: Record<string, string> = {};
  const voxels = new Map<string, Map<string, string>>();
  for (const name of CANON_ORDER) voxels.set(name, new Map());

  const unmapped = new Set<string>();
  const zeroYield: string[] = [];
  // Fase 1: progress kumulatif untuk rasterizeMars.
  const prog = { voxelsDone: 0 };
  for (let pi = 0; pi < prims.length; pi++) {
    const p = prims[pi];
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
    const opacityOverride = parseDitherAlpha(opts.opacity);
    const partAlpha = opacityOverride ?? parseDitherAlpha(p.opacity ?? p.density ?? p.dither);
    let shapeYielded = 0;
    try {
      for (const _ of rasterizeMars(p, K, (x, y, z, key) => {
        shapeYielded++;
        if (partAlpha !== null && !ditherKeeps(x, y, z, partAlpha)) return;
        store.set(`${x},${y},${z}`, key);
      }, (hex) => pal.key(hex), prog)) {
        yield { partIndex: pi, partCount: prims.length, voxelsDone: prog.voxelsDone };
      }
    } catch (e) {
      warnings.push((e as Error).message);
      continue;
    }
    if (shapeYielded === 0) {
      // Primitif sub-voxel -> 1 voxel di pusat (filosofi op "pt"), tetap hormati dither.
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
      if (partAlpha === null || ditherKeeps(cx, cy, cz, partAlpha)) {
        store.set(`${cx},${cy},${cz}`, pal.key(hexOf(p.color, '#888888')));
        zeroYield.push(`${p.part}/${p.kind}`);
      }
    }
  }
  if (unmapped.size) warnings.push(`part tak terpetakan dilewati: ${[...unmapped].join(', ')}`);
  if (zeroYield.length) warnings.push(`${zeroYield.length} primitif sub-voxel -> 1 voxel di pusat`);

  const grounding = postProcessV4VoxelGrids(voxels, src, opts.floraCropVox ?? 2);
  if (grounding.croppedLayers > 0 || grounding.shiftY !== 0) {
    warnings.push(`grounding: ${grounding.croppedLayers > 0 ? `crop ${grounding.croppedLayers} vox bawah, ` : ''}geser Y ${grounding.shiftY} vox`);
  }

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
    // Backpack/sayap bukan bagian CANON_ORDER tapi tetap punya parent kanonik
    // (torso); tanpa ini ikut tertinggal saat torso beranimasi.
    parts[name] = {
      size: [sx, sy, sz],
      pivot: [0, 0, 0],
      offset: [minX, minY, minZ],
      parent: CANON_PARENTS[name] ?? '',
      layers,
    };
  }

  // Hirarki part eksplisit dari battleforge (partParents: nama part V4 ->
  // nama part V4 induk). Tanpa link, parent tetap kanonik (CANON_PARENTS) —
  // output converter identik dengan sebelumnya. Link hanya dipakai bila
  // anak + induknya sama-sama ada sebagai part voxel, bukan diri sendiri,
  // dan tidak membentuk siklus (dicek dengan menelusuri rantai parent).
  const partParentsRaw = src.partParents as Record<string, unknown> | undefined;
  if (partParentsRaw && typeof partParentsRaw === 'object') {
    const voxelNameOf = (rawPart: string): string | undefined =>
      MARS_PART_MAP[rawPart] ?? customMap[rawPart];
    const createsCycle = (child: string, parent: string): boolean => {
      let cur: string | undefined = parent;
      const seen = new Set<string>();
      while (cur) {
        if (cur === child || seen.has(cur)) return true;
        seen.add(cur);
        cur = parts[cur]?.parent || undefined;
      }
      return false;
    };
    for (const [rawChild, rawParent] of Object.entries(partParentsRaw)) {
      if (typeof rawParent !== 'string') continue;
      const child = voxelNameOf(rawChild);
      const parent = voxelNameOf(rawParent);
      if (!child || !parent || !parts[child] || !parts[parent]) {
        warnings.push(`partParents dilewati: "${rawChild}" -> "${rawParent}" (part tidak ada)`);
        continue;
      }
      if (child === parent || createsCycle(child, parent)) {
        warnings.push(`partParents dilewati: "${rawChild}" -> "${rawParent}" (siklus)`);
        continue;
      }
      parts[child].parent = parent;
    }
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
        if (!best || top > best.y) best = { x: Math.round(cx * K), y: Math.round(top * K) + grounding.shiftY, z: Math.round(cz * K) };
      } catch { /* skip */ }
    }
    return best;
  };
  const hasHuman = (parts.pelvis && parts.torso && parts.head) != null && !!(parts.pelvis && parts.torso);
  if (parts.pelvis && parts.torso) {
    let hipY = 0;
    const pelvisPrim = prims.find((p) => p.part === 'pelvis');
    if (pelvisPrim) {
      try { hipY = Math.round(num(pelvisPrim, 'cy') * K) + grounding.shiftY; } catch { hipY = parts.pelvis.offset[1]; }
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

  const presetAnims = buildRigPresetAnims('auto', parts, opts);
  // Ambil animasi keyframe dari file (customAnimations) dan timpa preset stok,
  // sehingga gerakan attack/slash/thrust mengikuti file sumber.
  const marsVoxelM = K > 0 ? 1 / K : VOX;
  let marsHMin = Infinity, marsHMax = -Infinity;
  for (const p of prims) {
    try {
      const k = p.kind;
      if (k === 'ellipsoid') {
        marsHMin = Math.min(marsHMin, num(p, 'cy') - num(p, 'ry'));
        marsHMax = Math.max(marsHMax, num(p, 'cy') + num(p, 'ry'));
      } else if (k === 'cylinder' || k === 'cone') {
        marsHMin = Math.min(marsHMin, num(p, 'y0'), num(p, 'y1'));
        marsHMax = Math.max(marsHMax, num(p, 'y0'), num(p, 'y1'));
      }
    } catch { /* skip */ }
  }
  const pelP = parts.pelvis?.pivot;
  const customClips = convertCustomKeyframeAnimations(
    src.customAnimations,
    {},
    parts,
    marsVoxelM,
    mirror,
    warnings,
    {
      source: 'mars',
      rootPivotMeters: pelP ? [pelP[0] * marsVoxelM, pelP[1] * marsVoxelM, pelP[2] * marsVoxelM] : undefined,
      heightMeters: Number.isFinite(marsHMax - marsHMin) ? marsHMax - marsHMin : undefined,
    },
  );
  const animations = { ...presetAnims, ...customClips };
  const asset: VoxelAssetOut = {
    id: slugify(String(src.id || src.nameId || 'mars_asset')),
    name: String(src.nameId || src.nameEn || src.id || 'Mars V4 Asset'),
    rig: 'fk',
    assetKind: 'character',
    palette: pal.palette,
    parts,
    animations,
  };
  asset.sourceInfo = {
    kind: 'mars-v4',
    primitives: prims.length,
    scale,
    heightVox: height,
    clips: Object.keys(customClips),
    presets: Object.keys(presetAnims).filter((k) => !customClips[k]),
    ...(grounding.croppedLayers || grounding.shiftY ? { grounding } : {}),
  };
  warnings.push(`skala ${scale.toFixed(3)} (tinggi ~${height} voxel)`);
  warnings.push(`preset ${detectRigPreset(Object.keys(parts))}: ${Object.keys(presetAnims).join(',')}`);
  return { asset, warnings };
}

/** Driver sync (perilaku lama): jalankan generator sampai selesai tanpa jeda. */
export function marsV4ToVoxelAsset(
  rawSrc: Record<string, unknown>,
  opts: MarsV4Options = {},
): ConvertResult {
  const gen = marsV4ToVoxelAssetGen(rawSrc, opts);
  let r = gen.next();
  while (!r.done) r = gen.next();
  return r.value;
}

/** Driver async bertahap (Fase 1): sama persis dengan versi sync, tapi yield ke browser. */
export async function marsV4ToVoxelAssetAsync(
  rawSrc: Record<string, unknown>,
  opts: MarsV4Options & { onProgress?: (p: VoxelProgress) => void } = {},
): Promise<ConvertResult> {
  const { onProgress, ...rest } = opts;
  const gen = marsV4ToVoxelAssetGen(rawSrc, rest);
  let r = gen.next();
  while (!r.done) {
    onProgress?.(r.value);
    await new Promise<void>((res) => setTimeout(res, 0));
    r = gen.next();
  }
  return r.value;
}

// ------------------------------------------- forge-mesh-v4 -> voxel ---

export type CombatKind = 'sword' | 'spear' | 'bow' | 'pistol' | 'rifle' | 'unarmed';

export interface ForgeMeshV4Options {
  scale?: number;
  fitHeight?: boolean;
  fitHeightVox?: number;
  /** Ukuran 1 voxel dalam cm (mis. 10 = standar battle2). Menimpa fitHeight bila diisi. */
  voxelCm?: number;
  /** Volume offset dalam cm (-10 = mengecil/kurus, 0 = akurat sesuai V4, +10 = mengembang/gemuk). */
  volumeOffsetCm?: number;
  /** Ambang rasio sub-sample 3x3x3 (default 0.45). */
  fillThreshold?: number;
  /** Surface-only ala v4.html (26 Des): voxelisasi hanya cangkang permukaan
   *  (1 sample tengah + buang voxel interior). Dipakai jalur sprite UTUH
   *  (preview + bake) supaya secepat v4.html. Jalur RUNTUH tidak memakai ini
   *  (tetap volume-fill, interior dibutuhkan simulasi fraktur). Default false. */
  surfaceOnly?: boolean;
  /**
   * Triangle surface sampling ala voxelgenerator4.html (agen 68, 26 Des):
   * voxelisasi cangkang permukaan dengan men-sampling segitiga hasil
   * tessellasi (barycentric, tanpa cap 48), BUKAN iterasi bbox. Hanya aktif
   * bila `surfaceMesh: true` DAN `tessellatePart` diisi. Tessellator
   * di-inject dari voxel.ts — voxelSources TIDAK BOLEH mengimpor
   * v4MeshRenderer (circular import: v4MeshRenderer mengimpor voxelSources).
   * Bila tessellasi satu part gagal, part itu jatuh kembali ke jalur bbox.
   */
  surfaceMesh?: boolean;
  tessellatePart?: (p: Record<string, unknown>) => { pos: number[]; col: number[]; mat: number[] };
  /** Luruskan limb miring (armL/R, legL/R) ke sumbu vertikal saat voxelisasi + kembalikan sudutnya di track FK (default true). */
  straightenLimbs?: boolean;
  /** Straighten SEMUA part group miring via matrix OBB/PCA (A = world->straight,
   *  A⁻¹ = base rotation FK di track). Untuk model dengan part diagonal panjang
   *  (pedang, tombak, panel miring) supaya voxelize tanpa stair-stepping. */
  straightenParts?: boolean;
  /** Gaya senjata bawaan untuk stok animasi attack/rest humanoid. */
  combatKind?: CombatKind;
  mirrorX?: boolean;
  keepCustomParts?: boolean;
  /** Override global opacity dither 0..1 untuk semua part (menimpa opacity/density/dither per-part). */
  opacity?: number;
  /** Lapisan voxel terbawah yang dibuang pada flora besar (default 2; 0 = jangan crop). */
  floraCropVox?: number;
  /**
   * Greedy meshing (port voxelgenerator3 `meshFromVoxel`): setelah grid voxel
   * dibangun, gabungkan face se-warna se-plan jadi quad besar dan lampirkan
   * hasilnya di `asset.__greedyMesh` (runtime-only, tidak ikut serialisasi JSON).
   */
  greedyMesh?: boolean;
}

interface MeshPart {
  id?: string;
  part: string;
  kind: string;
  pos?: [number, number, number];
  rot?: [number, number, number];
  scale?: [number, number, number];
  color?: string;
  topColor?: string;
  botColor?: string;
  emissive?: boolean;
  emissiveIntensity?: number;
  [k: string]: unknown;
}

const mnum = (p: MeshPart, k: string, fallback?: number): number => {
  const v = p[k];
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (fallback !== undefined) return fallback;
  throw new Error(`part ${p.part}/${p.kind} kehilangan angka "${k}"`);
};

function eulerMat(rot: [number, number, number] | undefined): number[] {
  // THREE 'XYZ' (Battleforge `rot`): R = Rx * Ry * Rz
  const [rx, ry, rz] = rot && rot.length === 3 ? rot : [0, 0, 0];
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);
  // Rx
  const rxm = [1, 0, 0, 0, cx, -sx, 0, sx, cx];
  // Ry
  const rym = [cy, 0, sy, 0, 1, 0, -sy, 0, cy];
  // Rz
  const rzm = [cz, -sz, 0, sz, cz, 0, 0, 0, 1];
  const mul = (a: number[], b: number[]) => {
    const o: number[] = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      let v = 0;
      for (let k = 0; k < 3; k++) v += a[r * 3 + k] * b[k * 3 + c];
      o.push(v);
    }
    return o;
  };
  return mul(rxm, mul(rym, rzm));
}

/** Ekstraksi Euler (konvensi eulerMat: R = Rx * Ry * Rz) dari matriks rotasi. */
const matToEuler = (m: number[]): [number, number, number] => {
  const sy = Math.max(-1, Math.min(1, m[2])); // R02 = sin(ry)
  const ry = Math.asin(sy);
  if (Math.abs(sy) < 0.99999) {
    return [Math.atan2(-m[5], m[8]), ry, Math.atan2(-m[1], m[0])]; // rx = atan2(-R12,R22), rz = atan2(-R01,R00)
  }
  return [Math.atan2(m[3], m[4]) * (sy >= 0 ? 1 : -1), ry, 0]; // gimbal lock: rz = 0
};

/** Vektor eigen dominan via power iteration (kovarians 3x3 simetris). */
const principalAxis = (cov: number[]): [number, number, number] => {
  let v: [number, number, number] = [1, 0.37, 0.21];
  for (let i = 0; i < 48; i++) {
    const w = applyMat(cov as [number, number, number], v);
    const len = Math.hypot(w[0], w[1], w[2]) || 1;
    v = [w[0] / len, w[1] / len, w[2] / len];
  }
  return v;
};

/** Straighten part miring: PCA (OBB volume-minimum) — voxel lurus, tilt asli
 *  dikembalikan sebagai base rotation FK (matrix A, bukan rotasi data voxel). */
interface AlignTransform {
  pivotW: [number, number, number];
  Rfwd: number[]; // straight -> world
  invR: number[]; // world -> straight (= A)
  baseRotDeg: [number, number, number];
}

const buildPartAlign = (
  groups: Map<string, MeshPart[]>,
  mirror: boolean,
  K: number,
): Map<string, AlignTransform> => {
  const out = new Map<string, AlignTransform>();
  for (const [name, lps] of groups) {
    if (!lps.length) continue;
    // Sampel geometri group (world, mirror-adjusted): bounds corners + axis endpoints.
    const samples: Array<[number, number, number]> = [];
    const pushW = (p: MeshPart, lx: number, ly: number, lz: number) => {
      const pos = (Array.isArray(p.pos) ? p.pos : [0, 0, 0]) as [number, number, number];
      const R = eulerMat(p.rot);
      const s = Array.isArray(p.scale) ? p.scale : [1, 1, 1];
      const w = applyMat(R, [lx * (s[0] || 1), ly * (s[1] || 1), lz * (s[2] || 1)]);
      samples.push([(mirror ? -1 : 1) * (w[0] + pos[0]), w[1] + pos[1], w[2] + pos[2]]);
    };
    for (const p of lps) {
      if (p.kind === 'box' || p.kind === 'roundedBox' || p.kind === 'beveledBox') {
        // Dimensi asli box (setelah normalizeForgePart: w/h/d) — jangan pakai
        // bounds radial, kovarians PCA-nya meleset untuk part diagonal.
        const hw = (typeof p.w === 'number' ? p.w : 0.3) / 2;
        const hh = (typeof p.h === 'number' ? p.h : 0.3) / 2;
        const hd = (typeof p.d === 'number' ? p.d : 0.3) / 2;
        for (const cx of [-hw, hw]) for (const cy of [-hh, hh]) for (const cz of [-hd, hd]) pushW(p, cx, cy, cz);
        continue;
      }
      if ((p.kind === 'cylinder' || p.kind === 'cone') && p.y0 !== undefined && p.y1 !== undefined) {
        const mx = 0, mz = 0;
        pushW(p, (p.x0 as number) ?? mx, p.y0 as number, (p.z0 as number) ?? mz);
        pushW(p, (p.x1 as number) ?? mx, p.y1 as number, (p.z1 as number) ?? mz);
        pushW(p, ((p.x0 as number) ?? mx) * 0.5 + ((p.x1 as number) ?? mx) * 0.5, (p.y0 as number) * 0.5 + (p.y1 as number) * 0.5, ((p.z0 as number) ?? mz) * 0.5 + ((p.z1 as number) ?? mz) * 0.5);
        continue;
      }
      const b = meshPartLocalBounds(p, 0);
      for (const cx of [b.x0, b.x1]) for (const cy of [b.y0, b.y1]) for (const cz of [b.z0, b.z1]) pushW(p, cx, cy, cz);
    }
    if (samples.length < 8) continue;
    // Centroid + kovarians
    let cxs = 0, cys = 0, czs = 0;
    for (const s of samples) { cxs += s[0]; cys += s[1]; czs += s[2]; }
    const pivotW: [number, number, number] = [cxs / samples.length, cys / samples.length, czs / samples.length];
    const cov = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (const s of samples) {
      const d: [number, number, number] = [s[0] - pivotW[0], s[1] - pivotW[1], s[2] - pivotW[2]];
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) cov[r * 3 + c] += d[r] * d[c];
    }
    const n = Math.max(1, samples.length - 1);
    for (let i = 0; i < 9; i++) cov[i] /= n;
    // Sumbu utama + sekunder (deflasi) + tersier (cross product)
    const v1 = principalAxis(cov);
    const cov2 = [...cov];
    const l1 = v1[0] * (cov[0] * v1[0] + cov[1] * v1[1] + cov[2] * v1[2])
      + v1[1] * (cov[3] * v1[0] + cov[4] * v1[1] + cov[5] * v1[2])
      + v1[2] * (cov[6] * v1[0] + cov[7] * v1[1] + cov[8] * v1[2]);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) cov2[r * 3 + c] -= l1 * v1[r] * v1[c];
    const start: [number, number, number] = Math.abs(v1[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const v2raw = principalAxis(cov2 as [number, number, number]);
    // Orthogonalisasi v2 terhadap v1 (Gram-Schmidt) lalu v3 = v1 x v2
    const dot12 = v2raw[0] * v1[0] + v2raw[1] * v1[1] + v2raw[2] * v1[2];
    let v2: [number, number, number] = [v2raw[0] - dot12 * v1[0], v2raw[1] - dot12 * v1[1], v2raw[2] - dot12 * v1[2]];
    const l2 = Math.hypot(v2[0], v2[1], v2[2]) || 1;
    v2 = [v2[0] / l2, v2[1] / l2, v2[2] / l2];
    let v3: [number, number, number] = [
      v1[1] * v2[2] - v1[2] * v2[1],
      v1[2] * v2[0] - v1[0] * v2[2],
      v1[0] * v2[1] - v1[1] * v2[0],
    ];
    const l3 = Math.hypot(v3[0], v3[1], v3[2]) || 1;
    v3 = [v3[0] / l3, v3[1] / l3, v3[2] / l3];
    // Elongasi rendah = bentuk bulat/kubus: straighten tidak berguna.
    const rayleigh = (v: [number, number, number]) =>
      v[0] * (cov[0] * v[0] + cov[1] * v[1] + cov[2] * v[2])
      + v[1] * (cov[3] * v[0] + cov[4] * v[1] + cov[5] * v[2])
      + v[2] * (cov[6] * v[0] + cov[7] * v[1] + cov[8] * v[2]);
    const spread = Math.sqrt(Math.max(1e-9, rayleigh(v1))) / Math.sqrt(Math.max(1e-9, Math.min(rayleigh(v2), rayleigh(v3))));
    // Volume AABB world vs AABB di frame eigen: straighten hanya bila memperbaiki.
    const worldBox = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, z0: Infinity, z1: -Infinity };
    const alBox = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, z0: Infinity, z1: -Infinity };
    const vi = [v1, v2, v3];
    for (const s of samples) {
      const d: [number, number, number] = [s[0] - pivotW[0], s[1] - pivotW[1], s[2] - pivotW[2]];
      worldBox.x0 = Math.min(worldBox.x0, d[0]); worldBox.x1 = Math.max(worldBox.x1, d[0]);
      worldBox.y0 = Math.min(worldBox.y0, d[1]); worldBox.y1 = Math.max(worldBox.y1, d[1]);
      worldBox.z0 = Math.min(worldBox.z0, d[2]); worldBox.z1 = Math.max(worldBox.z1, d[2]);
      const p1 = d[0] * v1[0] + d[1] * v1[1] + d[2] * v1[2];
      const p2 = d[0] * v2[0] + d[1] * v2[1] + d[2] * v2[2];
      const p3 = d[0] * v3[0] + d[1] * v3[1] + d[2] * v3[2];
      alBox.x0 = Math.min(alBox.x0, p1); alBox.x1 = Math.max(alBox.x1, p1);
      alBox.y0 = Math.min(alBox.y0, p2); alBox.y1 = Math.max(alBox.y1, p2);
      alBox.z0 = Math.min(alBox.z0, p3); alBox.z1 = Math.max(alBox.z1, p3);
    }
    const volW = Math.max(1e-9, (worldBox.x1 - worldBox.x0) * (worldBox.y1 - worldBox.y0) * (worldBox.z1 - worldBox.z0));
    const volA = Math.max(1e-9, (alBox.x1 - alBox.x0) * (alBox.y1 - alBox.y0) * (alBox.z1 - alBox.z0));
    const longestVox = Math.max(worldBox.x1 - worldBox.x0, worldBox.y1 - worldBox.y0, worldBox.z1 - worldBox.z0) * K;
    if (spread < 1.35 || volA > volW * 0.92 || longestVox < 3) continue;
    // Matriks A (world -> straight): baris = eigenvektor, dipetakan ke sumbu terdekat.
    const vecs = [v1, v2, v3];
    const axisOf = [0, 1, 2].map((i) => {
      const v = vecs[i];
      const abs = [Math.abs(v[0]), Math.abs(v[1]), Math.abs(v[2])];
      return abs.indexOf(Math.max(...abs));
    });
    if (new Set(axisOf).size !== 3) continue; // eigenvektor ambigu — skip
    const A = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 3; i++) {
      const v = vecs[i];
      const sgn = v[axisOf[i]] >= 0 ? 1 : -1;
      for (let c = 0; c < 3; c++) A[axisOf[i] * 3 + c] = v[c] * sgn;
    }
    const det = A[0] * (A[4] * A[8] - A[5] * A[7]) - A[1] * (A[3] * A[8] - A[5] * A[6]) + A[2] * (A[3] * A[7] - A[4] * A[6]);
    if (det < 0) { for (let c = 0; c < 3; c++) { A[6 + c] *= -1; v3[c] *= -1; } }
    const Rfwd = transpose3(A);
    const e = matToEuler(Rfwd);
    out.set(name, {
      pivotW,
      Rfwd,
      invR: A,
      baseRotDeg: [(e[0] * 180) / Math.PI, (e[1] * 180) / Math.PI, (e[2] * 180) / Math.PI],
    });
  }
  return out;
};

const transpose3 = (m: number[]): number[] => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];

const applyMat = (m: number[], v: [number, number, number]): [number, number, number] => [
  m[0] * v[0] + m[1] * v[1] + m[2] * v[2],  m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
  m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
];

/** Estimasi tinggi kasar (meter, lokal) per kind untuk auto-fit skala. */
function meshPartBoundY(p: MeshPart): number {
  const half = (v: number) => Math.abs(v) / 2;
  switch (p.kind) {
    case 'ellipsoid': return mnum(p, 'ry', 0.1);
    case 'capsule': return half(mnum(p, 'length', 0.2)) + mnum(p, 'radius', 0.05);
    case 'cylinder': case 'cone': {
      const r0 = mnum(p, 'rBot', mnum(p, 'r', mnum(p, 'radius', mnum(p, 'radiusBot', 0.05))));
      const r1 = mnum(p, 'rTop', mnum(p, 'radiusTop', p.kind === 'cone' && p.rTop === undefined && p.radiusTop === undefined ? 0 : r0));
      const rMax = Math.max(r0, r1);
      if (p.y0 !== undefined && p.y1 !== undefined) {
        const hy = Math.abs(mnum(p, 'y1') - mnum(p, 'y0')) / 2;
        const isTilted = p.x0 !== undefined || p.z0 !== undefined;
        return hy + (isTilted ? rMax : 0);
      }
      return half(mnum(p, 'height', mnum(p, 'length', 0.2)));
    }
    case 'box': case 'roundedBox': case 'beveledBox': return half(mnum(p, 'h', mnum(p, 'sy', 0.1)));
    case 'taperedBox': return half(mnum(p, 'h', mnum(p, 'height', 0.1)));
    case 'torus': return mnum(p, 'tubeRadius', 0.02);
    case 'blade': return mnum(p, 'bladeLength', 0.2);
    case 'ribbon': return half(mnum(p, 'h', mnum(p, 'length', mnum(p, 'height', 0.3))));
    case 'frond': return mnum(p, 'length', mnum(p, 'r', 0.2));
    case 'lathe': {
      const rings = (p.rings as Array<{ y: number }> | undefined) ?? [];
      if (!rings.length) return 0.1;
      let mn = Infinity, mx = -Infinity;
      for (const rg of rings) { mn = Math.min(mn, rg.y); mx = Math.max(mx, rg.y); }
      return (mx - mn) / 2;
    }
    case 'tube': {
      const pts = (p.points as Array<{ y: number }> | undefined) ?? [];
      if (!pts.length) return 0.1;
      let mn = Infinity, mx = -Infinity;
      for (const q of pts) { mn = Math.min(mn, q.y); mx = Math.max(mx, q.y); }
      return (mx - mn) / 2 + 0.05;
    }
    case 'extrude': return half(mnum(p, 'depth', 0.1));
    default: return 0.1;
  }
}

/** Estimasi extent XZ kasar (meter, lokal) per kind untuk bbox sampling. */
function meshPartBoundXZ(p: MeshPart): number {
  const half = (v: number) => Math.abs(v) / 2;
  switch (p.kind) {
    case 'ellipsoid': return Math.max(mnum(p, 'rx', 0.1), mnum(p, 'rz', 0.1));
    case 'capsule': return mnum(p, 'radius', 0.05);
    case 'cylinder': case 'cone': {
      const r0 = mnum(p, 'rBot', mnum(p, 'r', mnum(p, 'radius', mnum(p, 'radiusBot', 0.05))));
      const r1 = mnum(p, 'rTop', mnum(p, 'radiusTop', p.kind === 'cone' && p.rTop === undefined && p.radiusTop === undefined ? 0 : r0));
      const rMax = Math.max(r0, r1);
      const hx = p.x0 !== undefined && p.x1 !== undefined ? Math.abs(mnum(p, 'x1') - mnum(p, 'x0')) / 2 : 0;
      const hz = p.z0 !== undefined && p.z1 !== undefined ? Math.abs(mnum(p, 'z1') - mnum(p, 'z0')) / 2 : 0;
      return Math.max(hx, hz) + rMax;
    }
    case 'box': case 'roundedBox': case 'beveledBox': return Math.max(mnum(p, 'w', mnum(p, 'sx', 0.1)), mnum(p, 'd', mnum(p, 'sz', 0.1))) / 2;
    case 'taperedBox': return Math.max(mnum(p, 'wBot', 0.1), mnum(p, 'dBot', 0.1), mnum(p, 'wTop', mnum(p, 'wBot', 0.1)), mnum(p, 'dTop', mnum(p, 'dBot', 0.1))) / 2;
    case 'torus': return mnum(p, 'r', mnum(p, 'radius', 0.1)) + mnum(p, 'tubeRadius', 0.02);
    case 'blade': return half(mnum(p, 'bladeWidth', 0.04));
    case 'ribbon': return half(Math.max(mnum(p, 'widthTop', mnum(p, 'width', 0.2)), mnum(p, 'widthBot', mnum(p, 'width', 0.2))));
    case 'frond': return half(mnum(p, 'width', 0.06));
    case 'lathe': {
      const rings = (p.rings as Array<{ rx?: number; rz?: number }> | undefined) ?? [];
      return Math.max(0.02, ...rings.flatMap((r) => [r.rx || 0, r.rz || 0]));
    }
    case 'tube': {
      const pts = (p.points as Array<{ x: number; z: number }> | undefined) ?? [];
      return Math.max(0.02, ...pts.flatMap((q) => [Math.abs(q.x), Math.abs(q.z)]));
    }
    case 'extrude': {
      const poly = ((p.shape ?? p.contour) as Array<[number, number]> | undefined) ?? [];
      return Math.max(0.02, ...poly.flatMap((q) => [Math.abs(q[0]), Math.abs(q[1])]));
    }
    default: return 0.15;
  }
}

function pointInPolygon(x: number, y: number, poly: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Predikat bentuk di ruang LOKAL (meter) — true bila titik lokal di dalam primitif (+ volume offset `padM`). */
function meshPartContains(p: MeshPart, x: number, y: number, z: number, padM = 0): boolean {
  const MIN_R = 0.002;
  switch (p.kind) {
    case 'ellipsoid': {
      const rx = Math.max(MIN_R, mnum(p, 'rx', 0.1) + padM);
      const ry = Math.max(MIN_R, mnum(p, 'ry', 0.1) + padM);
      const rz = Math.max(MIN_R, mnum(p, 'rz', 0.1) + padM);
      return (x / rx) ** 2 + (y / ry) ** 2 + (z / rz) ** 2 <= 1.02;
    }
    case 'capsule': {
      const r = Math.max(MIN_R, mnum(p, 'radius', 0.05) + padM);
      const hl = mnum(p, 'length', 0.2) / 2;
      const cy = Math.max(-hl, Math.min(hl, y));
      return x * x + (y - cy) ** 2 + z * z <= r * r;
    }
    case 'cylinder': case 'cone': {
      // (a) Segmen 3D eksplisit (x0,y0,z0)->(x1,y1,z1), sudah dinormalisasi centered.
      if (p.y0 !== undefined && p.y1 !== undefined && (p.x0 !== undefined || p.z0 !== undefined)) {
        const ax = mnum(p, 'x0', 0), ay = mnum(p, 'y0', 0), az = mnum(p, 'z0', 0);
        const bx = mnum(p, 'x1', ax), by = mnum(p, 'y1', ay), bz = mnum(p, 'z1', az);
        const r0 = Math.max(MIN_R, mnum(p, 'rBot', mnum(p, 'r', mnum(p, 'radius', mnum(p, 'radiusBot', 0.05)))) + padM);
        const r1Base = mnum(p, 'rTop', mnum(p, 'radiusTop', p.kind === 'cone' && p.rTop === undefined && p.radiusTop === undefined ? 0 : r0 - padM));
        const r1 = Math.max(MIN_R, r1Base + padM);
        const ab = [bx - ax, by - ay, bz - az];
        const ab2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2] || 1e-9;
        const rawT = ((x - ax) * ab[0] + (y - ay) * ab[1] + (z - az) * ab[2]) / ab2;
        if (rawT < -0.01 || rawT > 1.01) return false;
        const t = Math.max(0, Math.min(1, rawT));
        const dx = x - ax - t * ab[0], dy = y - ay - t * ab[1], dz = z - az - t * ab[2];
        const r = r0 + (r1 - r0) * t;
        return dx * dx + dy * dy + dz * dz <= r * r + 1e-5;
      }
      // (b) Silinder vertikal centered (cx/cy/cz + height/length, atau rBot/rTop).
      let y0: number, y1: number, r0: number, r1: number;
      if (p.y0 !== undefined && p.y1 !== undefined) {
        y0 = mnum(p, 'y0'); y1 = mnum(p, 'y1');
        r0 = Math.max(MIN_R, mnum(p, 'rBot', mnum(p, 'r', mnum(p, 'radius', mnum(p, 'radiusBot', 0.05)))) + padM);
        const r1Base = mnum(p, 'rTop', mnum(p, 'radiusTop', p.kind === 'cone' && p.rTop === undefined && p.radiusTop === undefined ? 0 : r0 - padM));
        r1 = Math.max(MIN_R, r1Base + padM);
      } else {
        const h = mnum(p, 'height', mnum(p, 'length', 0.2));
        y0 = -h / 2; y1 = h / 2;
        r0 = Math.max(MIN_R, mnum(p, 'rBot', mnum(p, 'radiusBot', mnum(p, 'r', mnum(p, 'radius', 0.05)))) + padM);
        const r1Base = mnum(p, 'rTop', mnum(p, 'radiusTop', p.kind === 'cone' && p.rTop === undefined && p.radiusTop === undefined ? 0 : r0 - padM));
        r1 = Math.max(MIN_R, r1Base + padM);
      }
      const t = Math.max(0, Math.min(1, (y - y0) / (y1 - y0 || 1)));
      const r = r0 + (r1 - r0) * t;
      return x * x + z * z <= r * r + 1e-5 && y >= y0 - padM - 0.002 && y <= y1 + padM + 0.002;
    }
    case 'box': case 'roundedBox': case 'beveledBox': {
      const hw = Math.max(MIN_R, mnum(p, 'w', 0.1) / 2 + padM);
      const hh = Math.max(MIN_R, mnum(p, 'h', 0.1) / 2 + padM);
      const hd = Math.max(MIN_R, mnum(p, 'd', 0.1) / 2 + padM);
      const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
      if (ax > hw || ay > hh || az > hd) return false;
      const rawBev = p.kind === 'box' ? 0 : mnum(p, 'bevel', mnum(p, 'radius', 0));
      const bev = Math.min(Math.max(0, rawBev), Math.min(hw, hh, hd) * 0.84);
      if (bev > 0.002) {
        const dx = Math.max(0, ax - (hw - bev));
        const dy = Math.max(0, ay - (hh - bev));
        const dz = Math.max(0, az - (hd - bev));
        // Chamfered edge/corner cut matching v4MeshRenderer beveledBox
        if (dx + dy > bev * 1.15 || dx + dz > bev * 1.15 || dy + dz > bev * 1.15) return false;
      }
      return true;
    }
    case 'taperedBox': {
      const h = Math.max(MIN_R, mnum(p, 'h', mnum(p, 'height', 0.1)) / 2 + padM);
      if (Math.abs(y) > h) return false;
      const t = (y + h) / (2 * h || 1);
      const w = Math.max(MIN_R, (mnum(p, 'wBot', 0.1) + (mnum(p, 'wTop', mnum(p, 'wBot', 0.1)) - mnum(p, 'wBot', 0.1)) * t) / 2 + padM);
      const d = Math.max(MIN_R, (mnum(p, 'dBot', 0.1) + (mnum(p, 'dTop', mnum(p, 'dBot', 0.1)) - mnum(p, 'dBot', 0.1)) * t) / 2 + padM);
      return Math.abs(x) <= w && Math.abs(z) <= d;
    }
    case 'torus': {
      const R = mnum(p, 'r', mnum(p, 'radius', 0.1));
      const t = Math.max(MIN_R, mnum(p, 'tubeRadius', 0.02) + padM);
      const rr = Math.sqrt(x * x + z * z);
      const d = rr - R;
      return d * d + y * y <= t * t;
    }
    case 'blade': {
      const len = mnum(p, 'bladeLength', 0.2);
      if (y < -padM || y > len + padM) return false;
      const taper = 1 - (Math.max(0, Math.min(len, y)) / len) * 0.7;
      return Math.abs(x) <= Math.max(MIN_R, (mnum(p, 'bladeWidth', 0.04) / 2) * taper + padM)
        && Math.abs(z) <= Math.max(MIN_R, mnum(p, 'bladeThickness', 0.01) / 2 + padM);
    }
    case 'ribbon': {
      const h = mnum(p, 'h', mnum(p, 'length', mnum(p, 'height', 0.3))) / 2;
      if (Math.abs(y) > h + padM) return false;
      const t = Math.max(0, Math.min(1, (y + h) / (2 * h || 1)));
      const w = Math.max(MIN_R, (mnum(p, 'widthBot', mnum(p, 'width', 0.2)) + (mnum(p, 'widthTop', mnum(p, 'widthBot', mnum(p, 'width', 0.2))) - mnum(p, 'widthBot', mnum(p, 'width', 0.2))) * t) / 2 + padM);
      return Math.abs(x) <= w && Math.abs(z) <= Math.max(MIN_R, 0.01 + padM);
    }
    case 'frond': {
      const len = mnum(p, 'length', mnum(p, 'r', 0.2));
      if (y < -padM || y > len + padM) return false;
      const taper = 1 - (Math.max(0, Math.min(len, y)) / len) * 0.8;
      return Math.abs(x) <= Math.max(MIN_R, (mnum(p, 'width', 0.06) / 2) * taper + padM)
        && Math.abs(z) <= Math.max(MIN_R, 0.008 + padM);
    }
    case 'lathe': {
      const rings = (p.rings as Array<{ y: number; rx: number; rz?: number; cx?: number; cz?: number }> | undefined) ?? [];
      if (rings.length === 0) return false;
      const sorted = rings.slice().sort((a, b) => a.y - b.y);
      if (y < sorted[0].y - padM - 0.002 || y > sorted[sorted.length - 1].y + padM + 0.002) return false;
      let rx0: number, rz0: number, cx0: number, cz0: number;
      if (y <= sorted[0].y) {
        rx0 = sorted[0].rx;
        rz0 = sorted[0].rz ?? rx0;
        cx0 = sorted[0].cx ?? 0;
        cz0 = sorted[0].cz ?? 0;
      } else if (y >= sorted[sorted.length - 1].y) {
        const last = sorted[sorted.length - 1];
        rx0 = last.rx;
        rz0 = last.rz ?? rx0;
        cx0 = last.cx ?? 0;
        cz0 = last.cz ?? 0;
      } else {
        let i = 0;
        while (i < sorted.length - 2 && sorted[i + 1].y < y) i++;
        const a = sorted[i], b = sorted[i + 1];
        const t = (y - a.y) / (b.y - a.y || 1);
        const arx = a.rx, arz = a.rz ?? arx;
        const brx = b.rx, brz = b.rz ?? brx;
        rx0 = arx + (brx - arx) * t;
        rz0 = arz + (brz - arz) * t;
        cx0 = (a.cx ?? 0) + ((b.cx ?? 0) - (a.cx ?? 0)) * t;
        cz0 = (a.cz ?? 0) + ((b.cz ?? 0) - (a.cz ?? 0)) * t;
      }
      const rx = Math.max(MIN_R, rx0 + padM);
      const rz = Math.max(MIN_R, rz0 + padM);
      const dx = (x - cx0) / rx;
      const dz = (z - cz0) / rz;
      return dx * dx + dz * dz <= 1.02;
    }
    case 'tube': {
      const pts = (p.points as Array<{ x: number; y: number; z: number; r?: number; rx?: number }> | undefined) ?? [];
      if (pts.length === 0) return false;
      if (pts.length === 1) {
        const r = Math.max(MIN_R, (pts[0].r ?? pts[0].rx ?? 0.03) + padM);
        return (x - pts[0].x) ** 2 + (y - pts[0].y) ** 2 + (z - pts[0].z) ** 2 <= r * r;
      }
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const ab = [b.x - a.x, b.y - a.y, b.z - a.z];
        const ab2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2] || 1e-9;
        let t = ((x - a.x) * ab[0] + (y - a.y) * ab[1] + (z - a.z) * ab[2]) / ab2;
        t = Math.max(0, Math.min(1, t));
        const dx = x - a.x - t * ab[0], dy = y - a.y - t * ab[1], dz = z - a.z - t * ab[2];
        const ra = a.r ?? a.rx ?? 0.03;
        const rb = b.r ?? b.rx ?? ra;
        const r = Math.max(MIN_R, ra + (rb - ra) * t + padM);
        if (dx * dx + dy * dy + dz * dz <= r * r) return true;
      }
      return false;
    }
    case 'extrude': {
      const poly = ((p.shape ?? p.contour) as Array<[number, number]> | undefined) ?? [];
      if (poly.length < 3) return false;
      const holes = (Array.isArray(p.holes) ? (p.holes as Array<Array<[number, number]>>) : []);
      const inShape = (u: number, v: number) => {
        if (!pointInPolygon(u, v, poly)) return false;
        for (const h of holes) {
          if (h.length >= 3 && pointInPolygon(u, v, h)) return false;
        }
        return true;
      };
      const depth = Math.max(MIN_R * 2, mnum(p, 'depth', 0.1) + padM * 2);
      const axis = (p.axis as string) ?? 'z';
      if (axis === 'x') return Math.abs(x) <= depth / 2 && inShape(y, z);
      if (axis === 'y') return Math.abs(y) <= depth / 2 && inShape(x, z);
      return Math.abs(z) <= depth / 2 && inShape(x, y);
    }
    default:
      throw new Error(`kind forge-mesh-v4 tidak didukung: "${p.kind}"`);
  }
}

/**
 * Normalisasi part forge-mesh-v4 ke bentuk berpusat di origin lokal:
 * - koordinat world langsung (cx/cy/cz, x0..y1..z1, sx/sy/sz) -> pos + param centered
 * - box pakai sx/sy/sz -> w/h/d
 */
function normalizeForgePart(p: MeshPart): MeshPart {
  const q: MeshPart = { ...p };
  if (!Array.isArray(q.rot) && (typeof p.rotX === 'number' || typeof p.rotY === 'number' || typeof p.rotZ === 'number')) {
    q.rot = [
      typeof p.rotX === 'number' ? p.rotX : 0,
      typeof p.rotY === 'number' ? p.rotY : 0,
      typeof p.rotZ === 'number' ? p.rotZ : 0,
    ];
  }
  const ensurePos = (x: number, y: number, z: number) => {
    if (!Array.isArray(q.pos)) q.pos = [x, y, z];
  };
  if (p.kind === 'cylinder' || p.kind === 'cone') {
    if (p.y0 !== undefined && p.y1 !== undefined) {
      // Segmen 3D utuh: tengah = midpoint kedua ujung (endpoint hilang = konstan).
      const x0 = (p.x0 as number) ?? 0, x1 = p.x1 === undefined ? x0 : (p.x1 as number);
      const y0 = p.y0 as number, y1 = p.y1 as number;
      const z0 = (p.z0 as number) ?? 0, z1 = p.z1 === undefined ? z0 : (p.z1 as number);
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
      ensurePos(cx, cy, cz);
      q.x0 = x0 - cx; q.x1 = x1 - cx;
      q.y0 = y0 - cy; q.y1 = y1 - cy;
      q.z0 = z0 - cz; q.z1 = z1 - cz;
      delete q.cx; delete q.cy; delete q.cz;
      return q;
    }
  }
  if (p.kind === 'taperedBox' && p.cy === undefined && p.y0 !== undefined) {
    const h = (p.h as number) ?? (p.height as number) ?? 0.1;
    ensurePos((p.cx as number) ?? 0, (p.y0 as number) + h / 2, (p.cz as number) ?? 0);
    delete q.y0;
    return q;
  }
  if ((p.kind === 'beveledBox' || p.kind === 'box' || p.kind === 'roundedBox') && p.w === undefined && p.sx !== undefined) {
    q.w = p.sx as number;
    q.h = p.sy as number;
    q.d = p.sz as number;
  }
  if (typeof p.cx === 'number' || typeof p.cy === 'number' || typeof p.cz === 'number') {
    ensurePos((p.cx as number) ?? 0, (p.cy as number) ?? 0, (p.cz as number) ?? 0);
  }
  return q;
}

/**
 * Titik Y terendah (meter, world) yang benar-benar terisi oleh sebuah part V4 —
 * analitik (support function), cocok dengan semantik voxelizer:
 * cylinder/cone bertutup datar, tube = sapuan bola (kapsul), ellipsoid/box eksak.
 */
export function v4PartWorldYExtent(raw: MeshPart): [number, number] {
  const q = normalizeForgePart(raw);
  const pos = (Array.isArray(q.pos) ? q.pos : [0, 0, 0]) as [number, number, number];
  const R = eulerMat(q.rot);
  const s = (Array.isArray(q.scale) ? q.scale : [1, 1, 1]) as [number, number, number];
  // worldY(v) = pos.y + row · v,  row = (R row 1) ⊙ scale
  const row = [R[3] * (s[0] || 1), R[4] * (s[1] || 1), R[5] * (s[2] || 1)];
  const rowLen = Math.hypot(row[0], row[1], row[2]);
  const dot = (v: number[]) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2];
  const n = (k: string, fb: number) => mnum(q, k, fb);
  const discMin = (c: number[], d: number[], r: number) => {
    // min of row·(c + u) over disc ⟂ d with radius r
    const rd = dot(d);
    const perp = Math.sqrt(Math.max(0, rowLen * rowLen - rd * rd));
    return dot(c) - Math.max(0, r) * perp;
  };
  const discMax = (c: number[], d: number[], r: number) => {
    const rd = dot(d);
    const perp = Math.sqrt(Math.max(0, rowLen * rowLen - rd * rd));
    return dot(c) + Math.max(0, r) * perp;
  };
  switch (q.kind) {
    case 'ellipsoid': {
      const rx = n('rx', 0.1), ry = n('ry', 0.1), rz = n('rz', 0.1);
      const d = Math.hypot(row[0] * rx, row[1] * ry, row[2] * rz);
      return [pos[1] - d, pos[1] + d];
    }
    case 'box': case 'beveledBox': case 'roundedBox': {
      const hw = n('w', 0.1) / 2, hh = n('h', 0.1) / 2, hd = n('d', 0.1) / 2;
      const d = Math.abs(row[0]) * hw + Math.abs(row[1]) * hh + Math.abs(row[2]) * hd;
      return [pos[1] - d, pos[1] + d];
    }
    case 'capsule': {
      const r = n('radius', 0.05), hl = n('length', 0.2) / 2;
      const d = Math.abs(row[1]) * hl + r * rowLen;
      return [pos[1] - d, pos[1] + d];
    }
    case 'cylinder': case 'cone': {
      const r0 = n('rBot', n('r', n('radius', n('radiusBot', 0.05))));
      const r1 = n('rTop', n('radiusTop', q.kind === 'cone' && q.rTop === undefined && q.radiusTop === undefined ? 0 : r0));
      let a: number[], b: number[];
      if (q.y0 !== undefined && q.y1 !== undefined && (q.x0 !== undefined || q.z0 !== undefined)) {
        a = [n('x0', 0), n('y0', 0), n('z0', 0)];
        b = [n('x1', a[0]), n('y1', a[1]), n('z1', a[2])];
      } else if (q.y0 !== undefined && q.y1 !== undefined) {
        a = [0, n('y0', 0), 0]; b = [0, n('y1', 0), 0];
      } else {
        const h = n('height', n('length', 0.2));
        a = [0, -h / 2, 0]; b = [0, h / 2, 0];
      }
      const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1e-9;
      const d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L, (b[2] - a[2]) / L];
      return [
        pos[1] + Math.min(discMin(a, d, r0), discMin(b, d, r1)),
        pos[1] + Math.max(discMax(a, d, r0), discMax(b, d, r1)),
      ];
    }
    case 'tube': {
      const pts = (q.points as Array<{ x: number; y: number; z: number; r?: number; rx?: number; rz?: number }> | undefined) ?? [];
      if (pts.length) {
        let mn = Infinity, mx = -Infinity;
        for (let i = 0; i < pts.length; i++) {
          const pt = pts[i];
          const prev = pts[Math.max(0, i - 1)];
          const next = pts[Math.min(pts.length - 1, i + 1)];
          const dx = next.x - prev.x, dy = next.y - prev.y, dz = next.z - prev.z;
          const L = Math.hypot(dx, dy, dz);
          const d = L > 1e-9 ? [dx / L, dy / L, dz / L] : [0, 1, 0];
          const rr = Math.max(pt.r ?? 0, pt.rx ?? 0, pt.rz ?? 0, 0.03);
          const c = [pt.x, pt.y, pt.z];
          mn = Math.min(mn, discMin(c, d, rr));
          mx = Math.max(mx, discMax(c, d, rr));
        }
        return [pos[1] + mn, pos[1] + mx];
      }
      break;
    }
  }
  try {
    const bnd = meshPartLocalBounds(q, 0);
    let mn = Infinity, mx = -Infinity;
    for (const x of [bnd.x0, bnd.x1]) for (const y of [bnd.y0, bnd.y1]) for (const z of [bnd.z0, bnd.z1]) {
      const v = dot([x, y, z]); mn = Math.min(mn, v); mx = Math.max(mx, v);
    }
    if (!Number.isFinite(mn)) return [pos[1], pos[1]];
    return [pos[1] + mn, pos[1] + mx];
  } catch {
    return [pos[1], pos[1]];
  }
}

/** Titik Y terendah (meter, world) yang benar-benar terisi oleh sebuah part V4. */
export function v4PartWorldMinY(raw: MeshPart): number {
  return v4PartWorldYExtent(raw)[0];
}

/**
 * AABB world (meter) aproximatif sebuah part V4: bounds lokal per-kind
 * dirotasi Euler + scale lalu digeser pos. Dipakai untuk pivot panggul dan
 * tinggi aset (skala root motion, sama dengan heightMeters Battleforge).
 */
function v4PartWorldAABB(raw: MeshPart): { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number } | null {
  try {
    const q = normalizeForgePart(raw);
    const pos = (Array.isArray(q.pos) ? q.pos : [0, 0, 0]) as [number, number, number];
    const R = eulerMat(q.rot);
    const s = (Array.isArray(q.scale) ? q.scale : [1, 1, 1]) as [number, number, number];
    let b: { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number };
    const n = (k: string, fb: number) => mnum(q, k, fb);
    if (q.kind === 'ellipsoid') {
      const rx = n('rx', 0.1), ry = n('ry', 0.1), rz = n('rz', 0.1);
      b = { x0: -rx, x1: rx, y0: -ry, y1: ry, z0: -rz, z1: rz };
    } else if (q.kind === 'box' || q.kind === 'beveledBox' || q.kind === 'roundedBox') {
      const hw = n('w', n('sx', 0.1)) / 2, hh = n('h', n('sy', 0.1)) / 2, hd = n('d', n('sz', 0.1)) / 2;
      b = { x0: -hw, x1: hw, y0: -hh, y1: hh, z0: -hd, z1: hd };
    } else {
      b = meshPartLocalBounds(q, 0);
    }
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const cx of [b.x0, b.x1]) for (const cy of [b.y0, b.y1]) for (const cz of [b.z0, b.z1]) {
      const w = applyMat(R, [cx * (s[0] || 1), cy * (s[1] || 1), cz * (s[2] || 1)]);
      const wx = pos[0] + w[0], wy = pos[1] + w[1], wz = pos[2] + w[2];
      if (wx < x0) x0 = wx; if (wx > x1) x1 = wx;
      if (wy < y0) y0 = wy; if (wy > y1) y1 = wy;
      if (wz < z0) z0 = wz; if (wz > z1) z1 = wz;
    }
    if (![x0, x1, y0, y1, z0, z1].every(Number.isFinite)) return null;
    return { x0, x1, y0, y1, z0, z1 };
  } catch {
    return null;
  }
}

/** Geser seluruh part V4 sejauh dy (meter) di sumbu Y, mempertahankan format aslinya. */
function translateV4PartY(p: MeshPart, dy: number): MeshPart {
  const q: MeshPart = { ...p };
  if (Array.isArray(p.pos)) {
    q.pos = [p.pos[0], p.pos[1] + dy, p.pos[2]];
  } else if (p.kind === 'tube' && Array.isArray(p.points)) {
    q.points = (p.points as Array<Record<string, number>>).map((pt) => ({ ...pt, y: pt.y + dy }));
  } else if (typeof p.y0 === 'number' || typeof p.y1 === 'number') {
    if (typeof p.y0 === 'number') q.y0 = p.y0 + dy;
    if (typeof p.y1 === 'number') q.y1 = p.y1 + dy;
    if (typeof p.cy === 'number') q.cy = p.cy + dy;
  } else if (typeof p.cy === 'number') {
    q.cy = p.cy + dy;
  } else {
    q.pos = [typeof p.cx === 'number' ? p.cx : 0, dy, typeof p.cz === 'number' ? p.cz : 0];
    delete q.cx; delete q.cz;
  }
  return q;
}

/** Titik Y terendah primitif Mars V4 (rasterizeMars memakai kapsul/ellipsoid). */
function marsPrimWorldMinY(p: Record<string, unknown>): number {
  const n = (k: string, fb = 0) => (typeof p[k] === 'number' && Number.isFinite(p[k] as number) ? (p[k] as number) : fb);
  if (p.kind === 'ellipsoid') return n('cy') - Math.abs(n('ry'));
  if (p.kind === 'cylinder' || p.kind === 'cone') {
    const r0 = p.kind === 'cone' ? n('r') : n('rBot', n('r'));
    const r1 = p.kind === 'cone' ? 0 : n('rTop', r0);
    return Math.min(n('y0') - Math.abs(r0), n('y1') - Math.abs(r1));
  }
  return n('y0', n('cy'));
}

/** Geser primitif Mars V4 sejauh dy (meter) di sumbu Y. */
function translateMarsPrimY(p: Record<string, unknown>, dy: number): Record<string, unknown> {
  const q: Record<string, unknown> = { ...p };
  if (typeof p.cy === 'number') q.cy = p.cy + dy;
  if (typeof p.y0 === 'number') q.y0 = p.y0 + dy;
  if (typeof p.y1 === 'number') q.y1 = p.y1 + dy;
  return q;
}

export interface V4GroundPolicy {
  /** Kedalaman tanam (meter) di bawah y=0; flora 0.2 m, kategori lain 0. */
  sinkM: number;
  /** Jumlah lapisan voxel terbawah yang dibuang sebelum grounding (flora besar). */
  cropBottomVox: number;
  /** True bila aset termasuk flora (dipakai untuk crop adaptif berdasarkan tinggi voxel). */
  isFlora: boolean;
  /** True bila flora ini rumput/semak kecil — crop adaptif tidak boleh menyentuhnya. */
  isGrass: boolean;
}

/**
 * Kebijakan grounding engine per registryId / kategori.
 * `null` = jangan disentuh (melayang / terbang sah, fx, senjata).
 *
 * Flora, bangunan, tembok, karakter, mesin, fauna darat, dan prop selalu
 * diturunkan/dinaikkan supaya minY = 0 (tidak tenggelam, tidak mengambang).
 * Drone, burung, pesawat, dan aset aeril lain dikecualikan.
 */
export function v4GroundPolicy(src: Record<string, unknown>, floraCropVox = 2): V4GroundPolicy | null {
  if (!src || typeof src !== 'object') return null;
  if (src.grounded === false || src.floating === true || src.flying === true) return null;
  const cropVox = Math.max(0, Math.min(8, Math.round(Number.isFinite(floraCropVox) ? floraCropVox : 2)));
  const reg = String(src.registryId || '').toLowerCase();
  const cat = String(src.category || '').toLowerCase();
  const rig = String(src.rigKind || '').toLowerCase();
  const kind = String(src.kind || '').toLowerCase();
  const label = `${reg} ${src.id ?? ''} ${src.name ?? ''} ${src.nameId ?? ''} ${src.nameEn ?? ''} ${src.assetId ?? ''}`.toLowerCase();

  // FX & senjata (dipegang karakter) tidak di-ground.
  if (reg.startsWith('fx.') || cat === 'weapon' || cat === 'fx' || kind === 'fx' || kind === 'weapon') return null;
  // Drone, burung, pesawat, dan makhluk terbang sah melayang.
  const aerialText = /drone|burung|\bbird(s)?\b|pesawat|airplane|aircraft|aeroplane|helicopter|helikopter|flying|aerial|udara|terbang|(?:^|[^a-z])plane(?:[^a-z]|$)/;
  if (
    reg === 'fauna.aerial_scout' ||
    rig.startsWith('bird') || rig === 'drone' || rig === 'aircraft' || rig === 'plane' ||
    aerialText.test(label)
  ) return null;

  const isFlora =
    reg.startsWith('prop.flora.') || reg.startsWith('prop.grass.') || reg.startsWith('tree.') ||
    cat === 'flora' || cat === 'tree' || kind === 'tree' || kind === 'grass';
  if (isFlora) {
    const isGrass = reg.startsWith('prop.grass.') || kind === 'grass' || /grass|rumput|tuft|semak kecil/.test(label);
    // Flora besar (pohon/rumpun) sering punya akar melayang dari agen -> crop
    // N voxel terbawah (bisa diatur di Tema & Benteng, default 2; 0 = jangan crop).
    const isLargeFlora = !isGrass && (
      reg.startsWith('prop.flora.') || cat === 'tree' || kind === 'tree' ||
      (cat === 'flora' && !/grass|rumput|tuft/i.test(label))
    );
    return { sinkM: 0.2, cropBottomVox: isLargeFlora ? cropVox : 0, isFlora: true, isGrass };
  }

  const groundable =
    reg.startsWith('prop.') || reg.startsWith('structure.') || reg.startsWith('wall.') ||
    reg.startsWith('char.') || reg.startsWith('support.') || reg.startsWith('siege.') || reg.startsWith('fauna.') ||
    cat === 'building' || cat === 'prop' || cat === 'character' || cat === 'structure' ||
    cat === 'creature' || cat === 'vehicle' || cat === 'fauna';
  if (!groundable) return null;
  return { sinkM: 0, cropBottomVox: 0, isFlora: false, isGrass: false };
}

const _groundedV4Cache = new WeakMap<object, Record<string, unknown>>();

/**
 * Post-process sumber V4 sebelum voxelisasi/bake: flora, bangunan, tembok,
 * karakter, fauna darat & prop (kecuali drone/burung/pesawat/fx/senjata)
 * digeser pada sumbu Y supaya menapak tanah (flora ditanam 0.2 m).
 * Crop 2 voxel terbawah untuk flora besar dilakukan di tahap voxel agar
 * voxel akar benar-benar tidak ikut dirender.
 */
export function groundV4Source(src: Record<string, unknown>): Record<string, unknown> {
  if (!src || typeof src !== 'object') return src;
  if ((src as { __grounded?: boolean }).__grounded) return src;
  const hit = _groundedV4Cache.get(src);
  if (hit) return hit;
  if (isDustforgeAsset(src)) src = expandDustforgeToForgeV4(src);
  const policy = v4GroundPolicy(src);
  const parts = Array.isArray(src.parts) ? (src.parts as MeshPart[]) : [];
  const prims = !parts.length && Array.isArray(src.primitives)
    ? (src.primitives as Array<Record<string, unknown>>)
    : [];
  let out = src;
  if (policy && (parts.length || prims.length)) {
    let minY = Infinity;
    if (parts.length) {
      for (const p of parts) {
        try { minY = Math.min(minY, v4PartWorldMinY(p)); } catch { /* skip */ }
      }
    } else {
      for (const p of prims) minY = Math.min(minY, marsPrimWorldMinY(p));
    }
    if (Number.isFinite(minY)) {
      const dy = -minY - policy.sinkM;
      if (Math.abs(dy) > 0.005) {
        // Pivot eksplisit bones ikut bergeser Y bersama geometri (v4MeshRenderer
        // memakai bones.pivot apa adanya setelah grounding).
        const rawBones = (src as { bones?: Record<string, unknown> }).bones;
        let bonesShifted: Record<string, unknown> | undefined;
        if (rawBones && typeof rawBones === 'object') {
          bonesShifted = {};
          for (const [name, spec] of Object.entries(rawBones)) {
            const s = spec && typeof spec === 'object' ? (spec as Record<string, unknown>) : null;
            const piv = s?.pivot;
            bonesShifted[name] = s && Array.isArray(piv) && piv.length === 3 && typeof piv[1] === 'number'
              ? { ...s, pivot: [piv[0], piv[1] + dy, piv[2]] }
              : spec;
          }
        }
        out = parts.length
          ? { ...src, parts: parts.map((p) => translateV4PartY(p, dy)), ...(bonesShifted ? { bones: bonesShifted } : {}) }
          : { ...src, primitives: prims.map((p) => translateMarsPrimY(p, dy)), ...(bonesShifted ? { bones: bonesShifted } : {}) };
      }
    }
  }
  if (out !== src) Object.defineProperty(out, '__grounded', { value: true, enumerable: false });
  _groundedV4Cache.set(src, out);
  return out;
}

/**
 * Post-process grid voxel V4 sebelum menjadi parts / dibake:
 *  - crop N lapisan voxel terbawah (flora besar, untuk membuang akar mengambang)
 *  - geser seluruh voxel pada Y sehingga minY = 0 (tidak mengambang/tenggelam)
 */
function postProcessV4VoxelGrids(
  voxels: Map<string, Map<string, string>>,
  src: Record<string, unknown>,
  floraCropVox = 2
): { croppedLayers: number; shiftY: number; grounded: boolean } {
  const cropVox = Math.max(0, Math.min(8, Math.round(Number.isFinite(floraCropVox) ? floraCropVox : 2)));
  const policy = v4GroundPolicy(src, cropVox);
  if (!policy) return { croppedLayers: 0, shiftY: 0, grounded: false };

  const scan = () => {
    let minY = Infinity, maxY = -Infinity, count = 0;
    for (const store of voxels.values()) {
      for (const k of store.keys()) {
        const i1 = k.indexOf(',');
        const i2 = k.indexOf(',', i1 + 1);
        const y = Number(k.slice(i1 + 1, i2));
        if (!Number.isFinite(y)) continue;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        count++;
      }
    }
    return { minY, maxY, count, height: count ? maxY - minY + 1 : 0 };
  };

  let st = scan();
  if (!st.count) return { croppedLayers: 0, shiftY: 0, grounded: false };

  let croppedLayers = 0;
  // Flora besar: crop N voxel terbawah (buang akar mengambang), N = setting tema
  // (`floraCropVox`, default 2; 0 = jangan crop). Rumput/semak kecil TIDAK pernah
  // di-crop adaptif, supaya helai rumput pendek tidak ikut hilang.
  const cropWanted = policy.cropBottomVox > 0
    ? policy.cropBottomVox
    : (policy.isFlora && !policy.isGrass && st.height >= 24 ? cropVox : 0);
  if (cropWanted > 0 && st.height > cropWanted) {
    const cutoff = st.minY + cropWanted;
    let removed = 0;
    for (const store of voxels.values()) {
      for (const k of [...store.keys()]) {
        const i1 = k.indexOf(',');
        const i2 = k.indexOf(',', i1 + 1);
        const y = Number(k.slice(i1 + 1, i2));
        if (y < cutoff) { store.delete(k); removed++; }
      }
    }
    if (removed > 0) {
      croppedLayers = cropWanted;
      st = scan();
      if (!st.count) return { croppedLayers, shiftY: 0, grounded: false };
    }
  }

  const shiftY = -st.minY;
  if (shiftY !== 0) {
    for (const [name, store] of [...voxels.entries()]) {
      const next = new Map<string, string>();
      for (const [k, v] of store) {
        const i1 = k.indexOf(',');
        const i2 = k.indexOf(',', i1 + 1);
        const x = k.slice(0, i1);
        const y = Number(k.slice(i1 + 1, i2));
        const z = k.slice(i2 + 1);
        next.set(`${x},${y + shiftY},${z}`, v);
      }
      voxels.set(name, next);
    }
  }
  return { croppedLayers, shiftY, grounded: true };
}

/**
 * Konversi clip animasi forge-mesh-v4 (V4CustomAnimationClip, sinus kontinu) ->
 * klip keyframe battle2 ([timeRatio, [rx,ry,rz°], [dx,dy,dz vox]]).
 * - rotX/Y/Z: amp radians -> derajat
 * - posY/posZ: amp meter -> voxel (10 cm default)
 * - scaleY: tidak didukung battle2, dilewati dengan warning
 * Nama klip dinormalisasi: run/jog/sprint -> move, rest/breath -> rest; durasi = 1 siklus sinus.
 */
function convertForgeAnimations(
  clips: Array<Record<string, unknown>> | undefined,
  partNameMap: Record<string, string>,
  voxelM: number,
  warnings: string[]
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!Array.isArray(clips)) return out;
  for (const clip of clips) {
    const rawName = String(clip.name ?? clip.id ?? 'clip');
    const lower = rawName.toLowerCase();
    const name = /run|jog|sprint|move|fly|swim|glide/.test(lower) ? 'move'
      : /attack|hit|swing|slash/.test(lower) ? 'attack'
      : /death|die|dead/.test(lower) ? 'death'
      : /rest|breath|idle/.test(lower) ? 'rest'
      : rawName.replace(/\s+/g, '_');
    const tracksRaw = (clip.tracks as Array<Record<string, unknown>>) ?? [];
    if (!tracksRaw.length) continue;

    // Durasi = satu siklus sinus penuh (freq dominan), clamp sesuai kontrak.
    const freqs = tracksRaw.map((t) => (typeof t.freq === 'number' && t.freq > 0 ? t.freq : 0)).filter((f) => f > 0);
    const maxFreq = freqs.length ? Math.max(...freqs) : 0;
    const duration = maxFreq > 0 ? Math.max(0.05, Math.min(30, (2 * Math.PI) / maxFreq)) : 1.6;

    // Akumulasi per part: rot[3] derajat, pos[3] voxel per sample time.
    const perPart = new Map<string, { rot: number[][]; pos: number[][] }>();
    for (const tr of tracksRaw) {
      const axis = String(tr.axis ?? '');
      const amp = typeof tr.amp === 'number' ? tr.amp : 0;
      const freq = typeof tr.freq === 'number' && tr.freq > 0 ? tr.freq : 1;
      const phase = typeof tr.phase === 'number' ? tr.phase : 0;
      const offset = typeof tr.offset === 'number' ? tr.offset : 0;
      // Jumlah siklus penuh per klip (dibulatkan supaya keyframe t=1 = t=0).
      // Dulu ada faktor duration*freq*2π ekstra → ~6,28 siklus ter-alias jadi
      // 5 keyframe acak, sehingga move fauna praktis diam (bdk. 4 fase langkah).
      const cycles = maxFreq > 0 ? Math.max(1, Math.round(freq / maxFreq)) : 1;
      const partRaw = String(tr.part ?? '');
      const part = MARS_PART_MAP[partRaw] ?? partNameMap[partRaw] ?? partRaw;
      if (axis === 'scaleY') {
        warnings.push(`klip "${rawName}": scaleY pada ${partRaw} dilewati (battle2 tanpa track skala)`);
        continue;
      }
      if (!['rotX', 'rotY', 'rotZ', 'posY', 'posZ'].includes(axis)) continue;
      let slot = perPart.get(part);
      if (!slot) {
        slot = { rot: [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]], pos: [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]] };
        perPart.set(part, slot);
      }
      const samples = 5;
      for (let i = 0; i < samples; i++) {
        const tRatio = i / (samples - 1);
        const val = offset + Math.sin(tRatio * cycles * 2 * Math.PI + phase) * amp;
        if (axis.startsWith('rot')) {
          const deg = (val * 180) / Math.PI;
          slot.rot[i][axis === 'rotX' ? 0 : axis === 'rotY' ? 1 : 2] += deg;
        } else {
          const vox = val / voxelM;
          slot.pos[i][axis === 'posY' ? 1 : 2] += vox;
        }
      }
    }
    const tracks: Record<string, unknown> = {};
    for (const [part, slot] of perPart) {
      const keys: unknown[] = [];
      let anyMotion = false;
      for (let i = 0; i < 5; i++) {
        const tRatio = i / 4;
        const hasRot = slot.rot[i].some((v) => Math.abs(v) > 0.01);
        const hasPos = slot.pos[i].some((v) => Math.abs(v) > 0.01);
        if (hasRot || hasPos) anyMotion = true;
        const kf: unknown[] = hasRot ? [tRatio, slot.rot[i]] : [tRatio, [0, 0, 0]];
        if (hasPos) kf.push(slot.pos[i]);
        keys.push(kf);
      }
      // Part yang bergerak harus menyimpan SEMUA 5 keyframe (termasuk yang
      // nilainya nol di t=0/0,5) supaya loop 4 fase utuh: netral → langkah A →
      // netral → langkah B → netral. Dulu key nol dibuang sehingga kaki hanya
      // punya 2 key dan frame netral ter-extrapolasi aneh.
      if (anyMotion && keys.length >= 2) tracks[part] = keys;
    }
    if (Object.keys(tracks).length) {
      const framesRaw = typeof clip.frames === 'number' && Number.isFinite(clip.frames)
        ? Math.max(1, Math.min(8, Math.round(clip.frames)))
        : undefined;
      out[name] = {
        duration,
        loop: !/attack|death/.test(name),
        tracks,
        ...(framesRaw !== undefined ? { frames: framesRaw } : {}),
      };
    }
  }
  return out;
}

/**
 * Konversi `customAnimations[]` (format keyframe Mars/dustforge:
 * `{ id, label, duration, loop, keyframes: [{ t, rootPos, rootRot, parts }] }`)
 * menjadi klip FK battle2 (`[t, [rx,ry,rz]°, [dx,dy,dz] voxel]`).
 * Rotasi/keyframe dalam radian & posisi root dalam meter.
 */
export interface CustomAnimConvertOptions {
  /** 'forge' = ikuti nama part asli rig forge (exact, seperti bone Battleforge); 'mars' = taxonomy MARS. */
  source?: 'mars' | 'forge';
  /** Pivot root part (meter, world) tempat rotasi rootPos/rootRot dikompensasi. */
  rootPivotMeters?: [number, number, number];
  /** Tinggi aset (meter) — skala rootPos seperti heightScale Battleforge. */
  heightMeters?: number;
  /** True bila target renderer punya bone virtual spine/neck (V4MeshRenderer). */
  virtualBones?: boolean;
}

function convertCustomKeyframeAnimations(
  clips: unknown,
  partNameMap: Record<string, string>,
  existingParts: Record<string, unknown>,
  voxelM: number,
  mirror: boolean,
  warnings: string[],
  opts: CustomAnimConvertOptions = {},
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!Array.isArray(clips)) return out;
  const rad2deg = 180 / Math.PI;
  const round1 = (v: number) => Math.round(v * 10) / 10;
  const vec3 = (raw: unknown): [number, number, number] => {
    if (!Array.isArray(raw)) return [0, 0, 0];
    const x = Number(raw[0]), y = Number(raw[1]), z = Number(raw[2]);
    return [Number.isFinite(x) ? x : 0, Number.isFinite(y) ? y : 0, Number.isFinite(z) ? z : 0];
  };
  const mul3 = (a: number[], b: number[]): number[] => {
    const o: number[] = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      let v = 0;
      for (let k = 0; k < 3; k++) v += a[r * 3 + k] * b[k * 3 + c];
      o.push(v);
    }
    return o;
  };
  // Euler XYZ ala THREE (dipakai Battleforge & engine voxelPT): R = Rx * Ry * Rz.
  // Sama dengan eulerMat() milik normalisasi primitif.
  const poseEulerMat = (rot: [number, number, number]): number[] => {
    const [rx, ry, rz] = rot;
    const cx = Math.cos(rx), sx = Math.sin(rx);
    const cy = Math.cos(ry), sy = Math.sin(ry);
    const cz = Math.cos(rz), sz = Math.sin(rz);
    const rxM = [1, 0, 0, 0, cx, -sx, 0, sx, cx];
    const ryM = [cy, 0, sy, 0, 1, 0, -sy, 0, cy];
    const rzM = [cz, -sz, 0, sz, cz, 0, 0, 0, 1];
    return mul3(rxM, mul3(ryM, rzM));
  };
  const poseMatToEuler = (m: number[]): [number, number, number] => {
    const sy = Math.max(-1, Math.min(1, m[2]));
    const ry = Math.asin(sy);
    if (Math.abs(sy) < 0.99999) {
      return [Math.atan2(-m[5], m[8]), ry, Math.atan2(-m[1], m[0])];
    }
    return [Math.atan2(m[3], m[4]) * (sy >= 0 ? 1 : -1), ry, 0];
  };
  const isForge = opts.source === 'forge';
  const hasVirtual = isForge && !!opts.virtualBones;
  const mapBone = (bone: string): string | null => {
    if (isForge) {
      // Rig Battleforge punya bone bernama part asli (mis. armR/legR) plus
      // spine & neck sintetis. Key taxonomy MARS (rightUpperArm, ...) TIDAK
      // dipakai bila part tersebut tidak ada di sumber forge — jangan sampai
      // double-rotate (armR + rightUpperArm dijumlahkan).
      const direct = partNameMap[bone];
      if (direct && existingParts[direct]) return direct;
      if (existingParts[bone]) return bone;
      if (bone === 'spine' && existingParts.torso) return hasVirtual ? 'spine' : 'torso';
      if (bone === 'neck' && existingParts.head) return hasVirtual ? 'neck' : 'head';
      return null;
    }
    const target = MARS_PART_MAP[bone] ?? partNameMap[bone] ?? bone;
    return existingParts[target] ? target : null;
  };
  const rootPart = existingParts.pelvis
    ? 'pelvis'
    : existingParts.torso
      ? 'torso'
      : Object.keys(existingParts)[0] ?? 'pelvis';
  const rootPivot = opts.rootPivotMeters ?? [0, 0, 0];
  const heightScale = Math.max(0.4, Math.min(2.2, opts.heightMeters ?? 1));

  for (const rawClip of clips as Array<Record<string, unknown>>) {
    if (!rawClip || typeof rawClip !== 'object') continue;
    const kfs = Array.isArray(rawClip.keyframes) ? (rawClip.keyframes as Array<Record<string, unknown>>) : [];
    if (kfs.length < 2) continue;
    const rawId = String(rawClip.id ?? rawClip.name ?? 'custom');
    const rawLabel = String(rawClip.label ?? '');
    const lower = `${rawId} ${rawLabel}`.toLowerCase();
    // Nama klip game baru: 'move' (jalan) & 'rest' (diam). Regex SAMA dengan
    // battleforge src/lib/animMapping.ts.
    const name = /run|jog|sprint|lari|move/.test(lower) ? 'move'
      : /attack|slash|swing|thrust|stab|tusuk|tebas|serang|hit|melee|battle_slash/.test(lower) ? 'attack'
      : /death|die|dead|mati/.test(lower) ? 'death'
      : /rest|breath|diam|idle/.test(lower) ? 'rest'
      : rawId.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'custom_clip';

    const sorted = kfs
      .map((kf) => ({ kf, t: Math.max(0, Math.min(1, Number(kf.t ?? 0) || 0)) }))
      .sort((a, b) => a.t - b.t);

    const frames: Array<{
      t: number;
      rot: Map<string, [number, number, number]>;
      pos: Map<string, [number, number, number]>;
      vis: Map<string, boolean>;
      rootRot: [number, number, number];
      rootPos: [number, number, number];
    }> = [];
    let hasRootMotion = false;
    for (const { kf, t } of sorted) {
      const agg = new Map<string, [number, number, number]>();
      const addRot = (target: string, r: [number, number, number]) => {
        const cur = agg.get(target) ?? [0, 0, 0];
        cur[0] += r[0]; cur[1] += r[1]; cur[2] += r[2];
        agg.set(target, cur);
      };
      const partsPose = (kf.parts && typeof kf.parts === 'object' ? kf.parts : {}) as Record<string, unknown>;
      for (const [bone, rRaw] of Object.entries(partsPose)) {
        const target = mapBone(bone);
        if (!target) continue;
        addRot(target, vec3(rRaw));
      }
      // Translasi part (partsPos, meter author) — dipakai gizmo Translate
      // Battleforge. Dikonversi ke voxel (offset / voxelM) supaya ikut tampil
      // di game dan bake, bukan cuma di preview Battleforge.
      const aggPos = new Map<string, [number, number, number]>();
      const partsPosPose = (kf.partsPos && typeof kf.partsPos === 'object' ? kf.partsPos : {}) as Record<string, unknown>;
      for (const [bone, pRaw] of Object.entries(partsPosPose)) {
        const target = mapBone(bone);
        if (!target) continue;
        const d = vec3(pRaw);
        const cur = aggPos.get(target) ?? [0, 0, 0];
        cur[0] += d[0]; cur[1] += d[1]; cur[2] += d[2];
        aggPos.set(target, cur);
      }
      // Visibilitas part per keyframe: `hiddenParts: string[]`, `partsVisible: Record<string, boolean>`,
      // dan/atau `partsHidden: Record<string, boolean>` (kompatibel penuh dengan Battleforge).
      const visMap = new Map<string, boolean>();
      if (Array.isArray(kf.hiddenParts)) {
        for (const rawBone of kf.hiddenParts) {
          const target = mapBone(String(rawBone));
          if (target) visMap.set(target, false);
        }
      }
      const partsHiddenPose = (kf.partsHidden && typeof kf.partsHidden === 'object' ? kf.partsHidden : null) as Record<string, unknown> | null;
      if (partsHiddenPose) {
        for (const [bone, hRaw] of Object.entries(partsHiddenPose)) {
          const target = mapBone(bone);
          if (target && typeof hRaw === 'boolean') visMap.set(target, !hRaw);
        }
      }
      const partsVisPose = (kf.partsVisible && typeof kf.partsVisible === 'object' ? kf.partsVisible : null) as Record<string, unknown> | null;
      if (partsVisPose) {
        for (const [bone, vRaw] of Object.entries(partsVisPose)) {
          const target = mapBone(bone);
          if (target && typeof vRaw === 'boolean') visMap.set(target, vRaw);
        }
      }
      const rootRot = vec3(kf.rootRot);
      const rootPos = vec3(kf.rootPos);
      if (rootRot[0] || rootRot[1] || rootRot[2] || rootPos[0] || rootPos[1] || rootPos[2]) {
        hasRootMotion = true;
      }
      frames.push({ t, rot: agg, pos: aggPos, vis: visMap, rootRot, rootPos });
    }

    const touched = new Set<string>();
    const hasVisToggle = new Set<string>();
    for (const f of frames) {
      for (const k of f.rot.keys()) touched.add(k);
      for (const k of f.pos.keys()) touched.add(k);
      for (const [k, v] of f.vis.entries()) {
        touched.add(k);
        if (v === false) hasVisToggle.add(k);
      }
    }
    if (hasRootMotion) touched.add(rootPart);
    const tracks: Record<string, unknown> = {};
    for (const target of touched) {
      if (!existingParts[target] && !(hasVirtual && (target === 'spine' || target === 'neck'))) continue;
      const trackHasHidden = hasVisToggle.has(target);
      const keys: unknown[] = [];
      for (const f of frames) {
        const own = f.rot.get(target) ?? [0, 0, 0];
        let rotDeg: [number, number, number];
        let rootPosVox: [number, number, number] = [0, 0, 0];
        const ownPos = f.pos.get(target) ?? [0, 0, 0];
        let posVox: [number, number, number] = [0, 0, 0];
        if (voxelM > 0) {
          posVox = [
            round1(((mirror ? -1 : 1) * ownPos[0]) / voxelM),
            round1(ownPos[1] / voxelM),
            round1(ownPos[2] / voxelM),
          ];
        }
        if (target === rootPart && hasRootMotion) {
          // Battleforge: motionRoot memutar seluruh rig di origin lalu posisi
          // rootPos dikali heightScale; root part (pelvis) berputar di pivot P.
          // Dalam satu bone battle2: R = R_root * R_own dan translasi bone
          // d = T_root + (R_root - I) * P (kompensasi pivot agar titik P tidak
          // ikut berpindah saat root berputar).
          const Rroot = poseEulerMat(f.rootRot);
          const Rtot = mul3(Rroot, poseEulerMat(own));
          const e = poseMatToEuler(Rtot);
          rotDeg = [
            round1(e[0] * rad2deg),
            round1((mirror ? -1 : 1) * e[1] * rad2deg),
            round1((mirror ? -1 : 1) * e[2] * rad2deg),
          ];
          const tr: [number, number, number] = [
            f.rootPos[0] * heightScale,
            f.rootPos[1] * heightScale,
            f.rootPos[2] * heightScale,
          ];
          const P: [number, number, number] = [
            rootPivot[0] ?? 0,
            rootPivot[1] ?? 0,
            rootPivot[2] ?? 0,
          ];
          const dx = tr[0] + (Rroot[0] - 1) * P[0] + Rroot[1] * P[1] + Rroot[2] * P[2];
          const dy = tr[1] + Rroot[3] * P[0] + (Rroot[4] - 1) * P[1] + Rroot[5] * P[2];
          const dz = tr[2] + Rroot[6] * P[0] + Rroot[7] * P[1] + (Rroot[8] - 1) * P[2];
          if (voxelM > 0) {
            rootPosVox = [
              round1(((mirror ? -1 : 1) * dx) / voxelM),
              round1(dy / voxelM),
              round1(dz / voxelM),
            ];
          }
        } else {
          rotDeg = [
            round1(own[0] * rad2deg),
            round1((mirror ? -1 : 1) * own[1] * rad2deg),
            round1((mirror ? -1 : 1) * own[2] * rad2deg),
          ];
        }
        const visFlag = f.vis.get(target) ?? true;
        if (target === rootPart && hasRootMotion) {
          const sumPos: [number, number, number] = [
            round1(rootPosVox[0] + posVox[0]),
            round1(rootPosVox[1] + posVox[1]),
            round1(rootPosVox[2] + posVox[2]),
          ];
          if (trackHasHidden) keys.push([f.t, rotDeg, sumPos, visFlag]);
          else keys.push([f.t, rotDeg, sumPos]);
        } else if (trackHasHidden) {
          keys.push([f.t, rotDeg, posVox, visFlag]);
        } else if (posVox[0] || posVox[1] || posVox[2]) {
          keys.push([f.t, rotDeg, posVox]);
        } else {
          keys.push([f.t, rotDeg]);
        }
      }
      if (keys.length >= 2) tracks[target] = keys;
    }
    if (!Object.keys(tracks).length) {
      warnings.push(`animasi kustom "${rawId}" dilewati (tidak ada part yang cocok)`);
      continue;
    }
    const durRaw = Number(rawClip.duration);
    const duration = Number.isFinite(durRaw) && durRaw > 0.05 ? Math.min(30, durRaw) : 1;
    const framesRaw = typeof rawClip.frames === 'number' && Number.isFinite(rawClip.frames)
      ? Math.max(1, Math.min(8, Math.round(rawClip.frames)))
      : undefined;
    out[name] = {
      duration,
      loop: name === 'attack' || name === 'death' ? false : rawClip.loop !== false,
      tracks,
      ...(framesRaw !== undefined ? { frames: framesRaw } : {}),
    };
  }
  return out;
}

/**
 * Konversi blueprint forge-mesh-v4 (forge3D v4MeshEngine) -> aset voxel battle2.
 * Tiap part di-rasterisasi di ruang lokal lalu di-splat ke grid dunia (dengan rotasi Euler + pos).
 */
/** Progress voxelisasi bertahap (PLAN-VOXELIZER-CEPAT Fase 1): satu yield = satu irisan kerja. */
export interface VoxelProgress {
  partIndex: number;
  partCount: number;
  voxelsDone: number;
}

/**
 * Generator inti converter forge (dulu `forgeMeshV4ToVoxelAsset` sync).
 * Yield tiap ~12 ms kerja di dalam loop isi volume supaya browser sempat
 * bernapas; driver sync mengabaikan yield (perilaku lama), driver async
 * menunggu macrotask di tiap yield. Hasil (asset + warnings) IDENTIK
 * di kedua driver — yield tidak mengubah satu pun voxel.
 */
function* forgeMeshV4ToVoxelAssetGen(
  rawSrc: Record<string, unknown>,
  opts: ForgeMeshV4Options = {},
): Generator<VoxelProgress, ConvertResult, void> {
  const warnings: string[] = [];
  // Post-process grounding sumber sebelum voxelisasi: flora/bangunan/karakter
  // (kecuali drone/burung/pesawat) selalu menapak tanah minY = 0.
  const src = groundV4Source(rawSrc);
  const rawParts = (src.parts as MeshPart[]) ?? [];
  if (!Array.isArray(rawParts) || rawParts.length === 0) throw new Error('Blueprint forge-mesh-v4 tidak memiliki array "parts".');
  const parts = rawParts.map(normalizeForgePart);

  // Auto-fit tinggi: estimasi dari pos.y + bound lokal tiap part (pos sudah dinormalisasi).
  let metersH = 0;
  for (const p of parts) {
    const pos = Array.isArray(p.pos) ? p.pos : ([0, 0, 0] as [number, number, number]);
    try {
      const top = pos[1] + meshPartBoundY(p);
      if (top > metersH) metersH = top;
    } catch { /* skip */ }
  }
  let scale = opts.scale ?? 1;
  let K: number;
  if (opts.voxelCm !== undefined) {
    K = 1 / (opts.voxelCm / 100);
    void scale;
  } else {
    if (metersH > 0) {
      const target = opts.fitHeightVox ?? 20;
      scale = (target * VOX) / metersH;
    }
    K = scale / VOX;
  }
  // `voxelScale` in the V4 JSON scales the whole asset (2 = twice as large).
  K *= v4AssetScale(src);
  const mirror = resolveV4MirrorX(src, opts.mirrorX);
  const straighten = opts.straightenLimbs !== false;

  // Precompute axis-alignment transform for humanoid limbs (armL, armR, legL, legR)
  // so slightly tilted arms/legs voxelize dead-straight with zero stair-stepping,
  // and their original tilt is restored cleanly as an FK base rotation offset.
  const limbAlign = new Map<string, {
    pivotW: [number, number, number];
    Rfwd: number[];
    invR: number[];
    baseRotDeg: [number, number, number];
  }>();
  if (straighten) {
    const limbParts = new Map<string, MeshPart[]>();
    for (const p of parts) {
      const target = MARS_PART_MAP[p.part];
      if (target === 'armL' || target === 'armR' || target === 'legL' || target === 'legR') {
        if (!limbParts.has(target)) limbParts.set(target, []);
        limbParts.get(target)!.push(p);
      }
    }
    for (const [limb, lps] of limbParts) {
      if (!lps.length) continue;
      // Compute top (shoulder/hip) and bottom (hand/foot) centers in mirrored world meters
      let topY = -Infinity, botY = Infinity;
      let topSumX = 0, topSumZ = 0, topN = 0;
      let botSumX = 0, botSumZ = 0, botN = 0;
      const samples: Array<{ x: number; y: number; z: number }> = [];
      for (const p of lps) {
        // Ignore hands/feet (which stick forward +Z like boots) when computing the limb axis
        if (/foot|hand/i.test(p.part)) continue;
        const pos = (Array.isArray(p.pos) ? p.pos : [0, 0, 0]) as [number, number, number];
        const mx = (mirror ? -1 : 1) * pos[0];
        if (p.kind === 'cylinder' || p.kind === 'cone') {
          if (p.y0 !== undefined && p.y1 !== undefined) {
            const R = eulerMat(p.rot);
            const a = applyMat(R, [(p.x0 as number) ?? 0, p.y0 as number, (p.z0 as number) ?? 0]);
            const b = applyMat(R, [(p.x1 as number) ?? 0, p.y1 as number, (p.z1 as number) ?? 0]);
            samples.push({ x: (mirror ? -1 : 1) * (pos[0] + a[0]), y: pos[1] + a[1], z: pos[2] + a[2] });
            samples.push({ x: (mirror ? -1 : 1) * (pos[0] + b[0]), y: pos[1] + b[1], z: pos[2] + b[2] });
            continue;
          }
        }
        samples.push({ x: mx, y: pos[1], z: pos[2] });
      }
      for (const s of samples) {
        if (s.y > topY) topY = s.y;
        if (s.y < botY) botY = s.y;
      }
      if (topY - botY < 0.15) continue;
      for (const s of samples) {
        if (s.y >= topY - 0.08) { topSumX += s.x; topSumZ += s.z; topN++; }
        if (s.y <= botY + 0.08) { botSumX += s.x; botSumZ += s.z; botN++; }
      }
      if (!topN || !botN) continue;
      const pivX = topSumX / topN, pivY = topY, pivZ = topSumZ / topN;
      const dx = botSumX / botN - pivX;
      const dy = botY - pivY; // negative (downward)
      const dz = botSumZ / botN - pivZ;
      const lenXZ = Math.hypot(dx, dz);
      const totalDeg = (Math.atan2(lenXZ, Math.abs(dy)) * 180) / Math.PI;
      // Only straighten clearly tilted limbs (6°..35°); near-vertical legs/arms already align cleaner naturally
      if (totalDeg < 6 || totalDeg > 35) continue;
      // Exact closed-form Rz(rz) * Rx(rx) mapping [0, -1, 0] -> normalized [nx, ny, nz]
      const len = Math.hypot(dx, dy, dz) || 1;
      const nx = dx / len, ny = dy / len, nz = dz / len;
      const rx = Math.asin(Math.max(-1, Math.min(1, -nz)));
      const rz = Math.atan2(nx, -ny);
      const Rfwd = eulerMat([rx, 0, rz]);
      const invR = [
        Rfwd[0], Rfwd[3], Rfwd[6],
        Rfwd[1], Rfwd[4], Rfwd[7],
        Rfwd[2], Rfwd[5], Rfwd[8],
      ];
      limbAlign.set(limb, {
        pivotW: [pivX, pivY, pivZ],
        Rfwd,
        invR,
        baseRotDeg: [(rx * 180) / Math.PI, 0, (rz * 180) / Math.PI],
      });
    }
  }

  // Straighten part miring LAINNYA (matrix OBB/PCA) — opsi testing
  // `straightenParts`: part di-voxelize lurus di frame A, tilt asli kembali
  // sebagai base rotation FK (A⁻¹) di track — data voxel TIDAK dirotasi.
  const partAlign = new Map<string, AlignTransform>();
  if (opts.straightenParts) {
    const LIMB_TARGETS = new Set(['armL', 'armR', 'legL', 'legR']);
    // Pre-pass penamaan target custom — replikasi deterministik customMap di loop bawah.
    const preCustom: Record<string, string> = {};
    const taken = new Set<string>(CANON_ORDER);
    const targetOfRaw = new Map<string, string>();
    for (const p of parts) {
      const raw = String(p.part || 'extra');
      const mapped = MARS_PART_MAP[raw];
      if (mapped) { targetOfRaw.set(raw, mapped); continue; }
      if (opts.keepCustomParts === false) continue;
      if (!preCustom[raw]) {
        preCustom[raw] = taken.has(raw) ? 'x_' + raw : raw;
        taken.add(preCustom[raw]);
      }
      targetOfRaw.set(raw, preCustom[raw]);
    }
    const groups = new Map<string, MeshPart[]>();
    for (const p of parts) {
      const t = targetOfRaw.get(String(p.part || 'extra'));
      if (!t || LIMB_TARGETS.has(t)) continue;
      const g = groups.get(t) ?? [];
      g.push(p);
      groups.set(t, g);
    }
    for (const [t, g] of groups) {
      const align = buildPartAlign(new Map([[t, g]]), mirror, K);
      if (align.size) partAlign.set(t, align.get(t)!);
    }
  }

  const pal = new PaletteBuilder();
  const lights: Record<string, { glow?: number; blink?: [number, number] }> = {};
  const voxels = new Map<string, Map<string, string>>();
  const customMap: Record<string, string> = {};
  const customOrder: string[] = [];
  const unsupported = new Set<string>();
  const partNameMap: Record<string, string> = {};
  let skippedCustomParts = 0;
  // Fase 1: penghitung kunjungan voxel + waktu yield terakhir (generator).
  let voxVisited = 0;
  let lastYieldAt = performance.now();

  for (let pi = 0; pi < parts.length; pi++) {
    const p = parts[pi];
    let target = MARS_PART_MAP[p.part];
    if (!target) {
      const raw = String(p.part || 'extra');
      if (opts.keepCustomParts !== false) {
        if (!customMap[raw]) {
          const taken = new Set([...CANON_ORDER, ...Object.values(customMap)]);
          customMap[raw] = taken.has(raw) ? 'x_' + raw : raw;
          customOrder.push(customMap[raw]);
          voxels.set(customMap[raw], new Map());
        }
        target = customMap[raw];
      } else { skippedCustomParts++; continue; }
    }
    partNameMap[p.part] = target;
    if (!voxels.has(target)) voxels.set(target, new Map());
    const store = voxels.get(target)!;

    const pos = (Array.isArray(p.pos) ? p.pos : [0, 0, 0]) as [number, number, number];
    const R = eulerMat(p.rot);
    const s = Array.isArray(p.scale) ? p.scale : [1, 1, 1];
    let base = hexOf(p.color, '#888888');
    if (p.emissive) base = hexOf(p.emissiveColor as string | undefined, base);

    const padM = (opts.volumeOffsetCm ?? 0) / 100;
    const padPos = Math.max(0, padM);
    const bnd = meshPartLocalBounds(p, padPos);
    const align = limbAlign.get(target) ?? partAlign.get(target);
    const invPartR = [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]];

    // Extrude tipis (bilah pedang, perisai, panel): supersampling 3×3×3 dengan
    // ambang 0.45 membuang part yang tebal/lebarnya < 1 voxel. Deteksi di sini
    // lalu rasterisasi sheet 2D eksplisit dengan tebal minimal 1 voxel.
    let thinExtrudePoly: Array<[number, number]> | null = null;
    let thinExtrudeHoles: Array<Array<[number, number]>> = [];
    let thinExtrudeAxis: 'x' | 'y' | 'z' = 'z';
    if (p.kind === 'extrude') {
      const poly = ((p.shape ?? p.contour) as Array<[number, number]> | undefined) ?? [];
      if (poly.length >= 3) {
        let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
        for (const [u, v] of poly) { u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
        const axis = ((p.axis as string) ?? 'z') as 'x' | 'y' | 'z';
        const depth = Math.max(0.002, mnum(p, 'depth', 0.1) + padM * 2);
        const su = axis === 'x' ? (s[1] || 1) : (s[0] || 1);
        const sv = axis === 'z' ? (s[1] || 1) : (s[2] || 1);
        const sd = axis === 'x' ? (s[0] || 1) : axis === 'y' ? (s[1] || 1) : (s[2] || 1);
        const minVox = Math.min(
          Math.abs(u1 - u0) * Math.abs(su) * K,
          Math.abs(v1 - v0) * Math.abs(sv) * K,
          depth * Math.abs(sd) * K
        );
        if (minVox < 1.05) {
          thinExtrudePoly = poly;
          thinExtrudeHoles = Array.isArray(p.holes) ? (p.holes as Array<Array<[number, number]>>) : [];
          thinExtrudeAxis = axis;
        }
      }
    }

    // Target grid bounds (in aligned voxel space if `align` is active, else primitive local space)
    let gx0: number, gx1: number, gy0: number, gy1: number, gz0: number, gz1: number;
    if (align) {
      let ax0 = Infinity, ax1 = -Infinity, ay0 = Infinity, ay1 = -Infinity, az0 = Infinity, az1 = -Infinity;
      for (const cx of [bnd.x0, bnd.x1])
        for (const cy of [bnd.y0, bnd.y1])
          for (const cz of [bnd.z0, bnd.z1]) {
            const w = applyMat(R, [cx * (s[0] || 1), cy * (s[1] || 1), cz * (s[2] || 1)]);
            const mx = (mirror ? -1 : 1) * (w[0] + pos[0]);
            const my = w[1] + pos[1];
            const mz = w[2] + pos[2];
            const st = applyMat(align.invR, [mx - align.pivotW[0], my - align.pivotW[1], mz - align.pivotW[2]]);
            const tx = st[0] + align.pivotW[0], ty = st[1] + align.pivotW[1], tz = st[2] + align.pivotW[2];
            if (tx < ax0) ax0 = tx; if (tx > ax1) ax1 = tx;
            if (ty < ay0) ay0 = ty; if (ty > ay1) ay1 = ty;
            if (tz < az0) az0 = tz; if (tz > az1) az1 = tz;
          }
      gx0 = Math.floor(ax0 * K) - 1; gx1 = Math.ceil(ax1 * K) + 1;
      gy0 = Math.floor(ay0 * K) - 1; gy1 = Math.ceil(ay1 * K) + 1;
      gz0 = Math.floor(az0 * K) - 1; gz1 = Math.ceil(az1 * K) + 1;
    } else {
      gx0 = Math.floor(bnd.x0 * K) - 1; gx1 = Math.ceil(bnd.x1 * K) + 1;
      gy0 = Math.floor(bnd.y0 * K) - 1; gy1 = Math.ceil(bnd.y1 * K) + 1;
      gz0 = Math.floor(bnd.z0 * K) - 1; gz1 = Math.ceil(bnd.z1 * K) + 1;
    }

    const yMinM = bnd.y0;
    const yMaxM = bnd.y1;
    const opacityOverride = parseDitherAlpha(opts.opacity);
    const partAlpha = opacityOverride ?? parseDitherAlpha(p.opacity ?? p.density ?? p.dither);
    let shapeYielded = 0;
    let storedAny = 0;
    const fillThreshold = Math.max(0.04, Math.min(0.95, opts.fillThreshold ?? 0.45));
    const SS = opts.surfaceOnly ? 1 : 3; // subsample 3×3×3 per target voxel (surface-only: 1×1×1, sample tengah saja)
    const totalSamples = SS * SS * SS;
    const minHits = Math.max(1, Math.ceil(fillThreshold * totalSamples));
    const sxInv = 1 / (s[0] || 1), syInv = 1 / (s[1] || 1), szInv = 1 / (s[2] || 1);
    const toLocal = (wxA: number, wyA: number, wzA: number): [number, number, number] => {
      if (!align) {
        return [wxA * (s[0] || 1), wyA * (s[1] || 1), wzA * (s[2] || 1)];
      }
      // Inverse map: aligned voxel point -> world -> un-mirrored -> primitive local
      const fw = applyMat(align.Rfwd, [wxA - align.pivotW[0], wyA - align.pivotW[1], wzA - align.pivotW[2]]);
      const umx = (mirror ? -1 : 1) * (fw[0] + align.pivotW[0]) - pos[0];
      const umy = fw[1] + align.pivotW[1] - pos[1];
      const umz = fw[2] + align.pivotW[2] - pos[2];
      const loc = applyMat(invPartR, [umx, umy, umz]);
      return [loc[0] * sxInv, loc[1] * syInv, loc[2] * szInv];
    };
    // Triangle surface sampling ala voxelgenerator4.html (agen 68, 26 Des):
    // tessellate part jadi segitiga, sample permukaan tiap segitiga
    // (barycentric, st tanpa cap 48), tandai voxel yang dilewati permukaan.
    // Menggantikan iterasi SELURUH bbox (jutaan voxel) — v4.html: citadel
    // 20cm = 0,3 dtk vs game 17 dtk. Warna per segitiga = pickColorLocal di
    // Y lokal centroid (sama seperti warna per-voxel jalur bbox — gradien
    // 3 warna per part, palet tidak meledak). Dither memakai indeks voxel
    // dunia (pola beda dari jalur bbox yang memakai indeks lokal, densitas
    // sama). Bila tessellasi gagal, triDone tetap false -> jalur bbox.
    let triDone = false;
    const useTriMesh = opts.surfaceMesh === true && typeof opts.tessellatePart === 'function';
    if (useTriMesh) {
      try {
        // Wajib pakai part asli (rawParts[pi]), BUKAN `p` hasil normalizeForgePart:
        // normalizeForgePart memindahkan midpoint segmen cylinder/cone (x0..y1..z1)
        // ke `pos` lalu me-reset x0..z1 jadi relatif, sedangkan tessellateV4Part
        // membaca x0..z1 sebagai koordinat dunia dengan pos=[0,0,0] — tanpa ini
        // seluruh cylinder/cone ber-endpoint meloncat ke origin (0,0,0).
        const mesh = opts.tessellatePart!(rawParts[pi] as unknown as Record<string, unknown>);
        const triPos = mesh.pos;
        const triCount = Math.floor(triPos.length / 9);
        const VOX_EPS = 1e-6;
        // Indeks voxel dunia dari titik dunia (meter) — rumus yang sama
        // dengan wx/wy/wz jalur bbox (floor(W*K), cermin X bila mirror;
        // align: peta dulu ke frame aligned via invR).
        const worldVoxel = (wxM: number, wyM: number, wzM: number): [number, number, number] => {
          if (!align) {
            return [
              Math.floor((mirror ? -1 : 1) * wxM * K + VOX_EPS),
              Math.floor(wyM * K + VOX_EPS),
              Math.floor(wzM * K + VOX_EPS),
            ];
          }
          const mx = (mirror ? -1 : 1) * wxM;
          const st = applyMat(align.invR, [mx - align.pivotW[0], wyM - align.pivotW[1], wzM - align.pivotW[2]]);
          return [
            Math.floor((st[0] + align.pivotW[0]) * K + VOX_EPS),
            Math.floor((st[1] + align.pivotW[1]) * K + VOX_EPS),
            Math.floor((st[2] + align.pivotW[2]) * K + VOX_EPS),
          ];
        };
        const triColorKey = (cx: number, cy: number, cz: number): string => {
          let pyC: number;
          if (!align) {
            pyC = applyMat(invPartR, [cx - pos[0], cy - pos[1], cz - pos[2]])[1];
          } else {
            const mx = (mirror ? -1 : 1) * cx;
            const st = applyMat(align.invR, [mx - align.pivotW[0], cy - align.pivotW[1], cz - align.pivotW[2]]);
            pyC = toLocal(st[0] + align.pivotW[0], st[1] + align.pivotW[1], st[2] + align.pivotW[2])[1];
          }
          return pickColorLocal(p, pyC, yMinM, yMaxM, base, pal);
        };
        const rawPartTex = resolveV4Texture((rawParts[pi] as unknown as Record<string, unknown>)?.texture);
        const hasPartTex = rawPartTex.id > 0 && rawPartTex.strength > 0;
        const texPalCache = new Map<string, string>();
        const applyVoxelTex = (baseKey: string, px: number, py: number, pz: number, nx: number, ny: number, nz: number): string => {
          if (!hasPartTex) return baseKey;
          const m = sampleV4ProceduralAlbedo(rawPartTex, px, py, pz, nx, ny, nz);
          // Quantize multiplier to 10 discrete steps so the voxel palette stays compact.
          const q = Math.round(Math.max(0.4, Math.min(1.15, m)) * 10);
          if (q === 10) return baseKey;
          const ck = `${baseKey}#${q}`;
          const hit = texPalCache.get(ck);
          if (hit) return hit;
          const hex = pal.palette[baseKey];
          if (!hex || hex.length < 7) return baseKey;
          const f = q / 10;
          const r = Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(1, 3), 16) * f)));
          const g = Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(3, 5), 16) * f)));
          const b = Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(5, 7), 16) * f)));
          const shadedHex = `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
          const shadedKey = pal.key(shadedHex);
          texPalCache.set(ck, shadedKey);
          return shadedKey;
        };
        let triPassed = 0;
        for (let t = 0; t < triCount; t++) {
          const i0 = t * 9;
          const ax = triPos[i0], ay = triPos[i0 + 1], az = triPos[i0 + 2];
          const bx = triPos[i0 + 3], by = triPos[i0 + 4], bz = triPos[i0 + 5];
          const cx = triPos[i0 + 6], cy = triPos[i0 + 7], cz = triPos[i0 + 8];
          const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
          const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
          let fnx = e1y * e2z - e1z * e2y;
          let fny = e1z * e2x - e1x * e2z;
          let fnz = e1x * e2y - e1y * e2x;
          const fnl = Math.hypot(fnx, fny, fnz) || 1;
          fnx /= fnl; fny /= fnl; fnz /= fnl;
          const maxE = Math.max(
            Math.hypot(e1x, e1y, e1z),
            Math.hypot(e2x, e2y, e2z),
            Math.hypot(cx - bx, cy - by, cz - bz),
          ) * K;
          // Tanpa cap 48 (v4.html 26 Des): st >= sisi terpanjang (voxel)
          // supaya jarak antar sample <= 1 voxel, tidak ada celah.
          const st = Math.max(1, Math.ceil(maxE * 1.45));
          const key = triColorKey((ax + bx + cx) / 3, (ay + by + cy) / 3, (az + bz + cz) / 3);
          const put = (px: number, py: number, pz: number): void => {
            const [wx, wy, wz] = worldVoxel(px, py, pz);
            if (partAlpha !== null && !ditherKeeps(wx, wy, wz, partAlpha)) return;
            const vk = `${wx},${wy},${wz}`;
            if (!store.has(vk)) {
              store.set(vk, hasPartTex ? applyVoxelTex(key, px, py, pz, fnx, fny, fnz) : key);
              storedAny++;
            }
            triPassed++;
            voxVisited++;
          };
          if (st === 1) {
            put((ax + bx + cx) / 3, (ay + by + cy) / 3, (az + bz + cz) / 3);
          } else {
            for (let i = 0; i <= st; i++) {
              const u = i / st, mj = st - i;
              for (let j = 0; j <= mj; j++) {
                const v = j / st, w = 1 - u - v;
                put(w * ax + u * bx + v * cx, w * ay + u * by + v * cy, w * az + u * bz + v * cz);
              }
            }
          }
          // Yield berkala (satu part besar bisa ribuan segitiga).
          if ((t & 63) === 0) {
            const now = performance.now();
            if (now - lastYieldAt >= 50) {
              lastYieldAt = now;
              yield { partIndex: pi, partCount: parts.length, voxelsDone: voxVisited };
            }
          }
        }
        shapeYielded = triPassed;
        triDone = true;
      } catch (e) {
        unsupported.add(`tessellasi gagal (${p.part}/${p.kind}): ${(e as Error).message}`);
      }
    }
    if (!triDone && !thinExtrudePoly) {
      for (let ix = gx0; ix <= gx1; ix++)
        for (let iy = gy0; iy <= gy1; iy++)
          for (let iz = gz0; iz <= gz1; iz++) {
            // Fase 1: yield berkala di dalam loop isi volume (part besar
            // sendirian bisa makan belasan detik — chunk per-part saja tidak cukup).
            if ((++voxVisited & 1023) === 0) {
              const now = performance.now();
              if (now - lastYieldAt >= 50) {
                lastYieldAt = now;
                yield { partIndex: pi, partCount: parts.length, voxelsDone: voxVisited };
              }
            }
            let hits = 0;
            sampleLoop:
            for (let ax = 0; ax < SS; ax++)
              for (let ay = 0; ay < SS; ay++)
                for (let az = 0; az < SS; az++) {
                  const [px, py, pz] = toLocal((ix + (ax + 0.5) / SS) / K, (iy + (ay + 0.5) / SS) / K, (iz + (az + 0.5) / SS) / K);
                  try {
                    if (meshPartContains(p, px, py, pz, padM)) {
                      hits++;
                      if (hits >= minHits) break sampleLoop;
                    }
                  } catch (e) {
                    unsupported.add((e as Error).message);
                    break sampleLoop;
                  }
                }
            if (hits < minHits) continue;
            shapeYielded++;
            // Deterministic 3D ordered dither / perforation for semi-transparent parts
            // (tree canopies, bushes, smoke, glass, shields). `opacity` / `density` / `dither` in 0..1.
            if (partAlpha !== null && !ditherKeeps(ix, iy, iz, partAlpha)) continue;
            const [, pyC] = toLocal((ix + 0.5) / K, (iy + 0.5) / K, (iz + 0.5) / K);
            const VOX_EPS = 1e-6;
            let wx: number, wy: number, wz: number;
            if (align) {
              wx = ix; wy = iy; wz = iz;
            } else {
              const w = applyMat(R, [((ix + 0.5) / K) * (s[0] || 1), pyC, ((iz + 0.5) / K) * (s[2] || 1)]);
              wx = Math.floor((mirror ? -1 : 1) * (w[0] + pos[0]) * K + VOX_EPS);
              wy = Math.floor((w[1] + pos[1]) * K + VOX_EPS);
              wz = Math.floor((w[2] + pos[2]) * K + VOX_EPS);
            }
            // warna per posisi Y lokal (atas->topColor, bawah->botColor)
            const key = pickColorLocal(p, pyC, yMinM, yMaxM, base, pal);
            store.set(`${wx},${wy},${wz}`, key);
            storedAny++;
          }
    }
    if (p.emissive) {
      const key = pal.key(hexOf(p.emissiveColor as string | undefined, base));
      lights[key] = { glow: Math.max(1.3, p.emissiveIntensity ?? 1.5) };
    }
    // Guarantee continuous >= 1 voxel centerline for thin cylinder/cone/tube segments
    // so shrinking via Volume Offset or coarse voxel size never leaves 0-voxel gaps.
    const stampWorld = (localPt: [number, number, number], colHex: string, overwrite = false) => {
      const w = applyMat(R, [localPt[0] * (s[0] || 1), localPt[1] * (s[1] || 1), localPt[2] * (s[2] || 1)]);
      let wxM = (mirror ? -1 : 1) * (w[0] + pos[0]);
      let wyM = w[1] + pos[1];
      let wzM = w[2] + pos[2];
      const align = limbAlign.get(target) ?? partAlign.get(target);
      if (align) {
        const rel: [number, number, number] = [wxM - align.pivotW[0], wyM - align.pivotW[1], wzM - align.pivotW[2]];
        const st = applyMat(align.invR, rel);
        wxM = st[0] + align.pivotW[0];
        wyM = st[1] + align.pivotW[1];
        wzM = st[2] + align.pivotW[2];
      }
      const wx = Math.floor(wxM * K + 1e-6);
      const wy = Math.floor(wyM * K + 1e-6);
      const wz = Math.floor(wzM * K + 1e-6);
      // Centerline penguat tidak boleh menembus dither jadi garis solid pada kanopi transparan.
      if (partAlpha !== null && !ditherKeeps(wx, wy, wz, partAlpha)) return;
      const vk = `${wx},${wy},${wz}`;
      if (overwrite || !store.has(vk)) {
        store.set(vk, pal.key(colHex));
        storedAny++;
      }
    };
    if (thinExtrudePoly && !triDone) {
      // Rasterisasi sheet 2D: sapuan area poligon pada bidang extrude, lalu
      // dicap pada bidang tengah (1 voxel tebal) untuk depth < ~1.4 voxel.
      const poly = thinExtrudePoly;
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (const [u, v] of poly) { u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
      const axis = thinExtrudeAxis;
      const su = axis === 'x' ? (s[1] || 1) : (s[0] || 1);
      const sv = axis === 'z' ? (s[1] || 1) : (s[2] || 1);
      const sd = axis === 'x' ? (s[0] || 1) : axis === 'y' ? (s[1] || 1) : (s[2] || 1);
      const sdAbs = Math.max(0.05, Math.abs(sd));
      const depthEff = Math.max(0.002, mnum(p, 'depth', 0.1) + padM * 2);
      const du = 0.2 / Math.max(1e-6, K * Math.max(0.05, Math.abs(su)));
      const dv = 0.2 / Math.max(1e-6, K * Math.max(0.05, Math.abs(sv)));
      const nu = Math.max(1, Math.ceil((u1 - u0) / du));
      const nv = Math.max(1, Math.ceil((v1 - v0) / dv));
      const tSamples: number[] = [0];
      if (depthEff * K * sdAbs > 1.4) {
        tSamples.length = 0;
        const step = 0.2 / Math.max(1e-6, K * sdAbs);
        const nt = Math.max(1, Math.ceil(depthEff / step));
        const half = depthEff / 2;
        for (let it = 0; it <= nt; it++) tSamples.push(-half + (it / nt) * depthEff);
      }
      const extentY = Math.max(1e-6, yMaxM - yMinM);
      const hexForY = (ly: number) => {
        const t = (ly - yMinM) / extentY;
        return t >= 2 / 3 ? hexOf(p.topColor, base) : t <= 1 / 3 ? hexOf(p.botColor, base) : base;
      };
      for (let iv = 0; iv < nv; iv++) {
        const v = v0 + ((iv + 0.5) / nv) * (v1 - v0);
        for (let iu = 0; iu < nu; iu++) {
          const u = u0 + ((iu + 0.5) / nu) * (u1 - u0);
          if (!pointInPolygon(u, v, poly)) continue;
          let inHole = false;
          for (const h of thinExtrudeHoles) {
            if (h.length >= 3 && pointInPolygon(u, v, h)) { inHole = true; break; }
          }
          if (inHole) continue;
          for (const t of tSamples) {
            const lp: [number, number, number] = axis === 'x' ? [t, u, v] : axis === 'y' ? [u, t, v] : [u, v, t];
            stampWorld(lp, hexForY(lp[1]), true);
          }
        }
      }
      shapeYielded = Math.max(shapeYielded, storedAny);
    }
    if ((p.kind === 'cylinder' || p.kind === 'cone') && p.y0 !== undefined && p.y1 !== undefined) {
      const p0: [number, number, number] = [(p.x0 as number) ?? 0, p.y0 as number, (p.z0 as number) ?? 0];
      const p1: [number, number, number] = [(p.x1 as number) ?? p0[0], p.y1 as number, (p.z1 as number) ?? p0[2]];
      const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
      const steps = Math.max(1, Math.ceil(len * K * 2.5));
      for (let st = 0; st <= steps; st++) {
        const t = st / steps;
        const lx = p0[0] + (p1[0] - p0[0]) * t;
        const ly = p0[1] + (p1[1] - p0[1]) * t;
        const lz = p0[2] + (p1[2] - p0[2]) * t;
        const col = t >= 2 / 3 ? hexOf(p.topColor, base) : t <= 1 / 3 ? hexOf(p.botColor, base) : base;
        stampWorld([lx, ly, lz], col);
      }
    } else if (p.kind === 'tube') {
      const pts = (p.points as Array<{ x: number; y: number; z: number }> | undefined) ?? [];
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
        const steps = Math.max(1, Math.ceil(len * K * 2.5));
        for (let st = 0; st <= steps; st++) {
          const t = st / steps;
          stampWorld([a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t], base);
        }
      }
    }
    if (shapeYielded === 0 && storedAny === 0) {
      // sub-voxel -> 1 voxel di pusat part (pos dunia)
      stampWorld([0, 0, 0], base);
    }
    // Fase 1: yield antar part (banyak part kecil).
    yield { partIndex: pi, partCount: parts.length, voxelsDone: voxVisited };
  }
  if (unsupported.size) {
    for (const u of unsupported) warnings.push(u);
  }

  // Post-process grid voxel sebelum jadi parts: crop N voxel terbawah untuk
  // flora besar (akar mengambang) lalu ground minY = 0.
  const grounding = postProcessV4VoxelGrids(voxels, src, opts.floraCropVox ?? 2);
  if (grounding.croppedLayers > 0 || grounding.shiftY !== 0) {
    warnings.push(
      `grounding: ${grounding.croppedLayers > 0 ? `crop ${grounding.croppedLayers} vox bawah, ` : ''}geser Y ${grounding.shiftY} vox`
    );
  }

  const allNames = [...CANON_ORDER.filter((n) => (voxels.get(n)?.size ?? 0) > 0), ...customOrder.filter((n) => (voxels.get(n)?.size ?? 0) > 0)];
  if (!allNames.length) {
    // Diagnostik supaya penyebab kosong langsung kelihatan: jumlah/kind part +
    // ukuran dunia model (meter & voxel) + saran perbaikan.
    let bx0 = Infinity, by0 = Infinity, bz0 = Infinity, bx1 = -Infinity, by1 = -Infinity, bz1 = -Infinity;
    const kinds = new Set<string>();
    for (const p of parts) {
      kinds.add(String(p.kind || '?'));
      try {
        const b = meshPartLocalBounds(p, 0);
        const Rm = eulerMat(p.rot);
        const s = Array.isArray(p.scale) ? p.scale : [1, 1, 1];
        const pos = (Array.isArray(p.pos) ? p.pos : [0, 0, 0]) as [number, number, number];
        for (const cx of [b.x0, b.x1]) for (const cy of [b.y0, b.y1]) for (const cz of [b.z0, b.z1]) {
          const w = applyMat(Rm, [cx * (s[0] || 1), cy * (s[1] || 1), cz * (s[2] || 1)]);
          const wx = (mirror ? -1 : 1) * (w[0] + pos[0]);
          const wy = w[1] + pos[1];
          const wz = w[2] + pos[2];
          bx0 = Math.min(bx0, wx); bx1 = Math.max(bx1, wx);
          by0 = Math.min(by0, wy); by1 = Math.max(by1, wy);
          bz0 = Math.min(bz0, wz); bz1 = Math.max(bz1, wz);
        }
      } catch { /* skip part tanpa bounds */ }
    }
    const hasBox = Number.isFinite(bx0);
    const sizeTxt = hasBox
      ? `${(bx1 - bx0).toFixed(2)}×${(by1 - by0).toFixed(2)}×${(bz1 - bz0).toFixed(2)} m ≈ ${Math.max(1, Math.round((bx1 - bx0) * K))}×${Math.max(1, Math.round((by1 - by0) * K))}×${Math.max(1, Math.round((bz1 - bz0) * K))} voxel`
      : 'bounds tidak terbaca';
    const hint = skippedCustomParts >= parts.length && parts.length > 0
      ? `Semua ${parts.length} part bernama non-kanonik dan checkbox "Part kustom" sedang OFF — centang "Part kustom" supaya part tersebut divoxelize.`
      : hasBox && Math.max(bx1 - bx0, by1 - by0, bz1 - bz0) * K < 3
        ? 'Model terlalu kecil untuk ukuran voxel ini — turunkan slider "1 voxel (cm)".'
        : `Semua primitif mungkin sub-voxel (tipis) atau kind-nya tidak didukung — cek tebal/kind part.${skippedCustomParts > 0 ? ` (${skippedCustomParts} part kustom juga dilewati karena "Part kustom" OFF.)` : ''}`;
    throw new Error(
      `Tidak ada voxel yang dihasilkan dari blueprint forge-mesh-v4. Diagnostik: ${parts.length} part (${[...kinds].join(', ') || '-'}), ukuran dunia ${sizeTxt} @${Math.round((1 / K) * 100)} cm/voxel. ${hint}`,
    );
  }

  // Surface-only (26 Des, samakan v4.html): buang voxel interior — simpan
  // hanya voxel yang punya tetangga kosong (cangkang permukaan saja).
  // Per-part (store tiap part); greedy mesh builder nanti tetap men-cull
  // muka interior antar-part via occupancy global. Jalur runtuh tidak
  // memakai ini (getOrVoxelizeV4ForCollapse tidak mengirim surfaceOnly).
  if (opts.surfaceOnly) {
    for (const store of voxels.values()) {
      const toDrop: string[] = [];
      for (const k of store.keys()) {
        const [x, y, z] = k.split(',').map(Number);
        if (
          store.has(`${x + 1},${y},${z}`) &&
          store.has(`${x - 1},${y},${z}`) &&
          store.has(`${x},${y + 1},${z}`) &&
          store.has(`${x},${y - 1},${z}`) &&
          store.has(`${x},${y},${z + 1}`) &&
          store.has(`${x},${y},${z - 1}`)
        ) toDrop.push(k);
      }
      for (const k of toDrop) store.delete(k);
    }
  }

  const built = buildPartsFromVoxelGrids(voxels, allNames, customOrder);
  const { parts: partsOut, height } = built;

  // Hirarki part eksplisit dari Battleforge (partParents, nama part V4 ->
  // induk V4). Sebelumnya hanya diterapkan di jalur mars; aset V4 primitif
  // (fauna dsb.) kehilangan relasi ikut-badan (legFL/tail -> body), jadi
  // kaki tidak ikut naik-turun badan saat move beranimasi.
  const partParentsRaw = src.partParents as Record<string, unknown> | undefined;
  if (partParentsRaw && typeof partParentsRaw === 'object') {
    const voxelNameOf = (rawPart: string): string | undefined =>
      MARS_PART_MAP[rawPart] ?? customMap[rawPart];
    const createsCycle = (child: string, parent: string): boolean => {
      let cur: string | undefined = parent;
      const seen = new Set<string>();
      while (cur) {
        if (cur === child || seen.has(cur)) return true;
        seen.add(cur);
        const p: unknown = partsOut[cur]?.parent;
        cur = typeof p === 'string' && p ? p : undefined;
      }
      return false;
    };
    for (const [rawChild, rawParent] of Object.entries(partParentsRaw)) {
      if (typeof rawParent !== 'string') continue;
      const child = voxelNameOf(rawChild);
      const parent = voxelNameOf(rawParent);
      if (!child || !parent || !partsOut[child] || !partsOut[parent]) continue;
      if (child === parent || createsCycle(child, parent)) continue;
      partsOut[child].parent = parent;
    }
  }

  const voxelM = K > 0 ? 1 / K : VOX; // ukuran 1 voxel dalam meter (dari K)
  // Tinggi geometri & pivot pelvis (meter) untuk skala/kompensasi root motion
  // custom clip — samakan dengan heightMeters + motionRoot Battleforge.
  let geoMinY = Infinity, geoMaxY = -Infinity;
  for (const p of ((src.parts as MeshPart[] | undefined) ?? [])) {
    const [y0, y1] = v4PartWorldYExtent(p);
    if (y0 < geoMinY) geoMinY = y0;
    if (y1 > geoMaxY) geoMaxY = y1;
  }
  const heightMeters = Number.isFinite(geoMaxY - geoMinY) ? geoMaxY - geoMinY : undefined;
  const pelPivot = partsOut.pelvis?.pivot;
  const rootPivotMeters: [number, number, number] | undefined = pelPivot
    ? [pelPivot[0] * voxelM, pelPivot[1] * voxelM, pelPivot[2] * voxelM]
    : undefined;
  const forgeClips = convertForgeAnimations(src.animations as Array<Record<string, unknown>> | undefined, partNameMap, voxelM, warnings);
  const customClips = convertCustomKeyframeAnimations(
    src.customAnimations,
    partNameMap,
    partsOut,
    voxelM,
    mirror,
    warnings,
    { source: 'forge', rootPivotMeters, heightMeters },
  );
  const combatKind = detectCombatKind(src, opts.combatKind);
  const preset = buildRigPresetAnims(rigKindToPreset(src.rigKind), partsOut, { ...opts, combatKind });
  const fileClips = { ...forgeClips, ...customClips };
  const animations = { ...preset, ...fileClips };
  const isStaticCategory = src.category === 'building' || src.category === 'prop' || src.category === 'weapon' || src.rigKind === 'prop_static';
  if (!animations.rest && !isStaticCategory) animations.rest = restBreathingTracks(partsOut).rest;

  // Apply aligned limb pivot & restore original tilt angle as FK base rotation in every clip
  const alignEntries: Array<[string, AlignTransform]> = [...limbAlign, ...partAlign];
  for (const [limb, align] of alignEntries) {
      const part = partsOut[limb];
      if (!part) continue;
      part.pivot = [
        Math.round(align.pivotW[0] * K * 100) / 100,
        Math.round((align.pivotW[1] * K + grounding.shiftY) * 100) / 100,
        Math.round(align.pivotW[2] * K * 100) / 100,
      ];
      const [brx, bry, brz] = align.baseRotDeg;
      for (const clip of Object.values(animations)) {
        const c = clip as { tracks?: Record<string, Array<[number, number[]?, number[]?]>> };
        if (!c?.tracks) continue;
        const tr = c.tracks[limb];
        if (!tr || !tr.length) {
          c.tracks[limb] = [[0, [round1(brx), round1(bry), round1(brz)]], [1, [round1(brx), round1(bry), round1(brz)]]];
        } else {
          c.tracks[limb] = tr.map((kf) => {
            const rot = kf[1] ?? [0, 0, 0];
            const nr: [number, number, number] = [round1(rot[0] + brx), round1(rot[1] + bry), round1(rot[2] + brz)];
            return kf.length >= 3 ? [kf[0], nr, kf[2]] : [kf[0], nr];
          });
        }
      }
  }
  const clipList = Object.keys(fileClips);
  const presetList = Object.keys(preset).filter((k) => !fileClips[k]);

  const asset: VoxelAssetOut = {
    id: slugify(String(src.id || src.name || 'forge_v4_asset')),
    name: String(src.name || src.id || 'Forge V4 Asset'),
    rig: 'fk',
    assetKind: 'character',
    palette: pal.palette,
    parts: partsOut,
    ...(Object.keys(lights).length ? { lights } : {}),
    animations,
  };
  const limbBaseRot: Record<string, [number, number, number]> = {};
  const partBaseRot: Record<string, [number, number, number]> = {};
  for (const [limb, align] of alignEntries) {
    const dst = limbAlign.has(limb) ? limbBaseRot : partBaseRot;
    dst[limb] = [round1(align.baseRotDeg[0]), round1(align.baseRotDeg[1]), round1(align.baseRotDeg[2])];
  }
  asset.sourceInfo = {
    kind: 'forge-mesh-v4',
    parts: parts.length,
    scale,
    heightVox: height,
    clips: clipList,
    presets: presetList,
    ...(grounding.croppedLayers || grounding.shiftY ? { grounding } : {}),
    ...(Object.keys(limbBaseRot).length ? { limbBaseRot } : {}),
    ...(Object.keys(partBaseRot).length ? { partBaseRot } : {}),
  };
  warnings.push(`skala ${scale.toFixed(3)} (tinggi ~${height} voxel)`);
  if (presetList.length) warnings.push(`preset ${rigKindToPreset(src.rigKind)}: ${presetList.join(',')}`);
  if (opts.greedyMesh) {
    const gm = greedyMeshFromVoxelAsset(asset, { voxelCm: opts.voxelCm ?? 10, keepOrigin: true });
    // Runtime-only (Float32Array) — jangan ikut ter-serialisasi ke JSON tema.
    Object.defineProperty(asset, '__greedyMesh', { value: gm, enumerable: false, configurable: true });
    warnings.push(
      `greedy mesh: ${gm.quadPairs} quad (${gm.triCount} tri) vs ${gm.rawExposedQuads} quad permukaan per-voxel`,
    );
  }
  return { asset, warnings };
}

/** Driver sync (perilaku lama): jalankan generator sampai selesai tanpa jeda. */
export function forgeMeshV4ToVoxelAsset(
  rawSrc: Record<string, unknown>,
  opts: ForgeMeshV4Options = {},
): ConvertResult {
  const gen = forgeMeshV4ToVoxelAssetGen(rawSrc, opts);
  let r = gen.next();
  while (!r.done) r = gen.next();
  return r.value;
}

/**
 * Driver async bertahap (PLAN-VOXELIZER-CEPAT Fase 1): sama persis dengan
 * versi sync, tapi menunggu macrotask di tiap yield + melaporkan progress,
 * sehingga main thread tidak diblokir dan tidak ada popup "Page unresponsive".
 */
export async function forgeMeshV4ToVoxelAssetAsync(
  rawSrc: Record<string, unknown>,
  opts: ForgeMeshV4Options & { onProgress?: (p: VoxelProgress) => void } = {},
): Promise<ConvertResult> {
  const { onProgress, ...rest } = opts;
  const gen = forgeMeshV4ToVoxelAssetGen(rawSrc, rest);
  let r = gen.next();
  while (!r.done) {
    onProgress?.(r.value);
    await new Promise<void>((res) => setTimeout(res, 0));
    r = gen.next();
  }
  return r.value;
}

/**
 * Ultra-fast (< 0.1 ms/asset) bounding-box + animation proxy for Direct V4
 * Polygon Path Tracing in Tema & Benteng and the 4096x4096 atlas baker.
 * Avoids CPU voxelization completely while preserving exact sprite cell sizes,
 * canonical bone names, combatKind stock animations, and custom clips.
 */
export function buildV4BoundsProxy(
  rawSrc: Record<string, unknown>,
  opts: { voxelCm?: number; combatKind?: CombatKind } = {}
): VoxelAssetOut {
  // Samakan bounds proxy dengan hasil bake: aset non-aerial sudah di-ground minY = 0.
  const src = groundV4Source(rawSrc);
  const voxelCm = Math.max(0.5, opts.voxelCm ?? 10);
  // Same physical scale as the voxelizer, so preview framing matches the baked voxels.
  const K = (100 / voxelCm) * v4AssetScale(src);
  const parts = Array.isArray(src.parts) ? (src.parts as MeshPart[]) : [];
  let mnX = Infinity, mxX = -Infinity, mnY = Infinity, mxY = -Infinity, mnZ = Infinity, mxZ = -Infinity;
  const partNameMap: Record<string, string> = {};
  const partsOut: Record<string, VoxelPart> = {};

  const ex = (x: number, y: number, z: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
    if (x < mnX) mnX = x; if (x > mxX) mxX = x;
    if (y < mnY) mnY = y; if (y > mxY) mxY = y;
    if (z < mnZ) mnZ = z; if (z > mxZ) mxZ = z;
  };

  for (const p of parts) {
    const k = String(p.kind || '');
    const rec = p as unknown as Record<string, unknown>;
    if (k === 'cylinder' || k === 'cone') {
      const r = Math.max(Number(rec.rBot ?? rec.r ?? 0), Number(rec.rTop ?? rec.r ?? 0));
      const x0 = Number(rec.x0 ?? 0), y0 = Number(rec.y0 ?? 0), z0 = Number(rec.z0 ?? 0);
      const x1 = Number(rec.x1 ?? 0), y1 = Number(rec.y1 ?? 0), z1 = Number(rec.z1 ?? 0);
      ex(x0 - r, y0 - r, z0 - r); ex(x0 + r, y0 + r, z0 + r);
      ex(x1 - r, y1 - r, z1 - r); ex(x1 + r, y1 + r, z1 + r);
    } else if (k === 'ellipsoid') {
      const cx = Number(rec.cx ?? p.pos?.[0] ?? 0), cy = Number(rec.cy ?? p.pos?.[1] ?? 0), cz = Number(rec.cz ?? p.pos?.[2] ?? 0);
      const rx = Number(rec.rx ?? 0), ry = Number(rec.ry ?? 0), rz = Number(rec.rz ?? 0);
      ex(cx - rx, cy - ry, cz - rz); ex(cx + rx, cy + ry, cz + rz);
    } else if (k === 'box' || k === 'beveledBox' || k === 'taperedBox') {
      const cx = Number(rec.cx ?? p.pos?.[0] ?? 0), cy = Number(rec.cy ?? p.pos?.[1] ?? 0), cz = Number(rec.cz ?? p.pos?.[2] ?? 0);
      const hx = Number(rec.sx ?? 0) * 0.5, hy = Number(rec.sy ?? 0) * 0.5, hz = Number(rec.sz ?? 0) * 0.5;
      ex(cx - hx, cy - hy, cz - hz); ex(cx + hx, cy + hy, cz + hz);
    } else if (k === 'torus') {
      const [px, py, pz] = (p.pos as [number, number, number]) ?? [0, 0, 0];
      const R = Number(rec.radius ?? 0) + Number(rec.tubeRadius ?? 0);
      ex(px - R, py - R, pz - R); ex(px + R, py + R, pz + R);
    } else if (k === 'tube' && Array.isArray(rec.points)) {
      for (const pt of rec.points as Array<{ x: number; y: number; z: number; r?: number }>) {
        const r = Number(pt.r ?? 0);
        ex(pt.x - r, pt.y - r, pt.z - r); ex(pt.x + r, pt.y + r, pt.z + r);
      }
    } else if (k === 'lathe' && Array.isArray(rec.rings)) {
      const [px, py, pz] = (p.pos as [number, number, number]) ?? [0, 0, 0];
      for (const rg of rec.rings as Array<{ y: number; rx: number; rz?: number }>) {
        const rx = Number(rg.rx), rz = Number(rg.rz ?? rg.rx);
        ex(px - rx, py + rg.y, pz - rz); ex(px + rx, py + rg.y, pz + rz);
      }
    } else {
      const aabb = v4PartWorldAABB(p);
      if (aabb) {
        ex(aabb.x0, aabb.y0, aabb.z0); ex(aabb.x1, aabb.y1, aabb.z1);
      } else {
        const b = meshPartLocalBounds(p, 0);
        const px = p.pos?.[0] ?? 0, py = p.pos?.[1] ?? 0, pz = p.pos?.[2] ?? 0;
        ex(b.x0 + px, b.y0 + py, b.z0 + pz);
        ex(b.x1 + px, b.y1 + py, b.z1 + pz);
      }
    }
    const rawName = String(p.part || 'base');
    const target = MARS_PART_MAP[rawName] ?? rawName;
    partNameMap[rawName] = target;
    if (!partsOut[target]) {
      partsOut[target] = { size: [1, 1, 1], pivot: [0, 0, 0], offset: [0, 0, 0], layers: [] };
    }
  }

  let exactMinY = Infinity;
  for (const p of parts) {
    try {
      const py = v4PartWorldMinY(p);
      if (py < exactMinY) exactMinY = py;
    } catch { /* skip */ }
  }

  // Mars V4 (`primitives[]`) assets: build the same AABB proxy so direct V4
  // rendering & pasted Mars assets frame correctly (previously fell back to 1 m).
  const prims = !parts.length && Array.isArray(src.primitives)
    ? (src.primitives as Array<Record<string, unknown>>)
    : [];
  for (const p of prims) {
    const n = (k: string) => (typeof p[k] === 'number' && Number.isFinite(p[k] as number) ? (p[k] as number) : 0);
    const k = String(p.kind || '');
    if (k === 'ellipsoid') {
      ex(n('cx') - n('rx'), n('cy') - n('ry'), n('cz') - n('rz'));
      ex(n('cx') + n('rx'), n('cy') + n('ry'), n('cz') + n('rz'));
    } else if (k === 'cylinder' || k === 'cone') {
      const r = k === 'cone' ? n('r') : Math.max(n('rBot'), n('r'), n('rTop'));
      ex(n('x0') - r, n('y0') - r, n('z0') - r); ex(n('x0') + r, n('y0') + r, n('z0') + r);
      ex(n('x1') - r, n('y1') - r, n('z1') - r); ex(n('x1') + r, n('y1') + r, n('z1') + r);
    } else {
      ex(n('cx'), n('cy'), n('cz'));
    }
    if (!partsOut.base) partsOut.base = { size: [1, 1, 1], pivot: [0, 0, 0], offset: [0, 0, 0], layers: [] };
  }
  for (const p of prims) {
    try {
      const py = marsPrimWorldMinY(p);
      if (py < exactMinY) exactMinY = py;
    } catch { /* skip */ }
  }
  if (Number.isFinite(exactMinY)) mnY = exactMinY;

  if (!Number.isFinite(mnX)) { mnX = -0.5; mxX = 0.5; mnY = 0; mxY = 1; mnZ = -0.5; mxZ = 0.5; }
  // Jangan clamp oy ke 0: flora yang ditanam 0.2 m (atau geometri di bawah
  // ground) harus tetap masuk frame sprite agar tidak terpotong.
  const sx = Math.max(2, Math.ceil((mxX - mnX) * K));
  const sy = Math.max(2, Math.ceil((mxY - mnY) * K));
  const sz = Math.max(2, Math.ceil((mxZ - mnZ) * K));
  const ox = Math.round(mnX * K);
  const oy = Math.round(mnY * K);
  const oz = Math.round(mnZ * K);

  // Put ALL 8 AABB corner voxels (4 corners on y=0 and 4 corners on y=sy-1) on the
  // primary root part so measureFastBakeBounds/measureGroundShadowBounds return the
  // EXACT projected bounds at ALL 8 isometric yaw angles (prevents clipped roofs/gates!).
  const cornerRow = new Array<string>(sx * sz).fill('0');
  cornerRow[0] = '1';
  cornerRow[sx - 1] = '1';
  cornerRow[(sz - 1) * sx] = '1';
  cornerRow[sz * sx - 1] = '1';
  const cornerLayer = cornerRow.join('');
  const layers = new Array<string>(sy).fill('');
  layers[0] = cornerLayer;
  layers[sy - 1] = cornerLayer;
  const rootKey = partsOut.pelvis ? 'pelvis' : (partsOut.base ? 'base' : Object.keys(partsOut)[0] ?? 'base');
  partsOut[rootKey] = { size: [sx, sy, sz], pivot: [0, 0, 0], offset: [ox, oy, oz], layers };

  // Ryan: pivot pinggang utk preset anim (death drop "rebah ke tanah"). Tanpa
  // ini pivot[1] = 0 → drop = max(1, 0-2) = 1 voxel saja → mayat melayang
  // ±0.7m di tema yang memakai preset death (namek & saiya; tema mario dll.
  // aman karena klip death-nya customAnimations file). Tinggi = tengah box
  // pelvis (primitif 'pelvis' setelah grounding), satuan voxel seperti jalur
  // konverter penuh (forgeMeshV4ToVoxelAsset) agar drop konsisten.
  if (partsOut.pelvis) {
    let pelY0 = Infinity, pelY1 = -Infinity;
    for (const p of parts) {
      const rawName = String(p.part || 'base');
      if ((MARS_PART_MAP[rawName] ?? rawName) !== 'pelvis') continue;
      const rec = p as unknown as Record<string, unknown>;
      const k = String(p.kind || '');
      const cy = Number(rec.cy ?? p.pos?.[1] ?? 0);
      try {
        if (k === 'box' || k === 'beveledBox' || k === 'taperedBox') {
          const hy = Number(rec.sy ?? 0) * 0.5;
          pelY0 = Math.min(pelY0, cy - hy); pelY1 = Math.max(pelY1, cy + hy);
        } else if (k === 'ellipsoid') {
          const ry = Number(rec.ry ?? 0);
          pelY0 = Math.min(pelY0, cy - ry); pelY1 = Math.max(pelY1, cy + ry);
        } else if (k === 'cylinder' || k === 'cone') {
          const r = Math.max(Number(rec.rBot ?? rec.r ?? 0), Number(rec.rTop ?? rec.r ?? 0));
          if (rec.y0 !== undefined || rec.y1 !== undefined) {
            pelY0 = Math.min(pelY0, Number(rec.y0 ?? 0) - r); pelY1 = Math.max(pelY1, Number(rec.y1 ?? 0) + r);
          } else {
            pelY0 = Math.min(pelY0, cy - r); pelY1 = Math.max(pelY1, cy + r);
          }
        } else {
          // kind lain: pakai bounds lokal jika tersedia
          const b = meshPartLocalBounds(p, 0);
          const py = p.pos?.[1] ?? 0;
          pelY0 = Math.min(pelY0, b.y0 + py); pelY1 = Math.max(pelY1, b.y1 + py);
        }
      } catch { /* skip */ }
    }
    if (Number.isFinite(pelY0) && Number.isFinite(pelY1)) {
      // Renderer (finalizeParts) memakai pivot pelvis = BOTTOM box mesh, dan
      // preset menambah offset -2 voxel. Jadi pivot proxy = bottom + 2 agar
      // mayat mendarat tepat di tanah (bukan melayang / tenggelam).
      const hipY = Math.max(3, Math.round((pelY0 - mnY) * K) + 2);
      partsOut.pelvis.pivot = [0, hipY, 0];
      if (partsOut.torso) partsOut.torso.pivot = [0, hipY, 0];
    }
  }

  // Tinggi geometri & pusat panggul (meter) untuk skala/kompensasi root
  // motion custom clip — cocokkan dengan V4MeshRenderer (pivot pelvis =
  // pusat bbox pelvis) dan motioRoot Battleforge (heightScale = tinggi aset).
  let geoMinY = Infinity, geoMaxY = -Infinity;
  let pMinX = Infinity, pMaxX = -Infinity, pMinY = Infinity, pMaxY = -Infinity, pMinZ = Infinity, pMaxZ = -Infinity;
  for (const p of parts) {
    const a = v4PartWorldAABB(p);
    if (!a) continue;
    const [ey0, ey1] = v4PartWorldYExtent(p);
    if (ey0 < geoMinY) geoMinY = ey0;
    if (ey1 > geoMaxY) geoMaxY = ey1;
    const rawName = String(p.part || 'base');
    if ((MARS_PART_MAP[rawName] ?? rawName) === 'pelvis') {
      pMinX = Math.min(pMinX, a.x0); pMaxX = Math.max(pMaxX, a.x1);
      pMinY = Math.min(pMinY, a.y0); pMaxY = Math.max(pMaxY, a.y1);
      pMinZ = Math.min(pMinZ, a.z0); pMaxZ = Math.max(pMaxZ, a.z1);
    }
  }
  const heightMeters = Number.isFinite(geoMaxY - geoMinY) ? geoMaxY - geoMinY : undefined;
  const rootPivotMeters: [number, number, number] | undefined = Number.isFinite(pMinX)
    ? [(pMinX + pMaxX) / 2, (pMinY + pMaxY) / 2, (pMinZ + pMaxZ) / 2]
    : undefined;

  const warnings: string[] = [];
  const voxelM = K > 0 ? 1 / K : 0.1;
  const forgeClips = convertForgeAnimations(src.animations as Array<Record<string, unknown>> | undefined, partNameMap, voxelM, warnings);
  const customClips = convertCustomKeyframeAnimations(
    src.customAnimations,
    partNameMap,
    partsOut,
    voxelM,
    resolveV4MirrorX(src),
    warnings,
    { source: 'forge', rootPivotMeters, heightMeters, virtualBones: true },
  );
  const combatKind = detectCombatKind(src, opts.combatKind);
  const preset = buildRigPresetAnims(rigKindToPreset(src.rigKind), partsOut, { voxelCm, combatKind });
  const animations = { ...preset, ...forgeClips, ...customClips };
  const isStaticCategory = src.category === 'building' || src.category === 'prop' || src.category === 'weapon' || src.rigKind === 'prop_static';
  if (!animations.rest && !isStaticCategory) animations.rest = restBreathingTracks(partsOut).rest;

  const regId = String(src.registryId || '');
  const isChar = regId.startsWith('char.') || regId.startsWith('support.') || src.category === 'character';
  const asset: VoxelAssetOut = {
    id: slugify(String(src.id || src.name || 'forge_v4_asset')),
    name: String(src.name || src.id || 'Forge V4 Asset'),
    rig: 'fk',
    assetKind: isChar ? 'character' : 'prop',
    palette: { '1': '#888888' },
    parts: partsOut,
    animations,
  };
  (asset as unknown as Record<string, unknown>).__v4 = src;
  return asset;
}

/** AABB lokal (meter) akurat untuk semua kind — menangani lathe/tube/extrude yang tidak berpusat di y=0. */
function meshPartLocalBounds(p: MeshPart, padPos: number): {
  x0: number; x1: number; y0: number; y1: number; z0: number; z1: number;
} {
  if (p.kind === 'lathe') {
    const rings = (p.rings as Array<{ y: number; rx?: number; rz?: number; cx?: number; cz?: number }> | undefined) ?? [];
    if (rings.length) {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const rg of rings) {
        const cx = rg.cx ?? 0, cz = rg.cz ?? 0;
        const rx = rg.rx ?? 0.05, rz = rg.rz ?? rx;
        x0 = Math.min(x0, cx - rx); x1 = Math.max(x1, cx + rx);
        y0 = Math.min(y0, rg.y); y1 = Math.max(y1, rg.y);
        z0 = Math.min(z0, cz - rz); z1 = Math.max(z1, cz + rz);
      }
      return { x0: x0 - padPos, x1: x1 + padPos, y0: y0 - padPos, y1: y1 + padPos, z0: z0 - padPos, z1: z1 + padPos };
    }
  }
  if (p.kind === 'tube') {
    const pts = (p.points as Array<{ x: number; y: number; z: number; r?: number; rx?: number; rz?: number }> | undefined) ?? [];
    if (pts.length) {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const q of pts) {
        const r = Math.max(q.r ?? 0, q.rx ?? 0, q.rz ?? 0, 0.03);
        x0 = Math.min(x0, q.x - r); x1 = Math.max(x1, q.x + r);
        y0 = Math.min(y0, q.y - r); y1 = Math.max(y1, q.y + r);
        z0 = Math.min(z0, q.z - r); z1 = Math.max(z1, q.z + r);
      }
      return { x0: x0 - padPos, x1: x1 + padPos, y0: y0 - padPos, y1: y1 + padPos, z0: z0 - padPos, z1: z1 + padPos };
    }
  }
  if (p.kind === 'extrude') {
    const poly = ((p.shape ?? p.contour) as Array<[number, number]> | undefined) ?? [];
    if (poly.length >= 3) {
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (const [u, v] of poly) { u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
      const hd = mnum(p, 'depth', 0.1) / 2 + padPos;
      const axis = (p.axis as string) ?? 'z';
      if (axis === 'x') return { x0: -hd, x1: hd, y0: u0 - padPos, y1: u1 + padPos, z0: v0 - padPos, z1: v1 + padPos };
      if (axis === 'y') return { x0: u0 - padPos, x1: u1 + padPos, y0: -hd, y1: hd, z0: v0 - padPos, z1: v1 + padPos };
      return { x0: u0 - padPos, x1: u1 + padPos, y0: v0 - padPos, y1: v1 + padPos, z0: -hd, z1: hd };
    }
  }
  let boundY = 0.15;
  try { boundY = Math.max(meshPartBoundY(p), 0.02) + padPos; } catch { /* keep */ }
  let radXZ = 0.15;
  try { radXZ = Math.max(meshPartBoundXZ(p), 0.02) + padPos; } catch { /* keep */ }
  const verticalOnly = p.kind === 'blade' || p.kind === 'frond';
  return {
    x0: -radXZ, x1: radXZ,
    y0: verticalOnly ? -padPos : -boundY, y1: boundY,
    z0: -radXZ, z1: radXZ,
  };
}

const round1 = (v: number) => Math.round(v * 10) / 10;

function pickColorLocal(
  p: MeshPart, vy: number, yMin: number, yMax: number, base: string, pal: PaletteBuilder
): string {
  const extent = yMax - yMin;
  if (extent < 0.01) return pal.key(base);
  const t = (vy - yMin) / extent;
  if (t >= 2 / 3) return pal.key(hexOf(p.topColor, base));
  if (t <= 1 / 3) return pal.key(hexOf(p.botColor, base));
  return pal.key(base);
}

function buildPartsFromVoxelGrids(
  voxels: Map<string, Map<string, string>>,
  allNames: string[],
  customOrder: string[]
): { parts: Record<string, VoxelPart>; height: number } {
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
    // Backpack/sayap bukan bagian CANON_ORDER tapi tetap punya parent kanonik
    // (torso); tanpa ini ikut tertinggal saat torso beranimasi.
    parts[name] = {
      size: [sx, sy, sz],
      pivot: [Math.round((minX + maxX) / 2), minY, Math.round((minZ + maxZ) / 2)],
      offset: [minX, minY, minZ],
      parent: CANON_PARENTS[name] ?? '',
      layers,
    };
  }
  // Joint-aware pivots for humanoid limbs/torso/head so FK animations rotate at joints, not ground (0,0,0)
  if (parts.pelvis && parts.torso) {
    const p = parts.pelvis;
    parts.pelvis.pivot = [
      Math.round((p.offset[0] + p.size[0] * 0.5) * 10) / 10,
      Math.round((p.offset[1] + p.size[1] * 0.5) * 10) / 10,
      Math.round((p.offset[2] + p.size[2] * 0.5) * 10) / 10,
    ];
    const t = parts.torso;
    parts.torso.pivot = [
      Math.round((t.offset[0] + t.size[0] * 0.5) * 10) / 10,
      t.offset[1],
      Math.round((t.offset[2] + t.size[2] * 0.5) * 10) / 10,
    ];
  }
  for (const limb of ['armL', 'forearmL', 'armR', 'forearmR', 'legL', 'shinL', 'legR', 'shinR'] as const) {
    const pt = parts[limb];
    if (!pt) continue;
    pt.pivot = [
      Math.round(pt.offset[0] + pt.size[0] * 0.5),
      pt.offset[1] + pt.size[1] - 1,
      Math.round(pt.offset[2] + pt.size[2] * 0.5),
    ];
  }
  if (parts.head) {
    parts.head.pivot = [
      Math.round(parts.head.offset[0] + parts.head.size[0] * 0.5),
      parts.head.offset[1],
      Math.round(parts.head.offset[2] + parts.head.size[2] * 0.5),
    ];
  }
  // Senjata/perisai menggantung di pergelangan tangan (bottom center forearm).
  for (const [att, parent] of [['weaponR', 'forearmR'], ['shieldL', 'forearmL']] as const) {
    const ap = parts[att], fp = parts[parent];
    if (!ap || !fp) continue;
    ap.pivot = [
      Math.round((fp.offset[0] + fp.size[0] * 0.5) * 10) / 10,
      fp.offset[1],
      Math.round((fp.offset[2] + fp.size[2] * 0.5) * 10) / 10,
    ];
  }
  for (const n of customOrder) {
    const pt = parts[n];
    if (!pt) continue;
    // Pivot sendi untuk part kustom fauna/rig (sama dengan Battleforge:
    // kaki/wing/tail berputar di sendi, bukan di tengah-tanah). Dulu semua
    // part kustom pivot-nya [0, minY, 0] (tanah, sumbu X/Z = 0) sehingga
    // rotX kaki ±29° mengayunkan kaki sampai lepas dari badan.
    const cx = Math.round(pt.offset[0] + (pt.size[0] - 1) * 0.5);
    const cy = Math.round(pt.offset[1] + (pt.size[1] - 1) * 0.5);
    const cz = Math.round(pt.offset[2] + (pt.size[2] - 1) * 0.5);
    const minX = pt.offset[0];
    const maxX = pt.offset[0] + pt.size[0] - 1;
    const maxY = pt.offset[1] + pt.size[1] - 1;
    const maxZ = pt.offset[2] + pt.size[2] - 1;
    if (/^(?:mountLeg|horseLeg|leg)(?:FL|FR|BL|BR|L|R)$/i.test(n)) {
      pt.pivot = [cx, maxY, cz]; // sendi atas (hip/lengan)
    } else if (/^wheel(?:FL|FR|BL|BR)$/i.test(n)) {
      pt.pivot = [cx, cy, cz]; // poros roda = pusat roda (jangan lepas saat berputar)
    } else if (/wing/i.test(n)) {
      pt.pivot = [Math.abs(minX) <= Math.abs(maxX) ? minX : maxX, cy, cz]; // pangkal sayap (sisi dalam X)
    } else if (/tail$/i.test(n)) {
      pt.pivot = [cx, cy, maxZ]; // pangkal ekor (sisi depan +Z)
    } else if (/neck$/i.test(n)) {
      pt.pivot = [cx, pt.offset[1], cz]; // pangkal leher (bawah)
    } else if (/^body$/i.test(n)) {
      pt.pivot = [cx, cy, cz]; // pusat badan (Battleforge anchor 'center')
    } else {
      pt.pivot = [0, pt.offset[1], 0];
    }
  }
  return { parts, height };
}

// --------------------------------- Greedy meshing (port voxelgenerator3) ---

/** Geometry 1 part hasil greedy meshing — bentuk identik PartGeo V4MeshRenderer. */
export interface GreedyMeshPart {
  name: string;
  parent: string;
  pivot: [number, number, number];
  pos: Float32Array;
  norm: Float32Array;
  col: Float32Array;
  /** [emissive, rough, metal, opacity] per vertex — konvensi mat V4MeshRenderer. */
  mat: Float32Array;
  vertCount: number;
  triCount: number;
  min: [number, number, number];
  max: [number, number, number];
}

export interface GreedyMeshResult {
  parts: GreedyMeshPart[];
  partMap: Record<string, GreedyMeshPart>;
  bounds: { min: [number, number, number]; max: [number, number, number]; height: number; radius: number };
  triCount: number;
  partCount: number;
  /** Jumlah quad hasil penggabungan greedy (×2 = jumlah segitiga). */
  quadPairs: number;
  /** Jumlah quad permukaan per-voxel TANPA greedy (pembanding statistik). */
  rawExposedQuads: number;
  voxelCm: number;
  sourceKind: 'voxelizer-greedy';
}

const hexToRgbNorm = (hex: string): [number, number, number] => {
  const v = parseInt(hex.slice(1, 7), 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
};

/**
 * Port greedy meshing dari voxelgenerator3.html (meshFromVoxel, jalur greedy):
 * gabungkan face permukaan se-arah + se-warna pada grid voxel hasil
 * `buildPartsFromVoxelGrids` menjadi quad besar (2 segitiga per quad), sehingga
 * mesh jauh lebih ringan daripada per-voxel (mis. dinding 20×10 voxel = 1 quad).
 *
 * Output: geometry Float32Array per part (pos/norm/col/mat) dalam meter
 * (1 voxel = voxelCm/100 m), siap diunggah `V4MeshRenderer.loadGreedyMesh`.
 */
export function greedyMeshFromVoxelAsset(
  asset: VoxelAssetOut,
  opts: { voxelCm?: number; keepOrigin?: boolean } = {},
): GreedyMeshResult {
  const voxelCm = Math.max(0.5, Math.min(200, opts.voxelCm ?? 10));
  const step = voxelCm / 100;
  const lights = asset.lights;
  const pal: Record<string, [number, number, number]> = {};
  for (const [k, hex] of Object.entries(asset.palette || {})) {
    if (k !== '0' && typeof hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(hex)) pal[k] = hexToRgbNorm(hex);
  }

  // Okupansi global lintas-part — flat Uint8Array (20× lebih cepat & zero-GC dibanding Set<string>).
  let gx0 = Infinity, gx1 = -Infinity, gy0 = Infinity, gy1 = -Infinity, gz0 = Infinity, gz1 = -Infinity;
  const partEntries = Object.entries(asset.parts || {});
  for (const [, p] of partEntries) {
    const [sx, sy, sz] = p.size;
    if (sx <= 0 || sy <= 0 || sz <= 0) continue;
    const [ox, oy, oz] = p.offset;
    if (ox < gx0) gx0 = ox; if (ox + sx - 1 > gx1) gx1 = ox + sx - 1;
    if (oy < gy0) gy0 = oy; if (oy + sy - 1 > gy1) gy1 = oy + sy - 1;
    if (oz < gz0) gz0 = oz; if (oz + sz - 1 > gz1) gz1 = oz + sz - 1;
  }
  const hasBounds = Number.isFinite(gx0);
  const gSx = hasBounds ? Math.max(1, gx1 - gx0 + 1) : 1;
  const gSy = hasBounds ? Math.max(1, gy1 - gy0 + 1) : 1;
  const gSz = hasBounds ? Math.max(1, gz1 - gz0 + 1) : 1;
  const useFlatOcc = hasBounds && gSx * gSy * gSz <= 16_000_000;
  const occFlat = useFlatOcc ? new Uint8Array(gSx * gSy * gSz) : null;
  const occSet = useFlatOcc ? null : new Set<string>();
  const gLayer = gSx * gSz;
  const isOcc = (wx: number, wy: number, wz: number): boolean => {
    if (occFlat) {
      const ix = wx - gx0, iy = wy - gy0, iz = wz - gz0;
      if (ix < 0 || ix >= gSx || iy < 0 || iy >= gSy || iz < 0 || iz >= gSz) return false;
      return occFlat[iy * gLayer + iz * gSx + ix] !== 0;
    }
    return occSet!.has(`${wx},${wy},${wz}`);
  };
  for (const [, p] of partEntries) {
    const [sx, sy, sz] = p.size;
    const [ox, oy, oz] = p.offset;
    for (let y = 0; y < sy; y++) {
      const ly = p.layers[y] || '';
      const wy = oy + y;
      const iyOff = occFlat ? (wy - gy0) * gLayer : 0;
      for (let z = 0; z < sz; z++) {
        const wz = oz + z;
        const rowOff = z * sx;
        const izOff = occFlat ? iyOff + (wz - gz0) * gSx : 0;
        for (let x = 0; x < sx; x++) {
          const ch = ly[rowOff + x];
          if (!ch || ch === '0') continue;
          const wx = ox + x;
          if (occFlat) occFlat[izOff + (wx - gx0)] = 1;
          else occSet!.add(`${wx},${wy},${wz}`);
        }
      }
    }
  }
  const cx = !opts.keepOrigin && hasBounds ? (gx0 + gx1 + 1) * 0.5 : 0;
  // Ground Y: tarik ke y=0 bila bottom mengambang (gy0 > 0), tapi jangan angkat
  // flora yang memang ditanam (gy0 < 0).
  const cy = !opts.keepOrigin && hasBounds ? gy0 : (hasBounds && gy0 > 0 ? gy0 : 0);
  const cz = !opts.keepOrigin && hasBounds ? (gz0 + gz1 + 1) * 0.5 : 0;

  const parts: GreedyMeshPart[] = [];
  const partMap: Record<string, GreedyMeshPart> = {};
  let totT = 0, totQ = 0, rawQ = 0;
  let wx0 = Infinity, wx1 = -Infinity, wy0 = Infinity, wy1 = -Infinity, wz0 = Infinity, wz1 = -Infinity;

  for (const [nm, p] of partEntries) {
    const [sx, sy, sz] = p.size;
    const [ox, oy, oz] = p.offset;
    const dims = [sx, sy, sz];
    const offs = [ox, oy, oz];
    const pos: number[] = [], norm: number[] = [], col: number[] = [], mat: number[] = [];
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    const trk = (v: number[]) => {
      if (v[0] < x0) x0 = v[0]; if (v[0] > x1) x1 = v[0];
      if (v[1] < y0) y0 = v[1]; if (v[1] > y1) y1 = v[1];
      if (v[2] < z0) z0 = v[2]; if (v[2] > z1) z1 = v[2];
    };
    const cell = (lx: number, ly: number, lz: number): string => {
      if (lx < 0 || lx >= sx || ly < 0 || ly >= sy || lz < 0 || lz >= sz) return '';
      const ch = (p.layers[ly] || '')[lz * sx + lx];
      return ch && ch !== '0' ? ch : '';
    };

    for (let d = 0; d < 3; d++) {
      const u = (d + 1) % 3, v = (d + 2) % 3;
      const nd = dims[d], nu = dims[u], nv = dims[v];
      const mask = new Array<string | 0>(nu * nv).fill(0);
      for (const side of [1, -1]) {
        const nV = [0, 0, 0];
        nV[d] = side;
        const loc = [0, 0, 0];
        for (let sl = 0; sl < nd; sl++) {
          loc[d] = sl;
          let any = false;
          for (let iv = 0; iv < nv; iv++) {
            loc[v] = iv;
            for (let iu = 0; iu < nu; iu++) {
              loc[u] = iu;
              const ch = cell(loc[0], loc[1], loc[2]);
              if (!ch) { mask[iv * nu + iu] = 0; continue; }
              if (isOcc(offs[0] + loc[0] + nV[0], offs[1] + loc[1] + nV[1], offs[2] + loc[2] + nV[2])) {
                mask[iv * nu + iu] = 0;
              } else {
                mask[iv * nu + iu] = ch;
                rawQ++;
                any = true;
              }
            }
          }
          if (!any) continue;
          const plane = offs[d] + sl + (side > 0 ? 1 : 0);
          for (let iv = 0; iv < nv; iv++) {
            for (let iu = 0; iu < nu; ) {
              const ch = mask[iv * nu + iu];
              if (!ch) { iu++; continue; }
              let w = 1;
              while (iu + w < nu && mask[iv * nu + iu + w] === ch) w++;
              let h = 1;
              out: while (iv + h < nv) {
                const ro = (iv + h) * nu + iu;
                for (let k = 0; k < w; k++) if (mask[ro + k] !== ch) break out;
                h++;
              }
              const bs = [0, 0, 0];
              bs[d] = plane;
              bs[u] = offs[u] + iu;
              bs[v] = offs[v] + iv;
              const p00 = [(bs[0] - cx) * step, (bs[1] - cy) * step, (bs[2] - cz) * step];
              const p10 = p00.slice(), p01 = p00.slice(), p11 = p00.slice();
              p10[u] += w * step;
              p01[v] += h * step;
              p11[u] += w * step;
              p11[v] += h * step;
              const rgb = pal[ch] || [0.6, 0.6, 0.6];
              const em = lights?.[ch] ? (lights[ch].glow ?? 1.2) : 0;
              const op = 1;
              const emit = (a: number[], b: number[], c: number[], d2: number[]) => {
                for (const tri of [[a, b, c], [a, c, d2]]) {
                  for (const vt of tri) {
                    pos.push(vt[0], vt[1], vt[2]);
                    norm.push(nV[0], nV[1], nV[2]);
                    col.push(rgb[0], rgb[1], rgb[2]);
                    mat.push(em, 0.78, 0.05, op);
                  }
                }
              };
              if (side > 0) emit(p00, p10, p11, p01);
              else emit(p00, p01, p11, p10);
              trk(p00);
              trk(p11);
              totQ++;
              for (let ry = 0; ry < h; ry++) {
                const ro = (iv + ry) * nu + iu;
                for (let rx = 0; rx < w; rx++) mask[ro + rx] = 0;
              }
              iu += w;
            }
          }
        }
      }
    }

    const vc = pos.length / 3;
    if (!vc) continue;
    const pd: GreedyMeshPart = {
      name: nm,
      parent: CANON_PARENTS[nm] ?? '',
      pivot: [(x0 + x1) * 0.5, y0, (z0 + z1) * 0.5],
      pos: Float32Array.from(pos),
      norm: Float32Array.from(norm),
      col: Float32Array.from(col),
      mat: Float32Array.from(mat),
      vertCount: vc,
      triCount: Math.floor(vc / 3),
      min: [x0, y0, z0],
      max: [x1, y1, z1],
    };
    parts.push(pd);
    partMap[nm] = pd;
    totT += pd.triCount;
    if (x0 < wx0) wx0 = x0; if (x1 > wx1) wx1 = x1;
    if (y0 < wy0) wy0 = y0; if (y1 > wy1) wy1 = y1;
    if (z0 < wz0) wz0 = z0; if (z1 > wz1) wz1 = z1;
  }

  const H = Number.isFinite(wy1) ? Math.max(0.1, wy1 - wy0) : 1;
  const wX = Number.isFinite(wx1) ? Math.max(0.1, wx1 - wx0) : 1;
  const wZ = Number.isFinite(wz1) ? Math.max(0.1, wz1 - wz0) : 1;
  return {
    parts,
    partMap,
    bounds: {
      min: [Number.isFinite(wx0) ? wx0 : -0.5, 0, Number.isFinite(wz0) ? wz0 : -0.5],
      max: [Number.isFinite(wx1) ? wx1 : 0.5, H, Number.isFinite(wz1) ? wz1 : 0.5],
      height: H,
      radius: Math.max(H, wX, wZ) * 0.65,
    },
    triCount: totT,
    partCount: parts.length,
    quadPairs: totQ,
    rawExposedQuads: rawQ,
    voxelCm,
    sourceKind: 'voxelizer-greedy',
  };
}

function restBreathingTracks(parts: Record<string, VoxelPart>): Record<string, unknown> {
  const tracks: Record<string, unknown> = {};
  if (parts.torso) tracks.torso = [[0, [1, 0, 0], [0, 0, 0]], [0.5, [4, 0, 0], [0, 0.4, 0]], [1, [1, 0, 0], [0, 0, 0]]];
  if (parts.head) tracks.head = [[0, [-1, 0, 0]], [0.5, [-4, 3, 0]], [1, [-1, 0, 0]]];
  if (parts.armL) tracks.armL = [[0, [0, 0, 2]], [0.5, [0, 0, -2]], [1, [0, 0, 2]]];
  if (parts.armR) tracks.armR = [[0, [0, 0, -2]], [0.5, [0, 0, 2]], [1, [0, 0, -2]]];
  if (!Object.keys(tracks).length) {
    const first = Object.keys(parts)[0];
    if (first) tracks[first] = [[0, [0, 0, 0]], [0.5, [0, 1.5, 0]], [1, [0, 0, 0]]];
  }
  return { rest: { duration: 1.6, loop: true, tracks } };
}

// ------------------------------------------ Preset animasi standar ---

export type RigPreset = 'auto' | 'humanoid' | 'quadruped' | 'bird' | 'prop';

/** Petakan rigKind forge-mesh-v4 -> preset rig standar. */
export function rigKindToPreset(rigKind: unknown): RigPreset {
  const r = String(rigKind ?? '');
  if (r === 'biped' || r === 'mech') return 'humanoid';
  if (r === 'quadruped' || r === 'reptile') return 'quadruped';
  if (r === 'bird_flying' || r === 'bird_ground') return 'bird';
  if (r === 'insect_hexapod') return 'quadruped'; // pendekatan 4-kaki terdekat
  return 'prop';
}

/** Deteksi rig dari nama part yang ada. */
export function detectRigPreset(partNames: string[]): Exclude<RigPreset, 'auto'> {
  const has = (...names: string[]) => names.some((n) => partNames.includes(n));
  if (has('horseBody', 'legFL', 'legFR', 'legBL', 'legBR')) return 'quadruped';
  if (has('wingL', 'wingR')) return 'bird';
  if (has('pelvis', 'torso', 'armL', 'armR', 'legL', 'legR')) return 'humanoid';
  return 'prop';
}

/**
 * Spek animasi standar per jenis karakter (mengikuti pola animPreset battle2:
 * humanoid_melee -> rest/move/attack/death . Klip sumber TIDAK ditimpa —
 * preset hanya mengisi klip yang belum ada.
 */
function detectCombatKind(src: Record<string, unknown>, opt?: CombatKind): CombatKind {
  if (opt) return opt;
  const raw = String(src.combatKind || src.weaponStyle || src.weaponCombatSlot || '').toLowerCase();
  if (/sword|blade|axe|hammer|melee|katana|saber|slash/.test(raw)) return 'sword';
  if (/spear|lance|pike|halberd|polearm|glaive|thrust|yari/.test(raw)) return 'spear';
  if (/bow|crossbow|arrow|archer/.test(raw)) return 'bow';
  if (/pistol|handgun|revolver|blaster/.test(raw)) return 'pistol';
  if (/rifle|sniper|carbine|shotgun|smg|cannon|rpg|gun|laser|ranged/.test(raw)) return 'rifle';
  const nameHint = String(src.id || src.name || '');
  if (/spear|lance|halberd|pike/i.test(nameHint)) return 'spear';
  if (/bow|archer|crossbow/i.test(nameHint)) return 'bow';
  if (/pistol|revolver|gunner/i.test(nameHint)) return 'pistol';
  if (/rifle|sniper|trooper|marine/i.test(nameHint)) return 'rifle';
  return 'sword';
}

export function buildRigPresetAnims(
  rig: RigPreset,
  parts: Record<string, VoxelPart>,
  opts: { voxelCm?: number; combatKind?: CombatKind } = {}
): Record<string, unknown> {
  const kind = rig === 'auto' ? detectRigPreset(Object.keys(parts)) : rig;
  const has = (...names: string[]) => names.filter((n) => parts[n]);
  const tracks = (def: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(def).filter(([k]) => parts[k]));
  const out: Record<string, unknown> = {};

  if (kind === 'humanoid') {
    const [legL, legR, armL, armR, torso, head] = [has('legL')[0], has('legR')[0], has('armL')[0], has('armR')[0], has('torso')[0], has('head')[0]];
    const deg = (v: number) => Math.round(v * 10) / 10;
    const rad2deg = 180 / Math.PI;
    const s = (p: number, off = 0) => Math.sin((p + off) * Math.PI * 2);
    const c = (p: number, off = 0) => Math.cos((p + off) * Math.PI * 2);

    // Bridge dustforge evaluateV3Pose('biped') procedural curves -> 9-keyframe FK battle2 clips
    const N = 9;
    const ts = Array.from({ length: N }, (_, i) => Math.round((i / (N - 1)) * 1000) / 1000);

    // rest: natural breathing + gentle head look + arm flare
    const restT: Record<string, unknown> = {};
    if (torso) restT[torso] = ts.map((p) => [p, [deg(s(p) * 0.04 * rad2deg), deg(s(p * 0.5) * 0.05 * rad2deg), 0]]);
    if (head) restT[head] = ts.map((p) => [p, [deg(-s(p, 0.1) * 0.04 * rad2deg), deg(s(p * 0.5) * 0.12 * rad2deg), 0]]);
    if (armL) restT[armL] = ts.map((p) => [p, [deg(s(p) * 0.05 * rad2deg), 0, deg(0.08 * rad2deg)]]);
    if (parts.forearmL) restT.forearmL = ts.map((p) => [p, [deg(-0.22 * rad2deg), 0, 0]]);
    if (armR) restT[armR] = ts.map((p) => [p, [deg(-s(p) * 0.05 * rad2deg), 0, deg(-0.08 * rad2deg)]]);
    if (parts.forearmR) restT.forearmR = ts.map((p) => [p, [deg(-0.22 * rad2deg), 0, 0]]);
    if (parts.wingL) restT.wingL = ts.map((p) => [p, [0, deg(s(p) * 8), deg(s(p) * 2)]]);
    if (parts.wingR) restT.wingR = ts.map((p) => [p, [0, deg(-s(p) * 8), deg(-s(p) * 2)]]);
    if (Object.keys(restT).length) out.rest = { duration: 1.6, loop: true, tracks: restT };

    // move: dustforge biped stride (counter-twist torso, head counter-turn, bent elbows & knees, vertical bob)
    // If mounted (has mountLegFL/FR/BL/BR), animate the mount's 4 legs in diagonal trot and keep rider legs planted!
    const hasMount = !!(parts.mountLegFL || parts.mountLegFR || parts.mountLegBL || parts.mountLegBR);
    const moveT: Record<string, unknown> = {};
    if (hasMount) {
      moveT.pelvis = ts.map((p) => [
        p,
        [deg(s(p * 2) * 3.5), 0, 0],
        [0, deg(Math.abs(s(p * 2)) * 0.42 - 0.12), 0],
      ]);
      if (torso) moveT[torso] = ts.map((p) => [
        p,
        [deg(0.06 * rad2deg - s(p * 2) * 2.5), deg(-s(p, 0) * 0.06 * rad2deg), deg(s(p, 0) * 0.03 * rad2deg)],
      ]);
      if (head) moveT[head] = ts.map((p) => [p, [deg(-0.08 * rad2deg), deg(s(p, 0) * 0.06 * rad2deg), 0]]);
      if (armL) moveT[armL] = ts.map((p) => [p, [deg(-18 + s(p, 0) * 6), 0, deg(8)]]);
      if (parts.forearmL) moveT.forearmL = ts.map((p) => [p, [deg(-28 - Math.max(0, s(p * 2)) * 6), 0, 0]]);
      if (armR) moveT[armR] = ts.map((p) => [p, [deg(-12 - s(p, 0) * 5), 0, deg(-8)]]);
      if (parts.forearmR) moveT.forearmR = ts.map((p) => [p, [deg(-24 - Math.max(0, s(p * 2)) * 6), 0, 0]]);
      if (parts.mountLegFL) moveT.mountLegFL = ts.map((p) => [p, [deg(-s(p, 0) * 28), 0, 0]]);
      if (parts.mountLegBR) moveT.mountLegBR = ts.map((p) => [p, [deg(-s(p, 0) * 28), 0, 0]]);
      if (parts.mountLegFR) moveT.mountLegFR = ts.map((p) => [p, [deg(-s(p, 0.5) * 28), 0, 0]]);
      if (parts.mountLegBL) moveT.mountLegBL = ts.map((p) => [p, [deg(-s(p, 0.5) * 28), 0, 0]]);
    } else {
      if (torso) moveT[torso] = ts.map((p) => [
        p,
        [deg(0.04 * rad2deg), deg(-s(p, 0) * 0.12 * rad2deg), deg(s(p, 0) * 0.04 * rad2deg)],
        [0, deg(Math.abs(s(p * 2)) * 0.35 - 0.12), 0],
      ]);
      if (head) moveT[head] = ts.map((p) => [p, [deg(-0.08 * rad2deg), deg(s(p, 0) * 0.08 * rad2deg), 0]]);
      if (armL) moveT[armL] = ts.map((p) => [p, [deg(s(p, 0) * 0.58 * rad2deg), 0, deg(0.1 * rad2deg)]]);
      if (parts.forearmL) moveT.forearmL = ts.map((p) => [p, [deg((-0.28 - Math.max(0, -s(p, 0)) * 0.38) * rad2deg), 0, 0]]);
      if (armR) moveT[armR] = ts.map((p) => [p, [deg(s(p, 0.5) * 0.58 * rad2deg), 0, deg(-0.1 * rad2deg)]]);
      if (parts.forearmR) moveT.forearmR = ts.map((p) => [p, [deg((-0.28 - Math.max(0, -s(p, 0.5)) * 0.38) * rad2deg), 0, 0]]);
      if (legL) moveT[legL] = ts.map((p) => [p, [deg(-s(p, 0) * 0.56 * rad2deg), 0, 0]]);
      if (parts.shinL) moveT.shinL = ts.map((p) => [p, [deg(Math.max(0, c(p, 0)) * 0.65 * rad2deg), 0, 0]]);
      if (legR) moveT[legR] = ts.map((p) => [p, [deg(-s(p, 0.5) * 0.56 * rad2deg), 0, 0]]);
      if (parts.shinR) moveT.shinR = ts.map((p) => [p, [deg(Math.max(0, c(p, 0.5)) * 0.65 * rad2deg), 0, 0]]);
    }
    if (parts.wingL) moveT.wingL = ts.map((p) => [p, [0, deg(s(p, 0) * 16), deg(s(p, -0.15) * 6)]]);
    if (parts.wingR) moveT.wingR = ts.map((p) => [p, [0, deg(-s(p, 0) * 16), deg(-s(p, -0.15) * 6)]]);
    if (parts.backpack) moveT.backpack = ts.map((p) => [p, [deg(s(p * 2) * 3), 0, deg(c(p, 0) * 2.5)]]);
    if (Object.keys(moveT).length) out.move = { duration: 1.0, loop: true, tracks: moveT };

    // attack: stok animasi sesuai combatKind (sword/spear/bow/pistol/rifle/unarmed) dengan sendi siku & lutut
    const combat: CombatKind = opts.combatKind || 'sword';
    const atkT: Record<string, unknown> = {};
    const sw = (p: number) => Math.sin(p * Math.PI * 2);
    if (combat === 'spear') {
      // Thrust forward along +Z with elbow extension, torso lunge, & weaponR counter-rotation so +Z spear stays level forward
      if (torso) atkT[torso] = [[0, [4, -14, 0], [0, 0, 0]], [0.3, [8, -22, 0], [0, 0, -0.3]], [0.55, [12, 14, 0], [0, 0, 0.8]], [1, [4, -14, 0], [0, 0, 0]]];
      if (head) atkT[head] = [[0, [-4, 14, 0]], [0.55, [-10, -12, 0]], [1, [-4, 14, 0]]];
      if (armR) atkT[armR] = [[0, [-35, 0, -14]], [0.3, [-20, 0, -18]], [0.55, [-92, 0, -6]], [1, [-35, 0, -14]]];
      if (parts.forearmR) atkT.forearmR = [[0, [-55, 0, 0]], [0.3, [-72, 0, 0]], [0.55, [-4, 0, 0]], [1, [-55, 0, 0]]];
      if (parts.weaponR) atkT.weaponR = [[0, [90, 0, 0]], [0.3, [92, 0, 0]], [0.55, [96, 0, 0]], [1, [90, 0, 0]]];
      if (armL) atkT[armL] = [[0, [-25, 0, 14]], [0.55, [12, 0, 18]], [1, [-25, 0, 14]]];
      if (parts.forearmL) atkT.forearmL = [[0, [-35, 0, 0]], [0.55, [-20, 0, 0]], [1, [-35, 0, 0]]];
      out.attack = { duration: 0.65, loop: false, tracks: atkT };
    } else if (combat === 'bow') {
      // Left arm raises straight forward (+Z); counter-rotate shieldL (+85° X) so bow stays upright & arrow aims +Z!
      if (torso) atkT[torso] = [[0, [0, 20, 0]], [0.5, [0, 26, 0]], [0.75, [0, 24, 0]], [1, [0, 20, 0]]];
      if (head) atkT[head] = [[0, [0, -20, 0]], [0.5, [0, -24, 0]], [1, [0, -20, 0]]];
      if (armL) atkT[armL] = [[0, [-85, 0, 6]], [0.7, [-86, 0, 6]], [1, [-85, 0, 6]]];
      if (parts.forearmL) atkT.forearmL = [[0, [0, 0, 0]], [1, [0, 0, 0]]];
      if (parts.shieldL) atkT.shieldL = [[0, [85, 0, 0]], [0.7, [86, 0, 0]], [1, [85, 0, 0]]];
      if (armR) atkT[armR] = [[0, [-82, -10, -8]], [0.55, [-84, -18, -16]], [0.68, [-84, -18, -16]], [0.78, [-78, 4, -10]], [1, [-82, -10, -8]]];
      if (parts.forearmR) atkT.forearmR = [[0, [-18, 0, 0]], [0.55, [-96, 0, 0]], [0.68, [-96, 0, 0]], [0.78, [-28, 0, 0]], [1, [-18, 0, 0]]];
      out.attack = { duration: 0.85, loop: false, tracks: atkT };
    } else if (combat === 'pistol') {
      // One-handed quick aim forward + crisp upward muzzle flip recoil (+ weaponR counter-rotation)
      if (torso) atkT[torso] = [[0, [2, -10, 0]], [0.3, [0, -12, 0]], [0.42, [-4, -10, 0]], [1, [2, -10, 0]]];
      if (head) atkT[head] = [[0, [-2, 10, 0]], [1, [-2, 10, 0]]];
      if (armR) atkT[armR] = [[0, [-86, 0, -4]], [0.3, [-88, 0, -4]], [0.42, [-108, 0, -4]], [0.7, [-86, 0, -4]], [1, [-86, 0, -4]]];
      if (parts.forearmR) atkT.forearmR = [[0, [-6, 0, 0]], [0.42, [-24, 0, 0]], [0.7, [-6, 0, 0]], [1, [-6, 0, 0]]];
      if (parts.weaponR) atkT.weaponR = [[0, [92, 0, 0]], [0.3, [94, 0, 0]], [0.42, [114, 0, 0]], [0.7, [92, 0, 0]], [1, [92, 0, 0]]];
      if (armL) atkT[armL] = [[0, [6, 0, 12]], [1, [6, 0, 12]]];
      out.attack = { duration: 0.45, loop: false, tracks: atkT };
    } else if (combat === 'rifle') {
      // Two-handed steady aim + tight shoulder kick recoil (+ weaponR counter-rotation)
      if (torso) atkT[torso] = [[0, [4, -18, 0]], [0.3, [4, -18, 0]], [0.42, [-2, -20, 0], [0, 0, -0.4]], [0.75, [4, -18, 0]], [1, [4, -18, 0]]];
      if (head) atkT[head] = [[0, [-4, 16, 0]], [1, [-4, 16, 0]]];
      if (armR) atkT[armR] = [[0, [-82, 0, -8]], [0.42, [-96, 0, -8], [0, 0, -0.4]], [0.75, [-82, 0, -8]], [1, [-82, 0, -8]]];
      if (parts.forearmR) atkT.forearmR = [[0, [-14, 0, 0]], [0.42, [-28, 0, 0]], [0.75, [-14, 0, 0]], [1, [-14, 0, 0]]];
      if (parts.weaponR) atkT.weaponR = [[0, [96, 0, 0]], [0.42, [108, 0, 0]], [0.75, [96, 0, 0]], [1, [96, 0, 0]]];
      if (armL) atkT[armL] = [[0, [-68, -24, 18]], [0.42, [-78, -24, 18]], [0.75, [-68, -24, 18]], [1, [-68, -24, 18]]];
      if (parts.forearmL) atkT.forearmL = [[0, [-36, 0, 0]], [0.42, [-48, 0, 0]], [0.75, [-36, 0, 0]], [1, [-36, 0, 0]]];
      out.attack = { duration: 0.55, loop: false, tracks: atkT };
    } else {
      // sword / unarmed: bridge dustforge `battle_slash` curve -> 9-keyframe FK battle2 clip
      if (torso) atkT[torso] = ts.map((p) => [p, [deg(0.1 * rad2deg), deg(sw(p) * 0.28 * rad2deg), 0]]);
      if (head) atkT[head] = ts.map((p) => [p, [deg(-0.12 * rad2deg), deg(-sw(p) * 0.24 * rad2deg), 0]]);
      if (armR) atkT[armR] = ts.map((p) => [p, [deg((-1.15 - sw(p) * 0.72) * rad2deg), 0, deg(-0.35 * rad2deg)]]);
      if (parts.forearmR) atkT.forearmR = ts.map((p) => [p, [deg((-0.55 - Math.max(0, sw(p)) * 0.45) * rad2deg), 0, 0]]);
      if (armL) atkT[armL] = ts.map((p) => [p, [deg((-0.45 + sw(p) * 0.35) * rad2deg), 0, deg(0.3 * rad2deg)]]);
      if (parts.forearmL) atkT.forearmL = ts.map((p) => [p, [deg(-0.55 * rad2deg), 0, 0]]);
      out.attack = { duration: 0.75, loop: false, tracks: atkT };
    }
    if (parts.wingL) atkT.wingL = ts.map((p) => [p, [0, deg((-0.18 + sw(p) * 0.32) * rad2deg), deg(sw(p) * 6)]]);
    if (parts.wingR) atkT.wingR = ts.map((p) => [p, [0, deg((0.18 - sw(p) * 0.32) * rad2deg), deg(-sw(p) * 6)]]);
    // death: jatuh ke belakang, menghadap atas (rotasi sumbu X negatif pada
    // pelvis, bukan sumbu Z yang membuat miring ke samping). Pelvis diturunkan
    // supaya badan rebah di tanah; kaki & senjata ikut karena child pelvis.
    const deathRoot = parts.pelvis ? 'pelvis' : torso;
    if (deathRoot) {
      const hipY = Array.isArray(parts.pelvis?.pivot) ? Number(parts.pelvis.pivot[1]) : 8;
      const drop = Math.max(1, Math.round((hipY - 2) * 10) / 10);
      out.death = {
        duration: 0.9,
        loop: false,
        // Ryan: translasi (drop) satuan VOXEL — V4MeshRenderer mengonversi ke
        // unit mesh (meter) lewat flag ini. Tanpa konversi, drop 7 voxel
        // diterapkan sebagai 7 meter → mayat melayang/tenggelam (bug tema
        // namek/saiya yang memakai preset death ini).
        unitVoxel: true,
        tracks: {
          [deathRoot]: [
            [0, [0, 0, 0], [0, 0, 0]],
            [0.5, [-40, 0, 0], [0, -drop * 0.45, 0]],
            [1, [-85, 0, 0], [0, -drop, 0]],
          ],
          ...(torso && torso !== deathRoot ? { [torso]: [[0, [0, 0, 0]], [1, [-8, 0, 0]]] } : {}),
          ...(head ? { [head]: [[0, [0, 0, 0]], [1, [25, 0, 0]]] } : {}),
          ...(armL ? { [armL]: [[0, [0, 0, 0]], [1, [0, 0, 55]]] } : {}),
          ...(armR ? { [armR]: [[0, [0, 0, 0]], [1, [0, 0, -55]]] } : {}),
        },
      };
    }
    return out;
  }

  if (kind === 'quadruped') {
    const [legFL, legFR, legBL, legBR] = [has('legFL', 'legFLeg')[0], has('legFR', 'legFRLeg')[0], has('legBL', 'legBLeg')[0], has('legBR', 'legBRLeg')[0]];
    const deg = (v: number) => Math.round(v * 10) / 10;
    const W = 5;
    const swing = (sign: number) => Array.from({ length: W }, (_, i) => {
      const t = i / (W - 1);
      return [Math.round(t * 100) / 100, [deg(sign * 18 * Math.sin(t * Math.PI * 2)), 0, 0]];
    });
    const restT: Record<string, unknown> = {};
    const body = has('horseBody', 'body')[0];
    if (body) restT[body] = [[0, [1, 0, 0]], [0.5, [3, 0, 0]], [1, [1, 0, 0]]];
    if (Object.keys(restT).length) out.rest = { duration: 1.8, loop: true, tracks: restT };
    const moveT: Record<string, unknown> = {};
    if (legFL) moveT[legFL] = swing(1);
    if (legBR) moveT[legBR] = swing(1);
    if (legFR) moveT[legFR] = swing(-1);
    if (legBL) moveT[legBL] = swing(-1);
    if (body) moveT[body] = [[0, [2, 0, 0]], [0.25, [2, 0, 2]], [0.5, [2, 0, 0]], [0.75, [2, 0, -2]], [1, [2, 0, 0]]];
    if (Object.keys(moveT).length) out.move = { duration: 0.9, loop: true, tracks: moveT };
    return out;
  }

  if (kind === 'bird') {
    const [wingL, wingR] = [has('wingL')[0], has('wingR')[0]];
    const flap = (sign: number): Array<[number, number[]]> => [[0, [0, 0, sign * 25]], [0.5, [0, 0, sign * -25]], [1, [0, 0, sign * 25]]];
    const restT: Record<string, unknown> = {};
    if (wingL) restT[wingL] = flap(1).map((k) => [k[0], [k[1][0], k[1][1], k[1][2] / 4]]);
    if (wingR) restT[wingR] = flap(-1).map((k) => [k[0], [k[1][0], k[1][1], k[1][2] / 4]]);
    if (Object.keys(restT).length) out.rest = { duration: 2.2, loop: true, tracks: restT };
    const flyT: Record<string, unknown> = {};
    if (wingL) flyT[wingL] = flap(1);
    if (wingR) flyT[wingR] = flap(-1);
    if (Object.keys(flyT).length) out.move = { duration: 0.6, loop: true, tracks: flyT };
    return out;
  }

  // prop: ayunan lembut HANYA untuk part daun/bendera/api/asap — bangunan, tembok & batu tetap diam!
  const names = Object.keys(parts);
  const swayPart = names.find((n) => /canopy|leaf|leaves|foliage|banner|flag|smoke|flame|cape/i.test(n));
  if (swayPart) {
    out.rest = {
      duration: 2.4,
      loop: true,
      tracks: { [swayPart]: [[0, [0, 0, 0]], [0.5, [1.5, 2, 0]], [1, [0, 0, 0]]] },
    };
  }
  return out;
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
    animations: buildRigPresetAnims('prop', { sprite: { size: [sx, sy, sz], pivot: [0, 0, 0], offset: [0, 0, 0], layers: [] } }),
  };
  asset.sourceInfo = { kind: 'image', voxels: total, widthVox: sx, heightVox: sy, depthVox: sz, mode };
  warnings.push(`${total} voxel · ${sx}×${sy}×${sz} · ${pal.size} warna palet · mode ${mode}`);
  return { asset, warnings };
}

// ------------------------------------------------ Weapon attach ---

export interface WeaponAttachOptions {
  /** Offset dalam voxel relatif terhadap grip tangan (bawah-tengah armR/armL). */
  dx?: number;
  dy?: number;
  dz?: number;
  /** Rotasi sumbu X dalam derajat (mis. 90 = mengarah lurus ke +Z). */
  rotXDeg?: number;
}

/**
 * Gabungkan aset senjata (voxel battle2) menjadi part anak `weaponR` (parent `armR`)
 * atau `shieldL` (parent `armL`) pada aset karakter, lengkap dengan merge palet & lights.
 */
export function attachWeaponToAsset(
  base: VoxelAssetOut,
  weapon: VoxelAssetOut,
  slot: 'weaponR' | 'shieldL' = 'weaponR',
  opts: WeaponAttachOptions = {}
): VoxelAssetOut {
  const parentName = slot === 'shieldL'
    ? (base.parts.forearmL ? 'forearmL' : 'armL')
    : (base.parts.forearmR ? 'forearmR' : 'armR');
  const parentPart = base.parts[parentName];
  if (!parentPart) {
    throw new Error(`Karakter tidak memiliki part "${parentName}" untuk ${slot}.`);
  }

  const out: VoxelAssetOut = JSON.parse(JSON.stringify(base));
  out.rig = 'fk';
  const usedKeys = new Set(Object.keys(out.palette));
  const hexToKey = new Map<string, string>();
  for (const [k, hex] of Object.entries(out.palette)) {
    hexToKey.set(hex.toLowerCase(), k);
  }
  const allocKey = (hex: string): string => {
    const low = hex.toLowerCase();
    const existing = hexToKey.get(low);
    if (existing) return existing;
    for (const cand of PALETTE_KEYS) {
      if (!usedKeys.has(cand)) {
        usedKeys.add(cand);
        out.palette[cand] = hex;
        hexToKey.set(low, cand);
        return cand;
      }
    }
    // Palet penuh: pakai warna terdekat yang sudah ada
    const tr = parseInt(hex.slice(1, 3), 16), tg = parseInt(hex.slice(3, 5), 16), tb = parseInt(hex.slice(5, 7), 16);
    let bestKey = Object.keys(out.palette)[0] || '1';
    let bestD = Infinity;
    for (const [k, h] of Object.entries(out.palette)) {
      const dr = parseInt(h.slice(1, 3), 16) - tr;
      const dg = parseInt(h.slice(3, 5), 16) - tg;
      const db = parseInt(h.slice(5, 7), 16) - tb;
      const d = dr * dr + dg * dg + db * db;
      if (d < bestD) { bestD = d; bestKey = k; }
    }
    return bestKey;
  };

  // Remap weapon palette & lights
  const remap = new Map<string, string>();
  for (const [k, hex] of Object.entries(weapon.palette || {})) {
    if (k === '0') continue;
    const nk = allocKey(hex);
    remap.set(k, nk);
    const wl = weapon.lights?.[k];
    if (wl) {
      if (!out.lights) out.lights = {};
      out.lights[nk] = { ...wl };
    }
  }

  // Kumpulkan semua voxel senjata ke koordinat lokal (lalu putar rotXDeg di sekitar bawah-tengah)
  const rawVox: Array<{ x: number; y: number; z: number; key: string }> = [];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const wp of Object.values(weapon.parts || {})) {
    const [sx, sy, sz] = wp.size;
    const [ox, oy, oz] = wp.offset;
    for (let y = 0; y < sy; y++) {
      const layer = wp.layers[y] || '';
      for (let z = 0; z < sz; z++) {
        for (let x = 0; x < sx; x++) {
          const ch = layer[z * sx + x];
          if (!ch || ch === '0') continue;
          const nk = remap.get(ch);
          if (!nk) continue;
          const wx = ox + x, wy = oy + y, wz = oz + z;
          rawVox.push({ x: wx, y: wy, z: wz, key: nk });
          if (wx < minX) minX = wx; if (wx > maxX) maxX = wx;
          if (wy < minY) minY = wy; if (wy > maxY) maxY = wy;
          if (wz < minZ) minZ = wz; if (wz > maxZ) maxZ = wz;
        }
      }
    }
  }
  if (!rawVox.length) throw new Error('Aset senjata tidak memiliki voxel solid.');

  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const gripY = minY;
  const rotXDeg = opts.rotXDeg ?? 0;

  const handX = Math.round(parentPart.offset[0] + parentPart.size[0] * 0.5) + (opts.dx ?? 0);
  const handY = parentPart.offset[1] + 1 + (opts.dy ?? 0);
  const handZ = Math.round(parentPart.offset[2] + parentPart.size[2] * 0.5) + (opts.dz ?? 0);

  // Keep weapon voxels axis-aligned (dead-straight barrel/blade, zero stair-stepping)
  // and apply rotXDeg cleanly as an FK track rotation instead of rotating voxel cells.
  const grid = new Map<string, string>();
  let oMinX = Infinity, oMaxX = -Infinity, oMinY = Infinity, oMaxY = -Infinity, oMinZ = Infinity, oMaxZ = -Infinity;
  for (const v of rawVox) {
    const tx = Math.round(handX + (v.x - cx));
    const ty = Math.round(handY + (v.y - gripY));
    const tz = Math.round(handZ + (v.z - cz));
    grid.set(`${tx},${ty},${tz}`, v.key);
    if (tx < oMinX) oMinX = tx; if (tx > oMaxX) oMaxX = tx;
    if (ty < oMinY) oMinY = ty; if (ty > oMaxY) oMaxY = ty;
    if (tz < oMinZ) oMinZ = tz; if (tz > oMaxZ) oMaxZ = tz;
  }

  const sx = oMaxX - oMinX + 1;
  const sy = oMaxY - oMinY + 1;
  const sz = oMaxZ - oMinZ + 1;
  const layers: string[] = [];
  for (let y = 0; y < sy; y++) {
    let s = '';
    for (let z = 0; z < sz; z++) {
      for (let x = 0; x < sx; x++) {
        s += grid.get(`${oMinX + x},${oMinY + y},${oMinZ + z}`) ?? '0';
      }
    }
    layers.push(s);
  }

  out.parts[slot] = {
    size: [sx, sy, sz],
    pivot: [handX, handY, handZ],
    offset: [oMinX, oMinY, oMinZ],
    parent: parentName,
    layers,
  };

  // Inject rotXDeg as FK base rotation on every animation clip for this weapon slot
  if (Math.abs(rotXDeg) > 0.01) {
    const anims = (out.animations || {}) as Record<string, { duration?: number; loop?: boolean; tracks?: Record<string, Array<[number, number[]?, number[]?]>> }>;
    for (const clip of Object.values(anims)) {
      if (!clip?.tracks) continue;
      clip.tracks[slot] = [
        [0, [round1(rotXDeg), 0, 0]],
        [1, [round1(rotXDeg), 0, 0]],
      ];
    }
  }
  return out;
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
        character: JSON.parse(JSON.stringify(asset, (k, v) => (k.startsWith('__') ? undefined : v))),
      },
    ],
  };
}
