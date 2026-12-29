/** Animation clip builders for V4 (deterministic, 4-keyframe clips). */
export type V3 = [number, number, number];
export interface Key {
  t: number;
  rootPos?: V3;
  parts?: Record<string, V3>;
  partsPos?: Record<string, V3>;
  hiddenParts?: string[];
  partsVisible?: Record<string, boolean>;
}
export function clip(id: string, duration: number, loop: boolean, keys: Key[]): Record<string, any> {
  return { id, duration, loop, frames: keys.length, keyframes: keys };
}
export const T4 = [0, 0.33, 0.67, 1.0];

/** Standard humanoid skeleton pivots (meters, rest pose). b = bulk factor. */
export function humanoidBones(b = 1): Record<string, { parent: string | null; pivot: V3 }> {
  const x = 0.27 * b, fx = 0.362 * b, lx = 0.12 * b;
  return {
    pelvis: { parent: null, pivot: [0, 0.98, 0] },
    torso: { parent: 'pelvis', pivot: [0, 1.02, 0] },
    head: { parent: 'torso', pivot: [0, 1.56, 0] },
    armL: { parent: 'torso', pivot: [x, 1.48, 0] },
    forearmL: { parent: 'armL', pivot: [fx, 1.24, 0.08] },
    shieldL: { parent: 'forearmL', pivot: [fx + 0.05, 1.12, 0.34] },
    armR: { parent: 'torso', pivot: [-x, 1.48, 0] },
    forearmR: { parent: 'armR', pivot: [-fx, 1.24, 0.08] },
    weaponR: { parent: 'forearmR', pivot: [-fx, 1.02, 0.27] },
    backpack: { parent: 'torso', pivot: [0, 1.3, -0.2] },
    legL: { parent: 'pelvis', pivot: [lx, 0.94, 0] },
    shinL: { parent: 'legL', pivot: [lx * 1.06, 0.5, 0.02] },
    legR: { parent: 'pelvis', pivot: [-lx, 0.94, 0] },
    shinR: { parent: 'legR', pivot: [-lx * 1.06, 0.5, 0.02] },
  };
}

export interface BipedClipOpts {
  b?: number;
  shield?: boolean;
  muzzle?: boolean;
  flashPart?: string;
  hold?: Record<string, V3>;
  heavy?: boolean;
}

function hideMuzzle(o: BipedClipOpts): Pick<Key, 'hiddenParts'> {
  return o.muzzle ? { hiddenParts: [o.flashPart ?? 'muzzleFlash'] } : {};
}

export function bipedRest(o: BipedClipOpts = {}): Record<string, any> {
  const hold = o.hold ?? {};
  const parts: Record<string, V3> = {
    torso: [0.03, 0, 0], head: [0, 0, 0], armL: [-0.08, 0, 0], forearmL: [-0.05, 0, 0],
    armR: [-0.1, 0, 0], forearmR: [-0.05, 0, 0], weaponR: [0, 0, 0], ...hold,
  };
  if (o.shield) parts.shieldL = [0, 0, 0];
  const keys: Key[] = T4.map((t, i) => {
    const up = i === 1 || i === 3;
    const p: Record<string, V3> = {
      torso: up ? [0.055, 0.02, 0] : [0.03, i === 2 ? 0.035 : 0, 0],
      head: up ? [0.02, -0.02, 0] : [0, i === 2 ? 0.02 : 0, 0],
      armL: [-0.08 - (up ? 0.025 : 0), 0, 0], forearmL: [-0.05 - (up ? 0.02 : 0), 0, 0],
      armR: [-0.1 - (up ? 0.03 : 0), 0, 0], forearmR: [-0.05 - (up ? 0.02 : 0), 0, 0],
      weaponR: [up ? 0.02 : 0, 0, 0], ...hold,
    };
    if (o.shield) p.shieldL = [up ? 0.02 : 0, 0, 0];
    return { t, rootPos: [0, up ? 0.012 : 0, 0], parts: p, ...hideMuzzle(o) };
  });
  return clip('rest', 1.6, true, keys);
}

export function bipedMove(o: BipedClipOpts = {}): Record<string, any> {
  const hold: Record<string, V3> = o.hold ?? {};
  const sh: Record<string, V3> = o.shield ? { shieldL: [0.04, 0.05, 0] } : {};
  const k0: Record<string, V3> = {
    torso: [0.12, 0.12, 0], head: [-0.08, -0.1, 0],
    legL: [-0.52, 0, 0], shinL: [0.22, 0, 0], legR: [0.46, 0, 0], shinR: [0.34, 0, 0],
    armL: [0.38, 0, 0.08], forearmL: [-0.3, 0, 0], armR: [-0.36, 0, -0.08], forearmR: [-0.26, 0, 0], weaponR: [0.1, 0, 0],
  };
  const k1: Record<string, V3> = {
    torso: [0.14, 0, 0], head: [-0.1, 0, 0],
    legL: [-0.06, 0, 0], shinL: [0.18, 0, 0], legR: [0.1, 0, 0], shinR: [0.3, 0, 0],
    armL: [0.06, 0, 0.08], forearmL: [-0.28, 0, 0], armR: [-0.06, 0, -0.08], forearmR: [-0.24, 0, 0], weaponR: [0.06, 0, 0],
  };
  const k2: Record<string, V3> = {
    torso: [0.12, -0.12, 0], head: [-0.08, 0.1, 0],
    legL: [0.46, 0, 0], shinL: [0.34, 0, 0], legR: [-0.52, 0, 0], shinR: [0.22, 0, 0],
    armL: [-0.38, 0, 0.08], forearmL: [-0.3, 0, 0], armR: [0.32, 0, -0.08], forearmR: [-0.3, 0, 0], weaponR: [0.14, 0, 0],
  };
  const k3: Record<string, V3> = {
    torso: [0.14, 0, 0], head: [-0.1, 0, 0],
    legL: [0.1, 0, 0], shinL: [0.3, 0, 0], legR: [-0.06, 0, 0], shinR: [0.18, 0, 0],
    armL: [-0.06, 0, 0.08], forearmL: [-0.28, 0, 0], armR: [0.06, 0, -0.08], forearmR: [-0.26, 0, 0], weaponR: [0.08, 0, 0],
  };
  const merge = (base: Record<string, V3>, extra: Record<string, V3>): Record<string, V3> => ({ ...base, ...extra });
  const keys: Key[] = [
    { t: 0.0, rootPos: [0, 0, 0], parts: merge(k0, { ...hold, ...sh }), ...hideMuzzle(o) },
    { t: 0.33, rootPos: [0, 0.05, 0], parts: merge(k1, hold), ...hideMuzzle(o) },
    { t: 0.67, rootPos: [0, 0, 0], parts: merge(k2, { ...hold, ...(o.shield ? { shieldL: [-0.03, -0.04, 0] } : {}) }), ...hideMuzzle(o) },
    { t: 1.0, rootPos: [0, 0.05, 0], parts: merge(k3, hold), ...hideMuzzle(o) },
  ];
  return clip('move', 0.8, true, keys);
}

export function bipedDeath(o: BipedClipOpts = {}): Record<string, any> {
  const hold = o.hold ?? {};
  const keys: Key[] = [
    {
      t: 0.0, rootPos: [0, 0, 0], ...hideMuzzle(o),
      parts: { pelvis: [0, 0, 0], torso: [0, 0, 0], head: [0, 0, 0], armL: [0, 0, 0], forearmL: [0, 0, 0], armR: [0, 0, 0], forearmR: [0, 0, 0], weaponR: [0, 0, 0], legL: [0, 0, 0], legR: [0, 0, 0], ...hold, ...(o.shield ? { shieldL: [0, 0, 0] as V3 } : {}) },
    },
    {
      t: 0.5, rootPos: [0, -0.35, -0.2], ...hideMuzzle(o),
      parts: { pelvis: [-0.75, 0, 0.1], torso: [-0.25, 0.1, 0.08], head: [-0.1, 0.2, -0.15], armL: [-0.7, 0, 0.55], forearmL: [-0.3, 0, 0], armR: [-0.5, 0, -0.55], forearmR: [-0.2, 0, 0], weaponR: [0.3, 0, 0], legL: [0.35, 0, 0.1], shinL: [0.3, 0, 0], legR: [0.28, 0, -0.1], shinR: [0.25, 0, 0], ...(o.shield ? { shieldL: [-0.4, 0, 0.4] as V3 } : {}) },
    },
    {
      t: 1.0, rootPos: [0, -0.82, -0.45], ...hideMuzzle(o),
      parts: { pelvis: [-1.52, 0, 0.06], torso: [-0.08, 0.05, 0.04], head: [-0.05, 0.25, -0.15], armL: [-0.15, 0, 1.0], forearmL: [-0.15, 0, 0], armR: [-0.12, 0, -0.9], forearmR: [-0.1, 0, 0], weaponR: [0.75, 0.3, 0], legL: [0.12, 0, 0.16], shinL: [0.12, 0, 0], legR: [0.06, 0, -0.15], shinR: [0.08, 0, 0], ...(o.shield ? { shieldL: [-0.2, 0, 0.75] as V3 } : {}) },
    },
  ];
  return clip('death', 0.95, false, keys);
}

/** Static prop sine sway idle on a named part. */
export function swayIdle(part: string, amp = 0.045, freq = 0.8, axis: 'rotX' | 'rotY' | 'rotZ' = 'rotZ'): Record<string, any>[] {
  return [{ name: 'idle', tracks: [{ part, axis, amp, freq }] }];
}
