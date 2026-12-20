import React from 'react';
import { RotateCcw } from 'lucide-react';
import type { LanguageMode } from '../types/game';
import {
  TERRAIN_PALETTE_FIELDS,
  normalizeThemeTerrainPalette,
  type ThemeTerrainPalette,
  type ThemeTerrainPaletteKey,
} from '../lib/voxelThemes';

interface TerrainPaletteEditorProps {
  palette?: ThemeTerrainPalette | null;
  onChange: (key: ThemeTerrainPaletteKey, hex: string) => void;
  lang: LanguageMode;
  onReset?: () => void;
  compact?: boolean;
}

/**
 * Colour picker grid for the 10 theme terrain palette entries. Shared by the
 * theme editor's "Terrain Palette" tab and the fortress editor sidebar.
 */
export const TerrainPaletteEditor: React.FC<TerrainPaletteEditorProps> = ({
  palette,
  onChange,
  lang,
  onReset,
  compact = false,
}) => {
  const p = normalizeThemeTerrainPalette(palette);
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-[10px] text-[#B6A489] leading-snug">
          {lang === 'en'
            ? 'Terrain colours for the battlefield and the 30% reflectance ground bounce in path tracing.'
            : 'Warna terrain untuk medan perang dan pantulan ground (reflektansi 30%) di path tracing.'}
        </span>
        {onReset && (
          <button
            type="button"
            onClick={onReset}
            className="imperial-btn px-1.5 py-0.5 text-[10px] rounded-sm flex items-center gap-1 shrink-0"
          >
            <RotateCcw className="w-3 h-3" />
            <span>{lang === 'en' ? 'Reset Palette' : 'Reset Palet'}</span>
          </button>
        )}
      </div>
      <div
        className={
          compact
            ? 'grid grid-cols-1 gap-1'
            : 'grid grid-cols-1 sm:grid-cols-2 gap-1.5'
        }
      >
        {TERRAIN_PALETTE_FIELDS.map((field) => {
          const value = p[field.key];
          const label = lang === 'en' ? field.labelEn : field.labelId;
          return (
            <label
              key={field.key}
              className="imperial-inset rounded-sm px-1.5 py-1 flex items-center gap-1.5 border border-[var(--ui-border)]/70 cursor-pointer hover:border-[#D4A13E]/60"
              title={lang === 'en' ? `Pick ${label} colour` : `Pilih warna ${label}`}
            >
              <input
                type="color"
                value={value}
                onChange={(e) => onChange(field.key, e.target.value)}
                className="w-6 h-5 rounded-xs border border-black/40 bg-transparent p-0 cursor-pointer shrink-0"
                aria-label={label}
              />
              <span className="min-w-0 flex-1 truncate text-[10px] text-[#E8D9BE]">{label}</span>
              <span className="font-mono-num text-[9px] text-[#B6A489] uppercase">{value}</span>
            </label>
          );
        })}
      </div>
    </div>
  );
};

export default TerrainPaletteEditor;
