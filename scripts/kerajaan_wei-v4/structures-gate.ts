/**
 * Kerajaan Wei — main gate (clear opening >= 10 m x 5 m) and defense watchtower (beacon fire).
 */
import { WeiKit, WEI, shade, type P } from './kit.ts';
import { TEX, finishStatic } from './static.ts';

function hangingBanner(k: WeiKit, part: string, x: number, yCenter: number, z: number, w: number, h: number): void {
  k.pbox(part, x, yCenter, z, w, h, 0.055, WEI.blue, { roughness: 0.85, metalness: 0.02, texture: TEX.fabric });
  k.pbox(part, x, yCenter + h * 0.44, z + 0.03, w * 1.06, 0.07, 0.045, WEI.gold, { metalness: 0.5, roughness: 0.45 });
  k.pbox(part, x, yCenter - h * 0.46, z + 0.03, w * 1.06, 0.07, 0.045, WEI.gold, { metalness: 0.5, roughness: 0.45 });
  k.pbox(part, x, yCenter, z + 0.03, 0.07, h * 0.92, 0.045, WEI.gold, { metalness: 0.5, roughness: 0.45 });
  k.ell(part, x, yCenter, z + 0.055, w * 0.24, w * 0.24, 0.03, WEI.goldHi, { radialSegs: 10, heightSegs: 5, metalness: 0.55, roughness: 0.4 });
  k.ell(part, x, yCenter, z + 0.075, w * 0.11, w * 0.11, 0.025, WEI.blueLo, { radialSegs: 8, heightSegs: 4 });
}

export function buildMainGate(themeId: string): P {
  const k = new WeiKit();
  // side wall blocks (opening x in [-5.5, 5.5] stays clear)
  for (const sx of [-1, 1]) {
    const cx = sx * 9.7;
    k.platform('gate', cx, 0, 0, 8.2, 0.8, 6.0, WEI.stoneLo, WEI.gold);
    k.taper('gate', cx, 0.8, 0, 8.0, 5.4, 7.3, 4.4, 6.5, WEI.stone, { texture: TEX.stone, roughness: 0.86, metalness: 0.04 });
    k.box('gate', cx, 7.45, 0, 7.4, 0.25, 4.4, WEI.stoneHi, { bevel: 0.05, roughness: 0.82, texture: TEX.stoneFine });
    // parapets + merlons
    k.box('gate', cx, 8.05, 1.92, 7.3, 0.95, 0.5, WEI.stone, { bevel: 0.04, roughness: 0.85, texture: TEX.stone });
    k.merlonsX('gate', cx - 3.4, cx + 3.4, 8.5, 1.95, 0.5, 4, WEI.stone, 0.95, 0.62, WEI.gold);
    k.box('gate', cx, 7.85, -1.92, 7.3, 0.65, 0.45, WEI.stone, { bevel: 0.04, roughness: 0.85, texture: TEX.stone });
    k.merlonsX('gate', cx - 3.4, cx + 3.4, 8.15, -1.95, 0.45, 4, WEI.stone, 0.95, 0.5, WEI.gold);
    k.pbox('gate', cx, 6.05, 2.12, 7.4, 0.09, 0.12, WEI.gold, { metalness: 0.5, roughness: 0.45 });
    // slits + arrow loops
    for (const ox of [-2.2, 0.4, 2.4]) {
      k.pbox('gate', cx + ox, 4.2, 2.18, 0.18, 1.0, 0.08, '#2a2c30', {});
      k.pbox('gate', cx + ox, 4.2, 2.2, 0.26, 1.08, 0.06, WEI.stoneLo, { roughness: 0.82 });
    }
    // opened door leaf resting against front wall (outside opening)
    k.box('gate', sx * 7.0, 2.75, 2.45, 2.4, 5.0, 0.22, WEI.redLacquer, { bevel: 0.05, roughness: 0.6, texture: TEX.wood });
    for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) {
      k.ell('gate', sx * 7.0 - 0.75 + c * 0.75, 1.2 + r * 1.1, 2.59, 0.085, 0.085, 0.045, WEI.goldHi, { radialSegs: 7, heightSegs: 4, metalness: 0.6, roughness: 0.36 });
    }
    k.torus('gate', sx * 6.3, 2.55, 2.60, 0.16, 0.045, WEI.gold, { metalness: 0.6, roughness: 0.38 });
    // hanging Wei banners on side walls
    hangingBanner(k, 'gate', sx * 9.3, 5.15, 2.25, 1.15, 2.5);
    // flanking towers
    k.box('gate', cx, 0.75, 0, 5.1, 1.5, 5.3, WEI.stoneLo, { bevel: 0.06, roughness: 0.86, texture: TEX.stone });
    k.pbox('gate', cx, 1.55, 0, 5.15, 0.12, 5.35, WEI.gold, { metalness: 0.45, roughness: 0.48 });
    k.taper('gate', cx, 1.5, 0, 4.6, 4.8, 3.8, 4.0, 7.4, WEI.stone, { texture: TEX.stone, roughness: 0.86, metalness: 0.04 });
    k.box('gate', cx, 9.0, 0, 4.3, 0.24, 4.5, WEI.stoneHi, { bevel: 0.05, roughness: 0.82 });
    k.box('gate', cx, 9.75, -0.1, 4.1, 1.4, 4.2, WEI.stone, { bevel: 0.05, roughness: 0.85, texture: TEX.stone });
    k.pbox('gate', cx, 10.5, 2.02, 0.9, 1.1, 0.09, '#2a2c30', {});
    for (const dx of [-1.7, 1.7]) for (const dz of [-1.7, 1.7]) k.column('gate', cx + dx, 10.45, dz, 0.15, 1.6, WEI.redLacquer);
    k.roofX('gate', cx, 12.0, 0, 4.6, 4.6, 1.6, { overhang: 0.72, color: WEI.tileBlue });
    k.box('gate', cx, 13.75, 0, 2.6, 1.4, 2.6, WEI.plaster, { bevel: 0.05, roughness: 0.82, texture: TEX.plaster });
    k.pbox('gate', cx, 13.95, 1.32, 1.2, 0.7, 0.08, '#2c3e63', { glass: true, opacity: 0.55 });
    for (const dx of [-1.15, 1.15]) for (const dz of [-1.15, 1.15]) k.column('gate', cx + dx, 13.35, dz, 0.12, 0.95, WEI.redLacquer);
    k.roofX('gate', cx, 14.25, 0, 3.1, 3.1, 1.25, { overhang: 0.62, color: WEI.tileBlue });
    // tower shoulder walls towards opening
    k.box('gate', sx * 5.9, 3.4, 0.8, 0.7, 6.6, 3.4, WEI.stoneHi, { bevel: 0.05, roughness: 0.84, texture: TEX.stone });
    k.pbox('gate', sx * 5.57, 0.7, 0.8, 0.08, 1.1, 3.0, WEI.gold, { metalness: 0.5, roughness: 0.45 });
    k.pbox('gate', sx * 5.57, 6.25, 0.8, 0.08, 0.5, 3.3, WEI.gold, { metalness: 0.5, roughness: 0.45 });
    // braziers on jambs
    k.lantern('gate', sx * 5.2, 3.6, 2.55, 0.30, '#ffb247');
    k.cylBetween('gate', sx * 5.55, 3.9, 2.5, sx * 5.2, 3.9, 2.55, 0.04, 0.04, WEI.iron, { radialSegments: 6 });
  }
  // lintel above clear opening (starts at y 6.15 > 5.0)
  k.box('gate', 0, 6.62, 0, 12.6, 0.95, 3.7, WEI.stoneHi, { bevel: 0.07, roughness: 0.84, texture: TEX.stone });
  k.pbox('gate', 0, 6.2, 1.86, 12.4, 0.1, 0.8, WEI.gold, { metalness: 0.5, roughness: 0.45 });
  k.box('gate', 0, 6.62, 2.0, 2.7, 1.05, 0.16, WEI.gold, { bevel: 0.04, metalness: 0.56, roughness: 0.38 });
  k.pbox('gate', 0, 6.62, 2.1, 2.2, 0.72, 0.08, WEI.blue, { roughness: 0.5, metalness: 0.2 });
  k.ell('gate', 0, 6.62, 2.16, 0.22, 0.22, 0.045, WEI.goldHi, { radialSegs: 10, heightSegs: 5, metalness: 0.6, roughness: 0.36 });
  // gatehouse terrace over lintel
  k.box('gate', 0, 7.24, -0.1, 12.2, 0.34, 4.2, WEI.stoneHi, { bevel: 0.05, roughness: 0.82, texture: TEX.stoneFine });
  k.pbox('gate', 0, 7.42, 1.92, 12.0, 0.09, 0.12, WEI.gold, { metalness: 0.5, roughness: 0.45 });
  // central hall: columns + plaster core
  k.box('gate', 0, 9.2, -0.45, 7.2, 3.5, 3.2, WEI.plaster, { bevel: 0.06, roughness: 0.84, texture: TEX.plaster });
  for (const cx of [-3.5, -1.2, 1.2, 3.5]) {
    k.column('gate', cx, 7.42, 1.45, 0.18, 3.55, WEI.redLacquer);
    k.pbox('gate', cx, 9.1, 1.62, 0.9, 1.3, 0.07, '#2c3e63', { glass: true, opacity: 0.55 });
    k.pbox('gate', cx, 9.1, 1.66, 0.07, 1.3, 0.05, WEI.gold, { metalness: 0.5, roughness: 0.45 });
    k.pbox('gate', cx, 9.1, 1.66, 0.9, 0.07, 0.05, WEI.gold, { metalness: 0.5, roughness: 0.45 });
  }
  k.box('gate', 0, 7.55, 1.85, 8.0, 0.55, 0.10, WEI.redLacquer, { bevel: 0.03, roughness: 0.6 });
  k.pbox('gate', 0, 7.86, 1.90, 8.1, 0.08, 0.12, WEI.gold, { metalness: 0.55, roughness: 0.42 });
  k.roofX('gate', 0, 10.95, -0.55, 9.6, 5.0, 2.1, { overhang: 0.75, color: WEI.tileBlue });
  // upper storey
  k.box('gate', 0, 12.95, -0.55, 4.6, 2.2, 2.8, WEI.plaster, { bevel: 0.05, roughness: 0.84, texture: TEX.plaster });
  for (const cx of [-2.2, 2.2]) k.column('gate', cx, 12.0, 1.02, 0.14, 2.1, WEI.redLacquer);
  k.pbox('gate', 0, 13.15, 0.87, 1.7, 0.85, 0.08, '#2c3e63', { glass: true, opacity: 0.55 });
  k.pbox('gate', 0, 13.15, 0.92, 0.07, 0.85, 0.05, WEI.gold, { metalness: 0.5, roughness: 0.45 });
  k.pbox('gate', 0, 13.15, 0.92, 1.7, 0.07, 0.05, WEI.gold, { metalness: 0.5, roughness: 0.45 });
  k.roofX('gate', 0, 13.95, -0.55, 6.0, 3.6, 1.85, { overhang: 0.68, color: WEI.tileBlue });
  k.ell('gate', 0, 16.05, -0.55, 0.16, 0.22, 0.16, WEI.goldHi, { radialSegs: 8, heightSegs: 6, metalness: 0.6, roughness: 0.34 });
  k.cyl('gate', 0, 15.9, -0.55, 0.07, 0.03, 0.42, WEI.gold, { radialSegments: 8, metalness: 0.6, roughness: 0.36 });
  return finishStatic(k, `${themeId}_structure_main_gate`, 'structure.main_gate', 'Gerbang Utama Wei');
}

export function buildDefenseTower(themeId: string): P {
  const k = new WeiKit();
  // stepped stone base + front stairs
  k.platform('tower', 0, 0, 0, 9.2, 1.2, 8.8, WEI.stoneLo, WEI.gold);
  k.stairsZ('tower', 0, 4.0, 1.2, 2.8, 5, 1.5, WEI.stoneHi, { texture: TEX.stoneFine, edge: WEI.gold });
  for (const sx of [-1, 1]) k.box('tower', sx * 1.62, 0.72, 4.55, 0.32, 0.95, 1.5, WEI.stoneHi, { bevel: 0.05, roughness: 0.84, texture: TEX.stone });
  // stone shaft
  k.taper('tower', 0, 1.2, 0, 6.0, 5.8, 5.0, 4.8, 6.2, WEI.stone, { texture: TEX.stone, roughness: 0.86, metalness: 0.04 });
  k.pbox('tower', 0, 4.25, 2.84, 5.75, 0.18, 0.14, WEI.gold, { metalness: 0.5, roughness: 0.45 });
  for (const sz of [-1, 1]) k.pbox('tower', 0, 4.25, sz * 2.86, 5.75, 0.18, 0.14, WEI.gold, { metalness: 0.5, roughness: 0.45 });
  k.pbox('tower', 0, 3.55, 2.9, 1.3, 2.0, 0.10, '#2b2d31', {});
  k.pbox('tower', 0, 3.55, 2.95, 1.6, 2.3, 0.06, WEI.stoneLo, { roughness: 0.84 });
  // gallery floor + brackets
  for (const sx of [-2.4, 0, 2.4]) {
    k.pbox('tower', sx, 7.35, 2.55, 0.4, 0.5, 0.8, WEI.woodDark, { roughness: 0.78 });
    k.pbox('tower', sx, 7.35, -2.55, 0.4, 0.5, 0.8, WEI.woodDark, { roughness: 0.78 });
  }
  k.box('tower', 0, 7.62, 0, 6.9, 0.32, 6.9, WEI.wood, { bevel: 0.05, roughness: 0.8, texture: TEX.wood });
  k.pbox('tower', 0, 7.82, 3.38, 6.95, 0.09, 0.16, WEI.gold, { metalness: 0.5, roughness: 0.45 });
  // gallery railings
  for (const edge of [-3.3, 3.3]) {
    k.pbox('tower', 0, 8.42, edge, 6.7, 0.10, 0.12, WEI.redLacquer, { roughness: 0.6 });
    k.pbox('tower', 0, 8.9, edge, 6.7, 0.08, 0.11, WEI.gold, { metalness: 0.5, roughness: 0.45 });
    k.pbox('tower', edge, 8.42, 0, 0.12, 0.10, 6.7, WEI.redLacquer, { roughness: 0.6 });
    k.pbox('tower', edge, 8.9, 0, 0.11, 0.08, 6.7, WEI.gold, { metalness: 0.5, roughness: 0.45 });
    for (let i = -3; i <= 3; i++) {
      k.cyl('tower', i * 1.08, 7.78, edge, 0.07, 0.06, 1.15, WEI.redLacquer, { radialSegments: 6, roughness: 0.6 });
      k.cyl('tower', edge, 7.78, i * 1.08, 0.07, 0.06, 1.15, WEI.redLacquer, { radialSegments: 6, roughness: 0.6 });
    }
  }
  // gallery columns + hanging lanterns
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.column('tower', sx * 2.65, 7.78, sz * 2.65, 0.19, 2.45, WEI.redLacquer);
  for (const sx of [-2.65, 2.65]) k.column('tower', sx, 7.78, 0, 0.17, 2.45, WEI.redLacquer);
  for (const sz of [-2.65, 2.65]) k.column('tower', 0, 7.78, sz, 0.17, 2.45, WEI.redLacquer);
  k.lantern('tower', 0, 9.1, 3.05, 0.26);
  // tier 1 roof
  k.roofX('tower', 0, 10.12, 0, 6.1, 6.1, 1.75, { overhang: 0.78, color: WEI.tileBlue });
  // tier 2 room
  k.box('tower', 0, 12.8, 0, 3.3, 2.4, 3.3, WEI.plaster, { bevel: 0.05, roughness: 0.84, texture: TEX.plaster });
  for (const sx of [-1.45, 1.45]) for (const sz of [-1.45, 1.45]) k.column('tower', sx, 11.6, sz, 0.14, 2.45, WEI.redLacquer);
  k.box('tower', 0, 12.8, 1.68, 1.0, 1.1, 0.24, WEI.blue, { bevel: 0.04, roughness: 0.6 });
  k.box('tower', 0, 12.85, 1.70, 0.8, 0.9, 0.30, '#2c3e63', { glass: true, opacity: 0.55 });
  k.pbox('tower', 0, 12.85, 1.95, 0.08, 0.95, 0.06, WEI.gold, { metalness: 0.5, roughness: 0.45 });
  k.pbox('tower', 0, 12.85, 1.95, 0.85, 0.08, 0.06, WEI.gold, { metalness: 0.5, roughness: 0.45 });
  k.roofX('tower', 0, 13.95, 0, 4.4, 4.4, 1.55, { overhang: 0.72, color: WEI.tileBlue });
  // beacon brazier on top
  k.box('tower', 0, 15.58, 0, 1.7, 0.22, 1.7, WEI.iron, { bevel: 0.04, metalness: 0.5, roughness: 0.5 });
  k.polyLathe('tower', 0, 0, [[0.34, 0], [0.66, 0.22], [0.80, 0.48], [0.68, 0.62], [0.56, 0.5]], WEI.ironLo, { y0: 15.66, radialSegments: 10, metalness: 0.5, roughness: 0.5 });
  for (const a of [0, 1.26, 2.51, 3.77, 5.03]) k.cyl('tower', Math.sin(a) * 0.74, 15.62, Math.cos(a) * 0.74, 0.07, 0.05, 0.7, WEI.gold, { radialSegments: 6, metalness: 0.55, roughness: 0.42 });
  k.ell('tower', 0, 16.12, 0, 0.52, 0.24, 0.52, WEI.orange, { radialSegs: 10, heightSegs: 5, emissive: true, emissiveIntensity: 2.1 });
  k.flame('tower', 0, 16.22, 0, 0.82, 0.36, { seed: 3 });
  // hanging banners + side shields
  for (const sx of [-2.1, 2.1]) hangingBanner(k, 'tower', sx, 6.0, 2.86, 0.9, 2.5);
  k.shield('tower', 0, 2.2, 3.02, 1.05, 1.45, { face: WEI.blue });
  return finishStatic(k, `${themeId}_structure_defense_tower`, 'structure.defense_tower', 'Menara Pengawas Wei');
}
