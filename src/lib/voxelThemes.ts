import type { UnitProjectileSpec } from '../types/game';
import type { VoxelBakeSettings, VoxelCharacter, VoxelLibraryEntry } from '../types/voxel';
import type { ThemeMusicPack, ThemeSfxPack } from './audio';

export interface ThemeFactionActor {
  id: string;
  name: string;
  tag: string;
  actorName: string;
  actorTitle?: string;
  color: string;
  /** Registry ID or alias (e.g. "char.fast_assault", "char.melee") used as voxel portrait if custom voxelCharacter is omitted. */
  voxelSlot?: string;
  /** Optional dedicated voxel figure for this leader/actor portrait. */
  voxelCharacter?: VoxelCharacter;
}

export interface VoxelThemeTextConfig {
  commanderName?: string;
  commanderSubtitle?: string;
  playerFactionTag?: string;
  enemyFactionTag?: string;
  camBase?: string;
  camMid?: string;
  camEnemy?: string;
  repairTitle?: string;
  recruitTitle?: string;
  goldLabel?: string;
  grainLabel?: string;
  moneyLabel?: string;
  goodsLabel?: string;
  buffs?: Partial<Record<'fire' | 'speed' | 'defense', { name?: string; effect?: string }>>;
  units?: Partial<Record<string, { label?: string; shortLabel?: string; role?: string; count?: number; popCost?: number }>>;
  structures?: Partial<Record<string, string>>;
  projectiles?: Partial<Record<string, Partial<UnitProjectileSpec>>>;
  /** Optional fallback mirror when running against older server before restart. */
  bakeSettings?: VoxelBakeSettings;
}

export interface VoxelThemeSummary {
  id: string;
  name: string;
  updatedAt: number;
  entryCount: number;
  builtin?: boolean;
  hasBakedAtlas?: boolean;
  atlasUpToDate?: boolean;
  atlasStatusReason?: 'missing' | 'outdated_schema' | 'theme_modified' | 'bake_settings_changed';
}

export interface ThemeTerrainPalette {
  soilDry?: string;
  soilRich?: string;
  grassPrimary?: string;
  grassSecondary?: string;
  roadDirt?: string;
  stonePaver?: string;
  cliffStone?: string;
  waterShallow?: string;
  waterDeep?: string;
  hazeDay?: string;
}

export interface VoxelThemeData {
  id: string;
  name: string;
  updatedAt: number;
  entries: VoxelLibraryEntry[];
  textConfig?: VoxelThemeTextConfig;
  projectiles?: Partial<Record<string, Partial<UnitProjectileSpec>>>;
  bakeSettings?: VoxelBakeSettings;
  music?: ThemeMusicPack;
  sfx?: ThemeSfxPack;
  factions?: ThemeFactionActor[];
  terrainPalette?: ThemeTerrainPalette;
  builtinOnly?: boolean;
}

export function resolveThemeTerrainPalette(
  theme?: Pick<VoxelThemeData, 'id' | 'name' | 'terrainPalette'> | null,
): ThemeTerrainPalette | undefined {
  const explicit = theme?.terrainPalette;
  const tag = `${theme?.id ?? ''} ${theme?.name ?? ''}`.toLowerCase();
  let auto: ThemeTerrainPalette | undefined;
  if (!explicit) {
    if (/(desert|gurun|sahara|arid|dune)/.test(tag)) {
      auto = {
        soilDry: '#C9A466',
        soilRich: '#A88248',
        grassPrimary: '#A38B52',
        grassSecondary: '#B89E60',
        roadDirt: '#B89358',
        stonePaver: '#B8A88C',
        cliffStone: '#997C56',
        waterShallow: '#489AA8',
        waterDeep: '#235E73',
        hazeDay: '#E3CFA8',
      };
    } else if (/(moon|lunar|bulan)/.test(tag)) {
      auto = {
        soilDry: '#868C97',
        soilRich: '#636975',
        grassPrimary: '#707784',
        grassSecondary: '#98A0AD',
        roadDirt: '#585F6B',
        stonePaver: '#7A828F',
        cliffStone: '#525863',
        waterShallow: '#3C7B99',
        waterDeep: '#1E4663',
        hazeDay: '#8D9BAE',
      };
    }
  }
  return explicit ?? auto;
}

const LOCAL_TEXT_PREFIX = 'battle1_theme_text_v1_';
const LOCAL_BAKE_PREFIX = 'battle1_theme_bake_v1_';

export function readLocalThemeBakeSettings(themeId: string): VoxelBakeSettings | undefined {
  try {
    const raw = localStorage.getItem(`${LOCAL_BAKE_PREFIX}${themeId}`);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as VoxelBakeSettings) : undefined;
  } catch {
    return undefined;
  }
}

export function writeLocalThemeBakeSettings(themeId: string, settings: VoxelBakeSettings): void {
  try {
    localStorage.setItem(`${LOCAL_BAKE_PREFIX}${themeId}`, JSON.stringify(settings));
  } catch {
    // ignore quota errors
  }
}

export function readLocalThemeTextConfig(themeId: string): VoxelThemeTextConfig | undefined {
  try {
    const raw = localStorage.getItem(`${LOCAL_TEXT_PREFIX}${themeId}`);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as VoxelThemeTextConfig) : undefined;
  } catch {
    return undefined;
  }
}

export function writeLocalThemeTextConfig(themeId: string, config: VoxelThemeTextConfig): void {
  try {
    localStorage.setItem(`${LOCAL_TEXT_PREFIX}${themeId}`, JSON.stringify(config));
  } catch {
    // ignore quota errors
  }
}

export interface VoxelThemeListResponse {
  activeThemeId: string;
  themes: VoxelThemeSummary[];
}

export function slugifyThemeId(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export async function listServerVoxelThemes(): Promise<VoxelThemeListResponse> {
  const res = await fetch('/api/voxel-themes');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as VoxelThemeListResponse;
}

export async function fetchActiveServerVoxelTheme(): Promise<{ activeThemeId: string; theme: VoxelThemeData }> {
  const res = await fetch('/api/voxel-themes/active');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as { activeThemeId: string; theme: VoxelThemeData };
}

export async function fetchServerVoxelTheme(id: string): Promise<VoxelThemeData> {
  const res = await fetch(`/api/voxel-themes/${encodeURIComponent(id)}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as VoxelThemeData;
}

export async function saveServerVoxelTheme(
  id: string,
  payload: { name: string; entries: VoxelLibraryEntry[]; textConfig?: VoxelThemeTextConfig; projectiles?: VoxelThemeData['projectiles']; bakeSettings?: VoxelBakeSettings; music?: ThemeMusicPack; sfx?: ThemeSfxPack; factions?: ThemeFactionActor[]; terrainPalette?: ThemeTerrainPalette; activate?: boolean },
): Promise<{ ok: boolean; id: string; name: string; updatedAt: number; entryCount: number }> {
  const res = await fetch(`/api/voxel-themes/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(String((err as { error?: unknown }).error ?? `HTTP ${res.status}`));
  }
  return (await res.json()) as { ok: boolean; id: string; name: string; updatedAt: number; entryCount: number };
}

export async function saveServerVoxelThemeTextConfig(
  id: string,
  textConfig: VoxelThemeTextConfig,
): Promise<{ ok: boolean; id: string; updatedAt: number; textConfig: VoxelThemeTextConfig }> {
  writeLocalThemeTextConfig(id, textConfig);
  if (id === 'default') {
    return { ok: true, id, updatedAt: Date.now(), textConfig };
  }
  const res = await fetch(`/api/voxel-themes/${encodeURIComponent(id)}/text`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ textConfig }),
  });
  if (res.status === 404) {
    const errJson = (await res.json().catch(() => null)) as { error?: unknown } | null;
    if (!errJson?.error) {
      // Fallback for server processes started before PATCH /text existed: update via PUT /api/voxel-themes/:id
      const cur = await fetchServerVoxelTheme(id);
      const putRes = await saveServerVoxelTheme(id, {
        name: cur.name,
        entries: cur.entries ?? [],
        textConfig,
        ...(cur.projectiles ? { projectiles: cur.projectiles } : {}),
        ...(cur.bakeSettings ? { bakeSettings: cur.bakeSettings } : {}),
        activate: false,
      });
      return { ok: true, id: putRes.id, updatedAt: putRes.updatedAt, textConfig };
    }
    throw new Error(String(errJson.error));
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(String((err as { error?: unknown }).error ?? `HTTP ${res.status}`));
  }
  return (await res.json()) as { ok: boolean; id: string; updatedAt: number; textConfig: VoxelThemeTextConfig };
}

export async function saveServerVoxelThemeBakeSettings(
  id: string,
  bakeSettings: VoxelBakeSettings,
  fallbackTextConfig?: VoxelThemeTextConfig,
): Promise<{ ok: boolean; id: string; name?: string; updatedAt: number; bakeSettings: VoxelBakeSettings; usedTextFallback?: boolean }> {
  writeLocalThemeBakeSettings(id, bakeSettings);
  const res = await fetch(`/api/voxel-themes/${encodeURIComponent(id)}/bake-settings`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bakeSettings }),
  });
  if (res.status === 404) {
    if (id === 'default') {
      return { ok: true, id, updatedAt: Date.now(), bakeSettings, usedTextFallback: true };
    }
    // Fallback for dev server processes started before /bake-settings route existed:
    // store bakeSettings inside textConfig (falling back to PUT if PATCH /text is also missing).
    const cur = await fetchServerVoxelTheme(id).catch(() => null);
    const nextTc: VoxelThemeTextConfig = { ...(cur?.textConfig ?? fallbackTextConfig ?? {}), bakeSettings };
    const textRes = await saveServerVoxelThemeTextConfig(id, nextTc);
    return { ok: true, id, updatedAt: textRes.updatedAt, bakeSettings, usedTextFallback: true };
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(String((err as { error?: unknown }).error ?? `HTTP ${res.status}`));
  }
  return (await res.json()) as { ok: boolean; id: string; name?: string; updatedAt: number; bakeSettings: VoxelBakeSettings };
}

export async function saveServerVoxelThemeAtlas(
  id: string,
  payload: { manifest: unknown; pngDataUrl: string; activate?: boolean },
): Promise<{ ok: boolean; id: string; bytes: number }> {
  const res = await fetch(`/api/voxel-themes/${encodeURIComponent(id)}/atlas`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(String((err as { error?: unknown }).error ?? `HTTP ${res.status}`));
  }
  return (await res.json()) as { ok: boolean; id: string; bytes: number };
}

export async function activateServerVoxelTheme(id: string): Promise<void> {
  const res = await fetch(`/api/voxel-themes/${encodeURIComponent(id)}/activate`, {
    method: 'POST',
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(String((err as { error?: unknown }).error ?? `HTTP ${res.status}`));
  }
}

export async function deleteServerVoxelTheme(id: string): Promise<void> {
  const res = await fetch(`/api/voxel-themes/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(String((err as { error?: unknown }).error ?? `HTTP ${res.status}`));
  }
}
