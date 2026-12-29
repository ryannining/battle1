/** Trees (official tree-v4.mjs), grass tufts and ore rocks for Kerajaan Steampunk. */
import { SP, SteamKit } from './kit.ts';
import { fitAndGround, CONTRACT_TARGET_M } from '../v4/contract.ts';
import { swayIdle } from './anim.ts';
import { rng, mixHex, type P } from '../v4/kit.ts';
// @ts-ignore — official standalone tree generator
import { TREE_PRESETS, generateV4Tree } from '../tree-v4.mjs';
import { expandDustforgeToForgeV4, isDustforgeAsset } from '../../src/standalone/svgCadExpand.ts';

const TREE_OVERRIDES: Record<string, { preset: string; name: string; params: Record<string, any> }> = {
  'prop.flora.tall': {
    preset: 'Siberian Fir', name: 'Pohon Pinus Tembaga',
    params: { seed: 7351, height: 6.8, radius: 0.3, branches: 40, density: 0.9, leafSize: 0.24, bark: '#5e412c', leaf: '#9a5728', tips: '#dda052' },
  },
  'prop.flora.bloom': {
    preset: 'Cherry Bloom', name: 'Pohon Tembaga Oranye',
    params: { seed: 7411, height: 6.4, radius: 0.3, density: 0.9, leafSize: 0.24, bark: '#68472d', leaf: '#b06028', tips: '#efb257' },
  },
  'prop.flora.canopy': {
    preset: 'English Oak', name: 'Pohon Kanopi Hijau',
    params: { seed: 7334, bark: '#6c4f36', leaf: '#4d7a2e', tips: '#a9cb5c' },
  },
  'prop.flora.dry': {
    preset: 'Dead / Dry Snag', name: 'Pohon Kering Berduri',
    params: { seed: 7519, height: 5.8, bark: '#5d4a3c', leaf: '#6a5a3a', tips: '#8f7a50' },
  },
  'prop.flora.spreading': {
    preset: 'Weeping Willow', name: 'Pohon Rindang Zaitun',
    params: { seed: 7137, height: 6.4, bark: '#65482f', leaf: '#7b7a35', tips: '#d5b65c' },
  },
  'prop.flora.stalks': {
    preset: 'Bamboo Grove', name: 'Rumpun Buluh Kuningan',
    params: { seed: 7711, height: 6.2, bark: '#8a7a3c', leaf: '#708a3c', tips: '#d9c35c' },
  },
};

export function buildFlora(reg: string): P {
  const cfg = TREE_OVERRIDES[reg];
  if (!cfg) throw new Error('Unknown flora slot ' + reg);
  const variant = reg === 'prop.flora.tall' ? 0 : reg === 'prop.flora.bloom' ? 1 : reg === 'prop.flora.canopy' ? 2
    : reg === 'prop.flora.dry' ? 3 : reg === 'prop.flora.spreading' ? 4 : 5;
  const tp = { ...(TREE_PRESETS as Record<string, any>)[cfg.preset], slot: `${reg}|${variant}`, ...cfg.params };
  const res = generateV4Tree(tp);
  let asset = res.asset;
  if (isDustforgeAsset(asset)) asset = expandDustforgeToForgeV4(asset) as P;
  asset.id = 'steampunk_' + reg.replace(/\./g, '_');
  asset.name = cfg.name;
  fitAndGround(asset, CONTRACT_TARGET_M[reg]);
  return asset;
}

export function buildGrass(kind: 'tuft' | 'tall'): P {
  const k = new SteamKit();
  const tall = kind === 'tall';
  const n = tall ? 8 : 9;
  const H = tall ? 0.98 : 0.68;
  const rnd = rng(tall ? 92 : 91);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd() * 0.7;
    const rr = 0.07 + rnd() * 0.19;
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    const hh = H * (0.62 + rnd() * 0.38);
    const w = 0.06 + rnd() * 0.028;
    const lean = (rnd() - 0.5) * 0.26;
    const col = mixHex(tall ? '#868442' : '#7f8342', tall ? '#cdb15a' : '#c7aa55', 0.25 + rnd() * 0.5);
    k.polyExtrude('grass', [[-w, 0], [w, 0], [w * 0.72, hh * 0.52], [w * 0.12 + lean * 0.35, hh], [-w * 0.34, hh * 0.5]], 0.035, col, {
      axis: 'z', pos: [x, 0, z], rot: [0, -a, lean], roughness: 0.86, metalness: 0.03,
    });
  }
  if (tall) {
    for (let i = 0; i < 3; i++) {
      const a = i * 2.15 + 0.4, rr = 0.16;
      const bx = Math.cos(a) * rr, bz = Math.sin(a) * rr;
      k.cylBetween('grass', bx, 0, bz, bx * 1.12, H * 0.88, bz * 1.12, 0.024, 0.02, '#9a8a45', { radialSegments: 6, roughness: 0.8 });
      k.ell('grass', bx * 1.13, H * 0.92, bz * 1.13, 0.052, 0.135, 0.052, SP.copper, { radialSegs: 8, heightSegs: 5, roughness: 0.58, metalness: 0.28 });
    }
  }
  const reg = tall ? 'prop.grass.tall' : 'prop.grass.tuft';
  const asset = k.finish(`steampunk_${reg.replace(/\./g, '_')}`, reg, tall ? 'Semak Tinggi Berbulir Tembaga' : 'Semak Uap Kuningan', 'prop', 'vegetation', {
    partParents: { grass: null }, animations: swayIdle('grass', 0.07, 1.0),
  });
  fitAndGround(asset, tall ? [0.8, 1.0, 0.8] : [0.8, 0.7, 0.8]);
  return asset;
}

function blob(r: number, n: number, rot: number, seed: number, sx = 1, sz = 1): [number, number][] {
  const rnd = rng(seed);
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * Math.PI * 2;
    const rr = r * (0.8 + rnd() * 0.34);
    pts.push([Math.cos(a) * rr * sx, Math.sin(a) * rr * sz]);
  }
  return pts;
}

export function buildRock(kind: 'small' | 'cluster' | 'boulder' | 'slab' | 'spire'): P {
  const k = new SteamKit();
  const reg = `prop.rock.${kind}`;
  const names: Record<string, string> = {
    small: 'Kerikil Bijih Tembaga', cluster: 'Gugusan Batu Berkadar', boulder: 'Bongkahan Batu Besi', slab: 'Lempeng Batu Pipih', spire: 'Monolit Batu Tegak',
  };
  const target: Record<string, [number, number, number]> = {
    small: [0.8, 0.6, 0.8], cluster: [1.2, 1.0, 1.2], boulder: [1.8, 1.6, 1.8], slab: [1.0, 0.5, 1.0], spire: [0.9, 1.5, 0.9],
  };
  if (kind === 'small') {
    k.facetedRock('rock', 0, 0, 0, 0.42, 0.56, '#7d7469', 201);
    k.facetedRock('rock', 0.25, 0, 0.13, 0.24, 0.28, '#6d655c', 202);
    k.facetedRock('rock', -0.2, 0, 0.26, 0.2, 0.22, '#877d70', 204);
    k.oreNuggets('rock', -0.08, 0.44, 0.08, 0.09, 203, SP.copper);
  } else if (kind === 'cluster') {
    k.facetedRock('rock', -0.3, 0, 0.1, 0.48, 0.88, '#7b7267', 205);
    k.facetedRock('rock', 0.32, 0, -0.06, 0.4, 0.64, '#6f665d', 206);
    k.facetedRock('rock', 0.06, 0, 0.38, 0.32, 0.42, '#877d70', 207);
    k.facetedRock('rock', 0.22, 0, 0.36, 0.2, 0.26, '#645c54', 208);
    k.oreNuggets('rock', -0.26, 0.78, 0.14, 0.12, 209, SP.copper);
    k.oreNuggets('rock', 0.34, 0.56, -0.02, 0.11, 210, SP.brass);
  } else if (kind === 'boulder') {
    k.facetedRock('rock', 0, 0, 0, 0.88, 1.46, '#7a7166', 211);
    k.facetedRock('rock', 0.62, 0, 0.24, 0.44, 0.7, '#6c645b', 212);
    k.facetedRock('rock', -0.56, 0, -0.28, 0.42, 0.62, '#857b6e', 213);
    k.facetedRock('rock', -0.2, 0, 0.62, 0.3, 0.4, '#6a6259', 214);
    k.oreNuggets('rock', 0.16, 1.2, 0.26, 0.15, 215, SP.copper);
    k.oreNuggets('rock', -0.5, 0.94, 0.2, 0.13, 216, SP.brass);
    k.pipe('rock', [[0.52, 0.36, 0.42], [0.62, 0.72, 0.5], [0.5, 0.98, 0.42]], 0.055, SP.copper, { metalness: 0.5 });
  } else if (kind === 'slab') {
    k.polyExtrude('rock', blob(0.56, 7, 0.3, 301, 1.05, 0.92), 0.24, '#81776b', { axis: 'y', pos: [0, 0.12, 0], roughness: 0.88, metalness: 0.05 });
    k.polyExtrude('rock', blob(0.43, 6, 0.85, 302, 1.08, 0.86), 0.16, '#93897b', { axis: 'y', pos: [0.07, 0.32, 0.05], roughness: 0.86 });
    k.polyExtrude('rock', blob(0.26, 6, 0.1, 303, 1.0, 1.12), 0.12, '#756c61', { axis: 'y', pos: [-0.06, 0.45, -0.04], roughness: 0.88 });
    k.oreNuggets('rock', 0.02, 0.48, 0.1, 0.08, 304, SP.copper);
  } else {
    k.polyExtrude('rock', blob(0.4, 6, 0.2, 311, 1.0, 0.9), 0.56, '#746b60', { axis: 'y', pos: [0, 0.28, 0], roughness: 0.88 });
    k.polyExtrude('rock', blob(0.32, 6, 0.65, 312, 1.05, 0.88), 0.54, '#857b6e', { axis: 'y', pos: [0.04, 0.79, 0.02], roughness: 0.86 });
    k.polyExtrude('rock', blob(0.22, 5, 1.1, 313, 1.0, 0.9), 0.4, '#978d7e', { axis: 'y', pos: [-0.03, 1.23, 0.05], roughness: 0.85 });
    k.torus('rock', 0.02, 0.64, 0.02, 0.31, 0.055, SP.copper, { rot: [0.06, 0, 0.06], metalness: 0.56, roughness: 0.44 });
    k.oreNuggets('rock', 0.1, 0.98, 0.18, 0.1, 314, SP.brass);
  }
  const asset = k.finish(`steampunk_${reg.replace(/\./g, '_')}`, reg, names[kind], 'prop', 'prop_static', {
    partParents: { rock: null }, animations: [],
  });
  fitAndGround(asset, target[kind]);
  return asset;
}
