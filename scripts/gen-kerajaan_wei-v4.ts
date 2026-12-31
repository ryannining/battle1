/**
 * Kerajaan Wei — Battle2 V4 theme generator (45 assets + 45 entries, music 4 + sfx 8, combat parity).
 * Usage: npx tsx scripts/gen-kerajaan_wei-v4.ts --theme kerajaan_wei --name "Kerajaan Wei" --out data/voxel-themes/kerajaan_wei.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { P } from './v4/kit.ts';
import { buildMelee, buildGuard, buildHeavyMelee, buildRanged, buildPrecisionRanged, buildExplosiveRanged, buildSpecialRanged, buildFieldMedic } from './kerajaan_wei-v4/units.ts';
import { buildFastAssault, buildMobileSkirmisher } from './kerajaan_wei-v4/cavalry.ts';
import { buildHeavyArtillery, buildDirectArtillery } from './kerajaan_wei-v4/siege.ts';
import { buildWallH, buildWallV, buildCornerBastion, buildBarricade } from './kerajaan_wei-v4/structures-walls.ts';
import { buildMainGate, buildDefenseTower } from './kerajaan_wei-v4/structures-gate.ts';
import { buildBridge, buildResourceField } from './kerajaan_wei-v4/structures-field.ts';
import { buildCommandHQ } from './kerajaan_wei-v4/structures-palace.ts';
import { buildQuarters, buildBarracks, buildSupplyDepot } from './kerajaan_wei-v4/structures-town.ts';
import { buildWorkshop, buildTradePost } from './kerajaan_wei-v4/structures-workshop.ts';
import { buildForwardPost } from './kerajaan_wei-v4/structures-forward.ts';
import { buildFlora, buildGrass } from './kerajaan_wei-v4/nature-trees.ts';
import { buildRocks } from './kerajaan_wei-v4/nature-rocks.ts';
import { buildFauna } from './kerajaan_wei-v4/nature-fauna.ts';
import { buildMusic, buildSfx, buildFactions, buildUiTheme } from './kerajaan_wei-v4/audio.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function parseArgs(argv: string[]): { theme: string; name: string; out: string; meta: boolean } {
  const o = { theme: 'kerajaan_wei', name: 'Kerajaan Wei', out: 'data/voxel-themes/kerajaan_wei.json', meta: true };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--theme') o.theme = argv[++i];
    else if (a === '--name') o.name = argv[++i];
    else if (a === '--out') o.out = argv[++i];
    else if (a === '--no-meta') o.meta = false;
    else if (a === '--help') { console.log('Usage: tsx scripts/gen-kerajaan_wei-v4.ts --theme <id> --name "<Nama>" --out <file> [--no-meta]'); process.exit(0); }
  }
  if (!/^[a-z0-9][a-z0-9_-]{0,47}$/.test(o.theme) || o.theme === '_meta') throw new Error('theme_id tidak valid: ' + o.theme);
  return o;
}

const SLOTS: Record<string, string> = {
  'char.melee': 'unit:spearman', 'char.guard': 'unit:shieldman', 'char.heavy_melee': 'unit:halberdier',
  'char.ranged': 'unit:archer', 'char.precision_ranged': 'unit:crossbowman', 'char.explosive_ranged': 'unit:fire_archer',
  'char.special_ranged': 'unit:special_unit', 'char.fast_assault': 'unit:heavy_cavalry', 'char.mobile_skirmisher': 'unit:horse_archer',
  'siege.heavy_artillery': 'siege:heavy_artillery', 'siege.direct_artillery': 'siege:direct_artillery', 'support.field_medic': 'siege:field_medic',
  'wall.perimeter_h': 'structure:wall_h', 'wall.perimeter_v': 'structure:wall_v', 'wall.corner_bastion': 'structure:wall_corner',
  'wall.barricade': 'structure:palisade', 'structure.main_gate': 'structure:gatehouse', 'structure.defense_tower': 'structure:watchtower',
  'structure.bridge': 'structure:bridge', 'structure.resource_field': 'structure:rice_paddy', 'structure.command_hq': 'structure:palace',
  'structure.quarters': 'structure:house', 'structure.barracks': 'structure:barracks', 'structure.supply_depot': 'structure:granary',
  'structure.workshop': 'structure:forge', 'structure.trade_post': 'structure:market', 'structure.forward_post': 'structure:camp',
  'prop.grass.tuft': 'scatter:grass_tuft', 'prop.grass.tall': 'scatter:grass_tall',
  'prop.rock.small': 'scatter:rock_small', 'prop.rock.cluster': 'scatter:rock_cluster', 'prop.rock.boulder': 'scatter:rock_boulder',
  'prop.rock.slab': 'scatter:rock_slab', 'prop.rock.spire': 'scatter:rock_spire',
  'fauna.ambient_ground': 'scatter:fauna_crawler', 'fauna.critter_small': 'scatter:fauna_lizard', 'fauna.herbivore_med': 'scatter:fauna_deer',
  'fauna.aerial_scout': 'scatter:fauna_drone', 'fauna.bird_small': 'scatter:fauna_junglefowl',
};

function makeEntry(asset: P, themeId: string, now: number): P {
  const reg = String(asset.registryId);
  const slot = SLOTS[reg];
  if (!slot) throw new Error('gameSlot mapping hilang untuk ' + reg);
  const [kind, variant] = slot.split(':');
  const entry: P = {
    id: asset.id, name: asset.name, at: now, registryId: reg,
    gameSlot: { kind, variant, id: slot },
    assetKind: reg.startsWith('char.') || reg === 'support.field_medic' ? 'character' : 'prop',
    themeId, v4: asset,
  };
  return entry;
}

const unitStats: P = {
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
const projectiles: P = {
  archer: { speed: 50, weight: 0.1, areaRadius: 0, blendMode: 'normal' },
  crossbowman: { speed: 105, weight: 0.025, areaRadius: 0, blendMode: 'normal' },
  fire_archer: { speed: 50, weight: 0.3, areaRadius: 4, blendMode: 'additive' },
  special_unit: { speed: 920, weight: 0.35, areaRadius: 0, blendMode: 'normal' },
  horse_archer: { speed: 75, weight: 0.015, areaRadius: 0, blendMode: 'normal' },
  direct_artillery: { speed: 70, weight: 6.5, areaRadius: 6, blendMode: 'normal' },
  heavy_artillery: { speed: 40, weight: 30, areaRadius: 14, blendMode: 'normal' },
  laser_rifle: { speed: 920, weight: 0.35, areaRadius: 0, blendMode: 'normal' },
};
const textConfig: P = {
  retreatChancePct: 0, formationDensity: 0.5, structureHpMult: 4.2,
  units: {
    spearman: { count: 24 }, shieldman: { count: 20 }, halberdier: { count: 16 }, archer: { count: 20 },
    crossbowman: { count: 16 }, fire_archer: { count: 12 }, special_unit: { count: 10 }, heavy_cavalry: { count: 8 },
    horse_archer: { count: 8 }, heavy_artillery: { count: 4 }, direct_artillery: { count: 6 }, field_medic: { count: 6 },
    laser_rifle: { count: 10 },
  },
};

function bakeSettings(): P {
  return {
    sunIntensity: 1.08, ambientIntensity: 0.94, aoRays: 6, shareSkyVis: true, maxSupersample: 2, sharpen: true,
    gamma: 1.12, sunAzimuth: 330, sunElevation: 40, ruinHeightRatio: 0.55, wallRuinHeightRatio: 0.6,
    ruinSpread: 0.07, ruinScorch: 0.05, floraCropVox: 2, ruinVoxelPpv: 0.5, ppvBuilding: 1, ppvFlora: 1,
    ppvCharacter: 1.5, ppvShadow: 0.5, framesUnit: 4, framesStructure: 1, framesFlora: 2, phaseOffset: 0,
  };
}
function ptBakeSettings(): P {
  return {
    aoMode: 'ray', shadowMode: 'dome', maxDomeDist: 13, softShadows: true, sunSoftness: 0.015, giBounces: 2,
    giStrength: 1.2, shadowDarkness: 1.35, emissiveGI: true, specularStrength: 0.35, groundBounceStrength: 100,
    denoise: false, toneMap: 'classic', aaFilter: 'lanczos', renderer: 'webgl2', voxelScale: 1, v4UsePT: true,
    v4RenderMode: 'v4_pt', v4GreedyMesh: true, ptBvhEnabled: true, ptBvhSplit: 'sah', ptBvhLeafSize: 2,
    ptPack3Texels: true, ptProgressive: true, ptSppPerPass: 4, ptQmcR2: true, ptRussianRoulette: true,
    ptAtrous: false, ptShadowAnyHit: true, ptMeshQuality: 'full', gshadowPT: true,
  };
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  const id = args.theme;
  const now = Date.now();

  const lineUnits = [buildMelee, buildGuard, buildHeavyMelee, buildRanged, buildPrecisionRanged, buildExplosiveRanged, buildSpecialRanged, buildFieldMedic, buildFastAssault, buildMobileSkirmisher];
  const siege = [buildHeavyArtillery, buildDirectArtillery];
  const buildings = [buildWallH, buildWallV, buildCornerBastion, buildBarricade, buildMainGate, buildDefenseTower, buildBridge, buildResourceField, buildCommandHQ, buildQuarters, buildBarracks, buildSupplyDepot, buildWorkshop, buildTradePost, buildForwardPost];

  const assetsV4: P[] = [];
  for (const b of lineUnits) assetsV4.push(b(id));
  for (const b of siege) assetsV4.push(b(id));
  for (const b of buildings) assetsV4.push(b(id));

  const flora = buildFlora(id);
  assetsV4.push(...flora.assets);
  assetsV4.push(...buildGrass(id));
  assetsV4.push(...buildRocks(id));
  assetsV4.push(...buildFauna(id));

  const entries: P[] = [...flora.entries];
  for (const a of assetsV4) {
    if (a.registryId.startsWith('prop.flora.')) continue;
    entries.push(makeEntry(a, id, now));
  }
  // stable ordering: assetsV4 and entries aligned by registry order (flora entries positioned to match)
  entries.sort((a, b) => assetsV4.findIndex((x) => x.id === a.id) - assetsV4.findIndex((x) => x.id === b.id));

  if (assetsV4.length !== 45) throw new Error(`assetsV4 harus 45, dapat ${assetsV4.length}`);
  if (entries.length !== 45) throw new Error(`entries harus 45, dapat ${entries.length}`);

  const theme: P = {
    format: 'battle2-theme-v4', id, themeId: id, name: args.name, createdAt: now, updatedAt: now,
    assetsV4, entries,
    bakeSettings: bakeSettings(), ptBakeSettings: ptBakeSettings(), uiTheme: buildUiTheme(),
    factions: buildFactions(),
    unitStats, projectiles, textConfig,
    music: buildMusic(), sfx: buildSfx(),
  };

  const outPath = path.resolve(ROOT, args.out);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(theme, null, 2) + '\n');
  console.log(`gen-kerajaan_wei-v4: ${assetsV4.length} aset, ${entries.length} entries -> ${path.relative(ROOT, outPath)}`);

  if (args.meta) {
    const metaPath = path.resolve(ROOT, 'data/voxel-themes/_meta.json');
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as P;
    meta.activeThemeId = id;
    meta.defaultUpdatedAt = now;
    fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2) + '\n');
    console.log(`_meta.json activeThemeId -> ${id}`);
  }
}

main();
