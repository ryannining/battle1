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
}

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

  float ndcX = (isoX / uViewport.x) * 2.0 - 1.0;
  float ndcY = 1.0 - (isoY / uViewport.y) * 2.0;
  gl_Position = vec4(ndcX, ndcY, 0.0, 1.0);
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
uniform vec2 uTorches[16];
uniform int uTorchCount;
uniform vec4 uTownBounds[2];
uniform int uTownCount;

out vec4 outColor;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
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

  // Procedural multi-octave voxel-grain soil & meadow ground (zero external AI textures)
  float n1 = noise(vWorldPos * 0.08);
  float n2 = noise(vWorldPos * 0.28);
  float microTex = hash(floor(vWorldPos * 1.4)) * 0.07 - 0.035;
  float detail = n1 * 0.65 + n2 * 0.35;

  vec3 dryLoam = mix(vec3(0.64, 0.53, 0.36), vec3(0.58, 0.41, 0.31), uMarsTheme);
  vec3 richEarth = mix(vec3(0.54, 0.44, 0.29), vec3(0.49, 0.34, 0.26), uMarsTheme);
  vec3 grassOlive = mix(vec3(0.39, 0.47, 0.23), vec3(0.51, 0.37, 0.29), uMarsTheme);
  vec3 grassLush = mix(vec3(0.46, 0.54, 0.27), vec3(0.44, 0.32, 0.26), uMarsTheme);
  vec3 soil = mix(richEarth, dryLoam, n1);
  vec3 meadow = mix(grassOlive, grassLush, n2);
  vec3 ground = mix(soil, meadow, smoothstep(0.28, 0.74, grassVar * 0.68 + detail * 0.32)) + microTex;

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
    mix(vec3(0.69, 0.60, 0.45), vec3(0.58, 0.50, 0.37), n2),
    mix(vec3(0.45, 0.38, 0.34), vec3(0.39, 0.33, 0.30), n2),
    uMarsTheme
  );
  vec3 stonePaver = mix(
    mix(vec3(0.73, 0.71, 0.66), vec3(0.64, 0.62, 0.57), n2),
    mix(vec3(0.52, 0.51, 0.49), vec3(0.45, 0.44, 0.42), n2),
    uMarsTheme
  );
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

  if (water > 0.20) {
    // Fortress moat (moatZone): calm, still, darker deep water; open river: flowing current & bright shallow edge
    float flowSpd = mix(1.0, 0.08, moatZone);
    vec2 flowUv = vWorldPos * 0.34 + vec2(uTime * 0.38, uTime * 0.28) * flowSpd;
    float rWarp = noise(flowUv * 0.65);
    float rFine1 = noise(vWorldPos * 0.92 + vec2(uTime * 0.65 * flowSpd + rWarp * 1.4, -uTime * 0.42 * flowSpd));
    float rFine2 = noise(vWorldPos * 1.65 - vec2(uTime * 0.52 * flowSpd, uTime * 0.74 * flowSpd + rWarp));
    float ripple = (rFine1 * 0.6 + rFine2 * 0.4) - 0.5;
    float glint = smoothstep(0.24, 0.36, ripple) * (1.0 - moatZone);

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
    waterCol += vec3(0.06, 0.10, 0.12) * ripple * mix(1.0, 0.28, moatZone) + vec3(0.12, 0.16, 0.18) * glint;

    // Shallow crossing ford: wet road gravel/stone mixed smoothly with translucent turquoise water & fine ripples
    vec3 wetRoad = mix(roadColor * 0.82, vec3(0.54, 0.57, 0.49), 0.28);
    vec3 fordCol = mix(wetRoad, shallowWater + vec3(0.04, 0.08, 0.08), 0.44);
    fordCol += vec3(0.08, 0.10, 0.10) * abs(ripple) * (0.5 + 0.5 * n2);

    vec3 finalWater = mix(waterCol, fordCol, fordMask);
    float waterAlpha = smoothstep(0.22, 0.46, water) * mix(1.0, 0.82, fordMask);
    ground = mix(ground, finalWater, waterAlpha);
  }

  // Wet rain darkening
  if (uRainFactor > 0.01) {
    ground *= (1.0 - uRainFactor * 0.14);
  }

  // 2.5D Directional sun/moon heightmap lighting (water surface stays flat-upward, not sloped like riverbed!)
  vec3 surfNormal = normalize(mix(normalize(vNormal), vec3(0.0, 0.0, 1.0), smoothstep(0.22, 0.45, water)));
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

  outColor = vec4(lit, 1.0);
}
`;

const SPRITE_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aCorner; // 0..1 quad
layout(location = 1) in vec4 aPosSize; // x, y, w, h (screen-space iso minus cam)
layout(location = 2) in vec4 aUvRect;  // u0, v0, u1, v1
layout(location = 3) in vec4 aTint;    // r, g, b, a
layout(location = 4) in float aEmissive;

uniform vec2 uViewport;

out vec2 vUv;
out vec4 vTint;
out float vEmissive;

void main() {
  vec2 pxPos = aPosSize.xy + aCorner * aPosSize.zw;
  float ndcX = (pxPos.x / uViewport.x) * 2.0 - 1.0;
  float ndcY = 1.0 - (pxPos.y / uViewport.y) * 2.0;
  gl_Position = vec4(ndcX, ndcY, 0.0, 1.0);

  vUv = mix(aUvRect.xy, aUvRect.zw, aCorner);
  vTint = aTint;
  vEmissive = aEmissive;
}
`;

const SPRITE_FS = `#version 300 es
precision highp float;

in vec2 vUv;
in vec4 vTint;
in float vEmissive;

uniform sampler2D uAtlasTex;
uniform vec3 uSpriteLight;

out vec4 outColor;

void main() {
  vec4 tex = texture(uAtlasTex, vUv);
  if (tex.a < 0.01) discard;
  vec3 lit = mix(tex.rgb * uSpriteLight, tex.rgb * 1.25, vEmissive);
  outColor = vec4(lit * vTint.rgb, tex.a * vTint.a);
}
`;

const PARTICLE_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aRect; // x, y, w, h
layout(location = 2) in vec4 aColor;

uniform vec2 uViewport;

out vec4 vColor;

void main() {
  vec2 pxPos = aRect.xy + aCorner * aRect.zw;
  float ndcX = (pxPos.x / uViewport.x) * 2.0 - 1.0;
  float ndcY = 1.0 - (pxPos.y / uViewport.y) * 2.0;
  gl_Position = vec4(ndcX, ndcY, 0.0, 1.0);
  vColor = aColor;
}
`;

const PARTICLE_FS = `#version 300 es
precision highp float;
in vec4 vColor;
out vec4 outColor;
void main() {
  outColor = vColor;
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
  private spriteProg: WebGLProgram;
  private particleProg: WebGLProgram;
  private lineProg: WebGLProgram;

  private terrainVao: WebGLVertexArrayObject;
  private terrainVbo: WebGLBuffer;
  private terrainVertexCount = 0;
  private maskTex: WebGLTexture;
  private trailTex: WebGLTexture;
  private trailTexSize = 256;

  private atlasTex: WebGLTexture;
  private quadBuf: WebGLBuffer;
  private spriteVao: WebGLVertexArrayObject;
  private spriteInstanceBuf: WebGLBuffer;
  private spriteData = new Float32Array(MAX_INSTANCES * 13);

  private particleVao: WebGLVertexArrayObject;
  private particleInstanceBuf: WebGLBuffer;
  private particleData = new Float32Array(MAX_PARTICLES * 8);

  private lineVao: WebGLVertexArrayObject;
  private lineBuf: WebGLBuffer;
  private lineData = new Float32Array(MAX_LINES * 12);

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
    this.spriteProg = compileProgram(gl, SPRITE_VS, SPRITE_FS);
    this.particleProg = compileProgram(gl, PARTICLE_VS, PARTICLE_FS);
    this.lineProg = compileProgram(gl, LINE_VS, PARTICLE_FS);

    this.atlasTex = gl.createTexture()!;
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
    const stride = 13 * 4;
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
    projectileBlend?: ProjectileBlendMode;
    torchesWorld: { x: number; y: number }[];
    sprites: SpriteDrawItem[];
    rects: { x: number; y: number; w: number; h: number; r: number; g: number; b: number; a: number }[];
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
      projectileBlend = 'additive',
      torchesWorld,
      sprites,
      rects,
      lines = [],
      projLines = [],
    } = params;

    if (viewportW <= 0 || viewportH <= 0) return;

    gl.viewport(0, 0, viewportW, viewportH);
    gl.clearColor(0.11, 0.09, 0.07, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT);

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

    // 1. Render Continuous Heightmap & Spline Terrain
    gl.useProgram(this.terrainProg);
    gl.bindVertexArray(this.terrainVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.maskTex);
    gl.uniform1i(gl.getUniformLocation(this.terrainProg, 'uMaskTex'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.trailTex);
    gl.uniform1i(gl.getUniformLocation(this.terrainProg, 'uTrailTex'), 1);
    gl.uniform2f(gl.getUniformLocation(this.terrainProg, 'uCam'), camX, camY);
    gl.uniform2f(gl.getUniformLocation(this.terrainProg, 'uViewport'), viewportW, viewportH);
    gl.uniform1f(gl.getUniformLocation(this.terrainProg, 'uWorldSize'), this.worldSize);
    gl.uniform1f(gl.getUniformLocation(this.terrainProg, 'uZoom'), zoom);
    gl.uniform1f(gl.getUniformLocation(this.terrainProg, 'uTime'), timeSec);
    gl.uniform3fv(gl.getUniformLocation(this.terrainProg, 'uSunDir'), sunDir);
    gl.uniform3fv(gl.getUniformLocation(this.terrainProg, 'uSunColor'), sunColor);
    gl.uniform3fv(gl.getUniformLocation(this.terrainProg, 'uAmbientColor'), ambientColor);
    gl.uniform1f(gl.getUniformLocation(this.terrainProg, 'uNightFactor'), nightFactor);
    gl.uniform1f(gl.getUniformLocation(this.terrainProg, 'uRainFactor'), rainFactor);
    gl.uniform1f(gl.getUniformLocation(this.terrainProg, 'uSnowFactor'), snowFactor);
    gl.uniform1f(gl.getUniformLocation(this.terrainProg, 'uFogFactor'), fogFactor);
    gl.uniform1f(gl.getUniformLocation(this.terrainProg, 'uGaleFactor'), galeFactor);
    gl.uniform1f(gl.getUniformLocation(this.terrainProg, 'uMarsTheme'), marsTheme ? 1.0 : 0.0);

    const torchArr = new Float32Array(32);
    const count = Math.min(16, torchesWorld.length);
    for (let i = 0; i < count; i++) {
      torchArr[i * 2] = torchesWorld[i].x;
      torchArr[i * 2 + 1] = torchesWorld[i].y;
    }
    gl.uniform2fv(gl.getUniformLocation(this.terrainProg, 'uTorches[0]'), torchArr);
    gl.uniform1i(gl.getUniformLocation(this.terrainProg, 'uTorchCount'), count);
    gl.uniform4fv(gl.getUniformLocation(this.terrainProg, 'uTownBounds[0]'), this.townBounds);
    gl.uniform1i(gl.getUniformLocation(this.terrainProg, 'uTownCount'), this.townCount);
    gl.drawArrays(gl.TRIANGLES, 0, this.terrainVertexCount);

    // 2. Depth-sort & draw all 2.5D Voxel Sprites (at 400% zoom, 1 texel = 1 screen pixel!)
    sprites.sort((a, b) => a.sortY - b.sortY);
    const spriteCount = Math.min(MAX_INSTANCES, sprites.length);
    for (let i = 0; i < spriteCount; i++) {
      const s = sprites[i];
      const base = i * 13;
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
    }

    if (spriteCount > 0) {
      gl.useProgram(this.spriteProg);
      gl.bindVertexArray(this.spriteVao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
      gl.uniform1i(gl.getUniformLocation(this.spriteProg, 'uAtlasTex'), 0);
      gl.uniform2f(gl.getUniformLocation(this.spriteProg, 'uViewport'), viewportW, viewportH);
      gl.uniform3fv(gl.getUniformLocation(this.spriteProg, 'uSpriteLight'), spriteLight);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteInstanceBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.spriteData.subarray(0, spriteCount * 13));
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, spriteCount);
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
      gl.uniform2f(gl.getUniformLocation(this.lineProg, 'uViewport'), viewportW, viewportH);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.lineData.subarray(0, lineCount * 12));
      gl.drawArrays(gl.LINES, 0, lineCount * 2);
    }

    // 2c. Draw Projectile Laser Beams with configurable blend mode (additive / normal / subtract)
    const projLineCount = Math.min(MAX_LINES, projLines.length);
    if (projLineCount > 0) {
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
      gl.uniform2f(gl.getUniformLocation(this.lineProg, 'uViewport'), viewportW, viewportH);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.lineData.subarray(0, projLineCount * 12));
      gl.drawArrays(gl.LINES, 0, projLineCount * 2);
      // Restore standard alpha blending
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    }

    // 3. Draw Projectiles, Fire/Smoke Particles, Selection Brackets & Weather Streaks
    const rectCount = Math.min(MAX_PARTICLES, rects.length);
    for (let i = 0; i < rectCount; i++) {
      const r = rects[i];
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

    if (rectCount > 0) {
      gl.useProgram(this.particleProg);
      gl.bindVertexArray(this.particleVao);
      gl.uniform2f(gl.getUniformLocation(this.particleProg, 'uViewport'), viewportW, viewportH);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.particleInstanceBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.particleData.subarray(0, rectCount * 8));
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, rectCount);
    }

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
    gl.deleteTexture(this.maskTex);
    gl.deleteTexture(this.trailTex);
    gl.deleteTexture(this.atlasTex);
    gl.deleteProgram(this.terrainProg);
    gl.deleteProgram(this.spriteProg);
    gl.deleteProgram(this.particleProg);
    gl.deleteProgram(this.lineProg);
  }
}
