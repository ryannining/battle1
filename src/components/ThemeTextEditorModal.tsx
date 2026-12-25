import React, { useState } from 'react';
import { Check, Crosshair, RotateCcw, Type, X } from 'lucide-react';
import { UNIT_DEFINITIONS } from '../data/campaigns';
import { calcBallisticProjectile } from '../engine/siegeEngine';
import type { LanguageMode, ProjectileBlendMode, ProjectileShape, UnitProjectileSpec, UnitTypeId } from '../types/game';
import type { VoxelThemeTextConfig } from '../lib/voxelThemes';

interface ThemeTextEditorModalProps {
  themeId: string;
  themeName: string;
  initialConfig?: VoxelThemeTextConfig;
  lang: LanguageMode;
  onSave: (nextConfig: VoxelThemeTextConfig) => Promise<void> | void;
  onClose: () => void;
}

const ACTIVE_UNITS: { id: UnitTypeId; fallbackShort: string; fallbackLabel: string; defaultCount: number }[] = [
  { id: 'shieldman', fallbackShort: 'Garda', fallbackLabel: 'Frontline Guard', defaultCount: 32 },
  { id: 'spearman', fallbackShort: 'Dekat', fallbackLabel: 'Melee Attacker', defaultCount: 34 },
  { id: 'archer', fallbackShort: 'J.Jauh', fallbackLabel: 'Ranged Attacker', defaultCount: 30 },
  { id: 'fire_archer', fallbackShort: 'Ledak/Api', fallbackLabel: 'Siege Ranged', defaultCount: 28 },
  { id: 'heavy_cavalry', fallbackShort: 'S.Cepat', fallbackLabel: 'Fast Assault', defaultCount: 22 },
  { id: 'direct_artillery', fallbackShort: 'Art.Lurus', fallbackLabel: 'Direct Artillery', defaultCount: 6 },
  { id: 'field_medic', fallbackShort: 'Medis', fallbackLabel: 'Field Medic', defaultCount: 8 },
  { id: 'heavy_artillery', fallbackShort: 'Art.Berat', fallbackLabel: 'Heavy Artillery', defaultCount: 3 },
];

const RANGED_PROJECTILE_UNITS: { id: UnitTypeId; title: string }[] = [
  { id: 'archer', title: 'Ranged Attacker (archer)' },
  { id: 'fire_archer', title: 'Siege Ranged (fire_archer)' },
  { id: 'special_unit', title: 'Specialist Ranged (special_unit)' },
  { id: 'crossbowman', title: 'Precision Ranged (crossbowman)' },
  { id: 'horse_archer', title: 'Mobile Skirmisher (horse_archer)' },
  { id: 'direct_artillery', title: 'Direct Artillery (direct_artillery)' },
  { id: 'heavy_artillery', title: 'Heavy Artillery (heavy_artillery)' },
];

function rgbaToHex(c: [number, number, number, number]): string {
  const ch = (n: number) => Math.max(0, Math.min(255, Math.round(n * 255))).toString(16).padStart(2, '0');
  return `#${ch(c[0])}${ch(c[1])}${ch(c[2])}`;
}

function hexToRgb01(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [1, 1, 1];
  return [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
  ];
}

const ERA_PRESETS: { id: string; label: string; config: VoxelThemeTextConfig }[] = [
  {
    id: 'generic',
    label: 'Generik',
    config: {},
  },
  {
    id: 'prehistoric',
    label: 'Prasejarah',
    config: {
      commanderName: 'Kepala Suku',
      commanderSubtitle: 'Semangat Suku',
      playerFactionTag: 'KLM',
      enemyFactionTag: 'RIV',
      camBase: 'Perkampungan',
      camMid: 'Padang',
      camEnemy: 'Lawan',
      repairTitle: 'Perbaikan Gubuk',
      recruitTitle: 'Panggil Pemburu',
      buffs: {
        fire: { name: 'Teriakan Api', effect: '+45% Daya Hantam (12d)' },
        speed: { name: 'Tabuh Kayu', effect: '+35% Kecepatan Lari (12d)' },
        defense: { name: 'Kulit Batu', effect: '-30% Kerusakan Masuk (12d)' },
      },
      units: {
        shieldman: { shortLabel: 'Tameng', label: 'Penjaga Tameng Kayu' },
        spearman: { shortLabel: 'Tombak', label: 'Pemburu Tombak Batu' },
        archer: { shortLabel: 'Pengumpan', label: 'Pelempar Batu / Busur' },
        fire_archer: { shortLabel: 'Obor', label: 'Pelempar Obor Api' },
        heavy_cavalry: { shortLabel: 'Mamut', label: 'Penunggang Hewan Purba' },
        direct_artillery: { shortLabel: 'Pelontar', label: 'Pelontar Kayu Datar' },
        field_medic: { shortLabel: 'Dukun', label: 'Tabib Ramuan' },
        heavy_artillery: { shortLabel: 'Ketapel', label: 'Ketapel Batu Raksasa' },
      },
      projectiles: {
        archer: { shape: 'ball', speed: 30, length: 3, weight: 0.15, areaRadius: 0, color: [0.76, 0.72, 0.65, 0.95], blendMode: 'normal', size: 3 },
        fire_archer: { shape: 'ball', speed: 28, length: 5, weight: 0.35, areaRadius: 7, color: [1.0, 0.55, 0.15, 0.95], blendMode: 'additive', trail: true, size: 3 },
        direct_artillery: { shape: 'line', speed: 68, length: 6, weight: 4.0, areaRadius: 0, color: [0.72, 0.52, 0.32, 0.95], blendMode: 'normal', size: 3 },
        heavy_artillery: { shape: 'ball', speed: 26, length: 0, weight: 32, areaRadius: 13, color: [0.68, 0.62, 0.55, 1.0], blendMode: 'normal', trail: false, size: 5 },
      },
    },
  },
  {
    id: 'classical',
    label: 'Klasik / 3 Kerajaan',
    config: {
      commanderName: 'Liu Bei',
      commanderSubtitle: 'Buff Taktis',
      playerFactionTag: 'SHU',
      enemyFactionTag: 'WEI',
      camBase: 'Benteng',
      camMid: 'Lembah',
      camEnemy: 'Musuh',
      repairTitle: 'Perbaikan Benteng',
      recruitTitle: 'Rekrut Pasukan',
      buffs: {
        fire: { name: 'Panah Api', effect: '+45% Serbuan Api (12d)' },
        speed: { name: 'Genderang', effect: '+35% Serang & Gerak (12d)' },
        defense: { name: 'Perisai', effect: '-30% Kerusakan Masuk (12d)' },
      },
      units: {
        shieldman: { shortLabel: 'Perisai', label: 'Pasukan Perisai' },
        spearman: { shortLabel: 'Tombak', label: 'Prajurit Tombak' },
        archer: { shortLabel: 'Pemanah', label: 'Pemanah' },
        fire_archer: { shortLabel: 'Panah Api', label: 'Pemanah Api' },
        heavy_cavalry: { shortLabel: 'Kavaleri', label: 'Kavaleri Berat' },
        direct_artillery: { shortLabel: 'Balista', label: 'Balista Berat' },
        field_medic: { shortLabel: 'Tabib', label: 'Tabib Medan' },
        heavy_artillery: { shortLabel: 'Manjanik', label: 'Baterai Manjanik' },
      },
      projectiles: {
        archer: { shape: 'line', speed: 38, length: 4, weight: 0.05, areaRadius: 0, color: [0.94, 0.89, 0.78, 0.95], blendMode: 'normal', size: 2 },
        fire_archer: { shape: 'box', speed: 36, length: 5, weight: 0.12, areaRadius: 8, color: [1.0, 0.62, 0.18, 0.98], blendMode: 'additive', trail: true, size: 3 },
        direct_artillery: { shape: 'line', speed: 135, length: 7, weight: 2.5, areaRadius: 0, color: [0.95, 0.88, 0.72, 0.96], blendMode: 'normal', size: 3 },
        heavy_artillery: { shape: 'ball', speed: 34, length: 0, weight: 28, areaRadius: 13, color: [1.0, 0.55, 0.16, 1.0], blendMode: 'normal', trail: true, size: 5 },
      },
    },
  },
  {
    id: 'modern20c',
    label: 'Modern 20c (Peluru)',
    config: {
      commanderName: 'Komandan Sektor',
      commanderSubtitle: 'Dukungan Taktis',
      playerFactionTag: 'BLU',
      enemyFactionTag: 'RED',
      camBase: 'Markas',
      camMid: 'Lembah',
      camEnemy: 'Musuh',
      repairTitle: 'Perbaikan Markas',
      recruitTitle: 'Kerahkan Unit',
      buffs: {
        fire: { name: 'Barrage Api', effect: '+45% Daya Tembak (12d)' },
        speed: { name: 'Stimulan', effect: '+35% Laju Serbu (12d)' },
        defense: { name: 'Lapis Baja', effect: '-30% Kerusakan Masuk (12d)' },
      },
      units: {
        shieldman: { shortLabel: 'Tameng', label: 'Infanteri Tameng Baja' },
        spearman: { shortLabel: 'Serbu', label: 'Infanteri Serbu' },
        archer: { shortLabel: 'Senapan', label: 'Pasukan Senapan (Rifle)' },
        fire_archer: { shortLabel: 'Bazoka', label: 'Pelontar Roket / Granat' },
        heavy_cavalry: { shortLabel: 'Tank', label: 'Kendaraan Tempur Cepat' },
        direct_artillery: { shortLabel: 'Meriam AT', label: 'Meriam Anti-Armor' },
        field_medic: { shortLabel: 'Medis', label: 'Medis Tempur' },
        heavy_artillery: { shortLabel: 'Howitzer', label: 'Artileri Howitzer' },
      },
      projectiles: {
        archer: { shape: 'line', speed: 700, length: 12, weight: 0.01, areaRadius: 0, color: [1.0, 0.86, 0.36, 0.88], blendMode: 'normal', trail: false, size: 2 },
        crossbowman: { shape: 'line', speed: 850, length: 14, weight: 0.015, areaRadius: 0, color: [1.0, 0.94, 0.65, 0.92], blendMode: 'normal', size: 2 },
        fire_archer: { shape: 'line', speed: 120, length: 8, weight: 1.8, areaRadius: 9, color: [1.0, 0.45, 0.14, 0.95], blendMode: 'additive', trail: true, size: 3 },
        special_unit: { shape: 'line', speed: 780, length: 13, weight: 0.01, areaRadius: 0, color: [1.0, 0.84, 0.30, 0.90], blendMode: 'normal', size: 2 },
        horse_archer: { shape: 'line', speed: 620, length: 11, weight: 0.01, areaRadius: 0, color: [1.0, 0.84, 0.36, 0.85], blendMode: 'normal', size: 2 },
        direct_artillery: { shape: 'line', speed: 420, length: 14, weight: 6.5, areaRadius: 6, color: [1.0, 0.72, 0.25, 0.96], blendMode: 'normal', size: 3 },
        heavy_artillery: { shape: 'ball', speed: 52, length: 0, weight: 30, areaRadius: 14, color: [1.0, 0.58, 0.18, 1.0], blendMode: 'normal', trail: true, size: 5 },
      },
    },
  },
  {
    id: 'future',
    label: 'Masa Depan (Laser)',
    config: {
      commanderName: 'Commander Nova',
      commanderSubtitle: 'Tactical Matrix',
      playerFactionTag: 'SOL',
      enemyFactionTag: 'XEN',
      camBase: 'Citadel',
      camMid: 'Sektor',
      camEnemy: 'Musuh',
      repairTitle: 'Nano-Repair Base',
      recruitTitle: 'Deploy Squads',
      buffs: {
        fire: { name: 'Overcharge', effect: '+45% Energy Output (12d)' },
        speed: { name: 'Turbo Pulse', effect: '+35% Speed & Fire Rate (12d)' },
        defense: { name: 'Aegis Shield', effect: '-30% Damage Taken (12d)' },
      },
      units: {
        shieldman: { shortLabel: 'Exo-Guard', label: 'Exo-Shield Vanguard' },
        spearman: { shortLabel: 'Shock', label: 'Plasma Blade Trooper' },
        archer: { shortLabel: 'Laser', label: 'Pulse Ranged Attacker' },
        fire_archer: { shortLabel: 'Pyro', label: 'Plasma Demolitionist' },
        heavy_cavalry: { shortLabel: 'Hover', label: 'Hover Assault Unit' },
        direct_artillery: { shortLabel: 'Railgun', label: 'Heavy Rail Cannon' },
        field_medic: { shortLabel: 'Medbot', label: 'Nano Field Medic' },
        heavy_artillery: { shortLabel: 'Mortar', label: 'Plasma Artillery' },
      },
      projectiles: {
        archer: { shape: 'line', speed: 2500, length: 14, weight: 0, areaRadius: 0, color: [0.25, 0.90, 1.0, 0.85], blendMode: 'additive', size: 2 },
        fire_archer: { shape: 'line', speed: 180, length: 9, weight: 0.5, areaRadius: 10, color: [1.0, 0.42, 0.18, 0.95], blendMode: 'additive', trail: true, size: 3 },
        direct_artillery: { shape: 'line', speed: 1800, length: 16, weight: 0, areaRadius: 5, color: [0.35, 0.95, 1.0, 0.92], blendMode: 'additive', size: 3 },
        heavy_artillery: { shape: 'ball', speed: 48, length: 0, weight: 22, areaRadius: 14, color: [0.25, 0.95, 1.0, 0.95], blendMode: 'additive', trail: true, size: 5 },
      },
    },
  },
];

export default function ThemeTextEditorModal({
  themeId,
  themeName,
  initialConfig,
  lang,
  onSave,
  onClose,
}: ThemeTextEditorModalProps) {
  const [draft, setDraft] = useState<VoxelThemeTextConfig>(() => structuredClone(initialConfig ?? {}));
  const [tab, setTab] = useState<'texts' | 'projectiles'>('texts');
  const [saving, setSaving] = useState(false);

  const L = (id: string, en: string) => (lang === 'en' ? en : id);

  const setUnitField = (unitId: UnitTypeId, field: 'shortLabel' | 'label' | 'count', val: string | number | undefined) => {
    setDraft((prev) => ({
      ...prev,
      units: {
        ...(prev.units ?? {}),
        [unitId]: {
          ...(prev.units?.[unitId] ?? {}),
          [field]: val,
        },
      },
    }));
  };

  const setBuffField = (buffId: 'fire' | 'speed' | 'defense', field: 'name' | 'effect', val: string) => {
    setDraft((prev) => ({
      ...prev,
      buffs: {
        ...(prev.buffs ?? {}),
        [buffId]: {
          ...(prev.buffs?.[buffId] ?? {}),
          [field]: val,
        },
      },
    }));
  };

  const getProjSpec = (unitId: UnitTypeId): UnitProjectileSpec => {
    const def = UNIT_DEFINITIONS[unitId]?.projectile ?? {
      shape: 'line' as ProjectileShape,
      speed: 38,
      length: 4,
      weight: 0.05,
      areaRadius: 0,
      color: [0.94, 0.89, 0.78, 0.95],
      blendMode: 'normal',
      size: 2,
    };
    const cur = draft.projectiles?.[unitId] ?? {};
    const len = cur.length ?? def.length;
    return {
      shape: cur.shape ?? def.shape ?? (len > 0 ? 'line' : 'ball'),
      speed: cur.speed ?? def.speed,
      length: len,
      weight: cur.weight ?? def.weight,
      areaRadius: cur.areaRadius ?? def.areaRadius,
      color: (cur.color as [number, number, number, number] | undefined) ?? def.color,
      blendMode: cur.blendMode ?? def.blendMode,
      trail: cur.trail ?? def.trail,
      size: cur.size ?? def.size ?? 4,
    };
  };

  const setProjField = (unitId: UnitTypeId, patch: Partial<UnitProjectileSpec>) => {
    const cur = getProjSpec(unitId);
    setDraft((prev) => ({
      ...prev,
      projectiles: {
        ...(prev.projectiles ?? {}),
        [unitId]: {
          ...cur,
          ...patch,
        },
      },
    }));
  };

  const handleApply = async () => {
    setSaving(true);
    try {
      await onSave(draft);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="imperial-panel w-full max-w-4xl max-h-[90vh] flex flex-col rounded-sm shadow-2xl border border-[#8C6A3F]">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#594126]">
          <div className="flex items-center gap-2">
            {tab === 'texts' ? (
              <Type className="w-4 h-4 text-[#E6BA64]" />
            ) : (
              <Crosshair className="w-4 h-4 text-[#E6BA64]" />
            )}
            <div>
              <h3 className="font-display text-sm font-bold text-[#F5DFAD]">
                {L('Customisasi Teks & Proyektil Tema', 'Customize Theme Texts & Projectiles')}
              </h3>
              <p className="text-[11px] text-[#B6A489]">
                {L('Tema aktif:', 'Active theme:')} <span className="text-[#FDE68A] font-semibold">{themeName}</span> ({themeId})
              </p>
            </div>
          </div>
          <button onClick={onClose} className="imperial-btn p-1.5 rounded-sm">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Era Quick Presets + Tabs */}
        <div className="px-4 py-2 border-b border-[#47331F] bg-[#19120C] flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[10px] text-[#B6A489] mr-1">{L('Templat Era:', 'Era Presets:')}</span>
            {ERA_PRESETS.map((p) => (
              <button
                key={p.id}
                onClick={() => setDraft(structuredClone(p.config))}
                className="imperial-btn px-2 py-1 text-[11px] rounded-sm"
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1 bg-[#120D08] p-0.5 border border-[#594126] rounded-sm">
            <button
              onClick={() => setTab('texts')}
              className={`px-2.5 py-1 text-[11px] rounded-sm ${tab === 'texts' ? 'imperial-btn-primary font-bold' : 'text-[#B6A489]'}`}
            >
              {L('Teks UI & Unit', 'UI & Unit Texts')}
            </button>
            <button
              onClick={() => setTab('projectiles')}
              className={`px-2.5 py-1 text-[11px] rounded-sm ${tab === 'projectiles' ? 'imperial-btn-primary font-bold' : 'text-[#B6A489]'}`}
            >
              {L('Proyektil Balistik', 'Projectiles')}
            </button>
          </div>
        </div>

        {tab === 'texts' ? (
          <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
            {/* Commander, Factions, Camera & Panels */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <label className="space-y-1">
                <span className="text-[10px] text-[#C7B497] block">{L('Nama Komandan', 'Commander Name')}</span>
                <input
                  value={draft.commanderName ?? ''}
                  onChange={(e) => setDraft((p) => ({ ...p, commanderName: e.target.value }))}
                  placeholder="Komandan Medan"
                  className="w-full imperial-inset px-2 py-1 rounded-sm text-[#F5DFAD]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[#C7B497] block">{L('Subjudul Buff', 'Buff Subtitle')}</span>
                <input
                  value={draft.commanderSubtitle ?? ''}
                  onChange={(e) => setDraft((p) => ({ ...p, commanderSubtitle: e.target.value }))}
                  placeholder="Buff Taktis"
                  className="w-full imperial-inset px-2 py-1 rounded-sm text-[#F5DFAD]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[#C7B497] block">{L('Tag Faksi Anda', 'Player Tag')}</span>
                <input
                  value={draft.playerFactionTag ?? ''}
                  onChange={(e) => setDraft((p) => ({ ...p, playerFactionTag: e.target.value }))}
                  placeholder="P1"
                  className="w-full imperial-inset px-2 py-1 rounded-sm text-[#F5DFAD]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[#C7B497] block">{L('Tag Faksi Musuh', 'Enemy Tag')}</span>
                <input
                  value={draft.enemyFactionTag ?? ''}
                  onChange={(e) => setDraft((p) => ({ ...p, enemyFactionTag: e.target.value }))}
                  placeholder="AI"
                  className="w-full imperial-inset px-2 py-1 rounded-sm text-[#F5DFAD]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[#C7B497] block">{L('Kamera Markas', 'Base Cam')}</span>
                <input
                  value={draft.camBase ?? ''}
                  onChange={(e) => setDraft((p) => ({ ...p, camBase: e.target.value }))}
                  placeholder={L('Markas', 'Base')}
                  className="w-full imperial-inset px-2 py-1 rounded-sm text-[#F5DFAD]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[#C7B497] block">{L('Kamera Tengah', 'Center Cam')}</span>
                <input
                  value={draft.camMid ?? ''}
                  onChange={(e) => setDraft((p) => ({ ...p, camMid: e.target.value }))}
                  placeholder={L('Tengah', 'Center')}
                  className="w-full imperial-inset px-2 py-1 rounded-sm text-[#F5DFAD]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[#C7B497] block">{L('Kamera Musuh', 'Enemy Cam')}</span>
                <input
                  value={draft.camEnemy ?? ''}
                  onChange={(e) => setDraft((p) => ({ ...p, camEnemy: e.target.value }))}
                  placeholder={L('Musuh', 'Enemy')}
                  className="w-full imperial-inset px-2 py-1 rounded-sm text-[#F5DFAD]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[#C7B497] block">{L('Judul Perbaikan', 'Repair Title')}</span>
                <input
                  value={draft.repairTitle ?? ''}
                  onChange={(e) => setDraft((p) => ({ ...p, repairTitle: e.target.value }))}
                  placeholder={L('Perbaikan Markas', 'Base Repair')}
                  className="w-full imperial-inset px-2 py-1 rounded-sm text-[#F5DFAD]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[#C7B497] block">{L('Nama Sumber Uang', 'Money Resource')}</span>
                <input
                  value={draft.moneyLabel ?? draft.goldLabel ?? ''}
                  onChange={(e) => setDraft((p) => ({ ...p, moneyLabel: e.target.value, goldLabel: e.target.value }))}
                  placeholder={L('Uang', 'Money')}
                  className="w-full imperial-inset px-2 py-1 rounded-sm text-[#F5DFAD]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[#C7B497] block">{L('Nama Sumber Goods', 'Goods Resource')}</span>
                <input
                  value={draft.goodsLabel ?? draft.grainLabel ?? ''}
                  onChange={(e) => setDraft((p) => ({ ...p, goodsLabel: e.target.value, grainLabel: e.target.value }))}
                  placeholder="Goods"
                  className="w-full imperial-inset px-2 py-1 rounded-sm text-[#F5DFAD]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-[#C7B497] block">{L('Kurs Tukar (Goods = 1 Gold)', 'Trade Rate (Goods = 1 Gold)')}</span>
                <input
                  type="number"
                  min={0.5}
                  max={50}
                  step={0.5}
                  value={draft.goodsPerGoldRate ?? 2}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setDraft((p) => ({
                      ...p,
                      goodsPerGoldRate: Number.isFinite(v) && v >= 0.5 ? Math.min(50, v) : 2,
                    }));
                  }}
                  placeholder="2"
                  className="w-full imperial-inset px-2 py-1 rounded-sm text-[#F5DFAD]"
                />
              </label>
            </div>

            {/* Tactical Buffs */}
            <div className="border-t border-[#47331F] pt-3 space-y-2">
              <div className="font-display font-bold text-[#E6BA64] text-[11px]">
                {L('3 Tombol Buff Taktis', '3 Tactical Buff Buttons')}
              </div>
              <div className="grid sm:grid-cols-3 gap-2">
                {(
                  [
                    ['fire', L('Serbu Kuat', 'Power Surge'), '+45% Attack (12s)'],
                    ['speed', L('Gerak Cepat', 'Rapid Pace'), '+35% Speed & Atk (12s)'],
                    ['defense', L('Pertahanan', 'Fortify'), '-30% Damage Taken (12s)'],
                  ] as const
                ).map(([bId, defName, defEff]) => (
                  <div key={bId} className="bg-[#18120C] border border-[#47331F] p-2 rounded-sm space-y-1">
                    <input
                      value={draft.buffs?.[bId]?.name ?? ''}
                      onChange={(e) => setBuffField(bId, 'name', e.target.value)}
                      placeholder={defName}
                      className="w-full imperial-inset px-2 py-1 rounded-sm text-[#F5DFAD] font-semibold"
                    />
                    <input
                      value={draft.buffs?.[bId]?.effect ?? ''}
                      onChange={(e) => setBuffField(bId, 'effect', e.target.value)}
                      placeholder={defEff}
                      className="w-full imperial-inset px-2 py-1 rounded-sm text-[10px] text-[#B6A489]"
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* 8 Recruitable Units */}
            <div className="border-t border-[#47331F] pt-3 space-y-2">
              <div className="font-display font-bold text-[#E6BA64] text-[11px]">
                {L('Nama & Jumlah Unit per Rekrutmen (Kosongkan = Default)', '8 Recruit Units: Label & Squad Size (Empty = Default)')}
              </div>
              <div className="grid sm:grid-cols-2 gap-2">
                {ACTIVE_UNITS.map((u) => (
                  <div key={u.id} className="bg-[#18120C] border border-[#47331F] p-2 rounded-sm grid grid-cols-12 gap-1.5 items-center">
                    <span className="col-span-3 text-[10px] font-mono-num text-[#B6A489] truncate" title={u.id}>
                      {u.id}
                    </span>
                    <input
                      value={draft.units?.[u.id]?.shortLabel ?? ''}
                      onChange={(e) => setUnitField(u.id, 'shortLabel', e.target.value)}
                      placeholder={u.fallbackShort}
                      className="col-span-3 imperial-inset px-1.5 py-1 rounded-sm text-[#F5DFAD]"
                      title={L('Label tombol pendek', 'Short button label')}
                    />
                    <input
                      value={draft.units?.[u.id]?.label ?? ''}
                      onChange={(e) => setUnitField(u.id, 'label', e.target.value)}
                      placeholder={u.fallbackLabel}
                      className="col-span-4 imperial-inset px-1.5 py-1 rounded-sm text-[#D6C5AA]"
                      title={L('Nama lengkap / tooltip', 'Full unit name')}
                    />
                    <input
                      type="number"
                      min={1}
                      max={200}
                      value={draft.units?.[u.id]?.count ?? ''}
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        setUnitField(u.id, 'count', raw ? Math.max(1, Math.min(200, Math.round(Number(raw) || 1))) : undefined);
                      }}
                      placeholder={`${u.defaultCount}`}
                      className="col-span-2 imperial-inset px-1.5 py-1 rounded-sm font-mono-num text-[#99D17B] text-center"
                      title={L('Jumlah unit per 1x rekrutmen', 'Units spawned per recruit')}
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-4 space-y-2.5 text-xs">
            <p className="text-[11px] text-[#B6A489]">
              {L(
                'Atur fisika & visual proyektil tiap unit jarak jauh: kecepatan (m/s), panjang garis (0=bulat/peluru/batu), berat (kg), radius area (0=single target), warna RGBA, dan blend mode (laser=additive, peluru/panah=normal). Engine otomatis menghitung sudut tembak (launch angle) dari jarak 30–50m.',
                'Configure projectile physics & look per ranged unit: velocity (m/s), streak length (0=orb), weight (kg), AoE radius (0=single target), RGBA color, and blend mode. Ballistic launch angle is computed automatically from distance.',
              )}
            </p>
            {RANGED_PROJECTILE_UNITS.map((u) => {
              const spec = getProjSpec(u.id);
              const b30 = calcBallisticProjectile(100, spec); // 100 units = 30m
              const b50 = calcBallisticProjectile(167, spec); // 167 units = 50m
              const customName = draft.units?.[u.id]?.label;
              return (
                <div key={u.id} className="bg-[#18120C] border border-[#47331F] p-2.5 rounded-sm space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-display font-bold text-[#F5DFAD]">
                      {customName ? `${customName} (${u.id})` : u.title}
                    </span>
                    <span className="text-[10px] font-mono-num text-[#8FD4FF]">
                      30m: {b30.launchAngleDeg}° (arc {b30.arcHeight.toFixed(1)}) · 50m: {b50.launchAngleDeg}° (arc {b50.arcHeight.toFixed(1)})
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-8 gap-2 items-end">
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-[#C7B497] block">{L('Tipe Render', 'Shape')}</span>
                      <select
                        value={spec.shape ?? 'line'}
                        onChange={(e) => setProjField(u.id, { shape: e.target.value as ProjectileShape })}
                        className="w-full imperial-inset px-1.5 py-1 rounded-sm text-[#F5DFAD]"
                      >
                        <option value="line">{L('Garis', 'Line')}</option>
                        <option value="ball">{L('Bola', 'Ball')}</option>
                        <option value="box">{L('Kotak', 'Box')}</option>
                      </select>
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-[#C7B497] block">{L('Kecepatan (m/s)', 'Speed (m/s)')}</span>
                      <input
                        type="number"
                        min={5}
                        max={5000}
                        step={10}
                        value={spec.speed}
                        onChange={(e) => setProjField(u.id, { speed: Math.max(5, Number(e.target.value) || 5) })}
                        className="w-full imperial-inset px-2 py-1 rounded-sm font-mono-num text-[#F5DFAD]"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-[#C7B497] block">{L('Panjang', 'Length')}</span>
                      <input
                        type="number"
                        min={0}
                        max={40}
                        step={1}
                        value={spec.length}
                        onChange={(e) => setProjField(u.id, { length: Math.max(0, Number(e.target.value) || 0) })}
                        className="w-full imperial-inset px-2 py-1 rounded-sm font-mono-num text-[#F5DFAD]"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-[#C7B497] block">{L('Uk. (px)', 'Size (px)')}</span>
                      <input
                        type="number"
                        min={1}
                        max={16}
                        step={1}
                        value={spec.size ?? 4}
                        onChange={(e) => setProjField(u.id, { size: Math.max(1, Number(e.target.value) || 1) })}
                        className="w-full imperial-inset px-2 py-1 rounded-sm font-mono-num text-[#F5DFAD]"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-[#C7B497] block">{L('Berat (kg)', 'Weight (kg)')}</span>
                      <input
                        type="number"
                        min={0}
                        max={200}
                        step={0.05}
                        value={spec.weight}
                        onChange={(e) => setProjField(u.id, { weight: Math.max(0, Number(e.target.value) || 0) })}
                        className="w-full imperial-inset px-2 py-1 rounded-sm font-mono-num text-[#F5DFAD]"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-[#C7B497] block">{L('Area (0=Single)', 'Area (0=Single)')}</span>
                      <input
                        type="number"
                        min={0}
                        max={40}
                        step={1}
                        value={spec.areaRadius}
                        onChange={(e) => setProjField(u.id, { areaRadius: Math.max(0, Number(e.target.value) || 0) })}
                        className="w-full imperial-inset px-2 py-1 rounded-sm font-mono-num text-[#F5DFAD]"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-[#C7B497] block">RGBA (Color + Alpha)</span>
                      <div className="flex items-center gap-1">
                        <input
                          type="color"
                          value={rgbaToHex(spec.color)}
                          onChange={(e) => {
                            const [r, g, b] = hexToRgb01(e.target.value);
                            setProjField(u.id, { color: [Number(r.toFixed(2)), Number(g.toFixed(2)), Number(b.toFixed(2)), spec.color[3]] });
                          }}
                          className="w-7 h-7 bg-transparent border border-[#594126] rounded-sm cursor-pointer shrink-0"
                        />
                        <input
                          type="number"
                          min={0.1}
                          max={1}
                          step={0.05}
                          value={spec.color[3]}
                          onChange={(e) =>
                            setProjField(u.id, {
                              color: [spec.color[0], spec.color[1], spec.color[2], Math.max(0.1, Math.min(1, Number(e.target.value) || 0.9))],
                            })
                          }
                          className="w-full imperial-inset px-1.5 py-1 rounded-sm font-mono-num text-[#F5DFAD]"
                          title="Alpha (0.1..1.0)"
                        />
                      </div>
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-[#C7B497] block">Blend Mode</span>
                      <select
                        value={spec.blendMode}
                        onChange={(e) => setProjField(u.id, { blendMode: e.target.value as ProjectileBlendMode })}
                        className="w-full imperial-inset px-1.5 py-1 rounded-sm text-[#F5DFAD]"
                      >
                        <option value="normal">Normal</option>
                        <option value="additive">Additive (Glow)</option>
                        <option value="subtract">Subtract</option>
                      </select>
                    </label>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="px-4 py-3 border-t border-[#594126] flex items-center justify-between gap-2">
          <button
            onClick={() => setDraft({})}
            className="imperial-btn px-3 py-1.5 text-xs rounded-sm flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{L('Reset ke Generik', 'Reset to Generic')}</span>
          </button>
          <div className="flex items-center gap-2">
            <button onClick={onClose} className="imperial-btn px-3 py-1.5 text-xs rounded-sm">
              {L('Batal', 'Cancel')}
            </button>
            <button
              disabled={saving}
              onClick={() => void handleApply()}
              className="imperial-btn-primary px-4 py-1.5 text-xs rounded-sm flex items-center gap-1.5 font-bold disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{saving ? 'Menyimpan…' : L('Terapkan & Simpan', 'Apply & Save')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
