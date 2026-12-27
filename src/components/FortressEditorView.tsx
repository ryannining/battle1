import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Droplets,
  Eraser,
  Grid,
  Palette,
  Play,
  RotateCcw,
  RotateCw,
  Save,
  Shield,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { buildContinuousLandscape } from '../engine/landscapeGenerator';
import { generateSkirmishMap, randomSeedCode } from '../engine/skirmishGenerator';
import { buildPixelSpriteAtlas, type PixelSpriteAtlas } from '../engine/spriteAtlas';
import { TerrainPaletteEditor } from './TerrainPaletteEditor';
import {
  DEFAULT_ZBUFFER_EFFECTS,
  sampleHeightAt,
  screenIsoToWorld,
  WebGL25DRenderer,
  worldToIso25D,
  type SpriteDrawItem,
} from '../engine/webgl25d';
import { soundFX } from '../lib/audio';
import {
  BUILTIN_FORTRESS_TEMPLATES,
  deleteFortressTemplate,
  listFortressTemplates,
  normalizeTemplateName,
  saveFortressTemplate,
} from '../lib/fortressTemplates';
import {
  DEFAULT_TERRAIN_PALETTE,
  fetchServerVoxelTheme,
  normalizeThemeTerrainPalette,
  readLocalThemeBakeSettings,
  readLocalThemeTerrainPalette,
  readLocalThemeTextConfig,
  resolveThemeTerrainPalette,
  saveServerVoxelThemeBakeSettings,
  terrainPaletteEquals,
  writeLocalThemeTerrainPalette,
  type ThemeTerrainPalette,
  type ThemeTerrainPaletteKey,
  type VoxelThemeTextConfig,
} from '../lib/voxelThemes';
import type {
  FacingAngle,
  FortressMapData,
  FortressTemplate,
  FortressTemplateStructure,
  LanguageMode,
  StructureType,
} from '../types/game';
import { normalizeVoxelBakeSettings, type VoxelBakeSettings } from '../types/voxel';

interface FortressEditorViewProps {
  initialMap?: FortressMapData;
  lang: LanguageMode;
  voxelThemeId?: string;
  embedded?: boolean;
  onTestBattle: (map: FortressMapData) => void;
  onBack: () => void;
}

const STUDIO_WORLD = 1000;
const STUDIO_CENTER = 500;
const STUDIO_RADIUS = 112;
const STUDIO_HEIGHT_SIZE = 120;

type EditorTool =
  | { kind: 'structure'; value: StructureType; label: string; idLabel: string }
  | { kind: 'erase_struct'; label: string; idLabel: string };

const STRUCT_TOOLS: { value: StructureType; label: string; idLabel: string; color: string }[] = [
  { value: 'wall_h', label: 'Wall (Horizontal)', idLabel: 'Tembok Datar (H)', color: '#9CA3AF' },
  { value: 'wall_v', label: 'Wall (Vertical)', idLabel: 'Tembok Tegak (V)', color: '#9CA3AF' },
  { value: 'wall_corner', label: 'Wall Corner', idLabel: 'Sudut Tembok', color: '#CBD5E1' },
  { value: 'gatehouse', label: 'Main Gatehouse', idLabel: 'Gerbang Utama', color: '#F59E0B' },
  { value: 'watchtower', label: 'Defense Tower', idLabel: 'Menara Jaga', color: '#EF4444' },
  { value: 'bridge', label: 'Moat Bridge', idLabel: 'Jembatan Parit', color: '#D9C8A6' },
  { value: 'palisade', label: 'Barricade', idLabel: 'Barikade Depan', color: '#A16207' },
  { value: 'palace', label: 'Command HQ', idLabel: 'Markas Utama', color: '#EAB308' },
  { value: 'barracks', label: 'Barracks', idLabel: 'Barak Pasukan', color: '#3B82F6' },
  { value: 'forge', label: 'Armory Workshop', idLabel: 'Bengkel Senjata', color: '#F97316' },
  { value: 'granary', label: 'Goods Depot', idLabel: 'Gudang Logistik', color: '#10B981' },
  { value: 'rice_paddy', label: 'Resource Site', idLabel: 'Penghasil Goods', color: '#22C55E' },
  { value: 'market', label: 'Trade Post', idLabel: 'Pos Perdagangan', color: '#14B8A6' },
  { value: 'house', label: 'Quarters', idLabel: 'Permukiman', color: '#A855F7' },
  { value: 'camp', label: 'Forward Outpost', idLabel: 'Pos Terdepan', color: '#EC4899' },
];

const ANGLE_LABELS: Record<FacingAngle, string> = {
  0: '↘ SE (+Y)',
  1: '↙ +X Kanan (Depan)',
  2: '↗ NE (-Y)',
  3: '↖ NW (-X)',
};

function buildStudioMap(structures: FortressTemplateStructure[], hasMoat: boolean, radius: number): FortressMapData {
  const flatHeight = new Array(STUDIO_HEIGHT_SIZE * STUDIO_HEIGHT_SIZE).fill(8);
  const minX = STUDIO_CENTER - radius;
  const maxX = STUDIO_CENTER + radius;
  const minY = STUDIO_CENTER - radius;
  const maxY = STUDIO_CENTER + radius;
  const moatPad = radius + 34;

  const splines: FortressMapData['splines'] = hasMoat
    ? [
        {
          id: 'studio_moat',
          kind: 'moat',
          width: 17,
          points: [
            { x: STUDIO_CENTER - moatPad, y: STUDIO_CENTER - moatPad },
            { x: STUDIO_CENTER + moatPad, y: STUDIO_CENTER - moatPad },
            { x: STUDIO_CENTER + moatPad, y: STUDIO_CENTER + moatPad },
            { x: STUDIO_CENTER - moatPad, y: STUDIO_CENTER + moatPad },
            { x: STUDIO_CENTER - moatPad, y: STUDIO_CENTER - moatPad },
          ],
        },
      ]
    : [];

  return {
    id: 'template_studio_flat',
    title: 'Fortress Template Studio',
    description: 'Flat white studio',
    gridSize: 32,
    terrain: [],
    structures: [],
    worldSize: STUDIO_WORLD,
    heightSize: STUDIO_HEIGHT_SIZE,
    heightmap: flatHeight,
    noAutoNature: true,
    splines,
    townBounds: [{ minX, minY, maxX, maxY, centerX: STUDIO_CENTER, centerY: STUDIO_CENTER }],
    placedStructures: structures.map((st, idx) => ({
      id: st.id || `tpl_st_${idx}`,
      type: st.type,
      x: STUDIO_CENTER + st.lx,
      y: STUDIO_CENTER + st.ly,
      angle: st.angle,
      hp: 1000,
      maxHp: 1000,
      ownerSide: 'attacker',
    })),
    attackerSpawn: { x: STUDIO_CENTER + radius + 50, y: STUDIO_CENTER },
    defenderSpawn: { x: STUDIO_CENTER + radius + 120, y: STUDIO_CENTER },
  };
}

export const FortressEditorView: React.FC<FortressEditorViewProps> = ({
  lang,
  voxelThemeId,
  embedded = false,
  onTestBattle,
  onBack,
}) => {
  const [templates, setTemplates] = useState<FortressTemplate[]>(() => listFortressTemplates());
  const [selectedTplId, setSelectedTplId] = useState<string>(() => listFortressTemplates()[0].id);
  const initialTpl = useMemo(
    () => templates.find((t) => t.id === selectedTplId) ?? BUILTIN_FORTRESS_TEMPLATES[0],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [tplName, setTplName] = useState(initialTpl.name);
  const [hasMoat, setHasMoat] = useState<boolean>(initialTpl.hasMoat);
  const [structures, setStructures] = useState<FortressTemplateStructure[]>(() =>
    initialTpl.structures.map((s) => ({ ...s })),
  );
  const [tool, setTool] = useState<EditorTool>({
    kind: 'structure',
    value: STRUCT_TOOLS[3].value,
    label: STRUCT_TOOLS[3].label,
    idLabel: STRUCT_TOOLS[3].idLabel,
  });
  const [placeAngle, setPlaceAngle] = useState<FacingAngle>(1);
  const [showTopDown, setShowTopDown] = useState<boolean>(true);
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [pendingOverwrite, setPendingOverwrite] = useState<{
    template: FortressTemplate;
    isBuiltinTarget: boolean;
  } | null>(null);
  const [themeLabel, setThemeLabel] = useState<string>(voxelThemeId ?? 'kerajaan_nobunaga');
  const [themeTextConfig, setThemeTextConfig] = useState<VoxelThemeTextConfig>(
    () => readLocalThemeTextConfig(voxelThemeId ?? 'kerajaan_nobunaga') ?? {},
  );
  const themePaletteId = voxelThemeId ?? 'kerajaan_nobunaga';
  const buildInitialTerrainPalette = (): Required<ThemeTerrainPalette> => {
    const base = normalizeThemeTerrainPalette(
      resolveThemeTerrainPalette({ id: themePaletteId, name: themePaletteId }),
    );
    const local = readLocalThemeTerrainPalette(themePaletteId);
    return local ? normalizeThemeTerrainPalette({ ...base, ...local }) : base;
  };
  const [themeTerrainPalette, setThemeTerrainPalette] = useState<Required<ThemeTerrainPalette>>(buildInitialTerrainPalette);
  const [savedTerrainPalette, setSavedTerrainPalette] = useState<Required<ThemeTerrainPalette>>(buildInitialTerrainPalette);
  const [paletteSaving, setPaletteSaving] = useState(false);
  const themeTerrainPaletteRef = useRef<ThemeTerrainPalette>(themeTerrainPalette);
  themeTerrainPaletteRef.current = themeTerrainPalette;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const topDownRef = useRef<HTMLCanvasElement | null>(null);
  const atlasRef = useRef<PixelSpriteAtlas | null>(null);
  const rendererRef = useRef<WebGL25DRenderer | null>(null);
  const landscapeRef = useRef(buildContinuousLandscape(buildStudioMap(structures, hasMoat, STUDIO_RADIUS)));
  const camRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const zoomRef = useRef<number>(1.5);
  const [zoomPct, setZoomPct] = useState<number>(150);
  const atlasReadyRef = useRef<boolean>(false);
  const [atlasReady, setAtlasReady] = useState<boolean>(false);
  const [atlasProgress, setAtlasProgress] = useState<number>(0);
  const panningRef = useRef<{ active: boolean; sx: number; sy: number; cx: number; cy: number }>({
    active: false,
    sx: 0,
    sy: 0,
    cx: 0,
    cy: 0,
  });
  const hoverLocalRef = useRef<{ lx: number; ly: number } | null>(null);
  const themeBakeSettingsRef = useRef<VoxelBakeSettings>(
    normalizeVoxelBakeSettings(readLocalThemeBakeSettings(voxelThemeId ?? 'kerajaan_nobunaga')),
  );

  const structuresRef = useRef(structures);
  structuresRef.current = structures;
  const hasMoatRef = useRef(hasMoat);
  hasMoatRef.current = hasMoat;
  const toolRef = useRef(tool);
  toolRef.current = tool;
  const placeAngleRef = useRef(placeAngle);
  placeAngleRef.current = placeAngle;

  const loadTemplate = (tpl: FortressTemplate) => {
    setSelectedTplId(tpl.id);
    setTplName(tpl.name);
    setHasMoat(tpl.hasMoat);
    setStructures(tpl.structures.map((s) => ({ ...s })));
    setStatusMsg('');
  };

  const applyZoom = (nextZoom: number, anchorClientX?: number, anchorClientY?: number) => {
    const oldZoom = zoomRef.current;
    const clamped = Math.max(0.8, Math.min(4.0, Math.round(nextZoom * 100) / 100));
    if (clamped === oldZoom) return;
    const rect = canvasRef.current?.getBoundingClientRect();
    const mx =
      anchorClientX != null && rect ? anchorClientX - rect.left : (rect?.width ?? window.innerWidth) * 0.5;
    const my =
      anchorClientY != null && rect ? anchorClientY - rect.top : (rect?.height ?? window.innerHeight) * 0.5;
    const anchorIx = camRef.current.x + mx / oldZoom;
    const anchorIy = camRef.current.y + my / oldZoom;
    zoomRef.current = clamped;
    camRef.current = { x: anchorIx - mx / clamped, y: anchorIy - my / clamped };
    setZoomPct(Math.round(clamped * 100));
  };

  const applyZoomRef = useRef(applyZoom);
  applyZoomRef.current = applyZoom;
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      applyZoomRef.current(zoomRef.current + (e.deltaY < 0 ? 0.25 : -0.25), e.clientX, e.clientY);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const recenterCamera = () => {
    const z = zoomRef.current;
    const rect = canvasRef.current?.getBoundingClientRect();
    const cw = rect?.width ?? window.innerWidth - 288;
    const ch = rect?.height ?? window.innerHeight - 60;
    const center = worldToIso25D(STUDIO_CENTER, STUDIO_CENTER, 8);
    camRef.current = { x: center.x - cw / (2 * z), y: center.y - ch / (2 * z) };
  };

  useEffect(() => {
    const z = 1.5;
    zoomRef.current = z;
    setZoomPct(150);
    const center = worldToIso25D(STUDIO_CENTER, STUDIO_CENTER, 8);
    camRef.current = { x: center.x - (window.innerWidth - 292) / (2 * z), y: center.y - (window.innerHeight - 60) / (2 * z) };
  }, []);

  useEffect(() => {
    const studioMap = buildStudioMap(structures, hasMoat, STUDIO_RADIUS);
    const nextLandscape = buildContinuousLandscape(studioMap);
    landscapeRef.current = nextLandscape;
    if (rendererRef.current) {
      rendererRef.current.uploadLandscape(nextLandscape);
    }
  }, [structures, hasMoat]);

  // Render crisp 2D Top-Down Blueprint mini overlay
  useEffect(() => {
    if (!showTopDown || !topDownRef.current) return;
    const ctx = topDownRef.current.getContext('2d');
    if (!ctx) return;
    const W = topDownRef.current.width;
    const H = topDownRef.current.height;
    const span = 440; // covers local [-220..+220]
    const toPx = (lx: number, ly: number) => ({
      x: ((lx + span * 0.5) / span) * W,
      y: ((ly + span * 0.5) / span) * H,
    });

    ctx.fillStyle = '#F7F8FA';
    ctx.fillRect(0, 0, W, H);

    // Subtle grid every 32u
    ctx.strokeStyle = '#E2E6ED';
    ctx.lineWidth = 1;
    for (let g = -192; g <= 192; g += 32) {
      const p = toPx(g, 0);
      ctx.beginPath();
      ctx.moveTo(p.x, 0);
      ctx.lineTo(p.x, H);
      ctx.stroke();
      const q = toPx(0, g);
      ctx.beginPath();
      ctx.moveTo(0, q.y);
      ctx.lineTo(W, q.y);
      ctx.stroke();
    }

    // Moat perimeter if active
    if (hasMoat) {
      const mPad = STUDIO_RADIUS + 34;
      const tl = toPx(-mPad, -mPad);
      const br = toPx(mPad, mPad);
      ctx.strokeStyle = 'rgba(46, 148, 186, 0.72)';
      ctx.lineWidth = 7;
      ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
    }

    // Fortress perimeter square
    const fl = toPx(-STUDIO_RADIUS, -STUDIO_RADIUS);
    const fr = toPx(STUDIO_RADIUS, STUDIO_RADIUS);
    ctx.strokeStyle = '#3B6CB8';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(fl.x, fl.y, fr.x - fl.x, fr.y - fl.y);

    // Front (Right / +X) indicator arrow
    const arrowStart = toPx(STUDIO_RADIUS + 18, 0);
    const arrowEnd = toPx(STUDIO_RADIUS + 64, 0);
    ctx.strokeStyle = '#D97706';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(arrowStart.x, arrowStart.y);
    ctx.lineTo(arrowEnd.x, arrowEnd.y);
    ctx.lineTo(arrowEnd.x - 6, arrowEnd.y - 5);
    ctx.moveTo(arrowEnd.x, arrowEnd.y);
    ctx.lineTo(arrowEnd.x - 6, arrowEnd.y + 5);
    ctx.stroke();
    ctx.fillStyle = '#B45309';
    ctx.font = 'bold 9px sans-serif';
    ctx.fillText('KANAN', arrowStart.x - 4, arrowStart.y - 8);

    // Draw structures in 2D top-down
    const colorMap = new Map(STRUCT_TOOLS.map((t) => [t.value, t.color]));
    for (const st of structures) {
      const p = toPx(st.lx, st.ly);
      ctx.fillStyle = colorMap.get(st.type) ?? '#64748B';
      let bw = 10;
      let bh = 10;
      if (st.type === 'wall_h') {
        bw = 16;
        bh = 5;
      } else if (st.type === 'wall_v') {
        bw = 5;
        bh = 16;
      } else if (st.type === 'gatehouse') {
        const horiz = st.angle === 0 || st.angle === 2;
        bw = horiz ? 26 : 9;
        bh = horiz ? 9 : 26;
      } else if (st.type === 'palace') {
        bw = 18;
        bh = 15;
      } else if (st.type === 'rice_paddy') {
        bw = 20;
        bh = 20;
      } else if (st.type === 'bridge') {
        bw = st.angle % 2 === 0 ? 18 : 8;
        bh = st.angle % 2 === 0 ? 8 : 18;
      }
      ctx.fillRect(p.x - bw * 0.5, p.y - bh * 0.5, bw, bh);
      ctx.strokeStyle = 'rgba(15,23,42,0.35)';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(p.x - bw * 0.5, p.y - bh * 0.5, bw, bh);
    }
  }, [structures, hasMoat, showTopDown]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'r' && document.activeElement?.tagName !== 'INPUT') {
        setPlaceAngle((a) => ((a + 1) % 4) as FacingAngle);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!atlasRef.current) atlasRef.current = buildPixelSpriteAtlas();
    const renderer = new WebGL25DRenderer(canvas, atlasRef.current, landscapeRef.current);
    rendererRef.current = renderer;
    const curAtlas = atlasRef.current;
    atlasReadyRef.current = false;
    setAtlasReady(false);
    setAtlasProgress(0);

    const activeThemeKey = voxelThemeId ?? 'kerajaan_nobunaga';
    themeBakeSettingsRef.current = normalizeVoxelBakeSettings(readLocalThemeBakeSettings(activeThemeKey));
    void fetchServerVoxelTheme(activeThemeKey)
      .then((data) => {
        if (!data) return;
        if (data.name) setThemeLabel(data.name);
        const localTc = readLocalThemeTextConfig(activeThemeKey);
        setThemeTextConfig({ ...(data.textConfig ?? {}), ...(localTc ?? {}) });
        themeBakeSettingsRef.current = normalizeVoxelBakeSettings(
          data.bakeSettings ?? data.textConfig?.bakeSettings ?? readLocalThemeBakeSettings(activeThemeKey),
        );
        const serverPalette = normalizeThemeTerrainPalette(
          resolveThemeTerrainPalette({ id: activeThemeKey, name: data.name ?? activeThemeKey, terrainPalette: data.terrainPalette }),
        );
        const localPalette = readLocalThemeTerrainPalette(activeThemeKey);
        const nextPalette = localPalette
          ? normalizeThemeTerrainPalette({ ...serverPalette, ...localPalette })
          : serverPalette;
        themeTerrainPaletteRef.current = nextPalette;
        setThemeTerrainPalette(nextPalette);
        setSavedTerrainPalette(serverPalette);
      })
      .catch(() => {});

    curAtlas.loadNanoBananaSheets(
      () => {
        renderer.refreshAtlas(curAtlas);
        atlasReadyRef.current = true;
        setAtlasReady(true);
      },
      voxelThemeId,
      (p) => setAtlasProgress(p),
      undefined,
      { allowBake: true },
    );

    let animId = 0;
    const render = (now: number) => {
      if (!atlasReadyRef.current) {
        animId = requestAnimationFrame(render);
        return;
      }
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
      const h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
      if (canvas.clientWidth === 0 || canvas.clientHeight === 0) {
        animId = requestAnimationFrame(render);
        return;
      }
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const zoom = zoomRef.current * dpr;
      const atlas = atlasRef.current!;
      const landscape = landscapeRef.current;
      const sprites: SpriteDrawItem[] = [];
      const shadows: SpriteDrawItem[] = [];
      const useSepShadows = atlas.hasSeparatedShadows();
      const rects: { x: number; y: number; w: number; h: number; r: number; g: number; b: number; a: number }[] = [];
      const lines: { x0: number; y0: number; x1: number; y1: number; r: number; g: number; b: number; a: number }[] = [];

      // Draw template structures
      for (const st of structuresRef.current) {
        const wx = STUDIO_CENTER + st.lx;
        const wy = STUDIO_CENTER + st.ly;
        const rawElev = sampleHeightAt(landscape, wx, wy);
        const elev = st.type === 'bridge' ? rawElev + 2.2 : rawElev;
        const iso = worldToIso25D(wx, wy, elev);
        const r = atlas.getStructureSprite(st.type, st.angle, false);
        sprites.push({
          sortY: st.type === 'bridge' ? iso.y - 45 : st.type === 'rice_paddy' ? iso.y - 42 : iso.y,
          x: iso.x - r.w * r.anchorX,
          y: iso.y - r.h * r.anchorY,
          w: r.w,
          h: r.h,
          u0: r.u0,
          v0: r.v0,
          u1: r.u1,
          v1: r.v1,
          tintR: 1,
          tintG: 1,
          tintB: 1,
          tintA: 1,
          emissive: 0,
        });
        if (useSepShadows && st.type !== 'bridge' && st.type !== 'rice_paddy') {
          const sr = atlas.getGroundShadowSprite(`struct_${st.type}_${st.angle}`);
          if (sr) {
            shadows.push({
              sortY: iso.y,
              x: iso.x - sr.w * sr.anchorX,
              y: iso.y - sr.h * sr.anchorY,
              w: sr.w,
              h: sr.h,
              u0: sr.u0,
              v0: sr.v0,
              u1: sr.u1,
              v1: sr.v1,
              tintR: 1,
              tintG: 1,
              tintB: 1,
              tintA: 1,
              emissive: 0,
            });
          }
        }
      }

      // Draw crisp East/Right (+X) front facing guide arrow on flat white studio
      const pA = worldToIso25D(STUDIO_CENTER + STUDIO_RADIUS + 52, STUDIO_CENTER, 8.5);
      const pB = worldToIso25D(STUDIO_CENTER + STUDIO_RADIUS + 108, STUDIO_CENTER, 8.5);
      const pL = worldToIso25D(STUDIO_CENTER + STUDIO_RADIUS + 88, STUDIO_CENTER - 16, 8.5);
      const pR = worldToIso25D(STUDIO_CENTER + STUDIO_RADIUS + 88, STUDIO_CENTER + 16, 8.5);
      const sxA = (pA.x - camRef.current.x) * zoom;
      const syA = (pA.y - camRef.current.y) * zoom;
      const sxB = (pB.x - camRef.current.x) * zoom;
      const syB = (pB.y - camRef.current.y) * zoom;
      lines.push({ x0: sxA, y0: syA, x1: sxB, y1: syB, r: 0.85, g: 0.42, b: 0.05, a: 0.92 });
      lines.push({
        x0: sxB,
        y0: syB,
        x1: (pL.x - camRef.current.x) * zoom,
        y1: (pL.y - camRef.current.y) * zoom,
        r: 0.85,
        g: 0.42,
        b: 0.05,
        a: 0.92,
      });
      lines.push({
        x0: sxB,
        y0: syB,
        x1: (pR.x - camRef.current.x) * zoom,
        y1: (pR.y - camRef.current.y) * zoom,
        r: 0.85,
        g: 0.42,
        b: 0.05,
        a: 0.92,
      });

      // Hover preview in studio
      if (hoverLocalRef.current) {
        const { lx, ly } = hoverLocalRef.current;
        const wx = STUDIO_CENTER + lx;
        const wy = STUDIO_CENTER + ly;
        const curTool = toolRef.current;
        const elev = curTool.kind === 'structure' && curTool.value === 'bridge' ? 8 + 2.2 : 8;
        const iso = worldToIso25D(wx, wy, elev);
        if (curTool.kind === 'structure') {
          const r = atlas.getStructureSprite(curTool.value, placeAngleRef.current, false);
          sprites.push({
            sortY: iso.y + 100,
            x: iso.x - r.w * r.anchorX,
            y: iso.y - r.h * r.anchorY,
            w: r.w,
            h: r.h,
            u0: r.u0,
            v0: r.v0,
            u1: r.u1,
            v1: r.v1,
            tintR: 0.85,
            tintG: 0.72,
            tintB: 0.35,
            tintA: 0.78,
            emissive: 0.15,
          });
        } else {
          rects.push({
            x: (iso.x - camRef.current.x) * zoom - 12 * zoom,
            y: (iso.y - camRef.current.y) * zoom - 6 * zoom,
            w: 24 * zoom,
            h: 12 * zoom,
            r: 0.88,
            g: 0.25,
            b: 0.22,
            a: 0.55,
          });
        }
      }

      renderer.renderFrame({
        viewportW: w,
        viewportH: h,
        camX: camRef.current.x,
        camY: camRef.current.y,
        zoom,
        timeSec: now * 0.001,
        weather: 'clear',
        timeOfDay: 'noon',
        whiteStudio: true,
        terrainDetail: false,
        grassShader: false,
        voxelTerrain: false,
        terrainPalette: themeTerrainPaletteRef.current,
        bakeSettings: themeBakeSettingsRef.current,
        zEffects: { ...DEFAULT_ZBUFFER_EFFECTS, depthOfField: false, ssr: false },
        torchesWorld: [],
        shadows,
        sprites,
        rects,
        lines,
      });
      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(animId);
      renderer.dispose();
      rendererRef.current = null;
    };
  }, [voxelThemeId]);

  const placeOrEraseAtLocal = (rawLx: number, rawLy: number) => {
    const snap = (v: number) => Math.max(-210, Math.min(210, Math.round(v / 4) * 4));
    const lx = snap(rawLx);
    const ly = snap(rawLy);
    const curTool = toolRef.current;

    if (curTool.kind === 'erase_struct') {
      setStructures((prev) => {
        let bestIdx = -1;
        let bestD2 = 38 * 38;
        prev.forEach((st, idx) => {
          const d2 = (st.lx - lx) ** 2 + (st.ly - ly) ** 2;
          if (d2 < bestD2) {
            bestD2 = d2;
            bestIdx = idx;
          }
        });
        if (bestIdx === -1) return prev;
        soundFX.playClick();
        return prev.filter((_, idx) => idx !== bestIdx);
      });
    } else if (curTool.kind === 'structure') {
      const id = `tpl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      setStructures((prev) => [
        ...prev,
        { id, type: curTool.value, lx, ly, angle: placeAngleRef.current },
      ]);
      soundFX.playClick();
    }
  };

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    if (e.button === 2 || e.button === 1 || e.shiftKey) {
      panningRef.current = { active: true, sx, sy, cx: camRef.current.x, cy: camRef.current.y };
      return;
    }

    const ix = camRef.current.x + sx / zoomRef.current;
    const iy = camRef.current.y + sy / zoomRef.current;
    const wPt = screenIsoToWorld(landscapeRef.current, ix, iy);
    placeOrEraseAtLocal(wPt.wx - STUDIO_CENTER, wPt.wy - STUDIO_CENTER);
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    if (panningRef.current.active) {
      const z = zoomRef.current;
      camRef.current = {
        x: panningRef.current.cx - (sx - panningRef.current.sx) / z,
        y: panningRef.current.cy - (sy - panningRef.current.sy) / z,
      };
      return;
    }

    const ix = camRef.current.x + sx / zoomRef.current;
    const iy = camRef.current.y + sy / zoomRef.current;
    const wPt = screenIsoToWorld(landscapeRef.current, ix, iy);
    hoverLocalRef.current = {
      lx: Math.max(-210, Math.min(210, Math.round((wPt.wx - STUDIO_CENTER) / 4) * 4)),
      ly: Math.max(-210, Math.min(210, Math.round((wPt.wy - STUDIO_CENTER) / 4) * 4)),
    };
  };

  const handleCanvasMouseUp = () => {
    panningRef.current.active = false;
  };

  const commitSaveTemplate = (saved: FortressTemplate, overwritten: boolean) => {
    const nextList = saveFortressTemplate(saved);
    setTemplates(nextList);
    const stored =
      nextList.find((t) => normalizeTemplateName(t.name) === normalizeTemplateName(saved.name)) ??
      saved;
    setSelectedTplId(stored.id);
    setTplName(stored.name);
    setPendingOverwrite(null);
    setStatusMsg(
      overwritten
        ? lang === 'en'
          ? `Overwrote template "${stored.name}"!`
          : `Template "${stored.name}" ditimpa!`
        : lang === 'en'
          ? `Saved template "${stored.name}"!`
          : `Template "${stored.name}" tersimpan!`,
    );
    soundFX.playHorn();
  };

  const updateTerrainPaletteColor = (key: ThemeTerrainPaletteKey, hex: string) => {
    setThemeTerrainPalette((prev) => {
      const next = normalizeThemeTerrainPalette({ ...prev, [key]: hex });
      writeLocalThemeTerrainPalette(themePaletteId, next);
      return next;
    });
  };

  const resetTerrainPalette = () => {
    const next = normalizeThemeTerrainPalette(DEFAULT_TERRAIN_PALETTE);
    writeLocalThemeTerrainPalette(themePaletteId, next);
    setThemeTerrainPalette(next);
  };

  const paletteDirty = !terrainPaletteEquals(themeTerrainPalette, savedTerrainPalette);

  const saveTerrainPaletteToTheme = async () => {
    setPaletteSaving(true);
    try {
      const normalized = normalizeThemeTerrainPalette(themeTerrainPalette);
      const bake = normalizeVoxelBakeSettings(themeBakeSettingsRef.current);
      const saved = await saveServerVoxelThemeBakeSettings(themePaletteId, bake, {
        terrainPalette: normalized,
      });
      writeLocalThemeTerrainPalette(themePaletteId, normalized);
      setThemeTerrainPalette(normalized);
      setSavedTerrainPalette(normalized);
      setStatusMsg(
        saved.usedTextFallback
          ? lang === 'en'
            ? 'Palette saved locally (theme server route unavailable).'
            : 'Palet tersimpan lokal (rute server tema tidak tersedia).'
          : lang === 'en'
            ? `Palette saved to theme "${themeLabel}"!`
            : `Palet tersimpan ke tema "${themeLabel}"!`,
      );
      soundFX.playHorn();
    } catch (err) {
      setStatusMsg(
        `${lang === 'en' ? 'Failed to save palette' : 'Gagal menyimpan palet'}: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      setPaletteSaving(false);
    }
  };

  const handleSaveTemplate = () => {
    const cleanName = tplName.trim() || 'Template Benteng Kustom';
    const normName = normalizeTemplateName(cleanName);
    const existingByName = templates.find((t) => normalizeTemplateName(t.name) === normName);
    const builtinTarget = BUILTIN_FORTRESS_TEMPLATES.find(
      (b) => normalizeTemplateName(b.name) === normName,
    );

    const id = existingByName
      ? builtinTarget?.id ?? existingByName.id
      : `tpl_${Date.now().toString(36)}`;

    const draft: FortressTemplate = {
      id,
      name: cleanName,
      radius: STUDIO_RADIUS,
      hasMoat,
      structures: structures.map((s) => ({ ...s })),
      updatedAt: Date.now(),
    };

    if (existingByName || builtinTarget) {
      setPendingOverwrite({
        template: draft,
        isBuiltinTarget: Boolean(builtinTarget),
      });
      return;
    }

    commitSaveTemplate(draft, false);
  };

  const handleDeleteTemplate = () => {
    const cur = templates.find((t) => t.id === selectedTplId);
    if (!cur || cur.builtin === true) return;
    const next = deleteFortressTemplate(selectedTplId);
    setTemplates(next);
    loadTemplate(next[0]);
    setStatusMsg(lang === 'en' ? 'Deleted template.' : 'Template dihapus.');
  };

  const handleBuildCleanPerimeter = () => {
    const classic = BUILTIN_FORTRESS_TEMPLATES[0].structures.filter(
      (s) => s.type.startsWith('wall_') || s.type === 'watchtower' || s.type === 'gatehouse',
    );
    setStructures((prev) => [
      ...prev.filter((s) => !s.type.startsWith('wall_') && s.type !== 'watchtower' && s.type !== 'gatehouse'),
      ...classic.map((c, idx) => ({ ...c, id: `ring_${Date.now()}_${idx}` })),
    ]);
    soundFX.playClick();
  };

  const buildDraftTemplate = (): FortressTemplate => ({
    id: selectedTplId || 'preview_tpl',
    name: tplName.trim() || 'Custom Template',
    radius: STUDIO_RADIUS,
    hasMoat,
    structures,
    updatedAt: Date.now(),
  });

  const handleTestOnProceduralMap = () => {
    const draft = buildDraftTemplate();
    const map = generateSkirmishMap(randomSeedCode(), 'river_valley', 'three_kingdoms', {
      templatesById: { [draft.id]: draft },
      battleSlots: [
        { side: 'attacker', teamId: 0, factionId: 'attacker', name: 'Benteng Anda', tag: 'P1', color: '#B83A2A', actorName: 'Komandan', templateId: draft.id, isPlayer: true },
        { side: 'defender', teamId: 1, factionId: 'defender', name: 'Benteng Musuh', tag: 'AI', color: '#2B4C7E', actorName: 'Komandan AI', templateId: draft.id, isPlayer: false },
      ],
    });
    soundFX.playHorn();
    onTestBattle(map);
  };

  const selectedTemplateObj = templates.find((t) => t.id === selectedTplId);
  const isBuiltinSelected = selectedTemplateObj?.builtin === true;

  return (
    <div className="relative w-full h-full flex flex-col overflow-hidden bg-[#1B1510] select-none">
      {/* Top Toolbar */}
      <header className="z-20 flex items-center justify-between gap-2 px-3 py-2 imperial-panel border-x-0 border-t-0 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          {!embedded && (
            <button onClick={onBack} className="imperial-btn px-2.5 py-1 text-xs rounded-sm">
              {lang === 'en' ? 'Back' : 'Kembali'}
            </button>
          )}
          <select
            value={selectedTplId}
            onChange={(e) => {
              const found = templates.find((t) => t.id === e.target.value);
              if (found) loadTemplate(found);
            }}
            className="imperial-inset px-2 py-1 text-xs rounded-sm text-[#F5DFAD]"
          >
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}{t.hasMoat ? ' [Parit]' : ' [Tanpa Parit]'}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={tplName}
            maxLength={50}
            onChange={(e) => setTplName(e.target.value)}
            className="imperial-inset px-2.5 py-1 text-xs font-display text-[#F5DFAD] rounded-sm w-44"
            placeholder="Nama Template..."
          />
          {!embedded && (
            <span className="text-[10px] px-2 py-0.5 rounded-sm bg-[#271C12] border border-[#6E512E] text-[#E6BA64]">
              {lang === 'en' ? 'Theme' : 'Tema'}: {themeLabel}
            </span>
          )}
          {statusMsg && <span className="text-xs text-[#6CC47E]">{statusMsg}</span>}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => {
              setHasMoat((m) => !m);
              soundFX.playClick();
            }}
            className={`px-2.5 py-1 text-xs rounded-sm flex items-center gap-1 border ${
              hasMoat
                ? 'bg-[#173A4A] border-[#38BDF8] text-[#BAE6FD] font-bold'
                : 'imperial-btn text-[#B6A489]'
            }`}
            title={lang === 'en' ? 'Toggle perimeter fortress moat' : 'Nyalakan/Matikan sungai parit di sekeliling benteng'}
          >
            <Droplets className="w-3.5 h-3.5" />
            <span>{lang === 'en' ? 'Moat River' : 'Parit Sungai'}: {hasMoat ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowTopDown((v) => !v)}
            className={`px-2 py-1 text-xs rounded-sm flex items-center gap-1 ${showTopDown ? 'imperial-btn-primary' : 'imperial-btn'}`}
            title="Toggle 2D Top-Down Blueprint"
          >
            <Grid className="w-3.5 h-3.5" />
            <span>2D</span>
          </button>

          <div className="flex items-center gap-0.5 imperial-inset rounded-sm px-1 py-0.5">
            <button onClick={() => applyZoom(zoomRef.current - 0.35)} className="p-1 text-[#D4A13E] hover:text-[#F5DFAD]">
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button onClick={recenterCamera} className="px-1.5 text-[11px] font-mono-num text-[#F5DFAD]" title="Center camera">
              {zoomPct}%
            </button>
            <button onClick={() => applyZoom(zoomRef.current + 0.35)} className="p-1 text-[#D4A13E] hover:text-[#F5DFAD]">
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            onClick={() => setPlaceAngle((a) => ((a + 1) % 4) as FacingAngle)}
            className="imperial-btn px-2 py-1 text-xs rounded-sm flex items-center gap-1"
            title="Rotate building angle (R)"
          >
            <RotateCw className="w-3.5 h-3.5 text-[#D4A13E]" />
            <span>{ANGLE_LABELS[placeAngle]} (R)</span>
          </button>

          <button
            onClick={handleSaveTemplate}
            className="imperial-btn px-2.5 py-1 text-xs rounded-sm flex items-center gap-1"
          >
            <Save className="w-3.5 h-3.5 text-[#D4A13E]" />
            <span>{lang === 'en' ? 'Save Template' : 'Simpan Template'}</span>
          </button>

          {!isBuiltinSelected && (
            <button
              onClick={handleDeleteTemplate}
              className="imperial-btn px-2 py-1 text-xs rounded-sm text-[#F08A7A]"
              title={lang === 'en' ? 'Delete custom template' : 'Hapus template kustom'}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            onClick={handleTestOnProceduralMap}
            className="imperial-btn-primary px-3 py-1 text-xs rounded-sm flex items-center gap-1.5 font-bold"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{lang === 'en' ? 'Test on Random Map' : 'Uji di Peta Acak'}</span>
          </button>
        </div>
      </header>

      <div className="relative flex-1 flex overflow-hidden">
        {/* Left Palette */}
        <aside className="z-10 w-72 imperial-panel border-y-0 border-l-0 p-2.5 overflow-y-auto space-y-3">
          <div className="bg-[#261B11] border border-[#8B5E2A] p-2 rounded-sm space-y-1 text-[11px]">
            <div className="font-bold text-[#F5C56B] flex items-center gap-1">
              <ArrowRight className="w-3.5 h-3.5" />
              <span>{lang === 'en' ? 'Canonical East (+X) Orientation' : 'Orientasi Wajib Hadap Kanan (+X)'}</span>
            </div>
            <p className="text-[#C7B497] leading-snug text-[10px]">
              {lang === 'en'
                ? 'Design your fortress facing RIGHT (+X). When dropped on a procedural map, the engine auto-rotates (0°/90°/180°/270°) to face the map center!'
                : 'Desain pintu gerbang utama menghadap KANAN (+X). Saat ditaruh di peta acak, game otomatis merotasi 4 arah agar menghadap tengah peta!'}
            </p>
          </div>

          <div className="pt-2 border-t border-[#47331F] space-y-1.5">
            <div className="text-xs font-bold text-[#E6BA64] flex items-center gap-1">
              <Palette className="w-3.5 h-3.5" />
              <span>{lang === 'en' ? 'Terrain Palette' : 'Palet Tanah'}</span>
            </div>
            <TerrainPaletteEditor
              compact
              palette={themeTerrainPalette}
              onChange={updateTerrainPaletteColor}
              onReset={resetTerrainPalette}
              lang={lang}
            />
            <button
              type="button"
              onClick={() => void saveTerrainPaletteToTheme()}
              disabled={paletteSaving}
              className={`w-full imperial-btn-primary px-2 py-1 text-[11px] rounded-sm flex items-center justify-center gap-1.5 disabled:opacity-50 font-bold ${
                paletteDirty ? 'animate-pulse ring-2 ring-[#F5C56B]/80 shadow-[0_0_12px_rgba(245,197,107,0.65)]' : ''
              }`}
              title={paletteDirty ? (lang === 'en' ? 'Unsaved palette changes' : 'Perubahan palet belum disimpan') : undefined}
            >
              <Save className={`w-3.5 h-3.5 ${paletteDirty ? 'animate-pulse' : ''}`} />
              <span>
                {paletteSaving
                  ? lang === 'en' ? 'Saving…' : 'Menyimpan…'
                  : `${lang === 'en' ? 'Save Palette to Theme' : 'Simpan Palet ke Tema'} (${themeLabel})`}
              </span>
            </button>
          </div>

          <div>
            <div className="text-xs font-bold text-[#E6BA64] mb-1.5 flex items-center gap-1">
              <Shield className="w-3.5 h-3.5" />
              <span>{lang === 'en' ? 'Fortress Structures' : 'Struktur Benteng'}</span>
            </div>
            <div className="grid grid-cols-1 gap-1">
              {STRUCT_TOOLS.map((tItem) => (
                <button
                  key={tItem.value}
                  onClick={() => setTool({ kind: 'structure', ...tItem })}
                  className={`px-2 py-1 text-[11px] rounded-sm text-left flex items-center justify-between gap-1.5 ${
                    tool.kind === 'structure' && tool.value === tItem.value ? 'imperial-btn-primary font-bold' : 'imperial-btn'
                  }`}
                >
                  <span className="truncate">
                    {themeTextConfig.structures?.[tItem.value]?.trim() || (lang === 'en' ? tItem.label : tItem.idLabel)}
                  </span>
                  <span className="w-2.5 h-2.5 rounded-xs shrink-0 border border-black/40" style={{ backgroundColor: tItem.color }} />
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-[#47331F]">
            <button
              onClick={() => setTool({ kind: 'erase_struct', label: 'Erase Structure', idLabel: 'Hapus Bangunan' })}
              className={`w-full px-2 py-1 text-[11px] rounded-sm flex items-center gap-1.5 ${
                tool.kind === 'erase_struct' ? 'imperial-btn-primary font-bold' : 'imperial-btn'
              }`}
            >
              <Eraser className="w-3 h-3" />
              <span>{lang === 'en' ? 'Erase Nearest Structure' : 'Hapus Bangunan Terdekat'}</span>
            </button>
            <button
              onClick={handleBuildCleanPerimeter}
              className="w-full imperial-btn px-2 py-1 text-[11px] rounded-sm text-left"
            >
              + {lang === 'en' ? 'Auto Wall Ring (East Gate)' : 'Isi Tembok Kotak + Gerbang Kanan'}
            </button>
            <button
              onClick={() => setStructures([])}
              className="w-full imperial-btn px-2 py-1 text-[11px] rounded-sm flex items-center gap-1.5 text-[#E89084]"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{lang === 'en' ? 'Clear All Structures' : 'Kosongkan Semua Struktur'}</span>
            </button>
          </div>

          <div className="text-[10px] text-[#9E8B70] pt-1 border-t border-[#47331F]">
            {lang === 'en' ? 'Left-click: Place / Erase · Right-drag or Shift+Drag: Pan · Wheel: Zoom' : 'Klik kiri: Taruh / Hapus · Klik kanan drag: Geser · Scroll: Zoom'}
          </div>
        </aside>

        {/* Isometric White Studio Viewport */}
        <div className="relative flex-1 h-full overflow-hidden bg-[#F3F4F6]">
          {!atlasReady && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#18130E]/90">
              <div className="imperial-panel px-5 py-3 rounded-sm text-center space-y-1">
                <div className="font-display text-sm text-[#F5DFAD]">
                  Loading Voxel Theme ({Math.round(atlasProgress * 100)}%)
                </div>
              </div>
            </div>
          )}

          {/* Directional Banner Badge */}
          <div className="absolute top-3 left-3 z-10 pointer-events-none bg-white/90 border border-slate-300 shadow-sm px-2.5 py-1 rounded-sm text-[11px] font-bold text-slate-800 flex items-center gap-1.5">
            <span>{lang === 'en' ? 'Studio: Flat White Isometric' : 'Studio Isometric Datar Putih'}</span>
            <span className="text-amber-700">· ➡ {lang === 'en' ? 'FRONT = RIGHT (+X)' : 'DEPAN = KANAN (+X)'}</span>
            <span className="text-slate-500 font-mono-num">({structures.length} struct)</span>
          </div>

          {/* 2D Top-Down Mini Blueprint Overlay (clickable!) */}
          {showTopDown && (
            <div className="absolute bottom-3 right-3 z-10 bg-white/95 border border-slate-400 shadow-lg rounded-sm p-1.5 space-y-1">
              <div className="text-[10px] font-bold text-slate-700 flex items-center justify-between px-0.5">
                <span>Top-Down 2D ({STUDIO_RADIUS * 2}×{STUDIO_RADIUS * 2})</span>
                <span className="text-amber-700">➡ +X</span>
              </div>
              <canvas
                ref={topDownRef}
                width={184}
                height={184}
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const nx = (e.clientX - rect.left) / rect.width;
                  const ny = (e.clientY - rect.top) / rect.height;
                  placeOrEraseAtLocal((nx - 0.5) * 440, (ny - 0.5) * 440);
                }}
                className="block cursor-crosshair border border-slate-300 rounded-xs"
                title={lang === 'en' ? 'Click 2D blueprint to place/erase directly' : 'Klik langsung di denah 2D untuk taruh/hapus'}
              />
            </div>
          )}

          <canvas
            ref={canvasRef}
            onMouseDown={handleCanvasMouseDown}
            onMouseMove={handleCanvasMouseMove}
            onMouseUp={handleCanvasMouseUp}
            onMouseLeave={() => {
              panningRef.current.active = false;
              hoverLocalRef.current = null;
            }}
            onContextMenu={(e) => e.preventDefault()}
            className="w-full h-full block cursor-crosshair"
          />
        </div>
      </div>

      {pendingOverwrite && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="imperial-panel max-w-md w-full p-4 rounded-sm border-2 border-[#E6BA64] space-y-3">
            <div className="flex items-center gap-2 text-[#F5C56B] font-display font-bold text-sm">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                {lang === 'en' ? 'Overwrite Existing Template?' : 'Timpa Template yang Sudah Ada?'}
              </span>
            </div>
            <p className="text-xs text-[#E8D9BE] leading-relaxed">
              {lang === 'en'
                ? `A template named "${pendingOverwrite.template.name}" already exists. Saving will overwrite the existing template${pendingOverwrite.isBuiltinTarget ? ' (you can delete it later to restore default)' : ''}. Continue?`
                : `Nama template "${pendingOverwrite.template.name}" sudah ada. Menyimpan akan menimpa (overwrite) template tersebut${pendingOverwrite.isBuiltinTarget ? ' (bisa dihapus nanti untuk kembali ke bawaan)' : ''}. Lanjutkan?`}
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingOverwrite(null)}
                className="imperial-btn px-3 py-1.5 text-xs rounded-sm"
              >
                {lang === 'en' ? 'Cancel' : 'Batal'}
              </button>
              <button
                type="button"
                onClick={() => commitSaveTemplate(pendingOverwrite.template, true)}
                className="imperial-btn-primary px-3 py-1.5 text-xs rounded-sm font-bold"
              >
                {lang === 'en' ? 'Yes, Overwrite' : 'Ya, Timpa Template'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
