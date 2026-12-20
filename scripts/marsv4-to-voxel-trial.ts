/**
 * TRIAL SEKALI JALAN — Mars V4 (mars-poly-v4) -> .voxel.json untuk battle2/public/testrender.html
 *
 * BUKAN fitur permanen / BUKAN tombol UI. Dipakai sekali untuk membuktikan apakah aset
 * DustForge Mars V4 bisa dirender testrender.html sebagai .voxel.json.
 *
 * Cara pakai (dari ~/git/game/battle2):
 *   ./node_modules/.bin/tsx scripts/marsv4-to-voxel-trial.ts [input.json] [output.voxel.json]
 * Default: ~/orion-assets/orion_hulk_kekar.json -> public/hulk_trial.voxel.json
 *
 * Aturan konversi:
 * - Primitif Mars V4 (meter, +Y atas) -> grid voxel 10 cm, skala 0.9x untuk Hulk
 *   (tinggi asli 2.065 m -> ~1.86 m -> 19 voxel, muat maxHeight 20).
 * - Semua part dihitung dalam SATU grid dunia yang sama, jadi offset/pivot antar-part
 *   konsisten (seperti majapahit_spearman.json: offset = sudut min grid dunia part).
 * - Warna per voxel dari posisi Y di dalam primitifnya: sepertiga atas -> topColor,
 *   sepertiga bawah -> botColor, tengah -> color.
 * - Cermin X: Mars kiri ada di -X, kontrak voxel +X = kiri (spearman armL di +X);
 *   wajah tetap +Z (mata/brow Mars di +Z). Primitif sub-voxel (mata, ujung
 *   rambut) yang tidak mengisi satu voxel pun tetap diberi 1 voxel di pusatnya.
 * - Pemetaan part Mars V4 -> part voxel kanonik (REQUIRED_PARTS):
 *     pelvis->pelvis, spine+torso->torso, neck+head->head,
 *     leftUpperArm+leftForearm+leftHand->armL, (kanan -> armR),
 *     leftThigh+leftShin+leftFoot->legL, (kanan -> legR).
 *   Yang tidak ada padanannya: tidak ada (semua 17 part Mars Hulk terpetakan).
 * - Animasi: HANYA idle (napas ringan). walk/attack/death BELUM ada — trial ini
 *   jujur hanya idle; testrender tetap bisa me-render frame idle.
 * - Senjata: Hulk tidak punya senjata di sumber Mars V4 (tangan kosong) -> tanpa weaponR.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const SCALE = 0.9; // Hulk 2.065 m -> ~1.86 m
const VOX = 0.1; // 1 voxel = 10 cm
const K = SCALE / VOX; // meter -> koordinat voxel kontinu = *9

const PART_MAP: Record<string, string> = {
  pelvis: "pelvis",
  spine: "torso",
  torso: "torso",
  neck: "head",
  head: "head",
  leftUpperArm: "armL",
  leftForearm: "armL",
  leftHand: "armL",
  rightUpperArm: "armR",
  rightForearm: "armR",
  rightHand: "armR",
  leftThigh: "legL",
  leftShin: "legL",
  leftFoot: "legL",
  rightThigh: "legR",
  rightShin: "legR",
  rightFoot: "legR",
};
const PARENTS: Record<string, string> = {
  pelvis: "",
  torso: "pelvis",
  head: "torso",
  armL: "torso",
  armR: "torso",
  legL: "pelvis",
  legR: "pelvis",
};
const PART_ORDER = ["pelvis", "torso", "head", "armL", "armR", "legL", "legR"];
const PALETTE_KEYS = "123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

type Prim = {
  kind: string;
  part: string;
  color?: string;
  topColor?: string;
  botColor?: string;
  [k: string]: unknown;
};

const num = (p: Prim, k: string): number => {
  const v = p[k];
  if (typeof v !== "number" || !Number.isFinite(v)) throw new Error(`prim ${p.part}/${p.kind} kehilangan angka ${k}`);
  return v;
};

// --- rasterisasi primitif ke voxel (koordinat voxel kontinu; voxel i berpusat di i+0.5) ---
function rasterize(p: Prim, set: (x: number, y: number, z: number, key: string) => void, colorKey: (hex: string) => string) {
  const col = (hex: string | undefined, fallback: string): string => colorKey(hex ?? fallback);
  if (p.kind === "ellipsoid") {
    // Cermin X: di Mars V4 lengan kiri ada di -X, sedangkan kontrak voxel
    // (+X = kiri karakter, dibuktikan spearman armL di +X) menaruhnya di +X.
    // Wajah tetap di +Z (mata/brow Mars di +Z, sama seperti kontrak).
    const cx = -num(p, "cx") * K, cy = num(p, "cy") * K, cz = num(p, "cz") * K;
    const rx = num(p, "rx") * K, ry = num(p, "ry") * K, rz = num(p, "rz") * K;
    const yMin = cy - ry, yMax = cy + ry;
    for (let ix = Math.floor(cx - rx) - 1; ix <= Math.ceil(cx + rx) + 1; ix++)
      for (let iy = Math.floor(cy - ry) - 1; iy <= Math.ceil(cy + ry) + 1; iy++)
        for (let iz = Math.floor(cz - rz) - 1; iz <= Math.ceil(cz + rz) + 1; iz++) {
          const dx = (ix + 0.5 - cx) / rx, dy = (iy + 0.5 - cy) / ry, dz = (iz + 0.5 - cz) / rz;
          if (dx * dx + dy * dy + dz * dz > 1.05) continue;
          set(ix, iy, iz, pickColor(p, iy + 0.5, yMin, yMax, col));
        }
    return;
  }
  if (p.kind === "cylinder" || p.kind === "cone") {
    const ax = -num(p, "x0") * K, ay = num(p, "y0") * K, az = num(p, "z0") * K;
    const bx = -num(p, "x1") * K, by = num(p, "y1") * K, bz = num(p, "z1") * K;
    const r0 = (p.kind === "cone" ? num(p, "r") : num(p, "rBot")) * K;
    const r1 = (p.kind === "cone" ? 0 : num(p, "rTop")) * K;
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
          const d2 = qx * qx + qy * qy + qz * qz;
          if (d2 > r * r + 0.25) continue; // toleransi sama seperti kontrak ops "cyl"
          set(ix, iy, iz, pickColor(p, iy + 0.5, yMin, yMax, col));
        }
    return;
  }
  throw new Error(`kind primitif tidak dikenal: ${p.kind} (part ${p.part})`);
}

// Warna dari posisi Y voxel di dalam primitif: atas -> topColor, bawah -> botColor.
function pickColor(p: Prim, vy: number, yMin: number, yMax: number, col: (hex: string | undefined, fb: string) => string): string {
  const base = (p.color as string) ?? "#888888";
  const extent = yMax - yMin;
  if (extent < 0.5) return col(base, base);
  const t = (vy - yMin) / extent;
  if (t >= 2 / 3) return col(p.topColor, base);
  if (t <= 1 / 3) return col(p.botColor, base);
  return col(base, base);
}

function main() {
  const inPath = resolve(process.argv[2] ?? "/home/ryan/orion-assets/orion_hulk_kekar.json");
  const outPath = resolve(process.argv[3] ?? "public/hulk_trial.voxel.json");
  const src = JSON.parse(readFileSync(inPath, "utf8")) as { id?: string; primitives: Prim[] };
  const prims = src.primitives;
  console.log(`input: ${inPath} (${prims.length} primitif, id=${src.id ?? "-"})`);

  // Palet: kumpulkan warna unik sesuai urutan kemunculan pertama.
  const palette: Record<string, string> = {};
  const keyOf = new Map<string, string>();
  const colorKey = (hex: string): string => {
    let k = keyOf.get(hex);
    if (!k) {
      if (keyOf.size >= PALETTE_KEYS.length) throw new Error("warna unik melebihi kunci palet 1 karakter");
      k = PALETTE_KEYS[keyOf.size];
      keyOf.set(hex, k);
      palette[k] = hex;
    }
    return k;
  };

  // Voxel per part kanonik: key "x,y,z" -> kunci palet (primitif belakangan menimpa).
  const voxels = new Map<string, Map<string, string>>();
  for (const part of PART_ORDER) voxels.set(part, new Map());
  const unmapped: string[] = [];
  const zeroYield: { prim: Prim; target: string }[] = [];
  // Pusat primitif dalam koordinat voxel (dengan cermin X yang sama).
  const centerOf = (p: Prim): [number, number, number] => {
    if (p.kind === "ellipsoid") return [Math.floor(-num(p, "cx") * K), Math.floor(num(p, "cy") * K), Math.floor(num(p, "cz") * K)];
    return [
      Math.floor(((-num(p, "x0") - num(p, "x1")) / 2) * K),
      Math.floor(((num(p, "y0") + num(p, "y1")) / 2) * K),
      Math.floor(((num(p, "z0") + num(p, "z1")) / 2) * K),
    ];
  };
  for (const p of prims) {
    const target = PART_MAP[p.part];
    if (!target) { unmapped.push(p.part); continue; }
    const store = voxels.get(target)!;
    let yielded = 0;
    rasterize(p, (x, y, z, key) => { yielded++; store.set(`${x},${y},${z}`, key); }, colorKey);
    // Primitif lebih kecil dari 1 voxel (mis. mata r=1.7 cm, ujung rambut)
    // dicatat dulu — dicap SETELAH semua primitif (post-pass), supaya tidak
    // tertimpa primitif penghubung yang datang belakangan di array.
    if (yielded === 0) zeroYield.push({ prim: p, target });
  }
  for (const { prim: p, target } of zeroYield) {
    const store = voxels.get(target)!;
    const [cx, cy, cz] = centerOf(p);
    store.set(`${cx},${cy},${cz}`, colorKey((p.color as string) ?? "#888888"));
  }
  if (unmapped.length) console.log(`PERINGATAN part tak terpetakan (dilewati): ${[...new Set(unmapped)].join(", ")}`);
  if (zeroYield.length) console.log(`Primitif sub-voxel -> 1 voxel di pusat, post-pass (${zeroYield.length}): ${[...new Set(zeroYield.map((z) => `${z.prim.part}/${z.prim.kind}`))].join(", ")}`);

  // Bangun parts: size/offset/layers (layers[y] bottom-up, isi [z*sx + x]).
  const parts: Record<string, { size: [number, number, number]; pivot: [number, number, number]; offset: [number, number, number]; parent: string; layers: string[] }> = {};
  let totalFilled = 0;
  let height = 0;
  for (const name of PART_ORDER) {
    const store = voxels.get(name)!;
    if (store.size === 0) throw new Error(`part ${name} kosong — tidak ada voxel`);
    let minX = 1e9, minY = 1e9, minZ = 1e9, maxX = -1e9, maxY = -1e9, maxZ = -1e9;
    for (const key of store.keys()) {
      const [x, y, z] = key.split(",").map(Number);
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
    }
    const sx = maxX - minX + 1, sy = maxY - minY + 1, sz = maxZ - minZ + 1;
    const grid = new Map<string, string>(store);
    const layers: string[] = [];
    for (let y = 0; y < sy; y++) {
      let s = "";
      for (let z = 0; z < sz; z++)
        for (let x = 0; x < sx; x++)
          s += grid.get(`${minX + x},${minY + y},${minZ + z}`) ?? "0";
      layers.push(s);
    }
    totalFilled += store.size;
    height = Math.max(height, minY + sy);
    parts[name] = {
      size: [sx, sy, sz],
      pivot: [0, 0, 0], // diisi di bawah
      offset: [minX, minY, minZ],
      parent: PARENTS[name],
      layers,
    };
    console.log(`  ${name}: size [${sx},${sy},${sz}] offset [${minX},${minY},${minZ}] filled ${store.size}`);
  }

  // Pivot (koordinat voxel dunia, seperti spearman):
  // pelvis = pusat pelvis (cy 1.08 m); torso = bawah torso (~1.08 m); head = bawah grid head;
  // armL/R = bahu (puncak upper arm); legL/R = pangkal paha (puncak thigh).
  const topOf = (marsParts: string[]): { x: number; y: number; z: number } => {
    let best: { x: number; y: number; z: number } | null = null;
    for (const p of prims) {
      if (!marsParts.includes(p.part)) continue;
      let top = -1e9, cx = 0, cz = 0;
      if (p.kind === "ellipsoid") { top = num(p, "cy") + num(p, "ry"); cx = -num(p, "cx"); cz = num(p, "cz"); }
      else { top = Math.max(num(p, "y0"), num(p, "y1")); cx = top === num(p, "y1") ? -num(p, "x1") : -num(p, "x0"); cz = top === num(p, "y1") ? num(p, "z1") : num(p, "z0"); }
      if (!best || top > best.y) best = { x: Math.round(cx * K), y: Math.round(top * K), z: Math.round(cz * K) };
    }
    if (!best) throw new Error(`tidak ada primitif untuk ${marsParts.join(",")}`);
    return best;
  };
  const pelvisPrim = prims.find((p) => p.part === "pelvis")!;
  const hipY = Math.round(num(pelvisPrim, "cy") * K);
  parts.pelvis.pivot = [0, hipY, 0];
  parts.torso.pivot = [0, hipY, 0];
  parts.head.pivot = [0, parts.head.offset[1], 0];
  const shL = topOf(["leftUpperArm"]), shR = topOf(["rightUpperArm"]);
  parts.armL.pivot = [shL.x, shL.y, shL.z];
  parts.armR.pivot = [shR.x, shR.y, shR.z];
  const hipL = topOf(["leftThigh"]), hipR = topOf(["rightThigh"]);
  parts.legL.pivot = [hipL.x, hipL.y, hipL.z];
  parts.legR.pivot = [hipR.x, hipR.y, hipR.z];
  for (const name of PART_ORDER) console.log(`  pivot ${name}: [${parts[name].pivot.join(",")}]`);

  // Animasi: HANYA idle (napas). walk/attack/death BELUM ada di trial ini.
  const out = {
    id: "hulk_trial",
    name: "hulk_trial",
    rig: "fk",
    palette,
    parts,
    animations: {
      idle: {
        duration: 1.6,
        loop: true,
        tracks: {
          torso: [[0, [1, 0, 0], [0, 0, 0]], [0.5, [4, 0, 0], [0, 0.4, 0]], [1, [1, 0, 0], [0, 0, 0]]],
          head: [[0, [-1, 0, 0]], [0.5, [-4, 3, 0]], [1, [-1, 0, 0]]],
          armL: [[0, [0, 0, 2]], [0.5, [0, 0, -2]], [1, [0, 0, 2]]],
          armR: [[0, [0, 0, -2]], [0.5, [0, 0, 2]], [1, [0, 0, -2]]],
        },
      },
    },
  };

  writeFileSync(outPath, JSON.stringify(out, null, 2) + "\n", "utf8");
  console.log(`output: ${outPath}`);
  console.log(`total voxel terisi: ${totalFilled}; tinggi dunia: ${height} voxel (maxY+1); warna palet: ${Object.keys(palette).length}`);
  console.log(`CATATAN: spine+torso digabung ke torso; neck digabung ke head; tanpa weaponR (Hulk tangan kosong); animasi hanya idle.`);
}

main();
