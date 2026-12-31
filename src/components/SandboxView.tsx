import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Circle,
  Download,
  Flag,
  FolderOpen,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Save,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Square,
  Swords,
  Trash2,
  Trees,
  Upload,
  Volume2,
  VolumeX,
  Waves,
} from 'lucide-react';
import {
  buildContinuousLandscape,
  pointInPolygon,
  sampleClosedSpline,
  terrainSeedFromString,
  TREE_MAX_HP,
} from '../engine/landscapeGenerator';
import {
  applySandboxTeamOrder,
  applyThemeStructureHp,
  applyThemeUnitStats,
  buildWebGLFrameData,
  createCustomSandboxSimulation,
  getBaseUnitStats,
  getUnitStatsForSide,
  placeSandboxStructure,
  placeSandboxTemplate,
  refreshSimObstacleGrids,
  spawnSandboxSquadAt,
  stepSiegeSimulation,
  syncAttackClipFrames,
  unitSpacingFromVoxelBbox,
  type SiegeSimulation,
} from '../engine/siegeEngine';
import { characterFootprintVoxels } from '../engine/voxel';
import type { PixelSpriteAtlas } from '../engine/spriteAtlas';
import {
  DEFAULT_ZBUFFER_EFFECTS,
  sampleHeightAt,
  screenIsoToWorld,
  WebGL25DRenderer,
  worldToIso25D,
} from '../engine/webgl25d';
import { soundFX } from '../lib/audio';
import { loadSavedRenderSettings } from '../lib/renderSettings';
import { listFortressTemplates, rotateTemplateStructures } from '../lib/fortressTemplates';
import {
  bakeAndCacheThemeAtlas,
  clearBakeVariantCache,
  fetchCachedThemeData,
  getCachedBakeVariant,
  listCachedBakeVariants,
  loadCachedSpriteAtlas,
  precacheThemes,
} from '../lib/themeCache';
import {
  battleThemeIdForVoxelTheme,
  listServerVoxelThemes,
  readLocalThemeImpactFx,
  readLocalThemeTextConfig,
  readLocalThemeUnitStats,
  resolveThemeTerrainPalette,
  saveServerVoxelThemeBalance,
  writeLocalThemeTextConfig,
  writeLocalThemeUnitStats,
  type ThemeTerrainPalette,
  type ThemeUnitStats,
  type ThemeUnitStatsEntry,
  type VoxelThemeData,
  type VoxelThemeSummary,
  type VoxelThemeTextConfig,
} from '../lib/voxelThemes';
import { isIslandMapJson, islandMapToSandboxScene, parseIslandMapFile } from '../engine/islandMap';
import { DEFAULT_TERRAIN_GEN } from '../types/game';
import type {
  FacingAngle,
  FactionSide,
  FormationType,
  LandscapeSpline,
  PlacedStructure,
  TerrainGenOptions,
  TimeOfDay,
  UnitTypeId,
  WeatherType,
} from '../types/game';
import {
  computeRecordBBox,
  DEFAULT_VIDEO_TITLE_CONFIG,
  drawVideoTitleOnCanvas,
  RECORD_ASPECT_PRESETS,
  type VideoTitleConfig,
} from '../lib/videoTitleOverlay';
import {
  DEFAULT_VOXEL_BAKE_SETTINGS,
  normalizeVoxelBakeSettings,
  type VoxelBakeSettings,
} from '../types/voxel';
import {
  downloadSandboxScene,
  nextRotation,
  SANDBOX_BAKE_PRESETS,
  SANDBOX_PLACEABLE_STRUCTURES,
  SANDBOX_SIDE_META,
  SANDBOX_UNIT_TYPES,
  type SandboxAspectPreset,
  type SandboxGroupSpec,
  type SandboxSceneData,
  type SandboxTeamOrder,
  type SandboxToolMode,
} from '../types/sandbox';

type PanelTab = 'theme' | 'troops' | 'terrain' | 'groups';


const UNIT_COUNTS = [1, 5, 10, 20, 50, 100];
const WORLD_SIZES = [800, 1200, 1600, 2000];
// Autosave scene sandbox ke localStorage supaya edit (peta, pasukan, bangunan,
// sungai/jalan, hutan) tetap ada setelah refresh.
const SANDBOX_AUTOSAVE_KEY = 'battlesandbox_scene_autosave_v1';
function loadAutosavedSandboxScene(): SandboxSceneData | null {
  try {
    const raw = localStorage.getItem(SANDBOX_AUTOSAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SandboxSceneData;
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.groups)) return null;
    return parsed;
  } catch {
    return null;
  }
}
const FORMATIONS: FormationType[] = ['line', 'wedge', 'square', 'shield_wall', 'loose', 'siege_column'];
const SCATTER_KINDS = ['grass_tuft', 'grass_tall', 'rock_small', 'rock_cluster', 'rock_boulder', 'rock_slab', 'rock_spire'] as const;

interface BalloonProjection {
  id: string;
  label: string;
  subtitle?: string;
  color: string;
  alive: number;
  x: number;
  y: number;
  atkMult: number;
  defMult: number;
}

export const SandboxView: React.FC<{ onBack?: () => void }> = ({ onBack }) => {
  // Error overlay: setiap error runtime tampil di layar (bukan layar hitam
  // tanpa info) — untuk debugging cepat.
  useEffect(() => {
    const show = (msg: string) => {
      let el = document.getElementById('sbx-error-overlay');
      if (!el) {
        el = document.createElement('div');
        el.id = 'sbx-error-overlay';
        el.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(60,0,0,0.92);color:#fff;padding:16px;font:12px/1.5 monospace;white-space:pre-wrap;overflow:auto';
        document.body.appendChild(el);
      }
      el.textContent += msg + '\n\n';
    };
    const onErr = (e: ErrorEvent) => {
      show(`RUNTIME ERROR: ${e.message}\n${e.filename}:${e.lineno}:${e.colno}\n${(e.error && e.error.stack) || ''}`);
    };
    const onRej = (e: PromiseRejectionEvent) => {
      const r = e.reason as Error | undefined;
      show(`UNHANDLED REJECTION: ${String(e.reason)}\n${r && r.stack ? r.stack : ''}`);
    };
    window.addEventListener('error', onErr);
    window.addEventListener('unhandledrejection', onRej);
    return () => {
      window.removeEventListener('error', onErr);
      window.removeEventListener('unhandledrejection', onRej);
    };
  }, []);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<WebGL25DRenderer | null>(null);
  const simRef = useRef<SiegeSimulation | null>(null);
  const mainAtlasRef = useRef<PixelSpriteAtlas | null>(null);
  const extraAtlasesRef = useRef<PixelSpriteAtlas[]>([]);
  const atlasByThemeRef = useRef<Map<string, PixelSpriteAtlas>>(new Map());
  const themeDataRef = useRef<Map<string, VoxelThemeData>>(new Map());
  const splinesRef = useRef<LandscapeSpline[]>([]);
  // Heightmap dasar (sebelum sungai/parit spline digali) supaya edit spline tidak
  // mengulang galian atau menghapus danau/lembah hasil generate & sculpt.
  const baseHeightmapRef = useRef<{ worldSize: number; heightSize: number; data: Float32Array } | null>(null);
  const activeSplinePtsRef = useRef<Array<{ x: number; y: number }>>([]);
  const hoverWorldRef = useRef<{ wx: number; wy: number } | null>(null);
  const dragSplineNodeRef = useRef<{ splineIdx: number; ptIdx: number } | null>(null);
  const [splineCount, setSplineCount] = useState<number>(0);
  const camRef = useRef<{ x: number; y: number }>({ x: -240, y: 240 });
  const camTargetRef = useRef<{ x: number; y: number }>({ x: -240, y: 240 });
  const camVelRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const zoomRef = useRef<number>(1.0);
  const zoomTargetRef = useRef<number>(1.0);
  const zoomVelRef = useRef<number>(0);
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; camX: number; camY: number; moved: boolean }>({
    active: false, startX: 0, startY: 0, camX: 0, camY: 0, moved: false,
  });
  const shakeRef = useRef<number>(0);
  const keysRef = useRef<Set<string>>(new Set());
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const sceneFileInputRef = useRef<HTMLInputElement | null>(null);
  const snapshotRef = useRef<SandboxSceneData | null>(null);
  // Scene tersimpan (autosave) — dipulihkan sekali setelah tema utama siap.
  const [autosaveInitial] = useState<SandboxSceneData | null>(() => loadAutosavedSandboxScene());
  const pendingAutosaveRef = useRef<SandboxSceneData | null>(autosaveInitial);
  const hadAutosaveOnMountRef = useRef<boolean>(autosaveInitial !== null);
  const lastAutosaveJsonRef = useRef<string>('');
  const serializeSceneRef = useRef<(() => SandboxSceneData) | null>(null);

  const [panelOpen, setPanelOpen] = useState(true);
  const [tab, setTab] = useState<PanelTab>('troops');
  const [themes, setThemes] = useState<VoxelThemeSummary[]>([]);
  const [mainThemeId, setMainThemeId] = useState<string>(() => autosaveInitial?.mainThemeId || 'kerajaan_nobunaga');
  const [teamThemeIds, setTeamThemeIds] = useState<Partial<Record<FactionSide, string>>>({});
  const [teamNames, setTeamNames] = useState<Partial<Record<FactionSide, string>>>({});
  const teamNamesRef = useRef(teamNames);
  teamNamesRef.current = teamNames;
  const [teamOrders, setTeamOrders] = useState<Partial<Record<FactionSide, SandboxTeamOrder>>>({});
  const [teamOrderPoints, setTeamOrderPoints] = useState<Partial<Record<FactionSide, Partial<Record<SandboxTeamOrder, { x: number; y: number }>>>>>({});
  const teamOrdersRef = useRef(teamOrders);
  const teamOrderPointsRef = useRef(teamOrderPoints);
  teamOrdersRef.current = teamOrders;
  teamOrderPointsRef.current = teamOrderPoints;
  const [worldSize, setWorldSize] = useState<number>(() => autosaveInitial?.worldSize || 1200);
  const [weather, setWeather] = useState<WeatherType>('clear');
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('noon');
  const [terrainBlendRadius, setTerrainBlendRadius] = useState<number>(220);
  const [winOnPalaceDestroyed, setWinOnPalaceDestroyed] = useState<boolean>(true);

  const [bakeSettings, setBakeSettings] = useState<VoxelBakeSettings>(() => ({ ...DEFAULT_VOXEL_BAKE_SETTINGS }));
  const [showAdvancedBake, setShowAdvancedBake] = useState(false);
  const [baking, setBaking] = useState(false);
  const [bakeProgress, setBakeProgress] = useState(0);
  const [cachedVariants, setCachedVariants] = useState<string[]>([]);

  const [tool, setTool] = useState<SandboxToolMode>('unit');
  const [selectedSide, setSelectedSide] = useState<FactionSide>('attacker');
  const spawnThemeId = teamThemeIds[selectedSide] ?? mainThemeId;
  const [selectedUnit, setSelectedUnit] = useState<UnitTypeId>('spearman');
  const [unitCount, setUnitCount] = useState<number>(20);
  const [formation, setFormation] = useState<FormationType>('line');
  const [selectedStructure, setSelectedStructure] = useState<PlacedStructure['type']>('wall_h');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('classic_moat_bastion');
  const [rotation, setRotation] = useState<FacingAngle>(0);
  const [placeBreached, setPlaceBreached] = useState<boolean>(false);
  const [splineWidth, setSplineWidth] = useState<number>(26);
  const [terrainSeed, setTerrainSeed] = useState<string>('studio');
  // PLAN-AIR-DALAM: opsi generator terrain (danau/laut/air dalam) + kepadatan hutan.
  const [terrainGen, setTerrainGen] = useState<TerrainGenOptions>({ ...DEFAULT_TERRAIN_GEN, lakeCount: 1, forestCount: 1 });
  const terrainGenRef = useRef(terrainGen);
  terrainGenRef.current = terrainGen;
  const [forestDensity, setForestDensity] = useState<number>(1);
  const forestDensityRef = useRef(1);
  forestDensityRef.current = forestDensity;
  const [sculptRadius, setSculptRadius] = useState<number>(80);
  const [sculptStrength, setSculptStrength] = useState<number>(4);
  const [floraCount, setFloraCount] = useState<number>(10);
  const [floraRadius, setFloraRadius] = useState<number>(60);
  const [activeSplineCount, setActiveSplineCount] = useState<number>(0);

  const [paused, setPaused] = useState(true);
  const [speed, setSpeed] = useState<1 | 2 | 3>(1);
  const speedRef = useRef<number>(1);
  speedRef.current = speed;
  const [slowMoActive, setSlowMoActive] = useState(false);
  const slowMoActiveRef = useRef(false);
  slowMoActiveRef.current = slowMoActive;
  const [slowMoPct, setSlowMoPct] = useState(25);
  const slowMoPctRef = useRef(25);
  slowMoPctRef.current = slowMoPct;
  const smoothSpeedRef = useRef(1);
  const voxelDebrisRef = useRef<Array<{
    x: number; y: number; z: number;
    vx: number; vy: number; vz: number;
    size: number; r: number; g: number; b: number;
    life: number; maxLife: number;
  }>>([]);
  const breachedSetRef = useRef<Set<string>>(new Set());
  const victoryPauseTimerRef = useRef<number | null>(null);
  const GFX_STORAGE_KEY = 'battlesandbox_gfx_v1';
  const loadSavedGfx = () => {
    try {
      const raw = localStorage.getItem(GFX_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Partial<{
        cinematicGfx: boolean;
        resScale: 0.35 | 0.4 | 0.5 | 0.75 | 1;
        bilinearFilter: boolean;
        voxelTerrain: boolean;
        terrainDetail: boolean;
        grassShader: boolean;
        brightness: number;
        acesToneMap: boolean;
        showUnitArrows: boolean;
        showSquadLabels: boolean;
        gfxEffects: { softParticles: boolean; dynamicGlow: boolean; depthOfField: boolean; ssr: boolean };
      }>) : {};
    } catch {
      return {};
    }
  };
  const savedGfxRef = useRef(loadSavedGfx());
  const [cinematicGfx, setCinematicGfx] = useState<boolean>(() => savedGfxRef.current.cinematicGfx ?? true);
  const [showGfxModal, setShowGfxModal] = useState(false);
  // Tuning stat pasukan ringkas (versi sederhana Tuning & FX Balance Lab).
  const [showTuning, setShowTuning] = useState(false);
  const [tuningUnit, setTuningUnit] = useState<UnitTypeId>('shieldman');
  const [tuningStats, setTuningStats] = useState<ThemeUnitStats>({});
  const [tuningText, setTuningText] = useState<VoxelThemeTextConfig>({});
  const [tuningDrafts, setTuningDrafts] = useState<Record<string, string>>({});
  const [tuningSaving, setTuningSaving] = useState(false);
  const [resScale, setResScale] = useState<0.35 | 0.4 | 0.5 | 0.75 | 1>(() => savedGfxRef.current.resScale ?? 0.5);
  const [bilinearFilter, setBilinearFilter] = useState<boolean>(() => savedGfxRef.current.bilinearFilter ?? false);
  const [voxelTerrain, setVoxelTerrain] = useState<boolean>(() => savedGfxRef.current.voxelTerrain ?? false);
  const [terrainDetail, setTerrainDetail] = useState<boolean>(() => savedGfxRef.current.terrainDetail ?? false);
  const [grassShader, setGrassShader] = useState<boolean>(() => savedGfxRef.current.grassShader ?? true);
  const [brightness, setBrightness] = useState<number>(() => savedGfxRef.current.brightness ?? 50);
  const [acesToneMap, setAcesToneMap] = useState<boolean>(() => savedGfxRef.current.acesToneMap ?? true);
  const [showUnitArrows, setShowUnitArrows] = useState<boolean>(() => savedGfxRef.current.showUnitArrows ?? false);
  const [showSquadLabels, setShowSquadLabels] = useState<boolean>(() => savedGfxRef.current.showSquadLabels ?? true);
  const showSquadLabelsRef = useRef(showSquadLabels);
  showSquadLabelsRef.current = showSquadLabels;
  const balloonElsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const markerElsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const teamLabelElsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const [gfxEffects, setGfxEffects] = useState(() => savedGfxRef.current.gfxEffects ?? {
    softParticles: false,
    dynamicGlow: false,
    depthOfField: false,
    ssr: false,
  });
  useEffect(() => {
    try {
      localStorage.setItem(
        GFX_STORAGE_KEY,
        JSON.stringify({ cinematicGfx, resScale, bilinearFilter, voxelTerrain, terrainDetail, grassShader, brightness, acesToneMap, showUnitArrows, showSquadLabels, gfxEffects }),
      );
    } catch {
      // ignore storage quota errors
    }
  }, [cinematicGfx, resScale, bilinearFilter, voxelTerrain, terrainDetail, grassShader, brightness, acesToneMap, showUnitArrows, showSquadLabels, gfxEffects]);
  const [muted, setMuted] = useState(soundFX.muted);
  const [aspectPreset, setAspectPreset] = useState<SandboxAspectPreset>('full');
  const aspectPresetRef = useRef<SandboxAspectPreset>(aspectPreset);
  aspectPresetRef.current = aspectPreset;
  const [recordFhd, setRecordFhd] = useState<boolean>(false);
  const recordFhdRef = useRef<boolean>(false);
  recordFhdRef.current = recordFhd;
  const [showTitleModal, setShowTitleModal] = useState(false);
  const [videoTitle, setVideoTitle] = useState<VideoTitleConfig>(() => {
    try {
      const raw = localStorage.getItem('battlesandbox_title_v1');
      if (raw) return { ...DEFAULT_VIDEO_TITLE_CONFIG, ...JSON.parse(raw) };
    } catch {
      // ignore
    }
    return { ...DEFAULT_VIDEO_TITLE_CONFIG };
  });
  const videoTitleRef = useRef<VideoTitleConfig>(videoTitle);
  videoTitleRef.current = videoTitle;
  useEffect(() => {
    try {
      localStorage.setItem('battlesandbox_title_v1', JSON.stringify(videoTitle));
    } catch {
      // ignore
    }
  }, [videoTitle]);
  const recordCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const titleOverlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const titleOverlayKeyRef = useRef<string>('');
  const titleRecCacheRef = useRef<{ key: string; canvas: HTMLCanvasElement } | null>(null);
  const aliveBySquadRef = useRef<Map<string, number>>(new Map());
  const bboxElRef = useRef<HTMLDivElement | null>(null);
  const bboxLabelRef = useRef<HTMLDivElement | null>(null);
  const [recArmed, setRecArmed] = useState(false);
  const [recording, setRecording] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string>('Siap — klik atau drag aset ke peta');
  const [groups, setGroups] = useState<SandboxGroupSpec[]>([]);
  const [balloons, setBalloons] = useState<BalloonProjection[]>([]);
  const [teamLabels, setTeamLabels] = useState<Array<{ side: FactionSide; label: string; color: string; alive: number; x: number; y: number }>>([]);
  const [orderMarkers, setOrderMarkers] = useState<Array<{ key: string; side: FactionSide; label: string; orderLabel: string; color: string; active: boolean; x: number; y: number }>>([]);
  const [atlasRev, setAtlasRev] = useState(0);

  const templates = useMemo(() => listFortressTemplates(), []);

  const notify = useCallback((msg: string) => {
    setStatusMsg(msg);
  }, []);

  const syncExtraAtlases = useCallback(() => {
    const sim = simRef.current;
    if (!sim) return;
    const extras: PixelSpriteAtlas[] = [];
    const indexByTheme = new Map<string, number>();
    for (const [tid, at] of atlasByThemeRef.current.entries()) {
      if (tid === mainThemeId) continue;
      extras.push(at);
      indexByTheme.set(tid, extras.length);
    }
    extraAtlasesRef.current = extras;
    rendererRef.current?.setExtraAtlases(extras);
    const nextSideAtlasIndex: Partial<Record<FactionSide, number>> = {};
    for (const sideMeta of SANDBOX_SIDE_META) {
      const tid = sim.sideThemeIds?.[sideMeta.side];
      if (tid && tid !== mainThemeId) {
        const idx = indexByTheme.get(tid);
        if (idx) nextSideAtlasIndex[sideMeta.side] = idx;
      }
    }
    sim.sideAtlasIndex = nextSideAtlasIndex;
  }, [mainThemeId]);

  // Samakan dengan Balance Lab / in-game: terapkan stat unit, proyektil, impact FX,
  // textConfig (formationDensity, retreatChancePct, structureHpMult) dan unitSpacing
  // dari tema ke simulasi Sandbox. Tanpa ini Sandbox memakai stat dasar + formasi
  // rapat (menggumpal) + retreat default.
  const applyThemeDataToSim = useCallback((sim: SiegeSimulation, primaryId: string) => {
    const data = themeDataRef.current.get(primaryId) ?? null;
    const localStats = readLocalThemeUnitStats(primaryId);
    const mergedStats = {
      ...((data?.unitStats ?? {}) as Record<string, unknown>),
      ...((localStats ?? {}) as Record<string, unknown>),
    };
    applyThemeUnitStats(Object.keys(mergedStats).length > 0 ? mergedStats : null);

    const local = readLocalThemeTextConfig(primaryId);
    const localImp = readLocalThemeImpactFx(primaryId);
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
    const mergedText = {
      ...(data?.textConfig ?? {}),
      ...(local ?? {}),
      buffs: { ...(data?.textConfig?.buffs ?? {}), ...(local?.buffs ?? {}) },
      units: { ...(data?.textConfig?.units ?? {}), ...(local?.units ?? {}) },
      ...(Object.keys(mergedProjectiles).length > 0 ? { projectiles: mergedProjectiles } : {}),
      ...(Object.keys(mergedImpactFx).length > 0 ? { impactFx: mergedImpactFx } : {}),
    };
    sim.themeTextConfig = mergedText;
    sim.unitProjectiles = mergedProjectiles;
    sim.unitImpactFx = mergedImpactFx;

    if (data?.unitFootprints) {
      sim.unitSpacing = Object.fromEntries(
        Object.entries(data.unitFootprints).map(
          ([id, bbox]) => [id, unitSpacingFromVoxelBbox(bbox)] as const,
        ),
      ) as Partial<Record<UnitTypeId, number>>;
    } else if (data?.entries) {
      sim.unitSpacing = Object.fromEntries(
        data.entries.flatMap((e) => {
          const gs = e.gameSlot;
          if (!gs || (gs.kind !== 'unit' && gs.kind !== 'siege') || !gs.id || !e.character) return [];
          return [[gs.id, unitSpacingFromVoxelBbox(characterFootprintVoxels(e.character))] as const];
        }),
      ) as Partial<Record<UnitTypeId, number>>;
    }

    // Tema tamu per tim (sama seperti SiegeBattleView).
    const sideUnitStats: NonNullable<SiegeSimulation['sideUnitStats']> = {};
    const sideProjectiles: NonNullable<SiegeSimulation['sideProjectiles']> = {};
    const sideImpactFx: NonNullable<SiegeSimulation['sideImpactFx']> = {};
    const sideTextConfig: NonNullable<SiegeSimulation['sideThemeTextConfig']> = {};
    for (const meta of SANDBOX_SIDE_META) {
      const tid = sim.sideThemeIds?.[meta.side];
      if (!tid || tid === primaryId) continue;
      const gd = themeDataRef.current.get(tid);
      if (!gd) continue;
      const gLocalStats = readLocalThemeUnitStats(tid) as Record<string, unknown> | undefined;
      sideUnitStats[meta.side] = {
        ...((gd.unitStats ?? {}) as Record<string, Record<string, number | undefined>>),
        ...((gLocalStats ?? {}) as Record<string, Record<string, number | undefined>>),
      };
      const gp = { ...(gd.projectiles ?? {}), ...(gd.textConfig?.projectiles ?? {}) };
      if (Object.keys(gp).length > 0) sideProjectiles[meta.side] = gp;
      const gf = { ...(gd.impactFx ?? {}), ...(gd.textConfig?.impactFx ?? {}) };
      if (Object.keys(gf).length > 0) sideImpactFx[meta.side] = gf;
      if (gd.textConfig) sideTextConfig[meta.side] = gd.textConfig;
    }
    sim.sideUnitStats = sideUnitStats;
    sim.sideProjectiles = sideProjectiles;
    sim.sideImpactFx = sideImpactFx;
    sim.sideThemeTextConfig = sideTextConfig;
    applyThemeStructureHp(sim);

    // Rescale HP prajurit yang sudah ada mengikuti stat tema (seperti in-game).
    for (const s of sim.soldiers) {
      if (!s.alive) continue;
      const st = getUnitStatsForSide(sim, s.side, s.unitType) as { hp?: number };
      const nextMax = typeof st.hp === 'number' && st.hp > 0 ? st.hp : s.maxHp;
      if (s.maxHp !== nextMax) {
        const ratio = s.maxHp > 0 ? s.hp / s.maxHp : 1;
        s.maxHp = nextMax;
        s.hp = Math.max(1, Math.min(nextMax, Math.round(nextMax * ratio)));
      }
    }
  }, []);

  // ---- Tuning stat pasukan ringkas (versi sederhana Tuning & FX Balance Lab) ----
  // Edit stat unit + kerapatan formasi + HP benteng + peluang mundur untuk tema
  // utama Sandbox. Perubahan langsung dipakai (apply live) & disimpan di browser.
  const buildTuningDraft = useCallback((themeId: string) => {
    const data = themeDataRef.current.get(themeId) ?? null;
    const localStats = readLocalThemeUnitStats(themeId);
    const stats: ThemeUnitStats = {
      ...((data?.unitStats ?? {}) as ThemeUnitStats),
      ...((localStats ?? {}) as ThemeUnitStats),
    };
    const localText = readLocalThemeTextConfig(themeId);
    const mergedProjectiles = {
      ...(data?.projectiles ?? {}),
      ...(data?.textConfig?.projectiles ?? {}),
      ...(localText?.projectiles ?? {}),
    };
    const mergedImpactFx = {
      ...(data?.impactFx ?? {}),
      ...(data?.textConfig?.impactFx ?? {}),
      ...(localText?.impactFx ?? {}),
      ...(readLocalThemeImpactFx(themeId) ?? {}),
    };
    const text: VoxelThemeTextConfig = {
      ...(data?.textConfig ?? {}),
      ...(localText ?? {}),
      buffs: { ...(data?.textConfig?.buffs ?? {}), ...(localText?.buffs ?? {}) },
      units: { ...(data?.textConfig?.units ?? {}), ...(localText?.units ?? {}) },
      ...(Object.keys(mergedProjectiles).length > 0 ? { projectiles: mergedProjectiles } : {}),
      ...(Object.keys(mergedImpactFx).length > 0 ? { impactFx: mergedImpactFx } : {}),
    };
    return { stats, text, projectiles: mergedProjectiles, impactFx: mergedImpactFx };
  }, []);

  useEffect(() => {
    if (!showTuning) return;
    const d = buildTuningDraft(mainThemeId);
    setTuningStats(d.stats);
    setTuningText(d.text);
    setTuningDrafts({});
  }, [showTuning, mainThemeId, buildTuningDraft]);

  const applySandboxTuning = useCallback((nextStats: ThemeUnitStats, nextText: VoxelThemeTextConfig) => {
    writeLocalThemeUnitStats(mainThemeId, nextStats);
    writeLocalThemeTextConfig(mainThemeId, nextText);
    setTuningStats(nextStats);
    setTuningText(nextText);
    const sim = simRef.current;
    if (sim) applyThemeDataToSim(sim, mainThemeId);
  }, [mainThemeId, applyThemeDataToSim]);

  const setTuningStatField = (unit: UnitTypeId, key: keyof ThemeUnitStatsEntry, raw: string) => {
    const next: ThemeUnitStats = { ...tuningStats };
    const entry: ThemeUnitStatsEntry = { ...(next[unit] ?? {}) };
    if (raw.trim() === '') delete entry[key];
    else {
      const v = Number(raw);
      if (!Number.isFinite(v)) return;
      entry[key] = v;
    }
    if (Object.keys(entry).length === 0) delete next[unit];
    else next[unit] = entry;
    applySandboxTuning(next, tuningText);
  };

  const setTuningPowerPct = (unit: UnitTypeId, pctRaw: number) => {
    const base = getBaseUnitStats(unit);
    const pct = Math.max(5, Math.round(pctRaw));
    const entry: ThemeUnitStatsEntry = {
      ...(tuningStats[unit] ?? {}),
      hp: Math.max(1, Math.round(((base.hp ?? 100) * pct) / 100)),
      attack: Math.max(1, Math.round(((base.attack ?? 10) * pct) / 100)),
    };
    applySandboxTuning({ ...tuningStats, [unit]: entry }, tuningText);
  };

  const resetTuningUnit = (unit: UnitTypeId) => {
    const next: ThemeUnitStats = { ...tuningStats };
    delete next[unit];
    setTuningDrafts((prev) => {
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(prev)) if (!k.startsWith(`${unit}.`)) out[k] = v;
      return out;
    });
    applySandboxTuning(next, tuningText);
  };

  const setTuningTextNumber = (
    key: 'formationDensity' | 'structureHpMult' | 'retreatChancePct',
    value: number | undefined,
  ) => {
    const next: VoxelThemeTextConfig = { ...tuningText };
    if (value === undefined) delete next[key];
    else next[key] = value;
    applySandboxTuning(tuningStats, next);
  };

  const saveTuningToTheme = async () => {
    setTuningSaving(true);
    try {
      const projectiles = tuningText.projectiles ?? {};
      const impactFx = tuningText.impactFx ?? {};
      const textConfig: VoxelThemeTextConfig = { ...tuningText, projectiles, impactFx };
      await saveServerVoxelThemeBalance(mainThemeId, {
        unitStats: tuningStats,
        textConfig,
        projectiles,
        impactFx,
      });
      notify('Tuning pasukan tersimpan ke tema (server + browser)');
    } catch (err) {
      notify(`Tuning tersimpan di browser (server gagal: ${err instanceof Error ? err.message : String(err)})`);
    } finally {
      setTuningSaving(false);
    }
  };

  const resetSquadOrderState = useCallback((sq: {
    stuckCheckAt?: number;
    stuckCount?: number;
    stuckRecoveries?: number;
    orderMoveTimer?: number;
    waypoints?: unknown;
    pathTargetX?: number;
    pathTargetY?: number;
  }) => {
    sq.stuckCheckAt = undefined;
    sq.stuckCount = 0;
    sq.stuckRecoveries = 0;
    sq.orderMoveTimer = 0;
    sq.waypoints = undefined;
    sq.pathTargetX = undefined;
    sq.pathTargetY = undefined;
  }, []);

  const handleSelectTeamTheme = useCallback((themeId: string) => {
    setTeamThemeIds((prev) => ({ ...prev, [selectedSide]: themeId }));
    const sim = simRef.current;
    if (sim) {
      sim.sideThemeIds = { ...(sim.sideThemeIds ?? {}), [selectedSide]: themeId };
      syncExtraAtlases();
      applyThemeDataToSim(sim, mainThemeId);
    }
  }, [selectedSide, syncExtraAtlases, applyThemeDataToSim, mainThemeId]);

  const handleSelectTeamOrder = useCallback((order: SandboxTeamOrder) => {
    setTeamOrders((prev) => ({ ...prev, [selectedSide]: order }));
    setTool('team_point');
    const pt = teamOrderPointsRef.current[selectedSide]?.[order];
    const sim = simRef.current;
    if (sim) {
      applySandboxTeamOrder(sim, selectedSide, order, pt);
      for (const sq of sim.squads) if (sq.side === selectedSide) resetSquadOrderState(sq);
    }
    const sideMeta = SANDBOX_SIDE_META.find((m) => m.side === selectedSide)!;
    const lbl = order === 'hold' ? 'Tahan' : order === 'rally' ? 'Kumpul' : 'Serang';
    notify(`${sideMeta.label}: ${lbl} — klik peta untuk taruh titik ${lbl}`);
  }, [selectedSide, notify]);

  /** Ambil heightmap dasar (tanpa galian sungai/parit) dari landscape yang ada. */
  const deriveBaseHeightmap = useCallback((ls: SiegeSimulation['landscape']): Float32Array => {
    const base = Float32Array.from(ls.heightmap);
    const masks = ls.terrainMasks;
    if (masks && masks.length === base.length * 4) {
      for (let i = 0; i < base.length; i++) {
        const rv = masks[i * 4] / 255;
        if (rv > 0) {
          const rd = masks[i * 4 + 1] / 255;
          base[i] += rv * 2.0 * (1 - rd * 0.75);
        }
      }
    }
    return base;
  }, []);

  const rebuildTerrain = useCallback((nextSplines?: LandscapeSpline[], seedOverride?: string, opts?: { regenNature?: boolean }) => {
    const sim = simRef.current;
    if (!sim) return;
    const prevLs = sim.landscape;
    const prevSplines = splinesRef.current;
    const splines = nextSplines ?? splinesRef.current;
    const regen = !!opts?.regenNature;
    // Edit spline (sungai/jalan/hutan) = pertahankan heightmap & danau yang ada.
    const keepHeightmap = nextSplines !== undefined && seedOverride === undefined && !regen;
    splinesRef.current = splines;
    const prevTrees = prevLs.trees;
    const prevScatters = prevLs.scatters;
    const useSeed = seedOverride ?? terrainSeed;
    const ws = worldSize;
    // Zona hutan prosedural lama dipertahankan (kecuali Generate Ulang) supaya
    // menambah sungai/jalan tidak memindahkan hutan.
    const prevSplineForestCount = prevSplines.filter((sp) => sp.kind === 'forest_zone' && sp.points.length >= 3).length;
    const prevProcForests = regen ? [] : prevLs.forestZones.slice(prevSplineForestCount);
    let baseHeight: Float32Array | null = null;
    if (keepHeightmap) {
      const cached = baseHeightmapRef.current;
      if (cached && cached.worldSize === prevLs.worldSize && cached.heightSize === prevLs.heightSize) {
        baseHeight = cached.data;
      } else {
        baseHeight = deriveBaseHeightmap(prevLs);
        baseHeightmapRef.current = { worldSize: prevLs.worldSize, heightSize: prevLs.heightSize, data: baseHeight };
      }
    }
    const mapData = {
      id: `battlesandbox_${useSeed}`,
      title: 'Battle Sandbox',
      description: '',
      gridSize: 32,
      worldSize: ws,
      heightSize: prevLs.heightSize,
      terrain: [],
      structures: [],
      attackerSpawn: { x: ws * 0.25, y: ws * 0.5 },
      defenderSpawn: { x: ws * 0.75, y: ws * 0.5 },
      // Samakan dengan createCustomSandboxSimulation supaya penempatan danau
      // (menghindari spawn/town) sama seperti peta awal — dulu [] membuat danau pindah.
      townBounds: [
        { minX: ws * 0.25 - 65, minY: ws * 0.5 - 67, maxX: ws * 0.25 + 65, maxY: ws * 0.5 + 67, centerX: ws * 0.25, centerY: ws * 0.5 },
        { minX: ws * 0.75 - 65, minY: ws * 0.5 - 67, maxX: ws * 0.75 + 65, maxY: ws * 0.5 + 67, centerX: ws * 0.75, centerY: ws * 0.5 },
      ],
      splines,
      placedStructures: sim.structures,
      treeDensity: forestDensity,
      ...(baseHeight ? { heightmap: Array.from(baseHeight) } : {}),
      // PLAN-AIR-DALAM: seed string -> integer (dulu seed cuma ganti id, terrain tidak berubah).
      terrainGen: { ...terrainGen, seed: terrainSeedFromString(useSeed), forestCount: regen ? terrainGen.forestCount : 0 },
    };
    const ls = buildContinuousLandscape(mapData);
    if (!regen) {
      // Poligon hutan prosedural lama dipasang kembali; poligon spline (forest_zone)
      // memakai hasil baru dari daftar splines saat ini.
      const newSplineZones = ls.forestZones;
      if (prevProcForests.length > 0) {
        ls.forestZones = [...newSplineZones, ...prevProcForests];
        if (prevLs.terrainMasks.length === ls.terrainMasks.length) {
          // Pertahankan mask rumput (channel A) zona hutan lama.
          for (let i = 0; i < ls.heightSize * ls.heightSize; i++) {
            const a = prevLs.terrainMasks[i * 4 + 3];
            if (a > ls.terrainMasks[i * 4 + 3]) ls.terrainMasks[i * 4 + 3] = a;
          }
        }
      }
      // Pohon di dalam poligon hutan spline dibangun ulang mengikuti poligon
      // terbaru (tambah/edit/hapus polygon hutan); pohon lain dipertahankan.
      const oldSplineZones = prevSplines
        .filter((sp) => sp.kind === 'forest_zone' && sp.points.length >= 3)
        .map((sp) => sampleClosedSpline(sp.points, 10));
      const freshZoneTrees = ls.trees.filter((t) => t.inForestZone);
      const keptTrees = prevTrees.filter((t) => {
        for (const z of oldSplineZones) if (pointInPolygon(t.x, t.y, z)) return false;
        for (const z of newSplineZones) if (pointInPolygon(t.x, t.y, z)) return false;
        return true;
      });
      const cell = 24;
      const gap2 = 7 * 7;
      const grid = new Map<string, Array<{ x: number; y: number }>>();
      const addToGrid = (t: { x: number; y: number }) => {
        const key = `${Math.floor(t.x / cell)},${Math.floor(t.y / cell)}`;
        const arr = grid.get(key);
        if (arr) arr.push({ x: t.x, y: t.y });
        else grid.set(key, [{ x: t.x, y: t.y }]);
      };
      for (const t of keptTrees) addToGrid(t);
      const acceptedFresh: typeof freshZoneTrees = [];
      for (const t of freshZoneTrees) {
        const gx = Math.floor(t.x / cell);
        const gy = Math.floor(t.y / cell);
        let near = false;
        for (let oy = -1; oy <= 1 && !near; oy++) {
          for (let ox = -1; ox <= 1 && !near; ox++) {
            const arr = grid.get(`${gx + ox},${gy + oy}`);
            if (!arr) continue;
            for (const p of arr) {
              const dx = p.x - t.x;
              const dy = p.y - t.y;
              if (dx * dx + dy * dy < gap2) { near = true; break; }
            }
          }
        }
        if (near) continue;
        acceptedFresh.push(t);
        addToGrid(t);
      }
      ls.trees = [...keptTrees, ...acceptedFresh];
      ls.scatters = prevScatters;
    }
    if (!keepHeightmap) baseHeightmapRef.current = null;
    sim.landscape = ls;
    // PLAN-AIR-DALAM: landscape baru = collider air dalam & zona hutan baru —
    // bangun ulang obstacle + nav grid (sebelumnya grid basi setelah rebuild).
    refreshSimObstacleGrids(sim);
    rendererRef.current?.uploadLandscape(ls);
  }, [worldSize, terrainSeed, terrainGen, forestDensity, deriveBaseHeightmap]);

  const finishActiveSpline = useCallback(() => {
    const pts = activeSplinePtsRef.current;
    if (tool !== 'river' && tool !== 'road' && tool !== 'forest') return;
    const kind = tool === 'forest' ? 'forest_zone' : tool === 'river' ? 'river' : 'road';
    const minPts = kind === 'forest_zone' ? 3 : 2;
    if (pts.length < minPts) {
      notify(kind === 'forest_zone' ? 'Poligon hutan butuh minimal 3 titik' : 'Spline butuh minimal 2 titik');
      return;
    }
    const next: LandscapeSpline[] = [
      ...splinesRef.current,
      {
        id: `sbx_${kind}_${Date.now()}`,
        kind,
        width: splineWidth,
        ...(kind === 'forest_zone' ? { closed: true } : {}),
        points: [...pts],
      },
    ];
    activeSplinePtsRef.current = [];
    setActiveSplineCount(0);
    setSplineCount(next.length);
    rebuildTerrain(next);
    notify(kind === 'forest_zone' ? 'Poligon hutan ditambahkan!' : `${kind === 'river' ? 'Sungai' : 'Jalan'} ditambahkan!`);
  }, [tool, splineWidth, rebuildTerrain, notify]);

  const sculptTerrainAt = useCallback((wx: number, wy: number, mode: 'raise' | 'lower' | 'flatten') => {
    const sim = simRef.current;
    if (!sim) return;
    const ls = sim.landscape;
    const hs = ls.heightSize;
    const hm = ls.heightmap;
    const ws = ls.worldSize;
    const step = ws / (hs - 1);
    const masks = ls.terrainMasks;
    const waterLevel = ls.deepWaterLevel ?? terrainGenRef.current.waterLevel ?? -3;
    const rCells = Math.max(1, Math.ceil(sculptRadius / step));
    const cx = wx / step;
    const cy = wy / step;
    const targetH = sampleHeightAt(ls, wx, wy);
    const x0 = Math.max(0, Math.floor(cx - rCells));
    const x1 = Math.min(hs - 1, Math.ceil(cx + rCells));
    const y0 = Math.max(0, Math.floor(cy - rCells));
    const y1 = Math.min(hs - 1, Math.ceil(cy + rCells));
    let changed = false;
    for (let gy = y0; gy <= y1; gy++) {
      for (let gx = x0; gx <= x1; gx++) {
        const dx = gx - cx;
        const dy = gy - cy;
        const d = Math.hypot(dx, dy) / rCells;
        if (d >= 1) continue;
        const falloff = (1 - d * d) * (1 - d * d);
        const idx = gy * hs + gx;
        const prevH = hm[idx];
        if (mode === 'raise') {
          hm[idx] = Math.min(48, hm[idx] + sculptStrength * falloff);
        } else if (mode === 'lower') {
          hm[idx] = Math.max(-18, hm[idx] - sculptStrength * falloff);
        } else {
          hm[idx] = hm[idx] + (targetH - hm[idx]) * Math.min(1, falloff * 0.6);
        }
        // Ikut ubah heightmap dasar supaya sculpt tidak hilang saat spline diedit.
        const baseRef = baseHeightmapRef.current;
        if (baseRef && baseRef.data.length === hm.length) baseRef.data[idx] += hm[idx] - prevH;
        // Ryan: sculpt TIDAK menulis mask air lagi — danau digenerate dari
        // bitmap kedalaman (h <= waterLevel) oleh renderer (water fill polygon).
        // Mask R di terrain data hanya milik sungai (spline) & parit benteng.
        changed = true;
      }
    }
    if (changed) {
      rendererRef.current?.uploadLandscape(ls);
    }
  }, [sculptRadius, sculptStrength]);

  const initSim = useCallback((ws: number, themeId: string) => {
    baseHeightmapRef.current = null;
    const sim = createCustomSandboxSimulation({
      worldSize: ws,
      battleTheme: battleThemeIdForVoxelTheme(themeId),
      weather,
      timeOfDay,
      splines: splinesRef.current,
      terrainGen: terrainGenRef.current,
      treeDensity: forestDensityRef.current,
    });
    sim.townBlendRadius = terrainBlendRadius;
    sim.winOnPalaceDestroyed = winOnPalaceDestroyed;
    sim.showUnitArrows = showUnitArrows;
    // Ryan 26 Des: Biarkan Mayat — baca dari store pengaturan render game utama.
    sim.keepCorpses = loadSavedRenderSettings().keepCorpses ?? false;
    sim.gore = loadSavedRenderSettings().gore ?? true;
    sim.paused = true;
    sim.speedMultiplier = speed;
    applyThemeDataToSim(sim, themeId);
    voxelDebrisRef.current = [];
    breachedSetRef.current = new Set(sim.structures.filter((st) => st.breached || st.hp <= 0).map((st) => st.id));
    victoryPauseTimerRef.current = null;
    simRef.current = sim;
    setPaused(true);
    setGroups([]);
    if (rendererRef.current) {
      rendererRef.current.uploadLandscape(sim.landscape);
    } else if (canvasRef.current && mainAtlasRef.current) {
      rendererRef.current = new WebGL25DRenderer(canvasRef.current, mainAtlasRef.current, sim.landscape);
      rendererRef.current.setBilinearFiltering(false);
    }
    const center = worldToIso25D(ws * 0.5, ws * 0.5, 0);
    const cw = canvasRef.current?.clientWidth || 1280;
    const ch = canvasRef.current?.clientHeight || 720;
    camRef.current = { x: center.x - cw / 2, y: center.y - ch / 2 };
    camTargetRef.current = { ...camRef.current };
    camVelRef.current = { x: 0, y: 0 };
    zoomTargetRef.current = zoomRef.current;
    zoomVelRef.current = 0;
    syncExtraAtlases();
    applyThemeDataToSim(sim, themeId);
  }, [weather, timeOfDay, terrainBlendRadius, winOnPalaceDestroyed, showUnitArrows, speed, syncExtraAtlases, applyThemeDataToSim]);

  const handleClearMap = useCallback(() => {
    splinesRef.current = [];
    setSplineCount(0);
    activeSplinePtsRef.current = [];
    setActiveSplineCount(0);
    setTeamOrderPoints({});
    teamOrderPointsRef.current = {};
    setOrderMarkers([]);
    markerElsRef.current.clear();
    setBalloons([]);
    balloonElsRef.current.clear();
    setTeamLabels([]);
    teamLabelElsRef.current.clear();
    if (simRef.current) simRef.current.sandboxAttackPoints = {};
    victoryPauseTimerRef.current = null;
    initSim(worldSize, mainThemeId);
    notify('Peta, sungai/jalan, pasukan & titik perintah dibersihkan');
  }, [initSim, worldSize, mainThemeId, notify]);

  // Initial theme list + precache
  useEffect(() => {
    let cancelled = false;
    void listServerVoxelThemes()
      .then((res) => {
        if (cancelled) return;
        setThemes(res.themes);
        const startId = res.themes.some((t) => t.id === 'kerajaan_nobunaga')
          ? 'kerajaan_nobunaga'
          : res.activeThemeId || res.themes[0]?.id || 'kerajaan_nobunaga';
        // Jangan timpa tema scene autosave yang sedang dipulihkan.
        if (!hadAutosaveOnMountRef.current) setMainThemeId(startId);
        void precacheThemes(res.themes, {
          priorityThemeId: hadAutosaveOnMountRef.current ? mainThemeId : startId,
          shouldCancel: () => cancelled,
        });
      })
      .catch(() => {
        if (!cancelled) notify('Gagal memuat daftar tema dari server');
      });
    return () => { cancelled = true; };
  }, [notify]);

  // Load main theme atlas & init sim
  useEffect(() => {
    let cancelled = false;
    const bt = battleThemeIdForVoxelTheme(mainThemeId);
    void Promise.all([
      fetchCachedThemeData(mainThemeId).catch(() => null),
      loadCachedSpriteAtlas(mainThemeId, bt).catch(() => null),
    ]).then(([data, atlas]) => {
      if (cancelled) return;
      if (data) themeDataRef.current.set(mainThemeId, data);
      if (atlas) {
        mainAtlasRef.current = atlas;
        atlasByThemeRef.current.set(mainThemeId, atlas);
        if (rendererRef.current) {
          rendererRef.current.refreshAtlas(atlas);
        }
        setAtlasRev((r) => r + 1);
      }
      setCachedVariants(listCachedBakeVariants(mainThemeId));
      const pending = pendingAutosaveRef.current;
      if (pending && pending.mainThemeId === mainThemeId && (pending.worldSize || 1200) === worldSize) {
        // Pulihkan scene terakhir (autosave) alih-alih generate peta baru.
        pendingAutosaveRef.current = null;
        loadSceneData(pending);
        lastAutosaveJsonRef.current = '';
        notify(`Scene terakhir dipulihkan (${pending.name || 'sandbox'})`);
        return;
      }
      pendingAutosaveRef.current = null;
      initSim(worldSize, mainThemeId);
      notify(`Tema "${mainThemeId}" siap (${worldSize}×${worldSize})`);
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mainThemeId, worldSize]);

  // Preload spawn theme atlas if different
  useEffect(() => {
    if (!spawnThemeId || atlasByThemeRef.current.has(spawnThemeId)) return;
    let cancelled = false;
    void Promise.all([
      fetchCachedThemeData(spawnThemeId).catch(() => null),
      loadCachedSpriteAtlas(spawnThemeId, battleThemeIdForVoxelTheme(spawnThemeId)).catch(() => null),
    ]).then(([data, atlas]) => {
      if (cancelled) return;
      if (data) themeDataRef.current.set(spawnThemeId, data);
      if (atlas) {
        atlasByThemeRef.current.set(spawnThemeId, atlas);
        syncExtraAtlases();
        setAtlasRev((r) => r + 1);
      }
      if (data && simRef.current) applyThemeDataToSim(simRef.current, mainThemeId);
    });
    return () => { cancelled = true; };
  }, [spawnThemeId, syncExtraAtlases, applyThemeDataToSim, mainThemeId]);

  // Sync env settings
  useEffect(() => {
    const sim = simRef.current;
    if (!sim) return;
    sim.weather = weather;
    sim.timeOfDay = timeOfDay;
    sim.townBlendRadius = terrainBlendRadius;
    sim.winOnPalaceDestroyed = winOnPalaceDestroyed;
    sim.showUnitArrows = showUnitArrows;
    sim.speedMultiplier = speed;
    voxelDebrisRef.current = [];
    breachedSetRef.current = new Set(sim.structures.filter((st) => st.breached || st.hp <= 0).map((st) => st.id));
    victoryPauseTimerRef.current = null;
  }, [weather, timeOfDay, terrainBlendRadius, winOnPalaceDestroyed, showUnitArrows, speed]);

  // Keyboard shortcuts: R rotate, Space pause/play, WASD pan, Enter finish spline
  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const k = e.key.toLowerCase();
      keysRef.current.add(k);
      if (k === 'q') {
        setSlowMoActive((prev) => {
          const next = !prev;
          notify(next ? `Slow-Mo ON (${slowMoPctRef.current}%) [Q]` : `Slow-Mo OFF (${speedRef.current}×) [Q]`);
          return next;
        });
      } else if (k === 'g') {
        shakeRef.current = Math.max(shakeRef.current, 12);
        soundFX.playSubBassPunch(0.95, 0);
        notify('Gempa layar [G]');
      } else if (k === 'r') {
        setRotation((prev) => {
          const n = nextRotation(prev);
          notify(`Rotasi bangunan: ${n * 90}°`);
          return n;
        });
      } else if (k === 'd' && (tool === 'structure' || tool === 'template')) {
        setPlaceBreached((prev) => {
          const next = !prev;
          notify(`Mode bangunan: ${next ? 'RUBUH / HANCUR (D)' : 'UTUH (D)'}`);
          return next;
        });
      } else if (e.key === 'Enter' && activeSplinePtsRef.current.length >= 2) {
        finishActiveSpline();
      } else if (e.key === 'Escape') {
        activeSplinePtsRef.current = [];
        setActiveSplineCount(0);
        setTool('select');
        notify('Mode kursor (Esc)');
      } else if (e.key.toLowerCase() === 'k') {
        // Debug wireframe triangle terrain (garis merah)
        const on = rendererRef.current?.toggleWireframe();
        notify(`Wireframe terrain: ${on ? 'ON' : 'OFF'} (K)`);
      } else if (e.key.toLowerCase() === 'l') {
        // Debug lighting murni (grayscale, tanpa warna terrain/air)
        const on = rendererRef.current?.toggleLightDebug();
        notify(`Debug lighting: ${on ? 'ON' : 'OFF'} (L)`);
      } else if (e.key.toLowerCase() === 'h') {
        // Debug ketinggian: H (biner) -> H lagi (field biru->merah) -> H lagi (matik)
        const mode = rendererRef.current?.toggleHeightDebug();
        notify(`Debug ketinggian: ${mode === 1 ? 'biner (H)' : mode === 2 ? 'field (H)' : 'OFF'} [mode ${mode}]`);
      } else if (e.key.toLowerCase() === 'j') {
        // Debug: sembunyikan poligon air
        const on = rendererRef.current?.toggleWaterPolygon();
        notify(`Poligon air: ${on ? 'ON' : 'OFF'} (J)`);
      } else if (e.key.toLowerCase() === 'm') {
        // Debug: matikan shader air di terrain (murni terrain)
        const on = rendererRef.current?.toggleTerrainWaterPaint();
        notify(`Shader air terrain: ${on ? 'ON' : 'OFF'} (M)`);
      }
    };
    const onUp = (e: KeyboardEvent) => keysRef.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }, [tool, finishActiveSpline, notify]);

  // Main render loop
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let balloonTick = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const sim = simRef.current;
      const canvas = canvasRef.current;
      const renderer = rendererRef.current;
      const atlas = mainAtlasRef.current;
      if (atlas && sim && !sim.attackClipFrames) syncAttackClipFrames(sim, atlas);

      if (canvas) {
        const dpr = resScale < 1 ? 1 : Math.min(2, window.devicePixelRatio || 1);
        const w = Math.max(1, Math.round(canvas.clientWidth * dpr * resScale));
        const h = Math.max(1, Math.round(canvas.clientHeight * dpr * resScale));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
      }

      const panSpd = (560 / Math.max(0.25, zoomTargetRef.current)) * dt;
      if (keysRef.current.has('w') || keysRef.current.has('arrowup')) camTargetRef.current.y -= panSpd;
      if (keysRef.current.has('s') || keysRef.current.has('arrowdown')) camTargetRef.current.y += panSpd;
      if (keysRef.current.has('a') || keysRef.current.has('arrowleft')) camTargetRef.current.x -= panSpd;
      if (keysRef.current.has('d') && tool !== 'structure' && tool !== 'template') camTargetRef.current.x += panSpd;
      if (keysRef.current.has('arrowright')) camTargetRef.current.x += panSpd;

      // Smooth critically-damped spring (PD controller: accel + decel, zero overshoot) during PLAY mode;
      // instant razor-sharp response while paused/editing.
      if (sim && !sim.paused) {
        const dtSafe = Math.min(dt, 0.05);
        const omega = 9.5;
        const k = omega * omega;
        const damp = 2 * omega;
        const ax = (camTargetRef.current.x - camRef.current.x) * k - camVelRef.current.x * damp;
        const ay = (camTargetRef.current.y - camRef.current.y) * k - camVelRef.current.y * damp;
        camVelRef.current.x += ax * dtSafe;
        camVelRef.current.y += ay * dtSafe;
        camRef.current.x += camVelRef.current.x * dtSafe;
        camRef.current.y += camVelRef.current.y * dtSafe;

        const zOmega = 10.5;
        const zK = zOmega * zOmega;
        const zDamp = 2 * zOmega;
        const az = (zoomTargetRef.current - zoomRef.current) * zK - zoomVelRef.current * zDamp;
        zoomVelRef.current += az * dtSafe;
        zoomRef.current = Math.max(0.45, Math.min(10.5, zoomRef.current + zoomVelRef.current * dtSafe));
      } else {
        camRef.current.x = camTargetRef.current.x;
        camRef.current.y = camTargetRef.current.y;
        camVelRef.current.x = 0;
        camVelRef.current.y = 0;
        zoomRef.current = zoomTargetRef.current;
        zoomVelRef.current = 0;
      }

      if (sim && !sim.paused) {
        // Smoothly ramp simulation speed for cinema slow-mo (shortcut: Q)
        const targetSpd = slowMoActiveRef.current ? Math.max(0.05, slowMoPctRef.current / 100) : speedRef.current;
        smoothSpeedRef.current += (targetSpd - smoothSpeedRef.current) * (1 - Math.exp(-dt * 7.5));
        // Sandbox slow-mo ramps continuously; engine type only allows 1|2|3
        // since the refactor — runtime just multiplies dt, a float is safe.
        sim.speedMultiplier = smoothSpeedRef.current as 1 | 2 | 3;

        const prevWinner = sim.sandboxWinner;
        // Pass unscaled dt: stepSiegeSimulation already clamps dtRaw to 0.05 and multiplies by sim.speedMultiplier
        stepSiegeSimulation(sim, dt);

        // Detect newly breached structures -> spawn flying voxel pixel debris + quake + sub-bass punch!
        for (let si = 0; si < sim.structures.length; si++) {
          const st = sim.structures[si];
          if (!st.breached && st.hp > 0) continue;
          if (breachedSetRef.current.has(st.id)) continue;
          breachedSetRef.current.add(st.id);
          const isMajor = st.type === 'palace' || st.type === 'gatehouse';
          const count = isMajor ? 95 : 45;
          shakeRef.current = Math.max(shakeRef.current, isMajor ? 14 : 6);
          soundFX.playSubBassPunch(isMajor ? 1.0 : 0.65, 0);
          const pool = voxelDebrisRef.current;
          const palette: Array<[number, number, number]> = [
            [0.62, 0.28, 0.20], // terracotta brick
            [0.52, 0.46, 0.39], // stone
            [0.36, 0.25, 0.16], // dark wood
            [0.98, 0.56, 0.18], // ember
            [1.0, 0.80, 0.28],  // spark
          ];
          for (let k = 0; k < count && pool.length < 320; k++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = (isMajor ? 28 : 18) + Math.random() * (isMajor ? 85 : 55);
            const col = palette[Math.floor(Math.random() * (k % 3 === 0 ? 5 : 3))];
            const maxLife = 0.75 + Math.random() * 1.1;
            pool.push({
              x: st.x + (Math.random() - 0.5) * (isMajor ? 24 : 14),
              y: st.y + (Math.random() - 0.5) * (isMajor ? 24 : 14),
              z: 6 + Math.random() * (isMajor ? 26 : 16),
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              vz: 38 + Math.random() * (isMajor ? 115 : 75),
              size: 2.5 + Math.random() * 3.5,
              r: col[0],
              g: col[1],
              b: col[2],
              life: maxLife,
              maxLife,
            });
          }
        }
        if (prevWinner == null && sim.sandboxWinner != null) {
          // Keep rendering for 5s so palace collapse voxel debris, shake & audio tail finish cleanly!
          victoryPauseTimerRef.current = 5.0;
          const winMeta = SANDBOX_SIDE_META.find((m) => m.side === sim.sandboxWinner);
          const winText = sim.sandboxWinner === 'draw'
            ? 'Seri! Pertempuran selesai.'
            : `${winMeta?.label ?? sim.sandboxWinner} MENANG!${sim.winOnPalaceDestroyed ? ' (Istana lawan hancur)' : ''}`;
          notify(winText);
        }
      }

      if (victoryPauseTimerRef.current !== null) {
        victoryPauseTimerRef.current -= dt;
        if (victoryPauseTimerRef.current <= 0) {
          victoryPauseTimerRef.current = null;
          if (sim) sim.paused = true;
          setPaused(true);
          if (recorderRef.current && recorderRef.current.state === 'recording') {
            recorderRef.current.stop();
            setRecording(false);
            setRecArmed(false);
          }
        }
      }

      if (shakeRef.current > 0.05) shakeRef.current *= Math.pow(0.02, dt);
      else shakeRef.current = 0;

      if (sim && renderer && atlas && canvas) {
        const cw = canvas.clientWidth || 1;
        const ch = canvas.clientHeight || 1;
        const zScale = Math.max(1, zoomRef.current);
        const sx = cinematicGfx && shakeRef.current > 0 ? ((Math.random() - 0.5) * shakeRef.current * 2) / zScale : 0;
        const sy = cinematicGfx && shakeRef.current > 0 ? ((Math.random() - 0.5) * shakeRef.current * 2) / zScale : 0;
        const cx = camRef.current.x + sx;
        const cy = camRef.current.y + sy;

        const resMul = canvas.width / cw;
        const zRender = zoomRef.current * resMul;
        const { sprites, shadows, groundRects, rects, lines, projLines, torchesWorld } = buildWebGLFrameData(
          sim, atlas, cx, cy, canvas.width, canvas.height, false, zRender, extraAtlasesRef.current,
        );

        // Hide all river/road spline editing lines & handles while playing or recording
        const zPreview = zRender;
        const isRecActive = recorderRef.current?.state === 'recording';
        if (sim.paused && !isRecActive && (tool === 'river' || tool === 'road' || tool === 'forest' || tool === 'select')) {
          for (let si = 0; si < splinesRef.current.length; si++) {
            const sp = splinesRef.current[si];
            const isRiver = sp.kind === 'river';
            const isForest = sp.kind === 'forest_zone';
            const cr = isForest ? 0.34 : isRiver ? 0.25 : 0.92;
            const cg = isForest ? 0.9 : isRiver ? 0.85 : 0.74;
            const cb = isForest ? 0.45 : isRiver ? 1.0 : 0.36;
            for (let pi = 0; pi < sp.points.length; pi++) {
              const p = sp.points[pi];
              const h = sampleHeightAt(sim.landscape, p.x, p.y);
              const iso = worldToIso25D(p.x, p.y, h);
              const sxp = (iso.x - cx) * zPreview;
              const syp = (iso.y - cy) * zPreview;
              rects.push({ x: sxp - 5, y: syp - 5, w: 10, h: 10, r: 1, g: 1, b: 1, a: 0.9, circle: true });
              rects.push({ x: sxp - 3.5, y: syp - 3.5, w: 7, h: 7, r: cr, g: cg, b: cb, a: 0.95, circle: true });
              if (pi > 0) {
                const prev = sp.points[pi - 1];
                const ph = sampleHeightAt(sim.landscape, prev.x, prev.y);
                const piso = worldToIso25D(prev.x, prev.y, ph);
                lines.push({
                  x0: (piso.x - cx) * zPreview,
                  y0: (piso.y - cy) * zPreview,
                  x1: sxp,
                  y1: syp,
                  r: cr,
                  g: cg,
                  b: cb,
                  a: 0.7,
                });
              }
            }
            if (isForest && sp.points.length >= 3) {
              const first = sp.points[0];
              const last = sp.points[sp.points.length - 1];
              const fh = sampleHeightAt(sim.landscape, first.x, first.y);
              const lh = sampleHeightAt(sim.landscape, last.x, last.y);
              const fiso = worldToIso25D(first.x, first.y, fh);
              const liso = worldToIso25D(last.x, last.y, lh);
              lines.push({
                x0: (liso.x - cx) * zPreview,
                y0: (liso.y - cy) * zPreview,
                x1: (fiso.x - cx) * zPreview,
                y1: (fiso.y - cy) * zPreview,
                r: cr,
                g: cg,
                b: cb,
                a: 0.7,
              });
            }
          }
        }
        const activePts = activeSplinePtsRef.current;
        if (sim.paused && !isRecActive && activePts.length > 0 && (tool === 'river' || tool === 'road' || tool === 'forest')) {
          const isRiver = tool === 'river';
          const isForest = tool === 'forest';
          const cr = isForest ? 0.34 : isRiver ? 0.22 : 0.90;
          const cg = isForest ? 0.9 : isRiver ? 0.78 : 0.72;
          const cb = isForest ? 0.45 : isRiver ? 0.98 : 0.34;
          for (let i = 0; i < activePts.length; i++) {
            const p = activePts[i];
            const h = sampleHeightAt(sim.landscape, p.x, p.y);
            const iso = worldToIso25D(p.x, p.y, h);
            const sxp = (iso.x - cx) * zPreview;
            const syp = (iso.y - cy) * zPreview;
            rects.push({ x: sxp - 4, y: syp - 4, w: 8, h: 8, r: cr, g: cg, b: cb, a: 0.95, circle: true });
            if (i > 0) {
              const prev = activePts[i - 1];
              const ph = sampleHeightAt(sim.landscape, prev.x, prev.y);
              const piso = worldToIso25D(prev.x, prev.y, ph);
              lines.push({
                x0: (piso.x - cx) * zPreview,
                y0: (piso.y - cy) * zPreview,
                x1: sxp,
                y1: syp,
                r: cr,
                g: cg,
                b: cb,
                a: 0.95,
              });
            }
          }
          // Penutup polygon hutan (titik terakhir -> titik pertama).
          if (isForest && activePts.length >= 3) {
            const firstPt = activePts[0];
            const lastPt = activePts[activePts.length - 1];
            const fh = sampleHeightAt(sim.landscape, firstPt.x, firstPt.y);
            const lh = sampleHeightAt(sim.landscape, lastPt.x, lastPt.y);
            const fiso = worldToIso25D(firstPt.x, firstPt.y, fh);
            const liso = worldToIso25D(lastPt.x, lastPt.y, lh);
            lines.push({
              x0: (liso.x - cx) * zPreview,
              y0: (liso.y - cy) * zPreview,
              x1: (fiso.x - cx) * zPreview,
              y1: (fiso.y - cy) * zPreview,
              r: cr,
              g: cg,
              b: cb,
              a: 0.7,
            });
          }
          // Rubber-band line from last spline point to cursor
          if (hoverWorldRef.current) {
            const lastPt = activePts[activePts.length - 1];
            const lh = sampleHeightAt(sim.landscape, lastPt.x, lastPt.y);
            const liso = worldToIso25D(lastPt.x, lastPt.y, lh);
            const hh = sampleHeightAt(sim.landscape, hoverWorldRef.current.wx, hoverWorldRef.current.wy);
            const hiso = worldToIso25D(hoverWorldRef.current.wx, hoverWorldRef.current.wy, hh);
            lines.push({
              x0: (liso.x - cx) * zPreview,
              y0: (liso.y - cy) * zPreview,
              x1: (hiso.x - cx) * zPreview,
              y1: (hiso.y - cy) * zPreview,
              r: cr,
              g: cg,
              b: cb,
              a: 0.55,
            });
          }
        }

        // Live ghost preview under cursor for ALL placement tools
        const hv = hoverWorldRef.current;
        if (hv && tool !== 'select') {
          const hh = sampleHeightAt(sim.landscape, hv.wx, hv.wy);
          const hiso = worldToIso25D(hv.wx, hv.wy, hh);
          const pushGhostStruct = (type: PlacedStructure['type'], wx: number, wy: number, angle: FacingAngle, alpha = 0.65) => {
            const sh = sampleHeightAt(sim.landscape, wx, wy);
            const siso = worldToIso25D(wx, wy, sh);
            const r = atlas.getStructureSprite(type, angle, placeBreached, 0);
            sprites.push({
              sortY: siso.y + 40,
              depth: siso.y + sh * 1.7 + (type === 'rice_paddy' ? -4 : 4),
              x: siso.x - r.w * r.anchorX,
              y: siso.y - r.h * r.anchorY,
              w: r.w,
              h: r.h,
              u0: r.u0,
              v0: r.v0,
              u1: r.u1,
              v1: r.v1,
              tintR: 0.65,
              tintG: 1.0,
              tintB: 0.72,
              tintA: alpha,
              emissive: 0.25,
              floor: type === 'rice_paddy',
            });
          };
          if (tool === 'structure') {
            pushGhostStruct(selectedStructure, hv.wx, hv.wy, rotation, 0.72);
          } else if (tool === 'template') {
            const tpl = templates.find((t) => t.id === selectedTemplateId) ?? templates[0];
            if (tpl) {
              // Helper kanonik yang sama dengan placeSandboxTemplate (dulu
              // math duplikat di sini salah: tembok tidak bertukar + sudut +rot).
              for (const st of rotateTemplateStructures(tpl.structures, rotation)) {
                pushGhostStruct(st.type, hv.wx + st.lx, hv.wy + st.ly, st.angle, 0.58);
              }
            }
          } else if (tool === 'unit') {
            const sideCol = SANDBOX_SIDE_META.find((m) => m.side === selectedSide)?.color ?? '#E6BA64';
            const clean = sideCol.replace('#', '');
            const cr = parseInt(clean.slice(0, 2), 16) / 255;
            const cg = parseInt(clean.slice(2, 4), 16) / 255;
            const cb = parseInt(clean.slice(4, 6), 16) / 255;
            const radius = Math.max(10, Math.sqrt(unitCount) * 7.5) * zPreview;
            const sxp = (hiso.x - cx) * zPreview;
            const syp = (hiso.y - cy) * zPreview;
            rects.push({ x: sxp - radius, y: syp - radius * 0.5, w: radius * 2, h: radius, r: cr, g: cg, b: cb, a: 0.35, circle: true });
            const uAtlas = atlasByThemeRef.current.get(spawnThemeId) ?? atlas;
            const uIdx = spawnThemeId !== mainThemeId ? extraAtlasesRef.current.indexOf(uAtlas) + 1 : 0;
            const ur = uAtlas.getUnitSprite(selectedUnit, selectedSide, 0, 'rest', 0);
            sprites.push({
              sortY: hiso.y + 40,
              depth: hiso.y + hh * 1.7 + 4,
              x: hiso.x - ur.w * ur.anchorX,
              y: hiso.y - ur.h * ur.anchorY,
              w: ur.w,
              h: ur.h,
              u0: ur.u0,
              v0: ur.v0,
              u1: ur.u1,
              v1: ur.v1,
              tintR: 0.9,
              tintG: 1.0,
              tintB: 0.9,
              tintA: 0.8,
              emissive: 0.2,
              atlasIndex: uIdx > 0 ? uIdx : 0,
            });
          } else if (tool === 'erase') {
            const rad = 22 * zPreview;
            const sxp = (hiso.x - cx) * zPreview;
            const syp = (hiso.y - cy) * zPreview;
            rects.push({ x: sxp - rad, y: syp - rad * 0.5, w: rad * 2, h: rad, r: 0.96, g: 0.32, b: 0.28, a: 0.45, circle: true });
          } else if (tool === 'raise' || tool === 'lower' || tool === 'flatten') {
            const rad = sculptRadius * zPreview;
            const sxp = (hiso.x - cx) * zPreview;
            const syp = (hiso.y - cy) * zPreview;
            const col: [number, number, number] =
              tool === 'raise' ? [0.95, 0.78, 0.35] : tool === 'lower' ? [0.42, 0.72, 0.98] : [0.78, 0.78, 0.78];
            rects.push({ x: sxp - rad, y: syp - rad * 0.5, w: rad * 2, h: rad, r: col[0], g: col[1], b: col[2], a: 0.38, circle: true });
          } else if (tool === 'tree' || tool === 'scatter') {
            const rad = (floraCount <= 1 ? (tool === 'tree' ? 14 : 9) : floraRadius) * zPreview;
            const sxp = (hiso.x - cx) * zPreview;
            const syp = (hiso.y - cy) * zPreview;
            rects.push({ x: sxp - rad, y: syp - rad * 0.5, w: rad * 2, h: rad, r: 0.42, g: 0.92, b: 0.48, a: 0.36, circle: true });
          } else if (tool === 'river' || tool === 'road' || tool === 'forest') {
            const isRiver = tool === 'river';
            const isForest = tool === 'forest';
            const sxp = (hiso.x - cx) * zPreview;
            const syp = (hiso.y - cy) * zPreview;
            rects.push({ x: sxp - 5, y: syp - 5, w: 10, h: 10, r: isForest ? 0.34 : isRiver ? 0.22 : 0.9, g: isForest ? 0.9 : isRiver ? 0.78 : 0.72, b: isForest ? 0.45 : isRiver ? 0.98 : 0.34, a: 0.8, circle: true });
          } else if (tool === 'team_point') {
            const rad = 16 * zPreview;
            const sxp = (hiso.x - cx) * zPreview;
            const syp = (hiso.y - cy) * zPreview;
            const hex = (SANDBOX_SIDE_META.find((m) => m.side === selectedSide)?.color ?? '#E6BA64').replace('#', '');
            const cr = parseInt(hex.slice(0, 2), 16) / 255;
            const cg = parseInt(hex.slice(2, 4), 16) / 255;
            const cb = parseInt(hex.slice(4, 6), 16) / 255;
            rects.push({ x: sxp - rad, y: syp - rad * 0.5, w: rad * 2, h: rad, r: cr, g: cg, b: cb, a: 0.55, circle: true });
          }
        }

        // Update & draw flying voxel pixel debris explosions
        const debris = voxelDebrisRef.current;
        if (debris.length > 0) {
          const dtDeb = dt * Math.max(0.2, Math.min(1.5, smoothSpeedRef.current));
          for (let di = debris.length - 1; di >= 0; di--) {
            const p = debris[di];
            p.life -= dtDeb;
            if (p.life <= 0) {
              debris.splice(di, 1);
              continue;
            }
            p.vz -= 210 * dtDeb;
            p.x += p.vx * dtDeb;
            p.y += p.vy * dtDeb;
            p.z += p.vz * dtDeb;
            if (p.z < 0) {
              p.z = 0;
              p.vz = -p.vz * 0.36;
              p.vx *= 0.65;
              p.vy *= 0.65;
            }
            const piso = worldToIso25D(p.x, p.y, p.z);
            const sxp = (piso.x - cx) * zRender;
            const syp = (piso.y - cy) * zRender;
            const sz = Math.max(2, p.size * zRender);
            const a = Math.min(1, (p.life / p.maxLife) * 1.4);
            // Tiny dark underside shadow pixel for grounded 3D voxel look
            const giso = worldToIso25D(p.x, p.y, 0);
            const gsz = Math.max(1.5, sz * 0.8);
            rects.push({ x: (giso.x - cx) * zRender - gsz * 0.5, y: (giso.y - cy) * zRender - gsz * 0.25, w: gsz, h: gsz * 0.5, r: 0.04, g: 0.03, b: 0.02, a: a * 0.35, circle: false });
            rects.push({ x: sxp - sz * 0.5, y: syp - sz * 0.5, w: sz, h: sz, r: p.r, g: p.g, b: p.b, a, circle: false });
          }
        }

        const mainPal = resolveThemeTerrainPalette(themeDataRef.current.get(mainThemeId));
        const townPalettes: Array<ThemeTerrainPalette | undefined> = [];
        renderer.setBilinearFiltering(bilinearFilter);
        renderer.renderFrame({
          viewportW: canvas.width,
          viewportH: canvas.height,
          camX: cx,
          camY: cy,
          zoom: zoomRef.current * (canvas.width / cw),
          timeSec: sim.timeAccumulator,
          weather: sim.weather,
          timeOfDay: sim.timeOfDay,
          terrainPalette: mainPal,
          townPalettes,
          terrainBlendRadius,
          voxelTerrain,
          terrainDetail,
          grassShader,
          brightness,
          aaaSettings: { acesToneMap },
          bakeSettings,
          terrainLowRes: true,
          zEffects: {
            ...DEFAULT_ZBUFFER_EFFECTS,
            softParticles: gfxEffects.softParticles,
            dynamicGlow: gfxEffects.dynamicGlow,
            depthOfField: gfxEffects.depthOfField,
            ssr: gfxEffects.ssr,
          },
          torchesWorld,
          shadows,
          sprites,
          groundRects,
          rects,
          lines,
          projLines,
        });

        // Composite live BBOX frame guide, WYSIWYG Markdown title overlay, and recording crop canvas
        const bbox = computeRecordBBox(cw, ch, aspectPresetRef.current, recordFhdRef.current);
        if (bboxElRef.current) {
          bboxElRef.current.style.left = `${bbox.x}px`;
          bboxElRef.current.style.top = `${bbox.y}px`;
          bboxElRef.current.style.width = `${bbox.w}px`;
          bboxElRef.current.style.height = `${bbox.h}px`;
        }
        if (bboxLabelRef.current) {
          bboxLabelRef.current.textContent = `${aspectPresetRef.current === 'full' ? 'FULL' : aspectPresetRef.current} · ${bbox.outW}×${bbox.outH}`;
        }
        const vt = videoTitleRef.current;
        const vtKey = vt.enabled ? `${vt.markdown}|${vt.textColor}|${vt.outlineColor}|${vt.outlineWidth}|${vt.shadowColor}|${vt.shadowBlur}|${vt.offsetY}|${vt.scale}` : 'off';
        const titleCv = titleOverlayCanvasRef.current;
        if (titleCv) {
          const tw = Math.max(2, Math.round(bbox.w));
          const th = Math.max(2, Math.round(bbox.h));
          const overlayKey = `${tw}x${th}|${vtKey}`;
          if (titleOverlayKeyRef.current !== overlayKey) {
            titleOverlayKeyRef.current = overlayKey;
            if (titleCv.width !== tw || titleCv.height !== th) {
              titleCv.width = tw;
              titleCv.height = th;
            }
            const tCtx = titleCv.getContext('2d');
            if (tCtx) {
              tCtx.clearRect(0, 0, tw, th);
              if (vt.enabled) drawVideoTitleOnCanvas(tCtx, tw, th, vt);
            }
          }
        }
        const recCv = recordCanvasRef.current;
        if (recCv && recorderRef.current && recorderRef.current.state === 'recording') {
          if (recCv.width !== bbox.outW || recCv.height !== bbox.outH) {
            recCv.width = bbox.outW;
            recCv.height = bbox.outH;
          }
          const rCtx = recCv.getContext('2d');
          if (rCtx) {
            const scaleX = canvas.width / Math.max(1, cw);
            const scaleY = canvas.height / Math.max(1, ch);
            rCtx.drawImage(
              canvas,
              bbox.x * scaleX,
              bbox.y * scaleY,
              bbox.w * scaleX,
              bbox.h * scaleY,
              0,
              0,
              bbox.outW,
              bbox.outH,
            );
            if (vt.enabled) {
              const recKey = `${bbox.outW}x${bbox.outH}|${vtKey}`;
              if (!titleRecCacheRef.current || titleRecCacheRef.current.key !== recKey) {
                const c = titleRecCacheRef.current?.canvas ?? document.createElement('canvas');
                c.width = bbox.outW;
                c.height = bbox.outH;
                const cc = c.getContext('2d');
                if (cc) {
                  cc.clearRect(0, 0, bbox.outW, bbox.outH);
                  drawVideoTitleOnCanvas(cc, bbox.outW, bbox.outH, vt);
                }
                titleRecCacheRef.current = { key: recKey, canvas: c };
              }
              rCtx.drawImage(titleRecCacheRef.current.canvas, 0, 0);
            }
          }
        }

        // Precompute alive count per squad once per frame using a reused Map (zero per-frame Map alloc)
        const aliveBySquad = aliveBySquadRef.current;
        aliveBySquad.clear();
        for (let si = 0; si < sim.soldiers.length; si++) {
          const s = sim.soldiers[si];
          if (s.alive) aliveBySquad.set(s.squadId, (aliveBySquad.get(s.squadId) ?? 0) + 1);
        }

        // Sync floating label/marker DOM positions EVERY frame (zero-lag lockstep with WebGL canvas)
        if (showSquadLabelsRef.current && balloonElsRef.current.size > 0) {
          for (const sq of sim.squads) {
            const el = balloonElsRef.current.get(sq.id);
            if (!el) continue;
            const h = sampleHeightAt(sim.landscape, sq.centerX, sq.centerY);
            const iso = worldToIso25D(sq.centerX, sq.centerY, h);
            const sxPos = (iso.x - cx) * zoomRef.current;
            const syPos = (iso.y - cy) * zoomRef.current - 34;
            if (sxPos < -80 || sxPos > cw + 80 || syPos < -40 || syPos > ch + 40) {
              el.style.display = 'none';
            } else {
              el.style.display = '';
              el.style.transform = `translate3d(${sxPos}px, ${syPos}px, 0) translate(-50%, -100%)`;
            }
          }
        }
        if (!showSquadLabelsRef.current && teamLabelElsRef.current.size > 0) {
          for (const sideMeta of SANDBOX_SIDE_META) {
            const el = teamLabelElsRef.current.get(sideMeta.side);
            if (!el) continue;
            let sumX = 0;
            let sumY = 0;
            let n = 0;
            for (const sq of sim.squads) {
              if (sq.side !== sideMeta.side) continue;
              const alive = aliveBySquad.get(sq.id) ?? 0;
              if (alive <= 0) continue;
              sumX += sq.centerX * alive;
              sumY += sq.centerY * alive;
              n += alive;
            }
            if (n <= 0) {
              el.style.display = 'none';
              continue;
            }
            const cxW = sumX / n;
            const cyW = sumY / n;
            const h = sampleHeightAt(sim.landscape, cxW, cyW);
            const iso = worldToIso25D(cxW, cyW, h);
            const sxPos = (iso.x - cx) * zoomRef.current;
            const syPos = (iso.y - cy) * zoomRef.current - 44;
            if (sxPos < -80 || sxPos > cw + 80 || syPos < -40 || syPos > ch + 40) {
              el.style.display = 'none';
            } else {
              el.style.display = '';
              el.style.transform = `translate3d(${sxPos}px, ${syPos}px, 0) translate(-50%, -100%)`;
            }
          }
        }
        if (markerElsRef.current.size > 0) {
          for (const sideMeta of SANDBOX_SIDE_META) {
            const ptsByOrder = teamOrderPointsRef.current[sideMeta.side];
            if (!ptsByOrder) continue;
            for (const ord of ['hold', 'rally', 'attack'] as const) {
              const pt = ptsByOrder[ord];
              if (!pt) continue;
              const el = markerElsRef.current.get(`${sideMeta.side}_${ord}`);
              if (!el) continue;
              const h = sampleHeightAt(sim.landscape, pt.x, pt.y);
              const iso = worldToIso25D(pt.x, pt.y, h);
              const sxPos = (iso.x - cx) * zoomRef.current;
              const syPos = (iso.y - cy) * zoomRef.current;
              if (sxPos < -60 || sxPos > cw + 60 || syPos < -40 || syPos > ch + 40) {
                el.style.display = 'none';
              } else {
                el.style.display = '';
                el.style.transform = `translate3d(${sxPos}px, ${syPos}px, 0) translate(-50%, -100%)`;
              }
            }
          }
        }

        // Refresh floating label/marker React list & alive counts ~15Hz
        balloonTick += dt;
        if (balloonTick >= 0.066) {
          balloonTick = 0;
          const nextBalloons: BalloonProjection[] = [];
          if (showSquadLabelsRef.current) {
            for (const sq of sim.squads) {
              if (!sq.showBalloon && !sq.customLabel) continue;
              const alive = aliveBySquad.get(sq.id) ?? 0;
              if (alive <= 0) continue;
              const h = sampleHeightAt(sim.landscape, sq.centerX, sq.centerY);
              const iso = worldToIso25D(sq.centerX, sq.centerY, h);
              const sxPos = (iso.x - cx) * zoomRef.current;
              const syPos = (iso.y - cy) * zoomRef.current - 34;
              nextBalloons.push({
                id: sq.id,
                label: sq.customLabel || sq.name,
                subtitle: sq.customSubtitle,
                color: sq.color,
                alive,
                x: sxPos,
                y: syPos,
                atkMult: sq.atkMult,
                defMult: sq.defMult,
              });
            }
          }
          setBalloons(nextBalloons);
          const nextTeamLabels: Array<{ side: FactionSide; label: string; color: string; alive: number; x: number; y: number }> = [];
          if (!showSquadLabelsRef.current) {
            for (const sideMeta of SANDBOX_SIDE_META) {
              let sumX = 0;
              let sumY = 0;
              let n = 0;
              for (const sq of sim.squads) {
                if (sq.side !== sideMeta.side) continue;
                const alive = aliveBySquad.get(sq.id) ?? 0;
                if (alive <= 0) continue;
                sumX += sq.centerX * alive;
                sumY += sq.centerY * alive;
                n += alive;
              }
              if (n <= 0) continue;
              const cxW = sumX / n;
              const cyW = sumY / n;
              const h = sampleHeightAt(sim.landscape, cxW, cyW);
              const iso = worldToIso25D(cxW, cyW, h);
              nextTeamLabels.push({
                side: sideMeta.side,
                label: (teamNamesRef.current[sideMeta.side] || '').trim() || sideMeta.label,
                color: sideMeta.color,
                alive: n,
                x: (iso.x - cx) * zoomRef.current,
                y: (iso.y - cy) * zoomRef.current - 44,
              });
            }
          }
          setTeamLabels(nextTeamLabels);
          const nextMarkers: Array<{ key: string; side: FactionSide; label: string; orderLabel: string; color: string; active: boolean; x: number; y: number }> = [];
          for (const sideMeta of SANDBOX_SIDE_META) {
            const ptsByOrder = teamOrderPointsRef.current[sideMeta.side];
            if (!ptsByOrder) continue;
            const activeOrd = teamOrdersRef.current[sideMeta.side] ?? 'attack';
            for (const ord of ['hold', 'rally', 'attack'] as const) {
              const pt = ptsByOrder[ord];
              if (!pt) continue;
              const h = sampleHeightAt(sim.landscape, pt.x, pt.y);
              const iso = worldToIso25D(pt.x, pt.y, h);
              const sxPos = (iso.x - cx) * zoomRef.current;
              const syPos = (iso.y - cy) * zoomRef.current;
              if (sxPos < -60 || sxPos > cw + 60 || syPos < -40 || syPos > ch + 40) continue;
              nextMarkers.push({
                key: `${sideMeta.side}_${ord}`,
                side: sideMeta.side,
                label: (teamNamesRef.current[sideMeta.side] || '').trim() || sideMeta.label,
                orderLabel: ord === 'hold' ? 'TAHAN' : ord === 'rally' ? 'KUMPUL' : 'SERANG',
                color: sideMeta.color,
                active: ord === activeOrd,
                x: sxPos,
                y: syPos,
              });
            }
          }
          setOrderMarkers(nextMarkers);
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [mainThemeId, spawnThemeId, terrainBlendRadius, bakeSettings, cinematicGfx, resScale, bilinearFilter, voxelTerrain, terrainDetail, grassShader, brightness, acesToneMap, gfxEffects, tool, selectedStructure, selectedTemplateId, rotation, placeBreached, templates, selectedUnit, selectedSide, unitCount, floraCount, floraRadius, sculptRadius]);

  const placeAtWorld = useCallback((wx: number, wy: number) => {
    const sim = simRef.current;
    if (!sim) return;
    if (tool === 'unit') {
      sim.sideThemeIds = { ...(sim.sideThemeIds ?? {}), [selectedSide]: spawnThemeId };
      syncExtraAtlases();
      const sideMeta = SANDBOX_SIDE_META.find((m) => m.side === selectedSide)!;
      const activeOrder = teamOrdersRef.current[selectedSide] ?? 'attack';
      const activePt = teamOrderPointsRef.current[selectedSide]?.[activeOrder];
      applyThemeDataToSim(sim, mainThemeId);
      const sq = spawnSandboxSquadAt(sim, {
        side: selectedSide,
        unitType: selectedUnit,
        wx,
        wy,
        count: unitCount,
        formation,
        label: `${sideMeta.label} · ${selectedUnit}`,
        showBalloon: true,
        morale: 75,
        teamOrder: activeOrder,
        orderPoint: activePt,
      });
      resetSquadOrderState(sq);
      setGroups((prev) => [
        ...prev,
        {
          id: sq.id,
          side: selectedSide,
          themeId: spawnThemeId,
          unitType: selectedUnit,
          count: unitCount,
          formation,
          wx,
          wy,
          label: sq.customLabel,
          showBalloon: true,
          morale: 75,
          atkMult: 1,
          defMult: 1,
          spdMult: 1,
        },
      ]);
      soundFX.playClick();
      notify(`Spawn ${unitCount} ${selectedUnit} (${sideMeta.label})`);
    } else if (tool === 'team_point') {
      const sideMeta = SANDBOX_SIDE_META.find((m) => m.side === selectedSide)!;
      const activeOrder = teamOrdersRef.current[selectedSide] ?? 'attack';
      const pt = { x: wx, y: wy };
      setTeamOrderPoints((prev) => ({
        ...prev,
        [selectedSide]: { ...(prev[selectedSide] ?? {}), [activeOrder]: pt },
      }));
      applySandboxTeamOrder(sim, selectedSide, activeOrder, pt);
      for (const sq of sim.squads) if (sq.side === selectedSide) resetSquadOrderState(sq);
      soundFX.playClick();
      const lbl = activeOrder === 'hold' ? 'Tahan' : activeOrder === 'rally' ? 'Kumpul' : 'Serang';
      notify(`Titik ${lbl} ${sideMeta.label} dipasang`);
    } else if (tool === 'structure') {
      sim.sideThemeIds = { ...(sim.sideThemeIds ?? {}), [selectedSide]: spawnThemeId };
      syncExtraAtlases();
      const sideMeta = SANDBOX_SIDE_META.find((m) => m.side === selectedSide)!;
      applyThemeDataToSim(sim, mainThemeId);
      const placed = placeSandboxStructure(sim, selectedStructure, selectedSide, wx, wy, rotation, placeBreached);
      if (!placed) {
        notify('Tidak bisa menaruh bangunan di air dalam');
        return;
      }
      applyThemeStructureHp(sim);
      soundFX.playClick();
      notify(`Pasang ${selectedStructure} (${sideMeta.label} · ${rotation * 90}°${placeBreached ? ' · rubuh' : ''})`);
    } else if (tool === 'template') {
      const tpl = templates.find((t) => t.id === selectedTemplateId) ?? templates[0];
      if (tpl) {
        sim.sideThemeIds = { ...(sim.sideThemeIds ?? {}), [selectedSide]: spawnThemeId };
        syncExtraAtlases();
        const sideMeta = SANDBOX_SIDE_META.find((m) => m.side === selectedSide)!;
        applyThemeDataToSim(sim, mainThemeId);
        placeSandboxTemplate(sim, tpl, selectedSide, wx, wy, rotation, placeBreached);
        applyThemeStructureHp(sim);
        // Clear trees & scatter inside the fortress footprint so flora never pokes through walls
        const clearR = (tpl.radius ?? 112) + 18;
        const r2 = clearR * clearR;
        const beforeT = sim.landscape.trees.length;
        sim.landscape.trees = sim.landscape.trees.filter((t) => {
          const dx = t.x - wx;
          const dy = t.y - wy;
          return dx * dx + dy * dy > r2;
        });
        sim.landscape.scatters = sim.landscape.scatters.filter((sc) => {
          const dx = sc.x - wx;
          const dy = sc.y - wy;
          return dx * dx + dy * dy > r2;
        });
        const cleared = beforeT - sim.landscape.trees.length;
        if (cleared > 0) rendererRef.current?.updateCanopyAO(sim.landscape);
        soundFX.playSubBassPunch(0.6, 0);
        notify(`Pasang benteng "${tpl.name}" (${sideMeta.label} · ${rotation * 90}°${placeBreached ? ' · rubuh' : ''})${cleared > 0 ? ` · ${cleared} pohon dibersihkan` : ''}`);
      }
    } else if (tool === 'river' || tool === 'road' || tool === 'forest') {
      activeSplinePtsRef.current.push({ x: wx, y: wy });
      setActiveSplineCount(activeSplinePtsRef.current.length);
      const lbl = tool === 'forest' ? 'Hutan' : tool;
      notify(`Titik ${lbl} #${activeSplinePtsRef.current.length} (${tool === 'forest' ? 'min 3 titik · ' : ''}Klik kanan/Enter selesai)`);
    } else if (tool === 'tree') {
      const ws = sim.landscape.worldSize;
      const margin = 14;
      const n = Math.max(1, floraCount);
      let added = 0;
      for (let i = 0; i < n; i++) {
        const ang = Math.random() * Math.PI * 2;
        const r = n === 1 ? 0 : Math.sqrt(Math.random()) * floraRadius;
        const tx = wx + Math.cos(ang) * r;
        const ty = wy + Math.sin(ang) * r;
        if (tx < margin || tx > ws - margin || ty < margin || ty > ws - margin) continue;
        sim.landscape.trees.push({
          x: tx,
          y: ty,
          variant: Math.floor(Math.random() * 16),
          flip: Math.random() > 0.5,
          sizeTier: (Math.random() > 0.65 ? 1 : 0) as 0 | 1,
          tint: 0.88 + Math.random() * 0.24,
          hp: TREE_MAX_HP,
          maxHp: TREE_MAX_HP,
          collapsed: false,
        });
        added += 1;
      }
      if (added > 0) rendererRef.current?.updateCanopyAO(sim.landscape);
      soundFX.playClick();
      notify(`Tanam ${added} pohon acak (total ${sim.landscape.trees.length})`);
    } else if (tool === 'raise' || tool === 'lower' || tool === 'flatten') {
      sculptTerrainAt(wx, wy, tool);
      notify(tool === 'raise' ? 'Naikkan tanah' : tool === 'lower' ? 'Turunkan tanah' : 'Ratakan tanah');
    } else if (tool === 'erase') {
      const ERASE_R = 26;
      // 1) Nearest structure
      let bestSi = -1;
      let bestSd = ERASE_R;
      for (let i = 0; i < sim.structures.length; i++) {
        const d = Math.hypot(sim.structures[i].x - wx, sim.structures[i].y - wy);
        if (d < bestSd) { bestSd = d; bestSi = i; }
      }
      if (bestSi >= 0) {
        const removed = sim.structures.splice(bestSi, 1)[0];
        soundFX.playClick();
        notify(`Hapus bangunan: ${removed.type}`);
        return;
      }
      // 2) Nearest squad
      let bestQi = -1;
      let bestQd = ERASE_R + 12;
      for (let i = 0; i < sim.squads.length; i++) {
        const d = Math.hypot(sim.squads[i].centerX - wx, sim.squads[i].centerY - wy);
        if (d < bestQd) { bestQd = d; bestQi = i; }
      }
      if (bestQi >= 0) {
        const sq = sim.squads.splice(bestQi, 1)[0];
        sim.soldiers = sim.soldiers.filter((s) => s.squadId !== sq.id);
        setGroups((prev) => prev.filter((g) => g.id !== sq.id));
        soundFX.playClick();
        notify(`Hapus grup: ${sq.customLabel || sq.name}`);
        return;
      }
      // 3) Nearest tree
      let bestTi = -1;
      let bestTd = ERASE_R;
      for (let i = 0; i < sim.landscape.trees.length; i++) {
        const d = Math.hypot(sim.landscape.trees[i].x - wx, sim.landscape.trees[i].y - wy);
        if (d < bestTd) { bestTd = d; bestTi = i; }
      }
      if (bestTi >= 0) {
        sim.landscape.trees.splice(bestTi, 1);
        rendererRef.current?.updateCanopyAO(sim.landscape);
        soundFX.playClick();
        notify('Hapus pohon');
        return;
      }
      // 4) Nearest scatter
      let bestCi = -1;
      let bestCd = ERASE_R;
      for (let i = 0; i < sim.landscape.scatters.length; i++) {
        const d = Math.hypot(sim.landscape.scatters[i].x - wx, sim.landscape.scatters[i].y - wy);
        if (d < bestCd) { bestCd = d; bestCd = d; bestCi = i; }
      }
      if (bestCi >= 0) {
        sim.landscape.scatters.splice(bestCi, 1);
        soundFX.playClick();
        notify('Hapus flora/batu');
        return;
      }
      notify('Tidak ada objek di posisi itu');
    } else if (tool === 'scatter') {
      const ws = sim.landscape.worldSize;
      const margin = 10;
      const n = Math.max(1, floraCount);
      let added = 0;
      for (let i = 0; i < n; i++) {
        const ang = Math.random() * Math.PI * 2;
        const r = n === 1 ? 0 : Math.sqrt(Math.random()) * floraRadius;
        const sx = wx + Math.cos(ang) * r;
        const sy = wy + Math.sin(ang) * r;
        if (sx < margin || sx > ws - margin || sy < margin || sy > ws - margin) continue;
        const kind = SCATTER_KINDS[Math.floor(Math.random() * SCATTER_KINDS.length)];
        sim.landscape.scatters.push({ x: sx, y: sy, kind, tint: 0.85 + Math.random() * 0.3 });
        added += 1;
      }
      soundFX.playClick();
      notify(`Tanam ${added} flora/batu acak`);
    }
  }, [tool, spawnThemeId, mainThemeId, selectedSide, selectedUnit, unitCount, formation, selectedStructure, rotation, placeBreached, templates, selectedTemplateId, floraCount, floraRadius, sculptTerrainAt, syncExtraAtlases, notify]);

  const clientToWorld = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { wx: worldSize * 0.5, wy: worldSize * 0.5 };
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const isoX = camRef.current.x + sx / Math.max(0.25, zoomRef.current);
    const isoY = camRef.current.y + sy / Math.max(0.25, zoomRef.current);
    const w = simRef.current ? screenIsoToWorld(simRef.current.landscape, isoX, isoY) : { wx: worldSize * 0.5, wy: worldSize * 0.5 };
    return { wx: w.wx, wy: w.wy };
  };

  const handleBakeTheme = async () => {
    if (baking) return;
    setBaking(true);
    setBakeProgress(0);
    notify(`Baking "${mainThemeId}" dengan setting pencahayaan baru...`);
    try {
      const { atlas, hash } = await bakeAndCacheThemeAtlas(
        mainThemeId,
        bakeSettings,
        battleThemeIdForVoxelTheme(mainThemeId),
        (p) => setBakeProgress(p),
      );
      mainAtlasRef.current = atlas;
      atlasByThemeRef.current.set(mainThemeId, atlas);
      rendererRef.current?.refreshAtlas(atlas);
      setCachedVariants(listCachedBakeVariants(mainThemeId));
      setAtlasRev((r) => r + 1);
      notify(`Bake selesai & ter-cache (${mainThemeId}:${hash})`);
      soundFX.playHeroStinger();
    } catch (err) {
      notify(`Bake gagal: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBaking(false);
    }
  };

  const startRecording = () => {
    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === 'undefined') {
      notify('MediaRecorder tidak didukung di browser ini');
      return;
    }
    const cw = canvas.clientWidth || canvas.width || 1280;
    const ch = canvas.clientHeight || canvas.height || 720;
    const bbox = computeRecordBBox(cw, ch, aspectPresetRef.current, recordFhdRef.current);
    let recCv = recordCanvasRef.current;
    if (!recCv) {
      recCv = document.createElement('canvas');
      recordCanvasRef.current = recCv;
    }
    recCv.width = bbox.outW;
    recCv.height = bbox.outH;
    const rCtx = recCv.getContext('2d');
    if (rCtx) {
      const scaleX = canvas.width / Math.max(1, cw);
      const scaleY = canvas.height / Math.max(1, ch);
      rCtx.drawImage(canvas, bbox.x * scaleX, bbox.y * scaleY, bbox.w * scaleX, bbox.h * scaleY, 0, 0, bbox.outW, bbox.outH);
      drawVideoTitleOnCanvas(rCtx, bbox.outW, bbox.outH, videoTitleRef.current);
    }
    const stream = recCv.captureStream(30);
    const audioStream = soundFX.getRecordAudioStream();
    if (audioStream) {
      for (const track of audioStream.getAudioTracks()) stream.addTrack(track);
    }
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
      ? 'video/webm;codecs=vp8,opus'
      : MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : 'video/webm';
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4_500_000 });
    recordChunksRef.current = [];
    rec.ondataavailable = (e) => { if (e.data.size > 0) recordChunksRef.current.push(e.data); };
    rec.onstop = () => {
      const blob = new Blob(recordChunksRef.current, { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `battlesandbox-${Date.now()}.webm`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify('Video .webm selesai disimpan!');
    };
    rec.start();
    recorderRef.current = rec;
    setRecording(true);
    setPanelOpen(false);
    notify('Merekam video... tekan PAUSE atau REC untuk berhenti');
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setRecording(false);
    setRecArmed(false);
  };

  const togglePlay = () => {
    const sim = simRef.current;
    if (!sim) return;
    const willPlay = sim.paused;
    if (willPlay) {
      // Pertempuran yang sudah berhenti (menang/seri) tidak boleh mengunci Play:
      // bersihkan state stop supaya Play berikutnya (mis. setelah menambah pasukan)
      // menjalankan simulasi lagi.
      if (sim.sandboxStopped || sim.sandboxWinner != null) {
        sim.sandboxStopped = false;
        sim.sandboxWinner = null;
        sim.sandboxEndedAt = undefined;
        victoryPauseTimerRef.current = null;
      }
      if (!sim.sandboxStarted) {
        snapshotRef.current = serializeScene();
        // Jangan langsung memicu auto-stop "Seri" kalau belum ada prajurit hidup.
        const hasLiving = sim.soldiers.some((s) => s.alive);
        sim.sandboxStarted = hasLiving;
        soundFX.playHeroStinger();
        if (cinematicGfx) shakeRef.current = 1.6;
      }
    }
    sim.paused = !willPlay;
    setPaused(sim.paused);
    if (willPlay) {
      // Return to normal cursor & ensure selected speed is applied immediately when starting playback
      setTool('select');
      sim.speedMultiplier = speed;
    voxelDebrisRef.current = [];
    breachedSetRef.current = new Set(sim.structures.filter((st) => st.breached || st.hp <= 0).map((st) => st.id));
    victoryPauseTimerRef.current = null;
      camTargetRef.current = { ...camRef.current };
      camVelRef.current = { x: 0, y: 0 };
      zoomTargetRef.current = zoomRef.current;
      zoomVelRef.current = 0;
      if (recArmed && !recording) startRecording();
    } else if (recording) {
      stopRecording();
    }
  };

  const serializeScene = (): SandboxSceneData => {
    const sim = simRef.current;
    return {
      version: 1,
      name: `sandbox-${mainThemeId}`,
      worldSize,
      heightSize: sim?.landscape.heightSize,
      mainThemeId,
      weather,
      timeOfDay,
      terrainBlendRadius,
      winOnPalaceDestroyed,
      teamNames,
      teamThemeIds,
      teamOrders,
      teamOrderPoints,
      terrainSeed,
      terrainGen,
      heightmap: sim ? Array.from(sim.landscape.heightmap, (v) => Number(v.toFixed(2))) : undefined,
      bakeSettings,
      videoTitle,
      splines: splinesRef.current.map((sp) => ({ ...sp, points: sp.points.map((p) => ({ ...p })) })),
      structures: sim ? sim.structures.map((st) => ({ ...st })) : [],
      trees: sim ? sim.landscape.trees.map((t) => ({ ...t })) : [],
      scatters: sim ? sim.landscape.scatters.map((sc) => ({ ...sc })) : [],
      groups: groups.map((g) => ({ ...g })),
    };
  };
  serializeSceneRef.current = serializeScene;

  // Autosave scene (hanya saat paused/edit) supaya refresh tidak menghilangkan
  // peta, pasukan, bangunan, spline, pohon & jalan.
  useEffect(() => {
    const saveNow = () => {
      const sim = simRef.current;
      const serialize = serializeSceneRef.current;
      if (!sim || !sim.paused || !serialize) return;
      try {
        const json = JSON.stringify(serialize());
        if (json === lastAutosaveJsonRef.current) return;
        localStorage.setItem(SANDBOX_AUTOSAVE_KEY, json);
        lastAutosaveJsonRef.current = json;
      } catch {
        // localStorage penuh / tidak tersedia — autosave dilewati.
      }
    };
    const timer = window.setInterval(saveNow, 1200);
    window.addEventListener('pagehide', saveNow);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('pagehide', saveNow);
    };
  }, []);

  const loadSceneData = (scene: SandboxSceneData) => {
    baseHeightmapRef.current = null;
    setWorldSize(scene.worldSize || 1200);
    setWeather(scene.weather || 'clear');
    setTimeOfDay(scene.timeOfDay || 'noon');
    setTerrainBlendRadius(scene.terrainBlendRadius || 220);
    if (typeof scene.winOnPalaceDestroyed === 'boolean') setWinOnPalaceDestroyed(scene.winOnPalaceDestroyed);
    setTeamNames(scene.teamNames || {});
    const loadedOrders = scene.teamOrders || {};
    setTeamOrders(loadedOrders);
    // Backward-compat: old JSONs stored teamOrderPoints[side] = { x, y } directly
    const normalizedPoints: Partial<Record<FactionSide, Partial<Record<SandboxTeamOrder, { x: number; y: number }>>>> = {};
    const rawPoints = scene.teamOrderPoints as Record<string, any> | undefined;
    if (rawPoints && typeof rawPoints === 'object') {
      for (const [sideKey, val] of Object.entries(rawPoints)) {
        if (!val || typeof val !== 'object') continue;
        const side = sideKey as FactionSide;
        if (typeof val.x === 'number' && typeof val.y === 'number') {
          const ord = loadedOrders[side] ?? 'attack';
          normalizedPoints[side] = { [ord]: { x: val.x, y: val.y } };
        } else {
          normalizedPoints[side] = val;
        }
      }
    }
    setTeamOrderPoints(normalizedPoints);
    if (scene.terrainSeed) setTerrainSeed(scene.terrainSeed);
    if (scene.terrainGen) setTerrainGen({ ...DEFAULT_TERRAIN_GEN, ...scene.terrainGen });
    if (scene.bakeSettings) setBakeSettings(normalizeVoxelBakeSettings(scene.bakeSettings));
    if (scene.videoTitle && typeof scene.videoTitle === 'object') {
      setVideoTitle({ ...DEFAULT_VIDEO_TITLE_CONFIG, ...scene.videoTitle });
    }
    splinesRef.current = Array.isArray(scene.splines)
      ? scene.splines.map((sp) => ({ ...sp, points: sp.points.map((p) => ({ ...p })) }))
      : [];
    setSplineCount(splinesRef.current.length);
    const sim = createCustomSandboxSimulation({
      worldSize: scene.worldSize || 1200,
      heightSize: scene.heightSize,
      battleTheme: battleThemeIdForVoxelTheme(scene.mainThemeId || mainThemeId),
      weather: scene.weather || 'clear',
      timeOfDay: scene.timeOfDay || 'noon',
      splines: splinesRef.current,
      structures: Array.isArray(scene.structures) ? scene.structures.map((st) => ({ ...st })) : [],
      terrainGen: scene.terrainGen,
    });
    sim.showUnitArrows = showUnitArrows;
    sim.winOnPalaceDestroyed = typeof scene.winOnPalaceDestroyed === 'boolean' ? scene.winOnPalaceDestroyed : winOnPalaceDestroyed;
    sim.townBlendRadius = scene.terrainBlendRadius || terrainBlendRadius;
    sim.sandboxAttackPoints = {};
    for (const [sideKey, byOrd] of Object.entries(normalizedPoints)) {
      const atk = byOrd?.attack;
      if (atk && typeof atk.x === 'number' && typeof atk.y === 'number') {
        sim.sandboxAttackPoints[sideKey as FactionSide] = { x: atk.x, y: atk.y };
      }
    }
    if (Array.isArray(scene.heightmap) && scene.heightmap.length === sim.landscape.heightmap.length) {
      sim.landscape.heightmap.set(scene.heightmap);
      // PLAN-AIR-DALAM: heightmap simpanan bisa beda dari hasil generate
      // (sculpt) — bangun ulang collider air dalam dari heightmap yang dimuat.
      refreshSimObstacleGrids(sim);
    }
    // Old scene files lack hp fields — normalize so every tree is destructible.
    sim.landscape.trees = Array.isArray(scene.trees)
      ? scene.trees.map((t) => ({ ...t, hp: t.hp ?? TREE_MAX_HP, maxHp: t.maxHp ?? TREE_MAX_HP, collapsed: t.collapsed ?? false }))
      : [];
    sim.landscape.scatters = Array.isArray(scene.scatters) ? [...scene.scatters] : [];
    sim.paused = true;
    simRef.current = sim;
    applyThemeDataToSim(sim, scene.mainThemeId || mainThemeId);
    voxelDebrisRef.current = [];
    breachedSetRef.current = new Set(sim.structures.filter((st) => st.breached || st.hp <= 0).map((st) => st.id));
    victoryPauseTimerRef.current = null;
    if (rendererRef.current) {
      rendererRef.current.uploadLandscape(sim.landscape);
    } else if (canvasRef.current && mainAtlasRef.current) {
      rendererRef.current = new WebGL25DRenderer(canvasRef.current, mainAtlasRef.current, sim.landscape);
      rendererRef.current.setBilinearFiltering(false);
    }
    {
      const scWs = sim.landscape.worldSize;
      const center = worldToIso25D(scWs * 0.5, scWs * 0.5, 0);
      const cw = canvasRef.current?.clientWidth || 1280;
      const ch = canvasRef.current?.clientHeight || 720;
      camRef.current = { x: center.x - cw / 2, y: center.y - ch / 2 };
      camTargetRef.current = { ...camRef.current };
      camVelRef.current = { x: 0, y: 0 };
    }
    const loadedTeamThemes: Partial<Record<FactionSide, string>> = { ...(scene.teamThemeIds || {}) };
    const safeGroups = Array.isArray(scene.groups) ? scene.groups : [];
    for (const g of safeGroups) {
      if (g.themeId && !loadedTeamThemes[g.side]) {
        loadedTeamThemes[g.side] = g.themeId;
      }
      const ord = loadedOrders[g.side] ?? 'attack';
      const ordPt = normalizedPoints[g.side]?.[ord];
      const sq = spawnSandboxSquadAt(sim, {
        side: g.side,
        unitType: g.unitType,
        wx: g.wx,
        wy: g.wy,
        count: g.count,
        formation: g.formation,
        label: g.label,
        subtitle: g.subtitle,
        showBalloon: g.showBalloon,
        morale: g.morale,
        atkMult: g.atkMult,
        defMult: g.defMult,
        spdMult: g.spdMult,
        teamOrder: ord,
        orderPoint: ordPt,
      });
      resetSquadOrderState(sq);
    }
    sim.sideThemeIds = { ...(sim.sideThemeIds ?? {}), ...loadedTeamThemes };
    setTeamThemeIds(loadedTeamThemes);
    applyThemeDataToSim(sim, scene.mainThemeId || mainThemeId);
    // Ensure any guest team theme atlases referenced by the saved scene are loaded & bound
    const uniqueThemeIds = new Set(Object.values(loadedTeamThemes).filter((id): id is string => Boolean(id)));
    for (const tid of uniqueThemeIds) {
      if (atlasByThemeRef.current.has(tid)) continue;
      void Promise.all([
        fetchCachedThemeData(tid).catch(() => null),
        loadCachedSpriteAtlas(tid, battleThemeIdForVoxelTheme(tid)).catch(() => null),
      ]).then(([data, atlas]) => {
        if (data) themeDataRef.current.set(tid, data);
        if (atlas) {
          atlasByThemeRef.current.set(tid, atlas);
          syncExtraAtlases();
        }
      });
    }
    syncExtraAtlases();
    setGroups(safeGroups);
    setPaused(true);
    notify(`Scene "${scene.name || 'sandbox'}" dimuat`);
  };

  const toggleRecord = () => {
    if (recording) {
      stopRecording();
      return;
    }
    const next = !recArmed;
    setRecArmed(next);
    notify(next ? 'REC ON — tekan PLAY untuk mulai merekam' : 'REC OFF');
  };

  const updateGroup = (id: string, patch: Partial<SandboxGroupSpec>) => {
    setGroups((prev) => prev.map((g) => (g.id === id ? { ...g, ...patch } : g)));
    const sq = simRef.current?.squads.find((s) => s.id === id);
    if (!sq) return;
    if (patch.label !== undefined) { sq.customLabel = patch.label; sq.name = patch.label; }
    if (patch.subtitle !== undefined) sq.customSubtitle = patch.subtitle;
    if (patch.showBalloon !== undefined) sq.showBalloon = patch.showBalloon;
    if (patch.morale !== undefined) sq.moraleOverride = patch.morale;
    if (patch.atkMult !== undefined) sq.atkMult = patch.atkMult;
    if (patch.defMult !== undefined) sq.defMult = patch.defMult;
    if (patch.spdMult !== undefined) sq.spdMult = patch.spdMult;
  };

  const tuningThemeName = themes.find((t) => t.id === mainThemeId)?.name ?? mainThemeId;
  const tuningBase = getBaseUnitStats(tuningUnit);
  const tuningEntry = tuningStats[tuningUnit] ?? {};
  const tuningBaseHp = Math.max(1, tuningBase.hp ?? 100);
  const tuningBaseAtk = Math.max(1, tuningBase.attack ?? 10);
  const tuningHp = tuningEntry.hp ?? tuningBaseHp;
  const tuningAtk = tuningEntry.attack ?? tuningBaseAtk;
  const tuningPowerPct = Math.round(((tuningHp / tuningBaseHp + tuningAtk / tuningBaseAtk) * 0.5) * 100);
  const tuningDensityPct = Math.round((tuningText.formationDensity ?? 1) * 100);
  const tuningStructHpPct = Math.round((tuningText.structureHpMult ?? 1) * 100);
  const tuningRetreatPct = Math.round(tuningText.retreatChancePct ?? 20);
  const tuningStatFields: Array<[keyof ThemeUnitStatsEntry, string, number]> = [
    ['hp', 'HP', 1],
    ['attack', 'Serangan', 1],
    ['defense', 'Pertahanan', 1],
    ['speed', 'Kecepatan', 0.1],
    ['range', 'Jangkauan', 1],
    ['siegeDamage', 'Serangan Bangunan', 1],
  ];

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#140F0A] text-[#EDE0C8] select-none">
      {/* Full-screen WebGL 2.5D Battlefield */}
      <canvas
        ref={canvasRef}
        className="w-full h-full block cursor-crosshair"
        style={{ imageRendering: bilinearFilter ? 'auto' : 'pixelated' }}
        onMouseDown={(e) => {
          if (e.button === 2 && activeSplinePtsRef.current.length >= 2 && (tool === 'river' || tool === 'road' || tool === 'forest')) {
            finishActiveSpline();
            return;
          }
          // Hit-test existing spline node handles for dragging when in select/river/road/forest mode
          if (e.button === 0 && (tool === 'select' || tool === 'river' || tool === 'road' || tool === 'forest') && simRef.current && canvasRef.current) {
            const { wx, wy } = clientToWorld(e.clientX, e.clientY);
            const hitRadius = Math.max(14, 22 / Math.max(0.4, zoomRef.current));
            let hit: { splineIdx: number; ptIdx: number } | null = null;
            let bestD = hitRadius;
            for (let si = 0; si < splinesRef.current.length; si++) {
              const pts = splinesRef.current[si].points;
              for (let pi = 0; pi < pts.length; pi++) {
                const d = Math.hypot(pts[pi].x - wx, pts[pi].y - wy);
                if (d < bestD) {
                  bestD = d;
                  hit = { splineIdx: si, ptIdx: pi };
                }
              }
            }
            if (hit) {
              dragSplineNodeRef.current = hit;
              return;
            }
          }
          dragRef.current = { active: true, startX: e.clientX, startY: e.clientY, camX: camTargetRef.current.x, camY: camTargetRef.current.y, moved: false };
        }}
        onMouseMove={(e) => {
          const wpt = clientToWorld(e.clientX, e.clientY);
          hoverWorldRef.current = wpt;
          if ((e.buttons & 1) && (tool === 'raise' || tool === 'lower' || tool === 'flatten') && dragRef.current.active) {
            sculptTerrainAt(wpt.wx, wpt.wy, tool);
            return;
          }
          if (dragSplineNodeRef.current) {
            const { wx, wy } = clientToWorld(e.clientX, e.clientY);
            const { splineIdx, ptIdx } = dragSplineNodeRef.current;
            if (splinesRef.current[splineIdx]?.points[ptIdx]) {
              splinesRef.current[splineIdx].points[ptIdx] = { x: wx, y: wy };
            }
            return;
          }
          if (!dragRef.current.active) return;
          const dx = e.clientX - dragRef.current.startX;
          const dy = e.clientY - dragRef.current.startY;
          if (Math.hypot(dx, dy) > 6) dragRef.current.moved = true;
          if (dragRef.current.moved && (e.buttons === 2 || e.buttons === 4 || tool === 'select')) {
            camTargetRef.current.x = dragRef.current.camX - dx / Math.max(0.25, zoomTargetRef.current);
            camTargetRef.current.y = dragRef.current.camY - dy / Math.max(0.25, zoomTargetRef.current);
          }
        }}
        onMouseUp={(e) => {
          if (dragSplineNodeRef.current) {
            dragSplineNodeRef.current = null;
            rebuildTerrain([...splinesRef.current]);
            notify('Titik spline diperbarui!');
            return;
          }
          if (!dragRef.current.moved && e.button === 0 && tool !== 'select') {
            const { wx, wy } = clientToWorld(e.clientX, e.clientY);
            placeAtWorld(wx, wy);
          }
          dragRef.current.active = false;
        }}
        onContextMenu={(e) => e.preventDefault()}
        onWheel={(e) => {
          e.preventDefault();
          const rect = e.currentTarget.getBoundingClientRect();
          const sx = e.clientX - rect.left;
          const sy = e.clientY - rect.top;
          const oldZoom = zoomTargetRef.current;
          const factor = e.deltaY < 0 ? 1.12 : 0.89;
          const newZoom = Math.max(0.45, Math.min(10.5, oldZoom * factor));
          const isoX = camTargetRef.current.x + sx / Math.max(0.25, oldZoom);
          const isoY = camTargetRef.current.y + sy / Math.max(0.25, oldZoom);
          zoomTargetRef.current = newZoom;
          camTargetRef.current.x = isoX - sx / Math.max(0.25, newZoom);
          camTargetRef.current.y = isoY - sy / Math.max(0.25, newZoom);
        }}
        onMouseLeave={() => {
          hoverWorldRef.current = null;
        }}
        onDragOver={(e) => {
          e.preventDefault();
          hoverWorldRef.current = clientToWorld(e.clientX, e.clientY);
        }}
        onDrop={(e) => {
          e.preventDefault();
          const { wx, wy } = clientToWorld(e.clientX, e.clientY);
          placeAtWorld(wx, wy);
        }}
      />

      {/* Cinematic Vignette */}
      {cinematicGfx && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{ background: 'radial-gradient(ellipse at center, transparent 58%, rgba(8,6,4,0.48) 100%)' }}
        />
      )}

      {/* Exact Record BBOX Guide Frame + Live Markdown Title Overlay (WYSIWYG with .webm crop) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          ref={bboxElRef}
          className={`absolute ${aspectPreset !== 'full' ? 'border-2 border-dashed border-[#F5C56B]/85 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]' : ''}`}
        >
          {aspectPreset !== 'full' && (
            <div
              ref={bboxLabelRef}
              className="absolute -top-5 left-0 px-1.5 py-0.5 rounded-t-sm bg-[#1A120C]/90 border border-[#F5C56B]/70 text-[9px] font-mono text-[#F5C56B]"
            >
              {aspectPreset}
            </div>
          )}
          <canvas ref={titleOverlayCanvasRef} className="w-full h-full block" />
        </div>
      </div>

      {/* Floating General / Group Info Balloons & Team Waypoint Flags */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {orderMarkers.map((m) => (
          <div
            key={`pt_${m.key}`}
            ref={(el) => {
              if (el) markerElsRef.current.set(m.key, el);
              else markerElsRef.current.delete(m.key);
            }}
            className="absolute top-0 left-0 flex flex-col items-center will-change-transform"
            style={{ transform: `translate3d(${m.x}px, ${m.y}px, 0) translate(-50%, -100%)`, opacity: m.active ? 1 : 0.6 }}
          >
            <div
              className="px-1.5 py-0.5 rounded-sm bg-[#140F0A]/92 border text-[9px] font-bold leading-none whitespace-nowrap shadow-lg"
              style={{ borderColor: m.color, color: m.color }}
            >
              ⚑ {m.label} · {m.orderLabel}
            </div>
            <div className="w-0.5 h-3" style={{ backgroundColor: m.color }} />
            <div className="w-2 h-2 rounded-full border border-black/60 -mt-0.5" style={{ backgroundColor: m.color }} />
          </div>
        ))}
        {!showSquadLabels && teamLabels.map((t) => (
          <div
            key={`team_${t.side}`}
            ref={(el) => {
              if (el) teamLabelElsRef.current.set(t.side, el);
              else teamLabelElsRef.current.delete(t.side);
            }}
            className="absolute top-0 left-0 px-2.5 py-0.5 rounded-sm bg-[#140F0A]/90 border-2 text-center shadow-xl whitespace-nowrap will-change-transform"
            style={{ transform: `translate3d(${t.x}px, ${t.y}px, 0) translate(-50%, -100%)`, borderColor: t.color }}
          >
            <div className="text-[11px] font-bold leading-tight tracking-wide" style={{ color: t.color }}>
              {t.label} <span className="font-mono text-[#F5DFAD]">({t.alive})</span>
            </div>
          </div>
        ))}
        {showSquadLabels && balloons.map((b) => (
          <div
            key={b.id}
            ref={(el) => {
              if (el) balloonElsRef.current.set(b.id, el);
              else balloonElsRef.current.delete(b.id);
            }}
            className="absolute top-0 left-0 px-2 py-0.5 rounded-sm bg-[#1A120C]/90 border text-center shadow-lg whitespace-nowrap will-change-transform"
            style={{ transform: `translate3d(${b.x}px, ${b.y}px, 0) translate(-50%, -100%)`, borderColor: b.color }}
          >
            <div className="text-[10px] font-bold leading-tight text-[#F5DFAD]">
              {b.label} <span className="font-mono text-[#9BE6B5]">({b.alive})</span>
            </div>
            {b.subtitle && <div className="text-[8px] text-[#B6A489] leading-none">{b.subtitle}</div>}
          </div>
        ))}
      </div>

      {/* Top Compact Studio Toolbar */}
      <header className="absolute top-2 left-2 right-2 z-30 flex items-center justify-between gap-2 pointer-events-none">
        <div className="flex items-center gap-1.5 imperial-panel px-2 py-1 rounded-sm pointer-events-auto">
          {onBack && (
            <button onClick={onBack} className="imperial-btn px-2 py-1 text-[11px] font-bold rounded-sm" title="Kembali ke menu utama">
              ← Menu
            </button>
          )}
          <button onClick={() => setPanelOpen((v) => !v)} className="imperial-btn px-2 py-1 text-[11px] font-bold rounded-sm">
            {panelOpen ? '◀ Panel' : '▶ Panel'}
          </button>
          <button
            onClick={() => setTool('select')}
            className={`px-2 py-1 text-[10px] rounded-sm ${tool === 'select' ? 'imperial-btn-primary font-bold' : 'imperial-btn'}`}
            title="Mode Kursor / Geser Peta (Esc)"
          >
            Kursor
          </button>
          <button
            onClick={() => setTool('erase')}
            className={`px-2 py-1 text-[10px] rounded-sm flex items-center gap-1 ${tool === 'erase' ? 'bg-[#8F2D22] border border-[#E87A6B] text-white font-bold' : 'imperial-btn text-[#FF9B8A]'}`}
            title="Klik objek di peta untuk menghapus (bangunan / grup / pohon / flora)"
          >
            <Trash2 className="w-3 h-3" /> Hapus
          </button>
          <button onClick={togglePlay} className="imperial-btn-primary px-2.5 py-1 text-[11px] font-bold rounded-sm flex items-center gap-1">
            {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            {paused ? 'PLAY' : 'PAUSE'}
          </button>
          {([1, 2, 3] as const).map((s) => (
            <button
              key={s}
              onClick={() => {
                setSlowMoActive(false);
                setSpeed(s);
                smoothSpeedRef.current = s;
                if (simRef.current) simRef.current.speedMultiplier = s;
              }}
              className={`px-2 py-1 text-[11px] rounded-sm ${!slowMoActive && speed === s ? 'imperial-btn-primary font-bold' : 'imperial-btn'}`}
            >
              {s}×
            </button>
          ))}
          <button
            onClick={() => {
              setSlowMoActive((v) => {
                const next = !v;
                notify(next ? `Slow-Mo ON (${slowMoPct}%) [Q]` : `Slow-Mo OFF (${speed}×) [Q]`);
                return next;
              });
            }}
            className={`px-1.5 py-1 text-[10px] rounded-sm font-mono ${slowMoActive ? 'bg-[#3B6EA5] border border-[#8FC3FF] text-white font-bold' : 'imperial-btn'}`}
            title="Toggle Slow-Mo halus (shortcut: Q)"
          >
            {slowMoPct}%
          </button>
          <select
            value={slowMoPct}
            onChange={(e) => setSlowMoPct(Number(e.target.value))}
            className="imperial-inset px-1 py-1 text-[9px] rounded-sm text-[#B6A489]"
            title="Target kecepatan Slow-Mo (shortcut: Q)"
          >
            <option value={10}>10%</option>
            <option value={25}>25%</option>
            <option value={40}>40%</option>
            <option value={50}>50%</option>
            <option value={70}>70%</option>
          </select>
          <button
            onClick={() => {
              shakeRef.current = Math.max(shakeRef.current, 12);
              soundFX.playSubBassPunch(0.95, 0);
              notify('Gempa layar [G]');
            }}
            className="imperial-btn px-1.5 py-1 text-[10px] rounded-sm"
            title="Efek gempa layar + sub-bass (shortcut: G)"
          >
            G
          </button>
          <select
            value={aspectPreset}
            onChange={(e) => setAspectPreset(e.target.value as SandboxAspectPreset)}
            className="imperial-inset px-1.5 py-1 text-[10px] rounded-sm text-[#F5DFAD]"
            title="Preset rasio ukuran BBOX rekam"
          >
            {RECORD_ASPECT_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>{p.id === 'full' ? 'Frame: Penuh' : p.label}</option>
            ))}
          </select>
          {aspectPreset !== 'full' && (
            <button
              onClick={() => setRecordFhd((v) => !v)}
              className={`px-1.5 py-1 text-[10px] rounded-sm font-mono ${recordFhd ? 'imperial-btn-primary font-bold' : 'imperial-btn'}`}
              title="Toggle resolusi output video (720p HD / 1080p Full HD)"
            >
              {recordFhd ? '1080p' : '720p'}
            </button>
          )}
          <button
            onClick={() => setShowTitleModal((v) => !v)}
            className={`px-2 py-1 text-[10px] rounded-sm ${showTitleModal || videoTitle.enabled ? 'imperial-btn-primary font-bold' : 'imperial-btn'}`}
            title="Atur judul video (Markdown, warna, outline, shadow)"
          >
            Judul
          </button>
          <button
            onClick={toggleRecord}
            className={`px-2.5 py-1 text-[11px] font-bold rounded-sm flex items-center gap-1 ${
              recording
                ? 'bg-[#B3261E] text-white animate-pulse'
                : recArmed
                  ? 'bg-[#5E1C18] border border-[#E85B48] text-[#FFD8D2]'
                  : 'imperial-btn'
            }`}
            title="Aktifkan REC dulu, lalu tekan PLAY untuk mulai merekam"
          >
            {recording ? <Square className="w-3 h-3" /> : <Circle className={`w-3 h-3 ${recArmed ? 'text-[#FF8A7A] fill-[#E85B48]' : 'text-[#E85B48]'}`} />}
            {recording ? 'REC ●' : recArmed ? 'REC SIAP' : 'REC'}
          </button>
          <button
            onClick={() => setShowGfxModal((v) => !v)}
            className={`px-2 py-1 text-[10px] rounded-sm flex items-center gap-1 ${showGfxModal ? 'imperial-btn-primary' : 'imperial-btn'}`}
            title="Pengaturan Grafis & Resolusi"
          >
            <Sparkles className="w-3 h-3" /> GFX {resScale}×
          </button>
          <button
            onClick={() => setShowTuning((v) => !v)}
            className={`px-2 py-1 text-[10px] rounded-sm flex items-center gap-1 ${showTuning ? 'imperial-btn-primary font-bold' : 'imperial-btn'}`}
            title="Tuning stat pasukan, kerapatan formasi & HP benteng (otomatis tersimpan)"
          >
            <SlidersHorizontal className="w-3 h-3" /> Tuning
          </button>
          <button
            onClick={() => {
              soundFX.muted = !soundFX.muted;
              setMuted(soundFX.muted);
            }}
            className="imperial-btn p-1.5 rounded-sm"
          >
            {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>
        </div>

        <div className="flex items-center gap-1 imperial-panel px-2 py-1 rounded-sm pointer-events-auto">
          <button onClick={() => snapshotRef.current && loadSceneData(snapshotRef.current)} className="imperial-btn px-2 py-1 text-[10px] rounded-sm flex items-center gap-1" title="Reset ke snapshot sebelum PLAY">
            <RotateCcw className="w-3 h-3" /> Reset
          </button>
          <button onClick={() => downloadSandboxScene(serializeScene())} className="imperial-btn px-2 py-1 text-[10px] rounded-sm flex items-center gap-1">
            <Save className="w-3 h-3" /> Save
          </button>
          <button onClick={() => sceneFileInputRef.current?.click()} className="imperial-btn px-2 py-1 text-[10px] rounded-sm flex items-center gap-1">
            <FolderOpen className="w-3 h-3" /> Load
          </button>
          <button onClick={handleClearMap} className="imperial-btn px-2 py-1 text-[10px] rounded-sm text-[#FF9B8A]" title="Bersihkan peta (bangunan, pasukan, sungai/jalan & titik perintah)">
            <Trash2 className="w-3 h-3" />
          </button>
          <input
            ref={sceneFileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              file.text()
                .then((txt) => {
                  const raw = JSON.parse(txt) as unknown;
                  // Peta pulau (ekspor playground terrainv1.html) juga bisa dimuat di sini.
                  if (isIslandMapJson(raw)) {
                    const island = parseIslandMapFile(raw);
                    loadSceneData(islandMapToSandboxScene(island, mainThemeId) as unknown as SandboxSceneData);
                    notify(`Pulau "${island.name ?? 'impor'}" dimuat: ${island.worldSize}² · heightmap ${island.heightSize}² · ${island.trees?.length ?? 0} pohon · ${island.scatters?.length ?? 0} scatter`);
                    return;
                  }
                  loadSceneData(raw as SandboxSceneData);
                })
                .catch((err) => {
                  console.error('[battlesandbox] gagal load scene JSON:', err);
                  notify(`Gagal load JSON: ${err instanceof Error ? err.message : String(err)}`);
                });
              e.target.value = '';
            }}
          />
        </div>
      </header>

      {/* Left Collapsible Sandbox Builder Panel */}
      {panelOpen && (
        <aside className="absolute top-14 left-2 bottom-8 w-[276px] z-20 imperial-panel rounded-sm flex flex-col overflow-hidden">
          <div className="grid grid-cols-4 border-b border-[#47331F] text-[10px]">
            {(
              [
                ['theme', Box, 'Tema'],
                ['troops', Swords, 'Unit & Kota'],
                ['terrain', Trees, 'Alam'],
                ['groups', Flag, 'Grup'],
              ] as const
            ).map(([id, Icon, label]) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`py-1.5 flex flex-col items-center gap-0.5 ${tab === id ? 'bg-[#3A2816] text-[#F5DFAD] font-bold border-b-2 border-[#D4A13E]' : 'text-[#B6A489]'}`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5 text-[11px]">
            {tab === 'theme' && (
              <>
                <label className="block space-y-1">
                  <span className="text-[10px] text-[#B6A489]">Tema Utama (Terrain)</span>
                  <select value={mainThemeId} onChange={(e) => setMainThemeId(e.target.value)} className="w-full imperial-inset px-2 py-1 rounded-sm text-[#F5DFAD]">
                    {themes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </label>
                <div className="space-y-1">
                  <span className="text-[10px] text-[#B6A489]">Ukuran Peta ({worldSize}×{worldSize})</span>
                  <div className="grid grid-cols-4 gap-1">
                    {WORLD_SIZES.map((sz) => (
                      <button key={sz} onClick={() => setWorldSize(sz)} className={`py-1 text-[10px] rounded-sm ${worldSize === sz ? 'imperial-btn-primary font-bold' : 'imperial-btn'}`}>{sz}</button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <label className="space-y-1">
                    <span className="text-[10px] text-[#B6A489]">Cuaca</span>
                    <select value={weather} onChange={(e) => setWeather(e.target.value as WeatherType)} className="w-full imperial-inset px-1.5 py-1 rounded-sm">
                      {(['clear', 'rain', 'fog', 'gale', 'snow'] as WeatherType[]).map((w) => <option key={w} value={w}>{w}</option>)}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-[#B6A489]">Waktu</span>
                    <select value={timeOfDay} onChange={(e) => setTimeOfDay(e.target.value as TimeOfDay)} className="w-full imperial-inset px-1.5 py-1 rounded-sm">
                      {(['dawn', 'noon', 'dusk', 'night'] as TimeOfDay[]).map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </label>
                </div>
                <label className="block space-y-1">
                  <span className="text-[10px] text-[#B6A489]">Radius Blend Multi-Tema: {terrainBlendRadius}</span>
                  <input type="range" min={60} max={480} step={10} value={terrainBlendRadius} onChange={(e) => setTerrainBlendRadius(Number(e.target.value))} className="w-full accent-[#59C48A]" />
                </label>

                <label className="flex items-start gap-2 pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={winOnPalaceDestroyed}
                    onChange={(e) => setWinOnPalaceDestroyed(e.target.checked)}
                    className="mt-0.5 accent-[#D4A13E]"
                  />
                  <span className="text-[10px] leading-snug text-[#E6BA64]">
                    <b>Menang jika Istana hancur</b>
                    <span className="block text-[9px] text-[#B6A489]">Pasukan menyerang ikut mengincar istana musuh; tim kalah jika semua istananya runtuh.</span>
                  </span>
                </label>

                <div className="border-t border-[#47331F] pt-2 space-y-1.5">
                  <div className="font-bold text-[#E6BA64] text-[10px]">Setting Bake Pencahayaan (Multi-Cache)</div>
                  <div className="grid grid-cols-4 gap-1">
                    {SANDBOX_BAKE_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        onClick={() => {
                          const next = normalizeVoxelBakeSettings({ ...bakeSettings, ...p.settings });
                          setBakeSettings(next);
                          const tod: TimeOfDay =
                            p.id === 'night' ? 'night' : p.id === 'dusk' ? 'dusk' : p.id === 'dawn' ? 'dawn' : 'noon';
                          setTimeOfDay(tod);
                          const hit = getCachedBakeVariant(mainThemeId, next);
                          if (hit) {
                            mainAtlasRef.current = hit.atlas;
                            atlasByThemeRef.current.set(mainThemeId, hit.atlas);
                            rendererRef.current?.refreshAtlas(hit.atlas);
                            setAtlasRev((r) => r + 1);
                            notify(`Preset "${p.label}" dimuat dari cache (${hit.hash})`);
                          } else {
                            notify(`Preset "${p.label}" dipilih — klik Bake untuk membuat cache-nya`);
                          }
                        }}
                        className="imperial-btn py-1 text-[10px] rounded-sm"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                  <label className="block">
                    <span className="text-[10px] text-[#B6A489]">Sun Intensity: {bakeSettings.sunIntensity.toFixed(2)}</span>
                    <input type="range" min={0.1} max={2.5} step={0.05} value={bakeSettings.sunIntensity} onChange={(e) => setBakeSettings((p) => ({ ...p, sunIntensity: Number(e.target.value) }))} className="w-full accent-[#D4A13E]" />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-[#B6A489]">Ambient: {bakeSettings.ambientIntensity.toFixed(2)}</span>
                    <input type="range" min={0.1} max={2.0} step={0.05} value={bakeSettings.ambientIntensity} onChange={(e) => setBakeSettings((p) => ({ ...p, ambientIntensity: Number(e.target.value) }))} className="w-full accent-[#D4A13E]" />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-[#B6A489]">Elevation: {bakeSettings.sunElevation}°</span>
                    <input type="range" min={15} max={85} step={1} value={bakeSettings.sunElevation} onChange={(e) => setBakeSettings((p) => ({ ...p, sunElevation: Number(e.target.value) }))} className="w-full accent-[#D4A13E]" />
                  </label>

                  <button
                    onClick={() => setShowAdvancedBake((v) => !v)}
                    className="w-full imperial-btn py-1 px-2 rounded-sm flex items-center justify-between text-[10px] text-[#E6BA64]"
                  >
                    <span>Advanced Lighting &amp; Bake</span>
                    <span>{showAdvancedBake ? '▾' : '▸'}</span>
                  </button>
                  {showAdvancedBake && (
                    <div className="p-2 rounded-sm bg-[#1A120C] border border-[#47331F] space-y-1.5 text-[10px]">
                      <label className="block">
                        <span className="text-[#B6A489]">Sun Azimuth: {bakeSettings.sunAzimuth}°</span>
                        <input type="range" min={0} max={360} step={5} value={bakeSettings.sunAzimuth} onChange={(e) => setBakeSettings((p) => ({ ...p, sunAzimuth: Number(e.target.value) }))} className="w-full accent-[#D4A13E]" />
                      </label>
                      <label className="block">
                        <span className="text-[#B6A489]">Gamma: {bakeSettings.gamma.toFixed(2)}</span>
                        <input type="range" min={0.5} max={2.2} step={0.05} value={bakeSettings.gamma} onChange={(e) => setBakeSettings((p) => ({ ...p, gamma: Number(e.target.value) }))} className="w-full accent-[#D4A13E]" />
                      </label>
                      <label className="block">
                        <span className="text-[#B6A489]">AO Rays (SPP): {bakeSettings.aoRays}</span>
                        <input type="range" min={0} max={32} step={2} value={bakeSettings.aoRays} onChange={(e) => setBakeSettings((p) => ({ ...p, aoRays: Number(e.target.value) }))} className="w-full accent-[#59C48A]" />
                      </label>
                      <label className="block">
                        <span className="text-[#B6A489]">Supersample: {bakeSettings.maxSupersample}×</span>
                        <input type="range" min={1} max={4} step={1} value={bakeSettings.maxSupersample} onChange={(e) => setBakeSettings((p) => ({ ...p, maxSupersample: Number(e.target.value) }))} className="w-full accent-[#59C48A]" />
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input type="checkbox" checked={bakeSettings.sharpen} onChange={(e) => setBakeSettings((p) => ({ ...p, sharpen: e.target.checked }))} className="accent-[#59C48A]" />
                        <span className="text-[#EDE0C8]">Sharpen hasil bake</span>
                      </label>
                      <div className="pt-1 border-t border-[#47331F] space-y-1">
                        <div className="text-[9px] text-[#E6BA64] font-bold">Resolusi Pixel per Voxel (PPV)</div>
                        <label className="block">
                          <span className="text-[#B6A489]">Bangunan: {bakeSettings.ppvBuilding.toFixed(2)}</span>
                          <input type="range" min={0.5} max={2} step={0.05} value={bakeSettings.ppvBuilding} onChange={(e) => setBakeSettings((p) => ({ ...p, ppvBuilding: Number(e.target.value) }))} className="w-full accent-[#6FA5F2]" />
                        </label>
                        <label className="block">
                          <span className="text-[#B6A489]">Flora/Fauna: {bakeSettings.ppvFlora.toFixed(2)}</span>
                          <input type="range" min={0.5} max={2} step={0.05} value={bakeSettings.ppvFlora} onChange={(e) => setBakeSettings((p) => ({ ...p, ppvFlora: Number(e.target.value) }))} className="w-full accent-[#6FA5F2]" />
                        </label>
                        <label className="block">
                          <span className="text-[#B6A489]">Karakter: {bakeSettings.ppvCharacter.toFixed(2)}</span>
                          <input type="range" min={0.5} max={2} step={0.05} value={bakeSettings.ppvCharacter} onChange={(e) => setBakeSettings((p) => ({ ...p, ppvCharacter: Number(e.target.value) }))} className="w-full accent-[#6FA5F2]" />
                        </label>
                        <label className="block">
                          <span className="text-[#B6A489]">Shadow: {bakeSettings.ppvShadow.toFixed(2)}</span>
                          <input type="range" min={0.2} max={1} step={0.05} value={bakeSettings.ppvShadow} onChange={(e) => setBakeSettings((p) => ({ ...p, ppvShadow: Number(e.target.value) }))} className="w-full accent-[#6FA5F2]" />
                        </label>
                      </div>
                      <button
                        onClick={() => setBakeSettings({ ...DEFAULT_VOXEL_BAKE_SETTINGS })}
                        className="w-full imperial-btn py-0.5 rounded-sm text-[9px] text-[#B6A489]"
                      >
                        Reset ke Default
                      </button>
                    </div>
                  )}
                  <button disabled={baking} onClick={() => void handleBakeTheme()} className="w-full imperial-btn-primary py-1.5 rounded-sm font-bold disabled:opacity-50">
                    {baking ? `Baking… ${Math.round(bakeProgress * 100)}%` : `Bake "${mainThemeId}" (Cache Hash)`}
                  </button>
                  {cachedVariants.length > 0 && (
                    <div className="flex items-center justify-between gap-1 text-[9px] text-[#9BE6B5]">
                      <span className="truncate">Cache aktif ({cachedVariants.length}): {cachedVariants.join(', ')}</span>
                      <button
                        onClick={() => {
                          const removed = clearBakeVariantCache(mainThemeId);
                          setCachedVariants([]);
                          notify(`Cache bake "${mainThemeId}" dibersihkan (${removed})`);
                        }}
                        className="shrink-0 text-[#FF9B8A] hover:underline"
                        title="Hapus cache bake tema ini dari memori"
                      >
                        Hapus Cache
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}

            {tab === 'troops' && (
              <>
                <div className="grid grid-cols-4 gap-1">
                  {SANDBOX_SIDE_META.map((m) => (
                    <button key={m.side} onClick={() => setSelectedSide(m.side)} className={`py-1 rounded-sm text-[10px] font-bold border ${selectedSide === m.side ? 'bg-[#3A2816] text-white' : 'bg-[#1A120C] text-[#B6A489]'}`} style={{ borderColor: selectedSide === m.side ? m.color : '#47331F' }}>
                      {m.label}
                    </button>
                  ))}
                </div>
                <label className="block space-y-1">
                  <span className="text-[10px] text-[#B6A489]">Nama Tim</span>
                  <input
                    type="text"
                    value={teamNames[selectedSide] ?? ''}
                    onChange={(e) => setTeamNames((prev) => ({ ...prev, [selectedSide]: e.target.value }))}
                    placeholder={SANDBOX_SIDE_META.find((m) => m.side === selectedSide)?.label ?? 'Tim'}
                    className="w-full imperial-inset px-2 py-1 rounded-sm text-[11px] text-[#F5DFAD]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10px] text-[#B6A489]">Tema Tim</span>
                  <select value={spawnThemeId} onChange={(e) => handleSelectTeamTheme(e.target.value)} className="w-full imperial-inset px-2 py-1 rounded-sm text-[#F5DFAD]">
                    {themes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </label>
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-[#B6A489]">Perintah &amp; Titik Tim</span>
                    {teamOrderPoints[selectedSide]?.[teamOrders[selectedSide] ?? 'attack'] && (
                      <button
                        onClick={() => {
                          const ord = teamOrders[selectedSide] ?? 'attack';
                          if (ord === 'attack' && simRef.current?.sandboxAttackPoints) {
                            delete simRef.current.sandboxAttackPoints[selectedSide];
                          }
                          setTeamOrderPoints((prev) => {
                            const cur = { ...(prev[selectedSide] ?? {}) };
                            delete cur[ord];
                            return { ...prev, [selectedSide]: cur };
                          });
                        }}
                        className="text-[9px] text-[#FF8A7A] hover:underline"
                      >
                        Hapus Titik
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {([['hold', 'Tahan'], ['rally', 'Kumpul'], ['attack', 'Serang']] as const).map(([ord, lbl]) => {
                      const active = (teamOrders[selectedSide] ?? 'attack') === ord;
                      const placing = active && tool === 'team_point';
                      return (
                        <button
                          key={ord}
                          onClick={() => handleSelectTeamOrder(ord)}
                          className={`py-1 rounded-sm text-[10px] ${placing ? 'bg-[#3B8258] border border-[#7AE0A4] text-white font-bold' : active ? 'imperial-btn-primary font-bold' : 'imperial-btn'}`}
                          title={`Aktifkan ${lbl} & klik peta untuk meletakkan titik ${lbl}`}
                        >
                          ⚑ {lbl}
                        </button>
                      );
                    })}
                  </div>
                  {tool === 'team_point' && (
                    <div className="text-[9px] text-[#9BE6B5]">
                      Klik peta untuk taruh titik <b>{(teamOrders[selectedSide] ?? 'attack') === 'hold' ? 'Tahan' : (teamOrders[selectedSide] ?? 'attack') === 'rally' ? 'Kumpul' : 'Serang'}</b> · Esc batal
                    </div>
                  )}
                </div>
                <div className="space-y-1 pt-1 border-t border-[#47331F]">
                  <span className="text-[10px] text-[#E6BA64] font-bold">Pasukan</span>
                  <div className="space-y-1">
                    <span className="text-[10px] text-[#B6A489]">Jumlah per Grup</span>
                    <div className="grid grid-cols-6 gap-1">
                      {UNIT_COUNTS.map((c) => (
                        <button key={c} onClick={() => setUnitCount(c)} className={`py-1 text-[10px] rounded-sm ${unitCount === c ? 'imperial-btn-primary font-bold' : 'imperial-btn'}`}>{c}</button>
                      ))}
                    </div>
                  </div>
                  <label className="block space-y-1">
                    <span className="text-[10px] text-[#B6A489]">Formasi</span>
                    <select value={formation} onChange={(e) => setFormation(e.target.value as FormationType)} className="w-full imperial-inset px-2 py-1 rounded-sm">
                      {FORMATIONS.map((f) => <option key={f} value={f}>{f}</option>)}
                    </select>
                  </label>
                  <div className="grid grid-cols-3 gap-1">
                    {SANDBOX_UNIT_TYPES.map((u) => (
                      <button
                        key={u.id}
                        draggable
                        onDragStart={() => { setSelectedUnit(u.id); setTool('unit'); }}
                        onClick={() => { setSelectedUnit(u.id); setTool('unit'); }}
                        className={`p-1.5 rounded-sm text-[10px] font-semibold ${tool === 'unit' && selectedUnit === u.id ? 'imperial-btn-primary' : 'imperial-btn'}`}
                      >
                        {u.label}
                      </button>
                    ))}
                  </div>
                  <div className="text-[10px] text-[#B6A489]">Drag atau klik peta untuk menaruh pasukan/bangunan sesuai Tim &amp; Tema di atas.</div>
                </div>

                <div className="space-y-2 pt-2 border-t border-[#47331F]">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] text-[#E6BA64] font-bold">Kota &amp; Bangunan</span>
                    <div className="flex items-center gap-1">
                      <button onClick={() => setRotation((p) => nextRotation(p))} className="imperial-btn px-1.5 py-0.5 rounded-sm flex items-center gap-1 text-[10px]" title="Rotasi (shortcut: R)">
                        <RotateCw className="w-3 h-3" /> {rotation * 90}°
                      </button>
                      <button
                        onClick={() => setPlaceBreached((v) => !v)}
                        className={`px-1.5 py-0.5 rounded-sm text-[10px] font-bold ${placeBreached ? 'bg-[#8F2D22] border border-[#E87A6B] text-[#FFE8E4]' : 'imperial-btn text-[#B6A489]'}`}
                        title="Toggle mode bangunan sudah rubuh/hancur (shortcut: D)"
                      >
                        D: {placeBreached ? 'Rubuh' : 'Utuh'}
                      </button>
                    </div>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer py-0.5">
                    <input
                      type="checkbox"
                      checked={winOnPalaceDestroyed}
                      onChange={(e) => setWinOnPalaceDestroyed(e.target.checked)}
                      className="accent-[#D4A13E]"
                    />
                    <span className="text-[10px] text-[#E6BA64]">Wajib hancurkan Istana untuk menang</span>
                  </label>
                  <div className="space-y-1">
                    <span className="text-[10px] text-[#B6A489]">Template Benteng</span>
                    <div className="space-y-1">
                      {templates.map((t) => (
                        <button
                          key={t.id}
                          draggable
                          onDragStart={() => { setSelectedTemplateId(t.id); setTool('template'); }}
                          onClick={() => { setSelectedTemplateId(t.id); setTool('template'); }}
                          className={`w-full text-left px-2 py-1 rounded-sm text-[10px] ${tool === 'template' && selectedTemplateId === t.id ? 'imperial-btn-primary font-bold' : 'imperial-btn'}`}
                        >
                          {t.name}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[10px] text-[#B6A489]">Bangunan Satuan</span>
                    <div className="grid grid-cols-2 gap-1">
                      {SANDBOX_PLACEABLE_STRUCTURES.map((s) => (
                        <button
                          key={s.type}
                          draggable
                          onDragStart={() => { setSelectedStructure(s.type); setTool('structure'); }}
                          onClick={() => { setSelectedStructure(s.type); setTool('structure'); }}
                          className={`px-2 py-1 rounded-sm text-[10px] ${tool === 'structure' && selectedStructure === s.type ? 'imperial-btn-primary font-bold' : 'imperial-btn'}`}
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </>
            )}

            {tab === 'terrain' && (
              <>
                <div className="grid grid-cols-2 gap-1.5">
                  <button onClick={() => setTool('river')} className={`py-2 rounded-sm flex items-center justify-center gap-1 ${tool === 'river' ? 'imperial-btn-primary font-bold' : 'imperial-btn'}`}>
                    <Waves className="w-3.5 h-3.5" /> Sungai
                  </button>
                  <button onClick={() => setTool('road')} className={`py-2 rounded-sm flex items-center justify-center gap-1 ${tool === 'road' ? 'imperial-btn-primary font-bold' : 'imperial-btn'}`}>
                    Jalan
                  </button>
                  <button onClick={() => setTool('forest')} className={`col-span-2 py-2 rounded-sm flex items-center justify-center gap-1 ${tool === 'forest' ? 'imperial-btn-primary font-bold' : 'imperial-btn'}`} title="Klik titik-titik sudut poligon hutan (min 3), klik kanan/Enter untuk selesai. Seret titik untuk edit.">
                    <Trees className="w-3.5 h-3.5" /> Hutan (Poligon)
                  </button>
                </div>
                <label className="block space-y-1">
                  <span className="text-[10px] text-[#B6A489]">Lebar Sungai/Jalan: {splineWidth}</span>
                  <input type="range" min={10} max={70} value={splineWidth} onChange={(e) => setSplineWidth(Number(e.target.value))} className="w-full accent-[#59C48A]" />
                </label>
                {activeSplineCount > 0 && (
                  <button
                    onClick={() => finishActiveSpline()}
                    className="w-full imperial-btn-primary py-1.5 rounded-sm font-bold"
                  >
                    {tool === 'forest' ? `Selesaikan Poligon Hutan (${activeSplineCount} titik)` : `Selesaikan Spline (${activeSplineCount} titik)`}
                  </button>
                )}
                {splineCount > 0 && (
                  <div className="flex items-center justify-between gap-1 text-[10px]">
                    <span className="text-[#9BE6B5]">{splineCount} jalur/poligon (seret titik untuk edit)</span>
                    <button
                      onClick={() => {
                        const next = splinesRef.current.slice(0, -1);
                        setSplineCount(next.length);
                        rebuildTerrain(next);
                        notify('Spline/poligon terakhir dihapus');
                      }}
                      className="imperial-btn px-2 py-0.5 rounded-sm text-[#FF9B8A]"
                    >
                      Hapus Terakhir
                    </button>
                  </div>
                )}
                <div className="space-y-1.5 pt-2 border-t border-[#47331F]">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-[#E6BA64]">Kontur Heightmap</span>
                    <button
                      onClick={() => {
                        const nextSeed = Math.random().toString(36).slice(2, 8).toUpperCase();
                        setTerrainSeed(nextSeed);
                        rebuildTerrain(undefined, nextSeed);
                        notify(`Kontur baru: ${nextSeed}`);
                      }}
                      className="imperial-btn-primary px-2 py-0.5 text-[10px] rounded-sm"
                    >
                      Acak Kontur
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {([
                      ['raise', 'Naik'],
                      ['lower', 'Turun'],
                      ['flatten', 'Rata'],
                    ] as const).map(([m, label]) => (
                      <button
                        key={m}
                        onClick={() => setTool(m)}
                        className={`py-1 rounded-sm text-[10px] ${tool === m ? 'imperial-btn-primary font-bold' : 'imperial-btn'}`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <label className="block">
                    <span className="text-[10px] text-[#B6A489]">Radius Kuas: {sculptRadius}</span>
                    <input type="range" min={25} max={180} step={5} value={sculptRadius} onChange={(e) => setSculptRadius(Number(e.target.value))} className="w-full accent-[#D4A13E]" />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-[#B6A489]">Kekuatan Kuas: {sculptStrength}</span>
                    <input type="range" min={1} max={12} step={1} value={sculptStrength} onChange={(e) => setSculptStrength(Number(e.target.value))} className="w-full accent-[#D4A13E]" />
                  </label>
                </div>
                <div className="space-y-1.5 pt-2 border-t border-[#47331F]">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-[#E6BA64]">Generator Terrain (Danau & Laut)</span>
                    <button
                      onClick={() => {
                        const nextSeed = Math.random().toString(36).slice(2, 8).toUpperCase();
                        setTerrainSeed(nextSeed);
                        rebuildTerrain(undefined, nextSeed, { regenNature: true });
                        notify(`Terrain digenerate ulang (seed ${nextSeed})`);
                      }}
                      className="imperial-btn-primary px-2 py-0.5 text-[10px] rounded-sm"
                    >
                      Generate Ulang
                    </button>
                  </div>
                  <label className="block space-y-1">
                    <span className="text-[10px] text-[#B6A489]">Level Air (dalam): {terrainGen.waterLevel ?? -3} unit ({((terrainGen.waterLevel ?? -3) * 0.3).toFixed(1)} m)</span>
                    <input type="range" min={-10} max={-3} step={0.5} value={terrainGen.waterLevel ?? -3} onChange={(e) => setTerrainGen((p) => ({ ...p, waterLevel: Number(e.target.value) }))} className="w-full accent-[#59C4E6]" />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[10px] text-[#B6A489]">Jumlah Danau: {terrainGen.lakeCount ?? 0}</span>
                    <input type="range" min={0} max={6} step={1} value={terrainGen.lakeCount ?? 0} onChange={(e) => setTerrainGen((p) => ({ ...p, lakeCount: Number(e.target.value) }))} className="w-full accent-[#59C4E6]" />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[10px] text-[#B6A489]">Ukuran Danau: {terrainGen.lakeRadius ?? 90}</span>
                    <input type="range" min={40} max={200} step={10} value={terrainGen.lakeRadius ?? 90} onChange={(e) => setTerrainGen((p) => ({ ...p, lakeRadius: Number(e.target.value) }))} className="w-full accent-[#59C4E6]" />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[10px] text-[#B6A489]">Kedalaman Danau/Laut: {terrainGen.lakeDepth ?? 12} unit ({((terrainGen.lakeDepth ?? 12) * 0.3).toFixed(1)} m)</span>
                    <input type="range" min={4} max={20} step={1} value={terrainGen.lakeDepth ?? 12} onChange={(e) => setTerrainGen((p) => ({ ...p, lakeDepth: Number(e.target.value) }))} className="w-full accent-[#59C4E6]" />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[10px] text-[#B6A489]">Jumlah Hutan (poligon acak): {terrainGen.forestCount ?? 0}</span>
                    <input type="range" min={0} max={6} step={1} value={terrainGen.forestCount ?? 0} onChange={(e) => setTerrainGen((p) => ({ ...p, forestCount: Number(e.target.value) }))} className="w-full accent-[#59C48A]" />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[10px] text-[#B6A489]">Ukuran Hutan: {terrainGen.forestRadius ?? 175}</span>
                    <input type="range" min={40} max={320} step={10} value={terrainGen.forestRadius ?? 175} onChange={(e) => setTerrainGen((p) => ({ ...p, forestRadius: Number(e.target.value) }))} className="w-full accent-[#59C48A]" />
                  </label>
                  <button
                    onClick={() => setTerrainGen((p) => ({ ...p, islandMode: !(p.islandMode ?? false) }))}
                    className="flex justify-between w-full px-2 py-1 rounded-sm bg-[#241B12] border border-[#4B3923]"
                  >
                    <span>Mode Pulau (tepi peta = laut)</span>
                    <span className={terrainGen.islandMode ? 'text-emerald-400 font-bold' : 'text-[#8C7B65]'}>{terrainGen.islandMode ? 'ON' : 'OFF'}</span>
                  </button>
                  <label className="block space-y-1">
                    <span className="text-[10px] text-[#B6A489]">Lebar Laut Tepi: {terrainGen.islandWidth ?? 120}</span>
                    <input type="range" min={40} max={300} step={10} value={terrainGen.islandWidth ?? 120} onChange={(e) => setTerrainGen((p) => ({ ...p, islandWidth: Number(e.target.value) }))} className="w-full accent-[#59C4E6]" disabled={!(terrainGen.islandMode ?? false)} />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[10px] text-[#B6A489]">Tinggi Bukit: {(terrainGen.hillHeight ?? 1).toFixed(1)}x</span>
                    <input type="range" min={0} max={2} step={0.1} value={terrainGen.hillHeight ?? 1} onChange={(e) => setTerrainGen((p) => ({ ...p, hillHeight: Number(e.target.value) }))} className="w-full accent-[#59C48A]" />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[10px] text-[#B6A489]">Sungai Prosedural: {terrainGen.riverCount ?? 0}</span>
                    <input type="range" min={0} max={2} step={1} value={terrainGen.riverCount ?? 0} onChange={(e) => setTerrainGen((p) => ({ ...p, riverCount: Number(e.target.value) }))} className="w-full accent-[#59C4E6]" />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[10px] text-[#B6A489]">Lebar Sungai: {terrainGen.riverWidth ?? 18}</span>
                    <input type="range" min={10} max={40} step={2} value={terrainGen.riverWidth ?? 18} onChange={(e) => setTerrainGen((p) => ({ ...p, riverWidth: Number(e.target.value) }))} className="w-full accent-[#59C4E6]" />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[10px] text-[#B6A489]">Hutan: {forestDensity.toFixed(1)}x</span>
                    <input type="range" min={0} max={2} step={0.1} value={forestDensity} onChange={(e) => setForestDensity(Number(e.target.value))} className="w-full accent-[#59C48A]" />
                  </label>
                  <div className="text-[10px] text-[#B6A489]">Air dalam (di bawah level air) tidak bisa dilewati pasukan — sungai dangkal tetap bisa dilewati. Ubah slider lalu tekan Generate Ulang (pohon & flora ikut digenerate ulang).</div>
                </div>
                <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-[#47331F]">
                  <button draggable onDragStart={() => setTool('tree')} onClick={() => setTool('tree')} className={`py-2 rounded-sm flex items-center justify-center gap-1 ${tool === 'tree' ? 'imperial-btn-primary font-bold' : 'imperial-btn'}`}>
                    <Trees className="w-3.5 h-3.5" /> Pohon Acak
                  </button>
                  <button draggable onDragStart={() => setTool('scatter')} onClick={() => setTool('scatter')} className={`py-2 rounded-sm flex items-center justify-center gap-1 ${tool === 'scatter' ? 'imperial-btn-primary font-bold' : 'imperial-btn'}`}>
                    Flora/Batu
                  </button>
                </div>
                <div className="space-y-1">
                  <span className="text-[10px] text-[#B6A489]">Jumlah per Klik ({floraCount})</span>
                  <div className="grid grid-cols-5 gap-1">
                    {[1, 5, 10, 20, 50].map((c) => (
                      <button key={c} onClick={() => setFloraCount(c)} className={`py-1 text-[10px] rounded-sm ${floraCount === c ? 'imperial-btn-primary font-bold' : 'imperial-btn'}`}>{c}</button>
                    ))}
                  </div>
                </div>
                <label className="block space-y-1">
                  <span className="text-[10px] text-[#B6A489]">Radius Sebar: {floraRadius}</span>
                  <input type="range" min={15} max={180} step={5} value={floraRadius} onChange={(e) => setFloraRadius(Number(e.target.value))} className="w-full accent-[#59C48A]" />
                </label>
                <div className="text-[10px] text-[#B6A489]">Pohon & flora otomatis tersebar acak di sekitar kursor.</div>
              </>
            )}

            {tab === 'groups' && (
              <div className="space-y-2">
                {groups.length === 0 && (
                  <div className="text-[10px] text-[#B6A489]">Belum ada grup. Taruh pasukan dari tab Unit.</div>
                )}
                {groups.map((g) => (
                  <div key={g.id} className="p-2 rounded-sm bg-[#1A120C] border border-[#47331F] space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <input value={g.label ?? ''} onChange={(e) => updateGroup(g.id, { label: e.target.value })} placeholder="Nama Jendral" className="flex-1 min-w-0 imperial-inset px-1.5 py-0.5 text-[10px] rounded-sm text-[#F5DFAD]" />
                      <button
                        onClick={() => updateGroup(g.id, { showBalloon: !g.showBalloon })}
                        className={`px-1.5 py-0.5 text-[9px] rounded-sm ${g.showBalloon ? 'imperial-btn-primary' : 'imperial-btn'}`}
                        title="Toggle Balon Info"
                      >
                        <Shield className="w-3 h-3" />
                      </button>
                      <button
                        onClick={() => {
                          if (!simRef.current) return;
                          simRef.current.squads = simRef.current.squads.filter((s) => s.id !== g.id);
                          simRef.current.soldiers = simRef.current.soldiers.filter((s) => s.squadId !== g.id);
                          setGroups((prev) => prev.filter((x) => x.id !== g.id));
                        }}
                        className="p-0.5 text-[#FF8A7A]"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                    <input value={g.subtitle ?? ''} onChange={(e) => updateGroup(g.id, { subtitle: e.target.value })} placeholder="Gelar / Info (opsional)" className="w-full imperial-inset px-1.5 py-0.5 text-[9px] rounded-sm text-[#B6A489]" />
                    <label className="flex items-center gap-1.5 text-[9px]">
                      <span className="w-10">Moral</span>
                      <input type="range" min={0} max={100} value={g.morale ?? 75} onChange={(e) => updateGroup(g.id, { morale: Number(e.target.value) })} className="flex-1 accent-[#59C48A]" />
                      <span className="w-6 text-right">{g.morale ?? 75}</span>
                    </label>
                    <label className="flex items-center gap-1.5 text-[9px]">
                      <span className="w-10">ATK</span>
                      <input type="range" min={0.5} max={3} step={0.1} value={g.atkMult ?? 1} onChange={(e) => updateGroup(g.id, { atkMult: Number(e.target.value) })} className="flex-1 accent-[#E08A50]" />
                      <span className="w-6 text-right">{(g.atkMult ?? 1).toFixed(1)}×</span>
                    </label>
                    <label className="flex items-center gap-1.5 text-[9px]">
                      <span className="w-10">DEF</span>
                      <input type="range" min={0.5} max={3} step={0.1} value={g.defMult ?? 1} onChange={(e) => updateGroup(g.id, { defMult: Number(e.target.value) })} className="flex-1 accent-[#6FA5F2]" />
                      <span className="w-6 text-right">{(g.defMult ?? 1).toFixed(1)}×</span>
                    </label>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      )}

      {/* Video Title Markdown Config Popover */}
      {showTitleModal && (
        <div className="fixed top-14 right-2 z-40 w-72 imperial-panel p-2.5 rounded-sm space-y-2 text-[10px] shadow-2xl">
          <div className="flex items-center justify-between font-bold text-[#F5DFAD]">
            <span>Judul Video (Markdown)</span>
            <button onClick={() => setShowTitleModal(false)} className="imperial-btn px-1.5 py-0.5 rounded-sm">✕</button>
          </div>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={videoTitle.enabled}
              onChange={(e) => setVideoTitle((p) => ({ ...p, enabled: e.target.checked }))}
              className="accent-[#D4A13E]"
            />
            <span className="font-bold text-[#E6BA64]">Tampilkan Judul di BBOX</span>
          </label>
          <textarea
            rows={3}
            value={videoTitle.markdown}
            onChange={(e) => setVideoTitle((p) => ({ ...p, markdown: e.target.value }))}
            placeholder={'# JUDUL BESAR\n## Subjudul\n*miring* **tebal**'}
            className="w-full imperial-inset px-2 py-1 rounded-sm text-[10px] text-[#F5DFAD] font-mono resize-y"
          />
          <div className="text-[9px] text-[#B6A489]">
            Sintaks: <code># Besar</code> · <code>## Sedang</code> · <code>### Kecil</code> · <code>**tebal**</code> · <code>*miring*</code>
          </div>
          <div className="space-y-1">
            <div className="grid grid-cols-4 gap-1">
              {([['Kecil', 0.75], ['Sedang', 1.0], ['Besar', 1.35], ['Jumbo', 1.75]] as const).map(([lbl, sc]) => (
                <button
                  key={lbl}
                  onClick={() => setVideoTitle((p) => ({ ...p, scale: sc }))}
                  className={`py-0.5 rounded-sm text-[9px] ${Math.abs(videoTitle.scale - sc) < 0.03 ? 'imperial-btn-primary font-bold' : 'imperial-btn'}`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2">
              <span className="w-16">Skala</span>
              <input type="range" min={0.6} max={2.0} step={0.05} value={videoTitle.scale} onChange={(e) => setVideoTitle((p) => ({ ...p, scale: Number(e.target.value) }))} className="flex-1 accent-[#D4A13E]" />
              <span className="w-8 text-right">{videoTitle.scale.toFixed(2)}×</span>
            </label>
          </div>
          <label className="flex items-center gap-2">
            <span className="w-16">Posisi Y</span>
            <input type="range" min={2} max={45} step={1} value={videoTitle.offsetY} onChange={(e) => setVideoTitle((p) => ({ ...p, offsetY: Number(e.target.value) }))} className="flex-1 accent-[#D4A13E]" />
            <span className="w-8 text-right">{videoTitle.offsetY}%</span>
          </label>
          <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-[#47331F]">
            <label className="space-y-0.5 text-center">
              <span className="block text-[9px] text-[#B6A489]">Teks</span>
              <input type="color" value={videoTitle.textColor} onChange={(e) => setVideoTitle((p) => ({ ...p, textColor: e.target.value }))} className="w-full h-6 bg-transparent cursor-pointer" />
            </label>
            <label className="space-y-0.5 text-center">
              <span className="block text-[9px] text-[#B6A489]">Outline</span>
              <input type="color" value={videoTitle.outlineColor} onChange={(e) => setVideoTitle((p) => ({ ...p, outlineColor: e.target.value }))} className="w-full h-6 bg-transparent cursor-pointer" />
            </label>
            <label className="space-y-0.5 text-center">
              <span className="block text-[9px] text-[#B6A489]">Shadow</span>
              <input type="color" value={videoTitle.shadowColor} onChange={(e) => setVideoTitle((p) => ({ ...p, shadowColor: e.target.value }))} className="w-full h-6 bg-transparent cursor-pointer" />
            </label>
          </div>
          <label className="flex items-center gap-2">
            <span className="w-16">Outline</span>
            <input type="range" min={0} max={8} step={0.5} value={videoTitle.outlineWidth} onChange={(e) => setVideoTitle((p) => ({ ...p, outlineWidth: Number(e.target.value) }))} className="flex-1 accent-[#59C48A]" />
            <span className="w-8 text-right">{videoTitle.outlineWidth}px</span>
          </label>
          <label className="flex items-center gap-2">
            <span className="w-16">Shadow</span>
            <input type="range" min={0} max={24} step={1} value={videoTitle.shadowBlur} onChange={(e) => setVideoTitle((p) => ({ ...p, shadowBlur: Number(e.target.value) }))} className="flex-1 accent-[#59C48A]" />
            <span className="w-8 text-right">{videoTitle.shadowBlur}px</span>
          </label>
        </div>
      )}

      {/* Compact Graphics Config Popover */}
      {showGfxModal && (
        <div className="fixed top-14 right-2 z-40 w-64 imperial-panel p-2.5 rounded-sm space-y-2 text-[10px] shadow-2xl">
          <div className="flex items-center justify-between font-bold text-[#F5DFAD]">
            <span>Pengaturan Grafis</span>
            <button onClick={() => setShowGfxModal(false)} className="imperial-btn px-1.5 py-0.5 rounded-sm">✕</button>
          </div>
          <div className="space-y-1">
            <div className="text-[#B6A489]">Resolusi Internal</div>
            <div className="grid grid-cols-5 gap-1">
              {([0.35, 0.4, 0.5, 0.75, 1] as const).map((val) => (
                <button key={val} onClick={() => setResScale(val)} className={`py-1 rounded-sm font-mono ${resScale === val ? 'imperial-btn-primary font-bold' : 'imperial-btn'}`}>
                  {val}×
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-[#B6A489] w-16 shrink-0">Brightness</span>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={brightness}
                onChange={(e) => setBrightness(Number(e.target.value))}
                className="flex-1 accent-[#D4A13E]"
              />
              <span className="font-mono text-[10px] w-8 text-right shrink-0">{brightness}%</span>
            </div>
            <button onClick={() => setAcesToneMap((v) => !v)} className="w-full flex justify-between px-2 py-1 rounded-sm bg-[#241B12] border border-[#4B3923]">
              <span>ACES Tone Map</span><span className={acesToneMap ? 'text-emerald-400 font-bold' : 'text-[#8C7B65]'}>{acesToneMap ? 'ON' : 'OFF'}</span>
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1">
            <button onClick={() => setBilinearFilter(false)} className={`py-1 rounded-sm ${!bilinearFilter ? 'imperial-btn-primary font-bold' : 'imperial-btn'}`}>Pixel</button>
            <button onClick={() => setBilinearFilter(true)} className={`py-1 rounded-sm ${bilinearFilter ? 'imperial-btn-primary font-bold' : 'imperial-btn'}`}>Bilinear</button>
          </div>
          <div className="grid grid-cols-2 gap-1">
            <button onClick={() => setVoxelTerrain((v) => !v)} className="flex justify-between px-2 py-1 rounded-sm bg-[#241B12] border border-[#4B3923]">
              <span>Fake Voxel</span><span className={voxelTerrain ? 'text-emerald-400 font-bold' : 'text-[#8C7B65]'}>{voxelTerrain ? 'ON' : 'OFF'}</span>
            </button>
            <button onClick={() => setTerrainDetail((v) => !v)} className="flex justify-between px-2 py-1 rounded-sm bg-[#241B12] border border-[#4B3923]">
              <span>Detail Noise</span><span className={terrainDetail ? 'text-emerald-400 font-bold' : 'text-[#8C7B65]'}>{terrainDetail ? 'ON' : 'OFF'}</span>
            </button>
            <button onClick={() => setGrassShader((v) => !v)} className="flex justify-between px-2 py-1 rounded-sm bg-[#241B12] border border-[#4B3923]">
              <span>Shader Rumput</span><span className={grassShader ? 'text-emerald-400 font-bold' : 'text-[#8C7B65]'}>{grassShader ? 'ON' : 'OFF'}</span>
            </button>
            <button onClick={() => setCinematicGfx((v) => !v)} className="flex justify-between px-2 py-1 rounded-sm bg-[#241B12] border border-[#4B3923]">
              <span>Shake/Vignette</span><span className={cinematicGfx ? 'text-emerald-400 font-bold' : 'text-[#8C7B65]'}>{cinematicGfx ? 'ON' : 'OFF'}</span>
            </button>
            <button onClick={() => setShowUnitArrows((v) => !v)} className="w-full flex items-center justify-between px-2 py-1 rounded-sm imperial-btn">
              <span>Panah Arah Unit</span><span className={showUnitArrows ? 'text-emerald-400 font-bold' : 'text-[#8C7B65]'}>{showUnitArrows ? 'ON' : 'OFF'}</span>
            </button>
            <button onClick={() => setShowSquadLabels((v) => !v)} className="w-full flex items-center justify-between px-2 py-1 rounded-sm imperial-btn">
              <span>Label Pasukan</span><span className={showSquadLabels ? 'text-emerald-400 font-bold' : 'text-[#8C7B65]'}>{showSquadLabels ? 'ON' : 'OFF'}</span>
            </button>
            {([
              ['softParticles', 'Soft Particles'],
              ['dynamicGlow', 'Glow Dinamis'],
              ['depthOfField', 'DoF'],
              ['ssr', 'Refleksi Air'],
            ] as const).map(([key, label]) => (
              <button key={key} onClick={() => setGfxEffects((p) => ({ ...p, [key]: !p[key] }))} className="flex justify-between px-2 py-1 rounded-sm bg-[#241B12] border border-[#4B3923]">
                <span className="truncate">{label}</span><span className={gfxEffects[key] ? 'text-emerald-400 font-bold' : 'text-[#8C7B65]'}>{gfxEffects[key] ? 'ON' : 'OFF'}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Compact Unit Tuning Popover (simplified Balance Lab tuning) */}
      {showTuning && (
        <div className="fixed top-14 right-2 z-40 w-[300px] max-h-[calc(100dvh-5.5rem)] overflow-y-auto imperial-panel p-2.5 rounded-sm space-y-2 text-[10px] shadow-2xl">
          <div className="flex items-center justify-between gap-2 font-bold text-[#F5DFAD]">
            <span className="flex items-center gap-1.5"><SlidersHorizontal className="w-3.5 h-3.5 text-[#E6BA64]" /> Tuning Pasukan</span>
            <button onClick={() => setShowTuning(false)} className="imperial-btn px-1.5 py-0.5 rounded-sm">✕</button>
          </div>
          <div className="text-[9px] text-[#B6A489]">
            Tema: <span className="text-[#F5DFAD] font-semibold">{tuningThemeName}</span> · perubahan langsung dipakai &amp; tersimpan di browser
          </div>
          <div className="flex items-center gap-1.5">
            <select
              value={tuningUnit}
              onChange={(e) => setTuningUnit(e.target.value as UnitTypeId)}
              className="flex-1 imperial-inset px-2 py-1 rounded-sm text-[#F5DFAD]"
            >
              {SANDBOX_UNIT_TYPES.map((u) => (
                <option key={u.id} value={u.id}>{u.label}</option>
              ))}
            </select>
            <button onClick={() => resetTuningUnit(tuningUnit)} className="imperial-btn px-2 py-1 rounded-sm text-[9px] text-[#B6A489]" title="Kembalikan unit ini ke default tema">
              Reset Unit
            </button>
          </div>
          <div className="flex items-center gap-1.5 imperial-inset rounded-sm p-1.5">
            <span className="text-[#B6A489]">Power</span>
            <button onClick={() => setTuningPowerPct(tuningUnit, tuningPowerPct - 5)} className="imperial-btn px-1.5 py-0.5 rounded-sm font-mono">-5%</button>
            <span className="flex-1 text-center font-mono font-bold text-[#F5DFAD]">{tuningPowerPct}%</span>
            <button onClick={() => setTuningPowerPct(tuningUnit, tuningPowerPct + 5)} className="imperial-btn px-1.5 py-0.5 rounded-sm font-mono">+5%</button>
            <button onClick={() => setTuningPowerPct(tuningUnit, 100)} className="imperial-btn px-1.5 py-0.5 rounded-sm">100%</button>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {tuningStatFields.map(([key, label, step]) => (
              <label key={key} className="space-y-0.5">
                <span className="text-[9px] text-[#B6A489]">{label}</span>
                <input
                  type="number"
                  step={step}
                  min={0}
                  value={
                    tuningDrafts[`${tuningUnit}.${key}`] ??
                    (tuningEntry[key] !== undefined ? String(tuningEntry[key]) : '')
                  }
                  placeholder={`${tuningBase[key] ?? 0}`}
                  onChange={(e) => {
                    const raw = e.target.value;
                    const k = `${tuningUnit}.${key}`;
                    setTuningDrafts((p) => ({ ...p, [k]: raw }));
                    if (raw.trim() === '' || Number.isFinite(Number(raw))) {
                      setTuningStatField(tuningUnit, key, raw);
                    }
                  }}
                  onBlur={() => {
                    const k = `${tuningUnit}.${key}`;
                    setTuningDrafts((p) => {
                      const out = { ...p };
                      delete out[k];
                      return out;
                    });
                  }}
                  className="w-full imperial-inset px-1.5 py-1 rounded-sm font-mono text-right text-[#F5DFAD]"
                />
              </label>
            ))}
          </div>
          <div className="border-t border-[#47331F] pt-2 space-y-1.5">
            <div className="font-bold text-[#E6BA64]">Engine Global</div>
            <label className="block space-y-0.5">
              <span className="flex justify-between text-[9px] text-[#B6A489]">
                <span>Kerapatan Formasi (semua unit)</span>
                <span className="font-mono text-[#F5DFAD]">{tuningDensityPct}%</span>
              </span>
              <input
                type="range"
                min={50}
                max={200}
                step={5}
                value={tuningDensityPct}
                onChange={(e) => {
                  const pct = Number(e.target.value);
                  setTuningTextNumber('formationDensity', pct === 100 ? undefined : pct / 100);
                }}
                className="w-full accent-[#E6BA64]"
              />
            </label>
            <label className="block space-y-0.5">
              <span className="flex justify-between text-[9px] text-[#B6A489]">
                <span>HP Benteng / Tembok</span>
                <span className="font-mono text-[#F5DFAD]">{tuningStructHpPct}%</span>
              </span>
              <input
                type="range"
                min={100}
                max={1000}
                step={10}
                value={tuningStructHpPct}
                onChange={(e) => {
                  const pct = Number(e.target.value);
                  setTuningTextNumber('structureHpMult', pct === 100 ? undefined : pct / 100);
                }}
                className="w-full accent-[#E6BA64]"
              />
            </label>
            <label className="block space-y-0.5">
              <span className="flex justify-between text-[9px] text-[#B6A489]">
                <span>Peluang Mundur (default)</span>
                <span className="font-mono text-[#F5DFAD]">{tuningRetreatPct}%</span>
              </span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={tuningRetreatPct}
                onChange={(e) => {
                  const pct = Number(e.target.value);
                  setTuningTextNumber('retreatChancePct', pct === 20 ? undefined : pct);
                }}
                className="w-full accent-[#E6BA64]"
              />
            </label>
          </div>
          <div className="flex items-center gap-1.5 border-t border-[#47331F] pt-2">
            <button
              onClick={() => void saveTuningToTheme()}
              disabled={tuningSaving}
              className="flex-1 imperial-btn-primary px-2 py-1 rounded-sm font-bold disabled:opacity-50"
            >
              {tuningSaving ? 'Menyimpan…' : 'Simpan ke Tema'}
            </button>
            <button onClick={() => setShowTuning(false)} className="imperial-btn px-2 py-1 rounded-sm">Tutup</button>
          </div>
        </div>
      )}

      {/* Subtle Bottom Status Bar */}
      <footer className="absolute bottom-1.5 left-2 right-2 z-10 pointer-events-none flex items-center justify-between text-[10px] text-[#D6C5AA]">
        <span className="px-2 py-0.5 rounded-sm bg-[#1A120C]/80 border border-[#47331F]/70">{statusMsg}</span>
        <span className="px-2 py-0.5 rounded-sm bg-[#1A120C]/80 border border-[#47331F]/70">
          Tool: {tool} · Rot: {rotation * 90}° · Drag/WASD pan · Scroll zoom · R putar · rev {atlasRev}
        </span>
      </footer>
    </div>
  );
};
