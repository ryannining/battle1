/**
 * Kerajaan Wei — 8 humanoid units (7 line units + field medic).
 */
import { WeiKit, WEI, shade, polyRect, type P } from './kit.ts';
import {
  body, parents, bones, restKeys, moveKeys, deathKeys, buildAnims, finishUnit,
  wSword, wSpear, wBattleAxe, wBow, wArrow, wCrossbow, wFireLance, wMedicStaff, wShield,
  type Key, GX, GY, GZ,
} from './units-base.ts';

// ---------------- Attack keyframe builders (4 keys each, f0 !== f3) ----------------

const swordAttack = (extra: Record<string, number[]> = {}): Key[] => [
  { rp: [0, 0, -0.05], p: { torso: [0.04, -0.12, 0], head: [-0.03, 0.06, 0], armR: [-0.35, -0.10, -0.12], forearmR: [-0.30, 0, 0], weaponR: [0.10, 0, 0], armL: [-0.25, 0.15, 0.15], forearmL: [-0.45, 0, 0], shieldL: [0.05, 0, 0], legL: [-0.1, 0, 0], shinL: [0.05, 0, 0], legR: [0.15, 0, 0], shinR: [0.1, 0, 0], ...extra } },
  { rp: [0, 0.05, -0.12], p: { torso: [-0.25, -0.50, -0.10], head: [0.20, 0.40, 0], armR: [-2.45, -0.25, -0.25], forearmR: [-0.60, 0, 0], weaponR: [-0.45, 0, 0], armL: [-0.95, 0.35, 0.25], forearmL: [-0.55, 0, 0], shieldL: [0.25, 0.25, 0], legL: [-0.25, 0, 0], shinL: [0.15, 0, 0], legR: [0.25, 0, 0], shinR: [0.15, 0, 0], ...extra } },
  { rp: [0, -0.02, 0.22], p: { torso: [0.28, 0.15, 0.05], head: [-0.20, -0.10, 0], armR: [-1.25, 0.15, 0.10], forearmR: [-0.08, 0, 0], weaponR: [0.15, 0, 0], armL: [0.35, -0.20, 0.30], forearmL: [-0.30, 0, 0], shieldL: [-0.15, -0.2, 0], legL: [-0.52, 0, 0], shinL: [0.28, 0, 0], legR: [0.38, 0, 0], shinR: [0.2, 0, 0], ...extra } },
  { rp: [0, -0.06, 0.16], p: { torso: [0.48, 0.65, 0.18], head: [-0.32, -0.50, 0], armR: [0.55, 0.70, 0.55], forearmR: [-0.25, 0, 0], weaponR: [0.75, 0.30, 0], armL: [0.60, -0.40, 0.40], forearmL: [-0.25, 0, 0], shieldL: [-0.2, -0.25, 0], legL: [-0.35, 0, 0], shinL: [0.20, 0, 0], legR: [0.28, 0, 0], shinR: [0.16, 0, 0], ...extra } },
];

const spearAttack = (extra: Record<string, number[]> = {}): Key[] => [
  { rp: [0, 0, -0.08], p: { torso: [-0.08, -0.28, 0], head: [0.05, 0.22, 0], armR: [0.30, -0.15, 0], forearmR: [0.12, 0, 0], weaponR: [-0.06, 0, 0], armL: [-0.30, 0.20, 0.12], forearmL: [-0.40, 0, 0], shieldL: [0.10, 0.15, 0], legL: [-0.15, 0, 0], shinL: [0.08, 0, 0], legR: [0.2, 0, 0], shinR: [0.12, 0, 0], ...extra } },
  { rp: [0, 0.02, -0.30], p: { torso: [-0.16, -0.45, 0], head: [0.10, 0.34, 0], armR: [-0.35, -0.25, -0.10], forearmR: [-0.55, 0, 0], weaponR: [-0.25, 0, 0], armL: [-0.20, 0.30, 0.18], forearmL: [-0.50, 0, 0], shieldL: [0.22, 0.25, 0], legL: [-0.3, 0, 0], shinL: [0.15, 0, 0], legR: [0.35, 0, 0], shinR: [0.2, 0, 0], ...extra } },
  { rp: [0, 0.02, 0.28], p: { torso: [0.20, 0.25, 0], head: [-0.12, -0.20, 0], armR: [-0.15, 0.10, 0], forearmR: [-0.05, 0, 0], weaponR: [0.10, 0, 0], armL: [0.10, -0.10, 0.20], forearmL: [-0.28, 0, 0], shieldL: [-0.15, -0.15, 0], legL: [-0.55, 0, 0], shinL: [0.30, 0, 0], legR: [0.42, 0, 0], shinR: [0.18, 0, 0], ...extra } },
  { rp: [0, 0, 0.22], p: { torso: [0.16, 0.20, 0], head: [-0.10, -0.16, 0], armR: [-0.10, 0.05, 0], forearmR: [0, 0, 0], weaponR: [0.02, 0, 0], armL: [0.05, -0.05, 0.18], forearmL: [-0.30, 0, 0], shieldL: [-0.1, -0.1, 0], legL: [-0.42, 0, 0], shinL: [0.24, 0, 0], legR: [0.34, 0, 0], shinR: [0.16, 0, 0], ...extra } },
];

const axeAttack = (extra: Record<string, number[]> = {}): Key[] => [
  { rp: [0, 0, -0.06], p: { torso: [0.04, -0.15, 0], head: [-0.02, 0.1, 0], armR: [-0.30, -0.10, -0.10], forearmR: [-0.25, 0, 0], weaponR: [0.08, 0, 0], armL: [-0.2, 0.15, 0.15], forearmL: [-0.45, 0, 0], legL: [-0.1, 0, 0], shinL: [0.06, 0, 0], legR: [0.15, 0, 0], shinR: [0.1, 0, 0], ...extra } },
  { rp: [0, 0.05, -0.12], p: { torso: [-0.25, -0.40, -0.10], head: [0.18, 0.32, 0], armR: [-2.50, -0.20, -0.25], forearmR: [-0.60, 0, 0], weaponR: [-0.50, 0, 0], armL: [-1.2, 0.2, 0.2], forearmL: [-0.5, 0, 0], legL: [-0.22, 0, 0], shinL: [0.14, 0, 0], legR: [0.24, 0, 0], shinR: [0.14, 0, 0], ...extra } },
  { rp: [0, -0.03, 0.24], p: { torso: [0.30, 0.12, 0.06], head: [-0.20, -0.08, 0], armR: [-1.10, 0.12, 0.08], forearmR: [-0.08, 0, 0], weaponR: [0.20, 0, 0], armL: [0.3, -0.2, 0.25], forearmL: [-0.35, 0, 0], legL: [-0.5, 0, 0], shinL: [0.26, 0, 0], legR: [0.38, 0, 0], shinR: [0.2, 0, 0], ...extra } },
  { rp: [0, -0.07, 0.2], p: { torso: [0.52, 0.5, 0.16], head: [-0.34, -0.4, 0], armR: [0.55, 0.55, 0.5], forearmR: [-0.2, 0, 0], weaponR: [0.78, 0.25, 0], armL: [0.55, -0.35, 0.35], forearmL: [-0.3, 0, 0], legL: [-0.4, 0, 0], shinL: [0.22, 0, 0], legR: [0.3, 0, 0], shinR: [0.16, 0, 0], ...extra } },
];

const bowAttack = (extra: Record<string, number[]> = {}): Key[] => [
  { rp: [0, 0, 0], p: { torso: [0, -0.15, 0], head: [0, 0.15, 0], armL: [-0.25, 0.25, 0], forearmL: [-0.35, 0, 0], shieldL: [0, 0, 0], armR: [0.05, -0.15, 0], forearmR: [0, 0, 0], weaponR: [0, 0, 0], legL: [-0.1, 0, 0], shinL: [0.06, 0, 0], legR: [0.15, 0, 0], shinR: [0.08, 0, 0], ...extra } },
  { rp: [0, 0, -0.02], p: { torso: [0, -0.42, 0], head: [0, 0.42, 0], armL: [-0.45, 0.45, 0], forearmL: [-0.15, 0, 0], shieldL: [0.05, 0.15, 0], armR: [-0.35, -0.35, 0], forearmR: [-0.25, 0, 0], weaponR: [0, 0, 0], legL: [-0.15, 0, 0], shinL: [0.08, 0, 0], legR: [0.2, 0, 0], shinR: [0.1, 0, 0], ...extra } },
  { rp: [0, 0, -0.02], p: { torso: [0, -0.45, 0], head: [0, 0.45, 0], armL: [-0.45, 0.45, 0], forearmL: [-0.12, 0, 0], shieldL: [0.05, 0.15, 0], armR: [-0.45, -0.75, 0], forearmR: [-1.0, 0, 0], weaponR: [0.05, 0, 0], legL: [-0.15, 0, 0], shinL: [0.08, 0, 0], legR: [0.2, 0, 0], shinR: [0.1, 0, 0], ...extra } },
  { rp: [0, 0, 0.04], p: { torso: [0, -0.35, 0], head: [0, 0.35, 0], armL: [-0.42, 0.42, 0], forearmL: [-0.15, 0, 0], shieldL: [0.03, 0.12, 0], armR: [-0.20, -0.10, 0], forearmR: [-0.10, 0, 0], weaponR: [0, 0, 0], legL: [-0.12, 0, 0], shinL: [0.07, 0, 0], legR: [0.18, 0, 0], shinR: [0.1, 0, 0], ...extra } },
];
// bow draw key positions for the arrow hand
const bowAttackPos: Record<string, number[]>[] = [
  { weaponR: [0, 0, 0] }, { weaponR: [0, 0, -0.12] }, { weaponR: [0, 0, -0.40] }, { weaponR: [0, 0, 0.35] },
];
function bowKeys(extra: Record<string, number[]> = {}): Key[] {
  const keys = bowAttack(extra);
  keys.forEach((k, i) => { k.pos = { ...(k.pos ?? {}), ...bowAttackPos[i] }; });
  return keys;
}

const crossbowAttack = (extra: Record<string, number[]> = {}): Key[] => [
  { rp: [0, 0, 0], p: { torso: [0.03, -0.12, 0], head: [-0.02, 0.1, 0], armR: [-0.15, 0, -0.05], forearmR: [-0.10, 0, 0], weaponR: [0.03, 0, 0], armL: [-0.30, 0.25, 0], forearmL: [-0.35, 0, 0], shieldL: [0, 0, 0], legL: [-0.1, 0, 0], shinL: [0.05, 0, 0], legR: [0.15, 0, 0], shinR: [0.08, 0, 0], ...extra } },
  { rp: [0, 0.01, -0.14], fire: ['muzzleFlash'], p: { torso: [-0.12, -0.06, 0], head: [0.05, 0.04, 0], armR: [-0.32, 0, -0.05], forearmR: [-0.20, 0, 0], weaponR: [-0.22, 0, 0], armL: [-0.35, 0.28, 0], forearmL: [-0.22, 0, 0], shieldL: [0.14, 0, 0], legL: [-0.2, 0, 0], shinL: [0.1, 0, 0], legR: [0.25, 0, 0], shinR: [0.14, 0, 0], ...extra } },
  { rp: [0, 0, -0.06], p: { torso: [-0.05, -0.05, 0], head: [0.02, 0.03, 0], armR: [-0.20, 0, -0.04], forearmR: [-0.12, 0, 0], weaponR: [-0.10, 0, 0], armL: [-0.32, 0.26, 0], forearmL: [-0.26, 0, 0], shieldL: [0.06, 0, 0], legL: [-0.14, 0, 0], shinL: [0.07, 0, 0], legR: [0.18, 0, 0], shinR: [0.1, 0, 0], ...extra } },
  { rp: [0, 0, -0.02], p: { torso: [-0.02, -0.08, 0], head: [0, 0.06, 0], armR: [-0.16, 0, -0.04], forearmR: [-0.10, 0, 0], weaponR: [-0.04, 0, 0], armL: [-0.30, 0.25, 0], forearmL: [-0.30, 0, 0], shieldL: [0.02, 0, 0], legL: [-0.12, 0, 0], shinL: [0.06, 0, 0], legR: [0.16, 0, 0], shinR: [0.09, 0, 0], ...extra } },
];

const fireLanceAttack = (extra: Record<string, number[]> = {}): Key[] => [
  { rp: [0, 0, -0.04], p: { torso: [-0.04, -0.18, 0], head: [0.02, 0.14, 0], armR: [-0.15, -0.10, -0.05], forearmR: [-0.12, 0, 0], weaponR: [0.02, 0, 0], armL: [-0.45, 0.25, 0.12], forearmL: [-0.30, 0, 0], legL: [-0.12, 0, 0], shinL: [0.06, 0, 0], legR: [0.18, 0, 0], shinR: [0.1, 0, 0], ...extra } },
  { rp: [0, 0.01, -0.16], fire: ['muzzleFlash'], p: { torso: [-0.18, -0.08, 0], head: [0.08, 0.05, 0], armR: [-0.34, 0, -0.05], forearmR: [-0.22, 0, 0], weaponR: [-0.26, 0, 0], armL: [-0.50, 0.28, 0.15], forearmL: [-0.35, 0, 0], legL: [-0.26, 0, 0], shinL: [0.14, 0, 0], legR: [0.3, 0, 0], shinR: [0.16, 0, 0], ...extra } },
  { rp: [0, 0, -0.08], p: { torso: [-0.08, -0.06, 0], head: [0.03, 0.04, 0], armR: [-0.22, 0, -0.05], forearmR: [-0.14, 0, 0], weaponR: [-0.12, 0, 0], armL: [-0.47, 0.26, 0.13], forearmL: [-0.32, 0, 0], legL: [-0.18, 0, 0], shinL: [0.09, 0, 0], legR: [0.22, 0, 0], shinR: [0.12, 0, 0], ...extra } },
  { rp: [0, 0, -0.03], p: { torso: [-0.03, -0.12, 0], head: [0.02, 0.09, 0], armR: [-0.16, -0.05, -0.05], forearmR: [-0.10, 0, 0], weaponR: [-0.04, 0, 0], armL: [-0.45, 0.25, 0.12], forearmL: [-0.30, 0, 0], legL: [-0.14, 0, 0], shinL: [0.07, 0, 0], legR: [0.18, 0, 0], shinR: [0.1, 0, 0], ...extra } },
];

const healAttack = (extra: Record<string, number[]> = {}): Key[] => [
  { rp: [0, 0, 0], p: { torso: [0.03, 0, 0], head: [-0.02, 0, 0], armR: [-0.20, 0, 0], forearmR: [-0.20, 0, 0], weaponR: [0.10, 0, 0], armL: [-0.20, 0.10, 0.10], forearmL: [-0.45, 0, 0], shieldL: [0, 0, 0], ...extra } },
  { rp: [0, 0.03, 0], p: { torso: [-0.10, 0.08, 0], head: [0.08, -0.05, 0], armR: [-0.90, 0, -0.10], forearmR: [-0.35, 0, 0], weaponR: [-0.75, 0, 0], armL: [-0.55, 0.20, 0.15], forearmL: [-0.35, 0, 0], shieldL: [0.05, 0, 0], ...extra } },
  { rp: [0, 0.05, 0], p: { torso: [-0.14, 0.12, 0], head: [0.10, -0.08, 0], armR: [-1.10, 0, -0.12], forearmR: [-0.40, 0, 0], weaponR: [-0.95, 0, 0], armL: [-0.75, 0.25, 0.20], forearmL: [-0.25, 0, 0], shieldL: [0.08, 0, 0], ...extra } },
  { rp: [0, 0.02, 0], p: { torso: [-0.06, 0.05, 0], head: [0.04, -0.03, 0], armR: [-0.70, 0, -0.06], forearmR: [-0.28, 0, 0], weaponR: [-0.55, 0, 0], armL: [-0.50, 0.15, 0.15], forearmL: [-0.32, 0, 0], shieldL: [0.04, 0, 0], ...extra } },
];

// ---------------- Unit builders ----------------

export function buildMelee(themeId: string): P {
  const k = new WeiKit();
  body(k, { armor: WEI.blue, tunic: WEI.navy, helmet: WEI.blue, plume: WEI.blueHi });
  wShield(k);
  wSword(k, 'weaponR');
  return finishUnit(k, `${themeId}_char_melee`, 'char.melee', 'Pejuang Utama Wei', {
    combatKind: 'sword',
    partParents: parents(),
    bones: bones({}, { shield: true }),
    customAnimations: buildAnims(null, restKeys({ shieldL: [0.02, 0, 0] }), moveKeys({ shieldL: [0.04, 0, 0] }), swordAttack(), deathKeys(), { attackDur: 0.72 }),
  });
}

export function buildGuard(themeId: string): P {
  const k = new WeiKit();
  body(k, { armor: '#2f5798', tunic: WEI.navy, helmet: WEI.blue, plume: WEI.goldHi, heavy: true, beard: true });
  wShield(k, 'shieldL', { x: 0.40, y: 1.08, z: 0.36, w: 0.64, h: 0.90 });
  wSpear(k, 'weaponR', [GX, GY, GZ], { front: 1.32, back: -0.78, crescent: false, tassel: true });
  return finishUnit(k, `${themeId}_char_guard`, 'char.guard', 'Garda Perisai Wei', {
    combatKind: 'spear',
    partParents: parents(),
    bones: bones({}, { shield: true }),
    customAnimations: buildAnims(null, restKeys({ shieldL: [0.02, 0, 0] }), moveKeys({ shieldL: [0.04, 0, 0] }), spearAttack(), deathKeys(), { attackDur: 0.68 }),
  });
}

export function buildHeavyMelee(themeId: string): P {
  const k = new WeiKit();
  body(k, { armor: '#26467e', tunic: '#182d52', helmet: '#22406f', plume: '#d14a3a', heavy: true, beard: true });
  // iron shoulder studs + back plate
  k.box('torso', 0, 1.32, -0.15, 0.36, 0.34, 0.08, WEI.steelDark, { bevel: 0.03, metalness: 0.5, roughness: 0.45 });
  k.pbox('torso', 0, 1.46, -0.19, 0.24, 0.07, 0.04, WEI.gold, { metalness: 0.55, roughness: 0.4 });
  wBattleAxe(k, 'weaponR');
  return finishUnit(k, `${themeId}_char_heavy_melee`, 'char.heavy_melee', 'Infanteri Berat Wei', {
    combatKind: 'sword',
    partParents: parents(),
    bones: bones(),
    customAnimations: buildAnims(null, restKeys(), moveKeys(), axeAttack(), deathKeys(), { attackDur: 0.8 }),
  });
}

function addQuiver(k: WeiKit, x = 0.12): void {
  k.cylBetween('torso', x, 1.06, -0.20, -x * 0.6, 1.52, -0.24, 0.085, 0.095, WEI.wood, { radialSegments: 8, roughness: 0.75 });
  k.torus('torso', x * 0.86, 1.46, -0.235, 0.09, 0.028, WEI.gold, { rot: [0.1, 0, 0.2], metalness: 0.55, roughness: 0.42 });
  for (let i = 0; i < 3; i++) {
    const ox = (i - 1) * 0.05;
    k.cylBetween('torso', -x * 0.6 + ox, 1.50, -0.24, -x * 0.6 + ox * 1.3, 1.78, -0.26, 0.02, 0.016, WEI.cream, { radialSegments: 5 });
    k.ell('torso', -x * 0.6 + ox * 1.3, 1.80, -0.26, 0.032, 0.045, 0.032, WEI.blueHi, { radialSegs: 6, heightSegs: 4, roughness: 0.8 });
  }
}

export function buildRanged(themeId: string): P {
  const k = new WeiKit();
  body(k, { armor: '#35609e', tunic: '#1f3a6b', helmet: WEI.blue, plume: WEI.cream });
  addQuiver(k);
  wBow(k, 'shieldL', [0.42, 1.34, 0.30], 0.60);
  wArrow(k, 'weaponR');
  return finishUnit(k, `${themeId}_char_ranged`, 'char.ranged', 'Pemanah Wei', {
    combatKind: 'bow',
    partParents: parents(),
    bones: bones({}, { shield: true, weaponPivot: [-0.31, 1.0, 0.26] }),
    customAnimations: buildAnims(null, restKeys({ shieldL: [0.04, 0, 0] }), moveKeys({ shieldL: [0.04, 0, 0] }), bowKeys(), deathKeys(), { attackDur: 0.75 }),
  });
}

export function buildPrecisionRanged(themeId: string): P {
  const k = new WeiKit();
  body(k, { armor: '#2a4c86', tunic: WEI.navy, helmet: WEI.blue, plume: WEI.goldHi, beard: true });
  k.box('torso', 0.02, 1.22, -0.15, 0.30, 0.22, 0.07, WEI.woodDark, { bevel: 0.025, roughness: 0.75 });
  wCrossbow(k);
  return finishUnit(k, `${themeId}_char_precision_ranged`, 'char.precision_ranged', 'Penembak Jitu Wei', {
    combatKind: 'rifle',
    partParents: parents(),
    bones: bones({}, { shield: true }),
    customAnimations: buildAnims(null, restKeys({ shieldL: [0.02, 0, 0] }), moveKeys({ shieldL: [0.02, 0, 0] }), crossbowAttack(), deathKeys(), { attackDur: 0.6 }),
  });
}

export function buildExplosiveRanged(themeId: string): P {
  const k = new WeiKit();
  body(k, { armor: '#324d7c', tunic: '#22345a', helmet: '#2c3e63', plume: '#d98032' });
  // powder gourd on hip
  k.polyLathe('pelvis', 0.20, 0.10, [[0.06, 0], [0.11, 0.08], [0.09, 0.18], [0.045, 0.25], [0.03, 0.30]], WEI.brown, { y0: 0.86, radialSegments: 8, roughness: 0.75 });
  k.cyl('pelvis', 0.20, 1.14, 0.10, 0.035, 0.03, 0.05, WEI.red, { radialSegments: 6 });
  k.torus('pelvis', 0.20, 0.98, 0.10, 0.045, 0.018, WEI.gold, { metalness: 0.55, roughness: 0.42 });
  wFireLance(k);
  return finishUnit(k, `${themeId}_char_explosive_ranged`, 'char.explosive_ranged', 'Penembak Api Wei', {
    combatKind: 'rifle',
    partParents: parents({ muzzleFlash: 'weaponR' }),
    bones: bones({ muzzleFlash: { parent: 'weaponR', pivot: [-0.31, 1.0, 1.6] } }),
    customAnimations: buildAnims('muzzleFlash', restKeys(), moveKeys(), fireLanceAttack(), deathKeys(), { attackDur: 0.7 }),
  });
}

export function buildSpecialRanged(themeId: string): P {
  const k = new WeiKit();
  body(k, { armor: '#24509a', tunic: '#1b3a70', helmet: WEI.blue, plume: WEI.goldHi, heavy: true, beard: true });
  // cape (part cape, parent torso)
  k.polyExtrude('cape', [[-0.24, 1.48], [0.24, 1.48], [0.36, 0.52], [0.16, 0.44], [0, 0.52], [-0.16, 0.44], [-0.36, 0.52]], 0.055, WEI.blue, { axis: 'z', pos: [0, 0, -0.19], roughness: 0.85, metalness: 0.02, texture: { kind: 'fabric', scale: 0.7, strength: 0.4, bump: 0.4 } });
  k.pbox('cape', 0, 0.56, -0.155, 0.66, 0.055, 0.04, WEI.gold, { metalness: 0.5, roughness: 0.42 });
  k.pbox('cape', 0, 1.10, -0.155, 0.06, 0.70, 0.03, WEI.gold, { metalness: 0.5, roughness: 0.42 });
  // war banner on back
  k.cyl('banner', 0.07, 1.02, -0.26, 0.048, 0.034, 1.64, WEI.woodDark, { radialSegments: 7, roughness: 0.6 });
  k.ell('banner', 0.07, 2.70, -0.26, 0.075, 0.09, 0.075, WEI.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.6, roughness: 0.36 });
  for (let i = 0; i < 4; i++) {
    const seg = 0.17, xx = 0.10 + seg * (i + 0.5);
    const wave = Math.sin(i * 1.35) * 0.035;
    k.pbox('banner', xx, 2.34 + wave, -0.26, seg + 0.02, 0.42 * (1 - i * 0.05), 0.04, i % 2 === 0 ? WEI.blue : WEI.blueHi, { roughness: 0.85, metalness: 0.02 });
  }
  k.pbox('banner', 0.10 + 0.34, 2.545, -0.235, 0.68, 0.045, 0.03, WEI.gold, { metalness: 0.5, roughness: 0.42 });
  k.pbox('banner', 0.10 + 0.34, 2.14, -0.235, 0.68, 0.045, 0.03, WEI.gold, { metalness: 0.5, roughness: 0.42 });
  k.ell('banner', 0.26, 2.34, -0.23, 0.09, 0.09, 0.025, WEI.goldHi, { radialSegs: 10, heightSegs: 5, metalness: 0.55, roughness: 0.38 });
  k.ell('banner', 0.26, 2.34, -0.215, 0.04, 0.04, 0.02, WEI.blueLo, { radialSegs: 8, heightSegs: 4 });
  // flaming javelin (weaponR) + flameTip child
  wSpear(k, 'weaponR', [GX, GY, GZ], { front: 1.30, back: -0.74, tassel: false, color: WEI.redLacquer });
  k.cylBetween('weaponR', GX, GY, GZ + 0.92, GX, GY, GZ + 1.02, 0.06, 0.06, WEI.gold, { radialSegments: 8, metalness: 0.55, roughness: 0.4 });
  k.flame('flameTip', GX, GY - 0.10, GZ + 1.52, 0.62, 0.22);
  k.ell('flameTip', GX, GY, GZ + 1.58, 0.11, 0.11, 0.11, WEI.flameHi, { radialSegs: 8, heightSegs: 5, emissive: true, emissiveIntensity: 2.4 });
  const extraRest: Record<string, number[]> = { cape: [0.03, 0, 0], banner: [0.03, 0, 0], flameTip: [0, 0, 0] };
  const restPer: Record<string, number[]>[] = [{}, { cape: [0.07, 0, 0], banner: [0.07, 0, 0] }, {}, {}];
  const movePer: Record<string, number[]>[] = [
    { cape: [0.25, 0, 0.04], banner: [0.18, 0, 0.05] }, { cape: [0.14, 0, 0], banner: [0.1, 0, 0] },
    { cape: [0.25, 0, -0.04], banner: [0.18, 0, -0.05] }, { cape: [0.14, 0, 0], banner: [0.1, 0, 0] },
  ];
  const atk: Key[] = [
    { rp: [0, 0, -0.06], p: { torso: [-0.04, -0.2, 0], head: [0.03, 0.16, 0], armR: [-0.4, -0.1, -0.1], forearmR: [-0.3, 0, 0], weaponR: [0.08, 0, 0], armL: [-0.3, 0.2, 0.15], forearmL: [-0.45, 0, 0], cape: [0.05, 0, 0], banner: [0.05, 0, 0], legL: [-0.15, 0, 0], shinL: [0.08, 0, 0], legR: [0.2, 0, 0], shinR: [0.12, 0, 0] } },
    { rp: [0, 0.05, -0.14], p: { torso: [-0.28, -0.5, -0.08], head: [0.2, 0.4, 0], armR: [-2.2, -0.2, -0.2], forearmR: [-0.6, 0, 0], weaponR: [-0.5, 0, 0], armL: [-0.9, 0.35, 0.25], forearmL: [-0.55, 0, 0], cape: [0.35, 0, 0], banner: [0.3, 0, 0], legL: [-0.28, 0, 0], shinL: [0.16, 0, 0], legR: [0.32, 0, 0], shinR: [0.18, 0, 0] } },
    { rp: [0, -0.02, 0.28], p: { torso: [0.32, 0.22, 0.06], head: [-0.22, -0.14, 0], armR: [-1.0, 0.15, 0.1], forearmR: [-0.05, 0, 0], weaponR: [0.22, 0, 0], armL: [0.35, -0.22, 0.3], forearmL: [-0.3, 0, 0], cape: [0.15, 0, 0], banner: [0.1, 0, 0], legL: [-0.55, 0, 0], shinL: [0.3, 0, 0], legR: [0.42, 0, 0], shinR: [0.2, 0, 0] } },
    { rp: [0, -0.05, 0.22], p: { torso: [0.5, 0.6, 0.16], head: [-0.3, -0.45, 0], armR: [0.55, 0.62, 0.5], forearmR: [-0.2, 0, 0], weaponR: [0.76, 0.28, 0], armL: [0.6, -0.4, 0.4], forearmL: [-0.25, 0, 0], cape: [0.5, 0, 0], banner: [0.35, 0, 0], legL: [-0.4, 0, 0], shinL: [0.22, 0, 0], legR: [0.32, 0, 0], shinR: [0.16, 0, 0] } },
  ];
  return finishUnit(k, `${themeId}_char_special_ranged`, 'char.special_ranged', 'Jenderal Wei', {
    combatKind: 'spear',
    partParents: parents({ cape: 'torso', banner: 'torso', flameTip: 'weaponR' }),
    bones: bones({
      cape: { parent: 'torso', pivot: [0, 1.48, -0.19] },
      banner: { parent: 'torso', pivot: [0.07, 1.5, -0.26] },
      flameTip: { parent: 'weaponR', pivot: [-0.31, 1.0, 1.78] },
    }),
    customAnimations: buildAnims(null, restKeys(extraRest, restPer), moveKeys({ cape: [0.2, 0, 0], banner: [0.15, 0, 0] }, movePer), atk, deathKeys({ cape: [0.1, 0, 0], banner: [0.2, 0, 0] }, [{}, { cape: [0.4, 0, 0], banner: [0.5, 0, 0] }, { cape: [0.7, 0, 0], banner: [0.8, 0, 0.3] }] as Record<string, number[]>[]), { attackDur: 0.76 }),
  });
}

export function buildFieldMedic(themeId: string): P {
  const k = new WeiKit();
  body(k, { armor: WEI.robe, tunic: WEI.robe, helmet: WEI.blue, plume: null, elder: true, robe: true, trim: WEI.gold });
  // blue shawl collar over robe
  k.pbox('torso', 0, 1.44, 0.15, 0.40, 0.10, 0.06, WEI.blueHi, { roughness: 0.82 });
  k.pbox('torso', 0, 1.20, 0.155, 0.30, 0.035, 0.05, WEI.cream, { roughness: 0.85 });
  // medicine box + gourd on left arm (shieldL part)
  k.box('shieldL', 0.38, 1.0, 0.36, 0.30, 0.28, 0.24, WEI.wood, { bevel: 0.035, roughness: 0.7, texture: { kind: 'wood_plank', scale: 0.4, strength: 0.4, bump: 0.4 } });
  k.pbox('shieldL', 0.38, 1.145, 0.36, 0.31, 0.05, 0.25, WEI.gold, { metalness: 0.55, roughness: 0.42 });
  k.pbox('shieldL', 0.38, 1.0, 0.485, 0.07, 0.10, 0.035, WEI.goldHi, { metalness: 0.6, roughness: 0.36 });
  k.pbox('shieldL', 0.38, 1.0, 0.49, 0.20, 0.035, 0.03, WEI.gold, { metalness: 0.55, roughness: 0.42 });
  k.polyLathe('shieldL', 0.46, 0.24, [[0.055, 0], [0.09, 0.07], [0.07, 0.15], [0.035, 0.20], [0.025, 0.24]], WEI.brown, { y0: 1.14, radialSegments: 8, roughness: 0.75 });
  k.cyl('shieldL', 0.46, 1.38, 0.24, 0.03, 0.025, 0.045, WEI.red, { radialSegments: 6 });
  wMedicStaff(k);
  return finishUnit(k, `${themeId}_support_field_medic`, 'support.field_medic', 'Dukun Perang Wei', {
    combatKind: 'unarmed',
    partParents: parents({ shieldL: 'forearmL', weaponR: 'forearmR' }),
    bones: bones({}, { shield: true }),
    customAnimations: buildAnims(null, restKeys(), moveKeys(), healAttack(), deathKeys(), { attackDur: 0.9 }),
  });
}
