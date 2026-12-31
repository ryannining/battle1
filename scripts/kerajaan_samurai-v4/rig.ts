/** Kerajaan Samurai — explicit 4-keyframe animation clips & rig bones. */

type KF = {
  t: number;
  rootPos?: [number, number, number];
  parts: Record<string, [number, number, number]>;
  partsPos?: Record<string, [number, number, number]>;
  hiddenParts?: string[];
  partsVisible?: Record<string, boolean>;
};
export type AnimClip = { id: string; duration: number; loop: boolean; frames: number; keyframes: KF[] };

export type BipedAttack = 'slash' | 'thrust' | 'club' | 'bow' | 'rifle' | 'firelance' | 'heal';

/** 4-frame biped clips: rest, move, attack, death. */
export function bipedAnims(kind: BipedAttack, o: { shield?: boolean; muzzle?: boolean; banner?: boolean } = {}): AnimClip[] {
  const sh: Record<string, [number, number, number]> = o.shield ? { shieldL: [0, 0, 0] } : {};
  const hide = (extra: Record<string, any> = {}): Record<string, any> => (o.muzzle ? { hiddenParts: ['muzzleFlash'], ...extra } : extra);

  const rest: AnimClip = {
    id: 'rest', duration: 2.2, loop: true, frames: 4,
    keyframes: [
      { t: 0.0, rootPos: [0, 0, 0], parts: { torso: [0.02, 0.0, 0], head: [0.0, 0.06, 0], armL: [0.05, 0, 0.04], armR: [-0.06, 0, -0.04], ...sh }, ...hide() },
      { t: 0.33, rootPos: [0, 0.015, 0], parts: { torso: [-0.02, 0.03, 0], head: [-0.02, -0.04, 0], armL: [0.09, 0, 0.06], armR: [-0.1, 0, -0.05], ...sh }, ...hide() },
      { t: 0.67, rootPos: [0, 0.01, 0], parts: { torso: [0.03, -0.02, 0], head: [0.02, 0.05, 0], armL: [0.04, 0, 0.03], armR: [-0.05, 0, -0.03], ...sh }, ...hide() },
      { t: 1.0, rootPos: [0, 0, 0], parts: { torso: [0.02, 0.0, 0], head: [0.0, 0.06, 0], armL: [0.05, 0, 0.04], armR: [-0.06, 0, -0.04], ...sh }, ...hide() },
    ],
  };

  const move: AnimClip = {
    id: 'move', duration: 0.9, loop: true, frames: 4,
    keyframes: [
      { t: 0.0, rootPos: [0, 0.02, 0], parts: { torso: [0.12, 0.10, 0], head: [-0.06, -0.08, 0], legL: [-0.55, 0, 0], shinL: [0.30, 0, 0], legR: [0.45, 0, 0], shinR: [0.20, 0, 0], armL: [0.36, 0, 0.08], forearmL: [-0.25, 0, 0], armR: [-0.32, 0, -0.06], forearmR: [-0.2, 0, 0], ...sh }, ...hide() },
      { t: 0.33, rootPos: [0, 0.06, 0], parts: { torso: [0.08, 0.0, 0], head: [-0.02, 0.0, 0], legL: [-0.1, 0, 0], shinL: [0.45, 0, 0], legR: [0.12, 0, 0], shinR: [0.10, 0, 0], armL: [0.08, 0, 0.06], forearmL: [-0.15, 0, 0], armR: [-0.06, 0, -0.06], forearmR: [-0.15, 0, 0], ...sh }, ...hide() },
      { t: 0.67, rootPos: [0, 0.02, 0], parts: { torso: [0.12, -0.10, 0], head: [-0.06, 0.08, 0], legL: [0.45, 0, 0], shinL: [0.20, 0, 0], legR: [-0.55, 0, 0], shinR: [0.30, 0, 0], armL: [-0.32, 0, 0.06], forearmL: [-0.2, 0, 0], armR: [0.36, 0, -0.08], forearmR: [-0.25, 0, 0], ...sh }, ...hide() },
      { t: 1.0, rootPos: [0, 0.06, 0], parts: { torso: [0.08, 0.0, 0], head: [-0.02, 0.0, 0], legL: [0.12, 0, 0], shinL: [0.10, 0, 0], legR: [-0.1, 0, 0], shinR: [0.45, 0, 0], armL: [-0.06, 0, 0.06], forearmL: [-0.15, 0, 0], armR: [0.08, 0, -0.06], forearmR: [-0.15, 0, 0], ...sh }, ...hide() },
    ],
  };

  let attack: AnimClip;
  if (kind === 'slash') {
    attack = {
      id: 'attack', duration: 0.75, loop: false, frames: 4,
      keyframes: [
        { t: 0.0, rootPos: [0, 0, -0.04], parts: { torso: [0.04, 0.35, 0], head: [0, -0.2, 0], armR: [-1.35, 0.25, -0.25], forearmR: [-0.55, 0, 0], weaponR: [-0.25, 0, 0], armL: [-0.2, 0, 0.2], legL: [-0.2, 0, 0], legR: [0.2, 0, 0], ...sh }, ...hide() },
        { t: 0.33, rootPos: [0, 0.04, -0.02], parts: { torso: [-0.12, 0.42, 0], head: [0.05, -0.2, 0], armR: [-1.85, 0.2, -0.1], forearmR: [-0.35, 0, 0], weaponR: [-0.45, 0, 0], armL: [-0.1, 0, 0.25], legL: [-0.25, 0, 0], legR: [0.25, 0, 0], ...sh }, ...hide() },
        { t: 0.67, rootPos: [0, 0.0, 0.08], parts: { torso: [0.32, -0.38, 0], head: [0.05, 0.15, 0], armR: [0.35, -0.2, 0.15], forearmR: [-0.1, 0, 0], weaponR: [0.4, 0, 0], armL: [0.2, 0, 0.15], legL: [-0.35, 0, 0], legR: [0.3, 0, 0], ...sh }, ...hide() },
        { t: 1.0, rootPos: [0, -0.02, 0.12], parts: { torso: [0.48, -0.48, 0], head: [0.0, 0.2, 0], armR: [0.85, -0.15, 0.1], forearmR: [0.1, 0, 0], weaponR: [0.6, 0, 0], armL: [0.3, 0, 0.12], legL: [-0.4, 0, 0], legR: [0.32, 0, 0], ...sh }, ...hide() },
      ],
    };
  } else if (kind === 'thrust') {
    attack = {
      id: 'attack', duration: 0.8, loop: false, frames: 4,
      keyframes: [
        { t: 0.0, rootPos: [0, 0, -0.08], parts: { torso: [0.05, 0.3, 0], armR: [-0.55, 0.25, -0.15], forearmR: [-0.85, 0, 0], weaponR: [-0.12, 0, 0], armL: [-0.35, 0, 0.1], legL: [-0.2, 0, 0], legR: [0.25, 0, 0], ...sh }, ...hide() },
        { t: 0.33, rootPos: [0, 0.02, 0.02], parts: { torso: [0.12, 0.18, 0], armR: [-0.25, 0.12, 0.0], forearmR: [-0.4, 0, 0], weaponR: [0.02, 0, 0], armL: [-0.25, 0, 0.05], legL: [-0.28, 0, 0], legR: [0.28, 0, 0], ...sh }, partsPos: { weaponR: [0, 0, 0.08] }, ...hide() },
        { t: 0.67, rootPos: [0, 0.0, 0.28], parts: { torso: [0.26, -0.12, 0], armR: [0.18, 0, 0.05], forearmR: [0.05, 0, 0], weaponR: [0.2, 0, 0], armL: [-0.15, 0, -0.15], legL: [-0.48, 0, 0], legR: [0.4, 0, 0], ...sh }, partsPos: { weaponR: [0, 0, 0.48] }, ...hide() },
        { t: 1.0, rootPos: [0, -0.01, 0.32], parts: { torso: [0.3, -0.16, 0], armR: [0.26, 0, 0.02], forearmR: [0.1, 0, 0], weaponR: [0.24, 0, 0], armL: [-0.1, 0, -0.18], legL: [-0.5, 0, 0], legR: [0.42, 0, 0], ...sh }, partsPos: { weaponR: [0, 0, 0.54] }, ...hide() },
      ],
    };
  } else if (kind === 'club') {
    attack = {
      id: 'attack', duration: 0.95, loop: false, frames: 4,
      keyframes: [
        { t: 0.0, rootPos: [0, 0, -0.05], parts: { torso: [-0.05, 0.32, 0], head: [0, -0.15, 0], armR: [-1.6, 0.3, -0.2], forearmR: [-0.7, 0, 0], weaponR: [-0.55, 0, 0], armL: [-0.5, 0, 0.3], legL: [-0.2, 0, 0], legR: [0.24, 0, 0], ...sh }, ...hide() },
        { t: 0.33, rootPos: [0, 0.07, -0.02], parts: { torso: [-0.28, 0.35, 0], head: [0.08, -0.12, 0], armR: [-2.2, 0.25, -0.05], forearmR: [-0.5, 0, 0], weaponR: [-0.75, 0, 0], armL: [-0.7, 0, 0.35], legL: [-0.24, 0, 0], legR: [0.26, 0, 0], ...sh }, ...hide() },
        { t: 0.67, rootPos: [0, -0.01, 0.1], parts: { torso: [0.45, -0.32, 0], head: [0.05, 0.12, 0], armR: [0.5, -0.15, 0.15], forearmR: [0.05, 0, 0], weaponR: [0.5, 0, 0], armL: [0.15, 0, 0.15], legL: [-0.4, 0, 0], legR: [0.32, 0, 0], ...sh }, ...hide() },
        { t: 1.0, rootPos: [0, -0.04, 0.15], parts: { torso: [0.62, -0.4, 0], head: [0.0, 0.15, 0], armR: [0.95, -0.1, 0.1], forearmR: [0.15, 0, 0], weaponR: [0.72, 0, 0], armL: [0.2, 0, 0.12], legL: [-0.44, 0, 0], legR: [0.34, 0, 0], ...sh }, ...hide() },
      ],
    };
  } else if (kind === 'bow') {
    const recoil = o.muzzle ? hide() : {};
    attack = {
      id: 'attack', duration: 1.05, loop: false, frames: 4,
      keyframes: [
        { t: 0.0, rootPos: [0, 0, 0], parts: { torso: [-0.02, 0.35, 0], head: [0, -0.28, 0], armL: [-1.35, 0.15, -0.25], forearmL: [-0.1, 0, 0], armR: [-1.1, -0.25, 0.1], forearmR: [-0.9, 0, 0], legL: [-0.1, 0, 0], legR: [0.12, 0, 0], ...sh, ...(o.shield ? { shieldL: [-1.35, 0.15, -0.25] } : {}) }, ...recoil },
        { t: 0.33, rootPos: [0, 0.01, 0], parts: { torso: [-0.04, 0.42, 0], head: [0, -0.3, 0], armL: [-1.45, 0.15, -0.2], forearmL: [-0.08, 0, 0], armR: [-1.35, -0.35, 0.12], forearmR: [-1.25, 0, 0], legL: [-0.12, 0, 0], legR: [0.14, 0, 0], ...(o.shield ? { shieldL: [-1.45, 0.15, -0.2] } : {}) }, ...recoil },
        { t: 0.67, rootPos: [0, 0, -0.02], parts: { torso: [-0.02, 0.4, 0], head: [0, -0.28, 0], armL: [-1.4, 0.15, -0.2], forearmL: [-0.05, 0, 0], armR: [-1.2, -0.2, 0.05], forearmR: [-0.5, 0, 0], legL: [-0.12, 0, 0], legR: [0.14, 0, 0], ...(o.shield ? { shieldL: [-1.4, 0.15, -0.2] } : {}) }, ...recoil },
        { t: 1.0, rootPos: [0, 0, 0], parts: { torso: [0.02, 0.3, 0], head: [0, -0.22, 0], armL: [-1.2, 0.12, -0.18], forearmL: [-0.05, 0, 0], armR: [-0.9, -0.12, 0.05], forearmR: [-0.35, 0, 0], legL: [-0.08, 0, 0], legR: [0.1, 0, 0], ...(o.shield ? { shieldL: [-1.2, 0.12, -0.18] } : {}) }, ...recoil },
      ],
    };
  } else if (kind === 'rifle' || kind === 'firelance') {
    const fire = (extra: Record<string, any> = {}) => (o.muzzle ? { hiddenParts: ['muzzleFlash'], ...extra } : extra);
    const show = o.muzzle ? { partsVisible: { muzzleFlash: true } } : {};
    const kick = kind === 'firelance' ? 1.5 : 1.0;
    attack = {
      id: 'attack', duration: 0.8, loop: false, frames: 4,
      keyframes: [
        { t: 0.0, rootPos: [0, 0, 0], parts: { torso: [-0.03, 0.18, 0], head: [0, -0.12, 0], armR: [-1.25, 0.12, -0.08], forearmR: [-0.6, 0, 0], weaponR: [0.05, 0, 0], armL: [-1.0, -0.15, -0.2], forearmL: [-0.5, 0, 0], legL: [-0.15, 0, 0], legR: [0.18, 0, 0], ...sh }, ...fire() },
        { t: 0.33, rootPos: [0, 0.01, -0.06 * kick], parts: { torso: [-0.1 * kick, 0.18, 0], head: [0.05 * kick, -0.12, 0], armR: [-1.32, 0.12, -0.08], forearmR: [-0.75, 0, 0], weaponR: [-0.22 * kick, 0, 0], armL: [-1.05, -0.15, -0.2], forearmL: [-0.55, 0, 0], legL: [-0.2, 0, 0], legR: [0.2, 0, 0], ...sh }, ...show },
        { t: 0.67, rootPos: [0, 0, -0.1 * kick], parts: { torso: [-0.14 * kick, 0.18, 0], head: [0.06 * kick, -0.12, 0], armR: [-1.4, 0.12, -0.08], forearmR: [-0.7, 0, 0], weaponR: [-0.3 * kick, 0, 0], armL: [-1.02, -0.15, -0.2], forearmL: [-0.55, 0, 0], legL: [-0.16, 0, 0], legR: [0.18, 0, 0], ...sh }, ...fire() },
        { t: 1.0, rootPos: [0, 0, 0], parts: { torso: [-0.02, 0.16, 0], head: [0, -0.1, 0], armR: [-1.2, 0.12, -0.05], forearmR: [-0.55, 0, 0], weaponR: [0.06, 0, 0], armL: [-0.96, -0.15, -0.2], forearmL: [-0.45, 0, 0], legL: [-0.1, 0, 0], legR: [0.12, 0, 0], ...sh }, ...fire() },
      ],
    };
  } else {
    // heal: raise staff/scepter upward to channel
    attack = {
      id: 'attack', duration: 1.1, loop: false, frames: 4,
      keyframes: [
        { t: 0.0, rootPos: [0, 0, 0], parts: { torso: [0.05, 0, 0], head: [0.08, 0, 0], armR: [-0.45, 0, -0.1], forearmR: [-0.45, 0, 0], weaponR: [-0.1, 0, 0], armL: [0.2, 0, 0.25], ...sh }, ...hide() },
        { t: 0.33, rootPos: [0, 0.03, 0], parts: { torso: [-0.1, 0, 0], head: [-0.18, 0, 0], armR: [-1.7, 0, 0.05], forearmR: [-0.15, 0, 0], weaponR: [-0.15, 0, 0], armL: [0.55, 0, 0.5], ...sh }, ...hide() },
        { t: 0.67, rootPos: [0, 0.06, 0], parts: { torso: [-0.16, 0, 0], head: [-0.24, 0, 0], armR: [-2.0, 0, 0.05], forearmR: [-0.05, 0, 0], weaponR: [-0.2, 0, 0], armL: [0.65, 0, 0.65], ...sh }, ...hide() },
        { t: 1.0, rootPos: [0, 0.01, 0], parts: { torso: [-0.06, 0, 0], head: [-0.1, 0, 0], armR: [-1.35, 0, 0.02], forearmR: [-0.2, 0, 0], weaponR: [-0.08, 0, 0], armL: [0.3, 0, 0.4], ...sh }, ...hide() },
      ],
    };
  }

  const death: AnimClip = {
    id: 'death', duration: 1.1, loop: false, frames: 3,
    keyframes: [
      { t: 0.0, rootPos: [0, 0, 0], parts: { pelvis: [0, 0, 0], torso: [0, 0, 0], head: [0, 0, 0], armL: [0, 0, 0], armR: [0, 0, 0], legL: [0, 0, 0], legR: [0, 0, 0], ...sh }, ...hide() },
      { t: 0.5, rootPos: [0, -0.35, -0.2], parts: { pelvis: [-0.75, 0, 0], torso: [-0.25, 0, 0], head: [-0.25, 0, 0], armL: [0.3, 0, 0.55], forearmL: [0.2, 0, 0], armR: [-0.3, 0, -0.55], forearmR: [0.2, 0, 0], legL: [-0.35, 0, 0.18], shinL: [0.3, 0, 0], legR: [-0.2, 0, -0.18], shinR: [0.25, 0, 0], ...sh }, ...hide() },
      { t: 1.0, rootPos: [0, -0.82, -0.45], parts: { pelvis: [-1.52, 0, 0], torso: [-0.08, 0, 0], head: [-0.15, 0, 0], armL: [0.5, 0, 0.9], forearmL: [0.3, 0, 0], armR: [-0.5, 0, -0.9], forearmR: [0.3, 0, 0], legL: [-0.25, 0, 0.22], shinL: [0.4, 0, 0], legR: [-0.1, 0, -0.22], shinR: [0.35, 0, 0], ...sh }, ...hide() },
    ],
  };

  return [rest, move, attack, death];
}

/** Cavalry clips: horse + rider. kind 'lance' or 'bow'. */
export function cavalryAnims(kind: 'lance' | 'bow', o: { shield?: boolean; muzzle?: boolean } = {}): AnimClip[] {
  const hide = (extra: Record<string, any> = {}): Record<string, any> => (o.muzzle ? { hiddenParts: ['muzzleFlash'], ...extra } : extra);
  const rest: AnimClip = {
    id: 'rest', duration: 2.2, loop: true, frames: 4,
    keyframes: [
      { t: 0.0, rootPos: [0, 0, 0], parts: { horseNeck: [0.06, 0, 0], horseHead: [-0.04, 0.1, 0], horseTail: [0, 0.25, 0], torso: [0.02, 0, 0], armR: [-0.08, 0, -0.04] }, ...hide() },
      { t: 0.33, rootPos: [0, 0.02, 0], parts: { horseNeck: [0.0, 0, 0], horseHead: [0.02, -0.08, 0], horseTail: [0, -0.2, 0], torso: [-0.02, 0.02, 0], armR: [-0.12, 0, -0.04] }, ...hide() },
      { t: 0.67, rootPos: [0, 0.01, 0], parts: { horseNeck: [0.08, 0.0, 0], horseHead: [-0.02, 0.12, 0], horseTail: [0, 0.3, 0], torso: [0.03, -0.02, 0], armR: [-0.06, 0, -0.04] }, ...hide() },
      { t: 1.0, rootPos: [0, 0, 0], parts: { horseNeck: [0.06, 0, 0], horseHead: [-0.04, 0.1, 0], horseTail: [0, 0.25, 0], torso: [0.02, 0, 0], armR: [-0.08, 0, -0.04] }, ...hide() },
    ],
  };
  const move: AnimClip = {
    id: 'move', duration: 0.8, loop: true, frames: 4,
    keyframes: [
      { t: 0.0, rootPos: [0, 0.02, 0], parts: { mountLegFL: [-0.5, 0, 0], mountLegBR: [-0.5, 0, 0], mountLegFR: [0.5, 0, 0], mountLegBL: [0.5, 0, 0], horseBody: [0.06, 0, 0], horseNeck: [0.14, 0, 0], horseHead: [-0.05, 0, 0], horseTail: [0, 0.3, 0], torso: [0.1, 0.08, 0] }, ...hide() },
      { t: 0.33, rootPos: [0, 0.07, 0], parts: { mountLegFL: [-0.05, 0, 0], mountLegBR: [-0.05, 0, 0], mountLegFR: [0.08, 0, 0], mountLegBL: [0.08, 0, 0], horseBody: [0.1, 0, 0], horseNeck: [0.06, 0, 0], horseHead: [0.04, 0, 0], horseTail: [0, 0, 0], torso: [0.04, 0, 0] }, ...hide() },
      { t: 0.67, rootPos: [0, 0.02, 0], parts: { mountLegFL: [0.5, 0, 0], mountLegBR: [0.5, 0, 0], mountLegFR: [-0.5, 0, 0], mountLegBL: [-0.5, 0, 0], horseBody: [0.06, 0, 0], horseNeck: [0.14, 0, 0], horseHead: [-0.05, 0, 0], horseTail: [0, -0.3, 0], torso: [0.1, -0.08, 0] }, ...hide() },
      { t: 1.0, rootPos: [0, 0.07, 0], parts: { mountLegFL: [0.08, 0, 0], mountLegBR: [0.08, 0, 0], mountLegFR: [-0.05, 0, 0], mountLegBL: [-0.05, 0, 0], horseBody: [0.1, 0, 0], horseNeck: [0.06, 0, 0], horseHead: [0.04, 0, 0], horseTail: [0, 0, 0], torso: [0.04, 0, 0] }, ...hide() },
    ],
  };
  let attack: AnimClip;
  if (kind === 'lance') {
    attack = {
      id: 'attack', duration: 0.85, loop: false, frames: 4,
      keyframes: [
        { t: 0.0, rootPos: [0, 0, -0.05], parts: { horseBody: [-0.12, 0, 0], horseNeck: [-0.12, 0, 0], torso: [-0.05, 0.3, 0], armR: [-0.8, 0.2, -0.2], forearmR: [-0.7, 0, 0], weaponR: [-0.12, 0, 0], armL: [-0.35, 0, 0.15] }, ...hide() },
        { t: 0.33, rootPos: [0, 0.04, 0.05], parts: { horseBody: [0.06, 0, 0], horseNeck: [0.1, 0, 0], torso: [0.12, 0.15, 0], armR: [-0.25, 0.1, 0.0], forearmR: [-0.35, 0, 0], weaponR: [0.04, 0, 0], armL: [-0.25, 0, 0.05] }, partsPos: { weaponR: [0, 0, 0.1] }, ...hide() },
        { t: 0.67, rootPos: [0, 0.0, 0.26], parts: { horseBody: [0.14, 0, 0], horseNeck: [0.18, 0, 0], torso: [0.26, -0.1, 0], armR: [0.2, 0, 0.05], forearmR: [0.05, 0, 0], weaponR: [0.2, 0, 0], armL: [-0.1, 0, -0.2] }, partsPos: { weaponR: [0, 0, 0.5] }, ...hide() },
        { t: 1.0, rootPos: [0, -0.02, 0.32], parts: { horseBody: [0.16, 0, 0], horseNeck: [0.2, 0, 0], torso: [0.34, -0.16, 0], armR: [0.3, 0, 0.02], forearmR: [0.1, 0, 0], weaponR: [0.25, 0, 0], armL: [-0.05, 0, -0.25] }, partsPos: { weaponR: [0, 0, 0.58] }, ...hide() },
      ],
    };
  } else {
    attack = {
      id: 'attack', duration: 1.05, loop: false, frames: 4,
      keyframes: [
        { t: 0.0, rootPos: [0, 0, 0], parts: { horseNeck: [0.04, 0, 0], torso: [-0.02, 0.38, 0], head: [0, -0.26, 0], armL: [-1.35, 0.15, -0.22], forearmL: [-0.1, 0, 0], shieldL: [-1.35, 0.15, -0.22], armR: [-1.1, -0.25, 0.1], forearmR: [-0.9, 0, 0] }, ...hide() },
        { t: 0.33, rootPos: [0, 0.02, 0], parts: { horseNeck: [0.1, 0, 0], torso: [-0.04, 0.44, 0], head: [0, -0.28, 0], armL: [-1.45, 0.15, -0.2], forearmL: [-0.08, 0, 0], shieldL: [-1.45, 0.15, -0.2], armR: [-1.38, -0.36, 0.12], forearmR: [-1.25, 0, 0] }, ...hide() },
        { t: 0.67, rootPos: [0, 0, -0.02], parts: { horseNeck: [0.06, 0, 0], torso: [-0.02, 0.4, 0], head: [0, -0.26, 0], armL: [-1.4, 0.15, -0.2], forearmL: [-0.05, 0, 0], shieldL: [-1.4, 0.15, -0.2], armR: [-1.2, -0.2, 0.05], forearmR: [-0.5, 0, 0] }, ...hide() },
        { t: 1.0, rootPos: [0, 0, 0], parts: { horseNeck: [0.04, 0, 0], torso: [0.02, 0.3, 0], head: [0, -0.2, 0], armL: [-1.2, 0.12, -0.18], forearmL: [-0.05, 0, 0], shieldL: [-1.2, 0.12, -0.18], armR: [-0.9, -0.1, 0.05], forearmR: [-0.35, 0, 0] }, ...hide() },
      ],
    };
  }
  const death: AnimClip = {
    id: 'death', duration: 1.2, loop: false, frames: 3,
    keyframes: [
      { t: 0.0, rootPos: [0, 0, 0], parts: { horseBody: [0, 0, 0], horseNeck: [0, 0, 0], horseHead: [0, 0, 0], torso: [0, 0, 0], pelvis: [0, 0, 0], head: [0, 0, 0] }, ...hide() },
      { t: 0.5, rootPos: [0, -0.3, -0.1], parts: { horseBody: [-0.2, 0, 0.5], horseNeck: [0.1, 0, 0.2], horseHead: [0, 0, 0.15], pelvis: [-0.5, 0, 0.2], torso: [-0.2, 0, 0], head: [-0.2, 0, 0] }, ...hide() },
      { t: 1.0, rootPos: [0, -0.72, -0.22], parts: { horseBody: [-0.1, 0, 1.05], horseNeck: [0.15, 0, 0.45], horseHead: [0, 0, 0.3], pelvis: [-1.1, 0, 0.4], torso: [-0.1, 0, 0], head: [-0.15, 0, 0] }, ...hide() },
    ],
  };
  return [rest, move, attack, death];
}

/** Siege engine clips: rest, move, attack. Firing frame t=0.33. */
export function siegeAnims(o: { turret?: boolean; flash?: boolean } = {}): AnimClip[] {
  const hide = (extra: Record<string, any> = {}): Record<string, any> => (o.flash ? { hiddenParts: ['muzzleFlash'], ...extra } : extra);
  const show = o.flash ? { partsVisible: { muzzleFlash: true } } : {};
  const rest: AnimClip = {
    id: 'rest', duration: 2.4, loop: true, frames: 4,
    keyframes: [
      { t: 0.0, rootPos: [0, 0, 0], parts: { chassis: [0.0, 0, 0], ...(o.turret ? { turret: [0.02, 0, 0] } : {}) }, ...hide() },
      { t: 0.33, rootPos: [0, 0.01, 0], parts: { chassis: [0.015, 0, 0], ...(o.turret ? { turret: [-0.015, 0, 0] } : {}) }, ...hide() },
      { t: 0.67, rootPos: [0, 0.005, 0], parts: { chassis: [-0.01, 0, 0], ...(o.turret ? { turret: [0.03, 0, 0] } : {}) }, ...hide() },
      { t: 1.0, rootPos: [0, 0, 0], parts: { chassis: [0.0, 0, 0], ...(o.turret ? { turret: [0.02, 0, 0] } : {}) }, ...hide() },
    ],
  };
  const move: AnimClip = {
    id: 'move', duration: 1.0, loop: true, frames: 4,
    keyframes: [
      { t: 0.0, rootPos: [0, 0.02, 0], parts: { chassis: [0.04, 0, 0], wheelL: [0.3, 0, 0], wheelR: [0.3, 0, 0] }, ...hide() },
      { t: 0.33, rootPos: [0, 0.05, 0], parts: { chassis: [-0.03, 0, 0], wheelL: [0.0, 0, 0], wheelR: [0.0, 0, 0] }, ...hide() },
      { t: 0.67, rootPos: [0, 0.02, 0], parts: { chassis: [0.04, 0, 0], wheelL: [-0.3, 0, 0], wheelR: [-0.3, 0, 0] }, ...hide() },
      { t: 1.0, rootPos: [0, 0.05, 0], parts: { chassis: [-0.03, 0, 0], wheelL: [0.0, 0, 0], wheelR: [0.0, 0, 0] }, ...hide() },
    ],
  };
  const attack: AnimClip = {
    id: 'attack', duration: 1.5, loop: false, frames: 4,
    keyframes: [
      { t: 0.0, rootPos: [0, 0, 0], parts: { chassis: [0, 0, 0], gunBarrel: [0, 0, 0], ...(o.turret ? { turret: [0.05, 0, 0] } : {}) }, ...hide() },
      { t: 0.33, rootPos: [0, 0.02, -0.08], parts: { chassis: [0.05, 0, 0], gunBarrel: [-0.12, 0, 0], ...(o.turret ? { turret: [-0.12, 0, 0] } : {}) }, ...show },
      { t: 0.67, rootPos: [0, 0.0, -0.34], parts: { chassis: [-0.08, 0, 0], gunBarrel: [-0.26, 0, 0], ...(o.turret ? { turret: [-0.2, 0, 0] } : {}) }, ...hide() },
      { t: 1.0, rootPos: [0, 0, -0.12], parts: { chassis: [0.02, 0, 0], gunBarrel: [-0.06, 0, 0], ...(o.turret ? { turret: [0.0, 0, 0] } : {}) }, ...hide() },
    ],
  };
  return [rest, move, attack];
}

export type FaunaKind = 'quad' | 'reptile' | 'bird_flying' | 'bird_ground';

/** Quadruped / reptile / bird clips (rest, move). */
export function faunaAnims(kind: FaunaKind, o: { head?: boolean; antler?: boolean } = {}): AnimClip[] {
  if (kind === 'quad' || kind === 'reptile') {
    const a = kind === 'quad' ? 0.5 : 0.32;
    const bob = kind === 'quad' ? 0.04 : 0.015;
    const headTracks: Record<string, [number, number, number]> = o.head ? { head: [0.05, 0, 0] } : {};
    const rest: AnimClip = {
      id: 'rest', duration: 2.4, loop: true, frames: 4,
      keyframes: [
        { t: 0.0, rootPos: [0, 0, 0], parts: { body: [0.0, 0, 0], tail: [0, 0.25, 0], ...headTracks } },
        { t: 0.33, rootPos: [0, 0.01, 0], parts: { body: [0.015, 0, 0], tail: [0, -0.2, 0], ...(o.head ? { head: [-0.04, 0.12, 0] } : {}) } },
        { t: 0.67, rootPos: [0, 0.008, 0], parts: { body: [-0.01, 0, 0], tail: [0, 0.3, 0], ...(o.head ? { head: [0.06, -0.1, 0] } : {}) } },
        { t: 1.0, rootPos: [0, 0, 0], parts: { body: [0.0, 0, 0], tail: [0, 0.25, 0], ...headTracks } },
      ],
    };
    const move: AnimClip = {
      id: 'move', duration: 0.7, loop: true, frames: 4,
      keyframes: [
        { t: 0.0, rootPos: [0, 0.02, 0], parts: { body: [bob, 0, 0.03], legFL: [-a, 0, 0], legBR: [-a, 0, 0], legFR: [a, 0, 0], legBL: [a, 0, 0], tail: [0, 0.28, 0], ...headTracks } },
        { t: 0.33, rootPos: [0, bob, 0], parts: { body: [bob * 1.4, 0, 0], legFL: [0.06, 0, 0], legBR: [0.06, 0, 0], legFR: [-0.06, 0, 0], legBL: [-0.06, 0, 0], tail: [0, 0, 0], ...(o.head ? { head: [-0.04, 0, 0] } : {}) } },
        { t: 0.67, rootPos: [0, 0.02, 0], parts: { body: [bob, 0, -0.03], legFL: [a, 0, 0], legBR: [a, 0, 0], legFR: [-a, 0, 0], legBL: [-a, 0, 0], tail: [0, -0.28, 0], ...headTracks } },
        { t: 1.0, rootPos: [0, bob, 0], parts: { body: [bob * 1.4, 0, 0], legFL: [-0.06, 0, 0], legBR: [-0.06, 0, 0], legFR: [0.06, 0, 0], legBL: [0.06, 0, 0], tail: [0, 0, 0], ...(o.head ? { head: [-0.04, 0, 0] } : {}) } },
      ],
    };
    return [rest, move];
  }
  const rest: AnimClip = {
    id: 'rest', duration: 2.0, loop: true, frames: 4,
    keyframes: [
      { t: 0.0, rootPos: [0, 0.04, 0], parts: { body: [0.0, 0, 0], wingL: [0, 0, -0.18], wingR: [0, 0, 0.18], tail: [0.08, 0, 0] } },
      { t: 0.33, rootPos: [0, 0.08, 0], parts: { body: [-0.03, 0.05, 0], wingL: [0, 0, 0.06], wingR: [0, 0, -0.06], tail: [0.02, 0, 0] } },
      { t: 0.67, rootPos: [0, 0.04, 0], parts: { body: [0.0, -0.04, 0], wingL: [0, 0, -0.4], wingR: [0, 0, 0.4], tail: [0.12, 0, 0] } },
      { t: 1.0, rootPos: [0, 0.04, 0], parts: { body: [0.0, 0, 0], wingL: [0, 0, -0.18], wingR: [0, 0, 0.18], tail: [0.08, 0, 0] } },
    ],
  };
  const move: AnimClip = kind === 'bird_flying'
    ? {
        id: 'move', duration: 0.55, loop: true, frames: 4,
        keyframes: [
          { t: 0.0, rootPos: [0, 0.1, 0], parts: { body: [-0.06, 0, 0], wingL: [0, 0, 0.75], wingR: [0, 0, -0.75], tail: [0.15, 0, 0] } },
          { t: 0.33, rootPos: [0, 0.22, 0], parts: { body: [0.04, 0, 0], wingL: [0, 0, -0.1], wingR: [0, 0, 0.1], tail: [0.05, 0, 0] } },
          { t: 0.67, rootPos: [0, 0.1, 0], parts: { body: [-0.06, 0, 0], wingL: [0, 0, -0.7], wingR: [0, 0, 0.7], tail: [0.18, 0, 0] } },
          { t: 1.0, rootPos: [0, 0.22, 0], parts: { body: [0.04, 0, 0], wingL: [0, 0, 0.1], wingR: [0, 0, -0.1], tail: [0.05, 0, 0] } },
        ],
      }
    : {
        id: 'move', duration: 0.8, loop: true, frames: 4,
        keyframes: [
          { t: 0.0, rootPos: [0, 0.0, 0], parts: { body: [0.06, 0, 0], wingL: [0, 0, 0.25], wingR: [0, 0, -0.25], tail: [0.2, 0, 0], legL: [-0.35, 0, 0], legR: [0.35, 0, 0] } },
          { t: 0.33, rootPos: [0, 0.22, 0], parts: { body: [-0.1, 0, 0], wingL: [0, 0, -0.6], wingR: [0, 0, 0.6], tail: [-0.1, 0, 0], legL: [0.15, 0, 0], legR: [-0.15, 0, 0] } },
          { t: 0.67, rootPos: [0, 0.04, 0], parts: { body: [0.03, 0, 0], wingL: [0, 0, 0.1], wingR: [0, 0, -0.1], tail: [0.25, 0, 0], legL: [0.3, 0, 0], legR: [-0.3, 0, 0] } },
          { t: 1.0, rootPos: [0, 0.18, 0], parts: { body: [-0.06, 0, 0], wingL: [0, 0, -0.4], wingR: [0, 0, 0.4], tail: [0.0, 0, 0], legL: [-0.1, 0, 0], legR: [0.1, 0, 0] } },
        ],
      };
  return [rest, move];
}

/** Standard biped bones (pivots at joints in rest pose). */
export function bipedBones(o: { weapon?: boolean; shield?: boolean; weaponPivot?: [number, number, number]; shieldPivot?: [number, number, number] } = {}): Record<string, any> {
  const b: Record<string, any> = {
    pelvis: { parent: null, pivot: [0, 0.98, 0] },
    torso: { parent: 'pelvis', pivot: [0, 1.06, 0] },
    head: { parent: 'torso', pivot: [0, 1.56, 0] },
    armL: { parent: 'torso', pivot: [0.32, 1.48, 0] },
    forearmL: { parent: 'armL', pivot: [0.42, 1.22, 0.06] },
    armR: { parent: 'torso', pivot: [-0.32, 1.48, 0] },
    forearmR: { parent: 'armR', pivot: [-0.42, 1.22, 0.06] },
    legL: { parent: 'pelvis', pivot: [0.15, 0.96, 0] },
    shinL: { parent: 'legL', pivot: [0.16, 0.48, 0] },
    legR: { parent: 'pelvis', pivot: [-0.15, 0.96, 0] },
    shinR: { parent: 'legR', pivot: [-0.16, 0.48, 0] },
  };
  if (o.weapon !== false) b.weaponR = { parent: 'forearmR', pivot: o.weaponPivot ?? [-0.42, 1.0, 0.18] };
  if (o.shield) b.shieldL = { parent: 'forearmL', pivot: o.shieldPivot ?? [0.42, 1.0, 0.18] };
  return b;
}

/** Standard biped partParents. */
export function bipedParents(o: { weapon?: boolean; shield?: boolean; backpack?: boolean } = {}): Record<string, string | null> {
  const p: Record<string, string | null> = {
    pelvis: null, torso: 'pelvis', head: 'torso',
    armL: 'torso', forearmL: 'armL',
    armR: 'torso', forearmR: 'armR',
    legL: 'pelvis', shinL: 'legL',
    legR: 'pelvis', shinR: 'legR',
  };
  if (o.weapon !== false) p.weaponR = 'forearmR';
  if (o.shield) p.shieldL = 'forearmL';
  if (o.backpack) p.backpack = 'torso';
  return p;
}

/** Cavalry bones (horse chain + rider). */
export function cavalryBones(o: { shield?: boolean; weapon?: boolean } = {}): Record<string, any> {
  const b: Record<string, any> = {
    horseBody: { parent: null, pivot: [0, 1.0, 0] },
    horseNeck: { parent: 'horseBody', pivot: [0, 1.18, 0.5] },
    horseHead: { parent: 'horseNeck', pivot: [0, 1.58, 0.72] },
    horseTail: { parent: 'horseBody', pivot: [0, 1.12, -0.62] },
    mountLegFL: { parent: 'horseBody', pivot: [0.2, 0.82, 0.4] },
    mountLegFR: { parent: 'horseBody', pivot: [-0.2, 0.82, 0.4] },
    mountLegBL: { parent: 'horseBody', pivot: [0.2, 0.82, -0.44] },
    mountLegBR: { parent: 'horseBody', pivot: [-0.2, 0.82, -0.44] },
    pelvis: { parent: 'horseBody', pivot: [0, 1.32, -0.02] },
    torso: { parent: 'pelvis', pivot: [0, 1.38, -0.02] },
    head: { parent: 'torso', pivot: [0, 1.86, -0.02] },
    armL: { parent: 'torso', pivot: [0.29, 1.78, -0.02] },
    forearmL: { parent: 'armL', pivot: [0.38, 1.54, 0.04] },
    armR: { parent: 'torso', pivot: [-0.29, 1.78, -0.02] },
    forearmR: { parent: 'armR', pivot: [-0.38, 1.54, 0.04] },
    legL: { parent: 'pelvis', pivot: [0.16, 1.3, -0.02] },
    shinL: { parent: 'legL', pivot: [0.28, 1.02, 0.06] },
    legR: { parent: 'pelvis', pivot: [-0.16, 1.3, -0.02] },
    shinR: { parent: 'legR', pivot: [-0.28, 1.02, 0.06] },
    backpack: { parent: 'torso', pivot: [0, 1.7, -0.16] },
  };
  if (o.weapon !== false) b.weaponR = { parent: 'forearmR', pivot: [-0.38, 1.32, 0.16] };
  if (o.shield) b.shieldL = { parent: 'forearmL', pivot: [0.38, 1.32, 0.16] };
  return b;
}

export function cavalryParents(o: { shield?: boolean; weapon?: boolean; backpack?: boolean } = {}): Record<string, string | null> {
  const p: Record<string, string | null> = {
    horseBody: null, horseNeck: 'horseBody', horseHead: 'horseNeck', horseTail: 'horseBody',
    mountLegFL: 'horseBody', mountLegFR: 'horseBody', mountLegBL: 'horseBody', mountLegBR: 'horseBody',
    pelvis: 'horseBody', torso: 'pelvis', head: 'torso',
    armL: 'torso', forearmL: 'armL', armR: 'torso', forearmR: 'armR',
    legL: 'pelvis', shinL: 'legL', legR: 'pelvis', shinR: 'legR',
  };
  if (o.weapon !== false) p.weaponR = 'forearmR';
  if (o.shield) p.shieldL = 'forearmL';
  if (o.backpack) p.backpack = 'torso';
  return p;
}

export function quadrupedBones(o: { head?: boolean; neck?: boolean; tail?: boolean; scale?: number } = {}): Record<string, any> {
  const s = o.scale ?? 1;
  const b: Record<string, any> = {
    body: { parent: null, pivot: [0, 0.55 * s, 0] },
    legFL: { parent: 'body', pivot: [0.16 * s, 0.5 * s, 0.38 * s] },
    legFR: { parent: 'body', pivot: [-0.16 * s, 0.5 * s, 0.38 * s] },
    legBL: { parent: 'body', pivot: [0.16 * s, 0.5 * s, -0.38 * s] },
    legBR: { parent: 'body', pivot: [-0.16 * s, 0.5 * s, -0.38 * s] },
    tail: { parent: 'body', pivot: [0, 0.6 * s, -0.5 * s] },
  };
  if (o.neck !== false) b.neck = { parent: 'body', pivot: [0, 0.68 * s, 0.45 * s] };
  if (o.head !== false) b.head = { parent: o.neck !== false ? 'neck' : 'body', pivot: [0, 0.86 * s, 0.58 * s] };
  return b;
}

export function quadrupedParents(o: { neck?: boolean; head?: boolean; antler?: boolean } = {}): Record<string, string | null> {
  const p: Record<string, string | null> = {
    body: null, legFL: 'body', legFR: 'body', legBL: 'body', legBR: 'body', tail: 'body',
  };
  if (o.neck !== false) p.neck = 'body';
  if (o.head !== false) p.head = o.neck !== false ? 'neck' : 'body';
  if (o.antler) p.antler = 'head';
  return p;
}

export function birdBones(): Record<string, any> {
  return {
    body: { parent: null, pivot: [0, 0.5, 0] },
    wingL: { parent: 'body', pivot: [0.14, 0.55, 0.02] },
    wingR: { parent: 'body', pivot: [-0.14, 0.55, 0.02] },
    tail: { parent: 'body', pivot: [0, 0.5, -0.35] },
    legL: { parent: 'body', pivot: [0.08, 0.34, 0.0] },
    legR: { parent: 'body', pivot: [-0.08, 0.34, 0.0] },
  };
}

export function birdParents(o: { legs?: boolean } = {}): Record<string, string | null> {
  const p: Record<string, string | null> = {
    body: null, wingL: 'body', wingR: 'body', tail: 'body',
  };
  if (o.legs) { p.legL = 'body'; p.legR = 'body'; }
  return p;
}
