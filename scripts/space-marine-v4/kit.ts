/**
 * Halo / Space Marine theme kit extending shared V4Kit.
 * Palette faithful to the UNSC RTS reference atlas.
 */
import { V4Kit, polyPolygon, polyRect, shade, mixHex, steamPuffs, type Vec2, type MatOpts } from '../v4/kit.ts';

export const PAL = {
  // Spartan / UNSC armor
  olive: '#5c6645',
  oliveHi: '#78845a',
  oliveLo: '#3d442d',
  oliveDark: '#474f35',
  sage: '#7d8768',
  // Under-suit, joints, steel
  suit: '#2a2d29',
  suitLo: '#191b18',
  steel: '#6f777c',
  steelHi: '#97a0a6',
  steelLo: '#43494d',
  gunmetal: '#3b4045',
  iron: '#26292c',
  // Visor & command gold
  visor: '#d8a62d',
  visorHi: '#f2cf62',
  visorLo: '#8c6614',
  // Concrete & fortress walls
  concrete: '#9fa299',
  concreteHi: '#b9bcb2',
  concreteLo: '#74776f',
  concreteDk: '#585b54',
  // UNSC blue & energy cyan
  unscBlue: '#4d7396',
  unscBlueHi: '#6b96bd',
  unscBlueLo: '#314c66',
  cyan: '#52d6ff',
  cyanSoft: '#8ee6ff',
  cyanDeep: '#1f7ba3',
  // Medic white & red cross
  medicWhite: '#dfe5e8',
  medicShade: '#aeb6bc',
  medicRed: '#c9382b',
  // Canvas, sandbags, crates, wood
  canvas: '#7b805c',
  canvasLo: '#5a5e42',
  canvasHi: '#969b74',
  sandbag: '#c2aa7c',
  sandbagLo: '#968057',
  khaki: '#b29e76',
  wood: '#7a5937',
  woodLo: '#4e3720',
  crate: '#6b734e',
  crateLo: '#4b5236',
  // Industrial / hazard / forge
  amber: '#e88b25',
  amberHot: '#ffba42',
  hazard: '#d8a428',
  smoke: '#cfd2d1',
  // Nature & sandstone rocks
  rock: '#968066',
  rockHi: '#b39e82',
  rockLo: '#6b5944',
  rockDk: '#4c3f30',
  grass: '#5a7840',
  grassHi: '#7da054',
  grassLo: '#3a5028',
  // Alien fauna
  faunaScale: '#8f8a71',
  faunaDark: '#4f4c3d',
  faunaBelly: '#b8b094',
  faunaEye: '#e05a36',
  // Alien / forest tree palettes (used with scripts/tree-v4.mjs)
  barkPine: '#5a412c',
  leafPine: '#2f5d34',
  tipsPine: '#5e9255',
  barkAlien: '#5d4f6d',
  leafAlien: '#76a4d8',
  tipsAlien: '#d9c6f4',
  barkOak: '#5c432c',
  leafOak: '#486f31',
  tipsOak: '#7ba452',
  barkDry: '#5b4534',
  barkSpread: '#4e3c2e',
  leafSpread: '#3e6240',
  tipsSpread: '#74a06c',
  barkStalk: '#4b683b',
  leafStalk: '#4f7d49',
  tipsStalk: '#91b873',
} as const;

export class HaloKit extends V4Kit {
  constructor() {
    super({
      iron: PAL.gunmetal,
      ironLo: PAL.suitLo,
      darkSteel: PAL.steelLo,
      accent: PAL.steel,
      accentHi: PAL.steelHi,
      gold: PAL.visor,
      glow: PAL.cyan,
      smoke: PAL.smoke,
      white: PAL.medicWhite,
      glassDark: '#264d5e',
    });
  }

  /** Sloped armored visor/plate window along Z face. */
  slitWindowZ(part: string, cx: number, cy: number, z: number, w: number, h: number, glowColor: string = PAL.cyan): void {
    this.box(part, cx, cy, z, w + 0.22, h + 0.22, 0.14, PAL.steelLo, { bevel: 0.03, metalness: 0.5, roughness: 0.45 });
    this.pbox(part, cx, cy, z + 0.07, w, h, 0.08, glowColor, { emissive: true, emissiveIntensity: 1.35 });
    if (w >= 1.2) {
      const mullions = Math.max(1, Math.floor(w / 0.85) - 1);
      for (let i = 1; i <= mullions; i++) {
        const mx = cx - w * 0.5 + (w * i) / (mullions + 1);
        this.pbox(part, mx, cy, z + 0.11, 0.08, h + 0.04, 0.06, PAL.steelLo, { metalness: 0.5 });
      }
    }
  }

  /** Sloped armored window along X face. */
  slitWindowX(part: string, x: number, cy: number, cz: number, w: number, h: number, dir = 1, glowColor: string = PAL.cyan): void {
    this.box(part, x, cy, cz, 0.14, h + 0.22, w + 0.22, PAL.steelLo, { bevel: 0.03, metalness: 0.5, roughness: 0.45 });
    this.pbox(part, x + dir * 0.07, cy, cz, 0.08, h, w, glowColor, { emissive: true, emissiveIntensity: 1.35 });
    if (w >= 1.2) {
      const mullions = Math.max(1, Math.floor(w / 0.85) - 1);
      for (let i = 1; i <= mullions; i++) {
        const mz = cz - w * 0.5 + (w * i) / (mullions + 1);
        this.pbox(part, x + dir * 0.11, cy, mz, 0.06, h + 0.04, 0.08, PAL.steelLo, { metalness: 0.5 });
      }
    }
  }

  /** Parabolic satellite radar dish on a short mount, aimed up-forward. */
  radarDish(part: string, cx: number, yBase: number, cz: number, radius = 0.9, mastH = 0.85, yaw = 0.35, tilt = 0.65): void {
    this.cyl(part, cx, yBase, cz, 0.22, 0.18, 0.22, PAL.steelLo, { radialSegments: 8, metalness: 0.55 });
    this.cyl(part, cx, yBase + 0.2, cz, 0.1, 0.085, mastH, PAL.steel, { radialSegments: 8, metalness: 0.6 });
    const dy = yBase + mastH + 0.22;
    this.box(part, cx, dy, cz, 0.34, 0.28, 0.34, PAL.steelLo, { bevel: 0.03, metalness: 0.5 });
    // Dish bowl rotated via tilt around X and yaw around Y
    const dx = Math.sin(yaw) * 0.28;
    const dz = Math.cos(yaw) * 0.28;
    const rings = [
      { y: 0.0, rx: 0.06, rz: 0.06 },
      { y: 0.06, rx: radius * 0.42, rz: radius * 0.42 },
      { y: 0.18, rx: radius * 0.78, rz: radius * 0.78 },
      { y: 0.36, rx: radius, rz: radius },
      { y: 0.41, rx: radius * 0.96, rz: radius * 0.96 },
      { y: 0.22, rx: radius * 0.68, rz: radius * 0.68 },
      { y: 0.08, rx: 0.08, rz: 0.08 },
    ];
    this.raw(part, 'lathe', { pos: [cx + dx, dy + 0.28, cz + dz], rings, radialSegments: 12 }, PAL.concreteHi, {
      rot: [tilt, yaw, 0],
      metalness: 0.45,
      roughness: 0.42,
    });
    // Receiver horn spike + blinking cyan tip
    const tipX = cx + dx + Math.sin(yaw) * Math.sin(tilt) * (radius * 0.72);
    const tipY = dy + 0.28 + Math.cos(tilt) * (radius * 0.72);
    const tipZ = cz + dz + Math.cos(yaw) * Math.sin(tilt) * (radius * 0.72);
    this.cylBetween(part, cx + dx, dy + 0.32, cz + dz, tipX, tipY, tipZ, 0.045, 0.036, PAL.steelLo, { radialSegments: 6, metalness: 0.6 });
    this.ell(part, tipX, tipY, tipZ, 0.075, 0.075, 0.075, PAL.cyan, { emissive: true, emissiveIntensity: 1.5, radialSegs: 6, heightSegs: 4 });
  }

  /** Stacked military olive crate with riveted steel corners. */
  supplyCrate(part: string, cx: number, yBase: number, cz: number, sx: number, sy: number, sz: number, color: string = PAL.crate, rotY = 0): void {
    this.box(part, cx, yBase + sy * 0.5, cz, sx, sy, sz, color, { bevel: 0.04, roughness: 0.72, metalness: 0.18, rot: [0, rotY, 0] });
    this.pbox(part, cx, yBase + sy * 0.5, cz, sx * 1.03, sy * 0.14, sz * 1.03, PAL.steelLo, { metalness: 0.45, rot: [0, rotY, 0] });
    this.pbox(part, cx, yBase + sy * 0.96, cz, sx * 0.96, sy * 0.09, sz * 0.96, shade(color, 0.12), { rot: [0, rotY, 0] });
  }

  /** Vertical fuel/ammo drum barrel. */
  fuelDrum(part: string, cx: number, yBase: number, cz: number, r = 0.28, h = 0.78, color: string = PAL.oliveDark): void {
    this.cyl(part, cx, yBase, cz, r, r, h, color, { radialSegments: 10, roughness: 0.58, metalness: 0.35 });
    for (const f of [0.22, 0.52, 0.85]) {
      this.cyl(part, cx, yBase + h * f - 0.03, cz, r * 1.07, r * 1.07, 0.06, shade(color, -0.18), { radialSegments: 10, metalness: 0.45 });
    }
    this.cyl(part, cx + r * 0.38, yBase + h, cz, 0.05, 0.05, 0.05, PAL.steelHi, { radialSegments: 6, metalness: 0.6 });
  }

  /** Corrugated shipping container with door bars and ribs. */
  isoContainer(part: string, cx: number, yBase: number, cz: number, sx: number, sy: number, sz: number, color: string = PAL.olive): void {
    this.box(part, cx, yBase + sy * 0.5, cz, sx, sy, sz, color, { bevel: 0.05, roughness: 0.62, metalness: 0.4, texture: { kind: 'corrugated', scale: 1.4, strength: 0.65, bump: 0.85 } });
    const ribs = Math.max(3, Math.floor(Math.max(sx, sz) / 0.58));
    if (sx >= sz) {
      for (let i = 0; i < ribs; i++) {
        const rx = cx - sx * 0.42 + (sx * 0.84 * i) / (ribs - 1);
        this.pbox(part, rx, yBase + sy * 0.5, cz, 0.1, sy * 0.86, sz + 0.09, shade(color, -0.15), { metalness: 0.4 });
      }
      // End cargo doors on +X face
      this.pbox(part, cx + sx * 0.5 + 0.04, yBase + sy * 0.5, cz, 0.06, sy * 0.84, sz * 0.84, shade(color, -0.24), { metalness: 0.45 });
      for (const dz of [-sz * 0.14, sz * 0.14]) {
        this.cyl(part, cx + sx * 0.5 + 0.08, yBase + sy * 0.12, cz + dz, 0.04, 0.04, sy * 0.76, PAL.steelHi, { radialSegments: 6, metalness: 0.65 });
      }
    } else {
      for (let i = 0; i < ribs; i++) {
        const rz = cz - sz * 0.42 + (sz * 0.84 * i) / (ribs - 1);
        this.pbox(part, cx, yBase + sy * 0.5, rz, sx + 0.09, sy * 0.86, 0.1, shade(color, -0.15), { metalness: 0.4 });
      }
      this.pbox(part, cx, yBase + sy * 0.5, cz + sz * 0.5 + 0.04, sx * 0.84, sy * 0.84, 0.06, shade(color, -0.24), { metalness: 0.45 });
    }
    // Corner castings
    for (const sxi of [-1, 1]) {
      for (const syi of [0.1, sy - 0.1]) {
        for (const szi of [-1, 1]) {
          this.pbox(part, cx + sxi * (sx * 0.49), yBase + syi, cz + szi * (sz * 0.49), 0.22, 0.22, 0.22, PAL.steelLo, { metalness: 0.6 });
        }
      }
    }
  }

  /** Stacked khaki sandbag course running along X. */
  sandbagRowX(part: string, x0: number, x1: number, yBase: number, cz: number, rows = 4, bagD = 0.52, bagH = 0.26): void {
    const span = x1 - x0;
    for (let r = 0; r < rows; r++) {
      const n = Math.max(2, Math.round(span / 0.78));
      const off = r % 2 === 1 ? (span / n) * 0.42 : 0;
      const wShrink = r * 0.04;
      for (let i = 0; i < n; i++) {
        const bx = x0 + (span * (i + 0.5)) / n + off;
        if (bx < x0 + 0.15 || bx > x1 - 0.15) continue;
        const c = (i + r) % 2 === 0 ? PAL.sandbag : shade(PAL.sandbag, -0.09);
        this.ell(part, bx, yBase + r * bagH * 0.86 + bagH * 0.5, cz + (r % 2 ? 0.04 : -0.04),
          (span / n) * 0.52 - wShrink * 0.3, bagH * 0.54, bagD * (0.5 - r * 0.04), c, {
            radialSegs: 8, heightSegs: 5, roughness: 0.92, metalness: 0.02, texture: { kind: 'fabric', scale: 0.9, strength: 0.52, bump: 0.55 },
          });
      }
    }
  }

  /** Steel Czech hedgehog anti-tank X-trap. */
  hedgehog(part: string, cx: number, yBase: number, cz: number, size = 1.05): void {
    const s = size * 0.5;
    const h = size * 0.52;
    this.cylBetween(part, cx - s, yBase, cz - s * 0.7, cx + s, yBase + size * 0.92, cz + s * 0.7, 0.075, 0.075, PAL.steelLo, { radialSegments: 6, metalness: 0.65 });
    this.cylBetween(part, cx + s, yBase, cz - s * 0.7, cx - s, yBase + size * 0.92, cz + s * 0.7, 0.075, 0.075, PAL.steel, { radialSegments: 6, metalness: 0.65 });
    this.cylBetween(part, cx, yBase, cz + s * 0.95, cx, yBase + size * 0.92, cz - s * 0.95, 0.075, 0.075, PAL.gunmetal, { radialSegments: 6, metalness: 0.65 });
    this.box(part, cx, yBase + h * 0.88, cz, 0.24, 0.24, 0.24, PAL.steelLo, { bevel: 0.03, metalness: 0.7 });
  }

  /** UNSC slate-blue flag on steel pole (name part 'flag' for wind sway). */
  unscFlag(part: string, x: number, yPoleBase: number, z: number, poleH: number, w: number, h: number): void {
    this.cyl(part, x, yPoleBase, z, 0.06, 0.04, poleH, PAL.steelHi, { radialSegments: 8, metalness: 0.65 });
    this.ell(part, x, yPoleBase + poleH + 0.06, z, 0.1, 0.1, 0.1, PAL.visor, { radialSegs: 8, heightSegs: 5, metalness: 0.7 });
    const yy = yPoleBase + poleH - h * 0.5 - 0.1;
    for (let i = 0; i < 4; i++) {
      const seg = w / 4;
      const xx = x + seg * (i + 0.5);
      const wave = Math.sin(i * 1.45) * 0.055;
      this.pbox(part, xx, yy + wave, z, seg + 0.03, h * (1 - i * 0.06), 0.045,
        i % 2 === 0 ? PAL.unscBlue : PAL.unscBlueHi, { rot: [0, (i - 1.5) * 0.09, 0], roughness: 0.8 });
    }
    // White UNSC chevron/eagle stripe
    this.pbox(part, x + w * 0.36, yy + 0.02, z + 0.035, w * 0.38, h * 0.18, 0.03, PAL.medicWhite);
    this.pbox(part, x + w * 0.36, yy + 0.02, z - 0.035, w * 0.38, h * 0.18, 0.03, PAL.medicWhite);
  }

  /** Hazard caution stripe bar along X. */
  hazardBandX(part: string, cx: number, cy: number, cz: number, width: number, h = 0.22, d = 0.12): void {
    const n = Math.max(4, Math.round(width / 0.55));
    const sw = width / n;
    for (let i = 0; i < n; i++) {
      const xx = cx - width * 0.5 + sw * (i + 0.5);
      this.pbox(part, xx, cy, cz, sw + 0.01, h, d, i % 2 === 0 ? PAL.hazard : PAL.suitLo, { roughness: 0.65 });
    }
  }

  /** Steel lattice truss leg/cross between two points. */
  trussBrace(part: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r = 0.09): void {
    this.cylBetween(part, x0, y0, z0, x1, y1, z1, r, r, PAL.steelLo, { radialSegments: 6, metalness: 0.55, roughness: 0.5 });
  }

  /** Emissive cyan beacon globe on short steel plinth. */
  beacon(part: string, cx: number, yBase: number, cz: number, r = 0.18, color: string = PAL.cyan): void {
    this.cyl(part, cx, yBase, cz, r * 1.15, r * 0.85, 0.16, PAL.steelLo, { radialSegments: 8, metalness: 0.6 });
    this.ell(part, cx, yBase + 0.16 + r * 0.85, cz, r, r * 0.9, r, color, { emissive: true, emissiveIntensity: 1.65, radialSegs: 8, heightSegs: 5 });
  }

  /** Armored Space Marine / Spartan helmet (Mk.VI silhouette with gold visor + sun brim). */
  spartanHelmet(part: string, cx: number, yCenter: number, cz: number, scale = 1.0, armorColor: string = PAL.olive, visorColor: string = PAL.visor, isMedic = false): void {
    const s = scale;
    // Neck seal
    this.cyl(part, cx, yCenter - 0.18 * s, cz, 0.095 * s, 0.09 * s, 0.12 * s, PAL.suit, { radialSegments: 8 });
    // Main dome via polyLathe for crisp armored contour
    this.polyLathe(part, cx, cz, [
      [0.145 * s, -0.10 * s],
      [0.175 * s, -0.02 * s],
      [0.182 * s, 0.07 * s],
      [0.162 * s, 0.145 * s],
      [0.105 * s, 0.195 * s],
      [0.04 * s, 0.212 * s],
    ], armorColor, { y0: yCenter, radialSegments: 10, roughness: 0.45, metalness: 0.38 });
    // Jaw / chin guard projecting slightly +Z
    this.box(part, cx, yCenter - 0.075 * s, cz + 0.115 * s, 0.24 * s, 0.12 * s, 0.17 * s, shade(armorColor, -0.06), { bevel: 0.028 * s, roughness: 0.46, metalness: 0.35 });
    // Iconic gold/reflective visor curved across front
    this.box(part, cx, yCenter + 0.028 * s, cz + 0.15 * s, 0.255 * s, 0.11 * s, 0.10 * s, visorColor, {
      bevel: 0.024 * s,
      metalness: isMedic ? 0.45 : 0.85,
      roughness: isMedic ? 0.35 : 0.18,
      top: shade(visorColor, 0.24),
      bot: shade(visorColor, -0.22),
    });
    // Angled brow sun-visor brim
    this.box(part, cx, yCenter + 0.11 * s, cz + 0.13 * s, 0.275 * s, 0.055 * s, 0.17 * s, shade(armorColor, 0.1), { bevel: 0.02 * s, rot: [0.16, 0, 0], roughness: 0.45, metalness: 0.4 });
    // Top central ridge crest
    this.box(part, cx, yCenter + 0.195 * s, cz - 0.01 * s, 0.09 * s, 0.05 * s, 0.27 * s, isMedic ? PAL.medicWhite : shade(armorColor, 0.14), { bevel: 0.015 * s, metalness: 0.4 });
    // Side ear cheek pods
    for (const sx of [-1, 1]) {
      this.box(part, cx + sx * 0.168 * s, yCenter + 0.01 * s, cz - 0.02 * s, 0.055 * s, 0.11 * s, 0.16 * s, shade(armorColor, -0.14), { bevel: 0.015 * s, metalness: 0.4 });
    }
    if (isMedic) {
      // Red cross forehead badge
      this.pbox(part, cx, yCenter + 0.145 * s, cz + 0.185 * s, 0.08 * s, 0.028 * s, 0.025 * s, PAL.medicRed);
      this.pbox(part, cx, yCenter + 0.145 * s, cz + 0.185 * s, 0.028 * s, 0.08 * s, 0.025 * s, PAL.medicRed);
    }
  }

  /** Chunky Halo armored torso with chest plate, backpack thruster & belt. */
  spartanTorso(part: string, cx: number, yBottom: number, cz: number, scale = 1.0, armorColor: string = PAL.olive, trimColor: string = PAL.steelLo, isMedic = false): void {
    const s = scale;
    // Inner dark undersuit waist
    this.cyl(part, cx, yBottom, cz, 0.15 * s, 0.165 * s, 0.22 * s, PAL.suit, { radialSegments: 8, roughness: 0.72 });
    // Tactical waist belt + pouches
    this.box(part, cx, yBottom + 0.06 * s, cz, 0.36 * s, 0.10 * s, 0.25 * s, trimColor, { bevel: 0.02 * s, metalness: 0.4 });
    for (const sx of [-1, 1]) {
      this.box(part, cx + sx * 0.19 * s, yBottom + 0.06 * s, cz + 0.05 * s, 0.08 * s, 0.11 * s, 0.12 * s, shade(armorColor, -0.15), { bevel: 0.018 * s });
    }
    // Broad sculpted chest armor
    this.taper(part, cx, yBottom + 0.17 * s, cz, 0.34 * s, 0.24 * s, 0.46 * s, 0.29 * s, 0.34 * s, armorColor, { roughness: 0.45, metalness: 0.38 });
    // Raised breastplate pectoral panels (+Z)
    this.box(part, cx, yBottom + 0.37 * s, cz + 0.14 * s, 0.38 * s, 0.21 * s, 0.11 * s, shade(armorColor, 0.1), { bevel: 0.028 * s, roughness: 0.44, metalness: 0.4 });
    // Collar gorget rim
    this.box(part, cx, yBottom + 0.50 * s, cz + 0.02 * s, 0.30 * s, 0.08 * s, 0.24 * s, shade(armorColor, -0.12), { bevel: 0.02 * s, metalness: 0.45 });
    // Rear Mjolnir fusion thruster backpack (-Z)
    this.box(part, cx, yBottom + 0.36 * s, cz - 0.18 * s, 0.32 * s, 0.30 * s, 0.17 * s, shade(armorColor, -0.08), { bevel: 0.03 * s, roughness: 0.48, metalness: 0.42 });
    for (const sx of [-1, 1]) {
      this.cyl(part, cx + sx * 0.10 * s, yBottom + 0.24 * s, cz - 0.26 * s, 0.055 * s, 0.04 * s, 0.18 * s, PAL.steelLo, { radialSegments: 6, metalness: 0.65 });
      this.ell(part, cx + sx * 0.10 * s, yBottom + 0.23 * s, cz - 0.26 * s, 0.042 * s, 0.03 * s, 0.042 * s, PAL.cyan, { emissive: true, emissiveIntensity: 1.2, radialSegs: 6, heightSegs: 4 });
    }
    if (isMedic) {
      // Bold red cross on front chest plate
      this.pbox(part, cx, yBottom + 0.37 * s, cz + 0.205 * s, 0.13 * s, 0.042 * s, 0.025 * s, PAL.medicRed);
      this.pbox(part, cx, yBottom + 0.37 * s, cz + 0.205 * s, 0.042 * s, 0.13 * s, 0.025 * s, PAL.medicRed);
    } else {
      // Subtle steel sternum emblem / indicator
      this.pbox(part, cx, yBottom + 0.39 * s, cz + 0.20 * s, 0.09 * s, 0.06 * s, 0.02 * s, PAL.steelLo, { metalness: 0.6 });
    }
  }

  /** Standard armored Spartan pelvis. */
  spartanPelvis(scale = 1.0, armorColor: string = PAL.olive): void {
    const s = scale;
    this.box('pelvis', 0, 0.90 * s, 0, 0.34 * s, 0.18 * s, 0.24 * s, armorColor, { bevel: 0.03 * s, roughness: 0.48, metalness: 0.36 });
    this.box('pelvis', 0, 0.87 * s, 0.06 * s, 0.16 * s, 0.20 * s, 0.16 * s, shade(armorColor, -0.1), { bevel: 0.025 * s, metalness: 0.38 });
  }

  /** Standard armored Spartan legs + chunky boots (grounded at y = 0). */
  spartanLegs(scale = 1.0, armorColor: string = PAL.olive): void {
    const s = scale;
    for (const [side, leg, shin] of [[1, 'legL', 'shinL'], [-1, 'legR', 'shinR']] as const) {
      const lx = side * 0.125 * s;
      // Thigh joint + armor plate
      this.cylBetween(leg, lx, 0.86 * s, 0, lx * 1.06, 0.46 * s, 0.02 * s, 0.088 * s, 0.074 * s, PAL.suit, { radialSegments: 8 });
      this.box(leg, lx * 1.04, 0.67 * s, 0.02 * s, 0.145 * s, 0.26 * s, 0.165 * s, armorColor, { bevel: 0.024 * s, roughness: 0.46, metalness: 0.36 });
      // Knee pad
      this.box(shin, lx * 1.06, 0.46 * s, 0.095 * s, 0.12 * s, 0.12 * s, 0.09 * s, shade(armorColor, 0.08), { bevel: 0.02 * s, metalness: 0.4 });
      // Shin greave
      this.cylBetween(shin, lx * 1.06, 0.46 * s, 0.02 * s, lx * 1.08, 0.11 * s, 0.0, 0.076 * s, 0.068 * s, PAL.suit, { radialSegments: 8 });
      this.taper(shin, lx * 1.08, 0.11 * s, 0.01 * s, 0.14 * s, 0.16 * s, 0.16 * s, 0.18 * s, 0.31 * s, armorColor, { roughness: 0.46, metalness: 0.38 });
      // Heavy armored boot resting flush on y=0
      this.box(shin, lx * 1.08, 0.06 * s, 0.06 * s, 0.165 * s, 0.12 * s, 0.29 * s, shade(armorColor, -0.14), { bevel: 0.024 * s, roughness: 0.56, metalness: 0.35 });
      this.pbox(shin, lx * 1.08, 0.02 * s, 0.06 * s, 0.175 * s, 0.04 * s, 0.30 * s, PAL.suitLo, { roughness: 0.85 });
    }
  }

  /** Standard Spartan arms with bulky pauldrons & gauntlets. */
  spartanArm(
    side: 1 | -1,
    armPart: string,
    forearmPart: string,
    shoulder: [number, number, number],
    elbow: [number, number, number],
    hand: [number, number, number],
    scale = 1.0,
    armorColor: string = PAL.olive,
    isMedic = false,
  ): void {
    const s = scale;
    // Shoulder pauldron
    this.box(armPart, shoulder[0] + side * 0.055 * s, shoulder[1] - 0.02 * s, shoulder[2],
      0.16 * s, 0.20 * s, 0.22 * s, armorColor, { bevel: 0.032 * s, roughness: 0.45, metalness: 0.4, rot: [0, 0, -side * 0.18] });
    if (isMedic) {
      this.pbox(armPart, shoulder[0] + side * 0.138 * s, shoulder[1] - 0.02 * s, shoulder[2], 0.022 * s, 0.08 * s, 0.028 * s, PAL.medicRed);
      this.pbox(armPart, shoulder[0] + side * 0.138 * s, shoulder[1] - 0.02 * s, shoulder[2], 0.022 * s, 0.028 * s, 0.08 * s, PAL.medicRed);
    }
    // Upper arm
    this.cylBetween(armPart, shoulder[0], shoulder[1], shoulder[2], elbow[0], elbow[1], elbow[2], 0.068 * s, 0.058 * s, PAL.suit, { radialSegments: 8 });
    this.cylBetween(armPart,
      shoulder[0] * 0.82 + elbow[0] * 0.18, shoulder[1] * 0.82 + elbow[1] * 0.18, shoulder[2] * 0.82 + elbow[2] * 0.18,
      shoulder[0] * 0.22 + elbow[0] * 0.78, shoulder[1] * 0.22 + elbow[1] * 0.78, shoulder[2] * 0.22 + elbow[2] * 0.78,
      0.075 * s, 0.068 * s, shade(armorColor, -0.05), { radialSegments: 8, metalness: 0.35 });
    // Forearm gauntlet
    this.cylBetween(forearmPart, elbow[0], elbow[1], elbow[2], hand[0], hand[1], hand[2], 0.064 * s, 0.055 * s, armorColor, { radialSegments: 8, metalness: 0.38 });
    // Armored glove fist
    this.box(forearmPart, hand[0], hand[1], hand[2] + 0.01 * s, 0.105 * s, 0.10 * s, 0.115 * s, PAL.suitLo, { bevel: 0.02 * s, roughness: 0.65 });
  }
}

export { polyPolygon, polyRect, shade, mixHex, steamPuffs };
export type { Vec2, MatOpts };
