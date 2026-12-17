import type { BakeManifestFrame } from '../engine/voxel';

/**
 * IndexedDB cache for per-asset baked sprite sheets, so "Bake" only rebakes
 * assets whose geometry/overrides changed. Lighting is deliberately NOT part
 * of the key: stale-lighting sheets stay valid (and cheap) until the user
 * triggers a Full Bake. The UI warns when lighting drifted.
 */
const DB_NAME = 'battle1_voxel_bake_v1';
const STORE = 'sheets';

export interface BakeSheetKeyInput {
  registryId: string;
  character: unknown;
  angles: number[];
  anims: string[];
  framesPerClip: number;
  groundShadow: boolean;
  ppv: number;
  cacheScope?: string;
  /** Extra geometry-affecting tag (e.g. ruin tuning for rubble sheets). */
  tag?: string;
}

const hashJson = (value: unknown): string => {
  const json = JSON.stringify(value ?? {});
  let h = 5381;
  for (let i = 0; i < json.length; i++) h = ((h << 5) + h + json.charCodeAt(i)) >>> 0;
  return `${json.length.toString(36)}.${h.toString(36)}`;
};

export function bakeSheetKey(i: BakeSheetKeyInput): string {
  return [
    'v1',
    i.cacheScope ?? 'default',
    i.registryId,
    hashJson(i.character),
    i.angles.join(','),
    i.anims.join(','),
    i.framesPerClip,
    i.groundShadow ? 1 : 0,
    i.ppv.toFixed(2),
    i.tag ?? '',
  ].join('|');
}

interface StoredSheet {
  blob: Blob;
  frames: BakeManifestFrame[];
  at: number;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

const openDb = (): Promise<IDBDatabase | null> => {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    });
  }
  return dbPromise;
};

export interface LoadedBakeSheet {
  bitmap: ImageBitmap;
  frames: BakeManifestFrame[];
}

export async function loadBakeSheet(key: string): Promise<LoadedBakeSheet | null> {
  const db = await openDb();
  if (!db) return null;
  const rec = await new Promise<StoredSheet | null>((resolve) => {
    try {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
      req.onsuccess = () => resolve((req.result as StoredSheet | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  if (!rec?.blob || !Array.isArray(rec.frames)) return null;
  try {
    return { bitmap: await createImageBitmap(rec.blob), frames: rec.frames };
  } catch {
    return null;
  }
}

export async function storeBakeSheet(key: string, canvas: HTMLCanvasElement, frames: BakeManifestFrame[]): Promise<void> {
  const db = await openDb();
  if (!db) return;
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
  if (!blob) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put({ blob, frames, at: Date.now() } satisfies StoredSheet, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/** Drop every cached sheet (used by destructive resets / debugging). */
export async function clearBakeSheets(): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
