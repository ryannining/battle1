/**
 * Kerajaan Wei — 6 contract trees (official tree-v4.mjs generator) + 2 grass props.
 */
import { buildV4TreeEntry } from '../v4/tree.ts';
import { WeiKit, WEI, shade, rng, polyRect, type P } from './kit.ts';
import { fitAndGround } from '../v4/contract.ts';
import { TEX, finishStatic } from './static.ts';

const FLORA: Array<{ reg: string; preset: string; name: string }> = [
  { reg: 'prop.flora.tall', preset: 'Japanese Black Pine', name: 'Pinus Hitam Wei' },
  { reg: 'prop.flora.bloom', preset: 'Cherry Bloom', name: 'Sakura Mekar Wei' },
  { reg: 'prop.flora.canopy', preset: 'English Oak', name: 'Pohon Rindang Wei' },
  { reg: 'prop.flora.dry', preset: 'Dead / Dry Snag', name: 'Pohon Kering Wei' },
  { reg: 'prop.flora.spreading', preset: 'Weeping Willow', name: 'Willow Menjuntai Wei' },
  { reg: 'prop.flora.stalks', preset: 'Bamboo Grove', name: 'Rumpun Bambu Wei' },
];

export function buildFlora(themeId: string): { assets: P[]; entries: P[] } {
  const assets: P[] = [], entries: P[] = [];
  for (const f of FLORA) {
    const { asset, entry } = buildV4TreeEntry({ themeId, registryId: f.reg, preset: f.preset, name: f.name });
    assets.push(asset); entries.push(entry);
  }
  return { assets, entries };
}

function grass(themeId: string, reg: string, name: string, baseH: number, seed: number, target: [number, number, number], withPods: boolean): P {
  const k = new WeiKit();
  const rand = rng(seed);
  const blades = withPods ? 16 : 14;
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2 + (rand() - 0.5) * 0.55;
    const r0 = 0.05 + rand() * 0.13;
    const h = baseH * (0.78 + rand() * 0.48);
    const lean = 0.18 + rand() * 0.28;
    const dirX = Math.cos(a), dirZ = Math.sin(a);
    const col = i % 3 === 0 ? WEI.leafHi : i % 3 === 1 ? WEI.leaf : WEI.leafDark;
    k.polySweep('leaves', polyRect(0.13, 0.075), [
      { x: dirX * r0, y: 0, z: dirZ * r0, sx: 1.0, sy: 1.0, twist: 0 },
      { x: dirX * (r0 + lean * 0.35), y: h * 0.40, z: dirZ * (r0 + lean * 0.35), sx: 0.94, sy: 0.86, twist: 16 },
      { x: dirX * (r0 + lean * 0.85), y: h * 0.80, z: dirZ * (r0 + lean * 0.85), sx: 0.74, sy: 0.64, twist: 36 },
      { x: dirX * (r0 + lean * 1.25), y: h, z: dirZ * (r0 + lean * 1.25), sx: 0.56, sy: 0.5, twist: 54 },
    ], shade(col, (rand() - 0.5) * 0.12), { smooth: true, subdivisions: 5, roughness: 0.86, metalness: 0 });
    if (withPods && i % 4 === 0) {
      k.ell('leaves', dirX * (r0 + lean * 1.16), h * 0.96, dirZ * (r0 + lean * 1.16), 0.05, 0.13, 0.05, WEI.riceHi, { radialSegs: 6, heightSegs: 4, roughness: 0.9 });
    }
  }
  // low clump base
  k.ell('leaves', 0, 0.05, 0, 0.20, 0.08, 0.20, WEI.leafDark, { radialSegs: 8, heightSegs: 4, roughness: 0.92 });
  const asset = k.finish(`${themeId}_${reg.replace(/\./g, '_')}`, reg, name, 'prop', 'vegetation', {
    animations: [{ name: 'idle', tracks: [{ part: 'leaves', axis: 'rotZ', amp: 0.06, freq: 0.9 }] }],
    customAnimations: [], partParents: { leaves: null }, bones: {},
  });
  fitAndGround(asset, target);
  return asset;
}

export function buildGrass(themeId: string): P[] {
  return [
    grass(themeId, 'prop.grass.tuft', 'Rumput Rumpun Wei', 0.52, 9101, [0.8, 0.7, 0.8], false),
    grass(themeId, 'prop.grass.tall', 'Ilalang Tinggi Wei', 0.84, 9207, [0.8, 1.0, 0.8], true),
  ];
}

void WEI; void TEX; void finishStatic;
