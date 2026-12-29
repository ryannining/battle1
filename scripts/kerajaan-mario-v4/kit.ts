/**
 * Kerajaan Mario theme helpers (Battle2 V4 mesh).
 * Bright Mario-Kingdom palette + Polyline CAD helpers + animation builders.
 */
import { V4Kit, polyStar, polyCircle, shade, mixHex, rng, material, P, MatOpts } from '../v4/kit.ts';

export const PAL = {
  red: '#e0322c', redDark: '#a61e1e', redLight: '#ff5a4a',
  blue: '#2b5bc7', blueDark: '#1d3f8f', blueLight: '#5f8be8',
  yellow: '#f6c62e', gold: '#ffd23f', goldDark: '#c9941a',
  green: '#3aa64a', greenDark: '#237a34', greenLight: '#7fe06a',
  skin: '#f2c08a', skinDark: '#c98f5a',
  white: '#f4f1e8', cream: '#fbf3dc',
  brown: '#8a5528', brownDark: '#5b3418', wood: '#b07a3c', woodLight: '#d39b58', woodDark: '#7a4f24',
  stone: '#9aa0a9', stoneDark: '#6b717b', stoneLight: '#c3c8d0', stoneWarm: '#b9b2a2',
  orange: '#f08a24', cyan: '#59c7f0', cyanLight: '#a9e6ff', pink: '#f08fb0', purple: '#7a4fc0',
  black: '#2b2b33', dark: '#3a3a44', leaf: '#3fb54a', leafDark: '#2b8a3a', leafLight: '#8ee85a',
  ice: '#8fdcff', lava: '#ff6a1a',
};

const MK_AUTO_TEX: Record<string, NonNullable<MatOpts['texture']>> = {
  [PAL.stone]:      { kind: 'stone', scale: 2.2, strength: 0.72, bump: 0.80 },
  [PAL.stoneDark]:  { kind: 'stone', scale: 2.2, strength: 0.74, bump: 0.82 },
  [PAL.stoneLight]: { kind: 'stone', scale: 2.4, strength: 0.62, bump: 0.70 },
  [PAL.stoneWarm]:  { kind: 'cobble', scale: 2.0, strength: 0.68, bump: 0.78 },
  [PAL.brown]:      { kind: 'brick', scale: 1.8, strength: 0.74, bump: 0.82 },
  [PAL.brownDark]:  { kind: 'brick', scale: 1.8, strength: 0.70, bump: 0.78 },
  [PAL.wood]:       { kind: 'wood_plank', scale: 2.0, strength: 0.62, bump: 0.66 },
  [PAL.woodLight]:  { kind: 'wood_plank', scale: 2.0, strength: 0.58, bump: 0.62 },
  [PAL.woodDark]:   { kind: 'wood_plank', scale: 2.0, strength: 0.66, bump: 0.68 },
};

export class MK extends V4Kit {
  constructor() {
    super({
      iron: PAL.stoneDark, ironLo: PAL.black, darkSteel: PAL.brownDark,
      accent: PAL.gold, accentHi: PAL.yellow, gold: PAL.gold,
      glow: PAL.orange, smoke: '#d8d8d8', white: PAL.white, glassDark: PAL.cyan,
    });
  }

  override raw(part: string, kind: string, fields: P, color: string, o: MatOpts = {}): P {
    const isArch = (kind === 'box' || kind === 'beveledBox' || kind === 'taperedBox' || kind === 'extrude' || kind === 'cylinder') &&
      /wall|tower|gate|keep|castle|house|bridge|bastion|barracks|depot|granary|forge|workshop|market|camp|palace|hq|pad|floor|base|plinth|roof|barricade/i.test(part);
    const autoTex = isArch && !o.texture && !o.emissive && !o.glass ? MK_AUTO_TEX[color] : undefined;
    return super.raw(part, kind, fields, color, autoTex ? { ...o, texture: autoTex } : o);
  }

  /** 5-point golden star standing upright facing +Z. */
  star(part: string, x: number, y: number, z: number, r: number, color = PAL.gold, depth = 0.12): void {
    const pts = polyStar(r, r * 0.46, 5, Math.PI / 2);
    this.polyExtrude(part, pts, depth, color, { axis: 'z', pos: [x, y, z], metalness: 0.45, roughness: 0.4, emissive: color === PAL.gold || color === PAL.yellow, emissiveIntensity: 0.35 });
  }

  /** Round golden coin facing +Z. */
  coin(part: string, x: number, y: number, z: number, r: number): void {
    this.ell(part, x, y, z, r, r, r * 0.28, PAL.gold, { metalness: 0.55, roughness: 0.35, radialSegs: 10, heightSegs: 6 });
    this.ell(part, x, y, z + r * 0.24, r * 0.55, r * 0.55, r * 0.12, PAL.yellow, { metalness: 0.4, roughness: 0.4, radialSegs: 8, heightSegs: 5 });
  }

  /** Mario mushroom cap (dome + white spots). yBase = bottom of cap. */
  mushroomCap(part: string, cx: number, yBase: number, cz: number, r: number, capColor = PAL.red, spots = 6): void {
    this.polyLathe(part, cx, cz, [
      [r, 0], [r * 0.98, r * 0.35], [r * 0.78, r * 0.68], [r * 0.45, r * 0.88], [r * 0.05, r],
    ], capColor, { y0: yBase, radialSegments: 14, roughness: 0.62, metalness: 0.08 });
    const rr = rng(Math.round((cx + cz + r) * 1000) + spots);
    for (let i = 0; i < spots; i++) {
      const a = (i / spots) * Math.PI * 2 + 0.3;
      const el = 0.35 + rr() * 0.35;
      const rad = r * (0.9 - el * 0.45);
      const sy = Math.sin(el * Math.PI * 0.5);
      const cy = yBase + r * Math.sin(el * Math.PI * 0.5) * 0.95;
      const s = r * (0.17 + rr() * 0.06);
      this.ell(part, cx + Math.cos(a) * rad, cy, cz + Math.sin(a) * rad, s, s * 0.8, s, PAL.white, { radialSegs: 8, heightSegs: 5, roughness: 0.6 });
      void sy;
    }
    this.ell(part, cx, yBase + r * 0.98, cz, r * 0.2, r * 0.1, r * 0.2, PAL.white, { radialSegs: 8, heightSegs: 4 });
  }

  /** Classic green warp pipe. */
  pipe(part: string, x: number, z: number, y0: number, h: number, r: number, color = PAL.green): void {
    this.cyl(part, x, y0, z, r * 0.86, r * 0.86, h, color, { radialSegments: 12, roughness: 0.5, metalness: 0.25 });
    this.cyl(part, x, y0 + h - r * 0.5, z, r, r, r * 0.5, shade(color, 0.14), { radialSegments: 12, roughness: 0.45, metalness: 0.3 });
    this.cyl(part, x, y0, z, r * 0.98, r * 0.86, 0.14, shade(color, -0.18), { radialSegments: 12 });
    this.ell(part, x - r * 0.35, y0 + h * 0.55, z + r * 0.55, r * 0.18, h * 0.28, r * 0.1, PAL.greenLight, { opacity: 0.6, radialSegs: 6, heightSegs: 4 });
  }

  /** Yellow "?" block. */
  qblock(part: string, cx: number, cy: number, cz: number, s: number): void {
    this.box(part, cx, cy, cz, s, s, s, PAL.yellow, { bevel: s * 0.08, roughness: 0.55, metalness: 0.25 });
    const d = s * 0.51;
    // rivet corners
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) this.pbox(part, cx + sx * s * 0.36, cy + sy * s * 0.36, cz + d, s * 0.09, s * 0.09, 0.03, PAL.brownDark);
    // '?' made of small blocks on the +Z face
    const zf = cz + d;
    this.pbox(part, cx, cy + s * 0.27, zf, s * 0.34, s * 0.12, 0.035, PAL.brownDark);
    this.pbox(part, cx + s * 0.17, cy + s * 0.17, zf, s * 0.11, s * 0.12, 0.035, PAL.brownDark);
    this.pbox(part, cx, cy + s * 0.06, zf, s * 0.12, s * 0.14, 0.035, PAL.brownDark);
    this.pbox(part, cx, cy - s * 0.12, zf, s * 0.12, s * 0.1, 0.035, PAL.brownDark);
    this.pbox(part, cx, cy - s * 0.31, zf, s * 0.12, s * 0.12, 0.035, PAL.brownDark);
  }

  /** Small golden emblem / coin-stack. */
  coinStack(part: string, x: number, y: number, z: number, r: number, n = 3): void {
    for (let i = 0; i < n; i++) this.cyl(part, x, y + i * r * 0.42, z, r, r, r * 0.36, i % 2 ? PAL.yellow : PAL.gold,
      { radialSegments: 10, metalness: 0.55, roughness: 0.35 });
  }

  /** Puffy cloud / bush blob cluster. */
  puff(part: string, cx: number, cy: number, cz: number, s: number, color: string, o: MatOpts = {}): void {
    this.ell(part, cx, cy, cz, s, s * 0.8, s, color, { radialSegs: 10, heightSegs: 6, ...o });
    this.ell(part, cx + s * 0.7, cy - s * 0.12, cz + s * 0.1, s * 0.7, s * 0.55, s * 0.7, color, { radialSegs: 8, heightSegs: 5, ...o });
    this.ell(part, cx - s * 0.65, cy - s * 0.15, cz - s * 0.1, s * 0.62, s * 0.5, s * 0.64, color, { radialSegs: 8, heightSegs: 5, ...o });
  }

  /** Flag on a pole (part 'flag'). */
  banner(part: string, x: number, y0: number, z: number, poleH: number, w: number, h: number, color: string): void {
    this.flag(part, x, y0, z, poleH, w, h, color, PAL.cream);
  }
}

// ---------- Animation builders ----------

export interface RigOpts {
  torso?: string; head?: string; pelvis?: string;
  armR?: string; forearmR?: string; weaponR?: string;
  armL?: string; forearmL?: string; shieldL?: string;
  legL?: string; legR?: string; shinL?: string; shinR?: string;
  mount?: { fl: string; fr: string; bl: string; br: string; neck?: string; head?: string; tail?: string };
}

type Pose = Record<string, [number, number, number]>;
interface Kf { t: number; rootPos: [number, number, number]; parts: Pose; partsPos?: Pose }

function clip(id: string, duration: number, loop: boolean, frames: Kf[]): P {
  return { id, duration, loop, frames: frames.length, keyframes: frames };
}

export type AttackKind = 'hammer' | 'spear' | 'bow' | 'crossbow' | 'fireball' | 'ice' | 'heal' | 'cavalry' | 'kart';

/** Standard 4-frame humanoid/cavalry clips: rest, move, attack, death. Attack clip is distinct per weapon/role. */
export function humanoidClips(partList: string[], rig: RigOpts, attackKind: AttackKind = 'hammer', rootPivotY = 0.79): P[] {
  const has = new Set(partList);
  const mk = (map: Record<string, [number, number, number] | undefined>) => {
    const o: Pose = {};
    for (const [k, v] of Object.entries(map)) if (v && k && has.has(k)) o[k] = v;
    return o;
  };
  const kf = (t: number, rootPos: [number, number, number], parts: Pose, partsPos?: Pose): Kf => {
    const o: Kf = { t, rootPos, parts: mk(parts) };
    if (partsPos) { const pp = mk(partsPos); if (Object.keys(pp).length) o.partsPos = pp; }
    return o;
  };
  const restParts = (sway: number) => mk({
    [rig.torso ?? '']: [0.03, 0, sway * 0.05],
    [rig.head ?? '']: [-0.02, sway * 0.08, 0],
    [rig.armR ?? '']: [-0.08 + sway * 0.04, 0, 0],
    [rig.armL ?? '']: [0.08 - sway * 0.04, 0, 0],
    [rig.legL ?? '']: [0, 0, 0],
    [rig.legR ?? '']: [0, 0, 0],
    [rig.weaponR ?? '']: [sway * 0.03, 0, 0],
    [rig.shieldL ?? '']: [0, 0, sway * 0.03],
    [rig.mount?.neck ?? '']: [sway * 0.05, 0, 0],
    [rig.mount?.tail ?? '']: [0, sway * 0.15, 0],
  });
  const rest = clip('rest', 1.6, true, [
    { t: 0.0, rootPos: [0, 0, 0], parts: restParts(0) },
    { t: 0.33, rootPos: [0, 0.015, 0], parts: restParts(1) },
    { t: 0.67, rootPos: [0, 0.02, 0], parts: restParts(0) },
    { t: 1.0, rootPos: [0, 0.01, 0], parts: restParts(-1) },
  ]);

  const mv = (dir: number, bob: number) => {
    const m: Record<string, [number, number, number] | undefined> = {
      [rig.torso ?? '']: [0.08, 0, dir * 0.03],
      [rig.head ?? '']: [-0.04, 0, 0],
      [rig.armL ?? '']: [-dir * 0.5, 0, 0],
      [rig.armR ?? '']: [dir * 0.5, 0, 0],
      [rig.forearmL ?? '']: [-0.15, 0, 0],
      [rig.forearmR ?? '']: [-0.15, 0, 0],
      [rig.weaponR ?? '']: [-0.05, 0, 0],
      [rig.shieldL ?? '']: [0.05, 0, 0],
    };
    if (rig.mount) {
      m[rig.mount.fl] = [-dir * 0.5, 0, 0];
      m[rig.mount.fr] = [dir * 0.5, 0, 0];
      m[rig.mount.bl] = [dir * 0.5, 0, 0];
      m[rig.mount.br] = [-dir * 0.5, 0, 0];
      if (rig.mount.neck) m[rig.mount.neck] = [0.06 + bob * 0.6, 0, 0];
      if (rig.mount.head) m[rig.mount.head] = [-0.04, 0, 0];
      if (rig.mount.tail) m[rig.mount.tail] = [0, dir * 0.2, 0];
    } else {
      m[rig.legL ?? ''] = [dir * 0.6, 0, 0];
      m[rig.legR ?? ''] = [-dir * 0.6, 0, 0];
      m[rig.shinL ?? ''] = [dir > 0 ? 0.3 : 0.05, 0, 0];
      m[rig.shinR ?? ''] = [dir > 0 ? 0.05 : 0.3, 0, 0];
    }
    return mk(m);
  };
  const move = clip('move', 0.8, true, [
    { t: 0.0, rootPos: [0, 0.02, 0], parts: mv(1, 0) },
    { t: 0.33, rootPos: [0, 0.06, 0], parts: mv(0, 1) },
    { t: 0.67, rootPos: [0, 0.02, 0], parts: mv(-1, 0) },
    { t: 1.0, rootPos: [0, 0.06, 0], parts: mv(0, -1) },
  ]);

  const T = rig.torso ?? '', H = rig.head ?? '', AR = rig.armR ?? '', FR = rig.forearmR ?? '', WR = rig.weaponR ?? '';
  const AL = rig.armL ?? '', FL = rig.forearmL ?? '', SL = rig.shieldL ?? '';
  const LL = rig.legL ?? '', LR = rig.legR ?? '', SHL = rig.shinL ?? '', SHR = rig.shinR ?? '';
  const MN = rig.mount?.neck ?? '', MH = rig.mount?.head ?? '', MT = rig.mount?.tail ?? '';
  const MFL = rig.mount?.fl ?? '', MFR = rig.mount?.fr ?? '', MBL = rig.mount?.bl ?? '', MBR = rig.mount?.br ?? '';

  let attack: P;
  if (attackKind === 'spear') {
    // Pull back, thrust forward along +Z with weapon slide.
    attack = clip('attack', 0.68, false, [
      kf(0.0, [0, 0, -0.06], { [T]: [-0.08, -0.3, 0], [H]: [0.05, 0.22, 0], [AR]: [0.3, -0.2, 0], [FR]: [0.2, 0, 0], [WR]: [-0.1, 0, 0], [AL]: [-0.35, 0.15, 0], [FL]: [-0.35, 0, 0] }),
      kf(0.33, [0, 0.02, -0.12], { [T]: [-0.12, -0.4, 0], [H]: [0.08, 0.3, 0], [AR]: [0.5, -0.25, 0], [FR]: [0.35, 0, 0], [WR]: [-0.15, 0, 0], [AL]: [-0.4, 0.2, 0], [FL]: [-0.4, 0, 0], [LL]: [-0.2, 0, 0], [LR]: [0.22, 0, 0] }),
      kf(0.67, [0, 0.01, 0.32], { [T]: [0.3, 0.25, 0], [H]: [-0.15, -0.2, 0], [AR]: [-0.95, 0.1, 0], [FR]: [-0.05, 0, 0], [WR]: [0.06, 0, 0], [AL]: [0.3, -0.3, 0.35], [LL]: [-0.45, 0, 0], [SHL]: [0.2, 0, 0], [LR]: [0.34, 0, 0] }, { [WR]: [0, 0, 0.35] }),
      kf(1.0, [0, 0, 0.18], { [T]: [0.18, 0.15, 0], [H]: [-0.08, -0.1, 0], [AR]: [-0.55, 0.05, 0], [FR]: [-0.15, 0, 0], [WR]: [0.02, 0, 0], [AL]: [0.15, -0.15, 0.2], [LL]: [-0.3, 0, 0], [LR]: [0.2, 0, 0] }, { [WR]: [0, 0, 0.15] }),
    ]);
  } else if (attackKind === 'bow') {
    // Bow raised on left arm, right hand draws back then releases.
    attack = clip('attack', 0.75, false, [
      kf(0.0, [0, 0, -0.02], { [T]: [0.02, -0.35, 0], [H]: [-0.02, 0.3, 0], [AL]: [-1.25, 0.15, 0], [FL]: [-0.1, 0, 0], [SL]: [-0.05, 0.1, 0], [AR]: [-0.85, -0.35, 0], [FR]: [-0.35, 0, 0], [WR]: [0.15, 0, 0], [LL]: [-0.12, 0, 0], [LR]: [0.14, 0, 0] }),
      kf(0.33, [0, 0, -0.05], { [T]: [0.02, -0.45, 0], [H]: [-0.02, 0.38, 0], [AL]: [-1.3, 0.15, 0], [FL]: [-0.05, 0, 0], [SL]: [-0.08, 0.15, 0], [AR]: [-0.9, -0.6, 0], [FR]: [-0.8, 0, 0], [WR]: [0.35, 0, 0], [LL]: [-0.15, 0, 0], [LR]: [0.16, 0, 0] }),
      kf(0.67, [0, 0, 0.03], { [T]: [0.06, -0.25, 0], [H]: [-0.04, 0.22, 0], [AL]: [-1.22, 0.12, 0], [FL]: [-0.05, 0, 0], [SL]: [0.03, 0.05, 0], [AR]: [-0.8, -0.1, 0], [FR]: [-0.15, 0, 0], [WR]: [0.05, 0, 0], [LL]: [-0.1, 0, 0], [LR]: [0.12, 0, 0] }),
      kf(1.0, [0, 0, 0], { [T]: [0.02, -0.35, 0], [H]: [-0.02, 0.3, 0], [AL]: [-1.25, 0.15, 0], [FL]: [-0.1, 0, 0], [SL]: [-0.05, 0.1, 0], [AR]: [-0.85, -0.35, 0], [FR]: [-0.35, 0, 0], [WR]: [0.15, 0, 0] }),
    ]);
  } else if (attackKind === 'crossbow') {
    // Shoulder aim, kick back (-Z), pitch up, settle.
    attack = clip('attack', 0.6, false, [
      kf(0.0, [0, 0, 0], { [T]: [0.02, -0.25, 0], [H]: [0, 0.2, 0], [AR]: [-0.9, 0.1, 0], [FR]: [-0.15, 0, 0], [WR]: [-0.05, 0, 0], [AL]: [-0.5, 0.3, 0.1], [FL]: [-0.25, 0, 0], [LL]: [-0.08, 0, 0], [LR]: [0.1, 0, 0] }),
      kf(0.33, [0, 0, -0.03], { [T]: [-0.05, -0.35, 0], [H]: [0.03, 0.26, 0], [AR]: [-1.05, 0.15, 0], [FR]: [-0.1, 0, 0], [WR]: [0, 0, 0], [AL]: [-0.7, 0.35, 0.15], [FL]: [-0.2, 0, 0], [LL]: [-0.1, 0, 0], [LR]: [0.12, 0, 0] }),
      kf(0.67, [0, 0.02, -0.12], { [T]: [-0.2, -0.25, 0], [H]: [0.12, 0.1, 0], [AR]: [-1.25, 0.15, 0], [FR]: [-0.25, 0, 0], [WR]: [-0.28, 0, 0], [AL]: [-0.65, 0.3, 0.1], [LL]: [-0.15, 0, 0], [LR]: [0.18, 0, 0] }),
      kf(1.0, [0, 0, -0.04], { [T]: [-0.06, -0.28, 0], [H]: [0.02, 0.2, 0], [AR]: [-0.95, 0.1, 0], [FR]: [-0.12, 0, 0], [WR]: [-0.08, 0, 0], [AL]: [-0.55, 0.32, 0.12], [FL]: [-0.22, 0, 0] }),
    ]);
  } else if (attackKind === 'fireball') {
    // Wind up behind head, hurl a fireball forward.
    attack = clip('attack', 0.7, false, [
      kf(0.0, [0, 0, -0.03], { [T]: [-0.1, -0.3, 0], [H]: [0.06, 0.22, 0], [AR]: [0.4, -0.2, 0], [FR]: [0.3, 0, 0], [WR]: [-0.15, 0, 0], [AL]: [-0.3, 0.1, 0], [LL]: [-0.12, 0, 0], [LR]: [0.14, 0, 0] }),
      kf(0.33, [0, 0.04, -0.1], { [T]: [-0.25, -0.55, 0], [H]: [0.15, 0.4, 0], [AR]: [-1.9, -0.25, -0.1], [FR]: [-0.6, 0, 0], [WR]: [-0.3, 0, 0], [AL]: [-0.9, 0.3, 0.2], [FL]: [-0.5, 0, 0], [LL]: [-0.2, 0, 0], [LR]: [0.22, 0, 0] }),
      kf(0.67, [0, 0.02, 0.18], { [T]: [0.35, 0.3, 0], [H]: [-0.2, -0.15, 0], [AR]: [-0.65, 0.15, 0], [FR]: [-0.05, 0, 0], [WR]: [0.15, 0, 0], [AL]: [0.35, -0.25, 0.25], [LL]: [-0.45, 0, 0], [SHL]: [0.2, 0, 0], [LR]: [0.34, 0, 0] }),
      kf(1.0, [0, -0.02, 0.1], { [T]: [0.45, 0.2, 0], [H]: [-0.24, -0.1, 0], [AR]: [-0.25, 0.1, 0.05], [FR]: [-0.2, 0, 0], [WR]: [0.25, 0, 0], [AL]: [0.4, -0.2, 0.28], [LL]: [-0.35, 0, 0], [LR]: [0.26, 0, 0] }),
    ]);
  } else if (attackKind === 'ice') {
    // Raise ice staff overhead (gather), then slam it forward (cast).
    attack = clip('attack', 0.75, false, [
      kf(0.0, [0, 0, 0], { [T]: [0.02, 0, 0], [H]: [0, 0, 0], [AR]: [-0.2, 0, 0], [FR]: [-0.15, 0, 0], [WR]: [0, 0, 0], [AL]: [-0.15, 0.1, 0], [SL]: [-0.05, 0.1, 0] }),
      kf(0.33, [0, 0.08, 0], { [T]: [-0.18, 0, 0], [H]: [0.1, 0, 0], [AR]: [-2.15, 0, 0], [FR]: [-0.35, 0, 0], [WR]: [-0.3, 0, 0], [AL]: [-0.8, 0.35, 0.15], [SL]: [-0.1, 0.15, 0], [LL]: [-0.12, 0, 0], [LR]: [0.14, 0, 0] }),
      kf(0.67, [0, 0.02, 0.12], { [T]: [0.3, 0, 0], [H]: [-0.18, 0, 0], [AR]: [-1.05, 0, 0], [FR]: [-0.05, 0, 0], [WR]: [0.12, 0, 0], [AL]: [0.3, -0.2, 0.2], [LL]: [-0.25, 0, 0], [LR]: [0.28, 0, 0] }),
      kf(1.0, [0, 0.04, 0.05], { [T]: [0.12, 0, 0], [H]: [-0.06, 0, 0], [AR]: [-1.6, 0, 0], [FR]: [-0.2, 0, 0], [WR]: [-0.1, 0, 0], [AL]: [-0.2, 0.05, 0.1] }),
    ]);
  } else if (attackKind === 'heal') {
    // Raise staff upward and channel heal — staff held high, no slash.
    attack = clip('attack', 0.9, false, [
      kf(0.0, [0, 0, 0], { [T]: [0.02, 0, 0], [H]: [0, 0, 0], [AR]: [-0.25, 0, 0], [FR]: [-0.2, 0, 0], [WR]: [0, 0, 0], [AL]: [-0.2, 0.15, 0.1], [SL]: [-0.05, 0.1, 0] }),
      kf(0.33, [0, 0.06, 0], { [T]: [-0.12, 0, 0], [H]: [0.1, 0, 0], [AR]: [-1.95, 0, 0], [FR]: [-0.35, 0, 0], [WR]: [-0.25, 0, 0], [AL]: [-1.0, 0.35, 0.2], [FL]: [-0.4, 0, 0], [SL]: [-0.1, 0.1, 0] }),
      kf(0.67, [0, 0.12, 0], { [T]: [-0.16, 0, 0], [H]: [0.14, 0, 0], [AR]: [-2.2, 0, 0], [FR]: [-0.4, 0, 0], [WR]: [-0.35, 0, 0], [AL]: [-1.15, 0.4, 0.25], [FL]: [-0.5, 0, 0], [SL]: [-0.15, 0.15, 0] }),
      kf(1.0, [0, 0.07, 0], { [T]: [-0.1, 0, 0], [H]: [0.08, 0, 0], [AR]: [-2.05, 0, 0], [FR]: [-0.35, 0, 0], [WR]: [-0.28, 0, 0], [AL]: [-1.05, 0.35, 0.2], [FL]: [-0.45, 0, 0], [SL]: [-0.1, 0.1, 0] }),
    ]);
  } else if (attackKind === 'cavalry') {
    // Mount gallops in, rider raises weapon and strikes on the lunge.
    attack = clip('attack', 0.72, false, [
      kf(0.0, [0, 0, -0.05], { [T]: [-0.1, -0.25, 0], [H]: [0.06, 0.2, 0], [AR]: [0.35, -0.15, 0], [FR]: [0.2, 0, 0], [WR]: [-0.12, 0, 0], [AL]: [-0.3, 0.2, 0], [MN]: [0.15, 0, 0], [MH]: [-0.05, 0, 0], [MFL]: [-0.35, 0, 0], [MFR]: [0.3, 0, 0], [MBL]: [0.3, 0, 0], [MBR]: [-0.35, 0, 0] }),
      kf(0.33, [0, 0.10, -0.1], { [T]: [-0.28, -0.45, 0], [H]: [0.16, 0.35, 0], [AR]: [-2.0, -0.2, -0.05], [FR]: [-0.5, 0, 0], [WR]: [-0.3, 0, 0], [AL]: [-0.85, 0.35, 0.2], [MN]: [-0.15, 0, 0], [MFL]: [-0.65, 0, 0], [MFR]: [0.45, 0, 0], [MBL]: [0.4, 0, 0], [MBR]: [-0.6, 0, 0], [MT]: [0, 0.3, 0] }),
      kf(0.67, [0, -0.02, 0.3], { [T]: [0.35, 0.2, 0], [H]: [-0.2, -0.15, 0], [AR]: [-0.9, 0.1, 0], [FR]: [-0.05, 0, 0], [WR]: [0.1, 0, 0], [AL]: [0.3, -0.25, 0.3], [MN]: [0.3, 0, 0], [MFL]: [0.5, 0, 0], [MFR]: [-0.5, 0, 0], [MBL]: [-0.45, 0, 0], [MBR]: [0.45, 0, 0] }),
      kf(1.0, [0, 0, 0.18], { [T]: [0.45, 0.25, 0], [H]: [-0.26, -0.1, 0], [AR]: [0.4, 0.2, 0.1], [FR]: [-0.2, 0, 0], [WR]: [0.45, 0.12, 0], [AL]: [0.4, -0.25, 0.3], [MN]: [0.18, 0, 0], [MFL]: [0.2, 0, 0], [MFR]: [-0.2, 0, 0], [MBL]: [-0.2, 0, 0], [MBR]: [0.2, 0, 0] }),
    ]);
  } else if (attackKind === 'kart') {
    // Kart drive-by: lean into the turn, fire, wheels spin.
    attack = clip('attack', 0.6, false, [
      kf(0.0, [0, 0, 0], { [T]: [0.08, -0.15, 0], [H]: [-0.02, 0.1, 0], [AR]: [-0.25, 0, 0], [FR]: [-0.2, 0, 0], [AL]: [-0.3, 0.15, 0], [MFL]: [0, 0, 0], [MFR]: [0, 0, 0], [MBL]: [0, 0, 0], [MBR]: [0, 0, 0] }),
      kf(0.33, [0, 0.03, -0.04], { [T]: [-0.12, -0.3, 0], [H]: [0.08, 0.15, 0], [AR]: [-0.9, 0.1, 0], [FR]: [-0.1, 0, 0], [WR]: [-0.15, 0, 0], [AL]: [-0.5, 0.25, 0.1], [MFL]: [0.8, 0, 0], [MFR]: [0.8, 0, 0], [MBL]: [0.8, 0, 0], [MBR]: [0.8, 0, 0] }),
      kf(0.67, [0, 0.02, 0.06], { [T]: [0.15, 0.2, 0], [H]: [-0.1, -0.12, 0], [AR]: [-0.55, 0.15, 0], [FR]: [-0.15, 0, 0], [WR]: [0.12, 0, 0], [AL]: [0.2, -0.1, 0.15], [MFL]: [1.6, 0, 0], [MFR]: [1.6, 0, 0], [MBL]: [1.6, 0, 0], [MBR]: [1.6, 0, 0] }),
      kf(1.0, [0, 0, 0.02], { [T]: [0.06, 0.05, 0], [H]: [-0.04, 0, 0], [AR]: [-0.3, 0.05, 0], [FR]: [-0.15, 0, 0], [WR]: [0.04, 0, 0], [MFL]: [2.2, 0, 0], [MFR]: [2.2, 0, 0], [MBL]: [2.2, 0, 0], [MBR]: [2.2, 0, 0] }),
    ]);
  } else {
    // Hammer: wind up overhead, vertical chop down, heavy follow-through.
    attack = clip('attack', 0.72, false, [
      kf(0.0, [0, 0, -0.04], { [T]: [-0.12, -0.2, 0], [H]: [0.06, 0.15, 0], [AR]: [0.35, -0.1, 0], [FR]: [0.25, 0, 0], [WR]: [-0.15, 0, 0], [AL]: [-0.1, 0.1, 0], [LL]: [-0.1, 0, 0], [LR]: [0.12, 0, 0] }),
      kf(0.33, [0, 0.06, -0.12], { [T]: [-0.3, -0.5, 0], [H]: [0.18, 0.38, 0], [AR]: [-2.35, -0.15, -0.1], [FR]: [-0.55, 0, 0], [WR]: [-0.35, 0, 0], [AL]: [-0.95, 0.35, 0.2], [FL]: [-0.5, 0, 0], [LL]: [-0.2, 0, 0], [LR]: [0.22, 0, 0] }),
      kf(0.67, [0, -0.03, 0.2], { [T]: [0.42, 0.18, 0], [H]: [-0.25, -0.12, 0], [AR]: [-1.0, 0.1, 0], [FR]: [-0.08, 0, 0], [WR]: [0.18, 0, 0], [AL]: [0.35, -0.2, 0.25], [LL]: [-0.5, 0, 0], [SHL]: [0.25, 0, 0], [LR]: [0.36, 0, 0] }),
      kf(1.0, [0, -0.05, 0.14], { [T]: [0.55, 0.28, 0], [H]: [-0.3, -0.18, 0], [AR]: [0.45, 0.25, 0.15], [FR]: [-0.25, 0, 0], [WR]: [0.55, 0.15, 0], [AL]: [0.45, -0.25, 0.3], [LL]: [-0.35, 0, 0], [LR]: [0.26, 0, 0] }),
    ]);
  }

  // Death follows example/stickman.json: the root bone (pelvis, or mount body when mounted)
  // tips the whole body over (~87°) while rootPos drops so it lies on the ground.
  let death: P;
  if (rig.mount) {
    // Mounted death mirrors example/stickmanhorse.json: horseBody rolls onto its side.
    const drop = Math.max(0.1, rootPivotY - 0.42);
    death = clip('death', 0.9, false, [
      kf(0.0, [0, 0, 0], { horseBody: [0, 0, 0], [T]: [0, 0, 0], [H]: [0, 0, 0] }),
      kf(0.5, [0, -drop * 0.43, -0.1], { horseBody: [-0.3, 0, 0.6], [T]: [-0.5, 0, 0.3], [H]: [-0.3, 0, 0], [AR]: [-0.5, 0, 0], [AL]: [-0.5, 0, 0] }),
      kf(1.0, [0, -drop, -0.15], { horseBody: [0, 0, 1.45], [T]: [-0.6, 0, 0.4], [H]: [-0.4, 0.3, 0], [AR]: [-0.2, 0, 0.6], [AL]: [-0.2, 0, 0.6], [WR]: [0.4, 0, 0], [MN]: [0.3, 0, 0], [MFL]: [-0.5, 0, 0], [MFR]: [0.4, 0, 0], [MBL]: [0.35, 0, 0], [MBR]: [-0.45, 0, 0] }),
    ]);
  } else {
    // Biped death mirrors example/stickman.json: pelvis (root) tips over ~87° and rootPos drops.
    const RP = rig.pelvis ?? 'pelvis';
    death = clip('death', 0.9, false, [
      kf(0.0, [0, 0, 0], { [RP]: [0, 0, 0], [T]: [0, 0, 0], [H]: [0, 0, 0], [AL]: [0, 0, 0], [AR]: [0, 0, 0], [LL]: [0, 0, 0], [LR]: [0, 0, 0] }),
      kf(0.5, [0, -rootPivotY * 0.3, -0.14], {
        [RP]: [-0.55, 0, 0.12], [T]: [-0.42, 0.2, 0.15], [H]: [-0.35, -0.15, -0.2],
        [AL]: [-0.9, 0, 0.55], [AR]: [-0.65, 0, -0.55], [WR]: [0.3, 0, 0],
        [LL]: [0.4, 0, 0], [SHL]: [0.45, 0, 0], [LR]: [0.25, 0, 0], [SHR]: [0.35, 0, 0],
      }),
      kf(1.0, [0, -rootPivotY + 0.06, -0.28], {
        [RP]: [-1.52, 0, 0.06], [T]: [-0.08, 0.05, 0.04], [H]: [-0.05, 0.25, -0.15],
        [AL]: [-0.15, 0, 1.05], [AR]: [-0.1, 0, -0.95], [WR]: [0.85, 0.35, 0],
        [LL]: [0.1, 0, 0.18], [SHL]: [0.12, 0, 0], [LR]: [0.05, 0, -0.16], [SHR]: [0.08, 0, 0],
      }),
    ]);
  }
  return [rest, move, attack, death];
}

/** Clip helper for simple fauna / props (n frames, explicit poses). */
export function simpleClip(id: string, duration: number, loop: boolean, frames: Array<{ t: number; rootPos?: [number, number, number]; parts: Record<string, [number, number, number]> }>): P {
  return clip(id, duration, loop, frames.map((f) => ({ t: f.t, rootPos: f.rootPos ?? [0, 0, 0], parts: f.parts })));
}

export function lerp(a: number, b: number, t: number): number { return a + (b - a) * t; }
export { polyStar, polyCircle, shade, mixHex, rng, material };
