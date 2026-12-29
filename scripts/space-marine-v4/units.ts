/**
 * Halo / Space Marine combat units (9 char.* + support.field_medic + 2 siege.*).
 * All weapons point strictly +Z. All moving units include explicit customAnimations.
 */
import { HaloKit, PAL, shade } from './kit.ts';
import {
  bipedRest, bipedMove, bipedDeath,
  attackThrust, attackShieldSlash, attackHammerSlam,
  attackRifleRecoil, attackMedicHeal,
  warthogAnims, hoverGhostAnims, siegeTankAnims,
} from './anims.ts';
import { CONTRACT_TARGET_M, fitAndGround } from '../v4/contract.ts';
import { polyAirfoil, polyCircle, polyPolygon, polyRect, polyStadium, type P, type Vec2 } from '../v4/kit.ts';

function bipedParents(extra: Record<string, string | null> = {}): Record<string, string | null> {
  return {
    pelvis: null,
    torso: 'pelvis',
    head: 'torso',
    armL: 'torso',
    forearmL: 'armL',
    armR: 'torso',
    forearmR: 'armR',
    weaponR: 'forearmR',
    legL: 'pelvis',
    shinL: 'legL',
    legR: 'pelvis',
    shinR: 'legR',
    ...extra,
  };
}

function bipedBones(s = 1.0, extra: Record<string, P> = {}): Record<string, P> {
  return {
    pelvis:   { parent: null,       pivot: [0, 0.90 * s, 0] },
    torso:    { parent: 'pelvis',   pivot: [0, 0.98 * s, 0] },
    head:     { parent: 'torso',    pivot: [0, 1.56 * s, 0] },
    armL:     { parent: 'torso',    pivot: [0.24 * s, 1.44 * s, 0] },
    forearmL: { parent: 'armL',     pivot: [0.30 * s, 1.24 * s, 0.14 * s] },
    armR:     { parent: 'torso',    pivot: [-0.24 * s, 1.44 * s, 0] },
    forearmR: { parent: 'armR',     pivot: [-0.30 * s, 1.24 * s, 0.12 * s] },
    weaponR:  { parent: 'forearmR', pivot: [-0.22 * s, 1.22 * s, 0.30 * s] },
    legL:     { parent: 'pelvis',   pivot: [0.125 * s, 0.86 * s, 0] },
    shinL:    { parent: 'legL',     pivot: [0.132 * s, 0.46 * s, 0.02 * s] },
    legR:     { parent: 'pelvis',   pivot: [-0.125 * s, 0.86 * s, 0] },
    shinR:    { parent: 'legR',     pivot: [-0.132 * s, 0.46 * s, 0.02 * s] },
    ...extra,
  };
}

function addMuzzleFlash(k: HaloKit, x: number, y: number, z: number, r = 0.055, color: string = PAL.amberHot): void {
  k.ell('muzzleFlash', x, y, z, r, r, r * 1.45, color, {
    emissive: true, emissiveIntensity: 2.3, radialSegs: 8, heightSegs: 5,
  });
  k.ell('muzzleFlash', x, y, z + r * 0.55, r * 0.52, r * 0.52, r * 1.0, '#ffffff', {
    emissive: true, emissiveIntensity: 2.5, radialSegs: 6, heightSegs: 4,
  });
}

/** MA5C / Assault Rifle silhouette pointing +Z. */
function buildAssaultRifle(k: HaloKit, gx: number, gy: number, gz: number, withBayonet = false, scale = 1.0): number {
  const s = scale;
  // Buttstock
  k.box('weaponR', gx, gy, gz - 0.12 * s, 0.065 * s, 0.12 * s, 0.24 * s, PAL.gunmetal, { bevel: 0.012 * s, metalness: 0.45 });
  // Bullpup curved shroud receiver
  k.box('weaponR', gx, gy + 0.03 * s, gz + 0.16 * s, 0.08 * s, 0.15 * s, 0.44 * s, PAL.steelLo, { bevel: 0.018 * s, metalness: 0.55 });
  // Sloped top cowling + ammo counter
  k.box('weaponR', gx, gy + 0.11 * s, gz + 0.22 * s, 0.065 * s, 0.055 * s, 0.34 * s, PAL.steel, { bevel: 0.012 * s, metalness: 0.5 });
  k.pbox('weaponR', gx, gy + 0.135 * s, gz + 0.14 * s, 0.048 * s, 0.025 * s, 0.05 * s, PAL.cyan, { emissive: true, emissiveIntensity: 1.4 });
  // Magazine (rear bullpup)
  k.box('weaponR', gx, gy - 0.10 * s, gz + 0.02 * s, 0.048 * s, 0.14 * s, 0.09 * s, PAL.suitLo, { bevel: 0.01 * s, rot: [-0.15, 0, 0] });
  // Heavy barrel + flashlight under-barrel
  const muzzleZ = gz + 0.68 * s;
  k.cylBetween('weaponR', gx, gy + 0.03 * s, gz + 0.36 * s, gx, gy + 0.03 * s, muzzleZ, 0.038 * s, 0.036 * s, PAL.iron, { radialSegments: 8, metalness: 0.72 });
  k.cylBetween('weaponR', gx, gy - 0.04 * s, gz + 0.34 * s, gx, gy - 0.04 * s, gz + 0.54 * s, 0.026 * s, 0.024 * s, PAL.gunmetal, { radialSegments: 6, metalness: 0.6 });
  if (withBayonet) {
    // Combat bayonet blade oriented in Y-Z plane (thin X, tall Y, extends +Z)
    k.box('weaponR', gx, gy - 0.04 * s, gz + 0.74 * s, 0.024 * s, 0.08 * s, 0.36 * s, PAL.steelHi, { bevel: 0.008 * s, metalness: 0.88, roughness: 0.22 });
    k.cylBetween('weaponR', gx, gy - 0.04 * s, gz + 0.92 * s, gx, gy - 0.04 * s, gz + 1.08 * s, 0.038 * s, 0.012 * s, PAL.cyanSoft, { radialSegments: 4, emissive: true, emissiveIntensity: 0.9 });
  }
  return muzzleZ;
}

/** 1. char.melee — Pejuang Utama (Spartan Bayonet Rifleman) */
function makeMelee(): P {
  const k = new HaloKit();
  k.spartanPelvis(1.0, PAL.olive);
  k.spartanTorso('torso', 0, 0.96, 0, 1.0, PAL.olive);
  k.spartanHelmet('head', 0, 1.74, 0.01, 1.0, PAL.olive, PAL.visor);
  k.spartanLegs(1.0, PAL.olive);
  k.spartanArm(1, 'armL', 'forearmL', [0.24, 1.44, 0], [0.28, 1.24, 0.16], [0.02, 1.24, 0.42], 1.0, PAL.olive);
  k.spartanArm(-1, 'armR', 'forearmR', [-0.24, 1.44, 0], [-0.30, 1.22, 0.10], [-0.22, 1.22, 0.28], 1.0, PAL.olive);
  const mz = buildAssaultRifle(k, -0.18, 1.22, 0.26, true, 1.0);
  addMuzzleFlash(k, -0.18, 1.25, mz + 0.08, 0.055);
  const asset = k.finish('sm_char_melee', 'char.melee', 'Pejuang Utama Spartan', 'character', 'biped', {
    combatKind: 'spear',
    partParents: bipedParents({ muzzleFlash: 'weaponR' }),
    bones: bipedBones(1.0, { muzzleFlash: { parent: 'weaponR', pivot: [-0.18, 1.25, mz + 0.06] } }),
    animations: [],
    customAnimations: [bipedRest(['muzzleFlash']), bipedMove(['muzzleFlash'], 0.22), attackThrust(['muzzleFlash']), bipedDeath(['muzzleFlash'])],
  });
  return asset;
}

/** 2. char.guard — Garda Perisai (Riot Shield Marine + Energy Baton) */
function makeGuard(): P {
  const k = new HaloKit();
  k.spartanPelvis(1.0, PAL.oliveDark);
  k.spartanTorso('torso', 0, 0.96, 0, 1.0, PAL.oliveDark, PAL.unscBlueLo);
  k.spartanHelmet('head', 0, 1.74, 0.01, 1.0, PAL.oliveDark, PAL.visor);
  k.spartanLegs(1.0, PAL.oliveDark);
  // Left arm holds tall UNSC ballistic riot shield forward
  k.spartanArm(1, 'armL', 'forearmL', [0.24, 1.44, 0], [0.30, 1.26, 0.18], [0.22, 1.20, 0.42], 1.0, PAL.oliveDark);
  // Shield frame (chamfered slab) + translucent blue ballistic viewport
  const shContour: Vec2[] = [
    [-0.30, -0.58], [0.30, -0.58], [0.36, -0.44], [0.36, 0.44], [0.28, 0.58],
    [-0.28, 0.58], [-0.36, 0.44], [-0.36, -0.44],
  ];
  const shHole = polyRect(0.38, 0.20, 0.03, 2).map(([u, v]) => [u, v + 0.24] as Vec2);
  k.polyExtrude('shieldL', shContour, 0.09, PAL.unscBlue, { axis: 'z', pos: [0.22, 1.18, 0.48], holes: [shHole], metalness: 0.52, roughness: 0.36 });
  // Outer steel rim trim + glowing cyan energy edge strips
  k.pbox('shieldL', 0.22, 1.42, 0.48, 0.38, 0.20, 0.05, PAL.cyanSoft, { glass: true, opacity: 0.55 });
  k.pbox('shieldL', -0.09, 1.18, 0.53, 0.05, 0.90, 0.04, PAL.cyan, { emissive: true, emissiveIntensity: 1.35 });
  k.pbox('shieldL', 0.53, 1.18, 0.53, 0.05, 0.90, 0.04, PAL.cyan, { emissive: true, emissiveIntensity: 1.35 });
  k.box('shieldL', 0.22, 1.02, 0.53, 0.28, 0.07, 0.04, PAL.steelHi, { bevel: 0.01, metalness: 0.7 });
  // Right arm holds glowing cyan Energy Sword / Shock Baton (+Z, thin X / tall Y!)
  k.spartanArm(-1, 'armR', 'forearmR', [-0.24, 1.44, 0], [-0.30, 1.24, 0.10], [-0.26, 1.20, 0.30], 1.0, PAL.oliveDark);
  k.cylBetween('weaponR', -0.26, 1.20, 0.14, -0.26, 1.20, 0.42, 0.042, 0.045, PAL.gunmetal, { radialSegments: 8, metalness: 0.7 });
  k.box('weaponR', -0.26, 1.20, 0.42, 0.06, 0.19, 0.06, PAL.steelHi, { bevel: 0.012, metalness: 0.8 });
  // Twin glowing cyan plasma blade in Y-Z plane (hits with edge on rotX swing!)
  k.box('weaponR', -0.26, 1.25, 0.78, 0.032, 0.065, 0.72, PAL.cyan, { bevel: 0.008, emissive: true, emissiveIntensity: 1.65 });
  k.box('weaponR', -0.26, 1.15, 0.76, 0.032, 0.065, 0.68, PAL.cyan, { bevel: 0.008, emissive: true, emissiveIntensity: 1.65 });
  k.cylBetween('weaponR', -0.26, 1.20, 1.12, -0.26, 1.20, 1.28, 0.045, 0.012, '#d8f6ff', { radialSegments: 4, emissive: true, emissiveIntensity: 1.9 });

  return k.finish('sm_char_guard', 'char.guard', 'Garda Perisai Energi', 'character', 'biped', {
    combatKind: 'sword',
    partParents: bipedParents({ shieldL: 'forearmL' }),
    bones: bipedBones(1.0, {
      shieldL: { parent: 'forearmL', pivot: [0.22, 1.20, 0.42] },
    }),
    animations: [],
    customAnimations: [bipedRest(), bipedMove(undefined, 0.28), attackShieldSlash(true), bipedDeath()],
  });
}

/** 3. char.heavy_melee — Infanteri Berat (Spartan Gravity Hammer!) */
function makeHeavyMelee(): P {
  const k = new HaloKit();
  const s = 1.03;
  k.spartanPelvis(s, PAL.olive);
  k.spartanTorso('torso', 0, 0.96 * s, 0, s, PAL.olive);
  // Extra heavy shoulder & collar armor
  k.box('torso', 0, 1.48 * s, 0.02, 0.56 * s, 0.14 * s, 0.34 * s, PAL.oliveHi, { bevel: 0.03, metalness: 0.4 });
  k.spartanHelmet('head', 0, 1.74 * s, 0.01, s * 1.02, PAL.olive, PAL.visorHi);
  k.spartanLegs(s, PAL.olive);
  k.spartanArm(1, 'armL', 'forearmL', [0.26 * s, 1.44 * s, 0], [0.30 * s, 1.24 * s, 0.18], [-0.04 * s, 1.18 * s, 0.44], s, PAL.olive);
  k.spartanArm(-1, 'armR', 'forearmR', [-0.26 * s, 1.44 * s, 0], [-0.32 * s, 1.22 * s, 0.12], [-0.22 * s, 1.18 * s, 0.30], s, PAL.olive);
  // Gravity Hammer shaft extending along +Z
  k.cylBetween('weaponR', -0.22, 1.18 * s, -0.34, -0.22, 1.18 * s, 1.08, 0.042, 0.046, PAL.gunmetal, { radialSegments: 8, metalness: 0.68 });
  k.cylBetween('weaponR', -0.22, 1.18 * s, -0.44, -0.22, 1.18 * s, -0.32, 0.062, 0.045, PAL.steel, { radialSegments: 6, metalness: 0.72 });
  // Massive vertical Gravity Hammer head (oriented along Y so +Y/-Y striking faces land on vertical swing!)
  k.box('weaponR', -0.22, 1.18 * s, 1.06, 0.24, 0.56, 0.30, PAL.steelLo, { bevel: 0.035, metalness: 0.72, roughness: 0.36 });
  // Glowing cyan gravity emitter faces at +Y and -Y
  k.box('weaponR', -0.22, 1.18 * s + 0.29, 1.06, 0.26, 0.08, 0.28, PAL.cyan, { bevel: 0.015, emissive: true, emissiveIntensity: 1.7 });
  k.box('weaponR', -0.22, 1.18 * s - 0.29, 1.06, 0.26, 0.08, 0.28, PAL.cyan, { bevel: 0.015, emissive: true, emissiveIntensity: 1.7 });
  // Side energy core ribs & rear spike blade (thin X, tall Y)
  k.pbox('weaponR', -0.22, 1.18 * s, 1.23, 0.14, 0.42, 0.07, PAL.steelHi, { metalness: 0.8 });
  k.pbox('weaponR', -0.22, 1.18 * s, 0.90, 0.06, 0.38, 0.10, PAL.cyanSoft, { emissive: true, emissiveIntensity: 1.25 });

  return k.finish('sm_char_heavy_melee', 'char.heavy_melee', 'Infanteri Berat Palu Gravitasi', 'character', 'biped', {
    combatKind: 'sword',
    partParents: bipedParents(),
    bones: bipedBones(s),
    animations: [],
    customAnimations: [bipedRest(), bipedMove(undefined, 0.18), attackHammerSlam(), bipedDeath()],
  });
}

/** 4. char.ranged — Pemanah (UNSC Battle Rifleman) */
function makeRanged(): P {
  const k = new HaloKit();
  k.spartanPelvis(1.0, PAL.olive);
  k.spartanTorso('torso', 0, 0.96, 0, 1.0, PAL.olive);
  k.spartanHelmet('head', 0, 1.74, 0.01, 1.0, PAL.olive, PAL.visor);
  k.spartanLegs(1.0, PAL.olive);
  k.spartanArm(1, 'armL', 'forearmL', [0.24, 1.44, 0], [0.26, 1.28, 0.18], [-0.02, 1.28, 0.44], 1.0, PAL.olive);
  k.spartanArm(-1, 'armR', 'forearmR', [-0.24, 1.44, 0], [-0.28, 1.26, 0.12], [-0.20, 1.26, 0.28], 1.0, PAL.olive);
  // BR55 Battle Rifle (with top carry handle & scope!)
  const mz = buildAssaultRifle(k, -0.18, 1.26, 0.26, false, 1.0);
  k.box('weaponR', -0.18, 1.44, 0.46, 0.055, 0.05, 0.30, PAL.gunmetal, { bevel: 0.01, metalness: 0.6 });
  k.cylBetween('weaponR', -0.18, 1.47, 0.38, -0.18, 1.47, 0.60, 0.036, 0.036, PAL.iron, { radialSegments: 8, metalness: 0.7 });
  addMuzzleFlash(k, -0.18, 1.29, mz + 0.09, 0.058);

  return k.finish('sm_char_ranged', 'char.ranged', 'Penembak Battle Rifle', 'character', 'biped', {
    combatKind: 'rifle',
    partParents: bipedParents({ muzzleFlash: 'weaponR' }),
    bones: bipedBones(1.0, { muzzleFlash: { parent: 'weaponR', pivot: [-0.18, 1.29, mz + 0.08] } }),
    animations: [],
    customAnimations: [bipedRest(['muzzleFlash']), bipedMove(['muzzleFlash'], 0.18), attackRifleRecoil(0.95), bipedDeath(['muzzleFlash'])],
  });
}

/** 5. char.precision_ranged — Penembak Jitu (SRS99 Sniper Spartan) */
function makePrecisionRanged(): P {
  const k = new HaloKit();
  k.spartanPelvis(1.0, PAL.oliveDark);
  k.spartanTorso('torso', 0, 0.96, 0, 1.0, PAL.oliveDark, PAL.steelLo);
  k.spartanHelmet('head', 0, 1.74, 0.01, 1.0, PAL.oliveDark, PAL.visor);
  // Side recon laser sensor on helmet
  k.box('head', 0.19, 1.78, 0.06, 0.06, 0.07, 0.14, PAL.steelLo, { bevel: 0.01 });
  k.ell('head', 0.19, 1.78, 0.14, 0.03, 0.03, 0.03, PAL.cyan, { emissive: true, emissiveIntensity: 1.5, radialSegs: 6, heightSegs: 4 });
  k.spartanLegs(1.0, PAL.oliveDark);
  k.spartanArm(1, 'armL', 'forearmL', [0.24, 1.44, 0], [0.26, 1.28, 0.22], [-0.04, 1.28, 0.48], 1.0, PAL.oliveDark);
  k.spartanArm(-1, 'armR', 'forearmR', [-0.24, 1.44, 0], [-0.28, 1.28, 0.10], [-0.20, 1.28, 0.26], 1.0, PAL.oliveDark);
  // Massive SRS99 Anti-Materiel Sniper Rifle pointing +Z
  k.box('weaponR', -0.18, 1.28, 0.08, 0.07, 0.13, 0.30, PAL.gunmetal, { bevel: 0.012 });
  k.box('weaponR', -0.18, 1.31, 0.42, 0.08, 0.14, 0.46, PAL.steelLo, { bevel: 0.016, metalness: 0.58 });
  k.box('weaponR', -0.18, 1.20, 0.36, 0.05, 0.12, 0.11, PAL.suitLo, { bevel: 0.01 });
  // Long heavy bull barrel + muzzle brake
  k.cylBetween('weaponR', -0.18, 1.32, 0.64, -0.18, 1.32, 1.46, 0.042, 0.036, PAL.iron, { radialSegments: 8, metalness: 0.78 });
  k.box('weaponR', -0.18, 1.32, 1.46, 0.09, 0.10, 0.14, PAL.steelHi, { bevel: 0.015, metalness: 0.75 });
  // Big sniper scope on top
  k.cylBetween('weaponR', -0.18, 1.44, 0.24, -0.18, 1.44, 0.72, 0.042, 0.054, PAL.gunmetal, { radialSegments: 8, metalness: 0.68 });
  k.ell('weaponR', -0.18, 1.44, 0.73, 0.042, 0.042, 0.02, PAL.cyan, { emissive: true, emissiveIntensity: 1.4, radialSegs: 6, heightSegs: 4 });
  // Folded bipod legs underneath
  k.cylBetween('weaponR', -0.14, 1.26, 0.78, -0.06, 1.08, 0.92, 0.036, 0.035, PAL.steelLo, { radialSegments: 6 });
  k.cylBetween('weaponR', -0.22, 1.26, 0.78, -0.30, 1.08, 0.92, 0.036, 0.035, PAL.steelLo, { radialSegments: 6 });
  addMuzzleFlash(k, -0.18, 1.32, 1.59, 0.068);

  return k.finish('sm_char_precision_ranged', 'char.precision_ranged', 'Penembak Jitu SRS99', 'character', 'biped', {
    combatKind: 'rifle',
    partParents: bipedParents({ muzzleFlash: 'weaponR' }),
    bones: bipedBones(1.0, { muzzleFlash: { parent: 'weaponR', pivot: [-0.18, 1.32, 1.56] } }),
    animations: [],
    customAnimations: [bipedRest(['muzzleFlash']), bipedMove(['muzzleFlash'], 0.16), attackRifleRecoil(1.25), bipedDeath(['muzzleFlash'])],
  });
}

/** 6. char.explosive_ranged — Penembak Api / Peledak (SPNKR Rocket Marine) */
function makeExplosiveRanged(): P {
  const k = new HaloKit();
  k.spartanPelvis(1.0, PAL.olive);
  k.spartanTorso('torso', 0, 0.96, 0, 1.0, PAL.olive);
  k.spartanHelmet('head', 0, 1.74, 0.01, 1.0, PAL.olive, PAL.visor);
  k.spartanLegs(1.0, PAL.olive);
  k.spartanArm(1, 'armL', 'forearmL', [0.24, 1.44, 0], [0.22, 1.34, 0.22], [-0.10, 1.38, 0.42], 1.0, PAL.olive);
  k.spartanArm(-1, 'armR', 'forearmR', [-0.24, 1.44, 0], [-0.30, 1.36, 0.10], [-0.28, 1.40, 0.24], 1.0, PAL.olive);
  // Iconic massive shoulder-mounted SPNKR Rocket Launcher pointing +Z
  k.cylBetween('weaponR', -0.28, 1.50, -0.44, -0.28, 1.50, 0.92, 0.115, 0.115, PAL.oliveHi, { radialSegments: 10, metalness: 0.42 });
  // Steel collar bands
  for (const bz of [-0.38, 0.04, 0.48, 0.88]) {
    k.cylBetween('weaponR', -0.28, 1.50, bz - 0.04, -0.28, 1.50, bz + 0.04, 0.132, 0.132, PAL.steelLo, { radialSegments: 10, metalness: 0.6 });
  }
  // Glowing orange rocket warhead peeking in muzzle
  k.cylBetween('weaponR', -0.28, 1.50, 0.82, -0.28, 1.50, 1.02, 0.08, 0.03, PAL.amber, { radialSegments: 8, emissive: true, emissiveIntensity: 1.4 });
  // Rear exhaust bell
  k.cylBetween('weaponR', -0.28, 1.50, -0.56, -0.28, 1.50, -0.42, 0.155, 0.115, PAL.gunmetal, { radialSegments: 10, metalness: 0.65 });
  // Side smart-link targeting box
  k.box('weaponR', -0.14, 1.56, 0.34, 0.10, 0.12, 0.26, PAL.steel, { bevel: 0.015, metalness: 0.5 });
  k.ell('weaponR', -0.14, 1.56, 0.48, 0.035, 0.035, 0.025, PAL.amberHot, { emissive: true, emissiveIntensity: 1.5, radialSegs: 6, heightSegs: 4 });
  addMuzzleFlash(k, -0.28, 1.50, 1.10, 0.10, PAL.amberHot);

  return k.finish('sm_char_explosive_ranged', 'char.explosive_ranged', 'Penembak Roket SPNKR', 'character', 'biped', {
    combatKind: 'rifle',
    partParents: bipedParents({ muzzleFlash: 'weaponR' }),
    bones: bipedBones(1.0, { muzzleFlash: { parent: 'weaponR', pivot: [-0.28, 1.50, 1.02] } }),
    animations: [],
    customAnimations: [bipedRest(['muzzleFlash']), bipedMove(['muzzleFlash'], 0.15), attackRifleRecoil(1.45), bipedDeath(['muzzleFlash'])],
  });
}

/** 7. char.special_ranged — Spesialis Jarak Jauh (Hero Spartan Commander + Plasma Rail Cannon) */
function makeSpecialRanged(): P {
  const k = new HaloKit();
  const s = 1.16; // Slightly taller heroic commander (~2.32 m <= 2.8 m)
  k.spartanPelvis(s, PAL.olive);
  k.spartanTorso('torso', 0, 0.96 * s, 0, s, PAL.olive, PAL.visorLo);
  // Gold commander trim on chest & shoulders
  k.box('torso', 0, 1.44 * s, 0.22 * s, 0.22 * s, 0.07 * s, 0.05 * s, PAL.visor, { bevel: 0.01, metalness: 0.8 });
  k.spartanHelmet('head', 0, 1.74 * s, 0.01, s, PAL.olive, PAL.visorHi);
  // Heroic commander crest fin
  k.box('head', 0, 1.98 * s, -0.02, 0.05 * s, 0.09 * s, 0.26 * s, PAL.visor, { bevel: 0.01, metalness: 0.82 });
  k.spartanLegs(s, PAL.olive);
  k.spartanArm(1, 'armL', 'forearmL', [0.24 * s, 1.44 * s, 0], [0.28 * s, 1.26 * s, 0.22], [-0.02 * s, 1.24 * s, 0.50], s, PAL.olive);
  k.spartanArm(-1, 'armR', 'forearmR', [-0.24 * s, 1.44 * s, 0], [-0.30 * s, 1.26 * s, 0.12], [-0.22 * s, 1.24 * s, 0.30], s, PAL.olive);
  // Heavy Plasma Railgun Cannon pointing +Z
  k.box('weaponR', -0.20, 1.24 * s, 0.32, 0.14, 0.18, 0.52, PAL.gunmetal, { bevel: 0.02, metalness: 0.65 });
  // Twin glowing plasma emitter rails extending forward
  k.box('weaponR', -0.20, 1.24 * s + 0.07, 0.82, 0.09, 0.055, 0.66, PAL.steel, { bevel: 0.01, metalness: 0.7 });
  k.box('weaponR', -0.20, 1.24 * s - 0.07, 0.82, 0.09, 0.055, 0.66, PAL.steel, { bevel: 0.01, metalness: 0.7 });
  k.cylBetween('weaponR', -0.20, 1.24 * s, 0.54, -0.20, 1.24 * s, 1.18, 0.048, 0.038, PAL.cyan, { radialSegments: 8, emissive: true, emissiveIntensity: 1.85 });
  addMuzzleFlash(k, -0.20, 1.24 * s, 1.25, 0.08, PAL.cyan);

  return k.finish('sm_char_special_ranged', 'char.special_ranged', 'Komandan Spartan Plasma', 'character', 'biped', {
    combatKind: 'rifle',
    partParents: bipedParents({ muzzleFlash: 'weaponR' }),
    bones: bipedBones(s, { muzzleFlash: { parent: 'weaponR', pivot: [-0.20, 1.24 * s, 1.18] } }),
    animations: [],
    customAnimations: [bipedRest(['muzzleFlash']), bipedMove(['muzzleFlash'], 0.18), attackRifleRecoil(1.15), bipedDeath(['muzzleFlash'])],
  });
}

/** 8. char.fast_assault — Kavaleri / Unit Cepat (Halo Warthog LRV!) */
function makeFastAssault(): P {
  const k = new HaloKit();
  // Lofted armored Warthog hull (+Z = front bumper, -Z = cargo bed)
  k.loftHull('horseBody', [
    { z: -1.18, y: 0.68, w: 1.24, h: 0.54 },
    { z: -0.45, y: 0.66, w: 1.32, h: 0.58 },
    { z: 0.42,  y: 0.64, w: 1.26, h: 0.56 },
    { z: 1.08,  y: 0.60, w: 1.08, h: 0.42 },
    { z: 1.34,  y: 0.56, w: 0.88, h: 0.30 },
  ], PAL.olive, { cornerRadius: 0.14, roughness: 0.48, metalness: 0.38 });
  // Angled armored hood nose & side fenders
  k.box('horseBody', 0, 0.78, 0.84, 0.96, 0.14, 0.88, PAL.oliveHi, { bevel: 0.03, rot: [0.18, 0, 0], metalness: 0.4 });
  // Front steel bullbar bumper + twin glowing headlights
  k.box('horseBody', 0, 0.46, 1.36, 1.06, 0.14, 0.14, PAL.steelLo, { bevel: 0.025, metalness: 0.65 });
  for (const sx of [-1, 1]) {
    k.cylBetween('horseBody', sx * 0.42, 0.46, 1.34, sx * 0.36, 0.72, 1.28, 0.04, 0.04, PAL.steelLo, { radialSegments: 6, metalness: 0.6 });
    k.box('horseBody', sx * 0.40, 0.68, 1.26, 0.16, 0.10, 0.08, '#fef08a', { emissive: true, emissiveIntensity: 1.6 });
  }
  // Windshield + rollcage bars
  k.box('horseBody', 0, 1.08, 0.38, 1.06, 0.36, 0.08, PAL.cyanSoft, { glass: true, opacity: 0.58, rot: [-0.36, 0, 0] });
  for (const sx of [-1, 1]) {
    k.cylBetween('horseBody', sx * 0.52, 0.86, 0.46, sx * 0.48, 1.28, 0.24, 0.045, 0.04, PAL.steelLo, { radialSegments: 6, metalness: 0.6 });
    k.cylBetween('horseBody', sx * 0.48, 1.28, 0.24, sx * 0.50, 1.22, -0.58, 0.042, 0.042, PAL.steelLo, { radialSegments: 6, metalness: 0.6 });
    k.cylBetween('horseBody', sx * 0.50, 1.22, -0.58, sx * 0.52, 0.88, -1.04, 0.042, 0.042, PAL.steelLo, { radialSegments: 6, metalness: 0.6 });
  }
  k.cylBetween('horseBody', -0.48, 1.28, 0.24, 0.48, 1.28, 0.24, 0.042, 0.042, PAL.steelLo, { radialSegments: 6, metalness: 0.6 });
  // 4 huge rugged Warthog wheels separated as mountLegFL/FR/BL/BR!
  k.wheel('mountLegFL',  0.76, 0.38,  0.84, 0.38, 0.30, PAL.suitLo, PAL.oliveDark);
  k.wheel('mountLegFR', -0.76, 0.38,  0.84, 0.38, 0.30, PAL.suitLo, PAL.oliveDark);
  k.wheel('mountLegBL',  0.76, 0.38, -0.80, 0.38, 0.30, PAL.suitLo, PAL.oliveDark);
  k.wheel('mountLegBR', -0.76, 0.38, -0.80, 0.38, 0.30, PAL.suitLo, PAL.oliveDark);
  // Rear turret pedestal
  k.cyl('horseBody', 0, 0.88, -0.56, 0.16, 0.13, 0.46, PAL.steelLo, { radialSegments: 8, metalness: 0.6 });
  // Gunner Spartan in rear bed (compact so total height <= 2.35 m)
  k.box('pelvis', 0, 1.18, -0.68, 0.28, 0.14, 0.22, PAL.olive, { bevel: 0.025 });
  k.spartanTorso('torso', 0, 1.22, -0.68, 0.78, PAL.olive);
  k.spartanHelmet('head', 0, 1.84, -0.66, 0.78, PAL.olive, PAL.visor);
  k.spartanArm(1, 'armL', 'forearmL', [0.19, 1.60, -0.66], [0.22, 1.48, -0.46], [0.14, 1.48, -0.28], 0.78, PAL.olive);
  k.spartanArm(-1, 'armR', 'forearmR', [-0.19, 1.60, -0.66], [-0.22, 1.48, -0.46], [-0.14, 1.48, -0.28], 0.78, PAL.olive);
  // M41 LAAG Rotary Turret Gun pointing +Z
  k.box('weaponR', 0, 1.48, -0.18, 0.24, 0.20, 0.46, PAL.gunmetal, { bevel: 0.025, metalness: 0.65 });
  k.cylBetween('weaponR', 0, 1.50, 0.04, 0, 1.50, 1.02, 0.068, 0.056, PAL.iron, { radialSegments: 8, metalness: 0.78 });
  k.box('weaponR', 0, 1.56, -0.02, 0.38, 0.22, 0.06, PAL.oliveHi, { bevel: 0.01, metalness: 0.4 });
  addMuzzleFlash(k, 0, 1.50, 1.10, 0.08, PAL.amberHot);

  const asset = k.finish('sm_char_fast_assault', 'char.fast_assault', 'Warthog Serbu Cepat', 'character', 'vehicle_wheeled', {
    combatKind: 'rifle',
    partParents: {
      horseBody: null,
      mountLegFL: 'horseBody',
      mountLegFR: 'horseBody',
      mountLegBL: 'horseBody',
      mountLegBR: 'horseBody',
      pelvis: 'horseBody',
      torso: 'pelvis',
      head: 'torso',
      armL: 'torso',
      forearmL: 'armL',
      armR: 'torso',
      forearmR: 'armR',
      weaponR: 'forearmR',
      muzzleFlash: 'weaponR',
    },
    bones: {
      horseBody:  { parent: null,        pivot: [0, 0.66, 0] },
      mountLegFL: { parent: 'horseBody', pivot: [0.76, 0.38, 0.84] },
      mountLegFR: { parent: 'horseBody', pivot: [-0.76, 0.38, 0.84] },
      mountLegBL: { parent: 'horseBody', pivot: [0.76, 0.38, -0.80] },
      mountLegBR: { parent: 'horseBody', pivot: [-0.76, 0.38, -0.80] },
      pelvis:     { parent: 'horseBody', pivot: [0, 1.18, -0.68] },
      torso:      { parent: 'pelvis',    pivot: [0, 1.24, -0.68] },
      head:       { parent: 'torso',     pivot: [0, 1.68, -0.66] },
      armL:       { parent: 'torso',     pivot: [0.19, 1.60, -0.66] },
      forearmL:   { parent: 'armL',      pivot: [0.22, 1.48, -0.46] },
      armR:       { parent: 'torso',     pivot: [-0.19, 1.60, -0.66] },
      forearmR:   { parent: 'armR',      pivot: [-0.22, 1.48, -0.46] },
      weaponR:    { parent: 'forearmR',  pivot: [0, 1.48, -0.28] },
      muzzleFlash:{ parent: 'weaponR',   pivot: [0, 1.50, 1.06] },
    },
    animations: [],
    customAnimations: warthogAnims(['muzzleFlash']),
  });
  fitAndGround(asset, undefined, { ground: true });
  return asset;
}

/** 9. char.mobile_skirmisher — Pengintai Cepat (Halo Hover Speeder / Ghost!) */
function makeMobileSkirmisher(): P {
  const k = new HaloKit();
  // Sleek central fuselage hovering at y=0.58
  k.loftHull('horseBody', [
    { z: -1.16, y: 0.72, w: 0.56, h: 0.36 },
    { z: -0.42, y: 0.70, w: 0.74, h: 0.42 },
    { z: 0.36,  y: 0.64, w: 0.96, h: 0.36 },
    { z: 1.06,  y: 0.54, w: 0.76, h: 0.24 },
  ], PAL.olive, { cornerRadius: 0.28, roughness: 0.42, metalness: 0.45 });
  // Twin curved swept side wings using polySweep airfoil + mirrorLast
  k.polySweep('horseBody', polyAirfoil(1.0, 0.24), [
    { x: 0.34, y: 0.66, z: 0.12, sx: 1.05, sy: 0.95, twist: 0 },
    { x: 0.86, y: 0.62, z: 0.22, sx: 0.86, sy: 0.82, twist: -8 },
    { x: 1.18, y: 0.60, z: 0.08, sx: 0.46, sy: 0.62, twist: -14 },
  ], PAL.oliveHi, { smooth: true, subdivisions: 10, metalness: 0.44, roughness: 0.42 });
  k.mirrorLast(1, 'x');
  // Four repulsor hover pads separated as mountLegFL/FR/BL/BR! (ground touches at y=0.02..0.14 so visually grounded in rest frame)
  for (const [nm, px, pz] of [
    ['mountLegFL',  0.66,  0.56],
    ['mountLegFR', -0.66,  0.56],
    ['mountLegBL',  0.42, -0.78],
    ['mountLegBR', -0.42, -0.78],
  ] as const) {
    k.cyl(nm, px, 0.22, pz, 0.20, 0.15, 0.30, PAL.steelLo, { radialSegments: 8, metalness: 0.65 });
    k.cyl(nm, px, 0.02, pz, 0.19, 0.21, 0.16, PAL.cyan, { radialSegments: 8, emissive: true, emissiveIntensity: 1.45, opacity: 0.85 });
  }
  // Forward twin glowing intake vents
  for (const sx of [-1, 1]) {
    k.ell('horseBody', sx * 0.42, 0.56, 0.98, 0.14, 0.09, 0.10, PAL.cyan, { emissive: true, emissiveIntensity: 1.65, radialSegs: 8, heightSegs: 5 });
  }
  // Scout Spartan rider leaning forward on saddle
  k.box('pelvis', 0, 0.94, -0.22, 0.28, 0.14, 0.22, PAL.oliveDark, { bevel: 0.025 });
  k.spartanTorso('torso', 0, 0.98, -0.18, 0.80, PAL.oliveDark);
  k.spartanHelmet('head', 0, 1.60, -0.06, 0.80, PAL.oliveDark, PAL.visor);
  k.spartanArm(1, 'armL', 'forearmL', [0.19, 1.36, -0.12], [0.24, 1.24, 0.14], [0.22, 1.16, 0.38], 0.80, PAL.oliveDark);
  k.spartanArm(-1, 'armR', 'forearmR', [-0.19, 1.36, -0.12], [-0.24, 1.24, 0.14], [-0.22, 1.16, 0.38], 0.80, PAL.oliveDark);
  // Nose twin plasma blaster cannon (+Z)
  k.cylBetween('weaponR', 0.22, 0.58, 0.62, 0.22, 0.58, 1.32, 0.052, 0.04, PAL.steelLo, { radialSegments: 8, metalness: 0.7 });
  k.cylBetween('weaponR', -0.22, 0.58, 0.62, -0.22, 0.58, 1.32, 0.052, 0.04, PAL.steelLo, { radialSegments: 8, metalness: 0.7 });
  k.box('weaponR', 0, 0.58, 0.82, 0.52, 0.10, 0.26, PAL.gunmetal, { bevel: 0.015, metalness: 0.6 });
  addMuzzleFlash(k, 0, 0.58, 1.40, 0.085, PAL.cyan);

  const asset = k.finish('sm_char_mobile_skirmisher', 'char.mobile_skirmisher', 'Pengintai Hover Ghost', 'character', 'vehicle_hover', {
    combatKind: 'rifle',
    partParents: {
      horseBody: null,
      mountLegFL: 'horseBody',
      mountLegFR: 'horseBody',
      mountLegBL: 'horseBody',
      mountLegBR: 'horseBody',
      pelvis: 'horseBody',
      torso: 'pelvis',
      head: 'torso',
      armL: 'torso',
      forearmL: 'armL',
      armR: 'torso',
      forearmR: 'armR',
      weaponR: 'forearmR',
      muzzleFlash: 'weaponR',
    },
    bones: {
      horseBody:  { parent: null,        pivot: [0, 0.64, 0] },
      mountLegFL: { parent: 'horseBody', pivot: [0.66, 0.42, 0.56] },
      mountLegFR: { parent: 'horseBody', pivot: [-0.66, 0.42, 0.56] },
      mountLegBL: { parent: 'horseBody', pivot: [0.42, 0.42, -0.78] },
      mountLegBR: { parent: 'horseBody', pivot: [-0.42, 0.42, -0.78] },
      pelvis:     { parent: 'horseBody', pivot: [0, 0.94, -0.22] },
      torso:      { parent: 'pelvis',    pivot: [0, 1.00, -0.18] },
      head:       { parent: 'torso',     pivot: [0, 1.44, -0.06] },
      armL:       { parent: 'torso',     pivot: [0.19, 1.36, -0.12] },
      forearmL:   { parent: 'armL',      pivot: [0.24, 1.24, 0.14] },
      armR:       { parent: 'torso',     pivot: [-0.19, 1.36, -0.12] },
      forearmR:   { parent: 'armR',      pivot: [-0.24, 1.24, 0.14] },
      weaponR:    { parent: 'forearmR',  pivot: [0, 0.58, 0.62] },
      muzzleFlash:{ parent: 'weaponR',   pivot: [0, 0.58, 1.36] },
    },
    animations: [],
    customAnimations: hoverGhostAnims(['muzzleFlash']),
  });
  fitAndGround(asset, undefined, { ground: true });
  return asset;
}

/** 10. support.field_medic — Dukun / Medis (White Combat Medic with Red Cross & Medkit) */
function makeFieldMedic(): P {
  const k = new HaloKit();
  k.spartanPelvis(1.0, PAL.medicWhite);
  k.spartanTorso('torso', 0, 0.96, 0, 1.0, PAL.medicWhite, PAL.medicShade, true);
  k.spartanHelmet('head', 0, 1.74, 0.01, 1.0, PAL.medicWhite, PAL.steelLo, true);
  k.spartanLegs(1.0, PAL.medicWhite);
  // Left arm carries white red-cross medkit satchel
  k.spartanArm(1, 'armL', 'forearmL', [0.24, 1.44, 0], [0.30, 1.20, 0.08], [0.32, 0.98, 0.16], 1.0, PAL.medicWhite, true);
  k.box('shieldL', 0.34, 0.86, 0.16, 0.16, 0.28, 0.34, PAL.medicWhite, { bevel: 0.025, roughness: 0.45 });
  k.pbox('shieldL', 0.425, 0.86, 0.16, 0.025, 0.13, 0.045, PAL.medicRed);
  k.pbox('shieldL', 0.425, 0.86, 0.16, 0.025, 0.045, 0.13, PAL.medicRed);
  k.box('shieldL', 0.34, 1.02, 0.16, 0.08, 0.06, 0.14, PAL.medicRed, { bevel: 0.01 });
  // Right arm holds glowing cyan bio-foam heal scanner (+Z)
  k.spartanArm(-1, 'armR', 'forearmR', [-0.24, 1.44, 0], [-0.30, 1.24, 0.12], [-0.26, 1.22, 0.30], 1.0, PAL.medicWhite, true);
  k.box('weaponR', -0.26, 1.22, 0.40, 0.12, 0.16, 0.32, PAL.medicWhite, { bevel: 0.022, roughness: 0.38 });
  k.cylBetween('weaponR', -0.26, 1.22, 0.54, -0.26, 1.22, 0.72, 0.065, 0.048, PAL.steelLo, { radialSegments: 8, metalness: 0.65 });
  k.ell('weaponR', -0.26, 1.22, 0.74, 0.065, 0.065, 0.065, PAL.cyan, { emissive: true, emissiveIntensity: 1.85, radialSegs: 8, heightSegs: 5 });
  // Expanding heal aura orb shown during attack=heal frames
  k.ell('muzzleFlash', -0.26, 1.22, 0.84, 0.14, 0.14, 0.14, PAL.cyanSoft, { emissive: true, emissiveIntensity: 1.9, opacity: 0.65, radialSegs: 10, heightSegs: 6 });

  return k.finish('sm_support_field_medic', 'support.field_medic', 'Medis Tempur UNSC', 'character', 'biped', {
    combatKind: 'unarmed',
    partParents: bipedParents({ shieldL: 'forearmL', muzzleFlash: 'weaponR' }),
    bones: bipedBones(1.0, {
      shieldL: { parent: 'forearmL', pivot: [0.32, 0.98, 0.16] },
      muzzleFlash: { parent: 'weaponR', pivot: [-0.26, 1.22, 0.80] },
    }),
    animations: [],
    customAnimations: [bipedRest(['muzzleFlash']), bipedMove(['muzzleFlash'], 0.24), attackMedicHeal(['muzzleFlash']), bipedDeath(['muzzleFlash'])],
  });
}

/** 11. siege.heavy_artillery — Artileri Berat (M808 Scorpion Quad-Track Tank!) */
function makeHeavyArtillery(): P {
  const k = new HaloKit();
  // Iconic Scorpion 4 articulated outrigger track pods!
  k.trackPod('chassis', -1.42, 0.44,  1.42, 1.72, 0.82, 0.72, PAL.suitLo, { wheels: 4, hub: PAL.oliveDark });
  k.trackPod('chassis',  1.42, 0.44,  1.42, 1.72, 0.82, 0.72, PAL.suitLo, { wheels: 4, hub: PAL.oliveDark });
  k.trackPod('chassis', -1.42, 0.44, -1.48, 1.80, 0.82, 0.72, PAL.suitLo, { wheels: 4, hub: PAL.oliveDark });
  k.trackPod('chassis',  1.42, 0.44, -1.48, 1.80, 0.82, 0.72, PAL.suitLo, { wheels: 4, hub: PAL.oliveDark });
  // Outrigger armor fenders & axles
  for (const sx of [-1, 1]) {
    for (const sz of [-1.48, 1.42]) {
      k.box('chassis', sx * 1.42, 0.92, sz, 0.86, 0.18, 1.76, PAL.olive, { bevel: 0.04, metalness: 0.42 });
      k.box('chassis', sx * 0.88, 0.62, sz, 0.56, 0.28, 0.56, PAL.steelLo, { bevel: 0.03, metalness: 0.6 });
    }
  }
  // Low wide sloped armored hull body (+Z front glacis, -Z heavy engine deck)
  k.loftHull('chassis', [
    { z: -2.42, y: 1.04, w: 2.15, h: 0.88 },
    { z: -0.95, y: 1.00, w: 2.26, h: 0.96 },
    { z: 0.78,  y: 0.96, w: 2.16, h: 0.86 },
    { z: 1.98,  y: 0.82, w: 1.86, h: 0.52 },
  ], PAL.olive, { cornerRadius: 0.16, roughness: 0.48, metalness: 0.44 });
  // Front driver cockpit hatch & headlights (+Z)
  k.box('chassis', 0.42, 1.24, 1.26, 0.64, 0.16, 0.58, PAL.oliveHi, { bevel: 0.03, rot: [0.18, 0, 0] });
  k.pbox('chassis', 0.42, 1.24, 1.56, 0.38, 0.08, 0.08, PAL.cyan, { emissive: true, emissiveIntensity: 1.2 });
  for (const sx of [-1, 1]) {
    k.box('chassis', sx * 0.78, 0.98, 1.96, 0.24, 0.12, 0.10, '#fef08a', { emissive: true, emissiveIntensity: 1.4 });
  }
  // Heavy rear engine deck vents (-Z mass balance!)
  for (const sx of [-0.55, 0.55]) {
    k.box('chassis', sx, 1.50, -1.68, 0.76, 0.22, 0.96, PAL.steelLo, { bevel: 0.03, metalness: 0.6 });
    for (let i = 0; i < 3; i++) {
      k.pbox('chassis', sx, 1.62, -1.98 + i * 0.28, 0.62, 0.06, 0.12, PAL.iron);
    }
  }
  // Elevated octagonal turret rear-center
  k.polyExtrude('turret', polyPolygon(1.06, 8, Math.PI / 8), 0.92, PAL.oliveHi, { axis: 'y', pos: [0, 1.92, -0.52], metalness: 0.44, roughness: 0.45 });
  k.box('turret', 0, 2.04, -1.26, 1.42, 0.72, 0.78, PAL.oliveDark, { bevel: 0.06, metalness: 0.44 });
  k.cyl('turret', -0.42, 2.38, -0.62, 0.32, 0.28, 0.16, PAL.steelLo, { radialSegments: 8, metalness: 0.6 });
  // Radio antenna whip
  k.cyl('turret', 0.68, 2.36, -1.32, 0.042, 0.036, 1.32, PAL.steel, { radialSegments: 6, metalness: 0.7 });
  // High-elevation heavy artillery cannon pointing UP-FORWARD (+Z, ~46 deg so silhouette hits 5.2m naturally!)
  k.box('gunBarrel', 0, 2.04, 0.16, 0.56, 0.48, 0.76, PAL.gunmetal, { bevel: 0.05, metalness: 0.65 });
  k.cylBetween('gunBarrel', 0, 2.06, 0.12, 0, 4.72, 2.58, 0.24, 0.16, PAL.oliveDark, { radialSegments: 10, metalness: 0.65, roughness: 0.38 });
  // Heavy recoil shroud collar & muzzle brake
  k.cylBetween('gunBarrel', 0, 2.66, 0.68, 0, 3.24, 1.22, 0.30, 0.26, PAL.steelLo, { radialSegments: 10, metalness: 0.7 });
  k.cylBetween('gunBarrel', 0, 4.54, 2.42, 0, 4.92, 2.76, 0.24, 0.22, PAL.iron, { radialSegments: 10, metalness: 0.75 });
  addMuzzleFlash(k, 0, 5.08, 2.92, 0.22, PAL.amberHot);

  const asset = k.finish('sm_siege_heavy_artillery', 'siege.heavy_artillery', 'Tank Artileri Scorpion', 'siege', 'vehicle_wheeled', {
    combatKind: 'unarmed',
    partParents: {
      chassis: null,
      turret: 'chassis',
      gunBarrel: 'turret',
      muzzleFlash: 'gunBarrel',
    },
    bones: {
      chassis:    { parent: null,        pivot: [0, 0.92, 0] },
      turret:     { parent: 'chassis',   pivot: [0, 1.92, -0.52] },
      gunBarrel:  { parent: 'turret',    pivot: [0, 2.06, 0.12] },
      muzzleFlash:{ parent: 'gunBarrel', pivot: [0, 4.96, 2.82] },
    },
    animations: [],
    customAnimations: siegeTankAnims(['muzzleFlash'], true),
  });
  fitAndGround(asset, CONTRACT_TARGET_M['siege.heavy_artillery']);
  return asset;
}

/** 12. siege.direct_artillery — Artileri Lurus (Heavy Gauss Railgun Emplacement!) */
function makeDirectArtillery(): P {
  const k = new HaloKit();
  // Heavy octagonal concrete-steel pedestal base
  k.polyExtrude('chassis', polyPolygon(1.22, 8, Math.PI / 8), 0.36, PAL.concreteLo, { axis: 'y', pos: [0, 0.18, 0.0], roughness: 0.78, metalness: 0.25 });
  // Quad outrigger armored tripod legs planted firmly on y=0
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    const fx = Math.cos(a) * 1.75;
    const fz = Math.sin(a) * 1.68;
    k.cylBetween('chassis', Math.cos(a) * 0.75, 0.78, Math.sin(a) * 0.72, fx, 0.18, fz, 0.19, 0.16, PAL.oliveDark, { radialSegments: 6, metalness: 0.55 });
    k.box('chassis', fx, 0.12, fz, 0.56, 0.24, 0.56, PAL.steelLo, { bevel: 0.04, metalness: 0.6 });
  }
  // Heavy rear capacitor/ammo generator box (-Z mass balance!)
  k.box('chassis', 0, 0.66, -1.62, 1.38, 1.24, 1.12, PAL.olive, { bevel: 0.05, metalness: 0.42 });
  k.box('chassis', 0, 0.96, -2.18, 1.12, 0.48, 0.14, PAL.steelLo, { bevel: 0.02, metalness: 0.6 });
  k.pbox('chassis', 0, 1.12, -1.62, 0.88, 0.12, 0.62, PAL.cyan, { emissive: true, emissiveIntensity: 1.15 });
  // Thick steel hydraulic conduit cables feeding turret
  k.tube('chassis', [
    [0.36, 0.96, -1.10, 0.085],
    [0.42, 0.86, -0.58, 0.085],
    [0.32, 1.12, -0.18, 0.08],
  ], PAL.iron, { radialSegments: 6 });
  k.mirrorLast(1, 'x');
  // Central turret column & armored yoke
  k.cyl('turret', 0, 0.36, 0.0, 0.66, 0.52, 0.78, PAL.steelLo, { radialSegments: 10, metalness: 0.62 });
  k.box('turret', 0, 1.28, -0.05, 1.28, 0.46, 0.94, PAL.oliveHi, { bevel: 0.04, metalness: 0.45 });
  for (const sx of [-1, 1]) {
    k.box('turret', sx * 0.56, 1.66, -0.08, 0.24, 0.68, 0.78, PAL.olive, { bevel: 0.035, metalness: 0.45 });
  }
  // Straight forward twin-rail electromagnetic Gauss cannon (+Z dead straight!)
  k.box('gunBarrel', 0, 1.72, -0.45, 0.84, 0.68, 1.28, PAL.oliveDark, { bevel: 0.05, metalness: 0.55 });
  // Top & bottom armored rail bars extending far +Z
  k.box('gunBarrel', 0, 1.98, 1.16, 0.42, 0.20, 2.52, PAL.steel, { bevel: 0.03, metalness: 0.72 });
  k.box('gunBarrel', 0, 1.46, 1.16, 0.42, 0.20, 2.52, PAL.steel, { bevel: 0.03, metalness: 0.72 });
  // Side rail cooling fins
  for (let i = 0; i < 4; i++) {
    k.box('gunBarrel', 0, 1.72, 0.42 + i * 0.52, 0.64, 0.34, 0.14, PAL.steelLo, { bevel: 0.02, metalness: 0.65 });
  }
  // Glowing cyan electromagnetic accelerator core running dead straight between rails
  k.cylBetween('gunBarrel', 0, 1.72, 0.16, 0, 1.72, 2.38, 0.11, 0.095, PAL.cyan, { radialSegments: 8, emissive: true, emissiveIntensity: 1.9 });
  addMuzzleFlash(k, 0, 1.72, 2.52, 0.16, PAL.cyan);

  const asset = k.finish('sm_siege_direct_artillery', 'siege.direct_artillery', 'Artileri Railgun Gauss', 'siege', 'vehicle_wheeled', {
    combatKind: 'unarmed',
    partParents: {
      chassis: null,
      turret: 'chassis',
      gunBarrel: 'turret',
      muzzleFlash: 'gunBarrel',
    },
    bones: {
      chassis:    { parent: null,        pivot: [0, 0.68, 0] },
      turret:     { parent: 'chassis',   pivot: [0, 1.28, -0.05] },
      gunBarrel:  { parent: 'turret',    pivot: [0, 1.72, 0.0] },
      muzzleFlash:{ parent: 'gunBarrel', pivot: [0, 1.72, 2.44] },
    },
    animations: [],
    customAnimations: siegeTankAnims(['muzzleFlash'], false),
  });
  fitAndGround(asset, CONTRACT_TARGET_M['siege.direct_artillery']);
  return asset;
}

export function buildAllUnits(): P[] {
  return [
    makeMelee(),
    makeGuard(),
    makeHeavyMelee(),
    makeRanged(),
    makePrecisionRanged(),
    makeExplosiveRanged(),
    makeSpecialRanged(),
    makeFastAssault(),
    makeMobileSkirmisher(),
    makeFieldMedic(),
    makeHeavyArtillery(),
    makeDirectArtillery(),
  ];
}
