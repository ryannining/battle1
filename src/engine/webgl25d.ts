import type { ProjectileBlendMode, TimeOfDay, WeatherType } from '../types/game';
import type { ContinuousLandscape } from './landscapeGenerator';
import type { PixelSpriteAtlas } from './spriteAtlas';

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

export const DEFAULT_ZBUFFER_EFFECTS: ZBufferEffects = {
  enabled: true,
  xraySilhouette: true,
  softParticles: true,
  dynamicGlow: true,
  ssao: true,
  depthHaze: true,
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
uniform vec2 uTorches[16];
uniform int uTorchCount;
uniform vec4 uTownBounds[2];
uniform int uTownCount;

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

void main() {
  vec4 mask = texture(uMaskTex, vUv);
  float water = mask.r;
  float road = mask.g;
  float trench = mask.b;
  float grassVar = mask.a;

  // Rotated, domain-warped 3-octave FBM (can be toggled OFF in Settings for max FPS)
  float n1 = 0.5;
  float n2 = 0.5;
  float n3 = 0.5;
  float n4 = 0.5;
  vec2 voxPos = vWorldPos;
  float clod = 0.0;
  float fineGrain = 0.0;
  float detail = 0.5;
  float grassBlend = smoothstep(0.32, 0.68, grassVar);
  float pebble = 0.0;
  float tuft = 0.5;

  if (uTerrainDetail > 0.5) {
    vec2 isoGrid = floor(vec2((vWorldPos.x - vWorldPos.y) * 1.12, (vWorldPos.x + vWorldPos.y) * 0.56) * 2.0) / 2.0;
    voxPos = vec2((isoGrid.x / 1.12 + isoGrid.y / 0.56) * 0.5, (isoGrid.y / 0.56 - isoGrid.x / 1.12) * 0.5);
    mat2 rot2 = mat2(0.80, -0.60, 0.60, 0.80);
    mat2 rot3 = mat2(0.45, 0.89, -0.89, 0.45);
    n1 = noise(voxPos * 0.08);
    n2 = noise((rot2 * voxPos) * 0.30);
    vec2 wPos = voxPos + vec2(n1 - 0.5, n2 - 0.5) * 3.4;
    n3 = noise((rot3 * wPos) * 0.85);
    n4 = noise((rot2 * wPos) * 1.95);
    clod = (n4 - 0.5) * 0.065;
    fineGrain = (n4 - 0.5) * 0.05;
    detail = n1 * 0.45 + n2 * 0.30 + n3 * 0.15 + n4 * 0.10;
    float grassRaw = grassVar * 0.62 + (n1 * 0.45 + n2 * 0.35 + n3 * 0.20) * 0.38;
    grassBlend = smoothstep(0.36, 0.60, grassRaw + (n4 - 0.5) * 0.14);
    pebble = smoothstep(0.74, 0.88, n3 * 0.45 + n4 * 0.55);
    tuft = smoothstep(0.35, 0.70, n3 * 0.55 + n4 * 0.45);
  }

  vec3 dryLoam = mix(vec3(0.61, 0.50, 0.34), vec3(0.56, 0.39, 0.29), uMarsTheme);
  vec3 richEarth = mix(vec3(0.49, 0.39, 0.25), vec3(0.46, 0.31, 0.23), uMarsTheme);
  vec3 grassOlive = mix(vec3(0.36, 0.45, 0.21), vec3(0.49, 0.35, 0.27), uMarsTheme);
  vec3 grassLush = mix(vec3(0.46, 0.55, 0.27), vec3(0.42, 0.30, 0.24), uMarsTheme);

  vec3 soil = mix(richEarth, dryLoam, smoothstep(0.25, 0.75, n1 * 0.55 + n3 * 0.45));
  soil += (n4 - 0.5) * 0.07 + clod;
  soil = mix(soil, soil * 0.84 + vec3(0.06, 0.05, 0.04), pebble * 0.45);

  vec3 meadow = mix(grassOlive, grassLush, tuft);
  meadow += (n4 - 0.5) * 0.06 + fineGrain * 0.85;

  vec3 ground = mix(soil, meadow, grassBlend) + fineGrain * (1.0 - grassBlend * 0.25);

  // Road & Stone Courtyard Paver spline blending across all generated Fortresses
  bool insideFortress = false;
  bool nearFortress = false;
  float moatZone = 0.0;
  for (int i = 0; i < 2; i++) {
    if (i >= uTownCount) break;
    vec4 tb = uTownBounds[i];
    if (vWorldPos.x > tb.x - 10.0 && vWorldPos.x < tb.z + 10.0 && vWorldPos.y > tb.y - 10.0 && vWorldPos.y < tb.w + 10.0) {
      insideFortress = true;
    }
    if (vWorldPos.x > tb.x - 64.0 && vWorldPos.x < tb.z + 64.0 && vWorldPos.y > tb.y - 64.0 && vWorldPos.y < tb.w + 64.0) {
      nearFortress = true;
    }
    float distBox = max(
      max(tb.x - vWorldPos.x, vWorldPos.x - tb.z),
      max(tb.y - vWorldPos.y, vWorldPos.y - tb.w)
    );
    moatZone = max(moatZone, 1.0 - smoothstep(48.0, 68.0, distBox));
  }
  vec3 dirtTrack = mix(
    mix(vec3(0.66, 0.56, 0.41), vec3(0.53, 0.44, 0.31), n2 * 0.6 + n3 * 0.4),
    mix(vec3(0.44, 0.37, 0.33), vec3(0.37, 0.31, 0.28), n2 * 0.6 + n3 * 0.4),
    uMarsTheme
  );
  dirtTrack += (n4 - 0.5) * 0.07 + clod * 0.65;
  dirtTrack = mix(dirtTrack, dirtTrack * 0.84 + vec3(0.06, 0.05, 0.04), pebble * 0.45);

  vec2 tileId = floor(voxPos * 0.45);
  vec2 tileUv = fract(voxPos * 0.45);
  float seam = min(min(tileUv.x, 1.0 - tileUv.x), min(tileUv.y, 1.0 - tileUv.y));
  float mortar = 1.0 - smoothstep(0.03, 0.10, seam);
  float tileVar = (hash(tileId) - 0.5) * 0.12;
  vec3 stonePaver = mix(
    mix(vec3(0.71, 0.69, 0.63), vec3(0.60, 0.58, 0.53), n2 * 0.5 + n3 * 0.5),
    mix(vec3(0.50, 0.49, 0.47), vec3(0.42, 0.41, 0.39), n2 * 0.5 + n3 * 0.5),
    uMarsTheme
  ) + tileVar + fineGrain * 0.6;
  stonePaver = mix(stonePaver, stonePaver * 0.68, mortar * 0.55);
  vec3 roadColor = insideFortress ? stonePaver : dirtTrack;
  ground = mix(ground, roadColor, smoothstep(0.16, 0.58, road));
  if (insideFortress) {
    // Subtle warm packed stone courtyard tint inside town walls
    ground = mix(ground, stonePaver * 0.96, 0.24);
  }

  // Siege trench spline shading with dark timber lip
  vec3 trenchColor = vec3(0.30, 0.22, 0.14);
  ground = mix(ground, trenchColor, smoothstep(0.15, 0.65, trench));

  // Snow dusting on hills & high ground
  if (uSnowFactor > 0.01) {
    float snowMask = smoothstep(0.35, 0.85, detail + (vHeight * 0.02)) * uSnowFactor * (1.0 - smoothstep(0.2, 0.6, water));
    ground = mix(ground, vec3(0.84, 0.88, 0.92), snowMask * 0.72);
  }

  // Dynamic troop footprint & wheel-rut trails that gradually recover according to weather
  float rawTrail = texture(uTrailTex, vUv).r;
  float landTrail = smoothstep(0.03, 0.88, rawTrail) * (1.0 - smoothstep(0.24, 0.56, water));
  if (landTrail > 0.005) {
    float surfaceScale = insideFortress ? 0.34 : 1.0;
    float tAmt = landTrail * surfaceScale;
    float trackGrain = 0.84 + 0.32 * noise(vWorldPos * 0.45);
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

  // Water spline: natural river banks outside, crisp stone-lined moat embankment near fortresses
  // Wherever a road crosses water/moat, blend into a shallow water ford mixing road + water colors!
  float fordMask = smoothstep(0.14, 0.56, road);
  float shore = smoothstep(0.06, 0.28, water);
  vec3 bankColor = nearFortress
    ? vec3(0.62, 0.59, 0.52)
    : mix(vec3(0.70, 0.61, 0.44), vec3(0.62, 0.45, 0.35), uMarsTheme);
  ground = mix(ground, bankColor, shore * (1.0 - smoothstep(0.26, 0.48, water)) * (1.0 - fordMask * 0.75));

  float waterReflect = 0.0;
  if (water > 0.20) {
    // Fortress moat (moatZone): calm, still, darker deep water; open river: flowing current & bright shallow edge
    float flowSpd = mix(1.0, 0.08, moatZone);
    float rFine1 = noise(voxPos * 0.85 + vec2(uTime * 0.55 * flowSpd, -uTime * 0.38 * flowSpd));
    float rFine2 = noise(voxPos * 1.45 - vec2(uTime * 0.45 * flowSpd, uTime * 0.62 * flowSpd));
    float ripple = (rFine1 * 0.6 + rFine2 * 0.4) - 0.5;
    float glint = smoothstep(0.22, 0.34, ripple) * (1.0 - moatZone);

    vec3 riverDeep = mix(vec3(0.11, 0.34, 0.48), vec3(0.14, 0.28, 0.38), uMarsTheme);
    vec3 riverShallow = mix(vec3(0.26, 0.62, 0.74), vec3(0.28, 0.50, 0.58), uMarsTheme);
    vec3 moatDeep = mix(vec3(0.13, 0.30, 0.39), vec3(0.14, 0.27, 0.35), uMarsTheme);
    vec3 moatShallow = mix(vec3(0.19, 0.41, 0.49), vec3(0.20, 0.36, 0.44), uMarsTheme);

    vec3 deepWater = mix(riverDeep, moatDeep, moatZone);
    vec3 shallowWater = mix(riverShallow, moatShallow, moatZone);
    vec3 waterCol = mix(shallowWater, deepWater, smoothstep(0.24, 0.92, water));
    // Subtle bright edge highlight / foam along shallow river bank (fades smoothly around moat)
    float edgeFoam = smoothstep(0.21, 0.30, water) * (1.0 - smoothstep(0.32, 0.46, water)) * smoothstep(0.42, 0.72, rFine1) * (1.0 - moatZone);
    waterCol += vec3(0.18, 0.24, 0.26) * edgeFoam;
    waterCol += vec3(0.09, 0.14, 0.17) * ripple * mix(1.0, 0.35, moatZone) + vec3(0.16, 0.21, 0.24) * glint;

    // Shallow crossing ford: wet road gravel/stone mixed smoothly with translucent turquoise water & fine ripples
    vec3 wetRoad = mix(roadColor * 0.82, vec3(0.54, 0.57, 0.49), 0.28);
    vec3 fordCol = mix(wetRoad, shallowWater + vec3(0.04, 0.08, 0.08), 0.44);
    fordCol += vec3(0.08, 0.10, 0.10) * abs(ripple) * (0.5 + 0.5 * n2);

    vec3 finalWater = mix(waterCol, fordCol, fordMask);
    float waterAlpha = smoothstep(0.22, 0.46, water) * mix(1.0, 0.82, fordMask);
    waterReflect = waterAlpha * (1.0 - fordMask * 0.85);
    ground = mix(ground, finalWater, waterAlpha);
  }

  // Wet rain darkening
  if (uRainFactor > 0.01) {
    ground *= (1.0 - uRainFactor * 0.14);
  }

  // 2.5D Directional sun/moon heightmap lighting with hardware-derivative micro-bump (0 extra noise calls!)
  float hC = n3 * 0.60 + n4 * 0.40;
  float dryLand = uTerrainDetail > 0.5 ? (1.0 - smoothstep(0.18, 0.42, water)) : 0.0;
  vec3 microBump = vec3(-dFdx(hC), dFdy(hC), 0.0) * (1.8 * dryLand);
  vec3 surfNormal = normalize(mix(normalize(vNormal + microBump), vec3(0.0, 0.0, 1.0), smoothstep(0.22, 0.45, water)));
  float diff = max(0.0, dot(surfNormal, normalize(uSunDir)));
  vec3 lit = ground * (uAmbientColor + uSunColor * diff * 0.82);

  // Warm flickering torch point lights at Dusk/Night
  if (uNightFactor > 0.05) {
    float flicker = 0.92 + 0.08 * sin(uTime * 11.0 + vWorldPos.x * 0.1);
    for (int i = 0; i < 16; i++) {
      if (i >= uTorchCount) break;
      float d = distance(vWorldPos, uTorches[i]);
      float atten = max(0.0, 1.0 - d / 95.0);
      atten = atten * atten;
      lit += ground * vec3(1.15, 0.62, 0.22) * atten * uNightFactor * 1.45 * flicker;
    }
  }

  // Volumetric drifting fog wash
  if (uFogFactor > 0.01) {
    float fogNoise = noise(vWorldPos * 0.014 + vec2(uTime * 0.12, uTime * 0.06));
    float fogAmt = smoothstep(0.25, 0.85, fogNoise) * uFogFactor * 0.55;
    vec3 fogColor = mix(vec3(0.76, 0.79, 0.77), vec3(0.16, 0.20, 0.28), uNightFactor);
    lit = mix(lit, fogColor, fogAmt);
  }

  // Scouting Fog of War: unscouted (0.0) is dark, previously scouted (0.55) is softly dimmed, active vision (1.0) is bright
  float explore = texture(uFogExploreTex, vUv).r;
  float visBright = mix(0.22, 0.72, smoothstep(0.05, 0.50, explore));
  visBright = mix(visBright, 1.0, smoothstep(0.60, 0.95, explore));
  lit *= visBright;

  outColor = vec4(lit, 1.0 - clamp(waterReflect, 0.0, 0.9) * 0.85);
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

uniform vec2 uViewport;
uniform float uDepthMax;
uniform highp int uPassMode;

out vec2 vUv;
out vec4 vTint;
out float vEmissive;
out float vBaseDepth;
out float vXray;

void main() {
  // Early vertex-stage culling: reject non-matching instances before rasterizer runs!
  if (
    (uPassMode == 1 && (aXray < -0.5 || aTint.a < 0.98)) ||
    (uPassMode == 2 && aTint.a < 0.98) ||
    (uPassMode == 3 && (aXray < 0.5 || aTint.a < 0.98)) ||
    (uPassMode == 4 && aTint.a >= 0.98)
  ) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  vec2 pxPos = aPosSize.xy + aCorner * aPosSize.zw;
  float ndcX = (pxPos.x / uViewport.x) * 2.0 - 1.0;
  float ndcY = 1.0 - (pxPos.y / uViewport.y) * 2.0;
  float ndcZ = 1.0 - 2.0 * clamp(aBaseDepth / max(1.0, uDepthMax), 0.001, 0.999);
  gl_Position = vec4(ndcX, ndcY, ndcZ, 1.0);

  vUv = mix(aUvRect.xy, aUvRect.zw, aCorner);
  vTint = aTint;
  vEmissive = aEmissive;
  vBaseDepth = aBaseDepth;
  vXray = aXray;
}
`;

const SPRITE_FS = `#version 300 es
precision highp float;

in vec2 vUv;
in vec4 vTint;
in float vEmissive;
in float vBaseDepth;
in float vXray;

uniform sampler2D uAtlasTex;
uniform sampler2D uDepthAtlasTex;
uniform vec3 uSpriteLight;
uniform float uDepthMax;
uniform highp int uPassMode; // 0 = legacy, 1 = opaque Z-write, 2 = ground shadow (no depth test), 3 = xray silhouette, 4 = fading/alpha sprite

out vec4 outColor;

void main() {
  vec4 tex = texture(uAtlasTex, vUv);
  if (tex.a < 0.01) discard;

  if (uPassMode == 1) {
    if (vXray < -0.5 || tex.a < 0.90 || vTint.a < 0.98) discard;
  } else if (uPassMode == 2) {
    if (vTint.a < 0.98 || (tex.a >= 0.90 && vXray >= -0.5)) discard;
  } else if (uPassMode == 3) {
    if (vXray < 0.5 || tex.a < 0.85 || vTint.a < 0.98) discard;
  } else if (uPassMode == 4) {
    if (vTint.a >= 0.98) discard;
  }

  float dTex = texture(uDepthAtlasTex, vUv).r;
  float localDepth = dTex > 0.002
    ? ((dTex * 255.0 - 128.0) * (96.0 / 127.0)) * 0.1976
    : -0.6;
  float fragDepthWorld = vBaseDepth + localDepth;
  gl_FragDepth = 1.0 - clamp(fragDepthWorld / max(1.0, uDepthMax), 0.001, 0.999);

  if (uPassMode == 3) {
    vec3 silCol = mix(vTint.rgb, vec3(0.95, 0.95, 1.0), 0.25);
    outColor = vec4(silCol, 0.42);
    return;
  }

  vec3 lit = mix(tex.rgb * uSpriteLight, tex.rgb * 1.25, vEmissive);
  outColor = vec4(lit * vTint.rgb, uPassMode == 1 ? 0.94 : tex.a * vTint.a);
}
`;

// Early-Z friendly sprite shader (does NOT write gl_FragDepth) for Pass 0 (legacy), 2 (shadows/floor), 3 (X-ray), 4 (fading)
const SPRITE_FLAT_FS = `#version 300 es
precision highp float;

in vec2 vUv;
in vec4 vTint;
in float vEmissive;
in float vBaseDepth;
in float vXray;

uniform sampler2D uAtlasTex;
uniform vec3 uSpriteLight;
uniform highp int uPassMode;

out vec4 outColor;

void main() {
  vec4 tex = texture(uAtlasTex, vUv);
  if (tex.a < 0.01) discard;

  if (uPassMode == 2) {
    if (vTint.a < 0.98 || (tex.a >= 0.90 && vXray >= -0.5)) discard;
  } else if (uPassMode == 3) {
    if (vXray < 0.5 || tex.a < 0.85 || vTint.a < 0.98) discard;
    vec3 silCol = mix(vTint.rgb, vec3(0.95, 0.95, 1.0), 0.25);
    outColor = vec4(silCol, 0.42);
    return;
  } else if (uPassMode == 4) {
    if (vTint.a >= 0.98) discard;
  }

  vec3 lit = mix(tex.rgb * uSpriteLight, tex.rgb * 1.25, vEmissive);
  outColor = vec4(lit * vTint.rgb, uPassMode == 1 ? 0.94 : tex.a * vTint.a);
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

void main() {
  vec2 pxPos = aRect.xy + aCorner * aRect.zw;
  float ndcX = (pxPos.x / uViewport.x) * 2.0 - 1.0;
  float ndcY = 1.0 - (pxPos.y / uViewport.y) * 2.0;
  gl_Position = vec4(ndcX, ndcY, 0.0, 1.0);
  vColor = aColor;
  float approxWorld = uCamY + pxPos.y / max(0.25, uZoom);
  vApproxDepth = 1.0 - clamp(approxWorld / max(1.0, uDepthMax), 0.001, 0.999);
  vIsSoft = (aRect.z >= 3.0 && aRect.w >= 3.0) ? 1.0 : 0.0;
}
`;

const PARTICLE_FS = `#version 300 es
precision highp float;
in vec4 vColor;
in float vApproxDepth;
in float vIsSoft;

uniform sampler2D uDepthTex;
uniform vec2 uViewport;
uniform float uSoftParticles;

out vec4 outColor;

void main() {
  float a = vColor.a;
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

  // 7. Screen-Space Reflections (SSR) on rivers & moats (8 fast steps)
  if (uSsr > 0.5 && base.a < 0.88) {
    float waterMask = clamp((0.90 - base.a) * 1.35, 0.0, 1.0);
    float w1 = sin(vUv.y * 190.0 + vUv.x * 85.0 + uTime * 3.2);
    float w2 = cos(vUv.y * 115.0 - vUv.x * 130.0 - uTime * 2.4);
    float waveX = (w1 * w2) * 0.0032;
    float waveY = (w1 + w2) * 0.0011;
    int dryCount = 0;
    for (int k = 1; k <= 8; k++) {
      float stepFrac = float(k) / 8.0;
      vec2 rUv = vUv + vec2(waveX * stepFrac, float(k) * 0.0095 + waveY);
      if (rUv.y > 0.995) break;
      vec4 hitSample = texture(uSceneTex, rUv);
      if (hitSample.a > 0.90 && hitSample.a < 0.975) {
        vec2 mirrorUv = min(vec2(0.995), vUv + vec2(waveX * 1.35, float(k) * 0.015 + waveY));
        vec4 mirSample = texture(uSceneTex, mirrorUv);
        vec3 reflCol = (mirSample.a > 0.90 && mirSample.a < 0.975) ? mirSample.rgb : hitSample.rgb;
        float fade = (1.0 - stepFrac * 0.78) * waterMask;
        col = mix(col, reflCol * vec3(0.84, 0.92, 0.98), fade * 0.38);
        break;
      } else if (hitSample.a >= 0.975) {
        dryCount++;
        if (dryCount > 2) break;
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

  // 6. Depth of Field (Tilt-Shift Diorama) - skip blur in focused center band
  if (uDof > 0.5) {
    float focusD = texture(uDepthTex, vec2(0.5, 0.5)).r;
    float coc = smoothstep(0.16, 0.48, abs(vUv.y - 0.5) * 0.85 + abs(dCenter - focusD) * 2.2);
    if (coc > 0.08) {
      vec2 off = (1.0 / uViewport) * (1.15 * coc);
      vec3 blur = base.rgb * 0.36 + (
        texture(uSceneTex, vUv + vec2(off.x, 0.0)).rgb +
        texture(uSceneTex, vUv - vec2(off.x, 0.0)).rgb +
        texture(uSceneTex, vUv + vec2(0.0, off.y)).rgb +
        texture(uSceneTex, vUv - vec2(0.0, off.y)).rgb
      ) * 0.16;
      col = mix(col, blur, coc * 0.58);
    }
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
    vec3 dayHaze = mix(vec3(0.76, 0.82, 0.88), vec3(0.82, 0.58, 0.44), uMarsTheme);
    vec3 hazeCol = mix(dayHaze, vec3(0.14, 0.18, 0.28), uNightFactor);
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
  private spriteProg: WebGLProgram;
  private spriteFlatProg: WebGLProgram;
  private particleProg: WebGLProgram;
  private lineProg: WebGLProgram;
  private postProg: WebGLProgram;
  private uniformCache = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  private torchArr = new Float32Array(32);
  private glowPos = new Float32Array(36);
  private glowCol = new Float32Array(36);

  private terrainVao: WebGLVertexArrayObject;
  private terrainVbo: WebGLBuffer;
  private terrainVertexCount = 0;
  private maskTex: WebGLTexture;
  private trailTex: WebGLTexture;
  private trailTexSize = 256;
  private fogTex: WebGLTexture;
  private fogTexSize = 128;

  private atlasTex: WebGLTexture;
  private depthAtlasTex: WebGLTexture;
  private quadBuf: WebGLBuffer;
  private spriteVao: WebGLVertexArrayObject;
  private spriteInstanceBuf: WebGLBuffer;
  private spriteData = new Float32Array(MAX_INSTANCES * 15);

  private particleVao: WebGLVertexArrayObject;
  private particleInstanceBuf: WebGLBuffer;
  private particleData = new Float32Array(MAX_PARTICLES * 8);

  private lineVao: WebGLVertexArrayObject;
  private lineBuf: WebGLBuffer;
  private lineData = new Float32Array(MAX_LINES * 12);

  private postVao: WebGLVertexArrayObject;
  private sceneFbo: WebGLFramebuffer;
  private sceneColorTex: WebGLTexture;
  private sceneDepthTex: WebGLTexture;
  private fboW = 0;
  private fboH = 0;

  private worldSize = 1000;
  private townBounds = new Float32Array(8);
  private townCount = 0;

  constructor(canvas: HTMLCanvasElement, atlas: PixelSpriteAtlas, landscape: ContinuousLandscape) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false });
    if (!gl) {
      throw new Error('WebGL2 is required for the 2.5D Isometric Renderer.');
    }
    this.gl = gl;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    this.terrainProg = compileProgram(gl, TERRAIN_VS, TERRAIN_FS);
    this.terrainDepthProg = compileProgram(
      gl,
      TERRAIN_VS,
      `#version 300 es\nprecision highp float;\nvoid main() {}`,
    );
    this.spriteProg = compileProgram(gl, SPRITE_VS, SPRITE_FS);
    this.spriteFlatProg = compileProgram(gl, SPRITE_VS, SPRITE_FLAT_FS);
    this.particleProg = compileProgram(gl, PARTICLE_VS, PARTICLE_FS);
    this.lineProg = compileProgram(gl, LINE_VS, `
      #version 300 es
      precision highp float;
      in vec4 vColor;
      out vec4 outColor;
      void main() { outColor = vColor; }
    `.trim());
    this.postProg = compileProgram(gl, POST_VS, POST_FS);

    this.atlasTex = gl.createTexture()!;
    this.depthAtlasTex = gl.createTexture()!;
    this.sceneFbo = gl.createFramebuffer()!;
    this.sceneColorTex = gl.createTexture()!;
    this.sceneDepthTex = gl.createTexture()!;
    this.refreshAtlas(atlas);

    this.maskTex = gl.createTexture()!;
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
    const stride = 15 * 4;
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
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas.canvas);
    gl.generateMipmap(gl.TEXTURE_2D);
    // Smooth mipmapped downscale at 100% zoom (5px character) + crisp 1:1 voxel at 400% zoom (20px character)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    gl.bindTexture(gl.TEXTURE_2D, this.depthAtlasTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas.depthCanvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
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

  public uploadLandscape(landscape: ContinuousLandscape) {
    const gl = this.gl;
    this.worldSize = landscape.worldSize;
    this.townCount = Math.min(2, landscape.townBounds.length);
    for (let i = 0; i < this.townCount; i++) {
      const tb = landscape.townBounds[i];
      this.townBounds[i * 4 + 0] = tb.minX;
      this.townBounds[i * 4 + 1] = tb.minY;
      this.townBounds[i * 4 + 2] = tb.maxX;
      this.townBounds[i * 4 + 3] = tb.maxY;
    }
    const hs = landscape.heightSize;
    const cells = hs - 1;
    const step = landscape.worldSize / cells;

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
    const pushV = (ix: number, iy: number) => {
      const idx = iy * hs + ix;
      verts[ptr++] = ix * step;
      verts[ptr++] = iy * step;
      verts[ptr++] = landscape.heightmap[idx];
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
  }

  public setBilinearFiltering(enabled: boolean) {
    const gl = this.gl;
    const filter = enabled ? gl.LINEAR : gl.NEAREST;
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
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
    terrainDetail?: boolean;
    projectileBlend?: ProjectileBlendMode;
    zEffects?: ZBufferEffects;
    torchesWorld: { x: number; y: number }[];
    sprites: SpriteDrawItem[];
    rects: { x: number; y: number; w: number; h: number; r: number; g: number; b: number; a: number; isProj?: boolean }[];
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
      terrainDetail = true,
      projectileBlend = 'additive',
      zEffects = DEFAULT_ZBUFFER_EFFECTS,
      torchesWorld,
      sprites,
      rects,
      lines = [],
      projLines = [],
    } = params;

    if (viewportW <= 0 || viewportH <= 0) return;

    const useZBuf = zEffects.enabled;
    const depthMax = this.worldSize * 1.15 + 160.0;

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
      // Ground is drawn first with depth test & depth write OFF so ground ALWAYS loses to shadows & buildings
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
    }

    // Day/Night & Weather lighting constants
    let sunDir = [-0.55, -0.35, 0.75];
    let sunColor = [0.78, 0.74, 0.66];
    let ambientColor = [0.58, 0.56, 0.52];
    let spriteLight = [1.0, 0.98, 0.94];
    let nightFactor = 0.0;

    if (timeOfDay === 'dawn') {
      sunDir = [0.75, -0.35, 0.48];
      sunColor = [0.85, 0.56, 0.34];
      ambientColor = [0.52, 0.42, 0.40];
      spriteLight = [1.0, 0.85, 0.72];
      nightFactor = 0.25;
    } else if (timeOfDay === 'dusk') {
      sunDir = [-0.75, 0.3, 0.42];
      sunColor = [0.86, 0.44, 0.28];
      ambientColor = [0.46, 0.34, 0.36];
      spriteLight = [0.95, 0.72, 0.62];
      nightFactor = 0.58;
    } else if (timeOfDay === 'night') {
      sunDir = [0.4, 0.3, 0.75];
      sunColor = [0.24, 0.32, 0.52];
      ambientColor = [0.22, 0.27, 0.40];
      spriteLight = [0.52, 0.58, 0.74];
      nightFactor = 1.0;
    }

    const rainFactor = weather === 'rain' ? 1.0 : 0.0;
    const snowFactor = weather === 'snow' ? 1.0 : 0.0;
    const fogFactor = weather === 'fog' ? 1.0 : weather === 'rain' ? 0.22 : 0.0;
    const galeFactor = weather === 'gale' ? 1.0 : 0.0;

    // 1. Render Continuous Heightmap & Spline Terrain (disable BLEND so water alpha writes cleanly to sceneColor.a)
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
    gl.uniform2f(this.uLoc(this.terrainProg, 'uCam'), camX, camY);
    gl.uniform2f(this.uLoc(this.terrainProg, 'uViewport'), viewportW, viewportH);
    gl.uniform1f(this.uLoc(this.terrainProg, 'uWorldSize'), this.worldSize);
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
    gl.drawArrays(gl.TRIANGLES, 0, this.terrainVertexCount);
    gl.enable(gl.BLEND);

    // 2. Depth-sort & draw all 2.5D Voxel Sprites (at 400% zoom, 1 texel = 1 screen pixel!)
    sprites.sort((a, b) => a.sortY - b.sortY);
    const spriteCount = Math.min(MAX_INSTANCES, sprites.length);
    for (let i = 0; i < spriteCount; i++) {
      const s = sprites[i];
      const base = i * 15;
      this.spriteData[base + 0] = Math.round((s.x - camX) * zoom);
      this.spriteData[base + 1] = Math.round((s.y - camY) * zoom);
      this.spriteData[base + 2] = Math.max(1, Math.round(s.w * zoom));
      this.spriteData[base + 3] = Math.max(1, Math.round(s.h * zoom));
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
    }

    if (spriteCount > 0) {
      gl.bindVertexArray(this.spriteVao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.depthAtlasTex);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteInstanceBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.spriteData.subarray(0, spriteCount * 15));

      const bindFlat = (mode: number) => {
        gl.useProgram(this.spriteFlatProg);
        gl.uniform1i(this.uLoc(this.spriteFlatProg, 'uAtlasTex'), 0);
        gl.uniform2f(this.uLoc(this.spriteFlatProg, 'uViewport'), viewportW, viewportH);
        gl.uniform3fv(this.uLoc(this.spriteFlatProg, 'uSpriteLight'), spriteLight);
        gl.uniform1i(this.uLoc(this.spriteFlatProg, 'uPassMode'), mode);
      };

      if (useZBuf) {
        // Pass 2 first (Early-Z / no depth write): Ground shadows & walkable floors over terrain
        gl.disable(gl.DEPTH_TEST);
        gl.depthMask(false);
        bindFlat(2);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, spriteCount);

        // Pass 1: Opaque voxel pixels write real 3D Z-buffer & 0.94 alpha tag for SSR
        gl.disable(gl.BLEND);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LESS);
        gl.depthMask(true);
        gl.useProgram(this.spriteProg);
        gl.uniform1i(this.uLoc(this.spriteProg, 'uAtlasTex'), 0);
        gl.uniform1i(this.uLoc(this.spriteProg, 'uDepthAtlasTex'), 1);
        gl.uniform2f(this.uLoc(this.spriteProg, 'uViewport'), viewportW, viewportH);
        gl.uniform3fv(this.uLoc(this.spriteProg, 'uSpriteLight'), spriteLight);
        gl.uniform1f(this.uLoc(this.spriteProg, 'uDepthMax'), depthMax);
        gl.uniform1i(this.uLoc(this.spriteProg, 'uPassMode'), 1);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, spriteCount);
        gl.enable(gl.BLEND);

        // Pass 4 (Early-Z enabled): Fading/semi-transparent units read Z-buffer without writing
        gl.depthMask(false);
        bindFlat(4);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, spriteCount);

        // Pass 3 (Early-Z enabled): X-Ray Silhouette for units occluded behind walls/trees
        if (zEffects.xraySilhouette) {
          gl.depthFunc(gl.GREATER);
          bindFlat(3);
          gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, spriteCount);
          gl.depthFunc(gl.LESS);
        }

        // Fill terrain depth into remaining empty (1.0) depth pixels using ultra-light depth-only shader
        gl.colorMask(false, false, false, false);
        gl.depthMask(true);
        gl.useProgram(this.terrainDepthProg);
        gl.bindVertexArray(this.terrainVao);
        gl.uniform2f(this.uLoc(this.terrainDepthProg, 'uCam'), camX, camY);
        gl.uniform2f(this.uLoc(this.terrainDepthProg, 'uViewport'), viewportW, viewportH);
        gl.uniform1f(this.uLoc(this.terrainDepthProg, 'uWorldSize'), this.worldSize);
        gl.uniform1f(this.uLoc(this.terrainDepthProg, 'uZoom'), zoom);
        gl.uniform1f(this.uLoc(this.terrainDepthProg, 'uDepthMax'), depthMax);
        gl.drawArrays(gl.TRIANGLES, 0, this.terrainVertexCount);
        gl.colorMask(true, true, true, true);
      } else {
        bindFlat(0);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, spriteCount);
      }
    }

    const drawProjLinesPass = () => {
      const projLineCount = Math.min(MAX_LINES, projLines.length);
      if (projLineCount <= 0) return;
      for (let i = 0; i < projLineCount; i++) {
        const ln = projLines[i];
        const base = i * 12;
        this.lineData[base + 0] = ln.x0;
        this.lineData[base + 1] = ln.y0;
        this.lineData[base + 2] = ln.r;
        this.lineData[base + 3] = ln.g;
        this.lineData[base + 4] = ln.b;
        this.lineData[base + 5] = ln.a;
        this.lineData[base + 6] = ln.x1;
        this.lineData[base + 7] = ln.y1;
        this.lineData[base + 8] = ln.r;
        this.lineData[base + 9] = ln.g;
        this.lineData[base + 10] = ln.b;
        this.lineData[base + 11] = ln.a;
      }
      if (projectileBlend === 'additive') {
        gl.blendEquation(gl.FUNC_ADD);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      } else if (projectileBlend === 'subtract') {
        gl.blendEquation(gl.FUNC_REVERSE_SUBTRACT);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      } else {
        gl.blendEquation(gl.FUNC_ADD);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      }
      gl.useProgram(this.lineProg);
      gl.bindVertexArray(this.lineVao);
      gl.uniform2f(this.uLoc(this.lineProg, 'uViewport'), viewportW, viewportH);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.lineData.subarray(0, projLineCount * 12));
      gl.drawArrays(gl.LINES, 0, projLineCount * 2);
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    };

    const drawRectsPass = (list: typeof rects, soft: boolean) => {
      const rectCount = Math.min(MAX_PARTICLES, list.length);
      if (rectCount <= 0) return;
      for (let i = 0; i < rectCount; i++) {
        const r = list[i];
        const base = i * 8;
        this.particleData[base + 0] = Math.round(r.x);
        this.particleData[base + 1] = Math.round(r.y);
        this.particleData[base + 2] = r.w;
        this.particleData[base + 3] = r.h;
        this.particleData[base + 4] = r.r;
        this.particleData[base + 5] = r.g;
        this.particleData[base + 6] = r.b;
        this.particleData[base + 7] = r.a;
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
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.particleData.subarray(0, rectCount * 8));
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, rectCount);
    };

    const projInScene = useZBuf && zEffects.depthOfField;
    if (projInScene) {
      // Draw projectiles into sceneFbo before post-processing so they receive Diorama DoF blur
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      drawProjLinesPass();
      const projRects = rects.filter((r) => r.isProj);
      if (projRects.length > 0) drawRectsPass(projRects, false);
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
          const gx = (ln.x0 + ln.x1) * 0.5 / viewportW;
          const gy = 1.0 - ((ln.y0 + ln.y1) * 0.5 / viewportH);
          if (gx < -0.1 || gx > 1.1 || gy < -0.1 || gy > 1.1) continue;
          glowPos[glowCount * 3 + 0] = gx;
          glowPos[glowCount * 3 + 1] = gy;
          glowPos[glowCount * 3 + 2] = 0.085;
          glowCol[glowCount * 3 + 0] = ln.r;
          glowCol[glowCount * 3 + 1] = ln.g;
          glowCol[glowCount * 3 + 2] = ln.b;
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
          glowPos[glowCount * 3 + 2] = 0.075;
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
      gl.uniform3fv(this.uLoc(this.postProg, 'uGlowPos[0]'), glowPos);
      gl.uniform3fv(this.uLoc(this.postProg, 'uGlowCol[0]'), glowCol);
      gl.uniform1i(this.uLoc(this.postProg, 'uGlowCount'), glowCount);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    // 2b. Draw Clean Thin Tactical Trajectory Lines (static gl.LINES)
    const lineCount = Math.min(MAX_LINES, lines.length);
    if (lineCount > 0) {
      for (let i = 0; i < lineCount; i++) {
        const ln = lines[i];
        const base = i * 12;
        this.lineData[base + 0] = ln.x0;
        this.lineData[base + 1] = ln.y0;
        this.lineData[base + 2] = ln.r;
        this.lineData[base + 3] = ln.g;
        this.lineData[base + 4] = ln.b;
        this.lineData[base + 5] = ln.a;
        this.lineData[base + 6] = ln.x1;
        this.lineData[base + 7] = ln.y1;
        this.lineData[base + 8] = ln.r;
        this.lineData[base + 9] = ln.g;
        this.lineData[base + 10] = ln.b;
        this.lineData[base + 11] = ln.a;
      }
      gl.useProgram(this.lineProg);
      gl.bindVertexArray(this.lineVao);
      gl.uniform2f(this.uLoc(this.lineProg, 'uViewport'), viewportW, viewportH);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.lineData.subarray(0, lineCount * 12));
      gl.drawArrays(gl.LINES, 0, lineCount * 2);
    }

    // 2c. Draw Projectile Laser Beams (if not already drawn into sceneFbo for DoF)
    if (!projInScene) {
      drawProjLinesPass();
    }

    // 3. Draw Remaining Particles, Selection Brackets & Weather Streaks
    const postRects = projInScene ? rects.filter((r) => !r.isProj) : rects;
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
    gl.deleteTexture(this.depthAtlasTex);
    gl.deleteTexture(this.sceneColorTex);
    gl.deleteTexture(this.sceneDepthTex);
    gl.deleteFramebuffer(this.sceneFbo);
    gl.deleteProgram(this.terrainProg);
    gl.deleteProgram(this.terrainDepthProg);
    gl.deleteProgram(this.spriteProg);
    gl.deleteProgram(this.spriteFlatProg);
    gl.deleteProgram(this.particleProg);
    gl.deleteProgram(this.lineProg);
    gl.deleteProgram(this.postProg);
  }
}
