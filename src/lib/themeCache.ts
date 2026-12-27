import type { BattleThemeId } from '../types/game';
import { normalizeVoxelBakeSettings, type VoxelBakeSettings } from '../types/voxel';
import { buildPixelSpriteAtlas, type PixelSpriteAtlas } from '../engine/spriteAtlas';
import { fetchServerVoxelTheme, onThemeCacheInvalidate, type VoxelThemeData } from './voxelThemes';

interface CachedAtlasEntry {
  atlas: PixelSpriteAtlas;
  themeId: string;
  battleTheme: BattleThemeId;
  staleReason?: string;
}

const themeDataCache = new Map<string, VoxelThemeData>();
const themeDataInflight = new Map<string, Promise<VoxelThemeData>>();

const atlasCache = new Map<string, CachedAtlasEntry>();
const atlasInflight = new Map<string, Promise<PixelSpriteAtlas>>();

const DEFAULT_VOXEL_THEME_ID = 'kerajaan_nobunaga';

function resolveThemeCacheId(themeId?: string): string {
  return !themeId || themeId === 'default' ? DEFAULT_VOXEL_THEME_ID : themeId;
}

function atlasCacheKey(themeId: string, battleTheme: BattleThemeId): string {
  return `${themeId}:${battleTheme}`;
}

export function getCachedThemeData(themeId: string): VoxelThemeData | undefined {
  if (!themeId) return undefined;
  return themeDataCache.get(resolveThemeCacheId(themeId));
}

export function setCachedThemeData(themeId: string, data: VoxelThemeData): void {
  if (!themeId || !data) return;
  themeDataCache.set(resolveThemeCacheId(themeId), data);
}

export function fetchCachedThemeData(themeId: string): Promise<VoxelThemeData> {
  const key = resolveThemeCacheId(themeId);
  const hit = themeDataCache.get(key);
  if (hit) return Promise.resolve(hit);

  const pending = themeDataInflight.get(key);
  if (pending) return pending;

  const promise = fetchServerVoxelTheme(key)
    .then((data) => {
      themeDataCache.set(key, data);
      themeDataInflight.delete(key);
      return data;
    })
    .catch((err) => {
      themeDataInflight.delete(key);
      throw err;
    });

  themeDataInflight.set(key, promise);
  return promise;
}

/** Fire-and-forget warm-up so selecting a guest theme starts caching immediately. */
export function preloadThemeData(themeId: string): void {
  if (!themeId || themeDataCache.has(themeId) || themeDataInflight.has(themeId)) return;
  void fetchCachedThemeData(themeId).catch(() => {
    // Ignore pre-warm errors; real load reports errors if needed.
  });
}

export function getCachedSpriteAtlas(
  themeId: string,
  battleTheme: BattleThemeId = 'three_kingdoms',
): PixelSpriteAtlas | undefined {
  const entry = atlasCache.get(atlasCacheKey(resolveThemeCacheId(themeId), battleTheme));
  return entry?.atlas;
}

/**
 * Load a theme's pre-baked PixelSpriteAtlas with in-memory caching.
 * Always uses allowBake: false so differing bakeSettings between themes
 * are left as-is and never force a re-bake.
 */
export function loadCachedSpriteAtlas(
  themeId: string,
  battleTheme: BattleThemeId = 'three_kingdoms',
  onProgress?: (progress: number, label?: string) => void,
): Promise<PixelSpriteAtlas> {
  const safeId = resolveThemeCacheId(themeId);
  const key = atlasCacheKey(safeId, battleTheme);

  const cached = atlasCache.get(key);
  if (cached) {
    onProgress?.(1, 'cached');
    return Promise.resolve(cached.atlas);
  }

  const pending = atlasInflight.get(key);
  if (pending) {
    return pending;
  }

  const promise = new Promise<PixelSpriteAtlas>((resolve, reject) => {
    const atlas = buildPixelSpriteAtlas();
    atlas.loadNanoBananaSheets(
      () => {
        const info = atlas.getLoadInfo();
        atlasCache.set(key, {
          atlas,
          themeId: safeId,
          battleTheme,
          staleReason: info.staleReason,
        });
        atlasInflight.delete(key);
        resolve(atlas);
      },
      safeId,
      onProgress,
      battleTheme,
      {
        allowBake: false,
        onError: (reason) => {
          atlasInflight.delete(key);
          reject(new Error(reason));
        },
      },
    );
  });

  atlasInflight.set(key, promise);
  return promise;
}

export function invalidateThemeCache(themeId: string, opts?: { atlas?: boolean }): void {
  const key = resolveThemeCacheId(themeId);
  themeDataCache.delete(key);
  themeDataInflight.delete(key);
  if (opts?.atlas !== false) {
    const prefix = `${key}:`;
    for (const k of atlasCache.keys()) {
      if (k.startsWith(prefix)) atlasCache.delete(k);
    }
    for (const k of atlasInflight.keys()) {
      if (k.startsWith(prefix)) atlasInflight.delete(k);
    }
  }
}

export function clearAllThemeCaches(): void {
  themeDataCache.clear();
  themeDataInflight.clear();
  atlasCache.clear();
  atlasInflight.clear();
}

/**
 * Gently precache theme JSON data + pre-baked sprite atlases in the background
 * (e.g. while the player is on the main menu). Runs atlases sequentially so it
 * never freezes the UI thread and skips themes without a baked atlas.
 */
export async function precacheThemes(
  themes: Array<{ id: string; hasBakedAtlas?: boolean }>,
  opts?: {
    priorityThemeId?: string;
    battleTheme?: BattleThemeId;
    shouldCancel?: () => boolean;
    onProgress?: (done: number, total: number) => void;
  },
): Promise<void> {
  const battleTheme = opts?.battleTheme ?? 'three_kingdoms';
  const ordered = [...themes].sort((a, b) => {
    if (a.id === opts?.priorityThemeId) return -1;
    if (b.id === opts?.priorityThemeId) return 1;
    return 0;
  });
  const total = ordered.length;
  let done = 0;

  for (const t of ordered) {
    if (opts?.shouldCancel?.()) return;
    try {
      await fetchCachedThemeData(t.id);
    } catch {
      // Ignore individual theme fetch failures during background precache
    }
    if (opts?.shouldCancel?.()) return;
    if (t.hasBakedAtlas !== false) {
      try {
        await loadCachedSpriteAtlas(t.id, battleTheme);
      } catch {
        // Ignore missing/unbaked atlas errors during background precache
      }
    }
    done += 1;
    opts?.onProgress?.(done, total);
    // Yield briefly to keep the main menu responsive
    await new Promise<void>((r) => setTimeout(r, 16));
  }
}

onThemeCacheInvalidate((id, opts) => {
  invalidateThemeCache(id, opts);
});

/** Deterministic hash key for a theme's lighting/bake settings so multiple baked variants can coexist in memory cache. */
export function bakeSettingsHash(bs?: Partial<VoxelBakeSettings> | null): string {
  const n = normalizeVoxelBakeSettings(bs ?? undefined);
  const raw = [
    n.sunIntensity.toFixed(2),
    n.ambientIntensity.toFixed(2),
    n.sunAzimuth,
    n.sunElevation,
    n.aoRays,
    n.gamma.toFixed(2),
    n.sharpen ? 1 : 0,
    n.maxSupersample,
  ].join('|');
  let h = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

const bakedVariantCache = new Map<string, PixelSpriteAtlas>();

export function getCachedBakeVariant(
  themeId: string,
  bakeSettings: Partial<VoxelBakeSettings>,
): { atlas: PixelSpriteAtlas; hash: string } | null {
  const hash = bakeSettingsHash(bakeSettings);
  const atlas = bakedVariantCache.get(`${resolveThemeCacheId(themeId)}:${hash}`);
  return atlas ? { atlas, hash } : null;
}

export function clearBakeVariantCache(themeId?: string): number {
  if (!themeId) {
    const n = bakedVariantCache.size;
    bakedVariantCache.clear();
    return n;
  }
  const prefix = `${themeId}:`;
  let removed = 0;
  for (const k of Array.from(bakedVariantCache.keys())) {
    if (k.startsWith(prefix)) {
      bakedVariantCache.delete(k);
      removed++;
    }
  }
  return removed;
}

export function listCachedBakeVariants(themeId: string): string[] {
  const prefix = `${themeId}:`;
  const out: string[] = [];
  for (const k of bakedVariantCache.keys()) {
    if (k.startsWith(prefix)) out.push(k.slice(prefix.length));
  }
  return out;
}

/**
 * Live-bake a theme with custom bakeSettings (e.g. Night / Dusk / Dawn) and cache it
 * under `${themeId}:${bakeSettingsHash}` without modifying battle2's original atlas files.
 */
export function bakeAndCacheThemeAtlas(
  themeId: string,
  bakeSettings: Partial<VoxelBakeSettings>,
  battleTheme: BattleThemeId = 'three_kingdoms',
  onProgress?: (progress: number, label?: string) => void,
): Promise<{ atlas: PixelSpriteAtlas; hash: string }> {
  const safeId = resolveThemeCacheId(themeId);
  const normalized = normalizeVoxelBakeSettings(bakeSettings);
  const hash = bakeSettingsHash(normalized);
  const key = `${safeId}:${hash}`;

  const existing = bakedVariantCache.get(key);
  if (existing) {
    onProgress?.(1, 'cached');
    return Promise.resolve({ atlas: existing, hash });
  }

  return new Promise((resolve, reject) => {
    const atlas = buildPixelSpriteAtlas();
    // Temporarily seed local override so spriteAtlas.loadNanoBananaSheets picks up the requested lighting
    const lsKey = `battle1_theme_bake_v1_${safeId}`;
    const prevRaw = typeof localStorage !== 'undefined' ? localStorage.getItem(lsKey) : null;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(lsKey, JSON.stringify(normalized));
      }
    } catch {
      // ignore storage quota
    }
    const restore = () => {
      try {
        if (typeof localStorage !== 'undefined') {
          if (prevRaw === null) localStorage.removeItem(lsKey);
          else localStorage.setItem(lsKey, prevRaw);
        }
      } catch {
        // ignore
      }
    };
    atlas.loadNanoBananaSheets(
      () => {
        restore();
        bakedVariantCache.set(key, atlas);
        atlasCache.set(atlasCacheKey(safeId, battleTheme), {
          atlas,
          themeId: safeId,
          battleTheme,
        });
        resolve({ atlas, hash });
      },
      safeId,
      onProgress,
      battleTheme,
      {
        allowBake: true,
        onError: (reason) => {
          restore();
          reject(new Error(reason));
        },
      },
    );
  });
}
