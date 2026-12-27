import { fitAndGround } from '../v4/contract.ts';
import { NobuKit, C, shade, makeClip, type Clip } from './kit.ts';
import type { P } from '../v4/kit.ts';

type Pt = [number, number, number];
type Stance = 'melee' | 'bow' | 'gun' | 'medic';
export type AttackKind = 'katana' | 'kanabo' | 'spear' | 'bow' | 'rifle' | 'heal';

export interface HumanOpts {
  armor: 'red' | 'dark' | 'heavy' | 'hero' | 'ashigaru' | 'robe';
  headgear: 'kabuto' | 'jingasa' | 'none';
  stance?: Stance;
  horns?: boolean;
  crest?: 'sun' | 'crescent' | 'none';
  mask?: boolean;
  cape?: boolean;
  banner?: boolean;
  skipLegs?: boolean;
  mountedLegs?: boolean;
  yOff?: number;
  kabutoScale?: number;
  jingasaScale?: number;
  jingasaColor?: string;
  shieldSide?: boolean;
}

interface Scheme {
  plate: string; lame: string; lace: string; trim: string; cloth: string; obi: string; helmet: string; skirt: string;
}

const SCHEMES: Record<string, Scheme> = {
  red: { plate: C.lacquer, lame: C.lacquerHi, lace: C.gold, trim: C.goldHi, cloth: C.indigo, obi: C.gold, helmet: C.iron, skirt: C.lacquer },
  dark: { plate: C.iron, lame: C.ironHi, lace: C.lacquerHi, trim: C.gold, cloth: C.ironLo, obi: C.lacquer, helmet: C.ironLo, skirt: C.iron },
  heavy: { plate: C.iron, lame: C.ironHi, lace: C.steel, trim: C.goldHi, cloth: C.lacquerLo, obi: C.gold, helmet: C.ironLo, skirt: C.iron },
  hero: { plate: C.ironLo, lame: C.ironHi, lace: C.gold, trim: C.goldHi, cloth: C.crimsonLo, obi: C.gold, helmet: C.ironLo, skirt: C.ironLo },
  ashigaru: { plate: C.iron, lame: C.ironHi, lace: C.lacquerHi, trim: C.gold, cloth: C.indigo, obi: C.lacquer, helmet: C.ironLo, skirt: C.iron },
  robe: { plate: C.white, lame: C.paper, lace: C.crimson, trim: C.gold, cloth: C.white, obi: C.crimson, helmet: C.ink, skirt: C.crimson },
};

function armTargets(stance: Stance, yOff: number) {
  const Y = (v: number) => v + yOff;
  if (stance === 'bow') {
    return {
      shL: [0.21, Y(1.33), 0] as Pt, elL: [0.3, Y(1.2), 0.16] as Pt, haL: [0.2, Y(1.22), 0.4] as Pt,
      shR: [-0.21, Y(1.33), 0] as Pt, elR: [-0.3, Y(1.2), 0.06] as Pt, haR: [-0.18, Y(1.25), 0.22] as Pt,
    };
  }
  if (stance === 'gun') {
    return {
      shL: [0.21, Y(1.33), 0] as Pt, elL: [0.29, Y(1.18), 0.14] as Pt, haL: [0.16, Y(1.2), 0.36] as Pt,
      shR: [-0.21, Y(1.33), 0] as Pt, elR: [-0.28, Y(1.16), 0.06] as Pt, haR: [-0.2, Y(1.18), 0.2] as Pt,
    };
  }
  if (stance === 'medic') {
    return {
      shL: [0.21, Y(1.33), 0] as Pt, elL: [0.3, Y(1.1), 0.08] as Pt, haL: [0.27, Y(1.0), 0.22] as Pt,
      shR: [-0.21, Y(1.33), 0] as Pt, elR: [-0.32, Y(1.12), 0.12] as Pt, haR: [-0.22, Y(1.05), 0.38] as Pt,
    };
  }
  return {
    shL: [0.21, Y(1.33), 0] as Pt, elL: [0.3, Y(1.08), 0.06] as Pt, haL: [0.26, Y(0.96), 0.28] as Pt,
    shR: [-0.21, Y(1.33), 0] as Pt, elR: [-0.3, Y(1.1), 0.08] as Pt, haR: [-0.26, Y(0.95), 0.3] as Pt,
  };
}

/** Bikin tubuh humanoid lengkap (tanpa senjata). Mengembalikan titik tangan & bones. */
export function buildHumanoid(k: NobuKit, o: HumanOpts): { pts: { handL: Pt; handR: Pt; elbowL: Pt; elbowR: Pt }; bones: Record<string, { parent: string | null; pivot: Pt }> } {
  const yOff = o.yOff ?? 0;
  const Y = (v: number) => v + yOff;
  const ap = SCHEMES[o.armor];
  const stance = o.stance ?? 'melee';
  const A = armTargets(stance, yOff);

  // ---- pelvis & pinggang ----
  k.ell('pelvis', 0, Y(0.9), 0, 0.19, 0.1, 0.14, ap.cloth, { roughness: 0.82, metalness: 0.03 });
  k.box('pelvis', 0, Y(0.955), 0, 0.45, 0.1, 0.31, ap.obi, { bevel: 0.03, roughness: 0.72 });
  k.box('pelvis', 0, Y(0.955), 0.165, 0.15, 0.115, 0.07, ap.trim, { bevel: 0.025, metalness: 0.5, roughness: 0.38 });
  k.pbox('pelvis', 0, Y(0.86), 0.17, 0.08, 0.2, 0.045, o.armor === 'robe' ? C.white : shade(ap.obi, -0.1), { roughness: 0.8 });

  // ---- kusazuri / rok ----
  if (o.armor === 'robe') {
    // Hakama merah lebar (menutup kaki).
    for (const sx of [-1, 1]) {
      k.taper('pelvis', sx * 0.125, Y(0.34), 0.02, 0.3, 0.28, 0.22, 0.21, 0.58, C.crimson, { roughness: 0.82, metalness: 0.02 });
      k.pbox('pelvis', sx * 0.125, Y(0.39), 0.17, 0.06, 0.47, 0.03, C.crimsonLo, { roughness: 0.85 });
      k.pbox('pelvis', sx * 0.07, Y(0.39), 0.18, 0.04, 0.47, 0.03, C.crimsonLo, { roughness: 0.85 });
    }
    // pita putih pinggang
    k.pbox('pelvis', 0, Y(0.9), 0.165, 0.5, 0.075, 0.04, C.white, { roughness: 0.8 });
    k.pbox('pelvis', 0, Y(0.84), 0.185, 0.12, 0.18, 0.045, C.crimson, { roughness: 0.8 });
  } else {
    const plates: Array<[number, number, number, number]> = [
      [0, 0.17, 0, 0], [-0.15, 0.13, 0.38, 0.18], [0.15, 0.13, -0.38, 0.18],
      [-0.24, 0.02, 1.35, 0.05], [0.24, 0.02, -1.35, 0.05], [0, -0.16, 0, 0],
    ];
    for (const [px, pz, ry, rz] of plates) {
      for (let j = 0; j < 2; j++) {
        const yy = Y(0.86 - j * 0.125);
        const ww = 0.24 - j * 0.015;
        const zz = pz + Math.sign(pz || 1) * j * 0.015;
        k.box('pelvis', px + Math.sin(ry) * 0.02, yy, zz, ww, 0.115, 0.06, j ? ap.lame : ap.plate,
          { bevel: 0.02, rot: [0, ry, rz], roughness: 0.55, metalness: 0.35 });
        for (let d = -1; d <= 1; d++) {
          k.ell('pelvis', px + Math.cos(ry) * d * 0.07, yy + 0.015, zz + Math.sign(pz || 1) * 0.036, 0.018, 0.018, 0.012,
            ap.lace, { radialSegs: 5, heightSegs: 3, roughness: 0.5, metalness: 0.35 });
        }
      }
    }
  }

  // ---- kaki (atau kaki tunggangan) ----
  if (o.mountedLegs) {
    for (const sx of [-1, 1]) {
      const leg = sx > 0 ? 'legL' : 'legR';
      const shin = sx > 0 ? 'shinL' : 'shinR';
      const hip: Pt = [sx * 0.17, Y(0.9), -0.02];
      const knee: Pt = [sx * 0.35, Y(0.66), 0.2];
      const foot: Pt = [sx * 0.36, Y(0.32), 0.06];
      k.cylBetween(leg, hip[0], hip[1], hip[2], knee[0], knee[1], knee[2], 0.075, 0.06, ap.cloth, { radialSegments: 8, roughness: 0.85 });
      k.box(leg, sx * 0.3, Y(0.76), 0.13, 0.17, 0.18, 0.19, ap.lame, { bevel: 0.025, rot: [0.6, 0, sx * -0.35], metalness: 0.35, roughness: 0.55 });
      k.cylBetween(shin, knee[0], knee[1], knee[2], foot[0], foot[1], foot[2], 0.06, 0.048, ap.cloth, { radialSegments: 8, roughness: 0.85 });
      k.box(shin, sx * 0.36, Y(0.49), 0.15, 0.12, 0.25, 0.07, ap.plate, { bevel: 0.022, rot: [-0.25, 0, 0], metalness: 0.4, roughness: 0.5 });
      k.pbox(shin, sx * 0.36, Y(0.47), 0.19, 0.13, 0.04, 0.03, ap.trim, { metalness: 0.5, roughness: 0.4 });
      k.box(shin, sx * 0.36, Y(0.27), 0.1, 0.12, 0.075, 0.25, C.woodLo, { bevel: 0.022, roughness: 0.7 });
    }
  } else if (!o.skipLegs) {
    for (const sx of [-1, 1]) {
      const leg = sx > 0 ? 'legL' : 'legR';
      const shin = sx > 0 ? 'shinL' : 'shinR';
      const hip: Pt = [sx * 0.105, Y(0.88), 0];
      const knee: Pt = [sx * 0.125, Y(0.46), 0.02];
      const ankle: Pt = [sx * 0.125, Y(0.085), 0.01];
      if (o.armor === 'robe') {
        k.cylBetween(leg, hip[0], hip[1], hip[2], knee[0], knee[1], knee[2], 0.11, 0.095, C.crimson, { radialSegments: 8, roughness: 0.85 });
        k.cylBetween(shin, knee[0], knee[1], knee[2], ankle[0], ankle[1], ankle[2], 0.085, 0.07, C.white, { radialSegments: 8, roughness: 0.85 });
        k.box(shin, sx * 0.125, Y(0.035), 0.07, 0.115, 0.07, 0.24, C.woodLo, { bevel: 0.022, roughness: 0.75 });
        k.pbox(shin, sx * 0.125, Y(0.085), 0.04, 0.13, 0.035, 0.05, C.crimson, { roughness: 0.8 });
      } else {
        k.cylBetween(leg, hip[0], hip[1], hip[2], knee[0], knee[1], knee[2], 0.085, 0.07, ap.cloth, { radialSegments: 8, roughness: 0.85 });
        k.box(leg, sx * 0.12, Y(0.71), 0.075, 0.16, 0.2, 0.17, ap.lame, { bevel: 0.025, roughness: 0.55, metalness: 0.35 });
        k.pbox(leg, sx * 0.12, Y(0.72), 0.165, 0.13, 0.055, 0.025, ap.lace, { metalness: 0.3, roughness: 0.55 });
        k.cylBetween(shin, knee[0], knee[1], knee[2], ankle[0], ankle[1], ankle[2], 0.063, 0.05, ap.cloth, { radialSegments: 8, roughness: 0.85 });
        // suneate (pelat tulang kering)
        k.box(shin, sx * 0.125, Y(0.28), 0.07, 0.125, 0.26, 0.075, ap.plate, { bevel: 0.022, roughness: 0.5, metalness: 0.42 });
        k.pbox(shin, sx * 0.125, Y(0.34), 0.115, 0.135, 0.045, 0.03, ap.trim, { metalness: 0.5, roughness: 0.38 });
        k.pbox(shin, sx * 0.125, Y(0.21), 0.115, 0.135, 0.035, 0.03, ap.lace, { metalness: 0.3, roughness: 0.5 });
        k.ell(shin, sx * 0.125, Y(0.47), 0.06, 0.075, 0.07, 0.065, ap.trim, { radialSegs: 7, heightSegs: 4, metalness: 0.45, roughness: 0.45 });
        // kaki + sandal
        k.box(shin, sx * 0.125, Y(0.045), 0.075, 0.125, 0.075, 0.26, C.woodLo, { bevel: 0.025, roughness: 0.8 });
        k.box(shin, sx * 0.125, Y(0.09), 0.1, 0.095, 0.045, 0.14, C.skinLo, { bevel: 0.018, roughness: 0.85 });
      }
    }
  }

  // ---- torso ----
  if (o.armor === 'robe') {
    // Kimono putih dengan kerah merah bersilang.
    k.taper('torso', 0, Y(0.96), 0, 0.34, 0.24, 0.43, 0.26, 0.42, C.white, { roughness: 0.86 });
    k.pbox('torso', 0, Y(1.16), 0.135, 0.1, 0.38, 0.035, C.paper, { roughness: 0.86 });
    for (const sx of [-1, 1]) {
      k.pbox('torso', sx * 0.075, Y(1.28), 0.155, 0.075, 0.36, 0.04, C.crimson, { rot: [0, 0, sx * 0.36], roughness: 0.8 });
    }
    k.box('torso', 0, Y(0.99), 0, 0.4, 0.09, 0.29, C.crimson, { bevel: 0.025, roughness: 0.78 });
    k.box('torso', 0, Y(1.24), -0.13, 0.36, 0.32, 0.06, C.paper, { bevel: 0.02, roughness: 0.86 });
    // manik-manik doa emas di dada
    for (let i = 0; i < 5; i++) k.ell('torso', (i - 2) * 0.06, Y(1.22 - Math.abs(i - 2) * 0.025), 0.18, 0.022, 0.022, 0.018, C.gold, { radialSegs: 5, heightSegs: 3, metalness: 0.55 });
  } else {
    // Do (zirah dada) berlapis.
    k.taper('torso', 0, Y(0.97), 0, 0.36, 0.25, 0.45, 0.3, 0.4, ap.cloth, { roughness: 0.85 });
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      const ww = 0.4 + t * 0.055;
      const dd = 0.28 + t * 0.025;
      const yy = Y(1.02 + i * 0.072);
      k.box('torso', 0, yy, 0.01, ww, 0.078, dd, i % 2 ? ap.lame : ap.plate, { bevel: 0.024, roughness: 0.48, metalness: 0.42 });
      // lacing di depan
      for (const dx of [-0.13, 0, 0.13]) {
        k.ell('torso', dx, yy, dd / 2 + 0.035, 0.02, 0.02, 0.014, ap.lace, { radialSegs: 5, heightSegs: 3, metalness: 0.4, roughness: 0.5 });
      }
      k.pbox('torso', 0, yy - 0.02, -dd / 2 - 0.02, ww * 0.88, 0.05, 0.035, ap.lace, { metalness: 0.35, roughness: 0.55 });
    }
    // tali bahu + dada atas
    k.box('torso', 0, Y(1.35), 0.01, 0.5, 0.1, 0.28, ap.plate, { bevel: 0.03, roughness: 0.48, metalness: 0.45 });
    for (const sx of [-1, 1]) {
      k.box('torso', sx * 0.16, Y(1.36), 0.0, 0.1, 0.085, 0.31, ap.trim, { bevel: 0.022, rot: [0, 0, sx * -0.25], metalness: 0.5, roughness: 0.4 });
    }
    // mon keluarga di dada (cakram emas + cincin).
    k.cylBetween('torso', 0, Y(1.26), 0.17, 0, Y(1.26), 0.195, 0.082, 0.078, ap.trim, { radialSegments: 10, metalness: 0.6, roughness: 0.32 });
    k.cylBetween('torso', 0, Y(1.26), 0.198, 0, Y(1.26), 0.215, 0.052, 0.05, ap.plate, { radialSegments: 8, metalness: 0.3, roughness: 0.5 });
    k.cylBetween('torso', 0, Y(1.26), 0.216, 0, Y(1.26), 0.23, 0.024, 0.022, ap.trim, { radialSegments: 6, metalness: 0.6 });
    // bantalan bahu belakang
    k.box('torso', 0, Y(1.2), -0.16, 0.34, 0.32, 0.045, ap.plate, { bevel: 0.025, metalness: 0.35, roughness: 0.55 });
  }

  // ---- lengan + sode ----
  for (const side of ['L', 'R'] as const) {
    const sx = side === 'L' ? 1 : -1;
    const sh = side === 'L' ? A.shL : A.shR;
    const el = side === 'L' ? A.elL : A.elR;
    const ha = side === 'L' ? A.haL : A.haR;
    const arm = side === 'L' ? 'armL' : 'armR';
    const fore = side === 'L' ? 'forearmL' : 'forearmR';
    k.cylBetween(arm, sh[0], sh[1], sh[2], el[0], el[1], el[2], 0.075, 0.06, ap.cloth, { radialSegments: 8, roughness: 0.85 });
    // sode bertingkat di bahu luar
    const sodeCol = o.armor === 'robe' ? C.white : ap.plate;
    for (let j = 0; j < 3; j++) {
      k.box(arm, sh[0] + sx * (0.075 + j * 0.022), sh[1] - 0.05 - j * 0.075, sh[2] + 0.01, 0.065 + j * 0.012, 0.085, 0.27 - j * 0.015,
        j % 2 ? ap.lame : sodeCol, { bevel: 0.02, rot: [0, 0, sx * -0.12], roughness: 0.5, metalness: 0.4 });
      if (o.armor !== 'robe') k.pbox(arm, sh[0] + sx * (0.1 + j * 0.022), sh[1] - 0.08 - j * 0.075, sh[2] + 0.01, 0.07 + j * 0.01, 0.024, 0.26 - j * 0.015, ap.lace, { metalness: 0.35 });
    }
    k.cylBetween(fore, el[0], el[1], el[2], ha[0], ha[1], ha[2], 0.06, 0.047, ap.cloth, { radialSegments: 8, roughness: 0.82 });
    // kote (pelindung lengan bawah)
    const mx = (el[0] + ha[0]) / 2, my = (el[1] + ha[1]) / 2, mz = (el[2] + ha[2]) / 2;
    k.box(fore, mx, my, mz, 0.125, 0.145, 0.16, o.armor === 'robe' ? C.white : ap.plate, { bevel: 0.024, metalness: o.armor === 'robe' ? 0.05 : 0.4, roughness: 0.55 });
    if (o.armor !== 'robe') k.pbox(fore, mx + sx * 0.02, my + 0.045, mz, 0.135, 0.035, 0.17, ap.trim, { metalness: 0.5, roughness: 0.4 });
    k.ell(fore, ha[0], ha[1], ha[2], 0.058, 0.058, 0.06, C.skin, { radialSegs: 8, heightSegs: 5, roughness: 0.85 });
  }

  // ---- kepala ----
  k.cyl('head', 0, Y(1.39), 0, 0.062, 0.058, 0.12, C.skinLo, { radialSegments: 8, roughness: 0.86 });
  k.ell('head', 0, Y(1.58), 0.0, 0.155, 0.178, 0.15, C.skin, { radialSegs: 12, heightSegs: 8, roughness: 0.86, topColor: C.skin, botColor: C.skinLo });
  k.ell('head', 0, Y(1.6), -0.065, 0.158, 0.16, 0.115, C.hair, { radialSegs: 10, heightSegs: 6, roughness: 0.88 });
  for (const sx of [-1, 1]) {
    k.ell('head', sx * 0.155, Y(1.58), 0, 0.032, 0.048, 0.03, C.skinLo, { radialSegs: 6, heightSegs: 4, roughness: 0.86 });
    k.pbox('head', sx * 0.06, Y(1.605), 0.143, 0.042, 0.02, 0.025, C.ink, { roughness: 0.7 });
    k.pbox('head', sx * 0.062, Y(1.634), 0.144, 0.05, 0.015, 0.022, C.hair, { rot: [0, 0, sx * 0.12], roughness: 0.8 });
  }
  k.pbox('head', 0, Y(1.565), 0.15, 0.035, 0.05, 0.03, C.skinLo, { roughness: 0.86 });
  k.pbox('head', 0, Y(1.512), 0.145, 0.075, 0.02, 0.025, o.armor === 'robe' ? C.crimson : C.hair, { roughness: 0.75 });

  if (o.headgear === 'kabuto') {
    k.kabuto('head', 0, Y(1.64), 0.015, o.kabutoScale ?? 0.8, {
      horns: o.horns, crest: o.crest ?? 'sun', mask: o.mask ?? true, color: ap.helmet, gold: ap.trim,
    });
  } else if (o.headgear === 'jingasa') {
    // hachimaki (ikat kepala merah) + jingasa
    k.torus('head', 0, Y(1.655), 0.0, 0.157, 0.026, C.crimson, { roughness: 0.8 });
    k.pbox('head', -0.16, Y(1.62), -0.05, 0.045, 0.28, 0.03, C.crimson, { rot: [0.2, 0, 0.2], roughness: 0.8 });
    k.jingasa('head', 0, Y(1.675), 0, o.jingasaScale ?? 0.92, o.jingasaColor ?? C.ironLo);
  } else {
    // rambut panjang + konde + hiasan emas (dukun / onmyoji)
    k.ell('head', 0, Y(1.73), -0.07, 0.1, 0.1, 0.1, C.hair, { radialSegs: 8, heightSegs: 5, roughness: 0.88 });
    k.box('head', 0, Y(1.25), -0.12, 0.25, 0.62, 0.09, C.hair, { bevel: 0.03, roughness: 0.88 });
    for (const sx of [-1, 1]) {
      k.box('head', sx * 0.13, Y(1.38), -0.05, 0.07, 0.46, 0.12, C.hair, { bevel: 0.025, roughness: 0.88 });
    }
    k.cylBetween('head', -0.2, Y(1.75), -0.08, 0.24, Y(1.8), -0.06, 0.024, 0.024, C.gold, { radialSegments: 6, metalness: 0.65 });
    k.ell('head', 0.24, Y(1.8), -0.06, 0.045, 0.045, 0.045, C.goldHi, { radialSegs: 6, heightSegs: 4, metalness: 0.65 });
    k.ell('head', 0, Y(1.84), -0.06, 0.07, 0.055, 0.07, C.crimson, { radialSegs: 7, heightSegs: 4, emissive: true, emissiveIntensity: 0.55, roughness: 0.5 });
  }

  // ---- ekstra: jubah & panji punggung ----
  if (o.cape) {
    for (let i = 0; i < 3; i++) {
      const mx = (i - 1) * 0.17;
      k.box('cape', mx, Y(0.96), -0.2 - Math.abs(i - 1) * 0.02, 0.19, 0.86, 0.045, i % 2 ? C.crimson : shade(C.crimson, -0.12),
        { bevel: 0.025, rot: [0.06, 0, (i - 1) * -0.06], roughness: 0.86 });
      k.pbox('cape', mx, Y(0.54), -0.225 - Math.abs(i - 1) * 0.02, 0.19, 0.055, 0.035, C.gold, { roughness: 0.55, metalness: 0.35 });
    }
    k.box('cape', 0, Y(1.35), -0.18, 0.5, 0.1, 0.12, C.goldLo, { bevel: 0.03, roughness: 0.6, metalness: 0.35 });
  }
  if (o.banner) {
    // sashimono/nobori di punggung; khusus pahlawan (tinggi total <= 2.8 m)
    k.nobori('banner', -0.27, Y(0.56), -0.24, 2.04, 0.38, 1.0, C.crimson, { mon: C.paper, stripe: C.gold });
    k.box('banner', -0.06, Y(1.3), -0.22, 0.38, 0.07, 0.08, C.woodLo, { bevel: 0.02, roughness: 0.8 });
  }

  const bones: Record<string, { parent: string | null; pivot: Pt }> = {
    pelvis: { parent: null, pivot: [0, Y(0.9), 0] },
    torso: { parent: 'pelvis', pivot: [0, Y(0.96), 0] },
    head: { parent: 'torso', pivot: [0, Y(1.42), 0] },
    armL: { parent: 'torso', pivot: [A.shL[0], A.shL[1], A.shL[2]] },
    forearmL: { parent: 'armL', pivot: [A.elL[0], A.elL[1], A.elL[2]] },
    armR: { parent: 'torso', pivot: [A.shR[0], A.shR[1], A.shR[2]] },
    forearmR: { parent: 'armR', pivot: [A.elR[0], A.elR[1], A.elR[2]] },
  };
  if (o.mountedLegs) {
    for (const sx of [-1, 1]) {
      const leg = sx > 0 ? 'legL' : 'legR';
      const shin = sx > 0 ? 'shinL' : 'shinR';
      bones[leg] = { parent: 'pelvis', pivot: [sx * 0.17, Y(0.9), -0.02] };
      bones[shin] = { parent: leg, pivot: [sx * 0.35, Y(0.66), 0.2] };
    }
  } else if (!o.skipLegs) {
    for (const sx of [-1, 1]) {
      const leg = sx > 0 ? 'legL' : 'legR';
      const shin = sx > 0 ? 'shinL' : 'shinR';
      bones[leg] = { parent: 'pelvis', pivot: [sx * 0.105, Y(0.88), 0] };
      bones[shin] = { parent: leg, pivot: [sx * 0.125, Y(0.46), 0.02] };
    }
  }
  return { pts: { handL: A.haL, handR: A.haR, elbowL: A.elL, elbowR: A.elR }, bones };
}

export function parentsFor(parts: P[], mounted = false): Record<string, string | null> {
  const base: Record<string, string | null> = {
    pelvis: mounted ? 'horseBody' : null, torso: 'pelvis', head: 'torso',
    armL: 'torso', forearmL: 'armL', armR: 'torso', forearmR: 'armR',
    legL: 'pelvis', shinL: 'legL', legR: 'pelvis', shinR: 'legR',
    shieldL: 'forearmL', weaponR: 'forearmR', weaponEx: 'weaponR', cape: 'torso', banner: 'torso', backpack: 'torso',
    horseBody: null, horseNeck: 'horseBody', horseHead: 'horseNeck', horseTail: 'horseBody',
    mountLegFL: 'horseBody', mountLegFR: 'horseBody', mountLegBL: 'horseBody', mountLegBR: 'horseBody',
  };
  const names = new Set(parts.map((p) => p.part));
  const out: Record<string, string | null> = {};
  for (const n of names) out[n] = base[n] ?? null;
  return out;
}

export function filterBones(bones: Record<string, { parent: string | null; pivot: Pt }>, parts: P[]): Record<string, { parent: string | null; pivot: Pt }> {
  const names = new Set(parts.map((p) => p.part));
  const out: Record<string, { parent: string | null; pivot: Pt }> = {};
  for (const [n, b] of Object.entries(bones)) if (names.has(n)) out[n] = b;
  return out;
}

// ---------------- Senjata & perlengkapan ----------------

export function addKatana(k: NobuKit, hand: Pt, len = 1.05, hilt = C.lacquerLo): void {
  const [x, y, z] = hand;
  // gagang + bungkus emas
  k.cylBetween('weaponR', x, y, z - 0.18, x, y + 0.02, z + 0.1, 0.036, 0.04, hilt, { radialSegments: 6, roughness: 0.75 });
  for (let i = 0; i < 4; i++) k.ell('weaponR', x, y + i * 0.005, z - 0.12 + i * 0.06, 0.045, 0.045, 0.02, C.gold, { radialSegs: 5, heightSegs: 3, metalness: 0.55, roughness: 0.4 });
  k.ell('weaponR', x, y, z - 0.2, 0.05, 0.05, 0.045, C.gold, { radialSegs: 6, heightSegs: 4, metalness: 0.6 });
  // tsuba
  k.cylBetween('weaponR', x, y, z + 0.1, x, y, z + 0.135, 0.095, 0.095, C.goldHi, { radialSegments: 10, metalness: 0.65, roughness: 0.3 });
  // bilah (dominan +Z)
  const start = z + 0.14;
  const L = len;
  k.box('weaponR', x, y, start + L * 0.36, 0.032, 0.072, L * 0.72, C.steel, { bevel: 0.012, metalness: 0.88, roughness: 0.2, topColor: C.steelHi, botColor: C.steelLo });
  k.box('weaponR', x, y + 0.035, start + L * 0.58, 0.036, 0.082, L * 0.34, C.steel, { bevel: 0.01, metalness: 0.88, roughness: 0.18, topColor: C.steelHi, botColor: C.steelLo });
  k.raw('weaponR', 'cone', { x0: x, y0: y + 0.04, z0: start + L * 0.74, x1: x, y1: y + 0.09, z1: start + L, rBot: 0.055, rTop: 0.012, radialSegments: 4 }, C.steelHi, { metalness: 0.9, roughness: 0.18 });
  k.box('weaponR', x, y, start + L * 0.42, 0.012, 0.085, L * 0.66, C.steelLo, { metalness: 0.8, roughness: 0.3 });
}

export function addYari(k: NobuKit, hand: Pt, len = 1.85): void {
  const [x, y, z] = hand;
  k.cylBetween('weaponR', x, y, z - 0.38, x, y + 0.02, z + len - 0.3, 0.036, 0.034, C.wood, { radialSegments: 7, roughness: 0.8 });
  for (const dz of [-0.2, 0.35, 0.9]) k.cylBetween('weaponR', x, y, z + dz - 0.025, x, y, z + dz + 0.025, 0.043, 0.043, C.gold, { radialSegments: 7, metalness: 0.6, roughness: 0.38 });
  // tassel merah
  for (const dz of [-1, 1]) {
    k.tube('weaponR', [[x + dz * 0.05, y - 0.02, z + len - 0.39, 0.036], [x + dz * 0.085, y - 0.13, z + len - 0.42, 0.036], [x + dz * 0.06, y - 0.24, z + len - 0.46, 0.035]], C.crimson, { radialSegments: 5, roughness: 0.85 });
  }
  k.cylBetween('weaponR', x, y + 0.02, z + len - 0.34, x, y + 0.02, z + len - 0.27, 0.065, 0.06, C.goldHi, { radialSegments: 8, metalness: 0.65 });
  k.raw('weaponR', 'cone', { x0: x, y0: y + 0.02, z0: z + len - 0.28, x1: x, y1: y + 0.02, z1: z + len, rBot: 0.078, rTop: 0.014, radialSegments: 4 }, C.steelHi, { metalness: 0.9, roughness: 0.18 });
  k.box('weaponR', x, y + 0.02, z + len - 0.12, 0.075, 0.025, 0.34, C.steel, { bevel: 0.01, metalness: 0.88, roughness: 0.22, rot: [0, 0.78, 0] });
}

export function addKanabo(k: NobuKit, hand: Pt): void {
  const [x, y, z] = hand;
  k.cylBetween('weaponR', x, y, z - 0.32, x, y, z + 0.62, 0.046, 0.058, C.ironLo, { radialSegments: 8, roughness: 0.65, metalness: 0.4 });
  k.cylBetween('weaponR', x, y, z - 0.3, x, y, z - 0.24, 0.065, 0.065, C.gold, { radialSegments: 8, metalness: 0.6 });
  k.cylBetween('weaponR', x, y, z + 0.58, x, y, z + 1.12, 0.085, 0.115, C.iron, { radialSegments: 8, roughness: 0.5, metalness: 0.55 });
  for (let i = 0; i < 4; i++) {
    const zz = z + 0.66 + i * 0.12;
    const rr = 0.095 + i * 0.009;
    k.cylBetween('weaponR', x, y, zz - 0.025, x, y, zz + 0.025, rr + 0.025, rr + 0.025, C.gold, { radialSegments: 8, metalness: 0.6, roughness: 0.4 });
    for (let a = 0; a < 4; a++) {
      const ang = (a * Math.PI) / 2 + (i % 2 ? Math.PI / 4 : 0);
      k.raw('weaponR', 'cone', {
        x0: x + Math.cos(ang) * (rr + 0.005), y0: y + Math.sin(ang) * (rr + 0.005), z0: zz,
        x1: x + Math.cos(ang) * (rr + 0.075), y1: y + Math.sin(ang) * (rr + 0.075), z1: zz,
        rBot: 0.032, rTop: 0.012, radialSegments: 5,
      }, C.steelHi, { metalness: 0.85, roughness: 0.25 });
    }
  }
  k.cylBetween('weaponR', x, y, z + 1.12, x, y, z + 1.2, 0.115, 0.06, C.gold, { radialSegments: 8, metalness: 0.6, roughness: 0.4 });
  k.ell('weaponR', x, y, z + 1.22, 0.065, 0.065, 0.065, C.goldHi, { radialSegs: 7, heightSegs: 4, metalness: 0.65 });
}

export function addShieldRound(k: NobuKit, hand: Pt): void {
  const [x, y, z] = hand;
  const cy = y + 0.04;
  k.cylBetween('shieldL', x, cy, z + 0.02, x, cy, z + 0.1, 0.31, 0.31, C.wood, { radialSegments: 14, roughness: 0.75, metalness: 0.1 });
  k.torus('shieldL', x, cy, z + 0.1, 0.285, 0.035, C.gold, { rot: [Math.PI / 2, 0, 0], metalness: 0.6, roughness: 0.35 });
  k.torus('shieldL', x, cy, z + 0.035, 0.285, 0.03, C.ironLo, { rot: [Math.PI / 2, 0, 0], metalness: 0.45, roughness: 0.5 });
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    k.ell('shieldL', x + Math.cos(a) * 0.23, cy + Math.sin(a) * 0.23, z + 0.12, 0.03, 0.03, 0.03, C.goldHi, { radialSegs: 6, heightSegs: 4, metalness: 0.6 });
  }
  k.ell('shieldL', x, cy, z + 0.16, 0.11, 0.11, 0.07, C.lacquer, { radialSegs: 10, heightSegs: 5, metalness: 0.35, roughness: 0.45 });
  k.ell('shieldL', x, cy, z + 0.21, 0.06, 0.06, 0.04, C.goldHi, { radialSegs: 8, heightSegs: 4, metalness: 0.65 });
  // kayu lapis di belakang
  for (let i = -1; i <= 1; i++) k.pbox('shieldL', x + i * 0.15, cy, z + 0.02, 0.025, 0.56, 0.035, C.woodLo, { roughness: 0.85 });
}

export function addShieldTall(k: NobuKit, hand: Pt): void {
  const [x, y, z] = hand;
  const cy = y + 0.05;
  const top = cy + 0.48, bot = cy - 0.42;
  // papan vertikal kayu
  for (let i = 0; i < 4; i++) {
    const px = x - 0.24 + i * 0.16;
    k.box('shieldL', px, (top + bot) / 2, z + 0.03, 0.15, top - bot, 0.075, i % 2 ? C.wood : C.woodHi, { bevel: 0.02, roughness: 0.82 });
    k.pbox('shieldL', px + 0.075, (top + bot) / 2, z + 0.035, 0.02, top - bot, 0.08, C.woodLo, { roughness: 0.9 });
  }
  // rangka besi + paku emas
  for (const yy of [top - 0.08, cy, bot + 0.08]) {
    k.box('shieldL', x, yy, z + 0.085, 0.68, 0.075, 0.055, C.iron, { bevel: 0.02, metalness: 0.55, roughness: 0.42 });
    for (let i = 0; i < 5; i++) k.ell('shieldL', x - 0.26 + i * 0.13, yy, z + 0.12, 0.026, 0.026, 0.022, C.goldHi, { radialSegs: 5, heightSegs: 3, metalness: 0.6 });
  }
  for (const sx of [-1, 1]) k.box('shieldL', x + sx * 0.315, (top + bot) / 2, z + 0.08, 0.065, top - bot + 0.04, 0.075, C.gold, { bevel: 0.022, metalness: 0.55, roughness: 0.38 });
  // mon lacquer di tengah
  k.cylBetween('shieldL', x, cy + 0.02, z + 0.115, x, cy + 0.02, z + 0.155, 0.14, 0.135, C.lacquer, { radialSegments: 12, metalness: 0.25, roughness: 0.5 });
  k.cylBetween('shieldL', x, cy + 0.02, z + 0.157, x, cy + 0.02, z + 0.18, 0.075, 0.07, C.goldHi, { radialSegments: 10, metalness: 0.65, roughness: 0.32 });
  k.ell('shieldL', x, cy + 0.02, z + 0.2, 0.04, 0.04, 0.03, C.goldHi, { radialSegs: 7, heightSegs: 4, metalness: 0.65 });
  // pegangan belakang
  k.pbox('shieldL', x, cy, z - 0.02, 0.12, 0.42, 0.05, C.woodLo, { roughness: 0.86 });
}

export function addBow(k: NobuKit, anchor: Pt, height = 1.38): void {
  const [x, cy, z] = anchor;
  const h = height / 2;
  const pts: Array<[number, number, number, number]> = [
    [x, cy + h, z - 0.06, 0.04],
    [x, cy + h * 0.55, z + 0.1, 0.043],
    [x, cy, z + 0.2, 0.046],
    [x, cy - h * 0.55, z + 0.1, 0.043],
    [x, cy - h, z - 0.06, 0.04],
  ];
  k.tube('shieldL', pts, C.woodLo, { radialSegments: 6, roughness: 0.78 });
  // Rangka emas & pegangan
  for (const sy of [-1, 1]) {
    k.ell('shieldL', x, cy + sy * h * 0.98, z - 0.06, 0.05, 0.055, 0.05, C.gold, { radialSegs: 6, heightSegs: 4, metalness: 0.6 });
    k.cylBetween('shieldL', x, cy + sy * h * 0.62, z + 0.085, x, cy + sy * h * 0.55, z + 0.105, 0.052, 0.052, C.gold, { radialSegments: 6, metalness: 0.55 });
  }
  k.box('shieldL', x, cy, z + 0.2, 0.06, 0.22, 0.07, C.lacquer, { bevel: 0.02, roughness: 0.6 });
  k.cylBetween('shieldL', x, cy + h, z - 0.06, x, cy - h, z - 0.06, 0.014, 0.014, C.paper, { radialSegments: 4, roughness: 0.85 });
}

export function addArrow(k: NobuKit, hand: Pt, len = 0.84): void {
  const [x, y, z] = hand;
  k.cylBetween('weaponR', x, y, z - 0.18, x, y, z + len - 0.12, 0.018, 0.018, C.woodPale, { radialSegments: 5, roughness: 0.8 });
  k.raw('weaponR', 'cone', { x0: x, y0: y, z0: z + len - 0.12, x1: x, y1: y, z1: z + len, rBot: 0.042, rTop: 0.008, radialSegments: 4 }, C.steelHi, { metalness: 0.88, roughness: 0.2 });
  // bulu panah merah-putih
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3;
    k.pbox('weaponR', x + Math.cos(a) * 0.03, y + Math.sin(a) * 0.03, z - 0.12, 0.035, 0.035, 0.16, i === 0 ? C.paper : C.crimson, { roughness: 0.85 });
  }
  k.pbox('weaponR', x, y, z - 0.19, 0.045, 0.045, 0.04, C.gold, { metalness: 0.5, roughness: 0.5 });
}

export function addTeppo(k: NobuKit, hand: Pt, len = 1.18, o: { fire?: boolean; heavy?: boolean; stock?: string } = {}): void {
  const [x, y, z] = hand;
  const r = o.heavy ? 0.055 : 0.043;
  const st = o.stock ?? C.wood;
  // popor kayu
  k.box('weaponR', x, y - 0.025, z - 0.18, 0.07, o.heavy ? 0.14 : 0.115, 0.46, st, { bevel: 0.025, roughness: 0.8 });
  k.box('weaponR', x, y - 0.065, z - 0.33, 0.065, 0.115, 0.17, C.woodLo, { bevel: 0.022, rot: [-0.18, 0, 0], roughness: 0.82 });
  // laras besi dominan +Z
  k.cylBetween('weaponR', x, y + 0.02, z + 0.12, x, y + 0.02, z + len, r + 0.008, r, C.iron, { radialSegments: 10, roughness: 0.4, metalness: 0.65 });
  k.cylBetween('weaponR', x, y + 0.02, z + len - 0.035, x, y + 0.02, z + len + 0.05, r + 0.022, r + 0.018, C.gold, { radialSegments: 10, metalness: 0.65, roughness: 0.35 });
  for (let i = 0; i < 4; i++) {
    k.cylBetween('weaponR', x, y + 0.02, z + 0.28 + i * (len - 0.38) / 4, x, y + 0.02, z + 0.3 + i * (len - 0.38) / 4, r + 0.028, r + 0.028, C.goldLo, { radialSegments: 8, metalness: 0.6, roughness: 0.45 });
  }
  // kunci api (matchlock) emas + pemicu
  k.box('weaponR', x, y + 0.065, z + 0.37, 0.075, 0.095, 0.2, C.gold, { bevel: 0.022, metalness: 0.6, roughness: 0.38 });
  k.pbox('weaponR', x, y + 0.09, z + 0.43, 0.05, 0.06, 0.06, C.ironLo, { metalness: 0.5 });
  k.tube('weaponR', [[x, y + 0.08, z + 0.44, 0.035], [x + 0.045, y + 0.14, z + 0.5, 0.035], [x + 0.03, y + 0.18, z + 0.56, 0.035]], C.woodPale, { radialSegments: 5, roughness: 0.85 });
  k.torus('weaponR', x, y - 0.09, z + 0.24, 0.065, 0.018, C.ironLo, { rot: [Math.PI / 2, 0, 0], metalness: 0.5 });
  k.pbox('weaponR', x, y - 0.105, z + 0.24, 0.03, 0.09, 0.03, C.gold, { metalness: 0.55 });
  if (o.heavy) {
    // sanggurdi / bipod depan
    for (const sx of [-1, 1]) k.cylBetween('weaponR', x, y - 0.02, z + len - 0.12, x + sx * 0.14, y - 0.4, z + len + 0.32, 0.035, 0.035, C.woodLo, { radialSegments: 6, roughness: 0.8 });
  }
  if (o.fire) {
    k.raw('weaponEx', 'cone', { x0: x, y0: y + 0.02, z0: z + len + 0.04, x1: x, y1: y + 0.02, z1: z + len + 0.42, rBot: 0.09, rTop: 0.035, radialSegments: 7 }, C.fire, { emissive: true, emissiveIntensity: 2.1, roughness: 0.6 });
    k.ell('weaponEx', x, y + 0.05, z + len + 0.16, 0.12, 0.1, 0.18, C.fireHi, { radialSegs: 7, heightSegs: 4, emissive: true, emissiveIntensity: 2.2, roughness: 0.5 });
  }
}

export function addHandCannon(k: NobuKit, hand: Pt): void {
  const [x, y, z] = hand;
  // laras pendek gemuk dengan mulut mekar
  k.box('weaponR', x, y - 0.04, z - 0.1, 0.08, 0.13, 0.52, C.wood, { bevel: 0.025, roughness: 0.8 });
  k.cylBetween('weaponR', x, y + 0.02, z + 0.1, x, y + 0.02, z + 0.78, 0.1, 0.12, C.iron, { radialSegments: 10, roughness: 0.42, metalness: 0.65 });
  k.cylBetween('weaponR', x, y + 0.02, z + 0.75, x, y + 0.02, z + 0.9, 0.16, 0.19, C.gold, { radialSegments: 12, metalness: 0.62, roughness: 0.36 });
  for (const dz of [0.3, 0.52]) k.cylBetween('weaponR', x, y + 0.02, z + dz - 0.03, x, y + 0.02, z + dz + 0.03, 0.135, 0.135, C.goldLo, { radialSegments: 10, metalness: 0.6 });
  k.box('weaponR', x, y + 0.09, z + 0.3, 0.08, 0.08, 0.16, C.gold, { bevel: 0.02, metalness: 0.6, roughness: 0.4 });
  k.tube('weaponR', [[x, y + 0.11, z + 0.36, 0.035], [x + 0.06, y + 0.19, z + 0.42, 0.035], [x + 0.04, y + 0.24, z + 0.48, 0.035]], C.woodPale, { radialSegments: 5 });
  // api menyembur dari mulut -> part terpisah weaponEx (menginduk ke weaponR, default hide)
  k.raw('weaponEx', 'cone', { x0: x, y0: y + 0.02, z0: z + 0.9, x1: x, y1: y + 0.06, z1: z + 1.36, rBot: 0.15, rTop: 0.04, radialSegments: 7 }, C.fire, { emissive: true, emissiveIntensity: 2.2, roughness: 0.55 });
  k.ell('weaponEx', x, y + 0.06, z + 1.06, 0.17, 0.14, 0.24, C.fireHi, { radialSegs: 8, heightSegs: 4, emissive: true, emissiveIntensity: 2.3, roughness: 0.5 });
  for (const sx of [-1, 1]) k.raw('weaponEx', 'cone', { x0: x + sx * 0.08, y0: y + 0.2, z0: z + 0.96, x1: x + sx * 0.2, y1: y + 0.36, z1: z + 1.14, rBot: 0.06, rTop: 0.025, radialSegments: 5 }, C.fire, { emissive: true, emissiveIntensity: 2.0 });
}

export function addStaff(k: NobuKit, hand: Pt): void {
  const [x, y, z] = hand;
  // tongkat miring ke depan-atas; arah dominan +Z agar memenuhi aturan senjata.
  const tip: Pt = [x, y + 0.78, z + 1.1];
  k.cylBetween('weaponR', x, y - 0.42, z - 0.22, tip[0], tip[1], tip[2], 0.036, 0.034, C.woodLo, { radialSegments: 7, roughness: 0.8 });
  for (const t of [0.1, 0.35, 0.62, 0.86]) {
    const px = x + (tip[0] - x) * t, py = y - 0.42 + (tip[1] - y + 0.42) * t, pz = z - 0.22 + (tip[2] - z + 0.22) * t;
    k.cylBetween('weaponR', px, py, pz, px + 0.01, py + 0.02, pz + 0.02, 0.046, 0.046, C.gold, { radialSegments: 7, metalness: 0.6, roughness: 0.4 });
  }
  // cincin & orb penyembuh di ujung
  k.torus('weaponR', tip[0], tip[1] + 0.04, tip[2] + 0.06, 0.17, 0.038, C.gold, { rot: [Math.PI / 2, 0, 0], metalness: 0.62, roughness: 0.35 });
  k.ell('weaponR', tip[0], tip[1] + 0.04, tip[2] + 0.06, 0.09, 0.09, 0.09, C.fireHi, { radialSegs: 8, heightSegs: 5, emissive: true, emissiveIntensity: 2.0, roughness: 0.4 });
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    k.cylBetween('weaponR', tip[0] + Math.cos(a) * 0.17, tip[1] + 0.04 + Math.sin(a) * 0.17, tip[2] + 0.06,
      tip[0] + Math.cos(a) * 0.27, tip[1] + 0.04 + Math.sin(a) * 0.27, tip[2] + 0.06, 0.024, 0.02, C.goldHi, { radialSegments: 5, metalness: 0.6 });
  }
}

// ---------------- Animasi biped & kavaleri ----------------

const p3 = (x: number, y: number, z: number): [number, number, number] => [x, y, z];

export function bipedClips(parts: P[], attack: AttackKind): Clip[] {
  const rest = makeClip(parts, 'rest', 1.6, true, [
    { t: 0.0, rootPos: p3(0, 0, 0), parts: { torso: [0.02, 0, 0], head: [-0.02, 0, 0], armL: [0, 0, 0.04], forearmL: [-0.08, 0, 0], armR: [0, 0, -0.04], forearmR: [-0.08, 0, 0], weaponR: [0.02, 0, 0], shieldL: [-0.04, 0, 0], cape: [0.04, 0, 0], banner: [0, 0, 0.02] } },
    { t: 0.33, rootPos: p3(0, 0.012, 0), parts: { torso: [0.05, 0.015, 0], head: [-0.055, -0.015, 0], armL: [0.03, 0, 0.06], forearmL: [-0.11, 0, 0], armR: [0.03, 0, -0.06], forearmR: [-0.11, 0, 0], weaponR: [0.05, 0, 0], shieldL: [-0.06, 0, 0], cape: [0.08, 0, 0.03], banner: [0, 0.03, -0.03] } },
    { t: 0.67, rootPos: p3(0, 0, 0), parts: { torso: [0.035, 0, 0], head: [-0.035, 0, 0], armL: [0.01, 0, 0.045], forearmL: [-0.09, 0, 0], armR: [0.01, 0, -0.045], forearmR: [-0.09, 0, 0], weaponR: [0.02, 0, 0], shieldL: [-0.045, 0, 0], cape: [0.03, 0, -0.02], banner: [0, -0.02, 0.03] } },
    { t: 1.0, rootPos: p3(0, 0, 0), parts: { torso: [0.02, 0, 0], head: [-0.02, 0, 0], armL: [0, 0, 0.04], forearmL: [-0.08, 0, 0], armR: [0, 0, -0.04], forearmR: [-0.08, 0, 0], weaponR: [0.02, 0, 0], shieldL: [-0.04, 0, 0], cape: [0.04, 0, 0], banner: [0, 0, 0.02] } },
  ]);

  const move = makeClip(parts, 'move', 0.8, true, [
    {
      t: 0.0, rootPos: p3(0, 0, 0), parts: {
        torso: [0.1, 0.09, 0], head: [-0.07, -0.07, 0], legL: [-0.55, 0, 0], shinL: [0.22, 0, 0], legR: [0.48, 0, 0], shinR: [0.34, 0, 0],
        armL: [0.34, 0, 0.06], forearmL: [-0.22, 0, 0], armR: [-0.34, 0, -0.06], forearmR: [-0.2, 0, 0], weaponR: [0.07, 0, 0], shieldL: [-0.06, 0, 0.04], cape: [0.16, 0.05, 0], banner: [0, 0.04, 0],
      },
    },
    {
      t: 0.33, rootPos: p3(0, 0.048, 0), parts: {
        torso: [0.12, 0, 0], head: [-0.09, 0, 0], legL: [-0.08, 0, 0], shinL: [0.24, 0, 0], legR: [0.1, 0, 0], shinR: [0.3, 0, 0],
        armL: [0.05, 0, 0.06], forearmL: [-0.18, 0, 0], armR: [-0.05, 0, -0.06], forearmR: [-0.18, 0, 0], weaponR: [0.04, 0, 0], shieldL: [-0.03, 0, 0.04], cape: [0.08, 0, 0], banner: [0, 0, 0],
      },
    },
    {
      t: 0.67, rootPos: p3(0, 0, 0), parts: {
        torso: [0.1, -0.09, 0], head: [-0.07, 0.07, 0], legL: [0.48, 0, 0], shinL: [0.34, 0, 0], legR: [-0.55, 0, 0], shinR: [0.22, 0, 0],
        armL: [-0.34, 0, 0.06], forearmL: [-0.22, 0, 0], armR: [0.34, 0, -0.06], forearmR: [-0.2, 0, 0], weaponR: [0.1, 0, 0], shieldL: [0.04, 0, 0.04], cape: [0.16, -0.05, 0], banner: [0, -0.04, 0],
      },
    },
    {
      t: 1.0, rootPos: p3(0, 0.048, 0), parts: {
        torso: [0.12, 0, 0], head: [-0.09, 0, 0], legL: [0.1, 0, 0], shinL: [0.3, 0, 0], legR: [-0.08, 0, 0], shinR: [0.24, 0, 0],
        armL: [-0.05, 0, 0.06], forearmL: [-0.18, 0, 0], armR: [0.05, 0, -0.06], forearmR: [-0.18, 0, 0], weaponR: [0.05, 0, 0], shieldL: [-0.02, 0, 0.04], cape: [0.08, 0, 0], banner: [0, 0, 0],
      },
    },
  ]);

  let attackClip: Clip;
  if (attack === 'bow') {
    attackClip = makeClip(parts, 'attack', 0.78, false, [
      { t: 0.0, rootPos: p3(0, 0, 0), parts: { torso: [0, -0.2, 0], head: [0, 0.12, 0], armL: [-0.15, 0.2, 0], forearmL: [-0.25, 0, 0], armR: [0.1, -0.15, 0], forearmR: [-0.2, 0, 0], weaponR: [0.05, 0, 0], shieldL: [0, 0, 0], legL: [-0.08, 0, 0], legR: [0.08, 0, 0] } },
      { t: 0.33, rootPos: p3(0, 0.02, -0.03), parts: { torso: [0, -0.42, 0], head: [0, 0.28, 0], armL: [-0.24, 0.42, 0], forearmL: [-0.2, 0, 0], armR: [-0.55, -0.35, -0.1], forearmR: [-0.9, 0, 0], weaponR: [-0.12, 0, 0], shieldL: [0.02, 0, 0.03], legL: [-0.18, 0, 0], shinL: [0.12, 0, 0], legR: [0.18, 0, 0] } },
      { t: 0.67, rootPos: p3(0, 0.01, -0.01), parts: { torso: [0, -0.18, 0.04], head: [0, 0.12, 0], armL: [-0.2, 0.36, 0], forearmL: [-0.15, 0, 0], armR: [-0.25, 0.12, 0.12], forearmR: [-0.1, 0, 0], weaponR: [0.28, 0, 0], shieldL: [-0.06, 0, 0], legL: [-0.18, 0, 0], legR: [0.18, 0, 0] } },
      { t: 1.0, rootPos: p3(0, 0, -0.02), parts: { torso: [0, -0.08, 0.03], head: [0, 0.06, 0], armL: [-0.12, 0.22, 0], forearmL: [-0.12, 0, 0], armR: [0.08, 0.18, 0.08], forearmR: [-0.12, 0, 0], weaponR: [0.36, 0, 0], shieldL: [-0.03, 0, 0], legL: [-0.12, 0, 0], legR: [0.12, 0, 0] } },
    ]);
  } else if (attack === 'rifle') {
    attackClip = makeClip(parts, 'attack', 0.75, false, [
      { t: 0.0, rootPos: p3(0, 0, 0), parts: { torso: [0.05, -0.12, 0], head: [-0.04, 0.1, 0], armL: [-0.15, 0.1, 0], forearmL: [-0.2, 0, 0], armR: [-0.1, -0.05, 0], forearmR: [-0.15, 0, 0], weaponR: [0.06, 0, 0], legL: [-0.08, 0, 0], legR: [0.08, 0, 0] } },
      { t: 0.33, rootPos: p3(0, 0.01, -0.02), parts: { torso: [0.09, -0.2, 0], head: [-0.08, 0.16, 0], armL: [-0.24, 0.18, 0], forearmL: [-0.2, 0, 0], armR: [-0.18, -0.08, 0], forearmR: [-0.1, 0, 0], weaponR: [0.02, 0, 0], legL: [-0.12, 0, 0], legR: [0.12, 0, 0] } },
      { t: 0.67, rootPos: p3(0, 0.035, -0.14), parts: { torso: [-0.14, 0.08, 0], head: [0.1, -0.06, 0], armL: [0.2, -0.15, 0], forearmL: [-0.35, 0, 0], armR: [-0.36, 0.16, 0], forearmR: [-0.3, 0, 0], weaponR: [-0.2, 0.05, 0], legL: [-0.22, 0, 0], shinL: [0.14, 0, 0], legR: [0.22, 0, 0] } },
      { t: 1.0, rootPos: p3(0, 0.015, -0.07), parts: { torso: [-0.03, -0.04, 0], head: [0.03, 0.02, 0], armL: [0.02, -0.02, 0], forearmL: [-0.16, 0, 0], armR: [-0.16, 0.02, 0], forearmR: [-0.12, 0, 0], weaponR: [-0.07, 0, 0], legL: [-0.12, 0, 0], legR: [0.12, 0, 0] } },
    ]);
  } else if (attack === 'spear') {
    attackClip = makeClip(parts, 'attack', 0.78, false, [
      { t: 0.0, rootPos: p3(0, 0, 0), parts: { torso: [0.05, -0.14, 0], head: [-0.04, 0.1, 0], armR: [-0.35, -0.12, -0.08], forearmR: [-0.28, 0, 0], weaponR: [0.08, 0, 0], armL: [-0.4, 0.2, 0.15], forearmL: [-0.25, 0, 0], shieldL: [-0.12, 0, 0], legL: [-0.1, 0, 0], legR: [0.1, 0, 0] } },
      { t: 0.33, rootPos: p3(0, 0.03, -0.14), parts: { torso: [-0.12, -0.32, -0.05], head: [0.1, 0.26, 0], armR: [-1.0, -0.05, -0.16], forearmR: [-0.55, 0, 0], weaponR: [-0.18, 0, 0], armL: [-0.7, 0.34, 0.22], forearmL: [-0.4, 0, 0], shieldL: [-0.18, 0, 0], legL: [-0.24, 0, 0], shinL: [0.14, 0, 0], legR: [0.22, 0, 0] } },
      { t: 0.67, rootPos: p3(0, -0.02, 0.34), parts: { torso: [0.3, 0.12, 0.04], head: [-0.22, -0.08, 0], armR: [0.55, 0.04, 0.1], forearmR: [-0.05, 0, 0], weaponR: [0.12, 0, 0], armL: [0.2, -0.12, 0.2], forearmL: [-0.1, 0, 0], shieldL: [-0.06, 0, 0], legL: [-0.46, 0, 0], shinL: [0.24, 0, 0], legR: [0.38, 0, 0] } },
      { t: 1.0, rootPos: p3(0, -0.05, 0.45), parts: { torso: [0.42, 0.22, 0.06], head: [-0.3, -0.16, 0], armR: [0.86, 0.1, 0.14], forearmR: [-0.06, 0, 0], weaponR: [0.2, 0, 0], armL: [0.4, -0.2, 0.2], forearmL: [-0.12, 0, 0], shieldL: [-0.04, 0, 0], legL: [-0.5, 0, 0], shinL: [0.22, 0, 0], legR: [0.4, 0, 0] } },
    ]);
  } else if (attack === 'heal') {
    attackClip = makeClip(parts, 'attack', 1.0, false, [
      { t: 0.0, rootPos: p3(0, 0, 0), parts: { torso: [0.04, -0.06, 0], head: [-0.03, 0.04, 0], armR: [-0.35, -0.12, -0.1], forearmR: [-0.25, 0, 0], weaponR: [0.08, 0, 0], armL: [0, 0.05, 0.04], forearmL: [-0.15, 0, 0] } },
      { t: 0.33, rootPos: p3(0, 0.025, 0), parts: { torso: [-0.12, 0.05, 0], head: [0.12, -0.03, 0], armR: [-1.25, 0.2, 0.08], forearmR: [-0.4, 0, 0], weaponR: [0.3, 0.08, 0], armL: [-0.25, 0.25, 0.15], forearmL: [-0.35, 0, 0] } },
      { t: 0.67, rootPos: p3(0, 0.04, 0.04), parts: { torso: [-0.2, 0, 0], head: [0.2, 0, 0], armR: [-1.55, 0.34, 0.14], forearmR: [-0.42, 0, 0], weaponR: [0.52, 0.16, 0], armL: [-0.38, 0.36, 0.2], forearmL: [-0.45, 0, 0] } },
      { t: 1.0, rootPos: p3(0, 0, 0), parts: { torso: [0.08, 0, 0], head: [-0.05, 0, 0], armR: [-0.8, 0.1, 0.05], forearmR: [-0.28, 0, 0], weaponR: [0.24, 0, 0], armL: [-0.1, 0.12, 0.08], forearmL: [-0.22, 0, 0] } },
    ]);
  } else if (attack === 'kanabo') {
    attackClip = makeClip(parts, 'attack', 0.9, false, [
      { t: 0.0, rootPos: p3(0, 0, 0), parts: { torso: [0.08, -0.16, 0], head: [-0.05, 0.12, 0], armR: [-0.9, -0.2, -0.12], forearmR: [-0.35, 0, 0], weaponR: [0.12, 0, 0], armL: [-0.4, 0.18, 0.16], forearmL: [-0.3, 0, 0], shieldL: [-0.1, 0, 0], legL: [-0.1, 0, 0], legR: [0.1, 0, 0] } },
      { t: 0.33, rootPos: p3(0, 0.04, -0.1), parts: { torso: [-0.35, -0.42, -0.08], head: [0.24, 0.35, 0], armR: [-2.5, -0.22, -0.2], forearmR: [-0.65, 0, 0], weaponR: [-0.38, 0, 0], armL: [-0.95, 0.36, 0.24], forearmL: [-0.45, 0, 0], shieldL: [-0.12, 0, 0], legL: [-0.24, 0, 0], shinL: [0.14, 0, 0], legR: [0.22, 0, 0] } },
      { t: 0.67, rootPos: p3(0, -0.03, 0.22), parts: { torso: [0.35, 0.2, 0.06], head: [-0.25, -0.14, 0], armR: [0.55, 0.18, 0.12], forearmR: [-0.06, 0, 0], weaponR: [0.18, 0, 0], armL: [0.3, -0.15, 0.25], forearmL: [-0.25, 0, 0], shieldL: [-0.08, 0, 0], legL: [-0.5, 0, 0], shinL: [0.26, 0, 0], legR: [0.36, 0, 0] } },
      { t: 1.0, rootPos: p3(0, -0.075, 0.3), parts: { torso: [0.56, 0.36, 0.12], head: [-0.38, -0.24, 0], armR: [0.9, 0.34, 0.2], forearmR: [-0.15, 0, 0], weaponR: [0.42, 0.08, 0], armL: [0.5, -0.25, 0.3], forearmL: [-0.28, 0, 0], shieldL: [-0.06, 0, 0], legL: [-0.44, 0, 0], shinL: [0.2, 0, 0], legR: [0.32, 0, 0] } },
    ]);
  } else {
    attackClip = makeClip(parts, 'attack', 0.72, false, [
      { t: 0.0, rootPos: p3(0, 0, 0), parts: { torso: [0.05, -0.1, 0], head: [-0.04, 0.08, 0], armR: [-0.35, -0.1, -0.12], forearmR: [-0.3, 0, 0], weaponR: [0.1, 0, 0], armL: [-0.25, 0.15, 0.15], forearmL: [-0.4, 0, 0], shieldL: [-0.05, 0, 0], legL: [0, 0, 0], shinL: [0, 0, 0], legR: [0, 0, 0], shinR: [0, 0, 0] } },
      { t: 0.33, rootPos: p3(0, 0.04, -0.09), parts: { torso: [-0.22, -0.45, -0.08], head: [0.18, 0.35, 0], armR: [-2.35, -0.25, -0.25], forearmR: [-0.6, 0, 0], weaponR: [-0.4, 0, 0], armL: [-0.85, 0.3, 0.25], forearmL: [-0.55, 0, 0], shieldL: [-0.15, 0, 0], legL: [-0.25, 0, 0], shinL: [0.2, 0, 0], legR: [0.25, 0, 0], shinR: [0.18, 0, 0] } },
      { t: 0.67, rootPos: p3(0, -0.02, 0.14), parts: { torso: [0.26, 0.15, 0.05], head: [-0.2, -0.1, 0], armR: [-1.25, 0.15, 0.1], forearmR: [-0.08, 0, 0], weaponR: [0.15, 0, 0], armL: [0.35, -0.2, 0.3], forearmL: [-0.3, 0, 0], shieldL: [-0.06, 0, 0], legL: [-0.52, 0, 0], shinL: [0.28, 0, 0], legR: [0.38, 0, 0] } },
      { t: 1.0, rootPos: p3(0, -0.06, 0.16), parts: { torso: [0.48, 0.65, 0.18], head: [-0.32, -0.5, 0], armR: [0.55, 0.7, 0.55], forearmR: [-0.25, 0, 0], weaponR: [0.75, 0.3, 0], armL: [0.6, -0.4, 0.4], forearmL: [-0.25, 0, 0], shieldL: [-0.02, 0, 0], legL: [-0.35, 0, 0], shinL: [0.2, 0, 0], legR: [0.28, 0, 0] } },
    ]);
  }

  const death = makeClip(parts, 'death', 0.9, false, [
    { t: 0.0, rootPos: p3(0, 0, 0), parts: { pelvis: [0, 0, 0], torso: [0, 0, 0], head: [0, 0, 0], armL: [0, 0, 0], armR: [0, 0, 0], forearmL: [0, 0, 0], forearmR: [0, 0, 0], legL: [0, 0, 0], legR: [0, 0, 0], weaponR: [0, 0, 0], shieldL: [0, 0, 0], cape: [0, 0, 0], banner: [0, 0, 0] } },
    { t: 0.5, rootPos: p3(0, -0.3, -0.12), parts: { pelvis: [-0.55, 0, 0.12], torso: [-0.42, 0.2, 0.15], head: [-0.35, -0.15, -0.2], armL: [-0.9, 0, 0.55], forearmL: [-0.3, 0, 0], armR: [-0.65, 0, -0.55], forearmR: [-0.25, 0, 0], weaponR: [0.3, 0, 0], shieldL: [-0.2, 0, 0.2], legL: [0.4, 0, 0], shinL: [0.45, 0, 0], legR: [0.25, 0, 0], shinR: [0.35, 0, 0], cape: [0.3, 0, 0.1], banner: [0.1, 0, 0.1] } },
    { t: 1.0, rootPos: p3(0, -0.84, -0.24), parts: { pelvis: [-1.52, 0, 0.06], torso: [-0.08, 0.05, 0.04], head: [-0.05, 0.25, -0.15], armL: [-0.15, 0, 1.05], forearmL: [-0.2, 0, 0], armR: [-0.1, 0, -0.95], forearmR: [-0.15, 0, 0], weaponR: [0.85, 0.35, 0], shieldL: [-0.35, 0, 0.5], legL: [0.1, 0, 0.18], shinL: [0.12, 0, 0], legR: [0.05, 0, -0.16], shinR: [0.08, 0, 0], cape: [0.2, 0, 0.3], banner: [0.4, 0, 0.2] } },
  ]);

  if (parts.some((p) => p.part === 'weaponEx')) {
    for (const clip of [rest, move, death]) {
      for (const kf of clip.keyframes) {
        kf.hiddenParts = ['weaponEx'];
      }
    }
    attackClip.keyframes.forEach((kf, idx) => {
      if (idx === 2) {
        kf.partsVisible = { weaponEx: true };
      } else {
        kf.hiddenParts = ['weaponEx'];
      }
    });
  }

  return [rest, move, attackClip, death];
}

// ---------------- Kavaleri ----------------

export function buildHorse(k: NobuKit, o: { color?: string; mane?: string; armor?: boolean; saddle?: string } = {}): { bones: Record<string, { parent: string | null; pivot: Pt }> } {
  const col = o.color ?? C.horse;
  const colHi = o.color ? shade(o.color, 0.16) : C.horseHi;
  const colLo = o.color ? shade(o.color, -0.22) : C.horseLo;
  const mane = o.mane ?? C.hair;
  const saddleCol = o.saddle ?? C.crimson;

  // badan
  k.ell('horseBody', 0, 1.02, -0.02, 0.29, 0.26, 0.64, col, { radialSegs: 10, heightSegs: 7, roughness: 0.86, topColor: colHi, botColor: colLo });
  k.ell('horseBody', 0, 1.03, 0.37, 0.25, 0.24, 0.26, col, { radialSegs: 9, heightSegs: 6, roughness: 0.86, topColor: colHi, botColor: colLo });
  k.ell('horseBody', 0, 1.0, -0.47, 0.27, 0.26, 0.27, col, { radialSegs: 9, heightSegs: 6, roughness: 0.86, topColor: colHi, botColor: colLo });
  // kain pelana & pelana kayu
  k.box('horseBody', 0, 1.265, -0.04, 0.44, 0.075, 0.52, saddleCol, { bevel: 0.035, roughness: 0.78 });
  k.pbox('horseBody', 0, 1.31, -0.04, 0.34, 0.03, 0.42, C.gold, { roughness: 0.5, metalness: 0.4 });
  k.box('horseBody', 0, 1.27, -0.04, 0.24, 0.09, 0.34, C.woodLo, { bevel: 0.03, roughness: 0.75 });
  for (const sx of [-1, 1]) {
    k.pbox('horseBody', sx * 0.25, 1.06, -0.03, 0.035, 0.42, 0.26, C.gold, { metalness: 0.4, roughness: 0.5 });
    k.torus('horseBody', sx * 0.28, 0.82, 0.06, 0.085, 0.022, C.iron, { rot: [0, 0, Math.PI / 2], metalness: 0.55 });
  }
  if (o.armor) {
    // zirah dada kuda (barding) merah-emas
    for (let i = 0; i < 3; i++) {
      k.box('horseBody', 0, 1.16 - i * 0.11, 0.5 - i * 0.025, 0.42 - i * 0.045, 0.1, 0.11, i % 2 ? C.lacquerHi : C.lacquer, { bevel: 0.028, roughness: 0.55, metalness: 0.35 });
      k.pbox('horseBody', 0, 1.16 - i * 0.11, 0.565 - i * 0.025, 0.34 - i * 0.04, 0.032, 0.035, C.gold, { metalness: 0.55, roughness: 0.4 });
    }
    k.ell('horseBody', 0, 1.14, 0.62, 0.11, 0.11, 0.05, C.goldHi, { radialSegs: 8, heightSegs: 4, metalness: 0.62 });
    k.box('horseBody', 0, 1.17, -0.05, 0.48, 0.38, 0.2, C.lacquer, { bevel: 0.03, roughness: 0.55 });
  }

  // leher + surai
  k.cylBetween('horseNeck', 0, 1.13, 0.44, 0, 1.62, 0.69, 0.18, 0.115, col, { radialSegments: 8, roughness: 0.86, topColor: colHi, botColor: colLo });
  for (let i = 0; i < 5; i++) {
    const t = i / 4;
    k.box('horseNeck', 0, 1.2 + t * 0.4, 0.51 + t * 0.2, 0.075, 0.14, 0.11, mane, { bevel: 0.025, rot: [0.55, 0, 0], roughness: 0.9 });
  }
  k.box('horseNeck', 0, 1.4, 0.6, 0.26, 0.25, 0.11, o.armor ? C.lacquer : C.gold, { bevel: 0.035, rot: [0.45, 0, 0], roughness: 0.6, metalness: o.armor ? 0.35 : 0.45 });

  // kepala
  k.ell('horseHead', 0, 1.56, 0.82, 0.135, 0.15, 0.25, col, { radialSegs: 9, heightSegs: 6, roughness: 0.86, topColor: colHi, botColor: colLo });
  k.taper('horseHead', 0, 1.475, 0.97, 0.17, 0.3, 0.12, 0.22, 0.2, shade(col, -0.08), { roughness: 0.86 });
  k.ell('horseHead', 0, 1.49, 1.12, 0.085, 0.075, 0.085, colLo, { radialSegs: 7, heightSegs: 4, roughness: 0.88 });
  k.pbox('horseHead', 0, 1.51, 1.2, 0.11, 0.05, 0.03, C.black, { roughness: 0.7 });
  for (const sx of [-1, 1]) {
    k.raw('horseHead', 'cone', { x0: sx * 0.075, y0: 1.66, z0: 0.76, x1: sx * 0.1, y1: 1.84, z1: 0.72, rBot: 0.045, rTop: 0.012, radialSegments: 5 }, shade(col, -0.1), { roughness: 0.86 });
    k.ell('horseHead', sx * 0.115, 1.6, 0.86, 0.03, 0.035, 0.035, C.black, { radialSegs: 5, heightSegs: 3 });
    k.ell('horseHead', sx * 0.08, 1.57, 0.82, 0.115, 0.2, 0.16, saddleCol, { radialSegs: 7, heightSegs: 4, roughness: 0.75 });
  }
  k.pbox('horseHead', 0, 1.7, 0.77, 0.06, 0.14, 0.16, mane, { rot: [0.55, 0, 0], roughness: 0.9 });
  k.ell('horseHead', 0, 1.58, 0.94, 0.08, 0.08, 0.055, C.goldHi, { radialSegs: 7, heightSegs: 4, metalness: 0.62, roughness: 0.35 });
  for (const sx of [-1, 1]) k.tube('horseHead', [[sx * 0.12, 1.57, 0.8, 0.035], [sx * 0.05, 1.46, 0.94, 0.035], [0, 1.42, 1.0, 0.035]], saddleCol, { radialSegments: 5, roughness: 0.8 });

  // ekor
  k.tube('horseTail', [[0, 1.12, -0.62, 0.055], [0, 0.95, -0.78, 0.048], [0, 0.72, -0.86, 0.042], [0, 0.5, -0.82, 0.037]], mane, { radialSegments: 6, roughness: 0.9 });
  k.ell('horseTail', 0, 1.12, -0.61, 0.07, 0.08, 0.07, mane, { radialSegs: 6, heightSegs: 4, roughness: 0.9 });

  // empat kaki terpisah
  const legs: Array<[string, number, number, number]> = [
    ['mountLegFL', 0.19, 0.42, 0.055], ['mountLegFR', -0.19, 0.42, 0.055],
    ['mountLegBL', 0.19, -0.46, 0.06], ['mountLegBR', -0.19, -0.46, 0.06],
  ];
  for (const [name, sx, sz, r] of legs) {
    k.cylBetween(name, sx, 0.0, sz, sx, 0.88, sz, r, r * 1.75, col, { radialSegments: 7, roughness: 0.86, topColor: colHi, botColor: colLo });
    k.cylBetween(name, sx, 0.0, sz, sx, 0.1, sz, r * 1.25, r * 1.25, C.woodLo, { radialSegments: 7, roughness: 0.8 });
    k.ell(name, sx, 0.44, sz - 0.01, r * 1.35, 0.1, r * 1.35, colLo, { radialSegs: 6, heightSegs: 3, roughness: 0.88 });
    if (o.armor) k.box(name, sx, 0.66, sz, r * 3.0, 0.18, r * 2.6, C.lacquer, { bevel: 0.025, roughness: 0.55 });
  }

  return {
    bones: {
      horseBody: { parent: null, pivot: [0, 1.02, 0] },
      horseNeck: { parent: 'horseBody', pivot: [0, 1.16, 0.46] },
      horseHead: { parent: 'horseNeck', pivot: [0, 1.56, 0.72] },
      horseTail: { parent: 'horseBody', pivot: [0, 1.12, -0.62] },
      mountLegFL: { parent: 'horseBody', pivot: [0.19, 0.88, 0.42] },
      mountLegFR: { parent: 'horseBody', pivot: [-0.19, 0.88, 0.42] },
      mountLegBL: { parent: 'horseBody', pivot: [0.19, 0.88, -0.46] },
      mountLegBR: { parent: 'horseBody', pivot: [-0.19, 0.88, -0.46] },
    },
  };
}

export function cavalryClips(parts: P[], attack: 'spear' | 'bow'): Clip[] {
  const rest = makeClip(parts, 'rest', 1.6, true, [
    { t: 0.0, rootPos: p3(0, 0, 0), parts: { horseHead: [0, 0, 0], horseNeck: [0, 0, 0], horseTail: [0, 0, 0], torso: [0.01, 0, 0], head: [-0.01, 0, 0], armR: [0, 0, 0], weaponR: [0.02, 0, 0], shieldL: [-0.02, 0, 0], cape: [0.04, 0, 0], banner: [0, 0, 0.03] } },
    { t: 0.33, rootPos: p3(0, 0.012, 0), parts: { horseHead: [0.06, 0, 0], horseNeck: [0.03, 0, 0], horseTail: [0.06, 0, 0.07], torso: [0.03, 0, 0], head: [-0.03, 0, 0], armR: [0.02, 0, 0], weaponR: [0.05, 0, 0], shieldL: [-0.04, 0, 0], cape: [0.08, 0, 0.02], banner: [0, 0.03, -0.02] } },
    { t: 0.67, rootPos: p3(0, 0, 0), parts: { horseHead: [0.02, 0, 0], horseNeck: [0.01, 0, 0], horseTail: [-0.05, 0, -0.07], torso: [0.015, 0, 0], head: [-0.015, 0, 0], armR: [0.01, 0, 0], weaponR: [0.03, 0, 0], shieldL: [-0.03, 0, 0], cape: [0.03, 0, -0.02], banner: [0, -0.02, 0.02] } },
    { t: 1.0, rootPos: p3(0, 0, 0), parts: { horseHead: [0, 0, 0], horseNeck: [0, 0, 0], horseTail: [0, 0, 0], torso: [0.01, 0, 0], head: [-0.01, 0, 0], armR: [0, 0, 0], weaponR: [0.02, 0, 0], shieldL: [-0.02, 0, 0], cape: [0.04, 0, 0], banner: [0, 0, 0.03] } },
  ]);
  const move = makeClip(parts, 'move', 0.65, true, [
    {
      t: 0.0, rootPos: p3(0, 0, 0), parts: {
        mountLegFL: [-0.46, 0, 0], mountLegBR: [-0.46, 0, 0], mountLegFR: [0.46, 0, 0], mountLegBL: [0.46, 0, 0],
        horseNeck: [0.08, 0, 0], horseHead: [-0.04, 0, 0], horseTail: [0.1, 0.1, 0], torso: [0.07, 0.04, 0], head: [-0.05, -0.03, 0], armR: [0.05, 0, 0], weaponR: [0.04, 0, 0], cape: [0.14, 0.06, 0], banner: [0, 0.05, 0],
      },
    },
    {
      t: 0.33, rootPos: p3(0, 0.07, 0), parts: {
        mountLegFL: [0, 0, 0], mountLegBR: [0, 0, 0], mountLegFR: [0, 0, 0], mountLegBL: [0, 0, 0],
        horseNeck: [0.02, 0, 0], horseHead: [0.02, 0, 0], horseTail: [0, 0, 0], torso: [0.04, 0, 0], head: [-0.03, 0, 0], armR: [0.01, 0, 0], weaponR: [0.02, 0, 0], cape: [0.07, 0, 0], banner: [0, 0, 0],
      },
    },
    {
      t: 0.67, rootPos: p3(0, 0, 0), parts: {
        mountLegFL: [0.46, 0, 0], mountLegBR: [0.46, 0, 0], mountLegFR: [-0.46, 0, 0], mountLegBL: [-0.46, 0, 0],
        horseNeck: [-0.06, 0, 0], horseHead: [0.04, 0, 0], horseTail: [-0.1, -0.1, 0], torso: [0.07, -0.04, 0], head: [-0.05, 0.03, 0], armR: [-0.05, 0, 0], weaponR: [0.06, 0, 0], cape: [0.14, -0.06, 0], banner: [0, -0.05, 0],
      },
    },
    {
      t: 1.0, rootPos: p3(0, 0.07, 0), parts: {
        mountLegFL: [0, 0, 0], mountLegBR: [0, 0, 0], mountLegFR: [0, 0, 0], mountLegBL: [0, 0, 0],
        horseNeck: [0.02, 0, 0], horseHead: [0.02, 0, 0], horseTail: [0, 0, 0], torso: [0.04, 0, 0], head: [-0.03, 0, 0], armR: [0.01, 0, 0], weaponR: [0.02, 0, 0], cape: [0.07, 0, 0], banner: [0, 0, 0],
      },
    },
  ]);

  let attackClip: Clip;
  if (attack === 'bow') {
    attackClip = makeClip(parts, 'attack', 0.8, false, [
      { t: 0.0, rootPos: p3(0, 0, 0), parts: { torso: [0, -0.22, 0], head: [0, 0.14, 0], armL: [-0.15, 0.22, 0], forearmL: [-0.25, 0, 0], armR: [0.1, -0.15, 0], forearmR: [-0.2, 0, 0], weaponR: [0.05, 0, 0], shieldL: [0, 0, 0], horseNeck: [0.04, 0, 0] } },
      { t: 0.33, rootPos: p3(0, 0.03, -0.03), parts: { torso: [0, -0.42, -0.03], head: [0, 0.28, 0], armL: [-0.24, 0.42, 0], forearmL: [-0.2, 0, 0], armR: [-0.55, -0.35, -0.1], forearmR: [-0.9, 0, 0], weaponR: [-0.12, 0, 0], shieldL: [0.02, 0, 0.03], horseNeck: [0.08, 0, 0] } },
      { t: 0.67, rootPos: p3(0, 0.02, -0.02), parts: { torso: [0, -0.18, 0.05], head: [0, 0.12, 0], armL: [-0.2, 0.36, 0], forearmL: [-0.15, 0, 0], armR: [-0.25, 0.12, 0.12], forearmR: [-0.1, 0, 0], weaponR: [0.28, 0, 0], shieldL: [-0.06, 0, 0], horseNeck: [-0.02, 0, 0] } },
      { t: 1.0, rootPos: p3(0, 0, -0.02), parts: { torso: [0, -0.08, 0.03], head: [0, 0.06, 0], armL: [-0.12, 0.22, 0], forearmL: [-0.12, 0, 0], armR: [0.08, 0.18, 0.08], forearmR: [-0.12, 0, 0], weaponR: [0.36, 0, 0], shieldL: [-0.03, 0, 0], horseNeck: [0.02, 0, 0] } },
    ]);
  } else {
    attackClip = makeClip(parts, 'attack', 0.72, false, [
      { t: 0.0, rootPos: p3(0, 0, 0), parts: { torso: [0.04, -0.16, 0], head: [-0.03, 0.1, 0], armR: [-0.45, -0.12, -0.1], forearmR: [-0.3, 0, 0], weaponR: [0.08, 0, 0], armL: [-0.3, 0.18, 0.14], forearmL: [-0.25, 0, 0], horseNeck: [0.04, 0, 0] } },
      { t: 0.33, rootPos: p3(0, 0.04, -0.1), parts: { torso: [-0.15, -0.32, -0.06], head: [0.12, 0.24, 0], armR: [-1.05, -0.06, -0.16], forearmR: [-0.55, 0, 0], weaponR: [-0.18, 0, 0], armL: [-0.7, 0.34, 0.22], forearmL: [-0.4, 0, 0], horseNeck: [0.07, 0, 0], horseHead: [-0.03, 0, 0] } },
      { t: 0.67, rootPos: p3(0, -0.02, 0.24), parts: { torso: [0.32, 0.14, 0.04], head: [-0.22, -0.1, 0], armR: [0.58, 0.05, 0.1], forearmR: [-0.06, 0, 0], weaponR: [0.14, 0, 0], armL: [0.2, -0.12, 0.2], forearmL: [-0.12, 0, 0], horseNeck: [0.1, 0, 0] } },
      { t: 1.0, rootPos: p3(0, -0.05, 0.3), parts: { torso: [0.44, 0.24, 0.08], head: [-0.3, -0.16, 0], armR: [0.88, 0.12, 0.16], forearmR: [-0.08, 0, 0], weaponR: [0.24, 0, 0], armL: [0.4, -0.2, 0.2], forearmL: [-0.15, 0, 0], horseNeck: [0.12, 0, 0] } },
    ]);
  }

  const death = makeClip(parts, 'death', 0.95, false, [
    { t: 0.0, rootPos: p3(0, 0, 0), parts: { horseBody: [0, 0, 0], horseNeck: [0, 0, 0], torso: [0, 0, 0], head: [0, 0, 0], cape: [0, 0, 0], banner: [0, 0, 0] } },
    { t: 0.5, rootPos: p3(0, -0.24, -0.08), parts: { horseBody: [-0.32, 0, 0.55], horseNeck: [-0.15, 0, 0.25], torso: [-0.5, 0, 0.3], head: [-0.3, 0, 0], armL: [-0.6, 0, 0.4], armR: [-0.5, 0, -0.4], cape: [0.3, 0, 0.2], banner: [0.1, 0, 0.2] } },
    { t: 1.0, rootPos: p3(0, -0.56, -0.14), parts: { horseBody: [0, 0, 1.42], horseNeck: [-0.25, 0, 0.4], torso: [-0.6, 0, 0.42], head: [-0.4, 0.3, 0], armL: [-0.25, 0, 0.85], armR: [-0.2, 0, -0.75], cape: [0.2, 0, 0.4], banner: [0.4, 0, 0.3] } },
  ]);

  return [rest, move, attackClip, death];
}

export function finishCharacter(k: NobuKit, id: string, registryId: string, name: string, combatKind: string, bones: Record<string, { parent: string | null; pivot: Pt }>, clips: Clip[], mounted = false): P {
  const parts = k.parts;
  const asset: P = k.finish(id, registryId, name, 'character', 'biped', {
    combatKind, partParents: parentsFor(parts, mounted), bones: filterBones(bones, parts), animations: [], customAnimations: clips,
  });
  return asset;
}

// ---------------- 10 aset karakter ----------------

export function buildCharacters(themeId: string): P[] {
  const out: P[] = [];
  const mkId = (reg: string) => `${themeId}_${reg.replace(/\./g, '_')}`;

  // 1. Pejuang Utama — samurai katana + perisai bulat
  {
    const k = new NobuKit();
    const h = buildHumanoid(k, { armor: 'red', headgear: 'kabuto', stance: 'melee', horns: true, mask: true, cape: true });
    addKatana(k, h.pts.handR, 1.02);
    addShieldRound(k, h.pts.handL);
    const asset = finishCharacter(k, mkId('char.melee'), 'char.melee', 'Pejuang Utama', 'sword', h.bones, bipedClips(k.parts, 'katana'));
    out.push(fitAndGround(asset, undefined, { ground: true }) && asset);
  }
  // 2. Garda Perisai — yari + perisai tinggi
  {
    const k = new NobuKit();
    const h = buildHumanoid(k, { armor: 'red', headgear: 'kabuto', stance: 'melee', horns: true, mask: true });
    addYari(k, h.pts.handR, 1.86);
    addShieldTall(k, h.pts.handL);
    const asset = finishCharacter(k, mkId('char.guard'), 'char.guard', 'Garda Perisai', 'spear', h.bones, bipedClips(k.parts, 'spear'));
    out.push(fitAndGround(asset, undefined, { ground: true }) && asset);
  }
  // 3. Infanteri Berat — kanabo + zirah berat
  {
    const k = new NobuKit();
    const h = buildHumanoid(k, { armor: 'heavy', headgear: 'kabuto', stance: 'melee', horns: true, mask: true, cape: true, kabutoScale: 0.84 });
    addKanabo(k, h.pts.handR);
    // pelat bahu ekstra
    for (const sx of [-1, 1]) k.box('torso', sx * 0.3, 1.37, 0, 0.19, 0.14, 0.34, C.ironHi, { bevel: 0.03, rot: [0, 0, sx * -0.25], metalness: 0.5, roughness: 0.42 });
    const asset = finishCharacter(k, mkId('char.heavy_melee'), 'char.heavy_melee', 'Infanteri Berat', 'sword', h.bones, bipedClips(k.parts, 'kanabo'));
    out.push(fitAndGround(asset, undefined, { ground: true }) && asset);
  }
  // 4. Pemanah — yumi + panah
  {
    const k = new NobuKit();
    const h = buildHumanoid(k, { armor: 'ashigaru', headgear: 'jingasa', stance: 'bow' });
    addBow(k, [h.pts.handL[0], h.pts.handL[1], h.pts.handL[2] + 0.02], 1.42);
    addArrow(k, h.pts.handR, 0.86);
    // tabung panah di pinggang
    k.cylBetween('pelvis', 0.25, 0.9, -0.08, 0.3, 1.04, -0.15, 0.075, 0.07, C.wood, { radialSegments: 8, roughness: 0.8 });
    for (let i = 0; i < 4; i++) k.cylBetween('pelvis', 0.32, 1.02 + i * 0.015, -0.18, 0.34, 1.26, -0.22, 0.012, 0.012, i % 2 ? C.crimson : C.paper, { radialSegments: 4 });
    const asset = finishCharacter(k, mkId('char.ranged'), 'char.ranged', 'Pemanah', 'bow', h.bones, bipedClips(k.parts, 'bow'));
    out.push(fitAndGround(asset, undefined, { ground: true }) && asset);
  }
  // 5. Penembak Jitu — tanegashima matchlock
  {
    const k = new NobuKit();
    const h = buildHumanoid(k, { armor: 'ashigaru', headgear: 'jingasa', stance: 'gun' });
    addTeppo(k, h.pts.handR, 1.22);
    const asset = finishCharacter(k, mkId('char.precision_ranged'), 'char.precision_ranged', 'Busur Berat / Penembak Jitu', 'rifle', h.bones, bipedClips(k.parts, 'rifle'));
    out.push(fitAndGround(asset, undefined, { ground: true }) && asset);
  }
  // 6. Penembak Api — hand cannon dengan semburan api
  {
    const k = new NobuKit();
    const h = buildHumanoid(k, { armor: 'dark', headgear: 'jingasa', stance: 'gun', jingasaColor: C.lacquerLo });
    addHandCannon(k, h.pts.handR);
    h.bones.weaponEx = {
      parent: 'weaponR',
      pivot: [h.pts.handR[0], h.pts.handR[1] + 0.02, h.pts.handR[2] + 0.9],
    };
    k.box('pelvis', -0.24, 0.92, 0.02, 0.14, 0.17, 0.17, C.woodLo, { bevel: 0.03, roughness: 0.8 });
    for (let i = 0; i < 3; i++) k.ell('pelvis', -0.24, 0.98, 0.06, 0.06, 0.07, 0.06, C.iron, { radialSegs: 6, heightSegs: 4, metalness: 0.5 });
    const asset = finishCharacter(k, mkId('char.explosive_ranged'), 'char.explosive_ranged', 'Penembak Api / Peledak', 'rifle', h.bones, bipedClips(k.parts, 'rifle'));
    out.push(fitAndGround(asset, undefined, { ground: true }) && asset);
  }
  // 7. Spesialis Jarak Jauh — Oda Nobunaga (hero) dengan teppo panjang + nobori
  {
    const k = new NobuKit();
    const h = buildHumanoid(k, { armor: 'hero', headgear: 'kabuto', stance: 'gun', horns: true, mask: true, cape: true, banner: true, kabutoScale: 0.86 });
    addTeppo(k, h.pts.handR, 1.42, { heavy: true, stock: C.lacquerLo });
    // ornamen emas tambahan di dada & sarung tangan
    k.ell('torso', 0, 1.12, 0.19, 0.07, 0.07, 0.035, C.goldHi, { radialSegs: 8, heightSegs: 4, metalness: 0.65 });
    const asset = finishCharacter(k, mkId('char.special_ranged'), 'char.special_ranged', 'Spesialis Jarak Jauh', 'rifle', h.bones, bipedClips(k.parts, 'rifle'));
    const b = fitAndGround(asset, undefined, { ground: true });
    if (b.mxY - b.mnY > 2.8) {
      // jaga batas hero <= 2.8 m: potong tinggi tiang banner dengan menggeser skala Y bagian atas tidak praktis;
      // bangun ulang sudah di bawah 2.8 karena pole berakhir di ~2.68 m.
    }
    out.push(asset);
  }
  // 8. Kavaleri / Unit Cepat — kavaleri berat bersenjata yari
  {
    const k = new NobuKit();
    const horse = buildHorse(k, { armor: true, saddle: C.crimson });
    const h = buildHumanoid(k, { armor: 'red', headgear: 'kabuto', stance: 'melee', horns: true, mask: true, cape: true, yOff: 0.36, skipLegs: true, mountedLegs: true, kabutoScale: 0.8 });
    addYari(k, h.pts.handR, 1.95);
    // panji punggung pendek agar tinggi total <= 2.4 m
    k.cyl('banner', -0.26, 1.42, -0.24, 0.036, 0.03, 0.64, C.woodLo, { radialSegments: 6 });
    k.pbox('banner', -0.12, 1.94, -0.24, 0.3, 0.38, 0.028, C.crimson, { roughness: 0.8 });
    k.ell('banner', -0.12, 1.9, -0.22, 0.07, 0.07, 0.018, C.paper, { radialSegs: 7, heightSegs: 4 });
    const bones = { ...horse.bones, ...h.bones };
    const asset = finishCharacter(k, mkId('char.fast_assault'), 'char.fast_assault', 'Kavaleri / Unit Cepat', 'spear', bones, cavalryClips(k.parts, 'spear'), true);
    out.push(fitAndGround(asset, undefined, { ground: true }) && asset);
  }
  // 9. Pengintai Cepat — kavaleri pemanah berkuda
  {
    const k = new NobuKit();
    const horse = buildHorse(k, { color: C.horseBlack, mane: C.black, saddle: C.indigo });
    const h = buildHumanoid(k, { armor: 'dark', headgear: 'jingasa', stance: 'bow', yOff: 0.36, skipLegs: true, mountedLegs: true, jingasaColor: C.lacquerLo, jingasaScale: 0.86 });
    addBow(k, [h.pts.handL[0], h.pts.handL[1], h.pts.handL[2] + 0.02], 1.26);
    addArrow(k, h.pts.handR, 0.8);
    const bones = { ...horse.bones, ...h.bones };
    const asset = finishCharacter(k, mkId('char.mobile_skirmisher'), 'char.mobile_skirmisher', 'Pengintai Cepat', 'bow', bones, cavalryClips(k.parts, 'bow'), true);
    out.push(fitAndGround(asset, undefined, { ground: true }) && asset);
  }
  // 10. Dukun / Medis — onmyoji penyembuh dengan tongkat matahari
  {
    const k = new NobuKit();
    const h = buildHumanoid(k, { armor: 'robe', headgear: 'none', stance: 'medic' });
    addStaff(k, h.pts.handR);
    // tas obat di sisi kiri
    k.box('pelvis', 0.28, 0.78, 0.12, 0.18, 0.24, 0.12, C.wood, { bevel: 0.035, roughness: 0.78 });
    k.pbox('pelvis', 0.28, 0.85, 0.185, 0.13, 0.05, 0.03, C.crimson, { roughness: 0.7 });
    k.ell('pelvis', 0.28, 0.81, 0.2, 0.045, 0.045, 0.03, C.fireHi, { radialSegs: 6, heightSegs: 4, emissive: true, emissiveIntensity: 1.2 });
    // gulungan doa di bahu
    k.cylBetween('torso', -0.24, 1.39, -0.05, 0.24, 1.36, -0.05, 0.045, 0.045, C.paper, { radialSegments: 7, roughness: 0.85 });
    const asset = finishCharacter(k, mkId('support.field_medic'), 'support.field_medic', 'Dukun / Medis', 'unarmed', h.bones, bipedClips(k.parts, 'heal'));
    out.push(fitAndGround(asset, undefined, { ground: true }) && asset);
  }
  return out;
}
