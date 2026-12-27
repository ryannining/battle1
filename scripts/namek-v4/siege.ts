/**
 * Kerajaan Namek — Artileri Berat (energy siege cannon) & Artileri Lurus (long lance cannon).
 * Muzzle/barrel selalu ke +Z; massa amunisi di -Z.
 */
import { NamekKit, C, type P } from './kit';
import { fitAndGround } from '../v4/contract';
import { shade } from '../v4/kit';

type V3 = [number, number, number];

function kf(t: number, rootPos: V3, parts: Record<string, V3>) {
  return { t, rootPos, parts };
}

export function buildHeavyArtillery(): P {
  const k = new NamekKit();

  // ---- Chassis hull ----
  k.box('chassis', 0, 1.05, 0.0, 2.30, 0.75, 3.30, C.armor, { bevel: 0.12, topColor: shade(C.armor, 0.14), botColor: C.armorLo });
  k.box('chassis', 0, 1.08, 1.42, 2.10, 0.62, 0.72, C.cream, { bevel: 0.10, topColor: C.creamHi, botColor: C.creamLo });
  k.box('chassis', 0, 0.86, 1.84, 1.70, 0.34, 0.22, C.gold, { bevel: 0.05, metalness: 0.5, roughness: 0.4 });
  k.crestZ('chassis', 0, 1.16, 1.80, 0.20);
  // purple side skirts + teal energy stripe
  for (const sx of [-1, 1]) {
    k.box('chassis', sx * 1.14, 0.98, 0.0, 0.12, 0.52, 2.70, C.purple, { bevel: 0.04 });
    k.pbox('chassis', sx * 1.20, 1.02, 0.0, 0.05, 0.12, 2.30, C.teal, { emissive: true, emissiveIntensity: 0.7 });
    k.rivetsX('chassis', sx * 1.21, 0.84, -1.05, 1.05, 6, C.goldHi, 0.06);
  }
  // rear ammo / engine mass at -Z
  k.box('chassis', 0, 1.28, -1.72, 1.86, 0.96, 0.80, C.creamLo, { bevel: 0.10 });
  k.box('chassis', 0, 1.80, -1.72, 1.56, 0.20, 0.62, C.purple, { bevel: 0.06 });
  for (const sx of [-0.62, -0.22, 0.22, 0.62]) {
    k.cylBetween('chassis', sx, 1.10, -2.10, sx, 1.10, -1.98, 0.14, 0.14, C.gold, { radialSegments: 10, metalness: 0.55 });
    k.cylBetween('chassis', sx, 1.10, -2.14, sx, 1.10, -2.06, 0.10, 0.10, C.energy, { radialSegments: 10, emissive: true, emissiveIntensity: 1.8 });
  }
  // fuel tanks on rear top
  for (const sx of [-0.5, 0.5]) {
    k.cylBetween('chassis', sx, 1.94, -1.98, sx, 1.94, -1.42, 0.16, 0.16, C.teal, { radialSegments: 10, topColor: C.tealHi, botColor: C.tealLo });
    k.torus('chassis', sx, 1.94, -1.72, 0.17, 0.035, C.gold, { rot: [Math.PI / 2, 0, 0], metalness: 0.55 });
  }

  // ---- Tracks (left / right) ----
  for (const side of [-1, 1] as const) {
    const part = side > 0 ? 'trackL' : 'trackR';
    const tx = side * 1.46;
    k.box(part, tx, 0.58, 0.0, 0.62, 1.06, 3.90, C.creamLo, { bevel: 0.16, topColor: C.cream, botColor: '#6d6a5c' });
    k.box(part, tx, 0.96, 0.0, 0.44, 0.30, 3.50, C.armorLo, { bevel: 0.08 });
    // road wheels (axle along X)
    for (const z of [-1.45, -0.50, 0.45, 1.40]) {
      k.wheel(part, tx, 0.50, z, 0.44, 0.40, C.armorLo, C.gold);
    }
    // end rollers
    for (const z of [-1.92, 1.92]) {
      k.cylBetween(part, tx - 0.30, 0.70, z, tx + 0.30, 0.70, z, 0.34, 0.34, C.armorLo, { radialSegments: 12, topColor: shade(C.armorLo, 0.2), botColor: shade(C.armorLo, -0.2) });
      k.cylBetween(part, tx - 0.34, 0.70, z, tx + 0.34, 0.70, z, 0.16, 0.16, C.gold, { radialSegments: 10, metalness: 0.55 });
    }
  }

  // ---- Turret ----
  k.cyl('turret', 0, 1.42, -0.15, 0.95, 0.85, 0.42, C.cream, { radialSegments: 14, topColor: C.creamHi, botColor: C.creamLo });
  k.torus('turret', 0, 1.52, -0.15, 1.04, 0.07, C.gold, { metalness: 0.55, roughness: 0.4 });
  k.box('turret', 0, 2.06, -0.10, 1.72, 0.78, 1.52, C.armor, { bevel: 0.12, topColor: shade(C.armor, 0.16), botColor: C.armorLo });
  k.box('turret', 0, 2.62, -0.20, 1.24, 0.20, 1.04, C.cream, { bevel: 0.07, topColor: C.creamHi, botColor: C.creamLo });
  k.pbox('turret', 0, 2.12, 0.68, 0.62, 0.34, 0.06, C.gold, { metalness: 0.5 });
  k.crestZ('turret', 0, 2.14, 0.72, 0.17);
  // side turret shields + teal coils
  for (const sx of [-1, 1]) {
    k.box('turret', sx * 0.96, 2.10, -0.10, 0.14, 0.70, 1.20, C.purple, { bevel: 0.05 });
    k.cylBetween('turret', sx * 1.02, 2.10, -0.50, sx * 1.02, 2.10, 0.30, 0.13, 0.13, C.teal, { radialSegments: 10, emissive: true, emissiveIntensity: 1.0 });
  }

  // ---- Barrel (elevated high toward +Z) ----
  const b0: V3 = [0, 2.28, -0.35];
  const b1: V3 = [0, 4.10, 2.35];
  k.cylBetween('barrel', b0[0], b0[1], b0[2], b1[0], b1[1], b1[2], 0.46, 0.30, C.steelLo, { radialSegments: 14, topColor: C.steel, botColor: C.dark, metalness: 0.5, roughness: 0.42 });
  // gold bands + jacket
  for (const t of [0.16, 0.42, 0.68, 0.88]) {
    const x = b0[0] + (b1[0] - b0[0]) * t;
    const y = b0[1] + (b1[1] - b0[1]) * t;
    const z = b0[2] + (b1[2] - b0[2]) * t;
    k.cylBetween('barrel', x, y, z - 0.02, x, y, z + 0.02, 0.50 - t * 0.16, 0.50 - t * 0.16, C.gold, { radialSegments: 14, metalness: 0.55, roughness: 0.4 });
  }
  // energy coils along the barrel
  for (const t of [0.30, 0.56, 0.78]) {
    const x = b0[0] + (b1[0] - b0[0]) * t;
    const y = b0[1] + (b1[1] - b0[1]) * t;
    const z = b0[2] + (b1[2] - b0[2]) * t;
    k.ell('barrel', x, y, z, 0.34, 0.34, 0.34, C.energy, { emissive: true, emissiveIntensity: 1.2, opacity: 0.85, radialSegs: 12, heightSegs: 6 });
  }
  // muzzle crown + orb
  k.cylBetween('barrel', b1[0], b1[1], b1[2], b1[0], b1[1] + 0.22, b1[2] + 0.38, 0.34, 0.44, C.armor, { radialSegments: 14, topColor: shade(C.armor, 0.2), botColor: C.armorLo });
  k.cylBetween('barrel', b1[0], b1[1] + 0.22, b1[2] + 0.38, b1[0], b1[1] + 0.28, b1[2] + 0.50, 0.30, 0.30, C.gold, { radialSegments: 14, metalness: 0.55 });
  k.orb('barrel', b1[0], b1[1] + 0.30, b1[2] + 0.54, 0.24, C.energy);
  k.ringZ('barrel', b1[0], b1[1] + 0.30, b1[2] + 0.58, 0.36, 0.05, C.energyHot);
  // rear breech block
  k.box('barrel', 0, 2.30, -0.52, 1.02, 0.82, 0.62, C.creamLo, { bevel: 0.08 });

  const asset = k.finish('namek_siege_heavy_artillery', 'siege.heavy_artillery', 'Artileri Berat (Kerajaan Namek)', 'siege', 'vehicle_wheeled', {
    combatKind: 'rifle',
    partParents: { chassis: null, trackL: 'chassis', trackR: 'chassis', turret: 'chassis', barrel: 'turret' },
    bones: {
      chassis: { parent: null, pivot: [0, 1.05, 0] },
      trackL: { parent: 'chassis', pivot: [1.46, 0.58, 0] },
      trackR: { parent: 'chassis', pivot: [-1.46, 0.58, 0] },
      turret: { parent: 'chassis', pivot: [0, 1.55, -0.15] },
      barrel: { parent: 'turret', pivot: [0, 2.28, -0.35] },
    },
    customAnimations: [
      {
        id: 'rest', duration: 2.0, loop: true, frames: 4,
        keyframes: [
          kf(0.0, [0, 0, 0], { chassis: [0, 0, 0], trackL: [0, 0, 0], trackR: [0, 0, 0], turret: [0, 0, 0], barrel: [0, 0, 0] }),
          kf(0.33, [0, 0.02, 0], { chassis: [0.012, 0, 0], trackL: [0, 0, 0], trackR: [0, 0, 0], turret: [0.02, 0.06, 0], barrel: [-0.03, 0, 0] }),
          kf(0.67, [0, 0.01, 0], { chassis: [-0.008, 0, 0], trackL: [0, 0, 0], trackR: [0, 0, 0], turret: [-0.01, -0.06, 0], barrel: [0.02, 0, 0] }),
          kf(1.0, [0, 0, 0], { chassis: [0, 0, 0], trackL: [0, 0, 0], trackR: [0, 0, 0], turret: [0, 0, 0], barrel: [0, 0, 0] }),
        ],
      },
      {
        id: 'move', duration: 1.1, loop: true, frames: 4,
        keyframes: [
          kf(0.0, [0, 0, 0], { chassis: [0.03, 0, 0.03], trackL: [0, 0, 0], trackR: [0, 0, 0], turret: [0.03, 0, 0], barrel: [-0.02, 0, 0] }),
          kf(0.33, [0, 0.05, 0], { chassis: [-0.02, 0, 0], trackL: [0.6, 0, 0], trackR: [0.6, 0, 0], turret: [-0.02, 0, 0], barrel: [0.03, 0, 0] }),
          kf(0.67, [0, 0, 0], { chassis: [0.03, 0, -0.03], trackL: [1.2, 0, 0], trackR: [1.2, 0, 0], turret: [0.03, 0, 0], barrel: [-0.02, 0, 0] }),
          kf(1.0, [0, 0.05, 0], { chassis: [-0.02, 0, 0], trackL: [1.8, 0, 0], trackR: [1.8, 0, 0], turret: [-0.02, 0, 0], barrel: [0.03, 0, 0] }),
        ],
      },
      {
        id: 'attack', duration: 1.05, loop: false, frames: 4,
        keyframes: [
          kf(0.0, [0, 0, 0], { chassis: [0, 0, 0], trackL: [0, 0, 0], trackR: [0, 0, 0], turret: [0, 0, 0], barrel: [0, 0, 0] }),
          kf(0.33, [0, 0.04, -0.15], { chassis: [-0.12, 0, 0.04], trackL: [0, 0, 0], trackR: [0, 0, 0], turret: [-0.16, 0, 0], barrel: [0.30, 0, 0] }),
          kf(0.67, [0, -0.06, -0.40], { chassis: [-0.32, 0, 0.10], trackL: [0, 0, 0], trackR: [0, 0, 0], turret: [-0.38, 0, 0], barrel: [0.55, 0, 0] }),
          kf(1.0, [0, 0, -0.12], { chassis: [-0.08, 0, 0.03], trackL: [0, 0, 0], trackR: [0, 0, 0], turret: [-0.10, 0, 0], barrel: [0.18, 0, 0] }),
        ],
      },
    ],
    animations: [],
  });
  fitAndGround(asset, [4.0, 5.2, 5.6]);
  return asset;
}

export function buildDirectArtillery(): P {
  const k = new NamekKit();

  // ---- Low carriage base ----
  k.box('base', 0, 0.52, -0.05, 2.30, 0.58, 2.30, C.cream, { bevel: 0.12, topColor: C.creamHi, botColor: C.creamLo });
  k.box('base', 0, 0.84, -0.10, 1.70, 0.20, 1.70, C.purple, { bevel: 0.07 });
  k.pbox('base', 0, 0.72, 1.10, 1.90, 0.16, 0.08, C.gold, { metalness: 0.5 });
  k.crestZ('base', 0, 0.54, 1.16, 0.16);
  // rear counterweight / energy cell (mass at -Z)
  k.box('base', 0, 0.72, -1.60, 1.50, 0.86, 0.86, C.creamLo, { bevel: 0.10 });
  k.cylBetween('base', 0, 1.02, -1.70, 0, 1.02, -1.10, 0.26, 0.26, C.teal, { radialSegments: 12, topColor: C.tealHi, botColor: C.tealLo });
  k.torus('base', 0, 1.02, -1.40, 0.28, 0.05, C.gold, { rot: [Math.PI / 2, 0, 0], metalness: 0.55 });
  k.cylBetween('base', 0, 1.02, -1.76, 0, 1.02, -1.70, 0.16, 0.16, C.energy, { radialSegments: 10, emissive: true, emissiveIntensity: 1.8 });
  // side outriggers
  for (const sx of [-1, 1]) {
    k.box('base', sx * 1.36, 0.42, 0.30, 0.52, 0.30, 1.10, C.armor, { bevel: 0.07 });
    k.cylBetween('base', sx * 1.44, 0.06, 0.70, sx * 1.44, 0.60, 0.70, 0.15, 0.10, C.steelLo, { radialSegments: 8 });
    k.box('base', sx * 1.44, 0.06, 0.70, 0.48, 0.12, 0.48, C.goldLo, { bevel: 0.04 });
    k.pbox('base', sx * 1.16, 0.60, 0.10, 0.08, 0.30, 1.50, C.teal, { emissive: true, emissiveIntensity: 0.8 });
  }
  // small wheels
  for (const sx of [-1, 1]) {
    k.wheel(sx > 0 ? 'wheelL' : 'wheelR', sx * 1.28, 0.42, -0.30, 0.42, 0.30, C.armorLo, C.gold);
  }

  // ---- Mount pedestal ----
  k.cyl('mount', 0, 0.86, -0.05, 0.72, 0.52, 0.44, C.creamLo, { radialSegments: 12, topColor: C.cream, botColor: C.creamLo });
  k.torus('mount', 0, 0.96, -0.05, 0.76, 0.06, C.gold, { metalness: 0.55 });
  for (const sx of [-1, 1]) {
    k.box('mount', sx * 0.46, 1.18, -0.05, 0.16, 0.56, 0.72, C.purple, { bevel: 0.05 });
    k.cylBetween('mount', sx * 0.56, 1.42, -0.05, sx * 0.74, 1.42, -0.05, 0.15, 0.15, C.gold, { radialSegments: 10, metalness: 0.55 });
  }

  // ---- Long straight barrel toward +Z ----
  k.cylBetween('barrel', 0, 1.44, -1.55, 0, 1.44, 2.60, 0.30, 0.19, C.steelLo, { radialSegments: 14, topColor: C.steel, botColor: C.dark, metalness: 0.5, roughness: 0.42 });
  k.box('barrel', 0, 1.44, -1.30, 0.74, 0.62, 0.72, C.armor, { bevel: 0.09 });
  k.crestZ('barrel', 0, 1.50, -0.94, 0.12);
  for (const t of [0.32, 0.56, 0.80]) {
    const z = -1.55 + 4.15 * t;
    const r = 0.30 - 0.11 * t;
    k.cylBetween('barrel', 0, 1.44, z - 0.03, 0, 1.44, z + 0.03, r + 0.08, r + 0.08, C.gold, { radialSegments: 14, metalness: 0.55, roughness: 0.4 });
  }
  k.cylBetween('barrel', 0, 1.44, 0.30, 0, 1.44, 0.62, 0.26, 0.26, C.teal, { radialSegments: 12, emissive: true, emissiveIntensity: 1.1 });
  k.cylBetween('barrel', 0, 1.44, 0.32, 0, 1.44, 0.36, 0.34, 0.34, C.gold, { radialSegments: 12, metalness: 0.55 });
  k.cylBetween('barrel', 0, 1.44, 0.56, 0, 1.44, 0.60, 0.34, 0.34, C.gold, { radialSegments: 12, metalness: 0.55 });
  // muzzle crown + energised spear tip
  k.cylBetween('barrel', 0, 1.44, 2.56, 0, 1.44, 2.86, 0.24, 0.34, C.armor, { radialSegments: 14, topColor: shade(C.armor, 0.2), botColor: C.armorLo });
  k.cylBetween('barrel', 0, 1.44, 2.86, 0, 1.44, 3.02, 0.22, 0.22, C.gold, { radialSegments: 14, metalness: 0.55 });
  k.orb('barrel', 0, 1.44, 3.06, 0.18, C.energy);
  k.ringZ('barrel', 0, 1.44, 3.10, 0.28, 0.045, C.energyHot);

  const asset = k.finish('namek_siege_direct_artillery', 'siege.direct_artillery', 'Artileri Lurus (Kerajaan Namek)', 'siege', 'vehicle_wheeled', {
    combatKind: 'rifle',
    partParents: { base: null, wheelL: 'base', wheelR: 'base', mount: 'base', barrel: 'mount' },
    bones: {
      base: { parent: null, pivot: [0, 0.52, 0] },
      wheelL: { parent: 'base', pivot: [1.28, 0.42, -0.30] },
      wheelR: { parent: 'base', pivot: [-1.28, 0.42, -0.30] },
      mount: { parent: 'base', pivot: [0, 0.86, -0.05] },
      barrel: { parent: 'mount', pivot: [0, 1.44, -0.05] },
    },
    customAnimations: [
      {
        id: 'rest', duration: 1.9, loop: true, frames: 4,
        keyframes: [
          kf(0.0, [0, 0, 0], { base: [0, 0, 0], wheelL: [0, 0, 0], wheelR: [0, 0, 0], mount: [0, 0, 0], barrel: [0, 0, 0] }),
          kf(0.33, [0, 0.015, 0], { base: [0.01, 0, 0], wheelL: [0, 0, 0], wheelR: [0, 0, 0], mount: [0.015, 0.04, 0], barrel: [-0.02, 0, 0] }),
          kf(0.67, [0, 0.006, 0], { base: [-0.006, 0, 0], wheelL: [0, 0, 0], wheelR: [0, 0, 0], mount: [-0.008, -0.04, 0], barrel: [0.015, 0, 0] }),
          kf(1.0, [0, 0, 0], { base: [0, 0, 0], wheelL: [0, 0, 0], wheelR: [0, 0, 0], mount: [0, 0, 0], barrel: [0, 0, 0] }),
        ],
      },
      {
        id: 'move', duration: 0.9, loop: true, frames: 4,
        keyframes: [
          kf(0.0, [0, 0, 0], { base: [0.03, 0, 0], wheelL: [0, 0, 0], wheelR: [0, 0, 0], mount: [0.02, 0, 0], barrel: [-0.015, 0, 0] }),
          kf(0.33, [0, 0.04, 0], { base: [-0.02, 0, 0], wheelL: [1.2, 0, 0], wheelR: [1.2, 0, 0], mount: [-0.02, 0, 0], barrel: [0.02, 0, 0] }),
          kf(0.67, [0, 0, 0], { base: [0.03, 0, 0], wheelL: [2.4, 0, 0], wheelR: [2.4, 0, 0], mount: [0.02, 0, 0], barrel: [-0.015, 0, 0] }),
          kf(1.0, [0, 0.04, 0], { base: [-0.02, 0, 0], wheelL: [3.6, 0, 0], wheelR: [3.6, 0, 0], mount: [-0.02, 0, 0], barrel: [0.02, 0, 0] }),
        ],
      },
      {
        id: 'attack', duration: 0.8, loop: false, frames: 4,
        keyframes: [
          kf(0.0, [0, 0, 0], { base: [0, 0, 0], wheelL: [0, 0, 0], wheelR: [0, 0, 0], mount: [0, 0, 0], barrel: [0, 0, 0] }),
          kf(0.33, [0, 0.02, -0.14], { base: [-0.08, 0, 0.05], wheelL: [0, 0, 0], wheelR: [0, 0, 0], mount: [-0.10, 0, 0], barrel: [0.14, 0, 0] }),
          kf(0.67, [0, -0.03, -0.34], { base: [-0.22, 0, 0.12], wheelL: [0, 0, 0], wheelR: [0, 0, 0], mount: [-0.26, 0, 0], barrel: [0.32, 0, 0] }),
          kf(1.0, [0, 0, -0.10], { base: [-0.06, 0, 0.04], wheelL: [0, 0, 0], wheelR: [0, 0, 0], mount: [-0.08, 0, 0], barrel: [0.10, 0, 0] }),
        ],
      },
    ],
    animations: [],
  });
  fitAndGround(asset, [4.0, 2.4, 5.0]);
  return asset;
}
