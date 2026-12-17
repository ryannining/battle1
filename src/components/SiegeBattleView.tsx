import React, { useEffect, useRef, useState } from 'react';
import {
  Castle,
  ChevronLeft,
  ChevronRight,
  Clock,
  CloudRain,
  CloudSnow,
  Coins,
  FastForward,
  Flag,
  Flame,
  Hammer,
  Layers,
  Moon,
  Music,
  Package,
  Pause,
  Play,
  RotateCcw,
  Route,
  Settings,
  Shield,
  Sun,
  Sunrise,
  Sunset,
  Swords,
  Type,
  Users,
  Volume2,
  VolumeX,
  Wind,
  Wrench,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  fetchServerVoxelTheme,
  readLocalThemeBakeSettings,
  readLocalThemeTextConfig,
  resolveThemeTerrainPalette,
  saveServerVoxelThemeTextConfig,
  type ThemeTerrainPalette,
  type VoxelThemeTextConfig,
} from '../lib/voxelThemes';
import { normalizeVoxelBakeSettings, type VoxelBakeSettings } from '../types/voxel';
import ThemeTextEditorModal from './ThemeTextEditorModal';
import { UNIT_DEFINITIONS } from '../data/campaigns';
import {
  activateTacticalBuff,
  buildWebGLFrameData,
  cancelProductionQueueItem,
  clearSquadSelection,
  clickRepairStructure,
  createInitialSiegeSimulation,
  getFaction,
  getRecruitCatalog,
  getSquadConditionSnapshot,
  getWeatherModifiers,
  isPlayerTeam,
  launchRallyWave,
  MAX_SOLDIERS_PER_SIDE,
  promoteSquadToAttack,
  recruitSkirmishSquad,
  sampleFogAt,
  selectSquadAtWorld,
  setPlayerRallyPoint,
  setSquadCommandMode,
  stepSiegeSimulation,
  triggerRepairAllSafe,
  type ProductionQueueItem,
  type SiegeSimulation,
  type SquadConditionSnapshot,
  type SquadRole,
} from '../engine/siegeEngine';
import { buildPixelSpriteAtlas, type PixelSpriteAtlas } from '../engine/spriteAtlas';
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
  FactionSide,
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

const RENDER_SETTINGS_STORAGE_KEY = 'tk_render_settings_v1';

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
  const atlasCanvasPreviewRef = useRef<HTMLCanvasElement | null>(null);

  const simRef = useRef<SiegeSimulation | null>(null);
  const atlasRef = useRef<PixelSpriteAtlas | null>(null);
  const loadedThemeRef = useRef<string | null>(null);
  const atlasReadyRef = useRef<boolean>(false);
  const [atlasReady, setAtlasReady] = useState<boolean>(false);
  const [atlasProgress, setAtlasProgress] = useState<number>(0);
  const [atlasLoadLabel, setAtlasLoadLabel] = useState<string>('');
  const rendererRef = useRef<WebGL25DRenderer | null>(null);
  const camRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const zoomRef = useRef<number>(1);
  const [zoomPct, setZoomPct] = useState<number>(100);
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
  const [placingRallyFlag, setPlacingRallyFlag] = useState(false);
  const placingRallyFlagRef = useRef(false);
  placingRallyFlagRef.current = placingRallyFlag;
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
    incomeGold: 12,
    incomeGrain: 10,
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
  });

  const [muted, setMuted] = useState(soundFX.muted);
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
  const [bilinearFilter, setBilinearFilter] = useState<boolean>(savedRenderSettings.bilinearFilter ?? false);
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
  const [commandDrawerOpen, setCommandDrawerOpen] = useState(true);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const selectedSquadIdRef = useRef<string | null>(null);
  const [selectedSquad, setSelectedSquad] = useState<SquadConditionSnapshot | null>(null);

  const showNotice = (msg: string) => {
    setActionNotice(msg);
    setTimeout(() => setActionNotice((prev) => (prev === msg ? null : prev)), 2800);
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
    );
    simRef.current = sim;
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
    const localInitial = readLocalThemeTextConfig(activeThemeKey);
    if (localInitial) {
      sim.themeTextConfig = localInitial;
      if (localInitial.projectiles) sim.unitProjectiles = localInitial.projectiles;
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
        themeBakeSettingsRef.current = normalizeVoxelBakeSettings(
          data?.bakeSettings ?? data?.textConfig?.bakeSettings ?? readLocalThemeBakeSettings(activeThemeKey),
        );
        themeTerrainPaletteRef.current = resolveThemeTerrainPalette(data);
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
        if (activeThemeKey === 'default') return;
        if (data?.name) setThemeDisplayName(data.name);
        const local = readLocalThemeTextConfig(activeThemeKey);
        const mergedProjectiles = {
          ...(data?.projectiles ?? {}),
          ...(data?.textConfig?.projectiles ?? {}),
          ...(local?.projectiles ?? {}),
        };
        const merged: VoxelThemeTextConfig = {
          ...(data?.textConfig ?? {}),
          ...(local ?? {}),
          buffs: { ...(data?.textConfig?.buffs ?? {}), ...(local?.buffs ?? {}) },
          units: { ...(data?.textConfig?.units ?? {}), ...(local?.units ?? {}) },
          ...(Object.keys(mergedProjectiles).length > 0 ? { projectiles: mergedProjectiles } : {}),
        };
        setThemeTextConfig(merged);
        if (simRef.current) {
          simRef.current.themeTextConfig = merged;
          simRef.current.unitProjectiles = merged.projectiles;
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
        curAtlas.loadNanoBananaSheets(() => {
          rendererRef.current?.refreshAtlas(curAtlas);
          rendererRef.current?.setBilinearFiltering(bilinearFilterRef.current);
          loadedThemeRef.current = targetTheme;
          atlasReadyRef.current = true;
          setAtlasReady(true);
          soundFX.playHorn();
        }, voxelThemeId, (p, label) => {
          setAtlasProgress(p);
          if (label) setAtlasLoadLabel(label);
        }, battleTheme);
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
      } else if (e.key === 'Escape') {
        setPlacingRallyFlag(false);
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
          const { sprites, rects, lines, projLines, torchesWorld } = buildWebGLFrameData(
            sim,
            atlas,
            camRef.current.x,
            camRef.current.y,
            cw,
            ch,
            showTrajectoriesRef.current,
            renderZoom,
          );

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
            sprites,
            rects,
            lines,
            projLines,
          });
          const renderElapsed = performance.now() - tRen0;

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
            mctx.fillStyle = tPal?.soilRich ?? '#2E271C';
            mctx.fillRect(0, 0, mw, mh);

            const hs = sim.landscape.heightSize;
            const sx = mw / hs;
            const sy = mh / hs;
            for (let y = 0; y < hs; y += 2) {
              for (let x = 0; x < hs; x += 2) {
                const mIdx = (y * hs + x) * 4;
                if (sim.landscape.terrainMasks[mIdx] > 55) {
                  mctx.fillStyle = tPal?.waterDeep ?? '#3A748A';
                  mctx.fillRect(x * sx, y * sy, Math.ceil(sx * 2), Math.ceil(sy * 2));
                } else if (sim.landscape.terrainMasks[mIdx + 1] > 75) {
                  mctx.fillStyle = tPal?.roadDirt ?? '#8F8064';
                  mctx.fillRect(x * sx, y * sy, Math.ceil(sx * 2), Math.ceil(sy * 2));
                }
              }
            }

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

  const handleCanvasMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const wasActive = dragRef.current.active;
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    if (!wasActive || wasMoved || e.button !== 0) return;

    const sim = simRef.current;
    if (!sim) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ix = camRef.current.x + (e.clientX - rect.left) / zoomRef.current;
    const iy = camRef.current.y + (e.clientY - rect.top) / zoomRef.current;
    const { wx, wy } = screenIsoToWorld(sim.landscape, ix, iy);

    if (placingRallyFlagRef.current) {
      setPlayerRallyPoint(sim, wx, wy);
      setPlacingRallyFlag(false);
      setRecruitRole('rally');
      showNotice(
        lang === 'en'
          ? 'Rally Flag placed! Double-click flag to launch ready troops.'
          : 'Bendera Kumpul dipasang! Dobel-klik bendera untuk menyerbu.',
      );
      return;
    }

    // 1. Check if player clicked on a squad (reveals Squad Condition Inspector)
    const hitSq = selectSquadAtWorld(sim, wx, wy, 20);
    if (hitSq) {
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

    // 3. Clicked empty ground -> deselect squad
    if (selectedSquadIdRef.current) {
      clearSquadSelection(sim);
      selectedSquadIdRef.current = null;
      setSelectedSquad(null);
    }
  };

  const handleCanvasDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const sim = simRef.current;
    if (!sim) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ix = camRef.current.x + (e.clientX - rect.left) / zoomRef.current;
    const iy = camRef.current.y + (e.clientY - rect.top) / zoomRef.current;
    const { wx, wy } = screenIsoToWorld(sim.landscape, ix, iy);

    // Check if player double-clicked on the Rally Flag -> launch ready squads near flag (OTW squads keep gathering)
    const distToFlag = Math.hypot(wx - sim.playerRallyPoint.x, wy - sim.playerRallyPoint.y);
    if (distToFlag <= 34) {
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

  const handleCanvasContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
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
  const enemyPalacePct = Math.round(
    (hudState.enemyPalaceHp / Math.max(1, hudState.enemyPalaceMaxHp)) * 100,
  );
  const moraleInfo = getMoraleStateLabel(hudState.playerMorale, lang);
  const isCustomVoxelTheme = Boolean(voxelThemeId && voxelThemeId !== 'default' && voxelThemeId !== 'three_kingdoms');
  const hasExplicitThemeActor = Boolean(
    leadOfficer?.id.startsWith('theme_actor_') &&
      !['theme_vanguard', 'theme_bastion', 'theme_legion'].includes(leadOfficer.factionId),
  );
  const displayPlayerTag = hasExplicitThemeActor
    ? playerHanzi || themeTextConfig.playerFactionTag?.trim() || 'P1'
    : themeTextConfig.playerFactionTag?.trim() || (isCustomVoxelTheme ? playerHanzi || 'P1' : playerHanzi);
  const displayEnemyTag = hasExplicitThemeActor
    ? enemyHanzi || themeTextConfig.enemyFactionTag?.trim() || 'AI'
    : themeTextConfig.enemyFactionTag?.trim() || (isCustomVoxelTheme ? enemyHanzi || 'AI' : enemyHanzi);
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
    <div className="relative w-full h-full overflow-hidden select-none bg-[#18130E]">
      {/* WebGL 2.5D Isometric Voxel Battlefield (100%–400% Native Voxel Zoom) */}
      <canvas
        ref={mainCanvasRef}
        onMouseDown={handleCanvasMouseDown}
        onMouseMove={handleCanvasMouseMove}
        onMouseUp={handleCanvasMouseUp}
        onDoubleClick={handleCanvasDoubleClick}
        onWheel={handleCanvasWheel}
        onContextMenu={handleCanvasContextMenu}
        style={{ imageRendering: bilinearFilter ? 'auto' : 'pixelated' }}
        className={`w-full h-full block cursor-grab active:cursor-grabbing ${bilinearFilter ? '' : 'pixel-canvas'}`}
      />

      {/* Settings Tab / Panel (Internal Resolution, Bilinear Filter, Projectile Blend) */}
      {showSettingsModal && (
        <div className="absolute top-[52px] right-2 z-40 w-72 imperial-panel p-3.5 rounded-sm shadow-2xl space-y-3">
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
                [0.5, '0.5× (Pixelated)'],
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
            {atlasLoadLabel === 'bake' && (
              <p className="text-[11px] px-2.5 py-1.5 rounded-sm border border-[#966824] bg-[#26190B] text-[#F5C56B]">
                {lang === 'en'
                  ? 'Warning: Pre-baked server atlas missing/outdated — auto-baking in browser.'
                  : 'Peringatan: Atlas server belum dibake / ada perubahan — sedang auto-bake di browser.'}
              </p>
            )}
            <div className="space-y-1">
              <div className="h-1.5 w-48 mx-auto rounded-full bg-[#3c2f1e] overflow-hidden">
                <div
                  className="h-full bg-[#E6BA64] transition-[width] duration-150 ease-out"
                  style={{ width: `${Math.round(atlasProgress * 100)}%` }}
                />
              </div>
              <div className="text-[10px] font-mono-num tabular-nums text-[#D8C08A]">
                {Math.round(atlasProgress * 100)}% ·{' '}
                {lang === 'en' ? 'baking assets' : 'membakar aset'}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Action Notice Banner */}
      {actionNotice && (
        <div className="fixed top-[56px] left-1/2 -translate-x-1/2 z-30 imperial-panel px-3.5 py-1.5 rounded-sm text-xs text-[#F5DFAD] border-[#D4A13E]">
          {actionNotice}
        </div>
      )}

      {/* Top Strategic Macro Bar */}
      <header className="absolute top-0 left-0 right-0 z-20 flex items-center justify-between gap-2 px-3 py-1.5 imperial-panel border-x-0 border-t-0">
        {/* Left: Exit + Dual Fortress HP + Population + Civilian Economy + Army Morale */}
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            onClick={() => onExitBattle(hudState.winner)}
            className="imperial-btn px-2.5 py-1 text-xs rounded-sm whitespace-nowrap shrink-0"
          >
            {lang === 'en' ? 'Setup' : 'Menu'}
          </button>

          {/* Fortress Palace HP & Troops (supports 2..4 factions!) */}
          {hudState.factionSnapshots.length > 2 ? (
            <div className="flex items-center gap-1 shrink-0">
              {hudState.factionSnapshots.map((fs) => (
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

              <span className="text-[10px] text-[#9E8B6E] font-display">VS</span>

              <div className="flex items-center gap-1.5 px-2 py-0.5 bg-[#1B3152] border border-[#4E7EC2] rounded-sm">
                <span className="font-display text-xs font-bold text-[#DCEBFF]">{displayEnemyTag}</span>
                <div className="w-14">
                  <div className="flex justify-between text-[10px] font-mono-num tabular-nums text-[#DCEBFF] leading-none">
                    <span>{hudState.defenderAlive}</span>
                    <span>{enemyPalacePct}%</span>
                  </div>
                  <div className="w-full h-1.5 bg-[#0D1A2E] mt-0.5">
                    <div
                      className="h-full bg-[#5290E6] transition-all"
                      style={{ width: `${enemyPalacePct}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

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
              <span className="text-[10px] text-[#B6A489]">+{hudState.incomeGold}/s</span>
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

          <button
            onClick={() => setShowTextEditor(true)}
            className={`imperial-btn px-2 py-1 text-[11px] rounded-sm flex items-center gap-1 ${showTextEditor ? 'imperial-btn-primary' : ''}`}
            title={lang === 'id' ? 'Customisasi Teks Tema & Unit UI' : 'Customize Theme & Unit UI Texts'}
          >
            <Type className="w-3.5 h-3.5 text-[#E6BA64]" />
            <span className="hidden xl:inline">{lang === 'id' ? 'Teks Tema' : 'Texts'}</span>
          </button>
          <button
            onClick={() => setShowSettingsModal((v) => !v)}
            className={`imperial-btn p-1.5 rounded-sm ${showSettingsModal ? 'imperial-btn-primary' : ''}`}
            title={lang === 'id' ? 'Pengaturan Grafis & Proyektil' : 'Graphics & Projectile Settings'}
          >
            <Settings className="w-3.5 h-3.5 text-[#D4A13E]" />
          </button>
          <button
            onClick={() => setShowAtlasModal(true)}
            className="imperial-btn p-1.5 rounded-sm"
            title="Inspect Voxel Spritesheet Atlas (4096×4096)"
          >
            <Layers className="w-3.5 h-3.5 text-[#D4A13E]" />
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
          <button
            onClick={() => {
              soundFX.musicMuted = !soundFX.musicMuted;
              setMusicMuted(soundFX.musicMuted);
            }}
            className={`imperial-btn p-1.5 rounded-sm ${musicMuted ? 'opacity-55' : 'text-[#E6BA64]'}`}
            title={lang === 'id' ? 'Musik SNES MIDI On/Off' : 'SNES MIDI Music On/Off'}
          >
            <Music className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => {
              soundFX.muted = !soundFX.muted;
              setMuted(soundFX.muted);
            }}
            className="imperial-btn p-1.5 rounded-sm"
            title="Mute / Unmute"
          >
            {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>
          <button onClick={initBattle} className="imperial-btn p-1.5 rounded-sm" title="Restart Skirmish">
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Left Collapsible Fortress & Recruitment Management Drawer */}
      <aside className="absolute top-[52px] left-2 z-20 flex items-start gap-1 pointer-events-none">
        {commandDrawerOpen && (
          <div className="w-60 imperial-panel p-2.5 rounded-sm pointer-events-auto space-y-2.5 max-h-[calc(100vh-195px)] overflow-y-auto">
            {/* Compact Economy & Morale fallback on narrower viewports */}
            <div className="flex xl:hidden flex-col gap-1 text-[11px] font-mono-num tabular-nums border-b border-[#47331F] pb-1.5">
              <div className="flex items-center justify-between text-[#F5DFAD]">
                <span>
                  {lang === 'en' ? 'Civ' : 'Sipil'}: {hudState.civilianPop} ({hudState.totalPop}/{hudState.popCap})
                </span>
                <span className={moraleInfo.color}>
                  {lang === 'en' ? 'Morale' : 'Moral'} {hudState.playerMorale} ({moraleInfo.text})
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#F0C665]">
                  {hudState.gold}$ (+{hudState.incomeGold}/s)
                </span>
                <span className="text-[#99D17B]">
                  {hudState.grain} Gd (+{hudState.incomeGrain}/s)
                </span>
              </div>
            </div>

            {/* Enemy-Free Fortress Repair */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-display text-[11px] font-bold text-[#F5DFAD] flex items-center gap-1">
                  <Hammer className="w-3.5 h-3.5 text-[#E6BA64]" />
                  <span>{themeTextConfig.repairTitle?.trim() || (lang === 'en' ? 'Base Repair' : 'Perbaikan Markas')}</span>
                </span>
                <button
                  onClick={() => {
                    if (!simRef.current) return;
                    simRef.current.autoRepairPlayer = !simRef.current.autoRepairPlayer;
                    setHudState((h) => ({ ...h, autoRepair: !h.autoRepair }));
                  }}
                  className={`px-1.5 py-0.5 text-[10px] rounded-sm font-semibold ${
                    hudState.autoRepair ? 'imperial-btn-primary' : 'imperial-btn'
                  }`}
                >
                  Auto: {hudState.autoRepair ? 'ON' : 'OFF'}
                </button>
              </div>

              <button
                onClick={() => {
                  if (!simRef.current) return;
                  const res = triggerRepairAllSafe(simRef.current, playerSide);
                  if (res.started > 0) {
                    showNotice(
                      lang === 'en'
                        ? `Repairing ${res.started} safe structures.`
                        : `Memperbaiki ${res.started} struktur aman.`,
                    );
                  } else if (res.cooling > 0) {
                    showNotice(
                      lang === 'en'
                        ? `${res.cooling} destroyed structures waiting for rebuild cooldown.`
                        : `${res.cooling} bangunan hancur masih menunggu jeda perbaikan.`,
                    );
                  } else if (res.blocked > 0) {
                    showNotice(
                      lang === 'en'
                        ? `Blocked: clear enemies near ${res.blocked} structures first!`
                        : `Terblokir: singkirkan musuh di sekitar ${res.blocked} struktur dulu!`,
                    );
                  } else {
                    showNotice(
                      lang === 'en'
                        ? 'All fortress structures are intact.'
                        : 'Semua struktur benteng masih utuh.',
                    );
                  }
                }}
                className="w-full imperial-btn px-2 py-1 text-[11px] rounded-sm flex items-center justify-between"
              >
                <span className="flex items-center gap-1">
                  <Wrench className="w-3 h-3 text-[#7EE092]" />
                  <span>{lang === 'en' ? 'Repair Safe' : 'Perbaiki Aman'}</span>
                </span>
                <span className="font-mono-num tabular-nums text-[#E6BA64]">
                  {hudState.damagedSafe}
                </span>
              </button>

              {hudState.damagedBlocked > 0 && (
                <div className="text-[10px] text-[#F28268] leading-tight px-0.5">
                  {hudState.damagedBlocked}{' '}
                  {lang === 'en'
                    ? 'damaged blocked by nearby enemies.'
                    : 'struktur rusak terblokir (ada musuh).'}
                </div>
              )}
            </div>

            {/* In-Battle Recruitment + Attack / Defend Selector */}
            <div className="space-y-2 border-t border-[#47331F] pt-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-display font-bold text-[#F5DFAD]">
                  {themeTextConfig.recruitTitle?.trim() || (lang === 'en' ? 'Recruit Units' : 'Rekrut Unit')}
                </span>
                <span
                  className={`text-[10px] font-semibold ${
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
              <div className="space-y-1">
                <div className="text-[10px] text-[#B6A489] flex items-center justify-between">
                  <span>{lang === 'en' ? 'Recruit Role' : 'Tugas Pasukan Baru'}</span>
                  <span className="font-mono-num tabular-nums text-[#D6C5AA]">
                    {hudState.defendingSquads} {lang === 'en' ? 'def' : 'jaga'}
                    {hudState.retreatingSquads > 0
                      ? ` · ${hudState.retreatingSquads} ${lang === 'en' ? 'retreat' : 'mundur'}`
                      : ''}
                  </span>
                </div>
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
                  title={lang === 'en' ? 'Press Y then click map to place Rally Flag. Double-click flag to attack!' : 'Tekan Y lalu klik peta untuk pasang Bendera Kumpul. Dobel-klik bendera untuk menyerang!'}
                >
                  <Flag className="w-3 h-3" />
                  <span>
                    {placingRallyFlag
                      ? lang === 'en'
                        ? 'Click Map for Rally Flag (Y)...'
                        : 'Klik Peta untuk Bendera Kumpul (Y)...'
                      : lang === 'en'
                        ? '[Y] Place Rally Flag (2×Click = Attack)'
                        : '[Y] Pasang Bendera Kumpul (2×Klik = Serang)'}
                  </span>
                </button>
              </div>

              {/* Unit Recruit Buttons (with Gold, Grain & Civilian Pop cost) */}
              <div className="grid grid-cols-2 gap-1">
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
                      className={`imperial-btn px-1.5 py-1.5 rounded-sm text-left disabled:opacity-45 ${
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
                      <div className="flex items-center justify-between text-[11px] font-semibold text-[#F3E2C1]">
                        <span className="truncate">{opt.shortLabel}</span>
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
                      </div>
                      <div className="flex items-center justify-between text-[9px] font-mono-num tabular-nums mt-0.5 gap-0.5">
                        <span className="text-[#F0C665]">{opt.goldCost}$</span>
                        <span className="text-[#99D17B]">{opt.grainCost}Gd</span>
                        <span className={lackPop ? 'text-[#FF8A7A] font-bold' : 'text-[#D6C5AA]'}>
                          {opt.popCost}P
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Production Queue Strip (Numberless, with Timers & Click-to-Cancel Refund) */}
              {hudState.productionQueue.length > 0 && (
                <div className="border-t border-[#47331F] pt-2 space-y-1">
                  <div className="flex items-center justify-between text-[10px] text-[#B6A489]">
                    <span className="font-display font-bold text-[#F5DFAD]">
                      {lang === 'en' ? 'Training Queue' : 'Antrian Produksi'} ({hudState.productionQueue.length})
                    </span>
                    <span>{lang === 'en' ? 'Click: Cancel' : 'Klik: Batal'}</span>
                  </div>
                  <div className="space-y-1 max-h-28 overflow-y-auto pr-0.5">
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
                          className={`relative overflow-hidden w-full px-2 py-1 rounded-sm border flex items-center justify-between text-[10px] ${
                            item.pausedByDamage
                              ? 'bg-[#2C1412]/95 border-[#A63A2E]'
                              : 'bg-[#1A1510]/95 border-[#6E5634] hover:border-[#D4A13E]'
                          }`}
                        >
                          <span
                            className={`absolute left-0 bottom-0 h-[2px] transition-all duration-150 ${
                              item.pausedByDamage
                                ? 'bg-[#E85B48]'
                                : item.role === 'defend'
                                  ? 'bg-[#54C77B]'
                                  : 'bg-[#E6BA64]'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`text-[9px] font-bold uppercase ${
                                item.role === 'defend' ? 'text-[#7EE092]' : 'text-[#F09C67]'
                              }`}
                            >
                              {item.role === 'defend'
                                ? lang === 'en'
                                  ? 'DEF'
                                  : 'JAGA'
                                : lang === 'en'
                                  ? 'ATK'
                                  : 'SERANG'}
                            </span>
                            <span className="text-[#F3E2C1] font-medium truncate">
                              {lang === 'en' ? shortUnit.en : shortUnit.id}
                            </span>
                          </span>
                          <span className="flex items-center gap-0.5 shrink-0 font-mono-num tabular-nums">
                            {item.pausedByDamage ? (
                              <span className="text-[#FF8A7A] font-bold">MOGOK</span>
                            ) : isFirstForFacility ? (
                              <>
                                <Clock className="w-2.5 h-2.5 text-[#E6BA64]" />
                                <span className="text-[#FFE484] font-bold">{secLeft}s</span>
                              </>
                            ) : (
                              <span className="text-[#9E8B6E]">{lang === 'en' ? 'Wait' : 'Antri'}</span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        <button
          onClick={() => setCommandDrawerOpen((o) => !o)}
          className="imperial-panel p-1 rounded-sm pointer-events-auto text-[#E6BA64] hover:bg-[#3A2919]"
          title="Toggle Fortress Management Panel"
        >
          {commandDrawerOpen ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
        </button>
      </aside>

      {/* Bottom Strategic Dock (Minimap + Tactical Buffs + Live Battle Log) */}
      <footer className="absolute bottom-0 left-0 right-0 z-20 flex items-end justify-between gap-2 p-2 pointer-events-none">
        <div className="flex items-end gap-2 pointer-events-none">
          {/* Minimap */}
          <div className="w-48 imperial-panel p-1.5 rounded-sm pointer-events-auto flex flex-col shrink-0">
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
              className="w-full h-[104px] imperial-inset cursor-pointer pixel-canvas"
            />
            <div className="text-[10px] text-[#B6A489] mt-1 flex justify-between px-0.5">
              <span>{lang === 'en' ? 'Drag: Pan' : 'Drag: Geser'}</span>
              <span>{lang === 'en' ? 'Click: Inspect · 2×Click: Attack' : 'Klik: Cek Regu · 2×Klik: Serang'}</span>
            </div>
          </div>

          {/* Tactical Buffs Dock (Applies to Autonomous Army) */}
          <div className="imperial-panel p-2 rounded-sm pointer-events-auto flex items-center gap-2.5">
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

            <div className="grid grid-cols-3 gap-1.5">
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
                    className={`px-2.5 py-1.5 rounded-sm text-left min-w-[92px] transition-colors disabled:opacity-55 ${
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
        <div className="w-80 imperial-panel p-2 rounded-sm pointer-events-auto">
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
                    setSquadCommandMode(simRef.current, selectedSquad.id, 'retreat');
                    setSelectedSquad(getSquadConditionSnapshot(simRef.current, selectedSquad.id, lang));
                  }}
                  className={`px-1.5 py-1 text-[10px] rounded-sm border flex items-center justify-center gap-1 ${
                    selectedSquad.aiMode === 'retreat_recover'
                      ? 'bg-[#193A52] border-[#54B6EB] text-[#CBEBFF]'
                      : 'imperial-btn'
                  }`}
                >
                  <span>{lang === 'en' ? 'Retreat' : 'Mundur'}</span>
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
