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
export type Vec2 = [number, number];
export type Vec3 = [number, number, number];
export type SweepPoint =
  | [number, number, number]
  | [number, number, number, number]
  | [number, number, number, number, number]
  | {
      x: number; y: number; z: number;
      scale?: number | [number, number];
      sx?: number; sy?: number;
      twist?: number;
    };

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

// ---------- 2D Polyline Shape Generators (for polyExtrude / polySweep) ----------

/** Rectangle (optionally rounded) centred at [0, 0]. */
export function polyRect(w: number, h: number, cornerRadius = 0, segs = 4): Vec2[] {
  const hw = Math.max(0.004, Math.abs(w) * 0.5);
  const hh = Math.max(0.004, Math.abs(h) * 0.5);
  const r = Math.max(0, Math.min(Math.min(hw, hh) * 0.92, Math.abs(cornerRadius)));
  if (r < 1e-4) return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
  const pts: Vec2[] = [];
  const corners: Array<[number, number, number, number]> = [
    [hw - r, -hh + r, -Math.PI / 2, 0],
    [hw - r, hh - r, 0, Math.PI / 2],
    [-hw + r, hh - r, Math.PI / 2, Math.PI],
    [-hw + r, -hh + r, Math.PI, Math.PI * 1.5],
  ];
  const n = Math.max(2, segs);
  for (const [ox, oy, a0, a1] of corners) {
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      pts.push([ox + Math.cos(a) * r, oy + Math.sin(a) * r]);
    }
  }
  return pts;
}

/** Circle / regular ellipse polyline centred at [0, 0]. */
export function polyCircle(r: number, segs = 12, ry?: number): Vec2[] {
  const n = Math.max(3, Math.round(segs));
  const rx = Math.max(0.004, Math.abs(r));
  const rY = Math.max(0.004, Math.abs(ry ?? r));
  const pts: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push([Math.cos(a) * rx, Math.sin(a) * rY]);
  }
  return pts;
}

/** Regular N-sided polygon (3=triangle, 6=hex, 8=octagon, etc.). */
export function polyPolygon(r: number, sides: number, rotRad = 0): Vec2[] {
  const n = Math.max(3, Math.round(sides));
  const pts: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const a = rotRad + (i / n) * Math.PI * 2;
    pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return pts;
}

/** Star / gear-like 2D profile. */
export function polyStar(rOuter: number, rInner: number, points = 5, rotRad = 0): Vec2[] {
  const n = Math.max(3, Math.round(points)) * 2;
  const pts: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const a = rotRad + (i / n) * Math.PI * 2;
    const rr = i % 2 === 0 ? rOuter : rInner;
    pts.push([Math.cos(a) * rr, Math.sin(a) * rr]);
  }
  return pts;
}

/** Arch silhouette with base at v=0 and crown at v=h. */
export function polyArch(w: number, h: number, segs = 8): Vec2[] {
  const hw = Math.max(0.01, w * 0.5);
  const r = Math.min(hw, Math.max(0.01, h * 0.6));
  const springY = Math.max(0.01, h - r);
  const pts: Vec2[] = [[-hw, 0], [hw, 0], [hw, springY]];
  const n = Math.max(4, segs);
  for (let i = 1; i < n; i++) {
    const a = (i / n) * Math.PI;
    pts.push([Math.cos(a) * hw, springY + Math.sin(a) * r]);
  }
  pts.push([-hw, springY]);
  return pts;
}

/** Gable house wall silhouette: base at v=0, eaves at wallH, peak at wallH+roofH. */
export function polyGable(w: number, wallH: number, roofH: number): Vec2[] {
  const hw = Math.max(0.01, w * 0.5);
  return [[-hw, 0], [hw, 0], [hw, wallH], [0, wallH + roofH], [-hw, wallH]];
}

/** Aerodynamic airfoil / blade cross-section along U (leading edge +U, trailing edge -U). */
export function polyAirfoil(chord: number, thick: number, segs = 10): Vec2[] {
  const c = Math.max(0.02, chord);
  const t = Math.max(0.005, thick);
  const pts: Vec2[] = [];
  for (let i = 0; i <= segs; i++) {
    const x = i / segs; // 0=leading, 1=trailing
    const yt = 5 * t * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1015 * x ** 4);
    pts.push([(0.5 - x) * c, yt]);
  }
  for (let i = segs - 1; i >= 1; i--) {
    const x = i / segs;
    const yt = 5 * t * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1015 * x ** 4);
    pts.push([(0.5 - x) * c, -yt]);
  }
  return pts;
}

/** Stadium / capsule silhouette (ideal for tank tracks, shields, hulls). */
export function polyStadium(w: number, h: number, segs = 6): Vec2[] {
  const r = Math.max(0.005, h * 0.5);
  const halfFlat = Math.max(0, w * 0.5 - r);
  const pts: Vec2[] = [];
  const n = Math.max(3, segs);
  for (let i = 0; i <= n; i++) {
    const a = -Math.PI / 2 + (i / n) * Math.PI;
    pts.push([halfFlat + Math.cos(a) * r, Math.sin(a) * r]);
  }
  for (let i = 0; i <= n; i++) {
    const a = Math.PI / 2 + (i / n) * Math.PI;
    pts.push([-halfFlat + Math.cos(a) * r, Math.sin(a) * r]);
  }
  return pts;
}

function catmullRom3(pts: Vec3[], samples: number): Vec3[] {
  if (pts.length < 3 || samples <= pts.length) return pts;
  const out: Vec3[] = [];
  const n = pts.length;
  for (let i = 0; i <= samples; i++) {
    const f = (i / samples) * (n - 1);
    const seg = Math.min(n - 2, Math.floor(f));
    const t = f - seg;
    const p0 = pts[Math.max(0, seg - 1)], p1 = pts[seg];
    const p2 = pts[seg + 1], p3 = pts[Math.min(n - 1, seg + 2)];
    const t2 = t * t, t3 = t2 * t;
    out.push([
      0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
      0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      0.5 * (2 * p1[2] + (-p0[2] + p2[2]) * t + (2 * p0[2] - 5 * p1[2] + 4 * p2[2] - p3[2]) * t2 + (-p0[2] + 3 * p1[2] - 3 * p2[2] + p3[2]) * t3),
    ]);
  }
  return out;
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
  texture?: string | { kind: string; scale?: number; strength?: number; bump?: number };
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
    ...(o.texture !== undefined ? { texture: o.texture } : {}),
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
  lathe(part: string, x: number, z: number, rings: Array<{ y: number; rx: number; rz?: number; cx?: number; cz?: number; color?: string }>, color: string, o: MatOpts = {}): P {
    return this.raw(part, 'lathe', { pos: [x, 0, z], rings, radialSegments: o.radialSegments ?? 10 }, color, o);
  }

  /**
   * Extrude any 2D polyline/polygon contour along axis `'x' | 'y' | 'z'`.
   * Great for sloped roofs, arches, shields, wings, custom floorplans, and cutouts (`holes`).
   */
  polyExtrude(part: string, contour: Vec2[], depth: number, color: string, o: MatOpts & { axis?: 'x' | 'y' | 'z'; pos?: Vec3; holes?: Vec2[][] } = {}): P {
    const fields: P = {
      contour,
      depth: Math.max(0.005, depth),
      axis: o.axis ?? 'z',
      pos: o.pos ?? [0, 0, 0],
    };
    if (o.holes && o.holes.length) fields.holes = o.holes;
    return this.raw(part, 'extrude', fields, color, o);
  }

  /**
   * Multi-point polyline sweep/extrude with per-point scale (`scale` / `sx,sy`) and `twist` (degrees).
   * Compiles to `tube` with `profile`, supporting tapered hulls, twisted spires, curved horns, and wings.
   */
  polySweep(
    part: string,
    profile: Vec2[],
    path: SweepPoint[],
    color: string,
    o: MatOpts & { smooth?: boolean; subdivisions?: number; twistTotal?: number; capped?: boolean; profileScale?: number } = {}
  ): P {
    if (path.length < 2 || profile.length < 3) {
      return this.tube(part, [[0, 0, 0, 0.04], [0, 0.1, 0, 0.04]], color, o);
    }
    let maxR = 0;
    for (const [u, v] of profile) maxR = Math.max(maxR, Math.hypot(u, v));
    maxR = Math.max(1e-4, maxR);
    let normProf: Vec2[] = profile.map(([u, v]) => [+(u / maxR).toFixed(5), +(v / maxR).toFixed(5)]);
    // Ensure positive winding for cap triangulation
    let area = 0;
    for (let i = 0; i < normProf.length; i++) {
      const a = normProf[i], b = normProf[(i + 1) % normProf.length];
      area += a[0] * b[1] - b[0] * a[1];
    }
    if (area < 0) normProf = normProf.reverse();

    const parsed = path.map((pt) => {
      if (Array.isArray(pt)) {
        const s = pt[3] ?? 1;
        return { x: pt[0], y: pt[1], z: pt[2], sx: s, sy: s, twist: pt[4] ?? 0 };
      }
      const sc = pt.scale;
      const sx = pt.sx ?? (Array.isArray(sc) ? sc[0] : (sc ?? 1));
      const sy = pt.sy ?? (Array.isArray(sc) ? sc[1] : (sc ?? 1));
      return { x: pt.x, y: pt.y, z: pt.z, sx, sy, twist: pt.twist ?? 0 };
    });

    const ctrl3: Vec3[] = parsed.map((q) => [q.x, q.y, q.z]);
    const subdiv = o.smooth ? Math.min(32, Math.max(parsed.length, o.subdivisions ?? parsed.length * 3)) : parsed.length - 1;
    const sampled = o.smooth ? catmullRom3(ctrl3, subdiv) : ctrl3;
    const pScale = o.profileScale ?? 1;
    const totalTwist = o.twistTotal ?? 0;

    const lerp = (t: number, key: 'sx' | 'sy' | 'twist') => {
      const f = t * (parsed.length - 1);
      const i0 = Math.min(parsed.length - 2, Math.floor(f));
      const frac = f - i0;
      return parsed[i0][key] + (parsed[i0 + 1][key] - parsed[i0][key]) * frac;
    };

    const points = sampled.map((pt, idx) => {
      const t = sampled.length > 1 ? idx / (sampled.length - 1) : 0;
      const rx = Math.max(0.01, maxR * pScale * lerp(t, 'sx'));
      const rz = Math.max(0.01, maxR * pScale * lerp(t, 'sy'));
      const tw = lerp(t, 'twist') + totalTwist * t;
      return {
        x: pt[0], y: pt[1], z: pt[2],
        rx, rz, r: Math.max(rx, rz),
        ...(Math.abs(tw) > 1e-4 ? { twist: tw } : {}),
      };
    });

    const fields: P = { points, profile: normProf };
    if (o.capped === false) fields.capped = false;
    return this.raw(part, 'tube', fields, color, o);
  }

  /** Revolve a 2D polyline `[r, y][]` around the Y axis (no SVG string needed). */
  polyLathe(part: string, x: number, z: number, profileRY: Array<[number, number]>, color: string, o: MatOpts & { y0?: number } = {}): P {
    const y0 = o.y0 ?? 0;
    const rings = profileRY.map(([r, y]) => ({
      y: y0 + y,
      rx: Math.max(0.005, Math.abs(r)),
      rz: Math.max(0.005, Math.abs(r)),
    }));
    return this.lathe(part, x, z, rings, color, o);
  }

  /** Mirror the last `nParts` emitted parts across `axis` (default `'x'`), auto-flipping L/R names. */
  mirrorLast(nParts: number, axis: 'x' | 'y' | 'z' = 'x', offset = 0): P[] {
    const slice = this.parts.slice(Math.max(0, this.parts.length - nParts));
    const m = (v: number) => offset * 2 - v;
    const ai = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
    const cKey = axis === 'x' ? 'cx' : axis === 'y' ? 'cy' : 'cz';
    const k0 = axis === 'x' ? 'x0' : axis === 'y' ? 'y0' : 'z0';
    const k1 = axis === 'x' ? 'x1' : axis === 'y' ? 'y1' : 'z1';
    const out: P[] = [];
    for (const src of slice) {
      const c: P = JSON.parse(JSON.stringify(src));
      if (Array.isArray(c.pos)) c.pos[ai] = m(Number(c.pos[ai] ?? 0));
      if (typeof c[cKey] === 'number') c[cKey] = m(c[cKey]);
      if (typeof c[k0] === 'number') c[k0] = m(c[k0]);
      if (typeof c[k1] === 'number') c[k1] = m(c[k1]);
      if (Array.isArray(c.points)) {
        for (const pt of c.points) if (typeof pt[axis] === 'number') pt[axis] = m(pt[axis]);
      }
      if (Array.isArray(c.rot)) {
        const r = c.rot as number[];
        if (axis === 'x') { r[1] = -(r[1] || 0); r[2] = -(r[2] || 0); }
        else if (axis === 'y') { r[0] = -(r[0] || 0); r[2] = -(r[2] || 0); }
        else { r[0] = -(r[0] || 0); r[1] = -(r[1] || 0); }
      }
      if (axis === 'x' && typeof c.part === 'string') {
        if (c.part.endsWith('L')) c.part = c.part.slice(0, -1) + 'R';
        else if (c.part.endsWith('R')) c.part = c.part.slice(0, -1) + 'L';
        else if (/^left[A-Z]/.test(c.part)) c.part = c.part.replace(/^left/, 'right');
        else if (/^right[A-Z]/.test(c.part)) c.part = c.part.replace(/^right/, 'left');
      }
      this.parts.push(c);
      out.push(c);
    }
    return out;
  }

  /** Repeat the last `nParts` emitted parts `count` times with incremental position/rotation. */
  arrayLast(nParts: number, count: number, stepPos: Vec3, stepRot: Vec3 = [0, 0, 0]): P[] {
    const slice = this.parts.slice(Math.max(0, this.parts.length - nParts));
    const out: P[] = [];
    for (let k = 1; k <= count; k++) {
      const dx = stepPos[0] * k, dy = stepPos[1] * k, dz = stepPos[2] * k;
      const rx = stepRot[0] * k, ry = stepRot[1] * k, rz = stepRot[2] * k;
      for (const src of slice) {
        const c: P = JSON.parse(JSON.stringify(src));
        if (Array.isArray(c.pos)) { c.pos[0] += dx; c.pos[1] += dy; c.pos[2] += dz; }
        else if (typeof c.cx === 'number' || typeof c.cy === 'number' || typeof c.cz === 'number') {
          c.cx = Number(c.cx ?? 0) + dx; c.cy = Number(c.cy ?? 0) + dy; c.cz = Number(c.cz ?? 0) + dz;
        } else if (typeof c.x0 === 'number') {
          c.x0 += dx; c.y0 += dy; c.z0 += dz; c.x1 += dx; c.y1 += dy; c.z1 += dz;
        }
        if (rx || ry || rz) {
          const r = Array.isArray(c.rot) ? c.rot : [0, 0, 0];
          c.rot = [r[0] + rx, r[1] + ry, r[2] + rz];
        }
        this.parts.push(c);
        out.push(c);
      }
    }
    return out;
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

  /** Gabled roof (ridge along X) with thick eaves, ridge cap and optional metal ribs. */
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
    // Optional roof ribs along the slope (both faces). Off by default: ribs that
    // do not match the stepped roof shape read as sticking-out skewers.
    const ribs = Math.max(0, Math.floor(o.ribs ?? 0));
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

  /** Smooth sloped gable roof extruded along X (clean planes, not stepped boxes). */
  slopedRoofX(part: string, cx: number, yBase: number, cz: number, width: number, depth: number, rise: number, color: string, o: { cap?: string; overhang?: number; texture?: MatOpts['texture'] } = {}): void {
    const over = o.overhang ?? 0.35;
    const w = width + over * 2;
    const hd = (depth + over * 2) * 0.5;
    this.polyExtrude(part, [[0, -hd], [0, hd], [rise, 0]], w, color, { axis: 'x', pos: [cx, yBase, cz], roughness: 0.7, metalness: 0.2, texture: o.texture });
    this.box(part, cx, yBase + rise + 0.04, cz, w + 0.14, 0.12, 0.22, o.cap ?? this.colors.accent, { bevel: 0.03, metalness: 0.5, roughness: 0.4 });
  }

  /** Concave curved pagoda / sweeping eave roof extruded along X. */
  pagodaRoofX(part: string, cx: number, yBase: number, cz: number, width: number, depth: number, rise: number, color: string, o: { cap?: string; overhang?: number; curve?: number; texture?: MatOpts['texture'] } = {}): void {
    const over = o.overhang ?? 0.45;
    const w = width + over * 2;
    const hd = (depth + over * 2) * 0.5;
    const c = o.curve ?? 0.32;
    const contour: Vec2[] = [
      [0, -hd],
      [rise * c, -hd * 0.55],
      [rise, 0],
      [rise * c, hd * 0.55],
      [0, hd],
    ];
    this.polyExtrude(part, contour, w, color, { axis: 'x', pos: [cx, yBase, cz], roughness: 0.68, metalness: 0.22, texture: o.texture });
    this.box(part, cx, yBase + rise + 0.05, cz, w + 0.18, 0.14, 0.24, o.cap ?? this.colors.accent, { bevel: 0.03, metalness: 0.55 });
  }

  /** Arched barrel-vault / Quonset / tent roof extruded along X. */
  vaultRoofX(part: string, cx: number, yBase: number, cz: number, width: number, depth: number, rise: number, color: string, o: { segs?: number; overhang?: number; texture?: MatOpts['texture'] } = {}): void {
    const over = o.overhang ?? 0.25;
    const w = width + over * 2;
    const hd = (depth + over * 2) * 0.5;
    const n = Math.max(6, o.segs ?? 10);
    const contour: Vec2[] = [];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI;
      contour.push([Math.sin(a) * rise, -Math.cos(a) * hd]);
    }
    this.polyExtrude(part, contour, w, color, { axis: 'x', pos: [cx, yBase, cz], roughness: 0.72, metalness: 0.2, texture: o.texture });
  }

  /** Multi-section lofted hull/fuselage along Z (for vehicles, ships, aircraft, creatures). */
  loftHull(
    part: string,
    sections: Array<{ z: number; y?: number; x?: number; w: number; h: number; twist?: number }>,
    color: string,
    o: MatOpts & { smooth?: boolean; subdivisions?: number; cornerRadius?: number } = {}
  ): P {
    const prof = polyRect(1, 1, o.cornerRadius ?? 0.18, 3);
    const path: SweepPoint[] = sections.map((s) => ({
      x: s.x ?? 0,
      y: s.y ?? 0,
      z: s.z,
      sx: Math.max(0.02, s.w),
      sy: Math.max(0.02, s.h),
      twist: s.twist ?? 0,
    }));
    return this.polySweep(part, prof, path, color, { smooth: o.smooth ?? true, subdivisions: o.subdivisions ?? 14, ...o });
  }

  /** Tank / crawler track pod using stadium extrusion + road wheels. */
  trackPod(part: string, cx: number, cy: number, cz: number, length: number, height: number, width: number, color = this.colors.ironLo, o: { wheels?: number; hub?: string } = {}): void {
    const prof = polyStadium(length, height, 6).map(([u, v]) => [v, u] as Vec2);
    this.polyExtrude(part, prof, width, color, { axis: 'x', pos: [cx, cy, cz], roughness: 0.88, metalness: 0.25 });
    const nw = Math.max(2, o.wheels ?? 4);
    const r = height * 0.34;
    const span = Math.max(0.1, length - height);
    for (let i = 0; i < nw; i++) {
      const zz = cz - span * 0.5 + (span * i) / (nw - 1);
      this.cylBetween(part, cx - width * 0.54, cy, zz, cx + width * 0.54, cy, zz, r, r, o.hub ?? this.colors.accent, { radialSegments: 10, metalness: 0.5 });
    }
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
