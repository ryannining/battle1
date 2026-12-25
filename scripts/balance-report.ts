// balance-report.ts — Analisis hasil Balance Arena (scripts/balance-arena.ts)
// menjadi laporan balance yang bisa dibaca manusia DAN agen AI.
// Jalankan dari ~/git/game/battle2:
//   npx tsx scripts/balance-report.ts
// Opsi: --in data/balance/arena-results.json  --out-dir data/balance
//
// Metrik diambil dari engine battle yang SEBENARNYA (bukan estimasi):
//  - Win rate matriks duel (dari perspektif unit A; orientasi kiri/kanan sudah
//    dirotasi arena, seri dihitung 0.5).
//  - Efisiensi ekonomi: valueKilled/valueLost — nilai biaya musuh yang
//    dihancurkan vs nilai biaya sendiri yang hilang, atribusi per unit pakai
//    pangsa kill. Konvensi biaya: gold + 0.5*grain per regu (themeBalance.ts).
//  - Damage per menit (kontribusi tempo) & damage per biaya.
//  - Survival rate, kill ratio, first blood, durasi.
//
// Red flag diterjemahkan dari prinsip desain RTS (Plan 20 Des 2026):
//  1. DOMINAN      — unit menang ≥70% vs SEMUA lawan → spam 1 unit, game membosankan.
//  2. DIDOMINASI   — unit kalah ≤30% vs semua → tidak pernah dipilih.
//  3. TANPA COUNTER — tidak ada lawan yang mampu menang ≥65% melawan unit ini.
//  4. TANPA NICHE  — unit tidak pernah jadi pilihan terbaik (tidak menang ≥65% vs siapa pun).
//  5. MIRROR BIAS  — mirror match tidak ~50/50 → ada bias sisi kiri/kanan.
//  6. STOMP        — battle rata-rata <25 dtk → tanpa keputusan mikro.
//  7. STALEMATE    — banyak battle timeout → membosankan.
//  8. SIDE BIAS    — win rate beda jauh tergantung posisi kiri/kanan.
//  9. EFISIENSI    — valueKilled/valueLost menyimpang jauh dari median role-nya.

import * as fs from 'node:fs';
import * as path from 'node:path';

// ---------------------------------------------------------------------------
// CLI + muat data
// ---------------------------------------------------------------------------
function argStr(name: string, def: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}
const IN = argStr('in', 'data/balance/arena-results.json');
const OUT_DIR = argStr('out-dir', 'data/balance');

interface UnitResultRow {
  unitType: string;
  squads: number;
  spawned: number;
  alive: number;
  losses: number;
  kills: number;
  damageDealt: number;
  healingDone: number;
}
interface BattleRow {
  kind: 'duel' | 'camp';
  labelA: string;
  labelB: string;
  seed: number;
  swapped: boolean;
  winner: 'A' | 'B' | 'draw';
  timeoutHit: boolean;
  stuck: boolean;
  stuckAtSec: number | null;
  durationSec: number;
  firstBloodSec: number | null;
  costA: number;
  costB: number;
  survivorsA: number;
  survivorsB: number;
  unitsA: UnitResultRow[];
  unitsB: UnitResultRow[];
}
interface ArenaFile {
  meta: {
    generatedAt: string;
    seeds: number;
    dt: number;
    timeoutSec: number;
    units: Array<{ unitType: string; label: string; count: number; goldCost: number; grainCost: number }>;
    squadCostConvention: string;
    comps: Array<{ id: string; squads: Array<{ unitType: string; n: number }> }>;
  };
  results: BattleRow[];
}

const inPath = path.isAbsolute(IN) ? IN : path.resolve(process.cwd(), IN);
if (!fs.existsSync(inPath)) {
  console.error(`File tidak ada: ${inPath}\nJalankan dulu: npx tsx scripts/balance-arena.ts`);
  process.exit(1);
}
const arena = JSON.parse(fs.readFileSync(inPath, 'utf8')) as ArenaFile;
const { meta, results } = arena;
const duels = results.filter((r) => r.kind === 'duel');
const camps = results.filter((r) => r.kind === 'camp');
const UNIT_LABEL: Record<string, string> = {};
for (const u of meta.units) UNIT_LABEL[u.unitType] = u.label;
const UNIT_IDS = meta.units.map((u) => u.unitType).sort();

/** Role per unit (samakan dengan `category` di UNIT_DEFINITIONS). */
const UNIT_CATEGORIES: Record<string, string> = {
  spearman: 'infantry',
  shieldman: 'infantry',
  halberdier: 'infantry',
  archer: 'ranged',
  crossbowman: 'ranged',
  fire_archer: 'ranged',
  special_unit: 'ranged',
  field_medic: 'ranged',
  heavy_cavalry: 'cavalry',
  horse_archer: 'cavalry',
  heavy_artillery: 'siege',
  direct_artillery: 'siege',
};

// ---------------------------------------------------------------------------
// Agregasi matchup duel
// ---------------------------------------------------------------------------
interface MatchupStat {
  labelA: string;
  labelB: string;
  mirror: boolean;
  n: number;
  /** win rate A, seri dihitung 0.5 */
  winRateA: number;
  draws: number;
  timeouts: number;
  stuck: number;
  avgDuration: number;
  avgFirstBlood: number | null;
  /** rata-rata sisa tentara A per battle (dinormalisasi spawned) */
  avgSurvivorFracA: number;
  avgSurvivorFracB: number;
  costRatio: number; // costA / costB
}
const matchupMap = new Map<string, BattleRow[]>();
for (const r of duels) {
  const k = `${r.labelA}|${r.labelB}`;
  if (!matchupMap.has(k)) matchupMap.set(k, []);
  matchupMap.get(k)!.push(r);
}
const matchups: MatchupStat[] = [];
for (const [k, rows] of matchupMap) {
  const [labelA, labelB] = k.split('|');
  const n = rows.length;
  let pts = 0;
  let draws = 0;
  let timeouts = 0;
  let stuck = 0;
  let dur = 0;
  let fb = 0;
  let fbN = 0;
  let survA = 0;
  let survB = 0;
  let spawnA = 0;
  let spawnB = 0;
  for (const r of rows) {
    pts += r.winner === 'A' ? 1 : r.winner === 'draw' ? 0.5 : 0;
    if (r.winner === 'draw') draws++;
    if (r.timeoutHit) timeouts++;
    if (r.stuck) stuck++;
    dur += r.durationSec;
    if (r.firstBloodSec != null) {
      fb += r.firstBloodSec;
      fbN++;
    }
    for (const u of r.unitsA) {
      survA += u.alive;
      spawnA += u.spawned;
    }
    for (const u of r.unitsB) {
      survB += u.alive;
      spawnB += u.spawned;
    }
  }
  matchups.push({
    labelA,
    labelB,
    mirror: labelA === labelB,
    n,
    winRateA: pts / n,
    draws,
    timeouts,
    stuck,
    avgDuration: dur / n,
    avgFirstBlood: fbN > 0 ? fb / fbN : null,
    avgSurvivorFracA: spawnA > 0 ? survA / spawnA : 0,
    avgSurvivorFracB: spawnB > 0 ? survB / spawnB : 0,
    costRatio:
      rows[0].costB > 0
        ? rows.reduce((a, r) => a + r.costA, 0) / rows.reduce((a, r) => a + r.costB, 0)
        : 1,
  });
}

// ---------------------------------------------------------------------------
// Agregasi per unit (dari duel; camp dihitung terpisah)
// ---------------------------------------------------------------------------
interface UnitStat {
  unitType: string;
  battles: number;
  sideWins: number;
  sideDraws: number;
  /** (menang + 0.5 seri) / battle — kinerja sisi tempat unit berada */
  sideWinRate: number;
  spawned: number;
  alive: number;
  losses: number;
  kills: number;
  damageDealt: number;
  healingDone: number;
  survivalRate: number;
  killRatio: number;
  /** nilai musuh (biaya) yang dihancurkan, atribusi pangsa kill */
  valueKilled: number;
  valueLost: number;
  /** valueKilled / valueLost — efisiensi ekonomi unit */
  efficiency: number;
  /** damage per menit durasi battle (kontribusi tempo) */
  damagePerMin: number;
  /** damage per biaya satu regu */
  damagePerCost: number;
  /** jumlah lawan duel yang dikalahkan ≥65% (luas niche) */
  nicheCount: number;
  /** jumlah lawan yang mampu menang ≥65% melawan unit ini */
  counterCount: number;
  bestMatchup: { opponent: string; winRate: number } | null;
  worstMatchup: { opponent: string; winRate: number } | null;
}
const unitStats = new Map<string, UnitStat>();
for (const id of UNIT_IDS) {
  unitStats.set(id, {
    unitType: id,
    battles: 0,
    sideWins: 0,
    sideDraws: 0,
    sideWinRate: 0,
    spawned: 0,
    alive: 0,
    losses: 0,
    kills: 0,
    damageDealt: 0,
    healingDone: 0,
    survivalRate: 0,
    killRatio: 0,
    valueKilled: 0,
    valueLost: 0,
    efficiency: 0,
    damagePerMin: 0,
    damagePerCost: 0,
    nicheCount: 0,
    counterCount: 0,
    bestMatchup: null,
    worstMatchup: null,
  });
}
for (const r of duels) {
  const durMin = Math.max(0.05, r.durationSec / 60);
  const sideTotals = (units: UnitResultRow[]) => ({
    kills: units.reduce((a, u) => a + u.kills, 0),
    losses: units.reduce((a, u) => a + u.losses, 0),
    spawned: units.reduce((a, u) => a + u.spawned, 0),
  });
  const totA = sideTotals(r.unitsA);
  const totB = sideTotals(r.unitsB);
  const winnerSide = r.winner;
  for (const [units, myTot, oppTot, myCost, oppCost, myWin] of [
    [r.unitsA, totA, totB, r.costA, r.costB, r.winner === 'A'],
    [r.unitsB, totB, totA, r.costB, r.costA, r.winner === 'B'],
  ] as const) {
    const oppLossFrac = oppTot.spawned > 0 ? oppTot.losses / oppTot.spawned : 0;
    const myLossFrac = myTot.spawned > 0 ? myTot.losses / myTot.spawned : 0;
    for (const u of units) {
      const st = unitStats.get(u.unitType);
      if (!st) continue;
      st.battles += 1;
      if (winnerSide === 'draw') st.sideDraws += 1;
      else if (myWin) st.sideWins += 1;
      st.spawned += u.spawned;
      st.alive += u.alive;
      st.losses += u.losses;
      st.kills += u.kills;
      st.damageDealt += u.damageDealt;
      st.healingDone += u.healingDone;
      const killShare = myTot.kills > 0 ? u.kills / myTot.kills : 0;
      const lossShare = myTot.losses > 0 ? u.losses / myTot.losses : 0;
      st.valueKilled += oppCost * oppLossFrac * killShare;
      st.valueLost += myCost * myLossFrac * lossShare;
      st.damagePerMin += u.damageDealt / durMin / Math.max(1, u.squads);
      st.damagePerCost += u.damageDealt / Math.max(1, myCost);
    }
  }
}
// rasio + matchup per unit
for (const st of unitStats.values()) {
  st.sideWinRate = st.battles > 0 ? (st.sideWins + 0.5 * st.sideDraws) / st.battles : 0;
  st.survivalRate = st.spawned > 0 ? st.alive / st.spawned : 0;
  st.killRatio = st.losses > 0 ? st.kills / st.losses : st.kills;
  st.efficiency = st.valueLost > 0 ? st.valueKilled / st.valueLost : st.valueKilled > 0 ? 99 : 0;
  st.damagePerMin = st.battles > 0 ? st.damagePerMin / st.battles : 0;
  st.damagePerCost = st.battles > 0 ? st.damagePerCost / st.battles : 0;
  let best: { opponent: string; winRate: number } | null = null;
  let worst: { opponent: string; winRate: number } | null = null;
  let niche = 0;
  let counter = 0;
  for (const m of matchups) {
    if (m.mirror) continue;
    let wr: number | null = null;
    let opp = '';
    if (m.labelA === st.unitType) {
      wr = m.winRateA;
      opp = m.labelB;
    } else if (m.labelB === st.unitType) {
      wr = 1 - m.winRateA;
      opp = m.labelA;
    }
    if (wr == null) continue;
    if (!best || wr > best.winRate) best = { opponent: opp, winRate: wr };
    if (!worst || wr < worst.winRate) worst = { opponent: opp, winRate: wr };
    if (wr >= 0.65) niche++;
    if (wr <= 0.35) counter++;
  }
  st.bestMatchup = best;
  st.worstMatchup = worst;
  st.nicheCount = niche;
  st.counterCount = counter;
}

// ---------------------------------------------------------------------------
// Camp matrix
// ---------------------------------------------------------------------------
interface CampStat {
  labelA: string;
  labelB: string;
  n: number;
  winRateA: number;
  avgDuration: number;
  timeouts: number;
}
const campMap = new Map<string, BattleRow[]>();
for (const r of camps) {
  const k = `${r.labelA}|${r.labelB}`;
  if (!campMap.has(k)) campMap.set(k, []);
  campMap.get(k)!.push(r);
}
const campStats: CampStat[] = [];
for (const [k, rows] of campMap) {
  const [labelA, labelB] = k.split('|');
  let pts = 0;
  let dur = 0;
  let timeouts = 0;
  for (const r of rows) {
    pts += r.winner === 'A' ? 1 : r.winner === 'draw' ? 0.5 : 0;
    dur += r.durationSec;
    if (r.timeoutHit) timeouts++;
  }
  campStats.push({
    labelA,
    labelB,
    n: rows.length,
    winRateA: pts / rows.length,
    avgDuration: dur / rows.length,
    timeouts,
  });
}

// ---------------------------------------------------------------------------
// Red flags
// ---------------------------------------------------------------------------
interface Flag {
  severity: 'tinggi' | 'sedang' | 'info';
  jenis: string;
  target: string;
  detail: string;
  saran: string;
}
const flags: Flag[] = [];

// 1-2: dominan / didominasi
for (const st of unitStats.values()) {
  const wr = UNIT_IDS.filter((o) => o !== st.unitType).map((o) => {
    const m = matchups.find((x) => !x.mirror && (x.labelA === st.unitType && x.labelB === o || x.labelB === st.unitType && x.labelA === o));
    if (!m) return null;
    return m.labelA === st.unitType ? m.winRateA : 1 - m.winRateA;
  }).filter((v): v is number => v != null);
  if (wr.length === 0) continue;
  const min = Math.min(...wr);
  const max = Math.max(...wr);
  if (min >= 0.7) {
    flags.push({
      severity: 'tinggi',
      jenis: 'DOMINAN',
      target: st.unitType,
      detail: `menang ≥70% vs SEMUA ${wr.length} lawan (terburuk ${fmt(min)})`,
      saran: 'Turunkan ATK/HP ±10-15% ATAU naikkan biaya ±10% (satu stat dulu, isolasi efek).',
    });
  } else if (max <= 0.3) {
    flags.push({
      severity: 'tinggi',
      jenis: 'DIDOMINASI',
      target: st.unitType,
      detail: `tidak pernah menang >30% (terbaik ${fmt(max)})`,
      saran: 'Naikkan stat kunci ±10-15% ATAU turunkan biaya ±10%; pastikan ada niche situasional.',
    });
  }
}

// 3-4: tanpa counter / tanpa niche (hanya unit yang benar-benar ikut battle)
for (const st of unitStats.values()) {
  if (st.battles === 0) continue;
  if (st.counterCount === 0) {
    flags.push({
      severity: 'tinggi',
      jenis: 'TANPA COUNTER',
      target: st.unitType,
      detail: `tidak ada lawan yang menang ≥65% melawan ini (terburuk vs ${st.worstMatchup?.opponent ?? '-'}: ${fmt(st.worstMatchup?.winRate ?? 1)})`,
      saran: 'Perkuat satu counter alami: buff stat si counter ±10%, atau buka celah (mis. turunkan HP unit ini vs role tsb).',
    });
  }
  if (st.nicheCount === 0) {
    flags.push({
      severity: 'sedang',
      jenis: 'TANPA NICHE',
      target: st.unitType,
      detail: `tidak pernah menang ≥65% vs siapa pun (terbaik vs ${st.bestMatchup?.opponent ?? '-'}: ${fmt(st.bestMatchup?.winRate ?? 0)})`,
      saran: 'Cari niche: perkuat matchup terbaiknya (mis. vs cavalry/ranged) agar jadi pilihan situasional.',
    });
  }
}

// 5: mirror bias (duel mirror: A selalu kiri)
for (const m of matchups) {
  if (!m.mirror) continue;
  if (Math.abs(m.winRateA - 0.5) > 0.2 && m.n >= 6) {
    flags.push({
      severity: 'sedang',
      jenis: 'MIRROR BIAS',
      target: `${m.labelA} vs ${m.labelB}`,
      detail: `kiri menang ${pct(m.winRateA)} dari ${m.n} mirror`,
      saran: 'Periksa jarak spawn/rally kiri vs kanan di Balance Lab (harus simetris).',
    });
  }
}

// 6-7: stomp / stalemate per matchup + global
const STOMP_SEC = 25;
for (const m of matchups) {
  if (m.n >= 6 && m.avgDuration < STOMP_SEC) {
    flags.push({
      severity: 'sedang',
      jenis: 'STOMP',
      target: `${m.labelA} vs ${m.labelB}`,
      detail: `durasi rata-rata ${m.avgDuration.toFixed(1)} dtk (< ${STOMP_SEC} dtk)`,
      saran: 'Battle berakhir tanpa keputusan mikro — naikkan HP/DPS rendah di matchup ini bila ingin lebih panjang.',
    });
  }
  if (m.n >= 6 && m.timeouts >= Math.ceil(m.n * 0.5)) {
    flags.push({
      severity: 'sedang',
      jenis: 'STALEMATE',
      target: `${m.labelA} vs ${m.labelB}`,
      detail: `${m.timeouts}/${m.n} battle kena timeout`,
      saran: 'Duo tidak saling mencapai/merusak — periksa range/kecepatan, atau turunkan HP keduanya.',
    });
  }
  if (m.n >= 6 && m.draws / m.n > 0.3) {
    flags.push({
      severity: 'info',
      jenis: 'SERI BANYAK',
      target: `${m.labelA} vs ${m.labelB}`,
      detail: `${m.draws}/${m.n} seri`,
      saran: 'Dua sisi terlalu identik/lemah — biasanya wajar untuk mirror artileri vs artileri.',
    });
  }
}

// STUCK: kedua kubu diam — arena menghentikan battle lebih dini (Ryan 21 Des 2026).
{
  const stuckByPair = new Map<string, { n: number; stuck: number; atSec: number[] }>();
  for (const r of results) {
    const k = `${r.labelA}|${r.labelB}`;
    const e = stuckByPair.get(k) ?? { n: 0, stuck: 0, atSec: [] };
    e.n++;
    if (r.stuck) {
      e.stuck++;
      if (r.stuckAtSec != null) e.atSec.push(r.stuckAtSec);
    }
    stuckByPair.set(k, e);
  }
  const stuckPairs = [...stuckByPair.entries()].filter(([, e]) => e.stuck > 0);
  for (const [k, e] of stuckPairs) {
    const at = e.atSec.length > 0 ? ` ± ${Math.round(e.atSec.reduce((a, b) => a + b, 0) / e.atSec.length)} dtk` : '';
    if (e.stuck / e.n >= 0.25) {
      flags.push({
        severity: 'tinggi',
        jenis: 'STUCK',
        target: k.replace('|', ' vs '),
        detail: `${e.stuck}/${e.n} battle kedua kubu DIAM (dihentikan dini${at})`,
        saran: 'Ini masalah AI/pathing arena (bukan stat): periksa pickAutonomousAttackTarget & gerak squad mode sandbox.',
      });
    } else {
      flags.push({
        severity: 'info',
        jenis: 'STUCK JARANG',
        target: k.replace('|', ' vs '),
        detail: `${e.stuck}/${e.n} battle stuck${at}`,
        saran: 'Pantau; bila frekuensinya naik setelah patch stat, ada interaksi stat→pathing yang janggal.',
      });
    }
  }
}

// 8: side bias global (cross duel): win rate A saat kiri vs kanan
{
  let leftPts = 0;
  let leftN = 0;
  let rightPts = 0;
  let rightN = 0;
  for (const r of duels) {
    if (r.labelA === r.labelB) continue;
    const pts = r.winner === 'A' ? 1 : r.winner === 'draw' ? 0.5 : 0;
    if (r.swapped) {
      rightPts += pts;
      rightN++;
    } else {
      leftPts += pts;
      leftN++;
    }
  }
  const wl = leftN > 0 ? leftPts / leftN : 0;
  const wr2 = rightN > 0 ? rightPts / rightN : 0;
  if (Math.abs(wl - wr2) > 0.15) {
    flags.push({
      severity: 'sedang',
      jenis: 'SIDE BIAS',
      target: 'global duel',
      detail: `A di kiri menang ${pct(wl)} (${leftN} battle), di kanan ${pct(wr2)} (${rightN} battle)`,
      saran: 'Ada keunggulan posisi — periksa simetri spawn/rally/terrain arena Balance Lab.',
    });
  }
}

// 9: efisiensi ekonomi menyimpang dari median role
const CAT: Record<string, string> = {};
for (const u of meta.units) {
  const def = UNIT_CATEGORIES[u.unitType];
  CAT[u.unitType] = def ?? 'lain';
}
const median = (arr: number[]): number => {
  if (arr.length === 0) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};
const effByCat = new Map<string, number[]>();
for (const st of unitStats.values()) {
  const c = CAT[st.unitType] ?? 'lain';
  if (!effByCat.has(c)) effByCat.set(c, []);
  effByCat.get(c)!.push(st.efficiency);
}
for (const st of unitStats.values()) {
  if (st.battles === 0) continue;
  const c = CAT[st.unitType] ?? 'lain';
  const med = median(effByCat.get(c) ?? []);
  if (med > 0 && st.efficiency > med * 1.5) {
    flags.push({
      severity: 'sedang',
      jenis: 'EFISIENSI TINGGI',
      target: st.unitType,
      detail: `valueKilled/valueLost ${st.efficiency.toFixed(2)} vs median role ${c}: ${med.toFixed(2)}`,
      saran: 'Unit terlalu murah untuk outputnya — naikkan biaya ±10% ATAU nerf stat ofensif ±10%.',
    });
  } else if (med > 0 && st.efficiency < med * 0.67) {
    flags.push({
      severity: 'sedang',
      jenis: 'EFISIENSI RENDAH',
      target: st.unitType,
      detail: `valueKilled/valueLost ${st.efficiency.toFixed(2)} vs median role ${c}: ${med.toFixed(2)}`,
      saran: 'Output kecil untuk harganya — turunkan biaya ±10% ATAU buff stat ±10%.',
    });
  }
}

// ---------------------------------------------------------------------------
// Ringkasan kesehatan
// ---------------------------------------------------------------------------
const cross = matchups.filter((m) => !m.mirror && m.n > 0);
const healthy = cross.filter((m) => Math.abs(m.winRateA - 0.5) <= 0.15).length;
const mirrorList = matchups.filter((m) => m.mirror);
const mirrorOk = mirrorList.filter((m) => Math.abs(m.winRateA - 0.5) <= 0.2).length;
const summary = {
  totalBattles: results.length,
  duelBattles: duels.length,
  campBattles: camps.length,
  crossMatchups: cross.length,
  healthyMatchups: healthy,
  healthyPct: cross.length > 0 ? healthy / cross.length : 0,
  mirrorMatchups: mirrorList.length,
  mirrorOk,
  avgDuration:
    duels.length > 0 ? duels.reduce((a, r) => a + r.durationSec, 0) / duels.length : 0,
  timeoutRate: duels.length > 0 ? duels.filter((r) => r.timeoutHit).length / duels.length : 0,
  drawRate: duels.length > 0 ? duels.filter((r) => r.winner === 'draw').length / duels.length : 0,
  stuckBattles: results.filter((r) => r.stuck).length,
  stuckRate: results.length > 0 ? results.filter((r) => r.stuck).length / results.length : 0,
  flagTinggi: flags.filter((f) => f.severity === 'tinggi').length,
  flagSedang: flags.filter((f) => f.severity === 'sedang').length,
};

// ---------------------------------------------------------------------------
// Tulis report.json (mesin) + balance-report.md (manusia/AI)
// ---------------------------------------------------------------------------
fs.mkdirSync(path.resolve(process.cwd(), OUT_DIR), { recursive: true });
const jsonPath = path.resolve(process.cwd(), OUT_DIR, 'report.json');
fs.writeFileSync(
  jsonPath,
  JSON.stringify({ generatedAt: new Date().toISOString(), summary, flags, matchups, unitStats: [...unitStats.values()], campStats }, null, 1),
);

function pct(v: number): string {
  return `${(v * 100).toFixed(0)}%`;
}
function fmt(v: number | null | undefined): string {
  return v == null ? '-' : v.toFixed(2);
}
const md: string[] = [];
md.push(`# Laporan Balance — battle2`);
md.push('');
md.push(`Dibuat: ${new Date().toISOString()} · sumber: \`${IN}\` (${results.length} battle, seeds=${meta.seeds}, dt=${meta.dt.toFixed(4)}, timeout=${meta.timeoutSec} dtk)`);
md.push('');
md.push(`## Ringkasan kesehatan`);
md.push('');
md.push(`- Matchup lintas-unit sehat (win rate 35-65%): **${healthy}/${cross.length}** (${pct(summary.healthyPct)})`);
md.push(`- Mirror ~50/50: **${mirrorOk}/${mirrorList.length}**`);
md.push(`- Durasi duel rata-rata: **${summary.avgDuration.toFixed(1)} dtk** · timeout: ${pct(summary.timeoutRate)} · seri: ${pct(summary.drawRate)}`);
md.push(`- Battle STUCK (kedua kubu diam, dihentikan dini): **${summary.stuckBattles}/${results.length}** (${pct(summary.stuckRate)})`);
md.push(`- Red flag: **${summary.flagTinggi} tinggi, ${summary.flagSedang} sedang**`);
md.push('');
md.push(`## Red flags (prioritas perbaikan)`);
md.push('');
if (flags.length === 0) {
  md.push('_Tidak ada red flag — semua metrik dalam band target._');
} else {
  md.push(`| Tingkat | Jenis | Target | Detail | Arah perbaikan |`);
  md.push(`|---|---|---|---|---|`);
  const sevRank = { tinggi: 0, sedang: 1, info: 2 } as const;
  for (const f of [...flags].sort((a, b) => sevRank[a.severity] - sevRank[b.severity])) {
    md.push(`| ${f.severity} | ${f.jenis} | \`${f.target}\` | ${f.detail} | ${f.saran} |`);
  }
}
md.push('');
md.push(`## Statistik per unit (duel)`);
md.push('');
md.push(`winSide = kinerja sisi unit; eff = valueKilled/valueLost (biaya musuh dihancurkan per biaya sendiri hilang); niche = lawan yang dikalahkan ≥65%; counter = lawan yang mampu menang ≥65% vs unit ini.`);
md.push('');
md.push(`| Unit | winSide | eff | DPM | dmg/regs | survival | K/L | niche | counter | terbaik vs | terburuk vs |`);
md.push(`|---|---|---|---|---|---|---|---|---|---|---|`);
for (const st of [...unitStats.values()].sort((a, b) => b.efficiency - a.efficiency)) {
  md.push(
    `| \`${st.unitType}\` | ${pct(st.sideWinRate)} | ${fmt(st.efficiency)} | ${st.damagePerMin.toFixed(0)} | ${st.damagePerCost.toFixed(2)} | ${pct(st.survivalRate)} | ${fmt(st.killRatio)} | ${st.nicheCount} | ${st.counterCount} | ${st.bestMatchup ? `\`${st.bestMatchup.opponent}\` ${pct(st.bestMatchup.winRate)}` : '-'} | ${st.worstMatchup ? `\`${st.worstMatchup.opponent}\` ${pct(st.worstMatchup.winRate)}` : '-'} |`,
  );
}
md.push('');
md.push(`## Matriks win rate duel (baris menang terhadap kolom)`);
md.push('');
md.push(`Nilai = win rate unit baris vs unit kolom (seri = 0.5). **bold** = di luar band sehat 35-65%.`);
md.push('');
const header = `| vs | ${UNIT_IDS.map((id) => short(id)).join(' | ')} |`;
md.push(header);
md.push(`|---|${UNIT_IDS.map(() => '---').join('|')}|`);
for (const a of UNIT_IDS) {
  const cells = UNIT_IDS.map((b) => {
    if (a === b) return '—';
    const m = matchups.find((x) => x.labelA === a && x.labelB === b) ?? matchups.find((x) => x.labelA === b && x.labelB === a);
    if (!m) return '?';
    const wr = m.labelA === a ? m.winRateA : 1 - m.winRateA;
    const s = pct(wr);
    return Math.abs(wr - 0.5) > 0.15 ? `**${s}**` : s;
  });
  md.push(`| **${short(a)}** | ${cells.join(' | ')} |`);
}
md.push('');
md.push(`## Durasi battle per matchup`);
md.push('');
md.push(`| Matchup | n | win A | durasi | first blood | sisa A | sisa B | biaya A/B | stuck |`);
md.push(`|---|---|---|---|---|---|---|---|---|`);
for (const m of matchups) {
  md.push(
    `| \`${m.labelA}\` vs \`${m.labelB}\`${m.mirror ? ' (mirror)' : ''} | ${m.n} | ${pct(m.winRateA)} | ${m.avgDuration.toFixed(0)} dtk | ${m.avgFirstBlood != null ? m.avgFirstBlood.toFixed(0) + ' dtk' : '-'} | ${pct(m.avgSurvivorFracA)} | ${pct(m.avgSurvivorFracB)} | ${m.costRatio.toFixed(2)} | ${m.stuck} |`,
  );
}
// Daftar battle stuck (semua kind) supaya mudah ditelusuri
const stuckRows = results.filter((r) => r.stuck);
if (stuckRows.length > 0) {
  md.push('');
  md.push(`### Daftar battle stuck (kedua kubu diam)`);
  md.push('');
  md.push(`| Jenis | Pasangan | seed | dihentikan pada | sisa A | sisa B | verdict |`);
  md.push(`|---|---|---|---|---|---|---|`);
  for (const r of stuckRows) {
    md.push(
      `| ${r.kind} | \`${r.labelA}\` vs \`${r.labelB}\` | ${r.seed} | ${r.stuckAtSec != null ? r.stuckAtSec.toFixed(0) + ' dtk' : '-'} | ${r.survivorsA} | ${r.survivorsB} | ${r.winner} |`,
    );
  }
}
if (campStats.length > 0) {
  md.push('');
  md.push(`## Camp battle (komposisi arketipe)`);
  md.push('');
  md.push(`| Komposisi A | vs | win A | n | durasi | timeout |`);
  md.push(`|---|---|---|---|---|---|`);
  for (const c of campStats) {
    md.push(`| \`${c.labelA}\` | \`${c.labelB}\` | ${pct(c.winRateA)} | ${c.n} | ${c.avgDuration.toFixed(0)} dtk | ${c.timeouts} |`);
  }
}
md.push('');
md.push(`## Cara pakai (loop AI balancing)`);
md.push('');
md.push('1. Baca red flags di atas. Pilih SATU-dua unit bermasalah saja (isolasi efek).');
md.push('2. Usulkan patch kecil ke `UNIT_DEFINITIONS` di `src/data/campaigns.ts` (±5-15%, satu-dua stat), atau biaya di `SKIRMISH_RECRUIT_CATALOG` di `src/engine/siegeEngine.ts`.');
md.push('3. Jalankan ulang: `node --import tsx scripts/balance-arena.ts --parallel 4` lalu `npx tsx scripts/balance-report.ts`.');
md.push('4. Bandingkan: mirror tetap ~50/50, flag dominan/didominasi berkurang, efisiensi antar role merata. Rollback bila memburuk (hasil deterministik per seed → bisa di-diff).');
md.push('');
const mdPath = path.resolve(process.cwd(), OUT_DIR, 'balance-report.md');
fs.writeFileSync(mdPath, md.join('\n'));

console.log(
  `Laporan: ${mdPath}\n` +
    `  JSON  : ${jsonPath}\n` +
    `  Kesehatan: ${healthy}/${cross.length} matchup sehat, mirror ${mirrorOk}/${mirrorList.length}, flag ${summary.flagTinggi} tinggi / ${summary.flagSedang} sedang`,
);

// ---------------------------------------------------------------------------
// util
// ---------------------------------------------------------------------------
function short(id: string): string {
  return id
    .replace('_artillery', '.art')
    .replace('_', '.')
    .replace('crossbowman', 'xbow')
    .replace('heavy', 'hv')
    .replace('horse', 'hs')
    .replace('special_unit', 'special');
}
