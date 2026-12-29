/**
 * svgCadExpand.ts — Zero-dependency expander converting `dustforge` / `3d_gen_v4`
 * assets (`sketches[]` + `primitives[]` with `svgExtrude`, `svgSweep`, `svgRevolve`,
 * `mirror`, `copy`, `array`) into standard `forge-mesh-v4` (`parts[]`) so they work
 * seamlessly across V4 preview, V4 Triangle Path Tracer, and Battle2 Voxel baker.
 */

type Vec2 = [number, number];
type Vec3 = [number, number, number];

interface SketchDef {
  id: string;
  kind?: string;
  d?: string;
  holes?: string[];
  points?: Vec2[];
  closed?: boolean;
  scale?: number;
  /** Rect sketch fields. */
  w?: number;
  h?: number;
  cx?: number;
  cy?: number;
  cornerRadius?: number;
  /** Circle / ellipse sketch fields. */
  r?: number;
  rx?: number;
  ry?: number;
  /** Samplings for curved sketches. */
  curveSegs?: number;
}

function signedArea(pts: Vec2[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a * 0.5;
}

function dedupe(pts: Vec2[], eps = 1e-4): Vec2[] {
  const out: Vec2[] = [];
  for (const p of pts) {
    if (!out.length || Math.hypot(p[0] - out[out.length - 1][0], p[1] - out[out.length - 1][1]) > eps) {
      out.push(p);
    }
  }
  if (out.length > 2 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) <= eps) {
    out.pop();
  }
  return out;
}

/** Parse SVG path `d` string into array of 2D subpaths (supports M/m, L/l, H/h, V/v, C/c, S/s, Q/q, T/t, Z/z). */
export function parseSvgPathSubpaths(d: string, curveSegs = 6): Vec2[][] {
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g);
  if (!tokens) return [];

  const subpaths: Vec2[][] = [];
  let cur: Vec2[] = [];
  let i = 0;
  let cmd = '';
  let x = 0, y = 0;
  let sx = 0, sy = 0;
  let lastCx = 0, lastCy = 0;
  let prevCmd = '';

  const nextNum = () => parseFloat(tokens[i++]);
  const isNum = () => i < tokens.length && !/^[a-zA-Z]$/.test(tokens[i]);

  const flush = () => {
    if (cur.length >= 2) {
      const cleaned = dedupe(cur);
      if (cleaned.length >= 2) subpaths.push(cleaned);
    }
    cur = [];
  };

  while (i < tokens.length) {
    if (/^[a-zA-Z]$/.test(tokens[i])) cmd = tokens[i++];
    const isRel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();

    if (C === 'M') {
      flush();
      const nx = nextNum() + (isRel ? x : 0);
      const ny = nextNum() + (isRel ? y : 0);
      x = nx; y = ny; sx = nx; sy = ny;
      cur.push([x, y]);
      cmd = isRel ? 'l' : 'L';
      prevCmd = 'M';
    } else if (C === 'L') {
      while (isNum()) {
        x = nextNum() + (isRel ? x : 0);
        y = nextNum() + (isRel ? y : 0);
        cur.push([x, y]);
      }
      prevCmd = 'L';
    } else if (C === 'H') {
      while (isNum()) {
        x = nextNum() + (isRel ? x : 0);
        cur.push([x, y]);
      }
      prevCmd = 'H';
    } else if (C === 'V') {
      while (isNum()) {
        y = nextNum() + (isRel ? y : 0);
        cur.push([x, y]);
      }
      prevCmd = 'V';
    } else if (C === 'C') {
      while (isNum()) {
        const x1 = nextNum() + (isRel ? x : 0);
        const y1 = nextNum() + (isRel ? y : 0);
        const x2 = nextNum() + (isRel ? x : 0);
        const y2 = nextNum() + (isRel ? y : 0);
        const x3 = nextNum() + (isRel ? x : 0);
        const y3 = nextNum() + (isRel ? y : 0);
        for (let s = 1; s <= curveSegs; s++) {
          const t = s / curveSegs, mt = 1 - t;
          cur.push([
            mt * mt * mt * x + 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t * t * t * x3,
            mt * mt * mt * y + 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t * t * t * y3,
          ]);
        }
        lastCx = x2; lastCy = y2; x = x3; y = y3;
      }
      prevCmd = 'C';
    } else if (C === 'S') {
      while (isNum()) {
        const x1 = prevCmd === 'C' || prevCmd === 'S' ? 2 * x - lastCx : x;
        const y1 = prevCmd === 'C' || prevCmd === 'S' ? 2 * y - lastCy : y;
        const x2 = nextNum() + (isRel ? x : 0);
        const y2 = nextNum() + (isRel ? y : 0);
        const x3 = nextNum() + (isRel ? x : 0);
        const y3 = nextNum() + (isRel ? y : 0);
        for (let s = 1; s <= curveSegs; s++) {
          const t = s / curveSegs, mt = 1 - t;
          cur.push([
            mt * mt * mt * x + 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t * t * t * x3,
            mt * mt * mt * y + 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t * t * t * y3,
          ]);
        }
        lastCx = x2; lastCy = y2; x = x3; y = y3;
        prevCmd = 'S';
      }
    } else if (C === 'Q') {
      while (isNum()) {
        const x1 = nextNum() + (isRel ? x : 0);
        const y1 = nextNum() + (isRel ? y : 0);
        const x2 = nextNum() + (isRel ? x : 0);
        const y2 = nextNum() + (isRel ? y : 0);
        for (let s = 1; s <= curveSegs; s++) {
          const t = s / curveSegs, mt = 1 - t;
          cur.push([
            mt * mt * x + 2 * mt * t * x1 + t * t * x2,
            mt * mt * y + 2 * mt * t * y1 + t * t * y2,
          ]);
        }
        lastCx = x1; lastCy = y1; x = x2; y = y2;
      }
      prevCmd = 'Q';
    } else if (C === 'T') {
      while (isNum()) {
        const x1 = prevCmd === 'Q' || prevCmd === 'T' ? 2 * x - lastCx : x;
        const y1 = prevCmd === 'Q' || prevCmd === 'T' ? 2 * y - lastCy : y;
        const x2 = nextNum() + (isRel ? x : 0);
        const y2 = nextNum() + (isRel ? y : 0);
        for (let s = 1; s <= curveSegs; s++) {
          const t = s / curveSegs, mt = 1 - t;
          cur.push([
            mt * mt * x + 2 * mt * t * x1 + t * t * x2,
            mt * mt * y + 2 * mt * t * y1 + t * t * y2,
          ]);
        }
        lastCx = x1; lastCy = y1; x = x2; y = y2;
        prevCmd = 'T';
      }
    } else if (C === 'Z') {
      x = sx; y = sy;
      flush();
      prevCmd = 'Z';
    } else {
      i++;
    }
  }
  flush();
  return subpaths;
}

function sampleEllipseProfile(
  segs: number,
  rx: number,
  ry: number,
  cx = 0,
  cy = 0
): Vec2[] {
  const n = Math.max(3, Math.min(32, Math.round(segs)));
  const pts: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return pts;
}

/** Sampled rounded-rectangle contour (matches 3d_gen_v4 svgPathParser sampleRectProfile). */
function sampleRectProfile(
  cx: number,
  cy: number,
  w: number,
  h: number,
  cornerRadius = 0,
  curveSegs = 6
): Vec2[] {
  const hw = Math.max(0.002, Math.abs(w) * 0.5);
  const hh = Math.max(0.002, Math.abs(h) * 0.5);
  const r = Math.max(0, Math.min(Math.min(hw, hh) * 0.95, Math.abs(cornerRadius)));
  if (r < 1e-4) {
    return [
      [cx - hw, cy - hh],
      [cx + hw, cy - hh],
      [cx + hw, cy + hh],
      [cx - hw, cy + hh],
    ];
  }
  const pts: Vec2[] = [];
  const corners: Array<[number, number, number, number]> = [
    [cx + hw - r, cy - hh + r, -Math.PI / 2, 0],
    [cx + hw - r, cy + hh - r, 0, Math.PI / 2],
    [cx - hw + r, cy + hh - r, Math.PI / 2, Math.PI],
    [cx - hw + r, cy - hh + r, Math.PI, Math.PI * 1.5],
  ];
  const steps = Math.max(2, Math.round(curveSegs * 0.5));
  for (const [ox, oy, a0, a1] of corners) {
    for (let i = 0; i <= steps; i++) {
      const a = a0 + ((a1 - a0) * i) / steps;
      pts.push([ox + Math.cos(a) * r, oy + Math.sin(a) * r]);
    }
  }
  return dedupe(pts);
}

function getSketchSubpaths(sk: SketchDef | undefined): Vec2[][] {
  if (!sk) return [];
  const sc = typeof sk.scale === 'number' ? sk.scale : 1;
  const segs = typeof sk.curveSegs === 'number' && sk.curveSegs > 0 ? sk.curveSegs : 6;
  const kind = String(sk.kind ?? (sk.d ? 'path' : Array.isArray(sk.points) ? 'polygon' : 'path')).toLowerCase();
  let subs: Vec2[][] = [];
  if (kind === 'rect' || kind === 'rectangle') {
    const w = Math.max(0.005, Math.abs(Number(sk.w ?? 0.12)));
    const h = Math.max(0.005, Math.abs(Number(sk.h ?? 0.08)));
    const cx = Number(sk.cx ?? 0);
    const cy = Number(sk.cy ?? 0);
    subs = [sampleRectProfile(cx, cy, w, h, Number(sk.cornerRadius ?? 0), segs)];
  } else if (kind === 'circle') {
    const r = Math.max(0.004, Math.abs(Number(sk.r ?? 0.05)));
    subs = [sampleEllipseProfile(Math.max(6, segs + 2), r, r, Number(sk.cx ?? 0), Number(sk.cy ?? 0))];
  } else if (kind === 'ellipse') {
    const rx = Math.max(0.004, Math.abs(Number(sk.rx ?? sk.r ?? 0.06)));
    const ry = Math.max(0.004, Math.abs(Number(sk.ry ?? sk.r ?? 0.04)));
    subs = [sampleEllipseProfile(Math.max(6, segs + 2), rx, ry, Number(sk.cx ?? 0), Number(sk.cy ?? 0))];
  } else if (kind === 'polygon' || kind === 'polyline') {
    if (Array.isArray(sk.points) && sk.points.length >= 2) {
      subs = [dedupe(sk.points.map((p) => [Number(p[0] ?? 0), Number(p[1] ?? 0)] as Vec2))];
    }
  } else if (typeof sk.d === 'string' && sk.d.trim()) {
    subs = parseSvgPathSubpaths(sk.d, 6);
  } else if (Array.isArray(sk.points) && sk.points.length >= 2) {
    subs = [sk.points.map((p) => [p[0], p[1]] as Vec2)];
  }
  if (Array.isArray(sk.holes)) {
    for (const hd of sk.holes) {
      if (typeof hd === 'string' && hd.trim()) {
        subs.push(...parseSvgPathSubpaths(hd, 6));
      }
    }
  }
  if (sc !== 1) {
    subs = subs.map((s) => s.map(([u, v]) => [u * sc, v * sc] as Vec2));
  }
  return subs;
}

function flipPartSide(name: string): string {
  if (/^left([A-Z])/.test(name)) return name.replace(/^left/, 'right');
  if (/^right([A-Z])/.test(name)) return name.replace(/^right/, 'left');
  if (name.endsWith('L')) return name.slice(0, -1) + 'R';
  if (name.endsWith('R')) return name.slice(0, -1) + 'L';
  return name;
}

function sampleCatmullRom3(pts: Vec3[], samples: number): Vec3[] {
  if (pts.length < 3 || samples <= pts.length) return pts;
  const out: Vec3[] = [];
  const n = pts.length;
  for (let i = 0; i <= samples; i++) {
    const f = (i / samples) * (n - 1);
    const seg = Math.min(n - 2, Math.floor(f));
    const t = f - seg;
    const p0 = pts[Math.max(0, seg - 1)];
    const p1 = pts[seg];
    const p2 = pts[seg + 1];
    const p3 = pts[Math.min(n - 1, seg + 2)];
    const t2 = t * t, t3 = t2 * t;
    out.push([
      0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
      0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      0.5 * ((2 * p1[2]) + (-p0[2] + p2[2]) * t + (2 * p0[2] - 5 * p1[2] + 4 * p2[2] - p3[2]) * t2 + (-p0[2] + 3 * p1[2] - 3 * p2[2] + p3[2]) * t3),
    ]);
  }
  return out;
}

function mirrorSinglePart(p: Record<string, unknown>, axis: 'x' | 'y' | 'z', offset: number, autoFlip: boolean): Record<string, unknown> {
  const c: Record<string, unknown> = JSON.parse(JSON.stringify(p));
  const m = (v: number) => offset * 2 - v;
  const ai = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
  const cKey = axis === 'x' ? 'cx' : axis === 'y' ? 'cy' : 'cz';
  const k0 = axis === 'x' ? 'x0' : axis === 'y' ? 'y0' : 'z0';
  const k1 = axis === 'x' ? 'x1' : axis === 'y' ? 'y1' : 'z1';

  if (Array.isArray(c.pos)) {
    const arr = (c.pos as number[]).slice();
    arr[ai] = m(arr[ai] ?? 0);
    c.pos = arr;
  }
  if (typeof c[cKey] === 'number') c[cKey] = m(c[cKey] as number);
  if (typeof c[k0] === 'number') c[k0] = m(c[k0] as number);
  if (typeof c[k1] === 'number') c[k1] = m(c[k1] as number);

  if (Array.isArray(c.points)) {
    c.points = (c.points as Array<Record<string, unknown>>).map((pt) => ({
      ...pt,
      [axis]: typeof pt[axis] === 'number' ? m(pt[axis] as number) : pt[axis],
    }));
  }
  if (Array.isArray(c.contour)) {
    if (axis === 'x') {
      c.contour = (c.contour as Vec2[]).map(([u, v]) => [-u, v]);
      if (Array.isArray(c.holes)) {
        c.holes = (c.holes as Vec2[][]).map((h) => h.map(([u, v]) => [-u, v]));
      }
    }
  }
  if (Array.isArray(c.rot)) {
    const r = (c.rot as number[]).slice();
    if (axis === 'x') { r[1] = -(r[1] || 0); r[2] = -(r[2] || 0); }
    else if (axis === 'y') { r[0] = -(r[0] || 0); r[2] = -(r[2] || 0); }
    else { r[0] = -(r[0] || 0); r[1] = -(r[1] || 0); }
    c.rot = r;
  }
  if (typeof c.rotY === 'number' && (axis === 'x' || axis === 'z')) c.rotY = -c.rotY;
  if (typeof c.rotZ === 'number' && (axis === 'x' || axis === 'y')) c.rotZ = -c.rotZ;
  if (typeof c.rotX === 'number' && (axis === 'y' || axis === 'z')) c.rotX = -c.rotX;
  if (axis === 'x' && autoFlip && typeof c.part === 'string') {
    c.part = flipPartSide(c.part);
  }
  return c;
}

function offsetSinglePart(p: Record<string, unknown>, dp: Vec3, dr: Vec3): Record<string, unknown> {
  const c: Record<string, unknown> = JSON.parse(JSON.stringify(p));
  if (Array.isArray(c.pos)) {
    const a = c.pos as number[];
    c.pos = [(a[0] ?? 0) + dp[0], (a[1] ?? 0) + dp[1], (a[2] ?? 0) + dp[2]];
  } else if (typeof c.cx === 'number' || typeof c.cy === 'number' || typeof c.cz === 'number') {
    c.cx = (Number(c.cx ?? 0)) + dp[0];
    c.cy = (Number(c.cy ?? 0)) + dp[1];
    c.cz = (Number(c.cz ?? 0)) + dp[2];
  } else if (typeof c.x0 === 'number' || typeof c.y0 === 'number' || typeof c.z0 === 'number') {
    c.x0 = Number(c.x0 ?? 0) + dp[0]; c.y0 = Number(c.y0 ?? 0) + dp[1]; c.z0 = Number(c.z0 ?? 0) + dp[2];
    c.x1 = Number(c.x1 ?? 0) + dp[0]; c.y1 = Number(c.y1 ?? 0) + dp[1]; c.z1 = Number(c.z1 ?? 0) + dp[2];
  } else {
    c.pos = [dp[0], dp[1], dp[2]];
  }
  if (dr[0] || dr[1] || dr[2]) {
    const r = Array.isArray(c.rot)
      ? (c.rot as number[]).slice()
      : [Number(c.rotX ?? 0), Number(c.rotY ?? 0), Number(c.rotZ ?? 0)];
    c.rot = [(r[0] || 0) + dr[0], (r[1] || 0) + dr[1], (r[2] || 0) + dr[2]];
  }
  return c;
}

/** Detect if a JSON object is a `dustforge` / `3d_gen_v4` SVG-CAD asset. */
export function isDustforgeAsset(src: Record<string, unknown>): boolean {
  if (Array.isArray(src.sketches) && src.sketches.length > 0) return true;
  if (Array.isArray(src.primitives)) {
    if ((src.primitives as Array<Record<string, unknown>>).some((p) =>
      p && ['svgExtrude', 'svgSweep', 'svgRevolve', 'mirror', 'copy', 'array', 'lathe', 'tube', 'beveledBox', 'taperedBox', 'box', 'extrude', 'frond'].includes(String(p.kind))
    )) return true;
  }
  if (Array.isArray(src.parts)) {
    return (src.parts as Array<Record<string, unknown>>).some((p) => {
      if (!p) return false;
      const k = String(p.kind || '');
      if (['svgExtrude', 'svgSweep', 'svgRevolve', 'mirror', 'copy', 'array'].includes(k)) return true;
      if (k === 'extrude' && typeof p.d === 'string') return true;
      if (p.transform && typeof p.transform === 'object') return true;
      return false;
    });
  }
  return false;
}

/**
 * Convert a `dustforge` / `3d_gen_v4` asset into a standard `forge-mesh-v4` object
 * with `parts[]` expanded and all SVG-CAD primitives tessellated cleanly.
 */
export function expandDustforgeToForgeV4(src: Record<string, unknown>): Record<string, unknown> {
  const sketchMap = new Map<string, SketchDef>();
  for (const sk of (Array.isArray(src.sketches) ? src.sketches : []) as SketchDef[]) {
    if (sk?.id) sketchMap.set(sk.id, sk);
  }

  const rawPrims: Array<Record<string, unknown>> = [];
  if (Array.isArray(src.parts) && src.parts.length > 0) {
    rawPrims.push(...(src.parts as Array<Record<string, unknown>>));
  }
  if (Array.isArray(src.primitives) && src.primitives.length > 0) {
    rawPrims.push(...(src.primitives as Array<Record<string, unknown>>));
  }

  const resolveSketchSubpaths = (
    p: Record<string, unknown>,
    idKey: string,
    dKey: string,
  ): Vec2[][] => {
    const idVal = p[idKey];
    if (typeof idVal === 'string' && idVal && sketchMap.has(idVal)) {
      return getSketchSubpaths(sketchMap.get(idVal));
    }
    const dVal = typeof p[dKey] === 'string' ? (p[dKey] as string) : (dKey !== 'd' && typeof p.d === 'string' ? (p.d as string) : '');
    if (dVal.trim()) {
      const inlineHoles = Array.isArray(p.holes) && typeof p.holes[0] === 'string' ? (p.holes as string[]) : undefined;
      return getSketchSubpaths({
        id: '_inline',
        kind: 'path',
        d: dVal,
        holes: inlineHoles,
        scale: typeof p.sketchScale === 'number' ? p.sketchScale : 1,
        curveSegs: typeof p.curveSegs === 'number' ? p.curveSegs : 6,
      });
    }
    if (idKey === 'profileId' && Array.isArray(p.profilePoints) && p.profilePoints.length >= 3) {
      return [(p.profilePoints as Vec2[]).map((q) => [Number(q[0] ?? 0), Number(q[1] ?? 0)] as Vec2)];
    }
    return [];
  };
  const byId = new Map<string, Array<Record<string, unknown>>>();
  const byGroup = new Map<string, Array<Record<string, unknown>>>();
  const expanded: Array<Record<string, unknown>> = [];
  const registerRef = (orig: Record<string, unknown>, items: Array<Record<string, unknown>>) => {
    if (typeof orig.id === 'string' && orig.id) {
      byId.set(orig.id, [...(byId.get(orig.id) ?? []), ...items]);
    }
    const grp = orig.groupId ?? orig.group;
    if (typeof grp === 'string' && grp) {
      byGroup.set(grp, [...(byGroup.get(grp) ?? []), ...items]);
    }
  };

  const convertGeom = (p: Record<string, unknown>): Record<string, unknown> | null => {
    const kind = String(p.kind || '');
    const base: Record<string, unknown> = { ...p };
    // Flatten dustforge's nested `transform: { pos, rot, scale }` into top-level fields
    const tf = p.transform as { pos?: number[]; rot?: number[]; scale?: number[] } | undefined;
    if (tf && typeof tf === 'object') {
      if (Array.isArray(tf.rot) && !Array.isArray(base.rot)) {
        base.rot = tf.rot.slice();
      }
      if (Array.isArray(tf.scale) && !Array.isArray(base.scale)) {
        base.scale = tf.scale.slice();
      }
      if (Array.isArray(tf.pos)) {
        if (typeof base.cx === 'number' || typeof base.cy === 'number' || typeof base.cz === 'number') {
          base.cx = Number(base.cx ?? 0) + (tf.pos[0] || 0);
          base.cy = Number(base.cy ?? 0) + (tf.pos[1] || 0);
          base.cz = Number(base.cz ?? 0) + (tf.pos[2] || 0);
        } else if (Array.isArray(base.pos)) {
          const bp = base.pos as number[];
          base.pos = [(bp[0] || 0) + (tf.pos[0] || 0), (bp[1] || 0) + (tf.pos[1] || 0), (bp[2] || 0) + (tf.pos[2] || 0)];
        } else {
          base.pos = tf.pos.slice();
        }
      }
      delete base.transform;
    }

    if (kind === 'svgExtrude' || (kind === 'extrude' && typeof p.d === 'string' && !Array.isArray(p.contour) && !Array.isArray(p.shape))) {
      const subs = resolveSketchSubpaths(p, 'sketchId', 'd');
      if (!subs.length) return null;
      // Largest subpath by |area| is outer contour; others are cutout holes
      const sorted = subs.slice().sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)));
      base.kind = 'extrude';
      base.contour = sorted[0];
      if (sorted.length > 1) base.holes = sorted.slice(1);
      base.axis = p.axis || 'z';
      base.depth = typeof p.depth === 'number' ? p.depth : 0.04;
      return base;
    }

    if (kind === 'svgRevolve') {
      const subs = resolveSketchSubpaths(p, 'sketchId', 'd');
      if (!subs.length) return null;
      const pts = subs[0];
      const rings = pts.map(([r, y]) => ({
        y,
        rx: Math.max(0.004, Math.abs(r)),
        rz: Math.max(0.004, Math.abs(r)),
      }));
      base.kind = 'lathe';
      if (!Array.isArray(base.pos)) {
        base.pos = [Number(p.cx ?? 0), Number(p.cy ?? 0), Number(p.cz ?? 0)];
      }
      base.rings = rings;
      base.radialSegments = typeof p.radialSegs === 'number' ? p.radialSegs : 10;
      return base;
    }

    if (kind === 'svgSweep') {
      const profSubs = resolveSketchSubpaths(p, 'profileId', 'profileD');
      let baseR = 0.04;
      let normProfile: Vec2[] | undefined;
      if (profSubs.length && profSubs[0].length) {
        let mx = 0;
        for (const [u, v] of profSubs[0]) mx = Math.max(mx, Math.hypot(u, v));
        if (mx > 1e-4) {
          baseR = mx;
          if (profSubs[0].length >= 3) {
            normProfile = profSubs[0].map(([u, v]) => [+(u / mx).toFixed(5), +(v / mx).toFixed(5)] as Vec2);
            if (signedArea(normProfile) < 0) normProfile.reverse();
          }
        }
      }
      const profScale = typeof p.profileScale === 'number' ? p.profileScale : 1;
      const rawPts = (Array.isArray(p.pathPoints) ? p.pathPoints : []) as Array<Record<string, unknown>>;
      if (rawPts.length >= 2) {
        const ctrl3: Vec3[] = rawPts.map((q) => [Number(q.x ?? 0), Number(q.y ?? 0), Number(q.z ?? 0)]);
        const subdiv = Math.min(28, Math.max(rawPts.length, Number(p.subdivisions ?? 10)));
        const sampled = p.smooth === false ? ctrl3 : sampleCatmullRom3(ctrl3, subdiv);
        const lerpProp = (t: number, key: 'scale' | 'sx' | 'sy' | 'twist', fb: number) => {
          const f = t * (rawPts.length - 1);
          const i0 = Math.min(rawPts.length - 2, Math.floor(f));
          const frac = f - i0;
          const v0 = Number(rawPts[i0][key] ?? (key === 'sx' || key === 'sy' ? rawPts[i0].scale : undefined) ?? fb);
          const v1 = Number(rawPts[i0 + 1][key] ?? (key === 'sx' || key === 'sy' ? rawPts[i0 + 1].scale : undefined) ?? fb);
          return v0 + (v1 - v0) * frac;
        };
        const totalTwist = Number(p.twist ?? 0);
        const tubePts = sampled.map((pt, idx) => {
          const t = sampled.length > 1 ? idx / (sampled.length - 1) : 0;
          const rx = Math.max(0.004, baseR * profScale * lerpProp(t, 'sx', 1));
          const rz = Math.max(0.004, baseR * profScale * lerpProp(t, 'sy', 1));
          const tw = lerpProp(t, 'twist', 0) + totalTwist * t;
          const out: Record<string, unknown> = { x: pt[0], y: pt[1], z: pt[2], rx, rz, r: Math.max(rx, rz) };
          if (Math.abs(tw) > 1e-4) out.twist = tw;
          return out;
        });
        base.kind = 'tube';
        base.points = tubePts;
        if (normProfile) base.profile = normProfile;
        base.radialSegments = typeof p.radialSegments === 'number' ? p.radialSegments : 8;
        return base;
      }
      return null;
    }

    return base;
  };

  for (const p of rawPrims) {
    if (!p) continue;
    const kind = String(p.kind || '');
    if (kind === 'mirror' || kind === 'copy' || kind === 'array') {
      const ids = Array.isArray(p.sourceId) ? (p.sourceId as string[]) : [String(p.sourceId || '')];
      const sources: Array<Record<string, unknown>> = [];
      for (const sid of ids) {
        const found = byId.get(sid) ?? byGroup.get(sid);
        if (found) sources.push(...found);
      }
      if (!sources.length) continue;
      const produced: Array<Record<string, unknown>> = [];
    if (kind === 'mirror') {
        const axis = (p.axis === 'y' || p.axis === 'z' ? p.axis : 'x') as 'x' | 'y' | 'z';
        const offset = typeof p.offset === 'number' ? p.offset : 0;
        const autoFlip = p.autoFlipPartSide !== false;
        const isWingMirror = /wing/i.test(String(p.id || '') + ' ' + ids.join(' '));
        for (const sp of sources) {
          if (isWingMirror && sp.part === 'backpack') sp.part = 'wingL';
          const m = mirrorSinglePart(sp, axis, offset, autoFlip);
          if (isWingMirror && sp.part === 'wingL') m.part = 'wingR';
          if (typeof p.newPart === 'string') m.part = p.newPart;
          if (p.partMap && typeof sp.part === 'string' && (p.partMap as Record<string, string>)[sp.part]) {
            m.part = (p.partMap as Record<string, string>)[sp.part];
          }
          if (p.recolor && p.color) {
            m.color = p.color;
            if (p.topColor) m.topColor = p.topColor;
            if (p.botColor) m.botColor = p.botColor;
          }
          produced.push(m);
        }
      } else if (kind === 'copy') {
        const dp = Array.isArray(p.pos) ? (p.pos as Vec3) : [0, 0, 0] as Vec3;
        const dr = Array.isArray(p.rot) ? (p.rot as Vec3) : [0, 0, 0] as Vec3;
        for (const sp of sources) {
          const cp = offsetSinglePart(sp, dp, dr);
          if (typeof p.newPart === 'string') cp.part = p.newPart;
          produced.push(cp);
        }
      } else {
        // array (linear / radial)
        const count = Math.max(1, Math.min(24, Math.round(Number(p.count ?? 1))));
        const stepPos = (Array.isArray(p.stepPos) ? p.stepPos : [0, 0, 0]) as Vec3;
        const stepRot = (Array.isArray(p.stepRot) ? p.stepRot : [0, 0, 0]) as Vec3;
        const start = p.includeOriginal ? 0 : 1;
        for (let k = start; k < count + start; k++) {
          for (const sp of sources) {
            const cp = offsetSinglePart(
              sp,
              [stepPos[0] * k, stepPos[1] * k, stepPos[2] * k],
              [stepRot[0] * k, stepRot[1] * k, stepRot[2] * k]
            );
            if (typeof p.newPart === 'string') cp.part = p.newPart;
            produced.push(cp);
          }
        }
      }
      expanded.push(...produced);
      registerRef(p, produced);
      continue;
    }

    const g = convertGeom(p);
    if (!g) continue;
    expanded.push(g);
    registerRef(p, [g]);
  }

  // Pertahankan metadata penting: customAnimations, animations, voxelScale,
  // combatKind, weaponStyle, dsb. (sebelumnya hilang sehingga animasi file
  // tidak terbaca dan attack jatuh ke preset stok).
  const { primitives: _prims, sketches: _sketches, ...rest } = src;
  return {
    ...rest,
    format: 'forge-mesh-v4',
    id: src.id || 'dustforge_asset',
    name: src.nameId || src.nameEn || src.name || src.id || 'Dustforge Asset',
    category: src.category || 'character',
    rigKind: src.rigKind || 'biped',
    parts: expanded,
  };
}
