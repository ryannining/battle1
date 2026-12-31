/**
 * Kerajaan Wei — command HQ / imperial palace on a two-tier stone terrace.
 */
import { WeiKit, WEI, shade, type P } from './kit.ts';
import { TEX, finishStatic } from './static.ts';

function balustrade(k: WeiKit, part: string, x0: number, x1: number, z: number, y: number, n: number): void {
  for (let i = 0; i < n; i++) {
    const x = n === 1 ? (x0 + x1) / 2 : x0 + ((x1 - x0) * i) / (n - 1);
    k.box(part, x, y + 0.42, z, 0.26, 0.84, 0.26, WEI.stoneHi, { bevel: 0.04, roughness: 0.84 });
    k.ell(part, x, y + 0.94, z, 0.15, 0.16, 0.15, WEI.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.55, roughness: 0.4 });
  }
  k.pbox(part, (x0 + x1) / 2, y + 0.62, z, Math.abs(x1 - x0), 0.12, 0.16, WEI.stoneHi, { roughness: 0.84 });
  k.pbox(part, (x0 + x1) / 2, y + 0.26, z, Math.abs(x1 - x0), 0.10, 0.14, WEI.stoneLo, { roughness: 0.86 });
}

export function buildCommandHQ(themeId: string): P {
  const k = new WeiKit();
  // two-tier stone terrace
  k.platform('palace', 0, 0, -0.45, 17.6, 1.3, 12.7, WEI.stone, WEI.gold);
  k.box('palace', 0, 0.35, -0.45, 17.8, 0.16, 12.9, WEI.stoneLo, { bevel: 0.05, roughness: 0.88, texture: TEX.stone });
  k.platform('palace', 0, 1.3, -0.95, 14.6, 0.95, 9.6, WEI.stoneHi, WEI.gold);
  // balustrades on upper terrace
  balustrade(k, 'palace', -6.9, -2.85, 3.72, 2.25, 4);
  balustrade(k, 'palace', 2.85, 6.9, 3.72, 2.25, 4);
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const z = -5.3 + i * 2.15;
      k.box('palace', sx * 7.22, 2.25 + 0.42, z, 0.26, 0.84, 0.26, WEI.stoneHi, { bevel: 0.04, roughness: 0.84 });
      k.ell('palace', sx * 7.22, 2.25 + 0.94, z, 0.15, 0.16, 0.15, WEI.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.55, roughness: 0.4 });
    }
    k.pbox('palace', sx * 7.22, 2.25 + 0.62, -1.0, 0.16, 0.12, 8.6, WEI.stoneHi, { roughness: 0.84 });
  }
  // grand front stairs + cheek walls + braziers
  k.stairsZ('palace', 0, 3.75, 2.25, 5.4, 10, 2.9, WEI.stoneHi, { texture: TEX.stoneFine, edge: WEI.gold });
  for (const sx of [-1, 1]) {
    k.box('palace', sx * 2.95, 1.2, 5.1, 0.42, 0.8, 2.9, WEI.stoneHi, { bevel: 0.06, roughness: 0.84, texture: TEX.stone });
    k.ell('palace', sx * 2.95, 1.72, 6.55, 0.24, 0.26, 0.24, WEI.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.55, roughness: 0.4 });
    // braziers at stair foot (front plaza)
    k.cyl('palace', sx * 3.65, 0.0, 6.55, 0.22, 0.30, 0.85, WEI.iron, { radialSegments: 8, metalness: 0.5, roughness: 0.5 });
    k.polyLathe('palace', sx * 3.65, 6.55, [[0.26, 0], [0.48, 0.16], [0.56, 0.34], [0.46, 0.42]], WEI.gold, { y0: 0.85, radialSegments: 8, metalness: 0.55, roughness: 0.42 });
    k.flame('palace', sx * 3.65, 1.24, 6.55, 0.85, 0.32, { seed: sx });
  }
  // hall podium
  k.box('palace', 0, 2.45, -1.05, 12.0, 0.36, 6.7, WEI.stoneHi, { bevel: 0.06, roughness: 0.84, texture: TEX.stone });
  k.pbox('palace', 0, 2.66, 2.32, 12.0, 0.09, 0.14, WEI.gold, { metalness: 0.5, roughness: 0.45 });
  // main hall columns + plaster core
  k.box('palace', 0, 4.88, -1.15, 10.2, 4.4, 5.0, WEI.plaster, { bevel: 0.06, roughness: 0.84, texture: TEX.plaster });
  const colXs = [-5.4, -3.2, -1.1, 1.1, 3.2, 5.4];
  for (const cx of colXs) {
    k.column('palace', cx, 2.65, 1.95, 0.23, 4.75, WEI.redLacquer);
    k.column('palace', cx, 2.65, -4.15, 0.23, 4.75, WEI.redLacquer);
  }
  for (const sx of [-1, 1]) for (const cz of [-2.25, -0.15]) k.column('palace', sx * 5.4, 2.65, cz, 0.23, 4.75, WEI.redLacquer);
  // front doors & lattice windows (between front columns)
  for (const bx of [-4.3, -2.15, 0, 2.15, 4.3]) {
    k.box('palace', bx, 4.55, 1.38, 1.72, 3.5, 0.12, WEI.redLacquer, { bevel: 0.03, roughness: 0.62 });
    k.pbox('palace', bx, 4.55, 1.46, 1.38, 3.1, 0.06, '#2e4a72', { glass: true, opacity: 0.55, roughness: 0.2 });
    for (let i = -1; i <= 1; i++) k.pbox('palace', bx + i * 0.45, 4.55, 1.50, 0.06, 3.1, 0.04, WEI.gold, { metalness: 0.5, roughness: 0.45 });
    for (let j = -2; j <= 2; j++) k.pbox('palace', bx, 4.55 + j * 0.62, 1.50, 1.38, 0.06, 0.04, WEI.gold, { metalness: 0.5, roughness: 0.45 });
  }
  k.box('palace', 0, 6.65, 1.50, 3.2, 1.05, 0.16, WEI.gold, { bevel: 0.05, metalness: 0.56, roughness: 0.38 });
  k.pbox('palace', 0, 6.65, 1.60, 2.6, 0.7, 0.08, WEI.blue, { roughness: 0.5, metalness: 0.2 });
  k.ell('palace', 0, 6.65, 1.66, 0.24, 0.24, 0.045, WEI.goldHi, { radialSegs: 10, heightSegs: 5, metalness: 0.6, roughness: 0.36 });
  // entablature + red railing
  k.box('palace', 0, 7.22, -1.1, 11.6, 0.48, 6.3, WEI.redLacquer, { bevel: 0.05, roughness: 0.6, texture: TEX.wood });
  k.pbox('palace', 0, 7.50, 2.18, 11.7, 0.10, 0.16, WEI.gold, { metalness: 0.55, roughness: 0.42 });
  k.pbox('palace', 0, 7.02, 2.20, 11.4, 0.12, 0.14, WEI.gold, { metalness: 0.55, roughness: 0.42 });
  for (let i = 0; i < 12; i++) k.cyl('palace', -5.2 + i * 0.95, 7.48, 2.32, 0.05, 0.045, 0.45, WEI.redLacquer, { radialSegments: 6 });
  k.pbox('palace', 0, 7.95, 2.32, 11.0, 0.08, 0.09, WEI.gold, { metalness: 0.55, roughness: 0.42 });
  // big lower roof
  k.roofX('palace', 0, 7.42, -1.05, 12.6, 6.6, 2.85, { overhang: 1.0, color: WEI.tileBlue });
  // upper storey
  k.box('palace', 0, 11.42, -1.05, 6.4, 2.9, 3.8, WEI.plaster, { bevel: 0.06, roughness: 0.84, texture: TEX.plaster });
  for (const sx of [-3.05, 3.05]) for (const sz of [-2.75, 0.65]) k.column('palace', sx, 10.05, sz, 0.18, 3.05, WEI.redLacquer);
  k.box('palace', 0, 12.15, 0.92, 6.3, 0.18, 0.14, WEI.gold, { bevel: 0.04, metalness: 0.55, roughness: 0.42 });
  for (const bx of [-1.9, 0, 1.9]) {
    k.pbox('palace', bx, 11.5, 0.88, 1.5, 1.4, 0.09, '#2e4a72', { glass: true, opacity: 0.55, roughness: 0.2 });
    for (let i = -1; i <= 1; i++) k.pbox('palace', bx + i * 0.48, 11.5, 0.94, 0.06, 1.4, 0.04, WEI.gold, { metalness: 0.5, roughness: 0.45 });
    k.pbox('palace', bx, 11.5, 0.94, 1.5, 0.06, 0.04, WEI.gold, { metalness: 0.5, roughness: 0.45 });
  }
  // upper roof + gold spire
  k.roofX('palace', 0, 12.95, -1.05, 8.0, 4.6, 2.45, { overhang: 0.85, color: WEI.tileBlue });
  k.cyl('palace', 0, 15.4, -1.05, 0.17, 0.07, 0.62, WEI.gold, { radialSegments: 8, metalness: 0.6, roughness: 0.36 });
  k.ell('palace', 0, 16.08, -1.05, 0.19, 0.22, 0.19, WEI.goldHi, { radialSegs: 10, heightSegs: 6, metalness: 0.6, roughness: 0.34 });
  // side wings (smaller pavilion halls)
  for (const sx of [-1, 1]) {
    const wx = sx * 6.55, wz = 2.0;
    k.box('palace', wx, 2.56, wz, 3.1, 0.48, 3.5, WEI.stoneHi, { bevel: 0.05, roughness: 0.84, texture: TEX.stone });
    k.box('palace', wx, 4.12, wz, 2.4, 2.55, 2.8, WEI.plaster, { bevel: 0.05, roughness: 0.84, texture: TEX.plaster });
    for (const dx of [-1.15, 1.15]) for (const dz of [-1.3, 1.3]) k.column('palace', wx + dx, 2.8, wz + dz, 0.15, 2.75, WEI.redLacquer);
    k.pbox('palace', wx, 4.2, wz + 1.42, 1.35, 1.4, 0.09, '#2e4a72', { glass: true, opacity: 0.55, roughness: 0.2 });
    for (let i = -1; i <= 1; i++) k.pbox('palace', wx + i * 0.42, 4.2, wz + 1.47, 0.055, 1.4, 0.04, WEI.gold, { metalness: 0.5, roughness: 0.45 });
    k.pbox('palace', wx, 4.2, wz + 1.47, 1.35, 0.055, 0.04, WEI.gold, { metalness: 0.5, roughness: 0.45 });
    k.box('palace', wx, 5.5, wz, 2.8, 0.3, 3.2, WEI.redLacquer, { bevel: 0.04, roughness: 0.62 });
    k.roofX('palace', wx, 5.56, wz, 3.5, 3.7, 1.78, { overhang: 0.72, color: WEI.tileBlue });
    // side eave lantern
    k.lantern('palace', wx + sx * 1.75, 5.2, wz + 1.55, 0.22);
  }
  // terrace banners + front lanterns
  for (const sx of [-1, 1]) {
    k.banner('palace', sx * 7.75, 1.3, 4.6, 5.0, 1.05, 0.74, { dir: sx < 0 ? 1 : -1 });
    k.lantern('palace', sx * 6.6, 3.55, 4.0, 0.24);
  }
  return finishStatic(k, `${themeId}_structure_command_hq`, 'structure.command_hq', 'Istana Wei / Markas Utama');
}
