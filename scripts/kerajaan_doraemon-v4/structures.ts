/**
 * Kerajaan Doraemon — walls, gatehouse & buildings (blue/white Doraemon palace style).
 */
import { V4Kit } from '../v4/kit.ts';
import type { P } from '../v4/kit.ts';
import { fitAndGround, CONTRACT_TARGET_M } from '../v4/contract.ts';
import { C, shade, rng, polyRect, polyCircle, polyArch, polyPolygon, polyStar } from './kit.ts';
import { steamPuffs } from '../v4/kit.ts';

function bellEmblem(k: V4Kit, part: string, x: number, y: number, z: number, r = 0.5): void {
  k.cylBetween(part, x, y, z, x, y, z + 0.12, r, r, C.white, { radialSegments: 14, roughness: 0.5 });
  k.torus(part, x, y, z + 0.13, r * 0.82, 0.07, C.blue, { rot: [Math.PI / 2, 0, 0] });
  k.ell(part, x, y, z + 0.16, r * 0.56, r * 0.56, 0.10, C.bell, { top: C.goldHi, bot: C.gold, metalness: 0.6, roughness: 0.3 });
  k.pbox(part, x, y - r * 0.1, z + 0.27, r * 0.55, r * 0.12, 0.04, C.ink);
  k.ell(part, x, y - r * 0.36, z + 0.22, r * 0.14, r * 0.12, r * 0.12, C.bell, { metalness: 0.5, radialSegs: 6, heightSegs: 4 });
}

function finishStatic(k: V4Kit, id: string, registryId: string, name: string, kind: 'building' | 'prop' = 'building'): P {
  const asset = k.finish(id, registryId, name, kind, 'prop_static', { partParents: {}, bones: {}, animations: [], customAnimations: [] });
  fitAndGround(asset, CONTRACT_TARGET_M[registryId]);
  return asset;
}

export function buildWallH(): P {
  const k = new V4Kit();
  k.box('wall', 0, 0.6, 0, 16.4, 1.2, 3.0, C.stoneLo, { texture: { kind: 'stone', scale: 2.4, strength: 0.6 }, roughness: 0.85 });
  k.box('wall', 0, 3.0, 0, 15.4, 3.8, 2.4, C.stone, { texture: { kind: 'stone', scale: 2.2, strength: 0.55 }, roughness: 0.8 });
  k.box('wall', 0, 5.05, 0, 15.7, 0.42, 2.7, C.blue, { top: C.blueHi, bot: C.blueLo, roughness: 0.55 });
  for (const sx of [-1, 1]) {
    k.box('wall', sx * 7.7, 3.7, 0, 1.0, 7.4, 3.1, C.white, { top: '#ffffff', bot: C.whiteLo, texture: { kind: 'plaster', scale: 2.0, strength: 0.4 } });
    k.box('wall', sx * 7.7, 7.0, 0, 1.15, 0.5, 3.3, C.blueLo);
    k.ell('wall', sx * 7.7, 7.35, 0, 0.36, 0.35, 0.36, C.bell, { metalness: 0.55, roughness: 0.35, radialSegs: 8, heightSegs: 5 });
  }
  k.merlonsX('wall', -6.9, 6.9, 5.26, 0, 2.4, 11, C.stone, 0.72, 0.92, C.blue);
  // front face decorations: blue vertical buttress ribs + bell panels
  for (let i = 0; i < 5; i++) {
    const x = -5.6 + i * 2.8;
    k.box('wall', x, 3.0, 1.22, 0.55, 3.4, 0.18, C.blueLo, { roughness: 0.55 });
    if (i % 2 === 0) bellEmblem(k, 'wall', x, 2.9, 1.32, 0.36);
  }
  k.polyExtrude('wall', polyArch(1.1, 1.5, 8), 0.12, C.glassDark, { axis: 'z', pos: [-1.4, 3.6, 1.20], glass: true, opacity: 0.7 });
  k.polyExtrude('wall', polyArch(1.1, 1.5, 8), 0.12, C.glassDark, { axis: 'z', pos: [1.4, 3.6, 1.20], glass: true, opacity: 0.7 });
  return finishStatic(k, 'kerajaan_doraemon_wall_perimeter_h', 'wall.perimeter_h', 'Tembok Benteng Doraemon');
}

export function buildWallV(): P {
  const k = new V4Kit();
  k.box('wall', 0, 0.6, 0, 3.0, 1.2, 16.4, C.stoneLo, { texture: { kind: 'stone', scale: 2.4, strength: 0.6 }, roughness: 0.85 });
  k.box('wall', 0, 3.0, 0, 2.4, 3.8, 15.4, C.stone, { texture: { kind: 'stone', scale: 2.2, strength: 0.55 }, roughness: 0.8 });
  k.box('wall', 0, 5.05, 0, 2.7, 0.42, 15.7, C.blue, { top: C.blueHi, bot: C.blueLo, roughness: 0.55 });
  for (const sz of [-1, 1]) {
    k.box('wall', 0, 3.7, sz * 7.7, 3.1, 7.4, 1.0, C.white, { top: '#ffffff', bot: C.whiteLo, texture: { kind: 'plaster', scale: 2.0, strength: 0.4 } });
    k.box('wall', 0, 7.0, sz * 7.7, 3.3, 0.5, 1.15, C.blueLo);
    k.ell('wall', 0, 7.35, sz * 7.7, 0.36, 0.35, 0.36, C.bell, { metalness: 0.55, roughness: 0.35, radialSegs: 8, heightSegs: 5 });
  }
  k.merlonsZ('wall', -6.9, 6.9, 5.26, 0, 2.4, 11, C.stone, 0.72, 0.92, C.blue);
  for (let i = 0; i < 5; i++) {
    const z = -5.6 + i * 2.8;
    k.box('wall', 1.22, 3.0, z, 0.18, 3.4, 0.55, C.blueLo, { roughness: 0.55 });
    if (i % 2 === 0) {
      k.cylBetween('wall', 1.30, 2.9, z, 1.42, 2.9, z, 0.34, 0.34, C.white, { radialSegments: 12 });
      k.ell('wall', 1.42, 2.9, z, 0.07, 0.22, 0.22, C.bell, { metalness: 0.55, radialSegs: 8, heightSegs: 4 });
    }
  }
  return finishStatic(k, 'kerajaan_doraemon_wall_perimeter_v', 'wall.perimeter_v', 'Tembok Benteng Doraemon (Z)');
}

export function buildCornerBastion(): P {
  const k = new V4Kit();
  // corner round tower at (-3.0, -3.0)
  const tx = -3.0, tz = -3.0;
  k.polyExtrude('wall', polyPolygon(2.3, 8, Math.PI / 8), 1.2, C.stoneLo, { axis: 'y', pos: [tx, 0.6, tz], texture: { kind: 'stone', scale: 2.2, strength: 0.55 } });
  k.cyl('wall', tx, 1.2, tz, 2.05, 1.85, 4.0, C.white, { top: '#ffffff', bot: C.whiteLo, radialSegments: 12, roughness: 0.75, texture: { kind: 'plaster', scale: 2.0, strength: 0.4 } });
  k.cyl('wall', tx, 5.0, tz, 2.25, 2.25, 0.5, C.blue, { radialSegments: 12, roughness: 0.55 });
  k.merlonsZ('wall', tz - 1.4, tz + 1.4, 5.5, tx - 1.9, 0.7, 4, C.stone, 0.65, 0.75, C.blue);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    k.box('wall', tx + Math.cos(a) * 2.0, 5.95, tz + Math.sin(a) * 2.0, 0.75, 0.7, 0.75, C.stone, { rot: [0, -a, 0], bevel: 0.03 });
  }
  k.polyLathe('wall', tx, tz, [[2.15, 0.0], [2.25, 0.55], [1.7, 1.4], [0.85, 2.1], [0.20, 2.55], [0.06, 2.9]], C.roofBlue, { y0: 6.0, radialSegments: 12, roughness: 0.55, texture: 'roof_tile' });
  k.ell('wall', tx, 9.1, tz, 0.32, 0.32, 0.32, C.bell, { metalness: 0.55, roughness: 0.3, top: C.goldHi });
  // +X wing (z around tz)
  k.box('wall', 1.0, 0.55, tz, 8.6, 1.1, 2.9, C.stoneLo, { texture: { kind: 'stone', scale: 2.2, strength: 0.55 }, roughness: 0.85 });
  k.box('wall', 1.0, 2.85, tz, 8.0, 3.5, 2.3, C.stone, { texture: { kind: 'stone', scale: 2.2, strength: 0.55 } });
  k.box('wall', 1.0, 4.75, tz, 8.2, 0.38, 2.6, C.blue, { top: C.blueHi, bot: C.blueLo });
  k.merlonsX('wall', -2.6, 4.6, 4.94, tz, 2.3, 6, C.stone, 0.78, 0.85, C.blue);
  // +Z wing (x around tx)
  k.box('wall', tx, 0.55, 1.0, 2.9, 1.1, 8.6, C.stoneLo, { texture: { kind: 'stone', scale: 2.2, strength: 0.55 }, roughness: 0.85 });
  k.box('wall', tx, 2.85, 1.0, 2.3, 3.5, 8.0, C.stone, { texture: { kind: 'stone', scale: 2.2, strength: 0.55 } });
  k.box('wall', tx, 4.75, 1.0, 2.6, 0.38, 8.2, C.blue, { top: C.blueHi, bot: C.blueLo });
  k.merlonsZ('wall', -2.6, 4.6, 4.94, tx, 2.3, 6, C.stone, 0.78, 0.85, C.blue);
  // blue banners
  for (const [bx, bz] of [[1.8, tz + 1.25], [tx + 1.25, 1.8]]) {
    k.pbox('wall', bx, 3.4, bz, 0.55, 1.3, 0.07, C.red);
    k.ell('wall', bx, 3.4, bz + 0.06, 0.16, 0.16, 0.05, C.bell, { metalness: 0.5, radialSegs: 6, heightSegs: 4 });
  }
  return finishStatic(k, 'kerajaan_doraemon_wall_corner_bastion', 'wall.corner_bastion', 'Menara Sudut Doraemon');
}

export function buildBarricade(): P {
  const k = new V4Kit();
  const r = rng(4242);
  // sandbag / gabion base
  for (let i = 0; i < 12; i++) {
    const x = -6.0 + i * 1.08;
    k.ell('wall', x, 0.42, 0.35, 0.62, 0.44, 0.46, i % 2 ? C.stone : C.whiteLo, { top: '#ffffff', bot: C.stoneLo, roughness: 0.85, texture: 'fabric', radialSegs: 8, heightSegs: 5 });
    k.ell('wall', x + 0.2, 0.42, -0.4, 0.55, 0.40, 0.42, C.stone, { roughness: 0.85, texture: 'fabric', radialSegs: 8, heightSegs: 5 });
  }
  // crossing wooden stakes
  for (let i = 0; i < 7; i++) {
    const x = -5.6 + i * 1.86;
    const lean = 0.36;
    k.cylBetween('wall', x, 0.2, 0.55, x + 0.65, 4.2 + r() * 0.4, 0.55, 0.17, 0.13, C.woodLo, { radialSegments: 7, roughness: 0.8, texture: 'wood_plank' });
    k.cylBetween('wall', x + 1.1, 0.2, -0.55, x + 0.45, 4.0 + r() * 0.4, -0.55, 0.17, 0.13, C.woodLo, { radialSegments: 7, roughness: 0.8, texture: 'wood_plank' });
    k.polySweep('wall', polyCircle(0.13, 6), [
      { x: x + 0.4, y: 4.15, z: 0.55, sx: 1.0, sy: 1.0 },
      { x: x + 0.74, y: 4.85, z: 0.55, sx: 0.2, sy: 0.2 },
    ], C.woodHi, { roughness: 0.7 });
  }
  // rolled cable / logs stacked (reference has big rolls)
  for (const [x, y, z, rr] of [[-1.6, 1.25, 0.15, 0.55], [-0.55, 1.3, 0.25, 0.55], [0.6, 2.1, 0.1, 0.52], [2.1, 1.2, 0.2, 0.5]] as Array<[number, number, number, number]>) {
    k.cylBetween('wall', x - 1.15, y, z, x + 1.15, y, z, rr, rr, C.blue, { top: C.blueHi, bot: C.blueLo, radialSegments: 12, roughness: 0.6, metalness: 0.25 });
    k.torus('wall', x - 1.15, y, z, rr * 0.8, 0.07, C.white, { rot: [0, 0, Math.PI / 2] });
    k.torus('wall', x + 1.15, y, z, rr * 0.8, 0.07, C.white, { rot: [0, 0, Math.PI / 2] });
  }
  // banner pole
  k.cyl('wall', 5.4, 0, -0.2, 0.07, 0.05, 5.1, C.woodLo, { radialSegments: 7 });
  k.pbox('wall', 5.95, 4.4, -0.2, 0.95, 1.15, 0.06, C.red);
  k.ell('wall', 5.95, 4.4, -0.14, 0.28, 0.28, 0.07, C.bell, { metalness: 0.55, radialSegs: 8, heightSegs: 5 });
  k.ell('wall', 5.4, 5.14, -0.2, 0.12, 0.12, 0.12, C.gold, { metalness: 0.55 });
  return finishStatic(k, 'kerajaan_doraemon_wall_barricade', 'wall.barricade', 'Barikade Doraemon');
}

export function buildMainGate(): P {
  const k = new V4Kit();
  // side wings (x 5.2..13.8) — opening x -5..5, y 0..5, z faces empty
  for (const sx of [-1, 1]) {
    const cx = sx * 9.6;
    k.box('gate', cx, 0.75, 0, 8.4, 1.5, 6.6, C.stoneLo, { texture: { kind: 'stone', scale: 2.4, strength: 0.55 }, roughness: 0.85 });
    k.box('gate', cx, 4.25, 0, 8.2, 5.5, 5.6, C.white, { top: '#ffffff', bot: C.whiteLo, texture: { kind: 'plaster', scale: 2.2, strength: 0.45 }, roughness: 0.75 });
    k.box('gate', cx, 7.15, 0, 8.5, 0.45, 5.9, C.blue, { top: C.blueHi, bot: C.blueLo });
    k.merlonsX('gate', cx - 4.0, cx + 4.0, 7.38, 0, 5.6, 5, C.stone, 0.72, 0.85, C.blue);
    // flanking round tower
    const tx = sx * 11.9, tz = 1.4;
    k.cyl('gate', tx, 0, tz, 1.95, 1.75, 8.6, C.white, { top: '#ffffff', bot: C.whiteLo, radialSegments: 12, roughness: 0.75, texture: { kind: 'plaster', scale: 2.2, strength: 0.4 } });
    k.cyl('gate', tx, 3.0, tz, 1.86, 1.86, 0.4, C.blue, { radialSegments: 12 });
    k.cyl('gate', tx, 6.0, tz, 1.80, 1.80, 0.4, C.blue, { radialSegments: 12 });
    k.torus('gate', tx, 8.6, tz, 1.9, 0.28, C.blueLo, { roughness: 0.55 });
    k.polyLathe('gate', tx, tz, [[2.0, 0.0], [2.1, 0.5], [1.55, 1.3], [0.75, 1.95], [0.18, 2.35], [0.05, 2.6]], C.roofRed, { y0: 8.6, radialSegments: 12, roughness: 0.55, texture: 'roof_tile' });
    k.ell('gate', tx, 11.45, tz, 0.28, 0.28, 0.28, C.bell, { metalness: 0.55, roughness: 0.3, top: C.goldHi });
    // tower window
    k.polyExtrude('gate', polyArch(0.8, 1.2, 6), 0.12, C.glassDark, { axis: 'z', pos: [tx, 4.1, tz + 1.74], glass: true, opacity: 0.7 });
    // banner on front
    k.pbox('gate', cx, 4.9, 2.86, 1.0, 2.0, 0.07, C.red);
    k.ell('gate', cx, 4.9, 2.93, 0.30, 0.30, 0.06, C.bell, { metalness: 0.55, radialSegs: 8, heightSegs: 5 });
    // clear pillar edge at x = sx*5.2
    k.box('gate', sx * 5.25, 2.6, 0, 0.9, 5.2, 3.6, C.stone, { texture: { kind: 'stone', scale: 2.0, strength: 0.5 }, roughness: 0.8 });
    k.box('gate', sx * 5.25, 5.05, 0, 1.05, 0.45, 3.9, C.blue);
  }
  // lintel above opening (y >= 5.0); nothing below y=5 between x -5..5
  k.box('gate', 0, 6.0, 0, 10.6, 1.0, 3.0, C.blueLo, { top: C.blue, bot: C.navy, texture: { kind: 'stone', scale: 2.2, strength: 0.4 } });
  k.box('gate', 0, 6.65, 0, 10.9, 0.35, 3.3, C.white, { top: '#ffffff', bot: C.whiteLo });
  bellEmblem(k, 'gate', 0, 7.6, 1.5, 0.85);
  // upper gatehouse hall
  k.box('gate', 0, 9.7, 0, 9.2, 3.4, 4.6, C.white, { top: '#ffffff', bot: C.whiteLo, texture: { kind: 'plaster', scale: 2.2, strength: 0.45 } });
  k.box('gate', 0, 8.6, 0, 9.6, 0.4, 5.0, C.blue);
  for (const sx of [-1, 1]) {
    k.box('gate', sx * 3.0, 9.7, 2.36, 0.5, 3.0, 0.2, C.blueLo);
    k.polyExtrude('gate', polyArch(1.2, 1.8, 6), 0.1, C.glow, { axis: 'z', pos: [sx * 1.4, 8.9, 2.30], emissive: true, emissiveIntensity: 0.8 });
  }
  k.pagodaRoofX('gate', 0, 11.4, 0, 9.4, 5.2, 3.3, C.roofBlue, { overhang: 0.75, curve: 0.3, cap: C.bell, texture: 'roof_tile' });
  // ridge ornaments
  for (const sx of [-1, 1]) k.ell('gate', sx * 5.4, 14.9, 0, 0.35, 0.42, 0.35, C.gold, { metalness: 0.55, radialSegs: 8, heightSegs: 5 });
  k.ell('gate', 0, 15.3, 0, 0.42, 0.42, 0.42, C.bell, { metalness: 0.55, roughness: 0.3, top: C.goldHi });
  k.cyl('gate', 0, 15.6, 0, 0.09, 0.04, 1.1, C.gold, { metalness: 0.55 });
  // flags
  k.cyl('gate', -9.6, 7.5, -1.8, 0.06, 0.045, 2.2, C.woodLo, { radialSegments: 6 });
  k.pbox('gate', -9.1, 9.0, -1.8, 0.9, 1.1, 0.07, C.blue);
  k.cyl('gate', 9.6, 7.5, -1.8, 0.06, 0.045, 2.2, C.woodLo, { radialSegments: 6 });
  k.pbox('gate', 10.1, 9.0, -1.8, 0.9, 1.1, 0.07, C.blue);
  return finishStatic(k, 'kerajaan_doraemon_structure_main_gate', 'structure.main_gate', 'Gerbang Utama Doraemon');
}

export function buildDefenseTower(): P {
  const k = new V4Kit();
  const r = rng(909);
  // octagonal base
  k.polyExtrude('tower', polyPolygon(3.9, 8, Math.PI / 8), 1.4, C.stoneLo, { axis: 'y', pos: [0, 0.7, 0], texture: { kind: 'stone', scale: 2.4, strength: 0.55 }, roughness: 0.85 });
  k.polyExtrude('tower', polyPolygon(3.4, 8, Math.PI / 8), 0.5, C.blue, { axis: 'y', pos: [0, 1.65, 0] });
  // striped lighthouse shaft
  const segs = 5;
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs, t1 = (i + 1) / segs;
    const r0 = 2.35 - t0 * 0.72, r1 = 2.35 - t1 * 0.72;
    k.cyl('tower', 0, 1.9 + i * 1.72, 0, r0, r1, 1.72, i % 2 ? C.white : C.blue, { top: i % 2 ? '#ffffff' : C.blueHi, bot: i % 2 ? C.whiteLo : C.blueLo, radialSegments: 14, roughness: 0.6, texture: i % 2 ? 'plaster' : undefined });
  }
  // balustrade gallery
  k.cyl('tower', 0, 10.5, 0, 2.55, 2.55, 0.42, C.white, { top: '#ffffff', bot: C.whiteLo, radialSegments: 16 });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    k.box('tower', Math.cos(a) * 2.45, 11.25, Math.sin(a) * 2.45, 0.4, 0.6, 0.4, C.stone, { rot: [0, -a, 0] });
  }
  k.torus('tower', 0, 10.72, 0, 2.5, 0.16, C.blueLo);
  // lantern room (glass + gold frame + glow)
  k.cyl('tower', 0, 10.92, 0, 1.45, 1.45, 0.55, C.blueLo, { radialSegments: 12 });
  k.cyl('tower', 0, 11.47, 0, 1.28, 1.28, 2.0, C.cyanGlow, { radialSegments: 12, emissive: true, emissiveIntensity: 1.1, glass: true, opacity: 0.85 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    k.cyl('tower', Math.cos(a) * 1.34, 11.47, Math.sin(a) * 1.34, 0.11, 0.11, 2.0, C.gold, { radialSegments: 6, metalness: 0.55 });
  }
  k.ell('tower', 0, 12.5, 0, 0.52, 0.52, 0.52, C.bell, { emissive: true, emissiveIntensity: 1.0, metalness: 0.4, top: C.goldHi });
  // blue conical roof
  k.cyl('tower', 0, 13.47, 0, 1.72, 1.72, 0.35, C.blueLo, { radialSegments: 14 });
  k.polyLathe('tower', 0, 0, [[1.85, 0.0], [1.7, 0.5], [1.2, 1.2], [0.5, 1.75], [0.08, 2.05]], C.roofBlue, { y0: 13.8, radialSegments: 14, roughness: 0.55, texture: 'roof_tile' });
  k.cyl('tower', 0, 15.82, 0, 0.10, 0.04, 1.0, C.gold, { radialSegments: 7, metalness: 0.55 });
  k.ell('tower', 0, 16.86, 0, 0.13, 0.13, 0.13, C.goldHi, { metalness: 0.55, radialSegs: 7, heightSegs: 4 });
  // door + windows + bell crest on front (+Z)
  k.polyExtrude('tower', polyArch(1.6, 2.4, 8), 0.35, C.blueLo, { axis: 'z', pos: [0, 0.0, 2.12] });
  k.polyExtrude('tower', polyArch(1.1, 1.9, 8), 0.2, C.wood, { axis: 'z', pos: [0, 0.05, 2.32], texture: 'wood_plank' });
  bellEmblem(k, 'tower', 0, 5.6, 2.16, 0.55);
  for (const y of [3.4, 7.2]) {
    k.polyExtrude('tower', polyArch(0.9, 1.5, 6), 0.2, C.glow, { axis: 'z', pos: [0, y, 1.98 - (y - 3.4) * 0.07], emissive: true, emissiveIntensity: 0.8 });
  }
  // 4 corner buttress stubs
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const x = Math.cos(a) * 3.0, z = Math.sin(a) * 3.0;
    k.box('tower', x, 1.1, z, 1.1, 2.2, 1.1, C.stone, { rot: [0, -a, 0], texture: { kind: 'stone', scale: 1.8, strength: 0.5 } });
    k.ell('tower', x, 2.35, z, 0.3, 0.25, 0.3, C.bell, { metalness: 0.5, radialSegs: 6, heightSegs: 4 });
  }
  // flag near top
  k.cyl('tower', 1.65, 14.2, -1.2, 0.05, 0.04, 1.9, C.woodLo, { radialSegments: 6 });
  k.pbox('tower', 2.1, 15.6, -1.2, 0.8, 0.9, 0.06, C.red);
  return finishStatic(k, 'kerajaan_doraemon_structure_defense_tower', 'structure.defense_tower', 'Menara Pengawas Doraemon');
}

export function buildBridge(): P {
  const k = new V4Kit();
  // arched deck extruded along Z (width 8.2), spanning X
  const L = 9.8, rise = 1.25, baseY = 1.15, thick = 0.42;
  const n = 14;
  const top: Array<[number, number]> = [];
  const bot: Array<[number, number]> = [];
  for (let i = 0; i <= n; i++) {
    const x = -L + (2 * L * i) / n;
    const y = baseY + rise * (1 - (x / L) * (x / L));
    top.push([x, y]);
  }
  for (let i = n; i >= 0; i--) {
    const x = -L + (2 * L * i) / n;
    const y = baseY + rise * (1 - (x / L) * (x / L)) - thick;
    bot.push([x, y]);
  }
  k.polyExtrude('bridge', [...top, ...bot], 8.2, C.wood, { axis: 'z', pos: [0, 0, 0], roughness: 0.75, texture: { kind: 'wood_plank', scale: 1.8, strength: 0.6, bump: 0.5 } });
  // blue side beams under deck edges
  for (const sz of [-4.15, 4.15]) {
    k.cylBetween('bridge', -9.4, baseY - 0.28, sz, 0, baseY + rise - 0.28, sz, 0.16, 0.16, C.blue, { radialSegments: 7 });
    k.cylBetween('bridge', 0, baseY + rise - 0.28, sz, 9.4, baseY - 0.28, sz, 0.16, 0.16, C.blue, { radialSegments: 7 });
  }
  // railings: posts + rails both sides
  for (const sz of [-4.05, 4.05]) {
    for (let i = 0; i <= 10; i++) {
      const x = -9.2 + (18.4 * i) / 10;
      const y = baseY + rise * (1 - (x / L) * (x / L));
      k.cylBetween('bridge', x, y, sz, x, y + 0.92, sz, 0.085, 0.075, C.woodLo, { radialSegments: 7, texture: 'wood_plank' });
      k.ell('bridge', x, y + 0.98, sz, 0.11, 0.11, 0.11, C.bell, { metalness: 0.5, radialSegs: 6, heightSegs: 4 });
    }
    let prevX = -9.2, prevY = baseY + rise * (1 - (prevX / L) ** 2) + 0.86;
    for (let i = 1; i <= 10; i++) {
      const x = -9.2 + (18.4 * i) / 10;
      const y = baseY + rise * (1 - (x / L) * (x / L)) + 0.86;
      k.cylBetween('bridge', prevX, prevY, sz, x, y, sz, 0.07, 0.07, C.blueLo, { radialSegments: 7 });
      prevX = x; prevY = y;
    }
  }
  // stone piers + abutments
  for (const sx of [-5.6, 5.6]) {
    k.box('bridge', sx, 0.85, 0, 1.2, 1.7, 7.6, C.stone, { texture: { kind: 'stone', scale: 2.0, strength: 0.55 } });
    k.polyExtrude('bridge', polyArch(2.6, 1.7, 8), 7.6, C.stoneLo, { axis: 'z', pos: [sx, 0, -0.0] });
  }
  for (const sx of [-9.4, 9.4]) {
    k.box('bridge', sx, 0.55, 0, 1.4, 1.1, 8.6, C.stoneLo, { texture: { kind: 'stone', scale: 2.2, strength: 0.55 } });
  }
  // blue banners on lamps at both ends
  for (const sx of [-8.6, 8.6]) {
    for (const sz of [-4.05, 4.05]) {
      k.cylBetween('bridge', sx, baseY + 0.2, sz, sx, baseY + 1.8, sz, 0.06, 0.05, C.woodLo, { radialSegments: 6 });
      k.pbox('bridge', sx, baseY + 1.5, sz, 0.06, 0.85, 0.6, C.red);
      k.ell('bridge', sx, baseY + 1.95, sz, 0.10, 0.10, 0.10, C.bell, { metalness: 0.55 });
    }
  }
  return finishStatic(k, 'kerajaan_doraemon_structure_bridge', 'structure.bridge', 'Jembatan Doraemon');
}

export function buildResourceField(): P {
  const k = new V4Kit();
  // flat farm plots with low borders (height <= 1.2 m)
  k.box('field', 0, 0.06, 0, 17.0, 0.12, 17.0, C.woodLo, { texture: { kind: 'cobble', scale: 2.6, strength: 0.5 }, roughness: 0.9 });
  // water channels (blue cross)
  k.box('field', 0, 0.16, 0, 17.0, 0.16, 1.0, C.blueHi, { roughness: 0.25, metalness: 0.3 });
  k.box('field', 0, 0.16, 0, 1.0, 0.16, 17.0, C.blueHi, { roughness: 0.25, metalness: 0.3 });
  // 4 plots with crop rows
  const r = rng(7171);
  const plots: Array<[number, number]> = [[-4.6, -4.6], [4.6, -4.6], [-4.6, 4.6], [4.6, 4.6]];
  for (const [px, pz] of plots) {
    k.box('field', px, 0.22, pz, 7.4, 0.24, 7.4, '#6a4b34', { texture: { kind: 'cobble', scale: 1.6, strength: 0.5 }, roughness: 0.95 });
    for (let i = 0; i < 5; i++) {
      const z = pz - 2.8 + i * 1.4;
      k.box('field', px, 0.42, z, 6.4, 0.28, 0.55, i % 2 ? C.green : C.greenHi, { roughness: 0.85 });
      for (let j = 0; j < 5; j++) {
        const x = px - 2.6 + j * 1.3;
        k.ell('field', x, 0.56, z + (r() - 0.5) * 0.16, 0.34, 0.22, 0.34, j % 2 ? C.green : C.greenLo, { radialSegs: 6, heightSegs: 4, roughness: 0.85 });
        if ((i + j) % 3 === 0) k.ell('field', x + 0.15, 0.66, z, 0.12, 0.10, 0.12, C.bell, { emissive: true, emissiveIntensity: 0.4, radialSegs: 5, heightSegs: 3 });
      }
    }
    // low blue fence posts corner
    for (const sx of [-1, 1]) k.pbox('field', px + sx * 3.5, 0.55, pz + 3.5, 0.16, 0.75, 0.16, C.blue);
  }
  // center crossing: small well with blue wheel (low, <=1.1m)
  k.cyl('field', 0, 0.0, 0, 0.55, 0.5, 0.55, C.stoneLo, { radialSegments: 10, texture: { kind: 'stone', scale: 1.2, strength: 0.5 } });
  k.cyl('field', 0, 0.52, 0, 0.44, 0.44, 0.08, C.blueHi, { radialSegments: 10, roughness: 0.25 });
  k.cylBetween('field', -0.62, 0.78, 0, -0.30, 0.78, 0, 0.16, 0.16, C.woodLo, { radialSegments: 7 });
  k.cylBetween('field', 0.30, 0.78, 0, 0.62, 0.78, 0, 0.16, 0.16, C.woodLo, { radialSegments: 7 });
  k.cylBetween('field', -0.68, 0.55, 0, 0.68, 0.55, 0, 0.05, 0.05, C.blueLo, { radialSegments: 5 });
  k.torus('field', 0, 0.78, 0, 0.42, 0.07, C.bell, { rot: [0, 0, Math.PI / 2], metalness: 0.5 });
  // corner tool crate + rolled hose
  k.box('field', 6.8, 0.45, -6.8, 0.9, 0.65, 0.9, C.wood, { texture: 'wood_plank' });
  k.cylBetween('field', 5.6, 0.35, -7.2, 7.2, 0.35, -7.2, 0.32, 0.32, C.blue, { radialSegments: 10 });
  return finishStatic(k, 'kerajaan_doraemon_structure_resource_field', 'structure.resource_field', 'Lahan Sumber Daya Doraemon');
}

export function buildCommandHQ(): P {
  const k = new V4Kit();
  // podium tiers
  k.polyExtrude('hq', polyRect(18.0, 13.6, 1.2, 3), 1.0, C.stoneLo, { axis: 'y', pos: [0, 0.5, 0], texture: { kind: 'stone', scale: 2.6, strength: 0.55 }, roughness: 0.85 });
  k.polyExtrude('hq', polyRect(16.2, 11.8, 1.0, 3), 0.8, C.stone, { axis: 'y', pos: [0, 1.4, 0], texture: { kind: 'stone', scale: 2.4, strength: 0.5 }, roughness: 0.8 });
  k.box('hq', 0, 2.02, 0, 16.6, 0.35, 12.2, C.blue, { top: C.blueHi, bot: C.blueLo });
  // grand front staircase + blue carpet (outside opening, at +Z)
  for (let i = 0; i < 4; i++) {
    k.box('hq', 0, 0.2 + i * 0.36, 7.6 - i * 0.35, 8.4 - i * 0.3, 0.34, 0.9, C.stone, { texture: { kind: 'stone', scale: 1.8, strength: 0.45 } });
  }
  k.box('hq', 0, 0.35, 7.9, 2.3, 0.15, 5.6, C.red, { roughness: 0.65 });
  // central hall
  k.box('hq', 0, 5.3, 0, 10.2, 6.6, 8.0, C.white, { top: '#ffffff', bot: C.whiteLo, texture: { kind: 'plaster', scale: 2.4, strength: 0.45 }, roughness: 0.75 });
  k.box('hq', 0, 8.7, 0, 10.8, 0.5, 8.6, C.blue, { top: C.blueHi, bot: C.blueLo });
  k.box('hq', 0, 2.55, 0, 10.5, 0.55, 8.4, C.blueLo);
  // pilasters front
  for (const x of [-4.4, -2.8, 2.8, 4.4]) {
    k.box('hq', x, 5.5, 4.06, 0.55, 6.2, 0.25, C.blueLo, { roughness: 0.5 });
    k.ell('hq', x, 8.9, 4.12, 0.22, 0.22, 0.12, C.bell, { metalness: 0.5, radialSegs: 6, heightSegs: 4 });
  }
  // grand door with blue arch & gold bell
  k.polyExtrude('hq', polyArch(3.2, 4.2, 12), 0.35, C.blueLo, { axis: 'z', pos: [0, 2.1, 3.85] });
  k.polyExtrude('hq', polyArch(2.4, 3.5, 12), 0.2, C.wood, { axis: 'z', pos: [0, 2.1, 4.15], texture: 'wood_plank' });
  k.ell('hq', 0, 4.6, 4.3, 0.75, 0.75, 0.12, C.bell, { metalness: 0.55, roughness: 0.3, top: C.goldHi });
  k.pbox('hq', 0, 4.3, 4.4, 1.0, 0.18, 0.06, C.ink);
  k.ell('hq', 1.25, 4.2, 4.34, 0.18, 0.18, 0.06, C.bell, { metalness: 0.5 });
  k.ell('hq', -1.25, 4.2, 4.34, 0.18, 0.18, 0.06, C.bell, { metalness: 0.5 });
  // arched glowing windows front
  for (const x of [-3.6, 3.6]) {
    k.polyExtrude('hq', polyArch(1.3, 2.2, 8), 0.15, C.glow, { axis: 'z', pos: [x, 4.6, 4.02], emissive: true, emissiveIntensity: 0.8 });
    k.polyExtrude('hq', polyArch(1.3, 2.2, 8), 0.15, C.glow, { axis: 'x', pos: [5.12, 4.6, -1.6], rot: [0, -Math.PI / 2, 0], emissive: true, emissiveIntensity: 0.8 });
    k.polyExtrude('hq', polyArch(1.3, 2.2, 8), 0.15, C.glow, { axis: 'x', pos: [-5.12, 4.6, -1.6], rot: [0, Math.PI / 2, 0], emissive: true, emissiveIntensity: 0.8 });
  }
  // central great dome (blue onion) + gold finial
  k.cyl('hq', 0, 8.95, 0, 3.5, 3.3, 0.9, C.white, { top: '#ffffff', bot: C.whiteLo, radialSegments: 14 });
  k.polyLathe('hq', 0, 0, [
    [3.45, 0.0], [3.75, 0.85], [3.4, 1.8], [2.5, 2.7], [1.25, 3.35], [0.35, 3.7], [0.08, 3.95],
  ], C.roofBlue, { y0: 9.8, radialSegments: 16, roughness: 0.5, texture: 'roof_tile' });
  k.ell('hq', 0, 13.95, 0, 0.42, 0.42, 0.42, C.gold, { metalness: 0.55, roughness: 0.3, top: C.goldHi });
  k.cyl('hq', 0, 14.2, 0, 0.12, 0.05, 2.3, C.gold, { metalness: 0.55, radialSegments: 7 });
  k.ell('hq', 0, 16.55, 0, 0.22, 0.22, 0.22, C.goldHi, { metalness: 0.55 });
  k.pbox('hq', 0.55, 16.5, 0, 0.95, 0.5, 0.05, C.red);
  // 4 corner towers with onion domes
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const tx = sx * 6.9, tz = sz * 4.5;
      k.box('hq', tx, 5.8, tz, 2.7, 7.6, 2.7, C.white, { top: '#ffffff', bot: C.whiteLo, texture: { kind: 'plaster', scale: 2.0, strength: 0.45 } });
      k.box('hq', tx, 3.0, tz, 3.0, 0.45, 3.0, C.blue);
      k.box('hq', tx, 6.4, tz, 3.0, 0.4, 3.0, C.blue);
      k.box('hq', tx, 9.7, tz, 3.1, 0.5, 3.1, C.blueLo);
      k.torus('hq', tx, 9.95, tz, 1.5, 0.22, C.white, { roughness: 0.55 });
      k.polyLathe('hq', tx, tz, [[1.65, 0.0], [1.78, 0.5], [1.45, 1.25], [0.85, 1.95], [0.25, 2.35], [0.05, 2.6]], C.roofBlue, { y0: 9.95, radialSegments: 12, roughness: 0.5, texture: 'roof_tile' });
      k.ell('hq', tx, 12.65, tz, 0.24, 0.24, 0.24, C.gold, { metalness: 0.55, roughness: 0.3 });
      k.cyl('hq', tx, 12.8, tz, 0.07, 0.035, 1.3, C.gold, { radialSegments: 6, metalness: 0.55 });
      // window + banner facing +Z
      if (sz > 0) {
        k.polyExtrude('hq', polyArch(0.85, 1.4, 6), 0.12, C.glow, { axis: 'z', pos: [tx, 5.2, tz + 1.38], emissive: true, emissiveIntensity: 0.8 });
        k.pbox('hq', tx, 8.0, tz + 1.44, 0.85, 1.7, 0.06, C.red);
        k.ell('hq', tx, 8.0, tz + 1.5, 0.24, 0.24, 0.05, C.bell, { metalness: 0.5 });
      }
    }
  }
  // side low wings
  for (const sx of [-1, 1]) {
    k.box('hq', sx * 7.6, 3.9, 0, 2.4, 3.6, 5.0, C.white, { top: '#ffffff', bot: C.whiteLo, texture: { kind: 'plaster', scale: 2.0, strength: 0.45 } });
    k.pagodaRoofX('hq', sx * 7.6, 5.7, 0, 2.4, 5.0, 1.5, C.roofRed, { overhang: 0.45, curve: 0.3, texture: 'roof_tile' });
  }
  // blue banners / flags in front corners
  for (const sx of [-1, 1]) {
    k.cyl('hq', sx * 8.5, 2.2, 6.2, 0.07, 0.05, 4.3, C.woodLo, { radialSegments: 6 });
    k.pbox('hq', sx * 8.95, 5.7, 6.2, 0.95, 1.6, 0.06, C.blue);
    k.ell('hq', sx * 8.95, 5.7, 6.26, 0.28, 0.28, 0.06, C.bell, { metalness: 0.5 });
  }
  return finishStatic(k, 'kerajaan_doraemon_structure_command_hq', 'structure.command_hq', 'Istana Markas Doraemon');
}

export function buildQuarters(): P {
  const k = new V4Kit();
  // foundation + timber walls
  k.box('house', 0, 0.5, 0, 8.6, 1.0, 7.2, C.stoneLo, { texture: { kind: 'stone', scale: 2.0, strength: 0.55 }, roughness: 0.85 });
  k.box('house', 0, 2.75, 0, 7.6, 3.5, 5.8, C.white, { top: '#ffffff', bot: C.whiteLo, texture: { kind: 'plaster', scale: 1.8, strength: 0.5 }, roughness: 0.8 });
  // timber beams
  for (const x of [-3.6, -1.2, 1.2, 3.6]) k.box('house', x, 2.75, 2.92, 0.26, 3.5, 0.16, C.woodLo, { texture: 'wood_plank' });
  for (const x of [-3.6, -1.2, 1.2, 3.6]) k.box('house', x, 2.75, -2.92, 0.26, 3.5, 0.16, C.woodLo, { texture: 'wood_plank' });
  k.box('house', 0, 4.36, 0, 7.8, 0.28, 6.0, C.woodLo, { texture: 'wood_plank' });
  // sloped brown-tile roof
  k.slopedRoofX('house', 0, 4.5, 0, 8.0, 6.4, 2.6, C.roofBrown, { overhang: 0.55, cap: C.gold, texture: 'roof_tile' });
  k.box('house', 2.6, 6.6, -1.7, 0.9, 2.2, 0.9, C.stone, { texture: { kind: 'brick', scale: 1.2, strength: 0.6 } });
  k.box('house', 2.6, 7.72, -1.7, 1.1, 0.24, 1.1, C.stoneLo);
  // door + windows front (+Z)
  k.polyExtrude('house', polyArch(1.7, 2.5, 10), 0.3, C.woodLo, { axis: 'z', pos: [0.3, 0.0, 2.9] });
  k.polyExtrude('house', polyArch(1.25, 2.05, 10), 0.2, C.wood, { axis: 'z', pos: [0.3, 0.0, 3.05], texture: 'wood_plank' });
  k.ell('house', 0.78, 1.2, 3.22, 0.08, 0.08, 0.08, C.bell, { metalness: 0.55 });
  bellEmblem(k, 'house', 0.3, 3.55, 3.0, 0.32);
  for (const x of [-2.5, 2.9]) {
    k.box('house', x, 2.7, 2.94, 1.25, 1.35, 0.14, C.blueLo);
    k.pbox('house', x, 2.7, 3.02, 0.95, 1.05, 0.06, C.glow, { emissive: true, emissiveIntensity: 0.8 });
    k.pbox('house', x, 2.7, 3.07, 0.06, 1.05, 0.04, C.ink);
    k.pbox('house', x, 2.7, 3.07, 0.95, 0.06, 0.04, C.ink);
    k.pbox('house', x, 1.88, 3.0, 1.2, 0.26, 0.26, C.woodLo);
    k.ell('house', x - 0.3, 2.06, 3.0, 0.2, 0.17, 0.2, C.green);
    k.ell('house', x + 0.25, 2.2, 3.0, 0.12, 0.12, 0.12, C.pink, { radialSegs: 6, heightSegs: 4 });
  }
  // side window on +X
  k.polyExtrude('house', polyArch(1.1, 1.3, 8), 0.12, C.glow, { axis: 'x', pos: [3.84, 2.2, 0], rot: [0, -Math.PI / 2, 0], emissive: true, emissiveIntensity: 0.8 });
  // small garden fence + water barrel
  for (let i = 0; i < 6; i++) {
    k.cyl('house', -4.2 + i * 0.45, 0, 3.9, 0.09, 0.08, 0.85, C.wood, { radialSegments: 6 });
  }
  k.box('house', -3.1, 0.62, 3.9, 2.4, 0.14, 0.12, C.woodLo);
  k.cyl('house', 3.8, 0.0, 3.4, 0.5, 0.46, 0.95, C.blue, { top: C.blueHi, radialSegments: 10, texture: 'wood_plank' });
  k.torus('house', 3.8, 0.82, 3.4, 0.47, 0.06, C.gold, { metalness: 0.5 });
  return finishStatic(k, 'kerajaan_doraemon_structure_quarters', 'structure.quarters', 'Gubuk Doraemon');
}

export function buildBarracks(): P {
  const k = new V4Kit();
  k.box('barracks', 0, 0.45, 0, 12.0, 0.9, 7.6, C.stoneLo, { texture: { kind: 'stone', scale: 2.2, strength: 0.55 }, roughness: 0.85 });
  k.box('barracks', 0, 3.0, 0, 11.2, 4.4, 6.4, C.white, { top: '#ffffff', bot: C.whiteLo, texture: { kind: 'plaster', scale: 2.0, strength: 0.5 } });
  k.box('barracks', 0, 1.35, 0, 11.4, 1.1, 6.6, C.wood, { texture: 'wood_plank' });
  for (let i = 0; i < 8; i++) {
    const x = -5.0 + i * 1.43;
    k.box('barracks', x, 3.2, 3.28, 0.26, 3.6, 0.16, C.woodLo, { texture: 'wood_plank' });
  }
  // wide blue pagoda roof
  k.pagodaRoofX('barracks', 0, 5.2, 0, 11.2, 7.0, 3.3, C.roofBlue, { overhang: 0.7, curve: 0.28, cap: C.bell, texture: 'roof_tile' });
  // doors + windows
  k.polyExtrude('barracks', polyArch(2.6, 3.0, 10), 0.3, C.blueLo, { axis: 'z', pos: [0, 0.9, 3.25] });
  k.polyExtrude('barracks', polyArch(2.0, 2.5, 10), 0.2, C.wood, { axis: 'z', pos: [0, 0.9, 3.45], texture: 'wood_plank' });
  bellEmblem(k, 'barracks', 0, 4.35, 3.30, 0.42);
  for (const x of [-3.6, 3.6]) {
    k.box('barracks', x, 3.2, 3.26, 1.5, 1.4, 0.14, C.blueLo);
    k.pbox('barracks', x, 3.2, 3.34, 1.15, 1.05, 0.06, C.glow, { emissive: true, emissiveIntensity: 0.8 });
  }
  // banners + pole front corners
  for (const sx of [-1, 1]) {
    k.cyl('barracks', sx * 5.6, 0.9, 3.8, 0.09, 0.06, 8.5, C.woodLo, { radialSegments: 7 });
    k.pbox('barracks', sx * 5.6, 8.4, 3.8, 1.0, 1.5, 0.06, C.red);
    k.ell('barracks', sx * 5.6, 8.4, 3.86, 0.28, 0.28, 0.06, C.bell, { metalness: 0.5 });
    k.ell('barracks', sx * 5.6, 9.46, 3.8, 0.14, 0.14, 0.14, C.gold, { metalness: 0.55 });
  }
  // training dummies on front street
  for (const x of [-4.3, 4.3]) {
    k.cyl('barracks', x, 0, 4.15, 0.14, 0.12, 1.5, C.woodLo, { radialSegments: 6 });
    k.ell('barracks', x, 1.35, 4.15, 0.42, 0.42, 0.26, C.stone, { radialSegs: 8, heightSegs: 5 });
    k.ell('barracks', x, 1.35, 4.4, 0.24, 0.24, 0.08, C.red, { radialSegs: 6, heightSegs: 4 });
    k.cylBetween('barracks', x - 0.55, 1.5, 4.15, x + 0.55, 1.5, 4.15, 0.08, 0.08, C.woodLo, { radialSegments: 6 });
  }
  // weapon rack + crates at right
  k.box('barracks', 4.8, 0.75, -2.4, 2.2, 1.4, 1.2, C.wood, { texture: 'wood_plank' });
  return finishStatic(k, 'kerajaan_doraemon_structure_barracks', 'structure.barracks', 'Barak Pasukan Doraemon');
}

export function buildSupplyDepot(): P {
  const k = new V4Kit();
  k.box('depot', 0, 0.5, 0, 9.0, 1.0, 9.0, C.stoneLo, { texture: { kind: 'stone', scale: 2.4, strength: 0.55 } });
  k.box('depot', 0, 3.2, 0, 8.2, 4.4, 8.2, C.white, { top: '#ffffff', bot: C.whiteLo, texture: { kind: 'plaster', scale: 2.0, strength: 0.45 } });
  k.box('depot', 0, 1.35, 0, 8.5, 0.55, 8.5, C.blueLo);
  // big sloped blue roof
  k.slopedRoofX('depot', 0, 5.4, 0, 8.2, 8.4, 2.9, C.roofBlue, { overhang: 0.55, cap: C.bell, texture: 'roof_tile' });
  // central ventilation cupola
  k.box('depot', 0, 8.15, 0, 2.4, 1.5, 2.4, C.white, { texture: { kind: 'plaster', scale: 1.4, strength: 0.4 } });
  k.pagodaRoofX('depot', 0, 8.9, 0, 2.4, 2.8, 1.1, C.roofRed, { overhang: 0.35, curve: 0.3, texture: 'roof_tile' });
  k.ell('depot', 0, 10.0, 0, 0.22, 0.22, 0.22, C.gold, { metalness: 0.55 });
  // large blue sliding door +Z
  k.box('depot', 0, 2.85, 4.14, 3.4, 3.5, 0.2, C.blueLo);
  k.pbox('depot', 0, 2.85, 4.26, 2.9, 3.0, 0.08, C.blue, { texture: 'wood_plank' });
  k.pbox('depot', 0, 2.85, 4.32, 0.14, 3.0, 0.05, C.blueLo);
  bellEmblem(k, 'depot', 0, 5.35, 4.16, 0.42);
  // crates & barrels out front
  for (const [x, s] of [[-3.6, 0.9], [-2.5, 0.7], [3.6, 0.85]] as Array<[number, number]>) {
    k.box('depot', x, 0.5 + s / 2, 4.9, s, s, s, C.wood, { texture: 'wood_plank' });
    k.box('depot', x, 0.5 + s + 0.12, 4.9, s * 0.85, 0.24, s * 0.85, C.woodHi, { texture: 'wood_plank' });
  }
  for (const [x, z] of [[3.4, 4.6], [4.4, 4.4], [-4.2, 4.3]] as Array<[number, number]>) {
    k.cyl('depot', x, 0, z, 0.42, 0.42, 1.0, C.blue, { top: C.blueHi, radialSegments: 10, texture: 'wood_plank' });
    k.torus('depot', x, 0.3, z, 0.40, 0.05, C.gold, { metalness: 0.5 });
    k.torus('depot', x, 0.78, z, 0.40, 0.05, C.gold, { metalness: 0.5 });
  }
  // side loading awning on +X
  k.polyExtrude('depot', [[0, 0], [1.3, 0], [1.3, 0.18], [0, 0.95]], 4.2, C.blue, { axis: 'z', pos: [4.2, 3.5, -2.1] });
  for (const sz of [-2.0, 2.0]) k.cyl('depot', 5.4, 0, sz, 0.09, 0.08, 3.4, C.woodLo, { radialSegments: 6 });
  return finishStatic(k, 'kerajaan_doraemon_structure_supply_depot', 'structure.supply_depot', 'Gudang Perbekalan Doraemon');
}

export function buildWorkshop(): P {
  const k = new V4Kit();
  k.box('forge', 0, 0.45, 0, 9.6, 0.9, 8.0, C.stoneLo, { texture: { kind: 'stone', scale: 2.2, strength: 0.55 } });
  k.box('forge', 0, 3.0, 0, 8.8, 4.4, 7.0, C.stone, { texture: { kind: 'brick', scale: 2.0, strength: 0.62 }, roughness: 0.85 });
  k.box('forge', 0, 1.4, 0, 9.0, 0.5, 7.2, C.blueLo);
  k.slopedRoofX('forge', 0, 5.2, 0, 8.8, 7.4, 2.6, '#5a4a44', { overhang: 0.5, cap: C.ironLo });
  // tall chimney at back-left with smoke
  k.box('forge', -2.9, 6.4, -2.0, 1.35, 6.0, 1.35, C.stone, { texture: { kind: 'brick', scale: 1.4, strength: 0.65 } });
  k.box('forge', -2.9, 9.45, -2.0, 1.65, 0.35, 1.65, C.stoneLo);
  k.cyl('forge', -2.9, 9.6, -2.0, 0.45, 0.45, 0.35, C.ironLo, { radialSegments: 10 });
  steamPuffs(k, 'smoke', -2.9, 10.0, -2.0, 0.45, 3);
  // glowing furnace mouth on +Z
  k.polyExtrude('forge', polyArch(2.6, 2.4, 10), 0.35, C.ironLo, { axis: 'z', pos: [0.8, 0.0, 3.5] });
  k.polyExtrude('forge', polyArch(1.9, 1.85, 10), 0.15, C.orange, { axis: 'z', pos: [0.8, 0.05, 3.7], emissive: true, emissiveIntensity: 1.5 });
  k.polyExtrude('forge', polyArch(1.1, 1.1, 8), 0.1, C.goldHi, { axis: 'z', pos: [0.8, 0.1, 3.78], emissive: true, emissiveIntensity: 1.9 });
  // anvil + hammer station front
  k.box('forge', 3.6, 0.72, 3.9, 1.0, 0.45, 0.7, C.ironLo, { metalness: 0.45, roughness: 0.5 });
  k.box('forge', 3.6, 1.12, 3.9, 1.5, 0.35, 0.62, C.iron, { metalness: 0.5, roughness: 0.45 });
  k.box('forge', 2.45, 0.5, 3.9, 0.7, 0.9, 0.7, C.woodLo, { texture: 'wood_plank' });
  // gears on front wall + side
  for (const [gx, gy, gz, gr] of [[-2.4, 3.6, 3.55, 0.72], [-1.2, 2.8, 3.55, 0.48], [3.4, 3.6, 3.55, 0.58]] as Array<[number, number, number, number]>) {
    k.torus('forge', gx, gy, gz, gr, 0.14, C.bell, { rot: [Math.PI / 2, 0, 0], metalness: 0.55, roughness: 0.4 });
    k.ell('forge', gx, gy, gz, gr * 0.28, gr * 0.28, 0.16, C.ironLo, { radialSegs: 8, heightSegs: 4 });
  }
  // small bell sign over door
  bellEmblem(k, 'forge', 0.8, 4.7, 3.56, 0.42);
  // side door + crates
  k.box('forge', 4.45, 2.3, -1.0, 0.24, 2.4, 1.7, C.wood, { texture: 'wood_plank' });
  k.box('forge', -4.0, 0.5, 3.8, 0.8, 0.8, 0.8, C.wood, { texture: 'wood_plank' });
  return finishStatic(k, 'kerajaan_doraemon_structure_workshop', 'structure.workshop', 'Bengkel Senjata Doraemon');
}

export function buildTradePost(): P {
  const k = new V4Kit();
  k.box('market', 0, 0.08, 0, 10.2, 0.16, 8.0, C.stoneLo, { texture: { kind: 'cobble', scale: 2.4, strength: 0.55 }, roughness: 0.9 });
  // three stalls
  const stalls: Array<[number, number, string]> = [[-3.0, -1.0, C.blue], [3.0, -1.4, C.orange], [0.0, 1.6, C.blueLo]];
  for (const [cx, cz, col] of stalls) {
    k.box('market', cx, 0.72, cz, 3.0, 0.95, 1.8, C.wood, { texture: 'wood_plank' });
    k.box('market', cx, 1.24, cz, 3.3, 0.14, 2.1, C.woodLo, { texture: 'wood_plank' });
    // poles
    for (const sx of [-1.35, 1.35]) for (const sz of [-0.85, 1.05]) k.cyl('market', cx + sx, 0, cz + sz, 0.075, 0.065, 2.2 + sz * 0.35, C.woodLo, { radialSegments: 6 });
    // striped sloped awning
    const stripes = 5;
    for (let i = 0; i < stripes; i++) {
      const w = 3.2 / stripes;
      const x = cx - 1.6 + w * (i + 0.5);
      k.box('market', x, 3.0, cz + 0.5, w + 0.02, 0.12, 2.6, i % 2 ? C.white : col, { rot: [0.34, 0, 0], roughness: 0.7, texture: 'fabric' });
    }
    // goods on counter
    for (let i = 0; i < 3; i++) {
      k.box('market', cx - 0.9 + i * 0.9, 1.48, cz + 0.25, 0.55, 0.4, 0.5, C.woodHi, { texture: 'wood_plank' });
    }
    k.cyl('market', cx + 0.9, 1.3, cz - 0.4, 0.3, 0.28, 0.55, col === C.orange ? C.red : C.blueHi, { radialSegments: 8 });
  }
  // flag pole + hanging banner
  k.cyl('market', 0, 0, -3.1, 0.09, 0.06, 7.0, C.woodLo, { radialSegments: 7 });
  k.pbox('market', 0.6, 6.2, -3.1, 1.25, 1.5, 0.06, C.red);
  k.ell('market', 0.6, 6.2, -3.04, 0.34, 0.34, 0.06, C.bell, { metalness: 0.55, radialSegs: 8, heightSegs: 5 });
  k.ell('market', 0, 7.05, -3.1, 0.14, 0.14, 0.14, C.gold, { metalness: 0.55 });
  // lanterns
  for (const [lx, lz] of [[-4.6, 2.4], [4.6, 2.2], [-4.6, -2.2], [4.6, -2.2]] as Array<[number, number]>) {
    k.cyl('market', lx, 0, lz, 0.07, 0.06, 2.8, C.woodLo, { radialSegments: 6 });
    k.ell('market', lx, 3.0, lz, 0.24, 0.3, 0.24, C.goldHi, { emissive: true, emissiveIntensity: 1.3, radialSegs: 8, heightSegs: 5 });
  }
  // crates & barrels
  for (const [x, z, s] of [[-1.2, 3.0, 0.7], [1.2, 3.1, 0.6], [4.3, 0.1, 0.7]] as Array<[number, number, number]>) {
    k.box('market', x, 0.16 + s / 2, z, s, s, s, C.wood, { texture: 'wood_plank' });
  }
  for (const [x, z] of [[-4.0, 3.1], [-3.2, 3.4]] as Array<[number, number]>) {
    k.cyl('market', x, 0.16, z, 0.36, 0.34, 0.85, C.blue, { radialSegments: 9, texture: 'wood_plank' });
    k.torus('market', x, 0.75, z, 0.33, 0.05, C.gold, { metalness: 0.5 });
  }
  return finishStatic(k, 'kerajaan_doraemon_structure_trade_post', 'structure.trade_post', 'Pasar Doraemon');
}

export function buildForwardPost(): P {
  const k = new V4Kit();
  k.box('camp', 0, 0.08, 0, 11.0, 0.16, 9.0, C.stoneLo, { texture: { kind: 'cobble', scale: 2.5, strength: 0.5 } });
  // big blue command tent: polyExtrude tent silhouette along X
  const tent: Array<[number, number]> = [[-3.6, 0], [3.6, 0], [2.9, 1.8], [1.4, 3.6], [0, 4.6], [-1.4, 3.6], [-2.9, 1.8]];
  k.polyExtrude('camp', tent, 5.0, C.blue, { axis: 'x', pos: [0, 0.16, -1.2], roughness: 0.72, metalness: 0.1, texture: 'fabric' });
  k.polyExtrude('camp', [[-1.2, 0], [1.2, 0], [0, 1.7]], 5.1, C.white, { axis: 'x', pos: [0, 0.16, 2.4], roughness: 0.72, texture: 'fabric' });
  k.polyExtrude('camp', [[-1.5, 0], [1.5, 0], [1.1, 1.6], [0, 2.7], [-1.1, 1.6]], 5.04, C.red, { axis: 'x', pos: [0, 0.16, -0.2] });
  // tent pole + blue flag
  k.cyl('camp', 0, 4.5, -1.2, 0.08, 0.06, 4.3, C.woodLo, { radialSegments: 7 });
  k.pbox('camp', 0.62, 8.25, -1.2, 1.2, 1.1, 0.06, C.blue);
  k.ell('camp', 0.62, 8.25, -1.14, 0.28, 0.28, 0.06, C.bell, { metalness: 0.5 });
  k.ell('camp', 0, 8.85, -1.2, 0.14, 0.14, 0.14, C.gold, { metalness: 0.55 });
  // watch platform behind
  for (const sx of [-1.3, 1.3]) for (const sz of [-3.8, -2.2]) k.cyl('camp', sx, 0, sz, 0.11, 0.09, 4.6, C.woodLo, { radialSegments: 6 });
  k.box('camp', 0, 4.68, -3.0, 3.2, 0.25, 2.2, C.wood, { texture: 'wood_plank' });
  for (const sx of [-1.45, 1.45]) k.cyl('camp', sx, 4.8, -3.0, 0.06, 0.05, 1.0, C.woodLo, { radialSegments: 5 });
  k.cylBetween('camp', -1.45, 5.7, -2.0, 1.45, 5.7, -2.0, 0.05, 0.05, C.blue, { radialSegments: 5 });
  k.cylBetween('camp', -1.45, 5.7, -2.0, 0.0, 7.6, -2.0, 0.05, 0.05, C.woodLo, { radialSegments: 5 });
  // campfire with pot + smoke
  k.torus('camp', 3.9, 0.22, 1.4, 0.55, 0.14, C.stoneLo, { roughness: 0.9 });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    k.cylBetween('camp', 3.9, 0.25, 1.4, 3.9 + Math.cos(a) * 0.4, 0.42, 1.4 + Math.sin(a) * 0.4, 0.09, 0.07, C.woodLo, { radialSegments: 6 });
  }
  k.polySweep('camp', polyStar(0.32, 0.12, 5), [
    { x: 3.9, y: 0.3, z: 1.4, sx: 1.0, sy: 0.7 },
    { x: 3.9, y: 0.85, z: 1.4, sx: 0.55, sy: 1.2 },
    { x: 3.9, y: 1.25, z: 1.4, sx: 0.06, sy: 0.06 },
  ], C.orange, { emissive: true, emissiveIntensity: 1.6, roughness: 0.4 });
  steamPuffs(k, 'smoke', 3.9, 1.45, 1.4, 0.36, 3);
  // crates, barrels, sandbags front
  for (const [x, z, s] of [[-3.8, 2.6, 0.8], [-2.9, 3.2, 0.65], [-4.6, 3.4, 0.6]] as Array<[number, number, number]>) {
    k.box('camp', x, 0.16 + s / 2, z, s, s, s, C.wood, { texture: 'wood_plank' });
    k.box('camp', x, 0.16 + s + 0.08, z, s * 0.86, 0.14, s * 0.86, C.woodHi, { texture: 'wood_plank' });
  }
  for (const [x, z] of [[-1.4, 3.9], [-0.6, 3.9], [0.2, 3.9]] as Array<[number, number]>) {
    k.ell('camp', x, 0.38, z, 0.5, 0.36, 0.36, C.stone, { roughness: 0.9, texture: 'fabric', radialSegs: 7, heightSegs: 5 });
  }
  return finishStatic(k, 'kerajaan_doraemon_structure_forward_post', 'structure.forward_post', 'Pos Komando Depan Doraemon');
}
