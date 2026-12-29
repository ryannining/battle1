/**
 * gen-kerajaan-mario-v4.ts — generator tema "Kerajaan Mario" (battle2-theme-v4, 45 aset).
 * Usage: npx tsx scripts/gen-kerajaan-mario-v4.ts --theme kerajaan_mario --name "Kerajaan Mario" --out data/voxel-themes/kerajaan_mario.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { VOXEL_ASSET_REGISTRY, themeKindToGeneratorKind } from '../src/data/voxelAssetRegistry.ts';
import { buildChars } from './kerajaan-mario-v4/units.ts';
import { buildSiege } from './kerajaan-mario-v4/siege.ts';
import { buildStructures } from './kerajaan-mario-v4/structures.ts';
import { buildFlora, buildScatter } from './kerajaan-mario-v4/nature.ts';
import { buildMusic, buildSfx } from './kerajaan-mario-v4/audio.ts';
import { P } from './v4/kit.ts';

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const themeId = arg('theme', 'kerajaan_mario');
const themeName = arg('name', 'Kerajaan Mario');
const outPath = arg('out', `data/voxel-themes/${themeId}.json`);

const chars = buildChars(themeId);
const siege = buildSiege(themeId);
const structures = buildStructures(themeId);
const flora = buildFlora(themeId);
const scatter = buildScatter(themeId);

const assetsV4: P[] = [...chars, ...siege, ...structures, ...flora.assets, ...scatter];
const floraEntryByReg = new Map<string, P>(flora.entries.map((e) => [String(e.registryId), e]));

if (assetsV4.length !== 45) throw new Error(`assetsV4 = ${assetsV4.length}, harus 45`);
const byReg = new Map<string, P>(assetsV4.map((a) => [String(a.registryId), a]));
if (byReg.size !== 45) throw new Error('registryId duplikat / hilang');

const now = Date.now();
const entries: P[] = VOXEL_ASSET_REGISTRY.map((def) => {
  const asset = byReg.get(def.id);
  if (!asset) throw new Error(`aset hilang untuk ${def.id}`);
  if (def.id.startsWith('prop.flora.')) {
    const fe = floraEntryByReg.get(def.id);
    if (!fe) throw new Error(`entry flora hilang untuk ${def.id}`);
    return { ...fe, at: now };
  }
  return {
    id: `${themeId}_${def.id.replace(/\./g, '_')}`,
    name: `${def.label.en} (${themeName})`,
    at: now,
    registryId: def.id,
    gameSlot: def.gameSlot,
    assetKind: themeKindToGeneratorKind(def.kind),
    themeId,
    v4: asset,
  };
});

const unitStats = {
  spearman: { hp: 104, attack: 18, defense: 3, speed: 25, range: 8 },
  shieldman: { hp: 260, attack: 13, defense: 17, speed: 20, range: 8, siegeDamage: 6 },
  halberdier: { hp: 134, attack: 31, defense: 5, speed: 23, range: 9 },
  archer: { hp: 68, attack: 16, speed: 24, range: 180 },
  crossbowman: { hp: 72, attack: 26, speed: 21, range: 150 },
  fire_archer: { hp: 64, attack: 22, speed: 23, range: 130, siegeDamage: 46 },
  special_unit: { hp: 100, attack: 34, defense: 8, speed: 22, range: 100, siegeDamage: 6, soldiersPerSquad: 80, ammo: 10, massKg: 78 },
  heavy_cavalry: { hp: 310, attack: 36, defense: 7, speed: 38, range: 10, siegeDamage: 21 },
  horse_archer: { hp: 96, attack: 17, speed: 34, range: 130 },
  heavy_artillery: { hp: 165, attack: 200, range: 200, siegeDamage: 52, speed: 16, turnRadius: 10, defense: 20, attackRate: 0.1, scatter: 24 },
  direct_artillery: { hp: 140, attack: 48, range: 125, siegeDamage: 78, speed: 16 },
  field_medic: { hp: 75, speed: 4, range: 8, ammo: 25, defense: 17, attack: 17, retreatChancePct: 25 },
  laser_rifle: { hp: 70, attack: 30, speed: 22, range: 170 },
};

const projectiles = {
  archer: { speed: 50, weight: 0.1, areaRadius: 0, blendMode: 'normal', shape: 'line', length: 0.7, color: [1, 0.85, 0.25, 1], size: 0.07, trail: 0.15 },
  crossbowman: { speed: 760, weight: 0.025, areaRadius: 0, blendMode: 'normal', shape: 'line', length: 0.9, color: [0.95, 0.98, 1, 1], size: 0.06, trail: 0.25 },
  fire_archer: { speed: 50, weight: 0.3, areaRadius: 4, blendMode: 'additive', shape: 'ball', length: 0.5, color: [1, 0.45, 0.1, 1], size: 0.34, trail: 0.4, impactFx: 'fire' },
  special_unit: { speed: 920, weight: 0.35, areaRadius: 0, blendMode: 'normal', shape: 'line', length: 1.1, color: [0.5, 0.85, 1, 1], size: 0.09, trail: 0.35 },
  horse_archer: { speed: 520, weight: 0.015, areaRadius: 0, blendMode: 'normal', shape: 'line', length: 0.6, color: [1, 0.9, 0.4, 1], size: 0.05, trail: 0.12 },
  direct_artillery: { speed: 70, weight: 6.5, areaRadius: 6, blendMode: 'normal', shape: 'ball', length: 0.8, color: [0.25, 0.7, 0.3, 1], size: 0.6, trail: 0.2, impactFx: 'fire' },
  heavy_artillery: { speed: 40, weight: 30, areaRadius: 14, blendMode: 'normal', shape: 'ball', length: 1.2, color: [0.2, 0.2, 0.24, 1], size: 0.9, trail: 0.25, impactFx: 'fire' },
  laser_rifle: { speed: 920, weight: 0.35, areaRadius: 0, blendMode: 'normal', shape: 'line', length: 1.2, color: [1, 0.95, 0.4, 1], size: 0.08, trail: 0.3 },
};

const textConfig = {
  retreatChancePct: 0,
  formationDensity: 0.5,
  structureHpMult: 4.2,
  commanderName: 'Pangeran Mario',
  commanderSubtitle: 'Raja Jamur',
  playerFactionTag: 'Kerajaan Jamur',
  enemyFactionTag: 'Pasukan Bowser',
  moneyLabel: 'Koin',
  goodsLabel: 'Bintang',
  buffs: {
    fire: { name: 'Bunga Api', effect: 'Serangan +15%' },
    speed: { name: 'Jamur Super', effect: 'Kecepatan +15%' },
    defense: { name: 'Bintang Kebal', effect: 'Pertahanan +20%' },
  },
  units: {
    spearman: { count: 24, label: 'Pejuang Utama', shortLabel: 'Pejuang' },
    shieldman: { count: 20, label: 'Garda Perisai', shortLabel: 'Garda' },
    halberdier: { count: 16, label: 'Infanteri Berat', shortLabel: 'Berat' },
    archer: { count: 20, label: 'Pemanah', shortLabel: 'Pemanah' },
    crossbowman: { count: 16, label: 'Busur Berat', shortLabel: 'Jitu' },
    fire_archer: { count: 12, label: 'Penembak Api', shortLabel: 'Api' },
    special_unit: { count: 10, label: 'Penyihir Es', shortLabel: 'Es' },
    heavy_cavalry: { count: 8, label: 'Kavaleri Yoshi', shortLabel: 'Kavaleri' },
    horse_archer: { count: 8, label: 'Pengintai Kart', shortLabel: 'Kart' },
    heavy_artillery: { count: 4, label: 'Artileri Berat', shortLabel: 'Artileri' },
    direct_artillery: { count: 6, label: 'Artileri Lurus', shortLabel: 'Meriam' },
    field_medic: { count: 6, label: 'Dukun Medis', shortLabel: 'Medis' },
    laser_rifle: { count: 10, label: 'Penembak Bintang', shortLabel: 'Bintang' },
  },
};

const factions = [
  { id: 'mario', name: 'Kerajaan Jamur', tag: 'Pemain', actorName: 'Mario', actorTitle: 'Pangeran Jamur', color: '#e0322c', voxelSlot: 'char.melee' },
  { id: 'luigi', name: 'Ordo Hijau', tag: 'Sekutu', actorName: 'Luigi', actorTitle: 'Pemanah Kerajaan', color: '#3aa64a', voxelSlot: 'char.ranged' },
  { id: 'bowser', name: 'Pasukan Bowser', tag: 'Musuh', actorName: 'Bowser', actorTitle: 'Raja Koopa', color: '#2b5bc7', voxelSlot: 'char.heavy_melee' },
];

const bakeSettings = {
  sunIntensity: 1.08, ambientIntensity: 0.95, sunAzimuth: 330, sunElevation: 40,
  aoRays: 6, shareSkyVis: true, maxSupersample: 2, sharpen: true, gamma: 1.12,
  ruinHeightRatio: 0.38, wallRuinHeightRatio: 0.5, ruinSpread: 0.07, ruinScorch: 0,
  floraCropVox: 0, ruinVoxelPpv: 0.5, ppvBuilding: 1, ppvFlora: 1, ppvCharacter: 1.5, ppvShadow: 0.5,
  framesUnit: 4, framesStructure: 1, framesFlora: 2, phaseOffset: 0,
};

const terrainPalette = {
  soilDry: '#c79a5a', soilRich: '#8a5528',
  grassPrimary: '#4fbf52', grassSecondary: '#2f9a42',
  roadDirt: '#d9b47a', stonePaver: '#b9b2a2', cliffStone: '#8d939c',
  waterShallow: '#59c7f0', waterDeep: '#2b7bc7', hazeDay: '#bfe9ff',
};

const uiTheme = {
  background: '#1f2a44', panel: '#2e3f6b', panelDeep: '#22304f', inset: '#16203a',
  border: '#ffd23f', accent: '#e0322c', accentText: '#fff7dc', text: '#fff7dc', textDim: '#b9c7e8',
};

const theme: P = {
  id: themeId,
  name: themeName,
  updatedAt: now,
  format: 'battle2-theme-v4',
  themeId,
  assetsV4,
  entries,
  bakeSettings,
  terrainPalette,
  uiTheme,
  factions,
  unitStats,
  projectiles,
  textConfig,
  music: buildMusic(themeId),
  sfx: buildSfx(),
};

fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(theme, null, 2) + '\n');
console.log(`Tema ${themeId} ditulis: ${outPath} (${assetsV4.length} aset, ${entries.length} entry)`);

// Update _meta.json activeThemeId
const metaPath = path.join(path.dirname(path.resolve(outPath)), '_meta.json');
if (fs.existsSync(metaPath)) {
  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  meta.activeThemeId = themeId;
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2) + '\n');
  console.log(`_meta.json activeThemeId -> ${themeId}`);
}
