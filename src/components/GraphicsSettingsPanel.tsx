import React, { useState } from 'react';
import { Settings } from 'lucide-react';
import type { ZBufferEffects } from '../engine/webgl25d';
import { soundFX } from '../lib/audio';
import type { LanguageMode, RenderResolutionScale } from '../types/game';

export interface GraphicsPerfStats {
  fps: number;
  frameMs: number;
  simMs: number;
  renderMs: number;
  sprites: number;
  history: number[];
}

interface GraphicsSettingsPanelProps {
  lang: LanguageMode;
  resScale: RenderResolutionScale;
  onResScale: (v: RenderResolutionScale) => void;
  bilinearFilter: boolean;
  onBilinearFilter: (v: boolean) => void;
  voxelTerrain: boolean;
  onVoxelTerrain: (v: boolean) => void;
  terrainDetail: boolean;
  onTerrainDetail: (v: boolean) => void;
  grassShader: boolean;
  onGrassShader: (v: boolean) => void;
  brightness: number;
  onBrightness: (v: number) => void;
  acesToneMap: boolean;
  onAcesToneMap: (v: boolean) => void;
  zEffects: ZBufferEffects;
  onZEffects: (updater: (prev: ZBufferEffects) => ZBufferEffects) => void;
  perfStats?: GraphicsPerfStats;
  onClose: () => void;
  className?: string;
}

/** Graphics & effects panel shared by the main battle screen and Balance Lab. */
export const GraphicsSettingsPanel: React.FC<GraphicsSettingsPanelProps> = ({
  lang,
  resScale,
  onResScale,
  bilinearFilter,
  onBilinearFilter,
  voxelTerrain,
  onVoxelTerrain,
  terrainDetail,
  onTerrainDetail,
  grassShader,
  onGrassShader,
  brightness,
  onBrightness,
  acesToneMap,
  onAcesToneMap,
  zEffects,
  onZEffects,
  perfStats,
  onClose,
  className = '',
}) => {
  const isId = lang === 'id';
  const [muted, setMuted] = useState(soundFX.muted);
  const [musicMuted, setMusicMuted] = useState(soundFX.musicMuted);

  return (
    <div
      className={`absolute top-2 right-12 z-40 w-72 max-sm:w-[calc(100%-56px)] max-h-[calc(100%-16px)] overflow-y-auto imperial-panel p-3 rounded-sm shadow-2xl space-y-3 ${className}`}
    >
      <div className="flex items-center justify-between border-b border-[#594126] pb-2">
        <div className="flex items-center gap-1.5 font-display text-xs font-bold text-[#F5DFAD]">
          <Settings className="w-3.5 h-3.5 text-[#D4A13E]" />
          <span>{isId ? 'Pengaturan Grafis & Efek' : 'Graphics & Effects Settings'}</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="imperial-btn px-2 py-0.5 text-[10px] rounded-sm"
        >
          ✕
        </button>
      </div>

      <div className="space-y-1.5">
        <div className="text-[11px] font-bold text-[#D6C5AA]">
          {isId ? 'Resolusi Internal' : 'Internal Resolution'}
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {([
            [1, '1× (Native)'],
            [0.75, '0.75×'],
            [0.5, '0.5× (Bilinear)'],
            [0.4, '0.4×'],
            [0.35, '0.35×'],
          ] as const).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => {
                onResScale(val);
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
          {isId ? 'Filter Render (Texture)' : 'Texture Filtering'}
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => {
              onBilinearFilter(false);
              soundFX.playClick();
            }}
            className={`px-2 py-1.5 text-[11px] rounded-sm ${
              !bilinearFilter ? 'imperial-btn-primary' : 'imperial-btn'
            }`}
          >
            {isId ? 'Pixel (Nearest)' : 'Crisp (Nearest)'}
          </button>
          <button
            type="button"
            onClick={() => {
              onBilinearFilter(true);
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
          {isId ? 'Terrain Fake Voxel (Teras 3D)' : 'Fake Voxel Terrain (Terraces)'}
        </span>
        <button
          type="button"
          onClick={() => {
            onVoxelTerrain(!voxelTerrain);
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
          {isId ? 'Detail Noise Tanah' : 'Terrain Noise Detail'}
        </span>
        <button
          type="button"
          onClick={() => {
            onTerrainDetail(!terrainDetail);
            soundFX.playClick();
          }}
          className={`px-2 py-0.5 text-[10px] rounded-sm ${
            terrainDetail ? 'imperial-btn-primary' : 'imperial-btn'
          }`}
        >
          {terrainDetail ? 'ON' : 'OFF'}
        </button>
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold text-[#D6C5AA]">
            {isId ? 'Kecerahan Global' : 'Global Brightness'}
          </span>
          <span className="text-[10px] font-mono-num text-[#B6A489]">{Math.round(brightness)}%</span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={brightness}
          onChange={(e) => onBrightness(Number(e.target.value))}
          className="w-full accent-[#D4A13E] cursor-pointer"
          aria-label={isId ? 'Kecerahan Global' : 'Global Brightness'}
        />
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold text-[#D6C5AA]">
            {isId ? 'Tone Mapping ACES' : 'ACES Tone Mapping'}
          </span>
          <button
            type="button"
            onClick={() => {
              onAcesToneMap(!acesToneMap);
              soundFX.playClick();
            }}
            className={`px-2 py-0.5 text-[10px] rounded-sm ${
              acesToneMap ? 'imperial-btn-primary' : 'imperial-btn'
            }`}
          >
            {acesToneMap ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between">
        <span className="text-[11px] font-bold text-[#D6C5AA]">
          {isId ? 'Shader Rumput' : 'Grass Shader'}
        </span>
        <button
          type="button"
          onClick={() => {
            onGrassShader(!grassShader);
            soundFX.playClick();
          }}
          className={`px-2 py-0.5 text-[10px] rounded-sm ${
            grassShader ? 'imperial-btn-primary' : 'imperial-btn'
          }`}
        >
          {grassShader ? 'ON' : 'OFF'}
        </button>
      </div>

      <div className="space-y-1.5 border-t border-[#4B3923] pt-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold text-[#D6C5AA]">
            {isId ? 'Baked Z-Buffer (Overlap 3D)' : 'Baked Z-Buffer (3D Overlap)'}
          </span>
          <button
            type="button"
            onClick={() => {
              onZEffects((prev) => ({ ...prev, enabled: !prev.enabled }));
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
              ['softParticles', isId ? 'Soft Particles (Asap/Api)' : 'Soft Particles'],
              ['dynamicGlow', isId ? 'Glow Dinamis (Laser/Api)' : 'Dynamic Impact Glow'],
              ['depthOfField', isId ? 'Depth of Field (Diorama)' : 'Tilt-Shift DoF'],
              ['ssr', isId ? 'Refleksi Air Sungai (SSR)' : 'Water Reflections (SSR)'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                onZEffects((prev) => ({ ...prev, [key]: !prev[key] }));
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
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold text-[#D6C5AA]">{isId ? 'Musik' : 'Music'}</span>
          <button
            type="button"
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
            {isId ? 'Efek Suara (SFX)' : 'Sound Effects (SFX)'}
          </span>
          <button
            type="button"
            onClick={() => {
              soundFX.muted = !soundFX.muted;
              setMuted(soundFX.muted);
              soundFX.playClick();
            }}
            className={`px-2 py-0.5 text-[10px] rounded-sm ${!muted ? 'imperial-btn-primary' : 'imperial-btn'}`}
          >
            {muted ? 'OFF' : 'ON'}
          </button>
        </div>
      </div>

      {perfStats && (
        <div className="space-y-1.5 border-t border-[#4B3923] pt-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-bold text-[#D6C5AA]">
              {isId ? 'Grafik FPS / Performa' : 'FPS & Performance'}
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
      )}
    </div>
  );
};

export default GraphicsSettingsPanel;
