import { Session, Simulation, type HostingMode, type Status } from '@purrnet/cheetah';
import {
  BattleMatch,
  NetOrderKind,
  setCheetahMatchCallbacks,
  type CheetahMatchCallbacks,
} from './cheetahMatch';
import type { FactionSide } from '../types/game';

export interface CheetahSessionConfig {
  mode: 'lan' | 'online';
  relayUrl?: string;
  projectKey?: string;
}

export interface CheetahBridgeState {
  status: Status;
  playerCount: number;
  localSide: FactionSide;
  connected: boolean;
  isHost: boolean;
}

let _sim: Simulation | null = null;
let _rafId = 0;
let _playerCount = 0;
const _statusListeners = new Set<(state: CheetahBridgeState) => void>();

function buildState(): CheetahBridgeState {
  const status: Status = _sim?.status ?? {
    state: 'offline',
    player: 0,
    room: '',
    server: false,
    ping: 0,
    joinProgress: 0,
    message: '',
    reason: 'left',
  };
  const localSide: FactionSide = status.player === 2 ? 'defender' : 'attacker';
  return {
    status,
    playerCount: _playerCount,
    localSide,
    connected: status.state === 'connected',
    isHost: status.player === 1 || status.server,
  };
}

function notifyStatus(): void {
  const snap = buildState();
  for (const fn of _statusListeners) fn(snap);
}

function startFrameLoop(): void {
  if (_rafId) return;
  let lastState = '';
  const step = () => {
    if (!_sim) {
      _rafId = 0;
      return;
    }
    _sim.frame();
    const st = _sim.status;
    const key = `${st.state}|${st.player}|${st.room}|${st.ping}|${_playerCount}|${st.message}`;
    if (key !== lastState) {
      lastState = key;
      notifyStatus();
    }
    _rafId = requestAnimationFrame(step);
  };
  _rafId = requestAnimationFrame(step);
}

function stopFrameLoop(): void {
  if (_rafId) {
    cancelAnimationFrame(_rafId);
    _rafId = 0;
  }
}

async function ensureSimulationLoaded(cfg: CheetahSessionConfig): Promise<Simulation> {
  if (_sim) {
    return _sim;
  }
  const { game } = await import('../game/game.js');
  const relay = cfg.mode === 'lan' ? cfg.relayUrl?.trim() || undefined : undefined;
  const resolvedProjectKey = cfg.projectKey?.trim() || import.meta.env.VITE_PURRNET_PROJECT || undefined;
  const hosting: HostingMode = cfg.mode === 'online' && resolvedProjectKey ? 'consensus' : 'player-hosted';
  _sim = await Simulation.load(game, {
    hosting,
    relay,
    projectKey: cfg.projectKey?.trim() || import.meta.env.VITE_PURRNET_PROJECT,
    start: false,
  });
  startFrameLoop();
  notifyStatus();
  return _sim;
}

export function subscribeCheetahStatus(fn: (state: CheetahBridgeState) => void): () => void {
  _statusListeners.add(fn);
  fn(buildState());
  return () => {
    _statusListeners.delete(fn);
  };
}

export function pumpCheetahFrame(): void {
  if (!_sim) return;
  _sim.frame();
}

export function setBridgeMatchCallbacks(callbacks: CheetahMatchCallbacks): void {
  setCheetahMatchCallbacks({
    ...callbacks,
    onRoster: (count) => {
      _playerCount = count;
      notifyStatus();
      callbacks.onRoster?.(count);
    },
  });
}

export function getCheetahState(): CheetahBridgeState {
  return buildState();
}

export async function openCheetahRoom(cfg: CheetahSessionConfig): Promise<{ ok: boolean; room: string; message: string }> {
  await ensureSimulationLoaded(cfg);
  const res = await Session.open();
  notifyStatus();
  return { ok: res.ok, room: res.room, message: res.message };
}

export async function joinCheetahRoom(
  code: string,
  cfg: CheetahSessionConfig,
): Promise<{ ok: boolean; room: string; message: string }> {
  await ensureSimulationLoaded(cfg);
  const res = await Session.join(code.trim().toUpperCase());
  notifyStatus();
  return { ok: res.ok, room: res.room, message: res.message };
}

export async function leaveCheetahRoom(): Promise<void> {
  try {
    if (_sim) {
      await Session.leave();
    }
  } finally {
    stopFrameLoop();
    _sim = null;
    _playerCount = 0;
    notifyStatus();
  }
}

export function startCheetahBattle(params: {
  seed: number;
  mapId: string;
  weather: string;
  timeOfDay: string;
  attackerTheme: string;
  defenderTheme: string;
}): void {
  if (!_sim) return;
  BattleMatch.startMatch(
    params.seed | 0,
    params.mapId,
    params.weather,
    params.timeOfDay,
    params.attackerTheme,
    params.defenderTheme,
  );
}

export function sendCheetahOrder(
  kind: NetOrderKind,
  a = 0,
  b = 0,
  c = 0,
  d = 0,
  text = '',
): void {
  if (!_sim) return;
  BattleMatch.sendOrder(kind, a, b, c, d, text);
}

export function restartCheetahBattle(newSeed: number): void {
  if (!_sim) return;
  BattleMatch.restartMatch(newSeed | 0);
}

export { NetOrderKind };
