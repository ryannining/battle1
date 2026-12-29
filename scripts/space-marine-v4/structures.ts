/**
 * Halo / Space Marine fortifications (4 wall.*) & base buildings (11 structure.*).
 * Uses Polyline CAD (polyExtrude, slopedRoofX, vaultRoofX, polyLathe) for crisp,
 * non-boxy UNSC RTS silhouettes matching the reference atlas.
 * Every asset calls fitAndGround(asset, CONTRACT_TARGET_M[registryId]).
 */
import { HaloKit, PAL, shade, steamPuffs } from './kit.ts';
import { CONTRACT_TARGET_M, fitAndGround } from '../v4/contract.ts';
import { polyPolygon, polyRect, polyStadium, rng, type P, type Vec2 } from '../v4/kit.ts';

function buildStatic(k: HaloKit, id: string, registryId: string, name: string, category: string, hasFlag = false): P {
  const asset = k.finish(id, registryId, name, category, 'prop_static', {
    animations: hasFlag
      ? [{ name: 'idle', tracks: [{ part: 'flag', axis: 'rotZ', amp: 0.04, freq: 1.2 }] }]
      : [],
    customAnimations: [],
  });
  fitAndGround(asset, CONTRACT_TARGET_M[registryId]);
  return asset;
}

/** 1. wall.perimeter_h — Concrete & steel blast wall spanning X, face +Z. */
function makeWallH(): P {
  const k = new HaloKit();
  // Base foundation footing
  k.box('wall', 0, 0.45, 0, 16.4, 0.9, 3.2, PAL.concreteDk, { bevel: 0.08, roughness: 0.88, texture: 'concrete' });
  // Core sloped blast wall body (polyExtrude along X)
  const wallProf: Vec2[] = [
    [0.0, -1.42], [0.0, 1.42], [4.9, 1.15], [5.8, 1.25], [5.8, -1.25], [4.9, -1.15],
  ];
  k.polyExtrude('wall', wallProf, 16.2, PAL.concrete, { axis: 'x', pos: [0, 0.85, 0], roughness: 0.82, texture: { kind: 'concrete', scale: 3.2, strength: 0.65, bump: 0.72 } });
  // Vertical heavy buttress ribs along +Z and -Z faces
  for (let i = 0; i < 6; i++) {
    const bx = -6.75 + i * 2.7;
    k.taper('wall', bx, 0.8, 1.32, 0.92, 0.56, 0.68, 0.34, 4.9, PAL.concreteLo, { roughness: 0.84 });
    k.taper('wall', bx, 0.8, -1.32, 0.92, 0.56, 0.68, 0.34, 4.9, PAL.concreteLo, { roughness: 0.84 });
    // Steel armor cap strip
    k.box('wall', bx, 5.75, 1.12, 0.72, 0.24, 0.46, PAL.steelLo, { bevel: 0.03, metalness: 0.55 });
    k.box('wall', bx, 5.75, -1.12, 0.72, 0.24, 0.46, PAL.steelLo, { bevel: 0.03, metalness: 0.55 });
  }
  // Upper walkway parapet + crenellations along Z edges
  k.box('wall', 0, 6.22, 0, 16.4, 0.42, 2.76, PAL.concreteHi, { bevel: 0.05 });
  k.merlonsX('wall', -7.8, 7.8, 6.40, 1.16, 0.46, 10, PAL.concrete, 1.15, 0.92, PAL.steel);
  k.merlonsX('wall', -7.8, 7.8, 6.40, -1.16, 0.46, 10, PAL.concrete, 1.15, 0.92, PAL.steel);
  // Subtle recessed firing slits & olive trim stripe facing +Z
  k.pbox('wall', 0, 4.65, 1.24, 15.8, 0.22, 0.14, PAL.steelLo, { metalness: 0.5 });
  for (let i = 0; i < 5; i++) {
    const sx = -5.4 + i * 2.7;
    k.pbox('wall', sx, 5.15, 1.22, 1.1, 0.16, 0.14, PAL.suitLo);
  }
  return buildStatic(k, 'sm_wall_perimeter_h', 'wall.perimeter_h', 'Dinding Benteng Horizontal', 'building');
}

/** 2. wall.perimeter_v — Exact Z-axis counterpart facing +X. */
function makeWallV(): P {
  const k = new HaloKit();
  k.box('wall', 0, 0.45, 0, 3.2, 0.9, 16.4, PAL.concreteDk, { bevel: 0.08, roughness: 0.88, texture: 'concrete' });
  const wallProf: Vec2[] = [
    [-1.42, 0.0], [1.42, 0.0], [1.15, 4.9], [1.25, 5.8], [-1.25, 5.8], [-1.15, 4.9],
  ];
  k.polyExtrude('wall', wallProf, 16.2, PAL.concrete, { axis: 'z', pos: [0, 0.85, 0], roughness: 0.82, texture: { kind: 'concrete', scale: 3.2, strength: 0.65, bump: 0.72 } });
  for (let i = 0; i < 6; i++) {
    const bz = -6.75 + i * 2.7;
    k.taper('wall', 1.32, 0.8, bz, 0.56, 0.92, 0.34, 0.68, 4.9, PAL.concreteLo, { roughness: 0.84 });
    k.taper('wall', -1.32, 0.8, bz, 0.56, 0.92, 0.34, 0.68, 4.9, PAL.concreteLo, { roughness: 0.84 });
    k.box('wall', 1.12, 5.75, bz, 0.46, 0.24, 0.72, PAL.steelLo, { bevel: 0.03, metalness: 0.55 });
    k.box('wall', -1.12, 5.75, bz, 0.46, 0.24, 0.72, PAL.steelLo, { bevel: 0.03, metalness: 0.55 });
  }
  k.box('wall', 0, 6.22, 0, 2.76, 0.42, 16.4, PAL.concreteHi, { bevel: 0.05 });
  k.merlonsZ('wall', -7.8, 7.8, 6.40, 1.16, 0.46, 10, PAL.concrete, 1.15, 0.92, PAL.steel);
  k.merlonsZ('wall', -7.8, 7.8, 6.40, -1.16, 0.46, 10, PAL.concrete, 1.15, 0.92, PAL.steel);
  k.pbox('wall', 1.24, 4.65, 0, 0.14, 0.22, 15.8, PAL.steelLo, { metalness: 0.5 });
  return buildStatic(k, 'sm_wall_perimeter_v', 'wall.perimeter_v', 'Dinding Benteng Vertikal', 'building');
}

/** 3. wall.corner_bastion — Heavy L-junction bastion tower connecting +X & +Z wings. */
function makeWallCorner(): P {
  const k = new HaloKit();
  // Corner bunker bastion tower at (-2.8, -2.8)
  k.box('bastion', -2.8, 0.5, -2.8, 4.8, 1.0, 4.8, PAL.concreteDk, { bevel: 0.08, texture: 'concrete' });
  k.taper('bastion', -2.8, 1.0, -2.8, 4.6, 4.6, 4.2, 4.2, 5.6, PAL.concrete, { roughness: 0.8, texture: { kind: 'concrete', scale: 2.8, strength: 0.65, bump: 0.72 } });
  // Steel armor corner plates
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      k.box('bastion', -2.8 + sx * 2.0, 3.8, -2.8 + sz * 2.0, 0.58, 5.2, 0.58, PAL.steelLo, { bevel: 0.04, metalness: 0.55 });
    }
  }
  k.box('bastion', -2.8, 6.8, -2.8, 4.9, 0.55, 4.9, PAL.concreteHi, { bevel: 0.06 });
  k.merlonsX('bastion', -5.0, -0.6, 7.05, -5.0, 0.44, 4, PAL.concrete, 0.8, 0.72, PAL.steel);
  k.merlonsX('bastion', -5.0, -0.6, 7.05, -0.6, 0.44, 4, PAL.concrete, 0.8, 0.72, PAL.steel);
  k.merlonsZ('bastion', -5.0, -0.6, 7.05, -5.0, 0.44, 4, PAL.concrete, 0.8, 0.72, PAL.steel);
  k.merlonsZ('bastion', -5.0, -0.6, 7.05, -0.6, 0.44, 4, PAL.concrete, 0.8, 0.72, PAL.steel);
  // Glowing cyan corner bunker slits
  k.slitWindowZ('bastion', -2.8, 4.8, -0.58, 1.8, 0.55, PAL.cyan);
  k.slitWindowX('bastion', -0.58, 4.8, -2.8, 1.8, 0.55, 1, PAL.cyan);
  // +X wing (connecting to horizontal wall)
  k.box('bastion', 2.4, 0.45, -2.8, 5.6, 0.9, 3.2, PAL.concreteDk, { bevel: 0.06 });
  k.box('bastion', 2.4, 3.55, -2.8, 5.6, 5.3, 2.75, PAL.concrete, { bevel: 0.05 });
  k.box('bastion', 2.4, 6.22, -2.8, 5.6, 0.42, 2.9, PAL.concreteHi, { bevel: 0.04 });
  k.merlonsX('bastion', -0.2, 5.0, 6.42, -1.65, 0.42, 4, PAL.concrete, 0.9, 0.85, PAL.steel);
  k.merlonsX('bastion', -0.2, 5.0, 6.42, -3.95, 0.42, 4, PAL.concrete, 0.9, 0.85, PAL.steel);
  // +Z wing (connecting to vertical wall)
  k.box('bastion', -2.8, 0.45, 2.4, 3.2, 0.9, 5.6, PAL.concreteDk, { bevel: 0.06 });
  k.box('bastion', -2.8, 3.55, 2.4, 2.75, 5.3, 5.6, PAL.concrete, { bevel: 0.05 });
  k.box('bastion', -2.8, 6.22, 2.4, 2.9, 0.42, 5.6, PAL.concreteHi, { bevel: 0.04 });
  k.merlonsZ('bastion', -0.2, 5.0, 6.42, -1.65, 0.42, 4, PAL.concrete, 0.9, 0.85, PAL.steel);
  k.merlonsZ('bastion', -0.2, 5.0, 6.42, -3.95, 0.42, 4, PAL.concrete, 0.9, 0.85, PAL.steel);
  k.beacon('bastion', -2.8, 7.08, -2.8, 0.24, PAL.cyan);
  return buildStatic(k, 'sm_wall_corner_bastion', 'wall.corner_bastion', 'Menara Sudut Benteng', 'building');
}

/** 4. wall.barricade — Sandbag rampart + steel Czech hedgehogs + barbed wire crest. */
function makeBarricade(): P {
  const k = new HaloKit();
  // Low concrete curb footing for flush ground contact
  k.box('barricade', 0, 0.14, -0.35, 12.6, 0.28, 1.35, PAL.concreteDk, { bevel: 0.04 });
  // Stacked khaki sandbag wall along -Z / rear crest
  k.sandbagRowX('barricade', -6.2, 6.2, 0.24, -0.45, 6, 0.85, 0.44);
  // Second staggered sandbag tier
  k.sandbagRowX('barricade', -5.8, 5.8, 1.4, -0.35, 4, 0.72, 0.38);
  // Heavy angled timber/steel retaining posts
  for (let i = 0; i < 7; i++) {
    const px = -5.6 + i * 1.86;
    k.cyl('barricade', px, 0, -0.92, 0.10, 0.09, 3.65, PAL.steelLo, { radialSegments: 6, metalness: 0.6 });
  }
  // Row of bold steel Czech hedgehog anti-tank X-traps in front (+Z)
  for (let i = 0; i < 5; i++) {
    const hx = -4.8 + i * 2.4;
    k.hedgehog('barricade', hx, 0, 0.62, 2.25);
  }
  // Coiled razor/barbed-wire concertina loops crowning the barricade
  for (let i = 0; i < 16; i++) {
    const wx = -5.7 + i * 0.76;
    k.torus('barricade', wx, 3.25 + (i % 2) * 0.14, -0.35, 0.42, 0.045, PAL.steelHi, {
      rot: [0, 0.35 + (i % 2) * 0.3, Math.PI / 2], metalness: 0.75, roughness: 0.38,
    });
  }
  return buildStatic(k, 'sm_wall_barricade', 'wall.barricade', 'Barikade Karung Pasir', 'building');
}

/** 5. structure.main_gate — Twin bastion gatehouse with CLEAN >=11 m open passageway (ZERO floor voxels!). */
function makeMainGate(): P {
  const k = new HaloKit();
  // Left & right perimeter-locking side wall wings (x = -13.8..-8.4 and +8.4..+13.8)
  for (const sx of [-1, 1]) {
    const wx = sx * 11.1;
    k.box('gate', wx, 0.45, 0, 5.4, 0.9, 3.2, PAL.concreteDk, { bevel: 0.06 });
    k.box('gate', wx, 3.55, 0, 5.4, 5.4, 2.9, PAL.concrete, { bevel: 0.06 });
    k.box('gate', wx, 6.45, 0, 5.5, 0.55, 3.1, PAL.concreteHi, { bevel: 0.05 });
    k.merlonsX('gate', wx - 2.4, wx + 2.4, 6.72, 1.25, 0.44, 4, PAL.concrete, 0.92, 0.76, PAL.steel);
    k.merlonsX('gate', wx - 2.4, wx + 2.4, 6.72, -1.25, 0.44, 4, PAL.concrete, 0.92, 0.76, PAL.steel);
    // Flanking heavy twin bastion towers (inner edge strictly at |x| = 5.8 => 11.6m clear passageway!)
    const tx = sx * 7.6;
    k.box('gate', tx, 0.65, 0, 3.6, 1.3, 6.8, PAL.concreteDk, { bevel: 0.1, texture: 'concrete' });
    k.taper('gate', tx, 1.25, 0, 3.5, 6.4, 3.2, 5.8, 10.6, PAL.concrete, { roughness: 0.8, texture: { kind: 'concrete', scale: 3.2, strength: 0.65, bump: 0.72 } });
    // Armored vertical corner ribs
    for (const rxi of [-1, 1]) {
      for (const rzi of [-1, 1]) {
        k.box('gate', tx + rxi * 1.55, 6.4, rzi * 2.85, 0.58, 10.6, 0.58, PAL.steelLo, { bevel: 0.04, metalness: 0.55 });
      }
    }
    // Glowing vertical UNSC security beacon slits & banner
    k.slitWindowZ('gate', tx, 8.2, 2.96, 1.85, 1.15, PAL.cyan);
    k.slitWindowZ('gate', tx, 4.4, 3.06, 1.15, 2.25, PAL.unscBlueHi);
    k.slitWindowZ('gate', tx, 8.2, -2.96, 1.85, 1.15, PAL.cyan);
    // Upper tower armored deck cap + parapet
    k.box('gate', tx, 12.15, 0, 4.1, 0.68, 6.5, PAL.concreteHi, { bevel: 0.08 });
    k.merlonsX('gate', tx - 1.7, tx + 1.7, 12.48, 2.95, 0.48, 3, PAL.steelLo, 0.85, 0.85, PAL.steelHi);
    k.merlonsX('gate', tx - 1.7, tx + 1.7, 12.48, -2.95, 0.48, 3, PAL.steelLo, 0.85, 0.85, PAL.steelHi);
    // Recessed open blast doors mounted flush on inner tower walls (leaving archway clear!)
    k.box('gate', sx * 5.75, 3.0, 0, 0.28, 5.8, 3.6, PAL.steelLo, { bevel: 0.03, metalness: 0.65 });
    k.hazardBandX('gate', tx, 1.38, 3.18, 2.8, 0.34, 0.14);
  }
  // Overhead steel command bridge spanning across the 11.6 m gap (underside strictly at y = 6.8 m!)
  k.box('gate', 0, 7.65, 0, 12.2, 1.7, 5.2, PAL.concrete, { bevel: 0.08, texture: 'concrete' });
  k.box('gate', 0, 6.85, 0, 12.0, 0.46, 5.6, PAL.steelLo, { bevel: 0.04, metalness: 0.6, texture: 'metal_panel' });
  k.box('gate', 0, 9.65, 0, 10.6, 2.4, 4.4, PAL.concreteHi, { bevel: 0.08, texture: 'concrete' });
  k.slitWindowZ('gate', 0, 9.65, 2.22, 6.8, 1.05, PAL.cyan);
  k.slitWindowZ('gate', 0, 9.65, -2.22, 6.8, 1.05, PAL.cyan);
  k.box('gate', 0, 11.15, 0, 11.0, 0.56, 4.8, PAL.steelLo, { bevel: 0.05, metalness: 0.55 });
  // Radar dish, comms spire & UNSC flag atop gate
  k.radarDish('gate', -2.6, 11.42, 0.2, 1.05, 1.35, 0.4, 0.62);
  k.cyl('gate', 2.4, 11.42, -0.4, 0.14, 0.08, 3.8, PAL.steelHi, { radialSegments: 6, metalness: 0.65 });
  k.beacon('gate', 2.4, 15.22, -0.4, 0.24, PAL.cyan);
  k.unscFlag('flag', 7.6, 12.48, 0.0, 4.0, 2.1, 1.25);
  return buildStatic(k, 'sm_structure_main_gate', 'structure.main_gate', 'Gerbang Utama UNSC', 'building', true);
}

/** 6. structure.defense_tower — Tall lattice steel Watchtower with armored lookout cabin. */
function makeDefenseTower(): P {
  const k = new HaloKit();
  // Heavy concrete plinth foundation
  k.box('tower', 0, 0.45, 0, 9.6, 0.9, 9.6, PAL.concreteDk, { bevel: 0.1, roughness: 0.86 });
  // 4 concrete corner footpads
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      k.box('tower', sx * 3.8, 1.15, sz * 3.8, 1.4, 0.7, 1.4, PAL.concreteLo, { bevel: 0.06 });
    }
  }
  // 4 tapered steel lattice legs rising from y=1.2 to y=10.6
  const bot = 3.8, top = 2.6, y0 = 1.2, y1 = 10.6;
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
  for (const [sx, sz] of corners) {
    k.cylBetween('tower', sx * bot, y0, sz * bot, sx * top, y1, sz * top, 0.28, 0.22, PAL.steelLo, { radialSegments: 8, metalness: 0.65 });
  }
  // Horizontal collar beams & X-bracing tiers
  const levels = [y0 + 0.2, 4.2, 7.4, y1 - 0.1];
  const radAt = (yy: number) => bot + ((top - bot) * (yy - y0)) / (y1 - y0);
  for (let l = 0; l < levels.length - 1; l++) {
    const ya = levels[l], yb = levels[l + 1];
    const ra = radAt(ya), rb = radAt(yb);
    for (let i = 0; i < 4; i++) {
      const [sx0, sz0] = corners[i];
      const [sx1, sz1] = corners[(i + 1) % 4];
      k.trussBrace('tower', sx0 * ra, ya, sz0 * ra, sx1 * ra, ya, sz1 * ra, 0.14);
      k.trussBrace('tower', sx0 * ra, ya, sz0 * ra, sx1 * rb, yb, sz1 * rb, 0.10);
      k.trussBrace('tower', sx1 * ra, ya, sz1 * ra, sx0 * rb, yb, sz0 * rb, 0.10);
    }
  }
  // Central vertical stair/elevator access shaft + mid platform
  k.box('tower', 0, 5.8, 0, 2.0, 9.4, 2.0, PAL.concreteLo, { bevel: 0.05 });
  k.box('tower', 0, 7.4, 0, 6.2, 0.34, 6.2, PAL.steelLo, { bevel: 0.04, metalness: 0.55 });
  // Elevated armored lookout deck & cyan wrap-around observation cabin
  k.box('tower', 0, 10.6, 0, 7.4, 0.55, 7.4, PAL.steel, { bevel: 0.06, metalness: 0.55 });
  // Perimeter catwalk safety rails
  for (const s of [-3.55, 3.55]) {
    k.box('tower', 0, 11.4, s, 7.2, 0.14, 0.14, PAL.steelHi, { bevel: 0.02, metalness: 0.6 });
    k.box('tower', s, 11.4, 0, 0.14, 0.14, 7.2, PAL.steelHi, { bevel: 0.02, metalness: 0.6 });
  }
  // Armored lookout room
  k.box('tower', 0, 12.15, 0, 5.4, 2.6, 5.4, PAL.concrete, { bevel: 0.08 });
  k.slitWindowZ('tower', 0, 12.35, 2.72, 4.1, 1.05, PAL.cyan);
  k.slitWindowZ('tower', 0, 12.35, -2.72, 4.1, 1.05, PAL.cyan);
  k.slitWindowX('tower', 2.72, 12.35, 0, 4.1, 1.05, 1, PAL.cyan);
  k.slitWindowX('tower', -2.72, 12.35, 0, 4.1, 1.05, -1, PAL.cyan);
  // Sloped octagonal armor roof cap + radar + beacon
  k.taper('tower', 0, 13.45, 0, 6.2, 6.2, 4.4, 4.4, 0.72, PAL.oliveDark, { roughness: 0.55, metalness: 0.45 });
  k.radarDish('tower', 0.9, 14.15, 0.4, 0.85, 0.75, 0.5, 0.62);
  k.cyl('tower', -1.2, 14.15, -1.0, 0.12, 0.06, 1.7, PAL.steelHi, { radialSegments: 6, metalness: 0.6 });
  k.beacon('tower', -1.2, 15.85, -1.0, 0.22, PAL.cyan);
  return buildStatic(k, 'sm_structure_defense_tower', 'structure.defense_tower', 'Menara Pengawas UNSC', 'building');
}

/** 7. structure.bridge — Arched steel & concrete tactical bridge spanning 20 m along X. */
function makeBridge(): P {
  const k = new HaloKit();
  // End concrete abutments grounded firmly at y=0
  for (const sx of [-1, 1]) {
    k.box('bridge', sx * 8.6, 0.9, 0, 2.8, 1.8, 9.4, PAL.concreteDk, { bevel: 0.08 });
  }
  // Curved arched roadway deck using polyExtrude along Z (silhouette in X-Y plane!)
  const archPts: Vec2[] = [[-10.0, 0.0], [-10.0, 1.8]];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const x = -10.0 + t * 20.0;
    const y = 1.8 + Math.sin(t * Math.PI) * 1.1;
    archPts.push([x, y]);
  }
  archPts.push([10.0, 0.0], [7.8, 0.0]);
  for (let i = 10; i >= 2; i--) {
    const t = i / 12;
    const x = -10.0 + t * 20.0;
    const y = 0.7 + Math.sin(t * Math.PI) * 1.35;
    archPts.push([x, y]);
  }
  archPts.push([-7.8, 0.0]);
  k.polyExtrude('bridge', archPts, 9.0, PAL.concrete, { axis: 'z', pos: [0, 0, 0], roughness: 0.82 });
  // Darker roadbed center strip + subtle lane markings
  for (let i = 0; i < 8; i++) {
    const x = -7.0 + i * 2.0;
    const t = (x + 10) / 20;
    const y = 1.84 + Math.sin(t * Math.PI) * 1.1;
    k.pbox('bridge', x, y, 0, 1.15, 0.08, 0.28, PAL.hazard);
  }
  // Heavy side steel girder truss railings along ±Z edges
  for (const sz of [-1, 1]) {
    const rz = sz * 4.45;
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const x = -9.2 + t * 18.4;
      const yDeck = 1.78 + Math.sin(((x + 10) / 20) * Math.PI) * 1.1;
      k.box('bridge', x, yDeck + 0.55, rz, 0.32, 1.1, 0.32, PAL.steelLo, { bevel: 0.03, metalness: 0.6 });
      if (i < 8) {
        const xn = -9.2 + ((i + 1) / 8) * 18.4;
        const yn = 1.78 + Math.sin(((xn + 10) / 20) * Math.PI) * 1.1;
        k.cylBetween('bridge', x, yDeck + 1.0, rz, xn, yn + 1.0, rz, 0.11, 0.11, PAL.steelHi, { radialSegments: 6, metalness: 0.65 });
        k.cylBetween('bridge', x, yDeck + 0.5, rz, xn, yn + 0.5, rz, 0.08, 0.08, PAL.steel, { radialSegments: 6, metalness: 0.6 });
      }
    }
    // Corner abutment pylons with glowing cyan lane marker beacons
    for (const sx of [-1, 1]) {
      k.box('bridge', sx * 9.5, 1.55, rz, 0.85, 2.5, 0.85, PAL.concreteHi, { bevel: 0.05 });
      k.beacon('bridge', sx * 9.5, 2.8, rz, 0.16, PAL.cyan);
    }
  }
  return buildStatic(k, 'sm_structure_bridge', 'structure.bridge', 'Jembatan Taktis Baja', 'building');
}

/** 8. structure.resource_field — Wide flat fuel/energy extraction pad (17.2 x 1.2 x 17.2 m). */
function makeResourceField(): P {
  const k = new HaloKit();
  // Low concrete extraction pad foundation (y = 0..0.28)
  k.box('pad', 0, 0.14, 0, 17.0, 0.28, 17.0, PAL.concrete, { bevel: 0.08, roughness: 0.86 });
  // Hazard curb borders
  k.hazardBandX('pad', 0, 0.22, 8.2, 15.6, 0.16, 0.34);
  k.hazardBandX('pad', 0, 0.22, -8.2, 15.6, 0.16, 0.34);
  // Recessed industrial manifold plates & pipe trenches
  k.box('pad', -3.6, 0.32, -2.4, 6.2, 0.14, 8.8, PAL.concreteLo, { bevel: 0.04 });
  k.box('pad', 4.2, 0.32, 2.2, 6.4, 0.14, 8.6, PAL.concreteLo, { bevel: 0.04 });
  // Twin horizontal fuel buffer tanks (compact low profile <= 1.2 m!)
  for (const tz of [-1.2, 1.8]) {
    k.cylBetween('pad', 2.2, 0.68, tz, 6.6, 0.68, tz, 0.42, 0.42, PAL.concreteHi, { radialSegments: 12, metalness: 0.45 });
    k.cylBetween('pad', 3.4, 0.68, tz, 3.6, 0.68, tz, 0.46, 0.46, PAL.oliveDark, { radialSegments: 12, metalness: 0.5 });
    k.cylBetween('pad', 5.2, 0.68, tz, 5.4, 0.68, tz, 0.46, 0.46, PAL.oliveDark, { radialSegments: 12, metalness: 0.5 });
  }
  // Low central wellhead manifold & steel lattice extractor collar
  k.cyl('pad', -3.6, 0.36, -2.4, 1.25, 0.95, 0.55, PAL.steelLo, { radialSegments: 8, metalness: 0.6 });
  k.box('pad', -3.6, 0.98, -2.4, 1.15, 0.36, 1.15, PAL.olive, { bevel: 0.04, metalness: 0.45 });
  k.ell('pad', -3.6, 1.16, -2.4, 0.24, 0.08, 0.24, PAL.amberHot, { emissive: true, emissiveIntensity: 1.5, radialSegs: 8, heightSegs: 4 });
  // Steel pipeline grid linking wellhead to buffer tanks & pump station
  k.cylBetween('pad', -3.0, 0.52, -2.4, 2.4, 0.52, -1.2, 0.14, 0.14, PAL.steel, { radialSegments: 8, metalness: 0.65 });
  k.cylBetween('pad', -3.0, 0.52, -0.6, 2.4, 0.52, 1.8, 0.14, 0.14, PAL.steel, { radialSegments: 8, metalness: 0.65 });
  k.cylBetween('pad', -3.6, 0.52, 2.2, 2.4, 0.52, 2.2, 0.14, 0.14, PAL.steelLo, { radialSegments: 8, metalness: 0.65 });
  // Low blue solar/energy collector array on front-left corner
  for (let i = 0; i < 3; i++) {
    k.box('pad', -4.2 + i * 2.4, 0.52, 5.2, 2.0, 0.16, 2.9, PAL.unscBlueLo, { bevel: 0.02, rot: [0.16, 0, 0], metalness: 0.65, roughness: 0.35 });
    k.pbox('pad', -4.2 + i * 2.4, 0.62, 5.2, 1.76, 0.05, 2.55, PAL.cyanSoft, { rot: [0.16, 0, 0], metalness: 0.72, emissive: true, emissiveIntensity: 0.55 });
  }
  // Low stacked ammo/resource crates & corner status beacons
  k.supplyCrate('pad', 5.2, 0.28, -5.2, 1.8, 0.85, 1.4, PAL.crate);
  k.supplyCrate('pad', 2.8, 0.28, -5.2, 1.6, 0.75, 1.3, PAL.oliveDark);
  for (const [bx, bz] of [[-7.6, 7.6], [7.6, 7.6], [-7.6, -7.6], [7.6, -7.6]] as const) {
    k.beacon('pad', bx, 0.28, bz, 0.18, PAL.cyan);
  }
  return buildStatic(k, 'sm_structure_resource_field', 'structure.resource_field', 'Lahan Ekstraksi Energi', 'building');
}

/** 9. structure.command_hq — Grand multi-tiered UNSC Command Citadel with twin radar dishes! */
function makeCommandHQ(): P {
  const k = new HaloKit();
  // Tier 1: Wide terraced concrete fortress plinth
  k.box('hq', 0, 0.75, 0, 18.2, 1.5, 14.2, PAL.concreteDk, { bevel: 0.16, roughness: 0.86, texture: { kind: 'concrete', scale: 3.4, strength: 0.65, bump: 0.7 } });
  k.taper('hq', 0, 1.45, 0, 17.6, 13.6, 16.0, 12.2, 3.6, PAL.concrete, { roughness: 0.8, texture: { kind: 'concrete', scale: 3.2, strength: 0.65, bump: 0.72 } });
  // Angled corner armor buttresses
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      k.taper('hq', sx * 7.6, 1.2, sz * 5.8, 2.4, 2.4, 1.8, 1.8, 4.2, PAL.concreteLo, { roughness: 0.84 });
      k.box('hq', sx * 7.6, 5.4, sz * 5.8, 1.9, 0.45, 1.9, PAL.steelLo, { bevel: 0.05, metalness: 0.55 });
    }
  }
  // Recessed glowing hangar/command entrance facing +Z
  k.box('hq', 0, 3.05, 6.45, 5.6, 3.3, 1.2, PAL.steelLo, { bevel: 0.08, metalness: 0.6 });
  k.pbox('hq', 0, 2.75, 6.95, 3.8, 2.55, 0.25, PAL.suitLo);
  k.pbox('hq', 0, 3.85, 7.05, 4.2, 0.28, 0.16, PAL.cyan, { emissive: true, emissiveIntensity: 1.45 });
  k.hazardBandX('hq', 0, 1.58, 7.12, 5.0, 0.28, 0.14);
  // Tier 2: Olive-concrete command citadel body
  k.box('hq', 0, 6.45, -0.4, 12.2, 3.2, 9.4, PAL.oliveDark, { bevel: 0.14, roughness: 0.62, metalness: 0.3, texture: { kind: 'metal_panel', scale: 2.8, strength: 0.62, bump: 0.78 } });
  k.box('hq', 0, 8.2, -0.4, 12.8, 0.56, 10.0, PAL.concreteHi, { bevel: 0.08 });
  k.slitWindowZ('hq', -3.2, 6.65, 4.35, 3.4, 0.92, PAL.cyan);
  k.slitWindowZ('hq',  3.2, 6.65, 4.35, 3.4, 0.92, PAL.cyan);
  k.slitWindowX('hq', -6.15, 6.65, -0.4, 5.2, 0.92, -1, PAL.cyan);
  k.slitWindowX('hq',  6.15, 6.65, -0.4, 5.2, 0.92,  1, PAL.cyan);
  // Flanking side command wings
  for (const sx of [-1, 1]) {
    k.box('hq', sx * 6.8, 5.65, 0.6, 2.8, 2.2, 5.8, PAL.concreteHi, { bevel: 0.08 });
    k.slitWindowZ('hq', sx * 6.8, 5.8, 3.52, 1.6, 0.68, PAL.cyan);
  }
  // Tier 3: Elevated tactical operations bridge spire
  k.box('hq', 0, 10.35, -0.6, 7.4, 3.8, 6.4, PAL.concrete, { bevel: 0.12, texture: 'concrete' });
  k.slitWindowZ('hq', 0, 10.85, 2.64, 5.6, 1.25, PAL.cyan);
  k.slitWindowZ('hq', 0, 10.85, -3.84, 5.6, 1.25, PAL.cyan);
  k.slitWindowX('hq',  3.74, 10.85, -0.6, 4.4, 1.25,  1, PAL.cyan);
  k.slitWindowX('hq', -3.74, 10.85, -0.6, 4.4, 1.25, -1, PAL.cyan);
  k.taper('hq', 0, 12.25, -0.6, 8.2, 7.2, 6.2, 5.2, 0.95, PAL.olive, { roughness: 0.55, metalness: 0.42 });
  // Upper comms tower pinnacle + twin iconic satellite radar dishes!
  k.box('hq', 0, 14.0, -0.6, 3.4, 1.8, 3.0, PAL.steelLo, { bevel: 0.08, metalness: 0.55 });
  k.cyl('hq', 0, 14.9, -0.6, 0.22, 0.10, 2.65, PAL.steelHi, { radialSegments: 8, metalness: 0.65 });
  k.beacon('hq', 0, 17.55, -0.6, 0.26, PAL.cyan);
  k.radarDish('hq', -4.2, 8.48, 2.2, 1.45, 1.45, 0.45, 0.62);
  k.radarDish('hq',  4.2, 8.48, 2.2, 1.35, 1.25, -0.5, 0.58);
  k.unscFlag('flag', -6.8, 6.75, 2.8, 4.6, 2.4, 1.35);
  return buildStatic(k, 'sm_structure_command_hq', 'structure.command_hq', 'Markas Komando Utama', 'building', true);
}

/** 10. structure.quarters — Modular chamfered Space Marine Habitat Pod (like reference "Gubuk / Rumah"). */
function makeQuarters(): P {
  const k = new HaloKit();
  // Concrete foundation legs raising pod flush from y=0
  for (const sx of [-3.2, 3.2]) {
    k.box('pod', sx, 0.35, 0, 1.2, 0.7, 7.6, PAL.concreteDk, { bevel: 0.06 });
  }
  // Rounded-corner extruded habitat hull along X (non-boxy sci-fi pod!)
  const podProf = polyRect(6.2, 4.4, 1.15, 4);
  k.polyExtrude('pod', podProf, 8.6, PAL.concreteHi, { axis: 'x', pos: [0, 2.85, 0], roughness: 0.62, metalness: 0.25, texture: { kind: 'metal_panel', scale: 2.4, strength: 0.58, bump: 0.75 } });
  // Olive steel structural rib bands wrapping hull
  for (const rx of [-3.1, 0.0, 3.1]) {
    const ribProf = polyRect(6.48, 4.68, 1.2, 4);
    k.polyExtrude('pod', ribProf, 0.52, PAL.olive, { axis: 'x', pos: [rx, 2.85, 0], roughness: 0.55, metalness: 0.4 });
  }
  // Recessed airlock door on +Z face with steps
  k.box('pod', 0, 1.95, 3.16, 2.05, 2.55, 0.45, PAL.steelLo, { bevel: 0.05, metalness: 0.6 });
  k.pbox('pod', 0, 1.95, 3.36, 1.45, 2.05, 0.14, PAL.concreteDk);
  k.pbox('pod', 0, 3.12, 3.38, 1.65, 0.18, 0.12, PAL.cyan, { emissive: true, emissiveIntensity: 1.35 });
  k.box('pod', 0, 0.32, 3.62, 2.4, 0.64, 0.9, PAL.concreteLo, { bevel: 0.04 });
  // Glowing porthole windows
  k.slitWindowZ('pod', -2.25, 2.75, 3.14, 1.25, 0.85, PAL.cyanSoft);
  k.slitWindowZ('pod',  2.25, 2.75, 3.14, 1.25, 0.85, PAL.cyanSoft);
  // Roof AC / atmospheric scrubbers & solar panel
  k.box('pod', -1.8, 5.45, -0.4, 2.4, 0.85, 2.2, PAL.oliveDark, { bevel: 0.06, metalness: 0.45 });
  k.cyl('pod', 1.8, 5.05, 0.2, 0.85, 0.85, 0.72, PAL.steelLo, { radialSegments: 10, metalness: 0.55 });
  k.box('pod', 0.2, 5.38, -2.0, 4.2, 0.16, 1.8, PAL.unscBlue, { bevel: 0.02, rot: [0.22, 0, 0], metalness: 0.58 });
  k.radarDish('pod', 3.0, 5.05, -1.6, 0.68, 0.75, 0.3, 0.6);
  return buildStatic(k, 'sm_structure_quarters', 'structure.quarters', 'Kuarters Habitat Marinir', 'building');
}

/** 11. structure.barracks — Large military canvas & steel Quonset garrison tent! */
function makeBarracks(): P {
  const k = new HaloKit();
  // Concrete base floor pad
  k.box('barracks', 0, 0.35, 0, 12.4, 0.7, 8.6, PAL.concreteDk, { bevel: 0.08, roughness: 0.86 });
  // Side olive canvas tent walls
  k.box('barracks', 0, 2.15, 0, 10.6, 3.0, 6.8, PAL.canvasLo, { bevel: 0.08, roughness: 0.88, texture: { kind: 'fabric', scale: 1.8, strength: 0.62, bump: 0.72 } });
  // Ribbed arched olive military tent roof using vaultRoofX!
  k.vaultRoofX('barracks', 0, 3.55, 0, 11.0, 7.2, 2.95, PAL.canvas, { segs: 12, overhang: 0.45, texture: { kind: 'fabric', scale: 1.8, strength: 0.62, bump: 0.75 } });
  // Steel arch external frame ribs
  for (let i = 0; i < 5; i++) {
    const rx = -4.8 + i * 2.4;
    k.vaultRoofX('barracks', rx, 3.52, 0, 0.28, 7.45, 3.08, PAL.steelLo, { segs: 10, overhang: 0.05 });
    k.box('barracks', rx, 2.15, 3.52, 0.26, 3.05, 0.26, PAL.steelLo, { bevel: 0.02, metalness: 0.55 });
    k.box('barracks', rx, 2.15, -3.52, 0.26, 3.05, 0.26, PAL.steelLo, { bevel: 0.02, metalness: 0.55 });
  }
  // Open front garrison entrance doorway facing +Z with glowing interior light
  k.box('barracks', 0, 1.95, 3.45, 4.2, 2.8, 0.55, PAL.oliveDark, { bevel: 0.05 });
  k.pbox('barracks', 0, 1.85, 3.68, 3.2, 2.35, 0.16, PAL.suitLo);
  k.pbox('barracks', 0, 2.85, 3.74, 3.0, 0.22, 0.12, PAL.amberHot, { emissive: true, emissiveIntensity: 1.35 });
  // Rolled canvas awning flap over doorway
  k.box('barracks', 0, 3.25, 4.05, 4.4, 0.22, 1.1, PAL.canvasHi, { bevel: 0.04, rot: [0.28, 0, 0] });
  // Side glowing tent windows
  k.slitWindowX('barracks', -5.4, 2.35, 0, 2.4, 0.72, -1, PAL.amber);
  k.slitWindowX('barracks',  5.4, 2.35, 0, 2.4, 0.72,  1, PAL.amber);
  // Outside stacked ammo crates & fuel barrels
  k.supplyCrate('barracks', -4.2, 0.7, 3.9, 1.2, 0.85, 0.95, PAL.crate);
  k.supplyCrate('barracks', -2.8, 0.7, 3.9, 1.0, 0.72, 0.88, PAL.oliveDark);
  k.fuelDrum('barracks', 3.4, 0.7, 3.9, 0.34, 0.92, PAL.olive);
  k.fuelDrum('barracks', 4.3, 0.7, 3.9, 0.34, 0.92, PAL.unscBlue);
  // UNSC blue banner flag
  k.unscFlag('flag', 5.2, 0.7, -3.2, 8.6, 2.3, 1.35);
  return buildStatic(k, 'sm_structure_barracks', 'structure.barracks', 'Barak Pasukan Marinir', 'building', true);
}

/** 12. structure.supply_depot — Stacked UNSC ISO containers, cargo crates & overhead gantry hoist. */
function makeSupplyDepot(): P {
  const k = new HaloKit();
  // Concrete loading yard slab
  k.box('depot', 0, 0.28, 0, 9.4, 0.56, 9.4, PAL.concrete, { bevel: 0.08, roughness: 0.86 });
  k.hazardBandX('depot', 0, 0.36, 4.55, 8.6, 0.22, 0.24);
  // Ground-level stacked corrugated ISO shipping containers
  k.isoContainer('depot', -1.8, 0.56, -1.6, 5.2, 2.75, 2.7, PAL.olive);
  k.isoContainer('depot', -1.8, 0.56,  1.6, 5.2, 2.75, 2.7, PAL.oliveDark);
  // Second tier cross-stacked container (iconic UNSC logistics silhouette!)
  k.isoContainer('depot', -1.6, 3.31, -0.2, 4.8, 2.65, 2.7, PAL.unscBlue);
  // Stacked supply crates & drums on right side
  k.supplyCrate('depot', 2.8, 0.56, -1.8, 2.4, 1.65, 2.2, PAL.crate);
  k.supplyCrate('depot', 2.8, 2.21, -1.8, 1.8, 1.25, 1.8, PAL.khaki);
  k.supplyCrate('depot', 2.8, 0.56,  1.4, 2.2, 1.45, 2.0, PAL.oliveDark);
  k.fuelDrum('depot', 2.0, 0.56, 3.3, 0.38, 1.05, PAL.olive);
  k.fuelDrum('depot', 2.9, 0.56, 3.3, 0.38, 1.05, PAL.amber);
  k.fuelDrum('depot', 3.8, 0.56, 3.3, 0.38, 1.05, PAL.olive);
  // Overhead steel logistics gantry crane spanning yard (hits 10.2m silhouette naturally!)
  for (const sx of [-4.2, 4.2]) {
    for (const sz of [-4.0, 4.0]) {
      k.box('depot', sx, 4.8, sz, 0.48, 8.6, 0.48, PAL.steelLo, { bevel: 0.04, metalness: 0.65 });
    }
    k.box('depot', sx, 8.9, 0, 0.58, 0.62, 8.6, PAL.hazard, { bevel: 0.04, metalness: 0.45 });
  }
  k.box('depot', 0, 9.15, 0, 9.0, 0.72, 1.1, PAL.hazard, { bevel: 0.05, metalness: 0.48 });
  k.box('depot', 0.8, 8.55, 0, 1.2, 0.65, 1.0, PAL.steelLo, { bevel: 0.04, metalness: 0.65 });
  k.cyl('depot', 0.8, 6.2, 0, 0.06, 0.06, 2.35, PAL.iron, { radialSegments: 6, metalness: 0.7 });
  k.beacon('depot', -4.2, 9.25, 4.0, 0.22, PAL.amberHot);
  return buildStatic(k, 'sm_structure_supply_depot', 'structure.supply_depot', 'Gudang Logistik UNSC', 'building');
}

/** 13. structure.workshop — Heavy steel Armory Forge glowing molten orange + billowing chimney stack! */
function makeWorkshop(): P {
  const k = new HaloKit();
  // Heavy stone/concrete foundation slab
  k.box('forge', 0, 0.4, 0, 10.6, 0.8, 8.8, PAL.concreteDk, { bevel: 0.08, roughness: 0.88, texture: 'concrete' });
  // Dark armored steel workshop body
  k.box('forge', -0.4, 3.0, -0.3, 9.2, 4.5, 7.2, PAL.gunmetal, { bevel: 0.1, roughness: 0.56, metalness: 0.5, texture: { kind: 'metal_panel', scale: 2.6, strength: 0.68, bump: 0.82 } });
  // Sawtooth / sloped industrial roof using slopedRoofX
  k.slopedRoofX('forge', -0.4, 5.2, -0.3, 9.6, 7.6, 2.4, PAL.steelLo, { cap: PAL.oliveDark, overhang: 0.25, texture: { kind: 'corrugated', scale: 1.8, strength: 0.65, bump: 0.85 } });
  // Wide open front molten forge bay glowing bright amber/orange!
  k.box('forge', -1.2, 2.45, 3.32, 4.4, 3.15, 0.55, PAL.steelLo, { bevel: 0.06, metalness: 0.65 });
  k.pbox('forge', -1.2, 2.32, 3.55, 3.6, 2.5, 0.18, PAL.amber, { emissive: true, emissiveIntensity: 1.75 });
  k.pbox('forge', -1.2, 2.05, 3.60, 2.6, 1.5, 0.16, PAL.amberHot, { emissive: true, emissiveIntensity: 2.0 });
  // Heavy anvil / weapons assembly table right in front of bay
  k.box('forge', -1.2, 1.15, 4.05, 1.8, 0.65, 0.85, PAL.iron, { bevel: 0.04, metalness: 0.72 });
  // Side armored exhaust louvers & glowing workshop strip window
  k.slitWindowZ('forge', 2.4, 3.25, 3.34, 2.2, 1.15, PAL.amberHot);
  k.slitWindowX('forge', -5.05, 3.1, -0.3, 4.2, 0.9, -1, PAL.amber);
  // Tall heavy concrete & steel chimney exhaust stack on right corner
  k.box('forge', 3.4, 4.4, -2.0, 2.1, 7.4, 2.1, PAL.concreteLo, { bevel: 0.08 });
  k.cyl('forge', 3.4, 8.0, -2.0, 0.92, 0.78, 2.2, PAL.steelLo, { radialSegments: 10, metalness: 0.62 });
  k.torus('forge', 3.4, 9.85, -2.0, 0.80, 0.12, PAL.iron, { metalness: 0.7 });
  // Billowing translucent exhaust smoke puffs!
  steamPuffs(k, 'smoke', 3.4, 10.4, -2.0, 0.62, 4);
  return buildStatic(k, 'sm_structure_workshop', 'structure.workshop', 'Bengkel Senjata & Forge', 'building');
}

/** 14. structure.trade_post — Twin-bay field supply market with draped canvas awnings & crates. */
function makeTradePost(): P {
  const k = new HaloKit();
  // Packed dirt / concrete gravel base pad
  k.box('market', 0, 0.18, 0, 10.2, 0.36, 8.0, PAL.concrete, { bevel: 0.06, roughness: 0.88 });
  // Twin open-air timber & steel market stalls side-by-side
  for (const [sx, awnColor] of [[-2.5, PAL.canvas], [2.5, PAL.khaki]] as const) {
    // 4 corner vertical steel support posts
    for (const px of [-1.85, 1.85]) {
      for (const pz of [-2.4, 2.4]) {
        k.cyl('market', sx + px, 0.36, pz, 0.14, 0.12, pz > 0 ? 3.55 : 4.25, PAL.wood, { radialSegments: 8 });
      }
    }
    // Sloped draped canvas awning roof (polyExtrude along X)
    const roofProf: Vec2[] = [[0.0, -2.9], [0.85, 0.0], [0.0, 2.9]];
    k.polyExtrude('market', roofProf, 4.4, awnColor, { axis: 'x', pos: [sx, 3.85, 0], roughness: 0.88, texture: { kind: 'fabric', scale: 1.5, strength: 0.65, bump: 0.72 } });
    // Ridge beam & scalloped front canopy lip
    k.box('market', sx, 4.72, 0, 4.5, 0.18, 0.24, PAL.woodLo, { bevel: 0.02 });
    k.box('market', sx, 3.72, 2.85, 4.35, 0.34, 0.14, shade(awnColor, -0.14), { bevel: 0.02 });
    // Counter table with ammo cases & lanterns
    k.box('market', sx, 1.05, 1.2, 3.4, 1.35, 1.1, PAL.wood, { bevel: 0.04, roughness: 0.82 });
    k.box('market', sx, 1.76, 1.2, 3.55, 0.14, 1.25, PAL.woodLo, { bevel: 0.02 });
    k.supplyCrate('market', sx - 0.8, 1.82, 1.2, 0.85, 0.52, 0.65, PAL.crate);
    k.supplyCrate('market', sx + 0.7, 1.82, 1.2, 0.78, 0.48, 0.62, PAL.oliveDark);
    // Warm hanging stall lantern
    k.ell('market', sx, 3.42, 2.2, 0.18, 0.24, 0.18, PAL.amberHot, { emissive: true, emissiveIntensity: 1.5, radialSegs: 8, heightSegs: 5 });
    // Rear pallet stacks
    k.supplyCrate('market', sx - 0.9, 0.36, -1.2, 1.45, 1.1, 1.3, PAL.crate);
    k.supplyCrate('market', sx + 0.8, 0.36, -1.2, 1.35, 0.95, 1.2, PAL.khaki);
  }
  k.fuelDrum('market', 0, 0.36, 2.2, 0.34, 0.92, PAL.unscBlue);
  k.fuelDrum('market', 0, 0.36, -1.8, 0.34, 0.92, PAL.olive);
  // Small overhead connecting sign bar
  k.box('market', 0, 3.65, 2.6, 1.8, 0.28, 0.18, PAL.steelLo, { bevel: 0.02, metalness: 0.55 });
  k.beacon('market', 0, 3.8, 2.6, 0.14, PAL.cyan);
  return buildStatic(k, 'sm_structure_trade_post', 'structure.trade_post', 'Pos Logistik & Dagang', 'building');
}

/** 15. structure.forward_post — Field command tent with sandbags, radar dish & UNSC flag! */
function makeForwardPost(): P {
  const k = new HaloKit();
  // Packed concrete & earth camp base pad
  k.box('camp', 0, 0.22, 0, 11.0, 0.44, 9.2, PAL.concreteLo, { bevel: 0.08, roughness: 0.88 });
  // Pitched olive command field tent (main body + slopedRoofX!)
  k.box('camp', -0.6, 1.95, -0.4, 7.6, 3.0, 6.2, PAL.canvasLo, { bevel: 0.08, roughness: 0.88, texture: { kind: 'fabric', scale: 1.6, strength: 0.62, bump: 0.7 } });
  k.slopedRoofX('camp', -0.6, 3.4, -0.4, 8.2, 6.8, 2.45, PAL.canvas, { cap: PAL.steelLo, overhang: 0.45, texture: { kind: 'fabric', scale: 1.6, strength: 0.65, bump: 0.78 } });
  // Guy rope tension struts anchoring tent corners to pad
  for (const sx of [-4.6, 3.4]) {
    for (const sz of [-3.8, 3.0]) {
      k.cylBetween('camp', sx, 3.35, sz, sx + (sx > 0 ? 0.65 : -0.65), 0.44, sz + (sz > 0 ? 0.65 : -0.65), 0.05, 0.04, PAL.steelLo, { radialSegments: 5 });
    }
  }
  // Open front command doorway revealing cyan tactical hologram console!
  k.pbox('camp', -0.6, 1.75, 2.75, 2.6, 2.45, 0.16, PAL.suitLo);
  k.box('camp', -0.6, 1.05, 2.85, 1.5, 0.62, 0.48, PAL.steelLo, { bevel: 0.03, metalness: 0.6 });
  k.pbox('camp', -0.6, 1.52, 2.85, 1.15, 0.48, 0.08, PAL.cyan, { emissive: true, emissiveIntensity: 1.45 });
  // Sandbag perimeter corners guarding front entrance
  k.sandbagRowX('camp', -4.8, -1.8, 0.44, 3.65, 4, 0.68, 0.34);
  k.sandbagRowX('camp',  0.9,  3.8, 0.44, 3.65, 4, 0.68, 0.34);
  // Tactical satellite radar dish mast next to tent
  k.radarDish('camp', 3.6, 0.44, -2.0, 1.25, 3.8, 0.5, 0.58);
  // Supply crates beside camp
  k.supplyCrate('camp', 3.6, 0.44, 1.2, 1.5, 1.0, 1.2, PAL.crate);
  k.fuelDrum('camp', -4.4, 0.44, 1.8, 0.34, 0.92, PAL.olive);
  // Tall UNSC flag pole
  k.unscFlag('flag', -3.6, 0.44, -2.8, 8.6, 2.2, 1.3);
  return buildStatic(k, 'sm_structure_forward_post', 'structure.forward_post', 'Pos Komando Depan', 'building', true);
}

export function buildAllStructures(): P[] {
  return [
    makeWallH(),
    makeWallV(),
    makeWallCorner(),
    makeBarricade(),
    makeMainGate(),
    makeDefenseTower(),
    makeBridge(),
    makeResourceField(),
    makeCommandHQ(),
    makeQuarters(),
    makeBarracks(),
    makeSupplyDepot(),
    makeWorkshop(),
    makeTradePost(),
    makeForwardPost(),
  ];
}
