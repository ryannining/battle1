/**
 * Kerajaan Mario — 10 moving units (9 char.* + support.field_medic).
 * +Z = front, +Y = up, chibi proportions like the reference atlas.
 */
import { MK, PAL, humanoidClips, AttackKind, RigOpts, shade } from './kit.ts';
import { fitAndGround, measureV4Bounds } from '../v4/contract.ts';
import { P } from '../v4/kit.ts';

type BoneMap = Record<string, { parent: string | null; pivot: [number, number, number] }>;

/** Bone pivots matching heroCore geometry (so rotations hinge at real joints). */
function heroBones(y0 = 0, s = 1): BoneMap {
  const X = (v: number) => v * s, Y = (v: number) => y0 + v * s;
  return {
    pelvis: { parent: null, pivot: [0, Y(0.72), 0] },
    torso: { parent: 'pelvis', pivot: [0, Y(0.76), 0] },
    head: { parent: 'torso', pivot: [0, Y(1.30), 0] },
    armL: { parent: 'torso', pivot: [X(0.30), Y(1.20), 0] },
    forearmL: { parent: 'armL', pivot: [X(0.38), Y(0.95), X(0.03)] },
    shieldL: { parent: 'forearmL', pivot: [X(0.38), Y(0.76), X(0.20)] },
    armR: { parent: 'torso', pivot: [X(-0.30), Y(1.20), 0] },
    forearmR: { parent: 'armR', pivot: [X(-0.38), Y(0.95), X(0.03)] },
    weaponR: { parent: 'forearmR', pivot: [X(-0.38), Y(0.78), X(0.18)] },
    legL: { parent: 'pelvis', pivot: [X(0.17), Y(0.68), 0] },
    shinL: { parent: 'legL', pivot: [X(0.17), Y(0.25), 0] },
    legR: { parent: 'pelvis', pivot: [X(-0.17), Y(0.68), 0] },
    shinR: { parent: 'legR', pivot: [X(-0.17), Y(0.25), 0] },
  };
}

/** Ground the asset and shift bone pivots by the same grounding offset. */
function groundWithBones(asset: P, bones: BoneMap): void {
  const b = measureV4Bounds(asset.parts as P[]);
  const dy = Number.isFinite(b.mnY) ? -b.mnY : 0;
  fitAndGround(asset);
  for (const bone of Object.values(bones)) bone.pivot = [bone.pivot[0], bone.pivot[1] + dy, bone.pivot[2]];
  asset.bones = bones;
}

interface CoreCfg {
  cap: string; shirt: string; overalls: string;
  boots?: string; gloves?: string; skin?: string; hair?: string; mustache?: boolean;
  emblem?: 'M' | 'star' | 'none'; y?: number; s?: number;
  toadHead?: boolean; capWings?: boolean;
}

function heroCore(k: MK, c: CoreCfg): RigOpts {
  const s = c.s ?? 1, y0 = c.y ?? 0;
  const X = (v: number) => v * s, Y = (v: number) => y0 + v * s;
  const boots = c.boots ?? PAL.brown, gloves = c.gloves ?? PAL.white, skin = c.skin ?? PAL.skin, hair = c.hair ?? PAL.brownDark;

  // feet + legs
  for (const side of [-1, 1] as const) {
    const leg = side < 0 ? 'legR' : 'legL';
    const shin = side < 0 ? 'shinR' : 'shinL';
    k.ell(shin, X(side * 0.17), Y(0.09), X(0.07), X(0.16), X(0.095), X(0.25), boots, { radialSegs: 8, heightSegs: 5, roughness: 0.6 });
    k.cylBetween(leg, X(side * 0.17), Y(0.64), 0, X(side * 0.17), Y(0.15), 0, X(0.12), X(0.105), c.overalls, { radialSegments: 8 });
  }
  // pelvis + torso
  k.box('pelvis', 0, Y(0.72), 0, X(0.48), X(0.24), X(0.32), c.overalls, { bevel: X(0.05) });
  k.taper('torso', 0, Y(0.76), 0, X(0.48), X(0.32), X(0.44), X(0.30), X(0.52), c.shirt);
  // overalls bib + straps + buttons
  k.pbox('torso', 0, Y(0.98), X(0.155), X(0.34), X(0.32), X(0.06), c.overalls);
  k.pbox('torso', X(-0.17), Y(1.14), X(0.14), X(0.07), X(0.28), X(0.05), c.overalls);
  k.pbox('torso', X(0.17), Y(1.14), X(0.14), X(0.07), X(0.28), X(0.05), c.overalls);
  k.ell('torso', X(-0.17), Y(1.08), X(0.17), X(0.055), X(0.055), X(0.04), PAL.yellow, { radialSegs: 6, heightSegs: 4 });
  k.ell('torso', X(0.17), Y(1.08), X(0.17), X(0.055), X(0.055), X(0.04), PAL.yellow, { radialSegs: 6, heightSegs: 4 });

  // arms (+X = left)
  k.cylBetween('armL', X(0.30), Y(1.20), 0, X(0.38), Y(0.95), X(0.03), X(0.10), X(0.09), c.shirt, { radialSegments: 8 });
  k.cylBetween('forearmL', X(0.38), Y(0.95), X(0.03), X(0.38), Y(0.78), X(0.14), X(0.09), X(0.082), gloves, { radialSegments: 8 });
  k.ell('forearmL', X(0.38), Y(0.76), X(0.18), X(0.1), X(0.09), X(0.1), gloves, { radialSegs: 8, heightSegs: 5 });
  k.cylBetween('armR', X(-0.30), Y(1.20), 0, X(-0.38), Y(0.95), X(0.03), X(0.10), X(0.09), c.shirt, { radialSegments: 8 });
  k.cylBetween('forearmR', X(-0.38), Y(0.95), X(0.03), X(-0.38), Y(0.78), X(0.16), X(0.09), X(0.082), gloves, { radialSegments: 8 });
  k.ell('forearmR', X(-0.38), Y(0.76), X(0.20), X(0.1), X(0.09), X(0.1), gloves, { radialSegs: 8, heightSegs: 5 });

  // head
  k.ell('head', 0, Y(1.53), X(0.02), X(0.30), X(0.28), X(0.28), skin, { radialSegs: 12, heightSegs: 7 });
  k.ell('head', X(-0.30), Y(1.5), X(0.0), X(0.07), X(0.09), X(0.07), skin, { radialSegs: 6, heightSegs: 4 });
  k.ell('head', X(0.30), Y(1.5), X(0.0), X(0.07), X(0.09), X(0.07), skin, { radialSegs: 6, heightSegs: 4 });
  // eyes + nose + mustache
  for (const side of [-1, 1]) {
    k.ell('head', X(side * 0.105), Y(1.58), X(0.26), X(0.045), X(0.07), X(0.035), PAL.white, { radialSegs: 6, heightSegs: 4 });
    k.ell('head', X(side * 0.105), Y(1.575), X(0.285), X(0.028), X(0.045), X(0.025), PAL.black, { radialSegs: 6, heightSegs: 4 });
    k.ell('head', X(side * 0.29), Y(1.62), X(0.06), X(0.05), X(0.08), X(0.08), hair, { radialSegs: 6, heightSegs: 4 });
  }
  k.ell('head', 0, Y(1.49), X(0.29), X(0.085), X(0.075), X(0.075), shade(skin, -0.08), { radialSegs: 8, heightSegs: 5 });
  if (c.mustache) {
    k.ell('head', X(-0.09), Y(1.41), X(0.25), X(0.13), X(0.055), X(0.08), hair, { radialSegs: 6, heightSegs: 4 });
    k.ell('head', X(0.09), Y(1.41), X(0.25), X(0.13), X(0.055), X(0.08), hair, { radialSegs: 6, heightSegs: 4 });
  }

  if (c.toadHead) {
    // big white mushroom head with red spots
    k.ell('head', 0, Y(1.62), X(0.0), X(0.40), X(0.34), X(0.36), PAL.white, { radialSegs: 12, heightSegs: 7 });
    const spots: Array<[number, number]> = [[0, 0.34], [-0.24, 0.26], [0.24, 0.26], [-0.3, -0.05], [0.3, -0.05], [0, 0.05]];
    for (const [sx, sy] of spots) {
      const zz = Math.sqrt(Math.max(0.02, 1 - sx * sx / 0.16 - sy * sy / 0.1156)) * 0.36 + 0.02;
      k.ell('head', X(sx), Y(1.62 + sy), X(zz * 0.92), X(0.11), X(0.11), X(0.05), c.cap, { radialSegs: 7, heightSegs: 4 });
    }
    // face
    k.ell('head', 0, Y(1.5), X(0.35), X(0.23), X(0.2), X(0.1), PAL.cream, { radialSegs: 8, heightSegs: 5 });
    for (const side of [-1, 1]) {
      k.ell('head', X(side * 0.085), Y(1.54), X(0.43), X(0.032), X(0.05), X(0.025), PAL.black, { radialSegs: 6, heightSegs: 4 });
    }
    k.ell('head', 0, Y(1.45), X(0.44), X(0.05), X(0.04), X(0.03), shade(PAL.skin, -0.05), { radialSegs: 6, heightSegs: 4 });
    return { torso: 'torso', head: 'head', pelvis: 'pelvis', armR: 'armR', forearmR: 'forearmR', armL: 'armL', forearmL: 'forearmL', legL: 'legL', legR: 'legR', shinL: 'shinL', shinR: 'shinR', weaponR: 'weaponR', shieldL: 'shieldL' };
  }

  // cap dome + brim
  k.ell('head', 0, Y(1.74), X(0.02), X(0.33), X(0.15), X(0.31), c.cap, { radialSegs: 12, heightSegs: 6, roughness: 0.58 });
  k.ell('head', 0, Y(1.67), X(0.27), X(0.28), X(0.045), X(0.19), shade(c.cap, -0.16), { radialSegs: 10, heightSegs: 4 });
  if (c.emblem === 'M') {
    k.ell('head', 0, Y(1.77), X(0.30), X(0.115), X(0.1), X(0.045), PAL.white, { radialSegs: 8, heightSegs: 5 });
    k.pbox('head', X(-0.045), Y(1.77), X(0.335), X(0.03), X(0.09), X(0.02), PAL.red);
    k.pbox('head', X(0.045), Y(1.77), X(0.335), X(0.03), X(0.09), X(0.02), PAL.red);
    k.pbox('head', 0, Y(1.79), X(0.34), X(0.05), X(0.025), X(0.02), PAL.red);
  } else if (c.emblem === 'star') {
    k.star('head', 0, Y(1.77), X(0.32), X(0.1), PAL.yellow, X(0.05));
  }
  return { torso: 'torso', head: 'head', pelvis: 'pelvis', armR: 'armR', forearmR: 'forearmR', armL: 'armL', forearmL: 'forearmL', legL: 'legL', legR: 'legR', shinL: 'shinL', shinR: 'shinR', weaponR: 'weaponR', shieldL: 'shieldL' };
}

function finishChar(k: MK, reg: string, name: string, rig: RigOpts, combatKind: string, attackKind: AttackKind, extra: P = {}, rigKind = 'biped'): P {
  const id = `kerajaan_mario_${reg.replace(/\./g, '_')}`;
  const parts = k.parts;
  const customAnimations = humanoidClips(parts.map((p) => String(p.part)), rig, attackKind);
  const asset: P = k.finish(id, reg, name, extra.category ?? 'character', rigKind, {
    combatKind,
    partParents: extra.partParents ?? {
      pelvis: null, torso: 'pelvis', head: 'torso', armL: 'torso', forearmL: 'armL', shieldL: 'forearmL',
      armR: 'torso', forearmR: 'armR', weaponR: 'forearmR', legL: 'pelvis', shinL: 'legL', legR: 'pelvis', shinR: 'legR',
    },
    bones: {},
    animations: [],
    customAnimations,
  });
  groundWithBones(asset, extra.bones ?? heroBones());
  return asset;
}

export function buildChars(themeId: string): P[] {
  const aid = (reg: string) => `${themeId}_${reg.replace(/\./g, '_')}`;
  const out: P[] = [];

  // 1. char.melee — Pejuang Utama (Mario with hammer + star shield)
  {
    const k = new MK();
    const rig = heroCore(k, { cap: PAL.red, shirt: PAL.red, overalls: PAL.blue, emblem: 'M', mustache: true });
    // hammer along +Z; head stands vertical along Y so the striking face lands at +Y/-Y
    k.cylBetween('weaponR', -0.38, 0.74, 0.16, -0.38, 0.88, 1.02, 0.05, 0.055, PAL.wood, { radialSegments: 8 });
    k.box('weaponR', -0.38, 0.9, 1.06, 0.24, 0.52, 0.28, PAL.gold, { bevel: 0.05, metalness: 0.5, roughness: 0.4 });
    k.pbox('weaponR', -0.38, 0.68, 1.06, 0.28, 0.1, 0.32, PAL.goldDark, { metalness: 0.5 });
    k.pbox('weaponR', -0.38, 1.12, 1.06, 0.28, 0.1, 0.32, PAL.goldDark, { metalness: 0.5 });
    k.star('weaponR', -0.38, 0.9, 1.215, 0.11, PAL.yellow, 0.03);
    // star shield on left arm
    k.star('shieldL', 0.44, 0.82, 0.26, 0.34, PAL.gold, 0.09);
    k.polyExtrude('shieldL', [[-0.2, -0.2], [0.2, -0.2], [0.2, 0.2], [-0.2, 0.2]], 0.06, PAL.blue, { axis: 'z', pos: [0.44, 0.82, 0.2], metalness: 0.3 });
    k.star('shieldL', 0.44, 0.82, 0.3, 0.1, PAL.yellow, 0.04);
    out.push(finishChar(k, 'char.melee', 'Pejuang Utama (Mario)', rig, 'sword', 'hammer'));
  }

  // 2. char.guard — Garda Perisai (Toad + big shield + spear)
  {
    const k = new MK();
    const rig = heroCore(k, { cap: PAL.red, shirt: PAL.blue, overalls: PAL.white, toadHead: true });
    // round red/white shield
    const shield = k.polyExtrude('shieldL', [[-0.32, -0.42], [0.32, -0.42], [0.4, -0.12], [0.34, 0.34], [0, 0.48], [-0.34, 0.34], [-0.4, -0.12]], 0.1, PAL.red, { axis: 'z', pos: [0.46, 0.86, 0.3], roughness: 0.55 });
    void shield;
    k.pbox('shieldL', 0.46, 0.86, 0.36, 0.16, 0.7, 0.03, PAL.white);
    k.pbox('shieldL', 0.46, 0.86, 0.36, 0.6, 0.16, 0.03, PAL.white);
    k.ell('shieldL', 0.46, 0.86, 0.38, 0.11, 0.11, 0.05, PAL.gold, { metalness: 0.5, radialSegs: 8, heightSegs: 5 });
    // spear along +Z
    k.cylBetween('weaponR', -0.38, 0.78, 0.1, -0.38, 0.9, 1.5, 0.045, 0.04, PAL.wood, { radialSegments: 8 });
    k.ell('weaponR', -0.38, 0.92, 1.58, 0.09, 0.07, 0.16, PAL.white, { radialSegs: 6, heightSegs: 4, roughness: 0.4 });
    k.ell('weaponR', -0.38, 0.9, 1.42, 0.1, 0.05, 0.05, PAL.red, { radialSegs: 6, heightSegs: 4 });
    out.push(finishChar(k, 'char.guard', 'Garda Perisai (Toad)', rig, 'spear', 'spear'));
  }

  // 3. char.heavy_melee — Infanteri Berat (armored Hammer Bro style)
  {
    const k = new MK();
    const rig = heroCore(k, { cap: PAL.redDark, shirt: PAL.stoneDark, overalls: PAL.dark, emblem: 'none', hair: PAL.black });
    // helmet crest + shoulder armor
    k.ell('head', 0, 1.86, 0.0, 0.1, 0.18, 0.32, PAL.red, { radialSegs: 8, heightSegs: 5 });
    k.ell('head', 0, 1.74, 0.06, 0.36, 0.18, 0.33, PAL.stone, { radialSegs: 12, heightSegs: 6, metalness: 0.45, roughness: 0.45 });
    k.pbox('head', 0, 1.66, 0.34, 0.3, 0.1, 0.08, PAL.stoneDark, { metalness: 0.5 });
    for (const side of [-1, 1]) {
      k.ell('armL', side * 0.36, 1.26, 0, 0.19, 0.13, 0.2, PAL.red, { radialSegs: 8, heightSegs: 5 });
      k.ell('armL', side * 0.36, 1.32, 0, 0.07, 0.06, 0.07, PAL.gold, { metalness: 0.5, radialSegs: 6, heightSegs: 4 });
    }
    // heavy gold hammer (bigger, head vertical along Y)
    k.cylBetween('weaponR', -0.38, 0.72, 0.16, -0.38, 0.88, 1.0, 0.06, 0.065, PAL.woodDark, { radialSegments: 8 });
    k.box('weaponR', -0.38, 0.92, 1.06, 0.3, 0.66, 0.34, PAL.gold, { bevel: 0.06, metalness: 0.55, roughness: 0.38 });
    k.pbox('weaponR', -0.38, 0.64, 1.06, 0.36, 0.12, 0.38, PAL.goldDark, { metalness: 0.5 });
    k.pbox('weaponR', -0.38, 1.2, 1.06, 0.36, 0.12, 0.38, PAL.goldDark, { metalness: 0.5 });
    k.pbox('weaponR', -0.38, 0.92, 1.24, 0.14, 0.5, 0.03, PAL.goldDark, { metalness: 0.5 });
    // spiked shield
    k.ell('shieldL', 0.46, 0.86, 0.26, 0.1, 0.44, 0.44, PAL.blue, { radialSegs: 10, heightSegs: 6 });
    k.ell('shieldL', 0.52, 0.86, 0.26, 0.08, 0.3, 0.3, PAL.gold, { radialSegs: 10, heightSegs: 5, metalness: 0.5 });
    k.ell('shieldL', 0.58, 0.86, 0.26, 0.09, 0.1, 0.1, PAL.red, { radialSegs: 6, heightSegs: 4 });
    out.push(finishChar(k, 'char.heavy_melee', 'Infanteri Berat', rig, 'sword', 'hammer'));
  }

  // 4. char.ranged — Pemanah (Luigi with bow)
  {
    const k = new MK();
    const rig = heroCore(k, { cap: PAL.green, shirt: PAL.green, overalls: PAL.blue, emblem: 'none', mustache: true });
    // tall thin silhouette
    k.ell('head', 0, 1.74, 0.02, 0.321, 0.16, 0.3, PAL.green, { radialSegs: 12, heightSegs: 5 });
    // bow vertical on shieldL
    k.tube('shieldL', [
      [0.44, 0.36, 0.16, 0.04], [0.44, 0.44, 0.32, 0.045], [0.44, 0.7, 0.42, 0.05],
      [0.44, 0.96, 0.42, 0.05], [0.44, 1.2, 0.32, 0.045], [0.44, 1.28, 0.16, 0.04],
    ], PAL.woodDark, { radialSegments: 6 });
    k.cylBetween('shieldL', 0.44, 0.36, 0.16, 0.44, 1.28, 0.16, 0.018, 0.018, PAL.cream, { radialSegments: 4 });
    k.ell('shieldL', 0.44, 0.82, 0.42, 0.06, 0.1, 0.06, PAL.gold, { radialSegs: 6, heightSegs: 4 });
    // arrow along +Z in weaponR
    k.cylBetween('weaponR', -0.38, 0.78, 0.18, -0.38, 0.82, 0.78, 0.035, 0.035, PAL.woodLight, { radialSegments: 6 });
    k.ell('weaponR', -0.38, 0.825, 0.85, 0.07, 0.04, 0.1, PAL.gold, { radialSegs: 6, heightSegs: 4 });
    k.pbox('weaponR', -0.38, 0.8, 0.22, 0.14, 0.1, 0.03, PAL.white);
    out.push(finishChar(k, 'char.ranged', 'Pemanah (Luigi)', rig, 'bow', 'bow'));
  }

  // 5. char.precision_ranged — Busur Berat (blue Toad with goggles + crossbow)
  {
    const k = new MK();
    const rig = heroCore(k, { cap: PAL.blue, shirt: PAL.blue, overalls: PAL.brown, emblem: 'none', capWings: true });
    // blue cap with goggles + wings
    k.ell('head', 0, 1.62, 0.0, 0.37, 0.28, 0.35, PAL.blue, { radialSegs: 12, heightSegs: 6 });
    k.pbox('head', 0, 1.72, 0.33, 0.42, 0.1, 0.08, PAL.brown);
    for (const side of [-1, 1]) {
      k.ell('head', side * 0.12, 1.74, 0.37, 0.09, 0.09, 0.05, PAL.gold, { radialSegs: 8, heightSegs: 4, metalness: 0.5 });
      k.ell('head', side * 0.12, 1.74, 0.4, 0.05, 0.05, 0.03, PAL.cyanLight, { radialSegs: 6, heightSegs: 4 });
      k.ell('head', side * 0.36, 1.76, 0.0, 0.14, 0.06, 0.18, PAL.white, { radialSegs: 6, heightSegs: 4 });
    }
    // heavy crossbow on weaponR along +Z
    k.box('weaponR', -0.38, 0.82, 0.3, 0.16, 0.14, 0.9, PAL.woodDark, { bevel: 0.03 });
    k.box('weaponR', -0.38, 0.82, 0.78, 0.96, 0.1, 0.1, PAL.wood, { bevel: 0.03 });
    k.ell('weaponR', -0.86, 0.82, 0.78, 0.07, 0.08, 0.1, PAL.stone, { radialSegs: 6, heightSegs: 4 });
    k.ell('weaponR', 0.1, 0.82, 0.78, 0.07, 0.08, 0.1, PAL.stone, { radialSegs: 6, heightSegs: 4 });
    k.cylBetween('weaponR', -0.38, 0.82, 0.16, -0.86, 0.82, 0.78, 0.02, 0.02, PAL.cream, { radialSegments: 4 });
    k.cylBetween('weaponR', -0.38, 0.82, 0.16, 0.1, 0.82, 0.78, 0.02, 0.02, PAL.cream, { radialSegments: 4 });
    k.cylBetween('weaponR', -0.38, 0.84, 0.34, -0.38, 0.86, 0.98, 0.04, 0.04, PAL.gold, { radialSegments: 6 });
    out.push(finishChar(k, 'char.precision_ranged', 'Busur Berat (Penembak Jitu)', rig, 'bow', 'crossbow'));
  }

  // 6. char.explosive_ranged — Penembak Api (Fire Mario)
  {
    const k = new MK();
    const rig = heroCore(k, { cap: PAL.red, shirt: PAL.white, overalls: PAL.red, emblem: 'M', mustache: true });
    // blazing fireball in right hand, small flame trail
    k.ell('weaponR', -0.4, 0.82, 0.42, 0.17, 0.17, 0.2, PAL.orange, { emissive: true, emissiveIntensity: 2.0, radialSegs: 10, heightSegs: 6 });
    k.ell('weaponR', -0.4, 0.82, 0.55, 0.1, 0.1, 0.14, PAL.yellow, { emissive: true, emissiveIntensity: 2.4, radialSegs: 8, heightSegs: 5 });
    k.ell('weaponR', -0.44, 1.02, 0.3, 0.08, 0.13, 0.08, PAL.lava, { emissive: true, emissiveIntensity: 1.8, radialSegs: 6, heightSegs: 4 });
    k.ell('weaponR', -0.34, 0.98, 0.24, 0.06, 0.1, 0.06, PAL.yellow, { emissive: true, emissiveIntensity: 2.0, radialSegs: 6, heightSegs: 4 });
    // fire emblem on chest
    k.ell('head', 0, 1.77, 0.3, 0.115, 0.1, 0.045, PAL.white, { radialSegs: 8, heightSegs: 5 });
    k.ell('head', 0, 1.74, 0.335, 0.06, 0.09, 0.03, PAL.orange, { radialSegs: 6, heightSegs: 4 });
    out.push(finishChar(k, 'char.explosive_ranged', 'Penembak Api (Peledak)', rig, 'pistol', 'fireball'));
  }

  // 7. char.special_ranged — Spesialis Jarak Jauh (Ice Mage)
  {
    const k = new MK();
    const rig = heroCore(k, { cap: PAL.cyan, shirt: PAL.cyanLight, overalls: PAL.blue, emblem: 'none', hair: PAL.white, skin: PAL.ice });
    // ice robe skirt
    k.polyLathe('pelvis', 0, 0, [[0.46, 0], [0.44, 0.2], [0.34, 0.5], [0.3, 0.72]], PAL.blue, { y0: 0.0, radialSegments: 12, roughness: 0.6, metalness: 0.15 });
    k.polyLathe('torso', 0, 0, [[0.34, 0], [0.32, 0.3], [0.26, 0.6], [0.1, 0.85], [0.02, 1.0]], PAL.ice, { y0: 1.35, radialSegments: 10, metalness: 0.35, roughness: 0.4 });
    // ice crystal crown
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      k.ell('head', Math.cos(a) * 0.2, 1.94, 0.02 + Math.sin(a) * 0.2, 0.05, 0.16, 0.05, PAL.cyanLight, { emissive: true, emissiveIntensity: 0.9, radialSegs: 6, heightSegs: 4 });
    }
    // ice staff pointing +Z/up
    k.cylBetween('weaponR', -0.38, 0.42, 0.12, -0.38, 1.1, 1.02, 0.045, 0.04, PAL.ice, { radialSegments: 8, metalness: 0.3 });
    k.star('weaponR', -0.38, 1.14, 1.08, 0.22, PAL.cyanLight, 0.1);
    k.ell('weaponR', -0.38, 1.14, 1.14, 0.08, 0.08, 0.08, PAL.white, { emissive: true, emissiveIntensity: 1.6 });
    // floating star on left
    k.star('shieldL', 0.46, 0.92, 0.34, 0.22, PAL.yellow, 0.09);
    out.push(finishChar(k, 'char.special_ranged', 'Spesialis Jarak Jauh', rig, 'pistol', 'ice'));
  }

  // 8. char.fast_assault — Kavaleri (Yoshi + rider)
  {
    const k = new MK();
    // mount body (root horseBody)
    k.ell('horseBody', 0, 0.98, -0.05, 0.42, 0.46, 0.72, PAL.green, { radialSegs: 12, heightSegs: 7 });
    k.ell('horseBody', 0, 0.84, 0.05, 0.34, 0.32, 0.56, PAL.cream, { radialSegs: 10, heightSegs: 6 });
    // red saddle shell
    k.ell('horseBody', 0, 1.34, -0.18, 0.38, 0.22, 0.44, PAL.red, { radialSegs: 10, heightSegs: 6 });
    k.ell('horseBody', 0, 1.36, -0.18, 0.28, 0.16, 0.34, PAL.cream, { radialSegs: 10, heightSegs: 5 });
    // neck + head
    k.cylBetween('horseNeck', 0, 1.18, 0.5, 0, 1.62, 0.86, 0.26, 0.22, PAL.green, { radialSegments: 10 });
    k.ell('horseHead', 0, 1.68, 0.98, 0.27, 0.25, 0.34, PAL.green, { radialSegs: 10, heightSegs: 6 });
    k.ell('horseHead', 0, 1.6, 1.3, 0.2, 0.15, 0.22, PAL.cream, { radialSegs: 8, heightSegs: 5 });
    for (const side of [-1, 1]) {
      k.ell('horseHead', side * 0.2, 1.78, 1.04, 0.09, 0.1, 0.09, PAL.white, { radialSegs: 6, heightSegs: 4 });
      k.ell('horseHead', side * 0.24, 1.78, 1.1, 0.045, 0.05, 0.045, PAL.black, { radialSegs: 6, heightSegs: 4 });
    }
    k.ell('horseHead', 0, 1.58, 1.46, 0.05, 0.04, 0.04, PAL.red, { radialSegs: 6, heightSegs: 4 });
    // tail
    k.tube('horseTail', [[0, 1.1, -0.72, 0.14], [0, 1.2, -0.95, 0.12], [0, 1.34, -1.1, 0.07]], PAL.green, { radialSegments: 6 });
    // four separate mount legs
    const legs: Array<[string, number, number]> = [
      ['mountLegFL', 0.3, 0.42], ['mountLegFR', -0.3, 0.42], ['mountLegBL', 0.28, -0.42], ['mountLegBR', -0.28, -0.42],
    ];
    for (const [name, x, z] of legs) {
      k.cylBetween(name, x, 0.76, z, x, 0.16, z + 0.03, 0.14, 0.11, PAL.green, { radialSegments: 8 });
      k.ell(name, x, 0.1, z + 0.09, 0.15, 0.1, 0.22, PAL.orange, { radialSegs: 8, heightSegs: 5 });
    }
    // rider (Mario-ish) seated on saddle, y offset ~1.2, scale ~0.72
    const rig = heroCore(k, { cap: PAL.red, shirt: PAL.red, overalls: PAL.blue, emblem: 'M', mustache: true, y: 0.98, s: 0.74 });
    k.star('shieldL', 0.4, 1.32, 0.32, 0.2, PAL.gold, 0.07);
    const mountRig: RigOpts = {
      ...rig,
      mount: { fl: 'mountLegFL', fr: 'mountLegFR', bl: 'mountLegBL', br: 'mountLegBR', neck: 'horseNeck', head: 'horseHead', tail: 'horseTail' },
    };
    const parts = k.parts;
    const customAnimations = humanoidClips(parts.map((p) => String(p.part)), mountRig, 'cavalry', 0.98);
    const bones: BoneMap = {
      ...heroBones(0.98, 0.74),
      horseBody: { parent: null, pivot: [0, 0.98, -0.05] },
      horseNeck: { parent: 'horseBody', pivot: [0, 1.18, 0.5] },
      horseHead: { parent: 'horseNeck', pivot: [0, 1.62, 0.86] },
      horseTail: { parent: 'horseBody', pivot: [0, 1.1, -0.72] },
      mountLegFL: { parent: 'horseBody', pivot: [0.3, 0.76, 0.42] },
      mountLegFR: { parent: 'horseBody', pivot: [-0.3, 0.76, 0.42] },
      mountLegBL: { parent: 'horseBody', pivot: [0.28, 0.76, -0.42] },
      mountLegBR: { parent: 'horseBody', pivot: [-0.28, 0.76, -0.42] },
    };
    bones.pelvis = { parent: 'horseBody', pivot: [0, 1.7, -0.18] };
    const asset: P = k.finish('char.fast_assault', 'char.fast_assault', 'Kavaleri (Yoshi)', 'character', 'quadruped', {
      combatKind: 'sword',
      partParents: {
        horseBody: null, horseNeck: 'horseBody', horseHead: 'horseNeck', horseTail: 'horseBody',
        mountLegFL: 'horseBody', mountLegFR: 'horseBody', mountLegBL: 'horseBody', mountLegBR: 'horseBody',
        pelvis: 'horseBody', torso: 'pelvis', head: 'torso', armL: 'torso', forearmL: 'armL', shieldL: 'forearmL',
        armR: 'torso', forearmR: 'armR', weaponR: 'forearmR', legL: 'pelvis', shinL: 'legL', legR: 'pelvis', shinR: 'legR',
      },
      bones: {}, animations: [], customAnimations,
    });
    groundWithBones(asset, bones);
    out.push(asset);
  }

  // 9. char.mobile_skirmisher — Pengintai Cepat (kart racer)
  {
    const k = new MK();
    // kart body (horseBody) + front nose (horseHead) + seat back (horseNeck)
    k.box('horseBody', 0, 0.52, 0, 0.9, 0.34, 1.65, PAL.red, { bevel: 0.09, roughness: 0.5 });
    k.taper('horseBody', 0, 0.36, 0, 0.78, 1.5, 0.88, 1.62, 0.2, PAL.redDark, { roughness: 0.5 });
    k.ell('horseHead', 0, 0.62, 0.86, 0.36, 0.2, 0.34, PAL.blue, { radialSegs: 10, heightSegs: 6 });
    k.star('horseHead', 0, 0.8, 0.86, 0.18, PAL.yellow, 0.08);
    k.box('horseNeck', 0, 0.86, -0.72, 0.84, 0.52, 0.28, PAL.yellow, { bevel: 0.06, roughness: 0.5 });
    k.pbox('horseNeck', 0, 0.9, -0.86, 0.34, 0.24, 0.06, PAL.brownDark);
    // exhaust pipes
    for (const side of [-1, 1]) {
      k.cylBetween('horseNeck', side * 0.34, 0.9, -0.8, side * 0.4, 1.14, -0.92, 0.07, 0.07, PAL.stone, { radialSegments: 8, metalness: 0.5 });
      k.ell('horseNeck', side * 0.4, 1.16, -0.93, 0.09, 0.06, 0.09, PAL.stoneDark, { radialSegs: 6, heightSegs: 4 });
    }
    // four wheels as mount legs (axle along X)
    const wheels: Array<[string, number, number]> = [
      ['mountLegFL', 0.52, 0.55], ['mountLegFR', -0.52, 0.55], ['mountLegBL', 0.52, -0.58], ['mountLegBR', -0.52, -0.58],
    ];
    for (const [name, x, z] of wheels) {
      const sgn = Math.sign(x);
      k.cylBetween(name, sgn * 0.44, 0.3, z, sgn * 0.66, 0.3, z, 0.3, 0.3, PAL.black, { radialSegments: 12, roughness: 0.8 });
      k.cylBetween(name, sgn * 0.66, 0.3, z, sgn * 0.7, 0.3, z, 0.17, 0.17, PAL.gold, { radialSegments: 10, metalness: 0.5 });
      k.cylBetween(name, sgn * 0.7, 0.3, z, sgn * 0.75, 0.3, z, 0.07, 0.07, PAL.red, { radialSegments: 8 });
    }
    // steering wheel
    k.torus('horseBody', 0, 1.0, 0.42, 0.2, 0.045, PAL.black, { rot: [0.9, 0, 0] });
    // rider (Mario) seated
    const rig = heroCore(k, { cap: PAL.red, shirt: PAL.red, overalls: PAL.blue, emblem: 'M', mustache: true, y: 0.55, s: 0.72 });
    const mountRig: RigOpts = {
      ...rig,
      mount: { fl: 'mountLegFL', fr: 'mountLegFR', bl: 'mountLegBL', br: 'mountLegBR', neck: 'horseNeck', head: 'horseHead' },
    };
    // lempar shieldL? no shield in reference: keep small star badge on kart
    const parts = k.parts;
    const customAnimations = humanoidClips(parts.map((p) => String(p.part)), mountRig, 'kart', 0.52);
    const bones: BoneMap = {
      ...heroBones(0.55, 0.72),
      horseBody: { parent: null, pivot: [0, 0.52, 0] },
      horseNeck: { parent: 'horseBody', pivot: [0, 0.86, -0.72] },
      horseHead: { parent: 'horseBody', pivot: [0, 0.62, 0.86] },
      mountLegFL: { parent: 'horseBody', pivot: [0.52, 0.3, 0.55] },
      mountLegFR: { parent: 'horseBody', pivot: [-0.52, 0.3, 0.55] },
      mountLegBL: { parent: 'horseBody', pivot: [0.52, 0.3, -0.58] },
      mountLegBR: { parent: 'horseBody', pivot: [-0.52, 0.3, -0.58] },
    };
    bones.pelvis = { parent: 'horseBody', pivot: [0, 1.0, -0.1] };
    const asset: P = k.finish('char.mobile_skirmisher', 'char.mobile_skirmisher', 'Pengintai Cepat (Kart)', 'character', 'vehicle_wheeled', {
      combatKind: 'bow',
      partParents: {
        horseBody: null, horseNeck: 'horseBody', horseHead: 'horseBody',
        mountLegFL: 'horseBody', mountLegFR: 'horseBody', mountLegBL: 'horseBody', mountLegBR: 'horseBody',
        pelvis: 'horseBody', torso: 'pelvis', head: 'torso', armL: 'torso', forearmL: 'armL', shieldL: 'forearmL',
        armR: 'torso', forearmR: 'armR', weaponR: 'forearmR', legL: 'pelvis', shinL: 'legL', legR: 'pelvis', shinR: 'legR',
      },
      bones: {}, animations: [], customAnimations,
    });
    groundWithBones(asset, bones);
    out.push(asset);
  }

  // 10. support.field_medic — Dukun / Medis (Rosalina style)
  {
    const k = new MK();
    const rig = heroCore(k, { cap: PAL.cyan, shirt: PAL.cyanLight, overalls: PAL.white, emblem: 'none', hair: PAL.yellow, skin: PAL.skin });
    // long dress skirt (covers legs) + hair
    k.polyLathe('pelvis', 0, 0, [[0.62, 0], [0.56, 0.25], [0.42, 0.55], [0.3, 0.78]], PAL.cyanLight, { y0: 0.0, radialSegments: 14, roughness: 0.62 });
    k.polyLathe('pelvis', 0, 0, [[0.64, 0.0], [0.6, 0.06], [0.52, 0.12]], PAL.cyan, { y0: 0.0, radialSegments: 14, roughness: 0.62 });
    k.ell('head', 0, 1.48, -0.12, 0.34, 0.4, 0.26, PAL.yellow, { radialSegs: 10, heightSegs: 6 });
    // crown
    k.cylBetween('head', 0, 1.84, 0.1, 0, 1.84, 0.1, 0.16, 0.16, PAL.gold, { radialSegments: 10, metalness: 0.55 });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      k.ell('head', Math.cos(a) * 0.14, 1.96, 0.1 + Math.sin(a) * 0.14, 0.04, 0.1, 0.04, PAL.gold, { radialSegs: 6, heightSegs: 4, metalness: 0.55 });
    }
    // healing star wand pointing +Z/up
    k.cylBetween('weaponR', -0.38, 0.48, 0.12, -0.38, 1.12, 1.0, 0.04, 0.038, PAL.cream, { radialSegments: 6 });
    k.star('weaponR', -0.38, 1.16, 1.08, 0.26, PAL.yellow, 0.1);
    k.ell('weaponR', -0.38, 1.16, 1.14, 0.09, 0.09, 0.09, PAL.white, { emissive: true, emissiveIntensity: 1.4 });
    // floating heal star in left hand
    k.star('shieldL', 0.46, 0.9, 0.32, 0.24, PAL.gold, 0.09);
    k.ell('shieldL', 0.46, 0.9, 0.38, 0.07, 0.07, 0.07, PAL.cyanLight, { emissive: true, emissiveIntensity: 1.2 });
    const parts = k.parts;
    const customAnimations = humanoidClips(parts.map((p) => String(p.part)), rig, 'heal');
    const asset: P = k.finish('support.field_medic', 'support.field_medic', 'Dukun / Medis (Rosalina)', 'character', 'biped', {
      combatKind: 'unarmed',
      partParents: {
        pelvis: null, torso: 'pelvis', head: 'torso', armL: 'torso', forearmL: 'armL', shieldL: 'forearmL',
        armR: 'torso', forearmR: 'armR', weaponR: 'forearmR', legL: 'pelvis', shinL: 'legL', legR: 'pelvis', shinR: 'legR',
      },
      bones: {}, animations: [], customAnimations,
    });
    groundWithBones(asset, heroBones());
    out.push(asset);
  }

  return out;
}
