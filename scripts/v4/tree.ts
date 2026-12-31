/**
 * Shared V4 tree helper — wraps the official `scripts/tree-v4.mjs` generator:
 * generateV4Tree → expandDustforgeToForgeV4 (svgSweep/svgExtrude → core primitives) →
 * fitAndGround(CONTRACT_TARGET_M) → makeEntry.
 *
 * Use this from theme generators instead of calling tree-v4.mjs `fitAssetToTarget`,
 * which only understands raw tube/ellipsoid parts and crashes on svgSweep trees.
 */
// @ts-ignore - official tree generator is an .mjs module without type declarations
import { TREE_PRESETS, generateV4Tree, makeEntry } from '../tree-v4.mjs';
import { expandDustforgeToForgeV4 } from '../../src/standalone/svgCadExpand.ts';
import { fitAndGround, type P } from './contract.ts';

export type TreeEntryOpts = {
  themeId: string;
  registryId: string;      // e.g. 'prop.flora.tall'
  preset: string;          // key of TREE_PRESETS
  name: string;
  params?: Record<string, unknown>; // optional preset overrides (bark/leaf/tips/seed/...)
};

export function buildV4TreeEntry(o: TreeEntryOpts): { asset: P; entry: P } {
  const presets = TREE_PRESETS as Record<string, P>;
  const base = presets[o.preset];
  if (!base) throw new Error('tree preset tidak dikenal: ' + o.preset);
  const tp = { ...base, slot: `${o.registryId}|${String(base.slot ?? 'prop.flora.canopy|2').split('|')[1] ?? '0'}`, ...(o.params ?? {}) };
  const res = (generateV4Tree as (p: P) => { asset: P })(tp);
  const asset = expandDustforgeToForgeV4(res.asset) as P;
  asset.id = `${o.themeId}_${o.registryId.replace(/\./g, '_')}`;
  asset.name = o.name;
  // Ground to minY = 0 without non-uniform stretching so natural tree proportions stay intact.
  fitAndGround(asset);
  const entry = (makeEntry as (a: P, t: P, p: string, n: string, th: string) => P)(asset, tp, o.preset, o.name, o.themeId);
  entry.id = asset.id;
  entry.name = `${o.name} (${o.registryId})`;
  entry.at = 0;
  return { asset, entry };
}
