import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CloudRain,
  CloudSnow,
  Crown,
  Dices,
  Globe,
  Moon,
  Mountain,
  Music,
  Play,
  Rocket,
  Shield,
  Sun,
  Sunrise,
  Sunset,
  Swords,
  Box,
  Wind,
} from 'lucide-react';

import { OfficerPortrait } from './components/HistoricalArt';
import { SiegeBattleView } from './components/SiegeBattleView';
import { CAMPAIGN_PACKS } from './data/campaigns';
import { buildContinuousLandscape } from './engine/landscapeGenerator';
import { generateSkirmishMap, randomSeedCode } from './engine/skirmishGenerator';
import { soundFX } from './lib/audio';
import { listFortressTemplates } from './lib/fortressTemplates';
import { resolveThemeFactionsAndActors } from './lib/voxelPortrait';
import {
  activateServerVoxelTheme,
  fetchServerVoxelTheme,
  listServerVoxelThemes,
  readLocalThemeBakeSettings,
  readLocalThemePTSettings,
  readLocalThemeTextConfig,
  readLocalThemeUiTheme,
  resolveThemeTerrainPalette,
  applyThemeUiTheme,
  type VoxelThemeData,
  type VoxelThemeSummary,
} from './lib/voxelThemes';
import { normalizeVoxelBakeSettings, normalizeVoxelPTBakeSettings } from './types/voxel';
import type {
  BattleMatchFormat,
  BattleSlotSpec,
  BattleThemeId,
  FactionSide,
  FortressMapData,
  FortressTemplate,
  GameScreen,
  LanguageMode,
  SkirmishBiome,
  SkirmishDifficulty,
  TimeOfDay,
  WeatherType,
} from './types/game';

// Static "launch" build (VITE_LAUNCH_MODE=1): launcher + skirmish only, no editor.
// The editor is lazy-loaded and never rendered in launch mode, so its chunk is
// never fetched (and is stripped from launch/ by scripts/build-launch.sh).
const LAUNCH_MODE = import.meta.env.VITE_LAUNCH_MODE === '1';
const VoxelGeneratorView = React.lazy(() =>
  import('./components/VoxelGeneratorView').then((m) => ({ default: m.VoxelGeneratorView })),
);
const BalanceLabView = React.lazy(() =>
  import('./components/BalanceLabView').then((m) => ({ default: m.BalanceLabView })),
);

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#1D1712] text-[#EDE0C8] flex items-center justify-center p-6">
          <div className="imperial-panel p-6 rounded-sm max-w-lg w-full space-y-3">
            <h2 className="font-display text-lg font-bold text-[#E6BA64]">
              Chronicle Interrupted
            </h2>
            <p className="text-xs text-[#C7B497] break-words">{this.state.message}</p>
            <button
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="imperial-btn-primary px-4 py-2 text-xs rounded-sm"
            >
              Restore Command
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const BIOME_OPTIONS: { id: SkirmishBiome; en: string; idLabel: string; desc: string }[] = [
  {
    id: 'river_valley',
    en: 'River Valley',
    idLabel: 'Lembah Sungai',
    desc: 'Winding central river with shallow ford roads & fortified moats',
  },
  {
    id: 'highland_pass',
    en: 'Highland Pass',
    idLabel: 'Ngarai Bukit',
    desc: 'Flanking ridges & shallow highland river fords',
  },
  {
    id: 'twin_plains',
    en: 'Twin Plains',
    idLabel: 'Dataran Kembar',
    desc: 'Open cavalry plains with sweeping assault lanes',
  },
];

const DIFFICULTY_OPTIONS: { id: SkirmishDifficulty; label: string }[] = [
  { id: 'normal', label: 'Normal' },
  { id: 'hard', label: 'Hard' },
  { id: 'legendary', label: 'Legendary' },
];

// --- Cache peta skirmish (localStorage, satu entri terakhir) ---
// Ukuran JSON peta terukur ~535-565KB (1v1) s/d ~787KB (4 kubu) — muat di
// localStorage (~5MB). Cache hanya dipakai bila kunci konfigurasinya cocok
// persis; kalau rusak/penuh, game tetap jalan (generate ulang, cache dilewati).
const MAP_CACHE_KEY = 'battle1_map_cache_v1';
function mapConfigKey(cfg: {
  seed: string;
  biome: SkirmishBiome;
  battleTheme: BattleThemeId;
  playerSidePos: 'left' | 'right' | 'random';
  // factionId sengaja TIDAK masuk kunci: ia hanya mengubah label/warna pratinjau,
  // bukan geometri peta (generateSkirmishMap tidak memakainya).
  slots: { side: FactionSide; teamId: number; templateId: string | undefined }[];
  templateVersions: string;
}): string {
  return JSON.stringify(cfg);
}
function loadMapCache(): { key: string; map: FortressMapData } | null {
  try {
    const raw = localStorage.getItem(MAP_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { key: string; map: FortressMapData };
    if (typeof parsed?.key !== 'string' || !Array.isArray(parsed?.map?.placedStructures)) return null;
    return parsed;
  } catch {
    return null;
  }
}
function saveMapCache(key: string, map: FortressMapData): void {
  try {
    localStorage.setItem(MAP_CACHE_KEY, JSON.stringify({ key, map }));
  } catch {
    // Kuota penuh / storage tidak tersedia: cache dilewati, game tetap jalan.
  }
}

export default function App() {
  const [battleTheme, setBattleTheme] = useState<BattleThemeId>('three_kingdoms');
  const basePack = CAMPAIGN_PACKS[0];
  const [screen, setScreen] = useState<GameScreen>('TITLE_MENU');
  const [lang, setLang] = useState<LanguageMode>('id');
  const [musicMuted, setMusicMuted] = useState<boolean>(soundFX.musicMuted);

  // Offline Skirmish Configuration (2..4 factions + team format + fortress templates)
  const [matchFormat, setMatchFormat] = useState<BattleMatchFormat>('1v1');
  const [playerFactionId, setPlayerFactionId] = useState<string>('shu');
  const [enemyFactionId, setEnemyFactionId] = useState<string>('wei');
  const [slotFactionIds, setSlotFactionIds] = useState<string[]>(['shu', 'wei', 'wu', 'shu']);
  const [slotTemplateIds, setSlotTemplateIds] = useState<string[]>([
    'classic_moat_bastion',
    'classic_moat_bastion',
    'open_frontier_outpost',
    'iron_citadel',
  ]);
  const [fortressTemplates, setFortressTemplates] = useState<FortressTemplate[]>(() => listFortressTemplates());
  const [biome, setBiome] = useState<SkirmishBiome>('river_valley');
  const [seed, setSeed] = useState<string>('GUAN-208');
  const [difficulty, setDifficulty] = useState<SkirmishDifficulty>('normal');
  const [playerSidePos, setPlayerSidePos] = useState<'left' | 'right' | 'random'>('left');
  const [weather, setWeather] = useState<WeatherType>('clear');
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('noon');
  const [customBattleMap, setCustomBattleMap] = useState<FortressMapData | null>(null);
  // Launch: bagian Pengaturan di menu utama (collapsed secara default).
  const [launchSettingsOpen, setLaunchSettingsOpen] = useState(false);
  const [voxelThemes, setVoxelThemes] = useState<VoxelThemeSummary[]>([
    { id: 'default', name: 'Default', updatedAt: 0, entryCount: 36, builtin: true },
  ]);
  const [activeVoxelThemeId, setActiveVoxelThemeId] = useState<string>('default');
  const [activeThemeData, setActiveThemeData] = useState<VoxelThemeData | null>(null);
  const [confirmUnbakedModal, setConfirmUnbakedModal] = useState<boolean>(false);

  const selectedThemeSummary = useMemo(
    () => voxelThemes.find((t) => t.id === activeVoxelThemeId),
    [voxelThemes, activeVoxelThemeId],
  );
  const needsAtlasBakeWarning =
    battleTheme === 'three_kingdoms' &&
    Boolean(selectedThemeSummary) &&
    selectedThemeSummary?.atlasUpToDate === false;
  const missingAtlasFile =
    battleTheme === 'three_kingdoms' &&
    Boolean(selectedThemeSummary) &&
    !selectedThemeSummary?.hasBakedAtlas;

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const activeThemeWithLocal = useMemo<VoxelThemeData | null>(() => {
    if (!activeThemeData) return null;
    const localText = readLocalThemeTextConfig(activeVoxelThemeId);
    const localBake = readLocalThemeBakeSettings(activeVoxelThemeId);
    const localPt = readLocalThemePTSettings(activeVoxelThemeId);
    const localUi = readLocalThemeUiTheme(activeVoxelThemeId);
    return {
      ...activeThemeData,
      ...(localText ? { textConfig: { ...(activeThemeData.textConfig ?? {}), ...localText } } : {}),
      ...(localBake || activeThemeData.bakeSettings
        ? { bakeSettings: normalizeVoxelBakeSettings({ ...(activeThemeData.bakeSettings ?? {}), ...(localBake ?? {}) }) }
        : {}),
      ...(localPt || activeThemeData.ptBakeSettings
        ? { ptBakeSettings: normalizeVoxelPTBakeSettings({ ...(activeThemeData.ptBakeSettings ?? {}), ...(localPt ?? {}) }) }
        : {}),
      ...(localUi ? { uiTheme: localUi } : {}),
    };
  }, [activeThemeData, activeVoxelThemeId]);

  const activeBakeSettings = useMemo(
    () => normalizeVoxelBakeSettings(activeThemeWithLocal?.bakeSettings ?? activeThemeWithLocal?.textConfig?.bakeSettings),
    [activeThemeWithLocal],
  );

  const activeTerrainPalette = useMemo(
    () => resolveThemeTerrainPalette(activeThemeWithLocal),
    [activeThemeWithLocal],
  );

  const resolvedCast = useMemo(
    () =>
      resolveThemeFactionsAndActors(
        activeThemeWithLocal,
        activeVoxelThemeId,
        basePack.factions,
        basePack.officers,
      ),
    [activeThemeWithLocal, activeVoxelThemeId, basePack.factions, basePack.officers],
  );

  const activeFactions = resolvedCast.factions;
  const activeOfficers = resolvedCast.officers;

  useEffect(() => {
    if (screen === 'TITLE_MENU') {
      setFortressTemplates(listFortressTemplates());
    }
  }, [screen]);

  useEffect(() => {
    if (activeFactions.length === 0) return;
    if (!activeFactions.some((f) => f.id === playerFactionId)) {
      setPlayerFactionId(activeFactions[0].id);
    }
    if (!activeFactions.some((f) => f.id === enemyFactionId)) {
      setEnemyFactionId((activeFactions[1] ?? activeFactions[0]).id);
    }
    setSlotFactionIds((prev) =>
      [0, 1, 2, 3].map((i) =>
        activeFactions.some((f) => f.id === prev[i])
          ? prev[i]
          : activeFactions[i % activeFactions.length].id,
      ),
    );
  }, [activeFactions, playerFactionId, enemyFactionId]);

  const battleSlots = useMemo<BattleSlotSpec[]>(() => {
    const teamConfig: Record<BattleMatchFormat, { sides: FactionSide[]; teams: number[] }> = {
      '1v1': { sides: ['attacker', 'defender'], teams: [0, 1] },
      '1v2': { sides: ['attacker', 'defender', 'faction_2'], teams: [0, 1, 1] },
      '2v1': { sides: ['attacker', 'defender', 'faction_2'], teams: [0, 0, 1] },
      'ffa3': { sides: ['attacker', 'defender', 'faction_2'], teams: [0, 1, 2] },
      '2v2': { sides: ['attacker', 'defender', 'faction_2', 'faction_3'], teams: [0, 0, 1, 1] },
      'ffa4': { sides: ['attacker', 'defender', 'faction_2', 'faction_3'], teams: [0, 1, 2, 3] },
    };
    const cfg = teamConfig[matchFormat];
    const fallbackPalette = ['#B83A2A', '#2B4C7E', '#2E6F40', '#9A5B25'];
    return cfg.sides.map((side, idx) => {
      const fid =
        idx === 0
          ? playerFactionId
          : matchFormat === '1v1' && idx === 1
            ? enemyFactionId
            : slotFactionIds[idx] ?? activeFactions[idx % activeFactions.length].id;
      const fac = activeFactions.find((f) => f.id === fid) ?? activeFactions[idx % activeFactions.length];
      const ruler = activeOfficers.find((o) => o.id === fac.rulerOfficerId);
      const color = idx > 0 && fac.id === playerFactionId ? fallbackPalette[idx] : fac.color || fallbackPalette[idx];
      return {
        side,
        teamId: cfg.teams[idx],
        factionId: fac.id,
        name: fac.name,
        tag: idx > 0 && fac.hanzi === (activeFactions.find((f) => f.id === playerFactionId)?.hanzi) ? `${fac.hanzi}${idx + 1}` : fac.hanzi,
        color,
        actorName: ruler?.name ?? fac.name,
        actorTitle: ruler?.title[lang === 'en' ? 'en' : 'id'],
        templateId: slotTemplateIds[idx],
        isPlayer: idx === 0,
      };
    });
  }, [matchFormat, playerFactionId, enemyFactionId, slotFactionIds, slotTemplateIds, activeFactions, activeOfficers, lang]);

  const templatesById = useMemo(
    () => Object.fromEntries(fortressTemplates.map((t) => [t.id, t])),
    [fortressTemplates],
  );

  // Kunci konfigurasi peta: hanya field yang memengaruhi hasil generate
  // (bukan label/nama yang berubah karena bahasa).
  const pendingMapKey = useMemo(
    () =>
      mapConfigKey({
        seed,
        biome,
        battleTheme,
        playerSidePos,
        slots: battleSlots.map((sl) => ({
          side: sl.side,
          teamId: sl.teamId,
          templateId: sl.templateId,
        })),
        templateVersions: fortressTemplates.map((t) => `${t.id}@${t.updatedAt ?? 0}`).join(','),
      }),
    [seed, biome, battleTheme, playerSidePos, battleSlots, fortressTemplates],
  );
  // Peta yang sedang dipakai: dari cache bila kuncinya cocok, kalau tidak
  // generate sekali lalu simpan ke cache. Ganti pengaturan di menu TIDAK
  // langsung regenerate — generatedMap hanya berubah saat regenerateMap()
  // dipanggil (tombol "Buat Peta Baru" / "Acak Peta").
  const [generatedMap, setGeneratedMap] = useState<FortressMapData>(() => {
    const cached = loadMapCache();
    if (cached && cached.key === pendingMapKey) return cached.map;
    const fresh = generateSkirmishMap(seed, biome, battleTheme, {
      playerSidePos,
      battleSlots,
      templatesById,
    });
    saveMapCache(pendingMapKey, fresh);
    return fresh;
  });
  const [appliedMapKey, setAppliedMapKey] = useState<string>(() => {
    const cached = loadMapCache();
    return cached && cached.key === pendingMapKey ? cached.key : pendingMapKey;
  });
  // true bila pengaturan menu sudah berubah tapi peta di pratinjau masih peta lama.
  const isMapStale = pendingMapKey !== appliedMapKey;
  // Satu-satunya jalan peta di-generate ulang. "Mulai Skirmish" memakai
  // generatedMap yang tampil di pratinjau (bukan peta basi konfigurasi lain).
  const regenerateMap = (seedOverride?: string) => {
    const nextSeed = seedOverride ?? seed;
    const key = mapConfigKey({
      seed: nextSeed,
      biome,
      battleTheme,
      playerSidePos,
      slots: battleSlots.map((sl) => ({
        side: sl.side,
        teamId: sl.teamId,
        templateId: sl.templateId,
      })),
      templateVersions: fortressTemplates.map((t) => `${t.id}@${t.updatedAt ?? 0}`).join(','),
    });
    const fresh = generateSkirmishMap(nextSeed, biome, battleTheme, {
      playerSidePos,
      battleSlots,
      templatesById,
    });
    setCustomBattleMap(null);
    setGeneratedMap(fresh);
    setAppliedMapKey(key);
    saveMapCache(key, fresh);
  };
  const playerIsOnLeft =
    (generatedMap.townBounds?.[0]?.centerX ?? 0) <= (generatedMap.townBounds?.[1]?.centerX ?? 1);
  const activeMap = customBattleMap ?? generatedMap;

  const playerFaction =
    activeFactions.find((f) => f.id === playerFactionId) ?? activeFactions[0];
  const enemyFaction =
    activeFactions.find((f) => f.id === enemyFactionId) ?? activeFactions[1] ?? activeFactions[0];

  const playerOfficers = useMemo(() => {
    const own = activeOfficers.filter((o) => o.factionId === playerFaction.id);
    return own.length > 0 ? own : activeOfficers.slice(0, 3);
  }, [activeOfficers, playerFaction.id]);

  useEffect(() => {
    if (screen !== 'TITLE_MENU') return;
    let cancelled = false;
    void listServerVoxelThemes()
      .then((res) => {
        if (cancelled) return;
        setVoxelThemes(res.themes);
        setActiveVoxelThemeId((prev) =>
          battleTheme === 'wars_on_mars'
            ? 'mars'
            : battleTheme === 'grand_kingdom'
              ? 'grand_kingdom'
              : prev !== 'default'
                ? prev
                : res.activeThemeId,
        );
      })
      .catch(() => { /* fallback to default */ });
    return () => {
      cancelled = true;
    };
  }, [screen]);

  // Sync active theme data (actors/factions/factions portraits, music + sfx) whenever activeVoxelThemeId changes on menu
  useEffect(() => {
    if (screen !== 'TITLE_MENU') return;
    let cancelled = false;
    void fetchServerVoxelTheme(activeVoxelThemeId)
      .catch(() => null)
      .then((data) => {
        if (cancelled) return;
        setActiveThemeData(data);
        const localUi = readLocalThemeUiTheme(activeVoxelThemeId);
        applyThemeUiTheme(localUi ?? data?.uiTheme, data?.terrainPalette);
        soundFX.setThemeAudio(data?.music ?? null, data?.sfx ?? null, activeVoxelThemeId);
      });
    return () => { cancelled = true; };
  }, [screen, activeVoxelThemeId]);

  // Live 2D Tactical Preview Canvas for the Auto-Generated Twin-Fortress Map & Towns
  // buildContinuousLandscape ~2 detik: hanya dihitung ulang saat peta berubah,
  // bukan tiap ganti faksi/bahasa seperti dulu (effect preview menjalankannya
  // tiap kali deps berubah). Hasilnya sama, hanya tidak dihitung berulang.
  const previewLandscape = useMemo(
    () => buildContinuousLandscape(generatedMap),
    [generatedMap],
  );

  useEffect(() => {
    if (screen !== 'TITLE_MENU') return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const landscape = previewLandscape;
    const hs = landscape.heightSize;
    const sx = w / hs;
    const sy = h / hs;

    const parseHex = (hex: string | undefined, fb: [number, number, number]): [number, number, number] => {
      if (!hex) return fb;
      const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
      return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : fb;
    };
    const palLow = parseHex(
      activeTerrainPalette?.soilRich,
      battleTheme === 'wars_on_mars' ? [135, 56, 36] : [92, 88, 54],
    );
    const palHigh = parseHex(
      activeTerrainPalette?.grassSecondary ?? activeTerrainPalette?.soilDry,
      battleTheme === 'wars_on_mars' ? [190, 86, 54] : [140, 128, 80],
    );

    // Render heightmap shading + rivers + roads + trenches
    for (let y = 0; y < hs; y++) {
      for (let x = 0; x < hs; x++) {
        const idx = y * hs + x;
        const elev = landscape.heightmap[idx];
        const mIdx = idx * 4;
        const water = landscape.terrainMasks[mIdx];
        const road = landscape.terrainMasks[mIdx + 1];
        const trench = landscape.terrainMasks[mIdx + 2];

        if (water > 55) {
          ctx.fillStyle = activeTerrainPalette?.waterDeep ?? (battleTheme === 'wars_on_mars' ? '#245873' : '#336C80');
        } else if (trench > 75) {
          ctx.fillStyle = battleTheme === 'wars_on_mars' ? '#4A2419' : '#4B3725';
        } else if (road > 75) {
          ctx.fillStyle = activeTerrainPalette?.roadDirt ?? (battleTheme === 'wars_on_mars' ? '#6D4337' : '#9D8C6D');
        } else {
          const shade = Math.max(0, Math.min(1, elev / 26));
          const r = Math.round(palLow[0] + shade * (palHigh[0] - palLow[0]));
          const g = Math.round(palLow[1] + shade * (palHigh[1] - palLow[1]));
          const b = Math.round(palLow[2] + shade * (palHigh[2] - palLow[2]));
          ctx.fillStyle = `rgb(${r},${g},${b})`;
        }
        ctx.fillRect(x * sx, y * sy, Math.ceil(sx), Math.ceil(sy));
      }
    }

    // Draw ALL Fortress territories (2..4 fortresses on dynamic worldSize)
    const ws = landscape.worldSize;
    const slotBySide = new Map(battleSlots.map((sl) => [sl.side, sl]));
    landscape.townBounds.forEach((tb, idx) => {
      const sl = battleSlots[idx];
      const col = sl?.color ?? (idx === 0 ? '#E6BA64' : '#6FA5F2');
      ctx.fillStyle = `${col}40`;
      ctx.strokeStyle = col;
      ctx.lineWidth = idx === 0 ? 2.2 : 1.7;
      const rx = (tb.minX / ws) * w;
      const ry = (tb.minY / ws) * h;
      const rw = ((tb.maxX - tb.minX) / ws) * w;
      const rh = ((tb.maxY - tb.minY) / ws) * h;
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeRect(rx, ry, rw, rh);
    });

    // Draw Structures (Walls, Gates, Bridges, Resource Fields, Citizens Quarters)
    for (const st of generatedMap.placedStructures ?? []) {
      const px = (st.x / ws) * w;
      const py = (st.y / ws) * h;
      const ownerColor = st.ownerSide ? slotBySide.get(st.ownerSide)?.color : undefined;
      if (st.type === 'bridge') {
        ctx.fillStyle = '#D9C8A6';
        ctx.fillRect(px - 3.5, py - 3.5, 7, 7);
      } else if (st.type === 'rice_paddy') {
        ctx.fillStyle = '#68C25D';
        ctx.fillRect(px - 3, py - 3, 6, 6);
      } else if (st.type === 'palace') {
        ctx.fillStyle = ownerColor ?? (st.ownerSide === 'attacker' ? '#F2C14E' : '#80B8FF');
        ctx.fillRect(px - 4.5, py - 4.5, 9, 9);
      } else if (st.type === 'gatehouse' || st.type === 'watchtower') {
        ctx.fillStyle = ownerColor ?? '#E0644B';
        ctx.fillRect(px - 2.5, py - 2.5, 5, 5);
      } else {
        ctx.fillStyle = '#C9BDA5';
        ctx.fillRect(px - 1.5, py - 1.5, 3, 3);
      }
    }

    // Labels for each Fortress
    ctx.font = 'bold 10px sans-serif';
    landscape.townBounds.forEach((tb, idx) => {
      const sl = battleSlots[idx];
      const label = idx === 0
        ? `${sl?.tag ?? 'P1'} ${lang === 'id' ? 'ANDA' : 'YOU'}`
        : `${sl?.tag ?? `K${idx + 1}`}${sl?.teamId === 0 ? (lang === 'id' ? ' SEKUTU' : ' ALLY') : ''}`;
      ctx.fillStyle = idx === 0 ? '#F5DFAD' : sl?.teamId === 0 ? '#9AE6B4' : '#B8D5FF';
      const lx = Math.max(4, Math.min(w - 58, (tb.minX / ws) * w));
      const ly = Math.max(12, (tb.minY / ws) * h - 5);
      ctx.fillText(label, lx, ly);
    });
  }, [previewLandscape, screen, battleSlots, battleTheme, activeTerrainPalette, lang]);

  const handleRandomize = () => {
    const nextSeed = randomSeedCode();
    setSeed(nextSeed);
    regenerateMap(nextSeed);
    soundFX.playClick();
  };

  return (
    <AppErrorBoundary>
      <div className="w-screen h-dvh overflow-hidden bg-[var(--ui-bg)] text-[var(--ui-text)]">
        {/* 1. OFFLINE TWIN-FORTRESS SKIRMISH SETUP */}
        {screen === 'TITLE_MENU' && (
          <div className="relative w-full h-full flex flex-col justify-between p-5 bg-[var(--ui-bg)] overflow-y-auto">
            <div
              className="absolute inset-0 pointer-events-none opacity-45"
              style={{
                background:
                  'radial-gradient(circle at 22% 24%, rgba(162, 58, 36, 0.25), transparent 48%), radial-gradient(circle at 78% 72%, rgba(52, 92, 146, 0.25), transparent 50%)',
              }}
            />

            {/* Header */}
            <header className="relative z-10 flex items-center justify-between gap-4 border-b border-[#594126] pb-3">
              <div className="flex items-center gap-3">
                <span
                  className={`w-9 h-9 flex items-center justify-center rounded-sm border font-display text-sm font-bold ${
                    battleTheme === 'wars_on_mars'
                      ? 'bg-[#6B1C16] border-[#F97316] text-[#FDE68A]'
                      : battleTheme === 'grand_kingdom'
                        ? 'bg-[#5E1A14] border-[#F5C451] text-[#FEF08A]'
                        : 'bg-[#78261E] border-[#E6BA64] text-[#F5DFAD]'
                  }`}
                >
                  {activeVoxelThemeId !== 'default' && activeFactions[0]?.hanzi
                    ? activeFactions[0].hanzi.slice(0, 3)
                    : battleTheme === 'wars_on_mars'
                      ? '火'
                      : battleTheme === 'grand_kingdom'
                        ? '皇'
                        : '漢'}
                </span>
                <div>
                  <h1 className="font-display text-xl font-bold text-[#F5DFAD]">
                    {LAUNCH_MODE
                      ? 'Benteng Majapahit'
                      : activeVoxelThemeId !== 'default' && activeThemeWithLocal?.name
                      ? `${activeThemeWithLocal.name}: Twin-Fortress Skirmish`
                      : battleTheme === 'wars_on_mars'
                        ? 'Wars on Mars: Red Frontier Skirmish'
                        : battleTheme === 'grand_kingdom'
                          ? 'Grand Dynasty: Imperial Siege'
                          : 'Three Kingdoms: Twin-Fortress Skirmish'}
                  </h1>
                  <p className="text-xs text-[#B6A489]">
                    {LAUNCH_MODE
                      ? (lang === 'en' ? 'Twin-Fortress Skirmish · Offline' : 'Skirmish 2 Benteng · Offline')
                      : activeVoxelThemeId !== 'default' && activeThemeWithLocal?.name
                      ? lang === 'en'
                        ? `Active Voxel Theme · ${activeThemeWithLocal.entries.length} Voxel Assets & Voxel Actors · SNES MIDI`
                        : `Tema Voxel Aktif · ${activeThemeWithLocal.entries.length} Aset Voxel & Aktor Voxel · Musik SNES MIDI`
                      : battleTheme === 'wars_on_mars'
                        ? lang === 'en'
                          ? '2189 AD · Martian Regolith · Laser Riflemen & Plasma Mortars · SNES MIDI Synth'
                          : '2189 M · Medan Mars · Pasukan Senapan Laser & Mortir Plasma · Musik SNES MIDI'
                        : battleTheme === 'grand_kingdom'
                          ? lang === 'en'
                            ? '190 AD · Double-Ringed Imperial Citadels, Winding Rivers & Dense Forests · SNES MIDI'
                            : '190 M · Benteng Agung Berlapis, Sungai Meliuk & Hutan Lebat · Musik SNES MIDI'
                          : lang === 'en'
                            ? 'Offline 2.5D Isometric Skirmish RTS · Auto-Generated Maps & Towns · SNES MIDI Synth'
                            : 'Skirmish 2 Benteng Offline 2.5D · Peta & Kota Otomatis · Musik SNES MIDI'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {!LAUNCH_MODE && (
                <button
                  onClick={() => {
                    const nextMuted = !soundFX.musicMuted;
                    soundFX.musicMuted = nextMuted;
                    setMusicMuted(nextMuted);
                    if (!nextMuted) {
                      soundFX.playMusic(
                        battleTheme === 'wars_on_mars'
                          ? 'menu_mars'
                          : battleTheme === 'grand_kingdom'
                            ? 'menu_grand_kingdom'
                            : 'menu_three_kingdoms',
                      );
                    }
                  }}
                  className={`imperial-btn px-2.5 py-1.5 text-xs rounded-sm flex items-center gap-1.5 ${
                    musicMuted ? 'opacity-60' : 'text-[#E6BA64]'
                  }`}
                  title={lang === 'id' ? 'Musik SNES MIDI' : 'SNES MIDI Music'}
                >
                  <Music className="w-3.5 h-3.5" />
                  <span>{musicMuted ? 'BGM Off' : 'SNES MIDI'}</span>
                </button>
                )}
                <button
                  onClick={() => setLang((l) => (l === 'id' ? 'en' : 'id'))}
                  className="imperial-btn px-3 py-1.5 text-xs rounded-sm flex items-center gap-1.5"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Bahasa: ID' : 'Lang: EN'}</span>
                </button>
                {!LAUNCH_MODE && (
                  <button
                    onClick={() => {
                      soundFX.playClick();
                      setCustomBattleMap(null);
                      setScreen('VOXEL_GENERATOR');
                    }}
                    className="imperial-btn px-3 py-1.5 text-xs rounded-sm flex items-center gap-1.5"
                  >
                    <Box className="w-3.5 h-3.5 text-[#D4A13E]" />
                    <span>{lang === 'id' ? 'Tema & Benteng' : 'Theme & Fortress Studio'}</span>
                  </button>
                )}
                <a
                  href="/testrender.html"
                  className="imperial-btn px-3 py-1.5 text-xs rounded-sm flex items-center gap-1.5"
                >
                  <Box className="w-3.5 h-3.5 text-[#D4A13E]" />
                  <span>Test Render</span>
                </a>
              </div>
            </header>

            {/* Main Skirmish Setup Grid */}
            <main className="relative z-10 max-w-6xl w-full mx-auto grid grid-cols-12 gap-5 my-auto py-4">
              {/* Left 7 Cols: Theme, Factions, Biome, Environment, Difficulty */}
              <section className="col-span-12 lg:col-span-7 imperial-panel p-5 rounded-sm space-y-4">
                {/* Unified Theme Selector & Fortress Side Position */}
                <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#47331F] flex-wrap">
                  <div className="flex items-center gap-2 flex-1 min-w-[240px]">
                    <Box className="w-4 h-4 text-[#D4A13E] shrink-0" />
                    <span className="text-xs font-display font-bold text-[#F5DFAD] shrink-0">
                      {lang === 'id' ? 'Tema Aktif:' : 'Active Theme:'}
                    </span>
                    {LAUNCH_MODE ? (
                      <span className="text-xs text-[#F5DFAD] flex-1 min-w-0">
                        {selectedThemeSummary?.name ?? activeThemeWithLocal?.name ?? 'Benteng Majapahit'}
                      </span>
                    ) : (
                    <select
                      value={activeVoxelThemeId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setBattleTheme('three_kingdoms');
                        setActiveVoxelThemeId(nextId);
                        void activateServerVoxelTheme(nextId).catch(() => { /* ignore */ });
                        soundFX.playClick();
                      }}
                      className="imperial-inset px-2.5 py-1.5 text-xs rounded-sm text-[#F5DFAD] flex-1 min-w-[160px]"
                    >
                      {voxelThemes.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({t.id === 'default' && t.entryCount === 0 ? 'builtin' : `${t.entryCount} aset`}){t.atlasUpToDate === false ? ' ⚠' : ''}
                        </option>
                      ))}
                    </select>
                    )}
                    {selectedThemeSummary && (
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded-sm border font-semibold shrink-0 ${
                          selectedThemeSummary.atlasUpToDate === true
                            ? 'border-[#2E6B3E] bg-[#162C1C] text-[#8EE6A4]'
                            : 'border-[#966824] bg-[#2D1F0D] text-[#F5C56B]'
                        }`}
                      >
                        {selectedThemeSummary.atlasUpToDate === true
                          ? (lang === 'id' ? 'Atlas Siap' : 'Atlas Ready')
                          : (lang === 'id' ? '⚠ Belum Dibake' : '⚠ Unbaked Atlas')}
                      </span>
                    )}
                  </div>

{!LAUNCH_MODE && (
                  <div className="flex items-center gap-1 text-[11px]">
                    <span className="text-[#B6A489] mr-1">
                      {lang === 'id' ? 'Posisi Anda:' : 'Your Side:'}
                    </span>
                    {(
                      [
                        ['left', lang === 'id' ? 'Kiri' : 'Left'],
                        ['right', lang === 'id' ? 'Kanan' : 'Right'],
                        ['random', lang === 'id' ? 'Acak' : 'Random'],
                      ] as const
                    ).map(([posId, label]) => (
                      <button
                        key={posId}
                        type="button"
                        onClick={() => {
                          setCustomBattleMap(null);
                          setPlayerSidePos(posId);
                          soundFX.playClick();
                        }}
                        className={`px-2 py-1 rounded-sm ${
                          playerSidePos === posId ? 'imperial-btn-primary font-bold' : 'imperial-btn'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  )}
                </div>

                {LAUNCH_MODE && (
                  <button
                    type="button"
                    onClick={() => {
                      setLaunchSettingsOpen((v) => !v);
                      soundFX.playClick();
                    }}
                    className="w-full imperial-btn px-3 py-2 text-xs rounded-sm flex items-center justify-between"
                  >
                    <span>{lang === 'id' ? 'Pengaturan' : 'Settings'}</span>
                    <span>{launchSettingsOpen ? '▴ Tutup' : '▾ Buka'}</span>
                  </button>
                )}
{(!LAUNCH_MODE || launchSettingsOpen) && (
                  <>
                {/* Match Format (1v1, 1v2, 2v1, 3-Way FFA, 2v2, 4-Way FFA) & Factions */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-display text-xs font-bold text-[#F5DFAD]">
                      {lang === 'id' ? 'Format Kubu Tempur:' : 'Match Format:'}
                    </span>
                    <div className="flex items-center gap-1 flex-wrap">
                      {(
                        [
                          ['1v1', '1 vs 1'],
                          ['1v2', '1 vs 2'],
                          ['2v1', '2 vs 1'],
                          ['ffa3', lang === 'id' ? '3 Kubu (FFA)' : '3-Way FFA'],
                          ['2v2', '2 vs 2'],
                          ['ffa4', lang === 'id' ? '4 Kubu (FFA)' : '4-Way FFA'],
                        ] as [BattleMatchFormat, string][]
                      ).map(([fmt, label]) => (
                        <button
                          key={fmt}
                          type="button"
                          onClick={() => {
                            setCustomBattleMap(null);
                            setMatchFormat(fmt);
                            soundFX.playClick();
                          }}
                          className={`px-2 py-0.5 text-[11px] rounded-sm ${
                            matchFormat === fmt ? 'imperial-btn-primary font-bold' : 'imperial-btn'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {matchFormat === '1v1' ? (
                    <div className={LAUNCH_MODE ? 'grid grid-cols-1 gap-4' : 'grid grid-cols-2 gap-4'}>
                      <div className="space-y-2">
                        <div className="font-display text-xs font-bold text-[#E6BA64] uppercase tracking-wide flex items-center gap-1.5">
                          <Shield className="w-3.5 h-3.5" />
                          <span>
                            {lang === 'id'
                              ? `Benteng Anda (${playerIsOnLeft ? 'Kiri' : 'Kanan'})`
                              : `Your Fortress (${playerIsOnLeft ? 'Left' : 'Right'})`}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {activeFactions.map((fac) => {
                            const ruler = activeOfficers.find((o) => o.id === fac.rulerOfficerId);
                            const selected = playerFaction.id === fac.id;
                            return (
                              <button
                                key={fac.id}
                                onClick={() => {
                                  setPlayerFactionId(fac.id);
                                  if (enemyFaction.id === fac.id) {
                                    const other = activeFactions.find((f) => f.id !== fac.id);
                                    if (other) setEnemyFactionId(other.id);
                                  }
                                }}
                                className={`p-2 rounded-sm border text-left transition-colors ${
                                  selected
                                    ? 'bg-[#3D2918] border-[#E6BA64]'
                                    : 'bg-[#1D150F] border-[#4A3622] hover:border-[#8C6A3F]'
                                }`}
                              >
                                <div className={LAUNCH_MODE ? 'flex flex-col items-start gap-1' : 'flex items-center gap-1.5'}>
                                  {ruler && <OfficerPortrait officer={ruler} size={34} bakeSettings={activeBakeSettings} accentColor={fac.color} />}
                                  <div className="min-w-0">
                                    <div className="font-display text-xs font-bold text-[#F5DFAD] leading-tight break-words">
                                      {fac.hanzi} {fac.name}
                                    </div>
                                    <div className="text-[10px] text-[#B6A489] leading-tight break-words">{ruler?.name}</div>
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                        <select
                          value={slotTemplateIds[0]}
                          onChange={(e) => {
                            const val = e.target.value;
                            setSlotTemplateIds((p) => [val, p[1], p[2], p[3]]);
                          }}
                          className="w-full imperial-inset px-2 py-1 text-[11px] rounded-sm text-[#F5DFAD]"
                          title={lang === 'id' ? 'Template Benteng Anda' : 'Your Fortress Template'}
                        >
                          {fortressTemplates.map((t) => (
                            <option key={t.id} value={t.id}>
                              {LAUNCH_MODE ? t.name : `Template: ${t.name}`}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-2">
                        <div className="font-display text-xs font-bold text-[#7FB2F5] uppercase tracking-wide flex items-center gap-1.5">
                          <Swords className="w-3.5 h-3.5" />
                          <span>
                            {lang === 'id'
                              ? `Benteng AI Musuh (${playerIsOnLeft ? 'Kanan' : 'Kiri'})`
                              : `Enemy AI Fortress (${playerIsOnLeft ? 'Right' : 'Left'})`}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {activeFactions.map((fac) => {
                            const ruler = activeOfficers.find((o) => o.id === fac.rulerOfficerId);
                            const selected = enemyFaction.id === fac.id;
                            return (
                              <button
                                key={fac.id}
                                onClick={() => setEnemyFactionId(fac.id)}
                                className={`p-2 rounded-sm border text-left transition-colors ${
                                  selected
                                    ? 'bg-[#1D2E47] border-[#6FA5F2]'
                                    : 'bg-[#1D150F] border-[#4A3622] hover:border-[#6C88B2]'
                                }`}
                              >
                                <div className={LAUNCH_MODE ? 'flex flex-col items-start gap-1' : 'flex items-center gap-1.5'}>
                                  {ruler && <OfficerPortrait officer={ruler} size={34} bakeSettings={activeBakeSettings} accentColor={fac.color} />}
                                  <div className="min-w-0">
                                    <div className="font-display text-xs font-bold text-[#E6F0FF] leading-tight break-words">
                                      {fac.hanzi} {fac.name}
                                    </div>
                                    <div className="text-[10px] text-[#9BB4D6] leading-tight break-words">{ruler?.name}</div>
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                        <select
                          value={slotTemplateIds[1]}
                          onChange={(e) => {
                            const val = e.target.value;
                            setSlotTemplateIds((p) => [p[0], val, p[2], p[3]]);
                          }}
                          className="w-full imperial-inset px-2 py-1 text-[11px] rounded-sm text-[#DCEBFF]"
                          title={lang === 'id' ? 'Template Benteng Musuh' : 'Enemy Fortress Template'}
                        >
                          {fortressTemplates.map((t) => (
                            <option key={t.id} value={t.id}>
                              {LAUNCH_MODE ? t.name : `Template: ${t.name}`}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {battleSlots.map((sl, idx) => {
                        const ruler = activeOfficers.find((o) => o.factionId === sl.factionId) ?? activeOfficers[0];
                        const isAlly = sl.teamId === 0;
                        return (
                          <div
                            key={sl.side}
                            className={`p-2 rounded-sm border space-y-1.5 ${
                              sl.isPlayer
                                ? 'bg-[#3A2717] border-[#E6BA64]'
                                : isAlly
                                  ? 'bg-[#1D3223] border-[#54C77B]'
                                  : 'bg-[#1B2638] border-[#5B86C4]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                {ruler && (
                                  <OfficerPortrait
                                    officer={ruler}
                                    size={30}
                                    bakeSettings={activeBakeSettings}
                                    accentColor={sl.color}
                                  />
                                )}
                                <div className="min-w-0">
                                  <div className="text-[11px] font-bold text-[#F5DFAD] leading-tight break-words">
                                    {sl.isPlayer
                                      ? (lang === 'id' ? 'ANDA (Pemain)' : 'YOU (Player)')
                                      : isAlly
                                        ? (lang === 'id' ? `SEKUTU AI #${idx}` : `ALLY AI #${idx}`)
                                        : (lang === 'id' ? `MUSUH AI (Tim ${sl.teamId})` : `ENEMY AI (Team ${sl.teamId})`)}
                                  </div>
                                  <div className="text-[10px] text-[#B6A489] leading-tight break-words">{sl.actorName}</div>
                                </div>
                              </div>
                            </div>
                            <div className="grid grid-cols-2 gap-1.5">
                              <select
                                value={idx === 0 ? playerFactionId : slotFactionIds[idx]}
                                onChange={(e) => {
                                  const v = e.target.value;
                                  if (idx === 0) setPlayerFactionId(v);
                                  else setSlotFactionIds((p) => p.map((old, pi) => (pi === idx ? v : old)));
                                }}
                                className="imperial-inset px-1.5 py-1 text-[10px] rounded-sm text-[#F5DFAD]"
                              >
                                {activeFactions.map((fac) => (
                                  <option key={fac.id} value={fac.id}>
                                    {fac.hanzi} {fac.name}
                                  </option>
                                ))}
                              </select>
                              <select
                                value={slotTemplateIds[idx]}
                                onChange={(e) => {
                                  const v = e.target.value;
                                  setSlotTemplateIds((p) => p.map((old, pi) => (pi === idx ? v : old)));
                                }}
                                className="imperial-inset px-1.5 py-1 text-[10px] rounded-sm text-[#D6C5AA]"
                              >
                                {fortressTemplates.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Auto-Generated Map Biome */}
                <div className="space-y-2 border-t border-[#47331F] pt-3">
                  <div className="font-display text-xs font-bold text-[#F5DFAD] flex items-center gap-1.5">
                    <Mountain className="w-3.5 h-3.5 text-[#D4A13E]" />
                    <span>{lang === 'id'
                      ? (LAUNCH_MODE ? 'Tipe Medan' : 'Tipe Medan Otomatis (Heightmap + Spline)')
                      : (LAUNCH_MODE ? 'Biome' : 'Procedural Battlefield Biome')}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {BIOME_OPTIONS.map((b) => (
                      <button
                        key={b.id}
                        onClick={() => {
                          setCustomBattleMap(null);
                          setBiome(b.id);
                        }}
                        className={`p-2.5 rounded-sm border text-left transition-colors ${
                          biome === b.id
                            ? 'bg-[#3A291A] border-[#E6BA64]'
                            : 'bg-[#1D150F] border-[#4A3622] hover:border-[#8C6A3F]'
                        }`}
                      >
                        <div className="font-display text-xs font-bold text-[#F5DFAD]">
                          {lang === 'id' ? b.idLabel : b.en}
                        </div>
                        {!LAUNCH_MODE && (
                          <div className="text-[11px] text-[#B6A489] mt-0.5 leading-snug">{b.desc}</div>
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Weather, Time of Day & AI Difficulty */}
                <div className="grid grid-cols-3 gap-3 border-t border-[#47331F] pt-3">
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold text-[#D6C5AA]">
                      {lang === 'id' ? 'Cuaca' : 'Weather'}
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {(
                        [
                          ['clear', Sun, 'Clear'],
                          ['rain', CloudRain, 'Rain'],
                          ['fog', Wind, 'Fog'],
                          ['snow', CloudSnow, 'Snow'],
                        ] as const
                      ).map(([wId, Icon, label]) => (
                        <button
                          key={wId}
                          onClick={() => setWeather(wId)}
                          className={`px-2 py-1 text-[11px] rounded-sm flex items-center gap-1 ${
                            weather === wId ? 'imperial-btn-primary' : 'imperial-btn'
                          }`}
                        >
                          <Icon className="w-3 h-3" />
                          <span>{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold text-[#D6C5AA]">
                      {lang === 'id' ? 'Waktu' : 'Time of Day'}
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {(
                        [
                          ['dawn', Sunrise, 'Dawn'],
                          ['noon', Sun, 'Noon'],
                          ['dusk', Sunset, 'Dusk'],
                          ['night', Moon, 'Night'],
                        ] as const
                      ).map(([tId, Icon, label]) => (
                        <button
                          key={tId}
                          onClick={() => setTimeOfDay(tId)}
                          className={`px-2 py-1 text-[11px] rounded-sm flex items-center gap-1 ${
                            timeOfDay === tId ? 'imperial-btn-primary' : 'imperial-btn'
                          }`}
                        >
                          <Icon className="w-3 h-3" />
                          <span>{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold text-[#D6C5AA]">
                      {lang === 'id' ? 'Tingkat AI Musuh' : 'AI Difficulty'}
                    </div>
                    <div className="grid grid-cols-1 gap-1">
                      {DIFFICULTY_OPTIONS.map((d) => (
                        <button
                          key={d.id}
                          onClick={() => setDifficulty(d.id)}
                          className={`px-2 py-1 text-[11px] rounded-sm text-left ${
                            difficulty === d.id ? 'imperial-btn-primary' : 'imperial-btn'
                          }`}
                        >
                          {d.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>


                  </>
                )}
                {/* Primary Launch Action */}
                <div className="space-y-2 pt-2 border-t border-[#47331F]">
                  {needsAtlasBakeWarning && (
                    <div className="flex items-start justify-between gap-2 px-3 py-2 rounded-sm border border-[#966824] bg-[#26190B] text-[11px] text-[#F5D08A]">
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-[#E6BA64] shrink-0 mt-0.5" />
                        <span>
                          {lang === 'id'
                            ? selectedThemeSummary?.hasBakedAtlas
                              ? `Peringatan: Atlas tema "${selectedThemeSummary?.name ?? activeVoxelThemeId}" perlu diperbarui (${
                                  selectedThemeSummary?.atlasStatusReason === 'incomplete'
                                    ? 'atlas belum lengkap'
                                    : selectedThemeSummary?.atlasStatusReason === 'bake_settings_changed'
                                      ? 'setting bake berubah'
                                      : 'ada perubahan aset'
                                }). Game tetap memakai file atlas yang ada; bake ulang di Tema & Benteng jika ingin memperbarui.`
                              : `Atlas tema "${selectedThemeSummary?.name ?? activeVoxelThemeId}" belum ada di server. Silakan bake di Tema & Benteng terlebih dahulu.`
                            : selectedThemeSummary?.hasBakedAtlas
                              ? `Warning: Atlas for "${selectedThemeSummary?.name ?? activeVoxelThemeId}" is outdated. The existing atlas file will still be used; rebake in Theme & Fortress Studio to update.`
                              : `Atlas for theme "${selectedThemeSummary?.name ?? activeVoxelThemeId}" is missing. Please bake in Theme & Fortress Studio first.`}
                        </span>
                      </div>
                      {!LAUNCH_MODE && (
                        <button
                          type="button"
                          onClick={() => setScreen('VOXEL_GENERATOR')}
                          className="imperial-btn px-2 py-1 text-[10px] rounded-sm shrink-0 text-[#F5DFAD]"
                        >
                          {lang === 'id' ? 'Buka Tema & Benteng' : 'Open Studio'}
                        </button>
                      )}
                    </div>
                  )}
                  <div className={LAUNCH_MODE ? 'flex flex-col items-stretch gap-2' : 'flex items-center gap-3'}>
                    <button
                      onClick={() => {
                        if (missingAtlasFile) {
                          soundFX.playClick();
                          setConfirmUnbakedModal(true);
                          return;
                        }
                        setCustomBattleMap(null);
                        soundFX.playHorn();
                        setScreen('SIEGE_BATTLE');
                      }}
                      className={
                        LAUNCH_MODE
                          ? 'imperial-btn-primary w-full justify-center px-6 py-3 text-base rounded-sm flex items-center gap-2 font-display font-bold'
                          : 'imperial-btn-primary px-6 py-2.5 text-sm rounded-sm flex items-center gap-2 font-display font-bold'
                      }
                    >
                      <Play className="w-4 h-4" />
                      <span>
                        {LAUNCH_MODE
                          ? 'Mulai Skirmish'
                          : (lang === 'id' ? 'Mulai Skirmish 2 Benteng' : 'Start Twin-Fortress Skirmish')}
                      </span>
                    </button>
                    {!LAUNCH_MODE && (
                      <button
                        type="button"
                        onClick={() => {
                          if (missingAtlasFile) {
                            soundFX.playClick();
                            setConfirmUnbakedModal(true);
                            return;
                          }
                          soundFX.playClick();
                          setScreen('BALANCE_LAB');
                        }}
                        className="imperial-btn px-4 py-2.5 text-xs rounded-sm flex items-center gap-1.5 shrink-0"
                        title={
                          lang === 'id'
                            ? 'Sandbox uji balance pertempuran 3 panel'
                            : '3-panel battle balance sandbox'
                        }
                      >
                        <Swords className="w-4 h-4" />
                        <span>{lang === 'id' ? 'Balance Lab' : 'Balance Lab'}</span>
                      </button>
                    )}
                    <div className="text-[11px] text-[#B6A489] leading-snug">
                      {lang === 'id'
                        ? 'Rekrut pasukan dari Barak/Bengkel, hancurkan Markas Utama musuh, & perbaiki benteng saat aman.'
                        : 'Recruit troops from Barracks/Armory, destroy enemy Command Citadel, and repair walls when clear.'}
                    </div>
                  </div>
                </div>
              </section>

              {/* Right 5 Cols: Seed Control + Live Auto-Generated Map & Towns Preview */}
              <section className="col-span-12 lg:col-span-5 imperial-panel p-4 rounded-sm flex flex-col justify-between gap-3">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-sm font-bold text-[#F5DFAD]">
                      {lang === 'id' ? 'Pratinjau Peta & Kota Otomatis' : 'Auto-Generated Map & Towns'}
                    </h2>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => {
                          regenerateMap();
                          soundFX.playClick();
                        }}
                        disabled={!isMapStale}
                        className={`px-2.5 py-1 text-xs rounded-sm flex items-center gap-1.5 ${
                          isMapStale ? 'imperial-btn-primary' : 'imperial-btn opacity-50'
                        }`}
                        title={
                          isMapStale
                            ? (lang === 'id' ? 'Buat peta baru dari pengaturan saat ini' : 'Build a new map from current settings')
                            : (lang === 'id' ? 'Peta sudah sesuai pengaturan' : 'Map already matches settings')
                        }
                      >
                        <span>{lang === 'id' ? 'Buat Peta Baru' : 'Build New Map'}</span>
                      </button>
                      <button
                        onClick={handleRandomize}
                        className="imperial-btn-primary px-2.5 py-1 text-xs rounded-sm flex items-center gap-1.5"
                      >
                        <Dices className="w-3.5 h-3.5" />
                        <span>{lang === 'id' ? 'Acak Peta & Kota' : 'Randomize'}</span>
                      </button>
                    </div>
                  </div>

                  {isMapStale && (
                    <div className="px-2.5 py-1.5 rounded-sm border border-[#966824] bg-[#26190B] text-[11px] text-[#F5D08A]">
                      {lang === 'id'
                        ? 'Pengaturan berubah — peta di pratinjau belum dibuat ulang. Klik “Buat Peta Baru” untuk regenerate.'
                        : 'Settings changed — preview map not regenerated yet. Click “Build New Map” to regenerate.'}
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <label className="text-xs text-[#B6A489] shrink-0">Seed:</label>
                    <input
                      type="text"
                      value={seed}
                      maxLength={24}
                      onChange={(e) => {
                        setCustomBattleMap(null);
                        setSeed(e.target.value.toUpperCase());
                      }}
                      className="flex-1 imperial-inset px-2.5 py-1 text-xs font-mono-num text-[#F5DFAD] rounded-sm"
                    />
                  </div>

                  <div className="imperial-inset p-1.5 rounded-sm">
                    <canvas
                      ref={previewCanvasRef}
                      width={340}
                      height={260}
                      className="w-full h-[250px] block pixel-canvas"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-[11px] text-[#C7B497] border-t border-[#47331F] pt-2.5">
                  <div>
                    <div className="text-[#E6BA64] font-bold">
                      {generatedMap.worldSize ?? 1600}×{generatedMap.worldSize ?? 1600}
                    </div>
                    <div>{lang === 'id' ? 'Skala Lembah Luas' : 'Grand Valley Map'}</div>
                  </div>
                  <div>
                    <div className="text-[#7EE092] font-bold">
                      {(generatedMap.placedStructures ?? []).filter((s) => s.type === 'rice_paddy').length}
                    </div>
                    <div>{lang === 'id' ? 'Lahan Sumber Daya' : 'Resource Fields'}</div>
                  </div>
                  <div>
                    <div className="text-[#7FB2F5] font-bold">
                      {(generatedMap.placedStructures ?? []).filter((s) => s.type === 'bridge').length}
                    </div>
                    <div>{lang === 'id' ? 'Jembatan Sungai' : 'Bridges'}</div>
                  </div>
                </div>
              </section>
            </main>

            <footer className="relative z-10 text-center text-[11px] text-[#8F7C62]">
              {LAUNCH_MODE ? 'Benteng Majapahit · Skirmish Offline' : 'WebGL 2.5D Isometric Heightmap & Spline Engine · 4-Angle Micro-Scale Troops · Offline Skirmish AI'}
            </footer>

            {confirmUnbakedModal && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
                <div className="imperial-panel max-w-md w-full p-5 rounded-sm border border-[#D4A13E] space-y-3">
                  <div className="flex items-center gap-2 text-[#F5C56B]">
                    <AlertTriangle className="w-5 h-5 shrink-0" />
                    <h3 className="font-display text-base font-bold">
                      {lang === 'id' ? 'Atlas Tema Belum Dibake' : 'Theme Atlas Not Pre-Baked'}
                    </h3>
                  </div>
                  <p className="text-xs text-[#D6C5AA] leading-relaxed">
                    {lang === 'id'
                      ? `Tema "${selectedThemeSummary?.name ?? activeVoxelThemeId}" belum memiliki atlas server lengkap (${
                          selectedThemeSummary?.atlasStatusReason === 'missing'
                            ? 'belum pernah dibake'
                            : selectedThemeSummary?.atlasStatusReason === 'incomplete'
                              ? 'atlas lama tidak lengkap'
                              : selectedThemeSummary?.atlasStatusReason === 'bake_settings_changed'
                                ? 'setting lighting/bake berubah'
                                : selectedThemeSummary?.atlasStatusReason === 'outdated_schema'
                                  ? 'versi atlas lama'
                                  : 'ada perubahan aset voxel setelah bake terakhir'
                        }). Proses bake hanya boleh dilakukan di menu Tema & Benteng.`
                      : `Theme "${selectedThemeSummary?.name ?? activeVoxelThemeId}" does not have an up-to-date server atlas. Baking is only permitted in Theme & Fortress Studio.`}
                  </p>
                  <div className="flex items-center justify-end gap-2 pt-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setConfirmUnbakedModal(false)}
                      className="imperial-btn px-3 py-1.5 text-xs rounded-sm"
                    >
                      {lang === 'id' ? 'Tutup' : 'Close'}
                    </button>
                    {!LAUNCH_MODE && (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmUnbakedModal(false);
                          setScreen('VOXEL_GENERATOR');
                        }}
                        className="imperial-btn-primary px-4 py-1.5 text-xs rounded-sm font-bold"
                      >
                        {lang === 'id' ? 'Buka Tema & Benteng untuk Bake' : 'Open Theme & Fortress to Bake'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 2. REAL-TIME TWIN-FORTRESS SKIRMISH RTS */}
        {screen === 'SIEGE_BATTLE' && (
          <SiegeBattleView
            map={activeMap}
            playerColor={playerFaction.color}
            enemyColor={enemyFaction.color}
            playerHanzi={playerFaction.hanzi}
            enemyHanzi={enemyFaction.hanzi}
            officers={playerOfficers}
            difficulty={difficulty}
            initialWeather={weather}
            initialTime={timeOfDay}
            voxelThemeId={activeVoxelThemeId}
            battleTheme={battleTheme}
            lang={lang}
            onExitBattle={() => {
              soundFX.stopMusic();
              setScreen('TITLE_MENU');
            }}
          />
        )}

        {/* 2b. BALANCE LAB SANDBOX */}
        {screen === 'BALANCE_LAB' && !LAUNCH_MODE && (
          <React.Suspense fallback={null}>
            <BalanceLabView
              initialThemeId={activeVoxelThemeId}
              lang={lang}
              onBack={() => setScreen('TITLE_MENU')}
            />
          </React.Suspense>
        )}

        {/* 3. UNIFIED THEME & FORTRESS STUDIO (MULTI-TAB) */}
        {(screen === 'VOXEL_GENERATOR' || screen === 'FORTRESS_EDITOR') && !LAUNCH_MODE && (
          <React.Suspense fallback={null}>
            <VoxelGeneratorView
              lang={lang}
              initialThemeId={activeVoxelThemeId}
              initialTab={screen === 'FORTRESS_EDITOR' ? 'fortress' : 'assets'}
              onThemeChanged={setActiveVoxelThemeId}
              onTestBattle={(editedMap) => {
                setCustomBattleMap(editedMap);
                setScreen('SIEGE_BATTLE');
              }}
              onBack={() => setScreen('TITLE_MENU')}
            />
          </React.Suspense>
        )}
      </div>
    </AppErrorBoundary>
  );
}
