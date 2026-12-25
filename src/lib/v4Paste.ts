import { resolveRegistryId } from '../data/voxelAssetRegistry';
import { expandDustforgeToForgeV4, isDustforgeAsset } from '../standalone/svgCadExpand';

export interface ExtractedV4Source {
  src: Record<string, unknown>;
  origin: string;
}

/**
 * Detect a V4 mesh asset pasted into the preview: a raw `forge-mesh-v4` asset,
 * a Mars V4 asset (`primitives[]`), a dustforge / SVG-CAD asset, or a theme
 * payload (`assetsV4[]` / `entries[].v4`) — the same formats the standalone
 * voxelgenerator.html auto-detects.
 */
export function extractV4AssetSource(
  parsed: unknown,
  preferredRegistryId?: string,
): ExtractedV4Source | null {
  const asRecord = (v: unknown): Record<string, unknown> | null =>
    v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  const isMeshSource = (v: unknown): boolean => {
    const r = asRecord(v);
    if (!r) return false;
    if (isDustforgeAsset(r)) return true;
    if (Array.isArray(r.primitives) && r.primitives.length > 0) return true;
    const fmt = typeof r.format === 'string' ? r.format.toLowerCase() : '';
    if (fmt.includes('forge-mesh-v4') || fmt.includes('dustforge')) return true;
    // forge-mesh-v4 `parts` is an ARRAY of primitives; voxel assets use an object of layers.
    return Array.isArray(r.parts) && r.parts.length > 0 && !Array.isArray(asRecord(r.parts[0])?.layers);
  };
  const regOf = (v: unknown): string => {
    const r = asRecord(v);
    if (!r) return '';
    const raw = String(r.registryId ?? '');
    return resolveRegistryId(raw) ?? raw;
  };
  const expand = (r: Record<string, unknown>) => (isDustforgeAsset(r) ? expandDustforgeToForgeV4(r) : r);

  const direct = asRecord(parsed);
  if (!direct) {
    if (Array.isArray(parsed)) {
      const first = parsed.map(asRecord).find((r): r is Record<string, unknown> => Boolean(r && isMeshSource(r)));
      if (first) return { src: expand(first), origin: 'asset[]' };
    }
    return null;
  }

  // Theme payload: assetsV4[] (entries reference assets by assetId / registryId).
  const assets = Array.isArray(direct.assetsV4)
    ? direct.assetsV4.map(asRecord).filter((a): a is Record<string, unknown> => a !== null)
    : [];
  if (assets.length > 0) {
    const entries = Array.isArray(direct.entries)
      ? direct.entries.map(asRecord).filter((e): e is Record<string, unknown> => e !== null)
      : [];
    const preferredEntry = preferredRegistryId ? entries.find((e) => regOf(e) === preferredRegistryId) : undefined;
    const preferredAssetId = typeof preferredEntry?.assetId === 'string' ? preferredEntry.assetId : '';
    const match =
      (preferredRegistryId ? assets.find((a) => regOf(a) === preferredRegistryId) : undefined) ??
      (preferredAssetId ? assets.find((a) => String(a.id ?? '') === preferredAssetId) : undefined) ??
      assets[0];
    if (isMeshSource(match)) return { src: expand(match), origin: 'assetsV4[]' };
  }

  const entries = Array.isArray(direct.entries)
    ? direct.entries.map(asRecord).filter((e): e is Record<string, unknown> => e !== null)
    : [];
  const entryV4 =
    asRecord(direct.v4) ??
    asRecord((preferredRegistryId ? entries.find((e) => regOf(e) === preferredRegistryId) : undefined)?.v4) ??
    asRecord(entries.find((e) => asRecord(e.v4))?.v4);
  if (entryV4 && isMeshSource(entryV4)) return { src: expand(entryV4), origin: 'entries[].v4' };

  if (isMeshSource(direct)) return { src: expand(direct), origin: 'asset' };
  return null;
}

/**
 * Full paste resolver: honors themes whose V4 mesh is embedded in
 * `character.__v4` (as saved by the Theme Studio) and otherwise auto-detects a
 * raw V4 mesh / theme `assetsV4[]` payload.
 */
export function extractV4SourceFromPaste(
  parsed: unknown,
  preferredRegistryId?: string,
): ExtractedV4Source | null {
  const asRecord = (v: unknown): Record<string, unknown> | null =>
    v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  const regOf = (e: Record<string, unknown> | undefined): string => {
    const raw = String(e?.registryId ?? '');
    return resolveRegistryId(raw) ?? raw;
  };
  const entries = Array.isArray(asRecord(parsed)?.entries)
    ? (asRecord(parsed)!.entries as unknown[]).map(asRecord).filter((e): e is Record<string, unknown> => e !== null)
    : [];
  const preferredEntry = preferredRegistryId ? entries.find((e) => regOf(e) === preferredRegistryId) : undefined;
  const entryWithV4 = entries.find((e) => {
    const c = e.character as { __v4?: unknown } | undefined;
    return Boolean(c && typeof c.__v4 === 'object');
  });
  const embedded =
    (asRecord(parsed)?.character as { __v4?: Record<string, unknown> } | undefined)?.__v4 ??
    (preferredEntry?.character as { __v4?: Record<string, unknown> } | undefined)?.__v4 ??
    (entryWithV4?.character as { __v4?: Record<string, unknown> } | undefined)?.__v4;
  if (embedded) return { src: embedded, origin: 'character.__v4' };
  // Mixed theme: the selected slot (or the first entry) is a plain voxel entry,
  // so let the voxel path load it instead of a V4 asset from assetsV4[].
  const firstEntry = entries[0];
  if (!preferredRegistryId && firstEntry?.character && typeof firstEntry.character === 'object') return null;
  if (preferredEntry?.character && typeof preferredEntry.character === 'object') return null;
  return extractV4AssetSource(parsed, preferredRegistryId);
}
