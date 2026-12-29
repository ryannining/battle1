/**
 * Kerajaan Mario — 4 walls + 11 structures (category building, prop_static).
 * Polyline CAD silhouettes: mushroom house, Bowser-shell forge, castle palace,
 * warp pipe barricade, arch bridge, star watchtower, open gatehouse.
 */
import { MK, PAL } from './kit.ts';
import { polyPolygon, polyArch, steamPuffs } from '../v4/kit.ts';
import { fitAndGround, CONTRACT_TARGET_M } from '../v4/contract.ts';
import { P } from '../v4/kit.ts';

function finalize(k: MK, themeId: string, reg: string, name: string, target: [number, number, number], animations: P[] = []): P {
  const asset: P = k.finish(`${themeId}_${reg.replace(/\./g, '_')}`, reg, name, 'building', 'prop_static', {
    partParents: {}, bones: {}, animations, customAnimations: [],
  });
  fitAndGround(asset, target);
  return asset;
}

function flagSway(part = 'flag'): P[] {
  return [{ name: 'idle', tracks: [{ part, axis: 'rotZ', amp: 0.06, freq: 0.9 }] }];
}

export function buildStructures(themeId: string): P[] {
  const out: P[] = [];

  // ================= WALLS =================

  // wall.perimeter_h — X-length castle wall, face +Z
  {
    const k = new MK();
    k.polyExtrude('wall', [[-8.2, 0], [8.2, 0], [8.2, 5.0], [-8.2, 5.0]], 2.4, PAL.stone, { axis: 'z', pos: [0, 0, 0], roughness: 0.8 });
    k.box('wall', 0, 0.4, 0, 16.6, 0.8, 2.8, PAL.stoneDark, { bevel: 0.08 });
    k.box('wall', 0, 5.15, 0, 16.6, 0.3, 2.8, PAL.stoneWarm, { bevel: 0.06 });
    // brick lines on +Z face
    for (let i = 0; i < 5; i++) k.pbox('wall', 0, 1.3 + i * 0.75, 1.23, 16.0, 0.07, 0.06, PAL.stoneDark);
    // merlons along top
    k.merlonsX('wall', -8.1, 8.1, 5.3, 0, 2.3, 11, PAL.stoneLight, 0.95, 1.1, PAL.stoneWarm);
    // red/blue shield banners on +Z face
    for (const x of [-5.2, 0, 5.2]) {
      k.box('wall', x, 3.4, 1.3, 1.5, 1.7, 0.16, PAL.red, { bevel: 0.06 });
      k.box('wall', x, 3.4, 1.4, 1.0, 1.2, 0.1, PAL.blue, { bevel: 0.04 });
      k.star('wall', x, 3.4, 1.47, 0.34, PAL.gold, 0.08);
      k.box('wall', x, 4.36, 1.32, 1.7, 0.14, 0.2, PAL.gold, { bevel: 0.04 });
    }
    // end posts
    for (const x of [-8.0, 8.0]) k.box('wall', x, 2.9, 0, 1.2, 0.6, 2.8, PAL.stoneWarm, { bevel: 0.06 });
    out.push(finalize(k, themeId, 'wall.perimeter_h', 'Tembok Benteng', CONTRACT_TARGET_M['wall.perimeter_h']));
  }

  // wall.perimeter_v — Z-length castle wall, face +X
  {
    const k = new MK();
    k.polyExtrude('wall', [[0, -8.2], [5.0, -8.2], [5.0, 8.2], [0, 8.2]], 2.4, PAL.stone, { axis: 'x', pos: [0, 0, 0], roughness: 0.8 });
    k.box('wall', 0, 0.4, 0, 2.8, 0.8, 16.6, PAL.stoneDark, { bevel: 0.08 });
    k.box('wall', 0, 5.15, 0, 2.8, 0.3, 16.6, PAL.stoneWarm, { bevel: 0.06 });
    for (let i = 0; i < 5; i++) k.pbox('wall', 1.23, 1.3 + i * 0.75, 0, 0.06, 0.07, 16.0, PAL.stoneDark);
    k.merlonsZ('wall', -8.1, 8.1, 5.3, 0, 2.3, 11, PAL.stoneLight, 0.95, 1.1, PAL.stoneWarm);
    for (const z of [-5.2, 0, 5.2]) {
      k.box('wall', 1.3, 3.4, z, 0.16, 1.7, 1.5, PAL.red, { bevel: 0.06 });
      k.box('wall', 1.4, 3.4, z, 0.1, 1.2, 1.0, PAL.blue, { bevel: 0.04 });
      k.star('wall', 1.47, 3.4, z, 0.34, PAL.gold, 0.08);
      k.box('wall', 1.32, 4.36, z, 0.2, 0.14, 1.7, PAL.gold, { bevel: 0.04 });
    }
    for (const z of [-8.0, 8.0]) k.box('wall', 0, 2.9, z, 2.8, 0.6, 1.2, PAL.stoneWarm, { bevel: 0.06 });
    out.push(finalize(k, themeId, 'wall.perimeter_v', 'Tembok Benteng Samping', CONTRACT_TARGET_M['wall.perimeter_v']));
  }

  // wall.corner_bastion — L-junction to +X and +Z
  {
    const k = new MK();
    // corner tower
    k.polyExtrude('tower', polyPolygon(2.7, 8), 6.6, PAL.stone, { axis: 'y', pos: [0, 3.3, 0], roughness: 0.8 });
    k.polyExtrude('tower', polyPolygon(2.95, 8), 0.7, PAL.stoneDark, { axis: 'y', pos: [0, 0.35, 0], roughness: 0.8 });
    k.polyExtrude('tower', polyPolygon(3.0, 8), 0.35, PAL.stoneWarm, { axis: 'y', pos: [0, 6.5, 0], roughness: 0.75 });
    // battlements ring
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      k.box('tower', Math.cos(a) * 2.55, 7.15, Math.sin(a) * 2.55, 1.1, 1.0, 1.1, PAL.stoneLight, { bevel: 0.05 });
      k.pbox('tower', Math.cos(a) * 2.55, 7.68, Math.sin(a) * 2.55, 1.15, 0.08, 1.15, PAL.gold);
    }
    // red roof + flag
    k.cyl('tower', 0, 7.7, 0, 2.6, 0.2, 1.6, PAL.red, { radialSegments: 8, roughness: 0.55 });
    k.banner('flag', 0, 9.0, 0, 1.1, 1.0, 0.6, PAL.red);
    // +X wing (wall along X, face +Z)
    k.polyExtrude('wingX', [[0, 0], [6.6, 0], [6.6, 5.0], [0, 5.0]], 2.4, PAL.stone, { axis: 'z', pos: [5.4, 0, -0.4], roughness: 0.8 });
    k.box('wingX', 5.4, 5.15, -0.4, 6.6, 0.3, 2.8, PAL.stoneWarm, { bevel: 0.06 });
    k.merlonsX('wingX', 2.3, 8.6, 5.3, -0.4, 2.3, 5, PAL.stoneLight, 0.9, 1.05, PAL.stoneWarm);
    for (const x of [4.2, 6.6]) k.star('wingX', x, 3.3, 0.85, 0.32, PAL.gold, 0.08);
    // +Z wing (wall along Z, face +X)
    k.polyExtrude('wingZ', [[0, 0], [5.0, 0], [5.0, 6.6], [0, 6.6]], 2.4, PAL.stone, { axis: 'x', pos: [-0.4, 0, 5.4], roughness: 0.8 });
    k.box('wingZ', -0.4, 5.15, 5.4, 2.8, 0.3, 6.6, PAL.stoneWarm, { bevel: 0.06 });
    k.merlonsZ('wingZ', 2.3, 8.6, 5.3, -0.4, 2.3, 5, PAL.stoneLight, 0.9, 1.05, PAL.stoneWarm);
    for (const z of [4.2, 6.6]) k.star('wingZ', 0.85, 3.3, z, 0.32, PAL.gold, 0.08);
    out.push(finalize(k, themeId, 'wall.corner_bastion', 'Menara Sudut', CONTRACT_TARGET_M['wall.corner_bastion'], flagSway()));
  }

  // wall.barricade — stakes + warp pipes + flags
  {
    const k = new MK();
    // base plank
    k.box('barricade', 0, 0.28, 0, 12.4, 0.5, 1.6, PAL.woodDark, { bevel: 0.06 });
    // angled stakes (chevaux de frise)
    for (let i = 0; i < 9; i++) {
      const x = -5.6 + i * 1.4;
      k.box('barricade', x, 1.35, 0, 0.26, 2.9, 0.26, PAL.wood, { bevel: 0.04, rot: [0, 0, 0.55] });
      k.box('barricade', x, 1.35, 0, 0.26, 2.9, 0.26, PAL.woodLight, { bevel: 0.04, rot: [0, 0, -0.55] });
      k.cyl('barricade', x, 2.4, 0, 0.22, 0.04, 0.6, PAL.woodLight, { radialSegments: 6 });
    }
    // horizontal cross beams
    for (const y of [0.9, 1.9]) k.box('barricade', 0, y, 0.15, 12.0, 0.26, 0.2, PAL.woodDark, { bevel: 0.04 });
    // green warp pipes
    for (const x of [-4.4, 4.4]) k.pipe('barricade', x, 0.4, 0.15, 2.6, 0.85, PAL.green);
    // red flags on poles
    for (const x of [-5.9, 0, 5.9]) {
      k.banner('flag', x, 0.5, -0.3, 3.6, 1.1, 0.7, PAL.red);
    }
    // gold stars
    for (const x of [-4.4, 4.4]) k.star('barricade', x, 2.85, 0.9, 0.3, PAL.yellow, 0.08);
    out.push(finalize(k, themeId, 'wall.barricade', 'Barikade (Pipa & Pancang)', CONTRACT_TARGET_M['wall.barricade'], flagSway()));
  }

  // ================= STRUCTURES =================

  // structure.quarters — mushroom house
  {
    const k = new MK();
    k.cyl('base', 0, 0, 0, 3.1, 2.9, 2.4, PAL.stoneLight, { radialSegments: 14, roughness: 0.8 });
    k.cyl('base', 0, 0, 0, 3.35, 3.3, 0.5, PAL.stone, { radialSegments: 14, roughness: 0.8 });
    k.cyl('base', 0, 2.0, 0, 3.0, 3.0, 0.35, PAL.stoneWarm, { radialSegments: 14, roughness: 0.75 });
    // door on +Z
    k.polyExtrude('base', polyArch(1.5, 2.0, 8), 0.3, PAL.woodDark, { axis: 'z', pos: [0, 0.02, 2.95], roughness: 0.7 });
    k.polyExtrude('base', polyArch(1.1, 1.7, 8), 0.34, PAL.wood, { axis: 'z', pos: [0, 0.02, 3.0], roughness: 0.7 });
    k.ell('base', 0.32, 0.9, 3.2, 0.08, 0.08, 0.08, PAL.gold, { radialSegs: 6, heightSegs: 4 });
    // round windows
    for (const x of [-1.7, 1.7]) {
      k.ell('base', x, 1.45, 2.72, 0.4, 0.4, 0.14, PAL.gold, { radialSegs: 8, heightSegs: 5 });
      k.ell('base', x, 1.45, 2.8, 0.28, 0.28, 0.1, PAL.cyanLight, { emissive: true, emissiveIntensity: 0.7, radialSegs: 8, heightSegs: 5 });
      k.pbox('base', x, 1.45, 2.9, 0.06, 0.5, 0.04, PAL.brownDark);
      k.pbox('base', x, 1.45, 2.9, 0.5, 0.06, 0.04, PAL.brownDark);
    }
    // big red mushroom cap with white spots
    k.mushroomCap('roof', 0, 2.45, 0, 4.55, PAL.red, 7);
    k.cyl('roof', 0, 2.45, 0, 4.5, 4.5, 0.25, PAL.cream, { radialSegments: 14, roughness: 0.7 });
    // small chimney + smoke
    k.cyl('roof', 1.7, 5.2, -1.2, 0.32, 0.28, 1.4, PAL.stoneWarm, { radialSegments: 8 });
    k.box('roof', 1.7, 6.6, -1.2, 0.8, 0.25, 0.8, PAL.red, { bevel: 0.05 });
    steamPuffs(k, 'smoke', 1.7, 6.9, -1.2, 0.32, 3);
    // flower bush
    for (let i = 0; i < 4; i++) {
      const a = -0.9 + i * 0.55;
      k.star('base', Math.sin(a) * 3.5, 0.35, Math.cos(a) * 3.5, 0.22, PAL.yellow, 0.06);
    }
    out.push(finalize(k, themeId, 'structure.quarters', 'Rumah Jamur', CONTRACT_TARGET_M['structure.quarters']));
  }

  // structure.supply_depot — stacked ? blocks + crates + barrels
  {
    const k = new MK();
    // stone base
    k.box('base', 0, 0.3, 0, 8.2, 0.6, 8.2, PAL.stoneWarm, { bevel: 0.1 });
    k.pbox('base', 0, 0.62, 0, 7.6, 0.12, 7.6, PAL.stoneLight);
    // ? block tower (pyramid stack)
    const blocks: Array<[number, number, number]> = [
      [-1.55, 2.0, -1.4], [1.55, 2.0, -1.4], [0, 2.0, 1.1],
      [-0.6, 4.9, -1.0], [0.6, 4.9, 0.2], [0, 4.9, 1.4],
      [0, 7.8, 0.2],
    ];
    for (const [x, y, z] of blocks) k.qblock('blocks', x, y, z, 2.7);
    // crates
    for (const [x, z, y, s] of [[-2.9, 2.2, 1.3, 1.8], [-2.9, 2.2, 3.0, 1.4], [2.9, 2.2, 1.2, 1.7], [2.6, -2.8, 1.2, 1.8], [-2.6, -2.8, 2.6, 1.3]] as Array<[number, number, number, number]>) {
      k.box('crates', x, y, z, s, s * 0.9, s, PAL.wood, { bevel: 0.06 });
      k.pbox('crates', x, y, z + s * 0.46, s * 0.9, 0.14, 0.05, PAL.woodDark);
      k.pbox('crates', x, y, z + s * 0.46, 0.14, s * 0.8, 0.05, PAL.woodDark);
    }
    // barrels
    for (const [x, z] of [[3.4, 0.2], [-3.5, -0.4]]) {
      k.cyl('crates', x, 0.62, z, 0.72, 0.62, 1.5, PAL.woodDark, { radialSegments: 10 });
      k.cyl('crates', x, 0.9, z, 0.76, 0.76, 0.18, PAL.gold, { radialSegments: 10, metalness: 0.5 });
      k.cyl('crates', x, 1.6, z, 0.76, 0.76, 0.18, PAL.gold, { radialSegments: 10, metalness: 0.5 });
    }
    // coin stacks on base edge
    for (let i = 0; i < 3; i++) k.coinStack('crates', -3.2 + i * 0.55, 0.66, 3.2, 0.24, 3);
    out.push(finalize(k, themeId, 'structure.supply_depot', 'Gudang Perbekalan (? Block)', CONTRACT_TARGET_M['structure.supply_depot']));
  }

  // structure.workshop — brick forge with red roof, chimney, anvil
  {
    const k = new MK();
    // main hall
    k.box('hall', 0, 2.1, -0.5, 7.4, 4.2, 6.0, PAL.stoneWarm, { bevel: 0.08, roughness: 0.82 });
    for (let i = 0; i < 6; i++) k.pbox('hall', 0, 0.75 + i * 0.62, 2.52, 7.2, 0.08, 0.06, PAL.brownDark);
    k.slopedRoofX('roof', 0, 4.2, -0.5, 7.8, 6.6, 2.4, PAL.red, { cap: PAL.gold, overhang: 0.35 });
    // brick chimney with smoke
    k.box('chimney', -2.1, 5.8, -1.8, 1.5, 5.6, 1.5, PAL.brown, { bevel: 0.07 });
    k.box('chimney', -2.1, 8.7, -1.8, 1.9, 0.4, 1.9, PAL.stoneDark, { bevel: 0.06 });
    k.pbox('chimney', -2.1, 8.95, -1.8, 1.2, 0.2, 1.2, PAL.black);
    for (let i = 0; i < 4; i++) k.pbox('chimney', -2.1, 4.2 + i * 0.9, -1.03, 1.5, 0.1, 0.06, PAL.woodDark);
    steamPuffs(k, 'smoke', -2.1, 9.2, -1.8, 0.42, 3);
    // furnace arch glowing on +Z
    k.polyExtrude('hall', polyArch(2.6, 2.4, 8), 0.5, PAL.stoneDark, { axis: 'z', pos: [0.6, 0.05, 2.5], roughness: 0.8 });
    k.polyExtrude('hall', polyArch(1.9, 1.9, 8), 0.55, PAL.lava, { axis: 'z', pos: [0.6, 0.05, 2.54], emissive: true, emissiveIntensity: 1.5 });
    k.ell('hall', 0.6, 0.7, 2.6, 0.65, 0.55, 0.4, PAL.orange, { emissive: true, emissiveIntensity: 2.0, radialSegs: 8, heightSegs: 5 });
    // anvil + hammer in front
    k.box('anvil', 3.0, 0.35, 2.9, 1.0, 0.7, 0.8, PAL.woodDark, { bevel: 0.06 });
    k.box('anvil', 3.0, 1.0, 2.9, 1.5, 0.36, 0.7, PAL.stoneDark, { bevel: 0.08, metalness: 0.45 });
    k.box('anvil', 3.0, 1.24, 2.9, 0.7, 0.22, 0.5, PAL.stone, { bevel: 0.05, metalness: 0.45 });
    // weapon rack (sword blades) on left front
    k.box('rack', -3.4, 1.5, 2.7, 0.25, 2.9, 0.25, PAL.woodDark);
    for (let i = 0; i < 3; i++) {
      k.pbox('rack', -3.4 + 0.4, 2.3, 2.75 + i * 0.12, 0.16, 2.2, 0.08, PAL.stoneLight, { metalness: 0.5, rot: [0, 0, 0.18] });
      k.pbox('rack', -3.4 + 0.2, 1.25, 2.75 + i * 0.12, 0.6, 0.14, 0.12, PAL.gold);
    }
    out.push(finalize(k, themeId, 'structure.workshop', 'Bengkel Senjata', CONTRACT_TARGET_M['structure.workshop']));
  }

  // structure.trade_post — two striped market stalls
  {
    const k = new MK();
    k.box('floor', 0, 0.14, 0, 9.8, 0.3, 7.6, PAL.stoneWarm, { bevel: 0.08 });
    const stall = (cx: number, cz: number, c1: string, c2: string) => {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        k.cyl('stall', cx + sx * 1.7, 0.3, cz + sz * 1.3, 0.12, 0.1, 2.9, PAL.wood, { radialSegments: 6 });
      }
      // striped awning slabs
      for (let i = 0; i < 6; i++) {
        const x = cx - 1.75 + i * 0.7;
        k.box('stall', x, 3.35 - i * 0.02, cz, 0.68, 0.18, 3.3, i % 2 ? c1 : c2, { bevel: 0.04, roughness: 0.62 });
      }
      // scalloped front edge
      for (let i = 0; i < 6; i++) k.cylBetween('stall', cx - 1.75 + i * 0.7, 3.2, cz + 1.66, cx - 1.75 + i * 0.7, 3.2, cz + 1.66, 0.28, 0.28, i % 2 ? c2 : c1, { radialSegments: 8 });
      // counter + goods
      k.box('stall', cx, 1.3, cz + 0.9, 3.4, 0.3, 0.9, PAL.woodDark, { bevel: 0.05 });
      for (let i = 0; i < 4; i++) {
        k.box('stall', cx - 1.1 + i * 0.75, 0.72, cz + 0.9, 0.62, 0.9, 0.72, PAL.wood, { bevel: 0.04 });
      }
      for (let i = 0; i < 3; i++) k.coinStack('stall', cx - 0.9 + i * 0.9, 1.5, cz + 0.9, 0.2, 3);
      k.box('stall', cx, 2.3, cz - 0.9, 3.2, 0.5, 0.2, PAL.woodLight, { bevel: 0.04 });
    };
    stall(-2.2, -0.6, PAL.red, PAL.white);
    stall(2.3, 0.5, PAL.blue, PAL.white);
    // sign + coins
    k.cyl('sign', 0, 0.3, -3.1, 0.12, 0.1, 3.6, PAL.woodDark, { radialSegments: 6 });
    k.box('sign', 0, 3.6, -3.1, 2.0, 1.0, 0.2, PAL.wood, { bevel: 0.06 });
    k.star('sign', 0, 3.6, -2.97, 0.36, PAL.gold, 0.08);
    k.ell('sign', 0, 4.15, -3.1, 0.12, 0.12, 0.12, PAL.gold, { metalness: 0.5 });
    for (let i = 0; i < 4; i++) k.coin('coins', -1.6 + i * 1.05, 0.4, 3.2, 0.26);
    out.push(finalize(k, themeId, 'structure.trade_post', 'Pasar / Pos Dagang', CONTRACT_TARGET_M['structure.trade_post']));
  }

  // structure.forward_post — field tent + flag + campfire
  {
    const k = new MK();
    // big canvas tent (ridge along Z)
    k.polyExtrude('tent', [[-3.6, 0], [3.6, 0], [0, 4.4]], 6.2, PAL.cream, { axis: 'z', pos: [0, 0, -0.4], roughness: 0.78 });
    // ridge pole + stripes
    k.cylBetween('tent', 0, 4.5, -3.6, 0, 4.5, 2.9, 0.1, 0.1, PAL.woodDark, { radialSegments: 6 });
    for (const sx of [-1, 1]) {
      k.pbox('tent', sx * 1.8, 2.2, 2.72, 0.08, 4.45, 0.08, PAL.stoneDark, { rot: [0, 0, sx * 0.38] });
    }
    // dark entrance flap on +Z
    k.polyExtrude('tent', [[-1.25, 0], [1.25, 0], [0, 2.3]], 0.18, PAL.brownDark, { axis: 'z', pos: [0, 0.02, 2.7], roughness: 0.8 });
    k.ell('tent', 0, 1.0, 2.82, 0.5, 1.05, 0.16, PAL.lava, { emissive: true, emissiveIntensity: 1.1, radialSegs: 8, heightSegs: 5 });
    // flags on top
    k.banner('flag', 0, 4.6, -0.4, 2.6, 1.6, 0.9, PAL.red);
    k.banner('flag', 3.2, 0.2, 2.6, 3.4, 1.2, 0.7, PAL.blue);
    // crates + campfire
    for (const [x, z, y, s] of [[-3.9, 2.4, 0.85, 1.5], [-3.6, 1.2, 0.7, 1.3], [3.8, -1.8, 0.9, 1.6]] as Array<[number, number, number, number]>) {
      k.box('crates', x, y, z, s, s * 0.9, s, PAL.wood, { bevel: 0.05 });
      k.pbox('crates', x, y, z + s * 0.46, s * 0.85, 0.12, 0.05, PAL.woodDark);
    }
    // campfire stones + flame
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      k.ell('fire', 2.8 + Math.cos(a) * 0.75, 0.18, 3.0 + Math.sin(a) * 0.75, 0.28, 0.2, 0.28, PAL.stone, { radialSegs: 6, heightSegs: 4 });
    }
    k.ell('fire', 2.8, 0.5, 3.0, 0.38, 0.48, 0.38, PAL.orange, { emissive: true, emissiveIntensity: 2.0, radialSegs: 8, heightSegs: 5 });
    k.ell('fire', 2.8, 0.72, 3.0, 0.2, 0.36, 0.2, PAL.yellow, { emissive: true, emissiveIntensity: 2.4, radialSegs: 7, heightSegs: 4 });
    out.push(finalize(k, themeId, 'structure.forward_post', 'Pos Komando Depan (Tenda)', CONTRACT_TARGET_M['structure.forward_post'], flagSway()));
  }

  // structure.command_hq — castle palace with red roofs, towers, star
  {
    const k = new MK();
    // wide stone terrace
    k.box('base', 0, 0.5, 0, 16.5, 1.0, 12.5, PAL.stoneWarm, { bevel: 0.12 });
    k.box('base', 0, 1.25, 0, 15.4, 0.55, 11.4, PAL.stoneLight, { bevel: 0.1 });
    // front stairs on +Z
    for (let i = 0; i < 3; i++) k.box('base', 0, 0.25 + i * 0.3, 6.8 - i * 0.35, 5.6 - i * 0.5, 0.34, 1.0, PAL.cream, { bevel: 0.06 });
    // keep
    k.polyExtrude('keep', [[-5.2, 0], [5.2, 0], [5.2, 8.2], [-5.2, 8.2]], 6.4, PAL.cream, { axis: 'z', pos: [0, 1.5, -0.6], roughness: 0.78 });
    for (let i = 0; i < 6; i++) k.pbox('keep', 0, 2.3 + i * 1.15, 2.62, 10.2, 0.1, 0.06, PAL.stoneWarm);
    // upper keep roof (red gable)
    k.slopedRoofX('roof', 0, 9.7, -0.6, 10.4, 6.4, 3.0, PAL.red, { cap: PAL.gold, overhang: 0.3 });
    // keep windows + gate
    for (const y of [4.6, 7.0]) for (const x of [-3.4, -1.2, 1.2, 3.4]) {
      k.box('keep', x, y, 2.66, 0.72, 1.25, 0.14, PAL.blue, { bevel: 0.04 });
      k.pbox('keep', x, y, 2.74, 0.46, 0.95, 0.06, PAL.yellow, { emissive: true, emissiveIntensity: 0.9 });
    }
    k.polyExtrude('keep', polyArch(3.2, 4.0, 10), 0.35, PAL.woodDark, { axis: 'z', pos: [0, 1.5, 2.68], roughness: 0.7 });
    k.polyExtrude('keep', polyArch(2.4, 3.4, 10), 0.4, PAL.wood, { axis: 'z', pos: [0, 1.5, 2.72], roughness: 0.7 });
    k.ell('keep', 0.75, 3.2, 2.95, 0.12, 0.12, 0.1, PAL.gold, { metalness: 0.5 });
    // central star emblem above gate
    k.star('keep', 0, 7.4, 2.82, 0.95, PAL.gold, 0.16);
    k.ell('keep', 0, 7.4, 2.9, 1.15, 1.15, 0.14, PAL.blue, { radialSegs: 12, heightSegs: 6 });
    k.star('keep', 0, 7.4, 3.0, 0.62, PAL.yellow, 0.1);
    // flanking towers with red cones
    const tower = (x: number, z: number, r: number, h: number) => {
      k.polyLathe('tower', x, z, [[r, 0], [r * 0.96, h * 0.55], [r * 0.92, h], [r * 1.08, h] , [r * 1.08, h + 0.5]], PAL.stoneLight, { y0: 1.5, radialSegments: 12, roughness: 0.8 });
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        k.box('tower', x + Math.cos(a) * r * 1.0, 1.5 + h + 0.85, z + Math.sin(a) * r * 1.0, 0.7, 0.75, 0.7, PAL.cream, { bevel: 0.04 });
      }
      k.cyl('tower', x, 1.5 + h + 0.5, z, r * 1.06, 0.16, r * 2.1, PAL.red, { radialSegments: 12, roughness: 0.55 });
      k.banner('flag', x, 1.5 + h + 0.5 + r * 2.0, z, 2.2, 1.3, 0.75, PAL.red);
      k.star('tower', x, 1.5 + h * 0.72, z + r * 0.98, r * 0.3, PAL.gold, 0.08);
      k.box('tower', x, 1.5 + h * 0.55, z + r * 0.98, r * 0.4, r * 0.7, 0.12, PAL.blue);
    };
    tower(-6.4, 0.2, 1.9, 6.4);
    tower(6.4, 0.2, 1.9, 6.4);
    tower(-6.8, -4.4, 1.6, 4.4);
    tower(6.8, -4.4, 1.6, 4.4);
    // side wings
    k.box('wing', -5.9, 3.0, -3.2, 3.4, 3.2, 3.0, PAL.cream, { bevel: 0.08 });
    k.box('wing', 5.9, 3.0, -3.2, 3.4, 3.2, 3.0, PAL.cream, { bevel: 0.08 });
    k.slopedRoofX('roof', -5.9, 4.6, -3.2, 3.8, 3.4, 1.4, PAL.blue, { cap: PAL.gold });
    k.slopedRoofX('roof', 5.9, 4.6, -3.2, 3.8, 3.4, 1.4, PAL.blue, { cap: PAL.gold });
    // banners
    k.banner('flag', -2.6, 9.4, 2.4, 3.2, 1.8, 1.0, PAL.red);
    k.banner('flag', 2.6, 9.4, 2.4, 3.2, 1.8, 1.0, PAL.blue);
    out.push(finalize(k, themeId, 'structure.command_hq', 'Istana / Markas Utama', CONTRACT_TARGET_M['structure.command_hq'], flagSway()));
  }

  // structure.defense_tower — stone watchtower with golden star
  {
    const k = new MK();
    k.polyExtrude('base', polyPolygon(3.9, 8), 1.2, PAL.stoneDark, { axis: 'y', pos: [0, 0.6, 0], roughness: 0.82 });
    k.polyExtrude('base', polyPolygon(3.5, 8), 0.6, PAL.stoneWarm, { axis: 'y', pos: [0, 1.5, 0], roughness: 0.78 });
    // tapering shaft (lathe)
    k.polyLathe('shaft', 0, 0, [[3.2, 0], [3.05, 2.5], [2.85, 5.5], [2.7, 8.2], [2.55, 10.2]], PAL.stone, { y0: 1.6, radialSegments: 12, roughness: 0.82 });
    for (let i = 0; i < 4; i++) k.cyl('shaft', 0, 2.2 + i * 2.1, 0, 3.18 - i * 0.11, 3.14 - i * 0.11, 0.32, PAL.stoneLight, { radialSegments: 12, roughness: 0.75 });
    // windows + door
    k.polyExtrude('shaft', polyArch(1.5, 2.2, 8), 0.3, PAL.woodDark, { axis: 'z', pos: [0, 1.6, 3.25], roughness: 0.7 });
    for (const y of [6.2, 9.0]) {
      k.box('shaft', 0, y, 2.98 - (y - 6.2) * 0.09, 0.8, 1.3, 0.16, PAL.gold, { bevel: 0.04 });
      k.pbox('shaft', 0, y, 3.06 - (y - 6.2) * 0.09, 0.5, 1.0, 0.06, PAL.cyanLight, { emissive: true, emissiveIntensity: 0.8 });
    }
    // lookout deck + battlements
    k.cyl('top', 0, 11.4, 0, 3.5, 3.5, 0.6, PAL.stoneLight, { radialSegments: 12, roughness: 0.78 });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      k.box('top', Math.cos(a) * 3.05, 12.5, Math.sin(a) * 3.05, 1.0, 1.2, 1.0, PAL.stoneWarm, { bevel: 0.05 });
      k.pbox('top', Math.cos(a) * 3.05, 13.15, Math.sin(a) * 3.05, 1.05, 0.1, 1.05, PAL.gold);
    }
    k.cyl('top', 0, 11.9, 0, 2.3, 2.1, 1.0, PAL.cream, { radialSegments: 10 });
    // golden star topper
    k.cyl('starPost', 0, 12.9, 0, 0.32, 0.22, 1.3, PAL.gold, { radialSegments: 8, metalness: 0.5 });
    k.ell('starPost', 0, 14.2, 0, 0.55, 0.55, 0.55, PAL.gold, { radialSegs: 10, heightSegs: 6, metalness: 0.55, roughness: 0.35 });
    k.star('starPost', 0, 15.0, 0, 0.75, PAL.yellow, 0.22);
    k.banner('flag', 0, 12.6, -1.4, 2.4, 1.3, 0.75, PAL.red);
    // buttress feet
    for (const a of [0.78, 2.35, 3.93, 5.5]) {
      k.polyExtrude('base', [[-0.7, 0], [0.7, 0], [0.35, 2.4], [-0.35, 2.4]], 0.8, PAL.stoneDark, { axis: 'x', pos: [0, 1.0, 0], rot: [0, 0, 0], roughness: 0.82 });
      void a;
    }
    out.push(finalize(k, themeId, 'structure.defense_tower', 'Menara Pengawas Bintang', CONTRACT_TARGET_M['structure.defense_tower'], flagSway()));
  }

  // structure.bridge — arched stone bridge along X
  {
    const k = new MK();
    const arch: Array<[number, number]> = [
      [2.3, -4.7], [2.3, 4.7], [2.0, 4.7], [2.0, 2.9], [1.3, 1.9], [0.5, 0.9], [0.2, 0.0],
      [0.5, -0.9], [1.3, -1.9], [2.0, -2.9], [2.0, -4.7],
    ];
    k.polyExtrude('deck', arch, 19.4, PAL.stoneWarm, { axis: 'x', pos: [0, 0, 0], roughness: 0.8 });
    // deck surface planks
    k.box('deck', 0, 2.36, 0, 19.8, 0.16, 8.4, PAL.cream, { bevel: 0.04 });
    for (let i = 0; i < 9; i++) k.pbox('deck', -8.8 + i * 2.2, 2.46, 0, 0.12, 0.04, 8.2, PAL.stone);
    // railings on both Z edges
    for (const z of [-4.4, 4.4]) {
      for (let i = 0; i < 9; i++) {
        const x = -9.2 + i * 2.3;
        k.cyl('rail', x, 2.45, z, 0.16, 0.13, 1.0, PAL.stoneLight, { radialSegments: 6, roughness: 0.75 });
        k.ell('rail', x, 3.48, z, 0.19, 0.19, 0.19, PAL.gold, { radialSegs: 6, heightSegs: 4, metalness: 0.45 });
      }
      k.box('rail', 0, 3.05, z, 19.4, 0.18, 0.2, PAL.stoneLight, { bevel: 0.04 });
      k.box('rail', 0, 2.65, z, 19.4, 0.12, 0.14, PAL.stone, { bevel: 0.03 });
    }
    // lamp posts with golden stars at the ends
    for (const x of [-9.4, 9.4]) for (const z of [-4.4, 4.4]) {
      k.cyl('rail', x, 2.4, z, 0.2, 0.16, 1.5, PAL.stoneDark, { radialSegments: 8 });
      k.star('rail', x, 4.25, z, 0.34, PAL.gold, 0.1);
    }
    // arch ring details
    for (let i = -3; i <= 3; i++) {
      const a = (i / 4) * Math.PI * 0.42;
      const zz = Math.sin(a) * 3.0;
      const yy = 2.0 - Math.cos(a) * 1.8;
      k.box('deck', 0, Math.max(0.1, yy), zz, 19.6, 0.32, 0.42, PAL.stone, { bevel: 0.04 });
    }
    out.push(finalize(k, themeId, 'structure.bridge', 'Jembatan Lengkung', CONTRACT_TARGET_M['structure.bridge']));
  }

  // structure.resource_field — flat garden goods plots
  {
    const k = new MK();
    // ground plots
    k.box('soil', 0, 0.14, 0, 16.4, 0.28, 16.4, PAL.leafDark, { bevel: 0.06 });
    const plot = (cx: number, cz: number, w: number, d: number) => {
      k.pbox('soil', cx, 0.2, cz, w, 0.16, d, PAL.brown, { roughness: 0.9 });
      // low border
      for (const [ox, oz, sw, sd] of [[0, d / 2, w + 0.2, 0.2], [0, -d / 2, w + 0.2, 0.2], [w / 2, 0, 0.2, d], [-w / 2, 0, 0.2, d]] as Array<[number, number, number, number]>) {
        k.box('soil', cx + ox, 0.36, cz + oz, sw, 0.28, sd, PAL.stoneWarm, { bevel: 0.04 });
      }
    };
    plot(-4.2, -4.2, 6.4, 6.4);
    plot(4.2, -4.2, 6.4, 6.4);
    plot(-4.2, 4.2, 6.4, 6.4);
    plot(4.2, 4.2, 6.4, 6.4);
    // water channel cross
    k.box('water', 0, 0.3, 0, 1.2, 0.24, 15.6, PAL.cyan, { bevel: 0.04, roughness: 0.35, metalness: 0.25, emissive: true, emissiveIntensity: 0.2 });
    k.box('water', 0, 0.3, 0, 15.6, 0.24, 1.2, PAL.cyan, { bevel: 0.04, roughness: 0.35, metalness: 0.25, emissive: true, emissiveIntensity: 0.2 });
    // crop rows
    for (let gx = 0; gx < 2; gx++) for (let gz = 0; gz < 2; gz++) {
      const cx = gx === 0 ? -4.2 : 4.2, cz = gz === 0 ? -4.2 : 4.2;
      for (let i = 0; i < 3; i++) {
        const row = -1.8 + i * 1.8;
        for (let j = 0; j < 4; j++) {
          const x = cx + row, z = cz - 1.8 + j * 1.2;
          if (gx === 1 && gz === 1) {
            // sunflower/star crops
            k.cyl('crop', x, 0.28, z, 0.07, 0.05, 0.75, PAL.leafDark, { radialSegments: 5 });
            k.star('crop', x, 1.08, z, 0.24, PAL.yellow, 0.08);
          } else if (gx === 0 && gz === 1) {
            // golden coin plants
            k.cyl('crop', x, 0.28, z, 0.06, 0.05, 0.5, PAL.leaf, { radialSegments: 5 });
            k.ell('crop', x, 0.86, z, 0.2, 0.2, 0.12, PAL.gold, { metalness: 0.5, radialSegs: 8, heightSegs: 5 });
          } else {
            // green sprouts
            k.ell('crop', x, 0.48, z, 0.22, 0.28, 0.22, gx === 0 ? PAL.leaf : PAL.greenLight, { radialSegs: 7, heightSegs: 4 });
          }
        }
      }
    }
    // low corner signposts with gold star
    for (const [x, z] of [[-7.6, -7.6], [7.6, -7.6], [-7.6, 7.6], [7.6, 7.6]]) {
      k.cyl('sign', x, 0.28, z, 0.1, 0.08, 0.85, PAL.woodDark, { radialSegments: 6 });
      k.star('sign', x, 1.2, z, 0.22, PAL.gold, 0.07);
    }
    out.push(finalize(k, themeId, 'structure.resource_field', 'Lahan Sumber Daya', CONTRACT_TARGET_M['structure.resource_field']));
  }

  // structure.barracks — blue-roofed garrison hall with shields & flags
  {
    const k = new MK();
    k.box('base', 0, 0.4, 0, 12.0, 0.8, 8.2, PAL.stoneWarm, { bevel: 0.1 });
    k.box('base', 0, 0.86, 0, 11.0, 0.16, 7.2, PAL.stoneLight, { bevel: 0.04 });
    // main hall
    k.polyExtrude('hall', [[-5.5, 0], [5.5, 0], [5.5, 4.0], [-5.5, 4.0]], 5.8, PAL.cream, { axis: 'z', pos: [0, 0.9, -0.4], roughness: 0.78 });
    for (let i = 0; i < 4; i++) k.pbox('hall', 0, 1.6 + i * 0.9, 2.52, 10.8, 0.08, 0.06, PAL.stoneWarm);
    k.polyExtrude('hall', [[-5.7, 0], [5.7, 0], [5.7, 1.0], [-5.7, 1.0]], 6.2, PAL.stoneWarm, { axis: 'z', pos: [0, 0.9, -0.4], roughness: 0.8 });
    k.slopedRoofX('roof', 0, 4.9, -0.4, 11.0, 6.2, 2.7, PAL.blue, { cap: PAL.gold, overhang: 0.35 });
    // front annex with red roof
    k.polyExtrude('annex', [[-2.4, 0], [2.4, 0], [2.4, 3.4], [-2.4, 3.4]], 2.2, PAL.stoneLight, { axis: 'z', pos: [0, 0.9, 2.4], roughness: 0.78 });
    k.slopedRoofX('roof', 0, 4.3, 2.4, 4.8, 2.4, 1.5, PAL.red, { cap: PAL.gold, overhang: 0.25 });
    // arched door + windows
    k.polyExtrude('annex', polyArch(1.9, 2.6, 8), 0.3, PAL.woodDark, { axis: 'z', pos: [0, 0.92, 3.45], roughness: 0.7 });
    k.polyExtrude('annex', polyArch(1.3, 2.1, 8), 0.34, PAL.wood, { axis: 'z', pos: [0, 0.92, 3.5], roughness: 0.7 });
    for (const x of [-4.0, -2.6, 2.6, 4.0]) {
      k.box('hall', x, 3.0, 2.55, 0.7, 1.15, 0.14, PAL.blue, { bevel: 0.04 });
      k.pbox('hall', x, 3.0, 2.63, 0.44, 0.86, 0.06, PAL.yellow, { emissive: true, emissiveIntensity: 0.85 });
    }
    // shield emblems on the front wall
    for (const [x, col] of [[-4.6, PAL.red], [4.6, PAL.red]] as Array<[number, string]>) {
      k.ell('hall', x, 1.9, 2.56, 0.52, 0.62, 0.12, col, { radialSegs: 10, heightSegs: 5 });
      k.star('hall', x, 1.9, 2.68, 0.28, PAL.gold, 0.07);
    }
    // two flag poles at the corners
    k.banner('flag', -5.2, 0.9, 2.4, 5.6, 1.7, 1.0, PAL.red);
    k.banner('flag', 5.2, 0.9, 2.4, 5.6, 1.7, 1.0, PAL.blue);
    // training crates + dummies at the sides
    for (const [x, z, s] of [[-4.8, 3.4, 1.4], [4.8, 3.4, 1.4], [4.2, 2.4, 1.1]] as Array<[number, number, number]>) {
      k.box('yard', x, 0.95 + s / 2, z, s, s, s, PAL.wood, { bevel: 0.05 });
      k.pbox('yard', x, 0.95 + s / 2, z + s * 0.51, s * 0.8, 0.12, 0.05, PAL.woodDark);
    }
    k.cyl('yard', -3.4, 0.9, 3.6, 0.12, 0.1, 1.5, PAL.woodDark, { radialSegments: 6 });
    k.ell('yard', -3.4, 2.5, 3.6, 0.32, 0.32, 0.22, PAL.stone, { radialSegs: 8, heightSegs: 5 });
    k.star('yard', -3.4, 2.5, 3.82, 0.16, PAL.red, 0.05);
    out.push(finalize(k, themeId, 'structure.barracks', 'Barak Pasukan', CONTRACT_TARGET_M['structure.barracks'], flagSway()));
  }

  // structure.main_gate — castle gatehouse with clean >=10m opening
  {
    const k = new MK();
    const outer: Array<[number, number]> = [[-13.8, 0], [13.8, 0], [13.8, 9.4], [-13.8, 9.4]];
    const hole = polyArch(11.6, 5.9, 12);
    k.polyExtrude('gate', outer, 2.8, PAL.stone, { axis: 'z', pos: [0, 0, 0], holes: [hole], roughness: 0.8 });
    // arch trim (outside the opening only, on the +Z edge)
    for (const side of [-1, 1]) {
      k.box('gate', side * 6.15, 2.95, 1.5, 0.6, 5.9, 0.2, PAL.stoneWarm, { bevel: 0.05 });
      // ressed open door panels outside the opening
      k.box('gate', side * 6.4, 2.2, -0.6, 0.9, 4.4, 0.24, PAL.woodDark, { bevel: 0.05, rot: [0, side * 0.35, 0] });
    }
    // arch stone voussoirs around top of opening (outside y>5.9 center)
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * (i / 8);
      const x = Math.cos(a) * 6.05;
      const y = 5.9 - 0.9 + Math.sin(a) * 1.15;
      if (Math.abs(x) < 5.95) k.box('gate', x, y, 1.52, 0.75, 0.42, 0.24, PAL.stoneWarm, { bevel: 0.04, rot: [0, 0, a - Math.PI / 2] });
    }
    // top band + merlons
    k.box('gate', 0, 9.55, 0, 28.0, 0.4, 3.1, PAL.stoneWarm, { bevel: 0.07 });
    k.merlonsX('gate', -13.6, 13.6, 9.75, 0, 2.6, 17, PAL.stoneLight, 1.1, 1.2, PAL.gold);
    // brick bands
    for (let i = 0; i < 4; i++) for (const side of [-1, 1]) k.pbox('gate', side * 9.6, 1.6 + i * 1.7, 1.42, 7.6, 0.09, 0.06, PAL.stoneDark);
    // flanking twin towers (outside opening)
    const tower = (x: number) => {
      k.polyExtrude('tower', polyPolygon(2.35, 10), 12.2, PAL.stoneLight, { axis: 'y', pos: [x, 6.1, 0], roughness: 0.8 });
      k.polyExtrude('tower', polyPolygon(2.65, 10), 1.0, PAL.stoneDark, { axis: 'y', pos: [x, 0.5, 0], roughness: 0.82 });
      k.polyExtrude('tower', polyPolygon(2.7, 10), 0.45, PAL.stoneWarm, { axis: 'y', pos: [x, 12.3, 0], roughness: 0.78 });
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        k.box('tower', x + Math.cos(a) * 2.2, 12.95, Math.sin(a) * 2.2, 0.95, 1.0, 0.95, PAL.cream, { bevel: 0.05 });
      }
      k.cyl('tower', x, 13.4, 0, 2.5, 0.18, 1.8, PAL.red, { radialSegments: 10, roughness: 0.55 });
      k.banner('flag', x, 15.2, 0, 1.6, 1.6, 0.9, PAL.red);
      // star window
      k.ell('tower', x, 8.2, 2.05, 0.85, 0.85, 0.16, PAL.blue, { radialSegs: 10, heightSegs: 5 });
      k.star('tower', x, 8.2, 2.16, 0.55, PAL.gold, 0.1);
      // lower door slit + arrow slits
      k.box('tower', x, 4.0, 2.05, 0.5, 1.5, 0.16, PAL.black, { bevel: 0.03 });
      k.box('tower', x, 1.8, 2.3, 1.0, 2.0, 0.16, PAL.woodDark, { bevel: 0.04 });
    };
    tower(-10.9);
    tower(10.9);
    // gold star crest above arch (y > 6.2, centered)
    k.ell('gate', 0, 7.6, 1.52, 1.0, 1.0, 0.16, PAL.blue, { radialSegs: 12, heightSegs: 6 });
    k.star('gate', 0, 7.6, 1.64, 0.7, PAL.gold, 0.14);
    // banners on wall flanks
    for (const x of [-8.2, 8.2]) {
      k.box('gate', x, 6.2, 1.46, 1.3, 2.3, 0.14, PAL.red, { bevel: 0.05 });
      k.star('gate', x, 6.2, 1.56, 0.4, PAL.gold, 0.08);
    }
    // side wall connections (thin wings outside towers)
    for (const side of [-1, 1]) {
      k.box('gate', side * 13.2, 4.4, 0, 1.2, 8.8, 2.4, PAL.stone, { bevel: 0.08 });
      k.box('gate', side * 13.2, 8.9, 0, 1.3, 0.35, 2.8, PAL.stoneWarm, { bevel: 0.05 });
    }
    out.push(finalize(k, themeId, 'structure.main_gate', 'Gerbang Utama Istana', CONTRACT_TARGET_M['structure.main_gate'], flagSway()));
  }

  return out;
}
