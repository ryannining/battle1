import express from 'express';
import fs from 'fs/promises';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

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

function resolveThemeAtlasPaths(id: string): { jsonPath: string; pngPath: string; depthPath: string } | null {
  const safeId = sanitizeThemeId(id);
  if (!safeId) return null;
  const jsonPath = path.resolve(THEMES_DIR, `${safeId}.atlas.json`);
  const pngPath = path.resolve(THEMES_DIR, `${safeId}.atlas.png`);
  const depthPath = path.resolve(THEMES_DIR, `${safeId}.atlas.depth.png`);
  if (!jsonPath.startsWith(THEMES_DIR + path.sep) || !pngPath.startsWith(THEMES_DIR + path.sep) || !depthPath.startsWith(THEMES_DIR + path.sep)) return null;
  return { jsonPath, pngPath, depthPath };
}

interface StoredThemeMeta {
  activeThemeId: string;
  defaultBakeSettings?: Record<string, unknown>;
  defaultUpdatedAt?: number;
}

interface StoredThemePayload {
  id: string;
  name: string;
  updatedAt: number;
  entries: unknown[];
  textConfig?: Record<string, unknown>;
  projectiles?: Record<string, unknown>;
  bakeSettings?: Record<string, unknown>;
  music?: Record<string, unknown>;
  sfx?: Record<string, unknown>;
  factions?: unknown[];
  terrainPalette?: Record<string, unknown>;
  uiTheme?: Record<string, unknown>;
  unitStats?: Record<string, unknown>;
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
      ...(typeof parsed.defaultUpdatedAt === 'number' ? { defaultUpdatedAt: parsed.defaultUpdatedAt } : {}),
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
    ...(typeof (meta.defaultUpdatedAt ?? prev.defaultUpdatedAt) === 'number'
      ? { defaultUpdatedAt: meta.defaultUpdatedAt ?? prev.defaultUpdatedAt }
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
      entries: Array.isArray(parsed.entries) ? parsed.entries : [],
      ...(parsed.textConfig && typeof parsed.textConfig === 'object' ? { textConfig: parsed.textConfig } : {}),
      ...(parsed.projectiles && typeof parsed.projectiles === 'object' ? { projectiles: parsed.projectiles } : {}),
      ...(parsed.bakeSettings && typeof parsed.bakeSettings === 'object' ? { bakeSettings: parsed.bakeSettings } : {}),
      ...(parsed.music && typeof parsed.music === 'object' ? { music: parsed.music } : {}),
      ...(parsed.sfx && typeof parsed.sfx === 'object' ? { sfx: parsed.sfx } : {}),
      ...(Array.isArray(parsed.factions) ? { factions: parsed.factions } : {}),
      ...(parsed.terrainPalette && typeof parsed.terrainPalette === 'object' ? { terrainPalette: parsed.terrainPalette } : {}),
      ...(parsed.uiTheme && typeof parsed.uiTheme === 'object' ? { uiTheme: parsed.uiTheme } : {}),
      ...(parsed.unitStats && typeof parsed.unitStats === 'object' ? { unitStats: parsed.unitStats } : {}),
    };
  } catch {
    return null;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '40mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeRooms: rooms.size });
  });

  app.get('/api/voxel-themes', async (_req, res) => {
    try {
      await ensureThemesDir();
      const meta = await readThemeMeta();
      const files = await fs.readdir(THEMES_DIR);
      const fileSet = new Set(files);
      const normBake = (b?: Record<string, unknown>) => ({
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
      });
      const inspectAtlas = async (
        id: string,
        expectedUpdatedAt: number,
        expectedBake?: Record<string, unknown>,
      ): Promise<{
        hasBakedAtlas: boolean;
        atlasUpToDate: boolean;
        atlasStatusReason?: 'missing' | 'outdated_schema' | 'theme_modified' | 'bake_settings_changed';
      }> => {
        if (!fileSet.has(`${id}.atlas.json`) || !fileSet.has(`${id}.atlas.png`)) {
          return { hasBakedAtlas: false, atlasUpToDate: false, atlasStatusReason: 'missing' };
        }
        try {
          const atlasPaths = resolveThemeAtlasPaths(id);
          if (!atlasPaths) return { hasBakedAtlas: false, atlasUpToDate: false, atlasStatusReason: 'missing' };
          const raw = await fs.readFile(atlasPaths.jsonPath, 'utf8');
          const man = JSON.parse(raw) as {
            schemaVersion?: number;
            themeUpdatedAt?: number;
            bakeSettings?: Record<string, unknown>;
          };
          if (man?.schemaVersion !== 10) {
            return { hasBakedAtlas: true, atlasUpToDate: false, atlasStatusReason: 'outdated_schema' };
          }
          if (expectedUpdatedAt > 0 && man.themeUpdatedAt !== expectedUpdatedAt) {
            return { hasBakedAtlas: true, atlasUpToDate: false, atlasStatusReason: 'theme_modified' };
          }
          if (expectedBake) {
            const a = normBake(man.bakeSettings);
            const b = normBake(expectedBake);
            if (
              a.sunIntensity !== b.sunIntensity ||
              a.ambientIntensity !== b.ambientIntensity ||
              a.aoRays !== b.aoRays ||
              a.maxSupersample !== b.maxSupersample ||
              a.sharpen !== b.sharpen ||
              a.gamma !== b.gamma ||
              a.sunAzimuth !== b.sunAzimuth ||
              a.sunElevation !== b.sunElevation ||
              a.ruinHeightRatio !== b.ruinHeightRatio ||
              a.wallRuinHeightRatio !== b.wallRuinHeightRatio ||
              a.ruinSpread !== b.ruinSpread ||
              a.ruinScorch !== b.ruinScorch
            ) {
              return { hasBakedAtlas: true, atlasUpToDate: false, atlasStatusReason: 'bake_settings_changed' };
            }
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
          atlasStatusReason?: 'missing' | 'outdated_schema' | 'theme_modified' | 'bake_settings_changed';
        }
      >();
      const defaultFile = await readThemeFile('default');
      if (!defaultFile) {
        const defAtlas = await inspectAtlas('default', meta.defaultUpdatedAt ?? 0, meta.defaultBakeSettings);
        map.set('default', {
          id: 'default',
          name: 'Default',
          updatedAt: meta.defaultUpdatedAt ?? 0,
          entryCount: 36,
          builtin: true,
          ...defAtlas,
        });
      }
      for (const f of files) {
        if (!f.endsWith('.json') || f === '_meta.json' || f.endsWith('.atlas.json')) continue;
        const id = sanitizeThemeId(f.slice(0, -5));
        if (!id) continue;
        const payload = await readThemeFile(id);
        if (!payload) continue;
        const tcBake = (payload.textConfig?.bakeSettings && typeof payload.textConfig.bakeSettings === 'object')
          ? (payload.textConfig.bakeSettings as Record<string, unknown>)
          : undefined;
        const atlasInfo = await inspectAtlas(id, payload.updatedAt, payload.bakeSettings ?? tcBake);
        map.set(id, {
          id: payload.id,
          name: payload.name,
          updatedAt: payload.updatedAt,
          entryCount: payload.entries.length,
          ...atlasInfo,
        });
      }
      const activeThemeId = map.has(meta.activeThemeId) ? meta.activeThemeId : 'default';
      return res.json({
        activeThemeId,
        themes: Array.from(map.values()).sort((a, b) => (a.id === 'default' ? -1 : b.id === 'default' ? 1 : b.updatedAt - a.updatedAt)),
      });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/voxel-themes/active', async (_req, res) => {
    try {
      const meta = await readThemeMeta();
      const theme = await readThemeFile(meta.activeThemeId);
      if (theme) return res.json({ activeThemeId: theme.id, theme });
      if (meta.activeThemeId === 'default') {
        return res.json({
          activeThemeId: 'default',
          theme: {
            id: 'default',
            name: 'Default',
            updatedAt: meta.defaultUpdatedAt ?? 0,
            entries: [],
            ...(meta.defaultBakeSettings ? { bakeSettings: meta.defaultBakeSettings } : {}),
            builtinOnly: true,
          },
        });
      }
      await writeThemeMeta({ activeThemeId: 'default' });
      return res.json({
        activeThemeId: 'default',
        theme: {
          id: 'default',
          name: 'Default',
          updatedAt: meta.defaultUpdatedAt ?? 0,
          entries: [],
          ...(meta.defaultBakeSettings ? { bakeSettings: meta.defaultBakeSettings } : {}),
          builtinOnly: true,
        },
      });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/voxel-themes/:id', async (req, res) => {
    const id = sanitizeThemeId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid theme id' });
    const theme = await readThemeFile(id);
    if (theme) return res.json(theme);
    if (id === 'default') {
      const meta = await readThemeMeta();
      return res.json({
        id: 'default',
        name: 'Default',
        updatedAt: meta.defaultUpdatedAt ?? 0,
        entries: [],
        ...(meta.defaultBakeSettings ? { bakeSettings: meta.defaultBakeSettings } : {}),
        builtinOnly: true,
      });
    }
    return res.status(404).json({ error: 'Theme not found' });
  });

  app.put('/api/voxel-themes/:id', async (req, res) => {
    const id = sanitizeThemeId(req.params.id);
    const filePath = id ? resolveThemePath(id) : null;
    if (!id || !filePath) return res.status(400).json({ error: 'Invalid theme id (use letters, numbers, - or _)' });
    const body = (req.body ?? {}) as { name?: unknown; entries?: unknown; textConfig?: unknown; projectiles?: unknown; bakeSettings?: unknown; music?: unknown; sfx?: unknown; factions?: unknown; terrainPalette?: unknown; uiTheme?: unknown; unitStats?: unknown; activate?: unknown };
    if (!Array.isArray(body.entries) || body.entries.length > 300) {
      return res.status(400).json({ error: 'entries must be an array (max 300)' });
    }
    const existing = await readThemeFile(id);
    const sanitizedEntries = body.entries.filter((e) => e && typeof e === 'object' && typeof (e as Record<string, unknown>).character === 'object');
    const nextTextConfig =
      body.textConfig && typeof body.textConfig === 'object'
        ? (body.textConfig as Record<string, unknown>)
        : existing?.textConfig;
    const nextProjectiles =
      body.projectiles && typeof body.projectiles === 'object'
        ? (body.projectiles as Record<string, unknown>)
        : existing?.projectiles;
    const nextBakeSettings =
      body.bakeSettings && typeof body.bakeSettings === 'object' && !Array.isArray(body.bakeSettings)
        ? (body.bakeSettings as Record<string, unknown>)
        : existing?.bakeSettings;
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
    const payload: StoredThemePayload = {
      id,
      name: typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 64) : id,
      updatedAt: Date.now(),
      entries: sanitizedEntries,
      ...(nextTextConfig ? { textConfig: nextTextConfig } : {}),
      ...(nextProjectiles ? { projectiles: nextProjectiles } : {}),
      ...(nextBakeSettings ? { bakeSettings: nextBakeSettings } : {}),
      ...(nextMusic ? { music: nextMusic } : {}),
      ...(nextSfx ? { sfx: nextSfx } : {}),
      ...(nextFactions && nextFactions.length > 0 ? { factions: nextFactions } : {}),
      ...(nextTerrainPalette ? { terrainPalette: nextTerrainPalette } : {}),
      ...(nextUiTheme ? { uiTheme: nextUiTheme } : {}),
      ...(nextUnitStats ? { unitStats: nextUnitStats } : {}),
    };
    try {
      await ensureThemesDir();
      await fs.writeFile(filePath, JSON.stringify(payload, null, 2), 'utf8');
      if (body.activate === true) {
        await writeThemeMeta({ activeThemeId: id });
      }
      return res.json({ ok: true, id: payload.id, name: payload.name, updatedAt: payload.updatedAt, entryCount: payload.entries.length });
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
      updatedAt: Date.now(),
      textConfig: tc,
      ...(nextProjectiles ? { projectiles: nextProjectiles } : {}),
    };
    try {
      await fs.writeFile(filePath, JSON.stringify(payload, null, 2), 'utf8');
      return res.json({ ok: true, id: payload.id, updatedAt: payload.updatedAt, textConfig: payload.textConfig });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.patch('/api/voxel-themes/:id/bake-settings', async (req, res) => {
    const id = sanitizeThemeId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid theme id' });
    const body = (req.body ?? {}) as { bakeSettings?: unknown };
    if (!body.bakeSettings || typeof body.bakeSettings !== 'object' || Array.isArray(body.bakeSettings)) {
      return res.status(400).json({ error: 'bakeSettings must be an object' });
    }
    const bs = body.bakeSettings as Record<string, unknown>;
    const existingDefault = id === 'default' ? await readThemeFile('default') : null;
    if (id === 'default' && !existingDefault) {
      const meta = await readThemeMeta();
      const now = Date.now();
      await writeThemeMeta({ activeThemeId: meta.activeThemeId, defaultBakeSettings: bs, defaultUpdatedAt: now });
      return res.json({ ok: true, id: 'default', name: 'Default', updatedAt: now, bakeSettings: bs });
    }
    const filePath = resolveThemePath(id);
    if (!filePath) return res.status(400).json({ error: 'Invalid theme id' });
    const existing = await readThemeFile(id);
    if (!existing) return res.status(404).json({ error: 'Theme not found' });
    const payload: StoredThemePayload = {
      ...existing,
      updatedAt: Date.now(),
      bakeSettings: bs,
    };
    try {
      await fs.writeFile(filePath, JSON.stringify(payload, null, 2), 'utf8');
      return res.json({ ok: true, id: payload.id, name: payload.name, updatedAt: payload.updatedAt, bakeSettings: payload.bakeSettings });
    } catch (err) {
      return res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/voxel-themes/:id/activate', async (req, res) => {
    const id = sanitizeThemeId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid theme id' });
    if (id !== 'default') {
      const existing = await readThemeFile(id);
      if (!existing) return res.status(404).json({ error: 'Theme not found' });
    }
    await writeThemeMeta({ activeThemeId: id });
    return res.json({ ok: true, activeThemeId: id });
  });

  app.get('/api/voxel-themes/:id/atlas.json', async (req, res) => {
    const id = sanitizeThemeId(req.params.id);
    const atlasPaths = id ? resolveThemeAtlasPaths(id) : null;
    if (!id || !atlasPaths) return res.status(400).json({ error: 'Invalid theme id' });
    try {
      const raw = await fs.readFile(atlasPaths.jsonPath, 'utf8');
      return res.type('application/json').send(raw);
    } catch {
      return res.status(404).json({ error: 'Baked atlas not found' });
    }
  });

  app.get('/api/voxel-themes/:id/atlas.png', async (req, res) => {
    const id = sanitizeThemeId(req.params.id);
    const atlasPaths = id ? resolveThemeAtlasPaths(id) : null;
    if (!id || !atlasPaths) return res.status(400).json({ error: 'Invalid theme id' });
    try {
      const buf = await fs.readFile(atlasPaths.pngPath);
      return res.type('image/png').send(buf);
    } catch {
      return res.status(404).json({ error: 'Baked atlas PNG not found' });
    }
  });

  app.get('/api/voxel-themes/:id/atlas.depth.png', async (req, res) => {
    const id = sanitizeThemeId(req.params.id);
    const atlasPaths = id ? resolveThemeAtlasPaths(id) : null;
    if (!id || !atlasPaths) return res.status(400).json({ error: 'Invalid theme id' });
    try {
      const buf = await fs.readFile(atlasPaths.depthPath);
      return res.type('image/png').send(buf);
    } catch {
      return res.status(404).json({ error: 'Baked atlas depth PNG not found' });
    }
  });

  app.put('/api/voxel-themes/:id/atlas', async (req, res) => {
    const id = sanitizeThemeId(req.params.id);
    const atlasPaths = id ? resolveThemeAtlasPaths(id) : null;
    if (!id || !atlasPaths) return res.status(400).json({ error: 'Invalid theme id' });
    const body = (req.body ?? {}) as { manifest?: unknown; pngDataUrl?: unknown; depthDataUrl?: unknown; activate?: unknown };
    if (!body.manifest || typeof body.manifest !== 'object' || typeof body.pngDataUrl !== 'string') {
      return res.status(400).json({ error: 'manifest and pngDataUrl required' });
    }
    const m = body.manifest as Record<string, unknown>;
    if (!m.rects || typeof m.rects !== 'object' || typeof m.size !== 'number') {
      return res.status(400).json({ error: 'Invalid atlas manifest' });
    }
    const prefix = 'data:image/png;base64,';
    if (!body.pngDataUrl.startsWith(prefix)) {
      return res.status(400).json({ error: 'pngDataUrl must be a base64 PNG data URL' });
    }
    const pngBuf = Buffer.from(body.pngDataUrl.slice(prefix.length), 'base64');
    if (pngBuf.length === 0 || pngBuf.length > 30 * 1024 * 1024) {
      return res.status(400).json({ error: 'PNG atlas size out of allowed bounds' });
    }
    // Optional per-pixel depth atlas. A save without depth must drop any
    // previously stored depth file + marker: a depth PNG baked from an older
    // atlas layout would misalign against the new color atlas.
    let depthBuf: Buffer | null = null;
    if (body.depthDataUrl !== undefined) {
      if (typeof body.depthDataUrl !== 'string' || !body.depthDataUrl.startsWith(prefix)) {
        return res.status(400).json({ error: 'depthDataUrl must be a base64 PNG data URL' });
      }
      depthBuf = Buffer.from(body.depthDataUrl.slice(prefix.length), 'base64');
      if (depthBuf.length === 0 || depthBuf.length > 30 * 1024 * 1024) {
        return res.status(400).json({ error: 'Depth PNG atlas size out of allowed bounds' });
      }
    }
    try {
      await ensureThemesDir();
      // Keep theme JSON & atlas manifest synchronized so prebaked atlas is accepted immediately at game start
      let stampedUpdatedAt = typeof m.themeUpdatedAt === 'number' ? m.themeUpdatedAt : 0;
      const defaultFile = id === 'default' ? await readThemeFile('default') : null;
      if (id === 'default' && !defaultFile) {
        const meta = await readThemeMeta();
        if (m.bakeSettings && typeof m.bakeSettings === 'object' && !Array.isArray(m.bakeSettings)) {
          const nextUpdatedAt = meta.defaultUpdatedAt ?? Date.now();
          await writeThemeMeta({
            activeThemeId: body.activate === true ? 'default' : meta.activeThemeId,
            defaultBakeSettings: m.bakeSettings as Record<string, unknown>,
            defaultUpdatedAt: nextUpdatedAt,
          });
          stampedUpdatedAt = nextUpdatedAt;
        } else {
          stampedUpdatedAt = meta.defaultUpdatedAt ?? stampedUpdatedAt;
        }
      } else {
        const existing = await readThemeFile(id);
        if (existing) {
          stampedUpdatedAt = existing.updatedAt;
          if (m.bakeSettings && typeof m.bakeSettings === 'object' && !Array.isArray(m.bakeSettings)) {
            const themePath = resolveThemePath(id);
            if (themePath) {
              const updatedTheme: StoredThemePayload = {
                ...existing,
                bakeSettings: m.bakeSettings as Record<string, unknown>,
              };
              await fs.writeFile(themePath, JSON.stringify(updatedTheme, null, 2), 'utf8');
            }
          }
        }
      }
      const nextManifest: Record<string, unknown> = { ...m, themeUpdatedAt: stampedUpdatedAt };
      if (depthBuf) {
        nextManifest.depthThemeUpdatedAt = stampedUpdatedAt;
        await fs.writeFile(atlasPaths.depthPath, depthBuf);
      } else {
        delete nextManifest.depthThemeUpdatedAt;
        await fs.unlink(atlasPaths.depthPath).catch(() => {});
      }
      await fs.writeFile(atlasPaths.pngPath, pngBuf);
      await fs.writeFile(atlasPaths.jsonPath, JSON.stringify(nextManifest), 'utf8');
      if (body.activate === true) {
        await writeThemeMeta({ activeThemeId: id });
      }
      return res.json({ ok: true, id, bytes: pngBuf.length, themeUpdatedAt: stampedUpdatedAt });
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
      await fs.unlink(atlasPaths.pngPath).catch(() => {});
      await fs.unlink(atlasPaths.depthPath).catch(() => {});
    }
    const meta = await readThemeMeta();
    if (meta.activeThemeId === id) {
      await writeThemeMeta({ activeThemeId: 'default' });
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

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
