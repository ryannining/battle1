/**
 * Kerajaan Wei — forward post: campaign tents, campfire, palisade and tall banner pole.
 */
import { WeiKit, WEI, shade, rng, type P } from './kit.ts';
import { TEX, finishStatic } from './static.ts';

function tent(k: WeiKit, cx: number, cz: number, w: number, d: number, h: number, wall: number, cloth: string, trim: string, seed: number): void {
  const hw = w / 2;
  const prof: Array<[number, number]> = [[-hw, 0], [hw, 0], [hw, wall], [0, h], [-hw, wall]];
  k.polyExtrude('camp', prof, d, cloth, { axis: 'z', pos: [cx, 0.25, cz], roughness: 0.86, metalness: 0.02, texture: TEX.fabric });
  // gold trim along ridge + eaves
  k.polySweep('camp', [[-0.05, 0], [0.05, 0], [0.05, 0.07], [-0.05, 0.07]].map(([u, v]) => [u, v]) as Array<[number, number]>, [
    { x: cx, y: 0.25 + h + 0.02, z: cz - d / 2 - 0.04, sx: 1, sy: 1, twist: 0 },
    { x: cx, y: 0.25 + h + 0.02, z: cz + d / 2 + 0.04, sx: 1, sy: 1, twist: 0 },
  ], trim, { smooth: false, subdivisions: 1, metalness: 0.5, roughness: 0.42 });
  for (const sx of [-1, 1]) {
    k.pbox('camp', cx + sx * (hw + 0.02), 0.25 + wall, cz, 0.12, 0.16, d + 0.12, trim, { metalness: 0.5, roughness: 0.42 });
    k.pbox('camp', cx + sx * (hw + 0.01), 0.25 + wall * 0.5, cz, 0.08, wall * 0.96, 0.16, trim, { roughness: 0.6 });
  }
  // poles + front entrance flaps
  k.cyl('camp', cx, 0.25 + h - 0.05, cz + d / 2, 0.055, 0.04, 0.55, WEI.woodDark, { radialSegments: 6 });
  k.ell('camp', cx, 0.25 + h + 0.52, cz + d / 2, 0.09, 0.11, 0.09, trim, { radialSegs: 8, heightSegs: 5, metalness: 0.55, roughness: 0.4 });
  k.polyExtrude('camp', [[-0.42, 0], [0.42, 0], [0.25, wall * 0.94], [-0.25, wall * 0.94]], 0.08, shade(cloth, -0.22), { axis: 'z', pos: [cx, 0.25, cz + d / 2 + 0.03], roughness: 0.88 });
  k.polyExtrude('camp', [[-0.3, 0], [0.3, 0], [0, wall * 0.85]], 0.06, '#201a14', { axis: 'z', pos: [cx, 0.25, cz + d / 2 + 0.06], roughness: 0.95 });
  k.polyExtrude('camp', [[0, 0], [0.5, 0.02], [0.36, wall * 0.72]], 0.07, cloth, { axis: 'z', pos: [cx + 0.05, 0.25, cz + d / 2 + 0.08], roughness: 0.86 });
  k.polyExtrude('camp', [[-0.5, 0.02], [0, 0], [-0.36, wall * 0.72]], 0.07, shade(cloth, 0.08), { axis: 'z', pos: [cx - 0.05, 0.25, cz + d / 2 + 0.08], roughness: 0.86 });
  // Wei emblem disc on right slope
  if (seed >= 0) {
    k.ell('camp', cx + w * 0.26, 0.25 + h * 0.62, cz + d / 2 + 0.06, 0.26, 0.26, 0.06, trim, { radialSegs: 10, heightSegs: 5, metalness: 0.56, roughness: 0.38 });
    k.ell('camp', cx + w * 0.26, 0.25 + h * 0.62, cz + d / 2 + 0.11, 0.15, 0.15, 0.04, WEI.blueLo, { radialSegs: 8, heightSegs: 4 });
  }
  // guy ropes + pegs
  for (const sx of [-1, 1]) {
    k.cylBetween('camp', cx + sx * hw, 0.25 + wall, cz + d / 2, cx + sx * (hw + 0.75), 0.25, cz + d / 2 + 0.75, 0.025, 0.025, WEI.cream, { radialSegments: 5, roughness: 0.9 });
    k.cyl('camp', cx + sx * (hw + 0.75), 0.25, cz + d / 2 + 0.75, 0.045, 0.03, 0.32, WEI.woodDark, { radialSegments: 6, rot: [0.25, 0, -sx * 0.25] });
  }
}

export function buildForwardPost(themeId: string): P {
  const k = new WeiKit();
  const rand = rng(5233);
  // packed earth base
  k.box('camp', 0, 0.13, 0, 10.8, 0.26, 8.8, WEI.soil, { bevel: 0.06, roughness: 0.94, texture: TEX.soil });
  k.box('camp', 0, 0.04, 0, 11.2, 0.10, 9.2, WEI.soilLo, { bevel: 0.04, roughness: 0.95 });
  // rear + side palisade logs
  const log = (x: number, z: number, h: number): void => {
    const col = shade(WEI.wood, (rand() - 0.5) * 0.2);
    k.cyl('camp', x, 0.15, z, 0.15, 0.13, h, col, { radialSegments: 8, roughness: 0.84, texture: TEX.wood });
    k.cyl('camp', x, 0.15 + h, z, 0.125, 0.025, 0.32, shade(col, -0.1), { radialSegments: 8, roughness: 0.85 });
  };
  for (let i = 0; i < 13; i++) log(-5.1 + i * 0.85, -4.05, 2.05 + rand() * 0.35);
  for (let i = 0; i < 8; i++) { log(-5.35, -3.9 + i * 0.86, 2.0 + rand() * 0.3); log(5.35, -3.9 + i * 0.86, 2.0 + rand() * 0.3); }
  k.pbox('camp', 0, 2.15, -4.22, 10.4, 0.14, 0.16, WEI.woodDark, { roughness: 0.8 });
  for (const sx of [-1, 1]) k.pbox('camp', sx * 5.5, 2.1, -0.8, 0.16, 0.14, 6.4, WEI.woodDark, { roughness: 0.8 });
  // main command tent (blue, gold trim)
  tent(k, 0.4, -1.25, 5.4, 4.4, 3.55, 1.55, WEI.blue, WEI.gold, 1);
  // side tent (cream)
  tent(k, -3.2, 1.85, 3.1, 2.9, 2.15, 1.05, WEI.cream, WEI.blue, 2);
  // flag pole on right
  k.cyl('camp', 4.55, 0.25, -2.65, 0.09, 0.055, 8.45, WEI.woodDark, { radialSegments: 8, roughness: 0.6 });
  k.ell('camp', 4.55, 8.80, -2.65, 0.15, 0.16, 0.15, WEI.goldHi, { radialSegs: 9, heightSegs: 5, metalness: 0.6, roughness: 0.36 });
  k.banner('camp', 4.47, 6.0, -2.65, 2.6, 1.2, 0.9, { dir: -1 });
  // campfire with stone ring, logs, tripod pot, flames
  const fx = 2.55, fz = 1.9;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    k.ell('camp', fx + Math.cos(a) * 0.58, 0.35, fz + Math.sin(a) * 0.58, 0.20, 0.14, 0.18, i % 2 === 0 ? WEI.stone : WEI.stoneLo, { radialSegs: 6, heightSegs: 4, roughness: 0.9 });
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI + 0.4;
    k.cylBetween('camp', fx - Math.cos(a) * 0.42, 0.34, fz - Math.sin(a) * 0.42, fx + Math.cos(a) * 0.42, 0.5, fz + Math.sin(a) * 0.42, 0.09, 0.08, WEI.woodDark, { radialSegments: 6, roughness: 0.82 });
  }
  k.ell('camp', fx, 0.42, fz, 0.36, 0.12, 0.36, WEI.orange, { radialSegs: 9, heightSegs: 4, emissive: true, emissiveIntensity: 2.1 });
  k.flame('camp', fx, 0.45, fz, 1.25, 0.42, { seed: 7 });
  // tripod + cooking pot
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    k.cylBetween('camp', fx + Math.cos(a) * 0.85, 0.27, fz + Math.sin(a) * 0.85, fx, 2.15, fz, 0.038, 0.03, WEI.woodDark, { radialSegments: 6, roughness: 0.75 });
  }
  k.cylBetween('camp', fx, 2.15, fz, fx, 1.55, fz, 0.025, 0.025, WEI.iron, { radialSegments: 5 });
  k.polyLathe('camp', fx, fz, [[0.16, 0], [0.34, 0.10], [0.38, 0.32], [0.32, 0.34]], WEI.iron, { y0: 1.22, radialSegments: 10, metalness: 0.5, roughness: 0.5 });
  // camp props: crates, barrels, shields, weapon rack, log seats
  k.crate('camp', -4.55, 0.25, -1.15, 0.72, WEI.woodLight, 0.25);
  k.crate('camp', -3.85, 0.25, -1.45, 0.6, WEI.wood, -0.15);
  k.barrel('camp', -4.6, 0.25, -0.2, 0.34, 0.82, WEI.woodDark);
  k.barrel('camp', -3.95, 0.25, 0.05, 0.3, 0.74, WEI.wood);
  k.shield('camp', 1.35, 1.0, 3.05, 0.86, 1.1, { face: WEI.blue });
  k.shield('camp', 2.15, 1.0, 3.1, 0.86, 1.1, { face: WEI.blueHi });
  for (const [sx, sz] of [[-1.65, 2.85], [0.15, 3.15]] as Array<[number, number]>) {
    k.cylBetween('camp', sx, 0.4, sz, sx + 0.15, 0.5, sz, 0.17, 0.17, WEI.wood, { radialSegments: 8, roughness: 0.84, texture: TEX.wood });
  }
  // spear rack near flag
  const rx = 3.85, rz = 0.15;
  for (const dz of [-0.7, 0.7]) k.cyl('camp', rx, 0.25, rz + dz, 0.055, 0.045, 1.75, WEI.woodDark, { radialSegments: 6 });
  k.pbox('camp', rx, 1.92, rz, 0.10, 0.08, 1.68, WEI.wood, { roughness: 0.78 });
  k.pbox('camp', rx, 1.1, rz, 0.12, 0.07, 1.6, WEI.woodDark, { roughness: 0.78 });
  for (let i = 0; i < 4; i++) {
    const pz = rz - 0.54 + i * 0.36;
    k.cylBetween('camp', rx + 0.10, 0.27, pz, rx + 0.02, 2.45, pz, 0.03, 0.03, WEI.wood, { radialSegments: 6 });
    k.polyExtrude('camp', [[-0.05, 0], [0.05, 0], [0, 0.28], [-0.04, 0.13]], 0.04, WEI.steel, { axis: 'z', pos: [rx + 0.02, 2.45, pz], metalness: 0.72, roughness: 0.28 });
  }
  // firewood bundle
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    k.cylBetween('camp', fx - 1.05 + Math.cos(a) * 0.1, 0.42 + Math.sin(a) * 0.1, fz + 0.55, fx - 0.55 + Math.cos(a) * 0.1, 0.42 + Math.sin(a) * 0.1, fz + 0.55, 0.07, 0.07, WEI.woodDark, { radialSegments: 6, roughness: 0.85 });
  }
  // front cheval barriers
  for (const sx of [-4.4, -3.5, 3.3, 4.2]) {
    k.cylBetween('camp', sx, 0.32, 3.45, sx + 0.12, 0.62, 4.35, 0.11, 0.045, WEI.woodDark, { radialSegments: 7, roughness: 0.82 });
  }
  return finishStatic(k, `${themeId}_structure_forward_post`, 'structure.forward_post', 'Pos Depan Wei');
}
