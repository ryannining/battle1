/**
 * Kerajaan Mario — flora (official tree-v4.mjs), grass, rocks, fauna & fx.
 */
// @ts-ignore — official standalone tree tool (no .d.ts)
import { generateV4Tree, TREE_PRESETS, makeEntry } from '../tree-v4.mjs';
import { expandDustforgeToForgeV4 } from '../../src/standalone/svgCadExpand.ts';
import { MK, PAL, simpleClip } from './kit.ts';
import { fitAndGround, CONTRACT_TARGET_M } from '../v4/contract.ts';
import { P, polyPolygon, polyStar } from '../v4/kit.ts';

export function buildFlora(themeId: string): { assets: P[]; entries: P[] } {
  const assets: P[] = [];
  const entries: P[] = [];
  const specs: Array<{ preset: string; slot: string; name: string; seed: number; bark: string; leaf: string; tips: string; params?: P }> = [
    { preset: 'Blue Spruce', slot: 'prop.flora.tall|0', name: 'Pohon Pinus', seed: 755, bark: '#8a5528', leaf: '#2f9a42', tips: '#8fe05a' },
    { preset: 'Cherry Bloom', slot: 'prop.flora.bloom|1', name: 'Pohon Asing (Biru)', seed: 984, bark: '#6b4a8f', leaf: '#3fb8f0', tips: '#d8f4ff', params: { density: 0.92, leafSize: 0.32 } },
    { preset: 'English Oak', slot: 'prop.flora.canopy|2', name: 'Pohon Kanopi', seed: 334, bark: '#8a5528', leaf: '#3fb54a', tips: '#a2e86a' },
    { preset: 'Dead / Dry Snag', slot: 'prop.flora.dry|3', name: 'Pohon Kering', seed: 519, bark: '#6e4520', leaf: '#8a6a3a', tips: '#c9a36a', params: { density: 0.15 } },
    { preset: 'Ancient Banyan', slot: 'prop.flora.spreading|4', name: 'Pohon Rindang', seed: 842, bark: '#8a5528', leaf: '#46b84e', tips: '#a8ef6c' },
    { preset: 'Bamboo Grove', slot: 'prop.flora.stalks|5', name: 'Rumpun Bambu', seed: 711, bark: '#8fbf3f', leaf: '#4fc453', tips: '#b6f07a' },
  ];
  for (const sp of specs) {
    const tp: P = { ...TREE_PRESETS[sp.preset], slot: sp.slot, seed: sp.seed, bark: sp.bark, leaf: sp.leaf, tips: sp.tips, ...(sp.params ?? {}) };
    const { asset } = generateV4Tree(tp);
    const expanded: P = expandDustforgeToForgeV4(asset);
    const reg = sp.slot.split('|')[0];
    expanded.id = `${themeId}_${reg.replace(/\./g, '_')}`;
    expanded.name = sp.name;
    fitAndGround(expanded, CONTRACT_TARGET_M[reg]);
    assets.push(expanded);
    entries.push(makeEntry(expanded, tp, sp.preset, `${sp.name} (Kerajaan Mario)`, themeId));
  }
  return { assets, entries };
}

function finishProp(k: MK, themeId: string, reg: string, name: string, rigKind: string, opts: {
  target?: [number, number, number]; ground?: boolean; animations?: P[]; customAnimations?: P[];
  partParents?: Record<string, string | null>; combatKind?: string;
} = {}): P {
  const asset: P = k.finish(`${themeId}_${reg.replace(/\./g, '_')}`, reg, name, reg.startsWith('fauna.') ? 'prop' : reg.startsWith('fx.') ? 'fx' : 'prop', rigKind, {
    ...(opts.combatKind ? { combatKind: opts.combatKind } : {}),
    partParents: opts.partParents ?? {},
    bones: {},
    animations: opts.animations ?? [],
    customAnimations: opts.customAnimations ?? [],
  });
  if (opts.target) fitAndGround(asset, opts.target, { ground: opts.ground !== false });
  else fitAndGround(asset);
  return asset;
}

export function buildScatter(themeId: string): P[] {
  const out: P[] = [];

  // prop.grass.tuft (~0.8 × 0.7 × 0.8)
  {
    const k = new MK();
    const blades: Array<[number, number, number, number]> = [[0, 0, 0, 0.8], [-0.22, 0.05, 0.1, 0.55], [0.2, -0.04, 0.12, 0.6], [-0.1, -0.2, -0.1, 0.5], [0.16, 0.2, -0.12, 0.5]];
    for (const [x, z, yaw, h] of blades) {
      k.cylBetween('grass', x, 0, z, x + Math.sin(yaw) * 0.18, h, z + Math.cos(yaw) * 0.18, 0.14, 0.035, PAL.leaf, { radialSegments: 6 });
    }
    k.star('grass', 0.05, 0.5, 0.22, 0.14, PAL.yellow, 0.06);
    k.ell('grass', -0.2, 0.3, -0.18, 0.16, 0.22, 0.16, PAL.greenLight, { radialSegs: 6, heightSegs: 4 });
    out.push(finishProp(k, themeId, 'prop.grass.tuft', 'Semak Kecil', 'vegetation', {
      target: [0.8, 0.7, 0.8], animations: [{ name: 'idle', tracks: [{ part: 'grass', axis: 'rotZ', amp: 0.04, freq: 1.2 }] }],
    }));
  }

  // prop.grass.tall (~0.8 × 1.0 × 0.8)
  {
    const k = new MK();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const r = 0.24;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      k.cylBetween('grass', x, 0, z, x * 1.3, 0.8 + (i % 2) * 0.2, z * 1.3, 0.11, 0.035, i % 2 ? PAL.leaf : PAL.leafDark, { radialSegments: 6 });
      k.ell('grass', x * 1.3, 0.86 + (i % 2) * 0.2, z * 1.3, 0.13, 0.2, 0.13, PAL.greenLight, { radialSegs: 6, heightSegs: 4 });
    }
    k.ell('grass', 0, 0.14, 0, 0.28, 0.16, 0.28, PAL.leafDark, { radialSegs: 7, heightSegs: 4 });
    out.push(finishProp(k, themeId, 'prop.grass.tall', 'Semak Tinggi', 'vegetation', {
      target: [0.8, 1.0, 0.8], animations: [{ name: 'idle', tracks: [{ part: 'grass', axis: 'rotZ', amp: 0.05, freq: 1.0 }] }],
    }));
  }

  // rocks with golden sparkle crystals
  const rock = (reg: string, name: string, size: number, target: [number, number, number], seed: number) => {
    const k = new MK();
    k.polyExtrude('rock', polyPolygon(size, 7, seed * 0.13), size * 1.2, PAL.stone, { axis: 'y', pos: [0, size * 0.5, 0], roughness: 0.86 });
    k.ell('rock', size * 0.25, size * 0.75, size * 0.1, size * 0.55, size * 0.4, size * 0.5, PAL.stoneLight, { radialSegs: 8, heightSegs: 5 });
    k.ell('rock', -size * 0.5, size * 0.35, size * 0.25, size * 0.4, size * 0.32, size * 0.4, PAL.stoneDark, { radialSegs: 7, heightSegs: 4 });
    // gold sparkle bits
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1 + seed;
      k.star('rock', Math.cos(a) * size * 0.55, size * (0.35 + i * 0.22), Math.sin(a) * size * 0.55, size * 0.2, PAL.gold, 0.06);
    }
    k.ell('rock', size * 0.6, size * 0.25, -size * 0.5, size * 0.34, size * 0.26, size * 0.34, PAL.stoneWarm, { radialSegs: 7, heightSegs: 4 });
    out.push(finishProp(k, themeId, reg, name, 'prop_static', { target, animations: [{ name: 'idle', tracks: [{ part: 'rock', axis: 'rotZ', amp: 0.002, freq: 0.3 }] }] }));
  };
  rock('prop.rock.small', 'Batu Kecil', 0.55, [0.8, 0.6, 0.8], 3);
  rock('prop.rock.cluster', 'Gugusan Batu', 0.8, [1.2, 1.0, 1.2], 7);
  rock('prop.rock.boulder', 'Batu Besar', 1.1, [1.8, 1.6, 1.8], 11);

  // fauna.ambient_ground — Goomba
  {
    const k = new MK();
    k.ell('body', 0, 0.82, 0, 0.5, 0.36, 0.62, PAL.cream, { radialSegs: 12, heightSegs: 7 });
    k.ell('body', 0, 1.12, 0, 0.72, 0.42, 0.78, PAL.brown, { radialSegs: 12, heightSegs: 7 });
    k.ell('head', 0, 1.0, 0.62, 0.5, 0.26, 0.34, PAL.brown, { radialSegs: 10, heightSegs: 6 });
    // eyebrows + eyes + fangs
    for (const side of [-1, 1]) {
      k.ell('head', side * 0.24, 1.2, 0.66, 0.13, 0.16, 0.09, PAL.white, { radialSegs: 7, heightSegs: 5 });
      k.ell('head', side * 0.22, 1.18, 0.73, 0.06, 0.08, 0.04, PAL.black, { radialSegs: 6, heightSegs: 4 });
      k.pbox('head', side * 0.24, 1.38, 0.62, 0.34, 0.09, 0.1, PAL.black, { rot: [0, 0, side * 0.35] });
    }
    k.pbox('head', 0, 1.0, 0.82, 0.36, 0.1, 0.08, PAL.black);
    for (const side of [-1, 1]) k.cylBetween('head', side * 0.14, 1.0, 0.84, side * 0.14, 1.16, 0.86, 0.05, 0.02, PAL.white, { radialSegments: 5 });
    // 4 little feet
    const feet: Array<[string, number, number]> = [['legFL', 0.36, 0.3], ['legFR', -0.36, 0.3], ['legBL', 0.3, -0.34], ['legBR', -0.3, -0.34]];
    for (const [name, x, z] of feet) k.ell(name, x, 0.12, z, 0.22, 0.14, 0.32, PAL.brownDark, { radialSegs: 7, heightSegs: 4 });
    const customAnimations = [
      simpleClip('rest', 1.4, true, [
        { t: 0.0, rootPos: [0, 0, 0], parts: { body: [0, 0, 0], head: [0, 0, 0] } },
        { t: 0.33, rootPos: [0, 0.02, 0], parts: { body: [0.02, 0, 0], head: [-0.02, 0, 0] } },
        { t: 0.67, rootPos: [0, 0, 0], parts: { body: [0, 0, 0], head: [0, 0, 0] } },
        { t: 1.0, rootPos: [0, 0.02, 0], parts: { body: [-0.02, 0, 0], head: [0.02, 0, 0] } },
      ]),
      simpleClip('move', 0.7, true, [
        { t: 0.0, rootPos: [0, 0.02, 0.04], parts: { body: [0.08, 0, 0.06], legFL: [-0.4, 0, 0], legBR: [-0.4, 0, 0], legFR: [0.4, 0, 0], legBL: [0.4, 0, 0] } },
        { t: 0.33, rootPos: [0, 0.08, 0], parts: { body: [0.0, 0, 0], legFL: [0, 0, 0], legBR: [0, 0, 0], legFR: [0, 0, 0], legBL: [0, 0, 0] } },
        { t: 0.67, rootPos: [0, 0.02, 0.04], parts: { body: [0.08, 0, -0.06], legFL: [0.4, 0, 0], legBR: [0.4, 0, 0], legFR: [-0.4, 0, 0], legBL: [-0.4, 0, 0] } },
        { t: 1.0, rootPos: [0, 0.08, 0], parts: { body: [0.0, 0, 0], legFL: [0, 0, 0], legBR: [0, 0, 0], legFR: [0, 0, 0], legBL: [0, 0, 0] } },
      ]),
    ];
    out.push(finishProp(k, themeId, 'fauna.ambient_ground', 'Makhluk Darat (Goomba)', 'quadruped', {
      target: [1.0, 1.0, 1.4], customAnimations,
      partParents: { body: null, head: 'body', legFL: 'body', legFR: 'body', legBL: 'body', legBR: 'body' },
    }));
  }

  // fauna.aerial_scout — Luma star drone (floating)
  {
    const k = new MK();
    k.star('body', 0, 1.0, 0, 0.42, PAL.yellow, 0.26);
    k.ell('body', 0, 1.0, 0.16, 0.2, 0.2, 0.12, PAL.gold, { radialSegs: 8, heightSegs: 5, emissive: true, emissiveIntensity: 0.5 });
    for (const side of [-1, 1]) {
      k.ell('body', side * 0.09, 1.04, 0.29, 0.035, 0.06, 0.03, PAL.black, { radialSegs: 6, heightSegs: 4 });
    }
    k.ell('wingL', 0.48, 1.06, -0.02, 0.3, 0.08, 0.2, PAL.white, { radialSegs: 7, heightSegs: 4, roughness: 0.5 });
    k.ell('wingL', 0.66, 1.1, -0.04, 0.24, 0.06, 0.22, PAL.cream, { radialSegs: 7, heightSegs: 4 });
    // wingR built explicitly
    k.ell('wingR', -0.48, 1.06, -0.02, 0.3, 0.08, 0.2, PAL.white, { radialSegs: 7, heightSegs: 4, roughness: 0.5 });
    k.ell('wingR', -0.66, 1.1, -0.04, 0.24, 0.06, 0.22, PAL.cream, { radialSegs: 7, heightSegs: 4 });
    k.cylBetween('tail', 0, 0.72, -0.1, 0, 0.56, -0.4, 0.07, 0.04, PAL.gold, { radialSegments: 6 });
    k.star('tail', 0, 0.58, -0.46, 0.13, PAL.yellow, 0.06);
    const customAnimations = [
      simpleClip('rest', 1.6, true, [
        { t: 0.0, rootPos: [0, 0, 0], parts: { body: [0, 0, 0], wingL: [0, 0, 0.25], wingR: [0, 0, -0.25] } },
        { t: 0.33, rootPos: [0, 0.06, 0], parts: { body: [0.04, 0, 0], wingL: [0, 0, -0.1], wingR: [0, 0, 0.1] } },
        { t: 0.67, rootPos: [0, 0.02, 0], parts: { body: [0, 0, 0], wingL: [0, 0, 0.3], wingR: [0, 0, -0.3] } },
        { t: 1.0, rootPos: [0, 0.06, 0], parts: { body: [-0.04, 0, 0], wingL: [0, 0, -0.15], wingR: [0, 0, 0.15] } },
      ]),
      simpleClip('move', 0.8, true, [
        { t: 0.0, rootPos: [0, 0.04, 0], parts: { body: [0.1, 0, 0], wingL: [0, 0, 0.6], wingR: [0, 0, -0.6], tail: [0.2, 0, 0] } },
        { t: 0.33, rootPos: [0, 0.12, 0], parts: { body: [0, 0, 0], wingL: [0, 0, -0.5], wingR: [0, 0, 0.5], tail: [0, 0, 0] } },
        { t: 0.67, rootPos: [0, 0.04, 0], parts: { body: [-0.1, 0, 0], wingL: [0, 0, 0.6], wingR: [0, 0, -0.6], tail: [-0.2, 0, 0] } },
        { t: 1.0, rootPos: [0, 0.12, 0], parts: { body: [0, 0, 0], wingL: [0, 0, -0.5], wingR: [0, 0, 0.5], tail: [0, 0, 0] } },
      ]),
    ];
    out.push(finishProp(k, themeId, 'fauna.aerial_scout', 'Pengintai Udara (Bintang Bersayap)', 'bird_flying', {
      target: [1.0, 1.6, 1.4], ground: false, customAnimations,
      partParents: { body: null, wingL: 'body', wingR: 'body', tail: 'body' },
    }));
  }

  // fauna.critter_small — Koopa turtle
  {
    const k = new MK();
    k.ell('body', 0, 0.36, -0.05, 0.36, 0.26, 0.5, PAL.green, { radialSegs: 12, heightSegs: 6 });
    k.ell('body', 0, 0.26, 0.02, 0.32, 0.2, 0.42, PAL.yellow, { radialSegs: 10, heightSegs: 5 });
    // shell plates
    k.ell('body', 0, 0.52, -0.12, 0.3, 0.18, 0.38, PAL.greenDark, { radialSegs: 10, heightSegs: 5 });
    k.ell('body', 0, 0.64, -0.12, 0.14, 0.08, 0.18, PAL.cream, { radialSegs: 8, heightSegs: 4 });
    // head
    k.ell('head', 0, 0.44, 0.56, 0.2, 0.19, 0.22, PAL.yellow, { radialSegs: 10, heightSegs: 6 });
    for (const side of [-1, 1]) {
      k.ell('head', side * 0.1, 0.52, 0.74, 0.04, 0.05, 0.03, PAL.black, { radialSegs: 6, heightSegs: 4 });
    }
    k.ell('head', 0, 0.36, 0.74, 0.1, 0.07, 0.08, PAL.orange, { radialSegs: 6, heightSegs: 4 });
    // legs
    const legs: Array<[string, number, number]> = [['legFL', 0.3, 0.28], ['legFR', -0.3, 0.28], ['legBL', 0.28, -0.34], ['legBR', -0.28, -0.34]];
    for (const [name, x, z] of legs) k.ell(name, x, 0.12, z, 0.14, 0.12, 0.17, PAL.orange, { radialSegs: 7, heightSegs: 4 });
    k.tube('tail', [[0, 0.34, -0.56, 0.1], [0, 0.3, -0.76, 0.06], [0, 0.26, -0.86, 0.035]], PAL.green, { radialSegments: 6 });
    const customAnimations = [
      simpleClip('rest', 1.6, true, [
        { t: 0.0, rootPos: [0, 0, 0], parts: { body: [0, 0, 0], head: [0, 0, 0] } },
        { t: 0.33, rootPos: [0, 0, 0], parts: { body: [0.02, 0, 0], head: [-0.04, 0.02, 0] } },
        { t: 0.67, rootPos: [0, 0, 0], parts: { body: [0, 0, 0], head: [0, 0, 0] } },
        { t: 1.0, rootPos: [0, 0, 0], parts: { body: [-0.02, 0, 0], head: [0.04, -0.02, 0] } },
      ]),
      simpleClip('move', 0.8, true, [
        { t: 0.0, rootPos: [0, 0.03, 0], parts: { body: [0, 0, 0.05], legFL: [0.55, 0, 0], legBR: [0.55, 0, 0], legFR: [-0.55, 0, 0], legBL: [-0.55, 0, 0], tail: [0, 0.3, 0] } },
        { t: 0.33, rootPos: [0, 0.07, 0], parts: { body: [0.02, 0, 0], legFL: [0, 0, 0], legBR: [0, 0, 0], legFR: [0, 0, 0], legBL: [0, 0, 0], tail: [0, 0, 0] } },
        { t: 0.67, rootPos: [0, 0.03, 0], parts: { body: [0, 0, -0.05], legFL: [-0.55, 0, 0], legBR: [-0.55, 0, 0], legFR: [0.55, 0, 0], legBL: [0.55, 0, 0], tail: [0, -0.3, 0] } },
        { t: 1.0, rootPos: [0, 0.07, 0], parts: { body: [-0.02, 0, 0], legFL: [0, 0, 0], legBR: [0, 0, 0], legFR: [0, 0, 0], legBL: [0, 0, 0], tail: [0, 0, 0] } },
      ]),
    ];
    out.push(finishProp(k, themeId, 'fauna.critter_small', 'Fauna Kecil (Koopa)', 'reptile', {
      target: [1.0, 0.6, 1.4], customAnimations,
      partParents: { body: null, head: 'body', legFL: 'body', legFR: 'body', legBL: 'body', legBR: 'body', tail: 'body' },
    }));
  }

  // fauna.herbivore_med — Yoshi-like green dino
  {
    const k = new MK();
    k.ell('body', 0, 0.78, -0.1, 0.38, 0.44, 0.6, PAL.green, { radialSegs: 12, heightSegs: 6 });
    k.ell('body', 0, 0.68, 0.02, 0.28, 0.3, 0.44, PAL.cream, { radialSegs: 10, heightSegs: 5 });
    k.ell('body', 0, 1.18, -0.16, 0.34, 0.18, 0.4, PAL.red, { radialSegs: 10, heightSegs: 5 });
    k.ell('body', 0, 1.2, -0.16, 0.25, 0.13, 0.31, PAL.cream, { radialSegs: 10, heightSegs: 4 });
    // neck + head
    k.cylBetween('head', 0, 1.06, 0.42, 0, 1.42, 0.62, 0.24, 0.2, PAL.green, { radialSegments: 9 });
    k.ell('head', 0, 1.48, 0.74, 0.24, 0.23, 0.32, PAL.green, { radialSegs: 10, heightSegs: 6 });
    k.ell('head', 0, 1.4, 1.02, 0.19, 0.15, 0.22, PAL.cream, { radialSegs: 8, heightSegs: 5 });
    for (const side of [-1, 1]) {
      k.ell('head', side * 0.19, 1.58, 0.8, 0.09, 0.1, 0.09, PAL.white, { radialSegs: 7, heightSegs: 4 });
      k.ell('head', side * 0.22, 1.58, 0.87, 0.045, 0.05, 0.04, PAL.black, { radialSegs: 6, heightSegs: 4 });
    }
    k.ell('head', 0, 1.36, 1.18, 0.05, 0.04, 0.04, PAL.red, { radialSegs: 6, heightSegs: 4 });
    k.tube('tail', [[0, 0.86, -0.62, 0.16], [0, 1.0, -0.86, 0.12], [0, 1.14, -1.02, 0.04]], PAL.green, { radialSegments: 6 });
    const legs: Array<[string, number, number]> = [['legFL', 0.28, 0.34], ['legFR', -0.28, 0.34], ['legBL', 0.26, -0.4], ['legBR', -0.26, -0.4]];
    for (const [name, x, z] of legs) {
      k.cylBetween(name, x, 0.62, z, x, 0.16, z + 0.02, 0.14, 0.11, PAL.green, { radialSegments: 8 });
      k.ell(name, x, 0.09, z + 0.08, 0.15, 0.09, 0.22, PAL.orange, { radialSegs: 7, heightSegs: 4 });
    }
    const customAnimations = [
      simpleClip('rest', 1.8, true, [
        { t: 0.0, rootPos: [0, 0, 0], parts: { body: [0, 0, 0], head: [0, 0, 0], tail: [0, 0, 0] } },
        { t: 0.33, rootPos: [0, 0, 0], parts: { body: [0.02, 0, 0], head: [-0.04, 0, 0], tail: [0, 0.2, 0] } },
        { t: 0.67, rootPos: [0, 0, 0], parts: { body: [0, 0, 0], head: [0, 0, 0], tail: [0, 0, 0] } },
        { t: 1.0, rootPos: [0, 0, 0], parts: { body: [-0.02, 0, 0], head: [0.04, 0, 0], tail: [0, -0.2, 0] } },
      ]),
      simpleClip('move', 0.9, true, [
        { t: 0.0, rootPos: [0, 0.02, 0], parts: { body: [0.04, 0, 0.04], legFL: [-0.5, 0, 0], legBR: [-0.5, 0, 0], legFR: [0.5, 0, 0], legBL: [0.5, 0, 0], head: [0.05, 0, 0], tail: [0, 0.25, 0] } },
        { t: 0.33, rootPos: [0, 0.07, 0], parts: { body: [0, 0, 0], legFL: [0, 0, 0], legBR: [0, 0, 0], legFR: [0, 0, 0], legBL: [0, 0, 0], head: [0, 0, 0], tail: [0, 0, 0] } },
        { t: 0.67, rootPos: [0, 0.02, 0], parts: { body: [0.04, 0, -0.04], legFL: [0.5, 0, 0], legBR: [0.5, 0, 0], legFR: [-0.5, 0, 0], legBL: [-0.5, 0, 0], head: [0.05, 0, 0], tail: [0, -0.25, 0] } },
        { t: 1.0, rootPos: [0, 0.07, 0], parts: { body: [0, 0, 0], legFL: [0, 0, 0], legBR: [0, 0, 0], legFR: [0, 0, 0], legBL: [0, 0, 0], head: [0, 0, 0], tail: [0, 0, 0] } },
      ]),
    ];
    out.push(finishProp(k, themeId, 'fauna.herbivore_med', 'Fauna Sedang (Dino Hijau)', 'quadruped', {
      target: [1.0, 1.6, 1.4], customAnimations,
      partParents: { body: null, head: 'body', legFL: 'body', legFR: 'body', legBL: 'body', legBR: 'body', tail: 'body' },
    }));
  }

  // fauna.bird_small — winged Parabird (floating)
  {
    const k = new MK();
    k.ell('body', 0, 0.86, 0, 0.34, 0.32, 0.42, PAL.white, { radialSegs: 10, heightSegs: 6 });
    k.ell('body', 0, 0.8, 0.14, 0.24, 0.22, 0.28, PAL.cream, { radialSegs: 9, heightSegs: 5 });
    k.ell('body', 0, 1.12, 0.3, 0.22, 0.2, 0.24, PAL.white, { radialSegs: 10, heightSegs: 5 });
    k.ell('body', 0, 1.26, 0.32, 0.16, 0.12, 0.2, PAL.blue, { radialSegs: 8, heightSegs: 5 });
    for (const side of [-1, 1]) {
      k.ell('body', side * 0.09, 1.14, 0.5, 0.04, 0.05, 0.03, PAL.black, { radialSegs: 6, heightSegs: 4 });
    }
    k.cylBetween('body', 0, 1.08, 0.5, 0, 1.04, 0.66, 0.07, 0.02, PAL.orange, { radialSegments: 6 });
    for (const side of [-1, 1]) {
      k.ell('wingL', side * 0.46, 0.94, -0.02, 0.26, 0.08, 0.36, PAL.white, { radialSegs: 8, heightSegs: 4 });
    }
    // separate wingR parts built again (wingL above used same part name for both sides)
    k.parts = k.parts.filter((p) => !(p.part === 'wingL' && Number(p.cx) < 0));
    k.ell('wingR', -0.46, 0.94, -0.02, 0.26, 0.08, 0.36, PAL.white, { radialSegs: 8, heightSegs: 4 });
    k.ell('wingR', -0.7, 1.0, -0.06, 0.18, 0.06, 0.28, PAL.cream, { radialSegs: 7, heightSegs: 4 });
    k.ell('wingL', 0.7, 1.0, -0.06, 0.18, 0.06, 0.28, PAL.cream, { radialSegs: 7, heightSegs: 4 });
    k.ell('tail', 0, 0.84, -0.44, 0.18, 0.08, 0.26, PAL.blue, { radialSegs: 7, heightSegs: 4 });
    const customAnimations = [
      simpleClip('rest', 1.5, true, [
        { t: 0.0, rootPos: [0, 0, 0], parts: { body: [0, 0, 0], wingL: [0, 0, 0.25], wingR: [0, 0, -0.25] } },
        { t: 0.33, rootPos: [0, 0.05, 0], parts: { body: [0.03, 0, 0], wingL: [0, 0, -0.2], wingR: [0, 0, 0.2] } },
        { t: 0.67, rootPos: [0, 0.02, 0], parts: { body: [0, 0, 0], wingL: [0, 0, 0.3], wingR: [0, 0, -0.3] } },
        { t: 1.0, rootPos: [0, 0.05, 0], parts: { body: [-0.03, 0, 0], wingL: [0, 0, -0.15], wingR: [0, 0, 0.15] } },
      ]),
      simpleClip('move', 0.7, true, [
        { t: 0.0, rootPos: [0, 0.04, 0], parts: { body: [0.08, 0, 0], wingL: [0, 0, 0.7], wingR: [0, 0, -0.7], tail: [0.2, 0, 0] } },
        { t: 0.33, rootPos: [0, 0.12, 0], parts: { body: [0, 0, 0], wingL: [0, 0, -0.6], wingR: [0, 0, 0.6], tail: [0, 0, 0] } },
        { t: 0.67, rootPos: [0, 0.04, 0], parts: { body: [-0.08, 0, 0], wingL: [0, 0, 0.7], wingR: [0, 0, -0.7], tail: [-0.2, 0, 0] } },
        { t: 1.0, rootPos: [0, 0.12, 0], parts: { body: [0, 0, 0], wingL: [0, 0, -0.6], wingR: [0, 0, 0.6], tail: [0, 0, 0] } },
      ]),
    ];
    out.push(finishProp(k, themeId, 'fauna.bird_small', 'Burung Liar (Parabird)', 'bird_flying', {
      target: [1.0, 1.0, 1.4], ground: false, customAnimations,
      partParents: { body: null, wingL: 'body', wingR: 'body', tail: 'body' },
    }));
  }

  // fx.fire — flame cluster
  {
    const k = new MK();
    k.ell('flame', 0, 0.26, 0, 0.36, 0.3, 0.36, PAL.lava, { emissive: true, emissiveIntensity: 2.0, radialSegs: 8, heightSegs: 5 });
    k.ell('flame', 0, 0.62, 0, 0.26, 0.38, 0.26, PAL.orange, { emissive: true, emissiveIntensity: 2.2, radialSegs: 8, heightSegs: 5 });
    k.ell('flame', 0, 0.98, 0, 0.14, 0.3, 0.14, PAL.yellow, { emissive: true, emissiveIntensity: 2.6, radialSegs: 7, heightSegs: 4 });
    k.ell('flame', 0.22, 0.5, 0.1, 0.14, 0.3, 0.14, PAL.orange, { emissive: true, emissiveIntensity: 2.0, radialSegs: 6, heightSegs: 4 });
    k.ell('flame', -0.2, 0.44, -0.08, 0.12, 0.26, 0.12, PAL.lava, { emissive: true, emissiveIntensity: 2.0, radialSegs: 6, heightSegs: 4 });
    k.ell('flame', 0, 1.22, 0, 0.07, 0.16, 0.07, PAL.yellow, { emissive: true, emissiveIntensity: 2.8, radialSegs: 6, heightSegs: 4 });
    out.push(finishProp(k, themeId, 'fx.fire', 'Api Voxel', 'prop_static', {
      target: [0.8, 1.2, 0.8], animations: [{ name: 'idle', tracks: [{ part: 'flame', axis: 'rotY', amp: 0.1, freq: 2.2 }] }],
    }));
  }

  // fx.smoke — rising smoke puffs
  {
    const k = new MK();
    const puffs: Array<[number, number, number, number, number]> = [[0, 0.2, 0, 0.3, 0.34], [0.08, 0.48, 0.06, 0.26, 0.3], [-0.06, 0.74, -0.04, 0.22, 0.26], [0.04, 0.98, 0.02, 0.16, 0.2]];
    for (const [x, y, z, rx, ry] of puffs) {
      k.ell('smoke', x, y, z, rx, ry, rx, y > 0.6 ? '#c9c9cf' : '#e4e4e8', { opacity: 0.62, radialSegs: 9, heightSegs: 6, roughness: 0.95 });
    }
    k.ell('smoke', 0.14, 0.62, -0.12, 0.16, 0.2, 0.16, '#d9d9de', { opacity: 0.55, radialSegs: 7, heightSegs: 4 });
    out.push(finishProp(k, themeId, 'fx.smoke', 'Asap Voxel', 'prop_static', {
      target: [0.8, 1.0, 0.8], animations: [{ name: 'idle', tracks: [{ part: 'smoke', axis: 'rotY', amp: 0.15, freq: 0.5 }, { part: 'smoke', axis: 'posY', amp: 0.08, freq: 0.6 }] }],
    }));
  }

  return out;
}
