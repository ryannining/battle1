/**
 * Generator tema Battle2 V4: Kerajaan Doraemon (45 aset).
 * Usage: npx tsx scripts/gen-kerajaan_doraemon-v4.ts --theme kerajaan_doraemon --name "Kerajaan Doraemon" --out data/voxel-themes/kerajaan_doraemon.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { VOXEL_ASSET_REGISTRY, themeKindToGeneratorKind } from '../src/data/voxelAssetRegistry.ts';
import type { P } from './v4/kit.ts';
import {
  buildCharMelee, buildCharGuard, buildCharHeavyMelee, buildCharRanged, buildCharPrecisionRanged,
  buildCharExplosiveRanged, buildCharSpecialRanged, buildCharFastAssault, buildCharMobileSkirmisher,
  buildHeavyArtillery, buildDirectArtillery, buildFieldMedic,
} from './kerajaan_doraemon-v4/characters.ts';
import {
  buildWallH, buildWallV, buildCornerBastion, buildBarricade, buildMainGate, buildDefenseTower,
  buildBridge, buildResourceField, buildCommandHQ, buildQuarters, buildBarracks, buildSupplyDepot,
  buildWorkshop, buildTradePost, buildForwardPost,
} from './kerajaan_doraemon-v4/structures.ts';
import {
  buildTrees, buildGrassTuft, buildGrassTall, buildRockSmall, buildRockCluster, buildRockBoulder,
  buildRockSlab, buildRockSpire, buildFaunaAmbientGround, buildFaunaAerialScout, buildFaunaCritterSmall,
  buildFaunaHerbivoreMed, buildFaunaBirdSmall,
} from './kerajaan_doraemon-v4/nature.ts';
import { MUSIC, SFX } from './kerajaan_doraemon-v4/audio.ts';

function arg(flag: string, fallback = ''): string {
  const i = process.argv.indexOf(flag);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const THEME_ID = arg('--theme', 'kerajaan_doraemon');
const THEME_NAME = arg('--name', 'Kerajaan Doraemon');
const OUT = arg('--out', `data/voxel-themes/${THEME_ID}.json`);

// ---- baseline combat parity (VOXEL_ASSET_CONTRACT_V4 §6) ----
const UNIT_STATS = {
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
const PROJECTILES = {
  archer: { speed: 50, weight: 0.1, areaRadius: 0, blendMode: 'normal' },
  crossbowman: { speed: 105, weight: 0.025, areaRadius: 0, blendMode: 'normal' },
  fire_archer: { speed: 50, weight: 0.3, areaRadius: 4, blendMode: 'additive' },
  special_unit: { speed: 920, weight: 0.35, areaRadius: 0, blendMode: 'normal' },
  horse_archer: { speed: 75, weight: 0.015, areaRadius: 0, blendMode: 'normal' },
  direct_artillery: { speed: 70, weight: 6.5, areaRadius: 6, blendMode: 'normal' },
  heavy_artillery: { speed: 40, weight: 30, areaRadius: 14, blendMode: 'normal' },
  laser_rifle: { speed: 920, weight: 0.35, areaRadius: 0, blendMode: 'normal' },
};
const TEXT_CONFIG = {
  retreatChancePct: 0,
  formationDensity: 0.5,
  structureHpMult: 4.2,
  units: {
    spearman: { count: 24 }, shieldman: { count: 20 }, halberdier: { count: 16 }, archer: { count: 20 },
    crossbowman: { count: 16 }, fire_archer: { count: 12 }, special_unit: { count: 10 }, heavy_cavalry: { count: 8 },
    horse_archer: { count: 8 }, heavy_artillery: { count: 4 }, direct_artillery: { count: 6 },
    field_medic: { count: 6 }, laser_rifle: { count: 10 },
  },
};

function buildAll(): Map<string, P> {
  const map = new Map<string, P>();
  const put = (a: P) => map.set(a.registryId, a);
  // characters
  put(buildCharMelee());
  put(buildCharGuard());
  put(buildCharHeavyMelee());
  put(buildCharRanged());
  put(buildCharPrecisionRanged());
  put(buildCharExplosiveRanged());
  put(buildCharSpecialRanged());
  put(buildCharFastAssault());
  put(buildCharMobileSkirmisher());
  // siege & support
  put(buildHeavyArtillery());
  put(buildDirectArtillery());
  put(buildFieldMedic());
  // flora (official tree tool)
  for (const t of buildTrees()) put(t.asset);
  // ground cover, rocks, fauna
  put(buildGrassTuft());
  put(buildGrassTall());
  put(buildRockSmall());
  put(buildRockCluster());
  put(buildRockBoulder());
  put(buildFaunaAmbientGround());
  put(buildFaunaAerialScout());
  put(buildFaunaCritterSmall());
  put(buildFaunaHerbivoreMed());
  put(buildFaunaBirdSmall());
  put(buildRockSlab());
  put(buildRockSpire());
  // structures & walls
  put(buildWallH());
  put(buildWallV());
  put(buildCornerBastion());
  put(buildBarricade());
  put(buildMainGate());
  put(buildDefenseTower());
  put(buildBridge());
  put(buildResourceField());
  put(buildCommandHQ());
  put(buildQuarters());
  put(buildBarracks());
  put(buildSupplyDepot());
  put(buildWorkshop());
  put(buildTradePost());
  put(buildForwardPost());
  return map;
}

const all = buildAll();
const assetsV4: P[] = [];
const entries: P[] = [];
for (const def of VOXEL_ASSET_REGISTRY) {
  const asset = all.get(def.id);
  if (!asset) throw new Error(`Aset belum dibuat untuk ${def.id}`);
  asset.id = `${THEME_ID}_${def.id.replace(/\./g, '_')}`;
  asset.registryId = def.id;
  asset.name = asset.name || def.label.id;
  assetsV4.push(asset);
  entries.push({
    id: asset.id,
    name: asset.name,
    at: 0,
    registryId: def.id,
    gameSlot: def.gameSlot,
    assetKind: themeKindToGeneratorKind(def.kind),
    themeId: THEME_ID,
    v4: asset,
  });
}
if (assetsV4.length !== 45) throw new Error(`Harus 45 aset, dapat ${assetsV4.length}`);

const meta = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data/voxel-themes/_meta.json'), 'utf8'));
const theme = {
  format: 'battle2-theme-v4',
  id: THEME_ID,
  name: THEME_NAME,
  updatedAt: Date.now(),
  assetsV4,
  entries,
  bakeSettings: meta.defaultBakeSettings,
  ptBakeSettings: meta.defaultPtBakeSettings,
  uiTheme: {
    background: '#0c2238', panel: '#153a5c', panelDeep: '#0d2a45', inset: '#081c30',
    border: '#5fb6e8', accent: '#f3c63a', accentText: '#132638', text: '#f2f9ff', textDim: '#a6c8e0',
  },
  terrainPalette: {
    grass: '#6ab85f', grassDry: '#9fb36a', dirt: '#7c5b40', rock: '#8fa3b5', sand: '#e6d9b0', water: '#2f9ad6',
  },
  factions: [
    { id: 'doraemon', name: 'Kerajaan Doraemon', color: '#1e9be0', accent: '#f3c63a', emissive: '#6fe4ff', unit: 'char.melee', hero: 'char.special_ranged' },
  ],
  unitStats: UNIT_STATS,
  projectiles: PROJECTILES,
  textConfig: TEXT_CONFIG,
  music: MUSIC,
  sfx: SFX,
};

fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(theme, null, 1));
console.log(`Tulis ${OUT}: ${assetsV4.length} aset V4, ${entries.length} entries`);
const metaPath = path.join(process.cwd(), 'data/voxel-themes/_meta.json');
if (path.resolve(OUT) === path.resolve(metaPath, '..', `${THEME_ID}.json`)) {
  meta.activeThemeId = THEME_ID;
  meta.defaultUpdatedAt = Date.now();
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
  console.log(`Update _meta.json activeThemeId = ${THEME_ID}`);
}
