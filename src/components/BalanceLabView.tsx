import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CircleDot,
  Clock,
  Maximize,
  Play,
  RotateCcw,
  Settings,
  SlidersHorizontal,
  Square,
  Swords,
  Trophy,
  Users,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { UNIT_DEFINITIONS } from '../data/campaigns';
import { characterFootprintVoxels } from '../engine/voxel';
import { buildPixelSpriteAtlas, type PixelSpriteAtlas } from '../engine/spriteAtlas';
import {
  BALANCE_LAB_MAX_SQUADS_PER_SIDE,
  MAX_SOLDIERS_PER_SIDE,
  applySquadFormation,
  applyThemeUnitStats,
  buildWebGLFrameData,
  createBalanceLabSimulation,
  effectiveRangeFor,
  endBalanceLabBattle,
  getBalanceLabCatalog,
  getBalanceLabReport,
  orderBalanceLabAttack,
  spawnBalanceLabSquad,
  stepSiegeSimulation,
  syncAttackClipFrames,
  unitReloadSecondsFor,
  unitSpacingFromVoxelBbox,
  worldHeadingFromFacing8,
  type BalanceLabReport,
  type BalanceLabUnitStat,
  type SiegeSimulation,
} from '../engine/siegeEngine';
import {
  DEFAULT_ZBUFFER_EFFECTS,
  WebGL25DRenderer,
  sampleHeightAt,
  worldToIso25D,
  type ZBufferEffects,
} from '../engine/webgl25d';
import { soundFX } from '../lib/audio';
import { loadSavedRenderSettings, saveRenderSettings } from '../lib/renderSettings';
import {
  applyThemeUiTheme,
  fetchServerVoxelTheme,
  listServerVoxelThemes,
  normalizeThemeTerrainPalette,
  readLocalThemeBakeSettings,
  readLocalThemeImpactFx,
  readLocalThemeTerrainPalette,
  readLocalThemeTextConfig,
  readLocalThemeUiTheme,
  readLocalThemeUnitStats,
  resolveThemeTerrainPalette,
  saveServerVoxelThemeBalance,
  type ThemeTerrainPalette,
  type ThemeUnitStats,
  type VoxelThemeData,
  type VoxelThemeSummary,
  type VoxelThemeTextConfig,
} from '../lib/voxelThemes';
import type {
  BattleThemeId,
  FactionSide,
  LanguageMode,
  RenderResolutionScale,
  UnitImpactFxSpec,
  UnitProjectileSpec,
  UnitTypeId,
} from '../types/game';
import { normalizeVoxelBakeSettings, type VoxelBakeSettings } from '../types/voxel';
import BalanceTuningModal, { type BalanceTuningDraft } from './BalanceTuningModal';
import GraphicsSettingsPanel, { type GraphicsPerfStats } from './GraphicsSettingsPanel';
import { RECRUIT_ICONS } from './SiegeBattleView';

interface BalanceLabViewProps {
  initialThemeId?: string;
  lang: LanguageMode;
  onBack: () => void;
}

type SpeedSetting = number | 'max';

const SPEED_OPTIONS: { value: SpeedSetting; label: string }[] = [
  { value: 1, label: '1×' },
  { value: 2, label: '2×' },
  { value: 4, label: '4×' },
  { value: 8, label: '8×' },
  { value: 16, label: '16×' },
  { value: 'max', label: 'MAX' },
];

const MIN_ZOOM = 0.18;
const MAX_ZOOM = 3.2;
const FIXED_DT = 1 / 60;
/** Per-frame time budget for the MAX speed setting (keeps rendering responsive). */
const MAX_SPEED_BUDGET_MS = 10;
const MAX_SPEED_STEPS = 360;
/** Per-frame time budget for fixed-step catch-up at normal/fast speeds (preserves exact FIXED_DT). */
const NORMAL_STEP_BUDGET_MS = 10;

const LEFT_COLOR = '#C0392B';
const RIGHT_COLOR = '#2563EB';
const LEFT_LABEL_COLOR = '#F07A65';
const RIGHT_LABEL_COLOR = '#6FA8FF';

interface LabRosterEntry {
  id: string;
  unitType: UnitTypeId;
  slot: number;
  alive: number;
  initial: number;
  aiMode: string;
}

interface LabHudState {
  report: BalanceLabReport | null;
  started: boolean;
  ended: boolean;
  attackerSquads: LabRosterEntry[];
  defenderSquads: LabRosterEntry[];
}

/** Army setup captured when "Mulai Serang" is pressed, restored by Restart. */
interface LabBattleSnapshot {
  squads: { side: FactionSide; unitType: UnitTypeId }[];
}

const EMPTY_HUD: LabHudState = {
  report: null,
  started: false,
  ended: false,
  attackerSquads: [],
  defenderSquads: [],
};

function labBattleThemeFor(themeId: string, themeName?: string): BattleThemeId {
  const tag = `${themeId} ${themeName ?? ''}`.toLowerCase();
  if (/mars/.test(tag)) return 'wars_on_mars';
  if (/grand[_ -]?kingdom/.test(tag)) return 'grand_kingdom';
  return 'three_kingdoms';
}

function formatDuration(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = s - mins * 60;
  if (mins <= 0) return `${s.toFixed(1)}s`;
  return `${mins}:${rem.toFixed(1).padStart(4, '0')}`;
}

function clampZoom(z: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(z * 100) / 100));
}

export const BalanceLabView: React.FC<BalanceLabViewProps> = ({
  initialThemeId = 'kerajaan_nobunaga',
  lang,
  onBack,
}) => {
  const isId = lang === 'id';
  const T = (id: string, en: string) => (isId ? id : en);

  // --- Theme selection & loading state ---
  const [labThemeId, setLabThemeId] = useState<string>(initialThemeId);
  const [reloadNonce, setReloadNonce] = useState<number>(0);
  const [themes, setThemes] = useState<VoxelThemeSummary[]>([
    { id: 'kerajaan_nobunaga', name: 'Kerajaan Nobunaga', updatedAt: 0, entryCount: 45 },
  ]);
  const [themeName, setThemeName] = useState<string>(initialThemeId);
  const [labBattleTheme, setLabBattleTheme] = useState<BattleThemeId>('three_kingdoms');
  const [themeTextConfig, setThemeTextConfig] = useState<VoxelThemeTextConfig>({});
  const [loadPhase, setLoadPhase] = useState<'fetching' | 'atlas' | 'ready' | 'error'>('fetching');
  const [atlasProgress, setAtlasProgress] = useState<number>(0);
  const [atlasLabel, setAtlasLabel] = useState<string>('');
  const [atlasWarning, setAtlasWarning] = useState<string>('');
  const [loadingError, setLoadingError] = useState<string | null>(null);

  // --- Battle / controls state ---
  const [hud, setHud] = useState<LabHudState>(EMPTY_HUD);
  const [paused, setPaused] = useState<boolean>(false);
  /** Ryan 19 Des: DEBUG — tampilkan lingkaran radius fisik (collision footprint) tiap unit. */
  const [showFootprint, setShowFootprint] = useState<boolean>(false);
  const showFootprintRef = useRef(false);
  useEffect(() => {
    showFootprintRef.current = showFootprint;
  }, [showFootprint]);
  const [inspectedSoldierId, setInspectedSoldierId] = useState<number | null>(null);
  const [inspectedTick, setInspectedTick] = useState<number>(0);
  useEffect(() => {
    const sim = simRef.current;
    if (sim) {
      sim.debugTrailSoldierId = inspectedSoldierId;
      if (inspectedSoldierId != null) {
        const s = sim.soldiers.find((u) => u.id === inspectedSoldierId);
        if (s) {
          s.debugTrail = [{ x: s.wx, y: s.wy, h: worldHeadingFromFacing8(s.angle) }];
          s.debugTrailNextAt = sim.timeAccumulator + 0.05;
        }
      }
    }
    if (!inspectedSoldierId) return;
    const t = window.setInterval(() => setInspectedTick((n) => n + 1), 150);
    return () => window.clearInterval(t);
  }, [inspectedSoldierId]);
  const [speed, setSpeed] = useState<SpeedSetting>(8);
  const [reportOpen, setReportOpen] = useState<boolean>(false);
  const [tuningOpen, setTuningOpen] = useState<boolean>(false);
  const [tuningFocusUnit, setTuningFocusUnit] = useState<UnitTypeId | undefined>(undefined);
  const [themeUnitStats, setThemeUnitStats] = useState<ThemeUnitStats>({});
  const [themeProjectiles, setThemeProjectiles] = useState<Partial<Record<string, Partial<UnitProjectileSpec>>>>({});
  const [themeImpactFx, setThemeImpactFx] = useState<Partial<Record<string, UnitImpactFxSpec>>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [zoomPct, setZoomPct] = useState<number>(55);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [savedRenderSettings] = useState(() => loadSavedRenderSettings());
  const [resScale, setResScale] = useState<RenderResolutionScale>(savedRenderSettings.resScale ?? 0.5);
  const [bilinearFilter, setBilinearFilter] = useState<boolean>(savedRenderSettings.bilinearFilter ?? true);
  const [terrainDetail, setTerrainDetail] = useState<boolean>(savedRenderSettings.terrainDetail ?? false);
  const [grassShader, setGrassShader] = useState<boolean>(savedRenderSettings.grassShader ?? true);
  const [brightness, setBrightness] = useState<number>(savedRenderSettings.brightness ?? 50);
  const [acesToneMap, setAcesToneMap] = useState<boolean>(savedRenderSettings.acesToneMap ?? true);
  const [voxelTerrain, setVoxelTerrain] = useState<boolean>(savedRenderSettings.voxelTerrain ?? true);
  const [zEffects, setZEffects] = useState<ZBufferEffects>(() => ({
    ...DEFAULT_ZBUFFER_EFFECTS,
    ...(savedRenderSettings.zEffects ?? {}),
  }));
  const [perfStats, setPerfStats] = useState<GraphicsPerfStats>({
    fps: 60,
    frameMs: 16.6,
    simMs: 1,
    renderMs: 2,
    sprites: 0,
    history: [],
  });

  // --- Refs mirroring runtime state for the render loop ---
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const atlasRef = useRef<PixelSpriteAtlas | null>(null);
  const atlasReadyRef = useRef<boolean>(false);
  const rendererRef = useRef<WebGL25DRenderer | null>(null);
  const simRef = useRef<SiegeSimulation | null>(null);
  const themeUnitStatsRef = useRef<ThemeUnitStats>({});
  const themeBakeSettingsRef = useRef<VoxelBakeSettings>(normalizeVoxelBakeSettings(undefined));
  const themeTerrainPaletteRef = useRef<ThemeTerrainPalette | undefined>(undefined);
  const themeTextConfigRef = useRef<VoxelThemeTextConfig>({});
  const themeProjectilesRef = useRef<Partial<Record<string, Partial<UnitProjectileSpec>>>>({});
  const themeImpactFxRef = useRef<Partial<Record<string, UnitImpactFxSpec>>>({});
  const startSnapshotRef = useRef<LabBattleSnapshot | null>(null);
  const autoOpenedEndRef = useRef<boolean>(false);
  const tuningDraftRef = useRef<BalanceTuningDraft | null>(null);
  const settingsOpenRef = useRef<boolean>(false);
  settingsOpenRef.current = settingsOpen;
  const resScaleRef = useRef<RenderResolutionScale>(resScale);
  resScaleRef.current = resScale;
  const bilinearFilterRef = useRef<boolean>(bilinearFilter);
  bilinearFilterRef.current = bilinearFilter;
  const terrainDetailRef = useRef<boolean>(terrainDetail);
  terrainDetailRef.current = terrainDetail;
  const grassShaderRef = useRef<boolean>(grassShader);
  grassShaderRef.current = grassShader;
  const brightnessRef = useRef<number>(brightness);
  brightnessRef.current = brightness;
  const acesToneMapRef = useRef<boolean>(acesToneMap);
  acesToneMapRef.current = acesToneMap;
  const voxelTerrainRef = useRef<boolean>(voxelTerrain);
  voxelTerrainRef.current = voxelTerrain;
  const zEffectsRef = useRef<ZBufferEffects>(zEffects);
  zEffectsRef.current = zEffects;
  const camRef = useRef<{ x: number; y: number }>({ x: -600, y: 0 });
  const zoomRef = useRef<number>(0.55);
  const pausedRef = useRef<boolean>(false);
  const speedRef = useRef<SpeedSetting>(8);
  const simAccRef = useRef<number>(0);
  const noticeTimerRef = useRef<number | null>(null);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const panRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    camX: number;
    camY: number;
  } | null>(null);
  const pinchRef = useRef<{
    startDist: number;
    startZoom: number;
    anchorIsoX: number;
    anchorIsoY: number;
  } | null>(null);

  useEffect(() => {
    saveRenderSettings({ resScale, bilinearFilter, terrainDetail, grassShader, brightness, acesToneMap, voxelTerrain, zEffects });
  }, [resScale, bilinearFilter, terrainDetail, grassShader, brightness, acesToneMap, voxelTerrain, zEffects]);

  useEffect(() => {
    rendererRef.current?.setBilinearFiltering(bilinearFilter);
  }, [bilinearFilter]);

  const ready = loadPhase === 'ready' && atlasReadyRef.current;

  const catalog = useMemo(
    () =>
      getBalanceLabCatalog(
        labBattleTheme,
        isId ? 'id' : 'en',
        themeTextConfig,
      ),
    [labBattleTheme, isId, themeTextConfig],
  );
  const catalogByUnit = useMemo(() => {
    const map = new Map<UnitTypeId, (typeof catalog)[number]>();
    for (const opt of catalog) map.set(opt.unitType, opt);
    return map;
  }, [catalog]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    if (noticeTimerRef.current != null) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice(null);
      noticeTimerRef.current = null;
    }, 2600);
  };

  const syncHud = (sim: SiegeSimulation) => {
    const report = getBalanceLabReport(sim);
    const aliveBySquad = new Map<string, number>();
    for (const s of sim.soldiers) {
      if (!s.alive) continue;
      aliveBySquad.set(s.squadId, (aliveBySquad.get(s.squadId) ?? 0) + 1);
    }
    const entriesFor = (side: FactionSide): LabRosterEntry[] =>
      sim.squads
        .filter((q) => q.side === side)
        .sort((a, b) => (a.balanceSlot ?? 0) - (b.balanceSlot ?? 0))
        .map((q) => ({
          id: q.id,
          unitType: q.unitType,
          slot: q.balanceSlot ?? 0,
          alive: aliveBySquad.get(q.id) ?? 0,
          initial: q.initialCount,
          aiMode: q.aiMode,
        }));
    setHud({
      report,
      started: Boolean(sim.sandboxStarted),
      ended: report.ended,
      attackerSquads: entriesFor('attacker'),
      defenderSquads: entriesFor('defender'),
    });
  };

  const fitView = (silent = true) => {
    const canvas = canvasRef.current;
    const sim = simRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const cw = Math.max(1, rect.width || canvas.clientWidth || 800);
    const ch = Math.max(1, rect.height || canvas.clientHeight || 600);
    const ws = sim?.landscape.worldSize ?? 800;
    const fitZoom = clampZoom(Math.min(cw / (ws * 1.06), ch / (ws * 0.58), 1.0));
    const centerH = sim ? sampleHeightAt(sim.landscape, ws * 0.5, ws * 0.5) : 8;
    const center = worldToIso25D(ws * 0.5, ws * 0.5, centerH);
    zoomRef.current = fitZoom;
    camRef.current = {
      x: center.x - cw / (2 * fitZoom),
      y: center.y - ch / (2 * fitZoom),
    };
    setZoomPct(Math.round(fitZoom * 100));
    if (!silent) soundFX.playClick();
  };

  const applyZoomAt = (nextZoom: number, localX: number, localY: number) => {
    const oldZoom = zoomRef.current;
    const z = clampZoom(nextZoom);
    if (z === oldZoom) return;
    const anchorIx = camRef.current.x + localX / oldZoom;
    const anchorIy = camRef.current.y + localY / oldZoom;
    zoomRef.current = z;
    camRef.current = {
      x: anchorIx - localX / z,
      y: anchorIy - localY / z,
    };
    setZoomPct(Math.round(z * 100));
  };

  const zoomByButton = (factor: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    applyZoomAt(zoomRef.current * factor, rect.width * 0.5, rect.height * 0.5);
  };

  // Theme list for the picker.
  useEffect(() => {
    let cancelled = false;
    void listServerVoxelThemes()
      .then((res) => {
        if (cancelled) return;
        if (Array.isArray(res.themes) && res.themes.length > 0) setThemes(res.themes);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Load the selected theme (theme data FIRST, then apply stats/spacing, then create sim),
  // create a fresh atlas + renderer for that theme, and wait for the atlas to finish.
  useEffect(() => {
    let cancelled = false;
    let renderer: WebGL25DRenderer | null = null;

    atlasReadyRef.current = false;
    atlasRef.current = null;
    rendererRef.current = null;
    simRef.current = null;
    simAccRef.current = 0;
    pausedRef.current = false;
    setPaused(false);
    setReportOpen(false);
    setTuningOpen(false);
    autoOpenedEndRef.current = false;
    startSnapshotRef.current = null;
    tuningDraftRef.current = null;
    setHud(EMPTY_HUD);
    setAtlasProgress(0);
    setAtlasLabel('');
    setThemeTextConfig({});
    setLoadingError(null);
    setLoadPhase('fetching');
    soundFX.stopMusic();

    void (async () => {
      let data: VoxelThemeData | null = null;
      try {
        data = await fetchServerVoxelTheme(labThemeId);
      } catch (err) {
        if (cancelled) return;
        setLoadingError(err instanceof Error ? err.message : String(err));
        setLoadPhase('error');
        return;
      }
      if (cancelled) return;
      if (!data) {
        setLoadingError(`Theme "${labThemeId}" not found.`);
        setLoadPhase('error');
        return;
      }

      const nextBattleTheme = labBattleThemeFor(labThemeId, data.name);
      const nextThemeName = data.name || labThemeId;
      setLabBattleTheme(nextBattleTheme);
      setThemeName(nextThemeName);
      // Palet tanah: override lokal (hasil Simpan di Voxel Generator, termasuk
      // slider detailContrast) menang atas palet server — pola merge sama
      // dengan FortressEditorView & SiegeBattleView.
      const serverPalette = resolveThemeTerrainPalette(data);
      const localPalette = readLocalThemeTerrainPalette(labThemeId);
      const mergedPalette = localPalette
        ? normalizeThemeTerrainPalette({ ...(serverPalette ?? {}), ...localPalette })
        : serverPalette;
      applyThemeUiTheme(readLocalThemeUiTheme(labThemeId) ?? data.uiTheme, mergedPalette);
      themeTerrainPaletteRef.current = mergedPalette;
      themeBakeSettingsRef.current = normalizeVoxelBakeSettings(data.bakeSettings);
      const localBake = readLocalThemeBakeSettings(labThemeId);
      if (localBake) {
        themeBakeSettingsRef.current = normalizeVoxelBakeSettings({
          ...(data.bakeSettings ?? {}),
          ...(data.textConfig?.bakeSettings ?? {}),
          ...localBake,
        });
      }

      // Reset to baseline + apply this theme's overrides (server + local fallback) BEFORE spawning any squads.
      const localUnitStats = readLocalThemeUnitStats(labThemeId);
      const mergedUnitStats: ThemeUnitStats = {
        ...(data.unitStats ?? {}),
        ...(localUnitStats ?? {}),
      };
      themeUnitStatsRef.current = mergedUnitStats;
      setThemeUnitStats(mergedUnitStats);
      applyThemeUnitStats(mergedUnitStats);

      const local = readLocalThemeTextConfig(labThemeId);
      const localImp = readLocalThemeImpactFx(labThemeId);
      const mergedProjectiles = {
        ...(data.projectiles ?? {}),
        ...(data.textConfig?.projectiles ?? {}),
        ...(local?.projectiles ?? {}),
      };
      const mergedImpactFx = {
        ...(data.impactFx ?? {}),
        ...(data.textConfig?.impactFx ?? {}),
        ...(local?.impactFx ?? {}),
        ...(localImp ?? {}),
      };
      const merged: VoxelThemeTextConfig = {
        ...(data.textConfig ?? {}),
        ...(local ?? {}),
        buffs: { ...(data.textConfig?.buffs ?? {}), ...(local?.buffs ?? {}) },
        units: { ...(data.textConfig?.units ?? {}), ...(local?.units ?? {}) },
        ...(Object.keys(mergedProjectiles).length > 0 ? { projectiles: mergedProjectiles } : {}),
        ...(Object.keys(mergedImpactFx).length > 0 ? { impactFx: mergedImpactFx } : {}),
      };
      themeTextConfigRef.current = merged;
      themeProjectilesRef.current = mergedProjectiles;
      themeImpactFxRef.current = mergedImpactFx;
      setThemeTextConfig(merged);
      setThemeProjectiles(mergedProjectiles);
      setThemeImpactFx(mergedImpactFx);

      // Baked unit footprints from atlas.json (fallback: theme entries).
      // Voxel bbox × 1.2 maps to world-unit spacing (1 voxel = 0.1 m, 1 world unit = 0.3 m).
      const unitSpacing = Object.fromEntries(
        data.unitFootprints
          ? Object.entries(data.unitFootprints).map(
              ([id, bbox]) => [id, unitSpacingFromVoxelBbox(bbox)] as const,
            )
          : (data.entries ?? []).flatMap((e) => {
              const gs = e.gameSlot;
              if (!gs || (gs.kind !== 'unit' && gs.kind !== 'siege') || !gs.id || !e.character) {
                return [];
              }
              return [[gs.id, unitSpacingFromVoxelBbox(characterFootprintVoxels(e.character))] as const];
            }),
      ) as Partial<Record<UnitTypeId, number>>;

      const sim = createBalanceLabSimulation({
        playerColor: LEFT_COLOR,
        enemyColor: RIGHT_COLOR,
        battleTheme: nextBattleTheme,
        unitSpacing,
        weather: 'clear',
        timeOfDay: 'noon',
      });
      sim.themeTextConfig = merged;
      sim.unitProjectiles = merged.projectiles;
      sim.unitImpactFx = merged.impactFx;
      sim.speedMultiplier = 1;
      sim.paused = false;
      simRef.current = sim;
      syncHud(sim);

      soundFX.setThemeAudio(data.music ?? null, data.sfx ?? null, labThemeId);
      soundFX.playMusic(
        nextBattleTheme === 'wars_on_mars'
          ? 'battle_mars'
          : nextBattleTheme === 'grand_kingdom'
            ? 'battle_grand_kingdom'
            : 'battle_three_kingdoms',
      );

      const canvas = canvasRef.current;
      if (!canvas) {
        setLoadingError('Canvas unavailable.');
        setLoadPhase('error');
        return;
      }
      const atlas = buildPixelSpriteAtlas();
      atlasRef.current = atlas;
      try {
        renderer = new WebGL25DRenderer(canvas, atlas, sim.landscape);
      } catch (err) {
        setLoadingError(err instanceof Error ? err.message : String(err));
        setLoadPhase('error');
        return;
      }
      rendererRef.current = renderer;
      renderer.setBilinearFiltering(bilinearFilterRef.current);
      fitView();
      setLoadPhase('atlas');

      setAtlasWarning('');
      atlas.loadNanoBananaSheets(
        () => {
          if (cancelled || rendererRef.current !== renderer) return;
          renderer!.refreshAtlas(atlas);
          renderer!.setBilinearFiltering(bilinearFilterRef.current);
          atlasReadyRef.current = true;
          setLoadPhase('ready');
          const info = atlas.getLoadInfo();
          if (info.staleReason) {
            setAtlasWarning(
              T(
                `Peringatan: Atlas tema "${info.themeId}" belum dibake ulang (${info.staleReason}) — memakai file atlas yang ada.`,
                `Warning: Atlas for "${info.themeId}" is outdated (${info.staleReason}) — using existing atlas file.`,
              ),
            );
          }
          fitView();
          syncHud(sim);
          soundFX.playHorn();
        },
        labThemeId,
        (p, label) => {
          if (cancelled) return;
          setAtlasProgress(p);
          if (label) setAtlasLabel(label);
        },
        nextBattleTheme,
        {
          allowBake: false,
          onError: (msg) => {
            if (cancelled) return;
            setLoadingError(msg);
            setLoadPhase('error');
          },
        },
      );
    })();

    return () => {
      cancelled = true;
      atlasReadyRef.current = false;
      if (rendererRef.current === renderer) rendererRef.current = null;
      renderer?.dispose();
      renderer = null;
      atlasRef.current = null;
      soundFX.stopMusic();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [labThemeId, reloadNonce]);

  // Main simulation + rendering loop (runs for the lifetime of the view).
  useEffect(() => {
    let animId = 0;
    let lastTime = performance.now();
    let hudAcc = 0;
    let perfAcc = 0;
    let perfFrames = 0;
    let perfSimMs = 0;
    let perfRenderMs = 0;
    let perfSprites = 0;

    const frame = (now: number) => {
      const realDt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      const sim = simRef.current;
      const renderer = rendererRef.current;
      const atlas = atlasRef.current;
      const canvas = canvasRef.current;
      const frameStart = performance.now();
      let simMs = 0;
      let renderMs = 0;
      let frameSprites = 0;

      if (sim && renderer && atlas && canvas && atlasReadyRef.current) {
        // Sinkronkan jumlah frame klip attack asli (sekali, setelah atlas siap).
        if (!sim.attackClipFrames) syncAttackClipFrames(sim, atlas);
        // The battle ends automatically as soon as one army is wiped out;
        // sandboxStopped is set by the simulation step. Pause ("Spasi") still
        // works while the run is live.
        if (sim.sandboxStopped !== true && !pausedRef.current) {
          const curSpeed = speedRef.current;
          const simT0 = performance.now();
          if (curSpeed === 'max') {
            const t0 = performance.now();
            let steps = 0;
            while (steps < MAX_SPEED_STEPS && performance.now() - t0 < MAX_SPEED_BUDGET_MS) {
              stepSiegeSimulation(sim, FIXED_DT);
              steps++;
              if (Boolean(sim.sandboxStopped)) break;
            }
          } else {
            simAccRef.current = Math.min(FIXED_DT * Math.max(16, curSpeed * 2), simAccRef.current + realDt * curSpeed);
            const t0 = performance.now();
            let steps = 0;
            while (simAccRef.current >= FIXED_DT && steps < 64) {
              stepSiegeSimulation(sim, FIXED_DT);
              simAccRef.current -= FIXED_DT;
              steps++;
              if (Boolean(sim.sandboxStopped)) break;
              if (steps >= 1 && performance.now() - t0 >= NORMAL_STEP_BUDGET_MS) {
                // Avoid spiral-of-death catch-up spikes while preserving exact FIXED_DT stepping.
                simAccRef.current = Math.min(simAccRef.current, FIXED_DT * 4);
                break;
              }
            }
          }
          simMs = performance.now() - simT0;
        }

        sim.debugFootprint = showFootprintRef.current;
        if (sim.sandboxStarted && sim.sandboxStopped === true && !autoOpenedEndRef.current) {
          // Auto-finish: open the report on top of the Tuning & FX panel so the
          // result can be inspected and replayed immediately.
          autoOpenedEndRef.current = true;
          hudAcc = 0;
          syncHud(sim);
          setReportOpen(true);
        } else {
          hudAcc += realDt;
          if (hudAcc >= 0.35) {
            hudAcc = 0;
            syncHud(sim);
          }
        }

        const rScale = resScaleRef.current;
        const w = Math.max(1, Math.floor(canvas.clientWidth * rScale));
        const h = Math.max(1, Math.floor(canvas.clientHeight * rScale));
        if (w > 0 && h > 0) {
          if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
          }
          if (sim.trailDirty && sim.tick % 4 === 0) {
            renderer.uploadTrails(sim.trailBytes, sim.trailSize);
            sim.trailDirty = false;
          }
          if (sim.fogDirty) {
            renderer.uploadFog(sim.fogBytes, sim.fogSize);
            sim.fogDirty = false;
          }

          // zoomRef is in CSS-px world scale; the backing store may be at a
          // different resolution, so scale the zoom to keep visual scale intact.
          const zoom = zoomRef.current * rScale;
          const renderT0 = performance.now();
          const { shadows, sprites, groundRects, rects, lines, projLines, torchesWorld } = buildWebGLFrameData(
            sim,
            atlas,
            camRef.current.x,
            camRef.current.y,
            w,
            h,
            false,
            zoom,
          );
          frameSprites = sprites.length;

          renderer.renderFrame({
            viewportW: w,
            viewportH: h,
            camX: camRef.current.x,
            camY: camRef.current.y,
            zoom,
            timeSec: sim.timeAccumulator,
            weather: sim.weather,
            timeOfDay: sim.timeOfDay,
            marsTheme: sim.battleTheme === 'wars_on_mars',
            terrainPalette: themeTerrainPaletteRef.current,
            terrainDetail: terrainDetailRef.current,
            grassShader: grassShaderRef.current,
            brightness: brightnessRef.current,
            aaaSettings: { acesToneMap: acesToneMapRef.current },
            voxelTerrain: voxelTerrainRef.current,
            terrainLowRes: true,
            whiteStudio: true,
            studioBrownGray: true,
            bakeSettings: themeBakeSettingsRef.current,
            zEffects: zEffectsRef.current,
            torchesWorld,
            shadows,
            sprites,
            groundRects,
            rects,
            lines,
            projLines,
          });
          renderMs = performance.now() - renderT0;
        }
      }

      const frameMs = performance.now() - frameStart;
      perfAcc += realDt;
      perfFrames += 1;
      perfSimMs += simMs;
      perfRenderMs += renderMs;
      perfSprites = frameSprites;
      if (perfAcc >= 0.5) {
        const fps = Math.round(perfFrames / perfAcc);
        const avgSim = perfFrames > 0 ? perfSimMs / perfFrames : 0;
        const avgRender = perfFrames > 0 ? perfRenderMs / perfFrames : 0;
        setPerfStats((prev) => ({
          fps,
          frameMs: Math.round(frameMs * 10) / 10,
          simMs: Math.round(avgSim * 10) / 10,
          renderMs: Math.round(avgRender * 10) / 10,
          sprites: perfSprites,
          history: [...prev.history, fps].slice(-32),
        }));
        perfAcc = 0;
        perfFrames = 0;
        perfSimMs = 0;
        perfRenderMs = 0;
      }

      animId = requestAnimationFrame(frame);
    };

    animId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(animId);
      if (noticeTimerRef.current != null) {
        window.clearTimeout(noticeTimerRef.current);
        noticeTimerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Non-passive wheel listener so zooming never scrolls the page.
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.target instanceof HTMLCanvasElement)) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const localX = e.clientX - rect.left;
      const localY = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      applyZoomAt(zoomRef.current * factor, localX, localY);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Space toggles pause, Escape closes the report.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        setPaused((prev) => {
          const next = !prev;
          pausedRef.current = next;
          return next;
        });
      } else if (e.key === 'Escape') {
        setReportOpen(false);
        setTuningOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // --- Pointer pan / two-finger pinch handlers ---
  const clientToCanvasLocal = (clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    return {
      x: clientX - (rect?.left ?? 0),
      y: clientY - (rect?.top ?? 0),
    };
  };

  const beginPinch = () => {
    const pts = Array.from(pointersRef.current.values());
    if (pts.length < 2) return;
    const [a, b] = pts;
    const mid = clientToCanvasLocal((a.x + b.x) * 0.5, (a.y + b.y) * 0.5);
    const zoom = zoomRef.current;
    pinchRef.current = {
      startDist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      startZoom: zoom,
      anchorIsoX: camRef.current.x + mid.x / zoom,
      anchorIsoY: camRef.current.y + mid.y / zoom,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1 && e.button !== 2) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 1) {
      panRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        camX: camRef.current.x,
        camY: camRef.current.y,
      };
      pinchRef.current = null;
    } else if (pointersRef.current.size >= 2) {
      panRef.current = null;
      beginPinch();
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const count = pointersRef.current.size;
    if (count >= 2 && pinchRef.current) {
      const pts = Array.from(pointersRef.current.values());
      const [a, b] = pts;
      const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      const mid = clientToCanvasLocal((a.x + b.x) * 0.5, (a.y + b.y) * 0.5);
      const nextZoom = clampZoom(pinchRef.current.startZoom * (dist / pinchRef.current.startDist));
      zoomRef.current = nextZoom;
      camRef.current = {
        x: pinchRef.current.anchorIsoX - mid.x / nextZoom,
        y: pinchRef.current.anchorIsoY - mid.y / nextZoom,
      };
      setZoomPct(Math.round(nextZoom * 100));
      return;
    }
    const pan = panRef.current;
    if (count === 1 && pan && pan.pointerId === e.pointerId) {
      const dx = e.clientX - pan.startX;
      const dy = e.clientY - pan.startY;
      camRef.current = {
        x: pan.camX - dx / zoomRef.current,
        y: pan.camY - dy / zoomRef.current,
      };
    }
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pan = panRef.current;
    const wasClick =
      pan &&
      pan.pointerId === e.pointerId &&
      Math.hypot(e.clientX - pan.startX, e.clientY - pan.startY) < 6;
    pointersRef.current.delete(e.pointerId);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    if (wasClick && simRef.current && canvasRef.current) {
      const sim = simRef.current;
      const rect = canvasRef.current.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const cam = camRef.current;
      const z = zoomRef.current;
      let bestId: number | null = null;
      let bestD = 36;
      for (let i = 0; i < sim.soldiers.length; i++) {
        const s = sim.soldiers[i];
        if (!s.alive) continue;
        const iso = worldToIso25D(s.wx, s.wy, sampleHeightAt(sim.landscape, s.wx, s.wy));
        const px = (iso.x - cam.x) * z;
        const py = (iso.y - cam.y) * z;
        const d = Math.hypot(sx - px, sy - py);
        if (d < bestD) {
          bestD = d;
          bestId = s.id;
        }
      }
      setInspectedSoldierId(bestId);
    }
    if (pointersRef.current.size === 0) {
      panRef.current = null;
      pinchRef.current = null;
    } else if (pointersRef.current.size === 1) {
      const [remaining] = Array.from(pointersRef.current.entries());
      panRef.current = {
        pointerId: remaining[0],
        startX: remaining[1].x,
        startY: remaining[1].y,
        camX: camRef.current.x,
        camY: camRef.current.y,
      };
      pinchRef.current = null;
    } else {
      beginPinch();
    }
  };

  // --- Actions ---
  const handleSpeed = (next: SpeedSetting) => {
    speedRef.current = next;
    simAccRef.current = 0;
    setSpeed(next);
    soundFX.playClick();
  };

  const handleRecruit = (side: FactionSide, unitType: UnitTypeId) => {
    const sim = simRef.current;
    if (!sim || loadPhase !== 'ready' || sim.sandboxStarted || sim.sandboxEndedAt != null) return;
    const res = spawnBalanceLabSquad(sim, side, unitType);
    if (!res.ok) {
      const msg =
        res.reason === 'Side soldier capacity reached.'
          ? T(
              `Kapasitas prajurit penuh (maks ${MAX_SOLDIERS_PER_SIDE} per sisi).`,
              `Soldier capacity reached (max ${MAX_SOLDIERS_PER_SIDE} per side).`,
            )
          : res.reason?.includes('Max ')
            ? T(
                `Maksimal ${BALANCE_LAB_MAX_SQUADS_PER_SIDE} regu per sisi di Balance Lab.`,
                `Max ${BALANCE_LAB_MAX_SQUADS_PER_SIDE} squads per side in Balance Lab.`,
              )
            : res.reason ?? T('Gagal merekrut regu.', 'Failed to recruit squad.');
      showNotice(msg);
      return;
    }
    soundFX.playClick();
    syncHud(sim);
  };

  const handleStart = () => {
    const sim = simRef.current;
    if (!sim || loadPhase !== 'ready' || sim.sandboxStarted || sim.sandboxEndedAt != null) return;
    const ordered = orderBalanceLabAttack(sim);
    if (ordered <= 0) {
      showNotice(T('Rekrut regu di kedua sisi terlebih dahulu.', 'Recruit squads on both sides first.'));
      return;
    }
    // Snapshot the army setup so Restart can rebuild this exact battle after
    // tuning A/B comparisons.
    startSnapshotRef.current = {
      squads: sim.squads.map((q) => ({ side: q.side, unitType: q.unitType })),
    };
    autoOpenedEndRef.current = false;
    simAccRef.current = 0;
    syncHud(sim);
  };

  // Manual "Akhiri": freeze the run and declare the winner by survivors. The
  // battle also finishes automatically when one side is wiped out.
  const handleEnd = () => {
    const sim = simRef.current;
    if (!sim || loadPhase !== 'ready' || !sim.sandboxStarted || sim.sandboxStopped) return;
    endBalanceLabBattle(sim);
    simAccRef.current = 0;
    autoOpenedEndRef.current = true;
    syncHud(sim);
    setReportOpen(true);
    soundFX.playClick();
  };

  const applyTuningDraft = (draft: BalanceTuningDraft) => {
    tuningDraftRef.current = draft;
    themeUnitStatsRef.current = draft.unitStats;
    themeTextConfigRef.current = draft.textConfig;
    themeProjectilesRef.current = draft.projectiles;
    themeImpactFxRef.current = draft.impactFx;
    setThemeUnitStats(draft.unitStats);
    setThemeTextConfig(draft.textConfig);
    setThemeProjectiles(draft.projectiles);
    setThemeImpactFx(draft.impactFx);
    applyThemeUnitStats(draft.unitStats);
    const sim = simRef.current;
    if (sim) {
      sim.themeTextConfig = draft.textConfig;
      sim.unitProjectiles = draft.projectiles;
      sim.unitImpactFx = draft.impactFx;
      if (!sim.sandboxStarted) {
        for (const q of sim.squads) applySquadFormation(sim, q.id, q.formation);
        for (const s of sim.soldiers) {
          if (!s.alive) continue;
          const nextStats = UNIT_DEFINITIONS[s.unitType].stats;
          if (s.maxHp !== nextStats.hp) {
            const ratio = s.maxHp > 0 ? s.hp / s.maxHp : 1;
            s.maxHp = nextStats.hp;
            s.hp = Math.max(1, Math.min(nextStats.hp, nextStats.hp * ratio));
          }
          if (nextStats.ammo != null) s.arrowsLeft = nextStats.ammo;
        }
      }
      syncHud(sim);
    }
    showNotice(T('Perubahan stat & efek diterapkan ke simulasi.', 'Stat & FX changes applied to simulation.'));
  };

  const saveTuningDraft = async (draft: BalanceTuningDraft) => {
    applyTuningDraft(draft);
    try {
      await saveServerVoxelThemeBalance(labThemeId, draft);
      showNotice(T('Stat, harga, SFX & efek dampak tersimpan ke tema.', 'Stats, prices, SFX & impact FX saved to theme.'));
    } catch (err) {
      showNotice(
        T(
          `Disimpan lokal (server gagal: ${err instanceof Error ? err.message : String(err)})`,
          `Saved locally (server error: ${err instanceof Error ? err.message : String(err)})`,
        ),
      );
    }
  };

  const handleReset = () => {
    const sim = simRef.current;
    if (!sim || loadPhase !== 'ready') return;
    applyThemeUnitStats(themeUnitStatsRef.current);
    const spacing = { ...(sim.unitSpacing ?? {}) };
    const next = createBalanceLabSimulation({
      playerColor: LEFT_COLOR,
      enemyColor: RIGHT_COLOR,
      battleTheme: sim.battleTheme,
      unitSpacing: spacing,
      weather: sim.weather,
      timeOfDay: sim.timeOfDay,
    });
    next.themeTextConfig = themeTextConfigRef.current;
    next.unitProjectiles = themeProjectilesRef.current;
    next.unitImpactFx = themeImpactFxRef.current;
    next.speedMultiplier = 1;
    next.paused = false;
    simRef.current = next;
    rendererRef.current?.uploadLandscape(next.landscape);
    simAccRef.current = 0;
    pausedRef.current = false;
    setPaused(false);
    autoOpenedEndRef.current = false;
    startSnapshotRef.current = null;
    tuningDraftRef.current = null;
    setReportOpen(false);
    setTuningOpen(false);
    syncHud(next);
    soundFX.playClick();
  };

  /** Rebuild the exact army setup captured at "Mulai Serang" and start it immediately. */
  const replayFromSnapshot = () => {
    const sim = simRef.current;
    const snap = startSnapshotRef.current;
    if (!sim || loadPhase !== 'ready' || !snap || snap.squads.length === 0) return;
    // Pull in the latest tuning draft (unit stats, projectiles, impact FX, SFX)
    // before spawning so A/B replays use the new values.
    const draft = tuningDraftRef.current;
    if (draft) {
      themeUnitStatsRef.current = draft.unitStats;
      themeTextConfigRef.current = draft.textConfig;
      themeProjectilesRef.current = draft.projectiles;
      themeImpactFxRef.current = draft.impactFx;
      setThemeUnitStats(draft.unitStats);
      setThemeTextConfig(draft.textConfig);
      setThemeProjectiles(draft.projectiles);
      setThemeImpactFx(draft.impactFx);
    }
    applyThemeUnitStats(themeUnitStatsRef.current);
    const spacing = { ...(sim.unitSpacing ?? {}) };
    const next = createBalanceLabSimulation({
      playerColor: LEFT_COLOR,
      enemyColor: RIGHT_COLOR,
      battleTheme: sim.battleTheme,
      unitSpacing: spacing,
      weather: sim.weather,
      timeOfDay: sim.timeOfDay,
    });
    next.themeTextConfig = themeTextConfigRef.current;
    next.unitProjectiles = themeProjectilesRef.current;
    next.unitImpactFx = themeImpactFxRef.current;
    for (const sq of snap.squads) spawnBalanceLabSquad(next, sq.side, sq.unitType);
    orderBalanceLabAttack(next);
    next.speedMultiplier = 1;
    next.paused = false;
    simRef.current = next;
    rendererRef.current?.uploadLandscape(next.landscape);
    simAccRef.current = 0;
    pausedRef.current = false;
    setPaused(false);
    autoOpenedEndRef.current = false;
    setReportOpen(false);
    setTuningOpen(false);
    syncHud(next);
    soundFX.playClick();
  };

  const handleRestart = () => {
    if (startSnapshotRef.current) replayFromSnapshot();
    else handleReset();
  };

  // --- Derived HUD values ---
  const report = hud.report;
  const leftAlive = report?.attackerAlive ?? 0;
  const rightAlive = report?.defenderAlive ?? 0;
  const leftSpawned = report?.attackerSpawned ?? 0;
  const rightSpawned = report?.defenderSpawned ?? 0;
  const leftSquads = hud.attackerSquads;
  const rightSquads = hud.defenderSquads;
  const hasLeft = leftSpawned > 0;
  const hasRight = rightSpawned > 0;
  const gatheringCount =
    leftSquads.filter((q) => q.alive > 0 && q.aiMode === 'rally_gather').length +
    rightSquads.filter((q) => q.alive > 0 && q.aiMode === 'rally_gather').length;
  const battleStarted = hud.started;
  const battleDecided = (report?.winner ?? null) != null;
  const battleStopped = report?.stopped ?? false;
  const canStart = ready && !battleStarted && !battleStopped && hasLeft && hasRight;
  const canRecruit = ready && !battleStarted && !battleStopped;
  const durationSec = report?.durationSec ?? 0;

  const winnerLabel =
    report?.winner === 'attacker'
      ? T('Pasukan KIRI Menang', 'LEFT Army Wins')
      : report?.winner === 'defender'
        ? T('Pasukan KANAN Menang', 'RIGHT Army Wins')
        : T('Seri', 'Draw');

  let statusLabel = '';
  let statusTone: 'ready' | 'live' | 'decided' | 'stopped' = 'ready';
  if (loadPhase === 'error') {
    statusLabel = T('Gagal memuat tema', 'Failed to load theme');
    statusTone = 'stopped';
  } else if (!ready) {
    statusLabel = T('Memuat...', 'Loading...');
  } else if (battleDecided) {
    statusLabel = winnerLabel;
    statusTone = 'decided';
  } else if (battleStopped) {
    statusLabel = T('Dihentikan', 'Stopped');
    statusTone = 'stopped';
  } else if (battleStarted) {
    statusLabel = paused ? T('Jeda', 'Paused') : T('Pertempuran', 'Battle');
    statusTone = 'live';
  } else if (!hasLeft || !hasRight) statusLabel = T('Rekrut regu di kedua sisi', 'Recruit squads on both sides');
  else if (gatheringCount > 0) statusLabel = T('Pasukan berkumpul...', 'Squads gathering...');
  else statusLabel = T('Siap — tekan Mulai', 'Ready — press Start');

  const sidePanel = (side: FactionSide) => {
    const isLeft = side === 'attacker';
    const accent = isLeft ? LEFT_LABEL_COLOR : RIGHT_LABEL_COLOR;
    const dot = isLeft ? LEFT_COLOR : RIGHT_COLOR;
    const squadList = isLeft ? leftSquads : rightSquads;
    const spawned = isLeft ? leftSpawned : rightSpawned;
    const alive = isLeft ? leftAlive : rightAlive;
    const title = isLeft
      ? T(`Pasukan Kiri`, `Left Army`)
      : T(`Pasukan Kanan`, `Right Army`);
    const sub = isLeft ? T('Penyerang', 'Attacker') : T('Bertahan', 'Defender');

    return (
      <aside
        className={`w-[276px] max-[1240px]:w-[232px] max-[920px]:w-[190px] shrink-0 h-full overflow-y-auto bg-[#1b140e]/95 ${
          isLeft ? 'border-r' : 'border-l'
        } border-[#47331F]`}
      >
        <div className="px-3 py-2.5 border-b border-[#47331F] sticky top-0 z-10 bg-[#1b140e]/98 backdrop-blur-sm">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: dot }} />
            <h2 className="font-display text-sm font-bold truncate" style={{ color: accent }}>
              {title}
            </h2>
            <span className="ml-auto text-[10px] uppercase tracking-wide text-[#9E8B70]">{sub}</span>
          </div>
          <div className="mt-1.5 grid grid-cols-3 gap-1.5 text-center">
            <div className="imperial-inset rounded-sm px-1 py-1">
              <div className="text-[11px] font-bold font-mono-num tabular-nums" style={{ color: accent }}>
                {alive}
              </div>
              <div className="text-[9px] text-[#9E8B70] leading-tight">{T('Hidup', 'Alive')}</div>
            </div>
            <div className="imperial-inset rounded-sm px-1 py-1">
              <div className="text-[11px] font-bold font-mono-num tabular-nums text-[#EDE0C8]">
                {spawned}
              </div>
              <div className="text-[9px] text-[#9E8B70] leading-tight">{T('Total', 'Spawned')}</div>
            </div>
            <div className="imperial-inset rounded-sm px-1 py-1">
              <div
                className={`text-[11px] font-bold font-mono-num tabular-nums ${
                  squadList.length >= BALANCE_LAB_MAX_SQUADS_PER_SIDE ? 'text-[#F5C56B]' : 'text-[#EDE0C8]'
                }`}
              >
                {squadList.length}/{BALANCE_LAB_MAX_SQUADS_PER_SIDE}
              </div>
              <div className="text-[9px] text-[#9E8B70] leading-tight">{T('Regu', 'Squads')}</div>
            </div>
          </div>
        </div>

        <div className="p-2.5 space-y-1.5 border-b border-[#47331F]">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display text-[11px] font-bold text-[#E6BA64] uppercase tracking-wide">
              {T('Rekrut Regu', 'Recruit Squad')}
            </span>
            <span className="text-[9px] text-[#9E8B70]">{T('Gratis', 'Free')}</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {catalog.map((opt) => {
              const Icon = RECRUIT_ICONS[opt.unitType] ?? Swords;
              const fullSquads = squadList.length >= BALANCE_LAB_MAX_SQUADS_PER_SIDE;
              const fullSoldiers = spawned + opt.count > MAX_SOLDIERS_PER_SIDE;
              const disabled = !canRecruit || fullSquads || fullSoldiers;
              const def = UNIT_DEFINITIONS[opt.unitType];
              const statBits = [
                `HP ${Math.round(def.stats.hp)}`,
                `ATK ${Math.round(def.stats.attack)}`,
                `DEF ${Math.round(def.stats.defense)}`,
                `SPD ${Math.round(def.stats.speed)}`,
              ];
              if (def.category === 'ranged' || def.category === 'siege') {
                statBits.push(`RNG ${Math.round(def.stats.range)}`);
              }
              if (def.stats.siegeDamage > 0) statBits.push(`SIEGE ${Math.round(def.stats.siegeDamage)}`);
              return (
                <button
                  key={opt.unitType}
                  type="button"
                  onClick={() => handleRecruit(side, opt.unitType)}
                  disabled={disabled}
                  title={`${opt.label} ×${opt.count}\n${statBits.join(' · ')}`}
                  className="imperial-btn rounded-sm px-2 py-1.5 flex flex-col gap-0.5 text-left disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:brightness-100 min-w-0"
                >
                  <span className="flex items-center justify-between gap-1 w-full">
                    <Icon className="w-3.5 h-3.5 shrink-0" style={{ color: accent }} />
                    <span className="text-[10px] font-mono-num tabular-nums text-[#B6A489]">
                      ×{opt.count}
                    </span>
                  </span>
                  <span className="text-[10px] leading-tight truncate w-full text-[#EDE0C8]">
                    {opt.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
          {!canRecruit && ready && (
            <div className="text-[9.5px] text-[#9E8B70] leading-snug pt-0.5">
              {T('Reset untuk mengubah susunan pasukan.', 'Reset to change the army setup.')}
            </div>
          )}
        </div>

        <div className="p-2.5 space-y-1.5">
          <div className="flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-[#B6A489] shrink-0" />
            <span className="font-display text-[11px] font-bold text-[#E6BA64] uppercase tracking-wide">
              {T('Daftar Pasukan', 'Army Roster')}
            </span>
          </div>
          {squadList.length === 0 ? (
            <div className="imperial-inset rounded-sm px-2.5 py-3 text-center text-[10px] text-[#8F7C62]">
              {T('Belum ada regu. Klik unit di atas untuk menurunkan regu.', 'No squads yet. Click a unit above to deploy.')}
            </div>
          ) : (
            <div className="space-y-1">
              {squadList.map((entry) => {
                const Icon = RECRUIT_ICONS[entry.unitType] ?? Swords;
                const label =
                  catalogByUnit.get(entry.unitType)?.shortLabel ??
                  UNIT_DEFINITIONS[entry.unitType].name[isId ? 'id' : 'en'];
                return (
                  <div
                    key={entry.id}
                    className="flex items-center gap-1.5 px-2 py-1 rounded-sm bg-black/25 border border-white/5"
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" style={{ color: accent }} />
                    <span className="flex-1 min-w-0 truncate text-[10.5px] text-[#EDE0C8]">{label}</span>
                    <span
                      className={`text-[8.5px] font-bold px-1 py-px rounded-sm border shrink-0 ${
                        entry.aiMode === 'rally_gather' || entry.aiMode === 'rally_ready'
                          ? 'text-[#F5C56B] border-[#F5C56B]/40'
                          : 'text-[#FF9E80] border-[#FF9E80]/40'
                      }`}
                      title={
                        entry.aiMode === 'rally_gather'
                          ? T('Mode kumpul — bergerak ke titik kumpul', 'Rally mode — moving to rally point')
                          : entry.aiMode === 'rally_ready'
                            ? T('Sudah di titik kumpul — menunggu Mulai', 'At rally point — waiting for Start')
                            : T('Mode serang', 'Attack mode')
                      }
                    >
                      {entry.aiMode === 'rally_gather'
                        ? T('Kumpul', 'Rally')
                        : entry.aiMode === 'rally_ready'
                          ? T('Siap', 'Ready')
                          : entry.aiMode === 'retreat_recover'
                            ? T('Mundur', 'Retreat')
                            : T('Serang', 'Attack')}
                    </span>
                    <span className="text-[9px] text-[#9E8B70] font-mono-num shrink-0">
                      #{entry.slot + 1}
                    </span>
                    <span
                      className={`text-[10px] font-mono-num tabular-nums shrink-0 ${
                        entry.alive > 0 ? 'text-[#EDE0C8]' : 'text-[#7a6a58]'
                      }`}
                    >
                      {entry.alive}/{entry.initial}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </aside>
    );
  };

  const renderReportTable = (side: FactionSide, units: BalanceLabUnitStat[]) => {
    const isLeft = side === 'attacker';
    const accent = isLeft ? LEFT_LABEL_COLOR : RIGHT_LABEL_COLOR;
    const sideUnits = units
      .filter((u) => u.side === side)
      .sort((a, b) => {
        const ai = catalog.findIndex((o) => o.unitType === a.unitType);
        const bi = catalog.findIndex((o) => o.unitType === b.unitType);
        return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi);
      });
    const total = sideUnits.reduce(
      (acc, u) => {
        acc.spawned += u.spawned;
        acc.alive += u.alive;
        acc.losses += u.losses;
        acc.kills += u.kills;
        acc.dmg += u.damageDealt;
        acc.heal += u.healingDone;
        return acc;
      },
      { spawned: 0, alive: 0, losses: 0, kills: 0, dmg: 0, heal: 0 },
    );
    return (
      <div className="imperial-inset rounded-sm p-2.5 min-w-0">
        <div className="flex items-center gap-2 mb-2">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: isLeft ? LEFT_COLOR : RIGHT_COLOR }}
          />
          <span className="font-display text-xs font-bold" style={{ color: accent }}>
            {isLeft ? T('Pasukan Kiri', 'Left Army') : T('Pasukan Kanan', 'Right Army')}
          </span>
          <span className="ml-auto text-[10px] text-[#B6A489] font-mono-num tabular-nums">
            {total.alive}/{total.spawned} {T('hidup', 'alive')}
          </span>
        </div>
        {sideUnits.length === 0 ? (
          <div className="text-[11px] text-[#8F7C62] py-3 text-center">
            {T('Tidak ada data unit.', 'No unit data.')}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[10.5px] border-collapse">
              <thead>
                <tr className="text-[#9E8B70] text-[9.5px] uppercase tracking-wide">
                  <th className="text-left font-semibold py-1 pr-2">{T('Unit', 'Unit')}</th>
                  <th className="text-right font-semibold py-1 px-1">{T('Turun', 'Spawn')}</th>
                  <th className="text-right font-semibold py-1 px-1">{T('Hidup', 'Alive')}</th>
                  <th className="text-right font-semibold py-1 px-1">{T('Hilang', 'Loss')}</th>
                  <th className="text-right font-semibold py-1 px-1">{T('Bunuh', 'Kills')}</th>
                  <th className="text-right font-semibold py-1 px-1">{T('Dmg', 'Dmg')}</th>
                  <th className="text-right font-semibold py-1 px-1">{T('Sembuh', 'Heal')}</th>
                  <th className="text-right font-semibold py-1 pl-1">{T('Atur', 'Tune')}</th>
                </tr>
              </thead>
              <tbody>
                {sideUnits.map((u) => {
                  const Icon = RECRUIT_ICONS[u.unitType] ?? Swords;
                  const label =
                    catalogByUnit.get(u.unitType)?.shortLabel ??
                    UNIT_DEFINITIONS[u.unitType].name[isId ? 'id' : 'en'];
                  return (
                    <tr key={`${u.side}:${u.unitType}`} className="border-t border-white/5">
                      <td className="py-1 pr-2">
                        <span className="flex items-center gap-1.5 min-w-0">
                          <Icon className="w-3 h-3 shrink-0" style={{ color: accent }} />
                          <span className="truncate text-[#EDE0C8]">{label}</span>
                        </span>
                      </td>
                      <td className="py-1 px-1 text-right font-mono-num tabular-nums text-[#C7B497]">
                        {u.spawned}
                      </td>
                      <td className="py-1 px-1 text-right font-mono-num tabular-nums text-[#EDE0C8]">
                        {u.alive}
                      </td>
                      <td className="py-1 px-1 text-right font-mono-num tabular-nums text-[#F0A08F]">
                        {u.losses}
                      </td>
                      <td className="py-1 px-1 text-right font-mono-num tabular-nums text-[#F5DFAD]">
                        {u.kills}
                      </td>
                      <td className="py-1 px-1 text-right font-mono-num tabular-nums text-[#EDE0C8]">
                        {Math.round(u.damageDealt)}
                      </td>
                      <td className="py-1 px-1 text-right font-mono-num tabular-nums text-[#8EE6A4]">
                        {Math.round(u.healingDone)}
                      </td>
                      <td className="py-1 pl-1 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setTuningFocusUnit(u.unitType);
                            setTuningOpen(true);
                            soundFX.playClick();
                          }}
                          className="imperial-btn px-1.5 py-0.5 text-[9.5px] rounded-sm text-[#E6BA64]"
                          title={T('Sesuaikan power, harga, atau efek unit ini', 'Tune power, price, or FX for this unit')}
                        >
                          {T('Atur', 'Tune')}
                        </button>
                      </td>
                    </tr>
                  );
                })}
                <tr className="border-t border-[#47331F] font-semibold">
                  <td className="py-1 pr-2 text-[#E6BA64]">{T('Total', 'Total')}</td>
                  <td className="py-1 px-1 text-right font-mono-num tabular-nums text-[#E6BA64]">
                    {total.spawned}
                  </td>
                  <td className="py-1 px-1 text-right font-mono-num tabular-nums text-[#E6BA64]">
                    {total.alive}
                  </td>
                  <td className="py-1 px-1 text-right font-mono-num tabular-nums text-[#F0A08F]">
                    {total.losses}
                  </td>
                  <td className="py-1 px-1 text-right font-mono-num tabular-nums text-[#F5DFAD]">
                    {total.kills}
                  </td>
                  <td className="py-1 px-1 text-right font-mono-num tabular-nums text-[#EDE0C8]">
                    {Math.round(total.dmg)}
                  </td>
                  <td className="py-1 px-1 text-right font-mono-num tabular-nums text-[#8EE6A4]">
                    {Math.round(total.heal)}
                  </td>
                  <td />
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="w-full h-full flex flex-col bg-[var(--ui-bg,#1d1712)] text-[var(--ui-text,#ede0c8)] select-none">
      {/* Header toolbar */}
      <header className="relative z-20 shrink-0 flex flex-wrap items-center gap-2 px-3 py-2 border-b border-[#47331F] bg-[#17110b]/95">
        <button
          type="button"
          onClick={() => {
            soundFX.playClick();
            onBack();
          }}
          className="imperial-btn px-2.5 py-1.5 text-xs rounded-sm flex items-center gap-1.5 shrink-0"
          title={T('Kembali ke menu', 'Back to menu')}
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{T('Kembali', 'Back')}</span>
        </button>

        <div className="flex items-center gap-2 min-w-0 shrink-0">
          <Swords className="w-4 h-4 text-[#E6BA64] shrink-0" />
          <div className="leading-tight">
            <div className="font-display text-sm font-bold text-[#F5DFAD] whitespace-nowrap">
              {T('Balance Lab', 'Balance Lab')}
            </div>
            <div className="text-[9.5px] text-[#9E8B70] whitespace-nowrap max-w-[190px] truncate">
              {themeName} · {T('Sandbox Pertempuran', 'Battle Sandbox')}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-[10px] text-[#9E8B70] hidden sm:inline">{T('Tema:', 'Theme:')}</span>
          <select
            value={labThemeId}
            onChange={(e) => {
              const nextId = e.target.value;
              soundFX.playClick();
              setLabThemeId(nextId);
            }}
            className="imperial-inset px-2 py-1 text-xs rounded-sm text-[#F5DFAD] max-w-[190px]"
            title={T('Pilih tema voxel', 'Select voxel theme')}
          >
            {themes.map((th) => (
              <option key={th.id} value={th.id}>
                {th.name} ({th.id === 'default' && th.entryCount === 0 ? 'builtin' : `${th.entryCount}`})
                {th.atlasUpToDate === false ? ' ⚠' : ''}
              </option>
            ))}
            {!themes.some((th) => th.id === labThemeId) && (
              <option value={labThemeId}>{themeName}</option>
            )}
          </select>
        </div>

        <div className="flex-1" />

        <div className="flex items-center gap-1.5 flex-wrap">
          {/* Speed selector */}
          <div className="flex items-center gap-1 imperial-inset rounded-sm px-1 py-0.5" title={T('Kecepatan simulasi', 'Simulation speed')}>
            <span className="text-[9px] text-[#9E8B70] px-1 hidden md:inline">{T('Speed', 'Speed')}</span>
            {SPEED_OPTIONS.map((opt) => (
              <button
                key={String(opt.value)}
                type="button"
                onClick={() => handleSpeed(opt.value)}
                className={`px-1.5 py-0.5 rounded-sm text-[10px] font-mono-num tabular-nums transition-colors ${
                  speed === opt.value
                    ? 'bg-[#E6BA64] text-[#1a120c] font-bold'
                    : 'text-[#C7B497] hover:text-[#F5DFAD] hover:bg-white/5'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleRestart}
            disabled={!ready}
            className="imperial-btn px-2.5 py-1.5 text-xs rounded-sm flex items-center gap-1.5 disabled:opacity-40"
            title={T(
              'Ulangi perang dengan susunan pasukan yang sama (menerapkan tuning terbaru)',
              'Replay the battle with the same army setup (applies latest tuning)',
            )}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{T('Restart', 'Restart')}</span>
          </button>

          <button
            type="button"
            onClick={handleStart}
            disabled={!canStart}
            className="imperial-btn-primary px-3.5 py-1.5 text-xs rounded-sm font-display font-bold flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:brightness-100"
            title={
              canStart
                ? T('Perintahkan semua pasukan menyerang', 'Order all units to attack')
                : T('Rekrut regu di kedua sisi terlebih dahulu', 'Recruit squads on both sides first')
            }
          >
            <Play className="w-3.5 h-3.5" />
            <span>{T('Mulai Serang', 'Start')}</span>
          </button>

          <button
            type="button"
            onClick={handleReset}
            disabled={!ready}
            className="imperial-btn px-2.5 py-1.5 text-xs rounded-sm flex items-center gap-1.5 disabled:opacity-40"
            title={T('Kosongkan pasukan & mulai ulang battle', 'Clear armies & restart battle')}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{T('Reset', 'Reset')}</span>
          </button>

          {battleStarted && !battleStopped && (
            <button
              type="button"
              onClick={handleEnd}
              className="imperial-btn px-2.5 py-1.5 text-xs rounded-sm flex items-center gap-1.5 text-[#F5DFAD]"
              title={T(
                'Hentikan simulasi sekarang & catat pemenang (sisa pasukan terbanyak).',
                'Stop the simulation now & record the winner (most survivors).',
              )}
            >
              <Square className="w-3.5 h-3.5 text-[#E8705C]" />
              <span>{T('Akhiri', 'End')}</span>
            </button>
          )}

          {battleStarted && (
            <button
              type="button"
              onClick={() => {
                setReportOpen(true);
                soundFX.playClick();
              }}
              className="imperial-btn px-2.5 py-1.5 text-xs rounded-sm flex items-center gap-1.5 text-[#F5DFAD]"
              title={T('Lihat laporan pertempuran', 'View battle report')}
            >
              <Trophy className="w-3.5 h-3.5 text-[#E6BA64]" />
              <span>{T('Laporan', 'Report')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setTuningFocusUnit(undefined);
              setTuningOpen(true);
              soundFX.playClick();
            }}
            disabled={!ready}
            className="imperial-btn px-2.5 py-1.5 text-xs rounded-sm flex items-center gap-1.5 text-[#F5DFAD] disabled:opacity-40"
            title={T('Atur Power %, harga Gold/Goods, detail stat, proyektil & efek dampak', 'Tune unit power %, prices, detail stats, projectiles & impact FX')}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#E6BA64]" />
            <span>{T('Tuning & FX', 'Tuning & FX')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowFootprint((v) => !v);
              soundFX.playClick();
            }}
            disabled={!ready}
            className={`imperial-btn px-2.5 py-1.5 text-xs rounded-sm flex items-center gap-1.5 disabled:opacity-40 ${
              showFootprint ? 'text-[#F5C56B] border-[#D4A13E]/60' : ''
            }`}
            title={T(
              'Tampilkan lingkaran radius fisik (collision footprint) tiap unit — debug jarak serang & dorongan fisika',
              'Show each unit’s physical collision-radius circle — debug attack range & physics push',
            )}
          >
            <CircleDot className="w-3.5 h-3.5" />
            <span>{T('Radius Fisik', 'Phys. Radius')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSettingsOpen((v) => !v);
              soundFX.playClick();
            }}
            disabled={!ready}
            className={`imperial-btn px-2.5 py-1.5 text-xs rounded-sm flex items-center gap-1.5 disabled:opacity-40 ${
              settingsOpen ? 'text-[#F5C56B] border-[#D4A13E]/60' : ''
            }`}
            title={T('Pengaturan grafik & efek', 'Graphics & effects settings')}
          >
            <Settings className="w-3.5 h-3.5" />
            <span>{T('Setting Render', 'Render Settings')}</span>
          </button>
        </div>
      </header>

      {/* Three-panel battlefield */}
      <div className="flex-1 min-h-0 flex">
        {sidePanel('attacker')}

        {/* Center simulation viewport */}
        <div
          ref={viewportRef}
          className="relative flex-1 min-w-0 h-full overflow-hidden bg-[#f3f4f6]"
        >
          <canvas
            key={`${labThemeId}:${reloadNonce}`}
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerEnd}
            onPointerCancel={handlePointerEnd}
            onContextMenu={(e) => e.preventDefault()}
            style={{ imageRendering: bilinearFilter ? 'auto' : 'pixelated' }}
            className="absolute inset-0 w-full h-full block touch-none cursor-grab active:cursor-grabbing"
          />

          {(() => {
            void inspectedTick;
            const sim = simRef.current;
            if (!inspectedSoldierId || !sim) return null;
            const s = sim.soldiers.find((u) => u.id === inspectedSoldierId);
            if (!s) return null;
            const sq = sim.squads.find((q) => q.id === s.squadId);
            const uDef = UNIT_DEFINITIONS[s.unitType];
            let nearestD = Infinity;
            for (let i = 0; i < sim.soldiers.length; i++) {
              const e = sim.soldiers[i];
              if (!e.alive || e.side === s.side) continue;
              const d = Math.hypot(e.wx - s.wx, e.wy - s.wy);
              if (d < nearestD) nearestD = d;
            }
            const sqAlive = sim.soldiers.filter((u) => u.alive && u.squadId === s.squadId).length;
            const outAmmo = uDef.category === 'ranged' && (s.arrowsLeft ?? 0) <= 0;
            const reloadSec = unitReloadSecondsFor(sim, s.side, s.unitType, outAmmo ? 0.95 : 0.85);
            const roa = (1 / Math.max(0.05, reloadSec)).toFixed(2);
            const effRange = outAmmo ? 26 : effectiveRangeFor(sim, s.unitType);
            return (
              <div className="absolute bottom-3 left-3 z-20 w-[245px] rounded-sm border border-[#7C5B34] bg-[#18130E]/92 px-3 py-2 text-[11px] text-[#F5DFAD] shadow-xl font-mono-num">
                <div className="flex items-center justify-between border-b border-[#47331F] pb-1 mb-1.5">
                  <span className="font-display font-bold text-[#E8C885] truncate">
                    {s.side} · {s.unitType}
                  </span>
                  <button
                    onClick={() => setInspectedSoldierId(null)}
                    className="text-[#B6A489] hover:text-white px-1"
                    title="Tutup"
                  >
                    ✕
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px]">
                  <span className="text-[#B6A489]">HP</span>
                  <span className="text-right">{Math.round(s.hp)} / {Math.round(s.maxHp)}</span>
                  <span className="text-[#B6A489]">Ammo</span>
                  <span className={`text-right font-bold ${outAmmo ? 'text-[#FF6B6B]' : 'text-[#8EE6A4]'}`}>
                    {uDef.category === 'ranged' ? `${s.arrowsLeft ?? 0}${outAmmo ? ' (HABIS)' : ''}` : '—'}
                  </span>
                  <span className="text-[#B6A489]">Rate of Attack</span>
                  <span className="text-right text-[#F5DFAD]">{roa}/s ({reloadSec.toFixed(2)}s)</span>
                  <span className="text-[#B6A489]">Range</span>
                  <span className="text-right">{Math.round(effRange)}u</span>
                  <span className="text-[#B6A489]">Anim</span>
                  <span className="text-right">{s.animState}</span>
                  <span className="text-[#B6A489]">Cooldown</span>
                  <span className="text-right">{s.cooldown.toFixed(2)}s</span>
                  <span className="text-[#B6A489]">Speed</span>
                  <span className="text-right">{Math.hypot(s.vx, s.vy).toFixed(1)}</span>
                  <span className="text-[#B6A489]">Jarak Musuh</span>
                  <span className="text-right">{Number.isFinite(nearestD) ? `${nearestD.toFixed(1)}u` : '—'}</span>
                  <span className="text-[#B6A489]">Stance</span>
                  <span className="text-right">{sq?.stance ?? '—'}</span>
                  <span className="text-[#B6A489]">Regu Hidup</span>
                  <span className="text-right">{sqAlive}</span>
                  <span className="text-[#B6A489]">Pos</span>
                  <span className="text-right">{Math.round(s.wx)}, {Math.round(s.wy)}</span>
                </div>
              </div>
            );
          })()}

          {settingsOpen && (
            <GraphicsSettingsPanel
              lang={lang}
              resScale={resScale}
              onResScale={setResScale}
              bilinearFilter={bilinearFilter}
              onBilinearFilter={setBilinearFilter}
              voxelTerrain={voxelTerrain}
              onVoxelTerrain={setVoxelTerrain}
              terrainDetail={terrainDetail}
              onTerrainDetail={setTerrainDetail}
              grassShader={grassShader}
              onGrassShader={setGrassShader}
              brightness={brightness}
              onBrightness={setBrightness}
              acesToneMap={acesToneMap}
              onAcesToneMap={setAcesToneMap}
              zEffects={zEffects}
              onZEffects={(updater) => setZEffects((prev) => updater(prev))}
              perfStats={perfStats}
              onClose={() => setSettingsOpen(false)}
            />
          )}

          {/* Loading / error overlay */}
          {!ready && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#18130E]/85 p-4">
              {loadPhase === 'error' ? (
                <div className="imperial-panel rounded-sm p-5 max-w-sm w-full text-center space-y-3">
                  <div className="font-display text-sm font-bold text-[#F5C56B]">
                    {T('Gagal memuat tema', 'Failed to load theme')}
                  </div>
                  <div className="text-xs text-[#C7B497] break-words">{loadingError}</div>
                  <div className="flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={onBack}
                      className="imperial-btn px-3 py-1.5 text-xs rounded-sm"
                    >
                      {T('Kembali', 'Back')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setReloadNonce((n) => n + 1)}
                      className="imperial-btn-primary px-4 py-1.5 text-xs rounded-sm font-bold"
                    >
                      {T('Coba Lagi', 'Retry')}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="imperial-panel rounded-sm px-5 py-4 max-w-sm w-full text-center space-y-2">
                  <div className="font-display text-sm font-bold text-[#F5DFAD]">
                    {loadPhase === 'fetching'
                      ? T('Memuat tema...', 'Loading theme...')
                      : T('Memuat atlas voxel...', 'Loading voxel atlas...')}
                  </div>
                  {loadPhase === 'atlas' && (
                    <>
                      <div className="h-1.5 w-full rounded-full bg-black/40 overflow-hidden">
                        <div
                          className="h-full bg-[#E6BA64] transition-[width] duration-150"
                          style={{ width: `${Math.max(4, Math.round(atlasProgress * 100))}%` }}
                        />
                      </div>
                      <div className="text-[11px] text-[#B6A489] flex items-center justify-between gap-2">
                        <span className="truncate">{atlasLabel || themeName}</span>
                        <span className="font-mono-num tabular-nums">
                          {Math.round(atlasProgress * 100)}%
                        </span>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Status pill */}
          <div className="absolute top-3 left-3 z-10 flex flex-col gap-1.5 items-start pointer-events-none max-w-[calc(100%-4.5rem)]">
            <div className="imperial-panel rounded-sm px-2.5 py-1 text-[11px] flex items-center gap-2 flex-wrap">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  statusTone === 'stopped'
                    ? 'bg-[#9E8B70]'
                    : statusTone === 'decided'
                      ? 'bg-[#E6BA64]'
                      : statusTone === 'live'
                        ? paused
                          ? 'bg-[#F5C56B]'
                          : 'bg-[#E86A5B] animate-pulse'
                        : 'bg-[#7EE092]'
                }`}
              />
              <span className="font-display font-bold text-[#F5DFAD]">{statusLabel}</span>
              {battleStarted && !battleDecided && !battleStopped && (
                <span className="font-mono-num tabular-nums text-[#E6BA64] flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {formatDuration(durationSec)}
                </span>
              )}
              {battleStarted && paused && (
                <span className="text-[#F5C56B] font-bold">· {T('JEDA', 'PAUSED')}</span>
              )}
            </div>
            {atlasWarning && (
              <div className="pointer-events-auto flex items-center gap-2 px-2.5 py-1 rounded-sm border border-[#966824] bg-[#26190B]/95 text-[10px] text-[#F5D08A] shadow">
                <span>{atlasWarning}</span>
                <button
                  type="button"
                  onClick={() => setAtlasWarning('')}
                  className="text-[#E6BA64] hover:text-white font-bold px-1"
                >
                  ✕
                </button>
              </div>
            )}
            {ready && (
              <div className="imperial-panel/80 rounded-sm px-2 py-0.5 text-[10px] bg-black/35 text-[#C7B497] flex items-center gap-2">
                <span>
                  <span style={{ color: LEFT_LABEL_COLOR }}>{T('Kiri', 'Left')}</span>{' '}
                  <span className="font-mono-num tabular-nums text-[#EDE0C8]">{leftAlive}</span>
                </span>
                <span className="text-[#7a6a58]">vs</span>
                <span>
                  <span style={{ color: RIGHT_LABEL_COLOR }}>{T('Kanan', 'Right')}</span>{' '}
                  <span className="font-mono-num tabular-nums text-[#EDE0C8]">{rightAlive}</span>
                </span>
                {!battleStarted && gatheringCount > 0 && (
                  <span className="text-[#E6BA64]">· {gatheringCount} {T('berkumpul', 'gathering')}</span>
                )}
              </div>
            )}
          </div>

          {/* Zoom / fit controls */}
          <div className="absolute top-3 right-3 z-10 flex flex-col items-center gap-1">
            <button
              type="button"
              onClick={() => zoomByButton(1.25)}
              className="imperial-panel w-8 h-8 rounded-sm flex items-center justify-center text-[#EDE0C8] hover:text-[#F5DFAD] hover:brightness-110"
              title={T('Perbesar', 'Zoom in')}
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => zoomByButton(1 / 1.25)}
              className="imperial-panel w-8 h-8 rounded-sm flex items-center justify-center text-[#EDE0C8] hover:text-[#F5DFAD] hover:brightness-110"
              title={T('Perkecil', 'Zoom out')}
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => fitView(false)}
              className="imperial-panel w-8 h-8 rounded-sm flex items-center justify-center text-[#EDE0C8] hover:text-[#F5DFAD] hover:brightness-110"
              title={T('Paskan seluruh medan', 'Fit battlefield')}
            >
              <Maximize className="w-4 h-4" />
            </button>
            <span className="imperial-panel rounded-sm px-1 py-0.5 text-[9px] font-mono-num tabular-nums text-[#B6A489]">
              {zoomPct}%
            </span>
          </div>

          {/* Bottom hints / feedback */}
          <div className="absolute bottom-2.5 left-3 z-10 text-[10px] text-[#6b6f78] bg-white/65 backdrop-blur-sm rounded-sm px-2 py-0.5 pointer-events-none">
            {T('Seret: geser kamera · Scroll / cubit: zoom', 'Drag: pan · Wheel / pinch: zoom')}
          </div>
          {notice && (
            <div className="absolute bottom-10 left-1/2 -translate-x-1/2 z-30 imperial-panel rounded-sm px-3 py-1.5 text-[11px] text-[#F5D08A] border-[#966824] shadow-lg max-w-[90%] text-center">
              {notice}
            </div>
          )}
        </div>

        {sidePanel('defender')}
      </div>

      {/* Combined battle report (top) + Tuning & FX panel (bottom) overlay */}
      {(reportOpen || tuningOpen) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-2 sm:p-3"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setReportOpen(false);
              setTuningOpen(false);
            }
          }}
        >
          <div
            className={`imperial-panel w-full max-w-[1180px] flex flex-col rounded-sm shadow-2xl border border-[#8C6A3F] overflow-hidden ${
              tuningOpen ? 'h-[calc(100dvh-16px)] max-h-[920px]' : 'max-h-[86dvh]'
            }`}
          >
            {report && reportOpen && (
              <div className="shrink-0 max-h-[44%] overflow-y-auto p-3 space-y-2.5 border-b border-[#594126] bg-[#17110b]">
                <div className="flex items-start justify-between gap-3 border-b border-[#47331F] pb-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 rounded-sm imperial-inset flex items-center justify-center shrink-0">
                      <Trophy className="w-4 h-4 text-[#E6BA64]" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="font-display text-base font-bold text-[#F5DFAD] truncate leading-tight">
                        {winnerLabel}
                      </h2>
                      <div className="text-[10.5px] text-[#B6A489] truncate">
                        {themeName} · {T('Laporan Balance Lab', 'Balance Lab Report')}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setReportOpen(false);
                      setTuningOpen(false);
                      soundFX.playClick();
                    }}
                    className="imperial-btn w-7 h-7 rounded-sm flex items-center justify-center shrink-0"
                    title={T('Tutup laporan', 'Close report')}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                  <div className="imperial-inset rounded-sm px-2.5 py-1.5">
                    <div className="text-[9px] uppercase tracking-wide text-[#9E8B70]">
                      {T('Durasi', 'Duration')}
                    </div>
                    <div className="text-[13px] font-bold font-mono-num tabular-nums text-[#F5DFAD]">
                      {formatDuration(report.durationSec)}
                    </div>
                  </div>
                  <div className="imperial-inset rounded-sm px-2.5 py-1.5">
                    <div className="text-[9px] uppercase tracking-wide text-[#9E8B70]">
                      {T('Darah Pertama', 'First Blood')}
                    </div>
                    <div className="text-[13px] font-bold font-mono-num tabular-nums text-[#F5DFAD]">
                      {report.firstBloodSec != null ? `${report.firstBloodSec.toFixed(1)}s` : '—'}
                    </div>
                  </div>
                  <div className="imperial-inset rounded-sm px-2.5 py-1.5">
                    <div className="text-[9px] uppercase tracking-wide text-[#9E8B70]">
                      {T('Kiri (Hidup/Turun)', 'Left (Alive/Spawn)')}
                    </div>
                    <div className="text-[13px] font-bold font-mono-num tabular-nums" style={{ color: LEFT_LABEL_COLOR }}>
                      {report.attackerAlive}/{report.attackerSpawned}
                      <span className="text-[10px] text-[#B6A489] font-normal ml-1">
                        · {T('Hilang', 'Loss')} {report.attackerLosses}
                      </span>
                    </div>
                  </div>
                  <div className="imperial-inset rounded-sm px-2.5 py-1.5">
                    <div className="text-[9px] uppercase tracking-wide text-[#9E8B70]">
                      {T('Kanan (Hidup/Turun)', 'Right (Alive/Spawn)')}
                    </div>
                    <div className="text-[13px] font-bold font-mono-num tabular-nums" style={{ color: RIGHT_LABEL_COLOR }}>
                      {report.defenderAlive}/{report.defenderSpawned}
                      <span className="text-[10px] text-[#B6A489] font-normal ml-1">
                        · {T('Hilang', 'Loss')} {report.defenderLosses}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5">
                  {renderReportTable('attacker', report.units)}
                  {renderReportTable('defender', report.units)}
                </div>

                <div className="flex items-center justify-end gap-2 pt-1 border-t border-[#47331F] flex-wrap">
                  {!tuningOpen && (
                    <button
                      type="button"
                      onClick={() => {
                        setTuningFocusUnit(undefined);
                        setTuningOpen(true);
                        soundFX.playClick();
                      }}
                      className="imperial-btn px-3 py-1.5 text-[11px] rounded-sm flex items-center gap-1.5 text-[#E6BA64]"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>{T('Buka Tuning & FX', 'Open Tuning & FX')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleReset}
                    className="imperial-btn px-3 py-1.5 text-[11px] rounded-sm flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{T('Reset & Pasukan Baru', 'Reset & New Army')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={replayFromSnapshot}
                    disabled={!startSnapshotRef.current}
                    className="imperial-btn-primary px-3.5 py-1.5 text-[11px] rounded-sm font-bold flex items-center gap-1.5 disabled:opacity-40"
                    title={T(
                      'Ulangi perang yang barusan terjadi dengan setup sama & tuning terbaru',
                      'Replay the last battle with the same setup & latest tuning',
                    )}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{T('Restart Perang (Setup Sama)', 'Restart Battle (Same Setup)')}</span>
                  </button>
                </div>
              </div>
            )}

            {tuningOpen && (
              <BalanceTuningModal
                themeId={labThemeId}
                themeName={themeName}
                battleTheme={labBattleTheme}
                lang={lang}
                catalog={catalog}
                initialUnitStats={themeUnitStats}
                initialTextConfig={themeTextConfig}
                initialProjectiles={themeProjectiles}
                initialImpactFx={themeImpactFx}
                initialUnitType={tuningFocusUnit}
                atlas={atlasRef.current}
                side="attacker"
                embedded
                onDraftChange={(draft) => {
                  tuningDraftRef.current = draft;
                }}
                onApplyLive={applyTuningDraft}
                onSaveToTheme={saveTuningDraft}
                onClose={() => setTuningOpen(false)}
              />
            )}
          </div>
        </div>
      )}

    </div>
  );
};
