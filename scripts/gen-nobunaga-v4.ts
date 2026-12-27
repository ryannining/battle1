import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { VOXEL_ASSET_REGISTRY } from '../src/data/voxelAssetRegistry.ts';
import { buildCharacters } from './nobunaga-v4/characters.ts';
import { buildSiege } from './nobunaga-v4/siege.ts';
import { buildWalls, buildStructures } from './nobunaga-v4/structures.ts';
import { buildNature } from './nobunaga-v4/nature.ts';
import { buildAudio } from './nobunaga-v4/audio.ts';

const NAMES: Record<string, string> = {
  'char.melee': 'Pejuang Utama',
  'char.guard': 'Garda Perisai',
  'char.heavy_melee': 'Infanteri Berat',
  'char.ranged': 'Pemanah',
  'char.precision_ranged': 'Busur Berat / Penembak Jitu',
  'char.explosive_ranged': 'Penembak Api / Peledak',
  'char.special_ranged': 'Spesialis Jarak Jauh',
  'char.fast_assault': 'Kavaleri / Unit Cepat',
  'char.mobile_skirmisher': 'Pengintai Cepat',
  'support.field_medic': 'Dukun / Medis',
  'siege.heavy_artillery': 'Artileri Berat',
  'siege.direct_artillery': 'Artileri Lurus',
  'prop.flora.tall': 'Pohon Pinus',
  'prop.flora.bloom': 'Pohon Sakura',
  'prop.flora.canopy': 'Pohon Kanopi',
  'prop.flora.dry': 'Pohon Kering',
  'prop.flora.spreading': 'Pohon Rindang',
  'prop.flora.stalks': 'Rumpun Bambu',
  'prop.grass.tuft': 'Semak Kecil',
  'prop.grass.tall': 'Semak Tinggi',
  'prop.rock.small': 'Batu Kecil',
  'prop.rock.cluster': 'Gugusan Batu',
  'prop.rock.boulder': 'Bongkahan Batu',
  'fauna.ambient_ground': 'Makhluk Darat',
  'fauna.aerial_scout': 'Drone Pengintai',
  'fauna.critter_small': 'Fauna Kecil',
  'fauna.herbivore_med': 'Fauna Sedang',
  'fauna.bird_small': 'Burung Liar',
  'fx.fire': 'Api',
  'fx.smoke': 'Asap',
  'structure.quarters': 'Gubuk / Rumah',
  'structure.defense_tower': 'Menara Pengawas',
  'structure.main_gate': 'Gerbang Utama',
  'structure.barracks': 'Barak Pasukan',
  'structure.supply_depot': 'Gudang Perbekalan',
  'structure.workshop': 'Bengkel Senjata',
  'structure.trade_post': 'Pasar / Pos Dagang',
  'structure.command_hq': 'Istana / Markas Utama',
  'structure.forward_post': 'Pos Komando Depan',
  'structure.bridge': 'Jembatan',
  'structure.resource_field': 'Lahan Sumber Daya',
  'wall.perimeter_h': 'Tembok Benteng',
  'wall.perimeter_v': 'Tembok Benteng Memanjang',
  'wall.corner_bastion': 'Menara Sudut',
  'wall.barricade': 'Barikade Lapangan',
};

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
  archer: { speed: 50, weight: 0.1, areaRadius: 0, blendMode: 'normal', shape: 'line', length: 0.9, color: [0.86, 0.8, 0.66, 1], size: 0.07, trail: 0.15 },
  crossbowman: { speed: 760, weight: 0.025, areaRadius: 0, blendMode: 'normal', shape: 'line', length: 1.1, color: [0.93, 0.87, 0.72, 1], size: 0.08, trail: 0.1 },
  fire_archer: { speed: 50, weight: 0.3, areaRadius: 4, blendMode: 'additive', shape: 'ball', color: [1, 0.48, 0.16, 1], size: 0.36, trail: 0.5, impactFx: 'fire' },
  special_unit: { speed: 920, weight: 0.35, areaRadius: 0, blendMode: 'normal', shape: 'line', length: 1.4, color: [1, 0.84, 0.45, 1], size: 0.09, trail: 0.25, impactFx: 'spark' },
  horse_archer: { speed: 520, weight: 0.015, areaRadius: 0, blendMode: 'normal', shape: 'line', length: 0.8, color: [0.82, 0.76, 0.62, 1], size: 0.065, trail: 0.16 },
  direct_artillery: { speed: 70, weight: 6.5, areaRadius: 6, blendMode: 'normal', shape: 'ball', color: [0.2, 0.2, 0.22, 1], size: 0.34, trail: 0.3, impactFx: 'dust' },
  heavy_artillery: { speed: 40, weight: 30, areaRadius: 14, blendMode: 'normal', shape: 'ball', color: [0.34, 0.3, 0.26, 1], size: 0.58, trail: 0.45, impactFx: 'bigDust' },
  laser_rifle: { speed: 920, weight: 0.35, areaRadius: 0, blendMode: 'normal', shape: 'line', length: 1.0, color: [0.95, 0.78, 0.42, 1], size: 0.07, trail: 0.15 },
};

const TEXT_CONFIG = {
  retreatChancePct: 0,
  formationDensity: 0.5,
  structureHpMult: 4.2,
  commanderName: 'Oda Nobunaga',
  commanderSubtitle: 'Daimyo Klan Oda',
  playerFactionTag: 'ODA',
  enemyFactionTag: 'TKD',
  camBase: 'Kastil Azuchi',
  camMid: 'Lembah Sengoku',
  camEnemy: 'Tanah Musuh',
  repairTitle: 'Perbaiki Benteng',
  recruitTitle: 'Rekrut Pasukan',
  moneyLabel: 'Koku',
  goodsLabel: 'Beras',
  buffs: {
    fire: { name: 'Api Tanegashima', effect: 'Serangan pasukan +20%' },
    speed: { name: 'Jalan Cepat', effect: 'Kecepatan gerak +15%' },
    defense: { name: 'Benteng Hidaka', effect: 'Pertahanan pasukan +20%' },
  },
  units: {
    spearman: { shortLabel: 'Pejuang', label: 'Pejuang Utama', count: 24 },
    shieldman: { shortLabel: 'Garda', label: 'Garda Perisai', count: 20 },
    halberdier: { shortLabel: 'Kanabo', label: 'Infanteri Berat', count: 16 },
    archer: { shortLabel: 'Pemanah', label: 'Pemanah Yumi', count: 20 },
    crossbowman: { shortLabel: 'Jitu', label: 'Penembak Jitu', count: 16 },
    fire_archer: { shortLabel: 'Api', label: 'Penembak Api', count: 12 },
    special_unit: { shortLabel: 'Nobunaga', label: 'Oda Nobunaga', count: 10 },
    heavy_cavalry: { shortLabel: 'Kavaleri', label: 'Kavaleri Berat', count: 8 },
    horse_archer: { shortLabel: 'Pengintai', label: 'Pengintai Cepat', count: 8 },
    heavy_artillery: { shortLabel: 'Ozutsu', label: 'Artileri Berat', count: 4 },
    direct_artillery: { shortLabel: 'Meriam', label: 'Artileri Lurus', count: 6 },
    field_medic: { shortLabel: 'Dukun', label: 'Dukun Medis', count: 6 },
    laser_rifle: { shortLabel: 'Cadangan', label: 'Penembak Cadangan', count: 10 },
  },
};

const FACTIONS = [
  { id: 'oda', name: 'Klan Oda', tag: 'ODA', actorName: 'Oda Nobunaga', actorTitle: 'Daimyo Penakluk', color: '#a92024', voxelSlot: 'char.special_ranged' },
  { id: 'takeda', name: 'Klan Takeda', tag: 'TKD', actorName: 'Takeda Shingen', actorTitle: 'Macan Kai', color: '#223a5e', voxelSlot: 'char.fast_assault' },
  { id: 'uesugi', name: 'Klan Uesugi', tag: 'USG', actorName: 'Uesugi Kenshin', actorTitle: 'Naga Echigo', color: '#d7a43a', voxelSlot: 'char.heavy_melee' },
];

const TERRAIN_PALETTE = {
  soilDry: '#8b7252', soilRich: '#5d4a32', grassPrimary: '#5f7a3e', grassSecondary: '#7b914b',
  roadDirt: '#9c825d', stonePaver: '#8f8d83', cliffStone: '#6e706d', waterShallow: '#5f98a0',
  waterDeep: '#2f6473', hazeDay: '#d8c9ab',
};

const UI_THEME = {
  background: '#1d1713', panel: '#33251c', panelDeep: '#241913', inset: '#140f0c', border: '#9a6f32',
  accent: '#d9a43c', accentText: '#1b1206', text: '#f4ead6', textDim: '#c2b192',
};

function parseArgs(argv: string[]): { theme: string; name: string; out: string } {
  let theme = 'kerajaan_nobunaga';
  let name = 'Kerajaan Nobunaga';
  let out = 'data/voxel-themes/kerajaan_nobunaga.json';
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--theme') theme = argv[++i] ?? theme;
    else if (a === '--name') name = argv[++i] ?? name;
    else if (a === '--out') out = argv[++i] ?? out;
  }
  return { theme, name, out };
}

function main(): void {
  const { theme, name, out } = parseArgs(process.argv);
  if (!/^[a-z0-9][a-z0-9_-]{0,47}$/.test(theme) || theme === '_meta') throw new Error(`theme_id tidak valid: ${theme}`);

  const metaPath = resolve('data/voxel-themes/_meta.json');
  const prevMeta = JSON.parse(readFileSync(metaPath, 'utf8'));
  const defaultBake = prevMeta.defaultBakeSettings ?? {};
  const defaultPt = prevMeta.defaultPtBakeSettings ?? {};

  const rawAssets: any[] = [
    ...buildCharacters(theme),
    ...buildSiege(theme),
    ...buildWalls(theme),
    ...buildStructures(theme),
    ...buildNature(theme),
  ];
  const byReg = new Map<string, any>();
  for (const a of rawAssets) {
    if (byReg.has(a.registryId)) throw new Error(`Duplikat registryId: ${a.registryId}`);
    byReg.set(a.registryId, a);
  }
  if (rawAssets.length !== VOXEL_ASSET_REGISTRY.length) {
    throw new Error(`Jumlah aset ${rawAssets.length}, harus ${VOXEL_ASSET_REGISTRY.length}`);
  }

  const now = Date.now();
  const entries: any[] = [];
  const assetsV4: any[] = [];
  for (const def of VOXEL_ASSET_REGISTRY) {
    const asset = byReg.get(def.id);
    if (!asset) throw new Error(`Aset hilang untuk registryId: ${def.id}`);
    const displayName = NAMES[def.id] ?? asset.name;
    asset.name = displayName;
    assetsV4.push(asset);
    entries.push({
      id: `${theme}_${def.id.replace(/\./g, '_')}`,
      name: displayName,
      at: now,
      registryId: def.id,
      gameSlot: def.gameSlot,
      assetKind: def.id.startsWith('char.') || def.id === 'support.field_medic' ? 'character' : 'prop',
      themeId: theme,
    });
  }

  const { music, sfx } = buildAudio();
  const bakeSettings = {
    ...defaultBake,
    ...defaultPt,
    sunIntensity: 1.6, ambientIntensity: 0.45, aoRays: 3, shareSkyVis: true, maxSupersample: 2,
    sharpen: true, gamma: 1.05, sunAzimuth: 330, sunElevation: 42, ruinHeightRatio: 0.38,
    wallRuinHeightRatio: 0.5, ruinSpread: 0.07, ruinScorch: 0, floraCropVox: 0, ruinVoxelPpv: 0.5,
    ppvBuilding: 1, ppvFlora: 1, ppvCharacter: 1.5, ppvShadow: 0.5, framesUnit: 6, framesStructure: 1,
    framesFlora: 2, phaseOffset: 0, voxelScale: 1, v4UsePT: true, v4RenderMode: 'v4_pt',
  };

  const themeJson = {
    format: 'battle2-theme-v4',
    id: theme,
    name,
    updatedAt: now,
    assetsUpdatedAt: now,
    entries,
    assetsV4,
    bakeSettings,
    projectiles: PROJECTILES,
    textConfig: TEXT_CONFIG,
    factions: FACTIONS,
    terrainPalette: TERRAIN_PALETTE,
    uiTheme: UI_THEME,
    unitStats: UNIT_STATS,
    music,
    sfx,
  };

  const outPath = resolve(out);
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(themeJson, null, 2) + '\n', 'utf8');

  const nextMeta = { ...prevMeta, activeThemeId: theme, defaultUpdatedAt: now };
  writeFileSync(metaPath, JSON.stringify(nextMeta, null, 2) + '\n', 'utf8');

  console.log(`Wrote ${outPath} (${assetsV4.length} aset, ${entries.length} entry, ${(JSON.stringify(themeJson).length / 1024).toFixed(0)} KB)`);
  console.log(`activeThemeId = ${theme}`);
}

main();
