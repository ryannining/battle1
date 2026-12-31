import type { BattleThemeId, UnitImpactFxSpec, UnitProjectileSpec } from '../types/game';
import type { VoxelBakeSettings, VoxelCharacter, VoxelLibraryEntry, VoxelPTBakeSettings } from '../types/voxel';
import type { ThemeMusicPack, ThemeSfxPack } from './audio';
import { buildV4BoundsProxy } from '../standalone/voxelSources';
import { expandDustforgeToForgeV4, isDustforgeAsset } from '../standalone/svgCadExpand';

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
  /** Exchange rate for Trade button: how many Goods equal 1 Gold (default 2 = 2 Goods -> 1 Gold). */
  goodsPerGoldRate?: number;
  buffs?: Partial<Record<'fire' | 'speed' | 'defense', { name?: string; effect?: string }>>;
  units?: Partial<Record<string, { label?: string; shortLabel?: string; role?: string; count?: number; popCost?: number; goldCost?: number; grainCost?: number }>>;
  structures?: Partial<Record<string, string>>;
  projectiles?: Partial<Record<string, Partial<UnitProjectileSpec>>>;
  impactFx?: Partial<Record<string, UnitImpactFxSpec>>;
  /** Formation density multiplier (1 = default; >1 packs squads tighter, <1 spreads them out). */
  formationDensity?: number;
  /** Autonomous retreat likelihood % (0 = almost never, 100 = breaks easily). Default 20 = extreme morale only. */
  retreatChancePct?: number;
  /** Multiplier HP bangunan/tembok (1 = default 950/1500/2400; 4.2 ≈ tembok 3990 = 20× serangan trebuchet). */
  structureHpMult?: number;
  /** Optional fallback mirror when running against older server before restart. */
  bakeSettings?: VoxelBakeSettings;
  ptBakeSettings?: VoxelPTBakeSettings;
}

export interface VoxelThemeSummary {
  id: string;
  name: string;
  updatedAt: number;
  entryCount: number;
  builtin?: boolean;
  hasBakedAtlas?: boolean;
  atlasUpToDate?: boolean;
  atlasStatusReason?: 'missing' | 'outdated_schema' | 'theme_modified' | 'bake_settings_changed' | 'incomplete';
  /** Slot musik .wav yang tersedia (menu/battle/victory/defeat). */
  musicSlots?: string[];
}

/** Tebakan tema voxel dari battleTheme — dipakai battlevid untuk replay LAMA
 *  yang belum menyimpan themeId di header (sebelum 20 Des 2026). */
export const BATTLE_THEME_VOXEL_FALLBACK: Record<string, string> = {
  three_kingdoms: 'kerajaan_nobunaga',
  grand_kingdom: 'kerajaan_nobunaga',
  wars_on_mars: 'kerajaan_nobunaga',
};

/** Dari mana themeId diputuskan (urutan prioritas, 20 Des 2026 — Ryan: "pas rekam
 *  harus tau temanya"): 'override' = dropdown Ryan, 'recorded' = header.themeId
 *  yang tersimpan saat REC ditekan (paling benar), 'battleTheme' = tebakan dari
 *  battleTheme untuk replay lama tanpa themeId, 'server' = tema aktif server
 *  (hanya bila keduanya kosong/tidak dikenal — server :3000 dipakai bersama,
 *  tema aktifnya bisa Moon padahal replay ini Majapahit), 'default'. */
export type ThemeResolveSource = 'override' | 'recorded' | 'battleTheme' | 'server' | 'default';

/** Keputusan tema MURNI (tanpa fetch/DOM) supaya bisa diuji harness node. */
export function decideThemeId(input: {
  preferred?: string | null;
  recordedThemeId?: string | null;
  battleTheme?: string | null;
  activeThemeId?: string | null;
}): { themeId: string; source: ThemeResolveSource } {
  const trim = (v?: string | null): string | undefined =>
    typeof v === 'string' && v.trim() ? v.trim() : undefined;
  const preferred = trim(input.preferred);
  if (preferred) return { themeId: preferred, source: 'override' };
  const recorded = trim(input.recordedThemeId);
  if (recorded) return { themeId: recorded, source: 'recorded' };
  const fb = input.battleTheme ? BATTLE_THEME_VOXEL_FALLBACK[input.battleTheme] : undefined;
  if (fb) return { themeId: fb, source: 'battleTheme' };
  const active = trim(input.activeThemeId);
  if (active) return { themeId: active, source: 'server' };
  return { themeId: 'kerajaan_nobunaga', source: 'default' };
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
  /**
   * Ryan 19 Des: kontras/variasi tekstur detail tanah (0 = lembut/datar,
   * 1 = standar, 2 = kasar). Mengatur amplitudo noise micro-voxel di TERRAIN_FS
   * dan preview bake palet tanah. Disimpan bersama tema.
   */
  detailContrast?: number;
}

export type ThemeTerrainPaletteKey = keyof Required<ThemeTerrainPalette>;

/** Key warna palet tanah saja (bukan field numerik seperti detailContrast). */
export type TerrainColorKey = Exclude<ThemeTerrainPaletteKey, 'detailContrast'>;

export interface TerrainPaletteField {
  key: TerrainColorKey;
  labelId: string;
  labelEn: string;
  defaultValue: string;
}

export const TERRAIN_PALETTE_FIELDS: readonly TerrainPaletteField[] = [
  { key: 'soilDry', labelId: 'Tanah Kering', labelEn: 'Dry Soil', defaultValue: '#A98B5E' },
  { key: 'soilRich', labelId: 'Tanah Subur', labelEn: 'Rich Soil', defaultValue: '#8C6B43' },
  { key: 'grassPrimary', labelId: 'Rumput Utama', labelEn: 'Grass Primary', defaultValue: '#6E7A48' },
  { key: 'grassSecondary', labelId: 'Rumput Sekunder', labelEn: 'Grass Secondary', defaultValue: '#8A9558' },
  { key: 'roadDirt', labelId: 'Jalan Tanah', labelEn: 'Dirt Road', defaultValue: '#9C7B52' },
  { key: 'stonePaver', labelId: 'Batu Perkerasan', labelEn: 'Stone Paver', defaultValue: '#8C7A5E' },
  { key: 'cliffStone', labelId: 'Batu Tebing', labelEn: 'Cliff Stone', defaultValue: '#6E5A40' },
  { key: 'waterShallow', labelId: 'Air Dangkal', labelEn: 'Shallow Water', defaultValue: '#5F8C86' },
  { key: 'waterDeep', labelId: 'Air Dalam', labelEn: 'Deep Water', defaultValue: '#2F5A5A' },
  { key: 'hazeDay', labelId: 'Kabut Siang', labelEn: 'Day Haze', defaultValue: '#D8C08A' },
] as const;

export const DEFAULT_TERRAIN_PALETTE: Required<ThemeTerrainPalette> = {
  ...Object.fromEntries(TERRAIN_PALETTE_FIELDS.map((f) => [f.key, f.defaultValue])),
  detailContrast: 1,
} as Required<ThemeTerrainPalette>;

const TERRAIN_HEX = /^#[0-9a-f]{6}$/i;

/** Fill missing/invalid terrain palette entries with canonical defaults. */
export function normalizeThemeTerrainPalette(
  raw?: Partial<ThemeTerrainPalette> | Record<string, unknown> | null,
): Required<ThemeTerrainPalette> {
  const out: Required<ThemeTerrainPalette> = { ...DEFAULT_TERRAIN_PALETTE };
  if (!raw || typeof raw !== 'object') return out;
  for (const field of TERRAIN_PALETTE_FIELDS) {
    const value = (raw as Record<string, unknown>)[field.key];
    if (typeof value === 'string' && TERRAIN_HEX.test(value.trim())) {
      out[field.key] = value.trim().toLowerCase();
    }
  }
  // Ryan 19 Des: kontras tekstur detail (0..2, default 1) ikut dinormalisasi
  // supaya tersimpan & terbaca konsisten di tema.
  const dc = (raw as Record<string, unknown>).detailContrast;
  out.detailContrast = typeof dc === 'number' && Number.isFinite(dc) ? Math.min(2, Math.max(0, dc)) : 1;
  return out;
}

export function terrainPaletteEquals(
  a?: Partial<ThemeTerrainPalette> | null,
  b?: Partial<ThemeTerrainPalette> | null,
): boolean {
  return JSON.stringify(normalizeThemeTerrainPalette(a)) === JSON.stringify(normalizeThemeTerrainPalette(b));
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
  attackRate?: number;
  /** Sebaran tembak dalam world unit (0 = presisi penuh). Default heuristik: AoE ≥10u → 20, laser → 6, lainnya 16. */
  scatter?: number;
  /** Kemungkinan mundur/ngeper 0..100 untuk unit ini (default: textConfig.retreatChancePct global = 20). */
  retreatChancePct?: number;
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

export interface UiThemePreset {
  id: string;
  name: string;
  enName: string;
  theme: Required<ThemeUiTheme>;
}

export const UI_THEME_PRESETS: UiThemePreset[] = [
  {
    id: 'mahogany_bronze',
    name: 'Mahoni Perunggu',
    enName: 'Mahogany Bronze',
    theme: { ...DEFAULT_UI_THEME },
  },
  {
    id: 'obsidian_gold',
    name: 'Obsidian Emas',
    enName: 'Obsidian Gold',
    theme: {
      background: '#0d0e12',
      panel: '#1d1f26',
      panelDeep: '#14151b',
      inset: '#090a0d',
      border: '#63532d',
      accent: '#d4a13e',
      accentText: '#120f08',
      text: '#f2e8cf',
      textDim: '#a89f8d',
    },
  },
  {
    id: 'midnight_navy',
    name: 'Biru Malam',
    enName: 'Midnight Navy',
    theme: {
      background: '#0d1726',
      panel: '#1a2b45',
      panelDeep: '#121f33',
      inset: '#09111d',
      border: '#3e5e8a',
      accent: '#5ca3e6',
      accentText: '#081321',
      text: '#e6effa',
      textDim: '#9ab3d1',
    },
  },
  {
    id: 'cobalt_royal',
    name: 'Kobalt Kerajaan',
    enName: 'Cobalt Royal',
    theme: {
      background: '#111936',
      panel: '#202c59',
      panelDeep: '#161f42',
      inset: '#0c1229',
      border: '#4d61a6',
      accent: '#e0b341',
      accentText: '#171104',
      text: '#eef1fc',
      textDim: '#a5b0d6',
    },
  },
  {
    id: 'imperial_jade',
    name: 'Giok Kekaisaran',
    enName: 'Imperial Jade',
    theme: {
      background: '#0c1f17',
      panel: '#193b2c',
      panelDeep: '#112a1f',
      inset: '#081610',
      border: '#3b7559',
      accent: '#59c48a',
      accentText: '#061a0f',
      text: '#e3f5eb',
      textDim: '#96bfa8',
    },
  },
  {
    id: 'woodland_moss',
    name: 'Lumut Rimba',
    enName: 'Woodland Moss',
    theme: {
      background: '#161f12',
      panel: '#283820',
      panelDeep: '#1c2816',
      inset: '#10170d',
      border: '#577344',
      accent: '#a9c95b',
      accentText: '#131a06',
      text: '#ebf2df',
      textDim: '#a8b895',
    },
  },
  {
    id: 'bamboo_tea',
    name: 'Teh Bambu',
    enName: 'Bamboo Tea',
    theme: {
      background: '#1f2318',
      panel: '#363b28',
      panelDeep: '#262b1c',
      inset: '#161910',
      border: '#72784d',
      accent: '#d4b44a',
      accentText: '#1a1505',
      text: '#f0efe2',
      textDim: '#b4b59c',
    },
  },
  {
    id: 'abyssal_teal',
    name: 'Teal Samudra',
    enName: 'Abyssal Teal',
    theme: {
      background: '#0b2024',
      panel: '#163a40',
      panelDeep: '#0f2b30',
      inset: '#07171a',
      border: '#32727c',
      accent: '#48c7cf',
      accentText: '#041a1c',
      text: '#e2f6f7',
      textDim: '#8fbec2',
    },
  },
  {
    id: 'peacock_petrol',
    name: 'Biru Merak',
    enName: 'Peacock Petrol',
    theme: {
      background: '#0f222e',
      panel: '#1d3b4d',
      panelDeep: '#142b38',
      inset: '#0a1821',
      border: '#3f7491',
      accent: '#e3a842',
      accentText: '#1c1203',
      text: '#e6f2f8',
      textDim: '#9ab6c7',
    },
  },
  {
    id: 'crimson_lacquer',
    name: 'Pernis Merah',
    enName: 'Crimson Lacquer',
    theme: {
      background: '#240e12',
      panel: '#421a21',
      panelDeep: '#2e1217',
      inset: '#19090c',
      border: '#8c3b46',
      accent: '#e39649',
      accentText: '#1f0e03',
      text: '#fae8ea',
      textDim: '#cc9fa5',
    },
  },
  {
    id: 'blood_burgundy',
    name: 'Anggur Gelap',
    enName: 'Blood Burgundy',
    theme: {
      background: '#24101d',
      panel: '#401d33',
      panelDeep: '#2d1424',
      inset: '#190a14',
      border: '#82416a',
      accent: '#df7aa5',
      accentText: '#210714',
      text: '#f7e6f0',
      textDim: '#c49cb4',
    },
  },
  {
    id: 'mars_regolith',
    name: 'Pasir Mars',
    enName: 'Mars Regolith',
    theme: {
      background: '#26140f',
      panel: '#45241b',
      panelDeep: '#301912',
      inset: '#1b0d09',
      border: '#8f4c36',
      accent: '#eb7d3c',
      accentText: '#210c03',
      text: '#faece6',
      textDim: '#cc9f91',
    },
  },
  {
    id: 'terracotta_dune',
    name: 'Gurun Terakota',
    enName: 'Terracotta Dune',
    theme: {
      background: '#291c14',
      panel: '#473224',
      panelDeep: '#332319',
      inset: '#1c120d',
      border: '#8f6749',
      accent: '#e6b15c',
      accentText: '#211404',
      text: '#f7ecdf',
      textDim: '#c4ab93',
    },
  },
  {
    id: 'smoked_amber',
    name: 'Kuning Asap',
    enName: 'Smoked Amber',
    theme: {
      background: '#241d0f',
      panel: '#3d311a',
      panelDeep: '#2b2212',
      inset: '#191409',
      border: '#856b34',
      accent: '#eab844',
      accentText: '#1c1403',
      text: '#f5eedb',
      textDim: '#bfb291',
    },
  },
  {
    id: 'volcanic_ash',
    name: 'Abu Vulkanik',
    enName: 'Volcanic Basalt',
    theme: {
      background: '#1a1817',
      panel: '#2e2a28',
      panelDeep: '#211e1c',
      inset: '#12100f',
      border: '#635952',
      accent: '#e87638',
      accentText: '#1f0b03',
      text: '#efeae6',
      textDim: '#ada39c',
    },
  },
  {
    id: 'iron_forge',
    name: 'Baja Tempa',
    enName: 'Iron Forge',
    theme: {
      background: '#161a21',
      panel: '#272f3b',
      panelDeep: '#1c222b',
      inset: '#0f1217',
      border: '#505e73',
      accent: '#d99f4c',
      accentText: '#1c1204',
      text: '#e8edf5',
      textDim: '#9eaab8',
    },
  },
  {
    id: 'arctic_slate',
    name: 'Batu Arktik',
    enName: 'Arctic Slate',
    theme: {
      background: '#16212b',
      panel: '#263847',
      panelDeep: '#1b2833',
      inset: '#0f171f',
      border: '#4f718c',
      accent: '#78c9eb',
      accentText: '#071a24',
      text: '#e8f3fa',
      textDim: '#9db7c9',
    },
  },
  {
    id: 'royal_amethyst',
    name: 'Kecubung Ungu',
    enName: 'Royal Amethyst',
    theme: {
      background: '#1a1229',
      panel: '#2f214a',
      panelDeep: '#211636',
      inset: '#120b1f',
      border: '#654b96',
      accent: '#c28ef2',
      accentText: '#180926',
      text: '#f0eafc',
      textDim: '#ae9ec9',
    },
  },
  {
    id: 'sakura_dusk',
    name: 'Senja Sakura',
    enName: 'Sakura Dusk',
    theme: {
      background: '#241623',
      panel: '#3d253b',
      panelDeep: '#2b1a2a',
      inset: '#180e17',
      border: '#7d4d79',
      accent: '#eb8db8',
      accentText: '#240815',
      text: '#faeaf2',
      textDim: '#c29eb0',
    },
  },
  {
    id: 'cyber_indigo',
    name: 'Indigo Siber',
    enName: 'Cyber Indigo',
    theme: {
      background: '#0e1026',
      panel: '#1a1f45',
      panelDeep: '#121530',
      inset: '#08091a',
      border: '#3d4899',
      accent: '#3ad4e8',
      accentText: '#041c21',
      text: '#e6ecff',
      textDim: '#949fd1',
    },
  },
];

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

export function findUiThemePresetId(raw?: ThemeUiTheme | null): string {
  const resolved = resolveThemeUiTheme(raw);
  const hit = UI_THEME_PRESETS.find(
    (p) => p.theme.background.toLowerCase() === resolved.background.toLowerCase() &&
           p.theme.panel.toLowerCase() === resolved.panel.toLowerCase(),
  );
  return hit?.id ?? 'mahogany_bronze';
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
  assetsUpdatedAt?: number;
  entriesHash?: string;
  entries: VoxelLibraryEntry[];
  /** Baked unit footprints (voxel units) from atlas.json measurements. */
  unitFootprints?: Record<string, number>;
  textConfig?: VoxelThemeTextConfig;
  projectiles?: Partial<Record<string, Partial<UnitProjectileSpec>>>;
  bakeSettings?: VoxelBakeSettings;
  ptBakeSettings?: VoxelPTBakeSettings;
  music?: ThemeMusicPack;
  sfx?: ThemeSfxPack;
  factions?: ThemeFactionActor[];
  terrainPalette?: ThemeTerrainPalette;
  uiTheme?: ThemeUiTheme;
  unitStats?: ThemeUnitStats;
  impactFx?: Partial<Record<string, UnitImpactFxSpec>>;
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
const LOCAL_PT_PREFIX = 'battle1_theme_pt_v1_';
const LOCAL_UI_THEME_PREFIX = 'battle1_theme_ui_v1_';
const LOCAL_TERRAIN_PALETTE_PREFIX = 'battle1_theme_terrain_palette_v1_';
const LOCAL_UNIT_STATS_PREFIX = 'battle1_theme_unitstats_v1_';
const LOCAL_IMPACT_FX_PREFIX = 'battle1_theme_impactfx_v1_';

export function readLocalThemeTerrainPalette(themeId: string): ThemeTerrainPalette | undefined {
  try {
    const raw = localStorage.getItem(`${LOCAL_TERRAIN_PALETTE_PREFIX}${themeId}`);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as ThemeTerrainPalette) : undefined;
  } catch {
    return undefined;
  }
}

export function writeLocalThemeTerrainPalette(themeId: string, palette: ThemeTerrainPalette): void {
  try {
    localStorage.setItem(`${LOCAL_TERRAIN_PALETTE_PREFIX}${themeId}`, JSON.stringify(palette));
  } catch {
    // ignore quota errors
  }
}

export function readLocalThemeUnitStats(themeId: string): ThemeUnitStats | undefined {
  try {
    const raw = localStorage.getItem(`${LOCAL_UNIT_STATS_PREFIX}${themeId}`);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as ThemeUnitStats) : undefined;
  } catch {
    return undefined;
  }
}

export function writeLocalThemeUnitStats(themeId: string, unitStats: ThemeUnitStats): void {
  try {
    localStorage.setItem(`${LOCAL_UNIT_STATS_PREFIX}${themeId}`, JSON.stringify(unitStats));
  } catch {
    // ignore quota errors
  }
}

export function readLocalThemeImpactFx(themeId: string): Partial<Record<string, UnitImpactFxSpec>> | undefined {
  try {
    const raw = localStorage.getItem(`${LOCAL_IMPACT_FX_PREFIX}${themeId}`);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Partial<Record<string, UnitImpactFxSpec>>) : undefined;
  } catch {
    return undefined;
  }
}

export function writeLocalThemeImpactFx(themeId: string, impactFx: Partial<Record<string, UnitImpactFxSpec>>): void {
  try {
    localStorage.setItem(`${LOCAL_IMPACT_FX_PREFIX}${themeId}`, JSON.stringify(impactFx));
  } catch {
    // ignore quota errors
  }
}

export function readLocalThemeUiTheme(themeId: string): ThemeUiTheme | undefined {
  try {
    const raw = localStorage.getItem(`${LOCAL_UI_THEME_PREFIX}${themeId}`);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as ThemeUiTheme) : undefined;
  } catch {
    return undefined;
  }
}

export function writeLocalThemeUiTheme(themeId: string, uiTheme: ThemeUiTheme): void {
  try {
    localStorage.setItem(`${LOCAL_UI_THEME_PREFIX}${themeId}`, JSON.stringify(uiTheme));
  } catch {
    // ignore quota errors
  }
}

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

export function readLocalThemePTSettings(themeId: string): VoxelPTBakeSettings | undefined {
  try {
    const raw = localStorage.getItem(`${LOCAL_PT_PREFIX}${themeId}`);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as VoxelPTBakeSettings) : undefined;
  } catch {
    return undefined;
  }
}

export function writeLocalThemePTSettings(themeId: string, settings: VoxelPTBakeSettings): void {
  try {
    localStorage.setItem(`${LOCAL_PT_PREFIX}${themeId}`, JSON.stringify(settings));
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

interface AtlasRuntimeManifestLike {
  themeUpdatedAt?: number;
  assetsUpdatedAt?: number;
  entriesHash?: string;
  bakeSettings?: VoxelBakeSettings;
  ptBakeSettings?: VoxelPTBakeSettings;
  measurements?: { unitFootprints?: Record<string, number> };
  runtime?: {
    name?: string;
    updatedAt?: number;
    assetsUpdatedAt?: number;
    entriesHash?: string;
    textConfig?: VoxelThemeTextConfig;
    projectiles?: VoxelThemeData['projectiles'];
    impactFx?: VoxelThemeData['impactFx'];
    bakeSettings?: VoxelBakeSettings;
    ptBakeSettings?: VoxelPTBakeSettings;
    music?: ThemeMusicPack;
    sfx?: ThemeSfxPack;
    factions?: ThemeFactionActor[];
    terrainPalette?: ThemeTerrainPalette;
    uiTheme?: ThemeUiTheme;
    unitStats?: ThemeUnitStats;
    entries?: Array<Partial<VoxelLibraryEntry>>;
  };
}

/** Rebuild VoxelThemeData from baked atlas JSON (no master theme JSON needed). */
export function themeDataFromAtlasManifest(
  id: string,
  man: AtlasRuntimeManifestLike,
): VoxelThemeData {
  const rt = man.runtime ?? {};
  const entries: VoxelLibraryEntry[] = Array.isArray(rt.entries)
    ? rt.entries.map((e, idx) => ({
        id: e.id ?? `${id}_${e.registryId ?? idx}`,
        name: e.name ?? String(e.registryId ?? e.id ?? `entry_${idx}`),
        at: e.at ?? 0,
        ...(e.character ? { character: e.character } : {}),
        ...(e.assetKind ? { assetKind: e.assetKind } : {}),
        ...(e.themeId ? { themeId: e.themeId } : {}),
        ...(e.registryId ? { registryId: e.registryId } : {}),
        ...(e.gameSlot ? { gameSlot: e.gameSlot } : {}),
      } as VoxelLibraryEntry))
    : [];
  return hydrateV4ThemeData({
    id,
    name: rt.name ?? id,
    updatedAt: man.themeUpdatedAt ?? rt.updatedAt ?? 0,
    ...(man.assetsUpdatedAt ?? rt.assetsUpdatedAt ? { assetsUpdatedAt: man.assetsUpdatedAt ?? rt.assetsUpdatedAt } : {}),
    ...(man.entriesHash ?? rt.entriesHash ? { entriesHash: man.entriesHash ?? rt.entriesHash } : {}),
    entries,
    ...(man.measurements?.unitFootprints ? { unitFootprints: man.measurements.unitFootprints } : {}),
    ...(rt.textConfig ? { textConfig: rt.textConfig } : {}),
    ...(rt.projectiles ? { projectiles: rt.projectiles } : {}),
    ...(rt.impactFx ? { impactFx: rt.impactFx } : {}),
    ...(man.bakeSettings ?? rt.bakeSettings ? { bakeSettings: man.bakeSettings ?? rt.bakeSettings } : {}),
    ...(man.ptBakeSettings ?? rt.ptBakeSettings ? { ptBakeSettings: man.ptBakeSettings ?? rt.ptBakeSettings } : {}),
    ...(rt.music ? { music: rt.music } : {}),
    ...(rt.sfx ? { sfx: rt.sfx } : {}),
    ...(rt.factions ? { factions: rt.factions } : {}),
    ...(rt.terrainPalette ? { terrainPalette: rt.terrainPalette } : {}),
    ...(rt.uiTheme ? { uiTheme: rt.uiTheme } : {}),
    ...(rt.unitStats ? { unitStats: rt.unitStats } : {}),
  });
}

async function fetchStaticThemeDataFromAtlas(id: string): Promise<VoxelThemeData> {
  const man = await fetchStaticThemeJson<AtlasRuntimeManifestLike>(`${encodeURIComponent(id)}.atlas.json`);
  return themeDataFromAtlasManifest(id, man);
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

/**
 * Map a voxel theme id to the engine battle theme it plays as. Moon CyberWar
 * is the Mars ruleset (MARS_RECRUIT_CATALOG + Mars music); every other theme
 * plays the classic Three Kingdoms ruleset. Single place for this mapping —
 * used by the theme picker (App) and by per-side recruit resolution, so a
 * guest side always plays its own ruleset instead of the main theme's.
 */
export function battleThemeIdForVoxelTheme(voxelThemeId?: string | null): BattleThemeId {
  return voxelThemeId === 'moon_cyberwar' ? 'wars_on_mars' : 'three_kingdoms';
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

/**
 * Hydrates dual-format V4 / Dustforge SVG-CAD theme entries (`entry.v4` or
 * top-level `assetsV4[]` matched by `assetId`/`registryId`) into runtime
 * `VoxelCharacter` objects so existing Tema & Benteng previews and the
 * 4096x4096 Path-Traced Atlas Baker work seamlessly while keeping the theme
 * JSON tiny (~280 KB instead of ~18 MB).
 */
export function hydrateV4ThemeData(data: VoxelThemeData): VoxelThemeData {
  const raw = data as VoxelThemeData & {
    assetsV4?: Array<Record<string, unknown>>;
    entries?: Array<VoxelLibraryEntry & { v4?: Record<string, unknown>; assetId?: string }>;
  };
  const entries = raw.entries as Array<VoxelLibraryEntry & { v4?: Record<string, unknown>; assetId?: string }> | undefined;
  if (!Array.isArray(entries) || entries.length === 0) return data;

  const assetsV4 = Array.isArray(raw.assetsV4) ? raw.assetsV4 : [];
  const hasV4 =
    assetsV4.length > 0 ||
    entries.some((e) => !e.character && Boolean(e.v4 || e.assetId));
  if (!hasV4) return data;

  const byId = new Map<string, Record<string, unknown>>();
  const byReg = new Map<string, Record<string, unknown>>();
  for (const a of assetsV4) {
    if (typeof a.id === 'string') byId.set(a.id, a);
    if (typeof a.registryId === 'string') byReg.set(a.registryId, a);
  }

  const hydrated: VoxelLibraryEntry[] = [];
  for (const entry of entries) {
    if (entry.character) {
      hydrated.push(entry);
      continue;
    }
    const rawV4 =
      entry.v4 ??
      (entry.assetId ? byId.get(entry.assetId) : undefined) ??
      (entry.registryId ? byReg.get(entry.registryId) : undefined);
    if (!rawV4) {
      hydrated.push(entry);
      continue;
    }
    try {
      const src = isDustforgeAsset(rawV4) ? expandDustforgeToForgeV4(rawV4) : rawV4;
      const asset = buildV4BoundsProxy(src, { voxelCm: 10 });
      const regId = entry.registryId || String(src.registryId || '');
      const isChar = regId.startsWith('char.') || regId.startsWith('support.') || src.category === 'character';
      hydrated.push({
        ...entry,
        id: entry.id || `${data.id}_${regId.replace(/\./g, '_')}`,
        name: entry.name || String(src.name || src.id || regId),
        at: entry.at || data.updatedAt || Date.now(),
        themeId: entry.themeId || data.id,
        registryId: regId || undefined,
        assetKind: entry.assetKind || (isChar ? 'character' : 'prop'),
        character: asset as unknown as VoxelCharacter,
      });
    } catch (err) {
      console.warn('[voxelThemes] Gagal konversi aset V4:', entry.registryId || entry.assetId, err);
    }
  }
  return { ...data, entries: hydrated };
}

export async function fetchActiveServerVoxelTheme(): Promise<{ activeThemeId: string; theme: VoxelThemeData }> {
  try {
    const res = await fetch('/api/voxel-themes/active');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const payload = (await res.json()) as { activeThemeId: string; theme: VoxelThemeData };
    return { activeThemeId: payload.activeThemeId, theme: hydrateV4ThemeData(payload.theme) };
  } catch (err) {
    // Static launch build: manifest tells us the bundled active theme.
    try {
      const list = await fetchStaticThemeList();
      const id = list.activeThemeId;
      try {
        const theme = await fetchStaticThemeJson<VoxelThemeData>(`${id}.json`);
        return { activeThemeId: id, theme: hydrateV4ThemeData(theme) };
      } catch {
        // Launch build ships only baked atlas JSON (no master theme JSON).
        const theme = await fetchStaticThemeDataFromAtlas(id);
        return { activeThemeId: id, theme };
      }
    } catch {
      throw err;
    }
  }
}

export async function fetchServerVoxelTheme(id: string): Promise<VoxelThemeData> {
  try {
    const res = await fetch(`/api/voxel-themes/${encodeURIComponent(id)}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return hydrateV4ThemeData((await res.json()) as VoxelThemeData);
  } catch (err) {
    // Static launch build: fall back to the bundled theme file, or baked atlas JSON.
    try {
      return hydrateV4ThemeData(await fetchStaticThemeJson<VoxelThemeData>(`${encodeURIComponent(id)}.json`));
    } catch {
      try {
        return await fetchStaticThemeDataFromAtlas(id);
      } catch {
        throw err;
      }
    }
  }
}

const isJsonResponse = (res: Response): boolean =>
  (res.headers.get('content-type') ?? '').toLowerCase().includes('application/json');

const themeCacheInvalidators = new Set<(id: string, opts?: { atlas?: boolean }) => void>();

export function onThemeCacheInvalidate(fn: (id: string, opts?: { atlas?: boolean }) => void): () => void {
  themeCacheInvalidators.add(fn);
  return () => {
    themeCacheInvalidators.delete(fn);
  };
}

function notifyThemeCacheInvalidate(id: string, opts?: { atlas?: boolean }): void {
  for (const fn of themeCacheInvalidators) {
    try {
      fn(id, opts);
    } catch {
      // ignore listener errors
    }
  }
}

export async function saveServerVoxelTheme(
  id: string,
  payload: { name: string; entries: VoxelLibraryEntry[]; textConfig?: VoxelThemeTextConfig; projectiles?: VoxelThemeData['projectiles']; impactFx?: VoxelThemeData['impactFx']; bakeSettings?: VoxelBakeSettings; ptBakeSettings?: VoxelPTBakeSettings; music?: ThemeMusicPack; sfx?: ThemeSfxPack; factions?: ThemeFactionActor[]; terrainPalette?: ThemeTerrainPalette; uiTheme?: ThemeUiTheme; unitStats?: ThemeUnitStats; activate?: boolean },
): Promise<{ ok: boolean; id: string; name: string; updatedAt: number; entryCount: number }> {
  const res = await fetch(`/api/voxel-themes/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok || !isJsonResponse(res)) {
    const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(String((err as { error?: unknown }).error ?? `HTTP ${res.status}`));
  }
  notifyThemeCacheInvalidate(id, { atlas: true });
  return (await res.json()) as { ok: boolean; id: string; name: string; updatedAt: number; entryCount: number };
}

export interface SaveThemeBalancePayload {
  unitStats: ThemeUnitStats;
  textConfig: VoxelThemeTextConfig;
  projectiles: NonNullable<VoxelThemeData['projectiles']>;
  impactFx: NonNullable<VoxelThemeData['impactFx']>;
}

export async function saveServerVoxelThemeBalance(
  id: string,
  payload: SaveThemeBalancePayload,
): Promise<{ ok: boolean; id: string; updatedAt: number }> {
  writeLocalThemeUnitStats(id, payload.unitStats);
  writeLocalThemeImpactFx(id, payload.impactFx);
  writeLocalThemeTextConfig(id, payload.textConfig);

  const res = await fetch(`/api/voxel-themes/${encodeURIComponent(id)}/balance`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (res.status === 404 || !isJsonResponse(res)) {
    if (id === 'default') {
      return { ok: true, id, updatedAt: Date.now() };
    }
    const cur = await fetchServerVoxelTheme(id).catch(() => null);
    if (cur) {
      const putRes = await saveServerVoxelTheme(id, {
        name: cur.name,
        entries: cur.entries ?? [],
        textConfig: payload.textConfig,
        projectiles: payload.projectiles,
        impactFx: payload.impactFx,
        unitStats: payload.unitStats,
        ...(cur.bakeSettings ? { bakeSettings: cur.bakeSettings } : {}),
        ...(cur.ptBakeSettings ? { ptBakeSettings: cur.ptBakeSettings } : {}),
        ...(cur.uiTheme ? { uiTheme: cur.uiTheme } : {}),
        ...(cur.terrainPalette ? { terrainPalette: cur.terrainPalette } : {}),
        activate: false,
      });
      return { ok: true, id: putRes.id, updatedAt: putRes.updatedAt };
    }
    throw new Error('Theme balance route unavailable');
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(String((err as { error?: unknown }).error ?? `HTTP ${res.status}`));
  }
  notifyThemeCacheInvalidate(id, { atlas: false });
  return (await res.json()) as { ok: boolean; id: string; updatedAt: number };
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
  if (res.status === 404 || !isJsonResponse(res)) {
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
        ...(cur.ptBakeSettings ? { ptBakeSettings: cur.ptBakeSettings } : {}),
        ...(cur.uiTheme ? { uiTheme: cur.uiTheme } : {}),
        ...(cur.terrainPalette ? { terrainPalette: cur.terrainPalette } : {}),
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
  notifyThemeCacheInvalidate(id, { atlas: false });
  return (await res.json()) as { ok: boolean; id: string; updatedAt: number; textConfig: VoxelThemeTextConfig };
}

export interface SaveThemeBakeExtras {
  ptBakeSettings?: VoxelPTBakeSettings;
  uiTheme?: ThemeUiTheme;
  terrainPalette?: ThemeTerrainPalette;
  fallbackTextConfig?: VoxelThemeTextConfig;
}

export async function saveServerVoxelThemeBakeSettings(
  id: string,
  bakeSettings: VoxelBakeSettings,
  extras?: VoxelThemeTextConfig | SaveThemeBakeExtras,
): Promise<{ ok: boolean; id: string; name?: string; updatedAt: number; bakeSettings: VoxelBakeSettings; ptBakeSettings?: VoxelPTBakeSettings; uiTheme?: ThemeUiTheme; terrainPalette?: ThemeTerrainPalette; usedTextFallback?: boolean }> {
  const isExtrasObj = Boolean(
    extras && ('ptBakeSettings' in extras || 'uiTheme' in extras || 'terrainPalette' in extras || 'fallbackTextConfig' in extras),
  );
  const ptBakeSettings = isExtrasObj ? (extras as SaveThemeBakeExtras).ptBakeSettings : undefined;
  const uiTheme = isExtrasObj ? (extras as SaveThemeBakeExtras).uiTheme : undefined;
  const terrainPalette = isExtrasObj ? (extras as SaveThemeBakeExtras).terrainPalette : undefined;
  const fallbackTextConfig = isExtrasObj
    ? (extras as SaveThemeBakeExtras).fallbackTextConfig
    : (extras as VoxelThemeTextConfig | undefined);

  writeLocalThemeBakeSettings(id, bakeSettings);
  if (ptBakeSettings) writeLocalThemePTSettings(id, ptBakeSettings);
  if (uiTheme) writeLocalThemeUiTheme(id, uiTheme);
  if (terrainPalette) writeLocalThemeTerrainPalette(id, normalizeThemeTerrainPalette(terrainPalette));

  const res = await fetch(`/api/voxel-themes/${encodeURIComponent(id)}/bake-settings`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      bakeSettings,
      ...(ptBakeSettings ? { ptBakeSettings } : {}),
      ...(uiTheme ? { uiTheme } : {}),
      ...(terrainPalette ? { terrainPalette: normalizeThemeTerrainPalette(terrainPalette) } : {}),
    }),
  });
  if (res.status === 404 || !isJsonResponse(res)) {
    if (id === 'default') {
      return { ok: true, id, updatedAt: Date.now(), bakeSettings, ptBakeSettings, uiTheme, terrainPalette, usedTextFallback: true };
    }
    const cur = await fetchServerVoxelTheme(id).catch(() => null);
    if (cur) {
      const putRes = await saveServerVoxelTheme(id, {
        name: cur.name,
        entries: cur.entries ?? [],
        bakeSettings,
        ...(ptBakeSettings ? { ptBakeSettings } : cur.ptBakeSettings ? { ptBakeSettings: cur.ptBakeSettings } : {}),
        ...(uiTheme ? { uiTheme } : cur.uiTheme ? { uiTheme: cur.uiTheme } : {}),
        ...(terrainPalette
          ? { terrainPalette: normalizeThemeTerrainPalette(terrainPalette) }
          : cur.terrainPalette
            ? { terrainPalette: cur.terrainPalette }
            : {}),
        textConfig: { ...(cur.textConfig ?? fallbackTextConfig ?? {}), bakeSettings, ...(ptBakeSettings ? { ptBakeSettings } : {}) },
        activate: false,
      });
      return { ok: true, id, updatedAt: putRes.updatedAt, bakeSettings, ptBakeSettings, uiTheme, terrainPalette, usedTextFallback: true };
    }
    const nextTc: VoxelThemeTextConfig = {
      ...(fallbackTextConfig ?? {}),
      bakeSettings,
      ...(ptBakeSettings ? { ptBakeSettings } : {}),
    };
    const textRes = await saveServerVoxelThemeTextConfig(id, nextTc);
    return { ok: true, id, updatedAt: textRes.updatedAt, bakeSettings, ptBakeSettings, uiTheme, terrainPalette, usedTextFallback: true };
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(String((err as { error?: unknown }).error ?? `HTTP ${res.status}`));
  }
  notifyThemeCacheInvalidate(id, { atlas: false });
  return (await res.json()) as { ok: boolean; id: string; name?: string; updatedAt: number; bakeSettings: VoxelBakeSettings; ptBakeSettings?: VoxelPTBakeSettings; uiTheme?: ThemeUiTheme; terrainPalette?: ThemeTerrainPalette };
}

export async function saveServerVoxelThemeUiTheme(
  id: string,
  uiTheme: ThemeUiTheme,
): Promise<{ ok: boolean; id: string; uiTheme: ThemeUiTheme }> {
  writeLocalThemeUiTheme(id, uiTheme);
  const res = await fetch(`/api/voxel-themes/${encodeURIComponent(id)}/ui-theme`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ uiTheme }),
  });
  if (res.status === 404 || !isJsonResponse(res)) {
    const cur = await fetchServerVoxelTheme(id).catch(() => null);
    if (cur) {
      await saveServerVoxelTheme(id, {
        name: cur.name,
        entries: cur.entries ?? [],
        uiTheme,
        ...(cur.terrainPalette ? { terrainPalette: cur.terrainPalette } : {}),
        activate: false,
      });
      return { ok: true, id, uiTheme };
    }
    if (!isJsonResponse(res)) {
      throw new Error('Server API /ui-theme belum aktif (HTML fallback)');
    }
  }
  if (!res.ok && res.status !== 404) {
    const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(String((err as { error?: unknown }).error ?? `HTTP ${res.status}`));
  }
  notifyThemeCacheInvalidate(id, { atlas: false });
  return (await res.json().catch(() => ({ ok: true, id, uiTheme }))) as { ok: boolean; id: string; uiTheme: ThemeUiTheme };
}

export async function saveServerVoxelThemeAtlas(
  id: string,
  payload: { manifest: unknown; webpDataUrl: string; shadowWebpDataUrl?: string; activate?: boolean },
): Promise<{ ok: boolean; id: string; bytes: number; shadowBytes?: number }> {
  const res = await fetch(`/api/voxel-themes/${encodeURIComponent(id)}/atlas`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(String((err as { error?: unknown }).error ?? `HTTP ${res.status}`));
  }
  notifyThemeCacheInvalidate(id, { atlas: true });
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
  notifyThemeCacheInvalidate(id, { atlas: true });
}
