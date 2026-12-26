import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Coins,
  Crosshair,
  Flame,
  Gauge,
  Play,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import { UNIT_DEFINITIONS } from '../data/campaigns';
import {
  calcBallisticProjectile,
  estimateBalancedRecruitCost,
  getBaseRecruitOption,
  getBaseUnitStats,
  resolveUnitProjectileSpec,
  unitReloadSeconds,
  type SkirmishRecruitOption,
} from '../engine/siegeEngine';
import { soundFX } from '../lib/audio';
import type { PixelSpriteAtlas } from '../engine/spriteAtlas';
import type { ThemeUnitStats, ThemeUnitStatsEntry, VoxelThemeTextConfig } from '../lib/voxelThemes';
import type {
  BattleThemeId,
  FactionSide,
  LanguageMode,
  ProjectileBlendMode,
  ProjectileShape,
  UnitAttackSfxId,
  UnitImpactFxSpec,
  UnitProjectileSpec,
  UnitTypeId,
} from '../types/game';
import { QueueUnitPortrait, RECRUIT_ICONS } from './SiegeBattleView';

export const ATTACK_SFX_OPTIONS: { id: UnitAttackSfxId; labelId: string; labelEn: string }[] = [
  { id: 'auto', labelId: 'Otomatis (bawaan unit)', labelEn: 'Auto (unit default)' },
  { id: 'none', labelId: 'Tanpa Suara (None)', labelEn: 'No Sound (None)' },
  { id: 'volley', labelId: 'Voli Panah', labelEn: 'Arrow Volley' },
  { id: 'laserRifle', labelId: 'Senapan Laser', labelEn: 'Laser Rifle' },
  { id: 'plasmaBlast', labelId: 'Ledakan Plasma', labelEn: 'Plasma Blast' },
  { id: 'swordClash', labelId: 'Benturan Pedang', labelEn: 'Sword Clash' },
  { id: 'siegeImpact', labelId: 'Hantaman Pengepungan', labelEn: 'Siege Impact' },
  { id: 'directArtillery', labelId: 'Artileri Lurus', labelEn: 'Direct Artillery' },
  { id: 'horn', labelId: 'Terompet Perang', labelEn: 'War Horn' },
  { id: 'drum', labelId: 'Genderang Perang', labelEn: 'War Drum' },
];

function previewUnitAttackSfx(
  sfx: UnitAttackSfxId,
  unitType: UnitTypeId,
  category: string | undefined,
): void {
  switch (sfx) {
    case 'none':
      return;
    case 'volley':
      soundFX.playVolley();
      return;
    case 'laserRifle':
      soundFX.playLaserRifle(1.0);
      return;
    case 'plasmaBlast':
      soundFX.playPlasmaBlast();
      return;
    case 'swordClash':
      soundFX.playSwordClash(1.0);
      return;
    case 'siegeImpact':
      soundFX.playSiegeImpact();
      return;
    case 'directArtillery':
      soundFX.playDirectArtillery();
      return;
    case 'horn':
      soundFX.playHorn();
      return;
    case 'drum':
      soundFX.playDrum();
      return;
    default:
      if (category === 'ranged') soundFX.playVolley();
      else if (category === 'siege') {
        if (unitType === 'direct_artillery') soundFX.playDirectArtillery();
        else if (unitType === 'heavy_artillery') soundFX.playSiegeImpact();
        else soundFX.playVolley();
      } else soundFX.playSwordClash(1.0);
  }
}

const TUNING_LAST_PAGE_KEY = (themeId: string) =>
  `battle2.balance.tuning.lastPage.${themeId}`;

type TuningLastPage = { unit: 'general' | UnitTypeId; tab: 'stats' | 'fx' };

function loadLastTuningPage(themeId: string): TuningLastPage | null {
  try {
    const raw = window.localStorage.getItem(TUNING_LAST_PAGE_KEY(themeId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TuningLastPage>;
    if (parsed.unit !== 'general' && typeof parsed.unit !== 'string') return null;
    return { unit: parsed.unit ?? 'general', tab: parsed.tab === 'fx' ? 'fx' : 'stats' };
  } catch {
    return null;
  }
}

/** Ikon pasukan dari sprite atlas (idle, angle 0); fallback ikon lucide bila atlas/sprite belum ada. */
function TuningUnitIcon({
  atlas,
  unitType,
  side,
  sizeClass,
}: {
  atlas: PixelSpriteAtlas | null;
  unitType: UnitTypeId;
  side: FactionSide;
  sizeClass: string;
}) {
  let hasSprite = false;
  if (atlas) {
    const r = atlas.getUnitSprite(unitType, side, 0, 'rest', 0);
    hasSprite = (r.u1 - r.u0) * atlas.width > 2 && (r.v1 - r.v0) * atlas.height > 2;
  }
  if (!hasSprite) {
    const Icon = RECRUIT_ICONS[unitType] ?? Swords;
    return <Icon className="w-4 h-4 shrink-0 text-[#E6BA64]" />;
  }
  return (
    <span className={`shrink-0 rounded-full overflow-hidden bg-black/40 ring-1 ring-white/10 ${sizeClass}`}>
      <QueueUnitPortrait atlas={atlas} unitType={unitType} side={side} className="h-full w-full" />
    </span>
  );
}

export interface BalanceTuningDraft {
  unitStats: ThemeUnitStats;
  textConfig: VoxelThemeTextConfig;
  projectiles: Partial<Record<string, Partial<UnitProjectileSpec>>>;
  impactFx: Partial<Record<string, UnitImpactFxSpec>>;
}

interface BalanceTuningModalProps {
  themeId: string;
  themeName: string;
  battleTheme: BattleThemeId;
  lang: LanguageMode;
  catalog: SkirmishRecruitOption[];
  initialUnitStats: ThemeUnitStats;
  initialTextConfig: VoxelThemeTextConfig;
  initialProjectiles: Partial<Record<string, Partial<UnitProjectileSpec>>>;
  initialImpactFx: Partial<Record<string, UnitImpactFxSpec>>;
  initialUnitType?: UnitTypeId;
  /** Atlas sprite pasukan (dari Balance Lab). Tanpa ini, roster memakai ikon lucide. */
  atlas?: PixelSpriteAtlas | null;
  /** Sisi yang sprite-nya ditampilkan (pasukan pemain = attacker). */
  side?: FactionSide;
  /** Embed inside a parent overlay (report above, tuning panel below) instead of rendering a modal. */
  embedded?: boolean;
  /** Emits the current draft on every edit so the parent can apply it before a restart. */
  onDraftChange?: (draft: BalanceTuningDraft) => void;
  onApplyLive: (draft: BalanceTuningDraft) => void;
  onSaveToTheme: (draft: BalanceTuningDraft) => Promise<void>;
  onClose: () => void;
}

function rgbToHex(rgb: readonly [number, number, number]): string {
  const toByte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  return (
    '#' +
    [rgb[0], rgb[1], rgb[2]]
      .map((c) => toByte(c).toString(16).padStart(2, '0'))
      .join('')
  );
}

function hexToRgb01(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [1, 0.7, 0.3];
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return [Number(r.toFixed(2)), Number(g.toFixed(2)), Number(b.toFixed(2))];
}

function roundStat(v: number, digits = 0): number {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}

export const BalanceTuningModal: React.FC<BalanceTuningModalProps> = ({
  themeId,
  themeName,
  battleTheme,
  lang,
  catalog,
  initialUnitStats,
  initialTextConfig,
  initialProjectiles,
  initialImpactFx,
  initialUnitType,
  atlas = null,
  side = 'attacker',
  embedded = false,
  onDraftChange,
  onApplyLive,
  onSaveToTheme,
  onClose,
}) => {
  const isId = lang !== 'en';
  const T = (id: string, en: string) => (isId ? id : en);

  // Halaman terakhir yang dibuka (per tema, termasuk General) — diingat di localStorage.
  const lastPage = useMemo(() => loadLastTuningPage(themeId), [themeId]);
  const [selectedUnit, setSelectedUnit] = useState<UnitTypeId>(() => {
    if (initialUnitType) return initialUnitType;
    if (lastPage && lastPage.unit !== 'general' && catalog.some((o) => o.unitType === lastPage.unit)) {
      return lastPage.unit;
    }
    return catalog[0]?.unitType ?? 'shieldman';
  });
  // Ryan 22 Des: "General" = pseudo-unit di puncak roster untuk slider ENGINE GLOBAL
  // (kerapatan formasi, HP benteng, default mundur) — biar tidak tercampur slider
  // per-unit di Detail Stat.
  const [generalMode, setGeneralMode] = useState<boolean>(() => {
    if (initialUnitType) return false;
    return lastPage?.unit === 'general';
  });
  const [tab, setTab] = useState<'stats' | 'fx'>(() => lastPage?.tab ?? 'stats');

  // Simpan halaman terakhir setiap kali pindah (unit / General / tab stats-fx).
  useEffect(() => {
    try {
      window.localStorage.setItem(
        TUNING_LAST_PAGE_KEY(themeId),
        JSON.stringify({ unit: generalMode ? 'general' : selectedUnit, tab }),
      );
    } catch {
      // localStorage tidak tersedia — halaman terakhir tidak diingat.
    }
  }, [themeId, selectedUnit, generalMode, tab]);
  const [saving, setSaving] = useState<boolean>(false);
  const [savedPing, setSavedPing] = useState<boolean>(false);

  // Draft harga (gold/grain) saat mengetik — commit (clamp) hanya saat blur/Enter,
  // supaya ketik "250" tidak langsung dijepit ke minimal (ketik "2" -> 10).
  const [goldCostDraft, setGoldCostDraft] = useState<string | null>(null);
  const [grainCostDraft, setGrainCostDraft] = useState<string | null>(null);
  useEffect(() => {
    setGoldCostDraft(null);
    setGrainCostDraft(null);
  }, [selectedUnit]);

  useEffect(() => {
    if (initialUnitType) setSelectedUnit(initialUnitType);
  }, [initialUnitType]);

  const [unitStats, setUnitStats] = useState<ThemeUnitStats>(() =>
    structuredClone(initialUnitStats ?? {}),
  );
  const [textConfig, setTextConfig] = useState<VoxelThemeTextConfig>(() =>
    structuredClone(initialTextConfig ?? {}),
  );
  const [projectiles, setProjectiles] = useState<Partial<Record<string, Partial<UnitProjectileSpec>>>>(() =>
    structuredClone(initialProjectiles ?? {}),
  );
  const [impactFx, setImpactFx] = useState<Partial<Record<string, UnitImpactFxSpec>>>(() =>
    structuredClone(initialImpactFx ?? {}),
  );

  const moneyLabel =
    textConfig.moneyLabel?.trim() || textConfig.goldLabel?.trim() || T('Uang', 'Gold');
  const goodsLabel =
    textConfig.goodsLabel?.trim() || textConfig.grainLabel?.trim() || 'Goods';

  const getEffectiveUnitSnapshot = (unitId: UnitTypeId) => {
    const baseStats = getBaseUnitStats(unitId);
    const baseOpt = getBaseRecruitOption(battleTheme, unitId);
    const stOv = unitStats[unitId] ?? {};
    const txtOv = textConfig.units?.[unitId] ?? {};

    const hp = stOv.hp ?? baseStats.hp ?? 100;
    const attack = stOv.attack ?? baseStats.attack ?? 12;
    const defense = stOv.defense ?? baseStats.defense ?? 8;
    const speed = stOv.speed ?? baseStats.speed ?? 20;
    const range = stOv.range ?? baseStats.range ?? 14;
    const siegeDamage = stOv.siegeDamage ?? baseStats.siegeDamage ?? 0;
    const ammo = stOv.ammo ?? baseStats.ammo;
    const uCat = UNIT_DEFINITIONS[unitId].category;
    const baseReload = uCat === 'ranged' || uCat === 'siege' ? unitReloadSeconds(unitId, false) : 0.85;
    const baseAttackRate = baseStats.attackRate ?? Number((1 / Math.max(0.05, baseReload)).toFixed(2));
    const attackRate = stOv.attackRate ?? baseAttackRate;
    const projArea = UNIT_DEFINITIONS[unitId].projectile?.areaRadius ?? 0;
    const baseScatter = baseStats.scatter ?? (projArea >= 10 ? 20 : 16);
    const scatter = stOv.scatter ?? baseScatter;
    const turnRadius = stOv.turnRadius ?? baseStats.turnRadius ?? 0;
    const globalRetreatPct = Math.max(0, Math.min(100, Math.round(textConfig.retreatChancePct ?? 20)));
    const retreatPct = Math.max(0, Math.min(100, Math.round(stOv.retreatChancePct ?? globalRetreatPct)));
    const hasRetreatOverride = typeof stOv.retreatChancePct === 'number';
    const count = txtOv.count ?? baseOpt?.count ?? 20;
    const goldCost = txtOv.goldCost ?? baseOpt?.goldCost ?? 200;
    const grainCost = txtOv.grainCost ?? baseOpt?.grainCost ?? 100;

    const baseHp = Math.max(1, baseStats.hp ?? 100);
    const baseAtk = Math.max(1, baseStats.attack ?? 10);
    const powerPct = Math.round(((hp / baseHp + attack / baseAtk) * 0.5) * 100);

    const hasCustomStats = Object.keys(stOv).length > 0;
    const hasCustomText =
      txtOv.count !== undefined || txtOv.goldCost !== undefined || txtOv.grainCost !== undefined;
    const hasCustomProj = Boolean(projectiles[unitId] && Object.keys(projectiles[unitId]!).length > 0);
    const hasCustomImpact = Boolean(impactFx[unitId] && Object.keys(impactFx[unitId]!).length > 0);

    return {
      baseStats,
      baseOpt,
      hp,
      attack,
      defense,
      speed,
      range,
      siegeDamage,
      ammo,
      baseAttackRate,
      attackRate,
      baseScatter,
      scatter,
      turnRadius,
      globalRetreatPct,
      retreatPct,
      hasRetreatOverride,
      count,
      goldCost,
      grainCost,
      powerPct,
      modified: hasCustomStats || hasCustomText || hasCustomProj || hasCustomImpact,
    };
  };

  const snap = getEffectiveUnitSnapshot(selectedUnit);
  const selectedOpt = catalog.find((o) => o.unitType === selectedUnit) ?? catalog[0];
  const selectedDef = UNIT_DEFINITIONS[selectedUnit];

  const estimatedCost = useMemo(
    () =>
      estimateBalancedRecruitCost(
        battleTheme,
        selectedUnit,
        {
          hp: snap.hp,
          attack: snap.attack,
          defense: snap.defense,
          speed: snap.speed,
          range: snap.range,
          siegeDamage: snap.siegeDamage,
        },
        snap.count,
      ),
    [battleTheme, selectedUnit, snap.hp, snap.attack, snap.defense, snap.speed, snap.range, snap.siegeDamage, snap.count],
  );

  const patchUnitStats = (unitId: UnitTypeId, patch: Partial<ThemeUnitStatsEntry>) => {
    setUnitStats((prev) => ({
      ...prev,
      [unitId]: {
        ...(prev[unitId] ?? {}),
        ...patch,
      },
    }));
  };

  const formationDensityPct = Math.max(
    50,
    Math.min(200, Math.round((textConfig.formationDensity ?? 1) * 100)),
  );
  const setFormationDensityPct = (pctRaw: number) => {
    const pct = Math.max(50, Math.min(200, Math.round(pctRaw)));
    setTextConfig((prev) => {
      const next = { ...prev };
      if (pct === 100) delete next.formationDensity;
      else next.formationDensity = pct / 100;
      return next;
    });
  };

  const retreatPct = Math.max(0, Math.min(100, Math.round(textConfig.retreatChancePct ?? 20)));
  const structureHpMultPct = Math.max(
    100,
    Math.min(1000, Math.round((textConfig.structureHpMult ?? 1) * 100)),
  );
  const setStructureHpMultPct = (pctRaw: number) => {
    const pct = Math.max(100, Math.min(1000, Math.round(pctRaw)));
    setTextConfig((prev) => {
      const next = { ...prev };
      if (pct === 100) delete next.structureHpMult;
      else next.structureHpMult = pct / 100;
      return next;
    });
  };
  const setRetreatPct = (pctRaw: number) => {
    const pct = Math.max(0, Math.min(100, Math.round(pctRaw)));
    setTextConfig((prev) => {
      const next = { ...prev };
      if (pct === 20) delete next.retreatChancePct;
      else next.retreatChancePct = pct;
      return next;
    });
  };

  const patchUnitText = (
    unitId: UnitTypeId,
    patch: Partial<{ count: number; popCost: number; goldCost: number; grainCost: number }>,
  ) => {
    setTextConfig((prev) => ({
      ...prev,
      units: {
        ...(prev.units ?? {}),
        [unitId]: {
          ...(prev.units?.[unitId] ?? {}),
          ...patch,
        },
      },
    }));
  };

  const applyPowerPct = (unitId: UnitTypeId, pctRaw: number) => {
    const pct = Math.max(40, Math.min(250, Math.round(pctRaw)));
    const mult = pct / 100;
    const base = getBaseUnitStats(unitId);
    const nextHp = Math.max(10, Math.round((base.hp ?? 100) * mult));
    const nextAtk = Math.max(1, Math.round((base.attack ?? 12) * mult));
    const baseSiege = base.siegeDamage ?? 0;
    const nextSiege = baseSiege > 0 ? Math.max(1, Math.round(baseSiege * mult)) : 0;
    patchUnitStats(unitId, {
      hp: nextHp,
      attack: nextAtk,
      ...(baseSiege > 0 ? { siegeDamage: nextSiege } : {}),
    });
  };

  const getProjSpec = (unitId: UnitTypeId): UnitProjectileSpec & { shape: ProjectileShape } =>
    resolveUnitProjectileSpec({ battleTheme, unitProjectiles: projectiles }, unitId);

  const setProjField = (unitId: UnitTypeId, patch: Partial<UnitProjectileSpec>) => {
    const cur = getProjSpec(unitId);
    setProjectiles((prev) => ({
      ...prev,
      [unitId]: {
        ...cur,
        ...patch,
      },
    }));
  };

  const getImpactSpec = (
    unitId: UnitTypeId,
  ): Required<Pick<UnitImpactFxSpec, 'explosionScale' | 'bloodScale' | 'knockbackScale'>> & {
    explosionColor?: [number, number, number];
    attackSfx: UnitAttackSfxId;
    impactSfx: UnitAttackSfxId;
  } => {
    const ov = impactFx[unitId] ?? {};
    const rawSfx = ov.attackSfx;
    const attackSfx: UnitAttackSfxId =
      rawSfx && ATTACK_SFX_OPTIONS.some((o) => o.id === rawSfx) ? rawSfx : 'auto';
    const rawImpactSfx = ov.impactSfx;
    const impactSfx: UnitAttackSfxId =
      rawImpactSfx && ATTACK_SFX_OPTIONS.some((o) => o.id === rawImpactSfx) ? rawImpactSfx : 'auto';
    return {
      explosionScale: typeof ov.explosionScale === 'number' ? ov.explosionScale : 1,
      bloodScale: typeof ov.bloodScale === 'number' ? ov.bloodScale : 1,
      knockbackScale: typeof ov.knockbackScale === 'number' ? ov.knockbackScale : 1,
      attackSfx,
      impactSfx,
      ...(ov.explosionColor ? { explosionColor: ov.explosionColor } : {}),
    };
  };

  const setImpactField = (
    unitId: UnitTypeId,
    patch: Partial<UnitImpactFxSpec> & { clearColor?: boolean },
  ) => {
    const cur = getImpactSpec(unitId);
    const nextSfx = patch.attackSfx ?? cur.attackSfx;
    const nextImpactSfx = patch.impactSfx ?? cur.impactSfx;
    const next: UnitImpactFxSpec = {
      explosionScale: patch.explosionScale ?? cur.explosionScale,
      bloodScale: patch.bloodScale ?? cur.bloodScale,
      knockbackScale: patch.knockbackScale ?? cur.knockbackScale,
      ...(nextSfx !== 'auto' ? { attackSfx: nextSfx } : {}),
      ...(nextImpactSfx !== 'auto' ? { impactSfx: nextImpactSfx } : {}),
      ...(patch.clearColor
        ? {}
        : patch.explosionColor
          ? { explosionColor: patch.explosionColor }
          : cur.explosionColor
            ? { explosionColor: cur.explosionColor }
            : {}),
    };
    setImpactFx((prev) => ({
      ...prev,
      [unitId]: next,
    }));
  };

  const resetUnit = (unitId: UnitTypeId) => {
    setGoldCostDraft(null);
    setGrainCostDraft(null);
    setUnitStats((prev) => {
      const next = { ...prev };
      delete next[unitId];
      return next;
    });
    setTextConfig((prev) => {
      if (!prev.units?.[unitId]) return prev;
      const units = { ...prev.units };
      const curUnit = { ...(units[unitId] ?? {}) };
      delete curUnit.count;
      delete curUnit.popCost;
      delete curUnit.goldCost;
      delete curUnit.grainCost;
      if (Object.keys(curUnit).length === 0) delete units[unitId];
      else units[unitId] = curUnit;
      return { ...prev, units };
    });
    setProjectiles((prev) => {
      const next = { ...prev };
      delete next[unitId];
      return next;
    });
    setImpactFx((prev) => {
      const next = { ...prev };
      delete next[unitId];
      return next;
    });
  };

  const resetAll = () => {
    setUnitStats({});
    setProjectiles({});
    setImpactFx({});
    setTextConfig((prev) => {
      const cleanedUnits: VoxelThemeTextConfig['units'] = {};
      for (const [uid, entry] of Object.entries(prev.units ?? {})) {
        if (!entry) continue;
        const { label, shortLabel, role } = entry;
        if (label || shortLabel || role) {
          cleanedUnits[uid] = { ...(label ? { label } : {}), ...(shortLabel ? { shortLabel } : {}), ...(role ? { role } : {}) };
        }
      }
      const next = {
        ...prev,
        units: cleanedUnits,
      };
      delete next.formationDensity;
      delete next.retreatChancePct;
      return next;
    });
  };

  const buildDraft = (): BalanceTuningDraft => {
    const nextText: VoxelThemeTextConfig = {
      ...textConfig,
      projectiles,
      impactFx,
    };
    return {
      unitStats,
      textConfig: nextText,
      projectiles,
      impactFx,
    };
  };

  useEffect(() => {
    onDraftChange?.(buildDraft());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unitStats, textConfig, projectiles, impactFx]);

  const handleApplyOnly = () => {
    onApplyLive(buildDraft());
    setSavedPing(false);
    onClose();
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveToTheme(buildDraft());
      setSavedPing(true);
      window.setTimeout(() => setSavedPing(false), 1800);
    } finally {
      setSaving(false);
    }
  };

  const hasProjectile = Boolean(selectedDef?.projectile) || Boolean(projectiles[selectedUnit]);
  const projSpec = getProjSpec(selectedUnit);
  const b30 = calcBallisticProjectile(100, projSpec);
  const b50 = calcBallisticProjectile(167, projSpec);
  const impSpec = getImpactSpec(selectedUnit);

  const panelBody = (
    <>
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-3 py-2 border-b border-[#594126] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-sm imperial-inset flex items-center justify-center shrink-0">
              <SlidersHorizontal className="w-4 h-4 text-[#E6BA64]" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-[#F5DFAD] truncate">
                {T('Studio Balancing Unit, Harga & Efek Dampak', 'Unit Balance, Price & Impact FX Studio')}
              </h2>
              <div className="text-[11px] text-[#B6A489] truncate">
                {T('Tema:', 'Theme:')} <span className="text-[#F5DFAD] font-semibold">{themeName}</span> ({themeId})
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="imperial-btn w-8 h-8 rounded-sm flex items-center justify-center shrink-0"
            title={T('Tutup', 'Close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Main Split Body */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row">
          {/* Left Unit Roster */}
          <aside className="w-full md:w-56 shrink-0 border-b md:border-b-0 md:border-r border-[#47331F] bg-[#16100b]/85 overflow-y-auto p-1.5 space-y-1 max-h-36 md:max-h-none">
            {/* General — pseudo-unit berisi slider engine global */}
            <button
              key="__general"
              type="button"
              onClick={() => setGeneralMode(true)}
              className={`w-full text-left px-2 py-1.5 rounded-sm border transition-colors flex items-center gap-2 ${
                generalMode
                  ? 'bg-[#362617] border-[#C99A49] text-[#F5DFAD]'
                  : 'bg-black/20 border-white/5 text-[#D6C5AA] hover:bg-white/5'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4 shrink-0 text-[#E6BA64]" />
              <div className="flex-1 min-w-0">
                <div className="text-xs font-semibold truncate">{T('General', 'General')}</div>
                <div className="text-[10px] text-[#9E8B70] truncate">
                  {T('Engine global (semua unit)', 'Global engine (all units)')}
                </div>
              </div>
            </button>
            {catalog.map((opt) => {
              const info = getEffectiveUnitSnapshot(opt.unitType);
              const isSelected = !generalMode && opt.unitType === selectedUnit;
              return (
                <button
                  key={opt.unitType}
                  type="button"
                  onClick={() => {
                    setGeneralMode(false);
                    setSelectedUnit(opt.unitType);
                  }}
                  className={`w-full text-left px-2 py-1.5 rounded-sm border transition-colors flex items-center gap-2 ${
                    isSelected
                      ? 'bg-[#362617] border-[#C99A49] text-[#F5DFAD]'
                      : 'bg-black/20 border-white/5 text-[#D6C5AA] hover:bg-white/5'
                  }`}
                >
                  <TuningUnitIcon atlas={atlas} unitType={opt.unitType} side={side} sizeClass="h-7 w-7" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold truncate">{opt.shortLabel}</span>
                      {info.modified && (
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-[#E6BA64] shrink-0"
                          title={T('Dimodifikasi', 'Modified')}
                        />
                      )}
                    </div>
                    <div className="text-[10px] font-mono-num tabular-nums text-[#9E8B70] flex items-center gap-2">
                      <span>{info.goldCost}$ · {info.grainCost}Gd</span>
                      <span>×{info.count}</span>
                    </div>
                  </div>
                  <span
                    className={`text-[11px] font-mono-num tabular-nums font-bold shrink-0 ${
                      info.powerPct > 102
                        ? 'text-[#7EE092]'
                        : info.powerPct < 98
                          ? 'text-[#F08A78]'
                          : 'text-[#C7B497]'
                    }`}
                  >
                    {info.powerPct}%
                  </span>
                </button>
              );
            })}
          </aside>

          {/* Right Editor Area */}
          <div className="flex-1 min-w-0 flex flex-col min-h-0">
            {/* Unit Header & Sub-Tabs */}
            <div className="px-3 py-2 border-b border-[#47331F] bg-[#19120C] flex items-center justify-between gap-2 flex-wrap shrink-0">
              <div className="min-w-0 flex items-center gap-2">
                {generalMode ? (
                  <SlidersHorizontal className="w-6 h-6 shrink-0 text-[#E6BA64]" />
                ) : (
                  <TuningUnitIcon atlas={atlas} unitType={selectedUnit} side={side} sizeClass="h-9 w-9" />
                )}
                <div className="min-w-0">
                <div className="font-display text-sm font-bold text-[#F5DFAD] truncate">
                  {generalMode
                    ? T('General — Pengaturan Engine Global', 'General — Global Engine Settings')
                    : selectedOpt?.label ?? selectedDef.name[isId ? 'id' : 'en']}
                </div>
                <div className="text-[11px] text-[#9E8B70] font-mono-num tabular-nums">
                  {generalMode
                    ? T('Slider di sini berlaku untuk SEMUA unit & bangunan', 'Sliders here apply to ALL units & buildings')
                    : `HP ${Math.round(snap.hp)} · ATK ${Math.round(snap.attack)} · DEF ${Math.round(snap.defense)} · SPD ${roundStat(snap.speed, 1)} · RNG ${Math.round(snap.range)} · ×${snap.count}`}
                </div>
                </div>
              </div>
              {!generalMode && (
              <div className="flex items-center gap-1 imperial-inset p-0.5 rounded-sm shrink-0">
                <button
                  type="button"
                  onClick={() => setTab('stats')}
                  className={`px-2.5 py-1 text-xs rounded-sm flex items-center gap-1.5 ${
                    tab === 'stats'
                      ? 'imperial-btn-primary font-bold'
                      : 'text-[#B6A489] hover:text-[#F5DFAD]'
                  }`}
                >
                  <Swords className="w-3.5 h-3.5" />
                  <span>{T('Power, Harga & Stat', 'Power, Price & Stats')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('fx')}
                  className={`px-2.5 py-1 text-xs rounded-sm flex items-center gap-1.5 ${
                    tab === 'fx'
                      ? 'imperial-btn-primary font-bold'
                      : 'text-[#B6A489] hover:text-[#F5DFAD]'
                  }`}
                >
                  <Flame className="w-3.5 h-3.5" />
                  <span>{T('Proyektil & Efek Dampak', 'Projectiles & Impact FX')}</span>
                </button>
              </div>
              )}
            </div>

            {/* Scrollable Tab Content */}
            <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-2 text-xs">
              {generalMode ? (
                /* GENERAL — slider ENGINE GLOBAL (semua unit & bangunan) */
                <section className="imperial-inset rounded-sm p-2 space-y-2">
                  <div className="flex items-center gap-1.5">
                    <Gauge className="w-4 h-4 text-[#E6BA64]" />
                    <span className="font-display text-xs font-bold text-[#E6BA64]">
                      {T('Formasi & Pergerakan (Engine)', 'Formation & Movement (Engine)')}
                    </span>
                  </div>

                  {/* Global formation density */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[11px] text-[#C7B497] flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-[#E6BA64]" />
                        {T('Kerapatan Formasi (semua unit)', 'Formation Density (all units)')}
                      </span>
                      <span className="text-[10.5px] text-[#8F7C62] font-mono-num">
                        {T('Default', 'Default')}: 100%
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={50}
                        max={200}
                        step={5}
                        value={formationDensityPct}
                        onChange={(e) => setFormationDensityPct(Number(e.target.value))}
                        className="flex-1 accent-[#E6BA64]"
                      />
                      <input
                        type="number"
                        min={50}
                        max={200}
                        step={5}
                        value={formationDensityPct}
                        onChange={(e) => setFormationDensityPct(Number(e.target.value) || 100)}
                        className="w-16 imperial-inset px-1.5 py-1 rounded-sm font-mono-num tabular-nums text-right text-[#F5DFAD]"
                      />
                      <span className="text-[10px] text-[#9E8B70]">%</span>
                    </div>
                    <div className="text-[10px] text-[#8F7C62] leading-snug">
                      {T(
                        '100% = jarak bawaan · >100% rapat · <100% renggang. Berlaku di Balance Lab & pertempuran utama.',
                        '100% = default spacing · >100% tighter · <100% wider. Applies in Balance Lab & main battles.',
                      )}
                    </div>
                  </div>

                  {/* Global fortress/building HP multiplier */}
                  <div className="space-y-1 border-t border-white/5 pt-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[11px] text-[#C7B497] flex items-center gap-1.5">
                        <Swords className="w-3.5 h-3.5 text-[#E6BA64]" />
                        {T('HP Benteng / Tembok (semua bangunan)', 'Fortress / Wall HP (all buildings)')}
                      </span>
                      <span className="text-[10.5px] text-[#8F7C62] font-mono-num">
                        {T('tembok', 'wall')}: {Math.round(950 * (structureHpMultPct / 100))} HP ·{' '}
                        {T('istana', 'palace')}: {Math.round(2400 * (structureHpMultPct / 100))} HP
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={100}
                        max={1000}
                        step={10}
                        value={structureHpMultPct}
                        onChange={(e) => setStructureHpMultPct(Number(e.target.value))}
                        className="flex-1 accent-[#E6BA64]"
                      />
                      <input
                        type="number"
                        min={100}
                        max={1000}
                        step={10}
                        value={structureHpMultPct}
                        onChange={(e) => setStructureHpMultPct(Number(e.target.value) || 100)}
                        className="w-16 imperial-inset px-1.5 py-1 rounded-sm font-mono-num tabular-nums text-right text-[#F5DFAD]"
                      />
                      <span className="text-[10px] text-[#9E8B70]">%</span>
                    </div>
                    <div className="text-[10px] text-[#8F7C62] leading-snug">
                      {T(
                        '420% = rekomendasi: tembok 3.990 HP ≈ 20× serangan trebuchet (atk 200) — kavaleri/infanteri tak lagi membongkar benteng dalam hitungan detik. Berlaku saat pertempuran dimulai / tema dimuat.',
                        '420% = recommended: wall 3,990 HP ≈ 20× trebuchet attack (atk 200) — cavalry/infantry no longer shred fortresses in seconds. Applies when a battle starts / theme loads.',
                      )}
                    </div>
                  </div>

                  {/* Global autonomous retreat likelihood — theme-wide DEFAULT */}
                  <div className="space-y-1 border-t border-white/5 pt-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[11px] text-[#C7B497] flex items-center gap-1.5">
                        <Swords className="w-3.5 h-3.5 text-[#E6BA64]" />
                        {T('Default Mundur / Ngeper (semua unit)', 'Default Retreat / Break Likelihood (all units)')}
                      </span>
                      <span className="text-[10.5px] text-[#8F7C62] font-mono-num">
                        {T('Default', 'Default')}: 20% · per-unit: di Detail Stat
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={retreatPct}
                        onChange={(e) => setRetreatPct(Number(e.target.value))}
                        className="flex-1 accent-[#E6BA64]"
                      />
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={5}
                        value={retreatPct}
                        onChange={(e) => setRetreatPct(Number(e.target.value) || 0)}
                        className="w-16 imperial-inset px-1.5 py-1 rounded-sm font-mono-num tabular-nums text-right text-[#F5DFAD]"
                      />
                    </div>
                    <div className="text-[10px] text-[#8F7C62] leading-snug">
                      {T(
                        '0% = hampir tidak pernah mundur · 20% = hanya saat moral ekstrim · >60% mudah ngeper. Hanya berlaku di pertempuran utama (Balance Lab tidak pernah ngeper otomatis).',
                        '0% = almost never retreat · 20% = extreme morale only · >60% breaks easily. Main battles only (Balance Lab never auto-retreats).',
                      )}
                    </div>
                  </div>
                </section>
              ) : tab === 'stats' ? (
                <>
                  {/* 1. Power % Master Slider */}
                  <section className="imperial-inset rounded-sm p-2 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div>
                        <div className="font-display text-xs font-bold text-[#E6BA64]">
                          {T('Power % Unit (Skala HP & Serangan)', 'Unit Power % (Scales HP & Attack)')}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => applyPowerPct(selectedUnit, snap.powerPct - 5)}
                          className="imperial-btn px-2 py-1 text-[11px] font-mono-num rounded-sm"
                        >
                          -5%
                        </button>
                        <span className="min-w-[54px] text-center font-mono-num tabular-nums text-sm font-bold text-[#F5DFAD]">
                          {snap.powerPct}%
                        </span>
                        <button
                          type="button"
                          onClick={() => applyPowerPct(selectedUnit, snap.powerPct + 5)}
                          className="imperial-btn px-2 py-1 text-[11px] font-mono-num rounded-sm"
                        >
                          +5%
                        </button>
                        <button
                          type="button"
                          onClick={() => applyPowerPct(selectedUnit, 100)}
                          className="imperial-btn px-2 py-1 text-[11px] rounded-sm text-[#C7B497]"
                        >
                          100%
                        </button>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={50}
                      max={200}
                      step={5}
                      value={Math.max(50, Math.min(200, snap.powerPct))}
                      onChange={(e) => applyPowerPct(selectedUnit, Number(e.target.value))}
                      className="w-full accent-[#E6BA64] cursor-pointer"
                    />
                    <div className="flex justify-between text-[10px] font-mono-num text-[#8F7C62]">
                      <span>50%</span>
                      <span>100% ({T('Standar', 'Default')})</span>
                      <span>150%</span>
                      <span>200%</span>
                    </div>
                  </section>

                  {/* 2. Recruitment Prices (Manual + Auto Estimate) */}
                  <section className="imperial-inset rounded-sm p-2 space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5">
                        <Coins className="w-4 h-4 text-[#E6BA64]" />
                        <span className="font-display text-xs font-bold text-[#E6BA64]">
                          {T('Harga Rekrutmen di Pertempuran Utama', 'Main Battle Recruitment Cost')}
                        </span>
                      </div>
                      <span className="text-[11px] text-[#9E8B70] font-mono-num tabular-nums">
                        {T('Default:', 'Default:')} {snap.baseOpt?.goldCost ?? 200} {moneyLabel} · {snap.baseOpt?.grainCost ?? 100} {goodsLabel}
                      </span>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-2">
                      <label className="space-y-1">
                        <span className="text-[11px] text-[#C7B497] block">
                          {T(`Harga ${moneyLabel} (Gold)`, `${moneyLabel} Cost`)}
                        </span>
                        <input
                          type="number"
                          min={10}
                          max={5000}
                          step={5}
                          value={goldCostDraft ?? String(snap.goldCost)}
                          onChange={(e) => setGoldCostDraft(e.target.value)}
                          onBlur={() => {
                            const v = Math.max(10, Math.min(5000, Math.round(Number(goldCostDraft) || 10)));
                            patchUnitText(selectedUnit, { goldCost: v });
                            setGoldCostDraft(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                          }}
                          className="w-full imperial-inset px-2 py-1 rounded-sm font-mono-num tabular-nums text-xs text-[#F0C665]"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px] text-[#C7B497] block">
                          {T(`Harga ${goodsLabel}`, `${goodsLabel} Cost`)}
                        </span>
                        <input
                          type="number"
                          min={5}
                          max={5000}
                          step={5}
                          value={grainCostDraft ?? String(snap.grainCost)}
                          onChange={(e) => setGrainCostDraft(e.target.value)}
                          onBlur={() => {
                            const v = Math.max(5, Math.min(5000, Math.round(Number(grainCostDraft) || 5)));
                            patchUnitText(selectedUnit, { grainCost: v });
                            setGrainCostDraft(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                          }}
                          className="w-full imperial-inset px-2 py-1 rounded-sm font-mono-num tabular-nums text-xs text-[#99D17B]"
                        />
                      </label>
                    </div>

                    <div className="flex items-center justify-between gap-2 flex-wrap pt-1 border-t border-white/5">
                      <div className="text-[11px] text-[#C7B497]">
                        {T('Estimasi otomatis dari stat saat ini:', 'Auto-estimate from current stats:')}{' '}
                        <span className="font-mono-num tabular-nums font-bold text-[#F5DFAD]">
                          {estimatedCost.goldCost} {moneyLabel} · {estimatedCost.grainCost} {goodsLabel}
                        </span>{' '}
                        <span className="text-[#9E8B70] font-mono-num">
                          ({estimatedCost.powerRatio.toFixed(2)}×)
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          patchUnitText(selectedUnit, {
                            goldCost: estimatedCost.goldCost,
                            grainCost: estimatedCost.grainCost,
                          })
                        }
                        className="imperial-btn px-2.5 py-1 text-[11px] rounded-sm flex items-center gap-1.5 text-[#F5DFAD]"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-[#E6BA64]" />
                        <span>{T('Terapkan Estimasi', 'Apply Estimate')}</span>
                      </button>
                    </div>
                  </section>

                  {/* 4. Detail Stat — always visible */}
                  <section className="imperial-inset rounded-sm p-2 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-xs font-bold text-[#E6BA64]">
                        {T('Detail Stat Unit (HP, ATK, DEF, Speed, Range, Jumlah Regu)', 'Unit Detail Stats (HP, ATK, DEF, Speed, Range, Squad Size)')}
                      </span>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-2">
                        {/* HP */}
                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-[#C7B497]">HP</span>
                            <span className="text-[#8F7C62] font-mono-num">
                              {T('Default', 'Default')}: {snap.baseStats.hp}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              type="range"
                              min={20}
                              max={600}
                              step={5}
                              value={Math.min(600, Math.round(snap.hp))}
                              onChange={(e) => patchUnitStats(selectedUnit, { hp: Number(e.target.value) })}
                              className="flex-1 accent-[#E6BA64]"
                            />
                            <input
                              type="number"
                              min={10}
                              max={2000}
                              value={Math.round(snap.hp)}
                              onChange={(e) =>
                                patchUnitStats(selectedUnit, {
                                  hp: Math.max(10, Math.min(2000, Number(e.target.value) || 10)),
                                })
                              }
                              className="w-16 imperial-inset px-1.5 py-1 rounded-sm font-mono-num tabular-nums text-right text-[#F5DFAD]"
                            />
                          </div>
                        </div>

                        {/* Attack / Heal */}
                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-[#C7B497]">
                              {selectedUnit === 'field_medic' ? T('Daya Sembuh (Heal)', 'Heal Power') : T('Serangan (ATK)', 'Attack (ATK)')}
                            </span>
                            <span className="text-[#8F7C62] font-mono-num">
                              {T('Default', 'Default')}: {snap.baseStats.attack}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              type="range"
                              min={2}
                              max={200}
                              step={1}
                              value={Math.min(200, Math.round(snap.attack))}
                              onChange={(e) => patchUnitStats(selectedUnit, { attack: Number(e.target.value) })}
                              className="flex-1 accent-[#E6BA64]"
                            />
                            <input
                              type="number"
                              min={1}
                              max={500}
                              value={Math.round(snap.attack)}
                              onChange={(e) =>
                                patchUnitStats(selectedUnit, {
                                  attack: Math.max(1, Math.min(500, Number(e.target.value) || 1)),
                                })
                              }
                              className="w-16 imperial-inset px-1.5 py-1 rounded-sm font-mono-num tabular-nums text-right text-[#F5DFAD]"
                            />
                          </div>
                        </div>

                        {/* Defense */}
                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-[#C7B497]">{T('Pertahanan (DEF)', 'Defense (DEF)')}</span>
                            <span className="text-[#8F7C62] font-mono-num">
                              {T('Default', 'Default')}: {snap.baseStats.defense}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              type="range"
                              min={0}
                              max={80}
                              step={1}
                              value={Math.min(80, Math.round(snap.defense))}
                              onChange={(e) => patchUnitStats(selectedUnit, { defense: Number(e.target.value) })}
                              className="flex-1 accent-[#E6BA64]"
                            />
                            <input
                              type="number"
                              min={0}
                              max={200}
                              value={Math.round(snap.defense)}
                              onChange={(e) =>
                                patchUnitStats(selectedUnit, {
                                  defense: Math.max(0, Math.min(200, Number(e.target.value) || 0)),
                                })
                              }
                              className="w-16 imperial-inset px-1.5 py-1 rounded-sm font-mono-num tabular-nums text-right text-[#F5DFAD]"
                            />
                          </div>
                        </div>

                        {/* Speed */}
                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-[#C7B497]">{T('Kecepatan Gerak', 'Move Speed')}</span>
                            <span className="text-[#8F7C62] font-mono-num">
                              {T('Default', 'Default')}: {snap.baseStats.speed}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              type="range"
                              min={4}
                              max={80}
                              step={1}
                              value={Math.min(80, roundStat(snap.speed, 1))}
                              onChange={(e) => patchUnitStats(selectedUnit, { speed: Number(e.target.value) })}
                              className="flex-1 accent-[#E6BA64]"
                            />
                            <input
                              type="number"
                              min={2}
                              max={120}
                              step={0.5}
                              value={roundStat(snap.speed, 1)}
                              onChange={(e) =>
                                patchUnitStats(selectedUnit, {
                                  speed: Math.max(2, Math.min(120, Number(e.target.value) || 2)),
                                })
                              }
                              className="w-16 imperial-inset px-1.5 py-1 rounded-sm font-mono-num tabular-nums text-right text-[#F5DFAD]"
                            />
                          </div>
                        </div>

                        {/* Range */}
                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-[#C7B497]">{T('Jarak Serang (Range)', 'Attack Range')}</span>
                            <span className="text-[#8F7C62] font-mono-num">
                              {T('Default', 'Default')}: {snap.baseStats.range}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              type="range"
                              min={1}
                              max={420}
                              step={1}
                              value={Math.min(420, Math.round(snap.range))}
                              onChange={(e) => patchUnitStats(selectedUnit, { range: Number(e.target.value) })}
                              className="flex-1 accent-[#E6BA64]"
                            />
                            <input
                              type="number"
                              min={1}
                              max={600}
                              value={Math.round(snap.range)}
                              onChange={(e) =>
                                patchUnitStats(selectedUnit, {
                                  range: Math.max(1, Math.min(600, Number(e.target.value) || 1)),
                                })
                              }
                              className="w-16 imperial-inset px-1.5 py-1 rounded-sm font-mono-num tabular-nums text-right text-[#F5DFAD]"
                            />
                          </div>
                        </div>

                        {/* Siege Damage */}
                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-[#C7B497]">{T('Kerusakan Bangunan', 'Siege Damage')}</span>
                            <span className="text-[#8F7C62] font-mono-num">
                              {T('Default', 'Default')}: {snap.baseStats.siegeDamage}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              type="range"
                              min={0}
                              max={200}
                              step={1}
                              value={Math.min(200, Math.round(snap.siegeDamage))}
                              onChange={(e) => patchUnitStats(selectedUnit, { siegeDamage: Number(e.target.value) })}
                              className="flex-1 accent-[#E6BA64]"
                            />
                            <input
                              type="number"
                              min={0}
                              max={500}
                              value={Math.round(snap.siegeDamage)}
                              onChange={(e) =>
                                patchUnitStats(selectedUnit, {
                                  siegeDamage: Math.max(0, Math.min(500, Number(e.target.value) || 0)),
                                })
                              }
                              className="w-16 imperial-inset px-1.5 py-1 rounded-sm font-mono-num tabular-nums text-right text-[#F5DFAD]"
                            />
                          </div>
                        </div>

                        {/* Retreat / Break likelihood (per-unit) */}
                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-[#C7B497]">{T('Mundur / Ngeper', 'Retreat / Break')}</span>
                            <span className="text-[#8F7C62] font-mono-num">
                              {snap.hasRetreatOverride
                                ? T('override', 'override')
                                : `${T('Default', 'Default')}: ${snap.globalRetreatPct}%`}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={5}
                              value={snap.retreatPct}
                              onChange={(e) => patchUnitStats(selectedUnit, { retreatChancePct: Number(e.target.value) })}
                              className="flex-1 accent-[#E6BA64]"
                            />
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step={5}
                              value={snap.retreatPct}
                              onChange={(e) =>
                                patchUnitStats(selectedUnit, {
                                  retreatChancePct: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                                })
                              }
                              className="w-16 imperial-inset px-1.5 py-1 rounded-sm font-mono-num tabular-nums text-right text-[#F5DFAD]"
                            />
                            {snap.hasRetreatOverride && (
                              <button
                                type="button"
                                title={T('Hapus override — pakai default tema', 'Clear override — use theme default')}
                                onClick={() => patchUnitStats(selectedUnit, { retreatChancePct: undefined })}
                                className="imperial-btn px-1.5 py-1 text-[10px] rounded-sm"
                              >
                                ↺
                              </button>
                            )}
                          </div>
                          <div className="text-[10px] text-[#8F7C62] leading-snug">
                            {T(
                              '0% = hampir tidak pernah mundur · 20% = hanya saat moral ekstrim · >60% mudah ngeper. Override untuk unit ini saja (pertempuran utama; Balance Lab tidak pernah ngeper otomatis).',
                              '0% = almost never retreats · 20% = extreme morale only · >60% breaks easily. Override for this unit only (main battles; Balance Lab never auto-retreats).',
                            )}
                          </div>
                        </div>

                        {/* Per-unit minimum turning radius (ex-General section) */}
                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-[#C7B497]">{T('Radius Belok', 'Turning Radius')}</span>
                            <span className="text-[#8F7C62] font-mono-num">
                              {T('Default', 'Default')}: {roundStat(snap.baseStats.turnRadius ?? 0, 1)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              type="range"
                              min={0}
                              max={20}
                              step={0.5}
                              value={Math.max(0, Math.min(20, roundStat(snap.turnRadius, 1)))}
                              onChange={(e) => patchUnitStats(selectedUnit, { turnRadius: Number(e.target.value) })}
                              className="flex-1 accent-[#E6BA64]"
                            />
                            <input
                              type="number"
                              min={0}
                              max={50}
                              step={0.5}
                              value={roundStat(snap.turnRadius, 1)}
                              onChange={(e) =>
                                patchUnitStats(selectedUnit, {
                                  turnRadius: Math.max(0, Math.min(50, Number(e.target.value) || 0)),
                                })
                              }
                              className="w-16 imperial-inset px-1.5 py-1 rounded-sm font-mono-num tabular-nums text-right text-[#F5DFAD]"
                            />
                          </div>
                          <div className="text-[10px] text-[#8F7C62] leading-snug">
                            {T(
                              '0 = belok instan · nilai besar = putar arah lebih lebar (kavaleri/artileri).',
                              '0 = instant turn · higher = wider turning radius (cavalry/artillery).',
                            )}
                          </div>
                        </div>

                        {/* Squad Count */}
                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-[#C7B497]">{T('Jumlah Prajurit / Regu', 'Soldiers / Squad')}</span>
                            <span className="text-[#8F7C62] font-mono-num">
                              {T('Default', 'Default')}: {snap.baseOpt?.count ?? 20}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              type="range"
                              min={1}
                              max={64}
                              step={1}
                              value={Math.min(64, snap.count)}
                              onChange={(e) => {
                                const c = Math.max(1, Math.min(200, Number(e.target.value) || 1));
                                patchUnitText(selectedUnit, { count: c });
                              }}
                              className="flex-1 accent-[#E6BA64]"
                            />
                            <input
                              type="number"
                              min={1}
                              max={200}
                              value={snap.count}
                              onChange={(e) => {
                                const c = Math.max(1, Math.min(200, Math.round(Number(e.target.value) || 1)));
                                patchUnitText(selectedUnit, { count: c });
                              }}
                              className="w-16 imperial-inset px-1.5 py-1 rounded-sm font-mono-num tabular-nums text-right text-[#99D17B]"
                            />
                          </div>
                        </div>

                        {/* Rate of Attack (/s) */}
                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-[#C7B497]">{T('Rate of Attack (/dtk)', 'Rate of Attack (/s)')}</span>
                            <span className="text-[#8F7C62] font-mono-num">
                              {T('Default', 'Default')}: {snap.baseAttackRate.toFixed(2)}/s ({(1 / Math.max(0.05, snap.baseAttackRate)).toFixed(2)}s)
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              type="range"
                              min={0.1}
                              max={4}
                              step={0.05}
                              value={Math.min(4, Math.max(0.1, snap.attackRate))}
                              onChange={(e) => patchUnitStats(selectedUnit, { attackRate: Number(e.target.value) })}
                              className="flex-1 accent-[#E6BA64]"
                            />
                            <input
                              type="number"
                              min={0.05}
                              max={10}
                              step={0.05}
                              value={Number(snap.attackRate.toFixed(2))}
                              onChange={(e) =>
                                patchUnitStats(selectedUnit, {
                                  attackRate: Math.max(0.05, Math.min(10, Number(e.target.value) || 0.05)),
                                })
                              }
                              className="w-16 imperial-inset px-1.5 py-1 rounded-sm font-mono-num tabular-nums text-right text-[#F5DFAD]"
                            />
                          </div>
                        </div>

                        {/* Scatter (sebaran mendarat proyektil) */}
                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-[#C7B497]">{T('Sebaran Tembak (u)', 'Shot Scatter (u)')}</span>
                            <span className="text-[#8F7C62] font-mono-num">
                              {T('Default', 'Default')}: {snap.baseScatter} u — {T('makin kecil makin akurat', 'lower = more accurate')}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              type="range"
                              min={0}
                              max={40}
                              step={1}
                              value={Math.min(40, Math.max(0, snap.scatter))}
                              onChange={(e) => patchUnitStats(selectedUnit, { scatter: Number(e.target.value) })}
                              className="flex-1 accent-[#E6BA64]"
                            />
                            <input
                              type="number"
                              min={0}
                              max={60}
                              step={1}
                              value={Number(snap.scatter.toFixed(0))}
                              onChange={(e) =>
                                patchUnitStats(selectedUnit, {
                                  scatter: Math.max(0, Math.min(60, Number(e.target.value) || 0)),
                                })
                              }
                              className="w-16 imperial-inset px-1.5 py-1 rounded-sm font-mono-num tabular-nums text-right text-[#F5DFAD]"
                            />
                          </div>
                        </div>

                        {/* Ammo (if applicable) */}
                        {snap.baseStats.ammo != null && (
                          <div className="space-y-1">
                            <div className="flex justify-between text-[11px]">
                              <span className="text-[#C7B497]">{T('Amunisi', 'Ammo')}</span>
                              <span className="text-[#8F7C62] font-mono-num">
                                {T('Default', 'Default')}: {snap.baseStats.ammo}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <input
                                type="range"
                                min={1}
                                max={100}
                                step={1}
                                value={Math.min(100, Math.round(snap.ammo ?? snap.baseStats.ammo))}
                                onChange={(e) => patchUnitStats(selectedUnit, { ammo: Number(e.target.value) })}
                                className="flex-1 accent-[#E6BA64]"
                              />
                              <input
                                type="number"
                                min={1}
                                max={300}
                                value={Math.round(snap.ammo ?? snap.baseStats.ammo)}
                                onChange={(e) =>
                                  patchUnitStats(selectedUnit, {
                                    ammo: Math.max(1, Math.min(300, Number(e.target.value) || 1)),
                                  })
                                }
                                className="w-16 imperial-inset px-1.5 py-1 rounded-sm font-mono-num tabular-nums text-right text-[#F5DFAD]"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                  </section>
                </>
              ) : (
                <>
                  {/* 1. Projectile Visual & Ballistic Settings */}
                  <section className="imperial-inset rounded-sm p-2.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5">
                        <Crosshair className="w-4 h-4 text-[#E6BA64]" />
                        <span className="font-display text-xs font-bold text-[#E6BA64]">
                          {T('Visual & Balistik Proyektil', 'Projectile Visuals & Ballistics')}
                        </span>
                      </div>
                      {hasProjectile && (
                        <span className="text-[10.5px] font-mono-num tabular-nums text-[#8FD4FF]">
                          30m: {b30.launchAngleDeg}° (arc {b30.arcHeight.toFixed(1)}) · 50m: {b50.launchAngleDeg}° (arc {b50.arcHeight.toFixed(1)})
                        </span>
                      )}
                    </div>

                    {!hasProjectile ? (
                      <div className="text-[11px] text-[#9E8B70] py-1">
                        {T(
                          'Unit ini bertarung jarak dekat / dukungan tanpa proyektil. Anda tetap dapat mengatur Efek Dampak (Ledakan, Darah, Pentalan) di bagian bawah.',
                          'This unit fights in melee / support without ballistic projectiles. You can still configure Impact FX (Explosion, Blood, Knockback) below.',
                        )}
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        <label className="space-y-1">
                          <span className="text-[10.5px] text-[#C7B497] block">{T('Warna Proyektil', 'Projectile Color')}</span>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="color"
                              value={rgbToHex([projSpec.color[0], projSpec.color[1], projSpec.color[2]])}
                              onChange={(e) => {
                                const [r, g, b] = hexToRgb01(e.target.value);
                                setProjField(selectedUnit, { color: [r, g, b, projSpec.color[3]] });
                              }}
                              className="w-8 h-7 bg-transparent border border-[#594126] rounded-sm cursor-pointer shrink-0"
                            />
                            <input
                              type="number"
                              min={0.1}
                              max={1}
                              step={0.05}
                              value={roundStat(projSpec.color[3], 2)}
                              onChange={(e) =>
                                setProjField(selectedUnit, {
                                  color: [
                                    projSpec.color[0],
                                    projSpec.color[1],
                                    projSpec.color[2],
                                    Math.max(0.1, Math.min(1, Number(e.target.value) || 0.9)),
                                  ],
                                })
                              }
                              className="w-full imperial-inset px-2 py-1 rounded-sm font-mono-num tabular-nums text-[#F5DFAD]"
                              title="Alpha (0.1..1.0)"
                            />
                          </div>
                        </label>

                        <label className="space-y-1">
                          <span className="text-[10.5px] text-[#C7B497] block">{T('Bentuk', 'Shape')}</span>
                          <select
                            value={projSpec.shape ?? 'line'}
                            onChange={(e) => setProjField(selectedUnit, { shape: e.target.value as ProjectileShape })}
                            className="w-full imperial-inset px-2 py-1 rounded-sm text-[#F5DFAD]"
                          >
                            <option value="line">{T('Garis', 'Line')}</option>
                            <option value="ball">{T('Bola', 'Ball')}</option>
                            <option value="box">{T('Kotak', 'Box')}</option>
                          </select>
                        </label>

                        <label className="space-y-1">
                          <span className="text-[10.5px] text-[#C7B497] block">{T('Mode Cahaya', 'Blend Mode')}</span>
                          <select
                            value={projSpec.blendMode}
                            onChange={(e) =>
                              setProjField(selectedUnit, { blendMode: e.target.value as ProjectileBlendMode })
                            }
                            className="w-full imperial-inset px-2 py-1 rounded-sm text-[#F5DFAD]"
                          >
                            <option value="normal">Normal</option>
                            <option value="additive">Additive (Glow)</option>
                            <option value="subtract">Subtract</option>
                          </select>
                        </label>

                        <label className="space-y-1">
                          <span className="text-[10.5px] text-[#C7B497] block">{T('Kecepatan (m/s)', 'Speed (m/s)')}</span>
                          <input
                            type="number"
                            min={5}
                            max={5000}
                            step={5}
                            value={projSpec.speed}
                            onChange={(e) =>
                              setProjField(selectedUnit, { speed: Math.max(5, Number(e.target.value) || 5) })
                            }
                            className="w-full imperial-inset px-2 py-1 rounded-sm font-mono-num tabular-nums text-[#F5DFAD]"
                          />
                        </label>

                        <label className="space-y-1">
                          <span className="text-[10.5px] text-[#C7B497] block">{T('Panjang Garis', 'Streak Length')}</span>
                          <input
                            type="number"
                            min={0}
                            max={40}
                            step={1}
                            value={projSpec.length}
                            onChange={(e) =>
                              setProjField(selectedUnit, { length: Math.max(0, Number(e.target.value) || 0) })
                            }
                            className="w-full imperial-inset px-2 py-1 rounded-sm font-mono-num tabular-nums text-[#F5DFAD]"
                          />
                        </label>

                        <label className="space-y-1">
                          <span className="text-[10.5px] text-[#C7B497] block">{T('Ukuran (px)', 'Size (px)')}</span>
                          <input
                            type="number"
                            min={1}
                            max={16}
                            step={1}
                            value={projSpec.size ?? 3}
                            onChange={(e) =>
                              setProjField(selectedUnit, { size: Math.max(1, Number(e.target.value) || 1) })
                            }
                            className="w-full imperial-inset px-2 py-1 rounded-sm font-mono-num tabular-nums text-[#F5DFAD]"
                          />
                        </label>

                        <label className="space-y-1">
                          <span className="text-[10.5px] text-[#C7B497] block">{T('Berat (kg)', 'Weight (kg)')}</span>
                          <input
                            type="number"
                            min={0}
                            max={200}
                            step={0.1}
                            value={projSpec.weight}
                            onChange={(e) =>
                              setProjField(selectedUnit, { weight: Math.max(0, Number(e.target.value) || 0) })
                            }
                            className="w-full imperial-inset px-2 py-1 rounded-sm font-mono-num tabular-nums text-[#F5DFAD]"
                          />
                        </label>

                        <label className="space-y-1">
                          <span className="text-[10.5px] text-[#C7B497] block">{T('Radius AoE (0=Tunggal)', 'AoE Radius (0=Single)')}</span>
                          <input
                            type="number"
                            min={0}
                            max={45}
                            step={1}
                            value={projSpec.areaRadius}
                            onChange={(e) =>
                              setProjField(selectedUnit, { areaRadius: Math.max(0, Number(e.target.value) || 0) })
                            }
                            className="w-full imperial-inset px-2 py-1 rounded-sm font-mono-num tabular-nums text-[#F5DFAD]"
                          />
                        </label>

                        <label className="col-span-2 sm:col-span-4 flex items-center gap-2 pt-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(projSpec.trail)}
                            onChange={(e) => setProjField(selectedUnit, { trail: e.target.checked })}
                            className="accent-[#E6BA64]"
                          />
                          <span className="text-[11px] text-[#D6C5AA]">
                            {T('Aktifkan jejak partikel saat terbang (trail)', 'Emit flight trail particles')}
                          </span>
                        </label>
                      </div>
                    )}
                  </section>

                  {/* 2. Attack SFX Choice */}
                  <section className="imperial-inset rounded-sm p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5">
                        <Volume2 className="w-4 h-4 text-[#E6BA64]" />
                        <span className="font-display text-xs font-bold text-[#E6BA64]">
                          {T('Suara Unit: Serang & Kena (SFX)', 'Unit Sound: Attack & Impact (SFX)')}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => previewUnitAttackSfx(impSpec.attackSfx, selectedUnit, selectedDef?.category)}
                        className="imperial-btn px-2.5 py-1 text-[11px] rounded-sm flex items-center gap-1.5 text-[#F5DFAD]"
                      >
                        <Play className="w-3 h-3 text-[#E6BA64]" />
                        <span>{T('Coba Suara', 'Preview Sound')}</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <label className="space-y-1 min-w-0">
                        <span className="block text-[10.5px] text-[#9E8B70]">
                          {T('Saat Menyerang (tembak)', 'On Attack (fire)')}
                        </span>
                        <select
                          value={impSpec.attackSfx}
                          onChange={(e) => {
                            const next = e.target.value as UnitAttackSfxId;
                            setImpactField(selectedUnit, { attackSfx: next });
                            previewUnitAttackSfx(next, selectedUnit, selectedDef?.category);
                          }}
                          className="w-full imperial-inset px-2 py-1.5 rounded-sm text-[#F5DFAD]"
                        >
                          {ATTACK_SFX_OPTIONS.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {isId ? opt.labelId : opt.labelEn}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="space-y-1 min-w-0">
                        <span className="block text-[10.5px] text-[#9E8B70]">
                          {T('Saat Mengenai (impact)', 'On Impact (hit)')}
                        </span>
                        <select
                          value={impSpec.impactSfx}
                          onChange={(e) => {
                            const next = e.target.value as UnitAttackSfxId;
                            setImpactField(selectedUnit, { impactSfx: next });
                            previewUnitAttackSfx(next, selectedUnit, selectedDef?.category);
                          }}
                          className="w-full imperial-inset px-2 py-1.5 rounded-sm text-[#F5DFAD]"
                        >
                          {ATTACK_SFX_OPTIONS.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {isId ? opt.labelId : opt.labelEn}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <div className="text-[10.5px] text-[#9E8B70] leading-snug">
                      {T(
                        'Saat Menyerang = bunyi ketika unit menembak/menyerang. Saat Mengenai = bunyi ketika proyektilnya mengenai target (mis. trebuchet: serang = peluncuran, kena = ledakan). Otomatis = ikuti kategori unit; None = tanpa suara.',
                        'On Attack = sound when the unit fires/attacks. On Impact = sound when its projectile hits (e.g. trebuchet: attack = launch, impact = explosion). Auto = follow unit category; None = silent.',
                      )}
                    </div>
                  </section>

                  {/* 3. Impact FX Controls (Explosion, Blood, Knockback) */}
                  <section className="imperial-inset rounded-sm p-2.5 space-y-2.5">
                    <div>
                      <div className="font-display text-xs font-bold text-[#E6BA64]">
                        {T('Efek Dampak Serangan & Kematian', 'Impact & Kill Effects')}
                      </div>
                      <div className="text-[11px] text-[#9E8B70]">
                        {T(
                          'Atur seberapa dramatis ledakan, percikan darah, dan pentalan prajurit saat diserang unit ini. Serangan AoE (seperti Trebuchet) otomatis mementalkan korban menjauh dari titik jatuh proyektil.',
                          'Tune explosion intensity, blood burst, and knockback distance for kills by this unit. AoE hits fling victims radially away from the projectile landing point.',
                        )}
                      </div>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-3.5">
                      {/* Explosion Intensity */}
                      <div className="space-y-1.5 bg-black/20 p-2.5 rounded-sm border border-white/5">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-[#F5DFAD]">
                            {T('Intensitas Ledakan & Api', 'Explosion & Spark Scale')}
                          </span>
                          <span className="font-mono-num tabular-nums text-[#E6BA64] font-bold">
                            {impSpec.explosionScale.toFixed(1)}×
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={3}
                          step={0.1}
                          value={impSpec.explosionScale}
                          onChange={(e) =>
                            setImpactField(selectedUnit, { explosionScale: Number(e.target.value) })
                          }
                          className="w-full accent-[#E6BA64]"
                        />
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <span className="text-[10.5px] text-[#B6A489]">
                            {T('Warna Ledakan / Percikan', 'Explosion / Spark Color')}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="color"
                              value={rgbToHex(
                                impSpec.explosionColor ?? [projSpec.color[0], projSpec.color[1], projSpec.color[2]],
                              )}
                              onChange={(e) =>
                                setImpactField(selectedUnit, { explosionColor: hexToRgb01(e.target.value) })
                              }
                              className="w-7 h-6 bg-transparent border border-[#594126] rounded-sm cursor-pointer"
                            />
                            {impSpec.explosionColor && (
                              <button
                                type="button"
                                onClick={() => setImpactField(selectedUnit, { clearColor: true })}
                                className="text-[10px] text-[#9E8B70] hover:text-[#F5DFAD]"
                              >
                                {T('Ikut Proyektil', 'Match Projectile')}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Blood Intensity */}
                      <div className="space-y-1.5 bg-black/20 p-2.5 rounded-sm border border-white/5">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-[#F5DFAD]">
                            {T('Efek Darah', 'Blood Splatter Scale')}
                          </span>
                          <span className="font-mono-num tabular-nums text-[#F08A78] font-bold">
                            {impSpec.bloodScale === 0 ? T('Mati', 'Off') : `${impSpec.bloodScale.toFixed(1)}×`}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={3}
                          step={0.1}
                          value={impSpec.bloodScale}
                          onChange={(e) =>
                            setImpactField(selectedUnit, { bloodScale: Number(e.target.value) })
                          }
                          className="w-full accent-[#E6BA64]"
                        />
                        <div className="text-[10px] text-[#8F7C62]">
                          {T('0× = tanpa darah · 1× = standar · 3× = dramatis', '0× = off · 1× = standard · 3× = dramatic')}
                        </div>
                      </div>

                      {/* Knockback Force */}
                      <div className="space-y-1.5 bg-black/20 p-2.5 rounded-sm border border-white/5 sm:col-span-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-[#F5DFAD]">
                            {T('Kekuatan Pentalan (Knockback)', 'Knockback / Fling Force')}
                          </span>
                          <span className="font-mono-num tabular-nums text-[#8FD4FF] font-bold">
                            {impSpec.knockbackScale.toFixed(1)}×
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={3}
                          step={0.1}
                          value={impSpec.knockbackScale}
                          onChange={(e) =>
                            setImpactField(selectedUnit, { knockbackScale: Number(e.target.value) })
                          }
                          className="w-full accent-[#E6BA64]"
                        />
                        <div className="flex justify-between text-[10px] font-mono-num text-[#8F7C62]">
                          <span>0× ({T('Jatuh di tempat', 'Drop in place')})</span>
                          <span>1.0× ({T('Standar', 'Default')})</span>
                          <span>2.0×</span>
                          <span>3.0× ({T('Terpental jauh', 'Heavy launch')})</span>
                        </div>
                      </div>
                    </div>
                  </section>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-3 py-2 border-t border-[#594126] flex items-center justify-between gap-2 flex-wrap shrink-0 bg-[#17110b]/95">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => resetUnit(selectedUnit)}
              className="imperial-btn px-2 py-1 text-[11px] rounded-sm flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{T('Reset Unit Ini', 'Reset Unit')}</span>
            </button>
            <button
              type="button"
              onClick={resetAll}
              className="imperial-btn px-2 py-1 text-[11px] rounded-sm text-[#C7B497]"
            >
              {T('Reset Semua Unit', 'Reset All')}
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {savedPing && (
              <span className="text-xs text-[#7EE092] flex items-center gap-1">
                <Check className="w-3.5 h-3.5" />
                {T('Tersimpan ke tema!', 'Saved to theme!')}
              </span>
            )}
            <button
              type="button"
              onClick={handleApplyOnly}
              className="imperial-btn px-2.5 py-1 text-[11px] rounded-sm"
            >
              {T('Terapkan ke Lab', 'Apply to Lab')}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="imperial-btn-primary px-3 py-1 text-[11px] rounded-sm font-bold flex items-center gap-1.5 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? T('Menyimpan…', 'Saving…') : T('Simpan ke Tema', 'Save to Theme')}</span>
            </button>
          </div>
        </div>
    </>
  );

  if (embedded) {
    return (
      <div className="w-full flex-1 min-h-0 flex flex-col bg-[#17110b]/85 overflow-hidden">
        {panelBody}
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="imperial-panel w-full max-w-5xl h-[92vh] max-h-[900px] flex flex-col rounded-sm shadow-2xl border border-[#8C6A3F]">
        {panelBody}
      </div>
    </div>
  );
};

export default BalanceTuningModal;
