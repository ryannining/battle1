/** Steampunk buildings part 1: quarters, defense_tower, barracks, supply_depot. */
import { SP, SteamKit } from './kit.ts';
import { fitAndGround, CONTRACT_TARGET_M } from '../v4/contract.ts';
import { swayIdle } from './anim.ts';
import { polyPolygon, polyArch, type P } from '../v4/kit.ts';

export function buildQuarters(): P {
  const k = new SteamKit();
  k.box('house', 0, 0.3, -0.2, 8.6, 0.6, 7.6, SP.stone, { bevel: 0.06, roughness: 0.88 });
  k.box('house', 0, 0.64, -0.2, 8.3, 0.12, 7.3, SP.stoneHi, { bevel: 0.04, roughness: 0.82 });
  k.box('house', 0, 2.25, -0.3, 8.0, 3.05, 6.6, SP.brick, { bevel: 0.05, roughness: 0.86 });
  k.box('house', 0, 3.88, -0.3, 8.1, 0.16, 6.7, SP.woodLo, { bevel: 0.03, roughness: 0.8 });
  // timber framing on the +Z wall
  for (const x of [-4.0, -1.25, 1.25, 4.0]) k.box('house', x, 2.9, 3.02, 0.22, 1.35, 0.12, SP.woodLo, { bevel: 0.025, roughness: 0.8 });
  k.box('house', 0, 3.42, 3.04, 8.0, 0.18, 0.12, SP.woodLo, { bevel: 0.025, roughness: 0.8 });
  // copper gable roof
  k.slopedRoofX('house', 0, 4.5, -0.3, 8.2, 6.8, 2.35, SP.roofCopper, { cap: SP.brassHi, overhang: 0.35 });
  // chimney + smoke
  k.chimney('house', 2.55, 4.4, -1.85, 0.36, 2.35, SP.brick, { cap: SP.brass });
  k.smoke('smoke', 2.55, 6.82, -1.85, 0.26, 3);
  // porch & awning
  for (const sx of [-1, 1]) k.cyl('house', sx * 1.55, 0.64, 3.95, 0.1, 0.085, 2.95, SP.wood, { radialSegments: 8, roughness: 0.78 });
  k.slopedRoofX('house', 0, 3.62, 3.55, 3.9, 1.7, 0.52, SP.roofRust, { overhang: 0.2, cap: SP.brass });
  k.box('house', 0, 0.68, 3.25, 2.6, 0.14, 0.9, SP.stoneHi, { bevel: 0.035, roughness: 0.84 });
  // door + windows
  k.archPanel('house', 0, 0.7, 3.12, 1.3, 2.35, 0.14, SP.brass, { metalness: 0.5, roughness: 0.42 });
  k.archPanel('house', 0, 0.78, 3.18, 0.98, 2.1, 0.14, SP.wood, { roughness: 0.8 });
  k.gear('house', 0, 1.85, 3.28, 0.15, 8, 0.05, SP.brassHi, 'z');
  k.ell('house', 0.32, 1.55, 3.3, 0.045, 0.045, 0.04, SP.brassHi, { radialSegs: 6, heightSegs: 4, metalness: 0.62 });
  for (const sx of [-1, 1]) {
    k.windowZ('house', sx * 2.65, 2.35, 3.07, 0.95, 1.1, { frame: SP.brass, glow: true });
    k.windowX('house', sx * 4.03, 2.35, 0.4, 0.95, 1.1, { frame: SP.brass, glow: true });
    k.ell('house', sx * 1.62, 2.72, 3.2, 0.12, 0.15, 0.12, SP.glow, { emissive: true, emissiveIntensity: 1.8, radialSegs: 8, heightSegs: 5 });
    k.box('house', sx * 1.62, 2.9, 3.14, 0.05, 0.05, 0.22, SP.ironLo);
  }
  // attic round window on the +Z roof slope
  k.polyExtrude('house', polyPolygon(0.42, 8), 0.14, SP.brass, { axis: 'x', pos: [0, 5.25, 2.28], rot: [0.78, 0, 0], metalness: 0.5 });
  k.ell('house', 0, 5.2, 2.4, 0.3, 0.3, 0.1, SP.glow, { emissive: true, emissiveIntensity: 1.3, radialSegs: 10, heightSegs: 5, rot: [0.78, 0, 0] });
  // drain pipe, barrel, crates
  k.pipe('house', [[4.06, 0.75, -0.9], [4.12, 2.6, -0.9], [4.08, 4.3, -0.9], [3.95, 4.55, -0.9]], 0.075, SP.copper);
  k.barrel('house', -3.65, 0.6, 3.5, 0.36, 0.86, SP.wood);
  k.crate('house', 3.6, 0.6, 3.35, 0.8, 0.72, 0.7, SP.wood);
  k.crate('house', 3.65, 1.32, 3.35, 0.56, 0.42, 0.52, SP.woodLo);
  const asset = k.finish('steampunk_structure_quarters', 'structure.quarters', 'Gubuk Pekerja Uap', 'building', 'prop_static', {
    partParents: { house: null, smoke: 'house' }, animations: swayIdle('smoke', 0.05, 0.8),
  });
  fitAndGround(asset, CONTRACT_TARGET_M['structure.quarters']);
  return asset;
}

export function buildDefenseTower(): P {
  const k = new SteamKit();
  // stepped octagonal stone base
  k.polyExtrude('tower', polyPolygon(4.78, 8, Math.PI / 8), 1.25, SP.stoneLo, { axis: 'y', pos: [0, 0.625, 0], roughness: 0.9 });
  k.polyExtrude('tower', polyPolygon(4.45, 8, Math.PI / 8), 1.3, SP.stone, { axis: 'y', pos: [0, 1.9, 0], roughness: 0.87 });
  k.polyExtrude('tower', polyPolygon(4.62, 8, Math.PI / 8), 0.22, SP.stoneHi, { axis: 'y', pos: [0, 2.66, 0], roughness: 0.82 });
  // brick shaft
  k.polyExtrude('tower', polyPolygon(3.35, 8, Math.PI / 8), 7.6, SP.brick, { axis: 'y', pos: [0, 6.52, 0], roughness: 0.86 });
  for (const [yy, col] of [[4.2, SP.stoneHi], [7.0, SP.brass], [9.85, SP.stoneHi]] as const) {
    k.polyExtrude('tower', polyPolygon(3.5, 8, Math.PI / 8), 0.3, col, { axis: 'y', pos: [0, yy, 0], metalness: col === SP.brass ? 0.55 : 0.05, roughness: col === SP.brass ? 0.42 : 0.82 });
  }
  // door on +Z
  k.archPanel('tower', 0, 0.5, 4.25, 1.65, 2.55, 0.22, SP.brass, { metalness: 0.5, roughness: 0.42 });
  k.archPanel('tower', 0, 0.6, 4.33, 1.3, 2.3, 0.18, SP.woodLo, { roughness: 0.8 });
  k.gear('tower', 0, 1.75, 4.46, 0.2, 8, 0.06, SP.brassHi, 'z');
  k.rivetsZ('tower', -0.56, 0.56, 2.7, 4.39, 5, SP.brassHi, 0.045);
  // windows + gear on +Z face, side lit windows on ±X
  k.windowZ('tower', 0, 5.2, 3.14, 0.9, 1.3, { frame: SP.brass, glow: true });
  k.windowZ('tower', 0, 8.35, 3.14, 0.9, 1.3, { frame: SP.brass, glow: true });
  k.gear('tower', 0, 6.72, 3.24, 0.62, 12, 0.13, SP.brassHi, 'z');
  for (const sx of [-1, 1]) {
    k.windowX('tower', sx * 3.14, 6.7, 0, 0.95, 1.4, { frame: SP.brass, glow: true });
    k.windowX('tower', sx * 3.14, 8.9, 0, 0.85, 1.1, { frame: SP.brass, glow: true });
    k.gear('tower', sx * 3.22, 5.0, 0.9, 0.36, 10, 0.1, SP.brass, 'x');
  }
  // copper service pipe + gauge
  k.pipe('tower', [[2.2, 1.0, 3.1], [2.55, 4.5, 2.4], [2.5, 8.6, 2.3], [2.1, 10.3, 2.1]], 0.095, SP.copper);
  k.torus('tower', 2.55, 5.6, 2.4, 0.15, 0.04, SP.brassHi, { rot: [0.2, 0, Math.PI / 2], metalness: 0.62 });
  // gallery platform
  k.polyExtrude('tower', polyPolygon(4.28, 8, Math.PI / 8), 0.5, SP.stoneHi, { axis: 'y', pos: [0, 10.75, 0], roughness: 0.82 });
  k.polyExtrude('tower', polyPolygon(4.4, 8, Math.PI / 8), 0.16, SP.brass, { axis: 'y', pos: [0, 10.48, 0], metalness: 0.55, roughness: 0.42 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const px = Math.sin(a) * 3.95, pz = Math.cos(a) * 3.95;
    k.cyl('tower', px, 11.0, pz, 0.085, 0.06, 0.86, SP.ironHi, { radialSegments: 6, metalness: 0.5 });
    k.ell('tower', px, 11.92, pz, 0.09, 0.09, 0.09, SP.brassHi, { radialSegs: 6, heightSegs: 4, metalness: 0.62 });
    if (i % 2 === 0) k.box('tower', px * 1.05, 11.3, pz * 1.05, 0.72, 0.52, 0.34, SP.brick, { bevel: 0.03, roughness: 0.85, rot: [0, a, 0] });
  }
  // lantern room (glass + brass frame + glowing beacon)
  k.polyExtrude('tower', polyPolygon(2.32, 8, Math.PI / 8), 2.7, SP.glass, { axis: 'y', pos: [0, 12.45, 0], glass: true, opacity: 0.58, roughness: 0.25, emissive: true, emissiveIntensity: 0.55 });
  k.ell('tower', 0, 12.45, 0, 1.15, 1.25, 1.15, SP.glow, { emissive: true, emissiveIntensity: 2.1, radialSegs: 12, heightSegs: 7, opacity: 0.88 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const px = Math.sin(a) * 2.38, pz = Math.cos(a) * 2.38;
    k.cyl('tower', px, 11.1, pz, 0.1, 0.09, 2.72, SP.brass, { radialSegments: 6, metalness: 0.6, roughness: 0.4 });
  }
  k.polyExtrude('tower', polyPolygon(2.62, 8, Math.PI / 8), 0.3, SP.brass, { axis: 'y', pos: [0, 11.18, 0], metalness: 0.58, roughness: 0.4 });
  k.polyExtrude('tower', polyPolygon(2.62, 8, Math.PI / 8), 0.32, SP.brassHi, { axis: 'y', pos: [0, 13.82, 0], metalness: 0.58, roughness: 0.4 });
  // copper conical roof + finial
  k.polyLathe('tower', 0, 0, [[3.35, 0], [3.05, 0.35], [2.3, 0.95], [1.4, 1.6], [0.55, 2.15], [0.1, 2.42]], SP.roofCopper, { y0: 13.95, radialSegments: 12, metalness: 0.42, roughness: 0.54 });
  k.cyl('tower', 0, 16.3, 0, 0.11, 0.04, 0.5, SP.brassHi, { radialSegments: 8, metalness: 0.64 });
  k.gear('tower', 0, 16.6, 0.05, 0.26, 10, 0.08, SP.brassHi, 'z');
  k.ell('tower', 0, 16.92, 0, 0.15, 0.15, 0.15, SP.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.66 });
  // banner on gallery
  k.cyl('flag', -3.1, 11.1, 2.65, 0.045, 0.035, 2.5, SP.ironHi, { radialSegments: 6, metalness: 0.55 });
  for (let i = 0; i < 4; i++) k.box('flag', -3.1 + 0.28 + i * 0.2, 13.25 - i * 0.04, 2.65, 0.22, 0.8 - i * 0.1, 0.045, i % 2 ? SP.brassLo : SP.clothRed, { roughness: 0.84 });
  k.ell('flag', -3.1, 13.68, 2.65, 0.07, 0.07, 0.07, SP.brassHi, { radialSegs: 8, heightSegs: 4, metalness: 0.64 });
  const asset = k.finish('steampunk_structure_defense_tower', 'structure.defense_tower', 'Menara Pengawas Mercusuar Uap', 'building', 'prop_static', {
    partParents: { tower: null, flag: 'tower' }, animations: swayIdle('flag', 0.055, 0.85),
  });
  fitAndGround(asset, CONTRACT_TARGET_M['structure.defense_tower']);
  return asset;
}

export function buildBarracks(): P {
  const k = new SteamKit();
  k.box('barracks', 0, 0.4, 0, 12.0, 0.8, 8.0, SP.stone, { bevel: 0.07, roughness: 0.88 });
  k.box('barracks', 0, 0.86, 0, 11.7, 0.14, 7.7, SP.stoneHi, { bevel: 0.04, roughness: 0.82 });
  k.box('barracks', 0, 3.0, -0.2, 11.0, 4.2, 6.4, SP.brick, { bevel: 0.06, roughness: 0.86 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.box('barracks', sx * 5.35, 3.0, -0.2 + sz * 3.05, 0.62, 4.2, 0.62, SP.stoneHi, { bevel: 0.05, roughness: 0.84 });
  }
  k.box('barracks', 0, 5.16, -0.2, 11.2, 0.22, 6.6, SP.brass, { bevel: 0.04, metalness: 0.55, roughness: 0.42 });
  k.box('barracks', 0, 5.38, -0.2, 11.4, 0.18, 6.8, SP.stoneHi, { bevel: 0.04, roughness: 0.82 });
  // copper roof with ridge along X
  k.slopedRoofX('barracks', 0, 5.46, -0.2, 11.0, 6.6, 2.3, SP.roofCopper, { cap: SP.brassHi, overhang: 0.35 });
  // roof vents (brass lanterns) along the ridge
  for (const sx of [-1, 1]) {
    k.box('barracks', sx * 3.5, 7.18, -0.2, 0.8, 0.55, 0.9, SP.brassLo, { bevel: 0.05, metalness: 0.5 });
    k.roofGableZ('barracks', sx * 3.5, 7.46, -0.2, 0.82, 0.86, 0.36, SP.roofRust, { cap: SP.brass, overhang: 0.12 });
  }
  // central clock cupola
  k.box('barracks', 0, 8.05, -0.2, 2.5, 1.55, 2.5, SP.brickHi, { bevel: 0.06, roughness: 0.85 });
  k.box('barracks', 0, 7.22, -0.2, 2.8, 0.2, 2.8, SP.stoneHi, { bevel: 0.04, roughness: 0.82 });
  k.clock('barracks', 0, 8.1, 1.06, 0.56);
  k.roofGableZ('barracks', 0, 8.88, -0.2, 2.4, 2.4, 0.78, SP.roofCopper, { cap: SP.brassHi, overhang: 0.2 });
  k.cyl('barracks', 0, 9.66, -0.2, 0.08, 0.03, 0.32, SP.brassHi, { radialSegments: 8, metalness: 0.64 });
  k.gear('barracks', 0, 9.82, -0.14, 0.2, 10, 0.07, SP.brassHi, 'z');
  // chimneys + smoke
  for (const sx of [-1, 1]) {
    k.chimney('barracks', sx * 3.9, 5.85, -2.6, 0.33, 2.55, SP.brick, { cap: SP.brass });
    k.smoke('smoke', sx * 3.9, 8.48, -2.6, 0.25, 3);
  }
  // main double door +Z with stone porch
  k.archPanel('barracks', 0, 0.86, 3.05, 2.5, 3.2, 0.2, SP.brass, { metalness: 0.5, roughness: 0.42 });
  k.archPanel('barracks', 0, 0.96, 3.13, 2.1, 2.94, 0.18, SP.woodLo, { roughness: 0.8 });
  k.pbox('barracks', 0, 2.4, 3.24, 0.08, 2.7, 0.05, SP.ironLo);
  for (const yy of [1.3, 2.5, 3.5]) k.pbox('barracks', 0, yy, 3.25, 2.0, 0.12, 0.06, SP.brassLo, { metalness: 0.58 });
  k.gear('barracks', -0.5, 2.4, 3.3, 0.24, 8, 0.05, SP.brassHi, 'z');
  k.gear('barracks', 0.5, 2.4, 3.3, 0.24, 8, 0.05, SP.brassHi, 'z');
  for (let i = 0; i < 3; i++) k.box('barracks', 0, 0.95 - i * 0.12, 3.55 + i * 0.38, 3.2 + i * 0.3, 0.16, 0.42, SP.stoneHi, { bevel: 0.04, roughness: 0.84 });
  for (const sx of [-1, 1]) {
    k.cyl('barracks', sx * 1.85, 0.86, 4.05, 0.13, 0.105, 3.4, SP.stoneHi, { radialSegments: 10, roughness: 0.82 });
    k.torus('barracks', sx * 1.85, 4.12, 4.05, 0.15, 0.045, SP.brass, { metalness: 0.58 });
    k.windowZ('barracks', sx * 3.85, 2.95, 3.02, 1.05, 1.35, { frame: SP.brass, glow: true });
    k.windowX('barracks', sx * 5.53, 2.95, -0.2, 1.25, 1.3, { frame: SP.brass, glow: true });
    k.windowX('barracks', sx * 5.53, 2.95, 1.6, 0.85, 1.2, { frame: SP.brass, glow: true });
    k.windowX('barracks', sx * 5.53, 2.95, -2.0, 0.85, 1.2, { frame: SP.brass, glow: true });
  }
  k.slopedRoofX('barracks', 0, 4.26, 3.6, 4.1, 1.9, 0.56, SP.roofRust, { overhang: 0.2, cap: SP.brass });
  // training dummies / weapon rack / crates out front
  k.cyl('barracks', -4.4, 0.8, 3.55, 0.08, 0.07, 1.5, SP.wood, { radialSegments: 8, roughness: 0.78 });
  k.box('barracks', -4.4, 2.05, 3.55, 0.56, 0.62, 0.3, SP.canvasLo, { bevel: 0.08, roughness: 0.95 });
  k.box('barracks', -4.4, 2.32, 3.55, 0.86, 0.12, 0.16, SP.wood, { bevel: 0.03 });
  k.ell('barracks', -4.4, 2.56, 3.55, 0.17, 0.19, 0.17, SP.clothRed, { radialSegs: 8, heightSegs: 5 });
  for (const sx of [-1, 1]) k.box('barracks', 4.35 + sx * 0.5, 1.38, 3.6, 0.08, 1.2, 0.08, SP.woodLo, { rot: [0, 0, sx * 0.12] });
  k.box('barracks', 4.35, 1.78, 3.6, 1.25, 0.1, 0.16, SP.wood, { bevel: 0.025 });
  for (let i = 0; i < 3; i++) k.cylBetween('barracks', 4.0 + i * 0.36, 0.86, 3.6, 4.02 + i * 0.36, 2.42, 3.58, 0.04, 0.03, i === 1 ? SP.steel : SP.woodHi, { radialSegments: 6 });
  k.crate('barracks', 4.5, 0.8, 2.4, 0.8, 0.72, 0.72, SP.wood);
  k.barrel('barracks', 5.05, 0.8, 3.3, 0.32, 0.76, SP.woodLo);
  // banners ('flag') on the front pilasters
  for (const sx of [-1, 1]) {
    k.cyl('flag', sx * 5.35, 5.5, 3.36, 0.045, 0.035, 2.65, SP.ironHi, { radialSegments: 6, metalness: 0.55 });
    for (let i = 0; i < 4; i++) k.box('flag', sx * 5.35, 7.65 - i * 0.38, 3.39, 1.0 - i * 0.1, 0.38, 0.045, i % 2 ? SP.brassLo : SP.clothRed, { roughness: 0.84 });
  }
  const asset = k.finish('steampunk_structure_barracks', 'structure.barracks', 'Barak Pasukan Kuningan', 'building', 'prop_static', {
    partParents: { barracks: null, smoke: 'barracks', flag: 'barracks' }, animations: swayIdle('flag', 0.05, 0.85),
  });
  fitAndGround(asset, CONTRACT_TARGET_M['structure.barracks']);
  return asset;
}

export function buildSupplyDepot(): P {
  const k = new SteamKit();
  k.box('depot', 0, 0.35, 0, 9.0, 0.7, 9.0, SP.stone, { bevel: 0.06, roughness: 0.88 });
  k.box('depot', 0, 0.76, 0, 8.7, 0.12, 8.7, SP.stoneHi, { bevel: 0.04, roughness: 0.82 });
  // warehouse hall
  k.box('depot', -1.1, 3.1, -0.4, 6.2, 4.6, 6.4, SP.brick, { bevel: 0.06, roughness: 0.86 });
  k.box('depot', -1.1, 1.95, -0.4, 6.28, 0.16, 6.48, SP.woodLo, { bevel: 0.03, roughness: 0.8 });
  k.box('depot', -1.1, 5.4, -0.4, 6.4, 0.2, 6.6, SP.brass, { bevel: 0.04, metalness: 0.55, roughness: 0.42 });
  // barrel-vault copper roof (axis X)
  k.vaultRoofX('depot', -1.1, 5.42, -0.4, 6.2, 6.4, 1.6, SP.roofCopper, { overhang: 0.3, segs: 12 });
  for (const x of [-3.9, -1.1, 1.7]) {
    k.box('depot', x, 5.46, -0.4, 0.22, 0.12, 6.7, SP.brassLo, { bevel: 0.025, metalness: 0.55 });
  }
  // big sliding door + braces on +Z
  k.box('depot', -1.1, 2.55, 2.86, 3.4, 3.5, 0.16, SP.woodLo, { bevel: 0.045, roughness: 0.8 });
  for (const d of [-1, 1]) k.box('depot', -1.1, 2.55, 2.95, 3.2, 0.2, 0.08, SP.brassLo, { rot: [0, 0, d * 0.78], bevel: 0.025, metalness: 0.55 });
  k.box('depot', -2.72, 2.55, 2.93, 0.18, 3.45, 0.1, SP.brass, { bevel: 0.03, metalness: 0.56 });
  k.box('depot', 0.52, 2.55, 2.93, 0.18, 3.45, 0.1, SP.brass, { bevel: 0.03, metalness: 0.56 });
  k.gear('depot', -1.1, 2.6, 3.0, 0.42, 12, 0.07, SP.brassHi, 'z');
  k.box('depot', -1.1, 4.42, 2.9, 4.2, 0.16, 0.18, SP.ironHi, { bevel: 0.035, metalness: 0.5 });
  // lit windows on hall
  k.windowZ('depot', -3.35, 3.3, 2.83, 0.7, 0.95, { frame: SP.brass, glow: true });
  k.windowX('depot', 2.02, 3.3, -1.2, 1.1, 1.2, { frame: SP.brass, glow: true });
  k.windowX('depot', 2.02, 3.3, 0.7, 1.1, 1.2, { frame: SP.brass, glow: true });
  // tall brass silo / water tower on the right
  k.polyLathe('depot', 3.18, -2.1, [[1.36, 0], [1.36, 6.85], [1.26, 7.25], [0.92, 7.85], [0.42, 8.38], [0.08, 8.7]], SP.brass, { y0: 0.82, radialSegments: 14, metalness: 0.48, roughness: 0.42 });
  for (const yy of [2.1, 4.3, 6.4]) k.torus('depot', 3.18, yy, -2.1, 1.38, 0.055, SP.brassLo, { metalness: 0.6 });
  k.gear('depot', 3.18, 3.3, -0.72, 0.36, 10, 0.08, SP.brassHi, 'z');
  k.cyl('depot', 3.18, 9.5, -2.1, 0.1, 0.04, 0.5, SP.brassHi, { radialSegments: 8, metalness: 0.64 });
  k.ell('depot', 3.18, 9.98, -2.1, 0.14, 0.14, 0.14, SP.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.66 });
  // silo ladder (right side) & connecting pipe
  for (const zz of [-2.45, -1.75]) k.box('depot', 4.62, 4.2, zz, 0.07, 6.9, 0.07, SP.ironHi, { metalness: 0.5 });
  for (let i = 0; i < 11; i++) k.box('depot', 4.62, 1.2 + i * 0.62, -2.1, 0.06, 0.06, 0.74, SP.ironHi);
  k.pipe('depot', [[2.05, 4.9, -1.6], [2.45, 5.2, -1.7], [2.7, 5.0, -1.9]], 0.09, SP.copper);
  // chimney + smoke on hall roof
  k.chimney('depot', -3.45, 5.55, -2.25, 0.24, 1.35, SP.ironHi, { cap: SP.brass });
  k.smoke('smoke', -3.45, 6.96, -2.25, 0.2, 3);
  // goods: crates + barrels
  k.crate('depot', 3.2, 0.82, 2.95, 0.86, 0.78, 0.82, SP.wood);
  k.crate('depot', 4.08, 0.82, 2.82, 0.74, 0.66, 0.74, SP.woodLo);
  k.crate('depot', 3.45, 1.6, 2.95, 0.6, 0.46, 0.58, SP.woodLo);
  k.barrel('depot', 2.15, 0.82, 3.55, 0.35, 0.82, SP.wood);
  k.barrel('depot', -3.85, 0.82, 3.55, 0.37, 0.86, SP.woodLo);
  k.barrel('depot', -4.25, 0.82, 2.75, 0.32, 0.76, SP.wood);
  k.crate('depot', -3.55, 0.82, 2.65, 0.76, 0.7, 0.7, SP.wood);
  k.crate('depot', -3.8, 1.52, 3.35, 0.62, 0.5, 0.6, SP.woodLo);
  const asset = k.finish('steampunk_structure_supply_depot', 'structure.supply_depot', 'Gudang Perbekalan Silo Uap', 'building', 'prop_static', {
    partParents: { depot: null, smoke: 'depot' }, animations: swayIdle('smoke', 0.05, 0.8),
  });
  fitAndGround(asset, CONTRACT_TARGET_M['structure.supply_depot']);
  return asset;
}
