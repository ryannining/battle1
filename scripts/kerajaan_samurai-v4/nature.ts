/** Kerajaan Samurai — flora (official tree-v4), ground cover, rocks & fauna. */
import { SamuraiKit, PAL, TEX } from './kit.ts';
import { polyRect, polyCircle, polyPolygon, polyStar } from '../v4/kit.ts';
import { TREE_PRESETS, generateV4Tree } from '../tree-v4.mjs';
import { expandDustforgeToForgeV4 } from '../../src/standalone/svgCadExpand.ts';
import {
  faunaAnims, quadrupedBones, quadrupedParents, birdBones, birdParents, type AnimClip,
} from './rig.ts';

type O = Record<string, any>;

export interface FloraSpec { reg: string; preset: string; seed: number; name: string; leaf: string; tips: string; bark: string; params?: O }

export const FLORA_SPECS: FloraSpec[] = [
  { reg: 'prop.flora.tall', preset: 'Japanese Black Pine', seed: 1204, name: 'Pohon Pinus', bark: '#4a382c', leaf: '#2c5a3c', tips: '#6fa377' },
  { reg: 'prop.flora.bloom', preset: 'Cherry Bloom', seed: 984, name: 'Pohon Sakura', bark: '#4c352d', leaf: '#e58fae', tips: '#f8cddc' },
  { reg: 'prop.flora.canopy', preset: 'English Oak', seed: 334, name: 'Pohon Kanopi Maple', bark: '#4a3a2e', leaf: '#a93d28', tips: '#d9852f' },
  { reg: 'prop.flora.dry', preset: 'Dead / Dry Snag', seed: 519, name: 'Pohon Kering', bark: '#5c4a3c', leaf: '#7a6a52', tips: '#8f7e63' },
  { reg: 'prop.flora.spreading', preset: 'Weeping Willow', seed: 137, name: 'Pohon Rindang', bark: '#443628', leaf: '#3c6b4a', tips: '#88b884' },
  { reg: 'prop.flora.stalks', preset: 'Bamboo Grove', seed: 711, name: 'Rumpun Bambu', bark: '#7d9a45', leaf: '#4f7a35', tips: '#9ab95c' },
];

/** Build one flora asset via the official tree-v4 tool, expanded to forge-mesh-v4. */
export function buildFlora(spec: FloraSpec): O {
  const slotIdx = spec.reg.split('.')[2] === 'tall' ? 0 : spec.reg.endsWith('bloom') ? 1 : spec.reg.endsWith('canopy') ? 2 : spec.reg.endsWith('dry') ? 3 : spec.reg.endsWith('spreading') ? 4 : 5;
  const base: O = (TREE_PRESETS as any)[spec.preset];
  const tp: O = { ...base, slot: `${spec.reg}|${slotIdx}`, seed: spec.seed, bark: spec.bark, leaf: spec.leaf, tips: spec.tips, ...(spec.params ?? {}) };
  const { asset } = generateV4Tree(tp);
  const tree: O = expandDustforgeToForgeV4(asset);
  tree.id = spec.reg;
  tree.name = spec.name;
  tree.registryId = spec.reg;
  tree.category = 'prop';
  tree.rigKind = 'vegetation';
  tree.animations = asset.animations ?? [{ name: 'idle', tracks: [{ part: 'canopy', axis: 'rotZ', amp: 0.04, freq: 0.8 }] }];
  tree.customAnimations = [];
  return tree;
}

// ---------- ground cover ----------
function grassAsset(reg: string, name: string, tall: boolean): O {
  const k = new SamuraiKit(tall ? 401 : 400);
  const rnd = k.rnd;
  const n = tall ? 7 : 12;
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2;
    const rad = rnd() * (tall ? 0.2 : 0.26);
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
    const h = (tall ? 0.65 : 0.36) + rnd() * (tall ? 0.35 : 0.24);
    const lean = (rnd() - 0.5) * (tall ? 0.22 : 0.35);
    const col = rnd() > 0.55 ? PAL.bambooHi : rnd() > 0.3 ? PAL.bamboo : PAL.pineHi;
    if (tall) {
      // susuki pampas stalk + plume
      k.cylBetween('grass', x, 0.02, z, x + lean * 0.4, h * 0.72, z + lean * 0.2, 0.026, 0.02, PAL.dry, { radialSegments: 5, roughness: 0.8 });
      k.ell('grass', x + lean * 0.55, h * 0.86, z + lean * 0.28, 0.075, 0.2, 0.075, i % 2 ? '#d9c79a' : '#c7b583', { rot: [lean * 1.4, 0, lean * 0.8], radialSegs: 6, heightSegs: 5, roughness: 0.9 });
      // blades at base
      k.taper('grass', x + lean * 0.2, 0.02, z, 0.055, 0.04, 0.018, 0.018, h * 0.55, col, { rot: [lean, a, lean * 0.7], roughness: 0.85 });
    } else {
      k.taper('grass', x, 0.01, z, 0.07, 0.045, 0.02, 0.02, h, col, { rot: [lean * 1.5, a, lean], roughness: 0.85 });
    }
  }
  // soil/moss base
  k.ell('grass', 0, 0.03, 0, 0.26, 0.05, 0.26, '#4d5c33', { radialSegs: 9, heightSegs: 4, roughness: 0.95 });
  return k.finish(reg, reg, name, 'prop', 'vegetation', {
    animations: [{ name: 'idle', tracks: [{ part: 'grass', axis: 'rotZ', amp: 0.05, freq: tall ? 0.9 : 1.1 }] }],
    customAnimations: [],
    partParents: { grass: null },
  });
}
export const buildGrassTuft = (): O => grassAsset('prop.grass.tuft', 'Semak Rumput', false);
export const buildGrassTall = (): O => grassAsset('prop.grass.tall', 'Rumput Tinggi', true);

// ---------- rocks ----------
function rockPoly(seed: number, r: number, n = 7): [number, number][] {
  let s = seed >>> 0;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd() * 0.25;
    const rr = r * (0.72 + rnd() * 0.42);
    pts.push([Math.cos(a) * rr, Math.sin(a) * rr]);
  }
  return pts;
}

function rockCluster(k: SamuraiKit, part: string, cx: number, y0: number, cz: number, r: number, h: number, seed: number, moss = true): void {
  // stacked irregular slabs for a chiselled Japanese garden rock
  const layers = 3;
  for (let i = 0; i < layers; i++) {
    const t = i / layers;
    const rr = r * (1 - t * 0.36);
    const yy = y0 + (h / layers) * i;
    k.polyExtrude(part, rockPoly(seed + i * 17, rr, 7), h / layers + 0.06, i % 2 ? PAL.stone : '#7d7a72', {
      axis: 'y', pos: [cx + (i % 2 ? 0.08 * r : -0.05 * r), yy + h / layers / 2, cz + (i % 2 ? -0.06 * r : 0.05 * r)],
      texture: TEX.stoneFine, roughness: 0.9, metalness: 0.03,
    });
  }
  if (moss) {
    k.ell(part, cx - r * 0.2, y0 + h * 0.98, cz + r * 0.1, r * 0.45, h * 0.1, r * 0.4, PAL.moss, { radialSegs: 8, heightSegs: 4, roughness: 0.95 });
  }
}

function rockAsset(reg: string, name: string, kind: 'small' | 'cluster' | 'boulder' | 'slab' | 'spire'): O {
  const k = new SamuraiKit({ small: 411, cluster: 412, boulder: 413, slab: 414, spire: 415 }[kind]);
  if (kind === 'small') {
    rockCluster(k, 'rock', 0, 0, 0, 0.36, 0.5, 71);
    rockCluster(k, 'rock', 0.34, 0, 0.2, 0.2, 0.26, 83, false);
  } else if (kind === 'cluster') {
    rockCluster(k, 'rock', 0, 0, 0, 0.48, 0.8, 91);
    rockCluster(k, 'rock', 0.45, 0, -0.25, 0.3, 0.5, 97);
    rockCluster(k, 'rock', -0.4, 0, 0.28, 0.32, 0.45, 103, false);
    rockCluster(k, 'rock', 0.15, 0, 0.45, 0.22, 0.3, 109, false);
  } else if (kind === 'boulder') {
    rockCluster(k, 'rock', 0, 0, 0, 0.82, 1.45, 113);
    rockCluster(k, 'rock', 0.62, 0, 0.45, 0.35, 0.55, 127);
    rockCluster(k, 'rock', -0.52, 0, -0.48, 0.3, 0.42, 131, false);
  } else if (kind === 'slab') {
    for (let i = 0; i < 2; i++) {
      k.polyExtrude('rock', rockPoly(151 + i * 9, 0.5 - i * 0.08, 8), 0.22, i ? PAL.stone : '#7a776f', {
        axis: 'y', pos: [i * 0.05, 0.14 + i * 0.2, i * 0.04], texture: TEX.stoneFine, roughness: 0.9,
      });
    }
    k.ell('rock', 0.1, 0.44, 0, 0.22, 0.05, 0.2, PAL.moss, { radialSegs: 8, heightSegs: 4, roughness: 0.95 });
  } else {
    // tall standing monolith with a slight taper + moss foot
    const contour = rockPoly(161, 0.4, 6);
    k.polyExtrude('rock', contour.map(([x, z]) => [x * 1.05, z * 1.05] as [number, number]), 0.7, '#77746c', { axis: 'y', pos: [0, 0.35, 0], texture: TEX.stoneFine, roughness: 0.9 });
    k.polyExtrude('rock', contour.map(([x, z]) => [x * 0.82, z * 0.82] as [number, number]), 0.85, PAL.stone, { axis: 'y', pos: [0.03, 1.1, 0.02], texture: TEX.stoneFine, roughness: 0.9 });
    k.polyExtrude('rock', contour.map(([x, z]) => [x * 0.5, z * 0.5] as [number, number]), 0.4, PAL.stoneLight, { axis: 'y', pos: [0.09, 1.72, 0.0], texture: TEX.stoneFine, roughness: 0.88 });
    k.ell('rock', -0.16, 0.7, 0.16, 0.16, 0.09, 0.16, PAL.moss, { radialSegs: 7, heightSegs: 4, roughness: 0.95 });
  }
  return k.finish(reg, reg, name, 'prop', 'prop_static', {
    animations: [{ name: 'idle', tracks: [] }], customAnimations: [], partParents: { rock: null },
  });
}
export const buildRockSmall = (): O => rockAsset('prop.rock.small', 'Batu Kecil', 'small');
export const buildRockCluster = (): O => rockAsset('prop.rock.cluster', 'Gugusan Batu', 'cluster');
export const buildRockBoulder = (): O => rockAsset('prop.rock.boulder', 'Batu Besar', 'boulder');
export const buildRockSlab = (): O => rockAsset('prop.rock.slab', 'Batu Pipih', 'slab');
export const buildRockSpire = (): O => rockAsset('prop.rock.spire', 'Batu Tegak', 'spire');

// ---------- fauna ----------
function finishFauna(k: SamuraiKit, reg: string, name: string, rigKind: string, o: {
  parents: Record<string, string | null>; bones: Record<string, any>; anims: AnimClip[];
}): O {
  return k.finish(reg, reg, name, 'prop', rigKind, {
    partParents: o.parents,
    bones: o.bones,
    animations: [],
    customAnimations: o.anims,
  });
}

/** fauna.ambient_ground: Tanuki (raccoon dog). */
export function buildAmbientGround(): O {
  const k = new SamuraiKit(421);
  const fur = '#6e5d4a', dark = '#352a20', belly = '#b09a7f';
  // body
  k.ell('body', 0, 0.52, 0, 0.27, 0.28, 0.5, fur, { radialSegs: 10, heightSegs: 7, roughness: 0.85 });
  k.ell('body', 0, 0.45, 0.1, 0.23, 0.2, 0.36, belly, { radialSegs: 9, heightSegs: 6, roughness: 0.86 });
  k.ell('body', 0, 0.62, 0.44, 0.2, 0.21, 0.22, fur, { radialSegs: 9, heightSegs: 6, roughness: 0.85 });
  // head + mask
  k.ell('head', 0, 0.72, 0.62, 0.19, 0.18, 0.19, fur, { radialSegs: 10, heightSegs: 6, roughness: 0.85 });
  k.ell('head', 0, 0.67, 0.78, 0.09, 0.075, 0.11, belly, { radialSegs: 8, heightSegs: 5 });
  k.ell('head', 0, 0.66, 0.865, 0.035, 0.03, 0.03, dark, { radialSegs: 6, heightSegs: 4 });
  for (const sx of [-1, 1]) {
    k.ell('head', sx * 0.09, 0.74, 0.755, 0.07, 0.055, 0.04, dark, { radialSegs: 7, heightSegs: 4 });
    k.ell('head', sx * 0.12, 0.88, 0.58, 0.06, 0.08, 0.04, fur, { radialSegs: 7, heightSegs: 4 });
    k.ell('head', sx * 0.085, 0.755, 0.79, 0.022, 0.025, 0.02, '#141210', { radialSegs: 5, heightSegs: 3 });
  }
  // four legs
  for (const [part, sx, sz] of [['legFL', 1, 0.33], ['legFR', -1, 0.33], ['legBL', 1, -0.34], ['legBR', -1, -0.34]] as const) {
    k.cylBetween(part, sx * 0.17, 0.44, sz, sx * 0.19, 0.1, sz + 0.02, 0.075, 0.06, fur, { radialSegments: 7, roughness: 0.85 });
    k.ell(part, sx * 0.19, 0.045, sz + 0.05, 0.075, 0.05, 0.1, dark, { radialSegs: 7, heightSegs: 4 });
  }
  // bushy striped tail
  k.tube('tail', [[0, 0.56, -0.48, 0.1], [0, 0.62, -0.7, 0.13], [0, 0.7, -0.9, 0.12], [0, 0.82, -1.02, 0.08]], fur, { radialSegments: 7, roughness: 0.85 });
  for (const [z, y] of [[-0.7, 0.62], [-0.86, 0.68]] as const) {
    k.torus('tail', 0, y, z, 0.13, 0.025, dark, { rot: [0.5, 0, 0], roughness: 0.85 });
  }
  return finishFauna(k, 'fauna.ambient_ground', 'Tanuki', 'quadruped', {
    parents: quadrupedParents({ neck: false, head: true }),
    bones: quadrupedBones({ neck: false, head: true }),
    anims: faunaAnims('quad', { head: true }),
  });
}

/** fauna.critter_small: Japanese grass lizard (tokage). */
export function buildCritterSmall(): O {
  const k = new SamuraiKit(422);
  const green = '#5f7a3c', dark = '#3d5229', stripe = '#b7c17a';
  // long low body
  k.loftHull('body', [
    { z: -0.42, y: 0.26, w: 0.13, h: 0.12 },
    { z: -0.1, y: 0.28, w: 0.24, h: 0.19 },
    { z: 0.3, y: 0.27, w: 0.22, h: 0.18 },
    { z: 0.52, y: 0.26, w: 0.16, h: 0.14 },
  ], green, { cornerRadius: 0.35, roughness: 0.82, texture: { kind: 'stone', scale: 0.35, strength: 0.25, bump: 0.35 } });
  for (const z of [-0.15, 0.05, 0.25]) k.pbox('body', 0, 0.375, z, 0.06, 0.025, 0.14, dark);
  // head
  k.box('head', 0, 0.27, 0.62, 0.17, 0.13, 0.24, green, { bevel: 0.04, roughness: 0.82 });
  k.pbox('head', 0, 0.27, 0.75, 0.12, 0.06, 0.06, dark);
  for (const sx of [-1, 1]) k.ell('head', sx * 0.085, 0.31, 0.66, 0.025, 0.03, 0.025, '#141210', { radialSegs: 5, heightSegs: 3 });
  // four splayed legs
  for (const [part, sx, sz] of [['legFL', 1, 0.34], ['legFR', -1, 0.34], ['legBL', 1, -0.26], ['legBR', -1, -0.26]] as const) {
    k.cylBetween(part, sx * 0.1, 0.25, sz, sx * 0.34, 0.14, sz + (sz > 0 ? 0.06 : -0.08), 0.055, 0.04, green, { radialSegments: 6, roughness: 0.82 });
    k.cylBetween(part, sx * 0.34, 0.14, sz + (sz > 0 ? 0.06 : -0.08), sx * 0.38, 0.02, sz + (sz > 0 ? 0.12 : -0.02), 0.04, 0.035, dark, { radialSegments: 6, roughness: 0.82 });
  }
  // long tapering tail
  k.tube('tail', [[0, 0.26, -0.46, 0.085], [0, 0.24, -0.68, 0.065], [0.03, 0.2, -0.9, 0.05], [0.1, 0.16, -1.08, 0.04]], stripe, { radialSegments: 6, roughness: 0.82 });
  return finishFauna(k, 'fauna.critter_small', 'Kadal Rumput', 'reptile', {
    parents: quadrupedParents({ neck: false, head: true }),
    bones: quadrupedBones({ neck: false, head: true, scale: 0.9 }),
    anims: faunaAnims('reptile', { head: true }),
  });
}

/** fauna.herbivore_med: Sika deer (shika) with antlers. */
export function buildHerbivoreMed(): O {
  const k = new SamuraiKit(423);
  const coat = '#8a5f3c', dark = '#5c3d26', belly = '#e3d5bd';
  // body
  k.ell('body', 0, 0.98, 0, 0.24, 0.3, 0.55, coat, { radialSegs: 10, heightSegs: 7, roughness: 0.82 });
  k.ell('body', 0, 0.88, 0.06, 0.2, 0.15, 0.46, belly, { radialSegs: 9, heightSegs: 5, roughness: 0.85 });
  for (const [y, z] of [[1.14, -0.2], [1.12, 0.05], [1.12, 0.28], [1.08, -0.38], [1.16, 0.18]] as const) {
    k.ell('body', 0.19 * (z > 0.1 ? 0.8 : 1), y, z, 0.045, 0.045, 0.055, belly, { radialSegs: 6, heightSegs: 4 });
    k.ell('body', -0.19 * (z > 0.1 ? 0.8 : 1), y, z, 0.045, 0.045, 0.055, belly, { radialSegs: 6, heightSegs: 4 });
  }
  // neck
  k.cylBetween('neck', 0, 1.12, 0.46, 0, 1.46, 0.62, 0.15, 0.11, coat, { radialSegments: 8, roughness: 0.82 });
  // head
  k.box('head', 0, 1.52, 0.72, 0.17, 0.17, 0.26, coat, { bevel: 0.05, roughness: 0.82, rot: [0.35, 0, 0] });
  k.ell('head', 0, 1.47, 0.86, 0.07, 0.06, 0.06, dark, { radialSegs: 7, heightSegs: 4 });
  for (const sx of [-1, 1]) {
    k.ell('head', sx * 0.085, 1.56, 0.74, 0.02, 0.025, 0.02, '#141210', { radialSegs: 5, heightSegs: 3 });
    k.cylBetween('head', sx * 0.08, 1.56, 0.62, sx * 0.2, 1.68, 0.58, 0.045, 0.035, coat, { radialSegments: 6 });
    k.ell('head', sx * 0.21, 1.7, 0.57, 0.045, 0.075, 0.04, dark, { radialSegs: 6, heightSegs: 4 });
  }
  // antlers
  for (const sx of [-1, 1]) {
    k.polySweep('antler', polyCircle(0.03, 5), [
      { x: sx * 0.06, y: 1.62, z: 0.66, sx: 1.0, sy: 1.0 },
      { x: sx * 0.15, y: 1.82, z: 0.62, sx: 0.85, sy: 0.85 },
      { x: sx * 0.24, y: 2.0, z: 0.66, sx: 0.6, sy: 0.6 },
      { x: sx * 0.3, y: 2.14, z: 0.74, sx: 0.4, sy: 0.4 },
    ], '#d8cbb0', { smooth: true, subdivisions: 8, roughness: 0.7 });
    k.cylBetween('antler', sx * 0.16, 1.84, 0.62, sx * 0.22, 2.0, 0.48, 0.03, 0.022, '#d8cbb0', { radialSegments: 5, roughness: 0.7 });
    k.cylBetween('antler', sx * 0.22, 1.96, 0.66, sx * 0.14, 2.12, 0.76, 0.028, 0.02, '#d8cbb0', { radialSegments: 5, roughness: 0.7 });
  }
  // four slender legs
  for (const [part, sx, sz] of [['legFL', 1, 0.38], ['legFR', -1, 0.38], ['legBL', 1, -0.4], ['legBR', -1, -0.4]] as const) {
    k.cylBetween(part, sx * 0.17, 0.9, sz, sx * 0.18, 0.5, sz - 0.02, 0.075, 0.05, coat, { radialSegments: 7, roughness: 0.82 });
    k.cylBetween(part, sx * 0.18, 0.5, sz - 0.02, sx * 0.18, 0.08, sz, 0.05, 0.04, dark, { radialSegments: 6, roughness: 0.82 });
    k.box(part, sx * 0.18, 0.04, sz + 0.02, 0.09, 0.08, 0.14, '#2a211b', { bevel: 0.02 });
  }
  // short tail
  k.ell('tail', 0, 1.12, -0.56, 0.07, 0.12, 0.07, belly, { radialSegs: 7, heightSegs: 4 });
  return finishFauna(k, 'fauna.herbivore_med', 'Rusa Sika', 'quadruped', {
    parents: quadrupedParents({ neck: true, head: true, antler: true }),
    bones: { ...quadrupedBones({ neck: true, head: true, scale: 1.35 }), antler: { parent: 'head', pivot: [0, 1.6, 0.66] } },
    anims: faunaAnims('quad', { head: true }),
  });
}

/** fauna.aerial_scout: Japanese hawk (taka) — flying, floating. */
export function buildAerialScout(): O {
  const k = new SamuraiKit(424);
  const brown = '#7a5a3a', cream = '#e3d1b0', dark = '#4a3423', gold = '#c9a24a';
  // body
  k.loftHull('body', [
    { z: -0.42, y: 0.5, w: 0.16, h: 0.15 },
    { z: -0.1, y: 0.5, w: 0.34, h: 0.3 },
    { z: 0.26, y: 0.5, w: 0.32, h: 0.28 },
    { z: 0.5, y: 0.52, w: 0.2, h: 0.2 },
  ], brown, { cornerRadius: 0.4, roughness: 0.82 });
  k.ell('body', 0, 0.44, 0.08, 0.16, 0.1, 0.28, cream, { radialSegs: 8, heightSegs: 5 });
  // head
  k.ell('body', 0, 0.57, 0.6, 0.17, 0.16, 0.17, brown, { radialSegs: 10, heightSegs: 6, roughness: 0.82 });
  k.ell('body', 0, 0.57, 0.72, 0.13, 0.12, 0.12, gold, { radialSegs: 9, heightSegs: 5, roughness: 0.78 });
  k.raw('body', 'cone', { x0: 0, y0: 0.56, z0: 0.78, x1: 0, y1: 0.5, z1: 0.98, rBot: 0.07, rTop: 0.015, radialSegments: 6 }, '#d9a13a', { roughness: 0.6 });
  for (const sx of [-1, 1]) k.ell('body', sx * 0.09, 0.62, 0.72, 0.025, 0.03, 0.025, '#141210', { radialSegs: 5, heightSegs: 3 });
  // wings (swept, spread along X)
  for (const sx of [1, -1] as const) {
    const part = sx > 0 ? 'wingL' : 'wingR';
    k.polySweep(part, polyRect(1, 0.22, 0.1, 2), [
      { x: sx * 0.18, y: 0.55, z: 0.08, sx: 0.42, sy: 0.26 },
      { x: sx * 0.62, y: 0.58, z: 0.05, sx: 0.46, sy: 0.2 },
      { x: sx * 1.0, y: 0.56, z: -0.1, sx: 0.34, sy: 0.13 },
      { x: sx * 1.26, y: 0.52, z: -0.28, sx: 0.12, sy: 0.04 },
    ], brown, { roughness: 0.82 });
    // pale trailing feathers
    k.polySweep(part, polyRect(1, 0.16, 0.1, 2), [
      { x: sx * 0.24, y: 0.5, z: -0.1, sx: 0.38, sy: 0.16 },
      { x: sx * 0.72, y: 0.5, z: -0.16, sx: 0.34, sy: 0.14 },
      { x: sx * 1.0, y: 0.48, z: -0.3, sx: 0.16, sy: 0.06 },
    ], dark, { roughness: 0.84 });
  }
  // fanned tail
  k.polyExtrude('tail', [[-0.1, 0], [0.1, 0], [0.34, -0.46], [0.16, -0.56], [0, -0.5], [-0.16, -0.56], [-0.34, -0.46]], 0.08, brown, {
    axis: 'y', pos: [0, 0.5, -0.36], roughness: 0.82,
  });
  // talons
  for (const sx of [-1, 1]) k.cylBetween('body', sx * 0.1, 0.4, 0.16, sx * 0.12, 0.28, 0.26, 0.04, 0.03, gold, { radialSegments: 5 });
  return finishFauna(k, 'fauna.aerial_scout', 'Elang Pengintai', 'bird_flying', {
    parents: { ...birdParents({ legs: true }), wingL: 'body', wingR: 'body', tail: 'body' },
    bones: birdBones(),
    anims: faunaAnims('bird_flying'),
  });
}

/** fauna.bird_small: Japanese green pheasant (kiji). */
export function buildBirdSmall(): O {
  const k = new SamuraiKit(425);
  const red = '#9a4a2a', green = '#2f5a4a', gold = '#c9a24a', dark = '#4a3320', cream = '#e3d5bd';
  // body
  k.ell('body', 0, 0.42, 0, 0.2, 0.22, 0.36, red, { radialSegs: 10, heightSegs: 7, roughness: 0.82 });
  k.ell('body', 0, 0.36, 0.08, 0.15, 0.14, 0.26, cream, { radialSegs: 8, heightSegs: 5, roughness: 0.84 });
  // neck + head (iridescent green)
  k.cylBetween('head', 0, 0.52, 0.28, 0, 0.78, 0.4, 0.11, 0.085, green, { radialSegments: 8, roughness: 0.6 });
  k.ell('head', 0, 0.82, 0.44, 0.11, 0.11, 0.12, green, { radialSegs: 9, heightSegs: 6, roughness: 0.58 });
  k.ell('head', 0, 0.78, 0.44, 0.1, 0.065, 0.1, red, { radialSegs: 8, heightSegs: 5, roughness: 0.7 });
  k.raw('head', 'cone', { x0: 0, y0: 0.82, z0: 0.54, x1: 0, y1: 0.79, z1: 0.68, rBot: 0.04, rTop: 0.01, radialSegments: 6 }, gold, { roughness: 0.55 });
  for (const sx of [-1, 1]) k.ell('head', sx * 0.07, 0.85, 0.47, 0.02, 0.022, 0.02, '#141210', { radialSegs: 5, heightSegs: 3 });
  k.ell('head', 0, 0.9, 0.42, 0.03, 0.06, 0.03, red, { radialSegs: 5, heightSegs: 3 });
  // wings
  for (const sx of [1, -1] as const) {
    const part = sx > 0 ? 'wingL' : 'wingR';
    k.ell(part, sx * 0.22, 0.44, -0.02, 0.06, 0.16, 0.26, '#7d3a20', { radialSegs: 7, heightSegs: 5, roughness: 0.84, rot: [0, 0, sx * 0.25] });
    k.ell(part, sx * 0.25, 0.42, -0.1, 0.025, 0.1, 0.18, dark, { radialSegs: 6, heightSegs: 4, rot: [0, 0, sx * 0.25] });
  }
  // long barred pheasant tail
  k.polySweep('tail', polyRect(1, 0.55, 0.15, 2), [
    { x: 0, y: 0.44, z: -0.3, sx: 0.09, sy: 0.07 },
    { x: 0.02, y: 0.52, z: -0.62, sx: 0.075, sy: 0.06 },
    { x: 0.04, y: 0.62, z: -0.94, sx: 0.06, sy: 0.05 },
    { x: 0.06, y: 0.7, z: -1.16, sx: 0.035, sy: 0.03 },
  ], '#6e4a2c', { roughness: 0.84 });
  for (const z of [-0.55, -0.75, -0.95]) k.torus('tail', 0.03, 0.56 + Math.abs(z) * 0.16, z, 0.062, 0.016, cream, { rot: [0.5, 0, 0] });
  // legs
  for (const [part, sx] of [['legL', 1], ['legR', -1]] as const) {
    k.cylBetween(part, sx * 0.08, 0.22, 0.02, sx * 0.09, 0.05, 0.04, 0.032, 0.026, gold, { radialSegments: 5 });
    for (const dz of [-0.05, 0.04, 0.1]) k.cylBetween(part, sx * 0.09, 0.03, 0.04, sx * 0.09, 0.025, 0.04 + dz, 0.022, 0.016, gold, { radialSegments: 4 });
  }
  return finishFauna(k, 'fauna.bird_small', 'Ayam Hutan Hijau', 'bird_ground', {
    parents: { ...birdParents({ legs: true }), head: 'body' },
    bones: { ...birdBones(), head: { parent: 'body', pivot: [0, 0.52, 0.28] } },
    anims: faunaAnims('bird_ground'),
  });
}
