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
import { trimAndPackSpriteSheet } from './spritePacker';

declare global {
  interface Window {
    ASSET: VoxelAsset;
    __testrender: Record<string, unknown>;
  }
}

const $ = (id: string) => document.getElementById(id)!;

interface BakedSheetFrame {
  animName: string;
  dirId: number;
  dirLabel: string;
  frame: number;
  canvas: HTMLCanvasElement;
  w: number;
  h: number;
  anchorX: number;
  anchorY: number;
}

const state = {
  dirId: 0,
  frame: 0,
  activeAnim: 'idle',
  zoom: 1,
  panX: 0,
  panY: 0,
  bg: 'light' as BgMode,
  viewMode: 'resolved' as ViewMode,
  playing: false,
  playTimer: 0 as number | undefined,
  previewAnim: 'idle',
  previewDirId: 0,
  syncPreviewDir: true,
  previewPlaying: true,
  previewFrameIdx: 0,
  previewZoomMode: 'fit' as 'fit' | '1x',
  previewTimer: 0 as number | undefined,
};

let pt: WebGLVoxelPathTracer | null = null;
let lastBaked: BakedWebGLOutput | null = null;
let bakedSheetFrames: BakedSheetFrame[] = [];
let sheetBaking = false;
let lastPingIdx = 0;
let bakeSeq = 0;
let bakeTimer = 0;
let bakeCount = 0;
let postCount = 0;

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
  const bakeAnims = animNames.length > 0 ? animNames : hasBlink ? ['idle'] : ['static'];
  const currentAnim = animNames.includes(state.activeAnim) ? state.activeAnim : animNames[0] || 'idle';
  return { c, animNames, hasAnimations, bakeAnims, currentAnim };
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

function drawView() {
  const cv = $('view') as HTMLCanvasElement;
  const ctx = cv.getContext('2d')!;
  const W = cv.width, H = cv.height;

  if (state.bg === 'light') {
    ctx.fillStyle = '#EFE6D4';
    ctx.fillRect(0, 0, W, H);
  } else if (state.bg === 'dark') {
    ctx.fillStyle = '#1d1711';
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
  const dw = lastBaked.w1x * state.zoom;
  const dh = lastBaked.h1x * state.zoom;
  const dx = (W - dw) / 2 + state.panX;
  const dy = (H - dh) / 2 + state.panY;

  ctx.save();
  ctx.imageSmoothingEnabled = state.viewMode === 'supersampled' ? state.zoom < 2.5 : state.zoom < 1.5;
  ctx.drawImage(src, dx, dy, dw, dh);
  ctx.restore();
}

function getPreviewClipFrames(): BakedSheetFrame[] {
  const dir = state.syncPreviewDir ? state.dirId : state.previewDirId;
  return bakedSheetFrames
    .filter((f) => f.animName === state.previewAnim && f.dirId === dir)
    .sort((a, b) => a.frame - b.frame);
}

function drawPreviewCanvas() {
  const cv = document.getElementById('prevCanvas') as HTMLCanvasElement | null;
  if (!cv) return;
  const ctx = cv.getContext('2d');
  if (!ctx) return;

  const W = cv.width, H = cv.height;
  if (state.bg === 'light') {
    ctx.fillStyle = '#EFE6D4';
    ctx.fillRect(0, 0, W, H);
  } else if (state.bg === 'dark') {
    ctx.fillStyle = '#181410';
    ctx.fillRect(0, 0, W, H);
  } else {
    ctx.clearRect(0, 0, W, H);
    const cs = 14;
    for (let y = 0; y < H / cs; y++) {
      for (let x = 0; x < W / cs; x++) {
        ctx.fillStyle = (x + y) % 2 ? '#2b2824' : '#201e1b';
        ctx.fillRect(x * cs, y * cs, cs, cs);
      }
    }
  }

  const clipFrames = getPreviewClipFrames();
  const activeFrame = clipFrames.length ? clipFrames[state.previewFrameIdx % clipFrames.length] : null;
  const src = activeFrame ? activeFrame.canvas : lastBaked?.canvas1x;
  const sw = activeFrame ? activeFrame.w : lastBaked?.w1x || 0;
  const sh = activeFrame ? activeFrame.h : lastBaked?.h1x || 0;
  if (!src || sw <= 0 || sh <= 0) return;

  const scale = state.previewZoomMode === 'fit' ? Math.min((W - 14) / sw, (H - 14) / sh) : 1;
  const dw = sw * scale;
  const dh = sh * scale;
  const dx = Math.round((W - dw) / 2);
  const dy = Math.round((H - dh) / 2);

  ctx.save();
  ctx.imageSmoothingEnabled = scale < 1;
  ctx.drawImage(src, dx, dy, dw, dh);
  ctx.restore();
}

function syncPreviewUI() {
  const dir = state.syncPreviewDir ? state.dirId : state.previewDirId;
  const dirLbl = VOXEL_8_ANGLES.find((a) => a.id === dir)?.label || 'S';
  const clipFrames = getPreviewClipFrames();
  const syncBtn = document.getElementById('prevSyncBtn');
  if (syncBtn) {
    syncBtn.classList.toggle('on', state.syncPreviewDir);
    syncBtn.textContent = state.syncPreviewDir ? `Sync: ${dirLbl}` : `Arah: ${dirLbl}`;
  }
  const metaEl = document.getElementById('prevMeta');
  if (metaEl && !sheetBaking) {
    metaEl.textContent = clipFrames.length > 0 ? `${clipFrames.length}f · ${dirLbl}` : 'Live 1f';
  }
  const frameLbl = document.getElementById('prevFrameLbl');
  if (frameLbl) {
    frameLbl.textContent =
      clipFrames.length > 0
        ? `F${(state.previewFrameIdx % clipFrames.length) + 1}/${clipFrames.length}`
        : 'Belum dibake';
  }
  const playBtn = document.getElementById('prevPlayBtn') as HTMLButtonElement | null;
  if (playBtn) {
    playBtn.disabled = clipFrames.length <= 1;
    playBtn.textContent = state.previewPlaying ? '⏸ Pause' : '▶ Play';
  }
  const dlBtn = document.getElementById('prevDownloadSheetBtn') as HTMLButtonElement | null;
  if (dlBtn) {
    dlBtn.disabled = bakedSheetFrames.length === 0 || sheetBaking;
    dlBtn.textContent =
      bakedSheetFrames.length > 0 ? `Unduh Sheet (${bakedSheetFrames.length})` : 'Unduh Sheet PNG';
  }
  const zoomBtn = document.getElementById('prevZoomModeBtn');
  if (zoomBtn) zoomBtn.textContent = state.previewZoomMode === 'fit' ? 'Fit' : '1:1';
  drawPreviewCanvas();
}

function restartPreviewTimer() {
  window.clearInterval(state.previewTimer);
  const clipFrames = getPreviewClipFrames();
  if (!state.previewPlaying || clipFrames.length <= 1) return;
  const dur = window.ASSET?.animations?.[state.previewAnim]?.duration || 1.1;
  const stepMs = Math.max(110, Math.min(450, Math.round((dur * 1000) / clipFrames.length)));
  state.previewTimer = window.setInterval(() => {
    const frames = getPreviewClipFrames();
    if (frames.length <= 1) return;
    state.previewFrameIdx = (state.previewFrameIdx + 1) % frames.length;
    syncPreviewUI();
  }, stepMs);
}

function refreshAssetControls() {
  const asset = window.ASSET;
  if (!asset) return;
  const info = getAssetAnimInfo(asset);
  state.activeAnim = info.currentAnim;
  if (!info.bakeAnims.includes(state.previewAnim)) {
    state.previewAnim = info.bakeAnims[0] || 'static';
  }

  const titleEl = document.getElementById('assetTitle');
  if (titleEl) {
    titleEl.innerHTML = `testrender — ${asset.name || 'Voxel Asset'} <span style="color:var(--dim); font-weight:400;">(GPU Path Tracer · Romance 3 Kingdom)</span>`;
  }

  const clipSel = document.getElementById('clipSel') as HTMLSelectElement | null;
  if (clipSel) {
    clipSel.innerHTML = '';
    for (const a of info.animNames) {
      const opt = document.createElement('option');
      opt.value = a;
      opt.textContent = a;
      clipSel.appendChild(opt);
    }
    clipSel.value = state.activeAnim;
    clipSel.style.display = info.animNames.length > 1 ? '' : 'none';
  }

  const prevAnimSel = document.getElementById('prevAnimSel') as HTMLSelectElement | null;
  if (prevAnimSel) {
    const uniqueAnims = Array.from(new Set(bakedSheetFrames.map((f) => f.animName)));
    const list = uniqueAnims.length > 0 ? uniqueAnims : info.bakeAnims;
    prevAnimSel.innerHTML = '';
    for (const a of list) {
      const opt = document.createElement('option');
      opt.value = a;
      opt.textContent = a === 'static' ? 'Statis' : `Anim: ${a}`;
      prevAnimSel.appendChild(opt);
    }
    prevAnimSel.value = list.includes(state.previewAnim) ? state.previewAnim : list[0];
    prevAnimSel.disabled = list.length <= 1;
  }

  const batchBtn = document.getElementById('export8DirBtn') as HTMLButtonElement | null;
  if (batchBtn && !sheetBaking) {
    batchBtn.textContent = info.hasAnimations
      ? `Bake 8 Arah + Anim (${info.bakeAnims.length * 8 * 4})`
      : 'Bake 8 Arah (8)';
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
  $('stSet').textContent = `${bs.renderer} · AO ${bs.aoMode} · ${bs.aaFilter} · ${ang.label} · F${state.frame + 1}/4`;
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

async function runBake() {
  const asset = window.ASSET;
  if (!asset) return;
  const seq = ++bakeSeq;
  bakeCount++;
  const bs = readSettings();
  const ang = VOXEL_8_ANGLES.find((a) => a.id === state.dirId)!;
  const cv = $('view') as HTMLCanvasElement;
  $('status').textContent = `Membake ${ang.label} · F${state.frame + 1}/4…`;

  try {
    const animInfo = getAssetAnimInfo(asset);
    let out: BakedWebGLOutput;
    if (bs.renderer === 'webgl2' && pt && !pt.contextLost) {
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
    lastBaked = out;
    drawView();
    syncPreviewUI();
    updateStats(out, bs);
    pushHistory(out, bs);
    $('status').textContent = `Selesai — ${out.stats.bakeMs.toFixed(1)} ms · ${fmt(out.stats.faces)} muka · ${ang.label} · F${state.frame + 1}/4`;
    const dur = asset.animations?.[animInfo.currentAnim]?.duration || 3.6;
    $('frameLabel').textContent = `Frame ${state.frame + 1}/4 · t=${((state.frame / 4) * dur).toFixed(2)}s`;
  } catch (err) {
    if ((err as Error)?.name !== 'AbortError') {
      $('status').textContent = 'Error: ' + (err instanceof Error ? err.message : String(err));
    }
  }
}

function runPostOnly() {
  const bs = readSettings();
  if (bs.renderer === 'webgl2' && pt && !pt.contextLost && lastBaked) {
    postCount++;
    lastBaked = pt.runPostOnly(bs, lastBaked, lastPingIdx);
    drawView();
    syncPreviewUI();
    updateStats(lastBaked, bs);
    $('status').textContent = `Post-process instan — ${lastBaked.stats.postMs.toFixed(1)} ms`;
  } else {
    runBake();
  }
}

function scheduleBake() {
  window.clearTimeout(bakeTimer);
  bakeTimer = window.setTimeout(runBake, 90);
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

function downloadCanvasPng(canvas: HTMLCanvasElement, filename: string) {
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, 'image/png');
}

function setPresetUI(key: string) {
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
  runBake();
}

async function init() {
  try {
    pt = new WebGLVoxelPathTracer();
  } catch (e) {
    console.warn('WebGL2 unavailable, falling back to Canvas 2D', e);
    ($('rendererSel') as HTMLSelectElement).value = 'canvas2d';
  }

  // If opened from the main VoxelBake Studio app ("Buka testrender.html"), load the active JSON + settings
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

  // Direction buttons
  const dirRow = $('dirRow');
  for (const a of VOXEL_8_ANGLES) {
    const b = document.createElement('button');
    b.textContent = a.label;
    b.className = 'dirBtn' + (a.id === state.dirId ? ' active' : '');
    b.addEventListener('click', () => {
      state.dirId = a.id;
      dirRow.querySelectorAll('.dirBtn').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      syncPreviewUI();
      restartPreviewTimer();
      runBake();
    });
    dirRow.appendChild(b);
  }

  // Sync BG active button if hydrated from bridge
  document.querySelectorAll('[data-bg]').forEach((x) => {
    x.classList.toggle('on', x.getAttribute('data-bg') === state.bg);
  });

  const asset = window.ASSET;
  const bs = asset?.bakeSettings || {};
  const merged = { ...bs, ...bridgeSettings };
  ($('sunI') as HTMLInputElement).value = String(merged.sunIntensity ?? 1.35);
  ($('ambI') as HTMLInputElement).value = String(merged.ambientIntensity ?? 0.95);
  ($('gam') as HTMLInputElement).value = String(merged.gamma ?? 1.15);
  ($('azi') as HTMLInputElement).value = String(merged.sunAzimuth ?? 180);
  ($('ele') as HTMLInputElement).value = String(merged.sunElevation ?? 30);
  ($('sharp') as HTMLInputElement).checked = merged.sharpen !== false;

  if (bridgeSettings) {
    if (bridgeSettings.aoRays !== undefined) ($('aoR') as HTMLInputElement).value = String(bridgeSettings.aoRays);
    if (bridgeSettings.giBounces !== undefined) ($('giBounces') as HTMLInputElement).value = String(bridgeSettings.giBounces);
    if (bridgeSettings.giStrength !== undefined) ($('giStr') as HTMLInputElement).value = String(bridgeSettings.giStrength);
    if (bridgeSettings.specularStrength !== undefined) ($('specStr') as HTMLInputElement).value = String(bridgeSettings.specularStrength);
    if (bridgeSettings.sunSoftness !== undefined) ($('sunSoft') as HTMLInputElement).value = String(bridgeSettings.sunSoftness);
    if (bridgeSettings.maxDomeDist !== undefined) ($('maxD') as HTMLInputElement).value = String(bridgeSettings.maxDomeDist);
    if (bridgeSettings.maxSupersample !== undefined) ($('ss') as HTMLSelectElement).value = String(bridgeSettings.maxSupersample);
    if (bridgeSettings.aaFilter !== undefined) ($('aaFilter') as HTMLSelectElement).value = bridgeSettings.aaFilter;
    if (bridgeSettings.toneMap !== undefined) ($('toneMapSel') as HTMLSelectElement).value = bridgeSettings.toneMap;
    if (bridgeSettings.renderer !== undefined && pt && !pt.contextLost) {
      ($('rendererSel') as HTMLSelectElement).value = bridgeSettings.renderer;
    }
    if (bridgeSettings.voxelScale !== undefined) {
      const vs = document.getElementById('voxelScaleSel') as HTMLSelectElement | null;
      if (vs) vs.value = String(bridgeSettings.voxelScale);
    }
    if (bridgeSettings.softShadows !== undefined) ($('softSh') as HTMLInputElement).checked = bridgeSettings.softShadows;
    if (bridgeSettings.shareSkyVis !== undefined) ($('cacheAO') as HTMLInputElement).checked = bridgeSettings.shareSkyVis;
    if (bridgeSettings.denoise !== undefined) ($('denoiseChk') as HTMLInputElement).checked = bridgeSettings.denoise;
    if (bridgeSettings.emissiveGI !== undefined) ($('emissiveChk') as HTMLInputElement).checked = bridgeSettings.emissiveGI;
    if (bridgeSettings.aoMode) {
      const aoEl = document.querySelector(`input[name="aoMode"][value="${bridgeSettings.aoMode}"]`) as HTMLInputElement | null;
      if (aoEl) aoEl.checked = true;
    }
    if (bridgeSettings.shadowMode) {
      const shEl = document.querySelector(`input[name="shMode"][value="${bridgeSettings.shadowMode}"]`) as HTMLInputElement | null;
      if (shEl) shEl.checked = true;
    }
  }

  bindSlider('sunI', 'sunIv', (v) => v.toFixed(2) + '×');
  bindSlider('ambI', 'ambIv', (v) => v.toFixed(2) + '×');
  bindSlider('aoR', 'aoRv', (v) => String(v));
  bindSlider('giBounces', 'giBouncesv', (v) => String(v));
  bindSlider('giStr', 'giStrv', (v) => Math.round(v * 100) + '%');
  bindSlider('specStr', 'specStrv', (v) => Math.round(v * 100) + '%');
  bindSlider('sunSoft', 'sunSoftv', (v) => (v * 100).toFixed(1) + '°');
  bindSlider('gam', 'gamv', (v) => v.toFixed(2), runPostOnly);
  bindSlider('azi', 'aziv', (v) => v.toFixed(0) + '°');
  bindSlider('ele', 'elev', (v) => v.toFixed(0) + '°');
  bindSlider('maxD', 'maxDv', (v) => v.toFixed(1));

  document.getElementById('voxelScaleSel')?.addEventListener('change', runBake);
  $('ss').addEventListener('change', runBake);
  $('aaFilter').addEventListener('change', runPostOnly);
  $('toneMapSel').addEventListener('change', runPostOnly);
  $('sharp').addEventListener('change', runPostOnly);
  $('rendererSel').addEventListener('change', runBake);
  $('viewMode').addEventListener('change', () => {
    state.viewMode = ($('viewMode') as HTMLSelectElement).value as ViewMode;
    drawView();
  });
  $('softSh').addEventListener('change', runBake);
  $('cacheAO').addEventListener('change', runBake);
  $('denoiseChk').addEventListener('change', runBake);
  $('emissiveChk').addEventListener('change', runBake);

  document.querySelectorAll('input[name="aoMode"]').forEach((r) => r.addEventListener('change', runBake));
  document.querySelectorAll('input[name="shMode"]').forEach((r) => r.addEventListener('change', runBake));

  document.querySelectorAll('#presetRow button').forEach((b) => {
    b.addEventListener('click', () => {
      const k = b.getAttribute('data-preset') as 'fast' | 'std' | 'best';
      applyPreset(k);
    });
  });

  document.querySelectorAll('#panelTabs button').forEach((b) => {
    b.addEventListener('click', () => {
      const target = b.getAttribute('data-ptab');
      document.querySelectorAll('#panelTabs button').forEach((x) => x.classList.toggle('on', x === b));
      document.querySelectorAll('.panel-pane').forEach((p) => {
        p.classList.toggle('active', p.getAttribute('data-pane') === target);
      });
    });
  });

  // Zoom & Pan
  const setZoom = (z: number) => {
    state.zoom = Math.max(0.25, Math.min(8, Math.round(z * 100) / 100));
    ($('zoomRange') as HTMLInputElement).value = String(Math.round(state.zoom * 100));
    $('zoomLabel').textContent = Math.round(state.zoom * 100) + '%';
    document.querySelectorAll('[data-zoom]').forEach((b) => {
      const attr = b.getAttribute('data-zoom');
      const match = attr !== 'fit' && Math.abs(state.zoom * 100 - Number(attr)) < 2;
      b.classList.toggle('on', match);
    });
    drawView();
  };

  $('zoomRange').addEventListener('input', () => {
    setZoom(parseFloat(($('zoomRange') as HTMLInputElement).value) / 100);
  });
  document.querySelectorAll('[data-zoom]').forEach((b) => {
    b.addEventListener('click', () => {
      const z = b.getAttribute('data-zoom');
      if (z === 'fit') {
        state.panX = 0;
        state.panY = 0;
        if (lastBaked) {
          const cvEl = $('view') as HTMLCanvasElement;
          setZoom(Math.min((cvEl.width - 24) / lastBaked.w1x, (cvEl.height - 24) / lastBaked.h1x));
        } else {
          setZoom(1);
        }
      } else {
        setZoom(parseFloat(z || '100') / 100);
      }
    });
  });

  $('resetPanBtn').addEventListener('click', () => {
    state.panX = 0;
    state.panY = 0;
    setZoom(1);
  });

  const cv = $('view') as HTMLCanvasElement;
  let dragging = false, sx = 0, sy = 0, ox = 0, oy = 0;
  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    setZoom(state.zoom * factor);
  }, { passive: false });
  cv.addEventListener('mousedown', (e) => {
    dragging = true;
    sx = e.clientX;
    sy = e.clientY;
    ox = state.panX;
    oy = state.panY;
    cv.classList.add('panning');
  });
  window.addEventListener('mousemove', (e) => {
    if (!dragging) return;
    state.panX = ox + (e.clientX - sx);
    state.panY = oy + (e.clientY - sy);
    drawView();
  });
  window.addEventListener('mouseup', () => {
    dragging = false;
    cv.classList.remove('panning');
  });
  cv.addEventListener('dblclick', () => {
    state.panX = 0;
    state.panY = 0;
    setZoom(1);
  });

  // BG
  document.querySelectorAll('[data-bg]').forEach((b) => {
    b.addEventListener('click', () => {
      state.bg = (b.getAttribute('data-bg') || 'light') as BgMode;
      document.querySelectorAll('[data-bg]').forEach((x) => x.classList.toggle('on', x === b));
      drawView();
      drawPreviewCanvas();
    });
  });

  // Clip selector & Play / Frame
  document.getElementById('clipSel')?.addEventListener('change', (e) => {
    state.activeAnim = (e.target as HTMLSelectElement).value;
    state.frame = 0;
    ($('frameRange') as HTMLInputElement).value = '0';
    runBake();
  });

  $('playBtn').addEventListener('click', () => {
    state.playing = !state.playing;
    $('playBtn').textContent = state.playing ? '⏸ Pause' : '▶ Play';
    if (state.playing) {
      state.playTimer = window.setInterval(() => {
        state.frame = (state.frame + 1) % 4;
        ($('frameRange') as HTMLInputElement).value = String(state.frame);
        runBake();
      }, 550);
    } else {
      window.clearInterval(state.playTimer);
    }
  });
  $('frameRange').addEventListener('input', () => {
    state.frame = parseInt(($('frameRange') as HTMLInputElement).value, 10);
    runBake();
  });

  // Side-by-side preview controls
  document.getElementById('prevAnimSel')?.addEventListener('change', (e) => {
    state.previewAnim = (e.target as HTMLSelectElement).value;
    state.previewFrameIdx = 0;
    syncPreviewUI();
    restartPreviewTimer();
  });
  document.getElementById('prevZoomModeBtn')?.addEventListener('click', () => {
    state.previewZoomMode = state.previewZoomMode === 'fit' ? '1x' : 'fit';
    syncPreviewUI();
  });
  document.getElementById('prevDirPrev')?.addEventListener('click', () => {
    if (state.syncPreviewDir) {
      state.syncPreviewDir = false;
      state.previewDirId = (state.dirId + 7) % 8;
    } else {
      state.previewDirId = (state.previewDirId + 7) % 8;
    }
    syncPreviewUI();
    restartPreviewTimer();
  });
  document.getElementById('prevDirNext')?.addEventListener('click', () => {
    if (state.syncPreviewDir) {
      state.syncPreviewDir = false;
      state.previewDirId = (state.dirId + 1) % 8;
    } else {
      state.previewDirId = (state.previewDirId + 1) % 8;
    }
    syncPreviewUI();
    restartPreviewTimer();
  });
  document.getElementById('prevSyncBtn')?.addEventListener('click', () => {
    state.syncPreviewDir = !state.syncPreviewDir;
    syncPreviewUI();
    restartPreviewTimer();
  });
  document.getElementById('prevPlayBtn')?.addEventListener('click', () => {
    state.previewPlaying = !state.previewPlaying;
    syncPreviewUI();
    restartPreviewTimer();
  });

  const downloadBakedSheet = () => {
    if (!bakedSheetFrames.length) return;
    const packed = trimAndPackSpriteSheet(
      bakedSheetFrames.map((f) => ({
        animName: f.animName,
        dirId: f.dirId,
        dirLabel: f.dirLabel,
        frame: f.frame,
        source: f.canvas,
        w: f.w,
        h: f.h,
        anchorX: f.anchorX,
        anchorY: f.anchorY,
      })),
      window.ASSET?.name || 'Voxel Asset',
      true
    );
    const slug = (window.ASSET?.id || 'voxel_asset').replace(/[^a-z0-9_-]+/gi, '_');
    downloadCanvasPng(packed.sheetCanvas, `${slug}_8dir_sheet.png`);
    const metaBlob = new Blob([JSON.stringify(packed.atlas, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(metaBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}_atlas.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    $('status').textContent = `Sheet & Atlas diunduh (${packed.sheetCanvas.width}×${packed.sheetCanvas.height} px · ${bakedSheetFrames.length} sprite auto-trim)`;
  };
  document.getElementById('prevDownloadSheetBtn')?.addEventListener('click', downloadBakedSheet);

  // Load JSON asset
  const loadJsonInput = document.getElementById('loadJsonInput') as HTMLInputElement | null;
  document.getElementById('loadJsonBtn')?.addEventListener('click', () => loadJsonInput?.click());
  loadJsonInput?.addEventListener('change', () => {
    const file = loadJsonInput.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as VoxelAsset;
        if (!parsed || !parsed.parts || !parsed.palette) {
          throw new Error('JSON tidak memiliki parts atau palette.');
        }
        window.ASSET = parsed;
        bakedSheetFrames = [];
        state.dirId = 0;
        state.frame = 0;
        state.previewFrameIdx = 0;
        dirRow.querySelectorAll('.dirBtn').forEach((x, i) => x.classList.toggle('active', i === 0));
        refreshAssetControls();
        syncPreviewUI();
        restartPreviewTimer();
        runBake();
      } catch (err) {
        $('status').textContent = 'Error JSON: ' + (err instanceof Error ? err.message : String(err));
      }
    };
    reader.readAsText(file);
    loadJsonInput.value = '';
  });

  // PNG Exports
  $('export1xBtn').addEventListener('click', () => {
    if (!lastBaked) return;
    const ang = VOXEL_8_ANGLES.find((a) => a.id === state.dirId)!.label;
    const slug = (window.ASSET?.id || 'voxel_asset').replace(/[^a-z0-9_-]+/gi, '_');
    downloadCanvasPng(lastBaked.canvas1x, `${slug}_${ang}_f${state.frame + 1}_1x.png`);
  });
  $('exportSsBtn').addEventListener('click', () => {
    if (!lastBaked) return;
    const ang = VOXEL_8_ANGLES.find((a) => a.id === state.dirId)!.label;
    const slug = (window.ASSET?.id || 'voxel_asset').replace(/[^a-z0-9_-]+/gi, '_');
    downloadCanvasPng(lastBaked.getCanvasSS(), `${slug}_${ang}_f${state.frame + 1}_${lastBaked.ss}x.png`);
  });

  // Batch 8-Dir + Animations Bake -> streams directly to Side-by-Side Preview
  $('export8DirBtn').addEventListener('click', async () => {
    const curAsset = window.ASSET;
    if (!curAsset || sheetBaking) return;
    const bs = readSettings();
    const info = getAssetAnimInfo(curAsset);
    const clipsToBake = info.bakeAnims;
    const framesToBake = info.hasAnimations ? [0, 1, 2, 3] : [0];
    const total = clipsToBake.length * VOXEL_8_ANGLES.length * framesToBake.length;

    sheetBaking = true;
    bakedSheetFrames = [];
    const btn = $('export8DirBtn') as HTMLButtonElement;
    btn.disabled = true;
    const metaEl = document.getElementById('prevMeta');

    try {
      let done = 0;
      for (const clipName of clipsToBake) {
        for (let i = 0; i < VOXEL_8_ANGLES.length; i++) {
          const ang = VOXEL_8_ANGLES[i];
          for (const f of framesToBake) {
            $('status').textContent = `Baking ${done + 1}/${total}: ${clipName} · ${ang.label} F${f + 1}…`;
            if (metaEl) metaEl.textContent = `${done + 1}/${total}`;
            let res: BakedWebGLOutput;
            if (bs.renderer === 'webgl2' && pt && !pt.contextLost) {
              const b = await pt.bake(curAsset, {
                yawDeg: ang.yawDeg,
                frame: f,
                animName: clipName,
                viewW: cv.width,
                viewH: cv.height,
                settings: bs,
              });
              res = b.output;
            } else {
              res = bakeCanvas2DFallback(curAsset, ang.yawDeg, f, clipName, cv.width, cv.height, bs);
            }
            const copy = document.createElement('canvas');
            copy.width = res.w1x;
            copy.height = res.h1x;
            copy.getContext('2d')!.drawImage(res.canvas1x, 0, 0);
            bakedSheetFrames.push({
              animName: clipName,
              dirId: ang.id,
              dirLabel: ang.label,
              frame: f,
              canvas: copy,
              w: res.w1x,
              h: res.h1x,
              anchorX: res.anchorX,
              anchorY: res.anchorY,
            });
            done++;
            syncPreviewUI();
          }
        }
      }
      state.previewPlaying = true;
      state.previewFrameIdx = 0;
      refreshAssetControls();
      syncPreviewUI();
      restartPreviewTimer();
      $('status').textContent = `Bake 8 Arah selesai (${total} sprite) — preview animasi aktif & siap unduh sheet.`;
    } finally {
      sheetBaking = false;
      btn.disabled = false;
      refreshAssetControls();
      syncPreviewUI();
    }
  });

  // Keyboard shortcuts 1-8 & R
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    if (e.key >= '1' && e.key <= '8') {
      const idx = Number(e.key) - 1;
      state.dirId = idx;
      dirRow.querySelectorAll('.dirBtn').forEach((x, i) => x.classList.toggle('active', i === idx));
      syncPreviewUI();
      restartPreviewTimer();
      runBake();
    } else if (e.key === 'r' || e.key === 'R') {
      state.panX = 0;
      state.panY = 0;
      setZoom(1);
    }
  });

  // Warm compile on load
  refreshAssetControls();
  syncPreviewUI();
  runBake();
}

if (typeof document !== 'undefined' && document.getElementById('view')) {
  init();
}

if (typeof window !== 'undefined') {
  window.__testrender = {
    VOXEL_8_ANGLES,
    readSettings,
    runBake,
    runPostOnly,
    bakeCanvas2DFallback,
    counters: () => ({ bake: bakeCount, post: postCount }),
    state: () => ({ ...state, lastBaked }),
  };
}
