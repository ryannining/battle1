/** Humanoid body, helmets, shields and weapon builders for Kerajaan Steampunk. */
import { SP, type SteamKit } from './kit.ts';
import type { V3 } from './anim.ts';
import { polyArch, polyCircle } from '../v4/kit.ts';

export type HelmetKind = 'knight' | 'goggles' | 'brim' | 'tophat' | 'engineer' | 'mech';
export interface HOpts {
  b?: number;
  armor?: string;
  cloth?: string;
  leather?: string;
  metal?: string;
  helmet: HelmetKind;
  backpack?: 'boiler' | 'coil' | 'tank' | 'medic' | 'none';
  coat?: string | false;
  glow?: string;
}

export interface Joints {
  b: number;
  handR: V3;
  handL: V3;
  topY: number;
}

export function addHumanoid(k: SteamKit, o: HOpts): Joints {
  const b = o.b ?? 1;
  const armor = o.armor ?? SP.brass;
  const cloth = o.cloth ?? SP.clothOlive;
  const leather = o.leather ?? SP.leather;
  const metal = o.metal ?? SP.ironHi;
  const glow = o.glow ?? SP.cyan;
  const hx = 0.362 * b, lx = 0.12 * b;

  // ---- pelvis & coat
  k.ell('pelvis', 0, 0.97, 0, 0.175 * b, 0.10, 0.125, leather, { radialSegs: 10, heightSegs: 6 });
  k.box('pelvis', 0, 1.03, 0, 0.37 * b, 0.08, 0.27, SP.leatherLo, { bevel: 0.025 });
  k.gear('pelvis', 0, 1.03, 0.145, 0.075, 8, 0.045, SP.brassHi, 'z');
  if (o.coat) {
    k.taper('pelvis', 0, 0.69, -0.03, 0.48 * b, 0.38, 0.34 * b, 0.27, 0.36, o.coat, { roughness: 0.86, metalness: 0.04 });
    k.pbox('pelvis', 0, 0.84, 0.165, 0.05, 0.3, 0.03, SP.brassLo);
  }

  // ---- torso
  k.taper('torso', 0, 1.02, 0, 0.34 * b, 0.23, 0.43 * b, 0.28, 0.52, armor, { roughness: 0.48, metalness: 0.4 });
  k.box('torso', 0, 1.35, 0.135, 0.31 * b, 0.27, 0.075, metal, { bevel: 0.03, metalness: 0.45, roughness: 0.45 });
  k.box('torso', 0, 1.21, 0.15, 0.34 * b, 0.06, 0.065, SP.brassLo, { bevel: 0.02, metalness: 0.55 });
  for (const yy of [1.27, 1.44]) k.rivetsZ('torso', -0.11 * b, 0.11 * b, yy, 0.185, 4, SP.brassHi, 0.024);
  k.gear('torso', 0, 1.35, 0.185, 0.082, 9, 0.045, SP.brassHi, 'z');
  k.torus('torso', 0, 1.545, 0, 0.175 * b, 0.045, leather, { roughness: 0.8 });
  // belt pouches
  for (const sx of [-1, 1]) k.box('torso', sx * 0.19 * b, 0.96, 0.08, 0.11, 0.14, 0.1, SP.leatherLo, { bevel: 0.03 });

  // ---- head
  k.cyl('head', 0, 1.52, -0.01, 0.085, 0.08, 0.13, SP.leatherLo, { radialSegments: 8 });
  let topY = 1.98;
  if (o.helmet === 'knight') {
    k.polyLathe('head', 0, 0, [[0.19, 0], [0.235, 0.07], [0.245, 0.19], [0.21, 0.31], [0.105, 0.39], [0.035, 0.43]], armor, { y0: 1.62, radialSegments: 12, metalness: 0.48, roughness: 0.4 });
    k.box('head', 0, 1.80, 0.185, 0.34, 0.075, 0.07, SP.ironLo, { bevel: 0.02 });
    for (const sx of [-1, 1]) {
      k.ell('head', sx * 0.075, 1.805, 0.226, 0.038, 0.024, 0.022, glow, { emissive: true, emissiveIntensity: 1.8, radialSegs: 6, heightSegs: 4 });
      k.box('head', sx * 0.175, 1.70, 0.08, 0.06, 0.2, 0.2, armor, { bevel: 0.025, metalness: 0.45 });
      k.gear('head', sx * 0.235, 1.83, 0, 0.075, 8, 0.045, SP.brassHi, 'x');
    }
    k.box('head', 0, 2.045, -0.02, 0.055, 0.09, 0.36, SP.brassHi, { bevel: 0.02, metalness: 0.6 });
    topY = 2.09;
  } else if (o.helmet === 'goggles') {
    k.ell('head', 0, 1.80, 0.0, 0.175, 0.17, 0.175, leather, { radialSegs: 10, heightSegs: 6 });
    k.box('head', 0, 1.72, 0.07, 0.22, 0.15, 0.2, SP.canvasLo, { bevel: 0.035 });
    k.box('head', 0, 1.72, 0.175, 0.13, 0.05, 0.06, SP.iron, { bevel: 0.015 });
    for (const sx of [-1, 1]) {
      k.cylBetween('head', sx * 0.078, 1.83, 0.13, sx * 0.078, 1.83, 0.225, 0.062, 0.062, SP.brass, { radialSegments: 10, metalness: 0.6, roughness: 0.38 });
      k.ell('head', sx * 0.078, 1.83, 0.228, 0.046, 0.046, 0.025, glow, { emissive: true, emissiveIntensity: 1.8, radialSegs: 8, heightSegs: 4 });
    }
    k.box('head', 0, 1.83, 0.10, 0.34, 0.045, 0.05, SP.leatherLo, { bevel: 0.015 });
    k.gear('head', 0, 1.975, 0.0, 0.07, 8, 0.05, SP.brassHi, 'y');
    topY = 2.04;
  } else if (o.helmet === 'brim') {
    k.ell('head', 0, 1.78, 0.01, 0.16, 0.17, 0.155, SP.leatherHi, { radialSegs: 10, heightSegs: 6 });
    for (const sx of [-1, 1]) k.ell('head', sx * 0.065, 1.80, 0.148, 0.03, 0.03, 0.025, glow, { emissive: true, emissiveIntensity: 1.6, radialSegs: 6, heightSegs: 4 });
    k.box('head', 0, 1.71, 0.13, 0.15, 0.055, 0.08, SP.leatherLo, { bevel: 0.02 });
    k.cyl('head', 0, 1.875, 0, 0.345, 0.345, 0.045, SP.leatherLo, { radialSegments: 14 });
    k.cyl('head', 0, 1.91, 0, 0.19, 0.165, 0.19, SP.leather, { radialSegments: 12 });
    k.cyl('head', 0, 1.92, 0, 0.196, 0.192, 0.075, SP.brassLo, { radialSegments: 12, metalness: 0.55 });
    k.gear('head', 0, 1.955, 0.195, 0.05, 8, 0.035, SP.brassHi, 'z');
    k.box('head', 0, 1.6, 0.07, 0.3, 0.1, 0.26, SP.clothRed, { bevel: 0.035 });
    topY = 2.10;
  } else if (o.helmet === 'tophat') {
    k.ell('head', 0, 1.79, 0.01, 0.16, 0.17, 0.155, SP.leather, { radialSegs: 10, heightSegs: 6 });
    k.cylBetween('head', 0, 1.76, 0.14, 0, 1.72, 0.38, 0.09, 0.04, SP.brassLo, { radialSegments: 8, metalness: 0.55 });
    for (const sx of [-1, 1]) k.ell('head', sx * 0.078, 1.85, 0.155, 0.05, 0.05, 0.035, SP.heal, { emissive: true, emissiveIntensity: 1.8, radialSegs: 8, heightSegs: 4 });
    k.cyl('head', 0, 1.885, 0, 0.30, 0.30, 0.045, SP.leatherLo, { radialSegments: 14 });
    k.cyl('head', 0, 1.925, 0, 0.19, 0.175, 0.275, SP.leatherLo, { radialSegments: 12 });
    k.cyl('head', 0, 1.945, 0, 0.196, 0.194, 0.075, SP.clothTeal, { radialSegments: 12, roughness: 0.7 });
    k.gear('head', 0, 1.985, 0.198, 0.055, 8, 0.04, SP.brassHi, 'z');
    topY = 2.20;
  } else if (o.helmet === 'engineer') {
    k.polyLathe('head', 0, 0, [[0.19, 0], [0.23, 0.07], [0.22, 0.19], [0.12, 0.29], [0.04, 0.33]], armor, { y0: 1.64, radialSegments: 12, metalness: 0.5, roughness: 0.4 });
    k.box('head', 0, 1.79, 0.18, 0.33, 0.07, 0.08, SP.ironLo, { bevel: 0.02 });
    for (const sx of [-1, 1]) {
      k.cylBetween('head', sx * 0.075, 1.82, 0.15, sx * 0.075, 1.82, 0.235, 0.058, 0.058, SP.brassHi, { radialSegments: 10, metalness: 0.62 });
      k.ell('head', sx * 0.075, 1.82, 0.238, 0.042, 0.042, 0.024, glow, { emissive: true, emissiveIntensity: 1.8, radialSegs: 8, heightSegs: 4 });
      k.gear('head', sx * 0.225, 1.82, 0, 0.065, 8, 0.04, SP.brassHi, 'x');
    }
    k.cylBetween('head', 0.0, 1.99, 0.03, 0.0, 1.98, 0.18, 0.065, 0.055, SP.brassLo, { radialSegments: 8, metalness: 0.6 });
    k.ell('head', 0.0, 1.98, 0.19, 0.052, 0.052, 0.03, SP.glow, { emissive: true, emissiveIntensity: 2.0, radialSegs: 8, heightSegs: 4 });
    topY = 2.04;
  } else {
    // mech
    k.polyLathe('head', 0, 0, [[0.22, 0], [0.28, 0.1], [0.27, 0.28], [0.16, 0.4], [0.05, 0.44]], armor, { y0: 1.58, radialSegments: 12, metalness: 0.5, roughness: 0.42 });
    k.cyl('head', 0, 1.69, 0, 0.288, 0.288, 0.085, SP.iron, { radialSegments: 12, metalness: 0.5 });
    k.box('head', 0, 1.83, 0.225, 0.36, 0.12, 0.09, SP.ironLo, { bevel: 0.025 });
    for (const sx of [-1, 1]) k.box('head', sx * 0.095, 1.83, 0.275, 0.065, 0.058, 0.03, glow, { emissive: true, emissiveIntensity: 2.0, bevel: 0.01 });
    k.box('head', 0, 1.68, 0.18, 0.3, 0.12, 0.14, SP.brassLo, { bevel: 0.03, metalness: 0.55 });
    k.cyl('head', 0.2, 1.95, -0.08, 0.06, 0.05, 0.2, SP.ironHi, { radialSegments: 8, metalness: 0.55 });
    k.polySweep('head', [[-0.04, -0.04], [0.04, -0.04], [0.04, 0.04], [-0.04, 0.04]], [
      { x: 0, y: 1.98, z: -0.02, sx: 1.0, sy: 1.0 }, { x: 0, y: 2.04, z: -0.02, sx: 0.72, sy: 0.72 }, { x: 0, y: 2.09, z: -0.02, sx: 0.5, sy: 0.5 },
    ], SP.brassHi, { metalness: 0.6, roughness: 0.4, smooth: true, subdivisions: 5 });
    topY = 2.11;
  }

  // ---- arms & legs
  for (const side of [1, -1] as const) {
    const arm = side > 0 ? 'armL' : 'armR';
    const fore = side > 0 ? 'forearmL' : 'forearmR';
    const sx = side * 0.27 * b;
    k.cylBetween(arm, sx, 1.48, 0, side * 0.345 * b, 1.25, 0.06, 0.085 * b, 0.072 * b, cloth, { radialSegments: 8, roughness: 0.8 });
    k.ell(arm, side * 0.30 * b, 1.50, 0, 0.135 * b, 0.1, 0.148, armor, { radialSegs: 8, heightSegs: 5, metalness: 0.48, roughness: 0.42 });
    k.ell(arm, side * 0.315 * b, 1.535, 0.01, 0.06, 0.045, 0.07, SP.brassHi, { radialSegs: 6, heightSegs: 4, metalness: 0.62 });
    k.cylBetween(fore, side * 0.345 * b, 1.25, 0.06, side * hx, 1.04, 0.24, 0.078 * b, 0.066 * b, leather, { radialSegments: 8 });
    k.cylBetween(fore, side * 0.352 * b, 1.21, 0.09, side * hx, 1.075, 0.21, 0.086 * b, 0.076 * b, armor, { radialSegments: 8, metalness: 0.5, roughness: 0.42 });
    k.ell(fore, side * hx, 1.02, 0.27, 0.074, 0.076, 0.076, SP.leatherLo, { radialSegs: 8, heightSegs: 5 });

    const leg = side > 0 ? 'legL' : 'legR';
    const shin = side > 0 ? 'shinL' : 'shinR';
    const x = side * lx;
    k.cylBetween(leg, x, 0.95, 0, x * 1.06, 0.5, 0.02, 0.105 * b, 0.088 * b, cloth, { radialSegments: 8, roughness: 0.82 });
    if (o.coat) k.box(leg, x, 0.79, 0.01, 0.16 * b, 0.26, 0.2, SP.leatherLo, { bevel: 0.03 });
    k.cylBetween(shin, x * 1.06, 0.5, 0.02, x * 1.06, 0.11, 0, 0.088 * b, 0.074 * b, metal, { radialSegments: 8, metalness: 0.4 });
    k.taper(shin, x * 1.06, 0.22, 0.055, 0.17 * b, 0.16, 0.14 * b, 0.12, 0.27, armor, { roughness: 0.46, metalness: 0.38 });
    k.box(shin, x * 1.06, 0.06, 0.075, 0.19 * b, 0.12, 0.35, SP.iron, { bevel: 0.035, metalness: 0.35 });
    k.ell(shin, x * 1.06, 0.075, 0.235, 0.085 * b, 0.065, 0.075, armor, { radialSegs: 8, heightSegs: 4, metalness: 0.5 });
  }

  // ---- backpack
  if (o.backpack === 'boiler') {
    k.cyl('backpack', 0, 1.08, -0.275, 0.155, 0.155, 0.4, SP.copper, { radialSegments: 12, metalness: 0.5, roughness: 0.45 });
    k.ell('backpack', 0, 1.48, -0.275, 0.15, 0.075, 0.15, SP.copperHi, { radialSegs: 10, heightSegs: 5, metalness: 0.5 });
    for (const yy of [1.2, 1.4]) k.torus('backpack', 0, yy, -0.275, 0.16, 0.035, SP.brassLo, { metalness: 0.6 });
    k.pipe('backpack', [[0.08, 1.5, -0.3], [0.11, 1.72, -0.36], [0.13, 1.84, -0.42]], 0.05, SP.brass, { metalness: 0.6 });
    k.smoke('backpack', 0.13, 1.9, -0.43, 0.08, 2);
  } else if (o.backpack === 'coil') {
    k.box('backpack', 0, 1.22, -0.275, 0.34, 0.3, 0.22, SP.iron, { bevel: 0.035, metalness: 0.45 });
    k.box('backpack', 0, 1.22, -0.39, 0.24, 0.18, 0.05, SP.brassLo, { bevel: 0.02, metalness: 0.55 });
    for (const [yy, rr] of [[1.44, 0.14], [1.56, 0.115], [1.68, 0.09]] as const) k.torus('backpack', 0, yy, -0.275, rr, 0.035, SP.copper, { metalness: 0.65, roughness: 0.38 });
    k.ell('backpack', 0, 1.83, -0.275, 0.115, 0.115, 0.115, SP.cyan, { emissive: true, emissiveIntensity: 2.0, radialSegs: 10, heightSegs: 6 });
    k.cyl('backpack', 0, 1.92, -0.275, 0.025, 0.02, 0.09, SP.brassHi, { radialSegments: 6 });
  } else if (o.backpack === 'tank') {
    for (const sx of [-1, 1]) {
      k.cyl('backpack', sx * 0.095, 1.1, -0.275, 0.095, 0.095, 0.4, sx > 0 ? SP.copper : SP.brassLo, { radialSegments: 12, metalness: 0.52, roughness: 0.44 });
      k.ell('backpack', sx * 0.095, 1.5, -0.275, 0.09, 0.05, 0.09, SP.copperHi, { radialSegs: 8, heightSegs: 4, metalness: 0.52 });
      k.cyl('backpack', sx * 0.095, 1.52, -0.275, 0.04, 0.04, 0.08, SP.brassHi, { radialSegments: 8, metalness: 0.6 });
    }
    k.pbox('backpack', 0, 1.3, -0.275, 0.42, 0.06, 0.21, SP.brassLo, { metalness: 0.55 });
    k.pipe('backpack', [[0.11, 1.14, -0.24], [0.26, 0.96, -0.1], [0.08, 0.9, 0.16], [hx + 0.05, 1.0, 0.24]], 0.045, SP.leatherLo);
  } else if (o.backpack === 'medic') {
    k.cyl('backpack', 0, 1.1, -0.27, 0.135, 0.135, 0.4, SP.clothTeal, { radialSegments: 12, metalness: 0.3, roughness: 0.5 });
    k.cyl('backpack', 0, 1.08, -0.27, 0.155, 0.155, 0.07, SP.brass, { radialSegments: 12, metalness: 0.6 });
    k.cyl('backpack', 0, 1.47, -0.27, 0.155, 0.155, 0.07, SP.brass, { radialSegments: 12, metalness: 0.6 });
    k.ell('backpack', 0, 1.55, -0.27, 0.13, 0.06, 0.13, SP.brassHi, { radialSegs: 10, heightSegs: 5, metalness: 0.6 });
    k.pbox('backpack', 0, 1.30, -0.412, 0.07, 0.24, 0.035, SP.heal, { emissive: true, emissiveIntensity: 1.7 });
    k.pbox('backpack', 0, 1.30, -0.414, 0.22, 0.07, 0.035, SP.heal, { emissive: true, emissiveIntensity: 1.7 });
    k.box('backpack', 0.255 * b, 0.86, -0.04, 0.24, 0.22, 0.16, SP.leather, { bevel: 0.04 });
    k.pbox('backpack', 0.3, 0.86, 0.045, 0.14, 0.05, 0.03, SP.brassHi);
    k.torus('backpack', 0, 1.58, -0.27, 0.06, 0.025, SP.brassHi, { metalness: 0.6 });
  }

  return { b, handR: [-hx, 1.02, 0.27], handL: [hx, 1.02, 0.27], topY };
}

// ---------------- Shields ----------------

export function addRoundShield(k: SteamKit, handL: V3, color = SP.brass): void {
  const x = handL[0] + 0.1, y = 1.13, z = handL[2] + 0.1;
  k.polyExtrude('shieldL', polyCircle(0.28, 10), 0.085, color, { axis: 'z', pos: [x, y, z], metalness: 0.5, roughness: 0.42 });
  k.torus('shieldL', x, y, z + 0.06, 0.275, 0.045, SP.brassHi, { rot: [Math.PI / 2, 0, 0], metalness: 0.62, roughness: 0.38 });
  k.ell('shieldL', x, y, z + 0.09, 0.1, 0.1, 0.07, SP.brassHi, { radialSegs: 10, heightSegs: 5, metalness: 0.65 });
  k.gear('shieldL', x, y, z + 0.14, 0.12, 8, 0.045, SP.brassLo, 'z');
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    k.ell('shieldL', x + Math.cos(a) * 0.2, y + Math.sin(a) * 0.2, z + 0.075, 0.028, 0.028, 0.025, SP.steelHi, { radialSegs: 6, heightSegs: 4, metalness: 0.6 });
  }
}

export function addTowerShield(k: SteamKit, handL: V3): void {
  const x = handL[0] + 0.15, yb = 0.58, z = handL[2] + 0.15;
  k.polyExtrude('shieldL', polyArch(0.68, 1.1, 8), 0.12, SP.brass, { axis: 'z', pos: [x, yb, z], roughness: 0.45, metalness: 0.42 });
  k.polyExtrude('shieldL', polyArch(0.46, 0.86, 7), 0.055, SP.iron, { axis: 'z', pos: [x, yb + 0.1, z + 0.075], roughness: 0.5, metalness: 0.5 });
  k.rivetsZ('shieldL', x - 0.25, x + 0.25, yb + 0.22, z + 0.07, 5, SP.brassHi, 0.028);
  k.rivetsZ('shieldL', x - 0.22, x + 0.22, yb + 0.82, z + 0.07, 4, SP.brassHi, 0.028);
  k.gear('shieldL', x, yb + 0.55, z + 0.12, 0.14, 10, 0.05, SP.brassHi, 'z');
  k.box('shieldL', x, yb + 0.92, z + 0.11, 0.28, 0.055, 0.04, SP.ironLo, { bevel: 0.012 });
  k.ell('shieldL', x, yb + 1.14, z, 0.075, 0.1, 0.075, SP.brassHi, { radialSegs: 8, heightSegs: 5, metalness: 0.62 });
}

export function addBowShield(k: SteamKit, handL: V3): void {
  const x = handL[0] + 0.02, zb = handL[2] + 0.06;
  k.tube('shieldL', [[x, 0.72, zb + 0.02, 0.04], [x, 0.94, zb + 0.16, 0.048], [x, 1.17, zb + 0.2, 0.052], [x, 1.4, zb + 0.14, 0.048], [x, 1.62, zb, 0.04]], SP.woodHi, { radialSegments: 7, roughness: 0.7 });
  k.cylBetween('shieldL', x, 0.72, zb + 0.02, x, 1.62, zb, 0.014, 0.014, SP.cream, { radialSegments: 5 });
  k.box('shieldL', x, 1.16, zb + 0.195, 0.08, 0.2, 0.085, SP.brass, { bevel: 0.022, metalness: 0.62, roughness: 0.38 });
  for (const [yy, zz] of [[0.71, zb + 0.01], [1.63, zb - 0.01]] as const) k.ell('shieldL', x, yy, zz, 0.055, 0.055, 0.055, SP.brassHi, { radialSegs: 6, heightSegs: 4, metalness: 0.62 });
  for (const yy of [0.95, 1.38]) k.torus('shieldL', x, yy, zb + (yy < 1 ? 0.155 : 0.135), 0.06, 0.025, SP.brassLo, { rot: [Math.PI / 2, 0, 0], metalness: 0.6 });
}

// ---------------- Weapons (all in part weaponR, +Z dominant) ----------------

export function addSword(k: SteamKit, hand: V3, o: { blade?: string } = {}): V3 {
  const [hx, hy, hz] = hand;
  k.cylBetween('weaponR', hx, hy, hz - 0.11, hx, hy, hz + 0.11, 0.045, 0.045, SP.leatherLo, { radialSegments: 8 });
  k.ell('weaponR', hx, hy, hz - 0.15, 0.06, 0.06, 0.05, SP.brassHi, { radialSegs: 8, heightSegs: 5, metalness: 0.65 });
  k.box('weaponR', hx, hy, hz + 0.12, 0.3, 0.08, 0.07, SP.brass, { bevel: 0.025, metalness: 0.62, roughness: 0.38 });
  for (const sx of [-1, 1]) k.ell('weaponR', hx + sx * 0.145, hy, hz + 0.12, 0.045, 0.045, 0.045, SP.brassHi, { radialSegs: 6, heightSegs: 4, metalness: 0.62 });
  k.polyExtrude('weaponR', [[-0.105, 0], [0.105, 0], [0.105, 0.62], [0, 0.9], [-0.105, 0.62]], 0.055, o.blade ?? SP.steelHi, { axis: 'x', pos: [hx, hy, hz + 0.16], metalness: 0.78, roughness: 0.28, top: SP.white, bot: SP.steel });
  k.pbox('weaponR', hx, hy, hz + 0.56, 0.068, 0.04, 0.68, SP.steel, { metalness: 0.78, roughness: 0.28 });
  k.gear('weaponR', hx, hy, hz + 0.17, 0.055, 8, 0.065, SP.brassHi, 'x');
  return [hx, hy, hz + 1.08];
}

export function addSpear(k: SteamKit, hand: V3, o: { headColor?: string } = {}): V3 {
  const [hx, hy, hz] = hand;
  k.cylBetween('weaponR', hx, hy, hz - 0.34, hx, hy, hz + 1.08, 0.042, 0.042, SP.wood, { radialSegments: 8, roughness: 0.7 });
  for (const zz of [-0.2, 0.2, 0.7]) k.cylBetween('weaponR', hx, hy, hz + zz, hx, hy, hz + zz + 0.07, 0.058, 0.058, SP.brass, { radialSegments: 8, metalness: 0.6 });
  k.cylBetween('weaponR', hx, hy, hz + 0.98, hx, hy, hz + 1.2, 0.062, 0.085, SP.brassHi, { radialSegments: 10, metalness: 0.62, roughness: 0.38 });
  k.polyExtrude('weaponR', [[-0.115, 0], [0.115, 0], [0.095, 0.24], [0, 0.46], [-0.095, 0.24]], 0.055, o.headColor ?? SP.steelHi, { axis: 'x', pos: [hx, hy, hz + 1.18], metalness: 0.78, roughness: 0.28, top: SP.white, bot: SP.steel });
  return [hx, hy, hz + 1.65];
}

export function addHammer(k: SteamKit, hand: V3): V3 {
  const [hx, hy, hz] = hand;
  k.cylBetween('weaponR', hx, hy, hz - 0.28, hx, hy, hz + 0.98, 0.052, 0.058, SP.ironHi, { radialSegments: 8, metalness: 0.5 });
  k.cylBetween('weaponR', hx, hy, hz - 0.28, hx, hy, hz - 0.12, 0.08, 0.08, SP.brass, { radialSegments: 10, metalness: 0.62 });
  k.cylBetween('weaponR', hx, hy, hz + 0.1, hx, hy, hz + 0.42, 0.085, 0.075, SP.leatherLo, { radialSegments: 8 });
  const zc = hz + 1.02;
  k.box('weaponR', hx, hy, zc, 0.46, 0.6, 0.44, SP.iron, { bevel: 0.07, metalness: 0.55, roughness: 0.42 });
  k.box('weaponR', hx, hy + 0.27, zc, 0.56, 0.14, 0.52, SP.brassHi, { bevel: 0.04, metalness: 0.65, roughness: 0.36 });
  k.box('weaponR', hx, hy - 0.27, zc, 0.56, 0.14, 0.52, SP.brassHi, { bevel: 0.04, metalness: 0.65, roughness: 0.36 });
  for (const sx of [-1, 1]) k.gear('weaponR', hx, hy, zc + sx * 0.26, 0.16, 10, 0.07, SP.brass, 'z');
  k.torus('weaponR', hx, hy, zc + 0.23, 0.095, 0.035, SP.copper, { rot: [Math.PI / 2, 0, 0], metalness: 0.6 });
  return [hx, hy, zc + 0.25];
}

export function addRifle(k: SteamKit, hand: V3, o: { long?: boolean; scope?: boolean; color?: string } = {}): V3 {
  const [hx, hy, hz] = hand;
  const end = hz + (o.long ? 1.58 : 1.16);
  const y = hy + 0.07;
  k.box('weaponR', hx, hy - 0.01, hz + 0.02, 0.085, 0.18, 0.44, SP.wood, { bevel: 0.03, roughness: 0.78 });
  k.box('weaponR', hx, hy - 0.04, hz - 0.22, 0.095, 0.2, 0.07, SP.iron, { bevel: 0.022, metalness: 0.5 });
  k.box('weaponR', hx, hy + 0.06, hz + 0.34, 0.1, 0.13, 0.36, SP.ironHi, { bevel: 0.028, metalness: 0.52, roughness: 0.42 });
  k.box('weaponR', hx, hy + 0.06, hz + 0.36, 0.115, 0.07, 0.14, o.color ?? SP.brass, { bevel: 0.02, metalness: 0.62 });
  k.gear('weaponR', hx - 0.065, hy + 0.03, hz + 0.28, 0.06, 8, 0.04, SP.brassHi, 'x');
  k.cylBetween('weaponR', hx, y, hz + 0.46, hx, y, end, 0.052, 0.038, SP.steel, { radialSegments: 10, metalness: 0.72, roughness: 0.3 });
  for (const zz of [0.62, 0.86]) k.cylBetween('weaponR', hx, y, hz + zz, hx, y, hz + zz + 0.07, 0.063, 0.063, SP.brassLo, { radialSegments: 10, metalness: 0.62 });
  k.cylBetween('weaponR', hx, y, end - 0.12, hx, y, end + 0.05, 0.064, 0.064, SP.brassHi, { radialSegments: 10, metalness: 0.64, roughness: 0.36 });
  if (o.scope !== false) {
    k.cylBetween('weaponR', hx, hy + 0.24, hz + 0.22, hx, hy + 0.24, hz + (o.long ? 0.82 : 0.6), 0.052, 0.046, SP.brassLo, { radialSegments: 10, metalness: 0.62 });
    k.ell('weaponR', hx, hy + 0.24, hz + (o.long ? 0.83 : 0.61), 0.046, 0.046, 0.018, SP.cyan, { emissive: true, emissiveIntensity: 1.5, radialSegs: 8, heightSegs: 4 });
    for (const zz of [o.long ? 0.38 : 0.3]) k.box('weaponR', hx, hy + 0.17, hz + zz, 0.05, 0.11, 0.055, SP.iron, { bevel: 0.012 });
  }
  for (const sx of [-1, 1]) k.cylBetween('weaponR', hx + sx * 0.06, hy - 0.02, hz + 0.9, hx + sx * 0.19, hy - 0.3, hz + 1.14, 0.024, 0.024, SP.brassLo, { radialSegments: 6, metalness: 0.6 });
  k.pbox('weaponR', hx + 0.0, hy - 0.17, hz + 0.9, 0.2, 0.04, 0.05, SP.iron, { metalness: 0.5 });
  return [hx, y, end + 0.08];
}

export function addFlamer(k: SteamKit, hand: V3): V3 {
  const [hx, hy, hz] = hand;
  const y = hy + 0.04;
  k.cylBetween('weaponR', hx, y, hz - 0.08, hx, y, hz + 0.72, 0.095, 0.085, SP.brass, { radialSegments: 12, metalness: 0.55, roughness: 0.42 });
  k.cylBetween('weaponR', hx, y, hz + 0.72, hx, y, hz + 1.0, 0.13, 0.09, SP.copper, { radialSegments: 12, metalness: 0.55, roughness: 0.42 });
  for (const zz of [0.18, 0.42, 0.66]) k.torus('weaponR', hx, y, hz + zz, 0.1, 0.035, SP.brassLo, { rot: [Math.PI / 2, 0, 0], metalness: 0.62 });
  k.cylBetween('weaponR', hx, y + 0.13, hz + 0.12, hx, y + 0.13, hz + 0.3, 0.045, 0.045, SP.iron, { radialSegments: 8 });
  k.ell('weaponR', hx, y + 0.09, hz + 0.95, 0.045, 0.045, 0.07, SP.fire, { emissive: true, emissiveIntensity: 2.4, radialSegs: 8, heightSegs: 4 });
  k.box('weaponR', hx, hy - 0.12, hz + 0.26, 0.07, 0.16, 0.1, SP.leatherLo, { bevel: 0.02 });
  return [hx, y, hz + 1.06];
}

export function addTeslaStaff(k: SteamKit, hand: V3): V3 {
  const [hx, hy, hz] = hand;
  k.cylBetween('weaponR', hx, hy, hz - 0.18, hx, hy, hz + 0.98, 0.05, 0.045, SP.ironHi, { radialSegments: 8, metalness: 0.55 });
  for (const zz of [0.02, 0.2, 0.86]) k.cylBetween('weaponR', hx, hy, hz + zz, hx, hy, hz + zz + 0.09, 0.066, 0.066, SP.brass, { radialSegments: 8, metalness: 0.62 });
  for (const [zz, rr] of [[0.44, 0.09], [0.58, 0.12], [0.72, 0.15]] as const) k.torus('weaponR', hx, hy, hz + zz, rr, 0.036, SP.copper, { rot: [Math.PI / 2, 0, 0], metalness: 0.68, roughness: 0.36 });
  for (const sx of [-1, 1]) k.pipe('weaponR', [[hx + sx * 0.08, hy, hz + 0.9], [hx + sx * 0.17, hy + 0.02, hz + 1.1], [hx + sx * 0.13, hy, hz + 1.25]], 0.04, SP.brassHi, { metalness: 0.65 });
  k.ell('weaponR', hx, hy, hz + 1.2, 0.115, 0.115, 0.115, SP.cyan, { emissive: true, emissiveIntensity: 2.1, radialSegs: 10, heightSegs: 6 });
  return [hx, hy, hz + 1.3];
}

export function addMedicStaff(k: SteamKit, hand: V3): V3 {
  const [hx, hy, hz] = hand;
  k.cylBetween('weaponR', hx, hy, hz - 0.14, hx, hy, hz + 0.92, 0.045, 0.042, SP.woodHi, { radialSegments: 8, roughness: 0.7 });
  for (const zz of [0.0, 0.3, 0.72]) k.cylBetween('weaponR', hx, hy, hz + zz, hx, hy, hz + zz + 0.07, 0.06, 0.06, SP.brass, { radialSegments: 8, metalness: 0.62 });
  k.cylBetween('weaponR', hx, hy, hz + 0.9, hx, hy, hz + 1.16, 0.075, 0.14, SP.brassHi, { radialSegments: 10, metalness: 0.62, roughness: 0.38 });
  k.ell('weaponR', hx, hy, hz + 1.08, 0.085, 0.085, 0.085, SP.heal, { emissive: true, emissiveIntensity: 2.0, radialSegs: 10, heightSegs: 6 });
  for (const zz of [1.0, 1.18]) k.torus('weaponR', hx, hy, hz + zz, 0.115, 0.035, SP.brass, { rot: [Math.PI / 2, 0, 0], metalness: 0.64 });
  k.pbox('weaponR', hx, hy + 0.02, hz + 0.46, 0.07, 0.2, 0.035, SP.heal, { emissive: true, emissiveIntensity: 1.4 });
  k.pbox('weaponR', hx, hy + 0.02, hz + 0.46, 0.2, 0.07, 0.035, SP.heal, { emissive: true, emissiveIntensity: 1.4 });
  return [hx, hy, hz + 1.2];
}

export function addLance(k: SteamKit, hand: V3): V3 {
  const [hx, hy, hz] = hand;
  k.cylBetween('weaponR', hx, hy, hz - 0.5, hx, hy, hz + 1.55, 0.05, 0.045, SP.woodHi, { radialSegments: 8, roughness: 0.68 });
  for (const zz of [-0.36, 0.0, 0.62, 1.2]) k.cylBetween('weaponR', hx, hy, hz + zz, hx, hy, hz + zz + 0.08, 0.066, 0.066, SP.brass, { radialSegments: 8, metalness: 0.62 });
  k.cylBetween('weaponR', hx, hy, hz + 0.28, hx, hy, hz + 0.56, 0.055, 0.21, SP.brass, { radialSegments: 12, metalness: 0.52, roughness: 0.42 });
  k.cylBetween('weaponR', hx, hy, hz + 1.48, hx, hy, hz + 1.62, 0.075, 0.1, SP.brassHi, { radialSegments: 10, metalness: 0.64 });
  k.polyExtrude('weaponR', [[-0.1, 0], [0.1, 0], [0.08, 0.26], [0, 0.5], [-0.08, 0.26]], 0.06, SP.steelHi, { axis: 'x', pos: [hx, hy, hz + 1.6], metalness: 0.78, roughness: 0.28, top: SP.white, bot: SP.steel });
  k.gear('weaponR', hx, hy, hz + 0.44, 0.075, 8, 0.06, SP.brassHi, 'x');
  return [hx, hy, hz + 2.12];
}

export function addMuzzleFlash(k: SteamKit, pos: V3, color = SP.fire, s = 0.16, part = 'muzzleFlash'): void {
  const [x, y, z] = pos;
  k.ell(part, x, y, z, s, s, s * 1.25, color, { emissive: true, emissiveIntensity: 2.3, radialSegs: 8, heightSegs: 5, opacity: 0.92 });
  k.cylBetween(part, x, y, z - 0.04, x, y, z + s * 2.4, s * 0.85, 0.04, color, { emissive: true, emissiveIntensity: 2.2, radialSegments: 8, opacity: 0.9 });
  k.cylBetween(part, x, y, z, x + s * 1.5, y + s * 0.5, z + s * 0.4, s * 0.45, 0.035, color, { emissive: true, emissiveIntensity: 2.0, radialSegments: 6, opacity: 0.85 });
  k.cylBetween(part, x, y, z, x - s * 1.5, y - s * 0.4, z + s * 0.4, s * 0.45, 0.035, color, { emissive: true, emissiveIntensity: 2.0, radialSegments: 6, opacity: 0.85 });
}

/** Standard partParents map for a humanoid with optional extra parts. */
export function humanoidParents(o: { shield?: boolean; muzzle?: boolean; flashPart?: string } = {}): Record<string, string | null> {
  const p: Record<string, string | null> = {
    pelvis: null, torso: 'pelvis', head: 'torso', armL: 'torso', forearmL: 'armL',
    armR: 'torso', forearmR: 'armR', weaponR: 'forearmR', legL: 'pelvis', shinL: 'legL', legR: 'pelvis', shinR: 'legR',
  };
  if (o.shield) p.shieldL = 'forearmL';
  if (o.muzzle) p[o.flashPart ?? 'muzzleFlash'] = 'weaponR';
  return p;
}

/** Filter a humanoid bones map to only the declared part names. */
export function pickBones(all: Record<string, { parent: string | null; pivot: V3 }>, names: string[]): Record<string, { parent: string | null; pivot: V3 }> {
  const out: Record<string, { parent: string | null; pivot: V3 }> = {};
  for (const n of names) if (all[n]) out[n] = all[n];
  return out;
}

/** Add part name 'backpack' to partParents when the body includes a backpack. */
export function withBackpack(p: Record<string, string | null>, has: boolean): Record<string, string | null> {
  return has ? { ...p, backpack: 'torso' } : p;
}

/** Ensure partParents has an entry for every distinct part name in parts[]. */
export function completeParents(parts: Array<Record<string, any>>, base: Record<string, string | null>, fallbackRoot = 'body'): Record<string, string | null> {
  const out: Record<string, string | null> = { ...base };
  for (const p of parts) {
    const n = String(p.part);
    if (!(n in out)) out[n] = n === fallbackRoot ? null : fallbackRoot;
  }
  return out;
}

export { polyArch, polyCircle };
