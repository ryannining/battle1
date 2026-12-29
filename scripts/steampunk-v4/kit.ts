/**
 * Kerajaan Steampunk theme kit — extends shared V4Kit with brass/copper/steam helpers.
 * +Y up, +Z front, 1 unit = 1 meter. Deterministic (rng only).
 */
import {
  V4Kit, type MatOpts, type P, type Vec2, type Vec3,
  polyStar, polyArch, polyCircle, polyPolygon, shade, mixHex, rng, steamPuffs,
} from '../v4/kit.ts';

export const SP = {
  brick: '#8b4d38', brickHi: '#a8614a', brickLo: '#613527',
  stone: '#8d8678', stoneHi: '#b3aa98', stoneLo: '#615c53',
  brass: '#b98a3f', brassHi: '#e2b65c', brassLo: '#7d5c28',
  copper: '#a75c2f', copperHi: '#cc7d47', copperLo: '#6f3c1f',
  iron: '#4b4e54', ironHi: '#6f747c', ironLo: '#2b2d32',
  steel: '#7d8792', steelHi: '#abb4bf', steelLo: '#4e565f',
  wood: '#7b5635', woodHi: '#a0784d', woodLo: '#4f3720',
  leather: '#6a4529', leatherHi: '#8a5d3a', leatherLo: '#452b18',
  canvas: '#c8b58d', canvasLo: '#9b8965',
  roofCopper: '#3f7570', roofRust: '#8a4a32', roofTeal: '#2f5d61',
  glow: '#ffb347', fire: '#ff7a2a', cyan: '#7fe3ff', heal: '#7ef0c0',
  smoke: '#d8d2c6', white: '#f2ede2', glass: '#2f4f55', gold: '#e9bc50', cream: '#efe2c2',
  clothOlive: '#6f6a44', clothRed: '#8a3b2c', clothBlue: '#3e5a6b', clothTeal: '#3d7a78',
};

const SP_AUTO_TEX: Record<string, NonNullable<MatOpts['texture']>> = {
  [SP.brick]:   { kind: 'brick', scale: 1.8, strength: 0.78, bump: 0.85 },
  [SP.brickHi]: { kind: 'brick', scale: 1.8, strength: 0.76, bump: 0.82 },
  [SP.brickLo]: { kind: 'brick', scale: 1.8, strength: 0.78, bump: 0.85 },
  [SP.stone]:   { kind: 'stone', scale: 2.4, strength: 0.70, bump: 0.80 },
  [SP.stoneHi]: { kind: 'stone', scale: 2.4, strength: 0.64, bump: 0.74 },
  [SP.stoneLo]: { kind: 'stone', scale: 2.4, strength: 0.72, bump: 0.82 },
  [SP.roofCopper]: { kind: 'roof_tile', scale: 1.5, strength: 0.65, bump: 0.80 },
  [SP.roofTeal]:   { kind: 'roof_tile', scale: 1.5, strength: 0.65, bump: 0.80 },
  [SP.roofRust]:   { kind: 'roof_tile', scale: 1.5, strength: 0.68, bump: 0.82 },
  [SP.canvas]:   { kind: 'fabric', scale: 1.4, strength: 0.52, bump: 0.58 },
  [SP.canvasLo]: { kind: 'fabric', scale: 1.4, strength: 0.55, bump: 0.62 },
};

export class SteamKit extends V4Kit {
  constructor() {
    super({
      iron: SP.iron, ironLo: SP.ironLo, darkSteel: SP.steel, accent: SP.brass, accentHi: SP.brassHi,
      gold: SP.gold, glow: SP.glow, smoke: SP.smoke, white: SP.white, glassDark: SP.glass,
    });
  }

  override raw(part: string, kind: string, fields: P, color: string, o: MatOpts = {}): P {
    const autoTex = !o.texture && !o.emissive && !o.glass && (kind === 'box' || kind === 'beveledBox' || kind === 'taperedBox' || kind === 'extrude' || kind === 'cylinder')
      ? SP_AUTO_TEX[color]
      : undefined;
    return super.raw(part, kind, fields, color, autoTex ? { ...o, texture: autoTex } : o);
  }

  /** Toothed gear on an arbitrary axis plane (axis = normal direction). */
  gear(part: string, x: number, y: number, z: number, r: number, teeth: number, thick: number, color = SP.brass, axis: 'x' | 'y' | 'z' = 'z', o: MatOpts = {}): void {
    const prof = polyStar(r, r * 0.78, teeth, 0.12);
    this.polyExtrude(part, prof, thick, color, { axis, pos: [x, y, z], metalness: 0.62, roughness: 0.4, ...o });
    const hr = Math.max(0.04, r * 0.28);
    if (axis === 'z') this.cylBetween(part, x, y, z - thick * 1.3, x, y, z + thick * 1.3, hr, hr, SP.brassHi, { radialSegments: 10, metalness: 0.65, roughness: 0.35 });
    else if (axis === 'x') this.cylBetween(part, x - thick * 1.3, y, z, x + thick * 1.3, y, z, hr, hr, SP.brassHi, { radialSegments: 10, metalness: 0.65, roughness: 0.35 });
    else this.cylBetween(part, x, y - thick * 1.3, z, x, y + thick * 1.3, z, hr, hr, SP.brassHi, { radialSegments: 10, metalness: 0.65, roughness: 0.35 });
  }

  /** Curved pipe/tube (all point radii clamped to the 0.035 m contract minimum). */
  pipe(part: string, pts: Array<[number, number, number]>, r = 0.07, color = SP.copper, o: MatOpts = {}): P {
    const rr = Math.max(0.035, r);
    return this.tube(part, pts.map(([x, y, z]) => [x, y, z, rr] as [number, number, number, number]), color, { radialSegments: 7, metalness: 0.55, roughness: 0.45, ...o });
  }

  /** Vertical riveted boiler drum with dome, iron bands, gauge and valve. */
  boiler(part: string, x: number, y0: number, z: number, r: number, h: number, color = SP.copper, o: { bands?: boolean; gauge?: boolean; dome?: boolean } = {}): void {
    this.cyl(part, x, y0, z, r, r, h, color, { radialSegments: 14, metalness: 0.5, roughness: 0.45, top: shade(color, 0.18), bot: shade(color, -0.25) });
    if (o.dome !== false) this.ell(part, x, y0 + h, z, r * 0.98, r * 0.42, r * 0.98, color, { radialSegs: 12, heightSegs: 6, metalness: 0.5, roughness: 0.45 });
    this.cyl(part, x, y0 - 0.02, z, r * 1.08, r * 1.08, 0.16, SP.iron, { radialSegments: 14, metalness: 0.5, roughness: 0.55 });
    if (o.bands !== false) {
      for (const f of [0.26, 0.7]) this.torus(part, x, y0 + h * f, z, r * 1.01, Math.max(0.035, r * 0.075), SP.brassLo, { metalness: 0.6, roughness: 0.4 });
    }
    if (o.gauge !== false) {
      this.cylBetween(part, x, y0 + h * 0.52, z + r * 0.94, x, y0 + h * 0.52, z + r * 1.04, r * 0.2, r * 0.2, SP.brass, { radialSegments: 10, metalness: 0.6 });
      this.cylBetween(part, x, y0 + h * 0.52, z + r * 1.04, x, y0 + h * 0.52, z + r * 1.07, r * 0.15, r * 0.15, SP.cream, { radialSegments: 10 });
    }
  }

  /** Brick smokestack with brass rim. Returns top Y. */
  chimney(part: string, x: number, y0: number, z: number, r: number, h: number, color = SP.brick, o: { cap?: string; rim?: boolean } = {}): number {
    this.cyl(part, x, y0, z, r * 1.16, r * 0.86, h, color, { radialSegments: 12, roughness: 0.85, metalness: 0.05 });
    if (o.rim !== false) {
      this.torus(part, x, y0 + h - 0.1, z, r * 0.9, Math.max(0.05, r * 0.2), o.cap ?? SP.brass, { metalness: 0.6, roughness: 0.4 });
      this.cyl(part, x, y0 + h - 0.06, z, r * 0.74, r * 0.74, 0.14, SP.ironLo, { radialSegments: 12 });
    }
    return y0 + h;
  }

  /** Puff stack (part name usually 'smoke'). */
  smoke(part: string, x: number, y: number, z: number, s = 0.28, n = 3): void {
    for (let i = 0; i < n; i++) {
      const t = i / Math.max(1, n - 1);
      this.ell(part, x + Math.sin(i * 2.1 + x) * s * 0.5 * t, y + i * s * 0.95, z + Math.cos(i * 1.6 + z) * s * 0.35 * t, s * (1 + t * 0.75), s * (0.9 + t * 0.55), s * (1 + t * 0.7), i === 0 ? SP.white : SP.smoke, { opacity: 0.62 - t * 0.16, roughness: 0.95, metalness: 0, radialSegs: 8, heightSegs: 5 });
    }
  }

  /** Brass street lantern on an iron post. Returns top Y. */
  lamp(part: string, x: number, y0: number, z: number, h = 1.7, color = SP.glow): number {
    this.cyl(part, x, y0, z, 0.12, 0.08, 0.16, SP.iron, { radialSegments: 8, metalness: 0.5 });
    this.cyl(part, x, y0 + 0.14, z, 0.055, 0.045, h - 0.14, SP.ironHi, { radialSegments: 8, metalness: 0.55, roughness: 0.45 });
    const ly = y0 + h + 0.08;
    this.ell(part, x, ly, z, 0.14, 0.17, 0.14, color, { emissive: true, emissiveIntensity: 1.8, radialSegs: 8, heightSegs: 5 });
    this.torus(part, x, ly, z, 0.15, 0.035, SP.brass, { rot: [Math.PI / 2, 0, 0], metalness: 0.6 });
    this.cyl(part, x, ly + 0.15, z, 0.16, 0.03, 0.12, SP.brassLo, { radialSegments: 8, metalness: 0.6 });
    return ly + 0.27;
  }

  /** Clock face on a +Z wall. */
  clock(part: string, x: number, y: number, z: number, r: number): void {
    this.cylBetween(part, x, y, z - 0.06, x, y, z + 0.12, r * 1.14, r * 1.14, SP.brass, { radialSegments: 16, metalness: 0.6, roughness: 0.38 });
    this.cylBetween(part, x, y, z + 0.12, x, y, z + 0.16, r, r, SP.cream, { radialSegments: 16, roughness: 0.6 });
    this.torus(part, x, y, z + 0.17, r * 0.97, Math.max(0.035, r * 0.085), SP.brassHi, { rot: [Math.PI / 2, 0, 0], metalness: 0.65, roughness: 0.35 });
    this.pbox(part, x, y + r * 0.26, z + 0.19, r * 0.1, r * 0.62, 0.05, SP.ironLo);
    this.pbox(part, x + r * 0.22, y + r * 0.08, z + 0.205, r * 0.5, r * 0.085, 0.05, SP.ironLo, { rot: [0, 0, -0.35] });
    this.ell(part, x, y, z + 0.21, r * 0.09, r * 0.09, r * 0.05, SP.brassHi, { radialSegs: 8, heightSegs: 4, metalness: 0.6 });
  }

  /** Arch-shaped wall panel (base at yBase, facing +Z). */
  archPanel(part: string, x: number, yBase: number, z: number, w: number, h: number, depth: number, color: string, o: MatOpts = {}): P {
    return this.polyExtrude(part, polyArch(w, h, 8), depth, color, { axis: 'z', pos: [x, yBase, z], ...o });
  }

  /** Banded wooden crate. */
  crate(part: string, x: number, y0: number, z: number, w = 0.8, h = 0.8, d = 0.8, color = SP.wood): void {
    this.box(part, x, y0 + h / 2, z, w, h, d, color, { bevel: 0.035, roughness: 0.8, metalness: 0.05 });
    for (const sx of [-1, 1]) {
      this.pbox(part, x + sx * (w / 2 - 0.045), y0 + h / 2, z, 0.09, h + 0.03, d + 0.03, SP.woodLo);
      this.pbox(part, x, y0 + h / 2, z + sx * (d / 2 - 0.02), w + 0.02, 0.09, 0.04, SP.woodLo);
    }
    this.pbox(part, x, y0 + h * 0.72, z, w + 0.03, 0.07, d + 0.03, SP.brassLo, { metalness: 0.55, roughness: 0.45 });
    this.pbox(part, x, y0 + h * 0.28, z, w + 0.03, 0.07, d + 0.03, SP.brassLo, { metalness: 0.55, roughness: 0.45 });
  }

  /** Bulging wooden barrel with iron hoops. */
  barrel(part: string, x: number, y0: number, z: number, r = 0.34, h = 0.86, color = SP.wood): void {
    this.lathe(part, x, z, [
      { y: y0, rx: r * 0.82, rz: r * 0.82 },
      { y: y0 + h * 0.28, rx: r, rz: r },
      { y: y0 + h * 0.62, rx: r, rz: r },
      { y: y0 + h * 0.94, rx: r * 0.84, rz: r * 0.84 },
      { y: y0 + h, rx: r * 0.76, rz: r * 0.76 },
    ], color, { radialSegments: 12, roughness: 0.82, metalness: 0.05 });
    for (const f of [0.2, 0.8]) this.torus(part, x, y0 + h * f, z, r * (f < 0.5 ? 0.93 : 0.95), Math.max(0.035, r * 0.09), SP.iron, { metalness: 0.55, roughness: 0.5 });
  }

  /** Sloped gable roof with ridge along Z (contour in X-Y extruded along Z). */
  roofGableZ(part: string, cx: number, yBase: number, cz: number, width: number, depth: number, rise: number, color: string, o: { cap?: string; overhang?: number; ridge?: boolean } = {}): void {
    const over = o.overhang ?? 0.3;
    const w = width + over * 2, d = depth + over * 2;
    this.polyExtrude(part, [[-w / 2, 0], [w / 2, 0], [0, rise]], d, color, { axis: 'z', pos: [cx, yBase, cz], roughness: 0.68, metalness: 0.22 });
    if (o.ridge !== false) this.box(part, cx, yBase + rise + 0.04, cz, 0.2, 0.12, d + 0.12, o.cap ?? SP.brass, { bevel: 0.03, metalness: 0.55, roughness: 0.4 });
  }

  /** Onion dome (polyLathe) + brass finial. Returns top Y. */
  onionDome(part: string, x: number, y0: number, z: number, r: number, h: number, color = SP.roofCopper): number {
    this.polyLathe(part, x, z, [
      [r, 0], [r * 0.94, h * 0.12], [r * 1.16, h * 0.34], [r * 1.0, h * 0.56],
      [r * 0.58, h * 0.78], [r * 0.2, h * 0.92], [0.03, h],
    ], color, { y0, radialSegments: 14, metalness: 0.4, roughness: 0.55 });
    this.cyl(part, x, y0 + h - 0.05, z, r * 0.08, 0.03, 0.34, SP.gold, { radialSegments: 8, metalness: 0.65, roughness: 0.35 });
    this.ell(part, x, y0 + h + 0.32, z, r * 0.12, r * 0.12, r * 0.12, SP.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.65, roughness: 0.35 });
    return y0 + h + 0.44;
  }

  /** Faceted metal/stone rock built from an irregular lathe stack. */
  facetedRock(part: string, x: number, y0: number, z: number, r: number, h: number, color = SP.stone, seed = 1, o: MatOpts = {}): void {
    const rnd = rng(seed);
    const rings: Array<{ y: number; rx: number; rz: number; cx: number; cz: number; color?: string }> = [];
    const n = 5;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const prof = Math.sin(Math.min(1, 0.18 + t * 0.86) * Math.PI) ** 0.62;
      const rr = r * (0.55 + 0.45 * prof) * (0.86 + rnd() * 0.24);
      const off = (1 - t) * r * 0.16;
      rings.push({
        y: y0 + h * t,
        rx: Math.max(0.03, rr * (0.9 + rnd() * 0.2)),
        rz: Math.max(0.03, rr * (0.82 + rnd() * 0.28)),
        cx: (rnd() - 0.5) * off, cz: (rnd() - 0.5) * off,
        color: mixHex(shade(color, -0.2), shade(color, 0.18), t),
      });
    }
    rings[n].rx = Math.max(0.03, r * 0.16); rings[n].rz = Math.max(0.03, r * 0.13);
    this.lathe(part, x, z, rings, color, { radialSegments: 7, roughness: 0.88, metalness: 0.06, ...o });
  }

  /** Small brass/copper ore nugget cluster. */
  oreNuggets(part: string, x: number, y: number, z: number, s = 0.12, seed = 3, color = SP.copper): void {
    const rnd = rng(seed);
    for (let i = 0; i < 3; i++) {
      const px = x + (rnd() - 0.5) * s * 2.2, pz = z + (rnd() - 0.5) * s * 2.2;
      this.ell(part, px, y + s * 0.25, pz, s * (0.5 + rnd() * 0.5), s * (0.4 + rnd() * 0.4), s * (0.5 + rnd() * 0.5), i % 2 ? color : SP.brass, { radialSegs: 6, heightSegs: 4, metalness: 0.7, roughness: 0.35 });
    }
  }
}
