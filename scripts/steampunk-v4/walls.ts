/** Walls, main gate, bridge and low resource field for Kerajaan Steampunk. */
import { SP, SteamKit } from './kit.ts';
import { fitAndGround, CONTRACT_TARGET_M } from '../v4/contract.ts';
import { swayIdle } from './anim.ts';
import { polyPolygon, polyArch, type MatOpts, type P, type Vec2 } from '../v4/kit.ts';

function wallRun(axis: 'x' | 'z'): P {
  const k = new SteamKit();
  const L = 16.4, D = 3.2;
  const B = (u: number, y: number, v: number, su: number, sy: number, sv: number, color: string, o: MatOpts = {}) =>
    axis === 'x' ? k.box('wall', u, y, v, su, sy, sv, color, o) : k.box('wall', v, y, u, sv, sy, su, color, o);
  const T = (u: number, y0: number, v: number, sb: number, db: number, st: number, dt: number, h: number, color: string, o: MatOpts = {}) =>
    axis === 'x' ? k.taper('wall', u, y0, v, sb, db, st, dt, h, color, o) : k.taper('wall', v, y0, u, db, sb, dt, st, h, color, o);
  // stone plinth + brick body
  B(0, 0.65, 0, L, 1.3, D, SP.stone, { roughness: 0.88 });
  B(0, 0.22, 0, L + 0.06, 0.44, D + 0.06, SP.stoneLo, { bevel: 0.06, roughness: 0.9 });
  B(0, 1.32, 0, L + 0.04, 0.16, D + 0.04, SP.stoneHi, { bevel: 0.04, roughness: 0.82 });
  B(0, 3.4, 0, L - 0.2, 4.16, D - 0.7, SP.brick, { bevel: 0.05, roughness: 0.86 });
  B(0, 5.5, 0, L, 0.28, D - 0.28, SP.stoneHi, { bevel: 0.05, roughness: 0.82 });
  B(0, 5.7, 0, L, 0.12, D - 0.16, SP.brass, { bevel: 0.03, metalness: 0.55, roughness: 0.42 });
  B(0, 5.82, 0, L, 0.14, D - 1.0, SP.stoneHi, { bevel: 0.03, roughness: 0.82 });
  // parapets + crenellations
  for (const sv of [-1, 1]) {
    B(0, 6.04, sv * 1.1, L, 0.36, 0.46, SP.brickHi, { bevel: 0.04, roughness: 0.84 });
    if (axis === 'x') k.merlonsX('wall', -L / 2 + 0.25, L / 2 - 0.25, 6.2, sv * 1.1, 0.46, 12, SP.brick, 0.76, 0.82, SP.brass);
    else k.merlonsZ('wall', -L / 2 + 0.25, L / 2 - 0.25, 6.2, sv * 1.1, 0.46, 12, SP.brick, 0.76, 0.82, SP.brass);
    for (const su of [-1, 1]) B(su * (L / 2 - 0.4), 6.5, sv * 1.1, 0.7, 0.95, 0.7, SP.stone, { bevel: 0.05, roughness: 0.84 });
  }
  // brass end finials
  for (const su of [-1, 1]) for (const sv of [-1, 1]) {
    const u = su * (L / 2 - 0.4), v = sv * 1.1;
    B(u, 7.12, v, 0.3, 0.3, 0.3, SP.brass, { bevel: 0.05, metalness: 0.6 });
    B(u, 7.33, v, 0.18, 0.14, 0.18, SP.brassHi, { bevel: 0.04, metalness: 0.64 });
    if (axis === 'x') k.gear('wall', u, 7.25, v + sv * 0.16, 0.16, 8, 0.08, SP.brassHi, 'z');
    else k.gear('wall', v + sv * 0.16, 7.25, u, 0.16, 8, 0.08, SP.brassHi, 'x');
  }
  // buttresses on front (+v)
  for (const u of [-5.6, -1.9, 1.9, 5.6]) {
    T(u, 0.35, 1.28, 1.05, 0.62, 0.78, 0.36, 4.75, SP.stone, { roughness: 0.86 });
    B(u, 5.2, 1.32, 0.86, 0.2, 0.46, SP.brassLo, { bevel: 0.03, metalness: 0.55 });
  }
  // copper pipe + collars
  const pf = 1.5;
  if (axis === 'x') k.cylBetween('wall', -7.2, 2.2, pf, 7.2, 2.2, pf, 0.11, 0.11, SP.copper, { radialSegments: 10, metalness: 0.55, roughness: 0.44 });
  else k.cylBetween('wall', pf, 2.2, -7.2, pf, 2.2, 7.2, 0.11, 0.11, SP.copper, { radialSegments: 10, metalness: 0.55, roughness: 0.44 });
  for (const u of [-6.4, -3.1, 0, 3.1, 6.4]) {
    if (axis === 'x') k.torus('wall', u, 2.2, pf, 0.145, 0.04, SP.brassHi, { rot: [Math.PI / 2, 0, 0], metalness: 0.62 });
    else k.torus('wall', pf, 2.2, u, 0.145, 0.04, SP.brassHi, { rot: [0, 0, Math.PI / 2], metalness: 0.62 });
  }
  if (axis === 'x') {
    k.torus('wall', -3.9, 2.75, 1.45, 0.2, 0.045, SP.brassHi, { rot: [Math.PI / 2, 0, 0], metalness: 0.62 });
    k.cylBetween('wall', -3.9, 2.2, 1.45, -3.9, 2.65, 1.45, 0.06, 0.06, SP.brass, { radialSegments: 8 });
  } else {
    k.torus('wall', 1.45, 2.75, -3.9, 0.2, 0.045, SP.brassHi, { rot: [0, 0, Math.PI / 2], metalness: 0.62 });
    k.cylBetween('wall', 1.45, 2.2, -3.9, 1.45, 2.65, -3.9, 0.06, 0.06, SP.brass, { radialSegments: 8 });
  }
  // gear emblems + arrow slits on front face
  for (const u of [-4.4, 4.4]) {
    if (axis === 'x') k.gear('wall', u, 3.9, 1.42, 0.52, 12, 0.14, SP.brass, 'z');
    else k.gear('wall', 1.42, 3.9, u, 0.52, 12, 0.14, SP.brass, 'x');
  }
  for (const u of [-2.6, 0, 2.6, 6.1, -6.1]) {
    B(u, 3.7, 1.44, 0.36, 0.92, 0.06, SP.brassHi, { bevel: 0.02, metalness: 0.55 });
    B(u, 3.7, 1.48, 0.15, 0.68, 0.06, SP.ironLo, { bevel: 0.015 });
  }
  // rear pipe (back face)
  if (axis === 'x') k.cylBetween('wall', -7.2, 3.0, -1.5, 7.2, 3.0, -1.5, 0.09, 0.09, SP.ironHi, { radialSegments: 8, metalness: 0.5 });
  else k.cylBetween('wall', -1.5, 3.0, -7.2, -1.5, 3.0, 7.2, 0.09, 0.09, SP.ironHi, { radialSegments: 8, metalness: 0.5 });
  // hanging banner ('flag') centered on front
  const fv = 1.58;
  if (axis === 'x') k.cyl('flag', 0, 4.4, fv, 0.045, 0.04, 2.9, SP.ironHi, { radialSegments: 6, metalness: 0.55 });
  else k.cyl('flag', fv, 4.4, 0, 0.045, 0.04, 2.9, SP.ironHi, { radialSegments: 6, metalness: 0.55 });
  for (let i = 0; i < 4; i++) {
    const yy = 6.88 - i * 0.42;
    B(0, yy, fv + 0.01, 1.16 - i * 0.11, 0.42, 0.05, i % 2 ? SP.clothRed : SP.brassLo, { roughness: 0.84 });
  }
  if (axis === 'x') k.ell('flag', 0, 7.34, fv, 0.08, 0.08, 0.08, SP.brassHi, { radialSegs: 8, heightSegs: 4, metalness: 0.64 });
  else k.ell('flag', fv, 7.34, 0, 0.08, 0.08, 0.08, SP.brassHi, { radialSegs: 8, heightSegs: 4, metalness: 0.64 });
  if (axis === 'x') k.gear('flag', 0, 6.12, fv + 0.055, 0.24, 8, 0.05, SP.brassHi, 'z');
  else k.gear('flag', fv + 0.055, 6.12, 0, 0.24, 8, 0.05, SP.brassHi, 'x');

  const reg = axis === 'x' ? 'wall.perimeter_h' : 'wall.perimeter_v';
  const asset = k.finish(
    axis === 'x' ? 'steampunk_wall_perimeter_h' : 'steampunk_wall_perimeter_v', reg,
    axis === 'x' ? 'Tembok Benteng Kuningan' : 'Tembok Benteng Kuningan (Sisi)', 'building', 'prop_static',
    { partParents: { wall: null, flag: 'wall' }, animations: swayIdle('flag', 0.045, 0.85) },
  );
  fitAndGround(asset, CONTRACT_TARGET_M[reg]);
  return asset;
}
export const buildWallH = (): P => wallRun('x');
export const buildWallV = (): P => wallRun('z');

export function buildCornerBastion(): P {
  const k = new SteamKit();
  const tx = -3.4, tz = -3.4;
  // octagonal corner tower
  k.polyExtrude('bastion', polyPolygon(2.25, 8, Math.PI / 8), 5.3, SP.stone, { axis: 'y', pos: [tx, 2.65, tz], roughness: 0.86 });
  k.polyExtrude('bastion', polyPolygon(2.1, 8, Math.PI / 8), 1.2, SP.stoneLo, { axis: 'y', pos: [tx, 0.6, tz], roughness: 0.9 });
  k.polyExtrude('bastion', polyPolygon(1.96, 8, Math.PI / 8), 1.5, SP.brick, { axis: 'y', pos: [tx, 5.6, tz], roughness: 0.85 });
  k.polyExtrude('bastion', polyPolygon(2.08, 8, Math.PI / 8), 0.3, SP.brass, { axis: 'y', pos: [tx, 5.16, tz], metalness: 0.55, roughness: 0.42 });
  k.polyExtrude('bastion', polyPolygon(2.36, 8, Math.PI / 8), 0.36, SP.stoneHi, { axis: 'y', pos: [tx, 6.58, tz], roughness: 0.82 });
  // battlements around the top
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const px = tx + Math.sin(a) * 2.14, pz = tz + Math.cos(a) * 2.14;
    k.box('bastion', px, 6.98, pz, 0.78, 0.52, 0.42, SP.brickHi, { bevel: 0.04, roughness: 0.84, rot: [0, a, 0] });
    k.box('bastion', px, 7.28, pz, 0.68, 0.08, 0.36, SP.brass, { bevel: 0.02, metalness: 0.58, rot: [0, a, 0] });
  }
  const domeTop = k.onionDome('bastion', tx, 6.76, tz, 1.62, 0.82, SP.roofCopper);
  // tower windows + door + gears
  k.archPanel('bastion', tx, 1.0, tz + 2.0, 0.9, 1.7, 0.25, SP.ironLo, { roughness: 0.6, metalness: 0.3 });
  k.archPanel('bastion', tx, 0.9, tz + 2.06, 0.62, 1.46, 0.2, SP.woodLo, { roughness: 0.8 });
  k.rivetsZ('bastion', tx - 0.3, tx + 0.3, 1.9, tz + 2.16, 4, SP.brassHi, 0.035);
  for (const yy of [3.4, 4.6]) {
    k.box('bastion', tx, yy, tz + 2.02, 0.34, 0.78, 0.1, SP.brassHi, { bevel: 0.025, metalness: 0.55 });
    k.box('bastion', tx, yy, tz + 2.07, 0.15, 0.58, 0.06, SP.ironLo);
  }
  k.gear('bastion', tx + 2.05, 3.9, tz + 1.0, 0.42, 12, 0.12, SP.brass, 'x');
  k.gear('bastion', tx + 1.05, 3.9, tz + 2.0, 0.42, 12, 0.12, SP.brass, 'z');
  // wings: +X and +Z (brick walls with battlements)
  const wings: Array<{ axis: 'x' | 'z'; c: number; len: number; other: number }> = [
    { axis: 'x', c: -1.9 + 3.55, len: 7.1, other: -3.6 }, // x -1.9..5.2, along X, centered z=-3.6
    { axis: 'z', c: -1.9 + 3.55, len: 7.1, other: -3.6 }, // z -1.9..5.2, along Z, centered x=-3.6
  ];
  for (const w of wings) {
    const B = (u: number, y: number, v: number, su: number, sy: number, sv: number, color: string, o: MatOpts = {}) =>
      w.axis === 'x' ? k.box('bastion', u, y, v, su, sy, sv, color, o) : k.box('bastion', v, y, u, sv, sy, su, color, o);
    const lo = w.c - w.len / 2, hi = w.c + w.len / 2;
    B(w.c, 0.6, w.other, w.len, 1.2, 2.8, SP.stone, { roughness: 0.88 });
    B(w.c, 3.15, w.other, w.len - 0.15, 3.9, 2.2, SP.brick, { bevel: 0.05, roughness: 0.86 });
    B(w.c, 5.16, w.other, w.len, 0.26, 2.7, SP.stoneHi, { bevel: 0.04, roughness: 0.82 });
    B(w.c, 5.34, w.other, w.len, 0.11, 2.5, SP.brass, { bevel: 0.025, metalness: 0.55 });
    B(w.c, 5.46, w.other, w.len, 0.14, 1.5, SP.stoneHi, { bevel: 0.03, roughness: 0.82 });
    for (const sv of [-1, 1]) {
      B(w.c, 5.7, w.other + sv * 0.9, w.len, 0.34, 0.44, SP.brickHi, { bevel: 0.035, roughness: 0.84 });
      if (w.axis === 'x') k.merlonsX('bastion', lo + 0.2, hi - 0.2, 5.86, w.other + sv * 0.9, 0.44, 6, SP.brick, 0.68, 0.78, SP.brass);
      else k.merlonsZ('bastion', lo + 0.2, hi - 0.2, 5.86, w.other + sv * 0.9, 0.44, 6, SP.brick, 0.68, 0.78, SP.brass);
    }
    // pipe + slits on outer faces
    const fv = w.other + 1.38;
    if (w.axis === 'x') {
      k.cylBetween('bastion', lo + 0.3, 2.0, fv, hi - 0.3, 2.0, fv, 0.09, 0.09, SP.copper, { radialSegments: 8, metalness: 0.55 });
      k.box('bastion', (lo + hi) / 2 - 1.1, 3.6, w.other + 1.14, 0.34, 0.76, 0.08, SP.brassHi, { bevel: 0.02, metalness: 0.55 });
      k.box('bastion', (lo + hi) / 2 - 1.1, 3.6, w.other + 1.18, 0.15, 0.58, 0.05, SP.ironLo);
    } else {
      k.cylBetween('bastion', fv, 2.0, lo + 0.3, fv, 2.0, hi - 0.3, 0.09, 0.09, SP.copper, { radialSegments: 8, metalness: 0.55 });
      k.box('bastion', w.other + 1.14, 3.6, (lo + hi) / 2 - 1.1, 0.08, 0.76, 0.34, SP.brassHi, { bevel: 0.02, metalness: 0.55 });
      k.box('bastion', w.other + 1.18, 3.6, (lo + hi) / 2 - 1.1, 0.05, 0.58, 0.15, SP.ironLo);
    }
  }
  // flag pole + banner on tower top (front)
  k.cyl('flag', tx + 0.6, 7.4, tz + 0.6, 0.045, 0.035, 1.25, SP.ironHi, { radialSegments: 6, metalness: 0.55 });
  for (let i = 0; i < 3; i++) k.box('flag', tx + 0.6 + 0.28 + i * 0.2, 8.34 - i * 0.04, tz + 0.6, 0.22, 0.5 - i * 0.06, 0.04, i % 2 ? SP.brassLo : SP.clothRed, { roughness: 0.84 });
  k.ell('flag', tx + 0.6, 8.7, tz + 0.6, 0.07, 0.07, 0.07, SP.brassHi, { radialSegs: 8, heightSegs: 4, metalness: 0.64 });
  const asset = k.finish('steampunk_wall_corner_bastion', 'wall.corner_bastion', 'Menara Sudut Benteng Uap', 'building', 'prop_static', {
    partParents: { bastion: null, flag: 'bastion' }, animations: swayIdle('flag', 0.05, 0.85),
  });
  fitAndGround(asset, CONTRACT_TARGET_M['wall.corner_bastion']);
  return asset;
}

export function buildBarricade(): P {
  const k = new SteamKit();
  // timber base logs
  for (const [yy, zz, r] of [[0.45, 0.3, 0.27], [0.45, -0.3, 0.27], [0.92, 0.12, 0.22]] as const) {
    k.cylBetween('barricade', -6.2, yy, zz, 6.2, yy, zz, r, r, SP.wood, { radialSegments: 10, roughness: 0.82 });
  }
  for (const x of [-5.4, -2.7, 0, 2.7, 5.4]) {
    k.torus('barricade', x, 0.45, 0.3, 0.29, 0.05, SP.brassLo, { rot: [0, 0, Math.PI / 2], metalness: 0.55 });
    k.torus('barricade', x, 0.45, -0.3, 0.29, 0.05, SP.brassLo, { rot: [0, 0, Math.PI / 2], metalness: 0.55 });
  }
  // steel chevaux-de-frise frames
  for (const x of [-4.9, -2.45, 0, 2.45, 4.9]) {
    k.box('barricade', x, 2.0, 0, 0.24, 0.24, 3.5, SP.ironHi, { bevel: 0.04, rot: [0.78, 0, 0], metalness: 0.5 });
    k.box('barricade', x, 2.0, 0, 0.24, 0.24, 3.5, SP.ironHi, { bevel: 0.04, rot: [-0.78, 0, 0], metalness: 0.5 });
    for (const [sy, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
      k.ell('barricade', x, 2.0 + sy * 1.2, sz * 1.2, 0.17, 0.17, 0.2, SP.brassHi, { radialSegs: 6, heightSegs: 4, metalness: 0.55 });
    }
  }
  // sandbags at the front
  for (let i = 0; i < 7; i++) {
    const x = -5.4 + i * 1.55 + (i % 2 ? 0.4 : 0);
    k.ell('barricade', x, 0.25, 0.92, 0.62, 0.24, 0.34, SP.canvasLo, { radialSegs: 8, heightSegs: 5, roughness: 0.95 });
    if (i % 2 === 0) k.ell('barricade', x + 0.25, 0.62, 0.9, 0.56, 0.22, 0.32, SP.canvas, { radialSegs: 8, heightSegs: 5, roughness: 0.95 });
  }
  // central steam boiler + pipe + gear
  k.boiler('barricade', 0, 1.2, -0.05, 0.56, 1.5, SP.copper);
  k.gear('barricade', 0, 2.1, 0.5, 0.3, 10, 0.08, SP.brassHi, 'z');
  k.chimney('barricade', 0, 3.2, -0.1, 0.16, 1.25, SP.ironHi, { cap: SP.brass });
  k.smoke('smoke', 0, 4.52, -0.12, 0.22, 3);
  k.pipe('barricade', [[0.5, 1.45, 0.1], [2.2, 1.35, 0.35], [4.4, 1.3, 0.35]], 0.08, SP.copper);
  k.pipe('barricade', [[-0.5, 1.45, 0.1], [-2.2, 1.35, 0.35], [-4.4, 1.3, 0.35]], 0.08, SP.copper);
  k.crate('barricade', 5.55, 0.08, 0.55, 0.85, 0.85, 0.8, SP.wood);
  k.barrel('barricade', -5.55, 0.08, 0.58, 0.36, 0.9, SP.woodLo);
  // banner pole
  k.cyl('flag', 0.95, 2.2, 0.42, 0.045, 0.035, 3.25, SP.ironHi, { radialSegments: 6, metalness: 0.55 });
  for (let i = 0; i < 3; i++) k.box('flag', 0.95 + 0.3 + i * 0.22, 5.04 - i * 0.04, 0.42, 0.24, 0.52 - i * 0.06, 0.045, i % 2 ? SP.brassLo : SP.clothRed, { roughness: 0.84 });
  k.ell('flag', 0.95, 5.5, 0.42, 0.075, 0.075, 0.075, SP.brassHi, { radialSegs: 8, heightSegs: 4, metalness: 0.64 });
  const asset = k.finish('steampunk_wall_barricade', 'wall.barricade', 'Barikade Kawat Berduri Uap', 'building', 'prop_static', {
    partParents: { barricade: null, smoke: 'barricade', flag: 'barricade' }, animations: swayIdle('flag', 0.06, 0.9),
  });
  fitAndGround(asset, CONTRACT_TARGET_M['wall.barricade']);
  return asset;
}

export function buildMainGate(): P {
  const k = new SteamKit();
  // ---- central gate block with a clear opening (>= 10 m wide up to y = 5.4 m), floor stays empty
  const outer: Vec2[] = [[-7.2, 0], [7.2, 0], [7.2, 10.3], [-7.2, 10.3]];
  const hole: Vec2[] = [];
  hole.push([-5.8, 0], [5.8, 0], [5.8, 5.4]);
  for (let i = 1; i < 10; i++) {
    const a = (i / 10) * Math.PI;
    hole.push([Math.cos(a) * 5.8, 5.4 + Math.sin(a) * 1.0]);
  }
  hole.push([-5.8, 5.4]);
  k.polyExtrude('gate', outer, 4.6, SP.brick, { axis: 'z', pos: [0, 0, 0], holes: [hole], roughness: 0.86 });
  // stone quoins around the arch opening (outside the clear opening only)
  k.polyExtrude('gate', [[-7.2, 0], [7.2, 0], [7.2, 1.5], [-7.2, 1.5]], 5.0, SP.stone, { axis: 'z', pos: [0, 0, 0], holes: [[[-5.8, 0], [5.8, 0], [5.8, 1.5], [-5.8, 1.5]]], roughness: 0.88 });
  for (const sx of [-1, 1]) {
    // brass arch trim hugging the opening edge (x beyond ±5.8)
    k.box('gate', sx * 6.02, 2.7, 2.4, 0.44, 5.4, 0.22, SP.brass, { bevel: 0.04, metalness: 0.55, roughness: 0.42 });
    k.box('gate', sx * 6.7, 2.7, 2.36, 0.8, 5.4, 0.12, SP.stoneHi, { bevel: 0.03, roughness: 0.82 });
    k.rivetsZ('gate', sx * 5.95, sx * 6.1, 0.7, 2.54, 7, SP.brassHi, 0.045);
    // recessed open door leaves flat against the outer piers (never blocking the opening)
    k.box('gate', sx * 6.52, 2.55, 2.56, 0.92, 5.0, 0.12, SP.woodLo, { bevel: 0.03, roughness: 0.8, rot: [0, sx * -0.12, 0] });
    for (const yy of [0.9, 2.55, 4.2]) k.box('gate', sx * 6.52, yy, 2.62, 0.96, 0.14, 0.07, SP.brassLo, { bevel: 0.02, metalness: 0.58, rot: [0, sx * -0.12, 0] });
  }
  // brass arch key & raised portcullis teeth (all above y = 5.8)
  k.box('gate', 0, 6.34, 2.36, 2.0, 0.42, 0.26, SP.brassHi, { bevel: 0.05, metalness: 0.6, roughness: 0.38 });
  k.gear('gate', 0, 6.34, 2.52, 0.34, 12, 0.07, SP.brassLo, 'z');
  for (let i = -2; i <= 2; i++) {
    k.box('gate', i * 1.5, 5.8, -1.2, 0.14, 0.8, 0.14, SP.ironHi, { bevel: 0.02, metalness: 0.55 });
    k.cylBetween('gate', i * 1.5, 5.45, -1.2, i * 1.5, 5.38, -1.2, 0.1, 0.02, SP.ironHi, { radialSegments: 6 });
  }
  // upper gatehouse storey
  k.box('gate', 0, 11.0, 0.2, 13.4, 1.5, 4.2, SP.brickHi, { bevel: 0.06, roughness: 0.84 });
  k.box('gate', 0, 10.32, 1.0, 14.4, 0.3, 5.0, SP.stoneHi, { bevel: 0.05, roughness: 0.82 });
  k.box('gate', 0, 11.82, 1.0, 14.2, 0.14, 4.9, SP.brass, { bevel: 0.03, metalness: 0.55 });
  for (let i = 0; i < 9; i++) {
    k.box('gate', -6.0 + i * 1.5, 12.34, 1.9, 0.8, 0.85, 0.5, SP.brick, { bevel: 0.04, roughness: 0.85 });
    k.box('gate', -6.0 + i * 1.5, 12.82, 1.9, 0.86, 0.1, 0.56, SP.brass, { bevel: 0.025, metalness: 0.58 });
  }
  // central clock tower
  k.box('gate', 0, 13.9, 0.5, 4.6, 3.2, 3.8, SP.brick, { bevel: 0.06, roughness: 0.85 });
  k.box('gate', 0, 12.24, 0.5, 5.0, 0.3, 4.2, SP.stoneHi, { bevel: 0.05, roughness: 0.82 });
  k.clock('gate', 0, 14.0, 2.42, 1.02);
  k.box('gate', 0, 15.62, 0.5, 5.1, 0.22, 4.3, SP.brass, { bevel: 0.04, metalness: 0.56 });
  k.roofGableZ('gate', 0, 15.72, 0.5, 4.4, 3.6, 1.55, SP.roofCopper, { cap: SP.brassHi, overhang: 0.22 });
  k.ell('gate', 0, 17.3, 0.96, 0.26, 0.26, 0.26, SP.gold, { radialSegs: 10, heightSegs: 6, metalness: 0.66, roughness: 0.34 });
  k.gear('gate', 0, 17.34, 1.18, 0.24, 10, 0.07, SP.brassHi, 'z');
  // twin flanking towers (outside the opening, |x| >= 7.4)
  for (const sx of [-1, 1]) {
    const cx = sx * 9.7;
    k.polyExtrude('tower', polyPolygon(2.55, 8, Math.PI / 8), 8.6, SP.stone, { axis: 'y', pos: [cx, 4.3, 0], roughness: 0.86 });
    k.polyExtrude('tower', polyPolygon(2.25, 8, Math.PI / 8), 2.9, SP.brick, { axis: 'y', pos: [cx, 10.0, 0], roughness: 0.85 });
    k.polyExtrude('tower', polyPolygon(2.4, 8, Math.PI / 8), 0.28, SP.brass, { axis: 'y', pos: [cx, 8.55, 0], metalness: 0.55 });
    k.polyExtrude('tower', polyPolygon(2.72, 8, Math.PI / 8), 0.36, SP.stoneHi, { axis: 'y', pos: [cx, 11.5, 0], roughness: 0.82 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const px = cx + Math.sin(a) * 2.46, pz = Math.cos(a) * 2.46;
      k.box('tower', px, 11.98, pz, 0.86, 0.62, 0.44, SP.brickHi, { bevel: 0.04, roughness: 0.84, rot: [0, a, 0] });
      k.box('tower', px, 12.34, pz, 0.76, 0.09, 0.38, SP.brass, { bevel: 0.02, metalness: 0.58, rot: [0, a, 0] });
    }
    // copper conical roof
    k.polyLathe('tower', cx, 0, [[2.25, 0], [2.05, 0.5], [1.45, 1.35], [0.7, 2.15], [0.12, 2.7]], SP.roofCopper, { y0: 11.68, radialSegments: 12, metalness: 0.42, roughness: 0.54 });
    k.cyl('tower', cx, 14.3, 0, 0.1, 0.035, 0.75, SP.brassHi, { radialSegments: 8, metalness: 0.64 });
    k.ell('tower', cx, 15.1, 0, 0.16, 0.16, 0.16, SP.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.66 });
    // windows, gears, pipe on the front of each tower
    k.archPanel('tower', cx, 2.0, 2.5, 1.05, 2.0, 0.16, SP.brassHi, { metalness: 0.55, roughness: 0.42 });
    k.archPanel('tower', cx, 2.1, 2.58, 0.78, 1.76, 0.14, SP.ironLo, { roughness: 0.6, metalness: 0.3 });
    for (const yy of [5.4, 8.9]) {
      k.box('tower', cx, yy, 2.5, 1.1, 0.16, 0.14, SP.brassHi, { bevel: 0.03, metalness: 0.56 });
      k.box('tower', cx, yy, 2.56, 0.9, 0.42, 0.08, SP.ironLo, { bevel: 0.02 });
    }
    k.gear('tower', cx, 7.1, 2.56, 0.5, 12, 0.12, SP.brass, 'z');
    k.pipe('tower', [[cx + sx * -1.8, 1.2, 2.3], [cx + sx * -1.8, 6.6, 2.42], [cx + sx * -1.8, 10.2, 2.2]], 0.09, SP.copper, { metalness: 0.55 });
    // side wall connector to wall module at x = ±13.8
    const wx = sx * 12.75;
    k.box('wing', wx, 0.65, 0, 2.1, 1.3, 3.2, SP.stone, { roughness: 0.88 });
    k.box('wing', wx, 3.55, 0, 2.0, 4.5, 2.3, SP.brick, { bevel: 0.05, roughness: 0.86 });
    k.box('wing', wx, 5.85, 0, 2.1, 0.26, 3.0, SP.stoneHi, { bevel: 0.04, roughness: 0.82 });
    k.box('wing', wx, 6.02, 0, 2.1, 0.12, 2.8, SP.brass, { bevel: 0.025, metalness: 0.55 });
    for (const sz of [-1, 1]) {
      k.box('wing', wx, 6.24, sz * 1.2, 2.0, 0.34, 0.46, SP.brickHi, { bevel: 0.035, roughness: 0.84 });
      k.merlonsZ('wing', -1.3, 1.3, 6.4, wx, 0.46, 3, SP.brick, 0.72, 0.8, SP.brass);
    }
    k.gear('wing', wx, 3.8, 1.2, 0.46, 10, 0.12, SP.brassHi, 'z');
  }
  // chimneys + steam on the gatehouse roof
  for (const sx of [-1, 1]) {
    k.chimney('gate', sx * 4.9, 11.9, -1.0, 0.34, 2.2, SP.brick, { cap: SP.brass });
    k.smoke('smoke', sx * 4.9, 14.18, -1.0, 0.28, 3);
  }
  // banners ('flag') on the clock tower + gatehouse
  k.cyl('flag', -2.75, 11.4, 2.35, 0.045, 0.035, 3.5, SP.ironHi, { radialSegments: 6, metalness: 0.55 });
  for (let i = 0; i < 4; i++) {
    k.box('flag', -2.75 - 0.3 - i * 0.22, 14.45 - i * 0.04, 2.35, 0.24, 0.95 - i * 0.1, 0.045, i % 2 ? SP.brassLo : SP.clothRed, { roughness: 0.84 });
  }
  k.cyl('flag', 2.75, 11.4, 2.35, 0.045, 0.035, 3.5, SP.ironHi, { radialSegments: 6, metalness: 0.55 });
  for (let i = 0; i < 4; i++) {
    k.box('flag', 2.75 + 0.3 + i * 0.22, 14.45 - i * 0.04, 2.35, 0.24, 0.95 - i * 0.1, 0.045, i % 2 ? SP.brassLo : SP.clothRed, { roughness: 0.84 });
  }
  const asset = k.finish('steampunk_structure_main_gate', 'structure.main_gate', 'Gerbang Utama Kerajaan Uap', 'building', 'prop_static', {
    partParents: { gate: null, tower: 'gate', wing: 'gate', smoke: 'gate', flag: 'gate' },
    animations: swayIdle('flag', 0.05, 0.85),
  });
  fitAndGround(asset, CONTRACT_TARGET_M['structure.main_gate']);
  return asset;
}
