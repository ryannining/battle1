/**
 * Kerajaan Wei — 5 ambient fauna: panda, wild boar, sika deer, eagle (flying), golden pheasant (floating).
 */
import { WeiKit, WEI, shade, polyRect, type P } from './kit.ts';
import { fitAndGround } from '../v4/contract.ts';
import { kfList, type Key } from './units-base.ts';

function clip(id: string, dur: number, loop: boolean, keys: Key[]): P {
  return { id, duration: dur, loop, frames: 4, keyframes: kfList(4, keys, null) };
}
function deathClip(keys: Key[]): P {
  return { id: 'death', duration: 0.9, loop: false, frames: 3, keyframes: kfList(3, keys, null) };
}
function finishFauna(k: WeiKit, id: string, reg: string, name: string, rigKind: string, target: [number, number, number], parents: Record<string, string | null>, bones: P, customAnimations: P[], ground = true): P {
  const asset = k.finish(id, reg, name, 'prop', rigKind, {
    animations: [], customAnimations, partParents: parents, bones,
  });
  fitAndGround(asset, target, { ground });
  return asset;
}
const mirrorParent = (names: string[]): Record<string, string | null> => Object.fromEntries(names.map((n) => [n, 'body']));

function buildPanda(themeId: string): P {
  const k = new WeiKit();
  // body (white with black shoulder/hip bands)
  k.ell('body', 0, 0.60, -0.05, 0.36, 0.33, 0.50, WEI.white, { roughness: 0.9, radialSegs: 12, heightSegs: 8 });
  k.ell('body', 0, 0.68, 0.22, 0.38, 0.25, 0.24, WEI.black, { roughness: 0.88, radialSegs: 12, heightSegs: 7 });
  k.ell('body', 0, 0.64, -0.30, 0.36, 0.26, 0.22, WEI.black, { roughness: 0.88, radialSegs: 12, heightSegs: 7 });
  k.ell('body', 0, 0.42, 0.02, 0.32, 0.22, 0.42, shade(WEI.white, -0.05), { roughness: 0.9, radialSegs: 10, heightSegs: 6 });
  k.ell('tail', 0, 0.70, -0.57, 0.09, 0.09, 0.08, WEI.white, { roughness: 0.92 });
  // head
  k.ell('head', 0, 0.92, 0.44, 0.25, 0.23, 0.23, WEI.white, { roughness: 0.9, radialSegs: 12, heightSegs: 8 });
  for (const sx of [-1, 1]) {
    k.ell('head', sx * 0.18, 1.12, 0.38, 0.095, 0.095, 0.075, WEI.black, { roughness: 0.88, radialSegs: 8, heightSegs: 5 });
    k.ell('head', sx * 0.095, 0.96, 0.64, 0.075, 0.06, 0.035, WEI.black, { roughness: 0.85, radialSegs: 8, heightSegs: 5 });
    k.ell('head', sx * 0.095, 0.965, 0.665, 0.026, 0.024, 0.02, WEI.white, { roughness: 0.5 });
  }
  k.ell('head', 0, 0.855, 0.62, 0.115, 0.085, 0.10, shade(WEI.white, 0.04), { roughness: 0.9, radialSegs: 10, heightSegs: 6 });
  k.ell('head', 0, 0.885, 0.715, 0.06, 0.045, 0.035, WEI.black, { roughness: 0.8 });
  // legs
  for (const [p, x, z] of [['legFL', 0.22, 0.28], ['legFR', -0.22, 0.28], ['legBL', 0.22, -0.34], ['legBR', -0.22, -0.34]] as Array<[string, number, number]>) {
    k.ell(p, x, 0.22, z, 0.125, 0.22, 0.145, WEI.black, { roughness: 0.88, radialSegs: 9, heightSegs: 6 });
    k.ell(p, x, 0.06, z + 0.05, 0.13, 0.07, 0.16, shade(WEI.black, 0.06), { roughness: 0.88, radialSegs: 9, heightSegs: 5 });
  }
  const A = [
    clip('rest', 2.2, true, [
      { p: { body: [0.01, 0, 0], head: [0, 0.10, 0.02] } },
      { p: { body: [0.03, 0, 0.015], head: [0.06, -0.12, -0.02] } },
      { p: { body: [0.01, 0, 0], head: [0.02, 0.05, 0] } },
      { p: { body: [0.01, 0, 0], head: [0, 0.10, 0.02] } },
    ]),
    clip('move', 0.9, true, [
      { p: { legFL: [0.0, 0, 0], legBR: [0, 0, 0], legFR: [0, 0, 0], legBL: [0, 0, 0], body: [0, 0, 0] } },
      { p: { legFL: [0.42, 0, 0], legBR: [0.42, 0, 0], legFR: [-0.42, 0, 0], legBL: [-0.42, 0, 0], body: [0, 0, 0.05], head: [0, 0, 0] }, rp: [0, 0.025, 0] },
      { p: { legFL: [0, 0, 0], legBR: [0, 0, 0], legFR: [0, 0, 0], legBL: [0, 0, 0], body: [0, 0, 0] }, rp: [0, 0, 0] },
      { p: { legFL: [-0.42, 0, 0], legBR: [-0.42, 0, 0], legFR: [0.42, 0, 0], legBL: [0.42, 0, 0], body: [0, 0, -0.05] }, rp: [0, 0.025, 0] },
    ]),
    clip('attack', 1.0, false, [
      { p: { head: [0.05, 0, 0], body: [0, 0, 0] } },
      { p: { head: [-0.30, 0.10, 0.06], body: [-0.06, 0, 0], legFL: [-0.3, 0, 0] }, rp: [0, 0.05, 0.06] },
      { p: { head: [0.03, -0.05, -0.03], body: [0.02, 0, 0] }, rp: [0, 0, 0.10] },
      { p: { head: [0.08, 0, 0.02], body: [0.01, 0, 0] }, rp: [0, 0, 0.02] },
    ]),
    deathClip([
      { p: { body: [0, 0, 0], head: [0, 0, 0] } },
      { p: { body: [-0.7, 0, 0.25], head: [-0.3, 0, 0], legFL: [-0.5, 0, 0], legFR: [-0.5, 0, 0] }, rp: [0, -0.18, -0.20] },
      { p: { body: [-1.45, 0, 0.30], head: [-0.5, 0, 0], legFL: [-0.9, 0, 0], legFR: [-0.9, 0, 0], legBL: [-0.6, 0, 0], legBR: [-0.6, 0, 0] }, rp: [0, -0.60, -0.36] },
    ]),
  ];
  return finishFauna(k, `${themeId}_fauna_ambient_ground`, 'fauna.ambient_ground', 'Panda Wei', 'quadruped', [1.0, 1.0, 1.4], mirrorParent(['body', 'head', 'tail', 'legFL', 'legFR', 'legBL', 'legBR']), {}, A);
}

function buildBoar(themeId: string): P {
  const k = new WeiKit();
  const fur = '#6b4a30', furD = '#46301f', furL = '#8a6440';
  k.ell('body', 0, 0.52, -0.10, 0.25, 0.25, 0.44, fur, { roughness: 0.92, radialSegs: 12, heightSegs: 8 });
  k.ell('body', 0, 0.65, 0.20, 0.24, 0.21, 0.22, furL, { roughness: 0.92, radialSegs: 10, heightSegs: 6 });
  k.ell('body', 0, 0.73, -0.05, 0.09, 0.11, 0.34, furD, { roughness: 0.94, radialSegs: 8, heightSegs: 5 });
  for (let i = 0; i < 4; i++) k.ell('body', 0, 0.82 - i * 0.03, 0.20 - i * 0.14, 0.07, 0.10, 0.09, furD, { roughness: 0.94, radialSegs: 7, heightSegs: 4 });
  // tail curl
  k.cylBetween('tail', 0, 0.62, -0.52, 0.04, 0.69, -0.60, 0.04, 0.035, furD, { radialSegments: 6 });
  k.cylBetween('tail', 0.04, 0.69, -0.60, 0.11, 0.61, -0.59, 0.035, 0.03, furD, { radialSegments: 6 });
  // head
  k.ell('head', 0, 0.56, 0.44, 0.20, 0.20, 0.23, fur, { roughness: 0.92, radialSegs: 12, heightSegs: 8 });
  k.ell('head', 0, 0.47, 0.68, 0.12, 0.10, 0.13, furD, { roughness: 0.9, radialSegs: 10, heightSegs: 6 });
  k.ell('head', 0, 0.47, 0.81, 0.09, 0.07, 0.035, '#3a2a24', { roughness: 0.7 });
  for (const sx of [-1, 1]) {
    k.ell('head', sx * 0.15, 0.75, 0.38, 0.07, 0.11, 0.05, furD, { roughness: 0.92, radialSegs: 7, heightSegs: 5 });
    k.ell('head', sx * 0.10, 0.64, 0.61, 0.028, 0.028, 0.025, WEI.black, { roughness: 0.5 });
    k.cylBetween('head', sx * 0.10, 0.42, 0.72, sx * 0.16, 0.58, 0.77, 0.032, 0.016, WEI.cream, { radialSegments: 6, roughness: 0.5 });
  }
  for (const [p, x, z] of [['legFL', 0.17, 0.24], ['legFR', -0.17, 0.24], ['legBL', 0.17, -0.34], ['legBR', -0.17, -0.34]] as Array<[string, number, number]>) {
    k.ell(p, x, 0.20, z, 0.085, 0.21, 0.10, furD, { roughness: 0.92, radialSegs: 8, heightSegs: 5 });
    k.ell(p, x, 0.04, z + 0.02, 0.09, 0.05, 0.115, WEI.black, { roughness: 0.7, radialSegs: 8, heightSegs: 4 });
  }
  const A = [
    clip('rest', 1.8, true, [
      { p: { head: [0.06, 0.08, 0], body: [0.01, 0, 0], tail: [0, 0, 0] } },
      { p: { head: [0.28, -0.06, 0.05], body: [0.03, 0, 0.01], tail: [0, 0.3, 0] } },
      { p: { head: [0.05, 0.05, 0], body: [0.01, 0, 0], tail: [0, 0, 0] } },
      { p: { head: [0.06, 0.08, 0], body: [0.01, 0, 0], tail: [0, 0, 0] } },
    ]),
    clip('move', 0.62, true, [
      { p: { legFL: [0, 0, 0], legBR: [0, 0, 0], legFR: [0, 0, 0], legBL: [0, 0, 0], body: [0, 0, 0] } },
      { p: { legFL: [0.6, 0, 0], legBR: [0.6, 0, 0], legFR: [-0.6, 0, 0], legBL: [-0.6, 0, 0], body: [0, 0, 0.05], head: [-0.06, 0, 0] }, rp: [0, 0.035, 0] },
      { p: { legFL: [0, 0, 0], legBR: [0, 0, 0], legFR: [0, 0, 0], legBL: [0, 0, 0], body: [0, 0, 0] } },
      { p: { legFL: [-0.6, 0, 0], legBR: [-0.6, 0, 0], legFR: [0.6, 0, 0], legBL: [0.6, 0, 0], body: [0, 0, -0.05], head: [-0.06, 0, 0] }, rp: [0, 0.035, 0] },
    ]),
    clip('attack', 0.7, false, [
      { p: { head: [0.05, 0, 0], body: [0, 0, 0] } },
      { p: { head: [0.32, 0, 0], body: [0.08, 0, 0], legBL: [-0.3, 0, 0] }, rp: [0, -0.03, -0.10] },
      { p: { head: [-0.05, 0, 0.05], body: [-0.08, 0, 0], legFL: [-0.4, 0, 0] }, rp: [0, 0.08, 0.16] },
      { p: { head: [0.10, 0, 0], body: [0.02, 0, 0] }, rp: [0, 0, 0.05] },
    ]),
    deathClip([
      { p: { body: [0, 0, 0], head: [0, 0, 0] } },
      { p: { body: [-0.65, 0, 0.35], head: [-0.3, 0, 0], legFL: [-0.4, 0, 0], legFR: [-0.4, 0, 0] }, rp: [0, -0.10, -0.18] },
      { p: { body: [-1.35, 0, 0.55], head: [-0.45, 0, 0], legFL: [-0.8, 0, 0], legFR: [-0.8, 0, 0], legBL: [-0.5, 0, 0], legBR: [-0.5, 0, 0] }, rp: [0, -0.34, -0.34] },
    ]),
  ];
  return finishFauna(k, `${themeId}_fauna_critter_small`, 'fauna.critter_small', 'Babi Hutan Wei', 'quadruped', [1.0, 0.6, 1.4], mirrorParent(['body', 'head', 'tail', 'legFL', 'legFR', 'legBL', 'legBR']), {}, A);
}

function buildDeer(themeId: string): P {
  const k = new WeiKit();
  const coat = '#b07a46', coatD = '#8a5a32', belly = '#e3d2b3';
  k.ell('body', 0, 0.98, -0.05, 0.27, 0.29, 0.50, coat, { roughness: 0.9, radialSegs: 12, heightSegs: 8 });
  k.ell('body', 0, 0.82, 0.0, 0.22, 0.20, 0.43, belly, { roughness: 0.9, radialSegs: 10, heightSegs: 6 });
  for (let i = 0; i < 4; i++) for (const sx of [-1, 1]) k.ell('body', sx * 0.16, 1.20 - i * 0.02, 0.18 - i * 0.16, 0.045, 0.03, 0.055, WEI.white, { roughness: 0.85, radialSegs: 6, heightSegs: 4 });
  k.ell('tail', 0, 1.16, -0.56, 0.075, 0.11, 0.06, WEI.white, { roughness: 0.9 });
  // neck + head + antlers
  k.cylBetween('neck', 0, 1.08, 0.34, 0, 1.44, 0.54, 0.155, 0.105, coat, { radialSegments: 10, roughness: 0.9 });
  k.ell('head', 0, 1.50, 0.62, 0.125, 0.13, 0.19, coat, { roughness: 0.9, radialSegs: 10, heightSegs: 6 });
  k.ell('head', 0, 1.43, 0.79, 0.075, 0.072, 0.10, coatD, { roughness: 0.88, radialSegs: 8, heightSegs: 5 });
  k.ell('head', 0, 1.43, 0.88, 0.045, 0.035, 0.025, WEI.black, { roughness: 0.6 });
  for (const sx of [-1, 1]) {
    k.ell('head', sx * 0.15, 1.62, 0.52, 0.045, 0.10, 0.035, coatD, { roughness: 0.9, radialSegs: 7, heightSegs: 5, rot: [0, 0, sx * -0.5] });
    k.ell('head', sx * 0.09, 1.54, 0.75, 0.025, 0.025, 0.02, WEI.black, { roughness: 0.5 });
    // antlers
    const bx = sx * 0.06;
    k.cylBetween('head', bx, 1.60, 0.60, bx + sx * 0.16, 1.92, 0.50, 0.035, 0.028, '#d9c8a6', { radialSegments: 6, roughness: 0.7 });
    k.cylBetween('head', bx + sx * 0.10, 1.80, 0.54, bx + sx * 0.28, 2.12, 0.60, 0.03, 0.022, '#d9c8a6', { radialSegments: 6, roughness: 0.7 });
    k.cylBetween('head', bx + sx * 0.16, 1.92, 0.50, bx + sx * 0.30, 2.06, 0.38, 0.028, 0.02, '#d9c8a6', { radialSegments: 6, roughness: 0.7 });
    k.cylBetween('head', bx + sx * 0.12, 1.83, 0.52, bx + sx * 0.08, 2.06, 0.42, 0.025, 0.02, '#d9c8a6', { radialSegments: 6, roughness: 0.7 });
  }
  for (const [p, x, z] of [['legFL', 0.15, 0.28], ['legFR', -0.15, 0.28], ['legBL', 0.16, -0.34], ['legBR', -0.16, -0.34]] as Array<[string, number, number]>) {
    k.cylBetween(p, x, 0.86, z, x, 0.34, z, 0.075, 0.05, coat, { radialSegments: 8, roughness: 0.9 });
    k.cylBetween(p, x, 0.34, z, x, 0.07, z + 0.01, 0.045, 0.04, coatD, { radialSegments: 8, roughness: 0.9 });
    k.ell(p, x, 0.045, z + 0.035, 0.055, 0.045, 0.075, WEI.black, { roughness: 0.7, radialSegs: 7, heightSegs: 4 });
  }
  const A = [
    clip('rest', 2.0, true, [
      { p: { neck: [0.04, 0, 0], head: [0.05, 0.10, 0], body: [0, 0, 0] } },
      { p: { neck: [0.22, 0.06, 0.03], head: [0.16, -0.12, 0], body: [0.02, 0, 0.01] } },
      { p: { neck: [-0.04, 0, 0], head: [-0.05, 0.08, 0], body: [0, 0, 0] } },
      { p: { neck: [0.04, 0, 0], head: [0.05, 0.10, 0], body: [0, 0, 0] } },
    ]),
    clip('move', 0.8, true, [
      { p: { legFL: [0, 0, 0], legBR: [0, 0, 0], legFR: [0, 0, 0], legBL: [0, 0, 0], body: [0, 0, 0], neck: [0, 0, 0] } },
      { p: { legFL: [0.5, 0, 0], legBR: [0.5, 0, 0], legFR: [-0.5, 0, 0], legBL: [-0.5, 0, 0], body: [0.03, 0, 0.04], neck: [0.06, 0, 0] }, rp: [0, 0.05, 0] },
      { p: { legFL: [0, 0, 0], legBR: [0, 0, 0], legFR: [0, 0, 0], legBL: [0, 0, 0], body: [0, 0, 0], neck: [0, 0, 0] } },
      { p: { legFL: [-0.5, 0, 0], legBR: [-0.5, 0, 0], legFR: [0.5, 0, 0], legBL: [0.5, 0, 0], body: [0.03, 0, -0.04], neck: [0.06, 0, 0] }, rp: [0, 0.05, 0] },
    ]),
    clip('attack', 0.9, false, [
      { p: { body: [0, 0, 0], legFL: [0, 0, 0], legFR: [0, 0, 0], neck: [0, 0, 0] } },
      { p: { body: [-0.38, 0, 0], legFL: [-0.5, 0, 0], legFR: [-0.5, 0, 0], neck: [0.1, 0, 0], head: [-0.2, 0, 0] }, rp: [0, 0.08, -0.06] },
      { p: { body: [0.10, 0, 0], legFL: [-0.25, 0, 0], legFR: [-0.25, 0, 0], neck: [0.3, 0, 0], head: [0.2, 0, 0] }, rp: [0, 0, 0.12] },
      { p: { body: [0, 0, 0], legFL: [0, 0, 0], legFR: [0, 0, 0], neck: [0.02, 0, 0] }, rp: [0, 0, 0.02] },
    ]),
    deathClip([
      { p: { body: [0, 0, 0], neck: [0, 0, 0], legFL: [0, 0, 0], legFR: [0, 0, 0] } },
      { p: { body: [-0.65, 0, 0.30], neck: [-0.2, 0, 0], legFL: [-0.4, 0, 0], legFR: [-0.4, 0, 0] }, rp: [0, -0.22, -0.20] },
      { p: { body: [-1.35, 0, 0.45], neck: [-0.4, 0, 0], legFL: [-0.9, 0, 0], legFR: [-0.9, 0, 0], legBL: [-0.5, 0, 0], legBR: [-0.5, 0, 0] }, rp: [0, -0.72, -0.38] },
    ]),
  ];
  return finishFauna(k, `${themeId}_fauna_herbivore_med`, 'fauna.herbivore_med', 'Rusa Sika Wei', 'quadruped', [1.0, 1.6, 1.4], { body: null, neck: 'body', head: 'neck', tail: 'body', legFL: 'body', legFR: 'body', legBL: 'body', legBR: 'body' }, {}, A);
}

function buildEagle(themeId: string): P {
  const k = new WeiKit();
  const brown = '#6b4b31', brownD = '#3f2b1c', golden = '#c99a45';
  k.ell('body', 0, 0.95, 0, 0.22, 0.21, 0.48, brown, { roughness: 0.88, radialSegs: 12, heightSegs: 8 });
  k.ell('body', 0, 0.88, 0.22, 0.17, 0.16, 0.24, WEI.white, { roughness: 0.88, radialSegs: 10, heightSegs: 6 });
  // wings raised in V (pivot at shoulder)
  for (const sx of [-1, 1]) {
    const part = sx > 0 ? 'wingL' : 'wingR';
    k.polySweep(part, polyRect(0.46, 0.12), [
      { x: sx * 0.14, y: 1.02, z: 0.06, sx: 1.0, sy: 1.0, twist: 0 },
      { x: sx * 0.42, y: 1.20, z: 0.02, sx: 1.0, sy: 0.92, twist: 0 },
      { x: sx * 0.66, y: 1.42, z: -0.06, sx: 0.74, sy: 0.72, twist: 0 },
      { x: sx * 0.80, y: 1.62, z: -0.12, sx: 0.50, sy: 0.55, twist: 0 },
    ], brown, { smooth: true, subdivisions: 5, roughness: 0.88 });
    for (let i = 0; i < 4; i++) {
      const t = i / 3;
      k.pbox(part, sx * (0.34 + t * 0.46), 1.18 + t * 0.40, -0.04 - t * 0.10, 0.26, 0.05, 0.12, i % 2 === 0 ? brownD : brown, { rot: [0, 0, sx * 0.55], roughness: 0.9 });
    }
    // talons tucked under body
    k.cylBetween('legL', sx * 0.09, 0.80, 0.14, sx * 0.09, 0.68, 0.32, 0.045, 0.035, golden, { radialSegments: 6, roughness: 0.7 });
    for (const cx of [-0.045, 0, 0.045]) k.cylBetween('legL', sx * 0.09 + cx, 0.68, 0.32, sx * 0.09 + cx * 1.6, 0.60, 0.42, 0.022, 0.012, WEI.black, { radialSegments: 5 });
  }
  // white head + hooked golden beak
  k.ell('head', 0, 1.12, 0.42, 0.145, 0.145, 0.155, WEI.white, { roughness: 0.88, radialSegs: 12, heightSegs: 8 });
  k.cylBetween('head', 0, 1.10, 0.53, 0, 1.055, 0.71, 0.065, 0.03, golden, { radialSegments: 8, roughness: 0.55 });
  k.ell('head', 0, 1.02, 0.72, 0.03, 0.04, 0.03, shade(golden, -0.15), { roughness: 0.55 });
  for (const sx of [-1, 1]) {
    k.ell('head', sx * 0.095, 1.16, 0.50, 0.028, 0.03, 0.022, WEI.black, { roughness: 0.4 });
    k.ell('head', sx * 0.10, 1.18, 0.535, 0.045, 0.035, 0.03, golden, { roughness: 0.6 });
  }
  // white fan tail
  k.ell('tail', 0, 0.965, -0.50, 0.18, 0.055, 0.24, WEI.white, { roughness: 0.88, radialSegs: 10, heightSegs: 5 });
  for (let i = -1; i <= 1; i++) k.pbox('tail', i * 0.09, 0.96, -0.62, 0.07, 0.04, 0.24, i % 2 === 0 ? WEI.white : shade(WEI.white, -0.08), { rot: [0, i * 0.22, 0], roughness: 0.9 });
  const A = [
    clip('rest', 2.4, true, [
      { p: { wingL: [0, 0, 0.04], wingR: [0, 0, -0.04], head: [0, 0.10, 0] } },
      { p: { wingL: [0, 0, 0.16], wingR: [0, 0, -0.16], head: [0.04, -0.14, 0], body: [0, 0, 0.02] }, rp: [0, 0.05, 0] },
      { p: { wingL: [0, 0, 0.02], wingR: [0, 0, -0.02], head: [-0.03, 0.06, 0] } },
      { p: { wingL: [0, 0, 0.04], wingR: [0, 0, -0.04], head: [0, 0.10, 0] } },
    ]),
    clip('move', 0.7, true, [
      { p: { wingL: [0, 0, 0.10], wingR: [0, 0, -0.10], body: [0.02, 0, 0] }, rp: [0, 0, 0] },
      { p: { wingL: [0, 0, 0.62], wingR: [0, 0, -0.62], body: [-0.04, 0, 0], tail: [0.12, 0, 0] }, rp: [0, 0.12, 0] },
      { p: { wingL: [0, 0, 0.02], wingR: [0, 0, -0.02], body: [0.02, 0, 0] }, rp: [0, 0.02, 0] },
      { p: { wingL: [0, 0, -0.38], wingR: [0, 0, 0.38], body: [0.06, 0, 0], tail: [-0.10, 0, 0] }, rp: [0, -0.08, 0] },
    ]),
    clip('attack', 0.8, false, [
      { p: { wingL: [0, 0, 0.1], wingR: [0, 0, -0.1], body: [0, 0, 0] } },
      { p: { wingL: [0, 0, 0.85], wingR: [0, 0, -0.85], body: [-0.2, 0, 0], neck: [0, 0, 0] }, rp: [0, 0.25, -0.05] },
      { p: { wingL: [0, -0.5, -0.15], wingR: [0, 0.5, 0.15], body: [0.45, 0, 0], head: [0.25, 0, 0], legL: [0, 0, 0] }, rp: [0, 0.02, 0.22] },
      { p: { wingL: [0, 0, 0.2], wingR: [0, 0, -0.2], body: [0.08, 0, 0] }, rp: [0, 0.06, 0.08] },
    ]),
    deathClip([
      { p: { wingL: [0, 0, 0.1], wingR: [0, 0, -0.1], body: [0, 0, 0] } },
      { p: { wingL: [0, 0, -0.5], wingR: [0, 0, 0.4], body: [-0.7, 0, 0.3], head: [-0.3, 0, 0] }, rp: [0, -0.15, -0.15] },
      { p: { wingL: [0, 0, -1.1], wingR: [0, 0, 0.9], body: [-1.35, 0, 0.5], head: [-0.5, 0, 0], legL: [-0.6, 0, 0] }, rp: [0, -0.55, -0.30] },
    ]),
  ];
  // talons were authored on legL for both sides; keep single legL part in parents
  const parents = { body: null, head: 'body', wingL: 'body', wingR: 'body', tail: 'body', legL: 'body' };
  return finishFauna(k, `${themeId}_fauna_aerial_scout`, 'fauna.aerial_scout', 'Elang Pengintai Wei', 'bird_flying', [1.3, 1.6, 1.4], parents, {}, A, true);
}

function buildPheasant(themeId: string): P {
  const k = new WeiKit();
  const gold = '#d9a531', red = '#b8362a', blue = '#2c56a0', green = '#3f7a4e';
  k.ell('body', 0, 0.64, 0.0, 0.21, 0.21, 0.35, gold, { roughness: 0.86, radialSegs: 12, heightSegs: 8 });
  k.ell('body', 0, 0.52, 0.10, 0.16, 0.12, 0.22, red, { roughness: 0.86, radialSegs: 10, heightSegs: 6 });
  for (const sx of [-1, 1]) {
    const part = sx > 0 ? 'wingL' : 'wingR';
    k.ell(part, sx * 0.19, 0.66, -0.04, 0.06, 0.16, 0.26, blue, { roughness: 0.84, radialSegs: 9, heightSegs: 6, rot: [0.1, 0, sx * 0.12] });
    k.ell(part, sx * 0.20, 0.60, -0.20, 0.045, 0.10, 0.16, green, { roughness: 0.86, radialSegs: 8, heightSegs: 5, rot: [0.2, 0, sx * 0.1] });
    // legs
    const leg = sx > 0 ? 'legL' : 'legR';
    k.cylBetween(leg, sx * 0.08, 0.46, 0.0, sx * 0.08, 0.16, 0.02, 0.035, 0.03, '#c9a250', { radialSegments: 6, roughness: 0.7 });
    for (let t = -1; t <= 1; t++) k.cylBetween(leg, sx * 0.08, 0.15, 0.02, sx * 0.08 + t * 0.07, 0.13, 0.14, 0.026, 0.018, '#c9a250', { radialSegments: 5, roughness: 0.7 });
  }
  // neck + head + crest + beak
  k.cylBetween('neck', 0, 0.72, 0.20, 0, 0.99, 0.32, 0.10, 0.075, gold, { radialSegments: 9, roughness: 0.86 });
  k.ell('neck', 0, 1.02, 0.35, 0.085, 0.085, 0.10, green, { roughness: 0.84, radialSegs: 9, heightSegs: 6 });
  k.ell('head', 0, 1.07, 0.39, 0.085, 0.085, 0.105, gold, { roughness: 0.84, radialSegs: 9, heightSegs: 6 });
  for (let i = 0; i < 3; i++) k.ell('head', (i - 1) * 0.045, 1.17 + (i === 1 ? 0.03 : 0), 0.37, 0.026, 0.065, 0.03, i === 1 ? red : gold, { roughness: 0.86, radialSegs: 6, heightSegs: 4 });
  k.cylBetween('head', 0, 1.06, 0.47, 0, 1.045, 0.60, 0.04, 0.016, '#e7c36a', { radialSegments: 6, roughness: 0.5 });
  for (const sx of [-1, 1]) {
    k.ell('head', sx * 0.07, 1.10, 0.44, 0.02, 0.022, 0.018, WEI.black, { roughness: 0.4 });
    k.ell('head', sx * 0.065, 1.0, 0.42, 0.025, 0.05, 0.022, red, { roughness: 0.86 });
  }
  // long patterned tail feathers
  for (let i = 0; i < 3; i++) {
    const ox = (i - 1) * 0.06;
    k.polySweep('tail', polyRect(0.19, 0.075), [
      { x: ox, y: 0.56, z: -0.28, sx: 1.0, sy: 1.0, twist: 0 },
      { x: ox * 1.4, y: 0.72, z: -0.56, sx: 1.0, sy: 0.9, twist: 0 },
      { x: ox * 1.8, y: 0.92, z: -0.84, sx: 0.85, sy: 0.8, twist: 0 },
      { x: ox * 2.1, y: 1.12, z: -1.06, sx: 0.60, sy: 0.65, twist: 0 },
    ], i === 1 ? red : gold, { smooth: true, subdivisions: 5, roughness: 0.86 });
  }
  for (let i = 0; i < 4; i++) {
    const t = i / 3;
    k.ell('tail', 0, 0.66 + t * 0.36, -0.40 - t * 0.52, 0.10, 0.05, 0.08, i % 2 === 0 ? blue : green, { roughness: 0.85, radialSegs: 7, heightSegs: 4 });
  }
  const A = [
    clip('rest', 2.0, true, [
      { p: { head: [0, 0.15, 0], tail: [0, 0.06, 0], body: [0, 0, 0] } },
      { p: { head: [0.18, -0.10, 0.03], tail: [-0.05, -0.06, 0.04], body: [0.02, 0, 0.02] } },
      { p: { head: [-0.05, 0.08, 0], tail: [0.02, 0.03, 0], body: [0, 0, 0] } },
      { p: { head: [0, 0.15, 0], tail: [0, 0.06, 0], body: [0, 0, 0] } },
    ]),
    clip('move', 0.55, true, [
      { p: { legL: [0, 0, 0], legR: [0, 0, 0], wingL: [0, 0, 0.05], wingR: [0, 0, -0.05], tail: [0, 0, 0] } },
      { p: { legL: [0.5, 0, 0], legR: [-0.5, 0, 0], wingL: [0, 0, 0.45], wingR: [0, 0, -0.45], tail: [0.1, 0, 0.05] }, rp: [0, 0.05, 0] },
      { p: { legL: [0, 0, 0], legR: [0, 0, 0], wingL: [0, 0, 0.05], wingR: [0, 0, -0.05], tail: [0, 0, 0] }, rp: [0, 0, 0] },
      { p: { legL: [-0.5, 0, 0], legR: [0.5, 0, 0], wingL: [0, 0, -0.35], wingR: [0, 0, 0.35], tail: [-0.1, 0, -0.05] }, rp: [0, 0.05, 0] },
    ]),
    clip('attack', 0.6, false, [
      { p: { head: [0, 0, 0], neck: [0, 0, 0] } },
      { p: { head: [-0.25, 0, 0], neck: [-0.2, 0, 0], tail: [0, 0, 0] }, rp: [0, 0.02, -0.05] },
      { p: { head: [0.55, 0, 0], neck: [0.35, 0, 0], tail: [0.15, 0, 0] }, rp: [0, 0, 0.14] },
      { p: { head: [0.12, 0, 0], neck: [0.08, 0, 0] }, rp: [0, 0, 0.04] },
    ]),
    deathClip([
      { p: { body: [0, 0, 0], head: [0, 0, 0], wingL: [0, 0, 0], wingR: [0, 0, 0] } },
      { p: { body: [-0.7, 0, 0.35], head: [-0.3, 0, 0], wingL: [0, 0, 0.5], wingR: [0, 0, -0.5], tail: [0.3, 0, 0] }, rp: [0, -0.12, -0.12] },
      { p: { body: [-1.35, 0, 0.55], head: [-0.5, 0, 0], wingL: [0, 0, 1.0], wingR: [0, 0, -1.0], tail: [0.5, 0, 0] }, rp: [0, -0.38, -0.26] },
    ]),
  ];
  const parents = { body: null, head: 'body', neck: 'body', tail: 'body', wingL: 'body', wingR: 'body', legL: 'body', legR: 'body' };
  return finishFauna(k, `${themeId}_fauna_bird_small`, 'fauna.bird_small', 'Kuau Emas Wei', 'bird_flying', [1.0, 1.0, 1.4], parents, {}, A, false);
}

export function buildFauna(themeId: string): P[] {
  return [buildPanda(themeId), buildBoar(themeId), buildDeer(themeId), buildEagle(themeId), buildPheasant(themeId)];
}
