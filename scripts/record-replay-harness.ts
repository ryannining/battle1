// record-replay-harness.ts — Harness node (tanpa browser) untuk Mode Rekam v2.
// Jalankan dari ~/git/game/battle2:  npx tsx scripts/record-replay-harness.ts
// (sim 40 detik, menulis sample) atau:
//   HARNESS_SECONDS=180 npx tsx scripts/record-replay-harness.ts
// (sim 3 menit, hanya mengukur — sample tidak ditimpa).
// Membuktikan dengan engine battle2 yang sebenarnya:
//  1. Skirmish bisa direkam BattleRecorder v2 (~10 snapshot/detik):
//     keyframe penuh tiap 50 snapshot, sisanya delta; eco/squad 1 Hz.
//  2. Bangunan kota yang dibangun DI TENGAH battle (Rumah + Sawah, via
//     placeCityStructure — pemain & AI sama) muncul di replay pada waktu
//     yang benar, lengkap dengan buildProgress -> selesai dibangun.
//  3. Replay bisa diserialisasi -> dibaca lagi (validateReplay) tanpa rusak.
//  4. Interpolasi ReplayPlayer halus (posisi di antara dua snapshot).
//  5. Anotasi menempel ke soldier yang benar di waktu yang benar.
//  6. File v1 LAMA (fixture buatan, bentuk v1 asli) tetap bisa dibuka:
//     dinormalisasi ke v2, posisi soldier sama.
//  7. Gzip: serializeReplayGzipped <-> node:zlib dua arah; file gzip dan
//     JSON polos sama-sama bisa dibaca parseReplayBytes.
//  8. IndexedDB (tiruan minimal di node — browser tidak punya tiruan):
//     simpan / list / muat / hapus / hapus semua jalan; kuota penuh dan
//     IndexedDB tidak tersedia fallback ke Unduh file + pesan jelas.
//  9. Ukuran terukur -> ekstrapolasi battle 3 menit & 10 menit.
// Output: ~/git/game/battlevid/public/sample.battlereplay.json (contoh nyata
// v2, bukan tebakan) + ringkasan angka di stdout. JANGAN jalankan di browser.

import { writeFileSync } from 'node:fs';
import zlib from 'node:zlib';
import { generateSkirmishMap } from '../src/engine/skirmishGenerator';
import {
  canPlaceCityStructure,
  createInitialSiegeSimulation,
  launchRallyWave,
  placeCityStructure,
  recruitSkirmishSquad,
  stepSiegeSimulation,
  type SiegeSimulation,
} from '../src/engine/siegeEngine';
import type { CityBuildType } from '../src/types/game';
import {
  BATTLE_REPLAY_KEYFRAME_EVERY,
  BATTLE_REPLAY_MAX_LOCALSTORAGE_BYTES,
  BATTLE_REPLAY_VERSION,
  BattleRecorder,
  ReplayPlayer,
  estimateReplayBytes,
  formatReplayBytes,
  formatReplayTime,
  parseReplayBytes,
  parseReplayJson,
  replayMinutesThatFit,
  saveReplaySmart,
  serializeReplay,
  serializeReplayGzipped,
  validateReplay,
  type BattleReplay,
  type BattleReplayV1,
  type ReplayAnnotation,
} from '../src/engine/battleReplay';
import {
  clearAllReplaysFromIndexedDB,
  deleteReplayFromIndexedDB,
  listReplaysFromIndexedDB,
  loadReplayFromIndexedDB,
  saveReplayToIndexedDB,
} from '../src/engine/replayStore';

const SAMPLE_PATH = '/home/ryan/git/game/battlevid/public/sample.battlereplay.json';
const SIM_SECONDS = Number(process.env.HARNESS_SECONDS ?? 40);

function fail(msg: string): never {
  console.error('HARNESS FAIL: ' + msg);
  process.exit(1);
}

function check(cond: boolean, msg: string): void {
  if (!cond) fail(msg);
  console.log('  ok - ' + msg);
}

/** Cari titik bangun yang valid di sekitar kota (pola yang sama seperti AI). */
function findBuildSpot(sim: SiegeSimulation, side: 'attacker' | 'defender', type: CityBuildType): { x: number; y: number } | null {
  const town = side === 'attacker' ? sim.playerTown : sim.enemyTown;
  const rings = [58, 88, 118, 148, 178, 208, 236];
  for (const r of rings) {
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const x = Math.round(town.centerX + Math.cos(ang) * r);
      const y = Math.round(town.centerY + Math.sin(ang) * r);
      if (canPlaceCityStructure(sim, side, type, x, y).ok) return { x, y };
    }
  }
  return null;
}

/**
 * Tiruan IndexedDB minimal di node — hanya permukaan yang dipakai
 * replayStore.ts (open + onupgradeneeded, transaction, put/get/getAll/
 * delete/clear, request onsuccess/onerror, tx oncomplete). Bukan tiruan
 * umum; kalau replayStore memakai API baru, tiruan ini harus ikut.
 */
function installFakeIndexedDB(opts: { quotaBytes?: number } = {}): void {
  const stores = new Map<string, Map<string, Record<string, unknown>>>();
  let used = 0;
  const fakeIndexedDB = {
    open(_name: string, _version: number) {
      const req = {} as {
        result: unknown;
        onupgradeneeded: (() => void) | null;
        onsuccess: (() => void) | null;
        onerror: (() => void) | null;
        onblocked: (() => void) | null;
        error: unknown;
      };
      req.onupgradeneeded = null;
      req.onsuccess = null;
      req.onerror = null;
      req.onblocked = null;
      setTimeout(() => {
        const db = {
          objectStoreNames: { contains: (n: string) => stores.has(n) },
          createObjectStore: (n: string, _o: unknown) => {
            if (!stores.has(n)) stores.set(n, new Map());
          },
          transaction: (_names: string[], _mode: string) => {
            const tx = {
              oncomplete: null as (() => void) | null,
              onerror: null as (() => void) | null,
              onabort: null as (() => void) | null,
              error: null as unknown,
              objectStore: (name: string) => {
                if (!stores.has(name)) stores.set(name, new Map());
                const map = stores.get(name)!;
                const mkReq = (result: unknown, err?: unknown) => {
                  const r = {
                    result,
                    error: err ?? null,
                    onsuccess: null as (() => void) | null,
                    onerror: null as (() => void) | null,
                  };
                  setTimeout(() => {
                    if (err) {
                      r.onerror?.();
                      tx.onerror?.();
                    } else {
                      r.onsuccess?.();
                      setTimeout(() => tx.oncomplete?.(), 0);
                    }
                  }, 0);
                  return r;
                };
                return {
                  put: (rec: Record<string, unknown>) => {
                    const key = String(rec.id);
                    const data = rec.data as { byteLength?: number } | undefined;
                    const size = data?.byteLength ?? JSON.stringify(rec).length;
                    if (opts.quotaBytes !== undefined && used + size > opts.quotaBytes) {
                      const e = new Error('QuotaExceededError: IndexedDB penuh');
                      e.name = 'QuotaExceededError';
                      return mkReq(undefined, e);
                    }
                    const prevSize = (map.get(key)?.data as { byteLength?: number } | undefined)?.byteLength ?? 0;
                    used += size - prevSize;
                    map.set(key, rec);
                    return mkReq(key);
                  },
                  get: (key: string) => mkReq(map.get(key)),
                  getAll: () => mkReq([...map.values()]),
                  delete: (key: string) => {
                    const prevSize = (map.get(key)?.data as { byteLength?: number } | undefined)?.byteLength ?? 0;
                    used -= prevSize;
                    map.delete(key);
                    return mkReq(undefined);
                  },
                  clear: () => {
                    map.clear();
                    used = 0;
                    return mkReq(undefined);
                  },
                };
              },
            };
            return tx;
          },
          close: () => {},
        };
        req.result = db;
        if (!stores.has('replays')) {
          req.onupgradeneeded?.();
        }
        req.onsuccess?.();
      }, 0);
      return req;
    },
  };
  (globalThis as unknown as { indexedDB: unknown }).indexedDB = fakeIndexedDB;
}

async function main(): Promise<void> {
  console.log('== record-replay-harness == (SIM_SECONDS=' + SIM_SECONDS + ')');
  const map = generateSkirmishMap('BATTLEVID-DEMO', 'river_valley', 'three_kingdoms', { playerSidePos: 'left' });
  const sim = createInitialSiegeSimulation(map, 'attacker', '#3b82f6', '#ef4444', undefined, 'clear', 'noon', 'normal', 'three_kingdoms');
  console.log('sim awal: soldiers=' + sim.soldiers.length + ' squads=' + sim.squads.length + ' structures=' + sim.structures.length);

  const r1 = recruitSkirmishSquad(sim, 'attacker', 'spearman', 'attack');
  const r2 = recruitSkirmishSquad(sim, 'attacker', 'archer', 'attack');
  const r3 = recruitSkirmishSquad(sim, 'defender', 'spearman', 'defend');
  console.log('recruit: ' + JSON.stringify([r1.ok, r2.ok, r3.ok]));
  check(r1.ok && r2.ok && r3.ok, 'rekrut 3 squad berhasil');

  // Dana demo (harness saja, bukan ubahan engine): rekrut 3 squad memakan
  // 360 gold dari 520 awal, jadi tanpa ini Rumah (260 gold) baru kebeli
  // di t~26 saat ekonomi terkumpul — itu perilaku engine yang benar,
  // bukan bug. Dengan dana demo, Rumah bisa dibangun di t=2 seperti
  // yang dimaksud skenario ini.
  sim.playerEconomy.gold = 3000;
  sim.playerEconomy.grain = 3000;

  const recorder = new BattleRecorder();
  // Tema aktif saat REC (yang akan diteruskan SiegeBattleView dari prop
  // voxelThemeId): sim ini three_kingdoms -> romance_3_kingdom.
  recorder.start(sim, map.id, 'romance_3_kingdom');

  const DT = 1 / 60;
  const STEPS = SIM_SECONDS * 60;
  let housePlacedAt = -1;
  let paddyPlacedAt = -1;
  let nextHouseRetry = 2;
  let nextPaddyRetry = 15;
  const tryPlace = (type: CityBuildType, at: number): number => {
    const spot = findBuildSpot(sim, 'attacker', type);
    if (!spot) {
      console.log('  !! t=' + at.toFixed(1) + ' ' + type + ': tidak ada titik bangun valid');
      return -1;
    }
    const res = placeCityStructure(sim, 'attacker', type, spot.x, spot.y);
    if (!res.ok) console.log('  !! t=' + at.toFixed(1) + ' ' + type + ': place gagal reason=' + res.reason);
    return res.ok ? at : -1;
  };
  for (let step = 0; step < STEPS; step++) {
    const t = sim.timeAccumulator;
    if (housePlacedAt < 0 && t >= nextHouseRetry) {
      housePlacedAt = tryPlace('house', t);
      nextHouseRetry = t + 1;
    }
    if (t >= 5 && t - DT < 5) launchRallyWave(sim);
    if (paddyPlacedAt < 0 && t >= nextPaddyRetry) {
      paddyPlacedAt = tryPlace('rice_paddy', t);
      nextPaddyRetry = t + 1;
    }
    stepSiegeSimulation(sim, DT);
    recorder.maybeSnapshot(sim);
  }
  const replay = recorder.stop();
  check(replay !== null, 'recorder.stop() mengembalikan replay');
  if (!replay) return;
  console.log('rekaman: snapshots=' + replay.snapshots.length + ' durasi=' + replay.header.duration.toFixed(2) + ' dtk events=' + replay.events.length);
  check(replay.header.version === BATTLE_REPLAY_VERSION, 'header version v' + BATTLE_REPLAY_VERSION);
  check(replay.header.themeId === 'romance_3_kingdom', 'header.themeId tersimpan saat REC = romance_3_kingdom (bukan ditebak dari battleTheme)');
  check(replay.header.keyframeEvery === BATTLE_REPLAY_KEYFRAME_EVERY, 'header keyframeEvery=' + BATTLE_REPLAY_KEYFRAME_EVERY);
  check(replay.snapshots.length >= SIM_SECONDS * 10 - 20 && replay.snapshots.length <= SIM_SECONDS * 10 + 20, 'snapshot ~10/dtk x ' + SIM_SECONDS + ' dtk (dapat ' + replay.snapshots.length + ')');
  check(Math.abs(replay.header.duration - SIM_SECONDS) < 1, 'durasi replay ~' + SIM_SECONDS + ' dtk');

  // --- Bentuk v2: keyframe tiap 50, delta di antaranya, eco 1 Hz ---
  const s0 = replay.snapshots[0];
  const s1 = replay.snapshots[1];
  const s10 = replay.snapshots[10];
  const s50 = replay.snapshots[50];
  check(s0.k === 1 && Array.isArray(s0.s) && s0.s.length > 0, 'snapshot 0 = keyframe penuh (' + (s0.s?.length ?? 0) + ' soldier)');
  check(s1.k === undefined && Array.isArray(s1.d), 'snapshot 1 = delta (d=' + (s1.d?.length ?? 0) + ' baris)');
  check(s1.eco === undefined && s1.q === undefined, 'snapshot 1 tanpa eco/squad (1 Hz)');
  check(s10.eco !== undefined && s10.q !== undefined, 'snapshot 10 membawa eco/squad (1 Hz)');
  check(s50.k === 1 && Array.isArray(s50.s), 'snapshot 50 = keyframe berikutnya');
  check(!('tick' in s0), 'snapshot v2 tanpa field tick');
  const keyframes = replay.snapshots.filter((s) => s.k === 1).length;
  const expectKf = Math.floor((replay.snapshots.length - 1) / BATTLE_REPLAY_KEYFRAME_EVERY) + 1;
  check(keyframes === expectKf, 'jumlah keyframe ' + keyframes + ' (harap ' + expectKf + ')');
  // Koordinat keyframe integer (x10), bukan float v1.
  check(s0.s!.every((row) => Number.isInteger(row[4]) && Number.isInteger(row[5])), 'koordinat keyframe integer x10');

  // --- Bangunan yang dibangun di tengah battle ---
  const player = new ReplayPlayer(replay);
  const frameAt1 = player.sample(1);
  const frameAtEnd = player.sample(Math.min(39, replay.header.duration - 1));
  check(!!frameAt1 && !!frameAtEnd, 'sample t=1 dan t=akhir ada');
  const houseEarly = frameAt1!.structures.filter((s) => s.isExtraBuilt);
  const houseLate = frameAtEnd!.structures.filter((s) => s.isExtraBuilt);
  console.log('bangunan extra: t=1 -> ' + houseEarly.length + ', t=akhir -> ' + houseLate.length + ' (ditempatkan Rumah t=' + housePlacedAt.toFixed(2) + ', Sawah t=' + paddyPlacedAt.toFixed(2) + ')');
  check(houseEarly.length === 0, 'belum ada bangunan extra di t=1 (sebelum dibangun)');
  check(houseLate.length >= 2, 'bangunan extra muncul di akhir (Rumah + Sawah)');
  const house = houseLate.find((s) => s.type === 'house');
  check(!!house, 'Rumah hasil bangun pemain ada di replay akhir');
  console.log('Rumah: hp=' + house!.hp + '/' + house!.maxHp + ' under=' + house!.underConstruction + ' prog=' + house!.buildProgress.toFixed(2));
  check(!house!.underConstruction && house!.buildProgress >= 1, 'Rumah selesai dibangun (10 dtk) sebelum akhir');
  const paddy = houseLate.find((s) => s.type === 'rice_paddy');
  if (paddy) console.log('Sawah: hp=' + paddy.hp + ' under=' + paddy.underConstruction + ' prog=' + paddy.buildProgress.toFixed(2));
  const buildStart = replay.events.filter((e) => e.kind === 'build_start');
  const buildDone = replay.events.filter((e) => e.kind === 'build_done');
  console.log('events: build_start=' + buildStart.length + ' build_done=' + buildDone.length + ' total=' + replay.events.length);
  check(buildStart.length >= 1, 'event build_start tercatat');
  check(buildDone.length >= 1, 'event build_done tercatat (Rumah selesai)');
  check(buildStart[0].t >= 1.9 && buildStart[0].t <= 3.5, 'build_start Rumah di waktu yang benar (t=' + buildStart[0].t.toFixed(2) + ')');
  const paddyDone = buildDone.filter((e) => e.text.indexOf('Sawah') >= 0);
  check(paddyDone.length >= 1, 'event build_done Sawah tercatat');
  check(buildDone.length >= 2, 'build_done Rumah + Sawah tercatat');

  // --- Interpolasi: posisi soldier di tengah dua snapshot harus di antaranya ---
  const tMid = 10.05;
  const fMid = player.sample(tMid);
  const f10 = player.sample(10.0);
  const f11 = player.sample(10.1);
  check(!!fMid && !!f10 && !!f11, 'sample interpolasi tersedia');
  const sMid = fMid!.soldiers[0];
  const sA = f10!.soldiers.find((s) => s.id === sMid.id);
  const sB = f11!.soldiers.find((s) => s.id === sMid.id);
  if (sA && sB) {
    const betweenX = sMid.x >= Math.min(sA.x, sB.x) - 0.01 && sMid.x <= Math.max(sA.x, sB.x) + 0.01;
    const betweenY = sMid.y >= Math.min(sA.y, sB.y) - 0.01 && sMid.y <= Math.max(sA.y, sB.y) + 0.01;
    check(betweenX && betweenY, 'posisi soldier t=10.05 di antara t=10.0 dan t=10.1 (x=' + sMid.x.toFixed(1) + ' di [' + Math.min(sA.x, sB.x).toFixed(1) + '..' + Math.max(sA.x, sB.x).toFixed(1) + '])');
  } else {
    console.log('  (skip cek interpolasi: soldier pertama tidak ada di kedua snapshot pembanding)');
  }
  // Scrub mundur + lompat jauh harus memberi hasil sama (keyframe rebuild).
  const fwd = player.sample(30);
  player.sample(5);
  const back = player.sample(30);
  check(
    !!fwd && !!back && fwd.soldiers.length === back.soldiers.length,
    'scrub mundur ke t=30 memberi jumlah soldier sama (' + (fwd?.soldiers.length ?? 0) + ')',
  );
  if (fwd && back) {
    const a = fwd.soldiers[0];
    const b2 = back.soldiers.find((s) => s.id === a.id);
    check(!!b2 && Math.abs(a.x - b2.x) < 0.01 && Math.abs(a.y - b2.y) < 0.01, 'scrub mundur: posisi soldier t=30 identik');
  }
  // Jumlah soldier via sample (snapshot v2 tidak lagi membawa .s tiap frame).
  let maxSoldiers = 0;
  let sumSoldiers = 0;
  let nSamples = 0;
  for (let tt = 0; tt <= Math.floor(replay.header.duration); tt++) {
    const f = player.sample(tt);
    if (!f) continue;
    maxSoldiers = Math.max(maxSoldiers, f.soldiers.length);
    sumSoldiers += f.soldiers.length;
    nSamples++;
  }
  const avgSoldiers = sumSoldiers / Math.max(1, nSamples);
  console.log('soldiers (via sample tiap detik): maks=' + maxSoldiers + ' rata-rata=' + avgSoldiers.toFixed(1));

  // --- Round-trip JSON + validasi ---
  const json = serializeReplay(replay);
  const parsed = parseReplayJson(json);
  check(parsed.ok, 'parseReplayJson(serializeReplay) ok');
  if (parsed.ok) {
    check(parsed.replay.snapshots.length === replay.snapshots.length, 'snapshot utuh setelah round-trip');
    const v = validateReplay(JSON.parse(json) as unknown);
    check(v.ok, 'validateReplay ok');
  }

  // --- Gzip dua arah (node:zlib <-> CompressionStream library) ---
  const gzipped = await serializeReplayGzipped(replay);
  check(gzipped[0] === 0x1f && gzipped[1] === 0x8b, 'serializeReplayGzipped menghasilkan magic gzip');
  const gunzippedByNode = zlib.gunzipSync(Buffer.from(gzipped)).toString('utf8');
  check(gunzippedByNode === json, 'zlib.gunzipSync(serializeReplayGzipped) == JSON asli');
  const gzByNode = zlib.gzipSync(Buffer.from(json));
  const parsedGz = await parseReplayBytes(new Uint8Array(gzByNode));
  check(parsedGz.ok, 'parseReplayBytes(zlib.gzipSync(JSON)) ok');
  if (parsedGz.ok) {
    check(parsedGz.replay.snapshots.length === replay.snapshots.length, 'snapshot utuh setelah round-trip gzip (node->lib)');
  }
  const parsedLibGz = await parseReplayBytes(gzipped);
  check(parsedLibGz.ok, 'parseReplayBytes(serializeReplayGzipped) ok');
  const parsedPlain = await parseReplayBytes(new TextEncoder().encode(json));
  check(parsedPlain.ok, 'parseReplayBytes(JSON polos) ok');

  // --- File v1 LAMA tetap bisa dibuka (fixture bentuk v1 asli) ---
  // Bangun v1 dari player v2: 5 detik pertama, semua soldier tiap snapshot,
  // koordinat float 1 desimal, ada tick, eco/squad tiap snapshot.
  const v1Snaps: BattleReplayV1['snapshots'] = [];
  for (let i = 0; i < 50; i++) {
    const tt = i / 10;
    const fr = player.sample(tt);
    if (!fr) continue;
    v1Snaps.push({
      t: Math.round(tt * 100) / 100,
      tick: i * 6,
      s: fr.soldiers.map((s) => {
        const sqIdx = replay.header.squads.indexOf(s.squadId);
        const unitIdx = replay.header.units.indexOf(s.unitType);
        return [
          s.id,
          sqIdx < 0 ? 0 : sqIdx,
          s.side === 'attacker' ? 0 : s.side === 'defender' ? 1 : 2,
          unitIdx < 0 ? 0 : unitIdx,
          Math.round(s.x * 10) / 10,
          Math.round(s.y * 10) / 10,
          s.angle,
          ['idle', 'rest', 'attack', 'death'].indexOf(s.anim),
          s.hp,
        ] as [number, number, number, number, number, number, number, number, number];
      }),
      q: fr.squads.map((sq) => {
        const sqIdx = replay.header.squads.indexOf(sq.id);
        return [
          sqIdx < 0 ? 0 : sqIdx,
          Math.round(sq.x * 10) / 10,
          Math.round(sq.y * 10) / 10,
          sq.morale,
          0,
        ] as [number, number, number, number, number];
      }),
      p: fr.projectiles.map((pr) => [Math.round(pr.x * 10) / 10, Math.round(pr.y * 10) / 10, 0, 0] as [number, number, number, number]),
      st: [],
      eco: [
        fr.eco.playerGold,
        fr.eco.playerGrain,
        fr.eco.enemyGold,
        fr.eco.enemyGrain,
        fr.eco.playerKills,
        fr.eco.playerLosses,
        fr.eco.playerMorale,
        fr.eco.enemyMorale,
        fr.eco.playerPalaceHp,
        fr.eco.enemyPalaceHp,
      ] as [number, number, number, number, number, number, number, number, number, number],
    });
  }
  const v1Fixture: BattleReplayV1 = {
    header: { ...replay.header, version: 1 },
    snapshots: v1Snaps,
    events: replay.events,
    annotations: [],
  };
  const v1Parsed = parseReplayJson(JSON.stringify(v1Fixture));
  check(v1Parsed.ok, 'file v1 lama (fixture) tetap bisa dibuka');
  if (v1Parsed.ok) {
    check(v1Parsed.replay.header.version === BATTLE_REPLAY_VERSION, 'v1 dinormalisasi ke v' + BATTLE_REPLAY_VERSION + ' di memori');
    const v1Player = new ReplayPlayer(v1Parsed.replay);
    const v1Frame = v1Player.sample(2.5);
    const v2Frame = player.sample(2.5);
    check(!!v1Frame && !!v2Frame, 'v1 ternormalisasi bisa di-sample');
    check(v1Frame!.soldiers.length === v2Frame!.soldiers.length, 'v1: jumlah soldier t=2.5 sama dengan v2 (' + v2Frame!.soldiers.length + ')');
    const a1 = v1Frame!.soldiers[0];
    const a2 = v2Frame!.soldiers.find((s) => s.id === a1.id);
    check(!!a2 && Math.abs(a1.x - a2.x) < 0.2 && Math.abs(a1.y - a2.y) < 0.2, 'v1: posisi soldier t=2.5 sama (dx<0,2)');
    const bad = validateReplay({ header: { version: 99 }, snapshots: [], events: [] });
    check(!bad.ok, 'versi 99 tetap ditolak');
  }

  // --- Anotasi: menempel ke soldier yang benar di waktu yang benar ---
  const frame20 = player.sample(20);
  const target = frame20!.soldiers[0];
  check(!!target, 'ada soldier hidup di t=20 untuk anotasi demo');
  const demo: ReplayAnnotation = {
    id: 'demo-1',
    soldierId: target!.id,
    startT: 15,
    endT: 20,
    text: 'Contoh anotasi: prajurit ini maju menyerang.',
    kind: 'balloon',
    voiceSrc: null,
  };
  replay.annotations.push(demo);
  const activeAt17 = replay.annotations.filter((a) => a.startT <= 17 && 17 <= a.endT && a.soldierId === target!.id);
  const activeAt25 = replay.annotations.filter((a) => a.startT <= 25 && 25 <= a.endT && a.soldierId === target!.id);
  check(activeAt17.length === 1, 'anotasi aktif di t=17 untuk soldier ' + target!.id);
  check(activeAt25.length === 0, 'anotasi tidak aktif lagi di t=25 (di luar 15-20)');
  const sample17 = player.sample(17);
  check(sample17!.soldiers.some((s) => s.id === target!.id), 'soldier anotasi masih ada di frame t=17');

  // --- REGRESI offset REC (bug 19 Des 2026, dilaporkan Ryan) ---
  // Skenario: battle sudah jalan 10 dtk (pasukan sudah bergerak), BARU
  // tekan REC, rekam 10 dtk. Yang benar: snapshot pertama t=0, durasi
  // ~10 dtk, sample(5) sudah bergerak jauh dari sample(0) dan sama
  // dengan posisi live di REC+5. Yang salah (dulu): snapshot pertama
  // t=10 (waktu absolut battle), durasi ~20, sample(0..10) beku.
  {
    const map2 = generateSkirmishMap('OFFSET-REGRESI', 'river_valley', 'three_kingdoms', { playerSidePos: 'left' });
    const sim2: any = createInitialSiegeSimulation(map2, 'attacker', '#3b82f6', '#ef4444', undefined, 'clear', 'noon', 'normal', 'three_kingdoms');
    recruitSkirmishSquad(sim2, 'attacker', 'spearman', 'attack');
    recruitSkirmishSquad(sim2, 'attacker', 'archer', 'attack');
    recruitSkirmishSquad(sim2, 'defender', 'spearman', 'defend');
    sim2.playerEconomy.gold = 3000;
    sim2.playerEconomy.grain = 3000;
    let rallied2 = false;
    for (let i = 0; i < 10 * 60; i++) {
      if (!rallied2 && sim2.timeAccumulator >= 2) {
        launchRallyWave(sim2);
        rallied2 = true;
      }
      stepSiegeSimulation(sim2, DT);
    }
    console.log('regresi offset: battle t saat REC ditekan = ' + sim2.timeAccumulator.toFixed(2) + ' dtk');
    const liveAtRec2 = new Map<number, { x: number; y: number }>();
    for (const s of sim2.soldiers) if (s.alive) liveAtRec2.set(s.id, { x: s.wx, y: s.wy });
    const rec2 = new BattleRecorder();
    // Sengaja diteruskan 'perang_majapahit' walau sim2 three_kingdoms: membuktikan
    // recorder menyimpan nilai yang diteruskan caller APA ADANYA (tema aktif saat
    // REC), bukan menurunkannya dari battleTheme.
    rec2.start(sim2, map2.id, 'perang_majapahit');
    const liveAtRecPlus5 = new Map<number, { x: number; y: number }>();
    for (let i = 0; i < 10 * 60; i++) {
      stepSiegeSimulation(sim2, DT);
      rec2.maybeSnapshot(sim2);
      if (i === 5 * 60 - 1) {
        for (const s of sim2.soldiers) if (s.alive) liveAtRecPlus5.set(s.id, { x: s.wx, y: s.wy });
      }
    }
    const replay2 = rec2.stop();
    check(!!replay2, 'REC tengah battle: replay ada');
    check(replay2?.header.themeId === 'perang_majapahit', 'REC tengah battle: header.themeId = perang_majapahit walau battleTheme three_kingdoms');
    const replay2RoundTrip = replay2 ? validateReplay(JSON.parse(JSON.stringify(replay2))) : { ok: false as const };
    check(replay2RoundTrip.ok && replay2RoundTrip.replay.header.themeId === 'perang_majapahit', 'themeId bertahan lewat validateReplay (JSON round-trip)');
    const disp = (a: Map<number, { x: number; y: number }>, b: Map<number, { x: number; y: number }>): number => {
      let sum = 0;
      let n = 0;
      for (const [id, pa] of a) {
        const pb = b.get(id);
        if (!pb) continue;
        sum += Math.hypot(pb.x - pa.x, pb.y - pa.y);
        n++;
      }
      return n ? sum / n : 0;
    };
    const posOf = (fr: ReturnType<ReplayPlayer['sample']>): Map<number, { x: number; y: number }> => {
      const m = new Map<number, { x: number; y: number }>();
      for (const s of fr?.soldiers ?? []) m.set(s.id, { x: s.x, y: s.y });
      return m;
    };
    console.log(
      'regresi offset: snapshot pertama t=' + replay2!.snapshots[0].t +
        ' durasi=' + replay2!.header.duration.toFixed(2) +
        ' snapshots=' + replay2!.snapshots.length,
    );
    check(Math.abs(replay2!.snapshots[0].t) < 0.01, 'REC tengah battle: snapshot pertama t=0 (bukan waktu absolut battle)');
    check(Math.abs(replay2!.header.duration - 10) < 1, 'REC tengah battle: durasi ~10 dtk (panjang rekaman, bukan waktu battle)');
    const player2 = new ReplayPlayer(replay2!);
    const dRec5 = disp(posOf(player2.sample(0)), posOf(player2.sample(5)));
    const dLive5 = disp(liveAtRec2, liveAtRecPlus5);
    console.log('regresi offset: replay sample(0)->(5) mean=' + dRec5.toFixed(1) + ' vs live REC->REC+5 mean=' + dLive5.toFixed(1));
    check(dRec5 > 5, 'REC tengah battle: sample(5) sudah bergerak dari sample(0) (mean=' + dRec5.toFixed(1) + ')');
    check(disp(posOf(player2.sample(0)), liveAtRec2) < 1, 'REC tengah battle: sample(0) = posisi live saat REC');
    check(disp(posOf(player2.sample(5)), liveAtRecPlus5) < 1, 'REC tengah battle: sample(5) = posisi live REC+5');
    // Rekaman LAMA (absolut, dibuat sebelum perbaikan): geser +60 dtk,
    // lalu load lewat validateReplay — harus otomatis rebase ke t=0
    // dan langsung bergerak, tanpa perlu direkam ulang.
    const oldStyle = JSON.parse(JSON.stringify(replay2)) as BattleReplay;
    for (const s of oldStyle.snapshots) s.t = Math.round((s.t + 60) * 100) / 100;
    for (const e of oldStyle.events) e.t = Math.round((e.t + 60) * 100) / 100;
    oldStyle.header.duration = Math.round((oldStyle.header.duration + 60) * 100) / 100;
    const rebased = validateReplay(oldStyle);
    check(rebased.ok, 'rekaman lama absolut: validateReplay ok');
    if (rebased.ok) {
      check(Math.abs(rebased.replay.snapshots[0].t) < 0.01, 'rekaman lama absolut: snapshot pertama di-rebase ke t=0');
      check(Math.abs(rebased.replay.header.duration - 10) < 1, 'rekaman lama absolut: durasi di-rebase ke ~10 dtk');
      const playerOld = new ReplayPlayer(rebased.replay);
      const dOld5 = disp(posOf(playerOld.sample(0)), posOf(playerOld.sample(5)));
      console.log('regresi offset: rekaman lama di-rebase, sample(0)->(5) mean=' + dOld5.toFixed(1));
      check(dOld5 > 5, 'rekaman lama absolut: setelah rebase, sample(5) sudah bergerak');
    }
  }

  // --- Ukuran v2 vs gzip ---
  const bytes = estimateReplayBytes(replay);
  const bytesPerSec = bytes / replay.header.duration;
  const gzBytes = (await serializeReplayGzipped(replay)).byteLength;
  const gzPerSec = gzBytes / replay.header.duration;
  check(bytesPerSec > 0 && gzPerSec > 0, 'ukuran replay v2 + gzip terukur');
  console.log('ukuran v2 JSON: ' + bytes + ' byte utk ' + replay.header.duration.toFixed(1) + ' dtk = ' + Math.round(bytesPerSec) + ' byte/dtk');
  console.log('ukuran v2 gzip: ' + gzBytes + ' byte = ' + Math.round(gzPerSec) + ' byte/dtk (' + Math.round((100 * gzBytes) / bytes) + '% dari JSON)');
  console.log('ekstrapolasi JSON 180 dtk (3 mnt): ~' + Math.round(bytesPerSec * 180 / 1024) + ' KB; gzip: ~' + Math.round(gzPerSec * 180 / 1024) + ' KB');
  console.log('ekstrapolasi gzip 600 dtk (10 mnt): ~' + Math.round(gzPerSec * 600 / 1024) + ' KB');
  console.log(
    'muat di localStorage lama (~4 MB): JSON ' +
      replayMinutesThatFit(bytesPerSec, BATTLE_REPLAY_MAX_LOCALSTORAGE_BYTES) +
      ' mnt, gzip ' +
      replayMinutesThatFit(gzPerSec, BATTLE_REPLAY_MAX_LOCALSTORAGE_BYTES) +
      ' mnt (IndexedDB: ratusan MB, bukan batas ini)',
  );

  // --- saveReplaySmart: tanpa IndexedDB (node polos) -> Unduh file ---
  let downloadCalls = 0;
  const noIdb = await saveReplaySmart(replay, () => {
    downloadCalls++;
  });
  check(noIdb.outcome === 'downloaded', 'tanpa IndexedDB -> jalur unduh (outcome=' + noIdb.outcome + ')');
  check(downloadCalls === 1, 'unduh dipicu tepat 1x');
  check(noIdb.message.indexOf('IndexedDB') >= 0 && noIdb.message.indexOf('diunduh') >= 0, 'pesan tanpa-IDB jelas: ' + noIdb.message);

  // --- IndexedDB (tiruan): simpan / list / muat / hapus / hapus semua ---
  installFakeIndexedDB();
  const idbSaved = await saveReplayToIndexedDB(replay);
  check(idbSaved.ok, 'saveReplayToIndexedDB ok');
  if (idbSaved.ok) {
    check(idbSaved.storedBytes === gzBytes, 'storedBytes == ukuran gzip (' + idbSaved.storedBytes + ')');
    const smart = await saveReplaySmart(replay, () => {
      downloadCalls++;
    });
    check(smart.outcome === 'saved', 'saveReplaySmart dengan IndexedDB -> tersimpan (outcome=' + smart.outcome + ')');
    check(downloadCalls === 1, 'tidak ada unduh tambahan saat IndexedDB jalan');
    check(smart.message.indexOf('IndexedDB') >= 0 && smart.message.indexOf('/battlevid') >= 0, 'pesan tersimpan jelas: ' + smart.message);
    const listed = await listReplaysFromIndexedDB();
    check(listed.ok && listed.items.length === 2, 'list: 2 replay tersimpan (langsung + via saveReplaySmart)');
    if (listed.ok) {
      const meta = listed.items[0];
      console.log('  list[0]: ' + meta.name + ' · ' + formatReplayTime(meta.duration) + ' · ' + formatReplayBytes(meta.bytes));
      const loaded = await loadReplayFromIndexedDB(meta.id);
      check(loaded.ok, 'loadReplayFromIndexedDB ok');
      if (loaded.ok) {
        check(loaded.replay.snapshots.length === replay.snapshots.length, 'snapshot utuh setelah IndexedDB round-trip');
        const lp = new ReplayPlayer(loaded.replay);
        const lf = lp.sample(10.05);
        check(!!lf && lf.soldiers.length > 0, 'replay dari IndexedDB bisa di-sample');
      }
      const del = await deleteReplayFromIndexedDB(meta.id);
      check(del.ok, 'deleteReplayFromIndexedDB ok');
      const listed2 = await listReplaysFromIndexedDB();
      check(listed2.ok && listed2.items.length === 1, 'list setelah hapus: 1 tersisa');
      const cleared = await clearAllReplaysFromIndexedDB();
      check(cleared.ok && cleared.cleared === 1, 'clearAll menghapus 1 replay tersisa');
      const listed3 = await listReplaysFromIndexedDB();
      check(listed3.ok && listed3.items.length === 0, 'list kosong setelah hapus semua');
      const missing = await loadReplayFromIndexedDB('tidak-ada');
      check(!missing.ok, 'muat id yang tidak ada ditolak dengan aman');
    }
  }

  // --- Kuota IndexedDB penuh -> fallback Unduh file (bukan crash) ---
  installFakeIndexedDB({ quotaBytes: 1000 });
  let quotaDownloads = 0;
  const quotaRes = await saveReplaySmart(replay, () => {
    quotaDownloads++;
  });
  check(quotaRes.outcome === 'downloaded', 'kuota penuh -> jalur unduh (outcome=' + quotaRes.outcome + ')');
  check(quotaDownloads === 1, 'unduh dipicu 1x saat kuota penuh');
  check(quotaRes.message.indexOf('penuh') >= 0 || quotaRes.message.indexOf('IndexedDB') >= 0, 'pesan kuota penuh jelas: ' + quotaRes.message);

  // --- formatReplayBytes (desimal, seperti angka Ryan) ---
  check(formatReplayBytes(850) === '850 B', 'format 850 B');
  check(formatReplayBytes(39307) === '39 KB', 'format 39 KB');
  check(formatReplayBytes(1572297) === '1,57 MB', 'format 1,57 MB (' + formatReplayBytes(1572297) + ')');
  check(formatReplayBytes(6910260) === '6,91 MB', 'format 6,91 MB (' + formatReplayBytes(6910260) + ')');

  if (SIM_SECONDS === 40) {
    writeFileSync(SAMPLE_PATH, serializeReplay(replay));
    console.log('sample ditulis: ' + SAMPLE_PATH + ' (' + bytes + ' byte JSON v2)');
  } else {
    console.log('SIM_SECONDS != 40: sample tidak ditimpa (hanya pengukuran ' + SIM_SECONDS + ' dtk).');
  }
  console.log('HARNESS LULUS');
}

main().catch((e) => fail('exception: ' + (e instanceof Error ? e.stack ?? e.message : String(e))));
