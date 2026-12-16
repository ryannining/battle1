import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Castle,
  CloudRain,
  CloudSnow,
  Crown,
  Dices,
  Globe,
  Moon,
  Mountain,
  Music,
  Play,
  Rocket,
  Shield,
  Sun,
  Sunrise,
  Sunset,
  Swords,
  Box,
  Wind,
} from 'lucide-react';
import { FortressEditorView } from './components/FortressEditorView';
import { VoxelGeneratorView } from './components/VoxelGeneratorView';
import { OfficerPortrait } from './components/HistoricalArt';
import { SiegeBattleView } from './components/SiegeBattleView';
import { CAMPAIGN_PACKS, GRAND_KINGDOM_PACK, MARS_WARS_PACK } from './data/campaigns';
import { buildContinuousLandscape } from './engine/landscapeGenerator';
import { generateSkirmishMap, randomSeedCode } from './engine/skirmishGenerator';
import { soundFX } from './lib/audio';
import {
  activateServerVoxelTheme,
  listServerVoxelThemes,
  type VoxelThemeSummary,
} from './lib/voxelThemes';
import type {
  BattleThemeId,
  FortressMapData,
  GameScreen,
  LanguageMode,
  ProjectileBlendMode,
  SkirmishBiome,
  SkirmishDifficulty,
  TimeOfDay,
  WeatherType,
} from './types/game';

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#1D1712] text-[#EDE0C8] flex items-center justify-center p-6">
          <div className="imperial-panel p-6 rounded-sm max-w-lg w-full space-y-3">
            <h2 className="font-display text-lg font-bold text-[#E6BA64]">
              Chronicle Interrupted
            </h2>
            <p className="text-xs text-[#C7B497] break-words">{this.state.message}</p>
            <button
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="imperial-btn-primary px-4 py-2 text-xs rounded-sm"
            >
              Restore Command
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const BIOME_OPTIONS: { id: SkirmishBiome; en: string; idLabel: string; desc: string }[] = [
  {
    id: 'river_valley',
    en: 'River Valley',
    idLabel: 'Lembah Sungai',
    desc: 'Winding central river, 3 bridges & fortified moats',
  },
  {
    id: 'highland_pass',
    en: 'Highland Pass',
    idLabel: 'Ngarai Bukit',
    desc: 'Flanking ridges & 2 chokepoint bridges',
  },
  {
    id: 'twin_plains',
    en: 'Twin Plains',
    idLabel: 'Dataran Kembar',
    desc: 'Open cavalry plains with sweeping assault lanes',
  },
];

const DIFFICULTY_OPTIONS: { id: SkirmishDifficulty; label: string }[] = [
  { id: 'normal', label: 'Normal' },
  { id: 'hard', label: 'Hard' },
  { id: 'legendary', label: 'Legendary' },
];

export default function App() {
  const [battleTheme, setBattleTheme] = useState<BattleThemeId>('three_kingdoms');
  const basePack =
    battleTheme === 'wars_on_mars'
      ? MARS_WARS_PACK
      : battleTheme === 'grand_kingdom'
        ? GRAND_KINGDOM_PACK
        : CAMPAIGN_PACKS[0];
  const [screen, setScreen] = useState<GameScreen>('TITLE_MENU');
  const [lang, setLang] = useState<LanguageMode>('id');
  const [musicMuted, setMusicMuted] = useState<boolean>(soundFX.musicMuted);

  // Offline Twin-Fortress Skirmish Configuration
  const [playerFactionId, setPlayerFactionId] = useState<string>('shu');
  const [enemyFactionId, setEnemyFactionId] = useState<string>('wei');
  const [biome, setBiome] = useState<SkirmishBiome>('river_valley');
  const [seed, setSeed] = useState<string>('GUAN-208');
  const [difficulty, setDifficulty] = useState<SkirmishDifficulty>('normal');
  const [weather, setWeather] = useState<WeatherType>('clear');
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('noon');
  const [projectileBlend, setProjectileBlend] = useState<ProjectileBlendMode>('additive');
  const [customBattleMap, setCustomBattleMap] = useState<FortressMapData | null>(null);
  const [voxelThemes, setVoxelThemes] = useState<VoxelThemeSummary[]>([
    { id: 'default', name: 'Default', updatedAt: 0, entryCount: 36, builtin: true },
  ]);
  const [activeVoxelThemeId, setActiveVoxelThemeId] = useState<string>('default');

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const generatedMap = useMemo(
    () => generateSkirmishMap(seed, biome, battleTheme),
    [seed, biome, battleTheme],
  );
  const activeMap = customBattleMap ?? generatedMap;

  const playerFaction =
    basePack.factions.find((f) => f.id === playerFactionId) ?? basePack.factions[0];
  const enemyFaction =
    basePack.factions.find((f) => f.id === enemyFactionId) ?? basePack.factions[1];

  const playerOfficers = useMemo(() => {
    const own = basePack.officers.filter((o) => o.factionId === playerFaction.id);
    return own.length > 0 ? own : basePack.officers.slice(0, 3);
  }, [basePack.officers, playerFaction.id]);

  useEffect(() => {
    if (screen !== 'TITLE_MENU') return;
    let cancelled = false;
    void listServerVoxelThemes()
      .then((res) => {
        if (cancelled) return;
        setVoxelThemes(res.themes);
        setActiveVoxelThemeId((prev) =>
          battleTheme === 'wars_on_mars'
            ? 'mars'
            : battleTheme === 'grand_kingdom'
              ? 'grand_kingdom'
              : prev !== 'default'
                ? prev
                : res.activeThemeId,
        );
      })
      .catch(() => { /* fallback to default */ });
    return () => {
      cancelled = true;
    };
  }, [screen]);

  // Live 2D Tactical Preview Canvas for the Auto-Generated Twin-Fortress Map & Towns
  useEffect(() => {
    if (screen !== 'TITLE_MENU') return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const landscape = buildContinuousLandscape(generatedMap);
    const hs = landscape.heightSize;
    const sx = w / hs;
    const sy = h / hs;

    // Render heightmap shading + rivers + roads + trenches
    for (let y = 0; y < hs; y++) {
      for (let x = 0; x < hs; x++) {
        const idx = y * hs + x;
        const elev = landscape.heightmap[idx];
        const mIdx = idx * 4;
        const water = landscape.terrainMasks[mIdx];
        const road = landscape.terrainMasks[mIdx + 1];
        const trench = landscape.terrainMasks[mIdx + 2];

        if (water > 55) {
          ctx.fillStyle = battleTheme === 'wars_on_mars' ? '#245873' : '#336C80';
        } else if (trench > 75) {
          ctx.fillStyle = battleTheme === 'wars_on_mars' ? '#4A2419' : '#4B3725';
        } else if (road > 75) {
          ctx.fillStyle = battleTheme === 'wars_on_mars' ? '#6D4337' : '#9D8C6D';
        } else {
          const shade = Math.max(0, Math.min(1, elev / 26));
          if (battleTheme === 'wars_on_mars') {
            const r = Math.round(135 + shade * 55);
            const g = Math.round(56 + shade * 30);
            const b = Math.round(36 + shade * 18);
            ctx.fillStyle = `rgb(${r},${g},${b})`;
          } else {
            const r = Math.round(92 + shade * 48);
            const g = Math.round(88 + shade * 40);
            const b = Math.round(54 + shade * 26);
            ctx.fillStyle = `rgb(${r},${g},${b})`;
          }
        }
        ctx.fillRect(x * sx, y * sy, Math.ceil(sx), Math.ceil(sy));
      }
    }

    // Draw Twin Fortress territories (dynamic worldSize)
    const ws = landscape.worldSize;
    const [pTown, eTown] = landscape.townBounds;
    if (pTown) {
      ctx.fillStyle = 'rgba(184, 58, 42, 0.25)';
      ctx.strokeStyle = '#E6BA64';
      ctx.lineWidth = 2;
      ctx.fillRect(
        (pTown.minX / ws) * w,
        (pTown.minY / ws) * h,
        ((pTown.maxX - pTown.minX) / ws) * w,
        ((pTown.maxY - pTown.minY) / ws) * h,
      );
      ctx.strokeRect(
        (pTown.minX / ws) * w,
        (pTown.minY / ws) * h,
        ((pTown.maxX - pTown.minX) / ws) * w,
        ((pTown.maxY - pTown.minY) / ws) * h,
      );
    }
    if (eTown) {
      ctx.fillStyle = 'rgba(43, 76, 126, 0.28)';
      ctx.strokeStyle = '#6FA5F2';
      ctx.lineWidth = 2;
      ctx.fillRect(
        (eTown.minX / ws) * w,
        (eTown.minY / ws) * h,
        ((eTown.maxX - eTown.minX) / ws) * w,
        ((eTown.maxY - eTown.minY) / ws) * h,
      );
      ctx.strokeRect(
        (eTown.minX / ws) * w,
        (eTown.minY / ws) * h,
        ((eTown.maxX - eTown.minX) / ws) * w,
        ((eTown.maxY - eTown.minY) / ws) * h,
      );
    }

    // Draw Structures (Walls, Gates, Bridges, Rice Paddies, Randomized Town Districts)
    for (const st of generatedMap.placedStructures ?? []) {
      const px = (st.x / ws) * w;
      const py = (st.y / ws) * h;
      if (st.type === 'bridge') {
        ctx.fillStyle = '#D9C8A6';
        ctx.fillRect(px - 4, py - 4, 8, 8);
      } else if (st.type === 'rice_paddy') {
        ctx.fillStyle = '#68C25D';
        ctx.fillRect(px - 3.5, py - 3.5, 7, 7);
      } else if (st.type === 'palace') {
        ctx.fillStyle = st.ownerSide === 'attacker' ? '#F2C14E' : '#80B8FF';
        ctx.fillRect(px - 5, py - 5, 10, 10);
      } else if (st.type === 'gatehouse' || st.type === 'watchtower') {
        ctx.fillStyle = st.ownerSide === 'attacker' ? '#E0644B' : '#5E92E0';
        ctx.fillRect(px - 3, py - 3, 6, 6);
      } else {
        ctx.fillStyle = '#C9BDA5';
        ctx.fillRect(px - 2, py - 2, 4, 4);
      }
    }

    // Labels
    ctx.font = 'bold 11px sans-serif';
    if (pTown) {
      ctx.fillStyle = '#F5DFAD';
      ctx.fillText(
        `${playerFaction.hanzi} YOUR FORTRESS`,
        (pTown.minX / ws) * w,
        (pTown.minY / ws) * h - 6,
      );
    }
    if (eTown) {
      ctx.fillStyle = '#B8D5FF';
      ctx.fillText(
        `${enemyFaction.hanzi} ENEMY FORTRESS`,
        (eTown.minX / ws) * w,
        (eTown.minY / ws) * h - 6,
      );
    }
  }, [generatedMap, screen, playerFaction.hanzi, enemyFaction.hanzi, battleTheme]);

  const handleSelectBattleTheme = (nextTheme: BattleThemeId) => {
    setBattleTheme(nextTheme);
    const nextPack =
      nextTheme === 'wars_on_mars'
        ? MARS_WARS_PACK
        : nextTheme === 'grand_kingdom'
          ? GRAND_KINGDOM_PACK
          : CAMPAIGN_PACKS[0];
    setPlayerFactionId(nextPack.factions[0].id);
    setEnemyFactionId(nextPack.factions[1].id);
    if (nextTheme === 'wars_on_mars') {
      setActiveVoxelThemeId('mars');
      void activateServerVoxelTheme('mars').catch(() => {});
    } else if (nextTheme === 'grand_kingdom') {
      setActiveVoxelThemeId('grand_kingdom');
      void activateServerVoxelTheme('grand_kingdom').catch(() => {});
    } else if (activeVoxelThemeId === 'mars' || activeVoxelThemeId === 'grand_kingdom') {
      setActiveVoxelThemeId('default');
      void activateServerVoxelTheme('default').catch(() => {});
    }
    soundFX.playClick();
    soundFX.playMusic(
      nextTheme === 'wars_on_mars'
        ? 'menu_mars'
        : nextTheme === 'grand_kingdom'
          ? 'menu_grand_kingdom'
          : 'menu_three_kingdoms',
    );
  };

  const handleRandomize = () => {
    setCustomBattleMap(null);
    setSeed(randomSeedCode());
    soundFX.playClick();
  };

  return (
    <AppErrorBoundary>
      <div className="w-screen h-screen overflow-hidden bg-[#1D1712] text-[#EDE0C8]">
        {/* 1. OFFLINE TWIN-FORTRESS SKIRMISH SETUP */}
        {screen === 'TITLE_MENU' && (
          <div className="relative w-full h-full flex flex-col justify-between p-5 bg-[#1A130D] overflow-y-auto">
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'radial-gradient(circle at 22% 24%, rgba(162, 58, 36, 0.22), transparent 48%), radial-gradient(circle at 78% 72%, rgba(52, 92, 146, 0.22), transparent 50%), linear-gradient(180deg, rgba(22,16,11,0.92) 0%, rgba(28,20,14,0.86) 50%, rgba(18,13,9,0.96) 100%)',
              }}
            />

            {/* Header */}
            <header className="relative z-10 flex items-center justify-between gap-4 border-b border-[#594126] pb-3">
              <div className="flex items-center gap-3">
                <span
                  className={`w-9 h-9 flex items-center justify-center rounded-sm border font-display text-lg font-bold ${
                    battleTheme === 'wars_on_mars'
                      ? 'bg-[#6B1C16] border-[#F97316] text-[#FDE68A]'
                      : battleTheme === 'grand_kingdom'
                        ? 'bg-[#5E1A14] border-[#F5C451] text-[#FEF08A]'
                        : 'bg-[#78261E] border-[#E6BA64] text-[#F5DFAD]'
                  }`}
                >
                  {battleTheme === 'wars_on_mars' ? '火' : battleTheme === 'grand_kingdom' ? '皇' : '漢'}
                </span>
                <div>
                  <h1 className="font-display text-xl font-bold text-[#F5DFAD]">
                    {battleTheme === 'wars_on_mars'
                      ? 'Wars on Mars: Red Frontier Skirmish'
                      : battleTheme === 'grand_kingdom'
                        ? 'Grand Dynasty: Imperial Siege'
                        : 'Three Kingdoms: Twin-Fortress Skirmish'}
                  </h1>
                  <p className="text-xs text-[#B6A489]">
                    {battleTheme === 'wars_on_mars'
                      ? lang === 'en'
                        ? '2189 AD · Martian Regolith · Laser Riflemen & Plasma Mortars · SNES MIDI Synth'
                        : '2189 M · Medan Mars · Pasukan Senapan Laser & Mortir Plasma · Musik SNES MIDI'
                      : battleTheme === 'grand_kingdom'
                        ? lang === 'en'
                          ? '190 AD · Double-Ringed Imperial Citadels, Winding Rivers & Dense Forests · SNES MIDI'
                          : '190 M · Benteng Agung Berlapis, Sungai Meliuk & Hutan Lebat · Musik SNES MIDI'
                        : lang === 'en'
                          ? 'Offline 2.5D Isometric Skirmish RTS · Auto-Generated Maps & Towns · SNES MIDI Synth'
                          : 'Skirmish 2 Benteng Offline 2.5D · Peta & Kota Otomatis · Musik SNES MIDI'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    const nextMuted = !soundFX.musicMuted;
                    soundFX.musicMuted = nextMuted;
                    setMusicMuted(nextMuted);
                    if (!nextMuted) {
                      soundFX.playMusic(
                        battleTheme === 'wars_on_mars'
                          ? 'menu_mars'
                          : battleTheme === 'grand_kingdom'
                            ? 'menu_grand_kingdom'
                            : 'menu_three_kingdoms',
                      );
                    }
                  }}
                  className={`imperial-btn px-2.5 py-1.5 text-xs rounded-sm flex items-center gap-1.5 ${
                    musicMuted ? 'opacity-60' : 'text-[#E6BA64]'
                  }`}
                  title={lang === 'id' ? 'Musik SNES MIDI' : 'SNES MIDI Music'}
                >
                  <Music className="w-3.5 h-3.5" />
                  <span>{musicMuted ? 'BGM Off' : 'SNES MIDI'}</span>
                </button>
                <button
                  onClick={() => setLang((l) => (l === 'id' ? 'en' : 'id'))}
                  className="imperial-btn px-3 py-1.5 text-xs rounded-sm flex items-center gap-1.5"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Bahasa: ID' : 'Lang: EN'}</span>
                </button>
                <button
                  onClick={() => {
                    setCustomBattleMap(null);
                    setScreen('FORTRESS_EDITOR');
                  }}
                  className="imperial-btn px-3 py-1.5 text-xs rounded-sm flex items-center gap-1.5"
                >
                  <Castle className="w-3.5 h-3.5 text-[#D4A13E]" />
                  <span>{lang === 'id' ? 'Editor Peta (Offline)' : 'Offline Map Editor'}</span>
                </button>
                <button
                  onClick={() => {
                    soundFX.playClick();
                    setScreen('VOXEL_GENERATOR');
                  }}
                  className="imperial-btn px-3 py-1.5 text-xs rounded-sm flex items-center gap-1.5"
                >
                  <Box className="w-3.5 h-3.5 text-[#D4A13E]" />
                  <span>{lang === 'id' ? 'Voxel Generator' : 'Voxel Generator'}</span>
                </button>
              </div>
            </header>

            {/* Main Skirmish Setup Grid */}
            <main className="relative z-10 max-w-6xl w-full mx-auto grid grid-cols-12 gap-5 my-auto py-4">
              {/* Left 7 Cols: Theme, Factions, Biome, Environment, Difficulty */}
              <section className="col-span-12 lg:col-span-7 imperial-panel p-5 rounded-sm space-y-4">
                {/* Battle Theme Switcher */}
                <div className="grid grid-cols-3 gap-2 pb-2 border-b border-[#47331F]">
                  <button
                    onClick={() => handleSelectBattleTheme('three_kingdoms')}
                    className={`p-2 rounded-sm border text-left transition-colors flex items-center gap-2.5 ${
                      battleTheme === 'three_kingdoms'
                        ? 'bg-[#3D2918] border-[#E6BA64]'
                        : 'bg-[#1D150F] border-[#4A3622] hover:border-[#8C6A3F]'
                    }`}
                  >
                    <Swords className="w-4 h-4 text-[#E6BA64] shrink-0" />
                    <div>
                      <div className="font-display text-xs font-bold text-[#F5DFAD]">
                        Three Kingdoms
                      </div>
                      <div className="text-[10px] text-[#B6A489]">
                        {lang === 'id' ? 'Klasik · Pemanah & Trebuchet' : 'Classic · Archers & Trebuchets'}
                      </div>
                    </div>
                  </button>
                  <button
                    onClick={() => handleSelectBattleTheme('wars_on_mars')}
                    className={`p-2 rounded-sm border text-left transition-colors flex items-center gap-2.5 ${
                      battleTheme === 'wars_on_mars'
                        ? 'bg-[#421C16] border-[#F97316]'
                        : 'bg-[#1D150F] border-[#4A3622] hover:border-[#8C6A3F]'
                    }`}
                  >
                    <Rocket className="w-4 h-4 text-[#38BDF8] shrink-0" />
                    <div>
                      <div className="font-display text-xs font-bold text-[#FDBA74]">
                        Wars on Mars
                      </div>
                      <div className="text-[10px] text-[#FCA5A5]">
                        {lang === 'id' ? 'Tema Baru · Senapan Laser & Plasma' : 'New Theme · Laser Rifles & Plasma'}
                      </div>
                    </div>
                  </button>
                  <button
                    onClick={() => handleSelectBattleTheme('grand_kingdom')}
                    className={`p-2 rounded-sm border text-left transition-colors flex items-center gap-2.5 ${
                      battleTheme === 'grand_kingdom'
                        ? 'bg-[#452414] border-[#F5C451]'
                        : 'bg-[#1D150F] border-[#4A3622] hover:border-[#8C6A3F]'
                    }`}
                  >
                    <Crown className="w-4 h-4 text-[#F5C451] shrink-0" />
                    <div>
                      <div className="font-display text-xs font-bold text-[#FEF08A]">
                        {lang === 'id' ? 'Kerajaan Epik' : 'Grand Dynasty'}
                      </div>
                      <div className="text-[10px] text-[#E6C98A]">
                        {lang === 'id' ? 'Benteng Berlapis · Hutan & Sungai' : 'Double Citadel · Lush & Epic'}
                      </div>
                    </div>
                  </button>
                </div>

                {/* Factions */}
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <div className="font-display text-xs font-bold text-[#E6BA64] uppercase tracking-wide flex items-center gap-1.5">
                      <Shield className="w-3.5 h-3.5" />
                      <span>{lang === 'id' ? 'Benteng Anda (Kiri)' : 'Your Fortress (Left)'}</span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {basePack.factions.map((fac) => {
                        const ruler = basePack.officers.find((o) => o.id === fac.rulerOfficerId);
                        const selected = playerFactionId === fac.id;
                        return (
                          <button
                            key={fac.id}
                            onClick={() => {
                              setPlayerFactionId(fac.id);
                              if (enemyFactionId === fac.id) {
                                const other = basePack.factions.find((f) => f.id !== fac.id);
                                if (other) setEnemyFactionId(other.id);
                              }
                            }}
                            className={`p-2 rounded-sm border text-left transition-colors ${
                              selected
                                ? 'bg-[#3D2918] border-[#E6BA64]'
                                : 'bg-[#1D150F] border-[#4A3622] hover:border-[#8C6A3F]'
                            }`}
                          >
                            <div className="flex items-center gap-1.5">
                              {ruler && <OfficerPortrait officer={ruler} size={32} />}
                              <div className="min-w-0">
                                <div className="font-display text-xs font-bold text-[#F5DFAD]">
                                  {fac.hanzi} {fac.name}
                                </div>
                                <div className="text-[10px] text-[#B6A489] truncate">{ruler?.name}</div>
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="font-display text-xs font-bold text-[#7FB2F5] uppercase tracking-wide flex items-center gap-1.5">
                      <Swords className="w-3.5 h-3.5" />
                      <span>{lang === 'id' ? 'Benteng AI Musuh (Kanan)' : 'Enemy AI Fortress (Right)'}</span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {basePack.factions.map((fac) => {
                        const ruler = basePack.officers.find((o) => o.id === fac.rulerOfficerId);
                        const selected = enemyFactionId === fac.id;
                        return (
                          <button
                            key={fac.id}
                            onClick={() => setEnemyFactionId(fac.id)}
                            className={`p-2 rounded-sm border text-left transition-colors ${
                              selected
                                ? 'bg-[#1D2E47] border-[#6FA5F2]'
                                : 'bg-[#1D150F] border-[#4A3622] hover:border-[#6C88B2]'
                            }`}
                          >
                            <div className="flex items-center gap-1.5">
                              {ruler && <OfficerPortrait officer={ruler} size={32} />}
                              <div className="min-w-0">
                                <div className="font-display text-xs font-bold text-[#E6F0FF]">
                                  {fac.hanzi} {fac.name}
                                </div>
                                <div className="text-[10px] text-[#9BB4D6] truncate">{ruler?.name}</div>
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Auto-Generated Map Biome */}
                <div className="space-y-2 border-t border-[#47331F] pt-3">
                  <div className="font-display text-xs font-bold text-[#F5DFAD] flex items-center gap-1.5">
                    <Mountain className="w-3.5 h-3.5 text-[#D4A13E]" />
                    <span>{lang === 'id' ? 'Tipe Medan Otomatis (Heightmap + Spline)' : 'Procedural Battlefield Biome'}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {BIOME_OPTIONS.map((b) => (
                      <button
                        key={b.id}
                        onClick={() => {
                          setCustomBattleMap(null);
                          setBiome(b.id);
                        }}
                        className={`p-2.5 rounded-sm border text-left transition-colors ${
                          biome === b.id
                            ? 'bg-[#3A291A] border-[#E6BA64]'
                            : 'bg-[#1D150F] border-[#4A3622] hover:border-[#8C6A3F]'
                        }`}
                      >
                        <div className="font-display text-xs font-bold text-[#F5DFAD]">
                          {lang === 'id' ? b.idLabel : b.en}
                        </div>
                        <div className="text-[11px] text-[#B6A489] mt-0.5 leading-snug">{b.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Weather, Time of Day & AI Difficulty */}
                <div className="grid grid-cols-3 gap-3 border-t border-[#47331F] pt-3">
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold text-[#D6C5AA]">
                      {lang === 'id' ? 'Cuaca' : 'Weather'}
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {(
                        [
                          ['clear', Sun, 'Clear'],
                          ['rain', CloudRain, 'Rain'],
                          ['fog', Wind, 'Fog'],
                          ['snow', CloudSnow, 'Snow'],
                        ] as const
                      ).map(([wId, Icon, label]) => (
                        <button
                          key={wId}
                          onClick={() => setWeather(wId)}
                          className={`px-2 py-1 text-[11px] rounded-sm flex items-center gap-1 ${
                            weather === wId ? 'imperial-btn-primary' : 'imperial-btn'
                          }`}
                        >
                          <Icon className="w-3 h-3" />
                          <span>{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold text-[#D6C5AA]">
                      {lang === 'id' ? 'Waktu' : 'Time of Day'}
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {(
                        [
                          ['dawn', Sunrise, 'Dawn'],
                          ['noon', Sun, 'Noon'],
                          ['dusk', Sunset, 'Dusk'],
                          ['night', Moon, 'Night'],
                        ] as const
                      ).map(([tId, Icon, label]) => (
                        <button
                          key={tId}
                          onClick={() => setTimeOfDay(tId)}
                          className={`px-2 py-1 text-[11px] rounded-sm flex items-center gap-1 ${
                            timeOfDay === tId ? 'imperial-btn-primary' : 'imperial-btn'
                          }`}
                        >
                          <Icon className="w-3 h-3" />
                          <span>{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold text-[#D6C5AA]">
                      {lang === 'id' ? 'Tingkat AI Musuh' : 'AI Difficulty'}
                    </div>
                    <div className="grid grid-cols-1 gap-1">
                      {DIFFICULTY_OPTIONS.map((d) => (
                        <button
                          key={d.id}
                          onClick={() => setDifficulty(d.id)}
                          className={`px-2 py-1 text-[11px] rounded-sm text-left ${
                            difficulty === d.id ? 'imperial-btn-primary' : 'imperial-btn'
                          }`}
                        >
                          {d.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Server Voxel Theme Selector & Primary Launch Action */}
                <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#47331F] flex-wrap">
                  <div className="flex items-center gap-2">
                    <Box className="w-3.5 h-3.5 text-[#D4A13E]" />
                    <span className="text-[11px] font-bold text-[#D6C5AA]">
                      {lang === 'id' ? 'Tema Voxel:' : 'Voxel Theme:'}
                    </span>
                    <select
                      value={activeVoxelThemeId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setActiveVoxelThemeId(nextId);
                        void activateServerVoxelTheme(nextId).catch(() => { /* ignore */ });
                      }}
                      className="imperial-inset px-2.5 py-1 text-xs rounded-sm text-[#F5DFAD]"
                    >
                      {voxelThemes.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({t.id === 'default' && t.entryCount === 0 ? 'builtin' : `${t.entryCount} aset`})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold text-[#D6C5AA]">
                      {lang === 'id' ? 'Blend Proyektil:' : 'Projectile Blend:'}
                    </span>
                    <select
                      value={projectileBlend}
                      onChange={(e) => setProjectileBlend(e.target.value as ProjectileBlendMode)}
                      className="imperial-inset px-2 py-1 text-xs rounded-sm text-[#F5DFAD]"
                    >
                      <option value="additive">Additive (Glow)</option>
                      <option value="normal">Normal</option>
                      <option value="subtract">Subtract</option>
                    </select>
                  </div>
                </div>

                {/* Primary Launch Action */}
                <div className="flex items-center gap-3 pt-2 border-t border-[#47331F]">
                  <button
                    onClick={() => {
                      setCustomBattleMap(null);
                      soundFX.playHorn();
                      setScreen('SIEGE_BATTLE');
                    }}
                    className="imperial-btn-primary px-6 py-2.5 text-sm rounded-sm flex items-center gap-2 font-display font-bold"
                  >
                    <Play className="w-4 h-4" />
                    <span>
                      {lang === 'id' ? 'Mulai Skirmish 2 Benteng' : 'Start Twin-Fortress Skirmish'}
                    </span>
                  </button>
                  <div className="text-[11px] text-[#B6A489] leading-snug">
                    {lang === 'id'
                      ? 'Rekrut pasukan dari Barracks/Forge, hancurkan Istana musuh, & perbaiki benteng saat aman.'
                      : 'Recruit troops from Barracks/Forge, destroy enemy Palace, and repair walls when clear.'}
                  </div>
                </div>
              </section>

              {/* Right 5 Cols: Seed Control + Live Auto-Generated Map & Towns Preview */}
              <section className="col-span-12 lg:col-span-5 imperial-panel p-4 rounded-sm flex flex-col justify-between gap-3">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-sm font-bold text-[#F5DFAD]">
                      {lang === 'id' ? 'Pratinjau Peta & Kota Otomatis' : 'Auto-Generated Map & Towns'}
                    </h2>
                    <button
                      onClick={handleRandomize}
                      className="imperial-btn-primary px-2.5 py-1 text-xs rounded-sm flex items-center gap-1.5"
                    >
                      <Dices className="w-3.5 h-3.5" />
                      <span>{lang === 'id' ? 'Acak Peta & Kota' : 'Randomize'}</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <label className="text-xs text-[#B6A489] shrink-0">Seed:</label>
                    <input
                      type="text"
                      value={seed}
                      maxLength={24}
                      onChange={(e) => {
                        setCustomBattleMap(null);
                        setSeed(e.target.value.toUpperCase());
                      }}
                      className="flex-1 imperial-inset px-2.5 py-1 text-xs font-mono-num text-[#F5DFAD] rounded-sm"
                    />
                  </div>

                  <div className="imperial-inset p-1.5 rounded-sm">
                    <canvas
                      ref={previewCanvasRef}
                      width={340}
                      height={260}
                      className="w-full h-[250px] block pixel-canvas"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-[11px] text-[#C7B497] border-t border-[#47331F] pt-2.5">
                  <div>
                    <div className="text-[#E6BA64] font-bold">
                      {generatedMap.worldSize ?? 1600}×{generatedMap.worldSize ?? 1600}
                    </div>
                    <div>{lang === 'id' ? 'Skala Lembah Luas' : 'Grand Valley Map'}</div>
                  </div>
                  <div>
                    <div className="text-[#7EE092] font-bold">
                      {(generatedMap.placedStructures ?? []).filter((s) => s.type === 'rice_paddy').length}
                    </div>
                    <div>{lang === 'id' ? 'Petak Persawahan' : 'Rice Paddies'}</div>
                  </div>
                  <div>
                    <div className="text-[#7FB2F5] font-bold">
                      {(generatedMap.placedStructures ?? []).filter((s) => s.type === 'bridge').length}
                    </div>
                    <div>{lang === 'id' ? 'Jembatan Sungai' : 'Bridges'}</div>
                  </div>
                </div>
              </section>
            </main>

            <footer className="relative z-10 text-center text-[11px] text-[#8F7C62]">
              WebGL 2.5D Isometric Heightmap & Spline Engine · 4-Angle Micro-Scale Troops · Offline Skirmish AI
            </footer>
          </div>
        )}

        {/* 2. REAL-TIME TWIN-FORTRESS SKIRMISH RTS */}
        {screen === 'SIEGE_BATTLE' && (
          <SiegeBattleView
            map={activeMap}
            playerColor={playerFaction.color}
            enemyColor={enemyFaction.color}
            playerHanzi={playerFaction.hanzi}
            enemyHanzi={enemyFaction.hanzi}
            officers={playerOfficers}
            difficulty={difficulty}
            initialWeather={weather}
            initialTime={timeOfDay}
            voxelThemeId={activeVoxelThemeId}
            battleTheme={battleTheme}
            initialProjectileBlend={projectileBlend}
            lang={lang}
            onExitBattle={() => {
              soundFX.stopMusic();
              setScreen('TITLE_MENU');
            }}
          />
        )}

        {/* 3. OFFLINE FORTRESS & MAP EDITOR */}
        {screen === 'FORTRESS_EDITOR' && (
          <FortressEditorView
            initialMap={activeMap}
            lang={lang}
            voxelThemeId={activeVoxelThemeId}
            onTestBattle={(editedMap) => {
              setCustomBattleMap(editedMap);
              setScreen('SIEGE_BATTLE');
            }}
            onBack={() => setScreen('TITLE_MENU')}
          />
        )}

        {/* 4. VOXEL ASSET GENERATOR (AI CHAT -> SPECIMEN -> BAKE SPRITE) */}
        {screen === 'VOXEL_GENERATOR' && (
          <VoxelGeneratorView
            lang={lang}
            initialThemeId={activeVoxelThemeId}
            onThemeChanged={setActiveVoxelThemeId}
            onBack={() => setScreen('TITLE_MENU')}
          />
        )}
      </div>
    </AppErrorBoundary>
  );
}
