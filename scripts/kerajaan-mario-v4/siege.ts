/**
 * Kerajaan Mario — siege.heavy_artillery & siege.direct_artillery.
 * Heavy: Bowser-shell tank cannon, high elevation +Z, treads, ammo at -Z.
 * Direct: green warp-pipe cannon on wooden carriage, straight +Z barrel.
 */
import { MK, PAL, simpleClip, shade } from './kit.ts';
import { fitAndGround, CONTRACT_TARGET_M } from '../v4/contract.ts';
import { P } from '../v4/kit.ts';

function baseParents(): Record<string, string | null> {
  return { chassis: null, barrel: 'chassis', trackL: 'chassis', trackR: 'chassis', wheelL: 'chassis', wheelR: 'chassis', ammo: 'chassis', shell: 'chassis' };
}

export function buildSiege(themeId: string): P[] {
  const aid = (reg: string) => `${themeId}_${reg.replace(/\./g, '_')}`;
  const out: P[] = [];

  // ---- Heavy artillery (Bowser shell cannon tank) ----
  {
    const k = new MK();
    // treads: left + mirrored right
    k.trackPod('trackL', 1.5, 0.78, 0.15, 4.1, 1.35, 0.72, PAL.dark, { wheels: 5, hub: PAL.gold });
    k.mirrorLast(6, 'x');
    // hull
    k.loftHull('chassis', [
      { z: -2.3, y: 0.95, w: 2.1, h: 0.9 },
      { z: -1.1, y: 1.05, w: 2.7, h: 1.2 },
      { z: 0.7, y: 1.05, w: 2.6, h: 1.2 },
      { z: 2.2, y: 0.95, w: 1.7, h: 0.75 },
    ], PAL.stoneDark, { cornerRadius: 0.22, roughness: 0.55, metalness: 0.35 });
    // green Bowser shell dome on the hull
    k.polyLathe('chassis', 0, -0.2, [[1.55, 0], [1.62, 0.35], [1.45, 0.95], [1.05, 1.5], [0.45, 1.85], [0.05, 1.95]], PAL.green, { y0: 1.55, radialSegments: 16, roughness: 0.55, metalness: 0.15 });
    k.polyLathe('chassis', 0, -0.2, [[1.68, 0], [1.72, 0.18], [1.62, 0.34]], PAL.cream, { y0: 1.52, radialSegments: 16, roughness: 0.6 });
    // spikes around shell
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const rr = 1.32;
      k.cylBetween('chassis', Math.cos(a) * rr, 2.6, -0.2 + Math.sin(a) * rr, Math.cos(a) * (rr + 0.42), 3.0, -0.2 + Math.sin(a) * (rr + 0.42), 0.22, 0.04, PAL.cream, { radialSegments: 6, roughness: 0.5 });
    }
    // elevated big barrel (part 'barrel'): from -Z/back up to +Z/front
    k.cylBetween('barrel', 0, 3.0, -0.9, 0, 4.35, 2.55, 0.66, 0.58, PAL.greenDark, { radialSegments: 14, roughness: 0.5, metalness: 0.35 });
    k.cylBetween('barrel', 0, 4.32, 2.4, 0, 4.42, 2.78, 0.78, 0.74, PAL.stone, { radialSegments: 14, roughness: 0.45, metalness: 0.45 });
    k.cylBetween('barrel', 0, 4.43, 2.78, 0, 4.44, 2.86, 0.56, 0.56, PAL.black, { radialSegments: 12, roughness: 0.9, metalness: 0.1 });
    // band rings on barrel
    for (const t of [0.25, 0.55, 0.82]) {
      const z = -0.9 + (2.55 + 0.9) * t;
      const y = 3.0 + (4.35 - 3.0) * t;
      k.cylBetween('barrel', 0, y - 0.06, z, 0, y + 0.06, z + 0.04, 0.68 - t * 0.06, 0.68 - t * 0.06, PAL.gold, { radialSegments: 12, metalness: 0.5 });
    }
    // muzzle spikes (Bowser style)
    for (const side of [-1, 1]) {
      k.cylBetween('barrel', side * 0.7, 4.36, 2.5, side * 1.15, 4.55, 2.7, 0.16, 0.04, PAL.cream, { radialSegments: 6 });
    }
    // ammo stack of black cannonballs at -Z
    const balls: Array<[number, number, number]> = [[-0.78, 0.42, -2.55], [0, 0.42, -2.62], [0.78, 0.42, -2.55], [-0.38, 1.14, -2.58], [0.38, 1.14, -2.58], [0, 1.82, -2.58]];
    for (const [x, y, z] of balls) {
      k.ell('ammo', x, y, z, 0.42, 0.42, 0.42, PAL.black, { radialSegs: 10, heightSegs: 6, roughness: 0.6, metalness: 0.3 });
      k.ell('ammo', x - 0.14, y + 0.16, z + 0.14, 0.1, 0.07, 0.1, PAL.stone, { radialSegs: 6, heightSegs: 4, opacity: 0.6 });
    }
    // side armor plates + rivets
    for (const side of [-1, 1]) {
      k.box('chassis', side * 1.42, 1.05, 0.2, 0.18, 0.85, 3.0, PAL.green, { bevel: 0.05 });
      for (let i = 0; i < 4; i++) k.ell('chassis', side * 1.52, 1.05, -1.1 + i * 0.75, 0.09, 0.09, 0.09, PAL.gold, { metalness: 0.5, radialSegs: 6, heightSegs: 4 });
    }
    const pp = baseParents();
    const customAnimations = [
      simpleClip('rest', 1.8, true, [
        { t: 0.0, rootPos: [0, 0, 0], parts: { chassis: [0, 0, 0], barrel: [0, 0, 0] } },
        { t: 0.33, rootPos: [0, 0.02, 0], parts: { chassis: [0.005, 0, 0], barrel: [0.01, 0, 0] } },
        { t: 0.67, rootPos: [0, 0.01, 0], parts: { chassis: [0, 0, 0], barrel: [0, 0, 0] } },
        { t: 1.0, rootPos: [0, 0.015, 0], parts: { chassis: [-0.004, 0, 0], barrel: [-0.008, 0, 0] } },
      ]),
      simpleClip('move', 1.0, true, [
        { t: 0.0, rootPos: [0, 0.02, 0], parts: { chassis: [0.025, 0, 0.02], barrel: [-0.02, 0, 0] } },
        { t: 0.33, rootPos: [0, 0.07, 0], parts: { chassis: [0.0, 0, 0], barrel: [0.01, 0, 0] } },
        { t: 0.67, rootPos: [0, 0.02, 0], parts: { chassis: [-0.025, 0, -0.02], barrel: [-0.02, 0, 0] } },
        { t: 1.0, rootPos: [0, 0.07, 0], parts: { chassis: [0.0, 0, 0], barrel: [0.01, 0, 0] } },
      ]),
      simpleClip('attack', 1.1, false, [
        { t: 0.0, rootPos: [0, 0, 0], parts: { chassis: [0.01, 0, 0], barrel: [0.02, 0, 0] } },
        { t: 0.33, rootPos: [0, 0, 0.06], parts: { chassis: [-0.05, 0, 0], barrel: [0.08, 0, 0] } },
        { t: 0.67, rootPos: [0, 0.02, -0.38], parts: { chassis: [0.07, 0, 0], barrel: [-0.14, 0, 0] } },
        { t: 1.0, rootPos: [0, 0.01, -0.16], parts: { chassis: [0.03, 0, 0], barrel: [-0.06, 0, 0] } },
      ]),
    ];
    const asset: P = k.finish(aid('siege.heavy_artillery'), 'siege.heavy_artillery', 'Artileri Berat (Cangkang Bowser)', 'siege', 'vehicle_wheeled', {
      combatKind: 'rifle', partParents: pp, bones: {}, animations: [], customAnimations,
    });
    fitAndGround(asset, CONTRACT_TARGET_M['siege.heavy_artillery']);
    out.push(asset);
  }

  // ---- Direct artillery (green pipe cannon on wooden carriage) ----
  {
    const k = new MK();
    // wooden carriage frame
    k.loftHull('chassis', [
      { z: -1.6, y: 0.82, w: 1.5, h: 0.6 },
      { z: -0.2, y: 0.86, w: 2.0, h: 0.72 },
      { z: 1.2, y: 0.82, w: 1.7, h: 0.56 },
      { z: 1.9, y: 0.74, w: 1.0, h: 0.34 },
    ], PAL.wood, { cornerRadius: 0.18, roughness: 0.72, metalness: 0.08 });
    k.box('chassis', 0, 0.62, 0, 2.2, 0.22, 3.4, PAL.woodDark, { bevel: 0.05 });
    // wheels (needs to be separate L/R parts)
    k.wheel('wheelL', 1.26, 0.68, 0.1, 0.68, 0.3, PAL.woodDark, PAL.gold, { roughness: 0.7 });
    k.mirrorLast(4, 'x');
    // small front wheels? keep two big carriage wheels
    // green pipe cannon barrel along +Z
    const y = 1.42;
    k.cylBetween('barrel', 0, y, -1.05, 0, y, 2.25, 0.62, 0.62, PAL.green, { radialSegments: 14, roughness: 0.48, metalness: 0.28 });
    k.cylBetween('barrel', 0, y, 2.15, 0, y, 2.62, 0.76, 0.76, PAL.green, { radialSegments: 14, roughness: 0.44, metalness: 0.3 });
    k.cylBetween('barrel', 0, y, -1.28, 0, y, -1.02, 0.72, 0.72, PAL.greenLight, { radialSegments: 14, roughness: 0.44, metalness: 0.3 });
    k.cylBetween('barrel', 0, y, 2.62, 0, y, 2.66, 0.52, 0.52, PAL.brownDark, { radialSegments: 12, roughness: 0.9 });
    // hoops
    for (const z of [-0.55, 0.55, 1.55]) {
      k.cylBetween('barrel', 0, y - 0.06, z, 0, y + 0.06, z + 0.04, 0.68, 0.68, PAL.gold, { radialSegments: 12, metalness: 0.5, roughness: 0.4 });
    }
    // trunnion supports
    for (const side of [-1, 1]) {
      k.box('chassis', side * 0.86, 1.14, 0.2, 0.24, 0.72, 0.7, PAL.woodDark, { bevel: 0.04 });
      k.ell('chassis', side * 0.98, y, 0.2, 0.14, 0.14, 0.14, PAL.gold, { metalness: 0.5, radialSegs: 8, heightSegs: 5 });
    }
    // ammo crate + cannonballs at -Z
    k.box('ammo', 0, 0.62, -1.75, 1.2, 0.8, 0.7, PAL.woodDark, { bevel: 0.05 });
    k.pbox('ammo', 0, 0.62, -2.11, 1.2, 0.14, 0.05, PAL.gold);
    const balls: Array<[number, number]> = [[-0.28, -1.86], [0.28, -1.86], [0, -1.62]];
    for (const [x, z] of balls) k.ell('ammo', x, 1.16, z, 0.28, 0.28, 0.28, PAL.black, { radialSegs: 8, heightSegs: 5, roughness: 0.6, metalness: 0.3 });
    const pp = baseParents();
    const customAnimations = [
      simpleClip('rest', 1.8, true, [
        { t: 0.0, rootPos: [0, 0, 0], parts: { chassis: [0, 0, 0], barrel: [0, 0, 0] } },
        { t: 0.33, rootPos: [0, 0.015, 0], parts: { chassis: [0.004, 0, 0], barrel: [0.008, 0, 0] } },
        { t: 0.67, rootPos: [0, 0.01, 0], parts: { chassis: [0, 0, 0], barrel: [0, 0, 0] } },
        { t: 1.0, rootPos: [0, 0.012, 0], parts: { chassis: [-0.003, 0, 0], barrel: [-0.006, 0, 0] } },
      ]),
      simpleClip('move', 0.9, true, [
        { t: 0.0, rootPos: [0, 0.015, 0], parts: { chassis: [0.03, 0, 0.02], barrel: [-0.02, 0, 0], wheelL: [0, 0, 0.2], wheelR: [0, 0, 0.2] } },
        { t: 0.33, rootPos: [0, 0.06, 0], parts: { chassis: [0, 0, 0], barrel: [0.01, 0, 0], wheelL: [0, 0, 0], wheelR: [0, 0, 0] } },
        { t: 0.67, rootPos: [0, 0.015, 0], parts: { chassis: [-0.03, 0, -0.02], barrel: [-0.02, 0, 0], wheelL: [0, 0, -0.2], wheelR: [0, 0, -0.2] } },
        { t: 1.0, rootPos: [0, 0.06, 0], parts: { chassis: [0, 0, 0], barrel: [0.01, 0, 0], wheelL: [0, 0, 0], wheelR: [0, 0, 0] } },
      ]),
      simpleClip('attack', 0.9, false, [
        { t: 0.0, rootPos: [0, 0, 0], parts: { chassis: [0.01, 0, 0], barrel: [0.02, 0, 0] } },
        { t: 0.33, rootPos: [0, 0, 0.05], parts: { chassis: [-0.04, 0, 0], barrel: [0.06, 0, 0] } },
        { t: 0.67, rootPos: [0, 0.015, -0.32], parts: { chassis: [0.06, 0, 0], barrel: [-0.12, 0, 0] } },
        { t: 1.0, rootPos: [0, 0.008, -0.12], parts: { chassis: [0.02, 0, 0], barrel: [-0.04, 0, 0] } },
      ]),
    ];
    const asset: P = k.finish(aid('siege.direct_artillery'), 'siege.direct_artillery', 'Artileri Lurus (Meriam Pipa)', 'siege', 'vehicle_wheeled', {
      combatKind: 'rifle', partParents: pp, bones: {}, animations: [], customAnimations,
    });
    fitAndGround(asset, CONTRACT_TARGET_M['siege.direct_artillery']);
    out.push(asset);
  }

  return out;
}
