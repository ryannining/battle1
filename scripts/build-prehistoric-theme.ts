// One-off generator: "Perang Prasejarah" default theme (45 canonical assets + audio).
// Run: bunx tsx scripts/build-prehistoric-theme.ts
import { VOXEL_ASSET_REGISTRY, themeKindToGeneratorKind } from '../src/data/voxelAssetRegistry';
import { buildAssetById, repairCharacter, validateCharacter } from '../src/engine/voxel';
import type { VoxelCharacter } from '../src/types/voxel';
import { writeFile } from 'node:fs/promises';
import { UNIT_DEFINITIONS } from '../src/data/campaigns';
import type { UnitTypeId } from '../src/types/game';

const THEME_ID = 'default';
const THEME_NAME = 'Perang Prasejarah';
const now = Date.now();

const PALETTE: Record<string, string> = {
  '1': '#4B3222', '2': '#6B4A2E', '3': '#8A6038', '4': '#2C1F15',
  '5': '#A9814F', '6': '#C7A66B', '7': '#5C4A2E', '8': '#3E4A2C',
  '9': '#7C8A4A', 'a': '#D8C08A', 'b': '#6E7A50', 'c': '#9AA46A',
  d: '#B98F52', e: '#E0CDA0', f: '#4A3A2A', g: '#8C6B3E',
};

type RawPart = {
  size: number[];
  offset: number[];
  pivot?: number[];
  parent?: string;
  ops: unknown[][];
};

const part = (size: number[], offset: number[], ops: unknown[][], extra: Partial<RawPart> = {}): RawPart => ({
  size, offset, pivot: extra.pivot ?? [0, 0, 0], ...(extra.parent !== undefined ? { parent: extra.parent } : {}), ops,
});

const idle = { idle: { duration: 2.2, loop: true, tracks: {} } };

interface StructSpec { size: [number, number, number]; offset: [number, number, number]; parts: Record<string, RawPart>; }

const structures: Record<string, StructSpec> = {
  'structure.quarters': {
    size: [92, 76, 84], offset: [-46, 0, -42],
    parts: {
      hut: part([92, 76, 84], [-46, 0, -42], [
        ['box', 3, 0, 5, 88, 38, 78, '2'],
        ['box', 36, 0, 4, 55, 27, 9, '0'],
        ['ellip', 46, 40, 42, 49, 21, 45, '3'],
        ['box', 8, 36, 10, 84, 42, 74, '6'],
        ['line', 8, 42, 20, 84, 44, 20, '7', 2],
        ['line', 8, 44, 64, 84, 46, 64, '7', 2],
      ]),
      totem: part([8, 30, 8], [-4, 40, -4], [['box', 0, 0, 0, 7, 28, 7, '1'], ['ellip', 4, 24, 4, 4, 5, 4, 'a']]),
    },
  },
  'structure.defense_tower': {
    size: [100, 160, 100], offset: [-50, 0, -50],
    parts: {
      tower: part([100, 160, 100], [-50, 0, -50], [
        ['box', 8, 0, 8, 18, 120, 18, '1'], ['box', 80, 0, 8, 90, 120, 18, '1'],
        ['box', 8, 0, 80, 18, 120, 90, '1'], ['box', 80, 0, 80, 90, 120, 90, '1'],
        ['box', 4, 34, 4, 94, 46, 94, '2'], ['box', 4, 76, 4, 94, 88, 94, '2'],
        ['box', 4, 112, 4, 94, 124, 94, '2'],
        ['ellip', 50, 132, 50, 44, 18, 44, '3'],
        ['line', 50, 140, 50, 50, 158, 50, '6', 2],
      ]),
      ladder: part([8, 110, 6], [-4, 0, 50], [['box', 0, 0, 0, 2, 110, 5, '7'], ['box', 6, 0, 0, 8, 110, 5, '7']], { pivot: [0, 0, 0] }),
    },
  },
  'structure.main_gate': {
    size: [276, 168, 70], offset: [-138, 0, -35],
    parts: {
      gate: part([276, 168, 70], [-138, 0, -35], [
        ['box', 0, 0, 0, 68, 74, 69, '1'], ['box', 208, 0, 0, 275, 74, 69, '1'],
        ['box', 68, 42, 8, 207, 74, 60, '2'],
        ['box', 84, 0, 4, 104, 60, 10, '7'], ['box', 172, 0, 4, 192, 60, 10, '7'],
        ['box', 108, 0, 4, 128, 47, 9, 'b'], ['box', 148, 0, 4, 168, 47, 9, 'b'],
        ['ellip', 138, 88, 35, 70, 20, 40, '3'],
        ['line', 20, 74, 35, 20, 132, 35, '6', 3], ['line', 256, 74, 35, 256, 132, 35, '6', 3],
        ['box', 6, 132, 10, 92, 166, 60, '2'], ['box', 184, 132, 10, 270, 166, 60, '2'],
      ]),
    },
  },
  'structure.barracks': {
    size: [126, 96, 88], offset: [-63, 0, -44],
    parts: {
      longhouse: part([126, 96, 88], [-63, 0, -44], [
        ['box', 4, 0, 6, 121, 54, 82, '2'],
        ['box', 46, 0, 4, 79, 34, 8, '0'],
        ['ellip', 63, 66, 44, 63, 26, 46, '3'],
        ['line', 8, 58, 14, 118, 60, 14, '1', 2],
        ['line', 8, 58, 74, 118, 60, 74, '1', 2],
      ]),
      rack: part([36, 26, 10], [-18, 0, 34], [['box', 0, 0, 0, 3, 24, 8, '1'], ['box', 32, 0, 0, 35, 24, 8, '1'], ['line', 2, 20, 4, 33, 20, 4, 'a', 2]]),
    },
  },
  'structure.supply_depot': {
    size: [96, 102, 96], offset: [-48, 0, -48],
    parts: {
      granary: part([96, 102, 96], [-48, 0, -48], [
        ['box', 12, 0, 12, 20, 42, 20, '1'], ['box', 76, 0, 12, 84, 42, 20, '1'],
        ['box', 12, 0, 76, 20, 42, 84, '1'], ['box', 76, 0, 76, 84, 42, 84, '1'],
        ['box', 6, 42, 6, 90, 76, 90, '2'],
        ['ellip', 48, 80, 48, 48, 20, 48, '3'],
        ['line', 18, 76, 18, 78, 78, 18, 'a', 2],
      ]),
      pots: part([28, 18, 18], [-14, 0, 30], [['ellip', 14, 8, 9, 12, 8, 8, '7']]),
    },
  },
  'structure.workshop': {
    size: [108, 112, 90], offset: [-54, 0, -45],
    parts: {
      shed: part([108, 112, 90], [-54, 0, -45], [
        ['box', 4, 0, 8, 14, 78, 18, '1'], ['box', 94, 0, 8, 104, 78, 18, '1'],
        ['box', 4, 0, 72, 14, 78, 82, '1'], ['box', 94, 0, 72, 104, 78, 82, '1'],
        ['box', 0, 78, 0, 108, 90, 90, '3'],
        ['box', 30, 0, 30, 78, 26, 62, '4'],
        ['ellip', 54, 30, 46, 14, 6, 14, '6'],
        ['line', 54, 30, 46, 54, 50, 46, '9', 3],
      ]),
      anvil: part([24, 14, 16], [-12, 0, 18], [['box', 0, 0, 0, 23, 5, 15, '5'], ['box', 6, 5, 4, 17, 13, 11, '4']]),
    },
  },
  'structure.trade_post': {
    size: [104, 74, 82], offset: [-52, 0, -41],
    parts: {
      hutA: part([44, 54, 40], [-52, 0, -41], [
        ['box', 0, 0, 0, 43, 30, 39, '2'], ['ellip', 22, 34, 20, 24, 16, 20, '3'],
        ['box', 14, 0, 0, 29, 20, 3, '0'],
      ]),
      hutB: part([44, 44, 36], [8, 0, 0], [
        ['box', 0, 0, 0, 43, 24, 35, '1'], ['ellip', 22, 28, 18, 24, 14, 18, '3'],
      ]),
      awning: part([70, 8, 30], [-38, 34, 26], [['box', 0, 0, 0, 69, 6, 29, '7']]),
      goods: part([16, 12, 16], [20, 0, 26], [['ellip', 8, 6, 8, 7, 6, 7, '5']]),
    },
  },
  'structure.command_hq': {
    size: [184, 178, 144], offset: [-92, 0, -72],
    parts: {
      palace: part([184, 178, 144], [-92, 0, -72], [
        ['box', 0, 0, 0, 183, 30, 143, '2'],
        ['box', 18, 30, 14, 165, 96, 129, '1'],
        ['box', 52, 30, 10, 131, 74, 18, '0'],
        ['ellip', 92, 116, 72, 92, 34, 70, '3'],
        ['box', 26, 96, 20, 157, 138, 123, '2'],
        ['ellip', 92, 160, 72, 74, 28, 58, '3'],
        ['line', 92, 176, 72, 92, 178, 72, '6', 3],
        ['line', 16, 30, 30, 16, 110, 30, '1', 3], ['line', 167, 30, 30, 167, 110, 30, '1', 3],
        ['line', 16, 30, 114, 16, 110, 114, '1', 3], ['line', 167, 30, 114, 167, 110, 114, '1', 3],
      ]),
      totems: part([54, 46, 12], [-27, 30, 60], [
        ['box', 0, 0, 0, 10, 44, 10, '1'], ['box', 22, 0, 0, 32, 44, 10, '1'], ['box', 44, 0, 0, 54, 44, 10, '1'],
        ['ellip', 5, 38, 5, 6, 7, 6, 'a'], ['ellip', 27, 38, 5, 6, 7, 6, 'a'], ['ellip', 49, 38, 5, 6, 7, 6, 'a'],
      ]),
    },
  },
  'structure.forward_post': {
    size: [112, 94, 94], offset: [-56, 0, -47],
    parts: {
      camp: part([112, 94, 94], [-56, 0, -47], [
        ['ellip', 56, 26, 47, 43, 26, 40, '2'],
        ['box', 36, 0, 6, 56, 30, 12, '0'],
        ['line', 8, 0, 8, 8, 70, 8, '1', 3], ['line', 103, 0, 8, 103, 70, 8, '1', 3],
        ['line', 8, 0, 85, 8, 70, 85, '1', 3], ['line', 103, 0, 85, 103, 70, 85, '1', 3],
        ['line', 8, 66, 8, 103, 66, 8, '7', 2],
        ['line', 56, 44, 47, 56, 92, 47, 'a', 2],
      ]),
      fire: part([16, 18, 16], [-8, 0, 30], [['box', 0, 0, 0, 15, 4, 15, '4'], ['ellip', 8, 12, 8, 6, 8, 6, '9']]),
    },
  },
  'structure.bridge': {
    size: [200, 30, 96], offset: [-100, 0, -48],
    parts: {
      deck: part([200, 30, 96], [-100, 0, -48], [
        ['box', 0, 8, 8, 199, 18, 88, '2'],
        ['line', 4, 20, 12, 195, 20, 12, '1', 3], ['line', 4, 20, 84, 195, 20, 84, '1', 3],
        ['box', 16, 0, 12, 28, 8, 26, '1'], ['box', 92, 0, 12, 104, 8, 26, '1'], ['box', 168, 0, 12, 180, 8, 26, '1'],
        ['box', 16, 0, 70, 28, 8, 84, '1'], ['box', 92, 0, 70, 104, 8, 84, '1'], ['box', 168, 0, 70, 180, 8, 84, '1'],
      ]),
    },
  },
  'structure.resource_field': {
    size: [172, 12, 172], offset: [-86, 0, -86],
    parts: {
      field: part([172, 12, 172], [-86, 0, -86], [
        ['box', 0, 0, 0, 171, 2, 171, '7'],
        ['box', 8, 2, 14, 164, 3, 24, 'b'], ['box', 8, 2, 44, 164, 3, 54, 'b'],
        ['box', 8, 2, 74, 164, 3, 84, 'b'], ['box', 8, 2, 104, 164, 3, 114, 'b'],
        ['box', 8, 2, 134, 164, 3, 144, 'b'],
        ['line', 0, 0, 0, 0, 10, 0, '2', 2], ['line', 171, 0, 0, 171, 10, 0, '2', 2],
        ['line', 0, 0, 171, 0, 10, 171, '2', 2], ['line', 171, 0, 171, 171, 10, 171, '2', 2],
      ]),
      scarecrow: part([14, 12, 8], [-7, 2, 80], [['box', 5, 0, 0, 8, 11, 2, '1'], ['line', 0, 8, 1, 13, 8, 1, '7', 2], ['ellip', 7, 11, 1, 4, 4, 4, 'a']]),
    },
  },
  'wall.perimeter_h': {
    size: [164, 74, 32], offset: [-82, 0, -16],
    parts: { wall: part([164, 74, 32], [-82, 0, -16], [
      ['box', 0, 0, 6, 163, 10, 25, '1'],
      ...Array.from({ length: 11 }, (_, i) => ['box', i * 15, 10, 8, i * 15 + 9, 58 + (i % 3) * 5, 23, '2'] as unknown[]),
      ['line', 0, 52, 8, 163, 52, 8, '7', 3],
      ['line', 0, 36, 24, 163, 36, 24, '7', 2],
      ['line', 0, 70, 16, 163, 70, 16, '6', 2],
    ]) },
  },
  'wall.perimeter_v': {
    size: [32, 74, 164], offset: [-16, 0, -82],
    parts: { wall: part([32, 74, 164], [-16, 0, -82], [
      ['box', 6, 0, 0, 25, 10, 163, '1'],
      ...Array.from({ length: 11 }, (_, i) => ['box', 8, 10, i * 15, 23, 58 + (i % 3) * 5, i * 15 + 9, '2'] as unknown[]),
      ['line', 8, 52, 0, 8, 52, 163, '7', 3],
      ['line', 24, 36, 0, 24, 36, 163, '7', 2],
      ['line', 16, 70, 0, 16, 70, 163, '6', 2],
    ]) },
  },
  'wall.corner_bastion': {
    size: [104, 78, 104], offset: [-24, 0, -24],
    parts: { corner: part([104, 78, 104], [-24, 0, -24], [
      ['box', 0, 0, 0, 103, 10, 39, '1'], ['box', 0, 0, 0, 39, 10, 103, '1'],
      ['box', 0, 10, 8, 103, 66, 31, '2'], ['box', 8, 10, 0, 31, 66, 103, '2'],
      ['ellip', 20, 78, 20, 24, 18, 24, '3'],
      ['line', 0, 62, 8, 103, 62, 8, '6', 2], ['line', 8, 62, 0, 8, 62, 103, '6', 2],
    ]) },
  },
  'wall.barricade': {
    size: [128, 54, 22], offset: [-64, 0, -11],
    parts: { barricade: part([128, 54, 22], [-64, 0, -11], [
      ...Array.from({ length: 16 }, (_, i) => ['box', i * 8, 0, 3, i * 8 + 5, 34 + (i % 4) * 5, 18, '2'] as unknown[]),
      ['line', 0, 24, 6, 127, 30, 6, '7', 3], ['line', 0, 40, 16, 127, 46, 16, '7', 2],
      ['line', 0, 8, 11, 127, 8, 11, '1', 3],
    ]) },
  },
};

function recolor(ch: VoxelCharacter, kind: string): VoxelCharacter {
  const out: VoxelCharacter = JSON.parse(JSON.stringify(ch));
  const pal: Record<string, string> = {};
  for (const [k, hex] of Object.entries(out.palette)) {
    if (!/^#[0-9a-f]{6}$/i.test(hex)) { pal[k] = hex; continue; }
    const r = parseInt(hex.slice(1, 3), 16) / 255;
    const g = parseInt(hex.slice(3, 5), 16) / 255;
    const b = parseInt(hex.slice(5, 7), 16) / 255;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const greenish = g > r * 1.08 && g > b * 1.08;
    if (greenish && (kind === 'tree' || kind === 'grass')) {
      pal[k] = lum < 0.25 ? '#2E4020' : lum < 0.45 ? '#4A632C' : lum < 0.65 ? '#6E8542' : '#96A45A';
    } else if (kind === 'rock' || kind === 'structure' || kind === 'wall') {
      pal[k] = lum < 0.2 ? '#2A2118' : lum < 0.36 ? '#453326' : lum < 0.52 ? '#5E4630' : lum < 0.68 ? '#7A5A3A' : lum < 0.82 ? '#9A7A4C' : '#C3A97A';
    } else {
      pal[k] = lum < 0.18 ? '#241A12' : lum < 0.32 ? '#3E2A1B' : lum < 0.48 ? '#5C3C24' : lum < 0.62 ? '#7C5530' : lum < 0.78 ? '#A87B48' : '#D6BC88';
    }
  }
  out.palette = pal;
  out.rig = 'fk';
  const parents: Record<string, string> = {
    torso: 'pelvis', head: 'torso', armL: 'torso', armR: 'torso', legL: 'pelvis', legR: 'pelvis',
    weaponR: 'armR', shieldL: 'armL', backpack: 'torso', cape: 'torso', sashimono: 'torso', flag: 'torso',
    horseNeck: 'horseBody', horseHead: 'horseNeck', horseTail: 'horseBody',
    horseLegFL: 'horseBody', horseLegFR: 'horseBody', horseLegBL: 'horseBody', horseLegBR: 'horseBody',
  };
  for (const [name, p] of Object.entries(out.parts ?? {})) {
    if (p.parent === undefined && parents[name]) p.parent = parents[name];
    if (p.parent === undefined) p.parent = '';
  }
  return out;
}

const unitLabels: Partial<Record<string, { label: string; short: string; role: string }>> = {
  'char.melee': { label: 'Penombak Batu', short: 'Tombak', role: 'Infanteri Tombak Prasejarah' },
  'char.guard': { label: 'Garda Kulit', short: 'Garda', role: 'Pelindung Perisai Kulit' },
  'char.heavy_melee': { label: 'Pemburu Kapak', short: 'Kapak', role: 'Serbu Kapak Batu' },
  'char.ranged': { label: 'Pelempar Tombak', short: 'Tombak Lempar', role: 'Penyerang Jarak Jauh' },
  'char.precision_ranged': { label: 'Penembak Busur', short: 'Busur', role: 'Pemanah Presisi' },
  'char.explosive_ranged': { label: 'Pelempar Api', short: 'Api', role: 'Penyerang Bakar' },
  'char.special_ranged': { label: 'Peniup Sumpit', short: 'Sumpit', role: 'Penembak Khusus' },
  'char.fast_assault': { label: 'Penunggang Mammoth', short: 'Mammoth', role: 'Serbu Berat Cepat' },
  'char.mobile_skirmisher': { label: 'Penunggang Rusa', short: 'Rusa', role: 'Skirmisher Bergerak' },
  'siege.heavy_artillery': { label: 'Katapel Kayu', short: 'Katapel', role: 'Artileri Berat' },
  'siege.direct_artillery': { label: 'Balista Kayu', short: 'Balista', role: 'Artileri Tembak Lurus' },
  'support.field_medic': { label: 'Dukun Perang', short: 'Dukun', role: 'Penyembuh Lapangan' },
};

const structureLabels: Record<string, string> = {
  'structure.quarters': 'Gubuk Bulat', 'structure.defense_tower': 'Menara Kayu',
  'structure.main_gate': 'Gerbang Kayu', 'structure.barracks': 'Rumah Panjang',
  'structure.supply_depot': 'Lumbung Panggung', 'structure.workshop': 'Bengkel Batu',
  'structure.trade_post': 'Pos Tukar', 'structure.command_hq': 'Istana Kayu',
  'structure.forward_post': 'Kemah Perang', 'structure.bridge': 'Jembatan Kayu',
  'structure.resource_field': 'Ladang Prasejarah', 'wall.perimeter_h': 'Pagar Palisade',
  'wall.perimeter_v': 'Pagar Palisade', 'wall.corner_bastion': 'Benteng Sudut',
  'wall.barricade': 'Barikade Kayu',
};
const structureTextConfig = Object.fromEntries(
  VOXEL_ASSET_REGISTRY.filter((d) => d.gameSlot.kind === 'structure').map((d) => [
    (d.gameSlot as { id: string }).id,
    structureLabels[d.id] ?? d.label.id,
  ]),
);

const entries: any[] = [];
const failures: string[] = [];

for (const def of VOXEL_ASSET_REGISTRY) {
  const kind = themeKindToGeneratorKind(def.kind);
  let character: VoxelCharacter | null;
  const custom = structures[def.id];
  if (custom) {
    character = { name: `prehistoric.${def.id}`, rig: 'fk', palette: PALETTE, parts: custom.parts as any, animations: idle } as VoxelCharacter;
  } else {
    const built = buildAssetById(def.id);
    character = built ? recolor(built, def.kind) : null;
  }
  if (!character) { failures.push(`${def.id}: no builder`); continue; }
  character.name = `prehistoric.${def.id}`;
  const { character: repaired, fixes } = repairCharacter(character, kind);
  if (!repaired) { failures.push(`${def.id}: unrepairable (${fixes.join(',')})`); continue; }
  const val = validateCharacter(repaired, kind);
  if (val.errors.length) { failures.push(`${def.id}: ${val.errors.join('; ')}`); }
  if (val.height > def.maxHeight) { failures.push(`${def.id}: height ${val.height}/${def.maxHeight}`); }
  entries.push({
    id: `${THEME_ID}_${def.id.replace(/\./g, '_')}`,
    name: `${def.label.en} (${THEME_NAME})`,
    at: now,
    character: repaired,
    assetKind: kind,
    themeId: THEME_ID,
    registryId: def.id,
    gameSlot: def.gameSlot,
  });
}

const projectiles: Record<string, unknown> = {};
const projFor = (type: UnitTypeId) => {
  const p = UNIT_DEFINITIONS[type].projectile;
  if (p) projectiles[type] = { ...p };
};
(['archer', 'crossbowman', 'fire_archer', 'laser_rifle', 'horse_archer', 'heavy_artillery', 'direct_artillery'] as UnitTypeId[]).forEach(projFor);

const theme = {
  id: THEME_ID,
  name: THEME_NAME,
  updatedAt: now,
  bakeSettings: {
    sunIntensity: 1.35, ambientIntensity: 1.05, aoRays: 10, maxSupersample: 1,
    sharpen: true, gamma: 1.7, sunAzimuth: 318, sunElevation: 28,
    ruinHeightRatio: 0.42, wallRuinHeightRatio: 0.2, ruinSpread: 0.1, ruinScorch: 0.5,
  },
  textConfig: {
    commanderName: 'Kepala Suku',
    commanderSubtitle: 'Pemimpin Perang Prasejarah',
    playerFactionTag: 'Suku Anda',
    enemyFactionTag: 'Suku Musuh',
    camBase: 'Kampung Kayu',
    camMid: 'Hutan Purba',
    camEnemy: 'Benteng Musuh',
    repairTitle: 'Perbaiki Bangunan',
    recruitTitle: 'Latih Pasukan',
    goldLabel: 'Manik',
    grainLabel: 'Daging',
    moneyLabel: 'Manik',
    goodsLabel: 'Kayu',
    buffs: {
      fire: { name: 'Semangat Api', effect: '+Serangan Bakar' },
      speed: { name: 'Jejak Cepat', effect: '+Kecepatan' },
      defense: { name: 'Kulit Tebal', effect: '+Pertahanan' },
    },
    units: Object.fromEntries(
      VOXEL_ASSET_REGISTRY.filter((d) => d.gameSlot.kind === 'unit' || d.gameSlot.kind === 'siege').map((d) => {
        const v = unitLabels[d.id];
        const id = (d.gameSlot as { id: string }).id;
        // No `count` override — squad sizes fall back to the game's recruit catalog
        // (Garda 32, Tombak 34, ..., Katapel 3). A hardcoded count here silently
        // inflated EVERY unit to 80, both in the main game and the Balance Lab.
        return [id, { label: v?.label ?? d.label.id, shortLabel: v?.short ?? d.label.en, role: v?.role ?? d.label.id }];
      }),
    ),
    structures: structureTextConfig,
    projectiles,
  },
  projectiles,
  terrainPalette: {
    soilDry: '#A98B5E', soilRich: '#8C6B43', grassPrimary: '#6E7A48', grassSecondary: '#8A9558',
    roadDirt: '#9C7B52', stonePaver: '#8C7A5E', cliffStone: '#6E5A40',
    waterShallow: '#5F8C86', waterDeep: '#2F5A5A', hazeDay: '#D8C08A',
  },
  uiTheme: {"background": "#17120c", "panel": "#3a2a1b", "panelDeep": "#241a11", "inset": "#150f0a", "border": "#8a6a3f", "accent": "#c08a36", "accentText": "#140f0a", "text": "#f0e2c8", "textDim": "#b7a486"},
  factions: [
    { id: 'river_tribe', name: 'Suku Sungai', tag: 'Sungai', actorName: 'Batu Tua', actorTitle: 'Penjaga Sungai', color: '#8A6038', voxelSlot: 'char.melee' },
    { id: 'hill_tribe', name: 'Suku Bukit', tag: 'Bukit', actorName: 'Tulang Kuat', actorTitle: 'Pemimpin Bukit', color: '#6E7A48', voxelSlot: 'char.guard' },
    { id: 'fire_tribe', name: 'Klan Api', tag: 'Api', actorName: 'Ibu Bara', actorTitle: 'Penjaga Api', color: '#9A4A2C', voxelSlot: 'char.explosive_ranged' },
  ],
  music: {
    menu: {
      bpm: 92, totalSteps: 64, loop: true, echoWet: 0.3,
      channels: [
        { instrument: 'flute', pan: 0.1, gain: 0.22, notes: [[0, 74, 6, 90], [8, 72, 4, 85], [12, 69, 8, 88], [24, 67, 4, 82], [32, 69, 8, 90], [44, 67, 4, 80], [48, 64, 12, 88], [60, 62, 4, 76]] },
        { instrument: 'bass', pan: -0.2, gain: 0.16, notes: [[0, 45, 16, 60], [16, 43, 16, 58], [32, 41, 16, 60], [48, 40, 16, 58]] },
        { instrument: 'taiko', pan: 0, gain: 0.18, notes: [[0, 36, 2, 80], [16, 36, 2, 70], [32, 36, 2, 80], [48, 36, 2, 70]] },
      ],
    },
    battle: {
      bpm: 136, totalSteps: 128, loop: true, echoWet: 0.18,
      channels: [
        { instrument: 'taiko', pan: 0, gain: 0.3, notes: [[0, 36, 2, 110], [4, 36, 2, 90], [8, 38, 2, 105], [12, 36, 2, 90], [16, 36, 2, 110], [20, 38, 2, 95], [24, 36, 2, 105], [28, 40, 2, 100], [32, 36, 2, 110], [36, 36, 2, 90], [40, 38, 2, 105], [44, 36, 2, 90], [48, 36, 2, 110], [52, 38, 2, 95], [56, 40, 2, 105], [60, 36, 2, 100]] },
        { instrument: 'bass', pan: -0.15, gain: 0.2, notes: [[0, 33, 8, 80], [8, 33, 8, 76], [16, 31, 8, 80], [24, 31, 8, 76], [32, 33, 8, 82], [40, 36, 8, 78], [48, 31, 8, 80], [56, 28, 8, 76]] },
        { instrument: 'flute', pan: 0.25, gain: 0.18, notes: [[0, 69, 4, 95], [4, 72, 4, 90], [8, 74, 8, 98], [16, 72, 4, 90], [20, 69, 4, 88], [24, 67, 8, 92], [32, 69, 4, 96], [36, 74, 4, 92], [40, 76, 8, 100], [48, 74, 4, 92], [52, 72, 4, 88], [56, 69, 8, 94]] },
      ],
    },
    victory: {
      bpm: 108, totalSteps: 32, loop: false, echoWet: 0.22,
      channels: [
        { instrument: 'brass', pan: 0, gain: 0.26, notes: [[0, 60, 4, 100], [4, 64, 4, 102], [8, 67, 8, 108], [16, 64, 4, 100], [20, 67, 4, 104], [24, 72, 8, 110]] },
        { instrument: 'taiko', pan: 0, gain: 0.24, notes: [[0, 36, 2, 105], [8, 38, 2, 95], [16, 36, 2, 105], [24, 40, 2, 100]] },
      ],
    },
    defeat: {
      bpm: 78, totalSteps: 32, loop: false, echoWet: 0.35,
      channels: [
        { instrument: 'flute', pan: 0, gain: 0.22, notes: [[0, 62, 8, 85], [8, 60, 8, 80], [16, 57, 8, 78], [24, 55, 8, 72]] },
        { instrument: 'bass', pan: -0.2, gain: 0.16, notes: [[0, 38, 16, 60], [16, 33, 16, 55]] },
      ],
    },
  },
  sfx: {
    ranged: { label: 'Lembar Tombak', layers: [{ kind: 'noise', filter: 'bandpass', fStart: 2400, fEnd: 700, q: 2.2, dur: 0.16, gain: 0.09 }] },
    melee: { label: 'Hantaman Batu', layers: [{ kind: 'tone', wave: 'triangle', fStart: 180, fEnd: 70, dur: 0.12, gain: 0.14 }, { kind: 'noise', filter: 'lowpass', fStart: 900, dur: 0.06, gain: 0.08 }] },
    heavyArtillery: { label: 'Batu Katapel', layers: [{ kind: 'tone', wave: 'sine', fStart: 80, fEnd: 28, dur: 0.45, gain: 0.3 }, { kind: 'noise', filter: 'lowpass', fStart: 520, dur: 0.25, gain: 0.16 }] },
    directArtillery: { label: 'Balista Berat', layers: [{ kind: 'tone', wave: 'sawtooth', fStart: 260, fEnd: 80, dur: 0.18, gain: 0.14 }, { kind: 'noise', filter: 'bandpass', fStart: 1400, fEnd: 500, dur: 0.1, gain: 0.08 }] },
    horn: { label: 'Tanduk Tulang', layers: [{ kind: 'tone', wave: 'sawtooth', fStart: 180, fEnd: 300, dur: 0.55, gain: 0.16 }] },
    drum: { label: 'Gendang Kulit', layers: [{ kind: 'tone', wave: 'sine', fStart: 110, fEnd: 38, dur: 0.3, gain: 0.28 }, { kind: 'noise', filter: 'lowpass', fStart: 600, dur: 0.08, gain: 0.12 }] },
    collapse: { label: 'Runtuh Kayu', layers: [{ kind: 'noise', filter: 'lowpass', fStart: 380, fEnd: 120, dur: 0.9, gain: 0.2 }] },
    click: { label: 'Ketuk Kayu', layers: [{ kind: 'tone', wave: 'square', fStart: 700, fEnd: 420, dur: 0.04, gain: 0.05 }] },
  },
  entries,
};

await writeFile('data/voxel-themes/default.json', JSON.stringify(theme, null, 2) + '\n');
await writeFile('data/voxel-themes/_meta.json', JSON.stringify({ activeThemeId: THEME_ID }, null, 2) + '\n');
console.log(`entries=${entries.length}/45 failures=${failures.length}`);
for (const f of failures) console.warn('FAIL', f);
