import type { VoxelAssetKind, VoxelGameSlot, VoxelThemeKind } from '../types/voxel';
import type { BilingualText } from '../types/game';

/**
 * STATIC THEME REGISTRY — plug-and-play voxel asset IDs for the main game.
 *
 * Naming: `<group>.<kind-ish>.<name>` kebab-ish snake, e.g. `char.spearman`,
 * `prop.tree.pine`, `wall.stone.corner`. IDs NEVER change; a "theme" is just a
 * set of library specimens saved under these IDs (see VoxelGeneratorView library).
 * The game atlas loader (spriteAtlas.loadNanoBananaSheets) reads library entries
 * with `registryId` + baked sheet and registers them at `gameSlot`.
 *
 * Kinds & animation contract (1 voxel = 10cm for ALL kinds — heights are physical):
 * - character: idle/walk/attack/death required, maxHeight 20 (cavalry 24), 8-dir bake (game uses even dirs)
 * - tree:      idle (4-frame wind sway) required, maxHeight 96 (~5-9.6m multi-tree groves), game slot = animated tree grove variant
 * - grass:     idle (sway) required, maxHeight 8, scatter slot
 * - rock:      idle optional/static, maxHeight 16, scatter slot
 * - structure: idle optional (smoke/banner details), maxHeight 160, game slot = structure sprite (4 game angles from even dir8)
 * - wall:      idle optional/static, maxHeight 72, game slot = structure wall_h/wall_v/wall_corner/palisade
 */
export interface VoxelAssetDef {
  id: string;
  kind: VoxelThemeKind;
  label: BilingualText;
  gameSlot: VoxelGameSlot;
  requiredAnims: string[];
  maxHeight: number;
  /** Bake direction ring defaults: all 8 for character/tree; even dirs (game angles) for structures/walls. */
  defaultDir8: number[];
  note?: string;
}

const ALL8 = [0, 1, 2, 3, 4, 5, 6, 7];
const EVEN4 = [0, 2, 4, 6]; // SE, SW, NW, NE == game FacingAngle centers
const CHAR_ANIMS = ['idle', 'walk', 'attack', 'death'];

export const VOXEL_ASSET_REGISTRY: VoxelAssetDef[] = [
  // ---- Characters -> unit sprites (attacker+defender share the bake) ----
  { id: 'char.spearman', kind: 'character', label: { en: 'Spearman', id: 'Prajurit Tombak' }, gameSlot: { kind: 'unit', id: 'spearman' }, requiredAnims: CHAR_ANIMS, maxHeight: 20, defaultDir8: ALL8 },
  { id: 'char.shieldman', kind: 'character', label: { en: 'Shieldman', id: 'Prajurit Perisai' }, gameSlot: { kind: 'unit', id: 'shieldman' }, requiredAnims: CHAR_ANIMS, maxHeight: 20, defaultDir8: ALL8 },
  { id: 'char.halberdier', kind: 'character', label: { en: 'Halberdier', id: 'Prajurit Halberd' }, gameSlot: { kind: 'unit', id: 'halberdier' }, requiredAnims: CHAR_ANIMS, maxHeight: 20, defaultDir8: ALL8 },
  { id: 'char.archer', kind: 'character', label: { en: 'Archer', id: 'Pemanah' }, gameSlot: { kind: 'unit', id: 'archer' }, requiredAnims: CHAR_ANIMS, maxHeight: 20, defaultDir8: ALL8 },
  { id: 'char.crossbowman', kind: 'character', label: { en: 'Crossbowman', id: 'Prajurit Busur Silang' }, gameSlot: { kind: 'unit', id: 'crossbowman' }, requiredAnims: CHAR_ANIMS, maxHeight: 20, defaultDir8: ALL8 },
  { id: 'char.fire_archer', kind: 'character', label: { en: 'Fire Archer', id: 'Pemanah Api' }, gameSlot: { kind: 'unit', id: 'fire_archer' }, requiredAnims: CHAR_ANIMS, maxHeight: 20, defaultDir8: ALL8 },
  { id: 'char.laser_rifle', kind: 'character', label: { en: 'Laser Rifleman', id: 'Pasukan Laser' }, gameSlot: { kind: 'unit', id: 'laser_rifle' }, requiredAnims: CHAR_ANIMS, maxHeight: 20, defaultDir8: ALL8 },
  { id: 'char.heavy_cavalry', kind: 'character', label: { en: 'Heavy Cavalry', id: 'Kavaleri Berat' }, gameSlot: { kind: 'unit', id: 'heavy_cavalry' }, requiredAnims: CHAR_ANIMS, maxHeight: 24, defaultDir8: ALL8, note: 'Horse rig sample built-in: body/neck/head/4 legs/tail + rider, lance + shield.' },
  { id: 'char.horse_archer', kind: 'character', label: { en: 'Horse Archer', id: 'Pemanah Berkuda' }, gameSlot: { kind: 'unit', id: 'horse_archer' }, requiredAnims: CHAR_ANIMS, maxHeight: 24, defaultDir8: ALL8, note: 'Horse rig sample built-in: body/neck/head/4 legs/tail + rider with bow.' },

  // ---- Siege Engines -> siege sprites (4 angles x idle/attack) ----
  { id: 'siege.trebuchet', kind: 'siege', label: { en: 'Trebuchet', id: 'Katapel Trebuchet' }, gameSlot: { kind: 'siege', id: 'trebuchet' }, requiredAnims: ['idle', 'attack'], maxHeight: 96, defaultDir8: EVEN4 },
  { id: 'siege.siege_tower', kind: 'siege', label: { en: 'Siege Tower', id: 'Menara Pengepung' }, gameSlot: { kind: 'siege', id: 'siege_tower' }, requiredAnims: ['idle', 'attack'], maxHeight: 112, defaultDir8: EVEN4 },
  { id: 'siege.battering_ram', kind: 'siege', label: { en: 'Battering Ram', id: 'Pendobrak Gerbang' }, gameSlot: { kind: 'siege', id: 'battering_ram' }, requiredAnims: ['idle', 'attack'], maxHeight: 60, defaultDir8: EVEN4 },
  { id: 'siege.ladder_crew', kind: 'siege', label: { en: 'Ladder Crew', id: 'Regu Tangga' }, gameSlot: { kind: 'siege', id: 'ladder_crew' }, requiredAnims: ['idle', 'attack'], maxHeight: 48, defaultDir8: EVEN4 },

  // ---- Trees -> multi-tree forest grove sprites (4-frame wind sway + flip & sizeTier) ----
  { id: 'prop.tree.pine', kind: 'tree', label: { en: 'Pine Grove', id: 'Rumpun Pinus' }, gameSlot: { kind: 'tree', variant: 0 }, requiredAnims: ['idle'], maxHeight: 96, defaultDir8: [0, 2] },
  { id: 'prop.tree.sakura', kind: 'tree', label: { en: 'Sakura Grove', id: 'Rumpun Sakura' }, gameSlot: { kind: 'tree', variant: 1 }, requiredAnims: ['idle'], maxHeight: 96, defaultDir8: [0, 2] },
  { id: 'prop.tree.broadleaf', kind: 'tree', label: { en: 'Broadleaf Forest', id: 'Rumpun Rimba' }, gameSlot: { kind: 'tree', variant: 2 }, requiredAnims: ['idle'], maxHeight: 96, defaultDir8: [0, 2] },
  { id: 'prop.tree.dead', kind: 'tree', label: { en: 'Deadwood Grove', id: 'Rumpun Pohon Tua' }, gameSlot: { kind: 'tree', variant: 3 }, requiredAnims: ['idle'], maxHeight: 96, defaultDir8: [0, 2] },
  { id: 'prop.tree.willow', kind: 'tree', label: { en: 'Weeping Willow Grove', id: 'Rumpun Pohon Dedalu' }, gameSlot: { kind: 'tree', variant: 4 }, requiredAnims: ['idle'], maxHeight: 96, defaultDir8: [0, 2] },
  { id: 'prop.tree.bamboo', kind: 'tree', label: { en: 'Bamboo Grove', id: 'Rumpun Bambu Lebat' }, gameSlot: { kind: 'tree', variant: 5 }, requiredAnims: ['idle'], maxHeight: 96, defaultDir8: [0, 2] },

  // ---- Grass & rocks -> scatter slots (atlas keys scatter_<id>) ----
  { id: 'prop.grass.tuft', kind: 'grass', label: { en: 'Grass Tuft', id: 'Rumpun Rumput' }, gameSlot: { kind: 'scatter', id: 'grass_tuft' }, requiredAnims: ['idle'], maxHeight: 8, defaultDir8: [0] },
  { id: 'prop.grass.tall', kind: 'grass', label: { en: 'Tall Grass', id: 'Rumput Tinggi' }, gameSlot: { kind: 'scatter', id: 'grass_tall' }, requiredAnims: ['idle'], maxHeight: 10, defaultDir8: [0] },
  { id: 'prop.rock.small', kind: 'rock', label: { en: 'Small Rock', id: 'Batu Kecil' }, gameSlot: { kind: 'scatter', id: 'rock_small' }, requiredAnims: [], maxHeight: 8, defaultDir8: [0] },
  { id: 'prop.rock.cluster', kind: 'rock', label: { en: 'Rock Cluster', id: 'Gugusan Batu' }, gameSlot: { kind: 'scatter', id: 'rock_cluster' }, requiredAnims: [], maxHeight: 12, defaultDir8: [0] },
  { id: 'prop.rock.boulder', kind: 'rock', label: { en: 'Boulder', id: 'Batu Besar' }, gameSlot: { kind: 'scatter', id: 'rock_boulder' }, requiredAnims: [], maxHeight: 18, defaultDir8: [0] },
  { id: 'fauna.mars_crawler', kind: 'rock', label: { en: 'Mars Sand-Crawler', id: 'Kumbang Pasir Mars' }, gameSlot: { kind: 'scatter', id: 'fauna_crawler' }, requiredAnims: [], maxHeight: 12, defaultDir8: EVEN4 },
  { id: 'fauna.mars_drone', kind: 'rock', label: { en: 'Colony Recon Drone', id: 'Drone Pengintai' }, gameSlot: { kind: 'scatter', id: 'fauna_drone' }, requiredAnims: [], maxHeight: 16, defaultDir8: EVEN4 },
  { id: 'fauna.lizard', kind: 'rock', label: { en: 'Lizard', id: 'Kadal' }, gameSlot: { kind: 'scatter', id: 'fauna_lizard' }, requiredAnims: [], maxHeight: 8, defaultDir8: EVEN4 },
  { id: 'fauna.deer', kind: 'rock', label: { en: 'Deer', id: 'Kijang' }, gameSlot: { kind: 'scatter', id: 'fauna_deer' }, requiredAnims: [], maxHeight: 16, defaultDir8: EVEN4 },
  { id: 'fauna.junglefowl', kind: 'rock', label: { en: 'Jungle Fowl', id: 'Ayam Hutan' }, gameSlot: { kind: 'scatter', id: 'fauna_junglefowl' }, requiredAnims: [], maxHeight: 10, defaultDir8: EVEN4 },
  { id: 'fx.fire', kind: 'rock', label: { en: 'Voxel Fire', id: 'Api Voxel' }, gameSlot: { kind: 'scatter', id: 'fx_fire' }, requiredAnims: [], maxHeight: 12, defaultDir8: [0] },
  { id: 'fx.smoke', kind: 'rock', label: { en: 'Voxel Smoke', id: 'Asap Voxel' }, gameSlot: { kind: 'scatter', id: 'fx_smoke' }, requiredAnims: [], maxHeight: 10, defaultDir8: [0] },

  // ---- Structures -> structure sprites ----
  { id: 'structure.house.wood', kind: 'structure', label: { en: 'Wooden House', id: 'Rumah Kayu' }, gameSlot: { kind: 'structure', id: 'house' }, requiredAnims: ['idle'], maxHeight: 100, defaultDir8: EVEN4 },
  { id: 'structure.tower.watch', kind: 'structure', label: { en: 'Watchtower', id: 'Menara Pengawas' }, gameSlot: { kind: 'structure', id: 'watchtower' }, requiredAnims: ['idle'], maxHeight: 175, defaultDir8: EVEN4 },
  { id: 'structure.gate.stone', kind: 'structure', label: { en: 'Stone Gatehouse', id: 'Gerbang Batu' }, gameSlot: { kind: 'structure', id: 'gatehouse' }, requiredAnims: ['idle'], maxHeight: 185, defaultDir8: EVEN4 },
  { id: 'structure.barracks', kind: 'structure', label: { en: 'Barracks', id: 'Barak' }, gameSlot: { kind: 'structure', id: 'barracks' }, requiredAnims: ['idle'], maxHeight: 120, defaultDir8: EVEN4 },
  { id: 'structure.granary', kind: 'structure', label: { en: 'Granary', id: 'Lumbung' }, gameSlot: { kind: 'structure', id: 'granary' }, requiredAnims: ['idle'], maxHeight: 118, defaultDir8: EVEN4 },
  { id: 'structure.forge', kind: 'structure', label: { en: 'Forge', id: 'Bengkel Tempa' }, gameSlot: { kind: 'structure', id: 'forge' }, requiredAnims: ['idle'], maxHeight: 125, defaultDir8: EVEN4 },
  { id: 'structure.market', kind: 'structure', label: { en: 'Market', id: 'Pasar' }, gameSlot: { kind: 'structure', id: 'market' }, requiredAnims: ['idle'], maxHeight: 88, defaultDir8: EVEN4 },
  { id: 'structure.palace', kind: 'structure', label: { en: 'Palace', id: 'Istana' }, gameSlot: { kind: 'structure', id: 'palace' }, requiredAnims: ['idle'], maxHeight: 195, defaultDir8: EVEN4 },
  { id: 'structure.camp.tent', kind: 'structure', label: { en: 'War Camp', id: 'Kemah Perang' }, gameSlot: { kind: 'structure', id: 'camp' }, requiredAnims: ['idle'], maxHeight: 110, defaultDir8: EVEN4 },
  { id: 'structure.bridge.stone', kind: 'structure', label: { en: 'Stone Bridge', id: 'Jembatan Batu' }, gameSlot: { kind: 'structure', id: 'bridge' }, requiredAnims: ['idle'], maxHeight: 72, defaultDir8: [0, 1, 2, 3] },
  { id: 'structure.rice_paddy', kind: 'structure', label: { en: 'Rice Paddy', id: 'Persawahan Padi' }, gameSlot: { kind: 'structure', id: 'rice_paddy' }, requiredAnims: ['idle'], maxHeight: 24, defaultDir8: EVEN4 },

  // ---- Walls -> structure wall slots ----
  { id: 'wall.stone', kind: 'wall', label: { en: 'Stone Wall (SE-NW)', id: 'Tembok Batu (SE-BL)' }, gameSlot: { kind: 'structure', id: 'wall_h' }, requiredAnims: [], maxHeight: 88, defaultDir8: EVEN4 },
  { id: 'wall.stone.v', kind: 'wall', label: { en: 'Stone Wall (SW-NE)', id: 'Tembok Batu (BD-TL)' }, gameSlot: { kind: 'structure', id: 'wall_v' }, requiredAnims: [], maxHeight: 88, defaultDir8: EVEN4 },
  { id: 'wall.stone.corner', kind: 'wall', label: { en: 'Stone Wall Corner', id: 'Sudut Tembok Batu' }, gameSlot: { kind: 'structure', id: 'wall_corner' }, requiredAnims: [], maxHeight: 88, defaultDir8: EVEN4 },
  { id: 'wall.palisade', kind: 'wall', label: { en: 'Timber Palisade', id: 'Pagar Kayu' }, gameSlot: { kind: 'structure', id: 'palisade' }, requiredAnims: [], maxHeight: 64, defaultDir8: EVEN4 },
];

export const VOXEL_REGISTRY_BY_ID: Record<string, VoxelAssetDef> = Object.fromEntries(
  VOXEL_ASSET_REGISTRY.map((d) => [d.id, d]),
);

export function themeKindToGeneratorKind(kind: VoxelThemeKind): VoxelAssetKind {
  return kind === 'character' ? 'character' : 'prop';
}

export function slotToValue(slot: VoxelGameSlot): string {
  switch (slot.kind) {
    case 'tree': return `tree:${slot.variant}`;
    case 'structure': return `structure:${slot.id}`;
    case 'unit': return `unit:${slot.id}`;
    case 'siege': return `siege:${slot.id}`;
    case 'scatter': return `scatter:${slot.id}`;
  }
}

export function slotLabel(slot?: VoxelGameSlot): string {
  if (!slot) return '';
  switch (slot.kind) {
    case 'tree': return `pohon v${slot.variant}`;
    case 'structure': return slot.id;
    case 'unit': return `unit ${slot.id}`;
    case 'siege': return `siege ${slot.id}`;
    case 'scatter': return `scatter ${slot.id}`;
  }
}
