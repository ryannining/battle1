import {
  DEFAULT_TERRAIN_GEN,
  type FortressMapData,
  type MapFaunaSpec,
  type MapScatterSpec,
  type MapTreeSpec,
  type TerrainGenOptions,
} from '../types/game';
import { TREE_MAX_HP } from './landscapeGenerator';

/**
 * File peta pulau JSON (diekspor dari playground public/terrainv1.html).
 * Berisi heightmap, posisi flora/fauna, dan semua pengaturan terrain.
 * Dipakai bersama oleh playground, Battle Sandbox, dan game (skirmish).
 */
export const ISLAND_MAP_FORMAT = 'terrainv1-island';

export interface IslandFaunaSpec extends MapFaunaSpec {
  homeX?: number;
  homeY?: number;
  dir?: number;
  seed?: number;
}

export interface IslandMapFile {
  format: string;
  version: number;
  name?: string;
  createdAt?: string;
  worldSize: number;
  heightSize: number;
  waterLevel: number;
  terrainGen?: TerrainGenOptions;
  params?: Record<string, unknown>;
  heightmap: number[];
  terrainMasks?: number[];
  trees?: MapTreeSpec[];
  scatters?: MapScatterSpec[];
  fauna?: IslandFaunaSpec[];
}

/** true bila objek JSON terlihat seperti file peta pulau. */
export function isIslandMapJson(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return false;
  const r = raw as Partial<IslandMapFile>;
  if (r.format === ISLAND_MAP_FORMAT) return true;
  return (
    Array.isArray(r.heightmap) &&
    typeof r.worldSize === 'number' &&
    typeof r.heightSize === 'number' &&
    r.heightmap.length === r.heightSize * r.heightSize
  );
}

/** Validasi + normalisasi file peta pulau. Melempar Error berpesan jelas bila rusak. */
export function parseIslandMapFile(raw: unknown): IslandMapFile {
  if (!isIslandMapJson(raw)) {
    throw new Error('File bukan peta pulau (format terrainv1-island)');
  }
  const r = raw as Partial<IslandMapFile>;
  const worldSize = Number(r.worldSize);
  const heightSize = Number(r.heightSize);
  if (!(worldSize >= 200) || !(heightSize >= 16) || !Array.isArray(r.heightmap)) {
    throw new Error('Peta pulau tidak punya worldSize/heightSize/heightmap yang valid');
  }
  if (r.heightmap.length !== heightSize * heightSize) {
    throw new Error(`Ukuran heightmap tidak cocok (${r.heightmap.length} vs ${heightSize * heightSize})`);
  }
  const hm = r.heightmap.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0));
  return {
    format: ISLAND_MAP_FORMAT,
    version: Number(r.version) || 1,
    name: typeof r.name === 'string' ? r.name : 'pulau',
    createdAt: typeof r.createdAt === 'string' ? r.createdAt : undefined,
    worldSize,
    heightSize,
    waterLevel: typeof r.waterLevel === 'number' ? r.waterLevel : (r.terrainGen?.waterLevel ?? -3),
    terrainGen: r.terrainGen,
    params: r.params,
    heightmap: hm,
    terrainMasks: Array.isArray(r.terrainMasks) ? r.terrainMasks : undefined,
    trees: Array.isArray(r.trees) ? r.trees : undefined,
    scatters: Array.isArray(r.scatters) ? r.scatters : undefined,
    fauna: Array.isArray(r.fauna) ? r.fauna : undefined,
  };
}

/** Bilinear sample heightmap square (srcSize x srcSize) di koordinat grid pecahan. */
function sampleHeightBilinear(hm: number[], srcSize: number, u: number, v: number): number {
  const maxI = srcSize - 1;
  const x = Math.max(0, Math.min(maxI, u));
  const y = Math.max(0, Math.min(maxI, v));
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(maxI, x0 + 1);
  const y1 = Math.min(maxI, y0 + 1);
  const fx = x - x0;
  const fy = y - y0;
  const h00 = hm[y0 * srcSize + x0];
  const h10 = hm[y0 * srcSize + x1];
  const h01 = hm[y1 * srcSize + x0];
  const h11 = hm[y1 * srcSize + x1];
  return (h00 * (1 - fx) + h10 * fx) * (1 - fy) + (h01 * (1 - fx) + h11 * fx) * fy;
}

/**
 * Gabungkan peta pulau impor ke layout skirmish (benteng, jalan, slot tempur).
 * Heightmap pulau di-resample ke ukuran peta skirmish, lalu tapak benteng diratakan.
 */
export function buildIslandSkirmishMap(file: IslandMapFile, base: FortressMapData): FortressMapData {
  const ws = base.worldSize ?? 1600;
  const hs = base.heightSize ?? 320;
  const iws = file.worldSize;
  const ihs = file.heightSize;
  const ihm = file.heightmap;
  const out: number[] = new Array(hs * hs);
  for (let y = 0; y < hs; y++) {
    const v = (y / (hs - 1)) * (ihs - 1);
    for (let x = 0; x < hs; x++) {
      const u = (x / (hs - 1)) * (ihs - 1);
      out[y * hs + x] = sampleHeightBilinear(ihm, ihs, u, v);
    }
  }
  const wl = file.waterLevel ?? -3;
  const padH = wl + Math.max(8, file.terrainGen?.cliffHeight ?? 7);
  // Ratakan tapak tiap benteng (dan fade di tepinya) supaya bangunan & gerbang duduk rata.
  for (const tb of base.townBounds ?? []) {
    const cx = tb.centerX;
    const cy = tb.centerY;
    const r0 = Math.max(tb.maxX - tb.minX, tb.maxY - tb.minY) * 0.5 + 44;
    const r1 = r0 + 70;
    const minX = Math.max(0, Math.floor(((cx - r1) / ws) * (hs - 1)));
    const maxX = Math.min(hs - 1, Math.ceil(((cx + r1) / ws) * (hs - 1)));
    const minY = Math.max(0, Math.floor(((cy - r1) / ws) * (hs - 1)));
    const maxY = Math.min(hs - 1, Math.ceil(((cy + r1) / ws) * (hs - 1)));
    for (let y = minY; y <= maxY; y++) {
      const wy = (y / (hs - 1)) * ws;
      for (let x = minX; x <= maxX; x++) {
        const wx = (x / (hs - 1)) * ws;
        const d = Math.hypot(wx - cx, wy - cy);
        if (d >= r1) continue;
        if (d <= r0) {
          out[y * hs + x] = padH;
        } else {
          const t = (d - r0) / (r1 - r0);
          const s = t * t * (3 - 2 * t);
          out[y * hs + x] = padH * (1 - s) + out[y * hs + x] * s;
        }
      }
    }
  }
  const scale = ws / iws;
  const gen: TerrainGenOptions = {
    ...DEFAULT_TERRAIN_GEN,
    ...(file.terrainGen ?? {}),
    seed: file.terrainGen?.seed ?? 0,
    waterLevel: wl,
    // Heightmap pulau sudah memuat danau/laut: generator tidak boleh mengukir lagi.
    islandMode: false,
    archipelago: false,
    lakeCount: 0,
    riverCount: 0,
  };
  return {
    ...base,
    id: `${base.id}_island`,
    title: `${base.title} · Pulau ${file.name ?? ''}`.trim(),
    worldSize: ws,
    heightSize: hs,
    heightmap: out.map((v) => Number(v.toFixed(2))),
    terrainGen: gen,
    placedTrees: (file.trees ?? []).map((t) => ({ ...t, x: t.x * scale, y: t.y * scale })),
    placedScatters: (file.scatters ?? []).map((s) => ({ ...s, x: s.x * scale, y: s.y * scale })),
    placedFauna: (file.fauna ?? []).map((f) => ({ ...f, x: f.x * scale, y: f.y * scale })),
    islandName: file.name,
  };
}

/** Data scene Battle Sandbox dari file peta pulau (heightmap, flora, fauna, setting). */
export function islandMapToSandboxScene(file: IslandMapFile, themeId: string) {
  const gen: TerrainGenOptions = {
    ...DEFAULT_TERRAIN_GEN,
    ...(file.terrainGen ?? {}),
    waterLevel: file.waterLevel ?? file.terrainGen?.waterLevel ?? -3,
  };
  return {
    version: 1 as const,
    name: `pulau-${(file.name ?? 'impor').toLowerCase().replace(/[^a-z0-9_-]+/g, '-')}`,
    worldSize: file.worldSize,
    heightSize: file.heightSize,
    mainThemeId: themeId,
    weather: 'clear' as const,
    timeOfDay: 'noon' as const,
    terrainBlendRadius: 220,
    terrainSeed: String(file.params?.seed ?? file.name ?? 'ISLAND'),
    terrainGen: gen,
    heightmap: file.heightmap.map((v) => Number(v.toFixed(2))),
    bakeSettings: undefined,
    splines: [],
    structures: [],
    trees: (file.trees ?? []).map((t) => ({ ...t, hp: TREE_MAX_HP, maxHp: TREE_MAX_HP, collapsed: false })),
    scatters: file.scatters ?? [],
    groups: [],
  };
}
