/** Kerajaan Samurai — infantry, ranged, cavalry, medic (10 humanoid/support assets). */
import { SamuraiKit, PAL, TEX } from './kit.ts';
import { polyCircle, polyStar, polyRect } from '../v4/kit.ts';
import {
  bipedAnims, cavalryAnims, bipedBones, bipedParents, cavalryBones, cavalryParents, type AnimClip,
} from './rig.ts';

type O = Record<string, any>;

/** Shared humanoid body (feet at y=0, ~2.0 m tall). */
function humanoid(k: SamuraiKit, o: {
  armor: string; armorDark?: string; trim?: string; under?: string; sode?: boolean;
  helm: 'kabuto' | 'jingasa' | 'none'; crest?: 'horns' | 'crescent' | 'none'; mask?: boolean;
  hatColor?: string; robe?: boolean; hair?: boolean;
}): void {
  const armor = o.armor;
  const armorDark = o.armorDark ?? armor;
  const trim = o.trim ?? PAL.gold;
  const under = o.under ?? PAL.indigo;

  // pelvis + kusazuri tassets
  k.box('pelvis', 0, 1.0, 0, 0.44, 0.22, 0.3, armorDark, { bevel: 0.04, texture: TEX.metal, metalness: 0.3, roughness: 0.5 });
  for (const [cx, cz, w, d] of [[0, 0.19, 0.36, 0.06], [0, -0.19, 0.36, 0.06], [0.23, 0, 0.06, 0.3], [-0.23, 0, 0.06, 0.3]] as const) {
    for (let i = 0; i < 2; i++) {
      k.box('pelvis', cx, 0.88 - i * 0.11, cz, w, 0.1, d, i % 2 ? armor : armorDark, { bevel: 0.02, texture: TEX.metal, metalness: 0.3, roughness: 0.5 });
    }
  }
  // waist sash
  k.box('torso', 0, 1.07, 0, 0.5, 0.09, 0.36, o.robe ? PAL.lacquer : PAL.clothDark, { bevel: 0.025, roughness: 0.8, texture: TEX.fabric });

  // torso armor (do-maru lames)
  if (o.robe) {
    k.taper('torso', 0, 1.1, 0, 0.44, 0.3, 0.5, 0.32, 0.44, PAL.cloth, { texture: TEX.fabric, roughness: 0.85 });
  } else {
    k.box('torso', 0, 1.3, 0, 0.5, 0.44, 0.34, armor, { bevel: 0.05, texture: TEX.metal, metalness: 0.32, roughness: 0.46 });
    for (let i = 0; i < 4; i++) {
      k.box('torso', 0, 1.14 + i * 0.1, 0.015, 0.535, 0.085, 0.365, i % 2 ? armor : armorDark, { bevel: 0.02, metalness: 0.32, roughness: 0.48 });
    }
    // chest mon emblem
    k.polyExtrude('torso', polyCircle(0.075, 10), 0.03, trim, { axis: 'z', pos: [-0.13, 1.4, 0.19], metalness: 0.7, roughness: 0.32 });
    k.polyExtrude('torso', polyCircle(0.05, 8), 0.03, armorDark, { axis: 'z', pos: [-0.13, 1.4, 0.2] });
  }

  // neck
  k.cyl('head', 0, 1.5, 0, 0.075, 0.07, 0.12, PAL.skin, { radialSegments: 8, roughness: 0.75 });

  // head + hair or helmet
  k.face('head', 0, 1.73, 0.02, { mask: o.mask, maskColor: armorDark });
  if (o.hair) {
    k.box('head', 0, 1.72, -0.12, 0.36, 0.44, 0.2, '#231a16', { bevel: 0.05, roughness: 0.85 });
    k.box('head', 0, 1.5, -0.16, 0.28, 0.5, 0.14, '#231a16', { bevel: 0.04, roughness: 0.85 });
    k.box('head', 0, 1.93, 0.0, 0.4, 0.1, 0.34, '#231a16', { bevel: 0.04, roughness: 0.85 });
    for (const sx of [-1, 1]) k.box('head', sx * 0.19, 1.62, -0.02, 0.07, 0.35, 0.16, '#231a16', { bevel: 0.025, roughness: 0.85 });
    // white hair ribbon (miko)
    k.box('head', 0, 1.94, -0.05, 0.42, 0.08, 0.12, PAL.cloth, { bevel: 0.02, roughness: 0.8 });
  }
  if (o.helm === 'kabuto') {
    k.kabuto('head', 0, 1.79, 0, armorDark, { scale: 0.8, crest: o.crest ?? 'crescent', trim });
  } else if (o.helm === 'jingasa') {
    k.jingasa('head', 0, 1.85, 0, o.hatColor ?? PAL.iron, { scale: 0.78, brim: trim });
  }

  // arms
  for (const sx of [1, -1] as const) {
    const side = sx > 0 ? 'L' : 'R';
    const arm = `arm${side}`;
    const fore = `forearm${side}`;
    // upper arm
    k.cylBetween(arm, sx * 0.3, 1.46, 0, sx * 0.4, 1.22, 0.05, 0.085, 0.075, o.robe ? PAL.cloth : under, { radialSegments: 8, roughness: 0.78, texture: TEX.fabric });
    // sode shoulder guard
    if (o.sode !== false && !o.robe) {
      k.box(arm, sx * 0.39, 1.4, 0, 0.16, 0.26, 0.3, armor, { bevel: 0.035, metalness: 0.32, roughness: 0.48, texture: TEX.metal, rot: [0, 0, sx * -0.12] });
      k.box(arm, sx * 0.39, 1.24, 0, 0.13, 0.12, 0.28, armorDark, { bevel: 0.025, metalness: 0.32, roughness: 0.5, rot: [0, 0, sx * -0.12] });
      k.pbox(arm, sx * 0.41, 1.54, 0, 0.14, 0.045, 0.3, trim, { metalness: 0.6, roughness: 0.35 });
    } else if (o.robe) {
      // wide hanging miko sleeve
      k.taper(arm, sx * 0.36, 1.1, 0.04, 0.2, 0.3, 0.14, 0.2, 0.38, PAL.cloth, { texture: TEX.fabric, roughness: 0.85 });
      k.pbox(arm, sx * 0.36, 1.12, 0.04, 0.17, 0.05, 0.27, PAL.lacquer, { roughness: 0.8 });
    }
    // forearm + kote
    k.cylBetween(fore, sx * 0.4, 1.22, 0.05, sx * 0.43, 1.0, 0.16, 0.075, 0.062, o.robe ? PAL.cloth : armorDark, { radialSegments: 8, roughness: o.robe ? 0.85 : 0.5 });
    if (!o.robe) {
      k.box(fore, sx * 0.42, 1.11, 0.12, 0.115, 0.2, 0.11, armor, { bevel: 0.02, metalness: 0.35, roughness: 0.45, rot: [0.5, 0, 0] });
    }
    k.ell(fore, sx * 0.43, 0.98, 0.17, 0.065, 0.07, 0.065, PAL.skin, { radialSegs: 8, heightSegs: 5, roughness: 0.75 });
  }

  // legs
  for (const sx of [1, -1] as const) {
    const side = sx > 0 ? 'L' : 'R';
    const leg = `leg${side}`;
    const shin = `shin${side}`;
    if (o.robe) {
      // hakama: wide flared red trousers
      k.taper(leg, sx * 0.14, 0.1, 0.0, 0.24, 0.26, 0.2, 0.22, 0.9, PAL.lacquer, { texture: TEX.fabric, roughness: 0.85 });
      for (let i = 0; i < 3; i++) k.pbox(leg, sx * 0.14, 0.25 + i * 0.05, 0.12, 0.2, 0.025, 0.04, PAL.lacquerDark, { rot: [0, 0, sx * 0.1] });
      k.box(shin, sx * 0.16, 0.06, 0.06, 0.17, 0.12, 0.28, PAL.cloth, { bevel: 0.03, roughness: 0.85 });
    } else {
      k.cylBetween(leg, sx * 0.15, 0.96, 0, sx * 0.16, 0.5, 0.01, 0.11, 0.095, under, { radialSegments: 8, roughness: 0.8, texture: TEX.fabric });
      k.box(leg, sx * 0.16, 0.74, 0.09, 0.17, 0.36, 0.05, armor, { bevel: 0.02, metalness: 0.3, roughness: 0.5 });
      k.cylBetween(shin, sx * 0.16, 0.5, 0.01, sx * 0.17, 0.12, 0.04, 0.09, 0.075, under, { radialSegments: 8, roughness: 0.8, texture: TEX.fabric });
      k.box(shin, sx * 0.17, 0.3, 0.09, 0.14, 0.32, 0.06, armorDark, { bevel: 0.02, metalness: 0.3, roughness: 0.5 });
      k.box(shin, sx * 0.17, 0.055, 0.07, 0.16, 0.11, 0.3, PAL.woodDark, { bevel: 0.03, roughness: 0.8 });
    }
  }
}

function finishChar(k: SamuraiKit, id: string, name: string, o: {
  combatKind: string; weapon: boolean; shield?: boolean; backpack?: boolean;
  anims: AnimClip[]; parents: Record<string, string | null>; bones: Record<string, any>;
  extraParents?: Record<string, string | null>;
}): O {
  const parents: Record<string, string | null> = { ...o.parents, ...(o.extraParents ?? {}) };
  return k.finish(id, id, name, 'character', 'biped', {
    combatKind: o.combatKind,
    partParents: parents,
    bones: o.bones,
    animations: [],
    customAnimations: o.anims,
  });
}

// ---------- 1. char.melee: Pejuang Utama (katana + round shield) ----------
export function buildCharMelee(): O {
  const k = new SamuraiKit(101);
  humanoid(k, { armor: PAL.lacquer, armorDark: PAL.lacquerDark, trim: PAL.gold, under: PAL.indigo, helm: 'kabuto', crest: 'horns', mask: true });
  // katana
  k.katana('weaponR', -0.43, 1.0, 0.18, 1.05, { curve: 0.16 });
  // round teate shield with gold flower mon
  k.polyExtrude('shieldL', polyCircle(0.4, 14), 0.07, PAL.lacquer, { axis: 'z', pos: [0.48, 1.02, 0.32], texture: { kind: 'wood_plank', scale: 0.5, strength: 0.3, bump: 0.3 }, roughness: 0.6 });
  k.torus('shieldL', 0.48, 1.02, 0.37, 0.36, 0.035, PAL.gold, { metalness: 0.65, roughness: 0.35 });
  k.polyExtrude('shieldL', polyStar(0.2, 0.09, 8), 0.045, PAL.gold, { axis: 'z', pos: [0.48, 1.02, 0.4], metalness: 0.65, roughness: 0.35 });
  k.ell('shieldL', 0.48, 1.02, 0.43, 0.07, 0.07, 0.04, PAL.lacquerDark, { metalness: 0.4 });
  return finishChar(k, 'char.melee', 'Pejuang Utama', {
    combatKind: 'sword', weapon: true, shield: true,
    anims: bipedAnims('slash', { shield: true }),
    parents: bipedParents({ weapon: true, shield: true }),
    bones: bipedBones({ weapon: true, shield: true }),
  });
}

// ---------- 2. char.guard: Garda Perisai (yari + tall wooden shield) ----------
export function buildCharGuard(): O {
  const k = new SamuraiKit(102);
  humanoid(k, { armor: PAL.lacquerDark, armorDark: '#4c1512', trim: PAL.gold, under: PAL.indigo, helm: 'jingasa', hatColor: PAL.iron });
  k.yari('weaponR', -0.43, 1.0, 0.18, { back: 0.9, front: 1.65, tassel: true });
  // tall wooden tate shield
  const sx = 0.5, cz = 0.36;
  k.box('shieldL', sx, 1.0, cz, 0.52, 1.28, 0.09, PAL.wood, { bevel: 0.03, texture: TEX.wood, roughness: 0.7 });
  k.box('shieldL', sx, 1.0, cz + 0.06, 0.44, 1.16, 0.04, PAL.woodHi, { bevel: 0.02, texture: TEX.woodFine, roughness: 0.68 });
  for (const yy of [0.42, 1.58]) k.box('shieldL', sx, yy, cz, 0.58, 0.09, 0.12, PAL.ironLo, { bevel: 0.02, metalness: 0.55, roughness: 0.45 });
  for (const yy of [0.7, 1.3]) for (const xx of [sx - 0.17, sx + 0.17]) k.ell('shieldL', xx, yy, cz + 0.085, 0.035, 0.035, 0.03, PAL.gold, { metalness: 0.7, roughness: 0.3 });
  k.polyExtrude('shieldL', polyCircle(0.15, 12), 0.04, PAL.gold, { axis: 'z', pos: [sx, 1.06, cz + 0.1], metalness: 0.65, roughness: 0.35 });
  k.polyExtrude('shieldL', polyCircle(0.09, 8), 0.04, PAL.lacquer, { axis: 'z', pos: [sx, 1.06, cz + 0.12] });
  return finishChar(k, 'char.guard', 'Garda Perisai', {
    combatKind: 'spear', weapon: true, shield: true,
    anims: bipedAnims('thrust', { shield: true }),
    parents: bipedParents({ weapon: true, shield: true }),
    bones: bipedBones({ weapon: true, shield: true }),
  });
}

// ---------- 3. char.heavy_melee: Infanteri Berat (kanabo) ----------
export function buildCharHeavyMelee(): O {
  const k = new SamuraiKit(103);
  humanoid(k, { armor: PAL.lacquerHi, armorDark: PAL.lacquer, trim: PAL.gold, under: '#3a2620', helm: 'kabuto', crest: 'horns', mask: true });
  // extra heavy shoulder plates
  for (const sx of [1, -1] as const) {
    const side = sx > 0 ? 'L' : 'R';
    k.box(`arm${side}`, sx * 0.43, 1.36, -0.02, 0.2, 0.34, 0.36, PAL.lacquerHi, { bevel: 0.04, metalness: 0.32, roughness: 0.45, rot: [0, 0, sx * -0.15] });
    for (let i = 0; i < 3; i++) k.pbox(`arm${side}`, sx * 0.45, 1.46 - i * 0.11, -0.02, 0.18, 0.045, 0.34, PAL.gold, { rot: [0, 0, sx * -0.15], metalness: 0.6, roughness: 0.35 });
  }
  // kanabo: thick studded iron club, extending +Z
  const gx = -0.44, gy = 1.0, gz = 0.18;
  k.cylBetween('weaponR', gx, gy, gz - 0.34, gx, gy, gz + 0.3, 0.05, 0.05, PAL.woodDark, { radialSegments: 8, roughness: 0.75, texture: TEX.woodFine });
  k.cylBetween('weaponR', gx, gy, gz + 0.28, gx, gy, gz + 1.3, 0.085, 0.13, PAL.iron, { radialSegments: 8, metalness: 0.65, roughness: 0.42, texture: { kind: 'metal_panel', scale: 0.4, strength: 0.3, bump: 0.35 } });
  k.ell('weaponR', gx, gy, gz + 1.34, 0.14, 0.14, 0.14, PAL.ironLo, { radialSegs: 8, heightSegs: 5, metalness: 0.6 });
  k.torus('weaponR', gx, gy, gz + 0.3, 0.07, 0.025, PAL.gold, { rot: [0, 0, Math.PI / 2], metalness: 0.65, roughness: 0.35 });
  for (let i = 0; i < 4; i++) {
    const zz = gz + 0.45 + i * 0.22;
    const rr = 0.1 + i * 0.012;
    for (let j = 0; j < 4; j++) {
      const a = j * Math.PI / 2 + i * 0.4;
      k.pbox('weaponR', gx + Math.cos(a) * rr, gy + Math.sin(a) * rr, zz, 0.055, 0.055, 0.055, PAL.steelHi, { metalness: 0.75, roughness: 0.3 });
    }
  }
  return finishChar(k, 'char.heavy_melee', 'Infanteri Berat', {
    combatKind: 'unarmed', weapon: true,
    anims: bipedAnims('club'),
    parents: bipedParents({ weapon: true }),
    bones: bipedBones({ weapon: true }),
  });
}

// ---------- 4. char.ranged: Pemanah (yumi bow + quiver) ----------
export function buildCharRanged(): O {
  const k = new SamuraiKit(104);
  humanoid(k, { armor: PAL.lacquer, armorDark: PAL.lacquerDark, trim: PAL.gold, under: PAL.indigo, helm: 'jingasa', hatColor: PAL.lacquerDark });
  k.yumi('shieldL', 0.47, 0.55, 0.34, 1.75, PAL.woodDark);
  // arrow in right hand (pointing +Z)
  k.cylBetween('weaponR', -0.43, 1.0, 0.05, -0.43, 1.0, 0.72, 0.022, 0.022, PAL.woodHi, { radialSegments: 5 });
  k.raw('weaponR', 'cone', { x0: -0.43, y0: 1.0, z0: 0.72, x1: -0.43, y1: 1.0, z1: 0.85, rBot: 0.045, rTop: 0.008, radialSegments: 5 }, PAL.steelHi, { metalness: 0.7, roughness: 0.3 });
  // quiver on back
  k.cylBetween('backpack', 0.12, 1.15, -0.22, 0.2, 1.62, -0.26, 0.09, 0.085, PAL.woodDark, { radialSegments: 8, roughness: 0.7, texture: TEX.woodFine });
  for (let i = 0; i < 4; i++) {
    const ax = 0.08 + i * 0.045, ay = 1.66 + (i % 2) * 0.05;
    k.cylBetween('backpack', ax, ay - 0.12, -0.26, ax, ay + 0.14, -0.26, 0.016, 0.016, PAL.woodHi, { radialSegments: 4 });
    k.pbox('backpack', ax, ay + 0.18, -0.26, 0.075, 0.08, 0.02, PAL.cloth, { rot: [0, 0, 0.2] });
  }
  return finishChar(k, 'char.ranged', 'Pemanah', {
    combatKind: 'bow', weapon: true, shield: true, backpack: true,
    anims: bipedAnims('bow', { shield: true }),
    parents: bipedParents({ weapon: true, shield: true, backpack: true }),
    bones: bipedBones({ weapon: true, shield: true }),
  });
}

// ---------- 5. char.precision_ranged: Penembak Jitu (matchlock teppo) ----------
export function buildCharPrecisionRanged(): O {
  const k = new SamuraiKit(105);
  humanoid(k, { armor: '#403c46', armorDark: '#2a2730', trim: PAL.gold, under: PAL.indigo, helm: 'jingasa', hatColor: PAL.iron });
  k.teppo('weaponR', -0.4, 1.05, 0.15, { barrel: 1.35, stock: PAL.woodDark, bipod: true });
  // muzzle flash (hidden until firing frame)
  k.ell('muzzleFlash', -0.4, 1.085, 1.73, 0.16, 0.16, 0.3, PAL.fire, { emissive: true, emissiveIntensity: 2.2, radialSegs: 8, heightSegs: 5 });
  k.ell('muzzleFlash', -0.4, 1.085, 1.92, 0.09, 0.09, 0.22, '#fff2c0', { emissive: true, emissiveIntensity: 2.6, radialSegs: 6, heightSegs: 4 });
  // ammo pouch
  k.box('backpack', 0.06, 1.14, -0.21, 0.26, 0.2, 0.14, PAL.wood, { bevel: 0.03, texture: TEX.woodFine, roughness: 0.7 });
  return finishChar(k, 'char.precision_ranged', 'Penembak Jitu', {
    combatKind: 'rifle', weapon: true, backpack: true,
    anims: bipedAnims('rifle', { muzzle: true }),
    parents: bipedParents({ weapon: true, backpack: true }),
    bones: { ...bipedBones({ weapon: true }), muzzleFlash: { parent: 'weaponR', pivot: [-0.4, 1.085, 1.73] }, bipod: { parent: 'weaponR', pivot: [-0.4, 1.07, 0.85] } },
    extraParents: { muzzleFlash: 'weaponR', bipod: 'weaponR' },
  });
}

// ---------- 6. char.explosive_ranged: Penembak Api / Peledak (hand cannon) ----------
export function buildCharExplosiveRanged(): O {
  const k = new SamuraiKit(106);
  humanoid(k, { armor: PAL.lacquer, armorDark: '#5a1612', trim: PAL.gold, under: '#2b2420', helm: 'kabuto', crest: 'horns', mask: true, hatColor: PAL.lacquer });
  // bo-hiya fire lance: wooden stock + flared brass muzzle pointing +Z
  const gx = -0.42, gy = 1.02, gz = 0.12;
  k.box('weaponR', gx, gy - 0.02, gz - 0.2, 0.09, 0.15, 0.62, PAL.woodDark, { bevel: 0.025, texture: TEX.woodFine, roughness: 0.65, rot: [-0.06, 0, 0] });
  k.cylBetween('weaponR', gx, gy + 0.03, gz + 0.05, gx, gy + 0.06, gz + 0.95, 0.085, 0.12, '#b98a3a', { radialSegments: 9, metalness: 0.65, roughness: 0.4, texture: { kind: 'metal_panel', scale: 0.4, strength: 0.25, bump: 0.3 } });
  k.cylBetween('weaponR', gx, gy + 0.06, gz + 0.92, gx, gy + 0.065, gz + 1.04, 0.155, 0.175, PAL.ironLo, { radialSegments: 10, metalness: 0.7, roughness: 0.4 });
  for (let i = 0; i < 3; i++) k.torus('weaponR', gx, gy + 0.035 + i * 0.012, gz + 0.3 + i * 0.22, 0.098 + i * 0.008, 0.02, PAL.gold, { rot: [0, 0, Math.PI / 2], metalness: 0.7, roughness: 0.32 });
  // glowing ember at muzzle
  k.ell('weaponR', gx, gy + 0.07, gz + 1.06, 0.11, 0.11, 0.11, PAL.ember, { emissive: true, emissiveIntensity: 1.9, radialSegs: 8, heightSegs: 5 });
  k.ell('muzzleFlash', gx, gy + 0.07, gz + 1.28, 0.2, 0.2, 0.4, PAL.ember, { emissive: true, emissiveIntensity: 2.4, radialSegs: 8, heightSegs: 5 });
  k.raw('muzzleFlash', 'cone', { x0: gx, y0: gy + 0.07, z0: gz + 1.35, x1: gx, y1: gy + 0.07, z1: gz + 1.95, rBot: 0.22, rTop: 0.04, radialSegments: 8 }, PAL.fire, { emissive: true, emissiveIntensity: 2.2 });
  // powder keg on back
  k.cylBetween('backpack', 0, 1.28, -0.24, 0, 1.28, -0.42, 0.13, 0.13, PAL.wood, { radialSegments: 10, roughness: 0.7, texture: TEX.woodFine });
  for (const zz of [-0.28, -0.38]) k.torus('backpack', 0, 1.28, zz, 0.132, 0.018, PAL.iron, { rot: [0, 0, Math.PI / 2], metalness: 0.6 });
  return finishChar(k, 'char.explosive_ranged', 'Penembak Api', {
    combatKind: 'rifle', weapon: true, backpack: true,
    anims: bipedAnims('firelance', { muzzle: true }),
    parents: bipedParents({ weapon: true, backpack: true }),
    bones: { ...bipedBones({ weapon: true }), muzzleFlash: { parent: 'weaponR', pivot: [gx, gy + 0.07, gz + 1.28] } },
    extraParents: { muzzleFlash: 'weaponR' },
  });
}

// ---------- 7. char.special_ranged: Jenderal / Spesialis Jarak Jauh ----------
export function buildCharSpecialRanged(): O {
  const k = new SamuraiKit(107);
  humanoid(k, { armor: '#43324d', armorDark: '#2c2133', trim: PAL.goldHi, under: PAL.indigo, helm: 'kabuto', crest: 'horns', mask: true });
  // golden ornate matchlock
  k.teppo('weaponR', -0.4, 1.06, 0.14, { barrel: 1.55, stock: PAL.woodDark, barrelColor: '#5c5340', gold: true });
  k.ell('muzzleFlash', -0.4, 1.095, 1.99, 0.18, 0.18, 0.34, PAL.fire, { emissive: true, emissiveIntensity: 2.4, radialSegs: 8, heightSegs: 5 });
  k.ell('muzzleFlash', -0.4, 1.095, 2.2, 0.1, 0.1, 0.24, '#fff2c0', { emissive: true, emissiveIntensity: 2.8, radialSegs: 6, heightSegs: 4 });
  // sashimono banner on the back
  k.box('backpack', 0, 1.32, -0.2, 0.36, 0.44, 0.12, '#2c2133', { bevel: 0.03, metalness: 0.35, roughness: 0.48 });
  k.banner('banner' as any, 0, 1.12, -0.3, 1.25, 0.42, 0.78, PAL.lacquerHi, { mon: PAL.gold, dir: 1 });
  return finishChar(k, 'char.special_ranged', 'Jenderal Samurai', {
    combatKind: 'rifle', weapon: true, backpack: true,
    anims: bipedAnims('rifle', { muzzle: true }),
    parents: bipedParents({ weapon: true, backpack: true }),
    bones: { ...bipedBones({ weapon: true }), muzzleFlash: { parent: 'weaponR', pivot: [-0.4, 1.095, 1.99] } },
    extraParents: { muzzleFlash: 'weaponR', banner: 'backpack' },
  });
}

// ---------- Horse builder for cavalry ----------
function horse(k: SamuraiKit, coat: string, o: { caparison?: string; trim?: string } = {}): void {
  const dark = coat === PAL.horse ? PAL.horseDark : '#6e665c';
  const trim = o.trim ?? PAL.gold;
  // body
  k.ell('horseBody', 0, 1.15, 0, 0.32, 0.36, 0.72, coat, { radialSegs: 12, heightSegs: 8, roughness: 0.8 });
  k.ell('horseBody', 0, 1.17, 0.42, 0.28, 0.3, 0.3, coat, { radialSegs: 10, heightSegs: 6, roughness: 0.8 });
  k.ell('horseBody', 0, 1.17, -0.45, 0.3, 0.32, 0.32, coat, { radialSegs: 10, heightSegs: 6, roughness: 0.8 });
  // saddle + caparison
  k.taper('horseBody', 0, 1.4, -0.04, 0.5, 0.62, 0.42, 0.5, 0.12, o.caparison ?? PAL.lacquer, { texture: TEX.fabric, roughness: 0.75 });
  k.box('horseBody', 0, 1.44, -0.04, 0.52, 0.05, 0.66, trim, { bevel: 0.02, metalness: 0.5, roughness: 0.4 });
  k.box('horseBody', 0, 1.44, 0.24, 0.14, 0.16, 0.1, trim, { bevel: 0.025, metalness: 0.6, roughness: 0.35 });
  // chest strap
  k.box('horseBody', 0, 1.12, 0.62, 0.46, 0.1, 0.1, trim, { bevel: 0.02, metalness: 0.45, roughness: 0.45 });
  // neck
  k.cylBetween('horseNeck', 0, 1.24, 0.48, 0, 1.74, 0.82, 0.25, 0.17, coat, { radialSegments: 10, roughness: 0.8 });
  for (let i = 0; i < 4; i++) {
    k.pbox('horseNeck', 0, 1.34 + i * 0.1, 0.48 + i * 0.075, 0.09, 0.17, 0.15, dark, { rot: [-0.6, 0, 0], roughness: 0.85 });
  }
  // head
  k.box('horseHead', 0, 1.82, 0.98, 0.2, 0.22, 0.36, coat, { bevel: 0.05, roughness: 0.8, rot: [0.5, 0, 0] });
  k.box('horseHead', 0, 1.74, 1.16, 0.17, 0.16, 0.2, coat, { bevel: 0.05, roughness: 0.8, rot: [0.5, 0, 0] });
  k.ell('horseHead', 0, 1.7, 1.25, 0.085, 0.075, 0.07, dark, { radialSegs: 8, heightSegs: 5 });
  for (const sx of [-1, 1]) {
    k.raw('horseHead', 'cone', { x0: sx * 0.08, y0: 1.93, z0: 0.9, x1: sx * 0.11, y1: 2.1, z1: 0.88, rBot: 0.045, rTop: 0.012, radialSegments: 5 }, coat, { roughness: 0.8 });
    k.ell('horseHead', sx * 0.1, 1.84, 1.02, 0.025, 0.03, 0.025, '#1a1512', { radialSegs: 6, heightSegs: 4 });
  }
  // bridle
  k.box('horseHead', 0, 1.76, 1.18, 0.2, 0.045, 0.12, PAL.lacquer, { bevel: 0.015 });
  k.cylBetween('horseNeck', 0, 1.78, 0.86, 0.1, 1.72, 1.18, 0.02, 0.02, PAL.clothDark, { radialSegments: 4 });
  // tail
  k.tube('horseTail', [[0, 1.34, -0.72, 0.075], [0, 1.18, -0.86, 0.07], [0, 0.96, -0.92, 0.05], [0, 0.76, -0.9, 0.04]], dark, { radialSegments: 6, roughness: 0.85 });
  // four separate legs
  for (const [part, sx, sz] of [['mountLegFL', 1, 0.4], ['mountLegFR', -1, 0.4], ['mountLegBL', 1, -0.44], ['mountLegBR', -1, -0.44]] as const) {
    k.cylBetween(part, sx * 0.19, 1.02, sz, sx * 0.2, 0.52, sz + 0.02, 0.1, 0.07, coat, { radialSegments: 8, roughness: 0.8 });
    k.cylBetween(part, sx * 0.2, 0.52, sz + 0.02, sx * 0.2, 0.12, sz + 0.03, 0.065, 0.05, dark, { radialSegments: 8, roughness: 0.8 });
    k.box(part, sx * 0.2, 0.055, sz + 0.05, 0.13, 0.11, 0.18, '#231c17', { bevel: 0.03, roughness: 0.8 });
  }
}

/** Rider body sitting on the saddle (compact, head ~2.0-2.15 m). */
function riderUpper(k: SamuraiKit, o: { armor: string; armorDark: string; under?: string; helm: 'kabuto' | 'jingasa'; crest?: 'horns' | 'crescent' | 'none'; mask?: boolean }): void {
  const under = o.under ?? PAL.indigo;
  const trim = PAL.gold;
  k.box('pelvis', 0, 1.44, -0.03, 0.4, 0.2, 0.3, o.armorDark, { bevel: 0.035, metalness: 0.3, roughness: 0.5 });
  for (const cz of [0.17, -0.22]) k.box('pelvis', 0, 1.3, cz, 0.34, 0.2, 0.06, o.armor, { bevel: 0.02, metalness: 0.3, roughness: 0.5 });
  k.box('torso', 0, 1.68, -0.02, 0.46, 0.4, 0.32, o.armor, { bevel: 0.045, texture: TEX.metal, metalness: 0.32, roughness: 0.46 });
  for (let i = 0; i < 3; i++) k.box('torso', 0, 1.54 + i * 0.1, -0.01, 0.49, 0.08, 0.34, i % 2 ? o.armor : o.armorDark, { bevel: 0.02, metalness: 0.32 });
  k.polyExtrude('torso', polyCircle(0.065, 10), 0.03, trim, { axis: 'z', pos: [-0.12, 1.74, 0.16], metalness: 0.7, roughness: 0.32 });
  k.cyl('head', 0, 1.84, -0.02, 0.07, 0.065, 0.12, PAL.skin, { radialSegments: 8 });
  k.face('head', 0, 2.03, -0.01, { mask: o.mask });
  if (o.helm === 'kabuto') k.kabuto('head', 0, 2.04, -0.02, o.armorDark, { scale: 0.68, crest: o.crest ?? 'crescent', trim });
  else k.jingasa('head', 0, 2.1, -0.02, PAL.lacquerDark, { scale: 0.68, brim: trim });
  for (const sx of [1, -1] as const) {
    const side = sx > 0 ? 'L' : 'R';
    k.cylBetween(`arm${side}`, sx * 0.28, 1.82, -0.02, sx * 0.37, 1.6, 0.02, 0.08, 0.07, under, { radialSegments: 8, roughness: 0.8 });
    k.box(`arm${side}`, sx * 0.35, 1.76, -0.02, 0.15, 0.22, 0.28, o.armor, { bevel: 0.03, metalness: 0.32, roughness: 0.48 });
    k.cylBetween(`forearm${side}`, sx * 0.37, 1.6, 0.02, sx * 0.4, 1.4, 0.14, 0.07, 0.06, o.armorDark, { radialSegments: 8 });
    k.ell(`forearm${side}`, sx * 0.4, 1.38, 0.15, 0.06, 0.065, 0.06, PAL.skin, { radialSegs: 8, heightSegs: 5 });
    // legs straddling saddle
    k.cylBetween(`leg${side}`, sx * 0.16, 1.4, -0.02, sx * 0.36, 1.14, 0.06, 0.105, 0.09, under, { radialSegments: 8, roughness: 0.8 });
    k.box(`leg${side}`, sx * 0.27, 1.28, 0.03, 0.14, 0.26, 0.14, o.armor, { bevel: 0.025, rot: [0, 0, sx * 0.55], metalness: 0.3 });
    k.cylBetween(`shin${side}`, sx * 0.36, 1.14, 0.06, sx * 0.34, 0.84, 0.16, 0.085, 0.07, under, { radialSegments: 8, roughness: 0.8 });
    k.box(`shin${side}`, sx * 0.34, 0.88, 0.12, 0.13, 0.3, 0.13, o.armorDark, { bevel: 0.02, metalness: 0.3 });
    k.box(`shin${side}`, sx * 0.34, 0.76, 0.2, 0.13, 0.1, 0.24, PAL.woodDark, { bevel: 0.025 });
  }
}

// ---------- 8. char.fast_assault: Kavaleri (lance) ----------
export function buildCharFastAssault(): O {
  const k = new SamuraiKit(108);
  horse(k, PAL.horse, { caparison: PAL.lacquer, trim: PAL.gold });
  riderUpper(k, { armor: PAL.lacquer, armorDark: PAL.lacquerDark, helm: 'kabuto', crest: 'horns', mask: true });
  // long yari held forward
  k.yari('weaponR', -0.4, 1.38, 0.16, { back: 0.9, front: 1.8, tassel: true });
  // sashimono banner
  k.banner('backpack' as any, 0, 1.55, -0.26, 0.62, 0.34, 0.4, PAL.lacquerHi, { mon: PAL.gold, dir: 1 });
  return k.finish('char.fast_assault', 'char.fast_assault', 'Kavaleri Samurai', 'character', 'quadruped', {
    combatKind: 'spear',
    partParents: { ...cavalryParents({ weapon: true, backpack: true }), banner: 'backpack' },
    bones: { ...cavalryBones({ weapon: true }), banner: { parent: 'backpack', pivot: [0, 1.55, -0.26] } },
    animations: [],
    customAnimations: cavalryAnims('lance'),
  });
}

// ---------- 9. char.mobile_skirmisher: Pengintai Cepat (horse archer) ----------
export function buildCharMobileSkirmisher(): O {
  const k = new SamuraiKit(109);
  horse(k, PAL.horseGrey, { caparison: PAL.indigo, trim: PAL.gold });
  riderUpper(k, { armor: PAL.indigo, armorDark: '#1d2b42', helm: 'jingasa', mask: false });
  // yumi bow on shieldL
  k.yumi('shieldL', 0.44, 0.66, 0.32, 1.58, PAL.woodDark);
  // arrow in weaponR pointing +Z
  k.cylBetween('weaponR', -0.4, 1.38, 0.03, -0.4, 1.38, 0.7, 0.022, 0.022, PAL.woodHi, { radialSegments: 5 });
  k.raw('weaponR', 'cone', { x0: -0.4, y0: 1.38, z0: 0.7, x1: -0.4, y1: 1.38, z1: 0.84, rBot: 0.045, rTop: 0.008, radialSegments: 5 }, PAL.steelHi, { metalness: 0.7, roughness: 0.3 });
  // quiver
  k.cylBetween('backpack', 0.12, 1.5, -0.24, 0.18, 1.92, -0.28, 0.085, 0.08, PAL.woodDark, { radialSegments: 8 });
  for (let i = 0; i < 3; i++) {
    const ax = 0.09 + i * 0.05, ay = 1.94;
    k.cylBetween('backpack', ax, ay - 0.1, -0.28, ax, ay + 0.13, -0.28, 0.016, 0.016, PAL.woodHi, { radialSegments: 4 });
    k.pbox('backpack', ax, ay + 0.17, -0.28, 0.075, 0.08, 0.02, PAL.cloth, { rot: [0, 0, 0.2] });
  }
  return k.finish('char.mobile_skirmisher', 'char.mobile_skirmisher', 'Pengintai Cepat', 'character', 'quadruped', {
    combatKind: 'bow',
    partParents: cavalryParents({ weapon: true, shield: true, backpack: true }),
    bones: cavalryBones({ weapon: true, shield: true }),
    animations: [],
    customAnimations: cavalryAnims('bow', { shield: true }),
  });
}

// ---------- 10. support.field_medic: Dukun / Medis ----------
export function buildFieldMedic(): O {
  const k = new SamuraiKit(110);
  humanoid(k, { armor: PAL.cloth, armorDark: PAL.lacquer, trim: PAL.gold, under: PAL.cloth, helm: 'none', robe: true, hair: true, sode: false });
  // red hakama waist highlight
  k.box('pelvis', 0, 1.0, 0, 0.46, 0.16, 0.32, PAL.cloth, { bevel: 0.03, texture: TEX.fabric, roughness: 0.85 });
  // sacred staff with glowing orb, pointing diagonally forward-up (+Z dominant)
  const gx = -0.42, gy = 1.0, gz = 0.16;
  const dx = 0.12, dy = 0.78, dz = 0.92;
  k.cylBetween('weaponR', gx - dx * 0.45, gy - dy * 0.45, gz - dz * 0.45, gx + dx, gy + dy, gz + dz, 0.038, 0.032, PAL.woodHi, { radialSegments: 7, roughness: 0.6, texture: TEX.woodFine });
  k.polyLathe('weaponR', gx + dx, gz + dz, [[0.02, -0.14], [0.11, -0.06], [0.15, 0.04], [0.1, 0.14], [0.04, 0.2]], PAL.gold, { y0: gy + dy, radialSegments: 10, metalness: 0.65, roughness: 0.35 });
  k.ell('weaponR', gx + dx, gy + dy + 0.16, gz + dz, 0.11, 0.11, 0.11, '#ffe9a8', { emissive: true, emissiveIntensity: 2.0, radialSegs: 10, heightSegs: 6 });
  k.torus('weaponR', gx + dx, gy + dy + 0.1, gz + dz, 0.12, 0.022, PAL.gold, { rot: [0.4, 0.5, 0], metalness: 0.7, roughness: 0.3 });
  // medicine satchel at the hip
  k.box('backpack', 0.3, 1.02, 0.02, 0.16, 0.26, 0.26, PAL.wood, { bevel: 0.03, texture: TEX.woodFine, roughness: 0.7 });
  k.pbox('backpack', 0.385, 1.06, 0.02, 0.025, 0.1, 0.1, PAL.lacquer, { emissive: false });
  k.pbox('backpack', 0.385, 1.06, 0.02, 0.025, 0.035, 0.15, PAL.lacquer);
  return finishChar(k, 'support.field_medic', 'Dukun Medis', {
    combatKind: 'unarmed', weapon: true, backpack: true,
    anims: bipedAnims('heal'),
    parents: bipedParents({ weapon: true, backpack: true }),
    bones: { ...bipedBones({ weapon: true }), backpack: { parent: 'torso', pivot: [0, 1.25, 0] } },
  });
}
