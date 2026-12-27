/**
 * Kerajaan Namek — flora, batu, fauna, dan FX (24 aset).
 */
import { NamekKit, C, type P } from './kit';
import { fitAndGround } from '../v4/contract';
import { shade, rng, mixHex } from '../v4/kit';

type V3 = [number, number, number];

function kf(t: number, rootPos: V3, parts: Record<string, V3>) {
  return { t, rootPos, parts };
}

function idleAnim(entries: Array<{ part: string; amp: V3 }>): P[] {
  const zero: Record<string, V3> = {};
  const pos: Record<string, V3> = {};
  const neg: Record<string, V3> = {};
  for (const e of entries) {
    zero[e.part] = [0, 0, 0];
    pos[e.part] = e.amp;
    neg[e.part] = [-e.amp[0], -e.amp[1], -e.amp[2]];
  }
  return [
    {
      id: 'idle', duration: 3.2, loop: true, frames: 4,
      keyframes: [
        kf(0.0, [0, 0, 0], zero),
        kf(0.33, [0, 0, 0], pos),
        kf(0.67, [0, 0, 0], neg),
        kf(1.0, [0, 0, 0], zero),
      ],
    },
  ];
}

// ---------------------------------------------------------------------------
// Flora builders
// ---------------------------------------------------------------------------
interface TreeSpot { x: number; z: number; h: number; s: number; tint: number }

function leafClump(k: NamekKit, part: string, x: number, y: number, z: number, rx: number, ry: number, rz: number, base: string, tint: number): void {
  const col = mixHex(base, '#1f6f7a', (tint % 3) * 0.14);
  k.ell(part, x, y, z, rx, ry, rz, col, { topColor: mixHex(col, C.tealHi, 0.30), botColor: mixHex(col, '#163a3a', 0.45), roughness: 0.85, radialSegs: 9, heightSegs: 6 });
  k.ell(part, x + rx * 0.42, y + ry * 0.28, z + rz * 0.22, rx * 0.62, ry * 0.58, rz * 0.62, mixHex(col, C.tealHi, 0.18), { topColor: mixHex(col, C.tealHi, 0.42), botColor: mixHex(col, '#1c4a45', 0.4), roughness: 0.85, radialSegs: 8, heightSegs: 5 });
  k.ell(part, x - rx * 0.38, y - ry * 0.16, z - rz * 0.18, rx * 0.58, ry * 0.52, rz * 0.58, mixHex(col, '#173e3e', 0.22), { topColor: col, botColor: '#143434', roughness: 0.86, radialSegs: 8, heightSegs: 5 });
}

function buildFlora(id: string, registryId: string, name: string, kind: 'pine' | 'ajisa' | 'broad' | 'dry' | 'willow' | 'stalks', target: [number, number, number]): P {
  const k = new NamekKit();
  const spots: TreeSpot[] = kind === 'stalks'
    ? [{ x: -1.6, z: -1.4, h: 5.6, s: 1.0, tint: 0 }, { x: -0.5, z: 1.5, h: 6.4, s: 1.05, tint: 1 }, { x: 0.9, z: -0.9, h: 5.0, s: 0.92, tint: 2 }, { x: 1.7, z: 1.2, h: 6.0, s: 0.98, tint: 0 }, { x: 0.2, z: 0.2, h: 4.4, s: 0.85, tint: 1 }, { x: -1.7, z: 0.6, h: 4.8, s: 0.9, tint: 2 }]
    : [{ x: -1.45, z: -1.05, h: 5.3, s: 1.0, tint: 0 }, { x: 1.35, z: -0.75, h: 4.4, s: 0.86, tint: 1 }, { x: -0.15, z: 1.35, h: 4.0, s: 0.8, tint: 2 }, { x: 1.55, z: 1.35, h: 3.1, s: 0.66, tint: 1 }];

  spots.forEach((sp, idx) => {
    const n = idx + 1;
    const trunkPart = `trunk${n}`;
    const canopyPart = `canopy${n}`;
    const bark = kind === 'dry' ? '#6b5a48' : '#5a4a3e';
    const barkHi = kind === 'dry' ? '#8d7a64' : '#7c6653';
    const leafBase = kind === 'pine' ? '#2f7f6a' : kind === 'broad' || kind === 'willow' ? '#2e8c66' : '#359a74';

    if (kind === 'pine') {
      // tall trunk with tiered conical foliage
      k.cylBetween(trunkPart, sp.x, 0, sp.z, sp.x, sp.h * 0.86, sp.z, 0.24 * sp.s, 0.11 * sp.s, bark, { radialSegments: 8, topColor: barkHi, botColor: '#3a2f26' });
      k.cylBetween(trunkPart, sp.x, 0, sp.z, sp.x, 0.35, sp.z, 0.36 * sp.s, 0.26 * sp.s, bark, { radialSegments: 8 });
      for (let t = 0; t < 5; t++) {
        const f = t / 4;
        const yy = sp.h * (0.34 + f * 0.62);
        const r = (1.45 - f * 0.98) * sp.s;
        k.cylBetween(canopyPart, sp.x, yy - 0.5, sp.z, sp.x, yy + 1.0, sp.z, r, r * 0.16, mixHex(leafBase, '#1c5a56', f * 0.6), { radialSegments: 8, topColor: mixHex(leafBase, C.tealHi, 0.28 - f * 0.1), botColor: mixHex(leafBase, '#12383a', 0.45), roughness: 0.85 });
        // dark lower fringe
        k.cylBetween(canopyPart, sp.x, yy - 0.58, sp.z, sp.x, yy - 0.42, sp.z, r * 1.06, r * 0.92, mixHex(leafBase, '#103333', 0.45), { radialSegments: 8 });
      }
      k.ell(canopyPart, sp.x, sp.h * 0.98, sp.z, 0.22 * sp.s, 0.36 * sp.s, 0.22 * sp.s, mixHex(leafBase, C.tealHi, 0.35), { radialSegs: 8, heightSegs: 5 });
    } else if (kind === 'stalks') {
      // Namekian bamboo/reeds: segmented curved stalks with plume
      const segs = 5;
      let px = sp.x, py = 0, pz = sp.z;
      for (let s = 0; s < segs; s++) {
        const t = s / segs;
        const nx = sp.x + Math.sin(idx * 1.7 + s * 0.9) * 0.28 * sp.s * t;
        const nz = sp.z + Math.cos(idx * 1.3 + s * 0.8) * 0.24 * sp.s * t;
        const ny = py + (sp.h * 0.84) / segs;
        const col = s % 2 === 0 ? '#3f9c58' : '#5bb86c';
        k.cylBetween(trunkPart, px, py, pz, nx, ny, nz, 0.15 * sp.s * (1 - t * 0.3), 0.12 * sp.s * (1 - t * 0.3), col, { radialSegments: 7, topColor: mixHex(col, C.tealHi, 0.22), botColor: mixHex(col, '#1c4a30', 0.35) });
        k.torus(trunkPart, nx, ny, nz, 0.135 * sp.s * (1 - t * 0.3), 0.035 * sp.s, '#1e4d32', { roughness: 0.8 });
        px = nx; py = ny; pz = nz;
      }
      // splayed plume leaves
      for (let l = 0; l < 5; l++) {
        const a = (l / 5) * Math.PI * 2 + idx;
        k.cylBetween(canopyPart, px, py, pz, px + Math.cos(a) * 0.85 * sp.s, py + 0.5 + (l % 2) * 0.35, pz + Math.sin(a) * 0.85 * sp.s, 0.13 * sp.s, 0.02, l % 2 ? '#4fbf8a' : '#39a67c', { radialSegments: 5, topColor: C.tealHi, botColor: '#1c5a50', roughness: 0.85 });
        k.ell(canopyPart, px + Math.cos(a) * 0.88 * sp.s, py + 0.56 + (l % 2) * 0.35, pz + Math.sin(a) * 0.88 * sp.s, 0.14 * sp.s, 0.08 * sp.s, 0.22 * sp.s, '#5fd0a0', { rot: [0, -a, 0.3], radialSegs: 6, heightSegs: 4, roughness: 0.82 });
      }
      k.ell(canopyPart, px, py + 0.25, pz, 0.18 * sp.s, 0.34 * sp.s, 0.18 * sp.s, '#7fe0b6', { radialSegs: 8, heightSegs: 5 });
    } else if (kind === 'dry') {
      // gnarled dead tree with forked twigs
      k.cylBetween(trunkPart, sp.x, 0, sp.z, sp.x + 0.12 * sp.s, sp.h * 0.45, sp.z - 0.08 * sp.s, 0.28 * sp.s, 0.16 * sp.s, bark, { radialSegments: 8, topColor: barkHi, botColor: '#3c3228' });
      k.cylBetween(trunkPart, sp.x + 0.12 * sp.s, sp.h * 0.45, sp.z - 0.08 * sp.s, sp.x - 0.1 * sp.s, sp.h * 0.74, sp.z + 0.06 * sp.s, 0.16 * sp.s, 0.09 * sp.s, bark, { radialSegments: 7 });
      const branches: Array<[number, number, number, number, number, number]> = [
        [sp.x + 0.1 * sp.s, sp.h * 0.42, sp.z - 0.06 * sp.s, sp.x + 1.15 * sp.s, sp.h * 0.68, sp.z + 0.35 * sp.s],
        [sp.x + 0.1 * sp.s, sp.h * 0.46, sp.z - 0.06 * sp.s, sp.x - 1.05 * sp.s, sp.h * 0.72, sp.z - 0.42 * sp.s],
        [sp.x - 0.05 * sp.s, sp.h * 0.62, sp.z, sp.x + 0.6 * sp.s, sp.h * 0.92, sp.z - 0.55 * sp.s],
        [sp.x, sp.h * 0.6, sp.z, sp.x - 0.5 * sp.s, sp.h * 0.95, sp.z + 0.5 * sp.s],
      ];
      for (const [x0, y0, z0, x1, y1, z1] of branches) {
        k.cylBetween(canopyPart, x0, y0, z0, x1, y1, z1, 0.11 * sp.s, 0.045 * sp.s, bark, { radialSegments: 6, topColor: barkHi, botColor: '#3a2f26' });
        const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
        for (const sgn of [-1, 1]) {
          k.cylBetween(canopyPart, x1, y1, z1, x1 + dx * 0.35 * sgn + 0.18, y1 + Math.abs(dy) * 0.38, z1 + dz * 0.3, 0.04 * sp.s, 0.012, barkHi, { radialSegments: 5 });
        }
      }
      // sparse dry purple leaves
      for (let l = 0; l < 4; l++) {
        const a = (l / 4) * Math.PI * 2;
        k.ell(canopyPart, sp.x + Math.cos(a) * 0.95 * sp.s, sp.h * 0.82 + (l % 2) * 0.3, sp.z + Math.sin(a) * 0.85 * sp.s, 0.28 * sp.s, 0.10 * sp.s, 0.38 * sp.s, l % 2 ? '#8a5a9a' : '#a06a5a', { rot: [0.3, a, 0.2], radialSegs: 6, heightSegs: 4, roughness: 0.85 });
      }
    } else {
      // leafy Namek tree: ajisa (round blue-green), broad (wide layered), willow (drooping)
      const bend = kind === 'willow' ? 0.4 : 0.15;
      k.cylBetween(trunkPart, sp.x, 0, sp.z, sp.x + bend * sp.s * 0.4, sp.h * 0.5, sp.z - bend * sp.s * 0.2, 0.30 * sp.s, 0.20 * sp.s, bark, { radialSegments: 8, topColor: barkHi, botColor: '#3a2f26' });
      k.cylBetween(trunkPart, sp.x + bend * sp.s * 0.4, sp.h * 0.5, sp.z - bend * sp.s * 0.2, sp.x - bend * sp.s * 0.2, sp.h * 0.72, sp.z + 0.05, 0.20 * sp.s, 0.12 * sp.s, bark, { radialSegments: 7, topColor: barkHi, botColor: '#3a2f26' });
      const cx = sp.x - bend * sp.s * 0.1;
      const cy = sp.h * 0.78;
      const cz = sp.z;
      if (kind === 'broad') {
        // flattened layered foliage pads
        for (let l = 0; l < 5; l++) {
          const a = (l / 5) * Math.PI * 2 + idx * 0.7;
          const rr = 0.85 * sp.s;
          leafClump(k, canopyPart, cx + Math.cos(a) * rr, cy - 0.15 + (l % 2) * 0.35, cz + Math.sin(a) * rr * 0.85, 1.05 * sp.s, 0.50 * sp.s, 1.05 * sp.s, leafBase, sp.tint + l);
        }
        leafClump(k, canopyPart, cx, cy + 0.55, cz, 1.35 * sp.s, 0.62 * sp.s, 1.3 * sp.s, leafBase, sp.tint);
        // exposed branch arms
        for (let b = 0; b < 3; b++) {
          const a = (b / 3) * Math.PI * 2 + idx;
          k.cylBetween(canopyPart, cx, cy - 0.6, cz, cx + Math.cos(a) * 1.15 * sp.s, cy - 0.2, cz + Math.sin(a) * 1.1 * sp.s, 0.10 * sp.s, 0.04 * sp.s, bark, { radialSegments: 6 });
        }
      } else if (kind === 'willow') {
        leafClump(k, canopyPart, cx, cy + 0.25, cz, 1.35 * sp.s, 0.85 * sp.s, 1.35 * sp.s, leafBase, sp.tint);
        for (let l = 0; l < 6; l++) {
          const a = (l / 6) * Math.PI * 2 + idx * 0.5;
          const rx = cx + Math.cos(a) * 1.2 * sp.s;
          const rz = cz + Math.sin(a) * 1.15 * sp.s;
          // hanging vine strands
          for (let v = 0; v < 3; v++) {
            const vx = rx + (v - 1) * 0.26 * sp.s;
            k.cylBetween(canopyPart, vx, cy + 0.15, rz, vx + Math.sin(a) * 0.15, cy - 1.35 - v * 0.2, rz + Math.cos(a) * 0.12, 0.075 * sp.s, 0.035 * sp.s, mixHex(leafBase, C.tealHi, 0.15 + v * 0.08), { radialSegments: 5, topColor: mixHex(leafBase, C.tealHi, 0.3), botColor: '#17484a', roughness: 0.85 });
            k.ell(canopyPart, vx + Math.sin(a) * 0.15, cy - 1.42 - v * 0.2, rz + Math.cos(a) * 0.12, 0.09 * sp.s, 0.16 * sp.s, 0.09 * sp.s, '#4fbf9a', { radialSegs: 6, heightSegs: 4, roughness: 0.82 });
          }
        }
      } else {
        // ajisa: big round blue-green crown in 3-4 clumps
        leafClump(k, canopyPart, cx, cy + 0.25, cz, 1.55 * sp.s, 1.35 * sp.s, 1.5 * sp.s, leafBase, sp.tint);
        leafClump(k, canopyPart, cx + 0.9 * sp.s, cy - 0.25, cz + 0.45 * sp.s, 0.95 * sp.s, 0.85 * sp.s, 0.95 * sp.s, leafBase, sp.tint + 1);
        leafClump(k, canopyPart, cx - 0.85 * sp.s, cy - 0.15, cz - 0.35 * sp.s, 0.95 * sp.s, 0.85 * sp.s, 0.95 * sp.s, leafBase, sp.tint + 2);
        leafClump(k, canopyPart, cx + 0.1 * sp.s, cy + 0.85, cz - 0.6 * sp.s, 0.85 * sp.s, 0.72 * sp.s, 0.85 * sp.s, leafBase, sp.tint);
      }
    }
  });

  const partParents: Record<string, string | null> = {};
  const sway: Array<{ part: string; amp: V3 }> = [];
  spots.forEach((sp, idx) => {
    const n = idx + 1;
    partParents[`trunk${n}`] = null;
    partParents[`canopy${n}`] = `trunk${n}`;
    sway.push({ part: `canopy${n}`, amp: [0.035, 0.02 * (idx % 2 ? -1 : 1), 0.025] });
  });

  const asset = k.finish(id, registryId, name, 'prop', 'vegetation', {
    combatKind: 'unarmed',
    partParents,
    customAnimations: idleAnim(sway),
    animations: [],
  });
  fitAndGround(asset, target);
  return asset;
}

export function buildNature(): Record<string, P> {
  const out: Record<string, P> = {};

  // ---------- FLORA (6 groves) ----------
  out['prop.flora.tall'] = buildFlora('namek_prop_flora_tall', 'prop.flora.tall', 'Pohon Pinus Namek (Kerajaan Namek)', 'pine', [5.6, 6.8, 5.6]);
  out['prop.flora.bloom'] = buildFlora('namek_prop_flora_bloom', 'prop.flora.bloom', 'Pohon Ajisa (Kerajaan Namek)', 'ajisa', [5.6, 6.8, 5.6]);
  out['prop.flora.canopy'] = buildFlora('namek_prop_flora_canopy', 'prop.flora.canopy', 'Pohon Kanopi (Kerajaan Namek)', 'broad', [5.6, 6.8, 5.6]);
  out['prop.flora.dry'] = buildFlora('namek_prop_flora_dry', 'prop.flora.dry', 'Pohon Kering (Kerajaan Namek)', 'dry', [5.6, 6.0, 5.6]);
  out['prop.flora.spreading'] = buildFlora('namek_prop_flora_spreading', 'prop.flora.spreading', 'Pohon Menyebar (Kerajaan Namek)', 'willow', [5.6, 6.8, 5.6]);
  out['prop.flora.stalks'] = buildFlora('namek_prop_flora_stalks', 'prop.flora.stalks', 'Rumpun Batang Namek (Kerajaan Namek)', 'stalks', [4.8, 6.4, 4.8]);

  // ---------- GRASS ----------
  {
    const k = new NamekKit();
    const r = rng(101);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + r() * 0.5;
      const rad = 0.10 + r() * 0.20;
      const h = 0.36 + r() * 0.34;
      const col = mixHex('#3f9c6a', C.tealHi, r() * 0.35);
      k.cylBetween('tuft', Math.cos(a) * rad * 0.4, 0, Math.sin(a) * rad * 0.4, Math.cos(a) * rad * 1.6, h, Math.sin(a) * rad * 1.6, 0.07, 0.012, col, { radialSegments: 5, topColor: col, botColor: '#1c4a3a', roughness: 0.85 });
    }
    k.ell('tuft', 0, 0.06, 0, 0.30, 0.08, 0.30, '#3f6a4a', { radialSegs: 8, heightSegs: 4, roughness: 0.9 });
    const asset = k.finish('namek_prop_grass_tuft', 'prop.grass.tuft', 'Semak Kecil (Kerajaan Namek)', 'prop', 'vegetation', {
      combatKind: 'unarmed',
      partParents: { tuft: null },
      bones: { tuft: { parent: null, pivot: [0, 0, 0] } },
      customAnimations: idleAnim([{ part: 'tuft', amp: [0.03, 0, 0.04] }]),
      animations: [],
    });
    fitAndGround(asset, [0.8, 0.7, 0.8]);
    out['prop.grass.tuft'] = asset;
  }
  {
    const k = new NamekKit();
    const r = rng(202);
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2 + r() * 0.4;
      const rad = 0.12 + r() * 0.22;
      const h = 0.62 + r() * 0.42;
      const col = mixHex('#35946a', C.tealHi, r() * 0.4);
      k.cylBetween('tuft', Math.cos(a) * rad * 0.4, 0, Math.sin(a) * rad * 0.4, Math.cos(a) * rad * 1.5, h, Math.sin(a) * rad * 1.5, 0.085, 0.012, col, { radialSegments: 5, topColor: mixHex(col, C.tealHi, 0.3), botColor: '#173f36', roughness: 0.85 });
      if (i % 3 === 0) k.ell('tuft', Math.cos(a) * rad * 1.5, h + 0.04, Math.sin(a) * rad * 1.5, 0.05, 0.10, 0.05, C.purple, { radialSegs: 5, heightSegs: 4 });
    }
    const asset = k.finish('namek_prop_grass_tall', 'prop.grass.tall', 'Semak Tinggi (Kerajaan Namek)', 'prop', 'vegetation', {
      combatKind: 'unarmed',
      partParents: { tuft: null },
      bones: { tuft: { parent: null, pivot: [0, 0, 0] } },
      customAnimations: idleAnim([{ part: 'tuft', amp: [0.045, 0, 0.05] }]),
      animations: [],
    });
    fitAndGround(asset, [0.8, 1.0, 0.8]);
    out['prop.grass.tall'] = asset;
  }

  // ---------- ROCKS ----------
  const rockCol = '#718a86';
  const rockHi = '#9db5ae';
  const rockLo = '#3f514f';
  const buildRock = (id: string, registryId: string, name: string, target: [number, number, number], seed: number, blocks: Array<[number, number, number, number, number, number, number]>) => {
    const k = new NamekKit();
    for (const [x, y, z, rx, ry, rz, rot] of blocks) {
      k.ell('rock', x, y, z, rx, ry, rz, rockCol, { topColor: rockHi, botColor: rockLo, roughness: 0.92, metalness: 0.02, rot: [0, rot, 0], radialSegs: 7, heightSegs: 5 });
      // faceted chunk
      k.box('rock', x + rx * 0.25, y + ry * 0.2, z + rz * 0.15, rx * 0.9, ry * 0.7, rz * 0.9, shade(rockCol, 0.08), { bevel: 0.06, rot: [0.25, rot + 0.4, 0.2], roughness: 0.94 });
      // teal moss patch
      k.ell('rock', x - rx * 0.25, y + ry * 0.55, z - rz * 0.1, rx * 0.5, ry * 0.18, rz * 0.5, '#3f9c7c', { topColor: '#6fd1ac', botColor: '#236157', roughness: 0.9, radialSegs: 7, heightSegs: 4 });
    }
    const asset = k.finish(id, registryId, name, 'prop', 'prop_static', {
      combatKind: 'unarmed',
      partParents: { rock: null },
      bones: { rock: { parent: null, pivot: [0, 0, 0] } },
      customAnimations: idleAnim([{ part: 'rock', amp: [0, 0, 0] }]),
      animations: [],
    });
    fitAndGround(asset, target);
    return asset;
  };
  out['prop.rock.small'] = buildRock('namek_prop_rock_small', 'prop.rock.small', 'Batu Kecil (Kerajaan Namek)', [0.8, 0.6, 0.8], 1, [[0, 0.25, 0, 0.42, 0.33, 0.40, 0.3]]);
  out['prop.rock.cluster'] = buildRock('namek_prop_rock_cluster', 'prop.rock.cluster', 'Gugusan Batu (Kerajaan Namek)', [1.2, 1.0, 1.2], 2, [
    [-0.18, 0.36, 0.05, 0.42, 0.46, 0.40, 0.2], [0.38, 0.24, 0.22, 0.34, 0.30, 0.36, 0.9], [0.10, 0.22, -0.34, 0.30, 0.26, 0.28, 1.4],
  ]);
  out['prop.rock.boulder'] = buildRock('namek_prop_rock_boulder', 'prop.rock.boulder', 'Batu Besar (Kerajaan Namek)', [1.8, 1.6, 1.8], 3, [
    [0, 0.62, 0, 0.82, 0.72, 0.78, 0.35], [-0.55, 0.30, 0.38, 0.42, 0.36, 0.44, 1.1], [0.52, 0.28, -0.32, 0.40, 0.32, 0.42, 0.7],
  ]);

  // ---------- FAUNA ----------
  // fauna.ambient_ground — Namekian frog (approx 1.0 x 1.0 x 1.4)
  {
    const k = new NamekKit();
    const g = '#4fb36a', gh = '#82dc94', gl = '#2c7048';
    k.ell('body', 0, 0.50, -0.05, 0.42, 0.34, 0.58, g, { topColor: gh, botColor: gl, radialSegs: 12, heightSegs: 8 });
    k.ell('body', 0, 0.42, 0.42, 0.34, 0.26, 0.34, g, { topColor: gh, botColor: gl, radialSegs: 10, heightSegs: 6 });
    k.ell('body', 0, 0.36, 0.48, 0.30, 0.16, 0.26, '#e8e2c8', { topColor: '#f7f2dd', botColor: '#b8b096', radialSegs: 8, heightSegs: 5 });
    // eye bumps + eyes + antennae
    for (const sx of [-1, 1]) {
      k.ell('body', sx * 0.20, 0.78, 0.36, 0.17, 0.16, 0.17, g, { topColor: gh, botColor: gl, radialSegs: 8, heightSegs: 5 });
      k.ell('body', sx * 0.21, 0.82, 0.47, 0.11, 0.11, 0.08, C.white, { radialSegs: 8, heightSegs: 5 });
      k.ell('body', sx * 0.21, 0.82, 0.54, 0.055, 0.075, 0.04, '#11151a', { radialSegs: 6, heightSegs: 4 });
      k.cylBetween('body', sx * 0.14, 0.90, 0.32, sx * 0.24, 1.12, 0.22, 0.035, 0.02, gh, { radialSegments: 5 });
      k.ell('body', sx * 0.24, 1.13, 0.22, 0.045, 0.045, 0.045, C.teal, { emissive: true, emissiveIntensity: 1.3, radialSegs: 6, heightSegs: 4 });
    }
    // mouth line + nostrils
    k.pbox('body', 0, 0.44, 0.72, 0.30, 0.035, 0.08, gl);
    for (const sx of [-1, 1]) k.ell('body', sx * 0.07, 0.53, 0.72, 0.025, 0.02, 0.02, gl, { radialSegs: 5, heightSegs: 3 });
    // back spots
    for (const [x, y, z, r] of [[-0.2, 0.82, -0.2, 0.10], [0.22, 0.80, -0.32, 0.09], [0.05, 0.83, -0.5, 0.08]] as Array<[number, number, number, number]>) {
      k.ell('body', x, y, z, r, 0.04, r, '#2f8f6a', { radialSegs: 7, heightSegs: 4 });
    }
    // legs: front short, back big folded
    const legDefs: Array<[string, number, number, number, number, number]> = [
      ['legFL', 0.36, 0.36, 0.30, 0.42, 0.30],
      ['legFR', -0.36, 0.36, 0.30, -0.42, 0.30],
      ['legBL', 0.52, 0.42, -0.48, 0.68, -0.30],
      ['legBR', -0.52, 0.42, -0.48, -0.68, -0.30],
    ];
    for (const [name, x0, y0, z0, x1, z1] of legDefs) {
      k.cylBetween(name, x0, y0, z0, x1, 0.16, z1, 0.14, 0.10, g, { radialSegments: 8, topColor: gh, botColor: gl });
      k.cylBetween(name, x1, 0.16, z1, x1 * 1.04, 0.07, z1 + 0.24, 0.09, 0.075, gl, { radialSegments: 8 });
      for (const t of [-1, 0, 1]) k.ell(name, x1 * 1.04 + t * 0.09, 0.045, z1 + 0.36, 0.055, 0.045, 0.12, g, { radialSegs: 6, heightSegs: 4 });
    }
    // tail stub
    k.ell('tail', 0, 0.36, -0.66, 0.14, 0.10, 0.20, gl, { radialSegs: 8, heightSegs: 5 });
    const parts: Record<string, V3> = {
      body: [0, 0, 0], legFL: [0, 0, 0], legFR: [0, 0, 0], legBL: [0, 0, 0], legBR: [0, 0, 0], tail: [0, 0, 0],
    };
    const asset = k.finish('namek_fauna_ambient_ground', 'fauna.ambient_ground', 'Katak Namek (Kerajaan Namek)', 'prop', 'quadruped', {
      combatKind: 'unarmed',
      partParents: { body: null, legFL: 'body', legFR: 'body', legBL: 'body', legBR: 'body', tail: 'body' },
      bones: {
        body: { parent: null, pivot: [0, 0.5, 0] }, legFL: { parent: 'body', pivot: [0.36, 0.36, 0.30] }, legFR: { parent: 'body', pivot: [-0.36, 0.36, 0.30] },
        legBL: { parent: 'body', pivot: [0.52, 0.42, -0.48] }, legBR: { parent: 'body', pivot: [-0.52, 0.42, -0.48] }, tail: { parent: 'body', pivot: [0, 0.36, -0.6] },
      },
      customAnimations: [
        {
          id: 'rest', duration: 2.0, loop: true, frames: 4,
          keyframes: [
            kf(0.0, [0, 0, 0], parts),
            kf(0.33, [0, 0.01, 0], { ...parts, body: [0.03, 0, 0], tail: [0, 0.12, 0] }),
            kf(0.67, [0, 0.0, 0], { ...parts, body: [-0.02, 0, 0], tail: [0, -0.12, 0] }),
            kf(1.0, [0, 0, 0], parts),
          ],
        },
        {
          id: 'move', duration: 0.8, loop: true, frames: 4,
          keyframes: [
            kf(0.0, [0, 0, 0], { body: [0.05, 0, 0], legFL: [-0.35, 0, 0], legBR: [-0.30, 0, 0], legFR: [0.30, 0, 0], legBL: [0.35, 0, 0], tail: [0.1, 0, 0] }),
            kf(0.33, [0, 0.34, 0.16], { body: [-0.16, 0, 0], legFL: [0.45, 0, 0], legFR: [0.45, 0, 0], legBL: [0.62, 0, 0], legBR: [0.62, 0, 0], tail: [-0.25, 0, 0] }),
            kf(0.67, [0, 0.12, 0.06], { body: [0.10, 0, 0], legFL: [0.30, 0, 0], legBR: [0.35, 0, 0], legFR: [-0.35, 0, 0], legBL: [-0.30, 0, 0], tail: [0.15, 0, 0] }),
            kf(1.0, [0, 0.30, 0.14], { body: [-0.12, 0, 0], legFL: [-0.10, 0, 0], legFR: [-0.10, 0, 0], legBL: [0.4, 0, 0], legBR: [0.4, 0, 0], tail: [-0.1, 0, 0] }),
          ],
        },
      ],
      animations: [],
    });
    fitAndGround(asset, [1.0, 1.0, 1.4]);
    out['fauna.ambient_ground'] = asset;
  }

  // fauna.critter_small — Namek lizard (1.0 x 0.6 x 1.4), reptile
  {
    const k = new NamekKit();
    const g = '#5aa85c', gh = '#8ad47e', gl = '#33683f';
    k.ell('body', 0, 0.30, 0.0, 0.22, 0.18, 0.48, g, { topColor: gh, botColor: gl, radialSegs: 10, heightSegs: 6 });
    k.ell('body', 0, 0.32, 0.55, 0.17, 0.15, 0.22, g, { topColor: gh, botColor: gl, radialSegs: 9, heightSegs: 5 });
    k.ell('body', 0, 0.26, 0.72, 0.11, 0.08, 0.12, gl, { radialSegs: 7, heightSegs: 4 });
    for (const sx of [-1, 1]) {
      k.ell('body', sx * 0.12, 0.42, 0.62, 0.065, 0.07, 0.07, C.white, { radialSegs: 7, heightSegs: 4 });
      k.ell('body', sx * 0.125, 0.425, 0.685, 0.035, 0.045, 0.025, '#11151a', { radialSegs: 5, heightSegs: 3 });
      k.cylBetween('body', sx * 0.08, 0.44, 0.52, sx * 0.16, 0.60, 0.42, 0.028, 0.015, gh, { radialSegments: 5 });
    }
    // back spines (purple/teal)
    for (let i = 0; i < 5; i++) {
      k.cylBetween('body', 0, 0.45 - Math.abs(i - 2) * 0.015, 0.30 - i * 0.20, 0, 0.58 - Math.abs(i - 2) * 0.03, 0.36 - i * 0.20, 0.05, 0.012, i % 2 ? C.purple : C.teal, { radialSegments: 4 });
    }
    // legs
    const legs: Array<[string, number, number]> = [['legFL', 0.24, 0.26], ['legFR', -0.24, 0.26], ['legBL', 0.24, -0.26], ['legBR', -0.24, -0.26]];
    for (const [name, sx, sz] of legs) {
      k.cylBetween(name, sx * 0.7, 0.28, sz, sx * 1.35, 0.10, sz + 0.08, 0.065, 0.045, g, { radialSegments: 7, topColor: gh, botColor: gl });
      k.cylBetween(name, sx * 1.35, 0.10, sz + 0.08, sx * 1.35, 0.03, sz + 0.20, 0.045, 0.035, gl, { radialSegments: 6 });
    }
    // long tail
    k.cylBetween('tail', 0, 0.28, -0.42, 0.08, 0.22, -0.72, 0.13, 0.085, g, { radialSegments: 8, topColor: gh, botColor: gl });
    k.cylBetween('tail', 0.08, 0.22, -0.72, -0.12, 0.16, -1.02, 0.085, 0.03, gl, { radialSegments: 7 });
    const parts: Record<string, V3> = { body: [0, 0, 0], legFL: [0, 0, 0], legFR: [0, 0, 0], legBL: [0, 0, 0], legBR: [0, 0, 0], tail: [0, 0, 0] };
    const asset = k.finish('namek_fauna_critter_small', 'fauna.critter_small', 'Kadal Namek (Kerajaan Namek)', 'prop', 'reptile', {
      combatKind: 'unarmed',
      partParents: { body: null, legFL: 'body', legFR: 'body', legBL: 'body', legBR: 'body', tail: 'body' },
      bones: {
        body: { parent: null, pivot: [0, 0.3, 0] }, legFL: { parent: 'body', pivot: [0.17, 0.28, 0.26] }, legFR: { parent: 'body', pivot: [-0.17, 0.28, 0.26] },
        legBL: { parent: 'body', pivot: [0.17, 0.28, -0.26] }, legBR: { parent: 'body', pivot: [-0.17, 0.28, -0.26] }, tail: { parent: 'body', pivot: [0, 0.28, -0.42] },
      },
      customAnimations: [
        {
          id: 'rest', duration: 2.2, loop: true, frames: 4,
          keyframes: [
            kf(0.0, [0, 0, 0], parts),
            kf(0.33, [0, 0.005, 0], { ...parts, body: [0.02, 0, 0], tail: [0, 0.25, 0] }),
            kf(0.67, [0, 0, 0], { ...parts, body: [-0.015, 0, 0], tail: [0, -0.25, 0] }),
            kf(1.0, [0, 0, 0], parts),
          ],
        },
        {
          id: 'move', duration: 0.55, loop: true, frames: 4,
          keyframes: [
            kf(0.0, [0, 0.01, 0], { body: [0.04, 0.14, 0], legFL: [-0.45, 0, 0], legBR: [-0.40, 0, 0], legFR: [0.40, 0, 0], legBL: [0.45, 0, 0], tail: [0.1, 0.35, 0] }),
            kf(0.33, [0, 0.03, 0], { body: [0.02, 0, 0], legFL: [-0.05, 0, 0], legFR: [-0.05, 0, 0], legBL: [0.10, 0, 0], legBR: [0.10, 0, 0], tail: [0, 0, 0] }),
            kf(0.67, [0, 0.01, 0], { body: [0.04, -0.14, 0], legFL: [0.40, 0, 0], legFR: [-0.40, 0, 0], legBL: [-0.45, 0, 0], legBR: [0.45, 0, 0], tail: [0.1, -0.35, 0] }),
            kf(1.0, [0, 0.03, 0], { body: [0.02, 0, 0], legFL: [0.10, 0, 0], legFR: [0.10, 0, 0], legBL: [-0.05, 0, 0], legBR: [-0.05, 0, 0], tail: [0, 0, 0] }),
          ],
        },
      ],
      animations: [],
    });
    fitAndGround(asset, [1.0, 0.6, 1.4]);
    out['fauna.critter_small'] = asset;
  }

  // fauna.herbivore_med — Namekian long-necked grazer (1.0 x 1.6 x 1.4), quadruped
  {
    const k = new NamekKit();
    const g = '#4c9c78', gh = '#7fd2a8', gl = '#2a5f4c';
    k.ell('body', 0, 0.92, -0.10, 0.26, 0.28, 0.50, g, { topColor: gh, botColor: gl, radialSegs: 12, heightSegs: 8 });
    k.ell('body', 0, 0.82, 0.02, 0.22, 0.18, 0.42, '#e8e2c8', { topColor: '#f7f2dd', botColor: '#b8b096', radialSegs: 9, heightSegs: 5 });
    // back stripes + small crest
    for (let i = 0; i < 3; i++) k.ell('body', 0, 1.18, -0.35 + i * 0.24, 0.12, 0.06, 0.10, C.purple, { radialSegs: 6, heightSegs: 4 });
    // long neck
    k.cylBetween('neck', 0, 1.06, 0.26, 0, 1.48, 0.50, 0.15, 0.10, g, { radialSegments: 9, topColor: gh, botColor: gl });
    k.cylBetween('neck', 0, 1.2, 0.34, 0, 1.44, 0.48, 0.14, 0.11, '#e8e2c8', { radialSegments: 9 });
    // head
    k.ell('head', 0, 1.52, 0.60, 0.12, 0.11, 0.20, g, { topColor: gh, botColor: gl, radialSegs: 10, heightSegs: 6 });
    k.ell('head', 0, 1.48, 0.76, 0.08, 0.07, 0.10, gl, { radialSegs: 8, heightSegs: 5 });
    for (const sx of [-1, 1]) {
      k.ell('head', sx * 0.085, 1.56, 0.68, 0.03, 0.035, 0.03, '#11151a', { radialSegs: 6, heightSegs: 4 });
      k.cylBetween('head', sx * 0.06, 1.62, 0.56, sx * 0.16, 1.86, 0.44, 0.04, 0.012, C.cloth, { radialSegments: 5 });
      k.cylBetween('head', sx * 0.16, 1.86, 0.44, sx * 0.22, 1.98, 0.38, 0.025, 0.008, C.cloth, { radialSegments: 5 });
      // ears
      k.ell('head', sx * 0.13, 1.55, 0.52, 0.05, 0.08, 0.04, g, { rot: [0, 0, sx * 0.5], radialSegs: 6, heightSegs: 4 });
    }
    // little back sail/fin
    k.box('body', 0, 1.26, -0.12, 0.04, 0.24, 0.34, C.purple, { bevel: 0.02 });
    // tail
    k.cylBetween('tail', 0, 0.96, -0.58, 0, 0.70, -0.86, 0.10, 0.04, g, { radialSegments: 8, topColor: gh, botColor: gl });
    k.ell('tail', 0, 0.68, -0.90, 0.07, 0.10, 0.10, C.purple, { radialSegs: 6, heightSegs: 4 });
    // legs
    const legs: Array<[string, number, number]> = [['legFL', 0.17, 0.28], ['legFR', -0.17, 0.28], ['legBL', 0.17, -0.40], ['legBR', -0.17, -0.40]];
    for (const [name, sx, sz] of legs) {
      k.cylBetween(name, sx, 0.72, sz, sx * 1.05, 0.34, sz + 0.03, 0.085, 0.06, g, { radialSegments: 8, topColor: gh, botColor: gl });
      k.cylBetween(name, sx * 1.05, 0.34, sz + 0.03, sx * 1.05, 0.07, sz, 0.058, 0.05, gl, { radialSegments: 7 });
      k.box(name, sx * 1.05, 0.045, sz + 0.06, 0.13, 0.09, 0.20, gl, { bevel: 0.03 });
    }
    const parts: Record<string, V3> = { body: [0, 0, 0], neck: [0, 0, 0], head: [0, 0, 0], legFL: [0, 0, 0], legFR: [0, 0, 0], legBL: [0, 0, 0], legBR: [0, 0, 0], tail: [0, 0, 0] };
    const asset = k.finish('namek_fauna_herbivore_med', 'fauna.herbivore_med', 'Herbivora Namek (Kerajaan Namek)', 'prop', 'quadruped', {
      combatKind: 'unarmed',
      partParents: { body: null, neck: 'body', head: 'neck', legFL: 'body', legFR: 'body', legBL: 'body', legBR: 'body', tail: 'body' },
      bones: {
        body: { parent: null, pivot: [0, 0.92, 0] }, neck: { parent: 'body', pivot: [0, 1.06, 0.26] }, head: { parent: 'neck', pivot: [0, 1.48, 0.50] },
        legFL: { parent: 'body', pivot: [0.17, 0.72, 0.28] }, legFR: { parent: 'body', pivot: [-0.17, 0.72, 0.28] },
        legBL: { parent: 'body', pivot: [0.17, 0.72, -0.40] }, legBR: { parent: 'body', pivot: [-0.17, 0.72, -0.40] }, tail: { parent: 'body', pivot: [0, 0.96, -0.58] },
      },
      customAnimations: [
        {
          id: 'rest', duration: 2.2, loop: true, frames: 4,
          keyframes: [
            kf(0.0, [0, 0, 0], parts),
            kf(0.33, [0, 0.01, 0], { ...parts, body: [0.015, 0, 0], neck: [0.08, 0, 0], head: [-0.06, 0.10, 0], tail: [0, 0.18, 0] }),
            kf(0.67, [0, 0, 0], { ...parts, body: [-0.01, 0, 0], neck: [-0.04, 0, 0], head: [0.04, -0.10, 0], tail: [0, -0.18, 0] }),
            kf(1.0, [0, 0, 0], parts),
          ],
        },
        {
          id: 'move', duration: 0.9, loop: true, frames: 4,
          keyframes: [
            kf(0.0, [0, 0.02, 0], { body: [0.02, 0, 0], neck: [0.05, 0, 0], head: [-0.04, 0, 0], legFL: [-0.48, 0, 0], legBR: [-0.42, 0, 0], legFR: [0.42, 0, 0], legBL: [0.48, 0, 0], tail: [0.15, 0.15, 0] }),
            kf(0.33, [0, 0.05, 0], { body: [-0.02, 0, 0], neck: [-0.02, 0, 0], head: [0.02, 0, 0], legFL: [-0.10, 0, 0], legBR: [-0.08, 0, 0], legFR: [0.08, 0, 0], legBL: [0.10, 0, 0], tail: [0.05, 0, 0] }),
            kf(0.67, [0, 0.02, 0], { body: [0.02, 0, 0], neck: [0.05, 0, 0], head: [-0.04, 0, 0], legFL: [0.42, 0, 0], legFR: [-0.48, 0, 0], legBL: [-0.42, 0, 0], legBR: [0.48, 0, 0], tail: [0.15, -0.15, 0] }),
            kf(1.0, [0, 0.05, 0], { body: [-0.02, 0, 0], neck: [-0.02, 0, 0], head: [0.02, 0, 0], legFL: [0.08, 0, 0], legFR: [-0.10, 0, 0], legBL: [-0.08, 0, 0], legBR: [0.10, 0, 0], tail: [0.05, 0, 0] }),
          ],
        },
      ],
      animations: [],
    });
    fitAndGround(asset, [1.0, 1.6, 1.4]);
    out['fauna.herbivore_med'] = asset;
  }

  // fauna.aerial_scout — Namekian pterosaur scout (1.0 x 1.6 x 1.4), bird_flying, floating
  {
    const k = new NamekKit();
    const g = '#3fa8a0', gh = '#7de0d6', gl = '#1f6668';
    k.ell('body', 0, 0.80, 0, 0.16, 0.16, 0.44, g, { topColor: gh, botColor: gl, radialSegs: 10, heightSegs: 6 });
    k.ell('body', 0, 0.76, 0.02, 0.12, 0.10, 0.30, '#e8e2c8', { topColor: '#f7f2dd', botColor: '#b8b096', radialSegs: 8, heightSegs: 5 });
    // head + long beak + crest
    k.ell('body', 0, 0.88, 0.46, 0.11, 0.11, 0.15, g, { topColor: gh, botColor: gl, radialSegs: 9, heightSegs: 5 });
    k.cylBetween('body', 0, 0.86, 0.56, 0, 0.80, 0.94, 0.07, 0.012, '#e8d27a', { radialSegments: 6, topColor: C.goldHi, botColor: C.goldLo });
    k.cylBetween('body', 0, 0.97, 0.40, 0, 1.24, 0.20, 0.06, 0.015, C.purple, { radialSegments: 5 });
    for (const sx of [-1, 1]) {
      k.ell('body', sx * 0.085, 0.92, 0.52, 0.03, 0.035, 0.03, '#11151a', { radialSegs: 6, heightSegs: 4 });
      k.cylBetween('body', sx * 0.035, 1.02, 0.36, sx * 0.11, 1.22, 0.30, 0.03, 0.012, gh, { radialSegments: 5 });
    }
    // wings: flat membranes with fingers, left/right (span along X, chord Z)
    for (const sx of [-1, 1] as const) {
      const part = sx > 0 ? 'wingL' : 'wingR';
      // wing arm
      k.cylBetween(part, sx * 0.16, 0.86, 0.10, sx * 0.62, 0.96, 0.22, 0.06, 0.045, g, { radialSegments: 6 });
      k.cylBetween(part, sx * 0.62, 0.96, 0.22, sx * 1.05, 0.90, 0.02, 0.045, 0.02, gh, { radialSegments: 5 });
      // membrane panels
      k.pbox(part, sx * 0.66, 0.88, 0.02, 0.86, 0.045, 0.62, mixHex(g, '#e8e2c8', 0.35), { rot: [0, 0, sx * 0.14] });
      k.pbox(part, sx * 0.78, 0.86, -0.20, 0.58, 0.035, 0.44, g, { rot: [0, 0, sx * 0.22] });
      k.ell(part, sx * 0.36, 0.90, 0.08, 0.26, 0.035, 0.30, gl, { texture: undefined, radialSegs: 6, heightSegs: 4 });
      // wing claw
      k.cylBetween(part, sx * 1.04, 0.90, 0.02, sx * 1.10, 1.06, -0.04, 0.025, 0.008, C.purple, { radialSegments: 5 });
    }
    // tail
    k.cylBetween('tail', 0, 0.80, -0.42, 0, 0.74, -0.70, 0.055, 0.025, gl, { radialSegments: 6 });
    k.box('tail', 0, 0.75, -0.74, 0.18, 0.03, 0.22, C.purple, { bevel: 0.015, rot: [0.1, 0, 0] });
    const parts: Record<string, V3> = { body: [0, 0, 0], wingL: [0, 0, 0], wingR: [0, 0, 0], tail: [0, 0, 0] };
    const rest = {
      id: 'rest', duration: 1.6, loop: true, frames: 4,
      keyframes: [
        kf(0.0, [0, 0, 0], parts),
        kf(0.33, [0, 0.08, 0], { body: [0.05, 0, 0], wingL: [0, 0, -0.25], wingR: [0, 0, 0.25], tail: [-0.10, 0, 0] }),
        kf(0.67, [0, 0.02, 0], { body: [-0.04, 0, 0], wingL: [0, 0, 0.12], wingR: [0, 0, -0.12], tail: [0.08, 0, 0] }),
        kf(1.0, [0, 0, 0], parts),
      ],
    };
    const move = {
      id: 'move', duration: 0.6, loop: true, frames: 4,
      keyframes: [
        kf(0.0, [0, 0.10, 0], { body: [0.08, 0, 0], wingL: [0, 0, 0.45], wingR: [0, 0, -0.45], tail: [-0.14, 0, 0] }),
        kf(0.33, [0, -0.06, 0], { body: [-0.05, 0, 0], wingL: [0, 0, -0.55], wingR: [0, 0, 0.55], tail: [0.10, 0, 0] }),
        kf(0.67, [0, 0.10, 0], { body: [0.08, 0, 0], wingL: [0, 0, 0.45], wingR: [0, 0, -0.45], tail: [-0.14, 0, 0] }),
        kf(1.0, [0, -0.06, 0], { body: [-0.05, 0, 0], wingL: [0, 0, -0.55], wingR: [0, 0, 0.55], tail: [0.10, 0, 0] }),
      ],
    };
    const asset = k.finish('namek_fauna_aerial_scout', 'fauna.aerial_scout', 'Pterosaurus Pengintai (Kerajaan Namek)', 'prop', 'bird_flying', {
      combatKind: 'unarmed',
      partParents: { body: null, wingL: 'body', wingR: 'body', tail: 'body' },
      bones: { body: { parent: null, pivot: [0, 0.8, 0] }, wingL: { parent: 'body', pivot: [0.16, 0.86, 0.10] }, wingR: { parent: 'body', pivot: [-0.16, 0.86, 0.10] }, tail: { parent: 'body', pivot: [0, 0.8, -0.42] } },
      customAnimations: [rest, move],
      animations: [],
    });
    fitAndGround(asset, [1.0, 1.6, 1.4], { ground: false });
    out['fauna.aerial_scout'] = asset;
  }

  // fauna.bird_small — Namekian blue bird (1.0 x 1.0 x 1.4), bird_flying, floating
  {
    const k = new NamekKit();
    const g = '#3f8fd0', gh = '#7fc2f0', gl = '#25558a';
    k.ell('body', 0, 0.52, 0, 0.20, 0.20, 0.38, g, { topColor: gh, botColor: gl, radialSegs: 10, heightSegs: 6 });
    k.ell('body', 0, 0.46, 0.10, 0.15, 0.14, 0.26, '#e8e2c8', { topColor: '#f7f2dd', botColor: '#b8b096', radialSegs: 8, heightSegs: 5 });
    // head + crest + beak
    k.ell('body', 0, 0.62, 0.38, 0.15, 0.15, 0.16, g, { topColor: gh, botColor: gl, radialSegs: 10, heightSegs: 6 });
    k.cylBetween('body', 0, 0.60, 0.50, 0, 0.56, 0.74, 0.055, 0.012, '#e8c25a', { radialSegments: 6, topColor: C.goldHi, botColor: C.goldLo });
    k.cylBetween('body', 0, 0.74, 0.34, 0, 0.94, 0.20, 0.05, 0.015, C.purple, { radialSegments: 5 });
    k.cylBetween('body', 0, 0.74, 0.38, 0, 0.98, 0.32, 0.045, 0.012, C.teal, { radialSegments: 5 });
    for (const sx of [-1, 1]) {
      k.ell('body', sx * 0.10, 0.66, 0.46, 0.035, 0.04, 0.035, '#11151a', { radialSegs: 6, heightSegs: 4 });
      k.ell('body', sx * 0.105, 0.675, 0.49, 0.013, 0.015, 0.01, C.white, { radialSegs: 5, heightSegs: 3 });
      k.ell('body', sx * 0.11, 0.56, 0.36, 0.05, 0.05, 0.04, C.purple, { radialSegs: 6, heightSegs: 4 });
    }
    // wings
    for (const sx of [-1, 1] as const) {
      const part = sx > 0 ? 'wingL' : 'wingR';
      k.pbox(part, sx * 0.42, 0.58, 0.02, 0.58, 0.05, 0.44, g, { rot: [0, 0, sx * 0.25] });
      k.pbox(part, sx * 0.62, 0.50, -0.12, 0.38, 0.04, 0.34, mixHex(g, C.tealHi, 0.3), { rot: [0, 0, sx * 0.34] });
      k.ell(part, sx * 0.34, 0.60, 0.04, 0.24, 0.07, 0.22, gh, { radialSegs: 7, heightSegs: 4 });
    }
    // tail feathers
    for (const [dx, dz, rot] of [[0, -0.48, 0], [-0.12, -0.44, 0.35], [0.12, -0.44, -0.35]] as Array<[number, number, number]>) {
      k.pbox('tail', dx, 0.50, dz - 0.12, 0.12, 0.04, 0.42, mixHex(g, C.purple, 0.35), { rot: [0.10, rot, 0] });
    }
    const parts: Record<string, V3> = { body: [0, 0, 0], wingL: [0, 0, 0], wingR: [0, 0, 0], tail: [0, 0, 0] };
    const rest = {
      id: 'rest', duration: 1.5, loop: true, frames: 4,
      keyframes: [
        kf(0.0, [0, 0, 0], parts),
        kf(0.33, [0, 0.05, 0], { body: [0.04, 0, 0], wingL: [0, 0, -0.30], wingR: [0, 0, 0.30], tail: [-0.10, 0, 0] }),
        kf(0.67, [0, 0.01, 0], { body: [-0.03, 0, 0], wingL: [0, 0, 0.14], wingR: [0, 0, -0.14], tail: [0.08, 0, 0] }),
        kf(1.0, [0, 0, 0], parts),
      ],
    };
    const move = {
      id: 'move', duration: 0.45, loop: true, frames: 4,
      keyframes: [
        kf(0.0, [0, 0.12, 0], { body: [0.10, 0, 0], wingL: [0, 0, 0.65], wingR: [0, 0, -0.65], tail: [-0.16, 0, 0] }),
        kf(0.33, [0, -0.06, 0], { body: [-0.06, 0, 0], wingL: [0, 0, -0.70], wingR: [0, 0, 0.70], tail: [0.12, 0, 0] }),
        kf(0.67, [0, 0.12, 0], { body: [0.10, 0, 0], wingL: [0, 0, 0.65], wingR: [0, 0, -0.65], tail: [-0.16, 0, 0] }),
        kf(1.0, [0, -0.06, 0], { body: [-0.06, 0, 0], wingL: [0, 0, -0.70], wingR: [0, 0, 0.70], tail: [0.12, 0, 0] }),
      ],
    };
    const asset = k.finish('namek_fauna_bird_small', 'fauna.bird_small', 'Burung Namek (Kerajaan Namek)', 'prop', 'bird_flying', {
      combatKind: 'unarmed',
      partParents: { body: null, wingL: 'body', wingR: 'body', tail: 'body' },
      bones: { body: { parent: null, pivot: [0, 0.52, 0] }, wingL: { parent: 'body', pivot: [0.16, 0.58, 0.02] }, wingR: { parent: 'body', pivot: [-0.16, 0.58, 0.02] }, tail: { parent: 'body', pivot: [0, 0.50, -0.36] } },
      customAnimations: [rest, move],
      animations: [],
    });
    fitAndGround(asset, [1.0, 1.0, 1.4], { ground: false });
    out['fauna.bird_small'] = asset;
  }

  // ---------- FX ----------
  // fx.fire — Namekian teal ki-flame (0.8 x 1.2 x 0.8)
  {
    const k = new NamekKit();
    // outer flame tongues
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const rr = i === 0 ? 0 : 0.18;
      const h = i === 0 ? 1.15 : 0.62 + (i % 2) * 0.26;
      k.cylBetween('flame', Math.cos(a) * rr, 0.05, Math.sin(a) * rr, Math.cos(a) * rr * 0.45, h, Math.sin(a) * rr * 0.45, i === 0 ? 0.19 : 0.13, 0.012, C.energy, { radialSegments: 7, emissive: true, emissiveIntensity: 2.0, opacity: 0.88, topColor: C.energyHot, botColor: C.teal });
    }
    // core
    k.ell('flame', 0, 0.32, 0, 0.20, 0.30, 0.20, C.energyHot, { emissive: true, emissiveIntensity: 2.5, radialSegs: 8, heightSegs: 5 });
    k.ell('flame', 0, 0.06, 0, 0.30, 0.10, 0.30, C.teal, { emissive: true, emissiveIntensity: 1.4, radialSegs: 10, heightSegs: 4, opacity: 0.7 });
    // embers
    const r = rng(303);
    for (let i = 0; i < 6; i++) {
      const a = r() * Math.PI * 2, rad = 0.16 + r() * 0.18;
      k.ell('flame', Math.cos(a) * rad, 0.55 + r() * 0.5, Math.sin(a) * rad, 0.035, 0.035, 0.035, C.energyHot, { emissive: true, emissiveIntensity: 2.5, radialSegs: 5, heightSegs: 3 });
    }
    const asset = k.finish('namek_fx_fire', 'fx.fire', 'Api Ki Namek (Kerajaan Namek)', 'fx', 'prop_static', {
      combatKind: 'unarmed',
      partParents: { flame: null },
      bones: { flame: { parent: null, pivot: [0, 0, 0] } },
      customAnimations: idleAnim([{ part: 'flame', amp: [0.06, 0.20, 0.06] }]),
      animations: [],
    });
    fitAndGround(asset, [0.8, 1.2, 0.8]);
    out['fx.fire'] = asset;
  }
  // fx.smoke — rising smoke puffs (0.8 x 1.0 x 0.8)
  {
    const k = new NamekKit();
    const cols = ['#d8e0de', '#c2cfcc', '#a8bab7', '#8fa4a2'];
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      const rr = 0.16 + t * 0.16;
      k.ell('smoke', Math.sin(i * 1.7) * 0.12, 0.16 + t * 0.68, Math.cos(i * 1.3) * 0.10, rr, rr * 0.9, rr, cols[i % cols.length], { opacity: 0.78 - t * 0.32, roughness: 0.95, metalness: 0, radialSegs: 8, heightSegs: 5 });
    }
    k.ell('smoke', 0.06, 0.9, 0.02, 0.14, 0.13, 0.14, '#d8e0de', { opacity: 0.35, roughness: 0.95, metalness: 0, radialSegs: 7, heightSegs: 4 });
    const asset = k.finish('namek_fx_smoke', 'fx.smoke', 'Asap Namek (Kerajaan Namek)', 'fx', 'prop_static', {
      combatKind: 'unarmed',
      partParents: { smoke: null },
      bones: { smoke: { parent: null, pivot: [0, 0, 0] } },
      customAnimations: [
        {
          id: 'idle', duration: 2.4, loop: true, frames: 4,
          keyframes: [
            kf(0.0, [0, 0, 0], { smoke: [0, 0, 0] }),
            kf(0.33, [0, 0.10, 0], { smoke: [0.05, 0.12, 0.04] }),
            kf(0.67, [0, 0.05, 0], { smoke: [-0.04, 0.06, -0.03] }),
            kf(1.0, [0, 0, 0], { smoke: [0, 0, 0] }),
          ],
        },
      ],
      animations: [],
    });
    fitAndGround(asset, [0.8, 1.0, 0.8]);
    out['fx.smoke'] = asset;
  }

  return out;
}
