import React, { useEffect, useRef, useState } from 'react';
import { Copy, Globe, Laptop, Play, RefreshCw, Users, Wifi, X } from 'lucide-react';
import {
  getCheetahState,
  joinCheetahRoom,
  leaveCheetahRoom,
  openCheetahRoom,
  setBridgeMatchCallbacks,
  startCheetahBattle,
  subscribeCheetahStatus,
  type CheetahBridgeState,
} from '../net/cheetahBridge';
import type { FactionSide, LanguageMode, TimeOfDay, WeatherType } from '../types/game';

export interface MultiplayerLaunchPayload {
  seed: number;
  mapId: string;
  weather: WeatherType;
  timeOfDay: TimeOfDay;
  attackerTheme: string;
  defenderTheme: string;
  localSide: FactionSide;
}

interface LanRoomItem {
  code: string;
  title: string;
  relayUrl: string;
  mode: 'lan' | 'online';
  playerCount: number;
  maxPlayers: number;
}

interface MultiplayerLobbyModalProps {
  open: boolean;
  language: LanguageMode;
  defaultMapId: string;
  defaultWeather: WeatherType;
  defaultTimeOfDay: TimeOfDay;
  defaultThemeId: string;
  initialJoinCode?: string;
  initialRelayUrl?: string;
  onClose: () => void;
  onLaunchBattle: (payload: MultiplayerLaunchPayload) => void;
}

const PROJECT_KEY_STORAGE = 'battle2_purrnet_project_key';

export const MultiplayerLobbyModal: React.FC<MultiplayerLobbyModalProps> = ({
  open,
  language,
  defaultMapId,
  defaultWeather,
  defaultTimeOfDay,
  defaultThemeId,
  initialJoinCode = '',
  initialRelayUrl = '',
  onClose,
  onLaunchBattle,
}) => {
  const isId = language === 'id';
  const [connMode, setConnMode] = useState<'lan' | 'online'>(() => {
    if (initialJoinCode) return initialRelayUrl ? 'lan' : 'online';
    if (typeof window !== 'undefined' && window.location.protocol === 'https:') return 'online';
    return 'lan';
  });
  const [relayUrl, setRelayUrl] = useState<string>(initialRelayUrl || 'ws://127.0.0.1:5280');
  const [projectKey, setProjectKey] = useState<string>(() => {
    try {
      return window.localStorage.getItem(PROJECT_KEY_STORAGE) || import.meta.env.VITE_PURRNET_PROJECT || '';
    } catch {
      return import.meta.env.VITE_PURRNET_PROJECT || '';
    }
  });
  const [roomTitle, setRoomTitle] = useState<string>('');
  const [lanIps, setLanIps] = useState<string[]>([]);
  const [lanRooms, setLanRooms] = useState<LanRoomItem[]>([]);
  const [joinCode, setJoinCode] = useState<string>(initialJoinCode);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [bridgeState, setBridgeState] = useState<CheetahBridgeState>(() => getCheetahState());
  const autoStartedRef = useRef(false);
  const autoJoinedRef = useRef(false);

  useEffect(() => {
    if (!open) {
      autoStartedRef.current = false;
      return;
    }
    const unsub = subscribeCheetahStatus(setBridgeState);
    return unsub;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    fetch('/api/network-info')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { lanIps?: string[]; defaultRelayPort?: number } | null) => {
        if (!data) return;
        const ips = Array.isArray(data.lanIps) ? data.lanIps : [];
        setLanIps(ips);
        if (!initialRelayUrl && ips.length > 0) {
          setRelayUrl(`ws://${ips[0]}:${data.defaultRelayPort ?? 5280}`);
        }
      })
      .catch(() => {});
  }, [open, initialRelayUrl]);

  const fetchLanRooms = () => {
    fetch('/api/mp-rooms')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { ok?: boolean; rooms?: LanRoomItem[] } | null) => {
        if (data?.ok && Array.isArray(data.rooms)) {
          setLanRooms(data.rooms);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    if (!open || connMode !== 'lan') return;
    fetchLanRooms();
    const timer = window.setInterval(fetchLanRooms, 2000);
    return () => window.clearInterval(timer);
  }, [open, connMode]);

  useEffect(() => {
    if (!open) return;
    setBridgeMatchCallbacks({
      onMatchStart: (ev) => {
        const st = getCheetahState();
        onLaunchBattle({
          seed: ev.seed,
          mapId: ev.mapId || defaultMapId,
          weather: (ev.weather as WeatherType) || defaultWeather,
          timeOfDay: (ev.timeOfDay as TimeOfDay) || defaultTimeOfDay,
          attackerTheme: ev.attackerTheme || defaultThemeId,
          defenderTheme: ev.defenderTheme || defaultThemeId,
          localSide: st.localSide,
        });
      },
    });
  }, [open, defaultMapId, defaultWeather, defaultTimeOfDay, defaultThemeId, onLaunchBattle]);

  const activeRoom = bridgeState.status.room;
  const inRoom = bridgeState.connected && Boolean(activeRoom);

  const handleStartMatch = () => {
    if (activeRoom) {
      fetch(`/api/mp-rooms/${encodeURIComponent(activeRoom)}`, { method: 'DELETE' }).catch(() => {});
    }
    const seed = ((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) & 0x7fffffff) || 1337;
    startCheetahBattle({
      seed,
      mapId: defaultMapId,
      weather: defaultWeather,
      timeOfDay: defaultTimeOfDay,
      attackerTheme: defaultThemeId,
      defenderTheme: defaultThemeId,
    });
  };

  // Auto-start as soon as 2/2 players are connected in the room
  useEffect(() => {
    if (!open || !inRoom || !bridgeState.isHost) return;
    if (bridgeState.playerCount >= 2 && !autoStartedRef.current) {
      autoStartedRef.current = true;
      handleStartMatch();
    }
  });

  // Auto-join if opened with ?join=CODE
  useEffect(() => {
    if (!open || !initialJoinCode || autoJoinedRef.current || inRoom || busy) return;
    autoJoinedRef.current = true;
    void handleJoinRoom(initialJoinCode, initialRelayUrl || relayUrl, initialRelayUrl ? 'lan' : 'online');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialJoinCode]);

  if (!open) return null;

  const handleOpenRoom = async () => {
    setBusy(true);
    setErrorMsg(null);
    autoStartedRef.current = false;
    try {
      if (connMode === 'online' && projectKey.trim()) {
        try {
          window.localStorage.setItem(PROJECT_KEY_STORAGE, projectKey.trim());
        } catch {}
      }
      const res = await openCheetahRoom({
        mode: connMode,
        relayUrl: connMode === 'lan' ? relayUrl : undefined,
        projectKey: connMode === 'online' ? projectKey.trim() || undefined : undefined,
      });
      if (!res.ok) {
        setErrorMsg(res.message || (isId ? 'Gagal membuka room.' : 'Failed to open room.'));
      } else if (connMode === 'lan' && res.room) {
        await fetch('/api/mp-rooms', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: res.room,
            title: roomTitle.trim() || `Room ${res.room}`,
            relayUrl,
            mode: 'lan',
            playerCount: 1,
          }),
        }).catch(() => {});
        fetchLanRooms();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleJoinRoom = async (
    targetCode = joinCode,
    targetRelay = relayUrl,
    targetMode: 'lan' | 'online' = connMode,
  ) => {
    const code = targetCode.trim().toUpperCase();
    if (!code) {
      setErrorMsg(isId ? 'Masukkan kode room terlebih dahulu.' : 'Enter a room code first.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await joinCheetahRoom(code, {
        mode: targetMode,
        relayUrl: targetMode === 'lan' ? targetRelay : undefined,
        projectKey: targetMode === 'online' ? projectKey.trim() || undefined : undefined,
      });
      if (!res.ok) {
        setErrorMsg(res.message || (isId ? 'Gagal bergabung ke room.' : 'Failed to join room.'));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleLeave = async () => {
    setBusy(true);
    try {
      if (bridgeState.isHost && activeRoom) {
        await fetch(`/api/mp-rooms/${encodeURIComponent(activeRoom)}`, { method: 'DELETE' }).catch(() => {});
        fetchLanRooms();
      }
      await leaveCheetahRoom();
    } finally {
      setBusy(false);
    }
  };

  const shareUrl = (() => {
    if (typeof window === 'undefined' || !activeRoom) return '';
    const u = new URL(window.location.href);
    u.searchParams.set('join', activeRoom);
    if (connMode === 'lan' && relayUrl) {
      u.searchParams.set('relay', relayUrl);
    } else {
      u.searchParams.delete('relay');
    }
    return u.toString();
  })();

  const handleCopyShare = () => {
    if (!shareUrl) return;
    navigator.clipboard?.writeText(shareUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="imperial-panel w-full max-w-2xl rounded-sm border border-[#7D5E38] bg-[#1D1712] text-[#EDE0C8] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#4A3826] bg-[#261D15]">
          <div className="flex items-center gap-2.5">
            <Wifi className="w-4 h-4 text-[#E6BA64]" />
            <h2 className="font-display text-sm font-bold tracking-wide text-[#E6BA64] uppercase">
              {isId ? 'Multiplayer 1v1 (PurrNet Cheetah)' : '1v1 Multiplayer (PurrNet Cheetah)'}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-[#A79376] hover:text-[#EDE0C8] transition-colors"
            title={isId ? 'Tutup' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          {/* Connection Mode Selector */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={inRoom || busy}
              onClick={() => setConnMode('lan')}
              className={`flex items-center justify-center gap-2 py-2 px-3 rounded-sm border text-xs font-semibold transition-colors ${
                connMode === 'lan'
                  ? 'border-[#E6BA64] bg-[#3A2B1C] text-[#F7DFAA]'
                  : 'border-[#4A3826] bg-[#17120E] text-[#9E8B70] hover:text-[#EDE0C8]'
              } disabled:opacity-60`}
            >
              <Laptop className="w-3.5 h-3.5" />
              {isId ? 'Fase 1: LAN / Lokal' : 'Phase 1: LAN / Local'}
            </button>
            <button
              type="button"
              disabled={inRoom || busy}
              onClick={() => setConnMode('online')}
              className={`flex items-center justify-center gap-2 py-2 px-3 rounded-sm border text-xs font-semibold transition-colors ${
                connMode === 'online'
                  ? 'border-[#E6BA64] bg-[#3A2B1C] text-[#F7DFAA]'
                  : 'border-[#4A3826] bg-[#17120E] text-[#9E8B70] hover:text-[#EDE0C8]'
              } disabled:opacity-60`}
            >
              <Globe className="w-3.5 h-3.5" />
              {isId ? 'Fase 2: Online (PurrRelay)' : 'Phase 2: Online (PurrRelay)'}
            </button>
          </div>

          {/* Connection Config */}
          {connMode === 'lan' ? (
            <div className="p-3 rounded-sm bg-[#16110D] border border-[#3E3022] space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-semibold text-[#C7B497]">
                  {isId ? 'Alamat Relay Lokal (LAN)' : 'Local Relay Address (LAN)'}
                </label>
                <span className="text-[10px] text-[#9E8B70]">
                  {isId ? 'Jalankan: npm run relay:lan' : 'Run: npm run relay:lan'}
                </span>
              </div>
              <input
                type="text"
                disabled={inRoom || busy}
                value={relayUrl}
                onChange={(e) => setRelayUrl(e.target.value)}
                placeholder="ws://192.168.1.20:5280"
                className="w-full px-3 py-1.5 rounded-sm bg-[#0F0C09] border border-[#4A3826] text-xs font-mono text-[#EDE0C8] focus:outline-none focus:border-[#E6BA64] disabled:opacity-60"
              />
              {lanIps.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[#A79376]">
                  <span>{isId ? 'IP LAN terdeteksi:' : 'Detected LAN IP:'}</span>
                  {lanIps.map((ip) => (
                    <button
                      key={ip}
                      type="button"
                      disabled={inRoom || busy}
                      onClick={() => setRelayUrl(`ws://${ip}:5280`)}
                      className="px-1.5 py-0.5 rounded-xs bg-[#2A2017] border border-[#4A3826] text-[#E6BA64] hover:bg-[#3A2B1C]"
                    >
                      {ip}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={inRoom || busy}
                    onClick={() => setRelayUrl('ws://127.0.0.1:5280')}
                    className="px-1.5 py-0.5 rounded-xs bg-[#2A2017] border border-[#4A3826] text-[#C7B497] hover:bg-[#3A2B1C]"
                  >
                    127.0.0.1
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="p-3 rounded-sm bg-[#16110D] border border-[#3E3022] space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-semibold text-[#C7B497]">
                  {isId ? 'PurrNet Project Key (opsional untuk dev)' : 'PurrNet Project Key (optional in dev)'}
                </label>
                <span className="text-[10px] text-[#9E8B70]">PurrRelay Consensus</span>
              </div>
              <input
                type="text"
                disabled={inRoom || busy}
                value={projectKey}
                onChange={(e) => setProjectKey(e.target.value)}
                placeholder={isId ? 'Kosongkan saat mode dev; isi untuk production' : 'Leave blank in dev; set for production'}
                className="w-full px-3 py-1.5 rounded-sm bg-[#0F0C09] border border-[#4A3826] text-xs font-mono text-[#EDE0C8] focus:outline-none focus:border-[#E6BA64] disabled:opacity-60"
              />
            </div>
          )}

          {errorMsg && (
            <div className="p-2.5 rounded-sm bg-red-950/60 border border-red-700/60 text-xs text-red-200">
              {errorMsg}
            </div>
          )}

          {!inRoom ? (
            <div className="space-y-3">
              {/* Host Create Room */}
              <div className="p-3.5 rounded-sm bg-[#241B14] border border-[#4A3826] space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-[#E6BA64]">
                    {isId ? 'Buat Server / Room (Host)' : 'Create Server / Room (Host)'}
                  </h3>
                  <span className="text-[10px] text-[#A79376]">
                    {isId ? 'Auto-mulai saat 2/2 pemain masuk' : 'Auto-starts when 2/2 players join'}
                  </span>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    disabled={busy}
                    value={roomTitle}
                    onChange={(e) => setRoomTitle(e.target.value)}
                    placeholder={isId ? 'Judul room (opsional, mis. Duel Nobunaga)' : 'Room title (optional)'}
                    className="flex-1 px-3 py-1.5 rounded-sm bg-[#0F0C09] border border-[#4A3826] text-xs text-[#EDE0C8] focus:outline-none focus:border-[#E6BA64]"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleOpenRoom}
                    className="imperial-btn-primary px-4 py-2 rounded-sm text-xs font-bold flex items-center justify-center gap-2 shrink-0 disabled:opacity-50"
                  >
                    {busy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                    {isId ? 'Mulai Server' : 'Start Server'}
                  </button>
                </div>
              </div>

              {/* LAN Server List (1-Click Join) */}
              {connMode === 'lan' && (
                <div className="p-3.5 rounded-sm bg-[#241B14] border border-[#4A3826] space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-[#E6BA64]">
                      {isId ? 'Daftar Server LAN Aktif (Klik untuk Gabung)' : 'Active LAN Servers (Click to Join)'}
                    </h3>
                    <button
                      type="button"
                      onClick={fetchLanRooms}
                      className="text-[11px] text-[#C7B497] hover:text-[#E6BA64] flex items-center gap-1"
                    >
                      <RefreshCw className="w-3 h-3" />
                      {isId ? 'Segarkan' : 'Refresh'}
                    </button>
                  </div>
                  {lanRooms.length === 0 ? (
                    <div className="text-[11px] text-[#9E8B70] py-2 text-center border border-dashed border-[#3E3022] rounded-sm">
                      {isId
                        ? 'Belum ada room LAN aktif. Klik "Mulai Server" di salah satu PC.'
                        : 'No active LAN rooms yet. Click "Start Server" on one machine.'}
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {lanRooms.map((r) => (
                        <div
                          key={r.code}
                          className="flex items-center justify-between px-3 py-2 rounded-sm bg-[#16110D] border border-[#3E3022]"
                        >
                          <div>
                            <div className="text-xs font-bold text-[#F7DFAA]">
                              {r.title}{' '}
                              <span className="font-mono text-[#E6BA64] text-[11px]">[{r.code}]</span>
                            </div>
                            <div className="text-[10px] text-[#9E8B70] font-mono">
                              {r.relayUrl} · {r.playerCount}/{r.maxPlayers}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleJoinRoom(r.code, r.relayUrl || relayUrl, 'lan')}
                            className="px-3 py-1.5 rounded-sm border border-[#7D5E38] bg-[#33261A] hover:bg-[#443322] text-xs font-bold text-[#F7DFAA] disabled:opacity-50"
                          >
                            {isId ? 'Gabung' : 'Join'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Manual Join by Code (especially for Online or fallback) */}
              <div className="p-3.5 rounded-sm bg-[#241B14] border border-[#4A3826] flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  type="text"
                  disabled={busy}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder={isId ? 'Atau masukkan Kode Room (mis. K7QF2M)' : 'Or enter Room Code (e.g. K7QF2M)'}
                  className="flex-1 px-3 py-1.5 rounded-sm bg-[#0F0C09] border border-[#4A3826] text-xs font-mono uppercase text-[#EDE0C8] focus:outline-none focus:border-[#E6BA64]"
                />
                <button
                  type="button"
                  disabled={busy || !joinCode.trim()}
                  onClick={() => handleJoinRoom(joinCode, relayUrl, connMode)}
                  className="px-4 py-2 rounded-sm border border-[#7D5E38] bg-[#33261A] hover:bg-[#443322] text-xs font-bold text-[#F7DFAA] disabled:opacity-50 shrink-0"
                >
                  {isId ? 'Gabung via Kode' : 'Join by Code'}
                </button>
              </div>
            </div>
          ) : (
            /* Active Room Lobby */
            <div className="p-4 rounded-sm bg-[#241B14] border border-[#7D5E38] space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-[#A79376]">
                    {isId ? 'Kode Room Aktif' : 'Active Room Code'}
                  </div>
                  <div className="text-xl font-mono font-bold text-[#E6BA64] tracking-widest">
                    {activeRoom}
                  </div>
                </div>
                <div className="text-right">
                  <div className="flex items-center justify-end gap-1.5 text-xs font-semibold text-[#EDE0C8]">
                    <Users className="w-3.5 h-3.5 text-[#E6BA64]" />
                    <span>{Math.max(1, bridgeState.playerCount)} / 2</span>
                  </div>
                  <div className="text-[10px] text-[#A79376]">
                    {bridgeState.isHost
                      ? isId
                        ? 'Menunggu lawan gabung (otomatis mulai)...'
                        : 'Waiting for opponent (auto-starts)...'
                      : isId
                        ? 'Terhubung — memulai pertempuran...'
                        : 'Connected — starting battle...'}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={shareUrl}
                  className="flex-1 px-2.5 py-1.5 rounded-sm bg-[#0F0C09] border border-[#3E3022] text-[11px] font-mono text-[#C7B497]"
                />
                <button
                  type="button"
                  onClick={handleCopyShare}
                  className="px-2.5 py-1.5 rounded-sm bg-[#33261A] border border-[#7D5E38] text-xs text-[#F7DFAA] hover:bg-[#443322] flex items-center gap-1"
                >
                  <Copy className="w-3 h-3" />
                  {copied ? (isId ? 'Tersalin' : 'Copied') : isId ? 'Salin' : 'Copy'}
                </button>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-[#3E3022]">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleLeave}
                  className="px-3 py-1.5 rounded-sm border border-[#5A4430] text-xs text-[#C7B497] hover:text-[#EDE0C8]"
                >
                  {isId ? 'Batalkan / Keluar' : 'Cancel / Leave'}
                </button>
                {bridgeState.isHost && (
                  <button
                    type="button"
                    onClick={handleStartMatch}
                    className="imperial-btn-primary px-4 py-2 rounded-sm text-xs font-bold flex items-center gap-2"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {isId ? 'Mulai Sekarang' : 'Start Now'}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
