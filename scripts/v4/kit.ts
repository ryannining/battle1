/**
 * Shared V4 modelling kit (forge-mesh-v4) — the ONE place for generic helpers.
 *
 * Location: `scripts/v4/kit.ts`. Do not copy this class into per-theme scripts
 * or temporary files. Theme folders (e.g. `scripts/<theme>-v4/kit.ts`) extend
 * `V4Kit` with era-specific helpers (gear, boiler, lantern, clock, ...).
 *
 * Conventions: +Y = up, +Z = front (weapons, muzzles, doors), 1.0 unit = 1 m.
 * All geometry is deterministic (use `rng(seed)` instead of Math.random()).
 */
export type P = Record<string, any>;
export type Vec3 = [number, number, number];

export function hexToRgb(hex: string): Vec3 {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
export function rgbToHex(r: number, g: number, b: number): string {
  const q = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${q(r)}${q(g)}${q(b)}`;
}
export function shade(hex: string, amt: number): string {
  const [r, g, b] = hexToRgb(hex);
  if (amt >= 0) return rgbToHex(r + (255 - r) * amt, g + (255 - g) * amt, b + (255 - b) * amt);
  return rgbToHex(r * (1 + amt), g * (1 + amt), b * (1 + amt));
}
export function mixHex(a: string, b: string, t: number): string {
  const A = hexToRgb(a), B = hexToRgb(b);
  return rgbToHex(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t);
}

/** Deterministic pseudo-random, so rebuilding a theme gives identical assets. */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface MatOpts {
  top?: string;
  bot?: string;
  emissive?: boolean;
  emissiveIntensity?: number;
  glass?: boolean;
  opacity?: number;
  roughness?: number;
  metalness?: number;
  shading?: 'flat' | 'smooth';
  bevel?: number;
  radialSegments?: number;
  radialSegs?: number;
  heightSegs?: number;
  rot?: Vec3;
  scale?: Vec3;
  [k: string]: any;
}

/** Material defaults: subtle top/bottom gradient makes the planar-shaded V4 mesh read chunky and voxel-like. */
export function material(color: string, o: MatOpts = {}): P {
  const top = o.top ?? shade(color, 0.16);
  const bot = o.bot ?? shade(color, -0.22);
  return {
    color, topColor: top, botColor: bot,
    shading: o.shading ?? 'flat',
    roughness: o.roughness ?? 0.72,
    metalness: o.metalness ?? 0.12,
    ...(o.emissive ? { emissive: true, emissiveIntensity: o.emissiveIntensity ?? 1.7 } : {}),
    ...(o.glass ? { glass: true, opacity: o.opacity ?? 0.55, roughness: 0.2 } : {}),
    ...(o.opacity !== undefined && !o.glass ? { opacity: o.opacity } : {}),
  };
}

/** Default colours used by optional helper parameters. A theme Kit overrides these. */
export interface KitColors {
  iron: string;
  ironLo: string;
  darkSteel: string;
  accent: string;
  accentHi: string;
  gold: string;
  glow: string;
  smoke: string;
  white: string;
  glassDark: string;
}

const DEFAULT_COLORS: KitColors = {
  iron: '#5a5d63',
  ironLo: '#303237',
  darkSteel: '#555e66',
  accent: '#c49a4a',
  accentHi: '#e6c67a',
  gold: '#dfad3a',
  glow: '#ffb347',
  smoke: '#d2cfc8',
  white: '#ece7dc',
  glassDark: '#3c6d70',
};

export class V4Kit {
  parts: P[] = [];
  colors: KitColors;

  constructor(colors: Partial<KitColors> = {}) {
    this.colors = { ...DEFAULT_COLORS, ...colors };
  }

  raw(part: string, kind: string, fields: P, color: string, o: MatOpts = {}): P {
    const m = material(color, o);
    const p: P = { part, kind, ...m, ...fields };
    if (o.rot) p.rot = o.rot;
    if (o.scale) p.scale = o.scale;
    if (o.radialSegments !== undefined) p.radialSegments = o.radialSegments;
    if (o.radialSegs !== undefined) p.radialSegs = o.radialSegs;
    if (o.heightSegs !== undefined) p.heightSegs = o.heightSegs;
    if (o.bevel !== undefined) p.bevel = o.bevel;
    this.parts.push(p);
    return p;
  }

  /** Chamfered box by centre + size (the main building block). */
  box(part: string, cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, color: string, o: MatOpts = {}): P {
    const bevel = o.bevel ?? Math.min(0.035, Math.min(sx, sy, sz) * 0.22);
    return this.raw(part, 'beveledBox', { cx, cy, cz, sx, sy, sz, bevel }, color, o);
  }

  /** Plain box for tiny details (cheaper than beveled). */
  pbox(part: string, cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, color: string, o: MatOpts = {}): P {
    return this.raw(part, 'box', { cx, cy, cz, sx, sy, sz }, color, o);
  }

  /** Tapered rectangular prism (base at y0, top at y0+h). */
  taper(part: string, cx: number, y0: number, cz: number, wBot: number, dBot: number, wTop: number, dTop: number, h: number, color: string, o: MatOpts = {}): P {
    return this.raw(part, 'taperedBox', { cx, cy: y0 + h / 2, cz, wBot, dBot, wTop, dTop, h }, color, o);
  }

  ell(part: string, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, color: string, o: MatOpts = {}): P {
    return this.raw(part, 'ellipsoid', { cx, cy, cz, rx, ry, rz, radialSegs: o.radialSegs ?? 10, heightSegs: o.heightSegs ?? 6 }, color, o);
  }

  /** Vertical cylinder/cone from y0 up to y0+h. */
  cyl(part: string, cx: number, y0: number, cz: number, rBot: number, rTop: number, h: number, color: string, o: MatOpts = {}): P {
    return this.raw(part, 'cylinder', { x0: cx, y0, z0: cz, x1: cx, y1: y0 + h, z1: cz, rBot, rTop, radialSegments: o.radialSegments ?? 10 }, color, o);
  }

  /** Cylinder/cone between two arbitrary points. */
  cylBetween(part: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r0: number, r1: number, color: string, o: MatOpts = {}): P {
    return this.raw(part, 'cylinder', { x0, y0, z0, x1, y1, z1, rBot: r0, rTop: r1, radialSegments: o.radialSegments ?? 10 }, color, o);
  }

  /** Organic curved tube through points [x,y,z,r]. Keep end radius >= 0.035 m. */
  tube(part: string, pts: Array<[number, number, number, number]>, color: string, o: MatOpts = {}): P {
    return this.raw(part, 'tube', { points: pts.map(([x, y, z, r]) => ({ x, y, z, r })), radialSegments: o.radialSegments ?? 6 }, color, o);
  }

  /** Torus lying flat (axis Y) by default. Rotate to face ±X / ±Z. */
  torus(part: string, x: number, y: number, z: number, radius: number, tubeRadius: number, color: string, o: MatOpts = {}): P {
    return this.raw(part, 'torus', { pos: [x, y, z], radius, tubeRadius }, color, o);
  }

  /** Body of revolution around Y, rings are absolute world heights. */
  lathe(part: string, x: number, z: number, rings: Array<{ y: number; rx: number; rz?: number; color?: string }>, color: string, o: MatOpts = {}): P {
    return this.raw(part, 'lathe', { pos: [x, 0, z], rings, radialSegments: o.radialSegments ?? 10 }, color, o);
  }

  /** Flat ring / collar on the ground plane. */
  ring(part: string, x: number, y: number, z: number, radius: number, tubeRadius: number, color: string, o: MatOpts = {}): P {
    return this.torus(part, x, y, z, radius, tubeRadius, color, o);
  }

  /** Wheel with its axle along X (rolls toward +Z). */
  wheel(part: string, cx: number, cy: number, cz: number, r: number, thick: number, tire = this.colors.iron, hub = this.colors.accent, o: MatOpts = {}): void {
    this.cylBetween(part, cx - thick / 2, cy, cz, cx + thick / 2, cy, cz, r, r, tire, { radialSegments: 14, roughness: 0.84, ...o });
    this.cylBetween(part, cx - thick * 0.58, cy, cz, cx + thick * 0.58, cy, cz, r * 0.66, r * 0.66, hub, { radialSegments: 12, roughness: 0.48, metalness: 0.55 });
    this.cylBetween(part, cx - thick * 0.72, cy, cz, cx + thick * 0.72, cy, cz, r * 0.25, r * 0.25, this.colors.darkSteel, { radialSegments: 10, roughness: 0.5, metalness: 0.5 });
    const spokeLen = r * 1.72;
    for (let i = 0; i < 3; i++) {
      this.pbox(part, cx, cy, cz, thick * 1.08, r * 0.11, spokeLen, shade(hub, -0.18), { rot: [((i * Math.PI) / 3), 0, 0] });
    }
    // Outer rim rings on both faces.
    for (const side of [-1, 1]) {
      this.torus(part, cx + side * (thick / 2 + 0.012), cy, cz, r * 0.86, Math.max(0.018, r * 0.075), shade(hub, 0.1), { rot: [0, 0, Math.PI / 2], metalness: 0.6, roughness: 0.42 });
    }
  }

  /** Row of rivets on a +Z face. */
  rivetsZ(part: string, x0: number, x1: number, y: number, z: number, n: number, color = this.colors.accentHi, r = 0.035): void {
    for (let i = 0; i < n; i++) {
      const x = n === 1 ? (x0 + x1) / 2 : x0 + ((x1 - x0) * i) / (n - 1);
      this.ell(part, x, y, z, r, r, r * 0.55, color, { radialSegs: 6, heightSegs: 4, metalness: 0.55, roughness: 0.4 });
    }
  }

  /** Row of rivets on a ±X face. */
  rivetsX(part: string, x: number, y: number, z0: number, z1: number, n: number, color = this.colors.accentHi, r = 0.035): void {
    for (let i = 0; i < n; i++) {
      const z = n === 1 ? (z0 + z1) / 2 : z0 + ((z1 - z0) * i) / (n - 1);
      this.ell(part, x, y, z, r * 0.55, r, r, color, { radialSegs: 6, heightSegs: 4, metalness: 0.55, roughness: 0.4 });
    }
  }

  /** A riveted metal band around a rectangular block (front + sides), cheap detail. */
  bandZ(part: string, cx: number, cy: number, z: number, width: number, height: number, color = this.colors.accent, thick = 0.06): void {
    this.pbox(part, cx, cy, z, width, height, thick, color, { metalness: 0.5, roughness: 0.45 });
    this.rivetsZ(part, cx - width * 0.42, cx + width * 0.42, cy, z + thick * 0.55, Math.max(3, Math.round(width / 0.24)), this.colors.accentHi, Math.min(0.035, height * 0.3));
  }

  /** Row of crenellations (merlons) along X on a wall top. */
  merlonsX(part: string, x0: number, x1: number, y: number, z: number, depth: number, count: number, color: string, w = 0.55, h = 0.5, cap = this.colors.accent): void {
    const span = x1 - x0;
    const step = span / count;
    for (let i = 0; i < count; i++) {
      const x = x0 + step * (i + 0.5);
      this.box(part, x, y + h / 2, z, Math.min(w, step * 0.72), h, depth, color, { bevel: 0.025, roughness: 0.84 });
      this.pbox(part, x, y + h + 0.04, z, Math.min(w, step * 0.72) * 0.92, 0.08, depth * 1.04, cap, { metalness: 0.45, roughness: 0.5 });
    }
  }

  /** Row of merlons along Z (for the V wall / +Z wing). */
  merlonsZ(part: string, z0: number, z1: number, y: number, x: number, depth: number, count: number, color: string, w = 0.55, h = 0.5, cap = this.colors.accent): void {
    const span = z1 - z0;
    const step = span / count;
    for (let i = 0; i < count; i++) {
      const z = z0 + step * (i + 0.5);
      this.box(part, x, y + h / 2, z, depth, h, Math.min(w, step * 0.72), color, { bevel: 0.025, roughness: 0.84 });
      this.pbox(part, x, y + h + 0.04, z, depth * 1.04, 0.08, Math.min(w, step * 0.72) * 0.92, cap, { metalness: 0.45, roughness: 0.5 });
    }
  }

  /** Gabled roof (ridge along X) with thick eaves, ridge cap and metal ribs. */
  gableRoofX(part: string, cx: number, yBase: number, cz: number, width: number, depth: number, rise: number, color: string, o: { cap?: string; overhang?: number; ribs?: number; ribColor?: string; endWalls?: boolean; wallColor?: string; steps?: number } = {}): void {
    const over = o.overhang ?? 0.35;
    const w = width + over * 2;
    const d = depth + over * 2;
    const steps = o.steps ?? Math.max(4, Math.round(rise / 0.32));
    const cap = o.cap ?? this.colors.accent;
    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps;
      const dd = d * (1 - t * 0.98);
      const yy = yBase + rise * (i / steps);
      const th = rise / steps + 0.06;
      this.box(part, cx, yy + th / 2, cz, w, th, dd, shade(color, (i / steps - 0.5) * 0.1), { bevel: 0.025, roughness: 0.7, metalness: 0.25 });
    }
    // ridge cap
    this.box(part, cx, yBase + rise + 0.08, cz, w + 0.16, 0.16, 0.28, cap, { bevel: 0.04, metalness: 0.55, roughness: 0.4 });
    for (const sx of [-1, 1]) this.ell(part, cx + sx * (w / 2 + 0.08), yBase + rise + 0.14, cz, 0.16, 0.2, 0.16, cap, { radialSegs: 8, heightSegs: 5, metalness: 0.55 });
    // roof ribs along the slope (on both faces) as flat strips
    const ribs = o.ribs ?? Math.max(3, Math.round(w / 0.9));
    for (let j = 0; j < ribs; j++) {
      const xx = cx - w / 2 + (w * (j + 0.5)) / ribs;
      for (const sz of [-1, 1]) {
        const slopeLen = Math.hypot(rise, d / 2) * 0.94;
        const ang = Math.atan2(rise, d / 2) * sz;
        this.pbox(part, xx, yBase + rise / 2 + 0.03, cz + (sz * d) / 4, 0.07, 0.06, slopeLen, o.ribColor ?? cap, { rot: [ang, 0, 0], metalness: 0.5, roughness: 0.46 });
      }
    }
  }

  /** Simple double-pitch roof with ridge along Z (for wings facing sideways). */
  gableRoofZ(part: string, cx: number, yBase: number, cz: number, width: number, depth: number, rise: number, color: string, o: { cap?: string; overhang?: number } = {}): void {
    const over = o.overhang ?? 0.35;
    const w = width + over * 2;
    const d = depth + over * 2;
    const steps = Math.max(4, Math.round(rise / 0.32));
    const cap = o.cap ?? this.colors.accent;
    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps;
      const ww = w * (1 - t * 0.98);
      const yy = yBase + rise * (i / steps);
      const th = rise / steps + 0.06;
      this.box(part, cx, yy + th / 2, cz, ww, th, d, shade(color, (i / steps - 0.5) * 0.1), { bevel: 0.025, roughness: 0.7, metalness: 0.25 });
    }
    this.box(part, cx, yBase + rise + 0.08, cz, 0.28, 0.16, d + 0.16, cap, { bevel: 0.04, metalness: 0.55, roughness: 0.4 });
    for (const sz of [-1, 1]) this.ell(part, cx, yBase + rise + 0.14, cz + sz * (d / 2 + 0.08), 0.16, 0.2, 0.16, cap, { radialSegs: 8, heightSegs: 5, metalness: 0.55 });
  }

  /** Stepped dome (stacked lathe rings) with finial. */
  dome(part: string, cx: number, y0: number, cz: number, r: number, h: number, color: string, o: MatOpts = {}): void {
    const rings: Array<{ y: number; rx: number; rz?: number }> = [];
    const N = 7;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const rr = r * Math.cos(t * Math.PI * 0.5) ** 0.72 * (1 - 0.08 * t);
      rings.push({ y: y0 + h * Math.sin(t * Math.PI * 0.5), rx: Math.max(0.03, rr) });
    }
    this.lathe(part, cx, cz, rings, color, { radialSegments: 12, metalness: 0.35, roughness: 0.6, ...o });
    this.cyl(part, cx, y0 + h - 0.02, cz, r * 0.12, 0.015, 0.55, this.colors.gold, { radialSegments: 8, metalness: 0.55 });
    this.ell(part, cx, y0 + h + 0.56, cz, 0.11, 0.11, 0.11, this.colors.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.55 });
  }

  /** Small glowing window with frame on a +Z face. */
  windowZ(part: string, cx: number, cy: number, z: number, w: number, h: number, o: { frame?: string; glow?: boolean; arch?: boolean } = {}): void {
    const frame = o.frame ?? this.colors.accent;
    this.box(part, cx, cy, z, w + 0.16, h + 0.16, 0.1, frame, { bevel: 0.025, metalness: 0.5, roughness: 0.45 });
    this.pbox(part, cx, cy, z + 0.06, w, h, 0.06, o.glow === false ? this.colors.glassDark : this.colors.glow, { ...(o.glow === false ? { glass: true, opacity: 0.55 } : { emissive: true, emissiveIntensity: 1.25 }) });
    this.pbox(part, cx, cy, z + 0.1, 0.045, h, 0.04, this.colors.ironLo);
    this.pbox(part, cx, cy, z + 0.1, w, 0.045, 0.04, this.colors.ironLo);
    if (o.arch !== false) this.cylBetween(part, cx, cy + h / 2, z, cx, cy + h / 2, z + 0.08, w * 0.56, w * 0.56, this.colors.ironLo, { radialSegments: 10, roughness: 0.5 });
  }

  /** Window on ±X face. */
  windowX(part: string, x: number, cy: number, cz: number, w: number, h: number, o: { frame?: string; glow?: boolean } = {}): void {
    const frame = o.frame ?? this.colors.accent;
    this.box(part, x, cy, cz, 0.1, h + 0.16, w + 0.16, frame, { bevel: 0.025, metalness: 0.5, roughness: 0.45 });
    this.pbox(part, x + Math.sign(x) * 0.06, cy, cz, 0.06, h, w, o.glow === false ? this.colors.glassDark : this.colors.glow, { ...(o.glow === false ? { glass: true, opacity: 0.55 } : { emissive: true, emissiveIntensity: 1.25 }) });
    this.pbox(part, x + Math.sign(x) * 0.1, cy, cz, 0.04, h, 0.045, this.colors.ironLo);
    this.pbox(part, x + Math.sign(x) * 0.1, cy, cz, 0.04, 0.045, w, this.colors.ironLo);
  }

  /** Flag on a pole. Name the part `flag` so the stock prop sway can animate it. */
  flag(part: string, x: number, yPoleBase: number, z: number, poleH: number, w: number, h: number, color: string, poleColor: string): void {
    this.cyl(part, x, yPoleBase, z, 0.045, 0.03, poleH, poleColor, { radialSegments: 6, metalness: 0.5 });
    this.ell(part, x, yPoleBase + poleH + 0.04, z, 0.08, 0.08, 0.08, this.colors.gold, { radialSegs: 8, heightSegs: 4, metalness: 0.55 });
    const yy = yPoleBase + poleH - h / 2 - 0.08;
    for (let i = 0; i < 4; i++) {
      const seg = w / 4;
      const xx = x + seg * (i + 0.5);
      const wave = Math.sin(i * 1.4) * 0.035;
      this.pbox(part, xx, yy + wave, z, seg + 0.02, h * (1 - i * 0.07), 0.035, i % 2 === 0 ? color : shade(color, 0.16), { rot: [0, (i - 1.5) * 0.08, 0] });
    }
    this.pbox(part, x + w * 0.5, yy, z + 0.025, w * 0.55, h * 0.22, 0.03, this.colors.gold);
  }

  /** Emit a V4 asset with registry metadata. */
  finish(id: string, registryId: string, name: string, category: string, rigKind: string, extra: P = {}): P {
    return {
      format: 'forge-mesh-v4', id, registryId, name, category, rigKind,
      shadingMode: 'pbr', surfaceStyle: 'faceted', handedness: 'right', voxelScale: 1,
      ...extra, parts: this.parts,
    };
  }
}

/** Small pile of steam/smoke puffs (opacity) for chimneys, engines and vents. */
export function steamPuffs(k: V4Kit, part: string, x: number, y: number, z: number, s = 0.3, count = 3): void {
  for (let i = 0; i < count; i++) {
    const t = i / Math.max(1, count - 1);
    k.ell(part, x + Math.sin(i * 2.2 + x) * s * 0.55 * t, y + i * s * 0.9, z + Math.cos(i * 1.7 + z) * s * 0.3 * t, s * (1 + t * 0.8), s * (0.9 + t * 0.6), s * (1 + t * 0.7), i === 0 ? k.colors.white : k.colors.smoke, { opacity: 0.72 - t * 0.2, roughness: 0.95, metalness: 0, radialSegs: 8, heightSegs: 5 });
  }
}

/** Build arm/leg limb as one part from a tapered cylinder. */
export function limbY(k: V4Kit, part: string, x: number, yTop: number, z: number, len: number, rTop: number, rBot: number, color: string, o: MatOpts = {}): void {
  k.cylBetween(part, x, yTop, z, x, yTop - len, z, rTop, rBot, color, { radialSegments: 8, ...o });
}
