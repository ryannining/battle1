/** Kerajaan Samurai — siege artillery (heavy mortar + field cannon). */
import { SamuraiKit, PAL, TEX } from './kit.ts';
import { polyRect, polyCircle } from '../v4/kit.ts';
import { siegeAnims } from './rig.ts';

type O = Record<string, any>;

// ---------- siege.heavy_artillery: Artileri Berat (elevated stone-throwing mortar) ----------
export function buildHeavyArtillery(): O {
  const k = new SamuraiKit(201);
  const wood = PAL.wood, woodDark = PAL.woodDark;
  // chassis: heavy timber frame (root)
  // longitudinal beams
  for (const sx of [-1, 1]) {
    k.box('chassis', sx * 0.95, 0.92, -0.25, 0.3, 0.34, 4.9, wood, { bevel: 0.05, texture: TEX.wood, roughness: 0.75 });
    k.box('chassis', sx * 0.95, 0.88, -0.25, 0.36, 0.1, 4.7, woodDark, { bevel: 0.03, roughness: 0.8 });
  }
  // cross beams / deck
  for (const z of [-2.2, -1.1, 0.1, 1.3, 2.2]) {
    k.box('chassis', 0, 0.96, z, 2.5, 0.24, 0.3, woodDark, { bevel: 0.04, texture: TEX.woodFine, roughness: 0.78 });
  }
  for (let i = 0; i < 5; i++) {
    k.box('chassis', 0, 1.1, -0.9 + i * 0.62, 1.9, 0.12, 0.56, wood, { bevel: 0.025, texture: TEX.wood, roughness: 0.75 });
  }
  // iron corner straps + gold rivets
  for (const sx of [-1, 1]) for (const z of [-2.3, 1.4]) {
    k.box('chassis', sx * 0.95, 0.95, z, 0.38, 0.4, 0.18, PAL.iron, { bevel: 0.03, metalness: 0.6, roughness: 0.45 });
    k.ell('chassis', sx * 1.15, 1.02, z, 0.05, 0.05, 0.05, PAL.gold, { radialSegs: 6, heightSegs: 4, metalness: 0.7, roughness: 0.3 });
  }
  // counterweight / stone ammunition pile at -Z
  k.box('chassis', 0, 1.4, -1.95, 1.9, 0.6, 0.9, woodDark, { bevel: 0.05, texture: TEX.wood, roughness: 0.78 });
  for (const [x, y, z, r] of [[-0.55, 1.85, -2.05, 0.27], [0.1, 1.95, -1.85, 0.3], [0.62, 1.82, -2.12, 0.24], [-0.15, 2.05, -2.15, 0.2]] as const) {
    const rock = Array.from({ length: 7 }, (_, i) => {
      const a = (i / 7) * Math.PI * 2;
      const rr = r * (0.86 + ((i * 37) % 10) / 55);
      return [Math.cos(a) * rr, Math.sin(a) * rr * 0.86] as [number, number];
    });
    k.polyExtrude('chassis', rock, r * 1.5, PAL.stone, { axis: 'z', pos: [x, y, z], texture: TEX.stoneFine, roughness: 0.9 });
  }
  // rear trail spade
  k.box('chassis', 0, 0.86, -2.66, 2.2, 0.3, 0.24, PAL.iron, { bevel: 0.04, metalness: 0.55, roughness: 0.5, rot: [0.3, 0, 0] });

  // big wheels
  for (const sx of [1, -1] as const) {
    const part = sx > 0 ? 'wheelL' : 'wheelR';
    k.wheel(part, sx * 1.55, 0.82, 0.35, 0.82, 0.34, woodDark, PAL.gold);
    // iron rim band
    k.torus(part, sx * 1.55, 0.82, 0.35, 0.8, 0.045, PAL.iron, { rot: [0, 0, Math.PI / 2], metalness: 0.65, roughness: 0.42 });
    // front small wheel pair
    k.cylBetween(part, sx * 1.5, 0.42, -1.65, sx * 1.76, 0.42, -1.65, 0.42, 0.42, woodDark, { radialSegments: 12, roughness: 0.75, texture: TEX.woodFine });
    k.cylBetween(part, sx * 1.48, 0.42, -1.65, sx * 1.78, 0.42, -1.65, 0.18, 0.18, PAL.gold, { radialSegments: 10, metalness: 0.65, roughness: 0.35 });
  }
  // axle
  k.cylBetween('chassis', -1.5, 0.82, 0.35, 1.5, 0.82, 0.35, 0.14, 0.14, woodDark, { radialSegments: 8 });
  k.cylBetween('chassis', -1.5, 0.42, -1.65, 1.5, 0.42, -1.65, 0.11, 0.11, woodDark, { radialSegments: 8 });

  // turret: A-frame elevation mount
  for (const sx of [-1, 1]) {
    k.polySweep('turret', polyRect(1, 1, 0.1, 2), [
      { x: sx * 0.82, y: 1.1, z: 0.7, sx: 0.2, sy: 0.16 },
      { x: sx * 0.78, y: 1.9, z: 0.15, sx: 0.22, sy: 0.18 },
      { x: sx * 0.82, y: 2.5, z: 0.42, sx: 0.16, sy: 0.14 },
    ], wood, { texture: TEX.woodFine, roughness: 0.75 });
    k.cylBetween('turret', sx * 0.7, 1.92, 0.22, sx * 1.0, 1.92, 0.22, 0.2, 0.2, PAL.iron, { radialSegments: 10, metalness: 0.65, roughness: 0.42 });
  }
  k.box('turret', 0, 1.95, 1.0, 1.9, 0.18, 0.2, woodDark, { bevel: 0.03, roughness: 0.78 });
  k.box('turret', 0, 1.2, 0.72, 1.9, 0.16, 0.22, woodDark, { bevel: 0.03, roughness: 0.78 });

  // gun barrel: elevated mortar tube pointing +Z, mass at -Z (breech)
  const bx0 = 0, by0 = 1.55, bz0 = -0.5;
  const bx1 = 0, by1 = 4.25, bz1 = 1.95;
  k.cylBetween('gunBarrel', bx0, by0, bz0, bx1, by1, bz1, 0.52, 0.38, PAL.iron, { radialSegments: 12, metalness: 0.65, roughness: 0.42, texture: { kind: 'metal_panel', scale: 0.8, strength: 0.3, bump: 0.35 } });
  // breech dome (heavy mass, -Z/back)
  k.ell('gunBarrel', bx0, by0 - 0.12, bz0 - 0.1, 0.5, 0.52, 0.48, PAL.ironLo, { radialSegs: 10, heightSegs: 6, metalness: 0.6, roughness: 0.45 });
  // reinforcing bands along barrel
  const dir = [bx1 - bx0, by1 - by0, bz1 - bz0];
  const len = Math.hypot(dir[0], dir[1], dir[2]);
  const ux = dir[0] / len, uy = dir[1] / len, uz = dir[2] / len;
  const pitch = Math.acos(uy);
  for (const t of [0.12, 0.34, 0.58, 0.82, 0.98]) {
    const px = bx0 + dir[0] * t, py = by0 + dir[1] * t, pz = bz0 + dir[2] * t;
    const rr = 0.52 + (0.38 - 0.52) * t + 0.06;
    k.torus('gunBarrel', px, py, pz, rr, 0.055, t === 0.98 || t === 0.12 ? PAL.gold : PAL.ironLo, { rot: [pitch, 0, 0], metalness: 0.65, roughness: 0.4 });
  }
  // muzzle mouth (dark bore + gold lip)
  k.cylBetween('gunBarrel', bx1 - uz * 0.02, by1 - uy * 0.02, bz1 - uz * 0.02, bx1 + uz * 0.1, by1 + uy * 0.1, bz1 + uz * 0.1, 0.44, 0.46, PAL.gold, { radialSegments: 12, metalness: 0.7, roughness: 0.35 });
  k.cylBetween('gunBarrel', bx1 + uz * 0.04, by1 + uy * 0.04, bz1 + uz * 0.04, bx1 + uz * 0.12, by1 + uy * 0.12, bz1 + uz * 0.12, 0.22, 0.22, '#17181b', { radialSegments: 10, roughness: 0.95 });
  // rope lashings around barrel cradle
  for (const sx of [-0.4, 0.4]) k.torus('gunBarrel', sx, 1.95, 0.95, 0.5, 0.04, PAL.clothDark, { rot: [pitch, 0, 0], roughness: 0.9 });

  // muzzle flash in front of the mouth (firing frame only)
  k.ell('muzzleFlash', bx1 + uz * 0.55, by1 + uy * 0.55, bz1 + uz * 0.55, 0.4, 0.4, 0.5, PAL.fire, { emissive: true, emissiveIntensity: 2.3, radialSegs: 10, heightSegs: 6 });
  k.raw('muzzleFlash', 'cone', { x0: bx1 + uz * 0.6, y0: by1 + uy * 0.6, z0: bz1 + uz * 0.6, x1: bx1 + ux * 1.1, y1: by1 + uy * 1.1, z1: bz1 + uz * 1.1, rBot: 0.42, rTop: 0.05, radialSegments: 8 }, PAL.ember, { emissive: true, emissiveIntensity: 2.1 });

  // crew platform rail + banner
  k.banner('banner' as any, -1.5, 1.0, -1.4, 1.9, 0.5, 0.9, PAL.lacquerHi, { mon: PAL.gold, dir: 1 });

  return k.finish('siege.heavy_artillery', 'siege.heavy_artillery', 'Artileri Berat', 'siege', 'vehicle_wheeled', {
    combatKind: 'rifle',
    partParents: {
      chassis: null, wheelL: 'chassis', wheelR: 'chassis', turret: 'chassis', gunBarrel: 'turret',
      muzzleFlash: 'gunBarrel', banner: 'chassis',
    },
    bones: {
      chassis: { parent: null, pivot: [0, 0.95, 0] },
      wheelL: { parent: 'chassis', pivot: [1.55, 0.82, 0.35] },
      wheelR: { parent: 'chassis', pivot: [-1.55, 0.82, 0.35] },
      turret: { parent: 'chassis', pivot: [0, 1.92, 0.22] },
      gunBarrel: { parent: 'turret', pivot: [0, 1.92, 0.22] },
      muzzleFlash: { parent: 'gunBarrel', pivot: [bx1 + uz * 0.55, by1 + uy * 0.55, bz1 + uz * 0.55] },
      banner: { parent: 'chassis', pivot: [-1.5, 1.0, -1.4] },
    },
    animations: [],
    customAnimations: siegeAnims({ turret: true, flash: true }),
  });
}

// ---------- siege.direct_artillery: Artileri Lurus (field cannon) ----------
export function buildDirectArtillery(): O {
  const k = new SamuraiKit(202);
  const wood = PAL.wood, woodDark = PAL.woodDark;
  // carriage cheeks
  for (const sx of [-1, 1]) {
    k.polyExtrude('chassis', [[-1.75, 0.82], [1.25, 0.82], [1.05, 1.32], [-1.45, 1.32]], 0.22, wood, {
      axis: 'x', pos: [sx * 0.72, 0.97, 0], texture: TEX.wood, roughness: 0.74,
    });
    // iron cheek straps
    k.box('chassis', sx * 0.76, 1.24, 0.55, 0.16, 0.08, 0.75, PAL.iron, { bevel: 0.02, metalness: 0.6, roughness: 0.45 });
    k.ell('chassis', sx * 0.85, 1.24, 0.2, 0.05, 0.05, 0.05, PAL.gold, { metalness: 0.7, roughness: 0.3 });
    // trail beams to -Z (mass at the back)
    k.box('chassis', sx * 0.6, 0.86, -1.75, 0.28, 0.28, 2.1, wood, { bevel: 0.04, texture: TEX.wood, roughness: 0.75, rot: [0.09, 0, 0] });
    k.box('chassis', sx * 0.6, 0.68, -2.5, 0.32, 0.42, 0.2, PAL.iron, { bevel: 0.03, metalness: 0.55, roughness: 0.5, rot: [0.5, 0, 0] });
  }
  // cross axles & transoms
  for (const z of [-0.35, 0.75, -2.1]) {
    k.box('chassis', 0, 0.88, z, 1.75, 0.22, 0.24, woodDark, { bevel: 0.03, texture: TEX.woodFine, roughness: 0.78 });
  }
  k.cylBetween('chassis', -1.42, 0.75, 0.1, 1.42, 0.75, 0.1, 0.13, 0.13, woodDark, { radialSegments: 8 });
  // ammo chest + cannonball pile at -Z
  k.box('chassis', 0, 0.94, -1.35, 1.05, 0.56, 0.72, woodDark, { bevel: 0.05, texture: TEX.wood, roughness: 0.78 });
  k.box('chassis', 0, 1.24, -1.35, 1.1, 0.08, 0.78, PAL.iron, { bevel: 0.02, metalness: 0.55, roughness: 0.45 });
  for (const [x, y, z] of [[-0.28, 1.02, -1.9], [0.16, 1.0, -2.0], [0.44, 1.04, -1.82]] as const) {
    k.ell('chassis', x, y, z, 0.14, 0.14, 0.14, '#2c2f34', { radialSegs: 9, heightSegs: 6, metalness: 0.55, roughness: 0.45 });
  }

  // big spoked wheels
  for (const sx of [1, -1] as const) {
    const part = sx > 0 ? 'wheelL' : 'wheelR';
    k.wheel(part, sx * 1.5, 0.76, 0.1, 0.76, 0.28, woodDark, PAL.gold);
    k.torus(part, sx * 1.5, 0.76, 0.1, 0.74, 0.045, PAL.iron, { rot: [0, 0, Math.PI / 2], metalness: 0.65, roughness: 0.42 });
  }

  // barrel: straight +Z, breech at -Z
  const gx = 0, gy = 1.52;
  k.cylBetween('gunBarrel', gx, gy, -1.05, gx, gy + 0.02, 2.15, 0.3, 0.2, '#5b5140', { radialSegments: 12, metalness: 0.68, roughness: 0.4, texture: { kind: 'metal_panel', scale: 0.8, strength: 0.3, bump: 0.35 } });
  // breech knob (cascabel)
  k.ell('gunBarrel', gx, gy - 0.02, -1.22, 0.17, 0.2, 0.2, PAL.ironLo, { radialSegs: 9, heightSegs: 5, metalness: 0.6, roughness: 0.45 });
  for (const z of [-0.85, -0.4, 0.35, 1.15, 1.75]) {
    const t = (z + 1.05) / 3.2;
    k.torus('gunBarrel', gx, gy + 0.02 * t, z, 0.31 - t * 0.11 + 0.03, 0.04, z < 0 || z > 1.6 ? PAL.gold : PAL.ironLo, { rot: [Math.PI / 2, 0, 0], metalness: 0.68, roughness: 0.38 });
  }
  // muzzle ring + dark bore
  k.cylBetween('gunBarrel', gx, gy + 0.02, 2.1, gx, gy + 0.02, 2.24, 0.26, 0.28, PAL.gold, { radialSegments: 12, metalness: 0.72, roughness: 0.34 });
  k.cylBetween('gunBarrel', gx, gy + 0.02, 2.2, gx, gy + 0.02, 2.27, 0.14, 0.14, '#17181b', { radialSegments: 10, roughness: 0.95 });
  // trunnion caps
  for (const sx of [-0.7, 0.7]) k.cylBetween('gunBarrel', sx * 1.02, gy, 0.35, sx * 1.16, gy, 0.35, 0.16, 0.16, PAL.gold, { radialSegments: 10, metalness: 0.7, roughness: 0.35 });

  // muzzle flash
  k.ell('muzzleFlash', gx, gy + 0.02, 2.5, 0.3, 0.3, 0.42, PAL.fire, { emissive: true, emissiveIntensity: 2.4, radialSegs: 10, heightSegs: 6 });
  k.raw('muzzleFlash', 'cone', { x0: gx, y0: gy + 0.02, z0: 2.62, x1: gx, y1: gy + 0.02, z1: 3.2, rBot: 0.3, rTop: 0.04, radialSegments: 8 }, PAL.ember, { emissive: true, emissiveIntensity: 2.2 });
  // ramrod mounted under the barrel
  k.cylBetween('chassis', 0.95, 0.96, -1.2, 0.95, 0.96, 1.15, 0.04, 0.04, PAL.woodHi, { radialSegments: 6 });
  k.ell('chassis', 0.95, 0.96, 1.22, 0.07, 0.07, 0.12, PAL.gold, { metalness: 0.6 });
  // banner on trail
  k.banner('banner' as any, -0.72, 0.7, -1.85, 1.55, 0.42, 0.72, PAL.lacquerHi, { mon: PAL.gold, dir: 1 });

  return k.finish('siege.direct_artillery', 'siege.direct_artillery', 'Artileri Lurus', 'siege', 'vehicle_wheeled', {
    combatKind: 'rifle',
    partParents: {
      chassis: null, wheelL: 'chassis', wheelR: 'chassis', gunBarrel: 'chassis',
      muzzleFlash: 'gunBarrel', banner: 'chassis',
    },
    bones: {
      chassis: { parent: null, pivot: [0, 0.95, 0] },
      wheelL: { parent: 'chassis', pivot: [1.5, 0.76, 0.1] },
      wheelR: { parent: 'chassis', pivot: [-1.5, 0.76, 0.1] },
      gunBarrel: { parent: 'chassis', pivot: [0, 1.52, 0.35] },
      muzzleFlash: { parent: 'gunBarrel', pivot: [0, 1.54, 2.5] },
      banner: { parent: 'chassis', pivot: [-0.72, 0.7, -1.85] },
    },
    animations: [],
    customAnimations: siegeAnims({ turret: false, flash: true }),
  });
}
