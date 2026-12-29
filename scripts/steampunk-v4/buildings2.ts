/** Steampunk buildings part 2: workshop, trade_post, command_hq, forward_post. */
import { SP, SteamKit } from './kit.ts';
import { fitAndGround, CONTRACT_TARGET_M } from '../v4/contract.ts';
import { swayIdle } from './anim.ts';
import { polyPolygon, polyArch, mixHex, type P } from '../v4/kit.ts';

export function buildWorkshop(): P {
  const k = new SteamKit();
  k.box('workshop', 0, 0.3, 0, 10.4, 0.6, 8.6, SP.stone, { bevel: 0.06, roughness: 0.88 });
  k.box('workshop', 0, 0.66, 0, 10.1, 0.12, 8.3, SP.stoneHi, { bevel: 0.04, roughness: 0.82 });
  // forge hall
  k.box('workshop', -1.15, 3.05, -0.7, 7.5, 4.7, 6.8, SP.brick, { bevel: 0.06, roughness: 0.86 });
  k.box('workshop', -1.15, 5.36, -0.7, 7.7, 0.2, 7.0, SP.ironHi, { bevel: 0.04, metalness: 0.5 });
  k.slopedRoofX('workshop', -1.15, 5.46, -0.7, 7.5, 7.0, 2.05, SP.roofRust, { cap: SP.brassHi, overhang: 0.32 });
  for (const sx of [-1, 1]) {
    k.box('workshop', -1.15 + sx * 3.65, 5.1, 2.66, 0.4, 4.4, 0.4, SP.stoneHi, { bevel: 0.04, roughness: 0.84 });
  }
  // glowing furnace mouth on the +Z front
  k.archPanel('workshop', -1.2, 0.7, 2.78, 2.8, 3.05, 0.26, SP.stoneHi, { roughness: 0.82 });
  k.archPanel('workshop', -1.2, 0.82, 2.9, 2.15, 2.66, 0.22, SP.ironLo, { roughness: 0.6, metalness: 0.3 });
  k.ell('workshop', -1.2, 1.9, 2.86, 0.84, 1.02, 0.26, SP.fire, { emissive: true, emissiveIntensity: 2.2, radialSegs: 10, heightSegs: 6, opacity: 0.9 });
  k.ell('workshop', -1.2, 1.45, 2.82, 0.66, 0.46, 0.22, SP.glow, { emissive: true, emissiveIntensity: 2.4, radialSegs: 8, heightSegs: 5 });
  for (const yy of [1.2, 2.1, 3.0]) k.box('workshop', -1.2, yy, 3.04, 2.5, 0.12, 0.08, SP.ironHi, { bevel: 0.02, metalness: 0.5 });
  // big gears next to the hearth
  k.gear('workshop', 1.62, 3.6, 2.78, 0.96, 14, 0.15, SP.brassHi, 'z');
  k.gear('workshop', 0.72, 2.2, 2.78, 0.54, 10, 0.11, SP.brass, 'z');
  // foundry wing on the right with gable roof
  k.box('workshop', 3.8, 2.45, -0.8, 2.4, 3.5, 4.8, SP.brickHi, { bevel: 0.06, roughness: 0.86 });
  k.box('workshop', 3.8, 4.2, -0.8, 2.6, 0.2, 5.0, SP.brass, { bevel: 0.04, metalness: 0.55 });
  k.roofGableZ('workshop', 3.8, 4.3, -0.8, 2.4, 4.8, 1.25, SP.roofCopper, { cap: SP.brassHi, overhang: 0.24 });
  k.windowX('workshop', 5.03, 2.5, -1.6, 1.05, 1.25, { frame: SP.brass, glow: true });
  k.gear('workshop', 5.06, 3.3, 0.3, 0.4, 10, 0.1, SP.brass, 'x');
  k.windowZ('workshop', -3.9, 3.5, 2.72, 0.9, 1.15, { frame: SP.brass, glow: true });
  for (const zz of [-2.2, 0.2]) k.windowX('workshop', -4.93, 3.2, zz, 1.2, 1.35, { frame: SP.brass, glow: true });
  // tall brick smokestack + smoke
  k.chimney('workshop', 3.55, 3.6, -2.5, 0.6, 6.5, SP.brick, { cap: SP.brass });
  k.torus('workshop', 3.55, 6.2, -2.5, 0.6, 0.07, SP.iron, { metalness: 0.55 });
  k.torus('workshop', 3.55, 8.6, -2.5, 0.54, 0.06, SP.iron, { metalness: 0.55 });
  k.smoke('smoke', 3.55, 10.18, -2.5, 0.36, 3);
  // boiler at the front-right + piping
  k.boiler('workshop', 4.15, 0.6, 3.45, 0.5, 1.25, SP.copper);
  k.pipe('workshop', [[4.15, 2.05, 3.45], [4.2, 3.2, 3.0], [3.95, 4.3, 2.7]], 0.085, SP.copper);
  k.pipe('workshop', [[2.45, 1.15, 2.86], [3.1, 1.35, 2.86], [3.55, 1.55, 2.8]], 0.08, SP.copper);
  // anvil on stump with glowing billet
  k.cyl('workshop', -1.2, 0.6, 3.5, 0.34, 0.3, 0.36, SP.woodLo, { radialSegments: 10, roughness: 0.82 });
  k.box('workshop', -1.2, 1.05, 3.5, 0.7, 0.18, 0.3, SP.iron, { bevel: 0.04, metalness: 0.55 });
  k.box('workshop', -1.2, 1.18, 3.5, 0.36, 0.1, 0.2, SP.ironHi, { bevel: 0.03, metalness: 0.55 });
  k.ell('workshop', -1.2, 1.28, 3.5, 0.16, 0.06, 0.1, SP.glow, { emissive: true, emissiveIntensity: 2.2, radialSegs: 8, heightSegs: 4 });
  // water tank, crates, tool rack
  k.polyLathe('workshop', -4.2, 3.45, [[0.55, 0], [0.55, 1.2], [0.45, 1.35], [0.1, 1.5]], SP.brass, { y0: 0.62, radialSegments: 12, metalness: 0.5, roughness: 0.44 });
  k.torus('workshop', -4.2, 1.15, 3.45, 0.56, 0.045, SP.iron, { metalness: 0.55 });
  k.crate('workshop', 1.8, 0.6, 3.35, 0.8, 0.7, 0.7, SP.wood);
  k.crate('workshop', 2.55, 0.6, 3.5, 0.62, 0.54, 0.6, SP.woodLo);
  k.barrel('workshop', 0.25, 0.6, 3.7, 0.3, 0.72, SP.woodLo);
  for (const zz of [1.3, 2.1, 2.9]) k.box('workshop', 5.08, 1.0, zz, 0.12, 0.35, 0.14, SP.ironHi, { metalness: 0.5 });
  // banner ('flag') on the front pilaster
  k.cyl('flag', 2.35, 4.6, 2.9, 0.045, 0.035, 3.4, SP.ironHi, { radialSegments: 6, metalness: 0.55 });
  for (let i = 0; i < 4; i++) k.box('flag', 2.35 + 0.3 + i * 0.21, 7.6 - i * 0.04, 2.9, 0.23, 0.86 - i * 0.1, 0.045, i % 2 ? SP.brassLo : SP.clothRed, { roughness: 0.84 });
  const asset = k.finish('steampunk_structure_workshop', 'structure.workshop', 'Bengkel Senjata Tungku Uap', 'building', 'prop_static', {
    partParents: { workshop: null, smoke: 'workshop', flag: 'workshop' }, animations: swayIdle('flag', 0.05, 0.85),
  });
  fitAndGround(asset, CONTRACT_TARGET_M['structure.workshop']);
  return asset;
}

export function buildTradePost(): P {
  const k = new SteamKit();
  k.box('market', 0, 0.15, 0, 10.0, 0.3, 8.0, SP.stone, { bevel: 0.05, roughness: 0.88 });
  k.box('market', 0, 0.33, 0, 9.8, 0.08, 7.8, SP.stoneHi, { bevel: 0.03, roughness: 0.82 });
  const awning = (part: string, cx: number, yBase: number, cz: number, width: number, depth: number, rise: number, cA: string, cB: string, n = 6) => {
    const hd = depth / 2, slope = Math.hypot(hd, rise), ang = Math.atan2(rise, hd), sw = width / n;
    for (const side of [1, -1] as const) {
      for (let i = 0; i < n; i++) {
        k.box(part, cx - width / 2 + sw * (i + 0.5), yBase + rise / 2, cz + side * hd / 2, sw - 0.02, 0.065, slope + 0.08, i % 2 ? cA : cB, { rot: [side * ang, 0, 0], bevel: 0.018, roughness: 0.88 });
        k.box(part, cx - width / 2 + sw * (i + 0.5), yBase + 0.08, cz + side * (hd + 0.02), sw - 0.02, 0.26, 0.045, i % 2 ? cA : cB, { bevel: 0.012, roughness: 0.88 });
      }
    }
    k.cylBetween(part, cx - width / 2 - 0.08, yBase + rise + 0.02, cz, cx + width / 2 + 0.08, yBase + rise + 0.02, cz, 0.05, 0.05, SP.brass, { radialSegments: 8, metalness: 0.58 });
  };
  const stall = (cx: number, cz: number, w: number, d: number, cA: string, cB: string, seed: number) => {
    // posts
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      k.cyl('market', cx + sx * (w / 2 - 0.08), 0.3, cz + sz * (d / 2 - 0.08), 0.075, 0.065, 2.85, SP.wood, { radialSegments: 8, roughness: 0.78 });
      k.ell('market', cx + sx * (w / 2 - 0.08), 3.16, cz + sz * (d / 2 - 0.08), 0.085, 0.085, 0.085, SP.brass, { radialSegs: 6, heightSegs: 4, metalness: 0.6 });
    }
    // counter + back shelf
    k.box('market', cx, 0.76, cz + d / 2 - 0.35, w - 0.1, 0.84, 0.62, SP.wood, { bevel: 0.045, roughness: 0.8 });
    k.box('market', cx, 1.2, cz + d / 2 - 0.35, w + 0.04, 0.1, 0.74, SP.woodHi, { bevel: 0.03, roughness: 0.76 });
    k.box('market', cx, 0.72, cz + d / 2 - 0.02, w - 0.2, 0.68, 0.07, SP.brassLo, { bevel: 0.02, metalness: 0.52 });
    for (let i = 0; i < 3; i++) k.box('market', cx, 0.5 + i * 0.25, cz + d / 2 - 0.2, w - 0.5, 0.06, 0.05, SP.brassHi, { metalness: 0.55 });
    k.box('market', cx, 1.45, cz - d / 2 + 0.2, w - 0.2, 1.9, 0.22, SP.woodLo, { bevel: 0.04, roughness: 0.82 });
    for (const yy of [1.2, 2.0]) k.box('market', cx, yy, cz - d / 2 + 0.34, w - 0.4, 0.09, 0.36, SP.wood, { bevel: 0.02 });
    awning('market', cx, 2.95, cz, w + 0.45, d + 0.85, 0.72, cA, cB, 6);
    // goods on the counter
    k.gear('market', cx - w * 0.26, 1.45, cz + d / 2 - 0.34, 0.16, 8, 0.07, SP.brassHi, 'z');
    k.gear('market', cx - w * 0.08, 1.42, cz + d / 2 - 0.32, 0.12, 8, 0.06, SP.copper, 'z');
    k.crate('market', cx + w * 0.22, 1.25, cz + d / 2 - 0.4, 0.36, 0.32, 0.34, SP.woodLo);
    k.ell('market', cx - w * 0.2, 2.22, cz - d / 2 + 0.38, 0.13, 0.15, 0.13, seed % 2 ? SP.copper : SP.brass, { radialSegs: 8, heightSegs: 5, metalness: 0.55 });
    k.ell('market', cx + w * 0.18, 1.22, cz - d / 2 + 0.38, 0.12, 0.14, 0.12, SP.roofTeal, { radialSegs: 8, heightSegs: 5, roughness: 0.5 });
    k.ell('market', cx, 2.68, cz + d / 2 - 0.1, 0.11, 0.14, 0.11, SP.glow, { emissive: true, emissiveIntensity: 1.9, radialSegs: 8, heightSegs: 5 });
    k.box('market', cx, 2.84, cz + d / 2 - 0.1, 0.04, 0.04, 0.2, SP.ironLo);
  };
  stall(-2.55, 1.75, 3.5, 2.5, SP.canvas, SP.clothRed, 1);
  stall(2.55, 1.75, 3.5, 2.5, SP.canvas, SP.clothTeal, 2);
  stall(0, -2.5, 3.8, 2.2, SP.canvasLo, SP.clothRed, 3);
  // central clock sign tower
  k.box('market', 0, 0.55, -0.45, 1.05, 0.5, 1.05, SP.stoneHi, { bevel: 0.06, roughness: 0.84 });
  k.cyl('market', 0, 0.3, -0.45, 0.13, 0.1, 5.5, SP.ironHi, { radialSegments: 10, metalness: 0.52 });
  k.gear('market', 0, 4.85, -0.3, 0.82, 16, 0.15, SP.brassHi, 'z');
  k.clock('market', 0, 4.85, -0.1, 0.46);
  k.ell('market', 0, 3.75, -0.38, 0.16, 0.2, 0.16, SP.glow, { emissive: true, emissiveIntensity: 2.0, radialSegs: 8, heightSegs: 5 });
  k.torus('market', 0, 3.75, -0.38, 0.19, 0.045, SP.brass, { metalness: 0.62 });
  // banner ('flag') at the top of the sign tower
  for (let i = 0; i < 4; i++) k.box('flag', 0, 6.7 - i * 0.36, -0.45, 1.35 - i * 0.12, 0.36, 0.045, i % 2 ? SP.brassLo : SP.clothRed, { roughness: 0.84 });
  k.box('flag', 0, 6.36, -0.72, 0.045, 0.3, 0.56, SP.brassLo, { roughness: 0.8 });
  k.ell('flag', 0, 7.24, -0.45, 0.09, 0.1, 0.09, SP.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.66 });
  // crates, barrels, handcart at the edges
  k.crate('market', -4.4, 0.3, 3.2, 0.8, 0.72, 0.76, SP.wood);
  k.crate('market', -4.4, 1.02, 3.2, 0.6, 0.46, 0.58, SP.woodLo);
  k.barrel('market', 4.35, 0.3, 3.35, 0.34, 0.8, SP.wood);
  k.barrel('market', 4.0, 0.3, 2.8, 0.3, 0.7, SP.woodLo);
  k.barrel('market', -4.3, 0.3, -3.1, 0.36, 0.84, SP.wood);
  k.crate('market', 4.3, 0.3, -3.0, 0.82, 0.74, 0.8, SP.wood);
  const asset = k.finish('steampunk_structure_trade_post', 'structure.trade_post', 'Pasar Pos Dagang Kuningan', 'building', 'prop_static', {
    partParents: { market: null, flag: 'market' }, animations: swayIdle('flag', 0.06, 0.9),
  });
  fitAndGround(asset, CONTRACT_TARGET_M['structure.trade_post']);
  return asset;
}

export function buildCommandHQ(): P {
  const k = new SteamKit();
  // grand stone terrace + front stairs
  k.box('palace', 0, 0.6, -0.35, 18.0, 1.2, 13.3, SP.stone, { bevel: 0.09, roughness: 0.88 });
  k.box('palace', 0, 1.27, -0.35, 17.6, 0.16, 12.9, SP.stoneHi, { bevel: 0.05, roughness: 0.82 });
  for (let i = 0; i < 3; i++) k.box('palace', 0, 0.95 - i * 0.3, 6.55 + i * 0.3, 7.2 - i * 0.55, 0.3 + i * 0.02, 0.34, SP.stoneHi, { bevel: 0.04, roughness: 0.84 });
  for (const sx of [-1, 1]) k.box('palace', sx * 3.7, 0.62, 6.75, 0.55, 1.2, 0.95, SP.stoneHi, { bevel: 0.06, roughness: 0.84 });
  // central keep
  k.box('palace', 0, 5.95, -0.9, 9.6, 9.4, 7.4, SP.brick, { bevel: 0.07, roughness: 0.86 });
  k.box('palace', 0, 1.44, -0.9, 9.9, 0.3, 7.7, SP.stoneHi, { bevel: 0.05, roughness: 0.82 });
  k.box('palace', 0, 10.7, -0.9, 10.2, 0.28, 7.9, SP.brass, { bevel: 0.05, metalness: 0.55, roughness: 0.42 });
  for (const sx of [-1, 1]) for (const zz of [-4.6, 2.8]) {
    k.box('palace', sx * 4.85, 5.95, zz, 0.62, 9.4, 0.62, SP.stoneHi, { bevel: 0.05, roughness: 0.84 });
    k.box('palace', sx * 4.85, 10.0, zz, 0.8, 0.32, 0.8, SP.brass, { bevel: 0.04, metalness: 0.56 });
  }
  // grand arched portal (+Z)
  k.archPanel('palace', 0, 1.3, 2.86, 3.6, 5.1, 0.24, SP.brass, { metalness: 0.5, roughness: 0.42 });
  k.archPanel('palace', 0, 1.44, 2.97, 3.05, 4.75, 0.2, SP.woodLo, { roughness: 0.78 });
  k.pbox('palace', 0, 3.5, 3.1, 0.09, 4.1, 0.06, SP.ironLo);
  for (const yy of [2.0, 3.5, 4.6]) k.pbox('palace', 0, yy, 3.11, 2.9, 0.12, 0.06, SP.brassLo, { metalness: 0.58 });
  for (const sx of [-1, 1]) {
    k.gear('palace', sx * 0.76, 3.35, 3.14, 0.4, 10, 0.06, SP.brassHi, 'z');
    k.windowZ('palace', sx * 3.15, 4.8, 2.82, 0.95, 1.65, { frame: SP.brass, glow: true });
    k.windowZ('palace', sx * 3.15, 7.2, 2.82, 0.95, 1.65, { frame: SP.brass, glow: true });
  }
  k.clock('palace', 0, 8.35, 2.82, 1.28);
  // balcony above the portal
  k.box('palace', 0, 6.42, 3.25, 6.0, 0.22, 1.15, SP.stoneHi, { bevel: 0.05, roughness: 0.82 });
  for (const sx of [-1, 1]) {
    k.box('palace', sx * 2.2, 5.9, 3.1, 0.3, 0.86, 0.7, SP.stoneHi, { bevel: 0.05, roughness: 0.84 });
    k.cyl('palace', sx * 2.9, 6.52, 3.72, 0.08, 0.065, 1.0, SP.ironHi, { radialSegments: 6, metalness: 0.5 });
    k.ell('palace', sx * 2.9, 7.56, 3.72, 0.09, 0.09, 0.09, SP.brassHi, { radialSegs: 6, heightSegs: 4, metalness: 0.62 });
  }
  k.cylBetween('palace', -2.95, 7.5, 3.72, 2.95, 7.5, 3.72, 0.055, 0.055, SP.brass, { radialSegments: 8, metalness: 0.58 });
  // side wings + copper roofs
  for (const sx of [-1, 1]) {
    k.box('palace', sx * 6.85, 4.2, -0.9, 4.1, 5.6, 6.6, SP.brickHi, { bevel: 0.06, roughness: 0.86 });
    k.box('palace', sx * 6.85, 7.12, -0.9, 4.3, 0.22, 6.8, SP.stoneHi, { bevel: 0.05, roughness: 0.82 });
    k.roofGableZ('palace', sx * 6.85, 7.24, -0.9, 4.0, 6.5, 1.95, SP.roofCopper, { cap: SP.brassHi, overhang: 0.3 });
    for (const zz of [-2.6, -0.9, 0.8]) k.windowZ('palace', sx * 6.85 + (zz === -0.9 ? 0 : (zz < 0 ? -1.0 : 1.0)), 4.8, 2.42, 0.95, 1.55, { frame: SP.brass, glow: true });
    k.gear('palace', sx * 6.85, 3.05, 2.52, 0.56, 12, 0.12, SP.brassHi, 'z');
    k.windowZ('palace', sx * 6.85, 2.3, 2.42, 1.05, 1.2, { frame: SP.brass, glow: true });
    // roof dormer
    k.box('palace', sx * 6.85, 8.35, 1.55, 0.95, 1.0, 0.9, SP.brick, { bevel: 0.05, roughness: 0.85 });
    k.roofGableZ('palace', sx * 6.85, 8.84, 1.55, 0.95, 0.9, 0.42, SP.roofRust, { cap: SP.brass, overhang: 0.12 });
    k.pbox('palace', sx * 6.85, 8.3, 2.02, 0.44, 0.5, 0.06, SP.glow, { emissive: true, emissiveIntensity: 1.5 });
  }
  // central clock tower + onion dome
  k.box('palace', 0, 13.05, -0.5, 5.2, 4.5, 3.4, SP.brick, { bevel: 0.07, roughness: 0.85 });
  k.box('palace', 0, 10.84, -0.5, 5.7, 0.26, 3.9, SP.stoneHi, { bevel: 0.05, roughness: 0.82 });
  k.box('palace', 0, 15.4, -0.5, 5.6, 0.3, 3.8, SP.brass, { bevel: 0.05, metalness: 0.55, roughness: 0.42 });
  k.clock('palace', 0, 13.25, 1.22, 1.12);
  for (const sx of [-1, 1]) {
    k.cylBetween('palace', sx * 2.6, 13.25, -0.5, sx * 2.8, 13.25, -0.5, 1.02, 1.02, SP.brass, { radialSegments: 14, metalness: 0.62, roughness: 0.38 });
    k.cylBetween('palace', sx * 2.8, 13.25, -0.5, sx * 2.84, 13.25, -0.5, 0.86, 0.86, SP.cream, { radialSegments: 14 });
    k.pbox('palace', sx * 2.88, 13.55, -0.5, 0.06, 0.62, 0.11, SP.ironLo);
    k.pbox('palace', sx * 2.89, 13.25, -0.22, 0.06, 0.09, 0.44, SP.ironLo);
    k.gear('palace', sx * 2.7, 14.9, -0.5, 0.48, 10, 0.12, SP.brassHi, 'x');
  }
  k.onionDome('palace', 0, 15.56, -0.5, 2.35, 1.72, SP.roofCopper);
  // rear boiler chimneys + steam
  for (const sx of [-1, 1]) {
    k.cyl('palace', sx * 7.5, 1.4, -5.9, 0.95, 0.8, 10.4, SP.brick, { radialSegments: 12, roughness: 0.86 });
    for (const yy of [4.2, 7.6, 10.8]) k.torus('palace', sx * 7.5, yy, -5.9, 0.88, 0.07, SP.brass, { metalness: 0.56 });
    k.polyLathe('palace', sx * 7.5, -5.9, [[1.05, 0], [0.8, 0.4], [0.35, 1.0], [0.06, 1.35]], SP.roofCopper, { y0: 11.8, radialSegments: 12, metalness: 0.42, roughness: 0.54 });
    k.smoke('smoke', sx * 7.5, 13.2, -5.9, 0.3, 3);
  }
  // banners ('flag') on the keep front corners
  for (const sx of [-1, 1]) {
    k.cyl('flag', sx * 4.15, 10.7, 2.55, 0.05, 0.04, 3.6, SP.ironHi, { radialSegments: 6, metalness: 0.55 });
    for (let i = 0; i < 4; i++) k.box('flag', sx * 4.15 - sx * (0.32 + i * 0.22), 13.95 - i * 0.04, 2.55, 0.24, 1.0 - i * 0.11, 0.045, i % 2 ? SP.brassLo : SP.clothRed, { roughness: 0.84 });
  }
  const asset = k.finish('steampunk_structure_command_hq', 'structure.command_hq', 'Istana Markas Utama Uap', 'building', 'prop_static', {
    partParents: { palace: null, smoke: 'palace', flag: 'palace' }, animations: swayIdle('flag', 0.05, 0.85),
  });
  fitAndGround(asset, CONTRACT_TARGET_M['structure.command_hq']);
  return asset;
}

export function buildForwardPost(): P {
  const k = new SteamKit();
  k.box('post', 0, 0.2, 0, 10.4, 0.4, 8.8, SP.stoneLo, { bevel: 0.07, roughness: 0.9 });
  // command tent
  k.box('post', -1.6, 1.9, -0.4, 5.8, 3.0, 5.2, SP.clothOlive, { bevel: 0.08, roughness: 0.9 });
  k.slopedRoofX('post', -1.6, 3.4, -0.4, 5.8, 5.6, 2.1, SP.canvas, { cap: SP.brass, overhang: 0.45 });
  k.cylBetween('post', -4.9, 5.52, -0.4, 1.7, 5.52, -0.4, 0.06, 0.06, SP.woodLo, { radialSegments: 8 });
  for (const sx of [-1, 1]) {
    k.cyl('post', -1.6 + sx * 2.95, 0.4, 2.25, 0.075, 0.06, 3.15, SP.woodLo, { radialSegments: 8 });
    // tent seam ropes/straps
    k.box('post', -1.6 + sx * 2.1, 3.55, 0.9, 0.16, 2.2, 0.06, SP.leatherLo, { rot: [0.5, 0, 0], roughness: 0.85 });
  }
  k.archPanel('post', -1.6, 0.42, 2.23, 2.0, 2.75, 0.14, SP.canvasLo, { roughness: 0.92 });
  k.archPanel('post', -1.6, 0.5, 2.32, 1.55, 2.48, 0.14, SP.ironLo, { roughness: 0.55 });
  k.ell('post', -1.6, 1.75, 2.3, 0.52, 0.7, 0.12, SP.glow, { emissive: true, emissiveIntensity: 1.1, opacity: 0.72 });
  // side tent windows / vents
  for (const sx of [-1, 1]) k.windowX('post', -1.6 + sx * 2.93, 2.2, -0.4, 1.15, 0.9, { frame: SP.brass, glow: true });
  // watchtower lattice at the right rear
  const tx = 3.45, tz = -2.25;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.cylBetween('post', tx + sx * 0.95, 0.4, tz + sz * 0.95, tx + sx * 0.8, 6.25, tz + sz * 0.8, 0.1, 0.085, SP.ironHi, { radialSegments: 8, metalness: 0.52 });
  }
  for (const yy of [2.0, 3.6, 5.1]) {
    k.box('post', tx, yy, tz - 0.9, 1.75, 0.1, 0.1, SP.iron, { bevel: 0.02, metalness: 0.5 });
    k.box('post', tx - 0.9, yy, tz, 0.1, 0.1, 1.75, SP.iron, { bevel: 0.02, metalness: 0.5 });
  }
  k.box('post', tx - 0.9, 3.1, tz, 0.09, 0.09, 2.2, SP.ironHi, { rot: [0.72, 0, 0], metalness: 0.5 });
  k.box('post', tx + 0.9, 3.1, tz, 0.09, 0.09, 2.2, SP.ironHi, { rot: [-0.72, 0, 0], metalness: 0.5 });
  k.box('post', tx, 6.32, tz, 3.0, 0.26, 3.0, SP.wood, { bevel: 0.05, roughness: 0.8 });
  k.box('post', tx, 6.5, tz, 2.7, 0.1, 2.7, SP.brassLo, { bevel: 0.03, metalness: 0.55 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.cyl('post', tx + sx * 1.3, 6.45, tz + sz * 1.3, 0.07, 0.055, 0.95, SP.ironHi, { radialSegments: 6, metalness: 0.52 });
    k.ell('post', tx + sx * 1.3, 7.44, tz + sz * 1.3, 0.07, 0.07, 0.07, SP.brassHi, { radialSegs: 6, heightSegs: 4, metalness: 0.62 });
  }
  for (const s of [-1, 1]) {
    k.cylBetween('post', tx - 1.3, 7.38, tz + s * 1.3, tx + 1.3, 7.38, tz + s * 1.3, 0.045, 0.045, SP.brass, { radialSegments: 8, metalness: 0.58 });
    k.cylBetween('post', tx + s * 1.3, 7.38, tz - 1.3, tx + s * 1.3, 7.38, tz + 1.3, 0.045, 0.045, SP.brass, { radialSegments: 8, metalness: 0.58 });
  }
  // pyramid copper roof + lantern + mast + banner ('flag')
  k.polyLathe('post', tx, tz, [[2.15, 0], [1.82, 0.32], [1.05, 0.9], [0.38, 1.42], [0.06, 1.7]], SP.roofCopper, { y0: 6.55, radialSegments: 8, metalness: 0.42, roughness: 0.54 });
  k.ell('post', tx, 7.0, tz + 0.9, 0.16, 0.18, 0.16, SP.glow, { emissive: true, emissiveIntensity: 2.0, radialSegs: 8, heightSegs: 5 });
  k.cyl('post', tx, 8.2, tz, 0.085, 0.05, 1.15, SP.ironHi, { radialSegments: 8, metalness: 0.55 });
  k.smoke('smoke', tx, 9.12, tz, 0.14, 2);
  // steam boiler + pipe beside the tower
  k.boiler('post', 3.35, 0.4, 1.85, 0.42, 1.15, SP.copper);
  k.pipe('post', [[3.35, 1.95, 1.85], [3.45, 3.4, 1.2], [3.45, 5.6, 0.2]], 0.08, SP.copper);
  // command table, telegraph, crates, sandbags
  k.box('post', -2.6, 1.05, 3.55, 2.0, 0.1, 0.9, SP.woodHi, { bevel: 0.035, roughness: 0.78 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box('post', -2.6 + sx * 0.8, 0.78, 3.55 + sz * 0.32, 0.1, 0.56, 0.1, SP.woodLo);
  k.box('post', -2.9, 1.2, 3.5, 0.56, 0.2, 0.42, SP.ironHi, { bevel: 0.035, metalness: 0.5 });
  k.gear('post', -2.9, 1.2, 3.74, 0.11, 8, 0.05, SP.brassHi, 'z');
  k.cylBetween('post', -2.55, 1.32, 3.55, -2.35, 1.72, 3.5, 0.03, 0.03, SP.steel, { radialSegments: 6 });
  k.cyl('post', -2.2, 1.12, 3.65, 0.075, 0.07, 0.16, SP.glow, { radialSegments: 8, emissive: true, emissiveIntensity: 1.8 });
  k.cylBetween('post', -3.1, 1.14, 3.45, -3.06, 1.42, 3.52, 0.028, 0.028, SP.canvas, { radialSegments: 6 });
  k.crate('post', 4.35, 0.4, 3.3, 0.85, 0.78, 0.8, SP.wood);
  k.crate('post', 3.5, 0.4, 3.55, 0.7, 0.62, 0.68, SP.woodLo);
  k.crate('post', 4.45, 1.18, 3.3, 0.6, 0.46, 0.56, SP.woodLo);
  k.barrel('post', -4.45, 0.4, 3.35, 0.34, 0.8, SP.wood);
  for (let i = 0; i < 5; i++) {
    const x = -0.5 + i * 1.0 + (i % 2 ? 0.3 : 0);
    k.ell('post', x, 0.56, 4.05, 0.52, 0.2, 0.32, i % 2 ? SP.canvas : SP.canvasLo, { radialSegs: 8, heightSegs: 5, roughness: 0.95 });
  }
  k.cyl('flag', tx + 0.55, 8.8, tz - 0.55, 0.045, 0.035, 1.1, SP.ironHi, { radialSegments: 6, metalness: 0.55 });
  for (let i = 0; i < 3; i++) k.box('flag', tx + 0.55 + 0.28 + i * 0.2, 9.64 - i * 0.04, tz - 0.55, 0.22, 0.48 - i * 0.06, 0.04, i % 2 ? SP.brassLo : SP.clothRed, { roughness: 0.84 });
  const asset = k.finish('steampunk_structure_forward_post', 'structure.forward_post', 'Pos Komando Depan Tenda Uap', 'building', 'prop_static', {
    partParents: { post: null, smoke: 'post', flag: 'post' }, animations: swayIdle('flag', 0.055, 0.9),
  });
  fitAndGround(asset, CONTRACT_TARGET_M['structure.forward_post']);
  return asset;
}
