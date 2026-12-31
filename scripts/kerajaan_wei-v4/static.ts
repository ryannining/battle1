import type { WeiKit } from './kit.ts';
import type { P } from './kit.ts';
import { fitAndGround, CONTRACT_TARGET_M } from '../v4/contract.ts';

export function finishStatic(k: WeiKit, id: string, registryId: string, name: string, o: { category?: string; rigKind?: string; extra?: P } = {}): P {
  const asset = k.finish(id, registryId, name, o.category ?? 'building', o.rigKind ?? 'prop_static', {
    combatKind: 'unarmed', partParents: {}, bones: {}, animations: [], customAnimations: [],
    ...(o.extra ?? {}),
  });
  fitAndGround(asset, CONTRACT_TARGET_M[registryId]);
  return asset;
}

export const TEX = {
  stone: { kind: 'stone', scale: 2.2, strength: 0.5, bump: 0.55 },
  stoneFine: { kind: 'stone', scale: 1.5, strength: 0.42, bump: 0.45 },
  brick: { kind: 'brick', scale: 1.4, strength: 0.5, bump: 0.55 },
  plaster: { kind: 'plaster', scale: 1.8, strength: 0.38, bump: 0.35 },
  wood: { kind: 'wood_plank', scale: 1.1, strength: 0.45, bump: 0.5 },
  woodFine: { kind: 'wood_plank', scale: 0.6, strength: 0.4, bump: 0.42 },
  roof: { kind: 'roof_tile', scale: 1.1, strength: 0.52, bump: 0.6 },
  fabric: { kind: 'fabric', scale: 0.8, strength: 0.42, bump: 0.42 },
  thatch: { kind: 'thatch', scale: 1.2, strength: 0.55, bump: 0.62 },
  cobble: { kind: 'cobble', scale: 2.0, strength: 0.45, bump: 0.5 },
  soil: { kind: 'stone', scale: 1.8, strength: 0.4, bump: 0.45 },
};
