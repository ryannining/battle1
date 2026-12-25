// balance-arena.ts — Arena balance headless (tanpa browser) untuk battle2.
// Jalankan dari ~/git/game/battle2:
//   npx tsx scripts/balance-arena.ts
// Opsi: --seeds 10  --timeout 240  --dt 0.0166667  --out data/balance/arena-results.json
//       --only "archer,crossbowman"  (subset unit untuk run cepat)
//
// Prinsip (Plan 20 Des 2026):
//  1. Memakai engine battle2 yang SEBENARNYA via API Balance Lab
//     (createBalanceLabSimulation / spawnBalanceLabSquad / orderBalanceLabAttack /
//      stepSiegeSimulation / getBalanceLabReport) — dibuktikan jalan di Node oleh
//      scripts/record-replay-harness.ts. Bukan model matematika buatan.
//  2. Matriks duel 1v1: 1 regu unit A vs 1 regu unit B (jumlah & biaya per regu
//     PERSIS katalog recruit skirmish — apa yang benar-benar dibayar pemain).
//  3. Camp battle: 4 komposisi arketipe saling diadu (ukur balance camp, bukan
//     hanya duel).
//  4. Rotasi orientasi per seed (seed genap A kiri, ganjil A kanan) supaya bias
//     sisi kiri/kanan terhapus tanpa menambah jumlah battle.
//  5. Deterministik: Math.random diganti PRNG mulberry32 ber-seed. Urutan eksekusi
//     engine di Node stabil (tidak ada Date.now/performance.now di siegeEngine),
//     jadi run ulang dengan seed sama menghasilkan battle yang sama → bisa di-diff.
//
// Output: data/balance/arena-results.json (dikonsumsi scripts/balance-report.ts).

import { spawn, spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BALANCE_LAB_MAX_SQUADS_PER_SIDE,
  MAX_SOLDIERS_PER_SIDE,
  createBalanceLabSimulation,
  endBalanceLabBattle,
  getBalanceLabCatalog,
  getBalanceLabReport,
  orderBalanceLabAttack,
  spawnBalanceLabSquad,
  stepSiegeSimulation,
  type SiegeSimulation,
} from '../src/engine/siegeEngine';
import type { FactionSide, UnitTypeId } from '../src/types/game';

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
function argNum(name: string, def: number): number {
  const i = process.argv.indexOf(`--${name}`);
  if (i < 0 || !process.argv[i + 1]) return def;
  const v = Number(process.argv[i + 1]);
  return Number.isFinite(v) && v > 0 ? v : def;
}
function argStr(name: string, def: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

const SEEDS = Math.floor(argNum('seeds', 10));
const TIMEOUT_SEC = argNum('timeout', 240); // batas waktu per battle (detik game)
const DT = argNum('dt', 1 / 60); // langkah simulasi (UI jalan 60 fps)
const OUT = argStr('out', 'data/balance/arena-results.json');
const PARALLEL = Math.floor(argNum('parallel', 0)); // >1: parent spawn N proses anak
const SHARD = argStr('shard', ''); // "i/N": jalankan hanya job ke-%N==i (mode anak)
const ONLY = argStr('only', '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

// ---------------------------------------------------------------------------
// PRNG deterministik (mulberry32) — menggantikan Math.random untuk satu run.
// Setiap battle di-seed ulang, jadi hasil battle independen satu sama lain.
// ---------------------------------------------------------------------------
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const realRandom = Math.random.bind(Math);
function useSeed(seed: number): void {
  Math.random = mulberry32(seed);
}

// Stub SEMUA method soundFX: path audio memakai performance.now() (waktu nyata)
// untuk throttle + menggerus stream Math.random secara variabel → merusak
// determinisme headless. Di browser tidak berubah apa pun (script ini tidak
// pernah jalan di browser).
import { soundFX } from '../src/lib/audio';
for (const key of Object.getOwnPropertyNames(Object.getPrototypeOf(soundFX))) {
  const val = (soundFX as unknown as Record<string, unknown>)[key];
  if (typeof val === 'function') {
    (soundFX as unknown as Record<string, unknown>)[key] = () => undefined;
  }
}

// ---------------------------------------------------------------------------
// Mode PARALLEL (parent): spawn N proses anak --shard i/N, lalu gabung hasil.
// Setiap anak adalah proses node terpisah → Math.random override aman.
// ---------------------------------------------------------------------------
function shardPath(i: number, outPath: string): string {
  const dir = path.dirname(outPath);
  const base = path.basename(outPath).replace(/\.json$/i, '');
  return path.join(dir, `${base}.shard-${i}.json`);
}

// Mode ANAK (--shard i/N): filter job.
let SHARD_I = -1;
let SHARD_N = 1;
if (SHARD) {
  const m = SHARD.match(/^(\d+)\/(\d+)$/);
  if (!m) {
    console.error(`--shard harus "i/N", dapat: ${SHARD}`);
    process.exit(1);
  }
  SHARD_I = Number(m[1]);
  SHARD_N = Number(m[2]);
}

// ---------------------------------------------------------------------------
// Katalog: 12 unit, jumlah per regu & biaya PERSIS katalog recruit skirmish
// (yang dipakai Balance Lab dan game sungguhan).
// ---------------------------------------------------------------------------
const CATALOG = getBalanceLabCatalog('three_kingdoms', 'id');
interface UnitInfo {
  unitType: UnitTypeId;
  label: string;
  count: number; // tentara per 1 regu
  goldCost: number;
  grainCost: number;
}
const UNITS: UnitInfo[] = CATALOG.map((o) => ({
  unitType: o.unitType,
  label: o.shortLabel,
  count: o.count,
  goldCost: o.goldCost,
  grainCost: o.grainCost,
})).sort((a, b) => a.unitType.localeCompare(b.unitType));
const UNIT_IDS = UNITS.map((u) => u.unitType);
const SELECTED = ONLY.length > 0 ? UNIT_IDS.filter((id) => ONLY.includes(id)) : UNIT_IDS;
if (SELECTED.length < 2 && ONLY.length > 0) {
  console.error(`--only harus menyebut >= 2 unitType yang valid. Dapat: ${ONLY.join(',')}`);
  process.exit(1);
}

/** Biaya satu regu (konvensi themeBalance.ts: grain dihitung setengah). */
function squadCost(u: UnitInfo): number {
  return u.goldCost + 0.5 * u.grainCost;
}

// ---------------------------------------------------------------------------
// Komposisi camp (arketipe standar) — pasangan (unit, jumlahRegu).
// Batas: <= BALANCE_LAB_MAX_SQUADS_PER_SIDE regu & <= MAX_SOLDIERS_PER_SIDE.
// ---------------------------------------------------------------------------
interface CompDef {
  id: string;
  squads: Array<{ unitType: UnitTypeId; n: number }>;
}
const COMPS: CompDef[] = [
  {
    id: 'line_battle',
    squads: [
      { unitType: 'shieldman', n: 2 },
      { unitType: 'spearman', n: 1 },
      { unitType: 'archer', n: 1 },
      { unitType: 'field_medic', n: 1 },
    ],
  },
  {
    id: 'ranged_heavy',
    squads: [
      { unitType: 'archer', n: 3 },
      { unitType: 'crossbowman', n: 1 },
      { unitType: 'fire_archer', n: 1 },
    ],
  },
  {
    id: 'cavalry_rush',
    squads: [
      { unitType: 'heavy_cavalry', n: 2 },
      { unitType: 'horse_archer', n: 2 },
    ],
  },
  {
    id: 'siege_train',
    squads: [
      { unitType: 'heavy_artillery', n: 1 },
      { unitType: 'direct_artillery', n: 1 },
      { unitType: 'spearman', n: 1 },
      { unitType: 'shieldman', n: 1 },
    ],
  },
];
const SELECTED_COMPS =
  ONLY.length > 0
    ? COMPS.filter((c) => c.squads.every((s) => ONLY.includes(s.unitType)))
    : COMPS;

const meta = {
  generatedAt: '', // diisi saat simpan
  seeds: SEEDS,
  dt: DT,
  timeoutSec: TIMEOUT_SEC,
  units: UNITS,
  squadCostConvention: 'gold + 0.5*grain per regu (konvensi themeBalance.ts)',
  comps: COMPS,
};

// ---------------------------------------------------------------------------
// Mode PARALLEL (parent): spawn N proses anak --shard i/N, lalu gabung hasil.
// Dijalankan di sini supaya UNITS/COMPS/meta sudah terdefinisi.
// ---------------------------------------------------------------------------
if (PARALLEL >= 2) {
  const selfPath = fileURLToPath(import.meta.url);
  const passThrough: string[] = [];
  for (const [name, val] of [
    ['seeds', String(SEEDS)],
    ['timeout', String(TIMEOUT_SEC)],
    ['dt', String(DT)],
    ['out', OUT],
    ['only', argStr('only', '')],
  ] as const) {
    if (val !== '') passThrough.push(`--${name}`, val);
  }
  const tPar = Date.now();
  // Semua shard diluncurkan SERENTAK (spawnSync = blocking → tadi malah
  // berurutan). Tiap anak menulis file shard-nya sendiri; suda ada = resume.
  const procs = [];
  for (let i = 0; i < PARALLEL; i++) {
    const args = ['--import', 'tsx', selfPath, '--shard', `${i}/${PARALLEL}`, ...passThrough];
    procs.push(
      new Promise<number>((resolve) => {
        const child = spawn(process.execPath, args, { stdio: 'inherit' });
        child.on('exit', (code) => resolve(code ?? 1));
      }),
    );
  }
  let failed = 0;
  for (const [i, code] of (await Promise.all(procs)).entries()) {
    if (code !== 0) {
      console.error(`shard ${i}/${PARALLEL} gagal (exit ${code})`);
      failed++;
    }
  }
  if (failed > 0) process.exit(1);
  // Gabungkan hasil shard (urutan job tidak penting untuk agregasi).
  const all: BattleResult[] = [];
  for (let i = 0; i < PARALLEL; i++) {
    const p = shardPath(i, path.resolve(process.cwd(), OUT));
    const shard = JSON.parse(fs.readFileSync(p, 'utf8')) as { results: BattleResult[] };
    all.push(...shard.results);
    fs.rmSync(p);
  }
  const outPath = path.isAbsolute(OUT) ? OUT : path.resolve(process.cwd(), OUT);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  meta.generatedAt = new Date().toISOString();
  fs.writeFileSync(outPath, JSON.stringify({ meta, results: all }, null, 1));
  const wins = all.filter((r) => r.winner !== 'draw').length;
  const timeouts = all.filter((r) => r.timeoutHit).length;
  const stuckN = all.filter((r) => r.stuck).length;
  const durs = all.map((r) => r.durationSec);
  const avgDur = durs.reduce((a, b) => a + b, 0) / Math.max(1, durs.length);
  console.log(
    `PARALLEL ${PARALLEL} selesai dalam ${((Date.now() - tPar) / 1000).toFixed(0)}s → ${outPath}\n` +
      `  battle: ${all.length}, menang putus: ${wins}, seri: ${all.length - wins}, timeout: ${timeouts}, stuck: ${stuckN}, durasi rata-rata: ${avgDur.toFixed(1)}s`,
  );
  process.exit(0);
}

// ---------------------------------------------------------------------------
// Menjalankan SATU battle. winner dihitung dari PERSPEKTIF sisi A ('A'|'B'|'draw').
// ---------------------------------------------------------------------------
interface UnitResult {
  unitType: UnitTypeId;
  squads: number;
  spawned: number;
  alive: number;
  losses: number;
  kills: number;
  damageDealt: number;
  healingDone: number;
}
interface BattleResult {
  kind: 'duel' | 'camp';
  labelA: string;
  labelB: string;
  seed: number;
  /** true bila sisi A dijalankan di sisi kanan (rotasi anti-bias). */
  swapped: boolean;
  /** 'A' | 'B' | 'draw' — dari perspektif komposisi A. */
  winner: 'A' | 'B' | 'draw';
  timeoutHit: boolean;
  /** true bila battle dihentikan karena KEDUA kubu diam (stuck) — Ryan 21 Des 2026. */
  stuck: boolean;
  /** detik game saat stuck terdeteksi. */
  stuckAtSec: number | null;
  durationSec: number;
  firstBloodSec: number | null;
  costA: number;
  costB: number;
  survivorsA: number;
  survivorsB: number;
  unitsA: UnitResult[];
  unitsB: UnitResult[];
}

function spawnComp(sim: SiegeSimulation, side: FactionSide, comp: CompDef): number {
  let cost = 0;
  for (const s of comp.squads) {
    const info = UNITS.find((u) => u.unitType === s.unitType);
    if (!info) throw new Error(`unitType tidak ada di katalog: ${s.unitType}`);
    for (let i = 0; i < s.n; i++) {
      const r = spawnBalanceLabSquad(sim, side, s.unitType);
      if (!r.ok) throw new Error(`gagal spawn ${s.unitType} (${side}): ${r.reason}`);
      cost += squadCost(info);
    }
  }
  return cost;
}

function runBattle(
  kind: 'duel' | 'camp',
  labelA: string,
  labelB: string,
  compA: CompDef,
  compB: CompDef,
  seed: number,
  swapped: boolean,
): BattleResult {
  useSeed(seed);
  const sim = createBalanceLabSimulation();
  const sideA: FactionSide = swapped ? 'defender' : 'attacker';
  const sideB: FactionSide = swapped ? 'attacker' : 'defender';
  const costA = spawnComp(sim, sideA, compA);
  const costB = spawnComp(sim, sideB, compB);

  const ordered = orderBalanceLabAttack(sim);
  if (ordered <= 0) throw new Error(`orderBalanceLabAttack gagal untuk ${labelA} vs ${labelB}`);

  // --- Deteksi STUCK (kedua kubu diam): tiap 8 dtk game, cek perpindahan
  // pusat massa kedua sisi + jumlah korban di window. Dua window berturut
  // tanpa gerak (< 4 unit total) & tanpa korban → hentikan battle (Ryan:
  // "kalo ketemu pasukan stuck tidak bergerak kedua kubu diam stop aja").
  const CHECK_EVERY = Math.max(1, Math.round(8 / DT));
  const STUCK_WINDOWS = 2;
  const sideSnapshot = (side: FactionSide): { x: number; y: number; alive: number } => {
    let x = 0;
    let y = 0;
    let n = 0;
    for (const s of sim.soldiers) {
      if (!s.alive || s.side !== side) continue;
      x += s.wx;
      y += s.wy;
      n++;
    }
    return n > 0 ? { x: x / n, y: y / n, alive: n } : { x: NaN, y: NaN, alive: 0 };
  };
  const disp = (p: { x: number; y: number; alive: number }, q: { x: number; y: number; alive: number }): number =>
    Number.isNaN(p.x) || Number.isNaN(q.x) ? 0 : Math.hypot(q.x - p.x, q.y - p.y);

  const startedAt = sim.sandboxStartedAt ?? 0;
  let prevA = sideSnapshot(sideA);
  let prevB = sideSnapshot(sideB);
  let stuckStreak = 0;
  let stuck = false;
  let stuckAtSec: number | null = null;

  const maxSteps = Math.ceil(TIMEOUT_SEC / DT);
  let timeoutHit = true;
  for (let i = 0; i < maxSteps; i++) {
    stepSiegeSimulation(sim, DT);
    if (sim.sandboxStopped) {
      timeoutHit = false;
      break;
    }
    if ((i + 1) % CHECK_EVERY === 0) {
      const a = sideSnapshot(sideA);
      const b = sideSnapshot(sideB);
      const deaths = prevA.alive + prevB.alive - (a.alive + b.alive);
      const moved = disp(prevA, a) + disp(prevB, b);
      if (a.alive > 0 && b.alive > 0 && deaths <= 0 && moved < 4) {
        stuckStreak++;
        if (stuckStreak >= STUCK_WINDOWS) {
          stuck = true;
          stuckAtSec = Math.max(0, sim.timeAccumulator - startedAt);
          endBalanceLabBattle(sim); // pemenang dari sisa tentara (stuck 0-0 → seri)
          timeoutHit = false;
          break;
        }
      } else {
        stuckStreak = 0;
      }
      prevA = a;
      prevB = b;
    }
  }
  if (timeoutHit) {
    // Hentikan manual: pemenang ditentukan jumlah tentara tersisa (bukan null).
    endBalanceLabBattle(sim);
  }

  const rep = getBalanceLabReport(sim);
  const pick = (side: FactionSide): UnitResult[] =>
    rep.units
      .filter((u) => u.side === side)
      .map((u) => ({
        unitType: u.unitType,
        squads: u.squads,
        spawned: u.spawned,
        alive: u.alive,
        losses: u.losses,
        kills: u.kills,
        damageDealt: Math.round(u.damageDealt),
        healingDone: Math.round(u.healingDone),
      }));
  const survivors = (side: FactionSide): number =>
    rep.units.filter((u) => u.side === side).reduce((a, u) => a + u.alive, 0);

  const winnerFromA: 'A' | 'B' | 'draw' =
    rep.winner === 'draw' || rep.winner == null
      ? 'draw'
      : (rep.winner === sideA ? 'A' : 'B');

  const result: BattleResult = {
    kind,
    labelA,
    labelB,
    seed,
    swapped,
    winner: winnerFromA,
    timeoutHit,
    stuck,
    stuckAtSec: stuckAtSec != null ? Number(stuckAtSec.toFixed(1)) : null,
    durationSec: Number(rep.durationSec.toFixed(1)),
    firstBloodSec: rep.firstBloodSec != null ? Number(rep.firstBloodSec.toFixed(1)) : null,
    costA: Math.round(costA),
    costB: Math.round(costB),
    survivorsA: survivors(sideA),
    survivorsB: survivors(sideB),
    unitsA: pick(sideA),
    unitsB: pick(sideB),
  };
  // Lepas referensi besar supaya GC bekerja antar battle.
  sim.soldiers = [];
  sim.squads = [];
  sim.projectiles = [];
  sim.particles = [];
  sim.balanceStats = {};
  return result;
}

function duelComp(unitType: UnitTypeId): CompDef {
  return { id: unitType, squads: [{ unitType, n: 1 }] };
}

// ---------------------------------------------------------------------------
// Bangun daftar battle: duel matriks + camp, rotasi orientasi per seed.
// ---------------------------------------------------------------------------
interface Job {
  kind: 'duel' | 'camp';
  labelA: string;
  labelB: string;
  compA: CompDef;
  compB: CompDef;
  seed: number;
  swapped: boolean;
}
const jobs: Job[] = [];
const duelA = SELECTED;
for (const a of duelA) {
  for (const b of duelA) {
    const isMirror = a === b;
    if (!isMirror && duelA.indexOf(b) < duelA.indexOf(a)) continue; // satu arah saja; swap menangani orientasi
    for (let s = 0; s < SEEDS; s++) {
      const swapped = s % 2 === 1 && !isMirror;
      jobs.push({
        kind: 'duel',
        labelA: a,
        labelB: b,
        compA: duelComp(a),
        compB: duelComp(b),
        seed: 1000 + s,
        swapped,
      });
    }
  }
}
const campPairs = SELECTED_COMPS.length;
for (const ca of SELECTED_COMPS) {
  for (const cb of SELECTED_COMPS) {
    const isMirror = ca.id === cb.id;
    if (!isMirror && SELECTED_COMPS.indexOf(cb) < SELECTED_COMPS.indexOf(ca)) continue;
    for (let s = 0; s < SEEDS; s++) {
      const swapped = s % 2 === 1 && !isMirror;
      jobs.push({
        kind: 'camp',
        labelA: ca.id,
        labelB: cb.id,
        compA: ca,
        compB: cb,
        seed: 7000 + s,
        swapped,
      });
    }
  }
}

// Mode ANAK: ambil hanya job ke-%N==i (deterministik, distribusi merata).
const effectiveJobs = SHARD_I >= 0 ? jobs.filter((_, idx) => idx % SHARD_N === SHARD_I) : jobs;

// RESUME: file shard yang sudah lengkap tidak dihitung ulang (idempotent,
// deterministik) — parent bisa direstart tanpa membuang kerja.
if (SHARD_I >= 0) {
  const existing = shardPath(SHARD_I, path.resolve(process.cwd(), OUT));
  if (fs.existsSync(existing)) {
    const n = (JSON.parse(fs.readFileSync(existing, 'utf8')) as { results: unknown[] }).results.length;
    console.log(`shard ${SHARD_I}/${SHARD_N}: ${n} hasil sudah ada di ${existing} — dilewati.`);
    process.exit(0);
  }
}

// ---------------------------------------------------------------------------
// Eksekusi
// ---------------------------------------------------------------------------
console.log(
  `Balance Arena: ${effectiveJobs.length}/${jobs.length} battle ` +
    `(duel ${duelA.length}x${duelA.length}, camp ${campPairs} komp, seeds=${SEEDS}, dt=${DT.toFixed(4)}, timeout=${TIMEOUT_SEC}s` +
    (SHARD_I >= 0 ? `, shard ${SHARD_I}/${SHARD_N}` : '') +
    ')',
);

const t0 = Date.now();
const results: BattleResult[] = [];
let done = 0;
let lastLog = t0;
for (const j of effectiveJobs) {
  results.push(runBattle(j.kind, j.labelA, j.labelB, j.compA, j.compB, j.seed, j.swapped));
  done++;
  const now = Date.now();
  if (now - lastLog > 5000 || done === effectiveJobs.length) {
    const rate = done / ((now - t0) / 1000);
    const eta = (effectiveJobs.length - done) / Math.max(0.001, rate);
    console.log(
      `  ${done}/${effectiveJobs.length} battle (${rate.toFixed(2)}/dtk, ETA ${Math.round(eta)}s) — terakhir: ${j.labelA} vs ${j.labelB}`,
    );
    lastLog = now;
  }
}
Math.random = realRandom; // pulihkan Math.random bawaan

// ---------------------------------------------------------------------------
// Simpan
// ---------------------------------------------------------------------------
meta.generatedAt = new Date().toISOString();
const outPath = path.isAbsolute(OUT) ? OUT : path.resolve(process.cwd(), OUT);
const finalPath = SHARD_I >= 0 ? shardPath(SHARD_I, outPath) : outPath;
fs.mkdirSync(path.dirname(finalPath), { recursive: true });
fs.writeFileSync(finalPath, JSON.stringify({ meta, results }, null, 1));
const wins = results.filter((r) => r.winner !== 'draw').length;
const timeouts = results.filter((r) => r.timeoutHit).length;
const stuckN = results.filter((r) => r.stuck).length;
const draws = results.length - wins;
const durs = results.map((r) => r.durationSec);
const avgDur = durs.reduce((a, b) => a + b, 0) / Math.max(1, durs.length);
console.log(
  `Selesai dalam ${((Date.now() - t0) / 1000).toFixed(0)}s → ${finalPath}\n` +
    `  menang putus: ${wins}, seri: ${draws}, timeout: ${timeouts}, stuck: ${stuckN}, durasi rata-rata: ${avgDur.toFixed(1)}s`,
);
