// replayStore.ts — Penyimpanan replay di IndexedDB (battle2 + battlevid).
//
// Kenapa IndexedDB, bukan localStorage: localStorage batas ~4-5 MB per
// origin — battle v1 3 menit saja ~6,9 MB. IndexedDB kapasitasnya jauh
// lebih besar (ratusan MB tergantung browser / sisa disk, bukan batas
// 4-5 MB), jadi battle belasan menit muat disimpan di browser.
//
// Satu origin: battle2 dan battlevid sama-sama disajikan dari server
// battle2 port 3000 (battlevid di /battlevid) — jadi IndexedDB yang
// sama bisa dibaca bersama. Replay yang disimpan dari battle2 langsung
// muncul di daftar battlevid tanpa Unduh -> Pilih file. Beda origin
// (mis. buka battlevid dari port lain / perangkat lain) TETAP tidak
// bisa membaca simpanan ini — itu sifat IndexedDB, bukan bug. Jalur
// Unduh -> Pilih file tetap dipertahankan sebagai cadangan.
//
// Skema:
// - DB `battle2-replays`, versi 2 (naik dari 1 di Tahap A).
// - Satu object store `replays`, keyPath `id`. Satu record = satu replay:
// - Store `edits` (baru, versi 2), keyPath `id`: satu record = satu file
//   edit battlevid yang disimpan per replay (lihat BattlevidEditRecord).
//   Upgrade 1 -> 2 hanya menambah store ini; store `replays` tidak
//   disentuh, jadi replay lama tetap ada.
//   { id, name, createdAt, duration, bytes, version, data }
//   - `bytes` = ukuran byte gzip yang tersimpan (bukan JSON mentah).
//   - `data` = Uint8Array gzip (serializeReplayGzipped) — muat ~80%
//     lebih kecil dari JSON, dan langsung bisa diunduh ulang.
//   - Anotasi TIDAK punya store sendiri: anotasi ikut di dalam replay
//     (replay.annotations) — sama seperti file .battlereplay.json dan
//     file edit .battlevid.json. Satu store cukup.
// - localStorage HANYA menyimpan id replay terakhir (penanda kecil,
//   BATTLE_REPLAY_LAST_ID_KEY di battleReplay.ts), bukan isi replay.
//
// Aman di-import dari node (harness): kalau `indexedDB` tidak ada,
// semua fungsi mengembalikan { ok: false, error: 'IndexedDB tidak
// tersedia...' } — tidak pernah throw / crash.
//
// Perilaku saat kuota habis: put() menolak dengan QuotaExceededError —
// ditangkap, dikembalikan sebagai error, dan pemanggil (saveReplaySmart)
// fallback ke Unduh file gzip + pesan jelas. Data lama TIDAK dihapus
// otomatis — pengguna yang menghapus lewat daftar di battlevid.

import {
  formatReplayTime,
  parseReplayBytes,
  replayDownloadName,
  serializeReplayGzipped,
  type BattleReplay,
  type ReplayAnnotation,
} from './battleReplay';

export const REPLAY_IDB_NAME = 'battle2-replays';
export const REPLAY_IDB_VERSION = 2;
export const REPLAY_IDB_STORE = 'replays';
export const REPLAY_IDB_EDITS_STORE = 'edits';

export interface ReplayStoredMeta {
  id: string;
  name: string;
  createdAt: string;
  /** Durasi battle (detik). */
  duration: number;
  /** Ukuran byte gzip yang tersimpan. */
  bytes: number;
  version: number;
}

export interface ReplayStoredRecord extends ReplayStoredMeta {
  /** Byte gzip dari serializeReplayGzipped. */
  data: Uint8Array;
}

export function isIndexedDBAvailable(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    return false;
  }
}

function idbErrorMessage(e: unknown): string {
  if (e instanceof Error) {
    if (e.name === 'QuotaExceededError' || /quota/i.test(e.message)) {
      return 'Penyimpanan IndexedDB penuh (kuota browser habis).';
    }
    if (e.name === 'NotAllowedError' || /denied|not allowed|blocked/i.test(e.message)) {
      return 'IndexedDB ditolak browser (mode privat / izin diblokir).';
    }
    return e.message;
  }
  return 'IndexedDB tidak tersedia.';
}

function requestToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB gagal.'));
  });
}

function openDb(): Promise<IDBDatabase> {
  return new Promise<IDBDatabase>((resolve, reject) => {
    if (!isIndexedDBAvailable()) {
      reject(new Error('IndexedDB tidak tersedia di lingkungan ini.'));
      return;
    }
    const req = indexedDB.open(REPLAY_IDB_NAME, REPLAY_IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(REPLAY_IDB_STORE)) {
        db.createObjectStore(REPLAY_IDB_STORE, { keyPath: 'id' });
      }
      // Tahap A (DB v2): store edits baru. Store replays TIDAK dihapus.
      if (!db.objectStoreNames.contains(REPLAY_IDB_EDITS_STORE)) {
        db.createObjectStore(REPLAY_IDB_EDITS_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB gagal dibuka.'));
    req.onblocked = () => reject(new Error('IndexedDB diblokir (tab lain memakai versi lama).'));
  });
}

function replayRecordName(replay: BattleReplay): string {
  return replayDownloadName(replay).replace(/\.battlereplay\.json\.gz$/, '');
}

/** Simpan replay (v2, gzip) ke IndexedDB. */
export async function saveReplayToIndexedDB(
  replay: BattleReplay,
  name?: string,
): Promise<{ ok: true; id: string; storedBytes: number } | { ok: false; error: string }> {
  let db: IDBDatabase | null = null;
  try {
    const data = await serializeReplayGzipped(replay);
    db = await openDb();
    const id = `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const record: ReplayStoredRecord = {
      id,
      name: name ?? replayRecordName(replay),
      createdAt: replay.header.createdAt,
      duration: replay.header.duration,
      bytes: data.byteLength,
      version: replay.header.version,
      data,
    };
    const tx = db.transaction(REPLAY_IDB_STORE, 'readwrite');
    await requestToPromise(tx.objectStore(REPLAY_IDB_STORE).put(record));
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Transaksi IndexedDB gagal.'));
      tx.onabort = () => reject(tx.error ?? new Error('Transaksi IndexedDB dibatalkan.'));
    });
    return { ok: true, id, storedBytes: data.byteLength };
  } catch (e) {
    return { ok: false, error: idbErrorMessage(e) };
  } finally {
    try {
      db?.close();
    } catch {
      // ignore
    }
  }
}

/** Daftar replay tersimpan (metadata saja, tanpa isi — ringan). */
export async function listReplaysFromIndexedDB(): Promise<
  { ok: true; items: ReplayStoredMeta[] } | { ok: false; error: string }
> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    const tx = db.transaction(REPLAY_IDB_STORE, 'readonly');
    const records = await requestToPromise<ReplayStoredRecord[]>(
      tx.objectStore(REPLAY_IDB_STORE).getAll(),
    );
    const items: ReplayStoredMeta[] = records
      .map((r) => ({
        id: r.id,
        name: r.name,
        createdAt: r.createdAt,
        duration: r.duration,
        bytes: r.bytes,
        version: r.version,
      }))
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    return { ok: true, items };
  } catch (e) {
    return { ok: false, error: idbErrorMessage(e) };
  } finally {
    try {
      db?.close();
    } catch {
      // ignore
    }
  }
}

/** Muat satu replay dari IndexedDB (dekompres gzip -> validasi v1/v2). */
export async function loadReplayFromIndexedDB(
  id: string,
): Promise<{ ok: true; replay: BattleReplay; meta: ReplayStoredMeta } | { ok: false; error: string }> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    const tx = db.transaction(REPLAY_IDB_STORE, 'readonly');
    const record = await requestToPromise<ReplayStoredRecord | undefined>(
      tx.objectStore(REPLAY_IDB_STORE).get(id),
    );
    if (!record) return { ok: false, error: 'Replay tidak ditemukan di IndexedDB (mungkin sudah dihapus).' };
    const parsed = await parseReplayBytes(record.data);
    if (!parsed.ok) return { ok: false, error: 'Isi replay rusak: ' + parsed.error };
    const meta: ReplayStoredMeta = {
      id: record.id,
      name: record.name,
      createdAt: record.createdAt,
      duration: record.duration,
      bytes: record.bytes,
      version: record.version,
    };
    return { ok: true, replay: parsed.replay, meta };
  } catch (e) {
    return { ok: false, error: idbErrorMessage(e) };
  } finally {
    try {
      db?.close();
    } catch {
      // ignore
    }
  }
}

/** Hapus satu replay dari IndexedDB. */
export async function deleteReplayFromIndexedDB(id: string): Promise<{ ok: boolean; error?: string }> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    const tx = db.transaction(REPLAY_IDB_STORE, 'readwrite');
    await requestToPromise(tx.objectStore(REPLAY_IDB_STORE).delete(id));
    return { ok: true };
  } catch (e) {
    return { ok: false, error: idbErrorMessage(e) };
  } finally {
    try {
      db?.close();
    } catch {
      // ignore
    }
  }
}

/** Hapus SEMUA replay dari IndexedDB. */
export async function clearAllReplaysFromIndexedDB(): Promise<{ ok: boolean; cleared: number; error?: string }> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    const tx = db.transaction(REPLAY_IDB_STORE, 'readwrite');
    const store = tx.objectStore(REPLAY_IDB_STORE);
    const before = await requestToPromise<ReplayStoredRecord[]>(store.getAll());
    await requestToPromise(store.clear());
    return { ok: true, cleared: before.length };
  } catch (e) {
    return { ok: false, cleared: 0, error: idbErrorMessage(e) };
  } finally {
    try {
      db?.close();
    } catch {
      // ignore
    }
  }
}

/** Satu baris ringkas untuk daftar: "nama · 1:23 · 412 KB · 19 Des 2026". */
export function formatStoredReplayMeta(meta: ReplayStoredMeta): string {
  const date = new Date(meta.createdAt);
  const dateStr = Number.isNaN(date.getTime())
    ? meta.createdAt
    : date.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  const kb = meta.bytes < 1_000_000 ? `${Math.round(meta.bytes / 1000)} KB` : `${(meta.bytes / 1_000_000).toFixed(2).replace('.', ',')} MB`;
  return `${meta.name} · ${formatReplayTime(meta.duration)} · ${kb} · ${dateStr}`;
}

// ---------------------------------------------------------------------------
// Store `edits` (DB versi 2) — file edit battlevid yang disimpan per replay.
// ---------------------------------------------------------------------------

/**
 * KEPUTUSAN replayId (Tahap A): replayId = meta.id dari store `replays`
 * (id yang dipakai loadReplayFromIndexedDB) bila ada — itu kunci yang
 * stabil untuk replay yang sama di IndexedDB. Kalau replay belum pernah
 * disimpan ke IndexedDB (mis. baru dimuat dari file), pakai
 * header.mapSeed sebagai fallback. JANGAN pakai mapSeed + ':' + duration:
 * dua replay dari mapSeed yang sama + durasi sama akan bertabrakan.
 * Helper resolveReplayIdForEdit() mengkodifikasikan keputusan ini.
 */
export function resolveReplayIdForEdit(opts: { metaId?: string | null; mapSeed: string }): string {
  return opts.metaId && opts.metaId.trim() ? opts.metaId.trim() : opts.mapSeed;
}

/** id record edit: replayId + '|' + name (nama unik per replay). */
export function editRecordId(replayId: string, name: string): string {
  return replayId + '|' + name;
}

export interface BattlevidEditRecord {
  id: string;
  replayId: string;
  name: string;
  savedAt: string;
  annotations: ReplayAnnotation[];
  cameraTrack: unknown | null;
  exportSettings: unknown | null;
  renderSettings: unknown | null;
}

export interface BattlevidEditMeta {
  id: string;
  replayId: string;
  name: string;
  savedAt: string;
  annotationCount: number;
  keyframeCount: number;
}

/** Urutkan meta edit: savedAt terbaru dulu (murni, untuk harness node). */
export function sortEditMetas(items: BattlevidEditMeta[]): BattlevidEditMeta[] {
  return [...items].sort((a, b) => (a.savedAt < b.savedAt ? 1 : a.savedAt > b.savedAt ? -1 : 0));
}

function editMetaOf(rec: BattlevidEditRecord): BattlevidEditMeta {
  const kfs =
    rec.cameraTrack && typeof rec.cameraTrack === 'object'
      ? (rec.cameraTrack as { keyframes?: unknown }).keyframes
      : undefined;
  return {
    id: rec.id,
    replayId: rec.replayId,
    name: rec.name,
    savedAt: rec.savedAt,
    annotationCount: Array.isArray(rec.annotations) ? rec.annotations.length : 0,
    keyframeCount: Array.isArray(kfs) ? kfs.length : 0,
  };
}

function waitTx(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Transaksi IndexedDB gagal.'));
    tx.onabort = () => reject(tx.error ?? new Error('Transaksi IndexedDB dibatalkan.'));
  });
}

/** Simpan (atau timpa, bila id sama) satu file edit ke store `edits`. */
export async function saveEditToIndexedDB(
  rec: BattlevidEditRecord,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    const record: BattlevidEditRecord = {
      ...rec,
      id: rec.id && rec.id.trim() ? rec.id : editRecordId(rec.replayId, rec.name),
      savedAt: rec.savedAt || new Date().toISOString(),
      annotations: Array.isArray(rec.annotations) ? rec.annotations : [],
      cameraTrack: rec.cameraTrack ?? null,
      exportSettings: rec.exportSettings ?? null,
      renderSettings: rec.renderSettings ?? null,
    };
    const tx = db.transaction(REPLAY_IDB_EDITS_STORE, 'readwrite');
    await requestToPromise(tx.objectStore(REPLAY_IDB_EDITS_STORE).put(record));
    await waitTx(tx);
    return { ok: true, id: record.id };
  } catch (e) {
    return { ok: false, error: idbErrorMessage(e) };
  } finally {
    try {
      db?.close();
    } catch {
      // ignore
    }
  }
}

/** Daftar edit untuk satu replay (metadata saja), savedAt terbaru dulu. */
export async function listEditsForReplay(
  replayId: string,
): Promise<{ ok: true; items: BattlevidEditMeta[] } | { ok: false; error: string }> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    const tx = db.transaction(REPLAY_IDB_EDITS_STORE, 'readonly');
    const records = await requestToPromise<BattlevidEditRecord[]>(
      tx.objectStore(REPLAY_IDB_EDITS_STORE).getAll(),
    );
    const items = sortEditMetas(
      records.filter((r) => r.replayId === replayId).map((r) => editMetaOf(r)),
    );
    return { ok: true, items };
  } catch (e) {
    return { ok: false, error: idbErrorMessage(e) };
  } finally {
    try {
      db?.close();
    } catch {
      // ignore
    }
  }
}

/** Muat satu file edit dari store `edits`. */
export async function loadEditFromIndexedDB(
  id: string,
): Promise<{ ok: true; record: BattlevidEditRecord } | { ok: false; error: string }> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    const tx = db.transaction(REPLAY_IDB_EDITS_STORE, 'readonly');
    const record = await requestToPromise<BattlevidEditRecord | undefined>(
      tx.objectStore(REPLAY_IDB_EDITS_STORE).get(id),
    );
    if (!record) return { ok: false, error: 'File edit tidak ditemukan di IndexedDB (mungkin sudah dihapus).' };
    return { ok: true, record };
  } catch (e) {
    return { ok: false, error: idbErrorMessage(e) };
  } finally {
    try {
      db?.close();
    } catch {
      // ignore
    }
  }
}

/** Hapus satu file edit dari store `edits`. */
export async function deleteEditFromIndexedDB(id: string): Promise<{ ok: boolean; error?: string }> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    const tx = db.transaction(REPLAY_IDB_EDITS_STORE, 'readwrite');
    await requestToPromise(tx.objectStore(REPLAY_IDB_EDITS_STORE).delete(id));
    return { ok: true };
  } catch (e) {
    return { ok: false, error: idbErrorMessage(e) };
  } finally {
    try {
      db?.close();
    } catch {
      // ignore
    }
  }
}

/** Hapus SEMUA file edit untuk satu replay (dipakai saat replay dihapus). */
export async function deleteEditsForReplay(
  replayId: string,
): Promise<{ ok: boolean; deleted: number; error?: string }> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    const tx = db.transaction(REPLAY_IDB_EDITS_STORE, 'readwrite');
    const store = tx.objectStore(REPLAY_IDB_EDITS_STORE);
    const records = await requestToPromise<BattlevidEditRecord[]>(store.getAll());
    const mine = records.filter((r) => r.replayId === replayId);
    for (const r of mine) {
      await requestToPromise(store.delete(r.id));
    }
    await waitTx(tx);
    return { ok: true, deleted: mine.length };
  } catch (e) {
    return { ok: false, deleted: 0, error: idbErrorMessage(e) };
  } finally {
    try {
      db?.close();
    } catch {
      // ignore
    }
  }
}
