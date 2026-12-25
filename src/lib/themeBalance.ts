import { UNIT_DEFINITIONS } from '../data/campaigns';
import type { ThemeBalanceMode, UnitTypeId } from '../types/game';
import type { VoxelThemeData } from './voxelThemes';

export const BALANCE_MIN_MULT = 0.45;
export const BALANCE_MAX_MULT = 2.25;

export const THEME_BALANCE_MODES: ReadonlyArray<{
  id: ThemeBalanceMode;
  labelId: string;
  labelEn: string;
}> = [
  { id: 'composite', labelId: 'Komposit (HP + ATK)', labelEn: 'Composite (HP + ATK)' },
  { id: 'total_hp', labelId: 'Total HP Unit', labelEn: 'Total Unit HP' },
  { id: 'total_attack', labelId: 'Total Attack Unit', labelEn: 'Total Unit Attack' },
  { id: 'total_cost', labelId: 'Total Harga Unit', labelEn: 'Total Unit Cost' },
  { id: 'none', labelId: 'Tanpa Balance', labelEn: 'No Balancing' },
];

export interface ThemePowerBreakdown {
  totalHp: number;
  totalAttack: number;
  totalCost: number;
  unitCount: number;
}

export interface ThemeBalanceResult {
  mode: ThemeBalanceMode;
  main: ThemePowerBreakdown;
  guest: ThemePowerBreakdown;
  hpMultiplier: number;
  atkMultiplier: number;
  rawRatio: number;
  effectiveUnitStats: Record<string, Record<string, number | undefined>>;
}

function clampMult(v: number): number {
  if (!Number.isFinite(v) || v <= 0) return 1;
  return Math.min(BALANCE_MAX_MULT, Math.max(BALANCE_MIN_MULT, v));
}

function mergeUnitStatsForTheme(
  theme?: Pick<VoxelThemeData, 'unitStats'> | null,
  localUnitStats?: Record<string, unknown> | null,
): Record<string, Record<string, number | undefined>> {
  const out: Record<string, Record<string, number | undefined>> = {};
  for (const [id, def] of Object.entries(UNIT_DEFINITIONS)) {
    const merged: Record<string, number | undefined> = { ...def.stats };
    const serverOv = theme?.unitStats?.[id];
    if (serverOv && typeof serverOv === 'object') {
      for (const [k, v] of Object.entries(serverOv)) {
        if (typeof v === 'number' && Number.isFinite(v)) merged[k] = v;
      }
    }
    const localOv = localUnitStats?.[id];
    if (localOv && typeof localOv === 'object') {
      for (const [k, v] of Object.entries(localOv as Record<string, unknown>)) {
        if (typeof v === 'number' && Number.isFinite(v)) merged[k] = v;
      }
    }
    out[id] = merged;
  }
  return out;
}

export function computeThemePower(
  theme?: Pick<VoxelThemeData, 'unitStats' | 'textConfig'> | null,
  localUnitStats?: Record<string, unknown> | null,
): ThemePowerBreakdown {
  const statsMap = mergeUnitStatsForTheme(theme, localUnitStats);
  let totalHp = 0;
  let totalAttack = 0;
  let totalCost = 0;
  let unitCount = 0;

  for (const [id, def] of Object.entries(UNIT_DEFINITIONS)) {
    const st = statsMap[id];
    const tcUnit = theme?.textConfig?.units?.[id];
    const count =
      typeof tcUnit?.count === 'number' && Number.isFinite(tcUnit.count) && tcUnit.count > 0
        ? tcUnit.count
        : Math.max(1, Number(st.soldiersPerSquad ?? def.stats.soldiersPerSquad ?? 1));
    const hp = Math.max(1, Number(st.hp ?? def.stats.hp ?? 1));
    const atk = Math.max(0, Number(st.attack ?? def.stats.attack ?? 0));
    const goldCost =
      typeof tcUnit?.goldCost === 'number' && Number.isFinite(tcUnit.goldCost) && tcUnit.goldCost >= 0
        ? tcUnit.goldCost
        : def.cost.gold;
    const grainCost =
      typeof tcUnit?.grainCost === 'number' && Number.isFinite(tcUnit.grainCost) && tcUnit.grainCost >= 0
        ? tcUnit.grainCost
        : def.cost.grain;

    totalHp += hp * count;
    totalAttack += atk * count;
    totalCost += goldCost + grainCost * 0.5;
    unitCount += 1;
  }

  return {
    totalHp: Math.round(totalHp),
    totalAttack: Math.round(totalAttack),
    totalCost: Math.round(totalCost),
    unitCount,
  };
}

/**
 * Compute fairness multipliers for a guest theme relative to the main theme,
 * and return the scaled effective unit stats map ready for siegeEngine.
 */
export function computeThemeBalance(
  mainTheme: Pick<VoxelThemeData, 'unitStats' | 'textConfig'> | null | undefined,
  guestTheme: Pick<VoxelThemeData, 'unitStats' | 'textConfig'> | null | undefined,
  mode: ThemeBalanceMode = 'composite',
  mainLocalUnitStats?: Record<string, unknown> | null,
  guestLocalUnitStats?: Record<string, unknown> | null,
): ThemeBalanceResult {
  const main = computeThemePower(mainTheme, mainLocalUnitStats);
  const guest = computeThemePower(guestTheme, guestLocalUnitStats);
  const rawStats = mergeUnitStatsForTheme(guestTheme, guestLocalUnitStats);

  let hpMultiplier = 1;
  let atkMultiplier = 1;
  let rawRatio = 1;

  if (mode === 'total_hp') {
    rawRatio = guest.totalHp > 0 ? main.totalHp / guest.totalHp : 1;
    hpMultiplier = clampMult(rawRatio);
  } else if (mode === 'total_attack') {
    rawRatio = guest.totalAttack > 0 ? main.totalAttack / guest.totalAttack : 1;
    atkMultiplier = clampMult(rawRatio);
  } else if (mode === 'total_cost') {
    rawRatio = guest.totalCost > 0 ? main.totalCost / guest.totalCost : 1;
    const m = clampMult(Math.sqrt(Math.max(0.01, rawRatio)));
    hpMultiplier = m;
    atkMultiplier = m;
  } else if (mode === 'composite') {
    const hpRatio = guest.totalHp > 0 ? main.totalHp / guest.totalHp : 1;
    const atkRatio = guest.totalAttack > 0 ? main.totalAttack / guest.totalAttack : 1;
    rawRatio = Math.sqrt(Math.max(0.01, hpRatio * atkRatio));
    hpMultiplier = clampMult(Math.sqrt(Math.max(0.01, hpRatio)));
    atkMultiplier = clampMult(Math.sqrt(Math.max(0.01, atkRatio)));
  }

  const effectiveUnitStats: Record<string, Record<string, number | undefined>> = {};
  for (const id of Object.keys(UNIT_DEFINITIONS) as UnitTypeId[]) {
    const st = { ...rawStats[id] };
    if (hpMultiplier !== 1 && typeof st.hp === 'number') {
      st.hp = Math.max(1, Math.round(st.hp * hpMultiplier));
    }
    if (atkMultiplier !== 1 && typeof st.attack === 'number') {
      st.attack = Math.max(1, Math.round(st.attack * atkMultiplier));
    }
    effectiveUnitStats[id] = st;
  }

  return {
    mode,
    main,
    guest,
    hpMultiplier: Number(hpMultiplier.toFixed(3)),
    atkMultiplier: Number(atkMultiplier.toFixed(3)),
    rawRatio: Number(rawRatio.toFixed(3)),
    effectiveUnitStats,
  };
}
