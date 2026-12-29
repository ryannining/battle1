import type { VoxelAssetKind, VoxelGameSlot, VoxelThemeKind } from '../types/voxel';
import type { BilingualText } from '../types/game';

/**
 * STATIC THEME REGISTRY — generic multi-scenario voxel asset IDs for all eras.
 *
 * Naming: `<group>.<role>` era-neutral snake_case, e.g. `char.melee`,
 * `prop.flora.tall`, `structure.resource_field`, `wall.perimeter_h`.
 * Legacy scenario IDs (`char.spearman`, `fauna.mars_crawler`, `structure.rice_paddy`, etc.)
 * are transparently mapped via `VOXEL_REGISTRY_ALIASES` for backward compatibility.
 *
 * Kinds & animation contract (1 voxel = 10cm for ALL kinds — heights are physical):
 * - character/siege/fauna: 8-dir bake ring, 4 frames/clip (game renders 8 facing).
 * - tree:      rest (4-frame wind sway) required, maxHeight 96 (~5-9.6m multi-tree groves), game slot = animated tree grove variant
 * - grass:     rest (sway) required, maxHeight 8, scatter slot
 * - rock:      rest optional/static, maxHeight 16, scatter slot
 * - structure: rest optional (smoke/banner details), maxHeight 160, game slot = structure sprite (4 game angles from even dir8)
 * - wall:      rest optional/static, maxHeight 72, game slot = structure wall_h/wall_v/wall_corner/palisade
 */
export interface VoxelAssetDef {
  id: string;
  kind: VoxelThemeKind;
  label: BilingualText;
  gameSlot: VoxelGameSlot;
  requiredAnims: string[];
  maxHeight: number;
  /** Bake direction ring: all 8 for moving units/fauna; structures/walls stay 4; flora/scatter stay billboard. */
  defaultDir8: number[];
  note?: string;
}

const ALL8 = [0, 1, 2, 3, 4, 5, 6, 7];
const EVEN4 = [0, 2, 4, 6]; // SE, SW, NW, NE == game FacingAngle centers
const CHAR_ANIMS = ['rest', 'move', 'attack', 'death'];

export const VOXEL_ASSET_REGISTRY: VoxelAssetDef[] = [
  // ---- Characters -> generic tactical unit roles (attacker+defender share the bake) ----
  { id: 'char.melee', kind: 'character', label: { en: 'Melee Attacker', id: 'Penyerang Dekat' }, gameSlot: { kind: 'unit', id: 'spearman' }, requiredAnims: CHAR_ANIMS, maxHeight: 20, defaultDir8: ALL8, note: 'Frontline melee attacker (prehistoric spear/club, ancient pike, modern bayonet/commando, or future shock blade).' },
  { id: 'char.guard', kind: 'character', label: { en: 'Frontline Guard', id: 'Garda Depan' }, gameSlot: { kind: 'unit', id: 'shieldman' }, requiredAnims: CHAR_ANIMS, maxHeight: 20, defaultDir8: ALL8, note: 'Heavily armored defensive tank unit (hide/wooden shield, tower shield, ballistic riot armor, or exo-shield).' },
  { id: 'char.heavy_melee', kind: 'character', label: { en: 'Heavy Melee', id: 'Serbu Jarak Dekat' }, gameSlot: { kind: 'unit', id: 'halberdier' }, requiredAnims: CHAR_ANIMS, maxHeight: 20, defaultDir8: ALL8, note: 'Heavy anti-armor melee elite (great axe/club, halberd, breacher/shotgun, or power glaive).' },
  { id: 'char.ranged', kind: 'character', label: { en: 'Ranged Attacker', id: 'Penyerang Jarak Jauh' }, gameSlot: { kind: 'unit', id: 'archer' }, requiredAnims: CHAR_ANIMS, maxHeight: 20, defaultDir8: ALL8, note: 'Standard ranged attacker (sling/bow, archer, rifleman, or pulse rifleman matching theme era).' },
  { id: 'char.precision_ranged', kind: 'character', label: { en: 'Precision Ranged', id: 'Penembak Jitu' }, gameSlot: { kind: 'unit', id: 'crossbowman' }, requiredAnims: CHAR_ANIMS, maxHeight: 20, defaultDir8: ALL8, note: 'Armor-piercing ranged shooter (blowgun/heavy bow, crossbow, sharpshooter/sniper rifle, or rail carbine).' },
  { id: 'char.explosive_ranged', kind: 'character', label: { en: 'Siege Ranged (Explosive/Fire)', id: 'Penyerang Ledak/Api' }, gameSlot: { kind: 'unit', id: 'fire_archer' }, requiredAnims: CHAR_ANIMS, maxHeight: 20, defaultDir8: ALL8, note: 'Anti-structure explosive/incendiary ranged attacker (firebrand thrower, fire arrow, RPG/grenadier, or plasma pyro with glowing tip).' },
  { id: 'char.special_ranged', kind: 'character', label: { en: 'Special Unit (Boss/General/King)', id: 'Unit Spesial (Bos/Jendral/Raja)' }, gameSlot: { kind: 'unit', id: 'special_unit' }, requiredAnims: CHAR_ANIMS, maxHeight: 28, defaultDir8: ALL8, note: 'Flexible theme centerpiece/hero slot: can be a Boss, General, King, Giant, champion, or high-velocity ranged specialist (atlatl/javelin, marksman, or laser rifle) matching the theme era.' },
  { id: 'char.fast_assault', kind: 'character', label: { en: 'Fast Heavy Assault', id: 'Unit Serbu Cepat' }, gameSlot: { kind: 'unit', id: 'heavy_cavalry' }, requiredAnims: CHAR_ANIMS, maxHeight: 24, defaultDir8: ALL8, note: 'Fast shock unit matching era: prehistoric beast/mammoth rider, warhorse cavalry, armored car/light tank, or hover/mech mount (maxHeight 24).' },
  { id: 'char.mobile_skirmisher', kind: 'character', label: { en: 'Mobile Skirmisher', id: 'Skirmisher Cepat' }, gameSlot: { kind: 'unit', id: 'horse_archer' }, requiredAnims: CHAR_ANIMS, maxHeight: 24, defaultDir8: ALL8, note: 'Fast mobile ranged skirmisher matching era: beast scout, mounted skirmisher, armed buggy/bike, or hover skirmisher (maxHeight 24).' },

  // ---- Heavy Support & Artillery Engines (generic tactical roles) ----
  { id: 'siege.heavy_artillery', kind: 'siege', label: { en: 'Heavy Artillery', id: 'Artileri Berat' }, gameSlot: { kind: 'siege', id: 'heavy_artillery' }, requiredAnims: ['rest', 'move', 'attack'], maxHeight: 96, defaultDir8: ALL8, note: 'Long-range indirect bombardment artillery matching theme (e.g. counterweight catapult/manjanik, field howitzer/mortar, or plasma artillery). Barrels/arms oriented toward +Z. Include move clip (rolling/bumping chassis) for moving.' },
  { id: 'siege.direct_artillery', kind: 'siege', label: { en: 'Direct Artillery', id: 'Artileri Tembak Lurus' }, gameSlot: { kind: 'siege', id: 'direct_artillery' }, requiredAnims: ['rest', 'move', 'attack'], maxHeight: 40, defaultDir8: ALL8, note: 'Medium-long range direct-fire anti-armor & anti-wall heavy weapon matching theme (e.g. heavy ballista, anti-tank field cannon, or railgun). Barrel/bolt aimed +Z. Include move clip (rolling/bumping carriage) for moving.' },
  { id: 'support.field_medic', kind: 'siege', label: { en: 'Field Medic', id: 'Unit Medis' }, gameSlot: { kind: 'siege', id: 'field_medic' }, requiredAnims: ['rest', 'move', 'attack', 'death'], maxHeight: 24, defaultDir8: ALL8, note: 'IMPORTANT: Backline humanoid support healer (~20 voxels tall, 16/squad, NOT a vehicle or building!). Carries medical satchel/cross/glowing heal device (include rest, move, attack=heal, death).' },

  // ---- Flora -> multi-stem vegetation grove sprites (4-frame wind sway + flip & sizeTier) ----
  { id: 'prop.flora.tall', kind: 'tree', label: { en: 'Flora Grove 1 (Tall)', id: 'Rumpun Flora 1 (Tinggi)' }, gameSlot: { kind: 'tree', variant: 0 }, requiredAnims: ['rest'], maxHeight: 96, defaultDir8: [0, 2], note: 'Multi-tree grove: 3-5 varied tall trees (~48x48, heights 32-64), gnarled trunks + jagged tiered foliage shelves (NEVER smooth lollipop balls, NO solid green disc).' },
  { id: 'prop.flora.bloom', kind: 'tree', label: { en: 'Flora Grove 2 (Blossom / Oasis)', id: 'Rumpun Flora 2 (Bunga/Oasis)' }, gameSlot: { kind: 'tree', variant: 1 }, requiredAnims: ['rest'], maxHeight: 96, defaultDir8: [0, 2], note: 'Multi-tree grove fitting theme biome (blossom trees, date palms, or crystalline flora; 3-5 trees ~48x48, heights 32-64, overlapping irregular pads/fronds, NEVER smooth balls).' },
  { id: 'prop.flora.canopy', kind: 'tree', label: { en: 'Flora Grove 3 (Broad Canopy)', id: 'Rumpun Flora 3 (Rimba)' }, gameSlot: { kind: 'tree', variant: 2 }, requiredAnims: ['rest'], maxHeight: 96, defaultDir8: [0, 2], note: 'Multi-tree grove: 3-5 wide-branching trees (~48x48, heights 32-64) + flattened irregular layered foliage pads & jagged edges (NEVER smooth balls, NO solid green disc).' },
  { id: 'prop.flora.dry', kind: 'tree', label: { en: 'Flora Grove 4 (Dry / Deadwood)', id: 'Rumpun Flora 4 (Kering)' }, gameSlot: { kind: 'tree', variant: 3 }, requiredAnims: ['rest'], maxHeight: 96, defaultDir8: [0, 2], note: 'Multi-tree grove: 3-5 twisted dry/deadwood trees (~48x48, heights 28-56), gnarled multi-fork twigs ("line", NO solid green disc).' },
  { id: 'prop.flora.spreading', kind: 'tree', label: { en: 'Flora Grove 5 (Spreading / Scrub)', id: 'Rumpun Flora 5 (Rindang)' }, gameSlot: { kind: 'tree', variant: 4 }, requiredAnims: ['rest'], maxHeight: 96, defaultDir8: [0, 2], note: 'Multi-tree grove: 3-4 drooping/spreading trees or scrub clusters (~48x48, heights 34-60), irregular crown + hanging vines/branches ("line", NO solid green disc).' },
  { id: 'prop.flora.stalks', kind: 'tree', label: { en: 'Flora Grove 6 (Reeds / Stalks)', id: 'Rumpun Flora 6 (Rumpun Tinggi)' }, gameSlot: { kind: 'tree', variant: 5 }, requiredAnims: ['rest'], maxHeight: 96, defaultDir8: [0, 2], note: 'Multi-stalk grove: 5-8 curved segmented bamboo/reed stalks or tall desert cacti (~44x44, heights 36-64) with splayed plumes (NEVER balls, NO solid green disc).' },

  // ---- Ground cover, rocks & ambient fauna ----
  { id: 'prop.grass.tuft', kind: 'grass', label: { en: 'Ground Cover Small', id: 'Semak Kecil' }, gameSlot: { kind: 'scatter', id: 'grass_tuft' }, requiredAnims: ['rest'], maxHeight: 8, defaultDir8: [0] },
  { id: 'prop.grass.tall', kind: 'grass', label: { en: 'Ground Cover Tall', id: 'Semak Tinggi' }, gameSlot: { kind: 'scatter', id: 'grass_tall' }, requiredAnims: ['rest'], maxHeight: 10, defaultDir8: [0] },
  { id: 'prop.rock.small', kind: 'rock', label: { en: 'Small Rock', id: 'Batu Kecil' }, gameSlot: { kind: 'scatter', id: 'rock_small' }, requiredAnims: [], maxHeight: 8, defaultDir8: [0] },
  { id: 'prop.rock.cluster', kind: 'rock', label: { en: 'Rock Cluster', id: 'Gugusan Batu' }, gameSlot: { kind: 'scatter', id: 'rock_cluster' }, requiredAnims: [], maxHeight: 12, defaultDir8: [0] },
  { id: 'prop.rock.boulder', kind: 'rock', label: { en: 'Boulder', id: 'Batu Besar' }, gameSlot: { kind: 'scatter', id: 'rock_boulder' }, requiredAnims: [], maxHeight: 18, defaultDir8: [0] },
  { id: 'fauna.ambient_ground', kind: 'rock', label: { en: 'Ambient Ground Creature', id: 'Makhluk Darat' }, gameSlot: { kind: 'scatter', id: 'fauna_crawler' }, requiredAnims: ['rest', 'move'], maxHeight: 12, defaultDir8: ALL8, note: 'Small ground fauna/scout unit matching era (trilobite/scorpion, war hound, desert beetle, or cyber crawler). WAJIB klip move (langkah/hop badan) — game memutar move saat fauna bergerak & diam.' },
  { id: 'fauna.aerial_scout', kind: 'rock', label: { en: 'Aerial Scout / Creature', id: 'Pengintai Udara' }, gameSlot: { kind: 'scatter', id: 'fauna_drone' }, requiredAnims: ['rest', 'move'], maxHeight: 16, defaultDir8: ALL8, note: 'Flying fauna/scout matching era (pterosaur/falcon, hawk, recon UAV, or hover drone). WAJIB klip move (kepak/hover bob) — game memutar move saat fauna bergerak & diam.' },
  { id: 'fauna.critter_small', kind: 'rock', label: { en: 'Small Ground Fauna', id: 'Fauna Kecil' }, gameSlot: { kind: 'scatter', id: 'fauna_lizard' }, requiredAnims: ['rest', 'move'], maxHeight: 8, defaultDir8: ALL8, note: 'Small reptile/ground critter matching era. WAJIB klip move (langkah kaki bergantian / gerak melata) — game memutar move saat fauna bergerak & diam.' },
  { id: 'fauna.herbivore_med', kind: 'rock', label: { en: 'Medium Wild Fauna', id: 'Fauna Sedang' }, gameSlot: { kind: 'scatter', id: 'fauna_deer' }, requiredAnims: ['rest', 'move'], maxHeight: 16, defaultDir8: ALL8, note: 'Medium wild land fauna matching era (ancient deer, antelope, camel, or walker). WAJIB klip move (kaki legFL/FR/BL/BR bergantian) — game memutar move saat fauna bergerak & diam.' },
  { id: 'fauna.bird_small', kind: 'rock', label: { en: 'Small Wild Bird', id: 'Burung Liar' }, gameSlot: { kind: 'scatter', id: 'fauna_junglefowl' }, requiredAnims: ['rest', 'move'], maxHeight: 10, defaultDir8: ALL8, note: 'Small wild bird / fowl matching era. WAJIB klip move (hop + kepak wingL/wingR) — game memutar move saat fauna bergerak & diam.' },
  { id: 'prop.rock.slab', kind: 'rock', label: { en: 'Flat Rock Slab', id: 'Batu Pipih' }, gameSlot: { kind: 'scatter', id: 'rock_slab' }, requiredAnims: [], maxHeight: 8, defaultDir8: [0] },
  { id: 'prop.rock.spire', kind: 'rock', label: { en: 'Rock Spire', id: 'Batu Tegak' }, gameSlot: { kind: 'scatter', id: 'rock_spire' }, requiredAnims: [], maxHeight: 16, defaultDir8: [0] },

  // ---- Generic Multi-Era Structures ----
  { id: 'structure.quarters', kind: 'structure', label: { en: 'Residential Quarters', id: 'Permukiman' }, gameSlot: { kind: 'structure', id: 'house' }, requiredAnims: ['rest'], maxHeight: 100, defaultDir8: EVEN4, note: 'Footprint ~92x76x84 (offset[-46,0,-42]), non-boxy L-shaped/courtyard dwelling matching theme.' },
  { id: 'structure.defense_tower', kind: 'structure', label: { en: 'Defense Tower', id: 'Menara Pertahanan' }, gameSlot: { kind: 'structure', id: 'watchtower' }, requiredAnims: ['rest'], maxHeight: 175, defaultDir8: EVEN4, note: 'Corner bastion defense tower ~100x160x100 (offset[-50,0,-50]), reinforced base + elevated lookout deck matching theme.' },
  { id: 'structure.main_gate', kind: 'structure', label: { en: 'Main Gatehouse', id: 'Gerbang Utama' }, gameSlot: { kind: 'structure', id: 'gatehouse' }, requiredAnims: ['rest'], maxHeight: 185, defaultDir8: EVEN4, note: 'EXACT X-span [276,168,70] offset[-138,0,-35]: two 68-wide x 74-tall side wall wings locking flush with 164-long walls, flanking twin bastions, tall passageway (y<=52), doors & upper command structure matching theme. IMPORTANT: leave the floor (y=0) inside the passageway COMPLETELY EMPTY/OPEN (NO paving slab, stone floor, or asphalt voxels under the archway) so the game terrain shows naturally through the gate.' },
  { id: 'structure.barracks', kind: 'structure', label: { en: 'Barracks', id: 'Barak Pasukan' }, gameSlot: { kind: 'structure', id: 'barracks' }, requiredAnims: ['rest'], maxHeight: 120, defaultDir8: EVEN4, note: 'Footprint ~126x96x88 (offset[-63,0,-44]), military garrison hall + training yard matching theme.' },
  { id: 'structure.supply_depot', kind: 'structure', label: { en: 'Goods Depot', id: 'Gudang Logistik (Goods)' }, gameSlot: { kind: 'structure', id: 'granary' }, requiredAnims: ['rest'], maxHeight: 118, defaultDir8: EVEN4, note: 'Footprint ~96x102x96 (offset[-48,0,-48]), goods warehouse / resource bunker matching theme.' },
  { id: 'structure.workshop', kind: 'structure', label: { en: 'Armory Workshop', id: 'Bengkel Senjata' }, gameSlot: { kind: 'structure', id: 'forge' }, requiredAnims: ['rest'], maxHeight: 125, defaultDir8: EVEN4, note: 'Footprint ~108x112x90 (offset[-54,0,-45]), heavy weapons forge/factory/armory + exhaust/hearth.' },
  { id: 'structure.trade_post', kind: 'structure', label: { en: 'Trade Post', id: 'Pos Perdagangan' }, gameSlot: { kind: 'structure', id: 'market' }, requiredAnims: ['rest'], maxHeight: 88, defaultDir8: EVEN4, note: 'Footprint ~104x74x82 (offset[-52,0,-41]), multi-stall trading post/supply hub with crates & awnings.' },
  { id: 'structure.command_hq', kind: 'structure', label: { en: 'Command Citadel', id: 'Markas Utama' }, gameSlot: { kind: 'structure', id: 'palace' }, requiredAnims: ['rest'], maxHeight: 195, defaultDir8: EVEN4, note: 'Grand multi-tiered HQ / citadel ~184x178x144 (offset[-92,0,-72]) matching theme.' },
  { id: 'structure.forward_post', kind: 'structure', label: { en: 'Forward Outpost', id: 'Pos Terdepan' }, gameSlot: { kind: 'structure', id: 'camp' }, requiredAnims: ['rest'], maxHeight: 110, defaultDir8: EVEN4, note: 'Footprint ~112x94x94 (offset[-56,0,-47]), command tent/field bunker + banners & supply crates.' },
  { id: 'structure.bridge', kind: 'structure', label: { en: 'Bridge', id: 'Jembatan' }, gameSlot: { kind: 'structure', id: 'bridge' }, requiredAnims: ['rest'], maxHeight: 72, defaultDir8: [0, 1, 2, 3], note: 'EXACT X-span [200,30,96] offset[-100,0,-48], arched or causeway bridge deck + side railings & lights.' },
  { id: 'structure.resource_field', kind: 'structure', label: { en: 'Goods Production Site', id: 'Penghasil Goods' }, gameSlot: { kind: 'structure', id: 'rice_paddy' }, requiredAnims: ['rest'], maxHeight: 24, defaultDir8: EVEN4, note: 'WIDE FLAT ground-flush goods production site ~172x12x172 (offset[-86,0,-86]): low y=0..2 borders (NEVER tall stepped blocks!), irregular shapes (farmland, mine, refinery, or solar array matching theme).' },

  // ---- Generic Walls & Barricades ----
  { id: 'wall.perimeter_h', kind: 'wall', label: { en: 'Perimeter Wall (SE-NW)', id: 'Dinding Benteng (SE-BL)' }, gameSlot: { kind: 'structure', id: 'wall_h' }, requiredAnims: [], maxHeight: 88, defaultDir8: EVEN4, note: 'EXACT X-axis wall: size[164,74,32], offset[-82,0,-16], battlements/parapets along Z edges y=58..73.' },
  { id: 'wall.perimeter_v', kind: 'wall', label: { en: 'Perimeter Wall (SW-NE)', id: 'Dinding Benteng (BD-TL)' }, gameSlot: { kind: 'structure', id: 'wall_v' }, requiredAnims: [], maxHeight: 88, defaultDir8: EVEN4, note: 'EXACT Z-axis wall: size[32,74,164], offset[-16,0,-82], battlements/parapets along X edges y=58..73.' },
  { id: 'wall.corner_bastion', kind: 'wall', label: { en: 'Wall Corner Bastion', id: 'Sudut Dinding' }, gameSlot: { kind: 'structure', id: 'wall_corner' }, requiredAnims: [], maxHeight: 88, defaultDir8: EVEN4, note: 'EXACT L-corner bastion: size[104,78,104], offset[-24,0,-24] with corner tower + +X wing (x=24..103,z=8..39) + +Z wing (x=8..39,z=24..103).' },
  { id: 'wall.barricade', kind: 'wall', label: { en: 'Field Barricade', id: 'Barikade Lapangan' }, gameSlot: { kind: 'structure', id: 'palisade' }, requiredAnims: [], maxHeight: 64, defaultDir8: EVEN4, note: 'EXACT X-axis barricade: size[128,54,22], offset[-64,0,-11], defensive stakes/sandbags/barriers matching theme.' },
];

export const VOXEL_REGISTRY_ALIASES: Record<string, string> = {
  // Legacy unit IDs -> generic unit role IDs
  'char.spearman': 'char.melee',
  'char.shieldman': 'char.guard',
  'char.halberdier': 'char.heavy_melee',
  'char.archer': 'char.ranged',
  'char.crossbowman': 'char.precision_ranged',
  'char.fire_archer': 'char.explosive_ranged',
  'char.special_unit': 'char.special_ranged',
  'char.heavy_cavalry': 'char.fast_assault',
  'char.horse_archer': 'char.mobile_skirmisher',
  // Legacy siege/support IDs -> generic siege/support IDs
  'siege.trebuchet': 'siege.heavy_artillery',
  'siege.battering_ram': 'siege.direct_artillery',
  'siege.siege_tower': 'support.field_medic',
  'siege.field_medic': 'support.field_medic',
  // Legacy flora IDs -> generic flora grove IDs
  'prop.tree.pine': 'prop.flora.tall',
  'prop.tree.sakura': 'prop.flora.bloom',
  'prop.tree.broadleaf': 'prop.flora.canopy',
  'prop.tree.dead': 'prop.flora.dry',
  'prop.tree.willow': 'prop.flora.spreading',
  'prop.tree.bamboo': 'prop.flora.stalks',
  // Legacy fauna IDs -> generic fauna IDs
  'fauna.mars_crawler': 'fauna.ambient_ground',
  'fauna.mars_drone': 'fauna.aerial_scout',
  'fauna.lizard': 'fauna.critter_small',
  'fauna.deer': 'fauna.herbivore_med',
  'fauna.junglefowl': 'fauna.bird_small',
  // Legacy structure & wall IDs -> generic structure & wall IDs
  'structure.house.wood': 'structure.quarters',
  'structure.tower.watch': 'structure.defense_tower',
  'structure.gate.stone': 'structure.main_gate',
  'structure.granary': 'structure.supply_depot',
  'structure.forge': 'structure.workshop',
  'structure.market': 'structure.trade_post',
  'structure.palace': 'structure.command_hq',
  'structure.camp.tent': 'structure.forward_post',
  'structure.bridge.stone': 'structure.bridge',
  'structure.rice_paddy': 'structure.resource_field',
  'wall.stone': 'wall.perimeter_h',
  'wall.stone.v': 'wall.perimeter_v',
  'wall.stone.corner': 'wall.corner_bastion',
  'wall.palisade': 'wall.barricade',
};

export const VOXEL_REGISTRY_BY_ID: Record<string, VoxelAssetDef> = Object.fromEntries([
  ...VOXEL_ASSET_REGISTRY.map((d) => [d.id, d]),
  ...Object.entries(VOXEL_REGISTRY_ALIASES)
    .map(([alias, target]) => [alias, VOXEL_ASSET_REGISTRY.find((d) => d.id === target)] as const)
    .filter(([, def]) => Boolean(def)),
]) as Record<string, VoxelAssetDef>;

export function resolveRegistryId(id?: string): string | undefined {
  if (!id) return undefined;
  return VOXEL_REGISTRY_ALIASES[id] ?? id;
}

export function resolveGameSlot(slot?: VoxelGameSlot, registryId?: string): VoxelGameSlot | undefined {
  const canonicalReg = resolveRegistryId(registryId);
  if (canonicalReg && VOXEL_REGISTRY_BY_ID[canonicalReg]) {
    return VOXEL_REGISTRY_BY_ID[canonicalReg].gameSlot;
  }
  if (!slot) return undefined;
  if (slot.kind === 'siege' || slot.kind === 'unit') {
    if (slot.id === 'trebuchet') return { kind: 'siege', id: 'heavy_artillery' };
    if (slot.id === 'battering_ram') return { kind: 'siege', id: 'direct_artillery' };
    if (slot.id === 'siege_tower') return { kind: 'siege', id: 'field_medic' };
  }
  return slot;
}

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
