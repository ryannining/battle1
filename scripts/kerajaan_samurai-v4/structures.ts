/** Kerajaan Samurai — walls, gatehouse & buildings (15 assets). */
import { SamuraiKit, PAL, TEX } from './kit.ts';
import { polyRect, polyCircle, polyPolygon } from '../v4/kit.ts';

type O = Record<string, any>;

const STATIC_EXTRA = { animations: [], customAnimations: [] as any[] };

/** Sloped pagoda roof with ridge along Z (contour in X-Y extruded along Z). */
function roofZ(k: SamuraiKit, part: string, cx: number, yBase: number, cz: number, width: number, depth: number, rise: number, o: { overhang?: number; color?: string; cap?: string; curve?: number } = {}): void {
  const over = o.overhang ?? 0.5;
  const hw = (width + over * 2) / 2;
  const c = o.curve ?? 0.3;
  const contour: [number, number][] = [
    [-hw, 0], [-hw * 0.55, rise * c], [0, rise], [hw * 0.55, rise * c], [hw, 0],
  ];
  k.polyExtrude(part, contour, depth + over * 2, o.color ?? PAL.tile, {
    axis: 'z', pos: [cx, yBase, cz], texture: TEX.tile, roughness: 0.68, metalness: 0.22,
  });
  k.box(part, cx, yBase + rise + 0.05, cz, 0.22, 0.14, depth + over * 2 + 0.16, o.cap ?? PAL.gold, { bevel: 0.03, metalness: 0.6, roughness: 0.35 });
}

/** White plaster wall bay with timber frame + shoji window. */
function wallBay(k: SamuraiKit, part: string, cx: number, y0: number, cz: number, w: number, h: number, d: number, o: { axis?: 'x' | 'z'; windows?: number; windowGlow?: boolean } = {}): void {
  const axis = o.axis ?? 'x';
  const sx = axis === 'x' ? w : d;
  const sz = axis === 'x' ? d : w;
  k.box(part, cx, y0 + h / 2, cz, sx, h, sz, PAL.plaster, { bevel: 0.03, texture: TEX.plaster, roughness: 0.82, metalness: 0.02 });
  // timber sill/top beams
  k.box(part, cx, y0 + 0.08, cz, sx + 0.06, 0.16, sz + 0.06, PAL.woodDark, { bevel: 0.02, texture: TEX.woodFine, roughness: 0.75 });
  k.box(part, cx, y0 + h - 0.08, cz, sx + 0.06, 0.16, sz + 0.06, PAL.woodDark, { bevel: 0.02, texture: TEX.woodFine, roughness: 0.75 });
  // vertical posts along the long face
  const len = axis === 'x' ? w : d;
  const n = Math.max(2, Math.round(len / 2.0) + 1);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1) - 0.5;
    const px = axis === 'x' ? cx + t * (w - 0.1) : cx;
    const pz = axis === 'x' ? cz : cz + t * (d - 0.1);
    const psx = axis === 'x' ? 0.16 : sx + 0.08;
    const psz = axis === 'x' ? sz + 0.08 : 0.16;
    k.box(part, px, y0 + h / 2, pz, psx, h, psz, PAL.woodDark, { bevel: 0.02, texture: TEX.woodFine, roughness: 0.75 });
  }
  const wins = o.windows ?? 0;
  for (let i = 0; i < wins; i++) {
    const t = (i + 0.5) / wins - 0.5;
    const ww = Math.min(1.0, len / wins * 0.5);
    if (axis === 'x') {
      k.box(part, cx + t * w, y0 + h * 0.55, cz + sz / 2 + 0.02, ww, h * 0.42, 0.08, PAL.woodDark, { bevel: 0.02 });
      k.pbox(part, cx + t * w, y0 + h * 0.55, cz + sz / 2 + 0.07, ww - 0.12, h * 0.42 - 0.12, 0.04, o.windowGlow ? PAL.fire : PAL.cloth, { ...(o.windowGlow ? { emissive: true, emissiveIntensity: 1.2 } : {}), roughness: 0.8 });
      for (let j = -1; j <= 1; j++) k.pbox(part, cx + t * w + j * (ww * 0.25), y0 + h * 0.55, cz + sz / 2 + 0.09, 0.035, h * 0.42 - 0.08, 0.03, PAL.woodDark);
    } else {
      k.box(part, cx + sx / 2 + 0.02, y0 + h * 0.55, cz + t * d, 0.08, h * 0.42, ww, PAL.woodDark, { bevel: 0.02 });
      k.pbox(part, cx + sx / 2 + 0.07, y0 + h * 0.55, cz + t * d, 0.04, h * 0.42 - 0.12, ww - 0.12, o.windowGlow ? PAL.fire : PAL.cloth, { ...(o.windowGlow ? { emissive: true, emissiveIntensity: 1.2 } : {}), roughness: 0.8 });
      for (let j = -1; j <= 1; j++) k.pbox(part, cx + sx / 2 + 0.09, y0 + h * 0.55, cz + t * d + j * (ww * 0.25), 0.03, h * 0.42 - 0.08, 0.035, PAL.woodDark);
    }
  }
}

/** Fortified wall run (stone base + plaster + tiled cap + stake parapet). Built along X or Z, centered. */
function wallRun(k: SamuraiKit, part: string, cx: number, cz: number, axis: 'x' | 'z', len: number, o: { height?: number; depth?: number; stakes?: boolean; upper?: boolean } = {}): void {
  const depth = o.depth ?? 2.9;
  const hStone = 2.5;
  const hPlaster = 2.3;
  const w = axis === 'x' ? len : depth;
  const d = axis === 'x' ? depth : len;
  k.batteredStone(part, cx, cz, w, d, 0, hStone, PAL.stone, 0.84);
  // plaster wall body
  const pw = axis === 'x' ? len * 0.94 : depth * 0.72;
  const pd = axis === 'x' ? depth * 0.72 : len * 0.94;
  wallBay(k, part, cx, hStone, cz, axis === 'x' ? len * 0.94 : depth * 0.72, hPlaster, axis === 'x' ? depth * 0.72 : len * 0.94, { axis, windows: 0 });
  const yRoof = hStone + hPlaster;
  if (axis === 'x') {
    k.pagodaRoofX(part, cx, yRoof, cz, len * 0.96, depth * 0.96, 0.85, PAL.tile, { cap: PAL.gold, overhang: 0.3, curve: 0.28, texture: TEX.tile });
  } else {
    roofZ(k, part, cx, yRoof, cz, depth * 0.96, len * 0.96, 0.85, { cap: PAL.gold, overhang: 0.3, curve: 0.28 });
  }
  // parapet: wooden defensive stakes (takegaki) along the top
  if (o.stakes !== false) {
    const span = len - 1.0;
    const n = Math.max(3, Math.round(span / 0.85));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n - 0.5;
      const px = axis === 'x' ? cx + t * span : cx + (i % 2 ? 0.38 : -0.38);
      const pz = axis === 'x' ? cz + (i % 2 ? 0.38 : -0.38) : cz + t * span;
      k.cyl(part, px, yRoof + 0.5, pz, 0.07, 0.055, 1.15, PAL.wood, { radialSegments: 6, roughness: 0.75 });
      k.raw(part, 'cone', { x0: px, y0: yRoof + 1.63, z0: pz, x1: px, y1: yRoof + 1.95, z1: pz, rBot: 0.065, rTop: 0.015, radialSegments: 6 }, PAL.woodHi, { roughness: 0.7 });
    }
    // horizontal tie beam through stakes
    if (axis === 'x') k.box(part, cx, yRoof + 1.15, cz, span + 0.2, 0.12, 0.12, PAL.woodDark, { bevel: 0.02, roughness: 0.78 });
    else k.box(part, cx, yRoof + 1.15, cz, 0.12, 0.12, span + 0.2, PAL.woodDark, { bevel: 0.02, roughness: 0.78 });
  }
}

// ---------- wall.perimeter_h ----------
export function buildWallH(): O {
  const k = new SamuraiKit(301);
  wallRun(k, 'wall', 0, 0, 'x', 16.0, {});
  // corner stone pilasters + small gold finials
  for (const sx of [-1, 1]) {
    k.box('wall', sx * 7.8, 2.7, 0, 0.6, 5.2, 2.9, PAL.stoneDark, { bevel: 0.06, texture: TEX.stoneFine, roughness: 0.88 });
  }
  return k.finish('wall.perimeter_h', 'wall.perimeter_h', 'Tembok Benteng H', 'building', 'prop_static', { ...STATIC_EXTRA });
}

// ---------- wall.perimeter_v ----------
export function buildWallV(): O {
  const k = new SamuraiKit(302);
  wallRun(k, 'wall', 0, 0, 'z', 16.0, {});
  for (const sz of [-1, 1]) {
    k.box('wall', 0, 2.7, sz * 7.8, 2.9, 5.2, 0.6, PAL.stoneDark, { bevel: 0.06, texture: TEX.stoneFine, roughness: 0.88 });
  }
  return k.finish('wall.perimeter_v', 'wall.perimeter_v', 'Tembok Benteng V', 'building', 'prop_static', { ...STATIC_EXTRA });
}

// ---------- wall.corner_bastion (L-junction to +X and +Z) ----------
export function buildWallCorner(): O {
  const k = new SamuraiKit(303);
  // corner tower at (-3.4,-3.4) spanning 3.6x3.6
  const tx = -3.4, tz = -3.4;
  k.batteredStone('wall', tx, tz, 3.8, 3.8, 0, 3.4, PAL.stone, 0.82);
  wallBay(k, 'wall', tx, 3.4, tz, 3.0, 2.6, 3.0, { axis: 'x', windows: 0 });
  // upper lookout tier
  k.box('wall', tx, 6.2, tz, 2.4, 0.2, 2.4, PAL.woodDark, { bevel: 0.03, roughness: 0.78 });
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
    k.cyl('wall', tx + sx * 1.0, 6.3, tz + sz * 1.0, 0.12, 0.1, 1.1, PAL.wood, { radialSegments: 7, roughness: 0.75 });
  }
  k.box('wall', tx, 7.0, tz, 2.2, 0.9, 2.2, PAL.plaster, { bevel: 0.03, texture: TEX.plaster, roughness: 0.82 });
  k.pagodaRoofX('wall', tx, 7.45, tz, 2.4, 2.6, 0.9, PAL.tile, { cap: PAL.gold, overhang: 0.35, curve: 0.3, texture: TEX.tile });
  roofZ(k, 'wall', tx, 7.45, tz, 2.6, 2.4, 0.9, { cap: PAL.gold, overhang: 0.0 });
  k.ell('wall', tx, 8.55, tz, 0.12, 0.16, 0.12, PAL.gold, { metalness: 0.7, roughness: 0.3, radialSegs: 8, heightSegs: 5 });
  // +X wing (from tower east face to +5.2)
  const wx = 1.8, wz = -2.3, wlen = 6.8;
  k.batteredStone('wall', wx, wz, wlen, 2.9, 0, 2.5, PAL.stone, 0.84);
  wallBay(k, 'wall', wx, 2.5, wz, wlen * 0.96, 2.3, 2.1, { axis: 'x' });
  k.pagodaRoofX('wall', wx, 4.8, wz, wlen * 0.98, 2.8, 0.85, PAL.tile, { cap: PAL.gold, overhang: 0.3, curve: 0.28, texture: TEX.tile });
  for (let i = 0; i < 7; i++) {
    const px = -1.4 + i * 0.95;
    k.cyl('wall', px, 5.3, wz + (i % 2 ? 0.35 : -0.35), 0.07, 0.055, 1.15, PAL.wood, { radialSegments: 6, roughness: 0.75 });
    k.raw('wall', 'cone', { x0: px, y0: 6.43, z0: wz + (i % 2 ? 0.35 : -0.35), x1: px, y1: 6.72, z1: wz + (i % 2 ? 0.35 : -0.35), rBot: 0.065, rTop: 0.015, radialSegments: 6 }, PAL.woodHi, { roughness: 0.7 });
  }
  // +Z wing (from tower south face to +5.2)
  const zx = -2.3, zz = 1.8, zlen = 6.8;
  k.batteredStone('wall', zx, zz, 2.9, zlen, 0, 2.5, PAL.stone, 0.84);
  wallBay(k, 'wall', zx, 2.5, zz, 2.1, 2.3, zlen * 0.96, { axis: 'z' });
  roofZ(k, 'wall', zx, 4.8, zz, 2.8, zlen * 0.98, 0.85, { cap: PAL.gold, overhang: 0.3, curve: 0.28 });
  for (let i = 0; i < 7; i++) {
    const pz = -1.4 + i * 0.95;
    k.cyl('wall', zx + (i % 2 ? 0.35 : -0.35), 5.3, pz, 0.07, 0.055, 1.15, PAL.wood, { radialSegments: 6, roughness: 0.75 });
    k.raw('wall', 'cone', { x0: zx + (i % 2 ? 0.35 : -0.35), y0: 6.43, z0: pz, x1: zx + (i % 2 ? 0.35 : -0.35), y1: 6.72, z1: pz, rBot: 0.065, rTop: 0.015, radialSegments: 6 }, PAL.woodHi, { roughness: 0.7 });
  }
  // small banner on tower
  k.banner('banner' as any, tx + 1.2, 5.4, tz + 1.2, 1.9, 0.5, 0.8, PAL.lacquerHi, { mon: PAL.gold, dir: 1 });
  return k.finish('wall.corner_bastion', 'wall.corner_bastion', 'Menara Sudut', 'building', 'prop_static', {
    ...STATIC_EXTRA,
    partParents: { wall: null, banner: 'wall' },
    bones: { wall: { parent: null, pivot: [0, 0, 0] }, banner: { parent: 'wall', pivot: [tx + 1.2, 5.4, tz + 1.2] } },
  });
}

// ---------- wall.barricade (cheval de frise wooden stakes) ----------
export function buildBarricade(): O {
  const k = new SamuraiKit(304);
  const len = 12.4;
  // low timber sill + stone rubble base
  k.box('barricade', 0, 0.35, 0, len, 0.55, 1.5, PAL.woodDark, { bevel: 0.06, texture: TEX.wood, roughness: 0.8 });
  for (const sx of [-1, 1]) {
    // two longitudinal rails
    k.box('barricade', sx * 1.6, 2.0, 0, 0.18, 0.2, 0.18, PAL.wood, { bevel: 0.03, roughness: 0.78, rot: [0, 0, 0] });
  }
  // X-crossed logs with sharpened tips, in 8 bays along X
  const bays = 8;
  for (let i = 0; i < bays; i++) {
    const cx = -len / 2 + (i + 0.5) * (len / bays);
    for (const sz of [-1, 1]) {
      // upward diagonal sharpened stake
      k.cylBetween('barricade', cx - 0.48, 0.55, sz * 0.85, cx + 0.42, 4.35, sz * 0.55, 0.13, 0.1, PAL.wood, { radialSegments: 7, roughness: 0.76, texture: TEX.woodFine });
      k.raw('barricade', 'cone', { x0: cx + 0.42, y0: 4.35, z0: sz * 0.55, x1: cx + 0.62, y1: 5.25, z1: sz * 0.48, rBot: 0.115, rTop: 0.02, radialSegments: 7 }, PAL.woodHi, { roughness: 0.7 });
      // opposing diagonal stake (crossed)
      k.cylBetween('barricade', cx + 0.48, 0.55, -sz * 0.85, cx - 0.5, 4.1, -sz * 0.55, 0.125, 0.095, PAL.woodDark, { radialSegments: 7, roughness: 0.78, texture: TEX.woodFine });
      k.raw('barricade', 'cone', { x0: cx - 0.5, y0: 4.1, z0: -sz * 0.55, x1: cx - 0.72, y1: 4.95, z1: -sz * 0.48, rBot: 0.11, rTop: 0.02, radialSegments: 7 }, PAL.woodHi, { roughness: 0.7 });
      // rope lashing
      k.torus('barricade', cx, 2.3, sz * 0.68, 0.26, 0.045, PAL.clothDark, { rot: [0, 0, 0], roughness: 0.9 });
    }
    // cross tie between the X frames
    k.box('barricade', cx, 2.2, 0, 0.16, 0.16, 2.2, PAL.woodDark, { bevel: 0.025, roughness: 0.78 });
  }
  // iron spikes / spears tips at bottom for defence, plus two banners
  for (const sx of [-1, 1]) {
    k.polyExtrude('barricade', [[-0.55, 0], [0.55, 0], [0.3, 0.9], [-0.3, 0.9]], 0.18, PAL.lacquerDark, { axis: 'z', pos: [sx * 5.6, 0.9, 0.79], texture: TEX.woodFine, roughness: 0.7 });
    k.polyExtrude('barricade', polyCircle(0.26, 10), 0.06, PAL.gold, { axis: 'z', pos: [sx * 5.6, 1.4, 0.9], metalness: 0.65, roughness: 0.35 });
  }
  return k.finish('wall.barricade', 'wall.barricade', 'Barikade Lapangan', 'building', 'prop_static', { ...STATIC_EXTRA });
}

// ---------- structure.defense_tower (10 x 16 x 10) ----------
export function buildDefenseTower(): O {
  const k = new SamuraiKit(305);
  // stone base
  k.batteredStone('tower', 0, 0, 7.2, 7.2, 0, 3.6, PAL.stone, 0.8);
  k.box('tower', 0, 3.72, 0, 6.2, 0.24, 6.2, PAL.woodDark, { bevel: 0.04, texture: TEX.wood, roughness: 0.75 });
  // stone stair at front (+Z)
  for (let i = 0; i < 4; i++) {
    k.box('tower', 0, 0.3 + i * 0.6, 3.9 - i * 0.35, 1.8, 0.35, 0.55, PAL.stoneLight, { bevel: 0.04, texture: TEX.stoneFine, roughness: 0.88 });
  }
  // timber tower frame
  const postY0 = 3.84, postY1 = 11.4;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.box('tower', sx * 1.75, (postY0 + postY1) / 2, sz * 1.75, 0.32, postY1 - postY0, 0.32, PAL.woodDark, { bevel: 0.04, texture: TEX.woodFine, roughness: 0.78 });
  }
  // horizontal rings
  for (const y of [5.4, 7.6, 9.8, 11.35]) {
    for (const sx of [-1, 1]) {
      k.box('tower', sx * 1.75, y, 0, 0.22, 0.26, 3.7, PAL.wood, { bevel: 0.03, roughness: 0.78 });
      k.box('tower', 0, y, sx * 1.75, 3.7, 0.26, 0.22, PAL.wood, { bevel: 0.03, roughness: 0.78 });
    }
  }
  // diagonal braces
  for (const sz of [-1, 1]) {
    k.cylBetween('tower', -1.6, 5.2, sz * 1.86, 1.6, 7.3, sz * 1.86, 0.09, 0.09, PAL.wood, { radialSegments: 6 });
    k.cylBetween('tower', 1.6, 7.7, sz * 1.86, -1.6, 9.7, sz * 1.86, 0.09, 0.09, PAL.wood, { radialSegments: 6 });
  }
  for (const sx of [-1, 1]) {
    k.cylBetween('tower', sx * 1.86, 5.2, -1.6, sx * 1.86, 7.3, 1.6, 0.09, 0.09, PAL.wood, { radialSegments: 6 });
  }
  // interior platforms + ladder
  for (const y of [7.5, 9.7]) {
    k.box('tower', 0, y, 0, 3.2, 0.18, 3.2, PAL.wood, { bevel: 0.03, texture: TEX.wood, roughness: 0.78 });
  }
  for (let i = 0; i < 8; i++) {
    k.box('tower', 1.2, 4.4 + i * 0.66, 1.35, 0.7, 0.08, 0.1, PAL.woodHi, { bevel: 0.02, roughness: 0.75 });
  }
  // lookout gallery
  k.box('tower', 0, 11.45, 0, 5.4, 0.24, 5.4, PAL.woodDark, { bevel: 0.04, texture: TEX.wood, roughness: 0.78 });
  // railing
  for (let i = -2; i <= 2; i++) {
    for (const sz of [-1, 1]) {
      k.box('tower', i * 1.25, 12.05, sz * 2.55, 0.14, 1.0, 0.14, PAL.lacquer, { bevel: 0.025, roughness: 0.6 });
    }
    for (const sx of [-1, 1]) {
      k.box('tower', sx * 2.55, 12.05, i * 1.25, 0.14, 1.0, 0.14, PAL.lacquer, { bevel: 0.025, roughness: 0.6 });
    }
  }
  for (const sz of [-1, 1]) k.box('tower', 0, 12.5, sz * 2.55, 5.3, 0.12, 0.16, PAL.lacquer, { bevel: 0.025, roughness: 0.6 });
  for (const sx of [-1, 1]) k.box('tower', sx * 2.55, 12.5, 0, 0.16, 0.12, 5.3, PAL.lacquer, { bevel: 0.025, roughness: 0.6 });
  // roof posts + roof
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.box('tower', sx * 2.0, 12.9, sz * 2.0, 0.22, 1.3, 0.22, PAL.woodDark, { bevel: 0.03, roughness: 0.78 });
  }
  k.samuraiRoofX('tower', 0, 13.5, 0, 4.6, 4.6, 1.35, { overhang: 0.75, shachi: false });
  k.ell('tower', 0, 15.0, 0, 0.14, 0.16, 0.14, PAL.gold, { metalness: 0.7, roughness: 0.3, radialSegs: 8, heightSegs: 5 });
  // fire brazier on the summit
  k.cylBetween('tower', -0.55, 15.05, -0.55, 0.55, 15.05, 0.55, 0.05, 0.05, PAL.ironLo, { radialSegments: 5 });
  k.polyLathe('tower', 0, 0, [[0.26, 0.0], [0.5, 0.25], [0.55, 0.45], [0.46, 0.45], [0.3, 0.18]], PAL.iron, { y0: 14.9, radialSegments: 10, metalness: 0.55, roughness: 0.5 });
  k.ell('tower', 0, 15.45, 0, 0.42, 0.28, 0.42, PAL.ember, { emissive: true, emissiveIntensity: 2.0, radialSegs: 8, heightSegs: 5 });
  k.raw('tower', 'cone', { x0: 0, y0: 15.4, z0: 0, x1: 0, y1: 16.55, z1: 0, rBot: 0.36, rTop: 0.03, radialSegments: 8 }, PAL.fire, { emissive: true, emissiveIntensity: 2.3 });
  k.ell('tower', 0.16, 15.95, 0.1, 0.16, 0.3, 0.16, '#ffe08a', { emissive: true, emissiveIntensity: 2.4, radialSegs: 6, heightSegs: 5 });
  // banner on gallery
  k.banner('banner' as any, 2.2, 11.4, 2.2, 2.2, 0.55, 0.9, PAL.lacquerHi, { mon: PAL.gold, dir: 1 });
  // ladder/windows glow on stone base + entrance
  k.box('tower', 0, 1.4, 3.2, 1.4, 2.2, 0.3, PAL.woodDark, { bevel: 0.04, texture: TEX.woodFine, roughness: 0.75 });
  k.ell('tower', 0, 2.6, 3.4, 0.09, 0.09, 0.05, PAL.gold, { metalness: 0.6 });
  return k.finish('structure.defense_tower', 'structure.defense_tower', 'Menara Pengawas', 'building', 'prop_static', {
    ...STATIC_EXTRA,
    partParents: { tower: null, banner: 'tower' },
    bones: { tower: { parent: null, pivot: [0, 0, 0] }, banner: { parent: 'tower', pivot: [2.2, 11.4, 2.2] } },
  });
}

// ---------- structure.bridge (20 x 3.4 x 9.6) red arched bridge ----------
export function buildBridge(): O {
  const k = new SamuraiKit(306);
  const N = 12;
  const span = 16.4;
  const deckW = 8.4;
  const archY = (x: number) => 1.05 + 1.05 * Math.cos((x / 10.6) * Math.PI / 2);
  for (let i = 0; i < N; i++) {
    const x0 = -span / 2 + (i * span) / N, x1 = -span / 2 + ((i + 1) * span) / N;
    const xc = (x0 + x1) / 2;
    const y0 = archY(x0), y1 = archY(x1);
    const ang = Math.atan2(y1 - y0, x1 - x0);
    k.box('bridge', xc, (y0 + y1) / 2, 0, (x1 - x0) * 1.04, 0.26, deckW, PAL.lacquer, { bevel: 0.03, rot: [0, 0, ang], texture: TEX.wood, roughness: 0.65 });
    // ribs along the deck edges
    for (const sz of [-1, 1]) {
      k.box('bridge', xc, (y0 + y1) / 2 - 0.16, sz * (deckW / 2 - 0.18), (x1 - x0) * 1.04, 0.34, 0.26, PAL.lacquerDark, { bevel: 0.03, rot: [0, 0, ang], roughness: 0.7 });
    }
  }
  // railings: posts + rails follow arch
  for (const sz of [-1, 1]) {
    const z = sz * (deckW / 2 - 0.15);
    for (let i = 0; i <= 8; i++) {
      const x = -span / 2 - 0.2 + (i * (span + 0.4)) / 8;
      const y = archY(x);
      k.box('bridge', x, y + 0.62, z, 0.18, 1.24, 0.18, PAL.lacquer, { bevel: 0.03, roughness: 0.6 });
      k.ell('bridge', x, y + 1.3, z, 0.13, 0.13, 0.13, PAL.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.7, roughness: 0.3 });
      if (i < 8) {
        const xn = -span / 2 - 0.2 + ((i + 1) * (span + 0.4)) / 8;
        const yn = archY(xn);
        const xc = (x + xn) / 2, yc = (y + yn) / 2, ang = Math.atan2(yn - y, xn - x);
        const segL = Math.hypot(xn - x, yn - y) * 1.02;
        k.box('bridge', xc, yc + 1.02, z, segL, 0.14, 0.16, PAL.lacquerHi, { bevel: 0.025, rot: [0, 0, ang], roughness: 0.55 });
        k.box('bridge', xc, yc + 0.56, z, segL, 0.1, 0.12, PAL.lacquer, { bevel: 0.02, rot: [0, 0, ang], roughness: 0.6 });
      }
    }
  }
  // stone abutments at both ends
  for (const sx of [-1, 1]) {
    k.batteredStone('bridge', sx * 9.35, 0, 1.3, 9.4, 0, 1.0, PAL.stone, 0.86);
    k.box('bridge', sx * 9.35, 1.06, 0, 1.1, 0.16, 8.8, PAL.stoneLight, { bevel: 0.04, texture: TEX.stoneFine, roughness: 0.88 });
    // stone end posts
    for (const sz of [-1, 1]) {
      k.box('bridge', sx * 9.6, 0.7, sz * 4.0, 0.8, 1.4, 0.7, PAL.stoneDark, { bevel: 0.06, texture: TEX.stoneFine, roughness: 0.88 });
      k.ell('bridge', sx * 9.6, 1.5, sz * 4.0, 0.16, 0.2, 0.16, PAL.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.7, roughness: 0.3 });
    }
  }
  // stone piers under deck
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.cylBetween('bridge', sx * 4.2, 0, sz * 2.8, sx * 4.2, archY(sx * 4.2) - 0.2, sz * 2.8, 0.36, 0.3, PAL.stoneDark, { radialSegments: 8, texture: TEX.stoneFine, roughness: 0.9 });
  }
  // hanging lanterns at centre posts
  for (const sz of [-1, 1]) k.lantern('bridge', 0, archY(0) + 1.5, sz * (deckW / 2 - 0.15), PAL.fire, 0.9);
  return k.finish('structure.bridge', 'structure.bridge', 'Jembatan Merah', 'building', 'prop_static', { ...STATIC_EXTRA });
}

// ---------- structure.resource_field (17.2 x 1.2 x 17.2) rice paddies ----------
export function buildResourceField(): O {
  const k = new SamuraiKit(307);
  const half = 8.4;
  // earth bunds grid (3x3 paddies)
  const n = 3;
  const cell = (half * 2) / n;
  // outer border bunds
  for (const sz of [-1, 1]) k.box('field', 0, 0.15, sz * (half - 0.2), half * 2, 0.3, 0.4, '#6d5a3c', { bevel: 0.05, texture: TEX.thatch, roughness: 0.9 });
  for (const sx of [-1, 1]) k.box('field', sx * (half - 0.2), 0.15, 0, 0.4, 0.3, half * 2, '#6d5a3c', { bevel: 0.05, texture: TEX.thatch, roughness: 0.9 });
  // inner bund ridges + water + rice rows
  const rnd = k.rnd;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const cx = -half + cell * (i + 0.5);
      const cz = -half + cell * (j + 0.5);
      const inner = cell - 0.55;
      // water surface
      k.pbox('field', cx, 0.12, cz, inner, 0.06, inner, PAL.water, { roughness: 0.22, metalness: 0.15, opacity: 0.92 });
      // ridge around the paddy
      for (const sz of [-1, 1]) k.box('field', cx, 0.21, cz + sz * (cell / 2 - 0.12), cell, 0.22, 0.24, '#6d5a3c', { bevel: 0.04, roughness: 0.9, texture: TEX.thatch });
      for (const sx of [-1, 1]) k.box('field', cx + sx * (cell / 2 - 0.12), 0.21, cz, 0.24, 0.22, cell, '#6d5a3c', { bevel: 0.04, roughness: 0.9, texture: TEX.thatch });
      // rice rows
      const rows = 5;
      for (let r = 0; r < rows; r++) {
        const rz = cz - inner * 0.4 + (r * inner * 0.8) / (rows - 1);
        const stalks = 7;
        for (let s = 0; s < stalks; s++) {
          const rx = cx - inner * 0.38 + (s * inner * 0.76) / (stalks - 1) + (rnd() - 0.5) * 0.08;
          const hh = 0.34 + rnd() * 0.08;
          k.taper('field', rx, 0.14, rz + (rnd() - 0.5) * 0.06, 0.07, 0.07, 0.025, 0.025, hh, rnd() > 0.5 ? PAL.bamboo : PAL.bambooHi, { roughness: 0.85 });
        }
      }
    }
  }
  // wooden sluice gate at +Z border
  k.box('field', 2.2, 0.32, half - 0.1, 1.0, 0.64, 0.2, PAL.woodDark, { bevel: 0.03, roughness: 0.75 });
  k.box('field', 2.2, 0.34, half - 0.2, 0.76, 0.5, 0.1, PAL.wood, { bevel: 0.02, roughness: 0.75 });
  // scarecrow (kakashi) at corner rising to height ~1.2
  const scx = -6.6, scz = 6.4;
  k.cyl('field', scx, 0.1, scz, 0.06, 0.05, 1.1, PAL.woodDark, { radialSegments: 6, roughness: 0.8 });
  k.box('field', scx, 0.95, scz, 0.9, 0.07, 0.07, PAL.woodDark, { bevel: 0.02, roughness: 0.8 });
  k.box('field', scx, 0.86, scz, 0.44, 0.5, 0.22, PAL.clothDark, { bevel: 0.04, texture: TEX.fabric, roughness: 0.9 });
  k.jingasa('field', scx, 1.18, scz, '#b89a52', { scale: 0.55, brim: PAL.clothDark });
  k.pbox('field', scx - 0.55, 0.74, scz, 0.26, 0.28, 0.12, PAL.clothDark, { rot: [0, 0, 0.3], texture: TEX.fabric });
  k.pbox('field', scx + 0.55, 0.74, scz, 0.26, 0.28, 0.12, PAL.clothDark, { rot: [0, 0, -0.3], texture: TEX.fabric });
  // small tool basket
  k.polyLathe('field', 6.8, -6.6, [[0.36, 0], [0.44, 0.1], [0.46, 0.36], [0.4, 0.38]], PAL.woodHi, { radialSegments: 9, roughness: 0.8, texture: TEX.thatch });
  k.ell('field', 6.8, 0.32, -6.6, 0.3, 0.12, 0.3, PAL.gold, { roughness: 0.9 });
  return k.finish('structure.resource_field', 'structure.resource_field', 'Lahan Sumber Daya', 'building', 'prop_static', { ...STATIC_EXTRA });
}

// ---------- structure.command_hq (18.4 x 17.8 x 14.4) castle keep ----------
export function buildCommandHQ(): O {
  const k = new SamuraiKit(308);
  const C = PAL.plaster;
  // battered stone base 14.4 x 10.4, h 3.4
  k.batteredStone('hq', 0, 0, 14.2, 10.2, 0, 3.4, PAL.stone, 0.78);
  // stone stair on +Z
  for (let i = 0; i < 5; i++) {
    k.box('hq', 0, 0.34 + i * 0.68, 5.75 + (4 - i) * 0.32, 3.2, 0.4, 0.52, PAL.stoneLight, { bevel: 0.04, texture: TEX.stoneFine, roughness: 0.88 });
  }
  // gold stone corner fittings
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.box('hq', sx * 6.9, 0.35, sz * 4.9, 0.7, 0.7, 0.7, PAL.stoneDark, { bevel: 0.06, texture: TEX.stoneFine, roughness: 0.88 });
  }
  // Tier 1: y 3.4..7.4, 11.4 x 7.2
  k.box('hq', 0, 5.4, 0, 11.4, 4.0, 7.2, C, { bevel: 0.05, texture: TEX.plaster, roughness: 0.82 });
  // dark timber belt + posts
  k.box('hq', 0, 3.62, 0, 11.7, 0.28, 7.5, PAL.woodDark, { bevel: 0.03, texture: TEX.woodFine, roughness: 0.75 });
  k.box('hq', 0, 7.28, 0, 11.7, 0.28, 7.5, PAL.woodDark, { bevel: 0.03, texture: TEX.woodFine, roughness: 0.75 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box('hq', sx * 5.6, 5.4, sz * 3.5, 0.34, 4.0, 0.34, PAL.woodDark, { bevel: 0.03, roughness: 0.75 });
  for (const x of [-2.8, 0, 2.8]) { k.box('hq', x, 5.4, 3.62, 0.26, 3.8, 0.2, PAL.woodDark, { bevel: 0.02, roughness: 0.75 }); k.box('hq', x, 5.4, -3.62, 0.26, 3.8, 0.2, PAL.woodDark, { bevel: 0.02, roughness: 0.75 }); }
  wallBay(k, 'hq', 5.72, 3.9, 0, 2.4, 2.6, 2.6, { axis: 'z', windows: 0 });
  // shoji windows + glow on front
  for (const x of [-3.8, 0, 3.8]) {
    k.box('hq', x, 5.5, 3.64, 2.0, 1.9, 0.1, PAL.woodDark, { bevel: 0.02 });
    k.pbox('hq', x, 5.5, 3.7, 1.8, 1.7, 0.05, PAL.fire, { emissive: true, emissiveIntensity: 1.2 });
    for (const dx of [-0.6, 0, 0.6]) k.pbox('hq', x + dx, 5.5, 3.74, 0.06, 1.72, 0.04, PAL.woodDark);
    for (const dy of [-0.45, 0.45]) k.pbox('hq', x, 5.5 + dy, 3.74, 1.8, 0.06, 0.04, PAL.woodDark);
  }
  // veranda railing around tier 1
  for (const sz of [-1, 1]) {
    for (let i = -5; i <= 5; i++) k.box('hq', i * 1.1, 4.2, sz * 3.85, 0.12, 0.9, 0.12, PAL.lacquer, { bevel: 0.02, roughness: 0.6 });
    k.box('hq', 0, 4.6, sz * 3.85, 11.6, 0.14, 0.16, PAL.lacquer, { bevel: 0.025, roughness: 0.6 });
    k.box('hq', 0, 4.15, sz * 3.85, 11.6, 0.12, 0.66, PAL.wood, { bevel: 0.02, texture: TEX.wood, roughness: 0.75 });
  }
  for (const sx of [-1, 1]) {
    for (let i = -3; i <= 3; i++) k.box('hq', sx * 5.85, 4.2, i * 1.1, 0.12, 0.9, 0.12, PAL.lacquer, { bevel: 0.02, roughness: 0.6 });
    k.box('hq', sx * 5.85, 4.6, 0, 0.16, 0.14, 7.2, PAL.lacquer, { bevel: 0.025, roughness: 0.6 });
  }
  // Roof 1
  k.samuraiRoofX('hq', 0, 7.35, 0, 11.2, 8.2, 1.9, { overhang: 0.85, curve: 0.32, shachi: false });
  // Tier 2: y 9.05..11.7, 8.4 x 6.0
  k.box('hq', 0, 10.35, 0, 8.4, 2.7, 6.0, C, { bevel: 0.05, texture: TEX.plaster, roughness: 0.82 });
  k.box('hq', 0, 9.12, 0, 8.7, 0.24, 6.3, PAL.woodDark, { bevel: 0.03, roughness: 0.75 });
  k.box('hq', 0, 11.62, 0, 8.7, 0.24, 6.3, PAL.woodDark, { bevel: 0.03, roughness: 0.75 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box('hq', sx * 4.1, 10.35, sz * 2.9, 0.3, 2.7, 0.3, PAL.woodDark, { bevel: 0.03, roughness: 0.75 });
  for (const x of [-2.2, 2.2]) {
    k.box('hq', x, 10.4, 3.04, 1.7, 1.6, 0.1, PAL.woodDark, { bevel: 0.02 });
    k.pbox('hq', x, 10.4, 3.1, 1.5, 1.4, 0.05, PAL.fire, { emissive: true, emissiveIntensity: 1.2 });
    for (const dx of [-0.5, 0.5]) k.pbox('hq', x + dx, 10.4, 3.14, 0.05, 1.42, 0.04, PAL.woodDark);
  }
  k.samuraiRoofX('hq', 0, 11.65, 0, 8.0, 6.8, 1.7, { overhang: 0.8, curve: 0.32, shachi: false });
  // Tier 3: y 13.05..15.25, 5.2 x 4.4
  k.box('hq', 0, 14.15, 0, 5.2, 2.2, 4.4, C, { bevel: 0.05, texture: TEX.plaster, roughness: 0.82 });
  k.box('hq', 0, 13.1, 0, 5.5, 0.22, 4.7, PAL.woodDark, { bevel: 0.03, roughness: 0.75 });
  k.box('hq', 0, 15.2, 0, 5.5, 0.22, 4.7, PAL.woodDark, { bevel: 0.03, roughness: 0.75 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box('hq', sx * 2.45, 14.15, sz * 2.05, 0.26, 2.2, 0.26, PAL.woodDark, { bevel: 0.025, roughness: 0.75 });
  // gold-rimmed top windows
  for (const x of [-1.2, 1.2]) {
    k.box('hq', x, 14.2, 2.24, 1.1, 1.2, 0.08, PAL.gold, { bevel: 0.02, metalness: 0.65, roughness: 0.35 });
    k.pbox('hq', x, 14.2, 2.29, 0.86, 0.96, 0.04, PAL.fire, { emissive: true, emissiveIntensity: 1.3 });
  }
  // balcony rail tier 3
  for (const sz of [-1, 1]) {
    k.box('hq', 0, 13.65, sz * 2.6, 5.7, 0.12, 0.14, PAL.lacquer, { bevel: 0.02 });
    for (let i = -2; i <= 2; i++) k.box('hq', i * 1.3, 13.4, sz * 2.6, 0.1, 0.55, 0.1, PAL.lacquer, { bevel: 0.02 });
  }
  // roof 3 + gold shachihoko
  k.samuraiRoofX('hq', 0, 15.25, 0, 4.8, 5.0, 1.8, { overhang: 0.85, curve: 0.34, shachi: true });
  k.ell('hq', 0, 17.35, 0, 0.16, 0.22, 0.12, PAL.gold, { metalness: 0.75, roughness: 0.3, radialSegs: 8, heightSegs: 5 });
  // crescent finial at ridge center (top ~17.8)
  const cres: [number, number][] = [];
  for (let i = 0; i <= 10; i++) { const a = Math.PI * (0.1 + 0.8 * (i / 10)); cres.push([Math.cos(a) * 0.5, 0.1 + Math.sin(a) * 0.5]); }
  for (let i = 10; i >= 0; i--) { const a = Math.PI * (0.1 + 0.8 * (i / 10)); cres.push([Math.cos(a) * 0.34, 0.1 + Math.sin(a) * 0.34]); }
  k.polyExtrude('hq', cres, 0.1, PAL.gold, { axis: 'z', pos: [0, 17.1, 0], metalness: 0.75, roughness: 0.3 });
  // nobori banners in front
  for (const sx of [-1, 1]) {
    k.banner('banner' as any, sx * 8.2, 0.05, 5.0, 6.0, 0.9, 2.8, PAL.lacquer, { mon: PAL.gold, dir: 1 });
  }
  // entrance lanterns
  for (const sx of [-1, 1]) k.lantern('hq', sx * 2.3, 3.0, 5.25, PAL.fire, 1.2);
  return k.finish('structure.command_hq', 'structure.command_hq', 'Istana Utama', 'building', 'prop_static', {
    ...STATIC_EXTRA,
    partParents: { hq: null, banner: 'hq' },
    bones: { hq: { parent: null, pivot: [0, 0, 0] }, banner: { parent: 'hq', pivot: [0, 0.05, 5.0] } },
  });
}

// ---------- structure.quarters (9.2 x 7.6 x 8.4) minka house ----------
export function buildQuarters(): O {
  const k = new SamuraiKit(309);
  // stone plinth
  k.batteredStone('house', 0, -0.1, 8.4, 6.8, 0, 0.55, PAL.stone, 0.92);
  // main body
  const bx = -0.7, bz = -0.4;
  k.box('house', bx, 2.6, bz, 6.4, 4.1, 4.9, PAL.plaster, { bevel: 0.04, texture: TEX.plaster, roughness: 0.82 });
  // wood wainscot lower band
  k.box('house', bx, 1.35, bz, 6.55, 1.5, 5.05, PAL.woodDark, { bevel: 0.04, texture: TEX.wood, roughness: 0.75 });
  k.box('house', bx, 4.68, bz, 6.7, 0.22, 5.2, PAL.woodDark, { bevel: 0.03, roughness: 0.75 });
  // corner & mid posts
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box('house', bx + sx * 3.2, 2.6, bz + sz * 2.45, 0.28, 4.1, 0.28, PAL.woodDark, { bevel: 0.03, roughness: 0.75 });
  for (const x of [-1.4, 1.5]) k.box('house', bx + x, 2.6, bz + 2.45, 0.2, 4.1, 0.2, PAL.woodDark, { bevel: 0.025, roughness: 0.75 });
  // shoji sliding door + window on +Z
  const fz = bz + 2.48;
  k.box('house', bx - 1.4, 2.15, fz, 1.75, 2.25, 0.1, PAL.woodDark, { bevel: 0.025 });
  k.pbox('house', bx - 1.4, 2.15, fz + 0.06, 1.55, 2.05, 0.05, '#f2ead8', { roughness: 0.8, emissive: true, emissiveIntensity: 0.35 });
  for (let i = -1; i <= 1; i++) k.pbox('house', bx - 1.4 + i * 0.5, 2.15, fz + 0.09, 0.05, 2.05, 0.04, PAL.woodDark);
  for (let j = -2; j <= 2; j++) k.pbox('house', bx - 1.4, 2.15 + j * 0.42, fz + 0.09, 1.55, 0.05, 0.04, PAL.woodDark);
  k.box('house', bx + 1.5, 2.8, fz, 1.6, 1.3, 0.1, PAL.woodDark, { bevel: 0.02 });
  k.pbox('house', bx + 1.5, 2.8, fz + 0.06, 1.4, 1.1, 0.05, PAL.fire, { emissive: true, emissiveIntensity: 1.15 });
  for (let i = -1; i <= 1; i++) k.pbox('house', bx + 1.5 + i * 0.42, 2.8, fz + 0.09, 0.045, 1.1, 0.04, PAL.woodDark);
  // side annex (L-shape) at +X
  k.box('house', 3.35, 2.1, 1.3, 1.9, 3.1, 2.9, PAL.wood, { bevel: 0.04, texture: TEX.wood, roughness: 0.75 });
  k.box('house', 3.35, 2.1, 2.78, 1.5, 2.4, 0.1, PAL.plaster, { bevel: 0.02, texture: TEX.plaster, roughness: 0.82 });
  k.pagodaRoofX('house', 3.35, 3.65, 1.3, 1.8, 3.4, 0.85, PAL.tile, { cap: PAL.gold, overhang: 0.35, curve: 0.28, texture: TEX.tile });
  // engawa veranda along +Z
  k.box('house', bx, 0.72, bz + 3.25, 6.9, 0.2, 1.2, PAL.wood, { bevel: 0.03, texture: TEX.wood, roughness: 0.72 });
  for (let i = 0; i < 5; i++) k.box('house', bx - 3.2 + i * 1.6, 0.36, bz + 3.75, 0.22, 0.72, 0.22, PAL.woodDark, { bevel: 0.03, roughness: 0.75 });
  k.box('house', bx, 0.72, bz + 3.85, 6.9, 0.1, 0.16, PAL.woodDark, { bevel: 0.02, roughness: 0.75 });
  // big tiled roof
  k.samuraiRoofX('house', bx, 4.75, bz, 6.6, 5.6, 2.25, { overhang: 0.75, curve: 0.3, shachi: false });
  k.box('house', bx, 7.02, bz, 7.6, 0.15, 0.3, PAL.woodDark, { bevel: 0.03, roughness: 0.7 });
  // door lantern + barrel + firewood
  k.lantern('house', bx - 2.55, 2.5, fz + 0.3, PAL.fire, 1.0);
  k.polyLathe('house', 2.2, 3.0, [[0.28, 0], [0.36, 0.12], [0.36, 0.52], [0.26, 0.62]], PAL.wood, { radialSegments: 9, roughness: 0.75, texture: TEX.woodFine });
  for (const yy of [0.16, 0.46]) k.torus('house', 2.2, yy, 3.0, 0.36, 0.025, PAL.ironLo, { metalness: 0.55 });
  for (let i = 0; i < 6; i++) k.cylBetween('house', -4.2 + i * 0.12, 0.66 + (i % 2) * 0.12, 2.9, -4.2 + i * 0.12, 0.66 + (i % 2) * 0.12, 4.5, 0.1, 0.09, i % 2 ? PAL.wood : PAL.woodDark, { radialSegments: 6, roughness: 0.85 });
  // low bamboo fence
  for (let i = 0; i < 9; i++) k.cyl('house', 4.0, 0.55, -3.2 + i * 0.8, 0.05, 0.05, 1.1, PAL.bamboo, { radialSegments: 5, roughness: 0.6 });
  k.box('house', 4.0, 1.0, 0, 0.07, 0.07, 6.6, PAL.bambooHi, { bevel: 0.15, roughness: 0.6 });
  k.box('house', 4.0, 0.6, 0, 0.07, 0.07, 6.6, PAL.bambooHi, { bevel: 0.15, roughness: 0.6 });
  return k.finish('structure.quarters', 'structure.quarters', 'Rumah Sipil', 'building', 'prop_static', { ...STATIC_EXTRA });
}

// ---------- structure.barracks (12.6 x 9.6 x 8.8) ----------
export function buildBarracks(): O {
  const k = new SamuraiKit(310);
  k.batteredStone('barracks', 0, -0.2, 11.8, 7.2, 0, 0.5, PAL.stone, 0.94);
  // main hall
  const bz = -0.5;
  k.box('barracks', 0, 2.6, bz, 10.4, 4.2, 6.0, PAL.plaster, { bevel: 0.04, texture: TEX.plaster, roughness: 0.82 });
  k.box('barracks', 0, 1.3, bz, 10.55, 1.6, 6.15, PAL.woodDark, { bevel: 0.04, texture: TEX.wood, roughness: 0.75 });
  k.box('barracks', 0, 4.66, bz, 10.7, 0.24, 6.3, PAL.woodDark, { bevel: 0.03, roughness: 0.75 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box('barracks', sx * 5.15, 2.6, bz + sz * 2.95, 0.3, 4.2, 0.3, PAL.woodDark, { bevel: 0.03, roughness: 0.75 });
  for (let i = -2; i <= 2; i++) {
    k.box('barracks', i * 2.2, 2.6, bz + 2.98, 0.18, 4.2, 0.18, PAL.woodDark, { bevel: 0.025, roughness: 0.75 });
    k.box('barracks', i * 2.2, 2.6, bz - 2.98, 0.18, 4.2, 0.18, PAL.woodDark, { bevel: 0.025, roughness: 0.75 });
  }
  // side shoji windows (glow)
  for (const sx of [-1, 1]) {
    for (const z of [-1.6, 0.6]) {
      k.box('barracks', sx * 5.22, 2.8, bz + z, 0.1, 1.4, 1.7, PAL.woodDark, { bevel: 0.02 });
      k.pbox('barracks', sx * 5.25, 2.8, bz + z, 0.05, 1.2, 1.5, PAL.fire, { emissive: true, emissiveIntensity: 1.1 });
    }
  }
  // entrance (open doorway + porch)
  k.box('barracks', 0, 2.25, bz + 3.0, 3.0, 2.9, 0.14, PAL.woodDark, { bevel: 0.03 });
  k.pbox('barracks', 0, 2.2, bz + 3.04, 2.4, 2.5, 0.06, '#1a1512', { roughness: 0.95 });
  k.box('barracks', 0, 0.9, bz + 3.5, 4.6, 0.22, 1.7, PAL.wood, { bevel: 0.03, texture: TEX.wood, roughness: 0.72 });
  for (const sx of [-1, 1]) k.box('barracks', sx * 1.55, 2.2, bz + 4.2, 0.24, 3.3, 0.24, PAL.woodDark, { bevel: 0.03, roughness: 0.75 });
  // long tiled roof + porch roof
  k.samuraiRoofX('barracks', 0, 4.75, bz, 10.6, 7.0, 2.5, { overhang: 0.8, curve: 0.32, shachi: false });
  k.pagodaRoofX('barracks', 0, 4.05, bz + 3.9, 4.0, 1.6, 0.75, PAL.tile, { cap: PAL.gold, overhang: 0.4, curve: 0.3, texture: TEX.tile });
  // banners flanking entrance
  for (const sx of [-1, 1]) k.banner('banner' as any, sx * 3.7, 0.5, bz + 4.1, 5.2, 0.7, 1.9, PAL.lacquer, { mon: PAL.gold, dir: 1 });
  // training yard: weapon rack + dummies + crates
  k.box('barracks', -4.4, 0.7, 3.9, 0.2, 1.4, 0.2, PAL.woodDark, { bevel: 0.03 });
  k.box('barracks', -3.1, 0.7, 3.9, 0.2, 1.4, 0.2, PAL.woodDark, { bevel: 0.03 });
  k.box('barracks', -3.75, 1.2, 3.9, 1.5, 0.14, 0.3, PAL.wood, { bevel: 0.03, roughness: 0.75, texture: TEX.woodFine });
  for (let i = 0; i < 4; i++) {
    k.cylBetween('barracks', -4.35 + i * 0.42, 0.45, 3.95, -4.35 + i * 0.42, 2.3, 3.95, 0.045, 0.035, i % 2 ? PAL.wood : PAL.woodHi, { radialSegments: 5 });
    k.raw('barracks', 'cone', { x0: -4.35 + i * 0.42, y0: 2.3, z0: 3.95, x1: -4.35 + i * 0.42, y1: 2.7, z1: 3.95, rBot: 0.06, rTop: 0.012, radialSegments: 5 }, PAL.steelHi, { metalness: 0.7 });
  }
  for (const dx of [3.2, 4.7]) {
    k.cyl('barracks', dx, 0.5, 3.6, 0.09, 0.08, 1.5, PAL.woodDark, { radialSegments: 6, roughness: 0.8 });
    k.box('barracks', dx, 1.75, 3.6, 0.9, 0.12, 0.12, PAL.wood, { bevel: 0.03, roughness: 0.78 });
    k.box('barracks', dx, 1.45, 3.6, 0.36, 0.62, 0.3, PAL.clothDark, { bevel: 0.05, texture: TEX.fabric, roughness: 0.9 });
    k.ell('barracks', dx, 2.1, 3.6, 0.16, 0.2, 0.16, '#b89a52', { radialSegs: 8, heightSegs: 5, roughness: 0.9 });
    k.polyExtrude('barracks', polyCircle(0.18, 10), 0.06, PAL.lacquer, { axis: 'z', pos: [dx, 1.48, 3.78] });
  }
  // supply crates
  k.box('barracks', 2.9, 0.75, 0.4, 0.9, 0.7, 0.9, PAL.wood, { bevel: 0.04, texture: TEX.wood, roughness: 0.75 });
  k.box('barracks', 2.9, 1.4, 0.4, 0.7, 0.6, 0.7, PAL.woodHi, { bevel: 0.04, texture: TEX.wood, roughness: 0.75, rot: [0, 0.4, 0] });
  return k.finish('structure.barracks', 'structure.barracks', 'Barak Pasukan', 'building', 'prop_static', {
    ...STATIC_EXTRA,
    partParents: { barracks: null, banner: 'barracks' },
    bones: { barracks: { parent: null, pivot: [0, 0, 0] }, banner: { parent: 'barracks', pivot: [0, 0.5, 3.6] } },
  });
}

// ---------- structure.supply_depot (9.6 x 10.2 x 9.6) kura granary ----------
export function buildSupplyDepot(): O {
  const k = new SamuraiKit(311);
  k.batteredStone('depot', 0, 0, 8.6, 8.6, 0, 0.7, PAL.stone, 0.93);
  // tier 1 white plaster with dark wainscot
  k.box('depot', 0, 2.45, 0, 7.4, 3.5, 7.2, PAL.plaster, { bevel: 0.05, texture: TEX.plaster, roughness: 0.82 });
  k.box('depot', 0, 1.25, 0, 7.55, 1.3, 7.35, PAL.woodDark, { bevel: 0.04, texture: TEX.wood, roughness: 0.75 });
  k.box('depot', 0, 4.15, 0, 7.7, 0.22, 7.5, PAL.woodDark, { bevel: 0.03, roughness: 0.75 });
  // namako-kabe diagonal tile lines on wainscot front
  for (let i = 0; i < 6; i++) {
    k.pbox('depot', -3.0 + i * 1.2, 1.25, 3.69, 0.09, 1.3, 0.06, PAL.plaster, { rot: [0, 0, 0.6] });
  }
  // heavy door with iron bands on +Z
  k.box('depot', 0, 2.0, 3.64, 2.2, 2.9, 0.18, PAL.woodDark, { bevel: 0.04, texture: TEX.wood, roughness: 0.72 });
  for (const yy of [1.2, 2.0, 2.8]) {
    k.box('depot', 0, yy, 3.74, 2.3, 0.14, 0.08, PAL.iron, { bevel: 0.02, metalness: 0.6, roughness: 0.45 });
    for (const sx of [-0.85, -0.3, 0.3, 0.85]) k.ell('depot', sx, yy, 3.79, 0.05, 0.05, 0.03, PAL.gold, { metalness: 0.7, roughness: 0.3 });
  }
  k.polyExtrude('depot', polyCircle(0.32, 12), 0.06, PAL.gold, { axis: 'z', pos: [0, 2.55, 3.78], metalness: 0.65, roughness: 0.35 });
  k.polyExtrude('depot', polyCircle(0.2, 8), 0.05, PAL.lacquer, { axis: 'z', pos: [0, 2.55, 3.82] });
  // tier 2
  k.box('depot', 0, 5.15, 0, 6.2, 2.0, 6.0, PAL.plaster, { bevel: 0.05, texture: TEX.plaster, roughness: 0.82 });
  k.box('depot', 0, 4.14, 0, 6.5, 0.2, 6.3, PAL.woodDark, { bevel: 0.03, roughness: 0.75 });
  k.box('depot', 0, 6.12, 0, 6.5, 0.2, 6.3, PAL.woodDark, { bevel: 0.03, roughness: 0.75 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box('depot', sx * 3.02, 5.15, sz * 2.92, 0.24, 2.0, 0.24, PAL.woodDark, { bevel: 0.025, roughness: 0.75 });
  // upper barred window (glow)
  k.box('depot', 0, 5.2, 3.04, 1.7, 1.3, 0.1, PAL.woodDark, { bevel: 0.02 });
  k.pbox('depot', 0, 5.2, 3.1, 1.5, 1.1, 0.05, PAL.fire, { emissive: true, emissiveIntensity: 1.1 });
  for (const x of [-0.4, 0, 0.4]) k.pbox('depot', x, 5.2, 3.14, 0.06, 1.12, 0.04, PAL.woodDark);
  // grand tiled roof
  k.samuraiRoofX('depot', 0, 6.2, 0, 6.2, 6.8, 2.5, { overhang: 0.85, curve: 0.32, shachi: true });
  k.ell('depot', 0, 9.0, 0, 0.2, 0.2, 0.16, PAL.gold, { metalness: 0.75, roughness: 0.3, radialSegs: 8, heightSegs: 5 });
  // rice bales (tawara) stacked outside at +X front
  const bales: Array<[number, number, number, number]> = [
    [3.7, 0.4, 1.9, 0], [3.7, 0.4, 0.6, 0], [3.7, 1.02, 1.25, 0.12],
    [-3.7, 0.4, 2.2, 90], [-3.7, 0.4, 3.2, 90], [-3.7, 1.02, 2.7, 90],
  ];
  for (const [x, y, z, rot] of bales) {
    k.cylBetween('depot', x - 0.55, y, z, x + 0.55, y, z, 0.36, 0.36, '#c9a860', { radialSegments: 10, roughness: 0.88, texture: TEX.thatch });
    if (rot) k.cylBetween('depot', x, y, z - 0.55, x, y, z + 0.55, 0.36, 0.36, '#c9a860', { radialSegments: 10, roughness: 0.88, texture: TEX.thatch });
    for (const d of [-0.28, 0.28]) {
      if (!rot) k.torus('depot', x + d, y, z, 0.365, 0.03, PAL.clothDark, { rot: [0, 0, Math.PI / 2], roughness: 0.9 });
      else k.torus('depot', x, y, z + d, 0.365, 0.03, PAL.clothDark, { rot: [0, Math.PI / 2, 0], roughness: 0.9 });
    }
  }
  // ceramic jars + crates
  for (const [x, z] of [[-1.9, 4.3], [-1.2, 4.5]] as const) {
    k.polyLathe('depot', x, z, [[0.2, 0], [0.32, 0.2], [0.34, 0.45], [0.22, 0.62], [0.26, 0.72]], '#9a6a45', { radialSegments: 10, roughness: 0.55 });
  }
  k.box('depot', 2.0, 0.45, 4.3, 0.95, 0.8, 0.95, PAL.wood, { bevel: 0.04, texture: TEX.wood, roughness: 0.75 });
  k.box('depot', 2.0, 1.12, 4.3, 0.7, 0.55, 0.7, PAL.woodHi, { bevel: 0.04, texture: TEX.wood, roughness: 0.75, rot: [0, 0.5, 0] });
  return k.finish('structure.supply_depot', 'structure.supply_depot', 'Gudang Logistik', 'building', 'prop_static', { ...STATIC_EXTRA });
}

// ---------- structure.workshop (10.8 x 11.2 x 9.0) smithy ----------
export function buildWorkshop(): O {
  const k = new SamuraiKit(312);
  k.batteredStone('forge', 0, -0.3, 9.6, 7.6, 0, 0.4, PAL.stone, 0.95);
  // open smithy posts
  const postH = 4.2;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.box('forge', sx * 3.7, 0.4 + postH / 2, -0.4 + sz * 2.9, 0.3, postH, 0.3, PAL.woodDark, { bevel: 0.04, texture: TEX.woodFine, roughness: 0.78 });
  }
  // back wall + partial side wall
  k.box('forge', 0, 2.5, -3.35, 7.6, 4.2, 0.3, PAL.plaster, { bevel: 0.04, texture: TEX.plaster, roughness: 0.82 });
  k.box('forge', 0, 1.25, -3.51, 7.7, 1.5, 0.2, PAL.woodDark, { bevel: 0.03, texture: TEX.wood, roughness: 0.75 });
  k.box('forge', -3.85, 2.5, -0.4, 0.3, 4.2, 3.0, PAL.wood, { bevel: 0.04, texture: TEX.wood, roughness: 0.75 });
  // lintel beams
  for (const sz of [-1, 1]) k.box('forge', 0, 4.65, -0.4 + sz * 2.9, 8.2, 0.26, 0.26, PAL.woodDark, { bevel: 0.03, roughness: 0.75 });
  // tiled roof
  k.samuraiRoofX('forge', 0, 4.8, -0.4, 7.8, 6.4, 2.0, { overhang: 0.8, curve: 0.3, shachi: false });
  // forge hearth + glowing coals at back-left
  k.box('forge', -2.2, 0.85, -2.1, 2.6, 1.0, 1.5, PAL.stoneDark, { bevel: 0.06, texture: TEX.stoneFine, roughness: 0.88 });
  k.box('forge', -2.2, 1.38, -2.1, 2.3, 0.14, 1.2, '#2a2622', { bevel: 0.03, roughness: 0.95 });
  for (const [x, z, s] of [[-2.8, -2.1, 0.3], [-2.1, -2.0, 0.34], [-1.5, -2.2, 0.26], [-2.3, -1.8, 0.24]] as const) {
    k.ell('forge', x, 1.5, z, s, s * 0.6, s, PAL.ember, { emissive: true, emissiveIntensity: 2.0, radialSegs: 8, heightSegs: 5 });
  }
  k.raw('forge', 'cone', { x0: -2.2, y0: 1.6, z0: -2.1, x1: -2.2, y1: 2.5, z1: -2.1, rBot: 0.34, rTop: 0.04, radialSegments: 8 }, PAL.fire, { emissive: true, emissiveIntensity: 2.1 });
  // hood + chimney
  k.polySweep('forge', polyRect(1, 1, 0.08, 2), [
    { x: -2.2, y: 2.6, z: -2.4, sx: 2.6, sy: 1.5 },
    { x: -2.2, y: 3.4, z: -2.8, sx: 1.4, sy: 1.0 },
    { x: -2.2, y: 4.2, z: -3.0, sx: 1.2, sy: 0.9 },
  ], PAL.stoneDark, { roughness: 0.88, texture: TEX.stoneFine });
  k.box('forge', -2.2, 6.3, -3.35, 1.3, 4.2, 1.1, PAL.plaster, { bevel: 0.05, texture: TEX.plaster, roughness: 0.85 });
  k.box('forge', -2.2, 8.45, -3.35, 1.55, 0.22, 1.35, PAL.tile, { bevel: 0.04, texture: TEX.tile, roughness: 0.7 });
  // smoke puffs (opacity)
  for (let i = 0; i < 5; i++) {
    const t = i / 4;
    k.ell('forge', -2.2 + Math.sin(i * 2.1) * 0.4 * t, 8.8 + i * 0.62, -3.35 + Math.cos(i * 1.3) * 0.25 * t, 0.3 + t * 0.42, 0.28 + t * 0.36, 0.3 + t * 0.4, i < 2 ? '#d8d4cc' : '#c2bdb3', { opacity: 0.62 - t * 0.24, roughness: 0.95, metalness: 0, radialSegs: 8, heightSegs: 5 });
  }
  // bellows right of hearth
  k.box('forge', 0.35, 1.0, -2.25, 1.5, 0.42, 0.8, PAL.wood, { bevel: 0.05, texture: TEX.wood, roughness: 0.75 });
  k.box('forge', 0.35, 1.36, -2.25, 1.3, 0.16, 0.7, PAL.clothDark, { bevel: 0.04, texture: TEX.fabric, roughness: 0.85 });
  k.cylBetween('forge', 1.1, 1.2, -2.25, 1.35, 1.25, -2.25, 0.07, 0.05, PAL.woodDark, { radialSegments: 6 });
  k.cylBetween('forge', -0.4, 1.2, -2.25, -1.3, 1.35, -2.1, 0.08, 0.06, PAL.ironLo, { radialSegments: 6 });
  // anvil on stump with hammer
  k.cyl('forge', 0.9, 0.4, 0.4, 0.34, 0.3, 0.55, PAL.woodDark, { radialSegments: 10, roughness: 0.8, texture: TEX.woodFine });
  k.box('forge', 0.9, 1.05, 0.4, 1.1, 0.28, 0.42, PAL.iron, { bevel: 0.05, metalness: 0.55, roughness: 0.5 });
  k.box('forge', 0.34, 1.08, 0.4, 0.45, 0.2, 0.24, PAL.ironLo, { bevel: 0.04, metalness: 0.55, roughness: 0.5 });
  k.raw('forge', 'cone', { x0: 1.45, y0: 1.06, z0: 0.4, x1: 1.85, y1: 1.06, z1: 0.4, rBot: 0.11, rTop: 0.03, radialSegments: 6 }, PAL.iron, { metalness: 0.55, roughness: 0.5 });
  k.box('forge', 0.75, 1.26, 0.55, 0.14, 0.14, 0.5, PAL.woodHi, { bevel: 0.03, rot: [0, 0.5, 0], roughness: 0.7 });
  k.box('forge', 0.95, 1.3, 0.7, 0.26, 0.16, 0.16, PAL.iron, { bevel: 0.03, metalness: 0.55 });
  // weapon rack + finished blades on front-right
  k.box('forge', 2.6, 0.9, 2.2, 2.0, 0.16, 0.24, PAL.woodDark, { bevel: 0.03, roughness: 0.75 });
  for (const sx of [-1, 1]) k.box('forge', 2.6 + sx * 0.9, 0.95, 2.2, 0.18, 1.3, 0.2, PAL.wood, { bevel: 0.03, roughness: 0.75 });
  for (let i = 0; i < 3; i++) {
    k.box('forge', 2.0 + i * 0.55, 1.9, 2.2, 0.09, 0.06, 1.3, PAL.steelHi, { bevel: 0.02, metalness: 0.8, roughness: 0.3, rot: [0.15, 0, 0] });
    k.box('forge', 2.0 + i * 0.55, 1.28, 1.62, 0.1, 0.1, 0.42, PAL.ironLo, { bevel: 0.02, roughness: 0.75 });
    k.cylBetween('forge', 2.0 + i * 0.55, 1.42, 1.52, 2.0 + i * 0.55, 1.42, 1.68, 0.07, 0.07, PAL.gold, { radialSegments: 6, metalness: 0.7 });
  }
  // water trough
  k.box('forge', 3.2, 0.75, 1.1, 0.8, 0.55, 1.6, PAL.woodDark, { bevel: 0.04, texture: TEX.wood, roughness: 0.75 });
  k.pbox('forge', 3.2, 1.0, 1.1, 0.62, 0.08, 1.4, PAL.water, { roughness: 0.25, metalness: 0.12, opacity: 0.92 });
  return k.finish('structure.workshop', 'structure.workshop', 'Bengkel Senjata', 'building', 'prop_static', { ...STATIC_EXTRA });
}

// ---------- structure.trade_post (10.4 x 7.4 x 8.2) market ----------
export function buildTradePost(): O {
  const k = new SamuraiKit(313);
  // platform
  k.box('market', 0, 0.18, 0, 9.8, 0.3, 7.7, PAL.wood, { bevel: 0.04, texture: TEX.wood, roughness: 0.75 });
  k.batteredStone('market', 0, 0, 10.0, 8.0, 0, 0.16, PAL.stone, 0.98);
  // helper stall: 4 posts + fabric awning + counter with goods
  const stall = (cx: number, cz: number, w: number, d: number, ang: number, col: string, colHi: string, ry = 0) => {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      k.box('market', cx + sx * (w / 2 - 0.12), 1.75, cz + sz * (d / 2 - 0.12), 0.16, 2.6, 0.16, PAL.woodDark, { bevel: 0.025, roughness: 0.78 });
    }
    // sloped awning
    const slope = ang;
    k.box('market', cx, 3.0, cz, w + 0.55, 0.12, d * 0.72, col, { bevel: 0.03, rot: [slope, ry, 0], texture: TEX.fabric, roughness: 0.82 });
    k.box('market', cx, 2.92, cz - 0.15, w + 0.5, 0.1, d * 0.32, colHi, { bevel: 0.03, rot: [slope * 1.5, ry, 0], texture: TEX.fabric, roughness: 0.82 });
    // counter
    k.box('market', cx, 1.1, cz + d / 2 - 0.3, w - 0.3, 0.9, 0.6, PAL.wood, { bevel: 0.04, texture: TEX.wood, roughness: 0.75 });
    k.box('market', cx, 1.58, cz + d / 2 - 0.3, w - 0.2, 0.1, 0.72, PAL.woodHi, { bevel: 0.03, roughness: 0.72 });
    // goods on counter
    for (let i = 0; i < 3; i++) {
      const gx = cx - w / 2 + 0.6 + i * (w - 1.2) / 2;
      k.polyLathe('market', gx, cz + d / 2 - 0.3, [[0.15, 0], [0.24, 0.15], [0.25, 0.34], [0.16, 0.46], [0.19, 0.52]], i % 2 ? '#9a6a45' : '#3e6b7a', { radialSegments: 9, roughness: 0.5 });
    }
  };
  // back storehouse shed (tiled)
  k.box('market', -0.6, 2.2, -2.9, 4.6, 3.6, 2.2, PAL.plaster, { bevel: 0.04, texture: TEX.plaster, roughness: 0.82 });
  k.box('market', -0.6, 1.15, -2.9, 4.7, 1.4, 2.3, PAL.woodDark, { bevel: 0.04, texture: TEX.wood, roughness: 0.75 });
  k.box('market', -0.6, 1.9, -1.78, 1.6, 2.6, 0.1, PAL.woodDark, { bevel: 0.03 });
  k.pbox('market', -0.6, 1.85, -1.72, 1.2, 2.2, 0.06, '#1d1815', { roughness: 0.95 });
  k.pagodaRoofX('market', -0.6, 4.0, -2.9, 4.2, 2.8, 1.3, PAL.tile, { cap: PAL.gold, overhang: 0.45, curve: 0.3, texture: TEX.tile });
  // stall awnings (red & indigo)
  stall(-2.8, 1.3, 3.4, 2.2, 0.22, PAL.lacquer, PAL.lacquerHi);
  stall(2.7, 1.3, 3.4, 2.2, 0.22, PAL.indigo, PAL.indigoHi);
  stall(0, 3.0, 4.4, 1.7, 0.2, '#c98b3a', '#e2b45e');
  // extra goods crates & barrels + noren
  k.box('market', 4.1, 0.75, -1.4, 1.0, 0.9, 1.0, PAL.wood, { bevel: 0.04, texture: TEX.wood, roughness: 0.75 });
  k.box('market', 3.4, 0.65, -2.0, 0.85, 0.7, 0.85, PAL.woodHi, { bevel: 0.04, texture: TEX.wood, roughness: 0.75, rot: [0, 0.4, 0] });
  k.polyLathe('market', -3.7, -1.5, [[0.3, 0], [0.38, 0.12], [0.38, 0.55], [0.28, 0.65]], PAL.wood, { radialSegments: 9, roughness: 0.75, texture: TEX.woodFine });
  k.torus('market', -3.7, 0.45, -1.5, 0.385, 0.025, PAL.ironLo, { metalness: 0.55 });
  for (let i = 0; i < 4; i++) {
    k.pbox('market', -1.95 + i * 0.6, 3.05, -1.5, 0.56, 0.62, 0.04, i % 2 ? PAL.lacquer : PAL.cloth, { texture: TEX.fabric, roughness: 0.85 });
  }
  // hanging lanterns + banner
  k.lantern('market', -3.5, 2.75, 0.15, PAL.fire, 1.0);
  k.lantern('market', 3.4, 2.75, 0.15, PAL.fire, 1.0);
  k.lantern('market', 0, 3.4, 0.5, PAL.fire, 1.1);
  k.banner('banner' as any, 4.3, 0.3, 1.0, 5.2, 0.65, 1.8, PAL.lacquerHi, { mon: PAL.gold, dir: 1 });
  k.banner('banner' as any, -4.3, 0.3, 1.0, 4.8, 0.65, 1.8, PAL.lacquer, { mon: PAL.gold, dir: 1 });
  return k.finish('structure.trade_post', 'structure.trade_post', 'Pasar / Pos Dagang', 'building', 'prop_static', {
    ...STATIC_EXTRA,
    partParents: { market: null, banner: 'market' },
    bones: { market: { parent: null, pivot: [0, 0, 0] }, banner: { parent: 'market', pivot: [4.3, 0.3, 1.0] } },
  });
}

// ---------- structure.forward_post (11.2 x 9.4 x 9.4) camp ----------
export function buildForwardPost(): O {
  const k = new SamuraiKit(314);
  // ground pad
  k.batteredStone('camp', 0, 0, 10.4, 8.6, 0, 0.14, PAL.stoneDark, 0.99);
  // command tent (fabric, white with red trim)
  const tx = -0.6, tz = -1.4;
  k.box('camp', tx, 1.65, tz, 5.6, 3.0, 4.2, PAL.cloth, { bevel: 0.08, texture: TEX.fabric, roughness: 0.88 });
  // red trim stripes + mon
  k.box('camp', tx, 0.32, tz, 5.8, 0.3, 4.4, PAL.lacquer, { bevel: 0.05, texture: TEX.fabric, roughness: 0.85 });
  k.pbox('camp', tx, 3.12, tz + 2.12, 5.7, 0.26, 0.08, PAL.lacquer, { texture: TEX.fabric });
  // tent roof (peaked fabric)
  k.polyExtrude('camp', [[0, -2.9], [2.1, 0], [0, 2.9]], 6.3, '#f1ead9', { axis: 'x', pos: [tx, 3.15, tz], texture: TEX.fabric, roughness: 0.88 });
  // red roof trim edges + gold peak finial
  for (const sz of [-1, 1]) k.box('camp', tx, 3.2, tz + sz * 2.88, 6.34, 0.14, 0.14, PAL.lacquer, { bevel: 0.03, roughness: 0.85 });
  k.cyl('camp', tx, 5.2, tz, 0.06, 0.04, 0.9, PAL.woodDark, { radialSegments: 6 });
  k.ell('camp', tx, 6.14, tz, 0.12, 0.12, 0.12, PAL.gold, { metalness: 0.7, radialSegs: 8, heightSegs: 5 });
  // entrance flap on +Z
  k.polyExtrude('camp', [[-0.95, 0], [0.95, 0], [0, 2.2]], 0.12, '#241d18', { axis: 'z', pos: [tx, 0.14, tz + 2.1], roughness: 0.95 });
  for (const sx of [-1, 1]) k.polyExtrude('camp', [[0, 0], [0.62, 0], [0.1, 2.25], [0, 2.3]], 0.1, PAL.cloth, { axis: 'z', pos: [tx + sx * 0.92, 0.14, tz + 2.14], texture: TEX.fabric, roughness: 0.88 });
  k.polyExtrude('camp', polyCircle(0.42, 12), 0.08, PAL.lacquer, { axis: 'z', pos: [tx, 3.15, tz + 2.16] });
  k.polyExtrude('camp', polyCircle(0.24, 10), 0.06, PAL.gold, { axis: 'z', pos: [tx, 3.15, tz + 2.2], metalness: 0.65 });
  // banners tall at front
  for (const sx of [-1, 1]) k.banner('banner' as any, sx * 4.6, 0.14, 3.1, 8.6, 0.85, 3.2, PAL.lacquer, { mon: PAL.gold, dir: 1 });
  // palisade stakes behind and sides
  for (let i = 0; i < 9; i++) {
    const x = -4.4 + i * 1.1;
    k.cyl('camp', x, 0.1, -4.2, 0.09, 0.07, 2.6 + (i % 2 ? 0.4 : 0), PAL.wood, { radialSegments: 6, roughness: 0.78 });
    k.raw('camp', 'cone', { x0: x, y0: 2.7 + (i % 2 ? 0.4 : 0), z0: -4.2, x1: x, y1: 3.15 + (i % 2 ? 0.4 : 0), z1: -4.2, rBot: 0.085, rTop: 0.02, radialSegments: 6 }, PAL.woodHi, { roughness: 0.72 });
  }
  k.box('camp', 0, 2.2, -4.2, 9.6, 0.14, 0.12, PAL.woodDark, { bevel: 0.025, roughness: 0.78 });
  // campfire in front
  const fx = 2.9, fz = 2.8;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    k.ell('camp', fx + Math.cos(a) * 0.52, 0.22, fz + Math.sin(a) * 0.52, 0.17, 0.12, 0.17, PAL.stone, { radialSegs: 7, heightSegs: 4 });
  }
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI;
    k.cylBetween('camp', fx - Math.cos(a) * 0.4, 0.2, fz - Math.sin(a) * 0.4, fx + Math.cos(a) * 0.4, 0.34, fz + Math.sin(a) * 0.4, 0.08, 0.07, PAL.woodDark, { radialSegments: 6, roughness: 0.85 });
  }
  k.ell('camp', fx, 0.5, fz, 0.3, 0.24, 0.3, PAL.ember, { emissive: true, emissiveIntensity: 2.0, radialSegs: 8, heightSegs: 5 });
  k.raw('camp', 'cone', { x0: fx, y0: 0.42, z0: fz, x1: fx, y1: 1.5, z1: fz, rBot: 0.3, rTop: 0.03, radialSegments: 8 }, PAL.fire, { emissive: true, emissiveIntensity: 2.2 });
  k.ell('camp', fx + 0.1, 0.88, fz + 0.08, 0.13, 0.26, 0.13, '#ffe08a', { emissive: true, emissiveIntensity: 2.4, radialSegs: 6, heightSegs: 5 });
  // supply crates + spear rack + map table
  k.box('camp', 3.9, 0.62, 0.4, 0.9, 0.9, 0.9, PAL.wood, { bevel: 0.04, texture: TEX.wood, roughness: 0.75 });
  k.box('camp', 3.9, 1.32, 0.4, 0.7, 0.55, 0.7, PAL.woodHi, { bevel: 0.04, texture: TEX.wood, roughness: 0.75, rot: [0, 0.4, 0] });
  k.box('camp', 4.4, 0.55, 1.6, 0.75, 0.8, 0.75, PAL.woodDark, { bevel: 0.04, texture: TEX.wood, roughness: 0.75 });
  k.box('camp', 2.9, 1.0, 0.3, 1.5, 0.12, 0.8, PAL.woodDark, { bevel: 0.03, roughness: 0.75 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box('camp', 2.9 + sx * 0.6, 0.55, 0.3 + sz * 0.3, 0.1, 0.9, 0.1, PAL.wood, { bevel: 0.02, roughness: 0.78 });
  k.pbox('camp', 2.9, 1.07, 0.3, 1.1, 0.03, 0.55, '#e8dcc0', { roughness: 0.85 });
  k.polyExtrude('camp', polyCircle(0.12, 8), 0.03, PAL.lacquer, { axis: 'y', pos: [3.15, 1.1, 0.35] });
  // spear rack
  for (const x of [-3.9, -3.1]) k.box('camp', x, 0.7, 1.3, 0.16, 1.3, 0.16, PAL.woodDark, { bevel: 0.025 });
  k.box('camp', -3.5, 1.2, 1.3, 1.1, 0.14, 0.3, PAL.wood, { bevel: 0.03, roughness: 0.75 });
  for (let i = 0; i < 3; i++) {
    k.cylBetween('camp', -3.85 + i * 0.35, 0.3, 1.35, -3.85 + i * 0.35, 2.45, 1.35, 0.04, 0.035, PAL.woodHi, { radialSegments: 5 });
    k.raw('camp', 'cone', { x0: -3.85 + i * 0.35, y0: 2.45, z0: 1.35, x1: -3.85 + i * 0.35, y1: 2.86, z1: 1.35, rBot: 0.06, rTop: 0.012, radialSegments: 5 }, PAL.steelHi, { metalness: 0.7 });
  }
  return k.finish('structure.forward_post', 'structure.forward_post', 'Pos Komando Depan', 'building', 'prop_static', {
    ...STATIC_EXTRA,
    partParents: { camp: null, banner: 'camp' },
    bones: { camp: { parent: null, pivot: [0, 0, 0] }, banner: { parent: 'camp', pivot: [0, 0.14, 3.1] } },
  });
}

// ---------- structure.main_gate (27.6 x 16.8 x 7.0) ----------
export function buildMainGate(): O {
  const k = new SamuraiKit(315);
  // side wall wings flush with 16.4-long perimeter walls (x 7.2..13.6 each side)
  for (const sx of [-1, 1]) {
    const cx = sx * 10.4;
    k.batteredStone('gate', cx, 0, 6.6, 3.0, 0, 2.5, PAL.stone, 0.84);
    wallBay(k, 'gate', cx, 2.5, 0, 6.2, 2.3, 2.1, { axis: 'x' });
    k.pagodaRoofX('gate', cx, 4.8, 0, 6.6, 2.8, 0.85, PAL.tile, { cap: PAL.gold, overhang: 0.3, curve: 0.28, texture: TEX.tile });
    for (let i = 0; i < 7; i++) {
      const px = cx - 2.9 + i * 0.96;
      const zz = i % 2 ? 0.35 : -0.35;
      k.cyl('gate', px, 5.3, zz, 0.07, 0.055, 1.15, PAL.wood, { radialSegments: 6, roughness: 0.75 });
      k.raw('gate', 'cone', { x0: px, y0: 6.43, z0: zz, x1: px, y1: 6.72, z1: zz, rBot: 0.065, rTop: 0.015, radialSegments: 6 }, PAL.woodHi, { roughness: 0.7 });
    }
    // end pilaster
    k.box('gate', sx * 13.5, 2.7, 0, 0.55, 5.2, 3.0, PAL.stoneDark, { bevel: 0.06, texture: TEX.stoneFine, roughness: 0.88 });
    // banner near the wing outer edge
    k.banner('banner' as any, sx * 12.2, 0.1, 1.85, 7.4, 0.85, 2.5, PAL.lacquerHi, { mon: PAL.gold, dir: 1 });
  }
  // twin bastions at |x| = 5.0..7.2 (leaving 10.0 m clear passage)
  for (const sx of [-1, 1] as const) {
    const bx = sx * 6.15;
    k.batteredStone('gate', bx, 0, 2.2, 4.6, 0, 3.8, PAL.stone, 0.86);
    // mid plaster body
    k.box('gate', bx, 6.8, 0, 2.1, 6.0, 4.0, PAL.plaster, { bevel: 0.05, texture: TEX.plaster, roughness: 0.82 });
    k.box('gate', bx, 3.95, 0, 2.25, 0.22, 4.15, PAL.woodDark, { bevel: 0.03, roughness: 0.75 });
    k.box('gate', bx, 9.75, 0, 2.25, 0.22, 4.15, PAL.woodDark, { bevel: 0.03, roughness: 0.75 });
    for (const sz of [-1, 1]) for (const sx2 of [-1, 1]) k.box('gate', bx + sx2 * 0.96, 6.8, sz * 2.0, 0.2, 6.0, 0.2, PAL.woodDark, { bevel: 0.025, roughness: 0.75 });
    // upper watch room
    k.box('gate', bx, 11.0, 0, 1.8, 2.6, 3.4, PAL.plaster, { bevel: 0.05, texture: TEX.plaster, roughness: 0.82 });
    k.box('gate', bx, 9.85, 0, 2.05, 0.2, 3.7, PAL.woodDark, { bevel: 0.03, roughness: 0.75 });
    k.box('gate', bx, 12.25, 0, 2.05, 0.2, 3.7, PAL.woodDark, { bevel: 0.03, roughness: 0.75 });
    // glowing arrow windows on +Z
    for (const yy of [5.4, 7.4, 11.0]) {
      k.box('gate', bx, yy, 2.06, 0.85, 1.1, 0.1, PAL.woodDark, { bevel: 0.02 });
      k.pbox('gate', bx, yy, 2.12, 0.62, 0.86, 0.05, PAL.fire, { emissive: true, emissiveIntensity: 1.15 });
      k.pbox('gate', bx, yy, 2.16, 0.05, 0.88, 0.03, PAL.woodDark);
    }
    // bastion roof
    k.samuraiRoofX('gate', bx, 12.3, 0, 1.6, 3.9, 1.4, { overhang: 0.6, curve: 0.32, shachi: true });
    k.ell('gate', bx, 14.25, 0, 0.13, 0.18, 0.12, PAL.gold, { metalness: 0.75, roughness: 0.3, radialSegs: 8, heightSegs: 5 });
    // opened wooden gate leaves folded against bastion inner faces (outside clear span |x|<5.0)
    for (const sz of [-1, 1]) {
      const dx = sx * 5.12;
      k.box('gate', dx, 2.5, sz * 1.2, 0.14, 4.6, 1.9, PAL.woodDark, { bevel: 0.04, texture: TEX.wood, roughness: 0.72 });
      k.box('gate', dx, 2.5, sz * 1.2, 0.18, 0.2, 1.8, PAL.iron, { bevel: 0.025, metalness: 0.6, roughness: 0.45 });
      for (const yy of [1.2, 2.5, 3.8]) for (const zz of [-0.5, 0, 0.5]) {
        k.ell('gate', dx, yy, sz * 1.2 + zz, 0.06, 0.06, 0.06, PAL.gold, { metalness: 0.7, roughness: 0.3, radialSegs: 6, heightSegs: 4 });
      }
      k.torus('gate', dx, 2.5, sz * 1.2, 0.2, 0.035, PAL.gold, { rot: [0, 0, Math.PI / 2], metalness: 0.7, roughness: 0.32 });
    }
    // timber cladding on the inner face of bastion (well outside clear opening)
    k.box('gate', sx * 5.22, 1.8, 0, 0.18, 3.4, 3.8, PAL.wood, { bevel: 0.03, texture: TEX.wood, roughness: 0.75 });
  }
  // gate lintel (above y=5.2 clearance) spanning the passage
  k.box('gate', 0, 6.5, 0.3, 10.4, 0.9, 1.1, PAL.lacquerDark, { bevel: 0.06, texture: TEX.wood, roughness: 0.7 });
  for (const sx of [-1, 1]) {
    k.box('gate', sx * 5.0, 6.5, 0.3, 0.5, 1.3, 1.3, PAL.gold, { bevel: 0.04, metalness: 0.68, roughness: 0.34 });
    k.box('gate', sx * 4.35, 6.5, 0.88, 0.32, 1.2, 0.18, PAL.lacquer, { bevel: 0.03, roughness: 0.65 });
  }
  // name plaque (gold board with dark border)
  k.box('gate', 0, 6.62, 0.93, 2.3, 1.15, 0.16, PAL.gold, { bevel: 0.04, metalness: 0.68, roughness: 0.34 });
  k.box('gate', 0, 6.62, 1.02, 1.9, 0.82, 0.06, '#2a211b', { bevel: 0.02, roughness: 0.7 });
  for (const [dx, dy] of [[-0.45, 0], [0, 0], [0.45, 0]] as const) {
    k.pbox('gate', dx, 6.62 + dy, 1.07, 0.22, 0.45, 0.04, PAL.gold, { metalness: 0.6, roughness: 0.4 });
  }
  // small tiled pent roof over the lintel
  k.pagodaRoofX('gate', 0, 7.05, 0.75, 10.2, 1.4, 0.7, PAL.tile, { cap: PAL.gold, overhang: 0.35, curve: 0.3, texture: TEX.tile });
  // upper gatehouse story (above clearance)
  k.box('gate', 0, 8.5, 0, 10.0, 2.4, 4.4, PAL.plaster, { bevel: 0.05, texture: TEX.plaster, roughness: 0.82 });
  k.box('gate', 0, 7.35, 0, 10.2, 0.22, 4.6, PAL.woodDark, { bevel: 0.03, roughness: 0.75 });
  k.box('gate', 0, 9.65, 0, 10.2, 0.22, 4.6, PAL.woodDark, { bevel: 0.03, roughness: 0.75 });
  for (const x of [-3.6, -1.2, 1.2, 3.6]) {
    k.box('gate', x, 8.5, 2.22, 0.24, 2.4, 0.22, PAL.woodDark, { bevel: 0.025, roughness: 0.75 });
    k.box('gate', x, 8.5, -2.22, 0.24, 2.4, 0.22, PAL.woodDark, { bevel: 0.025, roughness: 0.75 });
  }
  for (const x of [-4.0, -2.0, 0, 2.0, 4.0]) {
    k.box('gate', x, 8.55, 2.24, 1.15, 1.3, 0.1, PAL.woodDark, { bevel: 0.02 });
    k.pbox('gate', x, 8.55, 2.3, 0.95, 1.1, 0.05, PAL.fire, { emissive: true, emissiveIntensity: 1.2 });
    for (const dx of [-0.3, 0.3]) k.pbox('gate', x + dx, 8.55, 2.34, 0.045, 1.12, 0.03, PAL.woodDark);
  }
  // big gatehouse roof
  k.samuraiRoofX('gate', 0, 9.7, 0, 10.4, 5.0, 2.4, { overhang: 0.8, curve: 0.32, shachi: true });
  k.ell('gate', 0, 12.25, 0, 0.16, 0.2, 0.12, PAL.gold, { metalness: 0.75, roughness: 0.3, radialSegs: 8, heightSegs: 5 });
  // lanterns on the gate posts
  for (const sx of [-1, 1]) k.lantern('gate', sx * 3.4, 5.75, 1.05, PAL.fire, 1.0);
  return k.finish('structure.main_gate', 'structure.main_gate', 'Gerbang Utama', 'building', 'prop_static', {
    ...STATIC_EXTRA,
    partParents: { gate: null, banner: 'gate' },
    bones: { gate: { parent: null, pivot: [0, 0, 0] }, banner: { parent: 'gate', pivot: [0, 0.1, 1.85] } },
  });
}
