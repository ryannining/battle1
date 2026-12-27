/**
 * Kerajaan Namek — tembok, gerbang, dan bangunan (17 aset).
 * Arsitektur: krem/ivory, kubah teal, aksen emas, panji ungu, jendela energi teal.
 */
import { NamekKit, C, type P } from './kit';
import { fitAndGround } from '../v4/contract';
import { shade, steamPuffs } from '../v4/kit';

type V3 = [number, number, number];

function idleAnim(entries: Array<{ part: string; amp: V3 }>): P[] {
  const zero: Record<string, V3> = {};
  const pos: Record<string, V3> = {};
  const neg: Record<string, V3> = {};
  for (const e of entries) {
    zero[e.part] = [0, 0, 0];
    pos[e.part] = [e.amp[0], e.amp[1], e.amp[2]];
    neg[e.part] = [-e.amp[0], -e.amp[1], -e.amp[2]];
  }
  return [
    {
      id: 'idle', duration: 2.6, loop: true, frames: 4,
      keyframes: [
        { t: 0.0, rootPos: [0, 0, 0], parts: zero },
        { t: 0.33, rootPos: [0, 0.01, 0], parts: pos },
        { t: 0.67, rootPos: [0, 0, 0], parts: neg },
        { t: 1.0, rootPos: [0, 0, 0], parts: zero },
      ],
    },
  ];
}

/** Namekian wall segment. axis 'x' = long on X, face +Z; axis 'z' = long on Z, face +X. */
function buildWall(k: NamekKit, axis: 'x' | 'z', L: number, H: number, T: number, part = 'wall'): void {
  const long = axis === 'x';
  const box = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, color: string, o: any = {}) =>
    k.box(part, cx, cy, cz, long ? sx : sz, sy, long ? sz : sx, color, o);
  const cyl = (cx: number, y0: number, cz: number, r0: number, r1: number, h: number, color: string, o: any = {}) =>
    k.cyl(part, cx, y0, cz, r0, r1, h, color, o);

  // plinth + body
  box(0, 0.45, 0, L, 0.9, T + 0.5, C.stoneLo, { bevel: 0.08 });
  box(0, 0.95, 0, L, 0.25, T + 0.24, C.stone, { bevel: 0.06 });
  box(0, 0.9 + (H - 0.9) / 2, 0, L, H - 0.9, T, C.cream, { bevel: 0.08, topColor: C.creamHi, botColor: C.creamLo });
  // teal stripe inset on front face
  const faceOff = T / 2 + 0.04;
  if (long) k.pbox(part, 0, 4.0, faceOff, L * 0.96, 0.18, 0.06, C.teal, { emissive: true, emissiveIntensity: 0.55 });
  else k.pbox(part, faceOff, 4.0, 0, 0.06, 0.18, L * 0.96, C.teal, { emissive: true, emissiveIntensity: 0.55 });
  box(0, 1.45, 0, L, 0.22, T + 0.1, C.gold, { bevel: 0.04, metalness: 0.45, roughness: 0.45 });
  // pilasters / buttresses
  const bays = Math.max(2, Math.round(L / 3.4));
  for (let i = 0; i <= bays; i++) {
    const t = -L / 2 + (L * i) / bays;
    box(t, H / 2, 0, 0.95, H, T + 0.5, C.creamLo, { bevel: 0.07 });
    box(t, H * 0.5, 0, 0.55, H - 0.5, T + 0.62, C.purple, { bevel: 0.05 });
    if (i > 0 && i < bays) {
      const bx = long ? t : faceOff + 0.24;
      const bz = long ? faceOff + 0.24 : t;
      if (long) {
        k.ell(part, t, 5.4, faceOff + 0.46, 0.22, 0.22, 0.1, C.energy, { emissive: true, emissiveIntensity: 1.4, radialSegs: 8, heightSegs: 5 });
        k.torus(part, t, 5.4, faceOff + 0.44, 0.27, 0.06, C.gold, { rot: [Math.PI / 2, 0, 0], metalness: 0.5 });
      } else {
        k.ell(part, faceOff + 0.46, 5.4, t, 0.1, 0.22, 0.22, C.energy, { emissive: true, emissiveIntensity: 1.4, radialSegs: 8, heightSegs: 5 });
        k.torus(part, faceOff + 0.44, 5.4, t, 0.27, 0.06, C.gold, { rot: [0, 0, Math.PI / 2], metalness: 0.5 });
      }
      void bx; void bz;
    }
    // pillar cap dome
    box(t, H + 0.28, 0, 1.18, 0.5, T + 0.74, C.teal, { bevel: 0.08, topColor: C.tealHi, botColor: C.tealLo });
    k.ell(part, t, H + 0.68, 0, 0.48, 0.30, 0.48, C.teal, { topColor: C.tealHi, botColor: C.tealLo, radialSegs: 10, heightSegs: 5 });
    k.ell(part, t, H + 1.0, 0, 0.12, 0.12, 0.12, C.gold, { metalness: 0.6, radialSegs: 8, heightSegs: 4 });
  }
  // crenellations along top between pillars
  const merlons = Math.max(4, Math.round(L / 1.6));
  for (let i = 0; i < merlons; i++) {
    const t = -L / 2 + (L * (i + 0.5)) / merlons;
    box(t, H + 0.42, 0, 0.78, 0.84, T + 0.14, C.creamHi, { bevel: 0.06 });
    box(t, H + 0.88, 0, 0.86, 0.12, T + 0.24, C.gold, { bevel: 0.03, metalness: 0.5 });
    if (i % 3 === 1) box(t, H + 1.06, 0, 0.34, 0.28, T * 0.5, C.teal, { bevel: 0.04 });
  }
  // front banner flags on some pilasters
  const flagAt = [-L * 0.25, L * 0.25];
  for (const fx of flagAt) {
    if (long) {
      k.cylBetween(part, fx, 5.9, faceOff + 0.3, fx, 5.9, faceOff + 0.95, 0.06, 0.05, C.woodLo, { radialSegments: 6 });
      for (let j = 0; j < 3; j++) {
        k.pbox(part, fx, 5.72 - j * 0.36 + 0.02, faceOff + 0.62 + j * 0.08, 0.72, 0.36, 0.06, j % 2 === 0 ? C.purple : shade(C.purple, 0.12));
      }
      k.ell(part, fx, 5.36, faceOff + 0.82, 0.14, 0.14, 0.05, C.gold, { metalness: 0.5, radialSegs: 8, heightSegs: 4 });
    } else {
      k.cylBetween(part, faceOff + 0.3, 5.9, fx, faceOff + 0.95, 5.9, fx, 0.06, 0.05, C.woodLo, { radialSegments: 6 });
      for (let j = 0; j < 3; j++) {
        k.pbox(part, faceOff + 0.62 + j * 0.08, 5.72 - j * 0.36 + 0.02, fx, 0.06, 0.36, 0.72, j % 2 === 0 ? C.purple : shade(C.purple, 0.12));
      }
      k.ell(part, faceOff + 0.82, 5.36, fx, 0.05, 0.14, 0.14, C.gold, { metalness: 0.5, radialSegs: 8, heightSegs: 4 });
    }
  }
  void cyl;
}

function finishBuilding(asset: P, target?: [number, number, number]): P {
  fitAndGround(asset, target);
  return asset;
}

export function buildStructures(): Record<string, P> {
  const out: Record<string, P> = {};

  // ---------------- WALLS ----------------
  // wall.perimeter_h
  {
    const k = new NamekKit();
    buildWall(k, 'x', 16.4, 7.4, 2.4);
    out['wall.perimeter_h'] = finishBuilding(k.finish('namek_wall_perimeter_h', 'wall.perimeter_h', 'Tembok Benteng (Kerajaan Namek)', 'building', 'prop_static', {
      combatKind: 'unarmed',
      partParents: { wall: null },
      bones: { wall: { parent: null, pivot: [0, 0, 0] } },
      customAnimations: idleAnim([{ part: 'wall', amp: [0, 0, 0] }]),
      animations: [],
    }), [16.4, 7.4, 3.2]);
  }
  // wall.perimeter_v
  {
    const k = new NamekKit();
    buildWall(k, 'z', 16.4, 7.4, 2.4);
    out['wall.perimeter_v'] = finishBuilding(k.finish('namek_wall_perimeter_v', 'wall.perimeter_v', 'Tembok Benteng V (Kerajaan Namek)', 'building', 'prop_static', {
      combatKind: 'unarmed',
      partParents: { wall: null },
      bones: { wall: { parent: null, pivot: [0, 0, 0] } },
      customAnimations: idleAnim([{ part: 'wall', amp: [0, 0, 0] }]),
      animations: [],
    }), [3.2, 7.4, 16.4]);
  }
  // wall.corner_bastion
  {
    const kk = new NamekKit();
    // corner tower at (-2.6,-2.6), 4.8 square
    const tx = -2.6, tz = -2.6;
    kk.box('wall', tx, 0.5, tz, 5.3, 1.0, 5.3, C.stoneLo, { bevel: 0.1 });
    kk.box('wall', tx, 4.0, tz, 4.8, 7.4, 4.8, C.cream, { bevel: 0.1, topColor: C.creamHi, botColor: C.creamLo });
    kk.box('wall', tx, 1.45, tz, 5.0, 0.24, 5.0, C.gold, { bevel: 0.05, metalness: 0.45 });
    kk.pbox('wall', tx + 2.44, 4.2, tz, 0.08, 0.2, 4.2, C.teal, { emissive: true, emissiveIntensity: 0.6 });
    kk.pbox('wall', tx, 4.2, tz + 2.44, 4.2, 0.2, 0.08, C.teal, { emissive: true, emissiveIntensity: 0.6 });
    // corner turret drum + dome
    kk.cyl('wall', tx, 7.7, tz, 2.5, 1.9, 0.9, C.creamLo, { radialSegments: 12, topColor: C.cream, botColor: C.creamLo });
    kk.cyl('wall', tx, 7.92, tz, 2.24, 2.24, 0.16, C.gold, { radialSegments: 16, metalness: 0.55 });
    kk.namekDome('wall', tx, 8.6, tz, 2.05, 2.1, C.teal);
    // porthole windows on tower faces
    for (const [dx, dz, rot] of [[2.46, 0, 0], [0, 2.46, 0]] as Array<[number, number, number]>) {
      for (const yy of [3.0, 5.6]) {
        if (dx) kk.ell('wall', tx + dx, yy, tz, 0.1, 0.42, 0.42, C.energy, { emissive: true, emissiveIntensity: 1.2, radialSegs: 10, heightSegs: 5 });
        if (dz) kk.ell('wall', tx, yy, tz + dz, 0.42, 0.42, 0.1, C.energy, { emissive: true, emissiveIntensity: 1.2, radialSegs: 10, heightSegs: 5 });
        void rot;
      }
    }
    // +X wing (x 0..5.2, z -1.8..0.4)
    kk.box('wall', 2.4, 0.45, -0.7, 5.6, 0.9, 2.5, C.stoneLo, { bevel: 0.08 });
    kk.box('wall', 2.4, 3.7, -0.7, 5.2, 6.5, 2.2, C.cream, { bevel: 0.08, topColor: C.creamHi, botColor: C.creamLo });
    kk.pbox('wall', 2.4, 4.0, 0.44, 5.0, 0.18, 0.06, C.teal, { emissive: true, emissiveIntensity: 0.55 });
    kk.box('wall', 2.4, 1.45, -0.7, 5.2, 0.22, 2.3, C.gold, { bevel: 0.04, metalness: 0.45 });
    for (let i = 0; i < 4; i++) {
      const xx = 0.65 + i * 1.20;
      kk.box('wall', xx, 7.28, -0.7, 0.78, 0.84, 2.34, C.creamHi, { bevel: 0.06 });
      kk.box('wall', xx, 7.74, -0.7, 0.86, 0.12, 2.44, C.gold, { bevel: 0.03, metalness: 0.5 });
    }
    // +Z wing (x -1.8..0.4, z 0..5.2)
    kk.box('wall', -0.7, 0.45, 2.4, 2.5, 0.9, 5.6, C.stoneLo, { bevel: 0.08 });
    kk.box('wall', -0.7, 3.7, 2.4, 2.2, 6.5, 5.2, C.cream, { bevel: 0.08, topColor: C.creamHi, botColor: C.creamLo });
    kk.pbox('wall', 0.44, 4.0, 2.4, 0.06, 0.18, 5.0, C.teal, { emissive: true, emissiveIntensity: 0.55 });
    kk.box('wall', -0.7, 1.45, 2.4, 2.3, 0.22, 5.2, C.gold, { bevel: 0.04, metalness: 0.45 });
    for (let i = 0; i < 4; i++) {
      const zz = 0.65 + i * 1.20;
      kk.box('wall', -0.7, 7.28, zz, 2.34, 0.84, 0.78, C.creamHi, { bevel: 0.06 });
      kk.box('wall', -0.7, 7.74, zz, 2.44, 0.12, 0.86, C.gold, { bevel: 0.03, metalness: 0.5 });
    }
    out['wall.corner_bastion'] = finishBuilding(kk.finish('namek_wall_corner_bastion', 'wall.corner_bastion', 'Menara Sudut (Kerajaan Namek)', 'building', 'prop_static', {
      combatKind: 'unarmed',
      partParents: { wall: null },
      bones: { wall: { parent: null, pivot: [0, 0, 0] } },
      customAnimations: idleAnim([{ part: 'wall', amp: [0, 0, 0] }]),
      animations: [],
    }), [10.4, 7.8, 10.4]);
  }
  // wall.barricade
  {
    const k = new NamekKit();
    // low barrier blocks + energy stakes
    k.box('barricade', 0, 0.55, 0, 12.6, 0.9, 1.9, C.stone, { bevel: 0.10, topColor: C.stoneHi, botColor: C.stoneLo });
    k.box('barricade', 0, 1.06, 0, 12.4, 0.18, 1.7, C.cream, { bevel: 0.06, topColor: C.creamHi, botColor: C.creamLo });
    for (let i = 0; i < 9; i++) {
      const x = -5.6 + i * 1.4;
      // stakes angled forward (+Z)
      k.cylBetween('barricade', x, 1.0, -0.35, x, 3.4, 0.55, 0.15, 0.08, C.wood, { radialSegments: 8, topColor: shade(C.wood, 0.15), botColor: C.woodLo });
      k.cylBetween('barricade', x, 3.4, 0.55, x, 4.5, 0.9, 0.11, 0.02, C.energy, { radialSegments: 6, emissive: true, emissiveIntensity: 1.7 });
      k.torus('barricade', x, 3.35, 0.5, 0.16, 0.05, C.gold, { rot: [Math.PI / 2 - 0.35, 0, 0], metalness: 0.55 });
      // glowing talisman plate
      if (i % 2 === 0) {
        k.pbox('barricade', x, 1.55, 0.70, 0.52, 0.72, 0.08, C.purple);
        k.ell('barricade', x, 1.58, 0.76, 0.15, 0.15, 0.05, C.energy, { emissive: true, emissiveIntensity: 1.7, radialSegs: 8, heightSegs: 4 });
      }
      // shield-like buttress
      k.box('barricade', x + 0.70, 0.72, 0.65, 0.30, 1.10, 0.90, C.creamLo, { bevel: 0.05 });
      k.box('barricade', x + 0.70, 1.32, 0.65, 0.34, 0.14, 0.96, C.gold, { bevel: 0.03, metalness: 0.5 });
    }
    out['wall.barricade'] = finishBuilding(k.finish('namek_wall_barricade', 'wall.barricade', 'Barikade (Kerajaan Namek)', 'building', 'prop_static', {
      combatKind: 'unarmed',
      partParents: { barricade: null },
      bones: { barricade: { parent: null, pivot: [0, 0, 0] } },
      customAnimations: idleAnim([{ part: 'barricade', amp: [0, 0, 0] }]),
      animations: [],
    }), [12.8, 5.4, 2.2]);
  }

  // ---------------- STRUCTURES ----------------
  // structure.defense_tower (Menara Pengawas) 10 x 16 x 10
  {
    const k = new NamekKit();
    // base octagon-ish drum
    k.cyl('tower', 0, 0, 0, 4.6, 4.3, 1.4, C.stone, { radialSegments: 12, topColor: C.stoneHi, botColor: C.stoneLo });
    k.cyl('tower', 0, 1.34, 0, 4.46, 4.46, 0.16, C.gold, { radialSegments: 16, metalness: 0.5 });
    // shaft
    k.cyl('tower', 0, 1.4, 0, 3.3, 2.7, 8.2, C.cream, { radialSegments: 14, topColor: C.creamHi, botColor: C.creamLo });
    k.cyl('tower', 0, 4.12, 0, 3.19, 3.19, 0.16, C.gold, { radialSegments: 16, metalness: 0.5 });
    k.cyl('tower', 0, 6.92, 0, 2.99, 2.99, 0.16, C.gold, { radialSegments: 16, metalness: 0.5 });
    // teal vertical ribs
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      k.pbox('tower', Math.cos(a) * 3.0, 4.9, Math.sin(a) * 3.0, 0.24, 6.4, 0.24, C.teal, { rot: [0, -a, 0], emissive: true, emissiveIntensity: 0.6 });
    }
    // windows front (+Z)
    for (const yy of [2.9, 5.2, 7.4]) {
      k.ell('tower', 0, yy, 3.08, 0.42, 0.56, 0.16, C.energy, { emissive: true, emissiveIntensity: 1.25, radialSegs: 10, heightSegs: 5 });
      k.torus('tower', 0, yy, 3.12, 0.50, 0.09, C.gold, { rot: [Math.PI / 2, 0, 0], metalness: 0.5 });
    }
    // battlement gallery
    k.cyl('tower', 0, 9.0, 0, 2.9, 3.5, 1.0, C.creamLo, { radialSegments: 14, topColor: C.cream, botColor: C.creamLo });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      k.box('tower', Math.cos(a) * 3.15, 10.45, Math.sin(a) * 3.15, 0.95, 0.72, 0.62, C.creamHi, { rot: [0, -a, 0], bevel: 0.05 });
      k.box('tower', Math.cos(a) * 3.18, 10.86, Math.sin(a) * 3.18, 1.03, 0.12, 0.70, C.gold, { rot: [0, -a, 0], bevel: 0.03, metalness: 0.5 });
    }
    // upper drum + dome + orb
    k.cyl('tower', 0, 10.5, 0, 2.4, 2.1, 1.5, C.cream, { radialSegments: 14, topColor: C.creamHi, botColor: C.creamLo });
    k.namekDome('tower', 0, 11.9, 0, 2.15, 3.1, C.teal);
    // banner hanging on front
    k.banner('banner', 0, 9.9, 3.65, 1.2, 2.4, C.purple, C.gold);
    const asset = k.finish('namek_structure_defense_tower', 'structure.defense_tower', 'Menara Pengawas (Kerajaan Namek)', 'building', 'prop_static', {
      combatKind: 'unarmed',
      partParents: { tower: null, banner: 'tower' },
      bones: { tower: { parent: null, pivot: [0, 0, 0] }, banner: { parent: 'tower', pivot: [0, 9.9, 3.65] } },
      customAnimations: idleAnim([{ part: 'banner', amp: [0.08, 0, 0] }]),
      animations: [],
    });
    out['structure.defense_tower'] = finishBuilding(asset, [10.0, 16.0, 10.0]);
  }

  // structure.bridge (Jembatan) 20 x 3.4 x 9.6, along X
  {
    const k = new NamekKit();
    // deck: 5 segments arched along X
    const segs = 7;
    for (let i = 0; i < segs; i++) {
      const x = -10 + (20 * (i + 0.5)) / segs;
      const t = (i + 0.5) / segs;
      const arch = Math.sin(t * Math.PI) * 0.55;
      const y = 1.55 + arch;
      k.box('deck', x, y, 0, 20 / segs + 0.05, 0.36, 6.4, i % 2 === 0 ? C.cream : C.creamLo, { bevel: 0.07, topColor: C.creamHi, botColor: C.creamLo });
      // teal inlay strip
      k.pbox('deck', x, y + 0.19, 0, 0.5, 0.04, 6.0, C.teal, { emissive: true, emissiveIntensity: 0.5 });
      // railings on both sides
      for (const sz of [-1, 1]) {
        k.box('deck', x, y + 0.66, sz * 3.05, 20 / segs + 0.04, 0.14, 0.22, C.purple, { bevel: 0.04 });
        k.pbox('deck', x, y + 0.40, sz * 3.05, 20 / segs * 0.86, 0.42, 0.10, C.creamLo);
        if (i % 2 === 0) {
          k.box('deck', x, y + 0.52, sz * 3.05, 0.42, 1.10, 0.42, C.cream, { bevel: 0.05 });
          k.ell('deck', x, y + 1.12, sz * 3.05, 0.16, 0.16, 0.16, C.energy, { emissive: true, emissiveIntensity: 1.6, radialSegs: 8, heightSegs: 4 });
          k.ell('deck', x, y + 1.28, sz * 3.05, 0.10, 0.08, 0.10, C.gold, { metalness: 0.55, radialSegs: 6, heightSegs: 4 });
        }
      }
    }
    // support piers (namek buttresses) at ends and center
    for (const px of [-8.2, 0, 8.2]) {
      for (const sz of [-1, 1]) {
        k.box('deck', px, 0.8, sz * 2.2, 2.2, 1.6, 1.6, C.stone, { bevel: 0.10, topColor: C.stoneHi, botColor: C.stoneLo });
        k.box('deck', px, 1.62, sz * 2.2, 2.42, 0.18, 1.82, C.gold, { bevel: 0.04, metalness: 0.5 });
      }
      k.cyl('deck', px, 0.0, 0, 1.75, 1.55, 1.55, C.stoneLo, { radialSegments: 10, topColor: C.stone, botColor: C.stoneLo });
    }
    // end abutment ramps
    for (const sx of [-1, 1]) {
      k.box('deck', sx * 9.35, 0.88, 0, 1.5, 1.76, 7.2, C.stone, { bevel: 0.10, topColor: C.stoneHi, botColor: C.stoneLo });
      k.box('deck', sx * 9.35, 1.82, 0, 1.7, 0.16, 7.4, C.gold, { bevel: 0.04, metalness: 0.5 });
    }
    const asset = k.finish('namek_structure_bridge', 'structure.bridge', 'Jembatan (Kerajaan Namek)', 'building', 'prop_static', {
      combatKind: 'unarmed',
      partParents: { deck: null },
      bones: { deck: { parent: null, pivot: [0, 0, 0] } },
      customAnimations: idleAnim([{ part: 'deck', amp: [0, 0, 0] }]),
      animations: [],
    });
    out['structure.bridge'] = finishBuilding(asset, [20.0, 3.4, 9.6]);
  }

  // structure.resource_field (Lahan Sumber Daya) 17.2 x 1.2 x 17.2 — flat crop plots
  {
    const k = new NamekKit();
    // ground base slabs
    k.box('field', 0, 0.08, 0, 17.0, 0.16, 17.0, '#6f9a5c', { bevel: 0.04, topColor: '#8cbf72', botColor: '#48693f' });
    // low border walls
    for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as Array<[number, number]>) {
      k.box('field', sx * 8.1, 0.28, sz * 8.1, sx ? 0.4 : 16.4, 0.56, sz ? 0.4 : 16.4, C.creamLo, { bevel: 0.08 });
      k.pbox('field', sx * 8.1, 0.58, sz * 8.1, sx ? 0.46 : 16.5, 0.08, sz ? 0.46 : 16.5, C.gold);
    }
    // crop plots: 4x4 grid
    const plotCols = ['#3fa86a', '#4cc47c', '#2f8f80', '#67c98b'];
    for (let ix = 0; ix < 4; ix++) {
      for (let iz = 0; iz < 4; iz++) {
        const cx = -5.9 + ix * 3.93;
        const cz = -5.9 + iz * 3.93;
        if (ix === 1 && iz === 1) continue; // pond
        k.box('field', cx, 0.26, cz, 3.35, 0.34, 3.35, C.woodLo, { bevel: 0.06, topColor: C.wood, botColor: C.woodLo });
        const col = plotCols[(ix * 4 + iz) % plotCols.length];
        k.box('field', cx, 0.44, cz, 3.05, 0.14, 3.05, '#4c5f3d', { bevel: 0.04, topColor: '#6e8457' });
        // crop rows
        for (let r = 0; r < 4; r++) {
          const rz = cz - 1.05 + r * 0.70;
          k.box('field', cx, 0.58, rz, 2.70, 0.16, 0.34, col, { bevel: 0.05, topColor: shade(col, 0.2), botColor: shade(col, -0.25) });
          for (let p = 0; p < 5; p++) {
            const px2 = cx - 1.05 + p * 0.525;
            k.ell('field', px2, 0.74, rz, 0.17, 0.20, 0.17, col, { topColor: shade(col, 0.28), botColor: shade(col, -0.2), radialSegs: 6, heightSegs: 4 });
            k.ell('field', px2, 0.90, rz, 0.05, 0.07, 0.05, C.energyHot, { emissive: true, emissiveIntensity: 1.2, radialSegs: 5, heightSegs: 3 });
          }
        }
      }
    }
    // pond at plot (1,1) center (-1.97,-1.97)
    const pcx = -5.9 + 1 * 3.93, pcz = -5.9 + 1 * 3.93;
    k.cyl('field', pcx, 0.20, pcz, 1.65, 1.65, 0.16, C.creamLo, { radialSegments: 14 });
    k.cyl('field', pcx, 0.30, pcz, 1.42, 1.42, 0.10, C.teal, { radialSegments: 14, emissive: true, emissiveIntensity: 0.7, glass: true, opacity: 0.85 });
    k.ell('field', pcx + 0.5, 0.44, pcz - 0.3, 0.45, 0.04, 0.30, C.energyHot, { opacity: 0.5, radialSegs: 8, heightSegs: 4 });
    // small dome storage shed at corner
    k.box('field', 5.9, 0.45, 5.9, 2.6, 0.9, 2.6, C.cream, { bevel: 0.10, topColor: C.creamHi, botColor: C.creamLo });
    k.namekDome('field', 5.9, 1.25, 5.9, 1.32, 1.4, C.teal, { orb: false });
    k.box('field', 5.9, 0.62, 7.22, 0.8, 0.9, 0.12, C.purple, { bevel: 0.04 });
    // tiny farmer Namek + crates
    k.crate('field', -6.4, 0.30, 6.2, 0.75, C.wood);
    k.crate('field', -5.4, 0.30, 6.5, 0.62, C.wood, 0.3);
    k.ell('field', -6.0, 0.55, 6.3, 0.34, 0.20, 0.34, C.energy, { opacity: 0.35, radialSegs: 8, heightSegs: 4 });
    const asset = k.finish('namek_structure_resource_field', 'structure.resource_field', 'Lahan Sumber Daya (Kerajaan Namek)', 'building', 'prop_static', {
      combatKind: 'unarmed',
      partParents: { field: null },
      bones: { field: { parent: null, pivot: [0, 0, 0] } },
      customAnimations: idleAnim([{ part: 'field', amp: [0, 0, 0] }]),
      animations: [],
    });
    out['structure.resource_field'] = finishBuilding(asset, [17.2, 1.2, 17.2]);
  }

  // structure.command_hq (Istana / Markas Utama) 18.4 x 17.8 x 14.4
  {
    const k = new NamekKit();
    // podium platform
    k.box('palace', 0, 0.7, 0, 17.6, 1.4, 13.6, C.stone, { bevel: 0.14, topColor: C.stoneHi, botColor: C.stoneLo });
    k.box('palace', 0, 1.46, 0.2, 15.4, 0.22, 11.6, C.cream, { bevel: 0.08, topColor: C.creamHi, botColor: C.creamLo });
    // front steps
    for (let i = 0; i < 4; i++) {
      k.box('palace', 0, 0.2 + i * 0.36, 7.0 + i * 0.34, 6.2 - i * 0.3, 0.38, 0.66, i % 2 ? C.cream : C.creamLo, { bevel: 0.06 });
    }
    // central hall drum
    k.box('palace', 0, 4.2, -0.4, 9.6, 5.6, 8.4, C.cream, { bevel: 0.14, topColor: C.creamHi, botColor: C.creamLo });
    k.box('palace', 0, 1.9, -0.4, 10.2, 0.3, 9.0, C.gold, { bevel: 0.06, metalness: 0.45 });
    k.box('palace', 0, 6.9, -0.4, 10.0, 0.28, 8.8, C.gold, { bevel: 0.06, metalness: 0.45 });
    // facade columns + entrance arch
    for (const sx of [-3.6, -2.2, 2.2, 3.6]) {
      k.cyl('palace', sx, 1.6, 3.95, 0.44, 0.36, 5.2, C.creamHi, { radialSegments: 10, topColor: C.creamHi, botColor: C.creamLo });
      k.cyl('palace', sx, 6.6, 3.95, 0.56, 0.56, 0.34, C.gold, { radialSegments: 10, metalness: 0.55 });
    }
    // central doorway
    k.box('palace', 0, 3.5, 3.86, 2.8, 4.2, 0.3, C.purpleLo, { bevel: 0.08 });
    k.box('palace', 0, 3.35, 3.95, 2.2, 3.6, 0.24, C.armorLo, { bevel: 0.08 });
    k.crestZ('palace', 0, 3.6, 4.10, 0.50);
    k.cylBetween('palace', 0, 5.7, 3.9, 0, 5.7, 4.2, 1.42, 1.42, C.gold, { radialSegments: 12, metalness: 0.55 });
    // facade windows
    for (const sx of [-4.4, 4.4]) {
      for (const yy of [3.0, 5.2]) k.porthole('palace', sx, yy, 3.86, 0.46);
    }
    // main dome on drum
    k.cyl('palace', 0, 7.8, -0.4, 3.9, 3.6, 1.7, C.cream, { radialSegments: 16, topColor: C.creamHi, botColor: C.creamLo });
    k.cyl('palace', 0, 8.0, -0.4, 3.95, 3.95, 0.22, C.gold, { radialSegments: 18, metalness: 0.55 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      k.ell('palace', Math.cos(a) * 3.35, 9.15, -0.4 + Math.sin(a) * 3.35, 0.34, 0.55, 0.2, C.energy, { rot: [0, -a + Math.PI / 2, 0], emissive: true, emissiveIntensity: 1.15, radialSegs: 8, heightSegs: 4 });
    }
    k.namekDome('palace', 0, 9.4, -0.4, 3.7, 4.6, C.teal);
    // side wings with smaller domes
    for (const sx of [-1, 1]) {
      k.box('palace', sx * 6.9, 3.1, -0.6, 3.4, 3.2, 6.4, C.cream, { bevel: 0.12, topColor: C.creamHi, botColor: C.creamLo });
      k.box('palace', sx * 6.9, 1.85, -0.6, 3.7, 0.24, 6.7, C.gold, { bevel: 0.05, metalness: 0.45 });
      k.box('palace', sx * 6.9, 4.5, -0.6, 3.6, 0.22, 6.6, C.purple, { bevel: 0.05 });
      k.cyl('palace', sx * 6.9, 4.7, -0.6, 1.75, 1.6, 0.7, C.creamLo, { radialSegments: 12, topColor: C.cream, botColor: C.creamLo });
      k.namekDome('palace', sx * 6.9, 5.35, -0.6, 1.65, 2.4, C.teal);
      for (const zz of [-2.2, 0.8]) k.porthole('palace', sx * 8.62 * (sx > 0 ? 1 : -1), 3.2, zz - 0.6, 0.42);
    }
    // corner minarets
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        k.cyl('palace', sx * 8.2, 1.4, sz * 5.6, 0.85, 0.70, 8.6, C.cream, { radialSegments: 10, topColor: C.creamHi, botColor: C.creamLo });
        k.torus('palace', sx * 8.2, 8.3, sz * 5.6, 0.82, 0.12, C.gold, { metalness: 0.55 });
        k.cyl('palace', sx * 8.2, 9.9, sz * 5.6, 0.86, 1.05, 0.5, C.creamLo, { radialSegments: 12 });
        k.namekDome('palace', sx * 8.2, 10.4, sz * 5.6, 0.95, 1.5, C.teal, { orb: true });
        k.ell('palace', sx * 8.2, 6.0, sz * 5.6 + 0.76, 0.26, 0.42, 0.14, C.energy, { emissive: true, emissiveIntensity: 1.2, radialSegs: 8, heightSegs: 4 });
      }
    }
    // grand banners at entrance
    for (const sx of [-1, 1]) {
      k.cyl('palace', sx * 2.9, 1.5, 4.35, 0.14, 0.11, 6.4, C.wood, { radialSegments: 8 });
      k.ell('palace', sx * 2.9, 8.0, 4.35, 0.22, 0.22, 0.22, C.gold, { metalness: 0.6, radialSegs: 8, heightSegs: 4 });
      for (let j = 0; j < 5; j++) {
        k.pbox('palace', sx * (2.9 + 0.02 * j), 6.6 - j * 0.86, 4.35 + (j % 2) * 0.04, 0.06, 0.86, 1.05, j % 2 === 0 ? C.purple : shade(C.purple, 0.14));
      }
      k.ell('palace', sx * 2.96, 4.4, 4.35, 0.08, 0.44, 0.56, C.energy, { emissive: true, emissiveIntensity: 1.4, radialSegs: 8, heightSegs: 4 });
    }
    // side wall windows / energy lines
    for (const sz of [-5.2, -2.6, 0, 2.6]) {
      k.ell('palace', 11.72, 2.9, sz - 0.2, 0.24, 0.42, 0.34, C.energy, { emissive: true, emissiveIntensity: 1.1, radialSegs: 8, heightSegs: 4 });
      k.ell('palace', -11.72, 2.9, sz - 0.2, 0.24, 0.42, 0.34, C.energy, { emissive: true, emissiveIntensity: 1.1, radialSegs: 8, heightSegs: 4 });
    }
    // banner parts (sway)
    k.banner('banner', 0, 9.0, 4.4, 1.7, 3.0, C.purple, C.gold);
    const asset = k.finish('namek_structure_command_hq', 'structure.command_hq', 'Istana / Markas Utama (Kerajaan Namek)', 'building', 'prop_static', {
      combatKind: 'unarmed',
      partParents: { palace: null, banner: 'palace' },
      bones: { palace: { parent: null, pivot: [0, 0, 0] }, banner: { parent: 'palace', pivot: [0, 9.0, 4.4] } },
      customAnimations: idleAnim([{ part: 'banner', amp: [0.07, 0, 0] }]),
      animations: [],
    });
    out['structure.command_hq'] = finishBuilding(asset, [18.4, 17.8, 14.4]);
  }

  // structure.quarters (Gubuk / Rumah) 9.2 x 7.6 x 8.4
  {
    const k = new NamekKit();
    k.box('house', 0, 0.35, 0, 8.6, 0.7, 7.8, C.stoneLo, { bevel: 0.10 });
    k.box('house', 0, 0.78, 0, 8.2, 0.2, 7.4, C.stone, { bevel: 0.06 });
    // round-ish house body
    k.cyl('house', 0, 0.85, 0, 3.75, 3.45, 3.5, C.cream, { radialSegments: 16, topColor: C.creamHi, botColor: C.creamLo });
    k.cyl('house', 0, 1.27, 0, 3.82, 3.82, 0.16, C.gold, { radialSegments: 16, metalness: 0.5 });
    k.cyl('house', 0, 4.16, 0, 3.61, 3.61, 0.18, C.gold, { radialSegments: 16, metalness: 0.5 });
    // purple roof skirt ring + dome
    k.cyl('house', 0, 4.3, 0, 3.7, 3.55, 0.45, C.purple, { radialSegments: 16, topColor: shade(C.purple, 0.12), botColor: C.purpleLo });
    k.namekDome('house', 0, 4.72, 0, 3.5, 2.8, C.teal);
    // round door on +Z
    k.cyl('house', 0, 0.92, 3.44, 1.05, 1.05, 0.36, C.purple, { radialSegments: 12 });
    k.cylBetween('house', 0, 2.36, 3.64, 0, 2.36, 3.74, 1.05, 1.05, C.gold, { radialSegments: 12, metalness: 0.5 });
    k.box('house', 0, 1.85, 3.76, 1.3, 1.9, 0.14, C.armorLo, { bevel: 0.08 });
    k.ell('house', 0, 1.9, 3.86, 0.16, 0.16, 0.08, C.energy, { emissive: true, emissiveIntensity: 1.4, radialSegs: 8, heightSegs: 4 });
    // portholes
    for (const sx of [-1, 1]) k.porthole('house', sx * 3.2, 2.5, 1.9, 0.52);
    for (const sx of [-1.9, 1.9]) k.porthole('house', sx, 2.5, 3.02 * 1.0, 0.44);
    // small chimney + smoke
    k.cyl('house', 2.0, 6.0, -1.4, 0.42, 0.34, 1.5, C.creamLo, { radialSegments: 10 });
    k.torus('house', 2.0, 7.5, -1.4, 0.40, 0.10, C.gold, { metalness: 0.5 });
    steamPuffs(k, 'smoke', 2.0, 7.7, -1.4, 0.32, 3);
    // flower box + step
    k.box('house', 0, 0.22, 4.1, 2.2, 0.28, 0.8, C.creamLo, { bevel: 0.06 });
    k.ell('house', -1.6, 1.0, 3.5, 0.34, 0.26, 0.34, '#4cc47c', { topColor: '#7ee09e', botColor: '#2b7a4d', radialSegs: 8, heightSegs: 5 });
    k.ell('house', 1.6, 1.0, 3.5, 0.34, 0.26, 0.34, '#4cc47c', { topColor: '#7ee09e', botColor: '#2b7a4d', radialSegs: 8, heightSegs: 5 });
    const asset = k.finish('namek_structure_quarters', 'structure.quarters', 'Gubuk / Rumah (Kerajaan Namek)', 'building', 'prop_static', {
      combatKind: 'unarmed',
      partParents: { house: null, smoke: 'house' },
      bones: { house: { parent: null, pivot: [0, 0, 0] }, smoke: { parent: 'house', pivot: [2.0, 7.7, -1.4] } },
      customAnimations: idleAnim([{ part: 'smoke', amp: [0.10, 0.04, 0] }]),
      animations: [],
    });
    out['structure.quarters'] = finishBuilding(asset, [9.2, 7.6, 8.4]);
  }

  // structure.barracks (Barak Pasukan) 12.6 x 9.6 x 8.8
  {
    const k = new NamekKit();
    k.box('barracks', 0, 0.4, 0, 12.0, 0.8, 8.2, C.stoneLo, { bevel: 0.12 });
    k.box('barracks', 0, 0.85, 0, 11.4, 0.22, 7.6, C.stone, { bevel: 0.06 });
    // main hall
    k.box('barracks', 0, 2.9, -0.3, 8.6, 4.0, 6.4, C.cream, { bevel: 0.14, topColor: C.creamHi, botColor: C.creamLo });
    k.box('barracks', 0, 1.45, -0.3, 9.1, 0.26, 6.9, C.gold, { bevel: 0.05, metalness: 0.45 });
    k.box('barracks', 0, 4.75, -0.3, 8.9, 0.26, 6.7, C.purple, { bevel: 0.05 });
    // twin domes
    for (const sx of [-1, 1]) {
      k.cyl('barracks', sx * 3.1, 4.9, -0.3, 1.95, 1.8, 0.8, C.creamLo, { radialSegments: 12, topColor: C.cream, botColor: C.creamLo });
      k.namekDome('barracks', sx * 3.1, 5.65, -0.3, 1.85, 2.7, C.teal, { orb: false });
      k.ell('barracks', sx * 3.1, 8.55, -0.3, 0.20, 0.20, 0.20, C.gold, { metalness: 0.6, radialSegs: 8, heightSegs: 4 });
    }
    // entrance + windows
    k.box('barracks', 0, 2.4, 2.92, 2.2, 3.2, 0.24, C.purpleLo, { bevel: 0.08 });
    k.box('barracks', 0, 2.3, 3.06, 1.7, 2.9, 0.16, C.armorLo, { bevel: 0.06 });
    k.crestZ('barracks', 0, 2.75, 3.18, 0.34);
    for (const sx of [-2.9, 2.9]) {
      k.porthole('barracks', sx, 2.7, 2.94, 0.48);
      k.porthole('barracks', sx * 1.0, 2.7, 2.94, 0.48);
    }
    // flag pole + banner
    k.cyl('barracks', 4.9, 0.8, 2.8, 0.09, 0.07, 6.2, C.wood, { radialSegments: 8 });
    k.ell('barracks', 4.9, 7.1, 2.8, 0.15, 0.15, 0.15, C.gold, { metalness: 0.6, radialSegs: 8, heightSegs: 4 });
    k.banner('banner', 0, 7.9, -0.3, 1.5, 2.2, C.purple, C.gold);
    // training yard: weapon rack + dummy on left front
    for (const sx of [-1, 1]) {
      k.cyl('barracks', -5.15 + (sx > 0 ? 0.6 : 0), 0.95, 3.0, 0.12, 0.10, 2.0, C.wood, { radialSegments: 6 });
    }
    k.box('barracks', -4.85, 2.5, 3.0, 1.1, 0.16, 0.3, C.woodLo, { bevel: 0.04 });
    for (let i = 0; i < 3; i++) k.cylBetween('barracks', -5.2 + i * 0.35, 1.0, 3.0, -5.15 + i * 0.35, 3.3, 3.0, 0.045, 0.03, C.steelLo, { radialSegments: 6 });
    // supply crates
    k.crate('barracks', 5.0, 0.85, 3.0, 0.75, C.wood, 0.2);
    k.crate('barracks', 4.1, 0.85, 3.2, 0.65, C.wood, -0.2);
    k.ell('barracks', -5.2, 1.9, 3.05, 0.28, 0.22, 0.12, C.energy, { emissive: true, emissiveIntensity: 1.3, radialSegs: 8, heightSegs: 4 });
    const asset = k.finish('namek_structure_barracks', 'structure.barracks', 'Barak Pasukan (Kerajaan Namek)', 'building', 'prop_static', {
      combatKind: 'unarmed',
      partParents: { barracks: null, banner: 'barracks' },
      bones: { barracks: { parent: null, pivot: [0, 0, 0] }, banner: { parent: 'barracks', pivot: [0, 7.9, -0.3] } },
      customAnimations: idleAnim([{ part: 'banner', amp: [0.09, 0, 0] }]),
      animations: [],
    });
    out['structure.barracks'] = finishBuilding(asset, [12.6, 9.6, 8.8]);
  }

  // structure.supply_depot (Gudang Perbekalan) 9.6 x 10.2 x 9.6
  {
    const k = new NamekKit();
    k.box('depot', 0, 0.45, 0, 9.0, 0.9, 9.0, C.stoneLo, { bevel: 0.12 });
    k.box('depot', 0, 0.95, 0, 8.4, 0.22, 8.4, C.stone, { bevel: 0.06 });
    k.cyl('depot', 0, 1.0, -0.2, 3.7, 3.5, 4.2, C.cream, { radialSegments: 16, topColor: C.creamHi, botColor: C.creamLo });
    k.cyl('depot', 0, 1.42, -0.2, 3.81, 3.81, 0.16, C.gold, { radialSegments: 16, metalness: 0.5 });
    k.cyl('depot', 0, 5.0, -0.2, 3.66, 3.66, 0.20, C.purple, { radialSegments: 16, roughness: 0.6 });
    k.namekDome('depot', 0, 5.15, -0.2, 3.45, 3.2, C.teal);
    // big sliding door on +Z
    k.box('depot', 0, 2.5, 3.32, 2.6, 3.1, 0.26, C.creamLo, { bevel: 0.08 });
    k.box('depot', 0, 2.42, 3.44, 2.1, 2.7, 0.16, C.purple, { bevel: 0.06 });
    k.pbox('depot', 0, 2.42, 3.54, 0.14, 2.5, 0.04, C.gold);
    k.pbox('depot', 0, 3.0, 3.54, 1.9, 0.14, 0.04, C.gold);
    k.crestZ('depot', 0, 4.3, 3.36, 0.34);
    // crates & barrels outside
    k.crate('depot', -2.9, 0.98, 3.6, 0.86, C.wood, 0.15);
    k.crate('depot', -2.0, 0.98, 3.8, 0.72, C.wood, -0.2);
    k.crate('depot', -2.6, 1.84, 3.7, 0.64, C.wood, 0.35);
    k.crate('depot', 2.9, 0.98, 3.7, 0.82, C.wood, -0.15);
    for (const [bx, bz] of [[3.4, 2.9], [2.5, 3.9], [-3.5, 2.8]] as Array<[number, number]>) {
      k.cyl('depot', bx, 0.98, bz, 0.42, 0.38, 0.92, C.wood, { radialSegments: 10, topColor: shade(C.wood, 0.15), botColor: C.woodLo });
      k.torus('depot', bx, 1.42, bz, 0.41, 0.07, C.goldLo, { metalness: 0.4 });
      k.torus('depot', bx, 1.86, bz, 0.38, 0.07, C.goldLo, { metalness: 0.4 });
    }
    // side windows
    for (const sx of [-1, 1]) k.porthole('depot', sx * 3.52, 3.0, 0.2, 0.46);
    const asset = k.finish('namek_structure_supply_depot', 'structure.supply_depot', 'Gudang Perbekalan (Kerajaan Namek)', 'building', 'prop_static', {
      combatKind: 'unarmed',
      partParents: { depot: null },
      bones: { depot: { parent: null, pivot: [0, 0, 0] } },
      customAnimations: idleAnim([{ part: 'depot', amp: [0, 0, 0] }]),
      animations: [],
    });
    out['structure.supply_depot'] = finishBuilding(asset, [9.6, 10.2, 9.6]);
  }

  // structure.workshop (Bengkel Senjata) 10.8 x 11.2 x 9.0
  {
    const k = new NamekKit();
    k.box('workshop', 0, 0.42, 0, 10.0, 0.84, 8.2, C.stoneLo, { bevel: 0.12 });
    k.box('workshop', 0, 0.92, 0, 9.4, 0.22, 7.6, C.stone, { bevel: 0.06 });
    // furnace hall (dome-roofed workshop)
    k.box('workshop', -1.2, 2.9, -0.2, 6.4, 4.0, 6.6, C.cream, { bevel: 0.14, topColor: C.creamHi, botColor: C.creamLo });
    k.box('workshop', -1.2, 1.5, -0.2, 6.9, 0.26, 7.1, C.gold, { bevel: 0.05, metalness: 0.45 });
    k.namekDome('workshop', -1.2, 4.9, -0.2, 3.1, 2.6, C.teal, { orb: false });
    // forge mouth (glowing)
    k.box('workshop', -1.2, 2.35, 3.12, 2.4, 2.9, 0.28, C.stoneLo, { bevel: 0.10 });
    k.box('workshop', -1.2, 2.1, 3.30, 1.6, 2.0, 0.16, C.dark, { bevel: 0.06 });
    k.ell('workshop', -1.2, 1.9, 3.42, 0.62, 0.55, 0.16, C.fire, { emissive: true, emissiveIntensity: 2.1, radialSegs: 10, heightSegs: 5 });
    k.ell('workshop', -1.2, 1.72, 3.46, 0.34, 0.30, 0.10, C.fireHot, { emissive: true, emissiveIntensity: 2.5, radialSegs: 8, heightSegs: 4 });
    k.crestZ('workshop', -1.2, 4.15, 3.18, 0.40);
    // tall chimney with smoke
    k.cyl('workshop', 2.1, 4.8, -1.2, 0.72, 0.56, 4.4, C.creamLo, { radialSegments: 12, topColor: C.cream, botColor: C.creamLo });
    k.torus('workshop', 2.1, 6.2, -1.2, 0.68, 0.12, C.gold, { metalness: 0.5 });
    k.torus('workshop', 2.1, 8.9, -1.2, 0.62, 0.14, C.purple);
    steamPuffs(k, 'smoke', 2.1, 9.3, -1.2, 0.46, 4);
    // side annex + window
    k.box('workshop', 3.9, 2.2, -0.4, 2.1, 2.4, 4.6, C.creamLo, { bevel: 0.10, topColor: C.cream, botColor: C.creamLo });
    k.box('workshop', 3.9, 3.45, -0.4, 2.3, 0.24, 4.8, C.purple, { bevel: 0.05 });
    k.porthole('workshop', 4.98, 2.4, 0.2, 0.42);
    // anvil + weapon rack outside on right front
    k.box('workshop', 3.7, 1.18, 3.0, 0.9, 0.26, 0.62, C.stoneLo, { bevel: 0.06 });
    k.box('workshop', 3.7, 1.38, 3.0, 1.1, 0.16, 0.36, '#3a4048', { bevel: 0.05, metalness: 0.5 });
    k.box('workshop', 3.7, 1.0, 3.0, 0.6, 0.36, 0.46, C.woodLo, { bevel: 0.05 });
    for (let i = 0; i < 3; i++) {
      const ax = 2.4 + i * 0.42;
      k.cylBetween('workshop', ax, 0.98, 3.2, ax + 0.1, 2.5, 3.2, 0.04, 0.03, C.steelLo, { radialSegments: 6 });
      k.ell('workshop', ax + 0.1, 2.52, 3.2, 0.08, 0.14, 0.05, C.energy, { emissive: true, emissiveIntensity: 1.4, radialSegs: 6, heightSegs: 4 });
    }
    const asset = k.finish('namek_structure_workshop', 'structure.workshop', 'Bengkel Senjata (Kerajaan Namek)', 'building', 'prop_static', {
      combatKind: 'unarmed',
      partParents: { workshop: null, smoke: 'workshop' },
      bones: { workshop: { parent: null, pivot: [0, 0, 0] }, smoke: { parent: 'workshop', pivot: [2.1, 9.3, -1.2] } },
      customAnimations: idleAnim([{ part: 'smoke', amp: [0.10, 0.05, 0] }]),
      animations: [],
    });
    out['structure.workshop'] = finishBuilding(asset, [10.8, 11.2, 9.0]);
  }

  // structure.trade_post (Pasar / Pos Dagang) 10.4 x 7.4 x 8.2
  {
    const k = new NamekKit();
    k.box('market', 0, 0.28, 0, 10.0, 0.56, 7.8, C.stoneLo, { bevel: 0.10 });
    k.box('market', 0, 0.62, 0, 9.6, 0.16, 7.4, '#c9b98f', { bevel: 0.06, topColor: '#e2d4ad', botColor: C.creamLo });
    // central dome pavilion
    k.cyl('market', -1.6, 0.7, -1.2, 2.3, 2.2, 2.4, C.cream, { radialSegments: 14, topColor: C.creamHi, botColor: C.creamLo });
    k.cyl('market', -1.6, 1.22, -1.2, 2.39, 2.39, 0.16, C.gold, { radialSegments: 16, metalness: 0.5 });
    k.cyl('market', -1.6, 3.05, -1.2, 2.55, 2.5, 0.32, C.purple, { radialSegments: 14 });
    k.namekDome('market', -1.6, 3.35, -1.2, 2.4, 2.6, C.teal);
    // striped awning stalls
    const awn = (cx: number, cz: number, w: number, d: number) => {
      for (const sx of [-1, 1]) {
        k.cyl('market', cx + sx * (w / 2 - 0.12), 0.7, cz - d / 2 + 0.15, 0.09, 0.07, 2.6, C.wood, { radialSegments: 6 });
        k.cyl('market', cx + sx * (w / 2 - 0.12), 0.7, cz + d / 2 - 0.15, 0.09, 0.07, 2.2, C.wood, { radialSegments: 6 });
      }
      const stripes = 5;
      for (let i = 0; i < stripes; i++) {
        const t = (i + 0.5) / stripes;
        k.pbox('market', cx - w / 2 + w * t, 3.42, cz + 0.02, w / stripes + 0.02, 0.10, d + 0.5, i % 2 === 0 ? C.purple : C.cloth, { rot: [0.14, 0, 0] });
      }
      // counter + goods
      k.box('market', cx, 1.25, cz + d / 2 - 0.28, w * 0.9, 0.86, 0.62, C.wood, { bevel: 0.07, topColor: shade(C.wood, 0.15), botColor: C.woodLo });
      k.pbox('market', cx, 1.72, cz + d / 2 - 0.28, w * 0.94, 0.10, 0.68, C.gold, { metalness: 0.45 });
      for (let i = 0; i < 3; i++) {
        k.ell('market', cx - 0.6 + i * 0.6, 1.88, cz + d / 2 - 0.28, 0.20, 0.16, 0.20, ['#5ec97a', '#e8c95a', C.teal][i], { topColor: '#b8f0c4', botColor: '#2f6a44', radialSegs: 8, heightSegs: 5 });
      }
    };
    awn(2.7, 1.7, 3.6, 2.6);
    awn(-2.6, 2.1, 3.0, 2.2);
    // hanging lanterns
    for (const [lx, ly, lz] of [[0.4, 3.1, 2.6], [4.4, 3.0, 0.6], [-4.4, 3.0, 0.5]] as Array<[number, number, number]>) {
      k.cylBetween('market', lx, ly + 0.3, lz, lx, ly, lz, 0.025, 0.025, C.goldLo, { radialSegments: 5 });
      k.ell('market', lx, ly - 0.18, lz, 0.20, 0.28, 0.20, C.fire, { emissive: true, emissiveIntensity: 1.8, radialSegs: 8, heightSegs: 5 });
      k.ell('market', lx, ly + 0.14, lz, 0.24, 0.08, 0.24, C.gold, { metalness: 0.55, radialSegs: 8, heightSegs: 4 });
    }
    // crates + rug
    k.crate('market', 4.3, 0.7, 3.0, 0.72, C.wood, 0.25);
    k.crate('market', 3.6, 0.7, 3.3, 0.60, C.wood, -0.2);
    k.pbox('market', 0.4, 0.72, 2.4, 2.6, 0.06, 1.6, C.purple);
    const asset = k.finish('namek_structure_trade_post', 'structure.trade_post', 'Pasar / Pos Dagang (Kerajaan Namek)', 'building', 'prop_static', {
      combatKind: 'unarmed',
      partParents: { market: null },
      bones: { market: { parent: null, pivot: [0, 0, 0] } },
      customAnimations: idleAnim([{ part: 'market', amp: [0, 0, 0] }]),
      animations: [],
    });
    out['structure.trade_post'] = finishBuilding(asset, [10.4, 7.4, 8.2]);
  }

  // structure.forward_post (Pos Komando Depan) 11.2 x 9.4 x 9.4
  {
    const k = new NamekKit();
    k.box('camp', 0.6, 0.18, 0, 10.2, 0.36, 8.6, '#9fae7a', { bevel: 0.08, topColor: '#bccb98', botColor: '#6d7c52' });
    // big command tent (cream + purple trim)
    const tent = (cx: number, cz: number, w: number, d: number, h: number) => {
      // stepped pyramid roof
      const layers = 6;
      for (let i = 0; i < layers; i++) {
        const t = i / layers;
        const ww = w * (1 - t * 0.92);
        const dd = d * (1 - t * 0.92);
        k.box('camp', cx, 0.7 + (h * (i + 0.5)) / layers, cz, ww, h / layers + 0.06, dd, i % 2 === 0 ? C.cloth : C.clothLo, { bevel: 0.06, topColor: C.clothHi, botColor: C.clothLo });
      }
      k.cylBetween('camp', cx, 0.7 + h, cz, cx, 1.3 + h, cz, 0.06, 0.04, C.wood, { radialSegments: 6 });
      k.banner('banner', cx, 1.25 + h, cz, 0.9, 1.4, C.purple, C.gold);
      // entrance + purple side panels
      k.box('camp', cx, 1.15, cz + d * 0.27, w * 0.34, 1.8, 0.18, C.purpleLo, { bevel: 0.06 });
      k.ell('camp', cx, 1.35, cz + d * 0.27 + 0.11, 0.3, 0.42, 0.08, C.energy, { emissive: true, emissiveIntensity: 1.3, radialSegs: 8, heightSegs: 4 });
      for (const sx of [-1, 1]) {
        k.box('camp', cx + sx * w * 0.44, 1.5, cz, 0.18, 1.7, d * 0.9, C.purple, { bevel: 0.05 });
      }
    };
    tent(0.6, -0.8, 5.8, 5.6, 3.9);
    tent(4.2, 1.8, 3.2, 3.2, 2.6);
    tent(-3.6, 2.0, 3.0, 3.0, 2.4);
    // camp fire
    const fx = 0.4, fz = 3.3;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      k.cylBetween('camp', fx + Math.cos(a) * 0.55, 0.36, fz + Math.sin(a) * 0.55, fx + Math.cos(a + 0.5) * 0.2, 0.76, fz + Math.sin(a + 0.5) * 0.2, 0.10, 0.08, C.wood, { radialSegments: 6 });
    }
    k.ell('camp', fx, 0.5, fz, 0.34, 0.18, 0.34, C.fire, { emissive: true, emissiveIntensity: 1.8, radialSegs: 10, heightSegs: 5 });
    k.ell('camp', fx, 0.9, fz, 0.22, 0.42, 0.22, C.fire, { emissive: true, emissiveIntensity: 2.2, radialSegs: 8, heightSegs: 5 });
    k.ell('camp', fx, 1.16, fz, 0.12, 0.26, 0.12, C.fireHot, { emissive: true, emissiveIntensity: 2.5, radialSegs: 8, heightSegs: 4 });
    steamPuffs(k, 'smoke', fx, 1.4, fz, 0.26, 3);
    // supply crates + weapon rack
    k.crate('camp', -4.4, 0.36, -2.8, 0.8, C.wood, 0.2);
    k.crate('camp', -3.5, 0.36, -3.1, 0.66, C.wood, -0.3);
    for (let i = 0; i < 3; i++) {
      const ax = 4.2 + i * 0.42;
      k.cylBetween('camp', ax, 0.36, -3.2, ax + 0.12, 1.9, -3.2, 0.04, 0.03, C.steelLo, { radialSegments: 6 });
      k.ell('camp', ax + 0.12, 1.92, -3.2, 0.08, 0.14, 0.05, C.energy, { emissive: true, emissiveIntensity: 1.4, radialSegs: 6, heightSegs: 4 });
    }
    // palisade stakes around back
    for (let i = 0; i < 9; i++) {
      const x = -4.4 + i * 1.1;
      k.cylBetween('camp', x, 0.36, -4.1, x, 2.3 + (i % 2) * 0.25, -4.1, 0.14, 0.08, C.wood, { radialSegments: 6, topColor: shade(C.wood, 0.15), botColor: C.woodLo });
      k.cylBetween('camp', x, 2.3 + (i % 2) * 0.25, -4.1, x, 2.65 + (i % 2) * 0.25, -4.1, 0.08, 0.02, C.energy, { radialSegments: 5, emissive: true, emissiveIntensity: 1.5 });
    }
    const asset = k.finish('namek_structure_forward_post', 'structure.forward_post', 'Pos Komando Depan (Kerajaan Namek)', 'building', 'prop_static', {
      combatKind: 'unarmed',
      partParents: { camp: null, banner: 'camp', smoke: 'camp' },
      bones: { camp: { parent: null, pivot: [0, 0, 0] }, banner: { parent: 'camp', pivot: [0.6, 6.0, -0.8] }, smoke: { parent: 'camp', pivot: [0.4, 1.4, 3.3] } },
      customAnimations: idleAnim([{ part: 'banner', amp: [0.10, 0, 0] }, { part: 'smoke', amp: [0.10, 0.06, 0] }]),
      animations: [],
    });
    out['structure.forward_post'] = finishBuilding(asset, [11.2, 9.4, 9.4]);
  }

  // structure.main_gate (Gerbang Utama) 27.6 x 16.8 x 7.0
  // Two dome towers flanking a wide open archway (>= 10 m clear to y >= 5 m), floor left empty.
  {
    const k = new NamekKit();
    const OPEN_HALF = 5.5;   // clear opening x -5.5..5.5 (11 m)
    const OPEN_TOP = 5.6;    // clear opening height (5.6 m)
    // side wing walls (outer, lock with perimeter walls)
    for (const sx of [-1, 1]) {
      // wing wall from x 8.6..13.8
      k.box('gate', sx * 11.2, 0.45, 0, 5.2, 0.9, 3.6, C.stoneLo, { bevel: 0.10 });
      k.box('gate', sx * 11.2, 3.6, 0, 5.2, 6.4, 3.0, C.cream, { bevel: 0.10, topColor: C.creamHi, botColor: C.creamLo });
      k.box('gate', sx * 11.2, 1.45, 0, 5.2, 0.24, 3.2, C.gold, { bevel: 0.05, metalness: 0.45 });
      for (let i = 0; i < 4; i++) {
        const xx = sx * (9.1 + i * 1.4);
        k.box('gate', xx, 7.35, 0, 0.85, 0.85, 3.26, C.creamHi, { bevel: 0.06 });
        k.box('gate', xx, 7.82, 0, 0.93, 0.12, 3.36, C.gold, { bevel: 0.03, metalness: 0.5 });
      }
      // bastion tower (drum + dome) at x ±9.6
      k.box('gate', sx * 9.6, 0.6, 0, 4.2, 1.2, 5.6, C.stoneLo, { bevel: 0.12 });
      k.box('gate', sx * 9.6, 5.2, 0, 3.7, 8.0, 4.6, C.cream, { bevel: 0.14, topColor: C.creamHi, botColor: C.creamLo });
      k.box('gate', sx * 9.6, 1.55, 0, 3.96, 0.26, 4.86, C.gold, { bevel: 0.05, metalness: 0.45 });
      k.pbox('gate', sx * 9.6, 3.2, 2.34, 2.2, 0.22, 0.06, C.teal, { emissive: true, emissiveIntensity: 0.6 });
      for (const yy of [3.0, 5.6]) k.porthole('gate', sx * 9.6, yy, 2.32, 0.46);
      k.cyl('gate', sx * 9.6, 9.2, 0, 2.05, 1.95, 0.8, C.creamLo, { radialSegments: 14, topColor: C.cream, botColor: C.creamLo });
      k.namekDome('gate', sx * 9.6, 9.95, 0, 1.98, 3.7, C.teal);
      // outer small turret at x ±13.1
      k.cyl('gate', sx * 13.0, 0.9, 0, 1.05, 0.95, 5.6, C.cream, { radialSegments: 10, topColor: C.creamHi, botColor: C.creamLo });
      k.cyl('gate', sx * 13.0, 3.92, 0, 1.12, 1.12, 0.16, C.gold, { radialSegments: 12, metalness: 0.5 });
      k.namekDome('gate', sx * 13.0, 6.45, 0, 1.02, 1.6, C.teal, { orb: false });
    }
    // inner gate piers flanking the passage (x 5.5..8.2)
    for (const sx of [-1, 1]) {
      k.box('gate', sx * 6.85, 0.45, 0, 2.7, 0.9, 5.0, C.stoneLo, { bevel: 0.10 });
      k.box('gate', sx * 6.85, 3.1, 0, 2.6, 5.6, 4.4, C.cream, { bevel: 0.12, topColor: C.creamHi, botColor: C.creamLo });
      k.box('gate', sx * 6.85, 1.45, 0, 2.86, 0.24, 4.66, C.gold, { bevel: 0.05, metalness: 0.45 });
      k.box('gate', sx * 6.85, 5.55, 0, 2.86, 0.26, 4.66, C.gold, { bevel: 0.05, metalness: 0.45 });
      k.pbox('gate', sx * 5.53, 3.4, 0, 0.06, 0.22, 3.6, C.teal, { emissive: true, emissiveIntensity: 0.6 });
      // open door leaf swung back against pier inner face (outside opening, x >= 5.5)
      k.box('gate', sx * 5.86, 2.45, 1.0, 0.30, 4.4, 2.5, C.armorLo, { bevel: 0.06 });
      k.box('gate', sx * 5.72, 2.45, 1.0, 0.14, 3.8, 2.0, C.purple, { bevel: 0.05 });
      k.crestZ('gate', sx * 5.64, 2.6, 1.0, 0.30);
      k.rivetsX('gate', sx * 5.93, 1.2, 0.2, 1.8, 4, C.goldHi, 0.07);
      k.rivetsX('gate', sx * 5.93, 3.6, 0.2, 1.8, 4, C.goldHi, 0.07);
    }
    // ---- upper superstructure bridging over the opening (y >= 5.6) ----
    k.box('gate', 0, 7.0, 0, 22.6, 2.9, 4.6, C.cream, { bevel: 0.14, topColor: C.creamHi, botColor: C.creamLo });
    k.box('gate', 0, 5.72, 0, 22.4, 0.34, 4.9, C.gold, { bevel: 0.07, metalness: 0.45 });
    k.box('gate', 0, 8.5, 0, 22.8, 0.30, 4.8, C.gold, { bevel: 0.07, metalness: 0.45 });
    k.pbox('gate', 0, 7.0, 2.33, 21.6, 0.22, 0.06, C.teal, { emissive: true, emissiveIntensity: 0.6 });
    // arch soffit curve (visual arch frame at opening edge)
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * (i / 8);
      const xx = Math.cos(a) * 5.5;
      const yy = 5.62 + Math.sin(a) * 0.9;
      k.box('gate', xx, yy, 2.36, 1.2, 0.52, 0.28, i % 2 === 0 ? C.gold : C.creamLo, { bevel: 0.05, metalness: i % 2 === 0 ? 0.5 : 0.1 });
    }
    // upper gallery windows / balustrade
    for (let i = 0; i < 12; i++) {
      const xx = -5.05 + i * 0.92;
      k.ell('gate', xx, 7.0, 2.38, 0.32, 0.42, 0.10, C.energy, { emissive: true, emissiveIntensity: 1.2, radialSegs: 8, heightSegs: 4 });
      k.pbox('gate', xx, 6.72, 2.40, 0.80, 0.10, 0.12, C.gold, { metalness: 0.5 });
    }
    // upper crenellations
    for (let i = 0; i < 16; i++) {
      const xx = -10.9 + i * 1.45;
      k.box('gate', xx, 8.95, 0, 0.86, 0.80, 4.76, C.creamHi, { bevel: 0.06 });
      k.box('gate', xx, 9.40, 0, 0.94, 0.12, 4.86, C.gold, { bevel: 0.03, metalness: 0.5 });
    }
    // central crown dome over the gate
    k.cyl('gate', 0, 9.0, 0, 3.1, 2.7, 1.6, C.cream, { radialSegments: 16, topColor: C.creamHi, botColor: C.creamLo });
    k.cyl('gate', 0, 9.25, 0, 3.08, 3.08, 0.20, C.gold, { radialSegments: 18, metalness: 0.55 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      k.ell('gate', Math.cos(a) * 2.62, 10.4, Math.sin(a) * 2.62, 0.28, 0.42, 0.18, C.energy, { rot: [0, -a + Math.PI / 2, 0], emissive: true, emissiveIntensity: 1.15, radialSegs: 8, heightSegs: 4 });
    }
    k.namekDome('gate', 0, 10.6, 0, 2.85, 4.0, C.teal);
    // twin banner poles in front of inner piers
    for (const sx of [-1, 1]) {
      k.cyl('gate', sx * 8.5, 0.9, 2.7, 0.12, 0.09, 7.4, C.wood, { radialSegments: 8 });
      k.ell('gate', sx * 8.5, 8.4, 2.7, 0.20, 0.20, 0.20, C.gold, { metalness: 0.6, radialSegs: 8, heightSegs: 4 });
    }
    k.banner('banner', 0, 9.4, 2.7, 2.2, 3.0, C.purple, C.gold);
    const asset = k.finish('namek_structure_main_gate', 'structure.main_gate', 'Gerbang Utama (Kerajaan Namek)', 'building', 'prop_static', {
      combatKind: 'unarmed',
      partParents: { gate: null, banner: 'gate' },
      bones: { gate: { parent: null, pivot: [0, 0, 0] }, banner: { parent: 'gate', pivot: [0, 9.4, 2.7] } },
      customAnimations: idleAnim([{ part: 'banner', amp: [0.07, 0, 0] }]),
      animations: [],
    });
    out['structure.main_gate'] = finishBuilding(asset, [27.6, 16.8, 7.0]);
    void OPEN_HALF; void OPEN_TOP;
  }

  return out;
}
