/**
 * Kerajaan Wei — stone arch bridge (20 m span on X) and rice paddy resource field.
 */
import { WeiKit, WEI, shade, rng, polyArch, type P, type Vec2 } from './kit.ts';
import { TEX, finishStatic } from './static.ts';

function deckY(x: number): number {
  return 1.25 + 0.95 * Math.cos((Math.PI * x) / 20);
}

export function buildBridge(themeId: string): P {
  const k = new WeiKit();
  // side walls with arch cut-out (slightly below deck line, parapets on top)
  const topPts: Vec2[] = [];
  for (let i = 0; i <= 20; i++) {
    const x = 9.95 - (19.9 * i) / 20;
    topPts.push([x, deckY(x) + 0.92]);
  }
  // outer wall silhouette: bottom edge -> right -> top curve (right to left) -> left close (CCW)
  const outer: Vec2[] = [[-9.95, 0], [9.95, 0], ...topPts];
  // arch opening hole (CW): base near ground, elliptical arch
  const hole: Vec2[] = [];
  const ax = 6.6, ay = 2.05, base = 0.03;
  for (let i = 0; i <= 14; i++) {
    const t = -1 + (2 * i) / 14;
    const x = ax * t;
    hole.push([x, base + ay * Math.sqrt(Math.max(0, 1 - t * t))]);
  }
  hole.push([ax, base], [-ax, base]); // right-bottom -> left-bottom closes CW
  // correct winding: outer CCW, hole CW
  const area = (p: Vec2[]) => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[i], r = p[(i + 1) % p.length]; a += q[0] * r[1] - r[0] * q[1]; } return a / 2; };
  const outerCCW = area(outer) < 0 ? [...outer].reverse() : outer;
  const holeCW = area(hole) > 0 ? [...hole].reverse() : hole;
  for (const sz of [-1, 1]) {
    k.polyExtrude('bridge', outerCCW, 0.72, WEI.stone, { axis: 'z', pos: [0, 0, sz * 4.05], holes: [holeCW], roughness: 0.86, metalness: 0.04, texture: TEX.stone });
    // parapet rail cap + posts on top of wall
    for (let i = 0; i < 10; i++) {
      const x = -9.0 + i * 2.0;
      const y = deckY(x) + 0.92;
      k.box('bridge', x, y + 0.20, sz * 4.05, 0.34, 0.46, 0.86, WEI.stoneHi, { bevel: 0.05, roughness: 0.84, texture: TEX.stoneFine });
      k.box('bridge', x, y + 0.50, sz * 4.05, 0.42, 0.14, 0.92, WEI.gold, { bevel: 0.04, metalness: 0.5, roughness: 0.44 });
      if (i % 3 === 1) {
        k.ell('bridge', x, y + 0.66, sz * 4.05, 0.16, 0.16, 0.16, WEI.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.55, roughness: 0.4 });
        k.lantern('bridge', x, y + 0.5, sz * 4.05, 0.20);
      }
    }
    // balustrade rails between posts (follow slope)
    for (let i = 0; i < 9; i++) {
      const x0 = -9.0 + i * 2.0, x1 = x0 + 2.0, xm = (x0 + x1) / 2;
      const ym = deckY(xm) + 0.92 + 0.42;
      const ang = Math.atan2(deckY(x0) - deckY(x1), 2.0);
      k.pbox('bridge', xm, ym, sz * 4.05, 1.7, 0.10, 0.16, WEI.stoneHi, { rot: [0, 0, ang], roughness: 0.84 });
      k.pbox('bridge', xm, ym - 0.28, sz * 4.05, 1.7, 0.08, 0.13, WEI.stoneLo, { rot: [0, 0, ang], roughness: 0.84 });
    }
    // gold keystone at arch crown on outer face
    k.pbox('bridge', 0, 2.12, sz * 4.43, 0.5, 0.6, 0.10, WEI.gold, { metalness: 0.55, roughness: 0.42 });
    k.ell('bridge', 0, 2.12, sz * 4.49, 0.18, 0.18, 0.04, WEI.blueHi, { radialSegs: 8, heightSegs: 4 });
  }
  // arch ring stones along opening (front/back)
  for (const sz of [-1, 1]) {
    for (let i = 0; i <= 12; i++) {
      const t = -0.94 + (1.88 * i) / 12;
      const x = 6.6 * t, y = 0.12 + 2.05 * Math.sqrt(Math.max(0, 1 - t * t));
      const ang = Math.atan2(2.05 * t, 6.6 * Math.sqrt(Math.max(0.01, 1 - t * t)));
      k.pbox('bridge', x, y, sz * 4.43, 0.46, 0.34, 0.10, i % 2 === 0 ? WEI.stoneHi : WEI.stoneLo, { rot: [0, 0, ang], roughness: 0.84 });
    }
  }
  // deck slabs following the arch curve
  for (let i = 0; i < 15; i++) {
    const x = -9.6 + i * (19.2 / 14);
    const y = deckY(x);
    const ang = Math.atan2(deckY(x - 0.3) - deckY(x + 0.3), 0.6);
    k.box('bridge', x, y - 0.05, 0, 1.36, 0.26, 7.5, shade(WEI.stone, i % 2 === 0 ? 0.05 : -0.03), { bevel: 0.04, roughness: 0.86, texture: TEX.cobble, rot: [0, 0, ang] });
  }
  // abutment blocks hiding ends
  for (const sx of [-1, 1]) {
    k.box('bridge', sx * 9.45, 0.62, 0, 1.1, 1.24, 8.6, WEI.stoneLo, { bevel: 0.06, roughness: 0.86, texture: TEX.stone });
    k.box('bridge', sx * 9.1, 1.22, 0, 0.4, 0.28, 7.4, WEI.stoneHi, { bevel: 0.05, roughness: 0.84 });
  }
  return finishStatic(k, `${themeId}_structure_bridge`, 'structure.bridge', 'Jembatan Batu Wei');
}

export function buildResourceField(themeId: string): P {
  const k = new WeiKit();
  const rand = rng(7781);
  // earth base
  k.box('field', 0, 0.12, 0, 17.0, 0.24, 17.0, WEI.soil, { bevel: 0.06, roughness: 0.94, texture: TEX.soil });
  k.box('field', 0, 0.05, 0, 17.2, 0.10, 17.2, WEI.soilLo, { bevel: 0.04, roughness: 0.95 });
  // 2x2 paddy plots with bunds
  const plotCenters: Array<[number, number]> = [[-4.25, -4.25], [4.25, -4.25], [-4.25, 4.25], [4.25, 4.25]];
  for (const [px, pz] of plotCenters) {
    // water
    k.pbox('field', px, 0.265, pz, 7.6, 0.05, 7.6, WEI.water, { glass: true, opacity: 0.55, roughness: 0.15 });
    // muddy rim
    for (const s of [-1, 1]) {
      k.box('field', px, 0.31, pz + s * 3.95, 8.2, 0.16, 0.36, WEI.soilLo, { bevel: 0.04, roughness: 0.92 });
      k.box('field', px + s * 3.95, 0.31, pz, 0.36, 0.16, 8.2, WEI.soilLo, { bevel: 0.04, roughness: 0.92 });
    }
    // young rice rows along Z
    for (let r = 0; r < 6; r++) {
      const rx = px - 3.1 + r * 1.24;
      for (let c = 0; c < 4; c++) {
        const rz = pz - 2.75 + c * 1.85 + (rand() - 0.5) * 0.2;
        const yy = 0.30 + (rand() - 0.5) * 0.03;
        k.box('field', rx, yy + 0.16, rz, 0.26, 0.34, 1.5, rand() > 0.5 ? WEI.rice : WEI.riceHi, { bevel: 0.05, roughness: 0.88, rot: [0, (rand() - 0.5) * 0.1, (rand() - 0.5) * 0.08] });
      }
    }
  }
  // central bund cross paths (raised, with grass tops)
  k.box('field', 0, 0.30, 0, 0.9, 0.20, 17.0, WEI.soilLo, { bevel: 0.05, roughness: 0.92 });
  k.box('field', 0, 0.30, 0, 17.0, 0.20, 0.9, WEI.soilLo, { bevel: 0.05, roughness: 0.92 });
  for (let i = 0; i < 9; i++) {
    k.box('field', 0, 0.42, -7.6 + i * 1.9, 0.5, 0.05, 1.2, WEI.rice, { roughness: 0.9 });
    if (i % 2 === 0) k.box('field', -7.6 + i * 1.9, 0.42, 0, 1.2, 0.05, 0.5, WEI.rice, { roughness: 0.9 });
  }
  // scarecrow in the front-right plot
  const scx = 4.2, scz = 4.3;
  k.cyl('field', scx, 0.3, scz, 0.05, 0.04, 1.05, WEI.woodDark, { radialSegments: 6 });
  k.pbox('field', scx, 1.02, scz, 0.95, 0.07, 0.07, WEI.wood, { metalness: 0.1 });
  k.taper('field', scx, 0.55, scz, 0.46, 0.20, 0.24, 0.14, 0.36, WEI.blue, { roughness: 0.85 });
  k.ell('field', scx, 1.20, scz, 0.16, 0.17, 0.15, WEI.cream, { radialSegs: 8, heightSegs: 5, roughness: 0.9 });
  k.cyl('field', scx, 1.32, scz, 0.36, 0.05, 0.18, WEI.thatch, { radialSegments: 10, roughness: 0.9 });
  k.ell('field', scx, 1.20, scz + 0.13, 0.025, 0.025, 0.02, WEI.black, { radialSegs: 5, heightSegs: 4 });
  // small thatched field hut at back-left corner
  const hx = -6.6, hz = -6.4;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cyl('field', hx + sx * 0.85, 0.28, hz + sz * 0.7, 0.06, 0.055, 0.95, WEI.woodDark, { radialSegments: 6 });
  k.box('field', hx, 0.34, hz, 2.1, 0.14, 1.7, WEI.wood, { bevel: 0.03, roughness: 0.82 });
  k.polyExtrude('field', [[0, -0.85], [0.55, 0], [0, 0.85]], 2.3, WEI.thatch, { axis: 'x', pos: [hx, 1.18, hz], roughness: 0.9, texture: TEX.thatch });
  k.pbox('field', hx, 1.75, hz, 2.4, 0.08, 0.12, WEI.woodDark);
  // wooden water wheel at the irrigation channel
  const wx = 0.0, wz = -7.4;
  k.cylBetween('field', wx - 0.16, 0.95, wz, wx + 0.16, 0.95, wz, 0.52, 0.52, WEI.wood, { radialSegments: 12, roughness: 0.8 });
  k.torus('field', wx + 0.17, 0.95, wz, 0.52, 0.06, WEI.woodDark, { rot: [0, 0, Math.PI / 2] });
  k.torus('field', wx - 0.17, 0.95, wz, 0.52, 0.06, WEI.woodDark, { rot: [0, 0, Math.PI / 2] });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    k.pbox('field', wx, 0.95 + Math.cos(a) * 0.27, wz + Math.sin(a) * 0.27, 0.34, 0.5, 0.06, WEI.woodLight, { rot: [(a), 0, 0], roughness: 0.82 });
  }
  k.ell('field', wx, 0.95, wz, 0.16, 0.16, 0.16, WEI.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.5, roughness: 0.45 });
  // earthen irrigation channel strip along -X edge
  k.box('field', -8.1, 0.27, 0, 0.7, 0.06, 16.4, WEI.water, { glass: true, opacity: 0.55, roughness: 0.15 });
  return finishStatic(k, `${themeId}_structure_resource_field`, 'structure.resource_field', 'Lahan Sumber Daya Wei');
}
