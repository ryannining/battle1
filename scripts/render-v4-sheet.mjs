#!/usr/bin/env node
/**
 * render-v4-sheet.mjs — Render a real WebGL2 V4 shadow-map PNG contact sheet
 * from any `battle2-theme-v4` / `forge-mesh-v4` JSON using the exact game
 * `V4MeshRenderer` inside headless Chromium (SwiftShader WebGL2).
 *
 * Zero extra npm packages required (uses existing `esbuild` + cached Chromium).
 *
 * Usage:
 *   node scripts/render-v4-sheet.mjs data/voxel-themes/halo_space_marine_v4.json
 *   node scripts/render-v4-sheet.mjs data/voxel-themes/halo_space_marine_v4.json --out /tmp/halo_v4.png --yaw 0 --cols 6 --cell 220
 *   node scripts/render-v4-sheet.mjs data/voxel-themes/halo_space_marine_v4.json --filter char. --cols 5 --cell 260
 */

import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import { spawn } from 'node:child_process';
import * as esbuild from 'esbuild';

function parseArgs(argv) {
  const args = {
    themePath: '',
    out: '',
    yaw: 0,
    sunAzimuth: null,
    sunElevation: null,
    ambient: null,
    useThemeSun: false,
    cell: 200,
    cols: 6,
    ss: 1,
    bg: 'light',
    filter: '',
    ids: '',
    anim: 'idle',
    time: 0,
    voxelCm: 10,
    sharp: true,
    pt: false,
    timeoutMs: 60000,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--') && !args.themePath) {
      args.themePath = a;
    } else if (a === '--out' && argv[i + 1]) {
      args.out = argv[++i];
    } else if (a === '--yaw' && argv[i + 1]) {
      args.yaw = Number(argv[++i]);
    } else if (a === '--sun-az' && argv[i + 1]) {
      args.sunAzimuth = Number(argv[++i]);
    } else if (a === '--sun-el' && argv[i + 1]) {
      args.sunElevation = Number(argv[++i]);
    } else if (a === '--ambient' && argv[i + 1]) {
      args.ambient = Number(argv[++i]);
    } else if (a === '--use-theme-sun') {
      args.useThemeSun = true;
    } else if (a === '--cell' && argv[i + 1]) {
      args.cell = Math.max(96, Math.round(Number(argv[++i])));
    } else if (a === '--cols' && argv[i + 1]) {
      args.cols = Math.max(1, Math.round(Number(argv[++i])));
    } else if (a === '--ss' && argv[i + 1]) {
      args.ss = Math.max(1, Math.min(3, Math.round(Number(argv[++i]))));
    } else if (a === '--bg' && argv[i + 1]) {
      args.bg = argv[++i] === 'dark' ? 'dark' : 'light';
    } else if (a === '--filter' && argv[i + 1]) {
      args.filter = argv[++i];
    } else if (a === '--ids' && argv[i + 1]) {
      args.ids = argv[++i];
    } else if (a === '--anim' && argv[i + 1]) {
      args.anim = argv[++i];
    } else if (a === '--time' && argv[i + 1]) {
      args.time = Number(argv[++i]);
    } else if (a === '--voxel-cm' && argv[i + 1]) {
      args.voxelCm = Math.max(0.5, Number(argv[++i]));
    } else if (a === '--sharp') {
      args.sharp = true;
    } else if (a === '--game-res') {
      args.sharp = false;
      args.voxelCm = 10;
    } else if (a === '--pt') {
      args.pt = true;
    } else if (a === '--timeout' && argv[i + 1]) {
      args.timeoutMs = Math.max(10000, Number(argv[++i]));
    }
  }
  return args;
}

function findChromeBinary() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH;
  }
  const cacheDir = path.join(os.homedir(), '.cache', 'ms-playwright');
  if (fs.existsSync(cacheDir)) {
    const dirs = fs.readdirSync(cacheDir).filter((d) => d.startsWith('chromium-')).sort().reverse();
    for (const d of dirs) {
      for (const sub of ['chrome-linux64/chrome', 'chrome-linux/chrome']) {
        const candidate = path.join(cacheDir, d, sub);
        if (fs.existsSync(candidate)) return candidate;
      }
    }
  }
  for (const p of ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome']) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

async function bundleClientCode(repoRoot) {
  const entryCode = `
import { V4MeshRenderer } from './src/standalone/v4MeshRenderer.ts';
import { buildV4BoundsProxy } from './src/standalone/voxelSources.ts';
import { measureV4Bounds } from './scripts/v4/contract.ts';

async function main() {
  const status = (msg) => { console.log('[render-v4]', msg); };
  try {
    const cfg = window.__RENDER_CFG__;
    const res = await fetch('/theme.json');
    if (!res.ok) throw new Error('HTTP ' + res.status + ' loading theme.json');
    const theme = await res.json();
    const rawAssets = Array.isArray(theme.assetsV4) ? theme.assetsV4
      : (Array.isArray(theme.entries) ? theme.entries.map((e) => {
          const v4 = e && e.character && e.character.__v4;
          return v4 ? { ...v4, registryId: e.registryId, name: (e.character && e.character.name) || v4.name } : null;
        }).filter(Boolean)
      : (Array.isArray(theme.parts) ? [theme] : []));
    const idSet = cfg.ids ? new Set(cfg.ids.split(',').map((s) => s.trim()).filter(Boolean)) : null;
    const assets = rawAssets.filter((a) => {
      const reg = String(a.registryId || a.id || '');
      const name = String(a.name || '');
      if (idSet && !idSet.has(reg) && !idSet.has(String(a.id || ''))) return false;
      if (cfg.filter && !(reg.toLowerCase().includes(cfg.filter.toLowerCase()) || name.toLowerCase().includes(cfg.filter.toLowerCase()))) return false;
      return true;
    });
    if (assets.length === 0) throw new Error('No matching V4 assets found.');

    const bs = theme.bakeSettings || {};
    const cell = cfg.cell;
    const labelH = 26;
    const pad = 8;
    const cols = Math.min(cfg.cols, assets.length);
    const rows = Math.ceil(assets.length / cols);
    const headerH = 38;
    const sheetW = cols * (cell + pad) + pad;
    const sheetH = headerH + rows * (cell + labelH + pad) + pad;

    const sheet = document.createElement('canvas');
    sheet.width = sheetW;
    sheet.height = sheetH;
    const ctx = sheet.getContext('2d');
    const isDark = cfg.bg === 'dark';
    ctx.fillStyle = isDark ? '#181b22' : '#b8bcc2';
    ctx.fillRect(0, 0, sheetW, sheetH);

    // Header bar
    ctx.fillStyle = isDark ? '#252a34' : '#a4a9b1';
    ctx.fillRect(0, 0, sheetW, headerH);
    ctx.fillStyle = isDark ? '#f2eadc' : '#1b1e24';
    ctx.font = 'bold 16px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      (theme.name || theme.id || 'V4 Theme') + ' — V4 WebGL2 Shadow Map (' + assets.length + ' aset, yaw ' + cfg.yaw + '°)',
      12,
      24
    );

    const glCanvas = document.createElement('canvas');
    glCanvas.width = cell;
    glCanvas.height = cell;
    const renderer = new V4MeshRenderer(glCanvas);

    // Check WebGL2 availability
    if (!glCanvas.getContext('webgl2')) {
      throw new Error('WebGL2 context unavailable in headless browser');
    }

    const stats = [];
    for (let i = 0; i < assets.length; i++) {
      const a = assets[i];
      const reg = String(a.registryId || a.id || ('asset_' + i));
      const label = String(a.name || reg);
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x0 = pad + col * (cell + pad);
      const y0 = headerH + pad + row * (cell + labelH + pad);

      // Card background
      ctx.fillStyle = isDark ? '#232833' : '#c9cdd4';
      ctx.fillRect(x0, y0, cell, cell + labelH);
      ctx.strokeStyle = isDark ? '#3a4252' : '#969ca6';
      ctx.lineWidth = 1;
      ctx.strokeRect(x0 + 0.5, y0 + 0.5, cell - 1, cell + labelH - 1);

      let anims;
      try {
        anims = buildV4BoundsProxy(a, { voxelCm: 10 }).animations;
      } catch { /* fallback to static */ }
      renderer.loadAsset(a, anims);
      // Compute exact world AABB + isometric projection of all 8 corners so NO asset
      // (flat resource_field, long bridge, hovering aerial_scout, etc.) ever gets cropped!
      const bParts = Array.isArray(a.parts) ? a.parts : [];
      const bb = measureV4Bounds(bParts);
      let { mnX, mxX, mnY, mxY, mnZ, mxZ } = bb;
      if (!Number.isFinite(mnX)) { mnX = -0.5; mxX = 0.5; mnY = 0; mxY = 1; mnZ = -0.5; mxZ = 0.5; }
      const yr = (cfg.yaw * Math.PI) / 180;
      const cy = Math.cos(yr), sy = Math.sin(yr);
      let mnPx = 1e9, mxPx = -1e9, mnPy = 1e9, mxPy = -1e9;
      for (const x of [mnX, mxX]) {
        for (const y of [mnY, mxY]) {
          for (const z of [mnZ, mxZ]) {
            const mx = -x; // mirrorX = true (-1)
            const wx = cy * mx + sy * z;
            const wz = -sy * mx + cy * z;
            const px = wx - wz;
            const py = (wx + wz) * 0.5 - y;
            if (px < mnPx) mnPx = px;
            if (px > mxPx) mxPx = px;
            if (py < mnPy) mnPy = py;
            if (py > mxPy) mxPy = py;
          }
        }
      }
      const spanPx = Math.max(0.2, mxPx - mnPx);
      const spanPy = Math.max(0.2, mxPy - mnPy);
      const midPx = (mnPx + mxPx) * 0.5;
      const midPy = (mnPy + mxPy) * 0.5;
      const avail = cell - 24;
      const fitPxPerM = Math.min(avail / spanPx, avail / spanPy);
      const wRaw = cfg.sharp ? cell : Math.max(16, Math.round(spanPx * (100 / Number(cfg.voxelCm ?? 10)) + 12));
      const hRaw = cfg.sharp ? cell : Math.max(16, Math.round(spanPy * (100 / Number(cfg.voxelCm ?? 10)) + 12));
      const pxPerM = cfg.sharp ? fitPxPerM : (100 / Number(cfg.voxelCm ?? 10));

      const out = renderer.bakeSprite(cfg.yaw, cfg.anim, cfg.time, {
        voxelCm: Number(cfg.voxelCm ?? 10),
        ss: cfg.ss,
        sunAzimuth: Number(cfg.sunAzimuth ?? (cfg.useThemeSun ? (bs.sunAzimuth ?? 55) : 55)),
        sunElevation: Number(cfg.sunElevation ?? (cfg.useThemeSun ? (bs.sunElevation ?? 38) : 38)),
        sunIntensity: Number(cfg.useThemeSun ? (bs.sunIntensity ?? 1.08) : 1.08),
        ambientIntensity: Number(cfg.ambient ?? (cfg.useThemeSun ? (bs.ambientIntensity ?? 1.0) : 1.0)),
        softShadows: true,
        gamma: Number(cfg.useThemeSun ? (bs.gamma ?? 1.15) : 1.15),
        toneMap: 'aces',
        usePT: Boolean(cfg.pt),
        spp: cfg.pt ? 16 : undefined,
        bounces: cfg.pt ? 2 : undefined,
        giStrength: cfg.pt ? 1.5 : undefined,
        keepCanvasSize: true,
        frameOverride: {
          wRaw,
          hRaw,
          centerX: wRaw * 0.5 - midPx * pxPerM,
          centerY: hRaw * 0.5 - midPy * pxPerM,
          pxPerM,
        },
      });

      // Fit rendered sprite cleanly inside cell with small margin
      const spr = out.canvas1x;
      if (spr && spr.width > 0 && spr.height > 0) {
        // Compute tight opaque alpha bbox so tiny/huge assets fill the cell nicely
        const sctx = spr.getContext('2d', { willReadFrequently: true });
        const img = sctx.getImageData(0, 0, spr.width, spr.height).data;
        let mnX = spr.width, mnY = spr.height, mxX = -1, mxY = -1;
        for (let y = 0; y < spr.height; y++) {
          for (let x = 0; x < spr.width; x++) {
            if (img[(y * spr.width + x) * 4 + 3] > 8) {
              if (x < mnX) mnX = x;
              if (x > mxX) mxX = x;
              if (y < mnY) mnY = y;
              if (y > mxY) mxY = y;
            }
          }
        }
        if (mxX >= mnX && mxY >= mnY) {
          const bw = mxX - mnX + 1;
          const bh = mxY - mnY + 1;
          const avail = cell - 16;
          const scale = Math.min(avail / bw, avail / bh);
          const dw = bw * scale;
          const dh = bh * scale;
          const dx = x0 + (cell - dw) * 0.5;
          const dy = y0 + (cell - dh) * 0.5;
          ctx.imageSmoothingEnabled = Boolean(cfg.sharp);
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(spr, mnX, mnY, bw, bh, dx, dy, dw, dh);
        }
      }

      // Label bar
      ctx.fillStyle = isDark ? '#1c2029' : '#b2b7bf';
      ctx.fillRect(x0 + 1, y0 + cell, cell - 2, labelH - 1);
      ctx.fillStyle = isDark ? '#d8dee9' : '#1b1e24';
      ctx.font = 'bold 11px system-ui, -apple-system, sans-serif';
      ctx.fillText(reg, x0 + 6, y0 + cell + 11, cell - 12);
      ctx.fillStyle = isDark ? '#8f9bb0' : '#3d434d';
      ctx.font = '10px system-ui, -apple-system, sans-serif';
      ctx.fillText(label, x0 + 6, y0 + cell + 22, cell - 12);

      stats.push({ reg, tris: renderer.triCount, parts: renderer.partCount });
    }

    const blob = await new Promise((resolve) => sheet.toBlob(resolve, 'image/png'));
    const up = await fetch('/upload?count=' + stats.length + '&w=' + sheetW + '&h=' + sheetH, {
      method: 'POST',
      headers: { 'Content-Type': 'image/png' },
      body: blob,
    });
    if (!up.ok) throw new Error('Upload failed: ' + up.status);
    status('Done ' + stats.length + ' assets');
  } catch (err) {
    await fetch('/error', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: String(err && err.stack ? err.stack : err),
    });
  }
}
main();
`;
  const result = await esbuild.build({
    stdin: {
      contents: entryCode,
      resolveDir: repoRoot,
      sourcefile: 'render-v4-sheet-entry.ts',
      loader: 'ts',
    },
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    target: 'es2020',
  });
  return result.outputFiles[0].text;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.themePath) {
    console.error('Usage: node scripts/render-v4-sheet.mjs <theme.json> [--out /tmp/out.png] [--yaw 0] [--cols 6] [--cell 200] [--filter substr] [--ids a,b] [--bg light|dark] [--ss 1]');
    process.exit(1);
  }
  const absTheme = path.resolve(args.themePath);
  if (!fs.existsSync(absTheme)) {
    console.error('Theme file not found:', absTheme);
    process.exit(1);
  }
  const chrome = findChromeBinary();
  if (!chrome) {
    console.error('No Chromium/Chrome binary found. Set CHROME_PATH or install Playwright Chromium.');
    process.exit(1);
  }
  const outPath = path.resolve(args.out || `/tmp/${path.basename(absTheme, '.json')}_v4_sheet.png`);
  const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

  const t0 = Date.now();
  const bundleJs = await bundleClientCode(repoRoot);
  const themeJson = fs.readFileSync(absTheme);

  const html = `<!doctype html><html><head><meta charset="utf-8"></head><body><script>
window.__RENDER_CFG__ = ${JSON.stringify({
    yaw: args.yaw,
    sunAzimuth: args.sunAzimuth,
    sunElevation: args.sunElevation,
    ambient: args.ambient,
    useThemeSun: args.useThemeSun,
    cell: args.cell,
    cols: args.cols,
    ss: args.ss,
    bg: args.bg,
    filter: args.filter,
    ids: args.ids,
    anim: args.anim,
    time: args.time,
    voxelCm: args.voxelCm,
    sharp: args.sharp,
    pt: args.pt,
  })};
</script><script src="/bundle.js"></script></body></html>`;

  let resolveDone;
  let rejectDone;
  const donePromise = new Promise((res, rej) => {
    resolveDone = res;
    rejectDone = rej;
  });

  const server = http.createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    if (url.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
    } else if (url.pathname === '/bundle.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      res.end(bundleJs);
    } else if (url.pathname === '/theme.json') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(themeJson);
    } else if (url.pathname === '/upload' && req.method === 'POST') {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const buf = Buffer.concat(chunks);
        fs.mkdirSync(path.dirname(outPath), { recursive: true });
        fs.writeFileSync(outPath, buf);
        res.writeHead(200);
        res.end('ok');
        resolveDone({
          bytes: buf.length,
          count: Number(url.searchParams.get('count') || 0),
          w: Number(url.searchParams.get('w') || 0),
          h: Number(url.searchParams.get('h') || 0),
        });
      });
    } else if (url.pathname === '/error' && req.method === 'POST') {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const msg = Buffer.concat(chunks).toString('utf8');
        res.writeHead(200);
        res.end('logged');
        rejectDone(new Error(msg));
      });
    } else {
      res.writeHead(404);
      res.end();
    }
  });

  await new Promise((res) => server.listen(0, '127.0.0.1', res));
  const { port } = server.address();
  const targetUrl = `http://127.0.0.1:${port}/`;

  const proc = spawn(chrome, [
    '--headless=new',
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu-sandbox',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    targetUrl,
  ], { stdio: ['ignore', 'ignore', 'pipe'] });

  let stderrBuf = '';
  proc.stderr.on('data', (d) => { stderrBuf += d.toString(); });

  const timer = setTimeout(() => {
    rejectDone(new Error(`Timed out after ${args.timeoutMs}ms waiting for headless render.\n${stderrBuf.slice(-600)}`));
  }, args.timeoutMs);

  try {
    const info = await donePromise;
    const ms = Date.now() - t0;
    console.log(`Rendered: ${outPath} (${info.count} aset, ${info.w}x${info.h}, ${(info.bytes / 1024).toFixed(1)} KB, ${ms} ms)`);
  } finally {
    clearTimeout(timer);
    proc.kill('SIGKILL');
    server.close();
  }
}

main().catch((err) => {
  console.error('render-v4-sheet failed:', err.message || err);
  process.exit(1);
});
