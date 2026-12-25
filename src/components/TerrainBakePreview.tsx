import React, { useEffect, useMemo, useRef } from 'react';
import { WebGL25DRenderer, worldToIso25D } from '../engine/webgl25d';
import { buildPixelSpriteAtlas } from '../engine/spriteAtlas';
import { buildContinuousLandscape, type ContinuousLandscape } from '../engine/landscapeGenerator';
import type { FortressMapData } from '../types/game';
import {
  normalizeThemeTerrainPalette,
  type ThemeTerrainPalette,
} from '../lib/voxelThemes';

/**
 * Ryan 20 Des: Latar "Terrain" untuk Preview Bake — BUKAN tiruan: memakai
 * generator & renderer ASLI game.
 *
 * - Terrain dibangun oleh buildContinuousLandscape() (landscapeGenerator.ts)
 *   dengan map dummy tanpa splines/town/kota + noAutoNature (tanpa pohon &
 *   fauna) → heightmap hills, variasi rumput, dan mask persis medan battle.
 * - Dirender oleh WebGL25DRenderer.renderFrame() (webgl25d.ts) — shader
 *   TERRAIN_VS/TERRAIN_FS yang sama, palet tema dikirim lewat terrainPalette,
 *   voxelTerrain = checkbox "Fake Voxel" setting render, terrainDetail dari
 *   setting render, cuaca cerah + siang tetap (tanpa pilihan time of day).
 * - Zoom mengikuti skala kamera game (zoomPct/100, clamp 1.0–4.0 seperti game)
 *   dengan kamera top-left worldToIso25D − viewport/(2·zoom), identik
 *   focusCameraWorld() di SiegeBattleView.
 */

const DUMMY_MAP: FortressMapData = {
  id: 'terrain-preview-dummy',
  title: 'Terrain Preview',
  description: '',
  gridSize: 0,
  terrain: [],
  structures: [],
  worldSize: 1000,
  heightSize: 128,
  splines: [], // tanpa jalan / sungai / parit / hutan
  townBounds: [], // tanpa benteng & paver courtyard
  noAutoNature: true, // tanpa pohon & fauna — hanya terrain
  attackerSpawn: { x: 0, y: 0 },
  defenderSpawn: { x: 0, y: 0 },
};

/** Bilinear heightmap sample (untuk ketinggian kamera), sama seperti game. */
function sampleHeight(ls: ContinuousLandscape, wx: number, wy: number): number {
  const u = (wx / ls.worldSize) * (ls.heightSize - 1);
  const v = (wy / ls.worldSize) * (ls.heightSize - 1);
  const x0 = Math.floor(u);
  const y0 = Math.floor(v);
  const fx = u - x0;
  const fy = v - y0;
  const max = ls.heightSize - 1;
  const at = (x: number, y: number) => ls.heightmap[Math.min(max, Math.max(0, y)) * ls.heightSize + Math.min(max, Math.max(0, x))];
  return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
}

interface Props {
  palette?: ThemeTerrainPalette | null;
  zoomPct: number;
  fakeVoxel: boolean;
  terrainDetail: boolean; // checkbox "Detail Noise Tanah" setting render
  grassShader?: boolean; // checkbox "Shader Rumput" setting render
  fillWidth: number;
  fillHeight: number;
}

export const TerrainBakePreview: React.FC<Props> = ({ palette, zoomPct, fakeVoxel, terrainDetail, grassShader = true, fillWidth, fillHeight }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<WebGL25DRenderer | null>(null);
  const p = normalizeThemeTerrainPalette(palette);
  const paletteKey = JSON.stringify(p);

  // Landscape dibuat sekali oleh generator asli game.
  const landscape = useMemo(() => buildContinuousLandscape(DUMMY_MAP), []);

  // Renderer asli game di atas kanvas latar (atlas kosong — game juga membuat
  // renderer sebelum sheets atlas selesai dimuat, jadi pola ini sudah terbukti).
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let renderer: WebGL25DRenderer | null = null;
    try {
      renderer = new WebGL25DRenderer(canvas, buildPixelSpriteAtlas(), landscape);
    } catch {
      renderer = null; // WebGL2 tidak tersedia — latar kosong
    }
    rendererRef.current = renderer;
    return () => {
      renderer?.dispose();
      rendererRef.current = null;
    };
  }, [landscape]);

  // Render tiap perubahan palet / zoom / fake voxel / detail noise / ukuran kotak.
  useEffect(() => {
    const canvas = canvasRef.current;
    const renderer = rendererRef.current;
    if (!canvas || !renderer) return;
    const W = Math.max(160, Math.round(fillWidth));
    const H = Math.max(140, Math.round(fillHeight));
    canvas.width = W;
    canvas.height = H;

    // Skala kamera game: zoom = zoomPct/100, clamp 1.0–4.0 (persis clamp game).
    const zoom = Math.max(1, Math.min(4, zoomPct / 100));
    // Kamera mengarah ke tengah petak — rumus identik focusCameraWorld().
    const wx = 500;
    const wy = 500;
    const iso = worldToIso25D(wx, wy, sampleHeight(landscape, wx, wy));

    renderer.renderFrame({
      viewportW: W,
      viewportH: H,
      camX: iso.x - W / (2 * zoom),
      camY: iso.y - H / (2 * zoom),
      zoom,
      timeSec: 0.5,
      weather: 'clear', // cuaca cerah tetap
      timeOfDay: 'noon', // siang tetap — tanpa pilihan time of day
      terrainPalette: p,
      terrainDetail, // checkbox "Detail Noise Tanah" → blok noise shader ON/OFF
      grassShader, // checkbox "Shader Rumput" → garis rumput ON/OFF
      voxelTerrain: fakeVoxel, // checkbox "Fake Voxel" → terasering ON/OFF
      // Baking/preview tidak memakai ACES; tone mapping + brightness hanya di engine game.
      aaaSettings: { acesToneMap: false },
      torchesWorld: [],
      shadows: [],
      sprites: [],
      rects: [],
      lines: [],
      projLines: [],
    });
  }, [landscape, paletteKey, zoomPct, fakeVoxel, terrainDetail, grassShader, fillWidth, fillHeight, p]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: '100%', height: '100%' }}
      className="block"
    />
  );
};
