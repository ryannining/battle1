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


/** Optional per-theme UI chrome colours (panels/buttons/text) applied as CSS variables. */
export interface ThemeUiTheme {
  background?: string;
  panel?: string;
  panelDeep?: string;
  inset?: string;
  border?: string;
  accent?: string;
  accentText?: string;
  text?: string;
  textDim?: string;
}

export interface ThemeUnitStatsEntry {
  hp?: number; attack?: number; defense?: number; speed?: number; range?: number;
  siegeDamage?: number; soldiersPerSquad?: number; ammo?: number; turnRadius?: number; footprint?: number;
}
export type ThemeUnitStats = Partial<Record<string, ThemeUnitStatsEntry>>;

export const DEFAULT_UI_THEME: Required<ThemeUiTheme> = {
  background: '#1d1712',
  panel: '#35261b',
  panelDeep: '#241911',
  inset: '#1a120c',
  border: '#7a5c38',
  accent: '#b8822c',
  accentText: '#1a120c',
  text: '#ede0c8',
  textDim: '#b6a489',
};

const HEX = /^#[0-9a-f]{6}$/i;

export function resolveThemeUiTheme(raw?: ThemeUiTheme | null): Required<ThemeUiTheme> {
  const out = { ...DEFAULT_UI_THEME };
  if (!raw || typeof raw !== 'object') return out;
  for (const key of Object.keys(DEFAULT_UI_THEME) as (keyof ThemeUiTheme)[]) {
    const v = raw[key];
    if (typeof v === 'string' && HEX.test(v)) out[key] = v;
  }
  return out;
}

/** Push theme chrome colours to :root so index.css imperial-* classes pick them up. */
export function applyThemeUiTheme(raw?: ThemeUiTheme | null, palette?: ThemeTerrainPalette | null): void {
  if (typeof document === 'undefined') return;
  // Fallback: derive chrome from the theme's terrain palette when uiTheme is absent.
  const derived: ThemeUiTheme = palette
    ? {
        background: palette.soilRich,
        panel: palette.soilDry,
        panelDeep: palette.cliffStone,
        inset: palette.soilRich,
        border: palette.roadDirt,
        accent: palette.grassPrimary,
        textDim: palette.stonePaver,
      }
    : {};
  const ui = resolveThemeUiTheme({ ...derived, ...(raw ?? {}) });
  const root = document.documentElement.style;
  root.setProperty('--ui-bg', ui.background);
  root.setProperty('--ui-panel', ui.panel);
  root.setProperty('--ui-panel-deep', ui.panelDeep);
  root.setProperty('--ui-inset', ui.inset);
  root.setProperty('--ui-border', ui.border);
  root.setProperty('--ui-accent', ui.accent);
  root.setProperty('--ui-accent-text', ui.accentText);
  root.setProperty('--ui-text', ui.text);
  root.setProperty('--ui-text-dim', ui.textDim);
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
  uiTheme?: ThemeUiTheme;
  unitStats?: ThemeUnitStats;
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

/**
 * Static hosting fallback (launch build): when the Express server is absent
 * (plain static hosting), theme data is served from bundled files under
 * `voxel-themes/` next to index.html. Paths are relative to the page, so
 * subpath hosting (GitHub Pages, ...) keeps working.
 */
const STATIC_THEME_DIR = 'voxel-themes';

export function staticThemeUrl(file: string): string {
  const base = typeof document !== 'undefined' ? document.baseURI : './';
  return new URL(`${STATIC_THEME_DIR}/${file}`, base).toString();
}

async function fetchStaticThemeJson<T>(file: string): Promise<T> {
  const res = await fetch(staticThemeUrl(file), { cache: 'no-store' });
  if (!res.ok) throw new Error(`Static theme ${file}: HTTP ${res.status}`);
  return (await res.json()) as T;
}

/** Bundled-theme manifest shipped with the static launch build. */
async function fetchStaticThemeList(): Promise<VoxelThemeListResponse> {
  return fetchStaticThemeJson<VoxelThemeListResponse>('index.json');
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
  try {
    const res = await fetch('/api/voxel-themes');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as VoxelThemeListResponse;
  } catch (err) {
    // Static launch build: fall back to the bundled theme manifest.
    try {
      return await fetchStaticThemeList();
    } catch {
      throw err;
    }
  }
}

export async function fetchActiveServerVoxelTheme(): Promise<{ activeThemeId: string; theme: VoxelThemeData }> {
  try {
    const res = await fetch('/api/voxel-themes/active');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as { activeThemeId: string; theme: VoxelThemeData };
  } catch (err) {
    // Static launch build: manifest tells us the bundled active theme.
    try {
      const list = await fetchStaticThemeList();
      const theme = await fetchStaticThemeJson<VoxelThemeData>(`${list.activeThemeId}.json`);
      return { activeThemeId: list.activeThemeId, theme };
    } catch {
      throw err;
    }
  }
}

export async function fetchServerVoxelTheme(id: string): Promise<VoxelThemeData> {
  try {
    const res = await fetch(`/api/voxel-themes/${encodeURIComponent(id)}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as VoxelThemeData;
  } catch (err) {
    // Static launch build: fall back to the bundled theme file.
    try {
      return await fetchStaticThemeJson<VoxelThemeData>(`${encodeURIComponent(id)}.json`);
    } catch {
      throw err;
    }
  }
}

export async function saveServerVoxelTheme(
  id: string,
  payload: { name: string; entries: VoxelLibraryEntry[]; textConfig?: VoxelThemeTextConfig; projectiles?: VoxelThemeData['projectiles']; bakeSettings?: VoxelBakeSettings; music?: ThemeMusicPack; sfx?: ThemeSfxPack; factions?: ThemeFactionActor[]; terrainPalette?: ThemeTerrainPalette; uiTheme?: ThemeUiTheme; unitStats?: ThemeUnitStats; activate?: boolean },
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
  payload: { manifest: unknown; pngDataUrl: string; depthDataUrl?: string; activate?: boolean },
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
