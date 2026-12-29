/** Clockwork fauna for Kerajaan Steampunk: ambient_ground, aerial_scout, critter_small, herbivore_med, bird_small. */
import { SP, SteamKit } from './kit.ts';
import { fitAndGround } from '../v4/contract.ts';
import { clip, type Key, type V3 } from './anim.ts';
import type { P } from '../v4/kit.ts';

type BoneMap = Record<string, { parent: string | null; pivot: V3 }>;

function quadClips(o: { legs: [string, string, string, string]; tail: string; amp?: number; bob?: number }): P[] {
  const [FL, FR, BL, BR] = o.legs;
  const amp = o.amp ?? 0.5, bob = o.bob ?? 0.05;
  const rest = clip('rest', 1.6, true, [0, 0.33, 0.67, 1.0].map((t, i) => {
    const up = i === 1 || i === 3;
    return {
      t, rootPos: [0, up ? 0.015 : 0, 0],
      parts: { body: [up ? 0.03 : 0.01, 0, 0], [o.tail]: [0, 0, up ? 0.14 : -0.08] },
    } as Key;
  }));
  const mk = (t: number, fl: number, fr: number, bl: number, br: number, ry: number, bx: number, tz: number): Key => ({
    t, rootPos: [0, ry, 0],
    parts: { [FL]: [fl, 0, 0], [FR]: [fr, 0, 0], [BL]: [bl, 0, 0], [BR]: [br, 0, 0], body: [bx, 0, 0], [o.tail]: [0, 0, tz] },
  });
  const move = clip('move', 0.7, true, [
    mk(0.0, -amp, amp, amp, -amp, 0, 0.04, 0.14),
    mk(0.33, -0.06, 0.06, 0.06, -0.06, bob, 0.015, 0),
    mk(0.67, amp, -amp, -amp, amp, 0, -0.04, -0.14),
    mk(1.0, 0.06, -0.06, -0.06, 0.06, bob, 0.015, 0),
  ]);
  return [rest, move];
}

function birdClips(o: { wingL: string; wingR: string; tail: string; amp?: number }): P[] {
  const amp = o.amp ?? 0.5;
  const rest = clip('rest', 1.5, true, [0, 0.33, 0.67, 1.0].map((t, i) => {
    const up = i === 1 || i === 3;
    return {
      t, rootPos: [0, up ? 0.04 : 0, 0],
      parts: { body: [up ? 0.03 : 0.01, 0, 0], [o.wingL]: [0, 0, up ? 0.12 : -0.05], [o.wingR]: [0, 0, up ? -0.12 : 0.05], [o.tail]: [0, 0, up ? 0.08 : -0.05] },
    } as Key;
  }));
  const move = clip('move', 0.6, true, [
    { t: 0.0, rootPos: [0, 0.01, 0], parts: { body: [0.05, 0, 0], [o.wingL]: [0, 0, amp], [o.wingR]: [0, 0, -amp], [o.tail]: [0, 0, 0.12] } },
    { t: 0.33, rootPos: [0, 0.09, 0], parts: { body: [-0.02, 0, 0], [o.wingL]: [0, 0, 0.06], [o.wingR]: [0, 0, -0.06], [o.tail]: [0, 0, 0] } },
    { t: 0.67, rootPos: [0, -0.02, 0], parts: { body: [0.04, 0, 0], [o.wingL]: [0, 0, -amp * 0.75], [o.wingR]: [0, 0, amp * 0.75], [o.tail]: [0, 0, -0.12] } },
    { t: 1.0, rootPos: [0, 0.09, 0], parts: { body: [-0.02, 0, 0], [o.wingL]: [0, 0, -0.06], [o.wingR]: [0, 0, 0.06], [o.tail]: [0, 0, 0] } },
  ]);
  return [rest, move];
}

function finalizeFauna(
  k: SteamKit, id: string, reg: string, name: string, rigKind: string,
  parents: Record<string, string | null>, bones: BoneMap, clips: P[], target: [number, number, number], floating = false,
): P {
  const names = [...new Set(k.parts.map((p) => String(p.part)))];
  const b: BoneMap = {};
  for (const n of names) if (bones[n]) b[n] = bones[n];
  const asset = k.finish(id, reg, name, 'prop', rigKind, { partParents: parents, bones: b, animations: [], customAnimations: clips });
  fitAndGround(asset, target, { ground: !floating });
  return asset;
}

/** Clockwork hound — fauna.ambient_ground. */
export function buildAmbientGround(): P {
  const k = new SteamKit();
  // hull chassis
  k.loftHull('body', [
    { z: -0.52, y: 0.6, w: 0.26, h: 0.24 }, { z: -0.2, y: 0.62, w: 0.4, h: 0.36 },
    { z: 0.24, y: 0.6, w: 0.36, h: 0.32 }, { z: 0.5, y: 0.58, w: 0.22, h: 0.2 },
  ], SP.brass, { cornerRadius: 0.2, metalness: 0.5, roughness: 0.42 });
  k.box('body', 0, 0.83, 0.02, 0.3, 0.08, 0.42, SP.brassHi, { bevel: 0.03, metalness: 0.55 });
  for (const sx of [-1, 1]) {
    k.gear('body', sx * 0.28, 0.62, 0.04, 0.19, 10, 0.06, SP.brassHi, 'x');
    k.gear('body', sx * 0.28, 0.54, -0.26, 0.11, 8, 0.05, SP.copper, 'x');
    k.rivetsX('body', sx * 0.25, 0.7, -0.26, 0.34, 4, SP.brassLo, 0.028);
  }
  // head at +Z
  k.box('body', 0, 0.69, 0.62, 0.3, 0.27, 0.3, SP.brassLo, { bevel: 0.055, metalness: 0.5, roughness: 0.44 });
  k.taper('body', 0, 0.56, 0.8, 0.2, 0.22, 0.15, 0.14, 0.14, SP.ironHi, { metalness: 0.5 });
  k.box('body', 0, 0.53, 0.86, 0.18, 0.06, 0.16, SP.ironLo, { bevel: 0.02 });
  for (const sx of [-1, 1]) {
    k.ell('body', sx * 0.095, 0.73, 0.775, 0.042, 0.04, 0.03, SP.cyan, { emissive: true, emissiveIntensity: 2.1, radialSegs: 8, heightSegs: 4 });
    k.cylBetween('body', sx * 0.11, 0.82, 0.58, sx * 0.17, 0.92, 0.52, 0.036, 0.036, SP.ironHi, { radialSegments: 6, metalness: 0.5 });
  }
  k.box('body', 0, 0.72, 0.78, 0.24, 0.05, 0.06, SP.brassHi, { bevel: 0.015, metalness: 0.6 });
  k.cyl('body', 0.11, 0.86, -0.18, 0.055, 0.05, 0.2, SP.ironHi, { radialSegments: 8, metalness: 0.55 });
  k.smoke('body', 0.11, 1.07, -0.18, 0.065, 2);
  // four legs
  const legs: Array<[string, number, number]> = [['legFL', 0.17, 0.3], ['legFR', -0.17, 0.3], ['legBL', 0.17, -0.32], ['legBR', -0.17, -0.32]];
  for (const [name, x, z] of legs) {
    k.cylBetween(name, x, 0.53, z, x, 0.3, z + 0.04, 0.07, 0.055, SP.ironHi, { radialSegments: 8, metalness: 0.5 });
    k.ell(name, x, 0.3, z + 0.04, 0.07, 0.07, 0.075, SP.brassHi, { radialSegs: 8, heightSegs: 5, metalness: 0.6 });
    k.cylBetween(name, x, 0.3, z + 0.04, x, 0.09, z, 0.048, 0.042, SP.iron, { radialSegments: 8, metalness: 0.5 });
    k.box(name, x, 0.055, z + 0.05, 0.15, 0.11, 0.22, SP.ironLo, { bevel: 0.03, metalness: 0.45 });
    k.ell(name, x, 0.06, z + 0.15, 0.065, 0.05, 0.045, SP.brassLo, { radialSegs: 6, heightSegs: 4, metalness: 0.58 });
  }
  // coiled tail
  k.tube('tail', [[0, 0.66, -0.52, 0.052], [0, 0.84, -0.7, 0.046], [0, 0.96, -0.6, 0.038]], SP.copper, { radialSegments: 7, metalness: 0.55 });
  k.ell('tail', 0, 0.98, -0.56, 0.07, 0.07, 0.07, SP.brassHi, { radialSegs: 8, heightSegs: 5, metalness: 0.62 });
  const clips = quadClips({ legs: ['legFL', 'legFR', 'legBL', 'legBR'], tail: 'tail', amp: 0.52, bob: 0.05 });
  return finalizeFauna(k, 'steampunk_fauna_ambient_ground', 'fauna.ambient_ground', 'Makhluk Mekanik Anjing Uap', 'quadruped', {
    body: null, legFL: 'body', legFR: 'body', legBL: 'body', legBR: 'body', tail: 'body',
  }, {
    body: { parent: null, pivot: [0, 0.62, 0] }, legFL: { parent: 'body', pivot: [0.17, 0.53, 0.3] }, legFR: { parent: 'body', pivot: [-0.17, 0.53, 0.3] },
    legBL: { parent: 'body', pivot: [0.17, 0.53, -0.32] }, legBR: { parent: 'body', pivot: [-0.17, 0.53, -0.32] }, tail: { parent: 'body', pivot: [0, 0.66, -0.52] },
  }, clips, [1.0, 1.0, 1.4]);
}

/** Clockwork beetle — fauna.critter_small. */
export function buildCritterSmall(): P {
  const k = new SteamKit();
  k.ell('body', 0, 0.31, -0.06, 0.34, 0.22, 0.5, SP.brassLo, { radialSegs: 10, heightSegs: 6, metalness: 0.48, roughness: 0.44 });
  // segmented copper shell plates
  for (const [zz, rr] of [[0.16, 0.3], [-0.08, 0.34], [-0.32, 0.3]] as const) {
    k.ell('body', 0, 0.4, zz, rr, 0.16, 0.2, SP.copper, { radialSegs: 10, heightSegs: 5, metalness: 0.52, roughness: 0.42 });
  }
  k.ell('body', 0, 0.31, 0.46, 0.2, 0.17, 0.2, SP.ironHi, { radialSegs: 10, heightSegs: 6, metalness: 0.5 });
  for (const sx of [-1, 1]) {
    k.ell('body', sx * 0.085, 0.35, 0.62, 0.038, 0.036, 0.03, SP.cyan, { emissive: true, emissiveIntensity: 2.0, radialSegs: 6, heightSegs: 4 });
    k.cylBetween('body', sx * 0.07, 0.24, 0.6, sx * 0.16, 0.18, 0.76, 0.03, 0.022, SP.brassHi, { radialSegments: 6, metalness: 0.6 });
    k.gear('body', sx * 0.32, 0.34, -0.1, 0.12, 8, 0.05, SP.brassHi, 'x');
  }
  k.cyl('body', 0, 0.42, 0.12, 0.045, 0.04, 0.12, SP.ironHi, { radialSegments: 6, metalness: 0.55 });
  // six splayed legs (two paired parts per corner to keep the canonical quartet)
  const corners: Array<[string, number, number]> = [['legFL', 1, 0.24], ['legFR', -1, 0.24], ['legBL', 1, -0.26], ['legBR', -1, -0.26]];
  for (const [name, sx, z] of corners) {
    k.cylBetween(name, sx * 0.26, 0.26, z, sx * 0.44, 0.12, z + 0.14, 0.05, 0.04, SP.ironHi, { radialSegments: 7, metalness: 0.5 });
    k.cylBetween(name, sx * 0.26, 0.26, z, sx * 0.44, 0.12, z - 0.16, 0.05, 0.04, SP.ironHi, { radialSegments: 7, metalness: 0.5 });
    k.ell(name, sx * 0.45, 0.055, z + 0.14, 0.05, 0.055, 0.05, SP.brassLo, { radialSegs: 6, heightSegs: 4, metalness: 0.55 });
    k.ell(name, sx * 0.45, 0.055, z - 0.16, 0.05, 0.055, 0.05, SP.brassLo, { radialSegs: 6, heightSegs: 4, metalness: 0.55 });
  }
  k.cylBetween('tail', 0, 0.3, -0.52, 0, 0.36, -0.72, 0.055, 0.04, SP.copper, { radialSegments: 7, metalness: 0.55 });
  k.ell('tail', 0, 0.37, -0.74, 0.06, 0.06, 0.06, SP.glow, { emissive: true, emissiveIntensity: 1.6, radialSegs: 6, heightSegs: 4 });
  const clips = quadClips({ legs: ['legFL', 'legFR', 'legBL', 'legBR'], tail: 'tail', amp: 0.42, bob: 0.035 });
  return finalizeFauna(k, 'steampunk_fauna_critter_small', 'fauna.critter_small', 'Kumbang Mekanik Kuningan', 'reptile', {
    body: null, legFL: 'body', legFR: 'body', legBL: 'body', legBR: 'body', tail: 'body',
  }, {
    body: { parent: null, pivot: [0, 0.31, 0] }, legFL: { parent: 'body', pivot: [0.26, 0.26, 0.24] }, legFR: { parent: 'body', pivot: [-0.26, 0.26, 0.24] },
    legBL: { parent: 'body', pivot: [0.26, 0.26, -0.26] }, legBR: { parent: 'body', pivot: [-0.26, 0.26, -0.26] }, tail: { parent: 'body', pivot: [0, 0.3, -0.52] },
  }, clips, [1.0, 0.6, 1.4]);
}

/** Clockwork stag — fauna.herbivore_med. */
export function buildHerbivoreMed(): P {
  const k = new SteamKit();
  k.loftHull('body', [
    { z: -0.62, y: 0.98, w: 0.28, h: 0.26 }, { z: -0.25, y: 1.0, w: 0.46, h: 0.42 },
    { z: 0.3, y: 0.98, w: 0.44, h: 0.4 }, { z: 0.55, y: 0.96, w: 0.26, h: 0.24 },
  ], SP.brass, { cornerRadius: 0.2, metalness: 0.48, roughness: 0.42 });
  k.box('body', 0, 1.2, -0.02, 0.34, 0.08, 0.5, SP.brassHi, { bevel: 0.03, metalness: 0.55 });
  k.box('body', 0, 1.24, -0.05, 0.44, 0.06, 0.42, SP.clothRed, { bevel: 0.025, roughness: 0.84 });
  for (const sx of [-1, 1]) {
    k.gear('body', sx * 0.32, 0.98, 0.06, 0.2, 10, 0.06, SP.brassHi, 'x');
    k.rivetsX('body', sx * 0.29, 1.02, -0.32, 0.36, 4, SP.brassLo, 0.028);
  }
  // neck + head
  k.cylBetween('body', 0, 1.06, 0.46, 0, 1.32, 0.64, 0.16, 0.11, SP.brass, { radialSegments: 10, metalness: 0.48, roughness: 0.42 });
  k.torus('body', 0, 1.28, 0.61, 0.12, 0.035, SP.copper, { rot: [0.9, 0, 0], metalness: 0.58 });
  k.box('body', 0, 1.37, 0.72, 0.24, 0.22, 0.36, SP.brassLo, { bevel: 0.055, metalness: 0.48, roughness: 0.44 });
  k.taper('body', 0, 1.24, 0.9, 0.16, 0.24, 0.12, 0.14, 0.14, SP.ironHi, { metalness: 0.5 });
  for (const sx of [-1, 1]) {
    k.ell('body', sx * 0.1, 1.4, 0.895, 0.04, 0.038, 0.03, SP.cyan, { emissive: true, emissiveIntensity: 2.0, radialSegs: 8, heightSegs: 4 });
    // pipe antlers
    k.pipe('body', [[sx * 0.09, 1.48, 0.68], [sx * 0.18, 1.56, 0.62], [sx * 0.27, 1.6, 0.7], [sx * 0.3, 1.56, 0.82]], 0.04, SP.ironHi, { metalness: 0.55 });
    k.pipe('body', [[sx * 0.18, 1.56, 0.62], [sx * 0.26, 1.5, 0.54], [sx * 0.34, 1.54, 0.48]], 0.036, SP.brassHi, { metalness: 0.58 });
    k.ell('body', sx * 0.2, 1.52, 0.8, 0.045, 0.045, 0.045, SP.brassHi, { radialSegs: 6, heightSegs: 4, metalness: 0.62 });
  }
  k.cyl('body', 0.14, 1.16, -0.28, 0.055, 0.05, 0.18, SP.ironHi, { radialSegments: 8, metalness: 0.55 });
  k.smoke('body', 0.14, 1.36, -0.28, 0.06, 2);
  // four long legs
  const legs: Array<[string, number, number]> = [['legFL', 0.2, 0.4], ['legFR', -0.2, 0.4], ['legBL', 0.2, -0.42], ['legBR', -0.2, -0.42]];
  for (const [name, x, z] of legs) {
    k.cylBetween(name, x, 0.86, z, x, 0.46, z + (z > 0 ? 0.05 : -0.05), 0.085, 0.065, SP.brass, { radialSegments: 8, metalness: 0.48, roughness: 0.42 });
    k.ell(name, x, 0.46, z + (z > 0 ? 0.05 : -0.05), 0.08, 0.08, 0.085, SP.brassHi, { radialSegs: 8, heightSegs: 5, metalness: 0.6 });
    k.cylBetween(name, x, 0.46, z + (z > 0 ? 0.05 : -0.05), x, 0.09, z, 0.058, 0.05, SP.ironHi, { radialSegments: 8, metalness: 0.5 });
    k.box(name, x, 0.06, z + 0.05, 0.17, 0.12, 0.24, SP.ironLo, { bevel: 0.03, metalness: 0.45 });
    k.ell(name, x, 0.065, z + 0.16, 0.07, 0.055, 0.05, SP.brassLo, { radialSegs: 6, heightSegs: 4, metalness: 0.58 });
  }
  k.cylBetween('tail', 0, 1.04, -0.62, 0, 0.94, -0.8, 0.055, 0.04, SP.copper, { radialSegments: 7, metalness: 0.55 });
  k.ell('tail', 0, 0.92, -0.83, 0.06, 0.09, 0.06, SP.ironHi, { radialSegs: 6, heightSegs: 4, metalness: 0.5 });
  const clips = quadClips({ legs: ['legFL', 'legFR', 'legBL', 'legBR'], tail: 'tail', amp: 0.46, bob: 0.055 });
  return finalizeFauna(k, 'steampunk_fauna_herbivore_med', 'fauna.herbivore_med', 'Rusa Uap Bertanduk Pipa', 'quadruped', {
    body: null, legFL: 'body', legFR: 'body', legBL: 'body', legBR: 'body', tail: 'body',
  }, {
    body: { parent: null, pivot: [0, 0.98, 0] }, legFL: { parent: 'body', pivot: [0.2, 0.86, 0.4] }, legFR: { parent: 'body', pivot: [-0.2, 0.86, 0.4] },
    legBL: { parent: 'body', pivot: [0.2, 0.86, -0.42] }, legBR: { parent: 'body', pivot: [-0.2, 0.86, -0.42] }, tail: { parent: 'body', pivot: [0, 1.04, -0.62] },
  }, clips, [1.0, 1.6, 1.4]);
}

/** Ornithopter recon drone — fauna.aerial_scout (floating). */
export function buildAerialScout(): P {
  const k = new SteamKit();
  k.loftHull('body', [
    { z: -0.56, y: 0.85, w: 0.24, h: 0.2 }, { z: -0.2, y: 0.86, w: 0.44, h: 0.4 },
    { z: 0.28, y: 0.85, w: 0.36, h: 0.34 }, { z: 0.58, y: 0.82, w: 0.16, h: 0.16 },
  ], SP.brass, { cornerRadius: 0.2, metalness: 0.5, roughness: 0.42 });
  k.ell('body', 0, 0.84, 0.6, 0.13, 0.13, 0.11, SP.brassLo, { radialSegs: 10, heightSegs: 6, metalness: 0.5 });
  k.ell('body', 0, 0.84, 0.69, 0.085, 0.075, 0.05, SP.cyan, { emissive: true, emissiveIntensity: 2.2, radialSegs: 10, heightSegs: 5 });
  k.torus('body', 0, 0.84, 0.66, 0.12, 0.035, SP.copper, { rot: [Math.PI / 2, 0, 0], metalness: 0.6 });
  k.gear('body', 0.25, 0.86, 0.02, 0.16, 10, 0.05, SP.brassHi, 'x');
  k.gear('body', -0.25, 0.86, 0.02, 0.16, 10, 0.05, SP.brassHi, 'x');
  // rotor mast + blades on the spine
  k.cyl('body', 0, 1.02, -0.02, 0.055, 0.045, 0.42, SP.ironHi, { radialSegments: 8, metalness: 0.55 });
  k.torus('body', 0, 1.08, -0.02, 0.14, 0.04, SP.brass, { metalness: 0.6 });
  k.box('body', 0, 1.46, -0.02, 0.98, 0.04, 0.12, SP.woodHi, { bevel: 0.015, rot: [0, 0.35, 0], roughness: 0.7 });
  k.box('body', 0, 1.47, -0.02, 0.98, 0.04, 0.12, SP.brassLo, { bevel: 0.015, rot: [0, -1.22, 0], metalness: 0.56 });
  k.ell('body', 0, 1.47, -0.02, 0.08, 0.07, 0.08, SP.brassHi, { radialSegs: 8, heightSegs: 5, metalness: 0.62 });
  // tail boom + fin
  k.tube('tail', [[0, 0.85, -0.54, 0.052], [0, 0.9, -0.72, 0.046], [0, 0.98, -0.86, 0.04]], SP.ironHi, { radialSegments: 7, metalness: 0.52 });
  k.polyExtrude('tail', [[-0.12, -0.12], [0.16, -0.08], [0.09, 0.06], [0.3, 0.26], [-0.1, 0.16]], 0.05, SP.brassLo, { axis: 'x', pos: [0, 0.88, -0.78], metalness: 0.55, roughness: 0.42 });
  k.gear('tail', 0, 0.9, -0.84, 0.1, 8, 0.07, SP.brassHi, 'x');
  // landing skids
  for (const sx of [-1, 1]) {
    k.pipe('body', [[sx * 0.16, 0.7, 0.26], [sx * 0.22, 0.1, 0.32], [sx * 0.22, 0.07, -0.3], [sx * 0.16, 0.7, -0.28]], 0.04, SP.ironHi, { metalness: 0.52 });
    k.cylBetween('body', sx * 0.22, 0.07, -0.24, sx * 0.22, 0.07, 0.26, 0.045, 0.045, SP.ironLo, { radialSegments: 8 });
  }
  // side wings (flat brass airfoils in X-Z plane)
  k.polyExtrude('wingL', [[0.14, -0.28], [0.44, -0.22], [0.52, 0.02], [0.4, 0.24], [0.14, 0.17]], 0.055, SP.brassHi, { axis: 'y', pos: [0, 0.9, 0], metalness: 0.52, roughness: 0.42 });
  k.polyExtrude('wingR', [[-0.14, -0.28], [-0.44, -0.22], [-0.52, 0.02], [-0.4, 0.24], [-0.14, 0.17]], 0.055, SP.brassHi, { axis: 'y', pos: [0, 0.9, 0], metalness: 0.52, roughness: 0.42 });
  k.cylBetween('wingL', 0.16, 0.93, -0.16, 0.46, 0.93, -0.14, 0.035, 0.035, SP.copper, { radialSegments: 6, metalness: 0.58 });
  k.cylBetween('wingL', 0.16, 0.93, 0.06, 0.44, 0.93, 0.06, 0.035, 0.035, SP.copper, { radialSegments: 6, metalness: 0.58 });
  k.cylBetween('wingR', -0.16, 0.93, -0.16, -0.46, 0.93, -0.14, 0.035, 0.035, SP.copper, { radialSegments: 6, metalness: 0.58 });
  k.cylBetween('wingR', -0.16, 0.93, 0.06, -0.44, 0.93, 0.06, 0.035, 0.035, SP.copper, { radialSegments: 6, metalness: 0.58 });
  k.ell('wingL', 0.5, 0.9, 0.02, 0.06, 0.045, 0.07, SP.glow, { emissive: true, emissiveIntensity: 1.7, radialSegs: 6, heightSegs: 4 });
  k.ell('wingR', -0.5, 0.9, 0.02, 0.06, 0.045, 0.07, SP.glow, { emissive: true, emissiveIntensity: 1.7, radialSegs: 6, heightSegs: 4 });
  const clips = birdClips({ wingL: 'wingL', wingR: 'wingR', tail: 'tail', amp: 0.42 });
  return finalizeFauna(k, 'steampunk_fauna_aerial_scout', 'fauna.aerial_scout', 'Drone Pengintai Ornitopter', 'bird_flying', {
    body: null, wingL: 'body', wingR: 'body', tail: 'body',
  }, {
    body: { parent: null, pivot: [0, 0.86, 0] }, wingL: { parent: 'body', pivot: [0.14, 0.9, 0] }, wingR: { parent: 'body', pivot: [-0.14, 0.9, 0] },
    tail: { parent: 'body', pivot: [0, 0.85, -0.54] },
  }, clips, [1.0, 1.6, 1.4], true);
}

/** Wind-up clockwork pigeon — fauna.bird_small (floating). */
export function buildBirdSmall(): P {
  const k = new SteamKit();
  // body + chest plate
  k.ell('body', 0, 0.62, 0, 0.17, 0.16, 0.31, SP.brass, { radialSegs: 10, heightSegs: 6, metalness: 0.5, roughness: 0.42 });
  k.ell('body', 0, 0.59, 0.1, 0.16, 0.15, 0.2, SP.copper, { radialSegs: 10, heightSegs: 5, metalness: 0.5, roughness: 0.42 });
  // head + beak + eyes
  k.ell('body', 0, 0.82, 0.27, 0.115, 0.12, 0.12, SP.brassHi, { radialSegs: 10, heightSegs: 6, metalness: 0.52 });
  k.cylBetween('body', 0, 0.82, 0.36, 0, 0.79, 0.52, 0.05, 0.022, SP.gold, { radialSegments: 6, metalness: 0.62 });
  k.gear('body', 0, 0.94, 0.24, 0.075, 8, 0.045, SP.brassHi, 'y');
  for (const sx of [-1, 1]) {
    k.ell('body', sx * 0.085, 0.85, 0.35, 0.035, 0.035, 0.028, SP.cyan, { emissive: true, emissiveIntensity: 2.0, radialSegs: 6, heightSegs: 4 });
  }
  // wind-up key on the back
  k.cylBetween('body', 0, 0.76, -0.08, 0, 0.96, -0.14, 0.03, 0.03, SP.ironHi, { radialSegments: 6, metalness: 0.55 });
  k.torus('body', 0.07, 1.0, -0.16, 0.065, 0.028, SP.brassHi, { rot: [Math.PI / 2, 0, 0.4], metalness: 0.62 });
  k.torus('body', -0.07, 1.0, -0.16, 0.065, 0.028, SP.brassHi, { rot: [Math.PI / 2, 0, -0.4], metalness: 0.62 });
  // tucked legs
  for (const sx of [-1, 1]) {
    k.cylBetween('body', sx * 0.07, 0.47, 0.04, sx * 0.08, 0.32, 0.03, 0.025, 0.02, SP.ironHi, { radialSegments: 6 });
    k.box('body', sx * 0.08, 0.31, 0.06, 0.07, 0.03, 0.13, SP.brassLo, { bevel: 0.01 });
  }
  // brass wings
  k.polyExtrude('wingL', [[0.1, -0.2], [0.42, -0.14], [0.5, 0.06], [0.36, 0.22], [0.1, 0.15]], 0.045, SP.brassHi, { axis: 'y', pos: [0, 0.68, 0], metalness: 0.52, roughness: 0.42 });
  k.polyExtrude('wingR', [[-0.1, -0.2], [-0.42, -0.14], [-0.5, 0.06], [-0.36, 0.22], [-0.1, 0.15]], 0.045, SP.brassHi, { axis: 'y', pos: [0, 0.68, 0], metalness: 0.52, roughness: 0.42 });
  for (const sx of [-1, 1]) {
    const w = sx > 0 ? 'wingL' : 'wingR';
    k.cylBetween(w, sx * 0.12, 0.71, -0.12, sx * 0.42, 0.71, -0.08, 0.032, 0.032, SP.copper, { radialSegments: 6, metalness: 0.58 });
    k.cylBetween(w, sx * 0.12, 0.71, 0.05, sx * 0.4, 0.71, 0.07, 0.032, 0.032, SP.copper, { radialSegments: 6, metalness: 0.58 });
    k.ell(w, sx * 0.46, 0.68, 0.08, 0.045, 0.04, 0.055, SP.glow, { emissive: true, emissiveIntensity: 1.6, radialSegs: 6, heightSegs: 4 });
  }
  // fan tail
  k.polyExtrude('tail', [[-0.11, 0.02], [0.13, 0.04], [0.09, -0.14], [0.3, -0.38], [-0.13, -0.22]], 0.045, SP.copper, { axis: 'x', pos: [0, 0.66, -0.26], metalness: 0.52, roughness: 0.42 });
  k.gear('tail', 0, 0.66, -0.31, 0.075, 8, 0.06, SP.brassHi, 'x');
  const clips = birdClips({ wingL: 'wingL', wingR: 'wingR', tail: 'tail', amp: 0.52 });
  return finalizeFauna(k, 'steampunk_fauna_bird_small', 'fauna.bird_small', 'Merpati Mekanik Pegas', 'bird_flying', {
    body: null, wingL: 'body', wingR: 'body', tail: 'body',
  }, {
    body: { parent: null, pivot: [0, 0.62, 0] }, wingL: { parent: 'body', pivot: [0.1, 0.68, 0] }, wingR: { parent: 'body', pivot: [-0.1, 0.68, 0] },
    tail: { parent: 'body', pivot: [0, 0.66, -0.26] },
  }, clips, [1.0, 1.0, 1.4], true);
}
