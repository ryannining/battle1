/**
 * Kerajaan Wei (Three Kingdoms China) theme kit for V4 mesh assets.
 * Extends shared V4Kit with Wei palette + Polyline CAD helpers:
 * blue glazed pagoda roofs, upturned gold eave horns, Chinese shields, banners, stairs, flames, lanterns.
 */
import {
  V4Kit, shade, mixHex, rng, polyRect, polyCircle, polyPolygon, polyStar, polyArch,
  type P, type MatOpts, type Vec2,
} from '../v4/kit.ts';

export const WEI = {
  navy: '#1c3566',
  blue: '#2a4f8f',
  blueHi: '#3f6db5',
  blueLo: '#14274a',
  tileBlue: '#24457c',
  tileHi: '#3a63a6',
  tileLo: '#17305a',
  teal: '#2f5e78',
  gold: '#d6a63c',
  goldHi: '#f2cd6a',
  goldLo: '#9c7424',
  bronze: '#a8763a',
  steel: '#c9d2dc',
  steelHi: '#eef3f8',
  steelDark: '#5a6472',
  iron: '#3d444e',
  ironLo: '#252a32',
  skin: '#d9a678',
  skinLo: '#b9855c',
  robe: '#2a4c88',
  robeLo: '#1c3360',
  cream: '#e6dcc4',
  plaster: '#d9cdb3',
  plasterLo: '#bfb297',
  stone: '#9b9585',
  stoneHi: '#bdb7a5',
  stoneLo: '#716d61',
  stoneDark: '#54514a',
  wood: '#7b4b2f',
  woodDark: '#4d2c1b',
  woodLight: '#a06e45',
  redLacquer: '#9c2f28',
  redHi: '#c4473c',
  horse: '#74492b',
  horseDark: '#402817',
  horseMane: '#281a10',
  white: '#f1ede1',
  black: '#1c1d21',
  bamboo: '#6f9846',
  leaf: '#4d7a35',
  leafHi: '#7da64d',
  leafDark: '#2f5528',
  soil: '#7a6146',
  soilLo: '#5c4834',
  water: '#4f858c',
  rice: '#86a84a',
  riceHi: '#a8c45c',
  red: '#c23a2c',
  orange: '#e4632a',
  flame: '#ffb238',
  flameHi: '#ffe27a',
  heal: '#6fe0a0',
  healHi: '#c8ffd8',
  brown: '#8a5a3a',
  thatch: '#a8874e',
};

export function polyArea(pts: Vec2[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a * 0.5;
}
export function ccw(pts: Vec2[]): Vec2[] { return polyArea(pts) < 0 ? [...pts].reverse() : pts; }
export function cw(pts: Vec2[]): Vec2[] { return polyArea(pts) > 0 ? [...pts].reverse() : pts; }

/** Tall notched Wei shield contour centred at [0,0] (X-Y plane). */
export function shieldContour(w: number, h: number): Vec2[] {
  const hw = w / 2, hh = h / 2;
  return [
    [-hw * 0.96, hh * 0.58], [-hw * 0.82, hh * 0.86], [-hw * 0.55, hh * 0.98],
    [0, hh * 1.03], [hw * 0.55, hh * 0.98], [hw * 0.82, hh * 0.86], [hw * 0.96, hh * 0.58],
    [hw * 0.98, -hh * 0.20], [hw * 0.76, -hh * 0.66], [hw * 0.34, -hh * 0.96],
    [0, -hh * 1.04], [-hw * 0.34, -hh * 0.96], [-hw * 0.76, -hh * 0.66], [-hw * 0.98, -hh * 0.20],
  ];
}

export function irregPoly(rx: number, rz: number, sides: number, rand: () => number, jitter = 0.22, rot = 0): Vec2[] {
  const pts: Vec2[] = [];
  for (let i = 0; i < sides; i++) {
    const a = rot + (i / sides) * Math.PI * 2 + (rand() - 0.5) * (Math.PI / sides) * 0.7;
    const f = 1 - jitter * rand();
    pts.push([Math.cos(a) * rx * f, Math.sin(a) * rz * f]);
  }
  return pts;
}

export class WeiKit extends V4Kit {
  constructor() {
    super({
      iron: WEI.iron, ironLo: WEI.ironLo, darkSteel: WEI.steelDark, accent: WEI.gold,
      accentHi: WEI.goldHi, gold: WEI.gold, glow: WEI.flame, smoke: '#d2ccc0',
      white: WEI.white, glassDark: WEI.teal,
    });
  }

  /** Curved Chinese roof, ridge along X (front/back slopes), blue glazed tiles, gold ridge + eave horns. */
  roofX(part: string, cx: number, yBase: number, cz: number, w: number, d: number, rise: number, o: {
    color?: string; overhang?: number; curve?: number; cap?: string; horns?: boolean; finials?: boolean; texture?: MatOpts['texture'];
  } = {}): void {
    const over = o.overhang ?? 0.6;
    const color = o.color ?? WEI.tileBlue;
    const cap = o.cap ?? WEI.gold;
    this.pagodaRoofX(part, cx, yBase, cz, w, d, rise, color, {
      cap, overhang: over, curve: o.curve ?? 0.30,
      texture: o.texture ?? { kind: 'roof_tile', scale: 1.1, strength: 0.52, bump: 0.6 },
    });
    const hx = w / 2 + over, hd = d / 2 + over;
    if (o.horns !== false) {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        this.polySweep(part, polyRect(0.17, 0.17), [
          { x: cx + sx * (hx - 0.14), y: yBase + 0.05, z: cz + sz * (hd - 0.10), sx: 1.0, sy: 1.0, twist: 0 },
          { x: cx + sx * (hx + 0.08), y: yBase + 0.08, z: cz + sz * (hd + 0.06), sx: 0.85, sy: 0.85, twist: 0 },
          { x: cx + sx * (hx + 0.26), y: yBase + 0.30, z: cz + sz * (hd + 0.15), sx: 0.52, sy: 0.62, twist: 0 },
        ], cap, { smooth: true, subdivisions: 6, metalness: 0.55, roughness: 0.4 });
      }
    }
    if (o.finials !== false) {
      for (const sx of [-1, 1]) {
        this.polySweep(part, polyRect(0.20, 0.15), [
          { x: cx + sx * (w / 2 + over - 0.06), y: yBase + rise + 0.06, z: cz, sx: 1.0, sy: 1.0, twist: 0 },
          { x: cx + sx * (w / 2 + over + 0.12), y: yBase + rise + 0.26, z: cz, sx: 0.8, sy: 0.8, twist: 0 },
          { x: cx + sx * (w / 2 + over + 0.02), y: yBase + rise + 0.46, z: cz, sx: 0.5, sy: 0.58, twist: 0 },
        ], cap, { smooth: true, subdivisions: 6, metalness: 0.55, roughness: 0.4 });
      }
    }
  }

  /** Curved Chinese roof, ridge along Z (side slopes), same trim as roofX. */
  roofZ(part: string, cx: number, yBase: number, cz: number, w: number, d: number, rise: number, o: {
    color?: string; overhang?: number; curve?: number; cap?: string; horns?: boolean; finials?: boolean; texture?: MatOpts['texture'];
  } = {}): void {
    const over = o.overhang ?? 0.6;
    const color = o.color ?? WEI.tileBlue;
    const cap = o.cap ?? WEI.gold;
    const c = o.curve ?? 0.30;
    const hw = (w + over * 2) / 2, dd = d + over * 2;
    const contour: Vec2[] = [
      [0, -hw], [rise * c, -hw * 0.55], [rise, 0], [rise * c, hw * 0.55], [0, hw],
    ];
    this.polyExtrude(part, contour, dd, color, {
      axis: 'z', pos: [cx, yBase, cz], roughness: 0.68, metalness: 0.22,
      texture: o.texture ?? { kind: 'roof_tile', scale: 1.1, strength: 0.52, bump: 0.6 },
    });
    this.box(part, cx, yBase + rise + 0.05, cz, 0.24, 0.14, dd + 0.18, cap, { bevel: 0.03, metalness: 0.55, roughness: 0.4 });
    if (o.horns !== false) {
      const hd = d / 2 + over;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        this.polySweep(part, polyRect(0.17, 0.17), [
          { x: cx + sx * (hw - 0.10), y: yBase + 0.05, z: cz + sz * (hd - 0.14), sx: 1.0, sy: 1.0, twist: 0 },
          { x: cx + sx * (hw + 0.06), y: yBase + 0.08, z: cz + sz * (hd + 0.08), sx: 0.85, sy: 0.85, twist: 0 },
          { x: cx + sx * (hw + 0.15), y: yBase + 0.30, z: cz + sz * (hd + 0.26), sx: 0.52, sy: 0.62, twist: 0 },
        ], cap, { smooth: true, subdivisions: 6, metalness: 0.55, roughness: 0.4 });
      }
    }
    if (o.finials !== false) {
      for (const sz of [-1, 1]) {
        this.polySweep(part, polyRect(0.20, 0.15), [
          { x: cx, y: yBase + rise + 0.06, z: cz + sz * (d / 2 + over - 0.06), sx: 1.0, sy: 1.0, twist: 0 },
          { x: cx, y: yBase + rise + 0.26, z: cz + sz * (d / 2 + over + 0.12), sx: 0.8, sy: 0.8, twist: 0 },
          { x: cx, y: yBase + rise + 0.46, z: cz + sz * (d / 2 + over + 0.02), sx: 0.5, sy: 0.58, twist: 0 },
        ], cap, { smooth: true, subdivisions: 6, metalness: 0.55, roughness: 0.4 });
      }
    }
  }

  /** Chinese shield facing +Z: gold rim, blue lacquer face, gold boss + emblem. */
  shield(part: string, x: number, y: number, z: number, w: number, h: number, o: {
    face?: string; rim?: string; boss?: string; bevelZ?: number; tiltY?: number;
  } = {}): void {
    const face = o.face ?? WEI.blue, rim = o.rim ?? WEI.gold, boss = o.boss ?? WEI.goldHi;
    const c = shieldContour(w, h);
    this.polyExtrude(part, c, 0.07, rim, { axis: 'z', pos: [x, y, z], metalness: 0.5, roughness: 0.42 });
    this.polyExtrude(part, shieldContour(w * 0.84, h * 0.86), 0.095, face, { axis: 'z', pos: [x, y, z + 0.02], roughness: 0.5, metalness: 0.2 });
    // lacquer bands + boss
    this.pbox(part, x, y + h * 0.26, z + 0.075, w * 0.74, 0.05, 0.035, rim, { metalness: 0.55, roughness: 0.4 });
    this.pbox(part, x, y - h * 0.28, z + 0.075, w * 0.62, 0.05, 0.035, rim, { metalness: 0.55, roughness: 0.4 });
    this.ell(part, x, y + 0.02, z + 0.09, w * 0.20, w * 0.20, 0.075, boss, { radialSegs: 10, heightSegs: 6, metalness: 0.6, roughness: 0.32 });
    this.ell(part, x, y + 0.02, z + 0.13, w * 0.085, w * 0.085, 0.05, WEI.blueHi, { radialSegs: 8, heightSegs: 5, metalness: 0.4, roughness: 0.4 });
  }

  /** Pole banner (Wei flag) extending toward +X from a pole, cloth in wavy strips. */
  banner(part: string, x: number, yBase: number, z: number, poleH: number, w: number, h: number, o: {
    cloth?: string; trim?: string; pole?: string; dir?: number;
  } = {}): void {
    const cloth = o.cloth ?? WEI.blue, trim = o.trim ?? WEI.gold, pole = o.pole ?? WEI.woodDark;
    const dir = o.dir ?? 1;
    this.cyl(part, x, yBase, z, 0.055, 0.04, poleH, pole, { radialSegments: 7, metalness: 0.25, roughness: 0.6 });
    this.ell(part, x, yBase + poleH + 0.06, z, 0.085, 0.085, 0.085, trim, { radialSegs: 8, heightSegs: 5, metalness: 0.55, roughness: 0.38 });
    const yy = yBase + poleH - h * 0.5 - 0.10;
    const segs = 4, seg = w / segs;
    for (let i = 0; i < segs; i++) {
      const xx = x + dir * (0.06 + seg * (i + 0.5));
      const wave = Math.sin(i * 1.35) * 0.045;
      const edge = i === segs - 1 ? 0.86 : 1;
      this.pbox(part, xx, yy + wave, z, seg + 0.02, h * edge, 0.045, i % 2 === 0 ? cloth : shade(cloth, 0.14), { roughness: 0.85, metalness: 0.02 });
    }
    // gold edge stripes + emblem disc
    this.pbox(part, x + dir * (0.06 + w * 0.5), yy + h * 0.5 - 0.02, z + 0.03, w, 0.055, 0.03, trim, { metalness: 0.5, roughness: 0.42 });
    this.pbox(part, x + dir * (0.06 + w * 0.5), yy - h * 0.5 + 0.04, z + 0.03, w, 0.055, 0.03, trim, { metalness: 0.5, roughness: 0.42 });
    this.ell(part, x + dir * (0.10 + seg * 0.9), yy, z + 0.045, h * 0.24, h * 0.24, 0.022, trim, { radialSegs: 10, heightSegs: 5, metalness: 0.55, roughness: 0.38 });
    this.ell(part, x + dir * (0.10 + seg * 0.9), yy, z + 0.06, h * 0.11, h * 0.11, 0.02, WEI.blueLo, { radialSegs: 8, heightSegs: 4 });
  }

  /** Stair flight descending toward +Z from top edge zTop (yTop) down to ground. */
  stairsZ(part: string, cx: number, zTop: number, yTop: number, width: number, steps: number, run: number, color: string, o: { texture?: MatOpts['texture']; edge?: string } = {}): void {
    const n = Math.max(1, steps);
    for (let i = 0; i < n; i++) {
      const h = (yTop * (i + 1)) / n;
      const zc = zTop + run * (1 - (i + 0.5) / n);
      const dep = run / n + 0.04;
      this.box(part, cx, h / 2, zc, width, h, dep, shade(color, (i % 2 === 0 ? 0.02 : -0.04)), {
        bevel: 0.03, roughness: 0.85, metalness: 0.05, texture: o.texture,
      });
      this.pbox(part, cx, h + 0.015, zc + dep * 0.35, width * 1.01, 0.04, 0.10, o.edge ?? WEI.stoneHi, { roughness: 0.8, metalness: 0.08 });
    }
  }

  /** Hanging lantern with emissive core. */
  lantern(part: string, x: number, y: number, z: number, s = 0.22, color = '#ffb247'): void {
    this.cyl(part, x, y + s * 0.78, z, 0.02, 0.02, 0.02, WEI.gold, { radialSegments: 6 });
    this.ell(part, x, y, z, s * 0.72, s, s * 0.72, color, { radialSegs: 8, heightSegs: 6, emissive: true, emissiveIntensity: 1.9 });
    this.cyl(part, x, y + s * 0.78, z, s * 0.42, s * 0.3, s * 0.16, WEI.gold, { radialSegments: 8, metalness: 0.55, roughness: 0.4 });
    this.cyl(part, x, y - s * 0.98, z, s * 0.3, s * 0.42, s * 0.16, WEI.gold, { radialSegments: 8, metalness: 0.55, roughness: 0.4 });
    this.cyl(part, x, y - s * 1.2, z, s * 0.1, s * 0.06, s * 0.36, WEI.red, { radialSegments: 5 });
  }

  /** Emissive multi-tongue flame; total height ~ h; base at yBase. */
  flame(part: string, x: number, yBase: number, z: number, h = 0.9, s = 0.3, o: { outer?: string; mid?: string; core?: string; seed?: number } = {}): void {
    const outer = o.outer ?? WEI.orange, mid = o.mid ?? WEI.flame, core = o.core ?? WEI.flameHi;
    const tongues: Array<[number, number, number, number, string, number]> = [
      [0, 0, 1.0, 1.0, outer, 0],
      [0.38, 0.2, 0.72, 1.22, mid, 0.45],
      [-0.36, -0.18, 0.66, 1.05, outer, -0.4],
      [0.05, 0.05, 0.44, 0.9, core, 0.15],
    ];
    for (const [ox, oz, sw, sh, col, tw] of tongues) {
      const hh = h * sh;
      const wob = (o.seed ?? 0) * 0.13 + tw;
      this.polySweep(part, polyStar(s * sw, s * sw * 0.48, 5, tw), [
        { x: x + ox * s, y: yBase, z: z + oz * s, sx: 1.0, sy: 1.0, twist: 0 },
        { x: x + ox * s + Math.sin(wob) * s * 0.35, y: yBase + hh * 0.42, z: z + oz * s + Math.cos(wob) * s * 0.25, sx: 0.86, sy: 0.92, twist: 40 },
        { x: x + ox * s - Math.sin(wob) * s * 0.25, y: yBase + hh * 0.78, z: z + oz * s + Math.sin(wob * 1.3) * s * 0.3, sx: 0.55, sy: 0.6, twist: 95 },
        { x: x + ox * s + Math.sin(wob) * s * 0.18, y: yBase + hh, z: z + oz * s, sx: 0.26, sy: 0.26, twist: 150 },
      ], col, { smooth: true, subdivisions: 8, emissive: true, emissiveIntensity: 2.1, roughness: 0.6, metalness: 0 });
    }
  }

  /** Granite/ashlar terrace block with bevel + optional gold trim line. */
  platform(part: string, cx: number, y0: number, cz: number, w: number, h: number, d: number, color = WEI.stone, trim?: string): void {
    this.box(part, cx, y0 + h / 2, cz, w, h, d, color, {
      bevel: 0.07, roughness: 0.86, metalness: 0.04,
      texture: { kind: 'stone', scale: 2.4, strength: 0.5, bump: 0.55 },
    });
    this.box(part, cx, y0 + h - 0.09, cz, w + 0.12, 0.18, d + 0.12, shade(color, 0.12), {
      bevel: 0.05, roughness: 0.82, metalness: 0.05,
      texture: { kind: 'stone', scale: 2.0, strength: 0.4, bump: 0.45 },
    });
    if (trim) {
      this.box(part, cx, y0 + 0.22, cz, w + 0.08, 0.16, d + 0.08, trim, { bevel: 0.04, roughness: 0.55, metalness: 0.35 });
    }
  }

  /** Wooden storage barrel standing on ground at [x, y, z]. */
  barrel(part: string, x: number, y: number, z: number, r = 0.32, h = 0.72, color = WEI.wood): void {
    this.polyLathe(part, x, z, [
      [r * 0.82, 0], [r, h * 0.22], [r * 1.04, h * 0.5], [r, h * 0.78], [r * 0.82, h],
    ], color, { y0: y, radialSegments: 10, roughness: 0.8, metalness: 0.05, texture: { kind: 'wood_plank', scale: 0.6, strength: 0.45, bump: 0.5 } });
    for (const ty of [h * 0.18, h * 0.82]) {
      this.torus(part, x, y + ty, z, r * 0.98, 0.04, WEI.ironLo, { metalness: 0.55, roughness: 0.45 });
    }
  }

  /** Wooden crate with metal corner bands. */
  crate(part: string, x: number, y: number, z: number, s = 0.6, color = WEI.woodLight, rotY = 0): void {
    const o: MatOpts = { bevel: 0.035, roughness: 0.8, metalness: 0.05, texture: { kind: 'wood_plank', scale: 0.7, strength: 0.45, bump: 0.5 }, rot: [0, rotY, 0] };
    this.box(part, x, y + s / 2, z, s, s, s, color, o);
    this.pbox(part, x, y + s * 0.5, z, s * 1.02, s * 0.1, s * 1.02, WEI.woodDark, { rot: [0, rotY, 0] });
    this.pbox(part, x, y + s * 0.06, z, s * 1.03, s * 0.1, s * 1.03, WEI.woodDark, { rot: [0, rotY, 0] });
  }

  /** Round stone pavilion base / column drum. */
  column(part: string, x: number, y0: number, z: number, r: number, h: number, color = WEI.redLacquer, baseColor = WEI.stoneHi): void {
    this.cyl(part, x, y0, z, r * 1.45, r * 1.3, 0.22, baseColor, { radialSegments: 8, roughness: 0.8, metalness: 0.05 });
    this.cyl(part, x, y0 + 0.22, z, r, r * 0.92, h - 0.22, color, { radialSegments: 8, roughness: 0.55, metalness: 0.12, texture: { kind: 'wood_plank', scale: 0.5, strength: 0.25, bump: 0.25 } });
    this.torus(part, x, y0 + 0.34, z, r * 1.05, r * 0.18, WEI.gold, { metalness: 0.55, roughness: 0.4 });
    this.torus(part, x, y0 + h - 0.16, z, r * 1.02, r * 0.16, WEI.gold, { metalness: 0.55, roughness: 0.4 });
  }
}

/** Deterministic 2-tone gold trim box helper. */
export function trimBox(k: WeiKit, part: string, cx: number, cy: number, cz: number, sx: number, sy: number, sz: number): void {
  k.pbox(part, cx, cy, cz, sx, sy, sz, WEI.gold, { metalness: 0.55, roughness: 0.4 });
}
export { shade, mixHex, rng, polyRect, polyCircle, polyPolygon, polyStar, polyArch };
export type { P, MatOpts, Vec2 };
