// Auto-extracted verbatim from testrender_testrender.html (Gemini WebGL2 path tracer, v2).
// Do not hand-edit the GLSL below: re-extract if the demo changes.

export const PT_GBUF_VOXEL_VS = `#version 300 es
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

export const PT_GBUF_VOXEL_FS = `#version 300 es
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

export const PT_GBUF_GROUND_VS = `#version 300 es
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

export const PT_GBUF_GROUND_FS = `#version 300 es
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

export const PT_FULLSCREEN_VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  float x = float((gl_VertexID & 1) << 2) - 1.0;
  float y = float((gl_VertexID & 2) << 1) - 1.0;
  vUv = vec2(x, y) * 0.5 + 0.5;
  gl_Position = vec4(x, y, 0.0, 1.0);
}
`;

export const PT_PATHTRACE_FS = `#version 300 es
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
uniform float uShadowDarkness;
uniform float uSpecStrength;
uniform vec3 uGroundColor;
uniform float uGroundReflectance;
// Ground bounce only lights the asset's lowest band: surfaces up to
// uGroundBounceRange voxels above the ground plane, scaled by
// uGroundBounceStrength (0..1, from the Terrain Bounce % slider).
uniform float uGroundBounceRange;
uniform float uGroundBounceStrength;
uniform int uBounces;
uniform int uSamplesPerPass;
uniform int uPassIndex;
uniform int uTotalSamples;
uniform int uAoMode;       // 0=off, 1=analytic, 2=ray/path
uniform int uShadowMode;   // 0=dome+sun, 1=sun only
uniform int uEmissiveGI;
uniform int uLightCount;
uniform int uShadowDataPass; // 1 = encode R:shadowAlpha, G:casterTopH, B:rayHitH, A:mask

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

// Find highest solid voxel Y (world voxel units above ground y=0) in the column at/above hitCell
float columnTopY(ivec3 c) {
  if (any(lessThan(c.xz, ivec2(0))) || any(greaterThanEqual(c.xz, uGridSize.xz))) return 0.0;
  int bx = c.x >> 2;
  int bz = c.z >> 2;
  int minBy = max(0, c.y >> 2);
  for (int by = uBrickSize.y - 1; by >= minBy; by--) {
    if (texelFetch(uBrickTex, ivec3(bx, by, bz), 0).r == 0u) continue;
    int yEnd = min(3, uGridSize.y - 1 - (by << 2));
    int yStart = (by == minBy) ? max(0, c.y - (by << 2)) : 0;
    for (int ly = yEnd; ly >= yStart; ly--) {
      int gy = (by << 2) + ly;
      if (texelFetch(uVoxelTex, ivec3(c.x, gy, c.z), 0).r > 0u) {
        return max(0.0, float(uGridMin.y + gy + 1));
      }
    }
  }
  return max(0.0, float(uGridMin.y + c.y + 1));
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
  // Disetarakan penuh dengan V4 PT (src/standalone/v4PathTracer.ts skyColor)
  float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 horizon = vec3(0.78, 0.80, 0.84);
  vec3 zenith = vec3(0.56, 0.72, 0.96);
  vec3 ground = vec3(0.32, 0.28, 0.24);
  vec3 c = d.y >= 0.0 ? mix(horizon, zenith, pow(max(1e-5, d.y), 0.7)) : mix(horizon * 0.65, ground, clamp(-d.y * 2.0, 0.0, 1.0));
  return c * uAmbientIntensity * (0.65 + 0.35 * h);
}

vec3 evalSunRadiance() {
  // Disetarakan penuh dengan V4 PT (sunCol = vec3(1.0, 0.96, 0.88) * uSunIntensity)
  return vec3(1.0, 0.96, 0.88) * uSunIntensity;
}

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

// Diffuse bounce from the ground plane (model-space y = 0). The ground takes
// the theme terrain colour scaled by uGroundReflectance (0.30) and reflects
// sun + sky + lantern light back onto the surface that sampled this ray.
// Restricted to the receiving surface's height: only surfaces within
// uGroundBounceRange voxels of the ground are lit.
// Strength curve: the slider has its own gain (100% ≈ 2.2× the pre-slider
// bounce, ~45% ≈ the old look, 0% = off) and is deliberately NOT scaled by
// uGiStrength — it is its own control. A small ambient floor keeps the bounce
// visible on shadowed ground and with low Ambient themes; the sky term is a
// fixed upward sample so re-bakes stay deterministic (no extra noise).
vec3 evalGroundBounce(vec3 gp, float receiverY, vec3 throughput, vec2 uSun, vec2 uLamp) {
  if (uGroundBounceStrength <= 0.001 || receiverY >= uGroundBounceRange) return vec3(0.0);
  float heightMask = 1.0 - smoothstep(uGroundBounceRange * 0.5, uGroundBounceRange, receiverY);
  vec3 gN = vec3(0.0, 1.0, 0.0);
  vec3 gOrigin = gp + vec3(0.0, 0.02, 0.0);

  vec3 gSun = vec3(0.0);
  if (uSunIntensity > 0.01 && uSunDir.y > 0.005) {
    vec3 sDir = sampleCone(uSunDir, uSunSoftness, uSun);
    float nds = max(0.0, sDir.y);
    if (nds > 0.001) {
      float sht; vec3 shn; uint shp;
      if (!traceVoxelRay(gOrigin, sDir, 520.0, true, sht, shn, shp)) {
        gSun = evalSunRadiance() * nds;
      }
    }
  }

  vec3 gLamp = sampleDirectLanterns(gOrigin, gN, uLamp);
  vec3 irr = gSun + evalSky(gN) + vec3(0.22) + gLamp * 0.5;
  float gain = uGroundBounceStrength * 2.2;
  vec3 groundAlbedo = uGroundColor * uGroundReflectance;
  return throughput * groundAlbedo * irr * (gain * heightMask);
}

// Resolves primary ray origin outside quantized 3D voxel cell (handles 0.5-voxel offsets and rotated parts)
vec3 traceSurfacePath(vec3 pos, vec3 n, vec3 albedo, float specCoef, vec2 u0, inout uint rng) {
  vec3 ro = findSafeOrigin(pos, n);
  vec3 sunColor = evalSunRadiance();
  // GI intensity mengali SEMUA indirect/ambient (sky + bounce + ground),
  // dinormalisasi ke default 0.85 supaya setara dengan V4 PT.
  float giScale = max(0.0, uGiStrength) / 0.85;

  if (uAoMode != 2) {
    float skyVis = (uAoMode == 1) ? analyticAO(pos, n) : 1.0;
    float nds = max(0.0, dot(n, uSunDir));
    float sunVis = 1.0;
    if (nds > 0.01 && uSunIntensity > 0.01) {
      vec3 sDir = sampleCone(uSunDir, uSunSoftness, u0);
      float ht; vec3 hn; uint hp;
      if (traceVoxelRay(ro, sDir, 160.0, true, ht, hn, hp)) sunVis = 0.0;
    }
    vec3 direct = sunColor * (nds * sunVis * 0.92);
    vec3 amb = evalSky(n) * (0.24 + 0.76 * skyVis) * (giScale * 0.88);
    vec3 lantern = sampleDirectLanterns(ro, n, rand2(rng)) * (giScale * 0.88);
    return albedo * (direct + amb + lantern);
  }

  vec3 directRad = vec3(0.0);
  vec3 giRad = vec3(0.0);
  vec3 throughput = albedo;
  vec3 curPos = ro;
  vec3 curN = n;
  float curSpec = specCoef * uSpecStrength;
  vec3 viewDir = normalize(uViewDirModel);

  // Primary direct specular + diffuse sun NEE + indirect GI (disetarakan dengan V4 PT)
  for (int b = 0; b < 3; b++) {
    if (b >= uBounces) break;
    vec2 uSun = (b == 0) ? u0 : rand2(rng);
    vec2 uLight = rand2(rng);
    vec2 uBounce = (b == 0) ? fract(u0 + vec2(0.37, 0.73)) : rand2(rng);

    // 1. Direct Sun NEE (b=0 → 0.92, bounce → 0.6 persis V4 PT)
    vec3 sDir = sampleCone(uSunDir, uSunSoftness, uSun);
    float nds = max(0.0, dot(curN, sDir));
    if (nds > 0.005 && uSunIntensity > 0.01) {
      float ht; vec3 hn; uint hp;
      if (!traceVoxelRay(curPos, sDir, 160.0, true, ht, hn, hp)) {
        vec3 sunIrr = sunColor * nds;
        if (b == 0) {
          directRad += throughput * sunIrr * 0.92;
          if (curSpec > 0.02) {
            vec3 hv = sDir + viewDir;
            float hLen = length(hv);
            if (hLen > 1e-4) {
              vec3 H = hv / hLen;
              float ndh = max(0.0, dot(curN, H));
              float oneMinusNdv = max(1e-5, 1.0 - clamp(dot(curN, viewDir), 0.0, 1.0));
              float fresnel = 0.04 + 0.96 * pow(oneMinusNdv, 5.0);
              float specVal = ggxD(ndh, mix(0.6, 0.22, curSpec)) * fresnel * curSpec * 0.22;
              directRad += sunColor * (specVal * nds);
            }
          }
        } else {
          giRad += throughput * sunIrr * 0.6;
        }
      }
    }

    // 2. Direct Emissive Lantern NEE
    giRad += throughput * sampleDirectLanterns(curPos, curN, uLight);

    // 3. Indirect / Sky Hemisphere Bounce
    vec3 bounceDir = sampleCosineHemisphere(curN, uBounce);
    float maxD = (b == 0) ? uMaxDomeDist : min(uMaxDomeDist, 14.0);
    float ht; vec3 hn; uint hp;
    bool hit = traceVoxelRay(curPos, bounceDir, maxD, false, ht, hn, hp);

    // Ground plane intersection at model y = 0. The G-buffer ground sits at
    // world y = -0.002 and yaw only rotates around Y, so model y = 0 matches.
    float tGround = 1e9;
    bool hitGround = false;
    if (bounceDir.y < -1e-4) {
      float tg = -curPos.y / bounceDir.y;
      if (tg > 0.002 && tg < maxD && (!hit || tg < ht)) {
        tGround = tg;
        hitGround = true;
      }
    }
    if (!hit && !hitGround) {
      giRad += throughput * evalSky(bounceDir);
      break;
    }
    if (hitGround) {
      vec3 gp = curPos + bounceDir * tGround;
      giRad += evalGroundBounce(gp, curPos.y, throughput, rand2(rng), rand2(rng));
      break;
    }

    vec4 hP0 = texelFetch(uPaletteTex, ivec2(int(hp), 0), 0);
    vec4 hP1 = texelFetch(uPaletteTex, ivec2(int(hp), 1), 0);
    if (hP1.z > 0.5) {
      // Hit emissive voxel directly (1.4 persis V4 PT)
      if (uEmissiveGI != 0) {
        giRad += throughput * hP0.rgb * (hP1.y * 1.4);
      }
      break;
    }

    if (b + 1 >= uBounces) {
      // Fast final sky approximation at secondary hit for richer GI without extra bounce cost
      float approxVis = 0.35 + 0.35 * max(0.0, hn.y);
      giRad += throughput * hP0.rgb * evalSky(hn) * (approxVis * 0.85);
      break;
    }

    throughput *= hP0.rgb * 0.85; // skala GI diterapkan sekali di giScale akhir (persis V4 PT)
    curPos = curPos + bounceDir * ht + hn * 0.02;
    curN = hn;
  }

  return clamp(directRad + min(giRad, vec3(4.5)) * (giScale * 0.88), vec3(0.0), vec3(6.0));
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
      float sunTopH = 0.0;
      float sunHitH = 0.0;
      if (uSunIntensity > 0.01) {
        vec3 sDir = sampleCone(uSunDir, uSunSoftness, u0);
        float ht; vec3 hn; uint hp;
        if (traceVoxelRay(ro, sDir, 520.0, uShadowDataPass == 0, ht, hn, hp)) {
          sunVis = 0.0;
          if (uShadowDataPass == 1) {
            vec3 hitP = ro + sDir * (ht + 0.04);
            ivec3 hCell = clamp(ivec3(floor(hitP - vec3(uGridMin))), ivec3(0), uGridSize - 1);
            sunTopH = clamp(columnTopY(hCell), 0.0, 255.0);
            sunHitH = clamp(ro.y + sDir.y * ht, 0.0, 255.0);
          }
        }
      }

      float giScale = max(0.0, uGiStrength) / 0.85;
      vec3 bDir = sampleCosineHemisphere(vec3(0.0, 1.0, 0.0), fract(u0 + vec2(0.41, 0.67)));
      vec3 openSky = evalSky(bDir) * giScale;
      vec3 skyContrib = openSky;
      float aoTopH = 0.0;
      float aoHitH = 0.0;
      if (uShadowMode == 0 && uAoMode == 2) {
        float ht; vec3 hn; uint hp;
        if (traceVoxelRay(ro, bDir, uMaxDomeDist, false, ht, hn, hp)) {
          vec4 hP0 = texelFetch(uPaletteTex, ivec2(int(hp), 0), 0);
          vec4 hP1 = texelFetch(uPaletteTex, ivec2(int(hp), 1), 0);
          if (hP1.z > 0.5 && uEmissiveGI != 0) {
            skyContrib = hP0.rgb * (hP1.y * 0.45 * giScale);
          } else {
            skyContrib = hP0.rgb * evalSky(hn) * (0.238 * giScale); // 0.28 * 0.85 * giScale (persis V4 PT)
          }
          if (uShadowDataPass == 1 && sunVis > 0.5) {
            vec3 hitP = ro + bDir * (ht + 0.04);
            ivec3 hCell = clamp(ivec3(floor(hitP - vec3(uGridMin))), ivec3(0), uGridSize - 1);
            aoTopH = clamp(columnTopY(hCell), 0.0, 255.0);
            aoHitH = clamp(ro.y + bDir.y * ht, 0.0, 255.0);
          }
        }
      } else if (uShadowMode == 1) {
        skyContrib = skyUp * giScale;
        openSky = skyUp * giScale;
      }

      vec3 lantern = sampleDirectLanterns(ro, vec3(0.0, 1.0, 0.0), rand2(rng));
      float litRefLum = max(0.05, dot(sunColor * sunNdy + openSky, vec3(0.299, 0.587, 0.114)));
      vec3 totalGround = sunColor * (sunNdy * sunVis) + skyContrib + lantern * 0.35;
      float lum = dot(totalGround, vec3(0.299, 0.587, 0.114));
      float alpha = clamp((1.0 - (lum / litRefLum)) * uShadowDarkness, 0.0, 1.0);
      if (uShadowDataPass == 1) {
        float casterTop = (sunVis < 0.5) ? sunTopH : aoTopH;
        float hitElev = (sunVis < 0.5) ? sunHitH : aoHitH;
        sampleAccum += vec4(alpha, (casterTop / 255.0) * alpha, (hitElev / 255.0) * alpha, alpha);
      } else {
        vec3 baseShadow = vec3(0.075, 0.090, 0.130) + lantern * 0.06;
        sampleAccum += vec4(baseShadow * alpha, alpha);
      }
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

export const PT_DENOISE_FS = `#version 300 es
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

export const PT_POST_FS = `#version 300 es
precision highp float;

uniform highp sampler2D uColorTex;
uniform highp sampler2D uPosTex;
uniform float uInvGamma;
uniform int uToneMap; // 0=classic, 1=aces
uniform int uSharpen;
uniform float uSharpAmount;
uniform int uShadowDataPass;

out vec4 oColor;

vec4 mapSample(ivec2 pix) {
  vec4 c = texelFetch(uColorTex, pix, 0);
  vec4 p = texelFetch(uPosTex, pix, 0);
  if (p.w < 0.5) return vec4(0.0);
  if (p.w > 1.5) {
    float a = clamp(c.a, 0.0, 1.0);
    if (a < 0.004) return vec4(0.0);
    if (uShadowDataPass == 1) {
      // Unpremultiply casterTopH (G) & rayHitH (B), apply gamma to shadow alpha (persis V4 PT)
      float topH = clamp(c.g / a, 0.0, 1.0);
      float hitH = clamp(c.b / a, 0.0, 1.0);
      float ga = 1.0 - pow(1.0 - clamp(c.r, 0.0, 1.0), uInvGamma);
      return vec4(ga, topH, hitH, 1.0);
    }
    // Ground shadow premultiplied (gamma pada alpha, RGB pass-through — persis V4 PT)
    vec3 straight = clamp(c.rgb / a, 0.0, 1.0);
    float ga = 1.0 - pow(1.0 - a, uInvGamma);
    return vec4(straight * ga, ga);
  }
  vec3 rgb = max(c.rgb, vec3(0.0));
  // Tone mapping tidak dipakai di bake (tone ada di game sebagai filter akhir).
  rgb = clamp(rgb, 0.0, 1.0);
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

export const PT_DOWNSAMPLE_FS = `#version 300 es
precision highp float;

uniform highp sampler2D uSrcTex;
uniform ivec2 uSrcSize;
uniform ivec2 uDstSize;
uniform int uAxis;      // 0 = horizontal, 1 = vertical
uniform int uFilter;    // 0 = lanczos, 1 = box, 2 = bilinear
uniform float uSS;
uniform int uUnpremul;
uniform int uShadowDataPass;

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

  if (uShadowDataPass == 1) {
    if (uUnpremul == 1) {
      if (result.r > 0.004 && result.a > 0.004) {
        float invCov = 1.0 / max(result.a, 0.05);
        result = vec4(
          clamp(result.r, 0.0, 1.0),
          clamp(result.g * invCov, 0.0, 1.0),
          clamp(result.b * invCov, 0.0, 1.0),
          1.0
        );
      } else {
        result = vec4(0.0);
      }
    }
  } else if (uUnpremul == 1) {
    if (result.a > 1e-4) {
      result.rgb = clamp(result.rgb / result.a, 0.0, 1.0);
    } else {
      result = vec4(0.0);
    }
  }
  oColor = result;
}
`;
