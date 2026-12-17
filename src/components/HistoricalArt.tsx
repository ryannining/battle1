import React, { useMemo } from 'react';
import { renderVoxelPortraitDataUrl } from '../lib/voxelPortrait';
import type { CityData, FactionData, Officer } from '../types/game';
import type { VoxelBakeSettings, VoxelCharacter } from '../types/voxel';

interface PortraitProps {
  officer: Officer;
  size?: number;
  className?: string;
  voxelCharacter?: VoxelCharacter | null;
  bakeSettings?: Partial<VoxelBakeSettings>;
  accentColor?: string;
}

export const OfficerPortrait: React.FC<PortraitProps> = ({
  officer,
  size = 72,
  className = '',
  voxelCharacter,
  bakeSettings,
  accentColor,
}) => {
  const p = officer.portraitPalette;
  const effectiveVoxel = voxelCharacter ?? officer.voxelCharacter ?? null;
  const voxelUrl = useMemo(() => {
    if (!effectiveVoxel) return null;
    return renderVoxelPortraitDataUrl(effectiveVoxel, {
      size,
      bakeSettings,
    });
  }, [effectiveVoxel, size, bakeSettings]);

  if (voxelUrl) {
    const tint = accentColor ?? p.robe ?? '#D4A13E';
    return (
      <div
        style={{
          width: size,
          height: size,
          background: `radial-gradient(circle at 50% 42%, ${tint}44 0%, #241A13 72%, #140E09 100%)`,
        }}
        className={`shrink-0 rounded-sm border border-[#7A5C38] overflow-hidden flex items-center justify-center relative ${className}`}
        aria-label={officer.name}
        title={officer.name}
      >
        <img
          src={voxelUrl}
          alt={officer.name}
          width={size}
          height={size}
          style={{ imageRendering: 'pixelated' }}
          className="w-full h-full object-contain block select-none pointer-events-none"
        />
      </div>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={`shrink-0 rounded-sm border border-[#7A5C38] bg-[#241A13] ${className}`}
      aria-label={officer.name}
    >
      <defs>
        <linearGradient id={`bg-${officer.id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3B2B1D" />
          <stop offset="100%" stopColor="#1A120B" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" fill={`url(#bg-${officer.id})`} />
      {/* Subtle aura halo */}
      <circle cx="32" cy="28" r="22" fill={p.trim} fillOpacity="0.08" />

      {/* Shoulders & Silk Robe / Armor */}
      <path d="M10 64 C12 46, 20 42, 32 42 C44 42, 52 46, 54 64 Z" fill={p.robe} />
      <path d="M16 64 L22 44 L32 52 L42 44 L48 64 Z" fill={p.armor} />
      {/* Gold/Bronze Collar Trim */}
      <path d="M22 44 L32 54 L42 44" fill="none" stroke={p.trim} strokeWidth="2.2" />
      <circle cx="23" cy="52" r="2.2" fill={p.trim} />
      <circle cx="41" cy="52" r="2.2" fill={p.trim} />

      {/* Neck & Face */}
      <rect x="27" y="34" width="10" height="10" fill={p.skin} />
      <path d="M21 22 C21 15, 43 15, 43 22 L43 32 C43 39, 38 43, 32 43 C26 43, 21 39, 21 32 Z" fill={p.skin} />

      {/* Ears */}
      <ellipse cx="20.5" cy="29" rx="2" ry="4" fill={p.skin} />
      <ellipse cx="43.5" cy="29" rx="2" ry="4" fill={p.skin} />

      {/* Eyes & Brows */}
      <path d="M24 25 L29 26.5" stroke="#1F1610" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M40 25 L35 26.5" stroke="#1F1610" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="27" cy="28.5" r="1.3" fill="#1A120C" />
      <circle cx="37" cy="28.5" r="1.3" fill="#1A120C" />

      {/* Nose & Mouth */}
      <path d="M32 27 L31 33 L33 33" fill="none" stroke="#8C6245" strokeWidth="1.1" />
      <path d="M28.5 36.5 Q32 37.5 35.5 36.5" fill="none" stroke="#784B35" strokeWidth="1.3" />

      {/* Beard */}
      {p.beard === 'long' && (
        <path d="M25 36 Q24 48 32 58 Q40 48 39 36 Q35 38 32 38 Q29 38 25 36 Z" fill="#231D1A" />
      )}
      {p.beard === 'full' && (
        <path d="M22 33 Q22 46 32 48 Q42 46 42 33 Q37 37 32 37 Q27 37 22 33 Z" fill="#1E1815" />
      )}
      {p.beard === 'goatee' && (
        <path d="M28 38 Q32 46 36 38 Q32 41 28 38 Z" fill="#241E1B" />
      )}

      {/* Headgear */}
      {p.headgear === 'crown' && (
        <g>
          <path d="M20 20 L22 10 L42 10 L44 20 Z" fill="#2B1F17" stroke={p.trim} strokeWidth="1.2" />
          <rect x="19" y="18" width="26" height="3.5" fill={p.trim} />
          <circle cx="32" cy="14" r="2.2" fill="#E6B84C" />
        </g>
      )}
      {p.headgear === 'helmet' && (
        <g>
          <path d="M19 23 C19 10, 45 10, 45 23 Z" fill={p.armor} stroke={p.trim} strokeWidth="1.3" />
          <path d="M31 7 L33 7 L34 15 L30 15 Z" fill="#B8332A" />
          <rect x="20" y="20" width="24" height="3" fill={p.trim} />
        </g>
      )}
      {p.headgear === 'scholar' && (
        <g>
          <path d="M21 21 L22 9 L42 9 L43 21 Z" fill={p.robe} stroke={p.trim} strokeWidth="1.2" />
          <rect x="26" y="7" width="12" height="4" fill="#1F2421" />
          <line x1="21" y1="18" x2="43" y2="18" stroke={p.trim} strokeWidth="1.4" />
        </g>
      )}
      {p.headgear === 'bandana' && (
        <g>
          <path d="M20 22 C20 14, 44 14, 44 22 Z" fill="#9E2A22" />
          <rect x="20" y="19" width="24" height="3" fill="#D9A343" />
        </g>
      )}
      {p.headgear === 'plume' && (
        <g>
          <path d="M20 22 C20 11, 44 11, 44 22 Z" fill={p.armor} stroke={p.trim} strokeWidth="1.2" />
          <path d="M32 12 Q42 3 49 10 Q41 12 34 15 Z" fill="#C93B2B" />
          <rect x="20" y="19" width="24" height="3" fill={p.trim} />
        </g>
      )}
    </svg>
  );
};

interface ChinaMapProps {
  cities: CityData[];
  factions: FactionData[];
  activeCityId: string;
  onSelectCity: (cityId: string) => void;
}

export const ChinaCampaignMap: React.FC<ChinaMapProps> = ({
  cities,
  factions,
  activeCityId,
  onSelectCity,
}) => {
  const factionColor = (fid: string) =>
    factions.find((f) => f.id === fid)?.color ?? '#7A5C38';

  return (
    <div className="relative w-full h-full imperial-inset overflow-hidden rounded-sm">
      <svg viewBox="0 0 200 150" className="w-full h-full">
        {/* Parchment ocean & land backdrop */}
        <rect width="200" height="150" fill="#2A2218" />
        {/* Stylized Ancient China continent */}
        <path
          d="M25,22 L70,15 L125,18 L168,28 L175,55 L162,88 L145,118 L112,130 L68,125 L35,105 L20,75 L18,45 Z"
          fill="#4A4131"
          stroke="#7A5C38"
          strokeWidth="1.5"
        />
        {/* Faction territory washes */}
        <ellipse cx="64" cy="84" rx="34" ry="26" fill="#2E6F40" fillOpacity="0.32" />
        <ellipse cx="106" cy="48" rx="44" ry="24" fill="#2B4C7E" fillOpacity="0.32" />
        <ellipse cx="136" cy="86" rx="32" ry="26" fill="#9B2C2C" fillOpacity="0.32" />

        {/* Yellow River & Yangtze River */}
        <path
          d="M36,44 Q72,38 96,49 T154,43"
          fill="none"
          stroke="#4F798F"
          strokeWidth="2.2"
          strokeOpacity="0.75"
        />
        <path
          d="M28,82 Q70,74 108,82 T164,78"
          fill="none"
          stroke="#4F798F"
          strokeWidth="2.6"
          strokeOpacity="0.85"
        />

        {/* Faction territory labels */}
        <text x="52" y="102" fill="#A6D9AE" fontSize="9" fontWeight="700" fontFamily="Cinzel">
          Shu
        </text>
        <text x="102" y="42" fill="#A3C2EB" fontSize="9" fontWeight="700" fontFamily="Cinzel">
          Wei
        </text>
        <text x="132" y="102" fill="#E8A5A5" fontSize="9" fontWeight="700" fontFamily="Cinzel">
          Wu
        </text>

        {/* Interactive City Nodes */}
        {cities.map((city) => {
          const cx = city.mapX * 2;
          const cy = city.mapY * 1.5;
          const isActive = city.id === activeCityId;
          const color = factionColor(city.factionId);
          return (
            <g
              key={city.id}
              onClick={() => onSelectCity(city.id)}
              className="cursor-pointer"
            >
              {isActive && (
                <circle
                  cx={cx}
                  cy={cy}
                  r="8"
                  fill="none"
                  stroke="#E6BA64"
                  strokeWidth="1.4"
                />
              )}
              <rect
                x={cx - 4}
                y={cy - 4}
                width="8"
                height="8"
                fill={color}
                stroke="#EDE0C8"
                strokeWidth="1"
              />
              <text
                x={cx}
                y={cy - 7}
                textAnchor="middle"
                fill={isActive ? '#F5D27D' : '#EDE0C8'}
                fontSize="6.5"
                fontWeight="600"
              >
                {city.name}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};
