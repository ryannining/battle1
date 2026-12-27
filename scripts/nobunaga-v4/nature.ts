import { fitAndGround, measureV4Bounds } from '../v4/contract.ts';
import { NobuKit, C, shade, makeClip, rescaleBones, type Clip, type BoneMap } from './kit.ts';
import type { P } from '../v4/kit.ts';

type Pt = [number, number, number];
type IdleTrack = { part: string; axis: string; amp: number; freq: number };

function idleAsset(k: NobuKit, id: string, reg: string, name: string, rigKind: string, category: string, tracks: IdleTrack[]): P {
  const names = new Set(k.parts.map((p) => p.part));
  const valid = tracks.filter((t) => names.has(t.part));
  if (!valid.length) valid.push({ part: k.parts[0].part, axis: 'rotZ', amp: 0.006, freq: 0.7 });
  return k.finish(id, reg, name, category, rigKind, {
    combatKind: 'unarmed', animations: [{ name: 'rest', tracks: valid }], customAnimations: [],
  });
}

function bottomPivots(parts: P[]): BoneMap {
  const grouped = new Map<string, P[]>();
  for (const p of parts) {
    const list = grouped.get(p.part);
    if (list) list.push(p);
    else grouped.set(p.part, [p]);
  }
  const out: BoneMap = {};
  for (const [name, list] of grouped) {
    const b = measureV4Bounds(list);
    out[name] = {
      parent: null,
      pivot: [(b.mnX + b.mxX) * 0.5, b.mnY, (b.mnZ + b.mxZ) * 0.5],
    };
  }
  return out;
}

function floraSwayAsset(
  k: NobuKit,
  id: string,
  reg: string,
  name: string,
  target: [number, number, number],
  parents: Record<string, string | null>,
  sway: Record<string, { x?: number; y?: number; z?: number }>,
  duration = 2.4,
): P {
  const bones = bottomPivots(k.parts);
  const partParents: Record<string, string | null> = {};
  for (const partName of Object.keys(bones)) {
    const par = parents[partName] ?? null;
    partParents[partName] = par && bones[par] ? par : null;
    bones[partName].parent = partParents[partName];
  }
  const poseAt = (phase: number, cross: number): Record<string, number[]> => {
    const tracks: Record<string, number[]> = {};
    for (const [partName, amp] of Object.entries(sway)) {
      const ax = amp.x ?? 0;
      const ay = amp.y ?? 0;
      const az = amp.z ?? 0;
      tracks[partName] = [
        ax * phase + az * cross * 0.35,
        ay * phase,
        az * phase - ax * cross * 0.35,
      ];
    }
    return tracks;
  };
  const restClip = makeClip(k.parts, 'rest', duration, true, [
    { t: 0.0, rootPos: [0, 0, 0], parts: poseAt(-1, 0) },
    { t: 0.33, rootPos: [0, 0, 0], parts: poseAt(0.05, 0.35) },
    { t: 0.67, rootPos: [0, 0, 0], parts: poseAt(1, 0) },
    { t: 1.0, rootPos: [0, 0, 0], parts: poseAt(-0.05, -0.35) },
  ]);
  const asset = k.finish(id, reg, name, 'prop', 'vegetation', {
    combatKind: 'unarmed',
    partParents,
    bones,
    animations: [],
    customAnimations: [restClip],
  });
  const before = measureV4Bounds(asset.parts);
  fitAndGround(asset, target, { ground: true });
  rescaleBones(bones, before, target, true);
  return asset;
}

// ================= FLORA =================

function addRoots(k: NobuKit, part: string, x: number, z: number, s: number): void {
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5 + 0.3;
    k.tube(part, [
      [x + Math.cos(a) * 0.08 * s, 0.34 * s, z + Math.sin(a) * 0.08 * s, 0.11 * s],
      [x + Math.cos(a) * 0.34 * s, 0.18 * s, z + Math.sin(a) * 0.34 * s, 0.075 * s],
      [x + Math.cos(a) * 0.62 * s, 0.03, z + Math.sin(a) * 0.62 * s, 0.04 * s],
    ], C.woodLo, { radialSegments: 6, roughness: 0.9 });
  }
}

/** Pohon pinus hitam Jepang dengan pad tajam bertingkat (bukan bola lollipop). */
function addPine(k: NobuKit, tp: string, cp: string, x: number, z: number, h: number, lean: number): void {
  k.tube(tp, [
    [x, 0.0, z, 0.23], [x + lean * 0.2, h * 0.26, z + 0.07, 0.17],
    [x + lean * 0.55, h * 0.5, z - 0.02, 0.125], [x + lean * 0.9, h * 0.74, z + 0.04, 0.085],
  ], C.woodLo, { radialSegments: 7, roughness: 0.92 });
  addRoots(k, tp, x, z, 1.0);
  // cabang
  const branches: Array<[number, number, number]> = [
    [x + lean * 0.55, h * 0.62, z - 0.02], [x + lean * 0.8, h * 0.72, z + 0.03], [x + lean * 0.65, h * 0.5, z + 0.03],
  ];
  for (const [bx, by, bz] of branches) k.cylBetween(tp, bx, by, bz, bx + (lean > 0 ? 0.4 : -0.4), by + 0.2, bz + 0.5, 0.07, 0.045, C.woodLo, { radialSegments: 6, roughness: 0.9 });
  const pads: Array<[number, number, number, number, number, number]> = [
    [x + lean * 0.95, h * 0.93, z + 0.02, 1.05, 0.34, 0.95],
    [x + lean * 0.75, h * 0.82, z + 0.42, 1.15, 0.28, 0.88],
    [x + lean * 0.7, h * 0.82, z - 0.48, 1.05, 0.28, 0.82],
    [x + lean * 0.35, h * 0.7, z + 0.52, 1.0, 0.25, 0.8],
    [x + lean * 0.45, h * 0.66, z - 0.55, 0.95, 0.24, 0.78],
    [x + lean * 0.1, h * 0.56, z + 0.1, 0.9, 0.22, 0.8],
  ];
  for (let i = 0; i < pads.length; i++) {
    const [px, py, pz, rx, ry, rz] = pads[i];
    k.ell(cp, px, py, pz, rx, ry, rz, i % 3 === 0 ? C.pine : i % 3 === 1 ? C.pineHi : C.pineLo, { radialSegs: 9, heightSegs: 5, roughness: 0.9 });
    // lapisan tajam di tepi pad
    for (let j = 0; j < 4; j++) {
      const a = (j * Math.PI) / 2 + i * 0.6;
      k.raw(cp, 'cone', { x0: px + Math.cos(a) * rx * 0.55, y0: py - 0.05, z0: pz + Math.sin(a) * rz * 0.55, x1: px + Math.cos(a) * rx * 1.08, y1: py + 0.03, z1: pz + Math.sin(a) * rz * 1.08, rBot: ry * 0.85, rTop: 0.03, radialSegments: 5 }, shade(C.pine, j % 2 ? 0.12 : -0.1), { roughness: 0.9 });
    }
  }
}

/** Pohon sakura dengan kanopi bunga bertingkat dan kelopak berguguran. */
function addSakura(k: NobuKit, tp: string, cp: string, x: number, z: number, h: number, lean: number): void {
  k.tube(tp, [
    [x, 0.0, z, 0.22], [x + lean * 0.35, h * 0.24, z + 0.08, 0.16],
    [x - lean * 0.2, h * 0.46, z - 0.04, 0.12], [x + lean * 0.5, h * 0.64, z + 0.03, 0.08],
  ], C.hair, { radialSegments: 7, roughness: 0.92 });
  addRoots(k, tp, x, z, 0.9);
  // cabang melebar
  const tips: Array<[number, number, number]> = [
    [x + 0.9, h * 0.71, z + 0.65], [x - 0.85, h * 0.68, z + 0.55], [x + 0.45, h * 0.74, z - 0.85], [x - 0.65, h * 0.62, z - 0.65], [x + lean * 0.5, h * 0.8, z + 0.05],
  ];
  for (const [tx, ty, tz] of tips) k.cylBetween(tp, x + lean * 0.4, h * 0.5, z, tx, ty, tz, 0.085, 0.045, C.hair, { radialSegments: 6, roughness: 0.9 });
  const pads: Array<[number, number, number, number, number, number]> = [
    [x + 0.15, h * 0.88, z + 0.05, 1.3, 0.46, 1.2],
    [x + 1.0, h * 0.77, z + 0.65, 1.0, 0.38, 0.95],
    [x - 0.95, h * 0.76, z + 0.5, 1.05, 0.36, 0.9],
    [x + 0.45, h * 0.78, z - 0.85, 1.0, 0.36, 0.95],
    [x - 0.65, h * 0.7, z - 0.62, 0.9, 0.32, 0.85],
    [x - 0.2, h * 0.96, z - 0.15, 0.85, 0.34, 0.8],
    [x + 0.55, h * 0.92, z - 0.35, 0.8, 0.3, 0.75],
  ];
  for (let i = 0; i < pads.length; i++) {
    const [px, py, pz, rx, ry, rz] = pads[i];
    k.ell(cp, px, py, pz, rx, ry, rz, i % 3 === 0 ? C.pink : i % 3 === 1 ? C.pinkHi : C.pinkLo, { radialSegs: 9, heightSegs: 5, roughness: 0.88 });
    // gumpalan bunga lebih kecil di permukaan
    for (let j = 0; j < 4; j++) {
      const a = (j * Math.PI) / 2 + i;
      k.ell(cp, px + Math.cos(a) * rx * 0.62, py + 0.12 + (j % 2) * 0.08, pz + Math.sin(a) * rz * 0.62, rx * 0.38, ry * 0.6, rz * 0.38, j % 2 ? C.pinkHi : C.pink, { radialSegs: 7, heightSegs: 4, roughness: 0.88 });
    }
  }
  // kelopak gugur di tanah
  for (let i = 0; i < 9; i++) {
    const a = i * 2.1;
    k.ell(cp, x + Math.cos(a) * (0.9 + (i % 3) * 0.45), 0.03, z + Math.sin(a) * (0.9 + (i % 4) * 0.35), 0.2, 0.025, 0.14, i % 2 ? C.pink : C.pinkHi, { radialSegs: 5, heightSegs: 3, roughness: 0.9 });
  }
}

/** Pohon momiji (maple) berdaun merah-oranye. */
function addMaple(k: NobuKit, tp: string, cp: string, x: number, z: number, h: number, lean: number): void {
  k.tube(tp, [
    [x, 0.0, z, 0.2], [x + lean * 0.4, h * 0.3, z + 0.05, 0.14],
    [x - lean * 0.15, h * 0.56, z - 0.02, 0.09], [x + lean * 0.3, h * 0.74, z + 0.03, 0.055],
  ], C.woodLo, { radialSegments: 7, roughness: 0.92 });
  addRoots(k, tp, x, z, 0.85);
  const tips: Array<[number, number, number]> = [
    [x + 1.0, h * 0.72, z + 0.45], [x - 0.95, h * 0.7, z + 0.35], [x + 0.25, h * 0.75, z - 0.8], [x - 0.45, h * 0.67, z - 0.55],
  ];
  for (const [tx, ty, tz] of tips) k.cylBetween(tp, x + lean * 0.3, h * 0.58, z, tx, ty, tz, 0.07, 0.04, C.woodLo, { radialSegments: 6, roughness: 0.9 });
  const pads: Array<[number, number, number, number, number, number]> = [
    [x, h * 0.88, z + 0.02, 1.25, 0.36, 1.1], [x + 1.0, h * 0.76, z + 0.45, 0.9, 0.3, 0.82],
    [x - 0.95, h * 0.74, z + 0.35, 0.9, 0.3, 0.8], [x + 0.25, h * 0.78, z - 0.8, 0.88, 0.3, 0.82],
    [x - 0.45, h * 0.7, z - 0.55, 0.82, 0.26, 0.75], [x + 0.55, h * 0.94, z - 0.25, 0.75, 0.26, 0.7],
  ];
  for (let i = 0; i < pads.length; i++) {
    const [px, py, pz, rx, ry, rz] = pads[i];
    k.ell(cp, px, py, pz, rx, ry, rz, i % 3 === 0 ? C.maple : i % 3 === 1 ? C.mapleHi : C.mapleLo, { radialSegs: 9, heightSegs: 5, roughness: 0.9 });
    for (let j = 0; j < 5; j++) {
      const a = (j * Math.PI * 2) / 5 + i;
      k.raw(cp, 'cone', { x0: px + Math.cos(a) * rx * 0.5, y0: py, z0: pz + Math.sin(a) * rz * 0.5, x1: px + Math.cos(a) * rx * 1.0, y1: py + 0.1, z1: pz + Math.sin(a) * rz * 1.0, rBot: 0.24, rTop: 0.028, radialSegments: 5 }, shade(i % 2 ? C.mapleHi : C.maple, j % 2 ? 0.1 : -0.08), { roughness: 0.9 });
    }
  }
}

/** Gerombolan pylo mati / ranting kering. */
function addDeadTree(k: NobuKit, tp: string, x: number, z: number, h: number, lean: number, seed: number): void {
  k.tube(tp, [
    [x, 0, z, 0.22], [x + lean * 0.25, h * 0.25, z + 0.06, 0.16],
    [x - lean * 0.2, h * 0.48, z - 0.03, 0.11], [x + lean * 0.35, h * 0.68, z + 0.05, 0.065],
  ], C.woodLo, { radialSegments: 7, roughness: 0.94 });
  addRoots(k, tp, x, z, 0.85);
  const rnd = (i: number) => Math.sin((i + 1) * (seed + 1.7)) * 0.5 + 0.5;
  for (let i = 0; i < 7; i++) {
    const t = 0.42 + i * 0.075;
    const by = h * t;
    const bx = x + lean * 0.3 * (i / 7);
    const bz = z + (rnd(i) - 0.5) * 0.12;
    const dirX = (i % 2 ? 1 : -1) * (0.55 + rnd(i + 3) * 0.45);
    const dirZ = (rnd(i + 5) - 0.5) * 1.1;
    const len = h * (0.26 - i * 0.018);
    const mx = bx + dirX * len * 0.55, my = by + len * 0.42, mz = bz + dirZ * len * 0.5;
    const ex = bx + dirX * len, ey = by + len * 0.85, ez = bz + dirZ * len;
    k.tube(tp, [[bx, by, bz, 0.055], [mx, my, mz, 0.042], [ex, ey, ez, 0.035]], C.woodLo, { radialSegments: 5, roughness: 0.94 });
    // ranting sekunder
    k.tube(tp, [[mx, my, mz, 0.04], [mx + dirX * 0.35, my + 0.25, mz - 0.25, 0.035]], shade(C.woodLo, 0.12), { radialSegments: 4, roughness: 0.94 });
  }
  k.tube(tp, [[x + lean * 0.35, h * 0.68, z + 0.05, 0.065], [x + lean * 0.5, h * 0.85, z - 0.02, 0.045], [x + lean * 0.25, h, z + 0.04, 0.035]], C.woodLo, { radialSegments: 5, roughness: 0.94 });
  // tunggul kecil di dekatnya
  k.tube(tp, [[x - 0.95, 0, z + 0.5, 0.16], [x - 0.92, 0.4, z + 0.48, 0.11], [x - 0.88, 0.62, z + 0.46, 0.045]], C.woodLo, { radialSegments: 6, roughness: 0.94 });
}

/** Pohon rindang melebar dengan kanopi hijau bertingkat dan sulur gantung. */
function addSpreading(k: NobuKit, tp: string, cp: string, x: number, z: number, h: number, spread: number): void {
  k.tube(tp, [
    [x, 0, z, 0.26], [x + 0.1, h * 0.22, z + 0.05, 0.19],
    [x - 0.08, h * 0.42, z, 0.14], [x + 0.12, h * 0.58, z + 0.04, 0.1],
  ], C.woodLo, { radialSegments: 8, roughness: 0.92 });
  addRoots(k, tp, x, z, 1.1);
  // cabang utama melebar
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI * 2) / 6 + 0.25;
    const ex = x + Math.cos(a) * spread * 0.82, ez = z + Math.sin(a) * spread * 0.8;
    k.cylBetween(tp, x, h * 0.52, z, ex, h * 0.72 + (i % 2) * 0.15, ez, 0.1, 0.045, C.woodLo, { radialSegments: 6, roughness: 0.9 });
  }
  // pad kanopi bertingkat
  const layers: Array<[number, number, number, number]> = [
    [h * 0.88, spread * 0.78, 0.42, 2], [h * 0.76, spread, 0.34, 6], [h * 0.66, spread * 0.9, 0.3, 4],
  ];
  for (let li = 0; li < layers.length; li++) {
    const [yy, rr, ry, count] = layers[li];
    for (let j = 0; j < count; j++) {
      const a = (j * Math.PI * 2) / count + li * 0.5;
      const dist = li === 0 ? 0 : rr * 0.52;
      const px = x + Math.cos(a) * dist, pz = z + Math.sin(a) * dist;
      const s = li === 0 ? 1.0 : 0.95;
      k.ell(cp, px, yy + (j % 2) * 0.12, pz, rr * 0.62 * s, ry, rr * 0.58 * s, (li + j) % 3 === 0 ? C.pine : (li + j) % 3 === 1 ? C.pineHi : C.moss, { radialSegs: 9, heightSegs: 5, roughness: 0.9 });
    }
  }
  // sulur gantung
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI * 2) / 8 + 0.2;
    const vx = x + Math.cos(a) * spread * (0.72 + (i % 3) * 0.06), vz = z + Math.sin(a) * spread * 0.68;
    const top = h * 0.64, bot = h * 0.34 + (i % 3) * 0.2;
    k.cylBetween(cp, vx, top, vz, vx + Math.sin(i) * 0.08, bot, vz + Math.cos(i) * 0.06, 0.035, 0.035, C.moss, { radialSegments: 5, roughness: 0.9 });
    k.ell(cp, vx + Math.sin(i) * 0.08, bot - 0.02, vz + Math.cos(i) * 0.06, 0.08, 0.12, 0.08, C.pineHi, { radialSegs: 6, heightSegs: 4, roughness: 0.9 });
  }
}

/** Rumpun bambu dengan ruas & daun. */
function addBamboo(k: NobuKit, x: number, z: number, h: number, leanX: number, leanZ: number, col: string): void {
  const sections = 7;
  for (let i = 0; i < sections; i++) {
    const t0 = i / sections, t1 = (i + 1) / sections;
    const x0 = x + leanX * t0 * t0, z0 = z + leanZ * t0 * t0, x1 = x + leanX * t1 * t1, z1 = z + leanZ * t1 * t1;
    const y0 = h * t0, y1 = h * t1;
    const r0 = 0.085 - t0 * 0.035, r1 = 0.085 - t1 * 0.035;
    k.cylBetween('bamboo', x0, y0, z0, x1, y1, z1, r0 + 0.012, r1 + 0.012, i % 2 ? C.bambooLo : shade(C.bamboo, -0.1), { radialSegments: 7, roughness: 0.8 });
    k.cylBetween('bamboo', x0, y0, z0, x1, y1, z1, r0, r1, col, { radialSegments: 7, roughness: 0.75 });
    // ruas bambu
    k.torus('bamboo', x1, y1, z1, r1 + 0.005, 0.025, C.bambooLo, { roughness: 0.85 });
  }
  // cabang + rumpun daun di bagian atas
  const topX = x + leanX, topZ = z + leanZ;
  for (let j = 0; j < 4; j++) {
    const t = 0.62 + j * 0.1;
    const bx = x + leanX * t * t, bz = z + leanZ * t * t, by = h * t;
    const a = j * 1.9 + x;
    const ex = bx + Math.cos(a) * 0.65, ez = bz + Math.sin(a) * 0.6, ey = by + 0.28;
    k.cylBetween('leaves', bx, by, bz, ex, ey, ez, 0.035, 0.035, C.bambooLo, { radialSegments: 5, roughness: 0.85 });
    for (let q = 0; q < 4; q++) {
      const qa = a + (q - 1.5) * 0.45;
      k.ell('leaves', ex + Math.cos(qa) * 0.22, ey + (q % 2) * 0.1, ez + Math.sin(qa) * 0.22, 0.3, 0.065, 0.14, q % 2 ? C.bambooHi : C.moss, { radialSegs: 6, heightSegs: 4, rot: [0.15, -qa, 0.35], roughness: 0.86 });
    }
  }
  k.ell('leaves', topX, h + 0.12, topZ, 0.34, 0.18, 0.34, C.bambooHi, { radialSegs: 8, heightSegs: 5, roughness: 0.86 });
  for (let j = 0; j < 5; j++) {
    const a = (j * Math.PI * 2) / 5 + 0.4;
    k.ell('leaves', topX + Math.cos(a) * 0.32, h + 0.04 + (j % 2) * 0.1, topZ + Math.sin(a) * 0.3, 0.3, 0.06, 0.13, j % 2 ? C.bamboo : C.bambooHi, { radialSegs: 6, heightSegs: 4, rot: [0.1, -a, 0.3], roughness: 0.86 });
  }
}

function buildFlora(themeId: string): P[] {
  const out: P[] = [];
  const mkId = (reg: string) => `${themeId}_${reg.replace(/\./g, '_')}`;

  // ---- Pohon Pinus (rumpun 3 pinus hitam) ----
  {
    const k = new NobuKit();
    addPine(k, 'trunk1', 'canopy1', 0.1, 0.1, 6.5, 0.35);
    addPine(k, 'trunk2', 'canopy2', -1.7, -1.25, 4.9, -0.25);
    addPine(k, 'trunk3', 'canopy3', 1.75, 1.15, 5.4, 0.2);
    // batu & rumput kecil di kaki pohon
    k.ell('trunk2', -2.1, 0.15, -0.85, 0.36, 0.22, 0.3, C.stone, { radialSegs: 7, heightSegs: 4, roughness: 0.94 });
    out.push(floraSwayAsset(k, mkId('prop.flora.tall'), 'prop.flora.tall', 'Pohon Pinus', [5.6, 6.8, 5.6], {
      trunk1: null, trunk2: null, trunk3: null, canopy1: 'trunk1', canopy2: 'trunk2', canopy3: 'trunk3',
    }, {
      trunk1: { x: 0.012, z: 0.016 },
      trunk2: { x: -0.014, z: 0.018 },
      trunk3: { x: 0.014, z: -0.015 },
      canopy1: { x: 0.036, z: 0.068 },
      canopy2: { x: -0.044, z: 0.072 },
      canopy3: { x: 0.042, z: -0.064 },
    }));
  }
  // ---- Pohon Sakura (rumpun 3 sakura) ----
  {
    const k = new NobuKit();
    addSakura(k, 'trunk1', 'canopy1', 0.15, 0.1, 6.3, 0.4);
    addSakura(k, 'trunk2', 'canopy2', -1.65, -0.95, 4.9, -0.3);
    addSakura(k, 'trunk3', 'canopy3', 1.55, 1.0, 5.2, 0.25);
    out.push(floraSwayAsset(k, mkId('prop.flora.bloom'), 'prop.flora.bloom', 'Pohon Sakura', [5.6, 6.8, 5.6], {
      trunk1: null, trunk2: null, trunk3: null, canopy1: 'trunk1', canopy2: 'trunk2', canopy3: 'trunk3',
    }, {
      trunk1: { x: 0.014, z: 0.018 },
      trunk2: { x: -0.015, z: 0.02 },
      trunk3: { x: 0.014, z: -0.018 },
      canopy1: { x: 0.042, z: 0.078 },
      canopy2: { x: -0.05, z: 0.082 },
      canopy3: { x: 0.046, z: -0.072 },
    }));
  }
  // ---- Pohon Kanopi / Momiji ----
  {
    const k = new NobuKit();
    addMaple(k, 'trunk1', 'canopy1', 0.1, 0.1, 6.3, 0.3);
    addMaple(k, 'trunk2', 'canopy2', -1.75, -1.0, 4.9, -0.25);
    addMaple(k, 'trunk3', 'canopy3', 1.65, 1.05, 5.3, 0.25);
    out.push(floraSwayAsset(k, mkId('prop.flora.canopy'), 'prop.flora.canopy', 'Pohon Kanopi', [5.6, 6.8, 5.6], {
      trunk1: null, trunk2: null, trunk3: null, canopy1: 'trunk1', canopy2: 'trunk2', canopy3: 'trunk3',
    }, {
      trunk1: { x: 0.014, z: 0.018 },
      trunk2: { x: -0.014, z: 0.02 },
      trunk3: { x: 0.014, z: -0.018 },
      canopy1: { x: 0.04, z: 0.074 },
      canopy2: { x: -0.046, z: 0.078 },
      canopy3: { x: 0.044, z: -0.07 },
    }));
  }
  // ---- Pohon Kering (rumpun kayu mati) ----
  {
    const k = new NobuKit();
    addDeadTree(k, 'trunk1', 0.1, 0.1, 5.9, 0.4, 1.1);
    addDeadTree(k, 'trunk2', -1.75, -1.05, 4.7, -0.3, 2.3);
    addDeadTree(k, 'trunk3', 1.65, 1.05, 5.2, 0.25, 3.7);
    // batu & dahan jatuh
    k.ell('trunk2', 1.25, 0.18, -0.7, 0.34, 0.22, 0.3, C.stoneLo, { radialSegs: 7, heightSegs: 4, roughness: 0.94 });
    out.push(floraSwayAsset(k, mkId('prop.flora.dry'), 'prop.flora.dry', 'Pohon Kering', [5.6, 6.0, 5.6], {
      trunk1: null, trunk2: null, trunk3: null,
    }, {
      trunk1: { x: 0.018, z: 0.032 },
      trunk2: { x: -0.02, z: 0.034 },
      trunk3: { x: 0.018, z: -0.03 },
    }, 2.8));
  }
  // ---- Pohon Rindang (kanopi melebar + sulur) ----
  {
    const k = new NobuKit();
    addSpreading(k, 'trunk1', 'canopy1', 0.1, 0.1, 6.4, 2.6);
    addSpreading(k, 'trunk2', 'canopy2', -1.9, -1.1, 4.7, 1.6);
    addSpreading(k, 'trunk3', 'canopy3', 1.8, 1.05, 5.0, 1.6);
    out.push(floraSwayAsset(k, mkId('prop.flora.spreading'), 'prop.flora.spreading', 'Pohon Rindang', [5.6, 6.8, 5.6], {
      trunk1: null, trunk2: null, trunk3: null, canopy1: 'trunk1', canopy2: 'trunk2', canopy3: 'trunk3',
    }, {
      trunk1: { x: 0.012, z: 0.016 },
      trunk2: { x: -0.014, z: 0.018 },
      trunk3: { x: 0.014, z: -0.016 },
      canopy1: { x: 0.036, z: 0.068 },
      canopy2: { x: -0.044, z: 0.072 },
      canopy3: { x: 0.042, z: -0.066 },
    }));
  }
  // ---- Rumpun Bambu ----
  {
    const k = new NobuKit();
    const stalks: Array<[number, number, number, number, number, string]> = [
      [0, 0.1, 6.2, 0.25, 0.1, C.bamboo], [-1.15, -0.65, 5.3, -0.35, -0.05, C.bambooHi], [1.15, -0.75, 5.7, 0.35, -0.1, C.bamboo],
      [-1.3, 0.8, 5.0, -0.25, 0.3, C.moss], [1.25, 0.85, 5.1, 0.3, 0.25, C.bambooHi], [0.2, -1.25, 5.6, 0.1, -0.35, C.bambooLo],
      [-0.35, 1.35, 4.8, -0.2, 0.25, C.bamboo], [1.85, -0.15, 4.6, 0.38, 0.05, C.moss], [-1.85, -0.1, 4.5, -0.38, 0.05, C.bambooHi],
    ];
    for (const [x, z, h, lx, lz, col] of stalks) addBamboo(k, x, z, h, lx, lz, col);
    // batu kecil + rebung
    k.ell('bamboo', 0.6, 0.16, 1.2, 0.34, 0.22, 0.28, C.stoneLo, { radialSegs: 7, heightSegs: 4, roughness: 0.94 });
    for (const [x, z] of [[-0.8, 0.2], [0.95, -0.1], [-0.55, -1.0]] as Array<[number, number]>) {
      k.raw('bamboo', 'cone', { x0: x, y0: 0, z0: z, x1: x + 0.05, y1: 0.72, z1: z + 0.03, rBot: 0.14, rTop: 0.035, radialSegments: 6 }, C.bambooHi, { roughness: 0.82 });
      k.torus('bamboo', x + 0.02, 0.36, z + 0.01, 0.09, 0.028, C.bambooLo, { roughness: 0.85 });
    }
    out.push(floraSwayAsset(k, mkId('prop.flora.stalks'), 'prop.flora.stalks', 'Rumpun Bambu', [4.8, 6.4, 4.8], {
      bamboo: null, leaves: 'bamboo',
    }, {
      bamboo: { x: 0.022, z: 0.042 },
      leaves: { x: 0.048, z: 0.088 },
    }, 2.1));
  }

  return out;
}

function buildGrassRocksFx(themeId: string): P[] {
  const out: P[] = [];
  const mkId = (reg: string) => `${themeId}_${reg.replace(/\./g, '_')}`;

  // ---- Semak Kecil (rumput + bunga liar) ----
  {
    const k = new NobuKit();
    k.ell('tuft', 0, 0.03, 0, 0.32, 0.08, 0.3, C.moss, { radialSegs: 8, heightSegs: 4, roughness: 0.94 });
    const blades: Array<[number, number, number, number]> = [
      [0, 0, 0.68, 0.06], [-0.16, -0.08, 0.55, 0.04], [0.2, -0.1, 0.5, 0.03], [-0.22, 0.13, 0.46, -0.06],
      [0.14, 0.2, 0.58, 0.03], [-0.05, 0.25, 0.44, 0.08], [0.27, 0.05, 0.42, -0.06], [-0.28, -0.04, 0.4, 0.1], [0.03, -0.24, 0.52, 0.02],
    ];
    for (let i = 0; i < blades.length; i++) {
      const [x, z, h, lean] = blades[i];
      k.raw('tuft', 'cone', { x0: x, y0: 0.02, z0: z, x1: x * 1.8 + lean, y1: h, z1: z * 1.8 + lean * 0.6, rBot: 0.085, rTop: 0.012, radialSegments: 4 }, i % 3 === 0 ? C.bambooHi : i % 3 === 1 ? C.bamboo : C.moss, { roughness: 0.86 });
    }
    // bunga kecil putih-kuning
    for (const [x, z, y] of [[-0.2, 0.22, 0.42], [0.25, -0.14, 0.38], [0.02, 0.06, 0.5]] as Array<[number, number, number]>) {
      k.cylBetween('flower', x, y - 0.16, z, x, y, z, 0.025, 0.025, C.bambooLo, { radialSegments: 4 });
      for (let j = 0; j < 5; j++) {
        const a = (j * Math.PI * 2) / 5;
        k.ell('flower', x + Math.cos(a) * 0.055, y + 0.02, z + Math.sin(a) * 0.055, 0.05, 0.035, 0.05, j % 2 ? C.paper : C.pinkHi, { radialSegs: 5, heightSegs: 3, roughness: 0.86 });
      }
      k.ell('flower', x, y + 0.035, z, 0.04, 0.04, 0.04, C.goldHi, { radialSegs: 5, heightSegs: 3, roughness: 0.7 });
    }
    out.push(floraSwayAsset(k, mkId('prop.grass.tuft'), 'prop.grass.tuft', 'Semak Kecil', [0.8, 0.7, 0.8], {
      tuft: null, flower: 'tuft',
    }, {
      tuft: { x: 0.03, z: 0.07 },
      flower: { x: 0.04, z: 0.09 },
    }, 1.8));
  }

  // ---- Semak Tinggi (susuki) ----
  {
    const k = new NobuKit();
    k.ell('grass', 0, 0.03, 0, 0.3, 0.07, 0.28, C.moss, { radialSegs: 8, heightSegs: 4, roughness: 0.94 });
    const stems: Array<[number, number, number, number]> = [
      [0.02, 0.02, 1.0, 0.04], [-0.18, -0.08, 0.86, -0.04], [0.2, -0.12, 0.8, 0.05], [-0.22, 0.14, 0.76, -0.06],
      [0.12, 0.22, 0.88, 0.03], [-0.08, 0.24, 0.72, -0.03], [0.26, 0.06, 0.68, 0.06], [-0.28, -0.02, 0.64, -0.06],
    ];
    for (let i = 0; i < stems.length; i++) {
      const [x, z, h, lean] = stems[i];
      const tx = x * 1.6 + lean, tz = z * 1.6 + lean * 0.4;
      k.cylBetween('grass', x, 0.02, z, tx, h, tz, 0.042, 0.03, i % 2 ? C.bamboo : C.bambooLo, { radialSegments: 5, roughness: 0.84 });
      // malai bulir susuki
      k.ell('grass', tx, h + 0.02, tz, 0.11, 0.2, 0.11, i % 3 === 0 ? C.paper : C.thatch, { radialSegs: 7, heightSegs: 5, rot: [lean * 3, 0, lean * 2], roughness: 0.92 });
      for (let j = 0; j < 3; j++) k.raw('grass', 'cone', { x0: tx, y0: h + 0.08, z0: tz, x1: tx + lean * (1.8 + j * 0.5), y1: h + 0.24 + j * 0.05, z1: tz + lean * 0.6, rBot: 0.055, rTop: 0.01, radialSegments: 4 }, C.thatch, { roughness: 0.92 });
      // daun panjang melengkung
      k.raw('grass', 'cone', { x0: x * 0.6, y0: 0.12, z0: z * 0.6, x1: tx * 1.4 + (i % 2 ? 0.22 : -0.22), y1: h * 0.5, z1: tz * 1.4, rBot: 0.075, rTop: 0.012, radialSegments: 4 }, i % 2 ? C.moss : C.bamboo, { roughness: 0.86 });
    }
    out.push(floraSwayAsset(k, mkId('prop.grass.tall'), 'prop.grass.tall', 'Semak Tinggi', [0.8, 1.0, 0.8], {
      grass: null,
    }, {
      grass: { x: 0.04, z: 0.085 },
    }, 1.9));
  }

  // ---- Batu Kecil ----
  {
    const k = new NobuKit();
    k.ell('rock', 0, 0.28, 0, 0.32, 0.3, 0.3, C.stone, { radialSegs: 8, heightSegs: 5, roughness: 0.95 });
    k.box('rock', 0.16, 0.18, 0.14, 0.34, 0.34, 0.34, C.stoneHi, { bevel: 0.09, rot: [0.3, 0.5, 0.15], roughness: 0.95 });
    k.ell('rock', -0.26, 0.13, 0.16, 0.16, 0.14, 0.15, C.stoneLo, { radialSegs: 7, heightSegs: 4, roughness: 0.95 });
    k.ell('rock', 0.24, 0.12, -0.24, 0.13, 0.11, 0.13, C.stone, { radialSegs: 6, heightSegs: 4, roughness: 0.95 });
    k.ell('rock', -0.06, 0.48, -0.02, 0.24, 0.09, 0.2, C.moss, { radialSegs: 7, heightSegs: 4, roughness: 0.94 });
    k.raw('rock', 'cone', { x0: -0.2, y0: 0.05, z0: -0.16, x1: -0.26, y1: 0.32, z1: -0.18, rBot: 0.06, rTop: 0.012, radialSegments: 4 }, C.bamboo, { roughness: 0.86 });
    const a = idleAsset(k, mkId('prop.rock.small'), 'prop.rock.small', 'Batu Kecil', 'prop_static', 'prop', [
      { part: 'rock', axis: 'rotZ', amp: 0.004, freq: 0.5 },
    ]);
    out.push(fitAndGround(a, [0.8, 0.6, 0.8], { ground: true }) && a);
  }

  // ---- Gugusan Batu ----
  {
    const k = new NobuKit();
    const rocks: Array<[number, number, number, number, number, number, number, string]> = [
      [0.0, 0.48, 0.0, 0.34, 0.42, 0.32, 0.12, C.stone],
      [0.42, 0.3, 0.16, 0.26, 0.28, 0.25, 0.45, C.stoneLo],
      [-0.38, 0.26, 0.22, 0.25, 0.25, 0.24, -0.4, C.stoneHi],
      [0.08, 0.2, 0.42, 0.2, 0.2, 0.18, 0.2, C.stone],
      [-0.22, 0.16, -0.36, 0.2, 0.16, 0.2, 0.6, C.stoneLo],
    ];
    for (const [x, y, z, rx, ry, rz, rot, col] of rocks) {
      k.box('rock', x, y, z, rx * 2.2, ry * 2, rz * 2.2, col, { bevel: Math.min(rx, ry) * 0.45, rot: [rot, rot * 0.7, rot * 0.4], roughness: 0.95 });
      k.ell('rock', x - 0.04, y + ry * 0.75, z - 0.03, rx * 0.72, ry * 0.28, rz * 0.7, C.moss, { radialSegs: 7, heightSegs: 4, roughness: 0.94 });
    }
    // rumput celah
    for (let i = 0; i < 5; i++) {
      const a = i * 1.3;
      k.raw('rock', 'cone', { x0: Math.cos(a) * 0.42, y0: 0.06, z0: Math.sin(a) * 0.35, x1: Math.cos(a) * 0.62, y1: 0.34, z1: Math.sin(a) * 0.52, rBot: 0.06, rTop: 0.012, radialSegments: 4 }, i % 2 ? C.bamboo : C.moss, { roughness: 0.86 });
    }
    const a = idleAsset(k, mkId('prop.rock.cluster'), 'prop.rock.cluster', 'Gugusan Batu', 'prop_static', 'prop', [
      { part: 'rock', axis: 'rotZ', amp: 0.003, freq: 0.45 },
    ]);
    out.push(fitAndGround(a, [1.2, 1.0, 1.2], { ground: true }) && a);
  }

  // ---- Bongkahan Batu ----
  {
    const k = new NobuKit();
    k.box('rock', 0, 0.66, 0, 1.42, 1.2, 1.26, C.stone, { bevel: 0.22, rot: [0.12, 0.35, 0.08], roughness: 0.95 });
    k.box('rock', -0.28, 0.46, 0.38, 0.86, 0.82, 0.74, C.stoneLo, { bevel: 0.17, rot: [-0.2, -0.3, 0.15], roughness: 0.95 });
    k.box('rock', 0.32, 0.42, -0.28, 0.82, 0.76, 0.86, C.stoneHi, { bevel: 0.17, rot: [0.25, 0.5, -0.12], roughness: 0.95 });
    k.box('rock', 0.18, 1.22, 0.08, 0.7, 0.46, 0.6, C.stone, { bevel: 0.14, rot: [0.3, 0.2, 0.18], roughness: 0.95 });
    // lumut & retakan
    k.ell('rock', -0.12, 1.23, -0.1, 0.48, 0.13, 0.38, C.moss, { radialSegs: 8, heightSegs: 4, roughness: 0.94 });
    k.ell('rock', 0.42, 0.66, 0.2, 0.24, 0.1, 0.2, C.moss, { radialSegs: 7, heightSegs: 4, roughness: 0.94 });
    for (const [x, y, z, ry, sy, sz] of [[0.08, 0.8, 0.615, 0.15, 0.06, 0.66], [-0.15, 0.42, 0.68, -0.22, 0.05, 0.42], [0.5, 0.62, -0.52, 0.38, 0.055, 0.48]] as Array<[number, number, number, number, number, number]>) {
      k.pbox('rock', x, y, z, 0.035, sy, sz, C.stoneLo, { rot: [0.15, ry, 0.1], roughness: 0.96 });
    }
    // batu kecil & rumput di kaki
    for (const [x, z, r] of [[0.78, 0.38, 0.24], [-0.72, -0.35, 0.2], [0.42, -0.72, 0.18]] as Array<[number, number, number]>) {
      k.box('rock', x, r * 0.72, z, r * 2, r * 1.5, r * 1.9, C.stoneLo, { bevel: r * 0.4, rot: [0.2, x * 2, 0.1], roughness: 0.95 });
    }
    for (let i = 0; i < 4; i++) {
      const a = i * 1.7 + 0.4;
      k.raw('rock', 'cone', { x0: Math.cos(a) * 0.76, y0: 0.06, z0: Math.sin(a) * 0.7, x1: Math.cos(a) * 0.95, y1: 0.48, z1: Math.sin(a) * 0.86, rBot: 0.08, rTop: 0.015, radialSegments: 4 }, i % 2 ? C.bamboo : C.moss, { roughness: 0.86 });
    }
    const a = idleAsset(k, mkId('prop.rock.boulder'), 'prop.rock.boulder', 'Bongkahan Batu', 'prop_static', 'prop', [
      { part: 'rock', axis: 'rotZ', amp: 0.002, freq: 0.4 },
    ]);
    out.push(fitAndGround(a, [1.8, 1.6, 1.8], { ground: true }) && a);
  }

  // ---- FX Api ----
  {
    const k = new NobuKit();
    // kayu bakar
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI) / 3 + 0.2;
      k.cylBetween('logs', Math.cos(a) * 0.3, 0.09, Math.sin(a) * 0.24, -Math.cos(a) * 0.3, 0.12, -Math.sin(a) * 0.24, 0.075, 0.065, i % 2 ? C.woodLo : C.wood, { radialSegments: 6, roughness: 0.86 });
    }
    for (let i = 0; i < 5; i++) k.ell('logs', Math.cos(i * 1.3) * 0.22, 0.14, Math.sin(i * 1.3) * 0.2, 0.11, 0.08, 0.11, i % 2 ? C.fire : C.fireHi, { radialSegs: 5, heightSegs: 3, emissive: true, emissiveIntensity: 1.5, roughness: 0.8 });
    // lidah api utama
    k.raw('flame', 'cone', { x0: 0, y0: 0.14, z0: 0, x1: 0.03, y1: 1.16, z1: 0.02, rBot: 0.31, rTop: 0.035, radialSegments: 7 }, C.fire, { emissive: true, emissiveIntensity: 2.1, roughness: 0.55 });
    k.raw('flame', 'cone', { x0: 0.01, y0: 0.15, z0: 0.03, x1: 0.04, y1: 0.86, z1: 0.04, rBot: 0.22, rTop: 0.035, radialSegments: 6 }, C.fireHi, { emissive: true, emissiveIntensity: 2.4, roughness: 0.5 });
    k.raw('flame', 'cone', { x0: -0.16, y0: 0.15, z0: -0.02, x1: -0.25, y1: 0.74, z1: -0.05, rBot: 0.16, rTop: 0.035, radialSegments: 6 }, C.lacquerHi, { emissive: true, emissiveIntensity: 2.0, roughness: 0.58 });
    k.raw('flame', 'cone', { x0: 0.16, y0: 0.14, z0: 0.05, x1: 0.24, y1: 0.68, z1: 0.08, rBot: 0.15, rTop: 0.035, radialSegments: 6 }, C.mapleHi, { emissive: true, emissiveIntensity: 2.0, roughness: 0.58 });
    k.raw('flame', 'cone', { x0: 0, y0: 0.75, z0: -0.12, x1: 0.04, y1: 1.34, z1: -0.08, rBot: 0.13, rTop: 0.03, radialSegments: 5 }, C.fireHi, { emissive: true, emissiveIntensity: 2.3, roughness: 0.52 });
    // percikan bara
    for (const [x, y, z] of [[-0.2, 0.72, 0.16], [0.24, 0.9, -0.14], [0.08, 1.05, 0.2], [-0.12, 0.52, -0.22]] as Array<[number, number, number]>) {
      k.ell('ember', x, y, z, 0.045, 0.045, 0.045, C.fireHi, { radialSegs: 5, heightSegs: 3, emissive: true, emissiveIntensity: 2.4, roughness: 0.4 });
    }
    const a = idleAsset(k, mkId('fx.fire'), 'fx.fire', 'Api', 'prop_static', 'fx', [
      { part: 'flame', axis: 'rotZ', amp: 0.12, freq: 2.0 }, { part: 'flame', axis: 'rotX', amp: 0.08, freq: 1.6 }, { part: 'ember', axis: 'rotY', amp: 0.2, freq: 1.4 },
    ]);
    out.push(fitAndGround(a, [0.8, 1.2, 0.8], { ground: true }) && a);
  }

  // ---- FX Asap ----
  {
    const k = new NobuKit();
    const puffs: Array<[number, number, number, number, number, number]> = [
      [0.02, 0.24, 0.0, 0.26, 0.22, 0.26], [-0.12, 0.46, 0.05, 0.28, 0.22, 0.27], [0.14, 0.62, -0.04, 0.3, 0.24, 0.3], [-0.08, 0.8, 0.02, 0.26, 0.22, 0.25], [0.08, 0.92, 0.0, 0.19, 0.16, 0.19],
    ];
    for (let i = 0; i < puffs.length; i++) {
      const [x, y, z, rx, ry, rz] = puffs[i];
      k.ell('smoke', x, y, z, rx, ry, rz, i === 0 ? C.white : C.smoke, { radialSegs: 8, heightSegs: 5, opacity: 0.6 - i * 0.08, roughness: 0.96, metalness: 0, topColor: C.white, botColor: C.stoneHi });
      k.ell('smoke', x + (i % 2 ? 0.16 : -0.16), y + 0.04, z + 0.08, rx * 0.55, ry * 0.55, rz * 0.55, C.white, { radialSegs: 7, heightSegs: 4, opacity: 0.4 - i * 0.05, roughness: 0.96, metalness: 0 });
    }
    const a = idleAsset(k, mkId('fx.smoke'), 'fx.smoke', 'Asap', 'prop_static', 'fx', [
      { part: 'smoke', axis: 'rotY', amp: 0.18, freq: 0.9 }, { part: 'smoke', axis: 'rotZ', amp: 0.06, freq: 0.7 },
    ]);
    out.push(fitAndGround(a, [0.8, 1.0, 0.8], { ground: true }) && a);
  }

  return out;
}

// ================= FAUNA =================

function faunaParents(parts: P[], map: Record<string, string | null>): Record<string, string | null> {
  const names = new Set(parts.map((p) => p.part));
  const out: Record<string, string | null> = {};
  for (const n of names) out[n] = map[n] ?? null;
  return out;
}

function faunaAsset(k: NobuKit, id: string, reg: string, name: string, rigKind: string, allBones: BoneMap, allParts: Record<string, string | null>, clips: Clip[], target?: [number, number, number], floating = false): P {
  const names = new Set(k.parts.map((p) => p.part));
  const bones: BoneMap = {};
  for (const [n, b] of Object.entries(allBones)) if (names.has(n)) bones[n] = { parent: b.parent, pivot: [...b.pivot] as Pt };
  const asset: P = k.finish(id, reg, name, 'prop', rigKind, {
    combatKind: 'unarmed', partParents: faunaParents(k.parts, allParts), bones, animations: [], customAnimations: clips,
  });
  const before = measureV4Bounds(asset.parts);
  fitAndGround(asset, target, { ground: !floating });
  if (target) rescaleBones(bones, before, target, !floating);
  return asset;
}

function quadClips(parts: P[], o: { neck?: string; head?: string; tail?: string; step?: number; bob?: number } = {}): Clip[] {
  const neck = o.neck ?? 'neck', head = o.head ?? 'head', tail = o.tail ?? 'tail';
  const step = o.step ?? 0.48, bob = o.bob ?? 0.04;
  const rest = makeClip(parts, 'rest', 1.8, true, [
    { t: 0.0, rootPos: [0, 0, 0], parts: { [head]: [0, 0, 0], [neck]: [0, 0, 0], [tail]: [0, 0, 0], body: [0, 0, 0] } },
    { t: 0.33, rootPos: [0, 0.012, 0], parts: { [head]: [0.07, 0.05, 0], [neck]: [0.03, 0, 0], [tail]: [0.08, 0, 0.12], body: [0.015, 0, 0] } },
    { t: 0.67, rootPos: [0, 0, 0], parts: { [head]: [0.02, 0.02, 0], [neck]: [0.01, 0, 0], [tail]: [-0.06, 0, -0.1], body: [0.01, 0, 0] } },
    { t: 1.0, rootPos: [0, 0, 0], parts: { [head]: [0, 0, 0], [neck]: [0, 0, 0], [tail]: [0, 0, 0], body: [0, 0, 0] } },
  ]);
  const move = makeClip(parts, 'move', 0.65, true, [
    { t: 0.0, rootPos: [0, 0, 0], parts: { legFL: [-step, 0, 0], legBR: [-step, 0, 0], legFR: [step, 0, 0], legBL: [step, 0, 0], [neck]: [0.06, 0, 0], [head]: [-0.03, 0, 0], [tail]: [0.06, 0.08, 0], body: [0.02, 0, 0] } },
    { t: 0.33, rootPos: [0, bob, 0], parts: { legFL: [0, 0, 0], legBR: [0, 0, 0], legFR: [0, 0, 0], legBL: [0, 0, 0], [neck]: [0.02, 0, 0], [head]: [0, 0, 0], [tail]: [0, 0, 0], body: [0, 0, 0] } },
    { t: 0.67, rootPos: [0, 0, 0], parts: { legFL: [step, 0, 0], legBR: [step, 0, 0], legFR: [-step, 0, 0], legBL: [-step, 0, 0], [neck]: [-0.05, 0, 0], [head]: [0.03, 0, 0], [tail]: [-0.06, -0.08, 0], body: [0.02, 0, 0] } },
    { t: 1.0, rootPos: [0, bob, 0], parts: { legFL: [0, 0, 0], legBR: [0, 0, 0], legFR: [0, 0, 0], legBL: [0, 0, 0], [neck]: [0.02, 0, 0], [head]: [0, 0, 0], [tail]: [0, 0, 0], body: [0, 0, 0] } },
  ]);
  return [rest, move];
}

function birdClips(parts: P[]): Clip[] {
  const rest = makeClip(parts, 'rest', 1.8, true, [
    { t: 0.0, rootPos: [0, 0, 0], parts: { wingL: [0, 0, 0.06], wingR: [0, 0, -0.06], tail: [0, 0, 0], head: [0, 0, 0], body: [0, 0, 0] } },
    { t: 0.33, rootPos: [0, 0.025, 0], parts: { wingL: [0, 0, 0.16], wingR: [0, 0, -0.16], tail: [0.06, 0, 0.06], head: [0.04, 0.05, 0], body: [0.02, 0, 0] } },
    { t: 0.67, rootPos: [0, 0, 0], parts: { wingL: [0, 0, -0.02], wingR: [0, 0, 0.02], tail: [-0.05, 0, -0.06], head: [0.02, 0.02, 0], body: [0, 0, 0] } },
    { t: 1.0, rootPos: [0, 0, 0], parts: { wingL: [0, 0, 0.06], wingR: [0, 0, -0.06], tail: [0, 0, 0], head: [0, 0, 0], body: [0, 0, 0] } },
  ]);
  const move = makeClip(parts, 'move', 0.55, true, [
    { t: 0.0, rootPos: [0, 0.06, 0], parts: { wingL: [0, 0, 0.58], wingR: [0, 0, -0.58], tail: [0.08, 0, 0], head: [0.06, 0, 0], body: [0.03, 0, 0] } },
    { t: 0.33, rootPos: [0, 0.0, 0.02], parts: { wingL: [-0.05, 0, 0.04], wingR: [-0.05, 0, -0.04], tail: [0, 0, 0], head: [0, 0, 0], body: [-0.02, 0, 0] } },
    { t: 0.67, rootPos: [0, 0.06, 0], parts: { wingL: [0, 0, -0.46], wingR: [0, 0, 0.46], tail: [-0.08, 0, 0], head: [-0.05, 0, 0], body: [0.03, 0, 0] } },
    { t: 1.0, rootPos: [0, 0.0, 0.02], parts: { wingL: [-0.05, 0, 0.04], wingR: [-0.05, 0, -0.04], tail: [0, 0, 0], head: [0, 0, 0], body: [-0.02, 0, 0] } },
  ]);
  return [rest, move];
}

function buildFauna(themeId: string): P[] {
  const out: P[] = [];
  const mkId = (reg: string) => `${themeId}_${reg.replace(/\./g, '_')}`;

  // ---- Makhluk Darat: Tanuki (anjing rakun Jepang) ----
  {
    const k = new NobuKit();
    const fur = '#6f5c48', furHi = '#8b765c', furLo = '#433528', cream = '#d6c4a2', dark = '#2a2119';
    k.ell('body', 0, 0.5, 0, 0.25, 0.23, 0.5, fur, { radialSegs: 10, heightSegs: 7, roughness: 0.9, topColor: furHi, botColor: furLo });
    k.ell('body', 0, 0.43, 0.03, 0.21, 0.17, 0.4, cream, { radialSegs: 9, heightSegs: 6, roughness: 0.9 });
    k.cylBetween('neck', 0, 0.54, 0.34, 0, 0.66, 0.5, 0.17, 0.15, fur, { radialSegments: 9, roughness: 0.9 });
    k.ell('head', 0, 0.7, 0.6, 0.21, 0.19, 0.2, fur, { radialSegs: 10, heightSegs: 7, roughness: 0.9, topColor: furHi, botColor: furLo });
    k.ell('head', 0, 0.66, 0.76, 0.12, 0.1, 0.12, cream, { radialSegs: 8, heightSegs: 5, roughness: 0.9 });
    k.ell('head', 0, 0.68, 0.87, 0.05, 0.045, 0.045, dark, { radialSegs: 7, heightSegs: 4, roughness: 0.8 });
    for (const sx of [-1, 1]) {
      k.ell('head', sx * 0.085, 0.75, 0.775, 0.075, 0.06, 0.035, dark, { radialSegs: 7, heightSegs: 4, roughness: 0.9 });
      k.ell('head', sx * 0.085, 0.765, 0.81, 0.022, 0.022, 0.02, C.black, { radialSegs: 6, heightSegs: 3 });
      k.ell('head', sx * 0.145, 0.87, 0.52, 0.085, 0.11, 0.06, furLo, { radialSegs: 7, heightSegs: 5, roughness: 0.9 });
      k.ell('head', sx * 0.145, 0.875, 0.555, 0.05, 0.07, 0.035, cream, { radialSegs: 6, heightSegs: 4, roughness: 0.9 });
    }
    // ekor tebal bercincin
    k.tube('tail', [[0, 0.48, -0.44, 0.14], [0, 0.38, -0.66, 0.13], [0, 0.42, -0.84, 0.1], [0, 0.52, -0.95, 0.05]], fur, { radialSegments: 8, roughness: 0.92 });
    k.ell('tail', 0, 0.46, -0.85, 0.105, 0.11, 0.11, dark, { radialSegs: 8, heightSegs: 5, roughness: 0.92 });
    k.ell('tail', 0, 0.52, -0.99, 0.065, 0.07, 0.07, dark, { radialSegs: 7, heightSegs: 4, roughness: 0.92 });
    const legs: Array<[string, number, number]> = [['legFL', 0.16, 0.32], ['legFR', -0.16, 0.32], ['legBL', 0.16, -0.33], ['legBR', -0.16, -0.33]];
    for (const [name, x, z] of legs) {
      k.cylBetween(name, x, 0.0, z, x, 0.4, z, 0.065, 0.095, furLo, { radialSegments: 8, roughness: 0.9 });
      k.ell(name, x, 0.055, z + 0.05, 0.09, 0.06, 0.13, dark, { radialSegs: 7, heightSegs: 4, roughness: 0.88 });
    }
    const bones: BoneMap = {
      body: { parent: null, pivot: [0, 0.48, 0] }, neck: { parent: 'body', pivot: [0, 0.54, 0.34] }, head: { parent: 'neck', pivot: [0, 0.63, 0.48] },
      tail: { parent: 'body', pivot: [0, 0.48, -0.44] }, legFL: { parent: 'body', pivot: [0.16, 0.4, 0.32] }, legFR: { parent: 'body', pivot: [-0.16, 0.4, 0.32] },
      legBL: { parent: 'body', pivot: [0.16, 0.4, -0.33] }, legBR: { parent: 'body', pivot: [-0.16, 0.4, -0.33] },
    };
    const clips = quadClips(k.parts, { step: 0.45, bob: 0.03 });
    out.push(faunaAsset(k, mkId('fauna.ambient_ground'), 'fauna.ambient_ground', 'Makhluk Darat', 'quadruped', bones, {
      body: null, neck: 'body', head: 'neck', tail: 'body', legFL: 'body', legFR: 'body', legBL: 'body', legBR: 'body',
    }, clips, [1.0, 1.0, 1.4]));
  }

  // ---- Fauna Kecil: Kelinci liar Jepang ----
  {
    const k = new NobuKit();
    const fur = '#9a7a58', furLo = '#6c5339', cream = '#e2d4b8';
    k.ell('body', 0, 0.32, 0, 0.19, 0.18, 0.42, fur, { radialSegs: 10, heightSegs: 7, roughness: 0.9 });
    k.ell('body', 0, 0.27, 0.04, 0.15, 0.12, 0.34, cream, { radialSegs: 8, heightSegs: 5, roughness: 0.9 });
    k.cylBetween('neck', 0, 0.38, 0.3, 0, 0.44, 0.4, 0.11, 0.095, fur, { radialSegments: 8, roughness: 0.9 });
    k.ell('head', 0, 0.49, 0.46, 0.14, 0.14, 0.16, fur, { radialSegs: 9, heightSegs: 6, roughness: 0.9 });
    k.ell('head', 0, 0.45, 0.59, 0.075, 0.065, 0.07, cream, { radialSegs: 7, heightSegs: 4, roughness: 0.9 });
    k.ell('head', 0, 0.46, 0.65, 0.03, 0.025, 0.025, C.pink, { radialSegs: 6, heightSegs: 3 });
    for (const sx of [-1, 1]) {
      k.ell('head', sx * 0.065, 0.53, 0.6, 0.022, 0.026, 0.02, C.black, { radialSegs: 5, heightSegs: 3 });
      // telinga panjang
      k.tube('head', [[sx * 0.065, 0.6, 0.46, 0.055], [sx * 0.085, 0.76, 0.42, 0.05], [sx * 0.1, 0.92, 0.38, 0.04]], fur, { radialSegments: 6, roughness: 0.9 });
      k.ell('head', sx * 0.085, 0.74, 0.43, 0.028, 0.15, 0.036, C.pinkLo, { radialSegs: 6, heightSegs: 4, roughness: 0.88 });
    }
    // ekor putih di samping
    k.ell('tail', 0.3, 0.34, -0.36, 0.11, 0.11, 0.11, C.white, { radialSegs: 8, heightSegs: 5, roughness: 0.94 });
    const legs: Array<[string, number, number, number, number]> = [['legFL', 0.11, 0.28, 0.052, 0.24], ['legFR', -0.11, 0.28, 0.052, 0.24], ['legBL', 0.2, -0.25, 0.075, 0.3], ['legBR', -0.2, -0.25, 0.075, 0.3]];
    for (const [name, x, z, r, topY] of legs) {
      k.cylBetween(name, x, 0.0, z, x, topY, z, r, r * 1.3, furLo, { radialSegments: 7, roughness: 0.9 });
      k.ell(name, x, 0.045, z + 0.07, r * 1.45, 0.05, 0.14, cream, { radialSegs: 7, heightSegs: 4, roughness: 0.9 });
    }
    const bones: BoneMap = {
      body: { parent: null, pivot: [0, 0.32, 0] }, neck: { parent: 'body', pivot: [0, 0.36, 0.26] }, head: { parent: 'neck', pivot: [0, 0.42, 0.36] },
      tail: { parent: 'body', pivot: [0.24, 0.34, -0.32] }, legFL: { parent: 'body', pivot: [0.11, 0.24, 0.28] }, legFR: { parent: 'body', pivot: [-0.11, 0.24, 0.28] },
      legBL: { parent: 'body', pivot: [0.2, 0.3, -0.25] }, legBR: { parent: 'body', pivot: [-0.2, 0.3, -0.25] },
    };
    const clips = quadClips(k.parts, { step: 0.52, bob: 0.045 });
    out.push(faunaAsset(k, mkId('fauna.critter_small'), 'fauna.critter_small', 'Fauna Kecil', 'quadruped', bones, {
      body: null, neck: 'body', head: 'neck', tail: 'body', legFL: 'body', legFR: 'body', legBL: 'body', legBR: 'body',
    }, clips, [1.0, 0.6, 1.4]));
  }

  // ---- Fauna Sedang: Rusa Sika Jepang ----
  {
    const k = new NobuKit();
    const fur = '#8a5c36', furHi = '#a87548', furLo = '#5a3a21', cream = '#e5d6bb';
    k.ell('body', 0, 0.9, 0, 0.27, 0.29, 0.52, fur, { radialSegs: 10, heightSegs: 7, roughness: 0.88, topColor: furHi, botColor: furLo });
    k.ell('body', 0, 0.82, 0.03, 0.22, 0.2, 0.42, cream, { radialSegs: 9, heightSegs: 6, roughness: 0.88 });
    k.cylBetween('neck', 0, 1.02, 0.34, 0, 1.42, 0.58, 0.14, 0.095, fur, { radialSegments: 9, roughness: 0.88, topColor: furHi, botColor: furLo });
    k.ell('head', 0, 1.48, 0.68, 0.13, 0.14, 0.21, fur, { radialSegs: 9, heightSegs: 6, roughness: 0.88, topColor: furHi, botColor: furLo });
    k.ell('head', 0, 1.42, 0.85, 0.085, 0.08, 0.11, cream, { radialSegs: 7, heightSegs: 4, roughness: 0.88 });
    k.ell('head', 0, 1.44, 0.955, 0.045, 0.04, 0.04, C.black, { radialSegs: 6, heightSegs: 3 });
    for (const sx of [-1, 1]) {
      k.ell('head', sx * 0.085, 1.53, 0.87, 0.025, 0.03, 0.022, C.black, { radialSegs: 5, heightSegs: 3 });
      k.raw('head', 'cone', { x0: sx * 0.1, y0: 1.58, z0: 0.62, x1: sx * 0.2, y1: 1.7, z1: 0.55, rBot: 0.06, rTop: 0.015, radialSegments: 5 }, furLo, { roughness: 0.88 });
      // tanduk bercabang
      k.tube('head', [[sx * 0.055, 1.6, 0.66, 0.04], [sx * 0.12, 1.76, 0.62, 0.037], [sx * 0.2, 1.9, 0.58, 0.035]], C.woodPale, { radialSegments: 5, roughness: 0.86 });
      k.tube('head', [[sx * 0.12, 1.76, 0.62, 0.038], [sx * 0.06, 1.88, 0.72, 0.035]], C.woodPale, { radialSegments: 5, roughness: 0.86 });
      k.tube('head', [[sx * 0.16, 1.83, 0.6, 0.036], [sx * 0.28, 1.92, 0.6, 0.035]], C.woodPale, { radialSegments: 5, roughness: 0.86 });
    }
    // bintik putih khas rusa sika
    for (const [x, y, z] of [[0.255, 1.02, 0.16], [-0.255, 1.02, 0.16], [0.275, 0.98, -0.1], [-0.275, 0.98, -0.1], [0.25, 1.07, 0.36], [-0.25, 1.07, 0.36], [0.24, 0.92, -0.3], [-0.24, 0.92, -0.3]] as Array<[number, number, number]>) {
      k.ell('body', x, y, z, 0.045, 0.055, 0.06, cream, { radialSegs: 6, heightSegs: 4, roughness: 0.88 });
    }
    k.ell('tail', 0, 0.98, -0.52, 0.085, 0.11, 0.07, cream, { radialSegs: 7, heightSegs: 5, roughness: 0.9 });
    const legs: Array<[string, number, number]> = [['legFL', 0.16, 0.35], ['legFR', -0.16, 0.35], ['legBL', 0.16, -0.36], ['legBR', -0.16, -0.36]];
    for (const [name, x, z] of legs) {
      k.cylBetween(name, x, 0.0, z, x, 0.36, z, 0.045, 0.07, furLo, { radialSegments: 7, roughness: 0.88 });
      k.cylBetween(name, x, 0.36, z, x, 0.74, z, 0.065, 0.085, fur, { radialSegments: 8, roughness: 0.88 });
      k.cylBetween(name, x, 0.0, z, x, 0.1, z, 0.06, 0.055, C.black, { radialSegments: 7, roughness: 0.8 });
      k.ell(name, x, 0.38, z + 0.01, 0.075, 0.075, 0.075, furLo, { radialSegs: 7, heightSegs: 4, roughness: 0.88 });
    }
    const bones: BoneMap = {
      body: { parent: null, pivot: [0, 0.88, 0] }, neck: { parent: 'body', pivot: [0, 1.0, 0.3] }, head: { parent: 'neck', pivot: [0, 1.4, 0.5] },
      tail: { parent: 'body', pivot: [0, 0.98, -0.47] }, legFL: { parent: 'body', pivot: [0.16, 0.74, 0.35] }, legFR: { parent: 'body', pivot: [-0.16, 0.74, 0.35] },
      legBL: { parent: 'body', pivot: [0.16, 0.74, -0.36] }, legBR: { parent: 'body', pivot: [-0.16, 0.74, -0.36] },
    };
    const clips = quadClips(k.parts, { step: 0.44, bob: 0.035 });
    out.push(faunaAsset(k, mkId('fauna.herbivore_med'), 'fauna.herbivore_med', 'Fauna Sedang', 'quadruped', bones, {
      body: null, neck: 'body', head: 'neck', tail: 'body', legFL: 'body', legFR: 'body', legBL: 'body', legBR: 'body',
    }, clips, [1.0, 1.6, 1.4]));
  }

  // ---- Drone Pengintai: Elang Emas (terbang) ----
  {
    const k = new NobuKit();
    const brown = '#5a4026', gold = '#b98a45', goldHi = '#d9ae63', dark = '#33261a', cream = '#e2d0ac';
    k.ell('body', 0, 0.55, 0, 0.17, 0.18, 0.48, brown, { radialSegs: 10, heightSegs: 7, roughness: 0.88, topColor: gold, botColor: dark });
    k.ell('body', 0, 0.5, 0.17, 0.13, 0.14, 0.28, cream, { radialSegs: 8, heightSegs: 5, roughness: 0.88 });
    k.ell('head', 0, 0.61, 0.47, 0.14, 0.14, 0.16, gold, { radialSegs: 9, heightSegs: 6, roughness: 0.86, topColor: goldHi, botColor: brown });
    k.raw('head', 'cone', { x0: 0, y0: 0.6, z0: 0.58, x1: 0, y1: 0.52, z1: 0.8, rBot: 0.07, rTop: 0.015, radialSegments: 6 }, C.goldHi, { roughness: 0.5, metalness: 0.35 });
    for (const sx of [-1, 1]) {
      k.ell('head', sx * 0.1, 0.65, 0.52, 0.03, 0.032, 0.03, C.black, { radialSegs: 5, heightSegs: 3 });
      k.ell('head', sx * 0.102, 0.658, 0.545, 0.013, 0.013, 0.012, C.fireHi, { radialSegs: 4, heightSegs: 2, emissive: true, emissiveIntensity: 1.4 });
    }
    // sayap kiri & kanan — bulu bertingkat
    for (const side of ['L', 'R'] as const) {
      const sx = side === 'L' ? 1 : -1;
      const wp = side === 'L' ? 'wingL' : 'wingR';
      k.box(wp, sx * 0.36, 0.61, 0.06, 0.5, 0.075, 0.44, brown, { bevel: 0.03, rot: [0, sx * -0.12, sx * 0.1], roughness: 0.88 });
      k.box(wp, sx * 0.7, 0.65, -0.02, 0.5, 0.065, 0.36, gold, { bevel: 0.03, rot: [0, sx * -0.18, sx * 0.18], roughness: 0.86 });
      k.box(wp, sx * 0.96, 0.68, -0.12, 0.3, 0.055, 0.26, dark, { bevel: 0.03, rot: [0, sx * -0.25, sx * 0.24], roughness: 0.86 });
      // bulu primer belakang
      for (let j = 0; j < 5; j++) {
        const fx = sx * (0.26 + j * 0.18);
        const fy = 0.58 + (j % 2) * 0.02;
        k.box(wp, fx, fy, -0.22 - j * 0.035, 0.15, 0.045, 0.34, j % 2 ? gold : cream, { bevel: 0.02, rot: [0.08, sx * -0.18, sx * 0.08], roughness: 0.86 });
        k.box(wp, fx + sx * 0.04, fy - 0.02, -0.42 - j * 0.045, 0.11, 0.04, 0.18, dark, { bevel: 0.02, rot: [0.14, sx * -0.2, sx * 0.08], roughness: 0.86 });
      }
    }
    // ekor kipas
    for (let j = 0; j < 5; j++) {
      const a = (j - 2) * 0.18;
      k.box('tail', Math.sin(a) * 0.34, 0.53, -0.62 - Math.cos(a) * 0.12, 0.14, 0.045, 0.42, j % 2 ? dark : gold, { bevel: 0.02, rot: [0.02, -a, 0], roughness: 0.88 });
      k.pbox('tail', Math.sin(a) * 0.42, 0.52, -0.82 - Math.cos(a) * 0.12, 0.11, 0.05, 0.08, cream, { rot: [0.02, -a, 0], roughness: 0.88 });
    }
    // cakar
    for (const sx of [-1, 1]) {
      k.cylBetween('talons', sx * 0.08, 0.4, 0.12, sx * 0.09, 0.3, 0.2, 0.035, 0.035, C.goldLo, { radialSegments: 5, roughness: 0.7 });
      for (let j = 0; j < 3; j++) k.raw('talons', 'cone', { x0: sx * (0.07 + j * 0.02), y0: 0.3, z0: 0.2, x1: sx * (0.08 + j * 0.03), y1: 0.22, z1: 0.28, rBot: 0.024, rTop: 0.01, radialSegments: 4 }, dark, { roughness: 0.8 });
    }
    const bones: BoneMap = {
      body: { parent: null, pivot: [0, 0.55, 0] }, head: { parent: 'body', pivot: [0, 0.61, 0.38] },
      wingL: { parent: 'body', pivot: [0.12, 0.6, 0.05] }, wingR: { parent: 'body', pivot: [-0.12, 0.6, 0.05] },
      tail: { parent: 'body', pivot: [0, 0.54, -0.44] }, talons: { parent: 'body', pivot: [0, 0.4, 0.12] },
    };
    const clips = birdClips(k.parts);
    const a = faunaAsset(k, mkId('fauna.aerial_scout'), 'fauna.aerial_scout', 'Drone Pengintai', 'bird_flying', bones, {
      body: null, head: 'body', wingL: 'body', wingR: 'body', tail: 'body', talons: 'body',
    }, clips);
    fitAndGround(a, undefined, { ground: false });
    out.push(a);
  }

  // ---- Burung Liar: Pegar Hijau (terbang rendah) ----
  {
    const k = new NobuKit();
    const green = '#2f6b4c', greenHi = '#4c9a68', greenLo = '#1d4432', red = '#c8322c', tailCol = '#a8834b', dark = '#342418', cream = '#e6d7b8';
    k.ell('body', 0, 0.46, 0, 0.15, 0.16, 0.32, green, { radialSegs: 10, heightSegs: 7, roughness: 0.86, topColor: greenHi, botColor: greenLo });
    k.ell('body', 0, 0.41, 0.04, 0.11, 0.11, 0.23, cream, { radialSegs: 8, heightSegs: 5, roughness: 0.88 });
    k.cylBetween('head', 0, 0.56, 0.2, 0, 0.72, 0.3, 0.07, 0.06, greenHi, { radialSegments: 8, roughness: 0.84 });
    k.ell('head', 0, 0.74, 0.34, 0.09, 0.095, 0.11, green, { radialSegs: 8, heightSegs: 6, roughness: 0.84 });
    k.ell('head', 0, 0.73, 0.43, 0.06, 0.055, 0.055, greenLo, { radialSegs: 7, heightSegs: 4, roughness: 0.84 });
    k.raw('head', 'cone', { x0: 0, y0: 0.73, z0: 0.46, x1: 0, y1: 0.7, z1: 0.6, rBot: 0.035, rTop: 0.01, radialSegments: 5 }, C.goldHi, { roughness: 0.45, metalness: 0.3 });
    for (const sx of [-1, 1]) {
      k.ell('head', sx * 0.07, 0.75, 0.38, 0.035, 0.04, 0.03, red, { radialSegs: 6, heightSegs: 4, roughness: 0.8 });
      k.ell('head', sx * 0.07, 0.77, 0.42, 0.02, 0.02, 0.015, C.black, { radialSegs: 4, heightSegs: 2 });
      k.raw('head', 'cone', { x0: sx * 0.025, y0: 0.82, z0: 0.33, x1: sx * 0.05, y1: 0.92, z1: 0.3, rBot: 0.025, rTop: 0.008, radialSegments: 4 }, greenHi, { roughness: 0.84 });
    }
    // sayap pendek terangkat
    for (const side of ['L', 'R'] as const) {
      const sx = side === 'L' ? 1 : -1;
      const wp = side === 'L' ? 'wingL' : 'wingR';
      k.box(wp, sx * 0.3, 0.58, 0.02, 0.42, 0.06, 0.3, green, { bevel: 0.025, rot: [0, sx * -0.1, sx * 0.36], roughness: 0.86 });
      for (let j = 0; j < 3; j++) k.box(wp, sx * (0.24 + j * 0.12), 0.56 + j * 0.035, -0.12, 0.12, 0.045, 0.32, j % 2 ? tailCol : dark, { bevel: 0.02, rot: [0.06, sx * -0.15, sx * 0.32], roughness: 0.86 });
    }
    // ekor panjang berpalang
    for (let j = 0; j < 3; j++) {
      const ox = (j - 1) * 0.09;
      k.box('tail', ox, 0.49 + j * 0.015, -0.46, 0.1, 0.06, 0.5, tailCol, { bevel: 0.02, rot: [-0.08 + j * 0.015, (j - 1) * 0.1, 0], roughness: 0.86 });
      for (let q = 0; q < 4; q++) k.pbox('tail', ox, 0.485 + j * 0.015, -0.3 - q * 0.12, 0.105, 0.065, 0.045, q % 2 ? dark : cream, { rot: [-0.08 + j * 0.015, (j - 1) * 0.1, 0], roughness: 0.86 });
      k.box('tail', ox, 0.46 + j * 0.015, -0.74, 0.085, 0.06, 0.16, dark, { bevel: 0.018, rot: [-0.08, (j - 1) * 0.1, 0], roughness: 0.86 });
    }
    // kaki kecil terangkat
    for (const sx of [-1, 1]) {
      k.cylBetween('legs', sx * 0.07, 0.36, 0.05, sx * 0.08, 0.22, 0.12, 0.032, 0.03, C.goldLo, { radialSegments: 5, roughness: 0.75 });
      for (let j = 0; j < 2; j++) k.pbox('legs', sx * (0.06 + j * 0.04), 0.2, 0.16, 0.03, 0.035, 0.12, C.goldLo, { roughness: 0.75 });
    }
    const bones: BoneMap = {
      body: { parent: null, pivot: [0, 0.46, 0] }, head: { parent: 'body', pivot: [0, 0.58, 0.2] },
      wingL: { parent: 'body', pivot: [0.1, 0.52, 0.04] }, wingR: { parent: 'body', pivot: [-0.1, 0.52, 0.04] },
      tail: { parent: 'body', pivot: [0, 0.47, -0.28] }, legs: { parent: 'body', pivot: [0, 0.36, 0.05] },
    };
    const clips = birdClips(k.parts);
    out.push(faunaAsset(k, mkId('fauna.bird_small'), 'fauna.bird_small', 'Burung Liar', 'bird_flying', bones, {
      body: null, head: 'body', wingL: 'body', wingR: 'body', tail: 'body', legs: 'body',
    }, clips, [1.0, 1.0, 1.4]));
  }

  return out;
}

export function buildNature(themeId: string): P[] {
  return [...buildFlora(themeId), ...buildGrassRocksFx(themeId), ...buildFauna(themeId)];
}
