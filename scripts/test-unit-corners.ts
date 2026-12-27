// test-unit-corners.ts — Headless (tanpa UI) test anti-macet di sudut bangunan/dinding.
// Jalankan dari ~/git/game/battle2:
//   npx tsx scripts/test-unit-corners.ts
//   npm run test:corners
//
// Tiap jenis pasukan digerakkan melewati sudut bangunan (house) dan sudut dinding
// (wall_h + wall_v) pada beberapa lintasan. Dicatat setelah warm-up:
//  - stuckSec : durasi terjebak (diam) saat squad center masih bergerak
//  - flips    : jumlah balik arah gerak (indikasi bergetar/bolak-balik di sudut)
// Gagal bila stuckSec > 1.1s atau flips > 10 pada salah satu prajurit.
//
// Opsi: --secs 8   --warmup 4   --only a,b,c   --verbose

import {
  createBalanceLabMap,
  createInitialSiegeSimulation,
  spawnBalanceLabSquad,
  stepSiegeSimulation,
  unitSpacingFromVoxelBbox,
} from '../src/engine/siegeEngine';
import { characterFootprintVoxels } from '../src/engine/voxel';
import { soundFX } from '../src/lib/audio';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { UnitTypeId, StructureType, FacingAngle } from '../src/types/game';

for (const key of Object.getOwnPropertyNames(Object.getPrototypeOf(soundFX))) {
  (soundFX as unknown as Record<string, unknown>)[key] = () => undefined;
}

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

function argNum(name: string, def: number): number {
  const i = process.argv.indexOf(`--${name}`);
  if (i < 0 || !process.argv[i + 1]) return def;
  const v = Number(process.argv[i + 1]);
  return Number.isFinite(v) && v > 0 ? v : def;
}
const ONLY = (() => {
  const i = process.argv.indexOf('--only');
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1].split(',').map((s) => s.trim()).filter(Boolean) : [];
})();
const VERBOSE = process.argv.includes('--verbose');
const DT = 1 / 60;
const MEASURE_SECS = argNum('secs', 8);
const WARMUP_SECS = argNum('warmup', 4);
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
const TYPES = ONLY.length ? ALL_TYPES.filter((t) => ONLY.includes(t)) : ALL_TYPES;

interface Scenario {
  name: string;
  structures: { type: StructureType; x: number; y: number; angle?: number }[];
  sx: number;
  sy: number;
  tx: number;
  ty: number;
}
const SCENARIOS: Scenario[] = [
  {
    name: 'wall-corner',
    structures: [
      { type: 'wall_h', x: 200, y: 190 },
      { type: 'wall_v', x: 190, y: 200, angle: 1 },
    ],
    sx: 140,
    sy: 200,
    tx: 255,
    ty: 200,
  },
  {
    name: 'wall-diagonal',
    structures: [
      { type: 'wall_h', x: 200, y: 190 },
      { type: 'wall_v', x: 190, y: 200, angle: 1 },
    ],
    sx: 140,
    sy: 225,
    tx: 255,
    ty: 175,
  },
  {
    name: 'house-corner',
    structures: [{ type: 'house', x: 200, y: 200 }],
    sx: 140,
    sy: 200,
    tx: 255,
    ty: 200,
  },
  {
    name: 'house-diagonal',
    structures: [{ type: 'house', x: 200, y: 200 }],
    sx: 140,
    sy: 225,
    tx: 255,
    ty: 175,
  },
];

interface TypeResult {
  type: UnitTypeId;
  soldiers: number;
  maxStuck: number;
  maxFlips: number;
  worstWhere: string;
  worstDetail: string;
}

function runScenario(type: UnitTypeId, sc: Scenario): TypeResult {
  const map = createBalanceLabMap();
  map.placedStructures = sc.structures.map((st, i) => ({
    id: `st${i}`,
    type: st.type,
    x: st.x,
    y: st.y,
    angle: (st.angle ?? 0) as FacingAngle,
    hp: 2000,
    maxHp: 2000,
    ownerSide: 'attacker',
    breached: false,
  }));
  const sim = createInitialSiegeSimulation(map, 'attacker', '#f00', '#00f', undefined, 'clear', 'noon', 'normal', 'three_kingdoms');
  sim.sandboxMode = true;
  sim.sandboxStarted = false;
  sim.sandboxStopped = false;
  sim.sandboxWinner = null;
  sim.squads = [];
  sim.soldiers = [];
  sim.ambientCitizens = [];
  sim.projectiles = [];
  sim.particles = [];
  sim.logs = [];
  sim.balanceStats = {};
  sim.productionQueue = [];
  sim.autoRepairPlayer = false;
  sim.autoAttackRecruits = false;
  sim.nextSoldierId = 1;
  sim.nextSquadSeq = 1;
  sim.tick = 0;
  sim.timeAccumulator = 0;
  sim.unitSpacing = { ...THEME_UNIT_SPACING };
  for (const f of sim.factions) {
    f.economy.gold = 0;
    f.economy.grain = 0;
  }

  const spawned = spawnBalanceLabSquad(sim, 'attacker', type);
  const sq = sim.squads.find((q) => q.id === spawned.squadId)!;
  const ss = sim.soldiers.filter((s) => s.squadId === sq.id);
  sq.centerX = sc.sx;
  sq.centerY = sc.sy;
  sq.targetX = sc.tx;
  sq.targetY = sc.ty;
  sq.waypoints = undefined;
  sq.pathTargetX = undefined;
  sq.pathTargetY = undefined;
  sq.role = 'attack';
  sq.aiMode = 'advance';
  sq.stance = 'attack';
  sq.manualHold = false;
  sq.orderMoveTimer = 999;
  sq.spdMult = 1;
  for (const s of ss) {
    s.wx = sc.sx + s.offsetX;
    s.wy = sc.sy + s.offsetY;
    s.vx = 0;
    s.vy = 0;
    s.angle = 0;
    s.heading = 0;
    s.personalWps = undefined;
    s.stuckFrames = 0;
  }

  const stepSquad = () => {
    stepSiegeSimulation(sim, DT);
    sq.targetX = sc.tx;
    sq.targetY = sc.ty;
    sq.orderMoveTimer = 999;
  };
  for (let i = 0; i < Math.round(WARMUP_SECS * 60); i++) stepSquad();

  const track = new Map(
    ss.map((s) => [s.id, { x: s.wx, y: s.wy, stuck: 0, maxStuck: 0, flips: 0, lx: 0, ly: 0, prevCx: sq.centerX, prevCy: sq.centerY }]),
  );
  for (let i = 0; i < Math.round(MEASURE_SECS * 60); i++) {
    stepSquad();
    const centerMoved = Math.hypot(sq.centerX - track.get(ss[0].id)!.prevCx, sq.centerY - track.get(ss[0].id)!.prevCy) > 0.01;
    for (const s of ss) {
      const p = track.get(s.id)!;
      p.prevCx = sq.centerX;
      p.prevCy = sq.centerY;
      const dx = s.wx - p.x;
      const dy = s.wy - p.y;
      const m = Math.hypot(dx, dy);
      if (centerMoved && m < 0.005) {
        p.stuck += DT;
        p.maxStuck = Math.max(p.maxStuck, p.stuck);
      } else if (m >= 0.005) {
        p.stuck = 0;
      }
      if (m > 0.02) {
        const nx = dx / m;
        const ny = dy / m;
        if ((p.lx || p.ly) && nx * p.lx + ny * p.ly < -0.2) p.flips++;
        p.lx = nx;
        p.ly = ny;
      }
      p.x = s.wx;
      p.y = s.wy;
    }
  }

  let maxStuck = 0;
  let maxFlips = 0;
  let worstId = ss[0].id;
  let worstDetail = '';
  for (const s of ss) {
    const p = track.get(s.id)!;
    const bad = p.maxStuck * 10 + p.flips;
    const prevBad = maxStuck * 10 + maxFlips;
    if (bad > prevBad) {
      worstId = s.id;
      worstDetail = `#${s.id} stuck=${p.maxStuck.toFixed(2)}s flips=${p.flips} pos=(${s.wx.toFixed(1)},${s.wy.toFixed(1)})`;
    }
    maxStuck = Math.max(maxStuck, p.maxStuck);
    maxFlips = Math.max(maxFlips, p.flips);
  }
  return {
    type,
    soldiers: ss.length,
    maxStuck,
    maxFlips,
    worstWhere: `${sc.name} ${worstId}`,
    worstDetail,
  };
}

const rows: TypeResult[] = [];
let failed = false;
console.log(`test-unit-corners — ${TYPES.length} tipe unit, ${SCENARIOS.length} skenario sudut, warm-up ${WARMUP_SECS}s, ukur ${MEASURE_SECS}s`);
console.log('');
console.log('tipe              n    stuckMax  flipsMax  lokasi terburuk          status');
for (const type of TYPES) {
  let worst: TypeResult | null = null;
  for (const sc of SCENARIOS) {
    const r = runScenario(type, sc);
    if (!worst || r.maxStuck * 10 + r.maxFlips > worst.maxStuck * 10 + worst.maxFlips) worst = r;
  }
  if (!worst) continue;
  const ok = worst.maxStuck <= 1.1 && worst.maxFlips <= 10;
  if (!ok) failed = true;
  const n = String(worst.soldiers).padStart(3);
  console.log(
    `${type.padEnd(17)} ${n}  ${worst.maxStuck.toFixed(2).padStart(7)}s  ${String(worst.maxFlips).padStart(8)}  ${worst.worstWhere.padEnd(23)}  ${ok ? 'PASS' : 'FAIL'}`,
  );
  if (VERBOSE || !ok) console.log(`  worst: ${worst.worstDetail}`);
  rows.push(worst);
}
console.log('');
console.log(
  failed
    ? 'FAIL — ada pasukan yang macet/bergetar di sudut bangunan.'
    : 'OK — semua tipe pasukan lewat sudut bangunan/dinding tanpa macet atau bergetar.',
);
process.exit(failed ? 1 : 0);
