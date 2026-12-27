import { fitAndGround, measureV4Bounds } from '../v4/contract.ts';
import { NobuKit, C, makeClip, rescaleBones, type Clip, type BoneMap } from './kit.ts';
import type { P } from '../v4/kit.ts';

type Pt = [number, number, number];

function jpWheel(k: NobuKit, part: string, cx: number, cy: number, cz: number, r: number, thick: number, o: { wood?: string; iron?: string; hub?: string } = {}): void {
  const wood = o.wood ?? C.woodLo;
  const iron = o.iron ?? C.iron;
  const hub = o.hub ?? C.gold;
  // Ban kayu + besi
  k.cylBetween(part, cx - thick / 2, cy, cz, cx + thick / 2, cy, cz, r, r, wood, { radialSegments: 16, roughness: 0.82, metalness: 0.06 });
  k.cylBetween(part, cx - thick * 0.54, cy, cz, cx + thick * 0.54, cy, cz, r * 0.84, r * 0.84, C.wood, { radialSegments: 14, roughness: 0.8 });
  // Roda jari-jari
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI) / 3;
    k.pbox(part, cx, cy, cz, thick * 0.62, r * 1.72, r * 0.13, C.woodHi, { rot: [a, 0, 0], roughness: 0.8 });
  }
  // Sepatu besi keliling
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    k.pbox(part, cx, cy + Math.cos(a) * r * 0.97, cz + Math.sin(a) * r * 0.97, thick * 1.04, r * 0.14, r * 0.2, iron, { rot: [a, 0, 0], metalness: 0.5, roughness: 0.5 });
  }
  // Poros & tutup emas
  k.cylBetween(part, cx - thick * 0.64, cy, cz, cx + thick * 0.64, cy, cz, r * 0.27, r * 0.27, C.ironLo, { radialSegments: 12, metalness: 0.55, roughness: 0.45 });
  for (const sx of [-1, 1]) {
    k.cylBetween(part, cx + sx * thick * 0.6, cy, cz, cx + sx * (thick * 0.6 + 0.05), cy, cz, r * 0.2, r * 0.16, hub, { radialSegments: 12, metalness: 0.62, roughness: 0.36 });
    k.ell(part, cx + sx * (thick * 0.6 + 0.065), cy, cz, 0.035, r * 0.12, r * 0.12, C.goldHi, { radialSegs: 8, heightSegs: 4, metalness: 0.62, roughness: 0.32 });
  }
}

function artilleryClips(parts: P[], heavy: boolean): Clip[] {
  const wheelSpin = 2.09;
  const rest = makeClip(parts, 'rest', 1.8, true, [
    { t: 0.0, rootPos: [0, 0, 0], parts: { chassis: [0, 0, 0], gunBarrel: [0, 0, 0], mortar: [0, 0, 0], banner: [0, 0, 0.02] } },
    { t: 0.33, rootPos: [0, 0.012, 0], parts: { chassis: [0.004, 0, 0], gunBarrel: [0.008, 0, 0], mortar: [0.003, 0, 0], banner: [0, 0.02, -0.03] } },
    { t: 0.67, rootPos: [0, 0, 0], parts: { chassis: [-0.003, 0, 0], gunBarrel: [-0.006, 0, 0], mortar: [-0.002, 0, 0], banner: [0, -0.015, 0.03] } },
    { t: 1.0, rootPos: [0, 0, 0], parts: { chassis: [0, 0, 0], gunBarrel: [0, 0, 0], mortar: [0, 0, 0], banner: [0, 0, 0.02] } },
  ]);

  const move = makeClip(parts, 'move', 0.95, true, [
    { t: 0.0, rootPos: [0, 0, 0], parts: { wheelL: [0, 0, 0], wheelR: [0, 0, 0], chassis: [0.035, 0, 0], mortar: [0.01, 0, 0], gunBarrel: [0.02, 0, 0], banner: [0, 0.03, 0.02] } },
    { t: 0.33, rootPos: [0, 0.035, 0], parts: { wheelL: [wheelSpin, 0, 0], wheelR: [wheelSpin, 0, 0], chassis: [0, 0.01, 0], mortar: [0, 0, 0], gunBarrel: [-0.015, 0, 0], banner: [0, 0.07, -0.02] } },
    { t: 0.67, rootPos: [0, 0, 0], parts: { wheelL: [wheelSpin * 2, 0, 0], wheelR: [wheelSpin * 2, 0, 0], chassis: [-0.035, 0, 0], mortar: [-0.01, 0, 0], gunBarrel: [0.02, 0, 0], banner: [0, -0.02, 0.03] } },
    { t: 1.0, rootPos: [0, 0.035, 0], parts: { wheelL: [wheelSpin * 3, 0, 0], wheelR: [wheelSpin * 3, 0, 0], chassis: [0, 0.01, 0], mortar: [0, 0, 0], gunBarrel: [-0.015, 0, 0], banner: [0, 0.04, 0.02] } },
  ]);

  const attack = makeClip(parts, 'attack', heavy ? 0.95 : 0.8, false, [
    { t: 0.0, rootPos: [0, 0, 0], parts: { gunBarrel: [0, 0, 0], mortar: [0, 0, 0], chassis: [0, 0, 0], wheelL: [0, 0, 0], wheelR: [0, 0, 0], banner: [0, 0, 0] } },
    { t: 0.33, rootPos: [0, heavy ? 0.04 : 0.025, heavy ? -0.22 : -0.16], parts: { gunBarrel: [-0.1, 0, 0], mortar: [-0.06, 0, 0], chassis: [-0.035, 0, 0], wheelL: [0.18, 0, 0], wheelR: [0.18, 0, 0], banner: [0, -0.06, 0.08] } },
    { t: 0.67, rootPos: [0, heavy ? -0.03 : -0.02, heavy ? -0.38 : -0.26], parts: { gunBarrel: [heavy ? -0.24 : -0.18, 0, 0], mortar: [-0.1, 0, 0], chassis: [-0.06, 0, 0], wheelL: [0.32, 0, 0], wheelR: [0.32, 0, 0], banner: [0, 0.03, 0.09] } },
    { t: 1.0, rootPos: [0, 0, heavy ? -0.2 : -0.13], parts: { gunBarrel: [heavy ? -0.12 : -0.09, 0, 0], mortar: [-0.04, 0, 0], chassis: [-0.02, 0, 0], wheelL: [0.12, 0, 0], wheelR: [0.12, 0, 0], banner: [0, 0, 0.03] } },
  ]);
  return [rest, move, attack];
}

export function buildSiege(themeId: string): P[] {
  const out: P[] = [];
  const mkId = (reg: string) => `${themeId}_${reg.replace(/\./g, '_')}`;

  // ================= ARTILERI BERAT — Ozutsu / mortir kayu terangkat =================
  {
    const k = new NobuKit();
    const target: [number, number, number] = [4.0, 5.2, 5.6];
    const wx = 1.72, wy = 0.9, wz = 0.28;

    // Chassis kayu berat
    for (const sx of [-1, 1]) {
      k.timber('chassis', sx * 0.95, 0.86, -0.14, 0.32, 0.42, 4.36, C.wood);
      k.box('chassis', sx * 0.95, 0.59, -0.1, 0.36, 0.15, 4.2, C.woodLo, { bevel: 0.03, roughness: 0.86 });
      for (const zz of [-1.95, -0.8, 0.35, 1.55]) {
        k.ell('chassis', sx * 0.95, 0.93, zz, 0.055, 0.055, 0.055, C.gold, { radialSegs: 6, heightSegs: 4, metalness: 0.58, roughness: 0.4 });
      }
    }
    for (const zz of [-1.95, -0.75, 0.45, 1.62]) {
      k.timber('chassis', 0, 0.96, zz, 2.26, 0.24, 0.34, C.woodLo);
      k.pbox('chassis', 0, 1.095, zz, 2.34, 0.055, 0.4, C.goldLo, { metalness: 0.5, roughness: 0.5 });
    }
    k.plankFloor('chassis', 0, 1.13, 0.0, 1.82, 2.55, { thick: 0.16, color: C.wood, alongZ: true });
    // Rangka A penyangga mortir
    for (const sx of [-1, 1]) {
      k.box('mortar', sx * 0.56, 1.82, -0.18, 0.26, 2.1, 0.34, C.woodLo, { bevel: 0.035, rot: [0.56, 0, 0], roughness: 0.84 });
      k.box('mortar', sx * 0.6, 2.62, 0.68, 0.24, 1.5, 0.28, C.wood, { bevel: 0.03, rot: [-0.42, 0, 0], roughness: 0.84 });
      k.ell('mortar', sx * 0.6, 2.4, 0.12, 0.13, 0.13, 0.13, C.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.62, roughness: 0.36 });
    }
    k.box('mortar', 0, 1.34, -0.5, 1.75, 0.25, 0.42, C.woodLo, { bevel: 0.035, roughness: 0.84 });
    k.box('mortar', 0, 1.95, -0.7, 1.5, 0.26, 0.38, C.wood, { bevel: 0.035, roughness: 0.84 });
    k.cylBetween('mortar', -0.78, 2.18, -0.36, 0.78, 2.18, -0.36, 0.25, 0.25, C.iron, { radialSegments: 12, metalness: 0.55, roughness: 0.45 });
    for (const sx of [-1, 1]) k.cylBetween('mortar', sx * 0.78, 2.18, -0.36, sx * 0.92, 2.18, -0.36, 0.29, 0.29, C.gold, { radialSegments: 12, metalness: 0.62, roughness: 0.36 });
    // Roda besar
    jpWheel(k, 'wheelL', wx, wy, wz, 0.88, 0.34);
    jpWheel(k, 'wheelR', -wx, wy, wz, 0.88, 0.34);

    // Massa berat di belakang (-Z): tumpukan bola batu + peti amunisi
    k.box('ammoStack', 0, 0.54, -2.72, 1.52, 0.86, 1.0, C.woodLo, { bevel: 0.045, roughness: 0.84 });
    k.pbox('ammoStack', 0, 0.98, -2.72, 1.62, 0.08, 1.1, C.iron, { metalness: 0.5, roughness: 0.5 });
    for (const sx of [-1, 1]) k.pbox('ammoStack', sx * 0.55, 0.56, -2.7, 0.08, 0.8, 1.02, C.iron, { metalness: 0.5, roughness: 0.5 });
    k.ell('ammoStack', 0, 0.76, -2.22, 0.1, 0.12, 0.06, C.goldHi, { radialSegs: 8, heightSegs: 5, metalness: 0.62 });
    // piramida bola batu (pemberat & amunisi)
    const stones: Array<[number, number, number]> = [
      [-0.38, 1.18, -2.75], [0.0, 1.18, -2.78], [0.38, 1.18, -2.75],
      [-0.19, 1.48, -2.74], [0.19, 1.48, -2.74], [0.0, 1.78, -2.75],
    ];
    for (const [sx, sy, sz] of stones) k.ell('ammoStack', sx, sy, sz, 0.21, 0.21, 0.21, C.stone, { radialSegs: 8, heightSegs: 5, roughness: 0.94 });
    for (let i = 0; i < 2; i++) {
      k.box('ammoStack', -0.72 + i * 0.36, 0.32, -3.1, 0.3, 0.34, 0.34, C.wood, { bevel: 0.035, roughness: 0.82 });
      k.pbox('ammoStack', -0.72 + i * 0.36, 0.36, -3.1, 0.32, 0.06, 0.36, C.iron, { metalness: 0.45 });
    }

    // Laras mortir terangkat tinggi ke +Z
    const bx0 = 0, by0 = 1.35, bz0 = -1.05;
    const bx1 = 0, by1 = 4.55, bz1 = 1.82;
    k.cylBetween('gunBarrel', bx0, by0, bz0, bx1, by1, bz1, 0.36, 0.245, C.iron, { radialSegments: 14, roughness: 0.42, metalness: 0.62 });
    for (const t of [0.12, 0.34, 0.58, 0.82]) {
      const px = bx0 + (bx1 - bx0) * t, py = by0 + (by1 - by0) * t, pz = bz0 + (bz1 - bz0) * t;
      const qx = bx0 + (bx1 - bx0) * (t + 0.022), qy = by0 + (by1 - by0) * (t + 0.022), qz = bz0 + (bz1 - bz0) * (t + 0.022);
      const rr = 0.36 + (0.245 - 0.36) * t + 0.045;
      k.cylBetween('gunBarrel', px, py, pz, qx, qy, qz, rr, rr, C.goldLo, { radialSegments: 14, metalness: 0.62, roughness: 0.4 });
    }
    // Mulut laras melebar + lubang gelap
    const dx = bx1 - bx0, dy = by1 - by0, dz = bz1 - bz0;
    const L = Math.hypot(dx, dy, dz);
    const ux = dx / L, uy = dy / L, uz = dz / L;
    k.cylBetween('gunBarrel', bx1 - ux * 0.12, by1 - uy * 0.12, bz1 - uz * 0.12, bx1 + ux * 0.14, by1 + uy * 0.14, bz1 + uz * 0.14, 0.385, 0.41, C.gold, { radialSegments: 16, metalness: 0.64, roughness: 0.34 });
    k.cylBetween('gunBarrel', bx1 + ux * 0.15, by1 + uy * 0.15, bz1 + uz * 0.15, bx1 + ux * 0.16, by1 + uy * 0.16, bz1 + uz * 0.16, 0.31, 0.31, C.black, { radialSegments: 16, roughness: 0.7 });
    // Breech + kupu-kupu emas
    k.ell('gunBarrel', bx0 - 0.06, by0 - 0.02, bz0 - 0.04, 0.39, 0.38, 0.34, C.ironLo, { radialSegs: 12, heightSegs: 6, metalness: 0.58, roughness: 0.46 });
    k.ell('gunBarrel', 0, by0 + 0.36, bz0 + 0.26, 0.17, 0.17, 0.07, C.goldHi, { radialSegs: 10, heightSegs: 5, metalness: 0.64, roughness: 0.34 });
    // Tali tambang merah melilit laras
    for (const t of [0.46, 0.5]) {
      const px = bx0 + (bx1 - bx0) * t, py = by0 + (by1 - by0) * t, pz = bz0 + (bz1 - bz0) * t;
      k.torus('gunBarrel', px, py, pz, 0.325, 0.05, C.lacquerHi, { rot: [1.08, 0, 0], roughness: 0.86 });
    }

    const parts = k.parts;
    const clips = artilleryClips(parts, true);
    const bones: BoneMap = {
      chassis: { parent: null, pivot: [0, 0.95, 0] },
      wheelL: { parent: 'chassis', pivot: [wx, wy, wz] },
      wheelR: { parent: 'chassis', pivot: [-wx, wy, wz] },
      mortar: { parent: 'chassis', pivot: [0, 1.25, -0.35] },
      gunBarrel: { parent: 'mortar', pivot: [0, 2.18, -0.36] },
      ammoStack: { parent: 'chassis', pivot: [0, 0.55, -2.7] },
    };
    const asset: P = k.finish(mkId('siege.heavy_artillery'), 'siege.heavy_artillery', 'Artileri Berat', 'siege', 'vehicle_wheeled', {
      combatKind: 'unarmed',
      partParents: { chassis: null, wheelL: 'chassis', wheelR: 'chassis', mortar: 'chassis', gunBarrel: 'mortar', ammoStack: 'chassis' },
      bones, animations: [], customAnimations: clips,
    });
    const before = measureV4Bounds(asset.parts);
    fitAndGround(asset, target, { ground: true });
    rescaleBones(bones, before, target, true);
    out.push(asset);
  }

  // ================= ARTILERI LURUS — meriam lapangan laras lurus +Z =================
  {
    const k = new NobuKit();
    const target: [number, number, number] = [4.0, 2.4, 5.0];
    const wx = 1.72, wy = 0.73, wz = 0.38;

    // Rangka meriam
    for (const sx of [-1, 1]) {
      k.timber('chassis', sx * 0.92, 0.68, -0.12, 0.28, 0.32, 4.0, C.wood);
      k.box('chassis', sx * 0.92, 0.48, -0.1, 0.32, 0.13, 3.86, C.woodLo, { bevel: 0.028, roughness: 0.86 });
    }
    for (const zz of [-1.85, -0.55, 0.75, 1.65]) k.timber('chassis', 0, 0.72, zz, 2.05, 0.22, 0.28, C.woodLo);
    // Ekor lavet memanjang ke -Z (massa berat)
    k.box('chassis', 0, 0.55, -2.05, 0.38, 0.28, 1.45, C.woodLo, { bevel: 0.035, rot: [0.04, 0, 0], roughness: 0.84 });
    k.pbox('chassis', 0, 0.5, -2.72, 0.7, 0.18, 0.38, C.wood, { bevel: 0.03, roughness: 0.84 });
    // Pipi lavet (cheeks) merah dengan paku emas
    for (const sx of [-1, 1]) {
      k.box('chassis', sx * 0.52, 1.02, -0.18, 0.16, 0.62, 1.72, C.lacquer, { bevel: 0.03, roughness: 0.55, metalness: 0.25 });
      k.pbox('chassis', sx * 0.61, 1.06, -0.18, 0.04, 0.42, 1.5, C.gold, { metalness: 0.55, roughness: 0.4, rot: [0, 0, 0] });
      for (const zz of [-0.85, -0.25, 0.35]) {
        k.ell('chassis', sx * 0.61, 1.02, zz, 0.045, 0.045, 0.045, C.goldHi, { radialSegs: 6, heightSegs: 4, metalness: 0.62 });
      }
    }
    // Roda
    jpWheel(k, 'wheelL', wx, wy, wz, 0.73, 0.3, { hub: C.gold });
    jpWheel(k, 'wheelR', -wx, wy, wz, 0.73, 0.3, { hub: C.gold });

    // Amunisi & pemberat di belakang (-Z)
    k.box('ammoStack', 0, 0.42, -2.48, 1.18, 0.7, 0.72, C.wood, { bevel: 0.04, roughness: 0.82 });
    k.pbox('ammoStack', 0, 0.78, -2.48, 1.24, 0.07, 0.78, C.iron, { metalness: 0.5, roughness: 0.5 });
    for (const sx of [-1, 1]) k.pbox('ammoStack', sx * 0.44, 0.43, -2.48, 0.07, 0.62, 0.74, C.iron, { metalness: 0.5 });
    k.ell('ammoStack', 0, 0.55, -2.08, 0.07, 0.09, 0.05, C.goldHi, { radialSegs: 8, heightSegs: 5, metalness: 0.62 });
    // bola meriam besi
    const balls: Array<[number, number, number]> = [[-0.3, 1.02, -2.48], [0.0, 1.02, -2.5], [0.3, 1.02, -2.48], [-0.15, 1.26, -2.49], [0.15, 1.26, -2.49]];
    for (const [sx, sy, sz] of balls) k.ell('ammoStack', sx, sy, sz, 0.158, 0.158, 0.158, C.ironLo, { radialSegs: 8, heightSegs: 5, metalness: 0.55, roughness: 0.48 });
    // tong bubuk mesiu
    k.cyl('ammoStack', 0.58, 0.18, -2.25, 0.2, 0.2, 0.42, C.woodLo, { radialSegments: 10, roughness: 0.8 });
    k.cylBetween('ammoStack', 0.58, 0.36, -2.25, 0.58, 0.42, -2.25, 0.215, 0.215, C.iron, { radialSegments: 10, metalness: 0.5 });
    k.cyl('ammoStack', -0.58, 0.18, -2.28, 0.2, 0.2, 0.42, C.woodLo, { radialSegments: 10, roughness: 0.8 });
    k.cylBetween('ammoStack', -0.58, 0.36, -2.28, -0.58, 0.42, -2.28, 0.215, 0.215, C.iron, { radialSegments: 10, metalness: 0.5 });

    // Laras lurus +Z
    k.cylBetween('gunBarrel', 0, 1.22, -1.12, 0, 1.22, 2.14, 0.3, 0.22, C.iron, { radialSegments: 14, roughness: 0.4, metalness: 0.64 });
    for (const zz of [-0.7, -0.05, 0.6, 1.2, 1.75]) {
      const rr = 0.3 + (0.22 - 0.3) * ((zz + 1.12) / 3.26) + 0.04;
      k.cylBetween('gunBarrel', 0, 1.22, zz - 0.035, 0, 1.22, zz + 0.035, rr, rr, C.goldLo, { radialSegments: 14, metalness: 0.62, roughness: 0.38 });
    }
    // Muzzle mekar + cincin emas + lubang laras
    k.cylBetween('gunBarrel', 0, 1.22, 2.06, 0, 1.22, 2.24, 0.31, 0.33, C.gold, { radialSegments: 16, metalness: 0.65, roughness: 0.34 });
    k.cylBetween('gunBarrel', 0, 1.22, 2.245, 0, 1.22, 2.26, 0.26, 0.26, C.black, { radialSegments: 16, roughness: 0.7 });
    // Breech + knob
    k.ell('gunBarrel', 0, 1.22, -1.18, 0.32, 0.31, 0.22, C.ironLo, { radialSegs: 12, heightSegs: 6, metalness: 0.58, roughness: 0.46 });
    k.ell('gunBarrel', 0, 1.22, -1.36, 0.13, 0.13, 0.17, C.goldHi, { radialSegs: 8, heightSegs: 5, metalness: 0.65, roughness: 0.34 });
    // Trunnion + mon emas di sisi pipi lavet
    k.cylBetween('gunBarrel', -0.68, 1.22, -0.22, 0.68, 1.22, -0.22, 0.23, 0.23, C.iron, { radialSegments: 12, metalness: 0.56 });
    for (const sx of [-1, 1]) k.ell('gunBarrel', sx * 0.62, 1.22, -0.22, 0.09, 0.16, 0.16, C.goldHi, { radialSegs: 8, heightSegs: 5, metalness: 0.64 });

    // Panji nobori di ekor untuk tinggi 2.4 m
    k.nobori('banner', -1.38, 0.22, -1.78, 2.08, 0.4, 1.05, C.crimson, { mon: C.paper, stripe: C.gold });

    const parts = k.parts;
    const clips = artilleryClips(parts, false);
    const bones: BoneMap = {
      chassis: { parent: null, pivot: [0, 0.7, 0] },
      wheelL: { parent: 'chassis', pivot: [wx, wy, wz] },
      wheelR: { parent: 'chassis', pivot: [-wx, wy, wz] },
      gunBarrel: { parent: 'chassis', pivot: [0, 1.22, -0.22] },
      ammoStack: { parent: 'chassis', pivot: [0, 0.45, -2.45] },
      banner: { parent: 'chassis', pivot: [-1.38, 0.22, -1.78] },
    };
    const asset: P = k.finish(mkId('siege.direct_artillery'), 'siege.direct_artillery', 'Artileri Lurus', 'siege', 'vehicle_wheeled', {
      combatKind: 'unarmed',
      partParents: { chassis: null, wheelL: 'chassis', wheelR: 'chassis', gunBarrel: 'chassis', ammoStack: 'chassis', banner: 'chassis' },
      bones, animations: [], customAnimations: clips,
    });
    const before = measureV4Bounds(asset.parts);
    fitAndGround(asset, target, { ground: true });
    rescaleBones(bones, before, target, true);
    out.push(asset);
  }

  return out;
}
