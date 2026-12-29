/** Steampunk artillery: siege.heavy_artillery (tracked mortar tank) & siege.direct_artillery (wheeled field cannon). */
import { SP, SteamKit } from './kit.ts';
import { fitAndGround, CONTRACT_TARGET_M } from '../v4/contract.ts';
import { addMuzzleFlash } from './humanoid.ts';
import { clip, type Key, type V3 } from './anim.ts';
import { polyPolygon, polyArch } from '../v4/kit.ts';
import type { P } from '../v4/kit.ts';

export function buildHeavyArtillery(): P {
  const k = new SteamKit();
  // ---- tracks
  k.trackPod('tracks', 1.52, 0.62, -0.1, 4.6, 1.18, 0.64, SP.ironLo, { wheels: 5, hub: SP.brass });
  k.trackPod('tracks', -1.52, 0.62, -0.1, 4.6, 1.18, 0.64, SP.ironLo, { wheels: 5, hub: SP.brass });
  // fender plates
  for (const sx of [-1, 1]) {
    k.box('tracks', sx * 1.52, 1.28, -0.1, 0.82, 0.14, 4.7, SP.brassLo, { bevel: 0.04, metalness: 0.5, roughness: 0.45 });
    k.rivetsX('tracks', sx * 1.94, 1.28, -2.0, 1.8, 6, SP.brassHi, 0.04);
  }
  // ---- hull
  k.loftHull('hull', [
    { z: -2.72, y: 1.42, w: 2.1, h: 0.86 }, { z: -1.6, y: 1.55, w: 2.72, h: 1.14 },
    { z: 0.2, y: 1.5, w: 2.62, h: 1.1 }, { z: 1.7, y: 1.34, w: 2.2, h: 0.86 }, { z: 2.42, y: 1.2, w: 1.5, h: 0.58 },
  ], SP.brass, { cornerRadius: 0.2, metalness: 0.5, roughness: 0.42 });
  for (const sx of [-1, 1]) {
    k.box('hull', sx * 1.62, 1.32, 0.1, 0.16, 0.82, 3.5, SP.ironHi, { bevel: 0.04, metalness: 0.48 });
    k.rivetsX('hull', sx * 1.71, 1.32, -1.5, 1.7, 8, SP.brassHi, 0.04);
  }
  k.box('hull', 0, 1.16, 2.48, 2.2, 0.72, 0.2, SP.ironHi, { bevel: 0.05, metalness: 0.5 });
  k.rivetsZ('hull', -0.9, 0.9, 1.2, 2.6, 6, SP.brassHi, 0.045);
  k.gear('hull', 0, 1.45, 2.6, 0.22, 10, 0.07, SP.brass, 'z');
  // ---- counterweight boiler & rear mass (-Z)
  k.cylBetween('counterweight', -1.22, 2.32, -2.08, 1.22, 2.32, -2.08, 0.56, 0.56, SP.copper, { radialSegments: 14, metalness: 0.5, roughness: 0.44 });
  for (const sx of [-1, 1]) {
    k.ell('counterweight', sx * 1.22, 2.32, -2.08, 0.2, 0.56, 0.56, SP.copperHi, { radialSegs: 12, heightSegs: 6, metalness: 0.5 });
    k.torus('counterweight', sx * 0.82, 2.32, -2.08, 0.575, 0.055, SP.brass, { rot: [0, 0, Math.PI / 2], metalness: 0.62 });
  }
  k.torus('counterweight', 0, 2.32, -2.08, 0.575, 0.055, SP.brass, { rot: [0, 0, Math.PI / 2], metalness: 0.62 });
  k.gear('counterweight', 0.35, 2.9, -2.08, 0.2, 10, 0.06, SP.brassHi, 'x');
  k.rivetsZ('counterweight', -0.7, 0.7, 2.62, -2.08, 5, SP.brassHi, 0.04);
  // rear ammo stack
  k.crate('counterweight', -0.72, 1.86, -2.5, 0.62, 0.5, 0.42, SP.wood);
  k.crate('counterweight', 0.05, 1.86, -2.55, 0.62, 0.5, 0.42, SP.wood);
  k.crate('counterweight', -0.3, 2.36, -2.52, 0.56, 0.42, 0.4, SP.woodLo);
  // ---- turret
  k.polyExtrude('turret', polyPolygon(1.18, 10, 0.31), 1.2, SP.brass, { axis: 'y', pos: [0, 2.78, 0.05], metalness: 0.5, roughness: 0.42 });
  k.cyl('turret', 0, 3.36, 0.05, 1.22, 1.05, 0.18, SP.brassLo, { radialSegments: 10, metalness: 0.55 });
  for (const sx of [-1, 1]) k.gear('turret', sx * 1.17, 2.8, 0.05, 0.4, 12, 0.12, SP.brassHi, 'x');
  k.box('turret', 0, 2.86, 1.0, 1.3, 0.95, 0.42, SP.ironHi, { bevel: 0.07, metalness: 0.5 });
  k.rivetsZ('turret', -0.5, 0.5, 3.14, 1.22, 4, SP.brassHi, 0.045);
  k.gear('turret', 0, 3.12, 1.25, 0.2, 10, 0.06, SP.brass, 'z');
  // turret hatch & sight
  k.ell('turret', 0.55, 3.6, -0.35, 0.3, 0.16, 0.3, SP.copper, { radialSegs: 10, heightSegs: 5, metalness: 0.52 });
  k.torus('turret', 0.55, 3.62, -0.35, 0.27, 0.04, SP.brassHi, { metalness: 0.62 });
  k.cylBetween('turret', -0.55, 3.55, 0.4, -0.55, 3.85, 0.55, 0.08, 0.065, SP.ironHi, { radialSegments: 8, metalness: 0.55 });
  k.ell('turret', -0.55, 3.88, 0.565, 0.075, 0.075, 0.04, SP.cyan, { emissive: true, emissiveIntensity: 1.8, radialSegs: 8, heightSegs: 4 });
  // ---- elevated mortar barrel (+Z, high elevation)
  const b0: V3 = [0, 2.95, 0.82], b1: V3 = [0, 4.72, 2.2];
  const lerp3 = (t: number): V3 => [b0[0] + (b1[0] - b0[0]) * t, b0[1] + (b1[1] - b0[1]) * t, b0[2] + (b1[2] - b0[2]) * t];
  k.cylBetween('barrel', b0[0], b0[1], b0[2], b1[0], b1[1], b1[2], 0.46, 0.35, SP.steel, { radialSegments: 14, metalness: 0.62, roughness: 0.36, top: SP.steelHi, bot: SP.steelLo });
  for (const t of [0.16, 0.42, 0.68, 0.9]) {
    const a = lerp3(t), b = lerp3(t + 0.065);
    k.cylBetween('barrel', a[0], a[1], a[2], b[0], b[1], b[2], 0.53 - t * 0.08, 0.53 - t * 0.08, t > 0.6 ? SP.brassHi : SP.brass, { radialSegments: 14, metalness: 0.62, roughness: 0.38 });
  }
  const m0 = lerp3(1.0), m1 = lerp3(1.08);
  k.cylBetween('barrel', m0[0], m0[1], m0[2], m1[0], m1[1], m1[2], 0.42, 0.45, SP.brassHi, { radialSegments: 14, metalness: 0.64, roughness: 0.36 });
  k.ell('barrel', m1[0], m1[1] + 0.03, m1[2] + 0.03, 0.31, 0.24, 0.31, SP.ironLo, { radialSegs: 12, heightSegs: 6, rot: [-0.72, 0, 0] });
  k.ell('barrel', b0[0], b0[1] - 0.02, b0[2] - 0.12, 0.43, 0.43, 0.36, SP.brass, { radialSegs: 12, heightSegs: 6, metalness: 0.58 });
  // ---- chimneys + smoke
  k.chimney('chimney', 0.92, 2.36, -1.92, 0.2, 1.75, SP.ironHi, { cap: SP.brass });
  k.chimney('chimney', -0.92, 2.36, -1.92, 0.16, 1.45, SP.ironHi, { cap: SP.brass });
  k.torus('chimney', 0.92, 3.2, -1.92, 0.21, 0.045, SP.brass, { metalness: 0.6 });
  k.smoke('smoke', 0.92, 4.2, -1.94, 0.24, 3);
  k.smoke('smoke', -0.92, 3.9, -1.94, 0.15, 2);
  // ---- muzzle flash (visible on firing frame)
  const mz: V3 = [m1[0], m1[1] + 0.08, m1[2] + 0.08];
  k.ell('muzzleFlash', mz[0], mz[1], mz[2], 0.58, 0.58, 0.7, SP.fire, { emissive: true, emissiveIntensity: 2.4, radialSegs: 10, heightSegs: 6, opacity: 0.92 });
  k.cylBetween('muzzleFlash', mz[0], mz[1], mz[2], mz[0], mz[1] + 0.75, mz[2] + 0.7, 0.42, 0.06, SP.glow, { emissive: true, emissiveIntensity: 2.2, radialSegments: 8 });
  k.smoke('muzzleFlash', mz[0] + 0.2, mz[1] + 0.2, mz[2] + 0.25, 0.22, 2);

  const hide: Pick<Key, 'hiddenParts'> = { hiddenParts: ['muzzleFlash'] };
  const rest = clip('rest', 2.0, true, [
    { t: 0.0, rootPos: [0, 0, 0], ...hide, parts: { hull: [0, 0, 0], turret: [0, 0, 0], barrel: [0, 0, 0], counterweight: [0, 0, 0], tracks: [0, 0, 0], chimney: [0, 0, 0], smoke: [0, 0, 0] } },
    { t: 0.33, rootPos: [0, 0.02, 0], ...hide, parts: { hull: [0.012, 0, 0], turret: [0.015, 0.01, 0], barrel: [0.02, 0, 0], counterweight: [0.01, 0, 0], tracks: [0, 0, 0], chimney: [0, 0, 0], smoke: [0, 0.04, 0] } },
    { t: 0.67, rootPos: [0, 0.01, 0], ...hide, parts: { hull: [-0.008, 0, 0], turret: [-0.01, -0.01, 0], barrel: [-0.012, 0, 0], counterweight: [-0.008, 0, 0], tracks: [0, 0, 0], chimney: [0, 0, 0], smoke: [-0.03, 0.02, 0] } },
    { t: 1.0, rootPos: [0, 0, 0], ...hide, parts: { hull: [0, 0, 0], turret: [0, 0, 0], barrel: [0, 0, 0], counterweight: [0, 0, 0], tracks: [0, 0, 0], chimney: [0, 0, 0], smoke: [0, 0, 0] } },
  ]);
  const move = clip('move', 1.1, true, [
    { t: 0.0, rootPos: [0, 0, 0], ...hide, parts: { hull: [0.035, 0.02, 0], turret: [-0.04, 0.04, 0], barrel: [-0.06, 0, 0.03], counterweight: [0.03, 0, 0], tracks: [0, 0, 0.03], chimney: [0, 0, 0], smoke: [0, 0.03, 0.04] } },
    { t: 0.33, rootPos: [0, 0.07, 0], ...hide, parts: { hull: [0.01, 0, 0], turret: [0, 0, 0], barrel: [0.02, 0, 0], counterweight: [0, 0, 0], tracks: [0, 0, 0], chimney: [0, 0, 0], smoke: [0.03, 0.05, 0] } },
    { t: 0.67, rootPos: [0, 0, 0], ...hide, parts: { hull: [-0.035, -0.02, 0], turret: [0.04, -0.04, 0], barrel: [0.06, 0, -0.03], counterweight: [-0.03, 0, 0], tracks: [0, 0, -0.03], chimney: [0, 0, 0], smoke: [0, 0.02, -0.04] } },
    { t: 1.0, rootPos: [0, 0.07, 0], ...hide, parts: { hull: [0.01, 0, 0], turret: [0, 0, 0], barrel: [-0.02, 0, 0], counterweight: [0, 0, 0], tracks: [0, 0, 0], chimney: [0, 0, 0], smoke: [-0.03, 0.05, 0] } },
  ]);
  const attack = clip('attack', 1.15, false, [
    { t: 0.0, rootPos: [0, 0, 0], ...hide, parts: { hull: [0, 0, 0], turret: [0, 0, 0], barrel: [0, 0, 0], counterweight: [0, 0, 0], tracks: [0, 0, 0], chimney: [0, 0, 0], smoke: [0, 0, 0] } },
    { t: 0.33, rootPos: [0, 0.03, -0.1], ...hide, parts: { hull: [-0.04, 0, -0.02], turret: [-0.1, 0.03, 0.04], barrel: [-0.16, 0, 0.05], counterweight: [-0.03, 0, 0], tracks: [0, 0, 0], chimney: [0.02, 0, 0], smoke: [0, 0.05, 0.05] } },
    { t: 0.67, rootPos: [0, -0.02, -0.28], partsVisible: { muzzleFlash: true }, parts: { hull: [0.09, 0, -0.06], turret: [0.13, -0.04, 0.08], barrel: [0.2, 0, 0.12], counterweight: [0.06, 0, 0], tracks: [0, 0, 0], chimney: [-0.04, 0, 0], smoke: [0, 0.14, 0.12] } },
    { t: 1.0, rootPos: [0, 0, -0.08], ...hide, parts: { hull: [-0.02, 0, 0], turret: [-0.02, 0.01, 0], barrel: [-0.03, 0, 0], counterweight: [-0.01, 0, 0], tracks: [0, 0, 0], chimney: [0, 0, 0], smoke: [0, 0.06, 0] } },
  ]);
  const asset = k.finish('steampunk_siege_heavy_artillery', 'siege.heavy_artillery', 'Artileri Berat Ketel Beroda Ulir', 'siege', 'vehicle_wheeled', {
    partParents: {
      hull: null, tracks: 'hull', counterweight: 'hull', turret: 'hull', barrel: 'turret', muzzleFlash: 'barrel', chimney: 'hull', smoke: 'chimney',
    },
    bones: {
      hull: { parent: null, pivot: [0, 1.35, -0.1] }, tracks: { parent: 'hull', pivot: [0, 0.64, -0.1] },
      counterweight: { parent: 'hull', pivot: [0, 2.32, -2.08] }, turret: { parent: 'hull', pivot: [0, 2.2, 0.05] },
      barrel: { parent: 'turret', pivot: [0, 2.95, 0.82] }, muzzleFlash: { parent: 'barrel', pivot: [0, 4.8, 2.3] },
      chimney: { parent: 'hull', pivot: [0.92, 2.36, -1.92] }, smoke: { parent: 'chimney', pivot: [0.92, 4.2, -1.94] },
    },
    animations: [], customAnimations: [rest, move, attack],
  });
  fitAndGround(asset, CONTRACT_TARGET_M['siege.heavy_artillery']);
  return asset;
}

export function buildDirectArtillery(): P {
  const k = new SteamKit();
  // ---- wheels (axle along X)
  k.wheel('wheelsL', 1.52, 0.86, -0.25, 0.86, 0.28, SP.ironLo, SP.brass);
  k.wheel('wheelsR', -1.52, 0.86, -0.25, 0.86, 0.28, SP.ironLo, SP.brass);
  k.cylBetween('carriage', -1.42, 0.86, -0.25, 1.42, 0.86, -0.25, 0.12, 0.12, SP.ironHi, { radialSegments: 10, metalness: 0.5 });
  // ---- carriage beams & trail to -Z
  for (const sx of [-1, 1]) {
    k.box('carriage', sx * 0.62, 0.96, 0.15, 0.22, 0.28, 2.7, SP.wood, { bevel: 0.04, roughness: 0.76 });
    for (const zz of [-0.8, 0.2, 1.1]) k.box('carriage', sx * 0.62, 0.96, zz, 0.26, 0.32, 0.12, SP.brassLo, { bevel: 0.025, metalness: 0.55 });
    k.box('carriage', sx * 0.42, 0.3, -1.72, 0.2, 0.2, 2.05, SP.woodHi, { bevel: 0.04, rot: [-0.26, 0, 0], roughness: 0.76 });
    k.box('carriage', sx * 0.42, 0.1, -2.62, 0.26, 0.2, 0.3, SP.iron, { bevel: 0.03, metalness: 0.5 });
  }
  k.box('carriage', 0, 0.96, 0.72, 1.46, 0.2, 0.2, SP.wood, { bevel: 0.035 });
  k.box('carriage', 0, 0.96, -0.42, 1.46, 0.2, 0.2, SP.wood, { bevel: 0.035 });
  // ---- gun shield
  k.polyExtrude('shieldPlate', polyArch(2.34, 1.42, 9), 0.14, SP.ironHi, { axis: 'z', pos: [0, 0.72, 0.52], metalness: 0.5, roughness: 0.44 });
  k.polyExtrude('shieldPlate', polyArch(2.06, 1.26, 8), 0.055, SP.iron, { axis: 'z', pos: [0, 0.8, 0.605], metalness: 0.5, roughness: 0.48 });
  k.rivetsZ('shieldPlate', -0.95, 0.95, 1.06, 0.575, 7, SP.brassHi, 0.035);
  k.rivetsZ('shieldPlate', -0.8, 0.8, 1.86, 0.575, 5, SP.brassHi, 0.035);
  k.gear('shieldPlate', 0, 1.42, 0.65, 0.19, 10, 0.055, SP.brass, 'z');
  k.box('shieldPlate', 0, 1.68, 0.6, 0.95, 0.07, 0.05, SP.brassLo, { bevel: 0.015, metalness: 0.58 });
  for (const sx of [-1, 1]) {
    k.cyl('shieldPlate', sx * 1.0, 2.06, 0.52, 0.07, 0.05, 0.18, SP.brassHi, { radialSegments: 8, metalness: 0.62 });
    k.ell('shieldPlate', sx * 1.0, 2.26, 0.52, 0.075, 0.075, 0.075, SP.glow, { emissive: true, emissiveIntensity: 1.7, radialSegs: 8, heightSegs: 4 });
  }
  // ---- barrel (straight +Z)
  const by = 1.55;
  k.cylBetween('barrel', 0, by, -0.58, 0, by, 2.02, 0.21, 0.145, SP.steel, { radialSegments: 14, metalness: 0.65, roughness: 0.34, top: SP.steelHi, bot: SP.steelLo });
  k.ell('barrel', 0, by, -0.62, 0.25, 0.25, 0.22, SP.brass, { radialSegs: 12, heightSegs: 6, metalness: 0.58 });
  for (const [zz, rr] of [[-0.36, 0.24], [0.24, 0.225], [0.92, 0.205], [1.56, 0.185]] as const) {
    k.cylBetween('barrel', 0, by, zz, 0, by, zz + 0.11, rr, rr, SP.brass, { radialSegments: 14, metalness: 0.62, roughness: 0.38 });
  }
  k.cylBetween('barrel', 0, by, 1.94, 0, by, 2.13, 0.185, 0.205, SP.brassHi, { radialSegments: 14, metalness: 0.65, roughness: 0.35 });
  k.ell('barrel', 0, by, 2.14, 0.125, 0.125, 0.05, SP.ironLo, { radialSegs: 10, heightSegs: 5 });
  // cradle cheeks + elevation gears
  for (const sx of [-1, 1]) {
    k.box('carriage', sx * 0.36, 1.28, -0.05, 0.15, 0.58, 0.86, SP.brassHi, { bevel: 0.035, metalness: 0.55, roughness: 0.42 });
    k.gear('carriage', sx * 0.47, 1.28, -0.02, 0.27, 10, 0.08, SP.brass, 'x');
    k.cylBetween('carriage', sx * 0.36, 1.28, -0.3, sx * 0.2, 1.28, -0.3, 0.09, 0.09, SP.ironHi, { radialSegments: 8 });
  }
  // handwheel + rammer on the side
  k.torus('carriage', 0.82, 1.1, 0.2, 0.17, 0.04, SP.brassHi, { rot: [0, 0, Math.PI / 2], metalness: 0.62 });
  k.cylBetween('carriage', 0.66, 1.1, 0.2, 0.36, 1.1, 0.2, 0.045, 0.045, SP.ironHi, { radialSegments: 8 });
  // ---- ammo & mass at -Z
  k.box('ammo', 0, 0.7, -1.72, 1.5, 0.78, 1.12, SP.wood, { bevel: 0.05, roughness: 0.78 });
  for (const zz of [-2.1, -1.72, -1.34]) k.box('ammo', 0, 0.7, zz, 1.56, 0.84, 0.1, SP.brassLo, { bevel: 0.025, metalness: 0.55 });
  k.box('ammo', 0, 0.7, -1.72, 1.58, 0.1, 1.16, SP.ironHi, { bevel: 0.03, metalness: 0.5 });
  k.barrel('ammo', 1.12, 0.04, -1.86, 0.3, 0.76, SP.woodLo);
  k.barrel('ammo', -1.1, 0.04, -1.96, 0.28, 0.72, SP.wood);
  for (const [xx, zz] of [[-0.36, 1.18], [0.05, 1.22], [0.44, 1.16]] as const) {
    k.ell('ammo', xx, 1.16, zz, 0.17, 0.17, 0.17, SP.ironLo, { radialSegs: 10, heightSegs: 6, metalness: 0.55 });
  }
  k.crate('ammo', 0.0, 1.09, -1.74, 0.7, 0.46, 0.56, SP.woodLo);
  k.pipe('ammo', [[0.5, 0.9, -1.4], [0.72, 1.05, -0.9], [0.6, 1.18, -0.5]], 0.045, SP.copper);
  k.smoke('smoke', 0.62, 1.2, -0.52, 0.13, 2);
  // ---- muzzle flash
  addMuzzleFlash(k, [0, by, 2.28], SP.fire, 0.3);
  const hide: Pick<Key, 'hiddenParts'> = { hiddenParts: ['muzzleFlash'] };
  const rest = clip('rest', 2.0, true, [
    { t: 0.0, rootPos: [0, 0, 0], ...hide, parts: { carriage: [0, 0, 0], barrel: [0, 0, 0], shieldPlate: [0, 0, 0], wheelsL: [0, 0, 0], wheelsR: [0, 0, 0], ammo: [0, 0, 0], smoke: [0, 0, 0] } },
    { t: 0.33, rootPos: [0, 0.01, 0], ...hide, parts: { carriage: [0.01, 0, 0], barrel: [0.015, 0, 0], shieldPlate: [0.01, 0, 0], wheelsL: [0, 0, 0], wheelsR: [0, 0, 0], ammo: [0.008, 0, 0], smoke: [0, 0.04, 0] } },
    { t: 0.67, rootPos: [0, 0.005, 0], ...hide, parts: { carriage: [-0.006, 0, 0], barrel: [-0.01, 0, 0], shieldPlate: [-0.006, 0, 0], wheelsL: [0, 0, 0], wheelsR: [0, 0, 0], ammo: [-0.005, 0, 0], smoke: [0.02, 0.02, 0] } },
    { t: 1.0, rootPos: [0, 0, 0], ...hide, parts: { carriage: [0, 0, 0], barrel: [0, 0, 0], shieldPlate: [0, 0, 0], wheelsL: [0, 0, 0], wheelsR: [0, 0, 0], ammo: [0, 0, 0], smoke: [0, 0, 0] } },
  ]);
  const move = clip('move', 1.0, true, [
    { t: 0.0, rootPos: [0, 0, 0], ...hide, parts: { carriage: [0.03, 0, 0.02], barrel: [-0.04, 0, 0.02], shieldPlate: [0.03, 0, 0], wheelsL: [0.12, 0, 0], wheelsR: [0.12, 0, 0], ammo: [0.025, 0, 0.01], smoke: [0, 0.02, 0.03] } },
    { t: 0.33, rootPos: [0, 0.05, 0], ...hide, parts: { carriage: [0.01, 0, 0], barrel: [0.02, 0, 0], shieldPlate: [0.01, 0, 0], wheelsL: [0, 0, 0], wheelsR: [0, 0, 0], ammo: [0.01, 0, 0], smoke: [0.02, 0.04, 0] } },
    { t: 0.67, rootPos: [0, 0, 0], ...hide, parts: { carriage: [-0.03, 0, -0.02], barrel: [0.04, 0, -0.02], shieldPlate: [-0.03, 0, 0], wheelsL: [-0.12, 0, 0], wheelsR: [-0.12, 0, 0], ammo: [-0.025, 0, -0.01], smoke: [0, 0.02, -0.03] } },
    { t: 1.0, rootPos: [0, 0.05, 0], ...hide, parts: { carriage: [0.01, 0, 0], barrel: [-0.02, 0, 0], shieldPlate: [0.01, 0, 0], wheelsL: [0, 0, 0], wheelsR: [0, 0, 0], ammo: [0.01, 0, 0], smoke: [-0.02, 0.04, 0] } },
  ]);
  const attack = clip('attack', 0.9, false, [
    { t: 0.0, rootPos: [0, 0, 0], ...hide, parts: { carriage: [0, 0, 0], barrel: [0, 0, 0], shieldPlate: [0, 0, 0], wheelsL: [0, 0, 0], wheelsR: [0, 0, 0], ammo: [0, 0, 0], smoke: [0, 0, 0] } },
    { t: 0.33, rootPos: [0, 0.02, -0.06], ...hide, parts: { carriage: [-0.03, 0, -0.02], barrel: [-0.1, 0, 0.02], shieldPlate: [-0.025, 0, 0], wheelsL: [-0.04, 0, 0], wheelsR: [-0.04, 0, 0], ammo: [-0.02, 0, 0], smoke: [0, 0.04, 0] } },
    { t: 0.67, rootPos: [0, -0.01, -0.22], partsVisible: { muzzleFlash: true }, parts: { carriage: [0.07, 0, -0.05], barrel: [0.16, 0, 0.08], shieldPlate: [0.05, 0, 0], wheelsL: [0.08, 0, 0], wheelsR: [0.08, 0, 0], ammo: [0.04, 0, 0], smoke: [0, 0.12, 0.08] } },
    { t: 1.0, rootPos: [0, 0, -0.07], ...hide, parts: { carriage: [-0.02, 0, 0], barrel: [-0.03, 0, 0], shieldPlate: [-0.015, 0, 0], wheelsL: [-0.02, 0, 0], wheelsR: [-0.02, 0, 0], ammo: [-0.01, 0, 0], smoke: [0, 0.05, 0] } },
  ]);
  const asset = k.finish('steampunk_siege_direct_artillery', 'siege.direct_artillery', 'Artileri Lurus Meriam Lapangan', 'siege', 'vehicle_wheeled', {
    partParents: {
      carriage: null, wheelsL: 'carriage', wheelsR: 'carriage', barrel: 'carriage', shieldPlate: 'carriage',
      ammo: 'carriage', smoke: 'carriage', muzzleFlash: 'barrel',
    },
    bones: {
      carriage: { parent: null, pivot: [0, 0.9, -0.1] }, wheelsL: { parent: 'carriage', pivot: [1.52, 0.86, -0.25] },
      wheelsR: { parent: 'carriage', pivot: [-1.52, 0.86, -0.25] }, barrel: { parent: 'carriage', pivot: [0, 1.55, -0.4] },
      shieldPlate: { parent: 'carriage', pivot: [0, 0.72, 0.52] }, ammo: { parent: 'carriage', pivot: [0, 0.7, -1.72] },
      smoke: { parent: 'carriage', pivot: [0.62, 1.2, -0.52] }, muzzleFlash: { parent: 'barrel', pivot: [0, 1.55, 2.28] },
    },
    animations: [], customAnimations: [rest, move, attack],
  });
  fitAndGround(asset, CONTRACT_TARGET_M['siege.direct_artillery']);
  return asset;
}
