import React, { useEffect, useRef, useState } from 'react';
import {
  Axe,
  Bomb,
  Castle,
  Crosshair,
  Circle,
  Download,
  HeartPulse,
  PawPrint,
  Target,
  Clapperboard,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CloudRain,
  CloudSnow,
  Coins,
  FastForward,
  Flag,
  Flame,
  Home,
  Moon,
  Package,
  Pause,
  Play,
  RotateCcw,
  Route,
  Settings,
  Shield,
  Sprout,
  Store,
  Sun,
  Sunrise,
  Sunset,
  Swords,
  Users,
  Square,
  Upload,
  Wind,
  Zap,
  ZoomIn,
  ZoomOut,
  type LucideIcon,
} from 'lucide-react';
import {
  fetchServerVoxelTheme,
  applyThemeUiTheme,
  normalizeThemeTerrainPalette,
  readLocalThemeBakeSettings,
  readLocalThemeImpactFx,
  readLocalThemeTerrainPalette,
  readLocalThemeTextConfig,
  readLocalThemeUiTheme,
  readLocalThemeUnitStats,
  resolveThemeTerrainPalette,
  saveServerVoxelThemeTextConfig,
  type ThemeTerrainPalette,
  type ThemeUnitStats,
  type VoxelThemeTextConfig,
} from '../lib/voxelThemes';
import { normalizeVoxelBakeSettings, type VoxelBakeSettings } from '../types/voxel';
import ThemeTextEditorModal from './ThemeTextEditorModal';
import { UNIT_DEFINITIONS } from '../data/campaigns';
import {
  activateTacticalBuff,
  buildWebGLFrameData,
  cancelProductionQueueItem,
  canPlaceCityStructure,
  CITY_BUILD_CAP,
  CITY_BUILD_CATALOG,
  CITY_BUILD_RADIUS,
  clearSquadSelection,
  clickRepairStructure,
  createInitialSiegeSimulation,
  getCityBuildCost,
  getFaction,
  getRecruitCatalog,
  getSquadConditionSnapshot,
  getWeatherModifiers,
  isPlayerTeam,
  launchRallyWave,
  MAX_SOLDIERS_PER_SIDE,
  placeCityStructure,
  promoteSquadToAttack,
  recruitSkirmishSquad,
  sampleFogAt,
  selectSquadAtWorld,
  setPlayerRallyPoint,
  setSquadCommandMode,
  stepSiegeSimulation,
  type ProductionQueueItem,
  type SiegeSimulation,
  type SquadConditionSnapshot,
  type SquadRole,
} from '../engine/siegeEngine';
import { buildPixelSpriteAtlas, type PixelSpriteAtlas } from '../engine/spriteAtlas';
import {
  BATTLE_REPLAY_MAX_LOCALSTORAGE_BYTES,
  BattleRecorder,
  downloadReplayFile,
  estimateReplayBytes,
  formatReplayBytes,
  formatReplayTime,
  parseReplayBytes,
  replayDownloadName,
  replayMinutesThatFit,
  saveReplaySmart,
  type BattleReplay,
} from '../engine/battleReplay';
import { saveReplayToIndexedDB } from '../engine/replayStore';
import { characterFootprintVoxels } from '../engine/voxel';
import { applySquadFormation, applyThemeUnitStats, unitSpacingFromVoxelBbox } from '../engine/siegeEngine';
import {
  DEFAULT_ZBUFFER_EFFECTS,
  sampleHeightAt,
  screenIsoToWorld,
  WebGL25DRenderer,
  worldToIso25D,
  type ZBufferEffects,
} from '../engine/webgl25d';
import { soundFX } from '../lib/audio';
import { resolveThemeActorVoxel } from '../lib/voxelPortrait';
import type {
  BattleThemeId,
  CityBuildType,
  FactionSide,
  FacingAngle,
  FortressMapData,
  LanguageMode,
  Officer,
  RenderResolutionScale,
  SkirmishDifficulty,
  TimeOfDay,
  UnitTypeId,
  WeatherType,
} from '../types/game';
import { OfficerPortrait } from './HistoricalArt';

interface SiegeBattleViewProps {
  map: FortressMapData;
  playerColor: string;
  enemyColor: string;
  playerHanzi: string;
  enemyHanzi: string;
  officers: Officer[];
  difficulty: SkirmishDifficulty;
  initialWeather?: WeatherType;
  initialTime?: TimeOfDay;
  voxelThemeId?: string;
  battleTheme?: BattleThemeId;
  lang: LanguageMode;
  onExitBattle: (winner: FactionSide | null) => void;
}

const COMPACT_UNIT_LABEL: Record<UnitTypeId, { en: string; id: string }> = {
  spearman: { en: 'Melee', id: 'Dekat' },
  shieldman: { en: 'Guard', id: 'Garda' },
  halberdier: { en: 'Heavy', id: 'Serbu' },
  archer: { en: 'Ranged', id: 'J.Jauh' },
  crossbowman: { en: 'Precision', id: 'Penembak' },
  fire_archer: { en: 'Splash', id: 'Ledak/Api' },
  laser_rifle: { en: 'Spec.Rng', id: 'Presisi' },
  heavy_cavalry: { en: 'Fast', id: 'S.Cepat' },
  horse_archer: { en: 'Skirm.', id: 'Skirmish' },
  heavy_artillery: { en: 'Artillery', id: 'Art.Brt' },
  field_medic: { en: 'Medic', id: 'Medis' },
  direct_artillery: { en: 'Direct', id: 'Art.Lrs' },
};

type BuffKind = 'fire' | 'speed' | 'defense';

const TACTICAL_BUFFS: {
  id: BuffKind;
  nameId: string;
  nameEn: string;
  effectId: string;
  effectEn: string;
  cooldownSec: number;
}[] = [
  {
    id: 'fire',
    nameId: 'Serbu Kuat',
    nameEn: 'Power Surge',
    effectId: '+45% Daya Serang (12d)',
    effectEn: '+45% Attack Power (12s)',
    cooldownSec: 32,
  },
  {
    id: 'speed',
    nameId: 'Gerak Cepat',
    nameEn: 'Rapid Pace',
    effectId: '+35% Serang & Gerak (12d)',
    effectEn: '+35% Atk & Speed (12s)',
    cooldownSec: 30,
  },
  {
    id: 'defense',
    nameId: 'Pertahanan',
    nameEn: 'Fortify',
    effectId: '-30% Kerusakan Masuk (12d)',
    effectEn: '-30% Damage Taken (12s)',
    cooldownSec: 34,
  },
];

function getMoraleStateLabel(morale: number, lang: LanguageMode) {
  if (morale >= 75) {
    return {
      text: lang === 'en' ? 'High' : 'Tinggi',
      color: 'text-[#7EE092]',
      bar: 'bg-[#57C974]',
    };
  }
  if (morale >= 50) {
    return {
      text: lang === 'en' ? 'Steady' : 'Stabil',
      color: 'text-[#F0C665]',
      bar: 'bg-[#E6BA64]',
    };
  }
  if (morale >= 32) {
    return {
      text: lang === 'en' ? 'Shaken' : 'Goyah',
      color: 'text-[#F59B56]',
      bar: 'bg-[#E88542]',
    };
  }
  return {
    text: lang === 'en' ? 'Critical' : 'Kritis',
    color: 'text-[#FF786B]',
    bar: 'bg-[#E04B3D]',
  };
}

// Render settings are versioned: v1 profiles used the old defaults (all effects
// on, 1x, nearest). Bumping the key resets everyone to the new launch defaults
// (fake voxel + diorama + SSR only, 0.5x bilinear); users can still change them
// afterwards and the new choices are saved under v2.
const RENDER_SETTINGS_STORAGE_KEY = 'tk_render_settings_v2';

interface SavedRenderSettings {
  resScale?: RenderResolutionScale;
  bilinearFilter?: boolean;
  terrainDetail?: boolean;
  voxelTerrain?: boolean;
  zEffects?: Partial<ZBufferEffects>;
}

function loadSavedRenderSettings(): SavedRenderSettings {
  try {
    const raw = window.localStorage.getItem(RENDER_SETTINGS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as SavedRenderSettings;
    const out: SavedRenderSettings = {};
    if (parsed.resScale === 1 || parsed.resScale === 0.5) out.resScale = parsed.resScale;
    if (typeof parsed.bilinearFilter === 'boolean') out.bilinearFilter = parsed.bilinearFilter;
    if (typeof parsed.terrainDetail === 'boolean') out.terrainDetail = parsed.terrainDetail;
    if (typeof parsed.voxelTerrain === 'boolean') out.voxelTerrain = parsed.voxelTerrain;
    if (parsed.zEffects && typeof parsed.zEffects === 'object') {
      out.zEffects = {
        enabled: typeof parsed.zEffects.enabled === 'boolean' ? parsed.zEffects.enabled : DEFAULT_ZBUFFER_EFFECTS.enabled,
        xraySilhouette: typeof parsed.zEffects.xraySilhouette === 'boolean' ? parsed.zEffects.xraySilhouette : DEFAULT_ZBUFFER_EFFECTS.xraySilhouette,
        softParticles: typeof parsed.zEffects.softParticles === 'boolean' ? parsed.zEffects.softParticles : DEFAULT_ZBUFFER_EFFECTS.softParticles,
        dynamicGlow: typeof parsed.zEffects.dynamicGlow === 'boolean' ? parsed.zEffects.dynamicGlow : DEFAULT_ZBUFFER_EFFECTS.dynamicGlow,
        ssao: typeof parsed.zEffects.ssao === 'boolean' ? parsed.zEffects.ssao : DEFAULT_ZBUFFER_EFFECTS.ssao,
        depthHaze: typeof parsed.zEffects.depthHaze === 'boolean' ? parsed.zEffects.depthHaze : DEFAULT_ZBUFFER_EFFECTS.depthHaze,
        depthOfField: typeof parsed.zEffects.depthOfField === 'boolean' ? parsed.zEffects.depthOfField : DEFAULT_ZBUFFER_EFFECTS.depthOfField,
        ssr: typeof parsed.zEffects.ssr === 'boolean' ? parsed.zEffects.ssr : DEFAULT_ZBUFFER_EFFECTS.ssr,
        debugZBuffer: typeof parsed.zEffects.debugZBuffer === 'boolean' ? parsed.zEffects.debugZBuffer : DEFAULT_ZBUFFER_EFFECTS.debugZBuffer,
      };
    }
    return out;
  } catch {
    return {};
  }
}

export const RECRUIT_ICONS: Record<UnitTypeId, LucideIcon> = {
  spearman: Swords,
  shieldman: Shield,
  halberdier: Axe,
  archer: Target,
  crossbowman: Crosshair,
  fire_archer: Flame,
  laser_rifle: Zap,
  heavy_cavalry: PawPrint,
  horse_archer: Wind,
  heavy_artillery: Bomb,
  direct_artillery: Crosshair,
  field_medic: HeartPulse,
};

/**
 * Circular crop of a unit's already-baked atlas sprite (idle frame, angle 0).
 * Draws from the live PixelSpriteAtlas canvas — no voxel re-bake. If the atlas
 * is not ready yet (or the sprite lookup falls back to the 2x2 transparent
 * rect), the canvas stays blank and the caller shows the icon instead.
 */
function QueueUnitPortrait({
  atlas,
  unitType,
  side,
}: {
  atlas: PixelSpriteAtlas | null;
  unitType: UnitTypeId;
  side: FactionSide;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !atlas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = atlas.getUnitSprite(unitType, side, 0, 'idle', 0);
    const sw = Math.max(1, (rect.u1 - rect.u0) * atlas.width);
    const sh = Math.max(1, (rect.v1 - rect.v0) * atlas.height);
    // 2x2 transparent fallback rect = sprite not in atlas; leave blank.
    if (sw <= 2 && sh <= 2) return;
    const sx = rect.u0 * atlas.width;
    const sy = rect.v0 * atlas.height;
    const size = 88;
    canvas.width = size;
    canvas.height = size;
    ctx.clearRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = true;
    // Cover-crop the frame into the square, biased upward so the head/torso
    // (not the ground shadow at the feet) fills the circle.
    const scale = Math.max(size / sw, size / sh);
    const dw = sw * scale;
    const dh = sh * scale;
    const dx = (size - dw) / 2;
    const dy = (size - dh) * 0.25;
    ctx.drawImage(atlas.canvas, sx, sy, sw, sh, dx, dy, dw, dh);
  });
  return <canvas ref={canvasRef} width={88} height={88} className="h-11 w-11" aria-hidden="true" />;
}

export const SiegeBattleView: React.FC<SiegeBattleViewProps> = ({
  map,
  playerColor,
  enemyColor,
  playerHanzi,
  enemyHanzi,
  officers,
  difficulty,
  initialWeather = 'clear',
  initialTime = 'noon',
  voxelThemeId,
  battleTheme = 'three_kingdoms',
  lang,
  onExitBattle,
}) => {
  const playerSide: FactionSide = 'attacker';
  const mainCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const minimapRef = useRef<HTMLCanvasElement | null>(null);
  const minimapBgRef = useRef<{ key: string; canvas: HTMLCanvasElement } | null>(null);
  const atlasCanvasPreviewRef = useRef<HTMLCanvasElement | null>(null);

  const simRef = useRef<SiegeSimulation | null>(null);
  const atlasRef = useRef<PixelSpriteAtlas | null>(null);
  const loadedThemeRef = useRef<string | null>(null);
  const atlasReadyRef = useRef<boolean>(false);
  const [atlasReady, setAtlasReady] = useState<boolean>(false);
  const [atlasProgress, setAtlasProgress] = useState<number>(0);
  const [atlasLoadLabel, setAtlasLoadLabel] = useState<string>('');
  const [atlasError, setAtlasError] = useState<string>('');
  const [atlasWarning, setAtlasWarning] = useState<string>('');
  const rendererRef = useRef<WebGL25DRenderer | null>(null);
  const camRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const zoomRef = useRef<number>(1);
  const [zoomPct, setZoomPct] = useState<number>(100);
  // Touch bookkeeping: suppress emulated mouse events after touch, pinch state.
  const lastTouchRef = useRef<number>(0);
  // Last single-finger tap, for explicit double-tap detection on touch
  // (mobile browsers do not reliably fire onDoubleClick from taps).
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  // 500ms: manusia double-tap ujung-ke-ujung ~180-300ms; 500 memberi margin
  // untuk latensi sentuh. Tap tunggal tetap langsung jalan, jadi jendela lebih
  // lebar tidak memperlambat tap tunggal.
  const DOUBLE_TAP_WINDOW_MS = 500;
  const DOUBLE_TAP_MAX_DIST_PX = 28;
  // Tap capture radius (world units) for the Rally Flag — checked FIRST on
  // tap/double-tap so squads gathered around the flag never steal the tap.
  const RALLY_FLAG_TAP_RADIUS = 40;
  const pinchRef = useRef<{
    startDist: number;
    startZoom: number;
    lastMidX: number;
    lastMidY: number;
  } | null>(null);
  const dragRef = useRef<{
    active: boolean;
    button: number;
    startX: number;
    startY: number;
    camStartX: number;
    camStartY: number;
    moved: boolean;
  }>({
    active: false,
    button: 0,
    startX: 0,
    startY: 0,
    camStartX: 0,
    camStartY: 0,
    moved: false,
  });
  const keysRef = useRef<Set<string>>(new Set());

  const [recruitRole, setRecruitRole] = useState<SquadRole>('attack');
  const [drawerTab, setDrawerTab] = useState<'recruit' | 'build'>('recruit');
  const [buildMode, setBuildMode] = useState<CityBuildType | null>(null);
  const buildModeRef = useRef<CityBuildType | null>(null);
  buildModeRef.current = buildMode;
  // Rotation for the building ghost/placement, cycled with "R" (0..3 = 0°/90°/180°/270°).
  const buildRotationRef = useRef<FacingAngle>(0);
  const buildHoverWorldRef = useRef<{ wx: number; wy: number } | null>(null);
  const [placingRallyFlag, setPlacingRallyFlag] = useState(false);
  const placingRallyFlagRef = useRef(false);
  placingRallyFlagRef.current = placingRallyFlag;
  // Rally Flag selection: state renders the floating Attack button, the ref
  // lets the rAF frame loop position it every frame without re-rendering.
  const [rallyFlagSelected, setRallyFlagSelected] = useState(false);
  const rallyFlagSelectedRef = useRef(false);
  const flagAttackBtnRef = useRef<HTMLButtonElement | null>(null);
  const selectRallyFlag = (selected: boolean) => {
    rallyFlagSelectedRef.current = selected;
    setRallyFlagSelected(selected);
  };
  const [buffCooldowns, setBuffCooldowns] = useState<Record<BuffKind, number>>({
    fire: 0,
    speed: 0,
    defense: 0,
  });

  const [hudState, setHudState] = useState({
    attackerAlive: 0,
    defenderAlive: 0,
    activePlayerSquads: 0,
    retreatingSquads: 0,
    defendingSquads: 0,
    playerPalaceHp: 2600,
    playerPalaceMaxHp: 2600,
    enemyPalaceHp: 2600,
    enemyPalaceMaxHp: 2600,
    gold: 380,
    grain: 260,
    incomeGold: 4,
    incomeGoldGross: 4,
    upkeepGold: 0,
    incomeGrain: 4,
    civilianPop: 115,
    militaryPop: 153,
    totalPop: 268,
    popCap: 302,
    popGrowthRate: 2.2,
    playerMorale: 60,
    playerKills: 0,
    playerLosses: 0,
    fireBuffRem: 0,
    speedBuffRem: 0,
    defenseBuffRem: 0,
    hasBarracks: true,
    hasForge: true,
    autoRepair: true,
    damagedSafe: 0,
    damagedBlocked: 0,
    paused: false,
    speed: 1 as 1 | 2 | 3,
    weather: initialWeather as WeatherType,
    timeOfDay: initialTime as TimeOfDay,
    winner: null as FactionSide | null,
    logs: [] as SiegeSimulation['logs'],
    productionQueue: [] as ProductionQueueItem[],
    factionSnapshots: [] as {
      side: FactionSide;
      teamId: number;
      name: string;
      tag: string;
      color: string;
      palacePct: number;
      alive: number;
      eliminated: boolean;
      isPlayer: boolean;
    }[],
    cityBuilds: {
      house: { gold: 260, grain: 160, count: 0, atCap: false },
      rice_paddy: { gold: 300, grain: 120, count: 0, atCap: false },
      market: { gold: 360, grain: 260, count: 0, atCap: false },
    } as Record<CityBuildType, { gold: number; grain: number; count: number; atCap: boolean }>,
  });

  const [muted, setMuted] = useState(soundFX.muted);
  // --- Mode Rekam (battlevid) ---
  // Perekam hidup di ref supaya frame loop 60fps tidak memicu re-render;
  // UI-nya (REC + durasi + jumlah snapshot) di-update tiap 0.2 dtk lewat
  // blok hudSync di bawah. Replay TIDAK menyimpan seluruh SiegeSimulation
  // (ada Float32Array trail/fog) — hanya snapshot ringan (lihat
  // src/engine/battleReplay.ts). Renderer / bayangan tidak disentuh.
  const recorderRef = useRef<BattleRecorder | null>(null);
  const lastReplayRef = useRef<BattleReplay | null>(null);
  const replayFileInputRef = useRef<HTMLInputElement | null>(null);
  const [recState, setRecState] = useState({
    active: false,
    snapshots: 0,
    duration: 0,
    bytes: 0,
    savedNote: '',
  });
  const [musicMuted, setMusicMuted] = useState(soundFX.musicMuted);
  const prevWinnerRef = useRef<FactionSide | null>(null);
  const [showTrajectories, setShowTrajectories] = useState(true);
  const showTrajectoriesRef = useRef(true);
  showTrajectoriesRef.current = showTrajectories;
  const [showAtlasModal, setShowAtlasModal] = useState(false);
  const [atlasViewerTab, setAtlasViewerTab] = useState<'assets' | 'sheet'>('assets');
  const [assetFilter, setAssetFilter] = useState<'all' | 'struct' | 'nature' | 'unit' | 'ruin'>('all');
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showTextEditor, setShowTextEditor] = useState(false);
  const [themeTextConfig, setThemeTextConfig] = useState<VoxelThemeTextConfig>(() =>
    readLocalThemeTextConfig(voxelThemeId ?? 'default') ?? {},
  );
  const [themeActorVoxel, setThemeActorVoxel] = useState<import('../types/voxel').VoxelCharacter | undefined>(undefined);
  const [themeDisplayName, setThemeDisplayName] = useState<string>(voxelThemeId ?? 'default');
  const showSettingsModalRef = useRef(false);
  showSettingsModalRef.current = showSettingsModal;
  const [perfStats, setPerfStats] = useState<{
    fps: number;
    frameMs: number;
    simMs: number;
    renderMs: number;
    sprites: number;
    history: number[];
  }>({ fps: 60, frameMs: 16.6, simMs: 1.0, renderMs: 2.0, sprites: 0, history: [] });
  const [savedRenderSettings] = useState<SavedRenderSettings>(() => loadSavedRenderSettings());
  const [resScale, setResScale] = useState<RenderResolutionScale>(savedRenderSettings.resScale ?? 1);
  const resScaleRef = useRef<RenderResolutionScale>(resScale);
  resScaleRef.current = resScale;
  const [bilinearFilter, setBilinearFilter] = useState<boolean>(savedRenderSettings.bilinearFilter ?? true);
  const bilinearFilterRef = useRef<boolean>(bilinearFilter);
  bilinearFilterRef.current = bilinearFilter;
  const [terrainDetail, setTerrainDetail] = useState<boolean>(savedRenderSettings.terrainDetail ?? false);
  const terrainDetailRef = useRef<boolean>(terrainDetail);
  terrainDetailRef.current = terrainDetail;
  const [voxelTerrain, setVoxelTerrain] = useState<boolean>(savedRenderSettings.voxelTerrain ?? true);
  const voxelTerrainRef = useRef<boolean>(voxelTerrain);
  voxelTerrainRef.current = voxelTerrain;
  const themeBakeSettingsRef = useRef<VoxelBakeSettings>(
    normalizeVoxelBakeSettings(readLocalThemeBakeSettings(voxelThemeId ?? 'default')),
  );
  const themeTerrainPaletteRef = useRef<ThemeTerrainPalette | undefined>(undefined);
  const [zEffects, setZEffects] = useState<ZBufferEffects>(() => ({
    ...DEFAULT_ZBUFFER_EFFECTS,
    ...(savedRenderSettings.zEffects ?? {}),
  }));
  const zEffectsRef = useRef<ZBufferEffects>(zEffects);
  zEffectsRef.current = zEffects;

  useEffect(() => {
    try {
      window.localStorage.setItem(
        RENDER_SETTINGS_STORAGE_KEY,
        JSON.stringify({ resScale, bilinearFilter, terrainDetail, voxelTerrain, zEffects }),
      );
    } catch {
      // ignore storage quota/privacy errors
    }
  }, [resScale, bilinearFilter, terrainDetail, voxelTerrain, zEffects]);
  // On small screens the command drawer starts closed so the map is visible
  // first; on desktop it keeps the old default-open behaviour.
  const [commandDrawerOpen, setCommandDrawerOpen] = useState<boolean>(
    () => typeof window === 'undefined' || window.innerWidth > 640,
  );
  // Exit confirmation: "Menu" pauses the battle and asks before leaving.
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const exitConfirmPrevPausedRef = useRef<boolean>(false);
  // Restart confirmation: same pause-while-asking pattern as exiting.
  const [showRestartConfirm, setShowRestartConfirm] = useState(false);
  const restartConfirmPrevPausedRef = useRef<boolean>(false);
  // Mobile bottom-sheet drag-to-close (drag the handle down > 60px to close).
  const [sheetDragY, setSheetDragY] = useState(0);
  const sheetDragRef = useRef<{ startY: number; dragging: boolean }>({ startY: 0, dragging: false });
  const handleSheetDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    sheetDragRef.current = { startY: e.clientY, dragging: true };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const handleSheetDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!sheetDragRef.current.dragging) return;
    setSheetDragY(Math.max(0, e.clientY - sheetDragRef.current.startY));
  };
  const handleSheetDragEnd = () => {
    if (sheetDragRef.current.dragging && sheetDragY > 60) setCommandDrawerOpen(false);
    sheetDragRef.current.dragging = false;
    setSheetDragY(0);
  };
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const selectedSquadIdRef = useRef<string | null>(null);
  const themeEntriesRef = useRef<{ gameSlot?: { kind?: string; id?: string }; character?: unknown }[]>([]);
  const themeUnitStatsRef = useRef<ThemeUnitStats | null>(null);
  const [selectedSquad, setSelectedSquad] = useState<SquadConditionSnapshot | null>(null);

  const showNotice = (msg: string) => {
    setActionNotice(msg);
    setTimeout(() => setActionNotice((prev) => (prev === msg ? null : prev)), 2800);
  };

  // --- Mode Rekam (battlevid) ---
  const startRecording = () => {
    const sim = simRef.current;
    if (!sim || recorderRef.current) return;
    const rec = new BattleRecorder();
    // Tema yang dipakai game SAAT INI (prop voxelThemeId = App.activeVoxelThemeId,
    // tema atlas/palet/audio yang sedang di-render) — disimpan ke header replay
    // supaya battlevid tidak perlu menebak dari tema aktif server yang bisa
    // berubah (PC lain main Mars sementara PC ini main Majapahit).
    rec.start(sim, map.id, voxelThemeId ?? 'default');
    recorderRef.current = rec;
    lastReplayRef.current = null;
    setRecState({ active: true, snapshots: rec.snapshotCount, duration: 0, bytes: 0, savedNote: '' });
    showNotice(lang === 'id' ? 'Merekam battle untuk battlevid…' : 'Recording battle for battlevid…');
  };

  const stopRecording = () => {
    const rec = recorderRef.current;
    if (!rec) return;
    recorderRef.current = null;
    const replay = rec.stop();
    if (!replay) return;
    lastReplayRef.current = replay;
    // Format v2 + IndexedDB (lihat battleReplay.ts / replayStore.ts):
    // tersimpan di IndexedDB (kapasitas ratusan MB) — buka di /battlevid
    // tab yang sama, tanpa Pilih file. Kalau IndexedDB tidak bisa dipakai,
    // otomatis Unduh file gzip + pesan jelas.
    void (async () => {
      const saved = await saveReplaySmart(replay);
      setRecState({
        active: false,
        snapshots: replay.snapshots.length,
        duration: replay.header.duration,
        bytes: saved.bytes,
        savedNote: saved.message,
      });
      showNotice(
        lang === 'id'
          ? saved.message
          : saved.outcome === 'saved'
            ? 'Recording v2 saved to IndexedDB (' + formatReplayBytes(saved.bytes) + ' gzipped). Open it at /battlevid.'
            : 'Replay is ' +
              formatReplayBytes(saved.bytes) +
              ' — IndexedDB unavailable, the file has been downloaded, keep that file.',
      );
    })();
    // Sementara menunggu IndexedDB: tampilkan dulu ukuran + durasi.
    setRecState({
      active: false,
      snapshots: replay.snapshots.length,
      duration: replay.header.duration,
      bytes: estimateReplayBytes(replay),
      savedNote: lang === 'id' ? 'Menyimpan replay v2 ke IndexedDB…' : 'Saving replay v2 to IndexedDB…',
    });
  };

  const downloadLastReplay = () => {
    const replay = lastReplayRef.current;
    if (!replay) {
      showNotice(lang === 'id' ? 'Belum ada rekaman — tekan REC dulu.' : 'No recording yet — press REC first.');
      return;
    }
    void downloadReplayFile(replay, replayDownloadName(replay));
  };

  // Buka battlevid (satu origin, port 3000 — /battlevid): replay yang
  // tersimpan di IndexedDB langsung muncul di daftar sana.
  const openBattlevid = () => {
    window.open('/battlevid', '_blank');
  };

  const handleReplayFilePicked = (file: File | undefined) => {
    if (!file) return;
    void file
      .arrayBuffer()
      .then((buf) => parseReplayBytes(new Uint8Array(buf)))
      .then(async (parsed) => {
        if (!parsed.ok) {
          showNotice('File replay tidak valid: ' + parsed.error);
          return;
        }
        lastReplayRef.current = parsed.replay;
        const bytes = estimateReplayBytes(parsed.replay);
        // File sudah ada di tangan — tidak perlu diunduh lagi; simpan ke
        // IndexedDB supaya bisa dibuka lagi di /battlevid tanpa Pilih file.
        const saved = await saveReplayToIndexedDB(parsed.replay);
        const savedNote = saved.ok
          ? 'Replay dimuat & tersimpan di IndexedDB — buka di /battlevid.'
          : 'Replay dimuat dari file (IndexedDB tidak bisa dipakai: ' + (saved.error ?? '?') + ' — tetap pakai file ini).';
        setRecState((prev) => ({
          ...prev,
          snapshots: parsed.replay.snapshots.length,
          duration: parsed.replay.header.duration,
          bytes,
          savedNote,
        }));
        showNotice(
          'Replay dimuat: ' + formatReplayTime(parsed.replay.header.duration) + ' · ' + parsed.replay.snapshots.length + ' snapshot.',
        );
      });
  };

  const applyZoom = (nextZoom: number, anchorClientX?: number, anchorClientY?: number) => {
    const oldZoom = zoomRef.current;
    const clamped = Math.max(1.0, Math.min(4.0, Math.round(nextZoom * 100) / 100));
    if (clamped === oldZoom) return;
    const rect = mainCanvasRef.current?.getBoundingClientRect();
    const mx =
      anchorClientX != null && rect ? anchorClientX - rect.left : (rect?.width ?? window.innerWidth) * 0.5;
    const my =
      anchorClientY != null && rect ? anchorClientY - rect.top : (rect?.height ?? window.innerHeight) * 0.5;
    const anchorIx = camRef.current.x + mx / oldZoom;
    const anchorIy = camRef.current.y + my / oldZoom;
    zoomRef.current = clamped;
    camRef.current = {
      x: anchorIx - mx / clamped,
      y: anchorIy - my / clamped,
    };
    setZoomPct(Math.round(clamped * 100));
  };

  const focusCameraWorld = (wx: number, wy: number) => {
    const sim = simRef.current;
    const h = sim ? sampleHeightAt(sim.landscape, wx, wy) : 8;
    const iso = worldToIso25D(wx, wy, h);
    const z = zoomRef.current;
    camRef.current = {
      x: iso.x - window.innerWidth / (2 * z),
      y: iso.y - window.innerHeight / (2 * z),
    };
  };

  const initBattle = () => {
    // Restart membuang sim lama: hentikan rekaman yang sedang jalan supaya
    // replay tidak tercampur dua battle (waktu balik ke 0).
    if (recorderRef.current) stopRecording();
    // Restart must reproduce a fresh load exactly. The theme is fetched
    // async AFTER the sim is created, so on first load these refs are still
    // empty and the sim uses base stats + footprint-fallback spacing. On
    // restart the refs are already populated, and the populated entries used
    // to feed voxel-bbox spacing (voxels, not world units) into the new sim,
    // making squads spawn/exit far wider than on first load (formation
    // spacing up to ~8x the fallback). Clear them so every initBattle starts
    // from the same state as the first one; the fetch below refills them for
    // the next round.
    themeEntriesRef.current = [];
    themeUnitStatsRef.current = null;
    applyThemeUnitStats(themeUnitStatsRef.current);
    const sim = createInitialSiegeSimulation(
      map,
      playerSide,
      playerColor,
      enemyColor,
      undefined,
      initialWeather,
      initialTime,
      difficulty,
      battleTheme,
      Object.fromEntries(
        themeEntriesRef.current
          .filter((e) => (e.gameSlot?.kind === 'unit' || e.gameSlot?.kind === 'siege') && e.gameSlot.id && e.character)
          // NOTE: themeEntriesRef is reset to [] above, so this map is always empty
          // here (fresh-load behaviour). Do NOT re-enable theme spacing without
          // fixing units first: characterFootprintVoxels returns VOXELS, while
          // unitSpacing is in world units (1 voxel = 0.1m = 1/3 world unit).
          .map((e) => [e.gameSlot!.id!, characterFootprintVoxels(e.character as never) * 1.2]),
      ),
    );
    simRef.current = sim;
    // Auto-repair is always ON: the repair panel was removed from the UI, so
    // force it here (the engine default is also true) — the fortress must
    // keep repairing itself without any toggle to turn it off.
    sim.autoRepairPlayer = true;
    prevWinnerRef.current = null;
    soundFX.playMusic(
      battleTheme === 'wars_on_mars'
        ? 'battle_mars'
        : battleTheme === 'grand_kingdom'
          ? 'battle_grand_kingdom'
          : 'battle_three_kingdoms',
    );
    selectedSquadIdRef.current = null;
    setSelectedSquad(null);
    setBuffCooldowns({ fire: 0, speed: 0, defense: 0 });

    const targetTheme = `${voxelThemeId ?? 'default'}:${battleTheme}`;
    const activeThemeKey = voxelThemeId ?? 'default';
    const localInitialStats = readLocalThemeUnitStats(activeThemeKey);
    if (localInitialStats) {
      themeUnitStatsRef.current = localInitialStats;
      applyThemeUnitStats(themeUnitStatsRef.current);
      for (const s of sim.soldiers) {
        if (!s.alive) continue;
        const nextMax = UNIT_DEFINITIONS[s.unitType].stats.hp;
        if (s.maxHp !== nextMax) {
          s.maxHp = nextMax;
          s.hp = nextMax;
        }
      }
    }
    const localInitialImpact = readLocalThemeImpactFx(activeThemeKey);
    const localInitial = readLocalThemeTextConfig(activeThemeKey);
    if (localInitial) {
      sim.themeTextConfig = localInitial;
      if (localInitial.projectiles) sim.unitProjectiles = localInitial.projectiles;
      if (localInitial.formationDensity != null) {
        for (const q of sim.squads) applySquadFormation(sim, q.id, q.formation);
      }
    }
    if (localInitialImpact || localInitial?.impactFx) {
      sim.unitImpactFx = { ...(localInitial?.impactFx ?? {}), ...(localInitialImpact ?? {}) };
    }
    setThemeTextConfig(localInitial ?? {});
    setThemeDisplayName(activeThemeKey);
    themeBakeSettingsRef.current = normalizeVoxelBakeSettings(
      localInitial?.bakeSettings ?? readLocalThemeBakeSettings(activeThemeKey),
    );
    soundFX.setThemeAudio(null, null, activeThemeKey);
    themeTerrainPaletteRef.current = undefined;
    setThemeActorVoxel(undefined);
    void fetchServerVoxelTheme(activeThemeKey)
      .then((data) => {
        // Palet tanah: override lokal (hasil Simpan di Voxel Generator, termasuk
        // slider detailContrast "Variasi Tekstur Detail") menang atas palet
        // server — pola merge sama dengan FortressEditorView & bakeSettings.
        const serverPalette = resolveThemeTerrainPalette(data);
        const localPalette = readLocalThemeTerrainPalette(activeThemeKey);
        const mergedPalette = localPalette
          ? normalizeThemeTerrainPalette({ ...(serverPalette ?? {}), ...localPalette })
          : serverPalette;
        applyThemeUiTheme(readLocalThemeUiTheme(activeThemeKey) ?? data?.uiTheme, mergedPalette);
        const localBake = readLocalThemeBakeSettings(activeThemeKey);
        const serverBake = data?.bakeSettings ?? data?.textConfig?.bakeSettings;
        themeBakeSettingsRef.current = normalizeVoxelBakeSettings(
          localBake ? { ...(serverBake ?? {}), ...localBake } : serverBake,
        );
        themeTerrainPaletteRef.current = mergedPalette;
        themeEntriesRef.current = (data?.entries ?? []) as typeof themeEntriesRef.current;
        const mergedStats = {
          ...((data?.unitStats ?? {}) as Record<string, unknown>),
          ...((readLocalThemeUnitStats(activeThemeKey) ?? {}) as Record<string, unknown>),
        };
        themeUnitStatsRef.current = (Object.keys(mergedStats).length > 0 ? mergedStats : null) as typeof themeUnitStatsRef.current;
        applyThemeUnitStats(themeUnitStatsRef.current);
        if (simRef.current) {
          simRef.current.unitSpacing = Object.fromEntries(
            (data?.entries ?? []).flatMap((e) => {
              const gs = e.gameSlot;
              if (!gs || (gs.kind !== 'unit' && gs.kind !== 'siege') || !gs.id || !e.character) {
                return [];
              }
              return [[gs.id, unitSpacingFromVoxelBbox(characterFootprintVoxels(e.character))] as const];
            }),
          );
          // Existing squads were spawned before the async theme fetch; rescale
          // their HP to the theme override now that it is applied.
          for (const s of simRef.current.soldiers) {
            if (!s.alive) continue;
            const nextMax = UNIT_DEFINITIONS[s.unitType].stats.hp;
            if (s.maxHp !== nextMax) {
              const ratio = s.maxHp > 0 ? s.hp / s.maxHp : 1;
              s.maxHp = nextMax;
              s.hp = Math.max(1, Math.min(nextMax, nextMax * ratio));
            }
          }
        }
        soundFX.setThemeAudio(data?.music ?? null, data?.sfx ?? null, activeThemeKey);
        if (data?.music?.battle && !soundFX.musicMuted && !soundFX.muted) {
          soundFX.playMusic(
            battleTheme === 'wars_on_mars'
              ? 'battle_mars'
              : battleTheme === 'grand_kingdom'
                ? 'battle_grand_kingdom'
                : 'battle_three_kingdoms',
          );
        }
        if (data?.entries?.length) {
          const lead = officers[0];
          setThemeActorVoxel(
            resolveThemeActorVoxel(data.entries, [lead?.voxelSlot ?? 'char.fast_assault', 'char.heavy_melee', 'char.melee'], false),
          );
        }
        if (data?.name && activeThemeKey !== 'default') setThemeDisplayName(data.name);
        const local = readLocalThemeTextConfig(activeThemeKey);
        const localImp = readLocalThemeImpactFx(activeThemeKey);
        const mergedProjectiles = {
          ...(data?.projectiles ?? {}),
          ...(data?.textConfig?.projectiles ?? {}),
          ...(local?.projectiles ?? {}),
        };
        const mergedImpactFx = {
          ...(data?.impactFx ?? {}),
          ...(data?.textConfig?.impactFx ?? {}),
          ...(local?.impactFx ?? {}),
          ...(localImp ?? {}),
        };
        const merged: VoxelThemeTextConfig = {
          ...(data?.textConfig ?? {}),
          ...(local ?? {}),
          buffs: { ...(data?.textConfig?.buffs ?? {}), ...(local?.buffs ?? {}) },
          units: { ...(data?.textConfig?.units ?? {}), ...(local?.units ?? {}) },
          ...(Object.keys(mergedProjectiles).length > 0 ? { projectiles: mergedProjectiles } : {}),
          ...(Object.keys(mergedImpactFx).length > 0 ? { impactFx: mergedImpactFx } : {}),
        };
        setThemeTextConfig(merged);
        if (simRef.current) {
          simRef.current.themeTextConfig = merged;
          simRef.current.unitProjectiles = merged.projectiles;
          simRef.current.unitImpactFx = merged.impactFx;
          if (merged.formationDensity != null) {
            for (const q of simRef.current.squads) applySquadFormation(simRef.current, q.id, q.formation);
          }
        }
      })
      .catch(() => {});
    const needAtlasLoad = !atlasRef.current || loadedThemeRef.current !== targetTheme || !atlasReadyRef.current;
    if (needAtlasLoad) {
      atlasReadyRef.current = false;
      setAtlasReady(false);
      setAtlasProgress(0);
      atlasRef.current = buildPixelSpriteAtlas();
    }

    if (mainCanvasRef.current && atlasRef.current) {
      if (!rendererRef.current) {
        rendererRef.current = new WebGL25DRenderer(
          mainCanvasRef.current,
          atlasRef.current,
          sim.landscape,
        );
        rendererRef.current.setBilinearFiltering(bilinearFilterRef.current);
      } else {
        rendererRef.current.uploadLandscape(sim.landscape);
      }
      if (needAtlasLoad) {
        const curAtlas = atlasRef.current;
        setAtlasError('');
        setAtlasWarning('');
        curAtlas.loadNanoBananaSheets(
          () => {
            rendererRef.current?.refreshAtlas(curAtlas);
            rendererRef.current?.setBilinearFiltering(bilinearFilterRef.current);
            loadedThemeRef.current = targetTheme;
            atlasReadyRef.current = true;
            setAtlasReady(true);
            const info = curAtlas.getLoadInfo();
            if (info.staleReason) {
              setAtlasWarning(
                lang === 'en'
                  ? `Theme "${info.themeId}" was modified after last bake — using existing atlas (${info.staleReason}).`
                  : `Peringatan: Tema "${info.themeId}" ada perubahan setelah bake (${info.staleReason}) — memakai file atlas yang ada.`,
              );
            }
            soundFX.playHorn();
          },
          voxelThemeId,
          (p, label) => {
            setAtlasProgress(p);
            if (label) setAtlasLoadLabel(label);
          },
          battleTheme,
          {
            allowBake: false,
            onError: (msg) => {
              setAtlasError(msg);
            },
          },
        );
      } else {
        rendererRef.current.refreshAtlas(atlasRef.current);
        rendererRef.current.setBilinearFiltering(bilinearFilterRef.current);
        soundFX.playHorn();
      }
    }

    const playerIsWest = sim.playerTown.centerX <= sim.enemyTown.centerX;
    const startX = playerIsWest ? sim.playerTown.maxX + 45 : sim.playerTown.minX - 45;
    const startY = sim.playerTown.centerY - 45;
    focusCameraWorld(startX, startY);
  };

  useEffect(() => {
    initBattle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, difficulty, voxelThemeId, battleTheme]);

  useEffect(() => {
    return () => {
      // Keluar battle saat merekam: simpan replay apa adanya ke IndexedDB
      // (best-effort — unmount tidak menunggu async; unduh otomatis di sini
      // sering diblokir browser, jadi tidak diunduh).
      if (recorderRef.current) {
        const replay = recorderRef.current.stop();
        if (replay) {
          void saveReplayToIndexedDB(replay);
        }
      }
      soundFX.stopMusic();
      rendererRef.current?.dispose();
      rendererRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!showAtlasModal || atlasViewerTab !== 'sheet' || !atlasCanvasPreviewRef.current || !atlasRef.current) return;
    const ctx = atlasCanvasPreviewRef.current.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, 2048, 2048);
      ctx.drawImage(atlasRef.current.canvas, 0, 0, 2048, 2048);
    }
  }, [showAtlasModal, atlasViewerTab]);

  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const lower = e.key.toLowerCase();
      keysRef.current.add(lower);

      const sim = simRef.current;
      if (!sim) return;

      if (e.code === 'Space') {
        e.preventDefault();
        focusCameraWorld(sim.playerTown.centerX, sim.playerTown.centerY);
      } else if (lower === 'y') {
        e.preventDefault();
        setPlacingRallyFlag((prev) => {
          const next = !prev;
          if (next) {
            setRecruitRole('rally');
            showNotice(
              lang === 'en'
                ? 'Click on map to place Rally Flag (Y/Esc cancel)'
                : 'Klik di peta untuk memasang Bendera Kumpul (Y/Esc batal)',
            );
          }
          return next;
        });
      } else if (lower === 'r' && buildModeRef.current) {
        e.preventDefault();
        buildRotationRef.current = (((buildRotationRef.current + 1) % 4) as FacingAngle);
        showNotice(
          lang === 'en'
            ? `Rotation ${buildRotationRef.current * 90}°`
            : `Rotasi ${buildRotationRef.current * 90}°`,
        );
      } else if (e.key === 'Escape') {
        setPlacingRallyFlag(false);
        setBuildMode(null);
      }
    };
    const onUp = (e: KeyboardEvent) => keysRef.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Main 60fps WebGL 2.5D Simulation & Strict 1:1 Pixel-Perfect Render Loop
  useEffect(() => {
    let animId = 0;
    let lastTime = performance.now();
    let hudSyncAcc = 0;

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const zoom = zoomRef.current;
      const panSpeed = (580 / zoom) * dt;
      if (keysRef.current.has('w') || keysRef.current.has('arrowup')) camRef.current.y -= panSpeed;
      if (keysRef.current.has('s') || keysRef.current.has('arrowdown')) camRef.current.y += panSpeed;
      if (keysRef.current.has('a') || keysRef.current.has('arrowleft')) camRef.current.x -= panSpeed;
      if (keysRef.current.has('d') || keysRef.current.has('arrowright')) camRef.current.x += panSpeed;

      const sim = simRef.current;
      const renderer = rendererRef.current;
      const atlas = atlasRef.current;
      const canvas = mainCanvasRef.current;

      if (sim && renderer && atlas && canvas && atlasReadyRef.current) {
        const tSim0 = performance.now();
        stepSiegeSimulation(sim, dt);
        // Mode Rekam: snapshot ~10/dtk (clock = sim.timeAccumulator).
        if (recorderRef.current) recorderRef.current.maybeSnapshot(sim);
        const simElapsed = performance.now() - tSim0;

        const w = Math.floor(canvas.clientWidth);
        const h = Math.floor(canvas.clientHeight);
        const rScale = resScaleRef.current;
        const cw = Math.max(1, Math.floor(w * rScale));
        const ch = Math.max(1, Math.floor(h * rScale));
        if (w > 0 && h > 0) {
          if (canvas.width !== cw || canvas.height !== ch) {
            canvas.width = cw;
            canvas.height = ch;
          }

          if (sim.trailDirty) {
            renderer.uploadTrails(sim.trailBytes, sim.trailSize);
            sim.trailDirty = false;
          }
          if (sim.fogDirty) {
            renderer.uploadFog(sim.fogBytes, sim.fogSize);
            sim.fogDirty = false;
          }

          const tRen0 = performance.now();
          const renderZoom = zoom * rScale;
          const { shadows, sprites, rects, lines, projLines, torchesWorld } = buildWebGLFrameData(
            sim,
            atlas,
            camRef.current.x,
            camRef.current.y,
            cw,
            ch,
            showTrajectoriesRef.current,
            renderZoom,
          );

          const activeBuildType = buildModeRef.current;
          if (activeBuildType) {
            const pTown = getFaction(sim, playerSide).town;
            const ringSegs = 36;
            const ringPulse = 0.52 + 0.18 * Math.sin(sim.timeAccumulator * 3.5);
            let prevSx = 0;
            let prevSy = 0;
            for (let i = 0; i <= ringSegs; i++) {
              const ang = (i / ringSegs) * Math.PI * 2;
              const wx = pTown.centerX + Math.cos(ang) * CITY_BUILD_RADIUS;
              const wy = pTown.centerY + Math.sin(ang) * CITY_BUILD_RADIUS;
              const pt = worldToIso25D(wx, wy, sampleHeightAt(sim.landscape, wx, wy));
              const sx = (pt.x - camRef.current.x) * renderZoom;
              const sy = (pt.y - camRef.current.y) * renderZoom;
              if (i > 0) {
                lines.push({
                  x0: prevSx,
                  y0: prevSy,
                  x1: sx,
                  y1: sy,
                  r: 0.96,
                  g: 0.80,
                  b: 0.36,
                  a: ringPulse,
                });
              }
              prevSx = sx;
              prevSy = sy;
            }
            const hover = buildHoverWorldRef.current;
            if (hover) {
              const valid = canPlaceCityStructure(sim, playerSide, activeBuildType, hover.wx, hover.wy);
              const cost = getCityBuildCost(sim, playerSide, activeBuildType);
              const econ = sim.playerEconomy;
              const affordable = econ.gold >= cost.gold && econ.grain >= cost.grain && !cost.atCap;
              const ok = valid.ok && affordable;
              const r = atlas.getStructureSprite(activeBuildType, buildRotationRef.current, false, 0);
              const gh = sampleHeightAt(sim.landscape, hover.wx, hover.wy);
              const gIso = worldToIso25D(hover.wx, hover.wy, gh);
              sprites.push({
                sortY: gIso.y + 40,
                depth: gIso.y + gh * 1.70 + (activeBuildType === 'rice_paddy' ? -4 : 4),
                x: gIso.x - r.w * r.anchorX,
                y: gIso.y - r.h * r.anchorY,
                w: r.w,
                h: r.h,
                u0: r.u0,
                v0: r.v0,
                u1: r.u1,
                v1: r.v1,
                tintR: ok ? 0.48 : 1.0,
                tintG: ok ? 1.0 : 0.34,
                tintB: ok ? 0.56 : 0.30,
                tintA: 0.72,
                emissive: ok ? 0.25 : 0.2,
                floor: activeBuildType === 'rice_paddy',
              });
            }
          }

          renderer.renderFrame({
            viewportW: cw,
            viewportH: ch,
            camX: camRef.current.x,
            camY: camRef.current.y,
            zoom: renderZoom,
            timeSec: sim.timeAccumulator,
            weather: sim.weather,
            timeOfDay: sim.timeOfDay,
            marsTheme: sim.battleTheme === 'wars_on_mars',
            terrainPalette: themeTerrainPaletteRef.current,
            terrainDetail: terrainDetailRef.current,
            voxelTerrain: voxelTerrainRef.current,
            bakeSettings: themeBakeSettingsRef.current,
            zEffects: zEffectsRef.current,
            torchesWorld,
            shadows,
            sprites,
            rects,
            lines,
            projLines,
          });
          const renderElapsed = performance.now() - tRen0;

          // Keep the floating Rally Flag attack button glued to the flag
          // (projected world -> canvas px); hide it while the flag is off-screen.
          const flagBtn = flagAttackBtnRef.current;
          if (flagBtn && rallyFlagSelectedRef.current) {
            const iso = worldToIso25D(sim.playerRallyPoint.x, sim.playerRallyPoint.y, 16);
            const px = (iso.x - camRef.current.x) * zoomRef.current;
            const py = (iso.y - camRef.current.y) * zoomRef.current;
            if (px < -60 || py < -60 || px > canvas.clientWidth + 60 || py > canvas.clientHeight + 60) {
              flagBtn.style.display = 'none';
            } else {
              flagBtn.style.display = '';
              flagBtn.style.left = `${px}px`;
              flagBtn.style.top = `${py}px`;
            }
          }

          if (showSettingsModalRef.current && sim.tick % 12 === 0) {
            const instFps = dt > 0.0005 ? Math.min(144, Math.round(1 / dt)) : 60;
            const totalMs = simElapsed + renderElapsed;
            setPerfStats((prev) => ({
              fps: Math.round(prev.fps * 0.4 + instFps * 0.6),
              frameMs: Number((prev.frameMs * 0.4 + totalMs * 0.6).toFixed(1)),
              simMs: Number(simElapsed.toFixed(1)),
              renderMs: Number(renderElapsed.toFixed(1)),
              sprites: sprites.length,
              history: [...prev.history.slice(-47), instFps],
            }));
          }
        }

        // Minimap rendering
        const mini = minimapRef.current;
        if (mini && sim.tick % 4 === 0) {
          const mctx = mini.getContext('2d');
          if (mctx) {
            const mw = mini.width;
            const mh = mini.height;
            const tPal = themeTerrainPaletteRef.current;
            const hs = sim.landscape.heightSize;
            const bgKey = `${sim.map.id}|${mw}x${mh}|${tPal?.soilRich ?? ''}|${tPal?.waterDeep ?? ''}|${tPal?.roadDirt ?? ''}`;
            let cachedBg = minimapBgRef.current;
            if (!cachedBg || cachedBg.key !== bgKey) {
              const bgCanvas = cachedBg?.canvas ?? document.createElement('canvas');
              bgCanvas.width = mw;
              bgCanvas.height = mh;
              const bctx = bgCanvas.getContext('2d');
              if (bctx) {
                bctx.fillStyle = tPal?.soilRich ?? '#2E271C';
                bctx.fillRect(0, 0, mw, mh);
                const sx = mw / hs;
                const sy = mh / hs;
                for (let y = 0; y < hs; y += 2) {
                  for (let x = 0; x < hs; x += 2) {
                    const mIdx = (y * hs + x) * 4;
                    if (sim.landscape.terrainMasks[mIdx] > 55) {
                      bctx.fillStyle = tPal?.waterDeep ?? '#3A748A';
                      bctx.fillRect(x * sx, y * sy, Math.ceil(sx * 2), Math.ceil(sy * 2));
                    } else if (sim.landscape.terrainMasks[mIdx + 1] > 75) {
                      bctx.fillStyle = tPal?.roadDirt ?? '#8F8064';
                      bctx.fillRect(x * sx, y * sy, Math.ceil(sx * 2), Math.ceil(sy * 2));
                    }
                  }
                }
              }
              cachedBg = { key: bgKey, canvas: bgCanvas };
              minimapBgRef.current = cachedBg;
            }
            mctx.drawImage(cachedBg.canvas, 0, 0);

            const ws = sim.landscape.worldSize;
            mctx.lineWidth = 1.5;
            for (const f of sim.factions) {
              mctx.strokeStyle = f.eliminated ? '#555' : f.color;
              mctx.strokeRect(
                (f.town.minX / ws) * mw,
                (f.town.minY / ws) * mh,
                ((f.town.maxX - f.town.minX) / ws) * mw,
                ((f.town.maxY - f.town.minY) / ws) * mh,
              );
            }

            for (const st of sim.structures) {
              if (st.type === 'none' || st.type === 'moat') continue;
              if (st.breached) {
                mctx.fillStyle = '#524338';
              } else if (st.isRepairing) {
                mctx.fillStyle = '#5EE082';
              } else if (st.type === 'rice_paddy') {
                mctx.fillStyle = '#6BD472';
              } else {
                mctx.fillStyle = st.ownerSide ? getFaction(sim, st.ownerSide).color : '#85A6CE';
              }
              mctx.fillRect((st.x / ws) * mw - 1, (st.y / ws) * mh - 1, 2.4, 2.4);
            }

            for (let i = 0; i < sim.soldiers.length; i += 1) {
              const s = sim.soldiers[i];
              if (!s.alive) continue;
              if (!s.isScout && i % 2 !== 0) continue;
              if (!isPlayerTeam(sim, s.side) && sampleFogAt(sim, s.wx, s.wy) < 165) continue;
              mctx.fillStyle = s.isScout ? '#6EE7B7' : getFaction(sim, s.side).color;
              const sz = s.isScout ? 2.4 : 1.8;
              mctx.fillRect((s.wx / ws) * mw, (s.wy / ws) * mh, sz, sz);
            }
            // Dim unscouted areas on minimap
            const fs = sim.fogSize;
            const step = 4;
            mctx.fillStyle = 'rgba(10, 8, 6, 0.68)';
            for (let gy = 0; gy < fs; gy += step) {
              for (let gx = 0; gx < fs; gx += step) {
                if (sim.fogBytes[gy * fs + gx] < 80) {
                  mctx.fillRect((gx / fs) * mw, (gy / fs) * mh, (step / fs) * mw + 0.5, (step / fs) * mh + 0.5);
                }
              }
            }
          }
        }

        hudSyncAcc += dt;
        if (hudSyncAcc >= 0.2) {
          hudSyncAcc = 0;
          const rec = recorderRef.current;
          if (rec) {
            setRecState((prev) =>
              prev.active
                ? { ...prev, snapshots: rec.snapshotCount, duration: rec.durationSec, bytes: rec.approxBytes }
                : prev,
            );
          }
          const countsBySq = new Map<string, number>();
          for (const s of sim.soldiers) {
            if (s.alive) countsBySq.set(s.squadId, (countsBySq.get(s.squadId) ?? 0) + 1);
          }
          const activePlayerSq = sim.squads.filter(
            (sq) => sq.side === playerSide && (countsBySq.get(sq.id) ?? 0) > 0,
          );
          const retreatingSquads = activePlayerSq.filter((sq) => sq.aiMode === 'retreat_recover').length;
          const defendingSquads = activePlayerSq.filter((sq) => sq.aiMode === 'defend_base').length;

          if (sim.winner && !prevWinnerRef.current) {
            prevWinnerRef.current = sim.winner;
            soundFX.playMusic(sim.winner === playerSide ? 'victory' : 'defeat');
          }
          setHudState({
            attackerAlive: sim.attackerAlive,
            defenderAlive: sim.defenderAlive,
            activePlayerSquads: activePlayerSq.length,
            retreatingSquads,
            defendingSquads,
            playerPalaceHp: sim.playerPalaceHp,
            playerPalaceMaxHp: sim.playerPalaceMaxHp,
            enemyPalaceHp: sim.enemyPalaceHp,
            enemyPalaceMaxHp: sim.enemyPalaceMaxHp,
            gold: Math.floor(sim.playerEconomy.gold),
            grain: Math.floor(sim.playerEconomy.grain),
            incomeGold: sim.playerEconomy.incomeGold,
            incomeGoldGross: sim.playerEconomy.incomeGoldGross,
            upkeepGold: sim.playerEconomy.upkeepGold,
            incomeGrain: sim.playerEconomy.incomeGrain,
            civilianPop: Math.floor(sim.playerEconomy.civilianPop),
            militaryPop: sim.playerEconomy.militaryPop,
            totalPop: sim.playerEconomy.totalPop,
            popCap: sim.playerEconomy.popCap,
            popGrowthRate: sim.playerEconomy.popGrowthRate,
            playerMorale: Math.round(sim.playerMorale),
            playerKills: sim.playerKills,
            playerLosses: sim.playerLosses,
            fireBuffRem: Math.max(0, sim.activeBuffs.attackerFireBoostUntil - sim.timeAccumulator),
            speedBuffRem: Math.max(0, sim.activeBuffs.attackerSpeedBoostUntil - sim.timeAccumulator),
            defenseBuffRem: Math.max(0, sim.activeBuffs.attackerDefenseBoostUntil - sim.timeAccumulator),
            hasBarracks: sim.playerEconomy.hasBarracks,
            hasForge: sim.playerEconomy.hasForge,
            autoRepair: sim.autoRepairPlayer,
            damagedSafe: sim.damagedFriendlySafe,
            damagedBlocked: sim.damagedFriendlyBlocked,
            paused: sim.paused,
            speed: sim.speedMultiplier,
            weather: sim.weather,
            timeOfDay: sim.timeOfDay,
            winner: sim.winner,
            logs: [...sim.logs],
            productionQueue: sim.productionQueue
              .filter((q) => q.side === playerSide)
              .map((q) => ({ ...q })),
            factionSnapshots: sim.factions.map((f) => ({
              side: f.side,
              teamId: f.teamId,
              name: f.name,
              tag: f.tag,
              color: f.color,
              palacePct: Math.round((f.palaceHp / Math.max(1, f.palaceMaxHp)) * 100),
              alive: f.aliveCount,
              eliminated: f.eliminated,
              isPlayer: f.isPlayer,
            })),
            cityBuilds: {
              house: getCityBuildCost(sim, playerSide, 'house'),
              rice_paddy: getCityBuildCost(sim, playerSide, 'rice_paddy'),
              market: getCityBuildCost(sim, playerSide, 'market'),
            },
          });
          setBuffCooldowns((prev) => ({
            fire: Math.max(0, prev.fire - 0.2),
            speed: Math.max(0, prev.speed - 0.2),
            defense: Math.max(0, prev.defense - 0.2),
          }));
          if (selectedSquadIdRef.current) {
            const snap = getSquadConditionSnapshot(sim, selectedSquadIdRef.current, lang);
            if (!snap) {
              selectedSquadIdRef.current = null;
              setSelectedSquad(null);
            } else {
              setSelectedSquad(snap);
            }
          }
        }
      }

      animId = requestAnimationFrame(frame);
    };

    animId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(animId);
  }, []);

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    // Ignore emulated mouse events fired after a touch gesture.
    if (Date.now() - lastTouchRef.current < 600) return;
    if (e.button === 0 || e.button === 1 || e.button === 2) {
      dragRef.current = {
        active: true,
        button: e.button,
        startX: e.clientX,
        startY: e.clientY,
        camStartX: camRef.current.x,
        camStartY: camRef.current.y,
        moved: false,
      };
    }
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (buildModeRef.current && simRef.current) {
      const rect = mainCanvasRef.current?.getBoundingClientRect();
      if (rect) {
        const ix = camRef.current.x + (e.clientX - rect.left) / zoomRef.current;
        const iy = camRef.current.y + (e.clientY - rect.top) / zoomRef.current;
        buildHoverWorldRef.current = screenIsoToWorld(simRef.current.landscape, ix, iy);
      }
    }
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (dragRef.current.moved || Math.hypot(dx, dy) > 5) {
      dragRef.current.moved = true;
      camRef.current.x = dragRef.current.camStartX - dx / zoomRef.current;
      camRef.current.y = dragRef.current.camStartY - dy / zoomRef.current;
    }
  };

  const handleCanvasWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.2 : 1 / 1.2;
    applyZoom(zoomRef.current * factor, e.clientX, e.clientY);
  };

  // Convert a client (screen) point to world coordinates on the iso map.
  // Shared by tap, mouse double-click and touch double-tap.
  const clientToWorld = (clientX: number, clientY: number): { wx: number; wy: number } | null => {
    const sim = simRef.current;
    const rect = mainCanvasRef.current?.getBoundingClientRect();
    if (!sim || !rect) return null;
    const ix = camRef.current.x + (clientX - rect.left) / zoomRef.current;
    const iy = camRef.current.y + (clientY - rect.top) / zoomRef.current;
    return screenIsoToWorld(sim.landscape, ix, iy);
  };

  // Shared tap logic (mouse click + single-finger touch tap): rally flag, squad
  // select, quick repair, or deselect. Extracted so touch can reuse it.
  const handleCanvasTap = (clientX: number, clientY: number, keepBuildMode = false) => {
    const sim = simRef.current;
    if (!sim) return;
    const rect = mainCanvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const ix = camRef.current.x + (clientX - rect.left) / zoomRef.current;
    const iy = camRef.current.y + (clientY - rect.top) / zoomRef.current;
    const { wx, wy } = screenIsoToWorld(sim.landscape, ix, iy);

    if (buildModeRef.current) {
      const bType = buildModeRef.current;
      const res = placeCityStructure(sim, playerSide, bType, wx, wy, buildRotationRef.current);
      if (res.ok) {
        setHudState((h) => ({
          ...h,
          gold: Math.floor(sim.playerEconomy.gold),
          grain: Math.floor(sim.playerEconomy.grain),
          cityBuilds: {
            house: getCityBuildCost(sim, playerSide, 'house'),
            rice_paddy: getCityBuildCost(sim, playerSide, 'rice_paddy'),
            market: getCityBuildCost(sim, playerSide, 'market'),
          },
        }));
        if (!keepBuildMode) setBuildMode(null);
      } else {
        const msgMap: Record<string, string> = {
          radius: lang === 'en' ? 'Must build near your town center!' : 'Harus dibangun di dekat pusat kota sendiri!',
          water: lang === 'en' ? 'Cannot build on water or moat!' : 'Tidak bisa dibangun di air atau parit!',
          forest: lang === 'en' ? 'Cannot build inside dense forest!' : 'Tidak bisa dibangun di dalam hutan lebat!',
          overlap: lang === 'en' ? 'Too close to another building!' : 'Terlalu dekat dengan bangunan lain!',
          bounds: lang === 'en' ? 'Too close to map edge!' : 'Terlalu dekat dengan tepi peta!',
          cap: lang === 'en' ? 'Maximum extra buildings reached!' : 'Batas maksimal bangunan tambahan tercapai!',
          funds: lang === 'en' ? 'Not enough Money or Goods!' : 'Uang atau Goods tidak cukup!',
        };
        showNotice(msgMap[res.reason ?? ''] || (lang === 'en' ? 'Invalid location!' : 'Lokasi tidak valid!'));
      }
      return;
    }

    if (placingRallyFlagRef.current) {
      setPlayerRallyPoint(sim, wx, wy);
      setPlacingRallyFlag(false);
      setRecruitRole('rally');
      showNotice(
        lang === 'en'
          ? 'Rally Flag placed! Tap the flag, then press Attack.'
          : 'Bendera Kumpul dipasang! Tap bendera lalu tekan Serang.',
      );
      return;
    }

    // 0. Rally Flag has top capture priority: a tap on/near the flag selects
    // it (revealing the floating Attack button) instead of a squad standing
    // next to it. This is also what made slow second taps fail — the old tap
    // path never checked the flag at all, so a double-tap that missed the
    // 500 ms window always landed on a nearby squad instead.
    const distToFlag = Math.hypot(wx - sim.playerRallyPoint.x, wy - sim.playerRallyPoint.y);
    if (distToFlag <= RALLY_FLAG_TAP_RADIUS) {
      if (selectedSquadIdRef.current) {
        clearSquadSelection(sim);
        selectedSquadIdRef.current = null;
        setSelectedSquad(null);
      }
      selectRallyFlag(true);
      soundFX.playClick();
      return;
    }

    // 1. Check if player clicked on a squad (reveals Squad Condition Inspector)
    const hitSq = selectSquadAtWorld(sim, wx, wy, 20);
    if (hitSq) {
      selectRallyFlag(false);
      selectedSquadIdRef.current = hitSq.id;
      setSelectedSquad(getSquadConditionSnapshot(sim, hitSq.id, lang));
      soundFX.playClick();
      return;
    }

    // 2. Otherwise check quick left-click on a damaged friendly structure to repair
    const repairRes = clickRepairStructure(sim, playerSide, wx, wy);
    if (repairRes.status === 'started') {
      showNotice(lang === 'en' ? 'Repairing structure...' : 'Memperbaiki struktur...');
      soundFX.playClick();
      return;
    } else if (repairRes.status === 'blocked') {
      showNotice(
        lang === 'en'
          ? 'Cannot repair while enemies are nearby!'
          : 'Tidak bisa diperbaiki: masih ada musuh di sekitar!',
      );
      return;
    } else if (repairRes.status === 'cooldown') {
      showNotice(
        lang === 'en'
          ? `Destroyed ruins cooling down (${repairRes.cooldownSec ?? 10}s) before rebuild.`
          : `Bangunan baru hancur — tunggu jeda ${repairRes.cooldownSec ?? 10} dtk sebelum perbaikan.`,
      );
      return;
    } else if (repairRes.status === 'ruined') {
      showNotice(
        lang === 'en'
          ? 'This structure is permanently ruined and can no longer be repaired.'
          : 'Bangunan ini hancur permanen — tidak bisa diperbaiki lagi.',
      );
      return;
    }

    // 3. Clicked empty ground -> deselect squad (and hide the flag button)
    if (selectedSquadIdRef.current) {
      clearSquadSelection(sim);
      selectedSquadIdRef.current = null;
      setSelectedSquad(null);
    }
    selectRallyFlag(false);
  };

  const handleCanvasMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    // Ignore emulated mouse events fired after a touch gesture (touch handlers already ran).
    if (Date.now() - lastTouchRef.current < 600) return;
    const wasActive = dragRef.current.active;
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    if (!wasActive || wasMoved || e.button !== 0) return;
    handleCanvasTap(e.clientX, e.clientY, e.shiftKey);
  };

  // --- Touch controls (mobile): 1 finger drag = pan map, tap = command, 2 fingers = pinch zoom ---
  const handleCanvasTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    lastTouchRef.current = Date.now();
    const touches = e.touches;
    if (touches.length === 2) {
      lastTapRef.current = null; // pinch is not a tap — never chain into a double-tap
      const a = touches[0];
      const b = touches[1];
      pinchRef.current = {
        startDist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
        startZoom: zoomRef.current,
        lastMidX: (a.clientX + b.clientX) / 2,
        lastMidY: (a.clientY + b.clientY) / 2,
      };
      dragRef.current.active = false;
    } else if (touches.length === 1) {
      pinchRef.current = null;
      dragRef.current = {
        active: true,
        button: 0,
        startX: touches[0].clientX,
        startY: touches[0].clientY,
        camStartX: camRef.current.x,
        camStartY: camRef.current.y,
        moved: false,
      };
    }
  };

  const handleCanvasTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    lastTouchRef.current = Date.now();
    const touches = e.touches;
    if (touches.length === 2 && pinchRef.current) {
      const a = touches[0];
      const b = touches[1];
      const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      const midX = (a.clientX + b.clientX) / 2;
      const midY = (a.clientY + b.clientY) / 2;
      if (pinchRef.current.startDist > 0) {
        applyZoom(pinchRef.current.startZoom * (dist / pinchRef.current.startDist), midX, midY);
      }
      camRef.current.x -= (midX - pinchRef.current.lastMidX) / zoomRef.current;
      camRef.current.y -= (midY - pinchRef.current.lastMidY) / zoomRef.current;
      pinchRef.current.lastMidX = midX;
      pinchRef.current.lastMidY = midY;
      return;
    }
    if (touches.length === 1 && dragRef.current.active) {
      const dx = touches[0].clientX - dragRef.current.startX;
      const dy = touches[0].clientY - dragRef.current.startY;
      if (dragRef.current.moved || Math.hypot(dx, dy) > 6) {
        dragRef.current.moved = true;
        lastTapRef.current = null; // drag is not a tap
        camRef.current.x = dragRef.current.camStartX - dx / zoomRef.current;
        camRef.current.y = dragRef.current.camStartY - dy / zoomRef.current;
      }
    }
  };

  const handleCanvasTouchEnd = (e: React.TouchEvent<HTMLCanvasElement>) => {
    lastTouchRef.current = Date.now();
    if (pinchRef.current) {
      pinchRef.current = null;
      lastTapRef.current = null;
      dragRef.current.active = false;
      return;
    }
    const wasActive = dragRef.current.active;
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    if (!wasActive || wasMoved || e.touches.length > 0) {
      if (wasMoved) lastTapRef.current = null;
      return;
    }
    const t = e.changedTouches[0];
    if (!t) return;
    // Explicit double-tap: second tap within ~350 ms and close to the first
    // one acts as a double-click (rally flag -> launch, own squad -> attack).
    // The single tap fires immediately (select/deselect only — taps never
    // issue move/attack orders), so the first tap of a double-tap only
    // selects; the second tap runs the double-click action instead of
    // repeating the single-tap action.
    const now = Date.now();
    const prev = lastTapRef.current;
    if (
      prev &&
      now - prev.time <= DOUBLE_TAP_WINDOW_MS &&
      Math.hypot(t.clientX - prev.x, t.clientY - prev.y) <= DOUBLE_TAP_MAX_DIST_PX
    ) {
      lastTapRef.current = null;
      handleCanvasDoubleClickAt(t.clientX, t.clientY);
      return;
    }
    const wasPlacingFlag = placingRallyFlagRef.current;
    handleCanvasTap(t.clientX, t.clientY);
    // A tap that just placed a rally flag must not start a double-tap chain
    // (its second tap would otherwise instantly launch the flag).
    lastTapRef.current = wasPlacingFlag
      ? null
      : { time: now, x: t.clientX, y: t.clientY };
  };

  // Double-click / double-tap action at a client point: rally flag -> launch
  // ready squads, own squad -> attack mode. Shared by mouse double-click
  // and the explicit touch double-tap in handleCanvasTouchEnd.
  const handleCanvasDoubleClickAt = (clientX: number, clientY: number) => {
    const sim = simRef.current;
    if (!sim) return;
    const world = clientToWorld(clientX, clientY);
    if (!world) return;
    const { wx, wy } = world;

    // Check if player double-clicked on the Rally Flag -> launch ready squads near flag (OTW squads keep gathering)
    const distToFlag = Math.hypot(wx - sim.playerRallyPoint.x, wy - sim.playerRallyPoint.y);
    if (distToFlag <= RALLY_FLAG_TAP_RADIUS) {
      const launched = launchRallyWave(sim);
      if (launched > 0) {
        showNotice(
          lang === 'en'
            ? `${launched} ready squads launched from Rally Flag! (OTW troops keep gathering)`
            : `${launched} skuadron siap di Bendera Kumpul maju menyerang! (Pasukan OTW tetap berkumpul)`,
        );
      } else {
        showNotice(
          lang === 'en'
            ? 'No squads are ready at the Rally Flag yet.'
            : 'Belum ada pasukan yang siap di posisi Bendera Kumpul.',
        );
      }
      if (launched > 0) selectRallyFlag(false);
      return;
    }

    const hitSq = selectSquadAtWorld(sim, wx, wy, 22);
    if (!hitSq) return;

    selectedSquadIdRef.current = hitSq.id;
    if (hitSq.side === 'attacker') {
      const res = promoteSquadToAttack(sim, hitSq.id);
      if (res.changed) {
        showNotice(
          lang === 'en'
            ? `${res.squadName} switched from Defend to Attack!`
            : `${res.squadName} diubah ke mode Menyerang!`,
        );
      } else if (res.ok) {
        showNotice(
          lang === 'en'
            ? `${res.squadName} is already attacking!`
            : `${res.squadName} sudah dalam mode Menyerang!`,
        );
      }
    }
    setSelectedSquad(getSquadConditionSnapshot(sim, hitSq.id, lang));
  };

  // Single-tap attack at the Rally Flag: the floating Attack button
  // (shown when the flag is tapped) launches ready squads — no
  // double-click needed. Double-click on the flag still works as before.
  const handleFlagAttackClick = () => {
    const sim = simRef.current;
    if (!sim) return;
    const launched = launchRallyWave(sim);
    if (launched > 0) {
      showNotice(
        lang === 'en'
          ? `${launched} ready squads launched from Rally Flag! (OTW troops keep gathering)`
          : `${launched} skuadron siap di Bendera Kumpul maju menyerang! (Pasukan OTW tetap berkumpul)`,
      );
      selectRallyFlag(false);
    } else {
      showNotice(
        lang === 'en'
          ? 'No squads are ready at the Rally Flag yet.'
          : 'Belum ada pasukan yang siap di posisi Bendera Kumpul.',
      );
    }
    soundFX.playClick();
  };

  const handleCanvasDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    // Ignore emulated mouse events fired after a touch gesture (touch
    // handlers already ran — without this, a touch double-tap could fire
    // the action a second time via the emulated dblclick).
    if (Date.now() - lastTouchRef.current < 600) return;
    handleCanvasDoubleClickAt(e.clientX, e.clientY);
  };

  const handleCanvasContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    if (buildModeRef.current) {
      setBuildMode(null);
      return;
    }
    if (placingRallyFlagRef.current) {
      setPlacingRallyFlag(false);
    }
  };

  // "Menu" asks first: pause the battle while the dialog is open, restore the
  // previous pause state on Cancel, and only leave on confirm.
  const openExitConfirm = () => {
    exitConfirmPrevPausedRef.current = simRef.current?.paused ?? false;
    if (simRef.current) simRef.current.paused = true;
    setHudState((h) => ({ ...h, paused: true }));
    setShowExitConfirm(true);
    soundFX.playClick();
  };
  const closeExitConfirm = () => {
    setShowExitConfirm(false);
    if (simRef.current) simRef.current.paused = exitConfirmPrevPausedRef.current;
    setHudState((h) => ({ ...h, paused: exitConfirmPrevPausedRef.current }));
  };
  const confirmExitBattle = () => {
    setShowExitConfirm(false);
    onExitBattle(hudState.winner);
  };

  const openRestartConfirm = () => {
    restartConfirmPrevPausedRef.current = simRef.current?.paused ?? false;
    if (simRef.current) simRef.current.paused = true;
    setHudState((h) => ({ ...h, paused: true }));
    setShowRestartConfirm(true);
    soundFX.playClick();
  };
  const closeRestartConfirm = () => {
    setShowRestartConfirm(false);
    if (simRef.current) simRef.current.paused = restartConfirmPrevPausedRef.current;
    setHudState((h) => ({ ...h, paused: restartConfirmPrevPausedRef.current }));
  };
  const confirmRestartBattle = () => {
    setShowRestartConfirm(false);
    initBattle();
  };

  const handleRecruit = (unitType: UnitTypeId) => {
    const sim = simRef.current;
    if (!sim) return;
    const res = recruitSkirmishSquad(sim, playerSide, unitType, recruitRole);
    if (!res.ok && res.reason) {
      showNotice(res.reason);
    }
  };

  const handleTriggerBuff = (kind: BuffKind) => {
    const sim = simRef.current;
    if (!sim || buffCooldowns[kind] > 0) return;
    const spec = TACTICAL_BUFFS.find((b) => b.id === kind);
    if (!spec) return;
    activateTacticalBuff(sim, kind);
    setBuffCooldowns((prev) => ({
      ...prev,
      [kind]: spec.cooldownSec,
    }));
  };

  const envMods = getWeatherModifiers(hudState.weather, hudState.timeOfDay);
  const leadOfficer = officers[0];
  const playerPalacePct = Math.round(
    (hudState.playerPalaceHp / Math.max(1, hudState.playerPalaceMaxHp)) * 100,
  );
  // Top bar shows the player's own faction only; enemy factions stay in the
  // simulation (and visible on the map) but are hidden from the header.
  const visibleFactionSnapshots = (() => {
    const own = hudState.factionSnapshots.filter((fs) => fs.isPlayer);
    return own.length > 0 ? own : hudState.factionSnapshots.slice(0, 1);
  })();
  const moraleInfo = getMoraleStateLabel(hudState.playerMorale, lang);
  const isCustomVoxelTheme = Boolean(voxelThemeId && voxelThemeId !== 'default' && voxelThemeId !== 'three_kingdoms');
  const hasExplicitThemeActor = Boolean(
    leadOfficer?.id.startsWith('theme_actor_') &&
      !['theme_vanguard', 'theme_bastion', 'theme_legion'].includes(leadOfficer.factionId),
  );
  const displayPlayerTag = hasExplicitThemeActor
    ? playerHanzi || themeTextConfig.playerFactionTag?.trim() || 'P1'
    : themeTextConfig.playerFactionTag?.trim() || (isCustomVoxelTheme ? playerHanzi || 'P1' : playerHanzi);
  const displayCommanderName = hasExplicitThemeActor
    ? leadOfficer?.name || themeTextConfig.commanderName?.trim() || (lang === 'en' ? 'Field Commander' : 'Komandan Medan')
    : themeTextConfig.commanderName?.trim() ||
      leadOfficer?.name ||
      (lang === 'en' ? 'Field Commander' : 'Komandan Medan');
  const leadTitle = lang === 'en' ? leadOfficer?.title.en : leadOfficer?.title.id;
  const displayCommanderSubtitle = hasExplicitThemeActor
    ? leadTitle || themeTextConfig.commanderSubtitle?.trim() || (lang === 'en' ? 'Tactical Buffs' : 'Buff Taktis')
    : themeTextConfig.commanderSubtitle?.trim() ||
      (leadOfficer?.id.startsWith('theme_actor_') ? leadTitle : undefined) ||
      (lang === 'en' ? 'Tactical Buffs' : 'Buff Taktis');
  const recruitCatalog = getRecruitCatalog(battleTheme, lang, themeTextConfig);

  return (
    <div className="relative w-full h-full overflow-hidden overscroll-none select-none bg-[#18130E]">
      {/* WebGL 2.5D Isometric Voxel Battlefield (100%–400% Native Voxel Zoom) */}
      <canvas
        ref={mainCanvasRef}
        onMouseDown={handleCanvasMouseDown}
        onMouseMove={handleCanvasMouseMove}
        onMouseUp={handleCanvasMouseUp}
        onDoubleClick={handleCanvasDoubleClick}
        onWheel={handleCanvasWheel}
        onContextMenu={handleCanvasContextMenu}
        style={{ imageRendering: bilinearFilter ? 'auto' : 'pixelated', touchAction: 'none' }}
        onTouchStart={handleCanvasTouchStart}
        onTouchMove={handleCanvasTouchMove}
        onTouchEnd={handleCanvasTouchEnd}
        onTouchCancel={handleCanvasTouchEnd}
        className={`w-full h-full block cursor-grab active:cursor-grabbing ${bilinearFilter ? '' : 'pixel-canvas'}`}
      />

      {/* Floating Rally Flag attack button: appears when the flag is tapped
          (single tap); its position over the flag is updated every frame by
          the rAF loop above. */}
      {rallyFlagSelected && (
        <button
          ref={flagAttackBtnRef}
          onClick={handleFlagAttackClick}
          className="absolute z-30 flex items-center gap-1.5 px-3 py-2 rounded-sm bg-[#8A2A1D] text-[#FFF3C4] border-2 border-[#FBBF24] shadow-2xl text-sm font-bold"
          style={{ left: 0, top: 0, transform: 'translate(-50%, -130%)', touchAction: 'manipulation' }}
          aria-label={lang === 'en' ? 'Attack from Rally Flag' : 'Serang dari Bendera Kumpul'}
        >
          <Swords className="w-4 h-4" />
          <span>{lang === 'en' ? 'Attack' : 'Serang'}</span>
        </button>
      )}

      {/* Settings Tab / Panel (Internal Resolution, Bilinear Filter, Projectile Blend) */}
      {showSettingsModal && (
        <div className="absolute top-[52px] right-2 z-40 w-72 max-sm:w-[calc(100vw-16px)] max-sm:max-h-[calc(100dvh-64px)] max-sm:overflow-y-auto imperial-panel p-3.5 rounded-sm shadow-2xl space-y-3">
          <div className="flex items-center justify-between border-b border-[#594126] pb-2">
            <div className="flex items-center gap-1.5 font-display text-xs font-bold text-[#F5DFAD]">
              <Settings className="w-3.5 h-3.5 text-[#D4A13E]" />
              <span>{lang === 'id' ? 'Pengaturan Grafis & Efek' : 'Graphics & Effects Settings'}</span>
            </div>
            <button
              onClick={() => setShowSettingsModal(false)}
              className="imperial-btn px-2 py-0.5 text-[10px] rounded-sm"
            >
              ✕
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-[#D6C5AA]">
              {lang === 'id' ? 'Resolusi Internal' : 'Internal Resolution'}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {([
                [1, '1× (Native)'],
                [0.5, '0.5× (Bilinear)'],
              ] as const).map(([val, label]) => (
                <button
                  key={val}
                  onClick={() => {
                    setResScale(val);
                    soundFX.playClick();
                  }}
                  className={`px-2 py-1.5 text-[11px] rounded-sm font-mono-num ${
                    resScale === val ? 'imperial-btn-primary' : 'imperial-btn'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-[#D6C5AA]">
              {lang === 'id' ? 'Filter Render (Texture)' : 'Texture Filtering'}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={() => {
                  setBilinearFilter(false);
                  rendererRef.current?.setBilinearFiltering(false);
                  soundFX.playClick();
                }}
                className={`px-2 py-1.5 text-[11px] rounded-sm ${
                  !bilinearFilter ? 'imperial-btn-primary' : 'imperial-btn'
                }`}
              >
                {lang === 'id' ? 'Pixel (Nearest)' : 'Crisp (Nearest)'}
              </button>
              <button
                onClick={() => {
                  setBilinearFilter(true);
                  rendererRef.current?.setBilinearFiltering(true);
                  soundFX.playClick();
                }}
                className={`px-2 py-1.5 text-[11px] rounded-sm ${
                  bilinearFilter ? 'imperial-btn-primary' : 'imperial-btn'
                }`}
              >
                Bilinear
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-[#D6C5AA]">
              {lang === 'id' ? 'Terrain Fake Voxel (Teras 3D)' : 'Fake Voxel Terrain (Terraces)'}
            </span>
            <button
              onClick={() => {
                setVoxelTerrain((v) => !v);
                soundFX.playClick();
              }}
              className={`px-2 py-0.5 text-[10px] rounded-sm ${
                voxelTerrain ? 'imperial-btn-primary' : 'imperial-btn'
              }`}
            >
              {voxelTerrain ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-[#D6C5AA]">
              {lang === 'id' ? 'Detail Noise Tanah' : 'Terrain Noise Detail'}
            </span>
            <button
              onClick={() => {
                setTerrainDetail((v) => !v);
                soundFX.playClick();
              }}
              className={`px-2 py-0.5 text-[10px] rounded-sm ${
                terrainDetail ? 'imperial-btn-primary' : 'imperial-btn'
              }`}
            >
              {terrainDetail ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="space-y-1.5 border-t border-[#4B3923] pt-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-[#D6C5AA]">
                {lang === 'id' ? 'Baked Z-Buffer (Overlap 3D)' : 'Baked Z-Buffer (3D Overlap)'}
              </span>
              <button
                onClick={() => {
                  setZEffects((prev) => ({ ...prev, enabled: !prev.enabled }));
                  soundFX.playClick();
                }}
                className={`px-2 py-0.5 text-[10px] rounded-sm ${
                  zEffects.enabled ? 'imperial-btn-primary' : 'imperial-btn'
                }`}
              >
                {zEffects.enabled ? 'ON' : 'OFF'}
              </button>
            </div>
            <div className={`space-y-1 ${zEffects.enabled ? '' : 'opacity-45 pointer-events-none'}`}>
              {(
                [
                  ['xraySilhouette', lang === 'id' ? '1. Siluet X-Ray Pasukan' : '1. Unit X-Ray Silhouette'],
                  ['softParticles', lang === 'id' ? '2. Soft Particles (Asap/Api)' : '2. Soft Particles'],
                  ['dynamicGlow', lang === 'id' ? '3. Glow Dinamis (Laser/Api)' : '3. Dynamic Impact Glow'],
                  ['ssao', lang === 'id' ? '4. SSAO (Bayangan Kontak)' : '4. Screen-Space AO'],
                  ['depthHaze', lang === 'id' ? '5. Kabut Kedalaman (Haze)' : '5. Atmospheric Depth Haze'],
                  ['depthOfField', lang === 'id' ? '6. Depth of Field (Diorama)' : '6. Tilt-Shift DoF'],
                  ['ssr', lang === 'id' ? '7. Refleksi Air Sungai (SSR)' : '7. Water Reflections (SSR)'],
                  ['debugZBuffer', lang === 'id' ? 'Debug: Lihat Z-Buffer' : 'Debug: View Z-Buffer'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => {
                    setZEffects((prev) => ({ ...prev, [key]: !prev[key] }));
                    soundFX.playClick();
                  }}
                  className="w-full flex items-center justify-between px-2 py-1 text-[10px] rounded-sm bg-[#241B12] hover:bg-[#312519] border border-[#4B3923] text-[#E9DEC7]"
                >
                  <span>{label}</span>
                  <span className={zEffects[key] ? 'text-emerald-400 font-bold' : 'text-[#8C7B65]'}>
                    {zEffects[key] ? 'ON' : 'OFF'}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Audio: music + sound effects (moved here from the toolbar) */}
          <div className="space-y-1.5 border-t border-[#4B3923] pt-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-[#D6C5AA]">
                {lang === 'id' ? 'Musik' : 'Music'}
              </span>
              <button
                onClick={() => {
                  soundFX.musicMuted = !soundFX.musicMuted;
                  setMusicMuted(soundFX.musicMuted);
                  soundFX.playClick();
                }}
                className={`px-2 py-0.5 text-[10px] rounded-sm ${
                  !musicMuted ? 'imperial-btn-primary' : 'imperial-btn'
                }`}
              >
                {musicMuted ? 'OFF' : 'ON'}
              </button>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-[#D6C5AA]">
                {lang === 'id' ? 'Efek Suara (SFX)' : 'Sound Effects (SFX)'}
              </span>
              <button
                onClick={() => {
                  soundFX.muted = !soundFX.muted;
                  setMuted(soundFX.muted);
                  soundFX.playClick();
                }}
                className={`px-2 py-0.5 text-[10px] rounded-sm ${
                  !muted ? 'imperial-btn-primary' : 'imperial-btn'
                }`}
              >
                {muted ? 'OFF' : 'ON'}
              </button>
            </div>
          </div>

          <div className="space-y-1.5 border-t border-[#4B3923] pt-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold text-[#D6C5AA]">
                {lang === 'id' ? 'Grafik FPS / Performa' : 'FPS & Performance'}
              </span>
              <span
                className={`font-mono-num font-bold ${
                  perfStats.fps >= 50
                    ? 'text-emerald-400'
                    : perfStats.fps >= 30
                      ? 'text-amber-300'
                      : 'text-rose-400'
                }`}
              >
                {perfStats.fps} FPS
              </span>
            </div>
            <div className="imperial-inset rounded-sm p-1.5 bg-[#120D08]">
              <svg viewBox="0 0 240 44" className="w-full h-11 block overflow-visible">
                <line x1="0" y1="22" x2="240" y2="22" stroke="#3B2B1A" strokeDasharray="3 3" strokeWidth="1" />
                {perfStats.history.length > 1 && (
                  <polyline
                    fill="none"
                    stroke={perfStats.fps >= 50 ? '#34D399' : perfStats.fps >= 30 ? '#FBBF24' : '#FB7185'}
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                    points={perfStats.history
                      .map((f, idx) => {
                        const x = (idx / Math.max(1, perfStats.history.length - 1)) * 240;
                        const y = 42 - Math.min(1, Math.max(0, f / 65)) * 38;
                        return `${x.toFixed(1)},${y.toFixed(1)}`;
                      })
                      .join(' ')}
                  />
                )}
              </svg>
              <div className="flex justify-between text-[9px] font-mono-num text-[#B6A489] mt-1">
                <span>CPU+GPU: {perfStats.frameMs}ms</span>
                <span>Sim: {perfStats.simMs}ms</span>
                <span>Ren: {perfStats.renderMs}ms</span>
                <span>Spr: {perfStats.sprites}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Unified Voxel Pack Loading Barrier — zero mid-game asset swapping */}
      {!atlasReady && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#18130E]">
          {atlasError ? (
            <div className="imperial-panel px-7 py-5 rounded-sm text-center space-y-3 max-w-md border border-[#E6BA64]">
              <h2 className="font-display text-base font-bold text-[#F5C56B]">
                {lang === 'en' ? 'Theme Atlas Not Ready' : 'Atlas Tema Belum Dibake'}
              </h2>
              <p className="text-xs text-[#D6C5AA] leading-relaxed">{atlasError}</p>
              <button
                type="button"
                onClick={() => onExitBattle(null)}
                className="imperial-btn-primary px-4 py-1.5 text-xs rounded-sm font-bold"
              >
                {lang === 'en' ? 'Back to Menu' : 'Kembali ke Menu'}
              </button>
            </div>
          ) : (
            <div className="imperial-panel px-7 py-5 rounded-sm text-center space-y-2 max-w-sm border border-[#D4A13E]">
              <div className="w-8 h-8 mx-auto rounded-full border-2 border-[#E6BA64] border-t-transparent animate-spin" />
              <h2 className="font-display text-base font-bold text-[#F5DFAD]">
                {lang === 'en' ? 'Preparing Voxel Battlefield…' : 'Menyiapkan 1 Paket Aset Voxel…'}
              </h2>
              <p className="text-xs text-[#B6A489]">
                {lang === 'en'
                  ? 'Loading the complete 4096×4096 voxel atlas (100%–400% native zoom ready).'
                  : 'Memuat 1 atlas voxel utuh 4096×4096 sebelum pertempuran dimulai.'}
              </p>
              <div className="space-y-1">
                <div className="h-1.5 w-48 mx-auto rounded-full bg-[#3c2f1e] overflow-hidden">
                  <div
                    className="h-full bg-[#E6BA64] transition-[width] duration-150 ease-out"
                    style={{ width: `${Math.round(atlasProgress * 100)}%` }}
                  />
                </div>
                <div className="text-[10px] font-mono-num tabular-nums text-[#D8C08A]">
                  {Math.round(atlasProgress * 100)}% ·{' '}
                  {atlasLoadLabel || (lang === 'en' ? 'loading prebaked atlas' : 'memuat atlas server')}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Stale Atlas Non-Blocking Warning */}
      {atlasWarning && atlasReady && (
        <div className="fixed top-[56px] right-3 z-30 flex items-center gap-2 px-3 py-1.5 rounded-sm border border-[#966824] bg-[#26190B]/95 text-[11px] text-[#F5D08A] max-w-md shadow">
          <span className="flex-1">{atlasWarning}</span>
          <button
            type="button"
            onClick={() => setAtlasWarning('')}
            className="text-[#E6BA64] hover:text-white font-bold px-1"
            aria-label="Tutup peringatan"
          >
            ✕
          </button>
        </div>
      )}

      {/* Action Notice Banner */}
      {actionNotice && (
        <div className="fixed top-[56px] left-1/2 -translate-x-1/2 z-30 imperial-panel px-3.5 py-1.5 rounded-sm text-xs text-[#F5DFAD] border-[#D4A13E] max-sm:max-w-[92vw] max-sm:text-center">
          {actionNotice}
        </div>
      )}

      {/* Exit Confirmation Dialog (battle is paused while it is open) */}
      {showExitConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={closeExitConfirm}
        >
          <div
            className="imperial-panel rounded-sm p-4 w-full max-w-xs space-y-3"
            role="alertdialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-sm font-bold text-[#F5DFAD]">
              {lang === 'en' ? 'Leave the battle?' : 'Keluar dari game?'}
            </h3>
            <p className="text-xs text-[#C7B497]">
              {lang === 'en'
                ? 'Your progress in this battle will be lost.'
                : 'Progres battle ini akan hilang.'}
            </p>
            <div className="flex gap-2">
              <button
                onClick={confirmExitBattle}
                className="flex-1 imperial-btn-primary px-3 py-2 text-xs font-bold rounded-sm"
              >
                {lang === 'en' ? 'Yes, Leave' : 'Ya, Keluar'}
              </button>
              <button
                onClick={closeExitConfirm}
                className="flex-1 imperial-btn px-3 py-2 text-xs font-bold rounded-sm"
              >
                {lang === 'en' ? 'Cancel' : 'Batal'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Restart Confirmation Dialog (battle is paused while it is open) */}
      {showRestartConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={closeRestartConfirm}
        >
          <div
            className="imperial-panel rounded-sm p-4 w-full max-w-xs space-y-3"
            role="alertdialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-sm font-bold text-[#F5DFAD]">
              {lang === 'en' ? 'Restart the battle?' : 'Mulai ulang battle?'}
            </h3>
            <p className="text-xs text-[#C7B497]">
              {lang === 'en'
                ? 'Your progress in this battle will be lost.'
                : 'Progres battle ini akan hilang.'}
            </p>
            <div className="flex gap-2">
              <button
                onClick={confirmRestartBattle}
                className="flex-1 imperial-btn-primary px-3 py-2 text-xs font-bold rounded-sm"
              >
                {lang === 'en' ? 'Yes, Restart' : 'Ya, Mulai Ulang'}
              </button>
              <button
                onClick={closeRestartConfirm}
                className="flex-1 imperial-btn px-3 py-2 text-xs font-bold rounded-sm"
              >
                {lang === 'en' ? 'Cancel' : 'Batal'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top Strategic Macro Bar — own fortress status + own economy only.
          Enemy status is intentionally not shown here (see it on the map). */}
      <header className="absolute top-0 left-0 right-0 z-20 flex flex-col items-stretch imperial-panel border-x-0 border-t-0">
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 max-sm:gap-1.5 max-sm:px-2">
        {/* Left: Own Fortress HP + Population + Civilian Economy + Army Morale
            ("Menu" lives in the second-row toolbar, next to Restart.) */}
        <div className="flex items-center gap-2.5 min-w-0 max-sm:gap-1.5 max-sm:shrink-0">

          {/* Own Fortress Palace HP & Troops (supports 2..4 factions — but only
              the player's own faction is shown; enemies stay visible on the map). */}
          {hudState.factionSnapshots.length > 2 ? (
            <div className="flex items-center gap-1 shrink-0">
              {visibleFactionSnapshots.map((fs) => (
                <div
                  key={fs.side}
                  className={`flex items-center gap-1 px-1.5 py-0.5 rounded-sm border ${
                    fs.eliminated ? 'opacity-40 grayscale' : ''
                  }`}
                  style={{
                    borderColor: fs.color,
                    backgroundColor: fs.isPlayer ? '#3D1E17' : fs.teamId === 0 ? '#183322' : '#16253A',
                  }}
                  title={`${fs.name} (${fs.teamId === 0 ? 'Tim Anda' : `Tim ${fs.teamId}`})`}
                >
                  <span className="font-display text-[11px] font-bold text-[#F5DFAD]">{fs.tag}</span>
                  <div className="w-10">
                    <div className="flex justify-between text-[9px] font-mono-num text-[#F3E2C1] leading-none">
                      <span>{fs.alive}</span>
                      <span>{fs.palacePct}%</span>
                    </div>
                    <div className="w-full h-1 bg-[#140E0A] mt-0.5">
                      <div className="h-full transition-all" style={{ width: `${fs.palacePct}%`, backgroundColor: fs.color }} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex items-center gap-1.5 shrink-0">
              <div className="flex items-center gap-1.5 px-2 py-0.5 bg-[#4F1A15] border border-[#C94B3E] rounded-sm">
                <span className="font-display text-xs font-bold text-[#F5DFAD]">{displayPlayerTag}</span>
                <div className="w-14">
                  <div className="flex justify-between text-[10px] font-mono-num tabular-nums text-[#F3E2C1] leading-none">
                    <span>{hudState.attackerAlive}</span>
                    <span>{playerPalacePct}%</span>
                  </div>
                  <div className="w-full h-1.5 bg-[#230E0B] mt-0.5">
                    <div
                      className="h-full bg-[#E05242] transition-all"
                      style={{ width: `${playerPalacePct}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Compact economy strip (small screens only): gold / grain / civ / morale in one row.
              Desktop keeps the wider readouts below (md/lg/xl breakpoints). */}
          <div className="hidden max-lg:flex items-center gap-1.5 pl-2 border-l border-[#4F3B24] text-[11px] font-mono-num tabular-nums shrink-0">
            <span className="text-[#F0C665] font-bold" title={lang === 'en' ? 'Money' : 'Uang'}>
              {hudState.gold}$
            </span>
            <span
              className="text-[10px] text-[#B6A489]"
              title={
                hudState.upkeepGold > 0
                  ? lang === 'en'
                    ? `Net income after soldier upkeep ${hudState.upkeepGold}/s (gross +${hudState.incomeGoldGross}/s)`
                    : `Income bersih setelah gaji ${hudState.upkeepGold}/s (kotor +${hudState.incomeGoldGross}/s)`
                  : lang === 'en'
                    ? 'Net gold income per second'
                    : 'Income emas bersih per detik'
              }
            >
              {hudState.incomeGold >= 0 ? `+${hudState.incomeGold}` : `${hudState.incomeGold}`}/s
              {hudState.upkeepGold > 0 && (
                <span className="text-[#E88A7A]">{` \u00b7 -${hudState.upkeepGold}`}</span>
              )}
            </span>
            <span className="text-[#99D17B] font-bold" title={lang === 'en' ? 'Goods' : 'Barang'}>
              {hudState.grain}Gd
            </span>
            <span className="text-[#F5DFAD] md:hidden">
              {hudState.civilianPop} {lang === 'en' ? 'civ' : 'sipil'}
            </span>
            <span className={`${moraleInfo.color} md:hidden`}>
              {lang === 'en' ? 'Morale' : 'Moral'} {hudState.playerMorale}
            </span>
          </div>

          {/* Population Readout (Civilians · Military / Cap + Growth) */}
          <div
            className="hidden md:flex items-center gap-1.5 pl-2.5 border-l border-[#4F3B24] text-xs font-mono-num tabular-nums shrink-0"
            title={
              lang === 'en'
                ? 'Civilians (generate Gold & Supply) · Soldiers / Population Cap (from Citadel & Quarters, grows from Resource Fields & Supply Depots)'
                : 'Warga Sipil (penghasil Emas & Pangan) · Tentara / Kapasitas Penduduk (dari Markas & Permukiman, tumbuh dari Lahan & Gudang)'
            }
          >
            <Users className="w-3.5 h-3.5 text-[#E8C57B]" />
            <span className="text-[#F5DFAD] font-bold">{hudState.civilianPop}</span>
            <span className="text-[10px] text-[#B6A489]">
              {lang === 'en' ? 'civ' : 'sipil'}
            </span>
            <span className="text-[#6E5634]">·</span>
            <span className="text-[#D6C5AA]">
              {hudState.totalPop}/{hudState.popCap}
            </span>
            {hudState.popGrowthRate > 0 && (
              <span className="text-[10px] text-[#7EE092]">+{hudState.popGrowthRate}/s</span>
            )}
          </div>

          {/* Civilian-Driven Money & Goods Economy */}
          <div className="hidden lg:flex items-center gap-2.5 pl-2.5 border-l border-[#4F3B24] text-xs font-mono-num tabular-nums shrink-0">
            <div
              className="flex items-center gap-1 text-[#F0C665]"
              title={(() => {
                const mName = themeTextConfig.moneyLabel?.trim() || themeTextConfig.goldLabel?.trim() || (lang === 'en' ? 'Money' : 'Uang');
                return lang === 'en'
                  ? `${mName} (scales with non-soldier civilians & intact Trade Posts)`
                  : `${mName} (bergantung pada warga sipil & Pos Perdagangan)`;
              })()}
            >
              <Coins className="w-3.5 h-3.5" />
              <span className="font-bold">{hudState.gold}</span>
              <span className="text-[10px] text-[#B6A489]">
                {hudState.incomeGold >= 0 ? `+${hudState.incomeGold}` : `${hudState.incomeGold}`}/s
              </span>
              {hudState.upkeepGold > 0 && (
                <span
                  className="text-[10px] text-[#E88A7A]"
                  title={
                    lang === 'en'
                      ? `Soldier upkeep ${hudState.upkeepGold}/s (gross income +${hudState.incomeGoldGross}/s)`
                      : `Gaji pasukan ${hudState.upkeepGold}/s (income kotor +${hudState.incomeGoldGross}/s)`
                  }
                >
                  {lang === 'en' ? `-${hudState.upkeepGold} upkeep` : `-${hudState.upkeepGold} gaji`}
                </span>
              )}
            </div>
            <div
              className="flex items-center gap-1 text-[#99D17B]"
              title={(() => {
                const gName = themeTextConfig.goodsLabel?.trim() || themeTextConfig.grainLabel?.trim() || 'Goods';
                return lang === 'en'
                  ? `${gName} (produced by Resource Fields, Goods Depots & civilians)`
                  : `${gName} (dihasilkan oleh Penghasil Goods, Gudang Logistik & warga sipil)`;
              })()}
            >
              <Package className="w-3.5 h-3.5" />
              <span className="font-bold">{hudState.grain}</span>
              <span className="text-[10px] text-[#B6A489]">+{hudState.incomeGrain}/s</span>
            </div>
          </div>

          {/* Army Morale Meter (Kills vs Losses + Explicit Text State) */}
          <div
            className="hidden xl:flex items-center gap-2 pl-2.5 border-l border-[#4F3B24] shrink-0"
            title={
              lang === 'en'
                ? `Army Morale (${hudState.playerMorale}/100) from enemy kills (${hudState.playerKills}) vs own losses (${hudState.playerLosses}) — modifies attack, defense & retreat threshold`
                : `Moral Pasukan (${hudState.playerMorale}/100) dari musuh gugur (${hudState.playerKills}) vs pasukan gugur (${hudState.playerLosses}) — memengaruhi serangan, pertahanan & kecenderungan mundur`
            }
          >
            <div className="w-24">
              <div className="flex items-center justify-between text-[10px] leading-none font-mono-num tabular-nums">
                <span className={`font-semibold ${moraleInfo.color}`}>
                  {lang === 'en' ? 'Morale' : 'Moral'} {moraleInfo.text}
                </span>
                <span className="text-[#F3E2C1]">{hudState.playerMorale}</span>
              </div>
              <div className="w-full h-1.5 bg-[#1E1610] border border-[#4A3620] mt-0.5">
                <div
                  className={`h-full transition-all duration-300 ${moraleInfo.bar}`}
                  style={{ width: `${hudState.playerMorale}%` }}
                />
              </div>
            </div>
            <div className="text-[10px] font-mono-num tabular-nums text-[#B6A489] leading-tight">
              <span className="text-[#7EE092]">{hudState.playerKills}</span>
              <span className="mx-0.5 text-[#6E5634]">/</span>
              <span className="text-[#F28268]">{hudState.playerLosses}</span>
            </div>
          </div>
        </div>

        {/* Right: Camera Jumps, Weather/Time, Paths, Atlas, Speed, Audio */}
        <div className="flex items-center gap-1 shrink-0 text-[11px]">
          <button
            onClick={() =>
              simRef.current &&
              focusCameraWorld(simRef.current.playerTown.centerX, simRef.current.playerTown.centerY)
            }
            className="imperial-btn px-2 py-1 rounded-sm whitespace-nowrap hidden 2xl:inline-flex items-center gap-1"
            title="Jump to Your Fortress (Space)"
          >
            <Castle className="w-3 h-3 text-[#E6BA64]" />
            <span>{themeTextConfig.camBase?.trim() || (lang === 'en' ? 'Base' : 'Markas')}</span>
          </button>
          <button
            onClick={() => {
              const ws = simRef.current?.landscape.worldSize ?? 1600;
              focusCameraWorld(ws * 0.5, ws * 0.5);
            }}
            className="imperial-btn px-2 py-1 rounded-sm whitespace-nowrap hidden 2xl:inline-flex"
            title="Jump to Midfield"
          >
            {themeTextConfig.camMid?.trim() || (lang === 'en' ? 'Center' : 'Tengah')}
          </button>
          <button
            onClick={() =>
              simRef.current &&
              focusCameraWorld(simRef.current.enemyTown.centerX, simRef.current.enemyTown.centerY)
            }
            className="imperial-btn px-2 py-1 rounded-sm whitespace-nowrap hidden 2xl:inline-flex items-center gap-1"
            title="Jump to Enemy Base"
          >
            <Swords className="w-3 h-3 text-[#6FA5F2]" />
            <span>{themeTextConfig.camEnemy?.trim() || (lang === 'en' ? 'Enemy' : 'Musuh')}</span>
          </button>

          <span className="mx-0.5 text-[#594126] hidden 2xl:inline">|</span>

          {/* Locked Weather & Time-of-Day indicator (configured pre-battle) */}
          <span
            className="imperial-inset px-2 py-1 rounded-sm flex items-center gap-1.5 text-[11px] text-[#E6BA64]"
            title={
              lang === 'id'
                ? `Cuaca & Waktu terkunci dari Menu (Jarak tembak ${Math.round(envMods.rangeMult * 100)}%)`
                : `Locked Weather & Time (Range ${Math.round(envMods.rangeMult * 100)}%)`
            }
          >
            {hudState.weather === 'rain' ? (
              <CloudRain className="w-3.5 h-3.5 text-[#7FB2F5]" />
            ) : hudState.weather === 'fog' ? (
              <Wind className="w-3.5 h-3.5 text-[#B6A489]" />
            ) : hudState.weather === 'snow' ? (
              <CloudSnow className="w-3.5 h-3.5 text-[#D8EEFF]" />
            ) : (
              <Sun className="w-3.5 h-3.5 text-[#E6BA64]" />
            )}
            <span className="capitalize hidden lg:inline">{hudState.weather}</span>
            <span className="text-[#594126]">·</span>
            {hudState.timeOfDay === 'dawn' ? (
              <Sunrise className="w-3.5 h-3.5 text-[#F4B974]" />
            ) : hudState.timeOfDay === 'dusk' ? (
              <Sunset className="w-3.5 h-3.5 text-[#E58D67]" />
            ) : hudState.timeOfDay === 'night' ? (
              <Moon className="w-3.5 h-3.5 text-[#9BB4D6]" />
            ) : (
              <Sun className="w-3.5 h-3.5 text-[#F5DFAD]" />
            )}
            <span className="capitalize hidden lg:inline">{hudState.timeOfDay}</span>
          </span>

          <span className="mx-0.5 text-[#594126]">|</span>

          <button
            onClick={() => {
              setShowTrajectories((prev) => !prev);
              soundFX.playClick();
            }}
            className={`px-2 py-1 text-[11px] font-medium rounded-sm flex items-center gap-1 ${
              showTrajectories ? 'imperial-btn-primary' : 'imperial-btn opacity-75'
            }`}
            title={
              lang === 'en'
                ? 'Toggle Squad Path Lines'
                : 'Tampilkan / Sembunyikan Garis Jalur Pasukan'
            }
          >
            <Route className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">
              {lang === 'en' ? 'Paths' : 'Jalur'} {showTrajectories ? 'ON' : 'OFF'}
            </span>
          </button>

          <div
            className="flex items-center gap-0.5 imperial-inset rounded-sm px-1 py-0.5"
            title={
              lang === 'en'
                ? 'Camera Zoom 100% (5px) to 400% (20px native 1:1 voxel) · Mouse Wheel'
                : 'Zoom Kamera 100% (5px) hingga 400% (20px voxel 1:1 utuh) · Scroll Mouse'
            }
          >
            <button
              onClick={() => applyZoom(zoomRef.current - 0.5)}
              disabled={zoomPct <= 100}
              className="p-1 text-[#D4A13E] hover:text-[#F5DFAD] disabled:opacity-35"
              title="Zoom Out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => applyZoom(zoomPct >= 395 ? 1.0 : 4.0)}
              className="px-1.5 text-[11px] font-mono-num tabular-nums text-[#F5DFAD] font-semibold"
              title={lang === 'en' ? 'Toggle 100% / 400%' : 'Pindah cepat 100% / 400%'}
            >
              {zoomPct}%
            </button>
            <button
              onClick={() => applyZoom(zoomRef.current + 0.5)}
              disabled={zoomPct >= 400}
              className="p-1 text-[#D4A13E] hover:text-[#F5DFAD] disabled:opacity-35"
              title="Zoom In (400% = 20px voxel)"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Settings (audio toggles live inside the settings modal now) */}
          <button
            onClick={() => setShowSettingsModal((v) => !v)}
            className={`imperial-btn p-1.5 rounded-sm ${showSettingsModal ? 'imperial-btn-primary' : ''}`}
            title={lang === 'id' ? 'Pengaturan Grafis & Proyektil' : 'Graphics & Projectile Settings'}
          >
            <Settings className="w-3.5 h-3.5 text-[#D4A13E]" />
          </button>
          <button
            onClick={() => {
              if (simRef.current) simRef.current.paused = !simRef.current.paused;
            }}
            className="imperial-btn p-1.5 rounded-sm"
            title="Pause / Resume"
          >
            {hudState.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
          </button>
          {/* Rekam battlevid: toggle REC + unduh/muat file replay */}
          <button
            onClick={() => (recState.active ? stopRecording() : startRecording())}
            className={`px-2 py-1 text-[11px] font-bold rounded-sm whitespace-nowrap flex items-center gap-1 ${
              recState.active ? 'bg-[#B3261E] text-white' : 'imperial-btn'
            }`}
            title={
              recState.active
                ? 'Berhenti merekam — format v2, ' +
                  formatReplayBytes(recState.bytes) +
                  ' (' +
                  Math.round(recState.duration > 0 ? recState.bytes / recState.duration : 0) +
                  ' B/dtk; ' +
                  replayMinutesThatFit(
                    recState.duration > 0 ? recState.bytes / recState.duration : 0,
                    BATTLE_REPLAY_MAX_LOCALSTORAGE_BYTES,
                  ) +
                  ' mnt muat di localStorage lama, IndexedDB jauh lebih besar). Tersimpan ke IndexedDB, buka di /battlevid.'
                : 'Rekam battle untuk battlevid (format v2, tersimpan ke IndexedDB)'
            }
          >
            {recState.active ? <Square className="w-3 h-3" /> : <Circle className="w-3 h-3" />}
            REC{recState.active ? ' ' + formatReplayTime(recState.duration) + ' · ' + formatReplayBytes(recState.bytes) : ''}
          </button>
          <button
            onClick={downloadLastReplay}
            disabled={!lastReplayRef.current}
            className="imperial-btn p-1.5 rounded-sm disabled:opacity-35"
            title="Unduh file replay (.battlereplay.json)"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => replayFileInputRef.current?.click()}
            className="imperial-btn p-1.5 rounded-sm"
            title="Muat file replay (.battlereplay.json)"
          >
            <Upload className="w-3.5 h-3.5" />
          </button>
          <input
            ref={replayFileInputRef}
            type="file"
            accept=".battlereplay.json,.json,application/json"
            className="hidden"
            onChange={(e) => {
              handleReplayFilePicked(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <button
            onClick={openBattlevid}
            className="imperial-btn p-1.5 rounded-sm"
            title="Buka battlevid (/battlevid) — replay tersimpan di IndexedDB langsung muncul di sana"
          >
            <Clapperboard className="w-3.5 h-3.5" />
          </button>
          {!recState.active && recState.savedNote ? (
            <span
              className="text-[11px] text-[#D4A13E] whitespace-nowrap max-w-[220px] overflow-hidden text-ellipsis"
              title={recState.savedNote}
            >
              {recState.savedNote}
            </span>
          ) : null}
          {([1, 2, 3] as const).map((spd) => (
            <button
              key={spd}
              onClick={() => {
                if (simRef.current) simRef.current.speedMultiplier = spd;
              }}
              className={`px-2 py-1 text-xs font-mono-num rounded-sm ${
                hudState.speed === spd ? 'imperial-btn-primary' : 'imperial-btn'
              }`}
            >
              {spd}×
            </button>
          ))}
          {/* Menu (with exit confirmation) + Restart (with restart confirmation) */}
          <button
            onClick={openExitConfirm}
            className="imperial-btn px-2 py-1 text-[11px] rounded-sm whitespace-nowrap"
            title={lang === 'en' ? 'Back to Setup' : 'Kembali ke Menu'}
          >
            {lang === 'en' ? 'Setup' : 'Menu'}
          </button>
          <button
            onClick={openRestartConfirm}
            className="imperial-btn p-1.5 rounded-sm"
            title={lang === 'en' ? 'Restart Skirmish' : 'Mulai Ulang Battle'}
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
        </div>
      </header>
      {/* Floating production queue — moved out of the recruit sheet so it
          stays visible even with the sheet closed. Circles reuse
          QueueUnitPortrait; tap cancels training (refund). Sits below the
          top bar. */}
      {hudState.productionQueue.length > 0 && (
        <div
          className="absolute z-30 right-2 top-[56px] pointer-events-auto imperial-panel rounded-sm px-2 py-1.5 space-y-1 max-w-[calc(100vw-16px)]"
        >
          <div className="flex items-center justify-between gap-2 text-[10px] text-[#B6A489]">
            <span className="font-display font-bold text-[#F5DFAD]">
              {lang === 'en' ? 'Training Queue' : 'Antrian Produksi'} ({hudState.productionQueue.length})
            </span>
            <span>{lang === 'en' ? 'Tap: Cancel' : 'Tap: Batal'}</span>
          </div>
          <div className="flex gap-1.5 overflow-x-auto">
{hudState.productionQueue.map((item) => {
                      const def = UNIT_DEFINITIONS[item.unitType];
                      const customUnit = themeTextConfig.units?.[item.unitType];
                      const shortUnit = customUnit?.shortLabel?.trim()
                        ? { en: customUnit.shortLabel.trim(), id: customUnit.shortLabel.trim() }
                        : COMPACT_UNIT_LABEL[item.unitType] ?? {
                            en: def.name.en.slice(0, 7),
                            id: def.name.id.slice(0, 7),
                          };
                      const isFirstForFacility =
                        hudState.productionQueue.find((q) => q.requires === item.requires)?.id === item.id;
                      const pct = Math.max(
                        0,
                        Math.min(
                          100,
                          ((item.totalTime - item.remainingTime) / Math.max(0.1, item.totalTime)) * 100,
                        ),
                      );
                      const secLeft = Math.max(1, Math.ceil(item.remainingTime));
                      const barColor = item.pausedByDamage
                        ? 'bg-[#E85B48]'
                        : item.role === 'defend'
                          ? 'bg-[#54C77B]'
                          : 'bg-[#E6BA64]';
                      const ringColor = item.pausedByDamage
                        ? 'border-[#E85B48]'
                        : item.role === 'defend'
                          ? 'border-[#54C77B]'
                          : 'border-[#E6BA64]';
                      const timeColor = item.pausedByDamage
                        ? 'text-[#FF8A7A] font-bold'
                        : item.role === 'defend'
                          ? 'text-[#7EE092]'
                          : 'text-[#FFE484] font-bold';
                      return (
                        <button
                          key={item.id}
                          onClick={() => {
                            if (!simRef.current) return;
                            cancelProductionQueueItem(simRef.current, item.id);
                            showNotice(
                              lang === 'en'
                                ? 'Training cancelled (resources & civilians refunded).'
                                : 'Pelatihan dibatalkan (emas, pangan & warga kembali).',
                            );
                          }}
                          title={
                            lang === 'en'
                              ? `${shortUnit.en} (${item.role}) — tap to cancel training`
                              : `${shortUnit.id} (${item.role === 'defend' ? 'jaga' : 'serang'}) — tap untuk batalkan pelatihan`
                          }
                          className="group flex w-[54px] shrink-0 flex-col items-center gap-[3px] rounded-sm p-0.5 hover:bg-[#3A2919]/60"
                        >
                          <span className={`block h-11 w-11 overflow-hidden rounded-full border-2 bg-[#150F0A] ${ringColor}`}>
                            <QueueUnitPortrait atlas={atlasRef.current} unitType={item.unitType} side={playerSide} />
                          </span>
                          <span className="h-1.5 w-11 overflow-hidden rounded-full bg-[#140E0A]">
                            <span
                              className={`block h-full transition-all duration-150 ${barColor}`}
                              style={{ width: `${pct}%` }}
                            />
                          </span>
                          <span className="text-[9px] leading-tight font-medium text-[#F3E2C1] whitespace-nowrap">
                            {lang === 'en' ? shortUnit.en : shortUnit.id}
                          </span>
                          <span className={`text-[9px] leading-tight font-mono-num tabular-nums ${timeColor}`}>
                            {item.pausedByDamage
                              ? 'MOGOK'
                              : isFirstForFacility
                                ? `${secLeft}s`
                                : lang === 'en'
                                  ? 'Wait'
                                  : 'Antri'}
                          </span>
                        </button>
                      );
                    })}
          </div>
        </div>
      )}


      {/* Left Collapsible Fortress & Recruitment Management Drawer */}
      <aside
        className={`absolute z-20 max-sm:fixed flex items-start gap-1 pointer-events-none ${
          commandDrawerOpen
            ? 'top-[52px] left-2 max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:right-0 max-sm:z-30 max-sm:flex-col-reverse'
            : 'top-[52px] left-2 max-sm:top-auto max-sm:bottom-[104px] max-sm:left-auto max-sm:right-2'
        }`}
      >
        {commandDrawerOpen && (
          <div
            className="w-60 imperial-panel p-2.5 rounded-sm pointer-events-auto space-y-2.5 max-h-[calc(100dvh-195px)] overflow-y-auto max-sm:w-full max-sm:max-h-[52dvh] max-sm:rounded-b-none max-sm:border-b-0 max-sm:pb-[max(10px,env(safe-area-inset-bottom))]"
            style={sheetDragY > 0 ? { transform: `translateY(${sheetDragY}px)` } : undefined}
          >
            {/* Mobile bottom-sheet drag handle: drag down to close */}
            <div
              className="hidden max-sm:flex justify-center -mt-1 pb-1.5 cursor-grab active:cursor-grabbing"
              style={{ touchAction: 'none' }}
              onPointerDown={handleSheetDragStart}
              onPointerMove={handleSheetDragMove}
              onPointerUp={handleSheetDragEnd}
              onPointerCancel={handleSheetDragEnd}
            >
              <div className="w-10 h-1 rounded-full bg-[#7A5C38]" />
            </div>
            {/* Compact Economy & Morale fallback on narrower viewports.
                Hidden on phones: the same gold/grain figures already sit in the top HUD. */}
            <div className="flex max-sm:hidden xl:hidden flex-col gap-1 text-[11px] font-mono-num tabular-nums border-b border-[#47331F] pb-1.5">
              <div className="flex items-center justify-between text-[#F5DFAD]">
                <span>
                  {lang === 'en' ? 'Civ' : 'Sipil'}: {hudState.civilianPop} ({hudState.totalPop}/{hudState.popCap})
                </span>
                <span className={moraleInfo.color}>
                  {lang === 'en' ? 'Morale' : 'Moral'} {hudState.playerMorale} ({moraleInfo.text})
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span
                  className="text-[#F0C665]"
                  title={
                    hudState.upkeepGold > 0
                      ? lang === 'en'
                        ? `Net income after soldier upkeep ${hudState.upkeepGold}/s (gross +${hudState.incomeGoldGross}/s)`
                        : `Income bersih setelah gaji ${hudState.upkeepGold}/s (kotor +${hudState.incomeGoldGross}/s)`
                      : undefined
                  }
                >
                  {hudState.gold}$ ({hudState.incomeGold >= 0 ? `+${hudState.incomeGold}` : `${hudState.incomeGold}`}/s
                  {hudState.upkeepGold > 0 ? ` · -${hudState.upkeepGold}` : ''})
                </span>
                <span className="text-[#99D17B]">
                  {hudState.grain} Gd (+{hudState.incomeGrain}/s)
                </span>
              </div>
            </div>

            {/* In-Battle Recruitment + Attack / Defend Selector */}
            <div className="space-y-2 border-t border-[#47331F] pt-2 max-sm:space-y-1.5 max-sm:pt-1.5">
              <div className="flex items-center justify-between gap-1.5 text-[11px]">
                <span className="font-display font-bold text-[#F5DFAD] shrink-0">
                  {themeTextConfig.recruitTitle?.trim() || (lang === 'en' ? 'Recruit Units' : 'Rekrut Unit')}
                </span>
                <span className="text-[10px] font-mono-num tabular-nums text-[#D6C5AA] shrink-0">
                  {hudState.defendingSquads} {lang === 'en' ? 'def' : 'jaga'}
                  {hudState.retreatingSquads > 0
                    ? ` · ${hudState.retreatingSquads} ${lang === 'en' ? 'retreat' : 'mundur'}`
                    : ''}
                </span>
                <span
                  className={`text-[10px] font-semibold shrink-0 ${
                    !hudState.hasBarracks || !hudState.hasForge ? 'text-[#FF8A7A]' : 'text-[#99D17B]'
                  }`}
                >
                  {!hudState.hasBarracks && !hudState.hasForge
                    ? lang === 'en'
                      ? 'All Stalled'
                      : 'Barak & Forge Mogok'
                    : !hudState.hasBarracks
                      ? lang === 'en'
                        ? 'Barracks Down'
                        : 'Barak Rusak'
                      : !hudState.hasForge
                        ? lang === 'en'
                          ? 'Forge Down'
                          : 'Forge Rusak'
                        : lang === 'en'
                          ? 'Ready'
                          : 'Siap'}
                </span>
              </div>

              {/* Recruitment Role Segmented Selector ABOVE Unit Buttons */}
              <div className="space-y-1 max-sm:space-y-1">
                <div className="grid grid-cols-3 gap-1 p-0.5 bg-[#150F0A] border border-[#594126] rounded-sm">
                  <button
                    onClick={() => {
                      setRecruitRole('attack');
                      soundFX.playClick();
                    }}
                    className={`px-1.5 py-1 text-[10px] font-semibold rounded-sm flex items-center justify-center gap-1 transition-colors ${
                      recruitRole === 'attack'
                        ? 'bg-[#6B2118] text-[#FFE8B6] border border-[#E06853]'
                        : 'text-[#B6A489] hover:text-[#F3E2C1]'
                    }`}
                  >
                    <Swords className="w-3 h-3" />
                    <span>{lang === 'en' ? 'Attack' : 'Serang'}</span>
                  </button>
                  <button
                    onClick={() => {
                      setRecruitRole('defend');
                      soundFX.playClick();
                    }}
                    className={`px-1.5 py-1 text-[10px] font-semibold rounded-sm flex items-center justify-center gap-1 transition-colors ${
                      recruitRole === 'defend'
                        ? 'bg-[#1D4B30] text-[#D7F7E0] border border-[#54C77B]'
                        : 'text-[#B6A489] hover:text-[#F3E2C1]'
                    }`}
                  >
                    <Shield className="w-3 h-3" />
                    <span>{lang === 'en' ? 'Defend' : 'Bertahan'}</span>
                  </button>
                  <button
                    onClick={() => {
                      setRecruitRole('rally');
                      soundFX.playClick();
                    }}
                    className={`px-1.5 py-1 text-[10px] font-semibold rounded-sm flex items-center justify-center gap-1 transition-colors ${
                      recruitRole === 'rally'
                        ? 'bg-[#5B4116] text-[#FDE68A] border border-[#E6BA64]'
                        : 'text-[#B6A489] hover:text-[#F3E2C1]'
                    }`}
                  >
                    <Flag className="w-3 h-3" />
                    <span>{lang === 'en' ? 'Rally' : 'Kumpul'}</span>
                  </button>
                </div>
                <button
                  onClick={() => {
                    setPlacingRallyFlag((p) => !p);
                    setRecruitRole('rally');
                    soundFX.playClick();
                  }}
                  className={`w-full px-2 py-1 text-[10px] rounded-sm flex items-center justify-center gap-1.5 transition-colors ${
                    placingRallyFlag
                      ? 'bg-[#8A5A12] text-[#FFF3C4] border border-[#FBBF24] animate-pulse'
                      : 'imperial-btn text-[#E6BA64]'
                  }`}
                  title={lang === 'en' ? 'Press Y then tap map to place Rally Flag. Tap the flag, then press Attack!' : 'Tekan Y lalu tap peta untuk pasang Bendera Kumpul. Tap bendera lalu tekan Serang!'}
                >
                  <Flag className="w-3 h-3" />
                  <span>
                    {placingRallyFlag
                      ? lang === 'en'
                        ? 'Tap Map for Rally Flag (Y)...'
                        : 'Tap Peta untuk Bendera (Y)...'
                      : lang === 'en'
                        ? '[Y] Rally Flag (Tap flag → Attack)'
                        : '[Y] Bendera Kumpul (Tap bendera → Serang)'}
                  </span>
                </button>
              </div>

              {/* Mode Switch: Recruit Squads vs Build City */}
              <div className="grid grid-cols-2 gap-1 bg-[#140E09] p-0.5 rounded-sm border border-[#4B3621]">
                <button
                  onClick={() => {
                    setDrawerTab('recruit');
                    setBuildMode(null);
                    soundFX.playClick();
                  }}
                  className={`px-1.5 py-1 text-[10px] font-semibold rounded-sm flex items-center justify-center gap-1 transition-colors ${
                    drawerTab === 'recruit'
                      ? 'bg-[#3A2816] text-[#F5DFAD] border border-[#C6933A]'
                      : 'text-[#B6A489] hover:text-[#F3E2C1]'
                  }`}
                >
                  <Swords className="w-3 h-3" />
                  <span>{lang === 'en' ? 'Recruit' : 'Rekrut Pasukan'}</span>
                </button>
                <button
                  onClick={() => {
                    setDrawerTab('build');
                    setPlacingRallyFlag(false);
                    soundFX.playClick();
                  }}
                  className={`px-1.5 py-1 text-[10px] font-semibold rounded-sm flex items-center justify-center gap-1 transition-colors ${
                    drawerTab === 'build'
                      ? 'bg-[#3A2816] text-[#F5DFAD] border border-[#C6933A]'
                      : 'text-[#B6A489] hover:text-[#F3E2C1]'
                  }`}
                >
                  <Home className="w-3 h-3" />
                  <span>{lang === 'en' ? 'Build City' : 'Bangun Kota'}</span>
                </button>
              </div>

              {drawerTab === 'recruit' ? (
                <div className="grid grid-cols-2 gap-1 max-sm:grid-cols-4">
                  {recruitCatalog.map((opt) => {
                    const hasBld = opt.requires === 'barracks' ? hudState.hasBarracks : hudState.hasForge;
                    const enoughRes =
                      hudState.gold >= opt.goldCost &&
                      hudState.grain >= opt.grainCost &&
                      hudState.civilianPop >= opt.popCost;
                    const queuedSideCount = hudState.productionQueue.reduce(
                      (acc, q) =>
                        acc +
                        (recruitCatalog.find((o) => o.unitType === q.unitType)?.count ?? 0),
                      0,
                    );
                    const atTotalCap =
                      hudState.attackerAlive + queuedSideCount + opt.count > MAX_SOLDIERS_PER_SIDE;
                    const queuedCount = hudState.productionQueue.filter(
                      (q) => q.unitType === opt.unitType,
                    ).length;
                    const disabled = !hasBld || !enoughRes || atTotalCap;
                    const lackPop = hudState.civilianPop < opt.popCost;
                    return (
                      <button
                        key={opt.unitType}
                        disabled={disabled}
                        onClick={() => handleRecruit(opt.unitType)}
                        className={`imperial-btn px-1.5 py-1.5 rounded-sm text-left disabled:opacity-45 max-sm:px-1 max-sm:py-1 ${
                          !hasBld ? 'border-[#8C2B22] bg-[#2D1412]/80' : ''
                        }`}
                        title={
                          !hasBld
                            ? opt.requires === 'barracks'
                              ? 'Barak rusak! Perbaiki Barak agar produksi aktif lagi.'
                              : 'Bengkel Senjata rusak! Perbaiki agar produksi unit berat aktif lagi.'
                            : lackPop
                              ? `Warga sipil kurang (butuh ${opt.popCost} warga).`
                              : `${opt.label} (${opt.count} unit · ${opt.trainTime}d) · ${opt.goldCost} ${themeTextConfig.moneyLabel?.trim() || themeTextConfig.goldLabel?.trim() || (lang === 'en' ? 'Money' : 'Uang')} / ${opt.grainCost} ${themeTextConfig.goodsLabel?.trim() || themeTextConfig.grainLabel?.trim() || 'Goods'} / ${opt.popCost} Sipil`
                        }
                      >
                        <div className="flex items-start justify-between gap-1 text-[11px] font-semibold text-[#F3E2C1] max-sm:text-[10px]">
                          <span className="flex items-start gap-1 min-w-0">
                            {React.createElement(RECRUIT_ICONS[opt.unitType] ?? Swords, {
                              className: 'w-3.5 h-3.5 shrink-0 text-[#E6BA64] mt-px max-sm:w-3 max-sm:h-3',
                            })}
                            <span className="leading-tight whitespace-nowrap">{opt.shortLabel}</span>
                          </span>
                          <span className="max-sm:hidden">
                            {!hasBld ? (
                              <span className="text-[9px] font-bold text-[#FF8A7A]">MOGOK</span>
                            ) : queuedCount > 0 ? (
                              <span className="text-[10px] font-mono-num tabular-nums text-[#FFE484] font-bold">
                                ×{queuedCount}
                              </span>
                            ) : (
                              <span className="text-[10px] font-mono-num tabular-nums text-[#B6A489]">
                                {opt.trainTime}s
                              </span>
                            )}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[9px] font-mono-num tabular-nums mt-0.5 gap-0.5">
                          <span className="text-[#F0C665]">{opt.goldCost}$</span>
                          <span className="text-[#99D17B]">{opt.grainCost}Gd</span>
                          <span className={lackPop ? 'text-[#FF8A7A] font-bold' : 'text-[#D6C5AA]'}>
                            {opt.popCost}P
                          </span>
                        </div>
                        <div className="hidden max-sm:flex items-center justify-between text-[9px] font-mono-num tabular-nums mt-0.5">
                          {!hasBld ? (
                            <span className="font-bold text-[#FF8A7A]">MOGOK</span>
                          ) : queuedCount > 0 ? (
                            <span className="text-[#FFE484] font-bold">×{queuedCount}</span>
                          ) : (
                            <span className="text-[#B6A489]">{opt.trainTime}s</span>
                          )}
                          <span className="text-[#D6C5AA]">{opt.count}u</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-1">
                  <div className="grid grid-cols-1 gap-1 max-sm:grid-cols-3">
                    {CITY_BUILD_CATALOG.map((spec) => {
                      const info = hudState.cityBuilds[spec.type];
                      const active = buildMode === spec.type;
                      const enough = hudState.gold >= info.gold && hudState.grain >= info.grain;
                      const disabled = info.atCap || !enough;
                      const Icon =
                        spec.type === 'house' ? Home : spec.type === 'rice_paddy' ? Sprout : Store;
                      return (
                        <button
                          key={spec.type}
                          disabled={disabled && !active}
                          onClick={() => {
                            if (active) {
                              setBuildMode(null);
                            } else {
                              setPlacingRallyFlag(false);
                              setBuildMode(spec.type);
                              showNotice(
                                lang === 'en'
                                  ? `Click inside town radius to build ${spec.labelEn} (Right-click / Esc cancel)`
                                  : `Klik dalam radius kota untuk bangun ${spec.labelId} (Klik kanan / Esc batal)`,
                              );
                            }
                            soundFX.playClick();
                          }}
                          className={`px-2 py-1.5 rounded-sm text-left transition-colors disabled:opacity-45 max-sm:px-1 max-sm:py-1 ${
                            active
                              ? 'bg-[#6B4A14] border border-[#FBBF24] text-[#FFF3C4]'
                              : 'imperial-btn'
                          }`}
                          title={
                            info.atCap
                              ? lang === 'en'
                                ? `Cap reached (${CITY_BUILD_CAP}/${CITY_BUILD_CAP})`
                                : `Batas tercapai (${CITY_BUILD_CAP}/${CITY_BUILD_CAP})`
                              : `${lang === 'en' ? spec.labelEn : spec.labelId} (${spec.buildDuration}s · HP ${spec.maxHp})`
                          }
                        >
                          <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-[#F3E2C1] max-sm:text-[10px]">
                            <span className="flex items-center gap-1 min-w-0">
                              <Icon className="w-3.5 h-3.5 shrink-0 text-[#E6BA64] max-sm:w-3 max-sm:h-3" />
                              <span className="truncate">{lang === 'en' ? spec.labelEn : spec.labelId}</span>
                            </span>
                            <span className="text-[9px] font-mono-num tabular-nums text-[#D6C5AA]">
                              {info.count}/{CITY_BUILD_CAP}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[9px] font-mono-num tabular-nums mt-0.5 gap-1">
                            <span className="text-[#F0C665]">{info.gold}$</span>
                            <span className="text-[#99D17B]">{info.grain}Gd</span>
                            <span className="text-[#B6D7A8] max-sm:hidden">
                              {lang === 'en' ? spec.effectEn : spec.effectId}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <div className="text-[9px] text-[#B6A489] leading-tight text-center">
                    {buildMode
                      ? lang === 'en'
                        ? 'Click map to place · R rotate · Shift+click keep · Right-click/Esc cancel'
                        : 'Klik peta pasang · R putar · Shift+klik lanjut · Kanan/Esc batal'
                      : lang === 'en'
                        ? 'Progressive price · Bonus activates when complete'
                        : 'Harga naik progresif · Bonus aktif setelah selesai'}
                  </div>
                </div>
              )}


            </div>
          </div>
        )}

        <button
          onClick={() => setCommandDrawerOpen((o) => !o)}
          className="imperial-panel p-1 rounded-sm pointer-events-auto text-[#E6BA64] hover:bg-[#3A2919] max-sm:px-2.5 max-sm:py-2 max-sm:flex max-sm:items-center max-sm:gap-1.5 max-sm:shadow-2xl max-sm:self-end max-sm:mr-2 max-sm:mb-1.5"
          title="Toggle Fortress Management Panel"
        >
          {commandDrawerOpen ? (
            <>
              <ChevronLeft className="w-4 h-4 max-sm:hidden" />
              <ChevronDown className="w-4 h-4 hidden max-sm:block" />
            </>
          ) : (
            <ChevronRight className="w-4 h-4" />
          )}
          <span className="hidden max-sm:inline text-xs font-bold text-[#F5DFAD]">
            {commandDrawerOpen ? (lang === 'en' ? 'Close' : 'Tutup') : (lang === 'en' ? 'Base' : 'Markas')}
          </span>
        </button>
      </aside>

      {/* Bottom Strategic Dock (Minimap + Tactical Buffs + Live Battle Log) */}
      <footer className="absolute bottom-0 left-0 right-0 z-20 flex items-end justify-between gap-2 p-2 pointer-events-none max-sm:gap-1.5 max-sm:p-1.5">
        <div className="flex items-end gap-2 pointer-events-none">
          {/* Minimap */}
          <div className="w-48 max-sm:w-28 imperial-panel p-1.5 rounded-sm pointer-events-auto flex flex-col shrink-0">
            <canvas
              ref={minimapRef}
              width={180}
              height={110}
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const ws = simRef.current?.landscape.worldSize ?? 1600;
                const wx = ((e.clientX - rect.left) / rect.width) * ws;
                const wy = ((e.clientY - rect.top) / rect.height) * ws;
                focusCameraWorld(wx, wy);
              }}
              className="w-full h-[104px] max-sm:h-16 imperial-inset cursor-pointer pixel-canvas"
            />
            <div className="text-[10px] text-[#B6A489] mt-1 flex justify-between px-0.5 max-sm:hidden">
              <span>{lang === 'en' ? 'Drag: Pan' : 'Drag: Geser'}</span>
              <span>{lang === 'en' ? 'Click: Inspect · 2×Click: Attack' : 'Klik: Cek Regu · 2×Klik: Serang'}</span>
            </div>
          </div>

          {/* Tactical Buffs Dock (Applies to Autonomous Army) */}
          <div className="imperial-panel p-2 max-sm:p-1.5 rounded-sm pointer-events-auto flex items-center gap-2.5 max-sm:gap-1.5">
            {leadOfficer && (
              <div className="hidden sm:flex items-center gap-2 pr-2 border-r border-[#594126] shrink-0">
                <OfficerPortrait
                  officer={leadOfficer}
                  size={44}
                  voxelCharacter={leadOfficer.voxelCharacter ?? themeActorVoxel}
                  bakeSettings={themeBakeSettingsRef.current}
                  accentColor={playerColor}
                />
                <div className="leading-tight">
                  <div className="font-display text-xs font-bold text-[#F5DFAD]">
                    {displayCommanderName}
                  </div>
                  <div className="text-[10px] text-[#B6A489]">
                    {displayCommanderSubtitle}
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-3 gap-1.5 max-sm:gap-1">
              {TACTICAL_BUFFS.map((buff) => {
                const cd = Math.ceil(buffCooldowns[buff.id]);
                const customBuff = themeTextConfig.buffs?.[buff.id];
                const buffLabel = customBuff?.name?.trim() || (lang === 'en' ? buff.nameEn : buff.nameId);
                const buffDesc = customBuff?.effect?.trim() || (lang === 'en' ? buff.effectEn : buff.effectId);
                const activeRem =
                  buff.id === 'fire'
                    ? hudState.fireBuffRem
                    : buff.id === 'speed'
                      ? hudState.speedBuffRem
                      : hudState.defenseBuffRem;
                const isActive = activeRem > 0.1;
                const Icon = buff.id === 'fire' ? Flame : buff.id === 'speed' ? Zap : Shield;
                return (
                  <button
                    key={buff.id}
                    disabled={cd > 0}
                    onClick={() => handleTriggerBuff(buff.id)}
                    title={buffDesc}
                    className={`px-2.5 py-1.5 rounded-sm text-left min-w-[92px] max-sm:min-w-[76px] max-sm:px-2 transition-colors disabled:opacity-55 ${
                      isActive
                        ? 'imperial-btn-primary border-[#FFE484]'
                        : 'imperial-btn hover:border-[#E6BA64]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-[#F5DFAD]">
                      <span className="flex items-center gap-1">
                        <Icon
                          className={`w-3 h-3 ${
                            buff.id === 'fire'
                              ? 'text-[#F59B56]'
                              : buff.id === 'speed'
                                ? 'text-[#FFE484]'
                                : 'text-[#7EE092]'
                          }`}
                        />
                        <span>{buffLabel}</span>
                      </span>
                    </div>
                    <div className="text-[10px] font-mono-num tabular-nums mt-0.5 text-[#B6A489]">
                      {isActive ? (
                        <span className="text-[#FFE484] font-bold">
                          {lang === 'en' ? 'Active' : 'Aktif'} {Math.ceil(activeRem)}s
                        </span>
                      ) : cd > 0 ? (
                        <span>CD {cd}s</span>
                      ) : (
                        <span className="text-[#99D17B]">{lang === 'en' ? 'Ready' : 'Siap'}</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Compact Live Battle Log */}
        <div className="w-80 imperial-panel p-2 rounded-sm pointer-events-auto max-sm:hidden">
          <div className="space-y-0.5 max-h-20 overflow-y-auto text-[11px]">
            {hudState.logs.slice(0, 4).map((l) => (
              <div
                key={l.id}
                className={
                  l.tone === 'alert'
                    ? 'text-[#F28268]'
                    : l.tone === 'victory'
                      ? 'text-[#7EE092]'
                      : 'text-[#D6C5AA]'
                }
              >
                • {l.text}
              </div>
            ))}
          </div>
        </div>
      </footer>

      {/* Clicked Squad Condition & Tactical Override Inspector */}
      {selectedSquad && (
        <div className="absolute top-[56px] right-2 z-20 w-72 imperial-panel p-2.5 rounded-sm space-y-2 border border-[#D4A13E]/80 shadow-xl">
          <div className="flex items-start justify-between gap-2 border-b border-[#47331F] pb-1.5">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    selectedSquad.side === 'attacker' ? 'bg-[#E05242]' : 'bg-[#5290E6]'
                  }`}
                />
                <h3 className="font-display text-xs font-bold text-[#F5DFAD] truncate">
                  {selectedSquad.name}
                </h3>
              </div>
              <div className="text-[10px] text-[#B6A489] flex items-center gap-1.5 mt-0.5">
                <span>{selectedSquad.unitLabel}</span>
                <span>·</span>
                <span className="text-[#E6BA64]">{selectedSquad.traitLabel}</span>
              </div>
            </div>
            <button
              onClick={() => {
                if (simRef.current) clearSquadSelection(simRef.current);
                selectedSquadIdRef.current = null;
                setSelectedSquad(null);
              }}
              className="text-xs text-[#9E8B6E] hover:text-[#F5DFAD] px-1 leading-none"
              title={lang === 'en' ? 'Close' : 'Tutup'}
            >
              ×
            </button>
          </div>

          {/* Condition Badge & Plain-Language Explanation */}
          <div
            className={`px-2 py-1.5 rounded-sm border text-[11px] space-y-0.5 ${
              selectedSquad.statusCode === 'retreat_low_morale' ||
              selectedSquad.statusCode === 'recovering_morale'
                ? 'bg-[#122638]/90 border-[#4EA7E0]/70 text-[#BFE6FF]'
                : selectedSquad.statusCode === 'defend_guarding' ||
                    selectedSquad.statusCode === 'defend_intercept'
                  ? 'bg-[#132E20]/90 border-[#54C77B]/70 text-[#C8F7D6]'
                  : selectedSquad.statusCode === 'manual_hold'
                    ? 'bg-[#33230E]/90 border-[#E6BA64]/70 text-[#FFE4A3]'
                    : 'bg-[#361613]/90 border-[#E06853]/70 text-[#FFD8CF]'
            }`}
          >
            <div className="font-bold flex items-center justify-between gap-1">
              <span>{selectedSquad.headline}</span>
              <span className="text-[9px] uppercase tracking-wider opacity-85">
                {selectedSquad.role === 'defend'
                  ? lang === 'en'
                    ? 'DEF'
                    : 'JAGA'
                  : lang === 'en'
                    ? 'ATK'
                    : 'SERANG'}
              </span>
            </div>
            <p className="text-[10px] leading-snug opacity-90">{selectedSquad.explanation}</p>
          </div>

          {/* Troop Count, HP & Morale Bars */}
          <div className="grid grid-cols-2 gap-2 text-[10px] font-mono-num tabular-nums">
            <div>
              <div className="flex justify-between text-[#D6C5AA]">
                <span>{lang === 'en' ? 'Troops' : 'Pasukan'}</span>
                <span>
                  {selectedSquad.alive}/{selectedSquad.initialCount} ({selectedSquad.hpPct}%)
                </span>
              </div>
              <div className="w-full h-1.5 bg-[#1B140E] border border-[#4A3620] mt-0.5">
                <div
                  className="h-full bg-[#68C777] transition-all"
                  style={{ width: `${selectedSquad.hpPct}%` }}
                />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-[#D6C5AA]">
                <span>{lang === 'en' ? 'Morale' : 'Moral'}</span>
                <span className={getMoraleStateLabel(selectedSquad.morale, lang).color}>
                  {selectedSquad.morale}% ({getMoraleStateLabel(selectedSquad.morale, lang).text})
                </span>
              </div>
              <div className="w-full h-1.5 bg-[#1B140E] border border-[#4A3620] mt-0.5">
                <div
                  className={`h-full transition-all ${getMoraleStateLabel(selectedSquad.morale, lang).bar}`}
                  style={{ width: `${selectedSquad.morale}%` }}
                />
              </div>
            </div>
          </div>

          <div className="text-[10px] text-[#B6A489] flex items-center justify-between">
            <span>{lang === 'en' ? 'Target' : 'Sasaran'}:</span>
            <span className="text-[#F3E2C1] font-medium truncate max-w-[165px]">
              {selectedSquad.targetSummary}
            </span>
          </div>

          {/* Direct Squad Commands for Player Units */}
          {selectedSquad.side === 'attacker' && (
            <div className="border-t border-[#47331F] pt-2 space-y-1.5">
              {selectedSquad.canPromoteToAttack && (
                <button
                  onClick={() => {
                    if (!simRef.current) return;
                    const res = promoteSquadToAttack(simRef.current, selectedSquad.id);
                    if (res.changed) {
                      showNotice(
                        lang === 'en'
                          ? `${res.squadName} switched to Attack!`
                          : `${res.squadName} beralih ke Menyerang!`,
                      );
                    }
                    setSelectedSquad(getSquadConditionSnapshot(simRef.current, selectedSquad.id, lang));
                  }}
                  className="w-full py-1.5 px-2 rounded-sm text-[11px] font-bold flex items-center justify-center gap-1.5 bg-[#7B251A] hover:bg-[#922C1F] text-[#FFE8B6] border border-[#E68A5C] transition-colors"
                >
                  <Swords className="w-3.5 h-3.5" />
                  <span>
                    {lang === 'en' ? 'Switch to Attack (2× Click)' : 'Ubah ke Menyerang (Klik 2×)'}
                  </span>
                </button>
              )}

              <div className="grid grid-cols-3 gap-1">
                <button
                  onClick={() => {
                    if (!simRef.current) return;
                    setSquadCommandMode(simRef.current, selectedSquad.id, 'defend');
                    setSelectedSquad(getSquadConditionSnapshot(simRef.current, selectedSquad.id, lang));
                  }}
                  className={`px-1.5 py-1 text-[10px] rounded-sm border flex items-center justify-center gap-1 ${
                    selectedSquad.aiMode === 'defend_base' && !selectedSquad.manualHold
                      ? 'bg-[#1D4B30] border-[#54C77B] text-[#D7F7E0]'
                      : 'imperial-btn'
                  }`}
                >
                  <Shield className="w-2.5 h-2.5" />
                  <span>{lang === 'en' ? 'Guard' : 'Jaga'}</span>
                </button>
                <button
                  onClick={() => {
                    if (!simRef.current) return;
                    setSquadCommandMode(simRef.current, selectedSquad.id, 'hold');
                    setSelectedSquad(getSquadConditionSnapshot(simRef.current, selectedSquad.id, lang));
                  }}
                  className={`px-1.5 py-1 text-[10px] rounded-sm border flex items-center justify-center gap-1 ${
                    selectedSquad.manualHold
                      ? 'bg-[#5E4218] border-[#E6BA64] text-[#FFE4A3]'
                      : 'imperial-btn'
                  }`}
                >
                  <span>{lang === 'en' ? 'Hold' : 'Tahan'}</span>
                </button>
                <button
                  onClick={() => {
                    if (!simRef.current) return;
                    setSquadCommandMode(simRef.current, selectedSquad.id, 'rally');
                    setSelectedSquad(getSquadConditionSnapshot(simRef.current, selectedSquad.id, lang));
                  }}
                  className={`px-1.5 py-1 text-[10px] rounded-sm border flex items-center justify-center gap-1 ${
                    selectedSquad.aiMode === 'rally_gather' || selectedSquad.aiMode === 'rally_ready'
                      ? 'bg-[#5E4218] border-[#E6BA64] text-[#FFE4A3]'
                      : 'imperial-btn'
                  }`}
                >
                  <Flag className="w-2.5 h-2.5" />
                  <span>{lang === 'en' ? 'Rally' : 'Kumpul'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Theme Asset Viewer & Spritesheet Atlas Inspector Modal */}
      {showAtlasModal && atlasRef.current && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4">
          <div className="imperial-panel p-4 rounded-sm max-w-5xl w-full space-y-3">
            {(() => {
              const info = atlasRef.current!.getLoadInfo();
              const allRects = atlasRef.current!.listSpriteRects();
              const filteredRects = allRects.filter((r) => {
                if (r.key.startsWith('digit_') || r.key.startsWith('shadow_')) return false;
                if (assetFilter === 'struct') return r.key.startsWith('struct_') && !r.key.endsWith('_breached');
                if (assetFilter === 'ruin') return r.key.endsWith('_breached');
                if (assetFilter === 'nature') return r.key.startsWith('tree_') || r.key.startsWith('scatter_');
                if (assetFilter === 'unit') {
                  return (
                    r.key.includes('_attacker_0_idle_0') ||
                    ((r.key.startsWith('heavy_artillery_') || r.key.startsWith('direct_artillery_') || r.key.startsWith('field_medic_')) && r.key.endsWith('_0_idle_0')) ||
                    r.key.startsWith('banner_')
                  );
                }
                return (
                  (r.key.startsWith('struct_') && (r.key.endsWith('_0_0') || r.key.endsWith('_0_breached') || r.key.endsWith('_breached'))) ||
                  r.key.startsWith('tree_') && r.key.endsWith('_0') ||
                  r.key.startsWith('scatter_') ||
                  r.key.includes('_attacker_0_idle_0') ||
                  ((r.key.startsWith('heavy_artillery_') || r.key.startsWith('direct_artillery_') || r.key.startsWith('field_medic_')) && r.key.endsWith('_0_idle_0'))
                );
              });
              return (
                <>
                  <div className="flex items-center justify-between border-b border-[#594126] pb-2 flex-wrap gap-2">
                    <div className="space-y-0.5">
                      <h3 className="font-display text-sm font-bold text-[#F5DFAD]">
                        {lang === 'id' ? 'Viewer Aset Tema Voxel Aktif' : 'Active Theme Asset Viewer'}
                      </h3>
                      <div className="text-[11px] font-mono-num text-[#C7B497]">
                        Theme: <span className="text-[#FDE68A]">{info.themeId}</span> · Battle:{' '}
                        <span className="text-[#93C5FD]">{battleTheme}</span> · Source:{' '}
                        <span className="text-[#86EFAC]">{info.source}</span> · Server Entries:{' '}
                        <span className="text-[#FDE68A]">{info.serverEntries}</span> · Sprites:{' '}
                        <span>{allRects.length}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => setAtlasViewerTab('assets')}
                        className={`px-2.5 py-1 text-xs rounded-sm ${atlasViewerTab === 'assets' ? 'imperial-btn-primary' : 'imperial-btn'}`}
                      >
                        {lang === 'id' ? 'Daftar Aset' : 'Asset List'}
                      </button>
                      <button
                        onClick={() => setAtlasViewerTab('sheet')}
                        className={`px-2.5 py-1 text-xs rounded-sm ${atlasViewerTab === 'sheet' ? 'imperial-btn-primary' : 'imperial-btn'}`}
                      >
                        Atlas 4096×4096
                      </button>
                      <button
                        onClick={() => setShowAtlasModal(false)}
                        className="imperial-btn px-3 py-1 text-xs rounded-sm"
                      >
                        ✕
                      </button>
                    </div>
                  </div>

                  {atlasViewerTab === 'assets' ? (
                    <div className="space-y-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {([
                          ['all', lang === 'id' ? 'Ringkasan Utama' : 'Summary'],
                          ['struct', lang === 'id' ? 'Bangunan & Tembok' : 'Structures & Walls'],
                          ['nature', lang === 'id' ? 'Pohon & Alam' : 'Trees & Nature'],
                          ['unit', lang === 'id' ? 'Pasukan & Kepung' : 'Units & Siege'],
                          ['ruin', lang === 'id' ? 'Reruntuhan' : 'Ruins'],
                        ] as const).map(([fid, label]) => (
                          <button
                            key={fid}
                            onClick={() => setAssetFilter(fid)}
                            className={`px-2 py-1 text-[11px] rounded-sm ${assetFilter === fid ? 'imperial-btn-primary' : 'imperial-btn'}`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <div className="max-h-[65vh] overflow-auto imperial-inset p-2 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                        {filteredRects.length === 0 ? (
                          <div className="col-span-full py-8 text-center text-xs text-[#C7B497]">
                            {lang === 'id' ? 'Tidak ada sprite untuk filter ini.' : 'No sprites for this filter.'}
                          </div>
                        ) : (
                          filteredRects.map((item) => (
                            <div
                              key={item.key}
                              className="bg-[#18130E] border border-[#4A3622] rounded-sm p-2 flex flex-col items-center gap-1.5"
                            >
                              <canvas
                                width={84}
                                height={84}
                                className="w-[84px] h-[84px] bg-[#242C35] rounded-sm pixel-canvas"
                                ref={(el) => {
                                  if (!el || !atlasRef.current) return;
                                  const ctx = el.getContext('2d');
                                  if (!ctx) return;
                                  ctx.imageSmoothingEnabled = false;
                                  ctx.clearRect(0, 0, 84, 84);
                                  const scale = Math.min(78 / item.pxW, 78 / item.pxH);
                                  const dw = Math.max(1, Math.round(item.pxW * scale));
                                  const dh = Math.max(1, Math.round(item.pxH * scale));
                                  ctx.drawImage(
                                    atlasRef.current.canvas,
                                    item.pxX,
                                    item.pxY,
                                    item.pxW,
                                    item.pxH,
                                    Math.round((84 - dw) / 2),
                                    Math.round((84 - dh) / 2),
                                    dw,
                                    dh,
                                  );
                                }}
                              />
                              <div className="text-[10px] font-mono-num text-[#F5DFAD] truncate w-full text-center" title={item.key}>
                                {item.key}
                              </div>
                              <div className="text-[10px] font-mono-num text-[#A8967A]">
                                {item.pxW}×{item.pxH}px · map {item.worldW.toFixed(1)}×{item.worldH.toFixed(1)}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="max-h-[70vh] overflow-auto imperial-inset p-2 flex justify-center">
                      <canvas
                        ref={atlasCanvasPreviewRef}
                        width={2048}
                        height={2048}
                        className="w-full max-w-3xl aspect-square pixel-canvas bg-[#1D242B]"
                      />
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        </div>
      )}

      {showTextEditor && (
        <ThemeTextEditorModal
          themeId={voxelThemeId ?? 'default'}
          themeName={themeDisplayName}
          initialConfig={themeTextConfig}
          lang={lang}
          onSave={async (nextConfig) => {
            setThemeTextConfig(nextConfig);
            if (simRef.current) {
              simRef.current.themeTextConfig = nextConfig;
              simRef.current.unitProjectiles = nextConfig.projectiles;
              for (const q of simRef.current.squads) applySquadFormation(simRef.current, q.id, q.formation);
            }
            await saveServerVoxelThemeTextConfig(voxelThemeId ?? 'default', nextConfig).catch(() => {});
            showNotice(lang === 'en' ? 'Theme texts & projectiles updated.' : 'Teks & proyektil tema diperbarui.');
          }}
          onClose={() => setShowTextEditor(false)}
        />
      )}

      {/* Victory / Defeat Modal */}
      {hudState.winner && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70">
          <div className="imperial-panel p-6 rounded-sm max-w-md w-full text-center space-y-4">
            <div className="w-12 h-12 mx-auto flex items-center justify-center rounded-sm bg-[#3B2A18] border border-[#D4A13E]">
              {hudState.winner === playerSide ? (
                <Flag className="w-6 h-6 text-[#E6BA64]" />
              ) : (
                <Shield className="w-6 h-6 text-[#E06458]" />
              )}
            </div>
            <h2 className="font-display text-2xl font-bold text-[#F5DFAD]">
              {hudState.winner === playerSide
                ? lang === 'en'
                  ? 'Glorious Victory!'
                  : 'Kemenangan Gemilang!'
                : lang === 'en'
                  ? 'Fortress Fallen'
                  : 'Benteng Runtuh'}
            </h2>
            <p className="text-sm text-[#C7B497] font-mono-num tabular-nums">
              {lang === 'en'
                ? `Kills: ${hudState.playerKills} · Losses: ${hudState.playerLosses} · Morale: ${hudState.playerMorale}`
                : `Musuh Gugur: ${hudState.playerKills} · Pasukan Gugur: ${hudState.playerLosses} · Moral: ${hudState.playerMorale}`}
            </p>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                onClick={initBattle}
                className="imperial-btn px-4 py-2 text-xs rounded-sm flex items-center gap-1.5"
              >
                <FastForward className="w-3.5 h-3.5" />
                <span>{lang === 'en' ? 'Rematch' : 'Main Ulang'}</span>
              </button>
              <button
                onClick={() => onExitBattle(hudState.winner)}
                className="imperial-btn-primary px-5 py-2 text-xs rounded-sm"
              >
                {lang === 'en' ? 'Back to Skirmish Setup' : 'Kembali ke Pengaturan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
