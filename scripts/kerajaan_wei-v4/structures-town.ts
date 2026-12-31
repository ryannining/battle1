/**
 * Kerajaan Wei — quarters (courtyard house), barracks complex, supply depot (granary on stilts).
 */
import { WeiKit, WEI, shade, type P } from './kit.ts';
import { TEX, finishStatic } from './static.ts';

function latticeWindow(k: WeiKit, part: string, x: number, y: number, z: number, w: number, h: number, rotY = 0): void {
  const dx = rotY === 0 ? 0 : 0.05, dz = rotY === 0 ? 0.05 : 0;
  k.box(part, x, y, z, w + 0.22, h + 0.22, 0.12, WEI.woodDark, { bevel: 0.03, roughness: 0.75, rot: [0, rotY, 0] });
  k.pbox(part, x, y, z + (rotY === 0 ? 0.07 : 0), w, h, 0.06, '#39517c', { glass: true, opacity: 0.55, roughness: 0.2, emissive: true, emissiveIntensity: 0.25, rot: [0, rotY, 0] });
  for (let i = -1; i <= 1; i++) k.pbox(part, x + (rotY === 0 ? i * w * 0.28 : 0), y, z + (rotY === 0 ? 0.10 : 0) + i * w * 0.28 * 0, 0.07, h, 0.04, WEI.gold, { metalness: 0.5, roughness: 0.45, rot: [0, rotY, 0] });
  void dx; void dz;
}

export function buildQuarters(themeId: string): P {
  const k = new WeiKit();
  k.platform('house', 0, 0, 0, 8.8, 0.5, 7.6, WEI.stoneLo, WEI.gold);
  // house body: stone base + plaster wall + timber frame
  k.box('house', 0, 1.05, -0.85, 6.2, 1.1, 4.4, WEI.stone, { bevel: 0.05, roughness: 0.86, texture: TEX.stone });
  k.box('house', 0, 2.45, -0.85, 6.0, 3.8, 4.2, WEI.plaster, { bevel: 0.06, roughness: 0.84, texture: TEX.plaster });
  // timber corner + mid beams
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) k.box('house', sx * 3.02, 2.45, -0.85 + sz * 2.1, 0.26, 3.9, 0.26, WEI.woodDark, { bevel: 0.03, roughness: 0.78, texture: TEX.wood });
    k.box('house', sx * 3.04, 2.45, -0.85, 0.22, 3.9, 0.22, WEI.woodDark, { bevel: 0.03, roughness: 0.78 });
    for (const sz of [-1, 1]) k.box('house', sx * 1.55, 2.45, -0.85 + sz * 2.13, 0.2, 3.9, 0.2, WEI.woodDark, { bevel: 0.03, roughness: 0.78 });
  }
  for (const sy of [1.62, 4.32]) k.box('house', 0, sy, -0.85, 6.3, 0.24, 4.45, WEI.woodDark, { bevel: 0.03, roughness: 0.78, texture: TEX.wood });
  k.pbox('house', 0, 3.85, 1.30, 6.0, 0.12, 0.08, WEI.gold, { metalness: 0.5, roughness: 0.45 });
  // front door + windows
  k.box('house', 0, 2.0, 1.28, 1.5, 2.5, 0.14, WEI.redLacquer, { bevel: 0.04, roughness: 0.6, texture: TEX.wood });
  k.pbox('house', 0, 2.0, 1.37, 0.08, 2.5, 0.05, WEI.woodDark, {});
  for (const dx of [-0.34, 0.34]) for (const dy of [-0.75, -0.25, 0.25, 0.75]) k.ell('house', dx, 2.0 + dy, 1.37, 0.07, 0.07, 0.04, WEI.goldHi, { radialSegs: 6, heightSegs: 4, metalness: 0.6, roughness: 0.36 });
  k.ell('house', 0, 3.42, 1.30, 0.40, 0.34, 0.10, WEI.gold, { radialSegs: 10, heightSegs: 5, metalness: 0.56, roughness: 0.4 });
  k.ell('house', 0, 3.42, 1.40, 0.22, 0.20, 0.05, WEI.blue, { radialSegs: 8, heightSegs: 4 });
  for (const wx of [-2.1, 2.1]) latticeWindow(k, 'house', wx, 2.85, 1.28, 1.25, 1.05);
  for (const sx of [-1, 1]) for (const wz of [-1.7, 0.0, 1.7]) latticeWindow(k, 'house', sx * 3.03, 2.9, -0.85 + wz, 1.05, 1.0, Math.PI / 2);
  // main blue hip roof
  k.box('house', 0, 4.48, -0.85, 6.7, 0.30, 4.9, WEI.redLacquer, { bevel: 0.05, roughness: 0.62, texture: TEX.wood });
  k.roofX('house', 0, 4.52, -0.85, 6.6, 4.9, 2.3, { overhang: 0.78, color: WEI.tileBlue });
  // front porch (columns, roof, floor)
  k.box('house', 0, 0.58, 2.15, 5.9, 0.16, 2.0, WEI.wood, { bevel: 0.04, roughness: 0.8, texture: TEX.wood });
  for (const px of [-2.5, -0.85, 0.85, 2.5]) k.column('house', px, 0.62, 2.75, 0.14, 3.75, WEI.redLacquer);
  k.box('house', 0, 4.24, 2.75, 5.9, 0.3, 0.24, WEI.redLacquer, { bevel: 0.04, roughness: 0.62 });
  k.pbox('house', 0, 4.3, 2.89, 5.95, 0.09, 0.08, WEI.gold, { metalness: 0.55, roughness: 0.42 });
  k.roofX('house', 0, 4.42, 2.1, 5.9, 2.2, 0.85, { overhang: 0.5, color: WEI.tileBlue, horns: true, finials: false });
  for (const lx of [-2.5, 2.5]) k.lantern('house', lx, 3.4, 2.95, 0.22);
  k.stairsZ('house', 0, 2.95, 0.66, 2.4, 3, 0.9, WEI.stoneHi, { texture: TEX.stoneFine, edge: WEI.gold });
  // small side props: potted bamboo + jars
  for (const sx of [-1, 1]) {
    k.polyLathe('house', sx * 3.7, 2.6, [[0.26, 0], [0.36, 0.1], [0.42, 0.42], [0.34, 0.46]], WEI.bronze, { y0: 0.5, radialSegments: 10, metalness: 0.45, roughness: 0.5 });
    for (let i = 0; i < 4; i++) k.cyl('house', sx * 3.7 + Math.sin(i * 1.7) * 0.16, 0.92, 2.6 + Math.cos(i * 1.9) * 0.16, 0.035, 0.025, 1.25 + i * 0.12, WEI.bamboo, { radialSegments: 6 });
  }
  return finishStatic(k, `${themeId}_structure_quarters`, 'structure.quarters', 'Rumah Asrama Wei');
}

export function buildBarracks(themeId: string): P {
  const k = new WeiKit();
  k.platform('barracks', 0, 0, 0, 12.0, 0.4, 8.4, WEI.stoneLo, WEI.gold);
  // main hall
  k.box('barracks', 0, 1.05, -1.8, 7.8, 1.3, 4.2, WEI.stone, { bevel: 0.05, roughness: 0.86, texture: TEX.stone });
  k.box('barracks', 0, 2.75, -1.8, 7.6, 3.4, 4.0, WEI.plaster, { bevel: 0.06, roughness: 0.84, texture: TEX.plaster });
  for (const cx of [-3.75, -1.9, 0, 1.9, 3.75]) {
    k.column('barracks', cx, 0.4, 0.32, 0.17, 3.95, WEI.redLacquer);
    k.column('barracks', cx, 0.4, -3.9, 0.17, 3.95, WEI.redLacquer);
  }
  k.box('barracks', 0, 4.38, -1.8, 8.2, 0.34, 4.5, WEI.redLacquer, { bevel: 0.05, roughness: 0.62, texture: TEX.wood });
  k.pbox('barracks', 0, 4.56, 0.48, 8.25, 0.09, 0.1, WEI.gold, { metalness: 0.55, roughness: 0.42 });
  k.roofX('barracks', 0, 4.42, -1.8, 8.4, 4.8, 2.3, { overhang: 0.8, color: WEI.tileBlue });
  // door + windows on hall front
  k.box('barracks', 0, 2.05, 0.24, 1.8, 2.6, 0.14, WEI.redLacquer, { bevel: 0.04, roughness: 0.6 });
  k.pbox('barracks', 0, 2.05, 0.33, 0.08, 2.6, 0.05, WEI.woodDark, {});
  k.ell('barracks', 0, 3.72, 0.26, 0.42, 0.34, 0.10, WEI.gold, { radialSegs: 10, heightSegs: 5, metalness: 0.56, roughness: 0.4 });
  for (const wx of [-2.85, -1.0, 1.0, 2.85]) latticeWindow(k, 'barracks', wx, 2.9, 0.22, 1.25, 1.1);
  // front courtyard walls (gate gap x in [-1.7, 1.7])
  for (const sx of [-1, 1]) {
    k.box('barracks', sx * 3.95, 1.05, 3.55, 4.4, 1.3, 0.5, WEI.stone, { bevel: 0.05, roughness: 0.86, texture: TEX.stone });
    k.box('barracks', sx * 3.95, 1.78, 3.55, 4.5, 0.16, 0.62, WEI.stoneHi, { bevel: 0.04, roughness: 0.84 });
    k.pbox('barracks', sx * 3.95, 1.86, 3.55, 4.5, 0.07, 0.66, WEI.gold, { metalness: 0.5, roughness: 0.45 });
    k.box('barracks', sx * 5.72, 1.05, 0.5, 0.5, 1.3, 6.1, WEI.stone, { bevel: 0.05, roughness: 0.86, texture: TEX.stone });
    k.box('barracks', sx * 5.72, 1.78, 0.5, 0.62, 0.16, 6.2, WEI.stoneHi, { bevel: 0.04, roughness: 0.84 });
    k.pbox('barracks', sx * 5.72, 1.86, 0.5, 0.66, 0.07, 6.2, WEI.gold, { metalness: 0.5, roughness: 0.45 });
    // gate pillars + open doors
    k.column('barracks', sx * 1.95, 0.4, 3.55, 0.22, 2.5, WEI.redLacquer);
    k.box('barracks', sx * 2.6, 1.6, 3.86, 1.25, 2.0, 0.14, WEI.redLacquer, { bevel: 0.04, roughness: 0.6 });
    for (const dy of [-0.6, 0, 0.6]) k.ell('barracks', sx * 2.6, 1.6 + dy, 3.95, 0.07, 0.07, 0.04, WEI.goldHi, { radialSegs: 6, heightSegs: 4, metalness: 0.6, roughness: 0.36 });
  }
  // small blue gate roof
  k.roofX('barracks', 0, 2.92, 3.55, 4.6, 1.25, 0.72, { overhang: 0.48, color: WEI.tileBlue, finials: true });
  k.box('barracks', 0, 2.8, 3.55, 4.0, 0.28, 0.5, WEI.redLacquer, { bevel: 0.04, roughness: 0.62 });
  k.pbox('barracks', 0, 2.82, 3.84, 1.5, 0.42, 0.08, WEI.gold, { metalness: 0.56, roughness: 0.38 });
  k.pbox('barracks', 0, 2.82, 3.89, 1.2, 0.26, 0.05, WEI.blue, { roughness: 0.5 });
  // flagpole
  k.cyl('barracks', -5.35, 0.4, 3.0, 0.085, 0.05, 8.65, WEI.woodDark, { radialSegments: 8, roughness: 0.6 });
  k.ell('barracks', -5.35, 9.10, 3.0, 0.14, 0.16, 0.14, WEI.goldHi, { radialSegs: 9, heightSegs: 5, metalness: 0.6, roughness: 0.36 });
  k.pbox('barracks', -5.35, 8.55, 3.0, 0.16, 0.16, 0.16, WEI.gold, { metalness: 0.55, roughness: 0.42 });
  k.banner('barracks', -5.18, 4.9, 3.0, 3.4, 1.15, 0.85, { dir: 1 });
  // weapon racks in courtyard
  for (const rx of [-3.3, 3.3]) {
    const rz = 2.35;
    for (const sx of [-0.75, 0.75]) k.cyl('barracks', rx + sx, 0.4, rz, 0.055, 0.045, 1.65, WEI.woodDark, { radialSegments: 6 });
    k.pbox('barracks', rx, 1.85, rz, 1.7, 0.08, 0.10, WEI.wood, { roughness: 0.78 });
    k.pbox('barracks', rx, 1.05, rz, 1.6, 0.07, 0.12, WEI.woodDark, { roughness: 0.78 });
    for (let i = 0; i < 5; i++) {
      const px = rx - 0.6 + i * 0.3;
      k.cylBetween('barracks', px, 0.42, rz + 0.10, px, 2.55, rz + 0.02, 0.03, 0.03, WEI.wood, { radialSegments: 6 });
      k.polyExtrude('barracks', [[-0.05, 0], [0.05, 0], [0, 0.28], [-0.04, 0.13]], 0.04, WEI.steel, { axis: 'x', pos: [px, 2.55, rz + 0.02], metalness: 0.7, roughness: 0.3 });
    }
    k.shield('barracks', rx + (rx > 0 ? 1.05 : -1.05), 1.2, rz + 0.12, 0.78, 0.98, { face: WEI.blue });
  }
  // training dummy
  k.cyl('barracks', 1.9, 0.4, 2.45, 0.07, 0.06, 1.9, WEI.woodDark, { radialSegments: 6 });
  k.pbox('barracks', 1.9, 1.72, 2.45, 1.15, 0.09, 0.09, WEI.wood, {});
  k.ell('barracks', 1.9, 1.95, 2.45, 0.34, 0.48, 0.28, WEI.thatch, { radialSegs: 9, heightSegs: 6, roughness: 0.92 });
  k.ell('barracks', 1.9, 2.52, 2.45, 0.20, 0.22, 0.20, WEI.steel, { radialSegs: 8, heightSegs: 5, metalness: 0.6, roughness: 0.35 });
  // banners on side walls
  for (const sx of [-1, 1]) k.banner('barracks', sx * 5.72, 1.9, 2.2, 1.7, 0.75, 0.45, { dir: sx < 0 ? -1 : 1 });
  return finishStatic(k, `${themeId}_structure_barracks`, 'structure.barracks', 'Barak Wei');
}

export function buildSupplyDepot(themeId: string): P {
  const k = new WeiKit();
  k.platform('depot', 0, 0, 0, 8.8, 0.6, 8.8, WEI.stoneLo, WEI.gold);
  // timber stilts + braces
  for (const sx of [-3.4, 0, 3.4]) for (const sz of [-3.4, 0, 3.4]) {
    k.cyl('depot', sx, 0.6, sz, 0.17, 0.15, 1.4, WEI.woodDark, { radialSegments: 8, roughness: 0.8, texture: TEX.wood });
    k.box('depot', sx, 1.98, sz, 0.42, 0.14, 0.42, WEI.stoneHi, { bevel: 0.03, roughness: 0.82 });
  }
  for (const sx of [-1, 1]) {
    k.cylBetween('depot', sx * 3.4, 0.8, 3.4, sx * 3.4, 1.75, 0.3, 0.06, 0.06, WEI.woodDark, { radialSegments: 6 });
    k.cylBetween('depot', sx * 3.4, 0.8, -3.4, sx * 3.4, 1.75, -0.3, 0.06, 0.06, WEI.woodDark, { radialSegments: 6 });
    k.cylBetween('depot', sx * 3.4, 0.8, 0.3, sx * 3.4, 1.75, 3.4, 0.06, 0.06, WEI.woodDark, { radialSegments: 6 });
    k.cylBetween('depot', sx * 3.4, 0.8, -0.3, sx * 3.4, 1.75, -3.4, 0.06, 0.06, WEI.woodDark, { radialSegments: 6 });
  }
  // floor deck
  k.box('depot', 0, 2.0, 0, 7.9, 0.22, 7.9, WEI.wood, { bevel: 0.05, roughness: 0.8, texture: TEX.wood });
  k.pbox('depot', 0, 2.13, 3.96, 7.95, 0.09, 0.12, WEI.gold, { metalness: 0.5, roughness: 0.45 });
  // plank walls
  k.box('depot', 0, 3.65, 0, 7.0, 3.1, 7.0, WEI.woodLight, { bevel: 0.06, roughness: 0.82, texture: TEX.wood });
  for (let i = -3; i <= 3; i++) {
    const p = i * 1.0;
    k.pbox('depot', p, 3.65, 3.52, 0.16, 3.1, 0.10, WEI.woodDark, { roughness: 0.8 });
    k.pbox('depot', p, 3.65, -3.52, 0.16, 3.1, 0.10, WEI.woodDark, { roughness: 0.8 });
    k.pbox('depot', 3.52, 3.65, p, 0.10, 3.1, 0.16, WEI.woodDark, { roughness: 0.8 });
    k.pbox('depot', -3.52, 3.65, p, 0.10, 3.1, 0.16, WEI.woodDark, { roughness: 0.8 });
  }
  k.pbox('depot', 0, 5.08, 0, 7.12, 0.18, 7.12, WEI.woodDark, { roughness: 0.8 });
  k.pbox('depot', 0, 2.28, 0, 7.12, 0.16, 7.12, WEI.woodDark, { roughness: 0.8 });
  // front double loading doors + emblem
  k.box('depot', 0, 3.55, 3.55, 2.9, 2.7, 0.16, WEI.redLacquer, { bevel: 0.04, roughness: 0.62 });
  k.pbox('depot', 0, 3.55, 3.65, 0.09, 2.7, 0.05, WEI.woodDark, {});
  for (const dx of [-1.0, -0.5, 0.5, 1.0]) k.pbox('depot', dx, 3.55, 3.65, 0.07, 2.5, 0.04, WEI.gold, { metalness: 0.5, roughness: 0.45 });
  k.ell('depot', 0, 4.55, 3.68, 0.42, 0.40, 0.10, WEI.gold, { radialSegs: 10, heightSegs: 5, metalness: 0.56, roughness: 0.4 });
  k.ell('depot', 0, 4.55, 3.78, 0.24, 0.23, 0.05, WEI.blue, { radialSegs: 8, heightSegs: 4 });
  // side ventilation louvers
  for (const sx of [-1, 1]) for (const wz of [-1.6, 1.6]) {
    k.box('depot', sx * 3.53, 4.1, wz, 0.14, 0.9, 1.1, WEI.woodDark, { bevel: 0.03, roughness: 0.8 });
    for (let i = -1; i <= 1; i++) k.pbox('depot', sx * 3.61, 4.1 + i * 0.25, wz, 0.06, 0.12, 0.95, WEI.woodLight, {});
  }
  // loading stairs front
  k.stairsZ('depot', 0, 3.96, 2.0, 2.8, 5, 2.1, WEI.wood, { texture: TEX.woodFine, edge: WEI.woodDark });
  // big blue tiled roof
  k.box('depot', 0, 5.24, 0, 7.9, 0.30, 7.9, WEI.redLacquer, { bevel: 0.05, roughness: 0.62, texture: TEX.wood });
  k.roofX('depot', 0, 5.3, 0, 8.0, 8.0, 2.15, { overhang: 0.86, color: WEI.tileBlue });
  // ridge flag pole
  k.cyl('depot', 0, 7.35, 0, 0.06, 0.04, 2.35, WEI.woodDark, { radialSegments: 7 });
  k.ell('depot', 0, 9.75, 0, 0.11, 0.13, 0.11, WEI.goldHi, { radialSegs: 8, heightSegs: 5, metalness: 0.6, roughness: 0.36 });
  k.banner('depot', 0.05, 7.55, 0, 2.05, 0.95, 0.62, { dir: 1 });
  // stored goods under floor & on base
  for (let i = 0; i < 3; i++) k.crate('depot', -2.7 + i * 0.72, 0.6, 3.85, 0.64, shade(WEI.woodLight, i * -0.04), i * 0.2);
  k.crate('depot', -2.35, 1.24, 3.9, 0.52, WEI.woodLight, 0.3);
  k.barrel('depot', 2.55, 0.6, 4.0, 0.34, 0.82);
  k.barrel('depot', 3.25, 0.6, 3.7, 0.32, 0.78, WEI.woodDark);
  // rice sacks stack beside stairs
  for (let i = 0; i < 5; i++) {
    const sx = i % 3, sy = Math.floor(i / 3);
    k.ell('depot', 2.6 + sx * 0.62 - sy * 0.3, 0.78 + sy * 0.42, -3.6 + sy * 0.15, 0.34, 0.24, 0.26, i % 2 === 0 ? WEI.cream : WEI.thatch, { radialSegs: 8, heightSegs: 5, roughness: 0.92 });
  }
  for (const sz of [-2.6, -3.3]) k.barrel('depot', -3.0, 0.6, sz, 0.33, 0.8, WEI.wood);
  // thatch bundle stacks
  for (let i = 0; i < 3; i++) k.cyl('depot', -3.1 + i * 0.62, 0.6, 2.7, 0.28, 0.26, 0.95, WEI.thatch, { radialSegments: 8, roughness: 0.92 });
  return finishStatic(k, `${themeId}_structure_supply_depot`, 'structure.supply_depot', 'Gudang Logistik Wei');
}
