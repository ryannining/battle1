import express from 'express';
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

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeRooms: rooms.size });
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
    const { baseUrl, apiKey, model, temperature, messages } = (req.body ?? {}) as Record<string, unknown>;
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
        body: JSON.stringify({ model, messages, temperature: typeof temperature === 'number' ? temperature : 0.5, stream: false }),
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
