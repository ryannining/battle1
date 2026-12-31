/**
 * Kerajaan Wei — 2 cavalry units (heavy cavalry with banner, horse archer).
 * Mount legs are separate children of horseBody: mountLegFL/FR/BL/BR.
 */
import { WeiKit, WEI, shade, polyRect, type P } from './kit.ts';
import {
  restKeys as _unused, finishUnit, buildAnims, wSword, wBow, wArrow, type Key,
} from './units-base.ts';

const CG: [number, number, number] = [-0.30, 1.58, 0.36];

function buildHorse(k: WeiKit, o: { color: string; mane: string; cloth: string; trim: string; heavy: boolean }): void {
  const { color, mane, cloth, trim } = o;
  // body masses
  k.ell('horseBody', 0, 1.06, -0.02, 0.36, 0.33, 0.78, color, { radialSegs: 12, heightSegs: 8, roughness: 0.78, metalness: 0.03 });
  k.ell('horseBody', 0, 1.10, 0.46, 0.31, 0.31, 0.38, color, { radialSegs: 10, heightSegs: 7, roughness: 0.78 });
  k.ell('horseBody', 0, 1.08, -0.50, 0.34, 0.32, 0.38, color, { radialSegs: 10, heightSegs: 7, roughness: 0.78 });
  // saddle + blanket
  k.box('horseBody', 0, 1.36, -0.04, 0.52, 0.12, 0.60, cloth, { bevel: 0.04, roughness: 0.75, metalness: 0.05 });
  k.pbox('horseBody', 0, 1.425, -0.04, 0.54, 0.045, 0.62, trim, { metalness: 0.5, roughness: 0.42 });
  k.box('horseBody', 0, 1.31, 0.0, 0.62, 0.05, 0.82, shade(cloth, -0.2), { bevel: 0.02, roughness: 0.8 });
  if (o.heavy) {
    // Wei blue caparison: chest plate, rump plate, side skirts with gold trim & emblem
    const plate = (z: number, dir: number) => {
      k.polyExtrude('horseBody', [[-0.30, 1.26], [0.30, 1.26], [0.27, 0.84], [0.16, 0.70], [0, 0.74], [-0.16, 0.70], [-0.27, 0.84]], 0.06, cloth, {
        axis: 'z', pos: [0, 0, z + dir * 0.0], roughness: 0.82, metalness: 0.02, texture: { kind: 'fabric', scale: 0.6, strength: 0.4, bump: 0.4 },
      });
      k.pbox('horseBody', 0, 0.80, z + dir * 0.035, 0.50, 0.055, 0.035, trim, { metalness: 0.5, roughness: 0.42 });
      k.ell('horseBody', 0, 1.10, z + dir * 0.05, 0.10, 0.10, 0.04, trim, { radialSegs: 10, heightSegs: 5, metalness: 0.55, roughness: 0.38 });
    };
    plate(0.79, 1);
    plate(-0.83, -1);
    for (const sx of [-1, 1]) {
      k.pbox('horseBody', sx * 0.355, 1.12, -0.04, 0.055, 0.46, 0.92, cloth, { roughness: 0.82, metalness: 0.02 });
      k.pbox('horseBody', sx * 0.386, 0.90, -0.04, 0.03, 0.06, 0.94, trim, { metalness: 0.5, roughness: 0.42 });
      k.ell('horseBody', sx * 0.39, 1.14, 0.02, 0.04, 0.14, 0.14, trim, { radialSegs: 8, heightSegs: 5, metalness: 0.55, roughness: 0.38 });
      k.ell('horseBody', sx * 0.405, 1.14, 0.02, 0.03, 0.07, 0.07, WEI.blueLo, { radialSegs: 8, heightSegs: 4 });
    }
  } else {
    // lighter skirmisher blanket with gold edge
    for (const sx of [-1, 1]) {
      k.pbox('horseBody', sx * 0.345, 1.14, -0.04, 0.045, 0.34, 0.72, cloth, { roughness: 0.84 });
      k.pbox('horseBody', sx * 0.37, 0.99, -0.04, 0.025, 0.045, 0.74, trim, { metalness: 0.5, roughness: 0.42 });
    }
  }
  // neck + mane
  k.cylBetween('horseNeck', 0, 1.30, 0.52, 0, 1.72, 0.88, 0.225, 0.145, color, { radialSegments: 10, roughness: 0.78 });
  k.tube('horseNeck', [[0, 1.48, 0.46, 0.072], [0, 1.64, 0.64, 0.082], [0, 1.82, 0.82, 0.07], [0, 1.93, 0.94, 0.048]], mane, { radialSegments: 7, roughness: 0.85 });
  k.pbox('horseNeck', 0, 1.56, 0.66, 0.075, 0.34, 0.075, cloth, { roughness: 0.8 });
  k.pbox('horseNeck', 0, 1.42, 0.74, 0.085, 0.06, 0.20, trim, { metalness: 0.5, roughness: 0.42 });
  // head
  k.ell('horseHead', 0, 1.79, 0.98, 0.15, 0.17, 0.22, color, { radialSegs: 10, heightSegs: 7, roughness: 0.78 });
  k.ell('horseHead', 0, 1.68, 1.22, 0.11, 0.12, 0.20, color, { radialSegs: 9, heightSegs: 6, roughness: 0.78 });
  k.ell('horseHead', 0, 1.65, 1.38, 0.075, 0.075, 0.065, shade(color, -0.25), { radialSegs: 8, heightSegs: 5 });
  for (const sx of [-1, 1]) {
    k.polyExtrude('horseHead', [[-0.035, 0], [0.035, 0], [0.0, 0.18], [-0.02, 0.1]], 0.06, shade(color, -0.18), { axis: 'x', pos: [sx * 0.085 + 0.0, 1.90, 0.86], roughness: 0.8 });
    k.ell('horseHead', sx * 0.135, 1.82, 1.06, 0.03, 0.035, 0.035, WEI.black, { radialSegs: 6, heightSegs: 4 });
    k.pbox('horseHead', sx * 0.12, 1.76, 1.16, 0.03, 0.22, 0.045, WEI.redLacquer, { roughness: 0.7 });
  }
  k.pbox('horseHead', 0, 1.84, 1.09, 0.27, 0.045, 0.07, trim, { metalness: 0.55, roughness: 0.4 });
  k.pbox('horseHead', 0, 1.72, 1.29, 0.24, 0.045, 0.06, WEI.redLacquer, { roughness: 0.7 });
  k.ell('horseHead', 0, 1.90, 1.04, 0.08, 0.06, 0.08, trim, { radialSegs: 8, heightSegs: 5, metalness: 0.55, roughness: 0.4 });
  k.tube('horseHead', [[0, 1.92, 0.88, 0.055], [0, 1.96, 0.98, 0.06], [0, 1.90, 1.08, 0.045]], mane, { radialSegments: 6, roughness: 0.85 });
  // tail
  k.tube('horseTail', [[0, 1.18, -0.78, 0.09], [0, 0.96, -0.98, 0.08], [0, 0.62, -1.02, 0.045]], mane, { radialSegments: 8, roughness: 0.85 });
  k.ell('horseTail', 0, 1.18, -0.77, 0.10, 0.10, 0.09, shade(color, -0.1), { radialSegs: 8, heightSegs: 5 });
  // mount legs (4 separate parts, children of horseBody)
  const legs: Array<[string, number, number]> = [
    ['mountLegFL', 0.20, 0.46], ['mountLegFR', -0.20, 0.46], ['mountLegBL', 0.20, -0.46], ['mountLegBR', -0.20, -0.46],
  ];
  for (const [part, lx, lz] of legs) {
    k.cylBetween(part, lx, 0.94, lz, lx, 0.11, lz, 0.098, 0.064, color, { radialSegments: 8, roughness: 0.78 });
    k.ell(part, lx, 0.52, lz + 0.015, 0.078, 0.085, 0.085, shade(color, -0.12), { radialSegs: 8, heightSegs: 5 });
    k.ell(part, lx, 0.90, lz, 0.10, 0.07, 0.10, shade(color, -0.05), { radialSegs: 8, heightSegs: 5 });
    k.box(part, lx, 0.055, lz + 0.02, 0.16, 0.11, 0.19, '#2b2119', { bevel: 0.03, roughness: 0.8 });
    k.pbox(part, lx, 0.115, lz + 0.02, 0.135, 0.03, 0.165, trim, { metalness: 0.45, roughness: 0.5 });
  }
}

function buildRider(k: WeiKit, o: { armor: string; tunic: string; helmet: string; plume: string; beard?: boolean; heavy?: boolean }): void {
  const { armor, tunic, helmet, plume } = o;
  k.ell('pelvis', 0, 1.44, -0.02, 0.165, 0.10, 0.13, shade(tunic, -0.15), { roughness: 0.8 });
  k.taper('pelvis', 0, 1.22, -0.02, 0.42, 0.34, 0.34, 0.26, 0.24, armor, { roughness: 0.55, metalness: 0.25 });
  k.pbox('pelvis', 0, 1.445, -0.02, 0.37, 0.07, 0.29, WEI.gold, { metalness: 0.55, roughness: 0.4 });
  k.pbox('pelvis', 0, 1.30, 0.11, 0.20, 0.18, 0.03, shade(armor, 0.14), { roughness: 0.55, metalness: 0.25 });
  k.box('torso', 0, 1.68, -0.01, 0.42, 0.40, 0.28, armor, { bevel: 0.055, roughness: 0.52, metalness: 0.28 });
  k.box('torso', 0, 1.73, 0.125, 0.31, 0.24, 0.08, shade(armor, 0.14), { bevel: 0.035, roughness: 0.48, metalness: 0.32 });
  k.pbox('torso', 0, 1.49, 0.0, 0.41, 0.07, 0.30, WEI.gold, { metalness: 0.55, roughness: 0.4 });
  k.ell('torso', 0, 1.74, 0.165, 0.08, 0.08, 0.04, WEI.gold, { radialSegs: 10, heightSegs: 5, metalness: 0.6, roughness: 0.35 });
  k.ell('torso', 0, 1.74, 0.195, 0.038, 0.038, 0.03, tunic, { radialSegs: 8, heightSegs: 4 });
  k.torus('torso', 0, 1.885, -0.01, 0.15, 0.038, WEI.gold, { metalness: 0.55, roughness: 0.4 });
  // head
  k.cyl('head', 0, 1.86, -0.01, 0.065, 0.062, 0.10, shade(WEI.skin, -0.12), { radialSegments: 8 });
  k.ell('head', 0, 2.04, 0, 0.15, 0.155, 0.145, WEI.skin, { radialSegs: 10, heightSegs: 7, roughness: 0.8 });
  k.ell('head', 0, 2.0, 0.13, 0.042, 0.05, 0.04, shade(WEI.skin, 0.06), { radialSegs: 6, heightSegs: 4 });
  k.pbox('head', 0.056, 2.06, 0.135, 0.038, 0.026, 0.025, '#201a16', {});
  k.pbox('head', -0.056, 2.06, 0.135, 0.038, 0.026, 0.025, '#201a16', {});
  k.pbox('head', 0.058, 2.095, 0.135, 0.05, 0.016, 0.02, '#2a211b', {});
  k.pbox('head', -0.058, 2.095, 0.135, 0.05, 0.016, 0.02, '#2a211b', {});
  if (o.beard) k.taper('head', 0, 1.86, 0.12, 0.07, 0.045, 0.15, 0.075, 0.15, '#2a211b', { roughness: 0.9 });
  k.ell('head', 0, 2.12, -0.005, 0.175, 0.115, 0.17, helmet, { radialSegs: 10, heightSegs: 6, roughness: 0.48, metalness: 0.32 });
  k.cyl('head', 0, 2.05, 0, 0.19, 0.178, 0.058, shade(helmet, -0.12), { radialSegments: 10, roughness: 0.5, metalness: 0.3 });
  k.torus('head', 0, 2.068, 0, 0.183, 0.023, WEI.gold, { metalness: 0.6, roughness: 0.36 });
  for (const sx of [-1, 1]) {
    k.box('head', sx * 0.155, 2.0, 0.01, 0.055, 0.15, 0.15, shade(helmet, -0.06), { bevel: 0.02, roughness: 0.5, metalness: 0.3 });
    k.pbox('head', sx * 0.165, 2.03, 0.07, 0.03, 0.045, 0.03, WEI.gold, { metalness: 0.55, roughness: 0.4 });
  }
  k.pbox('head', 0, 2.16, 0.16, 0.08, 0.09, 0.035, WEI.gold, { metalness: 0.6, roughness: 0.36 });
  k.ell('head', 0, 2.165, 0.175, 0.038, 0.04, 0.03, tunic, { radialSegs: 8, heightSegs: 5 });
  k.cyl('head', 0, 2.21, 0, 0.04, 0.018, 0.09, WEI.gold, { radialSegments: 8, metalness: 0.6, roughness: 0.36 });
  k.ell('head', 0, 2.30, 0, 0.05, 0.05, 0.05, WEI.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.6, roughness: 0.34 });
  k.tube('head', [[0, 2.31, -0.03, 0.042], [0, 2.335, -0.11, 0.05], [0, 2.29, -0.22, 0.04], [0, 2.21, -0.28, 0.036]], plume, { radialSegments: 6, roughness: 0.8 });
  // arms
  for (const side of [1, -1] as const) {
    const armP = side > 0 ? 'armL' : 'armR';
    const foreP = side > 0 ? 'forearmL' : 'forearmR';
    k.cylBetween(armP, side * 0.22, 1.85, -0.01, side * 0.31, 1.64, 0.10, 0.07, 0.06, tunic, { radialSegments: 8, roughness: 0.7 });
    k.ell(armP, side * 0.27, 1.85, 0.0, o.heavy ? 0.15 : 0.125, o.heavy ? 0.125 : 0.10, o.heavy ? 0.155 : 0.13, armor, { radialSegs: 9, heightSegs: 6, roughness: 0.5, metalness: 0.3 });
    k.pbox(armP, side * 0.27, 1.87, 0.0, o.heavy ? 0.30 : 0.25, 0.045, o.heavy ? 0.29 : 0.24, WEI.gold, { metalness: 0.55, roughness: 0.4 });
    k.cylBetween(foreP, side * 0.31, 1.64, 0.10, side * (side > 0 ? 0.26 : 0.30), 1.57, 0.34, 0.058, 0.052, shade(armor, -0.08), { radialSegments: 8, roughness: 0.55, metalness: 0.25 });
    k.cylBetween(foreP, side * 0.28, 1.60, 0.30, side * (side > 0 ? 0.26 : 0.30), 1.565, 0.345, 0.064, 0.06, WEI.gold, { radialSegments: 8, metalness: 0.55, roughness: 0.4 });
    k.ell(foreP, side * (side > 0 ? 0.26 : 0.30), 1.55, 0.36, 0.058, 0.058, 0.062, '#3a2a20', { radialSegs: 8, heightSegs: 5 });
  }
  // legs in stirrups
  for (const side of [1, -1] as const) {
    const legP = side > 0 ? 'legL' : 'legR';
    const shinP = side > 0 ? 'shinL' : 'shinR';
    k.cylBetween(legP, side * 0.16, 1.42, -0.02, side * 0.37, 1.22, 0.08, 0.092, 0.076, shade(tunic, -0.05), { radialSegments: 8, roughness: 0.75 });
    k.cylBetween(shinP, side * 0.37, 1.22, 0.08, side * 0.36, 0.98, 0.06, 0.072, 0.06, shade(armor, -0.14), { radialSegments: 8, roughness: 0.55, metalness: 0.22 });
    k.ell(shinP, side * 0.37, 1.215, 0.09, 0.072, 0.07, 0.06, WEI.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.55, roughness: 0.42 });
    k.box(shinP, side * 0.36, 0.94, 0.12, 0.135, 0.10, 0.26, '#3a2a20', { bevel: 0.03, roughness: 0.8 });
    k.pbox(shinP, side * 0.36, 0.99, 0.12, 0.115, 0.025, 0.22, WEI.gold, { metalness: 0.45, roughness: 0.5 });
  }
}

function addCavBanner(k: WeiKit): void {
  k.cyl('banner', 0.06, 1.08, -0.28, 0.044, 0.032, 1.20, WEI.woodDark, { radialSegments: 7, roughness: 0.6 });
  k.ell('banner', 0.06, 2.31, -0.28, 0.07, 0.085, 0.07, WEI.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.6, roughness: 0.36 });
  const w = 0.56, h = 0.34, segs = 4, seg = w / segs;
  for (let i = 0; i < segs; i++) {
    const xx = 0.09 + seg * (i + 0.5);
    const wave = Math.sin(i * 1.35) * 0.035;
    k.pbox('banner', xx, 2.08 + wave, -0.28, seg + 0.02, h * (1 - i * 0.06), 0.04, i % 2 === 0 ? WEI.blue : WEI.blueHi, { roughness: 0.85, metalness: 0.02 });
  }
  k.pbox('banner', 0.09 + w * 0.5, 2.08 + h * 0.36, -0.255, w, 0.045, 0.03, WEI.gold, { metalness: 0.5, roughness: 0.42 });
  k.pbox('banner', 0.09 + w * 0.5, 2.08 - h * 0.36, -0.255, w, 0.045, 0.03, WEI.gold, { metalness: 0.5, roughness: 0.42 });
  k.ell('banner', 0.24, 2.08, -0.25, 0.075, 0.075, 0.022, WEI.goldHi, { radialSegs: 10, heightSegs: 5, metalness: 0.55, roughness: 0.38 });
  k.ell('banner', 0.24, 2.08, -0.235, 0.034, 0.034, 0.018, WEI.blueLo, { radialSegs: 8, heightSegs: 4 });
}

function cavParents(o: { shield?: boolean; banner?: boolean }): Record<string, string | null> {
  return {
    horseBody: null, horseNeck: 'horseBody', horseHead: 'horseNeck', horseTail: 'horseBody',
    mountLegFL: 'horseBody', mountLegFR: 'horseBody', mountLegBL: 'horseBody', mountLegBR: 'horseBody',
    pelvis: 'horseBody', torso: 'pelvis', head: 'torso',
    armL: 'torso', forearmL: 'armL', armR: 'torso', forearmR: 'armR', weaponR: 'forearmR',
    legL: 'pelvis', shinL: 'legL', legR: 'pelvis', shinR: 'legR',
    ...(o.shield ? { shieldL: 'forearmL' } : {}),
    ...(o.banner ? { banner: 'torso' } : {}),
  };
}

function cavBones(o: { shield?: boolean; banner?: boolean }): P {
  return {
    horseBody: { parent: null, pivot: [0, 1.06, -0.02] },
    horseNeck: { parent: 'horseBody', pivot: [0, 1.30, 0.52] },
    horseHead: { parent: 'horseNeck', pivot: [0, 1.72, 0.88] },
    horseTail: { parent: 'horseBody', pivot: [0, 1.18, -0.78] },
    mountLegFL: { parent: 'horseBody', pivot: [0.20, 0.94, 0.46] },
    mountLegFR: { parent: 'horseBody', pivot: [-0.20, 0.94, 0.46] },
    mountLegBL: { parent: 'horseBody', pivot: [0.20, 0.94, -0.46] },
    mountLegBR: { parent: 'horseBody', pivot: [-0.20, 0.94, -0.46] },
    pelvis: { parent: 'horseBody', pivot: [0, 1.44, -0.02] },
    torso: { parent: 'pelvis', pivot: [0, 1.46, -0.02] },
    head: { parent: 'torso', pivot: [0, 1.88, -0.01] },
    armL: { parent: 'torso', pivot: [0.22, 1.85, -0.01] },
    forearmL: { parent: 'armL', pivot: [0.31, 1.64, 0.10] },
    armR: { parent: 'torso', pivot: [-0.22, 1.85, -0.01] },
    forearmR: { parent: 'armR', pivot: [-0.31, 1.64, 0.10] },
    weaponR: { parent: 'forearmR', pivot: [-0.30, 1.58, 0.36] },
    legL: { parent: 'pelvis', pivot: [0.16, 1.42, -0.02] },
    shinL: { parent: 'legL', pivot: [0.37, 1.22, 0.08] },
    legR: { parent: 'pelvis', pivot: [-0.16, 1.42, -0.02] },
    shinR: { parent: 'legR', pivot: [-0.37, 1.22, 0.08] },
    ...(o.shield ? { shieldL: { parent: 'forearmL', pivot: [0.26, 1.56, 0.34] } } : {}),
    ...(o.banner ? { banner: { parent: 'torso', pivot: [0.06, 1.50, -0.28] } } : {}),
  };
}

export function buildFastAssault(themeId: string): P {
  const k = new WeiKit();
  buildHorse(k, { color: '#6f4628', mane: WEI.horseMane, cloth: WEI.blue, trim: WEI.gold, heavy: true });
  buildRider(k, { armor: '#2b5296', tunic: WEI.navy, helmet: WEI.blue, plume: WEI.blueHi, beard: true, heavy: true });
  addCavBanner(k);
  wSword(k, 'weaponR', CG, 0.88);

  const restPer: Record<string, number[]>[] = [
    { horseNeck: [0.02, 0, 0], horseHead: [-0.02, 0, 0.02], horseTail: [0.06, 0, 0.06], banner: [-0.04, 0, 0.05] },
    { horseNeck: [0.055, 0, 0], horseHead: [-0.055, 0, 0.02], horseTail: [-0.05, 0, -0.06], banner: [0.04, 0, -0.05] },
    { horseNeck: [0.03, 0, 0], horseHead: [-0.03, 0, 0.02], horseTail: [-0.02, 0, -0.03], banner: [0, 0, -0.02] },
    { horseNeck: [0.02, 0, 0], horseHead: [-0.02, 0, 0.02], horseTail: [0.06, 0, 0.06], banner: [-0.04, 0, 0.05] },
  ];
  const restBase = { torso: [0.02, 0, 0], head: [-0.02, 0, 0], armL: [-0.18, 0, 0.04], forearmL: [-0.35, 0, 0], armR: [-0.25, 0, -0.05], forearmR: [-0.25, 0, 0], weaponR: [0.03, 0, 0], legL: [0, 0, 0], shinL: [0, 0, 0], legR: [0, 0, 0], shinR: [0, 0, 0] };
  const restRps = [[0, 0, 0], [0, 0.012, 0], [0, 0.004, 0], [0, 0, 0]];
  const rest: Key[] = restBase ? [0, 1, 2, 3].map((i) => ({ rp: restRps[i], p: { ...restBase, ...restPer[i], ...(i === 1 ? { torso: [0.04, 0, 0], armL: [-0.22, 0, 0.05], forearmL: [-0.38, 0, 0], armR: [-0.29, 0, -0.06], forearmR: [-0.28, 0, 0], weaponR: [0.055, 0, 0] } : {}) } })) : [];

  const moveBase = (i: number): Record<string, number[]> => {
    const f = i === 0 ? 0 : i === 2 ? 1 : -1;
    if (i === 1 || i === 3) {
      return {
        mountLegFL: [0, 0, 0], mountLegBR: [0, 0, 0], mountLegFR: [0, 0, 0], mountLegBL: [0, 0, 0],
        horseNeck: [0.02, 0, 0], horseHead: [-0.02, 0, 0], horseTail: [0, 0, 0],
        torso: [0.08, 0, 0], head: [-0.04, 0, 0], armL: [-0.2, 0, 0.05], forearmL: [-0.4, 0, 0], armR: [-0.25, 0, -0.05], forearmR: [-0.3, 0, 0], weaponR: [0.06, 0, 0],
        banner: [0.06, 0, 0], legL: [0, 0, 0], shinL: [0, 0, 0], legR: [0, 0, 0], shinR: [0, 0, 0],
      };
    }
    return {
      mountLegFL: [-0.5 * (f === 0 ? 1 : -1), 0, 0], mountLegBR: [-0.5 * (f === 0 ? 1 : -1), 0, 0],
      mountLegFR: [0.5 * (f === 0 ? 1 : -1), 0, 0], mountLegBL: [0.5 * (f === 0 ? 1 : -1), 0, 0],
      horseNeck: [f === 0 ? 0.10 : -0.04, 0, 0], horseHead: [-0.05, 0, 0], horseTail: [f === 0 ? 0.15 : -0.15, 0, f === 0 ? 0.06 : -0.06],
      torso: [0.12, f === 0 ? 0.06 : -0.06, 0], head: [-0.06, f === 0 ? -0.05 : 0.05, 0],
      armL: [-0.2, 0, 0.05], forearmL: [-0.4, 0, 0], armR: [-0.25, 0, -0.05], forearmR: [-0.3, 0, 0], weaponR: [0.12, 0, 0],
      banner: [f === 0 ? 0.16 : -0.10, 0, f === 0 ? 0.07 : -0.07], legL: [0.05, 0, 0], shinL: [0.1, 0, 0], legR: [-0.05, 0, 0], shinR: [0.1, 0, 0],
    };
  };
  const move: Key[] = [0, 1, 2, 3].map((i) => ({ rp: i === 1 || i === 3 ? [0, 0.08, 0] : [0, 0, 0], p: moveBase(i) }));

  const attack: Key[] = [
    { rp: [0, 0, -0.05], p: { torso: [-0.05, -0.25, 0], head: [0.04, 0.2, 0], armR: [-0.5, -0.15, -0.15], forearmR: [-0.35, 0, 0], weaponR: [0.12, 0, 0], armL: [-0.3, 0.1, 0.12], forearmL: [-0.4, 0, 0], horseNeck: [0.08, 0, 0], horseHead: [-0.04, 0, 0], horseTail: [0.1, 0, 0.06], mountLegFL: [-0.15, 0, 0], mountLegFR: [-0.1, 0, 0], mountLegBL: [0.1, 0, 0], mountLegBR: [0.15, 0, 0], banner: [0.05, 0, 0], legL: [0, 0, 0], shinL: [0, 0, 0], legR: [0, 0, 0], shinR: [0, 0, 0] } },
    { rp: [0, 0.06, -0.16], p: { torso: [-0.28, -0.55, -0.1], head: [0.22, 0.42, 0], armR: [-2.4, -0.25, -0.25], forearmR: [-0.6, 0, 0], weaponR: [-0.45, 0, 0], armL: [-0.9, 0.3, 0.22], forearmL: [-0.5, 0, 0], horseNeck: [0.14, 0, 0], horseHead: [-0.08, 0, 0], horseTail: [-0.08, 0, -0.05], mountLegFL: [-0.3, 0, 0], mountLegFR: [-0.25, 0, 0], mountLegBL: [0.25, 0, 0], mountLegBR: [0.3, 0, 0], banner: [0.32, 0, 0.05], legL: [-0.2, 0, 0], shinL: [0.12, 0, 0], legR: [0.2, 0, 0], shinR: [0.12, 0, 0] } },
    { rp: [0, -0.02, 0.22], p: { torso: [0.3, 0.2, 0.05], head: [-0.2, -0.15, 0], armR: [-1.2, 0.15, 0.1], forearmR: [-0.08, 0, 0], weaponR: [0.15, 0, 0], armL: [0.3, -0.2, 0.25], forearmL: [-0.3, 0, 0], horseNeck: [0.04, 0, 0], horseHead: [0.02, 0, 0], horseTail: [0.18, 0, 0.05], mountLegFL: [0.2, 0, 0], mountLegFR: [0.25, 0, 0], mountLegBL: [-0.2, 0, 0], mountLegBR: [-0.25, 0, 0], banner: [0.15, 0, 0], legL: [-0.35, 0, 0], shinL: [0.2, 0, 0], legR: [0.3, 0, 0], shinR: [0.18, 0, 0] } },
    { rp: [0, -0.05, 0.16], p: { torso: [0.5, 0.65, 0.18], head: [-0.3, -0.5, 0], armR: [0.55, 0.7, 0.55], forearmR: [-0.25, 0, 0], weaponR: [0.75, 0.3, 0], armL: [0.55, -0.4, 0.38], forearmL: [-0.25, 0, 0], horseNeck: [0.02, 0, 0], horseHead: [0.03, 0, 0], horseTail: [0.2, 0, 0.05], mountLegFL: [0.05, 0, 0], mountLegFR: [0.08, 0, 0], mountLegBL: [-0.05, 0, 0], mountLegBR: [-0.08, 0, 0], banner: [0.4, 0, 0.08], legL: [-0.3, 0, 0], shinL: [0.16, 0, 0], legR: [0.26, 0, 0], shinR: [0.14, 0, 0] } },
  ];
  const death: Key[] = [
    { rp: [0, 0, 0], p: { horseBody: [0, 0, 0], torso: [0, 0, 0], head: [0, 0, 0], banner: [0, 0, 0], mountLegFL: [0, 0, 0], mountLegFR: [0, 0, 0], mountLegBL: [0, 0, 0], mountLegBR: [0, 0, 0] } },
    { rp: [0, -0.25, -0.1], p: { horseBody: [-0.3, 0, 0.6], torso: [-0.5, 0, 0.3], head: [-0.3, 0, 0], weaponR: [0.4, 0, 0], armR: [-0.5, 0, -0.5], armL: [-0.4, 0, 0.5], banner: [0.5, 0, 0.4], mountLegFL: [-0.2, 0, 0], mountLegFR: [0.2, 0, 0], mountLegBL: [0.25, 0, 0], mountLegBR: [-0.25, 0, 0] } },
    { rp: [0, -0.58, -0.15], p: { horseBody: [0, 0, 1.45], torso: [-0.6, 0, 0.4], head: [-0.4, 0.3, 0], weaponR: [0.7, 0.3, 0], armR: [-0.3, 0, -0.8], armL: [-0.3, 0, 0.9], banner: [0.8, 0, 0.6], mountLegFL: [-0.35, 0, 0], mountLegFR: [0.35, 0, 0], mountLegBL: [0.4, 0, 0], mountLegBR: [-0.4, 0, 0] } },
  ];
  return finishUnit(k, `${themeId}_char_fast_assault`, 'char.fast_assault', 'Kavaleri Berat Wei', {
    combatKind: 'sword',
    partParents: cavParents({ banner: true }),
    bones: cavBones({ banner: true }),
    customAnimations: buildAnims(null, rest, move, attack, death, { restDur: 1.8, moveDur: 0.64, attackDur: 0.74, deathDur: 0.95 }),
  });
}

export function buildMobileSkirmisher(themeId: string): P {
  const k = new WeiKit();
  buildHorse(k, { color: '#8a6340', mane: '#3a2717', cloth: WEI.blueHi, trim: WEI.gold, heavy: false });
  buildRider(k, { armor: '#3a67a8', tunic: '#24457c', helmet: WEI.blue, plume: WEI.cream, heavy: false });
  wBow(k, 'shieldL', [0.30, 1.55, 0.42], 0.52);
  wArrow(k, 'weaponR', CG);

  const restBase = { torso: [0.02, -0.05, 0], head: [-0.02, 0.05, 0], armL: [-0.25, 0.22, 0.04], forearmL: [-0.30, 0, 0], shieldL: [0.03, 0, 0], armR: [0.02, -0.12, -0.03], forearmR: [-0.12, 0, 0], weaponR: [0.02, 0, 0], legL: [0, 0, 0], shinL: [0, 0, 0], legR: [0, 0, 0], shinR: [0, 0, 0] };
  const restPer: Record<string, number[]>[] = [
    { horseNeck: [0.02, 0, 0], horseHead: [-0.02, 0, 0.02], horseTail: [0.06, 0, 0.05] },
    { torso: [0.04, -0.05, 0], head: [-0.04, 0.05, 0], horseNeck: [0.055, 0, 0], horseHead: [-0.05, 0, 0.02], horseTail: [-0.05, 0, -0.05], armL: [-0.28, 0.22, 0.05], forearmL: [-0.33, 0, 0], shieldL: [0.05, 0, 0] },
    { torso: [0.03, -0.05, 0], head: [-0.03, 0.05, 0], horseNeck: [0.03, 0, 0], horseHead: [-0.03, 0, 0.02], horseTail: [-0.02, 0, -0.02], armL: [-0.26, 0.22, 0.04], forearmL: [-0.31, 0, 0], shieldL: [0.035, 0, 0] },
    { horseNeck: [0.02, 0, 0], horseHead: [-0.02, 0, 0.02], horseTail: [0.06, 0, 0.05] },
  ];
  const restRps = [[0, 0, 0], [0, 0.012, 0], [0, 0.004, 0], [0, 0, 0]];
  const rest: Key[] = [0, 1, 2, 3].map((i) => ({ rp: restRps[i], p: { ...restBase, ...restPer[i] } }));

  const moveBase = (i: number): Record<string, number[]> => {
    if (i === 1 || i === 3) {
      return {
        mountLegFL: [0, 0, 0], mountLegBR: [0, 0, 0], mountLegFR: [0, 0, 0], mountLegBL: [0, 0, 0],
        horseNeck: [0.02, 0, 0], horseHead: [-0.02, 0, 0], horseTail: [0, 0, 0],
        torso: [0.08, -0.05, 0], head: [-0.04, 0.05, 0], armL: [-0.25, 0.22, 0.05], forearmL: [-0.32, 0, 0], shieldL: [0.04, 0, 0], armR: [0.02, -0.12, -0.03], forearmR: [-0.14, 0, 0], weaponR: [0.03, 0, 0],
        legL: [0, 0, 0], shinL: [0, 0, 0], legR: [0, 0, 0], shinR: [0, 0, 0],
      };
    }
    const s = i === 0 ? 1 : -1;
    return {
      mountLegFL: [-0.5 * s, 0, 0], mountLegBR: [-0.5 * s, 0, 0], mountLegFR: [0.5 * s, 0, 0], mountLegBL: [0.5 * s, 0, 0],
      horseNeck: [0.10 * s, 0, 0], horseHead: [-0.05, 0, 0], horseTail: [0.15 * s, 0, 0.06 * s],
      torso: [0.12, 0.06 * s, 0], head: [-0.06, -0.05 * s, 0], armL: [-0.25, 0.22, 0.05], forearmL: [-0.32, 0, 0], shieldL: [0.05, 0, 0], armR: [0.02, -0.12, -0.03], forearmR: [-0.14, 0, 0], weaponR: [0.06, 0, 0],
      legL: [0.05 * s, 0, 0], shinL: [0.1, 0, 0], legR: [-0.05 * s, 0, 0], shinR: [0.1, 0, 0],
    };
  };
  const move: Key[] = [0, 1, 2, 3].map((i) => ({ rp: i === 1 || i === 3 ? [0, 0.08, 0] : [0, 0, 0], p: moveBase(i) }));

  const attack: Key[] = [
    { rp: [0, 0, 0], p: { torso: [0, -0.15, 0], head: [0.03, 0.15, 0], armL: [-0.25, 0.25, 0], forearmL: [-0.35, 0, 0], shieldL: [0, 0, 0], armR: [0.05, -0.15, 0], forearmR: [0, 0, 0], weaponR: [0, 0, 0], horseNeck: [0.03, 0, 0], horseHead: [-0.02, 0, 0], horseTail: [0.05, 0, 0.05], mountLegFL: [-0.08, 0, 0], mountLegFR: [0.08, 0, 0], mountLegBL: [-0.06, 0, 0], mountLegBR: [0.06, 0, 0], legL: [0, 0, 0], shinL: [0, 0, 0], legR: [0, 0, 0], shinR: [0, 0, 0] }, pos: { weaponR: [0, 0, 0] } },
    { rp: [0, 0, -0.02], p: { torso: [0, -0.42, 0], head: [0.03, 0.42, 0], armL: [-0.45, 0.45, 0], forearmL: [-0.15, 0, 0], shieldL: [0.05, 0.15, 0], armR: [-0.35, -0.35, 0], forearmR: [-0.25, 0, 0], weaponR: [0, 0, 0], horseNeck: [0.05, 0, 0], horseHead: [-0.03, 0, 0], horseTail: [0, 0, 0], mountLegFL: [-0.1, 0, 0], mountLegFR: [0.1, 0, 0], mountLegBL: [-0.08, 0, 0], mountLegBR: [0.08, 0, 0], legL: [-0.1, 0, 0], shinL: [0.06, 0, 0], legR: [0.12, 0, 0], shinR: [0.08, 0, 0] }, pos: { weaponR: [0, 0, -0.12] } },
    { rp: [0, 0, -0.02], p: { torso: [0, -0.45, 0], head: [0.03, 0.45, 0], armL: [-0.45, 0.45, 0], forearmL: [-0.12, 0, 0], shieldL: [0.05, 0.15, 0], armR: [-0.45, -0.75, 0], forearmR: [-1.0, 0, 0], weaponR: [0.05, 0, 0], horseNeck: [0.04, 0, 0], horseHead: [-0.02, 0, 0], horseTail: [-0.05, 0, -0.03], mountLegFL: [-0.1, 0, 0], mountLegFR: [0.1, 0, 0], mountLegBL: [-0.08, 0, 0], mountLegBR: [0.08, 0, 0], legL: [-0.12, 0, 0], shinL: [0.07, 0, 0], legR: [0.14, 0, 0], shinR: [0.09, 0, 0] }, pos: { weaponR: [0, 0, -0.40] } },
    { rp: [0, 0, 0.03], p: { torso: [0, -0.35, 0], head: [0.03, 0.35, 0], armL: [-0.42, 0.42, 0], forearmL: [-0.15, 0, 0], shieldL: [0.03, 0.12, 0], armR: [-0.20, -0.10, 0], forearmR: [-0.10, 0, 0], weaponR: [0, 0, 0], horseNeck: [0.07, 0, 0], horseHead: [-0.04, 0, 0], horseTail: [0.08, 0, 0.04], mountLegFL: [-0.12, 0, 0], mountLegFR: [0.12, 0, 0], mountLegBL: [-0.1, 0, 0], mountLegBR: [0.1, 0, 0], legL: [-0.08, 0, 0], shinL: [0.05, 0, 0], legR: [0.1, 0, 0], shinR: [0.07, 0, 0] }, pos: { weaponR: [0, 0, 0.35] } },
  ];
  const death: Key[] = [
    { rp: [0, 0, 0], p: { horseBody: [0, 0, 0], torso: [0, 0, 0], head: [0, 0, 0], mountLegFL: [0, 0, 0], mountLegFR: [0, 0, 0], mountLegBL: [0, 0, 0], mountLegBR: [0, 0, 0] } },
    { rp: [0, -0.25, -0.1], p: { horseBody: [-0.3, 0, 0.6], torso: [-0.5, 0, 0.3], head: [-0.3, 0, 0], weaponR: [0.4, 0, 0], armR: [-0.5, 0, -0.5], armL: [-0.4, 0, 0.5], shieldL: [0, 0, 0.3], mountLegFL: [-0.2, 0, 0], mountLegFR: [0.2, 0, 0], mountLegBL: [0.25, 0, 0], mountLegBR: [-0.25, 0, 0] } },
    { rp: [0, -0.58, -0.15], p: { horseBody: [0, 0, 1.45], torso: [-0.6, 0, 0.4], head: [-0.4, 0.3, 0], weaponR: [0.7, 0.3, 0], armR: [-0.3, 0, -0.8], armL: [-0.3, 0, 0.9], shieldL: [0, 0, 0.7], mountLegFL: [-0.35, 0, 0], mountLegFR: [0.35, 0, 0], mountLegBL: [0.4, 0, 0], mountLegBR: [-0.4, 0, 0] } },
  ];
  return finishUnit(k, `${themeId}_char_mobile_skirmisher`, 'char.mobile_skirmisher', 'Pengintai Cepat Wei', {
    combatKind: 'bow',
    partParents: cavParents({ shield: true }),
    bones: cavBones({ shield: true }),
    customAnimations: buildAnims(null, rest, move, attack, death, { restDur: 1.8, moveDur: 0.64, attackDur: 0.76, deathDur: 0.95 }),
  });
}
