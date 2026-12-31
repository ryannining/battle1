/**
 * Kerajaan Doraemon — flora (official tree-v4 tool), grass, rocks, fauna.
 */
import { V4Kit, steamPuffs } from '../v4/kit.ts';
import type { P } from '../v4/kit.ts';
import { fitAndGround } from '../v4/contract.ts';
import { buildV4TreeEntry } from '../v4/tree.ts';
import { C, shade, rng, anim, doraHead, polyCircle, polyStar, polyRect } from './kit.ts';

const THEME = 'kerajaan_doraemon';

export const treeSpecs = [
  { registryId: 'prop.flora.tall', preset: 'Blue Spruce', name: 'Pohon Pinus Doraemon', params: { seed: 7551, bark: '#6b4a33', leaf: '#2f7a68', tips: '#7fd0b6' } },
  { registryId: 'prop.flora.bloom', preset: 'Cherry Bloom', name: 'Pohon Sakura Doraemon', params: { seed: 9845, bark: '#7d5647', leaf: '#f2a0c0', tips: '#ffe3f0' } },
  { registryId: 'prop.flora.canopy', preset: 'English Oak', name: 'Pohon Kanopi Doraemon', params: { seed: 3347, bark: '#704f3a', leaf: '#3f9a4d', tips: '#8fd68a' } },
  { registryId: 'prop.flora.dry', preset: 'Dead / Dry Snag', name: 'Pohon Kering Doraemon', params: { seed: 5193, bark: '#6d5643' } },
  { registryId: 'prop.flora.spreading', preset: 'Weeping Willow', name: 'Pohon Rindang Doraemon', params: { seed: 1379, bark: '#6e5140', leaf: '#5aa85b', tips: '#a9e3a0' } },
  { registryId: 'prop.flora.stalks', preset: 'Bamboo Grove', name: 'Rumpun Bambu Doraemon', params: { seed: 7112, bark: '#6a8f4b', leaf: '#6bbf59', tips: '#c6f0a2' } },
];

export function buildTrees(): Array<{ asset: P; entry: P }> {
  return treeSpecs.map((t) => buildV4TreeEntry({ themeId: THEME, registryId: t.registryId, preset: t.preset, name: t.name, params: t.params }));
}

function idleAnim(part: string, amp = 0.05, freq = 0.8): P[] {
  return [{ name: 'idle', tracks: [{ part, axis: 'rotZ', amp, freq }] }];
}

export function buildGrassTuft(): P {
  const k = new V4Kit();
  const r = rng(3101);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const x = Math.cos(a) * 0.18, z = Math.sin(a) * 0.18;
    const h = 0.45 + r() * 0.25;
    k.polySweep('blades', polyRect(0.11, 0.055, 0.016, 2), [
      { x, y: 0.0, z, sx: 1.0, sy: 1.0 },
      { x: x * 1.35, y: h * 0.6, z: z * 1.35, sx: 0.75, sy: 0.75 },
      { x: x * 1.7, y: h, z: z * 1.7, sx: 0.42, sy: 0.42 },
    ], i % 3 === 0 ? C.greenHi : i % 3 === 1 ? C.green : C.greenLo, { roughness: 0.85 });
  }
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1 + 0.5;
    k.ell('blades', Math.cos(a) * 0.2, 0.56 + i * 0.03, Math.sin(a) * 0.2, 0.075, 0.055, 0.075, i === 1 ? C.cyanGlow : C.pink, { radialSegs: 6, heightSegs: 4 });
  }
  const asset = k.finish('kerajaan_doraemon_prop_grass_tuft', 'prop.grass.tuft', 'Rumput Doraemon', 'prop', 'vegetation', {
    partParents: { blades: null }, bones: {}, animations: idleAnim('blades', 0.05, 0.9), customAnimations: [],
  });
  fitAndGround(asset);
  return asset;
}

export function buildGrassTall(): P {
  const k = new V4Kit();
  const r = rng(3202);
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + 0.2;
    const x = Math.cos(a) * 0.16, z = Math.sin(a) * 0.16;
    const h = 0.72 + r() * 0.28;
    k.polySweep('blades', polyStar(0.09, 0.045, 4), [
      { x, y: 0.0, z, sx: 1.0, sy: 1.0 },
      { x: x * 1.5, y: h * 0.55, z: z * 1.5, sx: 0.7, sy: 0.7 },
      { x: x * 2.0, y: h, z: z * 2.0, sx: 0.42, sy: 0.42 },
    ], i % 4 === 0 ? C.greenHi : i % 4 === 1 ? C.cyan : C.green, { roughness: 0.85 });
  }
  // reed seed heads (blue/white Doraemon colors)
  for (let i = 0; i < 4; i++) {
    const a = i * 1.6;
    const x = Math.cos(a) * 0.26, z = Math.sin(a) * 0.26;
    k.cyl('blades', x, 0.45, z, 0.045, 0.035, 0.42, C.greenLo, { radialSegments: 5 });
    k.ell('blades', x, 0.92, z, 0.075, 0.11, 0.075, i % 2 ? C.blueHi : C.white, { radialSegs: 6, heightSegs: 4 });
  }
  const asset = k.finish('kerajaan_doraemon_prop_grass_tall', 'prop.grass.tall', 'Semak Tinggi Doraemon', 'prop', 'vegetation', {
    partParents: { blades: null }, bones: {}, animations: idleAnim('blades', 0.06, 0.75), customAnimations: [],
  });
  fitAndGround(asset);
  return asset;
}

function rockBlob(k: V4Kit, part: string, x: number, y: number, z: number, rx: number, ry: number, rz: number, seed: number, col = C.stoneBlue): void {
  const r = rng(seed);
  k.polyLathe(part, x, z, [
    [rx * 0.72, 0], [rx * 1.02, ry * 0.32], [rx * 0.96, ry * 0.62], [rx * 0.68, ry * 0.88], [rx * 0.3, ry], [rx * 0.08, ry * 1.02],
  ], col, { y0: y, radialSegments: 7, roughness: 0.9, metalness: 0.05, texture: { kind: 'stone', scale: 1.1, strength: 0.55 } });
  // faceted accent chips
  for (let i = 0; i < 3; i++) {
    const a = r() * Math.PI * 2;
    k.ell(part, x + Math.cos(a) * rx * 0.72, y + ry * (0.3 + r() * 0.4), z + Math.sin(a) * rz * 0.72, rx * 0.3, ry * 0.26, rz * 0.3, shade(col, i % 2 ? 0.12 : -0.12), { radialSegs: 5, heightSegs: 4, roughness: 0.9 });
  }
}

export function buildRockSmall(): P {
  const k = new V4Kit();
  rockBlob(k, 'rock', 0, 0, 0, 0.34, 0.46, 0.30, 11, C.stoneBlue);
  rockBlob(k, 'rock', 0.24, 0, 0.14, 0.20, 0.25, 0.18, 12, C.stoneLo);
  rockBlob(k, 'rock', -0.2, 0, -0.12, 0.16, 0.2, 0.16, 13, C.blueLo);
  const asset = k.finish('kerajaan_doraemon_prop_rock_small', 'prop.rock.small', 'Batu Kecil Doraemon', 'prop', 'prop_static', { partParents: { rock: null }, bones: {}, animations: [], customAnimations: [] });
  fitAndGround(asset);
  return asset;
}

export function buildRockCluster(): P {
  const k = new V4Kit();
  rockBlob(k, 'rock', 0, 0, 0, 0.42, 0.62, 0.40, 21, C.stoneBlue);
  rockBlob(k, 'rock', 0.36, 0, 0.18, 0.28, 0.42, 0.26, 22, C.stoneLo);
  rockBlob(k, 'rock', -0.32, 0, 0.22, 0.24, 0.35, 0.24, 23, C.blueLo);
  rockBlob(k, 'rock', 0.1, 0, -0.32, 0.22, 0.3, 0.22, 24, C.stoneBlue);
  rockBlob(k, 'rock', -0.36, 0, -0.24, 0.16, 0.22, 0.16, 25, C.stone);
  k.ell('rock', 0.3, 0.32, 0.1, 0.22, 0.13, 0.2, C.green, { roughness: 0.9, radialSegs: 6, heightSegs: 4 });
  const asset = k.finish('kerajaan_doraemon_prop_rock_cluster', 'prop.rock.cluster', 'Gugusan Batu Doraemon', 'prop', 'prop_static', { partParents: { rock: null }, bones: {}, animations: [], customAnimations: [] });
  fitAndGround(asset);
  return asset;
}

export function buildRockBoulder(): P {
  const k = new V4Kit();
  rockBlob(k, 'rock', 0, 0, 0, 0.82, 1.32, 0.78, 31, C.stoneBlue);
  rockBlob(k, 'rock', 0.62, 0, 0.3, 0.44, 0.66, 0.42, 32, C.stoneLo);
  rockBlob(k, 'rock', -0.55, 0, -0.28, 0.36, 0.5, 0.34, 33, C.blueLo);
  k.ell('rock', 0.0, 1.26, 0.05, 0.46, 0.2, 0.42, C.green, { roughness: 0.9, radialSegs: 7, heightSegs: 4 });
  k.ell('rock', 0.28, 1.06, 0.5, 0.24, 0.14, 0.2, C.greenHi, { roughness: 0.9, radialSegs: 6, heightSegs: 4 });
  const asset = k.finish('kerajaan_doraemon_prop_rock_boulder', 'prop.rock.boulder', 'Batu Besar Doraemon', 'prop', 'prop_static', { partParents: { rock: null }, bones: {}, animations: [], customAnimations: [] });
  fitAndGround(asset);
  return asset;
}

export function buildRockSlab(): P {
  const k = new V4Kit();
  const r = rng(4141);
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const rad = 0.44 + (r() - 0.5) * 0.14;
    pts.push([Math.cos(a) * rad, Math.sin(a) * rad]);
  }
  k.polyExtrude('rock', pts, 0.3, C.stoneBlue, { axis: 'y', pos: [0, 0.28, 0], roughness: 0.9, texture: { kind: 'stone', scale: 1.0, strength: 0.55 } });
  k.polyExtrude('rock', pts.map(([u, v]) => [u * 0.72 + 0.06, v * 0.72 - 0.04] as [number, number]), 0.14, C.stoneLo, { axis: 'y', pos: [0, 0.49, 0], roughness: 0.9, texture: { kind: 'stone', scale: 0.9, strength: 0.5 } });
  k.ell('rock', 0.14, 0.30, 0.34, 0.16, 0.08, 0.12, C.green, { roughness: 0.9, radialSegs: 6, heightSegs: 4 });
  const asset = k.finish('kerajaan_doraemon_prop_rock_slab', 'prop.rock.slab', 'Batu Pipih Doraemon', 'prop', 'prop_static', { partParents: { rock: null }, bones: {}, animations: [], customAnimations: [] });
  fitAndGround(asset);
  return asset;
}

export function buildRockSpire(): P {
  const k = new V4Kit();
  k.polySweep('rock', polyStar(0.5, 0.34, 6), [
    { x: 0, y: 0, z: 0, sx: 1.0, sy: 1.0 },
    { x: 0.04, y: 0.55, z: 0.03, sx: 0.86, sy: 0.86 },
    { x: -0.03, y: 1.1, z: -0.02, sx: 0.6, sy: 0.6 },
    { x: 0.02, y: 1.45, z: 0.02, sx: 0.3, sy: 0.3 },
    { x: 0, y: 1.72, z: 0, sx: 0.1, sy: 0.1 },
  ], C.stoneBlue, { smooth: true, subdivisions: 10, roughness: 0.9, texture: { kind: 'stone', scale: 1.0, strength: 0.6 } });
  k.ell('rock', 0.16, 0.33, 0.14, 0.16, 0.22, 0.14, C.stoneLo, { radialSegs: 6, heightSegs: 4 });
  const asset = k.finish('kerajaan_doraemon_prop_rock_spire', 'prop.rock.spire', 'Batu Tegak Doraemon', 'prop', 'prop_static', { partParents: { rock: null }, bones: {}, animations: [], customAnimations: [] });
  fitAndGround(asset);
  return asset;
}

// ---------- fauna ----------

function doraCritterHead(k: V4Kit, part: string, x: number, y: number, z: number, s: number): void {
  k.ell(part, x, y, z, 0.30 * s, 0.27 * s, 0.28 * s, C.blue, { top: C.blueHi, bot: C.blueLo, radialSegs: 10, heightSegs: 6 });
  k.ell(part, x, y - 0.02 * s, z + 0.11 * s, 0.235 * s, 0.19 * s, 0.17 * s, C.white, { top: '#ffffff', bot: C.whiteLo, radialSegs: 10, heightSegs: 5 });
  k.ell(part, x, y, z + 0.29 * s, 0.05 * s, 0.045 * s, 0.045 * s, C.red, { radialSegs: 6, heightSegs: 4 });
  for (const sx of [-1, 1]) {
    k.ell(part, x + sx * 0.09 * s, y + 0.08 * s, z + 0.25 * s, 0.06 * s, 0.075 * s, 0.04 * s, C.white, { radialSegs: 7, heightSegs: 4 });
    k.ell(part, x + sx * 0.08 * s, y + 0.08 * s, z + 0.29 * s, 0.026 * s, 0.04 * s, 0.02 * s, C.ink, { radialSegs: 5, heightSegs: 3 });
    // blue round ears
    k.ell(part, x + sx * 0.19 * s, y + 0.22 * s, z - 0.03 * s, 0.11 * s, 0.13 * s, 0.09 * s, C.blue, { top: C.blueHi, bot: C.blueLo, radialSegs: 7, heightSegs: 4 });
  }
  k.torus(part, x, y - 0.25 * s, z, 0.18 * s, 0.038 * s, C.red, { roughness: 0.55 });
  k.ell(part, x, y - 0.27 * s, z + 0.19 * s, 0.06 * s, 0.062 * s, 0.055 * s, C.bell, { top: C.goldHi, bot: C.gold, metalness: 0.55, radialSegs: 7, heightSegs: 4 });
}

function finishFauna(k: V4Kit, id: string, registryId: string, name: string, rigKind: string, parents: P, bones: P, customs: P[], ground: boolean, target?: [number, number, number]): P {
  const asset = k.finish(id, registryId, name, 'prop', rigKind, {
    partParents: parents, bones, animations: [], customAnimations: customs,
  });
  if (ground) fitAndGround(asset, target);
  return asset;
}

export function buildFaunaAmbientGround(): P {
  const k = new V4Kit();
  // robo-cat quadruped (Doraemon mechanical pet)
  k.ell('body', 0, 0.56, 0, 0.34, 0.30, 0.50, C.blue, { top: C.blueHi, bot: C.blueLo, radialSegs: 10, heightSegs: 6 });
  k.ell('body', 0, 0.52, 0.16, 0.24, 0.23, 0.36, C.white, { top: '#ffffff', bot: C.whiteLo, radialSegs: 9, heightSegs: 5 });
  doraCritterHead(k, 'body', 0, 0.82, 0.50, 0.9);
  // 4 legs
  for (const [name, x, z] of [['legFL', 0.22, 0.34], ['legFR', -0.22, 0.34], ['legBL', 0.22, -0.34], ['legBR', -0.22, -0.34]] as Array<[string, number, number]>) {
    k.cylBetween(name, x, 0.46, z, x, 0.10, z, 0.10, 0.085, C.blueLo, { radialSegments: 8 });
    k.ell(name, x, 0.06, z + 0.04, 0.115, 0.07, 0.15, C.white, { radialSegs: 7, heightSegs: 4 });
  }
  // tail with red ball
  k.tube('tail', [[0, 0.62, -0.46, 0.055], [0, 0.86, -0.68, 0.05], [0, 1.06, -0.78, 0.045]], C.blue, { radialSegments: 7 });
  k.ell('tail', 0, 1.08, -0.8, 0.085, 0.085, 0.085, C.red, { radialSegs: 7, heightSegs: 4 });
  const rest = [
    { t: 0, rootPos: [0, 0, 0], parts: { body: [0.02, 0, 0], tail: [0.1, 0, 0.12] } },
    { t: 0.33, rootPos: [0, 0.015, 0], parts: { body: [0.05, 0, 0], tail: [-0.05, 0, -0.12] } },
    { t: 0.67, rootPos: [0, 0, 0], parts: { body: [0.02, 0, 0], tail: [0.1, 0, 0.12] } },
    { t: 1, rootPos: [0, 0.015, 0], parts: { body: [0.05, 0, 0], tail: [-0.05, 0, -0.12] } },
  ];
  const A = { legFL: [-0.5, 0, 0], legBR: [-0.45, 0, 0], legFR: [0.42, 0, 0], legBL: [0.4, 0, 0], body: [0.04, 0, 0], tail: [0.18, 0, 0] };
  const B = { legFL: [0.42, 0, 0], legBR: [0.4, 0, 0], legFR: [-0.5, 0, 0], legBL: [-0.45, 0, 0], body: [0.04, 0, 0], tail: [-0.18, 0, 0] };
  const M = { legFL: [0, 0, 0], legFR: [0, 0, 0], legBL: [0, 0, 0], legBR: [0, 0, 0], body: [0.06, 0, 0], tail: [0, 0, 0] };
  const move = [
    { t: 0, rootPos: [0, 0, 0], parts: A },
    { t: 0.33, rootPos: [0, 0.035, 0], parts: M },
    { t: 0.67, rootPos: [0, 0, 0], parts: B },
    { t: 1, rootPos: [0, 0.035, 0], parts: M },
  ];
  const parents = { body: null, tail: 'body', legFL: 'body', legFR: 'body', legBL: 'body', legBR: 'body' };
  const bones = {
    body: { parent: null, pivot: [0, 0.56, 0] },
    tail: { parent: 'body', pivot: [0, 0.62, -0.46] },
    legFL: { parent: 'body', pivot: [0.22, 0.48, 0.34] },
    legFR: { parent: 'body', pivot: [-0.22, 0.48, 0.34] },
    legBL: { parent: 'body', pivot: [0.22, 0.48, -0.34] },
    legBR: { parent: 'body', pivot: [-0.22, 0.48, -0.34] },
  };
  return finishFauna(k, 'kerajaan_doraemon_fauna_ambient_ground', 'fauna.ambient_ground', 'Makhluk Mekanik Doraemon', 'quadruped', parents, bones, [anim('rest', 1.8, true, rest), anim('move', 0.7, true, move)], true);
}

export function buildFaunaAerialScout(): P {
  const k = new V4Kit();
  // hover scout drone (Doraemon-style propeller drone)
  k.ell('body', 0, 1.15, 0, 0.34, 0.26, 0.44, C.blue, { top: C.blueHi, bot: C.blueLo, radialSegs: 10, heightSegs: 6 });
  k.ell('body', 0, 1.10, 0.22, 0.24, 0.20, 0.26, C.white, { top: '#ffffff', bot: C.whiteLo, radialSegs: 9, heightSegs: 5 });
  k.ell('body', 0, 1.10, 0.46, 0.16, 0.15, 0.16, C.blueLo, { radialSegs: 8, heightSegs: 5 });
  k.ell('body', 0, 1.10, 0.60, 0.10, 0.10, 0.09, C.cyan, { emissive: true, emissiveIntensity: 1.2, radialSegs: 8, heightSegs: 5 });
  k.torus('body', 0, 0.94, 0.06, 0.28, 0.045, C.red, { roughness: 0.55 });
  k.ell('body', 0, 0.92, 0.30, 0.065, 0.065, 0.06, C.bell, { metalness: 0.55, radialSegs: 7, heightSegs: 4 });
  // wings with rotors
  for (const sx of [1, -1]) {
    const side = sx > 0 ? 'L' : 'R';
    k.ell(`wing${side}`, sx * 0.5, 1.22, 0.0, 0.46, 0.09, 0.28, C.white, { top: '#ffffff', bot: C.whiteLo, radialSegs: 8, heightSegs: 5 });
    k.cyl(`wing${side}`, sx * 0.62, 1.28, 0.0, 0.075, 0.06, 0.24, C.ironLo, { radialSegments: 6 });
    for (let i = 0; i < 3; i++) {
      k.pbox(`wing${side}`, sx * 0.62, 1.54, 0.0, 0.62, 0.035, 0.11, C.cyan, { rot: [0, (i * Math.PI) / 3, 0] });
    }
    k.ell(`wing${side}`, sx * 0.62, 1.54, 0.0, 0.09, 0.07, 0.09, C.gold, { metalness: 0.55, radialSegs: 6, heightSegs: 4 });
  }
  // tail stabilizer
  k.polyExtrude('tail', [[-0.2, 0], [0.2, 0], [0.12, 0.36], [-0.12, 0.36]], 0.07, C.blueLo, { axis: 'z', pos: [0, 1.18, -0.66], rot: [-0.3, 0, 0] });
  k.ell('tail', 0, 1.17, -0.76, 0.08, 0.08, 0.08, C.red, { radialSegs: 6, heightSegs: 4 });
  const rest = [
    { t: 0, rootPos: [0, 0, 0], parts: { body: [0.02, 0, 0], wingL: [0, 0, 0.05], wingR: [0, 0, -0.05], tail: [0, 0, 0] } },
    { t: 0.33, rootPos: [0, 0.08, 0.02], parts: { body: [-0.03, 0, 0], wingL: [0, 0, -0.05], wingR: [0, 0, 0.05], tail: [0, 0, 0.08] } },
    { t: 0.67, rootPos: [0, 0, 0], parts: { body: [0.02, 0, 0], wingL: [0, 0, 0.05], wingR: [0, 0, -0.05], tail: [0, 0, 0] } },
    { t: 1, rootPos: [0, 0.08, -0.02], parts: { body: [-0.03, 0, 0], wingL: [0, 0, -0.05], wingR: [0, 0, 0.05], tail: [0, 0, -0.08] } },
  ];
  const flapA = { body: [0.04, 0, 0], wingL: [0, 0, 0.35], wingR: [0, 0, -0.35], tail: [0.1, 0, 0] };
  const flapB = { body: [-0.04, 0, 0], wingL: [0, 0, -0.35], wingR: [0, 0, 0.35], tail: [-0.1, 0, 0] };
  const flapM = { body: [0, 0, 0], wingL: [0, 0, 0.05], wingR: [0, 0, -0.05], tail: [0, 0, 0] };
  const move = [
    { t: 0, rootPos: [0, 0.05, 0.04], parts: flapA },
    { t: 0.33, rootPos: [0, 0.0, 0.02], parts: flapM },
    { t: 0.67, rootPos: [0, 0.05, 0], parts: flapB },
    { t: 1, rootPos: [0, 0.0, 0.02], parts: flapM },
  ];
  const parents = { body: null, wingL: 'body', wingR: 'body', tail: 'body' };
  const bones = {
    body: { parent: null, pivot: [0, 1.15, 0] },
    wingL: { parent: 'body', pivot: [0.34, 1.22, 0] },
    wingR: { parent: 'body', pivot: [-0.34, 1.22, 0] },
    tail: { parent: 'body', pivot: [0, 1.18, -0.6] },
  };
  return finishFauna(k, 'kerajaan_doraemon_fauna_aerial_scout', 'fauna.aerial_scout', 'Drone Pengintai Doraemon', 'bird_flying', parents, bones, [anim('rest', 2.2, true, rest), anim('move', 0.6, true, move)], false);
}

export function buildFaunaCritterSmall(): P {
  const k = new V4Kit();
  // low robo-cat critter
  k.ell('body', 0, 0.22, 0, 0.26, 0.18, 0.42, C.blue, { top: C.blueHi, bot: C.blueLo, radialSegs: 9, heightSegs: 5 });
  k.ell('body', 0, 0.20, 0.14, 0.18, 0.13, 0.3, C.white, { top: '#ffffff', bot: C.whiteLo, radialSegs: 8, heightSegs: 4 });
  doraCritterHead(k, 'body', 0, 0.42, 0.44, 0.62);
  for (const [name, x, z] of [['legFL', 0.16, 0.26], ['legFR', -0.16, 0.26], ['legBL', 0.16, -0.26], ['legBR', -0.16, -0.26]] as Array<[string, number, number]>) {
    k.cylBetween(name, x, 0.16, z, x, 0.03, z, 0.07, 0.06, C.blueLo, { radialSegments: 7 });
  }
  k.tube('tail', [[0, 0.26, -0.36, 0.04], [0, 0.46, -0.58, 0.04], [0, 0.62, -0.66, 0.04]], C.blue, { radialSegments: 6 });
  k.ell('tail', 0, 0.64, -0.68, 0.07, 0.07, 0.07, C.red, { radialSegs: 6, heightSegs: 4 });
  const rest = [
    { t: 0, rootPos: [0, 0, 0], parts: { body: [0.02, 0, 0], tail: [0.1, 0, 0.1] } },
    { t: 0.33, rootPos: [0, 0.012, 0], parts: { body: [0.04, 0, 0], tail: [-0.05, 0, -0.1] } },
    { t: 0.67, rootPos: [0, 0, 0], parts: { body: [0.02, 0, 0], tail: [0.1, 0, 0.1] } },
    { t: 1, rootPos: [0, 0.012, 0], parts: { body: [0.04, 0, 0], tail: [-0.05, 0, -0.1] } },
  ];
  const A = { legFL: [-0.55, 0, 0], legBR: [-0.5, 0, 0], legFR: [0.45, 0, 0], legBL: [0.45, 0, 0], body: [0.04, 0, 0], tail: [0.15, 0, 0] };
  const B = { legFL: [0.45, 0, 0], legBR: [0.45, 0, 0], legFR: [-0.55, 0, 0], legBL: [-0.5, 0, 0], body: [0.04, 0, 0], tail: [-0.15, 0, 0] };
  const M = { legFL: [0, 0, 0], legFR: [0, 0, 0], legBL: [0, 0, 0], legBR: [0, 0, 0], body: [0.05, 0, 0], tail: [0, 0, 0] };
  const move = [
    { t: 0, rootPos: [0, 0, 0], parts: A },
    { t: 0.33, rootPos: [0, 0.025, 0], parts: M },
    { t: 0.67, rootPos: [0, 0, 0], parts: B },
    { t: 1, rootPos: [0, 0.025, 0], parts: M },
  ];
  const parents = { body: null, tail: 'body', legFL: 'body', legFR: 'body', legBL: 'body', legBR: 'body' };
  const bones = {
    body: { parent: null, pivot: [0, 0.22, 0] },
    tail: { parent: 'body', pivot: [0, 0.26, -0.36] },
    legFL: { parent: 'body', pivot: [0.16, 0.17, 0.26] },
    legFR: { parent: 'body', pivot: [-0.16, 0.17, 0.26] },
    legBL: { parent: 'body', pivot: [0.16, 0.17, -0.26] },
    legBR: { parent: 'body', pivot: [-0.16, 0.17, -0.26] },
  };
  return finishFauna(k, 'kerajaan_doraemon_fauna_critter_small', 'fauna.critter_small', 'Kucing Robot Kecil Doraemon', 'quadruped', parents, bones, [anim('rest', 1.6, true, rest), anim('move', 0.65, true, move)], true);
}

export function buildFaunaHerbivoreMed(): P {
  const k = new V4Kit();
  // robo-deer on Doraemon colors
  k.ell('body', 0, 0.92, 0, 0.30, 0.32, 0.52, C.blue, { top: C.blueHi, bot: C.blueLo, radialSegs: 10, heightSegs: 6 });
  k.ell('body', 0, 0.86, 0.16, 0.21, 0.22, 0.38, C.white, { top: '#ffffff', bot: C.whiteLo, radialSegs: 8, heightSegs: 5 });
  k.cylBetween('neck', 0, 1.10, 0.34, 0, 1.48, 0.56, 0.15, 0.11, C.blue, { radialSegments: 8 });
  k.ell('head', 0, 1.54, 0.68, 0.20, 0.19, 0.26, C.blue, { top: C.blueHi, bot: C.blueLo, radialSegs: 9, heightSegs: 5 });
  k.ell('head', 0, 1.48, 0.86, 0.14, 0.12, 0.15, C.white, { top: '#ffffff', bot: C.whiteLo, radialSegs: 8, heightSegs: 4 });
  k.ell('head', 0, 1.50, 1.0, 0.07, 0.065, 0.055, C.red, { radialSegs: 6, heightSegs: 4 });
  for (const sx of [-1, 1]) {
    k.ell('head', sx * 0.14, 1.58, 0.76, 0.10, 0.14, 0.07, C.white, { radialSegs: 6, heightSegs: 4 });
    k.ell('head', sx * 0.13, 1.76, 0.62, 0.05, 0.16, 0.05, C.gold, { metalness: 0.5, radialSegs: 5, heightSegs: 3 });
    // antlers
    k.tube('head', [
      [sx * 0.13, 1.76, 0.62, 0.045],
      [sx * 0.30, 1.98, 0.54, 0.04],
      [sx * 0.40, 2.12, 0.44, 0.04],
    ], C.cyan, { radialSegments: 6 });
    k.tube('head', [
      [sx * 0.24, 1.90, 0.56, 0.04],
      [sx * 0.36, 1.96, 0.72, 0.04],
    ], C.cyan, { radialSegments: 6 });
  }
  k.ell('head', 0, 1.56, 0.84, 0.055, 0.055, 0.055, C.ink, { radialSegs: 5, heightSegs: 3 });
  k.torus('neck', 0, 1.26, 0.44, 0.16, 0.045, C.red, { rot: [0.6, 0, 0], roughness: 0.55 });
  k.ell('neck', 0, 1.20, 0.56, 0.055, 0.055, 0.05, C.bell, { metalness: 0.55, radialSegs: 6, heightSegs: 4 });
  for (const [name, x, z] of [['legFL', 0.20, 0.34], ['legFR', -0.20, 0.34], ['legBL', 0.20, -0.36], ['legBR', -0.20, -0.36]] as Array<[string, number, number]>) {
    k.cylBetween(name, x, 0.72, z, x, 0.36, z, 0.085, 0.07, C.blueLo, { radialSegments: 7 });
    k.cylBetween(name, x, 0.36, z, x, 0.09, z, 0.07, 0.065, C.blueLo, { radialSegments: 7 });
    k.ell(name, x, 0.06, z + 0.03, 0.095, 0.06, 0.14, C.white, { radialSegs: 6, heightSegs: 4 });
  }
  k.tube('tail', [[0, 1.02, -0.48, 0.05], [0, 1.16, -0.64, 0.05], [0, 1.20, -0.74, 0.05]], C.blue, { radialSegments: 6 });
  k.ell('tail', 0, 1.22, -0.76, 0.085, 0.085, 0.085, C.white, { radialSegs: 6, heightSegs: 4 });
  const rest = [
    { t: 0, rootPos: [0, 0, 0], parts: { neck: [0.03, 0.04, 0], head: [0.02, -0.03, 0], tail: [0.1, 0, 0.12], body: [0.01, 0, 0] } },
    { t: 0.33, rootPos: [0, 0.012, 0], parts: { neck: [-0.03, -0.04, 0], head: [-0.02, 0.03, 0], tail: [-0.06, 0, -0.12], body: [0.03, 0, 0] } },
    { t: 0.67, rootPos: [0, 0, 0], parts: { neck: [0.03, 0.04, 0], head: [0.02, -0.03, 0], tail: [0.1, 0, 0.12], body: [0.01, 0, 0] } },
    { t: 1, rootPos: [0, 0.012, 0], parts: { neck: [-0.03, -0.04, 0], head: [-0.02, 0.03, 0], tail: [-0.06, 0, -0.12], body: [0.03, 0, 0] } },
  ];
  const A = { legFL: [-0.5, 0, 0], legBR: [-0.45, 0, 0], legFR: [0.42, 0, 0], legBL: [0.4, 0, 0], body: [0.02, 0, 0], neck: [-0.05, 0, 0], head: [0.04, 0, 0], tail: [0.15, 0, 0] };
  const B = { legFL: [0.42, 0, 0], legBR: [0.4, 0, 0], legFR: [-0.5, 0, 0], legBL: [-0.45, 0, 0], body: [0.02, 0, 0], neck: [-0.05, 0, 0], head: [0.04, 0, 0], tail: [-0.15, 0, 0] };
  const M = { legFL: [0, 0, 0], legFR: [0, 0, 0], legBL: [0, 0, 0], legBR: [0, 0, 0], body: [0.04, 0, 0], neck: [0, 0, 0], head: [0, 0, 0], tail: [0, 0, 0] };
  const move = [
    { t: 0, rootPos: [0, 0, 0], parts: A },
    { t: 0.33, rootPos: [0, 0.04, 0], parts: M },
    { t: 0.67, rootPos: [0, 0, 0], parts: B },
    { t: 1, rootPos: [0, 0.04, 0], parts: M },
  ];
  const parents = { body: null, neck: 'body', head: 'neck', tail: 'body', legFL: 'body', legFR: 'body', legBL: 'body', legBR: 'body' };
  const bones = {
    body: { parent: null, pivot: [0, 0.92, 0] },
    neck: { parent: 'body', pivot: [0, 1.10, 0.34] },
    head: { parent: 'neck', pivot: [0, 1.48, 0.56] },
    tail: { parent: 'body', pivot: [0, 1.02, -0.48] },
    legFL: { parent: 'body', pivot: [0.20, 0.74, 0.34] },
    legFR: { parent: 'body', pivot: [-0.20, 0.74, 0.34] },
    legBL: { parent: 'body', pivot: [0.20, 0.74, -0.36] },
    legBR: { parent: 'body', pivot: [-0.20, 0.74, -0.36] },
  };
  return finishFauna(k, 'kerajaan_doraemon_fauna_herbivore_med', 'fauna.herbivore_med', 'Rusa Robot Doraemon', 'quadruped', parents, bones, [anim('rest', 2.0, true, rest), anim('move', 0.78, true, move)], true);
}

export function buildFaunaBirdSmall(): P {
  const k = new V4Kit();
  k.ell('body', 0, 1.0, 0, 0.22, 0.20, 0.30, C.blue, { top: C.blueHi, bot: C.blueLo, radialSegs: 9, heightSegs: 5 });
  k.ell('body', 0, 0.96, 0.14, 0.16, 0.15, 0.2, C.white, { top: '#ffffff', bot: C.whiteLo, radialSegs: 8, heightSegs: 4 });
  k.ell('body', 0, 1.14, 0.22, 0.17, 0.16, 0.17, C.blue, { top: C.blueHi, bot: C.blueLo, radialSegs: 9, heightSegs: 5 });
  k.ell('body', 0, 1.12, 0.34, 0.13, 0.11, 0.10, C.white, { radialSegs: 8, heightSegs: 4 });
  k.polySweep('body', polyStar(0.07, 0.03, 4), [
    { x: 0, y: 1.12, z: 0.40, sx: 1.0, sy: 1.0 },
    { x: 0, y: 1.10, z: 0.58, sx: 0.12, sy: 0.12 },
  ], C.bell, { metalness: 0.4, roughness: 0.4 });
  for (const sx of [-1, 1]) {
    k.ell('body', sx * 0.08, 1.22, 0.28, 0.04, 0.05, 0.03, C.ink, { radialSegs: 5, heightSegs: 3 });
    k.ell('body', sx * 0.19, 1.22, 0.0, 0.30, 0.075, 0.22, sx > 0 ? C.blueHi : C.blue, { top: C.blueHi, bot: C.blueLo, radialSegs: 8, heightSegs: 4 });
  }
  k.torus('body', 0, 1.02, 0.12, 0.19, 0.035, C.red, { rot: [0.5, 0, 0], roughness: 0.55 });
  k.ell('body', 0, 0.97, 0.32, 0.05, 0.05, 0.045, C.bell, { metalness: 0.55, radialSegs: 6, heightSegs: 4 });
  k.polyExtrude('tail', [[-0.16, 0], [0.16, 0], [0.10, 0.34], [-0.10, 0.34]], 0.06, C.blueLo, { axis: 'z', pos: [0, 0.98, -0.52], rot: [-0.35, 0, 0] });
  k.ell('tail', 0, 0.96, -0.6, 0.07, 0.07, 0.07, C.red, { radialSegs: 6, heightSegs: 4 });
  const rest = [
    { t: 0, rootPos: [0, 0, 0], parts: { body: [0.02, 0, 0], wingL: [0, 0, 0.06], wingR: [0, 0, -0.06], tail: [0, 0, 0] } },
    { t: 0.33, rootPos: [0, 0.06, 0], parts: { body: [-0.03, 0, 0], wingL: [0, 0, -0.06], wingR: [0, 0, 0.06], tail: [0, 0, 0.08] } },
    { t: 0.67, rootPos: [0, 0, 0], parts: { body: [0.02, 0, 0], wingL: [0, 0, 0.06], wingR: [0, 0, -0.06], tail: [0, 0, 0] } },
    { t: 1, rootPos: [0, 0.06, 0], parts: { body: [-0.03, 0, 0], wingL: [0, 0, -0.06], wingR: [0, 0, 0.06], tail: [0, 0, -0.08] } },
  ];
  const flapA = { body: [0.03, 0, 0], wingL: [0, 0, 0.6], wingR: [0, 0, -0.6], tail: [0.1, 0, 0] };
  const flapB = { body: [-0.03, 0, 0], wingL: [0, 0, -0.6], wingR: [0, 0, 0.6], tail: [-0.1, 0, 0] };
  const flapM = { body: [0, 0, 0], wingL: [0, 0, 0.1], wingR: [0, 0, -0.1], tail: [0, 0, 0] };
  const move = [
    { t: 0, rootPos: [0, 0.06, 0.04], parts: flapA },
    { t: 0.33, rootPos: [0, 0, 0.02], parts: flapM },
    { t: 0.67, rootPos: [0, 0.06, 0], parts: flapB },
    { t: 1, rootPos: [0, 0, 0.02], parts: flapM },
  ];
  const parents = { body: null, wingL: 'body', wingR: 'body', tail: 'body' };
  const bones = {
    body: { parent: null, pivot: [0, 1.0, 0] },
    wingL: { parent: 'body', pivot: [0.2, 1.05, 0] },
    wingR: { parent: 'body', pivot: [-0.2, 1.05, 0] },
    tail: { parent: 'body', pivot: [0, 0.98, -0.5] },
  };
  return finishFauna(k, 'kerajaan_doraemon_fauna_bird_small', 'fauna.bird_small', 'Burung Robot Doraemon', 'bird_flying', parents, bones, [anim('rest', 1.8, true, rest), anim('move', 0.5, true, move)], false);
}
