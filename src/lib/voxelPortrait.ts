import { resolveRegistryId } from '../data/voxelAssetRegistry';
import {
  buildSampleCharacter,
  renderVoxel,
  type SampleVariant,
} from '../engine/voxel';
import type { FactionData, Officer } from '../types/game';
import { normalizeVoxelBakeSettings, type VoxelBakeSettings, type VoxelCharacter, type VoxelLibraryEntry } from '../types/voxel';
import type { ThemeFactionActor, VoxelThemeData } from './voxelThemes';

const PORTRAIT_DATA_URL_CACHE = new WeakMap<VoxelCharacter, Map<string, string>>();

const SLOT_TO_SAMPLE_VARIANT: Record<string, SampleVariant> = {
  'char.melee': 'spearman',
  'char.guard': 'shieldman',
  'char.heavy_melee': 'halberdier',
  'char.ranged': 'archer',
  'char.precision_ranged': 'crossbowman',
  'char.explosive_ranged': 'fire_archer',
  'char.special_ranged': 'special_unit',
  'char.fast_assault': 'heavy_cavalry',
  'char.mobile_skirmisher': 'horse_archer',
};

const DEFAULT_ACTOR_SLOT_ROTATION = [
  'char.fast_assault',
  'char.heavy_melee',
  'char.melee',
  'char.special_ranged',
  'char.guard',
  'char.ranged',
];

function entryHasRenderableVoxels(ch?: VoxelCharacter | null): ch is VoxelCharacter {
  return Boolean(ch && ch.parts && typeof ch.parts === 'object' && Object.keys(ch.parts).length > 0);
}

/**
 * Find a matching voxel character in theme entries (by canonical registryId or gameSlot),
 * falling back to another character entry in the theme or built-in default sample.
 */
export function resolveThemeActorVoxel(
  entries: VoxelLibraryEntry[] | undefined,
  preferredSlots: string[],
  allowBuiltinFallback: boolean,
  customChar?: VoxelCharacter | null,
): VoxelCharacter | undefined {
  if (entryHasRenderableVoxels(customChar)) return customChar;
  const list = entries ?? [];
  for (const slot of preferredSlots) {
    const canonical = resolveRegistryId(slot) ?? slot;
    const hit = list.find((e) => {
      const reg = resolveRegistryId(e.registryId);
      const gs = e.gameSlot as unknown;
      const slotId = typeof gs === 'string' ? gs : gs && typeof gs === 'object' && 'id' in gs ? (gs as { id?: string }).id : undefined;
      return reg === canonical || (Boolean(slotId) && (slotId === slot || resolveRegistryId(slotId) === canonical));
    });
    if (entryHasRenderableVoxels(hit?.character)) return hit.character;
  }
  const anyChar = list.find(
    (e) =>
      entryHasRenderableVoxels(e.character) &&
      (e.assetKind === 'character' || resolveRegistryId(e.registryId)?.startsWith('char.')),
  );
  if (anyChar?.character) return anyChar.character;
  const anyEntry = list.find((e) => entryHasRenderableVoxels(e.character));
  if (anyEntry?.character) return anyEntry.character;

  if (!allowBuiltinFallback) return undefined;
  for (const slot of preferredSlots) {
    const canonical = resolveRegistryId(slot) ?? slot;
    const variant = SLOT_TO_SAMPLE_VARIANT[canonical];
    if (variant) return buildSampleCharacter(variant);
  }
  return buildSampleCharacter('spearman');
}

/**
 * Render an isometric crisp 3D voxel portrait onto an offscreen canvas and cache as PNG DataURL.
 */
export function renderVoxelPortraitDataUrl(
  character: VoxelCharacter,
  opts?: {
    size?: number;
    bakeSettings?: Partial<VoxelBakeSettings>;
    yawDeg?: number;
    anim?: string;
    timeSec?: number;
  },
): string | null {
  if (typeof document === 'undefined' || !entryHasRenderableVoxels(character)) return null;
  const reqSize = opts?.size ?? 64;
  const px = Math.max(48, Math.min(128, Math.round(reqSize * 2)));
  const yawDeg = opts?.yawDeg ?? -35;
  const anim = opts?.anim ?? (character.animations?.rest ? 'rest' : Object.keys(character.animations ?? {})[0] ?? 'rest');
  const timeSec = opts?.timeSec ?? 0.2;
  const bs = normalizeVoxelBakeSettings(opts?.bakeSettings);
  const portraitBs: VoxelBakeSettings = { ...bs, aoRays: Math.min(4, bs.aoRays) };
  const cacheKey = `${px}|${yawDeg}|${anim}|${timeSec}|${portraitBs.sunIntensity}|${portraitBs.ambientIntensity}|${portraitBs.gamma}|${portraitBs.sunAzimuth}|${portraitBs.sunElevation}|${portraitBs.sharpen}|${portraitBs.shareSkyVis ? 1 : 0}`;

  let sub = PORTRAIT_DATA_URL_CACHE.get(character);
  if (!sub) {
    sub = new Map<string, string>();
    PORTRAIT_DATA_URL_CACHE.set(character, sub);
  }
  const hit = sub.get(cacheKey);
  if (hit) return hit;

  const canvas = document.createElement('canvas');
  canvas.width = px;
  canvas.height = px;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  try {
    renderVoxel(ctx, character, {
      width: px,
      height: px,
      yawDeg,
      anim,
      timeSec,
      shadow: false,
      bakeSettings: portraitBs,
    });
    const url = canvas.toDataURL('image/png');
    sub.set(cacheKey, url);
    return url;
  } catch {
    return null;
  }
}

function makeOfficerFromActor(
  actor: ThemeFactionActor,
  voxelCharacter: VoxelCharacter | undefined,
  themeName: string,
): Officer {
  const titleText = actor.actorTitle?.trim() || `${actor.name} · ${themeName}`;
  return {
    id: `theme_actor_${actor.id}`,
    name: actor.actorName,
    courtesyName: actor.tag,
    factionId: actor.id,
    title: { en: titleText, id: titleText },
    command: 92,
    war: 88,
    intel: 84,
    politics: 82,
    loyalty: 100,
    popularity: 95,
    recruitCost: 0,
    recruited: true,
    specialSkill: {
      id: `cmd_${actor.id}`,
      name: { en: 'Tactical Command', id: 'Komando Taktis' },
      description: { en: 'Leads fortress forces into battle.', id: 'Memimpin pasukan benteng di medan tempur.' },
      cooldownSec: 20,
    },
    portraitPalette: {
      skin: '#e4be9c',
      robe: actor.color,
      armor: '#6d788a',
      trim: '#e6ba64',
      headgear: 'helmet',
      beard: 'none',
    },
    voxelCharacter,
    voxelSlot: actor.voxelSlot,
    bio: { en: titleText, id: titleText },
  };
}

function buildGenericThemeFactions(themeData: VoxelThemeData): ThemeFactionActor[] {
  const tc = themeData.textConfig;
  const pTag = tc?.playerFactionTag?.trim() || 'P1';
  const eTag = tc?.enemyFactionTag?.trim() || 'AI';
  const cmd1 = tc?.commanderName?.trim() || `Komandan ${pTag}`;
  const sub1 = tc?.commanderSubtitle?.trim() || themeData.name;
  return [
    {
      id: 'theme_vanguard',
      name: pTag === 'P1' ? 'VANGUARD' : `${pTag} CORPS`,
      tag: pTag,
      actorName: cmd1,
      actorTitle: sub1,
      color: '#B83A2A',
      voxelSlot: 'char.fast_assault',
    },
    {
      id: 'theme_bastion',
      name: eTag === 'AI' ? 'BASTION' : `${eTag} CORPS`,
      tag: eTag,
      actorName: eTag === 'AI' ? 'Komandan Bastion' : `Komandan ${eTag}`,
      actorTitle: themeData.name,
      color: '#2B4C7E',
      voxelSlot: 'char.heavy_melee',
    },
    {
      id: 'theme_legion',
      name: 'LEGION',
      tag: 'III',
      actorName: 'Komandan Legion',
      actorTitle: themeData.name,
      color: '#2E6F40',
      voxelSlot: 'char.special_ranged',
    },
  ];
}

export interface ResolvedThemeCast {
  factions: FactionData[];
  officers: Officer[];
  hasExplicitThemeFactions: boolean;
}

/**
 * Resolve factions and actor officers (with theme voxel models) for Menu & Battle HUD.
 * - Custom themes with `factions` array use those exact actors & tags.
 * - Custom themes without `factions` derive neutral theme actors (never hardcoding Three Kingdoms Shu/Wei/Liu Bei) and use that theme's own voxel models.
 * - Default/Three Kingdoms keeps the classic pack factions while attaching voxel portraits.
 */
export function resolveThemeFactionsAndActors(
  themeData: VoxelThemeData | null | undefined,
  activeThemeId: string,
  defaultFactions: FactionData[],
  defaultOfficers: Officer[],
): ResolvedThemeCast {
  const isBuiltinDefault = activeThemeId === 'default' || activeThemeId === 'three_kingdoms';
  const explicit = (themeData?.factions ?? []).filter(
    (f) => f && typeof f.id === 'string' && typeof f.name === 'string' && typeof f.actorName === 'string',
  );

  if (explicit.length >= 2) {
    const fallbackColors = ['#B83A2A', '#2B4C7E', '#2E6F40', '#9A6324'];
    const factions: FactionData[] = [];
    const officers: Officer[] = [];
    explicit.forEach((raw, idx) => {
      const color = /^#[0-9a-fA-F]{6}$/.test(raw.color ?? '') ? raw.color : fallbackColors[idx % fallbackColors.length];
      const tag = (raw.tag || raw.name.slice(0, 3)).trim().slice(0, 6);
      const actor: ThemeFactionActor = { ...raw, color, tag };
      const slotPriority = [
        ...(actor.voxelSlot ? [actor.voxelSlot] : []),
        DEFAULT_ACTOR_SLOT_ROTATION[idx % DEFAULT_ACTOR_SLOT_ROTATION.length],
        ...DEFAULT_ACTOR_SLOT_ROTATION,
      ];
      const voxelChar = resolveThemeActorVoxel(themeData?.entries, slotPriority, true, actor.voxelCharacter);
      const off = makeOfficerFromActor(actor, voxelChar, themeData?.name ?? activeThemeId);
      officers.push(off);
      factions.push({
        id: actor.id,
        name: actor.name,
        hanzi: tag,
        color,
        bannerBg: color,
        rulerOfficerId: off.id,
        capitalCityId: '',
        description: off.title,
      });
    });
    return { factions, officers, hasExplicitThemeFactions: true };
  }

  if (!isBuiltinDefault && themeData) {
    const derived = buildGenericThemeFactions(themeData);
    const factions: FactionData[] = [];
    const officers: Officer[] = [];
    derived.forEach((actor, idx) => {
      const slotPriority = [
        ...(actor.voxelSlot ? [actor.voxelSlot] : []),
        DEFAULT_ACTOR_SLOT_ROTATION[idx % DEFAULT_ACTOR_SLOT_ROTATION.length],
        ...DEFAULT_ACTOR_SLOT_ROTATION,
      ];
      const voxelChar = resolveThemeActorVoxel(themeData.entries, slotPriority, false);
      const off = makeOfficerFromActor(actor, voxelChar, themeData.name);
      officers.push(off);
      factions.push({
        id: actor.id,
        name: actor.name,
        hanzi: actor.tag,
        color: actor.color,
        bannerBg: actor.color,
        rulerOfficerId: off.id,
        capitalCityId: '',
        description: off.title,
      });
    });
    return { factions, officers, hasExplicitThemeFactions: false };
  }

  // Default / Three Kingdoms: preserve classic factions & attach theme/builtin voxel portraits
  const officers = defaultOfficers.map((off) => {
    const facIdx = Math.max(0, defaultFactions.findIndex((f) => f.id === off.factionId));
    const preferred = DEFAULT_ACTOR_SLOT_ROTATION[facIdx % DEFAULT_ACTOR_SLOT_ROTATION.length];
    const voxelChar = resolveThemeActorVoxel(
      themeData?.entries,
      [preferred, ...DEFAULT_ACTOR_SLOT_ROTATION],
      true,
    );
    return voxelChar ? { ...off, voxelCharacter: voxelChar, voxelSlot: preferred } : off;
  });
  return {
    factions: defaultFactions,
    officers,
    hasExplicitThemeFactions: false,
  };
}
