/**
 * v4PathTracer.ts — Real GPU WebGL2 Triangle Path Tracer for V4 meshes (`forge-mesh-v4` / Mars V4).
 *
 * Dua jalur render:
 *  1. LEGACY (default lama): Möller–Trumbore brute-force O(N) terhadap semua triangle
 *     + bilateral denoise 5×5.
 *  2. BVH (port dari public/voxelgenerator-v4-bvh.zip): Global Skip-Pointer BVH
 *     (binned SAH / median split), 3-texel bit-pack triangle (48B/tri), progressive
 *     ping-pong accumulation (SPP per pass), QMC R2 low-discrepancy sampling,
 *     Russian Roulette bounce termination, dan à-trous wavelet denoise 4-pass.
 *
 * Ground plane y=0 tetap analytical fast-path, formula bayangan ground battle2
 * dipertahankan byte-identik (RGB ground TIDAK di-gamma — di-skip di pass post).
 */

import { buildWorldBvhFromPosed, BVH_TEX_WIDTH, type V4BvhBuildFlags, type BuiltWorldBvh } from './v4BvhBuilder';

export interface V4PTParams {
  wSS: number;
  hSS: number;
  w1x: number;
  h1x: number;
  ss: number;
  fitScale: number;
  anchorX: number;
  anchorY: number;
  centerSS: [number, number];
  scaleSS: number;
  depthScale: number;
  sunDir: [number, number, number];
  sunIntensity: number;
  ambientIntensity: number;
  sunSoftness: number;
  spp: number;
  bounces: number;
  giStrength: number;
  /** Pengali kegelapan ground shadow (default 1). */
  shadowDarkness?: number;
  /** Kekuatan pantulan cahaya dari tanah y=0 (0..1, default 1). */
  groundBounceStrength?: number;
  /** Warna rata-rata terrain tema dalam 0..1 untuk pantulan tanah. */
  groundColor?: [number, number, number];
  denoise: boolean;
  softShadows: boolean;
  gamma?: number;
  toneMap?: 'aces' | 'classic';
  /** Skip drawing the y=0 ground shadow catcher (for separate main-sprite vs shadow sheets). */
  noGroundShadow?: boolean;
  /** GShadow sheet: gambar HANYA ground catcher (mesh tidak di-raster ke G-buffer, tapi
   *  tetap ada di BVH/triTex sebagai caster bayangan). Dipakai shadowOnly PT. */
  groundAlphaOnly?: boolean;
  /** Trace sekali (BVH), tapi JANGAN langsung present. Caller memanggil presentLayer()
   *  atau presentDownsampled1x()/readGroundLayer1x() untuk mengambil layer mesh & ground. */
  captureGroundLayer?: boolean;
  /** Lewati pass post final di renderPT() — caller memanggil presentDownsampled1x() langsung. */
  skipFinalPost?: boolean;
  /** Ryan 23 Des: ukuran sel bolong kanopi dalam METER (½ voxel/ppv → 0.05 @ voxel 10 cm). */
  voxelCm?: number;
  /** Optional V4 procedural texture array (12-layer RGBA) for G-buffer triplanar albedo + bump. */
  procTexArray?: WebGLTexture | null;
  /** Optional per-vertex texture/object-space buffer (10 floats/vert: tex4, objPos3, objNorm3). */
  posedTex?: Float32Array | null;
  /** Optimasi BVH/PT (port voxelgenerator-v4-bvh). Tidak di-set = jalur legacy. */
  bvhFlags?: V4BvhPTFlags;
}

/** Flag optimasi PT — dipetakan dari VoxelPTBakeSettings (panel popup V4 renderer). */
export interface V4BvhPTFlags {
  /** Aktifkan jalur BVH (false = brute-force legacy). */
  bvhEnabled: boolean;
  splitMethod: 'sah' | 'mid';
  /** Triangle per leaf (1..16). */
  leafSize: number;
  /** 3 texel/tri (48B, albedo RGB di-pack 1 float). */
  pack3Texels: boolean;
  /** Progressive ping-pong: akumulasi SPP dalam beberapa pass. */
  progressive: boolean;
  /** SPP per pass saat progressive (1..16). */
  samplesPerPass: number;
  /** QMC R2 low-discrepancy sampling (vs hash RNG). */
  qmcR2: boolean;
  /** Russian Roulette termination pada bounce path. */
  russianRoulette: boolean;
  /** À-trous wavelet denoise 4-pass (vs bilateral 5×5). */
  atrousDenoise: boolean;
  /** Shadow ray early-out pada first hit (false = closest-hit penuh). */
  shadowAnyHit: boolean;
}

export const DEFAULT_V4_BVH_FLAGS: V4BvhPTFlags = {
  bvhEnabled: true,
  splitMethod: 'sah',
  leafSize: 2,
  pack3Texels: true,
  progressive: true,
  samplesPerPass: 4,
  qmcR2: true,
  russianRoulette: true,
  atrousDenoise: true,
  shadowAnyHit: true,
};

// ---------------------------------------------------------------------------
// CACHE BVH GEOMETRI (hemat memori & CPU — Ryan 23 Des)
// ---------------------------------------------------------------------------
// Saat bake atlas, aset statis (prop/pohon/bangunan/ruin tanpa animasi nyata)
// melahirkan buffer posed yang IDENTIK untuk banyak frame/sudut. Tanpa cache,
// BVH SAH dibangun ulang (O(n log n) + banyak alokasi) dan texture RGBA32F
// di-re-upload setiap render — memicu tekanan memori & crash WebGL2.
// Kunci cache = hash FNV-1a bit-mentah buffer posed (bukan identitas objek,
// karena caller bisa memakai scratch buffer yang isinya berubah).
const BVH_CACHE_MAX = 2;
const BVH_CACHE_MAX_TRIS = 160000;
interface BvhCacheEntry { key: string; bvh: BuiltWorldBvh; lastUse: number; }
const bvhLRU: BvhCacheEntry[] = [];
let bvhClock = 0;

/** 64-bit mixed hash (2×32-bit dengan bit-shift) atas bit mentah buffer posed:
 *  hindari FNV-1a murni karena bit tanda IEEE-754 (0x80000000) pada rotasi 180°
 *  (x→-x, z→-z) saling meniadakan mod 2^32. */
function hashPosedBits(posed: Float32Array, vertCount: number): string {
  let h1 = 0x811c9dc5 | 0;
  let h2 = 0x9e3779b9 | 0;
  const nFloats = Math.min(vertCount * 13, posed.length);
  const words = new Uint32Array(posed.buffer, posed.byteOffset, (nFloats * 4) >> 2);
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    h1 = Math.imul((h1 ^ w) | 0, 0x85ebca6b) | 0;
    h1 ^= h1 >>> 13;
    h2 = Math.imul((h2 ^ w ^ i) | 0, 0xc2b2ae35) | 0;
    h2 ^= h2 >>> 16;
  }
  h1 = Math.imul((h1 ^ vertCount) | 0, 0x85ebca6b) | 0;
  h1 ^= h1 >>> 16;
  h2 = Math.imul((h2 ^ vertCount ^ h1) | 0, 0xc2b2ae35) | 0;
  h2 ^= h2 >>> 13;
  return `${(h1 >>> 0).toString(16)}_${(h2 >>> 0).toString(16)}`;
}

function bvhCacheGet(key: string): BuiltWorldBvh | null {
  for (let i = 0; i < bvhLRU.length; i++) {
    if (bvhLRU[i].key === key) {
      const e = bvhLRU[i];
      e.lastUse = ++bvhClock;
      return e.bvh;
    }
  }
  return null;
}

function bvhCachePut(key: string, bvh: BuiltWorldBvh): void {
  bvhLRU.push({ key, bvh, lastUse: ++bvhClock });
  while (bvhLRU.length > BVH_CACHE_MAX) {
    let oldest = 0;
    for (let i = 1; i < bvhLRU.length; i++) if (bvhLRU[i].lastUse < bvhLRU[oldest].lastUse) oldest = i;
    bvhLRU.splice(oldest, 1);
  }
}

const FULLSCREEN_VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const GBUF_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec3 aCol;
layout(location = 3) in vec4 aMat;
layout(location = 4) in vec4 aTex;
layout(location = 5) in vec3 aObjPos;
layout(location = 6) in vec3 aObjNorm;

uniform vec2 uViewport;
uniform float uScale;
uniform vec2 uCenter;
uniform float uDepthScale;

out vec3 vWorldPos;
out vec3 vWorldNorm;
out vec3 vCol;
out vec4 vMat;
flat out vec4 vTex;
out vec3 vObjPos;
out vec3 vObjNorm;

void main() {
  float px = aPos.x - aPos.z;
  float py = (aPos.x + aPos.z) * 0.5 - aPos.y;
  float sx = uCenter.x + px * uScale;
  float sy = uCenter.y + py * uScale;
  float depth = dot(aPos, vec3(0.6325, 0.4472, 0.6325));
  vWorldPos = aPos;
  vWorldNorm = aNorm;
  vCol = aCol;
  vMat = aMat;
  vTex = aTex;
  vObjPos = aObjPos;
  vObjNorm = aObjNorm;
  gl_Position = vec4((sx / uViewport.x) * 2.0 - 1.0, 1.0 - (sy / uViewport.y) * 2.0, clamp(-depth * uDepthScale, -0.99, 0.99), 1.0);
}`;

const GBUF_FS = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec3 vWorldNorm;
in vec3 vCol;
in vec4 vMat;
flat in vec4 vTex;
in vec3 vObjPos;
in vec3 vObjNorm;

uniform float uVoxelCm;
uniform int uUseProcTex;
uniform highp sampler2DArray uTexArray;

layout(location = 0) out vec4 oPos;
layout(location = 1) out vec4 oNorm;
layout(location = 2) out vec4 oAlb;

// Ryan 23 Des: hash sel prosedural — noise kanopi seukuran voxel (ppv)
float cellHash(vec3 c) {
  vec3 p = fract(c * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}

void main() {
  // mat.w: 0..1 = alpha noise kanopi (dither bolong OPAQUE, bukan transparansi);
  // negatif = kaca (di PT dirender opaque seperti sebelumnya, tanpa dither).
  float matW = vMat.w;
  float alpha = abs(matW);
  bool canopyNoise = matW > 0.0 && alpha < 0.995 && uVoxelCm > 0.001;
  float cellRnd = cellHash(floor(vWorldPos / uVoxelCm));
  // Sel yang hash-nya >= alpha jadi BOLONG asli (fragment dibuang → langit/GI tembus)
  if (canopyNoise && cellRnd >= alpha) discard;
  vec3 N = normalize(vWorldNorm);
  // True orthographic view vector perpendicular to px = x - z, py = (x + z)*0.5 - y
  vec3 V = normalize(vec3(1.0, 1.0, 1.0));
  if (dot(N, V) < 0.0) N = -N;
  // Jitter warna per sel → bercak rumpun daun, ellipsoid tak lagi lolipop mulus
  vec3 alb = vCol;
  float rough = vMat.y;
  if (uUseProcTex == 1 && vTex.x > 0.5) {
    float slice = floor(vTex.x + 0.5);
    float invS = 1.0 / max(0.05, vTex.y);
    float strength = vTex.z;
    float bump = vTex.w;
    vec3 nObj = normalize(vObjNorm);
    vec3 w = pow(abs(nObj), vec3(4.0));
    w /= (w.x + w.y + w.z + 1e-5);
    vec2 uvX = vObjPos.zy * invS;
    vec2 uvY = vObjPos.xz * invS;
    vec2 uvZ = vObjPos.xy * invS;
    vec3 tx = texture(uTexArray, vec3(uvX, slice)).rgb;
    vec3 ty = texture(uTexArray, vec3(uvY, slice)).rgb;
    vec3 tz = texture(uTexArray, vec3(uvZ, slice)).rgb;
    vec3 ts = tx * w.x + ty * w.y + tz * w.z;
    alb *= mix(1.0, ts.r, strength);
    rough = clamp(rough + (ts.b - 0.5) * 0.55 * strength, 0.05, 1.0);
    if (bump > 0.01) {
      float eps = 1.0 / 128.0;
      float hxU = texture(uTexArray, vec3(uvX + vec2(eps, 0.0), slice)).g - texture(uTexArray, vec3(uvX - vec2(eps, 0.0), slice)).g;
      float hxV = texture(uTexArray, vec3(uvX + vec2(0.0, eps), slice)).g - texture(uTexArray, vec3(uvX - vec2(0.0, eps), slice)).g;
      float hyU = texture(uTexArray, vec3(uvY + vec2(eps, 0.0), slice)).g - texture(uTexArray, vec3(uvY - vec2(eps, 0.0), slice)).g;
      float hyV = texture(uTexArray, vec3(uvY + vec2(0.0, eps), slice)).g - texture(uTexArray, vec3(uvY - vec2(0.0, eps), slice)).g;
      float hzU = texture(uTexArray, vec3(uvZ + vec2(eps, 0.0), slice)).g - texture(uTexArray, vec3(uvZ - vec2(eps, 0.0), slice)).g;
      float hzV = texture(uTexArray, vec3(uvZ + vec2(0.0, eps), slice)).g - texture(uTexArray, vec3(uvZ - vec2(0.0, eps), slice)).g;
      vec3 gObj = vec3(0.0, hxV, hxU) * w.x + vec3(hyU, 0.0, hyV) * w.y + vec3(hzU, hzV, 0.0) * w.z;
      N = normalize(N - gObj * (bump * 3.0));
      if (dot(N, V) < 0.0) N = -N;
    }
  }
  if (canopyNoise) alb *= 0.86 + 0.26 * fract(cellRnd * 7.31);
  oPos = vec4(vWorldPos, 1.0);
  oNorm = vec4(N, vMat.x); // w = emissive
  oAlb = vec4(alb, rough); // w = roughness
}`;

const GND_GBUF_VS = `#version 300 es
precision highp float;
uniform vec2 uViewport;
uniform float uScale;
uniform vec2 uCenter;
uniform float uRadius;
out vec3 vWorldPos;
void main() {
  vec2 c = vec2(gl_VertexID == 1 || gl_VertexID == 3 ? 1.0 : -1.0, gl_VertexID >= 2 ? 1.0 : -1.0);
  vec3 wp = vec3(c.x * uRadius, 0.0, c.y * uRadius);
  vWorldPos = wp;
  float px = wp.x - wp.z;
  float py = (wp.x + wp.z) * 0.5 - wp.y;
  float sx = uCenter.x + px * uScale;
  float sy = uCenter.y + py * uScale;
  gl_Position = vec4((sx / uViewport.x) * 2.0 - 1.0, 1.0 - (sy / uViewport.y) * 2.0, 0.999, 1.0);
}`;

const GND_GBUF_FS = `#version 300 es
precision highp float;
in vec3 vWorldPos;
layout(location = 0) out vec4 oPos;
layout(location = 1) out vec4 oNorm;
layout(location = 2) out vec4 oAlb;
void main() {
  oPos = vec4(vWorldPos, 2.0); // w=2.0 means ground shadow catcher
  oNorm = vec4(0.0, 1.0, 0.0, 0.0);
  oAlb = vec4(0.85, 0.82, 0.78, 1.0);
}`;

const PT_FS = `#version 300 es
precision highp float;
precision highp int;

in vec2 vUv;
uniform sampler2D uPosTex;
uniform sampler2D uNormTex;
uniform sampler2D uAlbTex;
uniform sampler2D uTriTex;
uniform int uTriCount;
uniform int uTriTexW;
uniform vec3 uSunDir;
uniform float uSunIntensity;
uniform float uAmbientIntensity;
uniform float uSunSoft;
uniform float uGiStrength;
uniform float uShadowDarkness;
uniform vec3 uGroundColor;
uniform float uGroundBounceStrength;
uniform int uSpp;
uniform int uBounces;
uniform float uGamma;
uniform int uToneMap;
uniform vec3 uBoundsMin;
uniform vec3 uBoundsMax;
/** Ryan 23 Des: ukuran sel noise kanopi (meter). */
uniform float uVoxelCm;

out vec4 oColor;

uint hash3(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v.x;
}

vec2 rand2(inout uint s) {
  s = s * 747796405u + 2891336453u;
  uint w1 = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  w1 = (w1 >> 22u) ^ w1;
  s = s * 747796405u + 2891336453u;
  uint w2 = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  w2 = (w2 >> 22u) ^ w2;
  return vec2(float(w1) / 4294967296.0, float(w2) / 4294967296.0);
}

void buildBasis(vec3 n, out vec3 t, out vec3 b) {
  vec3 up = abs(n.y) < 0.999 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  t = normalize(cross(up, n));
  b = cross(n, t);
}

vec3 sampleCosineHemi(vec3 n, vec2 u) {
  float r = sqrt(u.x);
  float phi = 6.2831853 * u.y;
  vec3 t, b;
  buildBasis(n, t, b);
  return normalize(t * (r * cos(phi)) + b * (r * sin(phi)) + n * sqrt(max(0.0, 1.0 - u.x)));
}

vec3 sampleCone(vec3 dir, float spread, vec2 u) {
  if (spread <= 0.001) return dir;
  float r = sqrt(u.x) * spread * 2.2;
  float phi = 6.2831853 * u.y;
  vec3 t, b;
  buildBasis(dir, t, b);
  return normalize(dir + t * (r * cos(phi)) + b * (r * sin(phi)));
}

bool hitAABB(vec3 ro, vec3 invD, vec3 bmin, vec3 bmax, float maxT) {
  vec3 t0 = (bmin - ro) * invD;
  vec3 t1 = (bmax - ro) * invD;
  vec3 tmn = min(t0, t1);
  vec3 tmx = max(t0, t1);
  float near = max(max(tmn.x, tmn.y), tmn.z);
  float far = min(min(tmx.x, tmx.y), tmx.z);
  return far >= max(0.0, near) && near <= maxT;
}

vec4 fetchTri(int idx) {
  int x = idx % uTriTexW;
  int y = idx / uTriTexW;
  return texelFetch(uTriTex, ivec2(x, y), 0);
}

// Ryan 23 Des: hash sel prosedural — noise kanopi seukuran voxel (ppv)
float cellHash(vec3 c) {
  vec3 p = fract(c * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}

bool traceScene(vec3 ro, vec3 rd, float maxT, bool anyHit, out float outT, out vec3 outN, out vec3 outCol, out float outEmissive) {
  outT = maxT;
  bool hit = false;
  outN = vec3(0.0, 1.0, 0.0);
  outCol = vec3(0.0);
  outEmissive = 0.0;

  // Ground plane y = 0
  if (rd.y < -1e-4 && ro.y > 0.002) {
    float tg = -ro.y / rd.y;
    if (tg > 0.002 && tg < outT) {
      outT = tg;
      outN = vec3(0.0, 1.0, 0.0);
      outCol = uGroundColor * uGroundBounceStrength;
      outEmissive = 0.0;
      hit = true;
      if (anyHit) return true;
    }
  }

  vec3 invD = 1.0 / (rd + sign(rd + 1e-9) * 1e-7);
  if (!hitAABB(ro, invD, uBoundsMin, uBoundsMax, outT)) {
    return hit;
  }

  for (int i = 0; i < uTriCount; i++) {
    int base = i * 4;
    vec4 t0 = fetchTri(base);
    vec4 t1 = fetchTri(base + 1);
    vec4 t2 = fetchTri(base + 2);
    vec3 v0 = t0.xyz;
    vec3 e1 = t1.xyz;
    vec3 e2 = t2.xyz;

    vec3 h = cross(rd, e2);
    float a = dot(e1, h);
    if (abs(a) < 1e-6) continue;
    float f = 1.0 / a;
    vec3 s = ro - v0;
    float u = f * dot(s, h);
    if (u < -0.001 || u > 1.001) continue;
    vec3 q = cross(s, e1);
    float v = f * dot(rd, q);
    if (v < -0.001 || u + v > 1.001) continue;
    float t = f * dot(e2, q);
    if (t > 0.003 && t < outT) {
      vec4 t3 = fetchTri(base + 3);
      // Ryan 23 Des: tri kanopi (alpha 0..1 di texel3.w) → sel yang hash-nya >=
      // alpha dianggap BOLONG: ray tembus (konsisten dengan dither G-buffer).
      float triAlpha = t3.w;
      if (triAlpha > 0.0 && triAlpha < 0.995 && uVoxelCm > 0.001) {
        float cellRnd = cellHash(floor((ro + rd * t) / uVoxelCm));
        if (cellRnd >= triAlpha) continue;
      }
      outT = t;
      vec3 fn = normalize(cross(e1, e2));
      if (dot(fn, rd) > 0.0) fn = -fn;
      outN = fn;
      outCol = t3.rgb;
      outEmissive = t0.w;
      hit = true;
      if (anyHit) return true;
    }
  }
  return hit;
}

vec3 skyColor(vec3 d) {
  float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 horizon = vec3(0.78, 0.80, 0.84);
  vec3 zenith = vec3(0.56, 0.72, 0.96);
  vec3 ground = vec3(0.32, 0.28, 0.24);
  vec3 c = d.y >= 0.0 ? mix(horizon, zenith, pow(d.y, 0.7)) : mix(horizon * 0.65, ground, clamp(-d.y * 2.0, 0.0, 1.0));
  return c * uAmbientIntensity * (0.65 + 0.35 * h);
}

void main() {
  vec4 pData = texture(uPosTex, vUv);
  if (pData.w < 0.5) {
    oColor = vec4(0.0);
    return;
  }
  vec3 pos = pData.xyz;
  bool isGround = pData.w > 1.5;
  vec4 nData = texture(uNormTex, vUv);
  vec3 N = normalize(nData.xyz);
  float emissive = nData.w;
  vec4 aData = texture(uAlbTex, vUv);
  vec3 albedo = aData.rgb;

  uint rng = hash3(uvec3(uint(gl_FragCoord.x), uint(gl_FragCoord.y), 1973u));
  vec2 jit = rand2(rng);

  float sunVis = 0.0;
  float contactOcc = 0.0;
  vec3 giAccum = vec3(0.0);
  vec3 openSkyAccum = vec3(0.0);
  int spp = max(1, min(32, uSpp));
  vec3 sunCol = vec3(1.0, 0.96, 0.88) * uSunIntensity;
  // GI intensity mengali SEMUA indirect/ambient (ground + sprite), dinormalisasi
  // ke default 0.85 supaya tampilan default tidak berubah.
  float giScale = max(0.0, uGiStrength) / 0.85;

  for (int s = 0; s < 32; s++) {
    if (s >= spp) break;
    float fn = float(s + 1);
    vec2 uSun = fract(vec2(0.754877666 * fn, 0.569840291 * fn) + jit);
    vec3 sDir = sampleCone(normalize(uSunDir), uSunSoft, uSun);
    float nds = max(0.0, dot(N, sDir));
    if (nds > 0.0) {
      float ht; vec3 hn, hc; float he;
      if (!traceScene(pos + N * 0.008, sDir, 12.0, true, ht, hn, hc, he)) {
        sunVis += 1.0;
      }
    }

    if (isGround) {
      vec2 uH = fract(vec2(0.754877666 * fn, 0.569840291 * fn) + jit + vec2(0.41, 0.67));
      vec3 gDir = sampleCosineHemi(vec3(0.0, 1.0, 0.0), uH);
      vec3 gOpenSky = skyColor(gDir);
      openSkyAccum += gOpenSky;
      float ht; vec3 hn, hc; float he;
      if (!traceScene(pos + vec3(0.0, 0.008, 0.0), gDir, 6.0, false, ht, hn, hc, he)) {
        giAccum += gOpenSky;
      } else if (he > 0.05) {
        giAccum += hc * (he * 0.45);
      } else {
        giAccum += hc * skyColor(hn) * 0.238; // 0.28 * 0.85; skala GI di giScale akhir
      }
      // Extra contact AO path: ray pendek (0.9 m) ke hemisfer — occlusion dekat kaki bangunan.
      vec2 uAO = fract(vec2(0.754877666 * fn, 0.569840291 * fn) + jit + vec2(0.83, 0.29));
      vec3 aoDir = sampleCosineHemi(vec3(0.0, 1.0, 0.0), uAO);
      float aht; vec3 ahn, ahc; float ahe;
      if (traceScene(pos + vec3(0.0, 0.008, 0.0), aoDir, 0.9, true, aht, ahn, ahc, ahe)) {
        contactOcc += 1.0;
      }
    } else {
      vec3 throughput = vec3(1.0);
      vec3 ro = pos + N * 0.008;
      vec3 cn = N;
      vec3 rad = vec3(0.0);
      for (int b = 0; b < 3; b++) {
        if (b >= uBounces) break;
        vec2 uH = rand2(rng);
        vec3 rd = sampleCosineHemi(cn, uH);
        float ht; vec3 hn, hc; float he;
        if (!traceScene(ro, rd, 6.0, false, ht, hn, hc, he)) {
          rad += throughput * skyColor(rd);
          break;
        }
        if (he > 0.05) {
          rad += throughput * hc * (he * 1.4);
          break;
        }
        throughput *= hc * 0.85; // skala GI di giScale akhir
        // Next-event direct sun on bounce vertex
        vec3 bp = ro + rd * ht;
        float bnds = max(0.0, dot(hn, normalize(uSunDir)));
        if (bnds > 0.0) {
          float st; vec3 sn, sc; float se;
          if (!traceScene(bp + hn * 0.008, normalize(uSunDir), 10.0, true, st, sn, sc, se)) {
            rad += throughput * sunCol * bnds * 0.6;
          }
        }
        ro = bp + hn * 0.008;
        cn = hn;
      }
      giAccum += rad;
    }
  }

  sunVis /= float(spp);
  if (isGround) {
    // Match voxel PT ground shadow formula (src/engine/webglPathTracer.ts)
    float sunNdy = max(0.0, normalize(uSunDir).y);
    vec3 openSky = (openSkyAccum / float(spp)) * giScale;
    vec3 skyContrib = (giAccum / float(spp)) * giScale;
    // Contact AO: ambient dekat kaki bangunan digelapkan.
    skyContrib *= 1.0 - 0.75 * (contactOcc / float(spp));
    float litRefLum = max(0.05, dot(sunCol * sunNdy + openSky, vec3(0.299, 0.587, 0.114)));
    vec3 totalGround = sunCol * (sunNdy * sunVis) + skyContrib;
    float lum = dot(totalGround, vec3(0.299, 0.587, 0.114));
    float alpha = clamp((1.0 - (lum / litRefLum)) * uShadowDarkness, 0.0, 1.0);
    if (alpha < 0.01) { oColor = vec4(0.0); return; }
    vec3 baseShadow = vec3(0.075, 0.090, 0.130);
    oColor = vec4(baseShadow, alpha);
    return;
  }

      vec3 gi = (giAccum / float(spp)) * giScale;
    float ndl = max(0.0, dot(N, normalize(uSunDir)));
  vec3 col = albedo * (gi * 0.88 + sunCol * ndl * sunVis * 0.92);
  if (emissive > 0.05) {
    col = max(col, albedo * (0.9 + emissive * 0.55));
  }
  // Tone mapping tidak dipakai di bake (tone ada di game sebagai filter akhir).
  col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / max(0.2, uGamma)));
  oColor = vec4(col, 1.0);
}`;

// --- BVH path shaders (port dari voxelgenerator-v4-bvh.zip) ---

const PT_BVH_FS = `#version 300 es
precision highp float;
precision highp int;

in vec2 vUv;
uniform highp sampler2D uPosTex;
uniform highp sampler2D uNormTex;
uniform highp sampler2D uAlbTex;
uniform highp sampler2D uAccumTex;
uniform highp sampler2D uTriTex;
uniform highp sampler2D uBvhNodeTex;

uniform int uTriCount;
uniform int uPack3;
uniform int uPassIndex;
uniform int uSamplesPerPass;
uniform int uPrevSamples;
uniform int uBounces;
uniform int uUseQmc;
uniform int uUseRR;
uniform int uUseAnyHit;

uniform vec3 uSunDir;
uniform float uSunIntensity;
uniform float uAmbientIntensity;
uniform float uSunSoft;
uniform float uGiStrength;
uniform float uShadowDarkness;
uniform vec3 uGroundColor;
uniform float uGroundBounceStrength;
uniform vec3 uTriMin;
uniform vec3 uTriMax;
/** Ryan 23 Des: ukuran sel noise kanopi (meter). */
uniform float uVoxelCm;

out vec4 oColor;

// Ryan 23 Des: hash sel prosedural — noise kanopi seukuran voxel (ppv)
float cellHash(vec3 c) {
  vec3 p = fract(c * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}

// Power-of-two texel fetch (1024 = 1 << 10): zero integer div/mod di hot loop!
vec4 fetchTriTex(int idx) {
  return texelFetch(uTriTex, ivec2(idx & 1023, idx >> 10), 0);
}
vec4 fetchBvhNode(int idx) {
  return texelFetch(uBvhNodeTex, ivec2(idx & 1023, idx >> 10), 0);
}

vec3 unpackRgbFloat(float p) {
  float r = floor(p * (1.0 / 65536.0));
  float rem = p - r * 65536.0;
  float g = floor(rem * (1.0 / 256.0));
  float b = rem - g * 256.0;
  return vec3(r, g, b) * (1.0 / 255.0);
}

uint hash3(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v.x;
}

vec2 rand2(inout uint s) {
  s = s * 747796405u + 2891336453u;
  uint w1 = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  w1 = (w1 >> 22u) ^ w1;
  s = s * 747796405u + 2891336453u;
  uint w2 = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  w2 = (w2 >> 22u) ^ w2;
  return vec2(float(w1) / 4294967296.0, float(w2) / 4294967296.0);
}

// QMC R2 low-discrepancy (additive recurrence bilangan plas-gandanya R2)
vec2 qmcR2(int idx, vec2 jit) {
  float fn = float(idx + 1);
  return fract(vec2(0.7548776662466927 * fn, 0.5698402909980532 * fn) + jit);
}

void buildBasis(vec3 n, out vec3 t, out vec3 b) {
  vec3 up = abs(n.y) < 0.999 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  t = normalize(cross(up, n));
  b = cross(n, t);
}

vec3 sampleCosineHemi(vec3 n, vec2 u) {
  float r = sqrt(u.x);
  float phi = 6.28318530718 * u.y;
  vec3 t, b;
  buildBasis(n, t, b);
  return normalize(t * (r * cos(phi)) + b * (r * sin(phi)) + n * sqrt(max(0.0, 1.0 - u.x)));
}

vec3 sampleCone(vec3 dir, float spread, vec2 u) {
  if (spread <= 0.001) return dir;
  float r = sqrt(u.x) * spread * 2.2;
  float phi = 6.28318530718 * u.y;
  vec3 t, b;
  buildBasis(dir, t, b);
  return normalize(dir + t * (r * cos(phi)) + b * (r * sin(phi)));
}

float slabDist(vec3 ro, vec3 invD, vec3 bmin, vec3 bmax, float maxT) {
  vec3 t0 = (bmin - ro) * invD;
  vec3 t1 = (bmax - ro) * invD;
  vec3 tmn = min(t0, t1);
  vec3 tmx = max(t0, t1);
  float nearT = max(max(tmn.x, tmn.y), tmn.z);
  float farT = min(min(tmx.x, tmx.y), tmx.z);
  return (farT >= max(0.0, nearT) && nearT <= maxT) ? max(0.0, nearT) : 1e30;
}

vec3 safeInvDir(vec3 rd) {
  return vec3(
    1.0 / (abs(rd.x) > 1e-7 ? rd.x : (rd.x >= 0.0 ? 1e-7 : -1e-7)),
    1.0 / (abs(rd.y) > 1e-7 ? rd.y : (rd.y >= 0.0 ? 1e-7 : -1e-7)),
    1.0 / (abs(rd.z) > 1e-7 ? rd.z : (rd.z >= 0.0 ? 1e-7 : -1e-7))
  );
}

bool intersectTri(int triIdx, vec3 ro, vec3 rd, float maxT, out float hitT, out vec3 rawN, out vec3 col, out float emissive) {
  int base = (uPack3 == 1) ? (triIdx * 3) : (triIdx * 4);
  vec4 t0 = fetchTriTex(base);
  vec4 t1 = fetchTriTex(base + 1);
  vec4 t2 = fetchTriTex(base + 2);
  vec3 e1 = t1.xyz;
  vec3 e2 = t2.xyz;

  vec3 h = cross(rd, e2);
  float a = dot(e1, h);
  if (abs(a) < 1e-6) return false;
  float f = 1.0 / a;
  vec3 s = ro - t0.xyz;
  float u = f * dot(s, h);
  if (u < -0.0005 || u > 1.0005) return false;
  vec3 q = cross(s, e1);
  float v = f * dot(rd, q);
  if (v < -0.0005 || u + v > 1.0005) return false;
  float t = f * dot(e2, q);
  if (t > 0.0025 && t < maxT) {
    // Ryan 23 Des: alpha noise kanopi (pack3: texel2.w; pack4: texel3.w) —
    // sel yang hash-nya >= alpha dianggap BOLONG, ray lanjut menembus.
    float triAlpha = (uPack3 == 1) ? t2.w : fetchTriTex(base + 3).w;
    if (triAlpha > 0.0 && triAlpha < 0.995 && uVoxelCm > 0.001) {
      float cellRnd = cellHash(floor((ro + rd * t) / uVoxelCm));
      if (cellRnd >= triAlpha) return false;
    }
    hitT = t;
    rawN = cross(e1, e2);
    emissive = t0.w;
    col = (uPack3 == 1) ? unpackRgbFloat(t1.w) : fetchTriTex(base + 3).rgb;
    return true;
  }
  return false;
}

// Global Skip-Pointer BVH traversal — tanpa GPU stack registers!
bool traceGlobalSkipBvh(vec3 ro, vec3 rd, float maxT, bool anyHit, out float outT, out vec3 outN, out vec3 outCol, out float outEmissive) {
  outT = maxT;
  outN = vec3(0.0, 1.0, 0.0);
  outCol = vec3(0.0);
  outEmissive = 0.0;
  bool hit = false;

  if (rd.y < -1e-4 && ro.y > 0.002) {
    float tg = -ro.y / rd.y;
    if (tg > 0.002 && tg < outT) {
      outT = tg;
      outN = vec3(0.0, 1.0, 0.0);
      outCol = uGroundColor * uGroundBounceStrength;
      outEmissive = 0.0;
      hit = true;
      if (anyHit) return true;
    }
  }

  vec3 invD = safeInvDir(rd);
  // Fast-reject global bounds triangle
  float dRoot = slabDist(ro, invD, uTriMin, uTriMax, outT);
  if (dRoot > 1e29) return hit;

  int idx = 0;
  for (int iter = 0; iter < 2048; iter++) {
    if (idx < 0) break;
    vec4 n0 = fetchBvhNode(idx * 2);
    vec4 n1 = fetchBvhNode(idx * 2 + 1);

    float dBox = slabDist(ro, invD, n0.xyz, n1.xyz, outT);
    bool isLeaf = n1.w > 0.5;

    if (dBox < 1e29) {
      if (isLeaf) {
        int triStart = int(n0.w + 0.5);
        int triCnt = int(n1.w + 0.5);
        for (int i = 0; i < 16; i++) {
          if (i >= triCnt) break;
          float ht; vec3 rn, hc; float he;
          if (intersectTri(triStart + i, ro, rd, outT, ht, rn, hc, he)) {
            outT = ht;
            vec3 wn = normalize(rn);
            if (dot(wn, rd) > 0.0) wn = -wn;
            outN = wn;
            outCol = hc;
            outEmissive = he;
            hit = true;
            if (anyHit) return true;
          }
        }
        idx = idx + 1;
        continue;
      } else {
        idx = idx + 1;
        continue;
      }
    } else {
      // Miss AABB! Lompat langsung melewati subtree via skip pointer
      if (!isLeaf) {
        idx = (n1.w > -0.5) ? -1 : int(-n1.w - 1.0 + 0.01);
      } else {
        idx = idx + 1;
      }
    }
  }
  return hit;
}

bool traceScene(vec3 ro, vec3 rd, float maxT, bool anyHit, out float outT, out vec3 outN, out vec3 outCol, out float outEmissive) {
  return traceGlobalSkipBvh(ro, rd, maxT, anyHit, outT, outN, outCol, outEmissive);
}

vec3 skyColor(vec3 d) {
  float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 horizon = vec3(0.78, 0.80, 0.84);
  vec3 zenith = vec3(0.56, 0.72, 0.96);
  vec3 ground = vec3(0.32, 0.28, 0.24);
  vec3 c = d.y >= 0.0 ? mix(horizon, zenith, pow(d.y, 0.7)) : mix(horizon * 0.65, ground, clamp(-d.y * 2.0, 0.0, 1.0));
  return c * uAmbientIntensity * (0.65 + 0.35 * h);
}

void main() {
  ivec2 pix = ivec2(gl_FragCoord.xy);
  vec4 pData = texelFetch(uPosTex, pix, 0);
  if (pData.w < 0.5) {
    oColor = vec4(0.0);
    return;
  }
  vec4 nData = texelFetch(uNormTex, pix, 0);
  vec4 aData = texelFetch(uAlbTex, pix, 0);
  vec3 pos = pData.xyz;
  bool isGround = pData.w > 1.5;
  vec3 N = normalize(nData.xyz);
  float emissive = nData.w;
  vec3 albedo = aData.rgb;

  uint rng = hash3(uvec3(uint(pix.x), uint(pix.y), uint(uPassIndex * 131 + 1973)));
  vec2 jit = rand2(rng);
  vec3 sunNorm = normalize(uSunDir);
  vec3 sunCol = vec3(1.0, 0.96, 0.88) * uSunIntensity;

  float sunVis = 0.0;
  float contactOcc = 0.0;
  vec3 giAccum = vec3(0.0);
  vec3 openSkyAccum = vec3(0.0);
  // GI intensity mengali SEMUA indirect/ambient (ground + sprite), dinormalisasi
  // ke default 0.85 supaya tampilan default tidak berubah.
  float giScale = max(0.0, uGiStrength) / 0.85;

  int spp = max(1, min(32, uSamplesPerPass));
  for (int s = 0; s < 32; s++) {
    if (s >= spp) break;
    int globalS = uPrevSamples + s;
    vec2 uSun = (uUseQmc == 1) ? qmcR2(globalS, jit) : rand2(rng);
    vec3 sDir = sampleCone(sunNorm, uSunSoft, uSun);
    float nds = max(0.0, dot(N, sDir));
    if (nds > 0.0 && uSunIntensity > 0.01) {
      float ht; vec3 hn, hc; float he;
      if (!traceScene(pos + N * 0.008, sDir, 12.0, uUseAnyHit == 1, ht, hn, hc, he)) {
        sunVis += 1.0;
      }
    }

    if (isGround) {
      vec2 uH = (uUseQmc == 1) ? qmcR2(globalS, jit + vec2(0.41, 0.67)) : rand2(rng);
      vec3 gDir = sampleCosineHemi(vec3(0.0, 1.0, 0.0), uH);
      vec3 gOpenSky = skyColor(gDir);
      openSkyAccum += gOpenSky;
      float ht; vec3 hn, hc; float he;
      if (!traceScene(pos + vec3(0.0, 0.008, 0.0), gDir, 6.0, false, ht, hn, hc, he)) {
        giAccum += gOpenSky;
      } else if (he > 0.05) {
        giAccum += hc * (he * 0.45);
      } else {
        giAccum += hc * skyColor(hn) * 0.238; // 0.28 * 0.85; skala GI di giScale akhir
      }
      // Extra contact AO path: ray pendek (0.9 m) ke hemisfer — occlusion dekat kaki bangunan.
      vec2 uAO = (uUseQmc == 1) ? qmcR2(globalS, jit + vec2(0.83, 0.29)) : rand2(rng);
      vec3 aoDir = sampleCosineHemi(vec3(0.0, 1.0, 0.0), uAO);
      float aht; vec3 ahn, ahc; float ahe;
      if (traceScene(pos + vec3(0.0, 0.008, 0.0), aoDir, 0.9, true, aht, ahn, ahc, ahe)) {
        contactOcc += 1.0;
      }
    } else if (emissive < 0.05) {
      vec3 throughput = vec3(1.0);
      vec3 ro = pos + N * 0.008;
      vec3 cn = N;
      vec3 rad = vec3(0.0);
      for (int b = 0; b < 3; b++) {
        if (b >= uBounces) break;
        vec2 uH = (uUseQmc == 1 && b == 0) ? qmcR2(globalS, jit + vec2(0.37, 0.73)) : rand2(rng);
        vec3 rd = sampleCosineHemi(cn, uH);
        float ht; vec3 hn, hc; float he;
        if (!traceScene(ro, rd, 6.0, false, ht, hn, hc, he)) {
          rad += throughput * skyColor(rd);
          break;
        }
        if (he > 0.05) {
          rad += throughput * hc * (he * 1.4);
          break;
        }
        throughput *= hc * 0.85; // skala GI di giScale akhir
        vec3 bp = ro + rd * ht;
        float bnds = max(0.0, dot(hn, sunNorm));
        if (bnds > 0.0 && uSunIntensity > 0.01) {
          float st; vec3 sn, sc; float se;
          if (!traceScene(bp + hn * 0.008, sunNorm, 10.0, uUseAnyHit == 1, st, sn, sc, se)) {
            rad += throughput * sunCol * bnds * 0.6;
          }
        }
        // Russian Roulette sesudah bounce pertama
        if (uUseRR == 1) {
          float p = clamp(max(throughput.r, max(throughput.g, throughput.b)), 0.12, 0.95);
          if (rand2(rng).x > p) break;
          throughput /= p;
        }
        ro = bp + hn * 0.008;
        cn = hn;
      }
      // Firefly clamp
      giAccum += min(rad, vec3(4.5));
    }
  }

  sunVis /= float(spp);
  vec4 curOut;
  if (isGround) {
    // Formula bayangan ground battle2 — IDENTIK dengan jalur legacy (RGB tanpa premultiply)
    float sunNdy = max(0.0, sunNorm.y);
    vec3 openSky = (openSkyAccum / float(spp)) * giScale;
    vec3 skyContrib = (giAccum / float(spp)) * giScale;
    // Contact AO: ambient dekat kaki bangunan digelapkan.
    skyContrib *= 1.0 - 0.75 * (contactOcc / float(spp));
    float litRefLum = max(0.05, dot(sunCol * sunNdy + openSky, vec3(0.299, 0.587, 0.114)));
    vec3 totalGround = sunCol * (sunNdy * sunVis) + skyContrib;
    float lum = dot(totalGround, vec3(0.299, 0.587, 0.114));
    float alpha = clamp((1.0 - (lum / litRefLum)) * uShadowDarkness, 0.0, 1.0);
    vec3 baseShadow = vec3(0.075, 0.090, 0.130);
    curOut = alpha < 0.01 ? vec4(0.0) : vec4(baseShadow, alpha);
  } else {
    // LINEAR HDR — tonemap/gamma dilakukan pass post terpisah (sekali di akhir)
    vec3 gi = (giAccum / float(spp)) * giScale;
    float ndl = max(0.0, dot(N, sunNorm));
    vec3 col = albedo * (gi * 0.88 + sunCol * ndl * sunVis * 0.92);
    if (emissive > 0.05) col = max(col, albedo * (0.9 + emissive * 0.55));
    curOut = vec4(clamp(col, vec3(0.0), vec3(6.0)), 1.0);
  }

  if (uPassIndex > 0) {
    vec4 prev = texelFetch(uAccumTex, pix, 0);
    float w = float(spp) / float(uPrevSamples + spp);
    oColor = mix(prev, curOut, w);
  } else {
    oColor = curOut;
  }
}`;

// Multi-scale à-trous wavelet denoise (kernel B3 spline, weights normal/pos/albedo/luminance)
const ATROUS_FS = `#version 300 es
precision highp float;

uniform highp sampler2D uColorTex;
uniform highp sampler2D uPosTex;
uniform highp sampler2D uNormTex;
uniform highp sampler2D uAlbTex;
uniform int uStepSize;

out vec4 oColor;

const float K[3] = float[3](0.375, 0.25, 0.0625);

void main() {
  ivec2 pix = ivec2(gl_FragCoord.xy);
  ivec2 size = textureSize(uColorTex, 0);
  vec4 pCol = texelFetch(uColorTex, pix, 0);
  vec4 pPos = texelFetch(uPosTex, pix, 0);
  if (pPos.w < 0.5) { oColor = vec4(0.0); return; }
  // Ground/shadow pixels: alpha-nya presisi kritis untuk atlas — JANGAN dihaluskan.
  if (pPos.w > 1.5) { oColor = pCol; return; }
  vec4 pNorm = texelFetch(uNormTex, pix, 0);
  if (pNorm.w > 0.2) { oColor = pCol; return; }
  vec3 nP = normalize(pNorm.xyz);
  vec3 aP = texelFetch(uAlbTex, pix, 0).rgb;
  float lumP = dot(pCol.rgb, vec3(0.299, 0.587, 0.114));

  vec4 sum = vec4(0.0);
  float wSum = 0.0;
  bool isGround = pPos.w > 1.5;

  for (int dy = -2; dy <= 2; dy++) {
    float ky = K[abs(dy)];
    for (int dx = -2; dx <= 2; dx++) {
      ivec2 q = clamp(pix + ivec2(dx, dy) * uStepSize, ivec2(0), size - 1);
      vec4 qPos = texelFetch(uPosTex, q, 0);
      if (abs(qPos.w - pPos.w) > 0.25) continue;
      vec4 qCol = texelFetch(uColorTex, q, 0);
      float w = ky * K[abs(dx)];
      if (isGround) {
        w *= exp(-abs(pCol.a - qCol.a) / 0.25);
      } else {
        vec3 nQ = normalize(texelFetch(uNormTex, q, 0).xyz);
        vec3 aQ = texelFetch(uAlbTex, q, 0).rgb;
        float wN = pow(max(1e-5, dot(nP, nQ)), 24.0);
        float wD = exp(-abs(dot(qPos.xyz - pPos.xyz, nP)) * 16.0);
        vec3 da = aP - aQ;
        float wA = exp(-dot(da, da) * 32.0);
        float lumQ = dot(qCol.rgb, vec3(0.299, 0.587, 0.114));
        float wL = exp(-abs(lumP - lumQ) / (0.32 + 0.15 * lumP));
        w *= wN * wD * wA * wL;
      }
      sum += qCol * w;
      wSum += w;
    }
  }
  oColor = wSum > 1e-5 ? (sum / wSum) : pCol;
}`;

// Finish pass: tonemap (ACES/none) + gamma untuk pixel mesh; GROUND pass-through
// identik jalur legacy (RGB ground tidak di-gamma).
const POST_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform highp sampler2D uColTex;
uniform highp sampler2D uPosTex;
uniform float uGamma;
uniform int uToneMap;
uniform int uLayerMode; // 0=semua, 1=mesh saja (ground dikosongkan), 2=ground saja (mesh dikosongkan)
out vec4 oColor;
void main() {
  vec4 c = texture(uColTex, vUv);
  vec4 p = texture(uPosTex, vUv);
  // Mode 3: mask coverage ground (1 = ada sampel ground, 0 = mesh/kosong).
  if (uLayerMode == 3) { oColor = p.w > 1.5 ? vec4(1.0) : vec4(0.0); return; }
  if (p.w < 0.5) { oColor = vec4(0.0); return; }
  if (p.w > 1.5) {
    if (uLayerMode == 1) { oColor = vec4(0.0); return; }
    // Gamma juga berlaku ke ground shadow: alpha' = 1 - (1-alpha)^(1/gamma)
    // (konsisten dengan lum ground yang di-gamma relatif terhadap lit reference).
    float ga = clamp(c.a, 0.0, 1.0);
    ga = 1.0 - pow(1.0 - ga, 1.0 / max(0.2, uGamma));
    oColor = vec4(c.rgb, ga); return;
  }
  if (uLayerMode == 2) { oColor = vec4(0.0); return; }
  vec3 col = c.rgb;
  // Tone mapping tidak dipakai di bake (tone ada di game sebagai filter akhir).
  col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / max(0.2, uGamma)));
  oColor = vec4(col, c.a);
}`;

// GPU SSAA downsample (exact clamped Lanczos-2 / box / bilinear) — menggantikan
// readback canvasSS penuh + loop JS 17×17 di CPU.
const DOWNSAMPLE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D uSrcTex;
uniform ivec2 uSrcSize;
uniform ivec2 uOutSize;
uniform int uSS;
uniform int uFilter; // 0=lanczos, 1=box, 2=bilinear
uniform int uRad;
uniform float uWeights[17];
out vec4 oColor;
void main() {
  ivec2 op = ivec2(gl_FragCoord.xy);
  if (uSS <= 1) {
    oColor = texelFetch(uSrcTex, op, 0);
    return;
  }
  if (uFilter == 2) {
    if (uSS == 2) {
      oColor = texture(uSrcTex, gl_FragCoord.xy / vec2(uOutSize));
      return;
    }
    // High-quality tent/box filter across full uSS×uSS footprint (matches Canvas2D imageSmoothingQuality='high')
    ivec2 base = op * uSS;
    vec3 rgbSum = vec3(0.0);
    float alSum = 0.0;
    float wSum = 0.0;
    float center = (float(uSS) - 1.0) * 0.5;
    float invSpan = 1.0 / max(1.0, float(uSS) * 0.5);
    for (int dy = 0; dy < 4; dy++) {
      if (dy >= uSS) break;
      float wy = max(0.25, 1.0 - abs(float(dy) - center) * invSpan * 0.75);
      for (int dx = 0; dx < 4; dx++) {
        if (dx >= uSS) break;
        float wx = max(0.25, 1.0 - abs(float(dx) - center) * invSpan * 0.75);
        float w = wx * wy;
        vec4 s = texelFetch(uSrcTex, base + ivec2(dx, dy), 0);
        rgbSum += s.rgb * (s.a * w);
        alSum += s.a * w;
        wSum += w;
      }
    }
    float fa = wSum > 0.0 ? (alSum / wSum) : 0.0;
    if (fa > (0.5 / 255.0)) {
      oColor = vec4(clamp((rgbSum / wSum) / fa, 0.0, 1.0), clamp(fa, 0.0, 1.0));
    } else {
      oColor = vec4(0.0);
    }
    return;
  }
  if (uFilter == 1) {
    ivec2 base = op * uSS;
    vec3 rgbSum = vec3(0.0);
    float alSum = 0.0;
    for (int dy = 0; dy < 4; dy++) {
      if (dy >= uSS) break;
      for (int dx = 0; dx < 4; dx++) {
        if (dx >= uSS) break;
        vec4 s = texelFetch(uSrcTex, base + ivec2(dx, dy), 0);
        rgbSum += s.rgb * s.a;
        alSum += s.a;
      }
    }
    float inv = 1.0 / float(uSS * uSS);
    float fa = alSum * inv;
    if (fa > (0.5 / 255.0)) {
      oColor = vec4(clamp((rgbSum * inv) / fa, 0.0, 1.0), clamp(fa, 0.0, 1.0));
    } else {
      oColor = vec4(0.0);
    }
    return;
  }
  // Exact clamped Lanczos-2 (a = 2) with premultiplied alpha & anti-ringing clamp
  float cy = (float(op.y) + 0.5) * float(uSS) - 0.5;
  float cx = (float(op.x) + 0.5) * float(uSS) - 0.5;
  int iy0 = max(0, int(floor(cy)) - uRad);
  int iy1 = min(uSrcSize.y - 1, int(floor(cy)) + uRad);
  int ix0 = max(0, int(floor(cx)) - uRad);
  int ix1 = min(uSrcSize.x - 1, int(floor(cx)) + uRad);
  vec3 rgbSum = vec3(0.0);
  float alSum = 0.0;
  float wSum = 0.0;
  vec3 mn = vec3(1.0);
  vec3 mx = vec3(0.0);
  bool hasAny = false;
  int maxK = uRad * 2;
  for (int sy = 0; sy < 17; sy++) {
    int psy = iy0 + sy;
    if (psy > iy1) break;
    int kyi = clamp(int(floor(float(psy) - cy + 0.5)) + uRad, 0, maxK);
    float wy = uWeights[kyi];
    if (wy == 0.0) continue;
    for (int sx = 0; sx < 17; sx++) {
      int psx = ix0 + sx;
      if (psx > ix1) break;
      int kxi = clamp(int(floor(float(psx) - cx + 0.5)) + uRad, 0, maxK);
      float wx = uWeights[kxi];
      if (wx == 0.0) continue;
      float w = wx * wy;
      vec4 s = texelFetch(uSrcTex, ivec2(psx, psy), 0);
      float sa = s.a;
      rgbSum += s.rgb * (sa * w);
      alSum += sa * w;
      wSum += w;
      if (sa > 0.05) {
        mn = min(mn, s.rgb);
        mx = max(mx, s.rgb);
        hasAny = true;
      }
    }
  }
  if (wSum > 1e-5) {
    float fa = clamp(alSum / wSum, 0.0, 1.0);
    if (fa > 0.004) {
      vec3 rr = hasAny ? clamp((rgbSum / wSum) / fa, mn, mx) : vec3(0.0);
      oColor = vec4(rr, fa);
      return;
    }
  }
  oColor = vec4(0.0);
}`;

// GPU 3×3 unsharp mask — identik dengan resolveV4SpriteSSAA (amt = 0.45, skip a < 20).
const SHARPEN_FS = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D uSrcTex;
uniform ivec2 uSize;
out vec4 oColor;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 c = texelFetch(uSrcTex, p, 0);
  if (p.x <= 0 || p.x >= uSize.x - 1 || p.y <= 0 || p.y >= uSize.y - 1 || c.a < (19.5 / 255.0)) {
    oColor = c;
    return;
  }
  vec3 l = texelFetch(uSrcTex, p + ivec2(-1, 0), 0).rgb;
  vec3 r = texelFetch(uSrcTex, p + ivec2(1, 0), 0).rgb;
  vec3 u = texelFetch(uSrcTex, p + ivec2(0, 1), 0).rgb;
  vec3 d = texelFetch(uSrcTex, p + ivec2(0, -1), 0).rgb;
  vec3 avg = (l + r + u + d) * 0.25;
  oColor = vec4(clamp(c.rgb + (c.rgb - avg) * 0.45, 0.0, 1.0), c.a);
}`;

// GPU masked ground-shadow downscale: rata-rata alpha HANYA dari subpixel ground
// (p.w > 1.5). Output RGBA8 ukuran 1×: R = alpha, G = covered (0/255), B = 0, A = 255.
const GROUND_DOWNSCALE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D uColTex;
uniform highp sampler2D uPosTex;
uniform int uSS;
uniform float uGamma;
out vec4 oColor;
void main() {
  ivec2 op = ivec2(gl_FragCoord.xy);
  ivec2 base = op * uSS;
  float invGamma = 1.0 / max(0.2, uGamma);
  float sumA = 0.0;
  int cnt = 0;
  bool covered = false;
  for (int dy = 0; dy < 4; dy++) {
    if (dy >= uSS) break;
    for (int dx = 0; dx < 4; dx++) {
      if (dx >= uSS) break;
      ivec2 sp = base + ivec2(dx, dy);
      vec4 p = texelFetch(uPosTex, sp, 0);
      if (p.w <= 1.5) continue;
      covered = true;
      vec4 c = texelFetch(uColTex, sp, 0);
      float ga = 1.0 - pow(1.0 - clamp(c.a, 0.0, 1.0), invGamma);
      sumA += ga;
      cnt++;
    }
  }
  if (!covered) {
    oColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  float avgA = cnt > 0 ? (sumA / float(cnt)) : 0.0;
  float outA = (uSS > 1 && avgA <= (8.5 / 255.0)) ? 0.0 : avgA;
  oColor = vec4(clamp(outA, 0.0, 1.0), 1.0, 0.0, 1.0);
}`;

const DENOISE_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uColTex;
uniform sampler2D uPosTex;
uniform sampler2D uNormTex;
uniform vec2 uTexel;
out vec4 oColor;

void main() {
  vec4 c0 = texture(uColTex, vUv);
  vec4 p0 = texture(uPosTex, vUv);
  if (p0.w < 0.5) { oColor = vec4(0.0); return; }
  vec3 n0 = normalize(texture(uNormTex, vUv).xyz);
  float isGnd0 = step(1.5, p0.w);

  vec3 sumCol = c0.rgb;
  float sumA = c0.a;
  float wSum = 1.0;

  for (int x = -2; x <= 2; x++) {
    for (int y = -2; y <= 2; y++) {
      if (x == 0 && y == 0) continue;
      vec2 uv = vUv + vec2(float(x), float(y)) * uTexel;
      vec4 p1 = texture(uPosTex, uv);
      if (p1.w < 0.5) continue;
      float isGnd1 = step(1.5, p1.w);
      if (abs(isGnd0 - isGnd1) > 0.5) continue;
      vec3 n1 = normalize(texture(uNormTex, uv).xyz);
      float nw = pow(max(0.0, dot(n0, n1)), 12.0);
      float pw = exp(-length(p1.xyz - p0.xyz) * 8.0);
      float gw = exp(-float(x * x + y * y) * 0.25);
      float w = nw * pw * gw;
      vec4 c1 = texture(uColTex, uv);
      sumCol += c1.rgb * w;
      sumA += c1.a * w;
      wSum += w;
    }
  }
  oColor = vec4(sumCol / wSum, sumA / wSum);
}`;

function mkShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error('V4 PT shader error: ' + log);
  }
  return s;
}

function mkProg(gl: WebGL2RenderingContext, vSrc: string, fSrc: string): WebGLProgram {
  const vs = mkShader(gl, gl.VERTEX_SHADER, vSrc);
  const fs = mkShader(gl, gl.FRAGMENT_SHADER, fSrc);
  const p = gl.createProgram()!;
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  gl.linkProgram(p);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error('V4 PT link error: ' + gl.getProgramInfoLog(p));
  }
  return p;
}

export class V4TrianglePathTracer {
  private gl: WebGL2RenderingContext;
  private gbufProg: WebGLProgram;
  private gndProg: WebGLProgram;
  private ptProg: WebGLProgram;
  private ptBvhProg: WebGLProgram;
  private atrousProg: WebGLProgram;
  private postProg: WebGLProgram;
  private denoiseProg: WebGLProgram;
  private downsampleProg: WebGLProgram;
  private sharpenProg: WebGLProgram;
  private groundDownProg: WebGLProgram;
  private hasFloatRT: boolean;
  private gFbo: WebGLFramebuffer;
  private ptFbo: WebGLFramebuffer;
  private out1xFbo: WebGLFramebuffer;
  private groundOut1xFbo: WebGLFramebuffer;
  private pingFbo: [WebGLFramebuffer, WebGLFramebuffer];
  private posTex: WebGLTexture | null = null;
  private normTex: WebGLTexture | null = null;
  private albTex: WebGLTexture | null = null;
  private depthRb: WebGLRenderbuffer | null = null;
  private ptColTex: WebGLTexture | null = null;
  private out1xTex: WebGLTexture | null = null;
  private groundOut1xTex: WebGLTexture | null = null;
  private pingTex: [WebGLTexture | null, WebGLTexture | null] = [null, null];
  private triTex: WebGLTexture | null = null;
  private bvhNodeTex: WebGLTexture | null = null;
  private dynVao: WebGLVertexArrayObject;
  private dynVbo: WebGLBuffer;
  private dynTexVbo: WebGLBuffer;
  private lastW = 0;
  private lastH = 0;
  private lastOut1xW = 0;
  private lastOut1xH = 0;
  private groundReadScratch: Uint8Array | null = null;
  private lanczosCache = new Map<number, { rad: number; weights: Float32Array }>();
  private uniCache = new Map<WebGLProgram, Record<string, WebGLUniformLocation | null>>();
  /** BVH/texture yang SUDAH ter-upload — identitas dipakai untuk skip re-upload. */
  private uploadedTriBvh: BuiltWorldBvh | null = null;
  /** Scratch triData jalur legacy — dipakai ulang antar render (zero-GC). */
  private legacyTriScratch: Float32Array | null = null;
  /** Guard skip bufferData VBO: hash bit posed + vertCount terakhir. */
  private lastPosedHash = '';
  private lastPosedVerts = -1;
  private hasPosedUpload = false;
  /** State hasil trace terakhir untuk presentLayer() / presentDownsampled1x(). */
  private lastPresentPing = 0;
  private lastPresentW = 0;
  private lastPresentH = 0;
  private lastGamma = 1.15;
  private lastToneMap = 0;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.hasFloatRT = !!gl.getExtension('EXT_color_buffer_float');
    this.gbufProg = mkProg(gl, GBUF_VS, GBUF_FS);
    this.gndProg = mkProg(gl, GND_GBUF_VS, GND_GBUF_FS);
    this.ptProg = mkProg(gl, FULLSCREEN_VS, PT_FS);
    this.ptBvhProg = mkProg(gl, FULLSCREEN_VS, PT_BVH_FS);
    this.atrousProg = mkProg(gl, FULLSCREEN_VS, ATROUS_FS);
    this.postProg = mkProg(gl, FULLSCREEN_VS, POST_FS);
    this.denoiseProg = mkProg(gl, FULLSCREEN_VS, DENOISE_FS);
    this.downsampleProg = mkProg(gl, FULLSCREEN_VS, DOWNSAMPLE_FS);
    this.sharpenProg = mkProg(gl, FULLSCREEN_VS, SHARPEN_FS);
    this.groundDownProg = mkProg(gl, FULLSCREEN_VS, GROUND_DOWNSCALE_FS);
    this.gFbo = gl.createFramebuffer()!;
    this.ptFbo = gl.createFramebuffer()!;
    this.out1xFbo = gl.createFramebuffer()!;
    this.groundOut1xFbo = gl.createFramebuffer()!;
    this.pingFbo = [gl.createFramebuffer()!, gl.createFramebuffer()!];
    this.dynVao = gl.createVertexArray()!;
    this.dynVbo = gl.createBuffer()!;
    this.dynTexVbo = gl.createBuffer()!;
  }

  private uni(prog: WebGLProgram, name: string): WebGLUniformLocation | null {
    let m = this.uniCache.get(prog);
    if (!m) {
      m = Object.create(null) as Record<string, WebGLUniformLocation | null>;
      this.uniCache.set(prog, m);
    }
    let loc = m[name];
    if (loc === undefined) {
      loc = this.gl.getUniformLocation(prog, name);
      m[name] = loc;
    }
    return loc;
  }

  private getLanczosWeights(ss: number): { rad: number; weights: Float32Array } {
    let hit = this.lanczosCache.get(ss);
    if (hit) return hit;
    const a = 2;
    const rad = Math.min(8, Math.ceil(a * ss));
    const weights = new Float32Array(17);
    const sinc = (x: number) => (Math.abs(x) < 1e-6 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x));
    for (let k = -rad; k <= rad; k++) {
      const t = k / ss;
      weights[k + rad] = Math.abs(t) < a ? sinc(t) * sinc(t / a) : 0;
    }
    hit = { rad, weights };
    this.lanczosCache.set(ss, hit);
    return hit;
  }

  private ensureOut1xTargets(w: number, h: number): void {
    if (this.lastOut1xW === w && this.lastOut1xH === h) return;
    const gl = this.gl;
    if (this.out1xTex) gl.deleteTexture(this.out1xTex);
    if (this.groundOut1xTex) gl.deleteTexture(this.groundOut1xTex);
    const mk = () => {
      const t = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    this.out1xTex = mk();
    this.groundOut1xTex = mk();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.out1xFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.out1xTex, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.groundOut1xFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.groundOut1xTex, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.lastOut1xW = w;
    this.lastOut1xH = h;
  }

  get supported(): boolean {
    return this.hasFloatRT;
  }

  private ensureTargets(w: number, h: number): void {
    if (this.lastW === w && this.lastH === h) return;
    const gl = this.gl;
    for (const t of [this.posTex, this.normTex, this.albTex, this.ptColTex, this.pingTex[0], this.pingTex[1]]) {
      if (t) gl.deleteTexture(t);
    }
    if (this.depthRb) gl.deleteRenderbuffer(this.depthRb);

    const mkFloatTex = (internal: number, type: number, filter: number) => {
      const t = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, gl.RGBA, type, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };

    this.posTex = mkFloatTex(gl.RGBA32F, gl.FLOAT, gl.NEAREST);
    this.normTex = mkFloatTex(gl.RGBA16F, gl.HALF_FLOAT, gl.NEAREST);
    this.albTex = mkFloatTex(gl.RGBA8, gl.UNSIGNED_BYTE, gl.NEAREST);
    this.ptColTex = mkFloatTex(gl.RGBA8, gl.UNSIGNED_BYTE, gl.LINEAR);
    this.pingTex[0] = mkFloatTex(gl.RGBA16F, gl.HALF_FLOAT, gl.NEAREST);
    this.pingTex[1] = mkFloatTex(gl.RGBA16F, gl.HALF_FLOAT, gl.NEAREST);
    this.depthRb = gl.createRenderbuffer()!;
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.depthRb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.gFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.posTex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, this.normTex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT2, gl.TEXTURE_2D, this.albTex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.depthRb);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2]);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.ptFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.ptColTex, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);

    for (let i = 0; i < 2; i++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.pingFbo[i]);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.pingTex[i], 0);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.lastW = w;
    this.lastH = h;
  }

  /**
   * Trace the already-posed triangles (interleaved 13 floats/vertex: pos3, norm3, col3, mat4).
   * Writes final RGBA directly to the currently bound default framebuffer (canvas).
   * `bvhFlags` mengaktifkan jalur BVH + optimasi (port voxelgenerator-v4-bvh).
   */
  renderPT(
    posedInterleaved: Float32Array,
    vertCount: number,
    boundsMin: [number, number, number],
    boundsMax: [number, number, number],
    params: V4PTParams
  ): void {
    const gl = this.gl;
    const { wSS, hSS } = params;
    this.ensureTargets(wSS, hSS);

    const triCount = Math.floor(vertCount / 3);
    // Default BVH ON (port voxelgenerator-v4-bvh) — matikan via panel popup ⚙ BVH.
    const flags = params.bvhFlags ?? DEFAULT_V4_BVH_FLAGS;
    const useBvh = flags.bvhEnabled && triCount > 0;
    // Ryan 23 Des: ukuran sel bolong kanopi — default ½ voxel (0.05 m @ voxel 10 cm)
    const voxelCm = Math.max(0.0005, params.voxelCm ?? 0.05);

    // Hash konten posed SEKALI — dipakai guard VBO skip & kunci cache BVH.
    const posedHash = hashPosedBits(posedInterleaved, vertCount);

    let triTexW = 1024;
    let triTexH = 1;
    let triData: Float32Array;
    let bvh: BuiltWorldBvh | null = null;

    if (useBvh) {
      const flagsKey = `${flags.splitMethod}|${Math.max(1, Math.min(16, Math.round(flags.leafSize)))}|${flags.pack3Texels ? 1 : 0}`;
      const cacheKey = `${posedHash}#${flagsKey}`;
      bvh = bvhCacheGet(cacheKey);
      if (!bvh) {
        bvh = buildWorldBvhFromPosed(posedInterleaved, vertCount, {
          splitMethod: flags.splitMethod,
          leafSize: flags.leafSize,
          pack3Texels: flags.pack3Texels,
        });
        // Cache hanya untuk mesh "sedang" — mesh ekstra besar tidak ditahan di RAM.
        if (triCount <= BVH_CACHE_MAX_TRIS) bvhCachePut(cacheKey, bvh);
      }
      triTexW = BVH_TEX_WIDTH;
      triTexH = bvh.triTexH;
      triData = bvh.triData;
    } else {
      const texelsNeeded = triCount * 4;
      triTexH = Math.max(1, Math.ceil(texelsNeeded / triTexW));
      // Scratch legacy dipakai ulang (grow-only) — tidak ada alokasi MB per render.
      if (!this.legacyTriScratch || this.legacyTriScratch.length < triTexW * triTexH * 4) {
        this.legacyTriScratch = new Float32Array(triTexW * triTexH * 4);
      }
      triData = this.legacyTriScratch;
      for (let i = 0; i < triCount; i++) {
        const a = i * 3 * 13;
        const b = (i * 3 + 1) * 13;
        const c = (i * 3 + 2) * 13;
        const o = i * 16;
        const v0x = posedInterleaved[a], v0y = posedInterleaved[a + 1], v0z = posedInterleaved[a + 2];
        triData[o] = v0x; triData[o + 1] = v0y; triData[o + 2] = v0z; triData[o + 3] = posedInterleaved[a + 9];
        triData[o + 4] = posedInterleaved[b] - v0x;
        triData[o + 5] = posedInterleaved[b + 1] - v0y;
        triData[o + 6] = posedInterleaved[b + 2] - v0z;
        triData[o + 7] = posedInterleaved[a + 10];
        triData[o + 8] = posedInterleaved[c] - v0x;
        triData[o + 9] = posedInterleaved[c + 1] - v0y;
        triData[o + 10] = posedInterleaved[c + 2] - v0z;
        triData[o + 11] = posedInterleaved[a + 11];
        triData[o + 12] = (posedInterleaved[a + 6] + posedInterleaved[b + 6] + posedInterleaved[c + 6]) / 3;
        triData[o + 13] = (posedInterleaved[a + 7] + posedInterleaved[b + 7] + posedInterleaved[c + 7]) / 3;
        triData[o + 14] = (posedInterleaved[a + 8] + posedInterleaved[b + 8] + posedInterleaved[c + 8]) / 3;
        // Ryan 23 Des: alpha noise kanopi (mat.w; negatif = kaca → dither di-skip shader)
        triData[o + 15] = posedInterleaved[a + 12];
      }
    }

    if (!this.triTex) {
      this.triTex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, this.triTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    // Guard perubahan: bit geometry posed + BVH ter-upload.
    const posedChanged = !this.hasPosedUpload || this.lastPosedHash !== posedHash || this.lastPosedVerts !== vertCount;
    // Skip re-upload texture bila BVH/geometry identik dengan render sebelumnya —
    // texture RGBA32F besar tidak disentuh GPU lagi (hemat bandwidth & memori).
    // Mode BVH→legacy (atau sebaliknya) mengubah layout triData → paksa upload.
    const triUploadChanged = useBvh
      ? this.uploadedTriBvh !== bvh
      : posedChanged || this.uploadedTriBvh !== null;
    if (triUploadChanged) {
      gl.bindTexture(gl.TEXTURE_2D, this.triTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, triTexW, triTexH, 0, gl.RGBA, gl.FLOAT, triData);
    }

    if (useBvh && bvh && triUploadChanged) {
      if (!this.bvhNodeTex) {
        this.bvhNodeTex = gl.createTexture()!;
        gl.bindTexture(gl.TEXTURE_2D, this.bvhNodeTex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      } else {
        gl.bindTexture(gl.TEXTURE_2D, this.bvhNodeTex);
      }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, BVH_TEX_WIDTH, bvh.nodeTexH, 0, gl.RGBA, gl.FLOAT, bvh.nodeData);
    }
    this.uploadedTriBvh = useBvh ? bvh : null;

    // Upload posed mesh VBO — dilewati bila bit geometry identik (frame statis,
    // prop tanpa animasi, ruin V4): konten buffer sudah benar di GPU.
    gl.bindVertexArray(this.dynVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dynVbo);
    if (posedChanged) {
      gl.bufferData(gl.ARRAY_BUFFER, posedInterleaved, gl.DYNAMIC_DRAW);
      this.lastPosedHash = posedHash;
      this.lastPosedVerts = vertCount;
      this.hasPosedUpload = true;
    }
    const stride = 13 * 4;
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 3 * 4);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 6 * 4);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 9 * 4);
    const useProcTex = !!(params.procTexArray && params.posedTex && params.posedTex.length >= vertCount * 10);
    if (useProcTex) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.dynTexVbo);
      gl.bufferData(gl.ARRAY_BUFFER, params.posedTex!, gl.DYNAMIC_DRAW);
      const tStride = 10 * 4;
      gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, tStride, 0);
      gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 3, gl.FLOAT, false, tStride, 4 * 4);
      gl.enableVertexAttribArray(6); gl.vertexAttribPointer(6, 3, gl.FLOAT, false, tStride, 7 * 4);
    } else {
      gl.disableVertexAttribArray(4);
      gl.disableVertexAttribArray(5);
      gl.disableVertexAttribArray(6);
      gl.vertexAttrib4f(4, 0, 1, 0, 0);
      gl.vertexAttrib3f(5, 0, 0, 0);
      gl.vertexAttrib3f(6, 0, 1, 0);
    }

    // Pass 1: G-Buffer (ground catcher + mesh)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.gFbo);
    gl.viewport(0, 0, wSS, hSS);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    if (!params.noGroundShadow) {
      const gRad = Math.max(2.5, Math.hypot(boundsMax[0] - boundsMin[0], boundsMax[2] - boundsMin[2]) * 1.8);
      gl.useProgram(this.gndProg);
      gl.uniform2f(this.uni(this.gndProg, 'uViewport'), wSS, hSS);
      gl.uniform1f(this.uni(this.gndProg, 'uScale'), params.scaleSS);
      gl.uniform2f(this.uni(this.gndProg, 'uCenter'), params.centerSS[0], params.centerSS[1]);
      gl.uniform1f(this.uni(this.gndProg, 'uRadius'), gRad);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    if (!params.groundAlphaOnly) {
      gl.useProgram(this.gbufProg);
      gl.uniform2f(this.uni(this.gbufProg, 'uViewport'), wSS, hSS);
      gl.uniform1f(this.uni(this.gbufProg, 'uScale'), params.scaleSS);
      gl.uniform2f(this.uni(this.gbufProg, 'uCenter'), params.centerSS[0], params.centerSS[1]);
      gl.uniform1f(this.uni(this.gbufProg, 'uDepthScale'), params.depthScale);
      gl.uniform1f(this.uni(this.gbufProg, 'uVoxelCm'), voxelCm);
      gl.uniform1i(this.uni(this.gbufProg, 'uUseProcTex'), useProcTex ? 1 : 0);
      if (useProcTex && params.procTexArray) {
        gl.activeTexture(gl.TEXTURE4);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, params.procTexArray);
        gl.uniform1i(this.uni(this.gbufProg, 'uTexArray'), 4);
        gl.activeTexture(gl.TEXTURE0);
      }
      gl.bindVertexArray(this.dynVao);
      gl.drawArrays(gl.TRIANGLES, 0, vertCount);
      gl.bindVertexArray(null);
    }

    if (!useBvh) {
      // ---- LEGACY PATH (brute-force) ----
      gl.bindFramebuffer(gl.FRAMEBUFFER, params.denoise ? this.ptFbo : null);
      gl.viewport(0, 0, wSS, hSS);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.useProgram(this.ptProg);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.posTex);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.normTex);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.albTex);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.triTex);
      gl.uniform1i(this.uni(this.ptProg, 'uPosTex'), 0);
      gl.uniform1i(this.uni(this.ptProg, 'uNormTex'), 1);
      gl.uniform1i(this.uni(this.ptProg, 'uAlbTex'), 2);
      gl.uniform1i(this.uni(this.ptProg, 'uTriTex'), 3);
      gl.uniform1i(this.uni(this.ptProg, 'uTriCount'), triCount);
      gl.uniform1i(this.uni(this.ptProg, 'uTriTexW'), triTexW);
      gl.uniform3f(this.uni(this.ptProg, 'uSunDir'), params.sunDir[0], params.sunDir[1], params.sunDir[2]);
      gl.uniform1f(this.uni(this.ptProg, 'uSunIntensity'), params.sunIntensity);
      gl.uniform1f(this.uni(this.ptProg, 'uAmbientIntensity'), params.ambientIntensity);
      gl.uniform1f(this.uni(this.ptProg, 'uSunSoft'), params.sunSoftness);
      gl.uniform1f(this.uni(this.ptProg, 'uGiStrength'), params.giStrength);
      const gCol = params.groundColor ?? [0.55, 0.50, 0.44];
      const gStr = Math.max(0, Math.min(1, params.groundBounceStrength ?? 1));
      gl.uniform1f(this.uni(this.ptProg, 'uShadowDarkness'), params.shadowDarkness ?? 1);
      gl.uniform3f(this.uni(this.ptProg, 'uGroundColor'), gCol[0], gCol[1], gCol[2]);
      gl.uniform1f(this.uni(this.ptProg, 'uGroundBounceStrength'), gStr);
      gl.uniform1i(this.uni(this.ptProg, 'uSpp'), params.spp);
      gl.uniform1i(this.uni(this.ptProg, 'uBounces'), params.bounces);
      gl.uniform1f(this.uni(this.ptProg, 'uGamma'), params.gamma ?? 1.15);
      gl.uniform1i(this.uni(this.ptProg, 'uToneMap'), params.toneMap === 'classic' ? 1 : 0);
      gl.uniform3f(this.uni(this.ptProg, 'uBoundsMin'), boundsMin[0], boundsMin[1], boundsMin[2]);
      gl.uniform3f(this.uni(this.ptProg, 'uBoundsMax'), boundsMax[0], boundsMax[1], boundsMax[2]);
      gl.uniform1f(this.uni(this.ptProg, 'uVoxelCm'), voxelCm);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      if (params.denoise) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, wSS, hSS);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(this.denoiseProg);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.ptColTex);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.posTex);
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.normTex);
        gl.uniform1i(this.uni(this.denoiseProg, 'uColTex'), 0);
        gl.uniform1i(this.uni(this.denoiseProg, 'uPosTex'), 1);
        gl.uniform1i(this.uni(this.denoiseProg, 'uNormTex'), 2);
        gl.uniform2f(this.uni(this.denoiseProg, 'uTexel'), 1 / wSS, 1 / hSS);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      return;
    }

    // ---- BVH PATH: progressive ping-pong trace + à-trous + post ----
    const totalSpp = Math.max(1, Math.min(64, params.spp));
    const batch = flags!.progressive ? Math.max(1, Math.min(16, Math.round(flags!.samplesPerPass))) : totalSpp;
    const passes = Math.max(1, Math.ceil(totalSpp / batch));
    let activePing = 0;
    let doneSpp = 0;

    gl.useProgram(this.ptBvhProg);
    gl.bindVertexArray(this.dynVao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.posTex);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.normTex);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.albTex);
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.triTex);
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, this.bvhNodeTex);

    gl.uniform1i(this.uni(this.ptBvhProg, 'uPosTex'), 0);
    gl.uniform1i(this.uni(this.ptBvhProg, 'uNormTex'), 1);
    gl.uniform1i(this.uni(this.ptBvhProg, 'uAlbTex'), 2);
    gl.uniform1i(this.uni(this.ptBvhProg, 'uAccumTex'), 3);
    gl.uniform1i(this.uni(this.ptBvhProg, 'uTriTex'), 4);
    gl.uniform1i(this.uni(this.ptBvhProg, 'uBvhNodeTex'), 5);
    gl.uniform1i(this.uni(this.ptBvhProg, 'uTriCount'), bvh!.triCount);
    gl.uniform1i(this.uni(this.ptBvhProg, 'uPack3'), flags!.pack3Texels ? 1 : 0);
    gl.uniform1i(this.uni(this.ptBvhProg, 'uBounces'), params.bounces);
    gl.uniform1i(this.uni(this.ptBvhProg, 'uUseQmc'), flags!.qmcR2 ? 1 : 0);
    gl.uniform1i(this.uni(this.ptBvhProg, 'uUseRR'), flags!.russianRoulette ? 1 : 0);
    gl.uniform1i(this.uni(this.ptBvhProg, 'uUseAnyHit'), flags!.shadowAnyHit ? 1 : 0);
    gl.uniform3f(this.uni(this.ptBvhProg, 'uSunDir'), params.sunDir[0], params.sunDir[1], params.sunDir[2]);
    gl.uniform1f(this.uni(this.ptBvhProg, 'uSunIntensity'), params.sunIntensity);
    gl.uniform1f(this.uni(this.ptBvhProg, 'uAmbientIntensity'), params.ambientIntensity);
    gl.uniform1f(this.uni(this.ptBvhProg, 'uSunSoft'), params.sunSoftness);
    gl.uniform1f(this.uni(this.ptBvhProg, 'uGiStrength'), params.giStrength);
    const gColBvh = params.groundColor ?? [0.55, 0.50, 0.44];
    const gStrBvh = Math.max(0, Math.min(1, params.groundBounceStrength ?? 1));
    gl.uniform1f(this.uni(this.ptBvhProg, 'uShadowDarkness'), params.shadowDarkness ?? 1);
    gl.uniform3f(this.uni(this.ptBvhProg, 'uGroundColor'), gColBvh[0], gColBvh[1], gColBvh[2]);
    gl.uniform1f(this.uni(this.ptBvhProg, 'uGroundBounceStrength'), gStrBvh);
    gl.uniform3f(this.uni(this.ptBvhProg, 'uTriMin'), bvh!.triMin[0], bvh!.triMin[1], bvh!.triMin[2]);
    gl.uniform3f(this.uni(this.ptBvhProg, 'uTriMax'), bvh!.triMax[0], bvh!.triMax[1], bvh!.triMax[2]);
    gl.uniform1f(this.uni(this.ptBvhProg, 'uVoxelCm'), voxelCm);

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);

    const uPassIndex = this.uni(this.ptBvhProg, 'uPassIndex');
    const uSamplesPerPass = this.uni(this.ptBvhProg, 'uSamplesPerPass');
    const uPrevSamples = this.uni(this.ptBvhProg, 'uPrevSamples');
    for (let pIdx = 0; pIdx < passes; pIdx++) {
      const dst = pIdx % 2;
      const src = 1 - dst;
      const curSpp = pIdx === passes - 1 ? totalSpp - doneSpp : batch;

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.pingFbo[dst]);
      gl.viewport(0, 0, wSS, hSS);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, this.pingTex[src]);
      gl.uniform1i(uPassIndex, pIdx);
      gl.uniform1i(uSamplesPerPass, curSpp);
      gl.uniform1i(uPrevSamples, doneSpp);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      activePing = dst;
      doneSpp += curSpp;
    }

    // À-trous wavelet 4-pass (steps 1,2,4,8) atau single-pass bilateral — dalam ruang linear HDR
    if (params.denoise) {
      const steps = flags!.atrousDenoise ? [1, 2, 4, 8] : [1];
      gl.useProgram(this.atrousProg);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.posTex);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.normTex);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.albTex);
      gl.uniform1i(this.uni(this.atrousProg, 'uColorTex'), 0);
      gl.uniform1i(this.uni(this.atrousProg, 'uPosTex'), 1);
      gl.uniform1i(this.uni(this.atrousProg, 'uNormTex'), 2);
      gl.uniform1i(this.uni(this.atrousProg, 'uAlbTex'), 3);
      const uStep = this.uni(this.atrousProg, 'uStepSize');
      for (const step of steps) {
        const dst = 1 - activePing;
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.pingFbo[dst]);
        gl.viewport(0, 0, wSS, hSS);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.pingTex[activePing]);
        gl.uniform1i(uStep, step);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        activePing = dst;
      }
    }

    // Simpan state untuk presentLayer() / presentDownsampled1x().
    this.lastPresentPing = activePing;
    this.lastPresentW = wSS;
    this.lastPresentH = hSS;
    this.lastGamma = params.gamma ?? 1.15;
    this.lastToneMap = params.toneMap === 'classic' ? 1 : 0;
    if (params.captureGroundLayer || params.skipFinalPost) {
      // Caller akan memanggil presentLayer() atau presentDownsampled1x() dari hasil trace ini.
      return;
    }

    // Finish pass: tonemap + gamma → target yang dibound caller (canvas/FBO atlas)
    gl.bindFramebuffer(gl.FRAMEBUFFER, params.denoise ? null : this.ptFbo);
    gl.viewport(0, 0, wSS, hSS);
    gl.clearColor(0, 0, 0, 0);
    if (!params.denoise) gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.postProg);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.pingTex[activePing]);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.posTex);
    gl.uniform1i(this.uni(this.postProg, 'uColTex'), 0);
    gl.uniform1i(this.uni(this.postProg, 'uPosTex'), 1);
    gl.uniform1f(this.uni(this.postProg, 'uGamma'), params.gamma ?? 1.15);
    gl.uniform1i(this.uni(this.postProg, 'uToneMap'), params.toneMap === 'classic' ? 1 : 0);
    gl.uniform1i(this.uni(this.postProg, 'uLayerMode'), 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Present hasil trace terakhir ke canvas terikat (mode: 0=semua, 1=mesh saja, 2=ground saja, 3=mask ground). */
  presentLayer(mode: number): boolean {
    if (this.lastPresentW <= 0 || this.lastPresentH <= 0) return false;
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.lastPresentW, this.lastPresentH);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.postProg);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.pingTex[this.lastPresentPing]);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.posTex);
    gl.uniform1i(this.uni(this.postProg, 'uColTex'), 0);
    gl.uniform1i(this.uni(this.postProg, 'uPosTex'), 1);
    gl.uniform1f(this.uni(this.postProg, 'uGamma'), this.lastGamma);
    gl.uniform1i(this.uni(this.postProg, 'uToneMap'), this.lastToneMap);
    gl.uniform1i(this.uni(this.postProg, 'uLayerMode'), mode);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }

  /**
   * GPU post + exact SSAA downsample (Lanczos-2/box/bilinear) + optional 3×3 sharpen
   * langsung ke default canvas ukuran `w1x × h1x`. Zero readback `wSS × hSS`, zero loop CPU!
   */
  presentDownsampled1x(
    w1x: number,
    h1x: number,
    ss: number,
    aaFilter: 'lanczos' | 'box' | 'bilinear',
    sharpen: boolean,
    layerMode = 1,
  ): boolean {
    if (this.lastPresentW <= 0 || this.lastPresentH <= 0) return false;
    const gl = this.gl;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);

    // 1. Render POST_FS (gamma) at SS into RGBA8 ptColTex (matches canvasSS 8-bit values)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.ptFbo);
    gl.viewport(0, 0, this.lastPresentW, this.lastPresentH);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.postProg);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.pingTex[this.lastPresentPing]);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.posTex);
    gl.uniform1i(this.uni(this.postProg, 'uColTex'), 0);
    gl.uniform1i(this.uni(this.postProg, 'uPosTex'), 1);
    gl.uniform1f(this.uni(this.postProg, 'uGamma'), this.lastGamma);
    gl.uniform1i(this.uni(this.postProg, 'uToneMap'), this.lastToneMap);
    gl.uniform1i(this.uni(this.postProg, 'uLayerMode'), layerMode);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 2. Downsample directly to canvas (or to out1xFbo if sharpen pass follows)
    if (sharpen) {
      this.ensureOut1xTargets(w1x, h1x);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.out1xFbo);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    gl.viewport(0, 0, w1x, h1x);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.downsampleProg);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.ptColTex);
    gl.uniform1i(this.uni(this.downsampleProg, 'uSrcTex'), 0);
    gl.uniform2i(this.uni(this.downsampleProg, 'uSrcSize'), this.lastPresentW, this.lastPresentH);
    gl.uniform2i(this.uni(this.downsampleProg, 'uOutSize'), w1x, h1x);
    gl.uniform1i(this.uni(this.downsampleProg, 'uSS'), ss);
    const filterCode = aaFilter === 'lanczos' ? 0 : aaFilter === 'box' ? 1 : 2;
    gl.uniform1i(this.uni(this.downsampleProg, 'uFilter'), filterCode);
    const { rad, weights } = this.getLanczosWeights(Math.max(1, ss));
    gl.uniform1i(this.uni(this.downsampleProg, 'uRad'), rad);
    gl.uniform1fv(this.uni(this.downsampleProg, 'uWeights'), weights);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 3. Optional 3×3 unsharp mask directly to canvas
    if (sharpen) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w1x, h1x);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(this.sharpenProg);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.out1xTex);
      gl.uniform1i(this.uni(this.sharpenProg, 'uSrcTex'), 0);
      gl.uniform2i(this.uni(this.sharpenProg, 'uSize'), w1x, h1x);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    return true;
  }

  /**
   * Downscale layer ground shadow + coverage mask langsung di GPU ke ukuran 1×,
   * lalu readPixels HANYA w1x×h1x (16× lebih kecil di ss=4). Mengembalikan array
   * top-down 1-byte/piksel `alpha` & `covered` (zero canvas/ImageData allocation).
   */
  readGroundLayer1x(w1x: number, h1x: number, ss: number): { alpha: Uint8Array; covered: Uint8Array } | null {
    if (this.lastPresentW <= 0 || this.lastPresentH <= 0) return null;
    const gl = this.gl;
    this.ensureOut1xTargets(w1x, h1x);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.groundOut1xFbo);
    gl.viewport(0, 0, w1x, h1x);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(this.groundDownProg);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.pingTex[this.lastPresentPing]);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.posTex);
    gl.uniform1i(this.uni(this.groundDownProg, 'uColTex'), 0);
    gl.uniform1i(this.uni(this.groundDownProg, 'uPosTex'), 1);
    gl.uniform1i(this.uni(this.groundDownProg, 'uSS'), Math.max(1, ss));
    gl.uniform1f(this.uni(this.groundDownProg, 'uGamma'), this.lastGamma);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    const nPix = w1x * h1x;
    const needed = nPix * 4;
    if (!this.groundReadScratch || this.groundReadScratch.length < needed) {
      this.groundReadScratch = new Uint8Array(needed);
    }
    const buf = this.groundReadScratch;
    gl.readPixels(0, 0, w1x, h1x, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // Flip Y from WebGL bottom-up to Canvas2D top-down into compact 1-byte arrays.
    const alpha = new Uint8Array(nPix);
    const covered = new Uint8Array(nPix);
    for (let y = 0; y < h1x; y++) {
      const srcRow = (h1x - 1 - y) * w1x * 4;
      const dstRow = y * w1x;
      for (let x = 0; x < w1x; x++) {
        const si = srcRow + x * 4;
        const cov = buf[si + 1];
        if (cov > 0) {
          covered[dstRow + x] = 1;
          alpha[dstRow + x] = buf[si];
        }
      }
    }
    return { alpha, covered };
  }
}
