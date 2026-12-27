/**
 * Generator tema "Kerajaan Namek" (V4 mesh, forge-mesh-v4).
 *
 *   npx tsx scripts/gen-namek-v4.ts --theme kerajaan_namek --name "Kerajaan Namek" --out data/voxel-themes/kerajaan_namek.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { VOXEL_ASSET_REGISTRY, themeKindToGeneratorKind } from '../src/data/voxelAssetRegistry';
import { CONTRACT_TARGET_M, measureV4Bounds } from './v4/contract';
import { buildCharacters } from './namek-v4/characters';
import { buildHeavyArtillery, buildDirectArtillery } from './namek-v4/siege';
import { buildStructures } from './namek-v4/structures';
import { buildNature } from './namek-v4/nature';
import { buildAudio } from './namek-v4/audio';

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  if (i >= 0 && process.argv[i + 1]) return process.argv[i + 1];
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  if (eq) return eq.slice(name.length + 3);
  return fallback;
}

const THEME_ID = arg('theme', 'kerajaan_namek');
const THEME_NAME = arg('name', 'Kerajaan Namek');
const OUT = arg('out', `data/voxel-themes/${THEME_ID}.json`);

const NOW = Date.now();

// ---------------------------------------------------------------------------
// 45 aset
// ---------------------------------------------------------------------------
const assets: Record<string, any> = {};
const addAll = (m: Record<string, any>) => {
  for (const [k, v] of Object.entries(m)) {
    if (assets[k]) throw new Error(`Duplikat asset ${k}`);
    assets[k] = v;
  }
};
addAll(buildCharacters());
addAll({ 'siege.heavy_artillery': buildHeavyArtillery(), 'siege.direct_artillery': buildDirectArtillery() });
addAll(buildStructures());
addAll(buildNature());

const assetsV4: any[] = [];
const entries: any[] = [];
for (const def of VOXEL_ASSET_REGISTRY) {
  const asset = assets[def.id];
  if (!asset) throw new Error(`Aset hilang: ${def.id}`);
  if (asset.registryId !== def.id) throw new Error(`registryId mismatch ${def.id} -> ${asset.registryId}`);
  asset.id = `${THEME_ID}_${def.id.replace(/\./g, '_')}`;
  asset.registryId = def.id;
  asset.format = 'forge-mesh-v4';
  const b = measureV4Bounds(asset.parts);
  const tgt = CONTRACT_TARGET_M[def.id];
  if (tgt) {
    const w = b.mxX - b.mnX, h = b.mxY - b.mnY, d = b.mxZ - b.mnZ;
    const off = Math.max(Math.abs(w / tgt[0] - 1), Math.abs(h / tgt[1] - 1), Math.abs(d / tgt[2] - 1));
    if (off > 0.02) console.log(`  ! ${def.id}: bounds ${w.toFixed(2)}x${h.toFixed(2)}x${d.toFixed(2)} vs target ${tgt.join('x')}`);
  }
  assetsV4.push(asset);
  entries.push({
    id: `${THEME_ID}_${def.id.replace(/\./g, '_')}`,
    name: `${def.label.en} (${THEME_NAME})`,
    at: NOW,
    assetId: asset.id,
    registryId: def.id,
    gameSlot: def.gameSlot,
    assetKind: themeKindToGeneratorKind(def.kind),
    themeId: THEME_ID,
  });
}
if (assetsV4.length !== 45) throw new Error(`assetsV4 = ${assetsV4.length}, harus 45`);

// ---------------------------------------------------------------------------
// Stat combat (paritas standar 27 Des 2026)
// ---------------------------------------------------------------------------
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
  heavy_artillery: { hp: 330, attack: 200, defense: 41, speed: 16, range: 200, siegeDamage: 52, turnRadius: 10, attackRate: 0.1, scatter: 24 },
  direct_artillery: { hp: 290, attack: 48, defense: 36, speed: 16, range: 125, siegeDamage: 78 },
  field_medic: { hp: 75, attack: 17, defense: 17, speed: 18, range: 8, ammo: 25, retreatChancePct: 25 },
  laser_rifle: { hp: 70, attack: 30, speed: 22, range: 170 },
};

const projectiles = {
  archer: { speed: 50, weight: 0.1, areaRadius: 0, blendMode: 'normal', shape: 'line', length: 0.9, color: [0.45, 0.92, 1.0, 1], size: 0.06, trail: [0.3, 0.9, 1.0, 0.7] },
  crossbowman: { speed: 760, weight: 0.025, areaRadius: 0, blendMode: 'normal', shape: 'line', length: 1.5, color: [0.55, 0.95, 1.0, 1], size: 0.09, trail: [0.35, 0.9, 1.0, 0.8] },
  fire_archer: { speed: 50, weight: 0.3, areaRadius: 4, blendMode: 'additive', shape: 'ball', length: 1, color: [1.0, 0.62, 0.22, 1], size: 0.38, trail: [1.0, 0.45, 0.15, 0.8] },
  special_unit: { speed: 920, weight: 0.35, areaRadius: 0, blendMode: 'normal', shape: 'ball', length: 1, color: [0.35, 0.95, 1.0, 1], size: 0.42, trail: [0.4, 0.95, 1.0, 0.9] },
  horse_archer: { speed: 520, weight: 0.015, areaRadius: 0, blendMode: 'normal', shape: 'line', length: 1.1, color: [0.5, 0.92, 1.0, 1], size: 0.07, trail: [0.3, 0.9, 1.0, 0.7] },
  direct_artillery: { speed: 70, weight: 6.5, areaRadius: 6, blendMode: 'normal', shape: 'line', length: 4.0, color: [0.45, 0.98, 1.0, 1], size: 0.24, trail: [0.35, 0.9, 1.0, 0.85] },
  heavy_artillery: { speed: 40, weight: 30, areaRadius: 14, blendMode: 'normal', shape: 'ball', length: 1, color: [0.35, 0.92, 1.0, 1], size: 1.2, trail: [0.3, 0.85, 1.0, 0.75] },
  laser_rifle: { speed: 920, weight: 0.35, areaRadius: 0, blendMode: 'normal', shape: 'line', length: 2.4, color: [0.4, 0.98, 1.0, 1], size: 0.08, trail: [0.35, 0.95, 1.0, 0.9] },
};

const textConfig = {
  retreatChancePct: 0,
  formationDensity: 0.5,
  structureHpMult: 4.2,
  commanderName: 'Guru Besar Namek',
  commanderSubtitle: 'Pemimpin Desa Namek',
  playerFactionTag: 'Namek',
  enemyFactionTag: 'Penyerbu',
  camBase: 'Desa Namek',
  camMid: 'Lembah Ajisa',
  camEnemy: 'Gerbang Benteng Namek',
  repairTitle: 'Perbaiki Bangunan',
  recruitTitle: 'Rekrut Pasukan',
  moneyLabel: 'Koin Namek',
  goodsLabel: 'Kristal Energi',
  buffs: {
    fire: { name: 'Ki Terbangun', effect: 'Serangan +15%' },
    speed: { name: 'Angin Namek', effect: 'Kecepatan +12%' },
    defense: { name: 'Kubah Pelindung', effect: 'Pertahanan +15%' },
  },
  units: {
    spearman: { label: 'Pejuang Utama', shortLabel: 'Pejuang', count: 24 },
    shieldman: { label: 'Garda Perisai', shortLabel: 'Garda', count: 20 },
    halberdier: { label: 'Infanteri Berat', shortLabel: 'Berat', count: 16 },
    archer: { label: 'Pemanah', shortLabel: 'Pemanah', count: 20 },
    crossbowman: { label: 'Penembak Jitu', shortLabel: 'Jitu', count: 16 },
    fire_archer: { label: 'Peledak Api', shortLabel: 'Peledak', count: 12 },
    special_unit: { label: 'Spesialis Jarak Jauh', shortLabel: 'Spesialis', count: 10 },
    heavy_cavalry: { label: 'Kavaleri Cepat', shortLabel: 'Kavaleri', count: 8 },
    horse_archer: { label: 'Pengintai Cepat', shortLabel: 'Pengintai', count: 8 },
    heavy_artillery: { label: 'Artileri Berat', shortLabel: 'Artileri B', count: 4 },
    direct_artillery: { label: 'Artileri Lurus', shortLabel: 'Artileri L', count: 6 },
    field_medic: { label: 'Dukun Medis', shortLabel: 'Dukun', count: 6 },
    laser_rifle: { label: 'Penembak Ki', shortLabel: 'Ki', count: 10 },
  },
};

const factions = [
  { id: 'namek_elder', name: 'Desa Namek', tag: 'Namek', actorName: 'Guru Besar', actorTitle: 'Penjaga Ajisa', color: '#3fc9b8', voxelSlot: 'char.special_ranged' },
  { id: 'namek_guardian', name: 'Garda Perisai', tag: 'Nail', actorName: 'Nail', actorTitle: 'Pejuang Terkuat Namek', color: '#6a4696', voxelSlot: 'char.melee' },
  { id: 'namek_warriors', name: 'Pasukan Tempur', tag: 'Muri', actorName: 'Guru Muri', actorTitle: 'Panglima Pasukan', color: '#e0ad4a', voxelSlot: 'char.heavy_melee' },
];

const terrainPalette = {
  soilDry: '#8a9a6e',
  soilRich: '#5c7a52',
  grassPrimary: '#4fa87e',
  grassSecondary: '#3b8a72',
  roadDirt: '#d8cfa8',
  stonePaver: '#d9e2da',
  cliffStone: '#7d918c',
  waterShallow: '#5fd8c8',
  waterDeep: '#1f6f7a',
  hazeDay: '#bfeae0',
};

const uiTheme = {
  background: '#12262a',
  panel: '#1d3b3d',
  panelDeep: '#142c2f',
  inset: '#0c1f21',
  border: '#3f9c94',
  accent: '#5fe6c8',
  accentText: '#08201d',
  text: '#eaf7f0',
  textDim: '#9dc2b8',
};

const bakeSettings = {
  sunIntensity: 1.08,
  ambientIntensity: 0.95,
  aoRays: 6,
  shareSkyVis: true,
  maxSupersample: 2,
  sharpen: true,
  gamma: 1.12,
  sunAzimuth: 330,
  sunElevation: 42,
  ruinHeightRatio: 0.36,
  wallRuinHeightRatio: 0.46,
  ruinSpread: 0.07,
  ruinScorch: 0.05,
  floraCropVox: 0,
  ruinVoxelPpv: 0.5,
  ppvBuilding: 1,
  ppvFlora: 1,
  ppvCharacter: 1.5,
  ppvShadow: 0.5,
  framesUnit: 4,
  framesStructure: 1,
  framesFlora: 2,
  phaseOffset: 0,
};

const { music, sfx } = buildAudio();

const theme = {
  format: 'battle2-theme-v4',
  id: THEME_ID,
  name: THEME_NAME,
  updatedAt: NOW,
  assetsV4,
  entries,
  bakeSettings,
  projectiles,
  textConfig,
  factions,
  terrainPalette,
  uiTheme,
  unitStats,
  music,
  sfx,
};

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(theme, null, 2) + '\n');
console.log(`Tulis ${OUT}: ${assetsV4.length} aset V4, ${entries.length} entry`);

// Update _meta.json (pertahankan field lain)
const metaPath = 'data/voxel-themes/_meta.json';
try {
  const prev = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  fs.writeFileSync(metaPath, JSON.stringify({ ...prev, activeThemeId: THEME_ID }, null, 2) + '\n');
  console.log(`_meta.json activeThemeId -> ${THEME_ID}`);
} catch (e) {
  console.warn('Gagal update _meta.json:', e);
}
