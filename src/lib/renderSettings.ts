import { DEFAULT_ZBUFFER_EFFECTS, type ZBufferEffects } from '../engine/webgl25d';
import type { RenderResolutionScale } from '../types/game';

// Render settings are versioned: v1 profiles used the old defaults (all effects
// on, 1x, nearest); v2 used 0.5x bilinear + z-buffer on; v3 used 0.5x pixelated,
// z-buffer off, paths off. Bumping the key resets everyone to the v4 defaults
// (1x native, ACES off, brightness 60, corpses on); users can still change them
// afterwards and the new choices are saved under v4.
export const RENDER_SETTINGS_STORAGE_KEY = 'tk_render_settings_v4';

export interface SavedRenderSettings {
  resScale?: RenderResolutionScale;
  bilinearFilter?: boolean;
  terrainDetail?: boolean;
  grassShader?: boolean;
  /** Global brightness 0..100, default 60. */
  brightness?: number;
  /** ACES filmic tone mapping in game engine (default false). */
  acesToneMap?: boolean;
  voxelTerrain?: boolean;
  showTrajectories?: boolean;
  /** Ryan 26 Des: true = mayat tetap terbaring (biar ngeri), tidak pudar/hilang. */
  keepCorpses?: boolean;
  /** Toggle percikan & bercak darah permanen di medan perang (default true). */
  gore?: boolean;
  zEffects?: Partial<ZBufferEffects>;
}

export function loadSavedRenderSettings(): SavedRenderSettings {
  try {
    const raw = window.localStorage.getItem(RENDER_SETTINGS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as SavedRenderSettings;
    const out: SavedRenderSettings = {};
    if (parsed.resScale === 1 || parsed.resScale === 0.75 || parsed.resScale === 0.5 || parsed.resScale === 0.4 || parsed.resScale === 0.35) {
      out.resScale = parsed.resScale;
    }
    if (typeof parsed.bilinearFilter === 'boolean') out.bilinearFilter = parsed.bilinearFilter;
    if (typeof parsed.terrainDetail === 'boolean') out.terrainDetail = parsed.terrainDetail;
    if (typeof parsed.grassShader === 'boolean') out.grassShader = parsed.grassShader;
    if (typeof parsed.brightness === 'number' && Number.isFinite(parsed.brightness)) {
      out.brightness = Math.max(0, Math.min(100, Math.round(parsed.brightness)));
    }
    if (typeof parsed.acesToneMap === 'boolean') out.acesToneMap = parsed.acesToneMap;
    if (typeof parsed.voxelTerrain === 'boolean') out.voxelTerrain = parsed.voxelTerrain;
    if (typeof parsed.showTrajectories === 'boolean') out.showTrajectories = parsed.showTrajectories;
    if (typeof parsed.keepCorpses === 'boolean') out.keepCorpses = parsed.keepCorpses;
    if (typeof parsed.gore === 'boolean') out.gore = parsed.gore;
    if (parsed.zEffects && typeof parsed.zEffects === 'object') {
      out.zEffects = {
        enabled: typeof parsed.zEffects.enabled === 'boolean' ? parsed.zEffects.enabled : DEFAULT_ZBUFFER_EFFECTS.enabled,
        xraySilhouette: typeof parsed.zEffects.xraySilhouette === 'boolean' ? parsed.zEffects.xraySilhouette : DEFAULT_ZBUFFER_EFFECTS.xraySilhouette,
        softParticles: typeof parsed.zEffects.softParticles === 'boolean' ? parsed.zEffects.softParticles : DEFAULT_ZBUFFER_EFFECTS.softParticles,
        dynamicGlow: typeof parsed.zEffects.dynamicGlow === 'boolean' ? parsed.zEffects.dynamicGlow : DEFAULT_ZBUFFER_EFFECTS.dynamicGlow,
        ssao: typeof parsed.zEffects.ssao === 'boolean' ? parsed.zEffects.ssao : DEFAULT_ZBUFFER_EFFECTS.ssao,
        depthHaze: typeof parsed.zEffects.depthHaze === 'boolean' ? parsed.zEffects.depthHaze : DEFAULT_ZBUFFER_EFFECTS.depthHaze,
        depthOfField: typeof parsed.zEffects.depthOfField === 'boolean' ? parsed.zEffects.depthOfField : DEFAULT_ZBUFFER_EFFECTS.depthOfField,
        ssr: typeof parsed.zEffects.ssr === 'boolean' ? parsed.zEffects.ssr : DEFAULT_ZBUFFER_EFFECTS.ssr,
        debugZBuffer: typeof parsed.zEffects.debugZBuffer === 'boolean' ? parsed.zEffects.debugZBuffer : DEFAULT_ZBUFFER_EFFECTS.debugZBuffer,
      };
    }
    return out;
  } catch {
    return {};
  }
}

export function saveRenderSettings(settings: {
  resScale: RenderResolutionScale;
  bilinearFilter: boolean;
  terrainDetail: boolean;
  grassShader?: boolean;
  brightness?: number;
  acesToneMap?: boolean;
  voxelTerrain: boolean;
  keepCorpses?: boolean;
  gore?: boolean;
  zEffects: ZBufferEffects;
}): void {
  try {
    const merged = { ...loadSavedRenderSettings(), ...settings };
    window.localStorage.setItem(RENDER_SETTINGS_STORAGE_KEY, JSON.stringify(merged));
  } catch {
    // ignore storage quota/privacy errors
  }
}
