/**
 * Main generator for Battle2 V4 Theme: Kerajaan Space Marine (Halo Universe RTS)
 * Usage:
 *   npx tsx scripts/gen-space-marine-v4.ts --theme kerajaan_space_marine --name "Kerajaan Space Marine" --out data/voxel-themes/kerajaan_space_marine.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { VOXEL_ASSET_REGISTRY, themeKindToGeneratorKind } from '../src/data/voxelAssetRegistry.ts';
import type { P } from './v4/kit.ts';
import { buildAllUnits } from './space-marine-v4/units.ts';
import { buildAllStructures } from './space-marine-v4/structures.ts';
import { buildAllNature } from './space-marine-v4/nature.ts';
import { buildMusic, buildSfx } from './space-marine-v4/audio.ts';

function parseArgs(argv: string[]) {
  const out = {
    theme: 'kerajaan_space_marine',
    name: 'Kerajaan Space Marine',
    outPath: 'data/voxel-themes/kerajaan_space_marine.json',
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--theme' && argv[i + 1]) out.theme = argv[++i];
    else if (a === '--name' && argv[i + 1]) out.name = argv[++i];
    else if (a === '--out' && argv[i + 1]) out.outPath = argv[++i];
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const rawAssets: P[] = [
  ...buildAllUnits(),
  ...buildAllStructures(),
  ...buildAllNature(),
];

const byReg = new Map<string, P>();
for (const a of rawAssets) {
  if (byReg.has(a.registryId)) {
    throw new Error(`Duplicate asset for registryId: ${a.registryId}`);
  }
  byReg.set(a.registryId, a);
}

// Assemble exact 45-entry order from VOXEL_ASSET_REGISTRY
const assetsV4: P[] = [];
const entries: P[] = [];
const now = Date.now();

for (const def of VOXEL_ASSET_REGISTRY) {
  const asset = byReg.get(def.id);
  if (!asset) throw new Error(`Missing asset for registryId: ${def.id}`);
  assetsV4.push(asset);
  entries.push({
    id: `${args.theme}_${def.id}`,
    name: asset.name ?? def.label.id,
    at: now,
    registryId: def.id,
    gameSlot: def.gameSlot,
    assetKind: themeKindToGeneratorKind(def.kind),
    themeId: args.theme,
    v4: asset,
  });
}

if (assetsV4.length !== 45 || entries.length !== 45) {
  throw new Error(`Expected 45 assets/entries, got ${assetsV4.length}/${entries.length}`);
}

const themeData = {
  format: 'battle2-theme-v4',
  id: args.theme,
  name: args.name,
  version: 4,
  updatedAt: now,
  description: 'Tema RTS futuristik UNSC Kerajaan Space Marine (format V4 mesh, 45 aset orisinal dari gambar referensi).',
  factions: {
    attacker: { name: 'Korps Spartan Alpha', shortName: 'Alpha', color: '#5c6645', accent: '#d8a62d', banner: '#4d7396' },
    defender: { name: 'Garda Orbit Omega', shortName: 'Omega', color: '#4d7396', accent: '#52d6ff', banner: '#314c66' },
  },
  uiTheme: {
    background: '#161b18',
    panel: '#232b24',
    panelDeep: '#1a201b',
    inset: '#111612',
    border: '#5c6645',
    accent: '#52d6ff',
    accentText: '#0c1d24',
    text: '#e8efe9',
    textDim: '#a1b0a3',
  },
  bakeSettings: {
    sunIntensity: 1.08,
    ambientIntensity: 0.92,
    aoRays: 6,
    shareSkyVis: true,
    maxSupersample: 2,
    sharpen: true,
    gamma: 1.15,
    sunAzimuth: 55,
    sunElevation: 38,
    ruinHeightRatio: 0.38,
    wallRuinHeightRatio: 0.5,
    ruinSpread: 0.07,
    ruinScorch: 0,
    floraCropVox: 2,
    ruinVoxelPpv: 0.5,
    ppvBuilding: 1,
    ppvFlora: 1,
    ppvCharacter: 1.5,
    ppvShadow: 0.5,
    framesUnit: 4,
    framesStructure: 1,
    framesFlora: 2,
    phaseOffset: 0,
    usePT: false,
    softShadows: true,
  },
  unitStats: {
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
  },
  projectiles: {
    archer: { speed: 66, weight: 0.1, areaRadius: 0, blendMode: 'normal' },
    crossbowman: { speed: 66, weight: 0.025, areaRadius: 0, blendMode: 'normal' },
    fire_archer: { speed: 66, weight: 0.3, areaRadius: 4, blendMode: 'additive' },
    special_unit: { speed: 66, weight: 0.35, areaRadius: 0, blendMode: 'normal' },
    horse_archer: { speed: 66, weight: 0.015, areaRadius: 0, blendMode: 'normal' },
    direct_artillery: { speed: 70, weight: 6.5, areaRadius: 6, blendMode: 'normal' },
    heavy_artillery: { speed: 40, weight: 30, areaRadius: 14, blendMode: 'normal' },
    laser_rifle: { speed: 920, weight: 0.35, areaRadius: 0, blendMode: 'normal' },
  },
  textConfig: {
    retreatChancePct: 0,
    formationDensity: 1.05,
    structureHpMult: 4.2,
    units: {
      spearman: { count: 24 },
      shieldman: { count: 20 },
      halberdier: { count: 16 },
      archer: { count: 20 },
      crossbowman: { count: 16 },
      fire_archer: { count: 12 },
      special_unit: { count: 10 },
      heavy_cavalry: { count: 8 },
      horse_archer: { count: 8 },
      heavy_artillery: { count: 4 },
      direct_artillery: { count: 6 },
      field_medic: { count: 6 },
      laser_rifle: { count: 10 },
    },
  },
  music: buildMusic(),
  sfx: buildSfx(),
  assetsV4,
  entries,
};

const absOut = path.resolve(args.outPath);
fs.mkdirSync(path.dirname(absOut), { recursive: true });
fs.writeFileSync(absOut, JSON.stringify(themeData, null, 2), 'utf8');
console.log(`Generated ${args.name} (${assetsV4.length} assetsV4, ${entries.length} entries) -> ${absOut}`);
