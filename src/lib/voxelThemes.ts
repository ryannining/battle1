import type { VoxelLibraryEntry } from '../types/voxel';

export interface VoxelThemeSummary {
  id: string;
  name: string;
  updatedAt: number;
  entryCount: number;
  builtin?: boolean;
  hasBakedAtlas?: boolean;
}

export interface VoxelThemeData {
  id: string;
  name: string;
  updatedAt: number;
  entries: VoxelLibraryEntry[];
  builtinOnly?: boolean;
}

export interface VoxelThemeListResponse {
  activeThemeId: string;
  themes: VoxelThemeSummary[];
}

export function slugifyThemeId(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export async function listServerVoxelThemes(): Promise<VoxelThemeListResponse> {
  const res = await fetch('/api/voxel-themes');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as VoxelThemeListResponse;
}

export async function fetchActiveServerVoxelTheme(): Promise<{ activeThemeId: string; theme: VoxelThemeData }> {
  const res = await fetch('/api/voxel-themes/active');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as { activeThemeId: string; theme: VoxelThemeData };
}

export async function fetchServerVoxelTheme(id: string): Promise<VoxelThemeData> {
  const res = await fetch(`/api/voxel-themes/${encodeURIComponent(id)}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as VoxelThemeData;
}

export async function saveServerVoxelTheme(
  id: string,
  payload: { name: string; entries: VoxelLibraryEntry[]; activate?: boolean },
): Promise<{ ok: boolean; id: string; name: string; updatedAt: number; entryCount: number }> {
  const res = await fetch(`/api/voxel-themes/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(String((err as { error?: unknown }).error ?? `HTTP ${res.status}`));
  }
  return (await res.json()) as { ok: boolean; id: string; name: string; updatedAt: number; entryCount: number };
}

export async function saveServerVoxelThemeAtlas(
  id: string,
  payload: { manifest: unknown; pngDataUrl: string; activate?: boolean },
): Promise<{ ok: boolean; id: string; bytes: number }> {
  const res = await fetch(`/api/voxel-themes/${encodeURIComponent(id)}/atlas`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(String((err as { error?: unknown }).error ?? `HTTP ${res.status}`));
  }
  return (await res.json()) as { ok: boolean; id: string; bytes: number };
}

export async function activateServerVoxelTheme(id: string): Promise<void> {
  const res = await fetch(`/api/voxel-themes/${encodeURIComponent(id)}/activate`, {
    method: 'POST',
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(String((err as { error?: unknown }).error ?? `HTTP ${res.status}`));
  }
}

export async function deleteServerVoxelTheme(id: string): Promise<void> {
  const res = await fetch(`/api/voxel-themes/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(String((err as { error?: unknown }).error ?? `HTTP ${res.status}`));
  }
}
