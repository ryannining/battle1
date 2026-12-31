/**
 * Kerajaan Wei — faceted rock props (small, cluster, boulder, slab, spire) with moss patches.
 */
import { WeiKit, WEI, shade, rng, irregPoly, type P, type Vec2, type MatOpts } from './kit.ts';
import { fitAndGround } from '../v4/contract.ts';

function finishRock(k: WeiKit, themeId: string, reg: string, name: string, target: [number, number, number]): P {
  const asset = k.finish(`${themeId}_${reg.replace(/\./g, '_')}`, reg, name, 'prop', 'prop_static', {
    animations: [], customAnimations: [], partParents: {}, bones: {},
  });
  fitAndGround(asset, target);
  return asset;
}

function tex(): MatOpts {
  return { roughness: 0.9, metalness: 0.03, texture: { kind: 'stone', scale: 1.6, strength: 0.55, bump: 0.65 } };
}

/** Stacked irregular prisms for a faceted, tapered monolith. */
function stack(k: WeiKit, part: string, x: number, y0: number, z: number, rx: number, rz: number, h: number, col: string, rand: () => number, sides = 7): void {
  const tiers: Array<[number, number, number]> = [[1.0, 0.0, 0.58], [0.74, 0.52, 0.30], [0.46, 0.76, 0.24]];
  for (const [s, yf, hf] of tiers) {
    const hh = h * hf;
    const pts: Vec2[] = irregPoly(rx * s, rz * s, sides, rand, 0.26, rand() * 2);
    k.polyExtrude(part, pts, hh, shade(col, (rand() - 0.5) * 0.12), {
      axis: 'y', pos: [x, y0 + h * yf + hh / 2, z], ...tex(),
    });
  }
}

function moss(k: WeiKit, part: string, x: number, y: number, z: number, rx: number, rz: number): void {
  k.ell(part, x, y, z, rx, 0.06, rz, WEI.leaf, { radialSegs: 9, heightSegs: 4, roughness: 0.94, opacity: 0.85 });
  k.ell(part, x + rx * 0.4, y - 0.01, z - rz * 0.3, rx * 0.5, 0.05, rz * 0.55, WEI.leafHi, { radialSegs: 8, heightSegs: 4, roughness: 0.94, opacity: 0.8 });
}

export function buildRocks(themeId: string): P[] {
  const out: P[] = [];

  // rock.small [0.8,0.6,0.8]
  {
    const k = new WeiKit(); const rand = rng(3101);
    stack(k, 'rock', 0, 0, 0, 0.42, 0.38, 0.56, WEI.stone, rand, 6);
    stack(k, 'rock', 0.24, 0, -0.18, 0.22, 0.20, 0.28, WEI.stoneLo, rand, 5);
    moss(k, 'rock', -0.06, 0.55, 0.02, 0.20, 0.16);
    out.push(finishRock(k, themeId, 'prop.rock.small', 'Batu Kecil Wei', [0.8, 0.6, 0.8]));
  }

  // rock.cluster [1.2,1.0,1.2]
  {
    const k = new WeiKit(); const rand = rng(3102);
    stack(k, 'rock', -0.2, 0, -0.15, 0.40, 0.36, 0.96, WEI.stone, rand, 7);
    stack(k, 'rock', 0.34, 0, 0.18, 0.34, 0.30, 0.64, WEI.stoneLo, rand, 6);
    stack(k, 'rock', 0.12, 0, -0.4, 0.26, 0.24, 0.38, WEI.stoneHi, rand, 5);
    stack(k, 'rock', -0.42, 0, 0.38, 0.20, 0.22, 0.30, WEI.stone, rand, 5);
    moss(k, 'rock', -0.2, 0.95, -0.15, 0.22, 0.18);
    out.push(finishRock(k, themeId, 'prop.rock.cluster', 'Kelompok Batu Wei', [1.2, 1.0, 1.2]));
  }

  // rock.boulder [1.8,1.6,1.8]
  {
    const k = new WeiKit(); const rand = rng(3103);
    stack(k, 'rock', 0, 0, -0.05, 0.86, 0.80, 1.55, WEI.stone, rand, 8);
    stack(k, 'rock', 0.58, 0, 0.42, 0.40, 0.38, 0.62, WEI.stoneLo, rand, 6);
    stack(k, 'rock', -0.62, 0, 0.28, 0.30, 0.32, 0.42, WEI.stoneHi, rand, 6);
    k.ell('rock', 0.42, 0.20, -0.55, 0.42, 0.24, 0.38, WEI.stoneLo, { ...tex(), radialSegs: 7, heightSegs: 5 });
    moss(k, 'rock', -0.12, 1.53, -0.08, 0.40, 0.32);
    moss(k, 'rock', 0.55, 0.60, 0.42, 0.18, 0.16);
    out.push(finishRock(k, themeId, 'prop.rock.boulder', 'Bongkahan Batu Besar Wei', [1.8, 1.6, 1.8]));
  }

  // rock.slab [1.0,0.5,1.0]
  {
    const k = new WeiKit(); const rand = rng(3104);
    const pts: Vec2[] = irregPoly(0.52, 0.46, 6, rand, 0.16, 0.3);
    k.polyExtrude('rock', pts, 0.34, WEI.stone, { axis: 'y', pos: [0, 0.17, 0], ...tex() });
    const top: Vec2[] = irregPoly(0.36, 0.32, 6, rand, 0.2, 0.7);
    k.polyExtrude('rock', top, 0.14, WEI.stoneHi, { axis: 'y', pos: [0.05, 0.41, -0.04], ...tex() });
    stack(k, 'rock', -0.38, 0, 0.32, 0.18, 0.16, 0.26, WEI.stoneLo, rand, 5);
    moss(k, 'rock', 0.04, 0.48, -0.04, 0.28, 0.22);
    out.push(finishRock(k, themeId, 'prop.rock.slab', 'Lempengan Batu Wei', [1.0, 0.5, 1.0]));
  }

  // rock.spire [0.9,1.5,0.9]
  {
    const k = new WeiKit(); const rand = rng(3105);
    stack(k, 'rock', 0, 0, 0, 0.40, 0.36, 1.46, WEI.stone, rand, 6);
    stack(k, 'rock', 0.26, 0, 0.18, 0.20, 0.18, 0.46, WEI.stoneLo, rand, 5);
    stack(k, 'rock', -0.22, 0, -0.2, 0.18, 0.20, 0.32, WEI.stoneHi, rand, 5);
    moss(k, 'rock', 0.02, 0.72, -0.02, 0.15, 0.12);
    out.push(finishRock(k, themeId, 'prop.rock.spire', 'Batu Menjulang Wei', [0.9, 1.5, 0.9]));
  }

  return out;
}
