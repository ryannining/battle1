/**
 * Kerajaan Wei — 4 fortification walls (perimeter_h, perimeter_v, corner_bastion, barricade).
 */
import { WeiKit, WEI, shade, rng, type P } from './kit.ts';
import { TEX, finishStatic } from './static.ts';

function wallX(k: WeiKit): void {
  k.platform('base', 0, 0, 0, 16.0, 0.7, 3.0, WEI.stoneLo, WEI.gold);
  k.taper('wall', 0, 0.7, 0, 15.9, 2.6, 15.3, 2.0, 4.7, WEI.stone, { texture: TEX.stone, roughness: 0.86, metalness: 0.04 });
  k.box('wall', 0, 5.5, 0, 15.5, 0.24, 2.5, WEI.stoneHi, { bevel: 0.05, roughness: 0.82, texture: TEX.stoneFine });
  k.pbox('wall', 0, 5.63, 0.92, 15.3, 0.07, 0.14, WEI.gold, { metalness: 0.5, roughness: 0.45 });
  // front & back parapets
  k.box('wall', 0, 6.02, 0.85, 15.4, 0.95, 0.55, WEI.stone, { bevel: 0.04, roughness: 0.85, texture: TEX.stone });
  k.merlonsX('wall', -7.5, 7.5, 6.48, 0.88, 0.55, 9, WEI.stone, 0.95, 0.66, WEI.gold);
  k.box('wall', 0, 5.78, -0.9, 15.4, 0.65, 0.45, WEI.stone, { bevel: 0.04, roughness: 0.85, texture: TEX.stone });
  k.merlonsX('wall', -7.5, 7.5, 6.08, -0.92, 0.45, 9, WEI.stone, 0.95, 0.5, WEI.gold);
  // buttresses + slits
  for (const bx of [-5.4, 0, 5.4]) {
    k.taper('wall', bx, 0.7, 1.12, 1.35, 1.1, 1.0, 0.5, 3.7, WEI.stoneHi, { texture: TEX.stone, roughness: 0.85, metalness: 0.04 });
    k.pbox('wall', bx, 4.42, 1.05, 1.08, 0.10, 0.58, WEI.gold, { metalness: 0.5, roughness: 0.45 });
    k.pbox('wall', bx, 4.44, 1.05, 1.08, 0.10, 0.58, WEI.stoneLo, { roughness: 0.85 });
  }
  for (const sx of [-6.6, -3.3, 3.3, 6.6]) k.pbox('wall', sx, 3.45, 1.17, 0.17, 0.95, 0.10, '#2a2c30', {});
  for (const sx of [-6.6, -3.3, 3.3, 6.6]) k.pbox('wall', sx, 3.45, 1.19, 0.24, 1.02, 0.06, WEI.stoneLo, { roughness: 0.82 });
  // central blue-tiled guard pavilion
  k.box('wall', 0, 6.10, -0.15, 2.5, 1.35, 1.9, WEI.stone, { bevel: 0.05, roughness: 0.85, texture: TEX.stone });
  k.pbox('wall', 0, 6.30, 0.82, 1.1, 0.5, 0.08, '#2a2c30', {});
  k.roofX('wall', 0, 6.76, -0.15, 2.1, 1.6, 0.55, { overhang: 0.42, color: WEI.tileBlue });
  // Wei banners on front
  for (const sx of [-6.7, 6.7]) k.banner('wall', sx, 5.45, 0.88, 1.55, 0.80, 0.46, { dir: sx < 0 ? 1 : -1 });
}

export function buildWallH(themeId: string): P {
  const k = new WeiKit();
  wallX(k);
  return finishStatic(k, `${themeId}_wall_perimeter_h`, 'wall.perimeter_h', 'Tembok Benteng Wei (H)');
}

export function buildWallV(themeId: string): P {
  const k = new WeiKit();
  k.platform('base', 0, 0, 0, 3.0, 0.7, 16.0, WEI.stoneLo, WEI.gold);
  k.taper('wall', 0, 0.7, 0, 2.6, 15.9, 2.0, 15.3, 4.7, WEI.stone, { texture: TEX.stone, roughness: 0.86, metalness: 0.04 });
  k.box('wall', 0, 5.5, 0, 2.5, 0.24, 15.5, WEI.stoneHi, { bevel: 0.05, roughness: 0.82, texture: TEX.stoneFine });
  k.pbox('wall', 0.92, 5.63, 0, 0.14, 0.07, 15.3, WEI.gold, { metalness: 0.5, roughness: 0.45 });
  k.box('wall', 0.85, 6.02, 0, 0.55, 0.95, 15.4, WEI.stone, { bevel: 0.04, roughness: 0.85, texture: TEX.stone });
  k.merlonsZ('wall', -7.5, 7.5, 6.48, 0.88, 0.55, 9, WEI.stone, 0.95, 0.66, WEI.gold);
  k.box('wall', -0.9, 5.78, 0, 0.45, 0.65, 15.4, WEI.stone, { bevel: 0.04, roughness: 0.85, texture: TEX.stone });
  k.merlonsZ('wall', -7.5, 7.5, 6.08, -0.92, 0.45, 9, WEI.stone, 0.95, 0.5, WEI.gold);
  for (const bz of [-5.4, 0, 5.4]) {
    k.taper('wall', 1.12, 0.7, bz, 1.1, 1.35, 0.5, 1.0, 3.7, WEI.stoneHi, { texture: TEX.stone, roughness: 0.85, metalness: 0.04 });
    k.pbox('wall', 1.05, 4.42, bz, 0.58, 0.10, 1.08, WEI.gold, { metalness: 0.5, roughness: 0.45 });
    k.pbox('wall', 1.05, 4.44, bz, 0.58, 0.10, 1.08, WEI.stoneLo, { roughness: 0.85 });
  }
  for (const sz of [-6.6, -3.3, 3.3, 6.6]) {
    k.pbox('wall', 1.17, 3.45, sz, 0.10, 0.95, 0.17, '#2a2c30', {});
    k.pbox('wall', 1.19, 3.45, sz, 0.06, 1.02, 0.24, WEI.stoneLo, { roughness: 0.82 });
  }
  // central pavilion + banners
  k.box('wall', 0.15, 6.10, 0, 1.9, 1.35, 2.5, WEI.stone, { bevel: 0.05, roughness: 0.85, texture: TEX.stone });
  k.pbox('wall', 1.12, 6.30, 0, 0.08, 0.5, 1.1, '#2a2c30', {});
  k.roofZ('wall', 0.15, 6.76, 0, 1.6, 2.1, 0.55, { overhang: 0.42, color: WEI.tileBlue });
  for (const sz of [-6.7, 6.7]) k.banner('wall', 0.88, 5.45, sz, 1.55, 0.80, 0.46, { dir: 1 });
  return finishStatic(k, `${themeId}_wall_perimeter_v`, 'wall.perimeter_v', 'Tembok Benteng Wei (V)');
}

export function buildCornerBastion(themeId: string): P {
  const k = new WeiKit();
  const tx = -1.2, tz = -1.2;
  // corner tower
  k.platform('base', tx, 0, tz, 4.9, 0.7, 4.9, WEI.stoneLo, WEI.gold);
  k.taper('wall', tx, 0.7, tz, 4.1, 4.1, 3.5, 3.5, 4.6, WEI.stone, { texture: TEX.stone, roughness: 0.86, metalness: 0.04 });
  k.box('wall', tx, 5.38, tz, 3.8, 0.22, 3.8, WEI.stoneHi, { bevel: 0.05, roughness: 0.82 });
  // parapet ring
  k.box('wall', tx, 5.85, tz + 1.55, 3.6, 0.75, 0.45, WEI.stone, { bevel: 0.04, roughness: 0.85, texture: TEX.stone });
  k.box('wall', tx, 5.85, tz - 1.55, 3.6, 0.75, 0.45, WEI.stone, { bevel: 0.04, roughness: 0.85, texture: TEX.stone });
  k.box('wall', tx + 1.55, 5.85, tz, 0.45, 0.75, 3.6, WEI.stone, { bevel: 0.04, roughness: 0.85, texture: TEX.stone });
  k.box('wall', tx - 1.55, 5.85, tz, 0.45, 0.75, 3.6, WEI.stone, { bevel: 0.04, roughness: 0.85, texture: TEX.stone });
  k.merlonsX('wall', tx - 1.5, tx + 1.5, 6.22, tz + 1.55, 0.45, 3, WEI.stone, 0.7, 0.5, WEI.gold);
  k.merlonsZ('wall', tz - 1.5, tz + 1.5, 6.22, tx + 1.55, 0.45, 3, WEI.stone, 0.7, 0.5, WEI.gold);
  // tower pavilion (red columns + blue roof)
  k.box('wall', tx, 5.62, tz, 2.7, 0.22, 2.7, WEI.wood, { bevel: 0.04, roughness: 0.8, texture: TEX.wood });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.column('wall', tx + sx * 1.05, 5.70, tz + sz * 1.05, 0.14, 1.25, WEI.redLacquer);
  k.roofX('wall', tx, 6.85, tz, 2.45, 2.45, 0.95, { overhang: 0.55, color: WEI.tileBlue });
  // wing +X (front face +Z)
  k.platform('base', 2.75, 0, tz, 4.8, 0.7, 2.45, WEI.stoneLo, WEI.gold);
  k.taper('wall', 2.75, 0.7, tz, 4.6, 2.25, 4.2, 1.75, 4.55, WEI.stone, { texture: TEX.stone, roughness: 0.86, metalness: 0.04 });
  k.box('wall', 2.75, 5.32, tz, 4.35, 0.2, 1.95, WEI.stoneHi, { bevel: 0.04, roughness: 0.82 });
  k.box('wall', 2.75, 5.85, tz + 0.78, 4.25, 0.85, 0.5, WEI.stone, { bevel: 0.04, roughness: 0.85, texture: TEX.stone });
  k.merlonsX('wall', 0.72, 4.80, 6.28, tz + 0.80, 0.5, 4, WEI.stone, 0.72, 0.5, WEI.gold);
  k.pbox('wall', 2.75, 5.42, tz + 0.96, 4.25, 0.07, 0.12, WEI.gold, { metalness: 0.5, roughness: 0.45 });
  k.pbox('wall', 3.35, 3.4, tz + 1.07, 0.16, 0.9, 0.08, '#2a2c30', {});
  k.taper('wall', 3.35, 0.7, tz + 1.0, 1.1, 0.9, 0.85, 0.45, 3.2, WEI.stoneHi, { texture: TEX.stone, roughness: 0.85 });
  // wing +Z (front face +X)
  k.platform('base', tx, 0, 2.75, 2.45, 0.7, 4.8, WEI.stoneLo, WEI.gold);
  k.taper('wall', tx, 0.7, 2.75, 2.25, 4.6, 1.75, 4.2, 4.55, WEI.stone, { texture: TEX.stone, roughness: 0.86, metalness: 0.04 });
  k.box('wall', tx, 5.32, 2.75, 1.95, 0.2, 4.35, WEI.stoneHi, { bevel: 0.04, roughness: 0.82 });
  k.box('wall', tx + 0.78, 5.85, 2.75, 0.5, 0.85, 4.25, WEI.stone, { bevel: 0.04, roughness: 0.85, texture: TEX.stone });
  k.merlonsZ('wall', 0.72, 4.80, 6.28, tx + 0.80, 0.5, 4, WEI.stone, 0.72, 0.5, WEI.gold);
  k.pbox('wall', tx + 0.96, 5.42, 2.75, 0.12, 0.07, 4.25, WEI.gold, { metalness: 0.5, roughness: 0.45 });
  k.pbox('wall', tx + 1.07, 3.4, 3.35, 0.08, 0.9, 0.16, '#2a2c30', {});
  k.taper('wall', tx + 1.0, 0.7, 3.35, 0.9, 1.1, 0.45, 0.85, 3.2, WEI.stoneHi, { texture: TEX.stone, roughness: 0.85 });
  // banners hanging on tower faces
  for (const [bx, bz, rotY] of [[tx + 1.86, tz + 0.4, Math.PI / 2], [tx + 0.4, tz + 2.0, 0]] as Array<[number, number, number]>) {
    k.pbox('banner', bx, 3.9, bz, rotY ? 0.06 : 0.95, 2.2, rotY ? 0.95 : 0.06, WEI.blue, { roughness: 0.85 });
    k.pbox('banner', bx, 2.88, bz, rotY ? 0.07 : 0.99, 0.09, rotY ? 0.99 : 0.07, WEI.gold, { metalness: 0.5, roughness: 0.45 });
    k.ell('banner', bx, 3.95, bz, rotY ? 0.05 : 0.24, 0.24, rotY ? 0.24 : 0.05, WEI.goldHi, { radialSegs: 10, heightSegs: 5, metalness: 0.55, roughness: 0.4 });
  }
  return finishStatic(k, `${themeId}_wall_corner_bastion`, 'wall.corner_bastion', 'Menara Sudut Wei');
}

export function buildBarricade(themeId: string): P {
  const k = new WeiKit();
  const rand = rng(4107);
  // earth base beam
  k.box('palisade', 0, 0.14, -0.1, 12.5, 0.28, 1.5, WEI.soil, { bevel: 0.05, roughness: 0.92, texture: TEX.soil });
  for (const sx of [-1, 1]) k.box('palisade', sx * 5.6, 0.42, -0.45, 0.24, 0.5, 1.5, WEI.woodDark, { bevel: 0.04, roughness: 0.82, texture: TEX.wood });
  // sharpened palisade logs
  const n = 15;
  for (let i = 0; i < n; i++) {
    const x = -6.0 + (12.0 * i) / (n - 1);
    const h = 2.35 + rand() * 0.65;
    const lean = (rand() - 0.5) * 0.06;
    const r = 0.155 + rand() * 0.04;
    const col = shade(WEI.wood, (rand() - 0.5) * 0.18);
    k.cylBetween('palisade', x + lean, 0.1, -0.30, x, h, -0.30, r, r * 0.9, col, { radialSegments: 8, roughness: 0.82, texture: TEX.wood });
    k.cylBetween('palisade', x, h, -0.30, x, h + 0.36, -0.30, r * 0.92, 0.03, shade(col, -0.12), { radialSegments: 8, roughness: 0.85 });
    k.ell('palisade', x, h, -0.30, r * 0.95, 0.06, r * 0.95, WEI.gold, { radialSegs: 8, heightSegs: 4, metalness: 0.5, roughness: 0.45 });
  }
  // lashing rails + gold bands
  for (const ly of [0.95, 1.85]) {
    k.box('palisade', 0, ly, 0.0, 12.3, 0.17, 0.16, WEI.woodDark, { bevel: 0.03, roughness: 0.8 });
    for (let i = 0; i < 7; i++) k.pbox('palisade', -5.4 + i * 1.8, ly, 0.05, 0.14, 0.21, 0.22, WEI.gold, { metalness: 0.5, roughness: 0.45 });
  }
  // cheval spikes forward (+Z)
  for (const sx of [-5.0, -3.0, -1.0, 1.0, 3.0, 5.0]) {
    k.cylBetween('palisade', sx, 0.32, -0.95, sx + 0.1, 0.52, 0.98, 0.11, 0.045, WEI.woodDark, { radialSegments: 7, roughness: 0.8 });
    k.cylBetween('palisade', sx + 0.32, 0.30, -0.8, sx + 0.22, 0.46, 0.86, 0.095, 0.04, WEI.wood, { radialSegments: 7, roughness: 0.8 });
  }
  // hanging Wei shields
  for (const sx of [-3.6, 0, 3.6]) {
    k.shield('palisade', sx, 1.62, 0.42, 0.94, 1.18, { face: WEI.blue });
    k.pbox('palisade', sx, 2.34, 0.36, 0.16, 0.44, 0.08, WEI.woodDark, { roughness: 0.7 });
  }
  // banners
  k.banner('palisade', -5.55, 0.45, -0.15, 4.4, 0.88, 0.58, { dir: 1 });
  k.banner('palisade', 5.55, 0.45, -0.15, 4.4, 0.88, 0.58, { dir: -1 });
  // spears leaning behind
  for (let i = 0; i < 5; i++) {
    const x = -1.2 + i * 0.6;
    k.cylBetween('palisade', x, 0.1, -0.85, x, 3.25 + (i % 2) * 0.15, -0.62, 0.036, 0.036, WEI.wood, { radialSegments: 6 });
    k.polyExtrude('palisade', [[-0.05, 0], [0.05, 0], [0, 0.30], [-0.04, 0.14]], 0.045, WEI.steel, { axis: 'x', pos: [x, 3.28 + (i % 2) * 0.15, -0.62], metalness: 0.7, roughness: 0.3 });
  }
  return finishStatic(k, `${themeId}_wall_barricade`, 'wall.barricade', 'Barikade Wei');
}
