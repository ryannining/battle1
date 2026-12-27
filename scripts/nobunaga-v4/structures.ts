import { fitAndGround } from '../v4/contract.ts';
import { NobuKit, C, shade, type P } from './kit.ts';

type IdleTrack = { part: string; axis: string; amp: number; freq: number };

function idleAsset(k: NobuKit, id: string, reg: string, name: string, category: string, tracks: IdleTrack[], extra: P = {}): P {
  const names = new Set(k.parts.map((p) => p.part));
  const valid = tracks.filter((t) => names.has(t.part));
  if (!valid.length) valid.push({ part: k.parts[0].part, axis: 'rotZ', amp: 0.004, freq: 0.6 });
  return k.finish(id, reg, name, category, 'prop_static', {
    combatKind: 'unarmed', animations: [{ name: 'idle', tracks: valid }], customAnimations: [], ...extra,
  });
}

function addShoji(k: NobuKit, part: string, cx: number, cy: number, cz: number, w: number, h: number, o: { face?: 'Z' | 'X'; glow?: boolean; frame?: string; bars?: number } = {}): void {
  const face = o.face ?? 'Z';
  const frame = o.frame ?? C.woodLo;
  const paper = o.glow === false ? C.paper : C.fireHi;
  const mat = o.glow === false ? { roughness: 0.85 } : { emissive: true, emissiveIntensity: 0.9, roughness: 0.7 };
  if (face === 'Z') {
    k.box(part, cx, cy, cz, w + 0.14, h + 0.14, 0.09, frame, { bevel: 0.02, roughness: 0.82 });
    k.pbox(part, cx, cy, cz + 0.055, w, h, 0.035, paper, mat);
    const n = o.bars ?? 3;
    for (let i = 1; i < n; i++) k.pbox(part, cx - w / 2 + (w * i) / n, cy, cz + 0.08, 0.045, h, 0.03, frame);
    k.pbox(part, cx, cy, cz + 0.08, w, 0.045, 0.03, frame);
    k.pbox(part, cx - w / 2 + 0.025, cy, cz + 0.08, 0.05, h, 0.035, frame);
    k.pbox(part, cx + w / 2 - 0.025, cy, cz + 0.08, 0.05, h, 0.035, frame);
  } else {
    k.box(part, cx, cy, cz, 0.09, h + 0.14, w + 0.14, frame, { bevel: 0.02, roughness: 0.82 });
    k.pbox(part, cx + 0.055, cy, cz, 0.035, h, w, paper, mat);
    const n = o.bars ?? 3;
    for (let i = 1; i < n; i++) k.pbox(part, cx + 0.08, cy, cz - w / 2 + (w * i) / n, 0.03, h, 0.045, frame);
    k.pbox(part, cx + 0.08, cy, cz, 0.03, 0.045, w, frame);
    k.pbox(part, cx + 0.08, cy, cz - w / 2 + 0.025, 0.035, h, 0.05, frame);
    k.pbox(part, cx + 0.08, cy, cz + w / 2 - 0.025, 0.035, h, 0.05, frame);
  }
}

function addCrate(k: NobuKit, part: string, cx: number, y0: number, cz: number, s: number, color = C.wood): void {
  k.box(part, cx, y0 + s / 2, cz, s, s, s, color, { bevel: 0.035, roughness: 0.84 });
  for (const yy of [y0 + s * 0.22, y0 + s * 0.78]) k.pbox(part, cx, yy, cz, s * 1.04, s * 0.08, s * 1.04, C.woodLo, { roughness: 0.86 });
  for (const sx of [-1, 1]) k.pbox(part, cx + sx * s * 0.46, y0 + s / 2, cz, s * 0.07, s * 1.02, s * 1.03, C.woodLo, { roughness: 0.86 });
  k.pbox(part, cx, y0 + s * 0.5, cz + s * 0.52, s * 0.3, s * 0.2, 0.03, C.paper, { roughness: 0.85 });
}

function addBarrel(k: NobuKit, part: string, cx: number, y0: number, cz: number, r: number, h: number, color = C.wood): void {
  k.cyl(part, cx, y0, cz, r * 0.9, r * 0.9, h, color, { radialSegments: 10, roughness: 0.82 });
  k.cyl(part, cx, y0 + h * 0.22, cz, r, r, h * 0.18, color, { radialSegments: 10, roughness: 0.8 });
  k.cyl(part, cx, y0 + h * 0.6, cz, r, r, h * 0.18, color, { radialSegments: 10, roughness: 0.8 });
  for (const yy of [y0 + h * 0.2, y0 + h * 0.78]) k.cylBetween(part, cx, yy, cz, cx, yy + 0.05, cz, r * 1.04, r * 1.04, C.ironLo, { radialSegments: 10, metalness: 0.5, roughness: 0.5 });
  k.cylBetween(part, cx, y0 + h - 0.02, cz, cx, y0 + h + 0.025, cz, r * 0.86, r * 0.86, C.woodHi, { radialSegments: 10, roughness: 0.8 });
}

function addBale(k: NobuKit, part: string, cx: number, y0: number, cz: number, w = 0.9, h = 0.55, d = 0.65): void {
  k.box(part, cx, y0 + h / 2, cz, w, h, d, C.thatch, { bevel: 0.11, roughness: 0.92 });
  for (let i = 0; i < 3; i++) k.torus(part, cx - w * 0.3 + i * w * 0.3, y0 + h / 2, cz, h * 0.52, 0.028, C.thatchLo, { rot: [0, 0, Math.PI / 2], roughness: 0.9 });
  k.pbox(part, cx, y0 + h * 0.55, cz + d / 2 + 0.01, 0.2, 0.16, 0.025, C.paper, { roughness: 0.86 });
}

function addBanner(k: NobuKit, part: string, x: number, yBase: number, z: number, poleH: number, w: number, h: number, color = C.crimson, o: { stripe?: string; mon?: string } = {}): void {
  k.nobori(part, x, yBase, z, poleH, w, h, color, { mon: o.mon ?? C.paper, stripe: o.stripe ?? C.gold });
}

function addLanternString(k: NobuKit, part: string, x0: number, x1: number, y: number, z: number, count = 3): void {
  k.cylBetween(part, x0, y + 0.08, z, x1, y - 0.04, z, 0.018, 0.018, C.woodLo, { radialSegments: 4 });
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const lx = x0 + (x1 - x0) * t;
    k.lantern(part, lx, y - 0.14 - Math.sin(t * Math.PI) * 0.05, z, 0.72);
  }
}

/** Satu segmen tembok benteng: ishigaki + dinding plester + atap kawara. alongX=true memanjang X, muka +Z. */
function addWallSegment(k: NobuKit, part: string, cx: number, y0: number, cz: number, height: number, length: number, thick: number, alongX: boolean, o: { banners?: Array<[number, number]> } = {}): void {
  const baseH = height * 0.37;
  const wallH = height * 0.4;
  const roofRise = height * 0.22;
  if (alongX) {
    k.ishigaki(part, cx, y0, cz, length, thick * 1.18, length * 0.985, thick * 0.9, baseH, { rows: 4 });
    k.box(part, cx, y0 + baseH + wallH / 2, cz, length * 0.975, wallH, thick * 0.78, C.plaster, { bevel: 0.04, roughness: 0.88 });
    // balok kayu horizontal & tiang
    for (const yy of [y0 + baseH + 0.16, y0 + baseH + wallH - 0.16]) k.pbox(part, cx, yy, cz + thick * 0.4, length * 0.99, 0.16, 0.1, C.woodLo, { roughness: 0.85 });
    const nPosts = Math.max(3, Math.round(length / 2.6));
    for (let i = 0; i < nPosts; i++) {
      const px = cx - length * 0.47 + (length * 0.94 * i) / (nPosts - 1);
      k.pbox(part, px, y0 + baseH + wallH / 2, cz + thick * 0.4, 0.22, wallH, 0.12, C.woodLo, { roughness: 0.84 });
    }
    // celah panah / loophole
    const nSlits = Math.max(2, Math.round(length / 3.2));
    for (let i = 0; i < nSlits; i++) {
      const px = cx - length * 0.32 + (length * 0.64 * i) / Math.max(1, nSlits - 1);
      k.pbox(part, px, y0 + baseH + wallH * 0.56, cz + thick * 0.4 + 0.03, 0.24, 0.85, 0.07, C.ink, { roughness: 0.9 });
      k.pbox(part, px, y0 + baseH + wallH * 0.56 + 0.42, cz + thick * 0.41, 0.42, 0.12, 0.08, C.woodLo);
      if (i % 2 === 0) k.pbox(part, px, y0 + baseH + wallH * 0.56 - 0.42, cz + thick * 0.41, 0.42, 0.12, 0.08, C.woodLo);
    }
    k.jpRoofX(part, cx, y0 + baseH + wallH, cz, length * 0.93, thick * 0.95, roofRise, { overhang: 0.52, steps: 5, finials: true, gable: false });
  } else {
    k.ishigaki(part, cx, y0, cz, thick * 1.18, length, thick * 0.9, length * 0.985, baseH, { rows: 4 });
    k.box(part, cx, y0 + baseH + wallH / 2, cz, thick * 0.78, wallH, length * 0.975, C.plaster, { bevel: 0.04, roughness: 0.88 });
    for (const yy of [y0 + baseH + 0.16, y0 + baseH + wallH - 0.16]) k.pbox(part, cx + thick * 0.4, yy, cz, 0.1, 0.16, length * 0.99, C.woodLo, { roughness: 0.85 });
    const nPosts = Math.max(3, Math.round(length / 2.6));
    for (let i = 0; i < nPosts; i++) {
      const pz = cz - length * 0.47 + (length * 0.94 * i) / (nPosts - 1);
      k.pbox(part, cx + thick * 0.4, y0 + baseH + wallH / 2, pz, 0.12, wallH, 0.22, C.woodLo, { roughness: 0.84 });
    }
    const nSlits = Math.max(2, Math.round(length / 3.2));
    for (let i = 0; i < nSlits; i++) {
      const pz = cz - length * 0.32 + (length * 0.64 * i) / Math.max(1, nSlits - 1);
      k.pbox(part, cx + thick * 0.4 + 0.03, y0 + baseH + wallH * 0.56, pz, 0.07, 0.85, 0.24, C.ink, { roughness: 0.9 });
      k.pbox(part, cx + thick * 0.41, y0 + baseH + wallH * 0.56 + 0.42, pz, 0.08, 0.12, 0.42, C.woodLo);
    }
    k.jpRoofZ(part, cx, y0 + baseH + wallH, cz, thick * 0.95, length * 0.93, roofRise, { overhang: 0.52, steps: 5, finials: true });
  }
}

export function buildWalls(themeId: string): P[] {
  const out: P[] = [];
  const mkId = (reg: string) => `${themeId}_${reg.replace(/\./g, '_')}`;

  // ---- Tembok benteng memanjang X (muka +Z) ----
  {
    const k = new NobuKit();
    addWallSegment(k, 'wall', 0, 0, 0, 7.4, 16.0, 2.6, true);
    // pos jaga kecil di tengah atas + panji
    k.box('wall', 0, 6.2, 0.2, 2.6, 1.0, 2.0, C.wood, { bevel: 0.04, roughness: 0.82 });
    k.plankFloor('wall', 0, 6.72, 0.2, 2.7, 2.1, { thick: 0.14, color: C.woodLo });
    k.jpRoofX('wall', 0, 6.9, 0.2, 2.4, 1.8, 0.85, { overhang: 0.35, steps: 4, finials: false, gable: false });
    for (const sx of [-1, 1]) {
      addBanner(k, 'banner', sx * 5.2, 4.0, 1.55, 3.1, 0.75, 1.7, C.crimson, { stripe: C.gold });
      k.box('wall', sx * 5.2, 4.0, 1.25, 0.5, 0.45, 0.5, C.woodLo, { bevel: 0.03, roughness: 0.84 });
    }
    k.lantern('lantern', 0, 6.75, 1.35, 0.85);
    const a = idleAsset(k, mkId('wall.perimeter_h'), 'wall.perimeter_h', 'Tembok Benteng', 'building', [
      { part: 'banner', axis: 'rotZ', amp: 0.055, freq: 0.8 },
      { part: 'lantern', axis: 'rotX', amp: 0.06, freq: 1.1 },
    ]);
    out.push(fitAndGround(a, [16.4, 7.4, 3.2], { ground: true }) && a);
  }

  // ---- Tembok benteng memanjang Z (muka +X) ----
  {
    const k = new NobuKit();
    addWallSegment(k, 'wall', 0, 0, 0, 7.4, 16.0, 2.6, false);
    k.box('wall', 0.2, 6.2, 0, 2.0, 1.0, 2.6, C.wood, { bevel: 0.04, roughness: 0.82 });
    k.plankFloor('wall', 0.2, 6.72, 0, 2.1, 2.7, { thick: 0.14, color: C.woodLo, alongZ: true });
    k.jpRoofZ('wall', 0.2, 6.9, 0, 1.8, 2.4, 0.85, { overhang: 0.35, steps: 4, finials: false });
    for (const sz of [-1, 1]) {
      addBanner(k, 'banner', 1.55, 4.0, sz * 5.2, 3.1, 0.75, 1.7, C.crimson, { stripe: C.gold });
      k.box('wall', 1.25, 4.0, sz * 5.2, 0.5, 0.45, 0.5, C.woodLo, { bevel: 0.03, roughness: 0.84 });
    }
    k.lantern('lantern', 1.35, 6.75, 0, 0.85);
    const a = idleAsset(k, mkId('wall.perimeter_v'), 'wall.perimeter_v', 'Tembok Benteng Memanjang', 'building', [
      { part: 'banner', axis: 'rotZ', amp: 0.055, freq: 0.8 },
      { part: 'lantern', axis: 'rotX', amp: 0.06, freq: 1.1 },
    ]);
    out.push(fitAndGround(a, [3.2, 7.4, 16.4], { ground: true }) && a);
  }

  // ---- Sudut benteng L (+X dan +Z) ----
  {
    const k = new NobuKit();
    const H = 7.8;
    // blok sudut
    k.ishigaki('wall', -2.6, 0, -2.6, 5.4, 5.4, 4.9, 4.9, 3.3, { rows: 4 });
    k.box('wall', -2.6, 3.3 + 1.35, -2.6, 4.7, 2.7, 4.7, C.plaster, { bevel: 0.045, roughness: 0.88 });
    for (const yy of [3.55, 6.3]) k.pbox('wall', -2.6, yy, -2.6, 4.82, 0.16, 0.14, C.woodLo);
    k.pbox('wall', -2.6, 4.95, -0.23, 0.26, 2.7, 0.12, C.woodLo);
    k.pbox('wall', -0.23, 4.95, -2.6, 0.12, 2.7, 0.26, C.woodLo);
    for (const [px, pz, ry] of [[-1.5, -0.21, 0], [-0.21, -1.5, Math.PI / 2]] as Array<[number, number, number]>) {
      k.box('wall', px, 5.2, pz, 0.36, 0.95, 0.1, C.ink, { bevel: 0.02, rot: [0, ry, 0], roughness: 0.9 });
    }
    k.jpRoofX('wall', -2.6, 6.65, -2.6, 4.4, 4.4, 0.85, { overhang: 0.55, steps: 5, finials: true });
    // sayap +X (memanjang X) dan +Z (memanjang Z)
    addWallSegment(k, 'wall', 2.75, 0, -3.95, H, 5.3, 2.5, true);
    addWallSegment(k, 'wall', -3.95, 0, 2.75, H, 5.3, 2.5, false);
    // panji di kedua muka
    addBanner(k, 'banner', 3.8, 4.2, -2.35, 3.0, 0.7, 1.6, C.crimson, { stripe: C.gold });
    addBanner(k, 'banner', -2.35, 4.2, 3.8, 3.0, 0.7, 1.6, C.crimson, { stripe: C.gold });
    k.lantern('lantern', -0.45, 6.3, -2.0, 0.8);
    const a = idleAsset(k, mkId('wall.corner_bastion'), 'wall.corner_bastion', 'Menara Sudut', 'building', [
      { part: 'banner', axis: 'rotZ', amp: 0.055, freq: 0.8 },
      { part: 'lantern', axis: 'rotX', amp: 0.06, freq: 1.1 },
    ]);
    out.push(fitAndGround(a, [10.4, 7.8, 10.4], { ground: true }) && a);
  }

  // ---- Barikade lapangan: rintangan bambu + papan + panji ----
  {
    const k = new NobuKit();
    // balok dasar sepanjang X
    k.timber('barricade', 0, 0.32, 0, 12.4, 0.3, 0.34, C.woodLo);
    for (const sx of [-1, 1]) k.cylBetween('barricade', sx * 5.9, 0.32, 0, sx * 6.15, 0.32, 0, 0.21, 0.21, C.goldLo, { radialSegments: 10, metalness: 0.55 });
    // rintangan bambu runcing (2 baris, silang)
    for (let i = 0; i < 12; i++) {
      const x = -5.6 + i * 1.02;
      for (const sz of [-1, 1]) {
        const zTip = sz * (0.72 + (i % 2) * 0.16);
        k.cylBetween('barricade', x, 0.2, sz * 0.22, x, 1.95 + (i % 3) * 0.18, zTip, 0.09, 0.055, i % 2 ? C.bamboo : C.woodPale, { radialSegments: 6, roughness: 0.82 });
        k.raw('barricade', 'cone', { x0: x, y0: 1.95 + (i % 3) * 0.18, z0: zTip, x1: x, y1: 2.35 + (i % 3) * 0.18, z1: zTip + sz * 0.12, rBot: 0.062, rTop: 0.028, radialSegments: 5 }, C.bambooHi, { roughness: 0.78 });
        k.cylBetween('barricade', x, 0.86, sz * 0.42, x, 0.94, sz * 0.42, 0.12, 0.12, C.thatchLo, { radialSegments: 6, roughness: 0.9 });
      }
      k.cylBetween('barricade', x, 0.7, -0.5, x, 0.7, 0.5, 0.045, 0.045, C.bamboo, { radialSegments: 5, roughness: 0.82 });
      k.pbox('barricade', x, 0.61, 0, 0.16, 0.42, 0.42, C.thatch, { rot: [0, 0, 0], roughness: 0.92 });
    }
    // papan perisai kayu di tengah
    for (const sx of [-1.0, 0, 1.0]) {
      for (let j = 0; j < 3; j++) {
        k.box('barricade', sx - 0.32 + j * 0.32, 1.42, 0.42, 0.29, 2.1, 0.11, j === 1 ? C.woodHi : C.wood, { bevel: 0.025, roughness: 0.82 });
      }
      for (const yy of [0.72, 1.42, 2.12]) {
        k.pbox('barricade', sx, yy, 0.49, 1.04, 0.1, 0.08, C.iron, { metalness: 0.55, roughness: 0.45 });
        for (let j = 0; j < 4; j++) k.ell('barricade', sx - 0.36 + j * 0.24, yy, 0.54, 0.035, 0.035, 0.025, C.goldHi, { radialSegs: 5, heightSegs: 3, metalness: 0.62 });
      }
      k.box('barricade', sx, 2.45, 0.42, 0.88, 0.34, 0.13, C.ink, { bevel: 0.025, roughness: 0.9 });
      k.pbox('barricade', sx, 2.3, 0.5, 0.5, 0.08, 0.04, C.plaster, { roughness: 0.86 });
    }
    // menara panji tengah
    k.box('barricade', 0, 2.75, 0.15, 2.3, 0.16, 1.0, C.woodLo, { bevel: 0.03, roughness: 0.84 });
    for (const sx of [-1, 1]) {
      k.timber('barricade', sx * 0.95, 2.95, 0.15, 0.16, 2.0, 0.16, C.woodLo);
      k.ell('barricade', sx * 0.95, 4.02, 0.15, 0.13, 0.13, 0.13, C.gold, { radialSegs: 7, heightSegs: 4, metalness: 0.62 });
    }
    k.box('barricade', 0, 3.92, 0.15, 2.2, 0.14, 0.18, C.woodLo, { bevel: 0.025, roughness: 0.84 });
    addBanner(k, 'banner', 0, 1.3, 0.15, 4.05, 1.0, 2.35, C.crimson, { stripe: C.paper });
    // golok/panah cadangan tersandar
    for (let i = 0; i < 4; i++) {
      const sx = -1.35 - i * 0.22;
      k.cylBetween('barricade', sx, 0.1, 0.75, sx - 0.1, 2.5, 0.55, 0.038, 0.03, C.wood, { radialSegments: 6 });
      k.raw('barricade', 'cone', { x0: sx - 0.1, y0: 2.5, z0: 0.55, x1: sx - 0.13, y1: 2.82, z1: 0.52, rBot: 0.055, rTop: 0.014, radialSegments: 4 }, C.steelHi, { metalness: 0.85, roughness: 0.25 });
    }
    k.lantern('lantern', 1.35, 3.1, 0.6, 0.82);
    const a = idleAsset(k, mkId('wall.barricade'), 'wall.barricade', 'Barikade Lapangan', 'building', [
      { part: 'banner', axis: 'rotZ', amp: 0.065, freq: 0.85 },
      { part: 'lantern', axis: 'rotX', amp: 0.07, freq: 1.15 },
    ]);
    out.push(fitAndGround(a, [12.8, 5.4, 2.2], { ground: true }) && a);
  }

  return out;
}

function buildMainGate(themeId: string): P {
  const k = new NobuKit();
  const mkId = (reg: string) => `${themeId}_${reg.replace(/\./g, '_')}`;

  // ---- Sayap kiri & kanan, rapat dengan tembok 16.4 m ----
  for (const sx of [-1, 1]) {
    const cx = sx * 10.05;
    k.ishigaki('gate', cx, 0, 0, 7.5, 5.9, 6.9, 5.1, 4.8, { rows: 4 });
    k.box('gate', cx, 4.8 + 2.0, 0, 6.9, 4.0, 4.9, C.plaster, { bevel: 0.045, roughness: 0.88 });
    for (const yy of [5.05, 8.55]) k.pbox('gate', cx, yy, 2.47, 7.0, 0.18, 0.12, C.woodLo);
    for (const px of [-2.6, -0.85, 0.9, 2.65]) k.pbox('gate', cx + px, 6.8, 2.47, 0.24, 4.0, 0.13, C.woodLo);
    for (const px of [-1.7, 0, 1.7]) {
      k.pbox('gate', cx + px, 6.95, 2.48, 0.34, 1.0, 0.08, C.ink, { roughness: 0.9 });
      k.pbox('gate', cx + px, 7.46, 2.49, 0.5, 0.12, 0.09, C.woodLo);
    }
    k.jpRoofX('gate', cx, 8.8, 0, 7.1, 5.2, 1.85, { overhang: 0.5, steps: 5, finials: true, gable: true });
    // celah panah di dinding samping luar
    for (const pz of [-1.5, 0, 1.5]) k.pbox('gate', cx + sx * 3.47, 6.7, pz, 0.08, 0.9, 0.32, C.ink, { roughness: 0.9 });
  }

  // ---- Pilar gerbang (di luar bukaan bersih x = -6..+6) ----
  for (const sx of [-1, 1]) {
    k.ishigaki('gate', sx * 6.78, 0, 0, 1.3, 5.9, 1.22, 5.7, 2.9, { rows: 3 });
    k.box('gate', sx * 6.78, 2.9 + 2.1, 0, 1.18, 4.2, 5.55, C.wood, { bevel: 0.045, roughness: 0.82 });
    for (const yy of [3.2, 5.0, 6.95]) k.box('gate', sx * 6.78, yy, 0, 1.3, 0.2, 5.68, C.goldLo, { bevel: 0.035, metalness: 0.55, roughness: 0.42 });
    for (const pz of [-2.65, 2.65]) k.box('gate', sx * 6.78, 4.9, pz, 1.24, 4.0, 0.2, C.woodLo, { bevel: 0.035, roughness: 0.84 });
    // engsel emas daun pintu
    k.cyl('gate', sx * 6.18, 0.25, 1.2, 0.11, 0.11, 4.1, C.gold, { radialSegments: 10, metalness: 0.62, roughness: 0.36 });
    // lentera di depan pilar
    k.timber('gate', sx * 6.78, 1.55, 3.0, 0.2, 2.3, 0.2, C.woodLo);
    k.box('gate', sx * 6.78, 2.82, 3.0, 0.75, 0.14, 0.75, C.woodLo, { bevel: 0.025, roughness: 0.82 });
    k.lantern('lantern', sx * 6.78, 2.2, 3.0, 1.15);
  }

  // ---- Lintel di atas bukaan (mulai y >= 6.35) ----
  k.box('gate', 0, 6.82, 2.35, 13.4, 0.82, 0.55, C.woodLo, { bevel: 0.045, roughness: 0.82 });
  k.box('gate', 0, 6.82, -2.35, 13.4, 0.82, 0.55, C.woodLo, { bevel: 0.045, roughness: 0.82 });
  for (const sx of [-1, 1]) k.box('gate', sx * 5.6, 6.82, 2.63, 0.28, 0.9, 0.12, C.gold, { bevel: 0.03, metalness: 0.58, roughness: 0.4 });
  k.plankFloor('gate', 0, 7.22, 0, 13.2, 5.3, { thick: 0.22, color: C.woodLo });
  // ornamen emas di muka lintel
  k.cylBetween('gate', 0, 6.82, 2.66, 0, 6.82, 2.72, 0.3, 0.28, C.gold, { radialSegments: 14, metalness: 0.62, roughness: 0.34 });
  k.cylBetween('gate', 0, 6.82, 2.735, 0, 6.82, 2.76, 0.16, 0.15, C.goldHi, { radialSegments: 10, metalness: 0.65, roughness: 0.3 });

  // ---- Daun pintu terbuka (di luar bukaan) ----
  for (const sx of [-1, 1]) {
    const dx = sx * 6.5;
    k.box('door', dx, 2.15, 2.25, 0.24, 4.2, 1.85, C.lacquer, { bevel: 0.04, roughness: 0.5, metalness: 0.25 });
    for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) {
      k.ell('door', dx + sx * 0.125, 0.55 + r * 0.8, 1.5 + c * 0.6, 0.045, 0.045, 0.045, C.goldHi, { radialSegs: 6, heightSegs: 4, metalness: 0.62, roughness: 0.34 });
    }
    for (const yy of [0.5, 3.8]) k.box('door', dx, yy, 2.25, 0.28, 0.18, 1.92, C.iron, { bevel: 0.03, metalness: 0.55, roughness: 0.45 });
    k.ell('door', dx + sx * 0.135, 2.15, 2.25, 0.05, 0.34, 0.34, C.gold, { radialSegs: 10, heightSegs: 5, metalness: 0.62, roughness: 0.34 });
  }

  // ---- Balai gerbang tingkat 1 ----
  k.box('gatehouse', 0, 7.42, 0, 16.0, 0.3, 5.8, C.wood, { bevel: 0.04, roughness: 0.82 });
  k.box('gatehouse', 0, 9.0, 0, 13.2, 3.15, 4.5, C.plaster, { bevel: 0.05, roughness: 0.88 });
  for (const yy of [7.6, 10.5]) k.pbox('gatehouse', 0, yy, 2.32, 13.35, 0.2, 0.14, C.woodLo);
  for (const px of [-6.45, -4.3, -2.15, 0, 2.15, 4.3, 6.45]) k.pbox('gatehouse', px, 9.05, 2.32, 0.28, 3.15, 0.15, C.woodLo);
  // deretan jendela shoji menyala
  for (const px of [-5.35, -3.2, -1.05, 1.05, 3.2, 5.35]) addShoji(k, 'gatehouse', px, 9.1, 2.36, 1.35, 1.65, { bars: 3 });
  // balkon atas + pagar merah
  k.plankFloor('gatehouse', 0, 7.66, 0, 16.2, 5.9, { thick: 0.2, color: C.wood, alongZ: true });
  for (const sz of [-2.92, 2.92]) {
    k.pbox('gatehouse', 0, 8.35, sz, 16.3, 0.16, 0.16, C.lacquer, { roughness: 0.55 });
    k.pbox('gatehouse', 0, 7.98, sz, 16.3, 0.12, 0.12, C.gold, { metalness: 0.55, roughness: 0.4 });
    for (let i = 0; i < 13; i++) k.pbox('gatehouse', -7.6 + i * 1.27, 8.02, sz, 0.14, 0.75, 0.14, i % 2 ? C.lacquer : C.goldLo, { roughness: 0.55 });
  }
  // atap tingkat 1
  k.jpRoofX('gatehouse', 0, 10.58, 0, 13.0, 4.5, 2.35, { overhang: 0.9, steps: 7, finials: true, gable: true });

  // ---- Menara gerbang tingkat 2 ----
  k.box('gatehouse', 0, 12.78, 0, 8.2, 2.35, 3.25, C.plaster, { bevel: 0.045, roughness: 0.88 });
  for (const yy of [11.68, 13.9]) k.pbox('gatehouse', 0, yy, 1.67, 8.35, 0.18, 0.14, C.woodLo);
  for (const px of [-3.95, -1.95, 0, 1.95, 3.95]) k.pbox('gatehouse', px, 12.8, 1.67, 0.25, 2.35, 0.14, C.woodLo);
  for (const px of [-2.95, -0.95, 0.95, 2.95]) addShoji(k, 'gatehouse', px, 12.82, 1.71, 1.25, 1.35, { bars: 3 });
  k.plankFloor('gatehouse', 0, 11.66, 0, 9.4, 4.6, { thick: 0.16, color: C.woodLo });
  for (const sz of [-2.28, 2.28]) {
    k.pbox('gatehouse', 0, 12.16, sz, 9.5, 0.13, 0.13, C.lacquer, { roughness: 0.55 });
    for (let i = 0; i < 8; i++) k.pbox('gatehouse', -4.2 + i * 1.2, 11.9, sz, 0.12, 0.55, 0.12, C.goldLo, { roughness: 0.55 });
  }
  k.jpRoofX('gatehouse', 0, 13.92, 0, 7.8, 3.0, 2.0, { overhang: 0.8, steps: 6, finials: true, gable: true });
  // mon emas besar di atap depan
  k.cylBetween('gatehouse', 0, 14.9, 2.15, 0, 14.9, 2.28, 0.52, 0.48, C.gold, { radialSegments: 16, metalness: 0.65, roughness: 0.32 });
  k.cylBetween('gatehouse', 0, 14.9, 2.285, 0, 14.9, 2.34, 0.28, 0.25, C.lacquer, { radialSegments: 12, roughness: 0.5 });

  // ---- Panji di kedua sayap + lentera gantung ----
  for (const sx of [-1, 1]) {
    addBanner(k, 'banner', sx * 11.4, 4.2, 2.5, 4.4, 0.95, 2.05, C.crimson, { stripe: C.gold });
    k.box('gate', sx * 11.4, 4.2, 2.15, 0.55, 0.5, 0.55, C.woodLo, { bevel: 0.035, roughness: 0.84 });
  }
  k.lantern('lantern', -4.2, 6.55, 2.55, 0.9);
  k.lantern('lantern', 4.2, 6.55, 2.55, 0.9);

  const a = idleAsset(k, mkId('structure.main_gate'), 'structure.main_gate', 'Gerbang Utama', 'building', [
    { part: 'banner', axis: 'rotZ', amp: 0.06, freq: 0.82 },
    { part: 'lantern', axis: 'rotX', amp: 0.07, freq: 1.1 },
  ]);
  return fitAndGround(a, [27.6, 16.8, 7.0], { ground: true }) && a;
}

function buildCommandHq(themeId: string): P {
  const k = new NobuKit();
  const mkId = (reg: string) => `${themeId}_${reg.replace(/\./g, '_')}`;

  // ---- Ishigaki (benteng batu) + tangga depan ----
  k.ishigaki('castle', 0, 0, 0, 16.0, 12.4, 13.2, 9.6, 5.6, { rows: 5 });
  for (const sx of [-1, 1]) {
    // sudut batu menonjol
    k.box('castle', sx * 7.8, 0.9, 6.0, 1.1, 1.8, 1.1, C.stoneLo, { bevel: 0.06, roughness: 0.94 });
    k.box('castle', sx * 7.8, 0.9, -6.0, 1.1, 1.8, 1.1, C.stoneLo, { bevel: 0.06, roughness: 0.94 });
  }
  // tangga batu menuju pintu utama (+Z)
  for (let i = 0; i < 6; i++) {
    k.box('castle', 0, 0.28 + i * 0.52, 7.02 - i * 0.2, 5.2 - i * 0.08, 0.56, 0.42, i % 2 ? C.stone : C.stoneHi, { bevel: 0.035, roughness: 0.94 });
  }
  k.box('castle', 0, 3.2, 6.05, 5.4, 0.28, 1.4, C.stone, { bevel: 0.04, roughness: 0.94 });
  for (const sx of [-1, 1]) {
    k.box('castle', sx * 2.85, 2.3, 6.55, 0.42, 0.95, 1.8, C.stoneHi, { bevel: 0.035, rot: [-0.72, 0, 0], roughness: 0.94 });
    k.ell('castle', sx * 2.85, 3.15, 5.85, 0.27, 0.24, 0.27, C.gold, { radialSegs: 7, heightSegs: 4, metalness: 0.62 });
  }

  // ---- Menara sudut depan kiri & kanan ----
  for (const sx of [-1, 1]) {
    const tx = sx * 6.25, tz = 2.9;
    k.box('castle', tx, 5.6 + 1.5, tz, 2.3, 3.0, 2.3, C.plaster, { bevel: 0.04, roughness: 0.88 });
    for (const yy of [5.85, 8.45]) k.pbox('castle', tx, yy, tz + 1.16, 2.4, 0.15, 0.1, C.woodLo);
    for (const px of [-0.85, 0, 0.85]) k.pbox('castle', tx + px, 7.05, tz + 1.16, 0.18, 3.0, 0.11, C.woodLo);
    addShoji(k, 'castle', tx, 7.0, tz + 1.19, 0.72, 1.25, { bars: 2 });
    k.jpRoofX('castle', tx, 8.65, tz, 2.1, 2.1, 1.0, { overhang: 0.45, steps: 4, finials: true, gable: true });
    k.ell('castle', tx, 10.05, tz, 0.16, 0.18, 0.16, C.goldHi, { radialSegs: 7, heightSegs: 5, metalness: 0.65 });
  }

  // ---- Lantai 1 (tenshu) + beranda ----
  k.plankFloor('castle', 0, 5.68, -0.2, 12.6, 8.6, { thick: 0.18, color: C.wood, alongZ: true });
  k.box('castle', 0, 7.4, -0.2, 10.8, 3.25, 7.0, C.plaster, { bevel: 0.05, roughness: 0.88 });
  for (const yy of [5.98, 8.85]) k.pbox('castle', 0, yy, 3.33, 10.95, 0.2, 0.14, C.woodLo);
  for (const px of [-5.25, -3.15, -1.05, 1.05, 3.15, 5.25]) k.pbox('castle', px, 7.45, 3.33, 0.3, 3.25, 0.15, C.woodLo);
  for (const px of [-4.2, -2.1, 2.1, 4.2]) addShoji(k, 'castle', px, 7.5, 3.37, 1.5, 1.8, { bars: 3 });
  // pintu utama + mon emas
  addShoji(k, 'castle', 0, 7.35, 3.38, 1.55, 2.35, { bars: 2, glow: true });
  k.box('castle', 0, 8.82, 3.42, 2.2, 0.34, 0.14, C.lacquer, { bevel: 0.03, roughness: 0.55 });
  k.cylBetween('castle', 0, 8.86, 3.5, 0, 8.86, 3.59, 0.24, 0.22, C.gold, { radialSegments: 14, metalness: 0.64, roughness: 0.34 });
  k.cylBetween('castle', 0, 8.86, 3.595, 0, 8.86, 3.64, 0.12, 0.11, C.lacquer, { radialSegments: 10, roughness: 0.5 });
  // pagar beranda
  for (const sz of [4.02, -4.42]) {
    k.pbox('castle', 0, 6.32, sz, 12.7, 0.14, 0.14, C.lacquer, { roughness: 0.55 });
    k.pbox('castle', 0, 5.98, sz, 12.7, 0.1, 0.1, C.gold, { metalness: 0.55, roughness: 0.4 });
    for (let i = 0; i < 11; i++) k.pbox('castle', -5.9 + i * 1.18, 6.02, sz, 0.13, 0.55, 0.13, i % 2 ? C.lacquer : C.goldLo, { roughness: 0.55 });
  }
  for (const sx of [-6.2, 6.2]) {
    k.pbox('castle', sx, 6.32, -0.2, 0.14, 0.14, 8.5, C.lacquer, { roughness: 0.55 });
    for (let i = 0; i < 8; i++) k.pbox('castle', sx, 6.02, -3.9 + i * 1.06, 0.13, 0.55, 0.13, i % 2 ? C.lacquer : C.goldLo, { roughness: 0.55 });
  }
  // atap 1
  k.jpRoofX('castle', 0, 8.98, -0.2, 10.6, 7.0, 2.25, { overhang: 1.0, steps: 7, finials: true, gable: true });

  // ---- Lantai 2 ----
  k.plankFloor('castle', 0, 10.55, -0.2, 9.0, 6.2, { thick: 0.18, color: C.woodLo });
  k.box('castle', 0, 12.02, -0.2, 7.6, 2.55, 5.0, C.plaster, { bevel: 0.045, roughness: 0.88 });
  for (const yy of [10.86, 13.24]) k.pbox('castle', 0, yy, 2.33, 7.75, 0.18, 0.13, C.woodLo);
  for (const px of [-3.65, -2.2, -0.75, 0.75, 2.2, 3.65]) k.pbox('castle', px, 12.05, 2.33, 0.26, 2.55, 0.14, C.woodLo);
  for (const px of [-2.95, -1.5, 1.5, 2.95]) addShoji(k, 'castle', px, 12.05, 2.37, 1.05, 1.35, { bars: 2 });
  for (const sz of [2.78, -3.18]) {
    k.pbox('castle', 0, 11.38, sz, 9.1, 0.13, 0.13, C.lacquer, { roughness: 0.55 });
    for (let i = 0; i < 9; i++) k.pbox('castle', -4.1 + i * 1.02, 11.12, sz, 0.12, 0.45, 0.12, i % 2 ? C.lacquer : C.goldLo, { roughness: 0.55 });
  }
  // atap 2
  k.jpRoofX('castle', 0, 13.28, -0.2, 7.4, 4.8, 1.95, { overhang: 0.85, steps: 6, finials: true, gable: true });
  k.cylBetween('castle', 0, 14.3, 2.17, 0, 14.3, 2.31, 0.46, 0.42, C.gold, { radialSegments: 16, metalness: 0.65, roughness: 0.32 });
  k.cylBetween('castle', 0, 14.3, 2.315, 0, 14.3, 2.37, 0.24, 0.22, C.lacquer, { radialSegments: 12, roughness: 0.5 });

  // ---- Lantai 3 (puncak) ----
  k.box('castle', 0, 15.15, -0.2, 4.4, 1.85, 3.2, C.plaster, { bevel: 0.04, roughness: 0.88 });
  for (const yy of [14.32, 16.0]) k.pbox('castle', 0, yy, 1.43, 4.55, 0.16, 0.12, C.woodLo);
  for (const px of [-1.95, -0.65, 0.65, 1.95]) k.pbox('castle', px, 15.15, 1.43, 0.22, 1.85, 0.13, C.woodLo);
  for (const px of [-1.3, 0, 1.3]) addShoji(k, 'castle', px, 15.15, 1.47, 0.85, 1.0, { bars: 2 });
  k.jpRoofX('castle', 0, 16.08, -0.2, 4.2, 3.0, 1.28, { overhang: 0.68, steps: 5, finials: true, gable: true });
  // hiasan puncak emas (shachihoko) besar
  for (const sx of [-1, 1]) {
    k.ell('castle', sx * 2.45, 17.58, -0.2, 0.22, 0.25, 0.22, C.goldHi, { radialSegs: 8, heightSegs: 5, metalness: 0.68, roughness: 0.3 });
    k.raw('castle', 'cone', { x0: sx * 2.45, y0: 17.66, z0: -0.2, x1: sx * 2.66, y1: 18.12, z1: -0.2, rBot: 0.16, rTop: 0.03, radialSegments: 6 }, C.goldHi, { metalness: 0.68, roughness: 0.3 });
  }

  // ---- Panji, lentera, bara di halaman depan ----
  for (const sx of [-1, 1]) {
    k.box('castle', sx * 6.9, 0.6, 5.6, 1.0, 1.2, 1.0, C.stoneLo, { bevel: 0.06, roughness: 0.94 });
    addBanner(k, 'banner', sx * 6.9, 1.05, 5.6, 7.1, 1.0, 2.95, C.crimson, { stripe: C.gold });
    // anglo bara di depan tangga
    k.box('castle', sx * 3.6, 0.45, 6.5, 0.7, 0.9, 0.7, C.ironLo, { bevel: 0.045, roughness: 0.72, metalness: 0.3 });
    k.flame('flame', sx * 3.6, 0.92, 6.5, 1.0);
  }
  addLanternString(k, 'lantern', -5.2, -2.9, 4.8, 5.95, 2);
  addLanternString(k, 'lantern', 2.9, 5.2, 4.8, 5.95, 2);

  const a = idleAsset(k, mkId('structure.command_hq'), 'structure.command_hq', 'Istana / Markas Utama', 'building', [
    { part: 'banner', axis: 'rotZ', amp: 0.055, freq: 0.75 },
    { part: 'flame', axis: 'rotX', amp: 0.09, freq: 1.9 },
    { part: 'lantern', axis: 'rotX', amp: 0.06, freq: 1.1 },
  ]);
  return fitAndGround(a, [18.4, 17.8, 14.4], { ground: true }) && a;
}

function buildDefenseTower(themeId: string): P {
  const k = new NobuKit();
  const mkId = (reg: string) => `${themeId}_${reg.replace(/\./g, '_')}`;

  // ---- Ishigaki ----
  k.ishigaki('tower', 0, 0, 0, 7.4, 7.4, 6.2, 6.2, 4.8, { rows: 4 });
  // tangga batu kecil di depan
  for (let i = 0; i < 4; i++) k.box('tower', 0, 0.22 + i * 0.36, 4.05 - i * 0.22, 2.2, 0.4, 0.46, i % 2 ? C.stone : C.stoneHi, { bevel: 0.03, roughness: 0.94 });
  // ---- Balai bawah ----
  k.box('tower', 0, 4.8 + 1.7, 0, 5.0, 3.4, 5.0, C.plaster, { bevel: 0.045, roughness: 0.88 });
  for (const yy of [5.08, 8.05]) k.pbox('tower', 0, yy, 2.52, 5.15, 0.18, 0.13, C.woodLo);
  for (const pp of [-2.35, -0.8, 0.8, 2.35]) for (const sz of [-2.52, 2.52]) k.pbox('tower', pp, 6.5, sz, 0.24, 3.4, 0.14, C.woodLo);
  for (const sx of [-2.52, 2.52]) for (const pp of [-1.2, 0.25, 1.7]) k.pbox('tower', sx, 6.5, pp, 0.14, 3.4, 0.24, C.woodLo);
  // pintu + jendela celah
  addShoji(k, 'tower', 0, 6.35, 2.56, 1.35, 2.0, { bars: 2 });
  for (const sx of [-1, 1]) {
    k.pbox('tower', sx * 1.75, 7.0, 2.56, 0.38, 0.95, 0.08, C.ink, { roughness: 0.9 });
    k.pbox('tower', sx * 2.54, 7.0, 0.8, 0.08, 0.95, 0.38, C.ink, { roughness: 0.9 });
  }
  k.box('tower', 0, 4.85, 0, 5.3, 0.3, 5.3, C.woodLo, { bevel: 0.04, roughness: 0.84 });

  // ---- Dek pengawas + pagar ----
  k.plankFloor('tower', 0, 8.28, 0, 6.4, 6.4, { thick: 0.18, color: C.wood, alongZ: true });
  for (const sz of [-3.12, 3.12]) {
    k.pbox('tower', 0, 8.98, sz, 6.5, 0.14, 0.14, C.lacquer, { roughness: 0.55 });
    k.pbox('tower', 0, 8.62, sz, 6.5, 0.1, 0.1, C.gold, { metalness: 0.55, roughness: 0.4 });
    for (let i = 0; i < 7; i++) k.pbox('tower', -2.95 + i * 0.98, 8.66, sz, 0.12, 0.55, 0.12, i % 2 ? C.lacquer : C.goldLo, { roughness: 0.55 });
  }
  for (const sx of [-3.12, 3.12]) {
    k.pbox('tower', sx, 8.98, 0, 0.14, 0.14, 6.5, C.lacquer, { roughness: 0.55 });
    for (let i = 0; i < 7; i++) k.pbox('tower', sx, 8.66, -2.95 + i * 0.98, 0.12, 0.55, 0.12, i % 2 ? C.lacquer : C.goldLo, { roughness: 0.55 });
  }

  // ---- Paviliun pengawas atas (atap terbuka) ----
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.timber('pavilion', sx * 1.95, 9.95, sz * 1.95, 0.24, 2.7, 0.24, C.woodLo);
    k.pbox('pavilion', sx * 1.95, 9.4, sz * 1.95, 0.34, 0.18, 0.34, C.goldLo, { metalness: 0.5, roughness: 0.45 });
  }
  // dinding rendah setengah tinggi
  for (const sz of [-1.98, 1.98]) k.box('pavilion', 0, 9.05, sz, 3.7, 1.1, 0.12, C.plaster, { bevel: 0.025, roughness: 0.88 });
  for (const sx of [-1.98, 1.98]) k.box('pavilion', sx, 9.05, 0, 0.12, 1.1, 3.7, C.plaster, { bevel: 0.025, roughness: 0.88 });
  // taiko pengawas
  k.cylBetween('pavilion', 0, 9.9, 0.95, 0, 9.9, 1.35, 0.62, 0.62, C.wood, { radialSegments: 14, roughness: 0.76 });
  for (const zz of [0.93, 1.37]) k.cylBetween('pavilion', 0, 9.9, zz - 0.02, 0, 9.9, zz + 0.02, 0.66, 0.66, C.paper, { radialSegments: 14, roughness: 0.85 });
  for (const sx of [-1, 1]) k.tube('pavilion', [[sx * 0.55, 9.9, 1.15, 0.04], [sx * 0.9, 10.5, 0.8, 0.04], [sx * 1.9, 10.7, 0.2, 0.04]], C.woodLo, { radialSegments: 5, roughness: 0.82 });
  // gong emas & tali lonceng
  k.cylBetween('pavilion', 0, 10.7, -1.25, 0, 10.7, -1.1, 0.56, 0.52, C.goldLo, { radialSegments: 14, metalness: 0.62, roughness: 0.38 });
  k.cylBetween('pavilion', 0, 10.7, -1.095, 0, 10.7, -1.03, 0.3, 0.28, C.goldHi, { radialSegments: 12, metalness: 0.65, roughness: 0.32 });
  k.cylBetween('pavilion', 0, 11.35, -1.15, 0, 10.68, -1.15, 0.035, 0.035, C.lacquer, { radialSegments: 5 });

  // ---- Atap utama + spire emas ----
  k.jpRoofX('tower', 0, 11.3, 0, 5.0, 5.0, 2.4, { overhang: 1.0, steps: 6, finials: true, gable: true });
  k.cyl('tower', 0, 14.0, 0, 0.17, 0.08, 1.6, C.goldLo, { radialSegments: 8, metalness: 0.65, roughness: 0.34 });
  for (const yy of [14.35, 14.85, 15.3]) k.cylBetween('tower', 0, yy, 0, 0, yy + 0.08, 0, 0.25, 0.25, C.goldHi, { radialSegments: 10, metalness: 0.65, roughness: 0.32 });
  k.ell('tower', 0, 15.74, 0, 0.24, 0.26, 0.24, C.goldHi, { radialSegs: 8, heightSegs: 5, metalness: 0.68, roughness: 0.3 });
  k.raw('tower', 'cone', { x0: 0, y0: 15.86, z0: 0, x1: 0, y1: 16.28, z1: 0, rBot: 0.16, rTop: 0.03, radialSegments: 6 }, C.goldHi, { metalness: 0.68, roughness: 0.3 });

  // ---- Tangga kayu di muka + tambang ----
  for (const sx of [-1, 1]) k.tube('tower', [[sx * 0.52, 0.25, 4.1, 0.05], [sx * 0.52, 4.2, 3.45, 0.05], [sx * 0.52, 8.2, 2.85, 0.05]], C.wood, { radialSegments: 6, roughness: 0.82 });
  for (let i = 0; i < 13; i++) {
    const t = i / 12;
    const yy = 0.45 + t * 7.5;
    const zz = 4.06 - t * 1.14;
    k.cylBetween('tower', -0.56, yy, zz, 0.56, yy, zz, 0.045, 0.045, C.woodHi, { radialSegments: 6, roughness: 0.82 });
  }

  // ---- Panji, bara, lentera ----
  for (const sx of [-1, 1]) {
    addBanner(k, 'banner', sx * 2.7, 3.2, 2.9, 4.3, 0.75, 1.85, C.crimson, { stripe: C.gold });
    k.box('tower', sx * 2.7, 3.72, 2.6, 0.5, 0.85, 0.5, C.woodLo, { bevel: 0.04, roughness: 0.84 });
  }
  // anglo bara di dek
  k.box('fireBowl', 2.55, 8.95, 2.35, 0.55, 0.35, 0.55, C.ironLo, { bevel: 0.04, roughness: 0.7, metalness: 0.35 });
  k.flame('flame', 2.55, 9.14, 2.35, 0.82);
  k.lantern('lantern', -2.55, 8.56, 2.38, 0.9);

  const a = idleAsset(k, mkId('structure.defense_tower'), 'structure.defense_tower', 'Menara Pengawas', 'building', [
    { part: 'banner', axis: 'rotZ', amp: 0.06, freq: 0.8 },
    { part: 'flame', axis: 'rotX', amp: 0.1, freq: 2.0 },
    { part: 'lantern', axis: 'rotX', amp: 0.07, freq: 1.15 },
  ]);
  return fitAndGround(a, [10.0, 16.0, 10.0], { ground: true }) && a;
}

function buildBarracks(themeId: string): P {
  const k = new NobuKit();
  const mkId = (reg: string) => `${themeId}_${reg.replace(/\./g, '_')}`;

  // ---- Balai barak utama ----
  k.box('barracks', -1.8, 0.3, -0.8, 8.0, 0.6, 5.4, C.stone, { bevel: 0.05, roughness: 0.94 });
  k.box('barracks', -1.8, 2.35, -0.8, 7.8, 3.5, 5.2, C.plaster, { bevel: 0.045, roughness: 0.88 });
  // wainscot kayu bawah
  k.pbox('barracks', -1.8, 1.25, -0.8, 7.85, 1.3, 5.26, C.wood, { roughness: 0.84 });
  for (const yy of [1.9, 3.6]) k.pbox('barracks', -1.8, yy, 1.82, 7.95, 0.2, 0.14, C.woodLo);
  for (const px of [-5.55, -3.65, -1.8, 0.05, 1.95]) k.pbox('barracks', px, 2.5, 1.82, 0.28, 3.5, 0.15, C.woodLo);
  // pintu masuk ganda + jendela shoji
  addShoji(k, 'barracks', -1.8, 2.15, 1.86, 1.6, 2.55, { bars: 2 });
  for (const px of [-4.4, -3.0, 0.8]) addShoji(k, 'barracks', px, 2.72, 1.86, 1.15, 1.35, { bars: 3 });
  // noren indigo di atas pintu
  for (let i = 0; i < 3; i++) k.pbox('barracks', -2.35 + i * 0.55, 3.4, 1.95, 0.5, 0.55, 0.045, i % 2 ? C.indigo : C.indigoLo, { roughness: 0.85 });
  k.pbox('barracks', -1.8, 3.56, 2.0, 1.7, 0.09, 0.055, C.woodLo, { roughness: 0.82 });
  k.ell('barracks', -1.8, 3.4, 1.985, 0.16, 0.16, 0.03, C.paper, { radialSegs: 10, heightSegs: 5, roughness: 0.8 });
  // beranda (engawa)
  k.plankFloor('barracks', -1.8, 0.78, 2.35, 7.7, 1.1, { thick: 0.16, color: C.wood, alongZ: false });
  for (const px of [-5.3, -1.8, 1.7]) k.timber('barracks', px, 1.95, 2.78, 0.18, 2.35, 0.18, C.woodLo);
  k.box('barracks', -1.8, 3.16, 2.78, 7.8, 0.15, 0.2, C.woodLo, { bevel: 0.03, roughness: 0.84 });
  // atap balai
  k.jpRoofX('barracks', -1.8, 4.15, -0.8, 7.6, 5.2, 2.2, { overhang: 0.85, steps: 6, finials: true, gable: true });

  // ---- Menara sudut kiri (penjaga barak) ----
  const tx = -4.9, tz = -2.5;
  k.box('towerPart', tx, 4.0 + 1.75, tz, 2.2, 3.5, 2.2, C.plaster, { bevel: 0.04, roughness: 0.88 });
  for (const yy of [4.3, 7.55]) k.pbox('towerPart', tx, yy, tz + 1.12, 2.3, 0.16, 0.11, C.woodLo);
  for (const px of [-0.85, 0, 0.85]) k.pbox('towerPart', tx + px, 5.95, tz + 1.12, 0.18, 3.5, 0.12, C.woodLo);
  addShoji(k, 'towerPart', tx, 6.0, tz + 1.16, 0.75, 1.15, { bars: 2 });
  k.jpRoofX('towerPart', tx, 7.65, tz, 2.0, 2.0, 1.05, { overhang: 0.45, steps: 4, finials: true, gable: true });
  k.cyl('towerPart', tx, 9.2, tz, 0.07, 0.035, 0.5, C.goldLo, { radialSegments: 7, metalness: 0.65 });
  k.ell('towerPart', tx, 9.74, tz, 0.12, 0.12, 0.12, C.goldHi, { radialSegs: 7, heightSegs: 4, metalness: 0.65 });

  // ---- Halaman latihan di sisi +X ----
  k.box('yard', 4.3, 0.05, 0.6, 4.0, 0.1, 7.2, C.woodPale, { bevel: 0.03, roughness: 0.95 });
  // rak senjata: yari & katana
  for (const px of [3.0, 5.6]) k.timber('yard', px, 0.9, -2.35, 0.16, 1.7, 0.16, C.woodLo);
  k.timber('yard', 4.3, 1.55, -2.35, 2.8, 0.15, 0.18, C.woodLo);
  k.timber('yard', 4.3, 0.55, -2.35, 2.8, 0.13, 0.18, C.woodLo);
  for (let i = 0; i < 4; i++) {
    const px = 3.3 + i * 0.62;
    k.cylBetween('yard', px, 0.2, -2.3, px, 2.55, -2.3, 0.036, 0.032, C.wood, { radialSegments: 6 });
    k.raw('yard', 'cone', { x0: px, y0: 2.55, z0: -2.3, x1: px, y1: 2.95, z1: -2.3, rBot: 0.062, rTop: 0.014, radialSegments: 4 }, C.steelHi, { metalness: 0.86, roughness: 0.22 });
    k.box('yard', px, 2.52, -2.3, 0.18, 0.07, 0.09, C.lacquer, { bevel: 0.02 });
  }
  for (let i = 0; i < 2; i++) {
    k.cylBetween('yard', 4.0 + i * 0.6, 1.12, -2.2, 4.6 + i * 0.6, 1.45, -2.2, 0.03, 0.025, C.lacquerLo, { radialSegments: 5 });
    k.box('yard', 4.0 + i * 0.6, 1.1, -2.2, 0.55, 0.07, 0.06, C.steel, { bevel: 0.015, rot: [0, 0, 0.55], metalness: 0.86, roughness: 0.22 });
  }
  // boneka latihan jerami
  k.timber('yard', 4.9, 1.0, 1.3, 0.2, 2.0, 0.2, C.woodLo);
  k.timber('yard', 4.9, 1.6, 1.3, 1.5, 0.16, 0.16, C.wood);
  k.ell('yard', 4.9, 1.65, 1.3, 0.48, 0.52, 0.4, C.thatch, { radialSegs: 9, heightSegs: 6, roughness: 0.92 });
  k.ell('yard', 4.9, 2.15, 1.3, 0.28, 0.3, 0.28, C.plaster, { radialSegs: 8, heightSegs: 5, roughness: 0.86 });
  k.jingasa('yard', 4.9, 2.38, 1.3, 0.78, C.ironLo);
  k.cylBetween('yard', 4.9, 1.65, 1.68, 4.9, 1.65, 1.88, 0.42, 0.42, C.lacquer, { radialSegments: 12, roughness: 0.55 });
  k.cylBetween('yard', 4.9, 1.65, 1.86, 4.9, 1.65, 1.95, 0.18, 0.16, C.gold, { radialSegments: 10, metalness: 0.62 });
  // papan sasaran panah
  k.timber('yard', 5.55, 1.3, 3.05, 0.16, 2.6, 0.16, C.woodLo);
  k.cylBetween('yard', 5.55, 1.95, 3.12, 5.55, 1.95, 3.26, 0.62, 0.62, C.thatch, { radialSegments: 14, roughness: 0.9 });
  k.cylBetween('yard', 5.55, 1.95, 3.265, 5.55, 1.95, 3.3, 0.38, 0.36, C.lacquer, { radialSegments: 14, roughness: 0.7 });
  k.cylBetween('yard', 5.55, 1.95, 3.305, 5.55, 1.95, 3.32, 0.16, 0.15, C.paper, { radialSegments: 12, roughness: 0.8 });
  // peti & tong di sudut halaman
  addCrate(k, 'yard', 3.25, 0.1, 3.2, 0.72);
  addCrate(k, 'yard', 3.25, 0.82, 3.2, 0.5, C.woodHi);
  addBarrel(k, 'yard', 5.65, 0.1, -0.1, 0.34, 0.82);
  // asap dapur dari cerobong kecil
  k.timber('smokeStack', 1.55, 5.3, -2.3, 0.52, 1.8, 0.52, C.stoneLo);
  k.box('smokeStack', 1.55, 6.25, -2.3, 0.7, 0.16, 0.7, C.stone, { bevel: 0.03, roughness: 0.94 });
  for (let i = 0; i < 4; i++) {
    const t = i / 3;
    k.ell('smoke', 1.55 + Math.sin(i * 1.7) * 0.14, 6.55 + i * 0.35, -2.3 - i * 0.08, 0.22 + t * 0.2, 0.18 + t * 0.16, 0.22 + t * 0.2, i === 0 ? C.white : C.smoke, { radialSegs: 8, heightSegs: 5, opacity: 0.62 - t * 0.16, roughness: 0.95, metalness: 0 });
  }
  // panji & lentera
  addBanner(k, 'banner', 0.95, 0.65, 3.05, 4.6, 0.85, 1.95, C.crimson, { stripe: C.gold });
  addBanner(k, 'banner', 5.95, 0.1, 3.6, 5.2, 0.8, 2.15, C.indigo, { stripe: C.paper });
  k.lantern('lantern', -0.45, 2.65, 2.35, 0.95);

  const a = idleAsset(k, mkId('structure.barracks'), 'structure.barracks', 'Barak Pasukan', 'building', [
    { part: 'banner', axis: 'rotZ', amp: 0.055, freq: 0.82 },
    { part: 'smoke', axis: 'rotY', amp: 0.08, freq: 0.9 },
    { part: 'lantern', axis: 'rotX', amp: 0.07, freq: 1.1 },
  ]);
  return fitAndGround(a, [12.6, 9.6, 8.8], { ground: true }) && a;
}

function buildQuarters(themeId: string): P {
  const k = new NobuKit();
  const mkId = (reg: string) => `${themeId}_${reg.replace(/\./g, '_')}`;

  // ---- Fondasi batu & rumah minka ----
  k.ishigaki('house', 0, 0, -0.4, 6.2, 5.2, 5.8, 4.8, 0.72, { rows: 2 });
  k.box('house', 0, 1.75, -0.4, 5.76, 1.9, 4.56, C.wood, { bevel: 0.04, roughness: 0.84 });
  k.box('house', 0, 3.08, -0.4, 5.76, 0.9, 4.56, C.plaster, { bevel: 0.04, roughness: 0.88 });
  for (const yy of [0.86, 2.66, 3.5]) k.pbox('house', 0, yy, 1.9, 5.9, 0.17, 0.12, C.woodLo);
  for (const px of [-2.85, -1.45, 0, 1.45, 2.85]) k.pbox('house', px, 2.15, 1.9, 0.24, 2.7, 0.14, C.woodLo);
  for (const sx of [-2.86, 2.86]) for (const pz of [-2.6, -0.7, 1.2]) k.pbox('house', sx, 2.15, -0.4 + pz, 0.14, 2.7, 0.24, C.woodLo);
  // pintu geser shoji & jendela depan
  addShoji(k, 'house', -0.72, 2.02, 1.94, 1.32, 2.08, { bars: 2 });
  addShoji(k, 'house', 0.72, 2.02, 1.94, 1.32, 2.08, { bars: 2 });
  addShoji(k, 'house', -2.12, 2.28, 1.94, 0.95, 1.15, { bars: 3 });
  addShoji(k, 'house', 2.12, 2.28, 1.94, 0.95, 1.15, { bars: 3 });
  // noren indigo di pintu
  for (let i = 0; i < 3; i++) k.pbox('house', -0.72 + i * 0.48, 3.36, 2.02, 0.44, 0.52, 0.04, i % 2 ? C.indigo : C.indigoLo, { roughness: 0.86 });
  k.pbox('house', 0, 3.5, 2.06, 1.46, 0.08, 0.05, C.woodLo);
  // engawa (beranda kayu) + atap kecil
  k.plankFloor('house', 0, 0.78, 2.42, 6.3, 1.05, { thick: 0.16, color: C.wood });
  for (const px of [-2.95, 0, 2.95]) k.timber('house', px, 2.05, 2.86, 0.16, 2.55, 0.16, C.woodLo);
  k.box('awning', 0, 3.43, 2.55, 6.5, 0.1, 1.3, C.roofHi, { bevel: 0.025, rot: [-0.22, 0, 0], roughness: 0.68, metalness: 0.2 });
  for (let i = 0; i < 9; i++) k.pbox('awning', -3.1 + i * 0.78, 3.48, 2.55, 0.08, 0.06, 1.3, C.roofLo, { rot: [-0.22, 0, 0] });

  // ---- Atap jerami besar ----
  k.jpRoofX('house', 0, 3.54, -0.4, 5.6, 4.6, 2.9, { overhang: 1.0, steps: 8, finials: false, gable: false, ridge: true, color: C.thatch, cap: C.thatchLo });
  // balok punggung atap + ikatan jerami
  k.cylBetween('house', -3.7, 6.58, -0.4, 3.7, 6.58, -0.4, 0.13, 0.13, C.woodLo, { radialSegments: 7, roughness: 0.86 });
  for (const px of [-3.3, -1.65, 0, 1.65, 3.3]) k.pbox('house', px, 6.56, -0.4, 0.2, 0.4, 0.42, C.thatchLo, { roughness: 0.92 });
  // jendela atap (dormer kecil) + asap
  k.box('smokeStack', 1.15, 6.25, -0.8, 1.0, 0.7, 1.0, C.woodLo, { bevel: 0.035, roughness: 0.84 });
  k.jpRoofX('smokeStack', 1.15, 6.6, -0.8, 0.9, 0.9, 0.42, { overhang: 0.24, steps: 3, finials: false, gable: false, color: C.roof, cap: C.roofLo });
  for (let i = 0; i < 4; i++) {
    const t = i / 3;
    k.ell('smoke', 1.15 + Math.sin(i * 1.8) * 0.12, 7.15 + i * 0.28, -0.8 - i * 0.06, 0.19 + t * 0.17, 0.16 + t * 0.14, 0.19 + t * 0.17, i === 0 ? C.white : C.smoke, { radialSegs: 8, heightSegs: 5, opacity: 0.58 - t * 0.14, roughness: 0.95, metalness: 0 });
  }

  // ---- Gudang kecil samping + barang rumah tangga ----
  for (const pz of [-2.1, 0.4]) k.timber('shed', 3.65, 1.45, pz, 0.16, 2.7, 0.16, C.woodLo);
  k.box('shed', 3.65, 2.82, -0.85, 1.55, 0.11, 3.3, C.thatch, { bevel: 0.025, rot: [0, 0, -0.28], roughness: 0.92 });
  addCrate(k, 'shed', 3.6, 0.08, -1.7, 0.66);
  addBarrel(k, 'shed', 3.6, 0.08, -0.7, 0.3, 0.72);
  // tumpukan kayu bakar di kiri
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4 - r; c++) {
    k.cylBetween('house', -3.55, 0.1 + r * 0.24, -1.75 + c * 0.3, -3.0, 0.1 + r * 0.24, -1.75 + c * 0.3, 0.13, 0.13, r % 2 ? C.wood : C.woodHi, { radialSegments: 7, roughness: 0.86 });
  }
  for (const pz of [-2.0, -1.05]) k.timber('house', -3.3, 0.65, pz, 0.14, 1.3, 0.14, C.woodLo);
  // rak jemur kesemek (hooshigaki)
  for (const px of [-4.0, -2.8]) k.timber('rack', px, 0.85, 0.9, 0.1, 1.7, 0.1, C.woodLo);
  k.timber('rack', -3.4, 1.58, 0.9, 1.45, 0.1, 0.12, C.woodLo);
  for (let i = 0; i < 6; i++) {
    const px = -3.95 + i * 0.22;
    k.cylBetween('rack', px, 1.5, 0.9, px, 1.32, 0.9, 0.022, 0.022, C.paper, { radialSegments: 4 });
    k.ell('rack', px, 1.26, 0.9, 0.085, 0.095, 0.085, C.mapleHi, { radialSegs: 7, heightSegs: 4, roughness: 0.7 });
  }
  // sumur/tong air & periuk
  addBarrel(k, 'house', 2.35, 0.08, 2.25, 0.36, 0.72, C.woodLo);
  k.cyl('house', 2.35, 0.8, 2.25, 0.24, 0.26, 0.36, C.lacquerLo, { radialSegments: 9, roughness: 0.8 });
  k.ell('house', 1.55, 0.26, 3.1, 0.26, 0.3, 0.26, C.lacquerLo, { radialSegs: 8, heightSegs: 5, roughness: 0.72 });

  // ---- Pagar bambu halaman depan & samping ----
  for (const sx of [-1, 1]) {
    // pagar depan dengan celah gerbang di tengah
    for (let i = 0; i < 6; i++) {
      const px = sx * (1.15 + i * 0.52);
      k.cylBetween('fence', px, 0.05, 4.05, px, 1.25, 4.05, 0.045, 0.04, i % 2 ? C.bamboo : C.bambooHi, { radialSegments: 6, roughness: 0.82 });
    }
    for (const yy of [0.45, 0.98]) k.cylBetween('fence', sx * 1.05, yy, 4.07, sx * 4.25, yy, 4.07, 0.04, 0.04, C.bambooLo, { radialSegments: 6 });
    // pagar samping
    for (let i = 0; i < 6; i++) {
      const pz = -3.3 + i * 0.62;
      k.cylBetween('fence', sx * 4.28, 0.05, pz, sx * 4.28, 1.15, pz, 0.04, 0.038, i % 2 ? C.bamboo : C.bambooHi, { radialSegments: 6, roughness: 0.82 });
    }
    for (const yy of [0.4, 0.9]) k.cylBetween('fence', sx * 4.3, yy, -3.4, sx * 4.3, yy, 0.35, 0.038, 0.038, C.bambooLo, { radialSegments: 6 });
  }
  // gerbang bambu terbuka + batu pijakan
  for (const sx of [-1, 1]) k.cylBetween('fence', sx * 0.72, 0.05, 4.05, sx * 0.72, 1.55, 4.05, 0.06, 0.05, C.bambooLo, { radialSegments: 6 });
  k.cylBetween('fence', -0.85, 1.46, 4.05, 0.85, 1.46, 4.05, 0.055, 0.055, C.bamboo, { radialSegments: 6 });
  for (const [px, pz, s] of [[-0.35, 3.52, 0.42], [0.28, 3.25, 0.34], [-0.1, 2.98, 0.3]] as Array<[number, number, number]>) {
    k.ell('fence', px, 0.12, pz, s, 0.15, s * 0.8, C.stoneHi, { radialSegs: 8, heightSegs: 4, roughness: 0.94 });
  }
  // lentera kertas gantung
  k.timber('lanternPost', -2.95, 1.55, 2.86, 0.16, 2.0, 0.16, C.woodLo);
  k.box('lanternPost', -2.6, 2.56, 2.86, 0.75, 0.12, 0.16, C.woodLo, { bevel: 0.025, roughness: 0.84 });
  k.lantern('lantern', -2.3, 2.0, 2.86, 0.9);

  const a = idleAsset(k, mkId('structure.quarters'), 'structure.quarters', 'Gubuk / Rumah', 'building', [
    { part: 'smoke', axis: 'rotY', amp: 0.09, freq: 0.85 },
    { part: 'lantern', axis: 'rotX', amp: 0.075, freq: 1.1 },
  ]);
  return fitAndGround(a, [9.2, 7.6, 8.4], { ground: true }) && a;
}

function buildSupplyDepot(themeId: string): P {
  const k = new NobuKit();
  const mkId = (reg: string) => `${themeId}_${reg.replace(/\./g, '_')}`;

  // ---- Kura (gudang tahan api) ----
  k.ishigaki('depot', -1.4, 0, -0.6, 6.2, 5.2, 5.8, 4.8, 1.3, { rows: 2 });
  k.box('depot', -1.4, 3.55, -0.6, 5.68, 4.55, 4.68, C.plaster, { bevel: 0.045, roughness: 0.88 });
  // namako-kabe: wainscot gelap dengan garis diagonal putih
  k.pbox('depot', -1.4, 2.08, 1.76, 5.72, 1.5, 0.1, C.roofLo, { roughness: 0.82 });
  k.pbox('depot', -1.4, 2.08, -2.96, 5.72, 1.5, 0.1, C.roofLo, { roughness: 0.82 });
  for (const sx of [-4.26, 1.46]) k.pbox('depot', sx, 2.08, -0.6, 0.1, 1.5, 4.72, C.roofLo, { roughness: 0.82 });
  for (let i = 0; i < 11; i++) {
    const px = -4.15 + i * 0.52;
    k.pbox('depot', px, 2.08, 1.815, 0.07, 1.75, 0.035, C.plasterLo, { rot: [0, 0, 0.78] });
    k.pbox('depot', px, 2.08, -3.015, 0.07, 1.75, 0.035, C.plasterLo, { rot: [0, 0, -0.78] });
  }
  for (let i = 0; i < 8; i++) {
    const pz = -2.8 + i * 0.52;
    for (const sx of [-4.315, 1.515]) k.pbox('depot', sx, 2.08, pz, 0.035, 1.75, 0.07, C.plasterLo, { rot: [0.78, 0, 0] });
  }
  // balok kayu & pintu tebal
  for (const yy of [1.42, 2.9, 5.72]) k.pbox('depot', -1.4, yy, 1.79, 5.82, 0.17, 0.12, C.woodLo);
  k.box('depot', -1.4, 2.6, 1.84, 1.55, 2.3, 0.16, C.plaster, { bevel: 0.035, roughness: 0.86 });
  k.box('depot', -1.4, 2.6, 1.91, 1.36, 2.12, 0.08, C.ironLo, { bevel: 0.03, roughness: 0.55, metalness: 0.45 });
  for (const sx of [-1, 1]) for (let r = 0; r < 3; r++) k.box('depot', -1.4 + sx * 0.34, 1.9 + r * 0.68, 1.97, 0.55, 0.12, 0.05, C.iron, { bevel: 0.02, metalness: 0.55, roughness: 0.44 });
  k.cylBetween('depot', -1.4, 3.02, 1.98, -1.4, 3.02, 2.07, 0.23, 0.21, C.gold, { radialSegments: 12, metalness: 0.64 });
  k.cylBetween('depot', -1.4, 3.02, 2.075, -1.4, 3.02, 2.11, 0.11, 0.1, C.lacquer, { radialSegments: 10 });
  // jendela kecil berdinding tebal + teralis
  for (const px of [-3.4, 0.6]) {
    for (const yy of [3.55, 4.7]) {
      k.box('depot', px, yy, 1.78, 0.95, 0.8, 0.14, C.woodLo, { bevel: 0.03, roughness: 0.84 });
      k.pbox('depot', px, yy, 1.86, 0.65, 0.52, 0.05, C.ink, { roughness: 0.9 });
      for (const dx of [-0.2, 0.2]) k.pbox('depot', px + dx, yy, 1.89, 0.05, 0.58, 0.04, C.iron, { metalness: 0.5 });
      k.pbox('depot', px, yy, 1.89, 0.72, 0.055, 0.04, C.woodLo);
    }
  }
  // atap utama
  k.jpRoofX('depot', -1.4, 5.82, -0.6, 5.55, 4.6, 2.5, { overhang: 0.92, steps: 6, finials: true, gable: true });
  // dormer atap (chidori-hafu) dengan mon emas
  k.box('depot', -1.4, 8.45, 1.25, 2.5, 1.0, 1.5, C.plaster, { bevel: 0.04, roughness: 0.88 });
  k.jpRoofX('depot', -1.4, 8.95, 1.25, 2.35, 1.4, 0.8, { overhang: 0.38, steps: 4, finials: false, gable: true });
  k.cylBetween('depot', -1.4, 8.85, 2.02, -1.4, 8.85, 2.13, 0.3, 0.28, C.gold, { radialSegments: 14, metalness: 0.64, roughness: 0.34 });
  k.cylBetween('depot', -1.4, 8.85, 2.135, -1.4, 8.85, 2.17, 0.14, 0.13, C.lacquer, { radialSegments: 10 });

  // ---- Shed logistik di sisi +X ----
  for (const pz of [-2.2, -0.4, 1.4]) for (const px of [2.05, 4.25]) k.timber('shed', px, 2.15, pz, 0.16, 4.3, 0.16, C.woodLo);
  k.box('shed', 3.15, 4.46, -0.4, 2.7, 0.14, 4.25, C.roof, { bevel: 0.03, rot: [0, 0, -0.16], roughness: 0.7, metalness: 0.18 });
  for (let i = 0; i < 6; i++) k.pbox('shed', 2.0 + i * 0.46, 4.56, -0.4, 0.07, 0.08, 4.2, C.roofLo, { rot: [0, 0, -0.16] });
  // tumpukan bale beras, tong sake, peti
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4 - r; c++) addBale(k, 'shed', 2.45 + c * 0.68 + r * 0.14, 0.45 + r * 0.58, -2.6, 0.62, 0.52, 0.55);
  addBarrel(k, 'shed', 2.65, 0.08, -0.55, 0.37, 0.8, C.wood);
  addBarrel(k, 'shed', 3.45, 0.08, -0.55, 0.37, 0.8, C.woodHi);
  addBarrel(k, 'shed', 3.05, 0.88, -0.55, 0.33, 0.72, C.wood);
  addCrate(k, 'shed', 2.65, 0.08, 0.95, 0.72, C.wood);
  addCrate(k, 'shed', 3.42, 0.08, 0.95, 0.56, C.woodHi);
  addCrate(k, 'shed', 2.72, 0.8, 0.98, 0.48, C.wood);
  addBale(k, 'shed', 3.85, 0.08, 0.92, 0.64, 0.48, 0.55);

  // ---- Halaman depan: barang & panji ----
  addBale(k, 'yard', -3.4, 0.08, 2.65, 0.95, 0.56, 0.68);
  addBale(k, 'yard', -2.38, 0.08, 2.72, 0.95, 0.56, 0.68);
  addBale(k, 'yard', -2.9, 0.64, 2.68, 0.86, 0.5, 0.62);
  addBarrel(k, 'yard', -0.3, 0.08, 2.75, 0.35, 0.8);
  addCrate(k, 'yard', 0.65, 0.08, 2.65, 0.75, C.woodHi);
  addCrate(k, 'yard', 0.68, 0.83, 2.68, 0.48, C.wood);
  addBanner(k, 'banner', -4.2, 0.1, 2.35, 5.0, 0.85, 2.25, C.crimson, { stripe: C.gold });
  addBanner(k, 'banner', 0.25, 0.1, 2.25, 4.85, 0.82, 2.15, C.indigo, { stripe: C.paper });
  k.lantern('lantern', -0.2, 2.2, 1.95, 0.95);

  const a = idleAsset(k, mkId('structure.supply_depot'), 'structure.supply_depot', 'Gudang Perbekalan', 'building', [
    { part: 'banner', axis: 'rotZ', amp: 0.055, freq: 0.8 },
    { part: 'lantern', axis: 'rotX', amp: 0.07, freq: 1.1 },
  ]);
  return fitAndGround(a, [9.6, 10.2, 9.6], { ground: true }) && a;
}

function buildWorkshop(themeId: string): P {
  const k = new NobuKit();
  const mkId = (reg: string) => `${themeId}_${reg.replace(/\./g, '_')}`;

  // ---- Balai bengkel (muka depan terbuka) ----
  k.box('forge', -1.2, 0.2, -0.6, 6.3, 0.4, 5.1, C.stone, { bevel: 0.045, roughness: 0.94 });
  k.plankFloor('forge', -1.2, 0.46, -0.6, 6.0, 4.8, { thick: 0.14, color: C.woodLo });
  // dinding belakang & samping
  k.box('forge', -1.2, 2.15, -2.94, 5.95, 3.4, 0.24, C.wood, { bevel: 0.035, roughness: 0.84 });
  k.box('forge', -1.2, 3.55, -2.94, 5.95, 0.75, 0.26, C.plaster, { bevel: 0.035, roughness: 0.88 });
  for (const sx of [-4.22, 1.82]) {
    k.box('forge', sx, 1.9, -0.6, 0.22, 2.95, 4.6, C.wood, { bevel: 0.035, roughness: 0.84 });
    k.box('forge', sx, 3.55, -0.6, 0.24, 0.7, 4.6, C.plaster, { bevel: 0.035, roughness: 0.88 });
  }
  for (const px of [-4.22, -2.1, 0, 1.82]) k.pbox('forge', px, 2.25, 1.74, 0.24, 3.65, 0.24, C.woodLo);
  k.box('forge', -1.2, 4.12, 1.74, 6.2, 0.28, 0.32, C.woodLo, { bevel: 0.035, roughness: 0.84 });
  k.box('forge', -1.2, 2.86, 1.74, 6.2, 0.2, 0.26, C.woodLo, { bevel: 0.03, roughness: 0.84 });
  // interior gelap + rak alat di dinding belakang
  k.pbox('forge', -1.2, 2.8, -2.78, 4.8, 2.0, 0.08, C.ink, { roughness: 0.92 });
  for (let i = 0; i < 4; i++) {
    const px = -3.0 + i * 0.85;
    k.pbox('forge', px, 2.2, -2.66, 0.12, 1.1, 0.06, C.steel, { metalness: 0.75, roughness: 0.35 });
    k.pbox('forge', px, 2.78, -2.65, 0.32, 0.08, 0.07, C.lacquerLo);
  }
  k.box('forge', -1.2, 2.95, -2.58, 4.9, 0.14, 0.28, C.wood, { bevel: 0.025, roughness: 0.84 });
  // atap bengkel
  k.jpRoofX('forge', -1.2, 4.4, -0.6, 6.0, 5.0, 2.5, { overhang: 0.85, steps: 6, finials: true, gable: true });

  // ---- Tungku tempa + bara + api ----
  k.box('forge', -1.15, 0.88, 0.55, 2.2, 0.86, 1.55, C.stoneLo, { bevel: 0.045, roughness: 0.94 });
  k.box('forge', -1.15, 1.34, 0.55, 1.75, 0.2, 1.15, C.ink, { bevel: 0.03, roughness: 0.9 });
  for (let i = 0; i < 7; i++) {
    const px = -1.65 + (i % 4) * 0.32, pz = 0.25 + (i % 3) * 0.28;
    k.ell('forge', px, 1.48, pz, 0.13, 0.1, 0.13, i % 2 ? C.fire : C.fireHi, { radialSegs: 6, heightSegs: 4, emissive: true, emissiveIntensity: 1.8, roughness: 0.7 });
  }
  k.flame('flame', -1.2, 1.42, 0.55, 1.25);
  // palu & penjepit di dekat tungku
  k.timber('forge', -2.75, 0.95, 0.85, 0.16, 1.0, 0.16, C.woodLo);
  k.box('forge', -2.42, 1.42, 0.85, 0.72, 0.28, 0.34, C.iron, { bevel: 0.03, roughness: 0.5, metalness: 0.55 });
  k.box('forge', -2.75, 1.46, 0.85, 0.36, 0.4, 0.26, C.ironLo, { bevel: 0.025, roughness: 0.5, metalness: 0.5 });

  // ---- Cerobong batu tinggi + asap ----
  k.box('smokeStack', 0.95, 2.2, -2.25, 1.55, 2.2, 1.55, C.stoneLo, { bevel: 0.06, roughness: 0.94 });
  k.box('smokeStack', 0.95, 5.3, -2.25, 1.28, 3.8, 1.28, C.stone, { bevel: 0.055, roughness: 0.94 });
  k.box('smokeStack', 0.95, 7.5, -2.25, 1.08, 2.0, 1.08, C.plasterLo, { bevel: 0.05, roughness: 0.9 });
  for (const yy of [4.2, 6.2, 8.35]) k.box('smokeStack', 0.95, yy, -2.25, 1.56 - (yy - 4.2) * 0.09, 0.22, 1.56 - (yy - 4.2) * 0.09, C.roofLo, { bevel: 0.035, roughness: 0.7, metalness: 0.2 });
  k.box('smokeStack', 0.95, 8.62, -2.25, 1.32, 0.26, 1.32, C.ironLo, { bevel: 0.04, roughness: 0.65, metalness: 0.35 });
  for (let i = 0; i < 5; i++) {
    const t = i / 4;
    k.ell('smoke', 0.95 + Math.sin(i * 1.9) * 0.16, 8.95 + i * 0.42, -2.25 - i * 0.06, 0.26 + t * 0.26, 0.22 + t * 0.2, 0.26 + t * 0.26, i === 0 ? C.white : C.smoke, { radialSegs: 8, heightSegs: 5, opacity: 0.64 - t * 0.16, roughness: 0.95, metalness: 0 });
  }

  // ---- Tenda kanopi depan (merah-indigo) ----
  for (const px of [-3.95, -2.15, -0.35, 1.55]) k.timber('forge', px, 1.62, 2.75, 0.15, 3.25, 0.15, C.woodLo);
  for (let i = 0; i < 5; i++) {
    k.box('awning', -3.1 + i * 1.06, 3.18, 2.34, 1.04, 0.09, 1.75, i % 2 ? C.crimson : C.indigo, { bevel: 0.025, rot: [-0.27, 0, 0], roughness: 0.86 });
  }
  k.cylBetween('awning', -4.2, 3.42, 1.96, 2.2, 3.42, 1.96, 0.055, 0.055, C.woodLo, { radialSegments: 6 });
  k.cylBetween('awning', -4.2, 2.98, 3.18, 2.2, 2.98, 3.18, 0.055, 0.055, C.woodLo, { radialSegments: 6 });

  // ---- Perkakas luar: landasan, tong air, ingot, rak senjata ----
  // tunggul + landasan besi
  k.cyl('yard', -2.55, 0.06, 2.35, 0.42, 0.38, 0.55, C.woodLo, { radialSegments: 10, roughness: 0.88 });
  k.box('yard', -2.55, 0.78, 2.35, 0.9, 0.3, 0.42, C.iron, { bevel: 0.04, roughness: 0.48, metalness: 0.58 });
  k.box('yard', -2.55, 0.95, 2.35, 0.42, 0.2, 0.34, C.ironLo, { bevel: 0.03, roughness: 0.5, metalness: 0.55 });
  k.raw('yard', 'cone', { x0: -2.1, y0: 0.78, z0: 2.35, x1: -1.72, y1: 0.78, z1: 2.35, rBot: 0.14, rTop: 0.04, radialSegments: 7 }, C.iron, { metalness: 0.58, roughness: 0.46 });
  k.cylBetween('yard', -2.55, 1.02, 2.35, -2.1, 1.55, 2.28, 0.035, 0.03, C.wood, { radialSegments: 6 });
  k.box('yard', -2.05, 1.6, 2.27, 0.34, 0.22, 0.22, C.ironLo, { bevel: 0.025, metalness: 0.55 });
  // tong pendingin air + uap
  addBarrel(k, 'yard', 1.95, 0.06, 2.2, 0.55, 0.68, C.woodLo);
  k.cylBetween('yard', 1.95, 0.72, 2.2, 1.95, 0.75, 2.2, 0.48, 0.46, C.water, { radialSegments: 12, glass: true, opacity: 0.7, roughness: 0.25 });
  for (let i = 0; i < 3; i++) k.ell('smoke', 1.95 + Math.sin(i * 1.5) * 0.1, 0.95 + i * 0.25, 2.2, 0.18 + i * 0.05, 0.14 + i * 0.04, 0.18 + i * 0.05, C.white, { radialSegs: 7, heightSegs: 4, opacity: 0.42 - i * 0.08, roughness: 0.95, metalness: 0 });
  // tumpukan ingot besi
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4 - r; c++) {
    k.box('yard', 2.75 + c * 0.38 + r * 0.16, 0.16 + r * 0.24, 0.55, 0.34, 0.19, 0.52, C.ironHi, { bevel: 0.03, roughness: 0.5, metalness: 0.55 });
  }
  // rak pedang & tombak di sisi kanan
  for (const px of [2.25, 2.8]) k.timber('rack', px, 0.95, -1.35, 0.13, 1.8, 0.13, C.woodLo);
  for (const yy of [0.5, 1.36]) k.timber('rack', 2.52, yy, -1.35, 0.8, 0.11, 0.15, C.woodLo);
  for (let i = 0; i < 3; i++) {
    const pz = -1.68 + i * 0.34;
    k.cylBetween('rack', 2.52, 1.86, pz, 2.52, 2.65, pz, 0.034, 0.03, C.wood, { radialSegments: 5 });
    k.raw('rack', 'cone', { x0: 2.52, y0: 2.65, z0: pz, x1: 2.52, y1: 2.98, z1: pz, rBot: 0.058, rTop: 0.012, radialSegments: 4 }, C.steelHi, { metalness: 0.86, roughness: 0.22 });
  }
  k.box('rack', 2.42, 1.55, -1.0, 0.07, 0.08, 1.25, C.steel, { bevel: 0.02, metalness: 0.86, roughness: 0.22 });
  k.box('rack', 2.42, 1.55, -0.56, 0.09, 0.12, 0.46, C.lacquerLo, { bevel: 0.02 });
  // peti, tong, kayu bakar
  addCrate(k, 'forge', -3.65, 0.42, 1.2, 0.65, C.woodHi);
  addBarrel(k, 'forge', 1.25, 0.42, 0.8, 0.32, 0.72);
  for (let r = 0; r < 2; r++) for (let c = 0; c < 4 - r; c++) {
    k.cylBetween('forge', -4.05, 0.55 + r * 0.22, -0.9 + c * 0.26, -3.55, 0.55 + r * 0.22, -0.9 + c * 0.26, 0.12, 0.12, r % 2 ? C.wood : C.woodHi, { radialSegments: 6 });
  }
  // panji & lentera
  addBanner(k, 'banner', 3.95, 0.1, 2.1, 5.0, 0.85, 2.15, C.crimson, { stripe: C.gold });
  k.box('forge', 3.95, 0.6, 1.8, 0.55, 1.1, 0.55, C.stoneLo, { bevel: 0.04, roughness: 0.94 });
  k.timber('lanternPost', -4.05, 1.6, 2.75, 0.16, 3.1, 0.16, C.woodLo);
  k.box('lanternPost', -3.75, 3.1, 2.75, 0.65, 0.12, 0.16, C.woodLo, { bevel: 0.025 });
  k.lantern('lantern', -3.42, 2.5, 2.75, 0.9);

  const a = idleAsset(k, mkId('structure.workshop'), 'structure.workshop', 'Bengkel Senjata', 'building', [
    { part: 'flame', axis: 'rotX', amp: 0.1, freq: 2.1 },
    { part: 'smoke', axis: 'rotY', amp: 0.1, freq: 0.9 },
    { part: 'banner', axis: 'rotZ', amp: 0.055, freq: 0.82 },
    { part: 'lantern', axis: 'rotX', amp: 0.075, freq: 1.15 },
  ]);
  return fitAndGround(a, [10.8, 11.2, 9.0], { ground: true }) && a;
}

function buildTradePost(themeId: string): P {
  const k = new NobuKit();
  const mkId = (reg: string) => `${themeId}_${reg.replace(/\./g, '_')}`;

  // ---- Toko belakang beratap kawara ----
  k.plankFloor('shop', 0, 0.14, -2.4, 6.2, 2.8, { thick: 0.16, color: C.wood, alongZ: false });
  for (const px of [-3.0, -1.0, 1.0, 3.0]) for (const pz of [-3.7, -1.1]) k.timber('shop', px, 1.72, pz, 0.2, 3.2, 0.2, C.woodLo);
  k.box('shop', 0, 1.9, -3.62, 6.1, 3.0, 0.22, C.plaster, { bevel: 0.035, roughness: 0.88 });
  k.pbox('shop', 0, 1.0, -3.48, 6.0, 1.5, 0.2, C.wood, { roughness: 0.84 });
  // konter + rak barang
  k.box('shop', 0, 0.92, -1.28, 5.7, 0.22, 0.9, C.wood, { bevel: 0.035, roughness: 0.82 });
  k.box('shop', 0, 0.52, -1.28, 5.2, 0.5, 0.72, C.woodLo, { bevel: 0.03, roughness: 0.84 });
  for (let i = 0; i < 5; i++) {
    const px = -2.4 + i * 1.2;
    k.box('shop', px, 1.24, -2.3, 0.9, 0.45, 0.4, C.woodHi, { bevel: 0.03, roughness: 0.82 });
    k.ell('shop', px - 0.18, 1.56, -2.25, 0.14, 0.18, 0.14, i % 2 ? C.lacquer : C.indigo, { radialSegs: 7, heightSegs: 4, roughness: 0.65 });
    k.ell('shop', px + 0.22, 1.52, -2.2, 0.12, 0.15, 0.12, C.paper, { radialSegs: 7, heightSegs: 4, roughness: 0.8 });
    addCrate(k, 'shop', px, 1.04, -1.28, 0.56, i % 2 ? C.wood : C.woodHi);
  }
  // noren pemisah toko
  for (let i = 0; i < 6; i++) k.pbox('shop', -2.5 + i * 1.0, 2.76, -1.08, 0.92, 0.6, 0.04, i % 2 ? C.crimson : C.lacquerHi, { roughness: 0.86 });
  k.cylBetween('shop', -3.1, 3.08, -1.08, 3.1, 3.08, -1.08, 0.045, 0.045, C.woodLo, { radialSegments: 6 });
  k.jpRoofX('shop', 0, 3.42, -2.4, 6.0, 2.8, 1.5, { overhang: 0.75, steps: 5, finials: true, gable: true });

  // ---- Warung kiri (payung kain merah-putih) ----
  k.plankFloor('stallL', -3.35, 0.12, 0.75, 2.7, 2.5, { thick: 0.14, color: C.wood });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.timber('stallL', -3.35 + sx * 1.18, 1.15, 0.75 + sz * 1.05, 0.14, 2.25, 0.14, C.woodLo);
  for (let i = 0; i < 5; i++) k.box('stallL', -3.35, 2.46 + Math.sin((i / 4) * Math.PI) * 0.16, 0.75 - 1.35 + i * 0.68, 2.95, 0.09, 0.7, i % 2 ? C.crimson : C.paper, { bevel: 0.025, rot: [-0.16 + i * 0.08, 0, 0], roughness: 0.86 });
  k.box('stallL', -3.35, 0.86, 0.9, 2.2, 0.16, 1.1, C.wood, { bevel: 0.035, roughness: 0.82 });
  k.box('stallL', -3.35, 0.48, 0.9, 2.0, 0.62, 0.92, C.woodLo, { bevel: 0.03, roughness: 0.84 });
  for (let i = 0; i < 4; i++) {
    k.ell('stallL', -4.05 + i * 0.48, 1.12, 0.85 + (i % 2) * 0.22, 0.16, 0.19, 0.16, i % 2 ? C.lacquerLo : C.paper, { radialSegs: 7, heightSegs: 4, roughness: 0.68 });
    k.ell('stallL', -4.05 + i * 0.48, 1.08, 1.32, 0.13, 0.13, 0.13, i % 2 ? C.gold : C.bamboo, { radialSegs: 6, heightSegs: 4, roughness: 0.7 });
  }
  addBale(k, 'stallL', -4.4, 0.12, 1.95, 0.8, 0.5, 0.6);
  k.box('stallL', -2.35, 0.26, 1.95, 1.2, 0.2, 0.2, C.woodLo, { bevel: 0.025, roughness: 0.84 });
  k.ell('stallL', -2.72, 0.42, 1.95, 0.2, 0.2, 0.2, C.lacquer, { radialSegs: 7, heightSegs: 4, roughness: 0.65 });
  k.ell('stallL', -2.25, 0.42, 1.95, 0.2, 0.2, 0.2, C.paper, { radialSegs: 7, heightSegs: 4, roughness: 0.8 });

  // ---- Warung kanan (kain indigo-krem) ----
  k.plankFloor('stallR', 3.35, 0.12, 0.75, 2.7, 2.5, { thick: 0.14, color: C.wood });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.timber('stallR', 3.35 + sx * 1.18, 1.15, 0.75 + sz * 1.05, 0.14, 2.25, 0.14, C.woodLo);
  for (let i = 0; i < 5; i++) k.box('stallR', 3.35, 2.46 + Math.sin((i / 4) * Math.PI) * 0.16, 0.75 - 1.35 + i * 0.68, 2.95, 0.09, 0.7, i % 2 ? C.indigo : C.paper, { bevel: 0.025, rot: [-0.16 + i * 0.08, 0, 0], roughness: 0.86 });
  k.box('stallR', 3.35, 0.86, 0.9, 2.2, 0.16, 1.1, C.wood, { bevel: 0.035, roughness: 0.82 });
  k.box('stallR', 3.35, 0.48, 0.9, 2.0, 0.62, 0.92, C.woodLo, { bevel: 0.03, roughness: 0.84 });
  for (let i = 0; i < 3; i++) {
    const px = 2.7 + i * 0.62;
    k.box('stallR', px, 1.15, 0.9, 0.52, 0.22, 0.7, C.woodHi, { bevel: 0.035, roughness: 0.8 });
    for (let j = 0; j < 3; j++) k.ell('stallR', px - 0.16 + j * 0.16, 1.3, 0.8 + (j % 2) * 0.2, 0.09, 0.075, 0.13, j % 2 ? C.steel : C.lacquerHi, { radialSegs: 6, heightSegs: 4, roughness: 0.55, metalness: 0.2 });
  }
  addBarrel(k, 'stallR', 4.42, 0.12, 1.95, 0.32, 0.72);
  addBarrel(k, 'stallR', 2.3, 0.12, 1.98, 0.3, 0.68, C.woodHi);
  addCrate(k, 'stallR', 4.45, 0.84, 1.95, 0.45, C.woodHi);

  // ---- Menara papan nama / pos jaga di tengah ----
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.timber('signTower', sx * 0.55, 2.65, 1.85 + sz * 0.55, 0.17, 5.3, 0.17, C.woodLo);
  k.plankFloor('signTower', 0, 5.2, 1.85, 1.7, 1.7, { thick: 0.16, color: C.wood });
  for (const zz of [1.0, 2.7]) {
    k.pbox('signTower', 0, 5.82, zz, 1.72, 0.12, 0.12, C.lacquer, { roughness: 0.55 });
    for (let i = 0; i < 4; i++) k.pbox('signTower', -0.66 + i * 0.44, 5.58, zz, 0.1, 0.45, 0.1, i % 2 ? C.lacquer : C.goldLo, { roughness: 0.55 });
  }
  k.box('signTower', 0, 4.72, 1.85, 1.85, 0.16, 0.16, C.woodLo, { bevel: 0.025, roughness: 0.84 });
  k.jpRoofX('signTower', 0, 6.02, 1.85, 1.6, 1.6, 0.95, { overhang: 0.45, steps: 4, finials: true, gable: false });
  k.cyl('signTower', 0, 6.95, 1.85, 0.07, 0.03, 0.42, C.goldLo, { radialSegments: 7, metalness: 0.62 });
  k.ell('signTower', 0, 7.42, 1.85, 0.11, 0.11, 0.11, C.goldHi, { radialSegs: 7, heightSegs: 4, metalness: 0.65 });
  // papan nama emas-hitam di menara
  k.box('signTower', 0, 3.75, 2.45, 1.35, 0.85, 0.1, C.woodLo, { bevel: 0.03, roughness: 0.82 });
  k.pbox('signTower', 0, 3.75, 2.52, 1.0, 0.52, 0.04, C.gold, { metalness: 0.55, roughness: 0.45 });
  for (let i = 0; i < 3; i++) k.pbox('signTower', -0.28 + i * 0.28, 3.75, 2.55, 0.1, 0.36, 0.035, C.ink, { roughness: 0.8 });
  // lentera gantung di menara
  k.cylBetween('signTower', -0.85, 4.55, 1.85, -0.55, 4.55, 1.85, 0.04, 0.04, C.woodLo, { radialSegments: 5 });
  k.lantern('lantern', -0.55, 3.82, 1.85, 0.9);

  // ---- Barang dagangan di lorong tengah ----
  addCrate(k, 'goods', -1.0, 0.05, 2.75, 0.72, C.woodHi);
  addCrate(k, 'goods', -1.05, 0.79, 2.78, 0.5, C.wood);
  addBarrel(k, 'goods', 0.45, 0.05, 3.05, 0.36, 0.82);
  addBale(k, 'goods', 1.2, 0.05, 2.85, 0.9, 0.54, 0.62);
  addBarrel(k, 'goods', -1.55, 0.05, 0.05, 0.33, 0.74, C.woodHi);
  // sayuran/keranjang kecil
  for (const [px, pz] of [[0.15, 0.0], [0.55, 0.25], [0.2, 0.5]] as Array<[number, number]>) {
    k.cyl('goods', px, 0.08, pz, 0.24, 0.3, 0.34, C.thatch, { radialSegments: 9, roughness: 0.92 });
    for (let j = 0; j < 4; j++) k.ell('goods', px + Math.cos(j * 1.6) * 0.1, 0.46, pz + Math.sin(j * 1.6) * 0.1, 0.1, 0.09, 0.1, j % 2 ? C.bambooHi : C.mapleHi, { radialSegs: 6, heightSegs: 4, roughness: 0.7 });
  }
  // panji toko di kiri belakang
  addBanner(k, 'banner', -4.55, 0.1, -0.9, 4.6, 0.85, 2.05, C.crimson, { stripe: C.gold });
  addBanner(k, 'banner', 4.55, 0.1, -0.9, 4.6, 0.85, 2.05, C.indigo, { stripe: C.paper });

  const a = idleAsset(k, mkId('structure.trade_post'), 'structure.trade_post', 'Pasar / Pos Dagang', 'building', [
    { part: 'banner', axis: 'rotZ', amp: 0.055, freq: 0.82 },
    { part: 'lantern', axis: 'rotX', amp: 0.075, freq: 1.15 },
  ]);
  return fitAndGround(a, [10.4, 7.4, 8.2], { ground: true }) && a;
}

function buildForwardPost(themeId: string): P {
  const k = new NobuKit();
  const mkId = (reg: string) => `${themeId}_${reg.replace(/\./g, '_')}`;

  // ---- Tenda komando ----
  k.box('tent', -0.6, 0.12, -1.6, 6.2, 0.24, 5.0, C.woodLo, { bevel: 0.04, roughness: 0.86 });
  k.plankFloor('tent', -0.6, 0.27, -1.6, 5.9, 4.7, { thick: 0.12, color: C.wood, alongZ: true });
  // dinding kanvas krem + trim merah
  for (const sx of [-1, 1]) {
    k.box('tent', -0.6 + sx * 2.78, 1.72, -1.6, 0.14, 2.85, 4.5, C.paper, { bevel: 0.03, roughness: 0.9 });
    k.pbox('tent', -0.6 + sx * 2.87, 1.55, -1.6, 0.06, 0.36, 4.5, C.crimson, { roughness: 0.86 });
    k.pbox('tent', -0.6 + sx * 2.87, 2.72, -1.6, 0.06, 0.16, 4.5, C.goldLo, { metalness: 0.45, roughness: 0.55 });
    // tirai depan terbuka
    k.pbox('tent', -0.6 + sx * 2.15, 1.7, 0.68, 0.7, 2.8, 0.08, C.paper, { rot: [0, sx * 0.22, 0], roughness: 0.9 });
    k.pbox('tent', -0.6 + sx * 2.08, 1.7, 0.72, 0.14, 2.8, 0.1, C.crimson, { rot: [0, sx * 0.22, 0], roughness: 0.86 });
  }
  k.box('tent', -0.6, 1.72, -3.82, 5.55, 2.85, 0.14, C.paper, { bevel: 0.03, roughness: 0.9 });
  k.pbox('tent', -0.6, 2.72, -3.9, 5.55, 0.16, 0.06, C.crimson, { roughness: 0.86 });
  // dalam tenda gelap + meja peta
  k.pbox('tent', -0.6, 1.55, -3.72, 4.9, 2.5, 0.06, C.ink, { roughness: 0.92 });
  k.box('tent', -0.6, 0.95, -1.8, 1.7, 0.14, 1.1, C.wood, { bevel: 0.03, roughness: 0.82 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.timber('tent', -0.6 + sx * 0.7, 0.58, -1.8 + sz * 0.42, 0.1, 0.62, 0.1, C.woodLo);
  k.pbox('tent', -0.6, 1.04, -1.8, 1.1, 0.025, 0.7, C.paper, { roughness: 0.86 });
  k.pbox('tent', -0.3, 1.06, -1.7, 0.3, 0.02, 0.22, C.crimson, { roughness: 0.8 });
  k.ell('tent', -1.0, 1.09, -1.95, 0.08, 0.06, 0.08, C.gold, { radialSegs: 6, heightSegs: 4, metalness: 0.55 });
  // atap tenda kanvas + lis merah
  k.jpRoofX('tent', -0.6, 3.0, -1.6, 5.6, 4.5, 1.7, { overhang: 0.42, steps: 5, finials: false, gable: true, color: C.paper, cap: C.crimson });
  for (let i = 0; i < 9; i++) {
    const px = -3.0 + i * 0.6;
    k.pbox('tent', px, 3.0, 0.8, 0.06, 0.34, 0.06, i % 2 ? C.crimson : C.goldLo, { rot: [0.38, 0, 0] });
  }
  k.cyl('tent', -0.6, 4.88, -1.6, 0.08, 0.035, 0.52, C.goldLo, { radialSegments: 7, metalness: 0.62 });
  k.ell('tent', -0.6, 5.46, -1.6, 0.13, 0.13, 0.13, C.goldHi, { radialSegs: 7, heightSegs: 4, metalness: 0.65 });

  // ---- Menara pantau di kanan belakang ----
  const tx = 3.85, tz = -2.75;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.timber('watch', tx + sx * 0.75, 2.65, tz + sz * 0.75, 0.18, 5.3, 0.18, C.woodLo);
  for (const yy of [1.4, 2.9, 4.3]) {
    k.timber('watch', tx, yy, tz - 0.75, 1.65, 0.13, 0.13, C.wood);
    k.timber('watch', tx, yy, tz + 0.75, 1.65, 0.13, 0.13, C.wood);
    k.timber('watch', tx - 0.75, yy, tz, 0.13, 0.13, 1.65, C.wood);
    k.timber('watch', tx + 0.75, yy, tz, 0.13, 0.13, 1.65, C.wood);
  }
  k.plankFloor('watch', tx, 5.25, tz, 2.15, 2.15, { thick: 0.16, color: C.wood });
  for (const sz of [-1, 1]) {
    k.pbox('watch', tx, 5.92, tz + sz * 1.0, 2.16, 0.12, 0.12, C.lacquer, { roughness: 0.55 });
    for (let i = 0; i < 4; i++) k.pbox('watch', tx - 0.78 + i * 0.52, 5.66, tz + sz * 1.0, 0.1, 0.46, 0.1, i % 2 ? C.lacquer : C.goldLo);
  }
  for (const sx of [-1, 1]) {
    k.pbox('watch', tx + sx * 1.0, 5.92, tz, 0.12, 0.12, 2.16, C.lacquer, { roughness: 0.55 });
    for (let i = 0; i < 4; i++) k.pbox('watch', tx + sx * 1.0, 5.66, tz - 0.78 + i * 0.52, 0.12, 0.46, 0.1, i % 2 ? C.lacquer : C.goldLo);
  }
  k.jpRoofX('watch', tx, 5.8, tz, 1.95, 1.95, 1.15, { overhang: 0.48, steps: 4, finials: true, gable: false });
  k.cyl('watch', tx, 7.52, tz, 0.07, 0.03, 0.5, C.goldLo, { radialSegments: 7, metalness: 0.62 });
  k.ell('watch', tx, 8.06, tz, 0.12, 0.12, 0.12, C.goldHi, { radialSegs: 7, heightSegs: 4, metalness: 0.65 });
  addBanner(k, 'banner', tx + 1.35, 0.12, tz + 0.65, 8.65, 0.78, 2.25, C.crimson, { stripe: C.gold });

  // ---- Api unggun + kuali di depan ----
  for (let i = 0; i < 7; i++) {
    const a = (i * Math.PI * 2) / 7;
    k.ell('camp', -0.35 + Math.cos(a) * 0.62, 0.14, 2.45 + Math.sin(a) * 0.62, 0.17, 0.13, 0.17, i % 2 ? C.stone : C.stoneLo, { radialSegs: 7, heightSegs: 4, roughness: 0.94 });
  }
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI) / 3;
    k.cylBetween('camp', -0.35 + Math.cos(a) * 0.42, 0.14, 2.45 + Math.sin(a) * 0.42, -0.35 - Math.cos(a) * 0.42, 0.19, 2.45 - Math.sin(a) * 0.42, 0.09, 0.09, C.woodLo, { radialSegments: 6, roughness: 0.86 });
  }
  k.flame('flame', -0.35, 0.2, 2.45, 1.1);
  // kaki tiga + kuali
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3 + 0.4;
    k.cylBetween('camp', -0.35 + Math.cos(a) * 0.5, 0.15, 2.45 + Math.sin(a) * 0.5, -0.35, 1.85, 2.45, 0.035, 0.035, C.woodLo, { radialSegments: 5 });
  }
  k.cyl('camp', -0.35, 1.07, 2.45, 0.36, 0.38, 0.34, C.ironLo, { radialSegments: 10, roughness: 0.55, metalness: 0.45 });
  k.cylBetween('camp', -0.35, 1.12, 2.45, -0.35, 1.16, 2.45, 0.43, 0.43, C.iron, { radialSegments: 10, metalness: 0.5 });
  k.cyl('camp', -0.35, 0.98, 2.45, 0.42, 0.34, 0.15, C.ironLo, { radialSegments: 10, roughness: 0.55, metalness: 0.45 });

  // ---- Pagar palisade depan (celah masuk di tengah) ----
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const px = sx * (1.45 + i * 0.62);
      const zz = 4.05 - Math.abs(px) * 0.04;
      k.cylBetween('palisade', px, 0.08, zz, px, 2.25, zz, 0.08, 0.065, i % 2 ? C.wood : C.woodHi, { radialSegments: 6, roughness: 0.84 });
      k.raw('palisade', 'cone', { x0: px, y0: 2.25, z0: zz, x1: px, y1: 2.68, z1: zz, rBot: 0.075, rTop: 0.025, radialSegments: 5 }, C.woodPale, { roughness: 0.82 });
    }
    for (const yy of [0.72, 1.65]) k.cylBetween('palisade', sx * 1.35, yy, 4.08, sx * 5.1, yy, 3.88, 0.055, 0.055, C.thatchLo, { radialSegments: 6, roughness: 0.9 });
  }

  // ---- Barang kemah: peti, bale, drum, rak senjata ----
  addCrate(k, 'supply', -3.55, 0.1, 1.35, 0.8, C.wood);
  addCrate(k, 'supply', -3.55, 0.92, 1.38, 0.55, C.woodHi);
  addCrate(k, 'supply', -2.72, 0.1, 1.5, 0.65, C.woodHi);
  addBarrel(k, 'supply', -4.2, 0.1, 2.35, 0.34, 0.78);
  addBale(k, 'supply', 2.55, 0.1, 2.35, 0.95, 0.56, 0.65);
  addBale(k, 'supply', 2.62, 0.68, 2.38, 0.84, 0.5, 0.6);
  // drum taiko di samping tenda
  k.box('supply', 1.55, 0.75, 0.15, 1.45, 0.16, 0.85, C.woodLo, { bevel: 0.03, roughness: 0.84 });
  k.cylBetween('supply', 1.55, 1.35, 0.15, 1.55, 1.35, 1.15, 0.6, 0.6, C.wood, { radialSegments: 14, roughness: 0.76 });
  for (const zz of [0.12, 1.18]) k.cylBetween('supply', 1.55, 1.35, zz - 0.025, 1.55, 1.35, zz + 0.025, 0.64, 0.64, C.paper, { radialSegments: 14, roughness: 0.86 });
  for (const sx of [-1, 1]) k.ell('supply', 1.55, 1.35, 0.15 + sx * 0.0, 0.18, 0.18, 0.18, C.gold, { radialSegs: 7, heightSegs: 4, metalness: 0.55 });
  // rak tombak
  for (const px of [1.95, 2.75]) k.timber('supply', px, 0.92, -0.65, 0.13, 1.75, 0.13, C.woodLo);
  k.timber('supply', 2.35, 1.36, -0.65, 0.9, 0.11, 0.14, C.woodLo);
  for (let i = 0; i < 3; i++) {
    const pz = -0.88 + i * 0.24;
    k.cylBetween('supply', 2.35, 0.28, pz, 2.35, 2.42, pz, 0.035, 0.03, C.wood, { radialSegments: 5 });
    k.raw('supply', 'cone', { x0: 2.35, y0: 2.42, z0: pz, x1: 2.35, y1: 2.76, z1: pz, rBot: 0.06, rTop: 0.014, radialSegments: 4 }, C.steelHi, { metalness: 0.86, roughness: 0.22 });
  }
  // perisai kayu bersandar
  for (let i = 0; i < 2; i++) {
    k.box('supply', 3.35 + i * 0.55, 0.68, 2.1, 0.48, 1.15, 0.12, C.woodHi, { bevel: 0.035, rot: [-0.18, 0.2 * i, 0], roughness: 0.82 });
    k.ell('supply', 3.35 + i * 0.55, 0.72, 2.19, 0.15, 0.15, 0.05, C.gold, { radialSegs: 8, heightSegs: 4, metalness: 0.58 });
  }
  addBanner(k, 'banner', -4.35, 0.1, 1.1, 6.4, 0.9, 2.45, C.crimson, { stripe: C.gold });
  addBanner(k, 'banner', 4.45, 0.1, 1.05, 6.2, 0.85, 2.3, C.indigo, { stripe: C.paper });
  k.lantern('lantern', -2.85, 2.2, 0.62, 0.95);

  const a = idleAsset(k, mkId('structure.forward_post'), 'structure.forward_post', 'Pos Komando Depan', 'building', [
    { part: 'banner', axis: 'rotZ', amp: 0.06, freq: 0.82 },
    { part: 'flame', axis: 'rotX', amp: 0.1, freq: 2.0 },
    { part: 'lantern', axis: 'rotX', amp: 0.075, freq: 1.15 },
  ]);
  return fitAndGround(a, [11.2, 9.4, 9.4], { ground: true }) && a;
}

function buildBridge(themeId: string): P {
  const k = new NobuKit();
  const mkId = (reg: string) => `${themeId}_${reg.replace(/\./g, '_')}`;
  const deckY = [-8, -4, 0, 4, 8].map((x, i) => ({ x, y: [0.56, 0.94, 1.28, 0.94, 0.56][i], rot: [-0.11, -0.085, 0, 0.085, 0.11][i] }));

  // ---- Tanggul batu di kedua ujung ----
  for (const sx of [-1, 1]) {
    const ax = sx * 9.0;
    k.ishigaki('abutment', ax, 0, 0, 2.0, 9.2, 1.85, 8.9, 1.05, { rows: 3 });
    k.box('abutment', ax, 1.12, 0, 1.95, 0.16, 9.2, C.stoneHi, { bevel: 0.04, roughness: 0.94 });
    for (const sz of [-1, 1]) {
      k.box('abutment', ax + sx * 0.15, 0.52, sz * 4.62, 2.35, 1.0, 0.38, C.stone, { bevel: 0.05, roughness: 0.94 });
      k.box('abutment', ax + sx * 0.15, 1.06, sz * 4.55, 2.5, 0.16, 0.55, C.stoneHi, { bevel: 0.04, roughness: 0.94 });
    }
  }

  // ---- Pilar batu di tengah sungai ----
  for (const px of [-4.15, 4.15]) {
    k.box('pier', px, 0.34, 0, 1.05, 0.68, 5.4, C.stoneLo, { bevel: 0.06, roughness: 0.94 });
    k.box('pier', px, 0.72, 0, 1.25, 0.18, 5.65, C.stone, { bevel: 0.05, roughness: 0.94 });
    for (const sz of [-1, 1]) for (const sx of [-1, 1]) k.timber('pier', px + sx * 0.38, 0.95, sz * 2.2, 0.2, 0.72, 0.2, C.woodLo);
  }

  // ---- Dek kayu melengkung (5 segmen sepanjang X) ----
  for (const s of deckY) {
    k.box('bridge', s.x, s.y, 0, 4.18, 0.26, 6.1, C.wood, { bevel: 0.035, rot: [0, 0, s.rot], roughness: 0.82 });
    // papan atas melintang
    for (let i = 0; i < 6; i++) {
      const lx = s.x - 1.72 + i * 0.69;
      const ly = s.y + 0.17 + (lx - s.x) * -Math.tan(s.rot);
      k.pbox('bridge', lx, ly, 0, 0.58, 0.065, 6.0, i % 2 ? C.woodHi : C.woodPale, { rot: [0, 0, s.rot], roughness: 0.82 });
    }
    for (const sz of [-1, 1]) k.box('bridge', s.x, s.y - 0.2, sz * 2.72, 4.05, 0.24, 0.26, C.woodLo, { bevel: 0.03, rot: [0, 0, s.rot], roughness: 0.84 });
  }
  // balok melengkung bawah
  for (const sz of [-1, 1]) {
    for (const s of deckY) k.box('bridge', s.x, s.y - 0.34, sz * 2.35, 4.1, 0.24, 0.24, C.lacquerLo, { bevel: 0.03, rot: [0, 0, s.rot], roughness: 0.62 });
  }

  // ---- Pagar merah + tiang berkepala emas ----
  const xs = [-9.15, -6.7, -4.3, -2.15, 0, 2.15, 4.3, 6.7, 9.15];
  const deckHeightAt = (x: number) => {
    if (Math.abs(x) >= 8) return 0.56;
    if (Math.abs(x) >= 4) return 0.56 + ((8 - Math.abs(x)) / 4) * 0.38;
    return 0.94 + ((4 - Math.abs(x)) / 4) * 0.34;
  };
  for (const sz of [-1, 1]) {
    const zz = sz * 3.12;
    for (let i = 0; i < xs.length; i++) {
      const x = xs[i];
      const base = deckHeightAt(x) + 0.1;
      const big = i === 0 || i === xs.length - 1;
      const h = big ? 1.82 : 1.05;
      k.box('rail', x, base + h / 2, zz, big ? 0.28 : 0.18, h, big ? 0.28 : 0.18, C.lacquer, { bevel: 0.03, roughness: 0.52, metalness: 0.2 });
      k.ell('rail', x, base + h + 0.07, zz, big ? 0.18 : 0.12, big ? 0.17 : 0.11, big ? 0.18 : 0.12, C.goldHi, { radialSegs: 8, heightSegs: 5, metalness: 0.66, roughness: 0.32 });
      if (big) {
        // lentera besar di ujung jembatan
        k.box('rail', x, base + h + 0.42, zz, 0.64, 0.08, 0.64, C.woodLo, { bevel: 0.025, roughness: 0.82 });
        k.lantern('lantern', x, base + h + 0.5, zz, 1.35);
      } else {
        k.cyl('rail', x, base + h, zz, 0.05, 0.03, 0.22, C.goldLo, { radialSegments: 6, metalness: 0.6 });
      }
      // tiang antara dengan baluster
      if (i < xs.length - 1) {
        const x2 = xs[i + 1];
        const y1 = base + h - 0.14, y2 = deckHeightAt(x2) + 0.1 + (i + 1 === xs.length - 1 ? 1.68 : 0.91);
        k.cylBetween('rail', x, y1, zz, x2, y2, zz, 0.07, 0.07, C.lacquer, { radialSegments: 7, roughness: 0.52 });
        k.cylBetween('rail', x, base + 0.38, zz, x2, deckHeightAt(x2) + 0.48, zz, 0.05, 0.05, C.lacquerHi, { radialSegments: 6, roughness: 0.52 });
        const bays = 3;
        for (let b = 1; b < bays; b++) {
          const t = b / bays;
          const bx = x + (x2 - x) * t;
          const by = base + 0.12 + (deckHeightAt(x2) + 0.1 - base) * t;
          k.cylBetween('rail', bx, by, zz, bx, by + 0.86, zz, 0.04, 0.04, i % 2 ? C.goldLo : C.lacquerHi, { radialSegments: 5, roughness: 0.52 });
        }
      }
    }
  }
  // tali emas dekoratif di pagar tengah
  for (const sz of [-1, 1]) {
    k.cylBetween('rail', -4.3, deckHeightAt(-4.3) + 1.2, sz * 3.14, 0, deckHeightAt(0) + 1.2, sz * 3.14, 0.035, 0.035, C.gold, { radialSegments: 5, metalness: 0.6 });
    k.cylBetween('rail', 0, deckHeightAt(0) + 1.2, sz * 3.14, 4.3, deckHeightAt(4.3) + 1.2, sz * 3.14, 0.035, 0.035, C.gold, { radialSegments: 5, metalness: 0.6 });
  }

  const a = idleAsset(k, mkId('structure.bridge'), 'structure.bridge', 'Jembatan', 'building', [
    { part: 'lantern', axis: 'rotX', amp: 0.06, freq: 1.1 },
  ]);
  return fitAndGround(a, [20.0, 3.4, 9.6], { ground: true }) && a;
}

function buildResourceField(themeId: string): P {
  const k = new NobuKit();
  const mkId = (reg: string) => `${themeId}_${reg.replace(/\./g, '_')}`;

  // ---- Dasar tanah & pematang ----
  k.box('field', 0, 0.08, 0, 17.0, 0.16, 17.0, C.woodLo, { bevel: 0.03, roughness: 0.94 });
  k.box('field', 0, 0.16, 0, 16.2, 0.12, 16.2, C.moss, { bevel: 0.02, roughness: 0.95 });
  // pematang luar & tengah
  for (const p of [-8.15, 8.15]) {
    k.box('bund', p, 0.26, 0, 0.62, 0.36, 16.9, C.woodPale, { bevel: 0.05, roughness: 0.94 });
    k.box('bund', 0, 0.26, p, 16.9, 0.36, 0.62, C.woodPale, { bevel: 0.05, roughness: 0.94 });
  }
  k.box('bund', 0, 0.26, 0, 0.52, 0.36, 16.2, C.thatchLo, { bevel: 0.045, roughness: 0.94 });
  k.box('bund', 0, 0.26, 0, 16.2, 0.36, 0.52, C.thatchLo, { bevel: 0.045, roughness: 0.94 });
  // jalur tanah kecil dari depan ke pematang tengah
  k.box('bund', 0, 0.34, 4.2, 0.86, 0.12, 8.4, C.woodPale, { bevel: 0.03, roughness: 0.96 });
  // rumput di pematang
  for (let i = 0; i < 18; i++) {
    const t = -8 + i * 0.94;
    const px = i % 2 ? 0.2 : -0.2;
    k.raw('bund', 'cone', { x0: px, y0: 0.44, z0: t, x1: px + 0.08, y1: 0.62, z1: t + 0.04, rBot: 0.06, rTop: 0.015, radialSegments: 4 }, C.bambooHi, { roughness: 0.86 });
    k.raw('bund', 'cone', { x0: -px, y0: 0.44, z0: t + 0.4, x1: -px - 0.07, y1: 0.6, z1: t + 0.43, rBot: 0.055, rTop: 0.014, radialSegments: 4 }, C.moss, { roughness: 0.86 });
  }

  // ---- Empat petak sawah tergenang + bibit padi ----
  const centers: Array<[number, number]> = [[-4.25, -4.25], [4.25, -4.25], [-4.25, 4.25], [4.25, 4.25]];
  for (const [cx, cz] of centers) {
    // air jernih
    k.box('water', cx, 0.29, cz, 7.36, 0.07, 7.36, C.water, { glass: true, opacity: 0.64, roughness: 0.22, bevel: 0.02 });
    k.box('water', cx, 0.33, cz, 7.0, 0.025, 7.0, C.waterHi, { glass: true, opacity: 0.34, roughness: 0.18, bevel: 0.01 });
    // bibit padi berbaris
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
      const px = cx - 2.65 + r * 1.76 + (c % 2 ? 0.16 : 0);
      const pz = cz - 2.65 + c * 1.76 + (r % 2 ? 0.12 : 0);
      for (let j = 0; j < 3; j++) {
        const a = (j * Math.PI * 2) / 3 + r * 0.4;
        const h = 0.34 + ((r + c + j) % 3) * 0.075;
        k.raw('rice', 'cone', { x0: px + Math.cos(a) * 0.09, y0: 0.3, z0: pz + Math.sin(a) * 0.09, x1: px + Math.cos(a) * 0.2, y1: 0.3 + h, z1: pz + Math.sin(a) * 0.2, rBot: 0.036, rTop: 0.009, radialSegments: 3 }, j === 0 ? C.bambooHi : C.bamboo, { roughness: 0.86 });
      }
      if ((r + c) % 2 === 0) k.ell('rice', px, 0.3 + 0.48, pz, 0.09, 0.045, 0.09, C.moss, { radialSegs: 5, heightSegs: 3, roughness: 0.86 });
    }
  }

  // ---- Pintu air kayu & parit kecil ----
  k.box('sluice', 1.0, 0.44, -4.3, 0.22, 0.5, 1.9, C.wood, { bevel: 0.03, roughness: 0.84 });
  for (const pz of [-5.1, -3.5]) k.timber('sluice', 1.0, 0.48, pz, 0.24, 0.72, 0.24, C.woodLo);
  k.box('sluice', 1.0, 0.58, -4.3, 0.08, 0.08, 1.45, C.steel, { bevel: 0.02, metalness: 0.8, roughness: 0.25 });
  k.box('sluice', 1.0, 0.7, -4.3, 0.14, 0.26, 0.36, C.woodLo, { bevel: 0.025, roughness: 0.84 });
  k.box('water', 1.58, 0.36, -4.3, 1.1, 0.05, 0.9, C.water, { glass: true, opacity: 0.58, roughness: 0.22 });

  // ---- Orang-orangan sawah ----
  const sx = 5.35, sz = 5.15;
  k.timber('scarecrow', sx, 0.62, sz, 0.11, 1.12, 0.11, C.woodLo);
  k.timber('scarecrow', sx, 0.86, sz, 1.08, 0.1, 0.1, C.wood);
  // jas jerami
  k.box('scarecrow', sx, 0.7, sz, 0.74, 0.48, 0.16, C.thatch, { bevel: 0.06, roughness: 0.94 });
  for (let i = 0; i < 5; i++) k.raw('scarecrow', 'cone', { x0: sx - 0.32 + i * 0.16, y0: 0.5, z0: sz + 0.02, x1: sx - 0.36 + i * 0.18, y1: 0.26, z1: sz + 0.02, rBot: 0.045, rTop: 0.02, radialSegments: 4 }, C.thatchLo, { roughness: 0.94 });
  k.ell('scarecrow', sx, 1.02, sz, 0.18, 0.2, 0.17, C.paper, { radialSegs: 9, heightSegs: 6, roughness: 0.88 });
  k.jingasa('scarecrow', sx, 1.2, sz, 0.72, C.thatchLo);
  k.pbox('scarecrow', sx - 0.07, 1.04, sz + 0.17, 0.035, 0.035, 0.02, C.ink);
  k.pbox('scarecrow', sx + 0.07, 1.04, sz + 0.17, 0.035, 0.035, 0.02, C.ink);
  // pita merah berkibar di lengan
  for (let i = 0; i < 3; i++) k.pbox('scarecrow', sx + 0.5 + i * 0.16, 0.84 - i * 0.06, sz, 0.15, 0.11, 0.025, C.crimson, { rot: [0, 0, 0.25 * i], roughness: 0.86 });
  // ayunan padi di tepi (sedikit berbeda warna)
  for (const [px, pz] of [[-6.55, 6.4], [-6.2, 6.65], [6.6, -6.4], [6.3, -6.65]] as Array<[number, number]>) {
    k.raw('rice', 'cone', { x0: px, y0: 0.25, z0: pz, x1: px + 0.1, y1: 0.95, z1: pz + 0.05, rBot: 0.085, rTop: 0.018, radialSegments: 4 }, C.bambooHi, { roughness: 0.86 });
  }

  const a = idleAsset(k, mkId('structure.resource_field'), 'structure.resource_field', 'Lahan Sumber Daya', 'building', [
    { part: 'scarecrow', axis: 'rotZ', amp: 0.07, freq: 0.9 },
    { part: 'rice', axis: 'rotZ', amp: 0.025, freq: 1.2 },
  ]);
  return fitAndGround(a, [17.2, 1.2, 17.2], { ground: true }) && a;
}

export function buildStructures(themeId: string): P[] {
  return [
    buildMainGate(themeId), buildCommandHq(themeId), buildDefenseTower(themeId), buildBarracks(themeId),
    buildQuarters(themeId), buildSupplyDepot(themeId), buildWorkshop(themeId), buildTradePost(themeId),
    buildForwardPost(themeId), buildBridge(themeId), buildResourceField(themeId),
  ];
}
