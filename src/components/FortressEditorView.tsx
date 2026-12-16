import React, { useEffect, useRef, useState } from 'react';
import {
  Dices,
  Eraser,
  FolderOpen,
  HardDriveDownload,
  Mountain,
  Play,
  RotateCcw,
  RotateCw,
  Save,
  Spline,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  buildContinuousLandscape,
  derivePlacedStructuresFromMap,
  deriveSplinesFromLegacyMap,
} from '../engine/landscapeGenerator';
import { generateSkirmishMap, randomSeedCode } from '../engine/skirmishGenerator';
import { buildPixelSpriteAtlas, type PixelSpriteAtlas } from '../engine/spriteAtlas';
import {
  sampleHeightAt,
  screenIsoToWorld,
  WebGL25DRenderer,
  worldToIso25D,
  type SpriteDrawItem,
} from '../engine/webgl25d';
import { soundFX } from '../lib/audio';
import type {
  FacingAngle,
  FactionSide,
  FortressMapData,
  LandscapeSpline,
  LanguageMode,
  PlacedStructure,
  SkirmishBiome,
  SplinePoint,
  StructureType,
} from '../types/game';

const LOCAL_MAPS_KEY = 'tk_offline_skirmish_maps_v1';

interface FortressEditorViewProps {
  initialMap: FortressMapData;
  lang: LanguageMode;
  voxelThemeId?: string;
  onTestBattle: (map: FortressMapData) => void;
  onBack: () => void;
}

type EditorTool =
  | { kind: 'sculpt'; mode: 'raise' | 'lower' | 'flatten'; label: string }
  | { kind: 'spline'; splineKind: LandscapeSpline['kind']; width: number; label: string }
  | { kind: 'structure'; value: StructureType; label: string }
  | { kind: 'erase_struct'; label: string };

const SCULPT_TOOLS: EditorTool[] = [
  { kind: 'sculpt', mode: 'raise', label: 'Raise Hill' },
  { kind: 'sculpt', mode: 'lower', label: 'Lower Valley' },
  { kind: 'sculpt', mode: 'flatten', label: 'Flatten Plateau' },
];

const SPLINE_TOOLS: EditorTool[] = [
  { kind: 'spline', splineKind: 'river', width: 24, label: 'Draw River Spline' },
  { kind: 'spline', splineKind: 'road', width: 20, label: 'Draw Road Spline' },
  { kind: 'spline', splineKind: 'trench', width: 11, label: 'Draw Siege Trench' },
  { kind: 'spline', splineKind: 'moat', width: 15, label: 'Draw Fortress Moat' },
  { kind: 'spline', splineKind: 'forest_zone', width: 20, label: 'Draw Forest Zone (Closed)' },
];

const STRUCT_TOOLS: EditorTool[] = [
  { kind: 'structure', value: 'wall_h', label: 'Wall (NE-SW)' },
  { kind: 'structure', value: 'wall_v', label: 'Wall (NW-SE)' },
  { kind: 'structure', value: 'gatehouse', label: 'Gatehouse' },
  { kind: 'structure', value: 'watchtower', label: 'Watchtower' },
  { kind: 'structure', value: 'bridge', label: 'Stone Bridge' },
  { kind: 'structure', value: 'palisade', label: 'Palisade' },
  { kind: 'structure', value: 'palace', label: 'Imperial Palace' },
  { kind: 'structure', value: 'barracks', label: 'Barracks' },
  { kind: 'structure', value: 'granary', label: 'Granary' },
  { kind: 'structure', value: 'rice_paddy', label: 'Persawahan (Grain)' },
  { kind: 'structure', value: 'forge', label: 'Siege Forge' },
  { kind: 'structure', value: 'market', label: 'Market' },
  { kind: 'structure', value: 'house', label: 'Town House' },
  { kind: 'structure', value: 'camp', label: 'Outpost Camp' },
];

const ANGLE_LABELS: Record<FacingAngle, string> = {
  0: '↘ SE',
  1: '↙ SW',
  2: '↗ NE',
  3: '↖ NW',
};

function readLocalMaps(): FortressMapData[] {
  try {
    const raw = localStorage.getItem(LOCAL_MAPS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalMaps(list: FortressMapData[]) {
  try {
    localStorage.setItem(LOCAL_MAPS_KEY, JSON.stringify(list));
  } catch {
    // ignore storage quota errors
  }
}

export const FortressEditorView: React.FC<FortressEditorViewProps> = ({
  initialMap,
  lang,
  voxelThemeId,
  onTestBattle,
  onBack,
}) => {
  const [title, setTitle] = useState(initialMap.title);
  const [worldSize, setWorldSize] = useState(initialMap.worldSize ?? 1600);
  const [heightSize, setHeightSize] = useState(initialMap.heightSize ?? 160);
  const [townBounds, setTownBounds] = useState(initialMap.townBounds);
  const [splines, setSplines] = useState<LandscapeSpline[]>(() =>
    initialMap.splines ? [...initialMap.splines] : deriveSplinesFromLegacyMap(initialMap),
  );
  const [placedStructures, setPlacedStructures] = useState<PlacedStructure[]>(() =>
    derivePlacedStructuresFromMap(initialMap),
  );
  const [heightmap, setHeightmap] = useState<number[]>(() => {
    if (initialMap.heightmap) return [...initialMap.heightmap];
    const base = buildContinuousLandscape(initialMap);
    return Array.from(base.heightmap);
  });
  const [activeSplinePoints, setActiveSplinePoints] = useState<SplinePoint[]>([]);
  const [tool, setTool] = useState<EditorTool>(STRUCT_TOOLS[0]);
  const [placeAngle, setPlaceAngle] = useState<FacingAngle>(0);
  const [placeOwner, setPlaceOwner] = useState<FactionSide>('attacker');
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [localMaps, setLocalMaps] = useState<FortressMapData[]>(() => readLocalMaps());
  const [showLocalModal, setShowLocalModal] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const atlasRef = useRef<PixelSpriteAtlas | null>(null);
  const rendererRef = useRef<WebGL25DRenderer | null>(null);
  const landscapeRef = useRef(buildContinuousLandscape(initialMap));
  const camRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const zoomRef = useRef<number>(1);
  const [zoomPct, setZoomPct] = useState<number>(100);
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
  const sculptingRef = useRef(false);
  const hoverWorldRef = useRef<{ wx: number; wy: number } | null>(null);

  const [editingMapId, setEditingMapId] = useState(initialMap.id);
  const placedRef = useRef(placedStructures);
  placedRef.current = placedStructures;
  const activeSplineRef = useRef(activeSplinePoints);
  activeSplineRef.current = activeSplinePoints;
  const toolRef = useRef(tool);
  toolRef.current = tool;
  const placeAngleRef = useRef(placeAngle);
  placeAngleRef.current = placeAngle;

  const applyZoom = (nextZoom: number, anchorClientX?: number, anchorClientY?: number) => {
    const oldZoom = zoomRef.current;
    const clamped = Math.max(1.0, Math.min(4.0, Math.round(nextZoom * 100) / 100));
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

  useEffect(() => {
    const ws = initialMap.worldSize ?? 1600;
    const center = worldToIso25D(ws * 0.5, ws * 0.5, 8);
    camRef.current = { x: center.x - window.innerWidth / 2 + 120, y: center.y - window.innerHeight / 2 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const mapStub: FortressMapData = {
      ...initialMap,
      id: editingMapId,
      title,
      worldSize,
      heightSize,
      heightmap,
      splines,
      placedStructures,
      townBounds,
    };
    const nextLandscape = buildContinuousLandscape(mapStub);
    landscapeRef.current = nextLandscape;
    if (rendererRef.current) {
      rendererRef.current.uploadLandscape(nextLandscape);
    }
  }, [splines, heightmap, initialMap, editingMapId, title, worldSize, heightSize, placedStructures, townBounds]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'r') {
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
    const renderer = new WebGL25DRenderer(
      canvas,
      atlasRef.current,
      landscapeRef.current,
    );
    rendererRef.current = renderer;
    const curAtlas = atlasRef.current;
    atlasReadyRef.current = false;
    setAtlasReady(false);
    setAtlasProgress(0);
    curAtlas.loadNanoBananaSheets(() => {
      renderer.refreshAtlas(curAtlas);
      atlasReadyRef.current = true;
      setAtlasReady(true);
    }, voxelThemeId, (p) => setAtlasProgress(p));

    let animId = 0;
    const render = (now: number) => {
      if (!atlasReadyRef.current) {
        animId = requestAnimationFrame(render);
        return;
      }
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w === 0 || h === 0) {
        animId = requestAnimationFrame(render);
        return;
      }
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const zoom = zoomRef.current;
      const atlas = atlasRef.current!;
      const landscape = landscapeRef.current;
      const sprites: SpriteDrawItem[] = [];
      const rects: { x: number; y: number; w: number; h: number; r: number; g: number; b: number; a: number }[] = [];

      const nowSec = now * 0.001;
      for (const tr of landscape.trees) {
        const elev = sampleHeightAt(landscape, tr.x, tr.y);
        const iso = worldToIso25D(tr.x, tr.y, elev);
        const treePhase = Math.abs(Math.floor(tr.x * 0.09 + tr.y * 0.05)) % 4;
        const treeFrame = (Math.floor(nowSec * 2.6) + treePhase) % 4;
        const r = atlas.getTreeSprite(tr.variant, tr.flip, tr.sizeTier, treeFrame);
        sprites.push({
          sortY: iso.y,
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
      }

      for (const st of placedRef.current) {
        const rawElev = sampleHeightAt(landscape, st.x, st.y);
        const elev = st.type === 'bridge' ? rawElev + 2.2 : rawElev;
        const iso = worldToIso25D(st.x, st.y, elev);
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
      }

      const activePts = activeSplineRef.current;
      const lines: { x0: number; y0: number; x1: number; y1: number; r: number; g: number; b: number; a: number }[] = [];
      for (let i = 0; i < activePts.length; i++) {
        const pt = activePts[i];
        const elev = sampleHeightAt(landscape, pt.x, pt.y);
        const iso = worldToIso25D(pt.x, pt.y, elev);
        const sx = (iso.x - camRef.current.x) * zoom;
        const sy = (iso.y - camRef.current.y) * zoom;
        rects.push({
          x: sx - 3,
          y: sy - 3,
          w: 6,
          h: 6,
          r: 0.96,
          g: 0.78,
          b: 0.3,
          a: 0.95,
        });
        if (i > 0) {
          const prev = activePts[i - 1];
          const pIso = worldToIso25D(prev.x, prev.y, sampleHeightAt(landscape, prev.x, prev.y));
          lines.push({
            x0: (pIso.x - camRef.current.x) * zoom,
            y0: (pIso.y - camRef.current.y) * zoom,
            x1: sx,
            y1: sy,
            r: 0.4,
            g: 0.92,
            b: 0.55,
            a: 0.9,
          });
        }
      }
      if (toolRef.current.kind === 'spline' && toolRef.current.splineKind === 'forest_zone' && activePts.length >= 3) {
        const first = activePts[0];
        const last = activePts[activePts.length - 1];
        const fIso = worldToIso25D(first.x, first.y, sampleHeightAt(landscape, first.x, first.y));
        const lIso = worldToIso25D(last.x, last.y, sampleHeightAt(landscape, last.x, last.y));
        lines.push({
          x0: (lIso.x - camRef.current.x) * zoom,
          y0: (lIso.y - camRef.current.y) * zoom,
          x1: (fIso.x - camRef.current.x) * zoom,
          y1: (fIso.y - camRef.current.y) * zoom,
          r: 0.4,
          g: 0.92,
          b: 0.55,
          a: 0.75,
        });
      }

      if (hoverWorldRef.current) {
        const { wx, wy } = hoverWorldRef.current;
        const elev = sampleHeightAt(landscape, wx, wy);
        const iso = worldToIso25D(wx, wy, elev);
        const curTool = toolRef.current;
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
            tintR: 1.0,
            tintG: 0.95,
            tintB: 0.65,
            tintA: 0.72,
            emissive: 0.2,
          });
        } else {
          rects.push({
            x: (iso.x - camRef.current.x) * zoom - 12 * zoom,
            y: (iso.y - camRef.current.y) * zoom - 6 * zoom,
            w: 24 * zoom,
            h: 12 * zoom,
            r: 0.95,
            g: 0.8,
            b: 0.35,
            a: 0.45,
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
        torchesWorld: [],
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
  }, []);

  const sculptAt = (wx: number, wy: number, mode: 'raise' | 'lower' | 'flatten') => {
    const hs = heightSize;
    const cx = (wx / worldSize) * (hs - 1);
    const cy = (wy / worldSize) * (hs - 1);
    const radius = 9;
    setHeightmap((prev) => {
      const next = [...prev];
      const centerVal = prev[Math.round(cy) * hs + Math.round(cx)] ?? 5;
      for (let iy = Math.max(0, Math.floor(cy - radius)); iy <= Math.min(hs - 1, Math.ceil(cy + radius)); iy++) {
        for (let ix = Math.max(0, Math.floor(cx - radius)); ix <= Math.min(hs - 1, Math.ceil(cx + radius)); ix++) {
          const d = Math.hypot(ix - cx, iy - cy);
          if (d > radius) continue;
          const falloff = (1 - d / radius) ** 2;
          const idx = iy * hs + ix;
          if (mode === 'raise') next[idx] = Math.min(42, next[idx] + 2.2 * falloff);
          else if (mode === 'lower') next[idx] = Math.max(-12, next[idx] - 2.2 * falloff);
          else next[idx] = next[idx] + (centerVal - next[idx]) * 0.45 * falloff;
        }
      }
      return next;
    });
  };

  const commitActiveSpline = () => {
    if (tool.kind !== 'spline') {
      setActiveSplinePoints([]);
      return;
    }
    const isClosed = tool.splineKind === 'forest_zone';
    const minPts = isClosed ? 3 : 2;
    if (activeSplinePoints.length < minPts) {
      setActiveSplinePoints([]);
      return;
    }
    setSplines((prev) => [
      ...prev,
      {
        id: `sp_${Date.now()}`,
        kind: tool.splineKind,
        width: tool.width,
        closed: isClosed,
        points: activeSplinePoints,
      },
    ]);
    setActiveSplinePoints([]);
    soundFX.playClick();
  };

  const buildCurrentMapData = (): FortressMapData => ({
    ...initialMap,
    id: editingMapId.startsWith('local_') ? editingMapId : `local_${Date.now()}`,
    title,
    worldSize,
    heightSize,
    heightmap,
    splines,
    placedStructures,
    townBounds,
  });

  const loadMapIntoEditor = (m: FortressMapData) => {
    setEditingMapId(m.id);
    setTitle(m.title);
    setWorldSize(m.worldSize ?? 1600);
    setHeightSize(m.heightSize ?? 160);
    setTownBounds(m.townBounds);
    setSplines(m.splines ?? deriveSplinesFromLegacyMap(m));
    setPlacedStructures(derivePlacedStructuresFromMap(m));
    const base = buildContinuousLandscape(m);
    setHeightmap(Array.from(base.heightmap));
  };

  const handleSaveLocal = () => {
    const mapData = buildCurrentMapData();
    setEditingMapId(mapData.id);
    const existing = readLocalMaps().filter((m) => m.id !== mapData.id);
    const updated = [mapData, ...existing].slice(0, 12);
    writeLocalMaps(updated);
    setLocalMaps(updated);
    setStatusMsg(lang === 'en' ? 'Saved locally!' : 'Peta tersimpan di perangkat!');
    soundFX.playHorn();
  };

  const handleDeleteLocal = (id: string) => {
    const updated = localMaps.filter((m) => m.id !== id);
    writeLocalMaps(updated);
    setLocalMaps(updated);
  };

  const handleGenerateRandomSkirmish = (biome: SkirmishBiome) => {
    const generated = generateSkirmishMap(randomSeedCode(), biome);
    loadMapIntoEditor(generated);
    setStatusMsg(`Auto-generated ${generated.title}`);
    soundFX.playClick();
  };

  return (
    <div className="relative w-full h-full flex flex-col overflow-hidden bg-[#1B1510] select-none">
      {/* Top Toolbar */}
      <header className="z-20 flex items-center justify-between gap-3 px-4 py-2 imperial-panel border-x-0 border-t-0">
        <div className="flex items-center gap-3">
          <button onClick={onBack} className="imperial-btn px-3 py-1 text-xs rounded-sm">
            {lang === 'en' ? 'Back' : 'Kembali'}
          </button>
          <input
            type="text"
            value={title}
            maxLength={80}
            onChange={(e) => setTitle(e.target.value)}
            className="imperial-inset px-2.5 py-1 text-xs font-display text-[#F5DFAD] rounded-sm w-60"
          />
          {statusMsg && <span className="text-xs text-[#6CC47E]">{statusMsg}</span>}
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-0.5 imperial-inset rounded-sm px-1 py-0.5">
            <button
              onClick={() => applyZoom(zoomRef.current - 0.5)}
              disabled={zoomPct <= 100}
              className="p-1 text-[#D4A13E] hover:text-[#F5DFAD] disabled:opacity-35"
              title="Zoom Out (100%-400%)"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => applyZoom(zoomPct >= 395 ? 1.0 : 4.0)}
              className="px-1.5 text-[11px] font-mono-num tabular-nums text-[#F5DFAD] font-semibold"
              title="Toggle 100% / 400% (1:1 voxel)"
            >
              {zoomPct}%
            </button>
            <button
              onClick={() => applyZoom(zoomRef.current + 0.5)}
              disabled={zoomPct >= 400}
              className="p-1 text-[#D4A13E] hover:text-[#F5DFAD] disabled:opacity-35"
              title="Zoom In (max 400% = 1:1 voxel)"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
          <button
            onClick={() => setPlaceAngle((a) => ((a + 1) % 4) as FacingAngle)}
            className="imperial-btn px-2.5 py-1 text-xs rounded-sm flex items-center gap-1"
            title="Rotate Structure Angle (R)"
          >
            <RotateCw className="w-3.5 h-3.5 text-[#D4A13E]" />
            <span>{ANGLE_LABELS[placeAngle]} (R)</span>
          </button>

          {activeSplinePoints.length > 0 && (
            <button
              onClick={commitActiveSpline}
              className="imperial-btn-primary px-3 py-1 text-xs rounded-sm"
            >
              Finish Spline ({activeSplinePoints.length})
            </button>
          )}

          <button
            onClick={() => handleGenerateRandomSkirmish('river_valley')}
            className="imperial-btn px-2.5 py-1 text-xs rounded-sm flex items-center gap-1"
            title="Auto-generate a fresh Twin-Fortress map"
          >
            <Dices className="w-3.5 h-3.5 text-[#E6BA64]" />
            <span>{lang === 'en' ? 'Auto-Gen' : 'Acak 2 Benteng'}</span>
          </button>

          <button
            onClick={() => {
              setLocalMaps(readLocalMaps());
              setShowLocalModal(true);
            }}
            className="imperial-btn px-2.5 py-1 text-xs rounded-sm flex items-center gap-1"
          >
            <HardDriveDownload className="w-3.5 h-3.5" />
            <span>{lang === 'en' ? 'Load' : 'Muat'}</span>
          </button>
          <button
            onClick={handleSaveLocal}
            className="imperial-btn px-2.5 py-1 text-xs rounded-sm flex items-center gap-1"
          >
            <Save className="w-3.5 h-3.5 text-[#D4A13E]" />
            <span>{lang === 'en' ? 'Save Local' : 'Simpan'}</span>
          </button>
          <button
            onClick={() => {
              soundFX.playHorn();
              onTestBattle(buildCurrentMapData());
            }}
            className="imperial-btn-primary px-3.5 py-1 text-xs rounded-sm flex items-center gap-1.5"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{lang === 'en' ? 'Play Map' : 'Mainkan Peta'}</span>
          </button>
        </div>
      </header>

      <div className="relative flex-1 flex overflow-hidden">
        {/* Left Tool Palette */}
        <aside className="z-10 w-64 imperial-panel border-y-0 border-l-0 p-2.5 overflow-y-auto space-y-3">
          <div className="text-[11px] text-[#B6A489] leading-snug">
            Left-click to sculpt, add spline node, or place 4-angle structure. Right-drag to pan.
          </div>

          {/* Faction Owner Toggle for Placed Structures */}
          <div className="space-y-1">
            <div className="text-[11px] font-bold text-[#E6BA64]">
              {lang === 'en' ? 'Structure Owner' : 'Pemilik Bangunan'}
            </div>
            <div className="grid grid-cols-2 gap-1">
              <button
                onClick={() => setPlaceOwner('attacker')}
                className={`px-2 py-1 text-[11px] rounded-sm ${
                  placeOwner === 'attacker' ? 'imperial-btn-primary' : 'imperial-btn'
                }`}
              >
                {lang === 'en' ? 'Player Base' : 'Benteng Saya'}
              </button>
              <button
                onClick={() => setPlaceOwner('defender')}
                className={`px-2 py-1 text-[11px] rounded-sm ${
                  placeOwner === 'defender' ? 'imperial-btn-primary' : 'imperial-btn'
                }`}
              >
                {lang === 'en' ? 'Enemy Base' : 'Benteng Musuh'}
              </button>
            </div>
          </div>

          <div>
            <div className="text-xs font-bold text-[#E6BA64] mb-1.5 flex items-center gap-1">
              <Mountain className="w-3.5 h-3.5" />
              <span>Heightmap Terrain Sculpt</span>
            </div>
            <div className="grid grid-cols-1 gap-1">
              {SCULPT_TOOLS.map((tItem) => (
                <button
                  key={tItem.label}
                  onClick={() => setTool(tItem)}
                  className={`px-2 py-1 text-[11px] rounded-sm text-left ${
                    tool.label === tItem.label ? 'imperial-btn-primary' : 'imperial-btn'
                  }`}
                >
                  {tItem.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-xs font-bold text-[#E6BA64] mb-1.5 flex items-center gap-1">
              <Spline className="w-3.5 h-3.5" />
              <span>Natural Splines (River / Road)</span>
            </div>
            <div className="grid grid-cols-1 gap-1">
              {SPLINE_TOOLS.map((tItem) => (
                <button
                  key={tItem.label}
                  onClick={() => {
                    setActiveSplinePoints([]);
                    setTool(tItem);
                  }}
                  className={`px-2 py-1 text-[11px] rounded-sm text-left ${
                    tool.label === tItem.label ? 'imperial-btn-primary' : 'imperial-btn'
                  }`}
                >
                  {tItem.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-xs font-bold text-[#E6BA64] mb-1.5">
              4-Angle Fortress & Town Assets
            </div>
            <div className="grid grid-cols-2 gap-1">
              {STRUCT_TOOLS.map((tItem) => (
                <button
                  key={tItem.label}
                  onClick={() => setTool(tItem)}
                  className={`px-2 py-1 text-[11px] rounded-sm text-left truncate ${
                    tool.label === tItem.label ? 'imperial-btn-primary' : 'imperial-btn'
                  }`}
                >
                  {tItem.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1 pt-1 border-t border-[#47331F]">
            <button
              onClick={() => setTool({ kind: 'erase_struct', label: 'Remove Building' })}
              className={`w-full px-2 py-1 text-[11px] rounded-sm flex items-center gap-1.5 ${
                tool.kind === 'erase_struct' ? 'imperial-btn-primary' : 'imperial-btn'
              }`}
            >
              <Eraser className="w-3 h-3" />
              <span>Remove Nearest Structure</span>
            </button>
            <button
              onClick={() => {
                setSplines([]);
                setPlacedStructures([]);
                setHeightmap(new Array(heightSize * heightSize).fill(6));
              }}
              className="w-full imperial-btn px-2 py-1 text-[11px] rounded-sm flex items-center gap-1.5 text-[#E89084]"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Flat Landscape</span>
            </button>
          </div>
        </aside>

        {/* WebGL 2.5D Isometric Editor Viewport */}
        <div className="relative flex-1 h-full overflow-hidden">
          {!atlasReady && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#18130E]/92">
              <div className="imperial-panel px-5 py-3 rounded-sm text-center space-y-1">
                <div className="font-display text-sm font-bold text-[#F5DFAD]">
                  {lang === 'en' ? 'Loading Unified Voxel Assets…' : 'Menyiapkan 1 Paket Aset Voxel…'}
                </div>
                <div className="text-[11px] text-[#B6A489]">
                  {lang === 'en' ? '1:1 Voxel Atlas (400% Zoom Ready)' : 'Atlas Voxel Tunggal (Siap Zoom 400%)'}
                </div>
                <div className="space-y-1">
                  <div className="h-1.5 w-40 mx-auto rounded-full bg-[#3c2f1e] overflow-hidden">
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
          <canvas
            ref={canvasRef}
            onWheel={(e) => {
              e.preventDefault();
              const factor = e.deltaY < 0 ? 1.2 : 1 / 1.2;
              applyZoom(zoomRef.current * factor, e.clientX, e.clientY);
            }}
            onMouseDown={(e) => {
              if (e.button === 2 || e.button === 1) {
                panningRef.current = {
                  active: true,
                  sx: e.clientX,
                  sy: e.clientY,
                  cx: camRef.current.x,
                  cy: camRef.current.y,
                };
                return;
              }
              if (e.button === 0) {
                const rect = e.currentTarget.getBoundingClientRect();
                const ix = (e.clientX - rect.left) / zoomRef.current + camRef.current.x;
                const iy = (e.clientY - rect.top) / zoomRef.current + camRef.current.y;
                const { wx, wy } = screenIsoToWorld(landscapeRef.current, ix, iy);
              if (wx < 0 || wy < 0 || wx > worldSize || wy > worldSize) return;

              if (tool.kind === 'sculpt') {
                sculptingRef.current = true;
                sculptAt(wx, wy, tool.mode);
              } else if (tool.kind === 'spline') {
                setActiveSplinePoints((pts) => [...pts, { x: wx, y: wy }]);
                soundFX.playClick();
              } else if (tool.kind === 'structure') {
                const maxHp =
                  tool.value === 'palace'
                    ? 2600
                    : tool.value === 'gatehouse'
                      ? 1450
                      : tool.value === 'watchtower'
                        ? 1100
                        : 950;
                setPlacedStructures((prev) => [
                  ...prev,
                  {
                    id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                    type: tool.value,
                    x: wx,
                    y: wy,
                    angle: placeAngle,
                    hp: maxHp,
                    maxHp,
                    breached: false,
                    ownerSide: placeOwner,
                  },
                ]);
                soundFX.playClick();
              } else if (tool.kind === 'erase_struct') {
                setPlacedStructures((prev) => {
                  let bestIdx = -1;
                  let bestD = 36;
                  prev.forEach((s, idx) => {
                    const d = Math.hypot(s.x - wx, s.y - wy);
                    if (d < bestD) {
                      bestD = d;
                      bestIdx = idx;
                    }
                  });
                  if (bestIdx >= 0) {
                    const copy = [...prev];
                    copy.splice(bestIdx, 1);
                    return copy;
                  }
                  return prev;
                });
              }
            }
          }}
          onMouseMove={(e) => {
            if (panningRef.current.active) {
              camRef.current.x = panningRef.current.cx - (e.clientX - panningRef.current.sx) / zoomRef.current;
              camRef.current.y = panningRef.current.cy - (e.clientY - panningRef.current.sy) / zoomRef.current;
              return;
            }
            const rect = e.currentTarget.getBoundingClientRect();
            const ix = (e.clientX - rect.left) / zoomRef.current + camRef.current.x;
            const iy = (e.clientY - rect.top) / zoomRef.current + camRef.current.y;
            const { wx, wy } = screenIsoToWorld(landscapeRef.current, ix, iy);
            hoverWorldRef.current = { wx, wy };
            if (sculptingRef.current && tool.kind === 'sculpt') {
              sculptAt(wx, wy, tool.mode);
            }
          }}
          onMouseUp={() => {
            sculptingRef.current = false;
            panningRef.current.active = false;
          }}
          onContextMenu={(e) => e.preventDefault()}
          className="w-full h-full block pixel-canvas cursor-crosshair"
        />
        </div>
      </div>

      {/* Offline Saved Maps Loader Modal */}
      {showLocalModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65">
          <div className="imperial-panel p-5 rounded-sm max-w-lg w-full space-y-3">
            <div className="flex items-center justify-between border-b border-[#594126] pb-2">
              <h3 className="font-display text-base font-bold text-[#F5DFAD] flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-[#D4A13E]" />
                <span>{lang === 'en' ? 'Saved Local Maps' : 'Peta Tersimpan (Offline)'}</span>
              </h3>
              <button
                onClick={() => setShowLocalModal(false)}
                className="imperial-btn px-2 py-0.5 text-xs rounded-sm"
              >
                Close
              </button>
            </div>
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {localMaps.length === 0 ? (
                <div className="text-xs text-[#B6A489] py-4 text-center">
                  {lang === 'en'
                    ? 'No custom maps saved yet. Edit and click Save Local.'
                    : 'Belum ada peta lokal tersimpan. Klik Simpan untuk menyimpan peta ini.'}
                </div>
              ) : (
                localMaps.map((cm) => (
                  <div
                    key={cm.id}
                    className="imperial-inset p-2.5 rounded-sm flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#F3E2C1] truncate">{cm.title}</div>
                      <div className="text-[11px] text-[#B6A489] truncate">{cm.description}</div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => {
                          loadMapIntoEditor(cm);
                          setShowLocalModal(false);
                        }}
                        className="imperial-btn-primary px-3 py-1 text-xs rounded-sm"
                      >
                        Load
                      </button>
                      <button
                        onClick={() => handleDeleteLocal(cm.id)}
                        className="imperial-btn p-1 rounded-sm text-[#E89084]"
                        title="Delete"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
