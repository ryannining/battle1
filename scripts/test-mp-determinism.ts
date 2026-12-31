import { generateSkirmishMap } from '../src/engine/skirmishGenerator';
import {
  computeSimChecksum,
  createInitialSiegeSimulation,
  launchRallyWave,
  recruitSkirmishSquad,
  setPlayerRallyPoint,
  stepSiegeSimulation,
  withDeterministicSim,
} from '../src/engine/siegeEngine';

function createTestSim(seed: number) {
  const map = generateSkirmishMap(
    String(seed),
    'river_valley',
    'three_kingdoms',
    { lakeCount: 1, forestCount: 3, playerSidePos: 'left' },
  );
  map.battleSlots = [
    {
      side: 'attacker',
      teamId: 0,
      factionId: 'attacker',
      name: 'P1',
      tag: 'P1',
      color: '#c0392b',
      actorName: 'P1',
      isPlayer: true,
    },
    {
      side: 'defender',
      teamId: 1,
      factionId: 'defender',
      name: 'P2',
      tag: 'P2',
      color: '#2980b9',
      actorName: 'P2',
      isPlayer: true,
    },
  ];
  const sim = createInitialSiegeSimulation(
    map,
    'attacker',
    '#c0392b',
    '#2980b9',
    undefined,
    'clear',
    'noon',
    'normal',
    'three_kingdoms',
    undefined,
    seed,
  );
  sim.deterministicMode = true;
  sim.rngState = seed | 0;
  sim.multiplayerPvp = true;
  for (const f of sim.factions) {
    f.economy.gold = 9000;
    f.economy.grain = 9000;
    f.economy.hasForge = true;
    f.economy.hasBarracks = true;
  }
  return sim;
}

const SEED = 424242;
const simA = createTestSim(SEED);
const simB = createTestSim(SEED);
simA.localViewerSide = 'attacker';
simB.localViewerSide = 'defender';

const FIXED_DT = 1 / 30;
const cAs: number[] = [];
const cBs: number[] = [];
for (const [idx, sim] of [simA, simB].entries()) {
  for (let t = 1; t <= 3000; t++) {
    if (t === 5) {
      withDeterministicSim(sim, () => {
        recruitSkirmishSquad(sim, 'attacker', 'fire_archer', 'attack');
        recruitSkirmishSquad(sim, 'defender', 'horse_archer', 'attack');
      });
    }
    if (t === 40) {
      withDeterministicSim(sim, () => {
        recruitSkirmishSquad(sim, 'attacker', 'horse_archer', 'attack');
        recruitSkirmishSquad(sim, 'defender', 'fire_archer', 'attack');
      });
    }
    if (t === 60) {
      withDeterministicSim(sim, () => {
        recruitSkirmishSquad(sim, 'attacker', 'direct_artillery', 'attack');
        recruitSkirmishSquad(sim, 'defender', 'direct_artillery', 'attack');
      });
    }
    if (t === 30) {
      withDeterministicSim(sim, () => {
        setPlayerRallyPoint(sim, 600, 600, 'attacker');
        setPlayerRallyPoint(sim, 600, 600, 'defender');
      });
    }
    if (t === 200) {
      withDeterministicSim(sim, () => {
        launchRallyWave(sim, 'attacker');
        launchRallyWave(sim, 'defender');
      });
    }
    stepSiegeSimulation(sim, FIXED_DT);
    if (idx === 0) cAs.push(computeSimChecksum(sim));
    else cBs.push(computeSimChecksum(sim));
  }
}
for (let i = 0; i < cAs.length; i++) {
  if (cAs[i] !== cBs[i]) {
    console.log('SEQ_DIVERGE_AT_TICK', i + 1, cAs[i], cBs[i]);
    break;
  }
}

const sumA = computeSimChecksum(simA);
const sumB = computeSimChecksum(simB);
console.log(
  JSON.stringify({
    ticks: simA.tick,
    soldiersA: simA.soldiers.length,
    soldiersB: simB.soldiers.length,
    checksumA: sumA,
    checksumB: sumB,
    match: sumA === sumB,
  }),
);
if (sumA !== sumB) {
  process.exit(1);
}
