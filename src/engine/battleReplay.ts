// battleReplay.ts — Mode Rekam + Replay Video untuk battle2.
//
// Format file: `.battlereplay.json` v2 (satu file JSON, gzip saat diunduh /
// disimpan ke IndexedDB). v1 tetap bisa dibuka (dinormalisasi ke v2 saat
// load — lihat normalizeV1ToV2); JANGAN ubah arti field v1.
//
// Desain hemat ukuran v2 (diukur dari sample 40 dtk, 117 soldier/snapshot):
// - v1 menyimpan SEMUA soldier tiap 0,1 dtk: ~39 KB/detik. Pengukuran nyata:
//   98,5% soldier bergerak tiap snapshot, jadi "hanya yang berubah" saja
//   TIDAK cukup — yang menang adalah delta kecil + kuantisasi integer:
// - Keyframe penuh hanya tiap 5 detik (50 snapshot); di antaranya hanya
//   delta: [id, dx, dy, flags, dhp?, anim?, angle?] dengan dx/dy integer
//   persepuluh unit (gerak tipikal 0,5 unit/0,1 dtk = 5 persepuluh).
//   Soldier yang diam total (dx=dy=0, hp/anim/angle sama) tidak muncul.
//   Soldier baru -> baris penuh di `b`; yang gugur -> id di `dead`.
// - Koordinat keyframe integer x10 (x=123,4 -> 1234): presisi sama dengan
//   v1 (1 desimal), tapi 1 karakter lebih pendek per koordinat di JSON.
// - Squad + ekonomi hanya 1 Hz (tiap 10 snapshot); pemutar carry-forward.
//   Proyektil + delta struktur tetap tiap snapshot (sudah delta di v1).
// - `tick` per snapshot dihapus (tidak dipakai pemutar).
// - Hasil ukur (harness, replay yang sama): v1 ~39 KB/dtk, v2 JSON ~14 KB/dtk,
//   v2 + gzip ~4-5 KB/dtk. File unduh selalu gzip (.battlereplay.json.gz).
// - Bayangan / renderer TIDAK disentuh file ini: replay hanya data.
// - Penyimpanan: IndexedDB (lihat ./replayStore.ts) — kapasitas ratusan MB,
//   bukan batas ~4 MB localStorage. saveReplaySmart() menyimpan ke IndexedDB;
//   kalau IndexedDB tidak tersedia / penuh / ditolak, fallback Unduh file
//   gzip + pesan Bahasa Indonesia (tidak pernah error mentah). localStorage
//   hanya menyimpan id replay terakhir (penanda kecil), BUKAN isi replay.
// - Satu origin: battle2 dan battlevid sama-sama di :3000 (battlevid di
//   /battlevid) — jadi IndexedDB bisa dibaca bersama. Jalur Unduh -> Pilih
//   file tetap ada sebagai cadangan / pindah perangkat.
//
// Dipakai oleh:
// - battle2 SiegeBattleView.tsx (perekam, via BattleRecorder)
// - battlevid (pemutar, via ReplayPlayer + sampleReplay)
// - scripts/record-replay-harness.ts (harness node, tanpa browser)

import type { SiegeSimulation, SquadAiMode } from './siegeEngine';
import type {
  BattleThemeId,
  FactionSide,
  SkirmishDifficulty,
  StructureType,
  TimeOfDay,
  UnitTypeId,
  WeatherType,
} from '../types/game';

export const BATTLE_REPLAY_VERSION = 2;
/** Keyframe penuh tiap N snapshot (50 snapshot = 5 detik pada 10 Hz). */
export const BATTLE_REPLAY_KEYFRAME_EVERY = 50;
/** Squad + ekonomi disimpan tiap N snapshot (10 snapshot = 1 Hz). */
export const BATTLE_REPLAY_ECO_EVERY = 10;
export const BATTLE_REPLAY_STORAGE_KEY = 'battle2_replay_last';
/** Penanda kecil di localStorage: id replay terakhir di IndexedDB. */
export const BATTLE_REPLAY_LAST_ID_KEY = 'battle2_replay_last_id';
export const BATTLE_REPLAY_SNAPSHOT_HZ = 10;
export const BATTLE_REPLAY_MAX_LOCALSTORAGE_BYTES = 4_000_000;
/**
 * LEGACY — localStorage bukan lagi penyimpanan utama (diganti IndexedDB,
 * lihat replayStore.ts). Konstanta ini dipertahankan untuk fungsi
 * saveReplayToLocalStorage / loadReplayFromLocalStorage (kompatibilitas)
 * dan untuk menghitung "berapa menit yang muat di localStorage" di UI.
 * Batas aman untuk mencoba localStorage: replay di bawah ini baru dicoba
 * disimpan; di atasnya langsung Unduh file (localStorage browser ~4 MB,
 * dan battle 3 menit v1 ~6,9 MB — pasti gagal kalau dipaksa).
 */
export const BATTLE_REPLAY_LOCALSTORAGE_SAFE_BYTES = 3_000_000;

export const REPLAY_SIDES: FactionSide[] = ['attacker', 'defender', 'faction_2', 'faction_3'];
export const REPLAY_ANIMS = ['idle', 'rest', 'attack', 'death'] as const;
export const REPLAY_PROJ_KINDS = ['arrow', 'fire_arrow', 'boulder', 'laser', 'plasma'] as const;

/** Label tampilan (hanya untuk teks event/marker, bukan data engine). */
export const REPLAY_STRUCTURE_LABELS: Record<string, string> = {
  house: 'Rumah',
  rice_paddy: 'Sawah',
  market: 'Pasar',
  palace: 'Istana',
  gatehouse: 'Gerbang',
  watchtower: 'Menara Pengawas',
  wall_h: 'Tembok',
  wall_v: 'Tembok',
  wall_corner: 'Sudut Tembok',
  barracks: 'Barak',
  granary: 'Lumbung',
  forge: 'Pandai Besi',
  bridge: 'Jembatan',
  palisade: 'Pagar',
  camp: 'Kamp',
  moat: 'Parit',
};

export function replayStructureLabel(type: string): string {
  return REPLAY_STRUCTURE_LABELS[type] ?? type;
}

export type ReplayAnnotationKind = 'text' | 'balloon' | 'voice';

export interface ReplayAnnotation {
  id: string;
  soldierId: number;
  startT: number;
  endT: number;
  text: string;
  kind: ReplayAnnotationKind;
  /** null di v1 untuk voice: tombol rekam suara baru placeholder. */
  voiceSrc: string | null;
  /** Skala ukuran teks bubble (0.5-2, default 1 bila tidak ada). Tahap A. */
  textScale?: number;
  /**
   * Warna TEKS anotasi (hex, mis. '#ffdd55'). Bila kosong, warna teks
   * mengikuti kind (balloon '#241b0e' di atas background '#fff8e7').
   * Tahap A.
   */
  color?: string;
  /**
   * Nama aktor yang tampil sebagai baris pertama bubble (bold).
   * Kosong = tidak tampil. Tahap A.
   */
  actorName?: string;
}

/** Batas clamp textScale anotasi. */
export const ANNOTATION_TEXT_SCALE_MIN = 0.5;
export const ANNOTATION_TEXT_SCALE_MAX = 2;
/** Panjang maksimum nama aktor (karakter, setelah trim). */
export const ANNOTATION_ACTOR_NAME_MAX = 40;

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

function normalizeAnnotationKind(kind: unknown): ReplayAnnotationKind {
  return kind === 'text' || kind === 'balloon' || kind === 'voice' ? kind : 'text';
}

/**
 * Normalisasi SATU anotasi dari data mentah (file replay / file edit).
 * Murni — dipakai validateReplay + validateEditFile supaya file lama
 * (tanpa textScale/color/actorName) tetap valid, dan nilai baru yang
 * tidak sah dibuang/di-clamp, bukan membuat seluruh file ditolak.
 * Mengembalikan null bila anotasi tidak bisa dipakai (bukan object,
 * id kosong, soldierId/startT/endT bukan angka finite, atau
 * endT < startT). kind yang tidak dikenal jatuh ke 'text'.
 */
export function normalizeAnnotation(a: unknown): ReplayAnnotation | null {
  if (!a || typeof a !== 'object') return null;
  const r = a as Record<string, unknown>;
  if (typeof r.id !== 'string' || !r.id.trim()) return null;
  if (typeof r.soldierId !== 'number' || !Number.isFinite(r.soldierId)) return null;
  if (typeof r.startT !== 'number' || !Number.isFinite(r.startT) || r.startT < 0) return null;
  if (typeof r.endT !== 'number' || !Number.isFinite(r.endT) || r.endT < r.startT) return null;
  const ann: ReplayAnnotation = {
    id: r.id,
    soldierId: r.soldierId,
    startT: r.startT,
    endT: r.endT,
    text: typeof r.text === 'string' ? r.text : '',
    kind: normalizeAnnotationKind(r.kind),
    voiceSrc: typeof r.voiceSrc === 'string' ? r.voiceSrc : null,
  };
  if (typeof r.textScale === 'number' && Number.isFinite(r.textScale)) {
    ann.textScale = Math.min(
      ANNOTATION_TEXT_SCALE_MAX,
      Math.max(ANNOTATION_TEXT_SCALE_MIN, r.textScale),
    );
  }
  if (typeof r.color === 'string' && HEX_COLOR_RE.test(r.color)) {
    ann.color = r.color;
  }
  if (typeof r.actorName === 'string') {
    const name = r.actorName.trim().slice(0, ANNOTATION_ACTOR_NAME_MAX);
    if (name) ann.actorName = name;
  }
  return ann;
}

export type ReplayEventKind =
  | 'build_start'
  | 'build_done'
  | 'structure_destroyed'
  | 'first_blood'
  | 'victory'
  | 'info';

export interface ReplayEvent {
  t: number;
  kind: ReplayEventKind;
  text: string;
  tone: 'info' | 'alert' | 'victory';
  structureId?: string;
  side?: FactionSide;
}

/**
 * Satu soldier hidup di KEYFRAME, sebagai baris angka datar (hemat JSON):
 * [id, squadIdx, sideIdx, unitIdx, x10, y10, angle0-7, animIdx, hp]
 * x10/y10 = koordinat dikali 10 dan dibulatkan (presisi 0,1 unit, sama
 * seperti v1 — tapi sebagai integer, 1 karakter lebih pendek per koordinat).
 * squadIdx -> header.squads, unitIdx -> header.units,
 * sideIdx -> REPLAY_SIDES, animIdx -> REPLAY_ANIMS.
 */
export type ReplaySoldierRow = [number, number, number, number, number, number, number, number, number];

/**
 * Delta SATU soldier di frame non-keyframe:
 * [id, dx10, dy10, flags, dhp?, animIdx?, angle?]
 * dx10/dy10 = perubahan posisi dalam persepuluh unit (gerak tipikal
 * 0,5 unit/0,1 dtk = 5). flags bit 0 = hp berubah (berikutnya dhp =
 * hpBaru - hpLama), bit 1 = anim berubah (berikutnya animIdx), bit 2 =
 * angle berubah (berikutnya angle). Field opsional HANYA ada kalau bit-nya
 * menyala, dalam urutan dhp, animIdx, angle. Soldier yang tidak bergerak
 * dan tidak berubah (dx=dy=0, flags=0) TIDAK ditulis sama sekali.
 */
export type ReplaySoldierDeltaRow = [number, number, number, number, (number)?, (number)?, (number)?];

/** [squadIdx, centerX, centerY, morale, aiModeIdx] — aiModeIdx -> header.aiModes. */
export type ReplaySquadRow = [number, number, number, number, number];

/** [x, y, kindIdx, sideIdx] — kindIdx -> REPLAY_PROJ_KINDS. */
export type ReplayProjectileRow = [number, number, number, number];

/**
 * Delta struktur: [tag, baseIdx, hp, breached0/1, underConstruction0/1, buildProgress0-1]
 * tag 0 = update struktur yang sudah ada di baseline, tag 1 = pertama kali
 * terlihat (mis. bangunan baru hasil placeCityStructure). baseIdx menunjuk
 * ke header.structuresBase (baseline ikut membesar saat bangunan baru muncul).
 */
export type ReplayStructureDelta = [number, number, number, number, number, number];

export interface ReplayStructureBase {
  id: string;
  type: StructureType;
  x: number;
  y: number;
  angle: number;
  maxHp: number;
  ownerSide?: FactionSide;
  isExtraBuilt?: boolean;
}

export interface ReplaySnapshot {
  /** Detik game (sim.timeAccumulator), 2 desimal. */
  t: number;
  /**
   * Keyframe (k=1, tiap BATTLE_REPLAY_KEYFRAME_EVERY snapshot, termasuk
   * snapshot 0): `s` berisi SEMUA soldier hidup sebagai baris penuh.
   * Frame delta (tanpa k): `d` hanya soldier yang berubah, `b` soldier
   * baru (baris penuh), `dead` id soldier yang gugur sejak frame lalu.
   */
  k?: 1;
  /** Soldier hidup saja (keyframe saja). */
  s?: ReplaySoldierRow[];
  /** Delta soldier (frame non-keyframe saja). */
  d?: ReplaySoldierDeltaRow[];
  /** Soldier baru sejak frame lalu, baris penuh (frame non-keyframe saja). */
  b?: ReplaySoldierRow[];
  /** Id soldier yang gugur sejak frame lalu (frame non-keyframe saja). */
  dead?: number[];
  /**
   * Squad — hanya tiap BATTLE_REPLAY_ECO_EVERY snapshot (1 Hz); pemutar
   * memakai yang terakhir (carry-forward), tidak diinterpolasi.
   */
  q?: ReplaySquadRow[];
  p: ReplayProjectileRow[];
  /** Hanya struktur yang berubah sejak snapshot sebelumnya. */
  st: ReplayStructureDelta[];
  /**
   * Ekonomi — hanya tiap BATTLE_REPLAY_ECO_EVERY snapshot (1 Hz).
   * [goldPemain, grainPemain, goldMusuh, grainMusuh, killPemain,
   * lossPemain, moralPemain, moralMusuh, hpIstanaPemain, hpIstanaMusuh]
   */
  eco?: [number, number, number, number, number, number, number, number, number, number];
}

/**
 * Bentuk snapshot v1 (hanya untuk input normalizeV1ToV2 — file lama).
 * v1: semua soldier tiap snapshot, koordinat float 1 desimal, ada tick,
 * eco + squad tiap snapshot.
 */
export interface ReplaySnapshotV1 {
  t: number;
  tick: number;
  s: ReplaySoldierRow[];
  q: ReplaySquadRow[];
  p: ReplayProjectileRow[];
  st: ReplayStructureDelta[];
  eco: [number, number, number, number, number, number, number, number, number, number];
}

/** Bentuk file v1 utuh (hanya untuk input normalizeV1ToV2). */
export interface BattleReplayV1 {
  header: BattleReplayHeader;
  snapshots: ReplaySnapshotV1[];
  events: ReplayEvent[];
  annotations: ReplayAnnotation[];
}

export interface BattleReplayHeader {
  version: number;
  createdAt: string;
  battleTheme: BattleThemeId;
  /** ID tema voxel AKTIF saat REC ditekan (mis. 'romance_3_kingdom') —
   *  diisi SiegeBattleView dari prop voxelThemeId (tema yang dipakai game
   *  saat render, bukan tema aktif server yang bisa berubah sesudahnya).
   *  Opsional: replay lama (v1/v2 sebelum 20 Des 2026) tidak punya field ini
   *  dan battlevid menebaknya dari battleTheme. */
  themeId?: string;
  /** Multi-theme wars: tema voxel tamu per faksi (mis. attacker/defender/faction_2/faction_3). */
  sideThemeIds?: Partial<Record<FactionSide, string>>;
  /** Multi-theme wars: tema voxel per slot kota (urut sesuai map.battleSlots) untuk townPalettes. */
  townThemeIds?: Array<string | null>;
  mapId: string;
  mapSeed: string;
  weather: WeatherType;
  timeOfDay: TimeOfDay;
  difficulty: SkirmishDifficulty;
  snapshotHz: number;
  /** Tiap berapa snapshot ada keyframe penuh (v2; 50 = 5 detik). */
  keyframeEvery: number;
  duration: number;
  /** timeAccumulator battle saat REC ditekan (t=0 replay = saat ini). */
  recordedFromBattleTime?: number;
  tickCount: number;
  playerColor: string;
  enemyColor: string;
  worldSize: number;
  squads: string[];
  units: UnitTypeId[];
  anims: string[];
  aiModes: SquadAiMode[];
  structuresBase: ReplayStructureBase[];
}

export interface BattleReplay {
  header: BattleReplayHeader;
  snapshots: ReplaySnapshot[];
  events: ReplayEvent[];
  annotations: ReplayAnnotation[];
}

const round1 = (v: number): number => Math.round(v * 10) / 10;
const round2 = (v: number): number => Math.round(v * 100) / 100;

function sideIndex(side: FactionSide): number {
  const i = REPLAY_SIDES.indexOf(side);
  return i < 0 ? 0 : i;
}

function projKindIndex(kind: string): number {
  const i = (REPLAY_PROJ_KINDS as readonly string[]).indexOf(kind);
  return i < 0 ? 0 : i;
}

interface PrevStructState {
  hp: number;
  breached: boolean;
  under: boolean;
  prog: number;
}

interface PrevSoldierState {
  sq: number;
  side: number;
  unit: number;
  x10: number;
  y10: number;
  angle: number;
  anim: number;
  hp: number;
}

/**
 * Perekam battle. Dipanggil tiap frame dari game loop; snapshot hanya
 * diambil tiap 1/snapshotHz detik game (default 10 Hz) berdasarkan
 * sim.timeAccumulator — bukan wall-clock, jadi pause / speed 2x-3x
 * tidak merusak timeline replay.
 * Clock replay RELATIF: t=0 adalah saat REC ditekan (t0 =
 * sim.timeAccumulator saat start()). Dulu snapshot memakai waktu
 * absolut battle, jadi kalau REC ditekan di menit ke-1 battle, 60 detik
 * pertama replay beku di frame awal (sample(0..60) mengembalikan
 * snapshot pertama) dan prajurit baru bergerak setelah t=60 — bug offset
 * yang dilaporkan Ryan 19 Des 2026. Perbaikan: t relatif di sini +
 * rebaseReplayTimeline() saat load untuk rekaman lama yang absolut.
 */
export class BattleRecorder {
  private replay: BattleReplay | null = null;
  private lastSnapshotT = -1;
  private lastSnapshotTick = -1;
  private baseList: ReplayStructureBase[] = [];
  private baseIndex = new Map<string, number>();
  private prevStruct = new Map<string, PrevStructState>();
  /** State soldier snapshot lalu (koordinat integer x10) — sumber delta v2. */
  private prevSoldier = new Map<number, PrevSoldierState>();
  /** Nomor snapshot (0 = keyframe pertama); keyframe tiap KEYFRAME_EVERY. */
  private snapIndex = 0;
  /** timeAccumulator saat REC ditekan — t=0 replay. */
  private t0 = 0;
  private squadIndex = new Map<string, number>();
  private unitIndex = new Map<string, number>();
  private aiIndex = new Map<string, number>();
  private firstBloodDone = false;
  private victoryDone = false;
  private startWallMs = 0;

  get active(): boolean {
    return this.replay !== null;
  }

  get snapshotCount(): number {
    return this.replay ? this.replay.snapshots.length : 0;
  }

  get durationSec(): number {
    if (!this.replay || this.replay.snapshots.length === 0) return 0;
    return this.replay.snapshots[this.replay.snapshots.length - 1].t;
  }

  /** Perkiraan ukuran JSON sejauh ini (untuk peringatan localStorage). */
  get approxBytes(): number {
    if (!this.replay) return 0;
    return JSON.stringify(this.replay).length;
  }

  start(sim: SiegeSimulation, mapSeed: string, themeId?: string): void {
    this.baseList = [];
    this.baseIndex = new Map();
    this.prevStruct = new Map();
    this.squadIndex = new Map();
    this.unitIndex = new Map();
    this.aiIndex = new Map();
    this.firstBloodDone = false;
    this.victoryDone = false;
    this.startWallMs = Date.now();
    this.lastSnapshotT = -1;
    this.lastSnapshotTick = -1;
    this.prevSoldier = new Map();
    this.snapIndex = 0;
    this.t0 = sim.timeAccumulator;
    const mainTheme = themeId?.trim() ? themeId.trim() : undefined;
    const rawSideThemes = sim.sideThemeIds;
    let sideThemeIds: Partial<Record<FactionSide, string>> | undefined;
    if (rawSideThemes && typeof rawSideThemes === 'object') {
      const cleaned: Partial<Record<FactionSide, string>> = {};
      for (const side of REPLAY_SIDES) {
        const tid = rawSideThemes[side];
        if (typeof tid === 'string' && tid.trim() && tid.trim() !== mainTheme) {
          cleaned[side] = tid.trim();
        }
      }
      if (Object.keys(cleaned).length > 0) sideThemeIds = cleaned;
    }
    const rawSlots = sim.map.battleSlots;
    const townThemeIds =
      Array.isArray(rawSlots) && rawSlots.some((sl) => typeof sl?.themeId === 'string' && sl.themeId.trim())
        ? rawSlots.map((sl) => {
            const tid = typeof sl?.themeId === 'string' ? sl.themeId.trim() : '';
            return tid && tid !== mainTheme ? tid : null;
          })
        : undefined;
    const header: BattleReplayHeader = {
      version: BATTLE_REPLAY_VERSION,
      createdAt: new Date().toISOString(),
      battleTheme: sim.battleTheme,
      themeId: mainTheme,
      sideThemeIds,
      townThemeIds,
      mapId: sim.map.id,
      mapSeed,
      weather: sim.weather,
      timeOfDay: sim.timeOfDay,
      difficulty: sim.difficulty,
      snapshotHz: BATTLE_REPLAY_SNAPSHOT_HZ,
      keyframeEvery: BATTLE_REPLAY_KEYFRAME_EVERY,
      duration: 0,
      recordedFromBattleTime: sim.timeAccumulator,
      tickCount: 0,
      playerColor: sim.playerColor,
      enemyColor: sim.enemyColor,
      worldSize: sim.landscape.worldSize,
      squads: [],
      units: [],
      anims: [...REPLAY_ANIMS],
      aiModes: [],
      structuresBase: this.baseList,
    };
    this.replay = { header, snapshots: [], events: [], annotations: [] };
    // Snapshot awal (t=0): baseline struktur + posisi awal pasukan.
    this.takeSnapshot(sim, true);
  }

  /**
   * Dipanggil tiap frame game. Mengambil snapshot hanya kalau sudah
   * >= 1/snapshotHz detik game sejak snapshot terakhir.
   * Return true kalau snapshot baru diambil.
   */
  maybeSnapshot(sim: SiegeSimulation): boolean {
    if (!this.replay) return false;
    const interval = 1 / BATTLE_REPLAY_SNAPSHOT_HZ;
    if (this.lastSnapshotT < 0 || sim.timeAccumulator - this.lastSnapshotT >= interval - 1e-9) {
      this.takeSnapshot(sim, false);
      return true;
    }
    return false;
  }

  private squadIdx(id: string): number {
    let i = this.squadIndex.get(id);
    if (i === undefined) {
      i = this.squadIndex.size;
      this.squadIndex.set(id, i);
      this.replay?.header.squads.push(id);
    }
    return i;
  }

  private unitIdx(unit: UnitTypeId): number {
    let i = this.unitIndex.get(unit);
    if (i === undefined) {
      i = this.unitIndex.size;
      this.unitIndex.set(unit, i);
      this.replay?.header.units.push(unit);
    }
    return i;
  }

  private aiIdx(mode: SquadAiMode): number {
    let i = this.aiIndex.get(mode);
    if (i === undefined) {
      i = this.aiIndex.size;
      this.aiIndex.set(mode, i);
      this.replay?.header.aiModes.push(mode);
    }
    return i;
  }

  private takeSnapshot(sim: SiegeSimulation, isFirst: boolean): void {
    const replay = this.replay;
    if (!replay) return;
    const t = round2(Math.max(0, sim.timeAccumulator - this.t0));
    const isKey = this.snapIndex % BATTLE_REPLAY_KEYFRAME_EVERY === 0;
    const includeEco = this.snapIndex % BATTLE_REPLAY_ECO_EVERY === 0;
    // --- Soldier v2: keyframe penuh, atau delta vs snapshot lalu. ---
    const keyRows: ReplaySoldierRow[] = [];
    const deltaRows: ReplaySoldierDeltaRow[] = [];
    const bornRows: ReplaySoldierRow[] = [];
    const cur = new Map<number, PrevSoldierState>();
    for (const s of sim.soldiers) {
      if (!s.alive) continue;
      const sq = this.squadIdx(s.squadId);
      const side = sideIndex(s.side);
      const unit = this.unitIdx(s.unitType);
      const x10 = Math.round(s.wx * 10);
      const y10 = Math.round(s.wy * 10);
      const angle = s.angle;
      // 'walk' hanya dipakai render (artileri bergerak); replay menyimpannya sebagai 'idle'.
      const anim = REPLAY_ANIMS.indexOf(s.animState === 'walk' ? 'idle' : s.animState);
      const hp = Math.round(s.hp);
      const row: ReplaySoldierRow = [s.id, sq, side, unit, x10, y10, angle, anim, hp];
      cur.set(s.id, { sq, side, unit, x10, y10, angle, anim, hp });
      if (isKey) {
        keyRows.push(row);
        continue;
      }
      const prev = this.prevSoldier.get(s.id);
      if (!prev) {
        bornRows.push(row);
        continue;
      }
      let flags = 0;
      let dhp = 0;
      let animV = 0;
      let angleV = 0;
      if (hp !== prev.hp) {
        flags |= 1;
        dhp = hp - prev.hp;
      }
      if (anim !== prev.anim) {
        flags |= 2;
        animV = anim;
      }
      if (angle !== prev.angle) {
        flags |= 4;
        angleV = angle;
      }
      if (x10 !== prev.x10 || y10 !== prev.y10 || flags !== 0) {
        const d: ReplaySoldierDeltaRow = [s.id, x10 - prev.x10, y10 - prev.y10, flags];
        if (flags & 1) d.push(dhp);
        if (flags & 2) d.push(animV);
        if (flags & 4) d.push(angleV);
        deltaRows.push(d);
      }
    }
    const dead: number[] = [];
    if (!isKey) {
      for (const id of this.prevSoldier.keys()) {
        if (!cur.has(id)) dead.push(id);
      }
    }
    this.prevSoldier = cur;
    // --- Squad: hanya 1 Hz (carry-forward di pemutar). ---
    const squads: ReplaySquadRow[] | undefined = includeEco
      ? (() => {
          const aliveBySquad = new Map<string, number>();
          for (const s of sim.soldiers) {
            if (s.alive) aliveBySquad.set(s.squadId, (aliveBySquad.get(s.squadId) ?? 0) + 1);
          }
          const rows: ReplaySquadRow[] = [];
          for (const sq of sim.squads) {
            if ((aliveBySquad.get(sq.id) ?? 0) <= 0) continue;
            rows.push([
              this.squadIdx(sq.id),
              Math.round(sq.centerX * 10),
              Math.round(sq.centerY * 10),
              Math.round(sq.morale),
              this.aiIdx(sq.aiMode),
            ]);
          }
          return rows;
        })()
      : undefined;
    // --- Proyektil: tiap snapshot, koordinat integer x10. ---
    const projectiles: ReplayProjectileRow[] = [];
    for (let i = 0; i < sim.projectiles.length && i < 200; i++) {
      const p = sim.projectiles[i];
      projectiles.push([Math.round(p.wx * 10), Math.round(p.wy * 10), projKindIndex(p.kind), sideIndex(p.side)]);
    }
    // Delta struktur — termasuk bangunan baru (isExtraBuilt) yang muncul
    // di tengah battle lewat placeCityStructure (pemain maupun AI).
    const stDeltas: ReplayStructureDelta[] = [];
    for (const st of sim.structures) {
      if (st.type === 'none') continue;
      const hp = Math.round(st.hp);
      const breached = st.breached ? 1 : 0;
      const under = st.isUnderConstruction ? 1 : 0;
      const prog = round2(Math.max(0, Math.min(1, st.buildProgress ?? (under ? 0 : 1))));
      let idx = this.baseIndex.get(st.id);
      const prev = this.prevStruct.get(st.id);
      if (idx === undefined) {
        idx = this.baseList.length;
        this.baseIndex.set(st.id, idx);
        this.baseList.push({
          id: st.id,
          type: st.type,
          x: round1(st.x),
          y: round1(st.y),
          angle: st.angle,
          maxHp: st.maxHp,
          ownerSide: st.ownerSide,
          isExtraBuilt: st.isExtraBuilt,
        });
        stDeltas.push([1, idx, hp, breached, under, prog]);
        if (st.isExtraBuilt) {
          replay.events.push({
            t,
            kind: 'build_start',
            text: `Membangun ${replayStructureLabel(st.type)} baru (${st.ownerSide === 'attacker' ? 'pemain' : 'musuh'}).`,
            tone: 'info',
            structureId: st.id,
            side: st.ownerSide,
          });
        }
      } else if (
        !prev ||
        prev.hp !== hp ||
        prev.breached !== Boolean(breached) ||
        prev.under !== Boolean(under) ||
        prev.prog !== prog
      ) {
        stDeltas.push([0, idx, hp, breached, under, prog]);
        if (prev) {
          if (!prev.breached && breached) {
            replay.events.push({
              t,
              kind: 'structure_destroyed',
              text: `${replayStructureLabel(st.type)} hancur!`,
              tone: 'alert',
              structureId: st.id,
              side: st.ownerSide,
            });
          } else if (prev.under && !under && prog >= 1) {
            replay.events.push({
              t,
              kind: 'build_done',
              text: `${replayStructureLabel(st.type)} selesai dibangun! Bonus ekonomi aktif.`,
              tone: 'info',
              structureId: st.id,
              side: st.ownerSide,
            });
          }
        }
      }
      this.prevStruct.set(st.id, { hp, breached: Boolean(breached), under: Boolean(under), prog });
    }
    // First blood: kill pertama di kedua sisi.
    const totalKills = sim.playerKills + sim.playerLosses;
    if (!this.firstBloodDone && totalKills > 0) {
      this.firstBloodDone = true;
      replay.events.push({ t, kind: 'first_blood', text: 'First blood — korban pertama jatuh!', tone: 'victory' });
    }
    if (!this.victoryDone && sim.winner) {
      this.victoryDone = true;
      replay.events.push({
        t,
        kind: 'victory',
        text: sim.winner === 'attacker' ? 'Penyerang menang!' : 'Pembela menang!',
        tone: 'victory',
      });
    }
    const snap: ReplaySnapshot = {
      t,
      ...(isKey
        ? { k: 1 as const, s: keyRows }
        : {
            d: deltaRows,
            ...(bornRows.length > 0 ? { b: bornRows } : {}),
            ...(dead.length > 0 ? { dead } : {}),
          }),
      ...(includeEco
        ? {
            q: squads ?? [],
            eco: [
              Math.floor(sim.playerEconomy.gold),
              Math.floor(sim.playerEconomy.grain),
              Math.floor(sim.enemyEconomy.gold),
              Math.floor(sim.enemyEconomy.grain),
              sim.playerKills,
              sim.playerLosses,
              Math.round(sim.playerMorale),
              Math.round(sim.enemyMorale),
              Math.round(sim.playerPalaceHp),
              Math.round(sim.enemyPalaceHp),
            ] as [number, number, number, number, number, number, number, number, number, number],
          }
        : {}),
      p: projectiles,
      st: stDeltas,
    };
    replay.snapshots.push(snap);
    this.snapIndex++;
    replay.header.duration = t;
    replay.header.tickCount = sim.tick;
    this.lastSnapshotT = sim.timeAccumulator;
    this.lastSnapshotTick = sim.tick;
    void isFirst;
    void this.startWallMs;
  }

  /** Berhenti merekam; kembalikan replay lengkap (null kalau belum start). */
  stop(): BattleReplay | null {
    const replay = this.replay;
    this.replay = null;
    return replay;
  }
}

// ---------------------------------------------------------------------------
// Pemutaran (dipakai battlevid + harness)
// ---------------------------------------------------------------------------

export interface SampledSoldier {
  id: number;
  squadId: string;
  side: FactionSide;
  unitType: UnitTypeId;
  x: number;
  y: number;
  angle: number;
  anim: string;
  hp: number;
}

export interface SampledSquad {
  id: string;
  x: number;
  y: number;
  morale: number;
  aiMode: string;
}

export interface SampledProjectile {
  x: number;
  y: number;
  kind: string;
  side: FactionSide;
}

export interface SampledStructure {
  id: string;
  type: StructureType;
  x: number;
  y: number;
  angle: number;
  maxHp: number;
  ownerSide?: FactionSide;
  isExtraBuilt?: boolean;
  hp: number;
  breached: boolean;
  underConstruction: boolean;
  buildProgress: number;
}

export interface SampledEco {
  playerGold: number;
  playerGrain: number;
  enemyGold: number;
  enemyGrain: number;
  playerKills: number;
  playerLosses: number;
  playerMorale: number;
  enemyMorale: number;
  playerPalaceHp: number;
  enemyPalaceHp: number;
}

export interface SampledFrame {
  t: number;
  soldiers: SampledSoldier[];
  squads: SampledSquad[];
  projectiles: SampledProjectile[];
  structures: SampledStructure[];
  eco: SampledEco;
}

export function replayDuration(replay: BattleReplay): number {
  return replay.header.duration;
}

export function formatReplayTime(t: number): string {
  const total = Math.max(0, t);
  const m = Math.floor(total / 60);
  const s = total - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

/** Estimasi ukuran file JSON v2 (tanpa gzip). */
export function estimateReplayBytes(replay: BattleReplay): number {
  return JSON.stringify(replay).length;
}

/** Byte per detik replay (untuk estimasi kapasitas di UI). */
export function replayBytesPerSec(replay: BattleReplay): number {
  const dur = replay.header.duration;
  return dur > 0 ? estimateReplayBytes(replay) / dur : 0;
}

/** Berapa menit replay yang muat dalam kapasitas `capacityBytes`. */
export function replayMinutesThatFit(bytesPerSec: number, capacityBytes: number): number {
  if (bytesPerSec <= 0) return 0;
  return Math.floor(capacityBytes / bytesPerSec / 60);
}

/**
 * State soldier hasil rekonstruksi: Map id -> [squadIdx, sideIdx, unitIdx,
 * x10, y10, angle, animIdx, hp]. Baris tidak pernah diubah di tempat
 * (apply selalu membuat array baru), jadi salinan Map dangkal aman.
 */
type SoldierStateRow = [number, number, number, number, number, number, number, number];
type SoldierState = Map<number, SoldierStateRow>;

function keyRowToState(row: ReplaySoldierRow): SoldierStateRow {
  return [row[1], row[2], row[3], row[4], row[5], row[6], row[7], row[8]];
}

/** Terapkan satu snapshot v2 (keyframe / delta / born / dead) ke state. */
function applySnapshotToSoldiers(state: SoldierState, snap: ReplaySnapshot): void {
  if (snap.k === 1 && snap.s) {
    state.clear();
    for (const row of snap.s) state.set(row[0], keyRowToState(row));
    return;
  }
  if (snap.d) {
    for (const d of snap.d) {
      const prev = state.get(d[0]);
      if (!prev) continue;
      const flags = d[3];
      let i = 4;
      const next: SoldierStateRow = [prev[0], prev[1], prev[2], prev[3] + d[1], prev[4] + d[2], prev[5], prev[6], prev[7]];
      if (flags & 1) next[7] = prev[7] + (d[i++] ?? 0);
      if (flags & 2) next[6] = d[i++] ?? prev[6];
      if (flags & 4) next[5] = d[i++] ?? prev[5];
      state.set(d[0], next);
    }
  }
  if (snap.b) {
    for (const row of snap.b) state.set(row[0], keyRowToState(row));
  }
  if (snap.dead) {
    for (const id of snap.dead) state.delete(id);
  }
}

function decodeSoldiersFromStates(
  replay: BattleReplay,
  a: SoldierState,
  b: SoldierState | null,
  alpha: number,
): SampledSoldier[] {
  const out: SampledSoldier[] = [];
  for (const [id, ra] of a) {
    const base: SampledSoldier = {
      id,
      squadId: replay.header.squads[ra[0]] ?? '',
      side: REPLAY_SIDES[ra[1]] ?? 'attacker',
      unitType: replay.header.units[ra[2]] ?? 'spearman',
      x: ra[3] / 10,
      y: ra[4] / 10,
      angle: ra[5],
      anim: replay.header.anims[ra[6]] ?? 'idle',
      hp: ra[7],
    };
    if (!b) {
      out.push(base);
      continue;
    }
    const rb = b.get(id);
    if (!rb) {
      out.push(base);
      continue;
    }
    out.push({
      ...base,
      x: (ra[3] + (rb[3] - ra[3]) * alpha) / 10,
      y: (ra[4] + (rb[4] - ra[4]) * alpha) / 10,
      hp: Math.round(ra[7] + (rb[7] - ra[7]) * alpha),
      anim: alpha < 0.5 ? base.anim : (replay.header.anims[rb[6]] ?? 'idle'),
      angle: alpha < 0.5 ? ra[5] : rb[5],
    });
  }
  if (b) {
    for (const [id, rb] of b) {
      if (a.has(id)) continue;
      out.push({
        id,
        squadId: replay.header.squads[rb[0]] ?? '',
        side: REPLAY_SIDES[rb[1]] ?? 'attacker',
        unitType: replay.header.units[rb[2]] ?? 'spearman',
        x: rb[3] / 10,
        y: rb[4] / 10,
        angle: rb[5],
        anim: replay.header.anims[rb[6]] ?? 'idle',
        hp: rb[7],
      });
    }
  }
  return out;
}

function decodeSquads(replay: BattleReplay, snap: ReplaySnapshot): SampledSquad[] {
  return (snap.q ?? []).map((row) => ({
    id: replay.header.squads[row[0]] ?? '',
    x: row[1] / 10,
    y: row[2] / 10,
    morale: row[3],
    aiMode: replay.header.aiModes[row[4]] ?? '',
  }));
}

function decodeProjectiles(replay: BattleReplay, snap: ReplaySnapshot): SampledProjectile[] {
  return snap.p.map((row) => ({
    x: row[0] / 10,
    y: row[1] / 10,
    kind: REPLAY_PROJ_KINDS[row[2]] ?? 'arrow',
    side: REPLAY_SIDES[row[3]] ?? 'attacker',
  }));
}

function decodeEco(snap: ReplaySnapshot): SampledEco {
  const e = snap.eco ?? [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  return {
    playerGold: e[0],
    playerGrain: e[1],
    enemyGold: e[2],
    enemyGrain: e[3],
    playerKills: e[4],
    playerLosses: e[5],
    playerMorale: e[6],
    enemyMorale: e[7],
    playerPalaceHp: e[8],
    enemyPalaceHp: e[9],
  };
}

interface StructState {
  hp: number;
  breached: boolean;
  under: boolean;
  prog: number;
}

/** Terapkan delta struktur satu snapshot ke state berjalan. */
function applyStructDeltas(
  state: Map<number, StructState>,
  snap: ReplaySnapshot,
): void {
  for (const d of snap.st) {
    state.set(d[1], { hp: d[2], breached: d[3] === 1, under: d[4] === 1, prog: d[5] });
  }
}

function structuresFromState(replay: BattleReplay, state: Map<number, StructState>): SampledStructure[] {
  const out: SampledStructure[] = [];
  for (let idx = 0; idx < replay.header.structuresBase.length; idx++) {
    const base = replay.header.structuresBase[idx];
    const st = state.get(idx);
    if (!st) continue;
    out.push({
      id: base.id,
      type: base.type,
      x: base.x,
      y: base.y,
      angle: base.angle,
      maxHp: base.maxHp,
      ownerSide: base.ownerSide,
      isExtraBuilt: base.isExtraBuilt,
      hp: st.hp,
      breached: st.breached,
      underConstruction: st.under,
      buildProgress: st.prog,
    });
  }
  return out;
}

/**
 * Pemutar replay v2. Soldier bersifat stateful (keyframe + delta), jadi
 * pemutar menyimpan state keyframe + state terakhir: scrub maju 1 frame
 * hanya menerapkan 1 delta, scrub mundur / lompat dibangun ulang dari
 * keyframe terdekat (maks. 50 frame). Soldier diinterpolasi antar dua
 * snapshot terdekat (posisi halus, bukan lompat). Squad + ekonomi hanya
 * 1 Hz — dipakai snapshot terakhir yang membawanya (carry-forward).
 */
export class ReplayPlayer {
  readonly replay: BattleReplay;
  private structCheckpoints = new Map<number, Map<number, StructState>>();
  private soldierKeyframes = new Map<number, SoldierState>();
  private lastSoldierIdx = -1;
  private lastSoldierState: SoldierState = new Map();

  constructor(replay: BattleReplay) {
    // Rekaman lama (absolut) otomatis digeser ke t=0 di sini juga,
    // supaya pemutar langsung tidak pernah membeku di awal.
    this.replay = rebaseReplayTimeline(replay);
  }

  /** State struktur efektif pada snapshot ke-idx (dengan checkpoint). */
  private structStateAt(idx: number): Map<number, StructState> {
    const snaps = this.replay.snapshots;
    const clamped = Math.max(0, Math.min(idx, snaps.length - 1));
    const CHECKPOINT_EVERY = 50;
    let start = 0;
    let state = new Map<number, StructState>();
    // Cari checkpoint terdekat <= clamped.
    for (let c = Math.floor(clamped / CHECKPOINT_EVERY) * CHECKPOINT_EVERY; c >= 0; c -= CHECKPOINT_EVERY) {
      const cp = this.structCheckpoints.get(c);
      if (cp) {
        // Checkpoint c sudah mencakup delta snapshot c -> lanjut dari c+1.
        start = c + 1;
        state = new Map(cp);
        break;
      }
      if (c === 0) break;
    }
    for (let i = start; i <= clamped; i++) {
      applyStructDeltas(state, snaps[i]);
      if (i % CHECKPOINT_EVERY === 0 && !this.structCheckpoints.has(i)) {
        this.structCheckpoints.set(i, new Map(state));
      }
    }
    return state;
  }

  /** State soldier efektif pada snapshot ke-idx (keyframe + delta). */
  private soldierStateAt(idx: number): SoldierState {
    const snaps = this.replay.snapshots;
    const clamped = Math.max(0, Math.min(idx, snaps.length - 1));
    if (clamped === this.lastSoldierIdx) return this.lastSoldierState;
    // Jalur cepat: maju 1 frame (pemutaran normal) — terapkan 1 delta.
    if (clamped === this.lastSoldierIdx + 1 && this.lastSoldierIdx >= 0) {
      const next = new Map(this.lastSoldierState);
      applySnapshotToSoldiers(next, snaps[clamped]);
      this.lastSoldierIdx = clamped;
      this.lastSoldierState = next;
      return next;
    }
    // Bangun ulang dari keyframe terdekat <= clamped.
    const kfEvery = this.replay.header.keyframeEvery || BATTLE_REPLAY_KEYFRAME_EVERY;
    let start = 0;
    let state: SoldierState = new Map();
    for (let k = Math.floor(clamped / kfEvery) * kfEvery; k >= 0; k -= kfEvery) {
      const cached = this.soldierKeyframes.get(k);
      if (cached) {
        start = k + 1;
        state = new Map(cached);
        break;
      }
      if (k === 0) break;
    }
    for (let i = start; i <= clamped; i++) {
      applySnapshotToSoldiers(state, snaps[i]);
      if (i % kfEvery === 0 && !this.soldierKeyframes.has(i)) {
        this.soldierKeyframes.set(i, new Map(state));
      }
    }
    this.lastSoldierIdx = clamped;
    this.lastSoldierState = state;
    return state;
  }

  /** Snapshot terakhir <= idx yang membawa field `eco` / `q` (1 Hz). */
  private snapWithField(idx: number, field: 'eco' | 'q'): ReplaySnapshot {
    const snaps = this.replay.snapshots;
    for (let i = idx; i >= Math.max(0, idx - BATTLE_REPLAY_ECO_EVERY); i--) {
      if (snaps[i][field] !== undefined) return snaps[i];
    }
    return snaps[0];
  }

  sample(t: number): SampledFrame | null {
    const snaps = this.replay.snapshots;
    if (snaps.length === 0) return null;
    const clampedT = Math.max(0, Math.min(t, this.replay.header.duration));
    // Binary search: snapshot terakhir dengan snap.t <= clampedT.
    let lo = 0;
    let hi = snaps.length - 1;
    let idx = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (snaps[mid].t <= clampedT) {
        idx = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    const a = snaps[idx];
    const b = idx + 1 < snaps.length ? snaps[idx + 1] : null;
    const span = b ? Math.max(1e-9, b.t - a.t) : 1;
    const alpha = b ? Math.max(0, Math.min(1, (clampedT - a.t) / span)) : 0;
    // Soldier: rekonstruksi state + interpolasi posisi + hp berdasarkan id.
    const stateA = this.soldierStateAt(idx);
    const stateB = b ? this.soldierStateAt(idx + 1) : null;
    const soldiers = decodeSoldiersFromStates(this.replay, stateA, alpha === 0 ? null : stateB, alpha);
    // Struktur: interpolasi hp + buildProgress antar dua state efektif.
    const stateStructA = this.structStateAt(idx);
    let structures = structuresFromState(this.replay, stateStructA);
    if (b && alpha > 0) {
      const stateStructB = this.structStateAt(idx + 1);
      const byIdB = new Map<string, StructState>();
      for (let bi = 0; bi < this.replay.header.structuresBase.length; bi++) {
        const st = stateStructB.get(bi);
        if (st) byIdB.set(this.replay.header.structuresBase[bi].id, st);
      }
      structures = structures.map((sa) => {
        const sb = byIdB.get(sa.id);
        if (!sb) return sa;
        return {
          ...sa,
          hp: Math.round(sa.hp + (sb.hp - sa.hp) * alpha),
          buildProgress: sa.buildProgress + (sb.prog - sa.buildProgress) * alpha,
          breached: alpha < 0.5 ? sa.breached : sb.breached,
          underConstruction: alpha < 0.5 ? sa.underConstruction : sb.under,
        };
      });
      // Struktur baru yang pertama muncul di snapshot b: tampilkan.
      const idsA = new Set(structures.map((s) => s.id));
      const extra = structuresFromState(this.replay, stateStructB).filter((s) => !idsA.has(s.id));
      structures.push(...extra);
    }
    // Squad + ekonomi: 1 Hz, carry-forward dari snapshot terakhir yang membawa.
    const ecoSnap = this.snapWithField(idx, 'eco');
    const qSnap = this.snapWithField(idx, 'q');
    return {
      t: clampedT,
      soldiers,
      squads: decodeSquads(this.replay, qSnap),
      projectiles: decodeProjectiles(this.replay, alpha < 0.5 || !b ? a : b),
      structures,
      eco: decodeEco(ecoSnap),
    };
  }
}

/**
 * Ubah replay v1 menjadi bentuk internal v2 (tanpa mengubah file aslinya):
 * snapshot tiap 50 jadi keyframe penuh (koordinat float -> integer x10),
 * sisanya delta vs snapshot sebelumnya (lahir/mati ikut dihitung),
 * eco + squad hanya tiap 10 snapshot. Dipakai validateReplay supaya
 * ReplayPlayer hanya mengenal satu bentuk (v2).
 */
export function normalizeV1ToV2(v1: BattleReplayV1): BattleReplay {
  const header: BattleReplayHeader = {
    ...v1.header,
    version: BATTLE_REPLAY_VERSION,
    keyframeEvery: BATTLE_REPLAY_KEYFRAME_EVERY,
  };
  const snapshots: ReplaySnapshot[] = [];
  let prev = new Map<number, PrevSoldierState>();
  v1.snapshots.forEach((snap, i) => {
    const isKey = i % BATTLE_REPLAY_KEYFRAME_EVERY === 0;
    const includeEco = i % BATTLE_REPLAY_ECO_EVERY === 0;
    const keyRows: ReplaySoldierRow[] = [];
    const deltaRows: ReplaySoldierDeltaRow[] = [];
    const bornRows: ReplaySoldierRow[] = [];
    const cur = new Map<number, PrevSoldierState>();
    for (const row of snap.s) {
      const x10 = Math.round(row[4] * 10);
      const y10 = Math.round(row[5] * 10);
      const full: ReplaySoldierRow = [row[0], row[1], row[2], row[3], x10, y10, row[6], row[7], row[8]];
      cur.set(row[0], { sq: row[1], side: row[2], unit: row[3], x10, y10, angle: row[6], anim: row[7], hp: row[8] });
      if (isKey) {
        keyRows.push(full);
        continue;
      }
      const p = prev.get(row[0]);
      if (!p) {
        bornRows.push(full);
        continue;
      }
      let flags = 0;
      let dhp = 0;
      let animV = 0;
      let angleV = 0;
      if (row[8] !== p.hp) {
        flags |= 1;
        dhp = row[8] - p.hp;
      }
      if (row[7] !== p.anim) {
        flags |= 2;
        animV = row[7];
      }
      if (row[6] !== p.angle) {
        flags |= 4;
        angleV = row[6];
      }
      if (x10 !== p.x10 || y10 !== p.y10 || flags !== 0) {
        const d: ReplaySoldierDeltaRow = [row[0], x10 - p.x10, y10 - p.y10, flags];
        if (flags & 1) d.push(dhp);
        if (flags & 2) d.push(animV);
        if (flags & 4) d.push(angleV);
        deltaRows.push(d);
      }
    }
    const dead: number[] = [];
    if (!isKey) {
      for (const id of prev.keys()) {
        if (!cur.has(id)) dead.push(id);
      }
    }
    prev = cur;
    const out: ReplaySnapshot = {
      t: snap.t,
      ...(isKey
        ? { k: 1 as const, s: keyRows }
        : {
            d: deltaRows,
            ...(bornRows.length > 0 ? { b: bornRows } : {}),
            ...(dead.length > 0 ? { dead } : {}),
          }),
      ...(includeEco
        ? {
            q: snap.q.map((r) => [r[0], Math.round(r[1] * 10), Math.round(r[2] * 10), r[3], r[4]] as ReplaySquadRow),
            eco: snap.eco,
          }
        : {}),
      p: snap.p.map((r) => [Math.round(r[0] * 10), Math.round(r[1] * 10), r[2], r[3]] as ReplayProjectileRow),
      st: snap.st,
    };
    snapshots.push(out);
  });
  return rebaseReplayTimeline({ header, snapshots, events: v1.events, annotations: v1.annotations ?? [] });
}

/**
 * Geser timeline replay ke t=0 (idempotent — tidak mengubah apa pun kalau
 * snapshot pertama sudah t~=0). Dipakai untuk rekaman LAMA yang dibuat
 * sebelum perbaikan offset REC: snapshot/event/anotasinya memakai waktu
 * absolut battle (mis. snapshot pertama t=60 karena REC ditekan di menit
 * ke-1), sehingga pemutaran beku sampai t mencapai 60. Setelah rebase,
 * durasi = panjang rekaman, dan gerakan langsung terlihat dari t=0.
 * Dipanggil validateReplay (semua jalur load), normalizeV1ToV2, dan
 * konstruktor ReplayPlayer — jadi rekaman lama di IndexedDB / file
 * otomatis sembuh saat dibuka, tanpa perlu direkam ulang.
 */
export function rebaseReplayTimeline(replay: BattleReplay): BattleReplay {
  if (replay.snapshots.length === 0) return replay;
  const offset = replay.snapshots[0].t;
  if (offset <= 0.01) return replay;
  for (const s of replay.snapshots) s.t = round2(Math.max(0, s.t - offset));
  for (const e of replay.events) e.t = round2(Math.max(0, e.t - offset));
  for (const a of replay.annotations ?? []) {
    a.startT = round2(Math.max(0, a.startT - offset));
    a.endT = round2(Math.max(0, a.endT - offset));
  }
  replay.header.duration = round2(Math.max(0, replay.header.duration - offset));
  return replay;
}

export function validateReplay(data: unknown): { ok: true; replay: BattleReplay } | { ok: false; error: string } {
  if (!data || typeof data !== 'object') return { ok: false, error: 'File bukan JSON object.' };
  const d = data as Partial<BattleReplay>;
  if (!d.header || typeof d.header !== 'object') return { ok: false, error: 'Header replay hilang.' };
  if (d.header.version !== 1 && d.header.version !== BATTLE_REPLAY_VERSION) {
    return { ok: false, error: `Versi replay ${String(d.header.version)} tidak didukung (butuh v1 atau v${BATTLE_REPLAY_VERSION}).` };
  }
  if (!Array.isArray(d.snapshots) || d.snapshots.length === 0) {
    return { ok: false, error: 'Replay tidak punya snapshot.' };
  }
  if (!Array.isArray(d.events)) return { ok: false, error: 'Daftar event replay hilang.' };
  if (!Array.isArray(d.header.structuresBase)) return { ok: false, error: 'Baseline struktur hilang.' };
  if (!Array.isArray(d.annotations)) (d as BattleReplay).annotations = [];
  // Anotasi dinormalisasi di sini (semua jalur load): file lama tanpa
  // field baru tetap valid; anotasi rusak dibuang, bukan menolak replay.
  d.annotations = (d.annotations as unknown[])
    .map((a) => normalizeAnnotation(a))
    .filter((a): a is ReplayAnnotation => a !== null);
  // themeId tersimpan saat rekam: hanya string tak-kosong yang sah; nilai
  // lain dibuang supaya battlevid jatuh ke mapping battleTheme, bukan crash.
  if (d.header.themeId !== undefined && (typeof d.header.themeId !== 'string' || !d.header.themeId.trim())) {
    delete d.header.themeId;
  } else if (typeof d.header.themeId === 'string') {
    d.header.themeId = d.header.themeId.trim();
  }
  // Multi-theme wars: bersihkan sideThemeIds & townThemeIds bila ada.
  if (d.header.sideThemeIds !== undefined) {
    if (!d.header.sideThemeIds || typeof d.header.sideThemeIds !== 'object') {
      delete d.header.sideThemeIds;
    } else {
      const cleaned: Partial<Record<FactionSide, string>> = {};
      const src = d.header.sideThemeIds as Record<string, unknown>;
      for (const side of REPLAY_SIDES) {
        const v = src[side];
        if (typeof v === 'string' && v.trim()) cleaned[side] = v.trim();
      }
      if (Object.keys(cleaned).length > 0) d.header.sideThemeIds = cleaned;
      else delete d.header.sideThemeIds;
    }
  }
  if (d.header.townThemeIds !== undefined) {
    if (!Array.isArray(d.header.townThemeIds)) {
      delete d.header.townThemeIds;
    } else {
      d.header.townThemeIds = (d.header.townThemeIds as unknown[]).map((v) =>
        typeof v === 'string' && v.trim() ? v.trim() : null,
      );
    }
  }
  // v1 lama: normalisasi ke bentuk internal v2 (file aslinya tidak diubah).
  if (d.header.version === 1) {
    return { ok: true, replay: normalizeV1ToV2(d as unknown as BattleReplayV1) };
  }
  const first = d.snapshots[0] as Partial<ReplaySnapshot>;
  if (first.k !== 1 || !Array.isArray(first.s)) {
    return { ok: false, error: 'Replay v2 rusak: snapshot pertama bukan keyframe.' };
  }
  return { ok: true, replay: rebaseReplayTimeline(d as BattleReplay) };
}

export function serializeReplay(replay: BattleReplay): string {
  return JSON.stringify(replay);
}

export function parseReplayJson(text: string): { ok: true; replay: BattleReplay } | { ok: false; error: string } {
  try {
    const parsed: unknown = JSON.parse(text);
    return validateReplay(parsed);
  } catch {
    return { ok: false, error: 'File bukan JSON yang valid.' };
  }
}

// --- Kompresi gzip (tanpa server) ---
// File unduh + simpanan IndexedDB selalu gzip: v2 JSON ~14 KB/dtk jadi
// ~4-5 KB/dtk. Deteksi otomatis dari magic byte gzip (0x1f 0x8b), jadi
// file lama (JSON polos v1/v2) tetap terbaca. CompressionStream /
// DecompressionStream tersedia di browser modern DAN node 18+ (dipakai
// juga di harness — di sana verifikasinya lewat node:zlib).

/** True kalau byte diawali magic gzip (0x1f 0x8b). */
export function isGzipBytes(data: Uint8Array): boolean {
  return data.length >= 2 && data[0] === 0x1f && data[1] === 0x8b;
}

async function streamToBytes(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      total += value.length;
    }
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

/** Kompres teks JSON replay menjadi gzip (untuk unduh / IndexedDB). */
export async function gzipReplayText(text: string): Promise<Uint8Array> {
  const input = new Blob([text], { type: 'application/json' }).stream();
  const gzipped = input.pipeThrough(new CompressionStream('gzip'));
  return streamToBytes(gzipped);
}

/** Dekompres byte gzip menjadi teks JSON replay. */
export async function gunzipReplayBytes(data: Uint8Array): Promise<string> {
  const input = new Blob([data.buffer as ArrayBuffer], { type: 'application/gzip' }).stream();
  const out = input.pipeThrough(new DecompressionStream('gzip'));
  const bytes = await streamToBytes(out);
  return new TextDecoder().decode(bytes);
}

/** Serialisasi replay v2 langsung ke gzip (dipakai IndexedDB + unduh). */
export async function serializeReplayGzipped(replay: BattleReplay): Promise<Uint8Array> {
  return gzipReplayText(serializeReplay(replay));
}

/**
 * Baca isi file replay dari byte mentah (dipakai pemilih file + IndexedDB):
 * gzip (.battlereplay.json.gz) atau JSON polos (v1/v2) — dideteksi otomatis.
 */
export async function parseReplayBytes(
  data: Uint8Array | ArrayBuffer,
): Promise<{ ok: true; replay: BattleReplay } | { ok: false; error: string }> {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  try {
    const text = isGzipBytes(bytes) ? await gunzipReplayBytes(bytes) : new TextDecoder().decode(bytes);
    return parseReplayJson(text);
  } catch {
    return { ok: false, error: 'File replay tidak bisa dibaca (bukan gzip / JSON yang valid).' };
  }
}

// --- Penyimpanan browser (guarded: aman di-import dari node) ---

/** Format ukuran ala Indonesia (desimal, seperti angka Ryan): "850 B", "39 KB", "1,57 MB". */
export function formatReplayBytes(bytes: number): string {
  if (bytes < 1000) return `${Math.round(bytes)} B`;
  if (bytes < 1_000_000) return `${Math.round(bytes / 1000)} KB`;
  const mb = (bytes / 1_000_000).toFixed(2).replace('.', ',').replace(/,?0+$/, '');
  return `${mb} MB`;
}

/** Berapa byte replay yang sedang tersimpan di localStorage (0 kalau tidak ada). */
export function storedReplayBytes(): number {
  try {
    if (typeof localStorage === 'undefined') return 0;
    return localStorage.getItem(BATTLE_REPLAY_STORAGE_KEY)?.length ?? 0;
  } catch {
    return 0;
  }
}

/**
 * Hapus replay yang tersimpan di localStorage (tombol "Hapus replay lama").
 * Dipakai sebelum menyimpan replay baru supaya yang pendek masih muat.
 */
export function clearStoredReplay(): { cleared: boolean; bytes: number } {
  const bytes = storedReplayBytes();
  try {
    if (typeof localStorage === 'undefined') return { cleared: false, bytes: 0 };
    localStorage.removeItem(BATTLE_REPLAY_STORAGE_KEY);
    return { cleared: bytes > 0, bytes };
  } catch {
    return { cleared: false, bytes };
  }
}

/**
 * LEGACY — dipertahankan untuk kompatibilitas (dan harness node). UI baru
 * memakai IndexedDB (saveReplaySmart); fungsi ini tidak lagi dipakai
 * saat berhenti merekam.
 */
export function saveReplayToLocalStorage(replay: BattleReplay): { ok: boolean; bytes: number; error?: string } {
  const bytes = estimateReplayBytes(replay);
  try {
    if (typeof localStorage === 'undefined') return { ok: false, bytes, error: 'localStorage tidak tersedia.' };
    localStorage.setItem(BATTLE_REPLAY_STORAGE_KEY, serializeReplay(replay));
    return { ok: true, bytes };
  } catch (e) {
    // Jangan bocorkan error mentah ("QuotaExceededError...") ke pengguna.
    const isQuota =
      (e instanceof Error && e.name === 'QuotaExceededError') ||
      (e instanceof Error && /quota/i.test(e.message));
    return {
      ok: false,
      bytes,
      error: isQuota ? 'localStorage penuh (batas ~4 MB).' : e instanceof Error ? e.message : 'localStorage penuh / ditolak.',
    };
  }
}

export function loadReplayFromLocalStorage(): { ok: true; replay: BattleReplay } | { ok: false; error: string } {
  try {
    if (typeof localStorage === 'undefined') return { ok: false, error: 'localStorage tidak tersedia.' };
    const raw = localStorage.getItem(BATTLE_REPLAY_STORAGE_KEY);
    if (!raw) return { ok: false, error: 'Belum ada replay tersimpan di localStorage.' };
    return parseReplayJson(raw);
  } catch {
    return { ok: false, error: 'Gagal membaca localStorage.' };
  }
}

/** Unduh replay sebagai file gzip (.battlereplay.json.gz). */
export async function downloadReplayFile(replay: BattleReplay, filename: string): Promise<void> {
  if (typeof document === 'undefined') return;
  const gzipped = await serializeReplayGzipped(replay);
  const blob = new Blob([gzipped.buffer as ArrayBuffer], { type: 'application/gzip' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function replayDownloadName(replay: BattleReplay): string {
  const stamp = replay.header.createdAt.replace(/[:.]/g, '-').slice(0, 19);
  return `battle2-replay-${replay.header.mapSeed || 'skirmish'}-${stamp}.battlereplay.json.gz`;
}

export type ReplaySaveOutcome = 'saved' | 'downloaded' | 'failed';

export interface ReplaySaveResult {
  outcome: ReplaySaveOutcome;
  bytes: number;
  /** Pesan Bahasa Indonesia siap tampil — tidak pernah error mentah. */
  message: string;
}


/**
 * Simpan replay dengan jalur yang benar (dipakai saat berhenti merekam):
 * - Utama: IndexedDB (kapasitas ratusan MB — battle belasan menit muat).
 *   localStorage HANYA menyimpan id replay terakhir (penanda kecil).
 * - Kalau IndexedDB tidak tersedia / penuh / ditolak: fallback Unduh file
 *   gzip + pesan jelas, bukan error mentah.
 * `onDownload` bisa di-override di harness node (di browser default-nya
 * memicu unduhan file .battlereplay.json.gz). Import replayStore dilakukan
 * dinamis supaya tidak ada circular import statis (replayStore memakai
 * serialize/parse dari file ini).
 */
export async function saveReplaySmart(
  replay: BattleReplay,
  onDownload: (r: BattleReplay) => void | Promise<void> = (r) => downloadReplayFile(r, replayDownloadName(r)),
): Promise<ReplaySaveResult> {
  const bytes = estimateReplayBytes(replay);
  try {
    const store = await import('./replayStore');
    const saved = await store.saveReplayToIndexedDB(replay);
    if (saved.ok) {
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(BATTLE_REPLAY_LAST_ID_KEY, saved.id);
        }
      } catch {
        // Penanda kecil gagal disimpan — replay-nya sendiri sudah aman di IndexedDB.
      }
      const storedBytes = saved.storedBytes ?? bytes;
      return {
        outcome: 'saved',
        bytes: storedBytes,
        message: `Replay v2 tersimpan di IndexedDB (${formatReplayBytes(storedBytes)} file gzip, ${formatReplayTime(replay.header.duration)}). Buka di /battlevid — tab yang sama, tanpa Pilih file.`,
      };
    }
    await onDownload(replay);
    return {
      outcome: 'downloaded',
      bytes,
      message: `IndexedDB tidak bisa dipakai (${saved.error ?? 'tidak tersedia'}) — file replay v2 (${formatReplayBytes(bytes)} JSON, gzip saat diunduh) sudah diunduh, simpan file itu. Di battlevid tetap bisa dibuka lewat Pilih file.`,
    };
  } catch {
    await onDownload(replay);
    return {
      outcome: 'downloaded',
      bytes,
      message: `IndexedDB tidak bisa dipakai — file replay v2 (${formatReplayBytes(bytes)} JSON, gzip saat diunduh) sudah diunduh, simpan file itu. Di battlevid tetap bisa dibuka lewat Pilih file.`,
    };
  }
}
