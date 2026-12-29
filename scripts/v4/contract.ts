/**
 * Shared V4 contract helper — single source of truth for meter targets and
 * bounds measurement. Location: `scripts/v4/contract.ts`.
 *
 * Used by `scripts/audit-v4.ts`, `scripts/render-v4-sheet.mjs` and all V4
 * generators. Keep this file pure (no node imports) so it can also be bundled
 * into the headless renderer.
 */
export type P = Record<string, any>;
import { expandDustforgeToForgeV4, isDustforgeAsset } from '../../src/standalone/svgCadExpand';

export interface Bounds {
  mnX: number; mxX: number; mnY: number; mxY: number; mnZ: number; mxZ: number;
}

/** Contract target size [x, y, z] in metres for sized (non-character) assets. */
export const CONTRACT_TARGET_M: Record<string, [number, number, number]> = {
  'siege.heavy_artillery': [4.0, 5.2, 5.6],
  'siege.direct_artillery': [4.0, 2.4, 5.0],
  'wall.perimeter_h': [16.4, 7.4, 3.2],
  'wall.perimeter_v': [3.2, 7.4, 16.4],
  'wall.corner_bastion': [10.4, 7.8, 10.4],
  'wall.barricade': [12.8, 5.4, 2.2],
  'structure.main_gate': [27.6, 16.8, 7.0],
  'structure.defense_tower': [10.0, 16.0, 10.0],
  'structure.bridge': [20.0, 3.4, 9.6],
  'structure.resource_field': [17.2, 1.2, 17.2],
  'structure.command_hq': [18.4, 17.8, 14.4],
  'structure.quarters': [9.2, 7.6, 8.4],
  'structure.barracks': [12.6, 9.6, 8.8],
  'structure.supply_depot': [9.6, 10.2, 9.6],
  'structure.workshop': [10.8, 11.2, 9.0],
  'structure.trade_post': [10.4, 7.4, 8.2],
  'structure.forward_post': [11.2, 9.4, 9.4],
  'prop.flora.tall': [5.6, 6.8, 5.6],
  'prop.flora.bloom': [5.6, 6.8, 5.6],
  'prop.flora.canopy': [5.6, 6.8, 5.6],
  'prop.flora.dry': [5.6, 6.0, 5.6],
  'prop.flora.spreading': [5.6, 6.8, 5.6],
  'prop.flora.stalks': [4.8, 6.4, 4.8],
};

/** Assets that are intentionally airborne (engine does not ground them). */
export function v4IsFloating(registryId: string): boolean {
  return registryId === 'fauna.aerial_scout' || registryId === 'fauna.bird_small';
}

/**
 * Exact world AABB of a raw V4 asset in metres.
 * Handles every core kind: box/beveledBox, taperedBox (wBot/dBot/wTop/dTop/h),
 * ellipsoid, cylinder/cone (flat-cap projection), torus, tube, lathe.
 */
export function measureV4Bounds(parts: P[]): Bounds {
  let mnX = Infinity, mxX = -Infinity, mnY = Infinity, mxY = -Infinity, mnZ = Infinity, mxZ = -Infinity;
  const ex = (x: number, y: number, z: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
    if (x < mnX) mnX = x; if (x > mxX) mxX = x;
    if (y < mnY) mnY = y; if (y > mxY) mxY = y;
    if (z < mnZ) mnZ = z; if (z > mxZ) mxZ = z;
  };
  for (const p of parts) {
    const k = String(p.kind || '');
    const pos = (p.pos as [number, number, number]) ?? [0, 0, 0];
    if (k === 'cylinder' || k === 'cone') {
      // Exact flat-cap extents (match voxelizer): disc radius r projected per axis = r*sqrt(1-d_axis^2).
      // A vertical trunk from y0=0 has minY=0 (NOT y0-r), so wide cones/trunks never get pushed up off the ground.
      const x0 = Number(p.x0 ?? 0), y0 = Number(p.y0 ?? 0), z0 = Number(p.z0 ?? 0);
      const x1 = Number(p.x1 ?? x0), y1 = Number(p.y1 ?? y0), z1 = Number(p.z1 ?? z0);
      const r0 = Number(p.rBot ?? p.r ?? 0);
      const r1 = k === 'cone' && p.rTop === undefined ? 0 : Number(p.rTop ?? p.r ?? 0);
      const L = Math.hypot(x1 - x0, y1 - y0, z1 - z0) || 1e-9;
      const dX = (x1 - x0) / L, dY = (y1 - y0) / L, dZ = (z1 - z0) / L;
      const fX = Math.sqrt(Math.max(0, 1 - dX * dX)), fY = Math.sqrt(Math.max(0, 1 - dY * dY)), fZ = Math.sqrt(Math.max(0, 1 - dZ * dZ));
      ex(x0 - r0 * fX, y0 - r0 * fY, z0 - r0 * fZ); ex(x0 + r0 * fX, y0 + r0 * fY, z0 + r0 * fZ);
      ex(x1 - r1 * fX, y1 - r1 * fY, z1 - r1 * fZ); ex(x1 + r1 * fX, y1 + r1 * fY, z1 + r1 * fZ);
    } else if (k === 'ellipsoid') {
      const cx = Number(p.cx ?? pos[0]), cy = Number(p.cy ?? pos[1]), cz = Number(p.cz ?? pos[2]);
      const rx = Number(p.rx ?? 0), ry = Number(p.ry ?? 0), rz = Number(p.rz ?? 0);
      ex(cx - rx, cy - ry, cz - rz); ex(cx + rx, cy + ry, cz + rz);
    } else if (k === 'taperedBox') {
      const cx = Number(p.cx ?? pos[0]), cy = Number(p.cy ?? pos[1]), cz = Number(p.cz ?? pos[2]);
      const hx = Math.max(Math.abs(Number(p.wBot ?? 0)), Math.abs(Number(p.wTop ?? 0))) * 0.5;
      const hy = Math.abs(Number(p.h ?? p.sy ?? 0)) * 0.5;
      const hz = Math.max(Math.abs(Number(p.dBot ?? 0)), Math.abs(Number(p.dTop ?? 0))) * 0.5;
      ex(cx - hx, cy - hy, cz - hz); ex(cx + hx, cy + hy, cz + hz);
    } else if (k === 'box' || k === 'beveledBox') {
      const cx = Number(p.cx ?? pos[0]), cy = Number(p.cy ?? pos[1]), cz = Number(p.cz ?? pos[2]);
      const hx = Number(p.sx ?? 0) * 0.5, hy = Number(p.sy ?? 0) * 0.5, hz = Number(p.sz ?? 0) * 0.5;
      ex(cx - hx, cy - hy, cz - hz); ex(cx + hx, cy + hy, cz + hz);
    } else if (k === 'torus') {
      const R = Number(p.radius ?? 0) + Number(p.tubeRadius ?? 0);
      ex(pos[0] - R, pos[1] - R, pos[2] - R); ex(pos[0] + R, pos[1] + R, pos[2] + R);
    } else if (k === 'tube' && Array.isArray(p.points)) {
      const pts = p.points as Array<{ x: number; y: number; z: number; r?: number; rx?: number; rz?: number }>;
      for (let i = 0; i < pts.length; i++) {
        const pt = pts[i];
        const prev = pts[Math.max(0, i - 1)];
        const next = pts[Math.min(pts.length - 1, i + 1)];
        const dx = next.x - prev.x, dy = next.y - prev.y, dz = next.z - prev.z;
        const L = Math.hypot(dx, dy, dz);
        const dX = L > 1e-9 ? dx / L : 0, dY = L > 1e-9 ? dy / L : 1, dZ = L > 1e-9 ? dz / L : 0;
        const fX = Math.sqrt(Math.max(0, 1 - dX * dX));
        const fY = Math.sqrt(Math.max(0, 1 - dY * dY));
        const fZ = Math.sqrt(Math.max(0, 1 - dZ * dZ));
        const r = Math.max(Number(pt.r ?? 0), Number(pt.rx ?? 0), Number(pt.rz ?? 0));
        ex(pt.x - r * fX, pt.y - r * fY, pt.z - r * fZ);
        ex(pt.x + r * fX, pt.y + r * fY, pt.z + r * fZ);
      }
    } else if (k === 'lathe' && Array.isArray(p.rings)) {
      for (const rg of p.rings as Array<{ y: number; rx: number; rz?: number }>) {
        const rx = Number(rg.rx), rz = Number(rg.rz ?? rg.rx);
        ex(pos[0] - rx, pos[1] + rg.y, pos[2] - rz); ex(pos[0] + rx, pos[1] + rg.y, pos[2] + rz);
      }
    } else if (k === 'extrude' && Array.isArray(p.contour ?? p.shape)) {
      const poly = (p.contour ?? p.shape) as Array<[number, number]>;
      const hd = Math.abs(Number(p.depth ?? 0.05)) * 0.5;
      const axis = String(p.axis ?? 'z');
      const [rx, ry, rz] = Array.isArray(p.rot) ? (p.rot as number[]) : [0, 0, 0];
      const cx = Math.cos(rx), sx = Math.sin(rx);
      const cy = Math.cos(ry), sy = Math.sin(ry);
      const cz = Math.cos(rz), sz = Math.sin(rz);
      const rotPt = (lx: number, ly: number, lz: number) => {
        const y1 = ly * cx - lz * sx, z1 = ly * sx + lz * cx;
        const x2 = lx * cy + z1 * sy, z2 = -lx * sy + z1 * cy;
        const x3 = x2 * cz - y1 * sz, y3 = x2 * sz + y1 * cz;
        return [pos[0] + x3, pos[1] + y3, pos[2] + z2];
      };
      for (const [u, v] of poly) {
        for (const w of [-hd, hd]) {
          const [wx, wy, wz] = axis === 'x' ? rotPt(w, u, v) : axis === 'y' ? rotPt(u, w, v) : rotPt(u, v, w);
          ex(wx, wy, wz);
        }
      }
    }
  }
  return { mnX, mxX, mnY, mxY, mnZ, mxZ };
}

function scalePartsY(parts: P[], dy: number): void {
  for (const p of parts) {
    const k = String(p.kind || '');
    if (k === 'cylinder' || k === 'cone') { p.y0 = Number(p.y0 ?? 0) + dy; p.y1 = Number(p.y1 ?? p.y0) + dy; }
    else if (k === 'ellipsoid' || k === 'box' || k === 'beveledBox' || k === 'taperedBox') { p.cy = Number(p.cy ?? 0) + dy; }
    else if (k === 'torus') { const [x, y, z] = (p.pos as [number, number, number]) ?? [0, 0, 0]; p.pos = [x, y + dy, z]; }
    else if (k === 'tube' && Array.isArray(p.points)) { for (const q of p.points as Array<{ y: number }>) q.y += dy; }
    else if (k === 'lathe' || k === 'extrude') { const [x, y, z] = (p.pos as [number, number, number]) ?? [0, 0, 0]; p.pos = [x, y + dy, z]; }
  }
}

/**
 * Scale an asset to `target` metres (per-axis), centre it on XZ, and ground it
 * so measured `minY === 0`. Pass `{ ground: false }` for flying assets.
 * Mutates `asset.parts` in place and returns the final bounds.
 */
export function fitAndGround(asset: P, target?: [number, number, number], opts: { ground?: boolean } = {}): Bounds {
  const parts = asset.parts as P[];
  const ground = opts.ground !== false;
  const b = measureV4Bounds(parts);
  if (!Number.isFinite(b.mnX)) return b;
  const w = Math.max(1e-6, b.mxX - b.mnX), h = Math.max(1e-6, b.mxY - b.mnY), d = Math.max(1e-6, b.mxZ - b.mnZ);
  const sx = target ? target[0] / w : 1, sy = target ? target[1] / h : 1, sz = target ? target[2] / d : 1;
  const cx = (b.mnX + b.mxX) / 2, cz = (b.mnZ + b.mxZ) / 2;
  const tx = (x: number) => (target ? (x - cx) * sx : x * sx);
  const ty = (y: number) => (ground ? (y - b.mnY) * sy : y * sy);
  const tz = (z: number) => (target ? (z - cz) * sz : z * sz);
  const rr = (a: number) => a * Math.sqrt(sx * sz);
  const rs = (sx + sy + sz) / 3;

  for (const p of parts) {
    const k = String(p.kind || '');
    if (k === 'cylinder' || k === 'cone') {
      p.x0 = tx(Number(p.x0 ?? 0)); p.y0 = ty(Number(p.y0 ?? 0)); p.z0 = tz(Number(p.z0 ?? 0));
      p.x1 = tx(Number(p.x1 ?? p.x0)); p.y1 = ty(Number(p.y1 ?? p.y0)); p.z1 = tz(Number(p.z1 ?? p.z0));
      if (p.rBot !== undefined) p.rBot = rr(p.rBot);
      if (p.rTop !== undefined) p.rTop = rr(p.rTop);
      if (p.r !== undefined) p.r = rr(p.r);
    } else if (k === 'ellipsoid') {
      const [px, py, pz] = (p.pos as [number, number, number]) ?? [0, 0, 0];
      p.cx = tx(Number(p.cx ?? px)); p.cy = ty(Number(p.cy ?? py)); p.cz = tz(Number(p.cz ?? pz));
      p.rx *= sx; p.ry *= sy; p.rz *= sz;
      if (p.pos) p.pos = [p.cx, p.cy, p.cz];
    } else if (k === 'taperedBox') {
      const [px, py, pz] = (p.pos as [number, number, number]) ?? [0, 0, 0];
      p.cx = tx(Number(p.cx ?? px)); p.cy = ty(Number(p.cy ?? py)); p.cz = tz(Number(p.cz ?? pz));
      if (p.wBot !== undefined) { p.wBot *= sx; p.dBot *= sz; p.wTop *= sx; p.dTop *= sz; p.h *= sy; }
      if (p.pos) p.pos = [p.cx, p.cy, p.cz];
    } else if (k === 'box' || k === 'beveledBox') {
      const [px, py, pz] = (p.pos as [number, number, number]) ?? [0, 0, 0];
      p.cx = tx(Number(p.cx ?? px)); p.cy = ty(Number(p.cy ?? py)); p.cz = tz(Number(p.cz ?? pz));
      if (p.sx !== undefined) { p.sx *= sx; p.sy *= sy; p.sz *= sz; }
      if (p.bevel !== undefined) p.bevel *= rs;
      if (p.pos) p.pos = [p.cx, p.cy, p.cz];
    } else if (k === 'torus') {
      const [px, py, pz] = (p.pos as [number, number, number]) ?? [0, 0, 0];
      p.pos = [tx(px), ty(py), tz(pz)];
      p.radius *= rr(1); p.tubeRadius *= rr(1);
    } else if (k === 'tube' && Array.isArray(p.points)) {
      for (const q of p.points as Array<{ x: number; y: number; z: number; r?: number; rx?: number; rz?: number }>) {
        q.x = tx(q.x); q.y = ty(q.y); q.z = tz(q.z);
        if (q.r !== undefined) q.r *= rr(1);
        if (q.rx !== undefined) q.rx *= rr(1);
        if (q.rz !== undefined) q.rz *= rr(1);
      }
    } else if (k === 'lathe') {
      const [px, py, pz] = (p.pos as [number, number, number]) ?? [0, 0, 0];
      const ny = ty(py);
      p.pos = [tx(px), ny, tz(pz)];
      for (const rg of p.rings as Array<{ y: number; rx: number; rz?: number }>) {
        rg.y = ty(py + rg.y) - ny;
        rg.rx *= sx; if (rg.rz !== undefined) rg.rz *= sz;
      }
    } else if (k === 'extrude' && Array.isArray(p.contour ?? p.shape)) {
      const [px, py, pz] = (p.pos as [number, number, number]) ?? [0, 0, 0];
      p.pos = [tx(px), ty(py), tz(pz)];
      const axis = String(p.axis ?? 'z');
      const [su, sv, sw] = axis === 'x' ? [sy, sz, sx] : axis === 'y' ? [sx, sz, sy] : [sx, sy, sz];
      if (p.depth !== undefined) p.depth = Number(p.depth) * sw;
      const scalePoly = (poly: Array<[number, number]>) =>
        poly.map(([u, v]) => [u * su, v * sv] as [number, number]);
      if (Array.isArray(p.contour)) p.contour = scalePoly(p.contour as Array<[number, number]>);
      if (Array.isArray(p.shape)) p.shape = scalePoly(p.shape as Array<[number, number]>);
      if (Array.isArray(p.holes)) p.holes = (p.holes as Array<Array<[number, number]>>).map(scalePoly);
    }
  }

  // Exact grounding pass (cancels any float rounding drift).
  if (ground) {
    const b2 = measureV4Bounds(parts);
    if (Number.isFinite(b2.mnY) && Math.abs(b2.mnY) > 1e-4) scalePartsY(parts, -b2.mnY);
  }
  return measureV4Bounds(parts);
}
