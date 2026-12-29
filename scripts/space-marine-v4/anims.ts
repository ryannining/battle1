/**
 * Explicit 4-keyframe V4 customAnimations builders tailored to Halo Space Marine roles.
 * Inspired by example/*.json with full contract compliance:
 * - rest/move: loop: true, 4 keyframes (move frame 0 opposite frame 2)
 * - attack:    loop: false, 4 keyframes (frame 0 != frame 3)
 * - death:     loop: false, 3 keyframes (thrown backward onto back)
 * - muzzleFlash hidden in rest/move/death & non-firing attack frames.
 */
import type { P } from '../v4/kit.ts';

function withHidden(kf: P, hide: string[] | undefined, show: string[] | undefined): P {
  if (!hide || hide.length === 0) return kf;
  const out = { ...kf };
  if (show && show.length > 0) {
    const stillHidden = hide.filter((p) => !show.includes(p));
    if (stillHidden.length) out.hiddenParts = stillHidden;
    const vis: Record<string, boolean> = {};
    for (const p of show) vis[p] = true;
    out.partsVisible = vis;
  } else {
    out.hiddenParts = [...hide];
  }
  return out;
}

export function bipedRest(hide?: string[]): P {
  return {
    id: 'rest',
    duration: 1.6,
    frames: 4,
    loop: true,
    keyframes: [
      withHidden({ t: 0.0, rootPos: [0, 0, 0], parts: { torso: [0.03, -0.05, 0], head: [-0.02, 0.05, 0], armL: [-0.05, 0, 0.04], armR: [-0.05, 0, -0.04] } }, hide, undefined),
      withHidden({ t: 0.33, rootPos: [0, 0.018, 0], parts: { torso: [0.06, -0.03, 0], head: [-0.04, 0.03, 0], armL: [-0.09, 0, 0.06], armR: [-0.08, 0, -0.06] } }, hide, undefined),
      withHidden({ t: 0.67, rootPos: [0, 0.005, 0], parts: { torso: [0.02, -0.06, 0], head: [-0.01, 0.06, 0], armL: [-0.03, 0, 0.04], armR: [-0.03, 0, -0.04] } }, hide, undefined),
      withHidden({ t: 1.0, rootPos: [0, 0, 0], parts: { torso: [0.03, -0.05, 0], head: [-0.02, 0.05, 0], armL: [-0.05, 0, 0.04], armR: [-0.05, 0, -0.04] } }, hide, undefined),
    ],
  };
}

export function bipedMove(hide?: string[], armSwing = 0.38): P {
  return {
    id: 'move',
    duration: 0.72,
    frames: 4,
    loop: true,
    keyframes: [
      withHidden({
        t: 0.0,
        rootPos: [0, 0.0, 0],
        parts: {
          torso: [0.10, 0.10, 0],
          head: [-0.08, -0.08, 0],
          legL: [-0.52, 0, 0], shinL: [0.22, 0, 0],
          legR: [0.48, 0, 0], shinR: [0.36, 0, 0],
          armL: [armSwing, 0, 0.08], forearmL: [-0.28, 0, 0],
          armR: [-armSwing * 0.7, 0, -0.08], forearmR: [-0.22, 0, 0],
        },
      }, hide, undefined),
      withHidden({
        t: 0.33,
        rootPos: [0, 0.045, 0],
        parts: {
          torso: [0.12, 0.0, 0],
          head: [-0.09, 0.0, 0],
          legL: [-0.06, 0, 0], shinL: [0.14, 0, 0],
          legR: [0.08, 0, 0], shinR: [0.28, 0, 0],
          armL: [0.04, 0, 0.08], forearmL: [-0.22, 0, 0],
          armR: [-0.04, 0, -0.08], forearmR: [-0.18, 0, 0],
        },
      }, hide, undefined),
      withHidden({
        t: 0.67,
        rootPos: [0, 0.0, 0],
        parts: {
          torso: [0.10, -0.10, 0],
          head: [-0.08, 0.08, 0],
          legL: [0.48, 0, 0], shinL: [0.36, 0, 0],
          legR: [-0.52, 0, 0], shinR: [0.22, 0, 0],
          armL: [-armSwing, 0, 0.08], forearmL: [-0.28, 0, 0],
          armR: [armSwing * 0.7, 0, -0.08], forearmR: [-0.22, 0, 0],
        },
      }, hide, undefined),
      withHidden({
        t: 1.0,
        rootPos: [0, 0.045, 0],
        parts: {
          torso: [0.12, 0.0, 0],
          head: [-0.09, 0.0, 0],
          legL: [0.08, 0, 0], shinL: [0.28, 0, 0],
          legR: [-0.06, 0, 0], shinR: [0.14, 0, 0],
          armL: [-0.04, 0, 0.08], forearmL: [-0.22, 0, 0],
          armR: [0.04, 0, -0.08], forearmR: [-0.18, 0, 0],
        },
      }, hide, undefined),
    ],
  };
}

/** Backward thrown death clip matching example/stickman.json. */
export function bipedDeath(hide?: string[]): P {
  return {
    id: 'death',
    duration: 0.88,
    frames: 3,
    loop: false,
    keyframes: [
      withHidden({ t: 0.0, rootPos: [0, 0, 0], parts: { pelvis: [0, 0, 0], torso: [0, 0, 0], head: [0, 0, 0], armL: [0, 0, 0], armR: [0, 0, 0], legL: [0, 0, 0], legR: [0, 0, 0] } }, hide, undefined),
      withHidden({ t: 0.5, rootPos: [0, -0.28, -0.16], parts: { pelvis: [-0.62, 0, 0.1], torso: [-0.36, 0.18, 0.12], head: [-0.28, -0.15, -0.15], armL: [-0.85, 0, 0.52], armR: [-0.6, 0, -0.52], weaponR: [0.28, 0, 0], legL: [0.35, 0, 0], shinL: [0.42, 0, 0], legR: [0.22, 0, 0], shinR: [0.32, 0, 0] } }, hide, undefined),
      withHidden({ t: 1.0, rootPos: [0, -0.84, -0.40], parts: { pelvis: [-1.52, 0, 0.05], torso: [-0.08, 0.05, 0.04], head: [-0.12, 0.24, -0.1], armL: [-0.18, 0, 1.0], armR: [-0.12, 0, -0.92], weaponR: [0.78, 0.30, 0], legL: [0.08, 0, 0.16], shinL: [0.1, 0, 0], legR: [0.04, 0, -0.14], shinR: [0.06, 0, 0] } }, hide, undefined),
    ],
  };
}

/** Bayonet / rifle lunge thrust attack (+Z). */
export function attackThrust(hide?: string[]): P {
  return {
    id: 'attack',
    duration: 0.68,
    frames: 4,
    loop: false,
    keyframes: [
      withHidden({ t: 0.0, rootPos: [0, 0, -0.06], parts: { torso: [-0.08, -0.22, 0], armR: [0.25, -0.12, 0], forearmR: [-0.15, 0, 0], weaponR: [-0.06, 0, 0], armL: [-0.18, 0.15, 0], legL: [-0.15, 0, 0], legR: [0.15, 0, 0] } }, hide, undefined),
      withHidden({ t: 0.33, rootPos: [0, 0.03, -0.14], parts: { torso: [-0.16, -0.35, 0], armR: [0.38, -0.18, -0.08], forearmR: [-0.32, 0, 0], weaponR: [-0.12, 0, 0], armL: [-0.30, 0.25, 0], legL: [-0.28, 0, 0], legR: [0.26, 0, 0] } }, hide, undefined),
      withHidden({ t: 0.67, rootPos: [0, -0.01, 0.24], parts: { torso: [0.24, 0.22, 0], armR: [-0.45, 0.12, 0], forearmR: [0.08, 0, 0], weaponR: [0.06, 0, 0], armL: [-0.38, -0.1, 0], legL: [-0.48, 0, 0], shinL: [0.26, 0, 0], legR: [0.36, 0, 0] }, partsPos: { weaponR: [0.0, 0.0, 0.32] } }, hide, hide),
      withHidden({ t: 1.0, rootPos: [0, -0.02, 0.14], parts: { torso: [0.16, 0.16, 0], armR: [-0.28, 0.08, 0], forearmR: [-0.05, 0, 0], weaponR: [0.02, 0, 0], armL: [-0.20, 0, 0], legL: [-0.26, 0, 0], legR: [0.20, 0, 0] }, partsPos: { weaponR: [0.0, 0.0, 0.14] } }, hide, undefined),
    ],
  };
}

/** Energy baton / sword overhead slash with raised shield. */
export function attackShieldSlash(hasShield = true): P {
  return {
    id: 'attack',
    duration: 0.72,
    frames: 4,
    loop: false,
    keyframes: [
      { t: 0.0, rootPos: [0, 0, 0], parts: { torso: [0.04, -0.10, 0], head: [-0.02, 0.08, 0], armR: [-0.35, -0.10, -0.12], forearmR: [-0.30, 0, 0], weaponR: [0.08, 0, 0], ...(hasShield ? { armL: [-0.35, 0.25, 0.12], forearmL: [-0.25, 0, 0] } : {}) } },
      { t: 0.33, rootPos: [0, 0.04, -0.10], parts: { torso: [-0.22, -0.45, -0.08], head: [0.16, 0.36, 0], armR: [-2.25, -0.20, -0.22], forearmR: [-0.55, 0, 0], weaponR: [-0.40, 0, 0], ...(hasShield ? { armL: [-0.62, 0.35, 0.16], forearmL: [-0.35, 0, 0] } : {}), legL: [-0.22, 0, 0], legR: [0.22, 0, 0] } },
      { t: 0.67, rootPos: [0, -0.02, 0.22], parts: { torso: [0.26, 0.20, 0.05], head: [-0.18, -0.14, 0], armR: [-0.85, 0.14, 0.08], forearmR: [-0.08, 0, 0], weaponR: [0.22, 0, 0], ...(hasShield ? { armL: [-0.45, 0.18, 0.12], forearmL: [-0.20, 0, 0] } : {}), legL: [-0.48, 0, 0], shinL: [0.26, 0, 0], legR: [0.35, 0, 0] } },
      { t: 1.0, rootPos: [0, -0.05, 0.15], parts: { torso: [0.44, 0.58, 0.14], head: [-0.30, -0.42, 0], armR: [0.52, 0.55, 0.42], forearmR: [-0.22, 0, 0], weaponR: [0.68, 0.24, 0], ...(hasShield ? { armL: [-0.30, 0.10, 0.10], forearmL: [-0.18, 0, 0] } : {}), legL: [-0.32, 0, 0], legR: [0.24, 0, 0] } },
    ],
  };
}

/** Heavy Gravity Hammer wind-up and ground smash. */
export function attackHammerSlam(): P {
  return {
    id: 'attack',
    duration: 0.85,
    frames: 4,
    loop: false,
    keyframes: [
      { t: 0.0, rootPos: [0, 0, 0], parts: { torso: [0.05, -0.15, 0], armR: [-0.40, -0.10, -0.1], forearmR: [-0.30, 0, 0], armL: [-0.55, 0.25, 0.15], forearmL: [-0.35, 0, 0], weaponR: [0.05, 0, 0] } },
      { t: 0.33, rootPos: [0, 0.08, -0.15], parts: { torso: [-0.35, -0.20, 0], head: [0.20, 0.15, 0], armR: [-2.45, 0.05, -0.15], forearmR: [-0.45, 0, 0], armL: [-2.15, -0.08, 0.22], forearmL: [-0.40, 0, 0], weaponR: [-0.45, 0, 0], legL: [-0.20, 0, 0], legR: [0.20, 0, 0] } },
      { t: 0.67, rootPos: [0, -0.04, 0.24], parts: { torso: [0.42, 0.15, 0], head: [-0.25, -0.10, 0], armR: [-0.55, 0.05, 0.05], forearmR: [-0.10, 0, 0], armL: [-0.48, -0.05, 0.05], forearmL: [-0.10, 0, 0], weaponR: [0.38, 0, 0], legL: [-0.50, 0, 0], shinL: [0.32, 0, 0], legR: [0.38, 0, 0] } },
      { t: 1.0, rootPos: [0, -0.10, 0.18], parts: { torso: [0.58, 0.20, 0], head: [-0.34, -0.12, 0], armR: [0.28, 0.12, 0.15], forearmR: [-0.18, 0, 0], armL: [0.22, -0.10, -0.12], forearmL: [-0.16, 0, 0], weaponR: [0.65, 0, 0], legL: [-0.42, 0, 0], shinL: [0.26, 0, 0], legR: [0.32, 0, 0] } },
    ],
  };
}

/** Firearm recoil clip with muzzleFlash visible ONLY on t=0.33. */
export function attackRifleRecoil(kickScale = 1.0, hide: string[] = ['muzzleFlash']): P {
  const k = kickScale;
  return {
    id: 'attack',
    duration: 0.58,
    frames: 4,
    loop: false,
    keyframes: [
      withHidden({ t: 0.0, rootPos: [0, 0, 0], parts: { torso: [0.05, 0, 0], armR: [-0.08, 0, 0], forearmR: [0, 0, 0], armL: [-0.08, 0, 0], weaponR: [0, 0, 0] } }, hide, undefined),
      withHidden({ t: 0.33, rootPos: [0, 0.01 * k, -0.06 * k], parts: { torso: [-0.15 * k, -0.06 * k, 0], head: [0.08 * k, 0.04, 0], armR: [-0.32 * k, 0, 0], forearmR: [-0.12 * k, 0, 0], armL: [-0.26 * k, 0, 0], weaponR: [-0.22 * k, 0, 0] } }, hide, hide),
      withHidden({ t: 0.67, rootPos: [0, 0, -0.03 * k], parts: { torso: [-0.06 * k, -0.02, 0], armR: [-0.16 * k, 0, 0], forearmR: [-0.05 * k, 0, 0], armL: [-0.12 * k, 0, 0], weaponR: [-0.09 * k, 0, 0] } }, hide, undefined),
      withHidden({ t: 1.0, rootPos: [0, 0, -0.015 * k], parts: { torso: [-0.02 * k, 0, 0], armR: [-0.11 * k, 0, 0], forearmR: [-0.02 * k, 0, 0], armL: [-0.06 * k, 0, 0], weaponR: [-0.04 * k, 0, 0] } }, hide, undefined),
    ],
  };
}

/** Field Medic healing channel clip (raises heal scanner upward, pulses cyan orb). */
export function attackMedicHeal(hide: string[] = ['muzzleFlash']): P {
  return {
    id: 'attack',
    duration: 0.9,
    frames: 4,
    loop: false,
    keyframes: [
      withHidden({ t: 0.0, rootPos: [0, 0, 0], parts: { torso: [0.04, 0, 0], armR: [-0.25, 0, 0], forearmR: [-0.2, 0, 0], armL: [-0.15, 0.12, 0], weaponR: [0, 0, 0] } }, hide, undefined),
      withHidden({ t: 0.33, rootPos: [0, 0.05, 0], parts: { torso: [-0.12, 0, 0], head: [-0.18, 0, 0], armR: [-1.25, 0, -0.1], forearmR: [-0.35, 0, 0], armL: [-0.55, 0.25, 0.12], weaponR: [-0.35, 0, 0] } }, hide, hide),
      withHidden({ t: 0.67, rootPos: [0, 0.08, 0], parts: { torso: [-0.16, 0, 0], head: [-0.22, 0, 0], armR: [-1.52, 0, -0.08], forearmR: [-0.28, 0, 0], armL: [-0.72, 0.32, 0.14], weaponR: [-0.45, 0, 0] } }, hide, hide),
      withHidden({ t: 1.0, rootPos: [0, 0.03, 0], parts: { torso: [-0.05, 0, 0], head: [-0.08, 0, 0], armR: [-0.85, 0, -0.05], forearmR: [-0.20, 0, 0], armL: [-0.40, 0.15, 0.08], weaponR: [-0.18, 0, 0] } }, hide, undefined),
    ],
  };
}

/** Quad-wheeled Warthog cavalry animations (wheels = mountLegFL/FR/BL/BR). */
export function warthogAnims(hide: string[] = ['muzzleFlash']): P[] {
  return [
    {
      id: 'rest', duration: 1.4, loop: true, frames: 4,
      keyframes: [
        withHidden({ t: 0.0, rootPos: [0, 0, 0], parts: { horseBody: [0, 0, 0], torso: [0, 0, 0], weaponR: [0, 0, 0] } }, hide, undefined),
        withHidden({ t: 0.33, rootPos: [0, 0.015, 0], parts: { horseBody: [0.008, 0, 0], torso: [0.02, 0.04, 0], weaponR: [0, 0.04, 0] } }, hide, undefined),
        withHidden({ t: 0.67, rootPos: [0, 0.005, 0], parts: { horseBody: [-0.006, 0, 0], torso: [0.01, -0.04, 0], weaponR: [0, -0.04, 0] } }, hide, undefined),
        withHidden({ t: 1.0, rootPos: [0, 0, 0], parts: { horseBody: [0, 0, 0], torso: [0, 0, 0], weaponR: [0, 0, 0] } }, hide, undefined),
      ],
    },
    {
      id: 'move', duration: 0.58, loop: true, frames: 4,
      keyframes: [
        withHidden({ t: 0.0, rootPos: [0, 0.0, 0], parts: { mountLegFL: [-0.45, 0, 0], mountLegBR: [-0.45, 0, 0], mountLegFR: [0.45, 0, 0], mountLegBL: [0.45, 0, 0], horseBody: [0.02, 0, 0], torso: [0.05, 0, 0] } }, hide, undefined),
        withHidden({ t: 0.33, rootPos: [0, 0.045, 0], parts: { mountLegFL: [1.55, 0, 0], mountLegBR: [1.55, 0, 0], mountLegFR: [2.15, 0, 0], mountLegBL: [2.15, 0, 0], horseBody: [-0.02, 0, 0], torso: [-0.02, 0, 0] } }, hide, undefined),
        withHidden({ t: 0.67, rootPos: [0, 0.0, 0], parts: { mountLegFL: [3.65, 0, 0], mountLegBR: [3.65, 0, 0], mountLegFR: [4.25, 0, 0], mountLegBL: [4.25, 0, 0], horseBody: [0.02, 0, 0], torso: [0.05, 0, 0] } }, hide, undefined),
        withHidden({ t: 1.0, rootPos: [0, 0.045, 0], parts: { mountLegFL: [5.83, 0, 0], mountLegBR: [5.83, 0, 0], mountLegFR: [6.28, 0, 0], mountLegBL: [6.28, 0, 0], horseBody: [-0.015, 0, 0], torso: [-0.02, 0, 0] } }, hide, undefined),
      ],
    },
    {
      id: 'attack', duration: 0.56, loop: false, frames: 4,
      keyframes: [
        withHidden({ t: 0.0, rootPos: [0, 0, 0], parts: { horseBody: [0, 0, 0], armR: [0, 0, 0], weaponR: [0, 0, 0] } }, hide, undefined),
        withHidden({ t: 0.33, rootPos: [0, 0.01, -0.05], parts: { horseBody: [-0.04, 0, 0], torso: [-0.08, 0, 0], weaponR: [-0.14, 0, 0] } }, hide, hide),
        withHidden({ t: 0.67, rootPos: [0, 0, -0.02], parts: { horseBody: [-0.02, 0, 0], torso: [-0.04, 0, 0], weaponR: [-0.06, 0, 0] } }, hide, undefined),
        withHidden({ t: 1.0, rootPos: [0, 0, -0.01], parts: { horseBody: [-0.01, 0, 0], torso: [-0.01, 0, 0], weaponR: [-0.02, 0, 0] } }, hide, undefined),
      ],
    },
    {
      id: 'death', duration: 0.9, loop: false, frames: 3,
      keyframes: [
        withHidden({ t: 0.0, rootPos: [0, 0, 0], parts: { horseBody: [0, 0, 0], torso: [0, 0, 0], head: [0, 0, 0] } }, hide, undefined),
        withHidden({ t: 0.5, rootPos: [0, -0.18, -0.08], parts: { horseBody: [-0.22, 0, 0.48], torso: [-0.4, 0, 0.25], head: [-0.25, 0, 0] } }, hide, undefined),
        withHidden({ t: 1.0, rootPos: [0, -0.45, -0.12], parts: { horseBody: [-0.10, 0, 1.35], torso: [-0.55, 0, 0.35], head: [-0.35, 0.25, 0] } }, hide, undefined),
      ],
    },
  ];
}

/** Hover Ghost skirmisher animations (thruster pads = mountLegFL/FR/BL/BR). */
export function hoverGhostAnims(hide: string[] = ['muzzleFlash']): P[] {
  return [
    {
      id: 'rest', duration: 1.4, loop: true, frames: 4,
      keyframes: [
        withHidden({ t: 0.0, rootPos: [0, 0.0, 0], parts: { horseBody: [0, 0, 0], torso: [0.08, 0, 0] } }, hide, undefined),
        withHidden({ t: 0.33, rootPos: [0, 0.08, 0], parts: { horseBody: [-0.03, 0, 0.02], torso: [0.05, 0, 0] } }, hide, undefined),
        withHidden({ t: 0.67, rootPos: [0, 0.03, 0], parts: { horseBody: [0.02, 0, -0.02], torso: [0.10, 0, 0] } }, hide, undefined),
        withHidden({ t: 1.0, rootPos: [0, 0.0, 0], parts: { horseBody: [0, 0, 0], torso: [0.08, 0, 0] } }, hide, undefined),
      ],
    },
    {
      id: 'move', duration: 0.65, loop: true, frames: 4,
      keyframes: [
        withHidden({ t: 0.0, rootPos: [0, 0.04, 0], parts: { mountLegFL: [-0.25, 0, 0], mountLegBR: [-0.25, 0, 0], mountLegFR: [0.25, 0, 0], mountLegBL: [0.25, 0, 0], horseBody: [0.08, 0, 0.05], torso: [0.14, 0, 0] } }, hide, undefined),
        withHidden({ t: 0.33, rootPos: [0, 0.14, 0], parts: { mountLegFL: [0.0, 0, 0], mountLegBR: [0.0, 0, 0], mountLegFR: [0.0, 0, 0], mountLegBL: [0.0, 0, 0], horseBody: [0.05, 0, 0], torso: [0.12, 0, 0] } }, hide, undefined),
        withHidden({ t: 0.67, rootPos: [0, 0.06, 0], parts: { mountLegFL: [0.25, 0, 0], mountLegBR: [0.25, 0, 0], mountLegFR: [-0.25, 0, 0], mountLegBL: [-0.25, 0, 0], horseBody: [0.08, 0, -0.05], torso: [0.14, 0, 0] } }, hide, undefined),
        withHidden({ t: 1.0, rootPos: [0, 0.14, 0], parts: { mountLegFL: [0.0, 0, 0], mountLegBR: [0.0, 0, 0], mountLegFR: [0.0, 0, 0], mountLegBL: [0.0, 0, 0], horseBody: [0.05, 0, 0], torso: [0.12, 0, 0] } }, hide, undefined),
      ],
    },
    {
      id: 'attack', duration: 0.56, loop: false, frames: 4,
      keyframes: [
        withHidden({ t: 0.0, rootPos: [0, 0.06, 0], parts: { horseBody: [0, 0, 0], weaponR: [0, 0, 0] } }, hide, undefined),
        withHidden({ t: 0.33, rootPos: [0, 0.08, -0.09], parts: { horseBody: [-0.08, 0, 0], torso: [-0.08, 0, 0], weaponR: [-0.12, 0, 0] } }, hide, hide),
        withHidden({ t: 0.67, rootPos: [0, 0.06, -0.03], parts: { horseBody: [-0.03, 0, 0], torso: [-0.03, 0, 0], weaponR: [-0.04, 0, 0] } }, hide, undefined),
        withHidden({ t: 1.0, rootPos: [0, 0.05, -0.01], parts: { horseBody: [-0.01, 0, 0], torso: [-0.01, 0, 0], weaponR: [-0.02, 0, 0] } }, hide, undefined),
      ],
    },
    {
      id: 'death', duration: 0.9, loop: false, frames: 3,
      keyframes: [
        withHidden({ t: 0.0, rootPos: [0, 0.06, 0], parts: { horseBody: [0, 0, 0], torso: [0, 0, 0] } }, hide, undefined),
        withHidden({ t: 0.5, rootPos: [0, -0.10, -0.1], parts: { horseBody: [-0.3, 0.25, 0.65], torso: [-0.45, 0, 0.2] } }, hide, undefined),
        withHidden({ t: 1.0, rootPos: [0, -0.35, -0.15], parts: { horseBody: [-0.15, 0.35, 1.48], torso: [-0.6, 0, 0.3] } }, hide, undefined),
      ],
    },
  ];
}

/** Heavy Scorpion Tank & Direct Railgun Turret animations. */
export function siegeTankAnims(hide: string[] = ['muzzleFlash'], isHeavy = true): P[] {
  const recZ = isHeavy ? -0.16 : -0.10;
  const barrelPitch = isHeavy ? -0.22 : -0.14;
  return [
    {
      id: 'rest', duration: 1.6, loop: true, frames: 4,
      keyframes: [
        withHidden({ t: 0.0, rootPos: [0, 0, 0], parts: { chassis: [0, 0, 0], turret: [0, 0, 0] } }, hide, undefined),
        withHidden({ t: 0.33, rootPos: [0, 0.012, 0], parts: { chassis: [0.006, 0, 0], turret: [0, 0.035, 0] } }, hide, undefined),
        withHidden({ t: 0.67, rootPos: [0, 0.004, 0], parts: { chassis: [-0.004, 0, 0], turret: [0, -0.035, 0] } }, hide, undefined),
        withHidden({ t: 1.0, rootPos: [0, 0, 0], parts: { chassis: [0, 0, 0], turret: [0, 0, 0] } }, hide, undefined),
      ],
    },
    {
      id: 'move', duration: 0.8, loop: true, frames: 4,
      keyframes: [
        withHidden({ t: 0.0, rootPos: [0, 0, 0], parts: { chassis: [0.02, 0, 0], turret: [0, 0.02, 0] } }, hide, undefined),
        withHidden({ t: 0.33, rootPos: [0, 0.035, 0], parts: { chassis: [-0.018, 0, 0], turret: [0, 0, 0] } }, hide, undefined),
        withHidden({ t: 0.67, rootPos: [0, 0, 0], parts: { chassis: [-0.02, 0, 0], turret: [0, -0.02, 0] } }, hide, undefined),
        withHidden({ t: 1.0, rootPos: [0, 0.035, 0], parts: { chassis: [0.018, 0, 0], turret: [0, 0, 0] } }, hide, undefined),
      ],
    },
    {
      id: 'attack', duration: isHeavy ? 0.88 : 0.68, loop: false, frames: 4,
      keyframes: [
        withHidden({ t: 0.0, rootPos: [0, 0, 0], parts: { turret: [0, 0, 0], gunBarrel: [0, 0, 0], chassis: [0, 0, 0] } }, hide, undefined),
        withHidden({ t: 0.33, rootPos: [0, 0, recZ], parts: { turret: [-0.09, 0, 0], gunBarrel: [barrelPitch, 0, 0], chassis: [-0.05, 0, 0] }, partsPos: { gunBarrel: [0, 0, isHeavy ? -0.32 : -0.16] } }, hide, hide),
        withHidden({ t: 0.67, rootPos: [0, 0.02, recZ * 0.45], parts: { turret: [-0.04, 0, 0], gunBarrel: [barrelPitch * 0.4, 0, 0], chassis: [-0.02, 0, 0] }, partsPos: { gunBarrel: [0, 0, isHeavy ? -0.10 : -0.05] } }, hide, undefined),
        withHidden({ t: 1.0, rootPos: [0, 0, recZ * 0.14], parts: { turret: [-0.015, 0, 0], gunBarrel: [barrelPitch * 0.15, 0, 0], chassis: [0, 0, 0] } }, hide, undefined),
      ],
    },
  ];
}

/** Quadruped alien creature animations. */
export function quadFaunaAnims(): P[] {
  return [
    {
      id: 'rest', duration: 1.8, loop: true, frames: 4,
      keyframes: [
        { t: 0.0, rootPos: [0, 0, 0], parts: { body: [0, 0, 0], tail: [0, 0, 0] } },
        { t: 0.33, rootPos: [0, 0.015, 0], parts: { body: [0.02, 0, 0], tail: [0.04, 0.12, 0] } },
        { t: 0.67, rootPos: [0, 0.005, 0], parts: { body: [-0.01, 0, 0], tail: [-0.03, -0.12, 0] } },
        { t: 1.0, rootPos: [0, 0, 0], parts: { body: [0, 0, 0], tail: [0, 0, 0] } },
      ],
    },
    {
      id: 'move', duration: 0.66, loop: true, frames: 4,
      keyframes: [
        { t: 0.0, rootPos: [0, 0, 0], parts: { legFL: [-0.45, 0, 0], legBR: [-0.45, 0, 0], legFR: [0.45, 0, 0], legBL: [0.45, 0, 0], body: [0.02, 0.05, 0], tail: [0, -0.14, 0] } },
        { t: 0.33, rootPos: [0, 0.04, 0], parts: { legFL: [0, 0, 0], legBR: [0, 0, 0], legFR: [0, 0, 0], legBL: [0, 0, 0], body: [-0.01, 0, 0], tail: [0, 0, 0] } },
        { t: 0.67, rootPos: [0, 0, 0], parts: { legFL: [0.45, 0, 0], legBR: [0.45, 0, 0], legFR: [-0.45, 0, 0], legBL: [-0.45, 0, 0], body: [0.02, -0.05, 0], tail: [0, 0.14, 0] } },
        { t: 1.0, rootPos: [0, 0.04, 0], parts: { legFL: [0, 0, 0], legBR: [0, 0, 0], legFR: [0, 0, 0], legBL: [0, 0, 0], body: [-0.01, 0, 0], tail: [0, 0, 0] } },
      ],
    },
  ];
}

/** Flying recon drone / bird animations. */
export function flyingFaunaAnims(): P[] {
  return [
    {
      id: 'rest', duration: 1.4, loop: true, frames: 4,
      keyframes: [
        { t: 0.0, rootPos: [0, 0, 0], parts: { body: [0, 0, 0], wingL: [0, 0, 0], wingR: [0, 0, 0] } },
        { t: 0.33, rootPos: [0, 0.08, 0], parts: { body: [0.04, 0, 0.03], wingL: [0, 0, 0.18], wingR: [0, 0, -0.18] } },
        { t: 0.67, rootPos: [0, 0.02, 0], parts: { body: [-0.03, 0, -0.03], wingL: [0, 0, -0.12], wingR: [0, 0, 0.12] } },
        { t: 1.0, rootPos: [0, 0, 0], parts: { body: [0, 0, 0], wingL: [0, 0, 0], wingR: [0, 0, 0] } },
      ],
    },
    {
      id: 'move', duration: 0.62, loop: true, frames: 4,
      keyframes: [
        { t: 0.0, rootPos: [0, 0.0, 0], parts: { body: [0.12, 0, 0], wingL: [0, 0, 0.42], wingR: [0, 0, -0.42] } },
        { t: 0.33, rootPos: [0, 0.12, 0], parts: { body: [0.08, 0, 0], wingL: [0, 0, 0.0], wingR: [0, 0, 0.0] } },
        { t: 0.67, rootPos: [0, 0.0, 0], parts: { body: [0.12, 0, 0], wingL: [0, 0, -0.42], wingR: [0, 0, 0.42] } },
        { t: 1.0, rootPos: [0, 0.12, 0], parts: { body: [0.08, 0, 0], wingL: [0, 0, 0.0], wingR: [0, 0, 0.0] } },
      ],
    },
  ];
}
