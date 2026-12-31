/**
 * Kerajaan Wei — siege engines: heavy traction trebuchet & heavy bed crossbow (ballista).
 * +Z = firing direction. Trebuchet rest pose is COCKED: raised counterweight at FRONT (+Z),
 * long sling arm folded down/back (-Z). Attack swings the arm up/forward over the top, drops the
 * counterweight and recoils toward -Z. Ballista bolt/barrel points +Z with ammo chest at -Z.
 */
import { WeiKit, WEI, shade, rng, type P } from './kit.ts';
import { fitAndGround, CONTRACT_TARGET_M } from '../v4/contract.ts';
import { kfList, type Key } from './units-base.ts';

function anims4(rest: Key[], move: Key[], attack: Key[], dur: { rest?: number; move?: number; attack?: number } = {}): P[] {
  return [
    { id: 'rest', duration: dur.rest ?? 1.8, loop: true, frames: 4, keyframes: kfList(4, rest, null) },
    { id: 'move', duration: dur.move ?? 0.9, loop: true, frames: 4, keyframes: kfList(4, move, null) },
    { id: 'attack', duration: dur.attack ?? 0.85, loop: false, frames: 4, keyframes: kfList(4, attack, null) },
  ];
}

export function buildHeavyArtillery(themeId: string): P {
  const k = new WeiKit();
  // chassis rails + cross beams + deck
  for (const sx of [-1, 1]) {
    k.box('chassis', sx * 1.20, 0.78, -0.10, 0.30, 0.36, 4.75, WEI.wood, { bevel: 0.05, roughness: 0.78, metalness: 0.05, texture: { kind: 'wood_plank', scale: 0.9, strength: 0.45, bump: 0.5 } });
    k.pbox('chassis', sx * 1.20, 0.97, -0.10, 0.34, 0.08, 4.80, WEI.woodDark, { roughness: 0.8 });
  }
  for (const cz of [-2.25, -0.85, 0.85, 2.05]) {
    k.box('chassis', 0, 0.74, cz, 2.72, 0.28, 0.34, WEI.woodDark, { bevel: 0.04, roughness: 0.78 });
    k.pbox('chassis', 0, 0.90, cz, 2.76, 0.07, 0.10, WEI.gold, { metalness: 0.5, roughness: 0.45 });
  }
  for (let i = 0; i < 6; i++) {
    k.pbox('chassis', 0, 0.99, -1.85 + i * 0.72, 2.30, 0.10, 0.62, shade(WEI.woodLight, i % 2 === 0 ? 0.04 : -0.04), { roughness: 0.78, texture: { kind: 'wood_plank', scale: 0.7, strength: 0.35, bump: 0.4 } });
  }
  // wheels (4) with gold hubs
  k.wheel('wheelFL', 1.74, 0.78, 1.48, 0.78, 0.32, WEI.woodDark, WEI.gold, { roughness: 0.8 });
  k.wheel('wheelFR', -1.74, 0.78, 1.48, 0.78, 0.32, WEI.woodDark, WEI.gold, { roughness: 0.8 });
  k.wheel('wheelBL', 1.74, 0.78, -1.48, 0.78, 0.32, WEI.woodDark, WEI.gold, { roughness: 0.8 });
  k.wheel('wheelBR', -1.74, 0.78, -1.48, 0.78, 0.32, WEI.woodDark, WEI.gold, { roughness: 0.8 });
  for (const cz of [1.48, -1.48]) k.cylBetween('chassis', -1.92, 0.78, cz, 1.92, 0.78, cz, 0.11, 0.11, WEI.woodDark, { radialSegments: 8, roughness: 0.6 });
  // A-frame support frames (pivot at [0, 3.20, 0.55])
  for (const sx of [-1, 1]) {
    const x = sx * 1.08;
    k.cylBetween('chassis', x, 1.02, 1.55, x * 0.96, 3.20, 0.55, 0.16, 0.13, WEI.wood, { radialSegments: 8, roughness: 0.75 });
    k.cylBetween('chassis', x, 1.02, -0.45, x * 0.96, 3.20, 0.55, 0.16, 0.13, WEI.wood, { radialSegments: 8, roughness: 0.75 });
    k.cylBetween('chassis', x, 1.55, 0.75, x, 1.55, 0.35, 0.09, 0.09, WEI.woodDark, { radialSegments: 7, roughness: 0.7 });
    k.ell('chassis', x * 0.96, 3.20, 0.55, 0.19, 0.19, 0.19, WEI.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.6, roughness: 0.38 });
    k.box('chassis', x * 0.96, 1.03, 0.55, 0.30, 0.14, 0.64, WEI.woodDark, { bevel: 0.03, roughness: 0.75 });
  }
  k.cylBetween('chassis', -1.32, 3.20, 0.55, 1.32, 3.20, 0.55, 0.14, 0.14, WEI.woodDark, { radialSegments: 10, roughness: 0.65 });
  // winch drum on the front deck (under the hanging counterweight) + crank
  k.cylBetween('chassis', -0.95, 1.24, 1.92, 0.95, 1.24, 1.92, 0.22, 0.22, WEI.woodDark, { radialSegments: 10, roughness: 0.65 });
  for (const sx of [-1, 1]) {
    k.cylBetween('chassis', sx * 0.95, 1.24, 1.92, sx * 1.25, 1.24, 1.92, 0.09, 0.09, WEI.iron, { radialSegments: 7, metalness: 0.5, roughness: 0.45 });
    k.box('chassis', sx * 1.28, 1.24, 1.80, 0.10, 0.10, 0.34, WEI.iron, { bevel: 0.02, metalness: 0.5, roughness: 0.45 });
    k.ell('chassis', sx * 1.28, 1.24, 1.62, 0.09, 0.09, 0.09, WEI.goldHi, { radialSegs: 7, heightSegs: 4, metalness: 0.55, roughness: 0.4 });
  }
  k.tube('chassis', [[0, 1.24, 1.80, 0.05], [0, 1.28, 1.62, 0.05], [0, 1.30, 1.48, 0.05]], WEI.cream, { radialSegments: 5, roughness: 0.9 });
  // decoration: Wei banner on rear chassis + shields
  k.cyl('chassis', 1.14, 1.0, -2.30, 0.05, 0.036, 2.35, WEI.woodDark, { radialSegments: 7, roughness: 0.6 });
  k.ell('chassis', 1.14, 3.40, -2.30, 0.075, 0.09, 0.075, WEI.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.6, roughness: 0.36 });
  for (let i = 0; i < 4; i++) {
    const seg = 0.16, xx = 1.18 + seg * (i + 0.5), wave = Math.sin(i * 1.35) * 0.04;
    k.pbox('chassis', xx, 3.02 + wave, -2.30, seg + 0.02, 0.56 * (1 - i * 0.05), 0.04, i % 2 === 0 ? WEI.blue : WEI.blueHi, { roughness: 0.85 });
  }
  k.pbox('chassis', 1.52, 3.29, -2.275, 0.64, 0.05, 0.03, WEI.gold, { metalness: 0.5, roughness: 0.42 });
  k.pbox('chassis', 1.52, 2.75, -2.275, 0.64, 0.05, 0.03, WEI.gold, { metalness: 0.5, roughness: 0.42 });
  // throwing beam pivoted at [0, 3.20, 0.55]: short end raised at FRONT (+Z) for counterweight, long end folded at REAR (-Z) for sling
  k.cylBetween('arm', 0, 3.20, 0.55, 0, 4.25, 1.78, 0.18, 0.16, WEI.wood, { radialSegments: 8, roughness: 0.75 });
  k.cylBetween('arm', 0, 3.20, 0.55, 0, 1.36, -1.98, 0.17, 0.12, WEI.woodLight, { radialSegments: 8, roughness: 0.75 });
  for (const t of [0.25, 0.55, 0.8]) {
    const py = 3.20 + (1.36 - 3.20) * t, pz = 0.55 + (-1.98 - 0.55) * t;
    k.cylBetween('arm', 0, py - 0.03, pz - 0.03, 0, py + 0.03, pz + 0.03, 0.185 - t * 0.03, 0.185 - t * 0.03, WEI.gold, { radialSegments: 8, metalness: 0.55, roughness: 0.42 });
  }
  k.ell('arm', 0, 3.20, 0.55, 0.22, 0.22, 0.22, WEI.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.6, roughness: 0.38 });
  // counterweight box hanging from the short arm end at the FRONT (+Z), raised in rest/cocked pose
  k.cylBetween('counterweight', -0.62, 4.12, 1.70, -0.62, 3.98, 1.80, 0.06, 0.06, WEI.ironLo, { radialSegments: 6, metalness: 0.45, roughness: 0.5 });
  k.cylBetween('counterweight', 0.62, 4.12, 1.70, 0.62, 3.98, 1.80, 0.06, 0.06, WEI.ironLo, { radialSegments: 6, metalness: 0.45, roughness: 0.5 });
  k.cylBetween('counterweight', -0.82, 4.20, 1.72, 0.82, 4.20, 1.72, 0.10, 0.10, WEI.woodDark, { radialSegments: 7, roughness: 0.65 });
  k.box('counterweight', 0, 3.22, 1.82, 1.52, 1.50, 1.08, WEI.woodDark, { bevel: 0.07, roughness: 0.78, texture: { kind: 'wood_plank', scale: 0.9, strength: 0.45, bump: 0.5 } });
  k.pbox('counterweight', 0, 3.92, 1.82, 1.56, 0.10, 1.12, WEI.iron, { metalness: 0.5, roughness: 0.45 });
  k.pbox('counterweight', 0, 2.52, 1.82, 1.56, 0.10, 1.12, WEI.iron, { metalness: 0.5, roughness: 0.45 });
  k.pbox('counterweight', 0, 3.22, 2.37, 1.56, 0.14, 0.08, WEI.iron, { metalness: 0.5, roughness: 0.45 });
  k.ell('counterweight', 0, 3.22, 2.39, 0.22, 0.22, 0.06, WEI.gold, { radialSegs: 10, heightSegs: 5, metalness: 0.55, roughness: 0.4 });
  // sling cup + stone resting on the rear deck (-Z) at the long arm tip
  k.box('slingCup', 0, 1.14, -1.96, 0.74, 0.16, 0.80, WEI.woodDark, { bevel: 0.04, roughness: 0.75 });
  k.pbox('slingCup', 0, 1.23, -1.96, 0.78, 0.06, 0.84, WEI.gold, { metalness: 0.5, roughness: 0.45 });
  k.ell('slingCup', 0, 1.40, -1.96, 0.30, 0.28, 0.34, '#8f8c82', { radialSegs: 10, heightSegs: 7, roughness: 0.9, metalness: 0.03, texture: { kind: 'stone', scale: 0.6, strength: 0.45, bump: 0.5 } });
  k.tube('arm', [[0, 1.38, -1.98, 0.05], [0, 1.30, -1.98, 0.05], [0, 1.22, -1.96, 0.05]], WEI.cream, { radialSegments: 5, roughness: 0.9 });
  // side shields on rails
  for (const sx of [-1, 1]) k.shield('chassis', sx * 1.38, 1.18, -0.55, 0.62, 0.86, { face: WEI.blue });

  const asset = k.finish(`${themeId}_siege_heavy_artillery`, 'siege.heavy_artillery', 'Artileri Berat Wei', 'siege', 'vehicle_wheeled', {
    combatKind: 'unarmed',
    partParents: {
      chassis: null, wheelFL: 'chassis', wheelFR: 'chassis', wheelBL: 'chassis', wheelBR: 'chassis',
      arm: 'chassis', counterweight: 'arm', slingCup: 'arm',
    },
    bones: {
      chassis: { parent: null, pivot: [0, 0.9, -0.1] },
      wheelFL: { parent: 'chassis', pivot: [1.74, 0.78, 1.48] }, wheelFR: { parent: 'chassis', pivot: [-1.74, 0.78, 1.48] },
      wheelBL: { parent: 'chassis', pivot: [1.74, 0.78, -1.48] }, wheelBR: { parent: 'chassis', pivot: [-1.74, 0.78, -1.48] },
      arm: { parent: 'chassis', pivot: [0, 3.20, 0.55] },
      counterweight: { parent: 'arm', pivot: [0, 4.22, 1.74] },
      slingCup: { parent: 'arm', pivot: [0, 1.36, -1.98] },
    },
    animations: [],
    customAnimations: anims4(
      [
        { rp: [0, 0, 0], p: { arm: [-0.02, 0, 0], counterweight: [0.02, 0, 0], slingCup: [0.01, 0, 0], chassis: [0, 0, 0] } },
        { rp: [0, 0.012, 0], p: { arm: [-0.04, 0, 0], counterweight: [0.045, 0, 0], slingCup: [0.03, 0, 0], chassis: [-0.008, 0, 0] } },
        { rp: [0, 0.006, 0], p: { arm: [-0.03, 0, 0], counterweight: [0.03, 0, 0], slingCup: [0.02, 0, 0], chassis: [-0.004, 0, 0] } },
        { rp: [0, 0, 0], p: { arm: [-0.02, 0, 0], counterweight: [0.02, 0, 0], slingCup: [0.01, 0, 0], chassis: [0, 0, 0] } },
      ],
      [
        { rp: [0, 0, 0], p: { wheelFL: [0, 0, 0], wheelFR: [0, 0, 0], wheelBL: [0, 0, 0], wheelBR: [0, 0, 0], chassis: [0.025, 0, 0], arm: [-0.03, 0, 0], counterweight: [0.02, 0, 0], slingCup: [0.03, 0, 0] } },
        { rp: [0, 0.04, 0], p: { wheelFL: [2.1, 0, 0], wheelFR: [2.1, 0, 0], wheelBL: [2.1, 0, 0], wheelBR: [2.1, 0, 0], chassis: [0.02, 0, 0], arm: [-0.06, 0, 0], counterweight: [0.05, 0, 0], slingCup: [0.07, 0, 0] } },
        { rp: [0, 0, 0], p: { wheelFL: [4.2, 0, 0], wheelFR: [4.2, 0, 0], wheelBL: [4.2, 0, 0], wheelBR: [4.2, 0, 0], chassis: [0.025, 0, 0], arm: [-0.03, 0, 0], counterweight: [0.02, 0, 0], slingCup: [0.03, 0, 0] } },
        { rp: [0, 0.04, 0], p: { wheelFL: [6.28, 0, 0], wheelFR: [6.28, 0, 0], wheelBL: [6.28, 0, 0], wheelBR: [6.28, 0, 0], chassis: [0.02, 0, 0], arm: [-0.06, 0, 0], counterweight: [0.05, 0, 0], slingCup: [0.07, 0, 0] } },
      ],
      [
        { rp: [0, 0, 0], p: { arm: [-0.08, 0, 0], counterweight: [-0.05, 0, 0], slingCup: [0.10, 0, 0], chassis: [-0.02, 0, 0] } },
        { rp: [0, 0.03, -0.08], p: { arm: [-0.16, 0, 0], counterweight: [-0.10, 0, 0], slingCup: [0.18, 0, 0], chassis: [-0.05, 0, 0] } },
        { rp: [0, -0.02, -0.28], p: { arm: [0.62, 0, 0], counterweight: [0.16, 0, 0], slingCup: [-0.40, 0, 0], chassis: [0.12, 0, 0] } },
        { rp: [0, 0, -0.15], p: { arm: [0.98, 0, 0], counterweight: [-0.20, 0, 0], slingCup: [-0.70, 0, 0], chassis: [0.06, 0, 0] } },
      ],
      { attack: 0.95 }
    ),
  });
  fitAndGround(asset, CONTRACT_TARGET_M['siege.heavy_artillery']);
  return asset;
}

export function buildDirectArtillery(themeId: string): P {
  const k = new WeiKit();
  // chassis frame + wheels
  for (const sx of [-1, 1]) {
    k.box('chassis', sx * 0.92, 0.72, -0.10, 0.28, 0.32, 4.55, WEI.wood, { bevel: 0.045, roughness: 0.78, texture: { kind: 'wood_plank', scale: 0.85, strength: 0.45, bump: 0.5 } });
    k.pbox('chassis', sx * 0.92, 0.89, -0.10, 0.32, 0.07, 4.60, WEI.woodDark, { roughness: 0.8 });
  }
  for (const cz of [-2.25, -0.6, 0.85, 2.00]) {
    k.box('chassis', 0, 0.68, cz, 2.16, 0.25, 0.30, WEI.woodDark, { bevel: 0.04, roughness: 0.78 });
    k.pbox('chassis', 0, 0.82, cz, 2.20, 0.06, 0.09, WEI.gold, { metalness: 0.5, roughness: 0.45 });
  }
  for (let i = 0; i < 5; i++) k.pbox('chassis', 0, 0.895, -1.75 + i * 0.74, 1.82, 0.09, 0.64, shade(WEI.woodLight, i % 2 === 0 ? 0.04 : -0.04), { roughness: 0.78 });
  k.wheel('wheelFL', 1.72, 0.62, 1.36, 0.62, 0.30, WEI.woodDark, WEI.gold, { roughness: 0.8 });
  k.wheel('wheelFR', -1.72, 0.62, 1.36, 0.62, 0.30, WEI.woodDark, WEI.gold, { roughness: 0.8 });
  k.wheel('wheelBL', 1.72, 0.62, -1.42, 0.62, 0.30, WEI.woodDark, WEI.gold, { roughness: 0.8 });
  k.wheel('wheelBR', -1.72, 0.62, -1.42, 0.62, 0.30, WEI.woodDark, WEI.gold, { roughness: 0.8 });
  for (const cz of [1.36, -1.42]) k.cylBetween('chassis', -1.90, 0.62, cz, 1.90, 0.62, cz, 0.10, 0.10, WEI.woodDark, { radialSegments: 8, roughness: 0.6 });
  // mass at rear (-Z): ammo chest + spare bolts
  k.box('chassis', 0, 1.22, -2.02, 1.25, 0.62, 0.62, WEI.woodDark, { bevel: 0.05, roughness: 0.78, texture: { kind: 'wood_plank', scale: 0.6, strength: 0.45, bump: 0.5 } });
  k.pbox('chassis', 0, 1.53, -2.02, 1.29, 0.08, 0.66, WEI.iron, { metalness: 0.5, roughness: 0.45 });
  k.pbox('chassis', 0, 0.94, -2.02, 1.29, 0.08, 0.66, WEI.iron, { metalness: 0.5, roughness: 0.45 });
  k.ell('chassis', 0, 1.24, -2.35, 0.17, 0.17, 0.05, WEI.gold, { radialSegs: 10, heightSegs: 5, metalness: 0.55, roughness: 0.4 });
  for (let i = 0; i < 3; i++) {
    const bx = -0.36 + i * 0.36;
    k.cylBetween('chassis', bx, 1.62, -2.10, bx, 1.52, -1.30, 0.035, 0.035, WEI.woodLight, { radialSegments: 6 });
    k.polyExtrude('chassis', [[-0.05, 0], [0.05, 0], [0, 0.2]], 0.045, WEI.steel, { axis: 'x', pos: [bx, 1.50, -1.30], metalness: 0.7, roughness: 0.3 });
  }
  // swivel base + cheek posts
  k.cyl('swivel', 0, 0.94, 0.05, 0.80, 0.72, 0.22, WEI.woodDark, { radialSegments: 12, roughness: 0.72 });
  k.torus('swivel', 0, 1.0, 0.05, 0.80, 0.07, WEI.gold, { metalness: 0.55, roughness: 0.42 });
  for (const sx of [-1, 1]) {
    k.box('swivel', sx * 0.52, 1.36, 0.15, 0.20, 0.62, 1.30, WEI.wood, { bevel: 0.04, roughness: 0.75 });
    k.pbox('swivel', sx * 0.52, 1.62, 0.15, 0.24, 0.08, 1.34, WEI.gold, { metalness: 0.5, roughness: 0.45 });
    k.ell('swivel', sx * 0.64, 1.44, 0.35, 0.10, 0.10, 0.10, WEI.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.55, roughness: 0.4 });
  }
  k.cylBetween('swivel', -0.68, 1.44, 0.35, 0.68, 1.44, 0.35, 0.09, 0.09, WEI.iron, { radialSegments: 8, metalness: 0.5, roughness: 0.45 });
  // stock / rail (child of swivel) with bolt
  k.box('stock', 0, 1.44, 0.52, 0.34, 0.16, 3.10, WEI.woodDark, { bevel: 0.035, roughness: 0.72, texture: { kind: 'wood_plank', scale: 0.6, strength: 0.35, bump: 0.4 } });
  k.pbox('stock', 0, 1.53, 0.52, 0.16, 0.05, 2.90, WEI.woodLight, { roughness: 0.75 });
  for (const gz of [-0.7, 0.2, 1.1, 1.85]) k.pbox('stock', 0, 1.44, gz, 0.38, 0.19, 0.10, WEI.gold, { metalness: 0.55, roughness: 0.42 });
  // heavy bolt along +Z
  k.cylBetween('stock', 0, 1.60, 0.20, 0, 1.60, 2.10, 0.06, 0.05, WEI.woodLight, { radialSegments: 7 });
  k.polyExtrude('stock', [[-0.13, 0], [0.13, 0], [0.11, 0.18], [0, 0.50], [-0.11, 0.18]], 0.07, WEI.steel, { axis: 'x', pos: [0, 1.60, 2.08], metalness: 0.75, roughness: 0.25 });
  for (const a of [0, 2.094, -2.094]) {
    k.pbox('stock', Math.sin(a) * 0.09, 1.60 + Math.cos(a) * 0.09, 0.28, 0.03, 0.13, 0.42, WEI.blueHi, { rot: [0, 0, a], roughness: 0.8 });
  }
  // prod (bow arms) on part prod — spans X, curved forward +Z at center
  k.tube('prod', [
    [-1.72, 1.46, 1.30, 0.075], [-1.32, 1.46, 1.52, 0.085], [-0.62, 1.46, 1.70, 0.095], [0, 1.46, 1.76, 0.11],
    [0.62, 1.46, 1.70, 0.095], [1.32, 1.46, 1.52, 0.085], [1.72, 1.46, 1.30, 0.075],
  ], WEI.woodDark, { radialSegments: 8, roughness: 0.68 });
  for (const sx of [-1, 1]) {
    k.ell('prod', sx * 1.72, 1.46, 1.30, 0.10, 0.10, 0.12, WEI.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.55, roughness: 0.4 });
    k.cylBetween('prod', sx * 1.70, 1.46, 1.31, sx * 1.0, 1.46, 1.62, 0.055, 0.055, WEI.redLacquer, { radialSegments: 6, roughness: 0.7 });
    k.ell('prod', sx * 0.52, 1.46, 1.72, 0.16, 0.16, 0.20, WEI.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.55, roughness: 0.4 });
  }
  k.cylBetween('prod', -1.70, 1.46, 1.32, 0.0, 1.46, 0.22, 0.026, 0.026, WEI.cream, { radialSegments: 5 });
  k.cylBetween('prod', 1.70, 1.46, 1.32, 0.0, 1.46, 0.22, 0.026, 0.026, WEI.cream, { radialSegments: 5 });
  k.cylBetween('prod', 0, 1.46, 0.22, 0, 1.46, 0.72, 0.06, 0.06, WEI.iron, { radialSegments: 7, metalness: 0.5, roughness: 0.45 });
  // winch at rear of stock (part winch)
  k.cylBetween('winch', -0.42, 1.20, -1.05, 0.42, 1.20, -1.05, 0.18, 0.18, WEI.woodDark, { radialSegments: 10, roughness: 0.65 });
  for (const sx of [-1, 1]) {
    k.cylBetween('winch', sx * 0.42, 1.20, -1.05, sx * 0.66, 1.20, -1.05, 0.07, 0.07, WEI.iron, { radialSegments: 7, metalness: 0.5, roughness: 0.45 });
    k.box('winch', sx * 0.68, 1.20, -0.95, 0.08, 0.08, 0.30, WEI.iron, { bevel: 0.02, metalness: 0.5, roughness: 0.45 });
    k.ell('winch', sx * 0.68, 1.20, -0.80, 0.08, 0.08, 0.08, WEI.goldHi, { radialSegs: 7, heightSegs: 4, metalness: 0.55, roughness: 0.4 });
  }
  k.tube('winch', [[0, 1.20, -1.05, 0.04], [0, 1.32, -0.82, 0.04], [0, 1.44, -0.45, 0.04], [0, 1.46, -0.1, 0.04], [0, 1.46, 0.2, 0.04]], WEI.cream, { radialSegments: 5, roughness: 0.9 });
  // Wei banner + shields on chassis
  k.cyl('chassis', 1.02, 0.94, -2.25, 0.05, 0.036, 1.55, WEI.woodDark, { radialSegments: 7, roughness: 0.6 });
  k.ell('chassis', 1.02, 2.53, -2.25, 0.075, 0.085, 0.075, WEI.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.6, roughness: 0.36 });
  for (let i = 0; i < 4; i++) {
    const seg = 0.14, xx = 1.06 + seg * (i + 0.5), wave = Math.sin(i * 1.35) * 0.035;
    k.pbox('chassis', xx, 2.22 + wave, -2.25, seg + 0.02, 0.42 * (1 - i * 0.05), 0.04, i % 2 === 0 ? WEI.blue : WEI.blueHi, { roughness: 0.85 });
  }
  k.pbox('chassis', 1.34, 2.42, -2.225, 0.56, 0.045, 0.03, WEI.gold, { metalness: 0.5, roughness: 0.42 });
  k.pbox('chassis', 1.34, 2.02, -2.225, 0.56, 0.045, 0.03, WEI.gold, { metalness: 0.5, roughness: 0.42 });
  for (const sx of [-1, 1]) k.shield('chassis', sx * 1.10, 1.10, -0.85, 0.52, 0.74, { face: WEI.blue });

  const asset = k.finish(`${themeId}_siege_direct_artillery`, 'siege.direct_artillery', 'Artileri Lurus Wei', 'siege', 'vehicle_wheeled', {
    combatKind: 'unarmed',
    partParents: {
      chassis: null, wheelFL: 'chassis', wheelFR: 'chassis', wheelBL: 'chassis', wheelBR: 'chassis',
      swivel: 'chassis', stock: 'swivel', prod: 'swivel', winch: 'stock',
    },
    bones: {
      chassis: { parent: null, pivot: [0, 0.75, -0.1] },
      wheelFL: { parent: 'chassis', pivot: [1.72, 0.62, 1.36] }, wheelFR: { parent: 'chassis', pivot: [-1.72, 0.62, 1.36] },
      wheelBL: { parent: 'chassis', pivot: [1.72, 0.62, -1.42] }, wheelBR: { parent: 'chassis', pivot: [-1.72, 0.62, -1.42] },
      swivel: { parent: 'chassis', pivot: [0, 1.0, 0.05] },
      stock: { parent: 'swivel', pivot: [0, 1.4, 0.2] },
      prod: { parent: 'swivel', pivot: [0, 1.46, 1.5] },
      winch: { parent: 'stock', pivot: [0, 1.2, -1.0] },
    },
    animations: [],
    customAnimations: anims4(
      [
        { rp: [0, 0, 0], p: { swivel: [0.01, 0, 0], stock: [0, 0, 0], prod: [0, 0, 0], winch: [0, 0, 0], chassis: [0, 0, 0] } },
        { rp: [0, 0.012, 0], p: { swivel: [0.02, 0, 0], stock: [0.008, 0, 0], prod: [0.012, 0, 0], winch: [0, 0, 0], chassis: [0.007, 0, 0] } },
        { rp: [0, 0.005, 0], p: { swivel: [0.014, 0, 0], stock: [0.004, 0, 0], prod: [0.006, 0, 0], winch: [0, 0, 0], chassis: [0.003, 0, 0] } },
        { rp: [0, 0, 0], p: { swivel: [0.01, 0, 0], stock: [0, 0, 0], prod: [0, 0, 0], winch: [0, 0, 0], chassis: [0, 0, 0] } },
      ],
      [
        { rp: [0, 0, 0], p: { wheelFL: [0, 0, 0], wheelFR: [0, 0, 0], wheelBL: [0, 0, 0], wheelBR: [0, 0, 0], chassis: [0.02, 0, 0], swivel: [0, 0, 0], stock: [0, 0, 0], prod: [0, 0, 0], winch: [0, 0, 0] } },
        { rp: [0, 0.035, 0], p: { wheelFL: [2.1, 0, 0], wheelFR: [2.1, 0, 0], wheelBL: [2.1, 0, 0], wheelBR: [2.1, 0, 0], chassis: [0.015, 0, 0], swivel: [0.03, 0, 0], stock: [0.01, 0, 0], prod: [0.01, 0, 0], winch: [0, 0, 0] } },
        { rp: [0, 0, 0], p: { wheelFL: [4.2, 0, 0], wheelFR: [4.2, 0, 0], wheelBL: [4.2, 0, 0], wheelBR: [4.2, 0, 0], chassis: [0.02, 0, 0], swivel: [0, 0, 0], stock: [0, 0, 0], prod: [0, 0, 0], winch: [0, 0, 0] } },
        { rp: [0, 0.035, 0], p: { wheelFL: [6.28, 0, 0], wheelFR: [6.28, 0, 0], wheelBL: [6.28, 0, 0], wheelBR: [6.28, 0, 0], chassis: [0.015, 0, 0], swivel: [0.03, 0, 0], stock: [0.01, 0, 0], prod: [0.01, 0, 0], winch: [0, 0, 0] } },
      ],
      [
        { rp: [0, 0, 0], p: { chassis: [0, 0, 0], swivel: [0.02, 0, 0], stock: [0, 0, 0], prod: [0, 0, 0], winch: [0, 0, 0] } },
        { rp: [0, 0.01, -0.22], p: { chassis: [-0.08, 0, 0], swivel: [-0.16, 0, 0], stock: [-0.12, 0, 0], prod: [0.18, 0, 0], winch: [0, 0, 1.5] } },
        { rp: [0, 0, -0.10], p: { chassis: [-0.03, 0, 0], swivel: [-0.06, 0, 0], stock: [-0.05, 0, 0], prod: [0.08, 0, 0], winch: [0, 0, 3.0] } },
        { rp: [0, 0, -0.04], p: { chassis: [0, 0, 0], swivel: [-0.02, 0, 0], stock: [-0.02, 0, 0], prod: [0.02, 0, 0], winch: [0, 0, 4.2] } },
      ],
      { attack: 0.8 }
    ),
  });
  fitAndGround(asset, CONTRACT_TARGET_M['siege.direct_artillery']);
  return asset;
}
