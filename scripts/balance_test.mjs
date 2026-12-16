import fs from 'node:fs';
import path from 'node:path';

// Standalone Combat Balance & Matchup Simulator for Three Kingdoms: Micro-Siege
// Simulates exact engine formulas (melee, ranged volleys, counter multipliers, shield mitigation, armor)
// Usage: node scripts/balance_test.mjs

const UNITS = {
  shieldman: { name: 'Perisai (Shieldman)', cat: 'infantry', hp: 132, atk: 11, def: 17, spd: 20, range: 14, reload: 0.85, count: 32, gold: 205, grain: 120 },
  spearman:  { name: 'Tombak (Spearman)',   cat: 'infantry', hp: 96,  atk: 12, def: 10, spd: 25, range: 16, reload: 0.85, count: 34, gold: 190, grain: 115 },
  halberdier:{ name: 'Halberdier',          cat: 'infantry', hp: 135, atk: 20, def: 14, spd: 24, range: 17, reload: 0.85, count: 30, gold: 195, grain: 110 },
  archer:    { name: 'Pemanah (Archer)',    cat: 'ranged',   hp: 70,  atk: 16, def: 6,  spd: 26, range: 175, reload: 1.45, count: 30, gold: 170, grain: 95 },
  crossbowman:{name: 'Busur Silang',        cat: 'ranged',   hp: 78,  atk: 19, def: 8,  spd: 24, range: 190, reload: 1.05, count: 26, gold: 195, grain: 105 },
  fire_archer:{name: 'Pemanah Api',         cat: 'ranged',   hp: 76,  atk: 24, def: 8,  spd: 24, range: 195, reload: 1.25, count: 28, gold: 200, grain: 105 },
  laser_rifle:{name: 'Laser Rifleman',      cat: 'ranged',   hp: 82,  atk: 24, def: 8,  spd: 26, range: 195, reload: 0.88, count: 28, gold: 195, grain: 100 },
  heavy_cavalry:{name:'Kavaleri Berat',     cat: 'cavalry',  hp: 205, atk: 34, def: 21, spd: 44, range: 16, reload: 0.85, count: 22, gold: 250, grain: 145 },
  battering_ram:{name:'Balista Berat',      cat: 'siege',    hp: 215, atk: 115, def: 12, spd: 15, range: 235, reload: 1.75, count: 6,  gold: 245, grain: 75 },
  trebuchet: { name: 'Trebuchet',           cat: 'siege',    hp: 240, atk: 24, def: 8,  spd: 10, range: 310, reload: 6.20, count: 3,  gold: 360, grain: 100 },
};

function counterMult(attKey, vicKey) {
  const a = UNITS[attKey];
  const v = UNITS[vicKey];
  if ((attKey === 'spearman' || attKey === 'halberdier') && v.cat === 'cavalry') return 1.65;
  if (a.cat === 'cavalry' && (v.cat === 'ranged' || v.cat === 'siege')) return 1.35;
  return 1.0;
}

function simulateDuel(keyA, countA, keyB, countB) {
  const uA = UNITS[keyA];
  const uB = UNITS[keyB];
  const makeArmy = (u, count, x) =>
    Array.from({ length: count }, (_, i) => ({
      hp: u.hp,
      x: x + (i % 6) * 2,
      cd: Math.random() * 0.4,
    }));

  let armyA = makeArmy(uA, countA, 0);
  let armyB = makeArmy(uB, countB, 175);
  const dt = 0.1;

  for (let step = 0; step < 900; step++) {
    armyA = armyA.filter((s) => s.hp > 0);
    armyB = armyB.filter((s) => s.hp > 0);
    if (!armyA.length || !armyB.length) break;

    const tickSide = (attKey, attU, attackers, defKey, defU, defenders, dir) => {
      const frontDef = defenders.reduce((best, d) => (dir > 0 ? (d.x < best.x ? d : best) : (d.x > best.x ? d : best)), defenders[0]);
      for (const s of attackers) {
        s.cd = Math.max(0, s.cd - dt);
        const dist = Math.abs(frontDef.x - s.x);
        const minR = attKey === 'trebuchet' ? 95 : 0;
        if (dist <= attU.range && dist >= minR) {
          if (s.cd <= 0) {
            s.cd = attU.reload;
            if (attU.cat === 'ranged' || attU.cat === 'siege') {
              const armorScale = attKey === 'laser_rifle' ? 0.1 : 0.2;
              const shieldMit = defKey === 'shieldman' && attKey !== 'battering_ram' ? 0.65 : 1.0;
              const dmg = Math.max(4, (attU.atk - defU.def * armorScale) * shieldMit);
              // Trebuchet & Ballista pierce/splash up to 3 troops
              const splash = attKey === 'trebuchet' || attKey === 'battering_ram' ? 3 : 1;
              for (let k = 0; k < splash && k < defenders.length; k++) {
                defenders[k].hp -= dmg * (k === 0 ? 1 : 0.6);
              }
            } else {
              const cm = counterMult(attKey, defKey);
              const dmg = Math.max(3, attU.atk * cm - defU.def * 0.25);
              frontDef.hp -= dmg;
            }
          }
        } else if (dist > attU.range) {
          s.x += dir * attU.spd * dt;
        }
      }
    };

    tickSide(keyA, uA, armyA, keyB, uB, armyB, 1);
    tickSide(keyB, uB, armyB, keyA, uA, armyA, -1);
  }

  const aliveA = armyA.filter((s) => s.hp > 0).length;
  const aliveB = armyB.filter((s) => s.hp > 0).length;
  return { winner: aliveA > aliveB ? 'A' : aliveB > aliveA ? 'B' : 'DRAW', aliveA, aliveB };
}

function minCountToWin(keyA, keyB) {
  const targetCount = UNITS[keyB].count;
  for (let n = 1; n <= 120; n++) {
    let wins = 0;
    for (let t = 0; t < 3; t++) {
      if (simulateDuel(keyA, n, keyB, targetCount).winner === 'A') wins++;
    }
    if (wins >= 2) return n;
  }
  return '>120';
}

const roster = ['shieldman', 'spearman', 'archer', 'fire_archer', 'heavy_cavalry', 'battering_ram', 'trebuchet'];
console.log('=== EQUAL-SQUAD & COST-NORMALIZED BALANCE REPORT ===\n');
const wins = Object.fromEntries(roster.map((k) => [k, 0]));
const matches = Object.fromEntries(roster.map((k) => [k, 0]));

for (const a of roster) {
  const costA = UNITS[a].gold + UNITS[a].grain;
  const row = [];
  for (const b of roster) {
    if (a === b) { row.push('  --  '); continue; }
    const costB = UNITS[b].gold + UNITS[b].grain;
    // Equal resource budget (~1000 res each)
    const sqA = Math.max(1, Math.round((1000 / costA) * UNITS[a].count));
    const sqB = Math.max(1, Math.round((1000 / costB) * UNITS[b].count));
    const res = simulateDuel(a, sqA, b, sqB);
    matches[a]++;
    if (res.winner === 'A') wins[a]++;
    const minN = minCountToWin(a, b);
    row.push(`${res.winner === 'A' ? 'WIN' : 'LOSE'}(${minN})`);
  }
  const wr = ((wins[a] / matches[a]) * 100).toFixed(0);
  console.log(`${UNITS[a].name.padEnd(22)} WR=${wr.padStart(3)}% | ${row.join(' | ')}`);
}

console.log('\nFormat: WIN/LOSE(N) where N = minimum units of Row needed to beat 1 full squad of Col.');
