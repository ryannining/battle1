/**
 * Kerajaan Samurai — theme kit (extends shared V4Kit).
 * Palette & materials follow the Japanese Sengoku reference sheet:
 * crimson lacquer armor, gold trim, white plaster walls, dark slate kawara roofs,
 * battered stone bases, wood & indigo cloth.
 */
import {
  V4Kit, shade, mixHex, rng, material, polyRect, polyCircle, polyPolygon,
  polyArch, polyStar, polyStadium, polyAirfoil,
} from '../v4/kit.ts';

export const PAL = {
  lacquer: '#8f2b21',
  lacquerHi: '#b23c2b',
  lacquerDark: '#5f1c16',
  gold: '#d8a53a',
  goldHi: '#f0cf72',
  steel: '#9aa3ad',
  steelHi: '#d5dde4',
  iron: '#3d4249',
  ironLo: '#282c31',
  skin: '#d7a67d',
  skinShade: '#b9865f',
  indigo: '#2c3e5c',
  indigoHi: '#3f5680',
  cloth: '#e8dfcc',
  clothDark: '#c9bfa8',
  wood: '#7b5636',
  woodDark: '#4c3624',
  woodHi: '#9b7147',
  plaster: '#e9e1d0',
  plasterShade: '#cfc5b1',
  stone: '#8f8b81',
  stoneDark: '#6b675f',
  stoneLight: '#aea99c',
  tile: '#39434f',
  tileDark: '#2a323c',
  tileHi: '#4a5766',
  sakura: '#eba5bd',
  sakuraHi: '#f8cddc',
  pine: '#2f5a3e',
  pineHi: '#44765a',
  autumn: '#b2402a',
  autumnHi: '#d9852f',
  dry: '#6e5a46',
  bamboo: '#7a9446',
  bambooHi: '#a4bd64',
  horse: '#5b3b26',
  horseDark: '#3f2a1c',
  horseGrey: '#8b8277',
  white: '#ece6d8',
  fire: '#ffb347',
  ember: '#ff7b2e',
  water: '#4f7f8a',
  moss: '#5b7040',
};

export const TEX = {
  stone: { kind: 'stone', scale: 2.4, strength: 0.55, bump: 0.65 },
  stoneFine: { kind: 'stone', scale: 1.5, strength: 0.45, bump: 0.55 },
  plaster: { kind: 'plaster', scale: 2.2, strength: 0.32, bump: 0.35 },
  tile: { kind: 'roof_tile', scale: 1.4, strength: 0.55, bump: 0.7 },
  wood: { kind: 'wood_plank', scale: 1.2, strength: 0.5, bump: 0.55 },
  woodFine: { kind: 'wood_plank', scale: 0.7, strength: 0.38, bump: 0.42 },
  fabric: { kind: 'fabric', scale: 0.9, strength: 0.42, bump: 0.45 },
  thatch: { kind: 'thatch', scale: 1.0, strength: 0.55, bump: 0.6 },
  metal: { kind: 'metal_panel', scale: 0.6, strength: 0.3, bump: 0.35 },
  cobble: { kind: 'cobble', scale: 1.6, strength: 0.5, bump: 0.5 },
};

export class SamuraiKit extends V4Kit {
  rnd: () => number;
  constructor(seed = 1) {
    super({
      iron: PAL.iron, ironLo: PAL.ironLo, darkSteel: PAL.iron,
      accent: PAL.gold, accentHi: PAL.goldHi, gold: PAL.gold,
      glow: PAL.fire, smoke: '#d8d4cc', white: PAL.white, glassDark: PAL.water,
    });
    this.rnd = rng(seed);
  }

  /** Battered (sloping) stone wall block extruded along Y. Footprint w x d at bottom, taper at top. */
  batteredStone(part: string, cx: number, z0: number, w: number, d: number, y0: number, h: number, color = PAL.stone, slope = 0.82, o: any = {}): void {
    const hw = w * 0.5, hd = d * 0.5;
    const tw = hw * slope, td = hd * slope;
    this.polyExtrude(part, [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]], h, color, {
      axis: 'y', pos: [cx, y0 + h / 2, z0], texture: TEX.stone, roughness: 0.9, metalness: 0.04, ...o,
    });
    // top cap slightly narrower for silhouette
    this.box(part, cx, y0 + h + 0.05, z0, tw * 2 + 0.08, 0.12, td * 2 + 0.08, shade(color, -0.1), { bevel: 0.03, roughness: 0.88, texture: TEX.stoneFine });
  }

  /** Japanese kabuto helmet: bowl, brim, neck guard, optional crest (kuwagata horns / crescent). */
  kabuto(part: string, cx: number, cy: number, cz: number, color: string, o: { scale?: number; crest?: 'horns' | 'crescent' | 'none'; trim?: string; neck?: boolean } = {}): void {
    const s = o.scale ?? 1;
    const trim = o.trim ?? PAL.gold;
    this.polyLathe(part, cx, cz, [
      [0.20 * s, 0.0], [0.205 * s, 0.05 * s], [0.17 * s, 0.15 * s], [0.09 * s, 0.22 * s], [0.02 * s, 0.25 * s],
    ], color, { y0: cy, radialSegments: 12, metalness: 0.35, roughness: 0.45, texture: { kind: 'metal_panel', scale: 0.35, strength: 0.22, bump: 0.25 } });
    // brim (mabizashi)
    this.box(part, cx, cy + 0.02 * s, cz + 0.17 * s, 0.36 * s, 0.045 * s, 0.16 * s, shade(color, -0.18), { bevel: 0.02, metalness: 0.4, roughness: 0.45 });
    this.box(part, cx, cy + 0.055 * s, cz + 0.22 * s, 0.38 * s, 0.035 * s, 0.05 * s, trim, { bevel: 0.012, metalness: 0.65, roughness: 0.32 });
    // gold rivet band
    this.torus(part, cx, cy + 0.025 * s, cz, 0.195 * s, 0.018 * s, trim, { metalness: 0.7, roughness: 0.3 });
    // shikoro neck guard
    if (o.neck !== false) {
      this.box(part, cx, cy - 0.06 * s, cz - 0.10 * s, 0.40 * s, 0.10 * s, 0.22 * s, shade(color, -0.15), { bevel: 0.025, metalness: 0.35, roughness: 0.5 });
      this.box(part, cx, cy - 0.14 * s, cz - 0.14 * s, 0.46 * s, 0.09 * s, 0.22 * s, shade(color, -0.26), { bevel: 0.025, metalness: 0.35, roughness: 0.5 });
      for (const sx of [-1, 1]) {
        this.box(part, cx + sx * 0.22 * s, cy - 0.08 * s, cz - 0.02 * s, 0.09 * s, 0.16 * s, 0.26 * s, shade(color, -0.2), { bevel: 0.02, metalness: 0.35, roughness: 0.5 });
      }
    }
    const crest = o.crest ?? 'crescent';
    if (crest === 'horns') {
      // kuwagata: two sweeping gold horns
      for (const sx of [-1, 1]) {
        this.polySweep(part, polyRect(1, 0.35, 0.12, 2), [
          { x: cx + sx * 0.05 * s, y: cy + 0.19 * s, z: cz + 0.05 * s, sx: 0.05 * s, sy: 0.028 * s, twist: 0 },
          { x: cx + sx * 0.22 * s, y: cy + 0.34 * s, z: cz + 0.07 * s, sx: 0.036 * s, sy: 0.022 * s, twist: 20 },
          { x: cx + sx * 0.34 * s, y: cy + 0.46 * s, z: cz + 0.08 * s, sx: 0.016 * s, sy: 0.014 * s, twist: 45 },
        ], trim, { metalness: 0.75, roughness: 0.3 });
      }
      this.ell(part, cx, cy + 0.23 * s, cz + 0.09 * s, 0.05 * s, 0.06 * s, 0.035 * s, trim, { metalness: 0.75, roughness: 0.3 });
    } else if (crest === 'crescent') {
      // crescent moon maedate
      const pts: [number, number][] = [];
      for (let i = 0; i <= 10; i++) {
        const a = Math.PI * (0.15 + 0.7 * (i / 10));
        pts.push([Math.cos(a) * 0.24 * s, 0.16 * s + Math.sin(a) * 0.24 * s]);
      }
      for (let i = 10; i >= 0; i--) {
        const a = Math.PI * (0.15 + 0.7 * (i / 10));
        pts.push([Math.cos(a) * 0.16 * s, 0.16 * s + Math.sin(a) * 0.16 * s]);
      }
      this.polyExtrude(part, pts, 0.035 * s, trim, { axis: 'z', pos: [cx, cy + 0.18 * s, cz + 0.12 * s], metalness: 0.75, roughness: 0.3 });
    }
  }

  /** Conical jingasa war hat for ashigaru. */
  jingasa(part: string, cx: number, cy: number, cz: number, color = PAL.iron, o: { scale?: number; brim?: string } = {}): void {
    const s = o.scale ?? 1;
    this.polyLathe(part, cx, cz, [
      [0.34 * s, 0.0], [0.33 * s, 0.03 * s], [0.20 * s, 0.12 * s], [0.07 * s, 0.19 * s], [0.02 * s, 0.22 * s],
    ], color, { y0: cy, radialSegments: 12, metalness: 0.25, roughness: 0.6 });
    this.torus(part, cx, cy + 0.015 * s, cz, 0.33 * s, 0.022 * s, o.brim ?? PAL.gold, { metalness: 0.55, roughness: 0.4 });
    this.ell(part, cx, cy + 0.225 * s, cz, 0.045 * s, 0.045 * s, 0.045 * s, PAL.gold, { metalness: 0.6, roughness: 0.35, radialSegs: 8, heightSegs: 4 });
  }

  /** Face with menpo mask. */
  face(part: string, cx: number, cy: number, cz: number, o: { scale?: number; mask?: boolean; maskColor?: string } = {}): void {
    const s = o.scale ?? 1;
    this.ell(part, cx, cy, cz, 0.18 * s, 0.21 * s, 0.19 * s, PAL.skin, { radialSegs: 10, heightSegs: 6, roughness: 0.7 });
    // eyes
    for (const sx of [-1, 1]) {
      this.pbox(part, cx + sx * 0.07 * s, cy + 0.03 * s, cz + 0.17 * s, 0.045 * s, 0.022 * s, 0.02 * s, PAL.ironLo);
    }
    if (o.mask) {
      this.box(part, cx, cy - 0.09 * s, cz + 0.10 * s, 0.30 * s, 0.16 * s, 0.18 * s, o.maskColor ?? PAL.lacquerDark, { bevel: 0.03, metalness: 0.35, roughness: 0.45 });
      for (const sx of [-1, 1]) {
        this.box(part, cx + sx * 0.15 * s, cy - 0.06 * s, cz + 0.16 * s, 0.05 * s, 0.10 * s, 0.06 * s, PAL.gold, { bevel: 0.012, metalness: 0.7, roughness: 0.3 });
      }
    }
  }

  /** Nobori / sashimono vertical banner on a pole. Part name `banner` so engine sway finds it. */
  banner(part: string, x: number, yBase: number, z: number, poleH: number, w: number, h: number, color: string, o: { mon?: string; poleColor?: string; dir?: 1 | -1 } = {}): void {
    const dir = o.dir ?? 1;
    this.cyl(part, x, yBase, z, 0.045, 0.035, poleH, o.poleColor ?? PAL.woodDark, { radialSegments: 6, metalness: 0.2, roughness: 0.7 });
    this.ell(part, x, yBase + poleH + 0.04, z, 0.06, 0.06, 0.06, PAL.gold, { radialSegs: 8, heightSegs: 4, metalness: 0.6, roughness: 0.35 });
    const yy = yBase + poleH - h / 2 - 0.10;
    const n = 4;
    for (let i = 0; i < n; i++) {
      const seg = w / n;
      const xx = x + dir * seg * (i + 0.5);
      this.pbox(part, xx, yy + Math.sin(i * 1.3) * 0.03, z, seg + 0.015, h, 0.035, i % 2 === 0 ? color : shade(color, 0.12), { texture: TEX.fabric });
    }
    // mon disc
    this.polyExtrude(part, polyCircle(w * 0.18, 10), 0.03, o.mon ?? PAL.gold, { axis: 'z', pos: [x + dir * w * 0.5, yy + h * 0.24, z + 0.035], metalness: 0.45, roughness: 0.45 });
    this.pbox(part, x, yy, z - 0.04, 0.06, 0.06, 0.05, PAL.woodDark);
  }

  /** Katana blade in Y-Z plane (thin in X), extending mostly +Z from the grip. */
  katana(part: string, gx: number, gy: number, gz: number, len = 1.05, o: { curve?: number; handle?: number; guard?: string } = {}): void {
    const curve = o.curve ?? 0.14;
    const hlen = o.handle ?? 0.26;
    const guard = o.guard ?? PAL.gold;
    // handle (tsuka), slightly behind grip
    this.cylBetween(part, gx, gy, gz - hlen, gx, gy, gz + 0.02, 0.036, 0.038, PAL.ironLo, { radialSegments: 8, roughness: 0.8 });
    for (let i = 0; i < 4; i++) {
      const zz = gz - hlen + 0.05 + i * 0.06;
      this.pbox(part, gx, gy, zz, 0.085, 0.085, 0.022, i % 2 ? PAL.lacquer : PAL.gold, { rot: [0, 0, 0.4] });
    }
    // tsuba guard
    this.cylBetween(part, gx - 0.012, gy, gz + 0.03, gx + 0.012, gy, gz + 0.03, 0.085, 0.085, guard, { radialSegments: 10, metalness: 0.7, roughness: 0.3 });
    // curved blade: 3 segments rising toward tip
    const segs = 3;
    const sl = len / segs;
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs, t1 = (i + 1) / segs;
      const z0 = gz + 0.04 + len * t0;
      const y0 = gy + curve * t0 * t0 * len;
      const z1 = gz + 0.04 + len * t1;
      const y1 = gy + curve * t1 * t1 * len;
      const ang = Math.atan2(y1 - y0, z1 - z0);
      const segLen = Math.hypot(z1 - z0, y1 - y0);
      const wid = 0.085 - t0 * 0.018;
      this.pbox(part, gx, (y0 + y1) / 2, (z0 + z1) / 2, 0.032, wid, segLen, i === segs - 1 ? PAL.steelHi : PAL.steel, {
        rot: [-ang, 0, 0], metalness: 0.82, roughness: 0.28, texture: { kind: 'metal_panel', scale: 0.3, strength: 0.15, bump: 0.2 },
      });
    }
    // sharp tip
    const ty = gy + curve * len, tz = gz + 0.04 + len;
    this.raw(part, 'cone', { x0: gx, y0: ty, z0: tz, x1: gx, y1: ty + curve * 0.25 * len, z1: tz + 0.16, rBot: 0.044, rTop: 0.01, radialSegments: 6 }, PAL.steelHi, { metalness: 0.82, roughness: 0.26 });
  }

  /** Yari spear pointing along +Z from grip, with steel blade. */
  yari(part: string, gx: number, gy: number, gz: number, o: { back?: number; front?: number; shaft?: string; blade?: string; tassel?: boolean } = {}): void {
    const back = o.back ?? 0.9, front = o.front ?? 1.7;
    this.cylBetween(part, gx, gy, gz - back, gx, gy, gz + front, 0.038, 0.034, o.shaft ?? PAL.woodDark, { radialSegments: 8, roughness: 0.65, texture: TEX.woodFine });
    this.cylBetween(part, gx, gy, gz - back - 0.06, gx, gy, gz - back + 0.03, 0.05, 0.05, PAL.gold, { radialSegments: 8, metalness: 0.6, roughness: 0.35 });
    this.cylBetween(part, gx, gy, gz + front, gx, gy, gz + front + 0.07, 0.06, 0.06, PAL.gold, { radialSegments: 8, metalness: 0.6, roughness: 0.35 });
    this.raw(part, 'cone', { x0: gx, y0: gy, z0: gz + front + 0.05, x1: gx, y1: gy, z1: gz + front + 0.52, rBot: 0.075, rTop: 0.012, radialSegments: 6 }, o.blade ?? PAL.steelHi, { metalness: 0.82, roughness: 0.26 });
    if (o.tassel !== false) {
      this.ell(part, gx, gy - 0.08, gz + front + 0.02, 0.07, 0.11, 0.07, PAL.lacquer, { radialSegs: 8, heightSegs: 4, roughness: 0.85 });
    }
  }

  /** Long yumi bow mounted vertically on shieldL (bow combat). */
  yumi(part: string, x: number, yBottom: number, z: number, h = 1.75, color = PAL.woodDark, o: { lean?: number } = {}): void {
    const lean = o.lean ?? 0.08;
    const pts: Array<[number, number, number, number]> = [
      [x, yBottom, z, 0.036],
      [x - 0.05, yBottom + h * 0.2, z + 0.10, 0.042],
      [x - 0.03, yBottom + h * 0.34, z + 0.16, 0.046],
      [x + lean * 0.4, yBottom + h * 0.5, z + 0.10, 0.046],
      [x + lean, yBottom + h * 0.66, z + 0.16, 0.044],
      [x + 0.05 + lean, yBottom + h * 0.8, z + 0.10, 0.04],
      [x + 0.09 + lean, yBottom + h, z, 0.036],
    ];
    this.tube(part, pts, color, { radialSegments: 7, roughness: 0.55, texture: TEX.woodFine });
    // grip wrap
    this.pbox(part, x + lean * 0.4, yBottom + h * 0.5, z + 0.10, 0.075, 0.22, 0.085, PAL.ironLo, { roughness: 0.8 });
    // string
    const sx0 = x + 0.09 + lean, sy0 = yBottom + h, topx = x, topy = yBottom;
    this.cylBetween(part, topx, topy, z, sx0, sy0, z, 0.02, 0.02, PAL.clothDark, { radialSegments: 4, roughness: 0.9 });
  }

  /** Matchlock teppo (tanegashima) pointing +Z from grip. */
  teppo(part: string, gx: number, gy: number, gz: number, o: { barrel?: number; stock?: string; barrelColor?: string; gold?: boolean; bipod?: boolean } = {}): void {
    const bl = o.barrel ?? 1.25;
    // stock butt behind grip (-Z mass)
    this.box(part, gx, gy - 0.05, gz - 0.34, 0.075, 0.17, 0.62, o.stock ?? PAL.wood, { bevel: 0.025, texture: TEX.woodFine, roughness: 0.6, rot: [0.12, 0, 0] });
    this.box(part, gx, gy + 0.005, gz + 0.08, 0.07, 0.11, 0.55, o.stock ?? PAL.wood, { bevel: 0.02, texture: TEX.woodFine, roughness: 0.6 });
    // barrel
    this.cylBetween(part, gx, gy + 0.035, gz + 0.12, gx, gy + 0.035, gz + 0.12 + bl, 0.045, 0.036, o.barrelColor ?? PAL.iron, { radialSegments: 8, metalness: 0.75, roughness: 0.32 });
    // muzzle ring + front sight
    this.cylBetween(part, gx, gy + 0.035, gz + 0.12 + bl - 0.05, gx, gy + 0.035, gz + 0.12 + bl, 0.055, 0.055, o.barrelColor ?? PAL.iron, { radialSegments: 8, metalness: 0.75, roughness: 0.3 });
    this.pbox(part, gx, gy + 0.095, gz + 0.12 + bl - 0.08, 0.022, 0.05, 0.05, PAL.gold);
    // lock plate + serpentine match
    this.box(part, gx, gy + 0.06, gz + 0.18, 0.085, 0.11, 0.22, o.gold ? PAL.gold : PAL.ironLo, { bevel: 0.015, metalness: 0.65, roughness: 0.4 });
    this.pbox(part, gx + 0.06, gy + 0.12, gz + 0.2, 0.04, 0.14, 0.045, '#b98a3a', { rot: [0.35, 0, 0], metalness: 0.5 });
    if (o.gold) {
      for (let i = 0; i < 3; i++) this.torus(part, gx, gy + 0.035, gz + 0.35 + i * 0.3, 0.052, 0.014, PAL.gold, { rot: [0, 0, Math.PI / 2], metalness: 0.75, roughness: 0.3 });
    }
    if (o.bipod) {
      for (const sx of [-1, 1]) {
        this.cylBetween('bipod', gx, gy + 0.02, gz + 0.7, gx + sx * 0.24, gy - 0.42, gz + 0.78, 0.028, 0.024, PAL.ironLo, { radialSegments: 6, metalness: 0.5 });
      }
    }
    // trigger guard
    this.torus(part, gx, gy - 0.05, gz + 0.08, 0.055, 0.016, PAL.ironLo, { rot: [0, 0, Math.PI / 2] });
  }

  /** Tiled pagoda roof (concave eaves) along X with gold ridge ornaments. */
  samuraiRoofX(part: string, cx: number, yBase: number, cz: number, width: number, depth: number, rise: number, o: { overhang?: number; color?: string; cap?: string; curve?: number; shachi?: boolean } = {}): void {
    const color = o.color ?? PAL.tile;
    this.pagodaRoofX(part, cx, yBase, cz, width, depth, rise, color, {
      cap: o.cap ?? PAL.gold, overhang: o.overhang ?? 0.55, curve: o.curve ?? 0.3, texture: TEX.tile,
    });
    // layered tile edge rows along the two long eaves
    const hd = (depth + (o.overhang ?? 0.55) * 2) * 0.5;
    const w = width + (o.overhang ?? 0.55) * 2;
    for (const sz of [-1, 1]) {
      this.box(part, cx, yBase + 0.06, cz + sz * hd, w + 0.1, 0.12, 0.16, shade(color, -0.18), { bevel: 0.03, metalness: 0.25, roughness: 0.55 });
    }
    if (o.shachi !== false) {
      for (const sx of [-1, 1]) {
        this.ell(part, cx + sx * (w * 0.5), yBase + rise + 0.24, cz, 0.11, 0.18, 0.09, PAL.gold, { radialSegs: 8, heightSegs: 5, metalness: 0.7, roughness: 0.3 });
      }
    }
  }

  /** White plaster wall panel with dark timber frame + stone base foot. */
  plasterWall(part: string, cx: number, cz: number, w: number, d: number, y0: number, h: number, o: any = {}): void {
    this.box(part, cx, y0 + h / 2, cz, w, h, d, PAL.plaster, { bevel: 0.03, texture: TEX.plaster, roughness: 0.82, metalness: 0.02, ...o });
    // timber sill & top beam
    this.box(part, cx, y0 + 0.09, cz, w + 0.08, 0.18, d + 0.08, PAL.woodDark, { bevel: 0.02, texture: TEX.woodFine, roughness: 0.75 });
    this.box(part, cx, y0 + h - 0.09, cz, w + 0.08, 0.18, d + 0.08, PAL.woodDark, { bevel: 0.02, texture: TEX.woodFine, roughness: 0.75 });
  }

  /** Warm paper lantern. */
  lantern(part: string, x: number, y: number, z: number, color = PAL.fire, s = 1): void {
    this.cyl(part, x, y - 0.16 * s, z, 0.012, 0.012, 0.1 * s, PAL.woodDark, { radialSegments: 5 });
    this.ell(part, x, y, z, 0.11 * s, 0.15 * s, 0.11 * s, color, { emissive: true, emissiveIntensity: 1.5, radialSegs: 10, heightSegs: 6 });
    for (const yy of [-0.15, 0.15]) this.cyl(part, x, y + yy * s, z, 0.06 * s, 0.06 * s, 0.035 * s, PAL.ironLo, { radialSegments: 8 });
  }
}
