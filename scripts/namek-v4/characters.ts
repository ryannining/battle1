/**
 * Kerajaan Namek — 9 unit pasukan + dukun (field medic).
 * Semua model Namek: kulit hijau, zirah ungu/krem, energi teal.
 */
import { NamekKit, C, type P } from './kit';
import { limbY, shade } from '../v4/kit';

type V3 = [number, number, number];

export interface BipedOpts {
  dy?: number;
  dz?: number;
  skin?: string;
  skinHi?: string;
  skinLo?: string;
  armor?: string;
  armorLo?: string;
  cloth?: string;
  boot?: string;
  cape?: string | null;
  skirt?: string | null;
  pauldron?: boolean;
  turban?: boolean;
  skipLegs?: boolean;
  heavy?: boolean;
}

const HAND_R: V3 = [-0.28, 0.98, 0.24];
const HAND_L: V3 = [0.28, 0.98, 0.24];

/** Build a Namekian biped body. Returns part coords used by weapons/animations. */
export function buildBiped(k: NamekKit, o: BipedOpts = {}): void {
  const dy = o.dy ?? 0;
  const dz = o.dz ?? 0;
  const skin = o.skin ?? C.skin;
  const skinHi = o.skinHi ?? C.skinHi;
  const skinLo = o.skinLo ?? C.skinLo;
  const armor = o.armor ?? C.armor;
  const armorLo = o.armorLo ?? C.armorLo;
  const cloth = o.cloth ?? C.cloth;
  const boot = o.boot ?? C.tealLo;
  const p = (x: number, y: number, z: number): V3 => [x, y + dy, z + dz];

  // ---- Pelvis / belt / hips ----
  k.box('pelvis', 0, 0.92 + dy, dz, 0.34, 0.18, 0.24, armorLo, { bevel: 0.04 });
  k.box('pelvis', 0, 1.00 + dy, dz, 0.37, 0.065, 0.27, C.teal, { bevel: 0.025, metalness: 0.3, roughness: 0.5 });
  k.box('pelvis', 0, 1.00 + dy, 0.14 + dz, 0.095, 0.095, 0.04, C.gold, { bevel: 0.02, metalness: 0.55, roughness: 0.4 });
  k.ell('pelvis', 0, 1.00 + dy, 0.17 + dz, 0.045, 0.045, 0.03, C.energy, { emissive: true, emissiveIntensity: 1.8, radialSegs: 6, heightSegs: 4 });

  if (o.skirt) {
    // long robe skirt (Namek elder/medic)
    k.taper('pelvis', 0, 0.08 + dy, dz, 0.56, 0.44, 0.34, 0.26, 0.90, o.skirt, { roughness: 0.82 });
    k.pbox('pelvis', 0, 0.52 + dy, 0.24 + dz, 0.16, 0.80, 0.05, C.purple, { roughness: 0.8 });
    k.pbox('pelvis', 0, 0.14 + dy, 0.245 + dz, 0.34, 0.05, 0.055, C.gold, { metalness: 0.5 });
  }

  // ---- Torso ----
  k.taper('torso', 0, 0.98 + dy, dz, 0.30, 0.21, 0.46, 0.28, 0.42, skin, { topColor: skinHi, botColor: skinLo, roughness: 0.75 });
  // armour vest
  k.taper('torso', 0, 1.02 + dy, dz, 0.395, 0.30, 0.475, 0.315, 0.34, armor, { topColor: shade(armor, 0.14), botColor: armorLo, roughness: 0.65 });
  // chest trim + energy crest
  k.pbox('torso', 0, 1.065 + dy, 0.165 + dz, 0.42, 0.055, 0.05, C.gold, { metalness: 0.55, roughness: 0.4 });
  k.crestZ('torso', 0, 1.24 + dy, 0.17 + dz, 0.085);
  // collar/neck
  k.cyl('torso', 0, 1.38 + dy, dz, 0.075, 0.065, 0.14, skin, { radialSegments: 8, topColor: skinHi, botColor: skinLo });
  k.torus('torso', 0, 1.40 + dy, dz, 0.115, 0.03, o.turban ? C.gold : cloth, { metalness: o.turban ? 0.5 : 0.1, roughness: 0.6 });
  // shoulder pads
  if (o.pauldron !== false) {
    const ps = o.heavy ? 1.22 : 1;
    for (const sx of [-1, 1]) {
      k.ell('torso', sx * 0.275, 1.39 + dy, dz, 0.125 * ps, 0.085 * ps, 0.135 * ps, armor, { topColor: shade(armor, 0.2), botColor: armorLo, radialSegs: 10, heightSegs: 6 });
      k.ell('torso', sx * 0.285, 1.445 + dy, dz, 0.10 * ps, 0.035, 0.105 * ps, C.gold, { metalness: 0.55, roughness: 0.4, radialSegs: 10, heightSegs: 4 });
    }
  }

  // ---- Head ----
  k.namekHead('head', 0, 1.66 + dy, dz, 1, { skin, skinHi, skinLo });
  if (o.turban) {
    k.ell('head', 0, 1.78 + dy, dz - 0.02, 0.225, 0.155, 0.225, cloth, { topColor: C.clothHi, botColor: C.clothLo, roughness: 0.85, radialSegs: 12, heightSegs: 6 });
    k.torus('head', 0, 1.74 + dy, dz - 0.01, 0.205, 0.035, C.gold, { metalness: 0.55, roughness: 0.4 });
    k.ell('head', 0, 1.76 + dy, 0.205 + dz, 0.055, 0.055, 0.04, C.energy, { emissive: true, emissiveIntensity: 1.8, radialSegs: 8, heightSegs: 5 });
    // side drape
    for (const sx of [-1, 1]) {
      k.cylBetween('head', sx * 0.20, 1.74 + dy, dz - 0.06, sx * 0.24, 1.46 + dy, dz - 0.12, 0.075, 0.095, cloth, { radialSegments: 6, topColor: C.clothHi, botColor: C.clothLo });
    }
  }

  // ---- Arms ----
  const arm = (side: -1 | 1) => {
    const armPart = side > 0 ? 'armL' : 'armR';
    const forePart = side > 0 ? 'forearmL' : 'forearmR';
    const sx = side * 0.25;
    k.cylBetween(armPart, sx, 1.38 + dy, dz, side * 0.31, 1.14 + dy, 0.05 + dz, 0.078, 0.062, skin, { radialSegments: 8, topColor: skinHi, botColor: skinLo });
    // armband
    k.cylBetween(armPart, side * 0.29, 1.20 + dy, 0.03 + dz, side * 0.30, 1.16 + dy, 0.045 + dz, 0.07, 0.068, o.turban ? C.gold : C.teal, { radialSegments: 8, metalness: 0.3 });
    k.cylBetween(forePart, side * 0.31, 1.14 + dy, 0.05 + dz, side * 0.29, 0.98 + dy, 0.22 + dz, 0.062, 0.052, skin, { radialSegments: 8, topColor: skinHi, botColor: skinLo });
    // bracer
    k.cylBetween(forePart, side * 0.305, 1.10 + dy, 0.085 + dz, side * 0.295, 1.00 + dy, 0.18 + dz, 0.07, 0.062, armor, { radialSegments: 8, topColor: shade(armor, 0.15), botColor: armorLo });
    k.ell(forePart, side * 0.29, 0.97 + dy, 0.24 + dz, 0.062, 0.06, 0.065, skin, { radialSegs: 8, heightSegs: 6 });
  };
  arm(1);
  arm(-1);

  // ---- Legs ----
  if (!o.skipLegs) {
    const leg = (side: -1 | 1) => {
      const legPart = side > 0 ? 'legL' : 'legR';
      const shinPart = side > 0 ? 'shinL' : 'shinR';
      const sx = side * 0.11;
      k.cylBetween(legPart, sx, 0.92 + dy, 0.0 + dz, side * 0.12, 0.50 + dy, 0.01 + dz, 0.088, 0.068, armorLo, { radialSegments: 8, topColor: shade(armorLo, 0.18), botColor: shade(armorLo, -0.15) });
      k.cylBetween(shinPart, side * 0.12, 0.50 + dy, 0.01 + dz, side * 0.12, 0.09 + dy, 0.0 + dz, 0.068, 0.06, boot, { radialSegments: 8 });
      k.torus(shinPart, side * 0.12, 0.49 + dy, 0.01 + dz, 0.072, 0.024, C.gold, { metalness: 0.5 });
      k.box(shinPart, side * 0.12, 0.05 + dy, 0.06 + dz, 0.135, 0.10, 0.27, boot, { bevel: 0.03, roughness: 0.6 });
      k.box(shinPart, side * 0.12, 0.095 + dy, 0.145 + dz, 0.10, 0.035, 0.09, C.gold, { bevel: 0.015, metalness: 0.5 });
    };
    leg(1);
    leg(-1);
  }

  // ---- Cape ----
  if (o.cape) {
    const cy = dy;
    for (let i = 0; i < 4; i++) {
      const t = i / 3;
      const w = 0.46 + t * 0.28;
      const yy = 1.38 - t * 0.92 + cy;
      const zz = -0.17 - t * 0.10 + dz;
      k.box('cape', 0, yy, zz, w, 0.26, 0.06, i % 2 === 0 ? o.cape : shade(o.cape, -0.08), { bevel: 0.03, roughness: 0.86 });
    }
    // shoulder clasp
    k.torus('cape', 0, 1.40 + cy, 0.02 + dz, 0.19, 0.035, C.gold, { rot: [Math.PI / 2, 0, 0], metalness: 0.55, roughness: 0.4 });
  }
  void p;
}

export function bipedParents(extra: string[] = []): Record<string, string | null> {
  const pp: Record<string, string | null> = {
    pelvis: null,
    torso: 'pelvis',
    head: 'torso',
    armL: 'torso',
    forearmL: 'armL',
    armR: 'torso',
    forearmR: 'armR',
    legL: 'pelvis',
    shinL: 'legL',
    legR: 'pelvis',
    shinR: 'legR',
  };
  for (const e of extra) {
    if (e === 'shieldL') pp.shieldL = 'forearmL';
    else if (e === 'weaponR') pp.weaponR = 'forearmR';
    else if (e === 'cape') pp.cape = 'torso';
    else if (e === 'backpack') pp.backpack = 'torso';
  }
  return pp;
}

export function bipedBones(dy = 0, dz = 0, extra: string[] = []): Record<string, { parent: string | null; pivot: V3 }> {
  const b: Record<string, { parent: string | null; pivot: V3 }> = {
    pelvis: { parent: null, pivot: [0, 0.92 + dy, dz] },
    torso: { parent: 'pelvis', pivot: [0, 0.96 + dy, dz] },
    head: { parent: 'torso', pivot: [0, 1.46 + dy, dz] },
    armL: { parent: 'torso', pivot: [0.25, 1.38 + dy, dz] },
    forearmL: { parent: 'armL', pivot: [0.31, 1.14 + dy, 0.05 + dz] },
    armR: { parent: 'torso', pivot: [-0.25, 1.38 + dy, dz] },
    forearmR: { parent: 'armR', pivot: [-0.31, 1.14 + dy, 0.05 + dz] },
    legL: { parent: 'pelvis', pivot: [0.11, 0.92 + dy, dz] },
    shinL: { parent: 'legL', pivot: [0.12, 0.50 + dy, 0.01 + dz] },
    legR: { parent: 'pelvis', pivot: [-0.11, 0.92 + dy, dz] },
    shinR: { parent: 'legR', pivot: [-0.12, 0.50 + dy, 0.01 + dz] },
  };
  if (extra.includes('shieldL')) b.shieldL = { parent: 'forearmL', pivot: [0.29, 0.98 + dy, 0.24 + dz] };
  if (extra.includes('weaponR')) b.weaponR = { parent: 'forearmR', pivot: [-0.29, 0.98 + dy, 0.24 + dz] };
  if (extra.includes('cape')) b.cape = { parent: 'torso', pivot: [0, 1.40 + dy, -0.12 + dz] };
  if (extra.includes('backpack')) b.backpack = { parent: 'torso', pivot: [0, 1.22 + dy, -0.16 + dz] };
  return b;
}

// ---------------------------------------------------------------------------
// Weapons (all named weaponR / shieldL, blades & barrels aligned to +Z)
// ---------------------------------------------------------------------------
function hand(y = 0, z = 0): V3 {
  return [HAND_R[0], HAND_R[1] + y, HAND_R[2] + z];
}

export function sword(k: NamekKit, color = C.energy, y = 0, z = 0): void {
  const [x, hy, hz] = hand(y, z);
  k.cylBetween('weaponR', x, hy, hz - 0.14, x, hy, hz + 0.12, 0.036, 0.036, C.armorLo, { radialSegments: 8 });
  k.ell('weaponR', x, hy, hz - 0.17, 0.05, 0.05, 0.05, C.gold, { metalness: 0.6, roughness: 0.35, radialSegs: 8, heightSegs: 5 });
  k.box('weaponR', x, hy, hz + 0.13, 0.24, 0.085, 0.06, C.gold, { bevel: 0.02, metalness: 0.6, roughness: 0.35 });
  k.ell('weaponR', x, hy, hz + 0.135, 0.05, 0.05, 0.05, C.teal, { emissive: true, emissiveIntensity: 1.5, radialSegs: 6, heightSegs: 4 });
  // blade
  k.box('weaponR', x, hy, hz + 0.52, 0.055, 0.155, 0.72, color, { bevel: 0.02, emissive: true, emissiveIntensity: 1.5, roughness: 0.3, metalness: 0.2 });
  k.cylBetween('weaponR', x, hy, hz + 0.88, x, hy, hz + 1.08, 0.075, 0.01, C.energyHot, { radialSegments: 4, emissive: true, emissiveIntensity: 2 });
  k.pbox('weaponR', x, hy, hz + 0.52, 0.02, 0.04, 0.66, C.energyHot, { emissive: true, emissiveIntensity: 2.2 });
}

export function spear(k: NamekKit, y = 0, z = 0): void {
  const [x, hy, hz] = hand(y, z);
  k.cylBetween('weaponR', x, hy, hz - 0.55, x, hy, hz + 1.15, 0.034, 0.03, C.armorLo, { radialSegments: 8 });
  k.cylBetween('weaponR', x, hy, hz + 0.15, x, hy, hz + 0.23, 0.055, 0.055, C.teal, { radialSegments: 8, emissive: true, emissiveIntensity: 1.2 });
  k.cylBetween('weaponR', x, hy, hz + 0.62, x, hy, hz + 0.70, 0.055, 0.055, C.gold, { radialSegments: 8, metalness: 0.55 });
  // leaf spearhead + glowing edges
  k.cylBetween('weaponR', x, hy, hz + 1.12, x, hy, hz + 1.46, 0.10, 0.012, C.steel, { radialSegments: 4, topColor: C.white, botColor: C.steelLo, metalness: 0.6, roughness: 0.35 });
  k.cylBetween('weaponR', x, hy, hz + 1.18, x, hy, hz + 1.40, 0.045, 0.008, C.energy, { radialSegments: 4, emissive: true, emissiveIntensity: 1.8 });
  k.torus('weaponR', x, hy, hz + 1.12, 0.08, 0.025, C.gold, { rot: [Math.PI / 2, 0, 0], metalness: 0.55 });
}

export function greataxe(k: NamekKit, y = 0, z = 0): void {
  const [x, hy, hz] = hand(y, z);
  k.cylBetween('weaponR', x, hy, hz - 0.42, x, hy, hz + 0.95, 0.042, 0.038, C.armorLo, { radialSegments: 8 });
  k.ell('weaponR', x, hy, hz - 0.45, 0.06, 0.06, 0.06, C.gold, { metalness: 0.6, radialSegs: 8, heightSegs: 5 });
  // double axe blades near front
  for (const sy of [1, -1]) {
    k.box('weaponR', x, hy + sy * 0.30, hz + 0.78, 0.07, 0.34, 0.50, C.steel, { bevel: 0.03, topColor: C.white, botColor: C.steelLo, metalness: 0.65, roughness: 0.35 });
    k.box('weaponR', x, hy + sy * 0.50, hz + 0.80, 0.045, 0.11, 0.54, C.energy, { bevel: 0.015, emissive: true, emissiveIntensity: 1.7 });
  }
  k.box('weaponR', x, hy, hz + 0.80, 0.12, 0.20, 0.16, C.purple, { bevel: 0.03 });
  k.crestZ('weaponR', x, hy, hz + 0.90, 0.075);
  k.cylBetween('weaponR', x, hy, hz + 0.96, x, hy, hz + 1.22, 0.075, 0.012, C.steel, { radialSegments: 4, metalness: 0.6 });
}

export function roundShield(k: NamekKit, x = HAND_L[0], y = HAND_L[1], z = HAND_L[2], r = 0.34, tower = false): void {
  if (tower) {
    k.box('shieldL', x + 0.05, y + 0.08, z + 0.10, 0.10, 1.05, 0.62, C.armor, { bevel: 0.05, rot: [0, 0.18, 0] });
    k.box('shieldL', x + 0.075, y + 0.08, z + 0.105, 0.06, 0.86, 0.46, C.cloth, { bevel: 0.03, rot: [0, 0.18, 0] });
    k.crestZ('shieldL', x + 0.115, y + 0.12, z + 0.225, 0.14);
    k.pbox('shieldL', x + 0.06, y + 0.63, z + 0.20, 0.09, 0.10, 0.68, C.gold, { rot: [0, 0.18, 0], metalness: 0.55 });
    k.pbox('shieldL', x + 0.06, y - 0.47, z + 0.0, 0.09, 0.10, 0.68, C.gold, { rot: [0, 0.18, 0], metalness: 0.55 });
  } else {
    k.cylBetween('shieldL', x + 0.02, y + 0.02, z + 0.06, x + 0.08, y + 0.02, z + 0.16, r, r, C.armor, { radialSegments: 14, topColor: shade(C.armor, 0.15), botColor: C.armorLo });
    k.cylBetween('shieldL', x + 0.085, y + 0.02, z + 0.17, x + 0.10, y + 0.02, z + 0.185, r * 0.78, r * 0.78, C.cloth, { radialSegments: 14 });
    k.cylBetween('shieldL', x + 0.10, y + 0.02, z + 0.185, x + 0.13, y + 0.02, z + 0.21, r * 0.34, r * 0.34, C.gold, { radialSegments: 10, metalness: 0.6 });
    k.ell('shieldL', x + 0.14, y + 0.02, z + 0.215, 0.06, 0.06, 0.05, C.energy, { emissive: true, emissiveIntensity: 1.8 });
    k.torus('shieldL', x + 0.09, y + 0.02, z + 0.175, r * 0.94, 0.03, C.gold, { rot: [Math.PI / 2, 0, 0], metalness: 0.55 });
  }
}

export function heavyRifle(k: NamekKit, y = 0, z = 0, accent = C.energy): void {
  const [x, hy, hz] = hand(y, z);
  // stock + body
  k.box('weaponR', x, hy, hz - 0.34, 0.09, 0.17, 0.44, C.armorLo, { bevel: 0.03 });
  k.box('weaponR', x, hy, hz + 0.18, 0.12, 0.20, 0.62, C.armor, { bevel: 0.035 });
  k.pbox('weaponR', x, hy - 0.02, hz + 0.20, 0.125, 0.07, 0.50, C.cloth);
  k.box('weaponR', x, hy - 0.20, hz + 0.02, 0.075, 0.22, 0.13, C.armorLo, { bevel: 0.02 });
  // barrel + rings
  k.cylBetween('weaponR', x, hy + 0.02, hz + 0.48, x, hy + 0.02, hz + 1.12, 0.06, 0.05, C.steelLo, { radialSegments: 10, metalness: 0.6 });
  for (const zz of [0.66, 0.86, 1.04]) {
    k.cylBetween('weaponR', x, hy + 0.02, hz + zz, x, hy + 0.02, hz + zz + 0.05, 0.085, 0.085, C.gold, { radialSegments: 10, metalness: 0.55 });
  }
  k.cylBetween('weaponR', x, hy + 0.02, hz + 1.10, x, hy + 0.02, hz + 1.20, 0.065, 0.045, accent, { radialSegments: 8, emissive: true, emissiveIntensity: 1.8 });
  // scope + energy cell
  k.box('weaponR', x, hy + 0.15, hz + 0.22, 0.07, 0.09, 0.34, C.steelLo, { bevel: 0.025 });
  k.cylBetween('weaponR', x, hy + 0.15, hz + 0.06, x, hy + 0.15, hz + 0.38, 0.045, 0.045, C.teal, { radialSegments: 8, emissive: true, emissiveIntensity: 1.2 });
  k.cylBetween('weaponR', x, hy - 0.13, hz + 0.26, x, hy - 0.13, hz + 0.50, 0.065, 0.065, accent, { radialSegments: 8, emissive: true, emissiveIntensity: 1.6 });
  k.crestZ('weaponR', x, hy, hz + 0.50, 0.06);
}

export function flamer(k: NamekKit): void {
  const [x, hy, hz] = hand();
  // backpack fuel tank
  k.cylBetween('backpack', 0, 1.06, -0.24, 0, 1.44, -0.24, 0.14, 0.13, C.armor, { radialSegments: 10, topColor: shade(C.armor, 0.15), botColor: C.armorLo });
  k.torus('backpack', 0, 1.25, -0.24, 0.15, 0.035, C.gold, { metalness: 0.55 });
  k.cylBetween('backpack', 0, 1.20, -0.39, 0, 1.20, -0.15, 0.05, 0.05, C.fire, { radialSegments: 8, emissive: true, emissiveIntensity: 1.6 });
  k.cylBetween('backpack', 0.16, 1.40, -0.20, 0.10, 1.32, 0.15, 0.03, 0.03, C.steelLo, { radialSegments: 6 });
  // launcher body
  k.box('weaponR', x, hy, hz + 0.05, 0.10, 0.16, 0.36, C.armorLo, { bevel: 0.03 });
  k.cylBetween('weaponR', x, hy, hz + 0.20, x, hy, hz + 0.86, 0.085, 0.08, C.steelLo, { radialSegments: 10, metalness: 0.55 });
  k.cylBetween('weaponR', x, hy, hz + 0.40, x, hy, hz + 0.46, 0.105, 0.105, C.gold, { radialSegments: 10, metalness: 0.55 });
  k.cylBetween('weaponR', x, hy, hz + 0.72, x, hy, hz + 0.78, 0.105, 0.105, C.gold, { radialSegments: 10, metalness: 0.55 });
  // wide nozzle + flame tongue
  k.cylBetween('weaponR', x, hy, hz + 0.84, x, hy, hz + 1.02, 0.07, 0.15, C.armor, { radialSegments: 10, topColor: shade(C.armor, 0.2), botColor: C.armorLo });
  k.cylBetween('weaponR', x, hy, hz + 1.0, x, hy, hz + 1.20, 0.11, 0.03, C.fire, { radialSegments: 8, emissive: true, emissiveIntensity: 2.1 });
  k.ell('weaponR', x, hy, hz + 1.12, 0.08, 0.08, 0.13, C.fireHot, { emissive: true, emissiveIntensity: 2.4, radialSegs: 8, heightSegs: 5 });
  // side fuel canister
  k.cylBetween('weaponR', x - 0.10, hy - 0.04, hz + 0.14, x - 0.10, hy - 0.04, hz + 0.48, 0.06, 0.06, C.fire, { radialSegments: 8, emissive: true, emissiveIntensity: 1.5 });
}

export function bow(k: NamekKit, y = 0, z = 0): void {
  const x = HAND_L[0];
  const hy = HAND_L[1] + y;
  const hz = HAND_L[2] + z;
  // riser + limbs (vertical, arc bulging +Z)
  k.box('shieldL', x, hy + 0.06, hz + 0.12, 0.065, 0.30, 0.10, C.armor, { bevel: 0.025 });
  k.cylBetween('shieldL', x, hy + 0.18, hz + 0.14, x, hy + 0.62, hz + 0.02, 0.032, 0.022, C.armorLo, { radialSegments: 6 });
  k.cylBetween('shieldL', x, hy - 0.06, hz + 0.14, x, hy - 0.50, hz + 0.02, 0.032, 0.022, C.armorLo, { radialSegments: 6 });
  k.ell('shieldL', x, hy + 0.64, hz + 0.015, 0.035, 0.05, 0.035, C.energy, { emissive: true, emissiveIntensity: 1.8, radialSegs: 6, heightSegs: 4 });
  k.ell('shieldL', x, hy - 0.52, hz + 0.015, 0.035, 0.05, 0.035, C.energy, { emissive: true, emissiveIntensity: 1.8, radialSegs: 6, heightSegs: 4 });
  // string
  k.pbox('shieldL', x, hy + 0.06, hz - 0.02, 0.012, 1.12, 0.012, C.clothHi);
  k.pbox('shieldL', x, hy + 0.06, hz + 0.25, 0.06, 0.05, 0.24, C.gold, { metalness: 0.5 });
  // energy arrow on weaponR pointing +Z
  const [ax, ay, az] = hand(y, z);
  k.cylBetween('weaponR', ax, ay, az - 0.10, ax, ay, az + 0.68, 0.022, 0.02, C.wood, { radialSegments: 6 });
  k.cylBetween('weaponR', ax, ay, az + 0.68, ax, ay, az + 0.92, 0.055, 0.01, C.energy, { radialSegments: 4, emissive: true, emissiveIntensity: 2 });
  k.ell('weaponR', ax, ay, az + 0.30, 0.035, 0.07, 0.07, C.purple, { radialSegs: 6, heightSegs: 4 });
  k.ell('weaponR', ax, ay, az + 0.18, 0.035, 0.07, 0.07, C.purple, { radialSegs: 6, heightSegs: 4 });
}

export function kiOrbWeapon(k: NamekKit, x = HAND_R[0], y = HAND_R[1], z = HAND_R[2], r = 0.16, color = C.energy, withRing = true): void {
  k.orb('weaponR', x, y + 0.14, z + 0.32, r, color);
  if (withRing) {
    k.ringZ('weaponR', x, y + 0.14, z + 0.32, r * 1.55, 0.028, color);
    k.ringZ('weaponR', x, y + 0.14, z + 0.36, r * 2.0, 0.018, C.energyHot, { rot: [Math.PI / 2, 0.4, 0] });
  }
  // small energy sparks
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    k.ell('weaponR', x + Math.cos(a) * r * 1.5, y + 0.14 + Math.sin(a) * r * 1.2, z + 0.30, 0.03, 0.03, 0.03, C.energyHot, { emissive: true, emissiveIntensity: 2.2, radialSegs: 5, heightSegs: 3 });
  }
}

export function medicStaff(k: NamekKit): void {
  const x = 0.36;
  const z = 0.20;
  k.cylBetween('shieldL', x, 0.02, z, x, 1.78, z, 0.038, 0.032, C.wood, { radialSegments: 8, topColor: shade(C.wood, 0.2), botColor: C.woodLo });
  k.cylBetween('shieldL', x, 0.04, z, x, 0.14, z, 0.055, 0.045, C.gold, { radialSegments: 8, metalness: 0.55 });
  k.cylBetween('shieldL', x, 1.70, z, x, 1.80, z, 0.06, 0.075, C.gold, { radialSegments: 8, metalness: 0.55 });
  // crescent cradle + orb
  k.torus('shieldL', x, 1.93, z, 0.16, 0.028, C.gold, { rot: [Math.PI / 2, 0, 0], metalness: 0.55, roughness: 0.35 });
  k.orb('shieldL', x, 1.93, z, 0.12, C.energyHot);
  k.ringZ('shieldL', x, 1.93, z + 0.02, 0.21, 0.02, C.teal, { rot: [Math.PI / 2, 0, 0] });
}

// ---------------------------------------------------------------------------
// Animation builders for biped
// ---------------------------------------------------------------------------
type PoseMap = Record<string, V3>;

function pick(base: PoseMap, keys: string[], add?: PoseMap): PoseMap {
  const out: PoseMap = {};
  for (const key of keys) {
    const b = base[key] ?? [0, 0, 0];
    const a = add?.[key];
    out[key] = a ? [b[0] + a[0], b[1] + a[1], b[2] + a[2]] : [b[0], b[1], b[2]];
  }
  if (add) for (const key of Object.keys(add)) if (!keys.includes(key)) out[key] = add[key];
  return out;
}

export interface AnimSpec {
  base: PoseMap;
  trackParts: string[];
  kind: 'sword' | 'spear' | 'axe' | 'bow' | 'rifle' | 'flamer' | 'caster' | 'medic';
}

export function bipedAnims(spec: AnimSpec): P[] {
  const { base, trackParts, kind } = spec;
  const kf = (t: number, rootPos: V3, add: PoseMap = {}) => ({ t, rootPos, parts: pick(base, trackParts, add) });

  // --- rest ---
  const rest = {
    id: 'rest', duration: 1.9, loop: true, frames: 4,
    keyframes: [
      kf(0.0, [0, 0, 0]),
      kf(0.33, [0, 0.012, 0], { torso: [0.02, 0, 0], head: [-0.02, 0, 0], armR: [0.035, 0, 0], armL: [0.03, 0, 0], cape: [0.03, 0, 0] }),
      kf(0.67, [0, 0.006, 0], { torso: [0.01, 0, 0], head: [0.015, 0, 0], armR: [-0.025, 0, 0], armL: [-0.02, 0, 0], cape: [-0.02, 0, 0] }),
      kf(1.0, [0, 0, 0]),
    ],
  };

  // --- move ---
  const stride: PoseMap = { legL: [-0.55, 0, 0], shinL: [0.32, 0, 0], legR: [0.46, 0, 0], shinR: [0.40, 0, 0], torso: [0.10, 0.10, 0], head: [-0.08, -0.08, 0], armL: [0.34, 0, 0.06], forearmL: [-0.25, 0, 0], armR: [-0.30, 0, -0.06], forearmR: [0.16, 0, 0] };
  const pass1: PoseMap = { legL: [-0.10, 0, 0], shinL: [0.30, 0, 0], legR: [0.10, 0, 0], shinR: [0.42, 0, 0], torso: [0.12, 0, 0], head: [-0.10, 0, 0], armL: [0.08, 0, 0.05], forearmL: [-0.22, 0, 0], armR: [-0.06, 0, -0.05], forearmR: [0.10, 0, 0] };
  const move = {
    id: 'move', duration: 0.84, loop: true, frames: 4,
    keyframes: [
      kf(0.0, [0, 0.0, 0], stride),
      kf(0.33, [0, 0.05, 0], pass1),
      kf(0.67, [0, 0.0, 0], { legL: [0.46, 0, 0], shinL: [0.40, 0, 0], legR: [-0.55, 0, 0], shinR: [0.32, 0, 0], torso: [0.10, -0.10, 0], head: [-0.08, 0.08, 0], armL: [-0.30, 0, 0.06], forearmL: [-0.25, 0, 0], armR: [0.34, 0, -0.06], forearmR: [0.16, 0, 0] }),
      kf(1.0, [0, 0.05, 0], { legL: [0.10, 0, 0], shinL: [0.42, 0, 0], legR: [-0.10, 0, 0], shinR: [0.30, 0, 0], torso: [0.12, 0, 0], head: [-0.10, 0, 0], armL: [-0.06, 0, 0.05], forearmL: [-0.22, 0, 0], armR: [0.08, 0, -0.05], forearmR: [0.10, 0, 0] }),
    ],
  };

  // --- attack ---
  let atk: Array<{ t: number; rootPos: V3; add: PoseMap }>;
  if (kind === 'sword' || kind === 'axe') {
    const recoil = kind === 'axe' ? 1.2 : 1.0;
    atk = [
      { t: 0.0, rootPos: [0, 0.04, -0.10], add: { torso: [-0.16, -0.35, 0], head: [0.10, 0.30, 0], armR: [-1.55 * recoil, -0.15, -0.30], forearmR: [-0.55, 0, 0], weaponR: [-0.35, 0, 0], armL: [-0.65, 0.35, 0.25], forearmL: [-0.45, 0, 0], legL: [-0.15, 0, 0], legR: [0.25, 0, 0], shinR: [0.15, 0, 0] } },
      { t: 0.33, rootPos: [0, 0.07, -0.14], add: { torso: [-0.24, -0.45, 0], head: [0.14, 0.36, 0], armR: [-2.05 * recoil, -0.20, -0.35], forearmR: [-0.60, 0, 0], weaponR: [-0.55, 0, 0], armL: [-0.75, 0.40, 0.28], forearmL: [-0.45, 0, 0], legL: [-0.20, 0, 0], legR: [0.30, 0, 0], shinR: [0.18, 0, 0] } },
      { t: 0.67, rootPos: [0, -0.02, 0.18], add: { torso: [0.22, 0.28, 0.08], head: [-0.14, -0.22, 0], armR: [-0.70, 0.10, 0.10], forearmR: [-0.15, 0, 0], weaponR: [0.28, 0, 0], armL: [0.20, -0.20, 0.20], forearmL: [-0.25, 0, 0], legL: [-0.42, 0, 0], legR: [0.34, 0, 0], shinR: [0.22, 0, 0] } },
      { t: 1.0, rootPos: [0, -0.06, 0.14], add: { torso: [0.36, 0.40, 0.12], head: [-0.22, -0.32, 0], armR: [0.30, 0.35, 0.25], forearmR: [-0.20, 0, 0], weaponR: [0.55, 0.20, 0], armL: [0.35, -0.28, 0.24], forearmL: [-0.25, 0, 0], legL: [-0.34, 0, 0], legR: [0.26, 0, 0], shinR: [0.18, 0, 0] } },
    ];
  } else if (kind === 'spear') {
    atk = [
      { t: 0.0, rootPos: [0, 0.02, -0.10], add: { torso: [-0.05, -0.30, 0], head: [0.04, 0.26, 0], armR: [-0.50, -0.10, -0.10], forearmR: [-0.30, 0, 0], weaponR: [-0.10, 0, 0], armL: [0.10, 0.15, 0.10], legL: [-0.12, 0, 0], legR: [0.22, 0, 0] } },
      { t: 0.33, rootPos: [0, 0.03, -0.16], add: { torso: [-0.10, -0.42, 0], head: [0.06, 0.36, 0], armR: [-0.30, -0.15, -0.12], forearmR: [-0.10, 0, 0], weaponR: [-0.22, 0, 0], armL: [0.22, 0.22, 0.12], legL: [-0.16, 0, 0], legR: [0.28, 0, 0] } },
      { t: 0.67, rootPos: [0, 0.0, 0.30], add: { torso: [0.10, 0.30, 0.04], head: [-0.06, -0.24, 0], armR: [-0.95, 0.12, 0.08], forearmR: [-0.05, 0, 0], weaponR: [0.22, 0, 0], armL: [0.35, -0.18, 0.20], forearmL: [-0.25, 0, 0], legL: [-0.48, 0, 0], legR: [0.36, 0, 0], shinR: [0.20, 0, 0] } },
      { t: 1.0, rootPos: [0, -0.02, 0.18], add: { torso: [0.16, 0.42, 0.06], head: [-0.10, -0.34, 0], armR: [-0.82, 0.20, 0.10], forearmR: [-0.12, 0, 0], weaponR: [0.34, 0.15, 0], armL: [0.40, -0.25, 0.22], forearmL: [-0.25, 0, 0], legL: [-0.40, 0, 0], legR: [0.30, 0, 0], shinR: [0.18, 0, 0] } },
    ];
  } else if (kind === 'bow') {
    atk = [
      { t: 0.0, rootPos: [0, 0.02, -0.04], add: { torso: [-0.05, -0.25, 0], head: [0.03, 0.20, 0], armL: [-0.35, 0.10, 0.05], forearmL: [-0.30, 0, 0], shieldL: [0, 0, 0], armR: [-0.15, -0.10, -0.10], forearmR: [-0.50, 0, 0], weaponR: [-0.15, 0, 0] } },
      { t: 0.33, rootPos: [0, 0.03, -0.08], add: { torso: [-0.10, -0.42, 0], head: [0.06, 0.34, 0], armL: [-0.48, 0.10, 0.05], forearmL: [-0.25, 0, 0], shieldL: [0, 0, 0], armR: [-0.28, -0.14, -0.12], forearmR: [-1.05, 0, 0], weaponR: [-0.30, 0, 0] } },
      { t: 0.67, rootPos: [0, 0.01, 0.06], add: { torso: [0.05, 0.15, 0], head: [-0.03, -0.12, 0], armL: [-0.42, 0.08, 0.05], forearmL: [-0.20, 0, 0], shieldL: [0, 0, 0], armR: [-0.24, -0.08, -0.06], forearmR: [-0.10, 0, 0], weaponR: [0.12, 0, 0] } },
      { t: 1.0, rootPos: [0, 0.0, 0.02], add: { torso: [0.02, 0, 0], head: [0, 0, 0], armL: [-0.30, 0.06, 0.04], forearmL: [-0.15, 0, 0], shieldL: [0, 0, 0], armR: [-0.10, -0.04, -0.04], forearmR: [-0.05, 0, 0], weaponR: [0.05, 0, 0] } },
    ];
  } else if (kind === 'rifle' || kind === 'flamer') {
    const kick = kind === 'flamer' ? 0.06 : 0.11;
    atk = [
      { t: 0.0, rootPos: [0, 0, 0], add: { torso: [0, -0.08, 0], armR: [-0.08, 0, 0], forearmR: [0, 0, 0], weaponR: [0, 0, 0], armL: [-0.05, 0, 0] } },
      { t: 0.33, rootPos: [0, 0.015, -kick * 0.6], add: { torso: [-0.08, -0.10, 0], head: [0.05, 0.06, 0], armR: [-0.28, 0, 0.06], forearmR: [0.12, 0, 0], weaponR: [-0.20, 0, 0], armL: [-0.15, 0, 0.06], forearmL: [0.08, 0, 0] } },
      { t: 0.67, rootPos: [0, 0.03, -kick], add: { torso: [-0.14, -0.10, 0], head: [0.09, 0.06, 0], armR: [-0.42, 0, 0.08], forearmR: [0.22, 0, 0], weaponR: [-0.34, 0, 0], armL: [-0.22, 0, 0.08], forearmL: [0.14, 0, 0] } },
      { t: 1.0, rootPos: [0, 0, -kick * 0.25], add: { torso: [-0.04, -0.06, 0], head: [0.03, 0.04, 0], armR: [-0.14, 0, 0.02], forearmR: [0.06, 0, 0], weaponR: [-0.10, 0, 0], armL: [-0.08, 0, 0.02], forearmL: [0.04, 0, 0] } },
    ];
  } else if (kind === 'caster') {
    atk = [
      { t: 0.0, rootPos: [0, 0.02, -0.06], add: { torso: [-0.08, -0.20, 0], head: [0.06, 0.16, 0], armR: [-0.25, -0.10, -0.10], forearmR: [-0.45, 0, 0], weaponR: [-0.30, 0, 0], armL: [-0.15, 0.18, 0.14], forearmL: [-0.35, 0, 0] } },
      { t: 0.33, rootPos: [0, 0.06, -0.12], add: { torso: [-0.16, -0.32, 0], head: [0.10, 0.24, 0], armR: [-0.55, -0.14, -0.16], forearmR: [-0.80, 0, 0], weaponR: [-0.50, 0, 0], armL: [-0.30, 0.26, 0.20], forearmL: [-0.55, 0, 0], cape: [0.10, 0, 0] } },
      { t: 0.67, rootPos: [0, 0.0, 0.14], add: { torso: [0.10, 0.22, 0], head: [-0.06, -0.16, 0], armR: [-0.80, 0.08, 0.10], forearmR: [-0.05, 0, 0], weaponR: [0.18, 0, 0], armL: [-0.45, -0.10, 0.18], forearmL: [-0.30, 0, 0], cape: [-0.08, 0, 0] } },
      { t: 1.0, rootPos: [0, -0.02, 0.08], add: { torso: [0.16, 0.30, 0], head: [-0.10, -0.22, 0], armR: [-0.70, 0.14, 0.12], forearmR: [-0.10, 0, 0], weaponR: [0.26, 0.1, 0], armL: [-0.50, -0.16, 0.20], forearmL: [-0.30, 0, 0], cape: [-0.05, 0, 0] } },
    ];
  } else {
    // medic: raise heal orb
    atk = [
      { t: 0.0, rootPos: [0, 0, 0], add: { torso: [0.02, -0.06, 0], armR: [-0.20, 0, 0], forearmR: [-0.20, 0, 0], weaponR: [-0.10, 0, 0], armL: [-0.10, 0.08, 0.06] } },
      { t: 0.33, rootPos: [0, 0.04, -0.04], add: { torso: [-0.08, -0.10, 0], head: [0.08, 0.06, 0], armR: [-0.55, -0.05, -0.08], forearmR: [-0.30, 0, 0], weaponR: [-0.25, 0, 0], armL: [-0.16, 0.10, 0.10], cape: [0.06, 0, 0] } },
      { t: 0.67, rootPos: [0, 0.05, 0.06], add: { torso: [0.06, 0.10, 0], head: [-0.06, -0.08, 0], armR: [-0.85, 0.05, 0.06], forearmR: [-0.12, 0, 0], weaponR: [0.18, 0, 0], armL: [-0.20, -0.04, 0.10], cape: [-0.05, 0, 0] } },
      { t: 1.0, rootPos: [0, 0.0, 0.02], add: { torso: [0.10, 0.14, 0], head: [-0.08, -0.10, 0], armR: [-0.62, 0.08, 0.08], forearmR: [-0.20, 0, 0], weaponR: [0.26, 0.05, 0], armL: [-0.24, -0.08, 0.12], cape: [-0.02, 0, 0] } },
    ];
  }
  const attack = {
    id: 'attack', duration: kind === 'medic' ? 0.95 : 0.78, loop: false, frames: 4,
    keyframes: atk.map((f) => kf(f.t, f.rootPos, f.add)),
  };

  // --- death (3 keyframes) ---
  const death = {
    id: 'death', duration: 0.95, loop: false, frames: 3,
    keyframes: [
      kf(0.0, [0, 0, 0]),
      kf(0.5, [0, -0.24, -0.14], { pelvis: [-0.50, 0, 0.10], torso: [-0.40, 0.20, 0.14], head: [-0.32, -0.15, -0.18], armL: [-0.80, 0, 0.50], armR: [-0.60, 0, -0.50], weaponR: [0.30, 0, 0], shieldL: [0.20, 0, 0], legL: [0.40, 0, 0], shinL: [0.42, 0, 0], legR: [0.24, 0, 0], shinR: [0.34, 0, 0], cape: [0.35, 0, 0] }),
      kf(1.0, [0, -0.86, -0.28], { pelvis: [-1.48, 0, 0.06], torso: [-0.08, 0.05, 0.04], head: [-0.05, 0.22, -0.14], armL: [-0.15, 0, 0.95], armR: [-0.10, 0, -0.90], weaponR: [0.80, 0.30, 0], shieldL: [0.35, 0, 0.20], legL: [0.10, 0, 0.16], shinL: [0.12, 0, 0], legR: [0.05, 0, -0.14], shinR: [0.08, 0, 0], cape: [0.50, 0, 0] }),
    ],
  };
  return [rest, move, attack, death];
}

function baseFighter(): PoseMap {
  return { torso: [0.05, -0.05, 0], head: [-0.03, 0.05, 0], armL: [-0.55, 0.16, 0.18], forearmL: [-0.55, 0, 0], shieldL: [0.05, 0, 0], armR: [-0.62, -0.12, -0.15], forearmR: [-0.48, 0, 0], weaponR: [0.12, 0, 0], legL: [0, 0, 0], shinL: [0, 0, 0], legR: [0, 0, 0], shinR: [0, 0, 0] };
}
function baseRifle(): PoseMap {
  return { torso: [0.08, -0.10, 0], head: [-0.05, 0.09, 0], armL: [-0.85, 0.25, 0.22], forearmL: [-0.55, 0, 0], armR: [-0.90, -0.10, -0.12], forearmR: [-0.55, 0, 0], weaponR: [0, 0, 0], legL: [0, 0, 0], shinL: [0, 0, 0], legR: [0, 0, 0], shinR: [0, 0, 0] };
}
function baseCaster(): PoseMap {
  return { torso: [0.05, -0.06, 0], head: [-0.03, 0.06, 0], armR: [-0.95, -0.12, -0.16], forearmR: [-0.42, 0, 0], weaponR: [0, 0, 0], armL: [-0.25, 0.14, 0.14], forearmL: [-0.42, 0, 0], legL: [0, 0, 0], shinL: [0, 0, 0], legR: [0, 0, 0], shinR: [0, 0, 0], cape: [0, 0, 0] };
}

function humanoidExtra(kind: string): string[] {
  if (kind === 'bow') return ['weaponR', 'shieldL'];
  if (kind === 'medic') return ['weaponR', 'shieldL', 'cape'];
  if (kind === 'sword' || kind === 'spear') return ['weaponR', 'shieldL'];
  if (kind === 'axe') return ['weaponR'];
  return ['weaponR'];
}

// ---------------------------------------------------------------------------
// Individual units
// ---------------------------------------------------------------------------
export function buildCharacters(): Record<string, P> {
  const out: Record<string, P> = {};

  // 1. char.melee — Pejuang Utama (ki sword + round shield)
  {
    const k = new NamekKit();
    buildBiped(k, { armor: C.armor, armorLo: C.armorLo, cloth: C.cloth, boot: C.tealLo });
    sword(k);
    roundShield(k);
    out['char.melee'] = k.finish('namek_char_melee', 'char.melee', 'Pejuang Utama (Kerajaan Namek)', 'character', 'biped', {
      combatKind: 'sword',
      partParents: bipedParents(['weaponR', 'shieldL']),
      bones: bipedBones(0, 0, ['weaponR', 'shieldL']),
      customAnimations: bipedAnims({ base: baseFighter(), trackParts: ['torso', 'head', 'armL', 'forearmL', 'shieldL', 'armR', 'forearmR', 'weaponR', 'legL', 'shinL', 'legR', 'shinR'], kind: 'sword' }),
      animations: [],
    });
  }

  // 2. char.guard — Garda Perisai (spear + tower shield)
  {
    const k = new NamekKit();
    buildBiped(k, { armor: C.purple, armorLo: C.purpleLo, cloth: C.cloth, boot: C.armorLo, heavy: true, pauldron: true });
    spear(k);
    roundShield(k, 0.34, 0.98, 0.18, 0.34, true);
    out['char.guard'] = k.finish('namek_char_guard', 'char.guard', 'Garda Perisai (Kerajaan Namek)', 'character', 'biped', {
      combatKind: 'spear',
      partParents: bipedParents(['weaponR', 'shieldL']),
      bones: bipedBones(0, 0, ['weaponR', 'shieldL']),
      customAnimations: bipedAnims({ base: { ...baseFighter(), armL: [-0.72, 0.22, 0.22], forearmL: [-0.68, 0, 0], armR: [-0.48, -0.12, -0.10], forearmR: [-0.30, 0, 0], weaponR: [0.05, 0, 0] }, trackParts: ['torso', 'head', 'armL', 'forearmL', 'shieldL', 'armR', 'forearmR', 'weaponR', 'legL', 'shinL', 'legR', 'shinR'], kind: 'spear' }),
      animations: [],
    });
  }

  // 3. char.heavy_melee — Infanteri Berat (greataxe)
  {
    const k = new NamekKit();
    buildBiped(k, { armor: '#6b4a97', armorLo: C.armorLo, cloth: C.cloth, boot: C.armorLo, heavy: true });
    greataxe(k);
    out['char.heavy_melee'] = k.finish('namek_char_heavy_melee', 'char.heavy_melee', 'Infanteri Berat (Kerajaan Namek)', 'character', 'biped', {
      combatKind: 'sword',
      partParents: bipedParents(['weaponR']),
      bones: bipedBones(0, 0, ['weaponR']),
      customAnimations: bipedAnims({ base: { ...baseFighter(), armL: [-0.78, 0.24, 0.20], forearmL: [-0.45, 0, 0], shieldL: [0, 0, 0], armR: [-0.85, -0.14, -0.14], forearmR: [-0.60, 0, 0], weaponR: [0.05, 0, 0] }, trackParts: ['torso', 'head', 'armL', 'forearmL', 'armR', 'forearmR', 'weaponR', 'legL', 'shinL', 'legR', 'shinR'], kind: 'axe' }),
      animations: [],
    });
  }

  // 4. char.ranged — Pemanah (bow + energy arrow)
  {
    const k = new NamekKit();
    buildBiped(k, { armor: C.purple, armorLo: C.armorLo, cloth: C.cloth, boot: C.skinDark });
    bow(k);
    out['char.ranged'] = k.finish('namek_char_ranged', 'char.ranged', 'Pemanah (Kerajaan Namek)', 'character', 'biped', {
      combatKind: 'bow',
      partParents: bipedParents(['weaponR', 'shieldL']),
      bones: bipedBones(0, 0, ['weaponR', 'shieldL']),
      customAnimations: bipedAnims({ base: { ...baseCaster(), armL: [-0.85, 0.22, 0.14], forearmL: [-0.32, 0, 0], shieldL: [0, 0, 0], armR: [-1.05, -0.10, -0.12], forearmR: [-0.35, 0, 0], weaponR: [0, 0, 0] }, trackParts: ['torso', 'head', 'armL', 'forearmL', 'shieldL', 'armR', 'forearmR', 'weaponR', 'legL', 'shinL', 'legR', 'shinR'], kind: 'bow' }),
      animations: [],
    });
  }

  // 5. char.precision_ranged — Penembak Jitu (heavy energy rifle)
  {
    const k = new NamekKit();
    buildBiped(k, { armor: C.armor, armorLo: C.armorLo, cloth: C.cloth, boot: C.tealLo });
    heavyRifle(k, 0, 0, C.energy);
    out['char.precision_ranged'] = k.finish('namek_char_precision_ranged', 'char.precision_ranged', 'Penembak Jitu (Kerajaan Namek)', 'character', 'biped', {
      combatKind: 'rifle',
      partParents: bipedParents(['weaponR']),
      bones: bipedBones(0, 0, ['weaponR']),
      customAnimations: bipedAnims({ base: baseRifle(), trackParts: ['torso', 'head', 'armL', 'forearmL', 'armR', 'forearmR', 'weaponR', 'legL', 'shinL', 'legR', 'shinR'], kind: 'rifle' }),
      animations: [],
    });
  }

  // 6. char.explosive_ranged — Peledak Api (plasma flamer + tank)
  {
    const k = new NamekKit();
    buildBiped(k, { armor: '#7a4a8e', armorLo: C.armorLo, cloth: C.cloth, boot: C.woodLo });
    flamer(k);
    out['char.explosive_ranged'] = k.finish('namek_char_explosive_ranged', 'char.explosive_ranged', 'Peledak Api (Kerajaan Namek)', 'character', 'biped', {
      combatKind: 'rifle',
      partParents: bipedParents(['weaponR', 'backpack']),
      bones: bipedBones(0, 0, ['weaponR', 'backpack']),
      customAnimations: bipedAnims({ base: baseRifle(), trackParts: ['torso', 'head', 'armL', 'forearmL', 'armR', 'forearmR', 'weaponR', 'legL', 'shinL', 'legR', 'shinR', 'backpack'], kind: 'flamer' }),
      animations: [],
    });
  }

  // 7. char.special_ranged — Spesialis Jarak Jauh (Namekian elder, white cape/turban, ki orb)
  {
    const k = new NamekKit();
    buildBiped(k, { armor: C.purple, armorLo: C.purpleLo, cloth: C.cloth, boot: C.goldLo, cape: C.cloth, skirt: C.purple, turban: true, pauldron: false });
    kiOrbWeapon(k, -0.28, 1.0, 0.24, 0.16, C.energy);
    // extra shoulder mantle (cloth)
    for (const sx of [-1, 1]) {
      k.ell('torso', sx * 0.27, 1.36, 0, 0.14, 0.09, 0.16, C.cloth, { topColor: C.clothHi, botColor: C.clothLo, roughness: 0.82, radialSegs: 10, heightSegs: 6 });
      k.ell('torso', sx * 0.27, 1.33, 0, 0.145, 0.03, 0.165, C.gold, { metalness: 0.5, roughness: 0.45, radialSegs: 10, heightSegs: 4 });
    }
    // floating energy shards around the orb hand
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      k.ell('weaponR', -0.28 + Math.cos(a) * 0.30, 1.18 + Math.sin(a) * 0.22, 0.60, 0.035, 0.06, 0.035, C.energyHot, { emissive: true, emissiveIntensity: 2.1, radialSegs: 6, heightSegs: 4 });
    }
    out['char.special_ranged'] = k.finish('namek_char_special_ranged', 'char.special_ranged', 'Spesialis Jarak Jauh (Kerajaan Namek)', 'character', 'biped', {
      combatKind: 'unarmed',
      partParents: bipedParents(['weaponR', 'cape']),
      bones: bipedBones(0, 0, ['weaponR', 'cape']),
      customAnimations: bipedAnims({ base: baseCaster(), trackParts: ['torso', 'head', 'armL', 'forearmL', 'armR', 'forearmR', 'weaponR', 'legL', 'shinL', 'legR', 'shinR', 'cape'], kind: 'caster' }),
      animations: [],
    });
  }

  // 8. support.field_medic — Dukun / Medis (staff + heal orb)
  {
    const k = new NamekKit();
    buildBiped(k, { armor: C.armor, armorLo: C.purpleLo, cloth: C.cloth, boot: C.clothLo, cape: C.cloth, skirt: C.cloth, turban: false, pauldron: false });
    medicStaff(k);
    kiOrbWeapon(k, -0.28, 1.0, 0.24, 0.14, C.energyHot, false);
    // purple stole + gold clasp
    k.pbox('torso', 0, 1.20, -0.165, 0.18, 0.36, 0.04, C.purple);
    k.ell('torso', 0, 1.36, -0.19, 0.06, 0.06, 0.04, C.gold, { metalness: 0.55, radialSegs: 8, heightSegs: 4 });
    // pouch
    k.box('pelvis', 0.22, 0.92, 0.14, 0.14, 0.16, 0.10, C.wood, { bevel: 0.03 });
    k.ell('pelvis', 0.22, 0.99, 0.15, 0.035, 0.035, 0.03, C.teal, { emissive: true, emissiveIntensity: 1.6 });
    out['support.field_medic'] = k.finish('namek_support_field_medic', 'support.field_medic', 'Dukun / Medis (Kerajaan Namek)', 'character', 'biped', {
      combatKind: 'unarmed',
      partParents: bipedParents(['weaponR', 'shieldL', 'cape']),
      bones: bipedBones(0, 0, ['weaponR', 'shieldL', 'cape']),
      customAnimations: bipedAnims({ base: { ...baseCaster(), armL: [-0.15, 0.10, 0.12], forearmL: [-0.30, 0, 0], shieldL: [0, 0, 0], armR: [-0.85, -0.10, -0.14], forearmR: [-0.40, 0, 0], weaponR: [0, 0, 0] }, trackParts: ['torso', 'head', 'armL', 'forearmL', 'shieldL', 'armR', 'forearmR', 'weaponR', 'legL', 'shinL', 'legR', 'shinR', 'cape'], kind: 'medic' }),
      animations: [],
    });
  }

  // 9. char.fast_assault — Kavaleri / Unit Cepat (Namekian beast rider)
  out['char.fast_assault'] = buildBeastRider();

  // 10. char.mobile_skirmisher — Pengintai Cepat (hover bike)
  out['char.mobile_skirmisher'] = buildHoverSkirmisher();

  return out;
}

// ---------------------------------------------------------------------------
// Mounted cavalry — Namekian dino-beast + rider
// ---------------------------------------------------------------------------
function buildBeastRider(): P {
  const k = new NamekKit();
  const beast = '#3f9c7c';
  const beastHi = '#6fd1ac';
  const beastLo = '#255f52';

  // horseBody (root)
  k.ell('horseBody', 0, 1.02, -0.05, 0.34, 0.29, 0.70, beast, { topColor: beastHi, botColor: beastLo, radialSegs: 12, heightSegs: 8 });
  k.ell('horseBody', 0, 0.90, 0.05, 0.27, 0.22, 0.52, C.cloth, { topColor: C.clothHi, botColor: C.clothLo, radialSegs: 10, heightSegs: 6 });
  // saddle
  k.box('horseBody', 0, 1.29, -0.06, 0.46, 0.10, 0.56, C.armor, { bevel: 0.04 });
  k.pbox('horseBody', 0, 1.35, -0.06, 0.50, 0.05, 0.60, C.gold);
  // dorsal spikes
  for (let i = 0; i < 3; i++) {
    k.cylBetween('horseBody', 0, 1.27, -0.46 + i * 0.14, 0, 1.42, -0.50 + i * 0.14, 0.06, 0.015, C.purple, { radialSegments: 5 });
  }

  // neck + head
  k.cylBetween('horseNeck', 0, 1.16, 0.50, 0, 1.62, 0.82, 0.21, 0.14, beast, { radialSegments: 10, topColor: beastHi, botColor: beastLo });
  k.box('horseNeck', 0, 1.46, 0.62, 0.09, 0.30, 0.42, C.purple, { bevel: 0.03, rot: [-0.75, 0, 0] });
  k.ell('horseHead', 0, 1.72, 0.98, 0.145, 0.14, 0.26, beast, { topColor: beastHi, botColor: beastLo, radialSegs: 10, heightSegs: 6 });
  k.ell('horseHead', 0, 1.65, 1.20, 0.10, 0.085, 0.14, beastLo, { radialSegs: 8, heightSegs: 5 });
  // horns + eyes + crest
  for (const sx of [-1, 1]) {
    k.cylBetween('horseHead', sx * 0.10, 1.84, 0.92, sx * 0.20, 2.04, 0.76, 0.05, 0.015, C.cloth, { radialSegments: 6 });
    k.ell('horseHead', sx * 0.125, 1.76, 1.04, 0.036, 0.045, 0.038, '#11151a', { radialSegs: 6, heightSegs: 4 });
    k.ell('horseHead', sx * 0.13, 1.775, 1.065, 0.013, 0.015, 0.01, C.white, { radialSegs: 5, heightSegs: 3 });
  }
  k.box('horseHead', 0, 1.88, 0.96, 0.05, 0.18, 0.34, C.purple, { bevel: 0.02 });
  k.ell('horseHead', 0, 1.72, 1.15, 0.05, 0.035, 0.035, C.energy, { emissive: true, emissiveIntensity: 1.6, radialSegs: 6, heightSegs: 4 });

  // tail
  k.cylBetween('horseTail', 0, 1.04, -0.72, 0, 0.86, -1.14, 0.11, 0.035, beast, { radialSegments: 8, topColor: beastHi, botColor: beastLo });
  k.ell('horseTail', 0, 0.84, -1.18, 0.08, 0.12, 0.14, C.purple, { radialSegs: 8, heightSegs: 5 });

  // 4 mount legs
  const legs: Array<[string, number, number]> = [
    ['mountLegFL', 0.23, 0.44],
    ['mountLegFR', -0.23, 0.44],
    ['mountLegBL', 0.23, -0.48],
    ['mountLegBR', -0.23, -0.48],
  ];
  for (const [name, sx, sz] of legs) {
    k.cylBetween(name, sx, 0.80, sz, sx * 1.06, 0.43, sz + (sz > 0 ? 0.06 : -0.04), 0.12, 0.085, beast, { radialSegments: 8, topColor: beastHi, botColor: beastLo });
    k.cylBetween(name, sx * 1.06, 0.43, sz + (sz > 0 ? 0.04 : -0.02), sx * 1.06, 0.10, sz, 0.08, 0.07, beastLo, { radialSegments: 8 });
    k.box(name, sx * 1.06, 0.055, sz + 0.05, 0.17, 0.11, 0.26, C.armorLo, { bevel: 0.035 });
    k.box(name, sx * 1.06, 0.105, sz + 0.135, 0.12, 0.04, 0.09, C.gold, { bevel: 0.015, metalness: 0.5 });
  }

  // rider (shifted up, legs splayed)
  const dy = 0.40;
  buildBiped(k, { dy, armor: C.armor, armorLo: C.armorLo, cloth: C.cloth, boot: C.tealLo, skipLegs: true });
  // splayed riding legs (pelvis part chain: legL/R + shinL/R)
  for (const side of [-1, 1] as const) {
    const legPart = side > 0 ? 'legL' : 'legR';
    const shinPart = side > 0 ? 'shinL' : 'shinR';
    k.cylBetween(legPart, side * 0.12, 1.30, -0.04, side * 0.40, 1.10, 0.16, 0.085, 0.07, C.armorLo, { radialSegments: 8 });
    k.cylBetween(shinPart, side * 0.40, 1.10, 0.16, side * 0.44, 0.70, 0.26, 0.07, 0.06, C.tealLo, { radialSegments: 8 });
    k.box(shinPart, side * 0.44, 0.66, 0.32, 0.14, 0.10, 0.26, C.tealLo, { bevel: 0.03 });
    k.torus(shinPart, side * 0.40, 1.10, 0.16, 0.075, 0.025, C.gold, { metalness: 0.5 });
  }
  // rider weapon: energy lance/sword + small round shield
  sword(k, C.energy, dy, -0.02);
  roundShield(k, 0.34, 1.02, 0.26, 0.28);

  const extra = ['weaponR', 'shieldL'];
  const partParents: Record<string, string | null> = {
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
  const bones: Record<string, { parent: string | null; pivot: V3 }> = {
    horseBody: { parent: null, pivot: [0, 1.02, 0] },
    horseNeck: { parent: 'horseBody', pivot: [0, 1.16, 0.50] },
    horseHead: { parent: 'horseNeck', pivot: [0, 1.62, 0.82] },
    horseTail: { parent: 'horseBody', pivot: [0, 1.04, -0.72] },
    mountLegFL: { parent: 'horseBody', pivot: [0.23, 0.80, 0.44] },
    mountLegFR: { parent: 'horseBody', pivot: [-0.23, 0.80, 0.44] },
    mountLegBL: { parent: 'horseBody', pivot: [0.23, 0.80, -0.48] },
    mountLegBR: { parent: 'horseBody', pivot: [-0.23, 0.80, -0.48] },
    ...bipedBones(dy, 0, extra),
  };
  void partParents;

  // custom animations (mount + rider)
  const parts = ['horseBody', 'horseNeck', 'horseHead', 'horseTail', 'mountLegFL', 'mountLegFR', 'mountLegBL', 'mountLegBR', 'pelvis', 'torso', 'head', 'armL', 'forearmL', 'shieldL', 'armR', 'forearmR', 'weaponR', 'legL', 'shinL', 'legR', 'shinR'];
  const base: PoseMap = {
    horseBody: [0, 0, 0], horseNeck: [0.05, 0, 0], horseHead: [-0.08, 0, 0], horseTail: [0.12, 0, 0],
    mountLegFL: [0, 0, 0], mountLegFR: [0, 0, 0], mountLegBL: [0, 0, 0], mountLegBR: [0, 0, 0],
    pelvis: [0, 0, 0], torso: [0.10, -0.05, 0], head: [-0.06, 0.05, 0], armL: [-0.55, 0.16, 0.18], forearmL: [-0.55, 0, 0], shieldL: [0.05, 0, 0], armR: [-0.62, -0.12, -0.15], forearmR: [-0.48, 0, 0], weaponR: [0.12, 0, 0], legL: [0, 0, 0], shinL: [0, 0, 0], legR: [0, 0, 0], shinR: [0, 0, 0],
  };
  const rest = {
    id: 'rest', duration: 1.9, loop: true, frames: 4,
    keyframes: [
      kfFrame(0.0, [0, 0, 0], pick(base, parts)),
      kfFrame(0.33, [0, 0.02, 0], pick(base, parts, { horseBody: [0.02, 0, 0], horseNeck: [0.06, 0, 0], horseHead: [-0.10, 0, 0], horseTail: [0.22, 0.12, 0], torso: [0.02, 0, 0] })),
      kfFrame(0.67, [0, 0.01, 0], pick(base, parts, { horseBody: [-0.01, 0, 0], horseNeck: [-0.02, 0, 0], horseHead: [0.02, 0, 0], horseTail: [0.06, -0.12, 0], torso: [-0.01, 0, 0] })),
      kfFrame(1.0, [0, 0, 0], pick(base, parts)),
    ],
  };
  const move = {
    id: 'move', duration: 0.7, loop: true, frames: 4,
    keyframes: [
      kfFrame(0.0, [0, 0.03, 0], pick(base, parts, { mountLegFL: [-0.55, 0, 0], mountLegBR: [-0.45, 0, 0], mountLegFR: [0.45, 0, 0], mountLegBL: [0.50, 0, 0], horseBody: [0.04, 0, 0.02], horseNeck: [0.08, 0, 0], horseHead: [-0.10, 0, 0], horseTail: [0.28, 0.10, 0], torso: [0.06, 0.08, 0], armL: [0.20, 0, 0], armR: [-0.14, 0, 0] })),
      kfFrame(0.33, [0, 0.08, 0], pick(base, parts, { mountLegFL: [-0.10, 0, 0], mountLegBR: [-0.08, 0, 0], mountLegFR: [0.10, 0, 0], mountLegBL: [0.12, 0, 0], horseBody: [-0.03, 0, 0], horseNeck: [0.0, 0, 0], torso: [0.12, 0, 0] })),
      kfFrame(0.67, [0, 0.03, 0], pick(base, parts, { mountLegFL: [0.45, 0, 0], mountLegBR: [0.50, 0, 0], mountLegFR: [-0.55, 0, 0], mountLegBL: [-0.45, 0, 0], horseBody: [0.04, 0, -0.02], horseNeck: [0.08, 0, 0], horseHead: [-0.10, 0, 0], horseTail: [0.28, -0.10, 0], torso: [0.06, -0.08, 0], armL: [-0.14, 0, 0], armR: [0.20, 0, 0] })),
      kfFrame(1.0, [0, 0.08, 0], pick(base, parts, { mountLegFL: [0.10, 0, 0], mountLegBR: [0.12, 0, 0], mountLegFR: [-0.10, 0, 0], mountLegBL: [-0.08, 0, 0], horseBody: [-0.03, 0, 0], torso: [0.12, 0, 0] })),
    ],
  };
  const attack = {
    id: 'attack', duration: 0.78, loop: false, frames: 4,
    keyframes: [
      kfFrame(0.0, [0, 0.03, -0.10], pick(base, parts, { torso: [-0.08, -0.30, 0], head: [0.06, 0.26, 0], armR: [-1.35, -0.15, -0.28], forearmR: [-0.55, 0, 0], weaponR: [-0.35, 0, 0], armL: [-0.65, 0.30, 0.22], horseNeck: [0.12, 0, 0], horseHead: [-0.16, 0, 0], horseBody: [0.05, 0, 0.04] })),
      kfFrame(0.33, [0, 0.07, -0.16], pick(base, parts, { torso: [-0.16, -0.42, 0], head: [0.10, 0.34, 0], armR: [-1.90, -0.20, -0.32], forearmR: [-0.60, 0, 0], weaponR: [-0.55, 0, 0], armL: [-0.75, 0.36, 0.25], horseNeck: [0.16, 0, 0], horseHead: [-0.20, 0, 0], horseBody: [0.08, 0, 0.06] })),
      kfFrame(0.67, [0, -0.02, 0.22], pick(base, parts, { torso: [0.20, 0.26, 0.08], head: [-0.14, -0.20, 0], armR: [-0.65, 0.10, 0.10], forearmR: [-0.15, 0, 0], weaponR: [0.28, 0, 0], armL: [0.18, -0.18, 0.18], horseNeck: [-0.06, 0, 0], horseHead: [0.08, 0, 0], horseBody: [-0.03, 0, -0.04] })),
      kfFrame(1.0, [0, -0.05, 0.14], pick(base, parts, { torso: [0.34, 0.38, 0.12], head: [-0.22, -0.30, 0], armR: [0.30, 0.32, 0.22], forearmR: [-0.20, 0, 0], weaponR: [0.55, 0.20, 0], armL: [0.34, -0.26, 0.22], horseNeck: [-0.10, 0, 0], horseHead: [0.10, 0, 0], horseBody: [-0.02, 0, -0.02] })),
    ],
  };
  const death = {
    id: 'death', duration: 0.95, loop: false, frames: 3,
    keyframes: [
      kfFrame(0.0, [0, 0, 0], pick(base, parts)),
      kfFrame(0.5, [0, -0.26, -0.10], pick(base, parts, { horseBody: [-0.45, 0, 0.35], horseNeck: [0.35, 0, 0], horseHead: [-0.25, 0, 0], mountLegFL: [-0.6, 0, 0.2], mountLegFR: [0.4, 0, -0.2], mountLegBL: [0.5, 0, 0.2], mountLegBR: [-0.3, 0, -0.2], pelvis: [-0.5, 0, 0.2], torso: [-0.4, 0.1, 0.1], head: [-0.3, 0, 0], armL: [-0.8, 0, 0.4], armR: [-0.6, 0, -0.4], horseTail: [0.5, 0, 0] })),
      kfFrame(1.0, [0, -0.86, -0.24], pick(base, parts, { horseBody: [-1.45, 0, 0.5], horseNeck: [0.25, 0, 0], horseHead: [-0.2, 0, 0], mountLegFL: [-0.9, 0, 0.5], mountLegFR: [-1.2, 0, -0.5], mountLegBL: [-1.4, 0, 0.4], mountLegBR: [-1.6, 0, -0.4], pelvis: [-1.45, 0, 0.2], torso: [-0.1, 0.05, 0.05], head: [-0.05, 0.2, -0.1], armL: [-0.15, 0, 0.9], armR: [-0.1, 0, -0.85], weaponR: [0.75, 0.3, 0], legL: [0.2, 0, 0.2], legR: [0.1, 0, -0.2], horseTail: [0.7, 0.2, 0] })),
    ],
  };
  const asset = k.finish('namek_char_fast_assault', 'char.fast_assault', 'Kavaleri / Unit Cepat (Kerajaan Namek)', 'character', 'quadruped', {
    combatKind: 'sword',
    partParents,
    bones,
    customAnimations: [rest, move, attack, death],
    animations: [],
  });
  return asset;
}

function kfFrame(t: number, rootPos: V3, parts: PoseMap): P {
  return { t, rootPos, parts };
}

// ---------------------------------------------------------------------------
// Hover skirmisher — Namek hover bike + rider
// ---------------------------------------------------------------------------
function buildHoverSkirmisher(): P {
  const k = new NamekKit();
  // hull
  k.box('horseBody', 0, 0.78, -0.05, 0.42, 0.30, 1.30, C.cloth, { bevel: 0.10, topColor: C.clothHi, botColor: C.clothLo });
  k.ell('horseBody', 0, 0.82, 0.62, 0.22, 0.18, 0.38, C.armor, { topColor: shade(C.armor, 0.15), botColor: C.armorLo, radialSegs: 12, heightSegs: 6 });
  k.ell('horseBody', 0, 0.80, 0.92, 0.12, 0.11, 0.20, C.cream, { radialSegs: 10, heightSegs: 5 });
  k.pbox('horseBody', 0, 0.94, -0.05, 0.46, 0.05, 1.16, C.purple);
  k.pbox('horseBody', 0, 0.78, 0.0, 0.48, 0.08, 0.72, C.gold, { metalness: 0.5 });
  k.crestZ('horseBody', 0, 0.82, 0.99, 0.09);
  // seat
  k.box('horseBody', 0, 1.00, -0.34, 0.32, 0.09, 0.56, C.armorLo, { bevel: 0.04 });
  // rear engine + thruster
  k.cylBetween('horseBody', 0, 0.82, -0.62, 0, 0.82, -1.02, 0.17, 0.13, C.armor, { radialSegments: 10 });
  k.cylBetween('horseBody', 0, 0.82, -1.00, 0, 0.82, -1.16, 0.10, 0.07, C.energy, { radialSegments: 10, emissive: true, emissiveIntensity: 2 });
  k.torus('horseBody', 0, 0.82, -0.98, 0.14, 0.035, C.gold, { rot: [Math.PI / 2, 0, 0], metalness: 0.55 });
  for (const sx of [-1, 1]) {
    k.cylBetween('horseBody', sx * 0.24, 0.86, -0.70, sx * 0.24, 0.86, -1.00, 0.085, 0.07, C.armorLo, { radialSegments: 8 });
    k.cylBetween('horseBody', sx * 0.24, 0.86, -0.98, sx * 0.24, 0.86, -1.08, 0.055, 0.035, C.energy, { radialSegments: 8, emissive: true, emissiveIntensity: 1.8 });
  }
  // 4 hover pods (front-left/right, back-left/right)
  const pods: Array<[string, number, number]> = [
    ['mountLegFL', 0.42, 0.42],
    ['mountLegFR', -0.42, 0.42],
    ['mountLegBL', 0.42, -0.56],
    ['mountLegBR', -0.42, -0.56],
  ];
  for (const [name, sx, sz] of pods) {
    k.cylBetween(name, sx, 0.44, sz, sx, 0.20, sz, 0.17, 0.13, C.cloth, { radialSegments: 10, topColor: C.clothHi, botColor: C.clothLo });
    k.torus(name, sx, 0.30, sz, 0.155, 0.04, C.armor, { metalness: 0.3 });
    k.cylBetween(name, sx, 0.24, sz, sx, 0.15, sz, 0.12, 0.09, C.energy, { radialSegments: 10, emissive: true, emissiveIntensity: 1.9 });
    k.cylBetween('horseBody', sx * 0.55, 0.72, sz, sx * 0.9, 0.50, sz, 0.04, 0.04, C.steelLo, { radialSegments: 6 });
  }
  // handlebars
  k.cylBetween('horseBody', 0, 1.02, 0.42, 0, 1.22, 0.50, 0.04, 0.04, C.steelLo, { radialSegments: 6 });
  k.cylBetween('horseBody', -0.30, 1.22, 0.50, 0.30, 1.22, 0.50, 0.035, 0.035, C.armorLo, { radialSegments: 6 });
  for (const sx of [-1, 1]) k.ell('horseBody', sx * 0.30, 1.22, 0.50, 0.05, 0.05, 0.05, C.teal, { emissive: true, emissiveIntensity: 1.4, radialSegs: 6, heightSegs: 4 });

  // rider sits on bike
  const dy = 0.10;
  buildBiped(k, { dy, dz: -0.22, armor: C.armor, armorLo: C.armorLo, cloth: C.cloth, boot: C.tealLo, skipLegs: true });
  for (const side of [-1, 1] as const) {
    const legPart = side > 0 ? 'legL' : 'legR';
    const shinPart = side > 0 ? 'shinL' : 'shinR';
    k.cylBetween(legPart, side * 0.12, 1.02, -0.22, side * 0.36, 0.86, 0.02, 0.085, 0.07, C.armorLo, { radialSegments: 8 });
    k.cylBetween(shinPart, side * 0.36, 0.86, 0.02, side * 0.38, 0.52, 0.12, 0.07, 0.06, C.tealLo, { radialSegments: 8 });
    k.box(shinPart, side * 0.38, 0.49, 0.18, 0.14, 0.10, 0.25, C.tealLo, { bevel: 0.03 });
  }
  // rider weapon: compact energy carbine forward
  heavyRifle(k, dy + 0.02, -0.22, C.energy);

  const partParents: Record<string, string | null> = {
    horseBody: null,
    mountLegFL: 'horseBody',
    mountLegFR: 'horseBody',
    mountLegBL: 'horseBody',
    mountLegBR: 'horseBody',
    pelvis: 'horseBody',
    torso: 'pelvis',
    head: 'torso',
    armL: 'torso',
    forearmL: 'armL',
    armR: 'torso',
    forearmR: 'armR',
    weaponR: 'forearmR',
    legL: 'pelvis',
    shinL: 'legL',
    legR: 'pelvis',
    shinR: 'legR',
  };
  const bones: Record<string, { parent: string | null; pivot: V3 }> = {
    horseBody: { parent: null, pivot: [0, 0.78, 0] },
    mountLegFL: { parent: 'horseBody', pivot: [0.42, 0.44, 0.42] },
    mountLegFR: { parent: 'horseBody', pivot: [-0.42, 0.44, 0.42] },
    mountLegBL: { parent: 'horseBody', pivot: [0.42, 0.44, -0.56] },
    mountLegBR: { parent: 'horseBody', pivot: [-0.42, 0.44, -0.56] },
    ...bipedBones(dy, -0.22, ['weaponR']),
  };
  const parts = ['horseBody', 'mountLegFL', 'mountLegFR', 'mountLegBL', 'mountLegBR', 'pelvis', 'torso', 'head', 'armL', 'forearmL', 'armR', 'forearmR', 'weaponR', 'legL', 'shinL', 'legR', 'shinR'];
  const base: PoseMap = {
    horseBody: [0, 0, 0], mountLegFL: [0, 0, 0], mountLegFR: [0, 0, 0], mountLegBL: [0, 0, 0], mountLegBR: [0, 0, 0],
    pelvis: [0, 0, 0], torso: [0.12, -0.10, 0], head: [-0.08, 0.09, 0], armL: [-0.85, 0.25, 0.22], forearmL: [-0.55, 0, 0], armR: [-0.90, -0.10, -0.12], forearmR: [-0.55, 0, 0], weaponR: [0, 0, 0], legL: [0, 0, 0], shinL: [0, 0, 0], legR: [0, 0, 0], shinR: [0, 0, 0],
  };
  const rest = {
    id: 'rest', duration: 1.8, loop: true, frames: 4,
    keyframes: [
      kfFrame(0.0, [0, 0, 0], pick(base, parts)),
      kfFrame(0.33, [0, 0.04, 0], pick(base, parts, { horseBody: [0.02, 0, 0], mountLegFL: [0.10, 0, 0], mountLegFR: [-0.10, 0, 0], torso: [0.02, 0, 0], head: [-0.02, 0, 0] })),
      kfFrame(0.67, [0, 0.02, 0], pick(base, parts, { horseBody: [-0.015, 0, 0], mountLegFL: [-0.06, 0, 0], mountLegFR: [0.06, 0, 0], torso: [-0.01, 0, 0] })),
      kfFrame(1.0, [0, 0, 0], pick(base, parts)),
    ],
  };
  const move = {
    id: 'move', duration: 0.7, loop: true, frames: 4,
    keyframes: [
      kfFrame(0.0, [0, 0.04, 0], pick(base, parts, { horseBody: [0.06, 0.03, 0.03], mountLegFL: [0.5, 0, 0], mountLegFR: [0.5, 0, 0], mountLegBL: [-0.5, 0, 0], mountLegBR: [-0.5, 0, 0], torso: [0.10, 0.06, 0], head: [-0.08, 0, 0], armL: [0.10, 0, 0], armR: [-0.08, 0, 0] })),
      kfFrame(0.33, [0, 0.08, 0], pick(base, parts, { horseBody: [-0.03, 0, 0], mountLegFL: [0.7, 0, 0], mountLegFR: [0.7, 0, 0], mountLegBL: [-0.7, 0, 0], mountLegBR: [-0.7, 0, 0], torso: [0.12, 0, 0] })),
      kfFrame(0.67, [0, 0.04, 0], pick(base, parts, { horseBody: [0.06, -0.03, -0.03], mountLegFL: [0.9, 0, 0], mountLegFR: [0.9, 0, 0], mountLegBL: [-0.2, 0, 0], mountLegBR: [-0.2, 0, 0], torso: [0.10, -0.06, 0], armL: [-0.08, 0, 0], armR: [0.10, 0, 0] })),
      kfFrame(1.0, [0, 0.08, 0], pick(base, parts, { horseBody: [-0.03, 0, 0], mountLegFL: [1.1, 0, 0], mountLegFR: [1.1, 0, 0], mountLegBL: [0.1, 0, 0], mountLegBR: [0.1, 0, 0], torso: [0.12, 0, 0] })),
    ],
  };
  const attack = {
    id: 'attack', duration: 0.78, loop: false, frames: 4,
    keyframes: [
      kfFrame(0.0, [0, 0, 0], pick(base, parts, { torso: [0, -0.08, 0], armR: [-0.08, 0, 0], forearmR: [0, 0, 0], weaponR: [0, 0, 0] })),
      kfFrame(0.33, [0, 0.05, -0.14], pick(base, parts, { horseBody: [-0.06, 0, 0], torso: [-0.08, -0.10, 0], head: [0.06, 0.06, 0], armR: [-0.28, 0, 0.06], forearmR: [0.12, 0, 0], weaponR: [-0.22, 0, 0], armL: [-0.15, 0, 0.06] })),
      kfFrame(0.67, [0, 0.06, -0.22], pick(base, parts, { horseBody: [-0.12, 0, 0], torso: [-0.14, -0.10, 0], head: [0.10, 0.06, 0], armR: [-0.42, 0, 0.08], forearmR: [0.22, 0, 0], weaponR: [-0.36, 0, 0], armL: [-0.22, 0, 0.08] })),
      kfFrame(1.0, [0, 0.02, -0.08], pick(base, parts, { horseBody: [-0.03, 0, 0], torso: [-0.04, -0.06, 0], head: [0.03, 0.04, 0], armR: [-0.14, 0, 0.02], forearmR: [0.06, 0, 0], weaponR: [-0.10, 0, 0], armL: [-0.08, 0, 0.02] })),
    ],
  };
  const death = {
    id: 'death', duration: 0.95, loop: false, frames: 3,
    keyframes: [
      kfFrame(0.0, [0, 0, 0], pick(base, parts)),
      kfFrame(0.5, [0, -0.22, -0.10], pick(base, parts, { horseBody: [-0.40, 0, 0.35], mountLegFL: [-0.5, 0, 0.3], mountLegFR: [0.4, 0, -0.2], mountLegBL: [0.5, 0, 0.2], mountLegBR: [-0.4, 0, -0.3], pelvis: [-0.5, 0, 0.2], torso: [-0.4, 0.1, 0.1], head: [-0.3, 0, 0], armL: [-0.8, 0, 0.4], armR: [-0.6, 0, -0.4], weaponR: [0.3, 0, 0] })),
      kfFrame(1.0, [0, -0.76, -0.24], pick(base, parts, { horseBody: [-1.40, 0, 0.5], mountLegFL: [-1.2, 0, 0.6], mountLegFR: [-1.5, 0, -0.5], mountLegBL: [-1.4, 0, 0.4], mountLegBR: [-1.6, 0, -0.4], pelvis: [-1.45, 0, 0.2], torso: [-0.1, 0.05, 0.05], head: [-0.05, 0.2, -0.1], armL: [-0.15, 0, 0.9], armR: [-0.1, 0, -0.85], weaponR: [0.75, 0.3, 0], legL: [0.2, 0, 0.2], legR: [0.1, 0, -0.2] })),
    ],
  };
  void bones;
  return k.finish('namek_char_mobile_skirmisher', 'char.mobile_skirmisher', 'Pengintai Cepat (Kerajaan Namek)', 'character', 'vehicle_hover', {
    combatKind: 'rifle',
    partParents,
    bones,
    customAnimations: [rest, move, attack, death],
    animations: [],
  });
}
