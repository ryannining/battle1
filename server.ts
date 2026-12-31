import { spawn } from 'child_process';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs/promises';
import http from 'http';
import os from 'os';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? 3000);

interface RoomPlayer {
  clientId: string;
  name: string;
  factionId: string;
  side: 'attacker' | 'defender';
  ready: boolean;
  resources: Record<string, number>;
}

interface TradeOffer {
  id: string;
  fromPlayer: string;
  fromFaction: string;
  offerResource: string;
  offerAmount: number;
  requestResource: string;
  requestAmount: number;
  status: 'open' | 'accepted' | 'cancelled';
  createdAt: number;
}

interface ServerRoom {
  roomCode: string;
  mode: 'pvp_siege' | 'coop_campaign';
  hostId: string;
  status: 'lobby' | 'playing';
  fortressMapId: string;
  weather: string;
  timeOfDay: string;
  players: RoomPlayer[];
  chat: { id: string; sender: string; text: string; time: string }[];
  trades: TradeOffer[];
}

const rooms = new Map<string, ServerRoom>();
const clientRooms = new Map<WebSocket, { clientId: string; roomCode: string }>();

function generateRoomCode(): string {
  const prefixes = ['HAN', 'SHU', 'WEI', 'WUQ', 'LUO'];
  const p = prefixes[Math.floor(Math.random() * prefixes.length)];
  const n = Math.floor(100 + Math.random() * 899);
  return `${p}${n}`;
}

function broadcastRoom(wss: WebSocketServer, roomCode: string, payload: unknown) {
  const msg = JSON.stringify(payload);
  wss.clients.forEach((client) => {
    const meta = clientRooms.get(client);
    if (client.readyState === WebSocket.OPEN && meta?.roomCode === roomCode) {
      client.send(msg);
    }
  });
}

const THEMES_DIR = path.resolve(__dirname, 'data', 'voxel-themes');
const META_FILE = path.resolve(THEMES_DIR, '_meta.json');

function sanitizeThemeId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
  if (!normalized || normalized === '_meta' || normalized === '.' || normalized === '..') return null;
  if (!/^[a-z0-9][a-z0-9_-]{0,47}$/.test(normalized)) return null;
  return normalized;
}

function resolveThemePath(id: string): string | null {
  const safeId = sanitizeThemeId(id);
  if (!safeId) return null;
  const resolved = path.resolve(THEMES_DIR, `${safeId}.json`);
  if (!resolved.startsWith(THEMES_DIR + path.sep)) return null;
  return resolved;
}

function resolveThemeAtlasPaths(id: string): { jsonPath: string; webpPath: string; pngPath: string; shadowWebpPath: string } | null {
  const safeId = sanitizeThemeId(id);
  if (!safeId) return null;
  const jsonPath = path.resolve(THEMES_DIR, `${safeId}.atlas.json`);
  const webpPath = path.resolve(THEMES_DIR, `${safeId}.atlas.webp`);
  const pngPath = path.resolve(THEMES_DIR, `${safeId}.atlas.png`);
  const shadowWebpPath = path.resolve(THEMES_DIR, `${safeId}.shadow.webp`);
  if (
    !jsonPath.startsWith(THEMES_DIR + path.sep) ||
    !webpPath.startsWith(THEMES_DIR + path.sep) ||
    !pngPath.startsWith(THEMES_DIR + path.sep) ||
    !shadowWebpPath.startsWith(THEMES_DIR + path.sep)
  ) {
    return null;
  }
  return { jsonPath, webpPath, pngPath, shadowWebpPath };
}

interface StoredThemeMeta {
  activeThemeId: string;
  defaultBakeSettings?: Record<string, unknown>;
  defaultPtBakeSettings?: Record<string, unknown>;
  defaultUiTheme?: Record<string, unknown>;
  defaultTerrainPalette?: Record<string, unknown>;
  defaultUnitStats?: Record<string, unknown>;
  defaultProjectiles?: Record<string, unknown>;
  defaultImpactFx?: Record<string, unknown>;
  defaultTextConfig?: Record<string, unknown>;
  defaultUpdatedAt?: number;
  defaultAssetsUpdatedAt?: number;
}

interface StoredThemePayload {
  id: string;
  name: string;
  updatedAt: number;
  assetsUpdatedAt?: number;
  entriesHash?: string;
  entries: unknown[];
  textConfig?: Record<string, unknown>;
  projectiles?: Record<string, unknown>;
  impactFx?: Record<string, unknown>;
  bakeSettings?: Record<string, unknown>;
  ptBakeSettings?: Record<string, unknown>;
  music?: Record<string, unknown>;
  sfx?: Record<string, unknown>;
  factions?: unknown[];
  terrainPalette?: Record<string, unknown>;
  uiTheme?: Record<string, unknown>;
  unitStats?: Record<string, unknown>;
  format?: string;
  assetsV4?: unknown[];
}

function computeEntriesHash(entries: unknown[]): string {
  const canonical = entries.map((raw) => {
    const e = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    return {
      r: e.registryId ?? null,
      g: e.gameSlot ?? null,
      c: e.character ?? null,
      v: e.v4 ?? e.assetId ?? null,
      s: e.sheetDataUrl ?? null,
    };
  });
  return crypto.createHash('sha1').update(JSON.stringify(canonical)).digest('hex');
}

function normServerBake(b?: Record<string, unknown>) {
  return {
    sunIntensity: typeof b?.sunIntensity === 'number' ? Math.round(b.sunIntensity * 100) / 100 : 1,
    ambientIntensity: typeof b?.ambientIntensity === 'number' ? Math.round(b.ambientIntensity * 100) / 100 : 1,
    aoRays: typeof b?.aoRays === 'number' ? Math.round(b.aoRays) : 5,
    maxSupersample: typeof b?.maxSupersample === 'number' ? Math.round(b.maxSupersample) : 3,
    sharpen: typeof b?.sharpen === 'boolean' ? b.sharpen : false,
    gamma: typeof b?.gamma === 'number' ? Math.round(b.gamma * 100) / 100 : 1,
    sunAzimuth: typeof b?.sunAzimuth === 'number' ? Math.round(b.sunAzimuth) : 151,
    sunElevation: typeof b?.sunElevation === 'number' ? Math.round(b.sunElevation) : 58,
    ruinHeightRatio: typeof b?.ruinHeightRatio === 'number' ? Math.round(b.ruinHeightRatio * 100) / 100 : 0.34,
    wallRuinHeightRatio: typeof b?.wallRuinHeightRatio === 'number' ? Math.round(b.wallRuinHeightRatio * 100) / 100 : 0.22,
    ruinSpread: typeof b?.ruinSpread === 'number' ? Math.round(b.ruinSpread * 100) / 100 : 0.16,
    ruinScorch: typeof b?.ruinScorch === 'number' ? Math.round(b.ruinScorch * 100) / 100 : 0.35,
    floraCropVox: typeof b?.floraCropVox === 'number' ? Math.max(0, Math.min(8, Math.round(b.floraCropVox))) : 2,
  };
}

function serverBakeEqual(a?: Record<string, unknown>, b?: Record<string, unknown>): boolean {
  return JSON.stringify(normServerBake(a)) === JSON.stringify(normServerBake(b));
}

function normServerPt(p?: Record<string, unknown>) {
  return {
    renderer: p?.renderer === 'canvas2d' ? 'canvas2d' : 'webgl2',
    aoRays: typeof p?.aoRays === 'number' ? Math.round(p.aoRays) : 4,
    bounces: typeof p?.bounces === 'number' ? Math.round(p.bounces) : 2,
    samples: typeof p?.samples === 'number' ? Math.round(p.samples) : 1,
    shadows: typeof p?.shadows === 'boolean' ? p.shadows : true,
  };
}

function serverPtEqual(a?: Record<string, unknown>, b?: Record<string, unknown>): boolean {
  return JSON.stringify(normServerPt(a)) === JSON.stringify(normServerPt(b));
}

async function ensureThemesDir() {
  await fs.mkdir(THEMES_DIR, { recursive: true });
}

async function readThemeMeta(): Promise<StoredThemeMeta> {
  try {
    const raw = await fs.readFile(META_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredThemeMeta>;
    const active = sanitizeThemeId(parsed.activeThemeId) ?? 'default';
    return {
      activeThemeId: active,
      ...(parsed.defaultBakeSettings && typeof parsed.defaultBakeSettings === 'object'
        ? { defaultBakeSettings: parsed.defaultBakeSettings }
        : {}),
      ...(parsed.defaultPtBakeSettings && typeof parsed.defaultPtBakeSettings === 'object'
        ? { defaultPtBakeSettings: parsed.defaultPtBakeSettings }
        : {}),
      ...(parsed.defaultUiTheme && typeof parsed.defaultUiTheme === 'object'
        ? { defaultUiTheme: parsed.defaultUiTheme }
        : {}),
      ...(parsed.defaultTerrainPalette && typeof parsed.defaultTerrainPalette === 'object'
        ? { defaultTerrainPalette: parsed.defaultTerrainPalette }
        : {}),
      ...(parsed.defaultUnitStats && typeof parsed.defaultUnitStats === 'object'
        ? { defaultUnitStats: parsed.defaultUnitStats }
        : {}),
      ...(parsed.defaultProjectiles && typeof parsed.defaultProjectiles === 'object'
        ? { defaultProjectiles: parsed.defaultProjectiles }
        : {}),
      ...(parsed.defaultImpactFx && typeof parsed.defaultImpactFx === 'object'
        ? { defaultImpactFx: parsed.defaultImpactFx }
        : {}),
      ...(parsed.defaultTextConfig && typeof parsed.defaultTextConfig === 'object'
        ? { defaultTextConfig: parsed.defaultTextConfig }
        : {}),
      ...(typeof parsed.defaultUpdatedAt === 'number' ? { defaultUpdatedAt: parsed.defaultUpdatedAt } : {}),
      ...(typeof parsed.defaultAssetsUpdatedAt === 'number' ? { defaultAssetsUpdatedAt: parsed.defaultAssetsUpdatedAt } : {}),
    };
  } catch {
    return { activeThemeId: 'default' };
  }
}

async function writeThemeMeta(meta: StoredThemeMeta): Promise<void> {
  await ensureThemesDir();
  const prev = await readThemeMeta();
  const next: StoredThemeMeta = {
    activeThemeId: meta.activeThemeId,
    ...(meta.defaultBakeSettings ?? prev.defaultBakeSettings
      ? { defaultBakeSettings: meta.defaultBakeSettings ?? prev.defaultBakeSettings }
      : {}),
    ...(meta.defaultPtBakeSettings ?? prev.defaultPtBakeSettings
      ? { defaultPtBakeSettings: meta.defaultPtBakeSettings ?? prev.defaultPtBakeSettings }
      : {}),
    ...(meta.defaultUiTheme ?? prev.defaultUiTheme
      ? { defaultUiTheme: meta.defaultUiTheme ?? prev.defaultUiTheme }
      : {}),
    ...(meta.defaultTerrainPalette ?? prev.defaultTerrainPalette
      ? { defaultTerrainPalette: meta.defaultTerrainPalette ?? prev.defaultTerrainPalette }
      : {}),
    ...(meta.defaultUnitStats ?? prev.defaultUnitStats
      ? { defaultUnitStats: meta.defaultUnitStats ?? prev.defaultUnitStats }
      : {}),
    ...(meta.defaultProjectiles ?? prev.defaultProjectiles
      ? { defaultProjectiles: meta.defaultProjectiles ?? prev.defaultProjectiles }
      : {}),
    ...(meta.defaultImpactFx ?? prev.defaultImpactFx
      ? { defaultImpactFx: meta.defaultImpactFx ?? prev.defaultImpactFx }
      : {}),
    ...(meta.defaultTextConfig ?? prev.defaultTextConfig
      ? { defaultTextConfig: meta.defaultTextConfig ?? prev.defaultTextConfig }
      : {}),
    ...(typeof (meta.defaultUpdatedAt ?? prev.defaultUpdatedAt) === 'number'
      ? { defaultUpdatedAt: meta.defaultUpdatedAt ?? prev.defaultUpdatedAt }
      : {}),
    ...(typeof (meta.defaultAssetsUpdatedAt ?? prev.defaultAssetsUpdatedAt) === 'number'
      ? { defaultAssetsUpdatedAt: meta.defaultAssetsUpdatedAt ?? prev.defaultAssetsUpdatedAt }
      : {}),
  };
  await fs.writeFile(META_FILE, JSON.stringify(next, null, 2), 'utf8');
}

async function readThemeFile(id: string): Promise<StoredThemePayload | null> {
  const filePath = resolveThemePath(id);
  if (!filePath) return null;
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredThemePayload>;
    return {
      id,
      name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.slice(0, 64) : id,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
      ...(typeof parsed.assetsUpdatedAt === 'number' ? { assetsUpdatedAt: parsed.assetsUpdatedAt } : {}),
      ...(typeof parsed.entriesHash === 'string' ? { entriesHash: parsed.entriesHash } : {}),
      entries: Array.isArray(parsed.entries) ? parsed.entries : [],
      ...(parsed.textConfig && typeof parsed.textConfig === 'object' ? { textConfig: parsed.textConfig } : {}),
      ...(parsed.projectiles && typeof parsed.projectiles === 'object' ? { projectiles: parsed.projectiles } : {}),
      ...(parsed.impactFx && typeof parsed.impactFx === 'object' ? { impactFx: parsed.impactFx } : {}),
      ...(parsed.bakeSettings && typeof parsed.bakeSettings === 'object' ? { bakeSettings: parsed.bakeSettings } : {}),
      ...(parsed.ptBakeSettings && typeof parsed.ptBakeSettings === 'object' ? { ptBakeSettings: parsed.ptBakeSettings } : {}),
      ...(parsed.music && typeof parsed.music === 'object' ? { music: parsed.music } : {}),
      ...(parsed.sfx && typeof parsed.sfx === 'object' ? { sfx: parsed.sfx } : {}),
      ...(Array.isArray(parsed.factions) ? { factions: parsed.factions } : {}),
      ...(parsed.terrainPalette && typeof parsed.terrainPalette === 'object' ? { terrainPalette: parsed.terrainPalette } : {}),
      ...(parsed.uiTheme && typeof parsed.uiTheme === 'object' ? { uiTheme: parsed.uiTheme } : {}),
      ...(parsed.unitStats && typeof parsed.unitStats === 'object' ? { unitStats: parsed.unitStats } : {}),
      ...(typeof parsed.format === 'string' ? { format: parsed.format } : {}),
      ...(Array.isArray(parsed.assetsV4) ? { assetsV4: parsed.assetsV4 } : {}),
    };
  } catch {
    return null;
  }
}

interface BakedAtlasManifestLike {
  measurements?: { unitFootprints?: Record<string, number> };
  runtime?: Record<string, unknown>;
}

async function readAtlasManifest(id: string): Promise<BakedAtlasManifestLike | null> {
  const atlasPaths = resolveThemeAtlasPaths(id);
  if (!atlasPaths) return null;
  try {
    const raw = await fs.readFile(atlasPaths.jsonPath, 'utf8');
    return JSON.parse(raw) as BakedAtlasManifestLike;
  } catch {
    return null;
  }
}

/** Sync non-pixel runtime fields (balance/text/ui/settings) into `<id>.atlas.json` if it exists. */
async function syncAtlasRuntimeFields(
  id: string,
  fields: Record<string, unknown>,
  themeUpdatedAt?: number,
): Promise<void> {
  const atlasPaths = resolveThemeAtlasPaths(id);
  if (!atlasPaths) return;
  try {
    const raw = await fs.readFile(atlasPaths.jsonPath, 'utf8');
    const man = JSON.parse(raw) as Record<string, unknown>;
    const rt = man.runtime && typeof man.runtime === 'object' && !Array.isArray(man.runtime)
      ? { ...(man.runtime as Record<string, unknown>), ...fields }
      : { ...fields };
    const nextMan: Record<string, unknown> = {
      ...man,
      ...(typeof themeUpdatedAt === 'number' ? { themeUpdatedAt } : {}),
      runtime: rt,
    };
    await writeJsonAtomic(atlasPaths.jsonPath, nextMan);
  } catch {
    // Atlas JSON does not exist yet or cannot be updated; ignore.
  }
}

/** Attach baked measurements/runtime data from atlas JSON to a theme API response. */
async function withBakedThemeData(
  id: string,
  theme: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const man = await readAtlasManifest(id);
  if (!man) return theme;
  const out: Record<string, unknown> = { ...theme };
  const fp = man.measurements?.unitFootprints;
  if (fp && Object.keys(fp).length > 0) out.unitFootprints = fp;
  const rt = man.runtime;
  if (rt && typeof rt === 'object') {
    if (!Array.isArray(out.entries) || out.entries.length === 0) {
      const runtimeEntries = (rt as { entries?: unknown }).entries;
      if (Array.isArray(runtimeEntries) && runtimeEntries.length > 0) out.entries = runtimeEntries;
    }
  }
  return out;
}

const _themeWriteQueues = new Map<string, Promise<void>>();
let _tmpSeq = 0;

/**
 * Serializes writes per file path and writes via temp file + atomic rename
 * so concurrent autosaves never interleave or leave trailing corrupt bytes.
 */
function writeJsonAtomic(filePath: string, data: unknown): Promise<void> {
  const prev = _themeWriteQueues.get(filePath) ?? Promise.resolve();
  const next = prev.catch(() => {}).then(async () => {
    const tmp = `${filePath}.${process.pid}.${++_tmpSeq}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
    await fs.rename(tmp, filePath);
  });
  _themeWriteQueues.set(filePath, next);
  return next;
}

const VALID_MUSIC_SLOTS = new Set(['menu', 'battle', 'victory', 'defeat']);

function resolveThemeMusicPath(id: string, slot: string, ext: 'ogg' | 'wav' | 'mp3'): string | null {
  const safeId = sanitizeThemeId(id);
  if (!safeId || !VALID_MUSIC_SLOTS.has(slot)) return null;
  const filePath = path.resolve(THEMES_DIR, `${safeId}.music.${slot}.${ext}`);
  if (!filePath.startsWith(THEMES_DIR + path.sep)) return null;
  return filePath;
}

/** Convert baked WAV bytes to OGG Vorbis (ffmpeg) and atomically replace outOggPath. */
async function saveOggFromWavBuffer(outOggPath: string, wavBuf: Buffer): Promise<void> {
  const tmpWav = `${outOggPath}.${process.pid}.${++_tmpSeq}.tmp.wav`;
  const tmpOgg = `${outOggPath}.${process.pid}.${++_tmpSeq}.tmp.ogg`;
  await fs.writeFile(tmpWav, wavBuf);
  try {
    await new Promise<void>((resolve, reject) => {
      const proc = spawn(
        'ffmpeg',
        ['-hide_banner', '-loglevel', 'error', '-y', '-i', tmpWav, '-c:a', 'libvorbis', '-q:a', '5', tmpOgg],
        { stdio: ['ignore', 'ignore', 'pipe'] },
      );
      let errText = '';
      proc.stderr?.on('data', (d: Buffer) => {
        errText += d.toString();
      });
      proc.on('error', (err) => reject(new Error(`ffmpeg tidak tersedia: ${err.message}`)));
      proc.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(errText.trim() || `ffmpeg exit ${code ?? '?'}`));
      });
    });
    await fs.rename(tmpOgg, outOggPath);
  } finally {
    await fs.unlink(tmpWav).catch(() => {});
    await fs.unlink(tmpOgg).catch(() => {});
  }
}

async function readThemeAtlasImage(id: string): Promise<{ buf: Buffer; mime: string } | null> {
  const atlasPaths = resolveThemeAtlasPaths(id);
  if (!atlasPaths) return null;
  try {
    return { buf: await fs.readFile(atlasPaths.webpPath), mime: 'image/webp' };
  } catch {
    // Legacy PNG fallback (before atlas bake switched to WebP).
    try {
      return { buf: await fs.readFile(atlasPaths.pngPath), mime: 'image/png' };
    } catch {
      return null;
    }
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '40mb' }));

  // CORS longgar khusus dev: izinkan alat debug eksternal (mis. atlas-inspector.html
  // yang dibuka via file:// atau vite :5173) memuat atlas dari server ini.
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', '*');
    if (req.method === 'OPTIONS') { res.sendStatus(204); return; }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeRooms: rooms.size });
  });

  // ---------------------------------------------------------------------------
  // Ryan 23 Des — LOG AI ke FILE: klien (SiegeBattleView) mengirim batch baris
  // telemetri keputusan AI, server append ke ai.txt di root repo dengan format:
  //   [YYYY-MM-DD HH:MM:SS] [t=123dtk] defender: REKRUT archer ...
  // Satu pertempuran = satu blok "===== SESI =====" supaya mudah dibaca/dikirim.
  // ---------------------------------------------------------------------------
  const aiLogSessions = new Set<string>();
  const AI_LOG_PATH = path.resolve(__dirname, 'ai.txt');
  app.post('/api/ai-log', async (req, res) => {
    try {
      const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId : '';
      const lines = Array.isArray(req.body?.lines) ? req.body.lines : [];
      const safeId = sessionId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || 'anon';
      const clean = lines
        .filter((l: unknown): l is string => typeof l === 'string')
        .slice(0, 400)
        .map((l: string) => l.replace(/[\r\n\t]+/g, ' ').slice(0, 400));
      if (clean.length === 0) {
        res.json({ ok: true, written: 0 });
        return;
      }
      let out = '';
      if (!aiLogSessions.has(safeId)) {
        aiLogSessions.add(safeId);
        out += `\n===== SESI ${safeId} | dibuka ${new Date().toISOString()} =====\n`;
      }
      const stamp = new Date().toISOString().replace('T', ' ').slice(0, 19);
      for (const line of clean) out += `[${stamp}] ${line}\n`;
      await fs.appendFile(AI_LOG_PATH, out, 'utf8');
      res.json({ ok: true, written: clean.length });
    } catch (err) {
      console.error('[ai-log] gagal menulis ai.txt:', err);
      res.status(500).json({ ok: false, error: 'write_failed' });
    }
  });

  app.get('/api/voxel-themes', async (_req, res) => {
    try {
      await ensureThemesDir();
      const meta = await readThemeMeta();
      const files = await fs.readdir(THEMES_DIR);
      const fileSet = new Set(files);
      const inspectAtlas = async (
        id: string,
        expectedAssetsUpdatedAt: number,
        expectedEntriesHash?: string,
        expectedBake?: Record<string, unknown>,
        expectedPtBake?: Record<string, unknown>,
      ): Promise<{
        hasBakedAtlas: boolean;
        atlasUpToDate: boolean;
        atlasStatusReason?: 'missing' | 'outdated_schema' | 'theme_modified' | 'bake_settings_changed' | 'incomplete';
      }> => {
        if (
          !fileSet.has(`${id}.atlas.json`) ||
          (!fileSet.has(`${id}.atlas.webp`) && !fileSet.has(`${id}.atlas.png`))
        ) {
          return { hasBakedAtlas: false, atlasUpToDate: false, atlasStatusReason: 'missing' };
        }
        try {
          const atlasPaths = resolveThemeAtlasPaths(id);
          if (!atlasPaths) return { hasBakedAtlas: false, atlasUpToDate: false, atlasStatusReason: 'missing' };
          const raw = await fs.readFile(atlasPaths.jsonPath, 'utf8');
          const man = JSON.parse(raw) as {
            schemaVersion?: number;
            themeUpdatedAt?: number;
            assetsUpdatedAt?: number;
            entriesHash?: string;
            bakeSettings?: Record<string, unknown>;
            ptBakeSettings?: Record<string, unknown>;
            rects?: Record<string, unknown>;
          };
          if (man?.schemaVersion !== 10) {
            return { hasBakedAtlas: true, atlasUpToDate: false, atlasStatusReason: 'outdated_schema' };
          }
          if (!man.rects || Object.keys(man.rects).length < 500) {
            return { hasBakedAtlas: true, atlasUpToDate: false, atlasStatusReason: 'incomplete' };
          }
          if (typeof man.entriesHash === 'string' && man.entriesHash.length > 0 && expectedEntriesHash) {
            if (man.entriesHash !== expectedEntriesHash) {
              return { hasBakedAtlas: true, atlasUpToDate: false, atlasStatusReason: 'theme_modified' };
            }
          } else {
            const atlasStamp = man.assetsUpdatedAt ?? man.themeUpdatedAt;
            if (expectedAssetsUpdatedAt > 0 && atlasStamp !== expectedAssetsUpdatedAt) {
              return { hasBakedAtlas: true, atlasUpToDate: false, atlasStatusReason: 'theme_modified' };
            }
          }
          if (expectedBake && !serverBakeEqual(man.bakeSettings, expectedBake)) {
            return { hasBakedAtlas: true, atlasUpToDate: false, atlasStatusReason: 'bake_settings_changed' };
          }
          if (man.ptBakeSettings && expectedPtBake && !serverPtEqual(man.ptBakeSettings, expectedPtBake)) {
            return { hasBakedAtlas: true, atlasUpToDate: false, atlasStatusReason: 'bake_settings_changed' };
          }
          return { hasBakedAtlas: true, atlasUpToDate: true };
        } catch {
          return { hasBakedAtlas: true, atlasUpToDate: false, atlasStatusReason: 'missing' };
        }
      };

      const map = new Map<
        string,
        {
          id: string;
          name: string;
          updatedAt: number;
          entryCount: number;
          builtin?: boolean;
          hasBakedAtlas?: boolean;
          atlasUpToDate?: boolean;
          atlasStatusReason?: 'missing' | 'outdated_schema' | 'theme_modified' | 'bake_settings_changed' | 'incomplete';
        }
      >();
      for (const f of files) {
        if (!f.endsWith('.json') || f === '_meta.json' || f.endsWith('.atlas.json')) continue;
        const id = sanitizeThemeId(f.slice(0, -5));
        if (!id) continue;
        const payload = await readThemeFile(id);
        if (!payload) continue;
        const tcBake = (payload.textConfig?.bakeSettings && typeof payload.textConfig.bakeSettings === 'object')
          ? (payload.textConfig.bakeSettings as Record<string, unknown>)
          : undefined;
        const tcPt = (payload.textConfig?.ptBakeSettings && typeof payload.textConfig.ptBakeSettings === 'object')
          ? (payload.textConfig.ptBakeSettings as Record<string, unknown>)
          : undefined;
        const entriesHash = payload.entriesHash ?? computeEntriesHash(payload.entries);
        const atlasInfo = await inspectAtlas(
          id,
          // Sama seperti default: stamp aset visual saja, tanpa fallback updatedAt.
          payload.assetsUpdatedAt ?? 0,
          entriesHash,
          payload.bakeSettings ?? tcBake,
          payload.ptBakeSettings ?? tcPt,
        );
        map.set(id, {
          id: payload.id,
          name: payload.name,
          updatedAt: payload.updatedAt,
          entryCount: payload.entries.length,
          ...atlasInfo,
        });
      }
      const activeThemeId = map.has(meta.activeThemeId)
        ? meta.activeThemeId
        : map.has('kerajaan_nobunaga')
          ? 'kerajaan_nobunaga'
          : (Array.from(map.keys())[0] ?? 'kerajaan_nobunaga');
      const themes = Array.from(map.values())
        .map((t) => ({
          ...t,
          musicSlots: ['menu', 'battle', 'victory', 'defeat'].filter(
            (slot) => fileSet.has(`${t.id}.music.${slot}.ogg`) || fileSet.has(`${t.id}.music.${slot}.wav`),
          ),
        }))
        .sort((a, b) => (a.id === 'kerajaan_nobunaga' ? -1 : b.id === 'kerajaan_nobunaga' ? 1 : a.updatedAt - b.updatedAt));
      return res.json({ activeThemeId, themes });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // ---------------------------------------------------------------------------
  // Build konfigurasi launch (ZIP siap itch.io): panel di halaman utama
  // memanggil POST /api/build-launch, lalu polling status, lalu unduh ZIP.
  // Skrip yang dijalankan: scripts/build-launch.sh (tema dipilih lewat arg/ENV).
  // ---------------------------------------------------------------------------
  const BUILD_ZIP_PATH = path.resolve(__dirname, 'battle2-launch.zip');
  interface LaunchBuildJob {
    id: string;
    status: 'running' | 'done' | 'error';
    startedAt: number;
    finishedAt?: number;
    themes: string[];
    activeThemeId: string;
    includeMusic: boolean;
    log: string[];
    error?: string;
    zipSize?: number;
  }
  let launchBuildJob: LaunchBuildJob | null = null;

  app.post('/api/build-launch', async (req, res) => {
    try {
      if (launchBuildJob?.status === 'running') {
        res.status(409).json({ error: 'Build masih berjalan. Tunggu sampai selesai.', job: launchBuildJob });
        return;
      }
      const rawThemes = Array.isArray(req.body?.themes) ? req.body.themes : [];
      const themes: string[] = [];
      for (const raw of rawThemes) {
        const id = sanitizeThemeId(raw);
        if (!id) {
          res.status(400).json({ error: `ID tema tidak valid: ${String(raw)}` });
          return;
        }
        if (themes.includes(id)) continue;
        for (const f of [`${id}.atlas.json`, `${id}.atlas.webp`]) {
          try {
            await fs.access(path.join(THEMES_DIR, f));
          } catch {
            res.status(400).json({ error: `Aset tema belum lengkap: data/voxel-themes/${f}` });
            return;
          }
        }
        themes.push(id);
      }
      if (themes.length === 0) {
        res.status(400).json({ error: 'Pilih minimal satu tema untuk di-include.' });
        return;
      }
      let activeThemeId = sanitizeThemeId(req.body?.activeThemeId) ?? themes[0];
      if (!themes.includes(activeThemeId)) activeThemeId = themes[0];
      const includeMusic = req.body?.includeMusic !== false;
      const job: LaunchBuildJob = {
        id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        status: 'running',
        startedAt: Date.now(),
        themes,
        activeThemeId,
        includeMusic,
        log: [],
      };
      launchBuildJob = job;
      const child = spawn('bash', ['scripts/build-launch.sh', ...themes], {
        cwd: __dirname,
        env: {
          ...process.env,
          LAUNCH_THEMES: themes.join(' '),
          LAUNCH_ACTIVE_THEME: activeThemeId,
          LAUNCH_INCLUDE_MUSIC: includeMusic ? '1' : '0',
          LAUNCH_ZIP: '1',
        },
      });
      const pushLog = (chunk: Buffer) => {
        for (const line of chunk.toString('utf8').split(/\r?\n/)) {
          if (!line.trim()) continue;
          job.log.push(line);
          if (job.log.length > 400) job.log.splice(0, job.log.length - 400);
        }
      };
      child.stdout.on('data', pushLog);
      child.stderr.on('data', pushLog);
      child.on('error', (err) => {
        job.status = 'error';
        job.error = err.message;
        job.finishedAt = Date.now();
      });
      child.on('close', (code) => {
        job.finishedAt = Date.now();
        if (code === 0) {
          void fs
            .stat(BUILD_ZIP_PATH)
            .then((st) => {
              job.zipSize = st.size;
              job.status = 'done';
            })
            .catch(() => {
              job.status = 'done';
            });
        } else {
          job.status = 'error';
          job.error = `scripts/build-launch.sh keluar dengan kode ${code ?? '?'}`;
        }
      });
      res.status(202).json({ job });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/build-launch/status', (_req, res) => {
    res.json({ job: launchBuildJob });
  });

  app.get('/api/build-launch/zip', (_req, res) => {
    res.download(BUILD_ZIP_PATH, 'battle2-launch.zip', (err) => {
      if (err && !res.headersSent) {
        res.status(404).json({ error: 'ZIP belum tersedia. Jalankan build dulu.' });
      }
    });
  });

  app.get('/api/voxel-themes/active', async (_req, res) => {
    try {
      const meta = await readThemeMeta();
      let theme = await readThemeFile(meta.activeThemeId);
      if (!theme && meta.activeThemeId !== 'kerajaan_nobunaga') {
        theme = await readThemeFile('kerajaan_nobunaga');
        if (theme) {
          await writeThemeMeta({ activeThemeId: theme.id });
        }
      }
      if (theme) {
        return res.json({
          activeThemeId: theme.id,
          theme: await withBakedThemeData(theme.id, theme as unknown as Record<string, unknown>),
        });
      }
      return res.status(404).json({ error: 'No active voxel theme found' });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/voxel-themes/:id', async (req, res) => {
    const id = sanitizeThemeId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid theme id' });
    const resolvedId = id === 'default' ? 'kerajaan_nobunaga' : id;
    const theme = (await readThemeFile(id)) ?? (resolvedId !== id ? await readThemeFile(resolvedId) : null);
    if (theme) {
      return res.json(await withBakedThemeData(theme.id, theme as unknown as Record<string, unknown>));
    }
    return res.status(404).json({ error: 'Theme not found' });
  });

  app.put('/api/voxel-themes/:id', async (req, res) => {
    const id = sanitizeThemeId(req.params.id);
    const filePath = id ? resolveThemePath(id) : null;
    if (!id || !filePath) return res.status(400).json({ error: 'Invalid theme id (use letters, numbers, - or _)' });
    const body = (req.body ?? {}) as { name?: unknown; entries?: unknown; textConfig?: unknown; projectiles?: unknown; impactFx?: unknown; bakeSettings?: unknown; ptBakeSettings?: unknown; music?: unknown; sfx?: unknown; factions?: unknown; terrainPalette?: unknown; uiTheme?: unknown; unitStats?: unknown; activate?: unknown };
    if (!Array.isArray(body.entries) || body.entries.length > 300) {
      return res.status(400).json({ error: 'entries must be an array (max 300)' });
    }
    const existing = await readThemeFile(id);
    const sanitizedEntries = body.entries.filter((e) => {
      if (!e || typeof e !== 'object') return false;
      const rec = e as Record<string, unknown>;
      return typeof rec.character === 'object' || typeof rec.v4 === 'object' || typeof rec.assetId === 'string';
    });
    const nextTextConfig =
      body.textConfig && typeof body.textConfig === 'object'
        ? (body.textConfig as Record<string, unknown>)
        : existing?.textConfig;
    const nextProjectiles =
      body.projectiles && typeof body.projectiles === 'object'
        ? (body.projectiles as Record<string, unknown>)
        : existing?.projectiles;
    const nextImpactFx =
      body.impactFx && typeof body.impactFx === 'object'
        ? (body.impactFx as Record<string, unknown>)
        : existing?.impactFx;
    const nextBakeSettings =
      body.bakeSettings && typeof body.bakeSettings === 'object' && !Array.isArray(body.bakeSettings)
        ? (body.bakeSettings as Record<string, unknown>)
        : existing?.bakeSettings;
    const nextPtBakeSettings =
      body.ptBakeSettings && typeof body.ptBakeSettings === 'object' && !Array.isArray(body.ptBakeSettings)
        ? (body.ptBakeSettings as Record<string, unknown>)
        : existing?.ptBakeSettings;
    const nextMusic =
      body.music && typeof body.music === 'object' && !Array.isArray(body.music)
        ? (body.music as Record<string, unknown>)
        : existing?.music;
    const nextSfx =
      body.sfx && typeof body.sfx === 'object' && !Array.isArray(body.sfx)
        ? (body.sfx as Record<string, unknown>)
        : existing?.sfx;
    const nextFactions =
      Array.isArray(body.factions)
        ? body.factions.filter((f) => f && typeof f === 'object').slice(0, 12)
        : existing?.factions;
    const nextTerrainPalette =
      body.terrainPalette && typeof body.terrainPalette === 'object' && !Array.isArray(body.terrainPalette)
        ? (body.terrainPalette as Record<string, unknown>)
        : existing?.terrainPalette;
    const nextUiTheme =
      body.uiTheme && typeof body.uiTheme === 'object' && !Array.isArray(body.uiTheme)
        ? (body.uiTheme as Record<string, unknown>)
        : existing?.uiTheme;
    const nextUnitStats =
      body.unitStats && typeof body.unitStats === 'object' && !Array.isArray(body.unitStats)
        ? (body.unitStats as Record<string, unknown>)
        : existing?.unitStats;
    const nextEntriesHash = computeEntriesHash(sanitizedEntries);
    const prevEntriesHash = existing ? (existing.entriesHash ?? computeEntriesHash(existing.entries)) : '';
    const entriesChanged = !existing || nextEntriesHash !== prevEntriesHash;
    const bakeChanged = !existing || !serverBakeEqual(existing.bakeSettings, nextBakeSettings);
    const ptChanged = Boolean(nextPtBakeSettings && !serverPtEqual(existing?.ptBakeSettings, nextPtBakeSettings));
    const paletteChanged =
      Boolean(nextTerrainPalette) &&
      JSON.stringify(existing?.terrainPalette ?? null) !== JSON.stringify(nextTerrainPalette ?? null);
    const now = Date.now();
    const nextAssetsUpdatedAt =
      entriesChanged || bakeChanged || ptChanged || paletteChanged
        ? now
        : (existing?.assetsUpdatedAt ?? existing?.updatedAt ?? now);
    const payload: StoredThemePayload = {
      id,
      name: typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 64) : id,
      updatedAt: now,
      assetsUpdatedAt: nextAssetsUpdatedAt,
      entriesHash: nextEntriesHash,
      entries: sanitizedEntries,
      ...(nextTextConfig ? { textConfig: nextTextConfig } : {}),
      ...(nextProjectiles ? { projectiles: nextProjectiles } : {}),
      ...(nextImpactFx ? { impactFx: nextImpactFx } : {}),
      ...(nextBakeSettings ? { bakeSettings: nextBakeSettings } : {}),
      ...(nextPtBakeSettings ? { ptBakeSettings: nextPtBakeSettings } : {}),
      ...(nextMusic ? { music: nextMusic } : {}),
      ...(nextSfx ? { sfx: nextSfx } : {}),
      ...(nextFactions && nextFactions.length > 0 ? { factions: nextFactions } : {}),
      ...(nextTerrainPalette ? { terrainPalette: nextTerrainPalette } : {}),
      ...(nextUiTheme ? { uiTheme: nextUiTheme } : {}),
      ...(nextUnitStats ? { unitStats: nextUnitStats } : {}),
    };
    try {
      await ensureThemesDir();
      await writeJsonAtomic(filePath, payload);
      if (body.activate === true) {
        await writeThemeMeta({ activeThemeId: id });
      }
      return res.json({ ok: true, id: payload.id, name: payload.name, updatedAt: payload.updatedAt, assetsUpdatedAt: payload.assetsUpdatedAt, entryCount: payload.entries.length });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.patch('/api/voxel-themes/:id/text', async (req, res) => {
    const id = sanitizeThemeId(req.params.id);
    const filePath = id ? resolveThemePath(id) : null;
    if (!id || !filePath) return res.status(400).json({ error: 'Invalid theme id' });
    const existing = await readThemeFile(id);
    if (!existing) return res.status(404).json({ error: 'Theme not found' });
    const body = (req.body ?? {}) as { textConfig?: unknown; projectiles?: unknown };
    if (!body.textConfig || typeof body.textConfig !== 'object' || Array.isArray(body.textConfig)) {
      return res.status(400).json({ error: 'textConfig must be an object' });
    }
    const tc = body.textConfig as Record<string, unknown>;
    const nextProjectiles =
      body.projectiles && typeof body.projectiles === 'object' && !Array.isArray(body.projectiles)
        ? (body.projectiles as Record<string, unknown>)
        : tc.projectiles && typeof tc.projectiles === 'object' && !Array.isArray(tc.projectiles)
          ? (tc.projectiles as Record<string, unknown>)
          : existing.projectiles;
    const payload: StoredThemePayload = {
      ...existing,
      // Simpan non-graphics (textConfig/uiTheme/balance) tidak menyentuh aset
      // visual: pertahankan stamp aset apa adanya — jangan mengarang nilai dari
      // updatedAt (naik tiap save) supaya atlas tidak salah dianggap stale.
      ...(typeof existing.assetsUpdatedAt === 'number'
        ? { assetsUpdatedAt: existing.assetsUpdatedAt }
        : {}),
      entriesHash: existing.entriesHash ?? computeEntriesHash(existing.entries),
      updatedAt: Date.now(),
      textConfig: tc,
      ...(nextProjectiles ? { projectiles: nextProjectiles } : {}),
    };
    try {
      await writeJsonAtomic(filePath, payload);
      await syncAtlasRuntimeFields(
        id,
        {
          updatedAt: payload.updatedAt,
          textConfig: payload.textConfig,
          ...(nextProjectiles ? { projectiles: nextProjectiles } : {}),
        },
        payload.updatedAt,
      );
      return res.json({ ok: true, id: payload.id, updatedAt: payload.updatedAt, textConfig: payload.textConfig });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.patch('/api/voxel-themes/:id/bake-settings', async (req, res) => {
    const id = sanitizeThemeId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid theme id' });
    const body = (req.body ?? {}) as { bakeSettings?: unknown; ptBakeSettings?: unknown; uiTheme?: unknown; terrainPalette?: unknown };
    if (!body.bakeSettings || typeof body.bakeSettings !== 'object' || Array.isArray(body.bakeSettings)) {
      return res.status(400).json({ error: 'bakeSettings must be an object' });
    }
    const bs = body.bakeSettings as Record<string, unknown>;
    const ptBs = body.ptBakeSettings && typeof body.ptBakeSettings === 'object' && !Array.isArray(body.ptBakeSettings)
      ? (body.ptBakeSettings as Record<string, unknown>)
      : undefined;
    const uiTheme = body.uiTheme && typeof body.uiTheme === 'object' && !Array.isArray(body.uiTheme)
      ? (body.uiTheme as Record<string, unknown>)
      : undefined;
    const terrainPalette = body.terrainPalette && typeof body.terrainPalette === 'object' && !Array.isArray(body.terrainPalette)
      ? (body.terrainPalette as Record<string, unknown>)
      : undefined;
    const existingDefault = id === 'default' ? await readThemeFile('default') : null;
    if (id === 'default' && !existingDefault) {
      const meta = await readThemeMeta();
      const now = Date.now();
      const bakeChanged = !serverBakeEqual(meta.defaultBakeSettings, bs);
      const ptChanged = Boolean(ptBs && !serverPtEqual(meta.defaultPtBakeSettings, ptBs));
      const paletteChanged = Boolean(
        terrainPalette &&
        JSON.stringify(meta.defaultTerrainPalette ?? null) !== JSON.stringify(terrainPalette ?? null),
      );
      const nextAssetsAt = bakeChanged || ptChanged || paletteChanged ? now : (meta.defaultAssetsUpdatedAt ?? meta.defaultUpdatedAt ?? now);
      await writeThemeMeta({
        activeThemeId: meta.activeThemeId,
        defaultBakeSettings: bs,
        ...(ptBs ? { defaultPtBakeSettings: ptBs } : {}),
        ...(uiTheme ? { defaultUiTheme: uiTheme } : {}),
        ...(terrainPalette ? { defaultTerrainPalette: terrainPalette } : {}),
        defaultUpdatedAt: now,
        defaultAssetsUpdatedAt: nextAssetsAt,
      });
      return res.json({
        ok: true,
        id: 'default',
        name: 'Default',
        updatedAt: now,
        assetsUpdatedAt: nextAssetsAt,
        bakeSettings: bs,
        ...(ptBs ? { ptBakeSettings: ptBs } : {}),
        ...(uiTheme ? { uiTheme } : {}),
        ...(terrainPalette ? { terrainPalette } : {}),
      });
    }
    const filePath = resolveThemePath(id);
    if (!filePath) return res.status(400).json({ error: 'Invalid theme id' });
    const existing = await readThemeFile(id);
    if (!existing) return res.status(404).json({ error: 'Theme not found' });
    const now = Date.now();
    const bakeChanged = !serverBakeEqual(existing.bakeSettings, bs);
    const ptChanged = Boolean(ptBs && !serverPtEqual(existing.ptBakeSettings, ptBs));
    const nextPalette = terrainPalette ?? existing.terrainPalette;
    const paletteChanged = Boolean(
      terrainPalette &&
      JSON.stringify(existing.terrainPalette ?? null) !== JSON.stringify(terrainPalette ?? null),
    );
    const nextAssetsAt = bakeChanged || ptChanged || paletteChanged ? now : (existing.assetsUpdatedAt ?? existing.updatedAt);
    const payload: StoredThemePayload = {
      ...existing,
      updatedAt: now,
      assetsUpdatedAt: nextAssetsAt,
      entriesHash: existing.entriesHash ?? computeEntriesHash(existing.entries),
      bakeSettings: bs,
      ...(ptBs ? { ptBakeSettings: ptBs } : existing.ptBakeSettings ? { ptBakeSettings: existing.ptBakeSettings } : {}),
      ...(uiTheme ? { uiTheme } : existing.uiTheme ? { uiTheme: existing.uiTheme } : {}),
      ...(nextPalette ? { terrainPalette: nextPalette } : {}),
    };
    try {
      await writeJsonAtomic(filePath, payload);
      await syncAtlasRuntimeFields(
        id,
        {
          updatedAt: payload.updatedAt,
          bakeSettings: payload.bakeSettings,
          ...(payload.ptBakeSettings ? { ptBakeSettings: payload.ptBakeSettings } : {}),
          ...(payload.uiTheme ? { uiTheme: payload.uiTheme } : {}),
          ...(payload.terrainPalette ? { terrainPalette: payload.terrainPalette } : {}),
        },
        payload.updatedAt,
      );
      return res.json({
        ok: true,
        id: payload.id,
        name: payload.name,
        updatedAt: payload.updatedAt,
        assetsUpdatedAt: payload.assetsUpdatedAt,
        bakeSettings: payload.bakeSettings,
        ...(payload.ptBakeSettings ? { ptBakeSettings: payload.ptBakeSettings } : {}),
        ...(payload.uiTheme ? { uiTheme: payload.uiTheme } : {}),
        ...(payload.terrainPalette ? { terrainPalette: payload.terrainPalette } : {}),
      });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.patch('/api/voxel-themes/:id/ui-theme', async (req, res) => {
    const id = sanitizeThemeId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid theme id' });
    const body = (req.body ?? {}) as { uiTheme?: unknown };
    if (!body.uiTheme || typeof body.uiTheme !== 'object' || Array.isArray(body.uiTheme)) {
      return res.status(400).json({ error: 'uiTheme must be an object' });
    }
    const uiTheme = body.uiTheme as Record<string, unknown>;
    const existingDefault = id === 'default' ? await readThemeFile('default') : null;
    if (id === 'default' && !existingDefault) {
      const meta = await readThemeMeta();
      await writeThemeMeta({ activeThemeId: meta.activeThemeId, defaultUiTheme: uiTheme });
      return res.json({ ok: true, id: 'default', uiTheme });
    }
    const filePath = resolveThemePath(id);
    if (!filePath) return res.status(400).json({ error: 'Invalid theme id' });
    const existing = await readThemeFile(id);
    if (!existing) return res.status(404).json({ error: 'Theme not found' });
    const payload: StoredThemePayload = {
      ...existing,
      // uiTheme bukan bagian aset baked: pertahankan stamp aset apa adanya.
      ...(typeof existing.assetsUpdatedAt === 'number'
        ? { assetsUpdatedAt: existing.assetsUpdatedAt }
        : {}),
      entriesHash: existing.entriesHash ?? computeEntriesHash(existing.entries),
      uiTheme,
    };
    try {
      await writeJsonAtomic(filePath, payload);
      await syncAtlasRuntimeFields(id, { uiTheme: payload.uiTheme });
      return res.json({ ok: true, id: payload.id, uiTheme: payload.uiTheme });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.patch('/api/voxel-themes/:id/balance', async (req, res) => {
    const id = sanitizeThemeId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid theme id' });
    const body = (req.body ?? {}) as {
      unitStats?: unknown;
      textConfig?: unknown;
      projectiles?: unknown;
      impactFx?: unknown;
    };
    const asObj = (v: unknown) =>
      v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;
    const unitStats = asObj(body.unitStats);
    const textConfig = asObj(body.textConfig);
    const projectiles = asObj(body.projectiles);
    const impactFx = asObj(body.impactFx);
    const existingDefault = id === 'default' ? await readThemeFile('default') : null;
    if (id === 'default' && !existingDefault) {
      const meta = await readThemeMeta();
      const now = Date.now();
      await writeThemeMeta({
        activeThemeId: meta.activeThemeId,
        ...(unitStats ? { defaultUnitStats: unitStats } : {}),
        ...(textConfig ? { defaultTextConfig: textConfig } : {}),
        ...(projectiles ? { defaultProjectiles: projectiles } : {}),
        ...(impactFx ? { defaultImpactFx: impactFx } : {}),
        defaultUpdatedAt: now,
      });
      return res.json({ ok: true, id: 'default', updatedAt: now });
    }
    const filePath = resolveThemePath(id);
    if (!filePath) return res.status(400).json({ error: 'Invalid theme id' });
    const existing = await readThemeFile(id);
    if (!existing) return res.status(404).json({ error: 'Theme not found' });
    const payload: StoredThemePayload = {
      ...existing,
      // Simpan balance (unitStats/text/projectiles/impactFx) tidak menyentuh
      // aset visual: pertahankan stamp aset apa adanya — jangan mengarang nilai
      // dari updatedAt (naik tiap save) supaya atlas tidak salah dianggap stale.
      ...(typeof existing.assetsUpdatedAt === 'number'
        ? { assetsUpdatedAt: existing.assetsUpdatedAt }
        : {}),
      entriesHash: existing.entriesHash ?? computeEntriesHash(existing.entries),
      updatedAt: Date.now(),
      ...(unitStats ? { unitStats } : {}),
      ...(textConfig ? { textConfig } : {}),
      ...(projectiles ? { projectiles } : {}),
      ...(impactFx ? { impactFx } : {}),
    };
    try {
      await writeJsonAtomic(filePath, payload);
      await syncAtlasRuntimeFields(
        id,
        {
          updatedAt: payload.updatedAt,
          ...(unitStats ? { unitStats } : {}),
          ...(textConfig ? { textConfig } : {}),
          ...(projectiles ? { projectiles } : {}),
          ...(impactFx ? { impactFx } : {}),
        },
        payload.updatedAt,
      );
      return res.json({ ok: true, id: payload.id, updatedAt: payload.updatedAt });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/voxel-themes/:id/activate', async (req, res) => {
    const rawId = sanitizeThemeId(req.params.id);
    if (!rawId) return res.status(400).json({ error: 'Invalid theme id' });
    let id = rawId;
    let existing = await readThemeFile(id);
    if (!existing && id === 'default') {
      id = 'kerajaan_nobunaga';
      existing = await readThemeFile(id);
    }
    if (!existing) return res.status(404).json({ error: 'Theme not found' });
    await writeThemeMeta({ activeThemeId: id });
    return res.json({ ok: true, activeThemeId: id });
  });

  app.get('/api/voxel-themes/:id/atlas.json', async (req, res) => {
    const id = sanitizeThemeId(req.params.id);
    const atlasPaths = id ? resolveThemeAtlasPaths(id) : null;
    if (!id || !atlasPaths) return res.status(400).json({ error: 'Invalid theme id' });
    try {
      const raw = await fs.readFile(atlasPaths.jsonPath, 'utf8');
      // Atlas sering di-rebake + diambil lintas-origin (inspector): jangan di-cache
      // HTTP — 304 dari entri cache lama bisa gagal pemeriksaan CORS.
      res.set('Cache-Control', 'no-cache');
      return res.type('application/json').send(raw);
    } catch {
      return res.status(404).json({ error: 'Baked atlas not found' });
    }
  });

  const sendThemeAtlasImage = async (id: string, res: express.Response) => {
    const img = await readThemeAtlasImage(id);
    if (!img) return res.status(404).json({ error: 'Baked atlas image not found' });
    res.set('Cache-Control', 'no-cache');
    return res.type(img.mime).send(img.buf);
  };

  app.get('/api/voxel-themes/:id/atlas.webp', async (req, res) => {
    const id = sanitizeThemeId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid theme id' });
    return sendThemeAtlasImage(id, res);
  });

  // Alias lama: sebagian frontend masih meminta .png; melayani atlas WebP yang sama.
  app.get('/api/voxel-themes/:id/atlas.png', async (req, res) => {
    const id = sanitizeThemeId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid theme id' });
    return sendThemeAtlasImage(id, res);
  });

  // Atlas bayangan terpisah (grayscale gl.R8). 404 = tema lama, loader fallback ke atlas.webp.
  app.get('/api/voxel-themes/:id/shadow.webp', async (req, res) => {
    const id = sanitizeThemeId(req.params.id);
    const atlasPaths = id ? resolveThemeAtlasPaths(id) : null;
    if (!id || !atlasPaths) return res.status(400).json({ error: 'Invalid theme id' });
    try {
      const buf = await fs.readFile(atlasPaths.shadowWebpPath);
      res.set('Cache-Control', 'no-cache');
      return res.type('image/webp').send(buf);
    } catch {
      return res.status(404).json({ error: 'Shadow atlas not found' });
    }
  });

  const sendThemeMusic = async (id: string, slot: string, res: express.Response) => {
    const oggPath = resolveThemeMusicPath(id, slot, 'ogg');
    if (!oggPath) return res.status(400).json({ error: 'Invalid theme id or music slot' });
    try {
      return res.type('audio/ogg').send(await fs.readFile(oggPath));
    } catch {
      // Legacy WAV fallback.
      const wavPath = resolveThemeMusicPath(id, slot, 'wav');
      if (wavPath) {
        try {
          return res.type('audio/wav').send(await fs.readFile(wavPath));
        } catch {
          /* missing */
        }
      }
      return res.status(404).json({ error: 'Baked music OGG not found' });
    }
  };

  app.get(
    ['/api/voxel-themes/:id/music/:slot.ogg', '/api/voxel-themes/:id/music/:slot.wav', '/api/voxel-themes/:id/music/:slot.mp3'],
    async (req, res) => {
      const id = sanitizeThemeId(req.params.id);
      if (!id) return res.status(400).json({ error: 'Invalid theme id' });
      return sendThemeMusic(id, req.params.slot, res);
    },
  );

  // Bake musik: client kirim WAV hasil render, server langsung encode ke OGG
  // (ffmpeg libvorbis) — file kanonik hanya .ogg.
  app.put(
    ['/api/voxel-themes/:id/music/:slot.ogg', '/api/voxel-themes/:id/music/:slot.wav', '/api/voxel-themes/:id/music/:slot.mp3'],
    async (req, res) => {
      const id = sanitizeThemeId(req.params.id);
      const slot = req.params.slot;
      const oggPath = id ? resolveThemeMusicPath(id, slot, 'ogg') : null;
      if (!id || !oggPath) return res.status(400).json({ error: 'Invalid theme id or music slot' });
      const body = (req.body ?? {}) as { wavDataUrl?: unknown };
      const prefix = 'data:audio/wav;base64,';
      if (typeof body.wavDataUrl !== 'string' || !body.wavDataUrl.startsWith(prefix)) {
        return res.status(400).json({ error: 'wavDataUrl must be a base64 WAV data URL' });
      }
      const buf = Buffer.from(body.wavDataUrl.slice(prefix.length), 'base64');
      if (buf.length === 0 || buf.length > 25 * 1024 * 1024) {
        return res.status(400).json({ error: 'WAV size out of allowed bounds' });
      }
      try {
        await ensureThemesDir();
        await saveOggFromWavBuffer(oggPath, buf);
        // .ogg sekarang kanonik; hapus file legacy sewaktu rebake musik.
        await fs.unlink(path.resolve(THEMES_DIR, `${id}.music.${slot}.wav`)).catch(() => {});
        await fs.unlink(path.resolve(THEMES_DIR, `${id}.music.${slot}.mp3`)).catch(() => {});
        const stat = await fs.stat(oggPath);
        return res.json({ ok: true, bytes: stat.size, format: 'ogg' });
      } catch (err) {
        return res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save OGG' });
      }
    },
  );

  app.put('/api/voxel-themes/:id/atlas', async (req, res) => {
    const id = sanitizeThemeId(req.params.id);
    const atlasPaths = id ? resolveThemeAtlasPaths(id) : null;
    if (!id || !atlasPaths) return res.status(400).json({ error: 'Invalid theme id' });
    const body = (req.body ?? {}) as { manifest?: unknown; webpDataUrl?: unknown; shadowWebpDataUrl?: unknown; activate?: unknown };
    if (!body.manifest || typeof body.manifest !== 'object' || typeof body.webpDataUrl !== 'string') {
      return res.status(400).json({ error: 'manifest and webpDataUrl required' });
    }
    const m = body.manifest as Record<string, unknown>;
    if (!m.rects || typeof m.rects !== 'object' || typeof m.size !== 'number') {
      return res.status(400).json({ error: 'Invalid atlas manifest' });
    }
    const prefix = 'data:image/webp;base64,';
    if (!body.webpDataUrl.startsWith(prefix)) {
      return res.status(400).json({ error: 'webpDataUrl must be a base64 WebP data URL' });
    }
    const webpBuf = Buffer.from(body.webpDataUrl.slice(prefix.length), 'base64');
    if (webpBuf.length === 0 || webpBuf.length > 30 * 1024 * 1024) {
      return res.status(400).json({ error: 'WebP atlas size out of allowed bounds' });
    }
    // Opsional: atlas bayangan terpisah. Tema lama/klien lama tidak mengirim ini.
    const hasShadowPayload = typeof body.shadowWebpDataUrl === 'string' && body.shadowWebpDataUrl.length > 0;
    let shadowBuf: Buffer | null = null;
    if (hasShadowPayload) {
      const shadowPrefix = 'data:image/webp;base64,';
      if (!(body.shadowWebpDataUrl as string).startsWith(shadowPrefix)) {
        return res.status(400).json({ error: 'shadowWebpDataUrl must be a base64 WebP data URL' });
      }
      shadowBuf = Buffer.from((body.shadowWebpDataUrl as string).slice(shadowPrefix.length), 'base64');
      if (shadowBuf.length === 0 || shadowBuf.length > 20 * 1024 * 1024) {
        return res.status(400).json({ error: 'Shadow WebP atlas size out of allowed bounds' });
      }
    }
    try {
      await ensureThemesDir();
      // Keep theme JSON & atlas manifest synchronized so prebaked atlas is accepted immediately at game start
      let stampedUpdatedAt = typeof m.themeUpdatedAt === 'number' ? m.themeUpdatedAt : 0;
      let stampedAssetsAt = stampedUpdatedAt;
      let stampedEntriesHash: string | undefined;
      const defaultFile = id === 'default' ? await readThemeFile('default') : null;
      if (id === 'default' && !defaultFile) {
        const meta = await readThemeMeta();
        if (m.bakeSettings && typeof m.bakeSettings === 'object' && !Array.isArray(m.bakeSettings)) {
          const nextUpdatedAt = meta.defaultAssetsUpdatedAt ?? meta.defaultUpdatedAt ?? Date.now();
          await writeThemeMeta({
            activeThemeId: body.activate === true ? 'default' : meta.activeThemeId,
            defaultBakeSettings: m.bakeSettings as Record<string, unknown>,
            ...(m.ptBakeSettings && typeof m.ptBakeSettings === 'object' && !Array.isArray(m.ptBakeSettings)
              ? { defaultPtBakeSettings: m.ptBakeSettings as Record<string, unknown> }
              : {}),
            defaultUpdatedAt: meta.defaultUpdatedAt ?? nextUpdatedAt,
            defaultAssetsUpdatedAt: nextUpdatedAt,
          });
          stampedUpdatedAt = meta.defaultUpdatedAt ?? nextUpdatedAt;
          stampedAssetsAt = nextUpdatedAt;
        } else {
          stampedUpdatedAt = meta.defaultUpdatedAt ?? stampedUpdatedAt;
          stampedAssetsAt = meta.defaultAssetsUpdatedAt ?? stampedUpdatedAt;
        }
      } else {
        const existing = await readThemeFile(id);
        if (existing) {
          stampedUpdatedAt = existing.updatedAt;
          stampedAssetsAt = existing.assetsUpdatedAt ?? existing.updatedAt;
          stampedEntriesHash = computeEntriesHash(existing.entries);
          const themePath = resolveThemePath(id);
          if (themePath) {
            const updatedTheme: StoredThemePayload = {
              ...existing,
              assetsUpdatedAt: stampedAssetsAt,
              entriesHash: stampedEntriesHash,
              ...(m.bakeSettings && typeof m.bakeSettings === 'object' && !Array.isArray(m.bakeSettings)
                ? { bakeSettings: m.bakeSettings as Record<string, unknown> }
                : {}),
              ...(m.ptBakeSettings && typeof m.ptBakeSettings === 'object' && !Array.isArray(m.ptBakeSettings)
                ? { ptBakeSettings: m.ptBakeSettings as Record<string, unknown> }
                : existing.ptBakeSettings
                  ? { ptBakeSettings: existing.ptBakeSettings }
                  : {}),
            };
            await writeJsonAtomic(themePath, updatedTheme);
          }
        }
      }
      // Bake runtime theme data (metadata + filtered entries from client) into the
      // atlas manifest so launch builds only need atlas.json, never master theme JSON.
      const runtimeBase =
        m.runtime && typeof m.runtime === 'object' && !Array.isArray(m.runtime)
          ? { ...(m.runtime as Record<string, unknown>) }
          : {};
      const runtimeSource = await readThemeFile(id);
      const runtimeMeta: Record<string, unknown> = { ...runtimeBase };
      if (runtimeSource) {
        runtimeMeta.name = runtimeSource.name;
        runtimeMeta.updatedAt = runtimeSource.updatedAt;
        if (runtimeSource.assetsUpdatedAt !== undefined) runtimeMeta.assetsUpdatedAt = runtimeSource.assetsUpdatedAt;
        if (runtimeSource.entriesHash) runtimeMeta.entriesHash = runtimeSource.entriesHash;
        for (const key of [
          'textConfig',
          'projectiles',
          'impactFx',
          'bakeSettings',
          'ptBakeSettings',
          'music',
          'sfx',
          'factions',
          'terrainPalette',
          'uiTheme',
          'unitStats',
        ] as const) {
          if (runtimeSource[key] !== undefined) runtimeMeta[key] = runtimeSource[key];
        }
      } else if (id === 'default') {
        const meta = await readThemeMeta();
        runtimeMeta.name = 'Default';
        runtimeMeta.updatedAt = meta.defaultUpdatedAt ?? stampedUpdatedAt;
        if (meta.defaultAssetsUpdatedAt !== undefined) runtimeMeta.assetsUpdatedAt = meta.defaultAssetsUpdatedAt;
        if (meta.defaultBakeSettings) runtimeMeta.bakeSettings = meta.defaultBakeSettings;
        if (meta.defaultPtBakeSettings) runtimeMeta.ptBakeSettings = meta.defaultPtBakeSettings;
        if (meta.defaultUiTheme) runtimeMeta.uiTheme = meta.defaultUiTheme;
        if (meta.defaultTerrainPalette) runtimeMeta.terrainPalette = meta.defaultTerrainPalette;
        if (meta.defaultUnitStats) runtimeMeta.unitStats = meta.defaultUnitStats;
        if (meta.defaultProjectiles) runtimeMeta.projectiles = meta.defaultProjectiles;
        if (meta.defaultImpactFx) runtimeMeta.impactFx = meta.defaultImpactFx;
        if (meta.defaultTextConfig) runtimeMeta.textConfig = meta.defaultTextConfig;
      }
      if (stampedEntriesHash) runtimeMeta.entriesHash = stampedEntriesHash;
      const nextManifest: Record<string, unknown> = {
        ...m,
        themeUpdatedAt: stampedUpdatedAt,
        assetsUpdatedAt: stampedAssetsAt,
        ...(stampedEntriesHash ? { entriesHash: stampedEntriesHash } : {}),
        ...(Object.keys(runtimeMeta).length > 0 ? { runtime: runtimeMeta } : {}),
      };
      if (shadowBuf) {
        if (typeof nextManifest.shadowImage !== 'string' || !nextManifest.shadowImage) {
          nextManifest.shadowImage = 'shadow.webp';
        }
      } else {
        // Tanpa payload bayangan: hapus penanda & file lama supaya loader fallback ke atlas.webp.
        delete nextManifest.shadowImage;
        delete nextManifest.shadowWidth;
        delete nextManifest.shadowHeight;
      }
      delete nextManifest.depthThemeUpdatedAt;
      await fs.writeFile(atlasPaths.webpPath, webpBuf);
      if (shadowBuf) {
        await fs.writeFile(atlasPaths.shadowWebpPath, shadowBuf);
      } else {
        await fs.unlink(atlasPaths.shadowWebpPath).catch(() => {});
      }
      await fs.writeFile(atlasPaths.jsonPath, JSON.stringify(nextManifest), 'utf8');
      // WebP kanonik; hapus sisa atlas PNG lama supaya tidak dobel.
      await fs.unlink(atlasPaths.pngPath).catch(() => {});
      await fs.unlink(path.resolve(THEMES_DIR, `${id}.atlas.depth.png`)).catch(() => {});
      await fs.unlink(path.resolve(THEMES_DIR, `${id}.atlas.depth.webp`)).catch(() => {});
      if (body.activate === true) {
        await writeThemeMeta({ activeThemeId: id });
      }
      return res.json({ ok: true, id, bytes: webpBuf.length, shadowBytes: shadowBuf ? shadowBuf.length : 0, themeUpdatedAt: stampedUpdatedAt, assetsUpdatedAt: stampedAssetsAt });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.delete('/api/voxel-themes/:id', async (req, res) => {
    const id = sanitizeThemeId(req.params.id);
    const filePath = id ? resolveThemePath(id) : null;
    if (!id || !filePath) return res.status(400).json({ error: 'Invalid theme id' });
    if (id === 'default') return res.status(400).json({ error: 'Cannot delete builtin default theme' });
    try {
      await fs.unlink(filePath);
    } catch {
      return res.status(404).json({ error: 'Theme not found' });
    }
    const atlasPaths = resolveThemeAtlasPaths(id);
    if (atlasPaths) {
      await fs.unlink(atlasPaths.jsonPath).catch(() => {});
      await fs.unlink(atlasPaths.webpPath).catch(() => {});
      await fs.unlink(atlasPaths.pngPath).catch(() => {});
      await fs.unlink(atlasPaths.shadowWebpPath).catch(() => {});
    }
    await fs.unlink(path.resolve(THEMES_DIR, `${id}.atlas.depth.png`)).catch(() => {});
    await fs.unlink(path.resolve(THEMES_DIR, `${id}.atlas.depth.webp`)).catch(() => {});
    for (const slot of ['menu', 'battle', 'victory', 'defeat']) {
      await fs.unlink(path.resolve(THEMES_DIR, `${id}.music.${slot}.ogg`)).catch(() => {});
      await fs.unlink(path.resolve(THEMES_DIR, `${id}.music.${slot}.wav`)).catch(() => {});
      await fs.unlink(path.resolve(THEMES_DIR, `${id}.music.${slot}.mp3`)).catch(() => {});
    }
    const meta = await readThemeMeta();
    if (meta.activeThemeId === id) {
      const hasNobunaga = id !== 'kerajaan_nobunaga' && Boolean(await readThemeFile('kerajaan_nobunaga'));
      await writeThemeMeta({ activeThemeId: hasNobunaga ? 'kerajaan_nobunaga' : 'default' });
    }
    return res.json({ ok: true });
  });

  app.get('/api/rooms', (_req, res) => {
    res.json(
      Array.from(rooms.values()).map((r) => ({
        roomCode: r.roomCode,
        mode: r.mode,
        players: r.players.length,
        status: r.status,
      })),
    );
  });

  app.get('/api/network-info', (_req, res) => {
    const nets = os.networkInterfaces();
    const lanIps: string[] = [];
    for (const iface of Object.values(nets)) {
      if (!iface) continue;
      for (const addr of iface) {
        if (addr.family === 'IPv4' && !addr.internal) {
          lanIps.push(addr.address);
        }
      }
    }
    res.json({
      lanIps,
      defaultRelayPort: Number(process.env.PURR_RELAY_PORT ?? 5280),
      httpPort: PORT,
    });
  });

  // --- PurrNet Cheetah LAN Room Directory (1-click join) ---
  interface MpRoomEntry {
    code: string;
    title: string;
    relayUrl: string;
    mode: 'lan' | 'online';
    playerCount: number;
    maxPlayers: number;
    updatedAt: number;
  }
  const mpRooms = new Map<string, MpRoomEntry>();
  const pruneMpRooms = () => {
    const cutoff = Date.now() - 15 * 60 * 1000;
    for (const [k, v] of mpRooms.entries()) {
      if (v.updatedAt < cutoff) mpRooms.delete(k);
    }
  };

  app.get('/api/mp-rooms', (_req, res) => {
    pruneMpRooms();
    res.json({
      ok: true,
      rooms: Array.from(mpRooms.values()).sort((a, b) => b.updatedAt - a.updatedAt),
    });
  });

  app.post('/api/mp-rooms', (req, res) => {
    pruneMpRooms();
    const body = (req.body ?? {}) as Record<string, unknown>;
    const code = String(body.code ?? '').trim().toUpperCase().slice(0, 16);
    if (!code) {
      return res.status(400).json({ ok: false, error: 'code required' });
    }
    const title = String(body.title ?? '').trim().slice(0, 48) || `Room ${code}`;
    const relayUrl = String(body.relayUrl ?? '').trim().slice(0, 160);
    const mode = body.mode === 'online' ? 'online' : 'lan';
    const playerCount = Math.max(1, Math.min(2, Number(body.playerCount ?? 1) || 1));
    const entry: MpRoomEntry = {
      code,
      title,
      relayUrl,
      mode,
      playerCount,
      maxPlayers: 2,
      updatedAt: Date.now(),
    };
    mpRooms.set(code, entry);
    res.json({ ok: true, room: entry });
  });

  app.delete('/api/mp-rooms/:code', (req, res) => {
    const code = String(req.params.code ?? '').trim().toUpperCase();
    mpRooms.delete(code);
    res.json({ ok: true });
  });

  // ponytail: dev proxy for LLM providers that block browser CORS.
  // Client supplies its own baseUrl/key per-request; upgrade path: require allowlist if this server ever goes public.
  const llmBase = (raw: unknown): string | null => {
    if (typeof raw !== 'string') return null;
    try {
      const u = new URL(raw.replace(/\/+$/, ''));
      return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString().replace(/\/+$/, '') : null;
    } catch {
      return null;
    }
  };
  app.post('/api/voxel-llm', async (req, res) => {
    const { baseUrl, apiKey, model, temperature, messages, thinking } = (req.body ?? {}) as Record<string, unknown>;
    const base = llmBase(baseUrl);
    if (!base || typeof model !== 'string' || !model || !Array.isArray(messages)) {
      return res.status(400).json({ error: 'baseUrl (http/https), model, messages required' });
    }
    try {
      const upstream = await fetch(`${base}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(typeof apiKey === 'string' && apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: typeof temperature === 'number' ? temperature : 0.5,
          stream: false,
          ...(thinking !== undefined ? { thinking } : {}),
        }),
      });
      const text = await upstream.text();
      if (!upstream.ok) return res.status(upstream.status).json({ error: text.slice(0, 1000) });
      const json = JSON.parse(text) as { choices?: { message?: { content?: unknown } }[] };
      return res.json({ content: String(json?.choices?.[0]?.message?.content ?? '') });
    } catch (err) {
      return res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/voxel-llm/models', async (req, res) => {
    const { baseUrl, apiKey } = (req.body ?? {}) as Record<string, unknown>;
    const base = llmBase(baseUrl);
    if (!base) return res.status(400).json({ error: 'baseUrl (http/https) required' });
    try {
      const upstream = await fetch(`${base}/models`, {
        headers: typeof apiKey === 'string' && apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
      });
      const text = await upstream.text();
      if (!upstream.ok) return res.status(upstream.status).json({ error: text.slice(0, 1000) });
      return res.json(JSON.parse(text));
    } catch (err) {
      return res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const clientId = `cmd_${Math.random().toString(36).slice(2, 9)}`;
    ws.send(JSON.stringify({ type: 'welcome', clientId }));

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type: string; payload?: Record<string, unknown> };
        const p = msg.payload || {};

        if (msg.type === 'room:create') {
          const code = generateRoomCode();
          const mode = p.mode === 'coop_campaign' ? 'coop_campaign' : 'pvp_siege';
          const newRoom: ServerRoom = {
            roomCode: code,
            mode,
            hostId: clientId,
            status: 'lobby',
            fortressMapId: 'luoyang_imperial',
            weather: 'clear',
            timeOfDay: 'noon',
            players: [
              {
                clientId,
                name: String(p.playerName || 'Commander').slice(0, 32),
                factionId: String(p.factionId || 'shu'),
                side: 'attacker',
                ready: false,
                resources: { gold: 34250, grain: 78400, timber: 21800, iron: 14300 },
              },
            ],
            chat: [
              {
                id: `sys_${Date.now()}`,
                sender: 'Chronicle',
                text: `Room ${code} opened (${mode === 'coop_campaign' ? 'Co-Op' : 'PvP Siege'}).`,
                time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              },
            ],
            trades: [],
          };
          rooms.set(code, newRoom);
          clientRooms.set(ws, { clientId, roomCode: code });
          ws.send(JSON.stringify({ type: 'room:state', room: newRoom }));
          return;
        }

        if (msg.type === 'room:join') {
          const code = String(p.roomCode || '').toUpperCase();
          const room = rooms.get(code);
          if (!room) {
            ws.send(JSON.stringify({ type: 'error', message: `Room ${code} not found.` }));
            return;
          }
          const exists = room.players.some((pl) => pl.clientId === clientId);
          if (!exists) {
            room.players.push({
              clientId,
              name: String(p.playerName || 'Ally').slice(0, 32),
              factionId: String(p.factionId || 'wei'),
              side: room.mode === 'coop_campaign' ? 'attacker' : room.players.length % 2 === 1 ? 'defender' : 'attacker',
              ready: false,
              resources: { gold: 34250, grain: 78400, timber: 21800, iron: 14300 },
            });
          }
          clientRooms.set(ws, { clientId, roomCode: code });
          broadcastRoom(wss, code, { type: 'room:state', room });
          return;
        }

        const meta = clientRooms.get(ws);
        if (!meta) return;
        const room = rooms.get(meta.roomCode);
        if (!room) return;

        if (msg.type === 'room:leave') {
          room.players = room.players.filter((pl) => pl.clientId !== clientId);
          clientRooms.delete(ws);
          if (room.players.length === 0) {
            rooms.delete(room.roomCode);
          } else {
            if (room.hostId === clientId) room.hostId = room.players[0].clientId;
            broadcastRoom(wss, room.roomCode, { type: 'room:state', room });
          }
          ws.send(JSON.stringify({ type: 'room:left' }));
          return;
        }

        if (msg.type === 'room:chat') {
          const sender = room.players.find((pl) => pl.clientId === clientId)?.name || 'Warlord';
          room.chat.push({
            id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            sender,
            text: String(p.text || '').slice(0, 200),
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          });
          if (room.chat.length > 40) room.chat.shift();
          broadcastRoom(wss, room.roomCode, { type: 'room:state', room });
          return;
        }

        if (msg.type === 'room:ready') {
          const pl = room.players.find((x) => x.clientId === clientId);
          if (pl) pl.ready = !pl.ready;
          broadcastRoom(wss, room.roomCode, { type: 'room:state', room });
          return;
        }

        if (msg.type === 'room:config' && room.hostId === clientId) {
          if (p.fortressMapId) room.fortressMapId = String(p.fortressMapId);
          if (p.weather) room.weather = String(p.weather);
          if (p.timeOfDay) room.timeOfDay = String(p.timeOfDay);
          broadcastRoom(wss, room.roomCode, { type: 'room:state', room });
          return;
        }

        if (msg.type === 'trade:create') {
          const pl = room.players.find((x) => x.clientId === clientId);
          if (!pl) return;
          room.trades.unshift({
            id: `tr_${Date.now()}`,
            fromPlayer: pl.name,
            fromFaction: pl.factionId,
            offerResource: String(p.offerResource || 'grain'),
            offerAmount: Number(p.offerAmount || 500),
            requestResource: String(p.requestResource || 'iron'),
            requestAmount: Number(p.requestAmount || 200),
            status: 'open',
            createdAt: Date.now(),
          });
          if (room.trades.length > 20) room.trades.pop();
          broadcastRoom(wss, room.roomCode, { type: 'room:state', room });
          return;
        }

        if (msg.type === 'trade:accept') {
          const tr = room.trades.find((x) => x.id === p.tradeId);
          if (tr && tr.status === 'open') {
            tr.status = 'accepted';
            broadcastRoom(wss, room.roomCode, { type: 'room:state', room });
            broadcastRoom(wss, room.roomCode, { type: 'trade:executed', trade: tr });
          }
          return;
        }

        if (msg.type === 'battle:start' && room.hostId === clientId) {
          room.status = 'playing';
          broadcastRoom(wss, room.roomCode, { type: 'room:state', room });
          broadcastRoom(wss, room.roomCode, { type: 'battle:launch', room });
          return;
        }

        if (msg.type === 'battle:command') {
          broadcastRoom(wss, room.roomCode, {
            type: 'battle:command',
            id: `cmd_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            from: clientId,
            commandType: p.commandType,
            payload: p.payload,
          });
        }
      } catch (err) {
        console.error('WS message parse error:', err);
      }
    });

    ws.on('close', () => {
      const meta = clientRooms.get(ws);
      if (!meta) return;
      const room = rooms.get(meta.roomCode);
      clientRooms.delete(ws);
      if (!room) return;
      room.players = room.players.filter((pl) => pl.clientId !== meta.clientId);
      if (room.players.length === 0) {
        rooms.delete(room.roomCode);
      } else {
        if (room.hostId === meta.clientId) room.hostId = room.players[0].clientId;
        broadcastRoom(wss, room.roomCode, { type: 'room:state', room });
      }
    });
  });

  // --- Shared replay & edit storage untuk /battlevid (lintas PC / tablet / HP) ---
  const BATTLEVID_REPLAYS_DIR = path.resolve(__dirname, 'data', 'replays');
  const safeReplayFile = (raw: string): string | null => {
    const base = path.basename(String(raw || '').trim());
    if (!base || base.length > 160) return null;
    if (!/^[a-zA-Z0-9._-]+$/.test(base)) return null;
    if (!base.endsWith('.battlevid.json') && !base.endsWith('.battlereplay.json')) return null;
    return base;
  };
  const ensureReplaysDir = async () => {
    await fs.mkdir(BATTLEVID_REPLAYS_DIR, { recursive: true });
  };

  app.get('/api/battlevid/files', async (_req, res) => {
    try {
      await ensureReplaysDir();
      const entries = await fs.readdir(BATTLEVID_REPLAYS_DIR);
      const files: Array<{ name: string; kind: 'edit' | 'replay'; size: number; mtime: number }> = [];
      for (const name of entries) {
        const safe = safeReplayFile(name);
        if (!safe) continue;
        const st = await fs.stat(path.join(BATTLEVID_REPLAYS_DIR, safe));
        if (!st.isFile()) continue;
        files.push({
          name: safe,
          kind: safe.endsWith('.battlevid.json') ? 'edit' : 'replay',
          size: st.size,
          mtime: st.mtimeMs,
        });
      }
      files.sort((a, b) => b.mtime - a.mtime);
      res.json({ ok: true, files });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal membaca daftar file' });
    }
  });

  app.post('/api/battlevid/files', async (req, res) => {
    try {
      const name = safeReplayFile(req.body?.name);
      const content = req.body?.content;
      if (!name) {
        return res.status(400).json({ ok: false, error: 'Nama file tidak valid (.battlevid.json / .battlereplay.json)' });
      }
      if (typeof content !== 'string' || content.length < 2) {
        return res.status(400).json({ ok: false, error: 'Isi file kosong' });
      }
      await ensureReplaysDir();
      const target = path.join(BATTLEVID_REPLAYS_DIR, name);
      await fs.writeFile(target, content, 'utf-8');
      const st = await fs.stat(target);
      res.json({
        ok: true,
        file: {
          name,
          kind: name.endsWith('.battlevid.json') ? 'edit' : 'replay',
          size: st.size,
          mtime: st.mtimeMs,
        },
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal menyimpan file ke server' });
    }
  });

  app.get('/api/battlevid/files/:name', async (req, res) => {
    try {
      const name = safeReplayFile(req.params.name);
      if (!name) return res.status(400).json({ ok: false, error: 'Nama file tidak valid' });
      const target = path.join(BATTLEVID_REPLAYS_DIR, name);
      const raw = await fs.readFile(target, 'utf-8');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
      res.send(raw);
    } catch (err) {
      res.status(404).json({ ok: false, error: err instanceof Error ? err.message : 'File tidak ditemukan' });
    }
  });

  app.delete('/api/battlevid/files/:name', async (req, res) => {
    try {
      const name = safeReplayFile(req.params.name);
      if (!name) return res.status(400).json({ ok: false, error: 'Nama file tidak valid' });
      const target = path.join(BATTLEVID_REPLAYS_DIR, name);
      await fs.unlink(target);
      res.json({ ok: true });
    } catch (err) {
      res.status(404).json({ ok: false, error: err instanceof Error ? err.message : 'File tidak ditemukan' });
    }
  });

  // ---- Peta pulau (ekspor playground terrainv1.html) — disimpan di data/islands ----
  const ISLANDS_DIR = path.resolve(__dirname, 'data', 'islands');
  const safeIslandFile = (raw: unknown): string | null => {
    const base = String(raw ?? '').trim().toLowerCase().replace(/\.json$/, '').replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
    if (!base) return null;
    return `${base}.json`;
  };
  app.get('/api/islands', async (_req, res) => {
    try {
      await fs.mkdir(ISLANDS_DIR, { recursive: true });
      const entries = await fs.readdir(ISLANDS_DIR);
      const files: Array<{ name: string; size: number; mtime: number }> = [];
      for (const name of entries) {
        const safe = safeIslandFile(name);
        if (!safe || safe !== name) continue;
        const st = await fs.stat(path.join(ISLANDS_DIR, safe));
        if (!st.isFile()) continue;
        files.push({ name: safe.replace(/\.json$/, ''), size: st.size, mtime: st.mtimeMs });
      }
      files.sort((a, b) => b.mtime - a.mtime);
      res.json({ ok: true, files });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal membaca daftar pulau' });
    }
  });
  app.get('/api/islands/:name', async (req, res) => {
    try {
      const safe = safeIslandFile(req.params.name);
      if (!safe) return res.status(400).json({ ok: false, error: 'Nama pulau tidak valid' });
      const raw = await fs.readFile(path.join(ISLANDS_DIR, safe), 'utf-8');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.send(raw);
    } catch (err) {
      res.status(404).json({ ok: false, error: err instanceof Error ? err.message : 'Pulau tidak ditemukan' });
    }
  });
  app.put('/api/islands/:name', async (req, res) => {
    try {
      const safe = safeIslandFile(req.params.name);
      if (!safe) return res.status(400).json({ ok: false, error: 'Nama pulau tidak valid (pakai huruf/angka/-_)' });
      const body = req.body;
      if (!body || typeof body !== 'object' || !Array.isArray(body.heightmap)) {
        return res.status(400).json({ ok: false, error: 'Isi peta pulau tidak valid' });
      }
      await fs.mkdir(ISLANDS_DIR, { recursive: true });
      const text = JSON.stringify(body);
      await fs.writeFile(path.join(ISLANDS_DIR, safe), text, 'utf-8');
      res.json({ ok: true, name: safe.replace(/\.json$/, ''), size: Buffer.byteLength(text) });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Gagal menyimpan pulau ke server' });
    }
  });

  // Track per-session edited entries so Battleforge draft status badge & download work directly.
  const forgeDraftHistory = new Map<string, { changed: Set<string>; updatedAt: number }>();

  const normalizeKeyframeForStorage = (kfRaw: unknown): Record<string, unknown> | null => {
    if (!kfRaw || typeof kfRaw !== 'object' || Array.isArray(kfRaw)) return null;
    const kf = { ...(kfRaw as Record<string, unknown>) };
    const hiddenSet = new Set<string>();
    if (Array.isArray(kf.hiddenParts)) {
      for (const p of kf.hiddenParts) {
        if (typeof p === 'string' && p.trim()) hiddenSet.add(p.trim());
      }
    }
    if (kf.partsHidden && typeof kf.partsHidden === 'object' && !Array.isArray(kf.partsHidden)) {
      for (const [p, v] of Object.entries(kf.partsHidden as Record<string, unknown>)) {
        if (v === true && p.trim()) hiddenSet.add(p.trim());
        else if (v === false) hiddenSet.delete(p.trim());
      }
    }
    if (kf.partsVisible && typeof kf.partsVisible === 'object' && !Array.isArray(kf.partsVisible)) {
      for (const [p, v] of Object.entries(kf.partsVisible as Record<string, unknown>)) {
        if (v === false && p.trim()) hiddenSet.add(p.trim());
        else if (v === true) hiddenSet.delete(p.trim());
      }
    }
    delete kf.partsHidden;
    delete kf.partsVisible;
    if (hiddenSet.size > 0) kf.hiddenParts = Array.from(hiddenSet).sort();
    else delete kf.hiddenParts;
    return kf;
  };

  const normalizeAnimationsForStorage = (clipsRaw: unknown): unknown[] => {
    if (!Array.isArray(clipsRaw)) return [];
    const out: unknown[] = [];
    for (const cRaw of clipsRaw) {
      if (!cRaw || typeof cRaw !== 'object' || Array.isArray(cRaw)) continue;
      const c = { ...(cRaw as Record<string, unknown>) };
      if (!Array.isArray(c.keyframes)) continue;
      const kfs = c.keyframes
        .map(normalizeKeyframeForStorage)
        .filter((k): k is Record<string, unknown> => k !== null);
      if (kfs.length === 0) continue;
      c.keyframes = kfs;
      out.push(c);
    }
    return out;
  };

  const resolveExistingThemeId = async (rawId: unknown): Promise<string | null> => {
    const id = sanitizeThemeId(rawId);
    if (!id) return null;
    if (await readThemeFile(id)) return id;
    if (id === 'default' && (await readThemeFile('kerajaan_nobunaga'))) return 'kerajaan_nobunaga';
    return null;
  };

  // Optional external ../battleforge/server.ts mount only if it exists
  let externalForgeMounted = false;
  const externalForgeServerPath = path.resolve(__dirname, '..', 'battleforge', 'server.ts');
  const hasExternalForgeServer = await fs.access(externalForgeServerPath).then(() => true, () => false);
  if (hasExternalForgeServer) {
    try {
      const forgeServerUrl = pathToFileURL(externalForgeServerPath).href;
      const forgeMod = (await import(forgeServerUrl)) as { buildForgeApp?: () => Promise<express.Express> };
      if (typeof forgeMod.buildForgeApp === 'function') {
        app.use(await forgeMod.buildForgeApp());
        externalForgeMounted = true;
        console.log('[battleforge] API mounted');
      }
    } catch (err) {
      console.error('[battleforge] gagal memuat API eksternal:', err);
    }
  }

  if (!externalForgeMounted) {
    app.get('/api/themes', async (_req, res) => {
      try {
        await ensureThemesDir();
        const files = await fs.readdir(THEMES_DIR);
        const meta = await readThemeMeta();
        const themes: Array<{ id: string; name: string; updatedAt: number; entryCount: number }> = [];
        for (const f of files) {
          if (!f.endsWith('.json') || f === '_meta.json' || f.endsWith('.atlas.json')) continue;
          const id = sanitizeThemeId(f.slice(0, -5));
          if (!id) continue;
          const payload = await readThemeFile(id);
          if (!payload || payload.entries.length === 0) continue;
          themes.push({
            id: payload.id,
            name: payload.name,
            updatedAt: payload.updatedAt,
            entryCount: payload.entries.length,
          });
        }
        themes.sort((a, b) => (a.id === 'kerajaan_nobunaga' ? -1 : b.id === 'kerajaan_nobunaga' ? 1 : a.updatedAt - b.updatedAt));
        const activeThemeId = themes.some((t) => t.id === meta.activeThemeId)
          ? meta.activeThemeId
          : themes.some((t) => t.id === 'kerajaan_nobunaga')
            ? 'kerajaan_nobunaga'
            : (themes[0]?.id ?? null);
        return res.json({ activeThemeId, themes });
      } catch (err) {
        return res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
      }
    });

    app.get('/api/themes/:id', async (req, res) => {
      const id = await resolveExistingThemeId(req.params.id);
      if (!id) return res.status(404).json({ error: 'Tema tidak ditemukan' });
      const theme = await readThemeFile(id);
      if (!theme) return res.status(404).json({ error: 'Tema tidak ditemukan' });
      return res.json(theme);
    });

    app.get('/api/themes/:id/draft', async (req, res) => {
      const id = await resolveExistingThemeId(req.params.id);
      if (!id) return res.status(404).json({ error: 'Tema tidak ditemukan' });
      const hist = forgeDraftHistory.get(id);
      return res.json({
        exists: Boolean(hist),
        changed: hist ? Array.from(hist.changed) : [],
        settingsChanged: false,
        updatedAt: hist ? hist.updatedAt : null,
      });
    });

    app.post('/api/themes/:id/draft/apply', async (req, res) => {
      const id = await resolveExistingThemeId(req.params.id);
      const filePath = id ? resolveThemePath(id) : null;
      if (!id || !filePath) return res.status(404).json({ error: 'Tema tidak ditemukan' });

      const body = (req.body ?? {}) as { entryId?: unknown; v4?: unknown };
      const entryId = typeof body.entryId === 'string' ? body.entryId.trim() : '';
      if (!entryId || !body.v4 || typeof body.v4 !== 'object' || Array.isArray(body.v4)) {
        return res.status(400).json({ error: 'Payload { entryId, v4 } tidak valid' });
      }

      const theme = await readThemeFile(id);
      if (!theme) return res.status(404).json({ error: 'Tema tidak ditemukan' });

      const nextEntries = structuredClone(theme.entries) as Array<Record<string, unknown>>;
      const entry = nextEntries.find((e) => e && e.id === entryId);
      if (!entry) {
        return res.status(404).json({ error: `Entry "${entryId}" tidak ditemukan di tema ${id}` });
      }

      const rawV4 = { ...(body.v4 as Record<string, unknown>) };
      delete rawV4._meta;
      delete rawV4.dust3dGraph;
      delete rawV4.normalPostProcess;
      delete rawV4.gouraudSettings;
      const primitives = Array.isArray(rawV4.primitives)
        ? rawV4.primitives
        : Array.isArray(rawV4.parts)
          ? rawV4.parts
          : [];
      delete rawV4.primitives;

      const assetsV4 = Array.isArray(theme.assetsV4)
        ? (structuredClone(theme.assetsV4) as Array<Record<string, unknown>>)
        : [];
      let target: 'character' | 'v4' | 'assetsV4' = 'character';
      let assetIndex = -1;
      let oldV4: Record<string, unknown> = {};

      const entryChar =
        entry.character && typeof entry.character === 'object'
          ? (entry.character as Record<string, unknown>)
          : null;
      if (entryChar?.__v4 && typeof entryChar.__v4 === 'object') {
        target = 'character';
        oldV4 = entryChar.__v4 as Record<string, unknown>;
      } else if (entry.v4 && typeof entry.v4 === 'object') {
        target = 'v4';
        oldV4 = entry.v4 as Record<string, unknown>;
      } else {
        const assetId = typeof entry.assetId === 'string' ? entry.assetId : null;
        const registryId = typeof entry.registryId === 'string' ? entry.registryId : null;
        const idx = assetsV4.findIndex(
          (a) =>
            a &&
            typeof a === 'object' &&
            ((assetId && a.id === assetId) || (registryId && a.registryId === registryId)),
        );
        if (idx >= 0) {
          target = 'assetsV4';
          assetIndex = idx;
          oldV4 = assetsV4[idx];
        }
      }

      const merged: Record<string, unknown> = {
        ...oldV4,
        ...rawV4,
        id: target === 'assetsV4' && typeof oldV4.id === 'string' && oldV4.id ? oldV4.id : entryId,
        parts: primitives,
      };
      delete merged.primitives;
      delete merged.mirrorX;
      if ('customAnimations' in rawV4) {
        const normalizedAnims = normalizeAnimationsForStorage(rawV4.customAnimations);
        if (normalizedAnims.length > 0) merged.customAnimations = normalizedAnims;
        else delete merged.customAnimations;
      } else {
        delete merged.customAnimations;
      }

      if (target === 'v4') {
        entry.v4 = merged;
      } else if (target === 'assetsV4') {
        assetsV4[assetIndex] = merged;
      } else {
        entry.character = { ...(entryChar ?? {}), __v4: merged };
      }

      const now = Date.now();
      const updatedTheme: StoredThemePayload = {
        ...theme,
        updatedAt: now,
        assetsUpdatedAt: now,
        entries: nextEntries,
        entriesHash: computeEntriesHash(nextEntries),
        ...(assetsV4.length > 0 ? { assetsV4 } : {}),
      };

      try {
        await writeJsonAtomic(filePath, updatedTheme);
        let hist = forgeDraftHistory.get(id);
        if (!hist) {
          hist = { changed: new Set(), updatedAt: now };
          forgeDraftHistory.set(id, hist);
        }
        hist.changed.add(entryId);
        hist.updatedAt = now;
        return res.json({
          ok: true,
          id,
          entryId,
          updatedAt: now,
          changed: Array.from(hist.changed),
        });
      } catch (err) {
        return res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
      }
    });

    app.get('/api/themes/:id/download', async (req, res) => {
      const id = await resolveExistingThemeId(req.params.id);
      const filePath = id ? resolveThemePath(id) : null;
      if (!id || !filePath) return res.status(404).json({ error: 'Tema tidak ditemukan' });
      try {
        const raw = await fs.readFile(filePath, 'utf8');
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${id}.json"`);
        return res.send(raw);
      } catch (err) {
        return res.status(404).json({ error: err instanceof Error ? err.message : 'Tema tidak ditemukan' });
      }
    });
  }

  // Prevent unmatched /api/* paths from falling through to Vite SPA index.html
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  const BATTLEVID_DIR = path.resolve(__dirname, '..', 'battlevid');
  const BATTLEVID_DIST = path.resolve(BATTLEVID_DIR, 'dist');
  const BATTLEFORGE_DIR = path.resolve(__dirname, '..', 'battleforge');
  const BATTLEFORGE_DIST = path.resolve(BATTLEFORGE_DIR, 'dist');
  const hasExternalForgeIndex = await fs
    .access(path.join(BATTLEFORGE_DIR, 'index.html'))
    .then(() => true, () => false);
  const hasExternalForgeDist = await fs
    .access(path.join(BATTLEFORGE_DIST, 'index.html'))
    .then(() => true, () => false);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    const viteBv = await createViteServer({
      root: BATTLEVID_DIR,
      base: '/battlevid/',
      server: { middlewareMode: true, hmr: { port: 24679 } },
      appType: 'custom',
    });
    app.get(['/battlevid', '/battlevid/', '/battlevid/index.html'], async (req, res, next) => {
      try {
        const html = await fs.readFile(path.resolve(BATTLEVID_DIR, 'index.html'), 'utf-8');
        const transformed = await viteBv.transformIndexHtml(req.originalUrl, html);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(transformed);
      } catch (e) {
        next(e);
      }
    });
    app.use((req, res, next) => {
      if (req.path === '/battlevid' || req.path.startsWith('/battlevid/')) {
        viteBv.middlewares(req, res, next);
      } else {
        next();
      }
    });

    if (hasExternalForgeIndex) {
      const viteForge = await createViteServer({
        root: BATTLEFORGE_DIR,
        base: '/battleforge/',
        server: { middlewareMode: true, hmr: { port: 24680 } },
        appType: 'custom',
      });
      const mountSubApp = async (prefix: string, rootDir: string, viteInst: typeof viteBv) => {
        app.get([prefix, `${prefix}/`, `${prefix}/index.html`], async (req, res, next) => {
          try {
            const html = await fs.readFile(path.resolve(rootDir, 'index.html'), 'utf-8');
            const transformed = await viteInst.transformIndexHtml(req.originalUrl, html);
            res.status(200).set({ 'Content-Type': 'text/html' }).end(transformed);
          } catch (e) {
            next(e);
          }
        });
        app.use((req, res, next) => {
          if (req.path === prefix || req.path.startsWith(`${prefix}/`)) {
            viteInst.middlewares(req, res, next);
          } else {
            next();
          }
        });
      };
      await mountSubApp('/battleforge', BATTLEFORGE_DIR, viteForge);
    } else {
      app.get(['/battleforge', '/battleforge/', '/battleforge/index.html'], (_req, res) => {
        res.redirect(302, '/battleforge.html');
      });
    }
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use('/battlevid', express.static(BATTLEVID_DIST));
    app.get(['/battlevid', '/battlevid/*'], (_req, res) => {
      res.sendFile(path.join(BATTLEVID_DIST, 'index.html'), (err) => {
        if (err) {
          res
            .status(503)
            .type('text/plain')
            .send('Battlevid belum di-build. Jalankan `npm run build` di ~/git/game/battlevid, lalu restart server battle2.');
        }
      });
    });
    if (hasExternalForgeDist) {
      const mountDistSpa = (prefix: string, distDir: string, label: string) => {
        app.use(prefix, express.static(distDir));
        app.get([prefix, `${prefix}/*`], (_req, res) => {
          res.sendFile(path.join(distDir, 'index.html'), (err) => {
            if (err) {
              res
                .status(503)
                .type('text/plain')
                .send(`${label} belum di-build. Jalankan \`npm run build\` di folder ${label}, lalu restart server battle2.`);
            }
          });
        });
      };
      mountDistSpa('/battleforge', BATTLEFORGE_DIST, 'battleforge');
    } else {
      app.get(['/battleforge', '/battleforge/', '/battleforge/*'], (_req, res) => {
        res.redirect(302, '/battleforge.html');
      });
    }
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });

  if (process.env.DISABLE_PURR_RELAY !== '1') {
    const relayPort = Number(process.env.PURR_RELAY_PORT ?? 5280);
    const relayScript = path.resolve(__dirname, 'node_modules', '@purrnet', 'vite', 'bin', 'purr-relay.mjs');
    try {
      const relayChild = spawn(process.execPath, [relayScript], {
        cwd: __dirname,
        env: { ...process.env, PORT: String(relayPort) },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      relayChild.stdout?.on('data', (chunk: Buffer) => {
        const line = chunk.toString('utf8').trim();
        if (line) console.log(`[purr-relay] ${line}`);
      });
      relayChild.stderr?.on('data', (chunk: Buffer) => {
        const line = chunk.toString('utf8').trim();
        if (line) console.warn(`[purr-relay] ${line}`);
      });
      relayChild.on('error', (err) => {
        console.warn(`[purr-relay] failed to start: ${err.message}`);
      });
      const stopRelay = () => {
        if (!relayChild.killed) relayChild.kill('SIGTERM');
      };
      process.once('exit', stopRelay);
      process.once('SIGINT', () => {
        stopRelay();
        process.exit(0);
      });
      process.once('SIGTERM', () => {
        stopRelay();
        process.exit(0);
      });
    } catch (err) {
      console.warn('[purr-relay] skipped:', err instanceof Error ? err.message : String(err));
    }
  }
}

startServer();
