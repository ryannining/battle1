import fs from 'fs';
import path from 'path';
import { buildSync } from 'esbuild';

const root = process.cwd();
const assetJson = fs.readFileSync(path.join(root, 'public/assets/command_citadel.json'), 'utf8').trim();

const bundled = buildSync({
  entryPoints: [path.join(root, 'src/standalone/testrenderEntry.ts')],
  bundle: true,
  write: false,
  format: 'iife',
  target: ['es2020'],
  minify: true,
});

const jsBundle = bundled.outputFiles[0].text;

const html = `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>testrender — Command Citadel (GPU Path Tracer)</title>
<!--
  testrender.html — Baker voxel-ke-sprite GPU Path Tracer mandiri (1 file offline).
  Optimasi:
    - Instanced WebGL2 G-Buffer (zero-alloc uvec2, hardware depth buffer)
    - Model-space 3D Voxel Texture + 4x4x4 Brick Skipping DDA (cached across all 8 angles)
    - Multi-Bounce Global Illumination + Emissive Lantern NEE + Soft Sun Penumbra
    - 4-Pass Edge-Aware À-Trous Denoiser + ACES Tone Map + Clamped Lanczos-2 SSAA
  Cara buka: double-click file ini di browser. Tanpa server, tanpa internet.
-->
<style>
  :root { --bg:#12141a; --panel:#1a1d25; --panel2:#222631; --line:#2e3444;
          --txt:#e6dfd1; --dim:#98a0b2; --gold:#d4a13e; --gold2:#f2ca73; }
  * { box-sizing:border-box; }
  body { margin:0; background:var(--bg); color:var(--txt);
         font:13px/1.45 system-ui, "Segoe UI", Arial, sans-serif; }
  header { padding:10px 16px; border-bottom:1px solid var(--line); display:flex;
           justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap; background:#151820; }
  header h1 { margin:0; font-size:15px; color:var(--gold2); }
  header p { margin:2px 0 0; color:var(--dim); font-size:12px; }
  main { display:flex; gap:14px; padding:14px; align-items:flex-start; flex-wrap:wrap; max-width:1520px; margin:0 auto; }
  .viewer { flex:1 1 680px; min-width:360px; }
  .stage-split { display:grid; grid-template-columns:1fr 236px; gap:10px; align-items:stretch; }
  @media (max-width: 900px) { .stage-split { grid-template-columns:1fr; } }
  .preview-card { background:var(--panel); border:1px solid var(--line); border-radius:6px; padding:8px 10px;
                  display:flex; flex-direction:column; justify-content:space-between; gap:8px; }
  .preview-head { display:flex; justify-content:space-between; align-items:center; gap:6px; }
  .preview-head strong { font-size:12px; color:var(--gold2); }
  .preview-head span { font-size:11px; color:var(--dim); font-variant-numeric:tabular-nums; }
  canvas#prevCanvas { display:block; width:100%; aspect-ratio:1/1; background:#12141a;
                      border:1px solid var(--line); border-radius:5px; }
  .preview-ctls { display:flex; flex-direction:column; gap:5px; }
  .preview-row { display:flex; gap:5px; align-items:center; }
  .panel { flex:0 0 370px; background:var(--panel); border:1px solid var(--line);
           border-radius:8px; padding:10px 12px; position:sticky; top:12px; }
  .panel h2 { margin:2px 0 6px; font-size:12px; color:var(--gold2);
              text-transform:uppercase; letter-spacing:.06em; }
  .panel h3 { margin:10px 0 5px; font-size:12px; color:var(--gold2); border-top:1px solid var(--line); padding-top:7px; }
  .panel-tabs { display:grid; grid-template-columns:repeat(3,1fr); gap:4px; background:#12141a; padding:3px; border:1px solid var(--line); border-radius:6px; margin:8px 0; }
  .panel-tabs button { padding:4px 6px; font-size:11px; border:none; background:transparent; color:var(--dim); border-radius:4px; }
  .panel-tabs button.on { background:var(--gold); color:#1a1305; font-weight:700; }
  .panel-pane { display:none; }
  .panel-pane.active { display:block; }
  .panel-foot { display:flex; justify-content:space-between; font-size:11px; color:var(--dim); border-top:1px solid var(--line); padding-top:6px; margin-top:8px; font-variant-numeric:tabular-nums; }
  .panel-foot strong { color:var(--gold2); }
  canvas#view { display:block; width:100%; aspect-ratio:780/560;
                background:#efe6d4; border:1px solid var(--line); border-radius:6px;
                cursor:grab; touch-action:none; }
  canvas#view.panning { cursor:grabbing; }
  .row { display:flex; gap:6px; flex-wrap:wrap; align-items:center; margin:5px 0; }
  .row label { color:var(--dim); }
  button { background:#232834; color:var(--txt); border:1px solid var(--line);
           border-radius:5px; padding:4px 9px; cursor:pointer; font:inherit;
           transition:border-color .12s, background .12s, color .12s; }
  button:hover { border-color:var(--gold); }
  button.on, button.active { background:var(--gold); color:#1a1305; border-color:var(--gold); font-weight:700; }
  button:disabled { opacity:.45; cursor:default; }
  input[type=range] { accent-color:var(--gold); }
  input[type=checkbox], input[type=radio] { accent-color:var(--gold); }
  .ctl { display:grid; grid-template-columns:104px 1fr 48px; gap:6px; align-items:center;
         margin:4px 0; }
  .ctl span.v { text-align:right; color:var(--gold2); font-variant-numeric:tabular-nums; }
  .ctl label { color:var(--txt); }
  .radio-row { display:flex; gap:10px; flex-wrap:wrap; margin:4px 0; }
  .radio-row label { display:flex; gap:4px; align-items:center; cursor:pointer; }
  select { background:#232834; color:var(--txt); border:1px solid var(--line);
           border-radius:5px; padding:4px 6px; font:inherit; }
  .stat { width:100%; border-collapse:collapse; font-variant-numeric:tabular-nums; font-size:12px; }
  .stat td { padding:3px 4px; border-bottom:1px solid #242936; }
  .stat td:first-child { color:var(--dim); }
  .stat td:last-child { text-align:right; color:var(--gold2); }
  table.hist { width:100%; border-collapse:collapse; font-size:11px;
               font-variant-numeric:tabular-nums; }
  table.hist th, table.hist td { padding:3px 4px; border-bottom:1px solid #242936; text-align:right; }
  table.hist th:first-child, table.hist td:first-child { text-align:left; }
  .note { color:var(--dim); font-size:11px; margin:6px 0 0; }
  .status { color:var(--gold2); min-height:1.2em; margin:5px 0 0; font-variant-numeric:tabular-nums; }
  #frameLabel { min-width:110px; text-align:center; font-variant-numeric:tabular-nums; }
</style>
</head>
<body>
<header>
  <div>
    <h1 id="assetTitle">testrender — Command Citadel <span style="color:var(--dim); font-weight:400;">(GPU Path Tracer · Romance 3 Kingdom)</span></h1>
    <p>WebGL2 3D Brick DDA Path Tracer · Multi-Bounce GI · Emissive Lantern NEE · À-Trous Denoiser · Lanczos-2 SSAA</p>
  </div>
  <div class="row" style="margin:0;">
    <input type="file" id="loadJsonInput" accept=".json,application/json" style="display:none">
    <button id="loadJsonBtn" title="Muat file JSON aset voxel lain">Muat JSON</button>
    <button id="export1xBtn" title="Unduh sprite hasil bake resolusi 1× (PNG transparan)">Unduh PNG 1×</button>
    <button id="exportSsBtn" title="Unduh sprite supersampled @ss× (PNG transparan)">Unduh PNG @ss×</button>
    <button id="export8DirBtn" class="on" title="Bake semua 8 arah dan animasi (jika ada)">Bake 8 Arah + Anim</button>
  </div>
</header>
<main>
  <section class="viewer">
    <div class="stage-split">
      <canvas id="view" width="780" height="560"></canvas>
      <div class="preview-card">
        <div class="preview-head">
          <strong>Preview Hasil Bake</strong>
          <span id="prevMeta">Live 1f</span>
        </div>
        <canvas id="prevCanvas" width="220" height="220"></canvas>
        <div class="preview-ctls">
          <div class="preview-row">
            <select id="prevAnimSel" style="flex:1; min-width:0; font-size:11px;"></select>
            <button id="prevZoomModeBtn" title="Toggle Fit vs 1:1 piksel asli" style="font-size:11px; padding:3px 7px;">Fit</button>
          </div>
          <div class="preview-row">
            <button id="prevDirPrev" style="padding:3px 7px;" title="Arah sebelumnya">◀</button>
            <button id="prevSyncBtn" class="on" style="flex:1; font-size:11px; padding:3px 6px;" title="Sinkron arah preview dengan renderer">Sync: S</button>
            <button id="prevDirNext" style="padding:3px 7px;" title="Arah berikutnya">▶</button>
          </div>
          <div class="preview-row" style="justify-content:space-between;">
            <button id="prevPlayBtn" style="font-size:11px; padding:3px 8px;">⏸ Pause</button>
            <span id="prevFrameLbl" style="font-size:11px; color:var(--gold2); font-variant-numeric:tabular-nums;">Belum dibake</span>
          </div>
          <button id="prevDownloadSheetBtn" disabled style="width:100%; font-size:11px; padding:5px 8px;">Unduh Sheet PNG</button>
        </div>
      </div>
    </div>
    <div class="row" id="dirRow" title="Arah kamera — tiap arah = 1 bake (tombol 1-8)">
      <label>Arah:</label>
    </div>
    <div class="row">
      <label>Zoom:</label>
      <input type="range" id="zoomRange" min="25" max="800" step="5" value="100" style="flex:1">
      <span id="zoomLabel" style="min-width:44px; text-align:right; font-variant-numeric:tabular-nums;">100%</span>
      <button data-zoom="fit">Fit</button>
      <button data-zoom="100" class="on">100%</button>
      <button data-zoom="200">200%</button>
      <button data-zoom="400">400%</button>
      <button id="resetPanBtn" title="Reset posisi geser (R)">Reset Pan</button>
    </div>
    <div class="row">
      <label>BG:</label>
      <button data-bg="light" class="on">Terang</button>
      <button data-bg="dark">Gelap</button>
      <button data-bg="alpha">Alpha</button>
      <span style="flex:1"></span>
      <select id="clipSel" style="display:none; font-size:12px;"></select>
      <button id="playBtn" title="Putar animasi idle (4 frame)">▶ Play</button>
      <input type="range" id="frameRange" min="0" max="3" step="1" value="0" style="width:110px">
      <span id="frameLabel">Frame 1/4 · t=0.00s</span>
    </div>
    <p class="status" id="status">Memuat aset…</p>
    <p class="note">Scroll untuk zoom, drag kanvas untuk geser, double-click / R untuk reset. Gamma, Sharpen, Tone Map &amp; Filter SSAA instan tanpa re-bake.</p>
  </section>

  <aside class="panel">
    <h2>Preset &amp; Kualitas</h2>
    <div class="row" id="presetRow" style="margin:4px 0;">
      <button data-preset="fast" title="Analitik AO + 2× SSAA (~15ms)">Cepat</button>
      <button data-preset="std" class="on" title="16 SPP Path Trace + 2 Bounce + 3× Lanczos-2 + Denoise">Path Trace Cepat</button>
      <button data-preset="best" title="32 SPP + 3 Bounce GI + 4× Lanczos-2 + Denoiser">Ultra 4×</button>
    </div>

    <div class="panel-tabs" id="panelTabs">
      <button data-ptab="lighting" class="on">Cahaya &amp; PT</button>
      <button data-ptab="post">Output &amp; SSAA</button>
      <button data-ptab="stats">Statistik</button>
    </div>

    <div class="panel-pane active" data-pane="lighting">
      <h3 style="margin-top:2px; border-top:none; padding-top:0;">Path Tracing &amp; GI</h3>
      <div class="ctl"><label>Sampel (SPP)</label><input type="range" id="aoR" min="1" max="64" step="1" value="16"><span class="v" id="aoRv">16</span></div>
      <div class="ctl"><label>Pantulan GI</label><input type="range" id="giBounces" min="1" max="3" step="1" value="2"><span class="v" id="giBouncesv">2</span></div>
      <div class="ctl"><label>Intensitas GI</label><input type="range" id="giStr" min="0" max="1.4" step="0.05" value="0.85"><span class="v" id="giStrv">85%</span></div>
      <div class="ctl"><label>Specular</label><input type="range" id="specStr" min="0" max="1" step="0.05" value="0.35"><span class="v" id="specStrv">35%</span></div>
      <div class="ctl"><label>MaxDist ray</label><input type="range" id="maxD" min="4" max="36" step="1" value="18"><span class="v" id="maxDv">18.0</span></div>
      <div class="row" style="gap:10px;">
        <label><input type="checkbox" id="denoiseChk" checked> À-Trous Denoise</label>
        <label><input type="checkbox" id="emissiveChk" checked> Lentera GI</label>
        <label><input type="checkbox" id="softSh" checked> Bayangan halus</label>
        <label><input type="checkbox" id="sharp" checked> Sharpen</label>
      </div>

      <h3>Matahari &amp; Pencahayaan</h3>
      <div class="ctl"><label>Matahari</label><input type="range" id="sunI" min="0" max="3" step="0.05" value="1.35"><span class="v" id="sunIv">1.35×</span></div>
      <div class="ctl"><label>Ambient</label><input type="range" id="ambI" min="0" max="2" step="0.05" value="0.95"><span class="v" id="ambIv">0.95×</span></div>
      <div class="ctl"><label>Penumbra</label><input type="range" id="sunSoft" min="0" max="0.12" step="0.005" value="0.045"><span class="v" id="sunSoftv">4.5°</span></div>
      <div class="ctl"><label>Azimuth</label><input type="range" id="azi" min="0" max="360" step="1" value="180"><span class="v" id="aziv">180°</span></div>
      <div class="ctl"><label>Elevasi</label><input type="range" id="ele" min="15" max="85" step="1" value="30"><span class="v" id="elev">30°</span></div>
    </div>

    <div class="panel-pane" data-pane="post">
      <h3 style="margin-top:2px; border-top:none; padding-top:0;">SSAA &amp; Post-Process (Instan)</h3>
      <div class="ctl"><label>Gamma</label><input type="range" id="gam" min="0.5" max="2.2" step="0.05" value="1.15"><span class="v" id="gamv">1.15</span></div>
      <div class="ctl"><label>Skala Voxel</label>
        <select id="voxelScaleSel"><option value="1" selected>1 px/vox (10cm = 1px)</option><option value="2">2 px/vox (HD)</option><option value="3">3 px/vox</option><option value="4">4 px/vox</option><option value="0">Auto Fit (Min 1px)</option></select>
        <span></span></div>
      <div class="ctl"><label>Downsample</label>
        <select id="ss"><option value="1">1× (Tercepat)</option><option value="2">2×</option><option value="3" selected>3× (Standar)</option><option value="4">4× (Max AA)</option></select>
        <span></span></div>
      <div class="ctl"><label>Filter SSAA</label>
        <select id="aaFilter"><option value="lanczos" selected>Lanczos-2 Clamped</option><option value="box">Box SSAA</option><option value="bilinear">Bilinear</option></select>
        <span></span></div>
      <div class="ctl"><label>Tone Map</label>
        <select id="toneMapSel"><option value="aces" selected>ACES Filmic</option><option value="classic">Linear Classic</option></select>
        <span></span></div>
      <div class="ctl"><label>Renderer</label>
        <select id="rendererSel"><option value="webgl2" selected>WebGL2 Path Tracer</option><option value="canvas2d">Canvas 2D (Fallback)</option></select>
        <span></span></div>
      <div class="ctl"><label>Tampilan</label>
        <select id="viewMode"><option value="resolved" selected>Sprite 1× (Final)</option><option value="supersampled">Supersampled (@ss×)</option></select>
        <span></span></div>
      <div class="row">
        <label><input type="checkbox" id="cacheAO" checked> Cache Volume 3D</label>
      </div>

      <h3>Mode AO &amp; Bayangan</h3>
      <div class="radio-row" id="aoModeRow">
        <label><input type="radio" name="aoMode" value="ray" checked> Path Trace</label>
        <label><input type="radio" name="aoMode" value="analytic"> Analitik</label>
        <label><input type="radio" name="aoMode" value="off"> Mati</label>
      </div>
      <div class="radio-row" id="shModeRow">
        <label><input type="radio" name="shMode" value="dome" checked> Matahari + GI Langit</label>
        <label><input type="radio" name="shMode" value="sun"> Matahari saja</label>
      </div>
    </div>

    <div class="panel-pane" data-pane="stats">
      <h3 style="margin-top:2px; border-top:none; padding-top:0;">Statistik bake terakhir</h3>
      <table class="stat" id="statTable">
        <tr><td>Total waktu bake</td><td id="stMs">—</td></tr>
        <tr><td>GPU G-Buffer + Trace + Denoise</td><td id="stBase">—</td></tr>
        <tr><td>Post + Lanczos-2 SSAA</td><td id="stPost">—</td></tr>
        <tr><td>Muka permukaan</td><td id="stFaces">—</td></tr>
        <tr><td>Sampling</td><td id="stSpp">—</td></tr>
        <tr><td>Estimasi ray GPU</td><td id="stRays">—</td></tr>
        <tr><td>Lampu lentera NEE</td><td id="stLights">—</td></tr>
        <tr><td>Ukuran sprite</td><td id="stSize">—</td></tr>
        <tr><td>Setting aktif</td><td id="stSet">—</td></tr>
      </table>

      <h3>Riwayat bake</h3>
      <table class="hist" id="histTable">
        <thead><tr><th>Mode</th><th>Arah</th><th>Fr</th><th>Total</th><th>Trace</th><th>Post</th><th>Muka</th><th>Engine</th></tr></thead>
        <tbody></tbody>
      </table>
    </div>

    <div class="panel-foot">
      <span>Waktu: <strong id="ftMs">—</strong></span>
      <span>Sprite: <strong id="ftSize">—</strong></span>
    </div>
  </aside>
</main>
<script id="embedded-asset-script">
window.ASSET = ${assetJson};
<\/script>
<script>
${jsBundle}
<\/script>
</body>
</html>
`;

fs.writeFileSync(path.join(root, 'public/testrender.html'), html);
console.log('Generated public/testrender.html, size:', (html.length / 1024).toFixed(1), 'KB');
