/**
 * Kerajaan Wei — workshop (forge + chimney smoke) and trade post (market stalls + shop).
 */
import { WeiKit, WEI, shade, polyArch, type P } from './kit.ts';
import { TEX, finishStatic } from './static.ts';

function porcelainJar(k: WeiKit, part: string, x: number, y: number, z: number, s = 1): void {
  k.polyLathe(part, x, z, [[0.14 * s, 0], [0.26 * s, 0.12 * s], [0.30 * s, 0.34 * s], [0.22 * s, 0.52 * s], [0.16 * s, 0.56 * s], [0.20 * s, 0.62 * s]], WEI.white, { y0: y, radialSegments: 10, roughness: 0.35, metalness: 0.1 });
  k.torus(part, x, y + 0.34 * s, z, 0.29 * s, 0.035 * s, WEI.blue, { roughness: 0.4 });
  k.torus(part, x, y + 0.14 * s, z, 0.25 * s, 0.028 * s, WEI.blueHi, { roughness: 0.4 });
}

export function buildWorkshop(themeId: string): P {
  const k = new WeiKit();
  k.platform('workshop', 0, 0, 0, 10.2, 0.4, 8.4, WEI.stoneLo, WEI.gold);
  // forge hall (brick + stone)
  k.box('workshop', -1.6, 2.05, -1.2, 5.4, 3.4, 4.0, WEI.stone, { bevel: 0.06, roughness: 0.86, texture: TEX.brick });
  k.box('workshop', -1.6, 0.95, -1.2, 5.5, 1.1, 4.1, WEI.stoneLo, { bevel: 0.05, roughness: 0.88, texture: TEX.stone });
  k.pbox('workshop', -1.6, 3.62, -1.2, 5.5, 0.16, 4.1, WEI.gold, { metalness: 0.5, roughness: 0.45 });
  // furnace mouth with arch + glowing coals
  const arch = polyArch(1.5, 1.9, 10);
  const archPos = arch.map(([u, v]) => [u, v + 0.62] as [number, number]);
  k.polyExtrude('workshop', archPos, 0.24, WEI.stoneHi, { axis: 'z', pos: [-1.6, 0, 0.82], roughness: 0.84 });
  k.pbox('workshop', -1.6, 1.15, 0.90, 1.25, 1.05, 0.12, '#ff7a22', { emissive: true, emissiveIntensity: 1.8, roughness: 0.6 });
  k.pbox('workshop', -1.6, 0.82, 0.98, 1.0, 0.28, 0.14, WEI.orange, { emissive: true, emissiveIntensity: 2.2, roughness: 0.6 });
  k.pbox('workshop', -1.6, 1.42, 0.99, 1.0, 0.20, 0.10, WEI.flameHi, { emissive: true, emissiveIntensity: 2.6, roughness: 0.5 });
  k.flame('workshop', -1.6, 0.98, 1.08, 0.85, 0.30, { seed: 5 });
  // roof + chimney
  k.box('workshop', -1.6, 3.86, -1.2, 5.9, 0.28, 4.4, WEI.redLacquer, { bevel: 0.05, roughness: 0.62, texture: TEX.wood });
  k.roofX('workshop', -1.6, 3.9, -1.2, 6.0, 4.6, 1.65, { overhang: 0.72, color: WEI.tileBlue });
  k.box('workshop', -3.5, 6.3, -2.3, 1.1, 5.0, 1.1, WEI.stone, { bevel: 0.05, roughness: 0.86, texture: TEX.brick });
  k.box('workshop', -3.5, 8.86, -2.3, 1.34, 0.24, 1.34, WEI.stoneLo, { bevel: 0.05, roughness: 0.86 });
  k.pbox('workshop', -3.5, 8.7, -2.3, 1.38, 0.12, 1.38, WEI.gold, { metalness: 0.5, roughness: 0.45 });
  k.pbox('workshop', -3.5, 6.2, -2.3, 1.16, 0.14, 1.16, WEI.gold, { metalness: 0.5, roughness: 0.45 });
  // chimney smoke puffs (part 'smoke')
  const puffs: Array<[number, number, number, number]> = [[-3.42, 9.22, -2.3, 0.24], [-3.18, 9.62, -2.22, 0.30], [-2.86, 10.02, -2.12, 0.36], [-2.48, 10.42, -2.02, 0.42]];
  for (const [px, py, pz, pr] of puffs) k.ell('smoke', px, py, pz, pr, pr * 0.78, pr, '#d5cfc4', { opacity: 0.35, roughness: 0.96, metalness: 0, radialSegs: 8, heightSegs: 5 });
  // open smithy lean-to on the right
  for (const [px, pz] of [[0.6, -0.4], [4.4, -0.4], [0.6, 2.6], [4.4, 2.6]] as Array<[number, number]>) k.cyl('workshop', px, 0.4, pz, 0.12, 0.10, 2.85, WEI.woodDark, { radialSegments: 7, roughness: 0.75, texture: TEX.wood });
  k.pbox('workshop', 2.5, 3.2, 1.1, 4.6, 0.2, 0.22, WEI.wood, { roughness: 0.78 });
  k.roofX('workshop', 2.5, 3.22, 1.1, 4.6, 3.4, 1.05, { overhang: 0.55, color: WEI.tileBlue, finials: false });
  k.lantern('workshop', 2.5, 2.75, 2.95, 0.22);
  // anvil on stump
  k.cyl('workshop', 2.1, 0.4, 1.2, 0.30, 0.26, 0.58, WEI.woodDark, { radialSegments: 10, roughness: 0.85 });
  const anvil: Array<[number, number]> = [[-0.36, 0.05], [0.40, 0.05], [0.52, 0.02], [0.52, 0.14], [0.22, 0.18], [0.16, 0.30], [0.22, 0.44], [-0.26, 0.44], [-0.24, 0.30], [-0.18, 0.18], [-0.40, 0.14]];
  k.polyExtrude('workshop', anvil, 0.34, WEI.iron, { axis: 'z', pos: [2.1, 1.0, 1.2], metalness: 0.55, roughness: 0.45 });
  k.polyExtrude('workshop', [[0.52, 0.06], [0.88, 0.08], [0.52, 0.13]], 0.18, WEI.ironLo, { axis: 'z', pos: [2.1, 1.0, 1.2], metalness: 0.55, roughness: 0.45 });
  k.pbox('workshop', 2.08, 1.46, 1.22, 0.95, 0.045, 0.16, '#ff9a3c', { emissive: true, emissiveIntensity: 1.9, roughness: 0.5 });
  k.pbox('workshop', 2.75, 1.46, 1.22, 0.34, 0.04, 0.09, WEI.steelHi, { metalness: 0.75, roughness: 0.25 });
  // hammer leaning on anvil
  k.cylBetween('workshop', 1.62, 0.42, 1.62, 1.88, 1.42, 1.35, 0.035, 0.03, WEI.wood, { radialSegments: 6 });
  k.box('workshop', 1.89, 1.44, 1.34, 0.30, 0.16, 0.16, WEI.iron, { bevel: 0.03, metalness: 0.55, roughness: 0.45, rot: [0, 0, 0.3] });
  // quench barrel + grindstone
  k.barrel('workshop', 3.7, 0.4, 2.1, 0.36, 0.85, WEI.woodDark);
  k.ell('workshop', 3.7, 1.22, 2.1, 0.31, 0.04, 0.31, WEI.water, { glass: true, opacity: 0.6, roughness: 0.15 });
  k.box('workshop', 0.95, 0.85, 2.75, 0.9, 0.12, 0.3, WEI.woodDark, { bevel: 0.03, roughness: 0.8 });
  for (const sx of [-0.34, 0.34]) k.box('workshop', 0.95 + sx, 0.62, 2.75, 0.12, 0.55, 0.36, WEI.wood, { bevel: 0.02, roughness: 0.8 });
  k.polyLathe('workshop', 0.95, 2.75, [[0.28, 0], [0.36, 0.08], [0.36, 0.22], [0.28, 0.30]], WEI.stone, { y0: 1.02, radialSegments: 12, roughness: 0.8 });
  k.cylBetween('workshop', 0.5, 1.18, 2.75, 1.4, 1.18, 2.75, 0.045, 0.045, WEI.iron, { radialSegments: 6, metalness: 0.5, roughness: 0.45 });
  // weapon rack on the right side
  const rx = 4.55, rz = -0.5;
  for (const dz of [-0.7, 0.7]) k.cyl('workshop', rx, 0.4, rz + dz, 0.055, 0.045, 1.9, WEI.woodDark, { radialSegments: 6 });
  k.pbox('workshop', rx, 2.18, rz, 0.10, 0.08, 1.7, WEI.wood, { roughness: 0.78 });
  k.pbox('workshop', rx, 1.2, rz, 0.12, 0.07, 1.6, WEI.woodDark, { roughness: 0.78 });
  for (let i = 0; i < 4; i++) {
    const pz = rz - 0.54 + i * 0.36;
    k.cylBetween('workshop', rx + 0.10, 0.42, pz, rx + 0.02, 2.7, pz, 0.03, 0.03, WEI.wood, { radialSegments: 6 });
    k.polyExtrude('workshop', [[-0.05, 0], [0.05, 0], [0, 0.30], [-0.04, 0.14]], 0.04, WEI.steel, { axis: 'z', pos: [rx + 0.02, 2.7, pz], metalness: 0.72, roughness: 0.28 });
  }
  k.shield('workshop', rx - 0.02, 1.55, rz + 0.1, 0.8, 1.0, { face: WEI.blue });
  // crates + coal pile by forge
  k.crate('workshop', -4.4, 0.4, 0.9, 0.7, WEI.woodLight, 0.15);
  k.crate('workshop', -3.65, 0.4, 1.05, 0.6, WEI.wood, -0.2);
  for (let i = 0; i < 7; i++) k.ell('workshop', -0.1 + (i % 4) * 0.24, 0.48 + Math.floor(i / 4) * 0.16, 1.55 + (i % 2) * 0.2, 0.15, 0.12, 0.14, WEI.black, { radialSegs: 6, heightSegs: 4, roughness: 0.9 });
  return finishStatic(k, `${themeId}_structure_workshop`, 'structure.workshop', 'Bengkel Wei');
}

export function buildTradePost(themeId: string): P {
  const k = new WeiKit();
  k.platform('trade', 0, 0, 0, 9.8, 0.35, 7.6, WEI.stoneLo, WEI.gold);
  // back shop building
  k.box('trade', 0, 1.1, -2.45, 6.5, 1.5, 3.1, WEI.stone, { bevel: 0.05, roughness: 0.86, texture: TEX.stone });
  k.box('trade', 0, 3.0, -2.45, 6.3, 3.0, 2.9, WEI.plaster, { bevel: 0.06, roughness: 0.84, texture: TEX.plaster });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) k.box('trade', sx * 3.15, 3.0, -2.45 + sz * 1.45, 0.24, 4.4, 0.24, WEI.woodDark, { bevel: 0.03, roughness: 0.78 });
    for (const wy of [2.05, 4.38]) k.box('trade', 0, wy, -2.45, 6.5, 0.22, 3.0, WEI.woodDark, { bevel: 0.03, roughness: 0.78 });
    k.box('trade', sx * 1.55, 3.0, -0.98, 0.2, 3.6, 0.2, WEI.woodDark, { bevel: 0.03, roughness: 0.78 });
  }
  // open shop front: counter + shelves glimpsed inside
  k.box('trade', 0, 4.4, -2.45, 6.9, 0.3, 3.5, WEI.redLacquer, { bevel: 0.05, roughness: 0.62, texture: TEX.wood });
  k.pbox('trade', 0, 4.58, -0.68, 6.95, 0.09, 0.1, WEI.gold, { metalness: 0.55, roughness: 0.42 });
  k.roofX('trade', 0, 3.92, -2.45, 6.9, 3.6, 1.8, { overhang: 0.72, color: WEI.tileBlue });
  // sign board on roof front + crest
  k.box('trade', 0, 5.4, -0.92, 2.4, 0.72, 0.14, WEI.gold, { bevel: 0.04, metalness: 0.56, roughness: 0.38, rot: [-0.32, 0, 0] });
  k.pbox('trade', 0, 5.39, -0.86, 1.95, 0.48, 0.07, WEI.blue, { rot: [-0.32, 0, 0] });
  k.pbox('trade', 0, 5.39, -0.81, 0.08, 0.44, 0.04, WEI.gold, { rot: [-0.32, 0, 0] });
  k.pbox('trade', 0, 5.39, -0.81, 1.5, 0.07, 0.04, WEI.gold, { rot: [-0.32, 0, 0] });
  // shop open front counter & interior back wall
  k.pbox('trade', 0, 1.9, -1.02, 5.4, 2.6, 0.20, '#2b241c', { roughness: 0.9 });
  for (let i = 0; i < 3; i++) {
    k.pbox('trade', 0, 1.0 + i * 0.65, -0.86, 5.0, 0.08, 0.34, WEI.wood, { roughness: 0.78 });
    for (let j = 0; j < 4; j++) porcelainJar(k, 'trade', -1.8 + j * 1.2 + (i % 2) * 0.2, 1.06 + i * 0.65, -0.82, 0.62);
  }
  k.box('trade', 0, 0.95, -0.72, 5.6, 0.9, 0.5, WEI.wood, { bevel: 0.04, roughness: 0.8, texture: TEX.wood });
  k.pbox('trade', 0, 1.42, -0.45, 5.7, 0.1, 0.56, WEI.gold, { metalness: 0.5, roughness: 0.45 });
  // upper windows on shop
  for (const wx of [-1.9, 0, 1.9]) {
    k.box('trade', wx, 3.05, -1.0, 1.25, 0.95, 0.1, WEI.woodDark, { bevel: 0.03, roughness: 0.78 });
    k.pbox('trade', wx, 3.05, -0.94, 1.0, 0.7, 0.06, '#39517c', { glass: true, opacity: 0.55, emissive: true, emissiveIntensity: 0.25 });
    k.pbox('trade', wx, 3.05, -0.90, 0.06, 0.7, 0.04, WEI.gold, { metalness: 0.5, roughness: 0.45 });
    k.pbox('trade', wx, 3.05, -0.90, 1.0, 0.06, 0.04, WEI.gold, { metalness: 0.5, roughness: 0.45 });
  }
  // three market stalls on the front terrace (z ~1.7)
  const stalls: Array<{ x: number; cloth: string; cloth2: string }> = [
    { x: -3.25, cloth: WEI.blue, cloth2: WEI.cream },
    { x: 0.0, cloth: WEI.cream, cloth2: WEI.blueHi },
    { x: 3.25, cloth: WEI.blueHi, cloth2: WEI.goldHi },
  ];
  stalls.forEach((st, si) => {
    const sz = 1.55;
    for (const sx of [-1.25, 1.25]) for (const dz of [-0.95, 1.05]) k.cyl('trade', st.x + sx, 0.35, sz + dz, 0.075, 0.065, dz > 0 ? 2.15 : 2.55, WEI.woodDark, { radialSegments: 7, roughness: 0.75 });
    // striped sloped awning
    for (let i = 0; i < 4; i++) {
      const seg = 2.9 / 4;
      k.pbox('trade', st.x - 1.45 + seg * (i + 0.5), 2.62, sz, seg + 0.005, 0.07, 2.7, i % 2 === 0 ? st.cloth : st.cloth2, { rot: [0.30, 0, 0], roughness: 0.86, texture: TEX.fabric });
      k.pbox('trade', st.x - 1.45 + seg * (i + 0.5), 2.18, sz + 1.3, seg + 0.005, 0.22, 0.06, i % 2 === 0 ? st.cloth2 : st.cloth, { roughness: 0.86 });
    }
    k.pbox('trade', st.x, 2.94, sz - 1.0, 3.0, 0.09, 0.12, WEI.woodDark, { roughness: 0.78 });
    k.pbox('trade', st.x, 2.28, sz + 1.06, 3.0, 0.09, 0.12, WEI.woodDark, { roughness: 0.78 });
    // counter
    k.box('trade', st.x, 0.98, sz + 0.45, 2.55, 0.86, 1.0, WEI.wood, { bevel: 0.04, roughness: 0.82, texture: TEX.wood });
    k.pbox('trade', st.x, 1.44, sz + 0.45, 2.62, 0.08, 1.06, WEI.gold, { metalness: 0.5, roughness: 0.45 });
    k.pbox('trade', st.x, 1.18, sz + 0.96, 2.3, 0.35, 0.05, shade(st.cloth, -0.1), { roughness: 0.86 });
    k.lantern('trade', st.x, 1.95, sz + 1.15, 0.17 + si * 0.015);
    // goods
    if (si === 0) {
      for (let j = 0; j < 3; j++) porcelainJar(k, 'trade', st.x - 0.8 + j * 0.8, 1.48, sz + 0.35, 0.72);
      k.crate('trade', st.x + 0.1, 0.35, sz - 0.6, 0.62, WEI.woodLight, 0.2);
      k.cylBetween('trade', st.x - 0.95, 1.77, sz + 0.20, st.x + 0.85, 1.77, sz + 0.20, 0.15, 0.14, WEI.blue, { radialSegments: 8, roughness: 0.88 });
      k.cylBetween('trade', st.x - 0.95, 1.77, sz - 0.12, st.x + 0.85, 1.77, sz - 0.12, 0.15, 0.14, WEI.cream, { radialSegments: 8, roughness: 0.88 });
      k.cylBetween('trade', st.x - 0.95, 2.03, sz + 0.04, st.x + 0.85, 2.03, sz + 0.04, 0.14, 0.13, WEI.blueHi, { radialSegments: 8, roughness: 0.88 });
    } else if (si === 1) {
      for (let j = 0; j < 4; j++) k.ell('trade', st.x - 0.9 + j * 0.6, 1.62, sz + 0.4, 0.25, 0.18, 0.22, j % 2 === 0 ? WEI.cream : WEI.thatch, { radialSegs: 8, heightSegs: 5, roughness: 0.92 });
      k.barrel('trade', st.x - 0.9, 0.35, sz - 0.5, 0.28, 0.68, WEI.wood);
      k.barrel('trade', st.x - 0.25, 0.35, sz - 0.55, 0.26, 0.64, WEI.woodDark);
      for (let j = 0; j < 4; j++) porcelainJar(k, 'trade', st.x + 0.55 + (j % 2) * 0.42, 0.35 + Math.floor(j / 2) * 0.5, sz - 0.5, 0.72);
    } else {
      for (let j = 0; j < 3; j++) {
        k.ell('trade', st.x - 0.75 + j * 0.75, 1.68, sz + 0.42, 0.28, 0.20, 0.24, j === 1 ? WEI.blue : WEI.cream, { radialSegs: 8, heightSegs: 5, roughness: 0.88 });
        k.ell('trade', st.x - 0.75 + j * 0.75, 1.68, sz + 0.42, 0.16, 0.22, 0.14, WEI.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.5, roughness: 0.5 });
      }
      k.crate('trade', st.x + 0.4, 0.35, sz - 0.55, 0.64, WEI.woodLight, -0.15);
      k.lantern('trade', st.x - 1.0, 1.6, sz - 0.3, 0.2, '#ffd27a');
    }
  });
  // corner flag banner + potted bamboo
  k.banner('trade', 4.55, 0.35, -1.1, 6.2, 1.1, 0.78, { dir: -1 });
  k.polyLathe('trade', -4.35, 2.2, [[0.28, 0], [0.4, 0.12], [0.46, 0.5], [0.36, 0.54]], WEI.bronze, { y0: 0.35, radialSegments: 10, metalness: 0.45, roughness: 0.5 });
  for (let i = 0; i < 5; i++) {
    k.cyl('trade', -4.35 + Math.sin(i * 1.6) * 0.17, 0.8, 2.2 + Math.cos(i * 1.8) * 0.17, 0.038, 0.026, 1.35 + (i % 3) * 0.15, WEI.bamboo, { radialSegments: 6 });
    for (let l = 0; l < 3; l++) k.pbox('trade', -4.35 + Math.sin(i * 1.6) * 0.17 + (l - 1) * 0.16, 1.55 + l * 0.30, 2.2 + Math.cos(i * 1.8) * 0.17, 0.05, 0.34, 0.12, WEI.leafHi, { rot: [0, 0, (l - 1) * 0.5], roughness: 0.85 });
  }
  return finishStatic(k, `${themeId}_structure_trade_post`, 'structure.trade_post', 'Pos Perdagangan Wei');
}
