// test-unit-move-speed.ts — Headless (tanpa UI) test kecepatan gerak semua jenis pasukan.
// Jalankan dari ~/git/game/battle2:
//   npx tsx scripts/test-unit-move-speed.ts
//   npm run test:move
//
// Yang diuji:
//  1. LANES  — semua tipe pasukan ditaruh di jalur sejajar, disuruh bergerak ke
//              arah yang sama (timur), lalu kecepatan tiap prajurit dibandingkan
//              dengan kecepatan seharusnya (stats.speed × 0.78 × 0.25 × modifier).
//  2. GROUP  — semua tipe ditaruh menumpuk dalam satu "rombongan" di titik yang
//              sama lalu disuruh bergerak ke arah yang sama; mendeteksi prajurit
//              yang macet (stuck) / bergetar (bolak-balik) dan mengecek apakah
//              setelah sempat merapikan diri mereka tetap jalan dengan kecepatan
//              yang benar.
//
// Engine yang dipakai adalah engine battle2 yang sebenarnya lewat API Balance Lab
// (createBalanceLabSimulation / spawnBalanceLabSquad / stepSiegeSimulation).
// Balance Lab dibatasi 10 squad/sisi, jadi 12 tipe dijalankan dalam 2 batch.
//
// Opsi:
//   --secs 8         durasi jendela ukur (detik game)
//   --warmup <s>     warm-up sebelum ukur (default: 4 lanes, 12 group)
//   --tol 0.1        toleransi rata-rata kecepatan (10% = 0.10)
//   --mode all       all | lanes | group
//   --only a,b,c     subset tipe unit
//   --seed 12345     seed PRNG (deterministik)
//   --verbose        tampilkan prajurit terburuk per tipe

import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  createBalanceLabSimulation,
  spawnBalanceLabSquad,
  stepSiegeSimulation,
  getWeatherModifiers,
  unitSpacingFromVoxelBbox,
  BALANCE_LAB_MAX_SQUADS_PER_SIDE,
  type SiegeSimulation,
} from '../src/engine/siegeEngine';
import { characterFootprintVoxels } from '../src/engine/voxel';
import { UNIT_DEFINITIONS } from '../src/data/campaigns';
import { soundFX } from '../src/lib/audio';
import type { UnitTypeId } from '../src/types/game';

// Spacing collision dari bbox voxel tema (seperti game asli: SiegeBattleView /
// BalanceLabView mengisi sim.unitSpacing dari characterFootprintVoxels).
function loadThemeUnitSpacing(): Partial<Record<UnitTypeId, number>> {
  let themeId = 'kerajaan_nobunaga';
  try {
    const metaPath = path.resolve(process.cwd(), 'data/voxel-themes/_meta.json');
    if (fs.existsSync(metaPath)) {
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as { activeThemeId?: string };
      if (meta.activeThemeId && fs.existsSync(path.resolve(process.cwd(), `data/voxel-themes/${meta.activeThemeId}.json`))) {
        themeId = meta.activeThemeId;
      }
    }
  } catch {
    // ignore
  }
  const p = path.resolve(process.cwd(), `data/voxel-themes/${themeId}.json`);
  if (!fs.existsSync(p)) return {};
  try {
    const data = JSON.parse(fs.readFileSync(p, 'utf8')) as {
      entries?: { gameSlot?: { kind?: string; id?: string }; character?: unknown }[];
    };
    const out: Partial<Record<UnitTypeId, number>> = {};
    for (const e of data.entries ?? []) {
      const gs = e.gameSlot;
      if (!gs || (gs.kind !== 'unit' && gs.kind !== 'siege') || !gs.id || !e.character) continue;
      out[gs.id as UnitTypeId] = unitSpacingFromVoxelBbox(characterFootprintVoxels(e.character as never));
    }
    return out;
  } catch {
    return {};
  }
}
const THEME_UNIT_SPACING = loadThemeUnitSpacing();

// Headless: stub semua method soundFX (WebAudio tidak ada di Node).
for (const key of Object.getOwnPropertyNames(Object.getPrototypeOf(soundFX))) {
  (soundFX as unknown as Record<string, unknown>)[key] = () => undefined;
}

// PRNG deterministik (mulberry32) — trait squad di-roll dengan Math.random.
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
const HAS_FLAG = (name: string) => process.argv.includes(`--${name}`);

const DT = 1 / 60;
const MEASURE_SECS = argNum('secs', 8);
const TOLERANCE = argNum('tol', 0.1);
const WARMUP_OVERRIDE = argNum('warmup', 0);
const MODE = argStr('mode', 'all');
const SEED = Math.floor(argNum('seed', 12345));
const ONLY = argStr('only', '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const VERBOSE = HAS_FLAG('verbose');
const SPEED_FACTOR = 0.78 * 0.25; // skala kecepatan prajurit/pace formasi di engine

const ALL_TYPES: UnitTypeId[] = [
  'spearman',
  'shieldman',
  'halberdier',
  'archer',
  'crossbowman',
  'fire_archer',
  'special_unit',
  'heavy_cavalry',
  'horse_archer',
  'heavy_artillery',
  'direct_artillery',
  'field_medic',
];
const TYPES = ONLY.length > 0 ? ALL_TYPES.filter((t) => ONLY.includes(t)) : ALL_TYPES;
const MAX_SQUADS = BALANCE_LAB_MAX_SQUADS_PER_SIDE;
const BATCHES: UnitTypeId[][] = [];
for (let i = 0; i < TYPES.length; i += MAX_SQUADS) BATCHES.push(TYPES.slice(i, i + MAX_SQUADS));

// ---------------------------------------------------------------------------
// Tipe hasil
// ---------------------------------------------------------------------------
interface SoldierResult {
  type: UnitTypeId;
  id: number;
  actualSpeed: number;
  expectedSpeed: number;
  ratio: number;
  netPathRatio: number;
  maxStuckSec: number;
  backwards: number;
}
interface TypeSummary {
  type: UnitTypeId;
  count: number;
  expectedSpeed: number;
  actualSpeed: number;
  avgRatio: number;
  minRatio: number;
  maxRatio: number;
  stuck: number;
  vibrate: number;
  pass: boolean;
  worst?: SoldierResult;
}

// ---------------------------------------------------------------------------
// Penempatan squad & prajurit
// ---------------------------------------------------------------------------
function placeFormation(
  sim: SiegeSimulation,
  sqId: string,
  cx: number,
  cy: number,
  angle8: number,
  heading: number,
): void {
  const sq = sim.squads.find((q) => q.id === sqId)!;
  sq.centerX = cx;
  sq.centerY = cy;
  sq.waypoints = undefined;
  sq.pathTargetX = undefined;
  sq.pathTargetY = undefined;
  sq.recentCornerWp = undefined;
  sq.role = 'attack';
  sq.aiMode = 'advance';
  sq.stance = 'attack';
  sq.manualHold = false;
  sq.orderMoveTimer = 999;
  sq.spdMult = 1; // normalkan trait supaya yang diuji murni kecepatan tipe unit
  sq.stuckCount = 0;
  sq.stuckRecoveries = 0;
  for (const s of sim.soldiers) {
    if (s.squadId !== sq.id) continue;
    s.wx = cx + s.offsetX;
    s.wy = cy + s.offsetY;
    s.vx = 0;
    s.vy = 0;
    s.angle = angle8 as never;
    s.heading = heading;
    s.personalWps = undefined;
    s.stuckFrames = 0;
    s.animState = 'rest';
  }
}

function keepMarching(sim: SiegeSimulation, targets: Map<string, { x: number; y: number }>): void {
  for (const sq of sim.squads) {
    const t = targets.get(sq.id);
    if (!t) continue;
    sq.targetX = t.x;
    sq.targetY = t.y;
    sq.orderMoveTimer = 999;
  }
}

// ---------------------------------------------------------------------------
// Jalankan satu skenario (lanes / group) untuk satu batch tipe unit
// ---------------------------------------------------------------------------
function runBatch(types: UnitTypeId[], mode: 'lanes' | 'group', warmupDefault: number): TypeSummary[] {
  const sim = createBalanceLabSimulation({ unitSpacing: THEME_UNIT_SPACING });
  const spawned: { type: UnitTypeId; sqId: string }[] = [];
  for (const t of types) {
    const r = spawnBalanceLabSquad(sim, 'attacker', t);
    if (!r.ok) throw new Error(`spawn gagal untuk ${t}: ${r.reason}`);
    spawned.push({ type: t, sqId: r.squadId! });
  }

  const targets = new Map<string, { x: number; y: number }>();
  const eastAngle8 = 0; // worldHeadingFromFacing8(0) = 0 rad (timur)
  const eastHeading = 0;

  if (mode === 'lanes') {
    // Jalur sejajar, formasi valid sejak awal, semua bergerak ke timur.
    const n = spawned.length;
    const y0 = 70;
    const y1 = 330;
    spawned.forEach((sp, i) => {
      const y = n === 1 ? 200 : y0 + ((y1 - y0) * i) / (n - 1);
      placeFormation(sim, sp.sqId, 90, y, eastAngle8, eastHeading);
      targets.set(sp.sqId, { x: 335, y });
    });
  } else {
    // Rombongan: semua squad berkumpul padat (spiral seperti berkumpul di bendera
    // titik kumpul) lalu bergerak ke timur menuju baris tujuan yang tidak tumpang
    // tindih (dipisah sesuai tinggi formasi).
    const sx = 120;
    const sy = 200;
    const heights = spawned.map((sp) => {
      const sq = sim.squads.find((q) => q.id === sp.sqId)!;
      let hh = 6;
      for (const s of sim.soldiers) {
        if (s.squadId === sq.id) hh = Math.max(hh, Math.abs(s.offsetY));
      }
      return hh;
    });
    const totalH = heights.reduce((a, h) => a + 2 * h + 12, 0);
    let cursor = Math.max(20, sy - totalH / 2);
    spawned.forEach((sp, i) => {
      const ang = i * 2.399963;
      const rad = i === 0 ? 0 : 18 * Math.sqrt(i);
      const cx = Math.max(95, Math.min(165, sx + Math.cos(ang) * rad));
      const cy = Math.max(120, Math.min(280, sy + Math.sin(ang) * rad * 1.4));
      placeFormation(sim, sp.sqId, cx, cy, eastAngle8, eastHeading);
      const laneY = Math.max(35, Math.min(365, cursor + heights[i]));
      targets.set(sp.sqId, { x: 335, y: laneY });
      cursor += 2 * heights[i] + 12;
    });
  }

  const warmup = WARMUP_OVERRIDE > 0 ? WARMUP_OVERRIDE : warmupDefault;

  // Warm-up: biarkan unit berbalik, settle ke slot, dan (mode group) merapikan diri.
  for (let i = 0; i < Math.round(warmup / DT); i++) {
    stepSiegeSimulation(sim, DT);
    keepMarching(sim, targets);
  }

  // -------------------------------------------------------------------------
  // Jendela ukur
  // -------------------------------------------------------------------------
  const soldiersBySquad = new Map<string, typeof sim.soldiers>();
  for (const sp of spawned) {
    soldiersBySquad.set(
      sp.sqId,
      sim.soldiers.filter((s) => s.squadId === sp.sqId && s.alive),
    );
  }
  const track = new Map<
    number,
    {
      sx: number;
      sy: number;
      px: number;
      py: number;
      path: number;
      net: number;
      fwd: number;
      expDist: number;
      zeroRun: number;
      maxZero: number;
      backwards: number;
      lastDirX: number;
      lastDirY: number;
    }
  >();
  for (const sp of spawned) {
    for (const s of soldiersBySquad.get(sp.sqId)!) {
      track.set(s.id, {
        sx: s.wx,
        sy: s.wy,
        px: s.wx,
        py: s.wy,
        path: 0,
        net: 0,
        fwd: 0,
        expDist: 0,
        zeroRun: 0,
        maxZero: 0,
        backwards: 0,
        lastDirX: 0,
        lastDirY: 0,
      });
    }
  }

  const steps = Math.round(MEASURE_SECS / DT);
  for (let i = 0; i < steps; i++) {
    stepSiegeSimulation(sim, DT);
    keepMarching(sim, targets);
    const mods = getWeatherModifiers(sim.weather, sim.timeOfDay);
    for (const sp of spawned) {
      const sq = sim.squads.find((q) => q.id === sp.sqId)!;
      const expSpd =
        UNIT_DEFINITIONS[sp.type].stats.speed *
        SPEED_FACTOR *
        mods.speedMult *
        (sq.spdMult ?? 1) *
        (sq.allyComradeBonus ?? 1);
      const centerSpeed = Math.hypot(sq.centerVx ?? 0, sq.centerVy ?? 0);
      const centerMoving = centerSpeed > expSpd * 0.2;
      const soldiers = soldiersBySquad.get(sp.sqId)!;
      for (const s of soldiers) {
        const t = track.get(s.id)!;
        const dx = s.wx - t.px;
        const dy = s.wy - t.py;
        const moved = Math.hypot(dx, dy);
        t.path += moved;
        t.expDist += expSpd * DT;
        if (moved < 0.005) {
          if (centerMoving) {
            t.zeroRun += DT;
            t.maxZero = Math.max(t.maxZero, t.zeroRun);
          }
        } else {
          t.zeroRun = 0;
        }
        // Gerak mundur / bolak-balik relatif terhadap arah gerak bersih per frame.
        if (moved > 0.02) {
          const dirX = dx / moved;
          const dirY = dy / moved;
          if (t.lastDirX !== 0 || t.lastDirY !== 0) {
            const dot = dirX * t.lastDirX + dirY * t.lastDirY;
            if (dot < -0.2) t.backwards++;
          }
          t.lastDirX = dirX;
          t.lastDirY = dirY;
        }
        t.px = s.wx;
        t.py = s.wy;
      }
    }
  }

  // Rangkum per prajurit
  const results: SoldierResult[] = [];
  const typeOfSquad = new Map(spawned.map((sp) => [sp.sqId, sp.type]));
  for (const sp of spawned) {
    for (const s of soldiersBySquad.get(sp.sqId)!) {
      const t = track.get(s.id)!;
      const net = Math.hypot(s.wx - t.sx, s.wy - t.sy);
      const expectedSpeed = t.expDist / MEASURE_SECS;
      const actualSpeed = net / MEASURE_SECS;
      results.push({
        type: typeOfSquad.get(s.squadId) ?? sp.type,
        id: s.id,
        actualSpeed,
        expectedSpeed,
        ratio: expectedSpeed > 0 ? actualSpeed / expectedSpeed : 0,
        netPathRatio: t.path > 0.01 ? net / t.path : 1,
        maxStuckSec: t.maxZero,
        backwards: t.backwards,
      });
    }
  }

  // Rangkum per tipe
  const summaries: TypeSummary[] = [];
  for (const sp of spawned) {
    const rs = results.filter((r) => r.type === sp.type);
    if (rs.length === 0) continue;
    const avgRatio = rs.reduce((a, r) => a + r.ratio, 0) / rs.length;
    const minRatio = Math.min(...rs.map((r) => r.ratio));
    const maxRatio = Math.max(...rs.map((r) => r.ratio));
    const expectedSpeed = rs.reduce((a, r) => a + r.expectedSpeed, 0) / rs.length;
    const actualSpeed = rs.reduce((a, r) => a + r.actualSpeed, 0) / rs.length;
    const stuck = rs.filter((r) => r.maxStuckSec > 1.5).length;
    // Getar/bolak-balik: sering mundur balik arah, atau banyak jalan tapi net
    // progress-nya kecil (muter/orbit di tempat).
    const vibrate = rs.filter((r) => r.backwards > 8 || (r.netPathRatio < 0.5 && r.maxStuckSec < 1.5 && r.actualSpeed < r.expectedSpeed * 0.8)).length;
    const worst = [...rs].sort((a, b) => a.ratio - b.ratio)[0];
    // LANES: formasi rapi → tiap prajurit harus tepat di kecepatan ekspektasi.
    // GROUP: rombongan padat → prajurit boleh detour singkat mengitari unit
    // lambat (rasio per-prajurit bisa turun/naik sementara), tapi rata-rata tipe
    // harus tepat dan tidak boleh ada yang macet atau bergetar.
    const isGroup = mode === 'group';
    const minFloor = isGroup ? 0.5 : 1 - TOLERANCE * 2;
    const maxCeil = isGroup ? 1.4 : 1 + TOLERANCE * 2;
    const pass =
      stuck === 0 &&
      vibrate === 0 &&
      Math.abs(avgRatio - 1) <= TOLERANCE &&
      minRatio >= minFloor &&
      maxRatio <= maxCeil;
    summaries.push({
      type: sp.type,
      count: rs.length,
      expectedSpeed,
      actualSpeed,
      avgRatio,
      minRatio,
      maxRatio,
      stuck,
      vibrate,
      pass,
      worst,
    });
  }
  return summaries;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
function main(): void {
  Math.random = mulberry32(SEED);
  const failures: string[] = [];

  const modes: { mode: 'lanes' | 'group'; label: string; warmup: number }[] = [];
  if (MODE === 'all' || MODE === 'lanes') {
    modes.push({ mode: 'lanes', label: 'LANES (formasi rapi, semua bergerak ke timur)', warmup: 4 });
  }
  if (MODE === 'all' || MODE === 'group') {
    modes.push({ mode: 'group', label: 'GROUP (menumpuk dalam satu rombongan, semua bergerak ke timur)', warmup: 16 });
  }

  console.log(`test-unit-move-speed — ${TYPES.length} tipe unit, ${BATCHES.length} batch, ` +
    `ukur ${MEASURE_SECS}s, toleransi ±${Math.round(TOLERANCE * 100)}%, seed ${SEED}`);
  console.log(`kecepatan seharusnya = stats.speed × ${SPEED_FACTOR.toFixed(4)} × modifier (cuaca/trait/comradery)`);

  for (const m of modes) {
    console.log(`\n=== ${m.label} ===`);
    const allSummaries: TypeSummary[] = [];
    for (const batch of BATCHES) {
      allSummaries.push(...runBatch(batch, m.mode, m.warmup));
    }
    console.log(
      'tipe              n   exp(u/s)  act(u/s)  ratio(avg) [min..max]   stuck  vib  status',
    );
    for (const s of allSummaries) {
      const status = s.pass ? 'PASS' : 'FAIL';
      if (!s.pass) {
        failures.push(`${m.mode}:${s.type} ratio=${s.avgRatio.toFixed(2)} ` +
          `[${s.minRatio.toFixed(2)}..${s.maxRatio.toFixed(2)}] stuck=${s.stuck} vib=${s.vibrate}`);
      }
      console.log(
        `${s.type.padEnd(17)} ${String(s.count).padStart(3)}  ${s.expectedSpeed.toFixed(2).padStart(8)}  ` +
        `${s.actualSpeed.toFixed(2).padStart(8)}  ${s.avgRatio.toFixed(2).padStart(5)} ` +
        `[${s.minRatio.toFixed(2)}..${s.maxRatio.toFixed(2)}]`.padEnd(16) +
        `  ${String(s.stuck).padStart(5)}  ${String(s.vibrate).padStart(3)}  ${status}`,
      );
      if (VERBOSE && s.worst) {
        const w = s.worst;
        console.log(
          `    terburuk #${w.id}: act=${w.actualSpeed.toFixed(2)} exp=${w.expectedSpeed.toFixed(2)} ` +
          `ratio=${w.ratio.toFixed(2)} net/path=${w.netPathRatio.toFixed(2)} ` +
          `stuck=${w.maxStuckSec.toFixed(1)}s backwards=${w.backwards}`,
        );
      }
    }
  }

  console.log('');
  if (failures.length === 0) {
    console.log('OK — semua tipe pasukan bergerak sesuai kecepatan seharusnya, tidak ada yang macet/bergetar.');
  } else {
    console.log(`GAGAL — ${failures.length} tipe unit menyimpang:`);
    for (const f of failures) console.log(`  - ${f}`);
    process.exitCode = 1;
  }
}

main();
