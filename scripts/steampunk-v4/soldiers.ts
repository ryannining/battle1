/** Frontline steampunk soldiers: char.melee, char.guard, char.heavy_melee, char.ranged, char.precision_ranged. */
import { SP, SteamKit } from './kit.ts';
import { fitAndGround } from '../v4/contract.ts';
import {
  addHumanoid, addRoundShield, addTowerShield, addBowShield, addSword, addSpear, addHammer, addRifle, addMuzzleFlash,
  humanoidParents, pickBones, completeParents,
} from './humanoid.ts';
import { clip, bipedRest, bipedMove, bipedDeath, humanoidBones, type Key, type V3 } from './anim.ts';
import type { P } from '../v4/kit.ts';

function finalizeBiped(
  k: SteamKit, id: string, registryId: string, name: string, rigKind: string, combatKind: string, b: number,
  clips: P[], opts: { shield?: boolean; muzzle?: boolean } = {},
): P {
  const names = [...new Set(k.parts.map((p) => String(p.part)))];
  const base = humanoidParents(opts);
  if (names.includes('backpack')) base.backpack = 'torso';
  const parents = completeParents(k.parts, base);
  const bones = pickBones(humanoidBones(b), names);
  const asset = k.finish(id, registryId, name, 'character', rigKind, {
    combatKind, partParents: parents, bones, animations: [], customAnimations: clips,
  });
  fitAndGround(asset);
  return asset;
}

export function buildMelee(): P {
  const k = new SteamKit();
  const j = addHumanoid(k, { helmet: 'knight', armor: SP.brass, cloth: SP.clothRed, coat: SP.clothRed, backpack: 'boiler', glow: SP.cyan });
  addRoundShield(k, j.handL, SP.brass);
  addSword(k, j.handR, { blade: SP.steelHi });
  const attack = clip('attack', 0.74, false, [
    { t: 0.0, rootPos: [0, 0, 0], parts: { torso: [0.06, -0.2, 0], head: [0, 0.2, 0], armR: [-0.5, -0.2, -0.15], forearmR: [-0.35, 0, 0], weaponR: [0.1, 0, 0], armL: [-0.25, 0.15, 0.15], forearmL: [-0.2, 0, 0], shieldL: [0.05, 0.1, 0], legL: [0, 0, 0], shinL: [0, 0, 0], legR: [0, 0, 0], shinR: [0, 0, 0] } },
    { t: 0.33, rootPos: [0, 0.05, -0.1], parts: { torso: [-0.25, -0.55, -0.1], head: [0.18, 0.35, 0], armR: [-2.2, -0.25, -0.25], forearmR: [-0.5, 0, 0], weaponR: [-0.35, 0, 0], armL: [-0.9, 0.3, 0.25], forearmL: [-0.4, 0, 0], shieldL: [0.25, 0.35, 0.15], legL: [-0.22, 0, 0], shinL: [0.12, 0, 0], legR: [0.22, 0, 0], shinR: [0.2, 0, 0] } },
    { t: 0.67, rootPos: [0, -0.02, 0.22], parts: { torso: [0.3, 0.25, 0.06], head: [-0.2, -0.2, 0], armR: [-1.0, 0.15, 0.15], forearmR: [-0.1, 0, 0], weaponR: [0.2, 0, 0], armL: [0.35, -0.2, 0.3], forearmL: [-0.3, 0, 0], shieldL: [-0.25, -0.2, 0.2], legL: [-0.5, 0, 0], shinL: [0.26, 0, 0], legR: [0.36, 0, 0], shinR: [0.2, 0, 0] } },
    { t: 1.0, rootPos: [0, -0.05, 0.18], parts: { torso: [0.45, 0.65, 0.16], head: [-0.3, -0.4, 0], armR: [0.5, 0.65, 0.5], forearmR: [-0.2, 0, 0], weaponR: [0.7, 0.3, 0], armL: [0.55, -0.35, 0.35], forearmL: [-0.25, 0, 0], shieldL: [-0.4, -0.3, 0.25], legL: [-0.34, 0, 0], shinL: [0.18, 0, 0], legR: [0.26, 0, 0], shinR: [0.15, 0, 0] } },
  ]);
  return finalizeBiped(k, 'steampunk_char_melee', 'char.melee', 'Pejuang Utama Uap', 'biped', 'sword', j.b, [
    bipedRest({ shield: true }), bipedMove({ shield: true }), attack, bipedDeath({ shield: true }),
  ], { shield: true });
}

export function buildGuard(): P {
  const k = new SteamKit();
  const j = addHumanoid(k, { helmet: 'knight', armor: SP.brassLo, cloth: SP.clothBlue, coat: SP.clothBlue, glow: SP.glow });
  addTowerShield(k, j.handL);
  addSpear(k, j.handR, { headColor: SP.steelHi });
  const attack = clip('attack', 0.78, false, [
    { t: 0.0, rootPos: [0, 0, -0.04], parts: { torso: [0.05, 0.28, 0], head: [0, -0.15, 0], armR: [0.35, 0.1, 0.1], forearmR: [-0.65, 0, 0], weaponR: [-0.15, 0, 0], armL: [-0.2, 0.2, 0.1], forearmL: [-0.25, 0, 0], shieldL: [0, 0.12, 0], legL: [-0.1, 0, 0], shinL: [0.08, 0, 0], legR: [0.18, 0, 0], shinR: [0.12, 0, 0] }, partsPos: { weaponR: [0, 0, -0.18] } },
    { t: 0.33, rootPos: [0, 0.03, -0.1], parts: { torso: [-0.06, 0.48, 0], head: [0.05, -0.25, 0], armR: [0.15, 0.05, 0], forearmR: [-0.88, 0, 0], weaponR: [-0.25, 0, 0], armL: [-0.3, 0.22, 0.1], forearmL: [-0.3, 0, 0], shieldL: [0.05, 0.2, 0], legL: [-0.22, 0, 0], shinL: [0.14, 0, 0], legR: [0.26, 0, 0], shinR: [0.18, 0, 0] }, partsPos: { weaponR: [0, 0, -0.3] } },
    { t: 0.67, rootPos: [0, 0, 0.18], parts: { torso: [0.14, -0.12, 0], head: [-0.08, 0.1, 0], armR: [-0.38, -0.05, 0], forearmR: [-0.12, 0, 0], weaponR: [0.08, 0, 0], armL: [0.1, 0.05, 0.1], forearmL: [-0.2, 0, 0], shieldL: [-0.05, -0.1, 0], legL: [-0.42, 0, 0], shinL: [0.24, 0, 0], legR: [0.34, 0, 0], shinR: [0.18, 0, 0] }, partsPos: { weaponR: [0, 0, 0.42] } },
    { t: 1.0, rootPos: [0, 0.02, 0.28], parts: { torso: [0.18, -0.3, 0], head: [-0.1, 0.14, 0], armR: [-0.58, -0.1, 0], forearmR: [-0.05, 0, 0], weaponR: [0.12, 0, 0], armL: [0.18, 0.02, 0.1], forearmL: [-0.18, 0, 0], shieldL: [-0.1, -0.15, 0], legL: [-0.5, 0, 0], shinL: [0.28, 0, 0], legR: [0.4, 0, 0], shinR: [0.2, 0, 0] }, partsPos: { weaponR: [0, 0, 0.56] } },
  ]);
  const hold: Record<string, V3> = { armR: [-0.1, 0, 0], forearmR: [-0.1, 0, 0], weaponR: [0.02, 0, 0] };
  return finalizeBiped(k, 'steampunk_char_guard', 'char.guard', 'Garda Perisai Kuningan', 'biped', 'spear', j.b, [
    bipedRest({ shield: true, hold }), bipedMove({ shield: true, hold }), attack, bipedDeath({ shield: true, hold }),
  ], { shield: true });
}

export function buildHeavyMelee(): P {
  const k = new SteamKit();
  const j = addHumanoid(k, { b: 1.28, helmet: 'mech', armor: SP.brass, metal: SP.iron, cloth: SP.ironLo, leather: SP.ironHi, backpack: 'boiler', glow: SP.glow });
  addHammer(k, j.handR);
  // extra armor skirt plates on pelvis
  k.taper('pelvis', 0, 0.72, 0.02, 0.52, 0.36, 0.44, 0.3, 0.28, SP.brassLo, { metalness: 0.48, roughness: 0.46 });
  k.rivetsZ('pelvis', -0.16, 0.16, 0.86, 0.2, 4, SP.brassHi, 0.03);
  const attack = clip('attack', 0.95, false, [
    { t: 0.0, rootPos: [0, 0, 0], parts: { torso: [-0.1, -0.3, 0], head: [0, 0.15, 0], armR: [-0.9, -0.2, -0.2], forearmR: [-0.5, 0, 0], weaponR: [-0.2, 0, 0], armL: [-0.6, 0.2, 0.2], forearmL: [-0.3, 0, 0], legL: [0, 0, 0], shinL: [0, 0, 0], legR: [0, 0, 0], shinR: [0, 0, 0] } },
    { t: 0.33, rootPos: [0, 0.06, -0.1], parts: { torso: [-0.38, -0.45, 0], head: [0.15, 0.25, 0], armR: [-2.3, -0.2, -0.2], forearmR: [-0.6, 0, 0], weaponR: [-0.5, 0, 0], armL: [-1.2, 0.3, 0.25], forearmL: [-0.45, 0, 0], legL: [-0.2, 0, 0], shinL: [0.14, 0, 0], legR: [0.22, 0, 0], shinR: [0.2, 0, 0], pelvis: [-0.12, 0, 0] } },
    { t: 0.67, rootPos: [0, -0.04, 0.18], parts: { torso: [0.36, 0.15, 0], head: [-0.18, -0.15, 0], armR: [-1.1, 0.1, 0.1], forearmR: [-0.15, 0, 0], weaponR: [0.1, 0, 0], armL: [0.1, -0.2, 0.25], forearmL: [-0.25, 0, 0], legL: [-0.46, 0, 0], shinL: [0.26, 0, 0], legR: [0.36, 0, 0], shinR: [0.22, 0, 0], pelvis: [0.16, 0, 0] } },
    { t: 1.0, rootPos: [0, -0.09, 0.24], parts: { torso: [0.64, 0.3, 0.05], head: [-0.3, -0.3, 0], armR: [-0.15, 0.2, 0.1], forearmR: [0.05, 0, 0], weaponR: [0.35, 0, 0], armL: [0.42, -0.3, 0.3], forearmL: [-0.25, 0, 0], legL: [-0.54, 0, 0], shinL: [0.3, 0, 0], legR: [0.42, 0, 0], shinR: [0.26, 0, 0], pelvis: [0.24, 0, 0] } },
  ]);
  return finalizeBiped(k, 'steampunk_char_heavy_melee', 'char.heavy_melee', 'Infanteri Berat Ketel', 'mech', 'unarmed', j.b, [
    bipedRest({ heavy: true }), bipedMove({ heavy: true }), attack, bipedDeath({ heavy: true }),
  ]);
}

export function buildRanged(): P {
  const k = new SteamKit();
  const j = addHumanoid(k, { helmet: 'goggles', armor: SP.brass, cloth: SP.clothOlive, coat: SP.clothOlive, glow: SP.cyan });
  addBowShield(k, j.handL);
  // quiver on back
  k.cyl('torso', 0.17, 0.96, -0.17, 0.055, 0.07, 0.44, SP.leather, { radialSegments: 8, roughness: 0.8 });
  for (let i = 0; i < 3; i++) k.pbox('torso', 0.14 + i * 0.03, 1.43, -0.17, 0.025, 0.13, 0.025, SP.woodHi);
  const [ax, ay, az] = j.handR;
  k.cylBetween('weaponR', ax, ay, az - 0.02, ax, ay, az + 0.5, 0.026, 0.026, SP.woodHi, { radialSegments: 6 });
  k.cylBetween('weaponR', ax, ay, az + 0.5, ax, ay, az + 0.62, 0.052, 0.04, SP.steelHi, { radialSegments: 6, metalness: 0.7 });
  k.pbox('weaponR', ax, ay + 0.04, az + 0.04, 0.03, 0.085, 0.15, SP.clothRed);
  k.pbox('weaponR', ax, ay - 0.04, az + 0.04, 0.03, 0.085, 0.15, SP.clothRed);
  const attack = clip('attack', 0.86, false, [
    { t: 0.0, rootPos: [0, 0, 0], parts: { torso: [0.05, -0.35, 0], head: [0, 0.2, 0], armR: [-1.35, -0.15, -0.2], forearmR: [-1.25, 0, 0], weaponR: [-0.2, 0, 0], armL: [-0.65, 0.2, 0.1], forearmL: [-0.15, 0, 0], shieldL: [0.05, 0.15, 0.05], legL: [-0.16, 0, 0], shinL: [0.1, 0, 0], legR: [0.2, 0, 0], shinR: [0.14, 0, 0] } },
    { t: 0.33, rootPos: [0, 0.02, -0.04], parts: { torso: [-0.05, -0.5, 0], head: [0.04, 0.25, 0], armR: [-1.45, -0.2, -0.25], forearmR: [-1.6, 0, 0], weaponR: [-0.3, 0, 0], armL: [-0.75, 0.25, 0.1], forearmL: [-0.15, 0, 0], shieldL: [0.02, 0.2, 0], legL: [-0.2, 0, 0], shinL: [0.12, 0, 0], legR: [0.24, 0, 0], shinR: [0.16, 0, 0] }, partsPos: { weaponR: [0, 0, -0.1] } },
    { t: 0.67, rootPos: [0, 0, 0.04], parts: { torso: [0.08, -0.42, 0], head: [-0.04, 0.2, 0], armR: [-1.35, -0.15, -0.2], forearmR: [-1.15, 0, 0], weaponR: [-0.1, 0, 0], armL: [-0.65, 0.2, 0.1], forearmL: [-0.15, 0, 0], shieldL: [0, 0.15, 0.05], legL: [-0.18, 0, 0], shinL: [0.1, 0, 0], legR: [0.22, 0, 0], shinR: [0.14, 0, 0] } },
    { t: 1.0, rootPos: [0, 0.01, 0.02], parts: { torso: [0.12, -0.15, 0], head: [-0.02, 0.1, 0], armR: [-0.75, 0.15, 0.1], forearmR: [-0.35, 0, 0], weaponR: [0.15, 0, 0], armL: [-0.5, 0.2, 0.1], forearmL: [-0.2, 0, 0], shieldL: [0.05, 0.05, 0], legL: [-0.1, 0, 0], shinL: [0.08, 0, 0], legR: [0.16, 0, 0], shinR: [0.1, 0, 0] } },
  ]);
  const hold: Record<string, V3> = { armR: [-1.1, -0.15, -0.15], forearmR: [-0.7, 0, 0], weaponR: [0.02, 0, 0] };
  return finalizeBiped(k, 'steampunk_char_ranged', 'char.ranged', 'Pemanah Katup Uap', 'biped', 'bow', j.b, [
    bipedRest({ shield: true, hold }), bipedMove({ shield: true, hold }), attack, bipedDeath({ shield: true, hold }),
  ], { shield: true });
}

export function buildPrecisionRanged(): P {
  const k = new SteamKit();
  const j = addHumanoid(k, { helmet: 'brim', armor: SP.brassLo, cloth: SP.clothOlive, coat: SP.clothOlive, leather: SP.leatherHi, glow: SP.glow });
  const muzzle = addRifle(k, j.handR, { long: true, scope: true, color: SP.brass });
  addMuzzleFlash(k, muzzle, SP.fire, 0.17);
  const attack = clip('attack', 0.8, false, [
    { t: 0.0, rootPos: [0, 0, 0], hiddenParts: ['muzzleFlash'], parts: { torso: [0.05, -0.25, 0], head: [0, 0.15, 0], armR: [-0.6, -0.15, -0.1], forearmR: [-0.55, 0, 0], weaponR: [0.08, 0, 0], armL: [-0.7, 0.25, 0.1], forearmL: [-0.25, 0, 0], legL: [-0.14, 0, 0], shinL: [0.1, 0, 0], legR: [0.18, 0, 0], shinR: [0.12, 0, 0] } },
    { t: 0.33, rootPos: [0, 0.01, -0.05], partsVisible: { muzzleFlash: true }, parts: { torso: [-0.12, -0.2, 0], head: [-0.04, 0.18, 0], armR: [-0.85, -0.1, -0.1], forearmR: [-0.7, 0, 0], weaponR: [-0.18, 0, 0], armL: [-0.85, 0.22, 0.1], forearmL: [-0.22, 0, 0], legL: [-0.18, 0, 0], shinL: [0.12, 0, 0], legR: [0.22, 0, 0], shinR: [0.16, 0, 0] } },
    { t: 0.67, rootPos: [0, 0, -0.16], hiddenParts: ['muzzleFlash'], parts: { torso: [-0.2, -0.15, 0], head: [-0.08, 0.2, 0], armR: [-1.0, -0.1, -0.1], forearmR: [-0.85, 0, 0], weaponR: [-0.38, 0, 0], armL: [-0.92, 0.2, 0.1], forearmL: [-0.18, 0, 0], legL: [-0.22, 0, 0], shinL: [0.14, 0, 0], legR: [0.26, 0, 0], shinR: [0.18, 0, 0] } },
    { t: 1.0, rootPos: [0, 0.01, -0.08], hiddenParts: ['muzzleFlash'], parts: { torso: [0.02, -0.2, 0], head: [0, 0.15, 0], armR: [-0.72, -0.12, -0.1], forearmR: [-0.62, 0, 0], weaponR: [-0.05, 0, 0], armL: [-0.75, 0.22, 0.1], forearmL: [-0.22, 0, 0], legL: [-0.16, 0, 0], shinL: [0.1, 0, 0], legR: [0.2, 0, 0], shinR: [0.14, 0, 0] } },
  ]);
  const hold: Record<string, V3> = { armR: [-0.55, -0.12, -0.08], forearmR: [-0.45, 0, 0], weaponR: [0.05, 0, 0], armL: [-0.62, 0.24, 0.1], forearmL: [-0.25, 0, 0] };
  return finalizeBiped(k, 'steampunk_char_precision_ranged', 'char.precision_ranged', 'Penembak Jitu Berburu', 'biped', 'rifle', j.b, [
    bipedRest({ muzzle: true, hold }), bipedMove({ muzzle: true, hold }), attack, bipedDeath({ muzzle: true, hold }),
  ], { muzzle: true });
}
