/**
 * Generator tema "Kerajaan Steampunk" (format battle2-theme-v4, 45 aset).
 * Usage: npx tsx scripts/gen-kerajaan-steampunk-v4.ts --theme kerajaan_steampunk --name "Kerajaan Steampunk" --out data/voxel-themes/kerajaan_steampunk.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { VOXEL_ASSET_REGISTRY, themeKindToGeneratorKind } from '../src/data/voxelAssetRegistry.ts';
import type { P } from './v4/kit.ts';
import { buildMelee, buildGuard, buildHeavyMelee, buildRanged, buildPrecisionRanged } from './steampunk-v4/soldiers.ts';
import { buildExplosiveRanged, buildSpecialRanged, buildFastAssault, buildMobileSkirmisher, buildFieldMedic } from './steampunk-v4/pioneers.ts';
import { buildHeavyArtillery, buildDirectArtillery } from './steampunk-v4/siege.ts';
import { buildWallH, buildWallV, buildCornerBastion, buildBarricade, buildMainGate } from './steampunk-v4/walls.ts';
import { buildQuarters, buildDefenseTower, buildBarracks, buildSupplyDepot } from './steampunk-v4/buildings1.ts';
import { buildWorkshop, buildTradePost, buildCommandHQ, buildForwardPost } from './steampunk-v4/buildings2.ts';
import { buildBridge, buildResourceField } from './steampunk-v4/infra.ts';
import { buildFlora, buildGrass, buildRock } from './steampunk-v4/flora.ts';
import { buildAmbientGround, buildAerialScout, buildCritterSmall, buildHerbivoreMed, buildBirdSmall } from './steampunk-v4/fauna.ts';
import { buildMusic, buildSfx } from './steampunk-v4/audio.ts';

function arg(flag: string, fallback: string): string {
  const i = process.argv.indexOf(flag);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const THEME_ID = arg('--theme', 'kerajaan_steampunk');
const THEME_NAME = arg('--name', 'Kerajaan Steampunk');
const OUT = arg('--out', `data/voxel-themes/${THEME_ID}.json`);
const UPDATED_AT = 1798500000000;
const AT = UPDATED_AT;

function buildAllAssets(): Record<string, P> {
  const map: Record<string, P> = {
    'char.melee': buildMelee(),
    'char.guard': buildGuard(),
    'char.heavy_melee': buildHeavyMelee(),
    'char.ranged': buildRanged(),
    'char.precision_ranged': buildPrecisionRanged(),
    'char.explosive_ranged': buildExplosiveRanged(),
    'char.special_ranged': buildSpecialRanged(),
    'char.fast_assault': buildFastAssault(),
    'char.mobile_skirmisher': buildMobileSkirmisher(),
    'siege.heavy_artillery': buildHeavyArtillery(),
    'siege.direct_artillery': buildDirectArtillery(),
    'support.field_medic': buildFieldMedic(),
    'prop.flora.tall': buildFlora('prop.flora.tall'),
    'prop.flora.bloom': buildFlora('prop.flora.bloom'),
    'prop.flora.canopy': buildFlora('prop.flora.canopy'),
    'prop.flora.dry': buildFlora('prop.flora.dry'),
    'prop.flora.spreading': buildFlora('prop.flora.spreading'),
    'prop.flora.stalks': buildFlora('prop.flora.stalks'),
    'prop.grass.tuft': buildGrass('tuft'),
    'prop.grass.tall': buildGrass('tall'),
    'prop.rock.small': buildRock('small'),
    'prop.rock.cluster': buildRock('cluster'),
    'prop.rock.boulder': buildRock('boulder'),
    'fauna.ambient_ground': buildAmbientGround(),
    'fauna.aerial_scout': buildAerialScout(),
    'fauna.critter_small': buildCritterSmall(),
    'fauna.herbivore_med': buildHerbivoreMed(),
    'fauna.bird_small': buildBirdSmall(),
    'prop.rock.slab': buildRock('slab'),
    'prop.rock.spire': buildRock('spire'),
    'structure.quarters': buildQuarters(),
    'structure.defense_tower': buildDefenseTower(),
    'structure.main_gate': buildMainGate(),
    'structure.barracks': buildBarracks(),
    'structure.supply_depot': buildSupplyDepot(),
    'structure.workshop': buildWorkshop(),
    'structure.trade_post': buildTradePost(),
    'structure.command_hq': buildCommandHQ(),
    'structure.forward_post': buildForwardPost(),
    'structure.bridge': buildBridge(),
    'structure.resource_field': buildResourceField(),
    'wall.perimeter_h': buildWallH(),
    'wall.perimeter_v': buildWallV(),
    'wall.corner_bastion': buildCornerBastion(),
    'wall.barricade': buildBarricade(),
  };
  // Contract minimum tube endpoint radius: 0.035 m (clamp after fitAndGround scaling).
  for (const a of Object.values(map)) {
    for (const p of (a.parts as Array<Record<string, any>>)) {
      if (p.kind !== 'tube' || !Array.isArray(p.points)) continue;
      for (const pt of p.points) if (Number(pt.r ?? 0) < 0.035) pt.r = 0.035;
    }
  }
  return map;
}

const UNIT_STATS = {
  spearman: { hp: 104, attack: 18, defense: 3, speed: 25, range: 8 },
  shieldman: { hp: 260, attack: 13, defense: 28, speed: 20, range: 8, siegeDamage: 6 },
  halberdier: { hp: 134, attack: 31, defense: 5, speed: 23, range: 9 },
  archer: { hp: 68, attack: 16, speed: 24, range: 180, scatter: 14 },
  crossbowman: { hp: 72, attack: 26, speed: 21, range: 150, scatter: 8 },
  fire_archer: { hp: 64, attack: 22, speed: 23, range: 130, siegeDamage: 46 },
  special_unit: { hp: 100, attack: 34, defense: 8, speed: 22, range: 140, siegeDamage: 6, soldiersPerSquad: 80, ammo: 10, massKg: 78 },
  heavy_cavalry: { hp: 310, attack: 36, defense: 7, speed: 38, range: 10, siegeDamage: 21 },
  horse_archer: { hp: 96, attack: 17, speed: 34, range: 130 },
  heavy_artillery: { hp: 330, attack: 200, range: 200, siegeDamage: 52, speed: 16, turnRadius: 10, defense: 41, attackRate: 0.1, scatter: 24 },
  direct_artillery: { hp: 290, attack: 48, range: 200, siegeDamage: 78, speed: 16, defense: 36 },
  field_medic: { hp: 75, speed: 18, range: 8, ammo: 25, defense: 17, attack: 17, retreatChancePct: 25 },
  laser_rifle: { hp: 70, attack: 30, speed: 22, range: 170 },
};

const PROJECTILES = {
  archer: { speed: 66, weight: 0.1, areaRadius: 0, blendMode: 'normal', shape: 'line', length: 0.85, size: 0.075, color: [0.85, 0.68, 0.32, 1], trail: true },
  crossbowman: { speed: 66, weight: 0.025, areaRadius: 0, blendMode: 'normal', shape: 'line', length: 1.2, size: 0.05, color: [0.82, 0.86, 0.92, 1], trail: false },
  fire_archer: { speed: 66, weight: 0.3, areaRadius: 4, blendMode: 'additive', shape: 'ball', length: 0.25, size: 0.34, color: [1, 0.55, 0.2, 1], trail: true },
  special_unit: { speed: 66, weight: 0.35, areaRadius: 0, blendMode: 'normal', shape: 'line', length: 2.4, size: 0.14, color: [0.55, 0.95, 1, 1], trail: true },
  horse_archer: { speed: 66, weight: 0.015, areaRadius: 0, blendMode: 'normal', shape: 'line', length: 0.8, size: 0.065, color: [0.9, 0.72, 0.38, 1], trail: false },
  direct_artillery: { speed: 70, weight: 6.5, areaRadius: 6, blendMode: 'normal', shape: 'box', length: 0.5, size: 0.24, color: [0.36, 0.36, 0.4, 1], trail: true },
  heavy_artillery: { speed: 40, weight: 30, areaRadius: 14, blendMode: 'normal', shape: 'ball', length: 0.7, size: 0.46, color: [0.95, 0.45, 0.2, 1], trail: true },
  laser_rifle: { speed: 920, weight: 0.35, areaRadius: 0, blendMode: 'normal', shape: 'line', length: 3.0, size: 0.12, color: [0.6, 0.95, 1, 1], trail: true },
};

const TEXT_CONFIG = {
  commanderName: 'Raja Archibald Vane',
  commanderSubtitle: 'Raja Uap Agung Kerajaan Steampunk',
  playerFactionTag: 'Mahkota Uap',
  enemyFactionTag: 'Legiun Tembaga',
  moneyLabel: 'Koin Kuningan',
  goodsLabel: 'Bahan Bakar Uap',
  repairTitle: 'Bengkel Perbaikan Uap',
  recruitTitle: 'Rekrutmen Pasukan Uap',
  retreatChancePct: 0,
  formationDensity: 1.05,
  structureHpMult: 4.2,
  buffs: {
    fire: { name: 'Tekanan Boiler', effect: 'Serangan +15% selama 20 detik' },
    speed: { name: 'Gigi Akselerasi', effect: 'Kecepatan gerak +15% selama 20 detik' },
    defense: { name: 'Pelat Baja Tebal', effect: 'Pertahanan +20% selama 20 detik' },
  },
  units: {
    spearman: { count: 24, shortLabel: 'Tombak', label: 'Penjaga Tombak Uap' },
    shieldman: { count: 20, shortLabel: 'Perisai', label: 'Garda Perisai Kuningan' },
    halberdier: { count: 16, shortLabel: 'Palu', label: 'Infanteri Berat Mekanik' },
    archer: { count: 20, shortLabel: 'Panah', label: 'Pemanah Uap' },
    crossbowman: { count: 16, shortLabel: 'Senapan', label: 'Penembak Jitu Senapan Uap' },
    fire_archer: { count: 12, shortLabel: 'Penyembur', label: 'Penyembur Api Peledak' },
    special_unit: { count: 10, shortLabel: 'Spesialis', label: 'Spesialis Petir Uap' },
    heavy_cavalry: { count: 8, shortLabel: 'Kavaleri', label: 'Kavaleri Kuda Uap' },
    horse_archer: { count: 8, shortLabel: 'Pengintai', label: 'Pengintai Cepat' },
    heavy_artillery: { count: 4, shortLabel: 'Artileri Berat', label: 'Artileri Berat' },
    direct_artillery: { count: 6, shortLabel: 'Meriam Lurus', label: 'Artileri Lurus' },
    field_medic: { count: 6, shortLabel: 'Medis', label: 'Dukun / Medis Uap' },
    laser_rifle: { count: 10, shortLabel: 'Sinar', label: 'Penembak Sinar Tekanan' },
  },
};

const FACTIONS = [
  { id: 'steam_crown', name: 'Mahkota Uap', tag: 'MKU', actorName: 'Raja Archibald Vane', actorTitle: 'Raja Uap Agung', color: '#c8952f', voxelSlot: 'char.special_ranged' },
  { id: 'brass_guild', name: 'Gilde Kuningan', tag: 'GKO', actorName: 'Ir. Beatrice Cogsworth', actorTitle: 'Insinyur Kepala Gilde', color: '#b5532c', voxelSlot: 'char.heavy_melee' },
  { id: 'copper_legion', name: 'Legiun Tembaga', tag: 'LTM', actorName: 'Kapten Gideon Brass', actorTitle: 'Komandan Legiun Lapangan', color: '#4f7f7a', voxelSlot: 'char.fast_assault' },
];

const UI_THEME = {
  background: '#2a1f12', panel: '#3c2e1a', panelDeep: '#291f11', inset: '#1a130a',
  border: '#9a7a3c', accent: '#e2b65c', accentText: '#1f1607', text: '#f6ecd6', textDim: '#c2b08c',
};

const TERRAIN_PALETTE = {
  soilDry: '#8a6f4d', soilRich: '#6b5237', grassPrimary: '#7b7c42', grassSecondary: '#9a8a4e',
  roadDirt: '#9a815c', stonePaver: '#8d8678', cliffStone: '#6e6256',
  waterShallow: '#4f7d7c', waterDeep: '#27494d', hazeDay: '#d9c8a6',
};

function main() {
  const assetsMap = buildAllAssets();
  const registryIds = VOXEL_ASSET_REGISTRY.map((d) => d.id);
  const missing = registryIds.filter((id) => !assetsMap[id]);
  const extra = Object.keys(assetsMap).filter((id) => !registryIds.includes(id));
  if (missing.length || extra.length) {
    throw new Error(`Coverage mismatch. missing=[${missing.join(', ')}] extra=[${extra.join(', ')}]`);
  }

  const assetsV4 = registryIds.map((id) => assetsMap[id]);
  const entries = VOXEL_ASSET_REGISTRY.map((def) => {
    const v4 = assetsMap[def.id];
    return {
      id: `${THEME_ID}_${def.id.replace(/\./g, '_')}`,
      name: `${def.label.en} (${THEME_NAME})`,
      at: AT,
      registryId: def.id,
      gameSlot: def.gameSlot,
      assetKind: themeKindToGeneratorKind(def.kind),
      themeId: THEME_ID,
      v4,
    };
  });

  const metaPath = path.resolve('data/voxel-themes/_meta.json');
  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  const bakeSettings = { ...(meta.defaultBakeSettings ?? {}) };

  const theme = {
    format: 'battle2-theme-v4',
    id: THEME_ID,
    name: THEME_NAME,
    updatedAt: UPDATED_AT,
    bakeSettings,
    terrainPalette: TERRAIN_PALETTE,
    uiTheme: UI_THEME,
    factions: FACTIONS,
    unitStats: UNIT_STATS,
    projectiles: PROJECTILES,
    textConfig: TEXT_CONFIG,
    music: buildMusic(THEME_ID),
    sfx: buildSfx(),
    assetsV4,
    entries,
  };

  const outAbs = path.resolve(OUT);
  fs.mkdirSync(path.dirname(outAbs), { recursive: true });
  fs.writeFileSync(outAbs, JSON.stringify(theme, null, 2) + '\n');
  meta.activeThemeId = THEME_ID;
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2) + '\n');
  console.log(`Wrote ${outAbs}: ${assetsV4.length} assetsV4, ${entries.length} entries, music=${Object.keys(theme.music).join('/')}, sfx=${Object.keys(theme.sfx).join('/')}`);
  console.log(`Updated ${metaPath}: activeThemeId=${meta.activeThemeId}`);
}

main();
