import { BakeSettings, BakeStats, VIEW_VEC, VoxelAsset } from './types';
import {
  clamp,
  computeSpriteBounds,
  getCompiledAsset,
  getSunVector,
  projectIso,
  resolvePartTransforms,
} from './voxelCompiler';

const FACE_DEFS = [
  { n: [0, 1, 0], c: [[-0.5, 0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]] },
  { n: [0, 0, 1], c: [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]] },
  { n: [0, 0, -1], c: [[0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5]] },
  { n: [1, 0, 0], c: [[0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5]] },
  { n: [-1, 0, 0], c: [[-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, 0.5, -0.5]] },
  { n: [0, -1, 0], c: [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [-0.5, -0.5, -0.5]] },
];

export function bakeCanvas2DFallback(
  asset: VoxelAsset,
  yawDeg: number,
  frame: number,
  animName: string,
  viewW: number,
  viewH: number,
  settings: BakeSettings
): {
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
} {
  const t0 = performance.now();
  const compiled = getCompiledAsset(asset);
  const clip = asset.animations?.[animName];
  const timeSec = clip ? (frame / 4) * (clip.duration || 3.6) : 0;
  const prepared = resolvePartTransforms(compiled, animName, timeSec, yawDeg);
  const sun = getSunVector(settings.sunAzimuth, settings.sunElevation);
  const sunSoftEff = settings.softShadows ? settings.sunSoftness : 0;
  const bounds = computeSpriteBounds(
    prepared,
    sun,
    viewW,
    viewH,
    settings.maxDomeDist,
    sunSoftEff,
    settings.voxelScale ?? 1
  );

  const ss = Math.max(1, Math.min(3, Math.round(settings.maxSupersample)));
  const w1x = bounds.baseW;
  const h1x = bounds.baseH;
  const wSS = w1x * ss;
  const hSS = h1x * ss;

  const canvasSS = document.createElement('canvas');
  canvasSS.width = wSS;
  canvasSS.height = hSS;
  const ctx = canvasSS.getContext('2d')!;

  const sc = bounds.fitScale * ss;
  const ox = bounds.originX * ss + 2 * ss;
  const gy = bounds.groundY * ss + 2 * ss;

  // Flat typed buffers (zero per-face object allocation!)
  const maxFaces = compiled.faceCount;
  const fPts = new Float32Array(maxFaces * 8);
  const fDepth = new Float32Array(maxFaces);
  const fColor = new Uint32Array(maxFaces);
  let count = 0;

  const { palR, palG, palB, palIsLight, palGlow, palBlinkOn, palBlinkOff } = compiled;
  const invGamma = Math.abs(settings.gamma - 1) >= 0.005 ? 1 / clamp(settings.gamma, 0.5, 2.2) : 1;

  for (let pi = 0; pi < prepared.length; pi++) {
    const { cp, M, T } = prepared[pi];
    const vis: Array<{
      fi: number;
      c0x: number; c0y: number; c1x: number; c1y: number;
      c2x: number; c2y: number; c3x: number; c3y: number;
      shade: number;
      bias: number;
    }> = [];
    let visMask = 0;

    for (let fi = 0; fi < FACE_DEFS.length; fi++) {
      const fd = FACE_DEFS[fi];
      const nx = M[0] * fd.n[0] + M[1] * fd.n[1] + M[2] * fd.n[2];
      const ny = M[3] * fd.n[0] + M[4] * fd.n[1] + M[5] * fd.n[2];
      const nz = M[6] * fd.n[0] + M[7] * fd.n[1] + M[8] * fd.n[2];
      const nDot = nx * VIEW_VEC[0] + ny * VIEW_VEC[1] + nz * VIEW_VEC[2];
      if (nDot <= 0.01) continue;
      visMask |= 1 << fi;
      const nDotSun = Math.max(0, nx * sun[0] + ny * sun[1] + nz * sun[2]);
      const shade = clamp(0.46 * settings.ambientIntensity + 0.54 * nDotSun * settings.sunIntensity, 0.08, 1.45);
      const pts = fd.c.map((c) =>
        projectIso([
          M[0] * c[0] + M[1] * c[1] + M[2] * c[2],
          M[3] * c[0] + M[4] * c[1] + M[5] * c[2],
          M[6] * c[0] + M[7] * c[1] + M[8] * c[2],
        ])
      );
      vis.push({
        fi,
        c0x: pts[0][0], c0y: pts[0][1],
        c1x: pts[1][0], c1y: pts[1][1],
        c2x: pts[2][0], c2y: pts[2][1],
        c3x: pts[3][0], c3y: pts[3][1],
        shade,
        bias: nDot * 0.5,
      });
    }
    if (!vis.length) continue;

    const { surfCount, surfX, surfY, surfZ, surfPal, surfMask, ox0, oy0, oz0 } = cp;
    const bx0 = M[0] * ox0 + M[1] * oy0 + M[2] * oz0 + T[0];
    const by0 = M[3] * ox0 + M[4] * oy0 + M[5] * oz0 + T[1];
    const bz0 = M[6] * ox0 + M[7] * oy0 + M[8] * oz0 + T[2];

    for (let i = 0; i < surfCount; i++) {
      const m = surfMask[i] & visMask;
      if (!m) continue;
      const x = surfX[i], y = surfY[i], z = surfZ[i];
      const cx = bx0 + M[0] * x + M[1] * y + M[2] * z;
      const cy = by0 + M[3] * x + M[4] * y + M[5] * z;
      const cz = bz0 + M[6] * x + M[7] * y + M[8] * z;
      const px = cx - cz, py = (cx + cz) * 0.5 - cy;
      const baseDepth = cx * VIEW_VEC[0] + cy * VIEW_VEC[1] + cz * VIEW_VEC[2];
      const pId = surfPal[i];
      const pr = palR[pId], pg = palG[pId], pb = palB[pId];
      const isLight = palIsLight[pId];

      for (let vi = 0; vi < vis.length; vi++) {
        const vf = vis[vi];
        if (!(m & (1 << vf.fi))) continue;
        let mul = vf.shade;
        if (isLight) {
          const isOn = palBlinkOff[pId] === 0 || (frame % (palBlinkOn[pId] + palBlinkOff[pId])) < palBlinkOn[pId];
          mul = isOn ? palGlow[pId] : 0.25;
        }
        const r = Math.min(255, Math.round(Math.pow(clamp((pr / 255) * mul, 0, 1), invGamma) * 255));
        const g = Math.min(255, Math.round(Math.pow(clamp((pg / 255) * mul, 0, 1), invGamma) * 255));
        const b = Math.min(255, Math.round(Math.pow(clamp((pb / 255) * mul, 0, 1), invGamma) * 255));

        const o8 = count * 8;
        fPts[o8] = ox + (px + vf.c0x) * sc; fPts[o8 + 1] = gy + (py + vf.c0y) * sc;
        fPts[o8 + 2] = ox + (px + vf.c1x) * sc; fPts[o8 + 3] = gy + (py + vf.c1y) * sc;
        fPts[o8 + 4] = ox + (px + vf.c2x) * sc; fPts[o8 + 5] = gy + (py + vf.c2y) * sc;
        fPts[o8 + 6] = ox + (px + vf.c3x) * sc; fPts[o8 + 7] = gy + (py + vf.c3y) * sc;
        fDepth[count] = baseDepth + vf.bias;
        fColor[count] = (r << 16) | (g << 8) | b;
        count++;
      }
    }
  }

  // Sort indices back-to-front
  const order = new Int32Array(count);
  for (let i = 0; i < count; i++) order[i] = i;
  order.sort((a, b) => fDepth[a] - fDepth[b]);

  ctx.lineJoin = 'round';
  let lastCol = -1;
  for (let k = 0; k < count; k++) {
    const idx = order[k];
    const col = fColor[idx];
    if (col !== lastCol) {
      lastCol = col;
      const css = `rgb(${(col >> 16) & 255},${(col >> 8) & 255},${col & 255})`;
      ctx.fillStyle = css;
      ctx.strokeStyle = css;
    }
    const o8 = idx * 8;
    ctx.beginPath();
    ctx.moveTo(fPts[o8], fPts[o8 + 1]);
    ctx.lineTo(fPts[o8 + 2], fPts[o8 + 3]);
    ctx.lineTo(fPts[o8 + 4], fPts[o8 + 5]);
    ctx.lineTo(fPts[o8 + 6], fPts[o8 + 7]);
    ctx.closePath();
    ctx.fill();
    if (sc >= 1.15) {
      ctx.lineWidth = 0.4;
      ctx.stroke();
    }
  }

  const canvas1x = document.createElement('canvas');
  canvas1x.width = w1x;
  canvas1x.height = h1x;
  const ctx1x = canvas1x.getContext('2d')!;
  ctx1x.imageSmoothingEnabled = true;
  ctx1x.imageSmoothingQuality = 'high';
  ctx1x.drawImage(canvasSS, 0, 0, w1x, h1x);

  const bakeMs = performance.now() - t0;
  return {
    canvas1x,
    getCanvasSS: () => canvasSS,
    w1x,
    h1x,
    wSS,
    hSS,
    ss,
    fitScale: bounds.fitScale,
    anchorX: +(bounds.originX + 2).toFixed(2),
    anchorY: +(bounds.groundY + 2).toFixed(2),
    stats: {
      bakeMs,
      gbufferMs: 0,
      traceMs: bakeMs * 0.7,
      denoiseMs: 0,
      postMs: bakeMs * 0.3,
      faces: count,
      spp: 1,
      bounces: 1,
      rayCountEst: 0,
      lightCount: 0,
      spriteW: w1x,
      spriteH: h1x,
      ss,
      renderer: 'canvas2d',
      cacheHit: 0,
      cacheMiss: 0,
    },
  };
}
