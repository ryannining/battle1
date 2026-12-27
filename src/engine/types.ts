export interface VoxelPart {
  size: [number, number, number];
  pivot: [number, number, number];
  offset: [number, number, number];
  parent?: string;
  layers: string[];
}

export interface VoxelLightDef {
  glow?: number;
  blink?: [number, number];
}

export interface VoxelAnimationClip {
  duration?: number;
  loop?: boolean;
  tracks: Record<string, Array<[number, number[]?, number[]?, (boolean | { visible?: boolean })?]>>;
}

export interface VoxelAsset {
  id?: string;
  entryId?: string;
  name: string;
  theme?: string;
  rig?: string;
  bakeSettings?: Partial<BakeSettings>;
  palette: Record<string, string>;
  lights?: Record<string, VoxelLightDef>;
  parts: Record<string, VoxelPart>;
  animations?: Record<string, VoxelAnimationClip>;
}

export type AoMode = 'ray' | 'analytic' | 'off';
export type ShadowMode = 'dome' | 'sun';
export type AaFilter = 'lanczos' | 'box' | 'bilinear';
export type RendererKind = 'webgl2' | 'canvas2d';
export type ViewMode = 'resolved' | 'supersampled';
export type ToneMapMode = 'aces' | 'classic';
export type BgMode = 'light' | 'dark' | 'alpha';

export interface BakeSettings {
  sunIntensity: number;
  ambientIntensity: number;
  aoRays: number; // In WebGL2 Path Tracer: SPP (samples per pixel, 1..128)
  gamma: number;
  sunAzimuth: number;
  sunElevation: number;
  maxSupersample: number; // 1..4
  sharpen: boolean;
  shareSkyVis: boolean;
  aoMode: AoMode;
  shadowMode: ShadowMode;
  maxDomeDist: number;
  // Path Tracing extensions
  softShadows: boolean;
  sunSoftness: number; // 0.0 .. 0.12 rad
  giBounces: number; // 1..3
  giStrength: number; // 0..1.5
  emissiveGI: boolean;
  specularStrength: number; // 0..1
  denoise: boolean;
  toneMap: ToneMapMode;
  aaFilter: AaFilter;
  renderer: RendererKind;
  voxelScale: number; // 0 = auto fit (>=1px/voxel), >=1 = fixed pixels per voxel (1 = 10cm/px)
}

export interface BakeStats {
  bakeMs: number;
  gbufferMs: number;
  traceMs: number;
  denoiseMs: number;
  postMs: number;
  faces: number;
  spp: number;
  bounces: number;
  rayCountEst: number;
  lightCount: number;
  spriteW: number;
  spriteH: number;
  ss: number;
  renderer: RendererKind;
  cacheHit: number;
  cacheMiss: number;
}

export interface AngleDef {
  id: number;
  label: string;
  yawDeg: number;
}

export const VOXEL_8_ANGLES: AngleDef[] = [
  { id: 0, label: 'SE', yawDeg: 90 },
  { id: 1, label: 'S', yawDeg: 45 },
  { id: 2, label: 'SW', yawDeg: 0 },
  { id: 3, label: 'W', yawDeg: -45 },
  { id: 4, label: 'NW', yawDeg: -90 },
  { id: 5, label: 'N', yawDeg: -135 },
  { id: 6, label: 'NE', yawDeg: 180 },
  { id: 7, label: 'E', yawDeg: 135 },
];

export const VIEW_VEC: [number, number, number] = [0.6325, 0.4472, 0.6325];

export const DEFAULT_BAKE_SETTINGS: BakeSettings = {
  sunIntensity: 1.35,
  ambientIntensity: 0.95,
  aoRays: 16,
  gamma: 1.15,
  sunAzimuth: 180,
  sunElevation: 30,
  maxSupersample: 3,
  sharpen: true,
  shareSkyVis: true,
  aoMode: 'ray',
  shadowMode: 'dome',
  maxDomeDist: 18,
  softShadows: true,
  sunSoftness: 0.045,
  giBounces: 2,
  giStrength: 0.85,
  emissiveGI: true,
  specularStrength: 0.35,
  denoise: true,
  toneMap: 'aces',
  aaFilter: 'lanczos',
  renderer: 'webgl2',
  voxelScale: 1,
};
