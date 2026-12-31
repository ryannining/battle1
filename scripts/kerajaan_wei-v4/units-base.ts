/**
 * Kerajaan Wei — shared humanoid body, standard weapons, keyframe builders.
 * +Y up, +Z front, +X = character's left. 1 unit = 1 m.
 */
import { WeiKit, WEI, shade, polyRect, polyStar, rng, type P, type MatOpts } from './kit.ts';

export const GX = -0.31, GY = 1.0, GZ = 0.26; // right hand grip (rest)
export const T4 = [0, 0.33, 0.67, 1.0];
export const T3 = [0, 0.5, 1.0];

export type Key = {
  rp?: number[];
  p?: Record<string, number[]>;
  pos?: Record<string, number[]>;
  fire?: string[];
};
export type FlashSpec = string | null;

function mark(k: Key, flash: FlashSpec): P {
  if (!flash) return {};
  const names = flash.split(',');
  if (k.fire && k.fire.length > 0) {
    const vis: Record<string, boolean> = {};
    for (const f of k.fire) vis[f] = true;
    return { partsVisible: vis };
  }
  return { hiddenParts: names };
}

export function kfList(frames: number, keys: Key[], flash: FlashSpec): P[] {
  const ts = frames === 4 ? T4 : T3;
  return keys.map((k, i) => ({
    t: ts[i],
    rootPos: k.rp ?? [0, 0, 0],
    parts: k.p ?? {},
    ...(k.pos ? { partsPos: k.pos } : {}),
    ...mark(k, flash),
  }));
}

export function buildAnims(flash: FlashSpec, rest: Key[], move: Key[], attack: Key[], death: Key[], o: {
  restDur?: number; moveDur?: number; attackDur?: number; deathDur?: number;
} = {}): P[] {
  return [
    { id: 'rest', duration: o.restDur ?? 1.7, loop: true, frames: 4, keyframes: kfList(4, rest, flash) },
    { id: 'move', duration: o.moveDur ?? 0.72, loop: true, frames: 4, keyframes: kfList(4, move, flash) },
    { id: 'attack', duration: o.attackDur ?? 0.72, loop: false, frames: 4, keyframes: kfList(4, attack, flash) },
    { id: 'death', duration: o.deathDur ?? 0.9, loop: false, frames: 3, keyframes: kfList(3, death, flash) },
  ];
}

export const STD_PARENTS: Record<string, string | null> = {
  pelvis: null, torso: 'pelvis', head: 'torso',
  armL: 'torso', forearmL: 'armL', shieldL: 'forearmL',
  armR: 'torso', forearmR: 'armR', weaponR: 'forearmR',
  legL: 'pelvis', shinL: 'legL', legR: 'pelvis', shinR: 'legR',
};

export function parents(extra: Record<string, string | null> = {}): Record<string, string | null> {
  return { ...STD_PARENTS, ...extra };
}

export function bones(extra: P = {}, o: { shield?: boolean; weaponPivot?: number[] } = {}): P {
  const b: P = {
    pelvis: { parent: null, pivot: [0, 0.95, 0] },
    torso: { parent: 'pelvis', pivot: [0, 1.02, 0] },
    head: { parent: 'torso', pivot: [0, 1.55, 0] },
    armL: { parent: 'torso', pivot: [0.24, 1.455, 0] },
    forearmL: { parent: 'armL', pivot: [0.31, 1.22, 0.055] },
    armR: { parent: 'torso', pivot: [-0.24, 1.455, 0] },
    forearmR: { parent: 'armR', pivot: [-0.31, 1.22, 0.055] },
    weaponR: { parent: 'forearmR', pivot: o.weaponPivot ?? [-0.31, 1.0, 0.26] },
    legL: { parent: 'pelvis', pivot: [0.11, 0.92, 0] },
    shinL: { parent: 'legL', pivot: [0.135, 0.48, 0.02] },
    legR: { parent: 'pelvis', pivot: [-0.11, 0.92, 0] },
    shinR: { parent: 'legR', pivot: [-0.135, 0.48, 0.02] },
    ...extra,
  };
  if (o.shield) b.shieldL = { parent: 'forearmL', pivot: [0.31, 1.0, 0.265] };
  return b;
}

export type Look = {
  armor: string; tunic: string; trim?: string; helmet?: string; plume?: string | null;
  heavy?: boolean; beard?: boolean; elder?: boolean; skin?: string; robe?: boolean;
};

/** Builds standard Wei humanoid parts: pelvis, torso, head, arms, legs. */
export function body(k: WeiKit, L: Look): void {
  const trim = L.trim ?? WEI.gold;
  const skin = L.skin ?? WEI.skin;
  const helmet = L.helmet ?? WEI.blue;
  k.ell('pelvis', 0, 0.95, 0, 0.17, 0.11, 0.135, shade(L.tunic, -0.15), { roughness: 0.8 });
  k.pbox('pelvis', 0, 1.01, 0, 0.38, 0.07, 0.29, trim, { metalness: 0.55, roughness: 0.4 });
  k.ell('pelvis', 0, 1.01, 0.15, 0.075, 0.075, 0.04, trim, { radialSegs: 8, heightSegs: 5, metalness: 0.6, roughness: 0.35 });
  if (L.robe) {
    k.taper('pelvis', 0, 0.10, 0, 0.60, 0.46, 0.38, 0.26, 0.86, L.tunic, { roughness: 0.86, metalness: 0.04, texture: { kind: 'fabric', scale: 0.8, strength: 0.45, bump: 0.45 } });
    k.pbox('pelvis', 0, 0.34, 0.26, 0.42, 0.08, 0.03, trim, { metalness: 0.4, roughness: 0.45 });
    k.pbox('pelvis', 0, 0.62, 0.21, 0.34, 0.06, 0.03, WEI.cream, { roughness: 0.85 });
    k.pbox('pelvis', 0, 0.86, 0.19, 0.50, 0.07, 0.05, trim, { metalness: 0.45, roughness: 0.45 });
  } else {
    k.taper('pelvis', 0, 0.62, 0, 0.48, 0.34, 0.36, 0.26, 0.36, L.armor, { roughness: 0.55, metalness: 0.25, texture: { kind: 'fabric', scale: 0.55, strength: 0.35, bump: 0.4 } });
    k.pbox('pelvis', 0, 0.78, 0.175, 0.20, 0.30, 0.035, shade(L.armor, 0.12), { roughness: 0.55, metalness: 0.25 });
    k.pbox('pelvis', 0, 0.78, 0.195, 0.07, 0.26, 0.03, trim, { metalness: 0.55, roughness: 0.4 });
    k.pbox('pelvis', 0.165, 0.80, 0.15, 0.05, 0.26, 0.03, trim, { metalness: 0.55, roughness: 0.4 });
    k.pbox('pelvis', -0.165, 0.80, 0.15, 0.05, 0.26, 0.03, trim, { metalness: 0.55, roughness: 0.4 });
  }
  // cuirass
  k.box('torso', 0, 1.27, 0, 0.44, 0.44, 0.28, L.armor, { bevel: 0.055, roughness: 0.52, metalness: 0.28, texture: { kind: 'fabric', scale: 0.5, strength: 0.3, bump: 0.35 } });
  k.box('torso', 0, 1.34, 0.125, 0.32, 0.26, 0.08, shade(L.armor, 0.14), { bevel: 0.035, roughness: 0.48, metalness: 0.32 });
  k.pbox('torso', 0, 1.055, 0.02, 0.42, 0.07, 0.30, trim, { metalness: 0.55, roughness: 0.4 });
  k.ell('torso', 0, 1.36, 0.165, 0.085, 0.085, 0.04, trim, { radialSegs: 10, heightSegs: 5, metalness: 0.6, roughness: 0.35 });
  k.ell('torso', 0, 1.36, 0.195, 0.04, 0.04, 0.03, L.tunic, { radialSegs: 8, heightSegs: 4 });
  k.torus('torso', 0, 1.505, 0, 0.155, 0.04, trim, { metalness: 0.55, roughness: 0.4 });
  k.pbox('torso', 0, 1.50, -0.06, 0.36, 0.10, 0.16, L.tunic, { roughness: 0.85 });
  // neck + face
  k.cyl('head', 0, 1.48, 0, 0.072, 0.068, 0.12, shade(skin, -0.12), { radialSegments: 8 });
  k.ell('head', 0, 1.71, 0, 0.165, 0.17, 0.16, skin, { radialSegs: 10, heightSegs: 7, roughness: 0.8, metalness: 0.02 });
  k.ell('head', 0, 1.67, 0.145, 0.045, 0.055, 0.04, shade(skin, 0.06), { radialSegs: 6, heightSegs: 4 });
  k.pbox('head', 0.062, 1.73, 0.148, 0.042, 0.028, 0.025, '#201a16', {});
  k.pbox('head', -0.062, 1.73, 0.148, 0.042, 0.028, 0.025, '#201a16', {});
  k.pbox('head', 0.064, 1.768, 0.148, 0.055, 0.018, 0.02, '#2a211b', {});
  k.pbox('head', -0.064, 1.768, 0.148, 0.055, 0.018, 0.02, '#2a211b', {});
  k.pbox('head', 0, 1.655, 0.15, 0.055, 0.014, 0.02, '#7a4a40', {});
  if (L.elder) {
    k.taper('head', 0, 1.40, 0.115, 0.11, 0.07, 0.22, 0.12, 0.26, WEI.white, { roughness: 0.9 });
  } else if (L.beard) {
    k.taper('head', 0, 1.52, 0.13, 0.08, 0.05, 0.16, 0.08, 0.16, '#2a211b', { roughness: 0.9 });
  }
  if (L.elder) {
    k.box('head', 0, 1.90, 0, 0.30, 0.16, 0.28, '#1d2532', { bevel: 0.04, roughness: 0.6, metalness: 0.1 });
    k.pbox('head', 0, 1.985, 0, 0.20, 0.08, 0.20, '#1d2532', {});
    k.pbox('head', 0, 1.94, 0.145, 0.22, 0.05, 0.03, WEI.gold, { metalness: 0.5, roughness: 0.45 });
    for (const sx of [-1, 1]) k.pbox('head', sx * 0.24, 1.90, -0.06, 0.22, 0.05, 0.07, '#1d2532', {});
  } else {
    k.ell('head', 0, 1.80, -0.005, 0.192, 0.125, 0.185, helmet, { radialSegs: 10, heightSegs: 6, roughness: 0.48, metalness: 0.32 });
    k.cyl('head', 0, 1.715, 0, 0.207, 0.195, 0.062, shade(helmet, -0.12), { radialSegments: 10, roughness: 0.5, metalness: 0.3 });
    k.torus('head', 0, 1.735, 0, 0.20, 0.024, trim, { metalness: 0.6, roughness: 0.36 });
    for (const sx of [-1, 1]) {
      k.box('head', sx * 0.168, 1.675, 0.01, 0.06, 0.16, 0.16, shade(helmet, -0.06), { bevel: 0.02, roughness: 0.5, metalness: 0.3 });
      k.pbox('head', sx * 0.18, 1.70, 0.075, 0.035, 0.05, 0.03, trim, { metalness: 0.55, roughness: 0.4 });
    }
    k.pbox('head', 0, 1.84, 0.175, 0.085, 0.10, 0.035, trim, { metalness: 0.6, roughness: 0.36 });
    k.ell('head', 0, 1.845, 0.19, 0.04, 0.045, 0.03, L.tunic, { radialSegs: 8, heightSegs: 5 });
    k.cyl('head', 0, 1.90, 0, 0.045, 0.02, 0.10, trim, { radialSegments: 8, metalness: 0.6, roughness: 0.36 });
    k.ell('head', 0, 2.01, 0, 0.055, 0.055, 0.055, trim, { radialSegs: 8, heightSegs: 5, metalness: 0.6, roughness: 0.34 });
    if (L.plume) {
      k.tube('head', [[0, 2.03, -0.03, 0.05], [0, 2.08, -0.12, 0.058], [0, 2.03, -0.25, 0.045], [0, 1.94, -0.31, 0.036]], L.plume, { radialSegments: 6, roughness: 0.8, metalness: 0.02 });
    }
  }
  for (const side of [1, -1] as const) {
    const armP = side > 0 ? 'armL' : 'armR';
    const foreP = side > 0 ? 'forearmL' : 'forearmR';
    k.cylBetween(armP, side * 0.24, 1.455, 0, side * 0.31, 1.22, 0.055, 0.075, 0.066, L.tunic, { radialSegments: 8, roughness: 0.7 });
    k.ell(armP, side * 0.275, 1.455, 0.005, L.heavy ? 0.155 : 0.125, L.heavy ? 0.13 : 0.105, L.heavy ? 0.16 : 0.13, L.armor, { radialSegs: 9, heightSegs: 6, roughness: 0.5, metalness: 0.3 });
    k.pbox(armP, side * 0.275, 1.475, 0.005, L.heavy ? 0.31 : 0.25, 0.045, L.heavy ? 0.30 : 0.24, trim, { metalness: 0.55, roughness: 0.4 });
    k.cylBetween(foreP, side * 0.31, 1.22, 0.055, side * 0.31, 1.03, 0.235, 0.062, 0.056, shade(L.armor, -0.08), { radialSegments: 8, roughness: 0.55, metalness: 0.25 });
    k.cylBetween(foreP, side * 0.31, 1.06, 0.205, side * 0.31, 1.02, 0.25, 0.068, 0.064, trim, { radialSegments: 8, metalness: 0.55, roughness: 0.4 });
    k.ell(foreP, side * 0.31, 1.0, 0.265, 0.062, 0.062, 0.066, L.robe ? WEI.skin : '#3a2a20', { radialSegs: 8, heightSegs: 5 });
  }
  for (const side of [1, -1] as const) {
    const legP = side > 0 ? 'legL' : 'legR';
    const shinP = side > 0 ? 'shinL' : 'shinR';
    k.cylBetween(legP, side * 0.11, 0.92, 0, side * 0.135, 0.48, 0.02, 0.095, 0.082, shade(L.tunic, -0.05), { radialSegments: 8, roughness: 0.75 });
    k.cylBetween(shinP, side * 0.135, 0.48, 0.02, side * 0.135, 0.075, 0.01, 0.08, 0.068, L.robe ? shade(L.tunic, -0.12) : shade(L.armor, -0.14), { radialSegments: 8, roughness: 0.55, metalness: 0.22 });
    k.ell(shinP, side * 0.135, 0.475, 0.075, 0.078, 0.075, 0.06, trim, { radialSegs: 8, heightSegs: 5, metalness: 0.55, roughness: 0.42 });
    k.box(shinP, side * 0.135, 0.045, 0.055, 0.145, 0.09, 0.26, '#3a2a20', { bevel: 0.03, roughness: 0.8 });
    k.pbox(shinP, side * 0.135, 0.095, 0.055, 0.12, 0.025, 0.22, trim, { metalness: 0.45, roughness: 0.5 });
  }
}

// ---------------- Weapons (grip g = [x, y, z]; all blades dominant +Z) ----------------

export function wSword(k: WeiKit, part: string, g: [number, number, number] = [GX, GY, GZ], len = 0.92): void {
  const [x, y, z] = g;
  k.cylBetween(part, x, y, z - 0.16, x, y, z + 0.08, 0.04, 0.04, WEI.woodDark, { radialSegments: 7, roughness: 0.65 });
  k.ell(part, x, y, z - 0.20, 0.055, 0.055, 0.055, WEI.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.6, roughness: 0.36 });
  k.box(part, x, y, z + 0.09, 0.11, 0.28, 0.06, WEI.gold, { bevel: 0.02, metalness: 0.6, roughness: 0.38 });
  k.polyExtrude(part, [[-0.052, 0.12], [0.052, 0.12], [0.068, len * 0.72], [0.0, len + 0.12], [-0.068, len * 0.72]], 0.045, WEI.steel, { axis: 'x', pos: [x, y, z], metalness: 0.75, roughness: 0.25 });
  k.pbox(part, x, y, z + len * 0.5 + 0.08, 0.05, 0.022, len * 0.82, WEI.steelHi, { metalness: 0.75, roughness: 0.22 });
  k.ell(part, x, y, z + 0.06, 0.05, 0.05, 0.05, WEI.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.6, roughness: 0.36 });
}

export function wSpear(k: WeiKit, part: string, g: [number, number, number] = [GX, GY, GZ], o: { front?: number; back?: number; crescent?: boolean; tassel?: boolean; color?: string } = {}): void {
  const [x, y, z] = g;
  const sf = o.front ?? 1.25, sb = o.back ?? -0.72;
  const col = o.color ?? WEI.wood;
  k.cylBetween(part, x, y, z + sb, x, y, z + sf, 0.042, 0.042, col, { radialSegments: 7, roughness: 0.7 });
  for (const bz of [sb + 0.12, -0.05, sf - 0.22]) k.cylBetween(part, x, y, z + bz - 0.03, x, y, z + bz + 0.03, 0.05, 0.05, WEI.gold, { radialSegments: 8, metalness: 0.55, roughness: 0.4 });
  k.ell(part, x, y, z + sb - 0.04, 0.055, 0.055, 0.06, WEI.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.58, roughness: 0.38 });
  k.cylBetween(part, x, y, z + sf - 0.02, x, y, z + sf + 0.12, 0.064, 0.052, WEI.gold, { radialSegments: 8, metalness: 0.55, roughness: 0.38 });
  k.polyExtrude(part, [[-0.062, 0], [0.062, 0], [0.085, 0.15], [0.0, 0.46], [-0.085, 0.15]], 0.05, WEI.steel, { axis: 'x', pos: [x, y, z + sf + 0.10], metalness: 0.75, roughness: 0.25 });
  k.pbox(part, x, y, z + sf + 0.28, 0.055, 0.024, 0.36, WEI.steelHi, { metalness: 0.75, roughness: 0.22 });
  if (o.tassel !== false) k.tube(part, [[x, y - 0.03, z + sf - 0.08, 0.055], [x, y - 0.16, z + sf - 0.20, 0.062], [x, y - 0.22, z + sf - 0.36, 0.04]], WEI.red, { radialSegments: 6, roughness: 0.85 });
  if (o.crescent) {
    k.polyExtrude(part, [[-0.11, 0], [0.11, 0], [0.28, 0.16], [0.25, 0.42], [0.09, 0.26], [0, 0.34], [-0.09, 0.26], [-0.25, 0.42], [-0.28, 0.16]], 0.05, WEI.steel, { axis: 'x', pos: [x + 0.085, y, z + sf - 0.14], metalness: 0.75, roughness: 0.25 });
  }
}

export function wBattleAxe(k: WeiKit, part: string, g: [number, number, number] = [GX, GY, GZ]): void {
  const [x, y, z] = g;
  k.cylBetween(part, x, y, z - 0.72, x, y, z + 1.12, 0.052, 0.052, WEI.woodDark, { radialSegments: 8, roughness: 0.65 });
  for (const bz of [-0.5, 0.02, 0.66]) k.cylBetween(part, x, y, z + bz - 0.035, x, y, z + bz + 0.035, 0.062, 0.062, WEI.gold, { radialSegments: 8, metalness: 0.55, roughness: 0.4 });
  k.ell(part, x, y, z - 0.78, 0.075, 0.075, 0.075, WEI.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.6, roughness: 0.36 });
  k.box(part, x, y + 0.02, z + 1.02, 0.14, 0.44, 0.26, WEI.gold, { bevel: 0.035, metalness: 0.55, roughness: 0.4 });
  k.polyExtrude(part, [[-0.16, -0.14], [0.16, -0.14], [0.36, 0.08], [0.42, 0.40], [0.24, 0.28], [0.0, 0.20], [-0.24, 0.28], [-0.42, 0.40], [-0.36, 0.08]], 0.062, WEI.steel, { axis: 'x', pos: [x, y + 0.02, z + 1.04], metalness: 0.72, roughness: 0.26 });
  k.polyExtrude(part, [[-0.045, 0], [0.045, 0], [0.0, 0.32], [0.0, 0.0], [-0.045, 0]], 0.05, WEI.steelHi, { axis: 'x', pos: [x, y + 0.30, z + 1.16], metalness: 0.75, roughness: 0.22 });
  k.polyExtrude(part, [[-0.13, 0], [0.13, 0], [0.0, 0.22]], 0.05, WEI.steel, { axis: 'x', pos: [x, y + 0.26, z + 0.76], metalness: 0.72, roughness: 0.28 });
  // top spike
  k.polyExtrude(part, [[-0.04, 0], [0.04, 0], [0, 0.30]], 0.05, WEI.steelHi, { axis: 'x', pos: [x, y + 0.02, z + 1.30], metalness: 0.72, roughness: 0.26 });
}

export function wBow(k: WeiKit, part: string, c: [number, number, number] = [0.42, 1.34, 0.30], half = 0.60): void {
  const [bx, by, bz] = c;
  const pts: Array<[number, number, number, number]> = [
    [bx, by - half, bz - 0.10, 0.036], [bx, by - half * 0.8, bz, 0.042], [bx, by - half * 0.4, bz + 0.10, 0.048],
    [bx, by, bz + 0.16, 0.052], [bx, by + half * 0.4, bz + 0.10, 0.048], [bx, by + half * 0.8, bz, 0.042], [bx, by + half, bz - 0.10, 0.036],
  ];
  k.tube(part, pts, WEI.woodDark, { radialSegments: 7, roughness: 0.6 });
  k.ell(part, bx, by - half, bz - 0.10, 0.048, 0.06, 0.048, WEI.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.55, roughness: 0.4 });
  k.ell(part, bx, by + half, bz - 0.10, 0.048, 0.06, 0.048, WEI.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.55, roughness: 0.4 });
  k.pbox(part, bx, by, bz + 0.17, 0.075, 0.30, 0.075, WEI.gold, { metalness: 0.55, roughness: 0.42 });
  k.pbox(part, bx, by, bz + 0.21, 0.085, 0.10, 0.05, WEI.red, { roughness: 0.6 });
  k.cylBetween(part, bx, by - half + 0.01, bz - 0.09, bx, by + half - 0.01, bz - 0.09, 0.016, 0.016, WEI.cream, { radialSegments: 5 });
}

export function wArrow(k: WeiKit, part: string, g: [number, number, number] = [GX, GY, GZ]): void {
  const [x, y, z] = g;
  k.cylBetween(part, x, y, z - 0.34, x, y, z + 0.62, 0.024, 0.024, WEI.woodLight, { radialSegments: 6 });
  k.polyExtrude(part, [[-0.048, 0], [0.048, 0], [0.0, 0.20]], 0.042, WEI.steel, { axis: 'x', pos: [x, y, z + 0.62], metalness: 0.7, roughness: 0.3 });
  k.pbox(part, x, y + 0.045, z - 0.26, 0.018, 0.075, 0.22, WEI.blueHi, { roughness: 0.8 });
  k.pbox(part, x, y - 0.045, z - 0.26, 0.018, 0.075, 0.22, WEI.blueHi, { roughness: 0.8 });
  k.pbox(part, x + 0.045, y, z - 0.26, 0.075, 0.018, 0.22, WEI.cream, { roughness: 0.8 });
}

/** Heavy Wei crossbow: stock + bolt on weaponR, prod + string on shieldL. */
export function wCrossbow(k: WeiKit): void {
  const x = GX, y = GY + 0.02, z = GZ;
  k.box('weaponR', x, y, z + 0.18, 0.10, 0.11, 1.22, WEI.woodDark, { bevel: 0.028, roughness: 0.65, texture: { kind: 'wood_plank', scale: 0.5, strength: 0.35, bump: 0.35 } });
  k.box('weaponR', x, y - 0.05, z - 0.48, 0.13, 0.20, 0.26, WEI.wood, { bevel: 0.03, roughness: 0.65 });
  k.pbox('weaponR', x, y, z + 0.18, 0.104, 0.03, 0.9, WEI.gold, { metalness: 0.55, roughness: 0.42 });
  k.box('weaponR', x, y + 0.10, z + 0.30, 0.075, 0.055, 0.46, WEI.iron, { bevel: 0.02, metalness: 0.55, roughness: 0.4 });
  k.pbox('weaponR', x, y - 0.06, z + 0.04, 0.035, 0.12, 0.06, WEI.gold, { metalness: 0.6, roughness: 0.38 });
  // bolt
  k.cylBetween('weaponR', x, y + 0.14, z + 0.04, x, y + 0.14, z + 0.98, 0.026, 0.026, WEI.woodLight, { radialSegments: 6 });
  k.polyExtrude('weaponR', [[-0.055, 0], [0.055, 0], [0.0, 0.22]], 0.045, WEI.steel, { axis: 'x', pos: [x, y + 0.14, z + 0.98], metalness: 0.75, roughness: 0.25 });
  k.pbox('weaponR', x, y + 0.185, z + 0.08, 0.018, 0.07, 0.20, WEI.blueHi, { roughness: 0.8 });
  k.pbox('weaponR', x + 0.045, y + 0.14, z + 0.08, 0.07, 0.018, 0.20, WEI.cream, { roughness: 0.8 });
  // prod (bow arms) on shieldL
  const py = y + 0.12, pz = z + 0.56;
  k.tube('shieldL', [
    [x - 0.78, py, pz - 0.12, 0.038], [x - 0.42, py, pz + 0.08, 0.046], [x - 0.16, py, pz + 0.18, 0.052],
    [x, py, pz + 0.22, 0.058], [x + 0.16, py, pz + 0.18, 0.052], [x + 0.42, py, pz + 0.08, 0.046], [x + 0.78, py, pz - 0.12, 0.038],
  ], WEI.woodDark, { radialSegments: 7, roughness: 0.6 });
  k.ell('shieldL', x - 0.78, py, pz - 0.12, 0.055, 0.055, 0.055, WEI.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.55, roughness: 0.4 });
  k.ell('shieldL', x + 0.78, py, pz - 0.12, 0.055, 0.055, 0.055, WEI.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.55, roughness: 0.4 });
  k.cylBetween('shieldL', x - 0.78, py, pz - 0.11, x + 0.78, py, pz - 0.11, 0.016, 0.016, WEI.cream, { radialSegments: 5 });
  k.box('shieldL', x, py, pz + 0.08, 0.22, 0.18, 0.16, WEI.gold, { bevel: 0.03, metalness: 0.55, roughness: 0.4 });
  k.torus('shieldL', x, py, pz + 0.36, 0.09, 0.03, WEI.gold, { rot: [Math.PI / 2, 0, 0], metalness: 0.55, roughness: 0.42 });
}

/** Fire lance: wooden shaft + iron barrel + spear head, muzzle flame hidden except firing. */
export function wFireLance(k: WeiKit): void {
  const x = GX, y = GY, z = GZ;
  k.cylBetween('weaponR', x, y, z - 0.55, x, y, z + 0.78, 0.058, 0.058, WEI.woodDark, { radialSegments: 8, roughness: 0.7, texture: { kind: 'wood_plank', scale: 0.5, strength: 0.3, bump: 0.3 } });
  k.cylBetween('weaponR', x, y, z + 0.74, x, y, z + 1.32, 0.078, 0.09, WEI.iron, { radialSegments: 10, metalness: 0.55, roughness: 0.45 });
  k.cylBetween('weaponR', x, y, z + 1.28, x, y, z + 1.38, 0.10, 0.115, WEI.gold, { radialSegments: 10, metalness: 0.6, roughness: 0.38 });
  for (const bz of [-0.4, 0.0, 0.45, 0.80]) k.cylBetween('weaponR', x, y, z + bz - 0.035, x, y, z + bz + 0.035, 0.066, 0.066, WEI.gold, { radialSegments: 8, metalness: 0.55, roughness: 0.4 });
  k.ell('weaponR', x, y, z - 0.60, 0.07, 0.07, 0.075, WEI.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.55, roughness: 0.4 });
  // small side blade under muzzle
  k.polyExtrude('weaponR', [[-0.06, 0], [0.06, 0], [0.10, 0.14], [0.0, 0.34], [-0.10, 0.14]], 0.045, WEI.steel, { axis: 'y', pos: [x, y - 0.10, z + 1.14], metalness: 0.75, roughness: 0.25 });
  // cloth fuse / tassel
  k.tube('weaponR', [[x, y - 0.06, z + 0.62, 0.05], [x, y - 0.18, z + 0.52, 0.055], [x, y - 0.22, z + 0.38, 0.038]], WEI.red, { radialSegments: 6, roughness: 0.85 });
  // muzzle flame burst
  k.flame('muzzleFlash', x, y - 0.24, z + 1.40, 0.66, 0.22);
  k.ell('muzzleFlash', x, y, z + 1.40, 0.17, 0.17, 0.34, WEI.flameHi, { radialSegs: 8, heightSegs: 5, emissive: true, emissiveIntensity: 2.6 });
  k.ell('muzzleFlash', x, y, z + 1.52, 0.10, 0.10, 0.24, WEI.orange, { radialSegs: 8, heightSegs: 5, emissive: true, emissiveIntensity: 2.2 });
}

/** Medic staff: diagonal forward (dominant +Z) with green heal flame at the head. */
export function wMedicStaff(k: WeiKit): void {
  const x = GX, y = GY, z = GZ;
  k.cylBetween('weaponR', x, y - 0.26, z - 0.42, x, y + 0.56, z + 0.96, 0.046, 0.042, WEI.woodDark, { radialSegments: 8, roughness: 0.65 });
  for (const f of [0.05, 0.5, 0.9]) {
    const px = x, py = y - 0.26 + 0.82 * f, pz = z - 0.42 + 1.38 * f;
    k.ell('weaponR', px, py, pz, 0.056, 0.056, 0.056, WEI.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.55, roughness: 0.4 });
  }
  const hx = x, hy = y + 0.60, hz = z + 1.00;
  k.torus('weaponR', hx, hy + 0.08, hz, 0.15, 0.042, WEI.gold, { rot: [0.45, 0, 0], metalness: 0.6, roughness: 0.36 });
  k.ell('weaponR', hx, hy + 0.10, hz, 0.10, 0.12, 0.10, WEI.heal, { radialSegs: 8, heightSegs: 6, emissive: true, emissiveIntensity: 1.9 });
  k.flame('weaponR', hx, hy + 0.16, hz, 0.56, 0.18, { outer: WEI.heal, mid: '#9df0bc', core: WEI.healHi });
}

export function wShield(k: WeiKit, part = 'shieldL', o: { x?: number; y?: number; z?: number; w?: number; h?: number; face?: string } = {}): void {
  k.shield(part, o.x ?? 0.40, o.y ?? 1.10, o.z ?? 0.36, o.w ?? 0.60, o.h ?? 0.84, { face: o.face });
}

// ---------------- Standard rest / move / death keyframes ----------------

const REST_BASE: Record<string, number[]>[] = [
  { torso: [0.03, 0, 0], head: [-0.02, 0, 0], armL: [-0.04, 0, 0.04], forearmL: [-0.15, 0, 0], shieldL: [0, 0, 0], armR: [-0.04, 0, -0.04], forearmR: [-0.15, 0, 0], weaponR: [0.02, 0, 0], legL: [0, 0, 0], shinL: [0, 0, 0], legR: [0, 0, 0], shinR: [0, 0, 0] },
  { torso: [0.055, 0, 0], head: [-0.05, 0, 0], armL: [-0.08, 0, 0.05], forearmL: [-0.19, 0, 0], shieldL: [0.02, 0, 0], armR: [-0.08, 0, -0.05], forearmR: [-0.19, 0, 0], weaponR: [0.045, 0, 0], legL: [0, 0, 0], shinL: [0, 0, 0], legR: [0, 0, 0], shinR: [0, 0, 0] },
  { torso: [0.04, 0, 0], head: [-0.03, 0, 0], armL: [-0.05, 0, 0.04], forearmL: [-0.16, 0, 0], shieldL: [0.01, 0, 0], armR: [-0.05, 0, -0.04], forearmR: [-0.16, 0, 0], weaponR: [0.025, 0, 0], legL: [0, 0, 0], shinL: [0, 0, 0], legR: [0, 0, 0], shinR: [0, 0, 0] },
  { torso: [0.03, 0, 0], head: [-0.02, 0, 0], armL: [-0.04, 0, 0.04], forearmL: [-0.15, 0, 0], shieldL: [0, 0, 0], armR: [-0.04, 0, -0.04], forearmR: [-0.15, 0, 0], weaponR: [0.02, 0, 0], legL: [0, 0, 0], shinL: [0, 0, 0], legR: [0, 0, 0], shinR: [0, 0, 0] },
];
const MOVE_BASE: Record<string, number[]>[] = [
  { torso: [0.08, 0.08, 0], head: [-0.05, -0.06, 0], legL: [-0.5, 0, 0], shinL: [0.2, 0, 0], legR: [0.5, 0, 0], shinR: [0.35, 0, 0], armL: [0.3, 0, 0.08], forearmL: [-0.25, 0, 0], shieldL: [0, 0, 0], armR: [-0.3, 0, -0.08], forearmR: [-0.25, 0, 0], weaponR: [0.1, 0, 0] },
  { torso: [0.06, 0, 0], head: [-0.04, 0, 0], legL: [-0.05, 0, 0], shinL: [0.08, 0, 0], legR: [0.05, 0, 0], shinR: [0.18, 0, 0], armL: [0.06, 0, 0.06], forearmL: [-0.2, 0, 0], shieldL: [0, 0, 0], armR: [-0.06, 0, -0.06], forearmR: [-0.2, 0, 0], weaponR: [0.05, 0, 0] },
  { torso: [0.08, -0.08, 0], head: [-0.05, 0.06, 0], legL: [0.5, 0, 0], shinL: [0.35, 0, 0], legR: [-0.5, 0, 0], shinR: [0.2, 0, 0], armL: [-0.3, 0, 0.08], forearmL: [-0.25, 0, 0], shieldL: [0, 0, 0], armR: [0.3, 0, -0.08], forearmR: [-0.25, 0, 0], weaponR: [0.15, 0, 0] },
  { torso: [0.06, 0, 0], head: [-0.04, 0, 0], legL: [0.05, 0, 0], shinL: [0.18, 0, 0], legR: [-0.05, 0, 0], shinR: [0.08, 0, 0], armL: [-0.06, 0, 0.06], forearmL: [-0.2, 0, 0], shieldL: [0, 0, 0], armR: [0.06, 0, -0.06], forearmR: [-0.2, 0, 0], weaponR: [0.05, 0, 0] },
];
function rpForMove(i: number): number[] { return i === 1 || i === 3 ? [0, 0.04, 0] : [0, 0, 0]; }
function rpForRest(i: number): number[] { return i === 1 ? [0, 0.015, 0] : i === 2 ? [0, 0.005, 0] : [0, 0, 0]; }

export function restKeys(extra: Record<string, number[]> = {}, perKey?: Record<string, number[]>[]): Key[] {
  return REST_BASE.map((base, i) => ({ rp: rpForRest(i), p: { ...base, ...extra, ...(perKey ? perKey[i] : {}) } }));
}
export function moveKeys(extra: Record<string, number[]> = {}, perKey?: Record<string, number[]>[]): Key[] {
  return MOVE_BASE.map((base, i) => ({ rp: rpForMove(i), p: { ...base, ...extra, ...(perKey ? perKey[i] : {}) } }));
}

export function deathKeys(extra: Record<string, number[]> = {}, perKey?: Record<string, number[]>[]): Key[] {
  const base: Record<string, number[]>[] = [
    { pelvis: [0, 0, 0], torso: [0, 0, 0], head: [0, 0, 0], armL: [0, 0, 0], forearmL: [0, 0, 0], shieldL: [0, 0, 0], armR: [0, 0, 0], forearmR: [0, 0, 0], weaponR: [0, 0, 0], legL: [0, 0, 0], shinL: [0, 0, 0], legR: [0, 0, 0], shinR: [0, 0, 0] },
    { pelvis: [-0.75, 0, 0], torso: [-0.35, 0, 0], head: [-0.25, 0, 0], armL: [-0.6, 0, 0.7], forearmL: [-0.3, 0, 0], shieldL: [0, 0, 0.3], armR: [-0.5, 0, -0.6], forearmR: [-0.3, 0, 0], weaponR: [0.3, 0, 0], legL: [0.25, 0, 0], shinL: [0.3, 0, 0], legR: [0.15, 0, 0], shinR: [0.2, 0, 0] },
    { pelvis: [-1.52, 0, 0.06], torso: [-0.1, 0, 0], head: [-0.15, 0.25, 0], armL: [-0.15, 0, 1.05], forearmL: [-0.15, 0, 0], shieldL: [0, 0, 0.6], armR: [-0.1, 0, -0.95], forearmR: [-0.15, 0, 0], weaponR: [0.85, 0.35, 0], legL: [0.1, 0, 0.18], shinL: [0.12, 0, 0], legR: [0.05, 0, -0.16], shinR: [0.08, 0, 0] },
  ];
  const rps = [[0, 0, 0], [0, -0.35, -0.2], [0, -0.82, -0.45]];
  return base.map((b, i) => ({ rp: rps[i], p: { ...b, ...extra, ...(perKey ? perKey[i] : {}) } }));
}

export function finishUnit(k: WeiKit, id: string, registryId: string, name: string, o: {
  combatKind: string; rigKind?: string; partParents: Record<string, string | null>; bones: P;
  customAnimations: P[]; category?: string; extra?: P;
}): P {
  return k.finish(id, registryId, name, o.category ?? 'character', o.rigKind ?? 'biped', {
    combatKind: o.combatKind,
    partParents: o.partParents,
    bones: o.bones,
    animations: [],
    customAnimations: o.customAnimations,
    ...(o.extra ?? {}),
  });
}
