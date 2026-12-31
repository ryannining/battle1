import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CloudRain,
  CloudSnow,
  Crown,
  Dices,
  Globe,
  Maximize2,
  Minimize2,
  Moon,
  Mountain,
  Play,
  Rocket,
  Shield,
  Sun,
  Sunrise,
  Sunset,
  Swords,
  Box,
  Boxes,
  ChevronDown,
  ChevronUp,
  Hammer,
  ScanSearch,
  SlidersHorizontal,
  Wind,
  Wrench,
} from 'lucide-react';

import { BuildConfigPanel } from './components/BuildConfigPanel';
import { OfficerPortrait } from './components/HistoricalArt';
import { MultiplayerLobbyModal, type MultiplayerLaunchPayload } from './components/MultiplayerLobbyModal';
import { SiegeBattleView } from './components/SiegeBattleView';
import { leaveCheetahRoom } from './net/cheetahBridge';
import { CAMPAIGN_PACKS } from './data/campaigns';
import { buildContinuousLandscape, type ContinuousLandscape } from './engine/landscapeGenerator';
import { buildIslandSkirmishMap, parseIslandMapFile } from './engine/islandMap';
import { generateSkirmishMap, randomSeedCode } from './engine/skirmishGenerator';
import { soundFX } from './lib/audio';
import { listFortressTemplates } from './lib/fortressTemplates';
import { resolveThemeFactionsAndActors } from './lib/voxelPortrait';
import { fetchCachedThemeData, precacheThemes, preloadThemeData } from './lib/themeCache';
import { computeThemeBalance, THEME_BALANCE_MODES } from './lib/themeBalance';
import {
  activateServerVoxelTheme,
  listServerVoxelThemes,
  readLocalThemeBakeSettings,
  readLocalThemePTSettings,
  readLocalThemeTextConfig,
  readLocalThemeUiTheme,
  resolveThemeTerrainPalette,
  applyThemeUiTheme,
  battleThemeIdForVoxelTheme,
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
  ThemeBalanceMode,
  TimeOfDay,
  WeatherType,
} from './types/game';

// Static "launch" build (VITE_LAUNCH_MODE=1): launcher + skirmish only, no editor.
// The editor is lazy-loaded and never rendered in launch mode, so its chunk is
// never fetched (and is stripped from launch/ by scripts/build-launch.sh).
const LAUNCH_MODE = import.meta.env.VITE_LAUNCH_MODE === '1';
// Panel Tools membuka alat di tab baru tanpa meninggalkan halaman utama game:
// ?screen=studio -> Tema & Benteng, ?screen=balance -> Balance Lab, ?screen=sandbox -> Battle Sandbox.
const INITIAL_URL_SCREEN: GameScreen = (() => {
  if (typeof window === 'undefined' || LAUNCH_MODE) return 'TITLE_MENU';
  const s = new URLSearchParams(window.location.search).get('screen');
  if (s === 'studio') return 'VOXEL_GENERATOR';
  if (s === 'balance') return 'BALANCE_LAB';
  if (s === 'sandbox') return 'SANDBOX';
  return 'TITLE_MENU';
})();
const VoxelGeneratorView = React.lazy(() =>
  import('./components/VoxelGeneratorView').then((m) => ({ default: m.VoxelGeneratorView })),
);
const BalanceLabView = React.lazy(() =>
  import('./components/BalanceLabView').then((m) => ({ default: m.BalanceLabView })),
);
const SandboxView = React.lazy(() =>
  import('./components/SandboxView').then((m) => ({ default: m.SandboxView })),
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
// v2: rute jalan diubah (keluar gerbang lalu mengitari benteng) — cache lama dibuang.
const MAP_CACHE_KEY = 'battle1_map_cache_v3';
function mapConfigKey(cfg: {
  seed: string;
  biome: SkirmishBiome;
  lakeCount: number;
  forestCount: number;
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

// Indikator progres saat pratinjau peta sedang disusun (di worker latar).
function PreviewBuildOverlay({ lang, progress }: { lang: LanguageMode; progress: number }) {
  const pct = Math.max(0, Math.min(100, Math.round(progress * 100)));
  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-[#140F09]/85 px-4 text-center pointer-events-none">
      <div className="text-xs font-bold text-[#F5DFAD]">
        {lang === 'id' ? 'Menyusun peta...' : 'Building map...'} {pct}%
      </div>
      <div className="w-48 h-1.5 rounded-full bg-[#3A2A17] overflow-hidden">
        <div className="h-full bg-[#E6BA64] transition-[width] duration-150" style={{ width: `${pct}%` }} />
      </div>
      <div className="text-[10px] text-[#B6A489]">
        {lang === 'id' ? 'Pohon & rincian medan sedang dibuat.' : 'Generating trees and terrain details.'}
      </div>
    </div>
  );
}

export default function App() {
  const [battleTheme, setBattleTheme] = useState<BattleThemeId>('three_kingdoms');
  const basePack = CAMPAIGN_PACKS[0];
  const [screen, setScreen] = useState<GameScreen>(INITIAL_URL_SCREEN);
  // Kembali ke menu utama: bersihkan ?screen=... dari URL supaya refresh tidak
  // membuka halaman tool lagi (Studio / Balance Lab / Battle Sandbox).
  const backToTitle = () => {
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('screen')) {
      window.history.replaceState(null, '', window.location.pathname);
    }
    setScreen('TITLE_MENU');
  };
  const [lang, setLang] = useState<LanguageMode>('id');
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [initialJoinParams] = useState(() => {
    if (typeof window === 'undefined') return { join: '', relay: '' };
    const sp = new URLSearchParams(window.location.search);
    return {
      join: sp.get('join') ?? '',
      relay: sp.get('relay') ?? '',
    };
  });
  const [mpLobbyOpen, setMpLobbyOpen] = useState<boolean>(() => Boolean(initialJoinParams.join));
  const [mpLaunch, setMpLaunch] = useState<MultiplayerLaunchPayload | null>(null);
  const mpBattleMap = useMemo(() => {
    if (!mpLaunch) return null;
    const mpMap = generateSkirmishMap(
      String(mpLaunch.seed),
      'river_valley',
      battleThemeIdForVoxelTheme(mpLaunch.attackerTheme),
      { lakeCount: 1, forestCount: 3, playerSidePos: 'left' },
    );
    mpMap.battleSlots = [
      {
        side: 'attacker',
        teamId: 0,
        factionId: 'attacker',
        name: 'Player 1',
        tag: 'P1',
        color: '#c0392b',
        actorName: 'P1',
        isPlayer: true,
        themeId: mpLaunch.attackerTheme,
      },
      {
        side: 'defender',
        teamId: 1,
        factionId: 'defender',
        name: 'Player 2',
        tag: 'P2',
        color: '#2980b9',
        actorName: 'P2',
        isPlayer: true,
        themeId: mpLaunch.defenderTheme,
      },
    ];
    return mpMap;
  }, [mpLaunch]);

  useEffect(() => {
    const syncFs = () => {
      const d = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(d.fullscreenElement || d.webkitFullscreenElement));
    };
    document.addEventListener('fullscreenchange', syncFs);
    document.addEventListener('webkitfullscreenchange', syncFs);
    return () => {
      document.removeEventListener('fullscreenchange', syncFs);
      document.removeEventListener('webkitfullscreenchange', syncFs);
    };
  }, []);

  const toggleFullscreen = () => {
    soundFX.playClick();
    const d = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const el = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    try {
      if (d.fullscreenElement || d.webkitFullscreenElement) {
        if (d.exitFullscreen) void d.exitFullscreen();
        else if (d.webkitExitFullscreen) void d.webkitExitFullscreen();
      } else {
        if (el.requestFullscreen) void el.requestFullscreen();
        else if (el.webkitRequestFullscreen) void el.webkitRequestFullscreen();
      }
    } catch {
      /* ignore browser fullscreen rejection */
    }
  };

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
  const [slotThemeIds, setSlotThemeIds] = useState<string[]>(['', '', '', '']);
  const [themeBalanceMode, setThemeBalanceMode] = useState<ThemeBalanceMode>('composite');
  const [terrainBlendRadius, setTerrainBlendRadius] = useState<number>(220);
  const [guestThemeDataMap, setGuestThemeDataMap] = useState<Record<string, VoxelThemeData>>({});
  const [cacheProgress, setCacheProgress] = useState<{ done: number; total: number } | null>(null);
  const [fortressTemplates, setFortressTemplates] = useState<FortressTemplate[]>(() => listFortressTemplates());
  const [biome, setBiome] = useState<SkirmishBiome>('river_valley');
  const [lakeCount, setLakeCount] = useState<number>(1);
  const [forestCount, setForestCount] = useState<number>(1);
  const [seed, setSeed] = useState<string>('GUAN-208');
  // Kepadatan pohon 0..2 (slider 0..200%). Pratinjau di-debounce karena
  // buildContinuousLandscape ~1.3 dtk; battle memakai nilai akhir langsung.
  const [treeDensity, setTreeDensity] = useState<number>(1);
  const [previewTreeDensity, setPreviewTreeDensity] = useState<number>(1);
  useEffect(() => {
    const id = window.setTimeout(() => setPreviewTreeDensity(treeDensity), 250);
    return () => window.clearTimeout(id);
  }, [treeDensity]);
  const [difficulty, setDifficulty] = useState<SkirmishDifficulty>('normal');
  const [playerSidePos, setPlayerSidePos] = useState<'left' | 'right' | 'random'>('left');
  const [weather, setWeather] = useState<WeatherType>('clear');
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('noon');
  const [customBattleMap, setCustomBattleMap] = useState<FortressMapData | null>(null);
  // Nama pulau impor (.json dari playground terrainv1.html) yang sedang dipakai.
  const [importedIslandName, setImportedIslandName] = useState<string | null>(null);
  const islandFileRef = useRef<HTMLInputElement | null>(null);
  // Launch: bagian Pengaturan di menu utama (collapsed secara default).
  const [launchSettingsOpen, setLaunchSettingsOpen] = useState(false);
  const [advancedSetupOpen, setAdvancedSetupOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [voxelThemes, setVoxelThemes] = useState<VoxelThemeSummary[]>([
    { id: 'kerajaan_nobunaga', name: 'Kerajaan Nobunaga', updatedAt: 0, entryCount: 45 },
  ]);
  const [themesReady, setThemesReady] = useState(false);
  const [activeVoxelThemeId, setActiveVoxelThemeId] = useState<string>('kerajaan_nobunaga');
  const [activeThemeData, setActiveThemeData] = useState<VoxelThemeData | null>(null);
  const [confirmUnbakedModal, setConfirmUnbakedModal] = useState<boolean>(false);

  const selectedThemeSummary = useMemo(
    () => voxelThemes.find((t) => t.id === activeVoxelThemeId),
    [voxelThemes, activeVoxelThemeId],
  );
  // Launch build: semua tema sudah dibundel bersama atlasnya, jadi warning bake
  // tidak ditampilkan dan tidak memblokir Mulai Skirmish.
  const needsAtlasBakeWarning =
    !LAUNCH_MODE &&
    battleTheme === 'three_kingdoms' &&
    Boolean(selectedThemeSummary) &&
    selectedThemeSummary?.atlasUpToDate === false;
  const missingAtlasFile =
    !LAUNCH_MODE &&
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

  // Resolve factions/generals/portraits per slot based on each slot's chosen theme (falls back to main theme cast).
  const slotCasts = useMemo(() => {
    return [0, 1, 2, 3].map((idx) => {
      const tid = slotThemeIds[idx];
      if (!tid || tid === activeVoxelThemeId) {
        return { factions: activeFactions, officers: activeOfficers, bakeSettings: activeBakeSettings };
      }
      const gData = guestThemeDataMap[tid];
      if (!gData) {
        return { factions: activeFactions, officers: activeOfficers, bakeSettings: activeBakeSettings };
      }
      const cast = resolveThemeFactionsAndActors(gData, tid, basePack.factions, basePack.officers);
      const localBake = readLocalThemeBakeSettings(tid);
      const gBake = normalizeVoxelBakeSettings(
        localBake ? { ...(gData.bakeSettings ?? gData.textConfig?.bakeSettings ?? {}), ...localBake } : (gData.bakeSettings ?? gData.textConfig?.bakeSettings),
      );
      return { factions: cast.factions, officers: cast.officers, bakeSettings: gBake };
    });
  }, [slotThemeIds, activeVoxelThemeId, guestThemeDataMap, activeFactions, activeOfficers, activeBakeSettings, basePack.factions, basePack.officers]);

  useEffect(() => {
    if (screen === 'TITLE_MENU') {
      setFortressTemplates(listFortressTemplates());
    }
  }, [screen]);

  useEffect(() => {
    const pFacs = slotCasts[0]?.factions ?? activeFactions;
    const eFacs = slotCasts[1]?.factions ?? activeFactions;
    if (pFacs.length > 0 && !pFacs.some((f) => f.id === playerFactionId)) {
      setPlayerFactionId(pFacs[0].id);
    }
    if (eFacs.length > 0 && !eFacs.some((f) => f.id === enemyFactionId)) {
      setEnemyFactionId((eFacs[1] ?? eFacs[0]).id);
    }
    setSlotFactionIds((prev) =>
      [0, 1, 2, 3].map((i) => {
        const sFacs = slotCasts[i]?.factions ?? activeFactions;
        if (sFacs.length === 0) return prev[i];
        return sFacs.some((f) => f.id === prev[i])
          ? prev[i]
          : sFacs[i % sFacs.length].id;
      }),
    );
  }, [activeFactions, slotCasts, playerFactionId, enemyFactionId]);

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
      const sc = slotCasts[idx] ?? { factions: activeFactions, officers: activeOfficers, bakeSettings: activeBakeSettings };
      const pSc = slotCasts[0] ?? { factions: activeFactions, officers: activeOfficers, bakeSettings: activeBakeSettings };
      const fid =
        idx === 0
          ? playerFactionId
          : matchFormat === '1v1' && idx === 1
            ? enemyFactionId
            : slotFactionIds[idx] ?? sc.factions[idx % sc.factions.length].id;
      const fac = sc.factions.find((f) => f.id === fid) ?? sc.factions[idx % sc.factions.length];
      const ruler = sc.officers.find((o) => o.id === fac.rulerOfficerId) ?? sc.officers[0];
      const pFac = pSc.factions.find((f) => f.id === playerFactionId) ?? pSc.factions[0];
      const isSameAsPlayer = idx > 0 && slotThemeIds[idx] === slotThemeIds[0] && fac.id === playerFactionId;
      const color = isSameAsPlayer ? fallbackPalette[idx] : fac.color || fallbackPalette[idx];
      return {
        side,
        teamId: cfg.teams[idx],
        factionId: fac.id,
        name: fac.name,
        tag: idx > 0 && !slotThemeIds[idx] && fac.hanzi === pFac?.hanzi ? `${fac.hanzi}${idx + 1}` : fac.hanzi,
        color,
        actorName: ruler?.name ?? fac.name,
        actorTitle: ruler?.title[lang === 'en' ? 'en' : 'id'],
        templateId: slotTemplateIds[idx],
        themeId: slotThemeIds[idx] && slotThemeIds[idx] !== activeVoxelThemeId ? slotThemeIds[idx] : undefined,
        isPlayer: idx === 0,
      };
    });
  }, [matchFormat, playerFactionId, enemyFactionId, slotFactionIds, slotTemplateIds, slotThemeIds, activeVoxelThemeId, activeFactions, activeOfficers, activeBakeSettings, slotCasts, lang]);

  const hasGuestThemes = useMemo(
    () => battleSlots.some((sl) => Boolean(sl.themeId && sl.themeId !== activeVoxelThemeId)),
    [battleSlots, activeVoxelThemeId],
  );

  // Pre-warm guest theme data in memory cache whenever user selects a guest theme
  useEffect(() => {
    const guestIds = Array.from(
      new Set(
        battleSlots
          .map((sl) => sl.themeId)
          .filter((tid): tid is string => Boolean(tid && tid !== activeVoxelThemeId)),
      ),
    );
    if (guestIds.length === 0) return;
    let cancelled = false;
    for (const tid of guestIds) {
      if (guestThemeDataMap[tid]) continue;
      preloadThemeData(tid);
      void fetchCachedThemeData(tid)
        .then((data) => {
          if (cancelled || !data) return;
          setGuestThemeDataMap((prev) => (prev[tid] ? prev : { ...prev, [tid]: data }));
        })
        .catch(() => {});
    }
    return () => { cancelled = true; };
  }, [battleSlots, activeVoxelThemeId, guestThemeDataMap]);

  const guestBalanceBySlot = useMemo(() => {
    return battleSlots.map((sl) => {
      if (!sl.themeId || sl.themeId === activeVoxelThemeId) return null;
      const gData = guestThemeDataMap[sl.themeId];
      if (!gData) return null;
      return computeThemeBalance(activeThemeWithLocal, gData, themeBalanceMode);
    });
  }, [battleSlots, activeVoxelThemeId, guestThemeDataMap, activeThemeWithLocal, themeBalanceMode]);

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
        lakeCount,
        forestCount,
        battleTheme,
        playerSidePos,
        slots: battleSlots.map((sl) => ({
          side: sl.side,
          teamId: sl.teamId,
          templateId: sl.templateId,
        })),
        templateVersions: fortressTemplates.map((t) => `${t.id}@${t.updatedAt ?? 0}`).join(','),
      }),
    [seed, biome, lakeCount, forestCount, battleTheme, playerSidePos, battleSlots, fortressTemplates],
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
      lakeCount,
      forestCount,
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
      lakeCount,
      forestCount,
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
      lakeCount,
      forestCount,
    });
    setCustomBattleMap(null);
    setImportedIslandName(null);
    setGeneratedMap(fresh);
    setAppliedMapKey(key);
    saveMapCache(key, fresh);
  };
  const playerIsOnLeft =
    (generatedMap.townBounds?.[0]?.centerX ?? 0) <= (generatedMap.townBounds?.[1]?.centerX ?? 1);
  // Always inject current battleSlots (with per-slot themeId) so SiegeBattleView receives multi-theme selections without needing a full map regen.
  const activeMap = useMemo<FortressMapData>(() => {
    const base = customBattleMap ?? generatedMap;
    return {
      ...base,
      battleSlots,
      treeDensity,
    };
  }, [customBattleMap, generatedMap, battleSlots, treeDensity]);

  const playerCast = slotCasts[0] ?? { factions: activeFactions, officers: activeOfficers, bakeSettings: activeBakeSettings };
  const enemyCast = slotCasts[1] ?? { factions: activeFactions, officers: activeOfficers, bakeSettings: activeBakeSettings };
  const playerFaction =
    playerCast.factions.find((f) => f.id === playerFactionId) ?? playerCast.factions[0];
  const enemyFaction =
    enemyCast.factions.find((f) => f.id === enemyFactionId) ?? enemyCast.factions[1] ?? enemyCast.factions[0];

  const playerOfficers = useMemo(() => {
    const own = playerCast.officers.filter((o) => o.factionId === playerFaction.id);
    return own.length > 0 ? own : playerCast.officers.slice(0, 3);
  }, [playerCast.officers, playerFaction.id]);

  useEffect(() => {
    // Tool tab baru (?screen=studio / ?screen=balance) juga butuh daftar tema
    // + tema aktif sebelum view-nya dipasang; precache tetap hanya di menu.
    if (screen !== 'TITLE_MENU' && screen !== 'VOXEL_GENERATOR' && screen !== 'BALANCE_LAB') return;
    let cancelled = false;
    void listServerVoxelThemes()
      .then((res) => {
        if (cancelled) return;
        setVoxelThemes(res.themes);
        const validIds = new Set(res.themes.map((t) => t.id));
        const resolvedActiveId =
          themesReady && validIds.has(activeVoxelThemeId)
            ? activeVoxelThemeId
            : res.activeThemeId;
        setActiveVoxelThemeId((prev) =>
          themesReady && validIds.has(prev) ? prev : res.activeThemeId,
        );
        setThemesReady(true);
        // Background precache all themes (data + pre-baked atlas) while on main menu
        if (screen === 'TITLE_MENU' && res.themes.length > 0) {
          void precacheThemes(res.themes, {
            priorityThemeId: resolvedActiveId,
            battleTheme,
            shouldCancel: () => cancelled,
            onProgress: (done, total) => {
              if (!cancelled) setCacheProgress({ done, total });
            },
          });
        }
      })
      .catch(() => {
        if (!cancelled) setThemesReady(true);
        /* fallback to default */
      });
    return () => {
      cancelled = true;
    };
  }, [screen]);

  // Sync active theme data (actors/factions/factions portraits, music + sfx) whenever activeVoxelThemeId changes on menu
  useEffect(() => {
    if (screen !== 'TITLE_MENU') return;
    let cancelled = false;
    void fetchCachedThemeData(activeVoxelThemeId)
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
  // Landscape pratinjau dibuat di Web Worker agar halaman tidak membeku saat
  // dibuka / saat slider jumlah pohon digeser. Progresnya ditampilkan di overlay.
  const [previewLandscape, setPreviewLandscape] = useState<ContinuousLandscape | null>(null);
  const [previewProgress, setPreviewProgress] = useState<number>(0);
  const previewWorkerRef = useRef<Worker | null>(null);
  const previewJobRef = useRef<number>(0);
  useEffect(() => {
    const map = { ...generatedMap, treeDensity: previewTreeDensity };
    setPreviewProgress(0);
    let cancelled = false;
    const runSync = () => {
      // Fallback bila Worker tidak tersedia: beri kesempatan overlay tampil dulu.
      window.setTimeout(() => {
        if (cancelled) return;
        const land = buildContinuousLandscape(map);
        if (cancelled) return;
        setPreviewLandscape(land);
        setPreviewProgress(1);
      }, 0);
    };
    if (typeof Worker === 'undefined') {
      runSync();
      return () => { cancelled = true; };
    }
    let worker: Worker;
    try {
      worker = new Worker(new URL('./engine/landscapeWorker.ts', import.meta.url), { type: 'module' });
    } catch {
      runSync();
      return () => { cancelled = true; };
    }
    previewWorkerRef.current?.terminate();
    previewWorkerRef.current = worker;
    const jobId = ++previewJobRef.current;
    worker.onmessage = (e: MessageEvent<{ jobId: number; type: 'progress' | 'done'; fraction?: number; landscape?: ContinuousLandscape }>) => {
      const msg = e.data;
      if (cancelled || msg.jobId !== jobId) return;
      if (msg.type === 'progress' && typeof msg.fraction === 'number') {
        setPreviewProgress(msg.fraction);
      } else if (msg.type === 'done' && msg.landscape) {
        setPreviewLandscape(msg.landscape);
        setPreviewProgress(1);
        worker.terminate();
        if (previewWorkerRef.current === worker) previewWorkerRef.current = null;
      }
    };
    worker.onerror = () => {
      if (cancelled) return;
      worker.terminate();
      if (previewWorkerRef.current === worker) previewWorkerRef.current = null;
      runSync();
    };
    worker.postMessage({ jobId, map });
    return () => {
      cancelled = true;
      worker.terminate();
      if (previewWorkerRef.current === worker) previewWorkerRef.current = null;
    };
  }, [generatedMap, previewTreeDensity]);

  useEffect(() => {
    if (screen !== 'TITLE_MENU') return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const landscape = previewLandscape;
    if (!landscape) {
      ctx.fillStyle = '#1B140C';
      ctx.fillRect(0, 0, w, h);
      return;
    }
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
    const deepWaterLevel = landscape.deepWaterLevel ?? -3;
    for (let y = 0; y < hs; y++) {
      for (let x = 0; x < hs; x++) {
        const idx = y * hs + x;
        const elev = landscape.heightmap[idx];
        const mIdx = idx * 4;
        const water = landscape.terrainMasks[mIdx];
        const road = landscape.terrainMasks[mIdx + 1];
        const trench = landscape.terrainMasks[mIdx + 2];

        if (water > 55 || elev < deepWaterLevel) {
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

    // Forest zones (impassable, dark green)
    const ws = landscape.worldSize;
    if (landscape.forestZones?.length) {
      for (const poly of landscape.forestZones) {
        if (poly.length < 3) continue;
        let cx = 0;
        let cy = 0;
        for (const p of poly) {
          cx += p.x;
          cy += p.y;
        }
        cx /= poly.length;
        cy /= poly.length;
        let maxR = 1;
        for (const p of poly) maxR = Math.max(maxR, Math.hypot(p.x - cx, p.y - cy));
        const gcx = (cx / ws) * w;
        const gcy = (cy / ws) * h;
        const grad = ctx.createRadialGradient(gcx, gcy, 0, gcx, gcy, maxR * (w / ws));
        grad.addColorStop(0, '#041006F5');
        grad.addColorStop(0.65, '#0C2A12E0');
        grad.addColorStop(1, '#1E4620B3');
        ctx.fillStyle = grad;
        ctx.beginPath();
        poly.forEach((p, i) => {
          const px = (p.x / ws) * w;
          const py = (p.y / ws) * h;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.closePath();
        ctx.fill();
      }
    }

    // Draw ALL Fortress territories (2..4 fortresses on dynamic worldSize)
    const slotBySide = new Map(battleSlots.map((sl) => [sl.side, sl]));
    // Draw soft radial terrain blend preview around fortresses using a guest theme
    landscape.townBounds.forEach((tb, idx) => {
      const sl = battleSlots[idx];
      if (!sl?.themeId || sl.themeId === activeVoxelThemeId) return;
      const gData = guestThemeDataMap[sl.themeId];
      const gPal = resolveThemeTerrainPalette(gData);
      const blendCol = gPal?.soilDry ?? gPal?.grassPrimary;
      if (!blendCol) return;
      const cx = (tb.centerX / ws) * w;
      const cy = (tb.centerY / ws) * h;
      const innerR = Math.max(tb.maxX - tb.minX, tb.maxY - tb.minY) * 0.48 * (w / ws);
      const outerR = innerR + terrainBlendRadius * (w / ws);
      const grad = ctx.createRadialGradient(cx, cy, innerR * 0.4, cx, cy, outerR);
      grad.addColorStop(0, `${blendCol}99`);
      grad.addColorStop(0.6, `${blendCol}55`);
      grad.addColorStop(1, `${blendCol}00`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    });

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

    // Labels for each Fortress (Latin/ASCII only, no Hanzi)
    ctx.font = 'bold 10px sans-serif';
    landscape.townBounds.forEach((tb, idx) => {
      const sl = battleSlots[idx];
      const shortName = (sl?.name ?? (idx === 0 ? 'P1' : `AI${idx}`)).slice(0, 10).toUpperCase();
      const label = idx === 0
        ? (lang === 'id' ? 'ANDA' : 'YOU')
        : sl?.teamId === 0
          ? `${shortName} (${lang === 'id' ? 'SEKUTU' : 'ALLY'})`
          : shortName;
      ctx.fillStyle = idx === 0 ? '#F5DFAD' : sl?.teamId === 0 ? '#9AE6B4' : '#B8D5FF';
      const lx = Math.max(4, Math.min(w - 58, (tb.minX / ws) * w));
      const ly = Math.max(12, (tb.minY / ws) * h - 5);
      ctx.fillText(label, lx, ly);
    });
  }, [previewLandscape, screen, battleSlots, battleTheme, activeTerrainPalette, activeVoxelThemeId, guestThemeDataMap, terrainBlendRadius, lang]);

  const handleRandomize = () => {
    const nextSeed = randomSeedCode();
    setSeed(nextSeed);
    regenerateMap(nextSeed);
    soundFX.playClick();
  };

  return (
    <AppErrorBoundary>
      <div className="w-full h-dvh overflow-hidden bg-[var(--ui-bg)] text-[var(--ui-text)]">
        {/* 1. OFFLINE TWIN-FORTRESS SKIRMISH SETUP */}
        {screen === 'TITLE_MENU' && (
          <div className="relative w-full h-full flex flex-col gap-3 sm:gap-4 p-3 sm:p-5 bg-[var(--ui-bg)] overflow-y-auto overflow-x-hidden">
            {LAUNCH_MODE && (
              <>
                <div
                  className="absolute inset-0 pointer-events-none bg-cover bg-center"
                  style={{ backgroundImage: "url('./benteng-hero.webp')" }}
                />
                <div className="absolute inset-0 pointer-events-none bg-gradient-to-b from-black/70 via-black/40 to-black/80" />
              </>
            )}
            <div
              className="absolute inset-0 pointer-events-none opacity-45"
              style={{
                background:
                  'radial-gradient(circle at 22% 24%, rgba(162, 58, 36, 0.25), transparent 48%), radial-gradient(circle at 78% 72%, rgba(52, 92, 146, 0.25), transparent 50%)',
              }}
            />

            {/* Header: judul + Layar Penuh + Bahasa — wrap rapi tanpa overflow horizontal */}
            <header
              className={`relative z-10 max-w-6xl w-full mx-auto imperial-panel rounded-sm flex flex-wrap items-center justify-between gap-2.5 ${LAUNCH_MODE ? 'px-3 py-2' : 'px-3.5 py-2.5 sm:px-4 sm:py-3'}`}
              style={LAUNCH_MODE ? { background: 'rgba(24, 17, 11, 0.78)', backdropFilter: 'blur(2px)' } : undefined}
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <span
                  className={`w-9 h-9 shrink-0 flex items-center justify-center rounded-sm border font-display text-sm font-bold ${
                    battleTheme === 'wars_on_mars'
                      ? 'bg-[#6B1C16] border-[#F97316] text-[#FDE68A]'
                      : battleTheme === 'grand_kingdom'
                        ? 'bg-[#5E1A14] border-[#F5C451] text-[#FEF08A]'
                        : 'bg-[#78261E] border-[#E6BA64] text-[#F5DFAD]'
                  }`}
                >
                  {battleTheme === 'wars_on_mars' ? (
                    <Rocket className="w-5 h-5" />
                  ) : battleTheme === 'grand_kingdom' ? (
                    <Crown className="w-5 h-5" />
                  ) : (
                    <Swords className="w-5 h-5" />
                  )}
                </span>
                <div className="min-w-0">
                  <h1 className={`font-display font-bold text-[#F5DFAD] leading-tight break-words ${LAUNCH_MODE ? 'text-base' : 'text-sm sm:text-lg'}`}>
                    {LAUNCH_MODE
                      ? 'Voxel Siege Battle'
                      : `${activeThemeWithLocal?.name ?? selectedThemeSummary?.name ?? 'Kerajaan Nobunaga'}`}
                  </h1>
                  <p className="text-[11px] sm:text-xs text-[#B6A489] leading-snug">
                    {LAUNCH_MODE
                      ? (lang === 'en' ? 'Twin-Fortress Skirmish · Offline' : 'Skirmish 2 Benteng · Offline')
                      : lang === 'en'
                        ? `Twin-Fortress Skirmish · ${activeThemeWithLocal?.entries.length ?? selectedThemeSummary?.entryCount ?? 45} Voxel Assets`
                        : `Skirmish 2 Benteng · ${activeThemeWithLocal?.entries.length ?? selectedThemeSummary?.entryCount ?? 45} Aset Voxel`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={toggleFullscreen}
                  title={isFullscreen ? (lang === 'id' ? 'Keluar layar penuh' : 'Exit fullscreen') : (lang === 'id' ? 'Layar penuh' : 'Fullscreen')}
                  className={`imperial-btn rounded-sm flex items-center gap-1 whitespace-nowrap ${LAUNCH_MODE ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-xs'}`}
                >
                  {isFullscreen ? <Minimize2 className="w-3.5 h-3.5 text-[#D4A13E]" /> : <Maximize2 className="w-3.5 h-3.5 text-[#D4A13E]" />}
                  <span className="hidden sm:inline">
                    {LAUNCH_MODE
                      ? (isFullscreen ? (lang === 'id' ? 'Keluar' : 'Exit') : 'Full')
                      : (isFullscreen ? (lang === 'id' ? 'Keluar Full' : 'Exit Full') : (lang === 'id' ? 'Layar Penuh' : 'Fullscreen'))}
                  </span>
                </button>
                <button
                  onClick={() => setLang((l) => (l === 'id' ? 'en' : 'id'))}
                  className={`imperial-btn rounded-sm flex items-center gap-1 whitespace-nowrap ${LAUNCH_MODE ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-xs'}`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'ID' : 'EN'}</span>
                </button>
              </div>
            </header>

            {/* Main Skirmish Setup Grid */}
            <main className={`relative z-10 max-w-6xl w-full mx-auto grid grid-cols-12 my-auto ${LAUNCH_MODE ? 'gap-2 py-1' : 'gap-3 sm:gap-4'}`}>
              {/* Left Col: Primary Match Configuration */}
              <section
                className={`col-span-12 ${LAUNCH_MODE ? 'md:col-span-6 p-2.5 space-y-1.5' : 'lg:col-span-7 p-3.5 sm:p-5 space-y-3.5'} imperial-panel rounded-sm min-w-0`}
                style={LAUNCH_MODE ? { background: 'rgba(24, 17, 11, 0.78)', backdropFilter: 'blur(2px)' } : undefined}
              >
                {/* Theme Selector & Player Side Position — clean non-overlapping wrap */}
                <div className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-2 ${LAUNCH_MODE ? 'pb-0' : 'pb-3 border-b border-[#47331F]'}`}>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
                    <Box className="w-4 h-4 text-[#D4A13E] shrink-0" />
                    <span className="text-xs font-display font-bold text-[#F5DFAD] shrink-0">
                      {lang === 'id' ? 'Tema:' : 'Theme:'}
                    </span>
                    <select
                      value={activeVoxelThemeId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setBattleTheme(battleThemeIdForVoxelTheme(nextId));
                        setActiveVoxelThemeId(nextId);
                        if (!LAUNCH_MODE) void activateServerVoxelTheme(nextId).catch(() => { /* ignore */ });
                        soundFX.playClick();
                      }}
                      className="imperial-select px-2.5 py-1 text-xs rounded-sm text-[#F5DFAD] font-medium min-w-[155px]"
                      title={lang === 'id' ? 'Pilih tema skirmish' : 'Choose skirmish theme'}
                    >
                      {(voxelThemes.length > 0
                        ? voxelThemes
                        : [
                            {
                              id: activeVoxelThemeId,
                              name: selectedThemeSummary?.name ?? activeThemeWithLocal?.name ?? 'Kerajaan Nobunaga',
                              updatedAt: 0,
                              entryCount: 45,
                            },
                          ]
                      ).map((t) => (
                        <option key={t.id} value={t.id}>
                          {LAUNCH_MODE ? t.name : `${t.name} (${t.entryCount} aset)${t.atlasUpToDate === false ? ' ⚠' : ''}`}
                        </option>
                      ))}
                    </select>
                    {!LAUNCH_MODE && selectedThemeSummary && (
                      <span className={`text-[11px] ${selectedThemeSummary.atlasUpToDate === true ? 'text-[#8EE6A4]' : 'text-[#F5C56B]'}`}>
                        · {selectedThemeSummary.atlasUpToDate === true
                          ? (lang === 'id' ? 'Atlas siap' : 'Atlas ready')
                          : (lang === 'id' ? 'Atlas perlu dibake' : 'Atlas needs bake')}
                        {cacheProgress && cacheProgress.total > 0 && (
                          <span className="text-[#9ED6F5]">
                            {' '}({cacheProgress.done}/{cacheProgress.total})
                          </span>
                        )}
                      </span>
                    )}
                  </div>

                  {!LAUNCH_MODE && (
                    <div className="flex items-center gap-1 text-[11px] shrink-0">
                      <span className="text-[#B6A489] mr-1">
                        {lang === 'id' ? 'Posisi:' : 'Side:'}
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

                {LAUNCH_MODE && voxelThemes.length > 1 && (
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-display font-bold text-[#9BB4D6] shrink-0 text-[11px]">
                      {lang === 'id' ? 'Tema Lawan:' : 'Guest Theme:'}
                    </span>
                    <select
                      value={slotThemeIds[1]}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val) preloadThemeData(val);
                        setSlotThemeIds((p) => [p[0], val, p[2], p[3]]);
                        soundFX.playClick();
                      }}
                      className="imperial-select px-2.5 py-1 text-xs rounded-sm text-[#DCEBFF] flex-1 min-w-0 font-medium"
                    >
                      <option value="">
                        {lang === 'id' ? 'Ikut Tema Utama' : 'Same as Main Theme'}
                      </option>
                      {voxelThemes.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                    {guestBalanceBySlot[1] && (
                      <span className="text-[10px] text-[#9BE6B5] shrink-0 font-mono-num">
                        ⚖ ×{guestBalanceBySlot[1].hpMultiplier.toFixed(2)}
                      </span>
                    )}
                  </div>
                )}

                {LAUNCH_MODE && (
                  <button
                    type="button"
                    onClick={() => {
                      setLaunchSettingsOpen((v) => !v);
                      soundFX.playClick();
                    }}
                    className="w-full imperial-btn px-3 py-1.5 text-xs rounded-sm flex items-center justify-between"
                  >
                    <span>{lang === 'id' ? 'Pengaturan Lanjutan' : 'More Settings'}</span>
                    <span>{launchSettingsOpen ? '▴ Tutup' : '▾ Buka'}</span>
                  </button>
                )}

                {(!LAUNCH_MODE || launchSettingsOpen) && (
                  <>
                    {/* Match Format & Factions */}
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-display text-xs font-bold text-[#F5DFAD]">
                          {lang === 'id' ? 'Format Tempur' : 'Match Format'}
                        </span>
                        <div className="flex items-center gap-1 flex-wrap">
                          {(
                            [
                              ['1v1', '1 vs 1'],
                              ['1v2', '1 vs 2'],
                              ['2v1', '2 vs 1'],
                              ['ffa3', lang === 'id' ? '3 Kubu' : '3 FFA'],
                              ['2v2', '2 vs 2'],
                              ['ffa4', lang === 'id' ? '4 Kubu' : '4 FFA'],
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
                              className={`px-2 py-1 text-[11px] rounded-sm ${
                                matchFormat === fmt ? 'imperial-btn-primary font-bold' : 'imperial-btn'
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {matchFormat === '1v1' ? (
                        <div className={LAUNCH_MODE ? 'grid grid-cols-1 gap-3' : 'grid grid-cols-1 sm:grid-cols-2 gap-3'}>
                          {/* Player Fortress Slot */}
                          <div className="space-y-2 p-2.5 rounded-sm bg-[#1A130D]/70 border border-[#4A3622] min-w-0">
                            <div className="font-display text-xs font-bold text-[#E6BA64] uppercase tracking-wide flex items-center gap-1.5">
                              <Shield className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">
                                {lang === 'id'
                                  ? `Anda (${playerIsOnLeft ? 'Kiri' : 'Kanan'})`
                                  : `You (${playerIsOnLeft ? 'Left' : 'Right'})`}
                              </span>
                            </div>
                            <div className="grid grid-cols-3 gap-1.5">
                              {playerCast.factions.map((fac) => {
                                const ruler = playerCast.officers.find((o) => o.id === fac.rulerOfficerId);
                                const selected = playerFaction.id === fac.id;
                                return (
                                  <button
                                    key={fac.id}
                                    onClick={() => {
                                      setPlayerFactionId(fac.id);
                                      if (enemyFaction.id === fac.id && !slotThemeIds[0] && !slotThemeIds[1]) {
                                        const other = enemyCast.factions.find((f) => f.id !== fac.id);
                                        if (other) setEnemyFactionId(other.id);
                                      }
                                    }}
                                    className={`p-1.5 rounded-sm border text-center transition-colors min-w-0 ${
                                      selected
                                        ? 'bg-[#3D2918] border-[#E6BA64]'
                                        : 'bg-[#1D150F] border-[#4A3622] hover:border-[#8C6A3F]'
                                    }`}
                                  >
                                    <div className="flex flex-col items-center gap-1">
                                      {ruler && <OfficerPortrait officer={ruler} size={30} bakeSettings={playerCast.bakeSettings} accentColor={fac.color} />}
                                      <div className="w-full min-w-0">
                                        <div className="font-display text-[10px] font-bold text-[#F5DFAD] leading-tight truncate">
                                          {fac.name}
                                        </div>
                                        <div className="text-[9px] text-[#B6A489] leading-tight truncate">{ruler?.name}</div>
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
                              className="w-full imperial-select px-2 py-1.5 text-[11px] rounded-sm text-[#F5DFAD]"
                              title={lang === 'id' ? 'Template Benteng Anda' : 'Your Fortress Template'}
                            >
                              {fortressTemplates.map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.name}
                                </option>
                              ))}
                            </select>
                            {voxelThemes.length > 1 && (
                              <div className="space-y-1">
                                <select
                                  value={slotThemeIds[0]}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    if (val) preloadThemeData(val);
                                    setSlotThemeIds((p) => [val, p[1], p[2], p[3]]);
                                  }}
                                  className="w-full imperial-select px-2 py-1 text-[10px] rounded-sm text-[#E8C885]"
                                  title={lang === 'id' ? 'Tema Istana Anda' : 'Your Fortress Theme'}
                                >
                                  <option value="">
                                    {lang === 'id' ? 'Ikut Tema Utama' : 'Follow Main Theme'}
                                  </option>
                                  {voxelThemes.map((t) => (
                                    <option key={t.id} value={t.id}>
                                      {t.name}
                                    </option>
                                  ))}
                                </select>
                                {guestBalanceBySlot[0] && (
                                  <div className="text-[10px] text-[#9BE6B5] px-1">
                                    ⚖ HP ×{guestBalanceBySlot[0].hpMultiplier.toFixed(2)} · ATK ×{guestBalanceBySlot[0].atkMultiplier.toFixed(2)}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>

                          {/* Enemy Fortress Slot */}
                          <div className="space-y-2 p-2.5 rounded-sm bg-[#161A22]/70 border border-[#3E4C63] min-w-0">
                            <div className="font-display text-xs font-bold text-[#7FB2F5] uppercase tracking-wide flex items-center gap-1.5">
                              <Swords className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">
                                {lang === 'id'
                                  ? `AI Musuh (${playerIsOnLeft ? 'Kanan' : 'Kiri'})`
                                  : `Enemy AI (${playerIsOnLeft ? 'Right' : 'Left'})`}
                              </span>
                            </div>
                            <div className="grid grid-cols-3 gap-1.5">
                              {enemyCast.factions.map((fac) => {
                                const ruler = enemyCast.officers.find((o) => o.id === fac.rulerOfficerId);
                                const selected = enemyFaction.id === fac.id;
                                return (
                                  <button
                                    key={fac.id}
                                    onClick={() => setEnemyFactionId(fac.id)}
                                    className={`p-1.5 rounded-sm border text-center transition-colors min-w-0 ${
                                      selected
                                        ? 'bg-[#1D2E47] border-[#6FA5F2]'
                                        : 'bg-[#1D150F] border-[#4A3622] hover:border-[#6C88B2]'
                                    }`}
                                  >
                                    <div className="flex flex-col items-center gap-1">
                                      {ruler && <OfficerPortrait officer={ruler} size={30} bakeSettings={enemyCast.bakeSettings} accentColor={fac.color} />}
                                      <div className="w-full min-w-0">
                                        <div className="font-display text-[10px] font-bold text-[#E6F0FF] leading-tight truncate">
                                          {fac.name}
                                        </div>
                                        <div className="text-[9px] text-[#9BB4D6] leading-tight truncate">{ruler?.name}</div>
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
                              className="w-full imperial-select px-2 py-1.5 text-[11px] rounded-sm text-[#DCEBFF]"
                              title={lang === 'id' ? 'Template Benteng Musuh' : 'Enemy Fortress Template'}
                            >
                              {fortressTemplates.map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.name}
                                </option>
                              ))}
                            </select>
                            {voxelThemes.length > 1 && (
                              <div className="space-y-1">
                                <select
                                  value={slotThemeIds[1]}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    if (val) preloadThemeData(val);
                                    setSlotThemeIds((p) => [p[0], val, p[2], p[3]]);
                                  }}
                                  className="w-full imperial-select px-2 py-1 text-[10px] rounded-sm text-[#B8D5FF]"
                                  title={lang === 'id' ? 'Tema Istana Musuh' : 'Enemy Fortress Theme'}
                                >
                                  <option value="">
                                    {lang === 'id' ? 'Ikut Tema Utama' : 'Follow Main Theme'}
                                  </option>
                                  {voxelThemes.map((t) => (
                                    <option key={t.id} value={t.id}>
                                      {t.name}
                                    </option>
                                  ))}
                                </select>
                                {guestBalanceBySlot[1] && (
                                  <div className="text-[10px] text-[#9BE6B5] px-1">
                                    ⚖ HP ×{guestBalanceBySlot[1].hpMultiplier.toFixed(2)} · ATK ×{guestBalanceBySlot[1].atkMultiplier.toFixed(2)}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {battleSlots.map((sl, idx) => {
                            const sc = slotCasts[idx] ?? { factions: activeFactions, officers: activeOfficers, bakeSettings: activeBakeSettings };
                            const ruler = sc.officers.find((o) => o.factionId === sl.factionId) ?? sc.officers[0];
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
                                <div className="flex items-center gap-2 min-w-0">
                                  {ruler && (
                                    <OfficerPortrait
                                      officer={ruler}
                                      size={30}
                                      bakeSettings={sc.bakeSettings}
                                      accentColor={sl.color}
                                    />
                                  )}
                                  <div className="min-w-0">
                                    <div className="text-[11px] font-bold text-[#F5DFAD] leading-tight truncate">
                                      {sl.isPlayer
                                        ? (lang === 'id' ? 'ANDA (Pemain)' : 'YOU (Player)')
                                        : isAlly
                                          ? (lang === 'id' ? `SEKUTU AI #${idx}` : `ALLY AI #${idx}`)
                                          : (lang === 'id' ? `MUSUH AI (Tim ${sl.teamId})` : `ENEMY AI (Team ${sl.teamId})`)}
                                    </div>
                                    <div className="text-[10px] text-[#B6A489] leading-tight truncate">{sl.actorName}</div>
                                  </div>
                                </div>
                                <div className="grid grid-cols-2 gap-1.5">
                                  <select
                                    value={sc.factions.some((f) => f.id === (idx === 0 ? playerFactionId : slotFactionIds[idx])) ? (idx === 0 ? playerFactionId : slotFactionIds[idx]) : sc.factions[0]?.id ?? ''}
                                    onChange={(e) => {
                                      const v = e.target.value;
                                      if (idx === 0) setPlayerFactionId(v);
                                      else setSlotFactionIds((p) => p.map((old, pi) => (pi === idx ? v : old)));
                                    }}
                                    className="imperial-inset px-1.5 py-1 text-[10px] rounded-sm text-[#F5DFAD]"
                                  >
                                    {sc.factions.map((fac) => (
                                      <option key={fac.id} value={fac.id}>
                                        {fac.name}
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
                                {voxelThemes.length > 1 && (
                                  <div className="space-y-1">
                                    <select
                                      value={slotThemeIds[idx] ?? ''}
                                      onChange={(e) => {
                                        const v = e.target.value;
                                        if (v) preloadThemeData(v);
                                        setSlotThemeIds((p) => p.map((old, pi) => (pi === idx ? v : old)));
                                      }}
                                      className="w-full imperial-select px-1.5 py-1 text-[10px] rounded-sm text-[#E8C885]"
                                      title={lang === 'id' ? 'Tema Istana' : 'Fortress Theme'}
                                    >
                                      <option value="">
                                        {lang === 'id' ? 'Ikut Tema Utama' : 'Follow Main Theme'}
                                      </option>
                                      {voxelThemes.map((t) => (
                                        <option key={t.id} value={t.id}>
                                          {t.name}
                                        </option>
                                      ))}
                                    </select>
                                    {guestBalanceBySlot[idx] && (
                                      <div className="text-[10px] text-[#9BE6B5] px-1">
                                        ⚖ HP ×{guestBalanceBySlot[idx]!.hpMultiplier.toFixed(2)} · ATK ×{guestBalanceBySlot[idx]!.atkMultiplier.toFixed(2)}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {hasGuestThemes && (
                        <div className="p-2 rounded-sm border border-[#4E6B52] bg-[#162118] flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-bold text-[#9BE6B5] uppercase tracking-wide shrink-0">
                              {lang === 'id' ? 'Rumus Keadilan:' : 'Fairness:'}
                            </span>
                            <select
                              value={themeBalanceMode}
                              onChange={(e) => setThemeBalanceMode(e.target.value as ThemeBalanceMode)}
                              className="imperial-inset px-2 py-1 text-[10px] rounded-sm text-[#E8F8EC]"
                            >
                              {THEME_BALANCE_MODES.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {lang === 'id' ? m.labelId : m.labelEn}
                                </option>
                              ))}
                            </select>
                          </div>
                          <label className="flex items-center gap-2 text-[10px] text-[#CFEAD6]">
                            <span>{lang === 'id' ? 'Blend:' : 'Blend:'}</span>
                            <input
                              type="range"
                              min={60}
                              max={420}
                              step={10}
                              value={terrainBlendRadius}
                              onChange={(e) => setTerrainBlendRadius(Number(e.target.value))}
                              className="w-20 accent-[#59C48A]"
                            />
                            <span className="font-mono text-[#9BE6B5] w-7 text-right">{terrainBlendRadius}</span>
                          </label>
                        </div>
                      )}
                    </div>

                    {/* Biome Selector — stacks cleanly on narrow viewports */}
                    <div className="space-y-2 border-t border-[#47331F] pt-3">
                      <div className="font-display text-xs font-bold text-[#F5DFAD] flex items-center gap-1.5">
                        <Mountain className="w-3.5 h-3.5 text-[#D4A13E] shrink-0" />
                        <span>{lang === 'id' ? 'Medan Pertempuran' : 'Battlefield Biome'}</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {BIOME_OPTIONS.map((b) => (
                          <button
                            key={b.id}
                            onClick={() => {
                              setCustomBattleMap(null);
                              setBiome(b.id);
                            }}
                            className={`p-2 sm:p-2.5 rounded-sm border text-left transition-colors ${
                              biome === b.id
                                ? 'bg-[#3A291A] border-[#E6BA64]'
                                : 'bg-[#1D150F] border-[#4A3622] hover:border-[#8C6A3F]'
                            }`}
                          >
                            <div className="font-display text-xs font-bold text-[#F5DFAD]">
                              {lang === 'id' ? b.idLabel : b.en}
                            </div>
                            {!LAUNCH_MODE && (
                              <div className="text-[10px] text-[#B6A489] mt-0.5 leading-snug line-clamp-2">{b.desc}</div>
                            )}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Environment & AI Difficulty — stacks cleanly on narrow screens */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 border-t border-[#47331F] pt-3">
                      <div className="space-y-1">
                        <div className="text-[11px] font-bold text-[#D6C5AA]">
                          {lang === 'id' ? 'Cuaca' : 'Weather'}
                        </div>
                        <div className="grid grid-cols-4 sm:grid-cols-2 gap-1">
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
                              className={`px-2 py-1 text-[11px] rounded-sm flex items-center justify-center sm:justify-start gap-1 ${
                                weather === wId ? 'imperial-btn-primary' : 'imperial-btn'
                              }`}
                            >
                              <Icon className="w-3 h-3 shrink-0" />
                              <span>{label}</span>
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="text-[11px] font-bold text-[#D6C5AA]">
                          {lang === 'id' ? 'Waktu' : 'Time'}
                        </div>
                        <div className="grid grid-cols-4 sm:grid-cols-2 gap-1">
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
                              className={`px-2 py-1 text-[11px] rounded-sm flex items-center justify-center sm:justify-start gap-1 ${
                                timeOfDay === tId ? 'imperial-btn-primary' : 'imperial-btn'
                              }`}
                            >
                              <Icon className="w-3 h-3 shrink-0" />
                              <span>{label}</span>
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="text-[11px] font-bold text-[#D6C5AA]">
                          {lang === 'id' ? 'Tingkat AI' : 'AI Difficulty'}
                        </div>
                        <div className="grid grid-cols-3 sm:grid-cols-1 gap-1">
                          {DIFFICULTY_OPTIONS.map((d) => (
                            <button
                              key={d.id}
                              onClick={() => setDifficulty(d.id)}
                              className={`px-2 py-1 text-[11px] rounded-sm text-center sm:text-left ${
                                difficulty === d.id ? 'imperial-btn-primary' : 'imperial-btn'
                              }`}
                            >
                              {d.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Collapsible Secondary Map Options (Lakes, Tree Density, Island Import) */}
                    {!LAUNCH_MODE && (
                      <div className="border-t border-[#47331F] pt-2.5 space-y-2">
                        <button
                          type="button"
                          onClick={() => {
                            setAdvancedSetupOpen((v) => !v);
                            soundFX.playClick();
                          }}
                          className="w-full imperial-btn px-3 py-1.5 text-xs rounded-sm flex items-center justify-between"
                        >
                          <span className="flex items-center gap-1.5">
                            <SlidersHorizontal className="w-3.5 h-3.5 text-[#D4A13E]" />
                            <span>{lang === 'id' ? 'Opsi Peta & Lanjutan (Danau, Pohon, Impor)' : 'Map & Advanced Options'}</span>
                          </span>
                          {advancedSetupOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        </button>

                        {advancedSetupOpen && (
                          <div className="p-2.5 rounded-sm bg-[#19120C] border border-[#47331F] space-y-2.5">
                            <label className="flex items-center justify-between gap-3 text-xs text-[#D6C5AA]">
                              <span>
                                {lang === 'id' ? 'Jumlah Danau:' : 'Lakes:'}{' '}
                                <span className="font-mono-num text-[#59C4E6]">{lakeCount}</span>
                              </span>
                              <input
                                type="range"
                                min={0}
                                max={6}
                                step={1}
                                value={lakeCount}
                                onChange={(e) => setLakeCount(Number(e.target.value))}
                                className="w-32 sm:w-40 accent-[#59C4E6]"
                              />
                            </label>

                            <label className="flex items-center justify-between gap-3 text-xs text-[#D6C5AA]">
                              <span>
                                {lang === 'id' ? 'Jumlah Hutan:' : 'Forests:'}{' '}
                                <span className="font-mono-num text-[#59C48A]">{forestCount}</span>
                              </span>
                              <input
                                type="range"
                                min={0}
                                max={6}
                                step={1}
                                value={forestCount}
                                onChange={(e) => setForestCount(Number(e.target.value))}
                                className="w-32 sm:w-40 accent-[#59C48A]"
                              />
                            </label>

                            <label className="flex items-center justify-between gap-3 text-xs text-[#D6C5AA]">
                              <span>
                                {lang === 'id' ? 'Jumlah Pohon:' : 'Tree Density:'}{' '}
                                <span className="font-mono-num text-[#F5DFAD]">{Math.round(treeDensity * 100)}%</span>
                              </span>
                              <input
                                type="range"
                                min={0}
                                max={200}
                                step={10}
                                value={Math.round(treeDensity * 100)}
                                onChange={(e) => {
                                  setCustomBattleMap(null);
                                  setTreeDensity(Number(e.target.value) / 100);
                                }}
                                className="w-32 sm:w-40 accent-[#E6BA64]"
                              />
                            </label>

                            <div className="flex items-center gap-2 flex-wrap pt-1">
                              <button
                                type="button"
                                onClick={() => islandFileRef.current?.click()}
                                className="imperial-btn px-2.5 py-1 text-xs rounded-sm"
                              >
                                {lang === 'id' ? 'Impor Peta Pulau (.json)' : 'Import Island Map (.json)'}
                              </button>
                              {importedIslandName && (
                                <span className="text-[11px] text-[#9BE6B5]">
                                  {lang === 'id' ? `Pulau aktif: ${importedIslandName}` : `Active island: ${importedIslandName}`}
                                </span>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}

                <input
                  ref={islandFileRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    file
                      .text()
                      .then((txt) => {
                        const island = parseIslandMapFile(JSON.parse(txt));
                        const base = generateSkirmishMap(seed, biome, battleTheme, {
                          playerSidePos,
                          battleSlots,
                          templatesById,
                          lakeCount,
                          forestCount,
                        });
                        setCustomBattleMap(buildIslandSkirmishMap(island, base));
                        setImportedIslandName(island.name ?? 'pulau');
                        soundFX.playClick();
                      })
                      .catch((err) => {
                        window.alert(
                          `Gagal impor peta pulau: ${err instanceof Error ? err.message : String(err)}`,
                        );
                      });
                  }}
                />

                {/* Primary Launch Action */}
                <div className="space-y-2 pt-2 border-t border-[#47331F]">
                  {needsAtlasBakeWarning && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-sm border border-[#966824] bg-[#26190B] text-[11px] text-[#F5D08A]">
                      <div className="flex items-start gap-2 min-w-0 flex-1">
                        <AlertTriangle className="w-4 h-4 text-[#E6BA64] shrink-0 mt-0.5" />
                        <span>
                          {lang === 'id'
                            ? selectedThemeSummary?.hasBakedAtlas
                              ? `Atlas tema perlu diperbarui (tetap memakai atlas yang ada).`
                              : `Atlas tema belum dibake di server. Silakan bake di Tema & Benteng.`
                            : selectedThemeSummary?.hasBakedAtlas
                              ? `Theme atlas is outdated (existing atlas will still be used).`
                              : `Theme atlas is missing. Please bake in Theme & Fortress Studio first.`}
                        </span>
                      </div>
                      {!LAUNCH_MODE && (
                        <button
                          type="button"
                          onClick={() => setScreen('VOXEL_GENERATOR')}
                          className="imperial-btn px-2 py-1 text-[10px] rounded-sm shrink-0 text-[#F5DFAD]"
                        >
                          {lang === 'id' ? 'Buka Studio' : 'Open Studio'}
                        </button>
                      )}
                    </div>
                  )}

                  <div className={LAUNCH_MODE ? 'flex flex-col items-stretch gap-2' : 'flex flex-col sm:flex-row sm:items-center gap-2.5'}>
                    <button
                      onClick={() => {
                        if (missingAtlasFile) {
                          soundFX.playClick();
                          setConfirmUnbakedModal(true);
                          return;
                        }
                        if (!importedIslandName) setCustomBattleMap(null);
                        soundFX.playHorn();
                        setScreen('SIEGE_BATTLE');
                      }}
                      className="imperial-btn-primary w-full sm:w-auto justify-center px-6 py-2.5 text-sm rounded-sm flex items-center gap-2 font-display font-bold shrink-0"
                    >
                      <Play className="w-4 h-4" />
                      <span>
                        {LAUNCH_MODE
                          ? 'Mulai Skirmish'
                          : (lang === 'id' ? 'Mulai Skirmish' : 'Start Skirmish')}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        soundFX.playClick();
                        setMpLobbyOpen(true);
                      }}
                      className="imperial-btn w-full sm:w-auto justify-center px-4 py-2.5 text-xs rounded-sm flex items-center gap-2 font-semibold shrink-0"
                    >
                      <Globe className="w-3.5 h-3.5 text-[#E6BA64]" />
                      <span>{lang === 'id' ? 'Multiplayer 1v1' : '1v1 Multiplayer'}</span>
                    </button>
                    {LAUNCH_MODE ? (
                      <a
                        href="./panduan.html"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="imperial-btn w-full justify-center px-4 py-2 text-xs rounded-sm flex items-center gap-2"
                      >
                        <span>{lang === 'id' ? 'Panduan' : 'Guide'}</span>
                      </a>
                    ) : (
                      <div className="text-[11px] text-[#B6A489] leading-snug">
                        {lang === 'id'
                          ? 'Rekrut pasukan, hancurkan Markas Utama musuh, dan pertahankan benteng Anda.'
                          : 'Recruit troops, destroy the enemy Command Citadel, and defend your fortress.'}
                      </div>
                    )}
                  </div>
                </div>
              </section>

              {/* Right Col: Live Battlefield Map Preview + Compact Seed Controls */}
              <section
                className={`col-span-12 ${LAUNCH_MODE ? 'md:col-span-6 p-2.5 gap-1.5' : 'lg:col-span-5 p-3.5 sm:p-4 gap-3'} imperial-panel rounded-sm flex flex-col justify-between min-w-0`}
                style={LAUNCH_MODE ? { background: 'rgba(24, 17, 11, 0.78)', backdropFilter: 'blur(2px)' } : undefined}
              >
                <div className={LAUNCH_MODE ? 'space-y-1.5' : 'space-y-2.5'}>
                  {LAUNCH_MODE ? (
                    <div className="relative imperial-inset p-1 rounded-sm">
                      <canvas
                        ref={previewCanvasRef}
                        width={340}
                        height={260}
                        className="w-full h-[210px] md:h-[250px] block pixel-canvas"
                      />
                      {(!previewLandscape || previewProgress < 1) && (
                        <PreviewBuildOverlay lang={lang} progress={previewProgress} />
                      )}
                      <button
                        onClick={handleRandomize}
                        className="absolute top-2 right-2 imperial-btn-primary px-2 py-1 text-[11px] rounded-sm flex items-center gap-1 shadow-md"
                        title={lang === 'id' ? 'Acak Peta & Kota' : 'Randomize Map'}
                      >
                        <Dices className="w-3.5 h-3.5" />
                        <span>{lang === 'id' ? 'Acak Peta' : 'Random Map'}</span>
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="font-display text-sm font-bold text-[#F5DFAD]">
                          {lang === 'id' ? 'Pratinjau Peta' : 'Map Preview'}
                        </h2>
                        <div className="flex items-center gap-1.5">
                          {isMapStale && (
                            <button
                              onClick={() => {
                                regenerateMap();
                                soundFX.playClick();
                              }}
                              className="imperial-btn-primary px-2.5 py-1 text-xs rounded-sm flex items-center gap-1"
                            >
                              <span>{lang === 'id' ? 'Buat Peta' : 'Apply Map'}</span>
                            </button>
                          )}
                          <button
                            onClick={handleRandomize}
                            className="imperial-btn px-2.5 py-1 text-xs rounded-sm flex items-center gap-1.5"
                          >
                            <Dices className="w-3.5 h-3.5 text-[#E6BA64]" />
                            <span>{lang === 'id' ? 'Acak Peta' : 'Randomize'}</span>
                          </button>
                        </div>
                      </div>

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
                          className="flex-1 min-w-0 imperial-inset px-2.5 py-1 text-xs font-mono-num text-[#F5DFAD] rounded-sm"
                        />
                      </div>

                      <div className="relative imperial-inset p-1 rounded-sm">
                        <canvas
                          ref={previewCanvasRef}
                          width={340}
                          height={260}
                          className="w-full h-[210px] sm:h-[250px] block pixel-canvas"
                        />
                        {(!previewLandscape || previewProgress < 1) && (
                          <PreviewBuildOverlay lang={lang} progress={previewProgress} />
                        )}
                      </div>
                    </>
                  )}
                </div>

                {!LAUNCH_MODE && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-[#C7B497] border-t border-[#47331F] pt-2.5">
                    <div>
                      <div className="text-[#E6BA64] font-bold font-mono-num">
                        {generatedMap.worldSize ?? 1600}×{generatedMap.worldSize ?? 1600}
                      </div>
                      <div>{lang === 'id' ? 'Luas Peta' : 'Map Size'}</div>
                    </div>
                    <div>
                      <div className="text-[#7EE092] font-bold font-mono-num">
                        {(generatedMap.placedStructures ?? []).filter((s) => s.type === 'rice_paddy').length}
                      </div>
                      <div>{lang === 'id' ? 'Sumber Daya' : 'Fields'}</div>
                    </div>
                    <div>
                      <div className="text-[#7FB2F5] font-bold font-mono-num">
                        {(generatedMap.placedStructures ?? []).filter((s) => s.type === 'bridge').length}
                      </div>
                      <div>{lang === 'id' ? 'Jembatan' : 'Bridges'}</div>
                    </div>
                    <div>
                      <div className="text-[#9BE6B5] font-bold font-mono-num">
                        {previewLandscape ? previewLandscape.trees.length : '…'}
                      </div>
                      <div>{lang === 'id' ? 'Pohon' : 'Trees'}</div>
                    </div>
                  </div>
                )}
              </section>
            </main>

            {/* Compact Developer Tools Bar + Collapsible Build/Extra Tools Drawer */}
            {!LAUNCH_MODE && (
              <div className="relative z-10 max-w-6xl w-full mx-auto space-y-2">
                <section className="imperial-panel rounded-sm px-3 py-2.5 sm:px-4 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                    <span className="text-xs font-display font-bold text-[#F5DFAD] flex items-center gap-1.5 mr-1">
                      <Wrench className="w-3.5 h-3.5 text-[#D4A13E]" />
                      <span>Tools</span>
                    </span>
                    <a
                      href="/?screen=studio"
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => soundFX.playClick()}
                      className="imperial-btn px-2.5 py-1 text-xs rounded-sm flex items-center gap-1.5"
                    >
                      <Box className="w-3.5 h-3.5 text-[#D4A13E]" />
                      <span>{lang === 'id' ? 'Tema & Benteng' : 'Studio'}</span>
                    </a>
                    <a
                      href="/?screen=balance"
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => {
                        if (missingAtlasFile) {
                          e.preventDefault();
                          soundFX.playClick();
                          setConfirmUnbakedModal(true);
                          return;
                        }
                        soundFX.playClick();
                      }}
                      className="imperial-btn px-2.5 py-1 text-xs rounded-sm flex items-center gap-1.5"
                    >
                      <Swords className="w-3.5 h-3.5 text-[#D4A13E]" />
                      <span>Balance Lab</span>
                    </a>
                    <a
                      href="/?screen=sandbox"
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => soundFX.playClick()}
                      className="imperial-btn px-2.5 py-1 text-xs rounded-sm flex items-center gap-1.5"
                    >
                      <Swords className="w-3.5 h-3.5 text-[#D4A13E]" />
                      <span>Battle Sandbox</span>
                    </a>
                    <a
                      href="./panduan.html"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="imperial-btn px-2.5 py-1 text-xs rounded-sm flex items-center gap-1.5"
                    >
                      <span>{lang === 'id' ? 'Panduan' : 'Guide'}</span>
                    </a>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setToolsOpen((v) => !v);
                      soundFX.playClick();
                    }}
                    className="imperial-btn px-2.5 py-1 text-xs rounded-sm flex items-center gap-1 shrink-0"
                  >
                    <span>{lang === 'id' ? 'Alat & Build' : 'More Tools'}</span>
                    {toolsOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </section>

                {toolsOpen && (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-2 items-stretch">
                    <section className="imperial-panel rounded-sm px-4 py-3 flex flex-wrap items-center gap-2">
                      <a
                        href="/voxelgenerator4.html"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="imperial-btn px-3 py-1.5 text-xs rounded-sm flex items-center gap-1.5"
                      >
                        <Boxes className="w-3.5 h-3.5 text-[#D4A13E]" />
                        <span>VoxelRenderer</span>
                      </a>
                      <a
                        href="/atlas-inspector.html"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="imperial-btn px-3 py-1.5 text-xs rounded-sm flex items-center gap-1.5"
                      >
                        <ScanSearch className="w-3.5 h-3.5 text-[#D4A13E]" />
                        <span>Atlas Inspector</span>
                      </a>
                      <a
                        href="/battleforge.html"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="imperial-btn px-3 py-1.5 text-xs rounded-sm flex items-center gap-1.5"
                      >
                        <Hammer className="w-3.5 h-3.5 text-[#D4A13E]" />
                        <span>Battleforge</span>
                      </a>
                    </section>
                    <BuildConfigPanel
                      lang={lang}
                      themes={voxelThemes}
                      themesReady={themesReady}
                      activeThemeId={activeVoxelThemeId}
                    />
                  </div>
                )}
              </div>
            )}

            <footer className="relative z-10 text-center text-[11px] text-[#8F7C62] pb-1">
              {LAUNCH_MODE ? 'Voxel Siege Battle · Offline Skirmish' : 'WebGL 2.5D Isometric Engine · Offline Skirmish'}
            </footer>

            {!LAUNCH_MODE && confirmUnbakedModal && (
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
                      <a
                        href="/?screen=studio"
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => setConfirmUnbakedModal(false)}
                        className="imperial-btn-primary px-4 py-1.5 text-xs rounded-sm font-bold"
                      >
                        {lang === 'id' ? 'Buka Tema & Benteng untuk Bake' : 'Open Theme & Fortress to Bake'}
                      </a>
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
            map={mpBattleMap ?? activeMap}
            playerColor={playerFaction.color}
            enemyColor={enemyFaction.color}
            playerHanzi={playerFaction.hanzi}
            enemyHanzi={enemyFaction.hanzi}
            officers={playerOfficers}
            difficulty={mpLaunch ? 'normal' : difficulty}
            initialWeather={mpLaunch?.weather ?? weather}
            initialTime={mpLaunch?.timeOfDay ?? timeOfDay}
            voxelThemeId={mpLaunch ? mpLaunch.attackerTheme : activeVoxelThemeId}
            battleTheme={mpLaunch ? battleThemeIdForVoxelTheme(mpLaunch.attackerTheme) : battleTheme}
            themeBalanceMode={themeBalanceMode}
            terrainBlendRadius={terrainBlendRadius}
            lang={lang}
            multiplayerConfig={mpLaunch}
            onExitBattle={() => {
              soundFX.stopMusic();
              if (mpLaunch) {
                setMpLaunch(null);
                void leaveCheetahRoom();
              }
              setScreen('TITLE_MENU');
            }}
          />
        )}

        {/* 2b. BALANCE LAB SANDBOX */}
        {screen === 'BALANCE_LAB' && !LAUNCH_MODE && (
          themesReady ? (
            <React.Suspense fallback={null}>
              <BalanceLabView
                initialThemeId={activeVoxelThemeId}
                lang={lang}
                onBack={backToTitle}
              />
            </React.Suspense>
          ) : (
            <div className="min-h-screen bg-[#1D1712] text-[#C7B497] flex items-center justify-center text-xs">
              {lang === 'id' ? 'Memuat tema…' : 'Loading themes…'}
            </div>
          )
        )}

        {/* 2c. BATTLE SANDBOX */}
        {screen === 'SANDBOX' && !LAUNCH_MODE && (
          <React.Suspense fallback={null}>
            <SandboxView onBack={backToTitle} />
          </React.Suspense>
        )}

        {/* 3. UNIFIED THEME & FORTRESS STUDIO (MULTI-TAB) */}
        {(screen === 'VOXEL_GENERATOR' || screen === 'FORTRESS_EDITOR') && !LAUNCH_MODE && (
          themesReady ? (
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
                onBack={backToTitle}
              />
            </React.Suspense>
          ) : (
            <div className="min-h-screen bg-[#1D1712] text-[#C7B497] flex items-center justify-center text-xs">
              {lang === 'id' ? 'Memuat tema…' : 'Loading themes…'}
            </div>
          )
        )}
        <MultiplayerLobbyModal
          open={mpLobbyOpen}
          language={lang}
          defaultMapId={activeMap.id}
          defaultWeather={weather}
          defaultTimeOfDay={timeOfDay}
          defaultThemeId={activeVoxelThemeId}
          initialJoinCode={initialJoinParams.join}
          initialRelayUrl={initialJoinParams.relay}
          onClose={() => setMpLobbyOpen(false)}
          onLaunchBattle={(payload) => {
            setMpLobbyOpen(false);
            setMpLaunch(payload);
            soundFX.playHorn();
            setScreen('SIEGE_BATTLE');
          }}
        />
      </div>
    </AppErrorBoundary>
  );
}
