/**
 * Halo / Space Marine Nature & Fauna:
 * - 6 Trees (prop.flora.*) — MANDATORY scripts/tree-v4.mjs with opacity: 0.4 on canopy!
 * - 2 Grass (prop.grass.*)
 * - 5 Rocks (prop.rock.*)
 * - 5 Fauna (fauna.*) — with explicit customAnimations (rest, move).
 */
// @ts-ignore — official standalone ESM tool without TS declaration
import { TREE_PRESETS, generateV4Tree } from '../tree-v4.mjs';
import { expandDustforgeToForgeV4 } from '../../src/standalone/svgCadExpand.ts';
import { CONTRACT_TARGET_M, fitAndGround } from '../v4/contract.ts';
import { rng, type P } from '../v4/kit.ts';
import { HaloKit, PAL, shade } from './kit.ts';
import { quadFaunaAnims, flyingFaunaAnims } from './anims.ts';

function buildTree(presetName: string, reg: string, slot: string, id: string, name: string, overrides: P): P {
  const tp = { ...TREE_PRESETS[presetName], slot, ...overrides };
  const { asset: raw } = generateV4Tree(tp);
  const asset = expandDustforgeToForgeV4(raw) as P;
  asset.id = id;
  asset.registryId = reg;
  asset.name = name;
  asset.category = 'prop';
  asset.rigKind = 'vegetation';
  asset.partParents = { trunk: null, ...(asset.parts.some((p: P) => p.part === 'canopy') ? { canopy: 'trunk' } : {}) };
  asset.customAnimations = [];
  // Enforce canopy opacity: 0.4 (anti-lollipop rule)
  for (const p of asset.parts as P[]) {
    if (p.part === 'canopy' || /canopy|leaf|leaves|foliage/i.test(String(p.part || ''))) {
      p.opacity = 0.4;
    }
  }
  fitAndGround(asset, CONTRACT_TARGET_M[reg]);
  return asset;
}

function buildAllTrees(): P[] {
  return [
    // Pohon Pinus (tall dark evergreen conifer)
    buildTree('Blue Spruce', 'prop.flora.tall', 'prop.flora.tall|0', 'sm_prop_flora_tall', 'Pohon Pinus Halo', {
      seed: 1041,
      bark: PAL.barkPine,
      leaf: PAL.leafPine,
      tips: PAL.tipsPine,
      height: 7.0,
    }),
    // Pohon Asing (alien icy crystalline drooping tree matching reference!)
    buildTree('Weeping Willow', 'prop.flora.bloom', 'prop.flora.bloom|1', 'sm_prop_flora_bloom', 'Pohon Asing Kristal', {
      seed: 2089,
      bark: PAL.barkAlien,
      leaf: PAL.leafAlien,
      tips: PAL.tipsAlien,
      droop: 0.92,
      density: 0.85,
      height: 6.4,
    }),
    // Pohon Kanopi (broad lush oak with opacity 0.4)
    buildTree('English Oak', 'prop.flora.canopy', 'prop.flora.canopy|2', 'sm_prop_flora_canopy', 'Pohon Kanopi Lebat', {
      seed: 3341,
      bark: PAL.barkOak,
      leaf: PAL.leafOak,
      tips: PAL.tipsOak,
      height: 6.6,
      branches: 16,
      forks: 8,
      shoots: 4,
      leafSize: 0.38,
      density: 0.96,
      spread: 0.85,
    }),
    // Pohon Kering (dead gnarled snag)
    buildTree('Dead / Dry Snag', 'prop.flora.dry', 'prop.flora.dry|3', 'sm_prop_flora_dry', 'Pohon Kering Gundul', {
      seed: 4519,
      bark: PAL.barkDry,
      density: 0,
      height: 6.0,
    }),
    // Pohon Rindang (spreading banyan forest tree)
    buildTree('Ancient Banyan', 'prop.flora.spreading', 'prop.flora.spreading|4', 'sm_prop_flora_spreading', 'Pohon Rindang Hutan', {
      seed: 5842,
      bark: PAL.barkSpread,
      leaf: PAL.leafSpread,
      tips: PAL.tipsSpread,
      height: 6.4,
      branches: 18,
      forks: 8,
      shoots: 4,
      leafSize: 0.36,
      density: 0.95,
      spread: 0.92,
    }),
    // Rumpun Tinggi (tall bamboo/alien stalk grove)
    buildTree('Bamboo Grove', 'prop.flora.stalks', 'prop.flora.stalks|5', 'sm_prop_flora_stalks', 'Rumpun Bambu Asing', {
      seed: 6711,
      bark: PAL.barkStalk,
      leaf: PAL.leafStalk,
      tips: PAL.tipsStalk,
      height: 6.2,
    }),
  ];
}

function makeGrass(id: string, reg: string, name: string, count: number, hMax: number, seed: number): P {
  const k = new HaloKit();
  const r = rng(seed);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + (r() - 0.5) * 0.4;
    const rad = 0.04 + r() * 0.18;
    const x0 = Math.cos(a) * rad, z0 = Math.sin(a) * rad;
    const h = hMax * (0.50 + r() * 0.50);
    const lean = 0.16 + r() * 0.24;
    k.tube('foliage', [
      [x0, 0.0, z0, 0.052],
      [x0 + Math.cos(a) * lean * 0.45, h * 0.58, z0 + Math.sin(a) * lean * 0.45, 0.042],
      [x0 + Math.cos(a) * lean, h, z0 + Math.sin(a) * lean, 0.036],
    ], i % 3 === 0 ? PAL.grassLo : i % 2 === 0 ? PAL.grass : PAL.grassHi, { radialSegments: 5, roughness: 0.85 });
  }
  const asset = k.finish(id, reg, name, 'prop', 'vegetation', {
    animations: [{ name: 'idle', tracks: [{ part: 'foliage', axis: 'rotZ', amp: 0.05, freq: 1.0 }] }],
    customAnimations: [],
  });
  fitAndGround(asset, undefined, { ground: true });
  return asset;
}

function makeRock(id: string, reg: string, name: string, variant: 'small' | 'cluster' | 'boulder' | 'slab' | 'spire'): P {
  const k = new HaloKit();
  if (variant === 'small') {
    k.ell('rock', 0, 0.20, 0, 0.34, 0.22, 0.30, PAL.rock, { radialSegs: 6, heightSegs: 4, roughness: 0.94, rot: [0.1, 0.4, 0.05] });
    k.ell('rock', 0.22, 0.14, 0.16, 0.22, 0.16, 0.18, PAL.rockLo, { radialSegs: 6, heightSegs: 3, roughness: 0.95, rot: [-0.08, 0.9, 0] });
    k.ell('rock', -0.18, 0.12, -0.12, 0.18, 0.13, 0.16, PAL.rockHi, { radialSegs: 5, heightSegs: 3, roughness: 0.92 });
  } else if (variant === 'cluster') {
    k.ell('rock', -0.22, 0.42, -0.08, 0.40, 0.46, 0.36, PAL.rock, { radialSegs: 7, heightSegs: 4, roughness: 0.94, rot: [0.06, 0.35, -0.08] });
    k.ell('rock', 0.34, 0.30, 0.18, 0.32, 0.34, 0.28, PAL.rockHi, { radialSegs: 6, heightSegs: 4, roughness: 0.92, rot: [-0.1, 1.1, 0.08] });
    k.ell('rock', -0.04, 0.22, 0.42, 0.28, 0.24, 0.26, PAL.rockLo, { radialSegs: 6, heightSegs: 3, roughness: 0.95, rot: [0.08, 0.6, 0] });
    k.ell('rock', 0.12, 0.16, -0.34, 0.24, 0.18, 0.22, PAL.rockDk, { radialSegs: 5, heightSegs: 3, roughness: 0.95 });
  } else if (variant === 'boulder') {
    k.ell('rock', 0, 0.62, 0, 0.88, 0.68, 0.78, PAL.rock, { radialSegs: 7, heightSegs: 5, roughness: 0.93, rot: [0.08, 0.45, -0.05] });
    k.ell('rock', -0.52, 0.46, 0.36, 0.54, 0.48, 0.46, PAL.rockLo, { radialSegs: 6, heightSegs: 4, roughness: 0.95, rot: [-0.1, 1.2, 0.12] });
    k.ell('rock', 0.58, 0.40, -0.26, 0.50, 0.42, 0.44, PAL.rockHi, { radialSegs: 6, heightSegs: 4, roughness: 0.91, rot: [0.05, 0.8, -0.08] });
    k.ell('rock', 0.08, 1.06, -0.06, 0.52, 0.28, 0.44, PAL.rockHi, { radialSegs: 6, heightSegs: 3, roughness: 0.92, rot: [-0.08, 0.3, 0.06] });
    k.ell('rock', -0.18, 0.22, -0.58, 0.42, 0.24, 0.38, PAL.rockDk, { radialSegs: 6, heightSegs: 3, roughness: 0.95 });
  } else if (variant === 'slab') {
    k.box('rock', 0, 0.16, 0, 0.98, 0.32, 0.86, PAL.rock, { bevel: 0.10, roughness: 0.93, rot: [0, 0.25, 0] });
    k.box('rock', 0.18, 0.34, -0.10, 0.66, 0.16, 0.56, PAL.rockHi, { bevel: 0.07, roughness: 0.91, rot: [0, -0.2, 0] });
    k.ell('rock', -0.28, 0.22, 0.24, 0.24, 0.14, 0.22, PAL.rockLo, { radialSegs: 6, heightSegs: 3, roughness: 0.95 });
  } else {
    // spire
    k.cyl('rock', 0, 0, 0, 0.48, 0.12, 1.48, PAL.rockLo, { radialSegments: 6, roughness: 0.93 });
    k.cyl('rock', 0.24, 0, 0.14, 0.28, 0.08, 0.96, PAL.rockHi, { radialSegments: 5, roughness: 0.91, rot: [0.08, 0.4, -0.12] });
    k.cyl('rock', -0.24, 0, -0.12, 0.24, 0.10, 0.72, PAL.rock, { radialSegments: 5, roughness: 0.94, rot: [-0.06, 0.9, 0.1] });
  }
  const asset = k.finish(id, reg, name, 'prop', 'prop_static', {
    animations: [],
    customAnimations: [],
  });
  fitAndGround(asset, undefined, { ground: true });
  return asset;
}

/** 1. fauna.ambient_ground — Makhluk Darat (Armored Alien Reptilian Crawler!) */
function makeAmbientGround(): P {
  const k = new HaloKit();
  // Low armored reptile body
  k.loftHull('body', [
    { z: -0.46, y: 0.38, w: 0.42, h: 0.28 },
    { z: -0.05, y: 0.42, w: 0.58, h: 0.36 },
    { z:  0.34, y: 0.40, w: 0.50, h: 0.30 },
    { z:  0.58, y: 0.36, w: 0.32, h: 0.22 },
  ], PAL.faunaScale, { cornerRadius: 0.22, roughness: 0.76 });
  // Dorsal carapace armor plates & ridges
  for (let i = 0; i < 4; i++) {
    const pz = -0.32 + i * 0.22;
    k.box('body', 0, 0.58, pz, 0.34 - Math.abs(i - 1.5) * 0.05, 0.10, 0.16, PAL.faunaDark, { bevel: 0.025, roughness: 0.8 });
  }
  // Head & snapping jaw pointing +Z
  k.box('body', 0, 0.38, 0.68, 0.30, 0.20, 0.30, PAL.faunaScale, { bevel: 0.04 });
  k.pbox('body', -0.13, 0.43, 0.78, 0.06, 0.06, 0.06, PAL.faunaEye, { emissive: true, emissiveIntensity: 1.3 });
  k.pbox('body',  0.13, 0.43, 0.78, 0.06, 0.06, 0.06, PAL.faunaEye, { emissive: true, emissiveIntensity: 1.3 });
  // Tapered armored tail (-Z)
  k.tube('tail', [
    [0, 0.38, -0.44, 0.14],
    [0, 0.30, -0.72, 0.10],
    [0, 0.22, -0.96, 0.055],
  ], PAL.faunaDark, { radialSegments: 6 });
  // 4 stubby reptile legs
  for (const [nm, lx, lz] of [['legFL', 0.28, 0.26], ['legFR', -0.28, 0.26], ['legBL', 0.28, -0.28], ['legBR', -0.28, -0.28]] as const) {
    k.cylBetween(nm, lx, 0.34, lz, lx * 1.18, 0.0, lz + (lz > 0 ? 0.04 : -0.04), 0.085, 0.065, PAL.faunaDark, { radialSegments: 6 });
  }
  const asset = k.finish('sm_fauna_ambient_ground', 'fauna.ambient_ground', 'Makhluk Darat Asing', 'prop', 'reptile', {
    partParents: { body: null, tail: 'body', legFL: 'body', legFR: 'body', legBL: 'body', legBR: 'body' },
    bones: {
      body:  { parent: null,   pivot: [0, 0.40, 0] },
      tail:  { parent: 'body', pivot: [0, 0.38, -0.44] },
      legFL: { parent: 'body', pivot: [0.28, 0.34, 0.26] },
      legFR: { parent: 'body', pivot: [-0.28, 0.34, 0.26] },
      legBL: { parent: 'body', pivot: [0.28, 0.34, -0.28] },
      legBR: { parent: 'body', pivot: [-0.28, 0.34, -0.28] },
    },
    animations: [],
    customAnimations: quadFaunaAnims(),
  });
  fitAndGround(asset, undefined, { ground: true });
  return asset;
}

/** 2. fauna.aerial_scout — Drone Pengintai (UNSC Quad-Rotor Recon Drone, floating!) */
function makeAerialScout(): P {
  const k = new HaloKit();
  // Armored olive spherical/octagonal drone core
  k.ell('body', 0, 1.05, 0, 0.34, 0.28, 0.38, PAL.olive, { radialSegs: 10, heightSegs: 7, metalness: 0.48, roughness: 0.42 });
  // Forward central cyan optic lens eye (+Z)
  k.cylBetween('body', 0, 1.05, 0.24, 0, 1.05, 0.44, 0.16, 0.14, PAL.steelLo, { radialSegments: 10, metalness: 0.7 });
  k.ell('body', 0, 1.05, 0.43, 0.11, 0.11, 0.06, PAL.cyan, { emissive: true, emissiveIntensity: 1.85, radialSegs: 8, heightSegs: 5 });
  // Top twin sensor antennas
  k.cyl('body', -0.10, 1.30, -0.12, 0.04, 0.036, 0.32, PAL.steelHi, { radialSegments: 6, metalness: 0.7 });
  k.cyl('body',  0.10, 1.30, -0.12, 0.04, 0.036, 0.44, PAL.steelHi, { radialSegments: 6, metalness: 0.7 });
  // Lower landing stabilizer strut
  k.cylBetween('body', 0, 0.80, -0.05, 0, 0.56, 0.05, 0.05, 0.04, PAL.steelLo, { radialSegments: 6 });
  // Outrigger ducted rotor arms (wingL/wingR) with glowing cyan thrust rings!
  for (const [side, nm] of [[1, 'wingL'], [-1, 'wingR']] as const) {
    k.cylBetween(nm, side * 0.28, 1.08, 0.0, side * 0.64, 1.12, 0.0, 0.055, 0.048, PAL.steelLo, { radialSegments: 6, metalness: 0.6 });
    for (const pz of [-0.26, 0.26]) {
      k.cylBetween(nm, side * 0.64, 1.12, 0.0, side * 0.64, 1.12, pz, 0.045, 0.045, PAL.steelLo, { radialSegments: 6 });
      k.torus(nm, side * 0.64, 1.12, pz, 0.22, 0.045, PAL.oliveHi, { metalness: 0.48 });
      k.cyl(nm, side * 0.64, 1.08, pz, 0.16, 0.16, 0.05, PAL.cyanSoft, { emissive: true, emissiveIntensity: 1.4, opacity: 0.72, radialSegments: 8 });
    }
  }
  return k.finish('sm_fauna_aerial_scout', 'fauna.aerial_scout', 'Drone Pengintai UNSC', 'prop', 'bird_flying', {
    partParents: { body: null, wingL: 'body', wingR: 'body' },
    bones: {
      body:  { parent: null,   pivot: [0, 1.05, 0] },
      wingL: { parent: 'body', pivot: [0.28, 1.08, 0] },
      wingR: { parent: 'body', pivot: [-0.28, 1.08, 0] },
    },
    animations: [],
    customAnimations: flyingFaunaAnims(),
  });
}

/** 3. fauna.critter_small — Small alien lizard crawler. */
function makeCritterSmall(): P {
  const k = new HaloKit();
  k.ell('body', 0, 0.22, 0, 0.18, 0.12, 0.36, PAL.grass, { radialSegs: 8, heightSegs: 5 });
  k.box('body', 0, 0.24, 0.40, 0.20, 0.14, 0.22, shade(PAL.grass, 0.12), { bevel: 0.03 });
  k.tube('tail', [[0, 0.20, -0.34, 0.08], [0, 0.14, -0.64, 0.055], [0, 0.10, -0.88, 0.038]], PAL.grassLo, { radialSegments: 5 });
  for (const [nm, lx, lz] of [['legFL', 0.18, 0.22], ['legFR', -0.18, 0.22], ['legBL', 0.18, -0.22], ['legBR', -0.18, -0.22]] as const) {
    k.cylBetween(nm, lx, 0.20, lz, lx * 1.35, 0.0, lz, 0.048, 0.038, PAL.grassLo, { radialSegments: 5 });
  }
  const asset = k.finish('sm_fauna_critter_small', 'fauna.critter_small', 'Kadal Asing Kecil', 'prop', 'reptile', {
    partParents: { body: null, tail: 'body', legFL: 'body', legFR: 'body', legBL: 'body', legBR: 'body' },
    bones: {
      body: { parent: null, pivot: [0, 0.22, 0] },
      tail: { parent: 'body', pivot: [0, 0.20, -0.34] },
      legFL: { parent: 'body', pivot: [0.18, 0.20, 0.22] },
      legFR: { parent: 'body', pivot: [-0.18, 0.20, 0.22] },
      legBL: { parent: 'body', pivot: [0.18, 0.20, -0.22] },
      legBR: { parent: 'body', pivot: [-0.18, 0.20, -0.22] },
    },
    animations: [],
    customAnimations: quadFaunaAnims(),
  });
  fitAndGround(asset, undefined, { ground: true });
  return asset;
}

/** 4. fauna.herbivore_med — Medium armored alien stag/grazer. */
function makeHerbivoreMed(): P {
  const k = new HaloKit();
  k.loftHull('body', [
    { z: -0.48, y: 0.78, w: 0.38, h: 0.36 },
    { z:  0.0,  y: 0.80, w: 0.44, h: 0.42 },
    { z:  0.46, y: 0.82, w: 0.38, h: 0.38 },
  ], PAL.faunaBelly, { cornerRadius: 0.26, roughness: 0.8 });
  k.cylBetween('body', 0, 0.84, 0.42, 0, 1.24, 0.64, 0.14, 0.095, PAL.faunaScale, { radialSegments: 6 });
  k.ell('body', 0, 1.28, 0.72, 0.13, 0.12, 0.22, PAL.faunaScale, { radialSegs: 7, heightSegs: 5 });
  // Swept alien horns
  k.tube('body', [[0.08, 1.36, 0.62, 0.042], [0.16, 1.56, 0.50, 0.036]], PAL.faunaDark, { radialSegments: 5 });
  k.tube('body', [[-0.08, 1.36, 0.62, 0.042], [-0.16, 1.56, 0.50, 0.036]], PAL.faunaDark, { radialSegments: 5 });
  k.tube('tail', [[0, 0.78, -0.46, 0.055], [0, 0.62, -0.66, 0.04]], PAL.faunaDark, { radialSegments: 5 });
  for (const [nm, lx, lz] of [['legFL', 0.16, 0.34], ['legFR', -0.16, 0.34], ['legBL', 0.16, -0.36], ['legBR', -0.16, -0.36]] as const) {
    k.cylBetween(nm, lx, 0.74, lz, lx, 0.0, lz, 0.068, 0.048, PAL.faunaDark, { radialSegments: 6 });
  }
  const asset = k.finish('sm_fauna_herbivore_med', 'fauna.herbivore_med', 'Herbivora Asing', 'prop', 'quadruped', {
    partParents: { body: null, tail: 'body', legFL: 'body', legFR: 'body', legBL: 'body', legBR: 'body' },
    bones: {
      body: { parent: null, pivot: [0, 0.80, 0] },
      tail: { parent: 'body', pivot: [0, 0.78, -0.46] },
      legFL: { parent: 'body', pivot: [0.16, 0.74, 0.34] },
      legFR: { parent: 'body', pivot: [-0.16, 0.74, 0.34] },
      legBL: { parent: 'body', pivot: [0.16, 0.74, -0.36] },
      legBR: { parent: 'body', pivot: [-0.16, 0.74, -0.36] },
    },
    animations: [],
    customAnimations: quadFaunaAnims(),
  });
  fitAndGround(asset, undefined, { ground: true });
  return asset;
}

/** 5. fauna.bird_small — Small winged recon bird / micro-drone (floating!). */
function makeBirdSmall(): P {
  const k = new HaloKit();
  k.ell('body', 0, 1.05, 0, 0.16, 0.13, 0.32, PAL.unscBlueHi, { radialSegs: 8, heightSegs: 5 });
  k.ell('body', 0, 1.12, 0.32, 0.11, 0.10, 0.12, PAL.medicWhite, { radialSegs: 7, heightSegs: 5 });
  k.cylBetween('body', 0, 1.10, 0.40, 0, 1.08, 0.56, 0.048, 0.015, PAL.visor, { radialSegments: 5 });
  for (const [side, nm] of [[1, 'wingL'], [-1, 'wingR']] as const) {
    k.box(nm, side * 0.38, 1.08, -0.02, 0.52, 0.06, 0.28, PAL.unscBlue, { bevel: 0.02 });
    k.box(nm, side * 0.72, 1.10, -0.08, 0.28, 0.05, 0.20, PAL.cyanSoft, { bevel: 0.015, emissive: true, emissiveIntensity: 0.8 });
  }
  return k.finish('sm_fauna_bird_small', 'fauna.bird_small', 'Burung Pengintai Biru', 'prop', 'bird_flying', {
    partParents: { body: null, wingL: 'body', wingR: 'body' },
    bones: {
      body:  { parent: null,   pivot: [0, 1.05, 0] },
      wingL: { parent: 'body', pivot: [0.14, 1.08, 0] },
      wingR: { parent: 'body', pivot: [-0.14, 1.08, 0] },
    },
    animations: [],
    customAnimations: flyingFaunaAnims(),
  });
}

export function buildAllNature(): P[] {
  return [
    ...buildAllTrees(),
    makeGrass('sm_prop_grass_tuft', 'prop.grass.tuft', 'Semak Kecil', 6, 0.62, 701),
    makeGrass('sm_prop_grass_tall', 'prop.grass.tall', 'Semak Tinggi', 8, 0.96, 702),
    makeRock('sm_prop_rock_small', 'prop.rock.small', 'Batu Kecil', 'small'),
    makeRock('sm_prop_rock_cluster', 'prop.rock.cluster', 'Gugusan Batu', 'cluster'),
    makeRock('sm_prop_rock_boulder', 'prop.rock.boulder', 'Batu Besar', 'boulder'),
    makeAmbientGround(),
    makeAerialScout(),
    makeCritterSmall(),
    makeHerbivoreMed(),
    makeBirdSmall(),
    makeRock('sm_prop_rock_slab', 'prop.rock.slab', 'Batu Pipih', 'slab'),
    makeRock('sm_prop_rock_spire', 'prop.rock.spire', 'Batu Tegak', 'spire'),
  ];
}
