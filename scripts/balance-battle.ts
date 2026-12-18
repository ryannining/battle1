// Headless battle balance harness (no rendering): bun scripts/balance-battle.ts [seconds]
import { readFile } from 'node:fs/promises';
import { generateSkirmishMap } from '../src/engine/skirmishGenerator';
import {
  createInitialSiegeSimulation,
  recruitSkirmishSquad,
  stepSiegeSimulation,
  effectiveRangeFor,
  unitReloadSeconds,
  applyThemeUnitStats,
  unitSpacingFromVoxelBbox,
} from '../src/engine/siegeEngine';
import { characterFootprintVoxels } from '../src/engine/voxel';
import { UNIT_DEFINITIONS } from '../src/data/campaigns';
import type { UnitTypeId } from '../src/types/game';

const SECONDS = Number(process.argv[2] ?? 240);
const SEED = process.argv[3] ?? 'BALANCE-PREHISTORIC';

const map = generateSkirmishMap(SEED, 'river_valley', 'three_kingdoms', 'left');

// Mirror what the game passes from the active theme: voxel bbox × 1.2 converted to world units.
let spacing: Partial<Record<UnitTypeId, number>> = {};
let theme: any = null;
try {
  theme = JSON.parse(await readFile('data/voxel-themes/default.json', 'utf8'));
  spacing = Object.fromEntries(
    (theme.entries ?? [])
      .filter((e: any) => e.character && (e.gameSlot?.kind === 'unit' || e.gameSlot?.kind === 'siege'))
      .map((e: any) => [e.gameSlot.id, unitSpacingFromVoxelBbox(characterFootprintVoxels(e.character))]),
  );
} catch {
  console.warn('[balance] default.json tidak terbaca, pakai fallback stats.footprint');
}

// Apply theme stat overrides BEFORE creating the simulation so spawned squads inherit them.
applyThemeUnitStats(theme?.unitStats ?? null);
const sim = createInitialSiegeSimulation(
  map, 'attacker', '#b06a2b', '#6b7a3a',
  undefined, 'clear', 'noon', 'normal', 'three_kingdoms', spacing,
);

if (theme) {
  sim.unitProjectiles = { ...(theme.projectiles ?? {}), ...(theme.textConfig?.projectiles ?? {}) };
  sim.themeTextConfig = theme.textConfig;
}

const army: UnitTypeId[] = ['spearman', 'shieldman', 'archer', 'crossbowman', 'heavy_cavalry', 'field_medic', 'heavy_artillery', 'direct_artillery'];
for (const side of ['attacker', 'defender'] as const) {
  for (const unit of army) {
    // Recruit a few squads per side (economy limits are part of the balance check).
    for (let i = 0; i < 3; i++) recruitSkirmishSquad(sim, side, unit, 'attack');
  }
}

console.log('[balance] spacing', spacing);

const costOf = (u: UnitTypeId) => {
  const c = UNIT_DEFINITIONS[u].cost;
  return c.gold + c.grain + c.iron + c.timber + c.horses * 2;
};
const powerRows = Object.entries(UNIT_DEFINITIONS).map(([id, def]) => {
  const count = def.stats.soldiersPerSquad;
  const dps = def.stats.attack * count;
  const siegeDps = def.stats.siegeDamage * count;
  const cost = costOf(id as UnitTypeId);
  return {
    unit: id,
    cost,
    armyDps: Math.round(dps),
    reloadSec: Math.round(unitReloadSeconds(id as UnitTypeId) * 100) / 100,
    sustainedDps: Math.round((dps / unitReloadSeconds(id as UnitTypeId)) * 10) / 10,
    siegePower: Math.round(siegeDps),
    powerPerCost: Math.round(((dps / unitReloadSeconds(id as UnitTypeId) + (siegeDps * 2) / Math.max(1, unitReloadSeconds(id as UnitTypeId))) / Math.max(1, cost)) * 100) / 100,
    range: Math.round(effectiveRangeFor(sim, id as UnitTypeId)),
    rangePowerPerCost: Math.round((((dps / unitReloadSeconds(id as UnitTypeId) + (siegeDps * 2) / Math.max(1, unitReloadSeconds(id as UnitTypeId))) / Math.max(1, cost)) * (0.35 + effectiveRangeFor(sim, id as UnitTypeId) / 100)) * 100) / 100,
    hpPerCost: Math.round(((def.stats.hp * count) / Math.max(1, cost)) * 100) / 100,
  };
}).sort((a, b) => b.rangePowerPerCost - a.rangePowerPerCost);
console.log('[balance] destruction power / cost (higher = more efficient):');
console.table(powerRows);

console.log('[balance] effective range (units/m):',
  Object.fromEntries(army.map((u) => [u, `${effectiveRangeFor(sim, u).toFixed(0)}u/${(effectiveRangeFor(sim, u) * 0.3).toFixed(1)}m`])));

const dt = 1 / 30;
let firstBloodSec: number | null = null;
const econSnap = (label: string) => {
  for (const f of (sim as any).factions) {
    const e = f.economy;
    const alive = (sim as any).soldiers.filter((s: any) => s.alive && s.side === f.side).length;
    const squads = (sim as any).squads.filter((q: any) => q.side === f.side).length;
    const net = e.incomeGold;
    console.log(
      `[balance] econ t=${label} ${f.side} civ=${Math.floor(e.civilianPop)} gross=${e.incomeGoldGross ?? net} upkeep=${e.upkeepGold ?? 0} net=${net} gold=${Math.floor(e.gold)} grain=${Math.floor(e.grain)} alive=${alive} squads=${squads} morale=${Math.round(f.morale)} tamengSec=${net > 0 ? Math.round(205 / net) : 'inf'}`,
    );
  }
};
econSnap('0s');
let stepNo = 0;
for (let t = 0; t < SECONDS && !sim.winner; t += dt) {
  stepSiegeSimulation(sim, dt);
  stepNo++;
  if (stepNo % 900 === 0) econSnap(`${Math.round(t)}s`);
  if (firstBloodSec === null && sim.soldiers.some((s) => !s.alive)) firstBloodSec = sim.timeAccumulator;
}
econSnap('end');

const alive = (side: string) => sim.soldiers.filter((s) => s.alive && s.side === side).length;
console.log('[balance] result', {
  seed: SEED,
  winner: sim.winner ?? 'timeout',
  firstBloodSec: firstBloodSec === null ? null : Math.round(firstBloodSec),
  timeSec: Math.round(sim.timeAccumulator),
  attackerAlive: alive('attacker'),
  defenderAlive: alive('defender'),
  attackerKills: sim.playerKills,
  attackerLosses: sim.playerLosses,
  squads: sim.squads.length,
  soldiers: sim.soldiers.length,
  definitions: Object.fromEntries(
    army.map((u) => [u, {
      hp: UNIT_DEFINITIONS[u].stats.hp,
      speed: UNIT_DEFINITIONS[u].stats.speed,
      range: UNIT_DEFINITIONS[u].stats.range,
      footprint: UNIT_DEFINITIONS[u].stats.footprint,
    }]),
  ),
});
