/** Steel arch bridge and low flat resource field (steam pump station). */
import { SP, SteamKit } from './kit.ts';
import { fitAndGround, CONTRACT_TARGET_M } from '../v4/contract.ts';
import { swayIdle } from './anim.ts';
import type { P, Vec2 } from '../v4/kit.ts';

export function buildBridge(): P {
  const k = new SteamKit();
  const deck: Vec2[] = [
    [-10, 2.0], [-8.2, 2.28], [-4.2, 2.46], [4.2, 2.46], [8.2, 2.28], [10, 2.0],
    [10, 1.7], [8.2, 2.0], [4.2, 2.18], [-4.2, 2.18], [-8.2, 2.0], [-10, 1.7],
  ];
  k.polyExtrude('deck', deck, 8.2, SP.ironHi, { axis: 'z', pos: [0, 0, 0], metalness: 0.5, roughness: 0.46 });
  // timber planks along the curved deck
  for (let i = 0; i < 15; i++) {
    const x = -9.2 + i * 1.31;
    const yy = 2.2 + 0.28 * (1 - Math.pow(x / 9.8, 2)) + 0.085;
    k.box('deck', x, yy, 0, 1.12, 0.1, 7.8, i % 2 ? SP.wood : SP.woodHi, { bevel: 0.025, roughness: 0.8 });
  }
  for (const sz of [-1, 1]) {
    // arched brass rib
    const pts: Array<[number, number, number, number]> = [];
    for (let i = 0; i <= 12; i++) {
      const x = -9.6 + i * (19.2 / 12);
      const y = 2.25 + 0.95 * (1 - Math.pow(x / 9.8, 2));
      pts.push([x, y, sz * 4.12, 0.085]);
    }
    k.tube('arch', pts, SP.brass, { radialSegments: 8, metalness: 0.58, roughness: 0.4 });
    k.tube('arch', [[-9.6, 2.0, sz * 4.12, 0.06], [0, 2.08, sz * 4.12, 0.07], [9.6, 2.0, sz * 4.12, 0.06]], SP.iron, { radialSegments: 7, metalness: 0.5 });
    for (let x = -8; x <= 8; x += 2) {
      const ya = 2.25 + 0.95 * (1 - Math.pow(x / 9.8, 2));
      k.cylBetween('arch', x, 2.3, sz * 4.12, x, ya, sz * 4.12, 0.05, 0.05, SP.ironHi, { radialSegments: 7, metalness: 0.5 });
    }
    // copper pipe along the girder
    k.cylBetween('arch', -9.4, 2.14, sz * 4.24, 9.4, 2.14, sz * 4.24, 0.07, 0.07, SP.copper, { radialSegments: 8, metalness: 0.55 });
    for (const sx of [-1, 1]) {
      k.torus('arch', sx * 7.8, 2.14, sz * 4.24, 0.1, 0.035, SP.brassHi, { rot: [Math.PI / 2, 0, 0], metalness: 0.62 });
      k.lamp('lamp', sx * 9.15, 2.24, sz * 4.32, 0.72, SP.glow);
    }
    // railing posts + brass handrail
    for (let i = 0; i <= 10; i++) {
      const x = -9.4 + i * 1.88;
      const yd = 2.2 + 0.26 * (1 - Math.pow(x / 10, 2));
      k.cylBetween('railing', x, yd, sz * 4.32, x, 3.08, sz * 4.32, 0.05, 0.045, SP.ironHi, { radialSegments: 7, metalness: 0.52 });
      k.ell('railing', x, 3.11, sz * 4.32, 0.065, 0.065, 0.065, SP.brassHi, { radialSegs: 6, heightSegs: 4, metalness: 0.62 });
    }
    k.cylBetween('railing', -9.5, 3.08, sz * 4.32, 9.5, 3.08, sz * 4.32, 0.055, 0.055, SP.brass, { radialSegments: 8, metalness: 0.58 });
    k.cylBetween('railing', -9.5, 2.66, sz * 4.32, 9.5, 2.66, sz * 4.32, 0.04, 0.04, SP.ironHi, { radialSegments: 6, metalness: 0.5 });
  }
  // stone abutments + piers under the deck
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      k.box('pier', sx * 9.35, 1.05, sz * 3.5, 1.3, 2.1, 1.7, SP.stone, { bevel: 0.08, roughness: 0.88 });
      k.box('pier', sx * 9.35, 2.12, sz * 3.5, 1.5, 0.22, 1.9, SP.stoneHi, { bevel: 0.05, roughness: 0.82 });
      k.box('pier', sx * 5.2, 1.1, sz * 3.6, 0.95, 2.2, 1.2, SP.stone, { bevel: 0.06, roughness: 0.88 });
      k.box('pier', sx * 5.2, 2.22, sz * 3.6, 1.1, 0.2, 1.35, SP.brassLo, { bevel: 0.04, metalness: 0.55 });
    }
    k.box('pier', sx * 7.2, 1.86, 0, 0.28, 0.26, 8.0, SP.iron, { bevel: 0.03, metalness: 0.5 });
    k.box('pier', sx * 2.6, 1.9, 0, 0.28, 0.26, 8.0, SP.iron, { bevel: 0.03, metalness: 0.5 });
  }
  k.box('pier', 0, 1.9, 0, 1.6, 0.24, 8.0, SP.ironHi, { bevel: 0.035, metalness: 0.5 });
  // banner on mid-bridge (+Z)
  k.cyl('flag', 0, 2.45, 4.36, 0.045, 0.035, 0.95, SP.ironHi, { radialSegments: 6, metalness: 0.55 });
  for (let i = 0; i < 3; i++) k.box('flag', 0.27 + i * 0.2, 3.15 - i * 0.03, 4.36, 0.22, 0.42 - i * 0.05, 0.04, i % 2 ? SP.brassLo : SP.clothRed, { roughness: 0.84 });
  k.ell('flag', 0, 3.4, 4.36, 0.07, 0.07, 0.07, SP.brassHi, { radialSegs: 8, heightSegs: 4, metalness: 0.64 });

  const asset = k.finish('steampunk_structure_bridge', 'structure.bridge', 'Jembatan Lengkung Besi Uap', 'building', 'prop_static', {
    partParents: { deck: null, arch: 'deck', railing: 'deck', pier: 'deck', lamp: 'deck', flag: 'deck' },
    animations: swayIdle('flag', 0.055, 0.85),
  });
  fitAndGround(asset, CONTRACT_TARGET_M['structure.bridge']);
  return asset;
}

export function buildResourceField(): P {
  const k = new SteamKit();
  // low flat pad with an entrance notch on +Z
  k.polyExtrude('ground', [
    [-8.5, -8.5], [8.5, -8.5], [8.5, 6.6], [1.7, 6.6], [1.7, 8.5], [-1.7, 8.5], [-1.7, 6.6], [-8.5, 6.6],
  ], 0.18, '#6d5a44', { axis: 'y', pos: [0, 0.09, 0], roughness: 0.92 });
  // iron/brass perimeter curbs
  const curb = (x: number, z: number, sx: number, sz: number) => {
    k.box('ground', x, 0.27, z, sx, 0.2, sz, SP.ironHi, { bevel: 0.04, metalness: 0.48, roughness: 0.5 });
    k.box('ground', x, 0.38, z, sx * 0.98, 0.045, sz * 0.98, SP.brass, { bevel: 0.015, metalness: 0.6 });
  };
  curb(0, -8.35, 16.9, 0.3); curb(0, 8.35, 16.9, 0.3); curb(-8.35, 0, 0.3, 16.9); curb(8.35, 0, 0.3, 16.9);
  // coal heaps + ore
  k.facetedRock('ground', -4.7, 0.16, -3.5, 2.05, 0.6, '#3b3937', 11);
  k.oreNuggets('ground', -4.5, 0.66, -3.4, 0.17, 12, SP.copper);
  k.facetedRock('ground', 4.0, 0.16, -2.4, 1.5, 0.46, '#423e3b', 15);
  k.oreNuggets('ground', 4.1, 0.5, -2.3, 0.14, 16, SP.brass);
  k.facetedRock('ground', 5.1, 0.16, 4.7, 1.35, 0.44, '#7a5b3c', 19);
  k.oreNuggets('ground', 5.2, 0.5, 4.8, 0.16, 20, SP.brassHi);
  k.facetedRock('ground', -5.2, 0.16, 4.9, 1.1, 0.36, '#6e665a', 23);
  k.oreNuggets('ground', -5.1, 0.42, 4.9, 0.13, 24, SP.copper);
  // mine rails + cart
  for (const z of [-5.45, -4.75]) {
    k.box('ground', 4.1, 0.23, z, 5.5, 0.08, 0.1, SP.steel, { bevel: 0.02, metalness: 0.6, roughness: 0.4 });
    for (let i = 0; i < 7; i++) k.box('ground', 1.7 + i * 0.82, 0.2, -5.1, 0.2, 0.06, 1.0, SP.woodLo, { bevel: 0.015 });
  }
  const cx = 4.35, cz = -5.1;
  k.box('ground', cx, 0.6, cz, 1.15, 0.5, 0.8, SP.ironHi, { bevel: 0.05, metalness: 0.5, roughness: 0.46 });
  k.box('ground', cx, 0.36, cz, 1.0, 0.12, 0.68, SP.brassLo, { bevel: 0.03, metalness: 0.55 });
  k.ell('ground', cx, 0.86, cz, 0.46, 0.15, 0.3, '#2f2c2a', { radialSegs: 8, heightSegs: 5, roughness: 0.9 });
  for (const sx of [-0.36, 0.36]) for (const sz of [-0.38, 0.38]) {
    k.cylBetween('ground', cx + sx, 0.34, cz + sz - 0.06, cx + sx, 0.34, cz + sz + 0.06, 0.13, 0.13, SP.ironLo, { radialSegments: 8, metalness: 0.5 });
  }
  // steam pumpjack & walking beam
  k.box('ground', -0.6, 0.3, 0.55, 2.6, 0.24, 1.9, SP.iron, { bevel: 0.05, metalness: 0.48 });
  k.box('ground', -0.6, 0.44, 0.55, 2.4, 0.06, 1.7, SP.brass, { bevel: 0.02, metalness: 0.58 });
  k.cylBetween('ground', -2.05, 0.72, 0.3, 0.25, 0.72, 0.3, 0.3, 0.3, SP.copper, { radialSegments: 12, metalness: 0.5, roughness: 0.44 });
  for (const x of [-1.55, -0.25]) k.torus('ground', x, 0.72, 0.3, 0.31, 0.04, SP.brass, { rot: [0, 0, Math.PI / 2], metalness: 0.6 });
  for (const sx of [-1, 1]) k.ell('ground', sx * 2.05 + (sx < 0 ? -0.6 : -0.6), 0.72, 0.3, 0.14, 0.3, 0.3, SP.copperHi, { radialSegs: 10, heightSegs: 5, metalness: 0.5 });
  k.cyl('ground', -0.35, 0.98, 0.25, 0.1, 0.085, 0.18, SP.ironHi, { radialSegments: 8, metalness: 0.55 });
  k.smoke('smoke', -0.35, 1.17, 0.25, 0.065, 2);
  // A-frame derrick
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.cylBetween('ground', sx * 0.46, 0.42, 0.6 + sz * 0.32, 0, 1.06, 0.62, 0.055, 0.045, SP.ironHi, { radialSegments: 7, metalness: 0.54 });
  }
  k.gear('ground', 0, 1.08, 0.63, 0.21, 10, 0.1, SP.brassHi, 'x');
  // walking beam
  k.box('ground', 0, 1.04, 0.36, 0.16, 0.18, 2.3, SP.brass, { bevel: 0.035, rot: [-0.1, 0, 0], metalness: 0.55, roughness: 0.42 });
  k.box('ground', 0, 0.98, 1.52, 0.28, 0.42, 0.22, SP.ironHi, { bevel: 0.04, rot: [0.3, 0, 0], metalness: 0.5 });
  k.cylBetween('ground', 0, 0.8, 1.6, 0, 0.44, 1.6, 0.04, 0.04, SP.steel, { radialSegments: 6, metalness: 0.55 });
  k.cyl('ground', 0, 0.3, 1.6, 0.16, 0.14, 0.2, SP.copper, { radialSegments: 10, metalness: 0.52 });
  k.torus('ground', 0, 0.42, 1.6, 0.17, 0.04, SP.brassHi, { metalness: 0.62 });
  k.gear('ground', 0, 0.9, -0.62, 0.22, 10, 0.09, SP.brassHi, 'x');
  // big side gear + rod
  k.gear('ground', 0.84, 0.72, 0.3, 0.37, 12, 0.09, SP.brassHi, 'x');
  k.cylBetween('ground', 0.84, 0.36, 0.3, 0.84, 0.72, 0.3, 0.05, 0.05, SP.iron, { radialSegments: 7 });
  k.box('ground', 0.84, 0.88, 0.56, 0.08, 0.08, 0.5, SP.ironHi, { rot: [-0.35, 0, 0], metalness: 0.52 });
  // pipes, valves & storage tanks
  k.pipe('ground', [[-2.0, 0.44, 0.45], [-2.5, 0.44, 0.1], [-2.5, 0.44, -2.6], [-1.8, 0.44, -3.4]], 0.085, SP.copper);
  k.pipe('ground', [[0.25, 0.44, 0.45], [2.6, 0.44, 0.45], [2.6, 0.44, 2.7], [4.6, 0.44, 2.7]], 0.085, SP.copper);
  k.torus('ground', -2.5, 0.44, -1.4, 0.14, 0.04, SP.brassHi, { rot: [0, 0, Math.PI / 2], metalness: 0.62 });
  k.torus('ground', 2.6, 0.44, 1.5, 0.14, 0.04, SP.brassHi, { rot: [0, 0, Math.PI / 2], metalness: 0.62 });
  for (const [tx, tz] of [[6.2, 0.3], [6.2, -1.1]] as const) {
    k.cyl('ground', tx, 0.18, tz, 0.36, 0.36, 0.62, SP.brass, { radialSegments: 12, metalness: 0.52, roughness: 0.44 });
    k.ell('ground', tx, 0.8, tz, 0.36, 0.15, 0.36, SP.brassHi, { radialSegs: 10, heightSegs: 5, metalness: 0.55 });
    for (const yy of [0.34, 0.62]) k.torus('ground', tx, yy, tz, 0.37, 0.04, SP.iron, { metalness: 0.55 });
  }
  k.cylBetween('ground', 6.2, 0.42, -0.75, 6.2, 0.42, 0.0, 0.07, 0.07, SP.copper, { radialSegments: 8 });
  k.pipe('ground', [[6.2, 0.42, 0.3], [5.4, 0.42, 2.7], [4.6, 0.42, 2.7]], 0.075, SP.copper);
  // crates & barrels near the entrance
  k.crate('ground', 3.3, 0.18, 5.7, 0.82, 0.7, 0.8, SP.wood);
  k.crate('ground', 4.15, 0.18, 5.55, 0.68, 0.56, 0.66, SP.woodLo);
  k.crate('ground', 3.45, 0.88, 5.7, 0.56, 0.36, 0.56, SP.woodLo);
  k.barrel('ground', -3.4, 0.18, 5.85, 0.34, 0.78, SP.wood);
  k.barrel('ground', -2.65, 0.18, 6.15, 0.3, 0.7, SP.woodLo);
  k.crate('ground', -6.4, 0.18, -6.2, 0.9, 0.8, 0.86, SP.wood);
  // marker banner
  k.cyl('flag', -7.15, 0.18, 5.4, 0.045, 0.035, 0.92, SP.ironHi, { radialSegments: 6, metalness: 0.55 });
  for (let i = 0; i < 3; i++) k.box('flag', -7.15 + 0.26 + i * 0.19, 0.98 - i * 0.03, 5.4, 0.2, 0.38 - i * 0.05, 0.04, i % 2 ? SP.brassLo : SP.clothRed, { roughness: 0.84 });
  const asset = k.finish('steampunk_structure_resource_field', 'structure.resource_field', 'Lahan Sumber Daya Pompa Uap', 'building', 'prop_static', {
    partParents: { ground: null, smoke: 'ground', flag: 'ground' },
    animations: [{ name: 'idle', tracks: [{ part: 'flag', axis: 'rotZ', amp: 0.06, freq: 0.9 }, { part: 'smoke', axis: 'rotZ', amp: 0.035, freq: 0.7 }] }],
  });
  fitAndGround(asset, CONTRACT_TARGET_M['structure.resource_field']);
  return asset;
}
