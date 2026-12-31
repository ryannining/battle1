/**
 * Kerajaan Doraemon — theme kit (V4 mesh).
 * Palette: Doraemon blue/white, red nose & collar, golden bell, cyan gadget glow.
 */
import { V4Kit, shade, mixHex, rng, polyRect, polyCircle, polyArch, polyStar, polyPolygon, type P, type Vec3 } from '../v4/kit.ts';

export const C = {
  blue: '#1e9be0',
  blueHi: '#55c4f4',
  blueLo: '#0f6aa8',
  navy: '#15476f',
  white: '#f6fbff',
  whiteLo: '#d3e4f1',
  red: '#e23a3a',
  redLo: '#a52121',
  bell: '#f3c63a',
  gold: '#e9b53a',
  goldHi: '#ffe07a',
  cyan: '#6fe4ff',
  cyanGlow: '#b8f6ff',
  ink: '#172838',
  wood: '#b07a45',
  woodLo: '#7a5230',
  woodHi: '#d7a067',
  stone: '#e2eaf2',
  stoneLo: '#a9bccd',
  stoneBlue: '#7ea6c4',
  roofBlue: '#2f6fb5',
  roofBlueLo: '#1d4d86',
  roofRed: '#c8523d',
  roofBrown: '#9a6a45',
  green: '#4fa756',
  greenLo: '#2f7a3e',
  greenHi: '#8fd68a',
  pink: '#f4a6c4',
  pinkHi: '#ffe1ef',
  orange: '#f08a2e',
  iron: '#56657a',
  ironLo: '#34414f',
  dark: '#1c2530',
  skin: '#ffffff',
  glassDark: '#3c6d70',
  glow: '#ffd66b',
};

export function anim(id: string, duration: number, loop: boolean, keyframes: P[]): P {
  return { id, duration, loop, frames: keyframes.length, keyframes };
}

/** Doraemon round head: blue shell, white face, red nose, whiskers, collar + golden bell. */
export function doraHead(
  k: V4Kit,
  part: string,
  cy: number,
  cz: number,
  s = 1,
  opts: { cap?: boolean; capColor?: string; armored?: boolean; goggle?: boolean; medic?: boolean; crown?: boolean; eyeGlow?: string } = {}
): void {
  const blue = C.blue, white = C.white;
  k.ell(part, 0, cy, cz, 0.31 * s, 0.29 * s, 0.30 * s, blue, { top: C.blueHi, bot: C.blueLo, radialSegs: 12, heightSegs: 8, roughness: 0.55 });
  // white face patch
  k.ell(part, 0, cy - 0.02 * s, cz + 0.115 * s, 0.262 * s, 0.222 * s, 0.20 * s, white, { top: '#ffffff', bot: C.whiteLo, radialSegs: 12, heightSegs: 7, roughness: 0.6 });
  // eyes
  for (const sx of [-1, 1]) {
    k.ell(part, sx * 0.095 * s, cy + 0.105 * s, cz + 0.255 * s, 0.072 * s, 0.092 * s, 0.05 * s, white, { top: '#ffffff', bot: C.whiteLo, radialSegs: 8, heightSegs: 5 });
    k.ell(part, sx * 0.085 * s, cy + 0.105 * s, cz + 0.30 * s, 0.03 * s, 0.045 * s, 0.025 * s, opts.eyeGlow ?? C.ink, { radialSegs: 6, heightSegs: 4 });
  }
  // red nose
  k.ell(part, 0, cy + 0.005 * s, cz + 0.325 * s, 0.052 * s, 0.05 * s, 0.05 * s, C.red, { top: '#ff6a6a', bot: C.redLo, radialSegs: 8, heightSegs: 5 });
  // whiskers (3 per side)
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const wy = cy - (0.02 + i * 0.055) * s;
      k.pbox(part, sx * (0.175 + i * 0.006) * s, wy, cz + 0.285 * s, 0.13 * s, 0.018 * s, 0.02 * s, C.ink, { rot: [0, 0, sx * (-0.12 + i * 0.12)] });
    }
  }
  // mouth
  k.pbox(part, 0, cy - 0.115 * s, cz + 0.31 * s, 0.11 * s, 0.022 * s, 0.02 * s, C.ink);
  // red collar + golden bell
  k.torus(part, 0, cy - 0.275 * s, cz, 0.205 * s, 0.042 * s, C.red, { rot: [0.08, 0, 0], roughness: 0.55 });
  k.ell(part, 0, cy - 0.30 * s, cz + 0.215 * s, 0.068 * s, 0.07 * s, 0.062 * s, C.bell, { top: C.goldHi, bot: C.gold, metalness: 0.55, roughness: 0.32, radialSegs: 8, heightSegs: 5 });
  k.pbox(part, 0, cy - 0.315 * s, cz + 0.272 * s, 0.075 * s, 0.018 * s, 0.02 * s, C.ink);

  if (opts.cap) {
    // round school/general cap
    k.ell(part, 0, cy + 0.20 * s, cz - 0.015 * s, 0.29 * s, 0.115 * s, 0.27 * s, opts.capColor ?? C.navy, { top: shade(opts.capColor ?? C.navy, 0.18), roughness: 0.6, radialSegs: 10, heightSegs: 5 });
    k.pbox(part, 0, cy + 0.15 * s, cz + 0.28 * s, 0.30 * s, 0.05 * s, 0.14 * s, C.white);
  }
  if (opts.medic) {
    k.ell(part, 0, cy + 0.19 * s, cz - 0.01 * s, 0.285 * s, 0.13 * s, 0.27 * s, C.white, { top: '#ffffff', bot: C.whiteLo, radialSegs: 10, heightSegs: 5 });
    k.pbox(part, 0, cy + 0.21 * s, cz + 0.235 * s, 0.11 * s, 0.035 * s, 0.05 * s, C.red);
    k.pbox(part, 0, cy + 0.21 * s, cz + 0.24 * s, 0.035 * s, 0.11 * s, 0.05 * s, C.red);
  }
  if (opts.crown) {
    k.polyLathe(part, 0, cz, [[0.24 * s, 0.0], [0.26 * s, 0.08 * s], [0.22 * s, 0.14 * s]], C.gold, { y0: cy + 0.20 * s, radialSegments: 10, metalness: 0.6, roughness: 0.3 });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      k.ell(part, Math.cos(a) * 0.21 * s, cy + 0.36 * s, cz + Math.sin(a) * 0.21 * s, 0.055 * s, 0.095 * s, 0.055 * s, C.goldHi, { metalness: 0.6, roughness: 0.28, radialSegs: 6, heightSegs: 4 });
    }
  }
  if (opts.armored) {
    // blue knight helmet shell + cheek guards + gold crest
    k.ell(part, 0, cy + 0.10 * s, cz - 0.02 * s, 0.335 * s, 0.25 * s, 0.32 * s, C.blueLo, { top: C.blue, bot: C.navy, roughness: 0.45, metalness: 0.25, radialSegs: 12, heightSegs: 6 });
    k.pbox(part, 0, cy + 0.20 * s, cz + 0.285 * s, 0.36 * s, 0.09 * s, 0.07 * s, C.gold, { metalness: 0.55 });
    for (const sx of [-1, 1]) {
      k.box(part, sx * 0.285 * s, cy - 0.06 * s, cz + 0.08 * s, 0.09 * s, 0.30 * s, 0.30 * s, C.blueLo, { roughness: 0.45, metalness: 0.25 });
    }
    // crest plume
    k.polySweep(part, polyCircle(0.05 * s, 6), [
      { x: 0, y: cy + 0.30 * s, z: cz + 0.16 * s, sx: 1.0, sy: 1.0 },
      { x: 0, y: cy + 0.40 * s, z: cz - 0.02 * s, sx: 1.4, sy: 1.2 },
      { x: 0, y: cy + 0.33 * s, z: cz - 0.22 * s, sx: 1.0, sy: 1.0 },
    ], C.bell, { smooth: true, subdivisions: 8, metalness: 0.35 });
  }
  if (opts.goggle) {
    for (const sx of [-1, 1]) {
      k.torus(part, sx * 0.105 * s, cy + 0.12 * s, cz + 0.30 * s, 0.075 * s, 0.022 * s, C.gold, { rot: [Math.PI / 2, 0, 0], metalness: 0.6, roughness: 0.35 });
      k.ell(part, sx * 0.105 * s, cy + 0.12 * s, cz + 0.295 * s, 0.062 * s, 0.062 * s, 0.035 * s, C.cyan, { glass: true, opacity: 0.75 });
    }
    k.pbox(part, 0, cy + 0.12 * s, cz + 0.30 * s, 0.06 * s, 0.03 * s, 0.03 * s, C.ironLo);
  }
}

/** Core Doraemon humanoid body (biped) with standard bone-part names. Returns nothing. */
export function doraHumanoid(k: V4Kit, o: { armor?: boolean; medic?: boolean; scale?: number } = {}): void {
  const a = o.armor ? C.blueLo : C.blue;
  const aTop = o.armor ? C.blue : C.blueHi;
  // legs
  for (const sx of [1, -1]) {
    const side = sx > 0 ? 'L' : 'R';
    const x = sx * 0.15;
    const legPart = `leg${side}`, shinPart = `shin${side}`;
    k.cylBetween(legPart, x, 0.88, 0, x + sx * 0.01, 0.46, 0.02, 0.105, 0.092, a, { top: aTop, bot: C.blueLo, radialSegments: 9, roughness: 0.55 });
    k.cylBetween(shinPart, x + sx * 0.01, 0.46, 0.02, x + sx * 0.01, 0.13, 0.03, 0.092, 0.086, a, { radialSegments: 9, roughness: 0.55 });
    k.ell(shinPart, x + sx * 0.01, 0.075, 0.10, 0.115, 0.075, 0.17, C.white, { top: '#ffffff', bot: C.whiteLo, radialSegs: 9, heightSegs: 5 });
  }
  // torso + white belly + pocket
  k.ell('torso', 0, 1.24, 0, 0.30, 0.30, 0.25, a, { top: aTop, bot: C.blueLo, radialSegs: 12, heightSegs: 7, roughness: 0.55 });
  k.ell('torso', 0, 1.20, 0.175, 0.205, 0.215, 0.115, C.white, { top: '#ffffff', bot: C.whiteLo, radialSegs: 10, heightSegs: 6 });
  k.pbox('torso', 0, 1.13, 0.285, 0.24, 0.018, 0.025, C.stoneBlue);
  k.torus('torso', 0, 1.44, 0, 0.205, 0.042, C.red, { roughness: 0.55 });
  k.ell('torso', 0, 1.415, 0.215, 0.068, 0.07, 0.062, C.bell, { top: C.goldHi, bot: C.gold, metalness: 0.55, roughness: 0.32, radialSegs: 8, heightSegs: 5 });
  // arms
  for (const sx of [1, -1]) {
    const side = sx > 0 ? 'L' : 'R';
    k.cylBetween(`arm${side}`, sx * 0.29, 1.40, 0, sx * 0.42, 1.14, 0.04, 0.10, 0.085, a, { top: aTop, bot: C.blueLo, radialSegments: 9, roughness: 0.55 });
    k.cylBetween(`forearm${side}`, sx * 0.42, 1.14, 0.04, sx * 0.44, 0.93, 0.15, 0.085, 0.08, a, { radialSegments: 9, roughness: 0.55 });
    k.ell(`forearm${side}`, sx * 0.44, 0.92, 0.16, 0.095, 0.095, 0.095, C.white, { top: '#ffffff', bot: C.whiteLo, radialSegs: 8, heightSegs: 5 });
    if (o.armor) {
      k.ell(`arm${side}`, sx * 0.34, 1.41, 0, 0.15, 0.10, 0.14, C.blue, { top: C.blueHi, bot: C.blueLo, radialSegs: 8, heightSegs: 5, roughness: 0.45, metalness: 0.25 });
      k.ell(`forearm${side}`, sx * 0.43, 1.04, 0.09, 0.095, 0.13, 0.10, C.blueLo, { radialSegs: 8, heightSegs: 5, roughness: 0.45, metalness: 0.25 });
    }
  }
  // red tail ball on back
  k.ell('pelvis', 0, 1.02, -0.28, 0.07, 0.07, 0.07, C.red, { top: '#ff6a6a', bot: C.redLo, radialSegs: 7, heightSegs: 4 });
  // head
  doraHead(k, 'head', 1.70, 0.02, 1, { armored: o.armor, medic: o.medic });
}

export const BIPED_BONES = (o: { weaponPivot?: Vec3; shieldPivot?: Vec3 } = {}): P => ({
  pelvis: { parent: null, pivot: [0, 0.88, 0] },
  torso: { parent: 'pelvis', pivot: [0, 1.02, 0] },
  head: { parent: 'torso', pivot: [0, 1.44, 0] },
  armL: { parent: 'torso', pivot: [0.29, 1.40, 0] },
  forearmL: { parent: 'armL', pivot: [0.42, 1.14, 0.04] },
  armR: { parent: 'torso', pivot: [-0.29, 1.40, 0] },
  forearmR: { parent: 'armR', pivot: [-0.42, 1.14, 0.04] },
  weaponR: { parent: 'forearmR', pivot: o.weaponPivot ?? [-0.44, 0.92, 0.16] },
  shieldL: { parent: 'forearmL', pivot: o.shieldPivot ?? [0.44, 0.92, 0.16] },
  legL: { parent: 'pelvis', pivot: [0.15, 0.88, 0] },
  shinL: { parent: 'legL', pivot: [0.15, 0.46, 0.02] },
  legR: { parent: 'pelvis', pivot: [-0.15, 0.88, 0] },
  shinR: { parent: 'legR', pivot: [-0.15, 0.46, 0.02] },
});

export const BIPED_PARENTS: P = {
  pelvis: null,
  torso: 'pelvis',
  head: 'torso',
  armL: 'torso',
  forearmL: 'armL',
  shieldL: 'forearmL',
  armR: 'torso',
  forearmR: 'armR',
  weaponR: 'forearmR',
  legL: 'pelvis',
  shinL: 'legL',
  legR: 'pelvis',
  shinR: 'legR',
};

// ---------- weapons ----------

/** Sword: blade thin in X, tall in Y, extends +Z from hand. */
export function sword(k: V4Kit, hx: number, hy: number, hz: number, len = 0.92): void {
  k.cylBetween('weaponR', hx, hy, hz - 0.16, hx, hy, hz + 0.10, 0.05, 0.05, C.woodLo, { radialSegments: 7 });
  k.ell('weaponR', hx, hy, hz - 0.18, 0.07, 0.07, 0.05, C.gold, { metalness: 0.6, roughness: 0.3, radialSegs: 7, heightSegs: 4 });
  k.box('weaponR', hx, hy, hz + 0.14, 0.09, 0.34, 0.07, C.gold, { metalness: 0.65, roughness: 0.3 });
  k.box('weaponR', hx, hy, hz + 0.14 + len * 0.5, 0.05, 0.16, len, C.white, { top: '#ffffff', bot: C.stoneBlue, metalness: 0.55, roughness: 0.25, texture: undefined });
  k.polySweep('weaponR', polyRect(0.05, 0.16, 0.01), [
    { x: hx, y: hy, z: hz + 0.14 + len, sx: 1.0, sy: 1.0 },
    { x: hx, y: hy, z: hz + 0.14 + len + 0.22, sx: 0.08, sy: 0.08 },
  ], C.cyanGlow, { metalness: 0.5, roughness: 0.25, emissive: true, emissiveIntensity: 0.6 });
}

/** Round Doraemon shield with bell boss, faces +Z. */
export function roundShield(k: V4Kit, x: number, y: number, z: number, r = 0.34): void {
  k.cylBetween('shieldL', x, y, z, x, y, z + 0.09, r, r, C.blue, { top: C.blueHi, bot: C.blueLo, radialSegments: 14, roughness: 0.5, texture: 'metal_panel' });
  k.torus('shieldL', x, y, z + 0.10, r * 0.82, 0.045, C.white, { rot: [Math.PI / 2, 0, 0], roughness: 0.5 });
  k.ell('shieldL', x, y, z + 0.12, r * 0.42, r * 0.42, 0.075, C.gold, { top: C.goldHi, bot: C.gold, metalness: 0.6, roughness: 0.3, radialSegs: 10, heightSegs: 5 });
  k.ell('shieldL', x, y, z + 0.16, r * 0.22, r * 0.22, 0.05, C.white, { radialSegs: 8, heightSegs: 4 });
}

/** Spear / lance held in right hand: shaft from near ground up-forward. */
export function spear(k: V4Kit, hx: number, hy: number, hz: number, opts: { yLo?: number; yHi?: number; zTip?: number; head?: boolean; banner?: boolean } = {}): void {
  const yLo = opts.yLo ?? 0.16, yHi = opts.yHi ?? 1.84, zTip = opts.zTip ?? 0.42;
  k.cylBetween('weaponR', hx, yLo, hz - 0.02, hx, yHi, zTip, 0.045, 0.042, C.wood, { radialSegments: 7, roughness: 0.7 });
  if (opts.head !== false) {
    k.polySweep('weaponR', polyStar(0.09, 0.04, 4), [
      { x: hx, y: yHi + 0.02, z: zTip, sx: 0.55, sy: 1.9 },
      { x: hx, y: yHi + 0.24, z: zTip + 0.10, sx: 1.1, sy: 1.6 },
      { x: hx, y: yHi + 0.36, z: zTip + 0.16, sx: 0.05, sy: 0.05 },
    ], C.white, { metalness: 0.6, roughness: 0.25 });
    k.torus('weaponR', hx, yHi, zTip, 0.075, 0.035, C.gold, { metalness: 0.6, roughness: 0.3 });
  }
  if (opts.banner) {
    k.pbox('weaponR', hx + 0.17, yHi - 0.32, zTip - 0.05, 0.30, 0.42, 0.035, C.blue);
    k.pbox('weaponR', hx + 0.17, yHi - 0.28, zTip - 0.03, 0.12, 0.12, 0.04, C.bell);
  }
}

/** Overhead hammer: handle toward +Z, head oriented vertically along Y. */
export function hammer(k: V4Kit, hx: number, hy: number, hz: number): void {
  k.cylBetween('weaponR', hx, hy, hz - 0.14, hx, hy + 0.06, hz + 0.72, 0.055, 0.05, C.woodLo, { radialSegments: 8 });
  k.cyl('weaponR', hx, hy + 0.08, hz + 0.82, 0.20, 0.20, 0.42, C.blue, { top: C.blueHi, bot: C.blueLo, radialSegments: 12, roughness: 0.42, metalness: 0.3, texture: 'metal_panel' });
  // shift cylinder: cyl is vertical y0. Need centered at hy+~0.1: rebuild via polyLathe-like? use cylBetween between y points
  k.cylBetween('weaponR', hx, hy - 0.14, hz + 0.82, hx, hy + 0.28, hz + 0.82, 0.20, 0.20, C.blue, { top: C.blueHi, bot: C.blueLo, radialSegments: 12, roughness: 0.42, metalness: 0.3 });
  k.cylBetween('weaponR', hx, hy - 0.18, hz + 0.82, hx, hy - 0.12, hz + 0.82, 0.215, 0.215, C.gold, { radialSegments: 12, metalness: 0.6, roughness: 0.3 });
  k.cylBetween('weaponR', hx, hy + 0.26, hz + 0.82, hx, hy + 0.32, hz + 0.82, 0.215, 0.215, C.gold, { radialSegments: 12, metalness: 0.6, roughness: 0.3 });
  k.ell('weaponR', hx, hy - 0.08, hz + 0.82, 0.07, 0.07, 0.22, C.white, { radialSegs: 8, heightSegs: 5 });
}

/** Vertical bow in left hand (shieldL part), arc bulges +Z. */
export function bow(k: V4Kit, x: number, y: number, z: number, h = 1.0): void {
  const pts: Array<{ x: number; y: number; z: number; sx: number; sy: number }> = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    const yy = y - h / 2 + t * h;
    const zz = z + Math.sin(t * Math.PI) * 0.30;
    const sc = 0.75 + Math.sin(t * Math.PI) * 0.45;
    pts.push({ x, y: yy, z: zz, sx: sc, sy: sc });
  }
  k.polySweep('shieldL', polyRect(0.055, 0.055, 0.01), pts, C.blue, { smooth: true, subdivisions: 12, roughness: 0.5 });
  k.polySweep('shieldL', polyRect(0.04, 0.04, 0.01), pts.map((p) => ({ ...p, z: p.z - 0.18 })), C.gold, { smooth: true, subdivisions: 12, roughness: 0.4, metalness: 0.5 });
  k.cylBetween('shieldL', x, y - h / 2, z, x, y + h / 2, z, 0.036, 0.036, C.white, { radialSegments: 5 });
  k.ell('shieldL', x, y, z + 0.22, 0.075, 0.09, 0.09, C.gold, { metalness: 0.6, roughness: 0.35, radialSegs: 8, heightSegs: 5 });
}

/** Rifle / launcher held at right hand, pointing +Z. */
export function rifle(k: V4Kit, hx: number, hy: number, hz: number, opts: { kind?: 'rifle' | 'flame' | 'cannon'; scale?: number } = {}): void {
  const s = opts.scale ?? 1;
  const kind = opts.kind ?? 'rifle';
  const body = kind === 'flame' ? C.orange : kind === 'cannon' ? C.blue : C.blueLo;
  const accent = kind === 'flame' ? C.bell : kind === 'cannon' ? C.white : C.gold;
  // stock + body
  k.box('weaponR', hx, hy, hz - 0.06, 0.13 * s, 0.17 * s, 0.52 * s, body, { top: shade(body, 0.15), metalness: 0.3, roughness: 0.5, texture: 'metal_panel' });
  k.box('weaponR', hx, hy + 0.02 * s, hz + 0.32 * s, 0.12 * s, 0.15 * s, 0.52 * s, accent, { metalness: 0.45, roughness: 0.4 });
  // grip + foregrip
  k.box('weaponR', hx, hy - 0.16 * s, hz - 0.08 * s, 0.09 * s, 0.22 * s, 0.12 * s, C.woodLo);
  // barrel
  k.cylBetween('weaponR', hx, hy + 0.02 * s, hz + 0.56 * s, hx, hy + 0.02 * s, hz + 1.20 * s, 0.065 * s, 0.055 * s, kind === 'cannon' ? C.white : C.iron, { radialSegments: 10, metalness: 0.55, roughness: 0.35 });
  // muzzle ring
  k.cylBetween('weaponR', hx, hy + 0.02 * s, hz + 1.16 * s, hx, hy + 0.02 * s, hz + 1.26 * s, 0.09 * s, 0.08 * s, accent, { radialSegments: 10, metalness: 0.55, roughness: 0.32 });
  if (kind === 'rifle') {
    k.cylBetween('weaponR', hx, hy + 0.165 * s, hz + 0.08 * s, hx, hy + 0.165 * s, hz + 0.44 * s, 0.05 * s, 0.05 * s, C.ink, { radialSegments: 8 });
    k.ell('weaponR', hx, hy + 0.165 * s, hz + 0.46 * s, 0.065 * s, 0.065 * s, 0.03 * s, C.cyan, { emissive: true, emissiveIntensity: 0.8 });
    k.box('weaponR', hx, hy - 0.10 * s, hz + 0.30 * s, 0.10 * s, 0.18 * s, 0.18 * s, C.bell, { metalness: 0.5 });
  } else if (kind === 'flame') {
    // twin fuel tanks on the weapon
    for (const sx of [-0.11, 0.11]) {
      k.cylBetween('weaponR', hx + sx * s, hy - 0.06 * s, hz + 0.0, hx + sx * s, hy - 0.06 * s, hz + 0.48 * s, 0.075 * s, 0.075 * s, C.red, { top: '#ff6a6a', bot: C.redLo, radialSegments: 9, metalness: 0.3 });
    }
    k.ell('weaponR', hx, hy + 0.02 * s, hz + 1.28 * s, 0.075 * s, 0.075 * s, 0.075 * s, C.cyanGlow, { emissive: true, emissiveIntensity: 1.2 });
  } else {
    // air-cannon cyan coils
    for (let i = 0; i < 3; i++) {
      k.torus('weaponR', hx, hy + 0.02 * s, hz + 0.68 * s + i * 0.16 * s, 0.13 * s, 0.035 * s, C.cyan, { rot: [Math.PI / 2, 0, 0], emissive: true, emissiveIntensity: 1.0 });
    }
  }
  // muzzle flash / muzzle cap part (hidden except attack firing frame)
  k.ell('muzzleFlash', hx, hy + 0.02 * s, hz + 1.31 * s, 0.075 * s, 0.075 * s, 0.10 * s, kind === 'flame' ? C.orange : C.cyan, { emissive: true, emissiveIntensity: 1.6 });
}

/** Medic staff with golden orb, held upright-forward in right hand. */
export function medicStaff(k: V4Kit, hx: number, hy: number, hz: number): void {
  k.cylBetween('weaponR', hx, 0.12, hz + 0.06, hx, 1.74, hz + 0.28, 0.042, 0.04, C.wood, { radialSegments: 7 });
  k.torus('weaponR', hx, 1.78, hz + 0.30, 0.115, 0.04, C.gold, { metalness: 0.6, roughness: 0.3 });
  k.ell('weaponR', hx, 1.78, hz + 0.30, 0.10, 0.10, 0.10, C.cyanGlow, { emissive: true, emissiveIntensity: 1.4, radialSegs: 10, heightSegs: 6 });
  k.ell('weaponR', hx, 1.78, hz + 0.30, 0.065, 0.065, 0.065, C.bell, { emissive: false, metalness: 0.4 });
}

/** Standard rest keyframes (4 frames, loop). */
export function restKit(overrides: Record<string, number[]> = {}): P[] {
  const base = (ph: number): Record<string, number[]> => {
    const b = Math.sin(ph) * 0.03;
    return {
      torso: [0.02 + b, 0, 0],
      head: [-0.02 - b, 0, 0],
      armL: [-0.06, 0, 0.07],
      forearmL: [-0.12, 0, 0],
      armR: [-0.06, 0, -0.07],
      forearmR: [-0.12, 0, 0],
      legL: [0, 0, 0],
      shinL: [0, 0, 0],
      legR: [0, 0, 0],
      shinR: [0, 0, 0],
    };
  };
  const ts = [0, 0.33, 0.67, 1.0];
  return ts.map((t, i) => {
    const p = { ...base((i / 3) * Math.PI * 2), ...overrides };
    return { t, rootPos: [0, Math.sin((i / 3) * Math.PI * 2) * 0.012, 0], parts: p };
  });
}

/** Standard walk keyframes (4 frames, loop): frame 1 opposite frame 3. */
export function moveKit(overrides: Record<string, number[]> = {}): P[] {
  const A: Record<string, number[]> = {
    torso: [0.10, 0.10, 0],
    head: [-0.08, -0.08, 0],
    legL: [-0.52, 0, 0], shinL: [0.28, 0, 0],
    legR: [0.46, 0, 0], shinR: [0.34, 0, 0],
    armL: [0.38, 0, 0.08], forearmL: [-0.30, 0, 0],
    armR: [-0.40, 0, -0.08], forearmR: [-0.34, 0, 0],
  };
  const B: Record<string, number[]> = {
    torso: [0.10, -0.10, 0],
    head: [-0.08, 0.08, 0],
    legL: [0.46, 0, 0], shinL: [0.34, 0, 0],
    legR: [-0.52, 0, 0], shinR: [0.28, 0, 0],
    armL: [-0.40, 0, 0.08], forearmL: [-0.34, 0, 0],
    armR: [0.38, 0, -0.08], forearmR: [-0.30, 0, 0],
  };
  const P1: Record<string, number[]> = {
    torso: [0.12, 0, 0], head: [-0.10, 0, 0],
    legL: [-0.08, 0, 0], shinL: [0.22, 0, 0],
    legR: [0.10, 0, 0], shinR: [0.30, 0, 0],
    armL: [0.05, 0, 0.08], forearmL: [-0.28, 0, 0],
    armR: [-0.05, 0, -0.08], forearmR: [-0.28, 0, 0],
  };
  const phases = [A, P1, B, P1];
  const ts = [0, 0.33, 0.67, 1.0];
  const ys = [0, 0.045, 0, 0.045];
  return ts.map((t, i) => ({
    t,
    rootPos: [0, ys[i], 0],
    parts: { ...phases[i], ...overrides },
  }));
}

/** Standard death keyframes (3 frames, loop false): thrown onto back. */
export function deathKit(overrides: Record<string, number[]> = {}): P[] {
  const mk = (t: number, rootPos: number[], p: Record<string, number[]>): P => ({ t, rootPos, parts: { ...p, ...overrides } });
  return [
    mk(0, [0, 0, 0], {
      pelvis: [0, 0, 0], torso: [0, 0, 0], head: [0, 0, 0],
      armL: [0, 0, 0], forearmL: [0, 0, 0], armR: [0, 0, 0], forearmR: [0, 0, 0],
      legL: [0, 0, 0], shinL: [0, 0, 0], legR: [0, 0, 0], shinR: [0, 0, 0],
    }),
    mk(0.5, [0, -0.26, -0.14], {
      pelvis: [-0.55, 0, 0.12], torso: [-0.40, 0.18, 0.14], head: [-0.30, -0.15, -0.18],
      armL: [-0.85, 0, 0.55], forearmL: [-0.30, 0, 0], armR: [-0.60, 0, -0.55], forearmR: [-0.30, 0, 0],
      legL: [0.38, 0, 0], shinL: [0.42, 0, 0], legR: [0.22, 0, 0], shinR: [0.32, 0, 0],
    }),
    mk(1.0, [0, -0.86, -0.30], {
      pelvis: [-1.52, 0, 0.06], torso: [-0.08, 0.05, 0.04], head: [-0.05, 0.22, -0.14],
      armL: [-0.12, 0, 1.0], forearmL: [-0.10, 0, 0], armR: [-0.10, 0, -0.92], forearmR: [-0.10, 0, 0],
      legL: [0.10, 0, 0.16], shinL: [0.12, 0, 0], legR: [0.05, 0, -0.14], shinR: [0.08, 0, 0],
    }),
  ];
}

export { shade, mixHex, polyRect, polyCircle, polyArch, polyStar, polyPolygon, rng };
