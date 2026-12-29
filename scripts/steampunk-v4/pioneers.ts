/** Steampunk specialists: explosive_ranged, special_ranged, fast_assault, mobile_skirmisher, field_medic. */
import { SP, SteamKit } from './kit.ts';
import { fitAndGround } from '../v4/contract.ts';
import {
  addHumanoid, addFlamer, addTeslaStaff, addMedicStaff, addLance, addRifle, addMuzzleFlash,
  humanoidParents, pickBones, completeParents,
} from './humanoid.ts';
import { clip, bipedRest, bipedMove, bipedDeath, humanoidBones, type Key, type V3 } from './anim.ts';
import type { P } from '../v4/kit.ts';

function finalizeBiped(
  k: SteamKit, id: string, registryId: string, name: string, rigKind: string, combatKind: string, b: number,
  clips: P[], opts: { shield?: boolean; muzzle?: boolean } = {}, category = 'character',
): P {
  const names = [...new Set(k.parts.map((p) => String(p.part)))];
  const base = humanoidParents(opts);
  if (names.includes('backpack')) base.backpack = 'torso';
  const parents = completeParents(k.parts, base);
  const bones = pickBones(humanoidBones(b), names.filter((n) => n !== 'backpack'));
  const asset = k.finish(id, registryId, name, category, rigKind, {
    ...(category === 'character' ? { combatKind } : {}), partParents: parents, bones, animations: [], customAnimations: clips,
  });
  fitAndGround(asset);
  return asset;
}

export function buildExplosiveRanged(): P {
  const k = new SteamKit();
  const j = addHumanoid(k, { helmet: 'engineer', armor: SP.copper, cloth: SP.ironLo, leather: SP.leatherLo, backpack: 'tank', glow: SP.fire });
  const muzzle = addFlamer(k, j.handR);
  addMuzzleFlash(k, muzzle, SP.fire, 0.22);
  const attack = clip('attack', 0.82, false, [
    { t: 0.0, rootPos: [0, 0, 0], hiddenParts: ['muzzleFlash'], parts: { torso: [0.06, -0.3, 0], head: [0, 0.18, 0], armR: [-0.55, -0.2, -0.1], forearmR: [-0.35, 0, 0], weaponR: [0.05, 0, 0], armL: [-0.75, 0.28, 0.15], forearmL: [-0.35, 0, 0], legL: [-0.15, 0, 0], shinL: [0.1, 0, 0], legR: [0.2, 0, 0], shinR: [0.14, 0, 0] } },
    { t: 0.33, rootPos: [0, 0.02, -0.06], partsVisible: { muzzleFlash: true }, parts: { torso: [-0.08, -0.35, 0], head: [-0.04, 0.22, 0], armR: [-0.75, -0.2, -0.12], forearmR: [-0.45, 0, 0], weaponR: [-0.15, 0, 0], armL: [-0.9, 0.3, 0.15], forearmL: [-0.3, 0, 0], legL: [-0.2, 0, 0], shinL: [0.12, 0, 0], legR: [0.26, 0, 0], shinR: [0.18, 0, 0] } },
    { t: 0.67, rootPos: [0, -0.01, -0.12], partsVisible: { muzzleFlash: true }, parts: { torso: [-0.15, -0.32, 0], head: [-0.06, 0.2, 0], armR: [-0.9, -0.18, -0.12], forearmR: [-0.55, 0, 0], weaponR: [-0.25, 0, 0], armL: [-0.95, 0.3, 0.15], forearmL: [-0.3, 0, 0], legL: [-0.24, 0, 0], shinL: [0.14, 0, 0], legR: [0.28, 0, 0], shinR: [0.2, 0, 0] } },
    { t: 1.0, rootPos: [0, 0, -0.03], hiddenParts: ['muzzleFlash'], parts: { torso: [0.05, -0.3, 0], head: [0, 0.18, 0], armR: [-0.62, -0.2, -0.1], forearmR: [-0.4, 0, 0], weaponR: [0, 0, 0], armL: [-0.8, 0.28, 0.15], forearmL: [-0.32, 0, 0], legL: [-0.16, 0, 0], shinL: [0.1, 0, 0], legR: [0.2, 0, 0], shinR: [0.14, 0, 0] } },
  ]);
  const hold: Record<string, V3> = { armR: [-0.42, -0.16, -0.08], forearmR: [-0.28, 0, 0], weaponR: [0.03, 0, 0], armL: [-0.55, 0.25, 0.12], forearmL: [-0.3, 0, 0] };
  return finalizeBiped(k, 'steampunk_char_explosive_ranged', 'char.explosive_ranged', 'Penembak Api Peledak', 'biped', 'pistol', j.b, [
    bipedRest({ muzzle: true, hold }), bipedMove({ muzzle: true, hold }), attack, bipedDeath({ muzzle: true, hold }),
  ], { muzzle: true });
}

export function buildSpecialRanged(): P {
  const k = new SteamKit();
  const j = addHumanoid(k, { helmet: 'engineer', armor: SP.brass, cloth: SP.clothBlue, coat: SP.clothBlue, backpack: 'coil', glow: SP.cyan });
  const muzzle = addTeslaStaff(k, j.handR);
  addMuzzleFlash(k, muzzle, SP.cyan, 0.2);
  // copper shoulder coils / epaulettes
  for (const sx of [-1, 1]) k.torus('torso', sx * 0.3, 1.55, 0, 0.07, 0.03, SP.brassHi, { metalness: 0.65 });
  const attack = clip('attack', 0.9, false, [
    { t: 0.0, rootPos: [0, 0, 0], hiddenParts: ['muzzleFlash'], parts: { torso: [0.05, -0.25, 0], head: [0, 0.2, 0], armR: [-0.5, -0.2, -0.12], forearmR: [-0.45, 0, 0], weaponR: [0.05, 0, 0], armL: [-0.55, 0.25, 0.2], forearmL: [-0.3, 0, 0], legL: [-0.12, 0, 0], shinL: [0.08, 0, 0], legR: [0.16, 0, 0], shinR: [0.1, 0, 0] } },
    { t: 0.33, rootPos: [0, 0.06, -0.05], hiddenParts: ['muzzleFlash'], parts: { torso: [-0.15, -0.35, 0], head: [-0.1, 0.3, 0], armR: [-1.8, -0.2, -0.2], forearmR: [-0.5, 0, 0], weaponR: [-0.35, 0, 0], armL: [-1.25, 0.3, 0.3], forearmL: [-0.35, 0, 0], legL: [-0.15, 0, 0], shinL: [0.1, 0, 0], legR: [0.2, 0, 0], shinR: [0.14, 0, 0] } },
    { t: 0.67, rootPos: [0, 0.08, 0.04], partsVisible: { muzzleFlash: true }, parts: { torso: [-0.22, -0.3, 0], head: [-0.14, 0.32, 0], armR: [-2.5, -0.15, -0.2], forearmR: [-0.35, 0, 0], weaponR: [-0.2, 0, 0], armL: [-1.55, 0.3, 0.35], forearmL: [-0.3, 0, 0], legL: [-0.1, 0, 0], shinL: [0.08, 0, 0], legR: [0.14, 0, 0], shinR: [0.08, 0, 0] } },
    { t: 1.0, rootPos: [0, 0.02, 0.02], hiddenParts: ['muzzleFlash'], parts: { torso: [0.02, -0.22, 0], head: [-0.04, 0.2, 0], armR: [-1.15, -0.15, -0.12], forearmR: [-0.35, 0, 0], weaponR: [0.12, 0, 0], armL: [-0.8, 0.25, 0.2], forearmL: [-0.3, 0, 0], legL: [-0.12, 0, 0], shinL: [0.08, 0, 0], legR: [0.16, 0, 0], shinR: [0.1, 0, 0] } },
  ]);
  const hold: Record<string, V3> = { armR: [-0.42, -0.18, -0.1], forearmR: [-0.4, 0, 0], weaponR: [0.04, 0, 0] };
  return finalizeBiped(k, 'steampunk_char_special_ranged', 'char.special_ranged', 'Spesialis Petir Uap', 'biped', 'pistol', j.b, [
    bipedRest({ muzzle: true, hold }), bipedMove({ muzzle: true, hold }), attack, bipedDeath({ muzzle: true, hold }),
  ], { muzzle: true });
}

// ---------------- Clockwork cavalry ----------------

interface HorseOpts {
  heavy: boolean;
  armor: string;
  trim: string;
  glow: string;
  bodyY?: number;
}

function addClockworkHorse(k: SteamKit, o: HorseOpts): { bodyY: number; bw: number; bh: number; bl: number } {
  const heavy = o.heavy;
  const bodyY = o.bodyY ?? (heavy ? 1.08 : 1.04);
  const bw = heavy ? 0.34 : 0.28;
  const bh = heavy ? 0.34 : 0.28;
  const bl = heavy ? 0.66 : 0.6;
  // torso shell
  k.ell('horseBody', 0, bodyY, -0.02, bw, bh, bl, o.armor, { radialSegs: 12, heightSegs: 7, metalness: 0.48, roughness: 0.42 });
  k.ell('horseBody', 0, bodyY - 0.1, 0.0, bw * 0.88, bh * 0.72, bl * 0.88, SP.iron, { radialSegs: 10, heightSegs: 6, metalness: 0.45, roughness: 0.5 });
  k.box('horseBody', 0, bodyY + 0.01, 0.43, bw * 1.86, 0.4, 0.3, SP.brassHi, { bevel: 0.06, metalness: 0.52, roughness: 0.4 });
  k.rivetsZ('horseBody', -bw * 0.6, bw * 0.6, bodyY + 0.12, 0.595, 4, SP.brassLo, 0.03);
  // saddle + blanket
  k.box('horseBody', 0, bodyY + bh - 0.03, -0.06, bw * 1.55, 0.1, 0.6, SP.leatherLo, { bevel: 0.035 });
  k.box('horseBody', 0, bodyY + bh + 0.025, -0.06, bw * 1.9, 0.055, 0.5, heavy ? SP.clothRed : SP.clothTeal, { bevel: 0.02, roughness: 0.82 });
  for (const sx of [-1, 1]) {
    k.gear('horseBody', sx * (bw + 0.01), bodyY, 0.08, heavy ? 0.19 : 0.15, 10, 0.06, SP.brassHi, 'x');
    k.gear('horseBody', sx * (bw + 0.01), bodyY - 0.13, -0.24, heavy ? 0.12 : 0.1, 8, 0.05, o.trim, 'x');
    k.pipe('horseBody', [[sx * 0.15, bodyY + 0.18, -0.42], [sx * 0.18, bodyY + 0.46, -0.62], [sx * 0.2, bodyY + 0.68, -0.68]], 0.046, SP.ironHi, { metalness: 0.55 });
  }
  k.smoke('horseBody', 0.2, bodyY + 0.74, -0.7, 0.07, 2);
  // neck
  k.cylBetween('horseNeck', 0, bodyY + 0.08, 0.46, 0, bodyY + 0.5, 0.78, 0.2, 0.14, o.armor, { radialSegments: 10, metalness: 0.48, roughness: 0.42 });
  for (let i = 0; i < 3; i++) k.box('horseNeck', 0, bodyY + 0.32 + i * 0.11, 0.58 + i * 0.09, 0.075, 0.14, 0.17, SP.ironHi, { rot: [-0.5, 0, 0], bevel: 0.025, metalness: 0.45 });
  k.torus('horseNeck', 0, bodyY + 0.43, 0.73, 0.155, 0.036, SP.brassHi, { rot: [0.85, 0, 0], metalness: 0.62 });
  // head
  k.taper('horseHead', 0, bodyY + 0.36, 0.93, 0.22, 0.38, 0.14, 0.26, 0.22, o.armor, { metalness: 0.48, roughness: 0.42 });
  k.box('horseHead', 0, bodyY + 0.34, 1.13, 0.19, 0.17, 0.26, SP.ironHi, { bevel: 0.04, metalness: 0.5 });
  k.box('horseHead', 0, bodyY + 0.27, 1.12, 0.2, 0.05, 0.24, SP.brassLo, { bevel: 0.015, metalness: 0.58 });
  for (const sx of [-1, 1]) {
    k.ell('horseHead', sx * 0.115, bodyY + 0.46, 1.0, 0.03, 0.032, 0.035, o.glow, { emissive: true, emissiveIntensity: 1.9, radialSegs: 6, heightSegs: 4 });
    k.cylBetween('horseHead', sx * 0.09, bodyY + 0.56, 0.9, sx * 0.11, bodyY + 0.7, 0.86, 0.045, 0.035, o.armor, { radialSegments: 6 });
  }
  k.gear('horseHead', 0, bodyY + 0.5, 0.84, 0.085, 8, 0.05, o.trim, 'x');
  // tail
  k.tube('horseTail', [[0, bodyY + 0.18, -0.58, 0.055], [0, bodyY - 0.02, -0.8, 0.048], [0, bodyY - 0.34, -0.88, 0.04]], SP.copper, { radialSegments: 7, metalness: 0.5 });
  k.ell('horseTail', 0, bodyY - 0.4, -0.9, 0.08, 0.13, 0.08, SP.ironHi, { radialSegs: 6, heightSegs: 4, metalness: 0.5 });
  // four mount legs
  const legs: Array<[string, number, number, boolean]> = [
    ['mountLegFL', 0.22, 0.42, true], ['mountLegFR', -0.22, 0.42, true],
    ['mountLegBL', 0.24, -0.46, false], ['mountLegBR', -0.24, -0.46, false],
  ];
  for (const [name, x, z, front] of legs) {
    const zk = z + (front ? 0.05 : -0.05);
    k.cylBetween(name, x, bodyY - 0.2, z, x, 0.52, zk, 0.088, 0.068, o.armor, { radialSegments: 8, metalness: 0.48, roughness: 0.42 });
    k.gear(name, x + Math.sign(x) * 0.06, 0.52, zk, 0.085, 8, 0.055, o.trim, 'x');
    k.cylBetween(name, x, 0.52, zk, x, 0.1, z + (front ? 0.02 : 0), 0.062, 0.055, SP.ironHi, { radialSegments: 8, metalness: 0.5 });
    k.box(name, x, 0.06, z + 0.06, 0.19, 0.12, 0.28, SP.ironLo, { bevel: 0.03 });
    k.ell(name, x, 0.07, z + 0.19, 0.085, 0.065, 0.055, o.trim, { radialSegs: 6, heightSegs: 4, metalness: 0.6 });
  }
  return { bodyY, bw, bh, bl };
}

function addRider(k: SteamKit, o: { heavy: boolean; helmet: 'knight' | 'goggles'; armor: string; cloth: string; glow: string }): { handR: V3; handL: V3 } {
  const heavy = o.heavy;
  const x = heavy ? 0.28 : 0.26, fx = heavy ? 0.365 : 0.35;
  // pelvis + torso
  k.ell('pelvis', 0, 1.42, -0.08, 0.175, 0.1, 0.13, SP.leather, { radialSegs: 10, heightSegs: 6 });
  k.box('pelvis', 0, 1.47, -0.08, 0.37, 0.075, 0.27, SP.leatherLo, { bevel: 0.025 });
  k.taper('pelvis', 0, 1.1, -0.1, 0.48, 0.38, 0.34, 0.27, 0.36, o.cloth, { roughness: 0.85 });
  k.taper('torso', 0, 1.46, -0.08, 0.34, 0.23, 0.43, 0.28, 0.5, o.armor, { roughness: 0.48, metalness: 0.42 });
  k.box('torso', 0, 1.78, 0.055, 0.31, 0.26, 0.075, SP.brassLo, { bevel: 0.03, metalness: 0.5, roughness: 0.44 });
  k.gear('torso', 0, 1.78, 0.105, 0.08, 9, 0.045, SP.brassHi, 'z');
  k.rivetsZ('torso', -0.11, 0.11, 1.88, 0.105, 4, SP.brassHi, 0.024);
  k.torus('torso', 0, 1.97, -0.08, 0.17, 0.045, SP.leather, { roughness: 0.8 });
  // head
  k.cyl('head', 0, 1.95, -0.09, 0.085, 0.08, 0.11, SP.leatherLo, { radialSegments: 8 });
  if (o.helmet === 'knight') {
    k.polyLathe('head', 0, -0.07, [[0.16, 0], [0.2, 0.06], [0.21, 0.16], [0.18, 0.26], [0.09, 0.33], [0.035, 0.36]], o.armor, { y0: 2.0, radialSegments: 12, metalness: 0.5, roughness: 0.4 });
    k.box('head', 0, 2.15, 0.085, 0.3, 0.07, 0.065, SP.ironLo, { bevel: 0.02 });
    for (const sx of [-1, 1]) {
      k.ell('head', sx * 0.068, 2.155, 0.122, 0.034, 0.022, 0.02, o.glow, { emissive: true, emissiveIntensity: 1.8, radialSegs: 6, heightSegs: 4 });
      k.gear('head', sx * 0.205, 2.18, -0.07, 0.062, 8, 0.04, SP.brassHi, 'x');
    }
    k.box('head', 0, 2.35, -0.09, 0.05, 0.085, 0.32, SP.brassHi, { bevel: 0.02, metalness: 0.62 });
  } else {
    k.ell('head', 0, 2.16, -0.08, 0.165, 0.16, 0.165, SP.leather, { radialSegs: 10, heightSegs: 6 });
    k.box('head', 0, 2.08, -0.01, 0.21, 0.15, 0.2, SP.canvasLo, { bevel: 0.035 });
    for (const sx of [-1, 1]) {
      k.cylBetween('head', sx * 0.072, 2.19, 0.04, sx * 0.072, 2.19, 0.14, 0.058, 0.058, SP.brass, { radialSegments: 10, metalness: 0.62 });
      k.ell('head', sx * 0.072, 2.19, 0.143, 0.043, 0.043, 0.022, o.glow, { emissive: true, emissiveIntensity: 1.8, radialSegs: 8, heightSegs: 4 });
    }
    k.box('head', 0, 2.19, 0.015, 0.32, 0.045, 0.05, SP.leatherLo, { bevel: 0.015 });
    k.gear('head', 0, 2.325, -0.08, 0.065, 8, 0.045, SP.brassHi, 'y');
  }
  // arms
  for (const side of [1, -1] as const) {
    const arm = side > 0 ? 'armL' : 'armR';
    const fore = side > 0 ? 'forearmL' : 'forearmR';
    k.cylBetween(arm, side * x, 1.9, -0.06, side * (x + 0.07), 1.68, 0.06, 0.085, 0.072, o.cloth, { radialSegments: 8 });
    k.ell(arm, side * (x + 0.025), 1.92, -0.06, 0.13, 0.095, 0.14, o.armor, { radialSegs: 8, heightSegs: 5, metalness: 0.5, roughness: 0.42 });
    k.ell(arm, side * (x + 0.04), 1.955, -0.05, 0.058, 0.044, 0.068, SP.brassHi, { radialSegs: 6, heightSegs: 4, metalness: 0.62 });
    k.cylBetween(fore, side * (x + 0.07), 1.68, 0.06, side * fx, 1.48, 0.25, 0.078, 0.066, SP.leather, { radialSegments: 8 });
    k.cylBetween(fore, side * (x + 0.075), 1.65, 0.085, side * fx, 1.51, 0.225, 0.085, 0.075, o.armor, { radialSegments: 8, metalness: 0.5 });
    k.ell(fore, side * fx, 1.47, 0.27, 0.072, 0.075, 0.075, SP.leatherLo, { radialSegs: 8, heightSegs: 5 });
    // legs hugging the horse
    const leg = side > 0 ? 'legL' : 'legR';
    const shin = side > 0 ? 'shinL' : 'shinR';
    k.cylBetween(leg, side * 0.15, 1.4, -0.06, side * 0.31, 1.14, 0.12, 0.1, 0.085, o.cloth, { radialSegments: 8 });
    k.box(leg, side * 0.23, 0.72, 0.06, 0.15, 0.26, 0.2, SP.leatherLo, { bevel: 0.03 });
    k.cylBetween(shin, side * 0.31, 1.14, 0.12, side * 0.33, 0.84, 0.08, 0.082, 0.07, SP.ironHi, { radialSegments: 8, metalness: 0.42 });
    k.taper(shin, side * 0.32, 0.86, 0.13, 0.15, 0.15, 0.13, 0.12, 0.2, o.armor, { metalness: 0.45, roughness: 0.45 });
    k.box(shin, side * 0.325, 0.8, 0.17, 0.17, 0.11, 0.3, SP.iron, { bevel: 0.03 });
  }
  return { handR: [-fx, 1.47, 0.27], handL: [fx, 1.47, 0.27] };
}

function cavalryClips(o: { horseBodyY: number; muzzle: boolean; attack: Key[]; hold?: Record<string, V3> }): P[] {
  const hide = o.muzzle ? { hiddenParts: ['muzzleFlash'] } : {};
  const hold = o.hold ?? {};
  const rest = clip('rest', 1.8, true, [0, 0.33, 0.67, 1.0].map((t, i) => {
    const up = i === 1 || i === 3;
    return {
      t, rootPos: [0, up ? 0.012 : 0, 0], ...hide,
      parts: { horseNeck: [up ? 0.04 : 0, 0, 0], horseHead: [up ? -0.03 : 0.02, 0, 0], horseTail: [0, 0, up ? 0.1 : -0.06], torso: [up ? 0.035 : 0.015, 0, 0], head: [0, 0, 0], weaponR: [0, 0, 0], ...hold },
    } as Key;
  }));
  const move = clip('move', 0.66, true, [
    { t: 0.0, rootPos: [0, 0, 0], ...hide, parts: { mountLegFL: [-0.46, 0, 0], mountLegBR: [-0.46, 0, 0], mountLegFR: [0.46, 0, 0], mountLegBL: [0.46, 0, 0], horseNeck: [0.08, 0, 0], torso: [0.08, 0.1, 0], horseTail: [0, 0, 0.12], weaponR: [0, 0, 0], ...hold } },
    { t: 0.33, rootPos: [0, 0.07, 0], ...hide, parts: { mountLegFL: [0, 0, 0], mountLegBR: [0, 0, 0], mountLegFR: [0, 0, 0], mountLegBL: [0, 0, 0], horseNeck: [0.02, 0, 0], torso: [0.04, 0, 0], horseTail: [0, 0, 0], weaponR: [0, 0, 0], ...hold } },
    { t: 0.67, rootPos: [0, 0, 0], ...hide, parts: { mountLegFL: [0.46, 0, 0], mountLegBR: [0.46, 0, 0], mountLegFR: [-0.46, 0, 0], mountLegBL: [-0.46, 0, 0], horseNeck: [-0.06, 0, 0], torso: [0.08, -0.1, 0], horseTail: [0, 0, -0.12], weaponR: [0, 0, 0], ...hold } },
    { t: 1.0, rootPos: [0, 0.07, 0], ...hide, parts: { mountLegFL: [0, 0, 0], mountLegBR: [0, 0, 0], mountLegFR: [0, 0, 0], mountLegBL: [0, 0, 0], horseNeck: [0.02, 0, 0], torso: [0.04, 0, 0], horseTail: [0, 0, 0], weaponR: [0, 0, 0], ...hold } },
  ]);
  const death = clip('death', 0.95, false, [
    { t: 0.0, rootPos: [0, 0, 0], ...hide, parts: { horseBody: [0, 0, 0], horseNeck: [0, 0, 0], torso: [0, 0, 0], head: [0, 0, 0], armL: [0, 0, 0], armR: [0, 0, 0], weaponR: [0, 0, 0], mountLegFL: [0, 0, 0], mountLegFR: [0, 0, 0], mountLegBL: [0, 0, 0], mountLegBR: [0, 0, 0] } },
    { t: 0.5, rootPos: [0, -0.25, -0.1], ...hide, parts: { horseBody: [-0.3, 0, 0.6], horseNeck: [-0.2, 0, 0.2], torso: [-0.5, 0, 0.3], head: [-0.3, 0, 0], armL: [-0.6, 0, 0.5], armR: [-0.5, 0, -0.5], weaponR: [0.3, 0, 0], mountLegFL: [-0.4, 0, 0.3], mountLegBR: [-0.4, 0, 0.3], mountLegFR: [0.4, 0, -0.2], mountLegBL: [0.4, 0, -0.2] } },
    { t: 1.0, rootPos: [0, -0.58, -0.15], ...hide, parts: { horseBody: [0, 0, 1.45], horseNeck: [0.2, 0, 0.4], torso: [-0.6, 0, 0.4], head: [-0.4, 0.3, 0], armL: [-0.2, 0, 0.9], armR: [-0.15, 0, -0.85], weaponR: [0.7, 0.3, 0], mountLegFL: [0.3, 0, 0.5], mountLegBR: [0.3, 0, 0.5], mountLegFR: [-0.25, 0, -0.3], mountLegBL: [-0.25, 0, -0.3] } },
  ]);
  return [rest, move, clip('attack', 0.85, false, o.attack), death];
}

function finalizeCavalry(
  k: SteamKit, id: string, registryId: string, name: string, combatKind: string, clips: P[], o: { muzzle: boolean; horseBodyY: number },
): P {
  const names = [...new Set(k.parts.map((p) => String(p.part)))];
  const base: Record<string, string | null> = {
    horseBody: null, horseNeck: 'horseBody', horseHead: 'horseNeck', horseTail: 'horseBody',
    mountLegFL: 'horseBody', mountLegFR: 'horseBody', mountLegBL: 'horseBody', mountLegBR: 'horseBody',
    pelvis: 'horseBody', torso: 'pelvis', head: 'torso',
    armL: 'torso', forearmL: 'armL', armR: 'torso', forearmR: 'armR', weaponR: 'forearmR',
    legL: 'pelvis', shinL: 'legL', legR: 'pelvis', shinR: 'legR',
  };
  if (o.muzzle) base.muzzleFlash = 'weaponR';
  const parents = completeParents(k.parts, base, 'horseBody');
  const bones: Record<string, { parent: string | null; pivot: V3 }> = {
    horseBody: { parent: null, pivot: [0, o.horseBodyY, 0] },
    horseNeck: { parent: 'horseBody', pivot: [0, o.horseBodyY + 0.08, 0.46] },
    horseHead: { parent: 'horseNeck', pivot: [0, o.horseBodyY + 0.36, 0.9] },
    horseTail: { parent: 'horseBody', pivot: [0, o.horseBodyY + 0.18, -0.58] },
    mountLegFL: { parent: 'horseBody', pivot: [0.22, o.horseBodyY - 0.2, 0.42] },
    mountLegFR: { parent: 'horseBody', pivot: [-0.22, o.horseBodyY - 0.2, 0.42] },
    mountLegBL: { parent: 'horseBody', pivot: [0.24, o.horseBodyY - 0.2, -0.46] },
    mountLegBR: { parent: 'horseBody', pivot: [-0.24, o.horseBodyY - 0.2, -0.46] },
    pelvis: { parent: 'horseBody', pivot: [0, 1.42, -0.08] },
    torso: { parent: 'pelvis', pivot: [0, 1.46, -0.08] },
    head: { parent: 'torso', pivot: [0, 2.0, -0.1] },
    armL: { parent: 'torso', pivot: [0.27, 1.9, -0.06] },
    forearmL: { parent: 'armL', pivot: [0.34, 1.68, 0.06] },
    armR: { parent: 'torso', pivot: [-0.27, 1.9, -0.06] },
    forearmR: { parent: 'armR', pivot: [-0.34, 1.68, 0.06] },
    weaponR: { parent: 'forearmR', pivot: [-0.36, 1.47, 0.27] },
    legL: { parent: 'pelvis', pivot: [0.15, 1.4, -0.06] },
    shinL: { parent: 'legL', pivot: [0.31, 1.14, 0.12] },
    legR: { parent: 'pelvis', pivot: [-0.15, 1.4, -0.06] },
    shinR: { parent: 'legR', pivot: [-0.31, 1.14, 0.12] },
  };
  if (o.muzzle) bones.muzzleFlash = { parent: 'weaponR', pivot: [-0.365, 1.47, 1.6] };
  const asset = k.finish(id, registryId, name, 'character', 'biped', {
    combatKind, partParents: parents, bones: pickBones(bones, names), animations: [], customAnimations: clips,
  });
  fitAndGround(asset);
  return asset;
}

export function buildFastAssault(): P {
  const k = new SteamKit();
  const horse = addClockworkHorse(k, { heavy: true, armor: SP.brass, trim: SP.brassHi, glow: SP.fire });
  const rider = addRider(k, { heavy: true, helmet: 'knight', armor: SP.brass, cloth: SP.clothRed, glow: SP.cyan });
  addLance(k, rider.handR);
  // armored barding plates along flanks
  for (const sx of [-1, 1]) {
    k.taper('horseBody', sx * (horse.bw + 0.015), horse.bodyY - 0.12, -0.08, 0.07, 0.78, 0.06, 0.6, 0.36, SP.ironHi, { metalness: 0.5, roughness: 0.45 });
    k.rivetsX('horseBody', sx * (horse.bw + 0.06), horse.bodyY + 0.02, -0.36, 0.2, 4, SP.brassHi, 0.03);
  }
  const attack: Key[] = [
    { t: 0.0, rootPos: [0, 0, -0.05], parts: { torso: [0.02, 0.3, 0], head: [0, -0.1, 0], armR: [0.35, 0.1, 0.1], forearmR: [-0.75, 0, 0], weaponR: [-0.15, 0, 0], horseNeck: [-0.05, 0, 0], horseBody: [0, 0, 0] }, partsPos: { weaponR: [0, 0, -0.2] } },
    { t: 0.33, rootPos: [0, 0.05, -0.12], parts: { torso: [-0.05, 0.5, 0], head: [0.04, -0.2, 0], armR: [0.1, 0.05, 0], forearmR: [-0.95, 0, 0], weaponR: [-0.25, 0, 0], horseNeck: [-0.2, 0, 0], horseBody: [-0.12, 0, 0] }, partsPos: { weaponR: [0, 0, -0.32] } },
    { t: 0.67, rootPos: [0, 0, 0.2], parts: { torso: [0.12, -0.15, 0], head: [-0.06, 0.1, 0], armR: [-0.4, -0.05, 0], forearmR: [-0.1, 0, 0], weaponR: [0.08, 0, 0], horseNeck: [0.12, 0, 0], horseBody: [0.06, 0, 0] }, partsPos: { weaponR: [0, 0, 0.45] } },
    { t: 1.0, rootPos: [0, 0.02, 0.32], parts: { torso: [0.18, -0.3, 0], head: [-0.08, 0.14, 0], armR: [-0.62, -0.1, 0], forearmR: [-0.02, 0, 0], weaponR: [0.12, 0, 0], horseNeck: [0.18, 0, 0], horseBody: [0.1, 0, 0] }, partsPos: { weaponR: [0, 0, 0.62] } },
  ];
  const hold: Record<string, V3> = { armR: [-0.12, 0, 0], forearmR: [-0.18, 0, 0], weaponR: [0.04, 0, 0] };
  const clips = cavalryClips({ horseBodyY: horse.bodyY, muzzle: false, attack, hold });
  return finalizeCavalry(k, 'steampunk_char_fast_assault', 'char.fast_assault', 'Kavaleri Kuda Uap', 'sword', clips, { muzzle: false, horseBodyY: horse.bodyY });
}

export function buildMobileSkirmisher(): P {
  const k = new SteamKit();
  const horse = addClockworkHorse(k, { heavy: false, armor: SP.copper, trim: SP.brassHi, glow: SP.cyan, bodyY: 1.04 });
  const rider = addRider(k, { heavy: false, helmet: 'goggles', armor: SP.brassLo, cloth: SP.clothOlive, glow: SP.cyan });
  const muzzle = addRifle(k, rider.handR, { long: false, scope: true, color: SP.copper });
  addMuzzleFlash(k, muzzle, SP.fire, 0.15);
  const hide = { hiddenParts: ['muzzleFlash'] };
  const attack: Key[] = [
    { t: 0.0, rootPos: [0, 0, 0], ...hide, parts: { torso: [0.05, -0.25, 0], head: [0, 0.12, 0], armR: [-0.6, -0.15, -0.1], forearmR: [-0.55, 0, 0], weaponR: [0.08, 0, 0], armL: [-0.55, 0.2, 0.1], forearmL: [-0.2, 0, 0], horseNeck: [0, 0, 0] } },
    { t: 0.33, rootPos: [0, 0.02, -0.04], partsVisible: { muzzleFlash: true }, parts: { torso: [-0.1, -0.3, 0], head: [-0.04, 0.14, 0], armR: [-0.85, -0.1, -0.1], forearmR: [-0.7, 0, 0], weaponR: [-0.16, 0, 0], armL: [-0.7, 0.2, 0.1], forearmL: [-0.2, 0, 0], horseNeck: [0.06, 0, 0] } },
    { t: 0.67, rootPos: [0, 0.01, -0.14], ...hide, parts: { torso: [-0.18, -0.22, 0], head: [-0.06, 0.16, 0], armR: [-1.0, -0.1, -0.1], forearmR: [-0.85, 0, 0], weaponR: [-0.36, 0, 0], armL: [-0.75, 0.2, 0.1], forearmL: [-0.2, 0, 0], horseNeck: [0.1, 0, 0] } },
    { t: 1.0, rootPos: [0, 0.02, -0.06], ...hide, parts: { torso: [0.02, -0.25, 0], head: [0, 0.12, 0], armR: [-0.72, -0.12, -0.1], forearmR: [-0.62, 0, 0], weaponR: [-0.05, 0, 0], armL: [-0.62, 0.2, 0.1], forearmL: [-0.2, 0, 0], horseNeck: [0.04, 0, 0] } },
  ];
  const hold: Record<string, V3> = { armR: [-0.52, -0.12, -0.08], forearmR: [-0.45, 0, 0], weaponR: [0.04, 0, 0], armL: [-0.5, 0.2, 0.1], forearmL: [-0.2, 0, 0] };
  const clips = cavalryClips({ horseBodyY: horse.bodyY, muzzle: true, attack, hold });
  return finalizeCavalry(k, 'steampunk_char_mobile_skirmisher', 'char.mobile_skirmisher', 'Pengintai Cepat Berkuda', 'rifle', clips, { muzzle: true, horseBodyY: horse.bodyY });
}

export function buildFieldMedic(): P {
  const k = new SteamKit();
  const j = addHumanoid(k, { helmet: 'tophat', armor: SP.brass, cloth: SP.clothTeal, coat: SP.clothTeal, leather: SP.leatherHi, backpack: 'medic', glow: SP.heal });
  const muzzle = addMedicStaff(k, j.handR);
  addMuzzleFlash(k, muzzle, SP.heal, 0.16);
  const attack = clip('attack', 0.95, false, [
    { t: 0.0, rootPos: [0, 0, 0], hiddenParts: ['muzzleFlash'], parts: { torso: [0.04, -0.2, 0], head: [0, 0.1, 0], armR: [-0.45, -0.15, -0.1], forearmR: [-0.5, 0, 0], weaponR: [0.05, 0, 0], armL: [-0.3, 0.2, 0.2], forearmL: [-0.2, 0, 0], legL: [-0.1, 0, 0], shinL: [0.08, 0, 0], legR: [0.14, 0, 0], shinR: [0.1, 0, 0] } },
    { t: 0.33, rootPos: [0, 0.02, 0], hiddenParts: ['muzzleFlash'], parts: { torso: [-0.06, -0.15, 0], head: [-0.15, 0.15, 0], armR: [-1.4, -0.15, -0.15], forearmR: [-0.7, 0, 0], weaponR: [-0.25, 0, 0], armL: [-0.75, 0.25, 0.3], forearmL: [-0.4, 0, 0], legL: [-0.12, 0, 0], shinL: [0.08, 0, 0], legR: [0.16, 0, 0], shinR: [0.1, 0, 0] } },
    { t: 0.67, rootPos: [0, 0.05, 0], partsVisible: { muzzleFlash: true }, parts: { torso: [-0.14, -0.1, 0], head: [-0.25, 0.12, 0], armR: [-2.2, -0.1, -0.15], forearmR: [-0.45, 0, 0], weaponR: [-0.15, 0, 0], armL: [-1.0, 0.25, 0.35], forearmL: [-0.45, 0, 0], legL: [-0.1, 0, 0], shinL: [0.08, 0, 0], legR: [0.14, 0, 0], shinR: [0.08, 0, 0] } },
    { t: 1.0, rootPos: [0, 0.02, 0], hiddenParts: ['muzzleFlash'], parts: { torso: [-0.08, -0.12, 0], head: [-0.1, 0.12, 0], armR: [-1.6, -0.12, -0.15], forearmR: [-0.55, 0, 0], weaponR: [-0.05, 0, 0], armL: [-0.8, 0.25, 0.3], forearmL: [-0.4, 0, 0], legL: [-0.1, 0, 0], shinL: [0.08, 0, 0], legR: [0.14, 0, 0], shinR: [0.1, 0, 0] } },
  ]);
  const hold: Record<string, V3> = { armR: [-0.35, -0.14, -0.08], forearmR: [-0.4, 0, 0], weaponR: [0.04, 0, 0] };
  const asset = finalizeBiped(k, 'steampunk_support_field_medic', 'support.field_medic', 'Dukun Medis Uap', 'biped', 'unarmed', j.b, [
    bipedRest({ muzzle: true, hold }), bipedMove({ muzzle: true, hold }), attack, bipedDeath({ muzzle: true, hold }),
  ], { muzzle: true }, 'character');
  // registryId support.field_medic maps to siege kind; entry assetKind is handled by the generator.
  return asset;
}
