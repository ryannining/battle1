#!/usr/bin/env node
/**
 * Battle2 Atlas Baker — CLI Full Bake.
 *
 * Menjalankan bake atlas 4096² di browser (engine yang sama dengan Tema Viewer)
 * lewat GPU WebGL, lalu mem-publish hasilnya ke server lewat
 * PUT /api/voxel-themes/:id/atlas.
 *
 * Usage:
 *   node scripts/bake-atlas-cli.mjs              # menu interaktif
 *   node scripts/bake-atlas-cli.mjs --list       # daftar tema + status
 *   node scripts/bake-atlas-cli.mjs --theme <id> # langsung Full Bake tema
 *   node scripts/bake-atlas-cli.mjs --probe [--theme <id>]
 *
 * Opsi:
 *   --url <url>        URL server battle2 (default http://127.0.0.1:3000)
 *   --angle <mode>     ANGLE backend Chromium: gl (default), swiftshader, vulkan
 *   --no-server        Jangan otomatis menjalankan `npm run dev`
 *   --dry-run          Alias --probe (cek GPU + tema tanpa bake)
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const DEFAULT_URL = 'http://127.0.0.1:3000';

// ---------------------------------------------------------------- CLI args
function parseArgs(argv) {
  const opts = {
    url: process.env.BATTLE2_URL || DEFAULT_URL,
    theme: null,
    list: false,
    probe: false,
    help: false,
    angle: 'gl',
    noServer: false,
    asset: null,
    out: null,
    anim: 'rest',
    ppv: 1,
    pt: false,
    atlas: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`Opsi ${a} butuh nilai`);
      return v;
    };
    if (a === '--url' || a === '-u') opts.url = next();
    else if (a === '--theme' || a === '-t') opts.theme = next();
    else if (a === '--angle') opts.angle = next();
    else if (a === '--list' || a === '-l') opts.list = true;
    else if (a === '--probe' || a === '--dry-run') opts.probe = true;
    else if (a === '--no-server') opts.noServer = true;
    else if (a === '--asset') opts.asset = next();
    else if (a === '--out' || a === '-o') opts.out = next();
    else if (a === '--anim') opts.anim = next();
    else if (a === '--ppv') opts.ppv = Number(next());
    else if (a === '--pt') opts.pt = true;
    else if (a === '--atlas') opts.atlas = true;
    else if (a === '--help' || a === '-h') opts.help = true;
    else throw new Error(`Argumen tidak dikenal: ${a}`);
  }
  opts.url = opts.url.replace(/\/+$/, '');
  return opts;
}

const HELP = `
Battle2 Atlas Baker — Full Bake via browser (WebGL GPU)

  node scripts/bake-atlas-cli.mjs                    Menu interaktif (↑/↓ pilih, Enter = Full Bake)
  node scripts/bake-atlas-cli.mjs --list             Daftar tema & status atlas
  node scripts/bake-atlas-cli.mjs --theme <id>       Langsung Full Bake tema tertentu
  node scripts/bake-atlas-cli.mjs --probe [--theme]  Cek GPU + info tema (tanpa bake)
  node scripts/bake-atlas-cli.mjs --asset <registryId> [--anim rest|death] [--ppv 1] [--out file.png]
                                     Bake bayangan tanah 1 aset saja -> PNG lokal (test visual,
                                     tidak menyentuh atlas/tema). Contoh registryId:
                                     structure.quarters, wall.perimeter_h, structure.resource_field

Opsi:
  --url <url>      URL server (default http://127.0.0.1:3000)
  --angle <mode>   Backend ANGLE Chromium: gl (default), swiftshader, vulkan
  --no-server      Jangan otomatis start \`npm run dev\`
  --help, -h       Bantuan ini
`;

// ---------------------------------------------------------------- ANSI helpers
const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const ansi = (code) => (s) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : String(s));
const bold = ansi('1');
const dim = ansi('2');
const red = ansi('31');
const green = ansi('32');
const yellow = ansi('33');
const cyan = ansi('36');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- cleanup registry
const cleanups = new Set();
function registerCleanup(fn) {
  cleanups.add(fn);
  return () => cleanups.delete(fn);
}
let shuttingDown = false;
async function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const fn of [...cleanups]) {
    try {
      await fn();
    } catch {
      /* ignore */
    }
  }
  cleanups.clear();
  process.exit(code);
}
process.on('SIGINT', () => void shutdown(130));
process.on('SIGTERM', () => void shutdown(143));

function fmtElapsed(startMs) {
  const sec = Math.max(0, Math.floor((Date.now() - startMs) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// ---------------------------------------------------------------- server
function isLocalBase(url) {
  try {
    const u = new URL(url);
    return ['localhost', '127.0.0.1', '0.0.0.0', '::1', '[::1]'].includes(u.hostname);
  } catch {
    return false;
  }
}

async function serverReachable(baseUrl, timeoutMs = 5000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${baseUrl}/api/voxel-themes`, { signal: ctrl.signal });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function ensureServer(baseUrl, { noServer = false } = {}) {
  // Server lokal bisa lambat saat baru selesai bake / GC — beri beberapa kesempatan.
  for (let i = 0; i < 3; i++) {
    if (await serverReachable(baseUrl)) return;
    await sleep(300);
  }
  if (noServer || !isLocalBase(baseUrl)) {
    throw new Error(
      `Server tidak dapat diakses di ${baseUrl}. Jalankan \`npm run dev\` terlebih dahulu.`,
    );
  }
  console.log(yellow(`Server belum berjalan di ${baseUrl} — menjalankan \`npm run dev\`...`));
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const child = spawn(npm, ['run', 'dev'], {
    cwd: REPO_ROOT,
    detached: process.platform !== 'win32',
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let errTail = '';
  child.stderr?.on('data', (d) => {
    errTail = (errTail + d.toString()).slice(-4000);
  });
  let exited = false;
  let exitInfo = '';
  child.on('exit', (code, signal) => {
    exited = true;
    exitInfo = signal ? `sinyal ${signal}` : `kode ${code}`;
  });
  const unregister = registerCleanup(async () => {
    try {
      if (process.platform !== 'win32' && child.pid) {
        process.kill(-child.pid, 'SIGTERM');
      } else {
        child.kill('SIGTERM');
      }
    } catch {
      /* already dead */
    }
    await sleep(400);
  });
  const start = Date.now();
  while (Date.now() - start < 120_000) {
    if (await serverReachable(baseUrl, 1000)) {
      console.log(green(`✔ Server siap (PID ${child.pid ?? '?'})`));
      // Tetap bersihkan server anak saat CLI selesai.
      void unregister;
      return;
    }
    if (exited) {
      // Bisa jadi port 3000 ternyata sudah dipakai server yang lambat merespons.
      if (await serverReachable(baseUrl, 5000)) {
        await unregister();
        return;
      }
      throw new Error(`\`npm run dev\` gagal dijalankan (${exitInfo}).\n${errTail}`.trim());
    }
    await sleep(500);
  }
  throw new Error(`Server tidak siap dalam 120 detik.\n${errTail}`.trim());
}

async function fetchThemes(baseUrl) {
  const res = await fetch(`${baseUrl}/api/voxel-themes`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`GET /api/voxel-themes → HTTP ${res.status}`);
  return await res.json();
}

function atlasStatusLabel(t) {
  if (!t.hasBakedAtlas) return yellow('belum ada atlas');
  if (t.atlasUpToDate) return green('up-to-date ✓');
  const reasons = {
    missing: 'file atlas hilang',
    outdated_schema: 'schema lama',
    theme_modified: 'aset berubah',
    bake_settings_changed: 'setting bake berubah',
    incomplete: 'atlas belum lengkap',
  };
  const reason = reasons[t.atlasStatusReason] || t.atlasStatusReason || 'stale';
  return yellow(`perlu re-bake (${reason})`);
}

function printThemeList(themesPayload) {
  const themes = themesPayload.themes ?? [];
  console.log(bold('\nDaftar tema:'));
  for (const t of themes) {
    const active = t.id === themesPayload.activeThemeId ? green(' ● aktif') : '';
    const count = t.entryCount ? dim(` · ${t.entryCount} aset`) : '';
    console.log(
      `  ${bold(t.name || t.id)} ${dim(`(${t.id})`)}${active}${count} — ${atlasStatusLabel(t)}`,
    );
  }
  console.log('');
}

// ---------------------------------------------------------------- Chromium / CDP
function findChromeExecutable() {
  const home = os.homedir();
  const candidates = [];
  if (process.env.CHROME_PATH) candidates.push(process.env.CHROME_PATH);
  if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    );
  } else if (process.platform === 'win32') {
    candidates.push(
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    );
  } else {
    candidates.push(
      '/opt/google/chrome/chrome',
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/snap/bin/chromium',
      '/usr/bin/microsoft-edge',
    );
  }
  // Playwright cache (chromium penuh lebih dulu, baru headless shell).
  const pwDir = path.join(home, '.cache', 'ms-playwright');
  try {
    const dirs = fs
      .readdirSync(pwDir)
      .filter((d) => /^chromium-\d+$/.test(d))
      .sort()
      .reverse();
    for (const d of dirs) {
      candidates.push(path.join(pwDir, d, 'chrome-linux64', 'chrome'));
      candidates.push(path.join(pwDir, d, 'chrome-linux', 'chrome'));
    }
    const shells = fs
      .readdirSync(pwDir)
      .filter((d) => /^chromium_headless_shell-\d+$/.test(d))
      .sort()
      .reverse();
    for (const d of shells) {
      candidates.push(
        path.join(pwDir, d, 'chrome-headless-shell-linux64', 'chrome-headless-shell'),
      );
    }
  } catch {
    /* cache tidak ada */
  }
  for (const c of candidates) {
    try {
      if (c && fs.existsSync(c)) return c;
    } catch {
      /* ignore */
    }
  }
  throw new Error(
    'Chromium/Chrome tidak ditemukan. Set CHROME_PATH=/path/ke/chrome atau install Chromium.',
  );
}

class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
  }

  connect() {
    return new Promise((resolve, reject) => {
      if (typeof WebSocket === 'undefined') {
        reject(new Error('Node.js ini tidak punya WebSocket global (butuh Node 22+).'));
        return;
      }
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      const timer = setTimeout(() => {
        reject(new Error('Timeout konek ke WebSocket DevTools Chrome'));
      }, 20_000);
      ws.addEventListener('open', () => {
        clearTimeout(timer);
        resolve();
      });
      ws.addEventListener('error', (ev) => {
        clearTimeout(timer);
        reject(new Error(`WebSocket DevTools error: ${ev?.message || 'unknown'}`));
      });
      ws.addEventListener('message', (ev) => {
        let msg;
        try {
          msg = JSON.parse(typeof ev.data === 'string' ? ev.data : String(ev.data));
        } catch {
          return;
        }
        if (msg.id) {
          const p = this.pending.get(msg.id);
          if (!p) return;
          this.pending.delete(msg.id);
          if (msg.error) p.reject(new Error(`${msg.error.message || 'CDP error'}`));
          else p.resolve(msg.result ?? {});
          return;
        }
        if (msg.method) {
          const arr = this.listeners.get(msg.method);
          if (arr) {
            for (const fn of arr) {
              try {
                fn(msg.params ?? {});
              } catch {
                /* ignore */
              }
            }
          }
        }
      });
      ws.addEventListener('close', () => {
        for (const p of this.pending.values()) {
          p.reject(new Error('Koneksi DevTools Chrome terputus'));
        }
        this.pending.clear();
      });
    });
  }

  on(method, fn) {
    let arr = this.listeners.get(method);
    if (!arr) {
      arr = [];
      this.listeners.set(method, arr);
    }
    arr.push(fn);
    return () => {
      const cur = this.listeners.get(method);
      if (!cur) return;
      const i = cur.indexOf(fn);
      if (i >= 0) cur.splice(i, 1);
    };
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== 1) {
        reject(new Error(`WebSocket belum terbuka untuk ${method}`));
        return;
      }
      const id = this.nextId++;
      this.pending.set(id, { resolve, reject });
      try {
        this.ws.send(JSON.stringify({ id, method, params }));
      } catch (err) {
        this.pending.delete(id);
        reject(err);
      }
    });
  }

  close() {
    try {
      this.ws?.close();
    } catch {
      /* ignore */
    }
  }
}

async function launchChrome({ baseUrl, angle = 'gl' }) {
  const chromePath = findChromeExecutable();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'battle2-atlas-bake-'));
  const args = [
    '--headless',
    '--ozone-platform=headless',
    '--hide-scrollbars',
    '--mute-audio',
    '--no-first-run',
    '--no-default-browser-check',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--disable-background-networking',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    '--ignore-gpu-blocklist',
    '--enable-webgl',
    '--use-gl=angle',
    `--use-angle=${angle}`,
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ];
  const child = spawn(chromePath, args, {
    detached: process.platform !== 'win32',
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let stderrTail = '';
  child.stderr?.on('data', (d) => {
    stderrTail = (stderrTail + d.toString()).slice(-4000);
  });

  const cleanupBrowser = async () => {
    try {
      if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGTERM');
      else child.kill('SIGTERM');
    } catch {
      /* ignore */
    }
    await sleep(300);
    try {
      if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGKILL');
      else child.kill('SIGKILL');
    } catch {
      /* already dead */
    }
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  };
  const unregisterBrowserCleanup = registerCleanup(cleanupBrowser);

  // Tunggu Chrome menulis port DevTools.
  const portFile = path.join(userDataDir, 'DevToolsActivePort');
  let port = 0;
  const start = Date.now();
  while (Date.now() - start < 30_000) {
    if (fs.existsSync(portFile)) {
      const raw = fs.readFileSync(portFile, 'utf8').trim().split(/\r?\n/);
      const p = Number(raw[0]);
      if (Number.isFinite(p) && p > 0) {
        port = p;
        break;
      }
    }
    if (child.exitCode !== null) {
      throw new Error(
        `Chrome gagal start (kode ${child.exitCode}).\n${stderrTail}`.trim(),
      );
    }
    await sleep(100);
  }
  if (!port) throw new Error(`Chrome tidak membuka port DevTools.\n${stderrTail}`.trim());

  // Ambil target page.
  let pageTarget = null;
  const targetStart = Date.now();
  while (Date.now() - targetStart < 15_000) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await res.json();
      pageTarget = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (pageTarget) break;
    } catch {
      /* coba lagi */
    }
    await sleep(150);
  }
  if (!pageTarget) throw new Error('Tidak menemukan tab Chrome untuk CDP.');

  const cdp = new CdpClient(pageTarget.webSocketDebuggerUrl);
  await cdp.connect();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Page.navigate', { url: `${baseUrl}/atlas-inspector.html` });
  // Tunggu dokumen selesai dimuat.
  const navStart = Date.now();
  while (Date.now() - navStart < 30_000) {
    try {
      const val = await evaluateCdp(cdp, 'document.readyState');
      if (val === 'complete') break;
    } catch {
      /* belum siap */
    }
    await sleep(150);
  }

  // Binding progress sekali saja; handler bisa diganti tiap bake.
  await cdp.send('Runtime.addBinding', { name: '__bakeProgress' });
  let progressHandler = null;
  cdp.on('Runtime.bindingCalled', (params) => {
    if (params?.name !== '__bakeProgress' || !progressHandler) return;
    try {
      const p = JSON.parse(String(params.payload ?? '{}'));
      if (typeof p.done === 'number' && typeof p.total === 'number') progressHandler(p);
    } catch {
      /* ignore payload rusak */
    }
  });

  return {
    cdp,
    setProgressHandler(fn) {
      progressHandler = fn;
    },
    async close() {
      cdp.close();
      await cleanupBrowser();
      unregisterBrowserCleanup();
    },
  };
}

async function evaluateCdp(cdp, expression) {
  const res = await cdp.send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
    userGesture: true,
  });
  if (res.exceptionDetails) {
    const d = res.exceptionDetails;
    const desc = d.exception?.description || d.exception?.value || d.text || 'eval error';
    throw new Error(String(desc));
  }
  return res.result?.value;
}

async function probeWebGL(cdp) {
  return await evaluateCdp(
    cdp,
    `(() => {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2') || c.getContext('webgl');
      if (!gl) return { ok: false, error: 'WebGL tidak tersedia' };
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      const vendor = ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR);
      return {
        ok: true,
        webgl2: typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext,
        renderer: String(renderer || ''),
        vendor: String(vendor || ''),
      };
    })()`,
  );
}

// ---------------------------------------------------------------- bake 1 aset (test)
function buildAssetShadowExpression(registryId, anim, ppv, usePT) {
  return `(async () => {
    const voxel = await import('/src/engine/voxel.ts');
    const ch = voxel.buildAssetById(${JSON.stringify(registryId)});
    if (!ch) throw new Error('Aset tidak dikenal: ' + ${JSON.stringify(registryId)});
    let canvas;
    if (${usePT ? 'true' : 'false'}) {
      const pt = voxel.getSharedPTRenderer();
      if (!pt) throw new Error('PT renderer tidak tersedia');
      const baked = await voxel.bakeSpritesheetNativePT(ch, {
        angles: [2],
        anims: [${JSON.stringify(anim)}],
        framesPerClip: 1,
        clipFrames: { [${JSON.stringify(anim)}]: 1 },
        pxPerVoxel: ${ppv},
        groundShadow: true,
        groundShadowMode: 'shadowOnly',
      }, pt);
      canvas = baked.canvas;
    } else {
      const sheet = voxel.bakeGroundShadowSheet(ch, {
        angles: [2],
        pxPerVoxel: ${ppv},
        anim: ${JSON.stringify(anim)},
        frame: 0,
      });
      canvas = sheet.canvas;
    }
    const pad = 12;
    const bg = document.createElement('canvas');
    bg.width = canvas.width + pad * 2;
    bg.height = canvas.height + pad * 2;
    const ctx = bg.getContext('2d');
    ctx.fillStyle = '#7aa25c'; // rumput, biar ring kontak kelihatan
    ctx.fillRect(0, 0, bg.width, bg.height);
    ctx.drawImage(canvas, pad, pad);
    return { dataUrl: bg.toDataURL('image/png'), w: bg.width, h: bg.height, frames: 1 };
  })()`;
}

function buildAssetAtlasExpression(registryId) {
  return `(async () => {
    const voxel = await import('/src/engine/voxel.ts');
    const vt = await import('/src/lib/voxelThemes.ts');
    const out = await voxel.bakeDefaultThemeAtlas(
      1.0,
      [],
      () => {},
      undefined,
      undefined,
      { fullBake: true, onlyRegistryIds: [${JSON.stringify(registryId)}], confirmIncremental: () => true },
    );
    return { dataUrl: out.canvas.toDataURL('image/png'), w: out.canvas.width, h: out.canvas.height, rects: Object.keys(out.manifest.rects).length };
  })()`;
}

async function runOneAsset(browser, opts) {
  if (opts.atlas) {
    console.log(`\n▶ Bake atlas 1 aset: ${bold(opts.asset)} (pipeline full bake, dengan kontak band)`);
    const res = await evaluateCdp(browser.cdp, buildAssetAtlasExpression(opts.asset));
    const out = opts.out || `/tmp/bake-atlas-${opts.asset.replace(/[^a-z0-9_.-]/gi, '_')}.png`;
    const b64 = String(res.dataUrl).split(',')[1] || '';
    fs.writeFileSync(out, Buffer.from(b64, 'base64'));
    console.log(`✔ ${res.w}×${res.h} px, ${res.rects} rect -> ${bold(out)} (crop manual area aset untuk inspeksi)`);
    return;
  }
  console.log(`\n▶ Bake bayangan 1 aset: ${bold(opts.asset)} ${dim(`(anim=${opts.anim}, ppv=${opts.ppv}${opts.pt ? ', PT' : ''})`)}`);
  const res = await evaluateCdp(browser.cdp, buildAssetShadowExpression(opts.asset, opts.anim, opts.ppv, !!opts.pt));
  const out = opts.out || `/tmp/bake-shadow-${opts.asset.replace(/[^a-z0-9_.-]/gi, '_')}-${opts.anim}.png`;
  const b64 = String(res.dataUrl).split(',')[1] || '';
  fs.writeFileSync(out, Buffer.from(b64, 'base64'));
  console.log(`✔ ${res.w}×${res.h} px, ${res.frames} frame -> ${bold(out)}`);
}

// ---------------------------------------------------------------- bake
function buildBakeExpression(themeId) {
  return `(async () => {
    const themeId = ${JSON.stringify(themeId)};
    try { if (typeof window.__bakeProgress !== 'function') window.__bakeProgress = () => {}; } catch (e) {}
    const voxel = await import('/src/engine/voxel.ts');
    const vt = await import('/src/lib/voxelThemes.ts');
    const data = await vt.fetchServerVoxelTheme(themeId);
    if (!data || !Array.isArray(data.entries) || data.entries.length === 0) {
      throw new Error('Tema tidak punya entries: ' + themeId);
    }
    const bakeSettings = data.bakeSettings ?? data.textConfig?.bakeSettings;
    const ptBakeSettings = data.ptBakeSettings ?? data.textConfig?.ptBakeSettings;
    const palette = vt.normalizeThemeTerrainPalette(
      vt.resolveThemeTerrainPalette({
        id: themeId,
        name: data.name ?? themeId,
        terrainPalette: data.terrainPalette,
      }),
    );
    const out = await voxel.bakeDefaultThemeAtlas(
      1.0,
      data.entries,
      (done, total, name) => {
        try {
          window.__bakeProgress(JSON.stringify({ done, total, name }));
        } catch (e) {}
      },
      bakeSettings,
      data.updatedAt,
      {
        fullBake: true,
        cacheScope: themeId,
        ptSettings: ptBakeSettings,
        terrainPalette: palette,
        confirmIncremental: () => true,
      },
    );
    const webpDataUrl = out.canvas.toDataURL('image/webp', 0.9);
    const shadowWebpDataUrl = out.shadowCanvas ? out.shadowCanvas.toDataURL('image/webp', 0.9) : null;
    const putRes = await fetch('/api/voxel-themes/' + encodeURIComponent(themeId) + '/atlas', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        manifest: out.manifest,
        webpDataUrl,
        ...(shadowWebpDataUrl ? { shadowWebpDataUrl } : {}),
        activate: false,
      }),
    });
    const putText = await putRes.text();
    if (!putRes.ok) throw new Error('PUT atlas gagal ' + putRes.status + ': ' + putText);
    let putJson = {};
    try { putJson = JSON.parse(putText); } catch (e) {}
    const rects = out.manifest && out.manifest.rects ? out.manifest.rects : {};
    const keys = Object.keys(rects);
    return {
      ok: true,
      themeId,
      themeName: data.name ?? themeId,
      entryCount: data.entries.length,
      stats: out.stats || { baked: 0, cached: 0 },
      rectCount: keys.length,
      faunaRectCount: keys.filter((k) => k.includes('fauna_')).length,
      bytes: putJson.bytes || 0,
      shadowBytes: putJson.shadowBytes || 0,
      webpBytes: Math.round((webpDataUrl.length * 3) / 4),
      shadowWebpBytes: shadowWebpDataUrl ? Math.round((shadowWebpDataUrl.length * 3) / 4) : 0,
    };
  })()`;
}

async function runBake(browser, theme, baseUrl) {
  const progress = createProgressRenderer(theme);
  const start = Date.now();
  console.log(
    `\n▶ Full Bake ${bold(theme.name || theme.id)} ${dim(`(${theme.id})`)} — ${theme.entryCount ?? '?'} aset`,
  );
  try {
    browser.setProgressHandler((p) => progress.render(p));
    const result = await evaluateCdp(browser.cdp, buildBakeExpression(theme.id));
    progress.finish();
    const dur = fmtElapsed(start);
    console.log(
      `✔ Selesai ${bold(theme.name || theme.id)} ${dim(`(${theme.id})`)} dalam ${dur} — ` +
        `${result.stats?.baked ?? 0} sheet dibake, ${result.rectCount} rect, ` +
        `${result.faunaRectCount} fauna, WebP ${(result.webpBytes / 1048576).toFixed(1)} MB` +
        `${result.bytes ? ` (${(result.bytes / 1048576).toFixed(1)} MB terkirim)` : ''}`,
    );
    // Cek status server setelah publish.
    try {
      const after = await fetchThemes(baseUrl);
      const st = (after.themes ?? []).find((t) => t.id === theme.id);
      if (st) {
        console.log(`  Status atlas: ${atlasStatusLabel(st)}`);
        theme.atlasUpToDate = st.atlasUpToDate;
        theme.hasBakedAtlas = st.hasBakedAtlas;
        theme.atlasStatusReason = st.atlasStatusReason;
      }
    } catch {
      /* status check opsional */
    }
    return result;
  } catch (err) {
    progress.finish();
    console.log(`\n✖ Gagal Full Bake ${theme.id}: ${red(err instanceof Error ? err.message : String(err))}`);
    throw err;
  } finally {
    browser.setProgressHandler(null);
  }
}

function createProgressRenderer(theme) {
  const tty = Boolean(process.stdout.isTTY);
  const start = Date.now();
  let totalSeen = theme.entryCount ?? 0;
  const render = (p) => {
    totalSeen = p.total || totalSeen;
    const pct = totalSeen ? Math.min(100, Math.floor((p.done / totalSeen) * 100)) : 0;
    if (tty) {
      const width = 26;
      const filled = Math.round((width * pct) / 100);
      const bar = green('█'.repeat(filled)) + dim('░'.repeat(width - filled));
      const elapsed = fmtElapsed(start);
      const line = `  ${bar} ${String(p.done).padStart(2)}/${totalSeen} ${String(pct).padStart(3)}% ${dim('·')} ${elapsed} ${dim('·')} ${p.name || ''}`;
      process.stdout.write(`\r\x1b[2K${line}`);
    } else {
      console.log(`[${p.done}/${totalSeen}] ${p.name || ''}`);
    }
  };
  const finish = () => {
    if (tty) process.stdout.write('\r\x1b[2K');
  };
  return { render, finish };
}

// ---------------------------------------------------------------- interactive menu
let keypressReady = false;
function prepareKeypress() {
  if (keypressReady || !process.stdin.isTTY) return;
  readline.emitKeypressEvents(process.stdin);
  keypressReady = true;
}

function chooseThemeTTY(themes, meta) {
  return new Promise((resolve) => {
    prepareKeypress();
    let idx = Math.max(
      0,
      themes.findIndex((t) => t.id === meta.activeThemeId),
    );
    let prevLines = 0;
    let settled = false;

    const draw = () => {
      const lines = [];
      lines.push('');
      lines.push(`  ${bold(cyan('Battle2 Atlas Baker'))} ${dim('· Full Bake 4096²')}`);
      lines.push(`  ${dim('Server:')} ${meta.baseUrl}   ${dim('GPU WebGL:')} ${meta.renderer}`);
      if (meta.software) {
        lines.push(`  ${yellow('⚠ WebGL software/SwiftShader terdeteksi — Full Bake akan sangat lambat.')}`);
        lines.push(`  ${dim('Gunakan GPU hardware atau coba --angle gl/vulkan.')}`);
      }
      lines.push('');
      for (let i = 0; i < themes.length; i++) {
        const t = themes[i];
        const sel = i === idx;
        const cursor = sel ? cyan('❯') : ' ';
        const name = sel ? bold(cyan(t.name || t.id)) : (t.name || t.id);
        const id = dim(`(${t.id})`);
        const active = t.id === meta.activeThemeId ? green(' ● aktif') : '';
        const count = dim(` · ${t.entryCount ?? '?'} aset`);
        lines.push(`  ${cursor} ${name} ${id}${count}${active}  ${atlasStatusLabel(t)}`);
      }
      lines.push('');
      lines.push(`  ${dim('↑/↓ atau j/k: pilih · Enter: Full Bake · q: keluar')}`);
      lines.push('');
      const out = lines.join('\n');
      if (prevLines > 0) process.stdout.write(`\x1b[${prevLines}A`);
      process.stdout.write('\x1b[J');
      process.stdout.write(out);
      prevLines = lines.length;
    };

    const cleanup = () => {
      process.stdin.removeListener('keypress', onKey);
      try {
        process.stdin.setRawMode(false);
      } catch {
        /* ignore */
      }
      process.stdin.pause();
      process.stdout.write('\x1b[?25h');
    };

    const onKey = (str, key) => {
      if (settled) return;
      const name = key?.name;
      if (name === 'up' || str === 'k') {
        idx = (idx - 1 + themes.length) % themes.length;
        draw();
      } else if (name === 'down' || str === 'j') {
        idx = (idx + 1) % themes.length;
        draw();
      } else if (name === 'return' || name === 'enter') {
        settled = true;
        cleanup();
        process.stdout.write('\n');
        resolve(themes[idx]);
      } else if (str === 'q' || name === 'escape' || (key?.ctrl && name === 'c')) {
        settled = true;
        cleanup();
        process.stdout.write('\n');
        resolve(null);
      }
    };

    process.stdout.write('\x1b[?25l');
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on('keypress', onKey);
    draw();
  });
}

function chooseThemePiped(themes, meta) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const close = () => {
      try {
        rl.close();
      } catch {
        /* ignore */
      }
    };
    console.log(bold('\nPilih tema untuk Full Bake:\n'));
    themes.forEach((t, i) => {
      const active = t.id === meta.activeThemeId ? green(' ● aktif') : '';
      console.log(
        `  ${String(i + 1).padStart(2)}. ${bold(t.name || t.id)} ${dim(`(${t.id})`)}${active} — ${atlasStatusLabel(t)}`,
      );
    });
    const ask = () => {
      rl.question('\nNomor tema (ketik q untuk keluar): ', (ans) => {
        const s = String(ans).trim().toLowerCase();
        if (s === 'q' || s === 'quit' || s === 'exit') {
          close();
          resolve(null);
          return;
        }
        const n = Number(s);
        if (Number.isInteger(n) && n >= 1 && n <= themes.length) {
          close();
          resolve(themes[n - 1]);
          return;
        }
        console.log(red('Pilihan tidak valid.'));
        ask();
      });
    };
    ask();
  });
}

async function chooseTheme(themes, meta) {
  if (process.stdin.isTTY) return await chooseThemeTTY(themes, meta);
  return await chooseThemePiped(themes, meta);
}

// ---------------------------------------------------------------- main
async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(HELP.trim());
    return 0;
  }

  await ensureServer(opts.url, { noServer: opts.noServer });

  if (opts.list) {
    const payload = await fetchThemes(opts.url);
    printThemeList(payload);
    return 0;
  }

  const browser = await launchChrome({ baseUrl: opts.url, angle: opts.angle });
  try {
    const gl = await probeWebGL(browser.cdp);
    if (!gl?.ok) throw new Error(gl?.error || 'WebGL tidak tersedia di Chromium');
    const software = /swiftshader|llvmpipe|software|basic render/i.test(gl.renderer || '');
    const rendererLabel = gl.renderer || gl.vendor || 'unknown';
    console.log(`GPU WebGL: ${rendererLabel}${gl.webgl2 ? ' (WebGL2)' : ''}`);
    if (software) {
      console.log(
        yellow(
          '⚠ Renderer software/SwiftShader terdeteksi — Full Bake akan sangat lambat. Disarankan GPU hardware (--angle gl).',
        ),
      );
    }

    if (opts.asset) {
      await runOneAsset(browser, opts);
      return 0;
    }

    if (opts.probe) {
      // Cek jalur progress binding CDP.
      let bindingEvents = 0;
      browser.setProgressHandler(() => {
        bindingEvents++;
      });
      const bindingFn = await evaluateCdp(
        browser.cdp,
        `(() => {
          if (typeof window.__bakeProgress !== 'function') return false;
          window.__bakeProgress(JSON.stringify({ done: 0, total: 1, name: 'probe' }));
          return true;
        })()`,
      );
      await sleep(120);
      browser.setProgressHandler(null);
      console.log(
        `Progress binding: ${bindingFn && bindingEvents > 0 ? green('OK') : yellow('tidak tersedia (progress hanya per aset di log)')}`,
      );

      const payload = await fetchThemes(opts.url);
      const themes = payload.themes ?? [];
      if (opts.theme) {
        const t = themes.find((x) => x.id === opts.theme);
        if (!t) throw new Error(`Tema tidak ditemukan: ${opts.theme}`);
        const info = await evaluateCdp(
          browser.cdp,
          `(async () => {
            const vt = await import('/src/lib/voxelThemes.ts');
            const data = await vt.fetchServerVoxelTheme(${JSON.stringify(opts.theme)});
            const fauna = (data.entries || []).filter((e) => String(e.registryId || '').startsWith('fauna.'));
            return {
              name: data.name,
              entries: (data.entries || []).length,
              fauna: fauna.length,
              faunaWithWalk: fauna.filter((e) => e.character && e.character.animations && e.character.animations.walk).length,
              v4: fauna.filter((e) => e.character && e.character.__v4).length,
              bakeSettings: Boolean(data.bakeSettings),
              ptSettings: Boolean(data.ptBakeSettings),
            };
          })()`,
        );
        console.log(`Probe tema ${t.id}: ${JSON.stringify(info)}`);
      } else {
        printThemeList(payload);
      }
      console.log(dim('Probe selesai — tidak ada bake yang dijalankan.'));
      return 0;
    }

    if (opts.theme) {
      const payload = await fetchThemes(opts.url);
      const theme = (payload.themes ?? []).find((t) => t.id === opts.theme);
      if (!theme) throw new Error(`Tema tidak ditemukan: ${opts.theme}`);
      await runBake(browser, theme, opts.url);
      return 0;
    }

    // Menu interaktif (TTY) atau pilihan bernomor (non-TTY).
    for (;;) {
      const payload = await fetchThemes(opts.url);
      const themes = payload.themes ?? [];
      if (!themes.length) throw new Error('Daftar tema kosong.');
      const meta = {
        baseUrl: opts.url,
        activeThemeId: payload.activeThemeId,
        renderer: rendererLabel,
        software,
      };
      const chosen = await chooseTheme(themes, meta);
      if (!chosen) return 0;
      try {
        await runBake(browser, chosen, opts.url);
      } catch {
        if (!process.stdin.isTTY || opts.theme) return 1;
        // Di menu TTY: tampilkan error lalu kembali ke menu.
      }
      if (!process.stdin.isTTY) return 0;
    }
  } finally {
    await browser.close();
  }
}

main()
  .then((code) => shutdown(typeof code === 'number' ? code : 0))
  .catch(async (err) => {
    console.error(red(`\n✖ ${err instanceof Error ? err.message : String(err)}`));
    await shutdown(1);
  });
