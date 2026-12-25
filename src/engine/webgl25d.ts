import type { ProjectileBlendMode, TimeOfDay, WeatherType } from '../types/game';
import { getSunVectorFromBake, normalizeVoxelBakeSettings, type VoxelBakeSettings } from '../types/voxel';
import type { ThemeTerrainPalette } from '../lib/voxelThemes';
import type { ContinuousLandscape } from './landscapeGenerator';
import type { PixelSpriteAtlas } from './spriteAtlas';

function hexToRgb01(hex: string | undefined, fallback: [number, number, number]): [number, number, number] {
  if (!hex) return fallback;
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return fallback;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return [r, g, b];
}

export function worldToIso25D(wx: number, wy: number, h = 0): { x: number; y: number } {
  return {
    x: (wx - wy) * 1.12,
    y: (wx + wy) * 0.56 - h * 1.25,
  };
}

export function iso25DToWorld(ix: number, iy: number): { wx: number; wy: number } {
  const a = ix / 1.12; // wx - wy
  const b = iy / 0.56; // wx + wy
  return {
    wx: (a + b) * 0.5,
    wy: (b - a) * 0.5,
  };
}

export function sampleHeightAt(landscape: ContinuousLandscape, wx: number, wy: number): number {
  const u = Math.max(0, Math.min(1, wx / landscape.worldSize)) * (landscape.heightSize - 1);
  const v = Math.max(0, Math.min(1, wy / landscape.worldSize)) * (landscape.heightSize - 1);
  const x0 = Math.floor(u);
  const y0 = Math.floor(v);
  const x1 = Math.min(landscape.heightSize - 1, x0 + 1);
  const y1 = Math.min(landscape.heightSize - 1, y0 + 1);
  const fx = u - x0;
  const fy = v - y0;
  const hs = landscape.heightSize;
  const h00 = landscape.heightmap[y0 * hs + x0];
  const h10 = landscape.heightmap[y0 * hs + x1];
  const h01 = landscape.heightmap[y1 * hs + x0];
  const h11 = landscape.heightmap[y1 * hs + x1];
  return (h00 * (1 - fx) + h10 * fx) * (1 - fy) + (h01 * (1 - fx) + h11 * fx) * fy;
}

export function screenIsoToWorld(
  landscape: ContinuousLandscape,
  ix: number,
  iy: number,
): { wx: number; wy: number } {
  let est = iso25DToWorld(ix, iy);
  for (let i = 0; i < 3; i++) {
    const h = sampleHeightAt(landscape, est.wx, est.wy);
    est = iso25DToWorld(ix, iy + h * 1.25);
  }
  return est;
}

export interface SpriteDrawItem {
  sortY: number;
  depth?: number;
  x: number;
  y: number;
  w: number;
  h: number;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  tintR: number;
  tintG: number;
  tintB: number;
  tintA: number;
  emissive: number;
  xray?: boolean;
  floor?: boolean;
  footX?: number;
  footY?: number;
  /** Normalized minimum caster height (0..1 -> 0..255 voxels) required to darken this sprite; omit or <0 to opt out. */
  shadowMinCasterH?: number;
  /**
   * Ryan 19 Des: ground-shadow quad milik caster bergerak (pasukan/siege/warga/props kecil).
   * Quad ini tetap menggelapkan TANAH (oLight) tapi tidak boleh menggelapkan SPRITE
   * (oUnitShadow ditulis 1.0) — data tinggi bayangan unit membuat mesin siege
   * menggelapkan badannya sendiri sehingga sprite tampak berkedip.
   */
  unitCasterShadow?: boolean;
  /** Optional multi-theme atlas slot (0 = main theme atlas, 1..3 = guest theme atlases). */
  atlasIndex?: number;
}

export interface ZBufferEffects {
  enabled: boolean;
  xraySilhouette: boolean;
  softParticles: boolean;
  dynamicGlow: boolean;
  ssao: boolean;
  depthHaze: boolean;
  depthOfField: boolean;
  ssr: boolean;
  debugZBuffer: boolean;
}

// Launch default (17 Des 2026, pilihan Ryan): hanya fake voxel + diorama
// (depthOfField) + SSR yang aktif. Efek lain dimatikan secara default;
// pengguna tetap bisa menyalakannya manual dari menu grafik.
export const DEFAULT_ZBUFFER_EFFECTS: ZBufferEffects = {
  enabled: true,
  xraySilhouette: false,
  softParticles: false,
  dynamicGlow: false,
  ssao: false,
  depthHaze: false,
  depthOfField: true,
  ssr: true,
  debugZBuffer: false,
};

export interface LineDrawItem {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  r: number;
  g: number;
  b: number;
  a: number;
  blendMode?: ProjectileBlendMode;
}

const TERRAIN_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aWorldPos;
layout(location = 1) in float aHeight;
layout(location = 2) in vec3 aNormal;

uniform vec2 uCam;
uniform vec2 uViewport;
uniform float uWorldSize;
uniform float uZoom;
uniform float uDepthMax;

out vec2 vUv;
out vec2 vWorldPos;
out float vHeight;
out vec3 vNormal;

void main() {
  vUv = aWorldPos / uWorldSize;
  vWorldPos = aWorldPos;
  vHeight = aHeight;
  vNormal = aNormal;

  float isoX = ((aWorldPos.x - aWorldPos.y) * 1.12 - uCam.x) * uZoom;
  float isoY = ((aWorldPos.x + aWorldPos.y) * 0.56 - aHeight * 1.25 - uCam.y) * uZoom;
  float depthWorld = (aWorldPos.x + aWorldPos.y) * 0.56 + aHeight * 0.45 - 1.2;
  float ndcZ = 1.0 - 2.0 * clamp(depthWorld / max(1.0, uDepthMax), 0.001, 0.999);

  float ndcX = (isoX / uViewport.x) * 2.0 - 1.0;
  float ndcY = 1.0 - (isoY / uViewport.y) * 2.0;
  gl_Position = vec4(ndcX, ndcY, ndcZ, 1.0);
}
`;

const TERRAIN_FS = `#version 300 es
precision highp float;

in vec2 vUv;
in vec2 vWorldPos;
in float vHeight;
in vec3 vNormal;

uniform sampler2D uMaskTex;
uniform sampler2D uTrailTex;
uniform sampler2D uFogExploreTex;
uniform sampler2D uHeightTex;
uniform sampler2D uShadowLightTex;
uniform sampler2D uCanopyTex;
uniform vec2 uViewport;
// Ukuran piksel FBO tempat terrain benar-benar digambar (bisa setengah viewport).
// Dipakai hanya untuk sampling light buffer berbasis gl_FragCoord.
uniform vec2 uFragViewport;
uniform float uWorldSize;
uniform float uHeightSize;
uniform float uZoom;
uniform float uVoxelTerrain;
uniform float uWaterLevel;
uniform float uWaterDepthMax;
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbientColor;
uniform float uNightFactor;
uniform float uRainFactor;
uniform float uSnowFactor;
uniform float uFogFactor;
uniform float uGaleFactor;
uniform float uMarsTheme;
uniform float uTerrainDetail;
uniform float uGrassShader; // 1 = garis rumput berdiri di area hijau (bawah gelap, atas terang)
uniform float uDetailContrast; // Ryan 19 Des: 0 = lembut/datar, 1 = standar, 2 = kasar (dari tema)
uniform vec3 uColSoilDry;
uniform vec3 uColSoilRich;
uniform vec3 uColGrass1;
uniform vec3 uColGrass2;
uniform vec3 uColRoad;
uniform vec3 uColStone;
uniform vec3 uColCliff;
uniform vec3 uColWaterShallow;
uniform vec3 uColWaterDeep;
uniform vec2 uTorches[16];
uniform int uTorchCount;
uniform vec4 uTownBounds[4];
uniform int uTownCount;
uniform int uTownPaletteActive[4];
uniform float uTownBlendRadius;
uniform vec3 uTownSoilDry[4];
uniform vec3 uTownSoilRich[4];
uniform vec3 uTownGrass1[4];
uniform vec3 uTownGrass2[4];
uniform vec3 uTownRoad[4];
uniform vec3 uTownStone[4];
uniform vec3 uTownCliff[4];
uniform vec3 uTownWaterShallow[4];
uniform vec3 uTownWaterDeep[4];
uniform float uWhiteStudio;
uniform float uWireframe; // debug: 1 = render garis triangle mesh terrain
uniform float uLightDebug; // debug: 1 = render pencahayaan murni (grayscale, tanpa albedo)
uniform float uHeightDebug; // debug: 1 = render ketinggian (biru rendah -> merah tinggi)
uniform float uWaterPaint; // debug: 0 = matikan shader air di terrain (murni terrain)
uniform float uMinTerrainZ; // tinggi terrain minimum (dasar laut terdalam)
uniform float uHideDeepBed; // 1 = terrain di dasar terdalam (tertutup air) tidak dirender
uniform sampler2D uWaterFieldTex; // field danau (0=land, 1=basin) — gate shader air sungai vs danau

out vec4 outColor;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float quantizeTerrainHeight(vec2 wp, float voxH) {
  // Terraces only need the nearest heightmap column: 1 texelFetch instead of
  // a 4-tap bilinear blend per raycast step (up to 10 steps per terrain pixel).
  vec2 uv = clamp(wp / max(1.0, uWorldSize), 0.0, 1.0) * max(1.0, uHeightSize - 1.0);
  int maxIdx = max(0, int(uHeightSize) - 1);
  ivec2 p = clamp(ivec2(floor(uv + 0.5)), ivec2(0), ivec2(maxIdx));
  float h = texelFetch(uHeightTex, p, 0).r;
  return floor(h / voxH + 0.5) * voxH;
}

// Tinggi dasar terrain halus (bilinear manual) di posisi world wp.
float smoothBedAt(vec2 wp) {
  vec2 uv = clamp(wp / max(1.0, uWorldSize), 0.0, 1.0);
  vec2 p = uv * max(1.0, uHeightSize - 1.0);
  ivec2 maxI = ivec2(max(0, int(uHeightSize) - 2));
  ivec2 i0 = clamp(ivec2(floor(p)), ivec2(0), maxI);
  vec2 f = fract(p);
  float h00 = texelFetch(uHeightTex, i0, 0).r;
  float h10 = texelFetch(uHeightTex, i0 + ivec2(1, 0), 0).r;
  float h01 = texelFetch(uHeightTex, i0 + ivec2(0, 1), 0).r;
  float h11 = texelFetch(uHeightTex, i0 + ivec2(1, 1), 0).r;
  return mix(mix(h00, h10, f.x), mix(h01, h11, f.x), f.y);
}

// Low-pass bed sampling: konvolusi kernel DISK (pusat + 8 titik melingkar,
// radius 5 sel). Isolin (garis ambang) dari field hasil konvolusi selalu
// MULUS di semua arah — ini rumus utk ring/kontur danau yang tidak bergerigi.
float lakeBedSmoothAt(vec2 wp) {
  float cell = uWorldSize / max(1.0, uHeightSize);
  float r = cell * 5.0;
  float acc = 0.0;
  for (int i = 0; i < 8; i++) {
    float ang = float(i) * 0.7853981634; // 45deg per tap
    vec2 o = vec2(cos(ang), sin(ang)) * r;
    acc += smoothBedAt(wp + o);
  }
  return (smoothBedAt(wp) * 2.0 + acc) / 10.0;
}

void main() {
  vec2 hitPos = vWorldPos;
  float hitZ = vHeight;
  vec3 hitNormal = vNormal;
  int hitFace = 0; // 0 = top/smooth, 1 = +X riser wall, 2 = +Y riser wall
  float hitColH = vHeight;
  float stepDrop = 0.0;
  float riserFrac = 0.0;
  float topContactAO = 1.0;
  const float VOX_W = 1.8;
  const float VOX_H = 1.5;

  // Permukaan air danau = bidang datar z = uWaterLevel. Untuk tiap piksel,
  // cari titik perpotongan sinar isometrik dengan bidang itu; jika dasarnya
  // tenggelam dan terrain di piksel tidak lebih tinggi dari air, piksel itu
  // menampilkan air datar (proyeksi benar, tanpa menggeser/menonjolkan terrain).
  const float RAY_XY_PER_Z = 1.25 / 1.12;
  vec2 flatWaterPos = vWorldPos + vec2(RAY_XY_PER_Z) * (uWaterLevel - vHeight);
  // Ryan: keputusan air cukup dari piksel SENDIRI — mesh sudah punya tinggi
  // nyata (dasar utk sel tenggelam, tanah utk daratan). Cek displaced sampling
  // (flatWaterPos) membuat piksel LERENG pantai lolos karena gesernya masuk
  // danau (bed tenggelam) → lereng ikut dicat air (band biru di luar ring).
  bool flatWater = (vHeight <= uWaterLevel + 0.06)
    && (lakeBedSmoothAt(vWorldPos) < uWaterLevel - 0.06);

  // Saat fake voxel aktif: area air tidak ikut di-terrace dan memakai heightmap
  // halus, jadi permukaan air memakai shader air yang sama dengan mode smooth
  // (riak, kilau, foam) sementara daratan tetap bervolume voxel.
  vec2 preUv = clamp(vWorldPos / max(1.0, uWorldSize), 0.0, 1.0);
  float preWaterMask = texture(uMaskTex, preUv).r;
  if (uVoxelTerrain > 0.5 && !flatWater && preWaterMask < 0.16) {
    float leadZ = 2.2 * VOX_H;
    float zStart = vHeight + leadZ;
    vec2 posStart = vWorldPos + vec2(RAY_XY_PER_Z * leadZ);
    vec2 colF = posStart / VOX_W;
    ivec2 col = ivec2(floor(colF));
    float invRate = VOX_W / RAY_XY_PER_Z;
    float sMaxX = max(1e-4, colF.x - float(col.x)) * invRate;
    float sMaxY = max(1e-4, colF.y - float(col.y)) * invRate;
    float sPrev = 0.0;
    float sLimit = 4.4 * VOX_H;
    int hitAxis = -1;
    bool foundHit = false;

    for (int stepIdx = 0; stepIdx < 8; stepIdx++) {
      float zEntry = zStart - sPrev;
      vec2 colCenter = (vec2(col) + 0.5) * VOX_W;
      float colH = quantizeTerrainHeight(colCenter, VOX_H);

      if (stepIdx > 0 && zEntry < colH) {
        hitFace = (hitAxis == 0) ? 1 : 2;
        hitNormal = (hitAxis == 0) ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
        hitPos = posStart - vec2(RAY_XY_PER_Z) * sPrev;
        hitZ = zEntry;
        hitColH = colH;
        riserFrac = clamp((colH - zEntry) / VOX_H, 0.0, 4.0);
        ivec2 prevCol = (hitAxis == 0) ? (col + ivec2(1, 0)) : (col + ivec2(0, 1));
        float prevH = quantizeTerrainHeight((vec2(prevCol) + 0.5) * VOX_W, VOX_H);
        stepDrop = max(0.0, colH - prevH);
        // Smooth chamfer bevel at top lip and bottom foot of each voxel step + anti-alias sub-pixel grazing edges
        float stepUnits = max(0.25, stepDrop / VOX_H);
        float topBevel = smoothstep(0.0, min(0.28, stepUnits * 0.42), riserFrac);
        float botBevel = 1.0 - smoothstep(stepUnits - min(0.26, stepUnits * 0.38), stepUnits, riserFrac);
        float bevelWeight = min(topBevel, botBevel);
        hitNormal = normalize(mix(vec3(0.0, 0.0, 1.0), hitNormal, bevelWeight * 0.88));
        foundHit = true;
        break;
      }

      float sNext = min(sMaxX, sMaxY);
      float zExit = zStart - sNext;
      if (zExit <= colH || sNext > sLimit) {
        float sHit = clamp(zStart - colH, 0.0, sLimit);
        hitFace = 0;
        hitNormal = vec3(0.0, 0.0, 1.0);
        hitPos = posStart - vec2(RAY_XY_PER_Z) * sHit;
        hitZ = colH;
        hitColH = colH;
        // Soft inner contour Contact AO from taller uphill neighbors (-X / -Y) + gentle lip bevel
        float hUpX = quantizeTerrainHeight(colCenter - vec2(VOX_W, 0.0), VOX_H);
        float hUpY = quantizeTerrainHeight(colCenter - vec2(0.0, VOX_W), VOX_H);
        vec2 localUv = fract(hitPos / VOX_W);
        if (hUpX > colH + 0.1) {
          float aoX = smoothstep(0.0, 0.55, localUv.x);
          topContactAO *= mix(0.93, 1.0, aoX);
          hitNormal = normalize(mix(vec3(0.28, 0.0, 0.96), hitNormal, smoothstep(0.0, 0.30, localUv.x)));
        }
        if (hUpY > colH + 0.1) {
          float aoY = smoothstep(0.0, 0.55, localUv.y);
          topContactAO *= mix(0.91, 1.0, aoY);
          hitNormal = normalize(mix(vec3(0.0, 0.28, 0.96), hitNormal, smoothstep(0.0, 0.30, localUv.y)));
        }
        foundHit = true;
        break;
      }

      if (sMaxX < sMaxY) {
        sPrev = sMaxX;
        sMaxX += invRate;
        col.x -= 1;
        hitAxis = 0;
      } else {
        sPrev = sMaxY;
        sMaxY += invRate;
        col.y -= 1;
        hitAxis = 1;
      }
    }

    if (!foundHit) {
      hitPos = vWorldPos;
      hitZ = vHeight;
      hitNormal = vNormal;
    }
  }

  if (flatWater) {
    hitPos = flatWaterPos;
    hitZ = uWaterLevel;
    hitNormal = vec3(0.0, 0.0, 1.0);
    hitFace = 0;
    stepDrop = 0.0;
    riserFrac = 0.0;
    topContactAO = 1.0;
  }

  vec2 sampleUv = clamp(hitPos / max(1.0, uWorldSize), 0.0, 1.0);
  vec4 mask = texture(uMaskTex, sampleUv);
  float bedSmooth = flatWater ? smoothBedAt(flatWaterPos) : smoothBedAt(hitPos);
  // Terrain yang tertutup penuh air di kedalaman minimum (dasar terdalam) tidak
  // perlu dirender: polygon air opak sudah menutupinya. Hanya dilewati saat air tampil.
  if (uHideDeepBed > 0.5 && flatWater && bedSmooth <= uMinTerrainZ + 0.05) discard;
  // Mask air (R) hanya untuk sungai/parit; danau TIDAK ditulis ke mask R.
  // Jadi air sungai boleh masuk sampai bawah tepi poligon danau — sambungan
  // sungai-danau tidak putus (poligon danau menimpa di atasnya).
  float nonLakeWater = mask.r;
  // Ryan: air danau TIDAK dirender di terrain shader lagi — digantikan poligon
  // air terpisah (water fill polygon, forge3D style) yang dirender setelah
  // terrain. LakeAmt dinolkan; nonLakeWater (sungai/parit bermask) tetap.
  float lakeAmt = 0.0;
  // Shader air terrain HANYA untuk sungai/parit: mask air yang berada di
  // area/tepi danau (field >= 0.40, di-gate sebelum masuk band shallow)
  // tidak dirender — itu wilayah water fill polygon. (Ryan: perbaikan permanen
  // dari rim cyan di pinggir cekungan yang dikeluhkan berulang.)
  float fieldV = texture(uWaterFieldTex, clamp(vWorldPos / max(1.0, uWorldSize), 0.0, 1.0)).r;
  // Gate sungai boleh memudar hanya SETELAH masuk area poligon danau (field
  // 0.46–0.54), supaya tidak ada celah antara ujung sungai dan tepi danau.
  float riverGate = 1.0 - smoothstep(0.48, 0.58, fieldV);
  float water = uWaterPaint > 0.5 ? nonLakeWater * riverGate : 0.0;
  float road = mask.g;
  float trench = mask.b;
  float grassVar = mask.a;

  // Rotated, domain-warped 3-octave FBM (can be toggled OFF in Settings for max FPS)
  float n1 = 0.5;
  float n2 = 0.5;
  float n3 = 0.5;
  float n4 = 0.5;
  vec2 voxPos = hitPos;
  float clod = 0.0;
  float fineGrain = 0.0;
  float detail = 0.5;
  float grassBlend = smoothstep(0.32, 0.68, grassVar);
  float pebble = 0.0;
  float tuft = 0.5;
  float subVoxHash = 0.5;

  if (uTerrainDetail > 0.5) {
    // THE fake-voxel noise path, used in BOTH modes: toggling Fake Voxel
    // changes only the terracing geometry, never the ground texture.
    float subVox = VOX_W * 0.5;
    vec2 subId = floor(hitPos / subVox);
    voxPos = (subId + 0.5) * subVox;
    subVoxHash = hash(subId);
    // Crisp micro-voxel FBM aligned to world-space sub-voxel grid
    float zoomFade = smoothstep(0.22, 0.58, uZoom);
    mat2 rot2 = mat2(0.80, -0.60, 0.60, 0.80);
    n1 = noise(voxPos * 0.06);
    n2 = noise((rot2 * voxPos) * 0.24);
    n3 = noise(voxPos * 0.55);
    n4 = mix(0.5, subVoxHash, zoomFade);
    clod = (n4 - 0.5) * 0.055;
    fineGrain = (n4 - 0.5) * 0.04;
    detail = n1 * 0.45 + n2 * 0.30 + n3 * 0.15 + n4 * 0.10;
    float grassRaw = grassVar * 0.58 + (n1 * 0.45 + n2 * 0.35 + n3 * 0.20) * 0.42;
    grassBlend = smoothstep(0.32, 0.58, grassRaw + (n4 - 0.5) * 0.12);
    pebble = step(0.88, n3 * 0.45 + subVoxHash * 0.55) * zoomFade;
    tuft = smoothstep(0.30, 0.70, n3 * 0.55 + n4 * 0.45);
  }

  // Ryan 19 Des: kontras variasi detail (dari tema, 0..2). Delta noise mikro
  // diskalakan di sekitar nilai tengahnya — 1.0 = tampilan standar lama.
  float dCon = clamp(uDetailContrast, 0.0, 2.0);
  detail = 0.5 + (detail - 0.5) * dCon;
  grassBlend = clamp(0.5 + (grassBlend - 0.5) * dCon, 0.0, 1.0);
  tuft = clamp(0.5 + (tuft - 0.5) * dCon, 0.0, 1.0);
  pebble *= clamp(dCon, 0.0, 1.5);
  clod *= dCon;
  fineGrain *= dCon;

  vec3 colSoilDry = uColSoilDry;
  vec3 colSoilRich = uColSoilRich;
  vec3 colGrass1 = uColGrass1;
  vec3 colGrass2 = uColGrass2;
  vec3 colRoad = uColRoad;
  vec3 colStone = uColStone;
  vec3 colCliff = uColCliff;
  vec3 colWaterShallow = uColWaterShallow;
  vec3 colWaterDeep = uColWaterDeep;

  // Blend guest theme terrain palettes smoothly around their respective fortresses
  float blendRad = max(12.0, uTownBlendRadius);
  float edgeNoise = (n1 - 0.5) * 56.0 + (n2 - 0.5) * 28.0;
  for (int i = 0; i < 4; i++) {
    if (i >= uTownCount) break;
    if (uTownPaletteActive[i] == 0) continue;
    vec4 tb = uTownBounds[i];
    float distBox = max(
      max(tb.x - hitPos.x, hitPos.x - tb.z),
      max(tb.y - hitPos.y, hitPos.y - tb.w)
    );
    float blendW = 1.0 - smoothstep(-8.0, blendRad, distBox + edgeNoise);
    if (blendW > 0.002) {
      colSoilDry = mix(colSoilDry, uTownSoilDry[i], blendW);
      colSoilRich = mix(colSoilRich, uTownSoilRich[i], blendW);
      colGrass1 = mix(colGrass1, uTownGrass1[i], blendW);
      colGrass2 = mix(colGrass2, uTownGrass2[i], blendW);
      colRoad = mix(colRoad, uTownRoad[i], blendW);
      colStone = mix(colStone, uTownStone[i], blendW);
      colCliff = mix(colCliff, uTownCliff[i], blendW);
      colWaterShallow = mix(colWaterShallow, uTownWaterShallow[i], blendW);
      colWaterDeep = mix(colWaterDeep, uTownWaterDeep[i], blendW);
    }
  }

  vec3 dryLoam = colSoilDry;
  vec3 richEarth = colSoilRich;
  vec3 grassOlive = colGrass1;
  vec3 grassLush = colGrass2;

  vec3 soil = mix(richEarth, dryLoam, smoothstep(0.25, 0.75, n1 * 0.55 + n3 * 0.45));
  soil += (n4 - 0.5) * 0.07 * dCon + clod;
  soil = mix(soil, soil * 0.84 + vec3(0.06, 0.05, 0.04), pebble * 0.45);

  vec3 meadow = mix(grassOlive, grassLush, tuft);
  meadow += (n4 - 0.5) * 0.06 * dCon + fineGrain * 0.85;

  vec3 ground = mix(soil, meadow, grassBlend) + fineGrain * (1.0 - grassBlend * 0.25);

  // Road & Stone Courtyard Paver spline blending across all generated Fortresses
  bool insideFortress = false;
  bool nearFortress = false;
  float moatZone = 0.0;
  for (int i = 0; i < 4; i++) {
    if (i >= uTownCount) break;
    vec4 tb = uTownBounds[i];
    if (hitPos.x > tb.x - 10.0 && hitPos.x < tb.z + 10.0 && hitPos.y > tb.y - 10.0 && hitPos.y < tb.w + 10.0) {
      insideFortress = true;
    }
    if (hitPos.x > tb.x - 64.0 && hitPos.x < tb.z + 64.0 && hitPos.y > tb.y - 64.0 && hitPos.y < tb.w + 64.0) {
      nearFortress = true;
    }
    float distBox = max(
      max(tb.x - hitPos.x, hitPos.x - tb.z),
      max(tb.y - hitPos.y, hitPos.y - tb.w)
    );
    moatZone = max(moatZone, 1.0 - smoothstep(48.0, 68.0, distBox));
  }
  vec3 dirtTrack = mix(colRoad * 1.10, colRoad * 0.88, n2 * 0.6 + n3 * 0.4);
  dirtTrack += (n4 - 0.5) * 0.08 + clod * 0.65;
  dirtTrack = mix(dirtTrack, dirtTrack * 0.84 + vec3(0.06, 0.05, 0.04), pebble * 0.45);

  vec2 tileId = floor(voxPos * 0.45);
  vec2 tileUv = fract(voxPos * 0.45);
  float seam = min(min(tileUv.x, 1.0 - tileUv.x), min(tileUv.y, 1.0 - tileUv.y));
  float mortar = 1.0 - smoothstep(0.03, 0.10, seam);
  float tileVar = uTerrainDetail > 0.5 ? (hash(tileId) - 0.5) * 0.12 : 0.0;
  vec3 stonePaver = mix(colStone * 1.08, colStone * 0.91, n2 * 0.5 + n3 * 0.5) + tileVar + fineGrain * 0.6;
  stonePaver = mix(stonePaver, stonePaver * 0.68, mortar * 0.55);
  vec3 roadColor = insideFortress ? stonePaver : dirtTrack;
  float roadDither = (uTerrainDetail > 0.5) ? (subVoxHash - 0.5) * 0.22 : 0.0;
  float roadMaskAmt = smoothstep(0.18, 0.52, road + roadDither);
  if (!insideFortress) {
    // Subtle twin-rut shading inside braided dirt tracks
    float centerRut = 1.0 - smoothstep(0.0, 0.16, abs(road - 0.68));
    roadColor *= (1.0 - centerRut * 0.10);
  }
  ground = mix(ground, roadColor, roadMaskAmt);
  if (insideFortress) {
    // Subtle warm packed stone courtyard tint inside town walls
    ground = mix(ground, stonePaver * 0.96, 0.24);
  }

  // Siege trench spline shading with dark timber lip
  vec3 trenchColor = vec3(0.30, 0.22, 0.14);
  ground = mix(ground, trenchColor, smoothstep(0.15, 0.65, trench));

  // Dense forest Canopy Ambient Occlusion (cool dappled moss shade under clustered trees)
  float canopy = texture(uCanopyTex, sampleUv).r;
  if (canopy > 0.01) {
    float shade = smoothstep(0.02, 0.92, canopy);
    vec3 forestFloor = ground * vec3(0.50, 0.60, 0.44);
    ground = mix(ground, forestFloor, shade * 0.72);
  }

  // Snow dusting on hills & high ground
  if (uSnowFactor > 0.01) {
    float snowMask = smoothstep(0.35, 0.85, detail + (hitZ * 0.02)) * uSnowFactor * (1.0 - smoothstep(0.2, 0.6, water));
    ground = mix(ground, vec3(0.84, 0.88, 0.92), snowMask * 0.72);
  }

  // Dynamic troop footprint & wheel-rut trails that gradually recover according to weather
  float rawTrail = texture(uTrailTex, sampleUv).r;
  float landTrail = smoothstep(0.03, 0.88, rawTrail) * (1.0 - smoothstep(0.24, 0.56, water));
  if (landTrail > 0.005) {
    float surfaceScale = insideFortress ? 0.34 : 1.0;
    float tAmt = landTrail * surfaceScale;
    float trackGrain = 0.84 + 0.32 * noise(voxPos * 0.45);
    vec3 clearTrack = vec3(0.41, 0.33, 0.22) * trackGrain;
    vec3 mudTrack = vec3(0.23, 0.18, 0.13) * trackGrain;
    vec3 snowTrack = vec3(0.38, 0.39, 0.40) * trackGrain;
    vec3 dustTrack = vec3(0.55, 0.45, 0.31) * trackGrain;

    vec3 trailColor = clearTrack;
    trailColor = mix(trailColor, dustTrack, uGaleFactor * 0.85);
    trailColor = mix(trailColor, mudTrack, uRainFactor * 0.92);
    trailColor = mix(trailColor, snowTrack, uSnowFactor * 0.88);
    float trailOpacity = mix(0.62, 0.78, max(uRainFactor, uSnowFactor));
    ground = mix(ground, trailColor, clamp(tAmt * trailOpacity, 0.0, 0.82));
  }

  // Fake-voxel terrace edges keep the same surface albedo as top voxels; beveled normals + soft AA prevent harsh black steps
  if (uVoxelTerrain > 0.5 && hitFace > 0) {
    float isCliff = smoothstep(2.0 * VOX_H, 3.2 * VOX_H, stepDrop);
    if (isCliff > 0.01) {
      float strata = uTerrainDetail > 0.5 ? hash(vec2(floor(hitPos.x / VOX_W) + floor(hitPos.y / VOX_W), floor(hitZ / VOX_H))) : 0.5;
      vec3 cliffStone = mix(colCliff * 1.10, colCliff * 0.88, strata);
      ground = mix(ground, cliffStone, isCliff * 0.50);
    }
    float baseShadow = 1.0 - smoothstep(0.55, 0.98, fract(riserFrac));
    ground *= mix(0.94, 1.0, baseShadow);
  } else if (uVoxelTerrain > 0.5) {
    ground *= topContactAO;
  }

  // Water spline: natural river banks outside, crisp stone-lined moat embankment near fortresses
  // Wherever a road crosses water/moat, blend into a shallow water ford mixing road + water colors!
  float fordMask = smoothstep(0.14, 0.56, road);
  // Pita pasir putih tipis di tepi danau (tinggi terrain sedikit di atas muka air),
  // blend halus ke terrain dan air.
  float sandBand = (1.0 - smoothstep(uWaterLevel + 0.15, uWaterLevel + 1.9, hitZ)) * (1.0 - smoothstep(0.25, 0.70, water));
  // Ryan: bankColor diderahkan & kekuatan mix dibatasi 0.6 — dulu pasir basis
  // 0.88/0.84/0.72 dengan mix 1.0 membuat ring tampak "tidak kena lighting"
  // (jauh lebih terang dari terrain sekitarnya).
  vec3 bankColor = nearFortress
    ? colStone * 0.94
    : mix(colSoilDry * 0.82, vec3(0.66, 0.61, 0.49), 0.45);
  // DEBUG: ring pasir dinonaktifkan sementara — tinggal hapus komentar baris
  // di bawah untuk menyalakannya kembali.
  // ground = mix(ground, bankColor, sandBand * 0.6 * (1.0 - fordMask * 0.75));

  float waterReflect = 0.0;
  if (water > 0.02) {
    // Fortress moat (moatZone): calm, still, darker deep water; open river: flowing current & bright shallow edge
    float flowSpd = mix(1.0, 0.08, moatZone);
    float rFine1 = noise(voxPos * 0.85 + vec2(uTime * 0.55 * flowSpd, -uTime * 0.38 * flowSpd));
    float rFine2 = noise(voxPos * 1.45 - vec2(uTime * 0.45 * flowSpd, uTime * 0.62 * flowSpd));
    float ripple = (rFine1 * 0.6 + rFine2 * 0.4) - 0.5;
    float glint = smoothstep(0.22, 0.34, ripple) * (1.0 - moatZone);

    vec3 riverDeep = colWaterDeep;
    vec3 riverShallow = colWaterShallow;
    vec3 moatDeep = mix(colWaterDeep, vec3(0.13, 0.26, 0.33), 0.35);
    vec3 moatShallow = mix(colWaterShallow, colWaterDeep * 1.25, 0.45);

    vec3 deepWater = mix(riverDeep, moatDeep, moatZone);
    vec3 shallowWater = mix(riverShallow, moatShallow, moatZone);
    // Gradasi kedalaman: makin ke tengah danau (makin dalam) makin gelap.
    // Dihitung dari tinggi dasar halus karena permukaan air datar.
    float wDepth = clamp((uWaterLevel - bedSmooth) / max(1.0, uWaterDepthMax), 0.0, 1.0);
    float depthMix = smoothstep(0.04, 0.94, wDepth);
    vec3 waterCol = mix(shallowWater, deepWater, max(depthMix, smoothstep(0.24, 0.92, water) * 0.35));
    waterCol *= mix(1.0, 0.70, depthMix);
    // Subtle bright edge highlight / foam along shallow river bank (fades smoothly around moat)
    float edgeFoam = smoothstep(0.12, 0.30, water) * (1.0 - smoothstep(0.34, 0.56, water)) * smoothstep(0.42, 0.72, rFine1) * (1.0 - moatZone);
    waterCol += vec3(0.18, 0.24, 0.26) * edgeFoam;
    waterCol += vec3(0.09, 0.14, 0.17) * ripple * mix(1.0, 0.35, moatZone) + vec3(0.16, 0.21, 0.24) * glint;

    // Shallow crossing ford: wet road gravel/stone mixed smoothly with translucent turquoise water & fine ripples
    vec3 wetRoad = mix(roadColor * 0.82, vec3(0.54, 0.57, 0.49), 0.28);
    vec3 fordCol = mix(wetRoad, shallowWater + vec3(0.04, 0.08, 0.08), 0.44);
    fordCol += vec3(0.08, 0.10, 0.10) * abs(ripple) * (0.5 + 0.5 * n2);

    vec3 finalWater = mix(waterCol, fordCol, fordMask);
    // Transparansi bertingkat: makin tipis di tepi supaya menyatu dengan pasir/terrain.
    float waterAlpha = smoothstep(0.05, 0.55, water) * mix(1.0, 0.82, fordMask);
    waterReflect = waterAlpha * (1.0 - fordMask * 0.85);
    ground = mix(ground, finalWater, waterAlpha);
  }

  // Flat studio mode: 1 = off-white (Fortress Editor), 2 = warm gray-brown (Balance Lab)
  if (uWhiteStudio > 0.5) {
    bool brownGray = uWhiteStudio > 1.5;
    vec3 stCol = brownGray ? vec3(0.40, 0.36, 0.31) : vec3(0.955, 0.96, 0.968);
    if (insideFortress) stCol = brownGray ? vec3(0.44, 0.40, 0.35) : vec3(0.915, 0.93, 0.955);
    vec2 gUv = abs(fract(hitPos / 32.0 - 0.5) - 0.5) * 32.0;
    float gLine = 1.0 - smoothstep(0.45, 0.95, min(gUv.x, gUv.y));
    stCol = mix(stCol, brownGray ? vec3(0.31, 0.28, 0.24) : vec3(0.82, 0.85, 0.90), gLine * 0.55);
    if (uTownCount > 0) {
      vec4 tb = uTownBounds[0];
      float edgeDist = abs(max(max(tb.x - hitPos.x, hitPos.x - tb.z), max(tb.y - hitPos.y, hitPos.y - tb.w)));
      float ringBorder = 1.0 - smoothstep(1.2, 2.4, edgeDist);
      stCol = mix(stCol, vec3(0.32, 0.54, 0.84), ringBorder * 0.65);
    }
    if (water > 0.20) {
      float flowSpd = 0.25;
      float rFine = noise(voxPos * 0.85 + vec2(uTime * 0.5 * flowSpd, -uTime * 0.3 * flowSpd));
      vec3 moatCol = mix(vec3(0.32, 0.72, 0.84), vec3(0.18, 0.48, 0.66), smoothstep(0.24, 0.85, water));
      moatCol += vec3(0.06, 0.08, 0.09) * (rFine - 0.5);
      stCol = mix(stCol, moatCol, smoothstep(0.20, 0.42, water));
    }
    vec3 stShadowLight = texture(uShadowLightTex, gl_FragCoord.xy / max(vec2(1.0), uFragViewport)).rgb;
    stCol *= stShadowLight;
    outColor = vec4(stCol, 1.0);
    return;
  }

  // Shader rumput: garis-garis vertikal pendek (bilah rumput) di area hijau.
  // Layar isometrik: garis vertikal = kolom layar tetap (x - y konstan).
  // Tiap bilah gelap di pangkal (bawah layar), terang di ujung (atas).
  // Angin: ujung bilah condong kiri/kanan mengikuti gelombang (pakai uTime).
  if (uGrassShader > 0.5) {
    float grassAmt = clamp(
      grassBlend * (1.0 - roadMaskAmt) * (1.0 - smoothstep(0.02, 0.25, water)) *
      (1.0 - smoothstep(0.12, 0.45, trench)) * (1.0 - smoothstep(0.10, 0.50, fordMask)) *
      (1.0 - (insideFortress ? 0.85 : 0.0)),
      0.0, 1.0);
    if (grassAmt > 0.01) {
      float gu = (hitPos.x - hitPos.y) * 1.12;
      float gv = (hitPos.x + hitPos.y) * 0.56 - hitZ * 1.25;
      float lineMask = 0.0;
      float tone = 0.5;
      for (int layer = 0; layer < 2; layer++) {
        float fl = float(layer);
        float cw = layer == 0 ? 2.3 : 3.6;
        float cell = floor(gu / cw);
        float jitter = hash(vec2(cell, 11.3 + fl * 7.1));
        float cx = (cell + 0.25 + 0.5 * jitter) * cw;
        float halfW = 0.15 + 0.11 * hash(vec2(cell, 4.7 + fl * 3.3)); // lebar bilah = 1/2 lebar awal
        float dashH = (layer == 0 ? 4.6 : 6.4) + (layer == 0 ? 3.4 : 4.4) * hash(vec2(cell, 23.9 + fl * 5.1));
        float phase = hash(vec2(cell, 31.7 + fl * 9.3));
        float q = fract(gv / dashH + phase);
        float root = 0.42;
        if (q > root) {
          // t: 0 = pangkal bilah (bawah layar, gelap), 1 = ujung (atas, terang)
          float t = 1.0 - (q - root) / (1.0 - root);
          // Angin: gelombang pelan + embusan cepat; ujung bilah paling banyak bergoyang.
          float wind = sin(uTime * 1.9 + cell * 0.42 + phase * 6.2832 + gv * 0.04) * 0.7
                     + sin(uTime * 3.6 + cell * 1.27 + phase * 3.1) * 0.3;
          float sway = wind * (1.0 + 1.4 * hash(vec2(cell, 3.7 + fl * 2.9))) * t * t;
          float dl = abs(gu - (cx + sway));
          float ln = 1.0 - smoothstep(halfW * 0.55, halfW, dl);
          if (ln > 0.001) {
            lineMask = max(lineMask, ln * (0.55 + 0.45 * t));
            tone = max(tone, t);
          }
        }
      }
      if (lineMask > 0.001) {
        vec3 bladeCol = mix(ground * 0.40, ground * 1.32 + vec3(0.06, 0.09, 0.02), tone);
        ground = mix(ground, bladeCol, clamp(lineMask * grassAmt * 0.95, 0.0, 0.95));
      }
    }
  }

  // Wet rain darkening
  if (uRainFactor > 0.01) {
    ground *= (1.0 - uRainFactor * 0.14);
  }

  // 2.5D Directional sun/moon lighting — SAME path for both modes (Fake Voxel
  // only changes geometry, so lighting/texture stay identical). In smooth mode
  // the raymarch misses and hitNormal falls back to the interpolated vNormal.
  vec3 surfNormal;
  float zoomAA = smoothstep(0.35, 0.85, uZoom);
  float edgeSlopeAA = 1.0 - smoothstep(0.35, 1.15, fwidth(hitZ) / max(0.01, VOX_H));
  vec3 softVoxelN = normalize(mix(normalize(vNormal), hitNormal, zoomAA * mix(0.42, 1.0, edgeSlopeAA)));
  surfNormal = mix(softVoxelN, vec3(0.0, 0.0, 1.0), smoothstep(0.22, 0.45, water));
  float rawDot = dot(surfNormal, normalize(uSunDir));
  // Subtle wrap diffuse on voxel terrace faces so shadow-facing risers stay warm and readable instead of black stripes
  float diff = clamp((rawDot + 0.28) / 1.28, 0.0, 1.0);
  vec3 lit = ground * (uAmbientColor + uSunColor * diff * 0.82);

  // Warm flickering torch point lights at Dusk/Night (tight, grounded radius + clamped sum so terrain never glows)
  if (uNightFactor > 0.05) {
    float flicker = 0.94 + 0.06 * sin(uTime * 11.0 + hitPos.x * 0.1);
    float torchSum = 0.0;
    for (int i = 0; i < 16; i++) {
      if (i >= uTorchCount) break;
      float d = distance(hitPos, uTorches[i]);
      float atten = max(0.0, 1.0 - d / 44.0);
      torchSum += atten * atten * atten;
    }
    torchSum = min(0.85, torchSum);
    lit += ground * vec3(1.0, 0.54, 0.24) * torchSum * uNightFactor * 0.62 * flicker;
  }

  // Volumetric drifting fog wash
  if (uFogFactor > 0.01) {
    float fogNoise = noise(hitPos * 0.014 + vec2(uTime * 0.12, uTime * 0.06));
    float fogAmt = smoothstep(0.25, 0.85, fogNoise) * uFogFactor * 0.55;
    vec3 fogColor = mix(vec3(0.76, 0.79, 0.77), vec3(0.16, 0.20, 0.28), uNightFactor);
    lit = mix(lit, fogColor, fogAmt);
  }

  // Multiply terrain lighting by the pre-rendered gl.MIN Light Buffer (prevents double-darkening overlapping shadows)
  vec3 shadowLight = texture(uShadowLightTex, gl_FragCoord.xy / max(vec2(1.0), uFragViewport)).rgb;
  lit *= shadowLight;

  // Scouting Fog of War: unscouted (0.0) is dark, previously scouted (0.55) is softly dimmed, active vision (1.0) is bright
  float explore = texture(uFogExploreTex, sampleUv).r;
  float visBright = mix(0.22, 0.72, smoothstep(0.05, 0.50, explore));
  visBright = mix(visBright, 1.0, smoothstep(0.60, 0.95, explore));
  lit *= visBright;

  // Debug FIELD danau: hijau = field tinggi (dalam basin), gelap = rendah
  // (luar danau). Dipakai utk menyetel threshold gate shader air sungai.
  if (uHeightDebug > 1.5) {
    float fv = texture(uWaterFieldTex, clamp(vWorldPos / max(1.0, uWorldSize), 0.0, 1.0)).r;
    outColor = vec4(0.05, fv, 0.05, 1.0);
    return;
  }
  // Debug ketinggian BINARY: hitZ = muka air (toleransi 0.02) -> BIRU,
  // selain itu -> MERAH. Tanpa gradasi — memperlihatkan bentuk mesh yang
  // tepat berada di ketinggian air.
  if (uHeightDebug > 0.5) {
    float isWaterLevel = 1.0 - step(0.02, abs(hitZ - uWaterLevel));
    outColor = mix(vec4(1.0, 0.0, 0.0, 1.0), vec4(0.0, 0.35, 1.0, 1.0), isWaterLevel);
    return;
  }
  // Debug lighting murni: grayscale dari istilah cahaya SAJA (ambient + sun
  // diffuse + shadow buffer + fog-of-war), tanpa albedo warna terrain/air —
  // untuk memeriksa perubahan lighting mendadak di perbatasan flat/naik.
  if (uLightDebug > 0.5) {
    vec3 lightOnly = (uAmbientColor + uSunColor * diff * 0.82) * shadowLight * visBright;
    float l = clamp((lightOnly.r + lightOnly.g + lightOnly.b) / 3.0 * 0.6, 0.0, 1.0);
    outColor = vec4(vec3(l), 1.0);
    return;
  }
  outColor = vec4(lit, 1.0 - clamp(waterReflect, 0.0, 0.9) * 0.85);

  // Debug wireframe (prosedural FS): mesh = grid per-cell + diagonal. Tipis
  // (smoothstep 0.25..0.6) supaya tidak menelan permukaan.
  if (uWireframe > 0.5) {
    float cellSz = uWorldSize / max(1.0, uHeightSize - 1.0);
    vec2 c = fract(hitPos / cellSz);
    vec2 w = fwidth(c) + vec2(1e-4);
    float dGrid = min(min(c.x, 1.0 - c.x) / w.x, min(c.y, 1.0 - c.y) / w.y);
    float dDiag = abs(c.x + c.y - 1.0) / max(1e-4, w.x + w.y);
    float line = 1.0 - smoothstep(0.25, 0.6, min(dGrid, dDiag));
    outColor = vec4(mix(outColor.rgb, vec3(1.0, 0.15, 0.1), line * 0.75), 1.0);
  }
}
`;

// Water fill polygon (gaya forge3D): poligon air mulus hasil trace kontur di
// CPU, dirender setelah terrain dengan warna transparan.
const WATER_FILL_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aWorldPos;
uniform vec2 uCam;
uniform vec2 uViewport;
uniform float uZoom;
uniform float uDepthMax;
uniform float uSurfaceZ;
out vec2 vWorldPos;
void main() {
  vWorldPos = aWorldPos;
  float isoX = ((aWorldPos.x - aWorldPos.y) * 1.12 - uCam.x) * uZoom;
  float isoY = ((aWorldPos.x + aWorldPos.y) * 0.56 - uSurfaceZ * 1.25 - uCam.y) * uZoom;
  float depthWorld = (aWorldPos.x + aWorldPos.y) * 0.56 + uSurfaceZ * 0.45 - 1.2;
  float ndcX = (isoX / uViewport.x) * 2.0 - 1.0;
  float ndcZ = 1.0 - 2.0 * clamp(depthWorld / max(1.0, uDepthMax), 0.001, 0.999);
  gl_Position = vec4(ndcX, 1.0 - (isoY / uViewport.y) * 2.0, ndcZ, 1.0);
}
`;

const WATER_FILL_FS = `#version 300 es
precision highp float;
in vec2 vWorldPos;
uniform vec4 uColor;
uniform vec3 uLightTint; // lighting tema (ambient + sun*diff)
uniform float uTime;
uniform vec3 uColShallow;
uniform vec3 uColDeep;
uniform sampler2D uFieldTex;
uniform sampler2D uMaskTex;
uniform sampler2D uShadowLightTex;
uniform sampler2D uFogExploreTex;
uniform vec2 uFragViewport;
uniform float uWorldSize;
out vec4 outColor;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y + p3.z) * p3.z);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y);
}

void main() {
  // Field air (blur sub): 0.5 = garis pantai, 1 = dalam basin.
  vec2 uv = clamp(vWorldPos / max(1.0, uWorldSize), 0.0, 1.0);
  float v = texture(uFieldTex, uv).r;

  // Gradasi kedalaman nyata: tepi shallow -> tengah deep.
  // Rentang campuran deep dibatasi 0.35..0.45 (sungai di tengah = 0.35)
  // supaya danau hanya sedikit lebih gelap dari sungai, tidak kontras.
  float depthT = smoothstep(0.5, 1.0, v);
  vec3 col = mix(uColShallow, uColDeep, mix(0.35, 0.45, depthT));

  // Riak berjalan + kilau — formula sama dengan shader sungai (animasi seragam).
  float r1 = noise(vWorldPos * 0.85 + vec2(uTime * 0.55, -uTime * 0.38));
  float r2 = noise(vWorldPos * 1.45 - vec2(uTime * 0.45, uTime * 0.62));
  float ripple = (r1 * 0.6 + r2 * 0.4) - 0.5;
  float glint = smoothstep(0.22, 0.34, ripple);
  col += vec3(0.09, 0.14, 0.17) * ripple + vec3(0.16, 0.21, 0.24) * glint;

  // Foam tepi: band tipis mengikuti kontur (dekat v=0.5) + gelombang berjalan.
  // Bila ada mask air (R = sungai/parit), foam dimatikan supaya menyatu dengan sungai.
  float riverMask = texture(uMaskTex, uv).r;
  float foamGate = 1.0 - smoothstep(0.05, 0.25, riverMask);
  float shoreBand = smoothstep(0.5, 0.60, v) * (1.0 - smoothstep(0.62, 0.80, v));
  float shoreWave = sin(vWorldPos.x * 0.14 + vWorldPos.y * 0.11 - uTime * 3.4) * 0.5 + 0.5;
  float foam = shoreBand * (0.4 + 0.6 * shoreWave) * foamGate;
  col += vec3(0.30, 0.42, 0.46) * foam;

  col *= uLightTint;
  // Bayangan pohon/bangunan dari Light Buffer (koordinat FBO yang sama dengan terrain).
  vec3 shadowLight = texture(uShadowLightTex, gl_FragCoord.xy / max(vec2(1.0), uFragViewport)).rgb;
  col *= shadowLight;
  // Fog of War: area belum di-scout gelap, sudah di-scout redup, visi aktif terang.
  float explore = texture(uFogExploreTex, uv).r;
  float visBright = mix(0.22, 0.72, smoothstep(0.05, 0.50, explore));
  visBright = mix(visBright, 1.0, smoothstep(0.60, 0.95, explore));
  col *= visBright;
  // Alpha memudar tipis di tepi luar poligon (area ekspansi, v < 0.5).
  float alpha = uColor.a * smoothstep(0.46, 0.54, v);
  outColor = vec4(col, alpha);
}
`;

// Dinding samping diorama peta (tepi +X dan +Y yang menghadap kamera): penutup laut
// turun ke dasar + lempeng tanah/batu. Area air memakai warna air tapi lebih gelap
// dan makin gelap ke bawah (balok dinding).
const SKIRT_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aWorldPos;
layout(location = 1) in float aZ;
layout(location = 2) in float aBed;
layout(location = 3) in float aEdge;
uniform vec2 uCam;
uniform vec2 uViewport;
uniform float uZoom;
uniform float uDepthMax;
out vec2 vWorldPos;
out float vZ;
out float vBed;
out float vEdge;
void main() {
  vWorldPos = aWorldPos;
  vZ = aZ;
  vBed = aBed;
  vEdge = aEdge;
  float isoX = ((aWorldPos.x - aWorldPos.y) * 1.12 - uCam.x) * uZoom;
  float isoY = ((aWorldPos.x + aWorldPos.y) * 0.56 - aZ * 1.25 - uCam.y) * uZoom;
  float depthWorld = (aWorldPos.x + aWorldPos.y) * 0.56 + aZ * 0.45 - 1.2;
  float ndcX = (isoX / uViewport.x) * 2.0 - 1.0;
  float ndcY = 1.0 - (isoY / uViewport.y) * 2.0;
  float ndcZ = 1.0 - 2.0 * clamp(depthWorld / max(1.0, uDepthMax), 0.001, 0.999);
  gl_Position = vec4(ndcX, ndcY, ndcZ, 1.0);
}
`;
const SKIRT_FS = `#version 300 es
precision highp float;
in vec2 vWorldPos;
in float vZ;
in float vBed;
in float vEdge;
uniform float uWaterLevel;
uniform float uBaseZ;
uniform float uTime;
uniform vec3 uWaterTint;
uniform vec3 uColWaterShallow;
uniform vec3 uColWaterDeep;
uniform vec3 uColSoilDry;
uniform vec3 uColSoilRich;
uniform vec3 uColGrass1;
uniform vec3 uColGrass2;
uniform vec3 uColCliff;
uniform vec3 uTintX;
uniform vec3 uTintY;
out vec4 outColor;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y);
}

void main() {
  float z = vZ;
  float bed = vBed;
  float along = vEdge < 0.5 ? vWorldPos.y : vWorldPos.x;
  vec3 tint = vEdge < 0.5 ? uTintX : uTintY;
  vec3 col;
  if (bed < uWaterLevel - 0.02) {
    // Tepi peta di area air: warna sama dengan polygon air, tapi sisi baloknya lebih gelap.
    float depthT = smoothstep(0.5, 1.0, 1.0);
    col = mix(uColWaterShallow, uColWaterDeep, mix(0.35, 0.45, depthT));
    float r1 = noise(vec2(along * 0.85 + uTime * 0.55, z * 0.85 - uTime * 0.38));
    float r2 = noise(vec2(along * 1.45 - uTime * 0.45, z * 1.45 + uTime * 0.62));
    float ripple = (r1 * 0.6 + r2 * 0.4) - 0.5;
    float glint = smoothstep(0.22, 0.34, ripple);
    col += vec3(0.09, 0.14, 0.17) * ripple + vec3(0.16, 0.21, 0.24) * glint;
    col *= uWaterTint;
    col *= mix(vec3(1.0), tint / max(uWaterTint, vec3(0.001)), 0.85);
    // Shading dinding: lebih gelap dari permukaan air dan makin gelap ke bawah.
    float dep = clamp((uWaterLevel - z) / max(1.0, uWaterLevel - uBaseZ), 0.0, 1.0);
    col *= mix(0.82, 0.46, smoothstep(0.0, 1.0, dep));
  } else {
    // Tepi daratan: lempeng tanah lalu batu dari permukaan terrain turun ke alas.
    float top = bed;
    float t = clamp((top - z) / max(1.0, top - uBaseZ), 0.0, 1.0);
    float rowH = 5.0;
    vec2 bid = vec2(floor(along / 15.0), floor(z / rowH));
    float bvar = hash(bid);
    float seamZ = fract(z / rowH);
    float seam = 1.0 - smoothstep(0.0, 0.10, min(seamZ, 1.0 - seamZ));
    vec3 soil = mix(uColSoilRich, uColSoilDry, 0.30 + 0.35 * bvar);
    vec3 rock = mix(uColCliff * 0.66, vec3(0.25, 0.28, 0.33), 0.62);
    rock *= 0.85 + 0.30 * bvar;
    float rockT = smoothstep(0.20, 0.36, t + (hash(vec2(floor(along / 22.0), 7.0)) - 0.5) * 0.12);
    col = mix(soil, rock, rockT);
    col *= mix(1.0, 0.52, t);
    col *= 1.0 - seam * 0.16;
    // bibir rumput di sisi daratan
    float lip = 1.0 - smoothstep(0.0, 1.6, max(0.0, bed - z));
    col = mix(col, mix(uColGrass1, uColGrass2, bvar) * 0.84, lip * 0.9);
    col *= tint;
  }
  outColor = vec4(col, 1.0);
}
`;

const SPRITE_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aCorner; // 0..1 quad
layout(location = 1) in vec4 aPosSize; // x, y, w, h (screen-space iso minus cam)
layout(location = 2) in vec4 aUvRect;  // u0, v0, u1, v1
layout(location = 3) in vec4 aTint;    // r, g, b, a
layout(location = 4) in float aEmissive;
layout(location = 5) in float aBaseDepth;
layout(location = 6) in float aXray;
layout(location = 7) in vec3 aUnitShadow; // footScreenX, footScreenY, unitMinCasterH (<0 = do not receive, >1.5 = shadow quad of a mobile/unit caster)

uniform vec2 uViewport;
uniform float uDepthMax;
uniform highp int uPassMode;
uniform sampler2D uUnitShadowTex;

out vec2 vUv;
out vec4 vTint;
out float vEmissive;
out float vBaseDepth;
out float vXray;
out vec3 vFootShadowLight;
out float vUnitCaster;

void main() {
  // Early vertex-stage culling: reject non-matching instances before rasterizer runs!
  // Ryan 24 Des: pass 3 (x-ray silhouette) menerima alpha < 0.98 supaya prajurit
  // yang masih keluar gedung tampak sebagai siluet transparan bergradasi.
  if (
    (uPassMode == 1 && (aXray < -0.5 || aTint.a < 0.98)) ||
    (uPassMode == 2 && aTint.a < 0.98) ||
    (uPassMode == 3 && (aXray < 0.5 || aTint.a < 0.05)) ||
    (uPassMode == 4 && aTint.a >= 0.98) ||
    (uPassMode == 5 && (aXray >= -0.5 || aTint.a < 0.98)) ||
    (uPassMode == 6 && (aXray < -0.5 || aTint.a < 0.98))
  ) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  vec2 pxPos = aPosSize.xy + aCorner * aPosSize.zw;
  float ndcX = (pxPos.x / uViewport.x) * 2.0 - 1.0;
  float ndcY = 1.0 - (pxPos.y / uViewport.y) * 2.0;
  float ndcZ = uPassMode == 6
    ? 0.9995
    : 1.0 - 2.0 * clamp(aBaseDepth / max(1.0, uDepthMax), 0.001, 0.999);
  gl_Position = vec4(ndcX, ndcY, ndcZ, 1.0);

  vUv = mix(aUvRect.xy, aUvRect.zw, aCorner);
  vTint = aTint;
  vEmissive = aEmissive;
  vBaseDepth = aBaseDepth;
  vXray = aXray;

  vec3 footLight = vec3(1.0);
  // z > 1.5 menandai quad gshadow caster bergerak (unit/siege/scatter kecil) —
  // bukan penerima, jadi jangan sampling unitShadowTex untuk quad itu.
  if (aUnitShadow.z >= 0.0 && aUnitShadow.z <= 1.5 && uPassMode != 3 && uPassMode != 5) {
    vec2 footUv = clamp(
      vec2(aUnitShadow.x / max(1.0, uViewport.x), 1.0 - aUnitShadow.y / max(1.0, uViewport.y)),
      vec2(0.001),
      vec2(0.999)
    );
    vec4 us = textureLod(uUnitShadowTex, footUv, 0.0);
    float maxCasterH = 1.0 - us.a;
    float inTallShadow = smoothstep(aUnitShadow.z - 0.015, aUnitShadow.z + 0.015, maxCasterH);
    footLight = mix(vec3(1.0), us.rgb, inTallShadow);
  }
  vFootShadowLight = footLight;
  vUnitCaster = uPassMode == 0 && aUnitShadow.z > 1.5 ? 1.0 : 0.0;
}
`;

// Painter-order sprite shader. Modes: 0 = legacy color, 1 = opaque depth/alpha tag pass,
// 2 = ground shadow, 3 = xray silhouette, 4 = fading/alpha sprite, 5 = floor, 6 = AA edge.
const SPRITE_FLAT_FS = `#version 300 es
precision highp float;

in vec2 vUv;
in vec4 vTint;
in float vEmissive;
in float vBaseDepth;
in float vXray;
in vec3 vFootShadowLight;

uniform sampler2D uAtlasTex;
uniform vec3 uSpriteLight;
uniform highp int uPassMode;
uniform float uHasSepShadows;

out vec4 outColor;

void main() {
  vec4 tex = texture(uAtlasTex, vUv);
  if (tex.a < 0.01) discard;

  if (uPassMode == 1) {
    if (vXray < -0.5 || tex.a < 0.90 || vTint.a < 0.98) discard;
  } else if (uPassMode == 2) {
    if (vTint.a < 0.98 || (tex.a >= 0.90 && vXray >= -0.5)) discard;
  } else if (uPassMode == 5) {
    if (vTint.a < 0.98 || vXray >= -0.5) discard;
  } else if (uPassMode == 3) {
    if (vXray < 0.5 || tex.a < 0.85 || vTint.a < 0.05) discard;
    vec3 silCol = mix(vTint.rgb, vec3(0.95, 0.95, 1.0), 0.25);
    outColor = vec4(silCol, 0.42 * vTint.a);
    return;
  } else if (uPassMode == 4) {
    if (vTint.a >= 0.98) discard;
  } else if (uPassMode == 6) {
    // Early-Z friendly AA silhouette edges
    float minA = uHasSepShadows > 0.5 ? 0.02 : 0.50;
    if (vXray < -0.5 || vTint.a < 0.98 || tex.a < minA || tex.a >= 0.90) discard;
  }

  vec3 texRgb = clamp(tex.rgb / max(tex.a, 0.004), 0.0, 1.0);
  vec3 lit = mix(texRgb * uSpriteLight * vFootShadowLight, texRgb * 1.25, vEmissive);
  outColor = vec4(lit * vTint.rgb, uPassMode == 1 ? 0.94 : tex.a * vTint.a);
}
`;

// Light Buffer shadow shader: outputs multiplicative light factor for gl.blendEquation(gl.MIN)
// oLight writes full terrain lighting; oUnitShadow filters out short unit/self casters using atlas G/B height channels.
const SHADOW_FS = `#version 300 es
precision highp float;

in vec2 vUv;
in vec4 vTint;
in float vEmissive;
in float vBaseDepth;
in float vXray;
in vec3 vFootShadowLight;
in float vUnitCaster;

uniform sampler2D uAtlasTex;
uniform highp int uPassMode; // 0 = separated gshadow_* sprite, 2 = legacy embedded shadow pixels
uniform float uShadowStrength;
uniform vec3 uShadowColor;
uniform float uShadowDataV2;

layout(location = 0) out vec4 oLight;
layout(location = 1) out vec4 oUnitShadow;

void main() {
  vec4 tex = texture(uAtlasTex, vUv);
  if (uShadowDataV2 > 0.5 && uPassMode == 0) {
    float cov = clamp(tex.a, 0.0, 1.0);
    if (cov < 0.02) discard;
    float shadowAmt = clamp(tex.r * vTint.a * uShadowStrength, 0.0, 1.0);
    vec3 lightMul = mix(vec3(1.0), uShadowColor, shadowAmt);
    oLight = vec4(lightMul, 1.0);
    float invCov = 1.0 / max(cov, 0.05);
    float casterTopH = clamp(tex.g * invCov, 0.0, 1.0);
    float rayHitH = clamp(tex.b * invCov, 0.0, 1.0);
    float effHeight = max(casterTopH, rayHitH);
    // Ignore short casters (< 29 voxels, i.e. soldiers/cavalry/small rocks) so units never self-shadow.
    // Ryan 19 Des: caster bergerak (pasukan/siege/warga/props kecil, vUnitCaster) juga tidak
    // pernah menggelapkan sprite — bayangan trebuchet yang tinggi pernah menggelapkan
    // badannya sendiri tiap ganti frame/angle sehingga gambar tampak berkedip.
    // Tanah (oLight) tetap digelapkan supaya bayangan di tanah tetap terlihat.
    if (vUnitCaster > 0.5 || effHeight < 0.1137) {
      oUnitShadow = vec4(1.0);
    } else {
      oUnitShadow = vec4(lightMul, 1.0 - effHeight);
    }
  } else {
    if (tex.a < 0.01) discard;
    if (uPassMode == 2 && (vTint.a < 0.98 || tex.a >= 0.90 || vXray < -0.5)) discard;
    float shadowAmt = clamp(tex.a * vTint.a * uShadowStrength, 0.0, 1.0);
    vec3 lightMul = mix(vec3(1.0), uShadowColor, shadowAmt);
    oLight = vec4(lightMul, 1.0);
    oUnitShadow = vec4(1.0);
  }
}
`;

const PARTICLE_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aRect; // x, y, w, h
layout(location = 2) in vec4 aColor;

uniform vec2 uViewport;
uniform float uCamY;
uniform float uZoom;
uniform float uDepthMax;

out vec4 vColor;
out float vApproxDepth;
out float vIsSoft;
out float vIsCircle;
out vec2 vLocalUv;

void main() {
  vec2 absSize = abs(aRect.zw);
  vec2 pxPos = aRect.xy + aCorner * absSize;
  float ndcX = (pxPos.x / uViewport.x) * 2.0 - 1.0;
  float ndcY = 1.0 - (pxPos.y / uViewport.y) * 2.0;
  gl_Position = vec4(ndcX, ndcY, 0.0, 1.0);
  vColor = aColor;
  vLocalUv = aCorner;
  vIsCircle = aRect.z < 0.0 ? 1.0 : 0.0;
  float approxWorld = uCamY + pxPos.y / max(0.25, uZoom);
  vApproxDepth = 1.0 - clamp(approxWorld / max(1.0, uDepthMax), 0.001, 0.999);
  vIsSoft = (absSize.x >= 3.0 && absSize.y >= 3.0) ? 1.0 : 0.0;
}
`;

const PARTICLE_FS = `#version 300 es
precision highp float;
in vec4 vColor;
in float vApproxDepth;
in float vIsSoft;
in float vIsCircle;
in vec2 vLocalUv;

uniform sampler2D uDepthTex;
uniform vec2 uViewport;
uniform float uSoftParticles;

out vec4 outColor;

void main() {
  float a = vColor.a;
  if (vIsCircle > 0.5) {
    float d = length(vLocalUv - vec2(0.5)) * 2.0;
    float mask = 1.0 - smoothstep(0.76, 1.0, d);
    if (mask <= 0.01) discard;
    a *= mask;
  }
  if (uSoftParticles > 0.5 && vIsSoft > 0.5) {
    float sceneD = texture(uDepthTex, gl_FragCoord.xy / uViewport).r;
    float diff = abs(sceneD - vApproxDepth);
    a *= smoothstep(0.0, 0.0028, diff);
  }
  outColor = vec4(vColor.rgb, a);
}
`;

const POST_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
out vec2 vUv;
void main() {
  vUv = aCorner;
  gl_Position = vec4(aCorner * 2.0 - 1.0, 0.0, 1.0);
}
`;

const BLIT_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
out vec4 outColor;
void main() {
  outColor = texture(uTex, vUv);
}
`;

const POST_FS = `#version 300 es
precision highp float;

in vec2 vUv;
uniform sampler2D uSceneTex;
uniform sampler2D uDepthTex;
uniform vec2 uViewport;
uniform float uSsao;
uniform float uDepthHaze;
uniform float uDof;
uniform float uDynamicGlow;
uniform float uSsr;
uniform float uDebugZ;
uniform float uTime;
uniform float uNightFactor;
uniform float uMarsTheme;
uniform vec3 uColHazeDay;
uniform vec3 uGlowPos[12]; // uv.x, uv.y, radiusUv
uniform vec3 uGlowCol[12];
uniform int uGlowCount;

out vec4 outColor;

void main() {
  vec4 base = texture(uSceneTex, vUv);
  float dCenter = texture(uDepthTex, vUv).r;
  if (uDebugZ > 0.5) {
    float vis = clamp(1.0 - dCenter, 0.0, 1.0);
    // Brighter = closer to camera; subtle cyan if depth was never written (1.0)
    vec3 dbg = dCenter >= 0.999 ? vec3(0.0, 0.35, 0.45) : vec3(vis);
    outColor = vec4(dbg, 1.0);
    return;
  }
  vec3 col = base.rgb;

  // 7. Screen-Space Reflections (SSR) on rivers & moats (3 short crisp steps)
  if (uSsr > 0.5 && base.a < 0.88) {
    float waterMask = clamp((0.90 - base.a) * 1.35, 0.0, 1.0);
    float w1 = sin(vUv.y * 190.0 + vUv.x * 85.0 + uTime * 3.2);
    float w2 = cos(vUv.y * 115.0 - vUv.x * 130.0 - uTime * 2.4);
    float waveX = (w1 * w2) * 0.0026;
    float waveY = (w1 + w2) * 0.0009;
    int dryCount = 0;
    for (int k = 1; k <= 3; k++) {
      float stepFrac = float(k) / 3.0;
      vec2 rUv = vUv + vec2(waveX * stepFrac, float(k) * 0.0075 + waveY);
      if (rUv.y > 0.995) break;
      vec4 hitSample = texture(uSceneTex, rUv);
      if (hitSample.a > 0.90 && hitSample.a < 0.975) {
        vec2 mirrorUv = min(vec2(0.995), vUv + vec2(waveX * 1.2, float(k) * 0.0105 + waveY));
        vec4 mirSample = texture(uSceneTex, mirrorUv);
        vec3 reflCol = (mirSample.a > 0.90 && mirSample.a < 0.975) ? mirSample.rgb : hitSample.rgb;
        float fade = (1.0 - stepFrac * 0.65) * waterMask;
        col = mix(col, reflCol * vec3(0.84, 0.92, 0.98), fade * 0.42);
        break;
      } else if (hitSample.a >= 0.975) {
        dryCount++;
        if (dryCount > 1) break;
      }
    }
  }

  // 4. SSAO (2 diagonal symmetric pairs = 4 fetches instead of 8, zero darkening on flat ground)
  if (uSsao > 0.5 && dCenter < 0.998) {
    vec2 px = 1.0 / uViewport;
    float occ = 0.0;
    vec2 pairs[2] = vec2[](
      vec2(0.707, 0.707),
      vec2(-0.707, 0.707)
    );
    for (int i = 0; i < 2; i++) {
      vec2 stepUv = pairs[i] * px * 3.0;
      float dPlus = texture(uDepthTex, vUv + stepUv).r;
      float dMinus = texture(uDepthTex, vUv - stepUv).r;
      float avgDiff = dCenter - 0.5 * (dPlus + dMinus);
      if (avgDiff > 0.00035 && avgDiff < 0.009) {
        occ += smoothstep(0.00035, 0.0025, avgDiff);
      }
    }
    col *= (1.0 - (occ * 0.5) * 0.42);
  }

  // 6. Depth of Field (Tilt-Shift Diorama) - crisp center focus, pronounced miniature bokeh top/bottom
  if (uDof > 0.5) {
    float focusD = texture(uDepthTex, vec2(0.5, 0.5)).r;
    float edgeDist = abs(vUv.y - 0.50);
    float depthDiff = (dCenter < 0.998 && focusD < 0.998) ? abs(dCenter - focusD) * 0.95 : 0.0;
    float coc = smoothstep(0.13, 0.44, edgeDist + depthDiff);
    if (coc > 0.03) {
      vec2 aspectPx = vec2(1.0 / max(1.0, uViewport.x), 1.0 / max(1.0, uViewport.y));
      float blurPx = max(2.4, uViewport.y * 0.0052) * coc;
      vec2 rad = aspectPx * blurPx * 0.72;
      vec3 accum = col * 0.28;
      accum += texture(uSceneTex, clamp(vUv + vec2(rad.x, rad.y), 0.002, 0.998)).rgb * 0.18;
      accum += texture(uSceneTex, clamp(vUv + vec2(-rad.x, rad.y), 0.002, 0.998)).rgb * 0.18;
      accum += texture(uSceneTex, clamp(vUv + vec2(rad.x, -rad.y), 0.002, 0.998)).rgb * 0.18;
      accum += texture(uSceneTex, clamp(vUv + vec2(-rad.x, -rad.y), 0.002, 0.998)).rgb * 0.18;
      col = mix(col, accum, clamp(coc * 0.92, 0.0, 0.92));
    }
    // Subtle tilt-shift miniature saturation & contrast pop
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    col = clamp(mix(vec3(lum), col, 1.12), 0.0, 1.0);
  }

  // 3. Dynamic Glow / Point Lights (lasers, fire, explosions)
  if (uDynamicGlow > 0.5 && uGlowCount > 0) {
    float aspect = uViewport.x / max(1.0, uViewport.y);
    for (int i = 0; i < 12; i++) {
      if (i >= uGlowCount) break;
      vec2 delta = (vUv - uGlowPos[i].xy) * vec2(aspect, 1.0);
      float dist = length(delta);
      float rad = max(0.01, uGlowPos[i].z);
      if (dist < rad) {
        float atten = 1.0 - dist / rad;
        atten = atten * atten;
        col += uGlowCol[i] * atten * (0.48 + 0.32 * uNightFactor);
      }
    }
  }

  // 5. Atmospheric Depth Haze
  if (uDepthHaze > 0.5) {
    float hazeAmt = smoothstep(0.22, 0.82, dCenter) * 0.24;
    vec3 hazeCol = mix(uColHazeDay, vec3(0.14, 0.18, 0.28), uNightFactor);
    col = mix(col, hazeCol, hazeAmt);
  }

  outColor = vec4(col, 1.0);
}
`;

const LINE_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPos;
layout(location = 1) in vec4 aColor;

uniform vec2 uViewport;

out vec4 vColor;

void main() {
  float ndcX = (aPos.x / uViewport.x) * 2.0 - 1.0;
  float ndcY = 1.0 - (aPos.y / uViewport.y) * 2.0;
  gl_Position = vec4(ndcX, ndcY, 0.0, 1.0);
  vColor = aColor;
}
`;

function compileProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram {
  const vs = gl.createShader(gl.VERTEX_SHADER)!;
  gl.shaderSource(vs, vsSrc);
  gl.compileShader(vs);
  if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
    throw new Error(`VS compile error: ${gl.getShaderInfoLog(vs)}`);
  }
  const fs = gl.createShader(gl.FRAGMENT_SHADER)!;
  gl.shaderSource(fs, fsSrc);
  gl.compileShader(fs);
  if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
    throw new Error(`FS compile error: ${gl.getShaderInfoLog(fs)}`);
  }
  const prog = gl.createProgram()!;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error(`Program link error: ${gl.getProgramInfoLog(prog)}`);
  }
  return prog;
}

const MAX_INSTANCES = 12000;
const MAX_PARTICLES = 4096;
const MAX_LINES = 1024;

export class WebGL25DRenderer {
  private gl: WebGL2RenderingContext;
  private terrainProg: WebGLProgram;
  private terrainDepthProg: WebGLProgram;
  private spriteFlatProg: WebGLProgram;
  private shadowProg: WebGLProgram;
  private particleProg: WebGLProgram;
  private lineProg: WebGLProgram;
  private aaLineProg: WebGLProgram;
  private aaLineVao: WebGLVertexArrayObject;
  private aaLineBuf: WebGLBuffer;
  private aaLineData = new Float32Array(MAX_LINES * 9);
  private postProg: WebGLProgram;
  private blitProg: WebGLProgram;
  private uniformCache = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  private torchArr = new Float32Array(32);
  private glowPos = new Float32Array(36);
  private glowCol = new Float32Array(36);

  private terrainVao: WebGLVertexArrayObject;
  private terrainVbo: WebGLBuffer;
  private terrainVertexCount = 0;
  private waterLevel = -3;
  /** Debug wireframe triangle terrain (toggle via toggleWireframe / localStorage). */
  private wireframe = false;
  /** Poligon air (forge3D style): mesh fill hasil trace kontur di CPU. */
  private skirtProg: WebGLProgram | null = null;
  private skirtVao: WebGLVertexArrayObject | null = null;
  private skirtVbo: WebGLBuffer | null = null;
  private skirtVertexCount = 0;
  private skirtBaseZ = -60;
  private minTerrainZ = -12;

  private waterFillProg: WebGLProgram | null = null;
  private waterFillVao: WebGLVertexArrayObject | null = null;
  private waterFillVbo: WebGLBuffer | null = null;
  /** Tekstur field air (blur sub 0..1) untuk foam tepi & gradasi kedalaman polygon. */
  private waterFieldTex: WebGLTexture | null = null;
  private waterFillVertexCount = 0;
  private waterDepthMax = 4;
  private maskTex: WebGLTexture;
  private heightTex: WebGLTexture;
  private heightSize = 128;
  private trailTex: WebGLTexture;
  private trailTexSize = 256;
  private fogTex: WebGLTexture;
  private fogTexSize = 128;
  private canopyTex: WebGLTexture;
  private canopyBytes = new Uint8Array(128 * 128);

  private atlasTex: WebGLTexture;
  private hasHeightEncodedShadows = false;
  private extraAtlases: {
    atlasTex: WebGLTexture;
    hasHeightEncodedShadows: boolean;
    version: number;
    canvas: HTMLCanvasElement;
  }[] = [];
  private townPaletteActive = new Int32Array(4);
  private townSoilDry = new Float32Array(12);
  private townSoilRich = new Float32Array(12);
  private townGrass1 = new Float32Array(12);
  private townGrass2 = new Float32Array(12);
  private townRoad = new Float32Array(12);
  private townStone = new Float32Array(12);
  private townCliff = new Float32Array(12);
  private townWaterShallow = new Float32Array(12);
  private townWaterDeep = new Float32Array(12);
  private quadBuf: WebGLBuffer;
  private spriteVao: WebGLVertexArrayObject;
  private spriteInstanceBuf: WebGLBuffer;
  private spriteData = new Float32Array(MAX_INSTANCES * 18);

  private particleVao: WebGLVertexArrayObject;
  private particleInstanceBuf: WebGLBuffer;
  private particleData = new Float32Array(MAX_PARTICLES * 8);

  private lineVao: WebGLVertexArrayObject;
  private lineBuf: WebGLBuffer;
  private lineData = new Float32Array(MAX_LINES * 12);
  private projRectsBuf: { x: number; y: number; w: number; h: number; r: number; g: number; b: number; a: number; isProj?: boolean; blendMode?: ProjectileBlendMode; circle?: boolean }[] = [];
  private postRectsBuf: { x: number; y: number; w: number; h: number; r: number; g: number; b: number; a: number; isProj?: boolean; blendMode?: ProjectileBlendMode; circle?: boolean }[] = [];

  private postVao: WebGLVertexArrayObject;
  private terrainFbo: WebGLFramebuffer;
  private terrainColorTex: WebGLTexture;
  private terrainFboW = 0;
  private terrainFboH = 0;
  /** Filter aktif untuk atlas + blit terrain low-res (false = Pixelated/NEAREST). */
  private bilinearFiltering = true;
  private sceneFbo: WebGLFramebuffer;
  private sceneColorTex: WebGLTexture;
  private sceneDepthTex: WebGLTexture;
  private lightFbo: WebGLFramebuffer;
  private lightTex: WebGLTexture;
  private unitShadowTex: WebGLTexture;
  private fboW = 0;
  private fboH = 0;
  private lightW = 0;
  private lightH = 0;

  private worldSize = 1000;
  private townBounds = new Float32Array(16);
  private townCount = 0;

  constructor(canvas: HTMLCanvasElement, atlas: PixelSpriteAtlas, landscape: ContinuousLandscape) {
    // Wireframe default OFF (tekan K di Sandbox utk toggle); localStorage hanya
    // dipakai bila eksplisit di-set via toggleWireframe.
    this.wireframe = false;
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false });
    if (!gl) {
      throw new Error('WebGL2 is required for the 2.5D Isometric Renderer.');
    }
    this.gl = gl;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    this.terrainProg = compileProgram(gl, TERRAIN_VS, TERRAIN_FS);
    this.waterFillProg = compileProgram(gl, WATER_FILL_VS, WATER_FILL_FS);
    this.skirtProg = compileProgram(gl, SKIRT_VS, SKIRT_FS);
    this.terrainDepthProg = compileProgram(
      gl,
      TERRAIN_VS,
      `#version 300 es\nprecision highp float;\nvoid main() {}`,
    );
    this.spriteFlatProg = compileProgram(gl, SPRITE_VS, SPRITE_FLAT_FS);
    this.shadowProg = compileProgram(gl, SPRITE_VS, SHADOW_FS);
    this.particleProg = compileProgram(gl, PARTICLE_VS, PARTICLE_FS);
    this.lineProg = compileProgram(gl, LINE_VS, `
      #version 300 es
      precision highp float;
      in vec4 vColor;
      out vec4 outColor;
      void main() { outColor = vColor; }
    `.trim());
    // Smooth anti-aliased thin ribbon lines (instanced quads with SDF edge feather)
    this.aaLineProg = compileProgram(gl, `
      #version 300 es
      precision highp float;
      layout(location = 0) in vec2 aP0;
      layout(location = 1) in vec2 aP1;
      layout(location = 2) in vec4 aCol;
      layout(location = 3) in float aHalfW;
      uniform vec2 uViewport;
      out vec4 vColor;
      out float vDist;
      out float vHalfW;
      void main() {
        vec2 corners[6] = vec2[6](
          vec2(0.0, -1.0), vec2(1.0, -1.0), vec2(0.0, 1.0),
          vec2(0.0, 1.0),  vec2(1.0, -1.0), vec2(1.0, 1.0)
        );
        vec2 c = corners[gl_VertexID];
        vec2 dir = aP1 - aP0;
        float len = max(0.001, length(dir));
        vec2 u = dir / len;
        vec2 n = vec2(-u.y, u.x);
        float pad = aHalfW + 0.85;
        vec2 p = mix(aP0, aP1, c.x) + n * (c.y * pad);
        vec2 ndc = (p / uViewport) * 2.0 - 1.0;
        gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);
        vColor = aCol;
        vDist = c.y * pad;
        vHalfW = aHalfW;
      }
    `.trim(), `
      #version 300 es
      precision highp float;
      in vec4 vColor;
      in float vDist;
      in float vHalfW;
      out vec4 outColor;
      void main() {
        float edge = abs(vDist) - max(0.0, vHalfW - 0.35);
        float aa = 1.0 - smoothstep(0.0, 1.15, edge);
        float a = vColor.a * aa;
        if (a < 0.005) discard;
        outColor = vec4(vColor.rgb, a);
      }
    `.trim());
    this.postProg = compileProgram(gl, POST_VS, POST_FS);
    this.blitProg = compileProgram(gl, POST_VS, BLIT_FS);

    this.terrainFbo = gl.createFramebuffer()!;
    this.terrainColorTex = gl.createTexture()!;
    this.atlasTex = gl.createTexture()!;
    this.sceneFbo = gl.createFramebuffer()!;
    this.sceneColorTex = gl.createTexture()!;
    this.sceneDepthTex = gl.createTexture()!;
    this.lightFbo = gl.createFramebuffer()!;
    this.lightTex = gl.createTexture()!;
    this.unitShadowTex = gl.createTexture()!;
    this.refreshAtlas(atlas);

    this.maskTex = gl.createTexture()!;
    this.heightTex = gl.createTexture()!;
    this.trailTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.trailTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.R8,
      this.trailTexSize,
      this.trailTexSize,
      0,
      gl.RED,
      gl.UNSIGNED_BYTE,
      new Uint8Array(this.trailTexSize * this.trailTexSize),
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    this.fogTex = gl.createTexture()!;
    this.canopyTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.canopyTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 128, 128, 0, gl.RED, gl.UNSIGNED_BYTE, this.canopyBytes);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindTexture(gl.TEXTURE_2D, this.fogTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const initFog = new Uint8Array(this.fogTexSize * this.fogTexSize);
    initFog.fill(255);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.R8,
      this.fogTexSize,
      this.fogTexSize,
      0,
      gl.RED,
      gl.UNSIGNED_BYTE,
      initFog,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    this.terrainVao = gl.createVertexArray()!;
    this.terrainVbo = gl.createBuffer()!;
    gl.bindVertexArray(this.terrainVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.terrainVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 24, 8);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 24, 12);
    gl.bindVertexArray(null);
    this.uploadLandscape(landscape);

    // Instanced quad geometry for sprites
    this.spriteVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.spriteVao);
    const quadVerts = new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]);
    this.quadBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, quadVerts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    this.spriteInstanceBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteInstanceBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.spriteData.byteLength, gl.DYNAMIC_DRAW);
    const stride = 18 * 4;
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 16);
    gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 32);
    gl.vertexAttribDivisor(3, 1);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 1, gl.FLOAT, false, stride, 48);
    gl.vertexAttribDivisor(4, 1);
    gl.enableVertexAttribArray(5);
    gl.vertexAttribPointer(5, 1, gl.FLOAT, false, stride, 52);
    gl.vertexAttribDivisor(5, 1);
    gl.enableVertexAttribArray(6);
    gl.vertexAttribPointer(6, 1, gl.FLOAT, false, stride, 56);
    gl.vertexAttribDivisor(6, 1);
    gl.enableVertexAttribArray(7);
    gl.vertexAttribPointer(7, 3, gl.FLOAT, false, stride, 60);
    gl.vertexAttribDivisor(7, 1);

    // Fullscreen quad VAO for Z-buffer post-processing
    this.postVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.postVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // Instanced quad geometry for particles/projectiles/weather
    this.particleVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.particleVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    this.particleInstanceBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.particleInstanceBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.particleData.byteLength, gl.DYNAMIC_DRAW);
    const pStride = 8 * 4;
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, pStride, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, pStride, 16);
    gl.vertexAttribDivisor(2, 1);

    // Thin vector lines for tactical squad trajectories
    this.lineVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.lineVao);
    this.lineBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.lineData.byteLength, gl.DYNAMIC_DRAW);
    const lStride = 6 * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, lStride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, lStride, 8);

    // Instanced anti-aliased thin lines for tactical/debug overlays
    this.aaLineVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.aaLineVao);
    this.aaLineBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.aaLineBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.aaLineData.byteLength, gl.DYNAMIC_DRAW);
    const aaStride = 9 * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, aaStride, 0);
    gl.vertexAttribDivisor(0, 1);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, aaStride, 2 * 4);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, aaStride, 4 * 4);
    gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, aaStride, 8 * 4);
    gl.vertexAttribDivisor(3, 1);

    gl.bindVertexArray(null);
  }

  private uLoc(prog: WebGLProgram, name: string): WebGLUniformLocation | null {
    let map = this.uniformCache.get(prog);
    if (!map) {
      map = new Map();
      this.uniformCache.set(prog, map);
    }
    let loc = map.get(name);
    if (loc === undefined) {
      loc = this.gl.getUniformLocation(prog, name);
      map.set(name, loc);
    }
    return loc;
  }

  public refreshAtlas(atlas: PixelSpriteAtlas) {
    const gl = this.gl;
    this.hasHeightEncodedShadows = typeof atlas.hasHeightEncodedShadows === 'function'
      ? atlas.hasHeightEncodedShadows()
      : false;
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    // Premultiply on upload so mipmaps and bilinear filtering never bleed dark transparent (0,0,0,0) borders into sprite edges
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas.canvas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    // Smooth mipmapped downscale & smooth bilinear magnification so edges and soft shadows never turn blocky
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  /** Upload/cache guest theme atlases (mapped to SpriteDrawItem.atlasIndex = 1, 2, 3...). */
  public setExtraAtlases(atlases: PixelSpriteAtlas[]) {
    const gl = this.gl;
    // Grow slots if needed
    while (this.extraAtlases.length < atlases.length) {
      this.extraAtlases.push({
        atlasTex: gl.createTexture()!,
        hasHeightEncodedShadows: false,
        version: -1,
        canvas: atlases[this.extraAtlases.length].canvas,
      });
    }
    // Delete unused trailing slots
    while (this.extraAtlases.length > atlases.length) {
      const removed = this.extraAtlases.pop()!;
      gl.deleteTexture(removed.atlasTex);
    }
    for (let i = 0; i < atlases.length; i++) {
      const atlas = atlases[i];
      const slot = this.extraAtlases[i];
      if (slot.canvas === atlas.canvas && slot.version === atlas.version) continue;
      slot.canvas = atlas.canvas;
      slot.version = atlas.version;
      slot.hasHeightEncodedShadows = typeof atlas.hasHeightEncodedShadows === 'function'
        ? atlas.hasHeightEncodedShadows()
        : false;
      gl.bindTexture(gl.TEXTURE_2D, slot.atlasTex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas.canvas);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
  }

  private ensureTerrainFbo(w: number, h: number) {
    if (this.terrainFboW === w && this.terrainFboH === h) return;
    const gl = this.gl;
    this.terrainFboW = w;
    this.terrainFboH = h;
    gl.bindTexture(gl.TEXTURE_2D, this.terrainColorTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const terrainFilter = this.bilinearFiltering ? gl.LINEAR : gl.NEAREST;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, terrainFilter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, terrainFilter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.terrainFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.terrainColorTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private ensureSceneFbo(w: number, h: number) {
    if (this.fboW === w && this.fboH === h) return;
    const gl = this.gl;
    this.fboW = w;
    this.fboH = h;
    gl.bindTexture(gl.TEXTURE_2D, this.sceneColorTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    gl.bindTexture(gl.TEXTURE_2D, this.sceneDepthTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.sceneColorTex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.sceneDepthTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private ensureLightFbo(w: number, h: number) {
    if (this.lightW === w && this.lightH === h) return;
    const gl = this.gl;
    this.lightW = w;
    this.lightH = h;
    for (const tex of [this.lightTex, this.unitShadowTex]) {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.lightFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.lightTex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, this.unitShadowTex, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  public uploadTrails(bytes: Uint8Array, size: number) {
    const gl = this.gl;
    if (gl.isContextLost()) return;
    gl.bindTexture(gl.TEXTURE_2D, this.trailTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    if (size !== this.trailTexSize) {
      this.trailTexSize = size;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, size, size, 0, gl.RED, gl.UNSIGNED_BYTE, bytes);
    } else {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, size, size, gl.RED, gl.UNSIGNED_BYTE, bytes);
    }
  }

  public uploadFog(bytes: Uint8Array, size: number) {
    const gl = this.gl;
    if (gl.isContextLost()) return;
    gl.bindTexture(gl.TEXTURE_2D, this.fogTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    if (size !== this.fogTexSize) {
      this.fogTexSize = size;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, size, size, 0, gl.RED, gl.UNSIGNED_BYTE, bytes);
    } else {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, size, size, gl.RED, gl.UNSIGNED_BYTE, bytes);
    }
  }

  /** Bake soft Canopy Ambient Occlusion (128x128 R8) from tree density in landscape.trees. */
  public updateCanopyAO(landscape: ContinuousLandscape) {
    const gl = this.gl;
    const size = 128;
    const acc = new Float32Array(size * size);
    const ws = Math.max(1, landscape.worldSize);
    const trees = landscape.trees ?? [];
    for (let i = 0; i < trees.length; i++) {
      const t = trees[i];
      const radWorld = t.sizeTier === 1 ? 52 : 40;
      const weight = t.sizeTier === 1 ? 0.34 : 0.25;
      const cx = (t.x / ws) * (size - 1);
      const cy = (t.y / ws) * (size - 1);
      const rCells = Math.max(2, (radWorld / ws) * (size - 1));
      const x0 = Math.max(0, Math.floor(cx - rCells));
      const x1 = Math.min(size - 1, Math.ceil(cx + rCells));
      const y0 = Math.max(0, Math.floor(cy - rCells));
      const y1 = Math.min(size - 1, Math.ceil(cy + rCells));
      const invR2 = 1 / (rCells * rCells);
      for (let gy = y0; gy <= y1; gy++) {
        const dy = gy - cy;
        for (let gx = x0; gx <= x1; gx++) {
          const dx = gx - cx;
          const d2 = (dx * dx + dy * dy) * invR2;
          if (d2 >= 1) continue;
          const falloff = (1 - d2) * (1 - d2);
          acc[gy * size + gx] += weight * falloff;
        }
      }
    }
    const out = this.canopyBytes;
    for (let i = 0; i < out.length; i++) {
      // Soft shoulder curve so sparse trees shade lightly and dense groves deepen richly
      const v = 1 - Math.exp(-acc[i] * 1.15);
      out[i] = Math.min(255, Math.max(0, Math.round(v * 255)));
    }
    gl.bindTexture(gl.TEXTURE_2D, this.canopyTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, size, size, gl.RED, gl.UNSIGNED_BYTE, out);
  }

  public uploadLandscape(landscape: ContinuousLandscape) {
    this.updateCanopyAO(landscape);
    const gl = this.gl;
    this.worldSize = landscape.worldSize;
    this.townCount = Math.min(4, landscape.townBounds.length);
    for (let i = 0; i < this.townCount; i++) {
      const tb = landscape.townBounds[i];
      this.townBounds[i * 4 + 0] = tb.minX;
      this.townBounds[i * 4 + 1] = tb.minY;
      this.townBounds[i * 4 + 2] = tb.maxX;
      this.townBounds[i * 4 + 3] = tb.maxY;
    }
    const hs = landscape.heightSize;
    this.heightSize = hs;
    const cells = hs - 1;
    const step = landscape.worldSize / cells;
    this.waterLevel = typeof landscape.deepWaterLevel === 'number' ? landscape.deepWaterLevel : -3;
    this.waterDepthMax = Math.max(1.5, (landscape.terrainGen?.lakeDepth ?? 10) + this.waterLevel);


    // Pre-bake riverbank step drops directly into R32F heightmap so TERRAIN_FS DDA skips all mask fetches!
    const effHeights = new Float32Array(hs * hs);
    const masks = landscape.terrainMasks;
    for (let i = 0; i < hs * hs; i++) {
      const mr = masks[i * 4] / 255;
      let drop = 0;
      if (mr > 0.36) {
        drop = 0.85;
      } else if (mr > 0.24) {
        const t = (mr - 0.24) / 0.32;
        drop = t * t * (3 - 2 * t) * 0.85;
      }
      effHeights[i] = landscape.heightmap[i] - drop;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.heightTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, hs, hs, 0, gl.RED, gl.FLOAT, effHeights);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    // Upload smooth terrain mask texture
    gl.bindTexture(gl.TEXTURE_2D, this.maskTex);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      hs,
      hs,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      landscape.terrainMasks,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    // Compute vertex normals from heightmap
    const normals = new Float32Array(hs * hs * 3);
    for (let y = 0; y < hs; y++) {
      for (let x = 0; x < hs; x++) {
        const hL = landscape.heightmap[y * hs + Math.max(0, x - 1)];
        const hR = landscape.heightmap[y * hs + Math.min(hs - 1, x + 1)];
        const hD = landscape.heightmap[Math.max(0, y - 1) * hs + x];
        const hU = landscape.heightmap[Math.min(hs - 1, y + 1) * hs + x];
        const nx = (hL - hR) / (2 * step);
        const ny = (hD - hU) / (2 * step);
        const nz = 1.0;
        const len = Math.hypot(nx, ny, nz);
        const i = (y * hs + x) * 3;
        normals[i] = nx / len;
        normals[i + 1] = ny / len;
        normals[i + 2] = nz / len;
      }
    }

    // Build continuous triangle mesh (6 verts per cell, 6 floats per vert: wx, wy, h, nx, ny, nz)
    const verts = new Float32Array(cells * cells * 6 * 6);
    let ptr = 0;
    const wl = this.waterLevel;
    const pushV = (ix: number, iy: number) => {
      const idx = iy * hs + ix;
      const hRaw = landscape.heightmap[idx];
      verts[ptr++] = ix * step;
      verts[ptr++] = iy * step;
      verts[ptr++] = hRaw; // terrain dirender apa adanya (tanpa clamp)
      verts[ptr++] = normals[idx * 3];
      verts[ptr++] = normals[idx * 3 + 1];
      verts[ptr++] = normals[idx * 3 + 2];
    };

    for (let y = 0; y < cells; y++) {
      for (let x = 0; x < cells; x++) {
        pushV(x, y);
        pushV(x + 1, y);
        pushV(x, y + 1);

        pushV(x, y + 1);
        pushV(x + 1, y);
        pushV(x + 1, y + 1);
      }
    }

    this.terrainVertexCount = cells * cells * 6;

    gl.bindBuffer(gl.ARRAY_BUFFER, this.terrainVbo);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);

    // --- Water fill polygon (forge3D style) ---
    // 1) Tandai sel tenggelam dari heightmap (CPU, sekali per upload).
    // 2) Trace tepi kontur (border antara sel air & darat) -> loop staircase.
    // 3) Chaikin 2 iterasi -> poligon mulus tanpa undakan.
    // 4) Ear clipping -> triangle, dirender sebagai quad transparan pasca terrain.
    interface PP { x: number; y: number }
    const sub = (idx: number) => landscape.heightmap[idx] < wl;
    // 1) Field sub (1=air, 0=darat) di-blur (2 pass box 3x3) supaya kontur
    //    tidak berundak per sel.
    const field = new Float32Array(hs * hs);
    const tmpF = new Float32Array(hs * hs);
    for (let i = 0; i < hs * hs; i++) field[i] = sub(i) ? 1 : 0;
    for (let pass = 0; pass < 2; pass++) {
      const src = pass === 0 ? field : tmpF;
      const dst = pass === 0 ? tmpF : field;
      for (let y = 0; y < hs; y++) {
        for (let x = 0; x < hs; x++) {
          let sum = 0, cnt = 0;
          for (let dy = -1; dy <= 1; dy++) {
            const yy = y + dy;
            if (yy < 0 || yy >= hs) continue;
            for (let dx = -1; dx <= 1; dx++) {
              const xx = x + dx;
              if (xx < 0 || xx >= hs) continue;
              sum += src[yy * hs + xx]; cnt++;
            }
          }
          dst[y * hs + x] = sum / cnt;
        }
      }
    }
    // 2) Marching squares dengan INTERPOLASI: titik kontur diletakkan di sepanjang
    //    edge cell di mana field melintasi 0.5 — hasil segmen diagonal mulus.
    //    Grid di-padding 1 sel darat (nilai 0) di semua sisi supaya air yang
    //    menyentuh tepi peta (mode pulau) tetap membentuk loop tertutup.
    const pSize = hs + 2;
    const pField = new Float32Array(pSize * pSize);
    for (let y = 0; y < hs; y++) {
      pField.set(field.subarray(y * hs, (y + 1) * hs), (y + 1) * pSize + 1);
    }
    const pts = new Map<string, PP>();
    const edgeKey = (kind: 'h' | 'v', x: number, y: number) => `${kind}${x}_${y}`;
    const edgePoint = (kind: 'h' | 'v', x: number, y: number): PP => {
      const k = edgeKey(kind, x, y);
      let p = pts.get(k);
      if (!p) {
        const a = pField[y * pSize + x];
        const b = kind === 'h' ? pField[y * pSize + x + 1] : pField[(y + 1) * pSize + x];
        const t = Math.max(0, Math.min(1, (0.5 - a) / (b - a || 1e-6)));
        p = kind === 'h'
          ? { x: (x - 1 + t) * step, y: (y - 1) * step }
          : { x: (x - 1) * step, y: (y - 1 + t) * step };
        pts.set(k, p);
      }
      return p;
    };
    const segList: Array<{ a: string; b: string; used: boolean }> = [];
    const addSeg = (ka: string, kb: string) => {
      if (ka === kb) return;
      segList.push({ a: ka, b: kb, used: false });
    };
    for (let y = 0; y < pSize - 1; y++) {
      for (let x = 0; x < pSize - 1; x++) {
        const tl = pField[y * pSize + x];
        const tr = pField[y * pSize + x + 1];
        const bl = pField[(y + 1) * pSize + x];
        const br = pField[(y + 1) * pSize + x + 1];
        let code = 0;
        if (tl >= 0.5) code |= 1;
        if (tr >= 0.5) code |= 2;
        if (br >= 0.5) code |= 4;
        if (bl >= 0.5) code |= 8;
        if (code === 0 || code === 15) continue;
        const eT = edgePoint('h', x, y);
        const kB = edgeKey('h', x, y);
        const eB = edgePoint('h', x, y + 1);
        const kB2 = edgeKey('h', x, y + 1);
        const eL = edgePoint('v', x, y);
        const kL = edgeKey('v', x, y);
        const eR = edgePoint('v', x + 1, y);
        const kR = edgeKey('v', x + 1, y);
        switch (code) {
          case 1: case 14: addSeg(kL, kB); break;
          case 2: case 13: addSeg(kB, kR); break;
          case 3: case 12: addSeg(kL, kR); break;
          case 4: case 11: addSeg(kB2, kR); break;
          case 6: case 9: addSeg(kB, kB2); break;
          case 7: case 8: addSeg(kL, kB2); break;
          case 5: addSeg(kL, kB); addSeg(kB2, kR); break;  // saddle (default)
          case 10: addSeg(kB, kR); addSeg(kL, kB2); break; // saddle (default)
          default: break;
        }
        void eT;
      }
    }
    // 3) Rangkai segmen jadi loop tertutup.
    const loops: PP[][] = [];
    const polyT0 = (typeof performance !== 'undefined') ? performance.now() : 0;
    for (const e of segList) {
      if (e.used) continue;
      e.used = true;
      const loop: PP[] = [pts.get(e.a)!, pts.get(e.b)!];
      let cur = e.b;
      for (let guard = 0; guard < segList.length + 4; guard++) {
        const nxt = segList.find((o) => !o.used && (o.a === cur || o.b === cur));
        if (!nxt) break;
        nxt.used = true;
        cur = nxt.a === cur ? nxt.b : nxt.a;
        const p = pts.get(cur)!;
        if (Math.hypot(p.x - loop[0].x, p.y - loop[0].y) < 0.01) break;
        loop.push(p);
      }
      if (loop.length >= 3) loops.push(loop);
    }
    // 4) Chaikin 3 iterasi untuk finishing halus.
    const chaikin = (poly: PP[], iters: number): PP[] => {
      let p = poly;
      for (let it = 0; it < iters; it++) {
        const q: PP[] = [];
        const n = p.length;
        for (let i = 0; i < n; i++) {
          const A = p[i], B = p[(i + 1) % n];
          q.push({ x: A.x * 0.75 + B.x * 0.25, y: A.y * 0.75 + B.y * 0.25 });
          q.push({ x: A.x * 0.25 + B.x * 0.75, y: A.y * 0.25 + B.y * 0.75 });
        }
        p = q;
      }
      return p;
    };
    const pointInTri = (P: PP, A: PP, B: PP, C: PP): boolean => {
      const d = (B.x - A.x) * (C.y - A.y) - (C.x - A.x) * (B.y - A.y);
      const dd = d === 0 ? 1e-9 : d;
      const s = ((C.x - A.x) * (P.y - A.y) - (C.y - A.y) * (P.x - A.x)) / dd;
      const t = ((P.x - A.x) * (B.y - A.y) - (B.x - A.x) * (P.y - A.y)) / dd;
      return s >= -1e-4 && t >= -1e-4 && s + t <= 1.0001;
    };
    const triangulate = (poly: PP[]): number[] => {
      let area = 0;
      for (let i = 0; i < poly.length; i++) {
        const A = poly[i], B = poly[(i + 1) % poly.length];
        area += A.x * B.y - B.x * A.y;
      }
      const idxs = poly.map((_, i) => i);
      if (area < 0) idxs.reverse();
      const tris: number[] = [];
      let guard = 0;
      while (idxs.length > 3 && guard++ < 5000) {
        let clipped = false;
        const n = idxs.length;
        for (let i = 0; i < n; i++) {
          const i0 = idxs[(i + n - 1) % n], i1 = idxs[i], i2 = idxs[(i + 1) % n];
          const A = poly[i0], B = poly[i1], C = poly[i2];
          if ((B.x - A.x) * (C.y - A.y) - (C.x - A.x) * (B.y - A.y) <= 0) continue;
          let contains = false;
          for (const j of idxs) {
            if (j === i0 || j === i1 || j === i2) continue;
            if (pointInTri(poly[j], A, B, C)) { contains = true; break; }
          }
          if (contains) continue;
          tris.push(i0, i1, i2);
          idxs.splice(i, 1);
          clipped = true;
          break;
        }
        if (!clipped) break;
      }
      if (idxs.length === 3) tris.push(idxs[0], idxs[1], idxs[2]);
      return tris;
    };
    const fillVerts: number[] = [];
    let fillTriTotal = 0;
    for (const loop0 of loops) {
      let loop = chaikin(loop0, 2);
      // Decimation: ear clipping O(n^2..3) — batasi titik hasil Chaikin (yang
      // menggandakan jumlah) supaya triangulasi tidak membekukan halaman.
      if (loop.length > 150) {
        const stepN = Math.ceil(loop.length / 150);
        const slim: PP[] = [];
        for (let i = 0; i < loop.length; i += stepN) slim.push(loop[i]);
        loop = slim;
      }
      // Ekspansi kecil keluar (dari centroid) supaya tepi poligon tidak tertelan
      // baris terrain pertama di bibir pantai.
      let cx = 0, cy = 0;
      for (const p of loop) { cx += p.x; cy += p.y; }
      cx /= loop.length; cy /= loop.length;
      loop = loop.map((p) => {
        const dx = p.x - cx, dy = p.y - cy;
        const len = Math.hypot(dx, dy) || 1;
        return { x: p.x + (dx / len) * 5.0, y: p.y + (dy / len) * 5.0 };
      });
      const tris = triangulate(loop);
      for (const ti of tris) {
        fillVerts.push(loop[ti].x, loop[ti].y);
        fillTriTotal++;
      }
    }
    if (!this.waterFillVao) {
      this.waterFillVao = gl.createVertexArray()!;
      this.waterFillVbo = gl.createBuffer()!;
      gl.bindVertexArray(this.waterFillVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.waterFillVbo);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
      gl.bindVertexArray(null);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.waterFillVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(fillVerts), gl.DYNAMIC_DRAW);
    // fillTriTotal = jumlah VERTEX (bukan triangle — tris adalah daftar indeks,
    // tiap indeks = 1 vertex). Dulu dikali 3 -> draw call minta 3x data buffer
    // -> GL_INVALID_OPERATION "Vertex buffer is not big enough".
    this.waterFillVertexCount = fillTriTotal;
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    // Upload field air sebagai tekstur R8 utk FS polygon (foam tepi + gradasi).
    if (!this.waterFieldTex) this.waterFieldTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.waterFieldTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const fieldBytes = new Uint8Array(hs * hs);
    for (let i = 0; i < hs * hs; i++) fieldBytes[i] = Math.round(Math.max(0, Math.min(1, field[i])) * 255);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, hs, hs, 0, gl.RED, gl.UNSIGNED_BYTE, fieldBytes);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindTexture(gl.TEXTURE_2D, null);
    console.log(`[water-fill] selesai: segmen=${segList.length}, loops=${loops.length}, vertex=${fillTriTotal}, triangle=${fillTriTotal / 3}, waktu=${((typeof performance !== 'undefined' ? performance.now() : 0) - polyT0).toFixed(1)}ms`);

    // ---- Dinding samping diorama (tepi +X dan +Y yang menghadap kamera) ----
    // Menutup laut dari muka air turun ke dasar, lalu lempeng tanah/batu turun ke alas.
    const wlSurface = this.waterLevel + 0.15;
    let minBedH = Infinity;
    for (let i = 0; i < hs * hs; i++) if (landscape.heightmap[i] < minBedH) minBedH = landscape.heightmap[i];
    this.minTerrainZ = minBedH;
    const slabThick = Math.max(28, Math.min(80, landscape.worldSize * 0.075));
    const ws = landscape.worldSize;
    const baseZ = Math.min(minBedH, this.waterLevel - 6) - slabThick;
    this.skirtBaseZ = baseZ;
    const skirtVerts: number[] = [];
    const pushSkirtEdge = (edge: number) => {
      const pts: { wx: number; wy: number; bed: number; topZ: number }[] = [];
      for (let i = 0; i < hs; i++) {
        let wx: number, wy: number, bed: number;
        if (edge === 0) {
          wx = ws;
          wy = i * step;
          bed = landscape.heightmap[i * hs + (hs - 1)];
        } else {
          wx = i * step;
          wy = ws;
          bed = landscape.heightmap[(hs - 1) * hs + i];
        }
        pts.push({ wx, wy, bed, topZ: Math.max(bed, wlSurface) });
      }
      const put = (p: { wx: number; wy: number; bed: number }, z: number) => {
        skirtVerts.push(p.wx, p.wy, z, p.bed, edge);
      };
      for (let i = 0; i < hs - 1; i++) {
        const a = pts[i],
          b = pts[i + 1];
        put(a, a.topZ);
        put(b, b.topZ);
        put(b, baseZ);
        put(a, a.topZ);
        put(b, baseZ);
        put(a, baseZ);
      }
    };
    pushSkirtEdge(0);
    pushSkirtEdge(1);
    if (!this.skirtVao) {
      this.skirtVao = gl.createVertexArray()!;
      this.skirtVbo = gl.createBuffer()!;
      gl.bindVertexArray(this.skirtVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.skirtVbo);
      const st = 5 * 4;
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, st, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 1, gl.FLOAT, false, st, 8);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 1, gl.FLOAT, false, st, 12);
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 1, gl.FLOAT, false, st, 16);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skirtVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(skirtVerts), gl.DYNAMIC_DRAW);
    this.skirtVertexCount = skirtVerts.length / 5;
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  /** Debug: nyalakan/matikan wireframe triangle terrain. Persist di localStorage. */
  /** Debug lighting murni (grayscale). Toggle session-only. */
  private lightDebug = false;

  public toggleLightDebug(on?: boolean): boolean {
    this.lightDebug = on ?? !this.lightDebug;
    return this.lightDebug;
  }

  private heightDebug = 0;

  public toggleHeightDebug(on?: number | boolean): number {
    this.heightDebug = on === undefined
      ? (this.heightDebug === 0 ? 1 : this.heightDebug === 1 ? 2 : 0)
      : (on ? 1 : 0);
    return this.heightDebug;
  }

  /** Debug: sembunyikan poligon air (untuk memeriksa render di bawahnya). */
  private waterPolygonVisible = true;

  public toggleWaterPolygon(on?: boolean): boolean {
    this.waterPolygonVisible = on ?? !this.waterPolygonVisible;
    return this.waterPolygonVisible;
  }

  /** Debug: matikan shader air di terrain (sungai & sisa mask) — murni terrain. */
  private terrainWaterPaint = true;

  public toggleTerrainWaterPaint(on?: boolean): boolean {
    this.terrainWaterPaint = on ?? !this.terrainWaterPaint;
    return this.terrainWaterPaint;
  }

  public toggleWireframe(on?: boolean): boolean {
    this.wireframe = on ?? !this.wireframe;
    try {
      window.localStorage.setItem('battle2_wireframe', this.wireframe ? '1' : '0');
    } catch { /* ignore */ }
    return this.wireframe;
  }

  public setBilinearFiltering(enabled: boolean) {
    const gl = this.gl;
    this.bilinearFiltering = enabled;
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, enabled ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, enabled ? gl.LINEAR : gl.NEAREST);
    // Blit terrain low-res juga ikut filter ini: Pixelated = NEAREST (blok tegas).
    gl.bindTexture(gl.TEXTURE_2D, this.terrainColorTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, enabled ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, enabled ? gl.LINEAR : gl.NEAREST);
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  public renderFrame(params: {
    viewportW: number;
    viewportH: number;
    camX: number;
    camY: number;
    zoom?: number;
    timeSec: number;
    weather: WeatherType;
    timeOfDay: TimeOfDay;
    marsTheme?: boolean;
    terrainPalette?: ThemeTerrainPalette;
    /** Optional per-town guest theme terrain palettes aligned with landscape.townBounds[0..3]. */
    townPalettes?: Array<ThemeTerrainPalette | undefined>;
    /** Blend radius in world units outside each guest fortress wall (default 240). */
    terrainBlendRadius?: number;
    terrainDetail?: boolean;
    /** Garis rumput berdiri di area hijau (bawah gelap, atas terang). Default ON. */
    grassShader?: boolean;
    voxelTerrain?: boolean;
    /** Render terrain (shader paling berat) ke FBO setengah resolusi lalu di-upscale; sprite tetap tajam. */
    terrainLowRes?: boolean;
    whiteStudio?: boolean;
    /** Warm gray-brown studio floor (Balance Lab) — whiteStudio must also be on. */
    studioBrownGray?: boolean;
    bakeSettings?: Partial<VoxelBakeSettings>;
    projectileBlend?: ProjectileBlendMode;
    zEffects?: ZBufferEffects;
    torchesWorld: { x: number; y: number }[];
    shadows?: SpriteDrawItem[];
    sprites: SpriteDrawItem[];
    rects: { x: number; y: number; w: number; h: number; r: number; g: number; b: number; a: number; isProj?: boolean; blendMode?: ProjectileBlendMode; circle?: boolean }[];
    lines?: LineDrawItem[];
    projLines?: LineDrawItem[];
  }) {
    const gl = this.gl;
    const {
      viewportW,
      viewportH,
      camX,
      camY,
      zoom = 1,
      timeSec,
      weather,
      timeOfDay,
      marsTheme = false,
      terrainPalette,
      townPalettes,
      terrainBlendRadius = 240,
      terrainDetail = true,
      grassShader = true,
      voxelTerrain = true,
      terrainLowRes = false,
      whiteStudio = false,
      studioBrownGray = false,
      bakeSettings,
      projectileBlend = 'additive',
      zEffects = DEFAULT_ZBUFFER_EFFECTS,
      torchesWorld,
      shadows = [],
      sprites,
      rects,
      lines = [],
      projLines = [],
    } = params;

    if (viewportW <= 0 || viewportH <= 0) return;

    const useZBuf = zEffects.enabled;
    const depthMax = this.worldSize * 1.15 + 160.0;

    // Day/Night & Weather lighting constants (computed before Light Buffer pass)
    const rainFactor = weather === 'rain' ? 1.0 : 0.0;
    const snowFactor = weather === 'snow' ? 1.0 : 0.0;
    const fogFactor = weather === 'fog' ? 1.0 : weather === 'rain' ? 0.22 : 0.0;
    const galeFactor = weather === 'gale' ? 1.0 : 0.0;

    let shadowStrength = 1.0;
    if (timeOfDay === 'dawn' || timeOfDay === 'dusk') shadowStrength *= 0.78;
    else if (timeOfDay === 'night') shadowStrength *= 0.35;
    if (weather === 'fog') shadowStrength *= 0.50;
    else if (weather === 'rain') shadowStrength *= 0.65;
    const shadowColor: [number, number, number] = whiteStudio
      ? (studioBrownGray ? [0.50, 0.52, 0.56] : [0.64, 0.67, 0.72])
      : timeOfDay === 'night'
        ? [0.62, 0.66, 0.74]
        : [0.46, 0.50, 0.58];

    const uploadSpriteList = (list: SpriteDrawItem[]): { count: number; hasFloor: boolean; hasFading: boolean; hasXray: boolean } => {
      const n = Math.min(MAX_INSTANCES, list.length);
      let hasFloor = false;
      let hasFading = false;
      let hasXray = false;
      for (let i = 0; i < n; i++) {
        const s = list[i];
        if (s.floor) hasFloor = true;
        if (s.tintA < 0.98) hasFading = true;
        if (s.xray) hasXray = true;
        const base = i * 18;
        // Keep sub-pixel floating-point coordinates so adjacent tiles/walls
        // share exact edges without wobbling or opening 1px gaps during
        // zoom/pan motion (terrain shader also uses unrounded uCam/uZoom).
        this.spriteData[base + 0] = (s.x - camX) * zoom;
        this.spriteData[base + 1] = (s.y - camY) * zoom;
        this.spriteData[base + 2] = Math.max(0.5, s.w * zoom);
        this.spriteData[base + 3] = Math.max(0.5, s.h * zoom);
        this.spriteData[base + 4] = s.u0;
        this.spriteData[base + 5] = s.v0;
        this.spriteData[base + 6] = s.u1;
        this.spriteData[base + 7] = s.v1;
        this.spriteData[base + 8] = s.tintR;
        this.spriteData[base + 9] = s.tintG;
        this.spriteData[base + 10] = s.tintB;
        this.spriteData[base + 11] = s.tintA;
        this.spriteData[base + 12] = s.emissive;
        this.spriteData[base + 13] = s.depth ?? s.sortY;
        this.spriteData[base + 14] = s.floor ? -1.0 : s.xray ? 1.0 : 0.0;
        const recv = s.shadowMinCasterH !== undefined && s.shadowMinCasterH >= 0;
        this.spriteData[base + 15] = recv ? ((s.footX ?? (s.x + s.w * 0.5)) - camX) * zoom : 0;
        this.spriteData[base + 16] = recv ? ((s.footY ?? (s.y + s.h * 0.85)) - camY) * zoom : 0;
        // 2.0 = penanda "quad gshadow caster bergerak": SHADOW_FS memaksa oUnitShadow = 1.
        this.spriteData[base + 17] = s.unitCasterShadow ? 2.0 : recv ? s.shadowMinCasterH! : -1.0;
      }
      if (n > 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteInstanceBuf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.spriteData.subarray(0, n * 18));
      }
      return { count: n, hasFloor, hasFading, hasXray };
    };

    // Sort main sprites once up front (shared order for legacy shadow pass & main sprite pass)
    sprites.sort((a, b) => a.sortY - b.sortY);

    // Phase 0: Pre-render all ground shadows into HALF-RES Light Buffer (MRT: terrain lightTex + unitShadowTex) using gl.MIN
    // Cleared to 1.0 (255) so overlapping shadows keep the darkest value without double-darkening.
    const lightW = Math.max(1, viewportW >> 1);
    const lightH = Math.max(1, viewportH >> 1);
    this.ensureLightFbo(lightW, lightH);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.lightFbo);
    gl.viewport(0, 0, lightW, lightH);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.clearColor(1.0, 1.0, 1.0, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    const hasSepShadows = shadows.length > 0;
    const shadowSrcList = hasSepShadows ? shadows : sprites;
    const maxAtlasSlot = this.extraAtlases.length;
    const getAtlasTextures = (slotIdx: number) => {
      if (slotIdx > 0 && slotIdx <= this.extraAtlases.length) {
        const extra = this.extraAtlases[slotIdx - 1];
        return { atlasTex: extra.atlasTex, shadowV2: extra.hasHeightEncodedShadows };
      }
      return { atlasTex: this.atlasTex, shadowV2: this.hasHeightEncodedShadows };
    };
    const drawShadowBatch = (list: SpriteDrawItem[], slotIdx: number) => {
      const up = uploadSpriteList(list);
      if (up.count <= 0) return;
      const tex = getAtlasTextures(slotIdx);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex.atlasTex);
      gl.uniform1f(this.uLoc(this.shadowProg, 'uShadowDataV2'), tex.shadowV2 ? 1.0 : 0.0);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, up.count);
    };

    if (shadowSrcList.length > 0) {
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.MIN);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.bindVertexArray(this.spriteVao);
      gl.useProgram(this.shadowProg);
      gl.uniform1i(this.uLoc(this.shadowProg, 'uAtlasTex'), 0);
      gl.uniform2f(this.uLoc(this.shadowProg, 'uViewport'), viewportW, viewportH);
      gl.uniform1f(this.uLoc(this.shadowProg, 'uDepthMax'), depthMax);
      gl.uniform1i(this.uLoc(this.shadowProg, 'uPassMode'), hasSepShadows ? 0 : 2);
      gl.uniform1f(this.uLoc(this.shadowProg, 'uShadowStrength'), shadowStrength);
      gl.uniform3fv(this.uLoc(this.shadowProg, 'uShadowColor'), shadowColor);
      if (maxAtlasSlot === 0) {
        drawShadowBatch(shadowSrcList, 0);
      } else {
        for (let slotIdx = 0; slotIdx <= maxAtlasSlot; slotIdx++) {
          const group = shadowSrcList.filter((s) => (s.atlasIndex ?? 0) === slotIdx);
          if (group.length > 0) drawShadowBatch(group, slotIdx);
        }
      }
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    }

    if (useZBuf) {
      this.ensureSceneFbo(viewportW, viewportH);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFbo);
      gl.depthMask(true);
      gl.clearDepth(1.0);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.disable(gl.DEPTH_TEST);
    }

    gl.viewport(0, 0, viewportW, viewportH);
    gl.clearColor(0.11, 0.09, 0.07, 1.0);
    gl.clear(useZBuf ? gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT : gl.COLOR_BUFFER_BIT);

    if (useZBuf) {
      // Ground is drawn first with depth test & depth write OFF so ground ALWAYS loses to buildings
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
    }

    // Day/Night & Weather lighting constants (synced to theme Global Lighting sun direction & intensities)
    const bs = normalizeVoxelBakeSettings(bakeSettings);
    const [svx, svy, svz] = getSunVectorFromBake(bs);
    let sunDir: [number, number, number] = [svx, svz, svy];
    let sunColor = [0.78 * bs.sunIntensity, 0.74 * bs.sunIntensity, 0.66 * bs.sunIntensity];
    let ambientColor = [0.58 * bs.ambientIntensity, 0.56 * bs.ambientIntensity, 0.52 * bs.ambientIntensity];
    let spriteLight = [1.0, 0.98, 0.94];
    let nightFactor = 0.0;

    if (timeOfDay === 'dawn') {
      const sunMul = Math.max(0.35, bs.sunIntensity);
      const ambMul = Math.max(0.4, bs.ambientIntensity);
      sunDir = [Math.abs(svx) + 0.35, svz * 0.6, Math.min(svy, 0.46)];
      sunColor = [0.85 * sunMul, 0.56 * sunMul, 0.34 * sunMul];
      ambientColor = [0.52 * ambMul, 0.42 * ambMul, 0.40 * ambMul];
      spriteLight = [1.0, 0.85, 0.72];
      nightFactor = 0.25;
    } else if (timeOfDay === 'dusk') {
      const sunMul = Math.max(0.35, bs.sunIntensity);
      const ambMul = Math.max(0.4, bs.ambientIntensity);
      sunDir = [-(Math.abs(svx) + 0.35), svz * 0.6, Math.min(svy, 0.42)];
      sunColor = [0.86 * sunMul, 0.44 * sunMul, 0.28 * sunMul];
      ambientColor = [0.46 * ambMul, 0.34 * ambMul, 0.36 * ambMul];
      spriteLight = [0.95, 0.72, 0.62];
      nightFactor = 0.58;
    } else if (timeOfDay === 'night') {
      sunDir = [0.4, 0.3, 0.75];
      sunColor = [0.24, 0.32, 0.52];
      ambientColor = [0.22, 0.27, 0.40];
      spriteLight = [0.52, 0.58, 0.74];
      nightFactor = 1.0;
    }

    // 1. Render Continuous Heightmap & Spline Terrain multiplied by Light Buffer (disable BLEND so water alpha writes cleanly to sceneColor.a)
    const terrainW = terrainLowRes ? Math.max(1, viewportW >> 1) : viewportW;
    const terrainH = terrainLowRes ? Math.max(1, viewportH >> 1) : viewportH;
    if (terrainLowRes) {
      this.ensureTerrainFbo(terrainW, terrainH);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.terrainFbo);
      gl.viewport(0, 0, terrainW, terrainH);
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      // Bersihkan FBO tiap frame: area di luar mesh terrain tidak boleh menyimpan
      // piksel frame lama saat kamera panning.
      gl.clearColor(0.11, 0.09, 0.07, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.disable(gl.BLEND);
    gl.useProgram(this.terrainProg);
    gl.bindVertexArray(this.terrainVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.maskTex);
    gl.uniform1i(this.uLoc(this.terrainProg, 'uMaskTex'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.trailTex);
    gl.uniform1i(this.uLoc(this.terrainProg, 'uTrailTex'), 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.fogTex);
    gl.uniform1i(this.uLoc(this.terrainProg, 'uFogExploreTex'), 2);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.heightTex);
    gl.uniform1i(this.uLoc(this.terrainProg, 'uHeightTex'), 3);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, this.lightTex);
    gl.uniform1i(this.uLoc(this.terrainProg, 'uShadowLightTex'), 4);
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, this.canopyTex);
    gl.uniform1i(this.uLoc(this.terrainProg, 'uCanopyTex'), 5);
    gl.activeTexture(gl.TEXTURE6);
    gl.bindTexture(gl.TEXTURE_2D, this.waterFieldTex);
    gl.uniform1i(this.uLoc(this.terrainProg, 'uWaterFieldTex'), 6);
    gl.uniform2f(this.uLoc(this.terrainProg, 'uCam'), camX, camY);
    gl.uniform2f(this.uLoc(this.terrainProg, 'uViewport'), viewportW, viewportH);
    gl.uniform2f(this.uLoc(this.terrainProg, 'uFragViewport'), terrainW, terrainH);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uWorldSize'), this.worldSize);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uHeightSize'), this.heightSize);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uZoom'), zoom);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uDepthMax'), depthMax);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uTime'), timeSec);
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uSunDir'), sunDir);
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uSunColor'), sunColor);
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uAmbientColor'), ambientColor);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uNightFactor'), nightFactor);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uRainFactor'), rainFactor);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uSnowFactor'), snowFactor);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uFogFactor'), fogFactor);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uGaleFactor'), galeFactor);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uMarsTheme'), marsTheme ? 1.0 : 0.0);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uTerrainDetail'), terrainDetail ? 1.0 : 0.0);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uGrassShader'), grassShader ? 1.0 : 0.0);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uVoxelTerrain'), voxelTerrain ? 1.0 : 0.0);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uWaterLevel'), this.waterLevel);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uWireframe'), this.wireframe ? 1.0 : 0.0);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uLightDebug'), this.lightDebug ? 1.0 : 0.0);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uHeightDebug'), this.heightDebug);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uWaterPaint'), this.terrainWaterPaint ? 1.0 : 0.0);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uWaterDepthMax'), this.waterDepthMax);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uMinTerrainZ'), this.minTerrainZ);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uHideDeepBed'), this.waterPolygonVisible && !this.wireframe ? 1.0 : 0.0);

    const defSoilDry: [number, number, number] = marsTheme ? [0.56, 0.39, 0.29] : [0.61, 0.50, 0.34];
    const defSoilRich: [number, number, number] = marsTheme ? [0.46, 0.31, 0.23] : [0.49, 0.39, 0.25];
    const defGrass1: [number, number, number] = marsTheme ? [0.49, 0.35, 0.27] : (voxelTerrain ? [0.43, 0.53, 0.21] : [0.36, 0.45, 0.21]);
    const defGrass2: [number, number, number] = marsTheme ? [0.42, 0.30, 0.24] : (voxelTerrain ? [0.58, 0.67, 0.27] : [0.46, 0.55, 0.27]);
    const defRoad: [number, number, number] = marsTheme ? [0.41, 0.34, 0.31] : [0.62, 0.50, 0.35];
    const defStone: [number, number, number] = marsTheme ? [0.46, 0.45, 0.43] : [0.65, 0.63, 0.58];
    const defCliff: [number, number, number] = marsTheme ? [0.43, 0.34, 0.30] : [0.51, 0.51, 0.47];
    const defWaterS: [number, number, number] = marsTheme ? [0.28, 0.50, 0.58] : [0.26, 0.62, 0.74];
    const defWaterD: [number, number, number] = marsTheme ? [0.14, 0.28, 0.38] : [0.11, 0.34, 0.48];
    const defHazeDay: [number, number, number] = marsTheme ? [0.82, 0.58, 0.44] : [0.76, 0.82, 0.88];

    gl.uniform1f(
      this.uLoc(this.terrainProg, 'uDetailContrast'),
      Math.min(2, Math.max(0, terrainPalette?.detailContrast ?? 1)),
    );
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uColSoilDry'), hexToRgb01(terrainPalette?.soilDry, defSoilDry));
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uColSoilRich'), hexToRgb01(terrainPalette?.soilRich, defSoilRich));
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uColGrass1'), hexToRgb01(terrainPalette?.grassPrimary, defGrass1));
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uColGrass2'), hexToRgb01(terrainPalette?.grassSecondary, defGrass2));
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uColRoad'), hexToRgb01(terrainPalette?.roadDirt, defRoad));
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uColStone'), hexToRgb01(terrainPalette?.stonePaver, defStone));
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uColCliff'), hexToRgb01(terrainPalette?.cliffStone, defCliff));
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uColWaterShallow'), hexToRgb01(terrainPalette?.waterShallow, defWaterS));
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uColWaterDeep'), hexToRgb01(terrainPalette?.waterDeep, defWaterD));

    const torchArr = this.torchArr;
    torchArr.fill(0);
    const count = Math.min(16, torchesWorld.length);
    for (let i = 0; i < count; i++) {
      torchArr[i * 2] = torchesWorld[i].x;
      torchArr[i * 2 + 1] = torchesWorld[i].y;
    }
    gl.uniform2fv(this.uLoc(this.terrainProg, 'uTorches[0]'), torchArr);
    gl.uniform1i(this.uLoc(this.terrainProg, 'uTorchCount'), count);
    gl.uniform4fv(this.uLoc(this.terrainProg, 'uTownBounds[0]'), this.townBounds);
    gl.uniform1i(this.uLoc(this.terrainProg, 'uTownCount'), this.townCount);
    this.townPaletteActive.fill(0);
    for (let i = 0; i < this.townCount; i++) {
      const tp = townPalettes?.[i];
      if (!tp) continue;
      this.townPaletteActive[i] = 1;
      const off = i * 3;
      this.townSoilDry.set(hexToRgb01(tp.soilDry, defSoilDry), off);
      this.townSoilRich.set(hexToRgb01(tp.soilRich, defSoilRich), off);
      this.townGrass1.set(hexToRgb01(tp.grassPrimary, defGrass1), off);
      this.townGrass2.set(hexToRgb01(tp.grassSecondary, defGrass2), off);
      this.townRoad.set(hexToRgb01(tp.roadDirt, defRoad), off);
      this.townStone.set(hexToRgb01(tp.stonePaver, defStone), off);
      this.townCliff.set(hexToRgb01(tp.cliffStone, defCliff), off);
      this.townWaterShallow.set(hexToRgb01(tp.waterShallow, defWaterS), off);
      this.townWaterDeep.set(hexToRgb01(tp.waterDeep, defWaterD), off);
    }
    gl.uniform1iv(this.uLoc(this.terrainProg, 'uTownPaletteActive[0]'), this.townPaletteActive);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uTownBlendRadius'), terrainBlendRadius);
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uTownSoilDry[0]'), this.townSoilDry);
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uTownSoilRich[0]'), this.townSoilRich);
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uTownGrass1[0]'), this.townGrass1);
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uTownGrass2[0]'), this.townGrass2);
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uTownRoad[0]'), this.townRoad);
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uTownStone[0]'), this.townStone);
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uTownCliff[0]'), this.townCliff);
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uTownWaterShallow[0]'), this.townWaterShallow);
    gl.uniform3fv(this.uLoc(this.terrainProg, 'uTownWaterDeep[0]'), this.townWaterDeep);
    // uWhiteStudio: 0 = normal terrain, 1 = off-white studio (Fortress Editor),
    // 2 = warm gray-brown studio (Balance Lab).
    gl.uniform1f(this.uLoc(this.terrainProg, 'uWhiteStudio'), whiteStudio ? (studioBrownGray ? 2.0 : 1.0) : 0.0);
    gl.drawArrays(gl.TRIANGLES, 0, this.terrainVertexCount);
    // Water fill polygon: dirender SETELAH terrain, warna biru transparan,
    // z = muka air + offset kecil supaya menang (forge3D style).
    if (this.waterPolygonVisible && this.waterFillVertexCount > 0 && this.waterFillProg) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(this.waterFillProg);
      gl.uniform2f(this.uLoc(this.waterFillProg, 'uCam'), camX, camY);
      gl.uniform2f(this.uLoc(this.waterFillProg, 'uViewport'), viewportW, viewportH);
      gl.uniform2f(this.uLoc(this.waterFillProg, 'uFragViewport'), terrainW, terrainH);
      gl.uniform1f(this.uLoc(this.waterFillProg, 'uZoom'), zoom);
      gl.uniform1f(this.uLoc(this.waterFillProg, 'uDepthMax'), depthMax);
      gl.uniform1f(this.uLoc(this.waterFillProg, 'uSurfaceZ'), this.waterLevel + 0.15);
      gl.uniform4f(this.uLoc(this.waterFillProg, 'uColor'), 0.10, 0.42, 0.78, 1.0); // solid, sama seperti air sungai di tengah
      gl.uniform1f(this.uLoc(this.waterFillProg, 'uTime'), timeSec);
      gl.uniform1f(this.uLoc(this.waterFillProg, 'uWorldSize'), this.worldSize);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.waterFieldTex);
      gl.uniform1i(this.uLoc(this.waterFillProg, 'uFieldTex'), 1);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.maskTex);
      gl.uniform1i(this.uLoc(this.waterFillProg, 'uMaskTex'), 0);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.fogTex);
      gl.uniform1i(this.uLoc(this.waterFillProg, 'uFogExploreTex'), 2);
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, this.lightTex);
      gl.uniform1i(this.uLoc(this.waterFillProg, 'uShadowLightTex'), 4);
      gl.uniform3fv(this.uLoc(this.waterFillProg, 'uColShallow'), hexToRgb01(terrainPalette?.waterShallow, defWaterS));
      gl.uniform3fv(this.uLoc(this.waterFillProg, 'uColDeep'), hexToRgb01(terrainPalette?.waterDeep, defWaterD));
      // Tint lighting tema — samakan persis dengan shader terrain: arah matahari
      // dinormalisasi + wrap diffuse (rawDot + 0.28) / 1.28, normal air = atas.
      const sunLen = Math.hypot(sunDir[0], sunDir[1], sunDir[2]) || 1;
      const sunUp = sunDir[2] / sunLen;
      const sunDiff = Math.max(0, Math.min(1, (sunUp + 0.28) / 1.28));
      const wLight = [
        ambientColor[0] + sunColor[0] * sunDiff * 0.82,
        ambientColor[1] + sunColor[1] * sunDiff * 0.82,
        ambientColor[2] + sunColor[2] * sunDiff * 0.82,
      ];
      gl.uniform3fv(this.uLoc(this.waterFillProg, 'uLightTint'), wLight);
      gl.bindVertexArray(this.waterFillVao);
      gl.drawArrays(gl.TRIANGLES, 0, this.waterFillVertexCount);
      gl.bindVertexArray(null);
    }
    // Dinding samping diorama peta (warna air lebih gelap + lempeng tanah/batu).
    if (this.skirtVertexCount > 0 && this.skirtProg && this.skirtVao && !this.wireframe) {
      gl.disable(gl.BLEND);
      gl.useProgram(this.skirtProg);
      gl.uniform2f(this.uLoc(this.skirtProg, 'uCam'), camX, camY);
      gl.uniform2f(this.uLoc(this.skirtProg, 'uViewport'), viewportW, viewportH);
      gl.uniform1f(this.uLoc(this.skirtProg, 'uZoom'), zoom);
      gl.uniform1f(this.uLoc(this.skirtProg, 'uDepthMax'), depthMax);
      gl.uniform1f(this.uLoc(this.skirtProg, 'uWaterLevel'), this.waterLevel);
      gl.uniform1f(this.uLoc(this.skirtProg, 'uBaseZ'), this.skirtBaseZ);
      gl.uniform1f(this.uLoc(this.skirtProg, 'uTime'), timeSec);
      const sunLenW = Math.hypot(sunDir[0], sunDir[1], sunDir[2]) || 1;
      const wDiff = Math.max(0, Math.min(1, (sunDir[2] / sunLenW + 0.28) / 1.28));
      gl.uniform3fv(this.uLoc(this.skirtProg, 'uWaterTint'), [
        ambientColor[0] + sunColor[0] * wDiff * 0.82,
        ambientColor[1] + sunColor[1] * wDiff * 0.82,
        ambientColor[2] + sunColor[2] * wDiff * 0.82,
      ]);
      gl.uniform3fv(this.uLoc(this.skirtProg, 'uColWaterShallow'), hexToRgb01(terrainPalette?.waterShallow, defWaterS));
      gl.uniform3fv(this.uLoc(this.skirtProg, 'uColWaterDeep'), hexToRgb01(terrainPalette?.waterDeep, defWaterD));
      gl.uniform3fv(this.uLoc(this.skirtProg, 'uColSoilDry'), hexToRgb01(terrainPalette?.soilDry, defSoilDry));
      gl.uniform3fv(this.uLoc(this.skirtProg, 'uColSoilRich'), hexToRgb01(terrainPalette?.soilRich, defSoilRich));
      gl.uniform3fv(this.uLoc(this.skirtProg, 'uColGrass1'), hexToRgb01(terrainPalette?.grassPrimary, defGrass1));
      gl.uniform3fv(this.uLoc(this.skirtProg, 'uColGrass2'), hexToRgb01(terrainPalette?.grassSecondary, defGrass2));
      gl.uniform3fv(this.uLoc(this.skirtProg, 'uColCliff'), hexToRgb01(terrainPalette?.cliffStone, defCliff));
      const sunLen2 = Math.hypot(sunDir[0], sunDir[1], sunDir[2]) || 1;
      const sd = [sunDir[0] / sunLen2, sunDir[1] / sunLen2, sunDir[2] / sunLen2];
      const edgeTint = (nx: number, ny: number) => {
        // Dinding sisi bayangan tetap diberi cahaya minimum supaya tekstur lapisan terbaca.
        const diff = Math.max(0.32, Math.min(1, (nx * sd[0] + ny * sd[1] + 0.28) / 1.28));
        return [ambientColor[0] + sunColor[0] * diff * 0.82, ambientColor[1] + sunColor[1] * diff * 0.82, ambientColor[2] + sunColor[2] * diff * 0.82];
      };
      gl.uniform3fv(this.uLoc(this.skirtProg, 'uTintX'), edgeTint(1, 0));
      gl.uniform3fv(this.uLoc(this.skirtProg, 'uTintY'), edgeTint(0, 1));
      gl.bindVertexArray(this.skirtVao);
      gl.drawArrays(gl.TRIANGLES, 0, this.skirtVertexCount);
      gl.bindVertexArray(null);
      gl.enable(gl.BLEND);
    }
    if (terrainLowRes) {
      // Blit terrain setengah resolusi ke target utama; sprite tetap dirender resolusi penuh.
      gl.bindFramebuffer(gl.FRAMEBUFFER, useZBuf ? this.sceneFbo : null);
      gl.viewport(0, 0, viewportW, viewportH);
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.disable(gl.BLEND);
      gl.useProgram(this.blitProg);
      gl.bindVertexArray(this.postVao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.terrainColorTex);
      gl.uniform1i(this.uLoc(this.blitProg, 'uTex'), 0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    gl.enable(gl.BLEND);

    // 2. Upload & draw all 2.5D Voxel Sprites (already sorted before Light Buffer pass)
    if (sprites.length > 0) {
      gl.bindVertexArray(this.spriteVao);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.unitShadowTex);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteInstanceBuf);

      const bindFlat = (mode: number) => {
        gl.useProgram(this.spriteFlatProg);
        gl.uniform1i(this.uLoc(this.spriteFlatProg, 'uAtlasTex'), 0);
        gl.uniform1i(this.uLoc(this.spriteFlatProg, 'uUnitShadowTex'), 2);
        gl.uniform2f(this.uLoc(this.spriteFlatProg, 'uViewport'), viewportW, viewportH);
        gl.uniform1f(this.uLoc(this.spriteFlatProg, 'uDepthMax'), depthMax);
        gl.uniform3fv(this.uLoc(this.spriteFlatProg, 'uSpriteLight'), spriteLight);
        gl.uniform1i(this.uLoc(this.spriteFlatProg, 'uPassMode'), mode);
        gl.uniform1f(this.uLoc(this.spriteFlatProg, 'uHasSepShadows'), hasSepShadows ? 1.0 : 0.0);
      };

      const atlasGroups: Array<{ slotIdx: number; list: SpriteDrawItem[]; upload: ReturnType<typeof uploadSpriteList> }> = [];
      if (maxAtlasSlot === 0) {
        atlasGroups.push({ slotIdx: 0, list: sprites, upload: { count: sprites.length, hasFloor: false, hasFading: false, hasXray: false } });
      } else {
        for (let slotIdx = 0; slotIdx <= maxAtlasSlot; slotIdx++) {
          const group = sprites.filter((s) => (s.atlasIndex ?? 0) === slotIdx);
          if (group.length > 0) {
            atlasGroups.push({ slotIdx, list: group, upload: { count: group.length, hasFloor: false, hasFading: false, hasXray: false } });
          }
        }
      }

      // Painter-order color pass (identical with or without the z-buffer; no depth atlas).
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      const uploadedGroups: Array<{ g: (typeof atlasGroups)[number]; up: ReturnType<typeof uploadSpriteList>; tex: ReturnType<typeof getAtlasTextures> }> = [];
      for (const g of atlasGroups) {
        const up = uploadSpriteList(g.list);
        if (up.count <= 0) continue;
        const tex = getAtlasTextures(g.slotIdx);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tex.atlasTex);
        bindFlat(0);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, up.count);
        uploadedGroups.push({ g, up, tex });
      }

      if (useZBuf) {
        // Depth + SSR alpha tag for post-processing only, written in painter order
        // so the last-drawn (frontmost) sprite wins without an atlas depth lookup.
        gl.disable(gl.BLEND);
        gl.colorMask(false, false, false, true);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.ALWAYS);
        gl.depthMask(true);
        bindFlat(1);
        for (const { g, tex } of uploadedGroups) {
          const up = uploadSpriteList(g.list);
          if (up.count <= 0) continue;
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, tex.atlasTex);
          gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, up.count);
        }
        gl.colorMask(true, true, true, true);

        // X-Ray Silhouette for units occluded behind walls/trees
        if (zEffects.xraySilhouette) {
          gl.enable(gl.BLEND);
          gl.blendEquation(gl.FUNC_ADD);
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
          gl.depthFunc(gl.GREATER);
          gl.depthMask(false);
          bindFlat(3);
          for (const { g, up, tex } of uploadedGroups) {
            if (!up.hasXray) continue;
            const upX = uploadSpriteList(g.list);
            if (upX.count <= 0) continue;
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, tex.atlasTex);
            gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, upX.count);
          }
        }

        // Fill terrain depth only when a post-effect reads the depth buffer
        if (zEffects.ssao || zEffects.depthHaze || zEffects.depthOfField || zEffects.softParticles || zEffects.debugZBuffer) {
          gl.enable(gl.DEPTH_TEST);
          gl.depthFunc(gl.LESS);
          gl.depthMask(true);
          gl.colorMask(false, false, false, false);
          gl.useProgram(this.terrainDepthProg);
          gl.bindVertexArray(this.terrainVao);
          gl.uniform2f(this.uLoc(this.terrainDepthProg, 'uCam'), camX, camY);
          gl.uniform2f(this.uLoc(this.terrainDepthProg, 'uViewport'), viewportW, viewportH);
          gl.uniform1f(this.uLoc(this.terrainDepthProg, 'uWorldSize'), this.worldSize);
          gl.uniform1f(this.uLoc(this.terrainDepthProg, 'uZoom'), zoom);
          gl.uniform1f(this.uLoc(this.terrainDepthProg, 'uDepthMax'), depthMax);
          gl.drawArrays(gl.TRIANGLES, 0, this.terrainVertexCount);
          gl.colorMask(true, true, true, true);
        }
      }

      gl.enable(gl.BLEND);
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.colorMask(true, true, true, true);
    }

    const applyBlendMode = (mode: ProjectileBlendMode) => {
      if (mode === 'additive') {
        gl.blendEquation(gl.FUNC_ADD);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      } else if (mode === 'subtract') {
        gl.blendEquation(gl.FUNC_REVERSE_SUBTRACT);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      } else {
        gl.blendEquation(gl.FUNC_ADD);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      }
    };

    const drawProjLinesPass = () => {
      const projLineCount = Math.min(MAX_LINES, projLines.length);
      if (projLineCount <= 0) return;
      const groups: Record<ProjectileBlendMode, LineDrawItem[]> = {
        normal: [],
        additive: [],
        subtract: [],
      };
      for (let i = 0; i < projLineCount; i++) {
        const ln = projLines[i];
        const mode = ln.blendMode ?? projectileBlend;
        groups[mode].push(ln);
      }
      gl.useProgram(this.aaLineProg);
      gl.bindVertexArray(this.aaLineVao);
      gl.uniform2f(this.uLoc(this.aaLineProg, 'uViewport'), viewportW, viewportH);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.aaLineBuf);
      for (const mode of ['normal', 'additive', 'subtract'] as const) {
        const list = groups[mode];
        if (list.length === 0) continue;
        const hw = mode === 'additive' ? 0.72 : 0.62;
        for (let i = 0; i < list.length; i++) {
          const ln = list[i];
          const base = i * 9;
          this.aaLineData[base + 0] = ln.x0;
          this.aaLineData[base + 1] = ln.y0;
          this.aaLineData[base + 2] = ln.x1;
          this.aaLineData[base + 3] = ln.y1;
          this.aaLineData[base + 4] = ln.r;
          this.aaLineData[base + 5] = ln.g;
          this.aaLineData[base + 6] = ln.b;
          this.aaLineData[base + 7] = ln.a;
          this.aaLineData[base + 8] = hw;
        }
        applyBlendMode(mode);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.aaLineData.subarray(0, list.length * 9));
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, list.length);
      }
      gl.bindVertexArray(null);
      applyBlendMode('normal');
    };

    const drawRectsPass = (list: typeof rects, soft: boolean) => {
      const rectCount = Math.min(MAX_PARTICLES, list.length);
      if (rectCount <= 0) return;
      const groups: Record<ProjectileBlendMode, typeof rects> = {
        normal: [],
        additive: [],
        subtract: [],
      };
      for (let i = 0; i < rectCount; i++) {
        const r = list[i];
        const mode = r.blendMode ?? 'normal';
        groups[mode].push(r);
      }
      gl.useProgram(this.particleProg);
      gl.bindVertexArray(this.particleVao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, soft ? this.sceneDepthTex : null);
      gl.uniform1i(this.uLoc(this.particleProg, 'uDepthTex'), 0);
      gl.uniform2f(this.uLoc(this.particleProg, 'uViewport'), viewportW, viewportH);
      gl.uniform1f(this.uLoc(this.particleProg, 'uCamY'), camY);
      gl.uniform1f(this.uLoc(this.particleProg, 'uZoom'), zoom);
      gl.uniform1f(this.uLoc(this.particleProg, 'uDepthMax'), depthMax);
      gl.uniform1f(this.uLoc(this.particleProg, 'uSoftParticles'), soft ? 1.0 : 0.0);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.particleInstanceBuf);
      for (const mode of ['normal', 'additive', 'subtract'] as const) {
        const batch = groups[mode];
        if (batch.length === 0) continue;
        for (let i = 0; i < batch.length; i++) {
          const r = batch[i];
          const base = i * 8;
          this.particleData[base + 0] = r.x;
          this.particleData[base + 1] = r.y;
          this.particleData[base + 2] = r.circle ? -Math.abs(r.w) : Math.abs(r.w);
          this.particleData[base + 3] = Math.abs(r.h);
          this.particleData[base + 4] = r.r;
          this.particleData[base + 5] = r.g;
          this.particleData[base + 6] = r.b;
          this.particleData[base + 7] = r.a;
        }
        applyBlendMode(mode);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.particleData.subarray(0, batch.length * 8));
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, batch.length);
      }
      applyBlendMode('normal');
    };

    const projInScene = useZBuf && zEffects.depthOfField;
    this.projRectsBuf.length = 0;
    this.postRectsBuf.length = 0;
    if (projInScene) {
      for (let i = 0; i < rects.length; i++) {
        const r = rects[i];
        if (r.isProj) this.projRectsBuf.push(r);
        else this.postRectsBuf.push(r);
      }
      // Draw projectiles into sceneFbo before post-processing so they receive Diorama DoF blur
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      drawProjLinesPass();
      if (this.projRectsBuf.length > 0) drawRectsPass(this.projRectsBuf, false);
    }

    // 2a. Composite offscreen scene + Z-buffer post-processing (SSAO, Dynamic Glow, Depth Haze, DoF)
    if (useZBuf) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.viewport(0, 0, viewportW, viewportH);

      const glowPos = this.glowPos;
      const glowCol = this.glowCol;
      glowPos.fill(0);
      glowCol.fill(0);
      let glowCount = 0;
      if (zEffects.dynamicGlow) {
        for (let i = 0; i < projLines.length && glowCount < 12; i++) {
          const ln = projLines[i];
          if ((ln.blendMode ?? projectileBlend) !== 'additive') continue;
          const gx = (ln.x0 + ln.x1) * 0.5 / viewportW;
          const gy = 1.0 - ((ln.y0 + ln.y1) * 0.5 / viewportH);
          if (gx < -0.1 || gx > 1.1 || gy < -0.1 || gy > 1.1) continue;
          glowPos[glowCount * 3 + 0] = gx;
          glowPos[glowCount * 3 + 1] = gy;
          // Tight tracer glow so infantry rifle volleys don't create giant blinding halos
          glowPos[glowCount * 3 + 2] = 0.018;
          glowCol[glowCount * 3 + 0] = ln.r * 0.65;
          glowCol[glowCount * 3 + 1] = ln.g * 0.65;
          glowCol[glowCount * 3 + 2] = ln.b * 0.65;
          glowCount++;
        }
        for (let i = 0; i < rects.length && glowCount < 12; i++) {
          const r = rects[i];
          if (r.w < 3 || r.a < 0.45 || (r.r < 0.7 && r.g < 0.7)) continue;
          const gx = (r.x + r.w * 0.5) / viewportW;
          const gy = 1.0 - (r.y + r.h * 0.5) / viewportH;
          if (gx < -0.1 || gx > 1.1 || gy < -0.1 || gy > 1.1) continue;
          glowPos[glowCount * 3 + 0] = gx;
          glowPos[glowCount * 3 + 1] = gy;
          // Scale glow with particle size: small muzzle flash stays tiny, large explosions stay bright
          glowPos[glowCount * 3 + 2] = Math.min(0.075, Math.max(0.018, r.w * 0.006));
          glowCol[glowCount * 3 + 0] = r.r;
          glowCol[glowCount * 3 + 1] = r.g;
          glowCol[glowCount * 3 + 2] = r.b;
          glowCount++;
        }
      }

      gl.useProgram(this.postProg);
      gl.bindVertexArray(this.postVao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.sceneColorTex);
      gl.uniform1i(this.uLoc(this.postProg, 'uSceneTex'), 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.sceneDepthTex);
      gl.uniform1i(this.uLoc(this.postProg, 'uDepthTex'), 1);
      gl.uniform2f(this.uLoc(this.postProg, 'uViewport'), viewportW, viewportH);
      gl.uniform1f(this.uLoc(this.postProg, 'uSsao'), zEffects.ssao ? 1.0 : 0.0);
      gl.uniform1f(this.uLoc(this.postProg, 'uDepthHaze'), zEffects.depthHaze ? 1.0 : 0.0);
      gl.uniform1f(this.uLoc(this.postProg, 'uDof'), zEffects.depthOfField ? 1.0 : 0.0);
      gl.uniform1f(this.uLoc(this.postProg, 'uDynamicGlow'), zEffects.dynamicGlow ? 1.0 : 0.0);
      gl.uniform1f(this.uLoc(this.postProg, 'uSsr'), zEffects.ssr ? 1.0 : 0.0);
      gl.uniform1f(this.uLoc(this.postProg, 'uDebugZ'), zEffects.debugZBuffer ? 1.0 : 0.0);
      gl.uniform1f(this.uLoc(this.postProg, 'uTime'), timeSec);
      gl.uniform1f(this.uLoc(this.postProg, 'uNightFactor'), nightFactor);
      gl.uniform1f(this.uLoc(this.postProg, 'uMarsTheme'), marsTheme ? 1.0 : 0.0);
      gl.uniform3fv(this.uLoc(this.postProg, 'uColHazeDay'), hexToRgb01(terrainPalette?.hazeDay, defHazeDay));
      gl.uniform3fv(this.uLoc(this.postProg, 'uGlowPos[0]'), glowPos);
      gl.uniform3fv(this.uLoc(this.postProg, 'uGlowCol[0]'), glowCol);
      gl.uniform1i(this.uLoc(this.postProg, 'uGlowCount'), glowCount);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    // 2b. Draw Clean Thin Anti-Aliased Tactical / Debug Lines (instanced SDF quads)
    const lineCount = Math.min(MAX_LINES, lines.length);
    if (lineCount > 0) {
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      for (let i = 0; i < lineCount; i++) {
        const ln = lines[i];
        const base = i * 9;
        this.aaLineData[base + 0] = ln.x0;
        this.aaLineData[base + 1] = ln.y0;
        this.aaLineData[base + 2] = ln.x1;
        this.aaLineData[base + 3] = ln.y1;
        this.aaLineData[base + 4] = ln.r;
        this.aaLineData[base + 5] = ln.g;
        this.aaLineData[base + 6] = ln.b;
        this.aaLineData[base + 7] = ln.a;
        this.aaLineData[base + 8] = 0.35; // ultra-thin crisp AA line
      }
      gl.useProgram(this.aaLineProg);
      gl.bindVertexArray(this.aaLineVao);
      gl.uniform2f(this.uLoc(this.aaLineProg, 'uViewport'), viewportW, viewportH);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.aaLineBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.aaLineData.subarray(0, lineCount * 9));
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, lineCount);
      gl.bindVertexArray(null);
    }

    // 2c. Draw Projectile Laser Beams (if not already drawn into sceneFbo for DoF)
    if (!projInScene) {
      drawProjLinesPass();
    }

    // 3. Draw Remaining Particles, Selection Brackets & Weather Streaks
    const postRects = projInScene ? this.postRectsBuf : rects;
    drawRectsPass(postRects, useZBuf && zEffects.softParticles);

    gl.bindVertexArray(null);
  }

  public dispose() {
    const gl = this.gl;
    gl.deleteBuffer(this.terrainVbo);
    gl.deleteBuffer(this.quadBuf);
    gl.deleteBuffer(this.spriteInstanceBuf);
    gl.deleteBuffer(this.particleInstanceBuf);
    gl.deleteBuffer(this.lineBuf);
    gl.deleteVertexArray(this.terrainVao);
    gl.deleteVertexArray(this.spriteVao);
    gl.deleteVertexArray(this.particleVao);
    gl.deleteVertexArray(this.lineVao);
    gl.deleteVertexArray(this.postVao);
    gl.deleteTexture(this.maskTex);
    gl.deleteTexture(this.trailTex);
    gl.deleteTexture(this.fogTex);
    gl.deleteTexture(this.atlasTex);
    gl.deleteTexture(this.sceneColorTex);
    gl.deleteTexture(this.sceneDepthTex);
    gl.deleteTexture(this.terrainColorTex);
    gl.deleteTexture(this.lightTex);
    gl.deleteTexture(this.unitShadowTex);
    gl.deleteFramebuffer(this.sceneFbo);
    gl.deleteFramebuffer(this.lightFbo);
    gl.deleteFramebuffer(this.terrainFbo);
    gl.deleteProgram(this.terrainProg);
    gl.deleteProgram(this.terrainDepthProg);
    gl.deleteProgram(this.spriteFlatProg);
    gl.deleteProgram(this.shadowProg);
    gl.deleteProgram(this.particleProg);
    gl.deleteProgram(this.lineProg);
    gl.deleteProgram(this.postProg);
    gl.deleteProgram(this.blitProg);
  }
}
