import {
  AaFilter,
  AoMode,
  BakeSettings,
  BgMode,
  DEFAULT_BAKE_SETTINGS,
  RendererKind,
  ShadowMode,
  ToneMapMode,
  VOXEL_8_ANGLES,
  ViewMode,
  VoxelAsset,
} from '../engine/types';
import { getCompiledAsset } from '../engine/voxelCompiler';
import { BakedWebGLOutput, WebGLVoxelPathTracer } from '../engine/webglPathTracer';
import { bakeCanvas2DFallback } from '../engine/cpuFallback';
import { loadActiveAssetBridge } from '../engine/assetBridge';
import {
  attachWeaponToAsset,
  type CombatKind,
  forgeMeshV4ToVoxelAsset,
  groundV4Source,
  imageDataToVoxelAsset,
  marsV4ToVoxelAsset,
  resolveV4MirrorX,
  themeWrapperFromAsset,
  type VoxelAssetOut,
} from './voxelSources';
import { resolveV4SpriteSSAA, V4MeshRenderer } from './v4MeshRenderer';
import { expandDustforgeToForgeV4, isDustforgeAsset } from './svgCadExpand';
import { collapseV4Asset, collapseVoxelAsset } from './ruinCollapse';

declare global {
  interface Window {
    ASSET: VoxelAsset | null;
    DEFAULT_V4_ASSET?: Record<string, unknown> | null;
    V4_SYSTEM_PROMPT?: string;
    __testrender: Record<string, unknown>;
  }
}

const $ = (id: string) => document.getElementById(id)!;

const FRAME_COUNT = 4;

const state = {
  dirId: 0, // SE
  frame: 0,
  activeAnim: 'rest',
  v4Cam: { zoom: 1, panX: 0, panY: 0 },
  voxCam: { zoom: 1, panX: 0, panY: 0 },
  bg: 'light' as BgMode,
  viewMode: 'resolved' as ViewMode,
  bakeSource: 'voxel' as 'voxel' | 'v4',
  ruinMode: false,
  playing: false,
  playTimer: 0 as number | undefined,
  animTime: 0,
  rafId: 0,
  lastRafTs: 0,
};

let pt: WebGLVoxelPathTracer | null = null;
let v4Renderer: V4MeshRenderer | null = null;
let currentV4Source: Record<string, unknown> | null = null;
let baseVoxelAsset: VoxelAsset | null = null;
let attachedWeapons: Partial<Record<'weaponR' | 'shieldL', { src: Record<string, unknown>; isV4: boolean; style: 'melee' | 'ranged'; dx: number; dy: number; dz: number; rotXDeg: number; scale: number }>> = {};
let projectAssetsV4: Array<Record<string, unknown>> = [];
let lastBaked: BakedWebGLOutput | null = null;
let lastPingIdx = 0;
let bakeSeq = 0;
let bakeTimer = 0;
let bakeCount = 0;
let postCount = 0;
let bakeCache = new Map<string, BakedWebGLOutput>();
let bakeCacheKey = '';

function getSettingsCacheKey(bs: BakeSettings): string {
  return JSON.stringify({
    src: state.bakeSource,
    ruin: state.ruinMode ? [
      (document.getElementById('ruinHeight') as HTMLInputElement | null)?.value,
      (document.getElementById('ruinSpread') as HTMLInputElement | null)?.value,
      (document.getElementById('ruinScorch') as HTMLInputElement | null)?.value,
    ] : null,
    r: bs.renderer,
    ao: bs.aoMode,
    aoR: bs.aoRays,
    sh: bs.shadowMode,
    ss: bs.maxSupersample,
    giB: bs.giBounces,
    giS: bs.giStrength,
    sp: bs.specularStrength,
    sunI: bs.sunIntensity,
    ambI: bs.ambientIntensity,
    sunS: bs.sunSoftness,
    az: bs.sunAzimuth,
    el: bs.sunElevation,
    md: bs.maxDomeDist,
    dn: bs.denoise,
    em: bs.emissiveGI,
    sf: bs.softShadows,
    shrp: bs.sharpen,
    gam: bs.gamma,
    aa: bs.aaFilter,
    tm: bs.toneMap,
    vs: bs.voxelScale,
  });
}

function invalidateBakeCache() {
  bakeCache.clear();
  bakeCacheKey = '';
}

function getAssetAnimInfo(asset: VoxelAsset) {
  const c = getCompiledAsset(asset);
  let hasBlink = false;
  for (let i = 0; i < c.palCount; i++) {
    if (c.palIsLight[i] && c.palBlinkOff[i] > 0) {
      hasBlink = true;
      break;
    }
  }
  const animNames = c.animNames;
  const hasAnimations = animNames.length > 0 || hasBlink;
  const currentAnim = animNames.includes(state.activeAnim) ? state.activeAnim : animNames[0] || 'rest';
  return { c, animNames, hasAnimations, currentAnim };
}

function fmt(n: number) {
  return Math.round(n).toLocaleString('id-ID');
}

function readSettings(): BakeSettings {
  const aoMode = ((document.querySelector('input[name="aoMode"]:checked') as HTMLInputElement)?.value ||
    'ray') as AoMode;
  const shadowMode = ((document.querySelector('input[name="shMode"]:checked') as HTMLInputElement)?.value ||
    'dome') as ShadowMode;
  return {
    ...DEFAULT_BAKE_SETTINGS,
    sunIntensity: parseFloat(($('sunI') as HTMLInputElement).value),
    ambientIntensity: parseFloat(($('ambI') as HTMLInputElement).value),
    aoRays: parseInt(($('aoR') as HTMLInputElement).value, 10),
    gamma: parseFloat(($('gam') as HTMLInputElement).value),
    sunAzimuth: parseFloat(($('azi') as HTMLInputElement).value),
    sunElevation: parseFloat(($('ele') as HTMLInputElement).value),
    maxSupersample: parseInt(($('ss') as HTMLSelectElement).value, 10),
    aaFilter: ($('aaFilter') as HTMLSelectElement).value as AaFilter,
    renderer: ($('rendererSel') as HTMLSelectElement).value as RendererKind,
    sharpen: ($('sharp') as HTMLInputElement).checked,
    softShadows: ($('softSh') as HTMLInputElement).checked,
    shareSkyVis: ($('cacheAO') as HTMLInputElement).checked,
    denoise: ($('denoiseChk') as HTMLInputElement).checked,
    emissiveGI: ($('emissiveChk') as HTMLInputElement).checked,
    giBounces: parseInt(($('giBounces') as HTMLInputElement).value, 10),
    giStrength: parseFloat(($('giStr') as HTMLInputElement).value),
    specularStrength: parseFloat(($('specStr') as HTMLInputElement).value),
    sunSoftness: parseFloat(($('sunSoft') as HTMLInputElement).value),
    toneMap: ($('toneMapSel') as HTMLSelectElement).value as ToneMapMode,
    aoMode,
    shadowMode,
    maxDomeDist: parseFloat(($('maxD') as HTMLInputElement).value),
    voxelScale: parseFloat((document.getElementById('voxelScaleSel') as HTMLSelectElement)?.value ?? '1'),
  };
}

function getAnimDuration(): number {
  const asset = window.ASSET;
  if (!asset?.animations) return 1.6;
  const clip = asset.animations[state.activeAnim] as { duration?: number } | undefined;
  return Math.max(0.1, clip?.duration || 1.6);
}

function drawV4View(timeSecOverride?: number) {
  const cv = document.getElementById('v4Canvas') as HTMLCanvasElement | null;
  const meta = document.getElementById('v4Meta');
  const empty = document.getElementById('v4Empty');
  if (!cv) return;

  if (!v4Renderer || !v4Renderer.isReady) {
    if (empty) empty.style.display = 'flex';
    if (meta) meta.textContent = 'Tidak ada mesh V4';
    v4Renderer?.clearCanvas(state.bg);
    return;
  }
  if (empty) empty.style.display = 'none';

  const bs = readSettings();
  const ang = VOXEL_8_ANGLES.find((a) => a.id === state.dirId) || VOXEL_8_ANGLES[0];
  const mirrorChk = document.getElementById('marsMirror') as HTMLInputElement | null;
  const dur = getAnimDuration();
  const tSec = timeSecOverride ?? (state.frame / FRAME_COUNT) * dur;

  v4Renderer.render(ang.yawDeg, state.activeAnim, tSec, {
    bg: state.bg,
    sunAzimuth: bs.sunAzimuth,
    sunElevation: bs.sunElevation,
    sunIntensity: bs.sunIntensity,
    ambientIntensity: bs.ambientIntensity,
    mirrorX: mirrorChk ? mirrorChk.checked : true,
    zoom: state.v4Cam.zoom,
    panX: state.v4Cam.panX,
    panY: state.v4Cam.panY,
  });

  if (meta) {
    meta.textContent = `${v4Renderer.partCount} part · ${fmt(v4Renderer.triCount)} tri · ${ang.label}`;
  }
}

function drawView() {
  const cv = $('view') as HTMLCanvasElement;
  const ctx = cv.getContext('2d')!;
  const W = cv.width, H = cv.height;

  if (state.bg === 'light') {
    ctx.fillStyle = '#EFE6D4';
    ctx.fillRect(0, 0, W, H);
  } else if (state.bg === 'dark') {
    ctx.fillStyle = '#13151b';
    ctx.fillRect(0, 0, W, H);
  } else {
    ctx.clearRect(0, 0, W, H);
    const cs = 16;
    for (let y = 0; y < H / cs; y++) {
      for (let x = 0; x < W / cs; x++) {
        ctx.fillStyle = (x + y) % 2 ? '#3a332b' : '#2a241d';
        ctx.fillRect(x * cs, y * cs, cs, cs);
      }
    }
  }

  if (!lastBaked) return;
  const src = state.viewMode === 'supersampled' ? lastBaked.getCanvasSS() : lastBaked.canvas1x;

  // Center & scale strictly to the voxel ASSET bounds (ignoring cast ground shadow!)
  let scaleFactor = state.voxCam.zoom * (Math.min(W, H) * 0.56 / Math.max(1, lastBaked.h1x));
  let cx = lastBaked.w1x * 0.5;
  let cy = lastBaked.h1x * 0.5;
  if (state.bakeSource === 'v4' && lastBaked.fitScale > 0) {
    const pxPerM = lastBaked.fitScale;
    const assetH = Math.max(1, (v4Renderer?.isReady ? 1.8 : 1.0) * pxPerM);
    scaleFactor = state.voxCam.zoom * ((Math.min(W, H) * 0.56) / assetH);
    cx = lastBaked.anchorX;
    cy = lastBaked.anchorY - assetH * 0.5;
  }
  const asset = window.ASSET;
  if (asset && lastBaked.fitScale > 0 && state.bakeSource === 'voxel') {
    const compiled = getCompiledAsset(asset);
    const ang = VOXEL_8_ANGLES.find((a) => a.id === state.dirId) || VOXEL_8_ANGLES[0];
    const yr = (ang.yawDeg * Math.PI) / 180;
    const cyaw = Math.cos(yr), syaw = Math.sin(yr);
    let minPx = Infinity, maxPx = -Infinity, minPy = Infinity, maxPy = -Infinity;
    for (const part of compiled.partList) {
      const x0 = part.part.offset[0], x1 = x0 + part.sx;
      const y0 = part.part.offset[1], y1 = y0 + part.sy;
      const z0 = part.part.offset[2], z1 = z0 + part.sz;
      for (const x of [x0, x1])
        for (const y of [y0, y1])
          for (const z of [z0, z1]) {
            const wx = cyaw * x + syaw * z;
            const wz = -syaw * x + cyaw * z;
            const px = wx - wz;
            const py = (wx + wz) * 0.5 - y;
            if (px < minPx) minPx = px; if (px > maxPx) maxPx = px;
            if (py < minPy) minPy = py; if (py > maxPy) maxPy = py;
          }
    }
    if (Number.isFinite(minPx)) {
      const assetPixH = Math.max(1, (maxPy - minPy) * lastBaked.fitScale);
      const assetPixW = Math.max(1, (maxPx - minPx) * lastBaked.fitScale);
      const fit = Math.min((W * 0.62) / assetPixW, (H * 0.62) / assetPixH);
      scaleFactor = state.voxCam.zoom * fit;
      cx = lastBaked.anchorX + ((minPx + maxPx) * 0.5) * lastBaked.fitScale;
      cy = lastBaked.anchorY + ((minPy + maxPy) * 0.5) * lastBaked.fitScale;
    }
  }

  const dw = lastBaked.w1x * scaleFactor;
  const dh = lastBaked.h1x * scaleFactor;
  const dx = W * 0.5 - cx * scaleFactor + state.voxCam.panX;
  const dy = H * 0.5 - cy * scaleFactor + state.voxCam.panY;

  ctx.save();
  ctx.imageSmoothingEnabled = state.viewMode === 'supersampled' ? scaleFactor < 2.5 : scaleFactor < 1.2;
  ctx.drawImage(src, dx, dy, dw, dh);
  ctx.restore();
}

function updateVoxelMeta(baked: BakedWebGLOutput | null) {
  const el = document.getElementById('voxMeta');
  if (!el) return;
  if (!baked) {
    el.textContent = 'Belum dibake';
    return;
  }
  const ang = VOXEL_8_ANGLES.find((a) => a.id === state.dirId) || VOXEL_8_ANGLES[0];
  el.textContent = `${baked.w1x}×${baked.h1x} px · ${baked.stats.bakeMs.toFixed(0)} ms · ${ang.label}`;
}

function refreshAssetControls() {
  const asset = window.ASSET;
  if (!asset) return;
  const info = getAssetAnimInfo(asset);
  state.activeAnim = info.currentAnim;

  const titleEl = document.getElementById('assetTitle');
  if (titleEl) {
    titleEl.innerHTML = `VoxelGenerator — ${asset.name || 'Voxel Asset'} <span style="color:var(--dim); font-weight:400;">(Asli V4 vs Bake Battle2)</span>`;
  }

  const clipSel = document.getElementById('clipSel') as HTMLSelectElement | null;
  if (clipSel) {
    clipSel.innerHTML = '';
    const list = info.animNames.length > 0 ? info.animNames : ['rest'];
    for (const a of list) {
      const opt = document.createElement('option');
      opt.value = a;
      opt.textContent = a;
      clipSel.appendChild(opt);
    }
    clipSel.value = list.includes(state.activeAnim) ? state.activeAnim : list[0];
    clipSel.disabled = list.length <= 1;
  }
}

function updateStats(baked: BakedWebGLOutput, bs: BakeSettings) {
  const st = baked.stats;
  $('stMs').textContent = st.bakeMs.toFixed(1) + ' ms';
  $('stBase').textContent = (st.gbufferMs + st.traceMs + st.denoiseMs).toFixed(1) + ' ms';
  $('stPost').textContent = st.postMs.toFixed(1) + ' ms';
  $('stFaces').textContent = fmt(st.faces);
  $('stSpp').textContent = `${st.spp} SPP × ${st.bounces}B`;
  $('stRays').textContent = fmt(st.rayCountEst);
  $('stLights').textContent = `${st.lightCount} sumber`;
  $('stSize').textContent = `${baked.w1x} × ${baked.h1x} px (@${baked.ss}× = ${baked.wSS}×${baked.hSS})`;
  const ftMs = document.getElementById('ftMs');
  const ftSize = document.getElementById('ftSize');
  if (ftMs) ftMs.textContent = st.bakeMs.toFixed(1) + ' ms';
  if (ftSize) ftSize.textContent = `${baked.w1x}×${baked.h1x} px`;
  const ang = VOXEL_8_ANGLES.find((a) => a.id === state.dirId)!;
  $('stSet').textContent = `${bs.renderer} · AO ${bs.aoMode} · ${bs.aaFilter} · ${ang.label} · F${state.frame + 1}/${FRAME_COUNT}`;
  updateVoxelMeta(baked);
}

function pushHistory(baked: BakedWebGLOutput, bs: BakeSettings) {
  const st = baked.stats;
  const tb = $('histTable').querySelector('tbody')!;
  const tr = document.createElement('tr');
  const dir = VOXEL_8_ANGLES.find((a) => a.id === state.dirId)!.label;
  const cells = [
    bs.aoMode === 'ray' ? `PT ${st.spp}×${st.bounces}B` : bs.aoMode,
    dir,
    `F${state.frame + 1}`,
    `${st.bakeMs.toFixed(1)} ms`,
    `${st.traceMs.toFixed(1)} ms`,
    `${st.postMs.toFixed(1)} ms`,
    fmt(st.faces),
    bs.renderer,
  ];
  for (const c of cells) {
    const td = document.createElement('td');
    td.textContent = c;
    tr.appendChild(td);
  }
  tb.insertBefore(tr, tb.firstChild);
  while (tb.rows.length > 8) tb.deleteRow(tb.rows.length - 1);
}

function updateFrameLabel() {
  const dur = getAnimDuration();
  $('frameLabel').textContent = `Frame ${state.frame + 1}/${FRAME_COUNT} · t=${((state.frame / FRAME_COUNT) * dur).toFixed(2)}s`;
}

async function runBake(force = false) {
  const asset = window.ASSET;
  if (!asset) {
    drawV4View();
    return;
  }
  const bs = readSettings();
  const sKey = getSettingsCacheKey(bs);
  if (force || sKey !== bakeCacheKey) {
    bakeCache.clear();
    bakeCacheKey = sKey;
  }

  const animInfo = getAssetAnimInfo(asset);
  const fKey = `${animInfo.currentAnim}|${state.dirId}|${state.frame}`;
  const cached = bakeCache.get(fKey);
  if (cached && !force) {
    lastBaked = cached;
    drawV4View();
    drawView();
    updateStats(cached, bs);
    updateFrameLabel();
    const ang = VOXEL_8_ANGLES.find((a) => a.id === state.dirId)!;
    $('status').textContent = `Cached — ${ang.label} · ${animInfo.currentAnim} · F${state.frame + 1}/${FRAME_COUNT}`;
    return;
  }

  const seq = ++bakeSeq;
  bakeCount++;
  const ang = VOXEL_8_ANGLES.find((a) => a.id === state.dirId)!;
  const cv = $('view') as HTMLCanvasElement;
  const stageTitle = document.getElementById('bakeStageTitle');
  if (stageTitle) {
    stageTitle.textContent = state.bakeSource === 'v4' ? 'Bake Langsung V4 (SSAA)' : 'Battle2 Voxel (Baked)';
  }
  $('status').textContent = `Membake (${state.bakeSource === 'v4' ? 'V4' : 'Voxel'}) ${ang.label} · ${animInfo.currentAnim} · F${state.frame + 1}/${FRAME_COUNT}…`;
  drawV4View();

  try {
    let out: BakedWebGLOutput;
    if (state.bakeSource === 'v4' && v4Renderer?.isReady) {
      const dur = getAnimDuration();
      const tSec = (state.frame / FRAME_COUNT) * dur;
      const voxelCm = parseFloat((document.getElementById('marsH') as HTMLInputElement | null)?.value || '10') || 10;
      const mirrorX = (document.getElementById('marsMirror') as HTMLInputElement | null)?.checked !== false;
      const v4Out = v4Renderer.bakeSprite(ang.yawDeg, animInfo.currentAnim, tSec, {
        voxelCm,
        voxelScale: bs.voxelScale,
        ss: bs.maxSupersample,
        aaFilter: bs.aaFilter,
        sharpen: bs.sharpen,
        gamma: bs.gamma,
        toneMap: bs.toneMap,
        sunAzimuth: bs.sunAzimuth,
        sunElevation: bs.sunElevation,
        sunIntensity: bs.sunIntensity,
        ambientIntensity: bs.ambientIntensity,
        mirrorX,
        softShadows: bs.softShadows,
        sunSoftness: bs.sunSoftness,
        spp: bs.aoRays,
        bounces: bs.giBounces,
        giStrength: bs.giStrength,
        denoise: bs.denoise,
        usePT: bs.aoMode === 'ray',
      });
      if (!v4Out) throw new Error('Renderer V4 belum siap untuk bake.');
      out = {
        canvas1x: v4Out.canvas1x,
        getCanvasSS: () => v4Out.canvasSS,
        w1x: v4Out.w1x,
        h1x: v4Out.h1x,
        wSS: v4Out.wSS,
        hSS: v4Out.hSS,
        ss: v4Out.ss,
        fitScale: v4Out.fitScale,
        anchorX: v4Out.anchorX,
        anchorY: v4Out.anchorY,
        stats: {
          bakeMs: v4Out.bakeMs,
          gbufferMs: 0,
          traceMs: v4Out.bakeMs,
          denoiseMs: 0,
          postMs: 0,
          faces: v4Out.faces,
          spp: v4Out.ss * v4Out.ss,
          bounces: 1,
          rayCountEst: 0,
          lightCount: 0,
          spriteW: v4Out.w1x,
          spriteH: v4Out.h1x,
          ss: v4Out.ss,
          renderer: 'webgl2',
          cacheHit: 0,
          cacheMiss: 1,
        },
      };
      // Restore live preview canvas after offscreen SSAA resize
      drawV4View();
    } else if (bs.renderer === 'webgl2' && pt && !pt.contextLost) {
      const res = await pt.bake(asset, {
        yawDeg: ang.yawDeg,
        frame: state.frame,
        animName: animInfo.currentAnim,
        viewW: cv.width,
        viewH: cv.height,
        settings: bs,
        shouldCancel: () => seq !== bakeSeq,
        onProgress: (done, total) => {
          if (seq === bakeSeq) {
            $('status').textContent = `Path Tracing ${done}/${total} SPP · ${ang.label}…`;
          }
        },
      });
      if (seq !== bakeSeq) return;
      out = res.output;
      lastPingIdx = res.denoisedPingIdx;
    } else {
      out = bakeCanvas2DFallback(
        asset,
        ang.yawDeg,
        state.frame,
        animInfo.currentAnim,
        cv.width,
        cv.height,
        bs
      );
    }

    if (seq !== bakeSeq) return;
    // Clone canvas snapshot into cache so subsequent bakes don't overwrite cached frames
    const snap = document.createElement('canvas');
    snap.width = out.w1x;
    snap.height = out.h1x;
    snap.getContext('2d')!.drawImage(out.canvas1x, 0, 0);
    const cachedOut: BakedWebGLOutput = { ...out, canvas1x: snap };
    bakeCache.set(fKey, cachedOut);

    lastBaked = cachedOut;
    drawView();
    updateStats(cachedOut, bs);
    pushHistory(cachedOut, bs);
    updateFrameLabel();
    $('status').textContent = `Selesai — ${out.stats.bakeMs.toFixed(1)} ms · ${fmt(out.stats.faces)} muka · ${ang.label} · ${animInfo.currentAnim} · F${state.frame + 1}/${FRAME_COUNT}`;
  } catch (err) {
    if ((err as Error)?.name !== 'AbortError') {
      $('status').textContent = 'Error: ' + (err instanceof Error ? err.message : String(err));
    }
  }
}

function runPostOnly() {
  const bs = readSettings();
  invalidateBakeCache();
  if (state.bakeSource === 'v4') {
    if (lastBaked) {
      const t0 = performance.now();
      const canvasSS = lastBaked.getCanvasSS();
      const new1x = resolveV4SpriteSSAA(canvasSS, lastBaked.w1x, lastBaked.h1x, lastBaked.ss, bs.aaFilter, bs.sharpen);
      const postMs = performance.now() - t0;
      lastBaked = {
        ...lastBaked,
        canvas1x: new1x,
        stats: { ...lastBaked.stats, postMs },
      };
      drawView();
      updateStats(lastBaked, bs);
      $('status').textContent = `Post V4 (${bs.aaFilter}${bs.sharpen ? ' + sharpen' : ''}) — ${postMs.toFixed(1)} ms`;
    } else {
      void runBake(true);
    }
    return;
  }
  if (bs.renderer === 'webgl2' && pt && !pt.contextLost && lastBaked) {
    postCount++;
    lastBaked = pt.runPostOnly(bs, lastBaked, lastPingIdx);
    drawView();
    updateStats(lastBaked, bs);
    $('status').textContent = `Post-process instan — ${lastBaked.stats.postMs.toFixed(1)} ms`;
  } else {
    void runBake(true);
  }
}

function scheduleBake() {
  window.clearTimeout(bakeTimer);
  bakeTimer = window.setTimeout(() => void runBake(true), 90);
}

function bindSlider(id: string, labelId: string, fmtFn: (v: number) => string, onChange?: () => void) {
  const el = $(id) as HTMLInputElement;
  const upd = () => {
    $(labelId).textContent = fmtFn(parseFloat(el.value));
  };
  el.addEventListener('input', () => {
    upd();
    (onChange || scheduleBake)();
  });
  upd();
}

function setPresetUI(key: string) {
  // Bake source toggle: Voxel (PT) vs V4 Langsung (SSAA)
  document.querySelectorAll('#bakeSourceRow button').forEach((b) => {
    b.addEventListener('click', () => {
      const mode = b.getAttribute('data-bakesrc') === 'v4' ? 'v4' : 'voxel';
      if (mode === 'v4' && !v4Renderer?.isReady) {
        $('status').textContent = 'Sumber aktif tidak memiliki mesh V4 untuk dibake langsung.';
        return;
      }
      state.bakeSource = mode;
      document.querySelectorAll('#bakeSourceRow button').forEach((x) => x.classList.toggle('on', x === b));
      invalidateBakeCache();
      void runBake(true);
    });
  });

  // Ruin / Destroyed mode toggle (works for BOTH V4 & Voxel!)
  document.querySelectorAll('#ruinModeRow button').forEach((b) => {
    b.addEventListener('click', () => {
      state.ruinMode = b.getAttribute('data-ruin') === '1';
      document.querySelectorAll('#ruinModeRow button').forEach((x) => x.classList.toggle('on', x === b));
      applyRuinState();
    });
  });
  let ruinTimer: number | undefined;
  const onRuinSlider = () => {
    const h = parseFloat((document.getElementById('ruinHeight') as HTMLInputElement).value) || 0.34;
    const sp = parseFloat((document.getElementById('ruinSpread') as HTMLInputElement).value) || 0.16;
    const sc = parseFloat((document.getElementById('ruinScorch') as HTMLInputElement).value) || 0.35;
    document.getElementById('ruinHeightv')!.textContent = `${Math.round(h * 100)}%`;
    document.getElementById('ruinSpreadv')!.textContent = `${Math.round(sp * 100)}%`;
    document.getElementById('ruinScorchv')!.textContent = `${Math.round(sc * 100)}%`;
    if (!state.ruinMode) return;
    window.clearTimeout(ruinTimer);
    ruinTimer = window.setTimeout(() => applyRuinState(), 110);
  };
  for (const id of ['ruinHeight', 'ruinSpread', 'ruinScorch']) {
    document.getElementById(id)?.addEventListener('input', onRuinSlider);
  }

  // Download active baked 1× sprite PNG
  document.getElementById('dlSpritePngBtn')?.addEventListener('click', () => {
    if (!lastBaked) {
      $('status').textContent = 'Belum ada sprite yang dibake.';
      return;
    }
    const ang = VOXEL_8_ANGLES.find((a) => a.id === state.dirId)?.label || 'SE';
    const baseId = (window.ASSET?.id || 'sprite').toString().replace(/[^a-z0-9_-]+/gi, '_');
    lastBaked.canvas1x.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${baseId}_${state.bakeSource}_${ang}_${state.activeAnim}_f${state.frame + 1}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
  });

  document.querySelectorAll('#presetRow button').forEach((b) => {
    b.classList.toggle('on', b.getAttribute('data-preset') === key);
  });
}

function applyPreset(key: 'fast' | 'std' | 'best') {
  setPresetUI(key);
  if (key === 'fast') {
    (document.querySelector('input[name="aoMode"][value="analytic"]') as HTMLInputElement).checked = true;
    ($('aoR') as HTMLInputElement).value = '4';
    ($('giBounces') as HTMLInputElement).value = '1';
    ($('ss') as HTMLSelectElement).value = '2';
    ($('aaFilter') as HTMLSelectElement).value = 'box';
    ($('denoiseChk') as HTMLInputElement).checked = false;
    ($('softSh') as HTMLInputElement).checked = false;
  } else if (key === 'std') {
    (document.querySelector('input[name="aoMode"][value="ray"]') as HTMLInputElement).checked = true;
    ($('aoR') as HTMLInputElement).value = '12';
    ($('giBounces') as HTMLInputElement).value = '2';
    ($('ss') as HTMLSelectElement).value = '3';
    ($('aaFilter') as HTMLSelectElement).value = 'lanczos';
    ($('denoiseChk') as HTMLInputElement).checked = true;
    ($('softSh') as HTMLInputElement).checked = true;
  } else {
    (document.querySelector('input[name="aoMode"][value="ray"]') as HTMLInputElement).checked = true;
    ($('aoR') as HTMLInputElement).value = '32';
    ($('giBounces') as HTMLInputElement).value = '3';
    ($('ss') as HTMLSelectElement).value = '4';
    ($('aaFilter') as HTMLSelectElement).value = 'lanczos';
    ($('denoiseChk') as HTMLInputElement).checked = true;
    ($('softSh') as HTMLInputElement).checked = true;
  }
  ($('aoRv') as HTMLElement).textContent = ($('aoR') as HTMLInputElement).value;
  ($('giBouncesv') as HTMLElement).textContent = ($('giBounces') as HTMLInputElement).value;
  void runBake(true);
}

function updateWeaponAttachUI(): void {
  const box = document.getElementById('weaponAttachBox');
  const asset = baseVoxelAsset ?? window.ASSET;
  if (!box) return;
  const hasArms = !!(asset?.parts?.armR || asset?.parts?.armL);
  box.style.display = hasArms ? '' : 'none';
  if (!hasArms) return;

  const slotSel = document.getElementById('wpnSlotSel') as HTMLSelectElement | null;
  const slot = (slotSel?.value === 'shieldL' ? 'shieldL' : 'weaponR') as 'weaponR' | 'shieldL';
  const entry = attachedWeapons[slot];
  const sliders = document.getElementById('wpnSliders');
  const wpnStatus = document.getElementById('wpnStatus');
  if (sliders) sliders.style.display = entry ? '' : 'none';
  if (entry) {
    (document.getElementById('wpnStyleSel') as HTMLSelectElement).value = entry.style;
    (document.getElementById('wpnOx') as HTMLInputElement).value = String(entry.dx);
    (document.getElementById('wpnOy') as HTMLInputElement).value = String(entry.dy);
    (document.getElementById('wpnOz') as HTMLInputElement).value = String(entry.dz);
    (document.getElementById('wpnRx') as HTMLInputElement).value = String(entry.rotXDeg);
    (document.getElementById('wpnScale') as HTMLInputElement).value = String(entry.scale);
    document.getElementById('wpnOxv')!.textContent = String(entry.dx);
    document.getElementById('wpnOyv')!.textContent = String(entry.dy);
    document.getElementById('wpnOzv')!.textContent = String(entry.dz);
    document.getElementById('wpnRxv')!.textContent = `${entry.rotXDeg}°`;
    document.getElementById('wpnScalev')!.textContent = `${entry.scale.toFixed(1)}×`;
    if (wpnStatus) wpnStatus.textContent = `✓ Terpasang di ${slot}: ${String(entry.src.name || entry.src.id || 'senjata')}`;
  } else if (wpnStatus) {
    wpnStatus.textContent = 'Otomatis ikut animasi FK lengan.';
  }

  // Populate weapon dropdown from loaded forge3D project if available
  const projWrap = document.getElementById('wpnProjWrap');
  const projSel = document.getElementById('wpnProjSel') as HTMLSelectElement | null;
  if (projWrap && projSel) {
    const weapons = projectAssetsV4.filter((a) => a.category === 'weapon' || /wpn_|sword|rifle|gun|bow|axe|shield|staff/i.test(String(a.id || '')));
    if (weapons.length > 0) {
      projSel.innerHTML = '<option value="">— Pilih senjata dari proyek —</option>';
      weapons.forEach((w) => {
        const opt = document.createElement('option');
        opt.value = String(projectAssetsV4.indexOf(w));
        opt.textContent = `${w.name || w.id} (${w.category || 'weapon'})`;
        projSel.appendChild(opt);
      });
      projWrap.style.display = '';
    } else {
      projWrap.style.display = 'none';
    }
  }
}

function buildMergedV4Source(baseSrc: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!baseSrc) return null;
  const entries = Object.entries(attachedWeapons).filter(([, v]) => v && v.isV4);
  if (!entries.length) return baseSrc;
  const baseParts = Array.isArray(baseSrc.parts)
    ? (baseSrc.parts as Array<Record<string, unknown>>)
    : Array.isArray(baseSrc.primitives)
      ? (baseSrc.primitives as Array<Record<string, unknown>>)
      : [];
  const mergedParts = [...baseParts];
  const voxelCm = parseFloat((document.getElementById('marsH') as HTMLInputElement | null)?.value || '10') || 10;
  const voxM = voxelCm / 100;
  const mirrorX = (document.getElementById('marsMirror') as HTMLInputElement | null)?.checked !== false;

  for (const [slot, entry] of entries) {
    if (!entry) continue;
    const parentName = slot === 'shieldL'
      ? (baseVoxelAsset?.parts?.forearmL ? 'forearmL' : 'armL')
      : (baseVoxelAsset?.parts?.forearmR ? 'forearmR' : 'armR');
    const armVox = baseVoxelAsset?.parts?.[parentName];
    if (!armVox) continue;
    const handX = (armVox.offset[0] + armVox.size[0] * 0.5 + entry.dx) * voxM * (mirrorX ? -1 : 1);
    const handY = (armVox.offset[1] + 1 + entry.dy) * voxM;
    const handZ = (armVox.offset[2] + armVox.size[2] * 0.5 + entry.dz) * voxM;
    const rxRad = (entry.rotXDeg * Math.PI) / 180;
    const cosR = Math.cos(rxRad), sinR = Math.sin(rxRad);
    const sc = entry.scale;
    const wParts = (Array.isArray(entry.src.parts) ? entry.src.parts : []) as Array<Record<string, unknown>>;
    const tx = (x: number, y: number, z: number) => [
      handX + x * sc,
      handY + (y * sc * cosR - z * sc * sinR),
      handZ + (y * sc * sinR + z * sc * cosR),
    ];
    for (const wp of wParts) {
      const clone: Record<string, unknown> = JSON.parse(JSON.stringify(wp));
      clone.part = slot;
      const isSeg = (clone.kind === 'cylinder' || clone.kind === 'cone') && clone.y0 !== undefined && clone.y1 !== undefined;
      if (isSeg) {
        const a = tx(Number(clone.x0 ?? 0), Number(clone.y0 ?? 0), Number(clone.z0 ?? 0));
        const b = tx(Number(clone.x1 ?? clone.x0 ?? 0), Number(clone.y1 ?? 0), Number(clone.z1 ?? 0));
        clone.x0 = a[0]; clone.y0 = a[1]; clone.z0 = a[2];
        clone.x1 = b[0]; clone.y1 = b[1]; clone.z1 = b[2];
        if (typeof clone.rBot === 'number') clone.rBot = clone.rBot * sc;
        if (typeof clone.rTop === 'number') clone.rTop = clone.rTop * sc;
        if (typeof clone.r === 'number') clone.r = clone.r * sc;
        delete clone.rot; delete clone.rotX; delete clone.rotY; delete clone.rotZ;
        delete clone.pos; delete clone.scale;
      } else if (clone.kind === 'tube' && Array.isArray(clone.points)) {
        clone.points = (clone.points as Array<Record<string, unknown>>).map((pt) => {
          const p = tx(Number(pt.x ?? 0), Number(pt.y ?? 0), Number(pt.z ?? 0));
          return {
            ...pt,
            x: p[0], y: p[1], z: p[2],
            ...(typeof pt.r === 'number' ? { r: pt.r * sc } : {}),
            ...(typeof pt.rx === 'number' ? { rx: pt.rx * sc } : {}),
            ...(typeof pt.rz === 'number' ? { rz: pt.rz * sc } : {}),
          };
        });
        delete clone.rot; delete clone.pos; delete clone.scale;
      } else {
        const pArr = Array.isArray(clone.pos)
          ? (clone.pos as number[])
          : [Number(clone.cx ?? 0), Number(clone.cy ?? 0), Number(clone.cz ?? 0)];
        const t = tx(pArr[0], pArr[1], pArr[2]);
        if (Array.isArray(clone.pos)) {
          clone.pos = t;
        } else {
          clone.cx = t[0];
          clone.cy = t[1];
          clone.cz = t[2];
        }
        const rot = Array.isArray(clone.rot)
          ? (clone.rot as number[]).slice()
          : [Number(clone.rotX ?? 0), Number(clone.rotY ?? 0), Number(clone.rotZ ?? 0)];
        rot[0] = (rot[0] || 0) + rxRad;
        clone.rot = rot;
        delete clone.rotX; delete clone.rotY; delete clone.rotZ;
        const cs = Array.isArray(clone.scale) ? (clone.scale as number[]).slice() : [1, 1, 1];
        clone.scale = [cs[0] * sc, cs[1] * sc, cs[2] * sc];
      }
      mergedParts.push(clone);
    }
  }
  return { ...baseSrc, parts: mergedParts };
}

function getV4Anims(asset: VoxelAsset | null): Record<string, unknown> | undefined {
  if (!asset?.animations) return undefined;
  const baseRot = (asset as unknown as { sourceInfo?: { limbBaseRot?: Record<string, [number, number, number]> } }).sourceInfo?.limbBaseRot;
  const hasWeaponSlots = !!(attachedWeapons.weaponR || attachedWeapons.shieldL);
  if ((!baseRot || !Object.keys(baseRot).length) && !hasWeaponSlots) {
    return asset.animations as Record<string, unknown>;
  }
  const cloned = JSON.parse(JSON.stringify(asset.animations)) as Record<string, { tracks?: Record<string, Array<[number, number[]?, number[]?]>> }>;
  for (const clip of Object.values(cloned)) {
    if (!clip?.tracks) continue;
    if (baseRot) {
      for (const [limb, off] of Object.entries(baseRot)) {
        const tr = clip.tracks[limb];
        if (!tr) continue;
        clip.tracks[limb] = tr.map((kf) => {
          const r = kf[1] ?? [0, 0, 0];
          const nr: [number, number, number] = [r[0] - off[0], r[1] - off[1], r[2] - off[2]];
          return kf.length >= 3 ? [kf[0], nr, kf[2]] : [kf[0], nr];
        });
      }
    }
    // buildMergedV4Source already applies rotXDeg directly to V4 weapon geometry
    if (attachedWeapons.weaponR) delete clip.tracks.weaponR;
    if (attachedWeapons.shieldL) delete clip.tracks.shieldL;
  }
  return cloned;
}

function getRuinOptions() {
  return {
    heightRatio: parseFloat((document.getElementById('ruinHeight') as HTMLInputElement | null)?.value || '0.34') || 0.34,
    spread: parseFloat((document.getElementById('ruinSpread') as HTMLInputElement | null)?.value || '0.16') || 0.16,
    scorch: parseFloat((document.getElementById('ruinScorch') as HTMLInputElement | null)?.value || '0.35') || 0.35,
  };
}

function applyRuinState(): void {
  const sliders = document.getElementById('ruinSliders');
  if (sliders) sliders.style.display = state.ruinMode ? '' : 'none';
  if (!baseVoxelAsset) return;
  const rOpts = getRuinOptions();

  if (state.ruinMode) {
    const ruinVox = collapseVoxelAsset(baseVoxelAsset as unknown as VoxelAssetOut, rOpts);
    window.ASSET = ruinVox as unknown as VoxelAsset;
    if (v4Renderer) {
      if (currentV4Source) {
        const ruinV4 = collapseV4Asset(currentV4Source, rOpts);
        v4Renderer.loadAsset(groundV4Source(ruinV4), undefined);
      } else {
        v4Renderer.clear();
      }
    }
  } else {
    if (Object.keys(attachedWeapons).length > 0) {
      rebuildWithWeapons();
      return;
    }
    window.ASSET = JSON.parse(JSON.stringify(baseVoxelAsset)) as VoxelAsset;
    if (v4Renderer) {
      if (currentV4Source) v4Renderer.loadAsset(groundV4Source(currentV4Source), getV4Anims(window.ASSET));
      else v4Renderer.clear();
    }
  }
  invalidateBakeCache();
  refreshAssetControls();
  drawV4View();
  void runBake(true);
}

function rebuildWithWeapons(): void {
  if (!baseVoxelAsset) return;
  const voxelCm = parseFloat((document.getElementById('marsH') as HTMLInputElement | null)?.value || '10') || 10;
  const volumeOffsetCm = parseFloat((document.getElementById('marsOffset') as HTMLInputElement | null)?.value || '0') || 0;
  const mirrorX = (document.getElementById('marsMirror') as HTMLInputElement | null)?.checked !== false;

  let merged = JSON.parse(JSON.stringify(baseVoxelAsset)) as VoxelAssetOut;
  for (const [slot, entry] of Object.entries(attachedWeapons)) {
    if (!entry) continue;
    try {
      let wVox: VoxelAssetOut;
      if (entry.isV4) {
        const isForge = entry.src.format === 'forge-mesh-v4' || Array.isArray(entry.src.parts);
        wVox = (
          isForge
            ? forgeMeshV4ToVoxelAsset(entry.src, { voxelCm: voxelCm / entry.scale, volumeOffsetCm, mirrorX, keepCustomParts: true })
            : marsV4ToVoxelAsset(entry.src, { voxelCm: voxelCm / entry.scale, mirrorX, keepCustomParts: true })
        ).asset;
      } else {
        wVox = entry.src as unknown as VoxelAssetOut;
      }
      merged = attachWeaponToAsset(merged, wVox, slot as 'weaponR' | 'shieldL', {
        dx: entry.dx,
        dy: entry.dy,
        dz: entry.dz,
        rotXDeg: entry.rotXDeg,
      });
    } catch (err) {
      const ws = document.getElementById('wpnStatus');
      if (ws) ws.textContent = 'Error senjata: ' + (err instanceof Error ? err.message : String(err));
    }
  }

  // Override attack/rest pose when a ranged weapon (rifle/sniper/pistol/bow) is equipped
  if (attachedWeapons.weaponR?.style === 'ranged' && merged.parts.armR) {
    const baseRot = ((merged as unknown as { sourceInfo?: { limbBaseRot?: Record<string, [number, number, number]> } }).sourceInfo?.limbBaseRot?.armR) || [0, 0, 0];
    const addBase = (r: [number, number, number]): [number, number, number] => [
      Math.round((r[0] + baseRot[0]) * 10) / 10,
      Math.round((r[1] + baseRot[1]) * 10) / 10,
      Math.round((r[2] + baseRot[2]) * 10) / 10,
    ];
    const anims = (merged.animations || {}) as Record<string, { duration: number; loop: boolean; tracks: Record<string, unknown> }>;
    anims.attack = {
      duration: 0.55,
      loop: false,
      tracks: {
        ...(anims.attack?.tracks || {}),
        armR: [
          [0, addBase([-85, 0, 0]), [0, 0, 0]],
          [0.2, addBase([-88, 0, 0]), [0, 0, 0]],
          [0.35, addBase([-102, 0, 0]), [0, 0, -0.5]],
          [0.65, addBase([-86, 0, 0]), [0, 0, 0]],
          [1, addBase([-85, 0, 0]), [0, 0, 0]],
        ],
        ...(merged.parts.torso ? {
          torso: [
            [0, [0, -8, 0]],
            [0.35, [-4, -10, 0]],
            [1, [0, -8, 0]],
          ],
        } : {}),
      },
    };
    if (anims.rest) {
      anims.rest.tracks = {
        ...anims.rest.tracks,
        armR: [
          [0, addBase([-55, 0, -6])],
          [0.5, addBase([-58, 0, -6])],
          [1, addBase([-55, 0, -6])],
        ],
      };
    }
    merged.animations = anims;
  }

  window.ASSET = merged as unknown as VoxelAsset;
  const v4Merged = buildMergedV4Source(currentV4Source);
  if (v4Renderer) {
    if (v4Merged) v4Renderer.loadAsset(v4Merged, getV4Anims(merged as unknown as VoxelAsset));
    else v4Renderer.clear();
  }
  invalidateBakeCache();
  drawV4View();
  void runBake(true);
  updateWeaponAttachUI();
  saveLastAsset(window.ASSET);
}

/** Ganti aset aktif + sinkron V4 mesh (jika ada) + reset cache + bake ulang. */
function loadAssetObject(parsed: VoxelAsset, v4Source: Record<string, unknown> | null = null): void {
  if (!parsed || !parsed.parts || !parsed.palette) {
    throw new Error('JSON tidak memiliki parts atau palette.');
  }
  baseVoxelAsset = JSON.parse(JSON.stringify(parsed)) as VoxelAsset;
  window.ASSET = parsed;
  const groundedV4Source = v4Source ? groundV4Source(v4Source) : null;
  currentV4Source = groundedV4Source;
  if (!groundedV4Source || (!parsed.parts.armR && !parsed.parts.armL)) {
    attachedWeapons = {};
  }
  if (Object.keys(attachedWeapons).length > 0) {
    rebuildWithWeapons();
    saveLastAsset(window.ASSET!);
    return;
  }
  if (v4Renderer) {
    if (groundedV4Source) {
      v4Renderer.loadAsset(groundedV4Source, getV4Anims(parsed));
    } else {
      v4Renderer.clear();
    }
  }
  invalidateBakeCache();
  state.frame = 0;
  ($('frameRange') as HTMLInputElement).value = '0';
  refreshAssetControls();
  updateWeaponAttachUI();
  drawV4View();
  void runBake(true);
  saveLastAsset(parsed);
}

/** Bake semua 4 frame animasi aktif untuk arah saat ini agar playback instan. */
async function bakeCurrentClipFrames(): Promise<void> {
  if (!window.ASSET) return;
  const origFrame = state.frame;
  const btn = document.getElementById('bakeClipBtn') as HTMLButtonElement | null;
  if (btn) btn.disabled = true;
  for (let f = 0; f < FRAME_COUNT; f++) {
    state.frame = f;
    ($('frameRange') as HTMLInputElement).value = String(f);
    await runBake(false);
  }
  state.frame = origFrame;
  ($('frameRange') as HTMLInputElement).value = String(origFrame);
  drawV4View();
  drawView();
  updateFrameLabel();
  if (btn) btn.disabled = false;
  $('status').textContent = `Bake selesai (${FRAME_COUNT} frame siap di-play) — ${state.activeAnim}`;
}

function downloadJsonText(obj: unknown, filename: string): void {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

// --------------------------------------- Persistensi UI (localStorage) ---

const UI_LS_KEY = 'voxelgen_ui_v2';
let lastSavedUi: Record<string, unknown> | null = null;
const ASSET_LS_KEY = 'voxelgen_last_asset_v3';

const UI_INPUT_IDS = [
  'sunI', 'ambI', 'aoR', 'giBounces', 'giStr', 'specStr', 'sunSoft', 'gam', 'azi', 'ele', 'maxD',
  'ss', 'aaFilter', 'toneMapSel', 'rendererSel', 'viewMode', 'voxelScaleSel',
  'sharp', 'softSh', 'cacheAO', 'denoiseChk', 'emissiveChk',
  'marsH', 'marsOffset', 'marsOpacity', 'marsMirror', 'marsCustom', 'marsStraighten', 'marsStraightenParts', 'combatKindSel', 'imgH', 'imgD',
];
const UI_RADIO_NAMES = ['aoMode', 'shMode', 'imgMode'];

function collectUiState(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const id of UI_INPUT_IDS) {
    const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
    if (!el) continue;
    out[id] = el instanceof HTMLInputElement && el.type === 'checkbox' ? el.checked : el.value;
  }
  for (const name of UI_RADIO_NAMES) {
    const checked = document.querySelector(`input[name="${name}"]:checked`) as HTMLInputElement | null;
    if (checked) out['radio_' + name] = checked.value;
  }
  const srcOn = document.querySelector('#srcTabs button.on') as HTMLElement | null;
  if (srcOn) out.srcTab = srcOn.getAttribute('data-src');
  const ptabOn = document.querySelector('#panelTabs button.on') as HTMLElement | null;
  if (ptabOn) out.ptab = ptabOn.getAttribute('data-ptab');
  const bgOn = document.querySelector('[data-bg].on') as HTMLElement | null;
  if (bgOn) out.bg = bgOn.getAttribute('data-bg');
  return out;
}

function saveUiState(): void {
  try {
    localStorage.setItem(UI_LS_KEY, JSON.stringify(collectUiState()));
  } catch { /* storage penuh / disabled */ }
}

function restoreUiState(): BgMode | null {
  let saved: Record<string, unknown> | null = null;
  try {
    saved = JSON.parse(localStorage.getItem(UI_LS_KEY) || 'null') as Record<string, unknown> | null;
  } catch { saved = null; }
  if (!saved) return null;
  lastSavedUi = saved;
  for (const id of UI_INPUT_IDS) {
    if (!(id in saved)) continue;
    const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
    if (!el) continue;
    if (el instanceof HTMLInputElement && el.type === 'checkbox') el.checked = Boolean(saved[id]);
    else el.value = String(saved[id] ?? el.value);
  }
  for (const name of UI_RADIO_NAMES) {
    const val = saved['radio_' + name];
    if (typeof val === 'string') {
      const el = document.querySelector(`input[name="${name}"][value="${val}"]`) as HTMLInputElement | null;
      if (el) el.checked = true;
    }
  }
  if (typeof saved.srcTab === 'string') {
    document.querySelectorAll('#srcTabs button').forEach((x) => x.classList.toggle('on', x.getAttribute('data-src') === saved.srcTab));
    document.querySelectorAll('[data-srcpane]').forEach((p) => p.classList.toggle('active', p.getAttribute('data-srcpane') === saved.srcTab));
  }
  if (typeof saved.ptab === 'string') {
    document.querySelectorAll('#panelTabs button').forEach((x) => x.classList.toggle('on', x.getAttribute('data-ptab') === saved.ptab));
    document.querySelectorAll('.panel-pane').forEach((p) => p.classList.toggle('active', p.getAttribute('data-pane') === saved.ptab));
  }
  return typeof saved.bg === 'string' && saved.bg ? (saved.bg as BgMode) : null;
}

let saveTimer: number | undefined;
function scheduleSaveUiState(): void {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(saveUiState, 250);
}

function attachUiPersistence(): void {
  for (const id of UI_INPUT_IDS) {
    document.getElementById(id)?.addEventListener('input', scheduleSaveUiState);
    document.getElementById(id)?.addEventListener('change', scheduleSaveUiState);
  }
  for (const name of UI_RADIO_NAMES) {
    document.querySelectorAll(`input[name="${name}"]`).forEach((el) => {
      el.addEventListener('change', scheduleSaveUiState);
    });
  }
  document.querySelectorAll('#srcTabs button').forEach((el) => el.addEventListener('click', scheduleSaveUiState));
  document.querySelectorAll('#panelTabs button').forEach((el) => el.addEventListener('click', scheduleSaveUiState));
  document.querySelectorAll('[data-bg]').forEach((el) => el.addEventListener('click', scheduleSaveUiState));
}

function saveLastAsset(asset: VoxelAsset): void {
  try {
    localStorage.setItem(ASSET_LS_KEY, JSON.stringify({
      asset: baseVoxelAsset ?? asset,
      v4Source: currentV4Source,
      attachedWeapons,
    }));
  } catch { /* abaikan jika terlalu besar */ }
}

function loadLastAsset(): {
  asset: VoxelAsset;
  v4Source: Record<string, unknown> | null;
  attachedWeapons: typeof attachedWeapons;
} | null {
  try {
    const raw = localStorage.getItem(ASSET_LS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      asset?: VoxelAsset;
      v4Source?: Record<string, unknown> | null;
      attachedWeapons?: typeof attachedWeapons;
    };
    if (parsed?.asset?.parts && parsed.asset.palette) {
      return {
        asset: parsed.asset,
        v4Source: parsed.v4Source ?? null,
        attachedWeapons: parsed.attachedWeapons ?? {},
      };
    }
    return null;
  } catch {
    return null;
  }
}

/** Sinkronkan checkbox "Cermin X" dengan konvensi sumber (field mirrorX / default format). */
function syncMirrorCheckboxFromSource(src: Record<string, unknown>): void {
  const chk = document.getElementById('marsMirror') as HTMLInputElement | null;
  if (chk) chk.checked = resolveV4MirrorX(src);
}

/**
 * Muat sumber V4 BARU: selaraskan checkbox Cermin X dengan konvensi sumber
 * (field `mirrorX` JSON, lalu default per-format via resolveV4MirrorX) sebelum
 * konversi, supaya preview voxel/bake langsung sama dengan tool desain asal.
 * Pemanggilan ulang pada sumber yang sama (liveReconvert) tetap memakai
 * convertAndLoadV4 agar toggle manual pengguna tidak ditimpa.
 */
function convertNewV4Source(rawSrc: Record<string, unknown>, statusCb?: (msg: string, isErr?: boolean) => void): boolean {
  syncMirrorCheckboxFromSource(rawSrc);
  return convertAndLoadV4(rawSrc, statusCb);
}

function convertAndLoadV4(rawSrc: Record<string, unknown>, statusCb?: (msg: string, isErr?: boolean) => void): boolean {
  try {
    const isDust = isDustforgeAsset(rawSrc);
    const expanded = isDust ? expandDustforgeToForgeV4(rawSrc) : rawSrc;
    // Grounding post-process sebelum konversi voxel & bake (kecuali aerial/fx/senjata).
    const src = groundV4Source(expanded);
    const voxelCm = parseFloat((document.getElementById('marsH') as HTMLInputElement).value) || 10;
    const volumeOffsetCm = parseFloat((document.getElementById('marsOffset') as HTMLInputElement | null)?.value || '0') || 0;
    const mirrorX = (document.getElementById('marsMirror') as HTMLInputElement).checked;
    const keepCustomParts = (document.getElementById('marsCustom') as HTMLInputElement).checked;
    const straightenLimbs = (document.getElementById('marsStraighten') as HTMLInputElement | null)?.checked !== false;
    const straightenParts = (document.getElementById('marsStraightenParts') as HTMLInputElement | null)?.checked === true;
    const opacityRaw = parseFloat((document.getElementById('marsOpacity') as HTMLInputElement | null)?.value || '1');
    const opacity = Number.isFinite(opacityRaw) && opacityRaw < 0.995 ? opacityRaw : undefined;
    const rawCombat = (document.getElementById('combatKindSel') as HTMLSelectElement | null)?.value || 'auto';
    const combatKind = rawCombat === 'auto' ? undefined : (rawCombat as CombatKind);
    const isForge = src.format === 'forge-mesh-v4' || Array.isArray(src.parts);
    const res = isForge
      ? forgeMeshV4ToVoxelAsset(src, { voxelCm, volumeOffsetCm, straightenLimbs, straightenParts, combatKind, mirrorX, keepCustomParts, opacity })
      : marsV4ToVoxelAsset(src, { voxelCm, mirrorX, keepCustomParts, opacity });
    loadAssetObject(res.asset as unknown as VoxelAsset, src);
    const hVox = (res.asset.sourceInfo as { heightVox?: number } | undefined)?.heightVox;
    const detectedCombat = combatKind ?? String(src.combatKind || 'auto');
    statusCb?.(`✓ ${isDust ? 'Dustforge SVG-CAD' : isForge ? 'Forge V4' : 'Mars V4'} [${detectedCombat}] → voxel @${voxelCm}cm: tinggi ${hVox ?? '?'} vox · ${res.warnings.filter((w) => !w.startsWith('skala')).join(' · ')}`);
    return true;
  } catch (err) {
    statusCb?.('Error konversi: ' + (err instanceof Error ? err.message : String(err)), true);
    return false;
  }
}

function wireSourcePane(): void {
  const $s = (id: string) => document.getElementById(id) as HTMLElement | null;
  const status = (msg: string, isErr = false) => {
    const el = $s('srcStatus');
    if (el) {
      el.textContent = msg;
      el.style.color = isErr ? '#F0A698' : 'var(--gold2)';
    }
  };

  const tabs = document.querySelectorAll('#srcTabs button');
  tabs.forEach((b) =>
    b.addEventListener('click', () => {
      const t = b.getAttribute('data-src');
      tabs.forEach((x) => x.classList.toggle('on', x === b));
      document.querySelectorAll('[data-srcpane]').forEach((p) => {
        p.classList.toggle('active', p.getAttribute('data-srcpane') === t);
      });
    })
  );

  const switchSrcTab = (t: string) => {
    document.querySelectorAll('#srcTabs button').forEach((x) => x.classList.toggle('on', x.getAttribute('data-src') === t));
    document.querySelectorAll('[data-srcpane]').forEach((p) => p.classList.toggle('active', p.getAttribute('data-srcpane') === t));
  };

  const openFile = (inputId: string, btnId: string) => {
    $s(btnId)?.addEventListener('click', () => $s(inputId)?.click());
  };
  const readTextFile = (inputId: string, cb: (txt: string, name: string) => void) => {
    const inp = $s(inputId) as HTMLInputElement | null;
    inp?.addEventListener('change', () => {
      const f = inp.files?.[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => cb(String(r.result), f.name);
      r.readAsText(f);
      inp.value = '';
    });
  };

  const populateProjectPicker = (assets: Array<Record<string, unknown>>) => {
    projectAssetsV4 = assets;
    const wrap = $s('projectAssetWrap');
    const sel = $s('projectAssetSel') as HTMLSelectElement | null;
    if (!wrap || !sel) return;
    if (!assets.length) {
      wrap.style.display = 'none';
      return;
    }
    sel.innerHTML = '';
    assets.forEach((a, idx) => {
      const opt = document.createElement('option');
      opt.value = String(idx);
      opt.textContent = `${a.name || a.id || `asset_${idx}`} (${a.rigKind || 'prop'})`;
      sel.appendChild(opt);
    });
    wrap.style.display = '';
  };

  $s('projectAssetSel')?.addEventListener('change', () => {
    const sel = $s('projectAssetSel') as HTMLSelectElement;
    const idx = parseInt(sel.value, 10);
    const chosen = projectAssetsV4[idx];
    if (chosen) {
      marsJson = chosen;
      convertNewV4Source(chosen, status);
    }
  });

  let marsJson: Record<string, unknown> | null = null;

  const loadVoxelJsonText = (txt: string, via?: string) => {
    try {
      const parsed = JSON.parse(txt) as VoxelAsset & { entries?: Array<{ character?: unknown }> };
      const char =
        (parsed && (parsed as { parts?: unknown }).parts ? (parsed as VoxelAsset) : undefined) ??
        (Array.isArray(parsed?.entries) ? (parsed.entries[0]?.character as VoxelAsset) : undefined);
      if (!char) throw new Error('JSON tidak memiliki parts/palette atau entries[].character.');
      populateProjectPicker([]);
      loadAssetObject(char, null);
      status(`✓ Aset voxel dimuat${parsed?.entries ? ' (dari tema)' : ''}${via ? ` (${via})` : ''}: ${char.name || char.id || '-'}`);
    } catch (err) {
      status('Error JSON: ' + (err instanceof Error ? err.message : String(err)), true);
    }
  };

  const autoLoadJsonText = (txt: string, via?: string): boolean => {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(txt) as Record<string, unknown>;
    } catch (err) {
      status('Error JSON: ' + (err instanceof Error ? err.message : String(err)), true);
      return false;
    }

    // 1. Project file dari ~/git/forge3D (punya assetsV4[])
    if (Array.isArray(parsed?.assetsV4) && parsed.assetsV4.length > 0) {
      const list = (parsed.assetsV4 as Array<Record<string, unknown>>).filter((x) => x && (Array.isArray(x.parts) || Array.isArray(x.primitives)));
      if (!list.length) {
        status('Proyek forge3D tidak berisi aset assetsV4 yang valid.', true);
        return false;
      }
      populateProjectPicker(list);
      marsJson = list[0];
      switchSrcTab('mars');
      const ok = convertNewV4Source(list[0], status);
      if (ok) {
        status(`✓ Proyek forge3D dimuat (${list.length} aset) — aktif: ${list[0].name || list[0].id}`);
      }
      return ok;
    }

    // 2. Single forge-mesh-v4 / Mars V4 JSON
    if (Array.isArray(parsed?.primitives) || parsed?.format === 'forge-mesh-v4' || (Array.isArray(parsed?.parts) && !parsed?.palette)) {
      populateProjectPicker([]);
      marsJson = parsed;
      const ta = $s('marsText') as HTMLTextAreaElement | null;
      if (ta) ta.value = JSON.stringify(parsed, null, 2);
      switchSrcTab('mars');
      return convertNewV4Source(parsed, (m, e) => status(via ? `[${via}] ${m}` : m, e));
    }

    // 3. Tema battle2 (entries[]) atau Voxel JSON (parts+palette)
    if (Array.isArray(parsed?.entries) || (parsed?.parts && parsed?.palette)) {
      switchSrcTab('voxel');
      loadVoxelJsonText(txt, via);
      return true;
    }

    status('Format JSON tidak dikenali (dukung: forge-mesh-v4, proyek forge3D assetsV4[], Mars V4 primitives, atau voxel battle2).', true);
    return false;
  };

  // Tab 1: Voxel / Auto JSON
  $s('voxelJsonLoadBtn')?.addEventListener('click', () => {
    const ta = $s('voxelJsonText') as HTMLTextAreaElement | null;
    if (ta?.value.trim()) autoLoadJsonText(ta.value, 'textarea');
    else status('Tempel JSON terlebih dahulu.', true);
  });
  $s('voxelJsonPasteBtn')?.addEventListener('click', async () => {
    try {
      const txt = await navigator.clipboard.readText();
      if (!txt?.trim()) {
        status('Clipboard kosong.', true);
        return;
      }
      const ta = $s('voxelJsonText') as HTMLTextAreaElement | null;
      if (ta) ta.value = txt;
      autoLoadJsonText(txt, 'clipboard');
    } catch {
      status('Izin clipboard ditolak — tekan Ctrl+V di halaman ini atau tempel manual.', true);
    }
  });
  openFile('voxelJsonFile', 'voxelJsonFileBtn');
  readTextFile('voxelJsonFile', (txt, name) => {
    const ta = $s('voxelJsonText') as HTMLTextAreaElement | null;
    if (ta) ta.value = txt;
    autoLoadJsonText(txt, name);
  });

  // Tab 2: Forge3D / Mars V4
  ($s('marsText') as HTMLTextAreaElement | null)?.addEventListener('input', () => {
    marsJson = null;
  });
  openFile('marsFile', 'marsFileBtn');
  readTextFile('marsFile', (txt, name) => autoLoadJsonText(txt, name));
  $s('marsConvertBtn')?.addEventListener('click', () => {
    const ta = $s('marsText') as HTMLTextAreaElement | null;
    const taVal = ta?.value.trim() || '';
    // JSON di textarea MENANG di atas sumber lama (marsJson/currentV4Source) —
    // dulu fallback ke sumber lama membuat paste JSON baru diabaikan diam-diam.
    let parsedTa: Record<string, unknown> | null = null;
    if (taVal) {
      try {
        parsedTa = JSON.parse(taVal) as Record<string, unknown>;
      } catch (err) {
        status('Error JSON di textarea: ' + (err instanceof Error ? err.message : String(err)), true);
        return;
      }
    }
    const src = parsedTa ?? marsJson ?? currentV4Source;
    if (!src) {
      status('Pilih file atau tempel JSON Forge3D / Mars V4 dulu.', true);
      return;
    }
    marsJson = src as Record<string, unknown>;
    // Sumber segar dari textarea → selaraskan Cermin X dengan konvensinya.
    if (src === parsedTa) syncMirrorCheckboxFromSource(src);
    convertAndLoadV4(marsJson, status);
  });
  let thickTimer: number | undefined;
  const liveReconvert = () => {
    if (!currentV4Source && !marsJson) return;
    window.clearTimeout(thickTimer);
    thickTimer = window.setTimeout(() => {
      const src = (marsJson ?? currentV4Source) as Record<string, unknown> | null;
      if (src) convertAndLoadV4(src, status);
    }, 120);
  };
  $s('marsMirror')?.addEventListener('change', () => {
    // Cermin X mengubah render V4 sekaligus hasil voxel/bake kanan.
    drawV4View();
    liveReconvert();
  });
  $s('marsCustom')?.addEventListener('change', liveReconvert);
  $s('marsOffset')?.addEventListener('input', liveReconvert);
  $s('marsH')?.addEventListener('input', liveReconvert);
  $s('marsStraighten')?.addEventListener('change', liveReconvert);
  $s('marsStraightenParts')?.addEventListener('change', liveReconvert);
  $s('marsOpacity')?.addEventListener('input', liveReconvert);
  $s('combatKindSel')?.addEventListener('change', (ev) => {
    const val = (ev.target as HTMLSelectElement).value;
    liveReconvert();
    if (val !== 'auto' && state.activeAnim !== 'attack') {
      state.activeAnim = 'attack';
      const clipSel = document.getElementById('clipSel') as HTMLSelectElement | null;
      if (clipSel) clipSel.value = 'attack';
      state.frame = 0;
      state.animTime = 0;
      drawV4View(0);
    }
  });

  // Tab 3: Image -> voxel
  let imgData: { width: number; height: number; data: Uint8ClampedArray; name: string } | null = null;
  openFile('imgFile', 'imgFileBtn');
  ($s('imgFile') as HTMLInputElement | null)?.addEventListener('change', () => {
    const f = ($s('imgFile') as HTMLInputElement).files?.[0];
    if (!f) return;
    const img = new Image();
    img.onload = () => {
      const cv = document.createElement('canvas');
      cv.width = img.naturalWidth;
      cv.height = img.naturalHeight;
      const ctx = cv.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0);
      const idata = ctx.getImageData(0, 0, cv.width, cv.height);
      imgData = { width: idata.width, height: idata.height, data: idata.data, name: f.name };
      const lbl = $s('imgName');
      if (lbl) lbl.textContent = `${f.name} (${cv.width}×${cv.height})`;
      status('Gambar dimuat — klik "Konversi → Voxel".');
    };
    img.onerror = () => status('Gagal memuat gambar.', true);
    img.src = URL.createObjectURL(f);
    ($s('imgFile') as HTMLInputElement).value = '';
  });
  $s('imgConvertBtn')?.addEventListener('click', () => {
    if (!imgData) {
      status('Pilih gambar terlebih dahulu.', true);
      return;
    }
    try {
      const modeEl = document.querySelector('input[name="imgMode"]:checked') as HTMLInputElement | null;
      const res = imageDataToVoxelAsset(imgData, {
        heightVox: parseInt(($s('imgH') as HTMLInputElement).value, 10) || 20,
        depth: parseInt(($s('imgD') as HTMLInputElement).value, 10) || 2,
        mode: (modeEl?.value as 'extrude' | 'heightmap') || 'extrude',
        id: imgData.name.replace(/\.[^.]+$/, ''),
        name: imgData.name.replace(/\.[^.]+$/, ''),
      });
      populateProjectPicker([]);
      loadAssetObject(res.asset as unknown as VoxelAsset, null);
      status(`✓ Gambar → voxel: ${res.warnings.join(' · ')}`);
    } catch (err) {
      status('Error konversi gambar: ' + (err instanceof Error ? err.message : String(err)), true);
    }
  });

  // Quick load button & Copy V4 Prompt button in header
  $s('quickLoadBtn')?.addEventListener('click', () => $s('quickLoadInput')?.click());
  readTextFile('quickLoadInput', (txt, name) => autoLoadJsonText(txt, name));

  // Weapon attach controls (weaponR / shieldL)
  const attachWeaponJsonObj = (obj: Record<string, unknown>) => {
    const slotSel = $s('wpnSlotSel') as HTMLSelectElement | null;
    const slot = (slotSel?.value === 'shieldL' ? 'shieldL' : 'weaponR') as 'weaponR' | 'shieldL';
    const isV4 = obj.format === 'forge-mesh-v4' || Array.isArray(obj.primitives) || (Array.isArray(obj.parts) && !obj.palette);
    const combatSlot = String(obj.weaponCombatSlot || '').toLowerCase();
    const label = String(obj.id || obj.name || '');
    const isRanged = combatSlot === 'ranged' || combatSlot === 'heavy' || /rifle|sniper|gun|pistol|carbine|blaster|laser|bow|crossbow|cannon|rpg|shotgun|smg/i.test(label);
    const style: 'melee' | 'ranged' = isRanged ? 'ranged' : 'melee';
    attachedWeapons[slot] = { src: obj, isV4, style, dx: 0, dy: 0, dz: isRanged ? 1 : 2, rotXDeg: 0, scale: 1 };
    rebuildWithWeapons();
    status(`✓ Senjata terpasang di ${slot} (${String(obj.name || obj.id || 'asset')}) · gaya: ${style}.`);
  };
  const loadWeaponJsonText = (txt: string) => {
    try {
      const parsed = JSON.parse(txt) as Record<string, unknown>;
      if (Array.isArray(parsed?.assetsV4)) {
        const w = (parsed.assetsV4 as Array<Record<string, unknown>>).find((a) => a.category === 'weapon') || (parsed.assetsV4[0] as Record<string, unknown>);
        if (w) attachWeaponJsonObj(w);
      } else {
        attachWeaponJsonObj(parsed);
      }
    } catch (err) {
      status('Error JSON senjata: ' + (err instanceof Error ? err.message : String(err)), true);
    }
  };
  $s('wpnPasteBtn')?.addEventListener('click', async () => {
    try {
      const txt = await navigator.clipboard.readText();
      if (!txt?.trim()) {
        status('Clipboard kosong.', true);
        return;
      }
      loadWeaponJsonText(txt);
    } catch {
      status('Izin clipboard ditolak — gunakan tombol File… untuk memilih JSON senjata.', true);
    }
  });
  $s('wpnFileBtn')?.addEventListener('click', () => $s('wpnFile')?.click());
  readTextFile('wpnFile', (txt) => loadWeaponJsonText(txt));
  $s('wpnProjSel')?.addEventListener('change', () => {
    const sel = $s('wpnProjSel') as HTMLSelectElement;
    const idx = parseInt(sel.value, 10);
    if (!Number.isNaN(idx) && projectAssetsV4[idx]) {
      attachWeaponJsonObj(projectAssetsV4[idx]);
    }
  });
  $s('wpnSlotSel')?.addEventListener('change', () => updateWeaponAttachUI());
  $s('wpnStyleSel')?.addEventListener('change', () => {
    const slot = (($s('wpnSlotSel') as HTMLSelectElement | null)?.value === 'shieldL' ? 'shieldL' : 'weaponR') as 'weaponR' | 'shieldL';
    const entry = attachedWeapons[slot];
    if (!entry) return;
    entry.style = ($s('wpnStyleSel') as HTMLSelectElement).value === 'ranged' ? 'ranged' : 'melee';
    rebuildWithWeapons();
  });
  $s('wpnClearBtn')?.addEventListener('click', () => {
    const slot = (($s('wpnSlotSel') as HTMLSelectElement | null)?.value === 'shieldL' ? 'shieldL' : 'weaponR') as 'weaponR' | 'shieldL';
    delete attachedWeapons[slot];
    rebuildWithWeapons();
    status(`Senjata dilepas dari ${slot}.`);
  });
  let wpnTimer: number | undefined;
  const onWpnSlider = () => {
    const slot = (($s('wpnSlotSel') as HTMLSelectElement | null)?.value === 'shieldL' ? 'shieldL' : 'weaponR') as 'weaponR' | 'shieldL';
    const entry = attachedWeapons[slot];
    if (!entry) return;
    entry.dx = parseInt(($s('wpnOx') as HTMLInputElement).value, 10) || 0;
    entry.dy = parseInt(($s('wpnOy') as HTMLInputElement).value, 10) || 0;
    entry.dz = parseInt(($s('wpnOz') as HTMLInputElement).value, 10) || 0;
    entry.rotXDeg = parseInt(($s('wpnRx') as HTMLInputElement).value, 10) || 0;
    entry.scale = parseFloat(($s('wpnScale') as HTMLInputElement).value) || 1;
    $s('wpnOxv')!.textContent = String(entry.dx);
    $s('wpnOyv')!.textContent = String(entry.dy);
    $s('wpnOzv')!.textContent = String(entry.dz);
    $s('wpnRxv')!.textContent = `${entry.rotXDeg}°`;
    $s('wpnScalev')!.textContent = `${entry.scale.toFixed(1)}×`;
    window.clearTimeout(wpnTimer);
    wpnTimer = window.setTimeout(() => rebuildWithWeapons(), 120);
  };
  for (const id of ['wpnOx', 'wpnOy', 'wpnOz', 'wpnRx', 'wpnScale']) {
    $s(id)?.addEventListener('input', onWpnSlider);
  }
  $s('copyV4PromptBtn')?.addEventListener('click', async () => {
    const prompt = window.V4_SYSTEM_PROMPT || '';
    if (!prompt) {
      status('V4 System Prompt belum tersedia di build ini.', true);
      return;
    }
    const ok = await copyTextToClipboard(prompt);
    const btn = $s('copyV4PromptBtn');
    if (ok && btn) {
      const old = btn.textContent;
      btn.textContent = '✓ Tersalin!';
      window.setTimeout(() => { btn.textContent = old; }, 1400);
    }
    status(ok ? '✓ V4 System Prompt tersalin ke clipboard.' : 'Gagal menyalin prompt ke clipboard.', !ok);
  });

  // Global paste (Ctrl+V): jika id diawali "wpn_" / category "weapon" & karakter punya lengan -> langsung pasang senjata
  window.addEventListener('paste', (ev) => {
    const target = ev.target as HTMLElement | null;
    if (target && (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement || target.isContentEditable)) {
      return;
    }
    const txt = ev.clipboardData?.getData('text/plain');
    if (!txt || !txt.trim()) return;
    const trimmed = txt.trim();
    if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return;
    ev.preventDefault();
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      const id = String(parsed?.id || '').toLowerCase();
      const isWeapon = id.startsWith('wpn_') || parsed?.category === 'weapon';
      const charHasArms = !!(baseVoxelAsset?.parts?.armR || baseVoxelAsset?.parts?.armL || window.ASSET?.parts?.armR || window.ASSET?.parts?.armL);
      if (isWeapon && charHasArms) {
        attachWeaponJsonObj(parsed);
        return;
      }
    } catch { /* biarkan autoLoadJsonText menampilkan pesan error JSON */ }
    autoLoadJsonText(txt, 'Ctrl+V');
  });

  // Slider labels
  const bindLabel = (id: string, labelId: string, fmtFn: (v: number) => string) => {
    const el = $s(id) as HTMLInputElement | null;
    const lbl = $s(labelId);
    if (!el || !lbl) return;
    const upd = () => (lbl.textContent = fmtFn(parseFloat(el.value)));
    el.addEventListener('input', upd);
    upd();
  };
  bindLabel('marsH', 'marsHv', (v) => `${v.toFixed(1)} cm`);
  bindLabel('marsOffset', 'marsOffsetv', (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)} cm`);
  bindLabel('marsOpacity', 'marsOpacityv', (v) => (v >= 0.995 ? 'Auto' : v.toFixed(2)));
  bindLabel('imgH', 'imgHv', (v) => String(v));
  bindLabel('imgD', 'imgDv', (v) => String(v));

  // Export buttons
  const currentVoxelJson = (): VoxelAssetOut | null => {
    const a = window.ASSET as unknown as VoxelAssetOut | undefined;
    return a && a.parts && a.palette ? a : null;
  };
  const currentV4Json = (): Record<string, unknown> | null => {
    if (!currentV4Source) return null;
    // Sertakan senjata yang menempel agar hasil salinan V4 sama dengan preview.
    const merged = buildMergedV4Source(currentV4Source) ?? currentV4Source;
    // Sematkan konvensi Cermin X agar paste di game menghasilkan orientasi
    // (tangan pedang/tameng) yang persis sama dengan preview standalone ini.
    const mirrorChk = document.getElementById('marsMirror') as HTMLInputElement | null;
    return { ...merged, mirrorX: mirrorChk ? mirrorChk.checked !== false : resolveV4MirrorX(currentV4Source) };
  };
  $s('copyJsonBtn')?.addEventListener('click', async () => {
    const a = currentVoxelJson();
    if (!a) return status('Tidak ada aset untuk disalin.', true);
    const ok = await copyTextToClipboard(JSON.stringify(a, null, 2));
    status(ok ? '✓ Voxel JSON tersalin — paste di halaman Tema & Benteng.' : 'Clipboard gagal — gunakan Unduh Voxel.', !ok);
  });
  $s('copyV4JsonBtn')?.addEventListener('click', async () => {
    const src = currentV4Json();
    if (!src) return status('Tidak ada sumber mesh V4 untuk disalin (aset ini hanya voxel/gambar).', true);
    // Clone agar salinan bersih dari properti internal non-enumerable.
    const clean = JSON.parse(JSON.stringify(src)) as Record<string, unknown>;
    const ok = await copyTextToClipboard(JSON.stringify(clean, null, 2));
    status(
      ok
        ? '✓ V4 JSON tersalin (sumber sudah diedit: grounded/expanded + customAnimations & mapping attack).'
        : 'Clipboard gagal — salin manual dari panel sumber.',
      !ok
    );
  });
  $s('dlJsonBtn')?.addEventListener('click', () => {
    const a = currentVoxelJson();
    if (!a) return;
    downloadJsonText(a, `${(a.id || 'voxel_asset').toString().replace(/[^a-z0-9_-]+/gi, '_')}.voxel.json`);
  });
  $s('dlThemeBtn')?.addEventListener('click', () => {
    const a = currentVoxelJson();
    if (!a) return;
    const wrapper = themeWrapperFromAsset(a, a.id || 'generated_theme', a.name || 'Generated Theme');
    downloadJsonText(wrapper, `${(a.id || 'generated_theme').toString().replace(/[^a-z0-9_-]+/gi, '_')}.theme.json`);
  });
}

function startPlayback() {
  state.playing = true;
  $('playBtn').textContent = '⏸ Pause';
  state.lastRafTs = performance.now();

  const tick = (now: number) => {
    if (!state.playing) return;
    const dt = Math.min(0.1, (now - state.lastRafTs) / 1000);
    state.lastRafTs = now;
    const dur = getAnimDuration();
    state.animTime = (state.animTime + dt) % dur;

    // Left: smooth continuous V4 animation
    drawV4View(state.animTime);

    // Right: synchronized baked frame (0..FRAME_COUNT-1)
    const nextFrame = Math.floor((state.animTime / dur) * FRAME_COUNT) % FRAME_COUNT;
    if (nextFrame !== state.frame) {
      state.frame = nextFrame;
      ($('frameRange') as HTMLInputElement).value = String(nextFrame);
      updateFrameLabel();
      const fKey = `${state.activeAnim}|${state.dirId}|${nextFrame}`;
      const cached = bakeCache.get(fKey);
      if (cached) {
        lastBaked = cached;
        drawView();
        updateVoxelMeta(cached);
      } else {
        void runBake(false);
      }
    }
    state.rafId = requestAnimationFrame(tick);
  };
  state.rafId = requestAnimationFrame(tick);
}

function stopPlayback() {
  state.playing = false;
  $('playBtn').textContent = '▶ Play';
  cancelAnimationFrame(state.rafId);
  window.clearInterval(state.playTimer);
}

async function init() {
  try {
    pt = new WebGLVoxelPathTracer();
  } catch (e) {
    console.warn('WebGL2 unavailable, falling back to Canvas 2D', e);
    ($('rendererSel') as HTMLSelectElement).value = 'canvas2d';
  }

  const v4Canvas = document.getElementById('v4Canvas') as HTMLCanvasElement | null;
  if (v4Canvas) {
    try {
      v4Renderer = new V4MeshRenderer(v4Canvas);
    } catch (e) {
      console.warn('V4 WebGL2 renderer unavailable', e);
    }
  }

  const params = new URLSearchParams(window.location.search);
  let bridgeSettings: Partial<BakeSettings> | undefined;
  if (params.get('loaded') === '1') {
    const bridged = await loadActiveAssetBridge();
    if (bridged?.asset?.parts && bridged.asset.palette) {
      window.ASSET = bridged.asset;
      bridgeSettings = bridged.settings;
      if (typeof bridged.dirId === 'number') state.dirId = bridged.dirId;
      if (typeof bridged.activeAnim === 'string') state.activeAnim = bridged.activeAnim;
      if (bridged.bg) state.bg = bridged.bg;
    }
  }

  // Single Direction Buttons (controls BOTH V4 and Battle2 Voxel)
  const dirRow = $('dirRow');
  for (const a of VOXEL_8_ANGLES) {
    const b = document.createElement('button');
    b.textContent = a.label;
    b.className = 'dirBtn' + (a.id === state.dirId ? ' active' : '');
    b.addEventListener('click', () => {
      state.dirId = a.id;
      dirRow.querySelectorAll('.dirBtn').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      drawV4View();
      void runBake(false);
    });
    dirRow.appendChild(b);
  }

  const savedBg = restoreUiState();
  if (savedBg) state.bg = savedBg;
  document.querySelectorAll('[data-bg]').forEach((x) => {
    x.classList.toggle('on', x.getAttribute('data-bg') === state.bg);
  });

  // Restore last asset (+ attached weapons) or auto-load embedded forge3D sample (forgev4.json)
  if (!window.ASSET) {
    const last = loadLastAsset();
    if (last?.v4Source) {
      attachedWeapons = last.attachedWeapons || {};
      convertNewV4Source(last.v4Source);
    } else if (last?.asset) {
      attachedWeapons = last.attachedWeapons || {};
      baseVoxelAsset = JSON.parse(JSON.stringify(last.asset)) as VoxelAsset;
      window.ASSET = last.asset;
      currentV4Source = last.v4Source ? groundV4Source(last.v4Source) : null;
      if (Object.keys(attachedWeapons).length > 0) {
        rebuildWithWeapons();
      }
    } else if (window.DEFAULT_V4_ASSET) {
      convertNewV4Source(window.DEFAULT_V4_ASSET);
    }
  }

  const asset = window.ASSET;
  const bs = asset?.bakeSettings || {};
  const merged = { ...bs, ...bridgeSettings };
  const hasSaved = (id: string) => !bridgeSettings && !!lastSavedUi && (id in lastSavedUi);
  if (!hasSaved('sunI')) ($('sunI') as HTMLInputElement).value = String(merged.sunIntensity ?? 1.35);
  if (!hasSaved('ambI')) ($('ambI') as HTMLInputElement).value = String(merged.ambientIntensity ?? 0.95);
  if (!hasSaved('gam')) ($('gam') as HTMLInputElement).value = String(merged.gamma ?? 1.15);
  if (!hasSaved('azi')) ($('azi') as HTMLInputElement).value = String(merged.sunAzimuth ?? 180);
  if (!hasSaved('ele')) ($('ele') as HTMLInputElement).value = String(merged.sunElevation ?? 30);
  if (!hasSaved('sharp')) ($('sharp') as HTMLInputElement).checked = merged.sharpen !== false;

  bindSlider('sunI', 'sunIv', (v) => v.toFixed(2) + '×', () => { drawV4View(); scheduleBake(); });
  bindSlider('ambI', 'ambIv', (v) => v.toFixed(2) + '×', () => { drawV4View(); scheduleBake(); });
  bindSlider('aoR', 'aoRv', (v) => String(v));
  bindSlider('giBounces', 'giBouncesv', (v) => String(v));
  bindSlider('giStr', 'giStrv', (v) => Math.round(v * 100) + '%');
  bindSlider('specStr', 'specStrv', (v) => Math.round(v * 100) + '%');
  bindSlider('sunSoft', 'sunSoftv', (v) => (v * 100).toFixed(1) + '°');
  bindSlider('gam', 'gamv', (v) => v.toFixed(2), () => {
    if (state.bakeSource === 'v4') scheduleBake();
    else runPostOnly();
  });
  bindSlider('azi', 'aziv', (v) => v.toFixed(0) + '°', () => { drawV4View(); scheduleBake(); });
  bindSlider('ele', 'elev', (v) => v.toFixed(0) + '°', () => { drawV4View(); scheduleBake(); });
  bindSlider('maxD', 'maxDv', (v) => v.toFixed(1));

  document.getElementById('voxelScaleSel')?.addEventListener('change', () => void runBake(true));
  $('ss').addEventListener('change', () => void runBake(true));
  $('aaFilter').addEventListener('change', runPostOnly);
  $('toneMapSel').addEventListener('change', () => {
    if (state.bakeSource === 'v4') void runBake(true);
    else runPostOnly();
  });
  $('sharp').addEventListener('change', runPostOnly);
  $('rendererSel').addEventListener('change', () => void runBake(true));
  $('viewMode').addEventListener('change', () => {
    state.viewMode = ($('viewMode') as HTMLSelectElement).value as ViewMode;
    drawView();
  });
  $('softSh').addEventListener('change', () => void runBake(true));
  $('cacheAO').addEventListener('change', () => void runBake(true));
  $('denoiseChk').addEventListener('change', () => void runBake(true));
  $('emissiveChk').addEventListener('change', () => void runBake(true));
  document.querySelectorAll('input[name="aoMode"]').forEach((r) => r.addEventListener('change', () => void runBake(true)));
  document.querySelectorAll('input[name="shMode"]').forEach((r) => r.addEventListener('change', () => void runBake(true)));

  // Bake source toggle: Voxel (PT) vs V4 Langsung (SSAA)
  document.querySelectorAll('#bakeSourceRow button').forEach((b) => {
    b.addEventListener('click', () => {
      const mode = b.getAttribute('data-bakesrc') === 'v4' ? 'v4' : 'voxel';
      if (mode === 'v4' && !v4Renderer?.isReady) {
        $('status').textContent = 'Sumber aktif tidak memiliki mesh V4 untuk dibake langsung.';
        return;
      }
      state.bakeSource = mode;
      document.querySelectorAll('#bakeSourceRow button').forEach((x) => x.classList.toggle('on', x === b));
      invalidateBakeCache();
      void runBake(true);
    });
  });

  // Ruin / Destroyed mode toggle (works for BOTH V4 & Voxel!)
  document.querySelectorAll('#ruinModeRow button').forEach((b) => {
    b.addEventListener('click', () => {
      state.ruinMode = b.getAttribute('data-ruin') === '1';
      document.querySelectorAll('#ruinModeRow button').forEach((x) => x.classList.toggle('on', x === b));
      applyRuinState();
    });
  });
  let ruinTimer: number | undefined;
  const onRuinSlider = () => {
    const h = parseFloat((document.getElementById('ruinHeight') as HTMLInputElement).value) || 0.34;
    const sp = parseFloat((document.getElementById('ruinSpread') as HTMLInputElement).value) || 0.16;
    const sc = parseFloat((document.getElementById('ruinScorch') as HTMLInputElement).value) || 0.35;
    document.getElementById('ruinHeightv')!.textContent = `${Math.round(h * 100)}%`;
    document.getElementById('ruinSpreadv')!.textContent = `${Math.round(sp * 100)}%`;
    document.getElementById('ruinScorchv')!.textContent = `${Math.round(sc * 100)}%`;
    if (!state.ruinMode) return;
    window.clearTimeout(ruinTimer);
    ruinTimer = window.setTimeout(() => applyRuinState(), 110);
  };
  for (const id of ['ruinHeight', 'ruinSpread', 'ruinScorch']) {
    document.getElementById(id)?.addEventListener('input', onRuinSlider);
  }

  // Download active baked 1× sprite PNG
  document.getElementById('dlSpritePngBtn')?.addEventListener('click', () => {
    if (!lastBaked) {
      $('status').textContent = 'Belum ada sprite yang dibake.';
      return;
    }
    const ang = VOXEL_8_ANGLES.find((a) => a.id === state.dirId)?.label || 'SE';
    const baseId = (window.ASSET?.id || 'sprite').toString().replace(/[^a-z0-9_-]+/gi, '_');
    lastBaked.canvas1x.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${baseId}_${state.bakeSource}_${ang}_${state.activeAnim}_f${state.frame + 1}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
  });

  // Benchmark full 8 dirs × all anims × FRAME_COUNT frames for exact real wall-clock timing
  document.getElementById('benchFullBtn')?.addEventListener('click', async () => {
    const btn = document.getElementById('benchFullBtn') as HTMLButtonElement | null;
    if (!window.ASSET) {
      $('status').textContent = 'Belum ada aset dimuat.';
      return;
    }
    const bs = readSettings();
    const animObj = (window.ASSET.animations || {}) as Record<string, { duration?: number }>;
    const animNames = Object.keys(animObj);
    if (!animNames.length) animNames.push('rest');
    const isV4 = state.bakeSource === 'v4' && !!v4Renderer?.isReady;
    const totalFrames = VOXEL_8_ANGLES.length * animNames.length * FRAME_COUNT;
    const modeLabel = isV4
      ? (bs.aoMode === 'ray' ? `V4 PT (SPP=${bs.aoRays}, B=${bs.giBounces}, ${bs.maxSupersample}×)` : `V4 ShadowMap (${bs.maxSupersample}×)`)
      : `Voxel (${bs.aoMode === 'ray' ? `PT SPP=${bs.aoRays}, B=${bs.giBounces}` : 'Analitik'}, ${bs.maxSupersample}×)`;

    if (btn) btn.disabled = true;
    $('status').textContent = `Benchmark ${modeLabel}: 0/${totalFrames} frame…`;
    await new Promise<void>((r) => setTimeout(r, 0));

    const tStart = performance.now();
    let done = 0;
    let lastYield = tStart;
    const voxelCm = parseFloat((document.getElementById('marsH') as HTMLInputElement | null)?.value || '10') || 10;
    const mirrorX = (document.getElementById('marsMirror') as HTMLInputElement | null)?.checked !== false;

    try {
      for (const ang of VOXEL_8_ANGLES) {
        for (const animName of animNames) {
          const dur = animObj[animName]?.duration ?? 1.0;
          for (let f = 0; f < FRAME_COUNT; f++) {
            const tSec = (f / FRAME_COUNT) * dur;
            if (isV4 && v4Renderer) {
              v4Renderer.bakeSprite(ang.yawDeg, animName, tSec, {
                voxelCm,
                voxelScale: bs.voxelScale,
                ss: bs.maxSupersample,
                aaFilter: bs.aaFilter,
                sharpen: bs.sharpen,
                gamma: bs.gamma,
                toneMap: bs.toneMap,
                sunAzimuth: bs.sunAzimuth,
                sunElevation: bs.sunElevation,
                sunIntensity: bs.sunIntensity,
                ambientIntensity: bs.ambientIntensity,
                mirrorX,
                softShadows: bs.softShadows,
                sunSoftness: bs.sunSoftness,
                spp: bs.aoRays,
                bounces: bs.giBounces,
                giStrength: bs.giStrength,
                denoise: bs.denoise,
                usePT: bs.aoMode === 'ray',
                keepCanvasSize: true,
              });
            } else {
              if (!pt || pt.contextLost) throw new Error('Voxel PT renderer tidak tersedia.');
              const cvEl = document.getElementById('view') as HTMLCanvasElement | null;
              await pt.bake(window.ASSET, {
                yawDeg: ang.yawDeg,
                animName,
                frame: f,
                viewW: cvEl?.width || 320,
                viewH: cvEl?.height || 320,
                settings: bs,
              });
            }
            done++;
            const now = performance.now();
            if (now - lastYield >= 24) {
              lastYield = now;
              $('status').textContent = `Benchmark ${modeLabel}: ${done}/${totalFrames} frame (${(now - tStart).toFixed(0)} ms)…`;
              await new Promise<void>((r) => setTimeout(r, 0));
            }
          }
        }
      }
      const totalMs = performance.now() - tStart;
      const perFrame = totalMs / Math.max(1, done);
      $('status').textContent =
        `✓ Benchmark ${modeLabel}: ${done} frame (${VOXEL_8_ANGLES.length}×${animNames.length}×${FRAME_COUNT}) = ${totalMs.toFixed(0)} ms (${(totalMs / 1000).toFixed(2)} s) · ${perFrame.toFixed(1)} ms/frame · est. 1200 frame atlas ≈ ${((perFrame * 1200) / 1000).toFixed(1)} s`;
    } catch (err) {
      $('status').textContent = 'Benchmark gagal: ' + (err instanceof Error ? err.message : String(err));
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  document.querySelectorAll('#presetRow button').forEach((b) => {
    b.addEventListener('click', () => applyPreset(b.getAttribute('data-preset') as 'fast' | 'std' | 'best'));
  });

  document.querySelectorAll('#panelTabs button').forEach((b) => {
    b.addEventListener('click', () => {
      const target = b.getAttribute('data-ptab');
      document.querySelectorAll('#panelTabs button').forEach((x) => x.classList.toggle('on', x === b));
      document.querySelectorAll('.panel-pane').forEach((p) => p.classList.toggle('active', p.getAttribute('data-pane') === target));
    });
  });

  // Zoom & Pan (terpisah per masing-masing canvas preview)
  const clampZoom = (z: number) => Math.max(0.4, Math.min(4, Math.round(z * 100) / 100));
  const syncZoomSlider = (z: number) => {
    ($('zoomRange') as HTMLInputElement).value = String(Math.round(z * 100));
    $('zoomLabel').textContent = Math.round(z * 100) + '%';
  };
  const setZoomBoth = (z: number) => {
    const cz = clampZoom(z);
    state.v4Cam.zoom = cz;
    state.voxCam.zoom = cz;
    syncZoomSlider(cz);
    drawV4View();
    drawView();
  };
  const resetAllCams = () => {
    state.v4Cam.panX = 0; state.v4Cam.panY = 0; state.v4Cam.zoom = 1;
    state.voxCam.panX = 0; state.voxCam.panY = 0; state.voxCam.zoom = 1;
    syncZoomSlider(1);
    drawV4View();
    drawView();
  };

  $('zoomRange').addEventListener('input', () => setZoomBoth(parseFloat(($('zoomRange') as HTMLInputElement).value) / 100));
  $('resetPanBtn').addEventListener('click', resetAllCams);

  const wireCanvasCamera = (id: string, cam: { zoom: number; panX: number; panY: number }, redraw: () => void) => {
    const el = document.getElementById(id) as HTMLCanvasElement | null;
    if (!el) return;
    let dragging = false, sx = 0, sy = 0, ox = 0, oy = 0;
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      cam.zoom = clampZoom(cam.zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12));
      syncZoomSlider(cam.zoom);
      redraw();
    }, { passive: false });
    el.addEventListener('mousedown', (e) => {
      dragging = true; sx = e.clientX; sy = e.clientY; ox = cam.panX; oy = cam.panY;
      el.classList.add('panning');
    });
    window.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      cam.panX = ox + (e.clientX - sx);
      cam.panY = oy + (e.clientY - sy);
      redraw();
    });
    window.addEventListener('mouseup', () => {
      if (!dragging) return;
      dragging = false;
      el.classList.remove('panning');
    });
    el.addEventListener('dblclick', () => {
      cam.panX = 0; cam.panY = 0; cam.zoom = 1;
      syncZoomSlider(1);
      redraw();
    });
  };
  wireCanvasCamera('v4Canvas', state.v4Cam, () => drawV4View());
  wireCanvasCamera('view', state.voxCam, () => drawView());

  // BG
  document.querySelectorAll('[data-bg]').forEach((b) => {
    b.addEventListener('click', () => {
      state.bg = (b.getAttribute('data-bg') || 'light') as BgMode;
      document.querySelectorAll('[data-bg]').forEach((x) => x.classList.toggle('on', x === b));
      drawV4View();
      drawView();
    });
  });

  // Single Animation Selector & Play / Frame controls (BOTH views)
  document.getElementById('clipSel')?.addEventListener('change', (e) => {
    state.activeAnim = (e.target as HTMLSelectElement).value;
    state.frame = 0;
    state.animTime = 0;
    ($('frameRange') as HTMLInputElement).value = '0';
    drawV4View(0);
    void runBake(false);
  });

  $('playBtn').addEventListener('click', () => {
    if (state.playing) stopPlayback();
    else startPlayback();
  });

  $('frameRange').addEventListener('input', () => {
    stopPlayback();
    state.frame = parseInt(($('frameRange') as HTMLInputElement).value, 10);
    state.animTime = (state.frame / FRAME_COUNT) * getAnimDuration();
    drawV4View(state.animTime);
    void runBake(false);
  });

  document.getElementById('bakeClipBtn')?.addEventListener('click', () => void bakeCurrentClipFrames());

  // Wire source pane (once!) + UI persistence
  wireSourcePane();
  attachUiPersistence();

  // Keyboard shortcuts 1-8 & R & Space
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
    if (e.key >= '1' && e.key <= '8') {
      const idx = Number(e.key) - 1;
      state.dirId = idx;
      dirRow.querySelectorAll('.dirBtn').forEach((x, i) => x.classList.toggle('active', i === idx));
      drawV4View();
      void runBake(false);
    } else if (e.key === 'r' || e.key === 'R') {
      resetAllCams();
    } else if (e.key === ' ') {
      e.preventDefault();
      if (state.playing) stopPlayback();
      else startPlayback();
    }
  });

  // Initial render
  if (window.ASSET && !baseVoxelAsset) {
    baseVoxelAsset = JSON.parse(JSON.stringify(window.ASSET)) as VoxelAsset;
  }
  refreshAssetControls();
  updateWeaponAttachUI();
  drawV4View();
  if (window.ASSET) {
    void runBake(false);
  } else {
    $('status').textContent = 'Belum ada aset — klik "Muat JSON forge3D…" atau paste JSON (Ctrl+V).';
  }
}

if (typeof document !== 'undefined' && document.getElementById('view')) {
  void init();
}

if (typeof window !== 'undefined') {
  window.__testrender = {
    VOXEL_8_ANGLES,
    readSettings,
    runBake,
    runPostOnly,
    bakeCanvas2DFallback,
    loadAssetObject,
    counters: () => ({ bake: bakeCount, post: postCount }),
    state: () => ({ ...state, lastBaked, hasV4: !!v4Renderer?.isReady, cachedFrames: bakeCache.size }),
  };
}
