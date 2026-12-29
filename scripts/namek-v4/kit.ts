/**
 * Kerajaan Namek — theme helpers (V4 mesh).
 * Namekian look: green skin, purple/cream armour, teal energy, white dome buildings.
 * +Y up, +Z front, 1 unit = 1 m. Everything deterministic.
 */
import { V4Kit, shade, mixHex, rng, material, steamPuffs, limbY, type P, type MatOpts } from '../v4/kit';

export type { P, MatOpts };

export const C = {
  // Namekian skin
  skin: '#63b356',
  skinHi: '#86d16f',
  skinLo: '#3f7f3d',
  skinDark: '#2c5c30',
  // Armour / cloth
  armor: '#5d3f86',
  armorHi: '#7f5bb0',
  armorLo: '#3a2658',
  purple: '#6a4696',
  purpleLo: '#43295f',
  cloth: '#efe9da',
  clothLo: '#c3bba6',
  clothHi: '#faf6ea',
  gold: '#e0ad4a',
  goldHi: '#f6d47e',
  goldLo: '#9c7228',
  // Namek architecture
  cream: '#e8e1ce',
  creamHi: '#f8f4e7',
  creamLo: '#b9b19a',
  stone: '#778583',
  stoneLo: '#4c5857',
  stoneHi: '#9dacaa',
  teal: '#3fc9b8',
  tealHi: '#84f2e4',
  tealLo: '#20736e',
  // Energy / fx
  energy: '#5fe6ff',
  energyHot: '#d4fcff',
  fire: '#ffb347',
  fireHot: '#ffe089',
  wood: '#7b5b3a',
  woodLo: '#4d3824',
  dark: '#22262e',
  steel: '#9aa6ae',
  steelLo: '#5c666e',
  white: '#f4f1e6',
};

export const KIT_COLORS = {
  iron: C.steel,
  ironLo: C.steelLo,
  darkSteel: C.dark,
  accent: C.gold,
  accentHi: C.goldHi,
  gold: C.gold,
  glow: C.fire,
  smoke: '#cfd8d6',
  white: C.white,
  glassDark: C.tealLo,
};

const NM_AUTO_TEX: Record<string, NonNullable<MatOpts['texture']>> = {
  [C.cream]:   { kind: 'plaster', scale: 2.2, strength: 0.50, bump: 0.56 },
  [C.creamHi]: { kind: 'plaster', scale: 2.2, strength: 0.44, bump: 0.50 },
  [C.creamLo]: { kind: 'plaster', scale: 2.2, strength: 0.56, bump: 0.62 },
  [C.stone]:   { kind: 'stone', scale: 2.4, strength: 0.72, bump: 0.80 },
  [C.stoneLo]: { kind: 'stone', scale: 2.4, strength: 0.74, bump: 0.82 },
  [C.stoneHi]: { kind: 'stone', scale: 2.4, strength: 0.64, bump: 0.72 },
  [C.wood]:    { kind: 'wood_plank', scale: 2.0, strength: 0.62, bump: 0.66 },
  [C.woodLo]:  { kind: 'wood_plank', scale: 2.0, strength: 0.66, bump: 0.68 },
};

export class NamekKit extends V4Kit {
  constructor() {
    super(KIT_COLORS);
  }

  override raw(part: string, kind: string, fields: P, color: string, o: MatOpts = {}): P {
    const isArch = (kind === 'box' || kind === 'beveledBox' || kind === 'taperedBox' || kind === 'extrude' || kind === 'cylinder' || kind === 'lathe') &&
      /wall|tower|gate|keep|house|bridge|bastion|barracks|depot|granary|forge|workshop|market|camp|palace|hq|pad|floor|base|plinth|dome|hut|pod|hall|barricade/i.test(part);
    const autoTex = isArch && !o.texture && !o.emissive && !o.glass ? NM_AUTO_TEX[color] : undefined;
    return super.raw(part, kind, fields, color, autoTex ? { ...o, texture: autoTex } : o);
  }

  /** Emissive energy orb with a soft halo shell. */
  orb(part: string, x: number, y: number, z: number, r: number, color = C.energy, o: MatOpts = {}): void {
    this.ell(part, x, y, z, r, r, r, color, { emissive: true, emissiveIntensity: 1.9, roughness: 0.25, metalness: 0, radialSegs: 10, heightSegs: 6, ...o });
    this.ell(part, x, y, z, r * 0.58, r * 0.58, r * 0.58, C.energyHot, { emissive: true, emissiveIntensity: 2.4, roughness: 0.2, metalness: 0, radialSegs: 8, heightSegs: 5 });
  }

  /** Flat glowing ring (axis Z) around an energy source. */
  ringZ(part: string, x: number, y: number, z: number, radius: number, tubeRadius: number, color = C.energy, o: MatOpts = {}): void {
    this.torus(part, x, y, z, radius, tubeRadius, color, { rot: [Math.PI / 2, 0, 0], emissive: true, emissiveIntensity: 1.5, roughness: 0.3, metalness: 0, ...o });
  }

  /** Namekian head: green skull, pointed ears, twin antennae, big dark eyes. */
  namekHead(part: string, cx: number, cy: number, cz: number, s = 1, o: { skin?: string; skinHi?: string; skinLo?: string; eye?: string; brow?: boolean } = {}): void {
    const skin = o.skin ?? C.skin;
    const hi = o.skinHi ?? C.skinHi;
    const lo = o.skinLo ?? C.skinLo;
    const eye = o.eye ?? '#11151a';
    // cranium
    this.ell(part, cx, cy, cz, 0.20 * s, 0.21 * s, 0.195 * s, skin, { topColor: hi, botColor: lo, radialSegs: 12, heightSegs: 8 });
    // jaw
    this.ell(part, cx, cy - 0.085 * s, cz + 0.05 * s, 0.135 * s, 0.105 * s, 0.135 * s, skin, { topColor: skin, botColor: lo, radialSegs: 10, heightSegs: 6 });
    // brow ridge
    this.box(part, cx, cy + 0.075 * s, cz + 0.155 * s, 0.25 * s, 0.045 * s, 0.075 * s, lo, { bevel: 0.02 * s, roughness: 0.8 });
    // pointed ears (left/right)
    for (const side of [-1, 1]) {
      this.cylBetween(part, cx + side * 0.165 * s, cy + 0.01 * s, cz - 0.02 * s, cx + side * 0.37 * s, cy + 0.11 * s, cz - 0.07 * s, 0.07 * s, 0.045 * s, skin, { radialSegments: 6, topColor: hi, botColor: lo });
      this.cylBetween(part, cx + side * 0.34 * s, cy + 0.095 * s, cz - 0.06 * s, cx + side * 0.46 * s, cy + 0.155 * s, cz - 0.09 * s, 0.045 * s, 0.012 * s, skin, { radialSegments: 5 });
    }
    // twin antennae (2 angled segments each)
    for (const side of [-1, 1]) {
      this.cylBetween(part, cx + side * 0.055 * s, cy + 0.165 * s, cz - 0.01 * s, cx + side * 0.105 * s, cy + 0.285 * s, cz + 0.005 * s, 0.034 * s, 0.026 * s, skin, { radialSegments: 6, topColor: hi, botColor: lo });
      this.cylBetween(part, cx + side * 0.105 * s, cy + 0.285 * s, cz + 0.005 * s, cx + side * 0.155 * s, cy + 0.365 * s, cz + 0.03 * s, 0.026 * s, 0.016 * s, hi, { radialSegments: 6 });
      this.ell(part, cx + side * 0.155 * s, cy + 0.37 * s, cz + 0.03 * s, 0.022 * s, 0.022 * s, 0.022 * s, hi, { radialSegs: 6, heightSegs: 4 });
    }
    // big almond eyes + glints
    for (const side of [-1, 1]) {
      this.ell(part, cx + side * 0.082 * s, cy + 0.015 * s, cz + 0.158 * s, 0.052 * s, 0.066 * s, 0.038 * s, eye, { roughness: 0.3, radialSegs: 8, heightSegs: 6 });
      this.ell(part, cx + side * 0.092 * s, cy + 0.043 * s, cz + 0.188 * s, 0.016 * s, 0.018 * s, 0.012 * s, C.white, { roughness: 0.25, radialSegs: 6, heightSegs: 4 });
    }
    // nose ridge + mouth
    this.box(part, cx, cy - 0.02 * s, cz + 0.185 * s, 0.04 * s, 0.07 * s, 0.04 * s, lo, { bevel: 0.012 * s });
    this.box(part, cx, cy - 0.115 * s, cz + 0.168 * s, 0.10 * s, 0.022 * s, 0.03 * s, '#1e2c1e');
  }

  /** Simple Namekian dome with teal glaze, gold band and finial orb. */
  namekDome(part: string, cx: number, y0: number, cz: number, r: number, h: number, color: string, o: MatOpts & { band?: string; orb?: boolean } = {}): void {
    const rings: Array<{ y: number; rx: number; rz?: number }> = [];
    const N = 7;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const rr = r * Math.cos(t * Math.PI * 0.5) ** 0.7;
      rings.push({ y: y0 + h * Math.sin(t * Math.PI * 0.5), rx: Math.max(0.04, rr) });
    }
    this.lathe(part, cx, cz, rings, color, { radialSegments: 14, roughness: 0.55, metalness: 0.2, ...o });
    this.cyl(part, cx, y0 - 0.04, cz, r * 1.03, r * 1.03, 0.16, o.band ?? C.gold, { radialSegments: 14, metalness: 0.5, roughness: 0.4 });
    this.cyl(part, cx, y0 + h - 0.03, cz, r * 0.1, 0.02, 0.42, C.gold, { radialSegments: 8, metalness: 0.55 });
    if (o.orb !== false) this.orb(part, cx, y0 + h + 0.48, cz, Math.max(0.09, r * 0.11), C.energy);
  }

  /** Emblem: gold ring with teal crystal (Namekian crest). */
  crestZ(part: string, x: number, y: number, z: number, r: number): void {
    this.torus(part, x, y, z, r, r * 0.22, C.gold, { rot: [Math.PI / 2, 0, 0], metalness: 0.55, roughness: 0.35 });
    this.ell(part, x, y, z + 0.02, r * 0.55, r * 0.55, r * 0.3, C.energy, { emissive: true, emissiveIntensity: 1.8, radialSegs: 8, heightSegs: 5 });
  }

  /** Hanging banner (part named `banner` so idle sway can target it). */
  banner(part: string, x: number, yTop: number, z: number, w: number, h: number, color = C.purple, trim = C.gold): void {
    this.cylBetween(part, x - w * 0.62, yTop, z, x + w * 0.62, yTop, z, 0.035, 0.035, C.wood, { radialSegments: 6 });
    for (let i = 0; i < 4; i++) {
      const yy = yTop - 0.05 - (h * (i + 0.5)) / 4;
      const ww = w * (1 - i * 0.06);
      this.pbox(part, x, yy, z + Math.sin(i * 1.1) * 0.02, ww, h / 4 + 0.02, 0.035, i % 2 === 0 ? color : shade(color, 0.12));
    }
    this.pbox(part, x, yTop - h * 0.5, z + 0.03, w * 0.4, h * 0.32, 0.03, trim);
    this.ell(part, x, yTop - h * 0.5, z + 0.055, w * 0.14, w * 0.14, 0.03, C.energy, { emissive: true, emissiveIntensity: 1.6, radialSegs: 8, heightSegs: 4 });
  }

  /** Stacked supply crate. */
  crate(part: string, x: number, y0: number, z: number, s = 0.7, color = C.wood, rotY = 0): void {
    this.box(part, x, y0 + s / 2, z, s, s, s, color, { bevel: 0.045, roughness: 0.78, rot: rotY ? [0, rotY, 0] : undefined });
    this.pbox(part, x, y0 + s / 2, z, s * 1.04, s * 0.14, s * 1.04, C.gold, { metalness: 0.45, roughness: 0.5, rot: rotY ? [0, rotY, 0] : undefined });
    this.pbox(part, x, y0 + s * 0.85, z, s * 0.8, s * 0.12, s * 0.8, shade(color, -0.2), { rot: rotY ? [0, rotY, 0] : undefined });
  }

  /** Small glowing Namekian window roundel. */
  porthole(part: string, x: number, y: number, z: number, r: number): void {
    this.torus(part, x, y, z, r, r * 0.24, C.gold, { rot: [Math.PI / 2, 0, 0], metalness: 0.55, roughness: 0.4 });
    this.cylBetween(part, x, y, z - 0.04, x, y, z + 0.03, r * 0.85, r * 0.85, C.energy, { radialSegments: 10, emissive: true, emissiveIntensity: 1.35 });
  }
}

/** Deterministic color jitter helper for foliage. */
export function leafShade(base: string, t: number): string {
  return t >= 0 ? mixHex(base, C.tealHi, t * 0.35) : mixHex(base, '#1c3d40', -t * 0.5);
}

export { steamPuffs, limbY, shade, mixHex, rng, material };
