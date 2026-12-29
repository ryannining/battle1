import { V4Kit, shade, mixHex, rng, type P, type MatOpts } from '../v4/kit.ts';
export { shade };
export type { P };

/** Palet khas Kerajaan Nobunaga: lak merah, zirah besi, emas, kawara biru-gelap, kertas washi. */
export const C = {
  lacquer: '#8f1e1a',
  lacquerHi: '#b2352b',
  lacquerLo: '#611310',
  crimson: '#a92024',
  crimsonLo: '#711419',
  indigo: '#223a5e',
  indigoLo: '#152640',
  iron: '#343942',
  ironHi: '#59616e',
  ironLo: '#1e2229',
  steel: '#aab4c0',
  steelHi: '#dbe3ec',
  steelLo: '#68727f',
  gold: '#d7a43a',
  goldHi: '#f2cc6b',
  goldLo: '#9b6f1f',
  wood: '#6b4423',
  woodHi: '#94653a',
  woodLo: '#3f2715',
  woodPale: '#b08a58',
  plaster: '#e9e1cd',
  plasterLo: '#c9bfa7',
  roof: '#2f3c48',
  roofHi: '#425464',
  roofLo: '#1d2731',
  stone: '#7c807a',
  stoneHi: '#9da29a',
  stoneLo: '#555a57',
  thatch: '#b69758',
  thatchLo: '#80683a',
  bamboo: '#7f9b4d',
  bambooHi: '#a9c16e',
  bambooLo: '#4d6330',
  paper: '#f0e7d2',
  ink: '#25211d',
  skin: '#d7a47b',
  skinLo: '#b07d57',
  hair: '#241b17',
  horse: '#5b3a22',
  horseHi: '#7d5534',
  horseLo: '#362112',
  horseBlack: '#2c2622',
  horseWhite: '#d8d0c0',
  pink: '#f2a9bd',
  pinkHi: '#fbd4df',
  pinkLo: '#c66f8b',
  maple: '#c64822',
  mapleHi: '#e87932',
  mapleLo: '#863015',
  pine: '#2e5c3b',
  pineHi: '#4d8151',
  pineLo: '#1a3a25',
  moss: '#6d8f3d',
  water: '#3d8593',
  waterHi: '#67b3bf',
  fire: '#ff7a1e',
  fireHi: '#ffd45a',
  smoke: '#c9c6be',
  white: '#f5f1e6',
  black: '#191716',
};

export const MON = ['char.melee', 'char.guard', 'char.heavy_melee', 'char.ranged', 'char.precision_ranged',
  'char.explosive_ranged', 'char.special_ranged', 'char.fast_assault', 'char.mobile_skirmisher', 'support.field_medic'];

const NB_AUTO_TEX: Record<string, NonNullable<MatOpts['texture']>> = {
  [C.stone]:     { kind: 'stone', scale: 2.4, strength: 0.74, bump: 0.84 },
  [C.stoneHi]:   { kind: 'stone', scale: 2.4, strength: 0.68, bump: 0.78 },
  [C.stoneLo]:   { kind: 'stone', scale: 2.4, strength: 0.76, bump: 0.84 },
  [C.plaster]:   { kind: 'plaster', scale: 2.2, strength: 0.46, bump: 0.52 },
  [C.plasterLo]: { kind: 'plaster', scale: 2.2, strength: 0.54, bump: 0.58 },
  [C.roof]:      { kind: 'roof_tile', scale: 1.5, strength: 0.72, bump: 0.86 },
  [C.roofHi]:    { kind: 'roof_tile', scale: 1.5, strength: 0.68, bump: 0.82 },
  [C.roofLo]:    { kind: 'roof_tile', scale: 1.5, strength: 0.74, bump: 0.86 },
  [C.wood]:      { kind: 'wood_plank', scale: 2.0, strength: 0.64, bump: 0.68 },
  [C.woodHi]:    { kind: 'wood_plank', scale: 2.0, strength: 0.60, bump: 0.64 },
  [C.woodLo]:    { kind: 'wood_plank', scale: 2.0, strength: 0.68, bump: 0.70 },
  [C.woodPale]:  { kind: 'wood_plank', scale: 2.0, strength: 0.60, bump: 0.62 },
  [C.thatch]:    { kind: 'thatch', scale: 1.6, strength: 0.70, bump: 0.76 },
  [C.thatchLo]:  { kind: 'thatch', scale: 1.6, strength: 0.72, bump: 0.78 },
};

/** Kit tema. Extend V4Kit dengan bentuk khas era Sengoku. */
export class NobuKit extends V4Kit {
  constructor() {
    super({
      iron: C.iron, ironLo: C.ironLo, darkSteel: C.ironHi,
      accent: C.gold, accentHi: C.goldHi, gold: C.gold,
      glow: C.fire, smoke: C.smoke, white: C.white, glassDark: C.water,
    });
  }

  override raw(part: string, kind: string, fields: P, color: string, o: MatOpts = {}): P {
    const isArch = (kind === 'box' || kind === 'beveledBox' || kind === 'taperedBox' || kind === 'extrude' || kind === 'cylinder') &&
      /wall|tower|gate|keep|castle|house|bridge|bastion|barracks|depot|granary|forge|workshop|market|camp|palace|hq|pad|floor|base|plinth|roof|barricade|fence|palisade/i.test(part);
    const autoTex = isArch && !o.texture && !o.emissive && !o.glass ? NB_AUTO_TEX[color] : undefined;
    return super.raw(part, kind, fields, color, autoTex ? { ...o, texture: autoTex } : o);
  }

  /** Atap kastil Jepang: eaves lebar, bidang melengkung bertingkat, ridge + shachihoko emas. Ridge sepanjang X. */
  jpRoofX(part: string, cx: number, yBase: number, cz: number, width: number, depth: number, rise: number,
    o: { overhang?: number; color?: string; steps?: number; finials?: boolean; ridge?: boolean; gable?: boolean; cap?: string } = {}): void {
    const over = o.overhang ?? Math.max(0.35, depth * 0.16);
    const cap = o.cap ?? C.gold;
    const w = width + over * 2;
    const d = depth + over * 2;
    const steps = o.steps ?? 7;
    const color = o.color ?? C.roof;
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      // Lebar penuh di bawah, menyempit ke ridge dengan lengkung cekung khas kawara Jepang.
      const dd = d * Math.pow(1 - t, 0.78) * 0.94 + d * 0.06;
      const ww = w * (1 - Math.pow(t, 4) * 0.035);
      const yy = yBase + rise * Math.pow(t, 1.22);
      const th = (rise / steps) * 1.28 + 0.05;
      this.box(part, cx, yy + th / 2, cz, ww, th, dd, shade(color, (t - 0.5) * 0.12), { bevel: 0.03, roughness: 0.68, metalness: 0.18 });
      // Garis genteng horizontal (sedikit menonjol) agar terbaca sebagai kawara.
      if (i > 0) this.pbox(part, cx, yy + 0.015, cz, ww + 0.05, 0.055, dd + 0.05, shade(color, -0.22), { roughness: 0.7 });
    }
    // Eaves upturn: balok sudut terangkat di keempat ujung.
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      this.box(part, cx + sx * (w / 2 - 0.12), yBase + 0.2, cz + sz * (d / 2 - 0.12), 0.55, 0.2, 0.55, shade(color, 0.16),
        { bevel: 0.05, rot: [0, 0, sx * 0.16], roughness: 0.65, metalness: 0.2 });
      this.ell(part, cx + sx * (w / 2 - 0.04), yBase + 0.38, cz + sz * (d / 2 - 0.04), 0.12, 0.12, 0.12, C.gold, { radialSegs: 6, heightSegs: 4, metalness: 0.6, roughness: 0.35 });
    }
    // Ridge cap dan hiasan punggung atap.
    if (o.ridge !== false) {
      this.box(part, cx, yBase + rise + 0.12, cz, w * 0.96, 0.2, 0.34, shade(color, 0.25), { bevel: 0.06, metalness: 0.3, roughness: 0.45 });
      this.pbox(part, cx, yBase + rise + 0.25, cz, w * 0.7, 0.07, 0.15, cap, { metalness: 0.6, roughness: 0.35 });
    }
    if (o.finials !== false) {
      for (const sx of [-1, 1]) {
        const fx = cx + sx * (w * 0.46);
        this.ell(part, fx, yBase + rise + 0.3, cz, 0.18, 0.2, 0.18, C.gold, { radialSegs: 7, heightSegs: 5, metalness: 0.65, roughness: 0.32 });
        this.raw(part, 'cone', { x0: fx, y0: yBase + rise + 0.38, z0: cz, x1: fx + sx * 0.18, y1: yBase + rise + 0.78, z1: cz, rBot: 0.13, rTop: 0.025, radialSegments: 6 }, C.goldHi, { metalness: 0.65, roughness: 0.3 });
      }
    }
    // Gable end (segitiga bertingkat) supaya sisi samping tidak kosong.
    if (o.gable !== false) {
      for (const sx of [-1, 1]) {
        for (let j = 0; j < 4; j++) {
          const t = j / 4;
          this.pbox(part, cx + sx * (width / 2 + 0.02), yBase + rise * (t + 0.12), cz, 0.08, rise * 0.24, depth * (0.72 - t * 0.45), C.plaster, { roughness: 0.85 });
        }
      }
    }
  }

  /** Atap kastil Jepang dengan ridge sepanjang Z (bidang miring ke ±X). */
  jpRoofZ(part: string, cx: number, yBase: number, cz: number, width: number, depth: number, rise: number,
    o: { overhang?: number; color?: string; steps?: number; finials?: boolean } = {}): void {
    const over = o.overhang ?? Math.max(0.35, width * 0.16);
    const w = width + over * 2;
    const d = depth + over * 2;
    const steps = o.steps ?? 7;
    const color = o.color ?? C.roof;
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const ww = w * Math.pow(1 - t, 0.78) * 0.94 + w * 0.06;
      const dd = d * (1 - Math.pow(t, 4) * 0.035);
      const yy = yBase + rise * Math.pow(t, 1.22);
      const th = (rise / steps) * 1.28 + 0.05;
      this.box(part, cx, yy + th / 2, cz, ww, th, dd, shade(color, (t - 0.5) * 0.12), { bevel: 0.03, roughness: 0.68, metalness: 0.18 });
      if (i > 0) this.pbox(part, cx, yy + 0.015, cz, ww + 0.05, 0.055, dd + 0.05, shade(color, -0.22), { roughness: 0.7 });
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      this.box(part, cx + sx * (w / 2 - 0.12), yBase + 0.2, cz + sz * (d / 2 - 0.12), 0.55, 0.2, 0.55, shade(color, 0.16),
        { bevel: 0.05, rot: [0, 0, sx * 0.16], roughness: 0.65, metalness: 0.2 });
      this.ell(part, cx + sx * (w / 2 - 0.04), yBase + 0.38, cz + sz * (d / 2 - 0.04), 0.12, 0.12, 0.12, C.gold, { radialSegs: 6, heightSegs: 4, metalness: 0.6, roughness: 0.35 });
    }
    this.box(part, cx, yBase + rise + 0.12, cz, 0.34, 0.2, d * 0.96, shade(color, 0.25), { bevel: 0.06, metalness: 0.3, roughness: 0.45 });
    this.pbox(part, cx, yBase + rise + 0.25, cz, 0.15, 0.07, d * 0.7, C.gold, { metalness: 0.6, roughness: 0.35 });
    if (o.finials !== false) {
      for (const sz of [-1, 1]) {
        const fz = cz + sz * (d * 0.46);
        this.ell(part, cx, yBase + rise + 0.3, fz, 0.18, 0.2, 0.18, C.gold, { radialSegs: 7, heightSegs: 5, metalness: 0.65, roughness: 0.32 });
        this.raw(part, 'cone', { x0: cx, y0: yBase + rise + 0.38, z0: fz, x1: cx, y1: yBase + rise + 0.78, z1: fz + sz * 0.18, rBot: 0.13, rTop: 0.025, radialSegments: 6 }, C.goldHi, { metalness: 0.65, roughness: 0.3 });
      }
    }
  }

  /** Kabuto + shikoro + maedate tanduk emas. Dipasang di part head. */
  kabuto(part: string, cx: number, cy: number, cz: number, s = 1, o: { horns?: boolean; crest?: 'sun' | 'crescent' | 'none'; mask?: boolean; color?: string; gold?: string; brim?: boolean } = {}): void {
    const col = o.color ?? C.iron;
    const gold = o.gold ?? C.gold;
    // mangkuk kabuto
    this.ell(part, cx, cy + 0.04 * s, cz, 0.2 * s, 0.17 * s, 0.2 * s, col, { radialSegs: 10, heightSegs: 6, metalness: 0.55, roughness: 0.38 });
    this.ell(part, cx, cy - 0.015 * s, cz, 0.215 * s, 0.085 * s, 0.215 * s, col, { radialSegs: 10, heightSegs: 5, metalness: 0.55, roughness: 0.38 });
    if (o.brim !== false) {
      this.torus(part, cx, cy - 0.055 * s, cz, 0.205 * s, 0.035 * s, shade(col, 0.18), { metalness: 0.55, roughness: 0.35 });
    }
    // shikoro (pelindung leher bertingkat, terbuka di depan)
    for (let i = 0; i < 3; i++) {
      const w = (0.36 + i * 0.06) * s;
      const yy = cy - 0.09 * s - i * 0.065 * s;
      this.box(part, cx, yy, cz - 0.035 * s, w, 0.055 * s, 0.24 * s, shade(col, i % 2 ? -0.08 : 0.05), { bevel: 0.02, roughness: 0.45, metalness: 0.45 });
      for (const sx of [-1, 1]) {
        this.box(part, cx + sx * (w * 0.44), yy, cz + 0.03 * s, 0.07 * s, 0.06 * s, 0.18 * s, shade(C.lacquer, i % 2 ? 0.05 : -0.08), { bevel: 0.015, roughness: 0.55 });
      }
    }
    // pelat depan + mon emas
    this.box(part, cx, cy + 0.045 * s, cz + 0.185 * s, 0.16 * s, 0.13 * s, 0.05 * s, gold, { bevel: 0.02, metalness: 0.65, roughness: 0.3 });
    // maedate tanduk bulan sabit / matahari
    if (o.horns) {
      for (const sx of [-1, 1]) {
        this.tube(part, [
          [cx + sx * 0.05 * s, cy + 0.13 * s, cz + 0.17 * s, 0.04 * s],
          [cx + sx * 0.15 * s, cy + 0.31 * s, cz + 0.17 * s, 0.038 * s],
          [cx + sx * 0.26 * s, cy + 0.47 * s, cz + 0.13 * s, 0.036 * s],
        ], gold, { radialSegments: 6, metalness: 0.65, roughness: 0.3 });
      }
      this.ell(part, cx, cy + 0.12 * s, cz + 0.22 * s, 0.075 * s, 0.075 * s, 0.035 * s, C.lacquerHi, { radialSegs: 8, heightSegs: 4, metalness: 0.3, roughness: 0.45 });
      this.ell(part, cx, cy + 0.12 * s, cz + 0.245 * s, 0.04 * s, 0.04 * s, 0.025 * s, C.goldHi, { radialSegs: 6, heightSegs: 4, metalness: 0.6 });
    } else if (o.crest === 'crescent') {
      for (const sx of [-1, 1]) {
        this.tube(part, [
          [cx + sx * 0.03 * s, cy + 0.11 * s, cz + 0.18 * s, 0.025 * s],
          [cx + sx * 0.12 * s, cy + 0.23 * s, cz + 0.18 * s, 0.024 * s],
        ], gold, { radialSegments: 5, metalness: 0.65 });
      }
    } else if (o.crest !== 'none') {
      this.ell(part, cx, cy + 0.13 * s, cz + 0.2 * s, 0.055 * s, 0.055 * s, 0.025 * s, gold, { radialSegs: 8, heightSegs: 4, metalness: 0.65 });
    }
    // menpo (topeng muka) + mata celah
    if (o.mask !== false) {
      this.box(part, cx, cy - 0.1 * s, cz + 0.15 * s, 0.21 * s, 0.13 * s, 0.09 * s, C.lacquer, { bevel: 0.025, roughness: 0.5 });
      this.pbox(part, cx - 0.055 * s, cy - 0.075 * s, cz + 0.2 * s, 0.05 * s, 0.022 * s, 0.02 * s, C.black);
      this.pbox(part, cx + 0.055 * s, cy - 0.075 * s, cz + 0.2 * s, 0.05 * s, 0.022 * s, 0.02 * s, C.black);
    }
  }

  /** Topi jingasa ashigaru (kerucut lebar). */
  jingasa(part: string, cx: number, cy: number, cz: number, s = 1, color = C.ironLo): void {
    this.raw(part, 'cone', { x0: cx, y0: cy - 0.03 * s, z0: cz, x1: cx, y1: cy + 0.2 * s, z1: cz, rBot: 0.29 * s, rTop: 0.045 * s, radialSegments: 10 }, color, { metalness: 0.2, roughness: 0.65 });
    this.torus(part, cx, cy - 0.025 * s, cz, 0.275 * s, 0.03 * s, shade(color, 0.14), { metalness: 0.35 });
    this.ell(part, cx, cy + 0.22 * s, cz, 0.045 * s, 0.04 * s, 0.045 * s, C.gold, { radialSegs: 6, heightSegs: 4, metalness: 0.6 });
  }

  /** Nobori: panji vertikal panjang di tiang. Dipakai sebagai part banner/nobori. */
  nobori(part: string, x: number, yBase: number, z: number, poleH: number, w: number, h: number, color: string, o: { mon?: string; stripe?: string; lean?: number } = {}): void {
    const lean = o.lean ?? 0;
    this.cyl(part, x, yBase, z, 0.045, 0.03, poleH, C.woodLo, { radialSegments: 6, metalness: 0.15 });
    this.ell(part, x, yBase + poleH + 0.035, z, 0.075, 0.075, 0.075, C.gold, { radialSegs: 6, heightSegs: 4, metalness: 0.6 });
    // palang atas
    this.cylBetween(part, x - w * 0.5 - 0.05, yBase + poleH - 0.12, z, x + w * 0.5 + 0.05, yBase + poleH - 0.12, z, 0.025, 0.025, C.woodLo, { radialSegments: 5 });
    const top = yBase + poleH - 0.18;
    const segs = 5;
    for (let i = 0; i < segs; i++) {
      const sy = h / segs;
      const yy = top - sy * (i + 0.5);
      const wave = Math.sin(i * 1.1) * 0.025;
      this.pbox(part, x + w * 0.5 + wave + lean * i * 0.02, yy, z, w + 0.02, sy * 0.96, 0.028, i % 2 === 0 ? color : shade(color, 0.08), { rot: [0, 0, lean * 0.03] });
    }
    const my = top - h * 0.32;
    const mc = o.mon ?? C.paper;
    this.ell(part, x + w * 0.5, my, z + 0.026, w * 0.2, w * 0.2, 0.018, mc, { radialSegs: 8, heightSegs: 4, roughness: 0.6 });
    this.ell(part, x + w * 0.5, my, z + 0.04, w * 0.09, w * 0.09, 0.012, color === C.lacquer ? C.goldHi : C.lacquer, { radialSegs: 6, heightSegs: 4, roughness: 0.5 });
    if (o.stripe) this.pbox(part, x + w * 0.5, top - h * 0.72, z + 0.022, w, h * 0.09, 0.024, o.stripe);
  }

  /** Lentera kertas Andes/washi dengan bingkai kayu dan cahaya emissive. */
  lantern(part: string, x: number, y: number, z: number, s = 1, color = C.fireHi): void {
    this.cyl(part, x, y - 0.02 * s, z, 0.09 * s, 0.075 * s, 0.035 * s, C.woodLo, { radialSegments: 8 });
    this.ell(part, x, y + 0.16 * s, z, 0.115 * s, 0.16 * s, 0.115 * s, color, { radialSegs: 8, heightSegs: 6, emissive: true, emissiveIntensity: 1.5, roughness: 0.6 });
    this.cyl(part, x, y + 0.3 * s, z, 0.085 * s, 0.075 * s, 0.035 * s, C.woodLo, { radialSegments: 8 });
    this.pbox(part, x, y + 0.16 * s, z + 0.11 * s, 0.015 * s, 0.22 * s, 0.015 * s, C.woodLo);
  }

  /** Dinding batu bergaya benteng Jepang (ishigaki), sedikit miring dan bertekstur blok. */
  ishigaki(part: string, cx: number, y0: number, cz: number, wBot: number, dBot: number, wTop: number, dTop: number, h: number, o: { rows?: number; color?: string } = {}): void {
    const rows = o.rows ?? 4;
    const color = o.color ?? C.stone;
    const rh = h / rows;
    for (let r = 0; r < rows; r++) {
      const t = (r + 0.5) / rows;
      const ww = wBot + (wTop - wBot) * t;
      const dd = dBot + (dTop - dBot) * t;
      this.box(part, cx, y0 + rh * (r + 0.5), cz, ww, rh + 0.04, dd, shade(color, (r % 2 ? 0.06 : -0.04)), { bevel: 0.035, roughness: 0.92, metalness: 0.02 });
      const cols = Math.max(3, Math.round(ww / 0.75));
      for (let c = 0; c < cols; c++) {
        const xx = cx - ww / 2 + (ww * (c + 0.5)) / cols;
        const zz = cz + dd / 2 + 0.015;
        this.pbox(part, xx, y0 + rh * (r + 0.5) + (c % 2 ? 0.02 : -0.02), zz, Math.min(0.55, ww / cols * 0.72), rh * 0.62, 0.05, shade(color, c % 2 ? -0.16 : 0.1), { roughness: 0.95 });
      }
    }
  }

  /** Lantai papan kayu dengan celah gelap. */
  plankFloor(part: string, cx: number, y: number, cz: number, w: number, d: number, o: { thick?: number; color?: string; alongZ?: boolean } = {}): void {
    const th = o.thick ?? 0.12;
    const col = o.color ?? C.wood;
    this.box(part, cx, y, cz, w, th, d, shade(col, -0.14), { bevel: 0.025, roughness: 0.85 });
    const n = Math.max(3, Math.round((o.alongZ ? w : d) / 0.38));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      if (o.alongZ) this.pbox(part, cx - w / 2 + w * t, y + th / 2 + 0.02, cz, w / n * 0.82, 0.04, d * 0.965, shade(col, i % 2 ? 0.08 : -0.03), { roughness: 0.8 });
      else this.pbox(part, cx, y + th / 2 + 0.02, cz - d / 2 + d * t, w * 0.965, 0.04, d / n * 0.82, shade(col, i % 2 ? 0.08 : -0.03), { roughness: 0.8 });
    }
  }

  /** Bara/api sederhana dengan inti emissive. */
  flame(part: string, x: number, y: number, z: number, s = 1): void {
    this.raw(part, 'cone', { x0: x, y0: y, z0: z, x1: x, y1: y + 0.65 * s, z1: z, rBot: 0.24 * s, rTop: 0.035 * s, radialSegments: 6 }, C.fire, { emissive: true, emissiveIntensity: 1.9, roughness: 0.6 });
    this.raw(part, 'cone', { x0: x + 0.02 * s, y0: y + 0.02, z0: z + 0.04 * s, x1: x + 0.04 * s, y1: y + 0.42 * s, z1: z + 0.06 * s, rBot: 0.13 * s, rTop: 0.03 * s, radialSegments: 5 }, C.fireHi, { emissive: true, emissiveIntensity: 2.2, roughness: 0.5 });
    for (const sx of [-1, 1]) {
      this.raw(part, 'cone', { x0: x + sx * 0.14 * s, y0: y + 0.02, z0: z - 0.02 * s, x1: x + sx * 0.2 * s, y1: y + 0.32 * s, z1: z - 0.06 * s, rBot: 0.1 * s, rTop: 0.03 * s, radialSegments: 5 }, C.lacquerHi, { emissive: true, emissiveIntensity: 1.7, roughness: 0.6 });
    }
  }

  /** Balok kayu dengan ujung gelap dan paku emas. */
  timber(part: string, cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, color = C.wood, o: MatOpts = {}): P {
    return this.box(part, cx, cy, cz, sx, sy, sz, color, { bevel: 0.025, roughness: 0.86, ...o });
  }
}

/** Saring track animasi agar hanya memuat part yang benar-benar ada di parts[]. */
export function onlyParts(parts: P[], tracks: Record<string, number[]>): Record<string, number[]> {
  const names = new Set(parts.map((p) => p.part));
  const out: Record<string, number[]> = {};
  for (const [k, v] of Object.entries(tracks)) if (names.has(k)) out[k] = v;
  return out;
}

export type ClipKeyInput = {
  t: number;
  rootPos?: [number, number, number];
  parts: Record<string, number[]>;
  hiddenParts?: string[];
  partsVisible?: Record<string, boolean>;
};

export type ClipKeyframe = {
  t: number;
  rootPos: [number, number, number];
  parts: Record<string, number[]>;
  hiddenParts?: string[];
  partsVisible?: Record<string, boolean>;
};

export type Clip = {
  id: string; duration: number; loop: boolean; frames: number;
  keyframes: ClipKeyframe[];
};

/** Buat klip 4-keyframe (atau 3 untuk death) sambil membuang track part yang tidak ada. */
export function makeClip(parts: P[], id: string, duration: number, loop: boolean, keys: ClipKeyInput[]): Clip {
  const names = new Set(parts.map((p) => p.part));
  return {
    id, duration, loop, frames: keys.length,
    keyframes: keys.map((k) => {
      const kf: ClipKeyframe = {
        t: k.t,
        rootPos: k.rootPos ?? [0, 0, 0],
        parts: onlyParts(parts, k.parts),
      };
      if (k.hiddenParts?.length) {
        const hidden = k.hiddenParts.filter((n) => names.has(n));
        if (hidden.length) kf.hiddenParts = hidden;
      }
      if (k.partsVisible) {
        const vis: Record<string, boolean> = {};
        for (const [pName, flag] of Object.entries(k.partsVisible)) {
          if (names.has(pName)) vis[pName] = flag;
        }
        if (Object.keys(vis).length) kf.partsVisible = vis;
      }
      return kf;
    }),
  };
}

/** Animasi idle sinus untuk flora/prop bangunan/fx. */
export function idleAnim(part: string, axis: 'rotX' | 'rotY' | 'rotZ' = 'rotZ', amp = 0.03, freq = 0.7): { name: string; tracks: Array<{ part: string; axis: string; amp: number; freq: number }> } {
  return { name: 'idle', tracks: [{ part, axis, amp, freq }] };
}

/** Cek keseimbangan kurung/angka tidak diperlukan — TypeScript yang menjaga tipe. */
export const R = rng(1568);

export type BoneMap = Record<string, { parent: string | null; pivot: [number, number, number] }>;

/** Hitung ulang pivot bones setelah fitAndGround dengan target meter (skala + geser). */
export function rescaleBones(bones: BoneMap, before: { mnX: number; mxX: number; mnY: number; mxY: number; mnZ: number; mxZ: number }, target: [number, number, number], ground = true): void {
  const w = Math.max(1e-6, before.mxX - before.mnX);
  const h = Math.max(1e-6, before.mxY - before.mnY);
  const d = Math.max(1e-6, before.mxZ - before.mnZ);
  const sx = target[0] / w, sy = target[1] / h, sz = target[2] / d;
  const cx = (before.mnX + before.mxX) / 2, cz = (before.mnZ + before.mxZ) / 2;
  for (const b of Object.values(bones)) {
    const [x, y, z] = b.pivot;
    b.pivot = [(x - cx) * sx, ground ? (y - before.mnY) * sy : y * sy, (z - cz) * sz];
  }
}
