/**
 * Kerajaan Doraemon — characters, cavalry, medic and siege engines.
 */
import { V4Kit } from '../v4/kit.ts';
import type { P } from '../v4/kit.ts';
import { fitAndGround } from '../v4/contract.ts';
import {
  C, anim, doraHead, doraHumanoid, BIPED_BONES, BIPED_PARENTS,
  sword, roundShield, spear, hammer, bow, rifle, medicStaff,
  restKit, moveKit, deathKit, polyStar, polyRect, shade,
} from './kit.ts';

function addHidden(kfs: P[], parts: string[]): P[] {
  return kfs.map((k) => ({ ...k, hiddenParts: parts }));
}
function addVisible(kfs: P[], visibleOn: number[], names: string[]): P[] {
  return kfs.map((k, i) => {
    if (visibleOn.includes(i)) return { ...k, partsVisible: Object.fromEntries(names.map((n) => [n, true])) };
    return { ...k, hiddenParts: names };
  });
}

function finishChar(k: V4Kit, id: string, registryId: string, name: string, combatKind: string, partParents: P, bones: P, customs: P[]): P {
  k.parts.length; // noop
  return k.finish(id, registryId, name, 'character', 'biped', {
    combatKind,
    partParents,
    bones,
    animations: [],
    customAnimations: customs,
  });
}

// ---------- shared humanoid combat clips ----------

function swordAttack(): P[] {
  return [
    { t: 0.0, rootPos: [0, 0.0, -0.05], parts: { torso: [-0.12, -0.45, 0], head: [0.05, 0.35, 0], armR: [-2.25, -0.20, -0.20], forearmR: [-0.50, 0, 0], weaponR: [-0.25, 0, 0], armL: [-0.45, 0.15, 0.25], forearmL: [-0.85, 0, 0], legL: [0.15, 0, 0], legR: [-0.22, 0, 0], shinL: [0.10, 0, 0], shinR: [0.15, 0, 0] } },
    { t: 0.33, rootPos: [0, 0.04, 0.08], parts: { torso: [0.05, 0.10, 0], head: [-0.05, -0.08, 0], armR: [-1.30, 0, 0], forearmR: [-0.30, 0, 0], weaponR: [0.05, 0, 0], armL: [-0.30, 0.05, 0.20], forearmL: [-0.75, 0, 0], legL: [-0.25, 0, 0], legR: [0.22, 0, 0], shinL: [0.15, 0, 0], shinR: [0.25, 0, 0] } },
    { t: 0.67, rootPos: [0, 0.0, 0.14], parts: { torso: [0.30, 0.38, 0], head: [-0.20, -0.28, 0], armR: [0.55, 0.10, 0.10], forearmR: [-0.10, 0, 0], weaponR: [0.35, 0, 0], armL: [0.30, -0.10, 0.25], forearmL: [-0.55, 0, 0], legL: [-0.36, 0, 0], legR: [0.30, 0, 0], shinL: [0.22, 0, 0], shinR: [0.20, 0, 0] } },
    { t: 1.0, rootPos: [0, -0.03, 0.12], parts: { torso: [0.40, 0.46, 0], head: [-0.28, -0.34, 0], armR: [0.95, 0.10, 0.10], forearmR: [0, 0, 0], weaponR: [0.55, 0, 0], armL: [0.42, -0.14, 0.22], forearmL: [-0.50, 0, 0], legL: [-0.38, 0, 0], legR: [0.32, 0, 0], shinL: [0.24, 0, 0], shinR: [0.22, 0, 0] } },
  ];
}

function spearAttack(): P[] {
  return [
    { t: 0.0, rootPos: [0, 0.0, -0.06], partsPos: { weaponR: [0, 0, -0.26] }, parts: { torso: [-0.12, -0.32, 0], head: [0.06, 0.24, 0], armR: [-1.02, -0.10, -0.12], forearmR: [-1.10, 0, 0], weaponR: [0.15, 0, 0], armL: [-0.75, 0.20, 0.18], forearmL: [-1.0, 0, 0], legL: [0.18, 0, 0], legR: [-0.20, 0, 0], shinL: [0.12, 0, 0], shinR: [0.18, 0, 0] } },
    { t: 0.33, rootPos: [0, 0.03, 0.06], partsPos: { weaponR: [0, 0, -0.05] }, parts: { torso: [-0.02, 0.04, 0], head: [0, -0.04, 0], armR: [-0.88, -0.05, -0.10], forearmR: [-0.72, 0, 0], weaponR: [0.05, 0, 0], armL: [-0.65, 0.14, 0.15], forearmL: [-0.95, 0, 0], legL: [-0.12, 0, 0], legR: [0.12, 0, 0], shinL: [0.10, 0, 0], shinR: [0.14, 0, 0] } },
    { t: 0.67, rootPos: [0, 0.0, 0.18], partsPos: { weaponR: [0, 0, 0.50] }, parts: { torso: [0.26, 0.26, 0], head: [-0.16, -0.20, 0], armR: [-0.22, 0.02, 0], forearmR: [-0.18, 0, 0], weaponR: [0, 0, 0], armL: [-0.35, 0.05, 0.15], forearmL: [-0.85, 0, 0], legL: [-0.42, 0, 0], legR: [0.32, 0, 0], shinL: [0.24, 0, 0], shinR: [0.20, 0, 0] } },
    { t: 1.0, rootPos: [0, -0.02, 0.16], partsPos: { weaponR: [0, 0, 0.40] }, parts: { torso: [0.32, 0.30, 0], head: [-0.20, -0.24, 0], armR: [0.05, 0.04, 0], forearmR: [-0.10, 0, 0], weaponR: [0, 0, 0], armL: [-0.28, 0.02, 0.15], forearmL: [-0.80, 0, 0], legL: [-0.44, 0, 0], legR: [0.34, 0, 0], shinL: [0.26, 0, 0], shinR: [0.22, 0, 0] } },
  ];
}

function hammerAttack(): P[] {
  return [
    { t: 0.0, rootPos: [0, 0.02, -0.08], parts: { torso: [-0.38, -0.12, 0], head: [0.18, 0.10, 0], armR: [-2.55, -0.12, -0.14], forearmR: [-0.42, 0, 0], weaponR: [-0.32, 0, 0], armL: [-0.85, 0.20, 0.26], forearmL: [-0.90, 0, 0], legL: [0.20, 0, 0], legR: [-0.24, 0, 0], shinL: [0.14, 0, 0], shinR: [0.20, 0, 0] } },
    { t: 0.33, rootPos: [0, 0.06, 0.04], parts: { torso: [-0.12, 0, 0], head: [0.06, 0, 0], armR: [-2.05, 0, 0], forearmR: [-0.22, 0, 0], weaponR: [0, 0, 0], armL: [-0.60, 0.10, 0.22], forearmL: [-0.70, 0, 0], legL: [-0.10, 0, 0], legR: [0.10, 0, 0], shinL: [0.12, 0, 0], shinR: [0.16, 0, 0] } },
    { t: 0.67, rootPos: [0, -0.04, 0.16], parts: { torso: [0.46, 0.16, 0], head: [-0.28, -0.12, 0], armR: [-0.42, 0.05, 0], forearmR: [-0.10, 0, 0], weaponR: [0.25, 0, 0], armL: [0.22, -0.10, 0.24], forearmL: [-0.45, 0, 0], legL: [-0.42, 0, 0], legR: [0.32, 0, 0], shinL: [0.26, 0, 0], shinR: [0.22, 0, 0] } },
    { t: 1.0, rootPos: [0, -0.08, 0.16], parts: { torso: [0.58, 0.20, 0], head: [-0.34, -0.16, 0], armR: [0.16, 0.05, 0], forearmR: [0, 0, 0], weaponR: [0.36, 0, 0], armL: [0.36, -0.14, 0.22], forearmL: [-0.40, 0, 0], legL: [-0.44, 0, 0], legR: [0.34, 0, 0], shinL: [0.28, 0, 0], shinR: [0.24, 0, 0] } },
  ];
}

function bowAttack(): P[] {
  return [
    { t: 0.0, rootPos: [0, 0, -0.02], parts: { torso: [0, -0.45, 0], head: [0, 0.36, 0], armL: [-1.38, 0.10, 0.10], forearmL: [-0.10, 0, 0], armR: [-1.50, -0.10, -0.20], forearmR: [-0.60, 0, 0], weaponR: [0.55, 0, 0], legL: [0.08, 0, 0], legR: [-0.10, 0, 0], shinL: [0.05, 0, 0], shinR: [0.10, 0, 0] } },
    { t: 0.33, rootPos: [0, 0.02, -0.04], parts: { torso: [-0.05, -0.56, 0], head: [0.04, 0.45, 0], armL: [-1.48, 0.05, 0.05], forearmL: [-0.05, 0, 0], armR: [-1.78, -0.16, -0.25], forearmR: [-1.45, 0, 0], weaponR: [0.95, 0, 0], legL: [0.10, 0, 0], legR: [-0.12, 0, 0], shinL: [0.06, 0, 0], shinR: [0.12, 0, 0] } },
    { t: 0.67, rootPos: [0, 0, 0.06], parts: { torso: [0.05, 0.12, 0], head: [-0.04, -0.10, 0], armL: [-1.42, 0, 0], forearmL: [-0.05, 0, 0], armR: [-1.58, 0.05, 0], forearmR: [-0.22, 0, 0], weaponR: [0.05, 0, 0], legL: [-0.16, 0, 0], legR: [0.18, 0, 0], shinL: [0.10, 0, 0], shinR: [0.14, 0, 0] } },
    { t: 1.0, rootPos: [0, 0, 0.02], parts: { torso: [0.08, 0.22, 0], head: [-0.06, -0.18, 0], armL: [-1.22, 0, 0.05], forearmL: [-0.20, 0, 0], armR: [-1.10, 0.10, 0], forearmR: [-0.50, 0, 0], weaponR: [0.20, 0, 0], legL: [-0.10, 0, 0], legR: [0.12, 0, 0], shinL: [0.08, 0, 0], shinR: [0.10, 0, 0] } },
  ];
}

function gunAttack(recoil: number, barrelPitch: number): P[] {
  const aim = {
    torso: [-0.05, -0.15, 0], head: [0.02, 0.12, 0],
    armR: [-1.15, -0.05, -0.18], forearmR: [-0.35, 0, 0], weaponR: [1.05, 0, 0],
    armL: [-1.15, 0.10, 0.28], forearmL: [-0.78, 0, 0],
    legL: [-0.12, 0, 0], legR: [0.14, 0, 0], shinL: [0.10, 0, 0], shinR: [0.14, 0, 0],
  };
  return [
    { t: 0.0, rootPos: [0, 0, -0.02], parts: { ...aim, torso: [-0.08, -0.18, 0], armR: [-1.18, -0.05, -0.18] } },
    { t: 0.33, rootPos: [0, 0.02, -0.06 - recoil], parts: { ...aim, torso: [0.14, -0.04, 0], head: [-0.08, 0.05, 0], armR: [-1.38, -0.04, -0.15], forearmR: [-0.52, 0, 0], weaponR: [0.82 + barrelPitch, 0, 0], armL: [-1.26, 0.10, 0.25], forearmL: [-0.82, 0, 0] } },
    { t: 0.67, rootPos: [0, 0.0, -0.02 - recoil * 0.4], parts: { ...aim, torso: [-0.12, -0.10, 0], armR: [-1.06, -0.05, -0.18], weaponR: [1.16 + barrelPitch, 0, 0] } },
    { t: 1.0, rootPos: [0, 0, 0], parts: { ...aim, torso: [-0.03, -0.14, 0], armR: [-1.12, -0.05, -0.18], weaponR: [1.07, 0, 0] } },
  ];
}

function medicAttack(): P[] {
  return [
    { t: 0.0, rootPos: [0, 0, 0], parts: { torso: [-0.06, -0.12, 0], head: [0.02, 0.10, 0], armR: [-0.90, -0.05, -0.14], forearmR: [-0.60, 0, 0], weaponR: [0.45, 0, 0], armL: [-0.55, 0.12, 0.20], forearmL: [-0.75, 0, 0], legL: [0, 0, 0], legR: [0, 0, 0], shinL: [0, 0, 0], shinR: [0, 0, 0] } },
    { t: 0.33, rootPos: [0, 0.05, 0.02], parts: { torso: [-0.16, 0.08, 0], head: [0.14, -0.06, 0], armR: [-2.55, -0.05, -0.12], forearmR: [-0.35, 0, 0], weaponR: [1.05, 0, 0], armL: [-0.35, 0.10, 0.35], forearmL: [-0.55, 0, 0], legL: [-0.06, 0, 0], legR: [0.06, 0, 0], shinL: [0.05, 0, 0], shinR: [0.05, 0, 0] } },
    { t: 0.67, rootPos: [0, 0.08, 0.02], parts: { torso: [-0.20, 0.14, 0], head: [0.16, -0.10, 0], armR: [-2.75, -0.05, -0.10], forearmR: [-0.25, 0, 0], weaponR: [1.20, 0, 0], armL: [-0.25, 0.08, 0.42], forearmL: [-0.45, 0, 0], legL: [-0.04, 0, 0], legR: [0.04, 0, 0], shinL: [0.04, 0, 0], shinR: [0.04, 0, 0] } },
    { t: 1.0, rootPos: [0, 0.02, 0.0], parts: { torso: [-0.08, 0.04, 0], head: [0.06, -0.04, 0], armR: [-1.85, -0.05, -0.12], forearmR: [-0.45, 0, 0], weaponR: [0.95, 0, 0], armL: [-0.45, 0.10, 0.25], forearmL: [-0.65, 0, 0], legL: [0, 0, 0], legR: [0, 0, 0], shinL: [0, 0, 0], shinR: [0, 0, 0] } },
  ];
}

// ---------- builders ----------

export function buildCharMelee(): P {
  const k = new V4Kit();
  doraHumanoid(k);
  sword(k, -0.44, 0.92, 0.16, 0.95);
  roundShield(k, 0.47, 0.98, 0.24, 0.32);
  const rest = restKit({ armR: [-0.45, -0.08, -0.14], forearmR: [-0.75, 0, 0], weaponR: [-0.55, 0, 0], armL: [-0.38, 0.12, 0.22], forearmL: [-0.85, 0, 0] });
  const move = moveKit({ armR: [-0.55, -0.08, -0.14], forearmR: [-0.75, 0, 0], weaponR: [-0.45, 0, 0], armL: [-0.40, 0.12, 0.22], forearmL: [-0.85, 0, 0] });
  const death = deathKit({ weaponR: [0.85, 0.25, 0], armR: [-0.10, 0, -0.92], armL: [-0.12, 0, 1.0] });
  const customs = [anim('rest', 1.8, true, rest), anim('move', 0.85, true, move), anim('attack', 0.74, false, swordAttack()), anim('death', 0.95, false, death)];
  return finishChar(k, 'kerajaan_doraemon_char_melee', 'char.melee', 'Pejuang Utama Doraemon', 'sword', { ...BIPED_PARENTS }, BIPED_BONES(), customs);
}

export function buildCharGuard(): P {
  const k = new V4Kit();
  doraHumanoid(k);
  spear(k, -0.44, 0.92, 0.16, { yLo: 0.15, yHi: 1.60, zTip: 0.42 });
  roundShield(k, 0.48, 1.02, 0.26, 0.40);
  const rest = restKit({ armR: [-0.38, -0.06, -0.12], forearmR: [-0.58, 0, 0], weaponR: [0.22, 0, 0], armL: [-0.55, 0.14, 0.16], forearmL: [-0.95, 0, 0] });
  const move = moveKit({ armR: [-0.42, -0.06, -0.12], forearmR: [-0.58, 0, 0], weaponR: [0.18, 0, 0], armL: [-0.55, 0.14, 0.16], forearmL: [-0.95, 0, 0] });
  const death = deathKit({ weaponR: [0.9, 0.3, 0], armR: [-0.10, 0, -0.92], armL: [-0.12, 0, 1.0] });
  const customs = [anim('rest', 1.9, true, rest), anim('move', 1.0, true, move), anim('attack', 0.8, false, spearAttack()), anim('death', 0.95, false, death)];
  return finishChar(k, 'kerajaan_doraemon_char_guard', 'char.guard', 'Garda Perisai Doraemon', 'spear', { ...BIPED_PARENTS }, BIPED_BONES(), customs);
}

export function buildCharHeavyMelee(): P {
  const k = new V4Kit();
  doraHumanoid(k, { armor: true });
  hammer(k, -0.44, 0.92, 0.16);
  // extra gauntlet facing shield arm
  k.ell('shieldL', 0.46, 0.96, 0.20, 0.14, 0.20, 0.16, C.blueLo, { top: C.blue, bot: C.navy, roughness: 0.45, metalness: 0.3 });
  const rest = restKit({ armR: [-0.50, -0.10, -0.16], forearmR: [-0.95, 0, 0], weaponR: [-0.85, 0, 0], armL: [-0.32, 0.10, 0.20], forearmL: [-0.65, 0, 0] });
  const move = moveKit({ armR: [-0.55, -0.10, -0.16], forearmR: [-0.95, 0, 0], weaponR: [-0.80, 0, 0], armL: [-0.35, 0.10, 0.20], forearmL: [-0.65, 0, 0] });
  const death = deathKit({ weaponR: [0.9, 0.3, 0], armR: [-0.10, 0, -0.92], armL: [-0.12, 0, 1.0] });
  const customs = [anim('rest', 2.0, true, rest), anim('move', 0.95, true, move), anim('attack', 0.88, false, hammerAttack()), anim('death', 1.0, false, death)];
  return finishChar(k, 'kerajaan_doraemon_char_heavy_melee', 'char.heavy_melee', 'Infanteri Berat Doraemon', 'unarmed', { ...BIPED_PARENTS }, BIPED_BONES(), customs);
}

export function buildCharRanged(): P {
  const k = new V4Kit();
  doraHumanoid(k);
  bow(k, 0.48, 0.98, 0.26, 1.05);
  // quiver arrows on torso back
  for (let i = 0; i < 3; i++) {
    k.cylBetween('torso', -0.14 + i * 0.11, 1.22, -0.26, -0.20 + i * 0.12, 1.62, -0.36, 0.035, 0.035, C.wood, { radialSegments: 5 });
    k.ell('torso', -0.20 + i * 0.12, 1.66, -0.37, 0.05, 0.08, 0.05, i === 1 ? C.red : C.cyan, { radialSegs: 6, heightSegs: 4 });
  }
  // nocked arrow in weaponR, pointing +Z
  k.cylBetween('weaponR', -0.44, 0.92, 0.16, -0.44, 0.92, 0.86, 0.036, 0.036, C.wood, { radialSegments: 5 });
  k.polySweep('weaponR', polyStar(0.07, 0.025, 4), [
    { x: -0.44, y: 0.92, z: 0.86, sx: 1.0, sy: 1.0 },
    { x: -0.44, y: 0.92, z: 1.04, sx: 0.08, sy: 0.08 },
  ], C.cyanGlow, { metalness: 0.4, roughness: 0.3, emissive: true, emissiveIntensity: 0.9 });
  const rest = restKit({ armL: [-1.22, 0.12, 0.12], forearmL: [-0.15, 0, 0], armR: [-0.55, -0.10, -0.18], forearmR: [-1.05, 0, 0], weaponR: [0.85, 0, 0] });
  const move = moveKit({ armL: [-1.10, 0.12, 0.12], forearmL: [-0.20, 0, 0], armR: [-0.55, -0.10, -0.18], forearmR: [-1.00, 0, 0], weaponR: [0.85, 0, 0] });
  const death = deathKit({ armR: [-0.10, 0, -0.92], armL: [-0.12, 0, 1.0], weaponR: [0.5, 0, 0] });
  const customs = [anim('rest', 1.7, true, rest), anim('move', 0.85, true, move), anim('attack', 0.9, false, bowAttack()), anim('death', 0.95, false, death)];
  return finishChar(k, 'kerajaan_doraemon_char_ranged', 'char.ranged', 'Pemanah Doraemon', 'bow', { ...BIPED_PARENTS }, BIPED_BONES(), customs);
}

export function buildCharPrecisionRanged(): P {
  const k = new V4Kit();
  doraHumanoid(k);
  doraHead(k, 'head', 1.70, 0.02, 1, { goggle: true, cap: true, capColor: C.navy });
  rifle(k, -0.44, 0.92, 0.16, { kind: 'rifle', scale: 1.0 });
  const rest = addHidden(restKit({ armR: [-1.00, -0.05, -0.18], forearmR: [-0.35, 0, 0], weaponR: [1.05, 0, 0], armL: [-1.05, 0.10, 0.28], forearmL: [-0.78, 0, 0] }), ['muzzleFlash']);
  const move = addHidden(moveKit({ armR: [-1.00, -0.05, -0.18], forearmR: [-0.35, 0, 0], weaponR: [1.05, 0, 0], armL: [-1.05, 0.10, 0.28], forearmL: [-0.78, 0, 0] }), ['muzzleFlash']);
  const attack = addVisible(gunAttack(0.10, 0.0), [1], ['muzzleFlash']);
  const death = addHidden(deathKit({ armR: [-0.10, 0, -0.92], armL: [-0.12, 0, 1.0], weaponR: [0.55, 0, 0] }), ['muzzleFlash']);
  const customs = [anim('rest', 1.8, true, rest), anim('move', 0.9, true, move), anim('attack', 0.72, false, attack), anim('death', 0.95, false, death)];
  const parents = { ...BIPED_PARENTS, muzzleFlash: 'weaponR' };
  return finishChar(k, 'kerajaan_doraemon_char_precision_ranged', 'char.precision_ranged', 'Penembak Jitu Doraemon', 'rifle', parents, BIPED_BONES(), customs);
}

export function buildCharExplosiveRanged(): P {
  const k = new V4Kit();
  doraHumanoid(k);
  doraHead(k, 'head', 1.70, 0.02, 1, { goggle: true });
  rifle(k, -0.44, 0.92, 0.16, { kind: 'flame', scale: 1.0 });
  // fuel tanks backpack
  for (const sx of [-0.15, 0.15]) {
    k.cyl('backpack', sx, 1.08, -0.38, 0.12, 0.12, 0.56, sx > 0 ? C.orange : C.red, { top: shade(C.orange, 0.2), radialSegments: 10, metalness: 0.35, roughness: 0.45 });
    k.ell('backpack', sx, 1.66, -0.38, 0.115, 0.07, 0.115, C.gold, { metalness: 0.5, radialSegs: 8, heightSegs: 4 });
  }
  k.box('backpack', 0, 1.32, -0.36, 0.42, 0.14, 0.14, C.navy, { metalness: 0.35 });
  // hose from pack to torch (part weaponR so it travels with the weapon)
  k.tube('weaponR', [
    [-0.30, 1.10, -0.24, 0.04],
    [-0.42, 1.00, -0.02, 0.04],
    [-0.46, 0.94, 0.12, 0.04],
  ], C.dark, { radialSegments: 6 });
  const rest = addHidden(restKit({ armR: [-0.95, -0.05, -0.18], forearmR: [-0.35, 0, 0], weaponR: [0.95, 0, 0], armL: [-0.90, 0.10, 0.26], forearmL: [-0.70, 0, 0] }), ['muzzleFlash']);
  const move = addHidden(moveKit({ armR: [-0.95, -0.05, -0.18], forearmR: [-0.35, 0, 0], weaponR: [0.95, 0, 0], armL: [-0.90, 0.10, 0.26], forearmL: [-0.70, 0, 0] }), ['muzzleFlash']);
  const attack = addVisible(gunAttack(0.14, 0.04), [1, 2], ['muzzleFlash']);
  const death = addHidden(deathKit({ armR: [-0.10, 0, -0.92], armL: [-0.12, 0, 1.0], weaponR: [0.55, 0, 0] }), ['muzzleFlash']);
  const customs = [anim('rest', 1.8, true, rest), anim('move', 0.9, true, move), anim('attack', 0.85, false, attack), anim('death', 0.95, false, death)];
  const parents = { ...BIPED_PARENTS, backpack: 'torso', muzzleFlash: 'weaponR' };
  return finishChar(k, 'kerajaan_doraemon_char_explosive_ranged', 'char.explosive_ranged', 'Penembak Api Doraemon', 'rifle', parents, BIPED_BONES(), customs);
}

export function buildCharSpecialRanged(): P {
  const k = new V4Kit();
  doraHumanoid(k);
  doraHead(k, 'head', 1.70, 0.02, 1, { crown: true, goggle: true });
  // hero cape (part backpack)
  k.polyExtrude('backpack', [[-0.38, 0.42], [0.38, 0.42], [0.30, 0.0], [-0.24, -0.06]], 0.07, C.red, { axis: 'z', pos: [0, 1.56, -0.30], roughness: 0.6 });
  k.box('backpack', 0, 1.40, -0.30, 0.30, 0.14, 0.14, C.gold, { metalness: 0.55, roughness: 0.35 });
  rifle(k, -0.44, 0.92, 0.16, { kind: 'cannon', scale: 1.12 });
  const rest = addHidden(restKit({ armR: [-1.02, -0.05, -0.18], forearmR: [-0.35, 0, 0], weaponR: [1.05, 0, 0], armL: [-1.08, 0.10, 0.28], forearmL: [-0.78, 0, 0] }), ['muzzleFlash']);
  const move = addHidden(moveKit({ armR: [-1.02, -0.05, -0.18], forearmR: [-0.35, 0, 0], weaponR: [1.05, 0, 0], armL: [-1.08, 0.10, 0.28], forearmL: [-0.78, 0, 0] }), ['muzzleFlash']);
  const attack = addVisible(gunAttack(0.16, 0.02), [1], ['muzzleFlash']);
  const death = addHidden(deathKit({ armR: [-0.10, 0, -0.92], armL: [-0.12, 0, 1.0], weaponR: [0.55, 0, 0] }), ['muzzleFlash']);
  const customs = [anim('rest', 1.9, true, rest), anim('move', 0.85, true, move), anim('attack', 0.8, false, attack), anim('death', 1.0, false, death)];
  const parents = { ...BIPED_PARENTS, backpack: 'torso', muzzleFlash: 'weaponR' };
  return finishChar(k, 'kerajaan_doraemon_char_special_ranged', 'char.special_ranged', 'Jenderal Spesialis Doraemon', 'pistol', parents, BIPED_BONES(), customs);
}

// ---------- cavalry ----------

function buildMount(k: V4Kit, o: { low?: number; rotor?: boolean } = {}): void {
  const dy = o.low ?? 0;
  // body
  k.loftHull('horseBody', [
    { z: -0.98, y: 0.98 + dy, w: 0.72, h: 0.72 },
    { z: -0.55, y: 1.02 + dy, w: 1.04, h: 0.94 },
    { z: 0.10, y: 1.05 + dy, w: 1.10, h: 0.98 },
    { z: 0.68, y: 1.02 + dy, w: 0.92, h: 0.88 },
    { z: 1.02, y: 0.96 + dy, w: 0.66, h: 0.62 },
  ], C.blue, { cornerRadius: 0.26, top: C.blueHi, bot: C.blueLo, roughness: 0.5, texture: 'metal_panel' });
  k.ell('horseBody', 0, 0.86 + dy, 0.02, 0.40, 0.28, 0.82, C.white, { top: '#ffffff', bot: C.whiteLo, radialSegs: 10, heightSegs: 6 });
  // saddle
  k.box('horseBody', 0, 1.52 + dy, -0.02, 0.62, 0.16, 0.72, C.red, { top: '#ff6a6a', bot: C.redLo, roughness: 0.55 });
  k.box('horseBody', 0, 1.40 + dy, 0.02, 0.72, 0.10, 0.86, C.gold, { metalness: 0.55, roughness: 0.35 });
  k.ell('horseBody', 0, 1.16 + dy, 0.98, 0.10, 0.10, 0.10, C.bell, { metalness: 0.55, roughness: 0.3, radialSegs: 8, heightSegs: 5 });
  // neck
  k.cylBetween('horseNeck', 0, 1.24 + dy, 0.74, 0, 1.74 + dy, 1.02, 0.23, 0.16, C.blue, { top: C.blueHi, bot: C.blueLo, radialSegments: 9, roughness: 0.5 });
  for (let i = 0; i < 4; i++) {
    const t = i / 3;
    k.ell('horseNeck', 0, (1.34 + t * 0.42) + dy, (0.72 + t * 0.30) - 0.10, 0.07, 0.11, 0.09, i % 2 ? C.red : C.bell, { radialSegs: 6, heightSegs: 4 });
  }
  // head
  k.ell('horseHead', 0, 1.82 + dy, 1.16, 0.21, 0.21, 0.29, C.blue, { top: C.blueHi, bot: C.blueLo, radialSegs: 10, heightSegs: 6 });
  k.ell('horseHead', 0, 1.74 + dy, 1.40, 0.165, 0.145, 0.17, C.white, { top: '#ffffff', bot: C.whiteLo, radialSegs: 10, heightSegs: 5 });
  k.ell('horseHead', 0, 1.80 + dy, 1.53, 0.075, 0.07, 0.06, C.red, { radialSegs: 7, heightSegs: 4 });
  for (const sx of [-1, 1]) {
    k.ell('horseHead', sx * 0.14, 1.88 + dy, 1.30, 0.045, 0.055, 0.045, C.ink, { radialSegs: 6, heightSegs: 4 });
    k.ell('horseHead', sx * 0.13, 1.98 + dy, 1.08, 0.05, 0.13, 0.04, C.navy, { radialSegs: 6, heightSegs: 4 });
  }
  // tail
  k.tube('horseTail', [
    [0, 1.18 + dy, -0.92, 0.055],
    [0, 1.26 + dy, -1.14, 0.05],
    [0, 1.34 + dy, -1.34, 0.045],
  ], C.blue, { radialSegments: 7 });
  k.ell('horseTail', 0, 1.36 + dy, -1.38, 0.09, 0.10, 0.09, C.red, { radialSegs: 7, heightSegs: 5 });
  // legs
  const legs: Array<[string, number, number]> = [['mountLegFL', 0.36, 0.56], ['mountLegFR', -0.36, 0.56], ['mountLegBL', 0.36, -0.56], ['mountLegBR', -0.36, -0.56]];
  for (const [name, x, z] of legs) {
    k.cylBetween(name, x, 0.88 + dy, z, x, 0.46, z + (z > 0 ? 0.04 : -0.04), 0.12, 0.10, C.blue, { top: C.blueHi, bot: C.blueLo, radialSegments: 8 });
    k.cylBetween(name, x, 0.46, z + (z > 0 ? 0.04 : -0.04), x, 0.14, z, 0.10, 0.095, C.blueLo, { radialSegments: 8 });
    k.ell(name, x, 0.075, z + 0.02, 0.125, 0.075, 0.15, C.white, { top: '#ffffff', bot: C.whiteLo, radialSegs: 8, heightSegs: 5 });
  }
  if (o.rotor) {
    k.cyl('rotor', 0, 2.12 + dy, 0.0, 0.05, 0.04, 0.22, C.ironLo, { radialSegments: 6, metalness: 0.5 });
    for (let i = 0; i < 4; i++) {
      k.pbox('rotor', 0, 2.34 + dy, 0.0, 0.12, 0.035, 1.42, i % 2 ? C.cyan : C.white, { rot: [0, (i * Math.PI) / 4, 0] });
    }
    k.ell('rotor', 0, 2.34 + dy, 0.0, 0.11, 0.08, 0.11, C.gold, { metalness: 0.55, radialSegs: 8, heightSegs: 4 });
  }
}

function buildRider(k: V4Kit, o: { dy?: number; armor?: boolean; cap?: boolean; medic?: boolean } = {}): void {
  const dy = o.dy ?? 0;
  const blue = C.blue;
  // seated pelvis / torso
  k.ell('pelvis', 0, 1.46 + dy, 0.02, 0.25, 0.16, 0.22, C.blueLo, { top: C.blue, bot: C.navy, radialSegs: 9, heightSegs: 5 });
  k.ell('torso', 0, 1.72 + dy, 0.03, 0.25, 0.25, 0.20, blue, { top: C.blueHi, bot: C.blueLo, radialSegs: 10, heightSegs: 6 });
  k.ell('torso', 0, 1.69 + dy, 0.18, 0.17, 0.18, 0.10, C.white, { top: '#ffffff', bot: C.whiteLo, radialSegs: 8, heightSegs: 5 });
  k.torus('torso', 0, 1.90 + dy, 0.02, 0.18, 0.038, C.red, { roughness: 0.55 });
  k.ell('torso', 0, 1.875 + dy, 0.19, 0.06, 0.062, 0.055, C.bell, { top: C.goldHi, bot: C.gold, metalness: 0.55, roughness: 0.3, radialSegs: 7, heightSegs: 4 });
  doraHead(k, 'head', 2.06 + dy, 0.04, 0.80, { armored: o.armor, cap: o.cap, medic: o.medic });
  // arms
  for (const sx of [1, -1]) {
    const side = sx > 0 ? 'L' : 'R';
    k.cylBetween(`arm${side}`, sx * 0.24, 1.86 + dy, 0.02, sx * 0.33, 1.64 + dy, 0.10, 0.09, 0.078, blue, { top: C.blueHi, bot: C.blueLo, radialSegments: 8 });
    k.cylBetween(`forearm${side}`, sx * 0.33, 1.64 + dy, 0.10, sx * 0.36, 1.46 + dy, 0.22, 0.078, 0.072, blue, { radialSegments: 8 });
    k.ell(`forearm${side}`, sx * 0.36, 1.45 + dy, 0.23, 0.085, 0.085, 0.085, C.white, { top: '#ffffff', bot: C.whiteLo, radialSegs: 7, heightSegs: 4 });
  }
  // rider legs (bent at saddle)
  for (const sx of [1, -1]) {
    const side = sx > 0 ? 'L' : 'R';
    k.cylBetween(`leg${side}`, sx * 0.18, 1.44 + dy, 0.06, sx * 0.30, 1.28 + dy, 0.34, 0.085, 0.075, C.blueLo, { radialSegments: 8 });
    k.cylBetween(`shin${side}`, sx * 0.30, 1.28 + dy, 0.34, sx * 0.30, 1.06 + dy, 0.38, 0.075, 0.07, C.blueLo, { radialSegments: 8 });
    k.ell(`shin${side}`, sx * 0.30, 1.01 + dy, 0.42, 0.095, 0.06, 0.14, C.white, { radialSegs: 7, heightSegs: 4 });
  }
}

function cavalryBones(dy: number, o: { weaponPivot?: [number, number, number]; shieldPivot?: [number, number, number] } = {}): P {
  return {
    horseBody: { parent: null, pivot: [0, 1.0 + dy, 0] },
    horseNeck: { parent: 'horseBody', pivot: [0, 1.26 + dy, 0.72] },
    horseHead: { parent: 'horseNeck', pivot: [0, 1.78 + dy, 1.04] },
    horseTail: { parent: 'horseBody', pivot: [0, 1.18 + dy, -0.9] },
    mountLegFL: { parent: 'horseBody', pivot: [0.36, 0.9 + dy, 0.56] },
    mountLegFR: { parent: 'horseBody', pivot: [-0.36, 0.9 + dy, 0.56] },
    mountLegBL: { parent: 'horseBody', pivot: [0.36, 0.9 + dy, -0.56] },
    mountLegBR: { parent: 'horseBody', pivot: [-0.36, 0.9 + dy, -0.56] },
    pelvis: { parent: 'horseBody', pivot: [0, 1.44 + dy, 0.02] },
    torso: { parent: 'pelvis', pivot: [0, 1.54 + dy, 0.02] },
    head: { parent: 'torso', pivot: [0, 1.90 + dy, 0.03] },
    armL: { parent: 'torso', pivot: [0.24, 1.86 + dy, 0.02] },
    forearmL: { parent: 'armL', pivot: [0.33, 1.64 + dy, 0.10] },
    shieldL: { parent: 'forearmL', pivot: o.shieldPivot ?? [0.36, 1.46 + dy, 0.23] },
    armR: { parent: 'torso', pivot: [-0.24, 1.86 + dy, 0.02] },
    forearmR: { parent: 'armR', pivot: [-0.33, 1.64 + dy, 0.10] },
    weaponR: { parent: 'forearmR', pivot: o.weaponPivot ?? [-0.36, 1.46 + dy, 0.23] },
    legL: { parent: 'pelvis', pivot: [0.18, 1.44 + dy, 0.06] },
    shinL: { parent: 'legL', pivot: [0.30, 1.28 + dy, 0.34] },
    legR: { parent: 'pelvis', pivot: [-0.18, 1.44 + dy, 0.06] },
    shinR: { parent: 'legR', pivot: [-0.30, 1.28 + dy, 0.34] },
  };
}

const CAV_PARENTS: P = {
  horseBody: null,
  horseNeck: 'horseBody',
  horseHead: 'horseNeck',
  horseTail: 'horseBody',
  mountLegFL: 'horseBody',
  mountLegFR: 'horseBody',
  mountLegBL: 'horseBody',
  mountLegBR: 'horseBody',
  pelvis: 'horseBody',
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

function cavMove(): P[] {
  const ts = [0, 0.33, 0.67, 1.0];
  const A: Record<string, number[]> = {
    mountLegFL: [-0.55, 0, 0], mountLegBR: [-0.50, 0, 0],
    mountLegFR: [0.48, 0, 0], mountLegBL: [0.45, 0, 0],
    horseNeck: [0.08, 0, 0], horseHead: [-0.06, 0, 0], horseTail: [0.25, 0, 0],
    torso: [0.08, 0, 0], armL: [0.15, 0, 0.08], armR: [0.15, 0, -0.08],
  };
  const P1: Record<string, number[]> = {
    mountLegFL: [-0.06, 0, 0], mountLegBR: [-0.06, 0, 0],
    mountLegFR: [0.06, 0, 0], mountLegBL: [0.06, 0, 0],
    horseNeck: [-0.04, 0, 0], horseHead: [0.04, 0, 0], horseTail: [0.0, 0, 0],
    torso: [0.10, 0, 0], armL: [0.05, 0, 0.08], armR: [0.05, 0, -0.08],
  };
  const B: Record<string, number[]> = {
    mountLegFL: [0.48, 0, 0], mountLegBR: [0.45, 0, 0],
    mountLegFR: [-0.55, 0, 0], mountLegBL: [-0.50, 0, 0],
    horseNeck: [0.08, 0, 0], horseHead: [-0.06, 0, 0], horseTail: [-0.25, 0, 0],
    torso: [0.08, 0, 0], armL: [0.15, 0, 0.08], armR: [0.15, 0, -0.08],
  };
  const phases = [A, P1, B, P1];
  const ys = [0, 0.07, 0, 0.07];
  return ts.map((t, i) => ({ t, rootPos: [0, ys[i], 0], parts: phases[i] }));
}

function cavRest(): P[] {
  const base = (ph: number): Record<string, number[]> => ({
    horseNeck: [0.04 + Math.sin(ph) * 0.03, 0, 0],
    horseHead: [-0.04 + Math.sin(ph) * 0.03, 0, 0],
    horseTail: [0.12 + Math.sin(ph) * 0.10, 0, 0],
    torso: [0.04, 0, 0],
    armL: [-0.20, 0, 0.12], forearmL: [-0.55, 0, 0],
    armR: [-0.30, 0, -0.12], forearmR: [-0.65, 0, 0],
  });
  const ts = [0, 0.33, 0.67, 1.0];
  return ts.map((t, i) => ({ t, rootPos: [0, Math.sin((i / 3) * Math.PI * 2) * 0.012, 0], parts: base((i / 3) * Math.PI * 2) }));
}

function cavDeath(): P[] {
  return [
    { t: 0.0, rootPos: [0, 0, 0], parts: { horseBody: [0, 0, 0], horseNeck: [0, 0, 0], horseHead: [0, 0, 0], mountLegFL: [0, 0, 0], mountLegFR: [0, 0, 0], mountLegBL: [0, 0, 0], mountLegBR: [0, 0, 0], torso: [0, 0, 0], armL: [0, 0, 0], armR: [0, 0, 0] } },
    { t: 0.5, rootPos: [0, -0.10, -0.10], parts: { horseBody: [-0.35, 0, 0.30], horseNeck: [-0.25, 0, 0.25], horseHead: [0.20, 0, 0.10], mountLegFL: [-0.55, 0, 0.25], mountLegFR: [-0.45, 0, -0.25], mountLegBL: [0.45, 0, 0.20], mountLegBR: [0.55, 0, -0.20], torso: [-0.25, 0, 0.15], armL: [-0.60, 0, 0.55], armR: [-0.50, 0, -0.55] } },
    { t: 1.0, rootPos: [0, -0.62, -0.26], parts: { horseBody: [-0.95, 0, 0.86], horseNeck: [-0.40, 0, 0.55], horseHead: [0.30, 0, 0.25], mountLegFL: [-0.85, 0, 0.45], mountLegFR: [-0.70, 0, -0.45], mountLegBL: [0.70, 0, 0.35], mountLegBR: [0.80, 0, -0.35], torso: [-0.35, 0, 0.30], armL: [-0.15, 0, 1.0], armR: [-0.12, 0, -0.95] } },
  ];
}

export function buildCharFastAssault(): P {
  const k = new V4Kit();
  buildMount(k);
  buildRider(k, { armor: true });
  spear(k, -0.36, 1.46, 0.23, { yLo: 0.62, yHi: 1.92, zTip: 0.68, banner: true });
  roundShield(k, 0.40, 1.56, 0.32, 0.28);
  const rest = cavRest();
  rest.forEach((kf) => { kf.parts.weaponR = [0.35, 0, 0]; });
  const move = cavMove();
  move.forEach((kf) => { kf.parts.weaponR = [0.30, 0, 0]; });
  const attack = [
    { t: 0.0, rootPos: [0, 0.02, -0.06], parts: { horseBody: [-0.06, -0.10, 0], torso: [-0.16, 0.30, 0], armR: [-0.80, -0.10, -0.12], forearmR: [-0.95, 0, 0], weaponR: [0.25, 0, 0], armL: [-0.50, 0.12, 0.20], forearmL: [-0.80, 0, 0], horseNeck: [0.18, 0, 0], horseHead: [-0.14, 0, 0], mountLegFL: [0.28, 0, 0], mountLegFR: [0.18, 0, 0], mountLegBL: [-0.25, 0, 0], mountLegBR: [-0.18, 0, 0] } },
    { t: 0.33, rootPos: [0, 0.08, 0.10], parts: { horseBody: [0.08, 0.05, 0], torso: [0.04, 0.05, 0], armR: [-0.55, -0.05, -0.10], forearmR: [-0.60, 0, 0], weaponR: [0.10, 0, 0], armL: [-0.42, 0.08, 0.18], forearmL: [-0.75, 0, 0], horseNeck: [-0.10, 0, 0], horseHead: [0.10, 0, 0], mountLegFL: [-0.35, 0, 0], mountLegFR: [-0.25, 0, 0], mountLegBL: [0.30, 0, 0], mountLegBR: [0.22, 0, 0] } },
    { t: 0.67, rootPos: [0, 0.0, 0.24], partsPos: { weaponR: [0, 0, 0.34] }, parts: { horseBody: [0.16, 0.10, 0], torso: [0.26, -0.30, 0], armR: [-0.12, 0.05, 0], forearmR: [-0.20, 0, 0], weaponR: [-0.05, 0, 0], armL: [-0.30, 0.05, 0.18], forearmL: [-0.70, 0, 0], horseNeck: [-0.16, 0, 0], horseHead: [0.14, 0, 0], mountLegFL: [-0.18, 0, 0], mountLegFR: [-0.10, 0, 0], mountLegBL: [0.20, 0, 0], mountLegBR: [0.12, 0, 0] } },
    { t: 1.0, rootPos: [0, -0.03, 0.20], partsPos: { weaponR: [0, 0, 0.26] }, parts: { horseBody: [0.20, 0.14, 0], torso: [0.32, -0.36, 0], armR: [0.10, 0.08, 0], forearmR: [-0.10, 0, 0], weaponR: [0, 0, 0], armL: [-0.24, 0.02, 0.18], forearmL: [-0.68, 0, 0], horseNeck: [-0.20, 0, 0], horseHead: [0.18, 0, 0], mountLegFL: [-0.12, 0, 0], mountLegFR: [-0.06, 0, 0], mountLegBL: [0.14, 0, 0], mountLegBR: [0.08, 0, 0] } },
  ];
  const death = cavDeath();
  death.forEach((kf) => { kf.parts.weaponR = [0.7, 0.25, 0]; });
  const customs = [anim('rest', 2.0, true, rest), anim('move', 0.72, true, move), anim('attack', 0.85, false, attack), anim('death', 1.05, false, death)];
  return finishChar(k, 'kerajaan_doraemon_char_fast_assault', 'char.fast_assault', 'Kavaleri Cepat Doraemon', 'spear', { ...CAV_PARENTS }, cavalryBones(0), customs);
}

export function buildCharMobileSkirmisher(): P {
  const k = new V4Kit();
  const dy = -0.10;
  buildMount(k, { low: dy, rotor: true });
  buildRider(k, { dy, cap: true });
  bow(k, 0.40, 1.24, 0.28, 0.92);
  // arrow in weaponR, pointing +Z
  k.cylBetween('weaponR', -0.36, 1.42, 0.23, -0.36, 1.42, 0.92, 0.036, 0.036, C.wood, { radialSegments: 5 });
  k.polySweep('weaponR', polyStar(0.07, 0.025, 4), [
    { x: -0.36, y: 1.42, z: 0.92, sx: 1.0, sy: 1.0 },
    { x: -0.36, y: 1.42, z: 1.10, sx: 0.08, sy: 0.08 },
  ], C.cyanGlow, { metalness: 0.4, roughness: 0.3, emissive: true, emissiveIntensity: 0.9 });
  const rotorSpin = [0, 1.6, 3.2, 4.8];
  const addRotor = (kfs: P[]): P[] => kfs.map((kf, i) => ({ ...kf, parts: { ...kf.parts, rotor: [0, rotorSpin[i], 0] } }));
  const rest = addRotor(cavRest());
  rest.forEach((kf) => { kf.parts.weaponR = [0.9, 0, 0]; kf.parts.armR = [-0.55, -0.10, -0.18]; kf.parts.forearmR = [-1.0, 0, 0]; kf.parts.armL = [-1.05, 0.10, 0.14]; kf.parts.forearmL = [-0.20, 0, 0]; });
  const move = addRotor(cavMove());
  move.forEach((kf) => { kf.parts.weaponR = [0.85, 0, 0]; kf.parts.armR = [-0.55, -0.10, -0.18]; kf.parts.forearmR = [-0.95, 0, 0]; kf.parts.armL = [-0.95, 0.10, 0.14]; kf.parts.forearmL = [-0.25, 0, 0]; });
  const attackRaw = [
    { t: 0.0, rootPos: [0, 0.02, -0.02], parts: { horseBody: [0.02, -0.35, 0], torso: [0, -0.40, 0], head: [0, 0.32, 0], armL: [-1.30, 0.10, 0.10], forearmL: [-0.10, 0, 0], armR: [-1.45, -0.10, -0.18], forearmR: [-0.60, 0, 0], weaponR: [0.70, 0, 0], armL_keep: [0, 0, 0] } },
    { t: 0.33, rootPos: [0, 0.05, -0.04], parts: { horseBody: [0.03, -0.48, 0], torso: [-0.05, -0.55, 0], head: [0.04, 0.42, 0], armL: [-1.42, 0.05, 0.05], forearmL: [-0.05, 0, 0], armR: [-1.72, -0.16, -0.22], forearmR: [-1.40, 0, 0], weaponR: [1.05, 0, 0] } },
    { t: 0.67, rootPos: [0, 0.0, 0.08], parts: { horseBody: [0.05, 0.15, 0], torso: [0.06, 0.15, 0], head: [-0.04, -0.12, 0], armL: [-1.36, 0, 0], forearmL: [-0.05, 0, 0], armR: [-1.52, 0.05, 0], forearmR: [-0.20, 0, 0], weaponR: [0.15, 0, 0] } },
    { t: 1.0, rootPos: [0, 0, 0.04], parts: { horseBody: [0.02, 0.25, 0], torso: [0.08, 0.25, 0], head: [-0.06, -0.20, 0], armL: [-1.16, 0, 0.05], forearmL: [-0.20, 0, 0], armR: [-1.08, 0.10, 0], forearmR: [-0.48, 0, 0], weaponR: [0.30, 0, 0] } },
  ];
  attackRaw.forEach((kf) => { delete (kf.parts as P).armL_keep; });
  const attack = addRotor(attackRaw as P[]);
  const death = cavDeath();
  death.forEach((kf, i) => { kf.parts.rotor = [0, rotorSpin[i], 0]; kf.parts.weaponR = [0.5, 0, 0]; });
  const customs = [anim('rest', 1.9, true, rest), anim('move', 0.74, true, move), anim('attack', 0.82, false, attack), anim('death', 1.05, false, death)];
  const parents = { ...CAV_PARENTS, rotor: 'torso' };
  return finishChar(k, 'kerajaan_doraemon_char_mobile_skirmisher', 'char.mobile_skirmisher', 'Pengintai Cepat Doraemon', 'bow', parents, cavalryBones(dy), customs);
}

export function buildFieldMedic(): P {
  const k = new V4Kit();
  doraHumanoid(k, { medic: true });
  medicStaff(k, -0.44, 0.92, 0.16);
  // medic satchel on torso with red cross
  k.box('backpack', 0.24, 1.06, -0.18, 0.24, 0.24, 0.16, C.white, { top: '#ffffff', bot: C.whiteLo, roughness: 0.6 });
  k.pbox('backpack', 0.24, 1.06, -0.09, 0.13, 0.035, 0.03, C.red);
  k.pbox('backpack', 0.24, 1.06, -0.09, 0.035, 0.13, 0.03, C.red);
  // heal aura orb above staff (hidden except attack)
  k.ell('healAura', -0.44, 1.90, 0.47, 0.24, 0.24, 0.24, C.cyanGlow, { emissive: true, emissiveIntensity: 1.8, glass: false });
  k.torus('healAura', -0.44, 1.20, 0.42, 0.26, 0.035, C.greenHi, { rot: [0.1, 0, 0], emissive: true, emissiveIntensity: 1.2 });
  const rest = addHidden(restKit({ armR: [-0.30, -0.05, -0.12], forearmR: [-0.45, 0, 0], weaponR: [0.20, 0, 0], armL: [-0.30, 0.12, 0.22], forearmL: [-0.75, 0, 0] }), ['healAura']);
  const move = addHidden(moveKit({ armR: [-0.32, -0.05, -0.12], forearmR: [-0.45, 0, 0], weaponR: [0.18, 0, 0], armL: [-0.32, 0.12, 0.22], forearmL: [-0.75, 0, 0] }), ['healAura']);
  const attack = addVisible(medicAttack(), [1, 2, 3], ['healAura']);
  const death = addHidden(deathKit({ armR: [-0.10, 0, -0.92], armL: [-0.12, 0, 1.0], weaponR: [0.65, 0, 0] }), ['healAura']);
  const customs = [anim('rest', 2.0, true, rest), anim('move', 0.95, true, move), anim('attack', 0.95, false, attack), anim('death', 0.95, false, death)];
  const parents = { ...BIPED_PARENTS, backpack: 'torso', healAura: 'weaponR' };
  return finishChar(k, 'kerajaan_doraemon_support_field_medic', 'support.field_medic', 'Dukun Medis Doraemon', 'unarmed', parents, BIPED_BONES(), customs);
}

// ---------- siege ----------

export function buildHeavyArtillery(): P {
  const k = new V4Kit();
  // tracked chassis (blue tank per reference)
  k.loftHull('chassis', [
    { z: -2.55, y: 0.85, w: 3.1, h: 1.05 },
    { z: -1.6, y: 0.92, w: 3.7, h: 1.25 },
    { z: 0.5, y: 0.95, w: 3.85, h: 1.35 },
    { z: 1.9, y: 0.88, w: 3.5, h: 1.2 },
    { z: 2.7, y: 0.78, w: 2.7, h: 0.85 },
  ], C.blue, { cornerRadius: 0.22, top: C.blueHi, bot: C.blueLo, roughness: 0.45, metalness: 0.25, texture: 'metal_panel' });
  k.box('chassis', 0, 1.28, 0.9, 2.9, 0.32, 3.2, C.white, { top: '#ffffff', bot: C.whiteLo, roughness: 0.55 });
  k.box('chassis', 0, 1.42, 1.55, 1.5, 0.18, 1.4, C.blueLo, { roughness: 0.5 });
  // gold bell emblem on front
  k.ell('chassis', 0, 1.02, 2.56, 0.30, 0.30, 0.10, C.bell, { metalness: 0.55, roughness: 0.3, top: C.goldHi });
  k.torus('chassis', 0, 1.02, 2.50, 0.24, 0.06, C.red, { rot: [Math.PI / 2, 0, 0] });
  // tracks both sides
  k.trackPod('trackL', 1.98, 0.62, -0.15, 5.0, 1.18, 0.62, C.navy, { wheels: 5, hub: C.blueHi });
  k.trackPod('trackR', -1.98, 0.62, -0.15, 5.0, 1.18, 0.62, C.navy, { wheels: 5, hub: C.blueHi });
  // turret base
  k.polyLathe('turret', 0, -0.35, [
    [1.42, 0.0], [1.52, 0.28], [1.34, 0.62], [1.05, 0.88], [0.55, 1.05], [0.10, 1.10],
  ], C.blue, { y0: 1.52, radialSegments: 14, roughness: 0.45, metalness: 0.25, texture: 'metal_panel' });
  k.torus('turret', 0, 2.02, -0.35, 1.20, 0.10, C.white, { roughness: 0.5 });
  k.ell('turret', 0, 2.30, -0.35, 0.34, 0.16, 0.34, C.red, { top: '#ff6a6a', bot: C.redLo, radialSegs: 10, heightSegs: 5 });
  k.ell('turret', 0, 2.42, -0.35, 0.15, 0.15, 0.15, C.gold, { metalness: 0.55, roughness: 0.3 });
  // mantlet + high-elevation howitzer barrel toward +Z
  k.box('barrel', 0, 2.46, 0.82, 1.20, 1.04, 0.72, C.blueLo, { roughness: 0.42, metalness: 0.3 });
  k.cylBetween('barrel', 0, 2.52, 0.70, 0, 4.52, 3.10, 0.42, 0.36, C.blue, { top: C.blueHi, bot: C.blueLo, radialSegments: 14, roughness: 0.4, metalness: 0.3, texture: 'metal_panel' });
  k.cylBetween('barrel', 0, 4.34, 2.86, 0, 4.64, 3.20, 0.50, 0.46, C.white, { radialSegments: 14, roughness: 0.4, metalness: 0.25 });
  k.cylBetween('barrel', 0, 4.64, 3.20, 0, 4.74, 3.32, 0.42, 0.40, C.cyan, { emissive: true, emissiveIntensity: 0.7, radialSegments: 14 });
  k.cylBetween('barrel', 0, 2.30, 0.40, 0, 2.80, 1.10, 0.46, 0.44, C.gold, { radialSegments: 12, metalness: 0.55, roughness: 0.35 });
  // breech mass at -Z of turret
  k.box('turret', 0, 2.30, -1.32, 1.15, 0.95, 1.05, C.navy, { roughness: 0.45, metalness: 0.3, texture: 'metal_panel' });
  // ammo crates on rear deck
  k.box('chassis', 1.15, 1.70, -1.85, 0.7, 0.55, 0.7, C.wood, { texture: 'wood_plank' });
  k.box('chassis', -1.15, 1.70, -1.85, 0.7, 0.55, 0.7, C.wood, { texture: 'wood_plank' });
  // muzzle flash in front of barrel, hidden except firing
  k.ell('muzzleFlash', 0, 4.70, 3.34, 0.30, 0.30, 0.40, C.cyan, { emissive: true, emissiveIntensity: 1.6 });

  const rest = addHidden([
    { t: 0, rootPos: [0, 0, 0], parts: { barrel: [0, 0, 0], turret: [0, 0, 0] } },
    { t: 0.33, rootPos: [0, 0.015, 0], parts: { barrel: [-0.004, 0, 0], turret: [0.01, 0, 0] } },
    { t: 0.67, rootPos: [0, 0, 0], parts: { barrel: [0, 0, 0], turret: [0, 0, 0] } },
    { t: 1, rootPos: [0, 0.015, 0], parts: { barrel: [-0.004, 0, 0], turret: [-0.01, 0, 0] } },
  ], ['muzzleFlash']);
  const move = addHidden([
    { t: 0, rootPos: [0, 0, 0], parts: { barrel: [0.03, 0, 0], turret: [0.04, 0, 0], trackL: [0, 0, 0], trackR: [0, 0, 0] } },
    { t: 0.33, rootPos: [0, 0.07, 0], parts: { barrel: [-0.04, 0, 0], turret: [-0.05, 0.03, 0], trackL: [0.08, 0, 0], trackR: [-0.08, 0, 0] } },
    { t: 0.67, rootPos: [0, 0, 0], parts: { barrel: [0.03, 0, 0], turret: [0.04, 0, 0], trackL: [0, 0, 0], trackR: [0, 0, 0] } },
    { t: 1, rootPos: [0, 0.07, 0], parts: { barrel: [-0.04, 0, 0], turret: [-0.05, -0.03, 0], trackL: [-0.08, 0, 0], trackR: [0.08, 0, 0] } },
  ], ['muzzleFlash']);
  const attack = addVisible([
    { t: 0, rootPos: [0, 0, 0], partsPos: { barrel: [0, 0, -0.30] }, parts: { barrel: [0.12, 0, 0], turret: [-0.06, 0, 0] } },
    { t: 0.33, rootPos: [0, 0.02, 0], partsPos: { barrel: [0, 0, 0.10] }, parts: { barrel: [0.02, 0, 0], turret: [0.10, 0, 0] } },
    { t: 0.67, rootPos: [0, 0, 0], partsPos: { barrel: [0, 0, -0.20] }, parts: { barrel: [0.10, 0, 0], turret: [-0.05, 0, 0] } },
    { t: 1, rootPos: [0, 0, 0], partsPos: { barrel: [0, 0, -0.06] }, parts: { barrel: [0.04, 0, 0], turret: [0, 0, 0] } },
  ], [1], ['muzzleFlash']);

  const asset = k.finish('kerajaan_doraemon_siege_heavy_artillery', 'siege.heavy_artillery', 'Artileri Berat Doraemon', 'siege', 'vehicle_wheeled', {
    partParents: { chassis: null, trackL: 'chassis', trackR: 'chassis', turret: 'chassis', barrel: 'turret', muzzleFlash: 'barrel' },
    bones: {
      chassis: { parent: null, pivot: [0, 0.8, 0] },
      turret: { parent: 'chassis', pivot: [0, 2.0, -0.35] },
      barrel: { parent: 'turret', pivot: [0, 2.5, 0.8] },
    },
    animations: [],
    customAnimations: [anim('rest', 2.4, true, rest), anim('move', 0.9, true, move), anim('attack', 1.1, false, attack)],
  });
  fitAndGround(asset);
  return asset;
}

export function buildDirectArtillery(): P {
  const k = new V4Kit();
  // low chassis with outrigger wheels
  k.loftHull('chassis', [
    { z: -1.9, y: 0.62, w: 1.85, h: 0.72 },
    { z: -0.9, y: 0.68, w: 2.30, h: 0.86 },
    { z: 0.4, y: 0.68, w: 2.30, h: 0.86 },
    { z: 1.0, y: 0.58, w: 1.55, h: 0.62 },
  ], C.blue, { cornerRadius: 0.22, top: C.blueHi, bot: C.blueLo, roughness: 0.45, metalness: 0.25, texture: 'metal_panel' });
  k.box('chassis', 0, 1.05, -0.4, 1.5, 0.18, 1.9, C.white, { top: '#ffffff', bot: C.whiteLo });
  // outrigger arms + wheels
  for (const sx of [-1, 1]) {
    for (const z of [-1.25, 0.55]) {
      k.cylBetween('chassis', sx * 0.9, 0.72, z, sx * 1.75, 0.72, z, 0.13, 0.11, C.navy, { radialSegments: 7, metalness: 0.35 });
      k.cylBetween('chassis', sx * 1.82 - 0.20, 0.42, z, sx * 1.82 + 0.20, 0.42, z, 0.40, 0.40, C.navy, { radialSegments: 12, roughness: 0.8 });
      k.cylBetween('chassis', sx * 1.82 - 0.23, 0.42, z, sx * 1.82 + 0.23, 0.42, z, 0.22, 0.22, C.blueHi, { radialSegments: 10, metalness: 0.45 });
      k.ell('chassis', sx * 1.82 + sx * 0.26, 0.42, z, 0.06, 0.13, 0.13, C.gold, { metalness: 0.55, radialSegs: 6, heightSegs: 4 });
    }
  }
  // turret dome
  k.polyLathe('turret', 0, -0.15, [
    [0.95, 0], [1.02, 0.22], [0.92, 0.50], [0.68, 0.76], [0.30, 0.90], [0.06, 0.94],
  ], C.blue, { y0: 1.04, radialSegments: 14, roughness: 0.42, metalness: 0.3, texture: 'metal_panel' });
  k.torus('turret', 0, 1.14, -0.15, 0.92, 0.085, C.white, { roughness: 0.5 });
  k.ell('turret', 0, 2.0, -0.15, 0.20, 0.16, 0.20, C.bell, { metalness: 0.55, roughness: 0.3, top: C.goldHi });
  k.cyl('turret', 0, 2.10, -0.45, 0.035, 0.03, 0.30, C.ironLo, { radialSegments: 6 });
  k.ell('turret', 0, 2.42, -0.45, 0.07, 0.07, 0.07, C.red, { radialSegs: 6, heightSegs: 4 });
  // twin rail cannon pointing +Z, cyan coils
  k.box('barrel', 0, 1.62, 0.10, 0.72, 0.62, 0.86, C.blueLo, { roughness: 0.42, metalness: 0.3 });
  k.cylBetween('barrel', 0, 1.68, 0.20, 0, 1.68, 2.42, 0.25, 0.21, C.white, { radialSegments: 12, roughness: 0.35, metalness: 0.35, texture: 'metal_panel' });
  for (const sx of [-0.24, 0.24]) {
    k.cylBetween('barrel', sx, 1.68, 0.30, sx, 1.68, 2.28, 0.08, 0.07, C.blue, { radialSegments: 8, metalness: 0.4 });
  }
  for (let i = 0; i < 3; i++) {
    k.torus('barrel', 0, 1.68, 0.78 + i * 0.48, 0.32, 0.065, C.cyan, { rot: [Math.PI / 2, 0, 0], emissive: true, emissiveIntensity: 0.9 });
  }
  k.cylBetween('barrel', 0, 1.68, 2.36, 0, 1.68, 2.52, 0.31, 0.30, C.cyanGlow, { radialSegments: 12, emissive: true, emissiveIntensity: 1.1 });
  // rear breech mass + ammo crate at -Z
  k.box('turret', 0, 1.34, -1.78, 1.05, 0.78, 0.95, C.navy, { roughness: 0.45, metalness: 0.3, texture: 'metal_panel' });
  k.box('chassis', 0.85, 1.16, -1.35, 0.6, 0.5, 0.6, C.wood, { texture: 'wood_plank' });
  k.ell('muzzleFlash', 0, 1.68, 2.60, 0.20, 0.20, 0.28, C.cyan, { emissive: true, emissiveIntensity: 1.6 });

  const rest = addHidden([
    { t: 0, rootPos: [0, 0, 0], parts: { barrel: [0, 0, 0], turret: [0, 0, 0] } },
    { t: 0.33, rootPos: [0, 0.012, 0], parts: { barrel: [-0.003, 0, 0], turret: [0.008, 0, 0] } },
    { t: 0.67, rootPos: [0, 0, 0], parts: { barrel: [0, 0, 0], turret: [0, 0, 0] } },
    { t: 1, rootPos: [0, 0.012, 0], parts: { barrel: [-0.003, 0, 0], turret: [-0.008, 0, 0] } },
  ], ['muzzleFlash']);
  const move = addHidden([
    { t: 0, rootPos: [0, 0, 0], parts: { barrel: [0.02, 0, 0], turret: [0.03, 0.04, 0] } },
    { t: 0.33, rootPos: [0, 0.06, 0], parts: { barrel: [-0.03, 0, 0], turret: [-0.04, -0.04, 0] } },
    { t: 0.67, rootPos: [0, 0, 0], parts: { barrel: [0.02, 0, 0], turret: [0.03, 0.04, 0] } },
    { t: 1, rootPos: [0, 0.06, 0], parts: { barrel: [-0.03, 0, 0], turret: [-0.04, -0.04, 0] } },
  ], ['muzzleFlash']);
  const attack = addVisible([
    { t: 0, rootPos: [0, 0, -0.02], partsPos: { barrel: [0, 0, -0.18] }, parts: { barrel: [0.02, 0, 0], turret: [-0.03, 0, 0] } },
    { t: 0.33, rootPos: [0, 0.01, -0.10], partsPos: { barrel: [0, 0, 0.04] }, parts: { barrel: [-0.06, 0, 0], turret: [0.09, 0, 0] } },
    { t: 0.67, rootPos: [0, 0, -0.04], partsPos: { barrel: [0, 0, -0.12] }, parts: { barrel: [0.03, 0, 0], turret: [-0.02, 0, 0] } },
    { t: 1, rootPos: [0, 0, -0.01], partsPos: { barrel: [0, 0, -0.03] }, parts: { barrel: [0, 0, 0], turret: [0, 0, 0] } },
  ], [1], ['muzzleFlash']);

  const asset = k.finish('kerajaan_doraemon_siege_direct_artillery', 'siege.direct_artillery', 'Artileri Lurus Doraemon', 'siege', 'vehicle_wheeled', {
    partParents: { chassis: null, turret: 'chassis', barrel: 'turret', muzzleFlash: 'barrel' },
    bones: {
      chassis: { parent: null, pivot: [0, 0.6, 0] },
      turret: { parent: 'chassis', pivot: [0, 1.1, -0.15] },
      barrel: { parent: 'turret', pivot: [0, 1.62, 0.2] },
    },
    animations: [],
    customAnimations: [anim('rest', 2.2, true, rest), anim('move', 0.85, true, move), anim('attack', 0.9, false, attack)],
  });
  fitAndGround(asset);
  return asset;
}
