/**
 * Kerajaan Samurai — Battle2 V4 theme generator (45 assets, battle2-theme-v4).
 * Usage: npx tsx scripts/gen-kerajaan_samurai-v4.ts --theme kerajaan_samurai --name "Kerajaan Samurai" --out data/voxel-themes/kerajaan_samurai.json
 */
import fs from 'fs';
import path from 'path';
import { VOXEL_ASSET_REGISTRY } from '../src/data/voxelAssetRegistry.ts';
import { CONTRACT_TARGET_M, fitAndGround, measureV4Bounds } from './v4/contract.ts';
import {
  buildCharMelee, buildCharGuard, buildCharHeavyMelee, buildCharRanged, buildCharPrecisionRanged,
  buildCharExplosiveRanged, buildCharSpecialRanged, buildCharFastAssault, buildCharMobileSkirmisher,
  buildFieldMedic,
} from './kerajaan_samurai-v4/units.ts';
import { buildHeavyArtillery, buildDirectArtillery } from './kerajaan_samurai-v4/siege.ts';
import {
  buildWallH, buildWallV, buildWallCorner, buildBarricade, buildDefenseTower, buildBridge,
  buildResourceField, buildCommandHQ, buildQuarters, buildBarracks, buildSupplyDepot,
  buildWorkshop, buildTradePost, buildForwardPost, buildMainGate,
} from './kerajaan_samurai-v4/structures.ts';
import {
  FLORA_SPECS, buildFlora, buildGrassTuft, buildGrassTall, buildRockSmall, buildRockCluster,
  buildRockBoulder, buildRockSlab, buildRockSpire, buildAmbientGround, buildAerialScout,
  buildCritterSmall, buildHerbivoreMed, buildBirdSmall,
} from './kerajaan_samurai-v4/nature.ts';
import { buildMusic, buildSfx } from './kerajaan_samurai-v4/audio.ts';

type P = Record<string, any>;

const BUILDERS: Record<string, () => P> = {
  'char.melee': buildCharMelee,
  'char.guard': buildCharGuard,
  'char.heavy_melee': buildCharHeavyMelee,
  'char.ranged': buildCharRanged,
  'char.precision_ranged': buildCharPrecisionRanged,
  'char.explosive_ranged': buildCharExplosiveRanged,
  'char.special_ranged': buildCharSpecialRanged,
  'char.fast_assault': buildCharFastAssault,
  'char.mobile_skirmisher': buildCharMobileSkirmisher,
  'support.field_medic': buildFieldMedic,
  'siege.heavy_artillery': buildHeavyArtillery,
  'siege.direct_artillery': buildDirectArtillery,
  'wall.perimeter_h': buildWallH,
  'wall.perimeter_v': buildWallV,
  'wall.corner_bastion': buildWallCorner,
  'wall.barricade': buildBarricade,
  'structure.defense_tower': buildDefenseTower,
  'structure.bridge': buildBridge,
  'structure.resource_field': buildResourceField,
  'structure.command_hq': buildCommandHQ,
  'structure.quarters': buildQuarters,
  'structure.barracks': buildBarracks,
  'structure.supply_depot': buildSupplyDepot,
  'structure.workshop': buildWorkshop,
  'structure.trade_post': buildTradePost,
  'structure.forward_post': buildForwardPost,
  'structure.main_gate': buildMainGate,
  'prop.grass.tuft': buildGrassTuft,
  'prop.grass.tall': buildGrassTall,
  'prop.rock.small': buildRockSmall,
  'prop.rock.cluster': buildRockCluster,
  'prop.rock.boulder': buildRockBoulder,
  'prop.rock.slab': buildRockSlab,
  'prop.rock.spire': buildRockSpire,
  'fauna.ambient_ground': buildAmbientGround,
  'fauna.aerial_scout': buildAerialScout,
  'fauna.critter_small': buildCritterSmall,
  'fauna.herbivore_med': buildHerbivoreMed,
  'fauna.bird_small': buildBirdSmall,
};
const FLORA_BY_REG: Record<string, () => P> = {};
for (const spec of FLORA_SPECS) FLORA_BY_REG[spec.reg] = () => buildFlora(spec);
Object.assign(BUILDERS, FLORA_BY_REG);

const SCATTER_TARGET: Record<string, [number, number, number]> = {
  'prop.grass.tuft': [0.8, 0.7, 0.8],
  'prop.grass.tall': [0.8, 1.0, 0.8],
  'prop.rock.small': [0.8, 0.6, 0.8],
  'prop.rock.cluster': [1.2, 1.0, 1.2],
  'prop.rock.boulder': [1.8, 1.6, 1.8],
  'prop.rock.slab': [1.0, 0.5, 1.0],
  'prop.rock.spire': [0.9, 1.5, 0.9],
};

const atFixed = 1798628000000;

function arg(flag: string, fallback: string): string {
  const i = process.argv.indexOf(flag);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

function buildUnitStats() {
  return {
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
}

function buildProjectiles() {
  return {
    archer: { speed: 50, weight: 0.1, areaRadius: 0, blendMode: 'normal', length: 0.9, size: 0.08, shape: 'line', color: [0.45, 0.32, 0.18, 1] },
    crossbowman: { speed: 105, weight: 0.025, areaRadius: 0, blendMode: 'normal', length: 1.2, size: 0.07, shape: 'line', color: [0.82, 0.85, 0.88, 1] },
    fire_archer: { speed: 50, weight: 0.3, areaRadius: 4, blendMode: 'additive', length: 1.4, size: 0.22, shape: 'ball', color: [1.0, 0.48, 0.16, 1] },
    special_unit: { speed: 920, weight: 0.35, areaRadius: 0, blendMode: 'normal', length: 1.4, size: 0.09, shape: 'line', color: [1.0, 0.85, 0.4, 1] },
    horse_archer: { speed: 75, weight: 0.015, areaRadius: 0, blendMode: 'normal', length: 0.9, size: 0.07, shape: 'line', color: [0.45, 0.32, 0.18, 1] },
    direct_artillery: { speed: 70, weight: 6.5, areaRadius: 6, blendMode: 'normal', length: 1.2, size: 0.42, shape: 'ball', color: [0.22, 0.22, 0.24, 1] },
    heavy_artillery: { speed: 40, weight: 30, areaRadius: 14, blendMode: 'normal', length: 1.6, size: 0.62, shape: 'ball', color: [0.42, 0.4, 0.38, 1] },
    laser_rifle: { speed: 920, weight: 0.35, areaRadius: 0, blendMode: 'normal', length: 1.2, size: 0.08, shape: 'line', color: [1.0, 0.9, 0.5, 1] },
  };
}

function buildTextConfig() {
  return {
    themeName: 'Kerajaan Samurai',
    commanderName: 'Jenderal Samurai',
    commanderSubtitle: 'Panglima Era Sengoku',
    playerFactionTag: 'Klan Merah',
    enemyFactionTag: 'Klan Musuh',
    camBase: 'Kastil Tenshu',
    camMid: 'Lembah Sakura',
    camEnemy: 'Gerbang Benteng',
    repairTitle: 'Perbaiki Benteng',
    recruitTitle: 'Rekrut Pasukan',
    goldLabel: 'Koban',
    grainLabel: 'Beras',
    moneyLabel: 'Emas',
    goodsLabel: 'Barang',
    goodsPerGoldRate: 2,
    retreatChancePct: 0,
    formationDensity: 0.5,
    structureHpMult: 4.2,
    buffs: {
      fire: { name: 'Panah Api', effect: 'Serangan api membakar bangunan' },
      speed: { name: 'Barisan Cepat', effect: 'Pasukan bergerak lebih cepat' },
      defense: { name: 'Zirah Do-maru', effect: 'Pertahanan pasukan meningkat' },
    },
    units: {
      spearman: { label: 'Pejuang Katana', count: 24 },
      shieldman: { label: 'Garda Perisai', count: 20 },
      halberdier: { label: 'Infanteri Berat', count: 16 },
      archer: { label: 'Pemanah Yumi', count: 20 },
      crossbowman: { label: 'Penembak Jitu', count: 16 },
      fire_archer: { label: 'Penembak Api', count: 12 },
      special_unit: { label: 'Jenderal Samurai', count: 10 },
      heavy_cavalry: { label: 'Kavaleri Samurai', count: 8 },
      horse_archer: { label: 'Pengintai Cepat', count: 8 },
      heavy_artillery: { label: 'Artileri Berat', count: 4 },
      direct_artillery: { label: 'Artileri Lurus', count: 6 },
      field_medic: { label: 'Dukun Medis', count: 6 },
      laser_rifle: { label: 'Busur Berat', count: 10 },
    },
    structures: {
      wall_h: 'Tembok Benteng',
      wall_v: 'Tembok Benteng',
      wall_corner: 'Menara Sudut',
      palisade: 'Barikade',
      gatehouse: 'Gerbang Utama',
      watchtower: 'Menara Pengawas',
      bridge: 'Jembatan Merah',
      rice_paddy: 'Lahan Sawah',
      palace: 'Istana Tenshu',
      house: 'Rumah Sipil',
      barracks: 'Barak Pasukan',
      granary: 'Gudang Logistik',
      forge: 'Bengkel Senjata',
      market: 'Pasar Dagang',
      camp: 'Pos Komando Depan',
    },
  };
}

function buildFactions() {
  return [
    { id: 'klan_merah', name: 'Klan Minamoto', tag: 'Merah', actorName: 'Jenderal Minamoto', actorTitle: 'Panglima Kabuto Merah', color: '#b03a2a', voxelSlot: 'char.special_ranged' },
    { id: 'klan_biru', name: 'Klan Uesugi', tag: 'Biru', actorName: 'Panglima Uesugi', actorTitle: 'Ahli Panah Berkuda', color: '#3f5680', voxelSlot: 'char.mobile_skirmisher' },
    { id: 'klan_emas', name: 'Klan Tokugawa', tag: 'Emas', actorName: 'Jenderal Tokugawa', actorTitle: 'Penguasa Kastil', color: '#d8a53a', voxelSlot: 'char.heavy_melee' },
  ];
}

function buildTerrainPalette() {
  return {
    soilDry: '#8a7a5c', soilRich: '#5f6b3c', grassPrimary: '#5c7a3f', grassSecondary: '#7f9450',
    roadDirt: '#9c8a68', stonePaver: '#8f8b81', cliffStone: '#6f6c65',
    waterShallow: '#5d8f96', waterDeep: '#3c6670', mistColor: '#e8dfcc',
  };
}

function buildBakeSettings() {
  return {
    sunIntensity: 1.12, ambientIntensity: 0.92, aoRays: 6, shareSkyVis: true, maxSupersample: 2,
    sharpen: true, gamma: 1.12, sunAzimuth: 320, sunElevation: 40,
    ruinHeightRatio: 0.38, wallRuinHeightRatio: 0.5, ruinSpread: 0.07, ruinScorch: 0,
    floraCropVox: 0, ruinVoxelPpv: 0.5, ppvBuilding: 1, ppvFlora: 1, ppvCharacter: 1.5,
    ppvShadow: 0.5, framesUnit: 4, framesStructure: 1, framesFlora: 2, phaseOffset: 0,
  };
}

function main() {
  const themeId = arg('--theme', 'kerajaan_samurai');
  const themeName = arg('--name', 'Kerajaan Samurai');
  const outPath = arg('--out', `data/voxel-themes/${themeId}.json`);

  const assetsV4: P[] = [];
  const entries: P[] = [];
  const missing: string[] = [];
  for (const reg of VOXEL_ASSET_REGISTRY as any[]) {
    const id: string = reg.id;
    const builder = BUILDERS[id];
    if (!builder) { missing.push(id); continue; }
    const asset = builder();
    // Grounding + target sizing
    if (CONTRACT_TARGET_M[id]) {
      fitAndGround(asset, CONTRACT_TARGET_M[id]);
    } else if (SCATTER_TARGET[id]) {
      fitAndGround(asset, SCATTER_TARGET[id]);
    } else if (id === 'fauna.aerial_scout') {
      // flying asset: keep floating height, no ground snap
    } else {
      fitAndGround(asset);
    }
    const b = measureV4Bounds(asset.parts);
    console.log(`${id.padEnd(26)} parts=${String(asset.parts.length).padStart(3)} size=${(b.mxX - b.mnX).toFixed(2)}x${(b.mxY - b.mnY).toFixed(2)}x${(b.mxZ - b.mnZ).toFixed(2)} minY=${b.mnY.toFixed(2)}`);
    assetsV4.push(asset);
    entries.push({
      id: `${themeId}_${id.replace(/\./g, '_')}`,
      name: asset.name,
      at: atFixed,
      registryId: id,
      gameSlot: reg.gameSlot,
      assetKind: asset.category,
      themeId,
      v4: asset,
    });
  }
  if (missing.length) console.warn('MISSING builders:', missing);

  const theme: P = {
    format: 'battle2-theme-v4',
    id: themeId,
    themeId,
    name: themeName,
    updatedAt: atFixed,
    assetsV4,
    entries,
    bakeSettings: buildBakeSettings(),
    unitStats: buildUnitStats(),
    projectiles: buildProjectiles(),
    textConfig: buildTextConfig(),
    factions: buildFactions(),
    terrainPalette: buildTerrainPalette(),
    music: buildMusic(),
    sfx: buildSfx(),
  };

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(theme, null, 2));
  console.log(`\nWrote ${outPath}: ${assetsV4.length} assets, ${entries.length} entries`);

  // Update activeThemeId in _meta.json (preserve other fields)
  const metaPath = 'data/voxel-themes/_meta.json';
  if (fs.existsSync(metaPath)) {
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    meta.activeThemeId = themeId;
    fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
    console.log(`Updated ${metaPath} activeThemeId=${themeId}`);
  }
}

main();
