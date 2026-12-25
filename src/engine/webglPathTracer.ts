import {
  BakeSettings,
  BakeStats,
  VIEW_VEC,
  VOXEL_8_ANGLES,
  VoxelAsset,
} from './types';
import {
  CompiledAsset,
  ModelVolume,
  PreparedPart,
  buildModelSpaceVolume,
  computeSpriteBounds,
  getCompiledAsset,
  getSunVector,
  resolvePartTransforms,
  rotMatXYZ,
} from './voxelCompiler';

const GBUF_VOXEL_VS = `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in uvec2 aFace;

uniform highp sampler2D uPartMatTex;
uniform mat3 uYawMat;
uniform vec3 uViewVec;
uniform vec2 uBufSize;
uniform vec2 uDepthRange;
uniform float uOriginX;
uniform float uGroundY;
uniform float uSc;
uniform float uSS;
uniform float uMargin;

out vec3 vModelPos;
out vec3 vModelNorm;
out float vDepth;
flat out uint vPalId;

const vec3 FACE_N[6] = vec3[6](
  vec3(0.0, 1.0, 0.0),
  vec3(0.0, 0.0, 1.0),
  vec3(0.0, 0.0, -1.0),
  vec3(1.0, 0.0, 0.0),
  vec3(-1.0, 0.0, 0.0),
  vec3(0.0, -1.0, 0.0)
);

const vec3 FACE_C0[6] = vec3[6](
  vec3(-0.5, 0.5, -0.5),
  vec3(-0.5, -0.5, 0.5),
  vec3(0.5, -0.5, -0.5),
  vec3(0.5, -0.5, 0.5),
  vec3(-0.5, -0.5, -0.5),
  vec3(-0.5, -0.5, 0.5)
);
const vec3 FACE_C1[6] = vec3[6](
  vec3(0.5, 0.5, -0.5),
  vec3(0.5, -0.5, 0.5),
  vec3(-0.5, -0.5, -0.5),
  vec3(0.5, -0.5, -0.5),
  vec3(-0.5, -0.5, 0.5),
  vec3(0.5, -0.5, 0.5)
);
const vec3 FACE_C2[6] = vec3[6](
  vec3(0.5, 0.5, 0.5),
  vec3(0.5, 0.5, 0.5),
  vec3(-0.5, 0.5, -0.5),
  vec3(0.5, 0.5, -0.5),
  vec3(-0.5, 0.5, 0.5),
  vec3(0.5, -0.5, -0.5)
);
const vec3 FACE_C3[6] = vec3[6](
  vec3(-0.5, 0.5, 0.5),
  vec3(-0.5, 0.5, 0.5),
  vec3(0.5, 0.5, -0.5),
  vec3(0.5, 0.5, 0.5),
  vec3(-0.5, 0.5, -0.5),
  vec3(-0.5, -0.5, -0.5)
);

void main() {
  uint x = aFace.x & 1023u;
  uint y = (aFace.x >> 10u) & 1023u;
  uint z = (aFace.x >> 20u) & 1023u;
  uint palId = aFace.y & 4095u;
  uint faceIdx = (aFace.y >> 12u) & 7u;
  uint partIdx = (aFace.y >> 15u) & 4095u;

  vec4 r0 = texelFetch(uPartMatTex, ivec2(0, int(partIdx)), 0);
  vec4 r1 = texelFetch(uPartMatTex, ivec2(1, int(partIdx)), 0);
  vec4 r2 = texelFetch(uPartMatTex, ivec2(2, int(partIdx)), 0);
  vec4 off = texelFetch(uPartMatTex, ivec2(3, int(partIdx)), 0);

  mat3 M = mat3(
    r0.x, r1.x, r2.x,
    r0.y, r1.y, r2.y,
    r0.z, r1.z, r2.z
  );
  vec3 T = vec3(r0.w, r1.w, r2.w);

  vec3 ln = FACE_N[faceIdx];
  vec3 modelNorm = normalize(M * ln);
  vec3 worldNorm = uYawMat * modelNorm;
  if (dot(worldNorm, uViewVec) <= 0.002) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  int cid = (gl_VertexID == 0) ? 0 : (gl_VertexID == 1) ? 1 : (gl_VertexID == 2) ? 3 : 2;
  vec3 lc = (cid == 0) ? FACE_C0[faceIdx] : (cid == 1) ? FACE_C1[faceIdx] : (cid == 2) ? FACE_C2[faceIdx] : FACE_C3[faceIdx];
  vec3 localPos = off.xyz + vec3(float(x), float(y), float(z)) + lc;
  vec3 modelPos = M * localPos + T;
  vec3 worldPos = uYawMat * modelPos;

  float px = worldPos.x - worldPos.z;
  float py = (worldPos.x + worldPos.z) * 0.5 - worldPos.y;
  float sx = uOriginX * uSS + uMargin + px * uSc;
  float sy = uGroundY * uSS + uMargin + py * uSc;

  float depth = dot(worldPos, uViewVec);
  float ndcX = (sx / uBufSize.x) * 2.0 - 1.0;
  float ndcY = 1.0 - (sy / uBufSize.y) * 2.0;
  float ndcZ = 1.0 - 2.0 * clamp((depth - uDepthRange.x) / max(0.001, uDepthRange.y - uDepthRange.x), 0.0, 1.0);

  vModelPos = modelPos;
  vModelNorm = modelNorm;
  vDepth = depth;
  vPalId = palId;
  gl_Position = vec4(ndcX, ndcY, clamp(ndcZ, -0.999, 0.999), 1.0);
}
`;

const GBUF_VOXEL_FS = `#version 300 es
precision highp float;

uniform highp sampler2D uPaletteTex;

in vec3 vModelPos;
in vec3 vModelNorm;
in float vDepth;
flat in uint vPalId;

layout(location = 0) out vec4 oPos;
layout(location = 1) out vec4 oNorm;
layout(location = 2) out vec4 oAlbedo;

void main() {
  vec4 p0 = texelFetch(uPaletteTex, ivec2(int(vPalId), 0), 0);
  vec4 p1 = texelFetch(uPaletteTex, ivec2(int(vPalId), 1), 0);
  float isLight = p1.z;
  float glow = p1.y;
  float spec = p1.x;
  float encodedMat = (isLight > 0.5) ? clamp(0.5 + glow * 0.1, 0.52, 1.0) : clamp(spec * 0.45, 0.0, 0.45);
  oPos = vec4(vModelPos, 1.0);
  oNorm = vec4(normalize(vModelNorm), vDepth);
  oAlbedo = vec4(p0.rgb, encodedMat);
}
`;

const GBUF_GROUND_VS = `#version 300 es
precision highp float;

uniform mat3 uInvYawMat;
uniform vec3 uViewVec;
uniform vec4 uGroundRect; // minX, maxX, minZ, maxZ
uniform vec2 uBufSize;
uniform vec2 uDepthRange;
uniform float uOriginX;
uniform float uGroundY;
uniform float uSc;
uniform float uSS;
uniform float uMargin;

out vec3 vModelPos;
out float vDepth;

void main() {
  int cid = gl_VertexID;
  float wx = (cid == 0 || cid == 2) ? uGroundRect.x : uGroundRect.y;
  float wz = (cid == 0 || cid == 1) ? uGroundRect.z : uGroundRect.w;
  vec3 worldPos = vec3(wx, -0.002, wz);
  vModelPos = uInvYawMat * worldPos;
  float px = worldPos.x - worldPos.z;
  float py = (worldPos.x + worldPos.z) * 0.5 - worldPos.y;
  float sx = uOriginX * uSS + uMargin + px * uSc;
  float sy = uGroundY * uSS + uMargin + py * uSc;
  float depth = dot(worldPos, uViewVec);
  float ndcX = (sx / uBufSize.x) * 2.0 - 1.0;
  float ndcY = 1.0 - (sy / uBufSize.y) * 2.0;
  float ndcZ = 1.0 - 2.0 * clamp((depth - uDepthRange.x) / max(0.001, uDepthRange.y - uDepthRange.x), 0.0, 1.0);
  vDepth = depth;
  gl_Position = vec4(ndcX, ndcY, clamp(ndcZ, -0.999, 0.999), 1.0);
}
`;

const GBUF_GROUND_FS = `#version 300 es
precision highp float;

in vec3 vModelPos;
in float vDepth;

layout(location = 0) out vec4 oPos;
layout(location = 1) out vec4 oNorm;
layout(location = 2) out vec4 oAlbedo;

void main() {
  oPos = vec4(vModelPos, 2.0);
  oNorm = vec4(0.0, 1.0, 0.0, vDepth);
  oAlbedo = vec4(1.0, 1.0, 1.0, 0.0);
}
`;

const FULLSCREEN_VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  float x = float((gl_VertexID & 1) << 2) - 1.0;
  float y = float((gl_VertexID & 2) << 1) - 1.0;
  vUv = vec2(x, y) * 0.5 + 0.5;
  gl_Position = vec4(x, y, 0.0, 1.0);
}
`;

const PATHTRACE_FS = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler3D;

uniform highp sampler2D uPosTex;
uniform highp sampler2D uNormTex;
uniform highp sampler2D uAlbedoTex;
uniform highp sampler2D uAccumTex;
uniform usampler3D uVoxelTex;
uniform usampler3D uBrickTex;
uniform highp sampler2D uPaletteTex;
uniform highp sampler2D uLightTex;

uniform ivec3 uGridMin;
uniform ivec3 uGridSize;
uniform ivec3 uBrickSize;
uniform vec3 uSunDir;
uniform vec3 uViewDirModel;
uniform float uSunIntensity;
uniform float uAmbientIntensity;
uniform float uMaxDomeDist;
uniform float uSunSoftness;
uniform float uGiStrength;
uniform float uSpecStrength;
uniform int uBounces;
uniform int uSamplesPerPass;
uniform int uPassIndex;
uniform int uTotalSamples;
uniform int uAoMode;       // 0=off, 1=analytic, 2=ray/path
uniform int uShadowMode;   // 0=dome+sun, 1=sun only
uniform int uEmissiveGI;
uniform int uLightCount;

out vec4 oColor;

// PCG hash for clean spatial jitter
uint hash3(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  return v.x;
}

vec2 rand2(inout uint state) {
  state = state * 747796405u + 2891336453u;
  uint word1 = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  word1 = (word1 >> 22u) ^ word1;
  state = state * 747796405u + 2891336453u;
  uint word2 = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  word2 = (word2 >> 22u) ^ word2;
  return vec2(float(word1) / 4294967296.0, float(word2) / 4294967296.0);
}

// Low-discrepancy R2 sequence combined with Cranley-Patterson rotation
vec2 r2Sample(int idx, vec2 jitter) {
  float n = float(idx + 1);
  return fract(vec2(0.7548776662466927 * n, 0.5698402909980532 * n) + jitter);
}

void buildBasis(vec3 n, out vec3 t, out vec3 b) {
  vec3 up = abs(n.y) < 0.999 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  t = normalize(cross(up, n));
  b = cross(n, t);
}

vec3 sampleCosineHemisphere(vec3 n, vec2 u) {
  float r = sqrt(u.x);
  float phi = 6.28318530718 * u.y;
  vec3 t, b;
  buildBasis(n, t, b);
  return normalize(t * (r * cos(phi)) + b * (r * sin(phi)) + n * sqrt(max(0.0, 1.0 - u.x)));
}

vec3 sampleCone(vec3 dir, float angleRad, vec2 u) {
  if (angleRad <= 1e-4) return dir;
  float cosMax = cos(angleRad);
  float cosTheta = mix(1.0, cosMax, u.x);
  float sinTheta = sqrt(max(0.0, 1.0 - cosTheta * cosTheta));
  float phi = 6.28318530718 * u.y;
  vec3 t, b;
  buildBasis(dir, t, b);
  return normalize(t * (sinTheta * cos(phi)) + b * (sinTheta * sin(phi)) + dir * cosTheta);
}

bool occAt(ivec3 c) {
  if (any(lessThan(c, ivec3(0))) || any(greaterThanEqual(c, uGridSize))) return false;
  return texelFetch(uVoxelTex, c, 0).r > 0u;
}

// 3D Brick-Accelerated Voxel DDA
bool traceVoxelRay(
  vec3 ro, vec3 rd, float maxDist, bool shadowOnly,
  out float hitT, out vec3 hitNorm, out uint hitPal
) {
  hitT = maxDist;
  hitNorm = vec3(0.0, 1.0, 0.0);
  hitPal = 0u;

  vec3 s = ro - vec3(uGridMin);
  vec3 safeRd = vec3(
    abs(rd.x) > 1e-6 ? rd.x : (rd.x >= 0.0 ? 1e-6 : -1e-6),
    abs(rd.y) > 1e-6 ? rd.y : (rd.y >= 0.0 ? 1e-6 : -1e-6),
    abs(rd.z) > 1e-6 ? rd.z : (rd.z >= 0.0 ? 1e-6 : -1e-6)
  );
  vec3 invRd = 1.0 / safeRd;
  vec3 absInv = abs(invRd);
  ivec3 stepDir = ivec3(safeRd.x >= 0.0 ? 1 : -1, safeRd.y >= 0.0 ? 1 : -1, safeRd.z >= 0.0 ? 1 : -1);
  vec3 step01 = vec3(safeRd.x >= 0.0 ? 1.0 : 0.0, safeRd.y >= 0.0 ? 1.0 : 0.0, safeRd.z >= 0.0 ? 1.0 : 0.0);

  ivec3 cell = ivec3(floor(s));
  float t = 0.0;
  int lastAxis = 1;

  // Clip ray to grid AABB if starting outside
  if (any(lessThan(cell, ivec3(0))) || any(greaterThanEqual(cell, uGridSize))) {
    vec3 t0 = (vec3(0.0) - s) * invRd;
    vec3 t1 = (vec3(uGridSize) - s) * invRd;
    vec3 tMin = min(t0, t1);
    vec3 tMaxB = max(t0, t1);
    float tEnter = max(0.0, max(tMin.x, max(tMin.y, tMin.z)));
    float tExit = min(tMaxB.x, min(tMaxB.y, tMaxB.z));
    if (tEnter > tExit || tEnter > maxDist) return false;
    if (tMin.x >= tMin.y && tMin.x >= tMin.z) lastAxis = 0;
    else if (tMin.y >= tMin.z) lastAxis = 1;
    else lastAxis = 2;
    t = tEnter + 1e-3;
    cell = ivec3(floor(s + safeRd * t));
  }

  vec3 tMax = (vec3(cell) + step01 - s) * invRd;

  for (int iter = 0; iter < 256; iter++) {
    if (t > maxDist) return false;
    if (any(lessThan(cell, ivec3(0))) || any(greaterThanEqual(cell, uGridSize))) return false;

    ivec3 bCell = cell >> 2;
    uint brick = texelFetch(uBrickTex, bCell, 0).r;
    if (brick == 0u) {
      vec3 bBound = vec3((bCell + ivec3(step01)) << 2);
      vec3 bExit = (bBound - s) * invRd;
      float tNext = min(bExit.x, min(bExit.y, bExit.z)) + 1e-3;
      if (bExit.x <= bExit.y && bExit.x <= bExit.z) lastAxis = 0;
      else if (bExit.y <= bExit.z) lastAxis = 1;
      else lastAxis = 2;
      if (tNext > maxDist) return false;
      t = max(t + 1e-3, tNext);
      cell = ivec3(floor(s + safeRd * t));
      tMax = (vec3(cell) + step01 - s) * invRd;
      continue;
    }

    uint v = texelFetch(uVoxelTex, cell, 0).r;
    if (v > 0u) {
      if (shadowOnly) return true;
      hitT = t;
      hitPal = v - 1u;
      if (lastAxis == 0) hitNorm = vec3(-float(stepDir.x), 0.0, 0.0);
      else if (lastAxis == 1) hitNorm = vec3(0.0, -float(stepDir.y), 0.0);
      else hitNorm = vec3(0.0, 0.0, -float(stepDir.z));
      return true;
    }

    if (tMax.x < tMax.y) {
      if (tMax.x < tMax.z) {
        t = tMax.x; cell.x += stepDir.x; tMax.x += absInv.x; lastAxis = 0;
      } else {
        t = tMax.z; cell.z += stepDir.z; tMax.z += absInv.z; lastAxis = 2;
      }
    } else {
      if (tMax.y < tMax.z) {
        t = tMax.y; cell.y += stepDir.y; tMax.y += absInv.y; lastAxis = 1;
      } else {
        t = tMax.z; cell.z += stepDir.z; tMax.z += absInv.z; lastAxis = 2;
      }
    }
  }
  return false;
}

float analyticAO(vec3 pos, vec3 n) {
  vec3 u = abs(n.x) > 0.5 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 v = normalize(cross(n, u));
  u = cross(v, n);
  vec3 o = pos + n * 0.55 - vec3(uGridMin);
  int uN = occAt(ivec3(floor(o - u))) ? 1 : 0;
  int uP = occAt(ivec3(floor(o + u))) ? 1 : 0;
  int vN = occAt(ivec3(floor(o - v))) ? 1 : 0;
  int vP = occAt(ivec3(floor(o + v))) ? 1 : 0;
  int cNN = occAt(ivec3(floor(o - u - v))) ? 1 : 0;
  int cNP = occAt(ivec3(floor(o - u + v))) ? 1 : 0;
  int cPN = occAt(ivec3(floor(o + u - v))) ? 1 : 0;
  int cPP = occAt(ivec3(floor(o + u + v))) ? 1 : 0;
  float curve[4] = float[4](1.0, 0.75, 0.55, 0.45);
  float a0 = ((uN & vN) != 0) ? 0.45 : curve[uN + vN + cNN];
  float a1 = ((uN & vP) != 0) ? 0.45 : curve[uN + vP + cNP];
  float a2 = ((uP & vN) != 0) ? 0.45 : curve[uP + vN + cPN];
  float a3 = ((uP & vP) != 0) ? 0.45 : curve[uP + vP + cPP];
  return (a0 + a1 + a2 + a3) * 0.25;
}

vec3 evalSky(vec3 d) {
  float h = clamp(d.y, 0.0, 1.0);
  vec3 horizon = vec3(1.00, 0.94, 0.86);
  vec3 zenith = vec3(0.68, 0.82, 0.98);
  vec3 sky = mix(horizon, zenith, pow(max(1e-5, h), 0.58));
  if (d.y < 0.0) {
    sky = mix(horizon * 0.68, horizon, smoothstep(-0.55, 0.0, d.y));
  }
  float sunHalo = pow(max(1e-5, dot(d, uSunDir)), 10.0) * 0.22;
  sky += vec3(1.0, 0.92, 0.74) * sunHalo;
  return sky * (0.56 * uAmbientIntensity);
}

vec3 evalSunRadiance() {
  return vec3(1.02, 0.97, 0.89) * (0.68 * uSunIntensity);
}

// Resolves primary ray origin outside quantized 3D voxel cell (handles 0.5-voxel offsets and rotated parts)
vec3 findSafeOrigin(vec3 pos, vec3 n) {
  vec3 ro = pos + n * 0.025;
  if (!occAt(ivec3(floor(ro - vec3(uGridMin))))) return ro;
  const float offsets[5] = float[5](0.24, 0.46, 0.64, 0.82, 0.98);
  for (int i = 0; i < 5; i++) {
    vec3 cand = pos + n * offsets[i];
    if (!occAt(ivec3(floor(cand - vec3(uGridMin))))) return cand;
  }
  return ro;
}

vec3 sampleDirectLanterns(vec3 p, vec3 n, vec2 u) {
  if (uEmissiveGI == 0 || uLightCount <= 0) return vec3(0.0);
  int idx = min(uLightCount - 1, int(u.x * float(uLightCount)));
  vec4 lPos = texelFetch(uLightTex, ivec2(idx, 0), 0);
  vec4 lCol = texelFetch(uLightTex, ivec2(idx, 1), 0);
  if (lCol.a < 0.5) return vec3(0.0);

  vec3 toL = lPos.xyz - p;
  float dist2 = dot(toL, toL);
  if (dist2 > 576.0 || dist2 < 0.05) return vec3(0.0);
  float dist = sqrt(dist2);
  vec3 L = toL / dist;
  float ndl = dot(n, L);
  if (ndl <= 0.02) return vec3(0.0);

  float ht; vec3 hn; uint hp;
  if (traceVoxelRay(p, L, max(0.1, dist - 0.65), true, ht, hn, hp)) {
    return vec3(0.0);
  }
  float atten = 1.0 / (1.0 + 0.14 * dist + 0.06 * dist2);
  // Boost gently with firefly clamp
  vec3 contrib = lCol.rgb * (ndl * atten * min(float(uLightCount), 28.0) * 0.42);
  return min(contrib, vec3(1.8));
}

float ggxD(float ndh, float r) {
  float a = r * r;
  float a2 = a * a;
  float d = (ndh * ndh) * (a2 - 1.0) + 1.0;
  return a2 / (3.14159265 * d * d + 1e-5);
}

vec3 traceSurfacePath(vec3 pos, vec3 n, vec3 albedo, float specCoef, vec2 u0, inout uint rng) {
  vec3 ro = findSafeOrigin(pos, n);
  vec3 sunColor = evalSunRadiance();

  if (uAoMode != 2) {
    float skyVis = (uAoMode == 1) ? analyticAO(pos, n) : 1.0;
    float nds = max(0.0, dot(n, uSunDir));
    float sunVis = 1.0;
    if (nds > 0.01 && uSunIntensity > 0.01) {
      vec3 sDir = sampleCone(uSunDir, uSunSoftness, u0);
      float ht; vec3 hn; uint hp;
      if (traceVoxelRay(ro, sDir, 160.0, true, ht, hn, hp)) sunVis = 0.0;
    }
    vec3 direct = sunColor * (nds * sunVis);
    vec3 amb = evalSky(n) * (0.24 + 0.76 * skyVis);
    vec3 lantern = sampleDirectLanterns(ro, n, rand2(rng));
    return albedo * (direct + amb + lantern);
  }

  vec3 radiance = vec3(0.0);
  vec3 throughput = albedo;
  vec3 curPos = ro;
  vec3 curN = n;
  float curSpec = specCoef * uSpecStrength;
  vec3 viewDir = normalize(uViewDirModel);

  // Primary direct specular + diffuse sun NEE
  for (int b = 0; b < 3; b++) {
    if (b >= uBounces) break;
    vec2 uSun = (b == 0) ? u0 : rand2(rng);
    vec2 uLight = rand2(rng);
    vec2 uBounce = (b == 0) ? fract(u0 + vec2(0.37, 0.73)) : rand2(rng);

    // 1. Direct Sun NEE
    vec3 sDir = sampleCone(uSunDir, uSunSoftness, uSun);
    float nds = max(0.0, dot(curN, sDir));
    if (nds > 0.005 && uSunIntensity > 0.01) {
      float ht; vec3 hn; uint hp;
      if (!traceVoxelRay(curPos, sDir, 160.0, true, ht, hn, hp)) {
        vec3 sunIrr = sunColor * nds;
        radiance += throughput * sunIrr;
        if (b == 0 && curSpec > 0.02) {
          vec3 hv = sDir + viewDir;
          float hLen = length(hv);
          if (hLen > 1e-4) {
            vec3 H = hv / hLen;
            float ndh = max(0.0, dot(curN, H));
            float oneMinusNdv = max(1e-5, 1.0 - clamp(dot(curN, viewDir), 0.0, 1.0));
            float fresnel = 0.04 + 0.96 * pow(oneMinusNdv, 5.0);
            float specVal = ggxD(ndh, mix(0.6, 0.22, curSpec)) * fresnel * curSpec * 0.22;
            radiance += sunColor * (specVal * nds);
          }
        }
      }
    }

    // 2. Direct Emissive Lantern NEE
    radiance += throughput * sampleDirectLanterns(curPos, curN, uLight);

    // 3. Indirect / Sky Hemisphere Bounce
    vec3 bounceDir = sampleCosineHemisphere(curN, uBounce);
    float maxD = (b == 0) ? uMaxDomeDist : min(uMaxDomeDist, 14.0);
    float ht; vec3 hn; uint hp;
    bool hit = traceVoxelRay(curPos, bounceDir, maxD, false, ht, hn, hp);
    if (!hit) {
      radiance += throughput * evalSky(bounceDir);
      break;
    }

    vec4 hP0 = texelFetch(uPaletteTex, ivec2(int(hp), 0), 0);
    vec4 hP1 = texelFetch(uPaletteTex, ivec2(int(hp), 1), 0);
    if (hP1.z > 0.5) {
      if (uEmissiveGI != 0) {
        radiance += throughput * hP0.rgb * (hP1.y * 0.85);
      }
      break;
    }

    if (b + 1 >= uBounces) {
      float approxVis = 0.35 + 0.35 * max(0.0, hn.y);
      radiance += throughput * hP0.rgb * evalSky(hn) * (approxVis * uGiStrength);
      break;
    }

    throughput *= hP0.rgb * uGiStrength;
    curPos = curPos + bounceDir * ht + hn * 0.02;
    curN = hn;
  }

  return clamp(radiance, vec3(0.0), vec3(4.5));
}

void main() {
  ivec2 pix = ivec2(gl_FragCoord.xy);
  vec4 posData = texelFetch(uPosTex, pix, 0);
  float surfType = posData.w;
  if (surfType < 0.5) {
    oColor = vec4(0.0);
    return;
  }

  vec4 normData = texelFetch(uNormTex, pix, 0);
  vec4 albData = texelFetch(uAlbedoTex, pix, 0);
  vec3 pos = posData.xyz;
  vec3 n = normalize(normData.xyz);

  uint rng = hash3(uvec3(uint(pix.x), uint(pix.y), uint(uPassIndex * 97 + 13)));
  vec2 jitter = rand2(rng);

  vec4 sampleAccum = vec4(0.0);
  int usedSamples = uSamplesPerPass;

  if (surfType > 1.5) {
    // Ground Shadow Catcher (y = 0)
    vec3 ro = vec3(pos.x, 0.04, pos.z);
    vec3 sunColor = evalSunRadiance();
    vec3 skyUp = evalSky(vec3(0.0, 1.0, 0.0));
    float sunNdy = max(0.0, uSunDir.y);
    int groundSamples = (uAoMode != 2 && uSunSoftness > 0.001) ? max(uSamplesPerPass, 4) : uSamplesPerPass;
    usedSamples = groundSamples;

    for (int s = 0; s < 32; s++) {
      if (s >= groundSamples) break;
      vec2 u0 = r2Sample(uPassIndex * groundSamples + s, jitter);
      float sunVis = 1.0;
      if (uSunIntensity > 0.01) {
        vec3 sDir = sampleCone(uSunDir, uSunSoftness, u0);
        float ht; vec3 hn; uint hp;
        if (traceVoxelRay(ro, sDir, 520.0, true, ht, hn, hp)) sunVis = 0.0;
      }

      vec3 bDir = sampleCosineHemisphere(vec3(0.0, 1.0, 0.0), fract(u0 + vec2(0.41, 0.67)));
      vec3 openSky = evalSky(bDir);
      vec3 skyContrib = openSky;
      if (uShadowMode == 0 && uAoMode == 2) {
        float ht; vec3 hn; uint hp;
        if (traceVoxelRay(ro, bDir, uMaxDomeDist, false, ht, hn, hp)) {
          vec4 hP0 = texelFetch(uPaletteTex, ivec2(int(hp), 0), 0);
          vec4 hP1 = texelFetch(uPaletteTex, ivec2(int(hp), 1), 0);
          if (hP1.z > 0.5 && uEmissiveGI != 0) {
            skyContrib = hP0.rgb * (hP1.y * 0.45);
          } else {
            skyContrib = hP0.rgb * evalSky(hn) * (0.28 * uGiStrength);
          }
        }
      } else if (uShadowMode == 1) {
        skyContrib = skyUp;
        openSky = skyUp;
      }

      vec3 lantern = sampleDirectLanterns(ro, vec3(0.0, 1.0, 0.0), rand2(rng));
      float litRefLum = max(0.05, dot(sunColor * sunNdy + openSky, vec3(0.299, 0.587, 0.114)));
      vec3 totalGround = sunColor * (sunNdy * sunVis) + skyContrib + lantern * 0.35;
      float lum = dot(totalGround, vec3(0.299, 0.587, 0.114));
      float alpha = clamp(1.0 - (lum / litRefLum), 0.0, 1.0);
      vec3 baseShadow = vec3(0.075, 0.090, 0.130) + lantern * 0.06;
      sampleAccum += vec4(baseShadow * alpha, alpha);
    }
  } else if (albData.a >= 0.5) {
    // Self-illuminated Emissive Voxel (lanterns / torches)
    float glow = (albData.a - 0.5) * 10.0;
    vec3 emitRgb = albData.rgb * glow;
    sampleAccum = vec4(emitRgb, 1.0) * float(uSamplesPerPass);
  } else {
    float specCoef = albData.a / 0.45;
    for (int s = 0; s < 32; s++) {
      if (s >= uSamplesPerPass) break;
      vec2 u0 = r2Sample(uPassIndex * uSamplesPerPass + s, jitter);
      vec3 rad = traceSurfacePath(pos, n, albData.rgb, specCoef, u0, rng);
      if (any(isnan(rad)) || any(isinf(rad))) rad = vec3(0.0);
      sampleAccum += vec4(rad, 1.0);
    }
  }

  vec4 curAvg = sampleAccum / float(max(1, usedSamples));
  if (uPassIndex > 0) {
    vec4 prev = texelFetch(uAccumTex, pix, 0);
    float prevCount = float(uPassIndex * uSamplesPerPass);
    float newCount = prevCount + float(uSamplesPerPass);
    oColor = mix(prev, curAvg, float(uSamplesPerPass) / newCount);
  } else {
    oColor = curAvg;
  }
}
`;

const ATROUS_DENOISE_FS = `#version 300 es
precision highp float;

uniform highp sampler2D uColorTex;
uniform highp sampler2D uPosTex;
uniform highp sampler2D uNormTex;
uniform highp sampler2D uAlbedoTex;
uniform int uStepSize;
uniform int uGroundOnly;

out vec4 oColor;

const float KERNEL[3] = float[3](0.375, 0.25, 0.0625);

void main() {
  ivec2 pix = ivec2(gl_FragCoord.xy);
  ivec2 size = textureSize(uColorTex, 0);

  vec4 pCol = texelFetch(uColorTex, pix, 0);
  if (any(isnan(pCol)) || any(isinf(pCol))) pCol = vec4(0.0);
  vec4 pPos = texelFetch(uPosTex, pix, 0);
  float pType = pPos.w;
  if (pType < 0.5 || (uGroundOnly == 1 && pType < 1.5)) {
    oColor = pCol;
    return;
  }
  vec4 pAlb = texelFetch(uAlbedoTex, pix, 0);
  // Keep emissive lanterns razor sharp
  if (pType < 1.5 && pAlb.a >= 0.5) {
    oColor = pCol;
    return;
  }

  vec4 pNorm = texelFetch(uNormTex, pix, 0);
  vec3 nP = pNorm.xyz;
  float lumP = dot(pCol.rgb, vec3(0.299, 0.587, 0.114));

  vec4 sum = vec4(0.0);
  float wSum = 0.0;

  for (int dy = -2; dy <= 2; dy++) {
    float ky = KERNEL[abs(dy)];
    for (int dx = -2; dx <= 2; dx++) {
      ivec2 qPix = clamp(pix + ivec2(dx, dy) * uStepSize, ivec2(0), size - 1);
      vec4 qPos = texelFetch(uPosTex, qPix, 0);
      if (abs(qPos.w - pType) > 0.25) continue;

      vec4 qCol = texelFetch(uColorTex, qPix, 0);
      if (any(isnan(qCol)) || any(isinf(qCol))) continue;
      vec4 qNorm = texelFetch(uNormTex, qPix, 0);

      float wN = (pType > 1.5) ? 1.0 : pow(max(1e-5, dot(nP, qNorm.xyz)), 32.0);
      float planeDist = (pType > 1.5) ? 0.0 : abs(dot(qPos.xyz - pPos.xyz, nP));
      float wD = exp(-planeDist * 3.0);
      float wA = 1.0;
      float wL = 1.0;
      if (pType < 1.5) {
        vec4 qAlb = texelFetch(uAlbedoTex, qPix, 0);
        if (qAlb.a >= 0.5) continue;
        vec3 da = pAlb.rgb - qAlb.rgb;
        wA = exp(-dot(da, da) * 42.0);
        float lumQ = dot(qCol.rgb, vec3(0.299, 0.587, 0.114));
        wL = exp(-abs(lumP - lumQ) / (0.32 + 0.15 * lumP));
      } else {
        wL = exp(-abs(pCol.a - qCol.a) / 0.28);
      }

      float w = ky * KERNEL[abs(dx)] * wN * wD * wA * wL;
      sum += qCol * w;
      wSum += w;
    }
  }

  oColor = wSum > 1e-5 ? (sum / wSum) : pCol;
}
`;

const POST_TONEMAP_FS = `#version 300 es
precision highp float;

uniform highp sampler2D uColorTex;
uniform highp sampler2D uPosTex;
uniform float uInvGamma;
uniform int uToneMap; // 0=classic, 1=aces
uniform int uSharpen;
uniform float uSharpAmount;

out vec4 oColor;

vec3 acesFilm(vec3 x) {
  float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

vec4 mapSample(ivec2 pix) {
  vec4 c = texelFetch(uColorTex, pix, 0);
  vec4 p = texelFetch(uPosTex, pix, 0);
  if (p.w < 0.5) return vec4(0.0);
  if (p.w > 1.5) {
    // Ground shadow premultiplied
    float a = clamp(c.a, 0.0, 1.0);
    if (a < 0.004) return vec4(0.0);
    vec3 straight = clamp(c.rgb / a, 0.0, 1.0);
    straight = pow(straight, vec3(uInvGamma));
    return vec4(straight * a, a);
  }
  vec3 rgb = max(c.rgb, vec3(0.0));
  rgb = (uToneMap == 1) ? acesFilm(rgb) : clamp(rgb, 0.0, 1.0);
  rgb = pow(rgb, vec3(uInvGamma));
  return vec4(rgb, 1.0);
}

void main() {
  ivec2 pix = ivec2(gl_FragCoord.xy);
  ivec2 size = textureSize(uColorTex, 0);
  vec4 center = mapSample(pix);
  vec4 pCenter = texelFetch(uPosTex, pix, 0);
  if (uSharpen == 0 || center.a <= 0.06 || pCenter.w > 1.5) {
    oColor = center;
    return;
  }

  vec4 c0 = mapSample(clamp(pix + ivec2(0, -1), ivec2(0), size - 1));
  vec4 c1 = mapSample(clamp(pix + ivec2(-1, 0), ivec2(0), size - 1));
  vec4 c2 = mapSample(clamp(pix + ivec2(1, 0), ivec2(0), size - 1));
  vec4 c3 = mapSample(clamp(pix + ivec2(0, 1), ivec2(0), size - 1));
  vec3 avg = (
    (c0.a > 0.25 ? c0.rgb : center.rgb) +
    (c1.a > 0.25 ? c1.rgb : center.rgb) +
    (c2.a > 0.25 ? c2.rgb : center.rgb) +
    (c3.a > 0.25 ? c3.rgb : center.rgb)
  ) * 0.25;
  vec3 sharp = clamp(center.rgb + (center.rgb - avg) * uSharpAmount, 0.0, center.a);
  oColor = vec4(sharp, center.a);
}
`;

const SSAA_DOWNSAMPLE_FS = `#version 300 es
precision highp float;

uniform highp sampler2D uSrcTex;
uniform ivec2 uSrcSize;
uniform ivec2 uDstSize;
uniform int uAxis;      // 0 = horizontal, 1 = vertical
uniform int uFilter;    // 0 = lanczos, 1 = box, 2 = bilinear
uniform float uSS;
uniform int uUnpremul;

out vec4 oColor;

float lanczos2(float x) {
  x = abs(x);
  if (x < 1e-5) return 1.0;
  if (x >= 2.0) return 0.0;
  float px = 3.14159265 * x;
  return (sin(px) / px) * (sin(px * 0.5) / (px * 0.5));
}

void main() {
  ivec2 dstPix = ivec2(gl_FragCoord.xy);
  float scale = float(uAxis == 0 ? uSrcSize.x : uSrcSize.y) / float(uAxis == 0 ? uDstSize.x : uDstSize.y);
  float center = (float(uAxis == 0 ? dstPix.x : dstPix.y) + 0.5) * scale - 0.5;
  int maxIdx = (uAxis == 0 ? uSrcSize.x : uSrcSize.y) - 1;

  vec4 result = vec4(0.0);

  if (uFilter == 2 || scale <= 1.01) {
    // Bilinear
    int i0 = clamp(int(floor(center)), 0, maxIdx);
    int i1 = clamp(i0 + 1, 0, maxIdx);
    float f = fract(max(0.0, center));
    ivec2 p0 = (uAxis == 0) ? ivec2(i0, dstPix.y) : ivec2(dstPix.x, i0);
    ivec2 p1 = (uAxis == 0) ? ivec2(i1, dstPix.y) : ivec2(dstPix.x, i1);
    result = mix(texelFetch(uSrcTex, p0, 0), texelFetch(uSrcTex, p1, 0), f);
  } else if (uFilter == 1) {
    // Box SSAA
    float halfW = 0.5 * scale;
    int s0 = max(0, int(floor(center - halfW)));
    int s1 = min(maxIdx, int(ceil(center + halfW)));
    float wSum = 0.0;
    for (int i = s0; i <= s1; i++) {
      float lo = max(float(i) - 0.5, center - halfW);
      float hi = min(float(i) + 0.5, center + halfW);
      float w = max(0.0, hi - lo);
      if (w > 0.0) {
        ivec2 p = (uAxis == 0) ? ivec2(i, dstPix.y) : ivec2(dstPix.x, i);
        result += texelFetch(uSrcTex, p, 0) * w;
        wSum += w;
      }
    }
    if (wSum > 0.0) result /= wSum;
  } else {
    // Clamped Lanczos-2 (anti-ringing)
    float radius = 2.0 * scale;
    int s0 = max(0, int(floor(center - radius)));
    int s1 = min(maxIdx, int(ceil(center + radius)));
    vec4 minC = vec4(1e9);
    vec4 maxC = vec4(-1e9);
    float wSum = 0.0;
    for (int i = s0; i <= s1; i++) {
      float d = (float(i) - center) / scale;
      float w = lanczos2(d);
      ivec2 p = (uAxis == 0) ? ivec2(i, dstPix.y) : ivec2(dstPix.x, i);
      vec4 c = texelFetch(uSrcTex, p, 0);
      if (abs(d) < 1.0) {
        minC = min(minC, c);
        maxC = max(maxC, c);
      }
      result += c * w;
      wSum += w;
    }
    if (wSum > 1e-5) result /= wSum;
    result = clamp(result, minC, maxC);
  }

  result.a = clamp(result.a, 0.0, 1.0);
  result.rgb = clamp(result.rgb, 0.0, result.a);

  if (uUnpremul == 1) {
    if (result.a > 1e-4) {
      result.rgb = clamp(result.rgb / result.a, 0.0, 1.0);
    } else {
      result = vec4(0.0);
    }
  }
  oColor = result;
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(sh) || 'Shader compile error';
    gl.deleteShader(sh);
    throw new Error(info);
  }
  return sh;
}

function linkProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram()!;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(prog) || 'Program link error';
    gl.deleteProgram(prog);
    throw new Error(info);
  }
  return prog;
}

function createTex2D(
  gl: WebGL2RenderingContext,
  w: number,
  h: number,
  internalFormat: number,
  format: number,
  type: number,
  filter = gl.NEAREST
): WebGLTexture {
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, w, h, 0, format, type, null);
  return tex;
}

export interface BakedWebGLOutput {
  canvas1x: HTMLCanvasElement;
  getCanvasSS: () => HTMLCanvasElement;
  w1x: number;
  h1x: number;
  wSS: number;
  hSS: number;
  ss: number;
  fitScale: number;
  anchorX: number;
  anchorY: number;
  stats: BakeStats;
}

export class WebGLVoxelPathTracer {
  private gl: WebGL2RenderingContext;
  private hasFloatRT: boolean;
  private max3DSize: number;
  private maxTex2DSize: number;

  private progGBufVoxel: WebGLProgram;
  private progGBufGround: WebGLProgram;
  private progPathTrace: WebGLProgram;
  private progDenoise: WebGLProgram;
  private progPostTone: WebGLProgram;
  private progDownsample: WebGLProgram;

  private emptyVao: WebGLVertexArrayObject;
  private faceVao: WebGLVertexArrayObject;
  private faceVbo: WebGLBuffer;

  private texPartMat: WebGLTexture;
  private texPalette: WebGLTexture;
  private texLight: WebGLTexture;
  private texVoxel3D: WebGLTexture;
  private texBrick3D: WebGLTexture;

  private uploadedAsset: CompiledAsset | null = null;
  private uploadedVolumeKey = '';
  private uploadedPaletteKey = '';

  // Scratch upload (8KB per texture) — dialokasikan sekali, dipakai ulang tiap bake.
  private scratchPaletteData: Float32Array | null = null;
  private scratchLightData: Float32Array | null = null;
  private scratchPartMatData: Float32Array | null = null;

  // Render targets sized to baseW * ss x baseH * ss
  private rtW = 0;
  private rtH = 0;
  private rtW1x = 0;
  private rtH1x = 0;

  private fboGBuf: WebGLFramebuffer;
  private texPos: WebGLTexture | null = null;
  private texNorm: WebGLTexture | null = null;
  private texAlbedo: WebGLTexture | null = null;
  private rboDepth: WebGLRenderbuffer | null = null;

  private fboPing: [WebGLFramebuffer, WebGLFramebuffer];
  private texPing: [WebGLTexture | null, WebGLTexture | null] = [null, null];

  private fboPostSS: WebGLFramebuffer;
  private texPostSS: WebGLTexture | null = null;

  private fboDownH: WebGLFramebuffer;
  private texDownH: WebGLTexture | null = null;

  private fboOut1x: WebGLFramebuffer;
  private texOut1x: WebGLTexture | null = null;

  private scratchCanvas1x: HTMLCanvasElement;
  private scratchCanvasSS: HTMLCanvasElement;
  private pixelBuf1x: Uint8Array | null = null;
  private pixelBufSS: Uint8Array | null = null;

  public contextLost = false;

  constructor() {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      depth: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      throw new Error('WebGL2 tidak didukung oleh browser ini.');
    }
    this.gl = gl;

    const extFloat = gl.getExtension('EXT_color_buffer_float');
    const extHalf = gl.getExtension('EXT_color_buffer_half_float');
    this.hasFloatRT = Boolean(extFloat || extHalf);
    if (!this.hasFloatRT) {
      throw new Error('Ekstensi EXT_color_buffer_float tidak tersedia untuk WebGL2 Path Tracer.');
    }

    this.max3DSize = gl.getParameter(gl.MAX_3D_TEXTURE_SIZE) || 256;
    this.maxTex2DSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096;

    this.progGBufVoxel = linkProgram(gl, GBUF_VOXEL_VS, GBUF_VOXEL_FS);
    this.progGBufGround = linkProgram(gl, GBUF_GROUND_VS, GBUF_GROUND_FS);
    this.progPathTrace = linkProgram(gl, FULLSCREEN_VS, PATHTRACE_FS);
    this.progDenoise = linkProgram(gl, FULLSCREEN_VS, ATROUS_DENOISE_FS);
    this.progPostTone = linkProgram(gl, FULLSCREEN_VS, POST_TONEMAP_FS);
    this.progDownsample = linkProgram(gl, FULLSCREEN_VS, SSAA_DOWNSAMPLE_FS);

    this.emptyVao = gl.createVertexArray()!;
    this.faceVao = gl.createVertexArray()!;
    this.faceVbo = gl.createBuffer()!;

    this.texPartMat = gl.createTexture()!;
    this.texPalette = gl.createTexture()!;
    this.texLight = gl.createTexture()!;
    this.texVoxel3D = gl.createTexture()!;
    this.texBrick3D = gl.createTexture()!;

    this.fboGBuf = gl.createFramebuffer()!;
    this.fboPing = [gl.createFramebuffer()!, gl.createFramebuffer()!];
    this.fboPostSS = gl.createFramebuffer()!;
    this.fboDownH = gl.createFramebuffer()!;
    this.fboOut1x = gl.createFramebuffer()!;

    this.scratchCanvas1x = document.createElement('canvas');
    this.scratchCanvasSS = document.createElement('canvas');

    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.contextLost = true;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      this.uploadedAsset = null;
      this.uploadedVolumeKey = '';
    });
  }

  private ensureRenderTargets(wSS: number, hSS: number, w1x: number, h1x: number) {
    const gl = this.gl;
    if (this.rtW === wSS && this.rtH === hSS && this.rtW1x === w1x && this.rtH1x === h1x) {
      return;
    }

    const del = (t: WebGLTexture | null) => t && gl.deleteTexture(t);
    del(this.texPos);
    del(this.texNorm);
    del(this.texAlbedo);
    del(this.texPing[0]);
    del(this.texPing[1]);
    del(this.texPostSS);
    del(this.texDownH);
    del(this.texOut1x);
    if (this.rboDepth) gl.deleteRenderbuffer(this.rboDepth);

    this.rtW = wSS;
    this.rtH = hSS;
    this.rtW1x = w1x;
    this.rtH1x = h1x;

    // G-Buffer
    this.texPos = createTex2D(gl, wSS, hSS, gl.RGBA32F, gl.RGBA, gl.FLOAT);
    this.texNorm = createTex2D(gl, wSS, hSS, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT);
    this.texAlbedo = createTex2D(gl, wSS, hSS, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
    this.rboDepth = gl.createRenderbuffer()!;
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.rboDepth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, wSS, hSS);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboGBuf);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texPos, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, this.texNorm, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT2, gl.TEXTURE_2D, this.texAlbedo, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.rboDepth);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2]);

    // Ping-pong HDR accumulation & denoiser targets
    for (let i = 0; i < 2; i++) {
      this.texPing[i] = createTex2D(gl, wSS, hSS, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboPing[i]);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texPing[i], 0);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    }

    // Post-processed SS buffer
    this.texPostSS = createTex2D(gl, wSS, hSS, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboPostSS);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texPostSS, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);

    // Separable Downsample Intermediate (w1x x hSS)
    this.texDownH = createTex2D(gl, w1x, hSS, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboDownH);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texDownH, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);

    // Final 1x output
    this.texOut1x = createTex2D(gl, w1x, h1x, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboOut1x);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texOut1x, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private uploadAssetGeometry(compiled: CompiledAsset) {
    if (this.uploadedAsset === compiled) return;
    const gl = this.gl;

    gl.bindVertexArray(this.faceVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.faceVbo);
    gl.bufferData(gl.ARRAY_BUFFER, compiled.packedFaces, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribIPointer(0, 2, gl.UNSIGNED_INT, 8, 0);
    gl.vertexAttribDivisor(0, 1);
    gl.bindVertexArray(null);

    this.uploadedAsset = compiled;
    this.uploadedVolumeKey = '';
    this.uploadedPaletteKey = '';
  }

  private uploadPalette(compiled: CompiledAsset, frameIdx: number) {
    const key = `${compiled.palCount}:${frameIdx}`;
    if (this.uploadedPaletteKey === key && this.uploadedAsset === compiled) return;
    const gl = this.gl;
    const data = this.scratchPaletteData ?? (this.scratchPaletteData = new Float32Array(256 * 2 * 4));
    for (let i = 0; i < compiled.palCount && i < 256; i++) {
      let r = compiled.palR[i] / 255;
      let g = compiled.palG[i] / 255;
      let b = compiled.palB[i] / 255;
      let isLight = compiled.palIsLight[i];
      let glow = compiled.palGlow[i];
      if (isLight) {
        const bOn = compiled.palBlinkOn[i];
        const bOff = compiled.palBlinkOff[i];
        const isOn = bOff === 0 || (frameIdx % (bOn + bOff)) < bOn;
        if (!isOn) {
          r *= 0.22;
          g *= 0.22;
          b *= 0.22;
          glow = 0.35;
        }
      }
      const row0 = i * 4;
      data[row0] = r;
      data[row0 + 1] = g;
      data[row0 + 2] = b;
      data[row0 + 3] = compiled.palRoughness[i];

      const row1 = (256 + i) * 4;
      data[row1] = compiled.palSpecular[i];
      data[row1 + 1] = glow;
      data[row1 + 2] = isLight;
      data[row1 + 3] = 1.0;
    }

    gl.bindTexture(gl.TEXTURE_2D, this.texPalette);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 256, 2, 0, gl.RGBA, gl.FLOAT, data);

    this.uploadedPaletteKey = key;
  }

  private uploadVolume(compiled: CompiledAsset, volume: ModelVolume, frameIdx: number) {
    const gl = this.gl;
    if (this.uploadedVolumeKey !== volume.versionKey) {
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

      gl.bindTexture(gl.TEXTURE_3D, this.texVoxel3D);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
      gl.texImage3D(
        gl.TEXTURE_3D, 0, gl.R8UI,
        volume.gSx, volume.gSy, volume.gSz, 0,
        gl.RED_INTEGER, gl.UNSIGNED_BYTE, volume.voxelPal
      );

      gl.bindTexture(gl.TEXTURE_3D, this.texBrick3D);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
      gl.texImage3D(
        gl.TEXTURE_3D, 0, gl.R8UI,
        volume.bSx, volume.bSy, volume.bSz, 0,
        gl.RED_INTEGER, gl.UNSIGNED_BYTE, volume.brickOcc
      );

      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      this.uploadedVolumeKey = volume.versionKey;
    }

    // Upload light tex (includes blink state for current frameIdx) — scratch
    // dipakai ulang; lewati bila volume tanpa lampu (shader guard uLightCount).
    if (volume.lightCount > 0) {
      const lightTexData = this.scratchLightData ?? (this.scratchLightData = new Float32Array(256 * 2 * 4));
      for (let i = 0; i < volume.lightCount; i++) {
        const s = i * 4;
        const pId = Math.round(volume.lightPositions[s + 3]);
        const r0 = i * 4;
        lightTexData[r0] = volume.lightPositions[s];
        lightTexData[r0 + 1] = volume.lightPositions[s + 1];
        lightTexData[r0 + 2] = volume.lightPositions[s + 2];
        lightTexData[r0 + 3] = 1.0;

        const bOn = compiled.palBlinkOn[pId] || 1;
        const bOff = compiled.palBlinkOff[pId] || 0;
        const isOn = bOff === 0 || (frameIdx % (bOn + bOff)) < bOn;
        const glow = isOn ? (compiled.palGlow[pId] || 1.5) : 0.0;

        const r1 = (256 + i) * 4;
        lightTexData[r1] = (compiled.palR[pId] / 255) * glow;
        lightTexData[r1 + 1] = (compiled.palG[pId] / 255) * glow;
        lightTexData[r1 + 2] = (compiled.palB[pId] / 255) * glow;
        lightTexData[r1 + 3] = isOn ? 1.0 : 0.0;
      }
      gl.bindTexture(gl.TEXTURE_2D, this.texLight);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 256, 2, 0, gl.RGBA, gl.FLOAT, lightTexData);
    }
  }

  private uploadPartMatrices(preparedZero: PreparedPart[]) {
    const gl = this.gl;
    const n = Math.max(1, preparedZero.length);
    if (!this.scratchPartMatData || this.scratchPartMatData.length < 4 * n * 4) {
      this.scratchPartMatData = new Float32Array(4 * n * 4);
    }
    const data = this.scratchPartMatData;
    for (let i = 0; i < preparedZero.length; i++) {
      const { cp, M, T } = preparedZero[i];
      const base = i * 16;
      data[base + 0] = M[0]; data[base + 1] = M[1]; data[base + 2] = M[2]; data[base + 3] = T[0];
      data[base + 4] = M[3]; data[base + 5] = M[4]; data[base + 6] = M[5]; data[base + 7] = T[1];
      data[base + 8] = M[6]; data[base + 9] = M[7]; data[base + 10] = M[8]; data[base + 11] = T[2];
      data[base + 12] = cp.ox0; data[base + 13] = cp.oy0; data[base + 14] = cp.oz0; data[base + 15] = 0;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.texPartMat);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 4, n, 0, gl.RGBA, gl.FLOAT, data);
  }

  private readbackToCanvas(
    fbo: WebGLFramebuffer,
    w: number,
    h: number,
    canvas: HTMLCanvasElement,
    is1x: boolean
  ) {
    const gl = this.gl;
    const needed = w * h * 4;
    let buf = is1x ? this.pixelBuf1x : this.pixelBufSS;
    if (!buf || buf.length !== needed) {
      buf = new Uint8Array(needed);
      if (is1x) this.pixelBuf1x = buf;
      else this.pixelBufSS = buf;
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    const imgData = ctx.createImageData(w, h);
    const dst = imgData.data;
    const rowBytes = w * 4;
    // Flip Y from WebGL bottom-up to Canvas2D top-down
    for (let y = 0; y < h; y++) {
      const srcOff = (h - 1 - y) * rowBytes;
      const dstOff = y * rowBytes;
      dst.set(buf.subarray(srcOff, srcOff + rowBytes), dstOff);
    }
    ctx.putImageData(imgData, 0, 0);
  }

  /**
   * Runs only the ultra-fast GPU post-processing & SSAA downsample on already-traced denoised buffer!
   * Used when user changes Gamma, Sharpen, ToneMap, or SSAA Filter without re-raytracing.
   */
  public runPostOnly(
    settings: BakeSettings,
    lastResult: BakedWebGLOutput,
    denoisedIdx: number
  ): BakedWebGLOutput {
    const t0 = performance.now();
    const gl = this.gl;
    const wSS = lastResult.wSS;
    const hSS = lastResult.hSS;
    const w1x = lastResult.w1x;
    const h1x = lastResult.h1x;

    this.runPostPipeline(settings, denoisedIdx, wSS, hSS, w1x, h1x);
    gl.finish();

    this.readbackToCanvas(this.fboOut1x, w1x, h1x, this.scratchCanvas1x, true);
    let ssReadDone = false;
    const getCanvasSS = () => {
      if (!ssReadDone) {
        this.readbackToCanvas(this.fboPostSS, wSS, hSS, this.scratchCanvasSS, false);
        unpremultiplyCanvasInPlace(this.scratchCanvasSS);
        ssReadDone = true;
      }
      return this.scratchCanvasSS;
    };

    const postMs = performance.now() - t0;
    return {
      ...lastResult,
      canvas1x: this.scratchCanvas1x,
      getCanvasSS,
      stats: {
        ...lastResult.stats,
        postMs,
      },
    };
  }

  private runPostPipeline(
    settings: BakeSettings,
    srcPingIdx: number,
    wSS: number,
    hSS: number,
    w1x: number,
    h1x: number
  ) {
    const gl = this.gl;
    const texSrc = this.texPing[srcPingIdx]!;

    // 1. Tone map + Gamma + Alpha-aware Sharpen at SSAA resolution
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboPostSS);
    gl.viewport(0, 0, wSS, hSS);
    gl.useProgram(this.progPostTone);
    gl.bindVertexArray(this.emptyVao);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texSrc);
    gl.uniform1i(gl.getUniformLocation(this.progPostTone, 'uColorTex'), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.texPos);
    gl.uniform1i(gl.getUniformLocation(this.progPostTone, 'uPosTex'), 1);

    const invGamma = Math.abs(settings.gamma - 1) >= 0.005 ? 1 / Math.max(0.5, Math.min(2.2, settings.gamma)) : 1.0;
    gl.uniform1f(gl.getUniformLocation(this.progPostTone, 'uInvGamma'), invGamma);
    gl.uniform1i(gl.getUniformLocation(this.progPostTone, 'uToneMap'), settings.toneMap === 'aces' ? 1 : 0);
    gl.uniform1i(gl.getUniformLocation(this.progPostTone, 'uSharpen'), settings.sharpen ? 1 : 0);
    gl.uniform1f(gl.getUniformLocation(this.progPostTone, 'uSharpAmount'), 0.42);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 2. Separable SSAA Downsample (Horizontal -> Vertical)
    const filterCode = settings.aaFilter === 'lanczos' ? 0 : settings.aaFilter === 'box' ? 1 : 2;

    // Horizontal: (wSS, hSS) -> (w1x, hSS)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboDownH);
    gl.viewport(0, 0, w1x, hSS);
    gl.useProgram(this.progDownsample);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texPostSS);
    gl.uniform1i(gl.getUniformLocation(this.progDownsample, 'uSrcTex'), 0);
    gl.uniform2i(gl.getUniformLocation(this.progDownsample, 'uSrcSize'), wSS, hSS);
    gl.uniform2i(gl.getUniformLocation(this.progDownsample, 'uDstSize'), w1x, hSS);
    gl.uniform1i(gl.getUniformLocation(this.progDownsample, 'uAxis'), 0);
    gl.uniform1i(gl.getUniformLocation(this.progDownsample, 'uFilter'), filterCode);
    gl.uniform1f(gl.getUniformLocation(this.progDownsample, 'uSS'), settings.maxSupersample);
    gl.uniform1i(gl.getUniformLocation(this.progDownsample, 'uUnpremul'), 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Vertical: (w1x, hSS) -> (w1x, h1x), un-premultiply for crisp PNG / Canvas2D output
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboOut1x);
    gl.viewport(0, 0, w1x, h1x);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texDownH);
    gl.uniform2i(gl.getUniformLocation(this.progDownsample, 'uSrcSize'), w1x, hSS);
    gl.uniform2i(gl.getUniformLocation(this.progDownsample, 'uDstSize'), w1x, h1x);
    gl.uniform1i(gl.getUniformLocation(this.progDownsample, 'uAxis'), 1);
    gl.uniform1i(gl.getUniformLocation(this.progDownsample, 'uUnpremul'), 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Also un-premultiply PostSS in-place if user views @ss×? Wait: PostSS is premultiplied for Lanczos;
    // Wait: Canvas 2D putImageData expects straight alpha! Let's copy/unpremultiply texPostSS cleanly if needed,
    // or better: when ss === 1, texOut1x IS un-premultiplied! For ss > 1, we only readback SS when requested or un-premul on CPU quickly.
  }

  public async bake(
    asset: VoxelAsset,
    options: {
      yawDeg: number;
      frame: number;
      animName: string;
      viewW: number;
      viewH: number;
      settings: BakeSettings;
      shouldCancel?: () => boolean;
      onProgress?: (sppDone: number, sppTotal: number, partial?: BakedWebGLOutput) => void;
    }
  ): Promise<{ output: BakedWebGLOutput; denoisedPingIdx: number }> {
    const tTotal0 = performance.now();
    const gl = this.gl;
    const { yawDeg, frame, animName, viewW, viewH, settings, shouldCancel, onProgress } = options;
    // flipFacing180 (per-charakter, dari JSON tema): balik arah hadap tanpa ubah data voxel.
    const effYaw = yawDeg + ((asset as { flipFacing180?: boolean }).flipFacing180 ? 180 : 0);
    const compiled = getCompiledAsset(asset);
    const clip = asset.animations?.[animName];
    const animDur = clip?.duration || 3.6;
    const frameCount = 4;
    const timeSec = clip ? (frame / frameCount) * animDur : 0;

    // 1. Compile & build model-space 3D volume (cached across all 8 angles!)
    this.uploadAssetGeometry(compiled);
    this.uploadPalette(compiled, frame);
    const { volume, preparedZero } = buildModelSpaceVolume(compiled, animName, timeSec, this.max3DSize);
    this.uploadVolume(compiled, volume, frame);
    this.uploadPartMatrices(preparedZero);

    // 2. Compute world-space bounds for sprite framing
    const preparedWorld = effYaw === 0 ? preparedZero : resolvePartTransforms(compiled, animName, timeSec, effYaw);
    const sunWorld = getSunVector(settings.sunAzimuth, settings.sunElevation);
    const sunSoftEff = settings.softShadows ? settings.sunSoftness : 0;
    const bounds = computeSpriteBounds(
      preparedWorld,
      sunWorld,
      viewW,
      viewH,
      settings.maxDomeDist,
      sunSoftEff,
      settings.voxelScale ?? 1
    );

    const w1x = bounds.baseW;
    const h1x = bounds.baseH;
    let ss = Math.max(1, Math.min(4, Math.round(settings.maxSupersample)));
    while (ss > 1 && (w1x * ss > this.maxTex2DSize || h1x * ss > this.maxTex2DSize)) {
      ss--;
    }
    const wSS = w1x * ss;
    const hSS = h1x * ss;
    const margin = 2 * ss;
    const sc = bounds.fitScale * ss;

    this.ensureRenderTargets(wSS, hSS, w1x, h1x);

    // 3. G-Buffer Pass (Voxels + Ground Catcher)
    const tGBuf0 = performance.now();
    const yawMat = rotMatXYZ([0, effYaw, 0]);
    const invYawMat = rotMatXYZ([0, -effYaw, 0]);
    // GLSL mat3 is column-major
    const yawColMajor = new Float32Array([
      yawMat[0], yawMat[3], yawMat[6],
      yawMat[1], yawMat[4], yawMat[7],
      yawMat[2], yawMat[5], yawMat[8],
    ]);
    const invYawColMajor = new Float32Array([
      invYawMat[0], invYawMat[3], invYawMat[6],
      invYawMat[1], invYawMat[4], invYawMat[7],
      invYawMat[2], invYawMat[5], invYawMat[8],
    ]);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboGBuf);
    gl.viewport(0, 0, wSS, hSS);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.depthMask(true);

    gl.clearBufferfv(gl.COLOR, 0, new Float32Array([0, 0, 0, 0]));
    gl.clearBufferfv(gl.COLOR, 1, new Float32Array([0, 1, 0, 0]));
    gl.clearBufferfv(gl.COLOR, 2, new Float32Array([0, 0, 0, 0]));
    gl.clearBufferfi(gl.DEPTH_STENCIL, 0, 1.0, 0);

    // Draw instanced voxel faces
    gl.useProgram(this.progGBufVoxel);
    gl.bindVertexArray(this.faceVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texPartMat);
    gl.uniform1i(gl.getUniformLocation(this.progGBufVoxel, 'uPartMatTex'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.texPalette);
    gl.uniform1i(gl.getUniformLocation(this.progGBufVoxel, 'uPaletteTex'), 1);

    gl.uniformMatrix3fv(gl.getUniformLocation(this.progGBufVoxel, 'uYawMat'), false, yawColMajor);
    gl.uniform3f(gl.getUniformLocation(this.progGBufVoxel, 'uViewVec'), VIEW_VEC[0], VIEW_VEC[1], VIEW_VEC[2]);
    gl.uniform2f(gl.getUniformLocation(this.progGBufVoxel, 'uBufSize'), wSS, hSS);
    gl.uniform2f(gl.getUniformLocation(this.progGBufVoxel, 'uDepthRange'), bounds.minDepth - 2, bounds.maxDepth + 2);
    gl.uniform1f(gl.getUniformLocation(this.progGBufVoxel, 'uOriginX'), bounds.originX);
    gl.uniform1f(gl.getUniformLocation(this.progGBufVoxel, 'uGroundY'), bounds.groundY);
    gl.uniform1f(gl.getUniformLocation(this.progGBufVoxel, 'uSc'), sc);
    gl.uniform1f(gl.getUniformLocation(this.progGBufVoxel, 'uSS'), ss);
    gl.uniform1f(gl.getUniformLocation(this.progGBufVoxel, 'uMargin'), margin);

    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, compiled.faceCount);

    // Draw ground shadow catcher quad behind voxels
    gl.useProgram(this.progGBufGround);
    gl.bindVertexArray(this.emptyVao);
    gl.uniformMatrix3fv(gl.getUniformLocation(this.progGBufGround, 'uInvYawMat'), false, invYawColMajor);
    gl.uniform3f(gl.getUniformLocation(this.progGBufGround, 'uViewVec'), VIEW_VEC[0], VIEW_VEC[1], VIEW_VEC[2]);
    gl.uniform4f(
      gl.getUniformLocation(this.progGBufGround, 'uGroundRect'),
      bounds.groundMinX, bounds.groundMaxX, bounds.groundMinZ, bounds.groundMaxZ
    );
    gl.uniform2f(gl.getUniformLocation(this.progGBufGround, 'uBufSize'), wSS, hSS);
    gl.uniform2f(gl.getUniformLocation(this.progGBufGround, 'uDepthRange'), bounds.minDepth - 2, bounds.maxDepth + 2);
    gl.uniform1f(gl.getUniformLocation(this.progGBufGround, 'uOriginX'), bounds.originX);
    gl.uniform1f(gl.getUniformLocation(this.progGBufGround, 'uGroundY'), bounds.groundY);
    gl.uniform1f(gl.getUniformLocation(this.progGBufGround, 'uSc'), sc);
    gl.uniform1f(gl.getUniformLocation(this.progGBufGround, 'uSS'), ss);
    gl.uniform1f(gl.getUniformLocation(this.progGBufGround, 'uMargin'), margin);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    gl.disable(gl.DEPTH_TEST);
    gl.finish();
    const gbufferMs = performance.now() - tGBuf0;

    // 4. Progressive GPU Path Tracing Passes (chunks of 8 SPP to stay non-blocking & zero-TDR!)
    const tTrace0 = performance.now();
    const targetSPP = settings.aoMode === 'ray' ? Math.max(1, Math.min(128, Math.round(settings.aoRays || 16))) : 1;
    const chunkSPP = targetSPP <= 16 ? targetSPP : 8;
    const numPasses = Math.ceil(targetSPP / chunkSPP);

    // Sun & View directions rotated into model space
    const sunModel = [
      invYawMat[0] * sunWorld[0] + invYawMat[1] * sunWorld[1] + invYawMat[2] * sunWorld[2],
      invYawMat[3] * sunWorld[0] + invYawMat[4] * sunWorld[1] + invYawMat[5] * sunWorld[2],
      invYawMat[6] * sunWorld[0] + invYawMat[7] * sunWorld[1] + invYawMat[8] * sunWorld[2],
    ];
    const viewModel = [
      invYawMat[0] * VIEW_VEC[0] + invYawMat[1] * VIEW_VEC[1] + invYawMat[2] * VIEW_VEC[2],
      invYawMat[3] * VIEW_VEC[0] + invYawMat[4] * VIEW_VEC[1] + invYawMat[5] * VIEW_VEC[2],
      invYawMat[6] * VIEW_VEC[0] + invYawMat[7] * VIEW_VEC[1] + invYawMat[8] * VIEW_VEC[2],
    ];

    let pingIdx = 0; // Accumulation alternates between 0 and 1
    const aoCode = settings.aoMode === 'off' ? 0 : settings.aoMode === 'analytic' ? 1 : 2;

    for (let pass = 0; pass < numPasses; pass++) {
      if (shouldCancel && shouldCancel()) {
        throw new DOMException('Cancelled', 'AbortError');
      }
      const writeIdx = pass % 2;
      const readIdx = 1 - writeIdx;
      const sppThisPass = pass === numPasses - 1 ? targetSPP - pass * chunkSPP : chunkSPP;

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboPing[writeIdx]);
      gl.viewport(0, 0, wSS, hSS);
      gl.useProgram(this.progPathTrace);
      gl.bindVertexArray(this.emptyVao);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.texPos);
      gl.uniform1i(gl.getUniformLocation(this.progPathTrace, 'uPosTex'), 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.texNorm);
      gl.uniform1i(gl.getUniformLocation(this.progPathTrace, 'uNormTex'), 1);

      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.texAlbedo);
      gl.uniform1i(gl.getUniformLocation(this.progPathTrace, 'uAlbedoTex'), 2);

      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, this.texPing[readIdx]);
      gl.uniform1i(gl.getUniformLocation(this.progPathTrace, 'uAccumTex'), 3);

      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_3D, this.texVoxel3D);
      gl.uniform1i(gl.getUniformLocation(this.progPathTrace, 'uVoxelTex'), 4);

      gl.activeTexture(gl.TEXTURE5);
      gl.bindTexture(gl.TEXTURE_3D, this.texBrick3D);
      gl.uniform1i(gl.getUniformLocation(this.progPathTrace, 'uBrickTex'), 5);

      gl.activeTexture(gl.TEXTURE6);
      gl.bindTexture(gl.TEXTURE_2D, this.texPalette);
      gl.uniform1i(gl.getUniformLocation(this.progPathTrace, 'uPaletteTex'), 6);

      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D, this.texLight);
      gl.uniform1i(gl.getUniformLocation(this.progPathTrace, 'uLightTex'), 7);

      gl.uniform3i(gl.getUniformLocation(this.progPathTrace, 'uGridMin'), volume.bMinX, volume.bMinY, volume.bMinZ);
      gl.uniform3i(gl.getUniformLocation(this.progPathTrace, 'uGridSize'), volume.gSx, volume.gSy, volume.gSz);
      gl.uniform3i(gl.getUniformLocation(this.progPathTrace, 'uBrickSize'), volume.bSx, volume.bSy, volume.bSz);
      gl.uniform3f(gl.getUniformLocation(this.progPathTrace, 'uSunDir'), sunModel[0], sunModel[1], sunModel[2]);
      gl.uniform3f(gl.getUniformLocation(this.progPathTrace, 'uViewDirModel'), viewModel[0], viewModel[1], viewModel[2]);
      gl.uniform1f(gl.getUniformLocation(this.progPathTrace, 'uSunIntensity'), settings.sunIntensity);
      gl.uniform1f(gl.getUniformLocation(this.progPathTrace, 'uAmbientIntensity'), settings.ambientIntensity);
      gl.uniform1f(gl.getUniformLocation(this.progPathTrace, 'uMaxDomeDist'), settings.maxDomeDist);
      gl.uniform1f(
        gl.getUniformLocation(this.progPathTrace, 'uSunSoftness'),
        settings.softShadows ? settings.sunSoftness : 0.0
      );
      gl.uniform1f(gl.getUniformLocation(this.progPathTrace, 'uGiStrength'), settings.giStrength);
      gl.uniform1f(gl.getUniformLocation(this.progPathTrace, 'uSpecStrength'), settings.specularStrength);
      gl.uniform1i(gl.getUniformLocation(this.progPathTrace, 'uBounces'), Math.max(1, Math.min(3, settings.giBounces)));
      gl.uniform1i(gl.getUniformLocation(this.progPathTrace, 'uSamplesPerPass'), sppThisPass);
      gl.uniform1i(gl.getUniformLocation(this.progPathTrace, 'uPassIndex'), pass);
      gl.uniform1i(gl.getUniformLocation(this.progPathTrace, 'uTotalSamples'), targetSPP);
      gl.uniform1i(gl.getUniformLocation(this.progPathTrace, 'uAoMode'), aoCode);
      gl.uniform1i(gl.getUniformLocation(this.progPathTrace, 'uShadowMode'), settings.shadowMode === 'sun' ? 1 : 0);
      gl.uniform1i(gl.getUniformLocation(this.progPathTrace, 'uEmissiveGI'), settings.emissiveGI ? 1 : 0);
      gl.uniform1i(gl.getUniformLocation(this.progPathTrace, 'uLightCount'), volume.lightCount);

      gl.drawArrays(gl.TRIANGLES, 0, 3);
      pingIdx = writeIdx;

      if (pass < numPasses - 1) {
        gl.flush();
        if (onProgress) {
          onProgress(Math.min(targetSPP, (pass + 1) * chunkSPP), targetSPP);
        }
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    gl.finish();
    const traceMs = performance.now() - tTrace0;

    // 5. À-Trous Edge-Aware Denoiser (4 passes: step 1, 2, 4, 8; ground-only smoothing when Analytic AO + soft shadows)
    const tDen0 = performance.now();
    const runFullDenoise = settings.denoise && settings.aoMode === 'ray';
    const runGroundDenoise = !runFullDenoise && (settings.denoise || settings.softShadows) && settings.aoMode !== 'off';
    if (runFullDenoise || runGroundDenoise) {
      const steps = runFullDenoise ? [1, 2, 4, 8] : [1, 2, 4];
      gl.useProgram(this.progDenoise);
      gl.bindVertexArray(this.emptyVao);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.texPos);
      gl.uniform1i(gl.getUniformLocation(this.progDenoise, 'uPosTex'), 1);

      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.texNorm);
      gl.uniform1i(gl.getUniformLocation(this.progDenoise, 'uNormTex'), 2);

      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, this.texAlbedo);
      gl.uniform1i(gl.getUniformLocation(this.progDenoise, 'uAlbedoTex'), 3);
      gl.uniform1i(gl.getUniformLocation(this.progDenoise, 'uGroundOnly'), runGroundDenoise ? 1 : 0);

      for (let i = 0; i < steps.length; i++) {
        const dstIdx = 1 - pingIdx;
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboPing[dstIdx]);
        gl.viewport(0, 0, wSS, hSS);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.texPing[pingIdx]);
        gl.uniform1i(gl.getUniformLocation(this.progDenoise, 'uColorTex'), 0);
        gl.uniform1i(gl.getUniformLocation(this.progDenoise, 'uStepSize'), steps[i]);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        pingIdx = dstIdx;
      }
      gl.finish();
    }
    const denoiseMs = performance.now() - tDen0;

    // 6. Post-Process & SSAA Downsample
    const tPost0 = performance.now();
    this.runPostPipeline(settings, pingIdx, wSS, hSS, w1x, h1x);
    gl.finish();

    this.readbackToCanvas(this.fboOut1x, w1x, h1x, this.scratchCanvas1x, true);
    let ssReadDone = false;
    const getCanvasSS = () => {
      if (!ssReadDone) {
        this.readbackToCanvas(this.fboPostSS, wSS, hSS, this.scratchCanvasSS, false);
        unpremultiplyCanvasInPlace(this.scratchCanvasSS);
        ssReadDone = true;
      }
      return this.scratchCanvasSS;
    };

    const postMs = performance.now() - tPost0;
    const totalMs = performance.now() - tTotal0;

    const estCovered = Math.round(wSS * hSS * 0.55);
    const bounces = settings.aoMode === 'ray' ? settings.giBounces : 1;

    const output: BakedWebGLOutput = {
      canvas1x: this.scratchCanvas1x,
      getCanvasSS,
      w1x,
      h1x,
      wSS,
      hSS,
      ss,
      fitScale: bounds.fitScale,
      anchorX: +(bounds.originX + 2).toFixed(2),
      anchorY: +(bounds.groundY + 2).toFixed(2),
      stats: {
        bakeMs: totalMs,
        gbufferMs,
        traceMs,
        denoiseMs,
        postMs,
        faces: compiled.faceCount,
        spp: targetSPP,
        bounces,
        rayCountEst: estCovered * targetSPP * (1 + bounces),
        lightCount: volume.lightCount,
        spriteW: w1x,
        spriteH: h1x,
        ss,
        renderer: 'webgl2',
        cacheHit: yawDeg !== VOXEL_8_ANGLES[0].yawDeg ? 1 : 0,
        cacheMiss: 0,
      },
    };
    return { output, denoisedPingIdx: pingIdx };
  }

  public dispose() {
    const gl = this.gl;
    gl.deleteProgram(this.progGBufVoxel);
    gl.deleteProgram(this.progGBufGround);
    gl.deleteProgram(this.progPathTrace);
    gl.deleteProgram(this.progDenoise);
    gl.deleteProgram(this.progPostTone);
    gl.deleteProgram(this.progDownsample);
  }
}

function unpremultiplyCanvasInPlace(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (a === 0 || a === 255) continue;
    const inv = 255 / a;
    d[i] = Math.min(255, Math.round(d[i] * inv));
    d[i + 1] = Math.min(255, Math.round(d[i + 1] * inv));
    d[i + 2] = Math.min(255, Math.round(d[i + 2] * inv));
  }
  ctx.putImageData(img, 0, 0);
}
