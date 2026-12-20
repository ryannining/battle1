import { BakeSettings, BgMode, VoxelAsset } from './types';

export interface ActiveAssetBridgePayload {
  asset: VoxelAsset;
  settings?: Partial<BakeSettings>;
  dirId?: number;
  activeAnim?: string;
  bg?: BgMode;
  savedAt: number;
}

const LS_KEY = 'voxelbake_active_asset_v1';
const IDB_NAME = 'voxelbake_bridge';
const IDB_STORE = 'active';
const IDB_KEY = 'current';

function openBridgeDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open bridge DB'));
  });
}

export function saveActiveAssetBridgeSync(payload: ActiveAssetBridgePayload): void {
  const json = JSON.stringify(payload);
  try {
    localStorage.setItem(LS_KEY, json);
  } catch {
    // JSON exceeds localStorage quota (~5MB); clear stale entry so IndexedDB is used
    try {
      localStorage.setItem(LS_KEY, JSON.stringify({ idb: true, savedAt: payload.savedAt }));
    } catch {
      try {
        localStorage.removeItem(LS_KEY);
      } catch {
        // ignore storage restrictions
      }
    }
  }
}

export async function saveActiveAssetBridge(payload: ActiveAssetBridgePayload): Promise<void> {
  saveActiveAssetBridgeSync(payload);
  try {
    const db = await openBridgeDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(payload, IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Fallback already handled via localStorage when possible
  }
}

export async function loadActiveAssetBridge(): Promise<ActiveAssetBridgePayload | null> {
  let lsParsed: (ActiveAssetBridgePayload & { idb?: boolean }) | null = null;
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      lsParsed = JSON.parse(raw) as ActiveAssetBridgePayload & { idb?: boolean };
      if (lsParsed && !lsParsed.idb && lsParsed.asset?.parts && lsParsed.asset?.palette) {
        return lsParsed;
      }
    }
  } catch {
    // ignore invalid localStorage entry
  }

  try {
    const db = await openBridgeDb();
    const record = await new Promise<ActiveAssetBridgePayload | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => resolve((req.result as ActiveAssetBridgePayload | undefined) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (record && record.asset?.parts && record.asset?.palette) {
      return record;
    }
  } catch {
    // ignore IDB errors
  }

  return null;
}
